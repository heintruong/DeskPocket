#!/usr/bin/env node
// Checks where cards stand and how edges run (src/layout.js): node scripts/layout-test.mjs
import assert from 'node:assert/strict';

// just enough page for src/state.js to load, and an edge (<g>) that remembers what was drawn on it
let writes = 0; // attributes written on the edges so far
const node = () => {
  const at = {}, n = { at, dataset: {}, getAttribute: k => at[k] ?? null, setAttribute(k, v) { at[k] = v; writes++; }, removeAttribute(k) { delete at[k]; } };
  const has = () => new Set((at.class ?? '').split(' ').filter(Boolean)), put = s => { at.class = [...s].join(' '); };
  n.classList = { contains: c => has().has(c), add(c) { put(has().add(c)); }, remove(c) { const s = has(); s.delete(c); put(s); } };
  return n;
};
const svgEl = () => {
  const path = node(), dot = node(), ports = [node(), node()], kids = [];
  return { ...node(), path, dot, ports, kids, gone: false, querySelector: s => s === '.flow' ? dot : path, querySelectorAll: () => ports, appendChild(k) { kids.push(k); }, remove() { this.gone = true; } };
};
const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, append() {}, setAttribute() {}, querySelector: el });
globalThis.document = { documentElement: el(), createElement: el, createElementNS: svgEl, querySelector: el, querySelectorAll: () => [], addEventListener() {} };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.location = { search: '?mock' };
const { cards, layer, phone, showLayer } = await import('../src/state.js');
const { STATES } = await import('../src/life.js');
const { orth, settle, subBottom, clearOf, GAP, drawEdges, edgeEls, boxOf, dropFrame, tidy, madeOf, nextTo, fan } = await import('../src/layout.js');

const put = (id, x, y, h, more = {}) => {
  const c = { id, type: 'work', status: 'todo', desk: 'claude', x, y, ...more, el: { offsetWidth: 300, offsetHeight: h, style: {} } };
  cards.set(id, c); return c;
};
const desk = f => { cards.clear(); edgeEls.clear(); f(); };

// ---- đường nối
assert.equal(orth(300, 36, 400, 36, 0, 100), 'M300 36H400', 'ngang hàng: một đường thẳng');
{
  const d = orth(300, 36, 400, 236, 200, 300);
  assert.ok(d.startsWith('M300 36L') && d.endsWith('L400 236'), 'con ở bên phải: đi từ cổng cha tới cổng con');
  assert.ok(d.includes('Q350 36 ') && d.includes('Q350 236 '), 'gấp khúc ở giữa khoảng trống');
}
{ // con bị kéo sang trái cha: ra bên phải cha, vòng qua trên hoặc dưới card con, vào từ bên trái nó
  assert.ok(orth(300, 36, 100, 436, 400, 500).includes('Q324 376 '), 'con ở dưới: vòng qua phía trên con');
  assert.ok(orth(300, 436, 100, 36, 0, 100).includes('Q324 124 '), 'con ở trên: vòng qua phía dưới con');
}
assert.ok(!orth(0, 36, 60, 236, 200, 300).includes('Q24 '), 'cách 60px: còn đủ chỗ đi thẳng sang');
for (const gap of [59, 30, 0]) assert.ok(orth(0, 36, gap, 236, 200, 300).includes('Q24 176 '), `cách ${gap}px: quá sát, đi vòng`);

// ---- nhánh mở lại về chỗ đã có card khác, cả hai đều từng được kéo
desk(() => {
  const x = put('x', 100, 50, 200, { moved: true }), y = put('y', 420, 350, 100, { moved: true }), note = put('n', 0, 0, 900, { type: 'note' }), far = put('f', 0, 0, 100, { desk: 'b' });
  const r = put('r', 0, 0, 100, { moved: true }), k = put('k', 420, 0, 100, { parent: 'r', moved: true });
  clearOf(r); assert.deepEqual([r.y, k.y, x.y, y.y, note.y, far.y], [350 + 100 + GAP, 350 + 100 + GAP, 50, 350, 0, 0], 'cả nhánh dời xuống, giữ dáng; card khác đứng yên');
  clearOf(r); assert.equal(r.y, 350 + 100 + GAP, 'chỗ trống thì không dời');
});

desk(() => { // mở một khung: mọi việc của nó dời cùng một quãng, giữ hình; card còn ẩn của khung khác không tính
  const out = put('x', 400, 80, 100), hid = put('h', 0, 0, 500, { tucked: 'g' });
  const a = put('a', 0, 0, 100), b = put('b', 400, 0, 100), k = put('k', 800, 50, 100, { parent: 'b' });
  assert.equal(clearOf(a, b), 80 + 100 + GAP); assert.deepEqual([a.y, b.y, k.y, out.y, hid.y], [256, 256, 306, 80, 0]);
  assert.equal(clearOf(a, b), 0, 'chỗ trống thì không dời');
});

// ---- xếp lại các card con quanh cha, kể cả card đã kéo đi
desk(() => {
  const p = put('p', 100, 50, 200, { moved: true }), X = 100 + 300 + 110, X2 = X + 300 + 110;
  assert.deepEqual(nextTo(p), { x: X, y: 50 }, 'con đầu tiên: bên phải, ngang đầu cha');
  const a = put('a', -900, 3000, 100, { parent: 'p', moved: true }), b = put('b', 20, -400, 120, { parent: 'p', type: 'doc', moved: true }), a1 = put('a1', 0, 0, 400, { parent: 'a', moved: true }), x = put('x', 7, 8, 100, { moved: true });
  const at = () => [p, a, b, a1, x].map(c => [c.x, c.y, c.moved]), want = [[100, 50, true], [X, 50, false], [X, 50 + 400 + GAP, false], [X2, 50, false], [7, 8, true]];
  fan(p); assert.deepEqual(at(), want, 'mỗi con về cạnh cha, xếp theo thứ tự sinh ra, chừa chỗ cho cả nhánh của con trước; cha và việc khác đứng yên');
  fan(p); settle(); assert.deepEqual(at(), want, 'xếp lần nữa, hay tự xếp chỗ sau đó, không dời gì');
  assert.deepEqual(nextTo(p), { x: X, y: 50 + 400 + GAP + 120 + GAP }, 'con kế tiếp: dưới các con đang có');
  fan(x); assert.deepEqual(at(), want, 'không có con thì thôi');
});

// ---- vẽ đường nối lên bàn
desk(() => { // cổng ra ở mép PHẢI cha (bề ngang), đường vòng né mép DƯỚI con (bề cao)
  put('p', 0, 400, 90); put('k', 100, 0, 120, { parent: 'p' });
  drawEdges();
  const g = edgeEls.get('e-k'), [a, b] = g.ports.map(p => [p.at.cx, p.at.cy]);
  assert.equal(g.path.at.d, orth(300, 436, 100, 36, 0, 120));
  assert.ok(g.path.at.d.startsWith('M300 436L') && g.path.at.d.includes('Q324 144 '));
  assert.deepEqual([a, b], [[300, 436], [100, 36]], 'hai chấm ở hai đầu đường');
  assert.ok(layer('claude').svg.kids.includes(g), 'nằm trên bàn của card');
  assert.equal(edgeEls.size, 1, 'card gốc không có đường nối');
  cards.get('k').x = 500; drawEdges();
  assert.equal(edgeEls.get('e-k'), g, 'vẽ lại thì dùng đường cũ');
  assert.equal(g.path.at.d, orth(300, 436, 500, 36, 0, 120), 'card dời thì đường theo');
});
desk(() => { // chỉ ghi đường nối thật sự đổi: card đang nhận chữ gọi hàm này mỗi khung hình
  const p = put('p', 0, 0, 90), a = put('a', 400, 0, 90, { parent: 'p' }), b = put('b', 400, 300, 90, { parent: 'p' }), n = f => { f?.(); const was = writes; drawEdges(); return writes - was; };
  const ga = () => edgeEls.get('e-a'); n(); assert.equal(n(), 0, 'không có gì đổi: không ghi gì');
  assert.equal(n(() => { a.x = 500; }), 5, 'một card dời: đường và hai cổng của riêng nó'); assert.ok(ga().path.at.d.endsWith('H500'));
  assert.equal(n(() => { b.status = 'working'; }), 1, 'đổi trạng thái: chỉ dáng của đường đó');
  assert.equal(n(() => { p.el.offsetWidth = 320; }), 10, 'card cha rộng ra: mọi đường từ nó');
  assert.equal(n(() => { b.el.offsetHeight = 200; }), 0, 'card con cao lên mà đường không đi vòng: vẫn thế'); b.x = 100; n(); b.y = -300; n(); const d = edgeEls.get('e-b').path.at.d;
  assert.equal(n(() => { b.el.offsetHeight = 260; }), 5); assert.notEqual(edgeEls.get('e-b').path.at.d, d, 'đường vòng dưới card con: card cao lên thì đường theo');
  const was = ga().at.class; ga().classList.add('dim'); n(); assert.equal(ga().at.class, was, 'lớp do nơi khác thêm vào vẫn được đặt lại như trước');
});
desk(() => { // chấm chạy chỉ có trong lúc đường nối hoạt động: để nó chạy ẩn thì trang vẽ mãi, bàn không bao giờ nghỉ
  put('p', 0, 0, 90); const k = put('k', 400, 0, 90, { parent: 'p' }), runs = s => { k.status = s; drawEdges(); return (edgeEls.get('e-k').dot.innerHTML ?? '').includes('animateMotion'); };
  assert.deepEqual(['todo', 'working', 'wait', 'done', 'working', 'error'].map(runs), [false, true, false, false, true, false]);
  const dot = () => (edgeEls.get('e-k').dot.innerHTML ?? '').includes('animateMotion'), seen = () => { drawEdges(); return [dot(), edgeEls.get('e-k').classList.contains('active')]; };
  runs('working'); k.tucked = 'g'; assert.deepEqual(seen(), [false, true], 'khung gập: không ai thấy chấm; đường nối vẫn giữ dáng đang chạy'); k.tucked = ''; assert.deepEqual(seen(), [true, true], 'mở khung: chấm có lại');
  showLayer('ban-khac'); assert.deepEqual(seen(), [false, true], 'đang xem bàn khác'); showLayer('claude'); assert.deepEqual(seen(), [true, true], 'về lại bàn đó');
  phone.on = true; assert.deepEqual(seen(), [false, true], 'bản điện thoại che cả bàn'); phone.on = false; assert.deepEqual(seen(), [true, true]);
  runs('working'); const { dot: flow } = edgeEls.get('e-k'); flow.innerHTML = 'giữ nguyên'; drawEdges(); assert.equal(flow.innerHTML, 'giữ nguyên', 'vẽ lại lúc đang chạy thì không gắn lại');
});
desk(() => { // chờ bạn: đường nối sáng như lúc chạy, chấm nằm yên ở cổng của card con; chạy lại thì chấm trả chỗ, vì đường đi của nó cộng thêm vào cx, cy
  put('p', 0, 0, 90); const k = put('k', 400, 0, 90, { parent: 'p' }), at = s => { k.status = s ?? k.status; drawEdges(); const g = edgeEls.get('e-k'); return [g.classList.contains('active'), (g.dot.innerHTML ?? '').includes('animateMotion'), g.dot.at.cx ?? 0, g.dot.at.cy ?? 0]; };
  assert.deepEqual(at('wait'), [true, false, 400, 36], 'sinh ra đã chờ'); k.x = 500; k.y = 60; assert.deepEqual(at(), [true, false, 500, 96], 'card dời thì chấm theo');
  assert.deepEqual(at('working'), [true, true, 0, 0]); assert.deepEqual(at('wait'), [true, false, 500, 96]); assert.deepEqual(at('done'), [false, false, 0, 0], 'xong: tắt, chấm ẩn');
  assert.deepEqual(Object.values(STATES).filter(s => s.flow).map(s => [s.id, s.flow]), [['working', true], ['wait', 'still']], 'chỉ card đang làm mới có chấm chạy');
});
desk(() => { // card đã đóng thì đường mất ngay, trừ đường đang tan hoặc đang cháy: việc đóng nhánh tự gỡ chúng
  put('p', 0, 0, 90); for (const id of ['xong', 'fading', 'burning']) put(id, 400, 0, 90, { parent: 'p' });
  drawEdges();
  const g = Object.fromEntries(['xong', 'fading', 'burning'].map(id => [id, edgeEls.get('e-' + id)]));
  g.fading.classList.add('fading'); g.burning.classList.add('burning');
  for (const id in g) cards.delete(id);
  drawEdges();
  assert.deepEqual(Object.values(g).map(x => x.gone), [true, false, false]);
  assert.deepEqual([...edgeEls.keys()], ['e-fading', 'e-burning']);
});

// ---- xếp chỗ
desk(() => {
  const a = put('a', 0, 0, 200), b = put('b', 0, 100, 100);
  settle();
  assert.equal(a.y, 0); assert.equal(b.y, 200 + GAP, 'cùng cột: card dưới bị đẩy xuống');
  assert.equal(b.el.style.top, b.y + 'px', 'chỗ mới được đặt lên màn hình');
  settle(); assert.equal(b.y, 200 + GAP, 'đã đủ chỗ thì đứng yên');
});
desk(() => {
  put('a', 0, 0, 200); const b = put('b', 0, 100, 100, { moved: true });
  settle(); assert.equal(b.y, 100, 'card đã tự kéo thì ở nguyên');
});
desk(() => {
  put('a', 0, 0, 200); const b = put('b', 300, 100, 100), c = put('c', 0, 100, 100, { desk: 'khac' });
  settle(); assert.equal(b.y, 100, 'khác cột thì không đẩy nhau'); assert.equal(c.y, 100, 'khác bàn thì không đẩy nhau');
});
desk(() => { // card ẩn trong khung đang gập và card đang hiện không đẩy nhau; card ẩn của cùng một khung vẫn đẩy nhau, của hai khung thì không
  const a = put('a', 0, 0, 200, { tucked: 'g' }), b = put('b', 0, 100, 100), c = put('c', 0, 150, 100, { tucked: 'g' }), d = put('d', 0, 160, 100, { tucked: 'h' });
  settle(); assert.deepEqual([a.y, b.y, c.y, d.y], [0, 100, 200 + GAP, 160]);
});
for (const [xa, xb] of [[0, 300], [300, 0]]) { // hai cột sát mép nhau, trái phải đều vậy: card gốc và card con
  desk(() => { put('a', xa, 0, 200); const b = put('b', xb, 100, 100); settle(); assert.equal(b.y, 100, 'sát mép chưa phải chồng nhau'); });
  desk(() => { put('p', -900, 0, 90); put('a', xa, 0, 200, { parent: 'p' }); const b = put('b', xb, 100, 100, { parent: 'p' }); settle(); assert.equal(b.y, 100, 'card con sát mép'); });
}
desk(() => { // chỉ card việc gốc đẩy nhau: ghi chú và tài liệu đứng yên và không đẩy ai
  const n = put('n', 0, 0, 200, { type: 'note' }), w = put('w', 0, 100, 100), d = put('d', 0, 150, 100, { type: 'doc' });
  settle(); assert.deepEqual([n.y, w.y, d.y], [0, 100, 150]);
});
desk(() => { // card con đã tự kéo cũng ở nguyên, em nó vẫn được xếp
  put('p', 0, 0, 90); put('k1', 400, 0, 500, { parent: 'p' }); const k2 = put('k2', 400, 150, 100, { parent: 'p', moved: true }), k3 = put('k3', 400, 200, 100, { parent: 'p' });
  settle(); assert.equal(k2.y, 150); assert.equal(k3.y, 500 + GAP);
});
desk(() => { // card con cao lên: đẩy card dưới cùng cả nhánh của nó
  const p = put('p', 0, 0, 100), k1 = put('k1', 400, 0, 500, { parent: 'p' }), k2 = put('k2', 400, 150, 100, { parent: 'p' }), g = put('g', 800, 160, 100, { parent: 'k2' });
  assert.equal(subBottom(p), 500, 'đáy của nhánh là đáy card thấp nhất');
  settle();
  assert.equal(k1.y, 0); assert.equal(k2.y, 500 + GAP); assert.equal(g.y, 500 + GAP + 10, 'card cháu đi theo');
});

// ---- khung: hai bảng của docs/plans/2026-12-29-tim-kiem-va-khung.md
{
  const a = { x: 100, y: 100, w: 300, h: 200 };
  assert.deepEqual(boxOf([a], 28, 44), { x: 72, y: 28, w: 356, h: 300 }, '1. một card');
  assert.deepEqual(boxOf([a, { x: 600, y: -50, w: 100, h: 500 }], 28, 44), { x: 72, y: -122, w: 656, h: 600 }, '2. hai card rời nhau: hộp bao cả hai');
  assert.equal(boxOf([], 28, 44), null, '3. không card nào');
}
{
  const f = { id: 'f', x: 0, y: 0, w: 100, h: 50 }, g = { id: 'g', x: 50, y: 0, w: 100, h: 50 };
  assert.equal(dropFrame({ x: 10, y: 10 }, [f, g]), 'f', '1. trong một khung');
  assert.equal(dropFrame({ x: 10, y: 60 }, [f, g]), null, '2. ngoài mọi khung');
  assert.deepEqual([dropFrame({ x: 70, y: 10 }, [f, g]), dropFrame({ x: 70, y: 10 }, [g, f])], ['g', 'f'], '3. hai khung chồng nhau: khung vẽ sau');
  for (const [x, y] of [[0, 0], [100, 50], [0, 50], [100, 0]]) assert.equal(dropFrame({ x, y }, [f]), 'f', '4. đúng trên mép');
  assert.equal(dropFrame({ x: 1, y: 1 }, []), null, '5. không có khung nào');
}

{
  const block = (name, w = 100, h = 50, id = name) => ({ id, name, w, h }), names = (...l) => tidy(l.map(n => block(n)), 10).map(b => b.id);
  assert.deepEqual(tidy([], 10), [], '1. không khối nào');
  assert.deepEqual(tidy([block('a')], 10), [{ id: 'a', x: 0, y: 0 }], '2. một khối');
  assert.deepEqual(tidy(['d', 'b', 'a', 'c'].map(n => block(n)), 10), [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 110, y: 0 }, { id: 'c', x: 0, y: 60 }, { id: 'd', x: 110, y: 60 }], '3. bốn khối: 2 cột');
  assert.deepEqual(tidy([block('a'), block('b', 300, 80), block('c')], 10), [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 110, y: 0 }, { id: 'c', x: 0, y: 90 }], '4. hàng cao theo khối cao nhất');
  assert.deepEqual(names('Việc 10', 'Việc 2', 'việc 1'), ['việc 1', 'Việc 2', 'Việc 10'], '5. số theo giá trị, không phân biệt hoa thường');
  assert.deepEqual(names('Ăn', 'An', 'Âm'), ['An', 'Ăn', 'Âm'], '6. bảng chữ cái tiếng Việt');
  assert.deepEqual(tidy([block('a', 1, 1, 'x'), block('a', 1, 1, 'y')], 10).map(b => b.id), ['x', 'y'], '7. cùng tên: giữ thứ tự vào');
  assert.deepEqual(tidy(['a', 'b', 'c', 'd', 'e'].map(n => block(n)), 10).map(b => [b.x, b.y]), [[0, 0], [110, 0], [220, 0], [0, 60], [110, 60]], '8. năm khối: 3 cột');
  // sắp xếp lại bàn (docs/plans/2026-12-29-sap-xep-ban.md): theo thứ tự tạo, ghi chú sau cùng
  const made = (id, n, more) => ({ ...block(id), n, ...more }), ids = (l, by) => tidy(l, 10, by).map(b => b.id);
  assert.deepEqual(ids([made('x', 3), made('y', 1), made('z', 2)], 'made'), ['y', 'z', 'x'], '9. theo thứ tự tạo');
  assert.deepEqual(ids([made('x', 1), made('y', 1)], 'made'), ['x', 'y'], '10. cùng số: giữ thứ tự vào');
  assert.deepEqual(ids([block('x'), made('y', 5)], 'made'), ['y', 'x'], '11. không có số thì đứng sau');
  assert.deepEqual(ids([made('b', 1), made('a', 2)], 'made'), ['b', 'a'], '12. theo thứ tự tạo thì không xét tên');
  assert.deepEqual(ids([made('a', 1, { last: true }), made('z', 2)], 'name'), ['z', 'a'], '13. ghi chú đứng sau cùng');
  assert.deepEqual(ids([made('q', 2, { last: true }), made('p', 1, { last: true }), made('z', 9)], 'made'), ['z', 'q', 'p'], '14. các ghi chú giữ thứ tự vào');
  assert.deepEqual(ids([made('b', 1), made('a', 2)], 'x'), ['a', 'b'], '15. tiêu chuẩn lạ: như theo tên');
  assert.deepEqual(['d12', 'claude-work-d7', 'c5', 'guide-0', '', undefined].map(madeOf), [12, 7, 5, Infinity, Infinity, Infinity], 'madeOf: số thứ tự tạo từ id card');
}

console.log('✓ layout: đường nối, xếp chỗ, card đã kéo, cả nhánh, card ẩn, vẽ và gỡ đường, hộp khung, chỗ thả, xếp theo tên');
