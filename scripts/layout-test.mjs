#!/usr/bin/env node
// Checks where cards stand and how edges run (src/layout.js): node scripts/layout-test.mjs
import assert from 'node:assert/strict';

// just enough page for src/state.js to load
const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, append() {}, setAttribute() {}, querySelector: el });
globalThis.document = { documentElement: el(), createElement: el, createElementNS: el, querySelector: el, querySelectorAll: () => [], addEventListener() {} };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.location = { search: '?mock' };
const { cards } = await import('../src/state.js');
const { orth, settle, subBottom, GAP } = await import('../src/layout.js');

const put = (id, x, y, h, more = {}) => {
  const c = { id, type: 'work', desk: 'claude', x, y, ...more, el: { offsetWidth: 300, offsetHeight: h, style: {} } };
  cards.set(id, c); return c;
};
const desk = f => { cards.clear(); f(); };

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
desk(() => { // card con cao lên: đẩy card dưới cùng cả nhánh của nó
  const p = put('p', 0, 0, 100), k1 = put('k1', 400, 0, 500, { parent: 'p' }), k2 = put('k2', 400, 150, 100, { parent: 'p' }), g = put('g', 800, 160, 100, { parent: 'k2' });
  assert.equal(subBottom(p), 500, 'đáy của nhánh là đáy card thấp nhất');
  settle();
  assert.equal(k1.y, 0); assert.equal(k2.y, 500 + GAP); assert.equal(g.y, 500 + GAP + 10, 'card cháu đi theo');
});

console.log('✓ layout: đường nối, xếp chỗ, card đã kéo, cả nhánh');
