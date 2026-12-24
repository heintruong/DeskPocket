// Settings drawer (gear icon): the account of the desk on show, look & feel, characters. Closes when you click or tab away from it.
import { settings, set, onChange, themes, theme, styles, packs, PACKS, pack, roster, setRoster } from './look.js';
import { settingsHtml } from './desks.js';
import { CFG, RISK } from './controls.js';
import { mount } from './sprite.js';
import { characterProblems } from './validate.js';
import { permission, askPermission } from './notify.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const opt = (v, l, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
const FIELD = { hairStyle: 'Đầu', outfit: 'Trang phục', accessory: 'Cầm tay', skin: 'Da', hair: 'Tóc/mũ', top: 'Áo', pants: 'Quần', shoes: 'Giày', accent: 'Điểm nhấn' };
// why notifications cannot be switched on, by what the browser says
const BLOCKED = { none: 'Trình duyệt này không hiện được thông báo.', default: 'Trình duyệt chưa cho phép hiện thông báo. Bấm Bật để được hỏi lại.',
  denied: 'Trình duyệt đang chặn thông báo của DeskPocket. Bấm biểu tượng cạnh địa chỉ trang, cho phép Thông báo, rồi bật lại ở đây.' };
let refused = false; // you pressed Bật and closed the browser's question
let el, toggleBtn, tab = 'look', sel = 0, pose = 'idle', big, hooks;
// the account page: the account it was drawn for · its HTML below the name field · asking before the tab is closed · a command is on its way
let shown, rest, asking = false, busy = false;

export function initPanel(h) {
  hooks = h; el = document.getElementById('panel'); toggleBtn = h.button;
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.tab) { tab = d.tab; render(); }
    else if (d.color) saveAcct({ color: d.color });
    else if (d.do) act(d.do, b);
    else if ('close' in d) togglePanel(false);
    else if (d.mode) { set({ mode: d.mode }); render(); }
    else if (d.chars) { set({ showChars: d.chars === 'on' }); render(); }
    else if (d.pin) { set({ autoPin: d.pin === 'on' }); render(); }
    else if (d.notify) setNotify(d.notify === 'on');
    else if ('try' in d) hooks.preview();
    else if (d.sel) { sel = +d.sel; render(); }
    else if (d.pose) { pose = d.pose; big?.set(pose); el.querySelectorAll('[data-pose]').forEach(x => x.classList.toggle('on', x === b)); }
    else if ('reset' in d) { setRoster(undefined); render(); }
    else if ('copy' in d) navigator.clipboard?.writeText(JSON.stringify(roster()[sel], null, 2)).then(() => hooks.toast('Đã sao chép JSON nhân vật'));
    else if ('import' in d) importChar();
  });
  el.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.set === 'volume') set({ volume: +t.value });
    else if (t.dataset.c && t.tagName === 'INPUT') editChar(t.dataset.c, t.value); // live: colors, name
  });
  el.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.acct) return saveAcct({ name: t.value }); // Enter, or the field lost focus
    if (t.dataset.cfg) return hooks.cfg({ [t.dataset.cfg]: t.value }); // redrawn by onChange below, like a pick on the top bar
    if (t.dataset.kind) return set({ notify: { ...settings.notify, [t.dataset.kind]: t.checked } });
    if (t.dataset.set && t.dataset.set !== 'volume') set({ [t.dataset.set]: t.value });
    else if (t.dataset.c && t.tagName === 'SELECT') editChar(t.dataset.c, t.value);
    else return;
    render();
  });
  // lose focus → close: a click anywhere else, or keyboard focus leaving the drawer
  // the account tabs are not "elsewhere": the open tab toggles this drawer, another one changes whose account it shows
  const mine = t => el.contains(t) || toggleBtn.contains(t) || t.closest?.('#tabs,#tabadd');
  document.addEventListener('pointerdown', e => { if (open() && !mine(e.target)) togglePanel(false); }, true);
  el.addEventListener('focusout', e => { if (open() && e.relatedTarget && !mine(e.relatedTarget)) togglePanel(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open()) togglePanel(false); });
  onChange(drawAccount); // model, mode, effort picked on the top bar
}

const open = () => !!el?.classList.contains('on');
/** The accounts or the desk on show changed (src/app.js): the account page follows. */
export const drawAccount = () => { if (open() && tab === 'acct') render(); };

// Name and color go together (desks.set takes both). The name is the one in the field: a color picked right after typing
// must not send the old name. Refused (an empty name…): say why, and the field goes back.
function saveAcct(patch) {
  const a = hooks.account().list?.find(x => x.id === shown), inp = el.querySelector('[data-acct=name]');
  if (!a) return;
  const next = { name: inp.value.trim() || a.name, color: a.color, ...patch };
  if (next.name.trim() === a.name && next.color === a.color) { if (inp !== document.activeElement) inp.value = a.name; return; }
  hooks.desks.set(a.id, next).catch(e => { hooks.toast(e.message); if (shown === a.id && inp.isConnected) inp.value = a.name; render(); });
}
// A button of the account page. While its command is on its way every one of them is locked: a double click sends once.
const lock = () => el.querySelectorAll('[data-do]').forEach(b => b.disabled = busy);
function act(name, b) {
  if (name === 'ask' || name === 'keep') { asking = name === 'ask'; return render(); }
  busy = true; lock();
  hooks.desks[name](shown, b.dataset.kind).catch(e => hooks.toast(e.message)).finally(() => { busy = false; if (name === 'remove') asking = false; lock(); render(); });
}
const head = () => `<div class="pn-head">
      ${[['acct', 'Tài khoản'], ['look', 'Giao diện'], ['chars', 'Nhân vật']].map(([id, l]) => `<button class="pn-tab ${tab === id ? 'on' : ''}" data-tab="${id}">${l}</button>`).join('')}
      <span class="sp"></span><button class="ico" data-close aria-label="Đóng">✕</button></div>`;
// What did not change stays: the name field while you type in it, and a button under the pointer (a rebuilt one swallows the click).
function renderAcct() {
  const { acct: a, list } = hooks.account();
  let inp = el.querySelector('[data-acct=name]');
  if (!a) { shown = undefined; el.innerHTML = head() + '<div class="pn-body"><p class="hint">Đang chờ danh sách tài khoản…</p></div>'; return; }
  if (a.id !== shown || !inp) { // another account, or the page was not on show: all of it anew
    inp?.blur(); // a name being typed is saved for the account it was typed for
    if (a.id !== shown) asking = false;
    shown = a.id; rest = inp = null; el.innerHTML = head() + '<div class="pn-body"></div>';
  }
  const t = document.createElement('template'), body = el.querySelector('.pn-body');
  t.innerHTML = settingsHtml(a, list, settings.claude, CFG, { asking, risk: RISK[settings.claude.mode] });
  const fld = t.content.firstElementChild; // the name field
  if (!inp) body.append(fld); else { fld.remove(); if (inp !== document.activeElement) inp.value = a.name; }
  if (t.innerHTML !== rest) { rest = t.innerHTML; while (body.children.length > 1) body.lastChild.remove(); body.append(t.content); }
  lock();
}
// The switch is on only when the browser agrees; it is asked here, on your click, and nowhere else.
async function setNotify(on) {
  if (on) on = await askPermission() === 'granted', refused = !on;
  set({ notify: { ...settings.notify, on } }); render();
}
function notifyHtml(seg) {
  const p = permission(), { on, ...kinds } = settings.notify, ok = on && p === 'granted';
  const why = p === 'none' || p === 'denied' || p === 'default' && (on || refused) ? BLOCKED[p] : ''; // on, but the permission was taken back since
  return `<div class="fld"><span>Thông báo khi tôi ở chỗ khác</span>${seg('notify', [['on', 'Bật'], ['off', 'Tắt']], ok ? 'on' : 'off')}</div>
    ${ok ? `<div class="kinds" role="group" aria-label="Báo khi">${[['need', 'Cần bạn'], ['error', 'Lỗi'], ['done', 'Xong']].map(([k, l]) => `<label class="tick"><input type="checkbox" data-kind="${k}"${kinds[k] ? ' checked' : ''}>${l}</label>`).join('')}</div>` : ''}
    <p class="hint" role="status">${why || 'Báo qua hệ thống khi bạn đang ở tab hoặc cửa sổ khác. Thông báo chỉ ghi trạng thái và tên việc.'}</p>`;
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

/** Open or close the drawer. With a page (`t`: 'acct', 'look', 'chars') and no `on`: closed if it is open on that page, else opened there. */
export function togglePanel(on, t) {
  on ??= !(open() && (!t || tab === t));
  if (t && on) tab = t;
  if (!on) { asking = false; if (el.contains(document.activeElement)) document.activeElement.blur(); } // a name being typed is saved
  el.classList.toggle('on', on);
  toggleBtn.classList.toggle('on', on);
  if (on) render();
}

function render() {
  if (!open()) return;
  if (tab === 'acct') return renderAcct();
  const t = theme(), P = pack(), r = roster(), c = r[sel] || r[0];
  const choices = (k, map) => opt('auto', `Theo theme · ${map[t.defaults[k]]?.label || map[t.defaults[k]]?.name || t.defaults[k]}`, settings[k])
    + Object.entries(map).map(([id, x]) => opt(id, x.label || x.name, settings[k])).join('');
  const seg = (attr, items, cur) => `<div class="seg">${items.map(([v, l]) => `<button data-${attr}="${v}" class="${v === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const look = `
    <label class="fld"><span>Theme</span><select data-set="theme">${Object.values(themes).map(x => opt(x.id, x.name, settings.theme)).join('')}</select></label>
    <div class="fld"><span>Chế độ</span>${seg('mode', [['light', 'Sáng'], ['dark', 'Tối']], document.documentElement.dataset.mode)}</div>
    <div class="fld"><span>Tự đưa ra bàn</span>${seg('pin', [['on', 'Bật'], ['off', 'Tắt']], settings.autoPin ? 'on' : 'off')}</div>
    <p class="hint">Bật: tài liệu, trang HTML và Thành quả (các file đã đổi) tự ra bàn cạnh card đã làm ra nó, tối đa 3 tài liệu mỗi lượt. Đóng một cái thì nó không tự ra lại.</p>
    ${notifyHtml(seg)}
    <label class="fld"><span>Hiệu ứng</span><select data-set="fx">${choices('fx', styles)}</select></label>
    <label class="fld"><span>Âm thanh</span><select data-set="sound">${choices('sound', packs)}</select></label>
    <label class="fld"><span>Âm lượng</span><input type="range" min="0" max="1" step="0.05" value="${settings.volume}" data-set="volume"></label>
    <button class="btn pri wide" data-try>Xem thử hiệu ứng</button>
    <p class="hint">Cách viết theme: <code>docs/THEMES.md</code>.</p>`;
  const chars = `
    <label class="fld"><span>Bộ nhân vật</span><select data-set="pack">${choices('pack', PACKS)}</select></label>
    <div class="fld"><span>Trên card</span>${seg('chars', [['on', 'Hiện'], ['off', 'Ẩn']], settings.showChars ? 'on' : 'off')}</div>
    <div class="roster">${r.map((x, i) => `<button class="rs ${i === sel ? 'on' : ''}" data-sel="${i}"><span data-mini="${i}"></span><small>${esc(x.name)}</small></button>`).join('')}</div>
    <div class="stage"><span data-big></span>
      ${seg('pose', Object.keys(P.STATES).map(s => [s, P.LABELS.state?.[s] || s]), pose)}</div>
    <label class="fld"><span>Tên</span><input data-c="name" value="${esc(c.name)}" maxlength="16"></label>
    ${P.kind === 'sheet'
      ? `<label class="fld"><span>Mẫu</span><select data-c="sheet">${Object.entries(P.SHEETS).map(([v, s]) => opt(v, s.label, c.sheet)).join('')}</select></label>`
      : ['hairStyle', 'outfit', 'accessory'].map(k => `<label class="fld"><span>${FIELD[k]}</span><select data-c="${k}">${Object.entries(P.LABELS[k]).map(([v, l]) => opt(v, l, c[k])).join('')}</select></label>`).join('')}
    <div class="colors">${colorFields(P, c).map(k => `<label class="sw"><input type="color" data-c="${k}" value="${c[k]}"><span>${FIELD[k]}</span></label>`).join('')}</div>
    ${P.kind === 'sheet' ? '<p class="hint">Bộ sprite sheet PNG: chỉ đổi được các màu mà họa sĩ khai báo trong sheet.</p>' : ''}
    <div class="row2"><button class="btn" data-copy>Sao chép JSON</button><button class="btn" data-import>Nhập JSON</button></div>
    <button class="btn wide" data-reset>Khôi phục bộ "${esc(P.name)}"</button>
    <p class="hint">Chuẩn asset, cách vẽ bộ nhân vật mới: <code>docs/CHARACTERS.md</code>.</p>`;
  el.innerHTML = `${head()}<div class="pn-body">${tab === 'look' ? look : chars}</div>`;
  if (tab === 'chars') {
    el.querySelectorAll('[data-mini]').forEach(s => s.append(mount(() => ({ pack: pack(), char: roster()[+s.dataset.mini] }), 'idle', 'mini').cv));
    big = mount(() => ({ pack: pack(), char: roster()[sel] }), pose, 'big');
    el.querySelector('[data-big]').append(big.cv);
  }
}
