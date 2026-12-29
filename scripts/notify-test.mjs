#!/usr/bin/env node
// Checks notifications and the page title (src/notify.js) with a fake Notification: node scripts/notify-test.mjs
import assert from 'node:assert/strict';
const { locks } = navigator; Object.defineProperty(globalThis, 'navigator', { value: {}, writable: true }); // không có Web Locks: báo ngay. Hai tab thì ở cuối bài
import { shouldNotify, lostNews, tabTitle, away, permission, askPermission, show, drop, clear } from '../src/notify.js';

const ALL = { need: true, error: true, done: true }, HERE = { away: false, on: true, kinds: ALL }, GONE = { away: true, on: true, kinds: ALL };
const run = (states, o) => states.slice(1).map((s, i) => shouldNotify(states[i], s, o));

/* ---- bảng 1 của plan ---- */
for (const [what, states, o, want] of [
  ['chờ bạn', ['working', 'wait'], GONE, ['need']],
  ['lỗi', ['working', 'error'], GONE, ['error']],
  ['xong', ['working', 'done'], GONE, ['done']],
  ['xong, loại Xong tắt', ['working', 'done'], { ...GONE, kinds: { ...ALL, done: false } }, [null]],
  ['bạn bấm Dừng', ['working', 'stopped'], GONE, [null]],
  ['lần chờ mới', ['working', 'wait', 'working', 'wait'], GONE, ['need', null, 'need']],
  ['vẫn đang chờ', ['wait', 'wait'], GONE, [null]],
  ['vẫn xong', ['done', 'done'], GONE, [null]],
  ['đang nhìn app', ['working', 'wait', 'error', 'done'], HERE, [null, null, null]],
  ['công tắc tắt hoặc chưa có quyền', ['working', 'wait', 'error', 'done'], { ...GONE, on: false }, [null, null, null]],
  ['loại Cần bạn tắt', ['working', 'wait'], { ...GONE, kinds: { ...ALL, need: false } }, [null]],
  ['loại Lỗi tắt', ['working', 'error'], { ...GONE, kinds: { ...ALL, error: false } }, [null]],
  ['card vừa tạo ở todo', [undefined, 'todo'], GONE, [null]],
  ['card sinh ra đã chờ', [undefined, 'wait'], GONE, [null]],
  ['card sinh ra đã lỗi', [undefined, 'error'], GONE, [null]],
  ['card sinh ra đã xong', [undefined, 'done'], GONE, [null]],
]) assert.deepEqual(run(states, o), want, what);

/* ---- bảng mất kết nối ---- */
for (const [what, n, o, want] of [
  ['ba card đang dở: một thông báo', 3, GONE, '3 việc đang làm dở'],
  ['không card nào chạy', 0, GONE, ''],
  ['đang nhìn app', 3, HERE, null],
  ['công tắc tắt hoặc chưa có quyền', 3, { ...GONE, on: false }, null],
  ['loại Lỗi tắt', 3, { ...GONE, kinds: { ...ALL, error: false } }, null],
]) assert.equal(lostNews(n, o), want, what);

/* ---- bảng 2 của plan ---- */
for (const [need, fresh, want] of [[0, 0, 'DeskPocket'], [1, 0, '(1) DeskPocket'], [0, 2, '(2) DeskPocket'], [1, 2, '(3) DeskPocket']])
  assert.equal(tabTitle('DeskPocket', need, fresh), want);

/* ---- lớp bọc Notification ---- */
assert.equal(permission(), 'none'); // trình duyệt không hỗ trợ
assert.equal(await askPermission(), 'none');
show('need', 'c1', 'việc', () => {}); // không hỗ trợ: không ném lỗi

const made = [];
let answer = 'granted', focused = 0;
globalThis.window = { focus: () => focused++ };
globalThis.Notification = class {
  static permission = 'default';
  static async requestPermission() { return this.permission = answer; }
  constructor(title, o) { Object.assign(this, { title, ...o, closed: 0 }); made.push(this); }
  close() { this.closed++; }
};
assert.equal(permission(), 'default');
assert.equal(await askPermission(), 'granted');
answer = 'denied';
assert.equal(await askPermission(), 'denied');
Notification.requestPermission = cb => { Notification.permission = 'granted'; setTimeout(cb, 5, 'granted'); }; // Safari cũ: chỉ có callback
assert.equal(await askPermission(), 'granted');

for (const [doc, want] of [[{ hidden: false, hasFocus: () => true }, false], [{ hidden: true, hasFocus: () => false }, true], [{ hidden: false, hasFocus: () => false }, true]]) {
  globalThis.document = doc;
  assert.equal(away(), want);
}

let opened = 0;
show('need', 'c1', '<b>Sửa</b>\n  lỗi', () => opened++);
show('error', 'c1', 'Sửa lỗi', () => opened++);
show('done', 'c2', '😀'.repeat(200), () => opened++);
assert.deepEqual(made.map(n => n.title), ['Cần bạn duyệt', 'Có lỗi', 'Xong']);
assert.equal(made[0].body, '<b>Sửa</b> lỗi'); // chữ thuần, một dòng
assert.equal([...made[2].body].length, 80); // emoji hai đơn vị mã vẫn nguyên
assert.ok(made[2].body.endsWith('😀…'));
assert.equal(made[0].tag, made[1].tag); // cùng card: thay nhau
assert.notEqual(made[1].tag, made[2].tag);
assert.equal(made[0].closed, 0);
made[0].onclose(); // cái cũ đóng muộn: không làm mất dấu cái mới
made[1].onclick();
assert.deepEqual([opened, focused, made[1].closed], [1, 1, 1]);
clear();
assert.equal(made[2].closed, 1); // quay lại app: đóng hết
clear();
assert.equal(made[2].closed, 1);


const body = name => { show('done', 'x', name); return made.at(-1).body; };
assert.equal(body('Sửa\u202egnp.exe\u2066 \u200fa\u0000\u0007b\u007f\nc'), 'Sửagnp.exe a b c'); // ký tự đảo chiều bỏ hẳn, ký tự điều khiển thành khoảng trắng
const family = '👨‍👩‍👧', e = 'e\u0302\u0301'; // emoji ghép; "ế" dạng tách
for (const g of [family, e]) {
  assert.equal(body(g.repeat(80)), g.repeat(80)); // đúng 80 cụm chữ: không cắt
  assert.equal(body(g.repeat(81)), g.repeat(79) + '…'); // cắt giữa hai cụm, không giữa một cụm
}

// dọn: đóng card thì đóng thông báo của nó; bạn tự gạt đi rồi thì không đóng lần nữa
const n1 = (show('need', 'c5', 'a'), made.at(-1)), n2 = (show('need', 'c6', 'b'), made.at(-1));
drop('c5'); drop('c5'); drop('không có');
n2.onclose(); clear();
assert.deepEqual([n1.closed, n2.closed], [1, 0]);
show('lost', 'lost', ''); const l = made.at(-1);
assert.deepEqual([l.title, l.body, l.tag], ['Mất kết nối với DeskPocket', '', 'deskpocket-lost']);
l.onclick(); // không có việc gì để mở: chỉ đưa cửa sổ ra trước
assert.equal(focused, 2);

/* ---- hai tab cùng trình duyệt: một việc một thông báo, và không tab nào báo khi bạn đang nhìn một trong hai ---- */
globalThis.navigator = { locks }; const other = await import('../src/notify.js?tab=2'), wait = ms => new Promise(r => setTimeout(r, ms)), titles = () => made.splice(0).map(n => [n.title, n.body]);
const at = seen => { globalThis.document = seen ? { hidden: false, hasFocus: () => true } : { hidden: true, hasFocus: () => false }; };
at(false); made.length = 0; show('need', 'd1', 'việc'); other.show('need', 'd1', 'việc'); await wait(20); assert.deepEqual(titles(), [['Cần bạn duyệt', 'việc']]);
other.show('done', 'd1', 'việc'); show('need', 'd2', 'khác'); await wait(20); assert.deepEqual(titles(), [['Xong', 'việc'], ['Cần bạn duyệt', 'khác']], 'tin khác, card khác: vẫn báo');
show('need', 'd1', 'lần nữa'); await wait(20); assert.deepEqual(titles(), [['Cần bạn duyệt', 'lần nữa']], 'cùng tab báo tiếp được ngay');
at(true); other.look(); other.look(); await wait(20); at(false); show('need', 'd3', 'x'); await wait(20); assert.deepEqual(titles(), [], 'đang nhìn tab kia');
other.look(); await wait(20); show('need', 'd3', 'x'); await wait(20); assert.deepEqual(titles(), [['Cần bạn duyệt', 'x']], 'rời cả hai tab rồi');
await wait(3100); other.show('need', 'd1', 'lần sau'); await wait(20); assert.deepEqual(titles(), [['Cần bạn duyệt', 'lần sau']], 'chuyện của lần sau: tab nào cũng báo được');

console.log('OK: thông báo');
