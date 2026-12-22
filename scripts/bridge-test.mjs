#!/usr/bin/env node
// Checks src/bridge.js against a fake daemon and a fake desk: node scripts/bridge-test.mjs
import assert from 'node:assert/strict';

const tick = () => new Promise(r => setTimeout(r));
let es, sent = [], code = 200, reply = m => ({ t: 'ok', req: m.req });
globalThis.EventSource = class { static CLOSED = 2; constructor() { es = this; this.readyState = 1; } close() { this.readyState = 2; } };
globalThis.fetch = async (_, o) => { const m = JSON.parse(o.body); sent.push(m); return { status: code, json: async () => reply(m) }; };
const warns = []; console.warn = s => warns.push(s);
const got = (t, f) => es.onmessage({ data: JSON.stringify({ t, ...f }) });
const calls = [], live = new Set();
let answer, perm;
const make = d => { const c = { ...d }; live.add(c); return c; };
const desk = {
  root: d => make({ ...d, type: 'root' }), child: (p, d) => make(d), alive: c => live.has(c), focus() {},
  // như desk thật: hết chờ thì hủy quyết định
  update: (c, p) => { if (p.status && p.status !== 'wait') answer?.(false); Object.assign(c, p); },
  log: (c, l) => calls.push(['log', l]), stream: (c, t) => calls.push(['stream', t]),
  mood: (c, s) => calls.push(['mood', s]), celebrate: () => calls.push(['celebrate']),
  permission: (c, d) => new Promise(r => { answer = r; perm = d; }),
};
const { backend } = await import('../src/bridge.js');
let st; backend.onStatus(s => { st = s; });
const welcome = () => got('welcome', { version: 1, models: [], account: { email: 'a@b.c' }, limits: null, folders: ['/x'] });
assert.equal(st.connected, null);
welcome(); await backend.ready;
assert.ok(st.connected && st.auth);

await backend.ask('hỏi', desk, { folder: '/y' });
assert.deepEqual([sent.at(-1).t, backend.folders], ['ask', ['/x', '/y']]);
got('root', { id: 'd1', data: { text: 'hỏi', status: 'working' } });
got('child', { id: 'd2', parent: 'd1', data: { type: 'reply', status: 'working', cfg: 'lạ' } });
const [root, r] = live;
assert.equal(r.cfg, undefined, 'trường ngoài CARD_FIELDS bị bỏ');

// xin quyền: trả lời gửi đúng ask; nhân vật gõ tiếp dù card đã chuyển working trước
got('update', { card: 'd2', patch: { status: 'wait' } });
got('ask', { ask: 'a1', card: 'd2', kind: 'perm', data: { tool: 'Write', command: 'x', change: { old: null, new: { text: 'a', more: 0 } } } });
assert.deepEqual([perm.tool, perm.command, perm.change.new.text], ['Write', 'x', 'a'], 'nội dung sẽ ghi tới được card');
r.status = 'working'; answer(true); await tick();
assert.deepEqual([sent.at(-1).t, sent.at(-1).ask, sent.at(-1).value], ['answer', 'a1', true]);
got('update', { card: 'd2', patch: { status: 'working' } });
assert.deepEqual(calls.at(-1), ['mood', 'type']);

// dừng thì không ăn mừng, xong thật thì có
got('update', { card: 'd2', patch: { status: 'done', busy: null } });
assert.ok(!calls.some(c => c[0] === 'celebrate'));
got('update', { card: 'd2', patch: { status: 'working' } });
got('update', { card: 'd2', patch: { status: 'done', body: 'x' } });
assert.ok(calls.some(c => c[0] === 'celebrate'));

got('log', { card: 'd2', line: '› Read a' }); got('stream', { card: 'd2', text: 'chữ' });
assert.deepEqual(calls.slice(-2), [['log', '› Read a'], ['stream', 'chữ']]);

got('update', { card: 'd2' }); got('lạ', {}); es.onmessage({ data: '{' });
assert.equal(warns.length, 3, 'tin hỏng: mỗi tin một cảnh báo');

// file theo thư mục: hỏi một lần
let filled = 0; backend.onFiles(() => filled++);
sent = []; assert.deepEqual([backend.files('/y'), backend.files('/y'), backend.files(null)], [[], [], []]); await tick();
assert.equal(sent.length, 1);
got('files', { folder: '/y', list: ['a.js'] });
assert.deepEqual([backend.files('/y'), filled], [['a.js'], 1]);

// lỗi: ask bị từ chối; prompt bị từ chối hiện trên card, Thử lại gửi lại đúng nó rồi trả card về như cũ
const ok = m => ({ t: 'ok', req: m.req }), no = m => ({ t: 'err', req: m.req, message: 'Sai.' });
const tail = () => [sent.at(-1).t, sent.at(-1).text];
reply = no;
await assert.rejects(backend.ask('q', desk, {}), /Sai\./);
await backend.prompt(r, 'q', desk, {});
assert.deepEqual([r.status, r.error, r.retry], ['error', 'Sai.', true]);
await backend.retry(r, desk, {}); // vẫn bị từ chối: vẫn nhớ
reply = ok; await backend.retry(r, desk, {});
assert.deepEqual([...tail(), r.status, r.retry], ['prompt', 'q', 'done', undefined]);
await backend.retry(r, desk, {});
assert.equal(sent.at(-1).t, 'retry');

// lượt lỗi thật thì vẫn là lỗi sau khi prompt khác được nhận, kể cả prompt đó từng bị từ chối
got('update', { card: 'd2', patch: { status: 'error', error: 'Hỏng thật' } });
await backend.prompt(r, 'q2', desk, {});
assert.deepEqual([r.status, r.error], ['error', 'Hỏng thật']);
reply = no; await backend.prompt(r, 'q3', desk, {});
reply = ok; await backend.retry(r, desk, {});
assert.deepEqual([...tail(), r.status, r.error], ['prompt', 'q3', 'error', 'Hỏng thật']);

// hai prompt chồng nhau: cái sau không gửi; cái đầu bị từ chối thì Thử lại gửi lại cái đầu
got('update', { card: 'd2', patch: { status: 'done' } });
reply = no; sent = [];
const one = backend.prompt(r, 'một', desk, {});
assert.match(backend.blocked(r), /Đang gửi/);
await backend.prompt(r, 'hai', desk, {}); await one;
assert.deepEqual([sent.length, backend.blocked(r)], [1, null]);
reply = ok; await backend.retry(r, desk, {});
assert.deepEqual(tail(), ['prompt', 'một']);

// hai quyết định trên một card: trả lời đúng id của từng cái
for (const [ask, v] of [['a2', true], ['a3', false]]) {
  got('update', { card: 'd2', patch: { status: 'wait' } });
  got('ask', { ask, card: 'd2', kind: 'perm', data: { tool: 'Bash', command: ask } });
  answer(v); await tick();
  assert.deepEqual([sent.at(-1).ask, sent.at(-1).value], [ask, v]);
}

// đứt mạng khi đang xin quyền: quyết định bị hủy, không gửi câu trả lời; card nói rõ và không mời Thử lại
got('update', { card: 'd2', patch: { status: 'wait' } });
got('ask', { ask: 'a4', card: 'd2', kind: 'perm', data: {} });
sent = []; es.readyState = 0; es.onerror(); await tick();
assert.deepEqual([st.connected, r.status, r.retry, /giữa chừng/.test(r.error), sent.length], [false, 'error', false, true, 0]);
welcome(); assert.ok(st.connected);
assert.match(backend.blocked(r), /đã kết thúc/, 'giao diện chặn trước khi xóa chữ đang gõ');
await backend.retry(r, desk, {});
assert.deepEqual([sent.length, /đã kết thúc/.test(r.error), r.retry], [0, true, false]);
backend.files('/y'); await tick();
assert.equal(sent.at(-1).t, 'files', 'nối lại thì hỏi lại danh sách file');

// tab khác chiếm: đóng hẳn, chỉ nối lại khi bấm
const old = es; got('bye', { reason: 'other-tab' });
assert.deepEqual([old.readyState, st.connected, st.action.label], [2, false, 'Dùng ở tab này']);
old.onerror(); await tick();
assert.equal(es, old, 'không tự nối lại');
st.action.run(); assert.ok(es !== old && st.connected === null);
welcome(); assert.ok(st.connected);

// server không phải daemon: tự thử lại mà không nhấp nháy sang "đang nối"
const later = globalThis.setTimeout; let again;
globalThis.setTimeout = (f, ms) => ms === 3000 ? void (again = f) : later(f, ms);
const seen = []; backend.onStatus(s => { st = s; seen.push(s.connected); });
code = 404; es.readyState = 2; await es.onerror(); again();
assert.ok(!seen.includes(null) && st.connected === false);

// khác phiên bản, token cũ: đóng và mời tải lại
got('welcome', { version: 99, models: [], account: null, limits: null, folders: [] });
assert.deepEqual([es.readyState, st.connected, st.action.label], [2, false, 'Tải lại trang']);
code = 200; await assert.doesNotReject(backend.ask('q', desk, {}));
code = 401; await assert.rejects(backend.ask('q', desk, {}));
assert.match(st.note, /khởi động lại/);

console.log('bridge: ok');
process.exit(0);
