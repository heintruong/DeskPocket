// Bấm đúp DeskPocket.cmd (Windows) hay DeskPocket.command (macOS, Linux) là chạy file này: có bản mới thì hỏi cập nhật, thiếu thư viện thì cài, chạy daemon, rồi mở trình duyệt. Đang chạy sẵn thì chỉ mở trình duyệt.
// Bản cài (scripts/launch.mjs gọi) thì khác: daemon chạy nền, cập nhật hỏi ở giao diện, thư viện có sẵn trong gói.
//   node scripts/start.mjs [--port N] [--no-open] [tùy chọn khác của daemon/server.js]
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), at = args.indexOf('--port'), mine = `http://localhost:${at < 0 ? 5180 : args[at + 1]}`;
const up = url => fetch(url, { signal: AbortSignal.timeout(2000) }).then(r => r.text()).then(t => t.includes('<title>DeskPocket'), () => false);
const open = url => { if (!args.includes('--no-open')) (process.platform === 'win32' ? spawn('cmd', ['/c', 'start', '', url]) : spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url])).on('error', () => {}); }; // không mở được thì địa chỉ vẫn in ở cửa sổ
const here = fileURLToPath(new URL('..', import.meta.url)); // thư mục app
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

/** Bản cài (scripts/launch.mjs): daemon chạy nền qua trông coi, cửa sổ này đóng được ngay. Daemon không mở được thì nói vì sao ở đây, không để lời đó nằm im trong log. */
async function background() {
  const log = path.join(os.homedir(), '.deskpocket', 'daemon.log'), size = () => { try { return fs.statSync(log).size; } catch { return 0; } }, end = Date.now() + 20_000;
  for (;;) {
    const from = size(), c = spawn(process.execPath, [fileURLToPath(new URL('keeper.mjs', import.meta.url)), ...args.filter(a => a !== '--no-open')], { cwd: os.homedir(), detached: true, windowsHide: true, stdio: 'ignore' });
    let code; c.once('exit', n => { code = n ?? 1; }).once('error', () => { code = 1; }); c.unref();
    while (code === undefined && Date.now() < end) { if (await up(mine)) { console.log(`DeskPocket đang chạy nền: ${mine}\nĐóng cửa sổ này được. Tắt DeskPocket ở Cài đặt → Ứng dụng.`); return open(mine); } await wait(); }
    const url = code === 3 && await other(); // 3: có daemon khác rồi
    if (url) return join(url);
    if (code === 3 && Date.now() < end) { await wait(); continue; } // nó đang khởi động, hoặc đang tắt dở: chờ tới lượt
    const now = size(); let text = ''; try { text = fs.readFileSync(log).subarray(now < from ? 0 : from).toString().trim(); } catch {}
    console.error(`✕ DeskPocket chưa chạy được${code === undefined ? ' sau 20 giây' : ''}.\n${text}\nXem thêm: ${log}`); process.exit(1);
  }
}

const there = await up(mine) ? mine : await other();
if (there) join(there);
else if (/^versions$/.test(path.basename(path.join(here, '..'))) && fs.existsSync(path.join(here, '..', '..', 'current'))) await background(); // không hỏi launch.mjs: bản zip nhẹ vừa cập nhật thì tiến trình này sẽ giữ module đó của bản cũ
else {
  const { update } = await import('./update.mjs');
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
