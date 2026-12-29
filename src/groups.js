// Khung: vùng có tên gom các việc trên bàn (docs/UI-SPEC.md §3, luật 12). Chuyện riêng của giao diện: backend không biết.
// Một khung ghi id card đầu của từng việc, kể cả việc đã cất trong "Đã đóng": thuộc khung nào là theo id, không theo chỗ đứng.
//   khung = {id, name, cards: [id], folded?, el, box}; thứ tự trong danh sách là thứ tự vẽ. Kéo thả, dời card và camera ở src/app.js
// Khung đang gập vẽ thành một xấp card nhỏ; card của nó mang `tucked`: ẩn đi nhưng giữ nguyên chỗ và kích thước, việc vẫn chạy.
import { cards, layer, branchOf } from './state.js';
import { boxOf, dropFrame, relayout, GAP } from './layout.js';
import { pickMenu } from './controls.js';
import { PILES, pileOf, pileColor } from './card-view.js';
import { I, toast } from './ui.js';
import { MAX_GROUPS, MAX_GROUP_CARDS, MAX_GROUP_NAME } from './record.js';
import { uuid } from './wire.js';

const PAD = 24, HEAD = 88;  // trên card là PAD + HEAD = 112px: hàng tên 40px, rồi 72px cho nhân vật ngồi trên card (cao nhất 60px, nhảy 9px)
export const LIFT = PAD + HEAD - GAP + 12; // một khung dời xuống dưới card khác: GAP chưa đủ cho hàng tên của nó
const PILE = { w: 320, h: 88 }; // xấp của một khung đang gập: ở góc trên trái của các card, chỗ đã cách card phía trên một khoảng GAP
const all = new Map();      // bàn → các khung của nó
const waiting = new Set();  // bàn đang dựng lại: card còn đang về, chưa biết id nào là id chết
const of = on => all.get(on) ?? [];
const topOf = c => { for (let p; (p = cards.get(c.parent));) c = p; return c; };

/** Card đầu của các việc đang trên bàn của khung `g`. */
export const groupTops = g => g.cards.map(id => cards.get(id)).filter(c => c && !cards.has(c.parent));
/** Mọi card đang trên bàn của khung `g`. */
export const groupCards = g => groupTops(g).flatMap(branchOf);
/** Hộp vừa khít các card này, không lề. */
export const around = list => boxOf(rects(list), 0, 0);
const rects = list => list.map(c => ({ x: c.x, y: c.y, w: c.el.offsetWidth, h: c.el.offsetHeight }));
/** Hộp của các khung đang hiện trên bàn `on`; khung đang gập thì là hộp của xấp. */
export const groupBoxes = on => of(on).filter(g => g.box).map(g => ({ id: g.id, folded: !!g.folded, ...g.box }));
/** Tên và trạng thái gập của các khung trên bàn `on`, theo thứ tự vẽ. */
export const groupNames = on => of(on).map(({ id, name, folded }) => ({ id, name, folded: !!folded }));
/** Khung đang chứa việc của card `c`. */
export const groupOf = c => of(c.desk).find(g => g.cards.includes(topOf(c).id)) ?? null;
/** Khung ở một điểm của bàn, hoặc khung mà phần tử này vẽ. */
export function groupAt(on, at) {
  const id = at instanceof Element ? at.dataset.group : dropFrame(at, groupBoxes(on));
  return of(on).find(g => g.id === id) ?? null;
}

/* ===== gập ===== */
/** Card này ẩn hay hiện theo khung của nó. Gọi cho card mới lên bàn; việc đổi khung thì `cut` lo. `tucked`: id của khung đang giấu nó, '' là đang hiện. */
export function tuck(c) { const g = groupOf(c); c.tucked = g?.folded ? g.id : ''; c.el.classList.toggle('tucked', !!c.tucked); }
const tuckAll = on => { for (const c of cards.values()) if (c.desk === on) tuck(c); };
/** Chỉ đổi khung và card của nó sang gập hay mở; tìm chỗ trống và vẽ lại là việc của src/app.js. */
export function setFold(g, folded) { g.folded = folded; for (const c of groupCards(g)) tuck(c); }
let act = () => {};
/** Ai làm khi bấm nút của khung: f(khung, 'fold' | 'open' | 'tidy'). */
export const onGroup = f => { act = f; };

/* ===== ghi, dựng lại ===== */
/** Kể cả id chưa có card: bố cục có thể được ghi khi card còn đang về. */
export const saveGroups = on => of(on).map(({ id, name, cards, folded }) => ({ id, name, cards: [...cards], ...(folded && { folded }) }));
/** `now`: bàn vẫn đứng đó, chỉ khung vừa đổi ở trang khác; không có nó là bàn đang dựng lại, card còn đang về. */
export function loadGroups(on, list = [], now = false) {
  const old = new Map(of(on).map(g => [g.id, g])), seen = new Set();
  all.set(on, list.map(({ id, name, cards, folded }) => {
    const g = old.get(id) ?? {}; old.delete(id); // giữ phần tử: nối lại lúc đang gõ tên thì ô gõ còn nguyên
    return Object.assign(g, { id, name, folded, cards: cards.filter(c => !seen.has(c) && seen.add(c)) }); // một việc ở hai khung: khung đứng trước giữ
  }));
  for (const g of old.values()) g.el?.remove();
  if (!now) waiting.add(on);
  cut(on, () => false);
}
export function dropGroups(on) { for (const g of of(on)) g.el?.remove(); all.delete(on); waiting.delete(on); }

/* ===== id rời khung ===== */
function cut(on, gone) {
  for (const g of of(on)) g.cards = g.cards.filter(id => !gone(id));
  all.set(on, of(on).filter(g => g.cards.length || g.el?.remove())); // hết id thì xóa hẳn
  tuckAll(on);
}
/** Card `c` vừa đóng và được cất dưới id `as`; null: không có gì được cất, khung quên nó. */
export function kept(c, as) {
  if (as == null) return cut(c.desk, id => id === c.id);
  for (const g of of(c.desk)) g.cards = g.cards.map(id => id === c.id ? as : id);
}
/** Danh sách "Đã đóng" của bàn vừa về (`was`: lần trước). Việc bị xóa hẳn khỏi đó thì rời khung. Lần đầu sau khi dựng lại bàn thì đã đủ card: gỡ mọi id không còn ở đâu.
    `sure` false: file kho không đọc được trong lần chạy này, danh sách rỗng không có nghĩa là các việc đã cất không còn. */
export function heardClosed(on, list, was, sure = true) {
  const inside = (l, id) => l.some(x => x.id === id), first = waiting.delete(on) && sure;
  cut(on, id => !cards.has(id) && !inside(list, id) && (first || inside(was, id)));
  relayout();
}

/* ===== gom, thêm, bớt ===== */
/** Khung mới chứa mọi việc có card trong `list` → khung, hoặc null khi quá trần. */
export function gather(on, list) {
  if (of(on).length >= MAX_GROUPS) { toast(`Mỗi bàn có tối đa ${MAX_GROUPS} khung. Bỏ bớt một khung rồi gom lại.`); return null; }
  const g = { id: uuid(), name: '', cards: [] };
  all.set(on, [...of(on), g]);
  join(on, list, g);
  if (g.cards.length) return g;
  cut(on, () => false); return null;
}
/** Việc của các card này vào khung `to` (null: ra ngoài mọi khung) → card đầu của những việc vừa đổi khung. */
export function join(on, list, to) {
  const tops = [...new Set(list.map(topOf))].filter(c => of(on).find(g => g.cards.includes(c.id)) !== (to ?? undefined));
  if (to && to.cards.length + tops.length > MAX_GROUP_CARDS) { toast(`Mỗi khung chứa tối đa ${MAX_GROUP_CARDS} việc.`); return []; }
  const ids = new Set(tops.map(c => c.id));
  to?.cards.push(...ids);
  for (const g of of(on)) if (g !== to) g.cards = g.cards.filter(id => !ids.has(id));
  cut(on, () => false);
  return tops;
}

/* ===== vẽ ===== */
/** Khung sẽ nhận card đang kéo sáng viền. */
export const aim = to => { for (const l of all.values()) for (const g of l) g.el?.classList.toggle('over', g === to); };
/** Vẽ lại mọi khung vừa khít card của nó. Đo hết rồi mới ghi, như `drawEdges`. */
export function drawGroups() {
  const now = [...all].flatMap(([on, l]) => l.map(g => { const m = groupCards(g);
    return { on, g, m, box: !m.length ? null : g.folded ? { ...around(m), ...PILE } : boxOf(rects(m), PAD, HEAD) }; }));
  for (const { on, g, m, box } of now) {
    g.box = box;
    if (!box) { if (g.el && !waiting.has(on)) g.el.hidden = true; continue; } // việc của nó đều đã cất: không hiện, vẫn nhớ
    g.el ??= make(on, g); g.el.hidden = false;
    const css = `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px`;
    if (g.css !== css) g.el.style.cssText = g.css = css;
    const n = `${m.filter(c => c.type === 'work').length} card`;
    for (const e of g.el.querySelectorAll('.gc')) if (e.textContent !== n) e.textContent = n;
    label(g); look(g, m);
  }
}
// đầu khung hay xấp; focus đi theo sang cái vừa hiện ra. Số trên xấp đếm và trông như dải "Việc của bạn"
function look(g, m) {
  const [head, pile] = g.el.children, folded = !!g.folded;
  if (pile.hidden === folded) {
    const had = g.el.contains(document.activeElement);
    g.el.classList.toggle('folded', folded); head.hidden = folded; pile.hidden = !folded;
    if (had) (folded ? pile : head.querySelector('.fold-g')).focus({ preventScroll: true });
  }
  if (!folded) return;
  const n = PILES.map(([k, l]) => [k, l, m.filter(c => pileOf(c) === k).length]), first = n.find(x => x[2]);
  const h = n.map(([k, l, i]) => `<span class="ag${i ? '' : ' zero'}" style="--c:${pileColor(k)}"><i></i>${l}<b>${i}</b></span>`).join('');
  if (g.tally !== h) { pile.lastElementChild.innerHTML = g.tally = h; pile.style.setProperty('--st', first ? pileColor(first[0]) : 'var(--line)'); }
}
function label(g) {
  const t = g.name || 'Khung chưa có tên';
  if (g.el.getAttribute('aria-label') === t) return;
  for (const b of g.el.querySelectorAll('.gn,.pn')) { b.textContent = t; b.classList.toggle('none', !g.name); }
  g.el.setAttribute('aria-label', t);
}
function make(on, g) {
  const el = document.createElement('div'); el.className = 'grp'; el.dataset.group = g.id; el.setAttribute('role', 'group');
  el.innerHTML = `<div class="gh"><button class="gn" title="Bấm để đổi tên, kéo để dời cả khung"></button><input maxlength="${MAX_GROUP_NAME}" placeholder="Đặt tên khung" aria-label="Tên khung" spellcheck="false" hidden><span class="gc"></span><span class="sp"></span>
   <button class="ico fold-g" title="Gập thành xấp card" aria-label="Gập khung" aria-expanded="true">${I.stack}</button>
   <button class="ico" title="Thêm" aria-label="Thêm thao tác với khung" aria-haspopup="menu" aria-expanded="false">${I.more}</button></div>
   <button class="pl" title="Bấm để mở khung, kéo để dời" aria-expanded="false" hidden><span class="pt"><span class="pn"></span><span class="gc"></span></span><span class="ps"></span></button>`;
  const [name, input] = el.querySelectorAll('.gn,input'), [fold, more] = el.querySelectorAll('.ico');
  let keys = false; // mở bằng bàn phím thì gõ xong focus về tên
  name.onclick = e => { if (!e.detail) { keys = true; rename(g); } }; // bằng bàn phím; bấm chuột thì src/app.js phân biệt với kéo
  fold.onclick = () => act(g, 'fold');
  el.querySelector('.pl').onclick = e => { if (!e.detail) act(g, 'open'); }; // bằng bàn phím, như tên khung
  more.onclick = () => pickMenu(more, 'Khung', [{ id: 'tidy', name: 'Xếp theo tên', note: 'Thành lưới, từ A tới Z' }, { id: 'drop', name: 'Bỏ khung', note: 'Card ở nguyên chỗ' }], null,
    id => {
      if (id === 'tidy') return act(g, 'tidy');
      const was = { id: g.id, name: g.name, cards: [...g.cards] }; // gone with the frame: its name, and the frame that closed work remembers
      g.cards = []; cut(on, () => false); relayout();
      toast('Đã bỏ khung', { label: 'Hoàn tác', run() {
        const taken = new Set(of(on).flatMap(x => x.cards)), back = { ...was, cards: was.cards.filter(c => !taken.has(c)) }; // work that went into another frame since stays there
        if (back.cards.length && of(on).length < MAX_GROUPS) { all.set(on, [...of(on), back]); relayout(); }
      } });
    });
  input.oninput = () => { g.name = input.value.slice(0, MAX_GROUP_NAME); }; // ghi ngay từng chữ: đóng trang lúc đang gõ không mất tên
  input.onkeydown = e => {
    e.stopPropagation();
    if (e.isComposing || !['Enter', 'Escape'].includes(e.key)) return;
    e.preventDefault(); if (e.key === 'Escape') g.name = input.dataset.was;
    const back = keys; input.blur(); if (back) name.focus({ preventScroll: true });
  };
  input.onblur = () => { keys = false; g.name = g.name.trim(); input.hidden = true; name.hidden = false; label(g); };
  layer(on).svg.before(el); // dưới card và đường nối; khung sau đè lên khung trước
  return el;
}
/** Tên của khung vào chế độ sửa. */
export function rename(g) {
  const [name, input] = g.el.querySelectorAll('.gn,input');
  name.hidden = true; input.hidden = false; input.value = input.dataset.was = g.name;
  input.focus({ preventScroll: true }); input.select();
}
