import { WIN, mode, modeOf } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { runDir, startedAt, startedAtNow, sweep, workDir } from '../rundir.js';

const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-rundir-')));
process.env.TMPDIR = process.env.TEMP = process.env.TMP = path.join(base, 'tmp'); fs.mkdirSync(process.env.TMPDIR); // runDir chỉ ghi trong đây
process.on('exit', () => fs.rmSync(base, { recursive: true, force: true }));
const dead = 2 ** 31 - 4; // không hệ điều hành nào cấp tới. PID của một tiến trình vừa chết thì không dùng được: Windows cấp lại nó sau vài giây
/** Như thể `p` thuộc người khác. */
const foreign = (t, p) => { const real = fs.lstatSync; return t.mock.method(fs, 'lstatSync', (f, ...a) => { const s = real(f, ...a); if (f === p) s.uid += 1; return s; }); };

test('sweep: chỉ xóa thư mục thật, của mình, đúng tên, của tiến trình đã chết', t => {
  const tmp = path.join(base, 'sweep'), out = path.join(base, 'ngoai'), at = n => path.join(tmp, n);
  for (const d of [tmp, out]) fs.mkdirSync(d);
  fs.writeFileSync(path.join(out, 'x'), 'x');
  const gone = [`dp-${dead}-aaaaaa`, `dp-${dead}-Zz09Zz`], other = `dp-${dead}-uiduid`;
  const kept = [other, `dp-${process.pid}-aaaaaa`, 'dp-0-aaaaaa', 'dp-1-aaaaaa', 'dp-99999999999999999999-aaaaaa', `dp--${dead}-aaaaaa`, 'dp-blob-aaaaaa', 'dp-test-aaaaaa', `dp-${dead}-aaaaaaa`, `dp-${dead}-aaaaa`, `xdp-${dead}-aaaaaa`, `dp-${dead}-aa.aaa`];
  for (const n of [...gone, ...kept]) { fs.mkdirSync(path.join(at(n), 'att'), { recursive: true }); fs.writeFileSync(path.join(at(n), 'att', 'f'), 'f'); }
  fs.symlinkSync(out, path.join(at(gone[0]), 'link'));
  fs.writeFileSync(at(`dp-${dead}-ffffff`), 'file'); fs.symlinkSync(out, at(`dp-${dead}-llllll`));
  if (WIN) { kept.shift(); gone.push(other); kept.splice(kept.indexOf('dp-1-aaaaaa'), 1); fs.rmSync(at('dp-1-aaaaaa'), { recursive: true }); } // Windows: không có uid để biết của ai, và không có tiến trình số 1
  else foreign(t, at(other));
  sweep(tmp);
  assert.deepEqual(fs.readdirSync(tmp).sort(), [...kept, `dp-${dead}-ffffff`, `dp-${dead}-llllll`].sort());
  assert.ok(kept.every(n => fs.existsSync(path.join(at(n), 'att', 'f'))));
  assert.deepEqual(fs.readdirSync(out), ['x'], 'đích của symlink còn nguyên');
  sweep(path.join(base, 'không-có'));
});

test('sweep ở chỗ chứa bản riêng: chỉ dọn kho dựng riêng sót lại, không bao giờ đụng một bản riêng', () => {
  const root = path.join(base, 'wt'), kept = [`dp-${dead}-a1b2c3`, `git-${dead}-a1b2c3`, `.git-${process.pid}-aaaaaa`]; // hai cái đầu: bản riêng của repo tên `dp-<số>`, `git-<số>`
  for (const n of [...kept, `.git-${dead}-aaaaaa`]) fs.mkdirSync(path.join(root, n, 'x'), { recursive: true });
  sweep(root, '.git');
  assert.deepEqual(fs.readdirSync(root).sort(), kept.sort());
});

test('runDir: bị dọn thì tạo lại đúng chỗ; chỗ cũ là symlink, của người khác, hay quyền khác 0700 thì mở thư mục mới', t => {
  const a = runDir(); assert.ok(a.startsWith(process.env.TMPDIR)); assert.equal(runDir(), a);
  fs.rmSync(a, { recursive: true });
  assert.equal(runDir(), a); assert.equal(modeOf(a), mode(0o700)); assert.deepEqual(fs.readdirSync(a).sort(), ['.git', 'empty']);
  const out = path.join(base, 'bay'); fs.mkdirSync(out, { mode: 0o700 });
  fs.rmSync(a, { recursive: true }); fs.symlinkSync(out, a);
  const b = runDir(); assert.notEqual(b, a); assert.deepEqual(fs.readdirSync(out), [], 'không ghi theo symlink');
  if (WIN) return assert.equal(runDir(), b); // phần dưới là mode và uid
  fs.chmodSync(b, 0o755);
  const c = runDir(); assert.notEqual(c, b); assert.equal(modeOf(c), 0o700);
  const m = foreign(t, c), d = runDir(); m.mock.restore();
  assert.notEqual(d, c); assert.equal(runDir(), d);
});

test('workDir: tạo khi chưa có, không đụng thứ đang có, không dùng được thì null', async () => {
  const home = n => { const h = path.join(base, 'nha-' + n); fs.mkdirSync(h); return [h, path.join(h, 'DeskPocket')]; };
  const [h1, d1] = home('moi'); assert.deepEqual(await Promise.all([workDir(h1), workDir(h1)]), [d1, d1], 'hai lần cùng lúc');
  fs.writeFileSync(path.join(d1, 'bao cao.docx'), 'x'); assert.equal(await workDir(h1), d1);
  assert.deepEqual([fs.readdirSync(h1), fs.readdirSync(d1), fs.readFileSync(path.join(d1, 'bao cao.docx'), 'utf8')], [['DeskPocket'], ['bao cao.docx'], 'x']);
  const [h2, d2] = home('link'), out = path.join(base, 'noi khac'); fs.mkdirSync(out); fs.symlinkSync(out, d2, 'junction');
  assert.equal(await workDir(h2), out, 'symlink: trả đường dẫn thật'); assert.deepEqual(fs.readdirSync(out), []);
  const [h3, d3] = home('file'); fs.writeFileSync(d3, 'của tôi'); assert.equal(await workDir(h3), null); assert.equal(fs.readFileSync(d3, 'utf8'), 'của tôi');
  const [h4, d4] = home('cut'); fs.symlinkSync(path.join(base, 'khong-co'), d4, 'junction'); assert.equal(await workDir(h4), null, 'symlink cụt'); assert.ok(!fs.existsSync(path.join(base, 'khong-co')));
  assert.equal(await workDir(path.join(base, 'khong-co-nha')), null); assert.ok(!fs.existsSync(path.join(base, 'khong-co-nha')), 'không dựng cả thư mục nhà');
  if (WIN || process.getuid() === 0) return; // Windows không có mode; root thì ghi được mọi chỗ
  const [h5] = home('khoa'); fs.chmodSync(h5, 0o500); assert.equal(await workDir(h5), null); fs.chmodSync(h5, 0o700);
});

test('xóa thư mục tạm không đi theo junction (Windows) hay symlink tới skill của dự án', () => {
  const tmp = path.join(base, 'sweep2'), out = path.join(base, 'skill'), d = path.join(tmp, `dp-${dead}-skills`, 'cfg-1');
  fs.mkdirSync(d, { recursive: true }); fs.mkdirSync(path.join(out, 'con-1'), { recursive: true }); fs.writeFileSync(path.join(out, 'con-1', 'SKILL.md'), 'x');
  fs.symlinkSync(out, path.join(d, 's'), 'junction');
  sweep(tmp);
  assert.deepEqual([fs.readdirSync(tmp), fs.readFileSync(path.join(out, 'con-1', 'SKILL.md'), 'utf8')], [[], 'x']);
});

test('startedAt: đúng giờ, hỏi mà daemon không đứng; không biết thì 0', async t => {
  const from = Date.now(), kid = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']); t.after(() => kid.kill());
  let gap = 0, last = performance.now(); const tick = setInterval(() => { const x = performance.now(); gap = Math.max(gap, x - last); last = x; }, 1);
  const at = await startedAt(kid.pid), took = Date.now() - from; clearInterval(tick); t.diagnostic(`hỏi ${took} ms, daemon đứng lâu nhất ${Math.round(gap)} ms`);
  assert.ok(Math.abs(at - from) < 3000, `${at} và ${from}`); assert.equal(startedAtNow(kid.pid), at); assert.deepEqual([await startedAt(dead), startedAtNow(dead)], [0, 0]);
});
