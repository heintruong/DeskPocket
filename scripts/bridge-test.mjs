#!/usr/bin/env node
// Checks src/bridge.js against a fake daemon and a fake desk: node scripts/bridge-test.mjs
import assert from 'node:assert/strict';
import { APART_CODES, CARD_CODES, VERSION } from '../src/wire.js';
import { begin, enqueue, repick, settle, unqueue } from '../src/turns.js';

const tick = () => new Promise(r => setTimeout(r));
let es, sent = [], code = 200, reply = m => ({ t: 'ok', req: m.req });
globalThis.EventSource = class { static CLOSED = 2; constructor() { es = this; this.readyState = 1; } close() { this.readyState = 2; } };
const heads = []; // header của mỗi tin
let blobReply = () => [200, { id: 'b1', kind: 'image', size: 1 }]; const blobs = [];
let fileCode = 200; // mã của một file tĩnh: 401 là thiết bị đã bị gỡ
globalThis.fetch = async (url, o) => { if (url === '/src/wire.js') return { status: fileCode }; if (url === '/blob') { blobs.push(o); const [status, m] = blobReply(); return { status, json: async () => m }; } const m = JSON.parse(o.body); sent.push(m); heads.push(o.headers); return { status: code, json: async () => reply(m) }; };
const warns = []; console.warn = s => warns.push(s);
const got = (t, f) => es.onmessage({ data: JSON.stringify({ t, ...f }) });
const calls = [], live = new Set(), focused = [], quiet = []; let losses = 0;
let answer, cancel, perm, again; // answer: bạn trả lời · cancel: hộp hỏi khép lại mà không ai trả lời
const make = d => { const c = { queue: [], ...d }; live.add(c); return c; };
const desk = {
  root: ({ quiet: q, ...d }, on) => { quiet.push(q); return make({ ...d, desk: on }); }, child: (p, d, o) => { quiet.push(o.quiet); return make({ ...d, desk: p.desk }); }, alive: c => live.has(c), focus: c => focused.push(c.id),
  // như desk thật: hết chờ thì hủy quyết định
  update: (c, p) => { if (p.status && p.status !== 'wait') cancel?.(); Object.assign(c, p); settle(c, p); },
  lost() { losses++; },
  shot: (c, s) => calls.push(['shot', c, s]), log: (c, l) => calls.push(['log', l]), stream: (c, t) => calls.push(['stream', t]),
  compact: (c, x) => { calls.push(['compact', c, x]); c.turns?.at(-1)?.events.push({ k: 'compact', ...x }); }, watch: (c, x) => calls.push(['watch', c, x]), mood: (c, s) => calls.push(['mood', s]), celebrate: () => calls.push(['celebrate']),
  turn: (c, t) => { calls.push(['turn', c, t]); begin(c, t); }, unsent: (c, id) => { calls.push(['unsent', c, ...id ? [id] : []]); (c.back ??= []).push(...unqueue(c, id).map(q => q.text)); },
};
for (const k of ['permission', 'choose', 'approve']) desk[k] = (c, d, told, more) => new Promise(r => { answer = c.answer = v => { told('lời'); r(v); }; cancel = () => r(false); perm = d; again = more; });
const { SAY } = await import('../src/attach.js');
const { backend } = await import('../src/bridge.js');
let st; backend.onStatus(s => { st = s; });
let dl = null; backend.desks.on(l => { dl = l; });
const B = 'claude-worker'; // tài khoản thứ hai: card của nó có tiền tố `<id>-`
const acct = (id, o) => ({ id, name: id, color: 'peri', main: id === 'claude', auth: true, email: 'a@b.c', plan: 'Max', models: [], folders: ['/x'], limits: null, login: null, error: null, ...o });
const CF = { model: 'opus', effort: 'low', mode: 'ask', folder: null }; // cấu hình mà daemon giữ cho card
const USED = { at: 1, windows: [{ kind: 'five_hour', name: null, used: 42, resets: 2, hit: false }] };
const two = [acct('claude'), acct(B, { auth: false, email: null, folders: [] })];
const ME = 'trang-này', welcome = f => got('welcome', { version: VERSION, page: ME, accounts: two, auto: null, ...f });
assert.equal(backend.extDir(), null, 'chưa nối: chưa biết thư mục của tiện ích');
assert.deepEqual([st.connected, dl, backend.folders('claude')], [null, null, []], 'chưa nối: chưa có danh sách tài khoản');
welcome(); await backend.ready;
welcome({ ext: '/dp/extension' }); assert.equal(backend.extDir(), '/dp/extension'); welcome(); assert.equal(backend.extDir(), null, 'daemon không nói thì không đoán');
assert.deepEqual([st, dl.map(a => [a.id, a.auth, a.limits])], [{ connected: true, note: 'Đã nối với DeskPocket', action: null }, [['claude', true, null], [B, false, null]]]);

// công tắc tự cho phép: trang đầu tiên thì mỗi lần nối nói của mình, kể cả khi tắt, vì daemon không nhớ; đổi thì báo ngay; đang có trang khác thì theo điều đang áp dụng
const autos = () => sent.filter(m => m.t === 'auto').map(m => [m.cmd, m.mcp]), told = []; backend.onAuto(a => told.push(a));
assert.deepEqual(autos().at(-1), [false, false]); await backend.setAuto({ cmd: true, mcp: false }); assert.deepEqual(autos().at(-1), [true, false]);
sent = []; welcome(); assert.deepEqual(autos(), [[true, false]]); welcome({ auto: { cmd: false, mcp: true } }); assert.deepEqual([autos().length, told], [1, [{ cmd: false, mcp: true }]]);
welcome(); assert.deepEqual(autos().at(-1), [false, true], 'về lại một mình: nói điều vừa theo'); await backend.setAuto({ cmd: false }); assert.deepEqual(autos().at(-1), [false, false]);
{ // daemon đang giữ `auto` từ trước lúc trang này vào: theo nó, không ghi đè. Bạn đổi trong lúc mất kết nối thì điều bạn vừa chọn thắng, và chỉ lần nối lại đó
  sent = []; told.length = 0; welcome({ auto: { cmd: true, mcp: false } }); assert.deepEqual([autos(), told], [[], [{ cmd: true, mcp: false }]]);
  es.onerror(); await tick(); assert.equal(st.connected, false); await backend.setAuto({ cmd: false, mcp: false }); assert.deepEqual(autos(), [], 'chưa gửi được');
  told.length = 0; welcome({ auto: { cmd: true, mcp: false } }); await tick(); assert.deepEqual([autos(), told], [[[false, false]], []], 'không bị bật lại');
  welcome({ auto: { cmd: true, mcp: false } }); assert.deepEqual([autos().length, told], [1, [{ cmd: true, mcp: false }]], 'daemon đã nhận: từ đây lại theo nó'); await backend.setAuto({ cmd: false, mcp: false });
}
{ // cài đặt thông báo: gửi khi có, khi đổi, và mỗi lần nối vào; không đổi thì thôi; bị từ chối (ở thiết bị khác) thì im
  const news = () => sent.filter(m => m.t === 'notify').map(({ req, t, ...m }) => m), n = { on: true, kinds: { need: true, error: true, done: false }, say: { need: 'a', error: 'b', done: 'c' } };
  sent = []; welcome(); assert.deepEqual(news(), [], 'giao diện chưa nói gì'); backend.setNotify(n); backend.setNotify({ ...n }); assert.deepEqual(news(), [n]); welcome(); assert.deepEqual(news(), [n, n]);
  es.onerror(); await tick(); backend.setNotify({ ...n, on: false }); assert.equal(news().length, 2, 'chưa nối'); reply = m => ({ t: 'err', req: m.req, code: 'remote-local' }); welcome({ auto: { cmd: false, mcp: false } }); await tick(); assert.deepEqual(news().at(-1), { ...n, on: false }); reply = m => ({ t: 'ok', req: m.req });
}
assert.ok(heads.slice(1).every(h => h['dp-page'] === ME), 'mọi tin mang mã của trang');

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
got('root', { cfg: CF, acct: 'claude', id: 'd1', data: { type: 'work', title: 'Hỏi', status: 'working' } });
got('child', { cfg: CF, id: 'd2', parent: 'd1', data: { type: 'work', status: 'todo', meta: 'Nhánh từ: Hỏi', cfg: 'lạ' } });
const [root, r] = live;
assert.deepEqual([root.type, r.cfg, root.desk], ['work', CF, 'claude'], 'trường ngoài CARD_FIELDS bị bỏ; `cfg` là của daemon');
// chỉ trang đã yêu cầu mới trượt camera tới card mới
assert.deepEqual([focused, quiet], [[], [true, true]]); got('root', { cfg: CF, acct: 'claude', id: 'd3', by: ME, data: { type: 'work' } }); got('child', { cfg: CF, id: 'd4', parent: 'd3', by: ME, data: { type: 'work' } });
got('child', { cfg: CF, id: 'd5', parent: 'd3', by: 'trang-kia', data: { type: 'work' } }); assert.deepEqual([focused, quiet.slice(2)], [['d3', 'd4'], [false, false, true]]);
for (const c of [...live].slice(2)) live.delete(c);
// bản riêng: thư mục trong `cfg` của tin `root` là chỗ của bản sao, và card có `apart`; mã nào cũng có lời cho người dùng
{ const apart = { from: '/y', branch: 'deskpocket/x', dirty: 1 };
  const cfg = { model: 'haiku', effort: 'low', mode: 'ask', folder: '/y' };
  await backend.ask('hỏi', desk, { ...cfg, apart: true }, 'claude');
  got('root', { acct: 'claude', id: 'd90', by: ME, cfg: { ...cfg, folder: '/wt/y' }, data: { type: 'work', status: 'working', apart } });
  const c = [...live].at(-1); assert.deepEqual([c.apart, c.cfg, root.apart], [apart, { ...cfg, folder: '/wt/y' }, undefined], '`cfg.apart` chỉ của câu đầu, không ở lại card'); focused.pop(); quiet.pop();
  // `/clear` ở card đó: hỏi ở chính chỗ của bản riêng, chỗ ấy không phải thư mục bạn đã chọn
  await backend.ask('mới', desk, c.cfg, 'claude');
  assert.deepEqual([backend.folders('claude').includes('/y'), backend.folders('claude').includes('/wt/y')], [true, false]); live.delete(c);
  const was = reply;
  for (const code of [...APART_CODES, ...CARD_CODES]) { reply = m => ({ t: 'err', req: m.req, message: code, code }); await assert.rejects(backend.ask('hỏi', desk, { folder: '/z', apart: true }, 'claude'), e => e.code === code && e.message !== code, code); }
  reply = was; assert.ok(!backend.folders('claude').includes('/z'), 'bị từ chối thì không vào thư mục gần đây'); }

// card mới mang cấu hình daemon đang giữ, không lấy mặc định của bàn: nếu không, câu thứ hai có thể chạy ở chế độ quyền khác
{ const cfg = { model: 'haiku', mode: 'ask', effort: 'low', folder: null }; got('root', { acct: 'claude', id: 'd90', cfg, data: { type: 'work', status: 'working', cfg: 'lạ' } });
  const c = [...live].at(-1); assert.deepEqual([c.id, c.cfg], ['d90', cfg]); live.delete(c); quiet.pop();
  const k = live.size, w = warns.length; got('root', { acct: 'claude', id: 'd91', data: { type: 'work' } }); assert.deepEqual([live.size, warns.length], [k, w + 1], 'thiếu `cfg` thì báo, không lặng lẽ lấy mặc định của bàn'); warns.pop(); }

// lượt: `turn` tới đúng card; `unsent` trả câu chưa đọc về đúng card
got('turn', { card: 'd2', id: 'u1', text: 'câu', atts: [] }); got('turn', { card: 'lạ', id: 'u2', text: 'x', atts: [] });
assert.deepEqual(calls.filter(c => c[0] === 'turn'), [['turn', r, { id: 'u1', text: 'câu', atts: [] }]]);
got('unsent', { card: 'd1' });
assert.deepEqual(calls.at(-1), ['unsent', root]); got('unsent', { card: 'd1', id: 'q1' }); assert.deepEqual(calls.at(-1), ['unsent', root, 'q1'], '`id`: chỉ câu đó');

// card đang chạy vẫn nhận câu mới, kèm id của câu; rẽ nhánh gửi đúng lượt
got('update', { card: 'd2', patch: { status: 'working' } });
await backend.prompt(r, 'gõ thêm', desk, { model: 'haiku' }, 'u3');
assert.deepEqual([sent.at(-1).t, sent.at(-1).acct, sent.at(-1).card, sent.at(-1).text, sent.at(-1).msg], ['prompt', 'claude', 'd2', 'gõ thêm', 'u3']);
assert.equal(backend.blocked(r), null);
await backend.split(r, { turn: 'u1', items: [] }, desk);
assert.deepEqual([sent.at(-1).t, sent.at(-1).card, sent.at(-1).turn, sent.at(-1).items], ['split', 'd2', 'u1', []]);
// chip vừa đổi mà chưa gửi câu nào
{ const was = r.cfg; r.cfg = { model: 'haiku', mode: 'ask', effort: 'low', folder: null };
  // đổi chip: gửi ngay đúng phần vừa đổi; đổi liên tiếp thì lần lượt từng tin, tin sau đợi tin trước xong; một lần bị từ chối không chặn lần sau
  { const real = globalThis.fetch, fine = reply, go = [], n = sent.length; globalThis.fetch = (u, o) => { assert.equal(o.keepalive, true); return new Promise(k => go.push(k)).then(() => real(u, o)); };
    const all = ['bypass', 'edits', 'plan'].map(mode => { Object.assign(r.cfg, { mode }); return backend.pick(r, { mode }); }); await tick(); assert.equal(go.length, 1);
    reply = m => ({ t: 'err', req: m.req, message: 'Sai.' }); go[0](); await assert.rejects(all[0], /Sai\./); await tick(); assert.equal(go.length, 2); reply = fine;
    go[1](); await all[1]; await tick(); go[2](); await all[2]; globalThis.fetch = real;
    assert.deepEqual(sent.slice(n).map(m => [m.t, m.acct, m.card]), Array(3).fill(['pick', 'claude', 'd2'])); assert.deepEqual(sent.slice(n).map(m => m.cfg), ['bypass', 'edits', 'plan'].map(mode => ({ mode }))); }
  // daemon đã nhận mà câu trả lời bị mất: gửi lại đúng tin đó một lần. Lần hai cũng mất thì thôi; lần sau vẫn gửi được
  { const real = globalThis.fetch, n = sent.length; let cut = 1; globalThis.fetch = async (u, o) => { const a = await real(u, o); if (cut-- > 0) throw new TypeError('đứt'); return a; };
    await backend.pick(r, { ...r.cfg }); assert.deepEqual(sent.slice(n).map(m => [m.t, m.cfg.mode]), [['pick', r.cfg.mode], ['pick', r.cfg.mode]]);
    cut = 2; await assert.rejects(backend.pick(r, { ...r.cfg }), /Không gửi được/); assert.equal(sent.length, n + 4); await backend.pick(r, { ...r.cfg }); assert.equal(sent.length, n + 5); globalThis.fetch = real; }
  // tách card, gửi câu, Thử lại đều chờ lần đổi chip tới nơi: daemon lấy cấu hình nó đang giữ, và phần gửi kèm câu so với đúng cấu hình đó
  got('cfg', { card: 'd2', by: ME, cfg: { ...r.cfg, mode: 'ask' } }); r.cfg.mode = 'ask';
  for (const [t, f] of [['split', () => backend.split(r, { turn: 'u1', items: [] }, desk)], ['retry', () => backend.retry(r, desk, { ...r.cfg })], ['prompt', () => backend.prompt(r, 'q', desk, { ...r.cfg }, 'u5')]]) {
    const n = sent.length, real = reply; // ask → edits → ask rồi làm ngay: không được chạy bằng "edits"
    reply = m => { if (m.t === 'pick') got('cfg', { card: 'd2', by: ME, cfg: { ...r.cfg, ...m.cfg } }); return real(m); };
    const l = ['edits', 'ask'].map(mode => { r.cfg.mode = mode; return backend.pick(r, { mode }); }); l.push(f()); await Promise.all(l); reply = real;
    assert.deepEqual(sent.slice(n).map(m => [m.t, m.cfg]), [['pick', { mode: 'edits' }], ['pick', { mode: 'ask' }], [t, t === 'split' ? undefined : {}]], t);
  }
  // chip đang chờ trả lời thì nơi khác đổi chế độ: bị từ chối thì chip về mức của nơi khác, không về mức cũ
  { const back = reply; let no; reply = () => new Promise(k => { no = m => k({ t: 'err', req: 1, message: 'Sai.' }); }); const p = repick(r, { mode: 'edits' }, x => backend.pick(r, x)); await tick();
    got('cfg', { card: 'd2', by: 'trang-kia', cfg: { ...r.cfg, mode: 'plan' } }); assert.equal(r.cfg.mode, 'edits', 'chip bạn vừa bấm còn nguyên'); no(); await assert.rejects(p, /Sai/); assert.equal(r.cfg.mode, 'plan'); reply = back; }
  got('cfg', { card: 'd2', by: ME, cfg: { ...was } }); r.cfg = was; }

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
for (const [kind, data, value] of [['choice', { question: 'Màu?', options: [{ label: 'Đỏ', hint: '' }], multi: true, at: '1/2' }, ['Đỏ']], ['choice', { question: 'q', options: [], multi: false, at: undefined }, 'khác'], ['plan', { plan: '# A' }, { ok: false, note: 'sửa' }]]) {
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
  got('turn', { card: 'd2', id: 'nén', text: '/compact', atts: [] }); got('update', { card: 'd2', patch: { status: 'working', busy: 'compacting' } }); assert.equal(r.busy, 'đang nén ngữ cảnh…');
  got('compact', { card: 'd2', state: 'done', auto: false }); got('compact', { card: 'lạ', state: 'done', auto: false });
  assert.deepEqual(calls.filter(c => c[0] === 'compact'), [['compact', r, { state: 'done', auto: false }]]);
  got('watch', { card: 'd2', code: 'watch-cut', tool: 'Bash', min: 15 }); got('watch', { card: 'lạ', code: 'watch-check', min: 30 });
  assert.deepEqual(calls.filter(c => c[0] === 'watch'), [['watch', r, { code: 'watch-cut', tool: 'Bash', min: 15 }]]);
  got('update', { card: 'd2', patch: { status: 'done', busy: null, body: '' } }); assert.equal(calls.filter(c => c[0] === 'celebrate').length, n);
  // lượt thường không có chữ nào (Claude chỉ gọi công cụ), kể cả khi Claude tự nén giữa chừng: vẫn ăn mừng
  got('turn', { card: 'd2', id: 'im', text: 'làm đi', atts: [] }); got('update', { card: 'd2', patch: { status: 'working' } }); got('compact', { card: 'd2', state: 'done', auto: true });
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
assert.deepEqual([blobs[0].method, blobs[0].headers, blobs[0].body], ['POST', { 'dp-page': ME, 'dp-acct': B, 'dp-name': encodeURIComponent('ảnh 1.png') }, F]);
for (const c of ['att-too-big', 'att-huge', 'att-full', 'att-offline', 'att-tab']) {
  blobReply = () => [415, { t: 'err', req: null, message: c, code: c }];
  await assert.rejects(backend.upload(F, B), e => e.code === c && e.message === SAY[c]);
}
{ // file lớn: qua XMLHttpRequest để có tiến độ, cùng header, cùng cách đọc lỗi
  let x; const ticks = [], big = { name: 'a b.zip', size: 6 * 1024 * 1024 }, n = blobs.length;
  globalThis.XMLHttpRequest = class { constructor() { x = this; this.h = {}; this.upload = {}; } open(...a) { this.at = a; } setRequestHeader(k, v) { this.h[k] = v; } send(b) { this.body = b; } };
  let p = backend.upload(big, B, t => ticks.push(t));
  assert.deepEqual([x.at, x.h, x.body, blobs.length], [['POST', '/blob'], { 'dp-page': ME, 'dp-acct': B, 'dp-name': 'a%20b.zip' }, big, n]);
  x.upload.onprogress({ loaded: 1, total: 4 }); Object.assign(x, { status: 200, responseText: '{"id":"z","kind":"other","size":1}' }).onload();
  assert.deepEqual([(await p).id, ticks], ['z', [.25]]);
  p = backend.upload(big, B, () => {}); Object.assign(x, { status: 507, responseText: '{"t":"err","code":"att-disk"}' }).onload();
  await assert.rejects(p, e => e.code === 'att-disk' && e.message === SAY['att-disk']);
  p = backend.upload(big, B, () => {}); x.onerror(); await assert.rejects(p, /Không gửi được/);
}
const A = [{ id: 'b1', name: 'ảnh 1.png' }];
await backend.ask('xem', desk, {}, 'claude', A);
assert.deepEqual(sent.at(-1).atts, ['b1']);
got('root', { cfg: CF, acct: 'claude', id: 'd9', data: { type: 'work' } });
got('turn', { card: 'd9', id: sent.at(-1).msg, text: 'xem', atts: [] });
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

// hộp hỏi khép lại mà không ai trả lời ở trang này (trang khác đã trả lời, lượt bị dừng): không gửi gì
{ got('update', { card: 'd2', patch: { status: 'wait' } }); got('ask', { acct: 'claude', ask: 'a9', card: 'd2', kind: 'perm', again: true, data: {} }); assert.equal(again, true); const n = sent.length;
  got('update', { card: 'd2', patch: { status: 'working' } }); await tick(); assert.equal(sent.length, n); }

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
got('child', { cfg: CF, id: 'd9', parent: 'd2', data: { type: 'work', status: 'todo', title: rows[0].title, ref: 'D-1', summary: rows[0].detail } }); await tick();
assert.deepEqual(sent.map(m => [m.t, m.turn, m.items]), [['split', 'u1', [rows[0]]]], 'tách ra không tự chạy gì');

// bàn thứ hai: hỏi gửi đúng tài khoản, card về đúng bàn, tin về card mang tài khoản của card
const W = B + '-d1';
await backend.ask('hỏi', desk, { folder: '/w' }, B);
assert.deepEqual([sent.at(-1).t, sent.at(-1).acct, backend.folders(B), backend.folders('claude')], ['ask', B, ['/w'], ['/y', '/x']]);
got('root', { cfg: CF, acct: B, id: W, data: { type: 'work', title: 'Hỏi', status: 'working' } });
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

// đứt mạng: card đứng yên như đang thấy, không gửi gì, báo đúng một lần; nối lại thì card cũ vẫn hỏi được tới khi bàn được dựng lại
r.queue = [{ id: 'u5', text: 'chờ' }]; root.status = 'done';
got('root', { cfg: CF, acct: 'claude', id: 'd9', data: { type: 'work', status: 'working' } }); const halt = [...live].at(-1);
got('turn', { card: 'd9', id: 'u7', text: 'việc', atts: [] }); got('update', { card: 'd9', patch: { status: 'done' } }); // Dừng
enqueue(halt, { id: 'u8', text: 'Tiếp tục', auto: true });
got('update', { card: 'd2', patch: { status: 'wait' } });
got('ask', { acct: 'claude', ask: 'a4', card: 'd2', kind: 'perm', data: {} });
reply = m => ({ t: 'ok', req: m.req, id: 'claude-f' });
const hung = assert.rejects(backend.desks.add('claude-f'), /Mất kết nối/); await tick(); // tab mới chưa kịp về danh sách thì đứt: không treo mãi
sent = []; es.readyState = 0; es.onerror(); await tick();
await hung;
assert.deepEqual(dl.map(a => [a.id, a.limits]), [['claude', USED], [B, null]], 'mất kết nối: tab và mức dùng còn đó');
reply = ok;
assert.deepEqual([st.connected, r.status, r.error, sent.length, r.queue.map(q => q.id), root.status], [false, 'wait', undefined, 0, ['u5'], 'done']);
assert.deepEqual([halt.status, halt.queue.length, halt.back], ['stopped', 1, undefined]);
assert.equal(losses, 1, 'báo cho bàn đúng một lần');
es.onerror(); await tick();
assert.equal(losses, 1, 'thử nối lại mà vẫn hỏng: không báo thêm');
welcome(); assert.ok(st.connected); assert.deepEqual([backend.blocked(r), sent.map(m => m.t)], [null, ['auto', 'notify']]);
backend.files('/y'); await tick();
assert.equal(sent.at(-1).t, 'files', 'nối lại thì hỏi lại danh sách file');
// có người tắt DeskPocket: nói là đã tắt, không báo như mất mạng, và lời đó còn nguyên khi kết nối đóng rồi thử lại
sent = []; await backend.quit(); assert.deepEqual(sent.map(m => m.t), ['quit']);
got('quitting'); assert.deepEqual([st.connected, st.action, losses], [false, null, 1]); assert.match(st.note, /DeskPocket đã tắt.*trên máy này/);
const said = st.note; es.readyState = 0; es.onerror(); await tick(); es.onerror(); await tick(); assert.deepEqual([st.note, losses], [said, 1]);
es.readyState = 1; welcome(); assert.ok(st.connected); await tick();

// bàn đã lưu: gỡ rồi dựng lại, card chỉ để xem; bố cục gửi đi khi đổi, và không bao giờ trước khi bàn về
const until = async (f, w) => { for (let i = 0; !f(); i++) { assert.ok(i < 400, 'chờ mãi: ' + w); await new Promise(r => setTimeout(r, 10)); } };
let look = { cards: {}, notes: [] }, writing = null; const cleared = [], back = [], gone = [];
Object.assign(desk, {
  layout: () => structuredClone(look),
  clear(on, view) { cancel?.(); cleared.push([on, structuredClone(view)]); look = structuredClone(view); for (const c of [...live]) if (c.desk === on) live.delete(c); },
  returned: c => gone.push(c.id), writing: () => writing,
  arrange(on, { cards = {}, notes, groups }) { for (const id in cards) if (look.cards[id]) look.cards[id] = structuredClone(cards[id]); if (notes) look.notes = notes; if (groups) look.groups = groups; },
  queued: (c, q) => calls.push(['queued', c, q]), answered: (c, v, n) => { calls.push(['answered', c, v, n]); c.answer(v, n); }, gone: c => calls.push(['gone', c]),
  restore(data, o) { if (data.bad) return null; if (o.on === 'claude') look.cards[data.id] = { x: 100, y: 100, ...o.at }; const c = make({ ...data, desk: o.on, parent: o.parent, at: o.at }); back.push([c, o]); return c; },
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
  // card lưu thiếu cấu hình: đổi một chip thì gửi kèm các chip còn thiếu, không thì daemon từ chối vì thiếu chế độ; đã đủ rồi thì chỉ gửi phần vừa đổi
  c9.cfg = { model: 'haiku', mode: 'ask', effort: 'low', folder: null }; sent = []; await backend.pick(c9, { effort: 'low' }); assert.deepEqual(sent.map(m => [m.t, m.card, m.cfg]), [['pick', 'd9', { model: 'haiku', mode: 'ask', effort: 'low' }]]);
  got('cfg', { card: 'd9', cfg: { ...c9.cfg } }); sent = []; c9.cfg.effort = 'high'; await backend.pick(c9, { effort: 'high' }); assert.deepEqual(sent.map(m => m.cfg), [{ effort: 'high' }]);
  for (const c of [c8, c9]) live.delete(c); }
// phiên Claude Code: danh sách như daemon gửi; card về trước hay sau câu trả lời đều được đưa vào tầm nhìn đúng một lần; bị từ chối thì có lời
{ const it = { id: 'p1', name: 'n', folder: '/x', at: 1, status: null }, land = id => got('restore', { acct: 'claude', id, parent: null, data: { id, type: 'work', status: 'done' } });
  reply = m => ({ t: 'ok', req: m.req, list: [it] }); assert.deepEqual([await backend.terminal.list('claude'), sent.at(-1).t, sent.at(-1).acct], [[it], 'term-list', 'claude']);
  reply = m => { land('d10'); return { t: 'ok', req: m.req, id: 'd10' }; }; await backend.terminal.open('claude', 'p1', { model: 'opus' }); assert.deepEqual([gone, sent.at(-1).session, sent.at(-1).cfg], [['d10'], 'p1', { model: 'opus' }]);
  reply = m => ({ t: 'ok', req: m.req, id: 'd11' }); await backend.terminal.open('claude', 'p1', {}); assert.deepEqual(gone, ['d10']); land('d11'); assert.deepEqual(gone, ['d10', 'd11']);
  reply = m => ({ t: 'err', req: m.req, message: 'term-gone', code: 'term-gone' }); await assert.rejects(backend.terminal.open('claude', 'p1', {}), /không còn nữa/);
  reply = ok; gone.length = 0; sent = []; for (const [c] of back.splice(2)) { live.delete(c); delete look.cards[c.id]; } }
// bố cục: chỉ gửi phần vừa đổi; daemon trả lại đúng phần đã nhận (`echo`), từ đó trang coi là đã tới
const views = () => sent.filter(m => m.t === 'view').map(m => m.view), beat = () => new Promise(r => setTimeout(r, 1100));
const echo = m => { if (m.t === 'view') { const { cam, ...part } = m.view; if (Object.keys(part).length) got('view', { acct: m.acct, by: ME, ...part }); } return ok(m); };
const other = part => got('view', { acct: 'claude', by: 'trang-kia', ...part });
reply = echo; sent = []; await beat(); assert.deepEqual(views(), [], 'vừa dựng xong: không có gì để báo, chỗ tạm của d2 cũng vậy');
look.cards.d1 = { x: 5, y: 2 }; await until(() => views().length, 'bố cục'); assert.deepEqual([sent.at(-1).acct, views()], ['claude', [{ cards: { d1: { x: 5, y: 2 } } }]], 'chỉ card vừa dời');
await beat(); assert.equal(views().length, 1, 'không đổi thì không gửi lại');
look.notes.push({ x: 0, y: 0, text: 'dài' }); reply = m => ({ t: 'err', req: m.req, message: 'view-too-big', code: 'view-too-big' });
await until(() => dl.find(a => a.id === 'claude').saved === 'view-too-big', 'lời báo'); const refused = views().length; await beat(); assert.equal(views().length, refused, 'bị từ chối: không gửi lại y như vậy');
reply = echo; look.notes.pop(); look.cam = { x: 1, y: 1, k: 1 }; await until(() => dl.find(a => a.id === 'claude').saved === null, 'hết báo'); assert.deepEqual(views().at(-1), { cam: look.cam }); await beat(); assert.equal(views().length, refused + 1, 'camera: không có `view` báo về, `ok` là đủ');
look.groups = [{ id: 'g', name: 'A', cards: ['d1'] }]; await until(() => views().length === refused + 2, 'khung'); delete look.groups; await until(() => views().length === refused + 3, 'bỏ khung cuối'); assert.deepEqual(views().slice(-2), [{ groups: [{ id: 'g', name: 'A', cards: ['d1'] }] }, { groups: [] }]);

// bảng "Bố cục, hai trang": việc của trang khác vào bàn, việc chưa gửi của trang này ở lại
{ sent = []; const was = structuredClone(look);
  look.cards.d1.x = 50; other({ cards: { d2: { x: 9, y: 9 } } }); assert.deepEqual([look.cards.d1.x, look.cards.d2], [50, { x: 9, y: 9 }], 'mỗi bên một card: cả hai chỗ đều giữ');
  other({ groups: [{ id: 'g', name: 'Tên', cards: ['d1'] }] }); assert.deepEqual([look.cards.d1.x, look.groups[0].name], [50, 'Tên'], 'dời card và đổi tên khung');
  await until(() => views().length, 'chỗ của d1'); assert.deepEqual(views(), [{ cards: { d1: { x: 50, y: 2 } } }], 'gửi đi không kèm khung: khung vừa tạo ở trang kia còn nguyên');
  other({ cards: { d1: { x: 70, y: 2 } } }); assert.equal(look.cards.d1.x, 70, 'cùng một card: bản tới sau'); await beat(); assert.equal(views().length, 1, 'nhận về thì không gửi ngược lại');
  look.cards.d1.x = 50; await until(() => views().length === 2, 'về chỗ cũ'); assert.deepEqual(views().at(-1), { cards: { d1: { x: 50, y: 2 } } }, 'giống lần gửi trước mà vẫn phải gửi');
  // của trang kia mà daemon nhận trước, tới lúc tin của trang này còn đang trên đường: không đè lên
  let hold; reply = m => { hold = m; return ok(m); }; look.cards.d1.x = 60; await until(() => views().length === 3, 'đang gửi'); other({ cards: { d1: { x: 1, y: 2 } } }); assert.equal(look.cards.d1.x, 60); reply = echo; echo(hold); await beat(); assert.deepEqual([look.cards.d1.x, views().length], [60, 3]);
  look.notes = [...was.notes, { x: 1, y: 1, text: 'của tôi' }]; other({ notes: [{ x: 2, y: 2, text: 'của trang kia' }] }); await until(() => views().length === 4, 'ghi chú'); assert.deepEqual(views().at(-1).notes, look.notes, 'hai bên cùng sửa ghi chú: bản gửi sau thắng');
  other({ notes: [] }); assert.deepEqual(look.notes, []);
  // nháp
  writing = 'd1'; look.cards.d1.draft = 'của B'; await until(() => views().length === 5, 'nháp'); other({ cards: { d1: { x: 8, y: 8, draft: 'của A' } } }); assert.deepEqual(look.cards.d1, { x: 8, y: 8, draft: 'của B' }, 'đang đứng trong ô: giữ chữ, chỗ thì theo'); await beat(); assert.equal(views().length, 5, 'không gõ thêm thì không giành lại');
  look.cards.d1.draft = 'của B nữa'; await until(() => views().length === 6, 'gõ tiếp'); assert.equal(views().at(-1).cards.d1.draft, 'của B nữa');
  other({ cards: { d1: { x: 8, y: 8, draft: 'A lần hai' } } }); assert.equal(look.cards.d1.draft, 'của B nữa'); writing = null; await until(() => look.cards.d1.draft === 'A lần hai', 'rời ô thì theo trang kia'); await beat(); assert.equal(views().length, 6);
  other({ cards: { d1: { x: 8, y: 8 } } }); assert.equal(look.cards.d1.draft, undefined, 'không đứng ở card: thấy nháp mới, kể cả khi nó vừa trống');
  look.cards.d1.fresh = true; await until(() => views().length === 7, 'mới xong'); other({ cards: { d1: { x: 8, y: 8 } } }); assert.equal(look.cards.d1.fresh, undefined, 'xem ở trang kia: cờ tắt ở đây');
  // ca biên: phần hỏng, bàn lạ, card trang này chưa có, chính mình
  const still = structuredClone(look); other({ cards: 'x' }); other({ notes: [{ x: 1 }] }); other({ cards: { d99: { x: 1 } } }); got('view', { acct: 'lạ', by: 'x', notes: [] }); got('view', { acct: 'claude', by: ME, cards: { d1: { x: 8, y: 8 } } }); assert.deepEqual(look, still); await beat(); assert.equal(views().length, 7);
  look = was; look.cards.d1 = { x: 5, y: 2 }; delete look.groups; await until(() => views().length === 8, 'trả lại'); await tick(); }

// đứt mạng rồi nối lại: phần daemon chưa nhận thì giữ của trang này, còn lại theo daemon (trang khác có thể đã đổi tiếp), trừ camera
{ const cut = () => { es.readyState = 0; es.onerror(); welcome(); };
  look = { cam: { x: 9, y: 9, k: 1 }, cards: { d1: { x: 6, y: 2, draft: 'đang gõ' } }, notes: structuredClone(kept.notes) }; cut(); got('desk', { acct: 'claude', view: { ...kept, cards: { d1: { x: 1, y: 99, draft: 'chưa đọc' } } }, note: null, held: { d1: 'chưa đọc', d7: 'x' } });
  assert.deepEqual(cleared.at(-1)[1], { cam: look.cam, cards: { d1: { x: 6, y: 99, draft: 'chưa đọc\nđang gõ' } }, notes: kept.notes }, 'câu vừa được trả lại đứng trước chữ đang gõ');
  cut(); got('desk', { acct: 'claude', view: { ...kept, cards: { d1: { x: 1, y: 99, draft: 'chưa đọc' } } }, note: null, held: { d1: 'chưa đọc' } }); assert.equal(cleared.at(-1)[1].cards.d1.draft, 'chưa đọc\nđang gõ', 'đã có thì không thêm lần nữa');
  bring(); assert.equal([...live].filter(c => c.desk === 'claude').length, 2, 'nối lại không nhân đôi'); sent = []; await until(() => views().length === 1, 'bố cục'); await tick(); const { cam } = look; cut(); bring(kept, 'corrupt');
  assert.deepEqual([cleared.at(-1)[1], dl.find(a => a.id === 'claude').saved], [{ ...kept, cam }, 'corrupt']);
  // gỡ bàn để dựng lại khi đang có quyết định mở: không gửi câu trả lời hủy; daemon hỏi lại thì trả lời được
  got('ask', { acct: 'claude', ask: 'b1', card: 'd1', kind: 'perm', data: {} }); sent = []; cut(); bring(); await tick(); assert.deepEqual(sent.filter(m => m.t === 'answer'), []);
  got('ask', { acct: 'claude', ask: 'b1', card: 'd1', kind: 'perm', again: true, data: {} }); answer(true); await tick(); assert.deepEqual(sent.filter(m => m.t === 'answer').map(m => [m.ask, m.value]), [['b1', true]]);
  // card còn đang chạy ở daemon: nhân vật làm việc tiếp
  got('restore', { acct: 'claude', id: 'd12', parent: null, data: { id: 'd12', type: 'work', status: 'working' } }); assert.deepEqual(calls.at(-1), ['mood', 'type']); live.delete(back.pop()[0]);
  // chỗ tạm của card do trang khác tạo thì không báo daemon; chỗ thật tới thì theo; bạn dời nó hay gõ vào nó ở đây thì mới báo
  await beat(); sent = []; for (const id of ['d13', 'd14']) got('root', { cfg: CF, acct: 'claude', id, by: 'trang-kia', data: { type: 'work' } }); look.cards.d1.x = 7; look.cards.d13 = { x: 1, y: 1, slot: 0 }; look.cards.d14 = { x: 1, y: 1 };
  await until(() => views().length === 1, 'bố cục'); assert.deepEqual(views().at(-1).cards, { d1: { x: 7, y: 2 } }); await tick();
  other({ cards: { d13: { x: 40, y: 40, slot: 2 } } }); assert.deepEqual(look.cards.d13, { x: 40, y: 40, slot: 2 }, 'trang tạo ra nó báo chỗ'); await beat(); assert.equal(views().length, 1);
  look.cards.d14.moved = true; await until(() => views().length === 2, 'bố cục sau khi dời'); assert.deepEqual(views().at(-1).cards, { d14: { x: 1, y: 1, moved: true } });
  for (const c of [...live]) if (['d13', 'd14'].includes(c.id)) live.delete(c); look = structuredClone(kept); await beat(); }

// việc trang khác vừa làm: tới bàn, không gửi gì ngược lại; việc của chính mình thì không làm hai lần
{ bring(); sent = []; calls.length = 0; const c = back.at(-2)[0], k = back.at(-1)[0], them = { by: 'trang-kia' }, seen = t => calls.filter(x => x[0] === t).map(x => x.slice(1));
  const q = { card: 'd1', id: 'q1', text: 'thêm', atts: [{ name: 'a.txt', kind: 'text' }] };
  got('queued', { ...q, by: ME }); got('queued', { ...q, card: 'd99', ...them }); assert.deepEqual(seen('queued'), []); got('queued', { ...q, ...them }); assert.deepEqual(seen('queued'), [[c, { id: 'q1', text: 'thêm', atts: q.atts, auto: undefined }]]);
  got('turn', { card: 'd1', id: 'q1', text: 'thêm', atts: q.atts }); assert.deepEqual(seen('turn').at(-1)[1].atts, q.atts, '`turn` mang tên file');
  // quyết định: trang kia trả lời thì hộp ở đây khép với đúng lời đó, không gửi thêm câu trả lời nào
  got('ask', { acct: 'claude', ask: 'e1', card: 'd1', kind: 'perm', data: {} }); got('answered', { card: 'd1', ask: 'e0', value: true, note: 'cũ' }); got('answered', { card: 'd99', ask: 'e1', value: true, note: 'x' }); assert.deepEqual(seen('answered'), [], 'quyết định đã đóng, card lạ: bỏ qua');
  got('answered', { card: 'd1', ask: 'e1', value: true, note: 'Bạn đã cho phép', ...them }); await tick(); assert.deepEqual([seen('answered'), sent.filter(m => m.t === 'answer')], [[[c, true, 'Bạn đã cho phép']], []]);
  got('ask', { acct: 'claude', ask: 'e2', card: 'd1', kind: 'perm', data: {} }); answer(false); await tick(); got('answered', { card: 'd1', ask: 'e2', value: false, note: 'lời', by: ME }); await tick(); assert.deepEqual([seen('answered').length, sent.filter(m => m.t === 'answer').map(m => m.ask)], [1, ['e2']], 'của mình: gửi một lần, không làm lại');
  // bản nhỏ: dùng luôn, và khỏi tự làm
  got('thumb', { card: 'd1', shot: 's9', data: 'data:x', by: ME }); assert.deepEqual(seen('shot'), []); got('thumb', { card: 'd1', shot: 's9', data: 'data:x', ...them }); assert.deepEqual(seen('shot'), [[c, { id: 's9', thumb: 'data:x' }]]);
  { const real = globalThis.fetch, urls = []; globalThis.fetch = async (u, o) => o ? real(u, o) : (urls.push(u), { ok: false }); c.turns = [{ shots: [{ id: 's9', thumb: 'data:x' }] }]; got('shot', { card: 'd1', id: 's9', tool: 't' }); got('shot', { card: 'd1', id: 's8', tool: 't' }); await tick(); await tick(); assert.deepEqual(urls, ['/shot/s8']); globalThis.fetch = real; }
  // công tắc: hiện đúng điều daemon đang áp dụng, không báo ngược
  told.length = 0; sent = []; got('auto', { cmd: true, mcp: true, by: ME }); assert.deepEqual(told, []); got('auto', { cmd: true, mcp: false, ...them }); await backend.setAuto(told[0]); assert.deepEqual([told, sent], [[{ cmd: true, mcp: false }], []]); await backend.setAuto({ cmd: false, mcp: false }); assert.deepEqual(sent.map(m => m.t), ['auto']);
  // đóng: gỡ gốc, cả nhánh theo cùng; không gửi `close`; card trang này chưa có thì thôi
  sent = []; got('gone', { cards: ['d1', 'd2'], by: ME }); got('gone', { cards: ['d77'], ...them }); assert.deepEqual(seen('gone'), []); got('gone', { cards: ['d1', 'd2'], ...them }); await tick(); assert.deepEqual([seen('gone').map(x => x[0]), sent], [[c, k], []]); assert.match(String(await backend.prompt(c, 'x', desk, {}, 'u9').catch(e => e.message)), /không còn|undefined/);
  // câu do một nút viết: daemon biết, để không trang nào đưa nó vào ô gõ
  bring(); const again = back.at(-2)[0]; again.queue = [{ id: 'z1', auto: true }, { id: 'z2' }]; await backend.prompt(again, 'Tiếp tục', desk, {}, 'z1'); assert.equal(sent.at(-1).auto, true); await backend.prompt(again, 'gõ', desk, {}, 'z2'); assert.ok(!('auto' in sent.at(-1))); again.queue = []; }
backend.desks.seen('claude'); assert.equal(dl.find(a => a.id === 'claude').saved, null);
// đã bấm "Đã hiểu" thì nối lại không nhắc nữa; lời chưa đọc thì ở lại
{ const saved = () => dl.find(a => a.id === 'claude').saved;
  bring(kept, 'corrupt'); assert.equal(saved(), null, 'đã hiểu'); bring(kept, 'newer'); bring(); assert.equal(saved(), 'newer', 'chưa đọc'); backend.desks.seen('claude'); }
// lần gửi bố cục bị rớt thì gửi lại; id lạ thì bỏ tin
{ const n = () => views().length; let drop = true; await new Promise(r => setTimeout(r, 1100));
  sent = []; look.notes.push({ x: 1, y: 1, text: 'rớt' }); reply = m => { if (m.t === 'view' && drop) { drop = false; throw new Error('mạng'); } return echo(m); };
  await until(() => n() >= 2, 'gửi lại bố cục'); await new Promise(r => setTimeout(r, 1100)); assert.equal(n(), 2);
  const c = live.size; for (const id of ['"><img>', 'c1', 'd' + '1'.repeat(16)]) { got('root', { cfg: CF, acct: 'claude', id, data: { type: 'work' } }); assert.match(warns.at(-1), /id lạ/); } assert.equal(live.size, c); look.notes.pop(); await beat(); reply = ok; }
// bấm Tắt ngay sau khi gõ: bố cục đi trước, được nhận rồi mới tới `quit`, kể cả khi lần gửi trước còn trên đường
{ await beat(); sent = []; reply = async m => { await new Promise(r => setTimeout(r, 30)); return echo(m); }; const note = text => look.notes.push({ x: 1, y: 1, text });
  note('một'); backend.quit(); note('hai'); await until(() => sent.some(m => m.t === 'quit'), 'quit'); assert.deepEqual(sent.map(m => m.t), ['view', 'quit']); assert.ok(JSON.stringify(sent[0]).includes('một'));
  sent = []; note('ba'); await until(() => sent.length, 'nhịp gửi'); note('bốn'); await backend.quit(); assert.equal(sent.at(-1).t, 'quit'); assert.ok(JSON.stringify(sent.filter(m => m.t === 'view').at(-1)).includes('bốn'));
  look.notes.splice(-4); await beat(); reply = ok; }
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
  // xem một mục: chỉ một tin đọc, bàn không có gì mới; mã lỗi trong card thành lời
  sent = []; { const had = back.length; reply = m => ({ t: 'ok', req: m.req, cards: [{ ...data('d50'), error: 'session-gone', turns: [{ id: 't', error: 'session-gone' }] }, data('d51')] }); const l = await backend.closed.peek('claude', 'd50'); reply = ok;
    assert.deepEqual([sent.map(m => [m.t, m.acct, m.item]), l.map(c => c.id), back.length - had], [[['peek', 'claude', 'd50']], ['d50', 'd51'], 0]); assert.match(l[0].error, /đã dọn/); assert.match(l[0].turns[0].error, /đã dọn/); }
  reply = m => ({ t: 'err', req: m.req, message: 'closed-huge', code: 'closed-huge' }); await assert.rejects(backend.closed.peek('claude', 'd50'), e => e.code === 'closed-huge' && /Mở lại/.test(e.message)); reply = ok;
  // chữ để tìm trong kho: trả nguyên danh sách; bị từ chối thì Promise hỏng, trang tự tìm theo tên
  reply = m => ({ t: 'ok', req: m.req, list: [{ id: 'd1', texts: ['a'] }] }); assert.deepEqual([await backend.closed.texts(B), sent.at(-1).t, sent.at(-1).acct], [[{ id: 'd1', texts: ['a'] }], 'closed-texts', B]);
  reply = m => ({ t: 'err', req: m.req, message: 'x' }); await assert.rejects(backend.closed.texts(B)); reply = ok;
  { const real = globalThis.fetch; globalThis.fetch = async () => { throw new TypeError('mất mạng'); }; await assert.rejects(backend.closed.texts(B), /Không gửi được/); globalThis.fetch = real; }
  // không cất được thì từ chối: card ở lại bàn
  bring(); reply = m => ({ t: 'err', req: m.req, message: 'closed-shut', code: 'closed-shut' }); await assert.rejects(backend.close(back.at(-2)[0]), /vẫn ở trên bàn/); reply = ok;
  await backend.closed.forget('claude', null); assert.deepEqual([sent.at(-1).t, sent.at(-1).item], ['forget', null]);
  reply = m => ({ t: 'err', req: m.req, message: 'closed-gone', code: 'closed-gone' }); await assert.rejects(backend.closed.reopen('claude', 'd9'), /không còn trong Đã đóng/); reply = ok;
  const c = back.at(-2)[0]; es.readyState = 0; es.onerror(); await assert.rejects(backend.close({ ...c, type: 'work' }), /mất kết nối/); assert.equal(await backend.close({ type: 'note' }), null); welcome(); bring(); }
{ const say = v => answer(v);
  got('root', { cfg: CF, acct: 'claude', id: 'd7', data: { type: 'work', status: 'wait' } }); assert.equal([...live].at(-1).id, 'd7');
  got('ask', { acct: 'claude', ask: 'a7', card: 'd7', kind: 'perm', data: {} }); say(true); await tick();
  const a = sent.findLast(m => m.t === 'answer'); assert.deepEqual([a.ask, a.value, a.note], ['a7', true, 'lời']); }

// cấu hình của card là của daemon: gửi đúng chip đã đổi ở đây, theo điều trang khác chọn, chip đổi mà chưa gửi thì còn nguyên
{ const last = t => sent.findLast(m => m.t === t), set = []; desk.cfg = (c, p) => { set.push(p); Object.assign(c.cfg, p); };
  got('root', { acct: 'claude', id: 'd20', by: 'trang-kia', data: { type: 'work' }, cfg: CF }); const c = [...live].at(-1), go = () => backend.prompt(c, 'x', desk, { ...c.cfg, files: [] }, crypto.randomUUID()); assert.deepEqual(c.cfg, CF);
  await go(); assert.deepEqual(last('prompt').cfg, {}, 'không đụng chip nào'); await backend.retry(c, desk, c.cfg); assert.deepEqual(last('retry').cfg, {});
  c.cfg.mode = 'edits'; await go(); assert.deepEqual(last('prompt').cfg, { mode: 'edits' });
  // trang khác đổi model lúc chip chế độ ở đây chưa tới daemon: theo model, giữ chip
  got('cfg', { card: 'd20', by: 'trang-kia', cfg: { ...CF, model: 'haiku' } }); assert.deepEqual([set.splice(0), c.cfg.mode], [[{ model: 'haiku' }], 'edits']);
  c.cfg.mode = 'plan'; got('cfg', { card: 'd20', by: ME, cfg: { ...CF, model: 'haiku', mode: 'edits' } }); assert.deepEqual([set.length, c.cfg.mode], [0, 'plan'], 'tin về việc chính mình: bạn đã đổi tiếp'); await go(); assert.deepEqual(last('prompt').cfg, { mode: 'plan' });
  got('cfg', { card: 'd20', by: ME, cfg: { ...CF, model: 'haiku', mode: 'plan' } }); got('cfg', { card: 'd20', cfg: { ...CF, model: 'haiku', mode: 'ask' } }); assert.deepEqual([set.splice(0), c.cfg.mode], [[{ mode: 'ask' }], 'ask'], 'duyệt kế hoạch: không có `by`, theo daemon');
  got('cfg', { card: 'lạ', cfg: CF });
  // tách ở trang này hay trang khác: con mang cấu hình daemon nói. Trang đã chờ mọi lần đổi chip tới nơi rồi mới xin tách, nên đó cũng là cái đang hiện ở cha
  const from = desk.child; let given; desk.child = (p, d, o) => { given = d.cfg; return from(p, d, o); };
  got('child', { id: 'd21', parent: 'd20', by: ME, data: { type: 'work' }, cfg: { ...CF, mode: 'edits' } }); assert.deepEqual(given, { ...CF, mode: 'edits' }); const k = [...live].at(-1); await backend.prompt(k, 'x', desk, k.cfg, crypto.randomUUID()); assert.deepEqual(last('prompt').cfg, {});
  got('child', { id: 'd22', parent: 'd20', by: 'trang-kia', data: { type: 'work' }, cfg: CF }); assert.deepEqual(given, CF); desk.child = from; }

// server không phải daemon: tự thử lại mà không nhấp nháy sang "đang nối"
const later = globalThis.setTimeout; again = null;
globalThis.setTimeout = (f, ms) => ms === 3000 ? void (again = f) : later(f, ms);
const seen = []; backend.onStatus(s => { st = s; seen.push(s.connected); });
code = 404; es.readyState = 2; await es.onerror(); again();
assert.ok(!seen.includes(null) && st.connected === false);
// đủ số trang: nói rõ vì sao, và vẫn tự thử lại
code = 409; reply = () => ({ t: 'err', req: null, message: 'pages-full', code: 'pages-full' }); again = null; es.readyState = 2; await es.onerror();
assert.match(st.note, /Đã đủ 8 nơi đang mở bàn này/);
reply = () => ({ t: 'err', req: null, message: 'pages-full', code: 'pages-full', max: 5 }); es.readyState = 2; await es.onerror(); assert.match(st.note, /Thiết bị này đang mở đủ 5 trang/); assert.ok(again); again(); assert.ok(!seen.includes(null)); welcome(); assert.ok(st.connected); reply = ok;

// Kết nối: tin `remote` tới giao diện, ai đăng ký sau vẫn thấy tin gần nhất; các lệnh; bị từ chối thì có lời và mã; bản mock cùng hợp đồng
{
  const R = { on: true, addr: '100.101.102.103', https: null, port: 5181, state: 'on', devices: [], side: 'local' }, saw = [];
  got('remote', R); backend.remote.on(r => saw.push(r)); got('remote', { ...R, on: false, state: 'off' }); assert.deepEqual(saw, [R, { ...R, on: false, state: 'off' }]);
  const was = reply, last = () => { const { req, ...m } = sent.at(-1); return m; };
  reply = m => ({ t: 'ok', req: m.req, list: [{ addr: 'a', name: 'b', kind: 'lan' }], url: 'http://x/#y', until: 5 });
  assert.deepEqual([await backend.remote.nets(), last()], [[{ addr: 'a', name: 'b', kind: 'lan' }], { t: 'remote-nets' }]);
  assert.deepEqual([await backend.remote.pair(), last()], [{ url: 'http://x/#y', until: 5 }, { t: 'remote-pair' }]);
  await backend.remote.set({ on: true, addr: 'a' }); assert.deepEqual(last(), { t: 'remote-set', on: true, addr: 'a', https: null });
  await backend.remote.drop('d'); assert.deepEqual(last(), { t: 'remote-drop', device: 'd' });
  const { REMOTE_CODES } = await import('../src/wire.js');
  for (const code of REMOTE_CODES) { reply = m => ({ t: 'err', req: m.req, message: code, code }); await assert.rejects(backend.remote.pair(), e => e.code === code && e.message !== code, code + ' phải có lời'); }
  reply = was;
}

// Bản riêng: các lệnh, `err` mang `files`; `owns` gọi hỏi lại; `locked` làm card chỉ để xem ở trang này
{
  const was = reply, last = () => { const { req, ...m } = sent.at(-1); return m; }; let n = 0; backend.owns.on(() => n++); got('owns'); assert.equal(n, 1);
  reply = m => ({ t: 'ok', req: m.req, list: [{ own: 'a-0a1b2c' }], id: 'deskpocket/a', also: 'deskpocket/giu-a' });
  assert.deepEqual([await backend.owns.list(), last()], [[{ own: 'a-0a1b2c' }], { t: 'own-list' }]);
  assert.deepEqual([await backend.owns.drop('a-0a1b2c', 'mã'), last()], [{ kept: 'deskpocket/a', also: 'deskpocket/giu-a' }, { t: 'own-drop', own: 'a-0a1b2c', seen: 'mã' }]);
  await backend.owns.clear('a-0a1b2c', { times: 2, size: 9, at: '/x' }); assert.deepEqual(last(), { t: 'own-clear', own: 'a-0a1b2c', times: 2, size: 9 });
  await backend.owns.reveal('a-0a1b2c', true); assert.deepEqual(last(), { t: 'own-reveal', own: 'a-0a1b2c', old: true });
  reply = m => ({ t: 'ok', req: m.req }); assert.deepEqual(await backend.owns.drop('a-0a1b2c', ''), { kept: null, also: null }, 'nhánh đã gộp');
  reply = m => ({ t: 'err', req: m.req, message: 'apart-nested', code: 'apart-nested', files: { files: ['x'], more: 0 } }); await assert.rejects(backend.owns.drop('a-0a1b2c', ''), e => e.code === 'apart-nested' && e.files.files[0] === 'x' && !e.lost);
  reply = was;
  const c = [...live].find(x => x.id && !backend.blocked(x)); let why; desk.lock = (x, w) => { assert.equal(x, c); why = w; };
  got('locked', { card: c.id, code: 'apart-rest' }); assert.match(why, /đã xóa dở/); assert.equal(backend.blocked(c), why); got('locked', { card: 'không-có', code: 'apart-gone' });
}

got('pages', { n: 3 }); assert.deepEqual([st.connected, st.pages], [true, 3], 'số nơi đang mở bàn');

// khác phiên bản, token cũ: đóng và mời tải lại
got('welcome', { version: 16, accounts: [] }); // daemon bản cũ: không có `page`
assert.deepEqual([es.readyState, st.connected, st.action.label], [2, false, 'Tải lại trang']);
code = 200; await assert.doesNotReject(backend.ask('q', desk, {}));
code = 401; await assert.rejects(backend.ask('q', desk, {}));
assert.match(st.note, /khởi động lại/);
// ở thiết bị khác: đã gỡ thì file tĩnh cũng bị từ chối, và không mời tải lại; chỉ là daemon chạy lại thì như trên máy. Trên máy thì không hỏi
for (const [s, file, say, act] of [['remote', 401, /đã được gỡ/, null], ['remote', 200, /khởi động lại/, 'Tải lại trang'], ['local', 401, /khởi động lại/, 'Tải lại trang']]) {
  code = 200; const { backend } = await import(`../src/bridge.js?${s}${file}`); backend.onStatus(x => { st = x; }); // mỗi ca một trang mới: đã bị từ chối thì trang thôi nối
  welcome(); got('remote', { on: true, addr: null, https: null, port: 5181, state: 'on', devices: [], side: s });
  code = 401; fileCode = file; await assert.rejects(backend.ask('q', desk, {}), say); assert.match(st.note, say); assert.equal(st.action?.label ?? null, act, s + file);
}

// vừa đổi bản: trang tự tải lại một lần, trừ khi ở đây còn thứ chưa lưu. Tắt hay chết ngang thì không tự tải
let loads = 0; globalThis.location = { reload: () => loads++ };
for (const [name, quit, over, unsaved, want] of [['cùng giao thức', { next: '0.9.0' }, 'token', false, 1], ['khác giao thức', { next: '0.9.0' }, 'version', false, 1], ['đang viết dở', { next: '0.9.0' }, 'token', true, 0], ['bấm Tắt', {}, 'token', false, 0], ['chết ngang', null, 'token', false, 0]]) {
  code = 200; loads = 0; const { backend } = await import(`../src/bridge.js?doi-${name}`); backend.onStatus(x => { st = x; }); desk.unsaved = () => unsaved; backend.open?.(desk);
  welcome(); if (quit) got('quitting', quit);
  if (over === 'version') got('welcome', { version: VERSION + 1, accounts: [] }); else { code = 401; es.readyState = 2; await es.onerror(); await tick(); }
  assert.deepEqual([loads, st.action?.label], [want, 'Tải lại trang'], name);
}

console.log('bridge: ok');
process.exit(0);
