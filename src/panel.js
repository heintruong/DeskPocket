// Settings drawer (gear icon): look & feel + characters. Closes when you click or tab away from it.
import { settings, set, themes, theme, styles, packs, PACKS, pack, roster, setRoster } from './look.js';
import { mount } from './sprite.js';
import { characterProblems } from './validate.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const opt = (v, l, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
const FIELD = { hairStyle: 'Đầu', outfit: 'Trang phục', accessory: 'Cầm tay', skin: 'Da', hair: 'Tóc/mũ', top: 'Áo', pants: 'Quần', shoes: 'Giày', accent: 'Điểm nhấn' };
let el, toggleBtn, tab = 'look', sel = 0, pose = 'idle', big, hooks;

export function initPanel(h) {
  hooks = h; el = document.getElementById('panel'); toggleBtn = h.button;
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.tab) { tab = d.tab; render(); }
    else if ('close' in d) togglePanel(false);
    else if (d.mode) { set({ mode: d.mode }); render(); }
    else if (d.chars) { set({ showChars: d.chars === 'on' }); render(); }
    else if (d.pin) { set({ autoPin: d.pin === 'on' }); render(); }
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
    if (t.dataset.set && t.dataset.set !== 'volume') set({ [t.dataset.set]: t.value });
    else if (t.dataset.c && t.tagName === 'SELECT') editChar(t.dataset.c, t.value);
    else return;
    render();
  });
  // lose focus → close: a click anywhere else, or keyboard focus leaving the drawer
  document.addEventListener('pointerdown', e => { if (open() && !el.contains(e.target) && !toggleBtn.contains(e.target)) togglePanel(false); }, true);
  el.addEventListener('focusout', e => { if (open() && e.relatedTarget && !el.contains(e.relatedTarget) && !toggleBtn.contains(e.relatedTarget)) togglePanel(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open()) togglePanel(false); });
}

const open = () => el.classList.contains('on');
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

export function togglePanel(on = !open()) {
  el.classList.toggle('on', on);
  toggleBtn.classList.toggle('on', on);
  if (on) render();
}

function render() {
  if (!open()) return;
  const t = theme(), P = pack(), r = roster(), c = r[sel] || r[0];
  const choices = (k, map) => opt('auto', `Theo theme · ${map[t.defaults[k]]?.label || map[t.defaults[k]]?.name || t.defaults[k]}`, settings[k])
    + Object.entries(map).map(([id, x]) => opt(id, x.label || x.name, settings[k])).join('');
  const seg = (attr, items, cur) => `<div class="seg">${items.map(([v, l]) => `<button data-${attr}="${v}" class="${v === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const look = `
    <label class="fld"><span>Theme</span><select data-set="theme">${Object.values(themes).map(x => opt(x.id, x.name, settings.theme)).join('')}</select></label>
    <div class="fld"><span>Chế độ</span>${seg('mode', [['light', 'Sáng'], ['dark', 'Tối']], document.documentElement.dataset.mode)}</div>
    <div class="fld"><span>Tự đưa ra bàn</span>${seg('pin', [['on', 'Bật'], ['off', 'Tắt']], settings.autoPin ? 'on' : 'off')}</div>
    <p class="hint">Bật: tài liệu, trang HTML và Thành quả (các file đã đổi) tự ra bàn cạnh card đã làm ra nó, tối đa 3 tài liệu mỗi lượt. Đóng một cái thì nó không tự ra lại.</p>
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
  el.innerHTML = `<div class="pn-head">
      <button class="pn-tab ${tab === 'look' ? 'on' : ''}" data-tab="look">Giao diện</button>
      <button class="pn-tab ${tab === 'chars' ? 'on' : ''}" data-tab="chars">Nhân vật</button>
      <span class="sp"></span><button class="ico" data-close aria-label="Đóng">✕</button></div>
    <div class="pn-body">${tab === 'look' ? look : chars}</div>`;
  if (tab === 'chars') {
    el.querySelectorAll('[data-mini]').forEach(s => s.append(mount(() => ({ pack: pack(), char: roster()[+s.dataset.mini] }), 'idle', 'mini').cv));
    big = mount(() => ({ pack: pack(), char: roster()[sel] }), pose, 'big');
    el.querySelector('[data-big]').append(big.cv);
  }
}
