#!/usr/bin/env node
// Checks the list of steps on a card of work (todos in src/card-view.js) and when it folds into one line (progOut in src/beside.js):
//   node scripts/progress-test.mjs
import assert from 'node:assert/strict';
const el = () => ({ style: {}, dataset: {}, classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, append() {}, addEventListener() {}, querySelector: el, querySelectorAll: () => [] });
const seen = []; // every ResizeObserver the page made
Object.assign(globalThis, { // just enough of a page for the modules to load; nothing is drawn
  document: { ...el(), createTreeWalker: () => ({}), createComment: el, createElement: el, createElementNS: el, documentElement: el(), body: el() },
  location: { search: '?mock' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), ResizeObserver: class { constructor(f) { seen.push(this); this.f = f; this.on = []; } observe(e) { this.on.push(e); } unobserve(e) { this.on = this.on.filter(x => x !== e); } },
});
const { todos, bringBox, stick } = await import('../src/card-view.js'), { progOut } = await import('../src/beside.js'), { cards } = await import('../src/state.js'), { settings } = await import('../src/look.js');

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

// what a copy of the repo has for your folder (`Bring` of src/wire.js): says how it stands, and every code has words of its own
const { BRING_CODES } = await import('../src/wire.js');
const box = (bring, o) => bringBox({ status: 'done', cfg: { folder: '/wt/x' }, apart: { from: '/u/du-<b>', branch: 'deskpocket/v' }, bring, ...o }), words = h => h.replace(/<(?!\/?b&gt;)[^>]*>/g, ''), few = (...files) => ({ files, more: 0 });
for (const [bring, o] of [[undefined], [{ left: 0 }], [{ left: 2 }, { status: 'working' }], [{ left: 2 }, { locked: 'x' }], [{ left: 2 }, { apart: undefined }]]) assert.equal(box(bring, o), '');
assert.match(words(box({ left: 3 })), /^Đưa 3 file về du-&lt;b&gt;$/); assert.match(words(box({ left: -1 })), /^Đưa kết quả về/);
assert.match(box({ left: 3, going: 'wait' }), /data-act="unbring"/); assert.doesNotMatch(box({ left: 3, going: 'now' }), /data-act/); assert.doesNotMatch(box({ left: 3, going: 'wait' }), /data-act="bring"/);
assert.match(words(box({ left: 0, done: 2, nested: few('kho/') })), /Đã đưa 2 file về .*chưa commit.*Không đưa kho\/: /); assert.match(words(box({ left: 0, nested: few('kho/') })), /^Không đưa kho/); assert.doesNotMatch(box({ left: 0, done: 2 }), /data-act/);
const said = BRING_CODES.map(code => words(box({ left: 1, no: { code, files: ['a<i>.js', 'b.js'], more: 4 } })));
assert.equal(new Set([...said, words(box({ left: 1, no: { code: 'apart-fail', ...few() } }))]).size, BRING_CODES.length + 1); assert.ok(said.every(t => /Đưa 1 file về/.test(t)));
assert.match(said[0], /a&lt;i&gt;\.js, b\.js và 4 file khác cũng đã đổi ở/); assert.match(said[BRING_CODES.indexOf('apart-half')], /Bản cũ của các file chưa về chỗ nằm ở a/); assert.doesNotMatch(said[BRING_CODES.indexOf('apart-half')], /Chưa file nào/);
assert.match(box({ left: 3, going: 'wait' }, { status: 'working' }), /data-act="unbring"/); // Claude goes on in the copy while this waits
assert.match(words(box({ left: 2, auto: few('.mcp.json') })), /Trong đó có file cấu hình.*: \.mcp\.json\./); assert.match(words(box({ left: 0, done: 2, auto: few('.mcp.json') })), /Vừa đưa về file cấu hình.*: \.mcp\.json\./);
assert.match(words(box({ left: 0, done: 2, old: { n: 1, at: '/nha/<i>/.cu-x' } })), /Đã thay hoặc xóa 1 file ở du-&lt;b&gt; mà bản cũ cần giữ lại\. Bản cũ giữ ở \/nha\/&lt;i&gt;\/\.cu-x,/); assert.match(words(box({ left: 3, old: { n: 1, at: '/x' } })), /Bản cũ giữ ở \/x/); // it stays while Claude goes on

// a chat stays at its end (stick in src/card-view.js). The first time nothing is measured: a size asked for once per card made a big desk take seconds
{
  let asked = 0; const th = { scrollTop: 0, get scrollHeight() { asked++; return 900; }, nextElementSibling: { hidden: false } }, root = { querySelector: () => th };
  const frame = () => { for (const o of seen) if (o.on.includes(th)) o.f([{ target: th }]); };
  stick(root); stick(root, true); assert.deepEqual([asked, th.scrollTop, th.nextElementSibling.hidden], [0, 0, true], 'vừa dựng: chưa hỏi kích thước, dù vẽ hai lần');
  frame(); assert.deepEqual([asked, th.scrollTop], [1, 900], 'cuộn một lần, trước khi khung hình được vẽ');
  th.scrollTop = 0; frame(); assert.equal(th.scrollTop, 0, 'xong thì thôi theo dõi');
  stick(root); assert.equal(th.scrollTop, 900, 'từ đó về sau cuộn ngay');
  th.free = true; th.scrollTop = 100; stick(root); assert.deepEqual([th.scrollTop, th.nextElementSibling.hidden], [100, false], 'bạn đã cuộn lên: ở yên, nút "Xuống cuối" hiện');
  stick(root, true); assert.deepEqual([th.scrollTop, th.free, th.nextElementSibling.hidden], [900, false, true], 'xuống cuối');
}
console.log('progress-test: ok');
