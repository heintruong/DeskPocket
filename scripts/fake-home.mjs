// Thư mục nhà giả cho các bài test của daemon. Mỗi bài import file này ĐẦU TIÊN: daemon/paths.js đọc thư mục nhà ngay lúc được nạp.
// Đặt cả HOME lẫn USERPROFILE, vì os.homedir() trên Windows chỉ đọc USERPROFILE. Vậy không bài nào đụng tới ~/.claude* hay ~/.deskpocket thật.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const WIN = process.platform === 'win32';
const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-home-')));
process.env.HOME = process.env.USERPROFILE = home;
assert.equal(os.homedir(), home, 'phải là thư mục nhà giả');
process.on('exit', () => fs.rmSync(home, { recursive: true, force: true }));

/** Env tối thiểu cho một tiến trình con với thư mục nhà và thư mục tạm riêng. */
export const envOf = (home, tmp) => ({ PATH: process.env.PATH, HOME: home, USERPROFILE: home, TMPDIR: tmp, TEMP: tmp, TMP: tmp,
  ...(WIN ? { SystemRoot: process.env.SystemRoot, APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local') } : {}) });

/** Quyền của file, và quyền mong đợi. Windows không có quyền kiểu Unix: cả hai là null, phần còn lại của phép so vẫn chạy. */
export const modeOf = f => WIN ? null : fs.lstatSync(f).mode & 0o777;
export const mode = v => WIN ? null : v;

/** Làm hỏng việc ghi vào `dir` (`writeFile`) hay đọc file (`readFile`) bằng EACCES; trả hàm mở lại. Unix: quyền thật. Windows: giả lời gọi, vì chmod không chặn được. */
export function lockOut(t, p, call) {
  if (WIN) { const m = t.mock.method(fsp, call, async () => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); }); return () => m.mock.restore(); }
  const was = fs.statSync(p).mode & 0o777;
  fs.chmodSync(p, call === 'writeFile' ? 0o500 : 0);
  return () => fs.chmodSync(p, was);
}
