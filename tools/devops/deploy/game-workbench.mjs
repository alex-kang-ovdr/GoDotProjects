// Local-only adapter for the PlayHub DevOps dashboard. Never expose a deploy credential to the page.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { collectGameBundle } from '../../deploy-game.mjs';

const execute = promisify(execFile);
const toolsDir = fileURLToPath(new URL('../../',import.meta.url));
const target = 'https://playhub-hub-88778617121.us-west1.run.app';
const account = 'github-ci-deployer@playhub-dev-2611.iam.gserviceaccount.com';
const incoming = path.resolve(toolsDir, '../artifacts/game-deploy');
const staged = new Map();
let busy = false;

async function cloud(args) {
  const { stdout } = await execute('powershell.exe', ['-NoProfile','-NonInteractive','-Command',
    'gcloud.cmd ' + args + '; exit $LASTEXITCODE'], { windowsHide:true, timeout:45000 });
  return stdout.trim();
}

async function credentials() {
  const service = JSON.parse(await cloud('run services describe playhub-hub --region us-west1 --project playhub-dev-2611 --format=json'));
  const vars = service.spec.template.spec.containers[0].env;
  const origin = vars.find(v => v.name === 'PLAYHUB_GAME_DEPLOY_OIDC_AUDIENCE')?.value ||
    vars.find(v => v.name === 'PLAYHUB_PUBLIC_ORIGIN')?.value;
  if (![service.status.url, target].includes(origin) || !origin) throw Error('Dev 인증 대상 주소를 확인하세요.');
  return cloud('auth print-identity-token --include-email --impersonate-service-account=' + account + ' --audiences=' + origin);
}

function packages() {
  if (!fs.existsSync(incoming)) return [];
  return fs.readdirSync(incoming, {withFileTypes:true}).filter(d => d.isDirectory() && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.name)).map(d => {
    const dir = path.join(incoming, d.name);
    const read = name => fs.lstatSync(path.join(dir,name));
    if (!read('game.manifest.json').isFile() || !read('Web').isDirectory() || !read('Web/index.html').isFile()) throw Error('패키지 구조 오류 ' + d.name);
    const {id, title, version} = JSON.parse(fs.readFileSync(path.join(dir,'game.manifest.json'),'utf8'));
    if (id !== d.name) throw Error('게임 ID 불일치 ' + d.name);
    return {id, title:title.ko, version};
  });
}

export function localRequest(req, port) {
  const remoteAddress = String(req.socket.remoteAddress || '').toLowerCase();
  const normalizedRemote = remoteAddress.startsWith('::ffff:') ? remoteAddress.slice(7) : remoteAddress;
  if (!['127.0.0.1', '::1'].includes(normalizedRemote)) return false;

  const hostHeader = String(req.headers.host || '');
  let requestUrl;
  try { requestUrl = new URL(`http://${hostHeader}`); } catch { return false; }
  const hostname = requestUrl.hostname.toLowerCase();
  const loopbackHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
  const requestPort = requestUrl.port ? Number(requestUrl.port) : 80;
  return loopbackHosts.has(hostname) && requestPort === Number(port) &&
    !requestUrl.username && !requestUrl.password && !requestUrl.pathname.slice(1) && !requestUrl.search && !requestUrl.hash &&
    req.headers.origin === `http://${hostHeader}` && req.headers['content-type'] === 'application/json' &&
    !req.headers['cf-ray'] && !req.headers['x-forwarded-for'] && !req.headers.forwarded;
}

const labels = {stage:'스테이지 검증',activate:'라이브 전환',live:'라이브 배포',rollback:'롤백'};

function makeJob(supervisor, game, action, at, jobId = 'game-' + randomUUID()) {
  return {
    jobId, ownerPid:process.pid, category:'deploy', kind:'game-' + action, dryRun:false,
    label:['게임만 배포',game.title,game.version,labels[action]].filter(Boolean).join(' · '),
    params:{id:game.id,action}, stage:'Google Dev · ' + game.id,
    createdAt:at, startedAt:at, finishedAt:null, elapsedSec:0, progressPct:0,
    status:'running', logPath:supervisor.store.getJobLogPath(jobId)
  };
}

export async function recordGameJob(supervisor, game, action, executeAction) {
  const job = makeJob(supervisor,game,action,new Date().toISOString());
  supervisor._updateJob(job,{});
  supervisor._appendLog(job.jobId,job.label + ' · ' + job.stage);
  let result;
  try {
    result = await executeAction();
  } catch (error) {
    // Do not persist command output, signed URLs or credentials.
    const code = error.message?.match(/(?:HTTP |failed \()(\d{3})/)?.[1];
    const reason = code ? 'HTTP ' + code : '배포 실패 · 패키지 및 인증 상태 확인';
    supervisor._updateJob(job,{status:'failed',finishedAt:new Date().toISOString(),error:reason,exitCode:1,stage:job.stage+' · '+reason});
    supervisor._appendLog(job.jobId,reason);
    throw error;
  }
  supervisor._updateJob(job,{status:'succeeded',progressPct:100,finishedAt:new Date().toISOString(),
    stage:job.stage+' · '+result.releaseId,exitCode:0,result});
  supervisor._appendLog(job.jobId,result.releaseId+' · SHA-256 '+result.sha+' · '+result.files+' files');
  return result;
}

export function importGameHistory(supervisor, game, history) {
  let count = 0;
  const actions = new Map([['publish_stage','stage'],['activate','activate'],['publish_live','live'],['rollback','rollback']]);
  for (const event of history) {
    const action = actions.get(event.action);
    const {releaseId,createdAt,casVersion,sha256} = event;
    if (!action || !/^rel_[a-z0-9_]+$/.test(releaseId) || !Number.isSafeInteger(casVersion) || !Number.isFinite(Date.parse(createdAt))) continue;
    const jobId = 'game-history-' + game.id + '-' + casVersion;
    if (supervisor.store.getJob(jobId) || supervisor.store.listJobs().some(j =>
      j.kind === 'game-'+action && j.params?.id === game.id && j.result?.casVersion === casVersion)) continue;
    const at = new Date(createdAt).toISOString();
    const job = makeJob(supervisor,{...game,version:event.manifest?.version},action,at,jobId);
    const sha = /^[a-f0-9]{64}$/.test(sha256) ? sha256 : '';
    Object.assign(job,{status:'succeeded',startedAt:null,finishedAt:at,elapsedSec:null,progressPct:100,
      stage:job.stage+' · '+releaseId+' · 서버 이력',result:{releaseId,sha,casVersion},exitCode:0});
    fs.writeFileSync(job.logPath,[at,job.label,job.stage,'SHA-256 '+sha].join('\n')+'\n');
    supervisor._updateJob(job,{});
    count++;
  }
  return count;
}

export async function gameAction({action, id, releaseId}, supervisor) {
  if (action === 'list') {
    const games = packages();
    const live = await fetch(target + '/api/games', {signal:AbortSignal.timeout(5000)})
      .then(r => r.ok ? r.json() : null).catch(() => null);
    for (const game of games) {
      const entry = live?.games?.find(g => g.id === game.id);
      game.live = entry?.entryUrl?.match(/\/(rel_[a-z0-9_]+)\//)?.[1];
      game.staged = staged.get(game.id)?.releaseId;
    }
    return {games};
  }
  if (busy) throw Error('다른 배포가 진행 중입니다.');
  if (action === 'history') {
    const token = await credentials();
    let count = 0;
    for (const game of packages()) {
      const r = await fetch(target+'/api/deploy/games/'+game.id+'/releases',{
        headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000),redirect:'error'
      });
      if (!r.ok) throw Error('배포 이력 조회 실패 HTTP '+r.status);
      count += importGameHistory(supervisor,game,(await r.json()).history);
    }
    return {count};
  }
  const game = packages().find(g=>g.id===id);
  if (!['stage','activate'].includes(action) || !game) throw Error('게임 또는 작업을 확인하세요.');
  busy = true;
  try {
    return await recordGameJob(supervisor,game,action,()=>deployGame({action,id,releaseId}));
  } finally { busy = false; }
}

async function deployGame({action,id,releaseId}) {
    const dir = path.join(incoming,id);
    const bundle = collectGameBundle(dir);
    const prior = staged.get(id);
    if (action === 'activate' && (!prior || releaseId !== prior.releaseId || prior.sha !== bundle.sha256)) throw Error('변경된 패키지를 다시 검증하세요.');
    const token = await credentials();
    const args = action === 'stage' ? ['--game-dir', dir, '--stage-only'] : ['--activate',releaseId];
    const {stdout} = await execute(process.execPath,[path.join(toolsDir,'deploy-game.mjs'),'--target',target,'--id',id,...args],{
      windowsHide:true,timeout:240000,env:{...process.env, PLAYHUB_GAME_DEPLOY_SECRET:'',PLAYHUB_GAME_DEPLOY_OIDC_TOKEN:token}
    }).catch(e => {
      const reason = e.stderr?.match(/FAILED: (.*)/)?.[1] || '배포 CLI 실행 실패';
      throw Error(reason.replace(/https?:\/\/\S+/g,'[URL]').slice(0,360));
    });
    const data = JSON.parse(stdout);
    if (action === 'stage') {
      if (data.validation?.sha256 !== bundle.sha256 || !data.releaseId) throw Error('서버 검증 SHA-256 불일치');
      staged.set(id,{releaseId:data.releaseId,sha:bundle.sha256});
    } else staged.delete(id);
    return {id,releaseId:data.releaseId || data.activeReleaseId || releaseId,sha:bundle.sha256,files:bundle.entriesCount,action,casVersion:data.casVersion};
}
