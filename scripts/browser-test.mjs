// scripts/browser.mjs: thư mục tạm còn bị giữ thì chờ rồi xóa, không bỏ cuộc ngay; chỉ dừng đúng tiến trình của mình; còn sót thì nói rõ.
//   node scripts/browser-test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tidy } from './browser.mjs';

const win = process.platform === 'win32', sleep = ms => new Promise(r => setTimeout(r, ms));
const alive = k => k.exitCode === null && k.signalCode === null;
const dir = () => { const d = mkdtempSync(join(tmpdir(), 'deskpocket-test-')); mkdirSync(join(d, 'a')); writeFileSync(join(d, 'a', 'b'), 'x'); return d; };
// giữ thư mục `ms` mili giây: trên Windows là một tiến trình đứng trong đó (như tiến trình con của trình duyệt), nơi khác là bỏ quyền ghi
async function hold(d, ms, ...args) {
  if (!win) { chmodSync(join(d, 'a'), 0o500); setTimeout(() => chmodSync(join(d, 'a'), 0o700), ms); return null; }
  const k = spawn(process.execPath, ['-e', `console.log(1);setTimeout(()=>{},${ms})`, ...args], { cwd: join(d, 'a'), stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise(ok => k.stdout.once('data', ok)); return k;
}

if (!win && process.getuid() === 0) { console.log('✓ bỏ qua: chạy bằng root thì không giữ được thư mục'); process.exit(0); }
const said = [], log = console.error; console.error = s => said.push(s);

{ const d = dir(); await hold(d, 1200);
  assert.throws(() => rmSync(d, { recursive: true, force: true }), 'thư mục phải đang bị giữ');
  assert.deepEqual(await tidy([], [d]), []); assert.ok(!existsSync(d), 'nhả ra thì xóa được'); }

{ const d = dir(), k = spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' }), other = spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' });
  await tidy([k], [d]); assert.ok(!alive(k), 'tiến trình đã mở thì dừng'); assert.ok(alive(other), 'tiến trình khác thì không đụng'); other.kill(); }

{ const d = dir(), k = spawn(process.execPath, ['-e', 'setTimeout(()=>{},700)'], { stdio: 'ignore' });
  await tidy([k], [d], k); assert.equal(k.exitCode, 0, 'đã bảo tự đóng thì chờ nó tự thoát, không giết'); }

{ const d = dir(), k = await hold(d, 9000), t0 = Date.now(); // không phải của mình, và giữ lâu hơn thời gian chờ
  assert.deepEqual(await tidy([], [d], null, 1500), [d]); assert.ok(Date.now() - t0 < 8000);
  assert.ok(said.some(s => s.includes(d)), 'in ra đường dẫn còn lại'); if (k) { assert.ok(alive(k)); k.kill(); await sleep(300); } else chmodSync(join(d, 'a'), 0o700);
  rmSync(d, { recursive: true, force: true }); }

if (win) { const d = dir(), k = await hold(d, 60000, d); // con cháu của trình duyệt: có đường dẫn hồ sơ trong dòng lệnh
  assert.deepEqual(await tidy([], [d]), []); assert.ok(!alive(k) || (await sleep(500), !alive(k))); }

console.error = log; console.log('✓ dọn thư mục tạm: chờ nhả, dừng đúng tiến trình của mình, còn sót thì nói'); process.exit(0);
