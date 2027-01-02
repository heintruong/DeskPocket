// @ts-check
// Lớp sandbox của Claude Code trên Linux cần hai gói cài bằng `sudo`, và Ubuntu còn chặn nó bằng AppArmor (docs/CAI-DAT.md, "Thêm cho Linux"). Thiếu thì mọi thứ vẫn mở được mà lệnh chạy không được che, hay hỏng khó hiểu: phải nói ra.
// Chỉ để nhắc: có sandbox hay không là việc của Claude Code, không lớp bảo vệ nào dựa vào kết quả ở đây.
import { spawnSync } from 'node:child_process';

/** `LC_ALL`: lỗi của hệ điều hành in theo ngôn ngữ của máy, mà ở dưới phải đọc được nó. @param {string[]} cmd */
const call = ([file, ...args]) => { const r = spawnSync(file, args, { encoding: 'utf8', timeout: 3000, env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'] }); return { missing: /** @type {any} */ (r.error)?.code === 'ENOENT', ok: r.status === 0, err: r.stderr ?? '' }; };
/** 'missing': thiếu `bwrap` hay `socat` · 'blocked': có mà hệ điều hành chặn · null: ổn, hoặc không phải Linux. @param {NodeJS.Platform} [platform] @param {(cmd: string[]) => {missing: boolean, ok: boolean, err: string}} [run] */
export function checkSandbox(platform = process.platform, run = call) {
  if (platform !== 'linux') return null;
  if (run(['bwrap', '--version']).missing || run(['socat', '-V']).missing) return 'missing';
  // Như Claude Code: một user namespace nữa bên trong bwrap. Luật bwrap-userns-restrict của Ubuntu cho lớp ngoài mà chặn lớp trong (V28). Không có `unshare` hay hỏng vì lý do khác thì không kết luận
  const r = run(['bwrap', '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--unshare-user', '--unshare-pid', '--', 'unshare', '--user', '--map-root-user', 'true']);
  return !r.ok && /permission denied|operation not permitted|no permissions to create/i.test(r.err) ? 'blocked' : null;
}
