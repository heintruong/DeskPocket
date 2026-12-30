#!/usr/bin/env node
// Checks the list of turns on a card (src/turns.js): node scripts/turns-test.mjs
import assert from 'node:assert/strict';
import { repick, rejoin, rewinds, ownCommand, enqueue, begin, last, finish, unqueue, putList, claim, listed, foldTodos, resumable, settle } from '../src/turns.js';

// /rewind: mới nhất trước; nhánh mọc từ lượt ngay trước câu được chọn; câu đầu là cuộc trò chuyện mới, trừ khi trước nó còn chuyện nằm ngoài card
{ const T = [{ id: '1', text: 'a', atts: [] }, { id: '2', text: '/compact', atts: [] }, { id: '3', text: 'c', atts: [{}] }], ids = c => rewinds(c).map(t => [t.id, t.after]);
  assert.deepEqual(ids({ turns: T }), [['3', '2'], ['2', '1'], ['1', null]]);
  for (const x of [{ summary: 'câu trả lời cuối' }, { trimmed: true }]) assert.deepEqual(ids({ turns: T, ...x }).at(-1), ['1', null]); // lượt nào xong cũng ghi `summary`; cắt lịch sử thì các câu hỏi vẫn còn đủ
  assert.equal(rewinds({ turns: T })[0].files, 1); assert.deepEqual(ids({ turns: T, origin: { from: 'terminal' } }).at(-1), ['1', null], 'card từ terminal còn đủ lượt');
  for (const x of [{ parent: 'd1' }, { meta: 'Nhánh từ: x' }, { ref: 'X-1' }, { origin: { from: 'terminal' }, trimmed: true }]) assert.deepEqual(ids({ turns: T, ...x }), [['3', '2'], ['2', '1']], JSON.stringify(x));
  assert.deepEqual([ids({ turns: [] }), ids({ turns: [{ id: '1', text: '', atts: [] }] }), ids({ turns: T.slice(0, 1), parent: 'd1' })], [[], [], []]); }
for (const [t, want] of [['/clear', ['clear', '']], ['/clear  câu mới\ndòng hai', ['clear', 'câu mới\ndòng hai']], ['/new x', ['clear', 'x']], ['/reset', ['clear', '']], ['/Clear', ['clear', '']], ['/rewind 2', ['rewind', '2']],
  ['/clearly', null], ['/newfile x', null], ['nói về /clear', null], ['/compact', null], ['', null], [undefined, null]]) assert.deepEqual(ownCommand(t), want, t);
// skill mang đúng tên `new` hay `reset` thì lệnh ấy là của nó; `/clear`, `/rewind` thì luôn của bàn
{ const has = n => n === 'new'; assert.deepEqual([ownCommand('/new x', has), ownCommand('/reset x', has), ownCommand('/clear', () => true), ownCommand('/rewind', () => true)], [null, ['clear', 'x'], ['clear', ''], ['rewind', '']]); }
// câu trả về ô gõ: `/compact` xuống cuối, không thì gửi lại cả khối là một lệnh nén và câu hỏi thật thành lời dặn
assert.equal(rejoin(['/compact giữ mã', 'sửa lỗi', '', undefined, 'đang gõ']), 'sửa lỗi\nđang gõ\n/compact giữ mã');
assert.equal(rejoin(['/compact giữ mã', '']), '/compact giữ mã');
assert.equal(rejoin(['b', 'a']), 'b\na', 'câu thường giữ thứ tự');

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
  begin(c, { id: 'y', text: 'y', atts: [{ name: 'chỉ tên' }] }); assert.equal(last(c).atts, B); // the daemon says their names only: what this card has is better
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
{ // tin của backend kết thúc lượt: trạng thái lượt, chữ còn lại, trạng thái card
  const T = (o = {}) => ({ state: 'running', stream: '', body: null, error: null, ...o });
  for (const [name, turn, patch, want] of [
    ['trả lời xong', T({ stream: 'thô' }), { status: 'done', body: 'đủ' }, ['done', 'đủ', 'done']],
    ['câu trả lời rỗng vẫn là trả lời', T(), { status: 'done', body: '' }, ['done', '', 'done']],
    ['Dừng khi chưa có chữ nào', T(), { status: 'done' }, ['stopped', null, 'stopped']],
    ['Dừng giữa chừng: giữ chữ dở', T({ stream: 'dở' }), { status: 'done' }, ['stopped', 'dở', 'stopped']],
    ['trả lời xong, còn câu chờ: lượt chưa đóng', T({ stream: 'thô' }), { body: 'đủ' }, ['running', 'đủ', 'working']],
    ['rồi Dừng trước khi câu kế tới: đã trả lời thì là xong', T({ body: 'đủ' }), { status: 'done' }, ['done', 'đủ', 'done']],
    ['đã có câu trả lời nhưng lại chạy chữ mới rồi Dừng', T({ body: 'cũ', stream: 'mới' }), { status: 'done' }, ['stopped', 'mới', 'stopped']],
    ['lỗi', T({ stream: 'dở' }), { status: 'error', error: 'Hỏng' }, ['error', 'dở', 'error']],
    ['lỗi sau khi đã trả lời', T({ body: 'đủ' }), { status: 'error', error: 'Hỏng' }, ['error', 'đủ', 'error']],
    ['báo xong lần nữa sau khi dừng: vẫn là dừng', T({ state: 'stopped', body: 'dở' }), { status: 'done' }, ['stopped', 'dở', 'stopped']],
    ['báo xong lần nữa sau khi xong', T({ state: 'done', body: 'đủ' }), { status: 'done' }, ['done', 'đủ', 'done']],
    ['chờ bạn: lượt vẫn chạy', T(), { status: 'wait' }, ['running', null, 'wait']],
    ['tin không có trạng thái', T({ stream: 'dở' }), { busy: 'x' }, ['running', null, 'working']],
  ]) {
    const c = { status: patch.status ?? 'working', turns: [turn] }; settle(c, patch);
    assert.deepEqual([turn.state, turn.body, c.status], want, name);
  }
  const c = { status: 'done', turns: [] }; settle(c, { status: 'done' }); assert.equal(c.status, 'done', 'chưa có lượt nào');
}
{ // câu về ô gõ: câu bạn gõ thì có, câu do nút Tiếp tục viết thì không; cả hai đều rời hàng chờ
  const you = { id: 'a', text: 'gõ' }, two = { id: 'c', text: 'gõ hai' }, btn = { id: 'b', text: 'Tiếp tục', auto: true };
  for (const [name, queue, id, back, left] of [
    ['mọi câu đều do bạn gõ', [you, two], undefined, ['a', 'c'], []],
    ['chỉ có câu của nút', [btn], undefined, [], []],
    ['lẫn lộn', [btn, you], undefined, ['a'], []],
    ['câu của nút bị từ chối', [btn, you], 'b', [], ['a']],
    ['câu bạn gõ bị từ chối', [btn, you], 'a', ['a'], ['b']],
    ['id không có trong hàng', [you], 'x', [], ['a']],
    ['hàng trống', [], undefined, [], []],
  ]) {
    const c = { queue: [] }; queue.forEach(q => enqueue(c, q));
    assert.deepEqual([unqueue(c, id).map(q => q.id), c.queue.map(q => q.id)], [back, left], name);
  }
  const c = { status: 'stopped', turns: [{ state: 'stopped' }], queue: [] };
  enqueue(c, btn); assert.equal(resumable(c), false); unqueue(c, 'b'); assert.equal(resumable(c), true, 'bị trả về: nút hiện lại');
}
{ // nút Tiếp tục: chỉ khi lượt cuối bị dừng, card đứng yên, chưa có câu mới, phiên còn
  const R = { status: 'stopped', turns: [{ state: 'stopped' }], queue: [] }, t = (...s) => s.map(state => ({ state }));
  for (const [name, patch, want] of [
    ['vừa bấm Dừng', {}, true],
    ['lượt trước xong, lượt cuối dừng', { turns: t('done', 'stopped') }, true],
    ['card chưa từng có hàng chờ', { queue: undefined }, true],
    ['đã gửi một câu, Claude chưa đọc (bấm lần hai, gõ câu khác)', { queue: [{ id: 'x' }] }, false],
    ['đang chạy lại, trạng thái chưa kịp đổi', { turns: t('stopped', 'running') }, false],
    ['đang làm', { status: 'working' }, false],
    ['đang chờ quyết định', { status: 'wait' }, false],
    ['xong', { status: 'done', turns: t('stopped', 'done') }, false],
    ['lỗi: đã có Thử lại', { status: 'error', turns: t('error') }, false],
    ['phiên đã mất', { retry: false }, false],
    ['dừng lúc nén ngữ cảnh: không có việc nào dở', { turns: [{ state: 'stopped', text: '/compact giữ mã' }] }, false],
    ['chưa có lượt nào (xem thử hiệu ứng)', { turns: [] }, false],
    ['card không có lượt (ghi chú, tài liệu)', { turns: undefined }, false],
  ]) assert.equal(resumable({ ...R, ...patch }), want, name);
}
{ // đổi chip: backend không giữ được (mất kết nối, tab khác đang dùng) thì chip về mức backend đang giữ
  const make = f => ({ cfg: { model: 'opus', mode: 'bypass', effort: 'low', folder: '/x' }, ...f }), no = () => Promise.reject(new Error('mất kết nối')), yes = async () => {};
  const go = []; const wait = cfg => new Promise((ok, bad) => go.push({ cfg, ok, bad }));
  let c = make(), p = repick(c, { mode: 'ask' }, no); assert.equal(c.cfg.mode, 'ask', 'hiện ngay lúc bấm'); await assert.rejects(p, /mất/);
  assert.deepEqual(c, make(), 'bị từ chối: về mức cũ, không để lại gì trên card');
  await repick(c, { mode: 'ask', model: 'haiku' }, yes); assert.deepEqual([c.cfg.mode, c.cfg.model, c.kept], ['ask', 'haiku', undefined]);
  c = make({ lowered: true }); c.cfg.mode = 'ask'; p = repick(c, { mode: 'edits' }, no); assert.equal(c.lowered, undefined); await assert.rejects(p); assert.deepEqual([c.cfg.mode, c.lowered], ['ask', true], 'lời báo hạ quyền trở lại cùng chip');
  // đổi liên tiếp: lần đầu được, lần hai bị từ chối → về lần đầu. Lần đầu bị từ chối, lần hai được → giữ lần hai. Cả hai bị từ chối → về gốc
  for (const [a, b, want] of [['ok', 'bad', 'edits'], ['bad', 'ok', 'plan'], ['bad', 'bad', 'bypass'], ['ok', 'ok', 'plan']]) {
    c = make(); go.length = 0; const all = [repick(c, { mode: 'edits' }, wait), repick(c, { mode: 'plan' }, wait)];
    assert.deepEqual(go.map(g => g.cfg.mode), ['edits', 'plan'], 'mỗi tin mang mức của lần bấm đó');
    go[0][a](); await all[0].catch(() => {}); assert.equal(c.cfg.mode, 'plan', 'còn lần sau đang đi: chip chưa động'); go[1][b](); await all[1].catch(() => {});
    assert.deepEqual([c.cfg.mode, 'kept' in c], [want, false], a + ' rồi ' + b);
  }
  c = make(); p = repick(c, { mode: 'ask' }, wait.bind(null)); c.cfg.mode = 'edits'; go.at(-1).bad(new Error('x')); await assert.rejects(p); assert.equal(c.cfg.mode, 'edits', 'kế hoạch vừa duyệt đổi chế độ trong lúc chờ: không đè');
}
finish(card(), 'done'); // chưa có lượt nào: không làm gì
console.log('turns: ok');
