#!/usr/bin/env node
// ReleaseGate: same deterministic rules as the browser. No network calls.
import fs from 'node:fs/promises';
import path from 'node:path';
import {review,validateProfile,importEvidence,scanReleaseTexts,RULES,RULESET_VERSION} from './engine.mjs';
import {analyzeArtifact} from './artifact-analyzer.mjs';
import {bindAnalysis} from './artifact-binding.mjs';
import {channelReport,channelMarkdown,automatedJunit} from './report-channels.mjs';

const help=`ReleaseGate ${RULESET_VERSION}\n\nUsage:\n  node runner.mjs --profile playhub-profile.json [--evidence evidence.json]\n    [--ai-evidence ai-evidence.json] [--reports-dir reports]\n    [--ai-out ai-review.json] [--tc-out automated-tc.json]\n    [--release-dir path/to/final-text-assets] [--out release-report.json]\n    [--junit release-report.xml] [--custom-cases custom-cases.json]\n    [--artifact app.apk|web.zip|game.zip] [--artifact-kind auto|apk|javascript|forge]\n    [--analysis artifact-analysis.json] [--analysis-out artifact-analysis.json]\n    [--profile-out bound-profile.json]\n\n--release-dir scans explicitly supplied final release text assets only (no APK/IPA execution).\n--artifact performs bounded static analysis only. --analysis imports its JSON instead.\nAPK versionName/versionCode must match profile version/build (empty values are populated).\nEvidence must match appId, version, build, bound artifactSha256, and platforms per TC.\nAI-only pass opinions remain review. AI and CI records for the same TC coexist.\n--ai-evidence accepts method: ai records only; this runner never calls an AI model.\n--reports-dir writes separate ai-review and automated-tc JSON/Markdown files.\n--junit exports automated TC only, excluding AI and manual findings.\nMissing or review results are not executed passes. No device execution by this runner.\nExit: 0 combined mandatory checks passed; 1 mandatory fail/review; 2 invalid input/tool error.\n`;
const allowed=new Set(['--profile','--evidence','--ai-evidence','--reports-dir','--ai-out','--tc-out','--release-dir','--out','--junit','--custom-cases','--artifact','--artifact-kind','--analysis','--analysis-out','--profile-out']);
function argumentsOf(args){const out={};for(let i=0;i<args.length;i++){const key=args[i];if(key==='--help'||key==='-h'){out.help=true;continue;}if(!allowed.has(key)||!args[i+1]||args[i+1].startsWith('--'))throw new Error(`Unknown or incomplete argument: ${key}`);if(out[key])throw new Error(`Duplicate argument: ${key}`);out[key]=args[++i];}return out;}
async function json(file){const s=await fs.stat(file);if(s.size>10*1024*1024)throw new Error(`JSON exceeds 10MB: ${file}`);return JSON.parse(await fs.readFile(file,'utf8'));}
async function write(file,text){const full=path.resolve(file);await fs.mkdir(path.dirname(full),{recursive:true});await fs.writeFile(full,text,'utf8');}
async function releaseFiles(dir){
 const root=path.resolve(dir),files=[];let bytes=0;
 async function walk(folder){for(const entry of await fs.readdir(folder,{withFileTypes:true})){if(['.git','node_modules','.env'].includes(entry.name))continue;const full=path.join(folder,entry.name);if(entry.isSymbolicLink())continue;if(entry.isDirectory()){await walk(full);continue;}if(!/\.(js|mjs|cjs|html|json|txt|map)$/i.test(entry.name))continue;const stat=await fs.stat(full);bytes+=stat.size;if(stat.size>10*1024*1024||bytes>30*1024*1024||files.length>=500)throw new Error('Release scan exceeds limits (500 files / 10MB per file / 30MB total). Supply a smaller verified release set.');const text=await fs.readFile(full,'utf8');if(text.slice(0,100).includes('\0'))throw new Error(`Not a decoded text artifact: ${full}`);files.push({name:path.relative(root,full),text});}}
 await walk(root);if(!files.length)throw new Error('No supported release text files found; an empty scan cannot pass.');return files;
}
try{
 const args=argumentsOf(process.argv.slice(2));
 if(args.help){console.log(help);process.exit(0);}
 if(!args['--profile'])throw new Error('--profile is required. Use --help.');
 const outputPaths=[args['--out']||'release-report.json',...['--ai-out','--tc-out','--junit','--profile-out','--analysis-out'].map(k=>args[k]).filter(Boolean),...(args['--reports-dir']?['ai-review.json','ai-review.md','automated-tc.json','automated-tc.md'].map(n=>path.join(args['--reports-dir'],n)):[])].map(f=>path.resolve(f));
 if(new Set(outputPaths).size!==outputPaths.length)throw new Error('Report output paths must be distinct.');
 const p=validateProfile(await json(args['--profile']));
 let custom=[];
 if(args['--custom-cases']){const data=await json(args['--custom-cases']);custom=Array.isArray(data)?data:data.cases;if(!Array.isArray(custom))throw new Error('Custom cases must be an array or {cases: []}.');const ids=new Set(RULES.map(r=>r.id));for(const c of custom){if(!c||typeof c.id!=='string'||ids.has(c.id)||c.type!=='evidence'||!Array.isArray(c.platforms)||!c.platforms.length||c.platforms.some(s=>!['ios','android','toss'].includes(s))||!['P0','P1','P2'].includes(c.priority)||!Array.isArray(c.steps)||!c.title||!c.expected)throw new Error('Invalid custom TC (unique id, evidence type, platforms, priority, steps, expected required).');c.gate=c.priority!=='P2';ids.add(c.id);}}
 if(args['--artifact']&&args['--analysis'])throw new Error('Choose --artifact or --analysis, not both.');
 if(args['--artifact-kind']&&!args['--artifact'])throw new Error('--artifact-kind requires --artifact.');
 if(args['--artifact']||args['--analysis']){
  let analysis;
  if(args['--artifact']){const filename=path.resolve(args['--artifact']),stat=await fs.stat(filename);if(!stat.isFile()||stat.size>128*1024*1024)throw new Error('Artifact must be a file no larger than 128 MiB.');analysis=await analyzeArtifact(await fs.readFile(filename),{filename:path.basename(filename),kind:args['--artifact-kind']||'auto'});}
  else analysis=await json(args['--analysis']);
  bindAnalysis(p,analysis);
  if(args['--analysis-out'])await write(args['--analysis-out'],JSON.stringify(p.artifactAnalysis,null,2)+'\n');
 }else if(args['--analysis-out'])throw new Error('--analysis-out requires --artifact or --analysis.');
 if(args['--release-dir']){if(!p.version||!p.build)throw new Error('Release scanning requires explicit profile version and build.');p.artifacts??={};p.artifacts.releaseScan=scanReleaseTexts(await releaseFiles(args['--release-dir']),p);}
 if(args['--evidence'])importEvidence(p,await json(args['--evidence']),custom);
 if(args['--ai-evidence']){const data=await json(args['--ai-evidence']);if(!Array.isArray(data.checks)||data.checks.some(c=>c.method!=='ai'))throw new Error('--ai-evidence requires only method: ai checks.');importEvidence(p,data,custom);}
 if(args['--profile-out'])await write(args['--profile-out'],JSON.stringify(p,null,2)+'\n');
 const r=review(p,custom);
 r.execution={tool:'releasegate-local-runner',node:process.version,source:'profile, bounded static artifact inspection when supplied, and evidence; no device execution by this runner'};
 await write(args['--out']||'release-report.json',JSON.stringify(r,null,2)+'\n');
 if(args['--junit'])await write(args['--junit'],automatedJunit(r));
 if(args['--ai-out'])await write(args['--ai-out'],JSON.stringify(channelReport(r,'ai'),null,2)+'\n');
 if(args['--tc-out'])await write(args['--tc-out'],JSON.stringify(channelReport(r,'automated'),null,2)+'\n');
 if(args['--reports-dir'])for(const [kind,name] of [['ai','ai-review'],['automated','automated-tc']]){await write(path.join(args['--reports-dir'],`${name}.json`),JSON.stringify(channelReport(r,kind),null,2)+'\n');await write(path.join(args['--reports-dir'],`${name}.md`),channelMarkdown(r,kind));}
 console.log(`ReleaseGate ${r.ruleset} | ${p.name} ${p.version||'(version missing)'} / ${p.build||'(build missing)'}`);
 console.log(`Applicable ${r.summary.applicable} | Pass ${r.summary.pass} | Fail ${r.summary.fail} | Review ${r.summary.review} | N/A ${r.summary.na}`);
 console.log(`Gate: ${r.gate.toUpperCase()} | mandatory failures ${r.summary.blockers} | mandatory unverified ${r.summary.missing}`);
 console.log(`Automated TC: ${r.channels.automated.summary.executed} executed / ${r.channels.automated.summary.notRun} not run | AI: ${r.channels.ai.summary.recorded} records, excluded from automated counts`);
 console.log(`Report: ${path.resolve(args['--out']||'release-report.json')}`);
 process.exitCode=r.gate==='ready'?0:1;
}catch(error){console.error(`ReleaseGate input/tool error: ${error.message}`);process.exitCode=2;}
