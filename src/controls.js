// Claude controls: model / permission mode / effort chips, their menu, and the `/` `@` suggestions of a prompt input.
// UI only: values are handed to the backend in `cfg` (see docs/UI-SPEC.md §4, §6).
import { settings, set, DEFAULTS } from './look.js';
import { pasted } from './attach.js';

export const CFG = {
  model:  [['opus', 'Opus'], ['sonnet', 'Sonnet'], ['fable', 'Fable'], ['haiku', 'Haiku']], // until the account's own list arrives: setModels
  mode:   [['ask', 'Hỏi từng lần'], ['edits', 'Tự nhận sửa file'], ['plan', 'Plan mode'], ['bypass', 'Bỏ qua quyền']],
  effort: [['low', 'Thấp'], ['medium', 'Vừa'], ['high', 'Cao'], ['xhigh', 'Rất cao'], ['max', 'Tối đa']],
};
// The models of the account on show ([{id, name}], from Claude Code); none given: the list stays. Called on every change of desk
// or of the accounts. The daemon refuses anything outside these lists, so a value saved by another version or for another
// account falls back to the default, or to the first of the list.
export function setModels(list) {
  if (list?.length) CFG.model = list.map(m => [m.id, m.name]);
  const c = settings.claude, has = (k, v) => CFG[k].some(o => o[0] === v);
  const fix = Object.keys(CFG).filter(k => !has(k, c[k])).map(k => [k, has(k, DEFAULTS.claude[k]) ? DEFAULTS.claude[k] : CFG[k][0][0]]);
  if (fix.length) set({ claude: { ...c, ...Object.fromEntries(fix) } });
}
setModels();
if (![null, undefined].includes(settings.claude.folder) && typeof settings.claude.folder !== 'string') delete settings.claude.folder;
// what a mode does without asking, said where it is picked and in the title of the chips that show it
export const RISK = { edits: 'Claude tự sửa và xóa file trong thư mục, không hỏi', bypass: 'Claude chạy mọi lệnh, không hỏi' };
export const modeTitle = (t, mode) => RISK[mode] ? `${t} · ${RISK[mode]}` : t;
const HEAD = { model: 'Model', mode: 'Chế độ quyền', effort: 'Mức suy nghĩ' };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// model names come from outside: a label going into HTML is escaped there
export const label = (k, v) => CFG[k].find(o => o[0] === v)?.[1] ?? v;

/* one floating menu at a time, closed by a click outside or Esc */
let open = null, opener = null; // opener: the button of a pickMenu, which gets the focus back
const outside = e => { if (open && !open.contains(e.target) && !opener?.contains(e.target)) closeMenu(); }; // the opener's own click closes its menu (pickMenu)
const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); } };
export function closeMenu() {
  const back = opener; opener = null;
  if (back) { back.setAttribute('aria-expanded', 'false'); if (open?.contains(document.activeElement)) back.focus(); }
  open?.remove(); open = null;
  document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onKey, true);
}
function show(menu, anchor, below = true) {
  if (!menu.isConnected) document.body.append(menu); // re-appending would replay the menu's entrance animation
  const r = anchor.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
  const x = Math.max(8, Math.min(r.left, innerWidth - w - 8));
  const y = below && r.bottom + 6 + h < innerHeight ? r.bottom + 6 : Math.max(8, r.top - 6 - h);
  menu.style.left = x + 'px'; menu.style.top = y + 'px';
}

// the three settings in one menu; onPick gets a one-field patch; note: a line on top saying when a change counts
export function cfgMenu(anchor, cfg, onPick, note = '') {
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu ui';
  m.innerHTML = (note ? `<div class="mnote">${esc(note)}</div>` : '') + Object.entries(CFG).map(([k, opts]) => `<div class="mh">${HEAD[k]}</div>` + opts.map(([v, l]) =>
    `<button class="mi${cfg[k] === v ? ' on' : ''}" data-k="${k}" data-v="${esc(v)}">${esc(l)}${RISK[v] ? `<small${v === 'bypass' ? ' class="warn"' : ''}>${RISK[v]}</small>` : ''}</button>`).join('')).join('');
  m.onclick = e => { const b = e.target.closest('.mi'); if (b) { onPick({ [b.dataset.k]: b.dataset.v }); closeMenu(); } };
  show(m, anchor); open = m;
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
}

// One choice out of a short list: items = [{id, name, note}]; place: what the menu sits next to, when that is not the button. ↑ ↓ Home End move, Tab closes.
export function pickMenu(anchor, title, items, current, onPick, place = anchor) {
  if (opener === anchor) return closeMenu(); // a second click on the button
  closeMenu();
  const held = e => { if (e.repeat && e.key === 'Enter') e.preventDefault(); return e.defaultPrevented; }; // a held Enter would open, pick, open…
  anchor.onkeydown = e => { held(e); }; // returns nothing: `false` from an on… handler would cancel every key
  const m = document.createElement('div'); m.className = 'menu ui sugg'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', title);
  m.innerHTML = `<div class="mh" aria-hidden="true">${esc(title)}</div>` + items.map(o => `<button class="mi${o.id === current ? ' on' : ''}" role="menuitemradio" aria-checked="${o.id === current}" data-id="${esc(o.id)}">${esc(o.name)}<small>${esc(o.note)}</small></button>`).join('');
  const all = [...m.querySelectorAll('.mi')];
  m.onclick = e => { const b = e.target.closest('.mi'); if (b) { closeMenu(); onPick(b.dataset.id); } };
  m.onkeydown = e => {
    if (held(e)) return e.stopPropagation();
    if (e.key === 'Tab') return closeMenu();
    const i = all.indexOf(document.activeElement), n = all.length, to = { ArrowDown: (i + 1) % n, ArrowUp: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); all[to].focus(); }
    e.stopPropagation(); // the desk's own shortcuts wait
  };
  show(m, place); open = m; opener = anchor; anchor.setAttribute('aria-expanded', 'true');
  (m.querySelector('.on') || all[0]).focus();
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
}

// Work folder of a root card: one folder per root, its whole branch works there (cfg.folder).
// null = no folder (Claude only talks, reads and edits no files); undefined = not chosen yet.
export const folderName = f => f === null ? 'Không thư mục' : f ? f.split('/').filter(Boolean).at(-1) : 'Chọn thư mục';
export function folderMenu(anchor, current, folders, onPick, onBrowse) {
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu ui';
  m.innerHTML = `<div class="mh">Thư mục làm việc</div>` +
    folders.map((f, i) => `<button class="mi${current === f ? ' on' : ''}" data-i="${i}">${esc(folderName(f))}<small>${esc(f)}</small></button>`).join('') +
    `<button class="mi${current === null ? ' on' : ''}" data-none>Không thư mục<small>Chỉ trò chuyện, Claude không đọc hay sửa file</small></button>` +
    `<button class="mi" data-browse>Chọn thư mục khác…</button>`;
  m.onclick = e => {
    const b = e.target.closest('.mi'); if (!b) return; closeMenu();
    if ('browse' in b.dataset) onBrowse?.(); else onPick('none' in b.dataset ? null : folders[+b.dataset.i]);
  };
  show(m, anchor); open = m;
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
}

// The `+` of the account tabs: pick an instance that is not open, or type the name of a new one after `claude-` and press Enter.
// html: addMenuHtml(list) · parse(typed) → {id} | {error}: newInstance (both in src/desks.js). A wrong name keeps the menu open.
export function addMenu(anchor, html, parse, onPick, onError) {
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu ui';
  m.innerHTML = html;
  const inp = m.querySelector('input');
  m.onclick = e => { const b = e.target.closest('.mi'); if (b) { closeMenu(); onPick(b.dataset.inst); } };
  inp.onkeydown = e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    const r = parse(inp.value);
    if (r.error) return onError(r.error);
    closeMenu(); onPick(r.id);
  };
  show(m, anchor); open = m; inp.focus();
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
}

// top bar: the defaults a new (hand-made) card starts from. Returns a redraw function.
export function initTopBar(el) {
  const draw = () => { const c = settings.claude; el.innerHTML = Object.keys(CFG).map(k => `<button class="cfgc${k === 'model' ? ' acc' : ''}" data-k="${k}" title="${modeTitle(`${HEAD[k]} mặc định cho card mới`, k === 'mode' && c[k])}">${esc(label(k, c[k]))}<span class="car">▾</span></button>`).join(''); };
  el.onclick = e => { const b = e.target.closest('.cfgc'); if (b) cfgMenu(b, settings.claude, p => { set({ claude: { ...settings.claude, ...p } }); draw(); }); };
  draw();
  return draw;
}

// `/` at the start of the input lists commands, `@` lists files. ↑ ↓ Enter/Tab pick, Esc closes.
// commands() → [{name:'/plan', hint}] · files() → ['src/app.js']: functions, because an input is wired once but both lists
// change later (files arrive from the backend, per folder); they are read on every keystroke. onCommand(name): a command was picked. onFiles(files): files were pasted.
// A `files` event on the input means a list just arrived: an `@` being typed gets its menu without another key.
export function attachInput(input, { commands, files, onCommand, onFiles }) {
  input.addEventListener('paste', e => { const fs = pasted(e.clipboardData); if (fs.length) { e.preventDefault(); onFiles?.(fs); } });
  let menu = null, items = [], idx = 0, at = 0, kind = null;
  const close = () => { menu?.remove(); menu = null; kind = null; };
  const draw = () => {
    menu ??= Object.assign(document.createElement('div'), { className: 'menu sugg ui' });
    menu.innerHTML = items.map((it, i) => `<button class="mi${i === idx ? ' on' : ''}" data-i="${i}"><b>${esc(it.name)}</b>${it.hint ? `<small>${esc(it.hint)}</small>` : ''}</button>`).join('');
    menu.onpointerdown = e => { e.preventDefault(); const b = e.target.closest('.mi'); if (b) pick(+b.dataset.i); }; // keep focus in the input
    show(menu, input, false);
    menu.querySelector('.mi.on')?.scrollIntoView({ block: 'nearest' });
  };
  const update = () => {
    const before = input.value.slice(0, input.selectionStart);
    let m;
    if ((m = before.match(/^\/(\S*)$/))) { kind = '/'; items = commands().filter(c => c.name.startsWith('/' + m[1].toLowerCase())); }
    else if ((m = before.match(/(?:^|\s)@(\S*)$/))) { kind = '@'; at = before.length - m[1].length - 1; items = files().filter(f => f.toLowerCase().includes(m[1].toLowerCase())).slice(0, 8).map(f => ({ name: '@' + f })); }
    else return close();
    if (!items.length) return close();
    idx = Math.min(idx, items.length - 1); draw();
  };
  const pick = i => {
    const it = items[i]; if (!it) return;
    if (kind === '/') { input.value = ''; close(); onCommand?.(it.name); return; }
    const v = input.value, pos = input.selectionStart;
    input.value = v.slice(0, at) + it.name + ' ' + v.slice(pos); close(); input.focus();
  };
  input.addEventListener('input', () => { idx = 0; update(); });
  input.addEventListener('files', update);
  input.addEventListener('blur', () => setTimeout(close, 120));
  // capture: runs before the input's own Enter/Esc handlers, so picking never also sends or closes the composer
  input.addEventListener('keydown', e => {
    if (!menu) return;
    const nav = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (nav) { e.preventDefault(); idx = (idx + nav + items.length) % items.length; draw(); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); pick(idx); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  }, true);
}
