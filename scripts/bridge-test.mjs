#!/usr/bin/env node
// Checks src/bridge.js against a fake daemon and a fake desk: node scripts/bridge-test.mjs
import assert from 'node:assert/strict';
import { APART_CODES, CARD_CODES, VERSION } from '../src/wire.js';
import { begin, enqueue, settle, unqueue } from '../src/turns.js';

const tick = () => new Promise(r => setTimeout(r));
let es, sent = [], code = 200, reply = m => ({ t: 'ok', req: m.req });
globalThis.EventSource = class { static CLOSED = 2; constructor() { es = this; this.readyState = 1; } close() { this.readyState = 2; } };
let blobReply = () => [200, { id: 'b1', kind: 'image', size: 1 }]; const blobs = [];
globalThis.fetch = async (url, o) => { if (url === '/blob') { blobs.push(o); const [status, m] = blobReply(); return { status, json: async () => m }; } const m = JSON.parse(o.body); sent.push(m); return { status: code, json: async () => reply(m) }; };
const warns = []; console.warn = s => warns.push(s);
const got = (t, f) => es.onmessage({ data: JSON.stringify({ t, ...f }) });
const calls = [], losses = [], live = new Set();
let answer, perm;
const make = d => { const c = { queue: [], ...d }; live.add(c); return c; };
const desk = {
  root: (d, on) => make({ ...d, desk: on }), child: (p, d) => make({ ...d, desk: p.desk }), alive: c => live.has(c), focus() {},
  // như desk thật: hết chờ thì hủy quyết định
  update: (c, p) => { if (p.status && p.status !== 'wait') answer?.(false); Object.assign(c, p); settle(c, p); },
  lost(cs, { error, silent }) { losses.push([cs.length, silent]); for (const c of cs) this.update(c, { status: 'error', busy: null, error, retry: false }); },
  shot: (c, s) => calls.push(['shot', c, s]), log: (c, l) => calls.push(['log', l]), stream: (c, t) => calls.push(['stream', t]),
  compact: (c, x) => { calls.push(['compact', c, x]); c.turns?.at(-1)?.events.push({ k: 'compact', ...x }); }, mood: (c, s) => calls.push(['mood', s]), celebrate: () => calls.push(['celebrate']),
  turn: (c, t) => { calls.push(['turn', c, t]); begin(c, t); }, unsent: (c, id) => { calls.push(['unsent', c]); (c.back ??= []).push(...unqueue(c, id).map(q => q.text)); },
  permission: (c, d) => new Promise(r => { answer = c.answer = r; perm = d; }),
  choose: (c, d) => new Promise(r => { answer = r; perm = d; }), approve: (c, d) => new Promise(r => { answer = r; perm = d; }),
};
const { SAY } = await import('../src/attach.js');
const { backend } = await import('../src/bridge.js');
let st; backend.onStatus(s => { st = s; });
let dl = null; backend.desks.on(l => { dl = l; });
const B = 'claude-worker'; // tài khoản thứ hai: card của nó có tiền tố `<id>-`
const acct = (id, o) => ({ id, name: id, color: 'peri', main: id === 'claude', auth: true, email: 'a@b.c', plan: 'Max', models: [], folders: ['/x'], limits: null, login: null, error: null, ...o });
const USED = { at: 1, windows: [{ kind: 'five_hour', name: null, used: 42, resets: 2, hit: false }] };
const two = [acct('claude'), acct(B, { auth: false, email: null, folders: [] })];
const welcome = () => got('welcome', { version: VERSION, accounts: two });
assert.equal(backend.extDir(), null, 'chưa nối: chưa biết thư mục của tiện ích');
assert.deepEqual([st.connected, dl, backend.folders('claude')], [null, null, []], 'chưa nối: chưa có danh sách tài khoản');
welcome(); await backend.ready;
got('welcome', { version: VERSION, accounts: two, ext: '/dp/extension' }); assert.equal(backend.extDir(), '/dp/extension'); welcome(); assert.equal(backend.extDir(), null, 'daemon không nói thì không đoán');
assert.deepEqual([st, dl.map(a => [a.id, a.auth, a.limits])], [{ connected: true, note: 'Đã nối với DeskPocket', action: null }, [['claude', true, null], [B, false, null]]]);

// công tắc tự cho phép: tắt thì nối vào không nói gì; đổi thì báo ngay; đang bật thì mỗi lần nối lại báo lại, vì daemon không nhớ
const autos = () => sent.filter(m => m.t === 'auto').map(m => [m.cmd, m.mcp]);
assert.deepEqual(autos(), []); await backend.setAuto({ cmd: true, mcp: false }); assert.deepEqual(autos(), [[true, false]]);
welcome(); assert.deepEqual(autos().length, 2); await backend.setAuto({ cmd: false }); assert.deepEqual(autos().at(-1), [false, false]); welcome(); assert.equal(autos().length, 3);

await backend.ask('hỏi', desk, { folder: '/y' }, 'claude');
assert.deepEqual([sent.at(-1).t, sent.at(-1).acct, backend.folders('claude'), backend.folders(B)], ['ask', 'claude', ['/y', '/x'], []]);
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
assert.match(sent.at(-1).msg, UUID);
// hộp chọn thư mục: `dirs` tới trước khi POST trả lời; bị từ chối thì báo lý do
reply = m => { got('dirs', { folder: m.folder, path: '/nha', home: '/nha', list: ['a'] }); return { t: 'ok', req: m.req }; };
assert.deepEqual(await backend.browse(), { path: '/nha', home: '/nha', list: ['a'] });
assert.deepEqual([sent.at(-1).t, sent.at(-1).folder], ['dirs', null]);
reply = m => ({ t: 'err', req: m.req, message: 'Không có.' });
await assert.rejects(backend.browse('/z'), /Không có/);
reply = m => ({ t: 'ok', req: m.req });
got('root', { acct: 'claude', msg: 'm', id: 'd1', data: { type: 'work', title: 'Hỏi', status: 'working' } });
got('child', { id: 'd2', parent: 'd1', data: { type: 'work', status: 'todo', meta: 'Nhánh từ: Hỏi', cfg: 'lạ' } });
const [root, r] = live;
assert.deepEqual([root.type, r.cfg, root.desk], ['work', undefined, 'claude'], 'trường ngoài CARD_FIELDS bị bỏ');
// bản riêng: card nhận chỗ của bản sao (`folder` của tin `root`) và `apart`; mã nào cũng có lời cho người dùng
{ const apart = { from: '/y', branch: 'deskpocket/x', dirty: 1 };
  const cfg = { model: 'haiku', effort: 'low', mode: 'ask', folder: '/y' };
  await backend.ask('hỏi', desk, { ...cfg, apart: true }, 'claude');
  got('root', { acct: 'claude', id: 'd90', msg: sent.at(-1).msg, folder: '/wt/y', data: { type: 'work', status: 'working', apart } });
  const c = [...live].at(-1); assert.deepEqual([c.folder, c.apart, c.cfg, root.folder], ['/wt/y', apart, cfg, undefined], '`cfg.apart` chỉ của câu đầu, không ở lại card');
  // `/clear` ở card đó: hỏi ở chính chỗ của bản riêng, chỗ ấy không phải thư mục bạn đã chọn
  c.cfg = { ...cfg, folder: '/wt/y' }; await backend.ask('mới', desk, c.cfg, 'claude');
  assert.deepEqual([backend.folders('claude').includes('/y'), backend.folders('claude').includes('/wt/y')], [true, false]); live.delete(c);
  const was = reply;
  for (const code of [...APART_CODES, ...CARD_CODES]) { reply = m => ({ t: 'err', req: m.req, message: code, code }); await assert.rejects(backend.ask('hỏi', desk, { folder: '/z', apart: true }, 'claude'), e => e.code === code && e.message !== code, code); }
  reply = was; assert.ok(!backend.folders('claude').includes('/z'), 'bị từ chối thì không vào thư mục gần đây'); }

// card mới giữ cấu hình đã gửi cùng câu, không lấy mặc định của bàn: nếu không, câu thứ hai có thể chạy ở chế độ quyền khác
{ const cfg = { model: 'haiku', mode: 'ask', effort: 'low', folder: null }; await backend.ask('hỏi', desk, cfg, 'claude');
  got('root', { acct: 'claude', id: 'd90', msg: sent.at(-1).msg, data: { type: 'work', status: 'working', cfg: 'lạ' } });
  const c = [...live].at(-1); assert.deepEqual([c.id, c.cfg], ['d90', cfg]); live.delete(c);
  const k = live.size, w = warns.length; got('root', { acct: 'claude', id: 'd91', data: { type: 'work' } }); assert.deepEqual([live.size, warns.length], [k, w + 1], 'thiếu `msg` thì báo, không lặng lẽ lấy mặc định của bàn'); warns.pop(); }

// lượt: `turn` tới đúng card; `unsent` trả câu chưa đọc về đúng card
got('turn', { card: 'd2', id: 'u1', text: 'câu' }); got('turn', { card: 'lạ', id: 'u2', text: 'x' });
assert.deepEqual(calls.filter(c => c[0] === 'turn'), [['turn', r, { id: 'u1', text: 'câu', atts: undefined }]]);
got('unsent', { card: 'd1' });
assert.deepEqual(calls.at(-1), ['unsent', root]);

// card đang chạy vẫn nhận câu mới, kèm id của câu; rẽ nhánh gửi đúng lượt
got('update', { card: 'd2', patch: { status: 'working' } });
await backend.prompt(r, 'gõ thêm', desk, { model: 'haiku' }, 'u3');
assert.deepEqual([sent.at(-1).t, sent.at(-1).acct, sent.at(-1).card, sent.at(-1).text, sent.at(-1).msg], ['prompt', 'claude', 'd2', 'gõ thêm', 'u3']);
assert.equal(backend.blocked(r), null);
await backend.split(r, { turn: 'u1', items: [] }, desk);
assert.deepEqual([sent.at(-1).t, sent.at(-1).card, sent.at(-1).turn, sent.at(-1).items], ['split', 'd2', 'u1', []]);
// chip vừa đổi mà chưa gửi câu nào: mọi cách tách card đều mang cấu hình đang hiện, daemon mới lưu đúng cho card con
{ const was = r.cfg; r.cfg = { model: 'haiku', mode: 'ask', effort: 'low', folder: null };
  for (const items of [[], [{ title: 'Việc' }]]) { await backend.split(r, { turn: 'u1', items }, desk); assert.deepEqual(sent.at(-1).cfg, r.cfg); }
  // đổi chip: gửi ngay cái đang hiện; đổi liên tiếp thì lần lượt từng tin, tin sau đợi tin trước xong; một lần bị từ chối không chặn lần sau
  { const real = globalThis.fetch, fine = reply, go = [], n = sent.length; globalThis.fetch = (u, o) => { assert.equal(o.keepalive, true); return new Promise(k => go.push(k)).then(() => real(u, o)); };
    const all = ['bypass', 'edits', 'plan'].map(mode => { Object.assign(r.cfg, { mode }); return backend.pick(r, { ...r.cfg }); }); await tick(); assert.equal(go.length, 1);
    reply = m => ({ t: 'err', req: m.req, message: 'Sai.' }); go[0](); await assert.rejects(all[0], /Sai\./); await tick(); assert.equal(go.length, 2); reply = fine;
    go[1](); await all[1]; await tick(); go[2](); await all[2]; globalThis.fetch = real;
    assert.deepEqual(sent.slice(n).map(m => [m.t, m.acct, m.card]), Array(3).fill(['pick', 'claude', 'd2'])); assert.deepEqual(sent.slice(n).map(m => m.cfg), ['bypass', 'edits', 'plan'].map(mode => ({ ...r.cfg, mode }))); }
  // daemon đã nhận mà câu trả lời bị mất: gửi lại đúng tin đó một lần. Lần hai cũng mất thì thôi; lần sau vẫn gửi được
  { const real = globalThis.fetch, n = sent.length; let cut = 1; globalThis.fetch = async (u, o) => { const a = await real(u, o); if (cut-- > 0) throw new TypeError('đứt'); return a; };
    await backend.pick(r, { ...r.cfg }); assert.deepEqual(sent.slice(n).map(m => [m.t, m.cfg.mode]), [['pick', r.cfg.mode], ['pick', r.cfg.mode]]);
    cut = 2; await assert.rejects(backend.pick(r, { ...r.cfg }), /Không gửi được/); assert.equal(sent.length, n + 4); await backend.pick(r, { ...r.cfg }); assert.equal(sent.length, n + 5); globalThis.fetch = real; }
  r.cfg = was; }

// xin quyền: trả lời gửi đúng ask; nhân vật gõ tiếp dù card đã chuyển working trước
got('update', { card: 'd2', patch: { status: 'wait' } });
got('ask', { acct: 'claude', ask: 'a1', card: 'd2', kind: 'perm', data: { tool: 'Write', command: 'x', change: { old: null, new: { text: 'a', more: 0 } } } });
assert.deepEqual([perm.tool, perm.command, perm.change.new.text], ['Write', 'x', 'a'], 'nội dung sẽ ghi tới được card');
r.status = 'working'; answer(true); await tick();
assert.deepEqual([sent.at(-1).t, sent.at(-1).acct, sent.at(-1).ask, sent.at(-1).value], ['answer', 'claude', 'a1', true]);
got('update', { card: 'd2', patch: { status: 'working' } });
assert.deepEqual(calls.at(-1), ['mood', 'type']);

// công cụ MCP: tham số và quyền "cả card" tới được thẻ, câu trả lời 'card' về nguyên vẹn
{ const mcp = { server: 'notes', tool: 'add', args: [{ k: 'a', v: { text: '<b>', more: 0 } }] };
  got('update', { card: 'd2', patch: { status: 'wait' } });
  got('ask', { acct: 'claude', ask: 'm1', card: 'd2', kind: 'perm', data: { tool: 'mcp__notes__add', command: 'notes · add', forCard: true, mcp } });
  assert.deepEqual([perm.mcp, perm.forCard], [mcp, true]);
  r.status = 'working'; answer('card'); await tick();
  assert.deepEqual([sent.at(-1).t, sent.at(-1).ask, sent.at(-1).value], ['answer', 'm1', 'card']);
  got('update', { card: 'd2', patch: { status: 'working' } });
  assert.deepEqual(calls.at(-1), ['mood', 'type']); }

// ảnh do công cụ trả về: tới đúng card, ảnh gốc xin từ daemon; không lấy được thì thôi, không gửi bản nhỏ
{ const n = sent.length, real = globalThis.fetch, asks = []; globalThis.fetch = async (u, o) => o ? real(u, o) : (asks.push(u), { ok: false });
  got('shot', { card: 'd2', id: 's1', tool: 'mcp__a__b' }); got('shot', { card: 'd2', id: null, tool: 'mcp__a__b', code: 'shot-big' }); got('shot', { card: 'lạ', id: 's2', tool: 'x' }); await tick(); calls.push(['mốc']); let hold; globalThis.fetch = u => { asks.push(u); return new Promise(ok => { hold = () => ok({ ok: false }); }); };
  for (const id of ['s3', 's4']) got('shot', { card: 'd2', id, tool: 'x' }); await tick(); assert.deepEqual(asks.splice(1), ['/shot/s3'], 'từng ảnh một'); hold(); await tick(); assert.deepEqual(asks.splice(1), ['/shot/s4']); hold(); await tick(); calls.length = calls.findIndex(c => c[0] === 'mốc');
  assert.deepEqual(calls.filter(c => c[0] === 'shot').map(c => [c[1], c[2]]), [[r, { id: 's1', tool: 'mcp__a__b', code: undefined }], [r, { id: null, tool: 'mcp__a__b', code: 'shot-big' }]]);
  assert.deepEqual([asks, sent.length, backend.shot('s1')], [['/shot/s1'], n, '/shot/s1']); globalThis.fetch = real; }

// câu hỏi lựa chọn và kế hoạch: đúng dữ liệu tới bàn, đúng giá trị về daemon
for (const [kind, data, value] of [['choice', { question: 'Màu?', options: [{ label: 'Đỏ', hint: '' }], multi: true, at: '1/2' }, ['Đỏ']], ['choice', { question: 'q', options: [], multi: false, at: undefined }, null], ['plan', { plan: '# A' }, { ok: false, note: 'sửa' }]]) {
  got('update', { card: 'd2', patch: { status: 'wait' } });
  got('ask', { acct: 'claude', ask: 'q-' + kind, card: 'd2', kind, data });
  assert.deepEqual(perm, data); answer(value); await tick();
  assert.deepEqual([sent.at(-1).t, sent.at(-1).ask, sent.at(-1).value], ['answer', 'q-' + kind, value]);
  got('update', { card: 'd2', patch: { status: 'working' } });
}
got('ask', { acct: 'claude', ask: 'lạ', card: 'd2', kind: 'khác', data: {} }); assert.match(warns.pop(), /khác/);

// dừng thì không ăn mừng, xong thật thì có
got('update', { card: 'd2', patch: { status: 'done', busy: null } });
assert.ok(!calls.some(c => c[0] === 'celebrate'));
got('update', { card: 'd2', patch: { status: 'working' } });
got('update', { card: 'd2', patch: { status: 'done', body: 'x' } });
assert.ok(calls.some(c => c[0] === 'celebrate'));

// nén ngữ cảnh: mã thành lời ở đây, sự kiện tới đúng card; xong thì không ăn mừng vì chẳng có câu trả lời nào. Bị từ chối thì có lời
{ const n = calls.filter(c => c[0] === 'celebrate').length, turns = [...r.turns];
  got('turn', { card: 'd2', id: 'nén', text: '/compact' }); got('update', { card: 'd2', patch: { status: 'working', busy: 'compacting' } }); assert.equal(r.busy, 'đang nén ngữ cảnh…');
  got('compact', { card: 'd2', state: 'done', auto: false }); got('compact', { card: 'lạ', state: 'done', auto: false });
  assert.deepEqual(calls.filter(c => c[0] === 'compact'), [['compact', r, { state: 'done', auto: false }]]);
  got('update', { card: 'd2', patch: { status: 'done', busy: null, body: '' } }); assert.equal(calls.filter(c => c[0] === 'celebrate').length, n);
  // lượt thường không có chữ nào (Claude chỉ gọi công cụ), kể cả khi Claude tự nén giữa chừng: vẫn ăn mừng
  got('turn', { card: 'd2', id: 'im', text: 'làm đi' }); got('update', { card: 'd2', patch: { status: 'working' } }); got('compact', { card: 'd2', state: 'done', auto: true });
  got('update', { card: 'd2', patch: { status: 'done', busy: null, body: '' } }); assert.equal(calls.filter(c => c[0] === 'celebrate').length, n + 1);
  const was = reply; reply = m => ({ t: 'err', req: m.req, message: 'compact-none', code: 'compact-none' });
  await assert.rejects(backend.prompt(r, '/compact', desk, {}, 'u8'), e => e.message === SAY['compact-none']); reply = was; r.turns = turns; }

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

// file đính kèm: tải lên kèm tab và tên; câu hỏi mang id; lượt đầu của card mới nhận lại đúng file; lỗi có mã thì lời do giao diện chọn
const F = { name: 'ảnh 1.png' };
assert.deepEqual(await backend.upload(F, B), { id: 'b1', kind: 'image', size: 1 });
assert.deepEqual([blobs[0].method, blobs[0].headers, blobs[0].body], ['POST', { 'dp-acct': B, 'dp-name': encodeURIComponent('ảnh 1.png') }, F]);
for (const c of ['att-too-big', 'att-huge', 'att-full', 'att-offline', 'att-tab']) {
  blobReply = () => [415, { t: 'err', req: null, message: c, code: c }];
  await assert.rejects(backend.upload(F, B), e => e.code === c && e.message === SAY[c]);
}
{ // file lớn: qua XMLHttpRequest để có tiến độ, cùng header, cùng cách đọc lỗi
  let x; const ticks = [], big = { name: 'a b.zip', size: 6 * 1024 * 1024 }, n = blobs.length;
  globalThis.XMLHttpRequest = class { constructor() { x = this; this.h = {}; this.upload = {}; } open(...a) { this.at = a; } setRequestHeader(k, v) { this.h[k] = v; } send(b) { this.body = b; } };
  let p = backend.upload(big, B, t => ticks.push(t));
  assert.deepEqual([x.at, x.h, x.body, blobs.length], [['POST', '/blob'], { 'dp-acct': B, 'dp-name': 'a%20b.zip' }, big, n]);
  x.upload.onprogress({ loaded: 1, total: 4 }); Object.assign(x, { status: 200, responseText: '{"id":"z","kind":"other","size":1}' }).onload();
  assert.deepEqual([(await p).id, ticks], ['z', [.25]]);
  p = backend.upload(big, B, () => {}); Object.assign(x, { status: 507, responseText: '{"t":"err","code":"att-disk"}' }).onload();
  await assert.rejects(p, e => e.code === 'att-disk' && e.message === SAY['att-disk']);
  p = backend.upload(big, B, () => {}); x.onerror(); await assert.rejects(p, /Không gửi được/);
}
const A = [{ id: 'b1', name: 'ảnh 1.png' }];
await backend.ask('xem', desk, {}, 'claude', A);
assert.deepEqual(sent.at(-1).atts, ['b1']);
got('root', { acct: 'claude', msg: 'm', id: 'd9', data: { type: 'work' } });
got('turn', { card: 'd9', id: sent.at(-1).msg, text: 'xem' });
assert.equal(calls.filter(c => c[0] === 'turn').at(-1)[2].atts, A);
await backend.prompt(r, 'nữa', desk, {}, 'u9', A); assert.deepEqual(sent.at(-1).atts, ['b1']);
await backend.prompt(r, 'nữa', desk, {}, 'u9'); assert.deepEqual(sent.at(-1).atts, []);
await backend.retry(r, desk, {}, A); assert.deepEqual([sent.at(-1).t, sent.at(-1).atts], ['retry', ['b1']]);
reply = m => ({ t: 'err', req: m.req, message: 'att-gone', code: 'att-gone' });
await assert.rejects(backend.prompt(r, 'nữa', desk, {}, 'u9', A), e => e.code === 'att-gone' && e.message === SAY['att-gone']);
reply = m => ({ t: 'ok', req: m.req });
live.delete([...live].at(-1)); got('update', { card: 'd2', patch: {} });

// bị từ chối: ask, prompt, retry, split đều báo lý do cho giao diện, card giữ nguyên trạng thái
const ok = m => ({ t: 'ok', req: m.req }), no = m => ({ t: 'err', req: m.req, message: 'Sai.' });
got('update', { card: 'd2', patch: { status: 'done' } });
reply = no;
await assert.rejects(backend.ask('q', desk, {}, 'claude'), /Sai\./);
await assert.rejects(backend.prompt(r, 'q', desk, {}, 'u4'), /Sai\./);
await assert.rejects(backend.retry(r, desk, {}), /Sai\./);
await assert.rejects(backend.split(r, { turn: 'u1', items: [] }, desk), /Sai\./);
assert.deepEqual([r.status, r.error], ['stopped', undefined]); // lượt u1 chưa có câu trả lời mà đã `done`: bị dừng
reply = ok; await backend.retry(r, desk, {});
assert.equal(sent.at(-1).t, 'retry');

// hai quyết định trên một card: trả lời đúng id của từng cái
for (const [ask, v] of [['a2', true], ['a3', false]]) {
  got('update', { card: 'd2', patch: { status: 'wait' } });
  got('ask', { acct: 'claude', ask, card: 'd2', kind: 'perm', data: { tool: 'Bash', command: ask } });
  answer(v); await tick();
  assert.deepEqual([sent.at(-1).ask, sent.at(-1).value], [ask, v]);
}

// tài liệu: tới đúng card, chỉ những trường đã hẹn; card đã đóng thì bỏ qua
desk.attach = (c, d) => calls.push(['attach', c, d]);
got('attach', { card: 'd2', id: 'docs/a.md', kind: 'md', title: 'a.md', content: '# A', path: 'docs/a.md', quiet: false });
got('attach', { card: 'lạ', id: 'x', kind: 'md', title: 'x', content: 'x' });
assert.deepEqual(calls.filter(c => c[0] === 'attach'), [['attach', r, { id: 'docs/a.md', kind: 'md', title: 'a.md', content: '# A', path: 'docs/a.md' }]]);
// file card làm ra: cỡ và lúc sửa đi theo; địa chỉ mã hóa từng đoạn của đường dẫn, `at` đổi là địa chỉ đổi
const pic = { id: 'out/a b#.png', kind: 'image', title: 'a b#.png', content: '', path: 'out/a b#.png', size: 7, at: 5 };
got('attach', { card: 'd2', ...pic });
assert.deepEqual(calls.filter(c => c[0] === 'attach').at(-1), ['attach', r, pic]);
assert.equal(backend.made({ id: 'd2' }, 'biểu đồ/a b#?.png', 5), '/made/d2/bi%E1%BB%83u%20%C4%91%E1%BB%93/a%20b%23%3F.png?v=5');

// danh sách: tới đúng card, từ đó không gửi gì đi cho tới khi người dùng bấm
desk.list = (c, d) => calls.push(['list', c, d]); sent = [];
const rows = [{ title: '<img src=x onerror=1>', detail: '\u202Ex', ref: 'D-1' }, { title: 'B', detail: '', ref: '' }];
got('list', { card: 'd2', id: 'list:V', title: 'V', items: rows, la: 1 }); got('list', { card: 'lạ', id: 'x', title: 'x', items: [] });
assert.deepEqual(calls.filter(c => c[0] === 'list'), [['list', r, { id: 'list:V', title: 'V', items: rows }]]);
await backend.split(r, { turn: 'u1', items: [rows[0]] }, desk);
got('child', { id: 'd9', parent: 'd2', data: { type: 'work', status: 'todo', title: rows[0].title, ref: 'D-1', summary: rows[0].detail } }); await tick();
assert.deepEqual(sent.map(m => [m.t, m.turn, m.items]), [['split', 'u1', [rows[0]]]], 'tách ra không tự chạy gì');

// bàn thứ hai: hỏi gửi đúng tài khoản, card về đúng bàn, tin về card mang tài khoản của card
const W = B + '-d1';
await backend.ask('hỏi', desk, { folder: '/w' }, B);
assert.deepEqual([sent.at(-1).t, sent.at(-1).acct, backend.folders(B), backend.folders('claude')], ['ask', B, ['/w'], ['/y', '/x']]);
got('root', { acct: B, msg: 'm', id: W, data: { type: 'work', title: 'Hỏi', status: 'working' } });
const w = [...live].at(-1);
assert.equal(w.desk, B);
await backend.prompt(w, 'thêm', desk, {}, 'u7');
assert.deepEqual([sent.at(-1).acct, sent.at(-1).card], [B, W]);
backend.stop(w); await tick();
assert.deepEqual([sent.at(-1).t, sent.at(-1).acct, sent.at(-1).card], ['stop', B, W]);

// hai card ở hai tài khoản cùng có quyết định `a1`: câu trả lời tới đúng tài khoản của tin hỏi
for (const [acct, card] of [['claude', 'd2'], [B, W]]) {
  got('update', { card, patch: { status: 'wait' } });
  got('ask', { acct, ask: 'a1', card, kind: 'perm', data: { tool: 'Bash', command: 'x' } });
}
w.answer(true); await tick();
assert.deepEqual([sent.at(-1).t, sent.at(-1).acct, sent.at(-1).ask, sent.at(-1).value], ['answer', B, 'a1', true]);
r.answer(false); await tick();
assert.deepEqual([sent.at(-1).acct, sent.at(-1).ask, sent.at(-1).value], ['claude', 'a1', false]);

// mức dùng đi theo tài khoản trong `accounts`, không đụng tới trạng thái kết nối
two[0].limits = USED; got('accounts', { list: two });
assert.deepEqual([dl.map(a => a.limits), st.note], [[USED, null], 'Đã nối với DeskPocket']);

// vừa trả lời được ở tab còn ghi chưa đăng nhập: nhờ daemon hỏi lại đúng tài khoản đó, một lần
sent = [];
got('update', { card: 'd2', patch: { status: 'done', body: 'x' } });
got('update', { card: W, patch: { status: 'done', body: 'x' } }); got('update', { card: W, patch: { body: 'y' } }); await tick();
assert.deepEqual(sent.map(m => [m.t, m.acct]), [['acct-check', B]]);
// danh sách gửi lại vì mức dùng vừa đo, đăng nhập không đổi: không hỏi lại lần nữa; đăng nhập đổi thì lần sau lại được hỏi
const off = o => got('accounts', { list: [two[0], { ...two[1], ...o }] }), say = async () => { got('update', { card: W, patch: { body: 'z' } }); await tick(); return sent.length; };
off({ limits: USED }); assert.equal(await say(), 1);
off({ auth: true }); assert.equal(await say(), 1); off({ auth: false }); assert.equal(await say(), 2);
got('accounts', { list: [two[0], acct(B)] });
assert.deepEqual(dl.map(a => [a.auth, a.limits]), [[true, USED], [true, null]]);

// thêm tab: id lấy từ `ok`, chỉ xong khi danh sách đã có nó, dù `accounts` tới sau hay tới trước `ok`
let added = null;
reply = m => ({ t: 'ok', req: m.req, id: 'claude-a1' });
const adding = backend.desks.add('claude-a1').then(id => { added = id; }); await tick();
assert.deepEqual([sent.at(-1).t, sent.at(-1).inst, added], ['acct-add', 'claude-a1', null], 'chưa có trong danh sách thì chưa xong');
got('accounts', { list: [...two, acct('claude-a1')] }); await adding;
assert.equal(added, 'claude-a1');
reply = m => { got('accounts', { list: [...two, acct('claude-a1'), acct('claude-a2')] }); return { t: 'ok', req: m.req, id: 'claude-a2' }; };
assert.equal(await backend.desks.add('claude-a2'), 'claude-a2');
// các instance chưa mở: `list` trong thân `ok`
reply = m => ({ t: 'ok', req: m.req, list: ['claude-x', 'claude-y'] });
assert.deepEqual([await backend.desks.instances(), sent.at(-1).t], [['claude-x', 'claude-y'], 'acct-list']);
reply = ok; assert.deepEqual(await backend.desks.instances(), []);
assert.equal(backend.desks.logout, undefined, 'không còn đăng xuất');
// các lệnh còn lại: đúng tin, đúng tài khoản; bị từ chối thì báo lý do
reply = ok; sent = [];
await backend.desks.set(B, { name: 'Việc', color: 'mint' }); await backend.desks.login(B, 'console');
for (const k of ['cancel', 'check', 'remove']) await backend.desks[k](B);
assert.deepEqual(sent.map(({ req, ...m }) => m), [{ t: 'acct-set', acct: B, name: 'Việc', color: 'mint' }, { t: 'acct-login', acct: B, kind: 'console' },
  ...['cancel', 'check', 'remove'].map(k => ({ t: 'acct-' + k, acct: B }))]);
reply = no; await assert.rejects(backend.desks.remove('claude'), /Sai\./); await assert.rejects(backend.desks.add('claude-a3'), /Sai\./); await assert.rejects(backend.desks.instances(), /Sai\./);
// tab bị xóa: card của nó không còn nhận gì; card của tab khác còn nguyên
got('accounts', { list: [two[0]] });
assert.match(backend.blocked(w), /không còn ở DeskPocket/);
assert.deepEqual([dl.length, backend.blocked(r)], [1, null]);
got('accounts', { list: two });

// đứt mạng khi đang xin quyền: quyết định bị hủy, không gửi câu trả lời; card nói rõ và không mời Thử lại; câu chờ về ô gõ
r.queue = [{ id: 'u5', text: 'chờ' }]; root.status = 'done';
got('root', { acct: 'claude', msg: 'm', id: 'd9', data: { type: 'work', status: 'working' } }); const halt = [...live].at(-1);
got('turn', { card: 'd9', id: 'u7', text: 'việc' }); got('update', { card: 'd9', patch: { status: 'done' } }); // Dừng
enqueue(halt, { id: 'u8', text: 'Tiếp tục', auto: true });
got('update', { card: 'd2', patch: { status: 'wait' } });
got('ask', { acct: 'claude', ask: 'a4', card: 'd2', kind: 'perm', data: {} });
reply = m => ({ t: 'ok', req: m.req, id: 'claude-f' });
const hung = assert.rejects(backend.desks.add('claude-f'), /Mất kết nối/); await tick(); // tab mới chưa kịp về danh sách thì đứt: không treo mãi
sent = []; es.readyState = 0; es.onerror(); await tick();
await hung;
assert.deepEqual(dl.map(a => [a.id, a.limits]), [['claude', USED], [B, null]], 'mất kết nối: tab và mức dùng còn đó');
reply = ok;
assert.deepEqual([st.connected, r.status, r.retry, /giữa chừng/.test(r.error), sent.length, r.queue, root.status], [false, 'error', false, true, 0, [], 'done']);
assert.deepEqual([halt.status, halt.retry, halt.queue, halt.back], ['stopped', false, [], []], 'card đã dừng: vẫn là Đã dừng, không mời Tiếp tục, câu của nút không vào ô gõ');
assert.deepEqual(r.back.at(-1), 'chờ');
const cutN = losses[0][0];
assert.ok(cutN >= 1);
assert.deepEqual(losses, [[cutN, false]], 'mất kết nối: báo cho bàn đúng một lần, mọi card trong một lời gọi');
es.onerror(); await tick();
assert.equal(losses.length, 1, 'thử nối lại mà vẫn hỏng: không báo thêm');
welcome(); assert.ok(st.connected);
assert.match(backend.blocked(r), /không còn ở DeskPocket/, 'giao diện chặn trước khi xóa chữ đang gõ');
for (const f of [() => backend.retry(r, desk, {}), () => backend.prompt(r, 'q', desk, {}, 'u6'), () => backend.split(r, { turn: 'u1', items: [] }, desk), () => backend.pick(r)]) await assert.rejects(f, /không còn ở DeskPocket/);
assert.equal(sent.length, 0);
backend.files('/y'); await tick();
assert.equal(sent.at(-1).t, 'files', 'nối lại thì hỏi lại danh sách file');

// tab khác chiếm: đóng hẳn, chỉ nối lại khi bấm
got('root', { acct: 'claude', msg: 'm', id: 'd31', data: { type: 'work', status: 'working' } }); got('root', { acct: B, msg: 'm', id: 'd32', data: { type: 'work', status: 'wait' } });
const pair = [...live].slice(-2);
const old = es; got('bye', { reason: 'other-tab' });
assert.deepEqual([losses.at(-1), pair.map(c => c.status)], [[2, true], ['error', 'error']], 'tab khác chiếm: card vẫn thành lỗi, nhưng không báo');
assert.deepEqual([old.readyState, st.connected, st.action.label], [2, false, 'Dùng ở tab này']);
old.onerror(); await tick();
assert.equal(es, old, 'không tự nối lại');
st.action.run(); assert.ok(es !== old && st.connected === null);
welcome(); assert.ok(st.connected);

// bàn đã lưu: gỡ rồi dựng lại, card chỉ để xem; bố cục gửi đi khi đổi, và không bao giờ trước khi bàn về
const until = async (f, w) => { for (let i = 0; !f(); i++) { assert.ok(i < 400, 'chờ mãi: ' + w); await new Promise(r => setTimeout(r, 10)); } };
let look = { cards: {}, notes: [] }; const cleared = [], back = [], gone = [];
Object.assign(desk, {
  layout: () => structuredClone(look),
  clear(on, view) { cleared.push([on, view]); for (const c of [...live]) if (c.desk === on) live.delete(c); },
  returned: c => gone.push(c.id),
  restore(data, o) { if (data.bad) return null; const c = make({ ...data, desk: o.on, parent: o.parent, at: o.at }); back.push([c, o]); return c; },
});
backend.open(desk); reply = ok; sent = [];
await new Promise(r => setTimeout(r, 1100)); assert.ok(!sent.some(m => m.t === 'view'), 'chưa có `desk` thì chưa gửi bố cục');
const kept = { cards: { d1: { x: 1, y: 2 } }, notes: [{ x: 0, y: 0, text: 'n' }] };
const bring = (view = kept, note = null) => { got('desk', { acct: 'claude', view, note });
  got('restore', { acct: 'claude', id: 'd1', parent: null, data: { id: 'd1', type: 'work', status: 'stopped' } });
  got('restore', { acct: 'claude', id: 'd2', parent: 'd1', data: { id: 'd2', type: 'work', status: 'done' } });
  got('restore', { acct: 'claude', id: 'd3', parent: null, data: { bad: true } }); };
bring();
const [p1, k1] = back.map(b => b[0]);
assert.deepEqual([cleared, back.length, k1.parent, back[0][1].at, back[0][1].locked], [[['claude', kept]], 2, p1, { x: 1, y: 2 }, undefined]);
assert.match(warns.at(-1), /d3/, 'card không dựng được: bỏ riêng nó');
sent = [];
for (const f of [() => backend.retry(p1, desk, {}), () => backend.prompt(p1, 'q', desk, {}, 'u6'), () => backend.split(p1, { turn: 'u1', items: [] }, desk)]) await f();
assert.deepEqual([backend.blocked(k1), sent.map(m => [m.t, m.card])], [null, [['retry', 'd1'], ['prompt', 'd1'], ['split', 'd1']]], 'card dựng lại hỏi tiếp được');
// mã về card thành lời: thư mục không còn thì chặn; session đã bị dọn thì vẫn hỏi được
got('restore', { acct: 'claude', id: 'd8', parent: null, code: 'folder-gone', data: { id: 'd8', type: 'work', status: 'done' } });
got('restore', { acct: 'claude', id: 'd9', parent: null, data: { id: 'd9', type: 'work', status: 'error', error: 'session-gone', turns: [{ error: 'session-gone' }, { error: 'constructor' }] } });
{ const [[c8, o8], [c9]] = back.splice(2); sent = [];
  assert.match(o8.locked, /Thư mục/); assert.equal(backend.blocked(c8), o8.locked); await assert.rejects(backend.prompt(c8, 'q', desk, {}, 'u7'), /Thư mục/); assert.equal(sent.length, 0);
  assert.match(c9.error, /cuộc trò chuyện mới/); assert.deepEqual([c9.turns[0].error, c9.turns[1].error, backend.blocked(c9)], [c9.error, 'constructor', null]);
  got('update', { acct: 'claude', card: 'd9', patch: { status: 'error', error: 'deny-big' } }); assert.match(c9.error, /200 luật/); got('update', { acct: 'claude', card: 'd9', patch: { status: 'error', error: 'deny-big-apart' } }); assert.match(c9.error, /không bật bản riêng/);
  got('update', { acct: 'claude', card: 'd9', patch: { status: 'error', error: 'session-gone' } }); assert.match(c9.error, /cuộc trò chuyện mới/);
  for (const c of [c8, c9]) live.delete(c); }
// phiên Claude Code: danh sách như daemon gửi; card về trước hay sau câu trả lời đều được đưa vào tầm nhìn đúng một lần; bị từ chối thì có lời
{ const it = { id: 'p1', name: 'n', folder: '/x', at: 1, status: null }, land = id => got('restore', { acct: 'claude', id, parent: null, data: { id, type: 'work', status: 'done' } });
  reply = m => ({ t: 'ok', req: m.req, list: [it] }); assert.deepEqual([await backend.terminal.list('claude'), sent.at(-1).t, sent.at(-1).acct], [[it], 'term-list', 'claude']);
  reply = m => { land('d10'); return { t: 'ok', req: m.req, id: 'd10' }; }; await backend.terminal.open('claude', 'p1', { model: 'opus' }); assert.deepEqual([gone, sent.at(-1).session, sent.at(-1).cfg], [['d10'], 'p1', { model: 'opus' }]);
  reply = m => ({ t: 'ok', req: m.req, id: 'd11' }); await backend.terminal.open('claude', 'p1', {}); assert.deepEqual(gone, ['d10']); land('d11'); assert.deepEqual(gone, ['d10', 'd11']);
  reply = m => ({ t: 'err', req: m.req, message: 'term-gone', code: 'term-gone' }); await assert.rejects(backend.terminal.open('claude', 'p1', {}), /không còn nữa/);
  reply = ok; gone.length = 0; sent = []; for (const [c] of back.splice(2)) live.delete(c); }
look = { cards: { d1: { x: 5 } }, notes: [] };
await until(() => sent.some(m => m.t === 'view'), 'bố cục'); assert.deepEqual([sent.at(-1).acct, sent.at(-1).view], ['claude', look]);
await new Promise(r => setTimeout(r, 1100)); assert.equal(sent.filter(m => m.t === 'view').length, 1, 'không đổi thì không gửi lại');
look.notes.push({ x: 0, y: 0, text: 'dài' }); reply = m => ({ t: 'err', req: m.req, message: 'view-too-big', code: 'view-too-big' });
await until(() => dl.find(a => a.id === 'claude').saved === 'view-too-big', 'lời báo');
reply = ok; look.notes.pop(); await until(() => dl.find(a => a.id === 'claude').saved === null, 'hết báo');
// đứt mạng rồi nối lại: bố cục ở trang này mới hơn; tab khác chiếm rồi lấy lại: bản của daemon mới hơn
es.readyState = 0; es.onerror(); welcome(); bring();
assert.deepEqual([cleared.at(-1)[1].cards, [...live].filter(c => c.desk === 'claude').length], [{ d1: { x: 5 } }, 2], 'nối lại không nhân đôi');
got('bye', { reason: 'other-tab' });
{ const n = sent.length; await assert.rejects(backend.browse('/nha'), /đang mở ở tab khác/); assert.equal(sent.length, n, 'tab khác đã chiếm: không gửi gì, không chờ câu trả lời sẽ sang tab kia'); } // 28/12: hộp chọn thư mục đứng ở "Đang mở…"
st.action.run(); welcome(); bring(kept, 'corrupt');
assert.deepEqual([cleared.at(-1)[1], dl.find(a => a.id === 'claude').saved], [kept, 'corrupt']);
backend.desks.seen('claude'); assert.equal(dl.find(a => a.id === 'claude').saved, null);
// đã bấm "Đã hiểu" thì nối lại không nhắc nữa; lời chưa đọc thì ở lại
{ const saved = () => dl.find(a => a.id === 'claude').saved;
  bring(kept, 'corrupt'); assert.equal(saved(), null, 'đã hiểu'); bring(kept, 'newer'); bring(); assert.equal(saved(), 'newer', 'chưa đọc'); backend.desks.seen('claude'); }
// lần gửi bố cục bị rớt thì gửi lại; id lạ thì bỏ tin
{ const n = () => sent.filter(m => m.t === 'view').length; let drop = true; await new Promise(r => setTimeout(r, 1100));
  sent = []; look.notes.push({ x: 1, y: 1, text: 'rớt' }); reply = m => { if (m.t === 'view' && drop) { drop = false; throw new Error('mạng'); } return ok(m); };
  await until(() => n() >= 2, 'gửi lại bố cục'); reply = ok; await new Promise(r => setTimeout(r, 1100)); assert.equal(n(), 2);
  const c = live.size; for (const id of ['"><img>', 'c1', 'd' + '1'.repeat(16)]) { got('root', { acct: 'claude', msg: 'm', id, data: { type: 'work' } }); assert.match(warns.at(-1), /id lạ/); } assert.equal(live.size, c); look.notes.pop(); }
got('desk', { acct: 'claude', view: { cards: 'x' }, note: null }); assert.deepEqual(cleared.at(-1)[1].notes, [], 'bố cục hỏng không làm hỏng bàn');
// đóng card cũ vẫn báo cho daemon; lời ghi quyết định đi cùng câu trả lời
bring(); backend.close(back.at(-2)[0]); await tick(); assert.deepEqual([sent.at(-1).t, sent.at(-1).card], ['close', 'd1']);
// kho "Đã đóng": close trả id mục; danh sách theo bàn; mở lại dùng chỗ gửi kèm và đưa gốc nhánh vào tầm nhìn; bị từ chối thì có lời
{ const lists = []; backend.closed.on((on, l) => lists.push([on, l.length]));
  bring(); reply = m => ({ t: 'ok', req: m.req, id: 'd1' }); assert.equal(await backend.close(back.at(-2)[0]), 'd1'); reply = ok; bring(); assert.equal(await backend.close(back.at(-2)[0]), null, 'nhánh trống'); assert.equal(await backend.close({}), null, 'ghi chú: daemon không biết');
  got('closed', { acct: B, list: [{ id: 'x' }] }); assert.deepEqual(lists.at(-1), [B, 1]); let late; backend.closed.on((on, l) => { late = [on, l.length]; }); assert.deepEqual(late, [B, 1], 'nghe muộn vẫn nhận');
  await backend.closed.reopen('claude', 'd50'); assert.deepEqual([sent.at(-1).t, sent.at(-1).acct, sent.at(-1).item], ['reopen', 'claude', 'd50']);
  const data = id => ({ id, type: 'work', status: 'done', turns: [] }), n = back.length;
  got('restore', { acct: 'claude', id: 'd50', parent: null, at: { x: 3, y: 4 }, data: data('d50') }); got('restore', { acct: 'claude', id: 'd51', parent: 'd50', at: { x: 'lạ' }, data: data('d51') });
  got('closed', { acct: 'claude', list: [{ id: 'd50' }] }); got('closed', { acct: B, list: [] }); assert.deepEqual(gone, [], 'mục còn trong kho, hay tin của tab khác: chưa phải lúc');
  got('closed', { acct: 'claude', list: [] }); got('closed', { acct: 'claude', list: [] }); assert.deepEqual([back.length - n, back.at(-2)[1].at, back.at(-1)[1].at, gone], [2, { x: 3, y: 4 }, undefined, ['d50']]);
  await backend.closed.reopen('claude', 'd60'); got('restore', { acct: 'claude', id: 'd60', parent: null, data: { bad: true } }); got('closed', { acct: 'claude', list: [] }); got('restore', { acct: 'claude', id: 'd60', parent: null, data: data('d60') }); got('closed', { acct: 'claude', list: [] }); assert.deepEqual(gone, ['d50'], 'gốc hỏng: thôi chờ nó');
  // kho và bàn mỗi bên một mã, không che nhau; đã đọc thì nối lại không nhắc
  const me = () => dl.find(a => a.id === 'claude'), codes = () => [me().saved, me().savedClosed]; got('desk', { acct: 'claude', view: kept, note: 'unread' }); got('closed', { acct: 'claude', list: [], note: 'closed-unread' }); assert.deepEqual(codes(), ['unread', 'closed-unread']);
  got('closed', { acct: 'claude', list: [] }); assert.equal(me().savedClosed, 'closed-unread'); backend.desks.seen('claude'); got('closed', { acct: 'claude', list: [], note: 'closed-unread' }); assert.deepEqual(codes(), [null, null]);
  // mã về file kho đi kèm danh sách, kể cả khi lời báo đã đọc: khung cần nó để không coi việc đã cất là mất (src/groups.js)
  { let n = 0; backend.closed.on((on, l, note) => { n = note; }); got('closed', { acct: 'claude', list: [], note: 'closed-unread' }); assert.equal(n, 'closed-unread', 'tab này đã đọc lời báo ở trên: mã vẫn tới'); got('closed', { acct: 'claude', list: [] }); assert.equal(n, null); }
  // chữ để tìm trong kho: trả nguyên danh sách; bị từ chối thì Promise hỏng, trang tự tìm theo tên
  reply = m => ({ t: 'ok', req: m.req, list: [{ id: 'd1', texts: ['a'] }] }); assert.deepEqual([await backend.closed.texts(B), sent.at(-1).t, sent.at(-1).acct], [[{ id: 'd1', texts: ['a'] }], 'closed-texts', B]);
  reply = m => ({ t: 'err', req: m.req, message: 'x' }); await assert.rejects(backend.closed.texts(B)); reply = ok;
  { const real = globalThis.fetch; globalThis.fetch = async () => { throw new TypeError('mất mạng'); }; await assert.rejects(backend.closed.texts(B), /Không gửi được/); globalThis.fetch = real; }
  // không cất được thì từ chối: card ở lại bàn
  bring(); reply = m => ({ t: 'err', req: m.req, message: 'closed-shut', code: 'closed-shut' }); await assert.rejects(backend.close(back.at(-2)[0]), /vẫn ở trên bàn/); reply = ok;
  await backend.closed.forget('claude', null); assert.deepEqual([sent.at(-1).t, sent.at(-1).item], ['forget', null]);
  reply = m => ({ t: 'err', req: m.req, message: 'closed-gone', code: 'closed-gone' }); await assert.rejects(backend.closed.reopen('claude', 'd9'), /không còn trong Đã đóng/); reply = ok;
  const c = back.at(-2)[0]; es.readyState = 0; es.onerror(); await assert.rejects(backend.close({ ...c, type: 'work' }), /mất kết nối/); assert.equal(await backend.close({ type: 'note' }), null); welcome(); bring(); }
{ let say; desk.permission = (c, d, told) => new Promise(r => { say = v => { told('Bạn đã cho phép'); r(v); }; });
  got('root', { acct: 'claude', msg: 'm', id: 'd7', data: { type: 'work', status: 'wait' } }); assert.equal([...live].at(-1).id, 'd7');
  got('ask', { acct: 'claude', ask: 'a7', card: 'd7', kind: 'perm', data: {} }); say(true); await tick();
  const a = sent.findLast(m => m.t === 'answer'); assert.deepEqual([a.ask, a.value, a.note], ['a7', true, 'Bạn đã cho phép']); }

// server không phải daemon: tự thử lại mà không nhấp nháy sang "đang nối"
const later = globalThis.setTimeout; let again;
globalThis.setTimeout = (f, ms) => ms === 3000 ? void (again = f) : later(f, ms);
const seen = []; backend.onStatus(s => { st = s; seen.push(s.connected); });
code = 404; es.readyState = 2; await es.onerror(); again();
assert.ok(!seen.includes(null) && st.connected === false);

// khác phiên bản, token cũ: đóng và mời tải lại
got('welcome', { version: 99, accounts: [] });
assert.deepEqual([es.readyState, st.connected, st.action.label], [2, false, 'Tải lại trang']);
code = 200; await assert.doesNotReject(backend.ask('q', desk, {}));
code = 401; await assert.rejects(backend.ask('q', desk, {}));
assert.match(st.note, /khởi động lại/);

console.log('bridge: ok');
process.exit(0);
