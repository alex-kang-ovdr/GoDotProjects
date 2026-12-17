// Run from the Platform checkout alongside the PlayHub-DevOps worktree.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const server = fileURLToPath(new URL('../../PlayHub-DevOps/tools/devops/workbench/server.mjs',import.meta.url));
const before = fs.readFileSync(server,'utf8');
const route = "if (method === 'POST' && pathname === '/api/game-only')";
const anchor = '// Main Dashboard HTML';
const read = "const html = fs.readFileSync(DASHBOARD_HTML_PATH, 'utf8');";
if (!before.includes(route)) {
  if (!before.includes(anchor) || !before.includes(read)) throw Error('Unsupported dashboard version');
  const updated = before.replace(anchor,route + ` {
        if (!requireMutate(req, res)) return;
        const {localRequest, gameAction} = await import('../../../../PlayHub-Platform/tools/game-workbench.mjs');
        if (mode !== 'local' || !localRequest(req, port)) {
          sendJson(res, 403, {error:'로컬 워크벤치에서만 사용할 수 있습니다.'});
          return;
        }
        sendJson(res, 200, await gameAction(await readJsonBody(req)));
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
