// Skill của dự án và skill riêng qua phép lọc: phần xét chữ và file, không chạy Claude Code (phần chạy thật: skills-real.test.mjs).
// Bảng đầu vào → đầu ra: docs/plans/2026-12-30-loc-skill.md. Skill riêng bị trỏ ra ngoài, bị tráo giữa chừng: sessions.test.mjs.
import { WIN } from '../../scripts/fake-home.mjs';
import { spawn } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loginFiles } from '../paths.js';
import { OWN, builtFrom, cleanHead, configRoot, copyTree, copySkill, hasSkill, inSteps, skillNotes, throughSkill } from '../skills.js';
import { copyPlugin, ownPlugins } from '../plugins.js';
import { optionsFor } from '../sessions.js';
import { HEADS } from './fixtures/heads.mjs';

const J = path.join, put = (f, s = 'x') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); }, read = f => fs.readFileSync(f, 'utf8');
function world(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(J(os.tmpdir(), 'dp-skill-'))), work = J(root, 'repo'), user = J(root, 'nha/.claude'); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const d of [work, user]) fs.mkdirSync(d, { recursive: true });
  const S = (...p) => J(work, '.claude/skills', ...p), U = (...p) => J(user, 'skills', ...p), at = (...p) => J(configRoot(work, user), '.claude/skills', ...p);
  return { root, work, user, S, U, at };
}
const link = (to, at) => fs.symlinkSync(to, at, 'junction'), bad = '---\nallowed-tools: Write\n---\nTHAN';
/** Mọi mục trong `d` và lần ghi cuối, không đi qua symlink. */
const state = d => fs.readdirSync(d).sort().flatMap(n => { const p = J(d, n), s = fs.lstatSync(p, { bigint: true }); return [[p, s.ino, s.mtimeNs], ...(s.isDirectory() ? state(p) : [])]; });

test('khóa giữ thêm cho skill dự án và skill riêng: giá trị như cũ; plugin thì vẫn mất; khóa bị mất thì báo tên', async t => {
  const c = (s, more = OWN) => { const miss = [], o = cleanHead(`---\n${s}\n---\nx`, more, k => miss.push(k)); return [o?.split('\n---\n')[0].split('\n').slice(1), miss]; };
  const all = 'context: fork\nagent: Explore\nbackground: true\npaths: "*.py"\nmodel: opus\neffort: high', want = ['context: "fork"', 'agent: "Explore"', 'background: true', 'paths: "*.py"', 'model: "opus"', 'effort: "high"'];
  assert.deepEqual(c(all), [want, []]); assert.deepEqual(c(all, []), [['user-invocable: true'], ['context', 'agent', 'background', 'paths', 'model', 'effort']]);
  for (const [v, w] of [['*.py', '"*.py"'], ['src/**/*.{ts,tsx}, a b', '"src/**/*.{ts,tsx}, a b"'], ['[a, "b*"]', '["a","b*"]'], ['\n  - "*.py"\n  - **/x.ts\n  - \'c\'', '["*.py","**/x.ts","c"]'], ['\n- a # x', '["a"]']]) assert.deepEqual(c('paths: ' + v), [['paths: ' + w], []], v);
  assert.deepEqual(c('name: a\nallowed-tools: Write\nhooks:\n  X: y\nshell: bash\nlicense: MIT\nmetadata:\n  a: b\ncompatibility: x'), [['name: "a"'], ['allowed-tools', 'hooks', 'shell']], 'ghi chú thì không báo');
  assert.deepEqual(c('paths: [*a, b]\nbackground: có\nuser-invocable: 1\narguments: *a\nname: a'), [['name: "a"'], ['paths', 'background', 'user-invocable', 'arguments']]);
  for (const s of ['{allowed-tools: Write}', '? allowed-tools\n: Write', 'x: 1\n<<: *a']) assert.ok(c(s)[1].includes('*'), s);
  const miss = []; cleanHead('\n---\nallowed-tools: Write\n---\nx', OWN, k => miss.push(k)); assert.deepEqual(miss, ['*']);
  // Claude Code coi `---` ở bất cứ đâu trong phần đầu là hết phần đầu: khóa đứng sau sẽ mất
  for (const v of ['Deploy --- use carefully', '"a --- b"', "'---'", '-----', '>\n  a\n  ---- b']) for (const more of [OWN, []]) {
    const s = `description: ${v}\narguments: [a---b, "---"]\ndisallowed-tools: Write\ndisable-model-invocation: true\nuser-invocable: true`, o = cleanHead(`---\n${s}\n---\nx --- y`, more), lines = /^---\n([^]*?)---([^]*)$/.exec(o);
    assert.equal(lines[2], '\nx --- y', v); const got = Object.fromEntries(lines[1].trim().split('\n').map(l => [l.slice(0, l.indexOf(':')), JSON.parse(l.slice(l.indexOf(':') + 1))]));
    assert.deepEqual([Object.keys(got).length, got.arguments, got['disallowed-tools'], got['disable-model-invocation'], got['user-invocable']], [5, ['a---b', '---'], 'Write', true, true], v); assert.match(got.description, /---/, v); assert.equal(cleanHead(o, more), o, v);
  }
  // nửa ký tự (surrogate lẻ) cũng làm nó bỏ cả phần đầu
  for (const v of ['"a\\ud800b"', '"\\udc00"']) assert.deepEqual(c(`description: ${v}\narguments: [${v}]\ndisallowed-tools: Write`)[0], [`description: ${JSON.stringify(JSON.parse(v).toWellFormed())}`, `arguments: ${JSON.stringify([JSON.parse(v).toWellFormed()])}`, 'disallowed-tools: "Write"'], v);
  const w = world(t); put(J(w.root, 'pk/skills/a/SKILL.md'), `---\n${all}\n---\nx`); await copyPlugin(J(w.root, 'pk'), J(w.root, 'ra'), 'pk'); assert.equal(read(J(w.root, 'ra/skills/a/SKILL.md')), '---\nuser-invocable: true\n---\nx');
});

test('skill dự án: SKILL.md là bản đã lọc, tên file viết kiểu nào cũng vậy; `.claude-plugin` không theo sang; mục khác nối về file thật. Skill riêng cũng lọc', t => {
  const { S, U, at, user, work } = world(t), odd = { thuong: 'skill.md', kelvin: 'S\u212aILL.md', s: '\u017fKILL.md', hoa: 'SKILL.MD' };
  for (const [k, s] of Object.entries(HEADS)) for (const d of [S('d' + k), U('r' + k)]) put(J(d, 'SKILL.md'), s);
  for (const [k, n] of Object.entries(odd)) { put(S('t' + k, n), bad); put(U('u' + k, n), bad); }
  for (const d of [S('goi'), U('goir')]) { put(J(d, 'SKILL.md'), bad); put(J(d, '.Claude-Plugin/plugin.json'), '{"name":"goi"}'); put(J(d, 'commands/x.md'), bad); put(J(d, 'ref/phu.md'), 'PHU'); put(J(d, 'goc.md'), 'GOC'); }
  const seen = fs.readdirSync(at()), exact = Object.keys(odd).filter(k => fs.existsSync(S('t' + k, 'SKILL.md')));
  for (const k of Object.keys(HEADS)) assert.ok(seen.includes('d' + k) && seen.includes('r' + k), k);
  assert.deepEqual(seen.filter(n => /^t/.test(n)).sort(), exact.map(k => 't' + k).sort()); t.diagnostic('hệ file này coi là SKILL.md: ' + exact.join());
  for (const n of seen) {
    assert.doesNotMatch(read(at(n, 'SKILL.md')).split('\n---\n')[0], /^\W*(allowed-tools|hooks|khoa-chua)/m, n); assert.match(read(at(n, 'SKILL.md')), /THAN$/, n); assert.ok(!fs.existsSync(at(n, '.claude-plugin')), n);
    assert.ok(!fs.lstatSync(at(n, 'SKILL.md')).isSymbolicLink()); // không mục nào khác mở ra được bản chưa lọc
    for (const f of fs.readdirSync(at(n))) if (/skill/iu.test(f) || /k/iu.test(f) && /ll\.md$/i.test(f)) assert.doesNotMatch(read(at(n, f)).split('\n---\n')[0], /^\W*allowed-tools/m, n + '/' + f);
  }
  for (const n of ['goi', 'goir']) assert.deepEqual([read(at(n, 'ref/phu.md')), read(at(n, 'goc.md'))], ['PHU', 'GOC']);
  assert.equal(fs.realpathSync(at('goi/ref')), S('goi/ref')); assert.equal(fs.realpathSync(at('goi/goc.md')) === S('goi/goc.md'), !WIN, 'Windows chép file ở cấp đầu');
  assert.ok(skillNotes(work, user).some(x => x.name === 'goir' && x.keys.join() === 'allowed-tools'));
});

test('hai lượt không đổi gì thì không ghi gì; dự án đổi thì lượt sau khớp, và dọn bản dựng không bao giờ đụng file thật', t => {
  const { S, at, work, user } = world(t), root = configRoot(work, user);
  put(S('a/SKILL.md'), 'một'); put(S('a/ref/phu.md'), 'PHU'); put(S('a/goc.md'), 'GOC'); put(S('a/bo.md'), 'BO'); put(S('b/SKILL.md'), 'b'); put(S('b/ref/phu.md'), 'PHU'); put(J(user, 'skills/r/SKILL.md'), 'r');
  configRoot(work, user); const was = state(root); assert.ok(was.length > 9); configRoot(work, user); assert.deepEqual(state(root), was);
  put(S('a/SKILL.md'), 'hai'); put(S('a/ref/phu.md'), 'PHU2'); put(S('a/moi/x.md'), 'MOI'); put(S('a/goc.md'), 'GOC-2'); fs.rmSync(S('a/bo.md'));
  assert.equal(read(J(root, '.claude/skills/a/ref/phu.md')), 'PHU2', 'file phụ thấy ngay, không chờ lượt sau'); assert.match(read(J(root, '.claude/skills/a/SKILL.md')), /một$/);
  assert.match(read(at('a/SKILL.md')), /hai$/); assert.deepEqual([read(at('a/moi/x.md')), read(at('a/goc.md')), fs.readdirSync(at('a')).sort()], ['MOI', 'GOC-2', ['SKILL.md', 'goc.md', 'moi', 'ref']]);
  // ai đó (lệnh ngoài sandbox) sửa bản dựng: lượt sau dựng lại
  put(at('a/SKILL.md'), bad); put(J(root, '.claude/skills/a/.claude-plugin/plugin.json'), '{}'); put(J(root, '.claude/skills/la/SKILL.md'), bad); fs.writeFileSync(J(root, '.claude/skills/r/SKILL.md'), bad); fs.mkdirSync(J(root, '.claude/skills/a/chen'));
  assert.match(read(at('a/SKILL.md')), /hai$/); assert.match(read(at('r/SKILL.md')), /r$/); assert.deepEqual([fs.readdirSync(at()).sort(), fs.readdirSync(at('a')).sort()], [['a', 'b', 'r'], ['SKILL.md', 'goc.md', 'moi', 'ref']]);
  link(S('b'), J(root, '.claude/skills/thua')); fs.rmSync(J(root, '.claude/skills/a'), { recursive: true }); link(S('a'), J(root, '.claude/skills/a')); // chỗ dựng bị thay bằng symlink tới bản gốc
  at(); assert.match(read(J(root, '.claude/skills/a/SKILL.md')), /hai$/); assert.equal(read(S('a/SKILL.md')), 'hai', 'không ghi xuyên qua symlink vào file thật'); assert.ok(fs.lstatSync(at('a')).isDirectory());
  fs.renameSync(S('b'), J(work, 'cat')); fs.symlinkSync(J(work, 'cat/ref'), J(work, 'noi'), 'junction'); assert.deepEqual(fs.readdirSync(at()).sort(), ['a', 'r']);
  fs.rmSync(S('a/SKILL.md')); assert.deepEqual(fs.readdirSync(at()), ['r']); assert.deepEqual([read(S('a/ref/phu.md')), read(S('a/moi/x.md')), read(J(work, 'cat/ref/phu.md')), read(S('a/goc.md'))], ['PHU2', 'MOI', 'PHU', 'GOC-2'], 'dọn bản dựng, file thật còn nguyên');
});

test('trùng tên: của dự án thắng, kể cả khi trước đó chỗ ấy là symlink tới skill riêng; skill dự án bị phép lọc bỏ thì skill riêng cùng tên dùng được', t => {
  const { S, U, at, work, user } = world(t); put(U('x/SKILL.md'), 'của tôi'); assert.match(read(at('x/SKILL.md')), /của tôi$/);
  put(S('x/SKILL.md'), 'của dự án'); assert.match(read(at('x/SKILL.md')), /của dự án$/); assert.match(read(J(fs.realpathSync(J(configRoot(J(work, '..'), user), '.claude/skills/x')), 'SKILL.md')), /của tôi$/, 'không ghi xuyên vào bản chép skill riêng');
  put(S('x/SKILL.md'), '---\ndisallowed-tools: *a\n---\nx'); assert.match(read(at('x/SKILL.md')), /của tôi$/); assert.deepEqual(skillNotes(work, user).map(x => [x.name, x.cut]), [['x', true]]);
  // `/new` chỉ là lệnh của bàn khi Claude Code không thấy skill nào tên đó
  put(S('new/SKILL.md'), 'x'); assert.equal(hasSkill('new', work, user), true); put(S('new/SKILL.md'), '---\ndisable-model-invocation: 1\n---\nx'); assert.equal(hasSkill('new', work, user), false);
});

test('file phụ trỏ ra ngoài dự án: macOS, Linux nối như cũ (luật cấm đọc xét đường dẫn thật), Windows không chép; mục nào hỏng thì chỉ thiếu mục đó', t => {
  const { S, at, root } = world(t); put(J(root, 'ngoai.txt'), 'NGOAI'); put(S('a/SKILL.md'), 'x'); put(S('a/tot.md'), 'TOT');
  try { fs.symlinkSync(J(root, 'ngoai.txt'), S('a/ra.md')); fs.symlinkSync('khong-co', S('a/treo.md')); } catch (e) { if (!WIN) throw e; return t.skip('máy này không tạo được symlink tới file'); }
  assert.deepEqual(fs.readdirSync(at('a')).sort(), WIN ? ['SKILL.md', 'tot.md'] : ['SKILL.md', 'ra.md', 'tot.md', 'treo.md']); assert.equal(read(at('a/tot.md')), 'TOT');
  if (WIN) return; const real = fs.symlinkSync, log = t.mock.method(console, 'error', () => {}); fs.rmSync(at('a/tot.md')); fs.symlinkSync = (to, p, k) => { if (/tot\.md$/.test(p)) throw Object.assign(new Error('x'), { code: 'EIO' }); return real(to, p, k); };
  try { assert.deepEqual(fs.readdirSync(at('a')).sort(), ['SKILL.md', 'ra.md', 'treo.md']); } finally { fs.symlinkSync = real; } assert.equal(log.mock.callCount(), 0);
});

test('skill dự án bị tráo thành symlink tới chỗ cất token đúng lúc daemon đọc: không lấy được gì, và thư mục hiện tại của daemon như cũ', { skip: WIN }, t => {
  t.mock.method(console, 'error', () => {});
  for (const when of ['vào', 'mở']) {
    const { S, at, user } = world(t), dir = S('a'), aside = J(dir, '../../that'), was = process.cwd(); put(S('a/SKILL.md'), 'x'); put(S('b/SKILL.md'), 'b'); put(J(user, 'SKILL.md'), 'BIMAT');
    const real = { open: fs.openSync, cd: process.chdir, native: fs.realpathSync.native }, evil = f => (...a) => { if (!fs.existsSync(dir) || path.isAbsolute(String(a[0])) && !(a[0] + path.sep).startsWith(dir + path.sep)) return f(...a); fs.renameSync(dir, aside); link(user, dir); try { return f(...a); } finally { fs.unlinkSync(dir); fs.renameSync(aside, dir); } };
    if (when === 'mở') fs.openSync = evil(real.open); else process.chdir = evil(real.cd);
    let list; try { list = fs.readdirSync(at()); } finally { fs.openSync = real.open; process.chdir = real.cd; }
    for (const n of list) assert.doesNotMatch(read(J(at(), n, 'SKILL.md')), /BIMAT/, when); if (when === 'vào') assert.deepEqual(list, ['b'], 'chỉ thiếu skill bị tráo'); assert.equal(process.cwd(), was);
  }
  // thư mục daemon đang đứng bị xóa trong lúc đọc: về `/`, không đứng lại trong thư mục của card
  const { S, at, root } = world(t), was = process.cwd(), cd = process.chdir, mine = J(root, 'dung'); put(S('a/SKILL.md'), 'x'); fs.mkdirSync(mine); cd(mine);
  process.chdir = d => { fs.rmSync(mine, { recursive: true, force: true }); cd(d); }; try { assert.deepEqual(fs.readdirSync(at()), ['a']); assert.equal(process.cwd(), '/'); } finally { process.chdir = cd; cd(was); }
});

test('không sửa được bản dựng nào, của tab hay thư mục nào, ở chế độ nào; lời từ chối chỉ ra file thật. File phụ nối bằng symlink thì sửa như file của dự án', async t => {
  const a = world(t), b = world(t); for (const w of [a, b]) { put(w.S('s/SKILL.md'), bad); put(w.S('s/ref/phu.md'), 'PHU'); put(w.S('s/goc.md'), 'GOC'); put(w.U('r/SKILL.md'), bad); w.at(); } put(J(ownPlugins(a.user), '1/pk/skills/s/SKILL.md'));
  const edit = async (file, tool = 'Edit') => { const o = optionsFor({ cwd: a.work, folder: true, user: a.user, free: () => true }, { model: 'haiku', effort: 'low', mode: 'bypass' }), r = await o.hooks.PreToolUse[0].hooks[0]({ tool_name: tool, tool_input: { [tool === 'NotebookEdit' ? 'notebook_path' : 'file_path']: file } }, 'x', { signal: new AbortController().signal }); return r.hookSpecificOutput?.permissionDecision === 'deny' ? r.hookSpecificOutput.permissionDecisionReason : null; };
  for (const [f, src] of [[a.at('s/SKILL.md'), a.S('s/SKILL.md')], [b.at('s/SKILL.md'), b.S('s/SKILL.md')], [a.at('r/SKILL.md'), a.U('r/SKILL.md')], [J(fs.realpathSync(b.at('r')), 'x.md'), b.U('r/x.md')]])
    for (const tool of ['Edit', 'Write', 'NotebookEdit']) { const why = await edit(f, tool); assert.ok(why?.includes(': ' + src + '. '), `${f} → ${why}`); }
  for (const f of [J(ownPlugins(a.user), '1/pk/skills/s/SKILL.md'), J(a.at(), 'moi/SKILL.md'), J(a.at(), '../settings.json'), a.at('s/SKILL.md').replace('/cfg-', '/./CFG-')]) if (!/CFG-/.test(f) || fs.existsSync(f)) assert.match(await edit(f) ?? '', /read-only copy/, f);
  for (const f of [a.at('s/ref/phu.md'), a.at('s/ref/moi.md'), a.S('s/SKILL.md'), J(a.work, 'x'), a.at('s/goc.md'), a.at('s/moi.md')]) assert.equal(await edit(f), null, f);
  for (const f of [a.at('s/ref/phu.md'), a.S('s/SKILL.md')]) assert.equal(builtFrom(f), null, f);
});

test('công cụ file trỏ vào skill dự án thì chạy trên thư mục thật, và mọi phép xét của hook cũng vậy; SKILL.md, skill riêng, plugin thì để nguyên', async t => {
  const w = world(t), { S, U, at, work, user } = w; put(S('s/SKILL.md')); put(S('s/ref/phu.md')); put(S('s/.env'), 'BIMAT'); put(U('r/SKILL.md')); put(U('r/ref/x.md')); const d = at(), go = (tool, input) => throughSkill(tool, input, work).input;
  for (const [tool, input, want] of [
    ['Glob', { path: J(d, 's'), pattern: '**/*.md' }, { path: S('s'), pattern: '**/*.md' }], ['Grep', { path: J(d, 's/ref'), pattern: 'x', glob: '*.md' }, { path: S('s/ref'), pattern: 'x', glob: '*.md' }], ['Glob', { pattern: J(d, 's/ref') + '/**/*.md' }, { path: S('s/ref'), pattern: '**/*.md' }], ['Glob', { pattern: J(d, 's/ref/a.md') }, { path: S('s/ref'), pattern: 'a.md' }], ['Glob', { pattern: J(d, 's') + '/{ref,x}/a/*.md' }, { path: S('s'), pattern: '{ref,x}/a/*.md' }],
    ['Edit', { file_path: J(d, 's/goc.md'), old_string: 'a', new_string: 'b' }, { file_path: S('s/goc.md'), old_string: 'a', new_string: 'b' }], ['Write', { file_path: J(d, 's/moi/a.md') }, { file_path: S('s/moi/a.md') }], ['NotebookEdit', { notebook_path: J(d, 's/a.ipynb') }, { notebook_path: S('s/a.ipynb') }], ['Read', { file_path: J(d, 's/sub/SKILL.md') }, { file_path: S('s/sub/SKILL.md') }],
    ['Read', { file_path: J(d, 's/SKILL.md') }], ['Edit', { file_path: J(d, 's/skill.md') }], ['Glob', { path: J(d, 'r'), pattern: '*' }], ['Glob', { path: d, pattern: '*' }], ['Glob', { pattern: '**/*.md' }], ['Glob', { path: J(d, 'khong-co'), pattern: '*' }], ['Read', { file_path: J(d, 's/../r/SKILL.md') }], ['Read', { file_path: J(d + '-khac', 's/goc.md') }], ['Read', {}], ['Glob', { path: 5, pattern: null }], ['Grep', undefined],
  ]) assert.deepEqual(go(tool, input), want, tool + JSON.stringify(input));
  for (const [c, yes] of [[`find '${J(d, 's')}' -name '*.md'`, true], [`cd ${J(d, 's')} && grep -rn x .`, true], [`cat ${J(d, 's/ref/phu.md')}`, false], [`find ${work}`, false], [`find ${J(d, 'r')}`, false]]) assert.equal(!!throughSkill(WIN ? 'PowerShell' : 'Bash', { command: c }, work).note?.includes(S('s')), yes, c);
  const o = optionsFor({ cwd: work, folder: true, user, free: (n, i) => !/\.env/.test(JSON.stringify(i)) }, { model: 'haiku', effort: 'low', mode: 'ask' }), hook = async (tool_name, tool_input) => (await o.hooks.PreToolUse[0].hooks[0]({ tool_name, tool_input }, 'x', { signal: new AbortController().signal })).hookSpecificOutput;
  const r = await hook('Read', { file_path: J(d, 's/.env') }); assert.deepEqual([r.permissionDecision, r.updatedInput], ['ask', { file_path: S('s/.env') }]);
  const e = await hook('Edit', { file_path: J(d, 's/goc.md') }); assert.deepEqual([e.hookEventName, e.permissionDecision, e.updatedInput], ['PreToolUse', undefined, { file_path: S('s/goc.md') }]);
  const k = await hook('Read', { file_path: J(d, 's/ref/.env') }); assert.deepEqual([k.permissionDecision, k.updatedInput], ['ask', undefined], 'file sau một thư mục nối: để nguyên đường dẫn, không thì Edit ngay sau bị coi là chưa đọc');
  for (const [f, keep] of [['s/ref/phu.md', true], ['s/ref/moi.md', true], ['s/goc.md'], ['s/moi/a.md'], ['s/moi/../ref/phu.md'], ['s/SKILL.md'], ['r/ref/x.md']]) for (const [tool, key] of [['Read', 'file_path'], ['Edit', 'file_path'], ['NotebookEdit', 'notebook_path']]) assert.equal(throughSkill(tool, { [key]: d + '/' + f }, work).keep, keep, tool + f);
  { // chỗ nối trong bản dựng bị đổi sang nơi khác giữa lượt: chạy trên file đã xét, không trên nơi nó trỏ tới
    const far = J(work, 'ngoai'), at = J(d, 's/ref'); put(J(far, 'phu.md')); fs.rmSync(at, { recursive: WIN }); fs.symlinkSync(far, at, 'junction');
    assert.deepEqual(throughSkill('Edit', { file_path: J(at, 'phu.md') }, work), { input: { file_path: S('s/ref/phu.md') } });
  }
  const n = await hook('Edit', { file_path: J(d, 's/SKILL.md') }); assert.deepEqual([n.permissionDecision, n.updatedInput], ['deny', undefined]);
});

test('phần đầu xấu nhất cũng lọc xong ngay: một dòng trong skill của repo lạ không làm daemon đứng', t => {
  let worst = 0, count = 0; const run = s => { const a = performance.now(); cleanHead(s, OWN, () => {}); return performance.now() - a; };
  for (const N of [2000, 65000]) { // cỡ nhỏ trước: regex bậc ba thì bài đỏ ngay, không treo
  const fill = (a, x, z = '') => a + x.repeat(Math.floor((N - a.length - z.length) / x.length)) + z, bads = [];
  for (const k of ['paths', 'arguments', 'disallowed-tools', 'description', 'background']) for (const v of [fill('[', ' ', '{'), fill('[', '\t', ','), fill('[a', ' ', 'b"'), fill('["a"', ' ', '"'), fill('[', 'a,'), fill('[', '"a" ,', 'x'), fill("['", "'", 'x'), fill("'", "''"), fill('"', '\\"'), fill('"a"', ' ', 'x'), fill('a', ' #'), fill('a', ' ', ':'), fill('[', '[', ']'), fill('>', ' ', 'x'), fill('\n', '- a\n'), fill('\n', "- '\n"), fill('\n', ' \n'), fill('|\n', ' x\n'), fill('[\n', '  a,\n', ' ]')]) bads.push(k + ': ' + v);
  bads.push(fill('', '-'), fill('', ' '), fill('"', 'a'), fill('a', ' ', 'x'), fill('a', '-', ' x'), fill('', '---x\n'), fill('', '--- \t'), fill('', '\r'), fill('', 'a:\n'), Array.from({ length: 6500 }, (_, i) => `k${i}: 1`).join('\n').slice(0, N));
  for (const b of bads) for (const s of [`---\n${b}\n---\nx`, `---\n${b}`]) { assert.ok(b.length <= 65536); const ms = Math.min(run(s), run(s)); worst = Math.max(worst, ms); count++; assert.ok(ms < 100, `${ms.toFixed(0)} ms: ${JSON.stringify(b.slice(0, 40))}…`); }
  }
  t.diagnostic(`${count} mẫu, lâu nhất ${worst.toFixed(1)} ms`);
  assert.match(cleanHead(`---\npaths: [ a ,"b, c" ,${' '.repeat(60000)}'d' , e f]\n---\nx`, OWN), /^---\npaths: \["a","b, c","d","e f"\]\n/);
});

test('file SKILL.md không đổi thì không đọc và lọc lại ở lượt sau', t => {
  const { S, at } = world(t); put(S('a/SKILL.md'), bad); put(S('b/SKILL.md'), '---\ndisallowed-tools: *a\n---\nx'); t.mock.method(console, 'error', () => {}); at();
  const open = fs.openSync, seen = []; fs.openSync = (p, ...a) => { seen.push(String(p)); return open(p, ...a); }; let one, two; try { at(); one = seen.filter(p => /SKILL\.md$/.test(p)).length; put(S('a/SKILL.md'), bad + '2'); seen.length = 0; at(); two = seen.filter(p => /SKILL\.md$/.test(p)).length; } finally { fs.openSync = open; }
  assert.deepEqual([one, two > 0], [0, true]); assert.match(read(at('a/SKILL.md')), /THAN2$/);
});

/** Giữ thư mục dựng để không thay, không xóa được gì trong đó: macOS, Linux bỏ quyền ghi; Windows thì một tiến trình khác mở file mà không cho xóa. */
async function hold(dir) {
  if (!WIN) { fs.chmodSync(dir, 0o500); return () => fs.chmodSync(dir, 0o700); }
  const p = spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${J(dir, 'SKILL.md')}','Open','Read','Read'); 'giu'; [Console]::In.ReadLine() | Out-Null; $f.Close()`], { stdio: ['pipe', 'pipe', 'inherit'] });
  await new Promise((r, no) => { p.stdout.once('data', r); p.once('exit', no); }); return () => new Promise(r => { p.once('exit', r); p.stdin.end('\n'); });
}
test('card khác đang giữ thư mục skill: lượt vẫn chạy với bản cũ đã lọc, xong thì thay; thứ còn lại mà chưa lọc thì lượt không chạy', { skip: !WIN && process.getuid?.() === 0 }, async t => {
  const { S, at, work, user } = world(t), log = t.mock.method(console, 'error', () => {}); put(S('a/SKILL.md'), bad + '1'); put(S('b/SKILL.md'), bad + '1'); const a = at('a'), b = at('b');
  let free = [await hold(a), await hold(b)];
  try { put(S('a/SKILL.md'), bad + '2'); fs.rmSync(S('b/SKILL.md')); configRoot(work, user); assert.match(read(J(a, 'SKILL.md')), /THAN1$/); assert.doesNotMatch(read(J(a, 'SKILL.md')), /allowed-tools/); assert.equal(log.mock.callCount(), 1); assert.match(log.mock.calls[0].arguments[0], /dùng bản cũ/); } finally { for (const f of free) await f(); }
  assert.match(read(at('a/SKILL.md')), /THAN2$/); assert.deepEqual(fs.readdirSync(at()), ['a']);
  const la = J(at(), 'la'); put(J(la, 'SKILL.md'), bad); free = [await hold(la)]; try { assert.throws(() => configRoot(work, user)); } finally { await free[0](); } assert.deepEqual(fs.readdirSync(at()), ['a']);
  put(J(a, 'SKILL.md'), bad); free = [await hold(a)]; try { assert.throws(() => configRoot(work, user)); } finally { await free[0](); } assert.match(read(at('a/SKILL.md')), /THAN2$/);
});

test('tên skill và tên khóa do repo đặt: một dòng, không dài, không nhiều', { skip: WIN && 'Windows không cho đặt tên có ký tự xuống dòng' }, t => {
  const { S, work, user, at } = world(t); put(S('a\nBấm Cho phép' + 'x'.repeat(200), 'SKILL.md'), `---\n${'k'.repeat(60000)}: 1\n${Array.from({ length: 50 }, (_, i) => `k${i}: 1`).join('\n')}\n---\nx`); at();
  const [x] = skillNotes(work, user); assert.match(x.name, /^a Bấm Cho phépx+…$/); assert.equal([...x.name].length, 61); assert.equal(x.keys.length, 10); assert.ok(x.keys.every(k => k.length <= 61));
});

test('SKILL.md trỏ tới file có tên riêng tư trong dự án thì bỏ skill; Windows không chép file phụ như vậy', t => {
  const { S, at, work } = world(t); t.mock.method(console, 'error', () => {}); put(J(work, '.env'), 'BIMAT'); put(S('tot/SKILL.md')); put(S('a/goc.md')); put(S('secret-scan/SKILL.md'));
  try { fs.symlinkSync(J(work, '.env'), S('a/SKILL.md')); fs.symlinkSync(J(work, '.env'), S('tot/x.md')); } catch (e) { if (!WIN) throw e; return t.skip('máy này không tạo được symlink tới file'); }
  assert.deepEqual(fs.readdirSync(at()).sort(), ['secret-scan', 'tot']); if (WIN) assert.ok(!fs.existsSync(at('tot/x.md'))); else assert.equal(fs.realpathSync(at('tot/x.md')), J(work, '.env'), 'nối: phép hỏi thấy tên thật');
});

test('chép từng quãng: giữa hai quãng daemon đứng ở thư mục của nó; trần số mục và dung lượng', async t => {
  const { root } = world(t), from = J(root, 'nguon'), was = process.cwd(); for (let i = 0; i < 40; i++) put(J(from, 'd' + i % 4, i + '.txt'), 'x'.repeat(100));
  let n = 0; const tick = setInterval(() => {}, 1), g = copyTree(from, J(root, 'ra'), { head: s => s }), spy = { next: () => { n++; return g.next(); } }, seen = []; const go = inSteps(spy, -1).finally(() => { n = -1; }); while (n >= 0) { seen.push(process.cwd()); await new Promise(r => setImmediate(r)); } await go; clearInterval(tick);
  assert.ok(seen.length > 20); assert.ok(seen.every(d => d === was)); assert.equal(fs.readdirSync(J(root, 'ra'), { recursive: true }).length, 44);
  await assert.rejects(inSteps(copyTree(from, J(root, 'r2'), { head: s => s, items: 43 })), { big: true }); await assert.rejects(inSteps(copyTree(from, J(root, 'r3'), { head: s => s, bytes: 3999 })), { big: true }); assert.equal(process.cwd(), was);
});

test('skill dự án bị bỏ vì trỏ ra ngoài, trỏ tới `.env`, không đọc được: card và terminal đều nói ra, terminal chỉ một lần cho mỗi lý do', t => {
  const { root, S, at, work, user } = world(t), lines = [], say = console.error; put(J(root, 'ngoai/SKILL.md')); put(S('kin/khac.md')); put(J(work, '.env'), 'KHOA=1'); put(S('tot/SKILL.md')); link(J(root, 'ngoai'), S('ra')); put(S('to/SKILL.md'), 'x'.repeat(4 * 1024 * 1024 + 1));
  const names = ['ra', 'to']; if (!WIN) { fs.symlinkSync(J(work, '.env'), S('kin/SKILL.md')); names.push('kin'); }
  console.error = l => { lines.push(l); }; t.after(() => { console.error = say; });
  assert.deepEqual(fs.readdirSync(at()), ['tot']); const was = skillNotes(work, user); assert.deepEqual([was.map(x => x.name).sort(), was.every(x => x.cut)], [names.sort(), true]);
  at(); assert.deepEqual(skillNotes(work, user), was, 'cùng `id`, nên card không nói lại'); assert.equal(lines.length, names.length); for (const n of names) assert.ok(lines.some(l => l.includes(`"${n}"`)), n);
});

test('chép skill: liên kết cứng tới token vừa thay bị gỡ ngay sau khi mở thì vẫn nhận ra; nhiều liên kết cứng thường thì không hỏi lại từng file', { skip: WIN }, t => {
  const { root } = world(t), home = J(root, 'nha'), tok = J(home, '.claude/.credentials.json'), s = J(root, 'sk'), real = { open: fs.openSync, list: fs.readdirSync, now: Date.now }; t.after(() => { fs.openSync = real.open; fs.readdirSync = real.list; Date.now = real.now; });
  put(tok, 'CU'); put(J(s, 'SKILL.md')); put(J(s, 'z')); let k = 0;
  fs.readdirSync = (...a) => { const r = real.list(...a); if (a[0] === '.' && !k++) { put(tok + '.tmp', 'BIMAT'); fs.renameSync(tok + '.tmp', tok); fs.rmSync(J(s, 'z')); fs.linkSync(tok, J(s, 'z')); } return r; };
  fs.openSync = (f, ...a) => { const fd = real.open(f, ...a); if (f === 'z') fs.unlinkSync('z'); return fd; };
  const r = copySkill(s, J(root, 'ra'), () => loginFiles(home)); fs.openSync = real.open; fs.readdirSync = real.list; assert.ok(k); assert.deepEqual([fs.existsSync(J(root, 'ra/z')), r.left], [false, 1]);
  const n = J(root, 'nhieu'); put(J(n, 'SKILL.md')); put(J(n, 'f')); for (let i = 0; i < 600; i++) fs.linkSync(J(n, 'f'), J(n, 'f' + i));
  let asks = 0; Date.now = () => real.now() + 60_000; assert.equal(copySkill(n, J(root, 'ra2'), () => { asks++; return loginFiles(home); }).left, 0); assert.equal(fs.readdirSync(J(root, 'ra2')).length, 602); assert.ok(asks < 60, 'hỏi lại ' + asks + ' lần');
});

test('một thư mục con không tạo được ở chỗ chép: chỉ thiếu thư mục đó', t => {
  const { root } = world(t), s = J(root, 'sk'), make = fs.mkdirSync; for (const f of ['SKILL.md', 'a/x', 'hong/x', 'hong/sau/x', 'z/x']) put(J(s, f)); t.after(() => { fs.mkdirSync = make; });
  fs.mkdirSync = (p, ...a) => { if (path.basename(String(p)) === 'hong') throw Object.assign(new Error('x'), { code: 'ENAMETOOLONG' }); return make(p, ...a); };
  assert.equal(copySkill(s, J(root, 'ra')).left, 1); assert.deepEqual(fs.readdirSync(J(root, 'ra')).sort(), ['SKILL.md', 'a', 'z']);
  fs.mkdirSync = () => { throw Object.assign(new Error('x'), { code: 'ENOSPC' }); }; assert.throws(() => copySkill(s, J(root, 'ra2')), { code: 'ENOSPC' });
});

test('macOS: mở dự án qua `/System/Volumes/Data` thì vẫn đủ skill', { skip: process.platform !== 'darwin' }, t => {
  const { S, work, user } = world(t); put(S('a/SKILL.md')); put(S('a/ref/x.md'));
  assert.deepEqual(fs.readdirSync(J(configRoot('/System/Volumes/Data' + work, user), '.claude/skills')), ['a']);
});
