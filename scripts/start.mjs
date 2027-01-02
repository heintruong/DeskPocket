// Bấm đúp DeskPocket.cmd (Windows) hay DeskPocket.command (macOS, Linux) là chạy file này: có bản mới thì hỏi cập nhật, thiếu thư viện thì cài, chạy daemon, rồi mở trình duyệt. Đang chạy sẵn thì chỉ mở trình duyệt.
//   node scripts/start.mjs [--port N] [--no-open] [tùy chọn khác của daemon/server.js]
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { update } from './update.mjs';

const args = process.argv.slice(2), at = args.indexOf('--port'), mine = `http://localhost:${at < 0 ? 5180 : args[at + 1]}`;
const up = url => fetch(url, { signal: AbortSignal.timeout(2000) }).then(r => r.text()).then(t => t.includes('<title>DeskPocket'), () => false);
const open = url => { if (!args.includes('--no-open')) (process.platform === 'win32' ? spawn('cmd', ['/c', 'start', '', url]) : spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url])).on('error', () => {}); }; // không mở được thì địa chỉ vẫn in ở cửa sổ
const wait = () => new Promise(r => setTimeout(r, 200));
/** Daemon của nhà này đang chạy ở cổng khác → địa chỉ của nó. Tự đọc file thay vì nạp daemon/lock.js: lúc này bản mới có thể chưa tải về, mà module đã nạp thì không nạp lại được. */
const other = async () => {
  try {
    const { pid, port } = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.deskpocket', 'daemon.json'), 'utf8')), url = `http://localhost:${port}`;
    process.kill(pid, 0); // daemon đó chết ngang thì file còn lại, mà cổng có thể đã thuộc về DeskPocket của nhà khác
    return await up(url) ? url : null;
  } catch { return null; }
};
const join = url => { console.log(`DeskPocket đang chạy sẵn: ${url}`); open(url); };

const there = await up(mine) ? mine : await other();
if (there) join(there);
else {
  if (process.stdin.isTTY) await update(); // không có ai để hỏi (test, chạy nền) thì thôi
  if (spawnSync(process.execPath, [fileURLToPath(new URL('setup.mjs', import.meta.url)), '--if-needed'], { stdio: 'inherit' }).status !== 0) process.exit(1);
  const { claim } = await import('../daemon/lock.js'), end = Date.now() + 20_000;
  for (let lock = claim(); !lock.ok && lock.busy && Date.now() < end; lock = claim()) { // bấm đúp hai lần: cái kia đang khởi động, chờ trang của nó. Hoặc daemon cũ đang tắt dở: chờ tới lượt
    const url = await other();
    if (url) { join(url); process.exit(0); }
    await wait();
  }
  await import('../daemon/server.js'); // cùng tiến trình: Ctrl+C hay đóng cửa sổ thì daemon tự tắt gọn. Cổng bận, hay không giữ được khóa, thì nó báo rồi thoát
  while (!await up(mine)) await wait();
  console.log('Giữ cửa sổ này mở khi làm việc. Đóng nó là tắt DeskPocket, bàn của bạn vẫn được lưu.');
  open(mine);
}
