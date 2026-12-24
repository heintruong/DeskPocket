#!/usr/bin/env node
// Checks the list of steps on a card of work (todos in src/card-view.js) and when it folds into one line (progOut in src/beside.js):
//   node scripts/progress-test.mjs
import assert from 'node:assert/strict';
const el = () => ({ style: {}, dataset: {}, classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, append() {}, addEventListener() {}, querySelector: el, querySelectorAll: () => [] });
Object.assign(globalThis, { // just enough of a page for the modules to load; nothing is drawn
  document: { ...el(), createTreeWalker: () => ({}), createComment: el, createElement: el, createElementNS: el, documentElement: el(), body: el() },
  location: { search: '?mock' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), ResizeObserver: class { observe() {} },
});
const { todos } = await import('../src/card-view.js'), { progOut } = await import('../src/beside.js'), { cards } = await import('../src/state.js'), { settings } = await import('../src/look.js');

const L = [{ t: 'Một', done: true }, { t: 'Hai <b>"x"', done: false, now: true }, { t: 'Ba', done: false }], turn = (state, l = L) => ({ state, todos: l });
const rows = h => h.split('class="td').length - 1;
assert.deepEqual([rows(todos(turn('running'))), rows(todos(turn('running'), false))], [3, 3], 'không có card Tiến độ: đủ danh sách');
const one = todos(turn('running'), true);
assert.equal(rows(one), 0);
assert.match(one, /1\/3 việc/);
assert.match(one, /Hai &lt;b&gt;/);
assert.ok(!one.includes('<b>"x"') && !one.includes('Ba'), 'chữ của Claude được thoát; chỉ có việc đang làm');
for (const s of ['done', 'stopped', 'error']) assert.ok(/1\/3 việc/.test(todos(turn(s), true)) && !todos(turn(s), true).includes('Hai'), s + ': không việc nào đang làm');
assert.ok(!todos(turn('running', L.map(x => ({ ...x, now: false }))), true).includes('<b'), 'chưa bắt đầu việc nào');
const all = turn('running', L.map(x => ({ t: x.t, done: true })));
assert.equal(todos(all, true), todos(all), 'xong hết: như nhau');
assert.match(todos(all), /3\/3 việc/);
for (const t of [undefined, turn('running', null), turn('running', [])]) assert.equal(todos(t, true), '');

cards.set('p', {});
for (const [autoPin, pins, want, what] of [
  [true, undefined, true, 'sắp tự ra bàn'], [true, { changes: 'x' }, true, 'sắp tự ra bàn, đã có card khác'], [false, undefined, false, 'tắt Tự đưa ra bàn'],
  [true, { progress: 'p' }, true, 'đang trên bàn'], [false, { progress: 'p' }, true, 'tắt nhưng đã tick'],
  [true, { progress: 'gone' }, false, 'đã đóng'], [true, { progress: null }, false, 'đã đóng trước khi mở lại bàn']]) {
  settings.autoPin = autoPin;
  assert.equal(progOut({ pins }), want, what);
}
console.log('progress-test: ok');
