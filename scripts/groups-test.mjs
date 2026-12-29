#!/usr/bin/env node
// Khung (src/groups.js): id nào ở lại, id nào rời khung. Đây là chỗ bỏ dữ liệu đã lưu, nên mỗi luật một ca: node scripts/groups-test.mjs
import assert from 'node:assert/strict';

// vừa đủ trang để src/groups.js nạp được (nó kéo theo controls.js, card-view.js, lit-html); không ca nào ở đây vẽ gì
const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, append() {}, before() {}, remove() {}, setAttribute() {}, querySelector: el, querySelectorAll: () => [], addEventListener() {} });
globalThis.document = { documentElement: el(), body: el(), createElement: el, createElementNS: el, createTreeWalker: () => ({}), createComment: () => ({}), querySelector: el, querySelectorAll: () => [], addEventListener() {} };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.location = { search: '?mock' };
globalThis.requestAnimationFrame = () => 0; globalThis.cancelAnimationFrame = () => {};
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; globalThis.addEventListener = () => {}; globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { cards } = await import('../src/state.js');
const { loadGroups, saveGroups, kept, heardClosed, gather, join } = await import('../src/groups.js');

const D = 'claude', put = (id, more = {}) => { const c = { id, type: 'work', desk: D, x: 0, y: 0, el: el(), ...more }; cards.set(id, c); return c; };
const ids = () => saveGroups(D).map(g => [g.id, g.cards]), shut = (...l) => l.map(id => ({ id }));
const fresh = groups => { cards.clear(); loadGroups(D, groups); };

// một việc ở hai khung (bảng readView, dòng 14): khung đứng trước giữ, khung sau hết id thì mất
fresh([{ id: 'a', name: 'A', cards: ['d1', 'd2'] }, { id: 'b', name: 'B', cards: ['d2', 'd3'] }, { id: 'c', name: 'C', cards: ['d1'] }]);
assert.deepEqual(ids(), [['a', ['d1', 'd2']], ['b', ['d3']]], 'trùng id: khung trước giữ');

// bàn đang dựng lại: id chưa có card vẫn được ghi nguyên, không mất khung khi bố cục được lưu giữa chừng
fresh([{ id: 'a', name: 'A', cards: ['d1', 'd2'] }]); put('d1');
assert.deepEqual(ids(), [['a', ['d1', 'd2']]], 'card chưa về: id còn');

// danh sách "Đã đóng" về lần đầu: id không có trên bàn, không có trong kho thì gỡ; id trong kho thì ở lại
heardClosed(D, shut('d2'), []);
assert.deepEqual(ids(), [['a', ['d1', 'd2']]], 'việc đã cất nhớ khung');
fresh([{ id: 'a', name: 'A', cards: ['d1', 'd9'] }, { id: 'b', name: 'B', cards: ['d8'] }]); put('d1');
heardClosed(D, [], []);
assert.deepEqual(ids(), [['a', ['d1']]], 'id chết bị gỡ, khung hết id bị xóa');

// file kho không đọc được trong lần chạy này: danh sách rỗng không có nghĩa là việc đã cất không còn
fresh([{ id: 'a', name: 'A', cards: ['d1', 'd2'] }]); put('d1');
heardClosed(D, [], [], false);
assert.deepEqual(ids(), [['a', ['d1', 'd2']]], 'closed-unread: không dọn');
heardClosed(D, [], []);
assert.deepEqual(ids(), [['a', ['d1', 'd2']]], 'lần dọn chỉ có một, ở tin đầu tiên');

// về sau: việc bị xóa hẳn khỏi kho thì rời khung; việc vừa mở lại (không còn trong kho, đã lên bàn) thì ở lại
fresh([{ id: 'a', name: 'A', cards: ['d1', 'd2', 'd3'] }]); put('d1');
heardClosed(D, shut('d2', 'd3'), []);
put('d3'); heardClosed(D, shut('d2'), shut('d2', 'd3'));
assert.deepEqual(ids(), [['a', ['d1', 'd2', 'd3']]], 'mở lại: còn trong khung');
heardClosed(D, [], shut('d2'));
assert.deepEqual(ids(), [['a', ['d1', 'd3']]], 'xóa hẳn: rời khung');

// đóng card: cất dưới id khác (mock) thì khung ghi id mới; không có gì được cất thì khung quên nó
fresh([{ id: 'a', name: 'A', cards: ['d1', 'd2'] }]); const one = put('d1'), two = put('d2');
kept(one, 'd7'); assert.deepEqual(ids(), [['a', ['d7', 'd2']]], 'cất dưới id mới');
kept(two, null); assert.deepEqual(ids(), [['a', ['d7']]], 'nhánh trống: quên');

// gom và chuyển khung: một việc chỉ ở một khung, tính theo card đầu; khung hết việc thì mất
fresh([]); const top = put('d1'), kid = put('d2', { parent: 'd1' }), other = put('d3');
const g = gather(D, [kid]); assert.deepEqual(ids(), [[g.id, ['d1']]], 'gom card con là gom cả việc');
const h = gather(D, [top, other]); assert.deepEqual(ids(), [[h.id, ['d1', 'd3']]], 'chuyển sang khung mới, khung cũ hết việc thì mất');
join(D, [kid], null); assert.deepEqual(ids(), [[h.id, ['d3']]], 'kéo ra ngoài: cả việc rời khung');

console.log('✓ khung: id ở lại và rời khung, trùng id, dọn id chết, kho không đọc được, cất và mở lại, gom và chuyển khung');
