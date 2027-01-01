// Mức dùng gói: hai hàm thuần của daemon/limits.js, và lúc nào daemon hỏi (query giả). Bảng: docs/plans/2026-12-29-muc-dung-tai-khoan.md.
import '../../scripts/fake-home.mjs';
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ASK, askUsage, fromUsage, measured, rated } from '../limits.js';
import { createAccounts } from '../accounts.js';
import { check, FROM_DAEMON } from '../../src/wire.js';

const NOW = 1_800_000_000_000, ISO = '2027-01-15T12:00:00+00:00', T = Date.parse(ISO);
const w = (utilization, resets_at = ISO, more) => ({ utilization, resets_at, ...more });
const usage = (rate_limits, rate_limits_available = true) => ({ rate_limits_available, rate_limits });
const win = (kind, used, o) => ({ kind, name: null, used, resets: T, hit: used >= 100, ...o });
const of = r => fromUsage(usage(r), NOW).windows;

test('fromUsage: hai khung, giới hạn riêng từng model, dữ liệu hỏng', () => {
  assert.deepEqual(fromUsage(usage({ seven_day: w(20), five_hour: w(11) }), NOW), { at: NOW, windows: [win('five_hour', 11), win('seven_day', 20)] });
  assert.deepEqual(fromUsage(usage(null, false), NOW), { at: NOW, windows: [] }, 'API key: không có giới hạn gói');
  assert.equal(fromUsage(usage(null), NOW), null, 'không lấy được: giữ số cũ');
  for (const u of [undefined, null, 'x', {}, usage('x')]) assert.equal(fromUsage(u, NOW), null);
  assert.deepEqual(of({ five_hour: null, seven_day: w(20) }), [win('seven_day', 20)]);
  for (const bad of [null, NaN, '40', undefined]) assert.deepEqual(of({ five_hour: w(bad), seven_day: w(20) }), [win('seven_day', 20)]);
  assert.deepEqual(of({ five_hour: w(100, ISO, { utilization_precise: 99.8 }) }), [win('five_hour', 100)], 'đã hết hay chưa là theo utilization');
  assert.deepEqual(of({ five_hour: w(130), seven_day: w(-5) }), [win('five_hour', 100), win('seven_day', 0)]);
  assert.deepEqual(of({ five_hour: w(99.7) }), [win('five_hour', 99)], 'chưa hết thì không ghi 100');
  for (const r of [null, 'hôm qua', undefined, 5]) assert.deepEqual(of({ five_hour: { utilization: 5, resets_at: r } }), [win('five_hour', 5, { resets: null })]);
  assert.deepEqual(of({ seven_day_opus: w(40) }), [win('model', 40, { name: 'Opus' })]);
  assert.deepEqual(of({ seven_day_opus: w(40), model_scoped: [w(41, ISO, { display_name: 'Opus' })] }), [win('model', 41, { name: 'Opus' })]);
  assert.deepEqual(of({ model_scoped: [w(1, ISO, { display_name: ' ' }), w(1, ISO, { display_name: 7 }), null, w(2, ISO, { display_name: 'x'.repeat(200) })] }), [win('model', 2, { name: 'x'.repeat(40) })]);
  assert.equal(of({ model_scoped: Array.from({ length: 20 }, (_, i) => w(1, ISO, { display_name: 'M' + i })) }).length, 8);
  assert.deepEqual(of({ five_hour: w(1), extra_usage: { utilization: 90 }, seven_day_oauth_apps: w(80), tangelo: w(70) }), [win('five_hour', 1)]);
});

test('rated, bị từ chối: khung bị từ chối là đã hết, khung khác giữ nguyên', () => {
  const no = (o) => ({ status: 'rejected', resetsAt: T / 1000, ...o }), old = { at: 1, windows: [win('five_hour', 80, { resets: 7 }), win('seven_day', 20)] };
  assert.deepEqual(rated(null, no({ rateLimitType: 'five_hour' }), NOW), { at: NOW, windows: [win('five_hour', 100)] });
  assert.deepEqual(rated(old, no({ rateLimitType: 'five_hour' }), NOW).windows, [win('five_hour', 100), win('seven_day', 20)]);
  assert.equal(old.windows[0].used, 80, 'không sửa bản cũ');
  assert.deepEqual(rated(null, no({ rateLimitType: 'seven_day_opus' }), NOW).windows, [win('model', 100, { name: 'Opus' })]);
  for (const rateLimitType of [undefined, 'lạ', 'overage', 'seven_day_overage_included', '__proto__']) assert.deepEqual(rated(null, no({ rateLimitType }), NOW).windows, [win('other', 100)]);
  assert.equal(rated(old, no({ rateLimitType: 'five_hour', resetsAt: undefined }), NOW).windows[0].resets, 7);
  assert.equal(rated(null, no({ rateLimitType: 'five_hour', resetsAt: undefined }), NOW).windows[0].resets, null);
  for (const i of [null, undefined, {}, { status: 'lạ' }]) assert.equal(rated(old, i, NOW), old);
});

test('rated, trở lại allowed: khung đã hết của cả tài khoản được gỡ, không cần đo lại', () => {
  const full = win('seven_day', 100), five = win('five_hour', 80), opus = win('model', 100, { name: 'Opus' }), at = (...windows) => ({ at: 1, windows });
  for (const status of ['allowed', 'allowed_warning']) {
    assert.deepEqual(rated(at(five, full), { status, rateLimitType: 'five_hour' }, NOW), at(five), 'gỡ cả khung mà tin không nhắc tới; `at` vẫn là lúc đo');
    assert.equal(rated(at(full), { status }, NOW), null, 'không còn khung nào là chưa biết, không phải "không có giới hạn gói"');
    assert.equal(rated(at(win('other', 100)), { status }, NOW), null);
    for (const l of [null, at(), at(five)]) assert.equal(rated(l, { status, rateLimitType: 'five_hour' }, NOW), l, 'không có gì hết thì không đổi');
    const l = at(five, opus); assert.equal(rated(l, { status, rateLimitType: 'five_hour' }, NOW), l, 'chạy được không có nghĩa là còn Opus');
    assert.deepEqual(rated(l, { status, rateLimitType: 'seven_day_opus' }, NOW), at(five));
  }
});

test('measured: đo lại không làm mất khung "other" đang hết, và không gia hạn cho nó', () => {
  const l = { at: NOW, windows: [win('five_hour', 10)] }, other = (resets, hit = true) => ({ kind: 'other', name: null, used: 100, resets, hit }), old = (at, ...windows) => ({ at, windows });
  assert.equal(measured(null, l), l);
  assert.equal(measured(old(1, win('five_hour', 100), win('seven_day', 100), win('model', 100, { name: 'Opus' })), l), l, 'các khung khác: số đo thắng');
  assert.deepEqual(measured(old(1, other(NOW + 1)), l), { at: NOW, windows: [...l.windows, other(NOW + 1)] });
  assert.equal(measured(old(1, other(NOW)), l), l, 'đã tới giờ đặt lại');
  assert.deepEqual(measured(old(NOW - 3599_999, other(null)), l), { at: NOW - 3599_999, windows: [...l.windows, other(null)] });
  assert.equal(measured(old(NOW - 3600_000, other(null)), l), l, 'không có giờ đặt lại: một giờ');
});

test('bản SDK đang cài còn hàm hỏi mức dùng', () => {
  const dir = new URL('../node_modules/@anthropic-ai/claude-agent-sdk/', import.meta.url);
  assert.ok(fs.readFileSync(new URL('sdk.d.ts', dir), 'utf8').includes(ASK + '('), 'SDK đổi hoặc bỏ hàm này: sửa daemon/limits.js, xem mục "Dữ liệu lấy từ đâu" của plan');
  assert.ok(fs.readdirSync(dir).some(f => f.endsWith('.mjs') && fs.readFileSync(new URL(f, dir), 'utf8').includes(ASK)), 'có khai báo mà không có trong code');
});

test('tên hàm thử nghiệm chỉ nằm trong daemon/limits.js', () => {
  const root = new URL('../../', import.meta.url), src = ['daemon/', 'src/'].flatMap(d => fs.readdirSync(new URL(d, root)).filter(f => f.endsWith('.js')).map(f => d + f));
  assert.deepEqual(src.filter(f => fs.readFileSync(new URL(f, root), 'utf8').includes(ASK.slice(0, 18))), ['daemon/limits.js']);
});

test('askUsage: thiếu hàm, ném lỗi, trả rỗng đều là không biết', async () => {
  assert.equal(await askUsage({}), null);
  assert.equal(await askUsage({ [ASK]: () => { throw new Error('x'); } }), null);
  assert.equal(await askUsage({ [ASK]: async () => { throw new Error('x'); } }), null);
  assert.equal(await askUsage({ [ASK]: async () => undefined }), null);
  let o; await askUsage({ [ASK]: async (a) => { o = a; } }); assert.deepEqual(o, { skipBehaviors: true }, 'không quét transcript của người dùng');
});

/* ===== lúc nào hỏi ===== */
const dirs = []; process.on('exit', () => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
const until = async (f, what) => { const end = Date.now() + 9000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await tick(2); } };
const CFG = { model: 'opus', mode: 'ask', effort: 'low', folder: null };
const DONE = { type: 'result', subtype: 'success', is_error: false, result: 'xong' }, FAILED = { ...DONE, is_error: true, result: "You've hit your limit" };
const NO = { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: Date.now() / 1000 + 3600 } };

/** `usage(probe)`: câu trả lời của hàm hỏi mức dùng, `null`: SDK không có hàm · `script`: các tin của một lượt. */
function world({ usage: u = async () => usage({ five_hour: w(10) }), who = () => ({ email: 'a@b.c' }), script = async function* () { yield DONE; }, ...more } = {}) {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-lim-'))); dirs.push(home);
  const out = [], s = { usage: u, who, asks: [], closed: 0 };
  const query = ({ prompt, options }) => {
    const probe = !options.tools.length, ask = s.usage && { [ASK]: () => { s.asks.push(probe ? 'probe' : 'turn'); return s.usage(probe); } };
    if (probe) { options.abortController.signal.addEventListener('abort', () => s.closed++); return { accountInfo: async () => s.who(options.env), supportedModels: async () => [], ...ask }; }
    const it = (async function* () { await prompt[Symbol.asyncIterator]().next(); yield { type: 'system', subtype: 'init', session_id: 'S' }; yield* script(options); })();
    return Object.assign(it, { interrupt: async () => {}, getContextUsage: async () => ({ percentage: 1 }) }, ask);
  };
  const a = createAccounts({ home, query, claude: '/claude', spawn() { throw new Error('không được chạy'); }, emit: m => { assert.equal(check(FROM_DAEMON, m), null, JSON.stringify(m)); out.push(structuredClone(m)); }, ...more });
  const get = (id = 'claude') => a.list().find(x => x.id === id), used = id => get(id).limits?.windows.map(x => x.used);
  const ends = () => out.filter(m => ['done', 'error'].includes(m.patch?.status));
  const turn = async (id = 'claude') => { const n = ends().length; assert.deepEqual(await a.of(id).ask({ text: 'x', cfg: CFG, msg: randomUUID() }), { ok: true }); await until(() => ends().length > n, 'xong lượt'); return ends().at(-1).patch; };
  return { a, out, s, get, used, turn };
}

test('hỏi tài khoản: email tới trước, mức dùng tới sau; trang nối lại vẫn có', async () => {
  let go; const { a, out, s, get, used } = world({ usage: () => new Promise(r => { go = r; }) });
  await a.refresh();
  assert.deepEqual([get().email, get().auth, get().limits, s.closed], ['a@b.c', true, null, 0]);
  go(usage({ five_hour: w(10) })); await until(() => used(), 'mức dùng'); await until(() => s.closed === 1, 'đóng tiến trình');
  assert.deepEqual(out.filter(m => m.t === 'accounts').map(m => [m.list[0].email, m.list[0].limits?.windows[0].used]).slice(-2), [['a@b.c', undefined], ['a@b.c', 10]]);
  a.disconnectAll(); assert.deepEqual(a.list()[0].limits.windows, [win('five_hour', 10)], 'welcome lấy từ list()');
});

test('SDK không có hàm: không số, không lỗi; hỏi hỏng thì giữ số cũ', async () => {
  const a = world({ usage: null }); await a.a.refresh(); await until(() => a.s.closed === 1, 'đóng'); assert.deepEqual([a.get().auth, a.get().limits], [true, null]); assert.equal((await a.turn()).status, 'done');
  const b = world(); await b.a.refresh(); await until(() => b.used(), 'số');
  b.s.usage = async () => { throw new Error('x'); }; await b.a.refresh(); await until(() => b.s.closed === 2, 'đóng'); assert.deepEqual(b.used(), [10]);
});

test('sau mỗi lượt hỏi một lần, cách nhau ít nhất gapMs; card xong trước khi có số', async () => {
  let go; const { a, s, turn, used, get } = world({ gapMs: 60000, usage: () => new Promise(r => { go = r; }) });
  assert.equal((await turn()).status, 'done');
  await until(() => s.asks.length === 1, 'hỏi'); assert.equal(get().limits, null);
  go(usage({ five_hour: w(30) })); await until(() => used(), 'số');
  await turn(); await a.idle(); assert.deepEqual(s.asks, ['turn'], 'chưa đủ 60 giây thì không hỏi nữa');
  const b = world({ gapMs: 0 }); await b.turn(); await b.a.idle(); await tick(2); await b.turn(); await b.a.idle(); assert.deepEqual(b.s.asks, ['turn', 'turn']);
});

describe('không trả lời: chờ có hạn', { concurrency: true }, () => {
  test('mức dùng không bao giờ về: tài khoản vẫn đúng, tiến trình đóng sau 8 giây', { timeout: 15000 }, async () => {
    const { a, s, get } = world({ usage: () => new Promise(() => {}) });
    await a.refresh(); assert.equal(get().auth, true);
    const t = Date.now(); await until(() => s.closed === 1, 'đóng tiến trình'); assert.ok(Date.now() - t > 7000);
    assert.equal(get().limits, null);
  });
  test('hỏi sau lượt bị treo: tối đa 5 giây thì lượt nhả chỗ', { timeout: 15000 }, async () => {
    const { a, turn } = world({ usage: () => new Promise(() => {}) });
    await turn(); const t = Date.now(); await a.idle(); assert.ok(Date.now() - t < 6500);
  });
});

test('lượt bị Dừng thì không hỏi', async () => {
  let stop; const cut = { type: 'result', subtype: 'error_during_execution', is_error: true, terminal_reason: 'aborted_streaming' };
  const { a, out, s } = world({ script: async function* () { await new Promise(r => { stop = r; }); yield cut; } });
  await a.of('claude').ask({ text: 'x', cfg: CFG, msg: randomUUID() }); await until(() => stop, 'đang chạy');
  const p = a.of('claude').stop({ card: out.find(m => m.t === 'root').id }); stop(); await p; await a.idle(); assert.deepEqual(s.asks, []);
});

test('đổi sang tài khoản khác thì bỏ số cũ; tab đóng giữa chừng thì không báo gì', async () => {
  const { a, s, get, used, out } = world(); await a.refresh(); await until(() => used(), 'số');
  s.who = () => ({ email: 'khac@b.c' }); s.usage = async () => usage(null); await a.refresh(); assert.deepEqual([get().email, get().limits], ['khac@b.c', null]);
  let go; s.usage = () => new Promise(r => { go = r; }); await a.handle['acct-add']({ inst: 'claude-b' }); await until(() => go, 'hỏi');
  await a.handle['acct-remove']({ acct: 'claude-b' }); const n = out.length; go(usage({ five_hour: w(99) })); await tick(20); assert.equal(out.length, n);
});

test('bị từ chối: card lỗi, tab đó đã hết, tab khác không đổi; số hỏi từ trước lúc bị từ chối không đè lên', async () => {
  const { a, turn, get, used, s } = world({ script: async function* (o) { if (!o.env.CLAUDE_CONFIG_DIR) { yield NO; yield FAILED; } else yield DONE; } });
  await a.handle['acct-add']({ inst: 'claude-b' }); await a.refresh(); await until(() => used() && used('claude-b'), 'số');
  const wait = []; s.usage = () => new Promise(r => wait.push(r)); await a.refresh(); await until(() => wait.length === 2, 'hỏi'); await tick(5); // hỏi trước khi bị từ chối
  assert.match((await turn()).error, /^Chạm giới hạn dùng Claude\. Thử lại sau \d\d:\d\d/);
  assert.deepEqual([get().limits.windows[0].hit, get('claude-b').limits.windows[0].hit], [true, false]);
  wait.forEach(r => r(usage({ five_hour: w(99) }))); await tick(20); assert.equal(get().limits.windows[0].hit, true);
});

test('có tin bị từ chối mà Claude vẫn trả lời xong: card xong, giữ câu trả lời', async () => {
  const { turn } = world({ script: async function* () { yield NO; yield DONE; } }), p = await turn();
  assert.deepEqual([p.status, p.body], ['done', 'xong']);
});

const rate = o => ({ type: 'rate_limit_event', rate_limit_info: o }), later = Date.now() / 1000 + 86400;
test('hết tuần rồi chạy lại được: tab hết ghi "hết", báo đúng một lần, dù SDK mất hàm hỏi hay chưa đủ 60 giây để đo lại', async () => {
  for (const u of [null, async () => { throw new Error('x'); }, async () => usage({ seven_day: w(100, new Date(later * 1000).toISOString()) })]) {
    let said; const { a, out, get, turn } = world({ usage: u, script: async function* () { yield* said; } });
    said = [rate({ status: 'rejected', rateLimitType: 'seven_day', resetsAt: later }), FAILED];
    assert.equal((await turn()).status, 'error'); await a.idle(); assert.equal(get().limits.windows[0].hit, true);
    said = [rate({ status: 'allowed', rateLimitType: 'five_hour' }), rate({ status: 'allowed', rateLimitType: 'five_hour' }), DONE]; out.length = 0;
    assert.equal((await turn()).status, 'done'); await a.idle();
    assert.deepEqual([get().limits, out.filter(m => m.t === 'accounts').length], [null, 1]);
  }
});

test('bị từ chối mà không rõ khung nào: vẫn là hết sau lần đo cuối lượt, đo lại ngay hay chưa đều như nhau', async () => {
  for (const gapMs of [0, 60000]) for (const rateLimitType of [undefined, 'lạ', 'overage']) {
    let said = [DONE]; const { a, s, get, turn } = world({ gapMs, script: async function* () { yield* said; } });
    await turn(); await a.idle(); await tick(2);
    said = [rate({ status: 'rejected', rateLimitType, resetsAt: later }), FAILED]; await turn(); await a.idle();
    assert.equal(s.asks.length, gapMs ? 1 : 2);
    assert.deepEqual(get().limits.windows.map(x => [x.kind, x.hit]), [['five_hour', false], ['other', true]]);
    said = [rate({ status: 'allowed' }), DONE]; await turn(); await a.idle();
    assert.deepEqual(get().limits.windows.map(x => x.kind), ['five_hour']);
  }
});
