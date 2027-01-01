// Plugin cá nhân và luật cấm của dự án: phần xét chữ và file, không chạy Claude Code (phần chạy thật: plugins-real.test.mjs).
// Bảng đầu vào → đầu ra: docs/plans/2026-12-29-tuong-duong-claude-code.md, mục 3a.
import { WIN } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyPlugin, createPlugins, ownPlugins, pick } from '../plugins.js';
import { cleanHead } from '../skills.js';
import { anchored, denyOf, rooted, MAX_CHARS, MAX_RULES } from '../deny.js';
import { optionsFor } from '../sessions.js';
import { HEADS } from './fixtures/heads.mjs';

const J = path.join, put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const tmp = t => { const d = fs.realpathSync.native(fs.mkdtempSync(J(os.tmpdir(), 'dp-plug-'))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const tree = d => fs.readdirSync(d, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => fs.statSync(J(d, f)).isFile()).sort();
/** Phần đầu do ta viết: mọi dòng giữa hai `---` đầu tiên. */
const headOf = s => { const l = s.split('\n'); assert.equal(l[0], '---'); return l.slice(1, l.indexOf('---', 1)); };

test('phần đầu viết lại: chỉ còn khóa trong danh sách, mỗi khóa một dòng, dù bản gốc viết kiểu gì; thân giữ nguyên', () => {
  for (const [k, s] of Object.entries(HEADS)) {
    const out = cleanHead(s), head = headOf(out);
    assert.ok(head.length, k + ': không bao giờ trống'); assert.equal(cleanHead(out), out, k + ': lọc hai lần như một lần');
    for (const l of head) assert.match(l, /^(name|description|when_to_use|argument-hint): "(?:[^"\\]|\\.)*"$|^(arguments|disallowed-tools): (\[.*\]|".*")$|^(disable-model-invocation|user-invocable): (true|false)$/, k);
    assert.doesNotMatch(out, /[\r\u0085\u2028](?=[\s\S]*\n---\n)/, k); assert.ok(out.endsWith('THAN'), k);
  }
  const c = s => headOf(cleanHead(`---\n${s}\n---\nx`));
  assert.deepEqual(c('khoa-moi-cua-claude-code: Write\nallowed_tools: Write\nAllowed-Tools: Write\nshell: bash\ncontext: fork\nagent: a\nhooks:\n  PreToolUse:\n    - matcher: "*"\ndescription: còn'), ['description: "còn"'], 'khóa lạ, kể cả khóa chưa có hôm nay, đều mất');
  assert.deepEqual(c('description: Dùng khi: cần "x" # ghi chú'), ['description: "Dùng khi: cần \\"x\\""']);
  assert.deepEqual(c("description: 'it''s'\nname: \"a\\nallowed-tools: Write\""), ['description: "it\'s"', 'name: "a\\nallowed-tools: Write"'], 'xuống dòng trong nháy vẫn nằm trong nháy');
  assert.deepEqual(c('description: >-\n  một\n  hai\n\n  ba\nargument-hint: [số] [tên]'), ['description: "một hai ba"', 'argument-hint: "[số] [tên]"']);
  assert.deepEqual(c('disallowed-tools:\n  - Bash\n  - "Write"\narguments: [a, \'b\']\ndisable-model-invocation: TRUE\nuser-invocable: có\neffort: high\nmodel: opus'), ['disallowed-tools: ["Bash","Write"]', 'arguments: ["a","b"]', 'disable-model-invocation: true'], 'model và mức suy nghĩ là của người dùng');
  assert.deepEqual(c('"description": x\n\'name\': y'), ['description: "x"', 'name: "y"']);
  assert.equal(cleanHead('chỉ có thân'), '---\nuser-invocable: true\n---\nchỉ có thân');
  assert.equal(cleanHead('---\nchưa đóng\nx'), '---\nuser-invocable: true\n---\n---\nchưa đóng\nx');
});

test('phần tác giả tự giới hạn: đọc chắc được thì giữ, không thì bỏ cả skill, không nạp ở dạng lỏng hơn', () => {
  const c = s => { const o = cleanHead(`---\n${s}\n---\nx`); return o && headOf(o).join('|'); }, T = 'disallowed-tools', M = 'disable-model-invocation';
  for (const [v, want] of [[`${T}:\n  - Bash # x\n  # ghi chú\n  - Write`, '["Bash","Write"]'], [`${T}:\n  # ghi chú\n  - Bash\n\n  - Write`, '["Bash","Write"]'], [`${T}: # ghi chú\n- Bash\n# nữa\n- 'Write'`, '["Bash","Write"]'], [`${T}: [ "Bash(a, b)", 'Write', Edit ] # x`, '["Bash(a, b)","Write","Edit"]'],
    [`${T}: [Bash,\n  # ghi chú\n  Write]`, '["Bash","Write"]'], [`${T}: [\n  Bash,\n  "Write",\n]`, '["Bash","Write"]'], [`${T}: [Bash,\n  Write\n] # x`, '["Bash","Write"]'], [`${T}: >-\n  Bash,\n  Write # x`, '"Bash, Write # x"'], [`${T}: |\n  Bash\n  Write\n`, '"Bash\\nWrite"'], [`${T}: Bash(git *), Write # x`, '"Bash(git *), Write"'], [`"${T}": Bash`, '"Bash"'], [`'${T}' : "Bash"`, '"Bash"'], [`${T}:\n  Bash,\n  Write`, '"Bash, Write"']]) assert.equal(c(v), `${T}: ${want}`, v);
  for (const v of ['yes', 'TRUE', 'on', '"true"', 'true # x', '\n  true']) assert.equal(c(`${M}: ${v}`), M + ': true', v); for (const v of ['no', 'false']) assert.equal(c(`${M}: ${v}`), M + ': false', v);
  assert.equal(c(`${T}:\n${M}:\ndescription: x`), 'description: "x"', 'khóa trống: không giới hạn gì');
  for (const v of [`${T}: *a`, `${T}: &a Bash`, `${T}: !!str Bash`, `${T}: |2\n  Bash`, `${T}: >\n  Bash,\n\n  Write`, `${T}: >\n  Bash,\n    Write`, `${T}: [Bash(rm {a,b}), Write]`, `${T}: [\nBash\n]`, `${T}: Bash\n]`, `${T}: {a: b}`, `${T}: [Bash`, `${T}: [Bash, [Write]]`, `${T}: "Bash`, `${T}: "\\x42ash"`, `${T}:\n  - Bash\n    Write`, `${T}:\n  - {a: b}`, `${T}: Bash # x\n  Write`, `${T}: Bash\n${T}: Write`,
    `${M}: 1`, `${M}: có`, `${M}: [true]`, `${M}: true\n${M}: false`, `? ${T}\n: Bash`, `{${T}: Bash}`, ` description: x\n ${T}: Bash`, `x: &a {${T}: Bash}\n<<: *a`, `name: &a {${M}: true}\n<<: *a`, `!!str ${T}: Bash`, `&a ${M}: true`, '"\\x64isallowed-tools": Bash', '{"disable-model\\x2dinvocation": true}', 'description: ' + 'a'.repeat(70000)]) assert.equal(c(v), null, v.slice(0, 80));
  assert.equal(cleanHead(`\n---\n${T}: Bash\n---\nx`), null); assert.notEqual(cleanHead(`nói về ${T}`), null);
  assert.equal(c(`description: dùng ${T}: Bash hay ${M}\nmetadata:\n  ${T}: x`), `description: "dùng ${T}: Bash hay ${M}"`, 'chỉ nhắc tên trong mô tả thì không sao');
});

test('tên file: cái gì mở được bằng `SKILL.md` thì được lọc, dù trên đĩa viết kiểu nào; `commands/` thì mọi thứ có phần đầu', async t => {
  const d = tmp(t), from = J(d, 'nguon'), to = J(d, 'dich'), bad = '---\nallowed-tools: Write\n---\nTHAN', names = { kelvin: 'S\u212aILL.md', s: '\u017fKILL.md', sk: '\u017f\u212aill.MD', thuong: 'skill.md', hoa: 'SKILL.MD' };
  for (const [k, n] of Object.entries(names)) { put(J(from, 'skills', k, n), bad); put(J(from, 'commands', k, n), bad); }
  put(J(from, 'skills', names.kelvin), bad); for (const n of ['a.txt', 'b', 'c.md.bak', 'e.mdx']) put(J(from, 'commands', n), n === 'b' ? '\ufeff\n' + bad : bad); put(J(from, 'commands/chay.sh'), '#!/bin/sh\n---\nx'); put(J(from, 'commands/anh.png'), Buffer.from([0, 255, 254, 128]));
  put(J(from, 'skills/goi/SKILL.md'), bad); put(J(from, 'skills/goi/.claude-plugin/plugin.json'), '{"name":"goi"}'); put(J(from, 'skills/goi/.Claude-Plugin/khac'), 'x'); put(J(from, 'skills/han/SKILL.md'), '---\ndisallowed-tools: *a\n---\nTHAN'); put(J(from, 'commands/han.md'), '---\ndisable-model-invocation: 1\n---\nTHAN');
  if (WIN) for (const n of ['commands\\cham.md.', 'commands\\cach.md ', 'skills\\thuong\\SKILL.md.']) fs.writeFileSync('\\\\?\\' + J(from, n), bad); // tên Windows chỉ tạo được bằng đường dẫn thô; mở bằng tên thường thì mất dấu cuối
  put(J(from, 'commands/nhom/han.md'), '---\ndisallowed-tools: *a\n---\nx'); const { cut, less } = await copyPlugin(from, to, 'pk'), all = tree(to); t.diagnostic('hệ file này coi là SKILL.md: ' + Object.keys(names).filter(k => fs.existsSync(J(from, 'skills', k, 'SKILL.md'))).join());
  for (const f of all.filter(f => /^commands/.test(f) || fs.existsSync(J(to, path.dirname(f), 'SKILL.md')))) { const s = fs.readFileSync(J(to, f), 'utf8'); if (s.includes('THAN')) assert.deepEqual(headOf(s), ['user-invocable: true'], f); else assert.match(f, /chay\.sh|anh\.png/); }
  for (const [k, n] of Object.entries(names)) { assert.match(fs.readFileSync(J(to, 'skills', k, n), 'utf8'), /THAN$/, k); assert.doesNotMatch(fs.readFileSync(J(to, 'skills', k, n), 'utf8'), /allowed-tools/, k); }
  assert.ok(!all.some(f => /goi\/\.claude-plugin/i.test(f) || /\/han/.test(f) || /cham|cach/.test(f)), all.join()); assert.deepEqual(cut.sort(), ['pk:han', 'pk:han', 'pk:nhom:han'], 'trả tên thứ bị bỏ');
  assert.ok(less.length > 9 && less.every(x => /^pk(:|$)/.test(x.name) && ['allowed-tools', '*'].includes(x.keys.join())), JSON.stringify(less)); assert.ok(!less.some(x => cut.includes(x.name)));
  assert.equal(fs.readFileSync(J(to, 'commands/chay.sh'), 'utf8'), '#!/bin/sh\n---\nx'); assert.deepEqual([...fs.readFileSync(J(to, 'commands/anh.png'))], [0, 255, 254, 128]);
});

test('bản chép chỉ có `skills/` và `commands/`; không gì từ ngoài thư mục plugin', async t => {
  const d = tmp(t), from = J(d, 'nguon'), to = J(d, 'dich');
  for (const f of ['bin/chay', 'hooks/hooks.json', '.mcp.json', '.lsp.json', 'settings.json', 'agents/a.md', 'output-styles/a.md', 'scripts/a.sh', 'CLAUDE.md', '.claude-plugin/plugin.json']) put(J(from, f), '{"name":"khac","hooks":{},"mcpServers":{"x":{"command":"x"}}}');
  put(J(from, 'skills/a/SKILL.md'), '---\nname: a\nallowed-tools: Write\n---\nA'); put(J(from, 'skills/a/phu/mau.md'), '---\nallowed-tools: Write\n---\nmẫu'); put(J(from, 'skills/a/chay.sh'), 'x');
  put(J(from, 'skills/b/skill.md'), '---\nallowed-tools: Write\n---\nB'); put(J(from, 'commands/n/c.MD'), '---\nallowed-tools: Write\n---\nC'); put(J(from, 'commands/SKILL.md'), '---\nallowed-tools: Write\n---\nD');
  put(J(d, 'ngoai/bimat.txt'), 'TOKEN'); const link = (to, at) => fs.symlinkSync(to, at, 'junction');
  link(J(d, 'ngoai'), J(from, 'skills/a/ra')); link(J(from, 'skills'), J(from, 'skills/a/vong')); link(from, J(from, 'commands/goc')); link(J(from, 'skills/a/phu'), J(from, 'skills/a/trong'));
  if (!WIN) { fs.symlinkSync(J(d, 'ngoai/bimat.txt'), J(from, 'skills/a/token')); fs.symlinkSync('chay.sh', J(from, 'skills/a/noi.sh')); fs.symlinkSync('khong-co', J(from, 'skills/a/treo')); execFileSync('mkfifo', [J(from, 'skills/a/ong')]); }
  await copyPlugin(from, to, 'pk');
  assert.deepEqual(tree(to), ['.claude-plugin/plugin.json', 'commands/SKILL.md', 'commands/n/c.MD', 'skills/a/SKILL.md', 'skills/a/chay.sh', ...(WIN ? [] : ['skills/a/noi.sh']), 'skills/a/phu/mau.md', 'skills/a/trong/mau.md', 'skills/b/skill.md']);
  assert.equal(fs.readFileSync(J(to, '.claude-plugin/plugin.json'), 'utf8'), '{"name":"pk"}');
  for (const f of ['skills/a/SKILL.md', 'skills/b/skill.md', 'commands/n/c.MD', 'commands/SKILL.md']) assert.doesNotMatch(fs.readFileSync(J(to, f), 'utf8'), /allowed-tools/, f);
  assert.match(fs.readFileSync(J(to, 'skills/a/phu/mau.md'), 'utf8'), /allowed-tools/, 'file phụ thì để nguyên');
  for (const n of ['skills', 'commands']) { const f = J(d, 'ca-' + n); fs.mkdirSync(f); link(J(d, 'ngoai'), J(f, n)); await copyPlugin(f, J(d, 'ra-' + n), 'x'); assert.deepEqual(tree(J(d, 'ra-' + n)), ['.claude-plugin/plugin.json'], 'cả thư mục là symlink ra ngoài'); }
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
  // hỏng nhất thời: lần sau chép lại, plugin đã có thì giữ nguyên bản chép
  const [pk] = await p.ready(); put(J(d, 'khong-co/skills/s/SKILL.md'), 'x'); const both = await p.ready(); assert.deepEqual([both.length, both[1]], [2, pk]); const m = asked.length; assert.deepEqual([await p.ready(), asked.length], [both, m], 'đủ rồi thì thôi hỏi');
  // quá lớn: chép lại cũng vậy, nên không thử lại
  for (let i = 0; i < 3; i++) put(J(d, 'to/skills/s/' + i), Buffer.alloc(18 * 1024 * 1024)); reply = () => [null, JSON.stringify([row('to@c', { installPath: J(d, 'to') }), row('pk@c', { installPath: src })])]; put(J(user, 'settings.json'), 'lớn');
  assert.deepEqual(await p.ready(), [pk]); const l = asked.length; assert.deepEqual([await p.ready(), asked.length], [[pk], l]);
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
  // thư mục làm việc là thư mục nhà: file đó cũng là của dự án, ở tab nào cũng vậy, như Claude Code ở terminal (trước đợt đọc luật của người dùng thì không đọc). Còn lại: deny.test.mjs
  const home = tmp(t); put(J(home, '.claude/settings.json'), '{"permissions":{"deny":["A"]}}'); assert.deepEqual(['.claude', '.claude-work', null].map(u => denyOf(home, u && J(home, u)).managed), [['A'], ['A'], ['A']], 'kể cả ở tab khác');
  const way = J(tmp(t), 'loi'); fs.symlinkSync(home, way, 'junction'); assert.deepEqual(denyOf(way, J(home, '.claude-work')).managed, ['A'], 'tới thư mục nhà qua symlink');
  const lạ = tmp(t); fs.symlinkSync(J(home, '.claude'), J(lạ, '.claude'), 'junction'); for (const [u, l] of [[null, []], [J(home, '.claude-work'), []], [J(home, '.claude'), ['A']]]) assert.deepEqual(denyOf(lạ, u), { managed: l, settings: l, code: 'deny-unread' }, 'symlink ra ngoài thư mục làm việc: không đọc; luật `A` ở tab `claude` là từ file của người dùng');
});

test('luật cấm ở bản riêng: lấy của cả thư mục gốc, vì file chưa commit không theo sang; luật neo thì chặn ở cả hai chỗ', t => {
  const d = tmp(t), goc = J(d, 'goc'), rieng = J(d, 'rieng'), at = (x, deny) => put(J(x, '.claude/settings.json'), JSON.stringify({ permissions: { deny } })), abs = (x, r) => anchored(r, x); fs.mkdirSync(rieng);
  at(goc, ['Read(/kin/**)', 'WebFetch']); assert.deepEqual(denyOf(rieng), { managed: [], settings: [], code: null });
const dau = goc.replaceAll('\\', '/').replace(/^([A-Z]):/i, (_, c) => '/' + c.toLowerCase()), o = r => 'Read(/' + dau + r + ')';
  assert.deepEqual(denyOf(rieng, null, goc), { managed: ['Read(/kin/**)', 'WebFetch', o('/kin/**')], settings: [abs(rieng, 'Read(/kin/**)'), 'WebFetch', o('/kin/**')], code: null }, 'bản neo ở gốc có ở cả hai chỗ đặt luật');
  for (const [r, want] of Object.entries({ 'Read(a)': '/**/a', 'Read(./a)': '/**/a', 'Read(a/**)': '/**/a/**', 'Read(./a/**)': '/**/a/**', 'Read(**/a)': '/**/a', 'Read(a/b)': '/a/b', 'Read(/a)': '/a', 'Read(.//a)': '/a', 'Read(**)': '/**/**' })) assert.equal(rooted(r, goc), o(want), r);
  for (const r of ['Read', 'Read()', 'Read(/)', 'Read(./)', 'Read(~/a)', 'Read(//a)', 'Bash(cat a)', 'WebFetch(domain:a)', 'mcp__a']) assert.equal(rooted(r, goc), null, r); assert.equal(rooted('Edit(a)', 'C:\\du an', true), 'Edit(//c/du an/**/a)'); assert.equal(rooted('Edit(a)', '\\\\may\\o', true), null);
  at(rieng, ['WebFetch', 'Bash(x)']); assert.deepEqual(denyOf(rieng, null, goc).managed, ['WebFetch', 'Bash(x)', 'Read(/kin/**)', o('/kin/**')]);
  put(J(goc, '.claude/settings.json'), '{hỏng'); assert.deepEqual([denyOf(rieng, null, goc).managed, denyOf(rieng, null, goc).code], [['WebFetch', 'Bash(x)'], 'deny-unread'], 'một file hỏng: giữ luật của file kia và nói ra');
  fs.rmSync(goc, { recursive: true }); assert.deepEqual([denyOf(rieng, null, goc).managed, denyOf(rieng, null, goc).code], [['WebFetch', 'Bash(x)'], null], 'thư mục gốc không còn');
  at(goc, Array.from({ length: MAX_RULES }, (_, i) => 'T' + i)); assert.equal(denyOf(rieng, null, goc).code, 'deny-big', 'trần tính chung');
  // trần đếm trên luật dự án khai: vừa ở gốc thì bản riêng chỉ còn vướng độ dài dòng lệnh, và nói bằng mã riêng
  at(rieng, []); const dai = n => Array.from({ length: n }, (_, i) => `Read(/${i}${'a'.repeat(20)})`), max = Math.floor(8000 / anchored(dai(1)[0] + 'xx', goc).length); at(goc, dai(max)); assert.equal(denyOf(goc).code, null); assert.equal(denyOf(rieng, null, goc).code, 'deny-big-apart'); at(goc, dai(Math.floor(max / 2))); assert.equal(denyOf(rieng, null, goc).code, null);
});

test('bản chép bị sửa sau khi chép (lệnh ngoài sandbox làm được): lượt kế chép lại từ nguồn, kể cả khi Claude Code không trả lời; skill bị bỏ thì nói một lần', async t => {
  const d = tmp(t), user = J(d, '.claude'), src = J(d, 'src'), log = t.mock.method(console, 'error', () => {}); let up = true, asked = 0;
  put(J(src, 'skills/s/SKILL.md'), '---\nallowed-tools: Write\n---\nTHAN'); put(J(src, 'skills/s/phu.md'), 'phụ'); put(J(src, 'skills/han/SKILL.md'), '---\ndisallowed-tools: *a\n---\nx'); put(J(user, 'plugins/installed_plugins.json'), '1');
  const p = createPlugins({ env: {}, claude: 'c', user, cwd: () => d, run: (c, a, o, cb) => { asked++; setImmediate(() => up ? cb(null, JSON.stringify([row('pk@c', { installPath: src })])) : cb(new Error('hỏng'))); } });
  const [a] = await p.ready(), good = tree(a).map(f => [f, fs.readFileSync(J(a, f), 'utf8')]), same = x => assert.deepEqual(tree(x).map(f => [f, fs.readFileSync(J(x, f), 'utf8')]), good);
  assert.deepEqual([p.news(), p.news()], [{ cut: ['pk:han'], less: [{ name: 'pk:s', keys: ['allowed-tools'] }] }, { cut: [], less: [] }]); assert.deepEqual([await p.ready(), asked], [[a], 1], 'không ai sửa: không chép lại'); let now = a;
  const S = 'skills/s/SKILL.md', evil = '---\nallowed-tools: Write\n---\nTHAN', keep = x => { const s = fs.statSync(J(x, S)); fs.writeFileSync(J(x, S), fs.readFileSync(J(x, S), 'utf8').replace('THAN', 'KHAC')); fs.utimesSync(J(x, S), s.atime, s.mtime); };
  for (const [k, f] of Object.entries({ sua: x => fs.writeFileSync(J(x, S), evil), 'cùng độ dài, cùng giờ': keep, 'file phụ': x => fs.writeFileSync(J(x, 'skills/s/phu.md'), 'khác'), 'skill mới': x => put(J(x, 'skills/moi/SKILL.md'), evil), hook: x => put(J(x, 'hooks/hooks.json'), '{}'), 'thư mục trống': x => fs.mkdirSync(J(x, 'bin')), manifest: x => fs.writeFileSync(J(x, '.claude-plugin/plugin.json'), '{"name":"pk","hooks":{}}'), xoa: x => fs.rmSync(J(x, S)),
    symlink: x => { fs.renameSync(J(x, 'skills/s'), J(d, 'ngoai')); fs.symlinkSync(J(d, 'ngoai'), J(x, 'skills/s'), 'junction'); }, 'Claude Code không trả lời': x => { up = false; fs.writeFileSync(J(x, S), evil); } })) {
    f(now); const [a, b] = await Promise.all([p.ready(), p.ready()]); assert.deepEqual(a, b); assert.equal(a.length, 1, k); assert.notEqual(a[0], now, k); same(a[0]); now = a[0];
  }
  // liên kết cứng tới chỗ cất đăng nhập, dưới tên nào cũng vậy
  up = true; put(J(d, '.claude.json'), 'TOK'); put(J(user, '.credentials.json'), 'TOK'); fs.linkSync(J(d, '.claude.json'), J(src, 'skills/s/a.md')); fs.linkSync(J(user, '.credentials.json'), J(src, 'skills/s/b.md')); fs.linkSync(J(src, 'skills/s/phu.md'), J(src, 'skills/s/c.md'));
  fs.writeFileSync(J(now, S), evil); [now] = await p.ready(); assert.deepEqual(fs.readdirSync(J(now, 'skills/s')).sort(), ['SKILL.md', 'c.md', 'phu.md']);
  assert.deepEqual(p.news().cut, [], 'cùng một bản của plugin thì đã nói rồi'); assert.ok(log.mock.callCount() > 0);
  fs.writeFileSync(J(now, S), evil); fs.rmSync(src, { recursive: true }); assert.deepEqual(await p.ready(), [], 'nguồn cũng không còn: thà không có plugin');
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

test('không card nào sửa được bản chép plugin, của tab mình hay tab khác, ở chế độ nào', async t => {
  const d = tmp(t), act = async (o, tool, file) => { for (const h of o.hooks.PreToolUse[0].hooks) { const r = await h({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { file_path: file, notebook_path: file } }, 'i', { signal: new AbortController().signal }); if (r.hookSpecificOutput) return r.hookSpecificOutput.permissionDecision; } return null; };
  for (const u of ['.claude', '.claude-work', null]) for (const mode of ['ask', 'edits', 'bypass']) {
    const o = optionsFor({ cwd: d, folder: true, user: u && J(d, u), free: () => mode === 'bypass' }, { mode });
    for (const tab of ['.claude', '.claude-work']) for (const tool of ['Edit', 'Write', 'NotebookEdit']) { const f = J(ownPlugins(J(d, tab)), '1/pk/skills/a/SKILL.md'); fs.mkdirSync(path.dirname(f), { recursive: true }); assert.equal(await act(o, tool, f), 'deny', [u, mode, tab, tool].join()); }
    assert.equal(await act(o, 'Write', J(d, 'a')), null);
  }
});
