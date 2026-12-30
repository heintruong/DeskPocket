// Claude controls: model / permission mode / effort chips, their menu, and the `/` `@` suggestions of a prompt input.
// UI only: values are handed to the backend in `cfg` (see docs/UI-SPEC.md §4, §6).
import { settings, set, onChange, DEFAULTS } from './look.js';
import { pasted } from './attach.js';
import { baseName } from './path.js';
import { find, pieces } from './find.js';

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
// what a mode asks about, said where it is picked and in the title of the chips that show it
export const RISK = { ask: 'Chỉ hỏi khi sửa file hoặc làm việc nguy hiểm', edits: 'Tự sửa file trong thư mục, việc nguy hiểm khác vẫn hỏi', bypass: 'Không hỏi gì, kể cả lệnh nguy hiểm' };
export const modeTitle = (t, mode) => RISK[mode] ? `${t} · ${RISK[mode]}` : t;
// the class of a button that shows the mode: "Bỏ qua quyền" is the one mode that looks dangerous
export const risky = (k, v) => k === 'mode' && v === 'bypass' ? ' risk' : '';
const HEAD = { model: 'Model', mode: 'Chế độ quyền', effort: 'Mức suy nghĩ' };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// model names come from outside: a label going into HTML is escaped there
export const label = (k, v) => CFG[k].find(o => o[0] === v)?.[1] ?? v;

/* one floating menu at a time, closed by a click outside or Esc */
let open = null, opener = null, typedIn = null; // opener: the button of a pickMenu, which gets the focus back · typedIn: gets it instead when you leave with Esc
const isOut = el => open && !open.contains(el) && !opener?.contains(el); // the opener is not outside: its own click closes its menu, closing here first would let that click open it again
const outside = e => { if (isOut(e.target)) closeMenu(); };
const onKey = e => { if (e.key === 'Escape' && !e.isComposing) { e.stopPropagation(); closeMenu(typedIn); } };
export function closeMenu(to) {
  const back = opener; opener = typedIn = null;
  if (back) { back.setAttribute('aria-expanded', 'false'); if (open?.contains(document.activeElement)) (to?.isConnected ? to : back).focus(); }
  open?.remove(); open = null;
  document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onKey, true);
}
function show(menu, anchor, below = true) {
  if (!menu.isConnected) document.body.append(menu); // re-appending would replay the menu's entrance animation
  const r = anchor.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
  const x = Math.max(8, Math.min(r.left, innerWidth - w - 8));
  const y = Math.max(8, Math.min(below && r.bottom + 6 + h < innerHeight ? r.bottom + 6 : r.top - 6 - h, innerHeight - h - 8)); // in sight even when the anchor is not
  menu.style.left = x + 'px'; menu.style.top = y + 'px';
}

// the settings in one menu, or just the one named by `only` (a button that stands for one setting shows that setting);
// onPick gets a one-field patch; note: a line on top saying when a change counts
export function cfgMenu(anchor, cfg, onPick, note = '', only = null) {
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu ui';
  m.innerHTML = (note ? `<div class="mnote">${esc(note)}</div>` : '') + Object.entries(CFG).filter(([k]) => !only || k === only).map(([k, opts]) => `<div class="mh">${HEAD[k]}</div>` + opts.map(([v, l]) =>
    `<button class="mi${cfg[k] === v ? ' on' : ''}" data-k="${k}" data-v="${esc(v)}">${esc(l)}${RISK[v] ? `<small${v === 'bypass' ? ' class="warn"' : ''}>${RISK[v]}</small>` : ''}</button>`).join('')).join('');
  m.onclick = e => { const b = e.target.closest('.mi'); if (b) { onPick({ [b.dataset.k]: b.dataset.v }); closeMenu(); } };
  show(m, anchor); open = m;
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
}

// One choice out of a short list: items = [{id, name, note}]; place: what the menu sits next to, when that is not the button. ↑ ↓ Home End move, Tab closes.
// current: the choice in force; none given (null too): the items are things to do and not a choice, and are read out as such. from: the box you typed the command in, if you did.
export function pickMenu(anchor, title, items, current, onPick, place = anchor, from = null) {
  if (opener === anchor) return closeMenu(); // a second click on the button
  closeMenu();
  const held = e => { if (e.repeat && e.key === 'Enter') e.preventDefault(); return e.defaultPrevented; }; // a held Enter would open, pick, open…
  anchor.onkeydown = e => { held(e); }; // returns nothing: `false` from an on… handler would cancel every key
  const m = document.createElement('div'); m.className = 'menu ui sugg'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', title);
  m.innerHTML = `<div class="mh" aria-hidden="true">${esc(title)}</div>` + items.map(o => `<button class="mi${o.id === current ? ' on' : ''}" ${current == null ? 'role="menuitem"' : `role="menuitemradio" aria-checked="${o.id === current}"`} data-id="${esc(o.id)}">${esc(o.name)}<small>${esc(o.note)}</small></button>`).join('');
  const all = [...m.querySelectorAll('.mi')];
  m.onclick = e => { const b = e.target.closest('.mi'); if (b) { closeMenu(); onPick(b.dataset.id); } };
  m.onkeydown = e => {
    if (held(e)) return e.stopPropagation();
    if (e.key === 'Tab') return closeMenu();
    const i = all.indexOf(document.activeElement), n = all.length, to = { ArrowDown: (i + 1) % n, ArrowUp: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); all[to].focus(); }
    e.stopPropagation(); // the desk's own shortcuts wait
  };
  show(m, place); open = m; opener = anchor; typedIn = from; anchor.setAttribute('aria-expanded', 'true');
  (m.querySelector('.on') || all[0]).focus();
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
}

// Sắp xếp lại bàn (docs/UI-SPEC.md §4): chọn một tiêu chuẩn rồi xác nhận. by: tiêu chuẩn đang chọn; onGo(by) khi bấm Sắp xếp
export function tidyMenu(anchor, by, onGo) {
  if (opener === anchor) return closeMenu();
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu ui tidy'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Sắp xếp lại bàn');
  m.innerHTML = `<div class="mh" aria-hidden="true">Sắp xếp lại bàn</div>
   <div class="seg" role="group" aria-label="Xếp theo">${[['name', 'Theo tên'], ['made', 'Theo thời gian tạo']].map(([k, l]) => `<button data-by="${k}" class="${k === by ? 'on' : ''}" aria-pressed="${k === by}">${l}</button>`).join('')}</div>
   <p>Việc, khung và ghi chú trên bàn này sẽ xếp thành lưới. Chỗ bạn tự đặt sẽ đổi.</p>
   <div class="cb"><button class="btn" data-do="no">Thôi</button><button class="btn pri" data-do="go">Sắp xếp</button></div>`;
  m.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (!b.dataset.by) { closeMenu(); if (b.dataset.do === 'go') onGo(by); return; }
    by = b.dataset.by; for (const x of m.querySelectorAll('[data-by]')) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }
  };
  const held = e => { if (e.repeat && e.key === 'Enter') e.preventDefault(); };
  anchor.onkeydown = e => { held(e); }; // returns nothing: `false` from an on… handler would cancel every key
  m.onkeydown = e => { held(e); e.stopPropagation(); }; // Enter held down opens this and no more, and does not open it again once the desk is tidied; the desk's own shortcuts wait
  show(m, anchor, false); open = m; opener = anchor; anchor.setAttribute('aria-expanded', 'true');
  m.querySelector('.pri').focus();
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
}

// What you closed on this desk (docs/UI-SPEC.md §4): [{id, name, count, folder, at}]. Reopening and deleting take two presses (twice).
// The box on top finds words in it (src/find.js). texts(x): what to search in that row besides its name · note(): what cannot be searched right now, or ''.
// ↑ ↓ Home End move between rows, ↑ from the first one goes back to the box, Tab between buttons and out.
// → update(list): the list or its words changed; does nothing once the menu is gone
const WHEN = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' });
export const sizeText=n=>n<1048576?`${Math.max(1,Math.round(n/1024))} KB`:`${(n/1048576).toFixed(1).replace('.',',')} MB`;
export const ago = (at, now = Date.now(), fresh = 'vừa cất') => { const m = Math.floor((now - at) / 60000); return m < 1 ? fresh : m < 60 ? WHEN.format(-m, 'minute') : m < 1440 ? WHEN.format(-Math.floor(m / 60), 'hour') : WHEN.format(-Math.floor(m / 1440), 'day').toLowerCase(); };
const AGAIN = 300; // ms the confirm words must have been there before a press counts as the second one
// A button that wants two presses, with no dialog (docs/UI-SPEC.md §4): the first one only changes its words, for 4 seconds; a double click is not two.
// The button carries data-t, data-l: its words, and what a screen reader says. → press(b, click event): was it the second one? · calm(): back to how it was
export function twice() {
  let armed = null, timer = 0, since = 0; // since: when the button began to say "Bấm lần nữa"
  const say = (b, on) => { b.classList.toggle('sure', on); b.textContent = on ? 'Bấm lần nữa' : b.dataset.t; b.setAttribute('aria-label', on ? `Bấm lần nữa để ${b.dataset.l[0].toLowerCase()}${b.dataset.l.slice(1)}` : b.dataset.l); };
  const calm = () => { clearTimeout(timer); if (armed) say(armed, false); armed = null; };
  return { calm, get armed() { return armed; }, press(b, e) {
    if (armed === b) { if (performance.now() - since < AGAIN) return false; calm(); return true; }
    if (e.detail > 1) return false; // the rest of a double click, perhaps on a row that just moved up
    calm(); armed = b; since = performance.now(); say(b, true); timer = setTimeout(calm, 4000); return false;
  } };
}
const lit = (s, q) => pieces(s, q).map(([t, hit]) => hit ? `<mark>${esc(t)}</mark>` : esc(t)).join('');
export function closedMenu(anchor, list, { reopen, forget, texts, note }) {
  if (opener === anchor) { closeMenu(); return () => {}; }
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu ui shut'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Đã đóng');
  let typing = 0; // the wait after a key
  const two = twice(), btn = (act, t, l) => `<button class="btn" data-do="${act}" data-t="${t}" data-l="${esc(l)}" aria-label="${esc(l)}">${t}</button>`;
  m.innerHTML = `<div class="mtop"><div class="mh" aria-hidden="true">Đã đóng</div><input type="text" placeholder="Tìm theo tên, thư mục, nội dung" aria-label="Tìm trong Đã đóng" spellcheck="false" autocomplete="off"></div><ul></ul><p role="status"></p><div class="mfoot">${btn('all', 'Dọn hết', 'Dọn hết')}</div>`;
  const [box, ul, p, all] = ['input', 'ul', 'p', '[data-do=all]'].map(q => m.querySelector(q));
  const rows = () => [...ul.children];
  const draw = () => {
    clearTimeout(typing); typing = 0; two.calm();
    const q = box.value.trim(), by = new Map(list.map(x => [x.id, x]));
    const hits = find(q, list.map(x => ({ id: x.id, name: x.name || 'Việc mới', texts: texts(x) })));
    ul.innerHTML = hits.map(({ id, snippet }) => { const x = by.get(id), n = x.name || 'Việc mới', f = folderName(x.folder);
      return `<li data-id="${esc(id)}"><div><span title="${esc(n)}">${lit(n, q)}</span><small title="${esc(x.folder ?? '')}">${x.count > 1 ? `${x.count} card · ` : ''}${lit(f, q)} · ${ago(x.at)}</small></div>${btn('reopen', 'Mở lại', `Mở lại: ${n}`)}${btn('forget', 'Xóa hẳn', `Xóa hẳn: ${n}`)}${snippet && snippet !== f ? `<small class="sn">${lit(snippet, q)}</small>` : ''}</li>`; }).join('');
    p.textContent = [q && !hits.length ? 'Không thấy việc nào khớp.' : '', q ? note() : ''].filter(Boolean).join(' ');
    all.parentElement.hidden = !!q; // it clears everything, not just the rows you see
    all.setAttribute('aria-label', all.dataset.l = `Dọn hết ${list.length} mục, không mở lại được`);
    m.style.minHeight = q ? m.style.minHeight : ''; show(m, anchor, false); m.style.minHeight = m.offsetHeight + 'px'; // while you type it may grow, not shrink: the box stays put
  };
  box.oninput = () => { clearTimeout(typing); typing = setTimeout(() => { if (open !== m) return; draw(); m.scrollTop = 0; }, 120); }; // closed meanwhile: drawing would put it back on the page
  m.onclick = e => {
    const b = e.target.closest('[data-do]'); if (!b || !two.press(b, e)) return;
    const id = b.closest('li')?.dataset.id;
    if (b.dataset.do === 'reopen') { closeMenu(); reopen(id); } else forget(id ?? null);
  };
  m.onkeydown = e => {
    e.stopPropagation(); // the desk's own shortcuts wait
    if (e.isComposing) return;
    if (e.repeat && ['Enter', ' '].includes(e.key) && e.target !== box) e.preventDefault(); // a held key is one press
    const inBox = e.target === box;
    if (inBox && !['ArrowDown', 'Tab'].includes(e.key)) return; // the rest is for the text
    if (typing) draw(); // before the focus moves to a row: drawn later, the row would go from under it
    const l = rows(), i = l.indexOf(document.activeElement.closest('li')), n = l.length, act = document.activeElement.dataset.do;
    const to = { ArrowDown: Math.min(i + 1, n - 1), ArrowUp: i < 0 ? n - 1 : i - 1, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); (l[to]?.querySelector(`[data-do="${act === 'forget' ? act : 'reopen'}"]`) ?? box).focus();
  };
  m.addEventListener('focusout', e => { if (e.target === two.armed) two.calm(); if (e.relatedTarget && open === m && isOut(e.relatedTarget)) closeMenu(); });
  draw(); open = m; opener = anchor; anchor.setAttribute('aria-expanded', 'true');
  box.focus();
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
  return l => {
    if (open !== m) return;
    if (!l.length) return closeMenu();
    if (l === list && !box.value.trim()) return; // only the words came, and nothing is searched: a button that waits for its second press keeps waiting
    const a = document.activeElement, i = m.contains(a) ? rows().indexOf(a.closest('li')) : -1, act = a.dataset?.do, top = m.scrollTop;
    list = l; draw(); m.scrollTop = top;
    if (i >= 0) (rows()[Math.min(i, rows().length - 1)]?.querySelector(`[data-do="${act}"]`) ?? box).focus({ preventScroll: true });
  };
}

// The Claude Code sessions of this tab, from a terminal or the desktop app (docs/UI-SPEC.md §4): load() → [{id, name, folder, at, status}], newest first. Typing filters by name and
// folder; ↑ ↓ Home End move, Enter in the field takes the first row. The menu is there at once, the rows come when the daemon has read them
export function termMenu(anchor, load, onPick) {
  if (opener === anchor) return closeMenu();
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu ui term'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Phiên Claude Code'); m.tabIndex = -1;
  const say = t => { m.innerHTML = `<div class="mh" aria-hidden="true">Phiên Claude Code</div><p role="status">${esc(t)}</p>`; show(m, anchor); };
  const rows = () => [...m.querySelectorAll('.mi')];
  m.onclick = e => { const b = e.target.closest('.mi'); if (b) { closeMenu(); onPick(b.dataset.id); } };
  m.onkeydown = e => {
    e.stopPropagation(); // the desk's own shortcuts wait
    if (e.key === 'Tab') return closeMenu();
    const l = rows(), i = l.indexOf(document.activeElement), inp = m.querySelector('input');
    if (e.isComposing || !l.length) return;
    if (e.target === inp && e.key === 'Enter') { e.preventDefault(); if (!e.repeat) l[0].click(); return; }
    if (e.target === inp && ['Home', 'End'].includes(e.key)) return; // the caret's own keys
    const to = { ArrowDown: Math.min(i + 1, l.length - 1), ArrowUp: i - 1, Home: 0, End: l.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); (l[to] ?? inp).focus(); }
  };
  say('Đang tìm…'); open = m; opener = anchor; anchor.setAttribute('aria-expanded', 'true'); m.focus();
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
  load().then(l => {
    if (open !== m) return;
    if (!l.length) return say('Tab này chưa có phiên Claude Code nào để tiếp.');
    m.innerHTML = '<div class="mtop"><div class="mh" aria-hidden="true">Phiên Claude Code</div><input type="text" placeholder="Tìm theo tên hoặc thư mục" aria-label="Tìm phiên theo tên hoặc thư mục" autocomplete="off" spellcheck="false"></div><div class="mrows"></div>';
    const inp = m.querySelector('input'), box = m.querySelector('.mrows'), by = new Map(l.map(x => [x.id, x]));
    const draw = () => {
      box.innerHTML = find(inp.value, l.map(x => ({ id: x.id, name: x.name, texts: [x.folder ?? ''] }))).map(({ id }) => { const x = by.get(id), n = x.name || 'Phiên chưa có tên';
        return `<button class="mi" data-id="${esc(id)}" title="${esc(n)}"><span>${esc(n)}</span><small title="${esc(x.folder ?? '')}">${x.status ? '<b>Đang mở</b> · ' : ''}${x.folder ? `${esc(folderName(x.folder))} · ` : ''}${ago(x.at, undefined, 'vừa xong')}</small></button>`; }).join('') || '<p role="status">Không có phiên nào khớp.</p>';
      m.scrollTop = 0;
    };
    inp.oninput = draw; draw(); show(m, anchor); box.style.minHeight = box.offsetHeight + 'px'; // fewer rows: the menu keeps its size, so the field stays under your eyes
    inp.focus();
  }, e => { if (open === m) say(e.message); });
}

// Work folder of a root card: one folder per root, its whole branch works there (cfg.folder).
// null = no folder (Claude reads and edits no files; the user's MCP servers still work); undefined = not chosen yet.
// A card may work in a copy of the repo of its own (`apart`, a git worktree): what you know it by is still the folder you picked.
export const homeOf = c => c.apart ? c.apart.from : c.cfg.folder;
export const branchName = a => a.branch.replace(/^deskpocket\//, '');
export const copyTitle = (a, at) => `Bản riêng của ${a.from}, nhánh ${a.branch}\nNằm ở ${at}`;
export const folderName = f => f === null ? 'Không thư mục' : f ? baseName(f) : 'Chọn thư mục';
export function folderMenu(anchor, current, folders, onPick, onBrowse) {
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu ui';
  m.innerHTML = `<div class="mh">Thư mục làm việc</div>` +
    folders.map((f, i) => `<button class="mi${current === f ? ' on' : ''}" data-i="${i}">${esc(folderName(f))}<small>${esc(f)}</small></button>`).join('') +
    `<button class="mi${current === null ? ' on' : ''}" data-none>Không thư mục<small>Claude không đọc hay sửa file; công cụ MCP đã cài vẫn dùng được</small></button>` +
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
  if (inp) inp.onkeydown = e => { // no field when there is no agent to choose
    if (e.key !== 'Enter' || e.isComposing) return;
    const r = parse(inp.value);
    if (r.error) return onError(r.error);
    closeMenu(); onPick(r.id);
  };
  show(m, anchor); open = m; (inp ?? m.querySelector('a'))?.focus();
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
}

// top bar: the defaults a new (hand-made) card starts from. Returns a redraw function.
export function initTopBar(el) {
  const draw = () => { const c = settings.claude; el.innerHTML = Object.keys(CFG).map(k => `<button class="cfgc${k === 'model' ? ' acc' : ''}${risky(k, c[k])}" data-k="${k}" title="${modeTitle(`${HEAD[k]} mặc định cho card mới`, k === 'mode' && c[k])}">${esc(label(k, c[k]))}<span class="car">▾</span></button>`).join(''); };
  el.onclick = e => { const b = e.target.closest('.cfgc'); if (b) cfgMenu(b, settings.claude, p => set({ claude: { ...settings.claude, ...p } }), '', b.dataset.k); };
  onChange((_, p) => p.claude && draw()); draw();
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
