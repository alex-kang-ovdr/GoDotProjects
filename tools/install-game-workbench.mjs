// Run from the Platform checkout alongside the PlayHub-DevOps worktree.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const server = fileURLToPath(new URL('../../PlayHub-DevOps/tools/devops/workbench/server.mjs',import.meta.url));
const before = fs.readFileSync(server,'utf8');
const route = "if (method === 'POST' && pathname === '/api/game-only')";
const anchor = '// Main Dashboard HTML';
const read = "const html = fs.readFileSync(DASHBOARD_HTML_PATH, 'utf8');";
const oldCall = 'await gameAction(await readJsonBody(req))';
const trackedCall = 'await gameAction(await readJsonBody(req), supervisor)';
if (before.includes(route)) {
  if (before.includes(oldCall)) fs.writeFileSync(server,before.replace(oldCall,trackedCall));
  else if (!before.includes(trackedCall)) throw Error('Unsupported game deployment route');
} else {
  if (!before.includes(anchor) || !before.includes(read)) throw Error('Unsupported dashboard version');
  const updated = before.replace(anchor,route + ` {
        if (!requireMutate(req, res)) return;
        const {localRequest, gameAction} = await import('../../../../PlayHub-Platform/tools/game-workbench.mjs');
        if (mode !== 'local' || !localRequest(req, port)) {
          sendJson(res, 403, {error:'로컬 워크벤치에서만 사용할 수 있습니다.'});
          return;
        }
        sendJson(res, 200, ${trackedCall});
        return;
      }

      ` + anchor).replace(read,`let html = fs.readFileSync(DASHBOARD_HTML_PATH, 'utf8');
        const panel = path.resolve(HERE, '../../../../PlayHub-Platform/tools/game-workbench.html');
        if (mode === 'local' && isExistingFile(panel)) {
          const marker = '<section class="panel" id="panel-deploy" data-panel="deploy">';
          html = html.replace(marker, () => marker + fs.readFileSync(panel,'utf8'));
        }`);
  fs.writeFileSync(server,updated);
}

// Imported server events have a timestamp but no measured duration or ETA.
const timing = '소요 ${fmtSec(j.elapsedSec)} / 예상 ~${fmtSec(jEta)} · ';
const measured = '${j.elapsedSec == null ? "" : "소요 " + fmtSec(j.elapsedSec) + " · "}${j.kind.startsWith("game-") ? "" : "예상 ~" + fmtSec(jEta) + " · "}';
for (const file of ['ui/js/03_job_queue.js','dashboard.html']) {
  const target = fileURLToPath(new URL('../../PlayHub-DevOps/tools/devops/workbench/'+file,import.meta.url));
  if (!fs.existsSync(target)) continue;
  const source = fs.readFileSync(target,'utf8');
  if (source.includes(timing)) fs.writeFileSync(target,source.replace(timing,()=>measured));
}
