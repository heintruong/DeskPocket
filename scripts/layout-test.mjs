#!/usr/bin/env node
// Checks where cards stand and how edges run (src/layout.js): node scripts/layout-test.mjs
import assert from 'node:assert/strict';

// just enough page for src/state.js to load, and an edge (<g>) that remembers what was drawn on it
const node = () => {
  const at = {}, n = { at, dataset: {}, setAttribute(k, v) { at[k] = v; }, removeAttribute(k) { delete at[k]; } };
  const has = () => new Set((at.class ?? '').split(' ').filter(Boolean)), put = s => { at.class = [...s].join(' '); };
  n.classList = { contains: c => has().has(c), add(c) { put(has().add(c)); }, remove(c) { const s = has(); s.delete(c); put(s); } };
  return n;
};
const svgEl = () => {
  const path = node(), ports = [node(), node()], kids = [];
  return { ...node(), path, ports, kids, gone: false, querySelector: () => path, querySelectorAll: () => ports, appendChild(k) { kids.push(k); }, remove() { this.gone = true; } };
};
const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, append() {}, setAttribute() {}, querySelector: el });
globalThis.document = { documentElement: el(), createElement: el, createElementNS: svgEl, querySelector: el, querySelectorAll: () => [], addEventListener() {} };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.location = { search: '?mock' };
const { cards, layer } = await import('../src/state.js');
const { orth, settle, subBottom, clearOf, GAP, drawEdges, edgeEls } = await import('../src/layout.js');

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

console.log('✓ layout: đường nối, xếp chỗ, card đã kéo, cả nhánh, vẽ và gỡ đường');
