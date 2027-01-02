// Settings (gear icon): a <dialog> with a list of pages: the account of the desk on show, look, permissions, browser, notifications, connection
// (src/remote.js), copies of repos (src/owns.js), characters. On a phone, and on another device, some are left out (`has`).
import { settings, set, onChange, themes, theme, styles, packs, PACKS, pack, roster, setRoster } from './look.js';
import { settingsHtml, usageHtml, row } from './desks.js';
import { CFG, RISK } from './controls.js';
import { mount } from './sprite.js';
import { characterProblems } from './validate.js';
import { permission, askPermission } from './notify.js';
import { createRemotePage } from './remote.js';
import { createOwnsPage } from './owns.js';
import { createRemovePage } from './remove.js';
import { install, onWay, way } from './install.js';
import { BOX_GUIDE, boxOffer, offer } from './release.js';
import { phone } from './state.js';
import { copy } from './ui.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const opt = (v, l, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
const FIELD = { hairStyle: 'Đầu', outfit: 'Trang phục', accessory: 'Cầm tay', skin: 'Da', hair: 'Tóc/mũ', top: 'Áo', pants: 'Quần', shoes: 'Giày', accent: 'Điểm nhấn' };
// why notifications cannot be switched on, by what the browser says
const BLOCKED = { none: 'Trình duyệt này không hiện được thông báo.', default: 'Trình duyệt chưa cho phép hiện thông báo. Bật lại công tắc để được hỏi lại.',
  denied: 'Trình duyệt đang chặn thông báo của DeskPocket. Bấm biểu tượng cạnh địa chỉ trang, cho phép Thông báo, rồi bật lại ở đây.' };
// what the Trình duyệt card needs, by what probe (src/live.js) found
const STEPS = 'Mở <code>chrome://extensions</code> (Edge: <code>edge://extensions</code>), bật <b>Chế độ dành cho nhà phát triển</b>, bấm <b>Tải tiện ích đã giải nén</b> rồi chọn thư mục <code>extension</code> trong thư mục DeskPocket. Xong thì tải lại trang này.';
const LIVE = { ok: 'Đã nối với tiện ích. Khi agent điều khiển một tab trong trình duyệt này, tab đó hiện trên card Trình duyệt; phóng to card để xem rõ và thao tác.',
  none: 'Chưa thấy tiện ích DeskPocket. ' + STEPS, old: 'Tiện ích DeskPocket khác bản với app. Mở <code>chrome://extensions</code>, bấm nút tải lại ở tiện ích DeskPocket, rồi tải lại trang này.',
  browser: 'Chỉ dùng được khi mở DeskPocket trong Chrome hoặc Edge.' };
// the two things to paste while installing it: the browser's page of extensions (a page may not open it), and the folder, when the daemon told where it is
const clips = () => { const page = (/Edg\//.test(navigator.userAgent) ? 'edge' : 'chrome') + '://extensions', dir = hooks.ext?.();
  return `<div class="btns wrap"><button class="btn" data-clip="${page}">Sao chép ${page}</button>${dir ? `<button class="btn" data-clip="${esc(dir)}" title="${esc(dir)}">Sao chép đường dẫn thư mục extension</button>` : ''}</div>`; };
let liveIs = null; // what probe said, null while it is asking
const PAGES = { acct: 'Tài khoản', look: 'Giao diện', perm: 'Quyền', own: 'Bản riêng', browser: 'Trình duyệt', notify: 'Thông báo', link: 'Kết nối', chars: 'Nhân vật', app: 'Ứng dụng' };
// only the machine itself opens the door to others; a phone has no desk to watch a browser on, and no characters to dress
const has = id => id === 'link' ? link?.side() === 'local' : id === 'app' ? link?.side() === 'local' || !!globalThis.isSecureContext : !(phone.on && ['browser', 'chars'].includes(id));
let el, pane, toggleBtn, tab = 'look', sel = 0, pose = 'idle', big, hooks, link, owns, gone;
// the account page: the account it was drawn for · its HTML below the name field · asking before the tab is closed · a command is on its way
let shown, rest, usage, asking = false, busy = false;
let sure = 0, calm = 0; // the button that turns DeskPocket off waits for its second click since `sure` (0: it does not) · ms timer that takes it back

const SWITCH = { // the switches, by data-sw
  pin: on => set({ autoPin: on }), chars: on => set({ showChars: on }), notify: setNotify,
  live: on => set({ live: on }), boot: setBoot,
  cmd: on => set({ auto: { ...settings.auto, cmd: on } }), mcp: on => set({ auto: { ...settings.auto, mcp: on } }),
};

export function initPanel(h) {
  hooks = h; el = document.getElementById('panel'); toggleBtn = h.button;
  link = createRemotePage({ remote: h.remote, toast: h.toast, changed: s => { drawNav(); h.side?.(s); } });
  owns = createOwnsPage({ owns: h.owns, toast: h.toast, far: () => link.side() === 'remote' });
  gone = createRemovePage({ app: h.app, owns: h.owns, toast: h.toast, running: h.running, done: () => togglePanel(false) }); // the notice on the desk says the rest
  el.innerHTML = `<div class="fh"><h2 id="pn-title">Cài đặt</h2><button class="ico" data-close aria-label="Đóng">✕</button></div>
    <nav class="pn-nav" aria-label="Mục cài đặt">${Object.entries(PAGES).map(([id, l]) => `<button class="pn-tab" data-tab="${id}">${l}</button>`).join('')}</nav>
    <div class="pn-body" role="region" tabindex="-1"></div>`;
  pane = el.querySelector('.pn-body'); drawNav();
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.tab) show(d.tab);
    else if (d.color) saveAcct({ color: d.color });
    else if (d.do) act(d.do, b);
    else if ('close' in d) togglePanel(false);
    else if (d.mode) set({ mode: d.mode });
    else if ('try' in d) { togglePanel(false); hooks.preview(); } // it plays on the desk
    else if (d.sel) { sel = +d.sel; render(); }
    else if (d.pose) { pose = d.pose; big?.set(pose); el.querySelectorAll('[data-pose]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); }
    else if ('reset' in d) { setRoster(undefined); render(); }
    else if ('copy' in d) copied(JSON.stringify(roster()[sel], null, 2), 'Đã sao chép JSON nhân vật');
    else if (d.clip) copied(d.clip, 'Đã sao chép');
    else if ('import' in d) importChar();
    else if ('install' in d) install().catch(e => hooks.toast(e.message));
    else if ('quit' in d) quit(b);
    else if (d.act) hooks.answer(d.act);
  });
  el.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.set === 'volume') set({ volume: +t.value });
    else if (t.dataset.c && t.tagName === 'INPUT') editChar(t.dataset.c, t.value); // live: colors, name
  });
  el.addEventListener('change', e => {
    const t = e.target, d = t.dataset;
    if (d.acct) saveAcct({ name: t.value }); // Enter, or the field lost focus
    else if (d.cfg) hooks.cfg({ [d.cfg]: t.value });
    else if (d.sw) SWITCH[d.sw](t.checked);
    else if (d.kind) set({ notify: { ...settings.notify, [d.kind]: t.checked } });
    else if (d.set && d.set !== 'volume') set({ [d.set]: t.value });
    else if (d.c && t.tagName === 'SELECT') { editChar(d.c, t.value); render(); }
  });
  // a click on the backdrop closes; a selection dragged out of a field onto it does not
  let down = false;
  el.addEventListener('pointerdown', e => { down = e.target === el; });
  el.addEventListener('click', e => { if (down && e.target === el) togglePanel(false); });
  // the desk's shortcuts stay out, also when what had the focus is gone and keys land on the page. Esc closes here, not natively: the name being typed is saved first
  window.addEventListener('keydown', e => {
    if (!open()) return;
    if (!((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('[data-hold]'))) e.stopPropagation(); // the button held to delete (src/owns.js) listens for these two itself, and stops them there
    if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); togglePanel(false); }
  }, true);
  el.addEventListener('close', () => { if (!open() && el.contains(document.getElementById('toast'))) closed(); }); // the browser closed it by itself
  onWay(() => { if (tab === 'app') render(); });
  globalThis.navigator?.permissions?.query({ name: 'notifications' }).then(s => { s.onchange = render; }, () => {}); // allowed or blocked in the browser itself: the switch follows
  // redrawn when a setting changed, here or in another tab (`remote`: always, your hand is not on it); not while you drag the volume or type a character's name, nor for what a widget stores, nor under the browser's question (notifyTip)
  onChange((_, patch, remote) => { if ('live' in patch && open() && tab === 'browser') askLive(); else if (remote || !('volume' in patch || 'characters' in patch || 'widgets' in patch || 'notifyTip' in patch)) render(); });
}

const open = () => !!el?.open;
const copied = async (text, say) => hooks.toast(await copy(text) ? say : 'Trình duyệt không cho sao chép ở đây');
// which pages there are: when the layout or the side changes, the page you are on may be gone
function drawNav() { if (!pane) return; for (const b of el.querySelectorAll('[data-tab]')) b.hidden = !has(b.dataset.tab); if (!has(tab)) open() ? show('acct') : tab = 'look'; }
/** The layout changed between phone and desk (src/app.js). */
export const syncPanel = () => { if (!pane) return; drawNav(); rest = null; render(); };
/** The accounts or the desk on show changed (src/app.js): the account page follows. */
export const drawAccount = () => { if (tab === 'acct') render(); };
/** What there is to say about a new version changed (src/app.js). */
export const drawApp = () => { if (tab === 'app') render(); };

// Name and color go together (desks.set takes both). The name is the one in the field: a color picked right after typing
// must not send the old name. Refused (an empty name…): say why, and the field goes back.
function saveAcct(patch) {
  const a = hooks.account().list?.find(x => x.id === shown), inp = el.querySelector('[data-acct=name]');
  if (!a || !inp) return;
  const next = { name: inp.value.trim() || a.name, color: a.color, ...patch };
  if (next.name.trim() === a.name && next.color === a.color) { if (inp !== document.activeElement) inp.value = a.name; return; }
  hooks.desks.set(a.id, next).catch(e => { hooks.toast(e.message); if (shown === a.id && inp.isConnected) inp.value = a.name; render(); });
}
// A button of the account page. While its command is on its way every one of them is locked: a double click sends once.
const lock = () => el.querySelectorAll('[data-do]').forEach(b => b.disabled = busy);
function act(name, b) {
  if (name === 'ask' || name === 'keep') { asking = name === 'ask'; render(); focusOn('do', asking ? 'keep' : 'ask'); pane.scrollTop = pane.scrollHeight; return; } // the question is at the bottom
  busy = true; lock();
  (name === 'fetch' ? hooks.app.agent() : hooks.desks[name](shown, b.dataset.kind)).catch(e => hooks.toast(e.message)).finally(() => {
    busy = false; if (name === 'remove') asking = false; lock(); render();
    if (open() && document.activeElement === document.body) focusOn('do', name); // a locked button loses the focus
  });
}
// What did not change stays: the name field while you type in it, and a button under the pointer (a rebuilt one swallows the click).
function renderAcct() {
  const { acct: a, list } = hooks.account();
  let inp = pane.querySelector('[data-acct=name]');
  if (!a) { shown = undefined; pane.innerHTML = '<p class="hint">Đang chờ danh sách tài khoản…</p>'; return; }
  if (a.id !== shown || !inp) { // another account, or the page was not on show: all of it anew
    inp?.blur(); // a name being typed is saved for the account it was typed for
    if (a.id !== shown) asking = false;
    shown = a.id; rest = inp = null; pane.innerHTML = '';
  }
  const t = document.createElement('template');
  t.innerHTML = settingsHtml(a, list, settings.claude, CFG, { asking, risk: RISK[settings.claude.mode], login: link.side() !== 'remote', tabs: !phone.on, getting: hooks.getting() });
  const first = t.content.firstElementChild; // the row of the name
  if (!inp) pane.append(first); else { first.remove(); if (inp !== document.activeElement) inp.value = a.name; }
  if (t.innerHTML !== rest) { rest = t.innerHTML; while (pane.children.length > 1) pane.lastChild.remove(); pane.append(t.content); usage = null; }
  const use = usageHtml(a, Date.now()); // on its own: it changes after every turn, and must not close a menu that is open on this page
  if (use !== usage) pane.querySelector('.usage').innerHTML = usage = use;
  lock();
}
/** `on` is what you want, and is kept at once: the browser may say yes much later (from its address bar, or after a reload under its question), and
 *  notifications then just work. They show, and the switch looks on, only with both (notifyNow in src/app.js, PAGE.notify).
 *  The browser is asked here, on your click, and nowhere else: from the switch, or from the offer on the desk (drawTip in src/app.js), which brings
 *  the `kinds` to switch on with it. Either one answers the offer for good. → the permission afterwards */
export async function setNotify(on, kinds) {
  set({ notifyTip: false, notify: { ...settings.notify, ...(on && kinds), on } });
  if (on) await askPermission();
  render();
  return permission();
}
// Work that is running stops with it: then the button says how much, and asks for a second click. Like Gỡ in src/remote.js: a double click is not two
const AGAIN = 300, CALM = 4000;
function quit(b) {
  const now = performance.now(), n = hooks.running();
  if (n && !sure) { sure = now; clearTimeout(calm); calm = setTimeout(() => { sure = 0; if (tab === 'app') render(); }, CALM); return render(); }
  if (n && now - sure < AGAIN) return;
  clearTimeout(calm); sure = 0; b.disabled = true;
  hooks.quit().then(() => togglePanel(false), e => { hooks.toast(e.message); render(); }); // the notice on the desk says that it is off
}
// Starts with the machine? Only the machine knows: you may have switched it off in its own settings. null while it is being asked, or when it did not say
let boot = null;
const canBoot = () => link.side() === 'local' && hooks.app?.info()?.kind === 'installed';
const askBoot = () => { boot = null; if (canBoot()) setBoot(null); };
function setBoot(on) { return hooks.app.autostart(on).then(v => { boot = v; }, e => { hooks.toast(e.message); }).finally(() => { if (tab === 'app') render(); }); }
// The version that runs, and what can be done about a newer one: the same answers as the pill on the desk
function version() {
  const i = hooks.app?.info(), o = offer(hooks.release()); if (!i) return '';
  const notes = `<a href="https://github.com/heintruong/DeskPocket/releases" target="_blank" rel="noopener">Có gì mới</a>`;
  return row('version', `DeskPocket ${esc(i.version)}`, o ? `${esc(o.text)} ${notes}` : notes, at => `<div class="btns wrap" ${at} role="group">${o ? [o.no, o.yes].filter(Boolean).map(a => `<button class="btn${a === o.yes ? ' pri' : ''}" data-act="${a[0]}">${a[1]}</button>`).join('') : ''}</div>`);
}
function askLive() {
  liveIs = null; render();
  if (settings.live) hooks.live().then(v => { liveIs = v; if (tab === 'browser') render(); });
}
// text packs: all 6 colors; sheet packs: only the ramps the chosen sheet declares as swappable
const colorFields = (P, c) => P.kind === 'sheet' ? Object.keys(P.SHEETS[c.sheet]?.swap || {}) : ['skin', 'hair', 'top', 'pants', 'shoes', 'accent'];

function importChar() {
  const text = prompt(`Dán JSON nhân vật của bộ "${pack().name}" (xem docs/CHARACTERS.md):`);
  if (!text) return;
  let c; try { c = JSON.parse(text); } catch { return hooks.toast('JSON không hợp lệ'); }
  const bad = characterProblems(c, pack());
  if (bad.length) return hooks.toast('Nhân vật chưa đúng chuẩn: ' + bad[0]);
  const r = structuredClone(roster()); r[sel] = c;
  setRoster(r); render(); hooks.toast(`Đã nhập ${c.name}`);
}

function editChar(k, v) {
  const r = structuredClone(roster()); r[sel][k] = v;
  if (k === 'sheet') { // new sheet: start each of its colors from the sheet's own base color
    const swap = pack().SHEETS[v].swap || {};
    for (const f of ['skin', 'hair', 'top', 'pants', 'shoes', 'accent']) if (swap[f]) r[sel][f] = swap[f][0]; else delete r[sel][f];
  }
  setRoster(r);
}

/** Open or close the box. With a page (`t`: an id of PAGES) and no `on`: closed if it is open on that page, else opened there. */
export function togglePanel(on, t) {
  on ??= !(open() && (!t || tab === t));
  if (!on) { if (el.contains(document.activeElement)) document.activeElement.blur(); if (open()) { el.close(); closed(); } return; } // a name being typed is saved
  if (!open()) { el.showModal(); el.append(document.getElementById('toast')); } // what is outside a modal dialog lies under it and takes no click
  show(has(t ?? tab) ? t ?? tab : 'acct');
  el.querySelector('[aria-current]').focus();
}
// at once: the `close` event may come a good while later
function closed() { asking = false; document.body.append(document.getElementById('toast')); toggleBtn.focus({ preventScroll: true }); }
function show(t) {
  tab = t; pane.setAttribute('aria-label', PAGES[t]);
  for (const b of el.querySelectorAll('[data-tab]')) b.dataset.tab === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  if (t === 'browser') askLive(); else render();
  gone.leave(); if (t === 'app') askBoot();
  if (t === 'link') link.enter(); else if (t === 'own') owns.enter();
  pane.scrollTop = 0; el.querySelector('[aria-current]').scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

const focusOn = (k, v) => (pane.querySelector(`[data-${k}=${JSON.stringify(v)}]`) ?? pane).focus({ preventScroll: true });
// A redrawn page hands the focus to the same control, or the keyboard would be sent back to the top.
function render() {
  if (!open()) return;
  const was = pane.contains(document.activeElement) && document.activeElement;
  if (tab === 'acct') renderAcct(); else if (tab === 'link' || tab === 'own') { const p = tab === 'link' ? link : owns; if (p.el.parentNode !== pane) pane.replaceChildren(p.el); p.draw(); } else { pane.innerHTML = PAGE[tab](); if (tab === 'chars') seatChars(); const at = pane.querySelector('[data-seat=gone]'); if (at) { at.replaceWith(gone.el); gone.draw(); } }
  if (was?.isConnected) was.focus({ preventScroll: true }); else if (was) focusOn(...Object.entries(was.dataset)[0] ?? ['none', '']);
}

const choices = (k, map) => opt('auto', `Theo theme · ${map[theme().defaults[k]]?.label || map[theme().defaults[k]]?.name || theme().defaults[k]}`, settings[k])
  + Object.entries(map).map(([id, x]) => opt(id, x.label || x.name, settings[k])).join('');
const select = (id, name, desc, options, attr = 'set') => row(id, name, desc, at => `<select ${at} data-${attr}="${id}">${options}</select>`);
const toggle = (id, name, desc, on, warn) => row(id, name, desc, at => `<input type="checkbox" role="switch" class="switch" ${at} data-sw="${id}"${on ? ' checked' : ''}>`, warn);
const seg = (attr, items, cur, at = '') => `<div class="seg" role="group" ${at}>${items.map(([v, l]) => `<button data-${attr}="${v}" class="${v === cur ? 'on' : ''}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>`;

const MODE = () => row('mode', 'Chế độ', '', at => seg('mode', [['light', 'Sáng'], ['dark', 'Tối']], document.documentElement.dataset.mode, at));
const SOUND = () => select('sound', 'Âm thanh', '', choices('sound', packs))
  + row('volume', 'Âm lượng', '', at => `<input type="range" ${at} min="0" max="1" step="0.05" value="${settings.volume}" data-set="volume">`);
const PAGE = {
  look: () => phone.on ? MODE() + SOUND() : select('theme', 'Theme', '', Object.values(themes).map(x => opt(x.id, x.name, settings.theme)).join(''))
    + MODE()
    + toggle('pin', 'Tự đưa ra bàn', 'Tài liệu, trang HTML và Thành quả (các file đã đổi) tự ra bàn cạnh card đã làm ra nó, tối đa 3 tài liệu mỗi lượt. Đóng một cái thì nó không tự ra lại.', settings.autoPin)
    + select('fx', 'Hiệu ứng', 'Cách card xuất hiện, ăn mừng và rời bàn.', choices('fx', styles))
    + SOUND()
    + row('try', 'Xem thử hiệu ứng', 'Một card mẫu diễn trên bàn từ lúc xuất hiện tới lúc biến mất.', at => `<button class="btn" ${at} data-try>Xem thử</button>`)
    + '<p class="hint">Cách viết theme: <code>docs/THEMES.md</code>.</p>',
  perm: () => { const { cmd, mcp } = settings.auto; return '<p class="hint">Claude dùng được mọi lệnh và công cụ đã cài trên máy mà không hỏi. Nó chỉ hỏi trước khi sửa file, đọc file có tên riêng tư (như <code>.env</code>, khóa SSH), chạy lệnh nguy hiểm (xóa dữ liệu, đọc mật khẩu hay khóa) hoặc gọi công cụ ngoài có tên xóa. Hai công tắc dưới đây bỏ phần hỏi về lệnh và về công cụ ngoài; sửa file và đọc file riêng tư thì vẫn theo chế độ quyền.</p>'
    + toggle('cmd', 'Không hỏi cả lệnh nguy hiểm', 'Lệnh xóa dữ liệu và lệnh đọc giá trị riêng tư cũng chạy mà không hỏi, ở mọi card.', cmd)
    + (cmd ? '<p class="hint warn">Đang bật: một lệnh có thể sửa hoặc xóa file ở bất kỳ đâu trên máy mà bạn không được hỏi trước, kể cả khi bạn đã đóng trang này.</p>' : '')
    + toggle('mcp', 'Không hỏi cả công cụ ngoài có tên xóa (MCP)', 'Công cụ xóa của các máy chủ MCP cũng chạy mà không hỏi.', mcp)
    + (mcp ? '<p class="hint warn">Đang bật: dữ liệu ở các dịch vụ đã nối có thể bị sửa hoặc xóa mà bạn không được hỏi trước, kể cả khi bạn đã đóng trang này.</p>' : '')
    + '<p class="hint foot">Dù đã bật, Plan mode, máy chủ do dự án khai trong <code>.mcp.json</code>, câu hỏi và kế hoạch thì vẫn hỏi. Muốn không hỏi gì thì chọn chế độ Bỏ qua quyền. Đổi là có tác dụng ngay, và còn áp dụng sau khi bạn đóng trang này, tới khi tắt công tắc hoặc tắt DeskPocket.</p>'; },
  browser: () => toggle('live', 'Xem trình duyệt khi agent test', 'Tab mà agent đang test hiện trực tiếp trên một card. Cần cài tiện ích DeskPocket cho Chrome hoặc Edge.', settings.live)
    + (settings.live ? `<p class="hint" role="status">${LIVE[liveIs] ?? 'Đang tìm tiện ích…'}</p>` + (liveIs === 'none' || liveIs === 'old' ? clips() : '') : '')
    + '<p class="hint foot">Tiện ích chỉ để xem trực tiếp trên card. Agent dùng công cụ trình duyệt nào cũng được mà không cần nó.</p>',
  notify: () => {
    const p = permission(), { on, ...kinds } = settings.notify, ok = on && p === 'granted';
    const why = p === 'none' || p === 'denied' || p === 'default' && on ? BLOCKED[p] : ''; // on, but the browser was not told yes, or took it back since
    return toggle('notify', 'Thông báo khi tôi ở chỗ khác', `Báo qua hệ thống khi bạn đang ở tab hoặc cửa sổ khác${phone.on || link.side() === 'remote' ? '' : ', hoặc đã đóng trang này: việc vẫn chạy tiếp'}. Thông báo chỉ ghi trạng thái và tên việc.`, ok)
      + (why ? `<p class="hint" role="status">${why}</p>` : '')
      + (phone.on ? '<p class="hint">Trình duyệt trên điện thoại thường không cho trang web tự hiện thông báo.</p>' : '') // src/notify.js: tell()
      + (ok ? row('kinds', 'Báo khi', '', at => `<div class="kinds" role="group" ${at}>${[['need', 'Cần bạn'], ['error', 'Lỗi'], ['done', 'Xong']].map(([k, l]) => `<label class="tick"><input type="checkbox" data-kind="${k}"${kinds[k] ? ' checked' : ''}>${l}</label>`).join('')}</div>`) : '');
  },
  app: () => {
    const w = way(), n = hooks.running();
    return (link.side() === 'remote' ? '' : version())
      + row('install', 'Cài thành ứng dụng', w.text, at => w.way === 'ask' ? `<button class="btn pri" ${at} data-install>Cài</button>` : '')
      + (canBoot() && boot !== null ? toggle('boot', 'Tự chạy khi đăng nhập máy', 'DeskPocket chạy nền, không mở cửa sổ nào. Mở bàn bằng biểu tượng ứng dụng hoặc trang đã lưu.', boot) : '')
      + (link.side() === 'remote' ? '' : row('quit', 'Tắt DeskPocket', sure && n ? `${n} việc đang chạy sẽ dừng, mở lại thì cho chạy tiếp được. Bấm lần nữa để tắt.` : 'Bàn được lưu lại. Đóng trang này thì DeskPocket vẫn chạy; nút này mới tắt hẳn.',
        at => `<button class="btn${sure && n ? ' sure' : ''}" ${at} data-quit>${sure && n ? 'Bấm lần nữa' : 'Tắt'}</button>`))
      + (link.side() !== 'remote' && boxOffer(hooks.app?.info()) ? row('box', 'Lớp bảo vệ của Claude', boxOffer(hooks.app.info()).text + ' Sửa xong thì mở lại DeskPocket.', at => `<a class="btn" ${at} href="${BOX_GUIDE}" target="_blank" rel="noopener">Xem cách sửa</a>`, true) : '')
      + (canBoot() ? '<div data-seat="gone"></div><p class="hint foot">DeskPocket gặp lỗi thì xem <code>~/.deskpocket/daemon.log</code>.</p>' : '');
  },
  chars: () => {
    const P = pack(), r = roster(), c = r[sel] || r[0];
    return select('pack', 'Bộ nhân vật', '', choices('pack', PACKS)) + toggle('chars', 'Hiện trên card', '', settings.showChars)
      + `<div class="roster">${r.map((x, i) => `<button class="rs ${i === sel ? 'on' : ''}" data-sel="${i}" aria-pressed="${i === sel}"><span data-mini="${i}"></span><small>${esc(x.name)}</small></button>`).join('')}</div>
      <div class="cedit"><div class="stage"><span data-big></span>${seg('pose', Object.keys(P.STATES).map(s => [s, P.LABELS.state?.[s] || s]), pose, 'aria-label="Tư thế"')}</div>
      <div>${row('cname', 'Tên', '', at => `<input ${at} data-c="name" value="${esc(c.name)}" maxlength="16">`)}
      ${P.kind === 'sheet' ? select('sheet', 'Mẫu', '', Object.entries(P.SHEETS).map(([v, s]) => opt(v, s.label, c.sheet)).join(''), 'c')
        : ['hairStyle', 'outfit', 'accessory'].map(k => select(k, FIELD[k], '', Object.entries(P.LABELS[k]).map(([v, l]) => opt(v, l, c[k])).join(''), 'c')).join('')}
      <div class="colors">${colorFields(P, c).map(k => `<label class="sw"><input type="color" data-c="${k}" value="${c[k]}"><span>${FIELD[k]}</span></label>`).join('')}</div>
      ${P.kind === 'sheet' ? '<p class="hint">Bộ sprite sheet PNG: chỉ đổi được các màu mà họa sĩ khai báo trong sheet.</p>' : ''}</div></div>
      <div class="btns wrap"><button class="btn" data-copy>Sao chép JSON</button><button class="btn" data-import>Nhập JSON</button><button class="btn" data-reset>Khôi phục bộ "${esc(P.name)}"</button></div>
      <p class="hint foot">Chuẩn asset, cách vẽ bộ nhân vật mới: <code>docs/CHARACTERS.md</code>.</p>`;
  },
};
function seatChars() {
  pane.querySelectorAll('[data-mini]').forEach(s => s.append(mount(() => ({ pack: pack(), char: roster()[+s.dataset.mini] }), 'idle', 'mini').cv));
  big = mount(() => ({ pack: pack(), char: roster()[sel] }), pose, 'big');
  pane.querySelector('[data-big]').append(big.cv);
}
