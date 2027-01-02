// Gỡ bản cài khỏi máy: docs/plans/2027-01-02-go-app.md. Trông coi (scripts/keeper.mjs) gọi `wipe` khi daemon đã thoát với mã của `codeOf`; daemon/remove.js hỏi dung lượng.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { sweep } from '../daemon/rundir.js';
import { CMD, NODE } from './launch.mjs';

const WIN = process.platform === 'win32', CODE = 80;
/** Mã thoát của daemon nói phần nào phải gỡ. `claude`, `desk`: true là bỏ cả nó. Không ghi ra file: không ai sửa được, và không còn lại khi đứt giữa chừng. */
export const codeOf = ({ claude, desk }) => CODE + (claude ? 1 : 0) + (desk ? 2 : 0);
/** Mã thoát → {claude, desk}, null khi không phải lời bảo gỡ. */
export const whatOf = code => code >= CODE && code <= CODE + 3 ? { claude: !!(code - CODE & 1), desk: !!(code - CODE & 2) } : null;

/** Những tên DeskPocket đặt ở chỗ cài. Thứ khác ở đó là của người dùng. */
const MINE = ['current', 'previous', 'bad', 'launch.mjs', CMD, NODE, 'versions', 'extension'], REST = /^\.tai-|^(current|previous|bad|launch\.mjs|DeskPocket\.(cmd|command|sh)|node(\.exe)?)(\.\d+)?\.tmp$/;
const list = dir => { try { return fs.readdirSync(dir); } catch { return []; } };
const parts = (base, claude) => list(base).filter(n => MINE.includes(n) || REST.test(n) || claude && n === 'claude').map(n => path.join(base, n));

/** Xóa `p`, không theo liên kết. Một file đang bị giữ không được làm các file khác ở lại. */
async function drop(p) {
  try { return await fs.promises.rm(p, { recursive: true, force: true }); } catch {}
  let dir = false; try { dir = fs.lstatSync(p).isDirectory(); } catch {} // junction thì không phải: đi vào là xóa nhầm thứ nó trỏ tới
  if (!dir) return;
  for (const n of list(p)) await drop(path.join(p, n));
  await fs.promises.rmdir(p).catch(() => {});
}

/** Gỡ. Trên Windows `node.exe` đang chạy chính file này nên không xóa được: một `cmd.exe` tách rời chờ tiến trình này thoát (stdin của nó đóng) rồi xóa nốt, thử lại tới 20 giây.
 * Phải là `cmd`: PowerShell tách rời thì thoát ngay, còn `conhost --headless` thì chết theo tiến trình này (đã đo 2/1/2027). */
export async function wipe({ base, home = os.homedir(), claude, desk }) {
  if (desk) await drop(path.join(home, '.deskpocket'));
  await fs.promises.rmdir(path.join(home, '.deskpocket-wt')).catch(() => {}); // chỉ khi rỗng: bản riêng do daemon xóa từ trước, qua git
  for (const p of parts(base, claude)) await drop(p);
  await fs.promises.rmdir(base).catch(() => {});
  sweep(); if (WIN) { await wait(2000); sweep(); } // thư mục tạm của daemon vừa thoát: không còn lần mở sau để dọn. Windows: Claude Code vừa bị dừng có thể còn giữ nó một lúc
  const left = WIN ? parts(base, claude).map(p => path.basename(p)) : []; if (!left.length) return;
  const at = n => `"!DP_GO!\\${n}"`, all = left.map(n => `rmdir /s /q ${at(n)} 2>nul & del /f /q ${at(n)} 2>nul`).join(' & '), done = left.map(n => `if not exist ${at(n)}`).join(' '); // tên chỉ từ `parts`, không có ký tự nào cmd hiểu khác; đường dẫn đi qua biến môi trường
  const c = spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'cmd.exe'), ['/d', '/v:on', '/c', `"set /p x=& for /l %i in (1,1,20) do @(${all} & ${done} (rmdir "!DP_GO!" 2>nul & exit) & ping -n 2 127.0.0.1 >nul)"`],
    { windowsVerbatimArguments: true, detached: true, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'], cwd: path.parse(base).root, env: { ...process.env, DP_GO: base } });
  await new Promise(r => c.once('spawn', r).once('error', r)); c.unref(); c.stdin.on('error', () => {}).unref();
}

/** Dung lượng (byte) của từng mục. Liên kết cứng chỉ tính một lần: `node` ở chỗ cài là cùng một file với bản đang dùng. */
export async function sizes({ base, home = os.homedir() }) {
  const size = async (ps, seen = new Set()) => { let n = 0; for (const p of ps) try { const s = await fs.promises.lstat(p, { bigint: true }); if (s.isDirectory()) n += await size((await fs.promises.readdir(p)).map(x => path.join(p, x)), seen); else if (!seen.has(s.ino)) { seen.add(s.ino); n += Number(s.size); } } catch {} return n; };
  return { app: await size(parts(base, false)), claude: await size([path.join(base, 'claude')]), desk: await size([path.join(home, '.deskpocket')]) };
}
