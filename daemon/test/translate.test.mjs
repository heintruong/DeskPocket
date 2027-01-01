import '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs, { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTranslator, plain } from '../translate.js';
import { check, FROM_DAEMON, CARD_FIELDS } from '../../src/wire.js';

const load = n => readFileSync(new URL(`./fixtures/${n}.jsonl`, import.meta.url), 'utf8').split('\n').filter(Boolean)
  .map(l => JSON.parse(l));

function run(msgs) {
  const out = [];
  const tr = createTranslator({ card: 'c1', emit: m => out.push(m) });
  const feed = typeof msgs === 'string' ? load(msgs) : msgs;
  for (const m of feed) tr.feed(m);
  for (const m of out) {
    assert.equal(check(FROM_DAEMON, { acct: 'main', ...m }), null, JSON.stringify(m)); // `acct` do accounts.js gắn vào
    assert.equal(m.card ?? 'c1', 'c1');
    if (m.t === 'update') for (const k of Object.keys(m.patch)) assert.ok(CARD_FIELDS.includes(k), k);
  }
  return { out, tr };
}
const updates = out => out.filter(m => m.t === 'update');
const last = out => updates(out).at(-1);

test('chat: stream, done, sessionId, lastUuid', () => {
  const { out, tr } = run('chat');
  assert.ok(out.some(m => m.t === 'stream' && m.text));
  const u = last(out);
  assert.equal(u.patch.status, 'done');
  assert.equal(u.patch.busy, null);
  assert.ok(u.patch.body);
  assert.ok(u.patch.summary);
  assert.equal('title' in u.patch, false); // tên việc là câu đầu tiên của card: daemon/sessions.js đặt
  assert.ok(tr.sessionId());
  assert.ok(tr.lastUuid());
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
  assert.ok(td.some(m => m.patch.todos.filter(x => x.now).length === 1), 'bản ghi thật có in_progress');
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

test('rate-limit: error có giờ, khác ngày thì có cả ngày', () => {
  const said = resetsAt => last(run(load('rate-limit').map(m => m.rate_limit_info ? { ...m, rate_limit_info: { ...m.rate_limit_info, resetsAt } } : m)).out).patch;
  const now = new Date(), two = n => String(n).padStart(2, '0');
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 19, 20), later = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 7, 0);
  assert.deepEqual([said(today / 1000).status, said(today / 1000).error], ['error', 'Chạm giới hạn dùng Claude. Thử lại sau 19:20.']);
  for (const t of [today / 1000, later / 1000, undefined]) assert.doesNotMatch(said(t).error, /(tab|tài khoản|instance) khác|chuyển|còn trống|nâng gói|đổi sang/i, 'không gợi ý đổi tài khoản, như scripts/desks-test.mjs');
  assert.equal(said(later / 1000).error, `Chạm giới hạn dùng Claude. Thử lại sau ${two(7)}:00 ngày ${later.getDate()}/${later.getMonth() + 1}.`);
});

test('rate-limit không có resetsAt', () => {
  const { out } = run([
    { type: 'assistant', error: 'rate_limit', message: { content: [] }, parent_tool_use_id: null, uuid: 'a' },
    { type: 'result', subtype: 'success', is_error: true, result: 'x' },
  ]);
  assert.equal(last(out).patch.error, 'Chạm giới hạn dùng Claude. Thử lại sau.');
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

test('bị từ chối kèm lỗi của Claude: card là Lỗi, câu lỗi không thành câu trả lời, kể cả khi result ghi là thành công', () => {
  for (const error of ['billing_error', 'rate_limit', 'unknown']) {
    const { out } = run([{ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', errorCode: 'credits_required' } },
      { type: 'assistant', error, message: { content: [{ type: 'text', text: 'Credit balance is too low' }] }, parent_tool_use_id: null, uuid: 'a' },
      { type: 'result', subtype: 'success', is_error: false, result: 'Credit balance is too low' }]);
    assert.deepEqual([last(out).patch.status, last(out).patch.error, last(out).patch.body], ['error', 'Chạm giới hạn dùng Claude. Thử lại sau.', undefined]);
  }
});

test('gần hết, hay bị từ chối giữa chừng mà vẫn trả lời xong: card xong, không phải lỗi', () => {
  for (const status of ['allowed_warning', 'rejected']) {
    const { out } = run([{ type: 'rate_limit_event', rate_limit_info: { status, resetsAt: 1797933600 }, uuid: 1 }, { type: 'result', subtype: 'success', is_error: false, result: 'ok' }]);
    assert.deepEqual([last(out).patch.status, last(out).patch.body], ['done', 'ok']);
    assert.deepEqual(out.map(m => m.t), ['update'], 'mức dùng không đi theo card');
  }
});

test('lượt trước bị từ chối mà vẫn xong: lỗi của lượt sau là lỗi khác thì không đổ cho giới hạn; bị từ chối ở chính lượt sau thì có', () => {
  const no = { type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } }, ok = { type: 'result', subtype: 'success', is_error: false, result: 'ok' }, bad = { type: 'result', subtype: 'success', is_error: true, result: 'API Error: 500' }, max = { type: 'result', subtype: 'error_max_turns', is_error: true, errors: ['Reached maximum number of turns'] };
  const second = (...msgs) => { const { out, tr } = run([no, ok]); assert.equal(last(out).patch.status, 'done'); tr.next(); for (const m of msgs) tr.feed(m); return last(out).patch.error; };
  assert.deepEqual([second(bad), second(max)], ['API Error: 500', 'Reached maximum number of turns']); assert.equal(second(no, bad), 'Chạm giới hạn dùng Claude. Thử lại sau.');
  assert.equal(second({ type: 'assistant', error: 'rate_limit', message: { content: [] }, parent_tool_use_id: null, uuid: 'a' }, bad), 'Chạm giới hạn dùng Claude. Thử lại sau.', 'Claude Code không báo lại giới hạn khi nó không đổi');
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

const text = (uuid, text) => ({ type: 'assistant', parent_tool_use_id: null, uuid, message: { content: [{ type: 'text', text }] } });
test('next(): chốt câu trả lời của lượt trước, lượt mới tính lại từ rỗng', () => {
  const { out, tr } = run([text('1', 'một'), text('2', 'hai')]);
  tr.next();
  assert.deepEqual(last(out).patch, { body: 'một\n\nhai', summary: 'một' });
  assert.equal(tr.lastUuid(), null);
  tr.feed(text('3', 'ba')); tr.feed({ type: 'result', subtype: 'success', is_error: false, result: 'ba' });
  assert.deepEqual([last(out).patch.body, tr.lastUuid()], ['ba', '3']);
  const n = updates(out).length; tr.next();
  assert.equal(updates(out).length, n, 'đã có result thì không gửi lại câu trả lời');
});

test('result khi còn câu chờ: gửi câu trả lời, chưa báo xong', () => {
  const out = [], tr = createTranslator({ card: 'c1', emit: m => out.push(m) });
  tr.feed(text('1', 'một')); tr.feed({ type: 'result', subtype: 'success', is_error: false, result: 'một' }, true);
  assert.deepEqual(last(out).patch, { busy: 'đang nghĩ…', body: 'một', summary: 'một' });
});

test('todo: đang làm, xong, quay lại, đổi tên, xóa; id lạ, trạng thái lạ, không đổi gì: không gửi', () => {
  const out = [], tr = createTranslator({ card: 'c1', emit: m => out.push(m) }), use = (name, input, id = 'u') => tr.feed({ type: 'assistant', parent_tool_use_id: null, uuid: 'a', message: { content: [{ type: 'tool_use', id, name, input }] } });
  for (const id of ['1', '2']) {
    use('TaskCreate', { subject: 'v' + id }, 't' + id);
    tr.feed({ type: 'user', parent_tool_use_id: null, uuid: 'r', tool_use_result: { task: { id } }, message: { content: [{ type: 'tool_result', tool_use_id: 't' + id }] } });
  }
  const v = (t, done, now) => ({ t, done, ...(now ? { now: true } : {}) }), b = v('v2', false);
  for (const [input, want] of [
    [{ taskId: '1', status: 'in_progress' }, [v('v1', false, true), b]],
    [{ taskId: '1', status: 'in_progress' }, null],
    [{ taskId: '1', status: 'pending' }, [v('v1', false), b]],
    [{ taskId: '1', status: 'in_progress', subject: 'mới' }, [v('mới', false, true), b]],
    [{ taskId: '1', status: 'completed' }, [v('mới', true), b]],
    [{ taskId: '1', status: 'in_progress' }, [v('mới', false, true), b]],
    [{ taskId: '1', subject: ' ' }, null],
    [{ taskId: '1', status: 'lạ' }, null],
    [{ taskId: '9', status: 'completed' }, null],
    [{ taskId: '1', description: 'x' }, null],
    [{ taskId: '1', status: 'deleted' }, [b]],
    [{ taskId: '1', status: 'completed' }, null],
    [{ taskId: 2, status: 'deleted' }, []],
  ]) { out.length = 0; use('TaskUpdate', input); assert.deepEqual(out.map(m => m.patch.todos), want ? [want] : [], JSON.stringify(input)); }
});

test('todo còn dở đi theo sang lượt mới', () => {
  const made = { type: 'user', parent_tool_use_id: null, uuid: 'r', tool_use_result: { task: { id: '1' } }, message: { content: [{ type: 'tool_result', tool_use_id: 't' }] } };
  const { out, tr } = run([{ type: 'assistant', parent_tool_use_id: null, uuid: 'a', message: { content: [{ type: 'tool_use', id: 't', name: 'TaskCreate', input: { subject: 'việc' } }] } }, made]);
  tr.next();
  assert.deepEqual(tr.todos(), [{ t: 'việc', done: false }]);
});

/** Một lời gọi tool Task* và kết quả của nó. */
const task = (name, input, result, bad = false) => {
  const id = 't' + Math.random();
  return [{ type: 'assistant', parent_tool_use_id: null, uuid: 'a', message: { content: [{ type: 'tool_use', id, name, input }] } },
    { type: 'user', parent_tool_use_id: null, uuid: 'r', tool_use_result: result, message: { content: [{ type: 'tool_result', tool_use_id: id, content: '', is_error: bad }] } }];
};
const create = (id, subject) => task('TaskCreate', { subject }, { task: { id, subject } });
const row = (t, done, now) => ({ t, done, ...(now ? { now: true } : {}) });

test('danh sách việc nối tiếp từ `tasks`: sửa được việc cũ, bản của lượt trước không đổi, xong hết vẫn giữ khi sang lượt', () => {
  const old = new Map([['1', row('v1', true)], ['2', row('v2', true)]]), out = [];
  const tr = createTranslator({ card: 'c1', emit: m => out.push(m), tasks: old });
  const feed = ms => { out.length = 0; ms.forEach(m => tr.feed(m)); return out.map(m => m.patch?.todos); };
  assert.deepEqual(feed(create('3', 'v3')), [[row('v1', true), row('v2', true), row('v3', false)]]);
  assert.deepEqual(feed(task('TaskUpdate', { taskId: '1', status: 'in_progress' }, {})), [[row('v1', false, true), row('v2', true), row('v3', false)]]);
  assert.deepEqual([...old.values()], [row('v1', true), row('v2', true)]);
  const before = tr.tasks();
  tr.next();
  feed(task('TaskUpdate', { taskId: '1', status: 'completed' }, {}));
  assert.deepEqual([before.get('1'), tr.tasks().get('1')], [row('v1', false, true), row('v1', true)]);
});

test('TaskCreate trả id đã có: Claude Code đánh số lại từ đầu, danh sách cũ bỏ đi', () => {
  const { tr } = run([...create('1', 'cũ'), ...create('2', 'cũ 2'), ...create('1', 'mới')]);
  assert.deepEqual(tr.todos(), [row('mới', false)]);
});

test('TaskList là nguồn đúng nhất: dựng lại danh sách, chỉ gửi khi khác; lỗi hay thiếu dữ liệu thì giữ nguyên', () => {
  const T = (id, subject, status) => ({ id, subject, status, blockedBy: [] }), { out, tr } = run(create('9', 'lạc'));
  const full = [T('1', 'v1', 'completed'), T('2', 'v2', 'in_progress'), T('3', 'v3', 'pending')], want = [row('v1', true), row('v2', false, true), row('v3', false)];
  for (const [tasks, sent, bad] of [[full, want], [full, null], [undefined, null], ['x', null], [[], null, true], [[null, { subject: 'không id' }, ...full.slice(0, 1)], want.slice(0, 1)], [[], []], [[], null]]) {
    out.length = 0;
    for (const m of task('TaskList', {}, tasks && { tasks }, bad)) tr.feed(m);
    assert.deepEqual(out.filter(m => m.patch?.todos).map(m => m.patch.todos), sent ? [sent] : [], JSON.stringify(tasks));
  }
  tr.feed(task('Other', {}, { tasks: full })[1]);
  assert.deepEqual(tr.todos(), [], 'chỉ nhận từ TaskList');
});

test('khối chữ sau trong cùng một lượt cách khối trước một dòng trống, như `body`', () => {
  const start = { type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_start', content_block: { type: 'text' } } };
  const d = t => ({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text: t } } });
  const { out, tr } = run([start, d('một'), start, d('hai')]);
  tr.next(); tr.feed(start); tr.feed(d('ba'));
  assert.deepEqual(out.filter(m => m.t === 'stream').map(m => m.text), ['một', '\n\n', 'hai', 'ba']);
});

test('hỏi người dùng (kế hoạch, câu hỏi) không thành dòng log: quyết định đã có chỗ riêng', () => {
  const out = [], tr = createTranslator({ card: 'd1', emit: m => out.push(m) });
  for (const [id, name] of [['t1', 'ExitPlanMode'], ['t2', 'AskUserQuestion'], ['t3', 'Bash']])
    tr.feed({ type: 'assistant', parent_tool_use_id: null, uuid: 'u' + id, message: { content: [{ type: 'tool_use', id, name, input: { command: 'ls' } }] } });
  for (const id of ['t1', 't2', 't3']) tr.feed({ type: 'user', parent_tool_use_id: null, uuid: 'r' + id, message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: true, content: 'không' }] } });
  assert.deepEqual(out.map(m => m.line), ['› Bash ls', '✕ không']);
});

test('log: file trong thư mục làm việc hiện đường dẫn tương đối, file ngoài thư mục và lệnh giữ nguyên', () => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-tr-'))), out = [], deep = 'a'.repeat(60) + '/' + 'b'.repeat(60) + '.js';
  try {
    fs.symlinkSync(os.tmpdir(), path.join(dir, 'ra'));
    const logs = (cwd, ...uses) => { out.length = 0; createTranslator({ card: 'c', emit: m => out.push(m), cwd }).feed({ type: 'assistant', uuid: 'u', message: { content: uses.map(([name, input], i) => ({ type: 'tool_use', id: 't' + i, name, input })) } }); return out.map(m => m.line); };
    assert.deepEqual(logs(dir, ['Read', { file_path: `${dir}/src/a.js` }], ['Write', { file_path: `${dir}/${deep}` }], ['NotebookEdit', { notebook_path: `${dir}/n.ipynb` }],
      ['Read', { file_path: '/etc/hosts' }], ['Read', { file_path: `${dir}-khac/a.js` }], ['Read', { file_path: `${dir}/ra/x` }], ['Bash', { command: `cat ${dir}/a` }]),
    ['› Read src/a.js', '› Write ' + deep, '› NotebookEdit n.ipynb', '› Read /etc/hosts', `› Read ${dir}-khac/a.js`, `› Read ${dir}/ra/x`, ('› Bash ' + `cat ${dir}/a`.slice(0, 80))]);
    assert.deepEqual(logs(null, ['Read', { file_path: '/x/a.js' }]), ['› Read /x/a.js']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('kết quả lỗi của công cụ luôn đứng sau ✕, bỏ phần đầu của hook', () => {
  const use = (id, name, input) => ({ type: 'assistant', parent_tool_use_id: null, uuid: 'a' + id, message: { content: [{ type: 'tool_use', id, name, input }] } });
  const bad = (id, content) => ({ type: 'user', parent_tool_use_id: null, uuid: 'r' + id, message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: true, content }] } });
  const lines = run([use('1', 'mcp__a__b', {}), bad('1', '⊘ x mcp__a__b'), use('2', 'Read', { file_path: '/x' }), bad('2', 'PreToolUse:Read hook error: ngoài thư mục')]).out.filter(m => m.t === 'log').map(m => m.line);
  assert.deepEqual(lines.filter(l => l[0] !== '›'), ['✕ ⊘ x mcp__a__b', '✕ ngoài thư mục']);
});

/* ===== nén ngữ cảnh: bảng trong docs/plans/2026-12-29-tuong-duong-claude-code.md. Hình dạng và thứ tự tin lấy từ Claude Code thật (2.1.355) ===== */
{
  const status = f => ({ type: 'system', subtype: 'status', status: null, ...f }), compacting = status({ status: 'compacting' });
  const boundary = trigger => ({ type: 'system', subtype: 'compact_boundary', uuid: 'B', compact_metadata: { trigger, pre_tokens: 9, post_tokens: 3 } });
  const says = (uuid, text, f) => ({ type: 'assistant', parent_tool_use_id: null, uuid, message: { content: [{ type: 'text', text }] }, ...f });
  const result = f => ({ type: 'result', subtype: 'success', is_error: false, result: '', ...f });
  const summary = { type: 'user', parent_tool_use_id: null, isSynthetic: true, uuid: 'T', message: { role: 'user', content: 'This session is being continued…' } };
  const over = f => result({ local_command: 'compact', user_message_uuid: 'C', ...f });
  const good = [compacting, status({ compact_result: 'success' }), boundary('manual'), summary];
  const canceled = says('X', 'Compaction canceled.', { local_command_source: '<local-command-stdout>Compaction canceled.</local-command-stdout>' });
  const bad = [compacting, status({ compact_result: 'failed', compact_error: 'API Error: Request was aborted.' }), canceled];
  const compacts = out => out.filter(m => m.t === 'compact').map(m => [m.state, m.auto]);
  const DONE = { status: 'done', busy: null, body: '' };

  test('nén: đang nén thì busy là mã; xong thì body rỗng, nối tiếp ở câu /compact chứ không ở boundary', () => {
    assert.deepEqual(run([compacting]).out, [{ t: 'update', card: 'c1', patch: { busy: 'compacting' } }]);
    const { out, tr } = run([...good, over()]);
    assert.deepEqual([compacts(out), last(out).patch, tr.lastUuid(), tr.failed()], [[['done', false]], DONE, 'C', false]);
  });

  test('nén gõ lúc đang chạy: lượt của nó bắt đầu sau khi đã nén xong, dòng "đã nén" vẫn nằm ở lượt đó; lượt trước giữ nguyên điểm nối', () => {
    for (const [msgs, state, uuid] of [[good, 'done', 'C'], [bad, 'failed', null]]) {
      const out = [], tr = createTranslator({ card: 'c1', emit: m => out.push(m) });
      for (const m of [says('A', 'một'), result(), ...msgs]) tr.feed(m, true);
      assert.deepEqual([compacts(out), tr.lastUuid()], [[], 'A']);
      const k = out.length; tr.next(); tr.feed(over());
      assert.deepEqual([out.slice(k).map(m => m.t), compacts(out), last(out).patch, tr.lastUuid()], [['compact', 'update'], [[state, false]], DONE, uuid]);
    }
  });

  test('nén không thành: chưa có gì để nén, hoặc hỏng; card vẫn xong, chữ tiếng Anh không ra, không thành điểm nối', () => {
    const none = says('E', 'Error: No messages to compact');
    for (const [msgs, state] of [[[none, over({ result: 'Error: No messages to compact' })], 'none'], [[...bad, over()], 'failed']]) {
      const { out, tr } = run(msgs);
      assert.deepEqual([compacts(out), last(out).patch, tr.lastUuid()], [[[state, false]], DONE, null]);
      assert.ok(!/Error|cancel/i.test(JSON.stringify(out)));
    }
  });

  test('nén hỏng vì chưa đăng nhập hay chạm giới hạn: là lỗi của card, như câu thường; đã nén xong thì giới hạn không che', () => {
    const limit = { type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } };
    for (const msgs of [[says('E', 'x', { error: 'authentication_failed' }), over()], [limit, ...bad, over()], [over({ is_error: true, result: 'hỏng' })]]) {
      const { out } = run(msgs); assert.deepEqual([last(out).patch.status, compacts(out)], ['error', []]);
    }
    assert.deepEqual(compacts(run([limit, ...good, over()]).out), [['done', false]]);
    // bị từ chối từ lượt trước, Claude Code không báo lại: giới hạn còn đó nên nén hỏng vì nó; đã hết hạn, hay đã được phép lại, thì thôi
    const after = info => { const { out, tr } = run([{ ...limit, rate_limit_info: info }, says('A', 'x'), result()]); tr.next(); for (const m of [...bad, over()]) tr.feed(m); return [last(out).patch.status, compacts(out)]; };
    assert.deepEqual([after({ status: 'rejected' }), after({ status: 'rejected', resetsAt: Date.now() / 1000 + 600 }), after({ status: 'rejected', resetsAt: Date.now() / 1000 - 600 }), after({ status: 'allowed' })], [['error', []], ['error', []], ['done', [['failed', false]]], ['done', [['failed', false]]]]);
  });

  test('Claude Code tự nén giữa lượt: báo ngay, câu trả lời và điểm nối của lượt không đổi', () => {
    const { out, tr } = run([says('A', 'một'), compacting, status({ compact_result: 'success' }), boundary('auto'), summary, says('A2', 'hai'), result()]);
    assert.deepEqual([compacts(out), last(out).patch.body, tr.lastUuid()], [[['done', true]], 'một\n\nhai', 'A2']);
    assert.deepEqual(updates(out).map(m => m.patch.busy), ['compacting', 'đang nghĩ…', null], 'nén xong thì lại đang nghĩ');
  });

  test('hai lần nén trong một tiến trình: lần sau không dùng lại kết quả lần trước', () => {
    const out = [], tr = createTranslator({ card: 'c1', emit: m => out.push(m) });
    for (const m of [...good, over()]) tr.feed(m);
    tr.next(); for (const m of [...bad, over()]) tr.feed(m);
    tr.next(); tr.feed(over());
    assert.deepEqual(compacts(out), [['done', false], ['failed', false], ['none', false]]);
  });

  test('còn câu chờ sau /compact: card vẫn đang làm', () => {
    const out = [], tr = createTranslator({ card: 'c1', emit: m => out.push(m) });
    for (const m of [...good, over()]) tr.feed(m, true);
    assert.deepEqual(last(out).patch, { busy: 'đang nghĩ…', body: '' });
  });

  test('lệnh khác của Claude Code (/context): chữ của nó vẫn là câu trả lời', () => {
    const { out } = run([result({ result: 'Context: 12%', local_command: 'context' })]);
    assert.deepEqual([compacts(out), last(out).patch.body, last(out).patch.status], [[], 'Context: 12%', 'done']);
  });
}
