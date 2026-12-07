import { PAL_CATALOG, PAL_BY_ID } from './pal-catalog.js';

// Public, locally stored Palworld UI artwork for every catalog entry.
// Gumoss (Flower) intentionally shares the public source's Gumoss icon.
// Per-image URLs, hashes, byte sizes and the shared-icon exception are recorded
// in assets/pals/catalog/provenance.json. No network fetch is needed at runtime.
export const PAL_PORTRAITS = Object.freeze(Object.fromEntries(PAL_CATALOG.map(p => [p.id, Object.freeze({
  name: p.name, english: p.english, file: p.portrait.replace('assets/pals/', ''),
  width: p.portraitWidth, height: p.portraitHeight,
  sharedWith: p.portraitSharedWith, source: 'public-game-ui-artwork',
})])));

const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/** Return a full Paldeck image or a compact companion-HUD image. */
export function palPortrait(id, { compact = false } = {}) {
  const p = PAL_BY_ID.get(id) || PAL_BY_ID.get('wool');
  const src = new URL(`./${p.portrait}`, import.meta.url).href;
  const label = escapeHTML(`${p.name} · ${p.english}`);
  return `<img class="pal-art pal-art--${compact ? 'compact' : 'full'}" data-pal-id="${p.id}" src="${src}" alt="${label}" width="${p.portraitWidth}" height="${p.portraitHeight}" loading="${compact ? 'eager' : 'lazy'}" decoding="async" draggable="false" style="display:block;width:100%;height:100%;${compact ? 'min-width:0;' : 'max-width:190px;'}object-fit:contain;object-position:center;image-rendering:auto;pointer-events:none;user-select:none;flex-shrink:0">`;
}
