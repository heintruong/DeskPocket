#!/usr/bin/env node
// Validate DeskPocket assets: character packs (assets/characters/*), themes (src/themes/*.js), CSS of widgets and index.html.
//   node scripts/check.mjs                      check everything
//   node scripts/check.mjs char.json [--pack <id>]   also check a shared character file (default pack: pocket)
// Exits 1 on the first run that finds problems, so it works in CI.
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { PACKS } = await import(pathToFileURL(join(root, 'assets/characters/index.js')));
const { characterProblems } = await import(pathToFileURL(join(root, 'src/validate.js')));
const errors = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);

/* ---------- character packs ---------- */
const KEYS = new Set('OSsCEWMHhwDTtUuPpBbAaNLG'.split(''));
const REQUIRED_STATES = ['idle', 'think', 'type', 'wait', 'done'];
const PARTS = ['BASE', 'HAIR', 'OUTFITS', 'EYES', 'CHEEKS', 'MOUTH', 'ACCESSORIES', 'ARMS', 'PROPS', 'STATES', 'LABELS', 'PRESETS'];

function checkPack(A) {
  const P = `pack "${A.id}"`;
  if (!A.id || !A.name) err(P, 'cần "id" và "name"');
  if (A.kind === 'sheet') return checkSheetPack(A, P);
  if (!(A.GRID?.w > 0 && A.GRID?.h > 0)) return err(P, 'cần GRID { w, h }');
  for (const k of PARTS) if (!A[k]) err(P, `thiếu ${k}`);
  const layer = (where, l) => {
    if (l === null) return;
    const parts = Array.isArray(l) ? l : [l];
    for (const [n, p] of parts.entries()) {
      const w = `${P} ${where}${parts.length > 1 ? `[${n}]` : ''}`;
      if (!Number.isInteger(p?.y) || !Array.isArray(p?.rows)) { err(w, 'cần dạng { y: số, rows: [chuỗi] }'); continue; }
      if (p.y < 0 || p.y + p.rows.length > A.GRID.h) err(w, `vượt lưới: y=${p.y}, ${p.rows.length} dòng, lưới cao ${A.GRID.h}`);
      p.rows.forEach((r, i) => {
        if (r.length !== A.GRID.w) err(w, `dòng ${i} dài ${r.length}, phải đúng ${A.GRID.w}`);
        for (const ch of r) if (ch !== '.' && !KEYS.has(ch)) err(w, `dòng ${i} có ký tự lạ "${ch}"`);
      });
    }
  };
  layer('BASE', A.BASE); layer('CHEEKS', A.CHEEKS);
  for (const g of ['HAIR', 'OUTFITS', 'EYES', 'MOUTH', 'ACCESSORIES', 'ARMS', 'PROPS'])
    for (const [k, v] of Object.entries(A[g] || {})) layer(`${g}.${k}`, v);
  for (const k of ['open', 'blink']) if (!A.EYES?.[k]) err(P, `EYES cần "${k}"`);
  if (!A.MOUTH?.smile) err(P, 'MOUTH cần "smile"');
  if (!A.ARMS?.down) err(P, 'ARMS cần "down"');
  for (const s of REQUIRED_STATES) if (!A.STATES?.[s]) err(P, `thiếu trạng thái bắt buộc "${s}"`);
  for (const [s, st] of Object.entries(A.STATES || {})) {
    const w = `${P} STATES.${s}`;
    if (!(st.fps > 0)) err(w, 'fps phải > 0');
    if (!st.frames?.length) err(w, 'cần ít nhất 1 frame');
    st.frames?.forEach((f, i) => {
      for (const [k, table] of [['arms', 'ARMS'], ['eyes', 'EYES'], ['mouth', 'MOUTH'], ['prop', 'PROPS']])
        if (f[k] && !A[table]?.[f[k]]) err(`${w}[${i}]`, `${k} "${f[k]}" không có trong ${table}`);
    });
    if (!A.LABELS?.state?.[s]) err(`${P} LABELS.state`, `thiếu nhãn cho "${s}"`);
  }
  for (const [field, table] of [['hairStyle', 'HAIR'], ['outfit', 'OUTFITS'], ['accessory', 'ACCESSORIES']])
    for (const k of Object.keys(A[table] || {})) if (!A.LABELS?.[field]?.[k]) err(`${P} LABELS.${field}`, `thiếu nhãn cho "${k}"`);
  if (A.PRESETS?.length !== 4) err(P, 'PRESETS cần đúng 4 nhân vật (4 ô)');
  const ids = new Set();
  A.PRESETS?.forEach((c, i) => {
    characterProblems(c, A).forEach(m => err(`${P} PRESETS[${i}]`, m));
    if (ids.has(c.id)) err(`${P} PRESETS[${i}]`, `id "${c.id}" bị trùng`); ids.add(c.id);
  });
}
// sprite-sheet packs: PNG files exist, are big enough for every state's frames, ramps are valid colors
function pngSize(file) { const b = readFileSync(file); return b.toString('ascii', 1, 4) === 'PNG' ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null; }
function checkSheetPack(A, P) {
  if (!(A.GRID?.w > 0 && A.GRID?.h > 0)) return err(P, 'cần GRID { w, h } (kích thước một frame)');
  for (const k of ['SHEETS', 'STATES', 'LABELS', 'PRESETS']) if (!A[k]) return err(P, `thiếu ${k}`);
  for (const s of REQUIRED_STATES) if (!A.STATES[s]) err(P, `thiếu trạng thái bắt buộc "${s}"`);
  for (const [s, st] of Object.entries(A.STATES)) {
    if (!(st.fps > 0) || !Number.isInteger(st.row) || !(st.frames > 0)) err(`${P} STATES.${s}`, 'cần { fps > 0, row: số hàng, frames: số frame > 0 }');
    if (!A.LABELS.state?.[s]) err(`${P} LABELS.state`, `thiếu nhãn cho "${s}"`);
  }
  const HEX6 = /^#[0-9a-fA-F]{6}$/;
  for (const [id, sh] of Object.entries(A.SHEETS)) {
    const w = `${P} SHEETS.${id}`, file = sh.src?.startsWith('file:') ? fileURLToPath(sh.src) : null;
    let size = null;
    try { size = file && pngSize(file); } catch { /* reported below */ }
    if (!size) { err(w, `không đọc được PNG ${sh.src}`); continue; }
    const rows = Math.max(...Object.values(A.STATES).map(s => s.row + 1)), cols = Math.max(...Object.values(A.STATES).map(s => s.frames));
    if (size.w < cols * A.GRID.w || size.h < rows * A.GRID.h) err(w, `PNG ${size.w}×${size.h}px nhỏ hơn cần thiết ${cols * A.GRID.w}×${rows * A.GRID.h}px`);
    if (size.w % A.GRID.w || size.h % A.GRID.h) err(w, `kích thước PNG không chia hết cho frame ${A.GRID.w}×${A.GRID.h}`);
    for (const [f, ramp] of Object.entries(sh.swap || {})) {
      if (!['skin', 'hair', 'top', 'pants', 'shoes', 'accent'].includes(f)) err(w, `swap "${f}" không phải trường màu hợp lệ`);
      if (!Array.isArray(ramp) || !ramp.length || !ramp.every(h => HEX6.test(h))) err(w, `swap.${f} phải là mảng màu #RRGGBB, màu gốc đứng đầu`);
    }
  }
  if (A.PRESETS.length !== 4) err(P, 'PRESETS cần đúng 4 nhân vật (4 ô)');
  A.PRESETS.forEach((c, i) => characterProblems(c, A).forEach(m => err(`${P} PRESETS[${i}]`, m)));
}
Object.values(PACKS).forEach(checkPack);
// the expanded panel leaves 72px above its edge (#modal in index.html): the character, and its 9px jump, has to fit there
const MAX_RISE = 60;
function riseProblem(A) { // same defaults and rounding as src/sprite.js
  const px = (A.SEAT ?? A.GRID.h - 3) * Math.max(1, Math.round(A.SCALE || 3));
  return px <= MAX_RISE ? null : `nhô lên khỏi mép ${px}px (SEAT × SCALE), tối đa ${MAX_RISE}px`;
}
for (const A of Object.values(PACKS)) { const m = A.GRID?.h > 0 && riseProblem(A); if (m) err(`pack "${A.id}"`, m); }
{ // the check itself: 60 passes, 62 does not, and a pack without SEAT or SCALE gets the defaults (20 × 3, 21 × 3)
  const got = [{ SEAT: 30, SCALE: 2, GRID: { h: 32 } }, { SEAT: 31, SCALE: 2, GRID: { h: 32 } }, { GRID: { h: 23 } }, { GRID: { h: 24 } }].map(A => riseProblem(A) ? 'x' : '.').join('');
  if (got !== '.x.x') err('luật chiều cao nhân vật', `phải ra ".x.x", lại ra "${got}"`);
}

// shared character files: node scripts/check.mjs file.json [--pack <id>]
const args = process.argv.slice(2), pi = args.indexOf('--pack');
const target = PACKS[pi >= 0 ? args[pi + 1] : 'pocket'];
if (!target) err('--pack', `không có bộ nhân vật "${args[pi + 1]}"`);
for (const f of args.filter((_, i) => pi < 0 || (i !== pi && i !== pi + 1))) {
  if (!target) break;
  try { characterProblems(JSON.parse(readFileSync(f, 'utf8')), target).forEach(m => err(f, m)); } catch (e) { err(f, `không đọc được JSON (${e.message})`); }
}

/* ---------- themes ---------- */
// Every theme must define these tokens in each of its modes (base counts for all modes).
export const REQUIRED_TOKENS = ['radius', 'font', 'mono', 'grid-size',
  'bg', 'grid', 'glow', 'card', 'text', 'muted', 'line', 'hair', 'edge', 'accent', 'accent-soft', 'on-accent', 'code',
  'peach', 'peri', 'mint', 'butter', 'rose', 'wait-line', 'peach-t', 'peri-t', 'mint-t', 'butter-t', 'rose-t',
  'note', 'note-text', 'disc', 'shadow', 'shadow-hi', 'qr-ink', 'qr-paper'];
const themes = [];
globalThis.document = { documentElement: { style: { setProperty() {} }, dataset: {} } }; // look.js touches the DOM only in apply()
globalThis.localStorage = { getItem: () => null, setItem() {} };
const look = await import(pathToFileURL(join(root, 'src/look.js')));
const fx = await import(pathToFileURL(join(root, 'src/fx.js')));
const sfx = await import(pathToFileURL(join(root, 'src/sfx.js')));
const life = await import(pathToFileURL(join(root, 'src/life.js')));
for (const f of readdirSync(join(root, 'src/themes')).filter(f => f.endsWith('.js'))) await import(pathToFileURL(join(root, 'src/themes', f)));
for (const t of Object.values(look.themes)) {
  themes.push(t.id);
  const where = `theme "${t.id}"`;
  if (!t.name) err(where, 'thiếu "name"');
  const modes = Object.keys(t.tokens || {}).filter(m => m !== 'base');
  if (!modes.length) err(where, 'cần ít nhất một chế độ (light hoặc dark) trong tokens');
  for (const m of modes) for (const k of REQUIRED_TOKENS)
    if (!(k in (t.tokens.base || {})) && !(k in t.tokens[m])) err(`${where}.${m}`, `thiếu token "--${k}"`);
  for (const [k, reg] of [['fx', fx.styles], ['sound', sfx.packs], ['pack', PACKS]])
    if (!(t.defaults?.[k] in reg)) err(where, `defaults.${k} "${t.defaults?.[k]}" chưa được đăng ký`);
}

/* ---------- colors come from tokens: one check for the CSS of widgets and of index.html ---------- */
function colorProblems(css) {
  const bad = [];
  const hard = css.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|[:\s,(](?:white|black|red|green|blue|gray|grey)\b(?!-)/i);
  if (hard) bad.push(`CSS có màu cứng "${hard[0].trim()}": dùng token (docs/THEMES.md)`);
  if (/data-(mode|theme)/.test(css)) bad.push('CSS không được viết riêng cho data-mode hay data-theme');
  return bad;
}
// The one hard color allowed: the page's background until app.js applies the theme's --bg, against a white flash. This rule, this color, once.
const BEFORE_THEME = /(?<=^html,body\{[^}\n]*)background:var\(--bg,#F7F3EC\)/m;
// the page's <style>, line by line (a space in front: the check wants something before a color name) so the message can say where; comments and token declarations (--x: …) don't count
function pageProblems(html) {
  const blank = s => s.replace(/[^\n]/g, ' ');
  const css = html.replace(/^[\s\S]*?<style[^>]*>|<\/style>[\s\S]*?(?:<style[^>]*>|$)/g, blank)
    .replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(?<![\w-])--[\w-]+\s*:[^;}]*/g, blank).replace(BEFORE_THEME, blank);
  return css.split('\n').flatMap((l, i) => colorProblems(' ' + l).map(m => [i + 1, m]));
}
for (const [line, m] of pageProblems(readFileSync(join(root, 'index.html'), 'utf8'))) err(`index.html:${line}`, m);
{ // the check itself: lines 3, 5, 7, 9, 10, 11 and 13 have to be caught, nothing else (8 is the exception)
  const got = pageProblems('<p style="color:#fff">\n<style>\n.a{--x:#fff;color:#fff}\n/* #fff\n*/.a{color:white}\n.a{--x:#fff}\n[data-mode=dark] .a{gap:0}\n'
    + 'html,body{gap:0;background:var(--bg,#F7F3EC)}\nhtml,body{background:var(--bg,#F7F3EC)}\n.a{background:var(--bg,#F7F3EC)}\nhtml,body{color:#F7F3EC}\n.a{background:\nwhite}\n</style>\n<b>#fff</b>').map(([l]) => l).join();
  if (got !== '3,5,7,9,10,11,13') err('luật CSS index.html', `phải bắt dòng 3,5,7,9,10,11,13, lại bắt "${got}"`);
}

/* ---------- widgets (src/widgets.js): CSS from tokens only, nothing outside the widget's own box. Catches the usual slips, not every one ---------- */
const { WIDGETS } = await import(pathToFileURL(join(root, 'src/widgets.js')));
export function widgetProblems(w) {
  const bad = [], css = String(w.css ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
  if (!/^[a-z][a-z0-9-]*$/.test(w.id ?? '')) bad.push('id chỉ gồm chữ thường, số, gạch nối');
  if (typeof w.mount !== 'function') bad.push('thiếu mount(el, ctx)');
  bad.push(...colorProblems(css));
  if (/@import|url\(/i.test(css)) bad.push('CSS không được tải gì từ ngoài');
  // flat rules only: a rule inside a rule needs a newer browser than the rest of the app (@media and the like may hold rules)
  const own = new RegExp(`^\\.w-${w.id}(?![\\w-])`), open = []; let head = '';
  const plain = s => { for (let was; was !== s;) { was = s; s = s.replace(/\([^()]*\)/g, ''); } return s; }; // no (…): the comma in :is(a,b) splits nothing
  for (const ch of css) {
    if (ch === '{') {
      const h = head.trim(), up = open.at(-1); head = '';
      const kind = /^@(media|supports|container)\b/.test(h) ? 'group' : h.startsWith('@keyframes ') ? 'frames' : 'rule';
      open.push(kind);
      if (up === 'frames') continue;
      if (up === 'rule') bad.push(`"${h}" nằm lồng trong một luật khác: viết phẳng, .w-${w.id} …`);
      else if (kind === 'frames' ? !h.slice(11).startsWith(`w-${w.id}-`) : kind === 'rule' && !plain(h).split(',').every(s => own.test(s.trim())))
        bad.push(`luật "${h}" phải bắt đầu bằng .w-${w.id} (keyframes: tên bắt đầu bằng w-${w.id}-)`);
    } else if (ch === '}') { open.pop(); head = ''; }
    else if (ch === ';') head = '';
    else head += ch;
  }
  return bad;
}
for (const w of WIDGETS) {
  widgetProblems(w).forEach(m => err(`tiện ích "${w.id}"`, m));
  if (WIDGETS.filter(x => x.id === w.id).length > 1) err(`tiện ích "${w.id}"`, 'id bị trùng');
}
// the check itself: each of these has to be caught
for (const css of ['.w-x{color:#fff}', '.w-x{color:white}', '.card{color:var(--text)}', '.w-xy{gap:0}', '[data-mode=dark] .w-x{gap:0}', '@keyframes spin{}', '.w-x{background:url(a.png)}',
  '.w-x{gap:0;.y{gap:0}}', '.w-x{@media print{gap:0}}', '@media print{.card{gap:0}}', '.w-x,.card{gap:0}', ':is(.w-x,.card){gap:0}'])
  if (!widgetProblems({ id: 'x', css, mount() {} }).length) err('luật CSS tiện ích', `không bắt được: ${css}`);
// …and none of these
for (const css of ['@media (max-width:9px){.w-x .x-a{gap:0}.w-x{gap:1px}}', '.w-x :is(b,i:not(a)),.w-x.x-on{gap:0}', '@keyframes w-x-a{0%,50%{gap:0}to{gap:1px}}'])
  widgetProblems({ id: 'x', css, mount() {} }).forEach(m => err('luật CSS tiện ích', `báo nhầm ở ${css}: ${m}`));

/* ---------- card lifecycle (src/life.js) ---------- */
for (const [id, st] of Object.entries(life.STATES)) {
  const where = `trạng thái "${id}"`;
  if (!st.label) err(where, 'thiếu "label"');
  if (st.group != null && !life.GROUPS.includes(st.group)) err(where, `group "${st.group}" phải là một trong ${life.GROUPS.join(', ')} hoặc bỏ trống`);
  if (![true, false, 'still'].includes(st.flow)) err(where, `flow "${st.flow}" phải là true, 'still' hoặc false`);
  for (const k of [st.color, `${st.color}-t`]) if (!REQUIRED_TOKENS.includes(k)) err(where, `màu "${st.color}" cần token bắt buộc "--${k}" (thêm vào REQUIRED_TOKENS và THEMES.md)`);
}
for (const [id, s] of Object.entries(fx.styles)) {
  const where = `phong cách "${id}"`;
  for (const m of Object.keys(life.MOMENTS)) if (typeof s[m] !== 'function') err(where, `thiếu khoảnh khắc bắt buộc "${m}"`);
  if ('fuse' in s && typeof s.fuse !== 'function') err(where, 'fuse (tùy chọn) phải là hàm (g, ms) → Promise');
  for (const [k, f] of Object.entries(s.states || {})) {
    if (!(k in life.STATES)) err(where, `states.${k}: trạng thái chưa đăng ký (defineState trong src/life.js)`);
    if (typeof f !== 'function') err(where, `states.${k} phải là hàm (el) → hàm dừng`);
  }
}

/* ---------- trang "chưa chạy" (src/sw.js) mang bản chép của assets/icon.svg: service worker không nạp file nào ---------- */
if (!readFileSync(join(root, 'src/sw.js'), 'utf8').includes(readFileSync(join(root, 'assets/icon.svg'), 'utf8').replace(/<!--.*?-->/g, '').trim())) err('src/sw.js', 'hình trong ICON khác assets/icon.svg: chép lại (bỏ phần ghi chú)');

/* ---------- cú pháp của giao diện: không bài test nào nạp src/app.js, một dấu ngoặc lệch là trang trắng ---------- */
for (const f of readdirSync(join(root, 'src')).filter(f => f.endsWith('.js'))) {
  const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: readFileSync(join(root, 'src', f)), encoding: 'utf8' });
  if (r.status) err(`src/${f}`, 'sai cú pháp: ' + (r.stderr.split('\n').find(l => /Error/.test(l)) ?? r.stderr.trim()));
}

if (errors.length) { console.error(`✕ ${errors.length} lỗi:\n  ` + errors.join('\n  ')); process.exit(1); }
console.log(`✓ Hợp lệ: bộ nhân vật ${Object.keys(PACKS).join(', ')} · theme ${themes.join(', ')} · phong cách ${Object.keys(fx.styles).join(', ')} · tiện ích ${WIDGETS.map(w => w.id).join(', ')} · trạng thái ${Object.keys(life.STATES).join(', ')}`);
