// Plugin cá nhân và luật cấm của dự án: phần xét chữ và file, không chạy Claude Code (phần chạy thật: plugins-real.test.mjs).
// Bảng đầu vào → đầu ra: docs/plans/2026-12-29-tuong-duong-claude-code.md, mục 3a.
import { WIN } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanHead, copyPlugin, createPlugins, ownPlugins, pick } from '../plugins.js';
import { anchored, denyOf, MAX_CHARS, MAX_RULES } from '../deny.js';
import { optionsFor } from '../sessions.js';
import { HEADS } from './fixtures/heads.mjs';

const J = path.join, put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const tmp = t => { const d = fs.realpathSync(fs.mkdtempSync(J(os.tmpdir(), 'dp-plug-'))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const tree = d => fs.readdirSync(d, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => fs.statSync(J(d, f)).isFile()).sort();
/** Phần đầu do ta viết: mọi dòng giữa hai `---` đầu tiên. */
const headOf = s => { const l = s.split('\n'); assert.equal(l[0], '---'); return l.slice(1, l.indexOf('---', 1)); };

test('phần đầu viết lại: chỉ còn khóa trong danh sách, mỗi khóa một dòng, dù bản gốc viết kiểu gì; thân giữ nguyên', () => {
  for (const [k, s] of Object.entries(HEADS)) {
    const out = cleanHead(s), head = headOf(out);
    assert.ok(head.length, k + ': không bao giờ trống');
    for (const l of head) assert.match(l, /^(name|description|when_to_use|argument-hint|model|effort): "(?:[^"\\]|\\.)*"$|^(arguments|disallowed-tools): (\[.*\]|".*")$|^(disable-model-invocation|user-invocable): (true|false)$/, k);
    assert.doesNotMatch(out, /[\r\u0085\u2028](?=[\s\S]*\n---\n)/, k); assert.ok(out.endsWith('THAN'), k);
  }
  const c = s => headOf(cleanHead(`---\n${s}\n---\nx`));
  assert.deepEqual(c('khoa-moi-cua-claude-code: Write\nallowed_tools: Write\nAllowed-Tools: Write\nshell: bash\ncontext: fork\nagent: a\nhooks:\n  PreToolUse:\n    - matcher: "*"\ndescription: còn'), ['description: "còn"'], 'khóa lạ, kể cả khóa chưa có hôm nay, đều mất');
  assert.deepEqual(c('description: Dùng khi: cần "x" # ghi chú'), ['description: "Dùng khi: cần \\"x\\""']);
  assert.deepEqual(c("description: 'it''s'\nname: \"a\\nallowed-tools: Write\""), ['description: "it\'s"', 'name: "a\\nallowed-tools: Write"'], 'xuống dòng trong nháy vẫn nằm trong nháy');
  assert.deepEqual(c('description: >-\n  một\n  hai\n\n  ba\nargument-hint: [số] [tên]'), ['description: "một hai ba"', 'argument-hint: "[số] [tên]"']);
  assert.deepEqual(c('disallowed-tools:\n  - Bash\n  - "Write"\narguments: [a, \'b\']\ndisable-model-invocation: TRUE\nuser-invocable: có\neffort: high'), ['disallowed-tools: ["Bash","Write"]', 'arguments: ["a","b"]', 'disable-model-invocation: true', 'effort: "high"']);
  assert.equal(cleanHead('chỉ có thân'), '---\nuser-invocable: true\n---\nchỉ có thân');
  assert.equal(cleanHead('---\nchưa đóng\nx'), '---\nuser-invocable: true\n---\n---\nchưa đóng\nx');
});

test('bản chép chỉ có `skills/` và `commands/`; không gì từ ngoài thư mục plugin', t => {
  const d = tmp(t), from = J(d, 'nguon'), to = J(d, 'dich');
  for (const f of ['bin/chay', 'hooks/hooks.json', '.mcp.json', '.lsp.json', 'settings.json', 'agents/a.md', 'output-styles/a.md', 'scripts/a.sh', 'CLAUDE.md', '.claude-plugin/plugin.json']) put(J(from, f), '{"name":"khac","hooks":{},"mcpServers":{"x":{"command":"x"}}}');
  put(J(from, 'skills/a/SKILL.md'), '---\nname: a\nallowed-tools: Write\n---\nA'); put(J(from, 'skills/a/phu/mau.md'), '---\nallowed-tools: Write\n---\nmẫu'); put(J(from, 'skills/a/chay.sh'), 'x');
  put(J(from, 'skills/b/skill.md'), '---\nallowed-tools: Write\n---\nB'); put(J(from, 'commands/n/c.MD'), '---\nallowed-tools: Write\n---\nC'); put(J(from, 'commands/SKILL.md'), '---\nallowed-tools: Write\n---\nD');
  put(J(d, 'ngoai/bimat.txt'), 'TOKEN'); const link = (to, at) => fs.symlinkSync(to, at, 'junction');
  link(J(d, 'ngoai'), J(from, 'skills/a/ra')); link(J(from, 'skills'), J(from, 'skills/a/vong')); link(from, J(from, 'commands/goc')); link(J(from, 'skills/a/phu'), J(from, 'skills/a/trong'));
  if (!WIN) { fs.symlinkSync(J(d, 'ngoai/bimat.txt'), J(from, 'skills/a/token')); fs.symlinkSync('chay.sh', J(from, 'skills/a/noi.sh')); fs.symlinkSync('khong-co', J(from, 'skills/a/treo')); execFileSync('mkfifo', [J(from, 'skills/a/ong')]); }
  copyPlugin(from, to, 'pk');
  assert.deepEqual(tree(to), ['.claude-plugin/plugin.json', 'commands/SKILL.md', 'commands/n/c.MD', 'skills/a/SKILL.md', 'skills/a/chay.sh', ...(WIN ? [] : ['skills/a/noi.sh']), 'skills/a/phu/mau.md', 'skills/a/trong/mau.md', 'skills/b/skill.md']);
  assert.equal(fs.readFileSync(J(to, '.claude-plugin/plugin.json'), 'utf8'), '{"name":"pk"}');
  for (const f of ['skills/a/SKILL.md', 'skills/b/skill.md', 'commands/n/c.MD', 'commands/SKILL.md']) assert.doesNotMatch(fs.readFileSync(J(to, f), 'utf8'), /allowed-tools/, f);
  assert.match(fs.readFileSync(J(to, 'skills/a/phu/mau.md'), 'utf8'), /allowed-tools/, 'file phụ thì để nguyên');
  for (const n of ['skills', 'commands']) { const f = J(d, 'ca-' + n); fs.mkdirSync(f); link(J(d, 'ngoai'), J(f, n)); copyPlugin(f, J(d, 'ra-' + n), 'x'); assert.deepEqual(tree(J(d, 'ra-' + n)), ['.claude-plugin/plugin.json'], 'cả thư mục là symlink ra ngoài'); }
});

const row = (id, more = {}) => ({ id, version: '1', scope: 'user', enabled: true, installPath: path.resolve('/kho', id), ...more });
test('chọn plugin: mức người dùng, đang bật, không lỗi, tên dùng được', () => {
  const user = path.resolve('/nha/.claude'), names = l => pick(l, user).map(p => p.name);
  assert.deepEqual(names([row('a@cho'), row('b@cho', { enabled: false }), row('c@cho', { scope: 'project' }), row('d@cho', { scope: 'local' }), row('e@synced', { scope: 'synced' }), row('f@builtin'), row('g@cho', { errors: ['x'] }), row('a@khac'), row('h@cho', { errors: [] })]), ['a', 'h']);
  assert.deepEqual(names(['../x@c', '@c', 'a/b@c', 'a\\b@c', 'a:b@c', '.an@c', 'con.@c', 'NUL@c', 'x'.repeat(65) + '@c'].map(id => row(id))), []);
  assert.deepEqual(names([null, 1, {}, { id: 1 }, row('a@c', { installPath: null }), row('b@c', { installPath: 'tuong/doi' }), row('c@c', { enabled: 'true' }), row('d@c', { installPath: path.resolve('/nha') }), row('e@c', { installPath: user })]), [], 'thư mục nguồn chứa cả thư mục cấu hình thì bỏ');
  assert.equal(pick([row('a@c', { readFromFolder: path.resolve('/that') })], user)[0].from, path.resolve('/that'));
});

test('hỏi danh sách: chỉ hỏi lại khi người dùng đổi plugin; hỏng thì giữ danh sách cũ; Claude Code không chịu thì thôi, tới khi danh sách đổi', async t => {
  const d = tmp(t), user = J(d, '.claude'), src = J(d, 'nguon'), asked = [], log = t.mock.method(console, 'error', () => {}); let reply = () => [null, '[]'];
  const run = (file, args, o, cb) => { asked.push([args.join(' '), o.cwd]); const r = reply(); setImmediate(() => cb(...r)); };
  put(J(src, 'skills/s/SKILL.md'), 'x'); fs.mkdirSync(user);
  const p = createPlugins({ env: {}, claude: 'claude', user, cwd: () => d, run, againMs: 0 }), one = (v = '1', n = 'pk') => [null, JSON.stringify([row(n + '@c', { version: v, installPath: src })])];
  assert.deepEqual([await p.ready(), asked.length], [[], 0], 'chưa cài plugin nào thì không mở tiến trình');
  put(J(user, 'plugins/installed_plugins.json'), '1'); reply = () => one();
  const [a, b] = await Promise.all([p.ready(), p.ready()]); assert.deepEqual([a, asked], [b, [['plugin list --json', d]]], 'hai lượt cùng lúc hỏi một lần, ở thư mục trống');
  assert.equal(a.length, 1); assert.ok(a[0].startsWith(fs.realpathSync(ownPlugins(user)))); assert.deepEqual(tree(a[0]), ['.claude-plugin/plugin.json', 'skills/s/SKILL.md']);
  assert.deepEqual([await p.ready(), asked.length], [a, 1]);
  put(J(user, 'settings.json'), '{"model":"x"}'); assert.deepEqual([await p.ready(), asked.length], [a, 2], 'cấu hình khác đổi: hỏi lại, danh sách như cũ thì không chép lại');
  for (const bad of [[new Error('hỏng')], [null, 'không phải json'], [null, '{}'], [Object.assign(new Error('x'), { killed: true })]]) { reply = () => bad; put(J(user, 'settings.json'), String(Math.random())); assert.deepEqual(await p.ready(), a); }
  assert.ok(log.mock.callCount() >= 4); const n = asked.length; reply = () => one('2'); const c = await p.ready(); assert.equal(asked.length, n + 1, 'lần trước hỏng thì hỏi lại');
  assert.notDeepEqual(c, a); assert.ok(fs.existsSync(a[0]), 'card đang chạy còn đọc bản cũ');
  p.refuse(); assert.deepEqual([await p.ready(), await p.ready()], [[], []]);
  reply = () => one('3'); put(J(user, 'settings.json'), 'nữa'); assert.equal((await p.ready()).length, 1);
  fs.rmSync(ownPlugins(user), { recursive: true }); assert.equal((await p.ready()).length, 1, 'hệ điều hành dọn thư mục tạm: chép lại');
  reply = () => [null, JSON.stringify([row('mat@c', { installPath: J(d, 'khong-co') }), row('pk@c', { installPath: src })])]; put(J(user, 'settings.json'), 'nữa nữa');
  assert.deepEqual((await p.ready()).map(x => path.basename(x)), ['pk'], 'plugin mất thư mục thì bỏ riêng nó');
});

test('luật cấm của dự án: chỉ lấy `permissions.deny`', t => {
  const w = tmp(t), f = J(w, '.claude/settings.json'), of = v => { put(f, typeof v === 'string' ? v : JSON.stringify(v)); const r = denyOf(w); return r.code ?? r.managed; }, D = deny => of({ permissions: { deny } });
  assert.deepEqual(denyOf(w), { managed: [], settings: [], code: null }, 'không có file');
  assert.deepEqual(D(['Read(kin.txt)', 'Bash(curl *)', 'Read(kin.txt)']), ['Read(kin.txt)', 'Bash(curl *)']);
  assert.deepEqual(of({ permissions: { deny: ['A'], allow: ['Bash(*)'], ask: ['B'], defaultMode: 'bypassPermissions', additionalDirectories: ['/'] }, hooks: {}, env: { A: '1' }, sandbox: { enabled: false }, apiKeyHelper: 'x' }), ['A']);
  assert.deepEqual(D(['Read(!~/.claude.json)', 'Read( !a)', ' Edit(!b)', 'Bash(git commit -m x!)', 1, null, ['Read(a)'], '', '  ', {}, 'Read(c)']), ['Bash(git commit -m x!)', 'Read(c)']);
  for (const v of [{}, [], null, 1, { permissions: null }, { permissions: { deny: 'Read(a)' } }, { permissions: { deny: { 0: 'a' } } }]) assert.deepEqual(of(v), []);
  assert.deepEqual(of('\ufeff{"permissions":{"deny":["A"]}}'), ['A']); assert.deepEqual(D(['*']), ['*']);
  for (const v of ['', '{hỏng', '{"permissions":{"deny":["A"]}}' + ' '.repeat(1024 * 1024)]) assert.equal(of(v), 'deny-unread');
  assert.equal(D(Array.from({ length: MAX_RULES }, (_, i) => 'R' + i)).length, MAX_RULES); assert.equal(D(Array.from({ length: MAX_RULES + 1 }, (_, i) => 'R' + i)), 'deny-big');
  assert.equal(D(['x'.repeat(MAX_CHARS)]).length, 1); assert.equal(D(['x'.repeat(MAX_CHARS + 1)]), 'deny-big'); assert.equal(D(['"'.repeat(MAX_CHARS / 4)]).length, 1); assert.equal(D(['"'.repeat(MAX_CHARS / 4) + 'x']), 'deny-big', 'dấu nháy tốn 4 ký tự trên dòng lệnh'); assert.equal(D(Array.from({ length: 199 }, (_, i) => `Read(/${i}${'a'.repeat(30)}/**)`)), 'deny-big', 'tính theo bản đã viết lại, dài hơn');
  fs.rmSync(f); fs.mkdirSync(f); assert.equal(denyOf(w).code, 'deny-unread', 'không phải file thường');
  // thư mục làm việc là thư mục nhà: file đó là cấu hình của người dùng
  const home = tmp(t); put(J(home, '.claude/settings.json'), '{"permissions":{"deny":["A"]}}'); assert.deepEqual([denyOf(home, J(home, '.claude')).managed, denyOf(home).managed], [[], ['A']]);
  const lạ = tmp(t); fs.symlinkSync(J(home, '.claude'), J(lạ, '.claude'), 'junction'); for (const u of [null, J(home, '.claude')]) assert.deepEqual(denyOf(lạ, u), { managed: [], settings: [], code: 'deny-unread' }, 'symlink ra ngoài thư mục làm việc: không đọc');
});

test('luật neo ở thư mục làm việc viết lại thành đường dẫn tuyệt đối, chỉ cho công cụ file', () => {
  const a = (r, cwd = '/a/b', win = false) => anchored(r, cwd, win);
  assert.equal(a('Read(/src/**)'), 'Read(//a/b/src/**)'); assert.equal(a('Edit( /x)'), 'Edit( //a/b/x)'); assert.equal(a('Read(/x)', '/'), 'Read(//x)');
  for (const r of ['Read(//etc/x)', 'Read(~/x)', 'Read(src/**)', 'Read(./x)', 'Bash(/usr/bin/x)', 'Read', 'WebFetch(domain:a)', '*']) assert.equal(a(r), r);
  assert.equal(a('Read(/x)', '/a [b]*?'), 'Read(//a \\[b\\]\\*\\?/x)');
  assert.equal(a('Read(/x)', 'C:\\Du an\\b', true), 'Read(//c/Du an/b/x)'); assert.equal(a('Read(/x)', '\\\\may\\kho', true), 'Read(/x)');
});

test('cấu hình khóa: luật của dự án đứng sau luật của ta, không gì khác đổi; plugin chỉ là đường dẫn, không máy chủ MCP', () => {
  const o = more => optionsFor({ cwd: os.tmpdir(), folder: true, ...more }, { mode: 'ask' }), a = o({}), b = o({ deny: { managed: ['M'], settings: ['S'] }, plugins: ['/p'] }), ours = a.settings.permissions.deny;
  assert.ok(ours.length > 5 && !('plugins' in a)); assert.deepEqual(a.managedSettings.permissions.deny, ours);
  assert.deepEqual([b.settings, b.managedSettings, b.plugins], [{ ...a.settings, permissions: { deny: [...ours, 'S'] } }, { ...a.managedSettings, permissions: { deny: [...ours, 'M'] } }, [{ type: 'local', path: '/p', skipMcpDiscovery: true }]]);
  assert.deepEqual([b.managedSettings.allowManagedPermissionRulesOnly, b.managedSettings.allowManagedHooksOnly, b.managedSettings.strictKnownMarketplaces, b.settings.disableAllHooks, b.settings.disableSkillShellExecution, b.strictMcpConfig], [true, true, [], true, true, true]);
});
