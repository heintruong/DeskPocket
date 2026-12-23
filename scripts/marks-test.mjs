#!/usr/bin/env node
// Checks the marks of a card (src/marks.js): node scripts/marks-test.mjs
import assert from 'node:assert/strict';
import { addMark, addAllowed, addTurn, addTodos, worth, DONE } from '../src/marks.js';

const texts = ms => ms.map(m => m.t);
const todo = s => s.split(' ').map(x => ({ t: x[0], done: x[1] === '+' })); // 'A+ B' → A done, B open

{ // cho phép liên tiếp: một dòng có số đếm, ghi lệnh gần nhất; việc khác chen vào thì đếm lại
  const ms = [];
  addAllowed(ms, 'ls'); assert.deepEqual(texts(ms), ['Bạn đã cho phép: ls']);
  for (const c of ['a', 'b', 'npm test']) addAllowed(ms, c);
  assert.deepEqual(texts(ms), ['Bạn đã cho phép 4 lần, gần nhất: npm test']);
  addMark(ms, 'you', 'Bạn đã từ chối: rm x'); addAllowed(ms, 'c'); addAllowed(ms, 'd');
  addMark(ms, 'todo', 'Xong phần 1'); addAllowed(ms, 'e');
  assert.deepEqual(texts(ms).slice(1), ['Bạn đã từ chối: rm x', 'Bạn đã cho phép 2 lần, gần nhất: d', 'Xong phần 1', 'Bạn đã cho phép: e']);
}
{ // file đổi: một dòng mỗi lượt, số tăng dần; lượt sau là dòng mới
  const ms = [];
  addMark(ms, 'ask', 'một'); addMark(ms, 'files', 'Đã đổi 1 file'); addMark(ms, 'todo', 'A'); addMark(ms, 'files', 'Đã đổi 3 file');
  addMark(ms, 'ask', 'hai'); addMark(ms, 'files', 'Đã đổi 4 file');
  assert.deepEqual(texts(ms), ['một', 'A', 'Đã đổi 3 file', 'hai', 'Đã đổi 4 file']);
}
{ // dòng "Đã đổi" ở giữa bị rút ra thì hai dòng cho phép hai bên gộp lại, và đếm tiếp được
  const ms = [];
  addMark(ms, 'ask', 'x'); addAllowed(ms, 'a'); addMark(ms, 'files', 'Đã đổi 1 file'); addAllowed(ms, 'b'); addMark(ms, 'files', 'Đã đổi 2 file');
  assert.deepEqual(texts(ms), ['x', 'Bạn đã cho phép 2 lần, gần nhất: b', 'Đã đổi 2 file']);
  addMark(ms, 'files', 'Đã đổi 3 file'); addMark(ms, 'todo', 'T'); addMark(ms, 'files', 'Đã đổi 4 file');
  assert.deepEqual(texts(ms), ['x', 'Bạn đã cho phép 2 lần, gần nhất: b', 'T', 'Đã đổi 4 file']);
}
{ // todo: chỉ ghi lúc chuyển sang xong; gõ thêm giữa lượt thì danh sách mang theo không ghi lại; việc sau trùng tên vẫn ghi
  const ms = [], step = (a, b) => addTodos(ms, a ? todo(a) : [], todo(b));
  step('', 'A B C'); step('A B C', 'A+ B C'); step('A+ B C', 'A+ B+ C');
  step('', 'A+ B+ C'); step('A+ B+ C', 'A+ B+ C'); step('A+ B+ C', 'A+ B+ C+');
  assert.deepEqual(texts(ms), ['A', 'B', 'C']);
  step('', 'A B'); step('A B', 'A+ B');
  assert.deepEqual(texts(ms), ['A', 'B', 'C', 'A']);
  ms.length = 0; step('D D', 'D+ D'); step('D+ D', 'D+ D+'); // hai todo cùng tên
  assert.deepEqual(texts(ms), ['D', 'D']);
}
{ // lượt mới: lượt trước đã trả lời mà chưa đóng thì ghi xong; chưa trả lời, đã đóng, hay Thử lại thì không
  const start = (before, t) => { const ms = []; addTurn(ms, before, t); return texts(ms); };
  const run = { id: 'a', state: 'running', body: 'đáp' }, t = { id: 'b', text: ' câu ' };
  assert.deepEqual(start(run, t), [DONE, 'câu']);
  for (const l of [undefined, { ...run, body: null }, { ...run, state: 'done' }, { ...run, id: 'b' }]) assert.deepEqual(start(l, t), ['câu']);
  for (const text of ['', ' \n', null, undefined]) assert.deepEqual(start(undefined, { id: 'b', text }), ['Bắt đầu']);
  assert.deepEqual(start(undefined, { id: 'b', text: 5 }), ['5']);
}
{ // một dòng, tối đa 120 ký tự, không cắt đôi emoji; trống thì bỏ
  const ms = [];
  addMark(ms, 'claude', ' tìm ra\n\n nguyên nhân '); addMark(ms, 'claude', ' \n '); addMark(ms, 'claude', undefined);
  addMark(ms, 'claude', '🙂'.repeat(120)); addMark(ms, 'ask', '🙂'.repeat(121)); addAllowed(ms, 'x'.repeat(500));
  assert.deepEqual([ms[0].t, ms.length, ms[1].t], ['tìm ra nguyên nhân', 4, '🙂'.repeat(120)]);
  assert.equal(ms[2].t, '🙂'.repeat(119) + '…');
  assert.equal([...ms[3].t].length, 120);
}
{ // giữ 500 mốc cuối
  const ms = [];
  for (let i = 1; i <= 510; i++) addMark(ms, 'todo', 'm' + i);
  assert.deepEqual([ms.length, ms[0].t, ms.at(-1).t], [500, 'm11', 'm510']);
  addAllowed(ms, 'x'); assert.deepEqual([ms.length, ms[0].t], [500, 'm12']);
}
{ // hỏi đáp thường không cần card Tiến độ
  const ms = [];
  assert.equal(worth(undefined), false);
  addMark(ms, 'ask', 'hỏi'); addMark(ms, 'done', DONE); addMark(ms, 'bad', 'Đã dừng');
  assert.equal(worth(ms), false);
  addMark(ms, 'claude', 'Chọn hướng A'); assert.equal(worth(ms), true);
}
console.log('marks: ok');
