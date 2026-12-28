// Bấm đúp DeskPocket.cmd (Windows) hay DeskPocket.command (macOS, Linux) là chạy file này: có bản mới thì hỏi cập nhật, thiếu thư viện thì cài, chạy daemon, rồi mở trình duyệt. Đang chạy sẵn thì chỉ mở trình duyệt.
//   node scripts/start.mjs [--port N] [--no-open] [tùy chọn khác của daemon/server.js]
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { update } from './update.mjs';

const args = process.argv.slice(2), at = args.indexOf('--port'), url = `http://localhost:${at < 0 ? 5180 : args[at + 1]}`;
const up = () => fetch(url, { signal: AbortSignal.timeout(2000) }).then(r => r.text()).then(t => t.includes('<title>DeskPocket'), () => false);
const open = () => { if (!args.includes('--no-open')) (process.platform === 'win32' ? spawn('cmd', ['/c', 'start', '', url]) : spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url])).on('error', () => {}); }; // không mở được thì địa chỉ vẫn in ở cửa sổ

if (await up()) { console.log(`DeskPocket đang chạy sẵn: ${url}`); open(); }
else {
  if (process.stdin.isTTY) await update(); // không có ai để hỏi (test, chạy nền) thì thôi
  if (spawnSync(process.execPath, [fileURLToPath(new URL('setup.mjs', import.meta.url)), '--if-needed'], { stdio: 'inherit' }).status !== 0) process.exit(1);
  await import('../daemon/server.js'); // cùng tiến trình: Ctrl+C hay đóng cửa sổ thì daemon tự tắt gọn. Cổng bận thì nó báo rồi thoát
  while (!await up()) await new Promise(r => setTimeout(r, 200));
  console.log('Giữ cửa sổ này mở khi làm việc. Đóng nó là tắt DeskPocket, bàn của bạn vẫn được lưu.');
  open();
}
