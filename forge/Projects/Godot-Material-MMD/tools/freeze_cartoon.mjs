// Package an isolated, read-only Cartoon Lab experiment from the tested build output.
import { cpSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { CC0_ROLES, readProfile } from './cartoon_profile.mjs';

const [source, settings, destination = source + '-experiment'] = process.argv.slice(2);
if (!source || !settings || resolve(source) === resolve(destination)) {
  throw Error('Expected build directory, saved profile and separate output directory');
}
const defaults = settings === '--authored-defaults';
if (!defaults && !existsSync(settings)) {
  throw Error('Save the cartoon graph profile before publishing.');
}
const profile = defaults ? {graphs: {}} : readProfile(settings);
if (!defaults && (!profile.graphs || !Object.keys(profile.graphs).length)) {
  throw Error('Save at least one character graph before publishing.');
}
const html = readFileSync(join(source, 'index.html'), 'utf8');
const bridge = readFileSync(join(source, 'engine/bridge.js'), 'utf8');
const tag = html.match(/<html\b[^>]*>/i)?.[0];
if (!tag || !tag.includes('lang="ko"') || !bridge.includes('const fixedProfile = null;')) {
  throw Error('Expected editable Cartoon Lab template');
}
if (/\sdata-public\b/.test(tag)) {
  for (const role of Object.keys(profile.graphs)) {
    if (!CC0_ROLES.includes(role)) delete profile.graphs[role];
  }
  if (!defaults && !Object.keys(profile.graphs).length) throw Error('No saved public character graphs');
}
mkdirSync(destination, { recursive: true });
for (const item of ['assets', 'docs', 'engine']) {
  cpSync(join(source, item), join(destination, item), { recursive: true });
}
for (const meta of ['experiment.json', 'thumbnail.png', 'sw.js']) {
  const srcMeta = join(source, meta);
  if (existsSync(srcMeta)) cpSync(srcMeta, join(destination, meta));
}
const nextHtml = /\sdata-fixed\b/.test(tag) ? html : html.replace(tag, tag.slice(0, -1) + ' data-fixed>');
writeFileSync(join(destination, 'index.html'), nextHtml);
writeFileSync(
  join(destination, 'engine/bridge.js'),
  bridge.replace('const fixedProfile = null;', () => 'const fixedProfile = ' + JSON.stringify(profile) + ';')
);
console.log('Frozen cartoon experiment', resolve(destination), defaults ? 'authored defaults' : 'saved graphs: ' + Object.keys(profile.graphs).join(', '));
