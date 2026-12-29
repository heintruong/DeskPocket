// Chế độ điện thoại (docs/UI-SPEC.md §4): bàn được thay bằng mục lục của nó, là ô Tìm card mở sẵn kín màn hình. Chỉ giao diện: src/app.js đưa các dòng vào và
// làm mọi việc; khớp chữ, chia khung và thứ tự là việc của src/find.js. Không đổi gì trên bàn: gập mở và thứ tự ở đây là của riêng thiết bị này.
//   createHome({rows, frames, tail, sprite, shifted, resume, known}) → {el, draw(), reset(), expect(), focus()}
//   rows(filter): như createSearch của src/search.js · frames() → [{id, name, folded}] theo thứ tự trên bàn · tail(c): HTML phần quyết định trả lời được ngay trên dòng, '' nếu không có
//   sprite(c) → {cv, set(tư thế)} · shifted(): các dòng vừa đổi chỗ, chưa nhận câu trả lời nào · resume() → {n, go} việc bị dừng lúc tắt · known(): đã biết trên bàn có gì chưa
import { render, html, nothing } from './vendor/lit-html/lit-html.js';
import { unsafeHTML } from './vendor/lit-html/directives/unsafe-html.js';
import { settings, set } from './look.js';
import { life, stateOf } from './life.js';
import { FILTERS, lit } from './search.js';
import { find, shelves } from './find.js';
import { pickMenu, ago } from './controls.js';
import { watchPerm } from './card-view.js';
import { I } from './ui.js';

const MAX = 60, WAIT = 120, DEEP = 4; // số việc đã đóng vẽ ra mỗi lúc · ms chờ sau phím cuối · số bậc thụt nhiều nhất
const ORDER = [{ id: 'made', name: 'Mới nhất', note: 'việc mới tạo ở trên' }, { id: 'name', name: 'Theo tên', note: '' }];
const NONE = { you: 'Không có việc nào cần bạn.', run: 'Không có việc nào đang chạy.', done: 'Chưa có việc nào xong.', closed: 'Chưa cất việc nào.' };

export function createHome({ rows, frames, tail, sprite, shifted, resume, known }) {
  const el = document.createElement('div'), head = document.createElement('div'), list = document.createElement('div');
  el.id = 'home'; el.className = 'ui'; head.className = 'hh'; list.className = 'hl'; el.append(head, list); document.body.append(el);
  head.setAttribute('role', 'search');
  let filter = 'all', q = '', timer = 0, order = '', seek = false;
  const nodes = new Map(); // khóa → phần tử. Mỗi dòng một phần tử của riêng nó: đổi chỗ thì chữ đang gõ trong dòng đi theo
  const mine = () => ({ by: 'made', fold: {}, ...settings.phone });
  const keep = p => { set({ phone: { ...mine(), ...p } }); draw(); };
  const input = () => head.querySelector('input');

  const drawHead = need => render(html`
    <div class="hs1"><label class="hq">${unsafeHTML(I.search)}<input type="search" placeholder="Tìm theo tên, thư mục, nội dung" aria-label="Tìm card" enterkeyhint="search" spellcheck="false" autocomplete="off"
        @input=${e => { clearTimeout(timer); timer = setTimeout(() => { q = e.target.value.trim(); draw(); list.scrollTop = 0; }, WAIT); }} @keydown=${e => { if (e.key === 'Enter' && !e.isComposing) e.target.blur(); }}></label>
      <button class="ico" aria-label="Thứ tự của danh sách" aria-haspopup="true" aria-expanded="false" @click=${e => pickMenu(e.currentTarget, 'Thứ tự', ORDER, mine().by, by => keep({ by }))}>${unsafeHTML(I.sort)}</button></div>
    <div class="seg" role="group" aria-label="Lọc">${FILTERS.map(([k, label]) => html`<button class=${k === filter ? 'on' : ''} aria-pressed=${k === filter}
      @click=${() => { filter = k; draw(); list.scrollTop = 0; }}>${label}${k === 'you' && need ? html`<b>${need}</b>` : nothing}</button>`)}</div>`, head);

  function drawShelf(box, s) {
    render(html`<button class="hs" aria-expanded=${s.open} ?disabled=${s.fixed} @click=${() => keep({ fold: { ...mine().fold, [s.key]: s.open } })}>${s.fixed ? nothing : html`<i class="tri"></i>`}
      <b class=${s.none ? 'none' : ''}>${s.name}</b><small>${s.count}</small><span class="sp"></span>${s.need ? html`<span class="you">${s.need} cần bạn</span>` : nothing}</button>`, box);
  }
  function drawRow(box, r, depth) {
    const c = r.card, ask = c ? tail(c) : '';
    box.classList.add('hr'); box.classList.toggle('sub', !!depth); box.classList.toggle('shut', !!r.closed); box.style.setProperty('--d', Math.min(depth, DEEP));
    if (c) { box.dataset.id = c.id; box.spr ??= sprite(c); box.spr.set(c.mood?.s ?? 'idle'); life.state(box, c.status); }
    render(html`<button class="hgo" @click=${() => r.go()}><span class="hc">${c ? box.spr.cv : unsafeHTML(I.box)}</span>
      <span class="ht"><span class="tt">${lit(r.name, q)}</span>
        <span class="hm">${c ? html`<i title=${stateOf(c.status).label}></i><span class="sub">${r.sub}</span>` : html`<span class="sub">Đã cất ${ago(r.at, Date.now(), 'vừa xong')}</span>`}${r.folder ? html`<span class="fold"><span>${lit(r.folder, q)}</span></span>` : nothing}</span>
        ${r.snippet && r.snippet !== r.folder && r.snippet !== r.frame ? html`<span class="sn">${lit(r.snippet, q)}</span>` : nothing}</span>
      ${r.closed ? html`<span class="chip">Mở lại</span>` : nothing}</button>${ask ? unsafeHTML(ask) : nothing}`, box);
    if (ask) watchPerm(box);
  }

  function draw() {
    if (!el.isConnected || !document.body.classList.contains('phone')) return;
    let all = rows(filter).filter(r => !r.note);
    const need = (filter === 'you' ? all : rows('you')).length;
    if (q) { // ponytail: tìm lại trong mọi chữ của bàn mỗi lần vẽ; bàn rất dài mà chậm thì chỉ tìm lại khi card đổi
      const hits = new Map(find(q, all.map((r, id) => ({ id, name: r.name, texts: r.texts }))).map(h => [h.id, h.snippet]));
      all = all.filter((r, i) => hits.has(i) && Object.assign(r, { snippet: hits.get(i) }));
    }
    drawHead(need);
    const { by, fold } = mine(), wide = !!q || filter !== 'all', fs = frames(), of = new Map(fs.map(f => [f.id, f])); // đang tìm hay lọc thì mọi đoạn đều mở
    const at = new Map(all.filter(r => r.card).map(r => [r.card.id, r]));
    const parts = shelves([...at.values()].map(r => ({ id: r.card.id, up: r.up, frame: r.fid, name: r.name, need: r.need, n: r.n })), fs.map(f => f.id), by);
    const shut = all.filter(r => r.closed), want = [], cut = resume();
    const add = (key, fill) => { let n = nodes.get(key); if (!n) nodes.set(key, n = Object.assign(document.createElement('div'), { key, fresh: true })); n.seen = true; fill(n); want.push(n); return n; };
    if (cut.n > 1) add('cut', n => { n.className = 'ag-all'; render(html`<span>${cut.n} việc đã dừng lúc tắt</span><button class="btn pri" @click=${cut.go}>Tiếp tục ${cut.n} việc</button>`, n); });
    for (const p of parts) {
      const f = of.get(p.frame), key = p.frame ?? 'loose', open = wide || !(fold[key] ?? !!f?.folded);
      if (f || parts.length > 1) add('s-' + key, n => drawShelf(n, { key, open, fixed: wide, none: !f?.name, name: f ? f.name || 'Khung chưa đặt tên' : 'Ngoài khung', count: p.rows.length, need: p.need }));
      if (open || !f && parts.length === 1) for (const { id, depth } of p.rows) add('c-' + id, n => drawRow(n, at.get(id), depth));
    }
    if (shut.length) {
      const open = wide || fold.closed === false;
      add('s-closed', n => drawShelf(n, { key: 'closed', open, fixed: wide, name: 'Đã đóng', count: shut.length, need: 0 }));
      if (open) for (const r of shut.slice(0, MAX)) add('x-' + r.id, n => drawRow(n, r, 0));
      if (open && shut.length > MAX) add('more', n => { n.className = 'hn'; n.textContent = `Còn ${shut.length - MAX} việc nữa, gõ để tìm.`; });
    }
    if (!at.size && !(wide && shut.length) && known()) add('none', n => { n.className = 'hn big'; n.textContent = q ? 'Không thấy card nào khớp.' : NONE[filter] ?? 'Bàn này đang trống. Giao việc đầu tiên ở ô bên dưới.'; });
    const had = document.activeElement, next = want.map(n => n.key + (n.querySelector('[data-act]') ? '!' : '')).join();
    want.forEach((n, i) => { if (list.children[i] !== n) list.insertBefore(n, list.children[i] ?? null); });
    while (list.children.length > want.length) list.lastChild.remove();
    for (const [k, n] of nodes) if (n.seen) n.seen = false; else nodes.delete(k);
    if (had !== document.activeElement && list.contains(had)) had.focus({ preventScroll: true }); // dòng đang gõ vừa đổi chỗ
    const born = seek && want.find(n => n.fresh && n.dataset.id); for (const n of want) n.fresh = false;
    if (born) { seek = false; born.scrollIntoView({ block: 'center' }); }
    if (next !== order) { order = next; shifted(); }
  }
  /** Sang bàn khác: mục lục trở lại từ đầu. */
  function reset() { clearTimeout(timer); seek = false; filter = 'all'; q = ''; if (input()) input().value = ''; draw(); list.scrollTop = 0; }
  /** Vừa giao một việc mới: nó nằm ngoài khung, ở đoạn cuối, nên cuộn tới nó khi nó hiện ra. */
  function expect() { if (mine().fold.loose) keep({ fold: { ...mine().fold, loose: false } }); reset(); seek = true; }
  return { el, draw, reset, expect, focus() { input()?.focus(); } };
}
