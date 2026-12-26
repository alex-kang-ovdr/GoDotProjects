// Package an isolated, read-only Cartoon Lab experiment from the tested build output.
import { cpSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { readProfile } from './cartoon_profile.mjs';

const [source, settings, destination = source + '-experiment'] = process.argv.slice(2);
if (!source || !settings || resolve(source) === resolve(destination)) {
  throw Error('Expected build directory, saved profile and separate output directory');
}
if (!existsSync(settings)) {
  throw Error('Save the cartoon graph profile before publishing.');
}
const profile = readProfile(settings);
if (!profile.graphs || !Object.keys(profile.graphs).length) {
  throw Error('Save at least one character graph before publishing.');
}
const html = readFileSync(join(source, 'index.html'), 'utf8');
const bridge = readFileSync(join(source, 'engine/bridge.js'), 'utf8');
if (!html.includes('<html lang="ko"') || !bridge.includes('const fixedProfile = null;')) {
  throw Error('Expected editable Cartoon Lab template');
}
mkdirSync(destination, { recursive: true });
for (const item of ['assets', 'docs', 'engine']) {
  cpSync(join(source, item), join(destination, item), { recursive: true });
}
for (const meta of ['experiment.json', 'thumbnail.png']) {
  const srcMeta = join(source, meta);
  if (existsSync(srcMeta)) cpSync(srcMeta, join(destination, meta));
}
const nextHtml = html.includes('data-fixed')
  ? html
  : html.replace(/<html lang="ko"([^>]*)>/, '<html lang="ko"$1 data-fixed>');
writeFileSync(join(destination, 'index.html'), nextHtml);
writeFileSync(
  join(destination, 'engine/bridge.js'),
  bridge.replace('const fixedProfile = null;', () => 'const fixedProfile = ' + JSON.stringify(profile) + ';')
);
console.log('Frozen cartoon experiment', resolve(destination), 'saved graphs:', Object.keys(profile.graphs).join(', '));
