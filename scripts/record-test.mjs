#!/usr/bin/env node
// Checks the data of a card (src/record.js), one case per row of the tables in docs/plans/2026-12-24-lat-3-luu-tru.md: node scripts/record-test.mjs
import assert from 'node:assert/strict';
import { apply, pack, readCard, readCards, revive, trim, sizeOf, forPage, readView, isId, hold, worth, readPart, mergeView, diffView, rebase, MAX_VIEW } from '../src/record.js';
import { last, enqueue, resumable } from '../src/turns.js';

const card = (f = {}) => ({ id: 'd1', type: 'work', status: 'working', turns: [], queue: [], ...f });
const asked = (f, id = 'a') => { const c = card(f); apply(c, { t: 'turn', id, text: 'câu ' + id }); return c; };
const json = v => JSON.parse(JSON.stringify(v));
const again = c => readCard(json(pack(c)));
const upd = (c, patch) => apply(c, { t: 'update', patch });

/* ---------- apply ---------- */
{ // `turn` mới: thêm lượt đang chạy; lượt trước còn chạy thành xong
  const c = asked(); apply(c, { t: 'stream', text: 'nửa' }); apply(c, { t: 'turn', id: 'b', text: 'hai' });
  assert.deepEqual(c.turns.map(t => [t.id, t.state, t.body]), [['a', 'done', 'nửa'], ['b', 'running', null]]);
}
{ // `turn` cùng id lượt cuối (Thử lại): lượt trắng
  const c = asked(); apply(c, { t: 'log', line: '› Read x' }); upd(c, { status: 'error', error: 'hỏng' });
  assert.deepEqual([c.status, last(c).state, c.error, last(c).error], ['error', 'error', 'hỏng', 'hỏng']); // `update {status:'error'}`
  upd(c, { status: 'working' }); apply(c, { t: 'turn', id: 'a', text: 'câu a' });
  assert.deepEqual([c.turns.length, last(c).state, last(c).logs, last(c).error], [1, 'running', [], null]);
}
{ // card tách từ terminal: dấu ấy ở lại qua mọi lần lưu; giá trị lạ thì bỏ card như mọi trường sai kiểu
  assert.deepEqual(['terminal', 'terminal-open', 'terminal-busy'].map(from => again(asked({ origin: { from, turn: 'a' } })).origin.from), ['terminal', 'terminal-open', 'terminal-busy']);
  assert.equal(readCard({ ...json(pack(asked())), origin: { from: 'lạ', turn: 'a' } }), null); assert.equal(again(asked()).origin, undefined);
}
{ // `done` kèm body: xong, body thay chữ đang chạy; không body: đã dừng
  const c = asked(); apply(c, { t: 'stream', text: 'đang chạy' }); upd(c, { status: 'done', body: 'cả câu', summary: 's', busy: null });
  assert.deepEqual([c.status, last(c).state, last(c).body, last(c).stream, c.summary, 'body' in c], ['done', 'done', 'cả câu', '', 's', false]);
  const d = asked(); apply(d, { t: 'stream', text: 'dở' }); upd(d, { status: 'done' });
  assert.deepEqual([d.status, last(d).state, last(d).body], ['stopped', 'stopped', 'dở']);
}
{ // todos vào lượt cuối; changes nhớ lượt đã đổi file; chưa có lượt nào thì không hỏng
  const c = asked(), todos = [{ t: 'x', done: false }]; upd(c, { todos, changes: [{ path: 'a', status: 'added' }] });
  assert.deepEqual([last(c).todos, 'todos' in c, c.changed], [todos, false, last(c)]);
  const e = card(); for (const m of [{ t: 'update', patch: { todos, body: 'x' } }, { t: 'stream', text: 'x' }, { t: 'log', line: 'x' }, { t: 'list', id: 'l', title: '', items: [] }, { t: 'ask', kind: 'perm', data: {} }, { t: 'lạ' }]) apply(e, m);
  assert.deepEqual([e.turns, e.status], [[], 'wait']);
  apply(e, { t: 'usage', context: 12 }); assert.equal(e.context, 12);
}
{ // attach cùng id: khác nội dung thì thêm phiên bản, y hệt thì không; loại lạ thì bỏ
  const c = asked(), at = (content, f) => apply(c, { t: 'attach', id: 'x', kind: 'md', title: 'Tên', content, path: 'x.md', ...f });
  at('một'); at('hai', { title: '', path: null }); at('hai');
  assert.deepEqual(c.artifacts.map(a => [a.id, a.title, a.path, a.versions.map(v => v.content)]), [['x', 'Tên', 'x.md', ['một', 'hai']]]);
  assert.equal(at('z', { id: 'y', kind: 'exe' }), null); assert.equal(c.artifacts.length, 1);
}
{ // sản phẩm loại file: một phiên bản rỗng; cùng id thì chỉ cập nhật cỡ, lúc sửa; lưu rồi đọc lại y như cũ
  const c = asked(), at = f => apply(c, { t: 'attach', id: 'a/x.png', kind: 'image', title: 'x.png', content: 'bỏ', path: 'a/x.png', size: 10, at: 5, ...f });
  at(); at({ size: 20, at: 9 }); for (const kind of ['pdf', 'video', 'audio']) at({ id: kind, kind });
  const [a] = c.artifacts; assert.deepEqual([a.kind, a.path, a.size, a.at, a.versions.map(v => v.content)], ['image', 'a/x.png', 20, 9, ['']]); assert.equal(c.artifacts.length, 4);
  upd(c, { changes: [{ path: 'a/x.png', status: 'added', lines: [], hidden: 'nhiphan', kind: 'image', size: 20, at: 9 }, { path: 'b.zip', status: 'added', lines: [], hidden: 'nhiphan', kind: 'other', size: 1, at: 1 }] });
  const r = readCard(json(pack(c))); assert.deepEqual([r.artifacts, r.changes], [json(c.artifacts), c.changes]);
  at({ kind: 'md', content: '# A' }); assert.deepEqual([a.versions.map(v => v.content), 'size' in a, 'at' in a], [['# A'], false, false], 'thành tài liệu: không còn là file');
}
{ // xin duyệt kế hoạch: sự kiện hỏi và sản phẩm; trả lời kèm lời ghi: sự kiện quyết định; hủy thì không ghi gì
  const c = asked(); apply(c, { t: 'log', line: '› Read x' }); apply(c, { t: 'ask', kind: 'plan', data: { plan: 'P' } });
  assert.deepEqual([c.status, last(c).events, c.artifacts[0].id, c.artifacts[0].versions[0].content], ['wait', [{ k: 'ask', kind: 'plan', plan: 'P', at: 1 }], 'plan', 'P']);
  apply(c, { t: 'decide' }); assert.deepEqual([c.status, last(c).events.length], ['wait', 1]);
  apply(c, { t: 'decide', note: 'Bạn đã duyệt', turn: last(c) });
  assert.deepEqual([c.status, last(c).events[1]], ['working', { k: 'decide', t: 'Bạn đã duyệt', at: 1 }]);
  apply(c, { t: 'ask', kind: 'choice', data: { question: 'q', at: '1/2', sel: new Set() } });
  assert.deepEqual(last(c).events[2], { k: 'ask', kind: 'choice', question: 'q', at: 1 }, 'lựa chọn đang mở không vào lịch sử');
}
{ // nén ngữ cảnh: một sự kiện của lượt cuối, còn nguyên sau khi lưu; chưa có lượt nào thì không hỏng
  const c = asked(); apply(c, { t: 'log', line: '› Read x' }); apply(c, { t: 'compact', state: 'done', auto: true }); apply(c, { t: 'compact', state: 'none', auto: false });
  assert.deepEqual(last(again(c)).events, [{ k: 'compact', state: 'done', auto: true, at: 1 }, { k: 'compact', state: 'none', auto: false, at: 1 }]);
  apply(card(), { t: 'compact', state: 'done', auto: true });
  // DeskPocket stepped in: a line of the turn, never a turn of its own
  const w = asked(), n = w.turns.length; apply(w, { t: 'watch', code: 'watch-cut', tool: 'Bash', min: 15 }); apply(w, { t: 'watch', code: 'watch-cut', tool: null, min: 15 }); apply(w, { t: 'watch', code: 'watch-check', min: 30 });
  assert.deepEqual([last(again(w)).events, w.turns.length], [[{ k: 'watch', code: 'watch-cut', tool: 'Bash', min: 15, at: 0 }, { k: 'watch', code: 'watch-cut', min: 15, at: 0 }, { k: 'watch', code: 'watch-check', min: 30, at: 0 }], n]);
}
{ // lời ghi quyết định vào đúng lượt lúc hỏi, kể cả khi lượt đó đã bị thay (Thử lại cùng id) hay lúc hỏi chưa có lượt nào
  const c = asked(), was = last(c); apply(c, { t: 'ask', kind: 'perm', data: {} }); apply(c, { t: 'turn', id: 'a', text: 'lại' });
  apply(c, { t: 'decide', note: 'x', turn: was }); assert.deepEqual([was.events.length, last(c).events, c.status], [2, [], 'working']);
  const d = asked(); apply(d, { t: 'decide', note: 'x', turn: null }); assert.deepEqual([last(d).events, d.status], [[], 'working']);
}
{ // attach không có id: luôn là sản phẩm mới, kể cả khi id được đặt trùng với cái đã có
  const c = asked(); apply(c, { t: 'attach', id: 'a1', kind: 'md', title: 'X', content: '1' });
  assert.equal(apply(c, { t: 'attach', as: 'a1', kind: 'md', title: 'Y', content: '2' }).title, 'Y');
  assert.deepEqual(c.artifacts.map(a => [a.id, a.title, a.versions.length]), [['a1', 'X', 1], ['a1', 'Y', 1]]);
}
{ // câu chưa đọc quay về
  const c = asked(); enqueue(c, { id: 'q', text: 'chờ' });
  assert.deepEqual([apply(c, { t: 'unsent' }).map(q => q.text), c.queue], [['chờ'], []]);
}

/* ---------- pack, readCard ---------- */
{ // đi rồi về: đủ dữ liệu, không mang theo thứ của trang; Map thành mảng cặp và ngược lại
  const c = asked({ parent: 'd0', title: 'T', busy: 'đang nghĩ…', el: { dom: 1 }, decide: {}, mood: {}, cfg: { model: 'opus', mode: 'ask', effort: 'low', folder: null }, from: { card: 'd0', turn: 'z' } });
  Object.assign(last(c), { ans: {}, atts: [{ name: 'a.png', kind: 'image', thumb: 'data:x', file: {}, id: 'f1' }], sid: 's', lastUuid: 'u', tasks: new Map([['1', { t: 'x', done: false, now: true }]]) });
  apply(c, { t: 'list', id: 'l', title: 'L', items: [{ title: 'm', detail: 'n', ref: 'R' }] }); last(c).lists[0].sel.add(0); last(c).lists[0].items[0].card = 'd5';
  apply(c, { t: 'attach', id: 'x', kind: 'md', title: 'X', content: 'nội dung' }); upd(c, { changes: [{ path: 'a', status: 'added' }] });
  enqueue(c, { id: 'q', text: 'chờ', atts: [{ name: 'b', kind: 'text', thumb: 'data:y' }] }); apply(c, { t: 'stream', text: 'đang chạy dở' });
  const j = json(pack(c)), text = JSON.stringify(j), r = readCard(j);
  for (const k of ['data:', 'busy', 'decide', 'mood', '"el"', '"ans"', '"sel"', '"stream"', 'f1']) assert.ok(!text.includes(k), 'không lưu ' + k);
  assert.deepEqual(j.turns[0].tasks, [['1', { t: 'x', done: false, now: true }]]);
  assert.deepEqual([r.turns[0].tasks, r.turns[0].body, r.turns[0].stream, r.turns[0].atts, r.turns[0].sid], [last(c).tasks, null, 'đang chạy dở', [{ name: 'a.png', kind: 'image' }], 's']);
  assert.deepEqual(r.turns[0].lists, [{ id: 'l', title: 'L', sel: new Set(), items: [{ title: 'm', detail: 'n', ref: 'R', card: 'd5', asked: false }] }]);
  assert.equal(r.changed, r.turns[0], 'trỏ lại đúng lượt'); assert.deepEqual([r.parent, r.cfg, r.from], ['d0', c.cfg, c.from]);
  assert.deepEqual(json(pack(r)), j, 'ghi lại lần nữa vẫn y như cũ');
}
{ // card ở bản riêng: đi rồi về còn nguyên; sai hình dạng thì không đọc
  const apart = { from: '/r', branch: 'deskpocket/x', dirty: 2 }, j = json(pack(asked({ apart })));
  assert.deepEqual([readCard(j).apart, forPage(j).apart], [apart, apart]);
  for (const bad of ['x', [], { from: '/r' }, { from: '/r', branch: 1 }, { ...apart, dirty: '<b>' }]) assert.equal(readCard({ ...j, apart: bad }), null);
}
{ // phần chưa đưa về của bản riêng: đi rồi về còn nguyên, trừ việc đang đưa (không gì tự chạy tiếp sau khi mở lại); sai hình dạng thì không đọc
  const no = { code: 'apart-clash', files: ['a.js'], more: 0 }, bring = { left: 2, no, nested: { files: ['kho/'], more: 0 }, auto: { files: ['.mcp.json'], more: 1 }, old: { n: 2, at: '/nha/.cu-x/1' } }, read = b => readCard(json(pack(asked({ bring: b }))));
  assert.deepEqual([read(bring).bring, read({ left: 2, going: 'now' }).bring, read({ left: 0, done: 3 }).bring], [bring, { left: 2 }, { left: 0, done: 3 }]);
  const j = json(pack(asked({ bring })));
  for (const bad of ['x', [], { left: '<b>' }, { left: 1, done: '1' }, { no: { ...no, code: 1 } }, { no: { ...no, files: [1] } }, { nested: ['a'] }, { auto: ['a'] }, { old: { n: 1 } }, { old: { n: '1', at: 'x' } }]) assert.equal(readCard({ ...j, bring: bad }), null);
}
{ // thiếu `turns` hoặc sai kiểu: bỏ riêng card đó; cha không có thì thành card đầu
  const ok = json(pack(asked())), t = ok.turns[0], bad = [null, 1, [], {}, { ...ok, turns: undefined }, { ...ok, turns: {} }, { ...ok, id: 3 }, { ...ok, title: {} }, { ...ok, turns: [null] }, { ...ok, turns: [{ ...t, text: 1 }] },
    { ...ok, turns: [{ ...t, state: 'lạ' }] }, { ...ok, turns: [{ ...t, logs: [1] }] }, { ...ok, turns: [{ ...t, tasks: [['1']] }] }, { ...ok, artifacts: [{ id: 'x', kind: 'md', title: '', versions: [] }] }, { ...ok, artifacts: [{ id: 'x', kind: 'exe', title: '', versions: [{ content: '' }] }] },
    { ...ok, changes: [{}] }, { ...ok, queue: 'x' }, { ...ok, from: {} },
    // thứ vẽ thẳng lên trang: id, trạng thái file, số dòng, dấu của dòng diff, sự kiện, nút gợi ý
    { ...ok, id: 'd1" onclick="x' }, { ...ok, id: 'D1' }, { ...ok, id: 'c1' }, ...[{ status: '<b>' }, { add: '<b>' }, { del: 'x' }, { lines: [{ k: '<b>', t: '' }] }, { kind: '<b>' }, { kind: 'md' }, { size: '<b>' }, { at: '1' }].map(f => ({ ...ok, changes: [{ path: 'a', status: 'added', ...f }] })),
    ...[{ k: 'ask', kind: 'constructor', at: 0 }, { k: 'ask', kind: 'choice', question: 'q', at: 0 }, { k: 'ask', kind: 'plan', at: 0 }, { k: 'decide', at: 0 }, { k: 'lạ', at: 0 }, { k: 'compact', at: 0 }, { k: 'watch', at: 0 }, { k: 'watch', code: 'lạ', min: 1, at: 0 }, { k: 'watch', code: 'watch-cut', tool: {}, min: 1, at: 0 }, { k: 'compact', state: 'constructor', at: 0 }, { k: 'ask', kind: 'perm', command: 'x', change: { new: { text: '', more: '<b>' } }, at: 0 }].map(e => ({ ...ok, turns: [{ ...t, events: [e] }] })),
    { ...ok, artifacts: [{ id: 'x', kind: 'image', title: '', size: '<b>', versions: [{ content: '' }] }] }, { ...ok, next: { actions: 'x' } }, { ...ok, assignee: 'x' }, { ...ok, artifacts: [{ id: 'x', kind: 'md', title: '', versions: [{ content: {} }] }] }];
  for (const id of ['d12', 'claude-a-d1']) assert.equal(readCard({ ...ok, id }).id, id);
  for (const b of bad) assert.equal(readCard(b), null, JSON.stringify(b));
  const l = readCards([...bad, ok, { ...ok, id: 'd2', parent: 'd1' }, { ...ok, id: 'd3', parent: 'd9' }, { ...ok, id: 'd4', parent: 'd4' }, ok]);
  assert.deepEqual(l.map(c => [c.id, c.parent]), [['d1', undefined], ['d2', 'd1'], ['d3', undefined], ['d4', undefined]]);
  assert.deepEqual(readCards({}), []);
}

/* ---------- revive ---------- */
{
  const run = asked(); apply(run, { t: 'stream', text: 'dở' });
  const r = revive(again(run)); assert.deepEqual([r.status, last(r).state, last(r).body, r.halted, resumable(r)], ['stopped', 'stopped', 'dở', true, true]);
  const tool = args => { const c = asked(); apply(c, { t: 'ask', kind: 'perm', data: { tool: 'mcp__a__b', command: 'a · b', forCard: true, mcp: { server: 'a', tool: 'b', args } } }); return JSON.parse(JSON.stringify(c)); };
  assert.ok(readCard(tool([{ k: 'x', v: { text: '1', more: 0 } }])), 'card đang chờ xin quyền MCP vẫn đọc lại được');
  assert.equal(readCard(tool([{ k: 'x', v: '<b>' }])), null, 'tham số sai dạng: không nhận');
  const wait = asked(); apply(wait, { t: 'ask', kind: 'perm', data: { tool: 'Bash', command: 'ls' } });
  const w = revive(again(wait)); assert.deepEqual([w.status, w.halted, w.decide], ['stopped', true, undefined]);
  const stop = asked(); upd(stop, { status: 'done' }); const s = revive(again(stop)); assert.deepEqual([s.status, s.halted], ['stopped', undefined], 'bạn tự bấm Dừng: không có cờ');
  const done = asked(); upd(done, { status: 'done', body: 'x' }); assert.deepEqual([revive(again(done)).status, again(done).halted], ['done', undefined]);
  assert.equal(revive(again(card({ status: 'todo' }))).status, 'todo');
  const err = asked(); upd(err, { status: 'error', error: 'e' }); assert.equal(revive(again(err)).retry, undefined);
  const e2 = revive(again(err)); assert.deepEqual([e2.status, last(e2).state, e2.error, e2.halted], ['error', 'error', 'e', undefined]);
  last(err).atts = [{ name: 'a', kind: 'pdf' }]; assert.equal(revive(again(err)).retry, false, 'file đã mất: không Thử lại được');
}
{ // câu Claude chưa đọc về nháp, trừ câu do nút viết; câu đã được trả lời thì card là Xong; bấm Bắt đầu mà chưa kịp chạy thì vẫn là Todo
  const c = asked({ draft: 'đang gõ' }); upd(c, { busy: 'đang nghĩ…', body: 'trả lời rồi' }); enqueue(c, { id: 'q', text: 'chờ' }); enqueue(c, { id: 'z', text: 'nút', auto: true });
  const r = revive(again(c)); assert.deepEqual([r.status, last(r).state, r.halted, r.draft, r.queue], ['done', 'done', undefined, 'chờ\nđang gõ', []]);
  const t = revive(again(card({ lowered: true }))); assert.deepEqual([t.status, t.halted, t.lowered], ['todo', undefined, true]);
}

{ // nối lại cùng daemon (chưa qua pack) hay khởi động lại: Claude đã trả lời thì đều là Xong
  const c = asked(); upd(c, { body: 'trả lời rồi' }); enqueue(c, { id: 'q', text: 'chờ' }); const r = revive(c);
  assert.deepEqual([r.status, last(r).state, r.halted, r.draft], ['done', 'done', undefined, 'chờ']);
}
for (const id of ['d1', 'claude-b-d12', 'd' + '9'.repeat(15)]) assert.ok(isId(id), id);
for (const id of ['d', 'e1', 'd1"', 'd1 ', 'D1', 'x d1', 'd' + '9'.repeat(16), 1, null]) assert.ok(!isId(id), String(id));

/* ---------- forPage: trang không nhận thứ chỉ daemon cần ---------- */
{
  const c = asked({ from: { card: 'd0', turn: 'z' }, cfg: { model: 'opus', mode: 'ask', effort: 'low', folder: '/x' } });
  Object.assign(last(c), { sid: 's', lastUuid: 'u', cut: true, lost: true, tasks: new Map([['1', { t: 'x', done: false }]]) });
  const p = json(forPage(pack(c)));
  assert.deepEqual([p.from, p.cfg, ...['sid', 'lastUuid', 'cut', 'lost', 'tasks'].map(k => p.turns[0][k])], [undefined, c.cfg, undefined, undefined, undefined, undefined, undefined]);
  assert.ok(readCard(p));
}

/* ---------- bố cục từng phần: bảng "Bố cục, hai trang" của docs/plans/2026-12-29-dien-thoai.md ---------- */
{
  const g = (name, cards = ['d1']) => ({ id: 'g', name, cards }), base = { cam: { x: 0, y: 0, k: 1 }, cards: { d1: { x: 1, y: 1 }, d2: { x: 2, y: 2 } }, notes: [{ x: 0, y: 0, text: 'n' }], groups: [g('Cũ')] };
  // `a`, `b`: trang đổi gì so với `base`; hai trang gửi lần lượt, mỗi trang chỉ phần của mình → bố cục ở daemon
  const part = f => { const v = structuredClone(base); f(v); return [v, diffView(base, v)]; };
  const both = (a, b) => [a, b].reduce((v, f) => mergeView(v, part(f)[1]), base);
  // trang `b` chưa gửi mà phần của `a` tới: bàn của `b` sau đó
  const seen = (a, b) => rebase(base, part(b)[0], mergeView(base, part(a)[1]));
  const move = (id, x) => v => { v.cards[id].x = x; };
  for (const [why, a, b, want] of [
    ['hai card khác nhau', move('d1', 9), move('d2', 8), v => [v.cards.d1.x, v.cards.d2.x, 9, 8]],
    ['dời card, đổi tên khung', move('d1', 9), v => { v.groups[0].name = 'Mới'; }, v => [v.cards.d1.x, v.groups[0].name, 9, 'Mới']],
    ['cùng một card: người sau', move('d1', 9), move('d1', 8), v => [v.cards.d1.x, 8]],
    ['cùng sửa ghi chú: bản sau', v => { v.notes[0].text = 'A'; }, v => { v.notes.push({ x: 1, y: 1, text: 'B' }); }, v => [v.notes.map(n => n.text), ['n', 'B']]],
    ['bỏ khung cuối', v => { delete v.groups; }, move('d1', 9), v => [v.groups, v.cards.d1.x, [], 9]],
  ]) for (const v of [both(a, b), seen(a, b)]) { const l = want(v), n = l.length / 2; assert.deepEqual(l.slice(0, n), l.slice(n), why); }
  // chỉ gửi phần đổi; không đổi gì thì không gửi; trường undefined như không có; thứ tự khóa không tính
  assert.deepEqual(part(move('d1', 9))[1], { cards: { d1: { x: 9, y: 1 } } }); assert.equal(diffView(base, structuredClone(base)), null);
  assert.equal(diffView({ cards: { d1: { x: 1, y: 2 } }, notes: [] }, { cards: { d1: { y: 2, x: 1, draft: undefined } }, notes: [], groups: [] }), null);
  assert.deepEqual(diffView(base, { ...base, cam: { x: 5, y: 0, k: 1 } }), { cam: { x: 5, y: 0, k: 1 } }); assert.deepEqual(diffView({ cards: {}, notes: [] }, { cards: { d1: { pins: { a: null } } }, notes: [] }), { cards: { d1: { pins: { a: null } } } });
  // gửi thiếu `groups`, `notes`: giữ nguyên
  assert.deepEqual(mergeView(base, { cards: { d1: { x: 9 } } }), { ...base, cards: { d1: { x: 9 }, d2: { x: 2, y: 2 } } });
  // cùng một card: một bên dời, một bên gõ nháp, cả hai đều giữ; camera là của trang này; card trang kia đã đóng thì thôi
  assert.deepEqual(seen(move('d1', 9), v => { v.cards.d1.draft = 'chữ'; }).cards.d1, { x: 9, y: 1, draft: 'chữ' });
  assert.deepEqual(rebase(base, { ...base, cam: { x: 7, y: 7, k: 2 }, cards: { d1: base.cards.d1, d3: { x: 3 } } }, base), { ...base, cam: { x: 7, y: 7, k: 2 } });
  // readPart: từng phần, một phần sai thì bỏ cả tin
  for (const v of [{}, { cam: base.cam }, { cards: {} }, { notes: [] }, { groups: [] }, base]) assert.deepEqual(readPart(json(v)), v);
  assert.deepEqual(readPart({ t: 'view', acct: 'claude', by: 'x', notes: [], lạ: 1 }), { notes: [] }, 'khóa lạ bị bỏ'); assert.deepEqual(readPart({ cards: null, notes: undefined }), {});
  for (const v of [null, 'x', [], 5, { cards: 'x' }, { cards: [] }, { cards: { d1: { x: '1' } } }, { cards: { d1: null } }, { notes: {} }, { notes: [{ x: 1, y: 1 }] }, { groups: 'x' }, { groups: [g(5)] }, { cam: { x: 1 } }, { cards: { d1: { x: 1 } }, notes: 'x' }]) assert.equal(readPart(v), null, JSON.stringify(v));
}

/* ---------- cfg: chế độ mới là bạn vừa chọn nên dòng "về Hỏi từng lần" mất; đổi thứ khác thì dòng đó còn ---------- */
{
  const c = { lowered: true, cfg: { model: 'opus', effort: 'low', mode: 'ask', folder: '/x' } };
  apply(c, { t: 'cfg', cfg: { model: 'haiku', mode: 'ask' } }); assert.deepEqual([c.lowered, c.cfg], [true, { model: 'haiku', effort: 'low', mode: 'ask', folder: '/x' }]);
  apply(c, { t: 'cfg', cfg: { mode: 'edits' } }); assert.deepEqual([c.lowered, c.cfg.mode], [undefined, 'edits']);
}

/* ---------- readView, hold ---------- */
{
  const v = { cam: { x: 1, y: -2, k: .5 }, cards: { d1: { x: 1, y: 2, w: 300, h: 200, moved: true, slot: 3, fresh: true, draft: 'nháp', pins: { plan: { x: 5, y: 6 }, changes: null } }, d2: {} }, notes: [{ x: 0, y: 0, text: 'n' }] };
  assert.deepEqual(readView(json(v)), v); assert.deepEqual(readView({ cards: {}, notes: [] }), { cards: {}, notes: [] }, 'chưa có camera');
  assert.deepEqual(readView({ ...v, lạ: 1, cam: { ...v.cam, z: 1 }, cards: { d1: { x: 1, el: '<b>' } } }), { cam: v.cam, cards: { d1: { x: 1 } }, notes: v.notes }, 'trường lạ bị bỏ');
  for (const bad of [null, 'x', [], {}, { cards: {} }, { notes: [] }, { cards: [], notes: [] }, { ...v, cam: { x: 1, y: 2 } }, { ...v, cam: { x: 0, y: 0, k: 0 } }, { ...v, cam: { x: NaN, y: 0, k: 1 } }, { ...v, cam: 'x' },
    ...[{ x: 'a' }, { x: 1e9 }, { w: '1px' }, { slot: 1.5 }, { slot: -1 }, { fresh: 1 }, { draft: {} }, { pins: [] }, { pins: { a: 1 } }, { pins: { a: { x: '1' } } }, 1, null].map(p => ({ ...v, cards: { d1: p } })), { ...v, notes: [{ x: 0, y: 0 }] }, { ...v, notes: {} }])
    assert.equal(readView(bad), null, JSON.stringify(bad));
  // khung: bảng "`readView`: trường `groups`" của docs/plans/2026-12-29-tim-kiem-va-khung.md
  const g = { id: 'g1', name: 'Lỗi tuần này', cards: ['c1', 'c2'] }, ids = n => Array.from({ length: n }, (_, i) => 'c' + i), many = n => ids(n).map(id => ({ ...g, id }));
  assert.ok(!('groups' in readView(json(v))), '1. không có trường');
  for (const [groups, why] of [[[], '2. rỗng'], [[g], '3. giữ nguyên'], [[{ ...g, folded: true }], '4. đang gập'], [[{ ...g, name: '' }], '7. chưa có tên'], [[{ ...g, cards: [] }], '8. hết id'], [[g, { ...g, id: 'g2' }], '14. một card ở hai khung'],
    [[{ ...g, name: 'x'.repeat(60) }], 'tên đúng 60 ký tự'], [many(50), 'đúng 50 khung'], [[{ ...g, cards: ids(200) }], 'đúng 200 việc'], [[{ ...g, cards: ['x'.repeat(64)] }], 'id đúng 64 ký tự']])
    assert.deepEqual(readView(json({ ...v, groups })), { ...v, groups }, why);
  for (const [groups, why] of [[[{ ...g, folded: 'yes' }], '5. folded lạ'], [[{ ...g, name: 'x'.repeat(61) }], '6. tên 61 ký tự'], [[{ ...g, cards: ['c1', 2] }], '9. id không phải chuỗi'], [[{ ...g, cards: ['x'.repeat(65)] }], '9. id dài hơn 64'],
    [{}, '10. không phải mảng'], ['x', '10. không phải mảng'], [many(51), '11. 51 khung'], [[{ ...g, cards: ids(201) }], '12. 201 id'], [[g, g], '15. trùng id'], [[null], 'không phải khung'], [[{ name: '', cards: [] }], 'thiếu id']])
    assert.equal(readView(json({ ...v, groups })), null, why);
  assert.deepEqual(readView({ ...v, groups: [{ ...g, color: 'red' }] }), { ...v, groups: [g] }, '13. khóa lạ bị bỏ');
  const h = readView(json(v)); hold(h, 'd1', 'chờ'); hold(h, 'd9', 'mới'); assert.deepEqual([h.cards.d1.draft, h.cards.d9.draft], ['chờ\nnháp', 'mới']);
}

/* ---------- trim: đúng thứ tự, dừng khi vừa ---------- */
{
  const big = 'x'.repeat(1000), c = asked({ from: { card: 'p', turn: 'q' } }, 't0');
  for (let v = 0; v < 8; v++) apply(c, { t: 'attach', id: 'd', kind: 'md', title: 'D', content: v + big });
  for (let i = 1; i < 4; i++) {
    apply(c, { t: 'log', line: 'L' + big }); apply(c, { t: 'ask', kind: 'perm', data: { tool: 'Edit', command: 'a', change: { old: { text: big, more: 0 }, new: { text: big, more: 0 } } } });
    Object.assign(last(c), { sid: 's' + i, lastUuid: 'u' + i, tasks: new Map([['1', { t: 'việc', done: false }]]) }); upd(c, { todos: [{ t: 'việc', done: false }], status: 'done', body: 'B' + big });
    apply(c, { t: 'turn', id: 't' + i, text: 'câu ' + i });
  }
  upd(c, { status: 'done', body: 'cuối' + big, changes: [{ path: 'a', status: 'modified', lines: [{ k: '+', t: big }, { k: '-', t: big }, { k: '+', t: big }] }] });
  const p = json(pack(c)), full = sizeOf(p), was = JSON.stringify(p);
  const see = x => [x.artifacts[0].versions.length, x.turns.some(t => t.events.some(e => e.change?.new.text)), !!x.changes[0].lines, x.turns.slice(0, -1).some(t => t.logs.length), x.turns.filter(t => t.body).length, !!x.trimmed];
  assert.equal(trim(p, full), p, 'vừa thì để nguyên');
  const seen = []; for (let max = full; max > 0; max -= 200) { const x = trim(p, max), s = see(x).join(); if (seen.at(-1) !== s) seen.push(s); if (max > full / 2) assert.ok(sizeOf(x) <= max, 'vừa trần ' + max); }
  assert.deepEqual(seen, ['8,true,true,true,4,false', '5,true,true,true,4,false', '2,true,true,true,4,false', '1,true,true,true,4,false', '1,false,true,true,4,false', '1,false,false,true,4,false',
    '1,false,false,false,4,false', '1,false,false,false,3,true', '1,false,false,false,2,true', '1,false,false,false,1,true']);
  assert.equal(JSON.stringify(p), was, 'bản gốc không đổi');
  const x = trim(p, 1); assert.deepEqual([x.turns.map(t => t.text), x.turns.map(t => t.sid), x.turns.map(t => t.lastUuid), x.turns[0].tasks, x.turns[0].todos, x.changes[0].add, x.changes[0].del, x.artifacts[0].versions[0].content[0], x.from],
    [p.turns.map(t => t.text), p.turns.map(t => t.sid), ['u1', 'u2', 'u3', undefined], p.turns[0].tasks, p.turns[0].todos, 2, 1, '7', p.from], 'câu hỏi, session, danh sách việc luôn còn');
  assert.ok(readCard(json(x)), 'cắt xong vẫn đọc lại được');
}
/* ---------- Đã đóng: cái gì đáng cất, chỗ nối của nhánh ---------- */
{
  const c = { turns: [], queue: [] };
  assert.deepEqual([c, { ...c, queue: undefined }, { ...c, title: 'x' }, { ...c, draft: 'x' }, { ...c, queue: [{}] }, { ...c, turns: [{}] }].map(worth), [false, false, true, true, true, true]);
  const ok = { id: 'd1', type: 'work', status: 'done', turns: [] }, base = { sid: 's', lastUuid: 'u', tasks: [['1', { t: 'a', done: true }]] };
  const r = readCard({ ...ok, base }); assert.deepEqual(json(pack(r)).base, base); assert.ok(!('base' in forPage(json(pack(r)))), 'mã session không ra trang');
  for (const b of ['x', { sid: 1, lastUuid: 'u', tasks: [] }, { sid: 's', lastUuid: 'u' }]) assert.equal(readCard({ ...ok, base: b }), null);
}
{ // ảnh do công cụ trả về: vào lượt cuối; không hiện được thì chỉ đếm theo mã; bản nhỏ vào đúng ảnh, một lần; lưu và đọc lại còn nguyên
  const T = 'data:image/webp;base64,UklGRg==', c = asked(), shot = f => apply(c, { t: 'shot', tool: 'mcp__a__b', ...f });
  apply(card(), { t: 'shot', id: 'x', tool: 't' }); // chưa có lượt nào: không hỏng
  shot({ id: 's1' }); for (const code of ['shot-big', 'shot-bad', 'shot-big']) shot({ id: null, code });
  assert.deepEqual([shot({ id: 's1', thumb: T }), shot({ id: 's1', thumb: 'khác' }), shot({ id: 'lạ', thumb: T })], [true, false, false]);
  const want = [{ id: 's1', tool: 'mcp__a__b', thumb: T }, { tool: 'mcp__a__b', code: 'shot-big', n: 2 }, { tool: 'mcp__a__b', code: 'shot-bad', n: 1 }];
  assert.deepEqual([last(c).shots, last(again(c)).shots, forPage(json(pack(c))).turns[0].shots], [want, want, want]);
  const j = json(pack(c)); for (const s of [{ ...want[0], thumb: 'https://x.dev/a.png' }, { ...want[0], thumb: T + '"' }, { ...want[0], thumb: 'data:image/svg+xml;base64,UklG' }, { ...want[0], id: '../x' }, { ...want[1], code: 'lạ' }, 'x'])
    assert.equal(readCard({ ...j, turns: [{ ...j.turns[0], shots: [s] }] }), null, JSON.stringify(s));
  apply(c, { t: 'turn', id: 'b', text: 'hai' }); shot({ id: 's2' }); shot({ id: 's2', thumb: T });
  const p = json(pack(c)), x = trim(p, sizeOf(p) - 1); // quá cỡ: bản nhỏ của lượt cũ đi trước tiên, tên ảnh và lượt cuối còn nguyên
  assert.deepEqual([x.turns[0].shots, x.turns[1].shots, x.trimmed], [[{ id: 's1', tool: 'mcp__a__b' }, ...want.slice(1)], p.turns[1].shots, undefined]);
}
console.log('✓ record: apply, shot, pack, readCard, revive, forPage, readView, trim, worth, base');
