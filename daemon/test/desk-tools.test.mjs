import test from 'node:test';
import assert from 'node:assert/strict';
import { deskTools, documentTool, listTool, markTool, DESK_TOOLS } from '../desk-tools.js';
import { GUIDE } from '../guide.js';

test('document: đúng thì đưa ra bàn; cùng tên là cùng tài liệu', async () => {
  const got = [], run = documentTool(d => { got.push(d); });
  const r = await run({ title: '  Ghi chú  họp ', kind: 'md', content: '# A' });
  await run({ title: 'Ghi chú họp', kind: 'html', content: '<p>B' });
  assert.ok(!r.isError);
  assert.deepEqual(got.map(d => [d.id, d.title, d.kind, d.content]), [['doc:Ghi chú họp', 'Ghi chú họp', 'md', '# A'], ['doc:Ghi chú họp', 'Ghi chú họp', 'html', '<p>B']]);
});

test('document: quá dài, kind lạ, thiếu tên, sai kiểu: trả lỗi cho Claude, không đưa gì ra bàn', async () => {
  const got = [], run = documentTool(d => { got.push(d); });
  for (const a of [{ title: 'a', kind: 'md', content: 'x'.repeat(200001) }, { title: 'a', kind: 'svg', content: 'x' }, { title: ' ', kind: 'md', content: 'x' }, { title: 'x'.repeat(201), kind: 'md', content: 'x' }, { title: 'a', kind: 'md', content: 5 }, { title: 'a', kind: 'md', content: ' ' }, {}]) {
    const r = await run(a);
    assert.equal(r.isError, true, JSON.stringify(a).slice(0, 60));
    assert.ok(r.content[0].text.length > 5);
  }
  assert.deepEqual(got, []);
  assert.match((await run({ title: 'a', kind: 'md', content: 'x'.repeat(200001) })).content[0].text, /200[.,]?000/);
});

test('list: đúng thì đưa ra bàn nguyên văn; cùng tên là cùng danh sách; một dòng cho tên và mã', async () => {
  const got = [], run = listTool(d => { got.push(d); });
  const nasty = 'a <img src=x onerror=alert(1)>\n\u202Etxt.exe\n```\n';
  const r = await run({ title: ' Việc  tuần này ', items: [{ ref: 'DEV-1', title: ' Sửa\nlỗi  A ', detail: nasty }, { title: 'B', la: 1 }] });
  assert.ok(!r.isError);
  assert.deepEqual(got, [{ id: 'list:Việc tuần này', title: 'Việc tuần này', items: [{ title: 'Sửa lỗi A', detail: nasty, ref: 'DEV-1' }, { title: 'B', detail: '', ref: '' }] }]);
});

test('list: 101 dòng, dòng quá dài, thiếu tên, sai kiểu: trả lỗi, không cắt bớt, không đưa gì ra bàn', async () => {
  const got = [], run = listTool(d => { got.push(d); }), it = { title: 'a' }, many = n => Array.from({ length: n }, () => it);
  for (const a of [{ title: 'a', items: many(101) }, { title: 'a', items: [] }, { title: ' ', items: [it] }, { title: 'a', items: 'x' }, { title: 'a', items: [it, null] }, { title: 'a', items: [{ title: ' ' }] }, { title: 'a', items: [{ title: 'x'.repeat(201) }] },
    { title: 'a', items: [{ ...it, detail: 'x'.repeat(2001) }] }, { title: 'a', items: [{ ...it, detail: 5 }] }, { title: 'a', items: [{ ...it, ref: 'x'.repeat(41) }] }, {}]) {
    const r = await run(a);
    assert.equal(r.isError, true, JSON.stringify(a).slice(0, 60)); assert.ok(r.content[0].text.length > 5);
  }
  assert.deepEqual(got, []);
  assert.ok(!(await run({ title: 'a', items: many(100) })).isError);
});

test('mark: một dòng tối đa 120 ký tự, nguyên văn; trống, quá dài, sai kiểu, quá số mốc: báo lại cho Claude, không hiện gì', async () => {
  const got = [], run = markTool(t => { if (got.length >= 2) return false; got.push(t); return true; });
  for (const a of [{ text: ' ' }, { text: 'x'.repeat(121) }, { text: 5 }, {}, undefined]) assert.equal((await run(a)).isError, true, JSON.stringify(a)?.slice(0, 40));
  assert.deepEqual(got, []);
  assert.ok(!(await run({ text: ' Tìm ra\n nguyên nhân: <b>cookie</b> ' })).isError);
  assert.ok(!(await run({ text: 'x'.repeat(120) })).isError);
  assert.deepEqual(got, ['Tìm ra nguyên nhân: <b>cookie</b>', 'x'.repeat(120)]);
  const r = await run({ text: 'thừa' });
  const emoji = []; const say = markTool(t => { emoji.push(t); return true; }); // đếm ký tự như giao diện: một emoji là một
  assert.ok(!(await say({ text: '🙂'.repeat(120) })).isError); assert.equal((await say({ text: '🙂'.repeat(121) })).isError, true);
  assert.equal(emoji.length, 1);
  assert.equal(r.isError, true); assert.match(r.content[0].text, /20/);
});

test('bộ hướng dẫn: dưới 300 token, nhắc đủ mọi công cụ của bàn', () => {
  assert.ok(GUIDE.length / 3 < 300, `${GUIDE.length} ký tự`); // tiếng Anh khoảng 4 ký tự một token; chia 3 là ước lượng dư
  for (const t of DESK_TOOLS) assert.match(GUIDE, new RegExp(`^- ${t.slice(11)}: `, 'm'));
});

test('máy chủ công cụ: tên desk, chỉ những công cụ đã khai', () => {
  const s = deskTools({ document() {}, list() {}, mark: () => true });
  assert.deepEqual([s.type, s.name], ['sdk', 'desk']);
  assert.deepEqual(DESK_TOOLS, ['mcp__desk__document', 'mcp__desk__list', 'mcp__desk__mark']);
});
