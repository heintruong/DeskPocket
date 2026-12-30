// Ô tìm card (docs/UI-SPEC.md §4). Chỉ giao diện: src/app.js đưa các dòng vào, khớp chữ là việc của src/find.js.
//   createSearch({button, rows, closed, note}) → {open(), close(), toggle(), refresh()}; refresh: các dòng vừa đổi, ô đang mở thì tìm lại
//   rows(filter) → [{id, name, texts, status?, closed?, folder, frame?, go()}]: những dòng của nút lọc đang chọn, gom lại mỗi lần gõ · closed: backend có kho "Đã đóng"
//   note(filter) → một câu nói rõ danh sách còn thiếu gì, hoặc rỗng
import { render, html, nothing } from './vendor/lit-html/lit-html.js';
import { life, stateOf } from './life.js';
import { find, pieces } from './find.js';

const MAX = 50, WAIT = 120; // số dòng vẽ ra · ms chờ sau phím cuối
export const FILTERS = [['all', 'Tất cả'], ['you', 'Cần bạn'], ['run', 'Đang chạy'], ['done', 'Xong'], ['closed', 'Đã đóng']];

export const lit = (text, q) => pieces(text, q).map(([t, hit]) => hit ? html`<mark>${t}</mark>` : t); // chữ khớp được tô

export function createSearch({ button, rows, closed, note }) {
  const box = document.createElement('div'); box.id = 'find'; box.className = 'ui'; box.hidden = true;
  box.setAttribute('role', 'search');
  document.body.append(box);
  let filter = 'all', list = [], more = 0, sel = 0, q = '', timer = 0, back = null;
  const input = () => box.querySelector('input');

  const scan = () => {
    clearTimeout(timer); timer = 0; q = input()?.value ?? '';
    const all = rows(filter), hits = find(q, all.map((r, id) => ({ id, name: r.name, texts: r.texts })));
    list = hits.slice(0, MAX).map(h => ({ ...all[h.id], snippet: h.snippet })); more = hits.length - list.length; sel = 0; draw();
    box.querySelector('.fl')?.scrollTo(0, 0);
  };
  const draw = () => {
    render(html`
      <input type="text" placeholder="Tìm card theo tên, thư mục, nội dung" aria-label="Tìm card" spellcheck="false" autocomplete="off"
        role="combobox" aria-expanded="true" aria-controls="findlist" aria-activedescendant=${list.length ? 'find' + sel : nothing}
        @input=${() => { clearTimeout(timer); timer = setTimeout(scan, WAIT); }}>
      <div class="seg" role="group" aria-label="Lọc">${FILTERS.filter(([k]) => closed || k !== 'closed').map(([k, label]) =>
        html`<button class=${k === filter ? 'on' : ''} aria-pressed=${k === filter} @click=${() => { filter = k; scan(); input().focus(); }}>${label}</button>`)}</div>
      <div class="fl" id="findlist" role="listbox" aria-label="Kết quả">
        ${list.map((r, i) => html`<button class=${'fr' + (i === sel ? ' on' : '')} id=${'find' + i} role="option" aria-selected=${i === sel} tabindex="-1" @click=${() => pick(i)}>
          <i class=${r.status ? '' : r.closed ? 'shut' : 'note'} data-status=${r.status ?? nothing} title=${r.status ? stateOf(r.status).label : r.closed ? 'Đã đóng' : 'Ghi chú'}></i>
          <span class="tt">${lit(r.name, q)}</span>${r.folder ? html`<span class="fold"><span>${lit(r.folder, q)}</span></span>` : nothing}${r.frame ? html`<span class="chip frm" title=${'Trong khung ' + r.frame}>${lit(r.frame, q)}</span>` : nothing}${r.closed ? html`<span class="chip">Đã đóng</span>` : nothing}
          ${r.snippet && ![r.folder, r.frame].includes(r.snippet) ? html`<span class="sn">${lit(r.snippet, q)}</span>` : nothing}</button>`)}
        ${more ? html`<p>Còn ${more} kết quả, gõ thêm để thu hẹp.</p>` : nothing}
        ${list.length ? nothing : html`<p>Không thấy card nào khớp.</p>`}
        ${note(filter) ? html`<p>${note(filter)}</p>` : nothing}
      </div>`, box);
    // dáng vẻ trạng thái của chấm đi qua life như card: màu --state, hiệu ứng là của phong cách đang chọn
    box.querySelectorAll('[data-status]').forEach(d => life.state(d, d.dataset.status));
  };
  // các dòng đổi trong lúc bạn đang xem: dòng đang chọn vẫn là việc đó, dù nó đứng chỗ khác
  function refresh() {
    if (box.hidden || timer || !q.trim()) return; // sắp tự tìm · chưa gõ gì: chữ mới không đổi danh sách
    const id = list[sel]?.id, top = box.querySelector('.fl').scrollTop;
    scan(); sel = Math.max(0, list.findIndex(r => r.id === id)); draw(); box.querySelector('.fl').scrollTop = top;
  }
  function close(restore) {
    if (box.hidden) return;
    const had = box.contains(document.activeElement); clearTimeout(timer); box.hidden = true; button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    if (had) { document.activeElement.blur(); if (restore) back?.focus?.({ preventScroll: true }); }
  }
  function pick(i) { const r = list[i]; if (!r) return; close(); r.go(); }
  function open() {
    if (box.hidden) {
      back = document.activeElement; box.hidden = false; filter = 'all'; button.setAttribute('aria-expanded', 'true');
      if (input()) input().value = '';
      scan(); document.addEventListener('pointerdown', outside, true);
    }
    input().focus(); input().select();
  }
  const outside = e => { if (!box.contains(e.target) && !button.contains(e.target)) close(); };
  box.addEventListener('keydown', e => {
    e.stopPropagation(); // phím tắt của bàn đứng ngoài
    if (e.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape') { e.preventDefault(); close(true); }
    else if (step) { e.preventDefault(); if (timer) scan(); if (!list.length) return; sel = (sel + step + list.length) % list.length; draw(); box.querySelector('.fr.on').scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' && e.target === input()) { e.preventDefault(); if (e.repeat) return; if (timer) scan(); pick(sel); } // trên nút lọc hay một dòng, Enter là bấm nút đó
  });
  return { open, close, toggle: () => box.hidden ? open() : close(), refresh };
}
