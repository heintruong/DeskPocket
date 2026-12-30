// Phần dùng chung của scripts/ui-check.mjs và scripts/perf-check.mjs: hai script tự mở một trình duyệt riêng với hồ sơ tạm.
import { execFile } from 'node:child_process';
import { rmSync } from 'node:fs';
import { basename } from 'node:path';

// Chạy trước mọi script của trang: để lại `desk` ở globalThis.__desk. App gọi backend.open(desk) khi backend có hàm đó, mà bản mock không có.
// Đưa hàm vào qua Object.prototype, không import mock.js rồi gán: hai bên cùng chờ một file thì không biết bên nào chạy trước
export const DESK = `Object.defineProperty(Object.prototype,'open',{configurable:true,
  get(){return this.split&&this.livePort?d=>{globalThis.__desk=d}:undefined},
  set(value){Object.defineProperty(this,'open',{value,writable:true,configurable:true,enumerable:true})}});`;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const gone = k => k.exitCode !== null || k.signalCode !== null ? Promise.resolve() : new Promise(ok => k.once('exit', ok));
// Windows: tiến trình con của trình duyệt sống lâu hơn tiến trình chính và còn giữ file của hồ sơ. Của mình là tiến trình có đường dẫn hồ sơ tạm trong dòng lệnh: tên đó không ai khác có
const holders = dir => new Promise(ok => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  `Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*${basename(dir)}*' } | ForEach-Object { $_.ProcessId }`], { timeout: 20000 }, (e, out) => ok(e ? [] : out.split(/\s+/).filter(Boolean).map(Number))));

// Đóng những tiến trình script đã mở, rồi xóa thư mục tạm của chúng → các thư mục vẫn còn, đã in ra đường dẫn.
// closing: trình duyệt đã được bảo tự đóng (Browser.close). Chờ nó tự thoát rồi mới xóa: khi đó nó tắt luôn các tiến trình con, thứ còn giữ hồ sơ
// Tự lặp, không dùng `maxRetries` của rmSync: trên Windows, Node 24 báo EPERM sau 1 ms mà không thử lại lần nào (đo 30/12)
export async function tidy(kids, dirs, closing, wait = 30000) {
  const all = Promise.all(kids.map(gone)), stop = l => l.forEach(k => { try { k.kill(); } catch {} });
  stop(kids.filter(k => k !== closing));
  await Promise.race([all, sleep(10000)]); stop(kids); await Promise.race([all, sleep(5000)]);
  const left = [];
  for (const d of dirs) for (let t0 = Date.now(), asked = false; ; await sleep(300)) {
    try { rmSync(d, { recursive: true, force: true }); break; } catch (e) {
      const ms = Date.now() - t0;
      if (ms > wait) { left.push(d); console.error(`✕ Còn lại thư mục tạm, xóa tay được: ${d} (${e.code})`); break; }
      if (process.platform === 'win32' && ms > 3000 && !asked) { asked = true; for (const pid of await holders(d)) try { process.kill(pid); } catch {} }
    }
  }
  return left;
}
