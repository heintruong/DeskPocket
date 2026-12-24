#!/usr/bin/env node
// Checks the list of turns on a card (src/turns.js): node scripts/turns-test.mjs
import assert from 'node:assert/strict';
import { enqueue, begin, last, finish, unqueue, putList, claim, listed, foldTodos } from '../src/turns.js';

const card = () => ({ turns: [], queue: [] });
const EMPTY = { atts: [], state: 'running', logs: [], events: [], stream: '', body: null, todos: null, lists: [], error: null };

{ // câu đầu, rồi câu thứ hai khi câu đầu còn chạy: lượt đầu xong, chữ đang chạy thành câu trả lời
  const c = card();
  assert.equal(last(c), undefined);
  begin(c, { id: 'a', text: 'một' });
  assert.deepEqual(last(c), { id: 'a', text: 'một', ...EMPTY });
  last(c).stream = 'nửa câu';
  begin(c, { id: 'b', text: 'hai' });
  assert.deepEqual(c.turns.map(t => [t.id, t.state, t.stream, t.body]), [['a', 'done', '', 'nửa câu'], ['b', 'running', '', null]]);
}
{ // câu đang chờ tới lượt thì rời hàng chờ, câu khác còn nguyên
  const c = card();
  for (const id of ['a', 'b']) enqueue(c, { id, text: id });
  begin(c, { id: 'a', text: 'a' });
  assert.deepEqual([c.queue, c.turns.length], [[{ id: 'b', text: 'b', atts: [] }], 1]);
}
{ // dừng: giữ phần chữ dở; trả lại các câu chờ đúng thứ tự gõ
  const c = card();
  begin(c, { id: 'a', text: 'a' }); last(c).stream = 'dở';
  enqueue(c, { id: 'b', text: 'hai' }); enqueue(c, { id: 'c', text: 'ba' });
  finish(c, 'stopped');
  assert.deepEqual([last(c).state, last(c).body, last(c).stream], ['stopped', 'dở', '']);
  assert.deepEqual([unqueue(c).map(q => q.text), c.queue], [['hai', 'ba'], []]);
}
{ // câu cuối cùng thay chữ đang chạy; lượt đã dừng thì begin không đổi nó thành xong
  const c = card();
  begin(c, { id: 'a', text: 'a' }); last(c).stream = 'thô';
  finish(c, 'done', { body: 'đủ' });
  assert.equal(last(c).body, 'đủ');
  begin(c, { id: 'b', text: 'b' }); finish(c, 'stopped');
  begin(c, { id: 'c', text: 'c' });
  assert.deepEqual(c.turns.map(t => t.state), ['done', 'stopped', 'running']);
}
{ // lỗi rồi Thử lại cùng id: vẫn một lượt, chạy lại từ rỗng
  const c = card();
  begin(c, { id: 'a', text: 'a' }); Object.assign(last(c), { stream: 'dở', logs: ['x'], todos: [{ t: 'v', done: false }] });
  finish(c, 'error', { error: 'Hỏng' });
  assert.deepEqual([last(c).state, last(c).error, last(c).body], ['error', 'Hỏng', 'dở']);
  begin(c, { id: 'a', text: 'a' });
  assert.deepEqual(c.turns, [{ id: 'a', text: 'a', ...EMPTY }]);
}
{ // danh sách nằm trong lượt đã tạo ra nó; card tách ra nối về đúng dòng đã bấm, kể cả hai dòng giống tên
  const c = card(), A = { title: 'A', detail: 'x', ref: 'D-1' }, A2 = { title: 'A', detail: 'y', ref: 'D-1' }, B = { title: 'B', detail: '', ref: '' };
  begin(c, { id: 'a', text: 'a' }); putList(c, { id: 'l', title: 'L', items: [A, A2, B] });
  begin(c, { id: 'b', text: 'b' }); putList(c, { id: 'l', title: 'L', items: [B] });
  assert.deepEqual(c.turns.map(t => t.lists.map(l => l.items.length)), [[3], [1]]);
  const [l] = c.turns[0].lists;
  assert.equal(claim(c, { id: 'c0', title: 'A', summary: 'y', ref: 'D-1' }), false, 'chưa bấm thì không nối');
  l.items[1].asked = l.items[2].asked = true;
  assert.equal(claim(c, { id: 'c1', title: 'B' }), true); claim(c, { id: 'c2', title: 'A', summary: 'y', ref: 'D-1' });
  assert.deepEqual(l.items.map(i => [i.card, i.asked]), [[null, false], ['c2', false], ['c1', false]]);
  begin(c, { id: 'c', text: 'c' }); putList(c, { id: 'm', title: 'M', items: [A, B] }); // gọi lại trong cùng lượt: thay chỗ, dòng đã tách vẫn nhớ card
  const m = c.turns[2].lists[0]; m.items[0].asked = true; claim(c, { id: 'c3', ...A, summary: 'x' }); m.sel.add(1);
  putList(c, { id: 'm', title: 'M2', items: [B, A] });
  assert.deepEqual([c.turns[2].lists.length, m.title, m.items.map(i => i.card), m.sel.size], [1, 'M2', [null, 'c3'], 0]);
}
{ // file đính kèm đi theo câu: từ hàng chờ sang lượt, còn khi Thử lại, về cùng câu khi bị trả; backend đưa thì theo backend
  const c = card(), A = [{ name: 'a.png' }], B = [{ name: 'b.md' }];
  begin(c, { id: 'x', text: 'x', atts: A }); assert.equal(last(c).atts, A);
  enqueue(c, { id: 'y', text: 'y', atts: B }); enqueue(c, { id: 'z', text: 'z', atts: A });
  begin(c, { id: 'y', text: 'y' }); assert.equal(last(c).atts, B);
  finish(c, 'error', { error: 'x' }); begin(c, { id: 'y', text: 'y' }); assert.equal(last(c).atts, B);
  assert.deepEqual(unqueue(c), [{ id: 'z', text: 'z', atts: A }]);
}
{ // danh sách việc của lượt gần nhất có danh sách: hỏi thêm một câu không làm mất nó, danh sách mới thay danh sách cũ
  const c = card(), A = [{ t: 'a', done: true }], B = [{ t: 'b', done: false }];
  for (const x of [undefined, {}, c]) assert.equal(listed(x), undefined);
  begin(c, { id: 'a', text: 'a' }); assert.equal(listed(c), undefined);
  last(c).todos = A; begin(c, { id: 'b', text: 'b' }); assert.equal(listed(c), c.turns[0]);
  last(c).todos = B; assert.equal(listed(c).todos, B);
  begin(c, { id: 'c', text: 'c' }); last(c).todos = []; assert.deepEqual(listed(c).todos, []); // xóa hết ở lượt sau: không hiện lại danh sách lượt trước
  begin(c, { id: 'd', text: 'd' }); assert.equal(listed(c), c.turns[2]);
}
{ // danh sách dài hơn mười dòng: việc đã xong thu lại; ngắn hơn thì giữ nguyên thứ tự
  const l = (n, done) => Array.from({ length: n }, (_, i) => ({ t: 'v' + i, done: i < done })), size = (n, d) => { const f = foldTodos(l(n, d)); return [f.fold.length, f.rows.length]; };
  assert.deepEqual([size(0, 0), size(3, 2), size(10, 9), size(11, 0), size(11, 4), size(12, 12)], [[0, 0], [0, 3], [0, 10], [0, 11], [4, 7], [12, 0]]);
  const mixed = [...l(10, 0), { t: 'giữa', done: true }, { t: 'đang', done: false, now: true }], f = foldTodos(mixed);
  assert.deepEqual([f.fold.map(x => x.t), f.rows.at(-1)], [['giữa'], { t: 'đang', done: false, now: true }]);
}
finish(card(), 'done'); // chưa có lượt nào: không làm gì
console.log('turns: ok');
