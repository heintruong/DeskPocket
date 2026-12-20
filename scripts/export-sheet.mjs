#!/usr/bin/env node
// Export a character pack drawn as text (e.g. pocket) to PNG sprite sheets + a ready-to-use sheet pack.
// Gives pixel artists a correct template: open the PNGs in Aseprite/Photoshop, repaint, keep the layout.
//   node scripts/export-sheet.mjs <pack-id> [out-id]     e.g. node scripts/export-sheet.mjs pocket pocket-png
// Writes assets/characters/<out-id>/<character>.png and assets/characters/<out-id>.js
// (register the new file in assets/characters/index.js to use it).
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [packId, outId = `${packId}-png`] = process.argv.slice(2);
if (!packId) { console.error('Cách dùng: node scripts/export-sheet.mjs <pack-id> [out-id]'); process.exit(1); }
const { PACKS } = await import(pathToFileURL(join(root, 'assets/characters/index.js')));
const { compose, palette } = await import(pathToFileURL(join(root, 'src/sprite.js')));
const A = PACKS[packId];
if (!A || A.kind === 'sheet') { console.error(`Không có bộ nhân vật dạng chuỗi "${packId}"`); process.exit(1); }

// which palette keys belong to which user-editable color (first key = the base color of the ramp)
const RAMPS = { skin: ['S', 's', 'C'], hair: ['H', 'h', 'w', 'D'], top: ['T', 't', 'U', 'u'], pants: ['P', 'p'], shoes: ['B', 'b'], accent: ['A', 'a', 'N'] };

/* ---- minimal PNG encoder (RGBA, 8-bit) ---- */
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = buf => { let c = 0xFFFFFFFF; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function chunk(type, data) {
  const t = Buffer.from(type), len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

/* ---- layout: one row per state (in STATES order), one column per frame ---- */
const states = Object.entries(A.STATES), fw = A.GRID.w, fh = A.GRID.h;
const cols = Math.max(...states.map(([, s]) => s.frames.length)), W = cols * fw, H = states.length * fh;
const dir = join(root, 'assets/characters', outId);
mkdirSync(dir, { recursive: true });

const sheets = {};
for (const c of A.PRESETS) {
  const P = palette(c), img = Buffer.alloc(W * H * 4), used = new Set();
  states.forEach(([, st], row) => st.frames.forEach((f, col) => {
    compose(A, c, f).forEach((line, y) => line.forEach((k, x) => {
      if (k === '.') return;
      used.add(k);
      const [r, g, b] = rgb(P[k]), i = ((row * fh + y) * W + col * fw + x) * 4;
      img[i] = r; img[i + 1] = g; img[i + 2] = b; img[i + 3] = 255;
    }));
  }));
  writeFileSync(join(dir, `${c.id}.png`), png(W, H, img));
  // swap table: for each editable color, the colors of its ramp as they appear in this sheet
  const swap = {}, seen = new Map();
  for (const [field, keys] of Object.entries(RAMPS)) {
    const ramp = [...new Set(keys.filter(k => used.has(k)).map(k => P[k].toUpperCase()))];
    if (!ramp.length || !used.has(keys[0])) continue;
    for (const hex of ramp) { if (seen.has(hex) && seen.get(hex) !== field) console.warn(`⚠ ${c.id}: màu ${hex} dùng chung cho "${seen.get(hex)}" và "${field}" (sẽ đổi theo "${seen.get(hex)}")`); else seen.set(hex, field); }
    swap[field] = ramp.filter(hex => seen.get(hex) === field);
  }
  sheets[c.id] = { label: c.name, swap };
}

const presets = A.PRESETS.map(c => ({ id: c.id, name: c.name, sheet: c.id, ...Object.fromEntries(Object.keys(sheets[c.id].swap).map(f => [f, c[f]])) }));
const js = `// Sprite-sheet character pack, exported from "${A.id}" by scripts/export-sheet.mjs. Format: docs/CHARACTERS.md (mục 7)
// Each PNG: one row per state (order of STATES), one column per frame, every frame ${fw}×${fh} px.
const sheet = f => new URL('./${outId}/' + f, import.meta.url).href;

const SHEETS = {
${Object.entries(sheets).map(([id, s]) => `  ${id}: { label: ${JSON.stringify(s.label)}, src: sheet('${id}.png'), swap: ${JSON.stringify(s.swap)} },`).join('\n')}
};

const STATES = {
${states.map(([n, s], row) => `  ${n}: { fps: ${s.fps}, row: ${row}, frames: ${s.frames.length} },`).join('\n')}
};

const LABELS = { state: ${JSON.stringify(A.LABELS.state)} };

const PRESETS = ${JSON.stringify(presets, null, 2).replace(/\n/g, '\n')};

export default { id: '${outId}', name: ${JSON.stringify(A.name.replace(/ ·.*/, '') + ' · PNG')}, kind: 'sheet', SCALE: ${A.SCALE || 3}, SEAT: ${A.SEAT ?? fh - 3}, GRID: { w: ${fw}, h: ${fh} }, SHEETS, STATES, LABELS, PRESETS };
`;
writeFileSync(join(root, 'assets/characters', `${outId}.js`), js);
console.log(`✓ ${A.PRESETS.length} sheet ${W}×${H}px → assets/characters/${outId}/, bộ nhân vật → assets/characters/${outId}.js`);
