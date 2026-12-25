// Tài khoản: `spawn` và `query` giả, thư mục nhà giả trong thư mục tạm. Không gọi Claude thật, không đụng ~/.claude* hay ~/.deskpocket.
import { mode, modeOf } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createAccounts, envFor, goodId, modelList, FALLBACK } from '../accounts.js';
import { check, FROM_DAEMON } from '../../src/wire.js';

const dirs = []; process.on('exit', () => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-acct-'))); dirs.push(d); return d; };
const until = async (f, what) => { const end = Date.now() + 3000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 2)); } };
const CFG = { model: 'opus', mode: 'ask', effort: 'low', folder: null };

/** `who(env)` → thông tin tài khoản, hoặc ném lỗi. Lượt thật chạy `script(options)`. */
function world({ who = () => ({ tokenSource: 'none' }), script = async function* () {}, blobOpts } = {}) {
  const root = tmp(), home = path.join(root, 'home'), dir = path.join(home, '.deskpocket'), out = [], spawns = [], w = { who }; // `root` chỉ của ca này: đếm được thứ lọt ra ngoài thư mục nhà giả
  fs.mkdirSync(home);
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
  const make = (extra = {}) => createAccounts({ home, query, spawn, claude: '/claude', allowBypass: false, blobOpts, emit: m => { assert.equal(check(FROM_DAEMON, m), null, JSON.stringify(m)); out.push(m); }, ...extra });
  const a = make();
  let n = 0;
  const add = async (inst = 'claude-t' + ++n) => (await a.handle['acct-add']({ inst })).id;
  return { home, dir, out, spawns, w, a, make, add, get: id => a.list().find(x => x.id === id) };
}

test('modelList', () => {
  const row = (value, displayName, resolvedModel) => ({ value, displayName, resolvedModel });
  assert.deepEqual(modelList([row('default', 'Default (recommended)', 'claude-opus-5-6'), row('opus', 'Opus 5.6', 'claude-opus-5-6'),
    row('fable', 'Fable', 'claude-fable-5-2'), row('sonnet', 'Sonnet', 'claude-sonnet-5'), row('claude-opus-5-5', 'Opus 5.5', 'claude-opus-5-5')]),
    [{ id: 'opus', name: 'Opus 5.6' }, { id: 'fable', name: 'Fable 5.2' }, { id: 'sonnet', name: 'Sonnet 5' }]);
  assert.deepEqual(modelList([]), FALLBACK);
  assert.deepEqual(modelList(null), FALLBACK);
});

test('agent: có file chạy Claude Code hay không, xem lại mỗi lần gửi danh sách', () => {
  const { make, home } = world(), exe = path.join(home, 'claude-gia');
  const a = make({ claude: exe });
  assert.equal(a.list()[0].agent, false);
  fs.writeFileSync(exe, '');
  assert.equal(a.list()[0].agent, true, 'cài thêm sau: lần gửi kế tiếp đã biết');
});

test('envFor: claude nguyên vẹn; instance khác có thư mục riêng trong thư mục nhà và không còn biến đăng nhập của máy', () => {
  const env = { PATH: '/bin', ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't', CLAUDE_CODE_OAUTH_TOKEN: 'o', CLAUDE_CODE_USE_BEDROCK: '1', ANTHROPIC_BASE_URL: 'u' };
  assert.deepEqual(envFor('claude', '/h', env), env);
  assert.equal('CLAUDE_CONFIG_DIR' in envFor('claude', '/h', { ...env, CLAUDE_CONFIG_DIR: '/h/.claude-worker' }), false, 'daemon chạy từ một instance khác: tab claude vẫn là mặc định');
  assert.equal('CLAUDE_CONFIG_DIR' in envFor('claude', '/h', env), false);
  assert.equal(envFor('claude-worker', '/h', { ...env, CLAUDE_CODE_USE_POWERSHELL_TOOL: '1' }).CLAUDE_CODE_USE_POWERSHELL_TOOL, '1', 'không phải biến đăng nhập');
  assert.deepEqual(envFor('claude-worker', '/h', env), { PATH: '/bin', ANTHROPIC_BASE_URL: 'u', CLAUDE_CONFIG_DIR: path.join('/h', '.claude-worker') });
});

test('envFor trên Windows: tên biến viết hoa thường kiểu nào cũng là một biến', { skip: process.platform !== 'win32' && 'chỉ Windows không phân biệt hoa thường ở tên biến' }, () => {
  const env = { Path: 'p', Anthropic_Api_Key: 'k', claude_config_dir: 'x' };
  assert.deepEqual(envFor('claude', '/h', env), { Path: 'p', Anthropic_Api_Key: 'k' });
  assert.deepEqual(envFor('claude-w', '/h', env), { Path: 'p', CLAUDE_CONFIG_DIR: path.join('/h', '.claude-w') });
});

const BAD = ['../x', 'claude/../x', 'claude-/../x', 'Claude-A', 'claude-', 'claude--a', 'claude-a-', 'claude-a b', 'claude-á', 'claude-a\n', '.claude', 'claudex', 'main', '', 'claude-' + 'a'.repeat(34),
  ['claude'], ['claude-a'], { toString: () => 'claude-a' }, null, undefined, 1];

test('tên instance: chỉ đúng dạng claude hoặc claude-<tên>, là chuỗi, tối đa 40 ký tự', () => {
  for (const id of ['claude', 'claude-a', 'claude-worker', 'claude-my-team-2', 'claude-' + 'a'.repeat(33)]) assert.equal(goodId(id), true, id);
  for (const id of BAD) assert.equal(goodId(id), false, String(id));
});

test('thêm, đổi tên, mở lại: danh sách còn nguyên; file 0600, thư mục 0700; tối đa 8; tên và màu sai bị từ chối', async () => {
  const { home, dir, a, add, make, out, spawns } = world();
  assert.deepEqual(a.list().map(x => [x.id, x.name, x.color, x.main, x.auth]), [['claude', 'Cá nhân', 'peri', true, null]]);
  assert.equal(fs.existsSync(path.join(home, '.claude')), false, 'claude: không tạo gì');
  const id = await add('claude-worker');
  assert.equal(id, 'claude-worker');
  assert.deepEqual(out.at(-1).list.map(x => [x.name, x.color, x.main]), [['Cá nhân', 'peri', true], ['Worker', 'mint', false]]);
  assert.match((await a.handle['acct-add']({ inst: id })).message, /đang mở/);
  assert.deepEqual(await a.handle['acct-set']({ acct: id, name: '  Việc công ty ', color: 'rose' }), { ok: true });
  for (const [name, color] of [['', 'rose'], ['   ', 'rose'], ['x'.repeat(25), 'rose'], [1, 'rose'], ['x', 'red'], ['x', '__proto__']])
    assert.equal((await a.handle['acct-set']({ acct: id, name, color })).ok, false, `${name} ${color}`);
  assert.equal((await a.handle['acct-set']({ acct: 'lạ', name: 'x', color: 'rose' })).ok, false);
  assert.equal(modeOf(dir), mode(0o700));
  assert.equal(modeOf(path.join(dir, 'accounts.json')), mode(0o600));
  assert.equal(modeOf(path.join(home, '.claude-worker')), mode(0o700));
  assert.deepEqual(fs.readdirSync(dir), ['accounts.json'], 'không còn thư mục accounts/');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'accounts.json'), 'utf8')).version, 2);
  assert.deepEqual(make().list().map(x => [x.id, x.name, x.color]), [['claude', 'Cá nhân', 'peri'], [id, 'Việc công ty', 'rose']]);
  assert.equal((await add('claude-' + 'a'.repeat(33))), 'claude-' + 'a'.repeat(33));
  assert.equal(a.list().at(-1).name.length, 24, 'tên tab không dài quá 24');
  for (let i = 0; i < 5; i++) assert.ok(await add());
  assert.match((await a.handle['acct-add']({ inst: 'claude-nine' })).message, /Tối đa 8/);
  assert.equal(fs.existsSync(path.join(home, '.claude-nine')), false, 'bị từ chối thì không tạo thư mục');
  assert.equal(spawns.length, 0);
});

test('tên sai: không mở tab, không tạo gì trong hay ngoài thư mục nhà giả', async () => {
  const { home, a, out } = world();
  const before = [fs.readdirSync(home), fs.readdirSync(path.dirname(home))];
  for (const inst of BAD) assert.match((await a.handle['acct-add']({ inst })).message, /Tên instance/, String(inst));
  assert.deepEqual([fs.readdirSync(home), fs.readdirSync(path.dirname(home))], before);
  assert.deepEqual([a.list().map(x => x.id), out.length], [['claude'], 0]);
});

test('mở instance có sẵn: không đổi quyền, không ghi đè gì trong đó; file và symlink cùng tên thì từ chối', async () => {
  const { home, a, add } = world(), d = path.join(home, '.claude-old'), outside = tmp();
  fs.mkdirSync(d, { mode: 0o755 });
  fs.writeFileSync(path.join(d, '.credentials.json'), 'bí mật');
  fs.writeFileSync(path.join(d, 'settings.json'), '{"a":1}');
  assert.equal(await add('claude-old'), 'claude-old');
  assert.equal(modeOf(d), mode(0o755));
  assert.deepEqual([fs.readdirSync(d).sort(), fs.readFileSync(path.join(d, '.credentials.json'), 'utf8'), fs.readFileSync(path.join(d, 'settings.json'), 'utf8')],
    [['.credentials.json', 'settings.json'], 'bí mật', '{"a":1}']);
  fs.symlinkSync(outside, path.join(home, '.claude-link'));
  fs.symlinkSync(path.join(home, 'chua-co'), path.join(home, '.claude-dangling'));
  fs.writeFileSync(path.join(home, '.claude-file'), 'x');
  for (const inst of ['claude-link', 'claude-dangling', 'claude-file']) assert.match((await a.handle['acct-add']({ inst })).message, /thư mục thật/, inst);
  assert.deepEqual([fs.readdirSync(outside), fs.existsSync(path.join(home, 'chua-co')), fs.readFileSync(path.join(home, '.claude-file'), 'utf8')], [[], false, 'x']);
  assert.deepEqual(a.list().map(x => x.id), ['claude', 'claude-old']);
});

test('acct-list: instance trên đĩa chưa mở; không có instance đang mở, file, symlink, tên sai', async () => {
  const { home, a, add } = world();
  assert.deepEqual(await a.handle['acct-list']({}), { ok: true, list: [] }, 'claude đang mở');
  for (const d of ['.claude', '.claude-b', '.claude-a', '.claude-Sai', '.claude-', '.claudex', 'claude-khong-cham', '.claude-a.bak', '.ssh']) fs.mkdirSync(path.join(home, d));
  fs.writeFileSync(path.join(home, '.claude.json'), '{}');
  fs.writeFileSync(path.join(home, '.claude-file'), '');
  fs.symlinkSync(tmp(), path.join(home, '.claude-link'));
  assert.deepEqual((await a.handle['acct-list']({})).list, [], 'thư mục chưa có dấu của Claude Code (có thể của công cụ khác) thì không mời');
  fs.writeFileSync(path.join(home, '.claude-a', '.claude.json'), '{}'); fs.mkdirSync(path.join(home, '.claude-b', 'projects'));
  assert.deepEqual((await a.handle['acct-list']({})).list, ['claude-a', 'claude-b']);
  await add('claude-b'); await add('claude-new');
  assert.deepEqual((await a.handle['acct-list']({})).list, ['claude-a']);
  assert.deepEqual(await a.handle['acct-remove']({ acct: 'claude' }), { ok: true });
  assert.deepEqual((await a.handle['acct-list']({})).list, ['claude', 'claude-a'], 'đóng tab claude thì mở lại được');
  assert.equal(await add('claude'), 'claude');
  assert.deepEqual(a.list().map(x => [x.id, x.name, x.main]), [['claude-b', 'B', false], ['claude-new', 'New', false], ['claude', 'Cá nhân', true]]);
});

test('file hỏng, id lạ trong file, bản 1: không ném lỗi, không tạo hay xóa gì', () => {
  const { home, dir, make } = world();
  const f = path.join(dir, 'accounts.json'), row = (id, name = 'ok', color = 'mint') => ({ id, name, color });
  const tree = () => [fs.readdirSync(home).sort(), fs.readdirSync(dir).filter(n => !n.startsWith('accounts.json')), fs.readdirSync(path.dirname(home))];
  fs.writeFileSync(f, '{hỏng');
  assert.deepEqual(make().list().map(x => x.id), ['claude']);
  assert.ok(fs.readdirSync(dir).some(n => n.startsWith('accounts.json.hong-')), 'file hỏng được giữ lại');
  fs.mkdirSync(path.join(home, '.claude-a')); fs.mkdirSync(path.join(home, '.claude-b'));
  fs.symlinkSync(tmp(), path.join(home, '.claude-link'));
  const before = tree();
  fs.writeFileSync(f, JSON.stringify({ version: 2, list: [row('../x'), row('claude/../x'), row('Claude-A'), row('claude-'), row(['claude-a']), row('main'), row('a00000000'), row('claude-b'), row('claude-b', 'trùng'),
    row('claude-a', ''), row('claude-a', 'x', 'đỏ'), null, 'x', row('claude-mat'), row('claude-link'), row('claude', 'Tôi', 'rose'), row('claude-a', 'A')] }));
  assert.deepEqual(make().list().map(x => [x.id, x.name, x.main]), [['claude-b', 'ok', false], ['claude', 'Tôi', true], ['claude-a', 'A', false]], 'giữ thứ tự trong file; instance đã mất hay là symlink thì bỏ');
  assert.deepEqual(tree(), before);
  // bản 1: `main` thành `claude`, tab kiểu cũ thì bỏ (kể cả khi tên nó trông như instance)
  fs.writeFileSync(f, JSON.stringify({ version: 1, list: [row('a00000000'), row('main', 'Tôi', 'rose'), row('claude-a')] }));
  assert.deepEqual(make().list().map(x => [x.id, x.name, x.color]), [['claude', 'Tôi', 'rose']]);
  assert.deepEqual(JSON.parse(fs.readFileSync(f, 'utf8')), { version: 2, list: [row('claude', 'Tôi', 'rose')] });
  fs.writeFileSync(f, JSON.stringify({ version: 2, list: [row('claude-mat')] }));
  assert.deepEqual(make().list().map(x => [x.id, x.name]), [['claude', 'Cá nhân']], 'không còn tab nào dùng được: bắt đầu với claude');
  assert.deepEqual(tree(), before);
});

test('đăng nhập: xong thì hỏi lại; hỏng thì báo và thử lại được; hủy thì không báo lỗi; quá giờ thì thôi chờ', async () => {
  const { a, add, get, spawns, w, home } = world();
  const id = await add();
  await until(() => get(id).auth === false, 'biết là chưa đăng nhập');
  for (const kind of ['x', ['claude'], null, '__proto__']) assert.match((await a.handle['acct-login']({ acct: id, kind })).message, /không hợp lệ/);
  assert.equal(spawns.length, 0);
  assert.deepEqual(await a.handle['acct-login']({ acct: id, kind: 'claude' }), { ok: true });
  assert.deepEqual([spawns[0].cmd, spawns[0].args, spawns[0].opts.env.CLAUDE_CONFIG_DIR, spawns[0].opts.stdio], ['/claude', ['auth', 'login', '--claudeai'], path.join(home, '.' + id), ['pipe', 'pipe', 'pipe']]);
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
  assert.deepEqual([get(id).email, get(id).plan, get(id).login, get(id).models, get('claude').auth], ['b@c.d', 'pro', null, [{ id: 'opus', name: 'Opus 5.6' }], null]);
  assert.match((await a.handle['acct-login']({ acct: id, kind: 'claude' })).message, /đã đăng nhập/);
  // Claude Code báo đăng nhập xong mà hỏi lại không thấy: nói ra, không lặng lẽ về "chưa đăng nhập"
  const u = world(), id3 = await u.add();
  await until(() => u.get(id3).auth === false, 'chưa đăng nhập');
  await u.a.handle['acct-login']({ acct: id3, kind: 'claude' });
  u.spawns[0].emit('exit', 0);
  await until(() => u.get(id3).error, 'báo chưa thấy đăng nhập');
  assert.deepEqual([u.get(id3).auth, u.get(id3).login], [false, null]);
  // quá giờ
  const t = world(), slow = t.make({ loginMs: 5 }), id2 = (await slow.handle['acct-add']({ inst: 'claude-slow' })).id, of = () => slow.list().find(x => x.id === id2);
  await slow.handle['acct-login']({ acct: id2, kind: 'claude' });
  await until(() => of().error, 'hết giờ');
  assert.equal(of().login, null);
});

test('máy bận nên hỏi lại bị lỗi: tab đang đăng nhập vẫn là đang đăng nhập; chưa từng biết thì coi là chưa', async () => {
  const { a, w, get } = world({ who: () => ({ email: 'a@b.c', subscriptionType: 'max' }) });
  await a.refresh();
  assert.equal(get('claude').auth, true);
  w.who = () => { throw new Error('bận'); };
  await a.refresh();
  assert.deepEqual([get('claude').auth, get('claude').email], [true, 'a@b.c']);
  const b = world({ who: () => { throw new Error('bận'); } });
  await b.a.refresh();
  assert.equal(b.get('claude').auth, false);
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

test('đóng tab: không gọi claude, thư mục instance còn nguyên, mở lại được; tab cuối và tab đang chạy thì không; tab lạ báo không còn', async () => {
  const { home, dir, a, add, spawns, out, get } = world({ script: async function* (o) { const s = o.abortController.signal; await new Promise(r => s.aborted ? r() : s.addEventListener('abort', r)); }, who: env => env.CLAUDE_CONFIG_DIR ? { email: 'b@c.d' } : { tokenSource: 'none' } });
  assert.match((await a.handle['acct-remove']({ acct: 'claude' })).message, /tab cuối cùng/);
  assert.equal(a.handle['acct-logout'], undefined, 'không còn đăng xuất');
  for (const t of ['acct-remove', 'acct-set', 'acct-login', 'acct-cancel', 'acct-check']) for (const acct of ['lạ', 'main', undefined, '__proto__', ['claude']])
    assert.match((await a.handle[t]({ acct, name: 'x', color: 'peri', kind: 'claude' })).message, /không còn/);
  const id = await add('claude-w'), d = path.join(home, '.claude-w');
  fs.writeFileSync(path.join(d, '.credentials.json'), 'bí mật');
  await until(() => get(id).auth === true, 'đã đăng nhập');
  assert.deepEqual(await a.of(id).ask({ text: 'x', cfg: CFG, msg: randomUUID() }), { ok: true });
  assert.match((await a.handle['acct-remove']({ acct: id })).message, /đang chạy/);
  assert.equal(out.find(m => m.t === 'root').acct, id);
  a.disconnectAll(); await a.idle();
  assert.deepEqual(await a.handle['acct-remove']({ acct: id }), { ok: true });
  assert.deepEqual([spawns.length, a.list().map(x => x.id), a.of(id), fs.readdirSync(d), fs.readFileSync(path.join(d, '.credentials.json'), 'utf8'), modeOf(d)],
    [0, ['claude'], undefined, ['.credentials.json'], 'bí mật', mode(0o700)]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'accounts.json'), 'utf8')).list.map(x => x.id), ['claude']);
  assert.match((await a.handle['acct-remove']({ acct: id })).message, /không còn/, 'tin đóng thứ hai');
  assert.equal(await add('claude-w'), id);
  await until(() => get(id).auth === true, 'mở lại: vẫn đăng nhập');
  assert.equal(fs.readFileSync(path.join(d, '.credentials.json'), 'utf8'), 'bí mật');
  // đóng tab đang chờ đăng nhập: dừng tiến trình đăng nhập, không gọi gì thêm
  const w2 = world(), id2 = await w2.add();
  await until(() => w2.get(id2).auth === false, 'chưa đăng nhập');
  await w2.a.handle['acct-login']({ acct: id2, kind: 'claude' });
  assert.deepEqual(await w2.a.handle['acct-remove']({ acct: id2 }), { ok: true });
  assert.deepEqual([w2.spawns.length, w2.spawns[0].killed, w2.spawns[0].args], [1, 'SIGTERM', ['auth', 'login', '--claudeai']]);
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
  await a.of('claude').ask({ text: 'A', cfg, msg: randomUUID() });
  await new Promise(r => setTimeout(r, 20));
  await a.of(id).ask({ text: 'B', cfg, msg: randomUUID() });
  await until(() => out.some(m => m.t === 'update' && m.patch.busy === 'đang chờ thư mục (nhánh khác đang làm)…'), 'tab hai chờ thư mục');
  const roots = out.filter(m => m.t === 'root');
  assert.deepEqual(roots.map(m => [m.acct, m.id]), [['claude', 'd1'], [id, id + '-d1']]);
  assert.equal(out.find(m => m.patch?.busy?.startsWith('đang chờ thư mục')).card, id + '-d1');
  assert.deepEqual(a.list().map(x => x.folders), [[work], [work]]);
  a.disconnectAll(); await a.idle();
});

test('đóng tab: kho file của tab đó sạch, tab khác còn nguyên; mở lại cũng không lấy được file cũ', async () => {
  const { a, add } = world(), id = await add('claude-w'), put = acct => a.blobs(acct).put('a.txt', Buffer.from('x')).id;
  const mine = put(id), other = put('claude');
  assert.equal(a.blobs('lạ'), undefined);
  assert.deepEqual(await a.handle['acct-remove']({ acct: id }), { ok: true });
  assert.equal(a.blobs(id), undefined);
  await add('claude-w');
  assert.equal(a.blobs(id).hold([mine]).code, 'att-gone');
  assert.equal(a.blobs('claude').hold([other]).list.length, 1);
});

test('đóng tab: file trên đĩa của tab đó cũng bị xóa; tab khác không dùng được file của nhau', async () => {
  const root = path.join(tmp(), 'att'), { a, add } = world({ blobOpts: { root: () => root } }), id = await add('claude-w'), zip = Buffer.from([0x50, 0x4b, 0]);
  const z = a.blobs(id).put('a.zip', zip).id; a.blobs('claude').put('b.zip', zip);
  assert.equal(a.blobs('claude').hold([z], a.blobs('claude').box()).code, 'att-gone');
  assert.equal(fs.readdirSync(path.join(root, 'new')).length, 2);
  assert.deepEqual(await a.handle['acct-remove']({ acct: id }), { ok: true });
  assert.equal(fs.readdirSync(path.join(root, 'new')).length, 1);
});
