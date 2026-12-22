import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTranslator, plain } from '../translate.js';
import { check, FROM_DAEMON, CARD_FIELDS } from '../../src/wire.js';

const load = n => readFileSync(new URL(`./fixtures/${n}.jsonl`, import.meta.url), 'utf8').split('\n').filter(Boolean)
  .map(l => JSON.parse(l));

function run(msgs, question) {
  const out = [];
  const tr = createTranslator({ card: 'c1', emit: m => out.push(m), question });
  const feed = typeof msgs === 'string' ? load(msgs) : msgs;
  for (const m of feed) tr.feed(m);
  for (const m of out) {
    assert.equal(check(FROM_DAEMON, m), null, JSON.stringify(m));
    assert.equal(m.card ?? 'c1', 'c1');
    if (m.t === 'update') for (const k of Object.keys(m.patch)) assert.ok(CARD_FIELDS.includes(k), k);
  }
  return { out, tr };
}
const updates = out => out.filter(m => m.t === 'update');
const last = out => updates(out).at(-1);

test('chat: stream, done, sessionId, lastUuid', () => {
  const { out, tr } = run('chat', 'paris là thủ đô nước nào vậy bạn ơi, nói ngắn gọn thôi nhé');
  assert.ok(out.some(m => m.t === 'stream' && m.text));
  const u = last(out);
  assert.equal(u.patch.status, 'done');
  assert.equal(u.patch.busy, null);
  assert.ok(u.patch.body);
  assert.ok(u.patch.summary);
  assert.equal(u.patch.title.length, 47);
  assert.ok(u.patch.title.endsWith('…') && u.patch.title.startsWith('Paris'));
  assert.ok(tr.sessionId());
  assert.ok(tr.lastUuid());
});

test('không có question thì không có title', () => {
  assert.equal('title' in last(run('chat').out).patch, false);
});

test('tools: log › Read và › Bash', () => {
  const { out } = run('tools');
  const logs = out.filter(m => m.t === 'log').map(m => m.line);
  assert.ok(logs.some(l => l.startsWith('› Read')), logs.join('|'));
  assert.ok(logs.some(l => l.startsWith('› Bash')));
});

test('todos: 3 mục, cuối cùng đều done, không log TaskCreate', () => {
  const { out } = run('todos');
  const td = updates(out).filter(m => m.patch.todos);
  assert.equal(td.some(m => m.patch.todos.length === 3), true);
  const fin = td.at(-1).patch.todos;
  assert.equal(fin.length, 3);
  assert.ok(fin.every(x => x.done === true && typeof x.t === 'string'));
  assert.equal(out.some(m => m.t === 'log' && /Task(Create|Update|List|Get)/.test(m.line)), false);
});

test('deny: log ✕', () => {
  assert.ok(run('deny').out.some(m => m.t === 'log' && m.line.startsWith('✕')));
});

test('interrupt: ✕ Đã dừng, done', () => {
  const { out } = run('interrupt');
  assert.ok(out.some(m => m.t === 'log' && m.line === '✕ Đã dừng'));
  assert.deepEqual(last(out).patch, { status: 'done', busy: null });
});

test('auth-error: status error có /login', () => {
  const u = last(run('auth-error').out);
  assert.equal(u.patch.status, 'error');
  assert.match(u.patch.error, /\/login/);
});

test('rate-limit: error có giờ, status limits', () => {
  const { out } = run('rate-limit');
  const d = new Date(1797933600 * 1000);
  const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  assert.equal(last(out).patch.error, `Chạm giới hạn dùng Claude. Thử lại sau ${hm}.`);
  assert.equal(last(out).patch.status, 'error');
  const s = out.filter(m => m.t === 'status');
  assert.equal(s.length, 1);
  assert.equal(s[0].limits.status, 'rejected');
  assert.equal(s[0].auth, null);
});

test('rate-limit không có resetsAt', () => {
  const { out } = run([
    { type: 'assistant', error: 'rate_limit', message: { content: [] }, parent_tool_use_id: null, uuid: 'a' },
    { type: 'result', subtype: 'success', is_error: true, result: 'x' },
  ]);
  assert.equal(last(out).patch.error, 'Chạm giới hạn dùng Claude. Thử lại sau.');
});

test('trở lại allowed sau cảnh báo, kể cả ở lượt sau: báo đúng một lần', () => {
  const out = [], limitState = { sent: 'allowed' };
  const turn = status => createTranslator({ card: 'c', emit: m => out.push(m), limitState }).feed({ type: 'rate_limit_event', rate_limit_info: { status } });
  for (const s of ['allowed', 'rejected', 'rejected', 'allowed', 'allowed']) turn(s);
  assert.deepEqual(out.map(m => m.limits.status), ['rejected', 'allowed']);
});

test('rate_limit_event allowed không phát status', () => {
  assert.equal(run('chat').out.some(m => m.t === 'status'), false);
});

test('lỗi khác: error rút gọn', () => {
  const u = last(run([{ type: 'result', subtype: 'error_max_turns', is_error: true, errors: ['x'.repeat(300)] }]).out);
  assert.equal(u.patch.status, 'error');
  assert.ok(u.patch.error.length <= 160);
});

test('XSS: giữ nguyên chuỗi trong log', () => {
  const cmd = 'echo <img src=x onerror=alert(1)>';
  const { out } = run([{ type: 'assistant', parent_tool_use_id: null, uuid: 'u', message: { content: [{ type: 'tool_use', id: 't', name: 'Bash', input: { command: cmd } }] } }]);
  assert.equal(out[0].line, '› Bash ' + cmd);
});

test('bỏ qua subagent, ghép nhiều khối chữ', () => {
  const a = (text, p = null) => ({ type: 'assistant', parent_tool_use_id: p, uuid: text, message: { content: [{ type: 'text', text }] } });
  const { out } = run([a('một'), a('phụ', 'toolu_x'), a('hai'), { type: 'result', subtype: 'success', is_error: false, result: 'hai' }]);
  assert.equal(last(out).patch.body, 'một\n\nhai');
  assert.equal(last(out).patch.summary, 'một');
});

test('allowed_warning: phát status, không đổi card sang lỗi; đổi giá trị thì gửi lại', () => {
  const ev = (status, uuid) => ({ type: 'rate_limit_event', rate_limit_info: { status, resetsAt: 1797933600 }, uuid });
  const { out } = run([ev('allowed_warning', 1), ev('allowed_warning', 2), ev('allowed', 3), ev('rejected', 4),
    { type: 'result', subtype: 'success', is_error: false, result: 'ok' }]);
  const s = out.filter(m => m.t === 'status');
  assert.deepEqual(s.map(m => m.limits.status), ['allowed_warning', 'allowed', 'rejected']);
  const w = run([ev('allowed_warning', 1), { type: 'result', subtype: 'success', is_error: false, result: 'ok' }]).out;
  assert.equal(w.filter(m => m.t === 'status').length, 1);
  assert.equal(last(w).patch.status, 'done');
});

test('lastUuid: chỉ chữ hoặc tool mới là đã trả lời; kết quả tool sau đó thì tính', () => {
  const a = (uuid, block, error) => ({ type: 'assistant', uuid, error, parent_tool_use_id: null, message: { content: [block] } });
  const at = (...msgs) => run(msgs).tr.lastUuid();
  assert.equal(at(a('1', { type: 'thinking', thinking: 'x' })), null);
  assert.equal(at(a('1', { type: 'text', text: 'API lỗi' }, 'authentication_failed')), null);
  assert.equal(at(a('1', { type: 'text', text: 'x' }), a('2', { type: 'thinking', thinking: 'y' })), '1');
  assert.equal(at(a('1', { type: 'tool_use', id: 't', name: 'Bash', input: {} }), { type: 'user', uuid: '2', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'k' }] } }), '2');
});

test('summary bỏ dấu markdown, body giữ nguyên', () => {
  const text = '## Kết **quả**\n- `CAM-42`: xem [tài liệu](https://a.b)\n\nđoạn hai';
  const { patch } = last(run([{ type: 'assistant', parent_tool_use_id: null, uuid: 'u', message: { content: [{ type: 'text', text }] } }, { type: 'result', subtype: 'success', is_error: false, result: text }]).out);
  assert.equal(patch.body, text);
  assert.equal(patch.summary, 'Kết quả\nCAM-42: xem tài liệu');
  for (const [a, b] of [['**CAM-42**', 'CAM-42'], ['*nghiêng* và ***cả hai***', 'nghiêng và cả hai'], ['2 * 3 * 4', '2 * 3 * 4'], ['a_b_c __init__', 'a_b_c __init__'],
    ['`**x**`', '**x**'], ['1. một\n2. hai', '1. một\n2. hai'], ['> trích', 'trích'], ['```js\nlet a\n```', 'let a'], ['~~cũ~~ ![ảnh](x.png)', 'cũ ảnh'], ['#hashtag', '#hashtag'], ['- [ ] việc', 'việc']]) assert.equal(plain(a), b, a);
  const long = last(run([{ type: 'result', subtype: 'success', is_error: false, result: '**' + 'x'.repeat(158) + '**' }]).out).patch.summary;
  assert.equal(long, 'x'.repeat(158)); // bỏ dấu trước rồi mới cắt
  // đoạn đầu rất dài, dựng để regex chạy lâu: tóm tắt chỉ cần 160 ký tự nên không được xét hết (trước đây cả giây)
  for (const bad of ['*a '.repeat(30000), '[a'.repeat(40000), '**'.repeat(40000), '~~a'.repeat(30000), '`'.repeat(80000), '\n' + ' '.repeat(80000) + 'x']) {
    const t = performance.now();
    run([{ type: 'result', subtype: 'success', is_error: false, result: bad }]);
    assert.ok(performance.now() - t < 300, bad.slice(0, 6));
  }
});
