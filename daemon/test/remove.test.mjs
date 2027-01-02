// Nút "Gỡ DeskPocket", phần daemon. Bảng ca: docs/plans/2027-01-02-go-app.md. Phần xóa sau khi daemon thoát: scripts/keeper-test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { codeOf, sizes, whatOf, wipe } from '../../scripts/remove.mjs';
import { createRemove } from '../remove.js';

const make = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-gỡ & ')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
const write = (f, s = 'x') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); return f; };

test('mã thoát: đi và về khớp nhau, mã thường không phải lời bảo gỡ', () => {
  for (const claude of [true, false]) for (const desk of [true, false]) assert.deepEqual(whatOf(codeOf({ claude, desk })), { claude, desk });
  for (const c of [0, 1, 3, 4, 75, 79, 84, null, undefined]) assert.equal(whatOf(c), null, String(c));
});

test('chỗ cài: chỉ tên của DeskPocket bị xóa; ~/.deskpocket là liên kết thì chỉ liên kết mất', async (t) => {
  const dir = make(t), base = path.join(dir, 'cài'), home = path.join(dir, 'nhà'), out = path.join(dir, 'ngoài'); write(path.join(out, 'a')); fs.mkdirSync(home);
  for (const f of ['current', 'bad', 'node.exe', 'node', 'launch.mjs', 'current.12.tmp', '.tai-9/x', 'versions/1.0.0/a', 'extension/b', 'claude/2/c', 'current.txt', 'node.txt', 'ảnh/tôi.png']) write(path.join(base, f));
  fs.symlinkSync(out, path.join(home, '.deskpocket'), 'junction'); write(path.join(home, '.deskpocket-wt', 'viec', 'a'));
  await wipe({ base, home, claude: true, desk: true });
  const other = process.platform === 'win32' ? 'node' : 'node.exe'; // tên của hệ điều hành khác: không phải do bản này đặt
  assert.deepEqual(fs.readdirSync(base).sort(), ['current.txt', other, 'node.txt', 'ảnh'].sort()); assert.ok(!fs.readdirSync(home).includes('.deskpocket')); assert.ok(fs.existsSync(path.join(out, 'a'))); assert.ok(fs.existsSync(path.join(home, '.deskpocket-wt', 'viec', 'a')), 'còn bản riêng thì để nguyên');
});

test('dung lượng: liên kết cứng tính một lần, không theo liên kết ra ngoài', async (t) => {
  const dir = make(t), base = path.join(dir, 'cài'), home = path.join(dir, 'nhà'), out = path.join(dir, 'ngoài'); write(path.join(out, 'to'), 'x'.repeat(5000));
  const n = write(path.join(base, 'versions', '1.0.0', 'n'), 'x'.repeat(1000)); fs.linkSync(n, path.join(base, process.platform === 'win32' ? 'node.exe' : 'node')); write(path.join(base, 'claude', 'c'), 'x'.repeat(300)); write(path.join(home, '.deskpocket', 'd'), 'x'.repeat(20));
  fs.symlinkSync(out, path.join(base, 'versions', 'ra'), 'junction'); const s = await sizes({ base, home });
  assert.ok(s.app >= 1000 && s.app < 2000, String(s.app)); assert.equal(s.claude, 300); assert.equal(s.desk, 20); assert.equal((await sizes({ base: path.join(dir, 'không có'), home })).app, 0);
});

test('tin remove: tắt mục tự chạy trước, bỏ DeskPocket.app của mình, rồi mới bảo daemon tắt', async (t) => {
  const dir = make(t), plist = (id) => `<dict><key>CFBundleIdentifier</key><string>${id}</string></dict>`, log = []; let boot = { ok: true };
  const mine = path.join(dir, 'a', 'DeskPocket.app'), other = path.join(dir, 'b', 'DeskPocket.app'); write(path.join(mine, 'Contents/Info.plist'), plist('app.deskpocket')); write(path.join(other, 'Contents/Info.plist'), plist('com.khac'));
  const make1 = (base = dir) => createRemove({ base, home: dir, places: [path.join(dir, 'a'), path.join(dir, 'b'), path.join(dir, 'c')], autostart: async (m) => { log.push(m); return boot; }, leave: (o) => log.push(o) }).handle;
  for (const m of ['remove', 'remove-info']) assert.equal((await make1(null)[m]({ claude: true, desk: true })).code, 'remove-none'); assert.deepEqual(log, []);
  const h = make1(); boot = { ok: false, code: 'start-fail', message: 'start-fail' }; assert.equal((await h.remove({ claude: true, desk: true })).code, 'start-fail'); assert.ok(fs.existsSync(mine), 'chưa gỡ gì'); assert.deepEqual(log, [{ on: false }]);
  boot = { ok: true }; const r = await h.remove({ claude: false, desk: true }); assert.ok(r.ok); assert.ok(!fs.existsSync(mine)); assert.ok(fs.existsSync(other)); assert.equal(log.length, 2, 'chưa tắt trước khi trả lời xong');
  r.last(); assert.deepEqual(log[2], { code: 82, removed: { left: [] } }); assert.equal((await h.remove({ claude: true, desk: true })).code, 'remove-none', 'lần thứ hai');
});

test('DeskPocket.app không xóa được: nói ra, vẫn gỡ phần còn lại', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async (t) => {
  const dir = make(t), app = path.join(dir, 'a', 'DeskPocket.app'); write(path.join(app, 'Contents/Info.plist'), '<key>CFBundleIdentifier</key>\n<string>app.deskpocket</string>'); fs.chmodSync(path.join(app, 'Contents'), 0o500);
  let said; const r = await createRemove({ base: dir, home: dir, places: [path.join(dir, 'a')], autostart: async () => ({ ok: true }), leave: (o) => { said = o; } }).handle.remove({ claude: true, desk: false }); fs.chmodSync(path.join(app, 'Contents'), 0o700); assert.ok(r.ok); r.last(); assert.deepEqual(said, { code: 81, removed: { left: [app] } });
});
