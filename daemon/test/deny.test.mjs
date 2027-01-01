// Luật cấm từ ba file cài đặt: phần xét chữ và file, không chạy Claude Code (phần chạy thật: plugins-real.test.mjs). Luật của riêng `.claude/settings.json`: plugins.test.mjs.
// Bảng đầu vào → đầu ra, số ca trong ngoặc: docs/plans/2026-12-30-luat-cam-cai-dat-rieng.md.
import { WIN } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { anchored, denyOf, MAX_CHARS, MAX_RULES } from '../deny.js';

const J = path.join, put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof s === 'string' ? s : JSON.stringify(s)); };
const D = (...deny) => ({ permissions: { deny } }), many = (n, k = 'R') => Array.from({ length: n }, (_, i) => k + i);
const P = d => J(d, '.claude/settings.json'), L = d => J(d, '.claude/settings.local.json');
/** Nhà giả riêng của bài, một dự án trong đó, và file của người dùng ở tab `claude`. */
function world(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(J(os.tmpdir(), 'dp-deny-'))), home = J(root, 'home'), work = J(home, 'code/repo'), user = J(home, '.claude');
  fs.mkdirSync(work, { recursive: true }); t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return { root, home, work, user, U: J(user, 'settings.json') };
}
/** Mọi mã của một lần đọc. */
const codes = r => [r.code, ...(r.more ?? [])].filter(Boolean);

test('(1, 2, 3) ba nguồn cộng lại, luật trùng một lần; `/x` của người dùng neo ở thư mục cấu hình của tab, của dự án thì ở thư mục làm việc', t => {
  const { home, work, user, U } = world(t); put(U, D('Read(/u)', 'Read(tran)', 'Read(~/n)', 'Bash(x)')); put(P(work), D('Read(/p)', 'Bash(x)')); put(L(work), D('Read(/l)', 'Bash(x)', 'WebFetch'));
  const r = denyOf(work, user), mine = ['Read(~/.claude/u)', 'Read(tran)', 'Read(~/n)', 'Bash(x)'];
  assert.deepEqual(r, { managed: [...mine, 'Read(/p)', 'Read(/l)', 'WebFetch'], settings: [...mine, anchored('Read(/p)', work), anchored('Read(/l)', work), 'WebFetch'], code: null });
  put(J(home, '.claude-work/settings.json'), D('Read(/u)', 'Edit( /a b/**)', 'Read(//u)', 'Bash(/u)', 'Read')); // không lẫn sang tab khác
  assert.deepEqual(denyOf(work, J(home, '.claude-work')).managed.slice(0, 5), ['Read(~/.claude-work/u)', 'Edit( ~/.claude-work/a b/**)', 'Read(//u)', 'Bash(/u)', 'Read']);
  assert.deepEqual(denyOf(work).managed, ['Read(/p)', 'Bash(x)', 'Read(/l)', 'WebFetch'], 'không có tab: chỉ của dự án');
});

test('(5) bản riêng: luật của `settings.local.json` ở thư mục gốc theo sang; luật của người dùng viết theo `~` hay tuyệt đối thì giữ nguyên', t => {
  const { root, work, user, U } = world(t), rieng = J(root, 'rieng'); fs.mkdirSync(rieng); put(L(work), D('Read(/l)')); put(U, D('Read(/u)', 'Read(~/n)', 'Read(//t)', 'Read(a/b)'));
  const at = r => anchored(r, work), r = denyOf(rieng, user, work); assert.equal(r.code, null);
  assert.deepEqual(r.managed, ['Read(~/.claude/u)', 'Read(~/n)', 'Read(//t)', 'Read(a/b)', 'Read(/l)', at('Read(/a/b)'), at('Read(/l)')]);
});

test('(6, 7, 8) `settings.local.json` ở gốc repo chính: đọc từ thư mục con và từ git worktree, trừ khi gốc là thư mục nhà, của người khác, trên Windows, hay `.git` là giả', t => {
  const { root, home, work, user } = world(t), con = J(work, 'nhanh'), cay = J(root, 'cay'), git = (d, ...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@x', '-C', d, ...a], { stdio: 'pipe' });
  const of = (d, win = false) => denyOf(d, user, null, win).managed; put(J(work, 'a'), '1'); git(work, 'init', '-q'); git(work, 'add', 'a'); git(work, 'commit', '-qm', 'x'); git(work, 'worktree', 'add', '-q', cay); fs.mkdirSync(con);
  put(L(work), D('Read(/goc)')); put(P(work), D('P')); put(L(con), D('C')); put(L(cay), D('W'));
  assert.deepEqual([of(con), of(cay), of(work)], [['Read(/goc)', 'C'], ['Read(/goc)', 'W'], ['P', 'Read(/goc)']]); assert.deepEqual([of(con, true), of(cay, true)], [['C'], ['W']], 'Windows');
  assert.deepEqual(denyOf(con, user, null, false).settings, [anchored('Read(/goc)', con), 'C'], 'neo ở thư mục làm việc, không ở gốc repo');
  if (!WIN) { const m = t.mock.method(process, 'getuid', () => fs.statSync(work).uid + 1); assert.deepEqual(of(con), ['C'], 'gốc của người khác'); m.mock.restore(); }
  // `.git` trỏ sang repo không ghi nhận nó
  const la = J(root, 'la'); put(J(la, '.git'), 'gitdir: ' + J(work, '.git/worktrees/cay')); assert.deepEqual(of(la), []);
  // gốc là thư mục nhà
  const h2 = J(root, 'h2'), sau = J(h2, 'x'); fs.mkdirSync(J(h2, '.git'), { recursive: true }); fs.mkdirSync(sau); put(L(h2), D('H')); assert.deepEqual([denyOf(sau, J(h2, '.claude'), null, false).managed, denyOf(sau, user, null, false).managed], [[], ['H']]);
});

test('(9, 16) hai file mới: chỉ lấy `permissions.deny`, bỏ mục không dùng được, khóa trùng thì bản sau thắng', t => {
  const { work, user, U } = world(t);
  for (const f of [U, L(work)]) {
    const of = v => { put(f, v); const r = denyOf(work, user); assert.equal(r.code, null); return r.managed; };
    assert.deepEqual(of({ permissions: { deny: ['A'], allow: ['Bash(*)'], ask: ['B'], defaultMode: 'bypassPermissions', additionalDirectories: ['/'] }, hooks: { PreToolUse: [] }, env: { A: '1' }, sandbox: { enabled: false }, apiKeyHelper: 'x', enabledPlugins: { a: true } }), ['A']);
    assert.deepEqual(of(D('A', 1, null, ['B'], {}, '', '  ', 'Read(!~/.claude.json)', 'C')), ['A', 'C']); for (const v of [{}, [], null, 1, { permissions: null }, { permissions: { deny: 'A' } }, '{"__proto__":{"permissions":{"deny":["A"]}}}']) assert.deepEqual(of(v ?? 'null'), []);
    assert.deepEqual([of('{"permissions":{"deny":["A"]},"permissions":{}}'), of('{"permissions":{"deny":["A"],"deny":["B"]}}'), of('\ufeff{"permissions":{"deny":["A"]}}')], [[], ['B'], ['A']]); fs.rmSync(f);
  }
});

test('(10, 11) trần tính chung cho mọi nguồn: quá thì lượt không chạy, không nguồn nào bị lặng lẽ bỏ', t => {
  const { root, work, user, U } = world(t), rieng = J(root, 'rieng'); fs.mkdirSync(rieng); const set = (a, b, c) => { put(U, D(...a)); put(P(work), D(...b)); put(L(work), D(...c)); return denyOf(work, user); };
  const third = MAX_RULES / 4, ok = set(many(third, 'A'), many(third, 'B'), many(2 * third, 'C')); assert.deepEqual([ok.code, ok.managed.length], [null, MAX_RULES]);
  assert.deepEqual(set(many(third, 'A'), many(third, 'B'), many(2 * third + 1, 'C')), { managed: [], settings: [], code: 'deny-big' }); assert.equal(set(many(third + 1, 'A'), many(third, 'B'), many(2 * third, 'C')).code, 'deny-big');
  assert.equal(set(many(MAX_RULES), many(MAX_RULES), many(MAX_RULES)).code, null, 'luật trùng chỉ đếm một lần');
  const x = (n, k) => [k.repeat(n)]; assert.equal(set(x(3000, 'a'), x(3000, 'b'), x(MAX_CHARS - 6000, 'c')).code, null); assert.equal(set(x(3000, 'a'), x(3000, 'b'), x(MAX_CHARS - 5999, 'c')).code, 'deny-big');
  // luật ngắn khi khai, dài khi viết theo thư mục gốc; thêm dần tới lúc bản riêng hết chỗ
  const dai = (k, n) => Array.from({ length: n }, (_, i) => `Read(${k}${i}/x)`); let n = 0; do { n++; assert.equal(set(dai('u', n), dai('p', n), dai('l', n)).code, null, `${n}: thư mục gốc vẫn vừa`); } while (!denyOf(rieng, user, work).code);
  assert.equal(denyOf(rieng, user, work).code, 'deny-big-apart'); set(dai('u', n - 1), dai('p', n - 1), dai('l', n - 1)); assert.equal(denyOf(rieng, user, work).code, null);
});

test('(12, 13, 14, 15) file không đọc được: mỗi nguồn một mã, luật của file khác giữ nguyên; symlink ra ngoài của dự án thì không đọc, của người dùng thì đọc', { timeout: 20_000 }, t => {
  const { root, home, work, user, U } = world(t), all = { [U]: 'deny-unread-user', [P(work)]: 'deny-unread', [L(work)]: 'deny-unread-local' }, fresh = () => { put(U, D('U')); put(P(work), D('P')); put(L(work), D('L')); };
  for (const [f, code] of Object.entries(all)) {
    const rest = ['U', 'P', 'L'].filter((_, i) => Object.keys(all)[i] !== f), bad = (what, make) => { fresh(); fs.rmSync(f); make(); const r = denyOf(work, user); assert.deepEqual([codes(r), r.managed, r.settings], [[code], rest, rest], `${code}: ${what}`); fs.rmSync(f, { recursive: true }); };
    for (const [k, v] of Object.entries({ trống: '', hỏng: '{"permissions":{"deny":["X"', 'chú thích': '{//\n"permissions":{"deny":["X"]}}', 'quá 1 MB': JSON.stringify(D('X')) + ' '.repeat(1024 * 1024) })) bad(k, () => put(f, v));
    bad('thư mục', () => fs.mkdirSync(f));
    if (WIN) continue; // symlink tới file cần quyền quản trị
    bad('/dev/zero', () => fs.symlinkSync('/dev/zero', f)); bad('vòng', () => fs.symlinkSync(f, f)); bad('không tới đâu', () => fs.symlinkSync(J(root, 'mat'), f)); bad('FIFO', () => execFileSync('mkfifo', [f]));
    put(J(root, 'dot/s.json'), D('X')); put(J(home, '.claude.json'), D('X'));
    for (const to of [J(root, 'dot/s.json'), J(home, '.claude.json')]) if (f !== U) bad('symlink ra ngoài', () => fs.symlinkSync(to, f));
    if (f === U) { fresh(); fs.rmSync(f); fs.symlinkSync(J(root, 'dot/s.json'), f); assert.deepEqual([codes(denyOf(work, user)), denyOf(work, user).managed], [[], ['X', 'P', 'L']], 'dotfiles'); fs.rmSync(f); }
  }
  for (const f of Object.keys(all)) put(f, '{'); assert.deepEqual(codes(denyOf(work, user)).sort(), Object.values(all).sort(), 'hỏng cả ba thì nói cả ba');
  // `settings.local.json` của worktree là symlink tới file ở repo chính
  if (!WIN) { const cay = J(work, 'cay'); fs.mkdirSync(J(work, '.git')); fresh(); fs.mkdirSync(J(cay, '.claude'), { recursive: true }); fs.symlinkSync(L(work), L(cay)); assert.deepEqual([denyOf(cay, user).managed, codes(denyOf(cay, user))], [['U', 'L'], []]); }
});

test('(24) bản riêng: cấu hình là symlink tới đúng file của thư mục gốc thì luật của thư mục gốc vẫn còn, không báo gì, không tính hai lần', t => {
  for (const kind of ['settings.json', 'settings.local.json', '.claude']) {
    if (WIN && kind !== '.claude') continue; // symlink tới file cần quyền quản trị; tới thư mục thì có junction
    const { root, work, user, U } = world(t), rieng = J(root, 'rieng'), all = kind === '.claude'; fs.mkdirSync(all ? rieng : J(rieng, '.claude'), { recursive: true });
    put(U, D('U')); put(P(work), D('Bash(curl *)', 'Read(/kin.txt)')); put(L(work), D('L')); const want = denyOf(rieng, user, work); assert.deepEqual([want.code, want.managed], [null, ['U', 'Bash(curl *)', 'Read(/kin.txt)', 'L', anchored('Read(/kin.txt)', work)]]);
    const at = all ? '.claude' : J('.claude', kind); fs.symlinkSync(J(work, at), J(rieng, at), all ? 'junction' : 'file');
    for (const win of [false, true]) assert.deepEqual(denyOf(rieng, user, work, win).managed.slice(0, 4), want.managed.slice(0, 4), `${kind}, win=${win}`); assert.deepEqual(denyOf(rieng, user, work), want, kind);
    put(P(work), D(...many(MAX_RULES - 2))); assert.deepEqual([denyOf(rieng, user, work).code, denyOf(rieng, user, work).managed.length], [null, MAX_RULES], `${kind}: vừa đúng trần`);
    put(P(work), '{'); put(L(work), '{'); assert.deepEqual(codes(denyOf(rieng, user, work)), ['deny-unread', 'deny-unread-local'], `${kind}: file gốc hỏng thì vẫn báo, mỗi file một lời`);
  }
});

test('(25) file của dự án là symlink tới file của người dùng mà không đọc được ở vai dự án: luật của người dùng vẫn tính vào trần', t => {
  const { root, home, work, user, U } = world(t); put(U, D(...many(MAX_RULES))); fs.symlinkSync(user, J(work, '.claude'), 'junction');
  let r = denyOf(work, user); assert.deepEqual([r.code, r.managed.length], ['deny-unread', MAX_RULES]); put(U, D(...many(MAX_RULES + 1))); r = denyOf(work, user); assert.deepEqual([r.code, r.managed], ['deny-big', []]);
  // thư mục nhà, mà `~/.claude` nằm ở kho dotfiles ngoài thư mục nhà
  fs.renameSync(user, J(root, 'dot')); fs.symlinkSync(J(root, 'dot'), user, 'junction'); assert.equal(denyOf(home, user).code, 'deny-big');
});

test('(18) một luật xấu dài 65.536 ký tự không làm daemon đứng', t => {
  const { root, work, user, U } = world(t), rieng = J(root, 'rieng'), N = 65536; fs.mkdirSync(rieng); put(L(work), {});
  const once = u => { const at = performance.now(), r = denyOf(rieng, user, work); assert.equal(r.code, 'deny-big', u); return performance.now() - at; };
  const of = u => { const ms = Math.min(once(u), once(u)); assert.ok(ms < 100, `${u}: ${ms} ms`); return ms; };
  let max = 0; for (const [k, s] of Object.entries({ trắng: ' '.repeat(N) + 'x', 'trắng trong ngoặc': 'Read(' + ' '.repeat(N) + 'x', 'trắng sau ngoặc': 'Read(a)' + ' '.repeat(N) + 'x', ngoặc: 'Read(' + ') '.repeat(N / 2) + 'x', 'mở ngoặc': 'Read('.repeat(N / 5), 'gạch chéo': 'Read(' + '/'.repeat(N) + ')', './': 'Read(' + './'.repeat(N / 2) + ')', '/**': 'Read(a' + '/**'.repeat(N / 3) + 'x)', 'xuống dòng': 'Read(' + '\n'.repeat(N) + ')', 'không ngoặc': 'x'.repeat(N) }))
    for (const f of [L(work), U]) { put(f, D(s)); max = Math.max(max, of(k)); put(f, {}); }
  put(L(work), { permissions: { deny: many(90_000, 'a') } }); max = Math.max(max, of('90.000 luật')); t.diagnostic(`lâu nhất ${max.toFixed(1)} ms`);
});

test('(19, 20) thư mục làm việc là thư mục nhà: một file ở hai vai thì đếm một lần, tab khác thì đó là file của dự án', t => {
  const { home, user, U } = world(t), r = many(MAX_RULES - 1); put(U, D(...r, 'Read(/x)')); let d = denyOf(home, user);
  assert.deepEqual([d.code, d.managed, d.settings.at(-1)], [null, [...r, 'Read(~/.claude/x)', 'Read(/x)'], anchored('Read(/x)', home)]);
  const n = Math.min(MAX_RULES, Math.floor(MAX_CHARS / anchored('Read(/100)', home).length)); put(U, D(...many(n, '').map(i => `Read(/${i})`))); d = denyOf(home, user); assert.deepEqual([d.code, d.managed.length], [null, 2 * n], 'mỗi luật neo thành hai');
  put(U, D(...many(MAX_RULES + 1))); assert.equal(denyOf(home, user).code, 'deny-big');
  put(U, D('Read(/x)')); put(J(home, '.claude-work/settings.json'), D('Read(/y)')); put(L(home), D('L')); assert.deepEqual(denyOf(home, J(home, '.claude-work')).managed, ['Read(~/.claude-work/y)', 'Read(/x)', 'L']);
  assert.deepEqual(denyOf(J(home, 'code'), J(home, '.claude-work')).managed, ['Read(~/.claude-work/y)'], 'ở thư mục khác thì `~/.claude` không liên quan');
  put(U, '{'); assert.deepEqual(codes(denyOf(home, user)).sort(), ['deny-unread-user'], 'một file, một lời báo');
  const rieng = J(home, 'rieng'); put(P(rieng), '{'); assert.deepEqual(codes(denyOf(rieng, user, home)), ['deny-unread-user', 'deny-unread'], 'bản riêng cũng hỏng: hai file, hai lời báo');
});

test('(23) không có thư mục làm việc: chỉ luật của người dùng', t => {
  const { work, user, U } = world(t); put(P(work), D('P')); assert.deepEqual(denyOf(null, user), { managed: [], settings: [], code: null }); put(U, D('mcp__a__xoa', 'Read(/u)'));
  assert.deepEqual(denyOf(null, user), { managed: ['mcp__a__xoa', 'Read(~/.claude/u)'], settings: ['mcp__a__xoa', 'Read(~/.claude/u)'], code: null }); put(U, D(...many(MAX_RULES + 1))); assert.equal(denyOf(null, user).code, 'deny-big');
});
