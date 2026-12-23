// Tài khoản: `spawn` và `query` giả, thư mục tạm. Không gọi Claude thật, không đụng ~/.deskpocket.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createAccounts, envFor, modelList, FALLBACK } from '../accounts.js';
import { check, FROM_DAEMON } from '../../src/wire.js';

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-acct-')));
const until = async (f, what) => { const end = Date.now() + 3000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 2)); } };
const CFG = { model: 'opus', mode: 'ask', effort: 'low', folder: null };

/** `who(env)` → thông tin tài khoản, hoặc ném lỗi. Lượt thật chạy `script(options)`. */
function world({ who = () => ({ tokenSource: 'none' }), script = async function* () {} } = {}) {
  const dir = tmp(), out = [], spawns = [], w = { who };
  const query = ({ prompt, options }) => {
    if (!options.tools.length) return { accountInfo: async () => w.who(options.env), supportedModels: async () => [{ value: 'opus', displayName: 'Opus', resolvedModel: 'claude-opus-5-6' }] };
    const it = (async function* () { await prompt[Symbol.asyncIterator]().next(); yield* script(options); })();
    return Object.assign(it, { interrupt: async () => {}, getContextUsage: async () => ({ percentage: 1 }) });
  };
  const spawn = (cmd, args, opts) => {
    const c = Object.assign(new EventEmitter(), { cmd, args, opts, killed: null, stdout: { resume() {} }, stderr: { resume() {} }, kill(s) { c.killed = s; setImmediate(() => c.emit('exit', null)); } });
    spawns.push(c);
    return c;
  };
  const make = (extra = {}) => createAccounts({ dir, query, spawn, claude: '/claude', allowBypass: false, emit: m => { assert.equal(check(FROM_DAEMON, m), null, JSON.stringify(m)); out.push(m); }, ...extra });
  const a = make();
  const add = async () => (await a.handle['acct-add']({})).id;
  return { dir, out, spawns, w, a, make, add, get: id => a.list().find(x => x.id === id) };
}

test('modelList', () => {
  const row = (value, displayName, resolvedModel) => ({ value, displayName, resolvedModel });
  assert.deepEqual(modelList([row('default', 'Default (recommended)', 'claude-opus-5-6'), row('opus', 'Opus 5.6', 'claude-opus-5-6'),
    row('fable', 'Fable', 'claude-fable-5-2'), row('sonnet', 'Sonnet', 'claude-sonnet-5'), row('claude-opus-5-5', 'Opus 5.5', 'claude-opus-5-5')]),
    [{ id: 'opus', name: 'Opus 5.6' }, { id: 'fable', name: 'Fable 5.2' }, { id: 'sonnet', name: 'Sonnet 5' }]);
  assert.deepEqual(modelList([]), FALLBACK);
  assert.deepEqual(modelList(null), FALLBACK);
});

test('envFor: main nguyên vẹn; tài khoản khác có thư mục riêng và không còn biến đăng nhập của máy', () => {
  const env = { PATH: '/bin', ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't', CLAUDE_CODE_OAUTH_TOKEN: 'o', CLAUDE_CODE_USE_BEDROCK: '1', ANTHROPIC_BASE_URL: 'u' };
  assert.equal(envFor('main', '/d', env), env);
  assert.equal('CLAUDE_CONFIG_DIR' in envFor('main', '/d', env), false);
  assert.deepEqual(envFor('a1b2c3d4e', '/d', env), { PATH: '/bin', ANTHROPIC_BASE_URL: 'u', CLAUDE_CONFIG_DIR: '/d/accounts/a1b2c3d4e' });
});

test('thêm, đổi tên, mở lại: danh sách còn nguyên; file 0600, thư mục 0700; tối đa 8; tên và màu sai bị từ chối', async () => {
  const { dir, a, add, make, out } = world();
  assert.deepEqual(a.list().map(x => [x.id, x.name, x.color, x.main, x.auth]), [['main', 'Cá nhân', 'peri', true, null]]);
  const id = await add();
  assert.match(id, /^a[0-9a-f]{8}$/);
  assert.deepEqual(out.at(-1).list.map(x => [x.name, x.color]), [['Cá nhân', 'peri'], ['Tài khoản 2', 'mint']]);
  assert.deepEqual(await a.handle['acct-set']({ acct: id, name: '  Việc công ty ', color: 'rose' }), { ok: true });
  for (const [name, color] of [['', 'rose'], ['   ', 'rose'], ['x'.repeat(25), 'rose'], [1, 'rose'], ['x', 'red'], ['x', '__proto__']])
    assert.equal((await a.handle['acct-set']({ acct: id, name, color })).ok, false, `${name} ${color}`);
  assert.equal((await a.handle['acct-set']({ acct: 'lạ', name: 'x', color: 'rose' })).ok, false);
  assert.equal(fs.statSync(path.join(dir, 'accounts.json')).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.join(dir, 'accounts', id)).mode & 0o777, 0o700);
  assert.deepEqual(make().list().map(x => [x.id, x.name, x.color]), [['main', 'Cá nhân', 'peri'], [id, 'Việc công ty', 'rose']]);
  for (let i = 0; i < 6; i++) assert.ok(await add());
  assert.match((await a.handle['acct-add']({})).message, /Tối đa 8/);
});

test('file hỏng, id lạ trong file: không ném lỗi, không tạo hay xóa gì ngoài thư mục', () => {
  const { dir, make } = world();
  const f = path.join(dir, 'accounts.json'), outside = path.join(dir, 'x');
  fs.writeFileSync(f, '{hỏng');
  assert.deepEqual(make().list().map(x => x.id), ['main']);
  assert.ok(fs.readdirSync(dir).some(n => n.startsWith('accounts.json.hong-')), 'file hỏng được giữ lại');
  fs.writeFileSync(f, JSON.stringify({ version: 1, list: [{ id: '../x', name: 'a', color: 'peri' }, { id: 'a00000000', name: 'ok', color: 'mint' }, { id: 'a00000000', name: 'trùng', color: 'mint' },
    { id: 'a11111111', name: '', color: 'mint' }, { id: 'a22222222', name: 'x', color: 'đỏ' }, null, 'x', { id: 'main', name: 'Tôi', color: 'rose' }] }));
  assert.deepEqual(make().list().map(x => [x.id, x.name]), [['main', 'Tôi'], ['a00000000', 'ok']]);
  assert.equal(fs.existsSync(outside), false);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'accounts')), ['a00000000']);
});

test('đăng nhập: xong thì hỏi lại; hỏng thì báo và thử lại được; hủy thì không báo lỗi; quá giờ thì thôi chờ', async () => {
  const { a, add, get, spawns, w, dir } = world();
  const id = await add();
  await until(() => get(id).auth === false, 'biết là chưa đăng nhập');
  for (const kind of ['x', ['claude'], null, '__proto__']) assert.match((await a.handle['acct-login']({ acct: id, kind })).message, /không hợp lệ/);
  assert.equal(spawns.length, 0);
  assert.deepEqual(await a.handle['acct-login']({ acct: id, kind: 'claude' }), { ok: true });
  assert.deepEqual([spawns[0].cmd, spawns[0].args, spawns[0].opts.env.CLAUDE_CONFIG_DIR, spawns[0].opts.stdio], ['/claude', ['auth', 'login', '--claudeai'], path.join(dir, 'accounts', id), ['pipe', 'pipe', 'pipe']]);
  assert.equal(get(id).login, 'claude');
  assert.match((await a.handle['acct-login']({ acct: id, kind: 'claude' })).message, /đang chờ/);
  spawns[0].emit('exit', 1); // đóng cửa sổ đăng nhập giữa chừng
  await until(() => get(id).error, 'báo đăng nhập chưa xong');
  assert.deepEqual([get(id).login, get(id).auth], [null, false]);
  await a.handle['acct-login']({ acct: id, kind: 'console' });
  assert.deepEqual([spawns[1].args, get(id).error], [['auth', 'login', '--console'], null]);
  assert.deepEqual(await a.handle['acct-cancel']({ acct: id }), { ok: true });
  assert.equal(spawns[1].killed, 'SIGTERM');
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual([get(id).login, get(id).error], [null, null], 'hủy không phải là lỗi');
  await a.handle['acct-login']({ acct: id, kind: 'claude' });
  w.who = env => env.CLAUDE_CONFIG_DIR ? { email: 'b@c.d', subscriptionType: 'pro' } : { tokenSource: 'none' };
  spawns[2].emit('exit', 0);
  await until(() => get(id).auth === true, 'đã đăng nhập');
  assert.deepEqual([get(id).email, get(id).plan, get(id).login, get(id).models, get('main').auth], ['b@c.d', 'pro', null, [{ id: 'opus', name: 'Opus 5.6' }], null]);
  assert.match((await a.handle['acct-login']({ acct: id, kind: 'claude' })).message, /đã đăng nhập/);
  // Claude Code báo đăng nhập xong mà hỏi lại không thấy: nói ra, không lặng lẽ về "chưa đăng nhập"
  const u = world(), id3 = await u.add();
  await until(() => u.get(id3).auth === false, 'chưa đăng nhập');
  await u.a.handle['acct-login']({ acct: id3, kind: 'claude' });
  u.spawns[0].emit('exit', 0);
  await until(() => u.get(id3).error, 'báo chưa thấy đăng nhập');
  assert.deepEqual([u.get(id3).auth, u.get(id3).login], [false, null]);
  // quá giờ
  const t = world(), slow = t.make({ loginMs: 5 }), id2 = (await slow.handle['acct-add']({})).id, of = () => slow.list().find(x => x.id === id2);
  await slow.handle['acct-login']({ acct: id2, kind: 'claude' });
  await until(() => of().error, 'hết giờ');
  assert.equal(of().login, null);
});

test('máy bận nên hỏi lại bị lỗi: tab đang đăng nhập vẫn là đang đăng nhập; chưa từng biết thì coi là chưa', async () => {
  const { a, w, get } = world({ who: () => ({ email: 'a@b.c', subscriptionType: 'max' }) });
  await a.refresh();
  assert.equal(get('main').auth, true);
  w.who = () => { throw new Error('bận'); };
  await a.refresh();
  assert.deepEqual([get('main').auth, get('main').email], [true, 'a@b.c']);
  const b = world({ who: () => { throw new Error('bận'); } });
  await b.a.refresh();
  assert.equal(b.get('main').auth, false);
});

test('refresh(maxAge): tab chưa đăng nhập luôn được hỏi lại, tab đã đăng nhập thì chờ tới hạn', async () => {
  let n = 0;
  const { a, w } = world({ who: () => { n++; return { email: 'a@b.c' }; } });
  await a.refresh(); await a.refresh(3600_000);
  assert.equal(n, 1);
  w.who = () => { n++; return { tokenSource: 'none' }; };
  await a.refresh(); await a.refresh(3600_000);
  assert.equal(n, 3);
});

test('main không xóa, không đăng xuất được; tab đang chạy cũng không; tab lạ báo không còn', async () => {
  let hold;
  const { a, add, spawns, out } = world({ script: async function* () { await new Promise(r => { hold = r; }); } });
  for (const t of ['acct-remove', 'acct-logout']) assert.match((await a.handle[t]({ acct: 'main' })).message, /của máy/);
  for (const t of ['acct-remove', 'acct-logout', 'acct-set', 'acct-login', 'acct-cancel', 'acct-check']) for (const acct of ['lạ', undefined, '__proto__', ['main']])
    assert.match((await a.handle[t]({ acct, name: 'x', color: 'peri', kind: 'claude' })).message, /không còn/);
  const id = await add();
  assert.deepEqual(await a.of(id).ask({ text: 'x', cfg: CFG, msg: randomUUID() }), { ok: true });
  for (const t of ['acct-remove', 'acct-logout']) assert.match((await a.handle[t]({ acct: id })).message, /đang chạy/);
  assert.equal(spawns.length, 0);
  assert.equal(out.find(m => m.t === 'root').acct, id);
  a.disconnectAll(); hold?.();
});

test('đăng xuất và xóa: chỉ thư mục của tài khoản đó mất; đăng xuất hỏng thì chưa xóa', async () => {
  const { a, add, get, spawns, dir, w } = world({ who: env => env.CLAUDE_CONFIG_DIR ? { email: 'b@c.d' } : { tokenSource: 'none' } });
  const one = await add(), two = await add();
  await until(() => get(one).auth && get(two).auth, 'cả hai đã đăng nhập');
  const exit = code => until(() => spawns.at(-1) && !spawns.at(-1).over, 'gọi claude').then(() => { const c = spawns.at(-1); c.over = true; c.emit('exit', code); });
  let r = a.handle['acct-remove']({ acct: one }); await exit(1);
  assert.match((await r).message, /chưa xóa/);
  assert.ok(get(one) && fs.existsSync(path.join(dir, 'accounts', one)));
  r = a.handle['acct-logout']({ acct: one }); w.who = () => ({ tokenSource: 'none' }); await exit(0);
  assert.deepEqual(await r, { ok: true });
  assert.deepEqual([spawns.at(-1).args, spawns.at(-1).opts.env.CLAUDE_CONFIG_DIR, get(one).auth], [['auth', 'logout'], path.join(dir, 'accounts', one), false]);
  // xóa luôn đăng xuất lại: daemon có thể đang tưởng là chưa đăng nhập trong khi vừa đăng nhập xong. Lúc đó đăng xuất hỏng không chặn xóa
  r = a.handle['acct-remove']({ acct: one }); await exit(1);
  assert.deepEqual(await r, { ok: true });
  assert.deepEqual(spawns.at(-1).args, ['auth', 'logout']);
  assert.deepEqual([fs.readdirSync(path.join(dir, 'accounts')), a.list().map(x => x.id), a.of(one)], [[two], ['main', two], undefined]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'accounts.json'), 'utf8')).list.map(x => x.id), ['main', two]);
});

test('hai tài khoản cùng một thư mục: lượt sau chờ thư mục; id card không trùng; tin mang đúng acct', async () => {
  const work = tmp();
  const { a, add, out } = world({ script: async function* (o) {
    yield { type: 'system', subtype: 'init', session_id: randomUUID() };
    await o.hooks.PreToolUse[0].hooks[0]({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: path.join(work, 'a.txt') } }, 't', { signal: new AbortController().signal }).catch(() => {});
    const sig = o.abortController.signal;
    await new Promise((_, rej) => sig.aborted ? rej(new Error('hủy')) : sig.addEventListener('abort', () => rej(new Error('hủy'))));
  } });
  const id = await add(), cfg = { ...CFG, folder: work };
  await a.of('main').ask({ text: 'A', cfg, msg: randomUUID() });
  await new Promise(r => setTimeout(r, 20));
  await a.of(id).ask({ text: 'B', cfg, msg: randomUUID() });
  await until(() => out.some(m => m.t === 'update' && m.patch.busy === 'đang chờ thư mục (nhánh khác đang làm)…'), 'tab hai chờ thư mục');
  const roots = out.filter(m => m.t === 'root');
  assert.deepEqual(roots.map(m => [m.acct, m.id]), [['main', 'd1'], [id, id + '-d1']]);
  assert.equal(out.find(m => m.patch?.busy?.startsWith('đang chờ thư mục')).card, id + '-d1');
  assert.deepEqual(a.list().map(x => x.folders), [[work], [work]]);
  a.disconnectAll(); await a.idle();
});
