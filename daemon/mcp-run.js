// @ts-check
// Mở hộ một máy chủ MCP, đứng ở một thư mục cho trước: node mcp-run.js <thư mục, đã encodeURIComponent> <lệnh> [tham số…]
// Cần vì Claude Code mở mọi máy chủ ở `projectConfigRoot` (daemon/sessions.js) và SDK không có chỗ khai thư mục chạy. Đường ống stdin, stdout
// trao thẳng cho máy chủ. shortcut: `env` của máy chủ áp cả vào file này, nên NODE_OPTIONS có đường dẫn tương đối thì hỏng; gặp thật thì tách ra.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Windows: `npx`, `npm`… là file .cmd, mà `spawn` chỉ tìm .exe và chỉ mở được .cmd qua cmd.exe. Tìm trong PATH, không tìm trong thư mục dự án:
 * một repo có sẵn `npx.cmd` không được chạy thay. Không thấy thì để `spawn` báo lỗi. @param {string} command @param {NodeJS.ProcessEnv} env
 */
export function find(command, env) {
  const get = (/** @type {string} */ k) => env[Object.keys(env).find((x) => x.toUpperCase() === k && env[x] != null) ?? ''] ?? '';
  const exts = (get('PATHEXT') || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean), dirs = /[\\/]/.test(command) ? [''] : get('PATH').split(';').map((d) => d.replace(/^"|"$/g, '')).filter((d) => path.isAbsolute(d));
  for (const d of dirs) for (const x of path.extname(command) ? ['', ...exts] : exts) {
    const f = path.resolve(d, command + x);
    try { if (fs.statSync(f).isFile()) return f; } catch {}
  }
  return command;
}

/** Một dòng cho `cmd /d /s /c "…"` mà máy chủ nhận lại đúng từng chữ. File trong node_modules/.bin đọc tham số thêm một lần nữa nên phải thoát hai lần. @param {string} file @param {string[]} args */
export function cmdLine(file, args) {
  const meta = (/** @type {string} */ s) => s.replace(/[()\][%!^"`<>&|;, *?]/g, '^$&'), twice = /node_modules[\\/]\.bin[\\/][^\\/]+\.cmd$/i.test(file);
  const quote = (/** @type {string} */ a) => { const q = meta(`"${a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`); return twice ? meta(q) : q; };
  return `"${[meta(file), ...args.map(quote)].join(' ')}"`;
}

if (process.argv[1]?.endsWith('mcp-run.js')) { // `import.meta.main` chỉ có từ Node 24.2
  const [dir, command, ...args] = process.argv.slice(2), win = process.platform === 'win32';
  process.chdir(decodeURIComponent(dir));
  const file = win ? find(command, process.env) : command, batch = win && /\.(cmd|bat)$/i.test(file);
  const child = batch ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', cmdLine(file, args)], { stdio: 'inherit', windowsHide: true, windowsVerbatimArguments: true })
    : spawn(file, args, { stdio: 'inherit', windowsHide: true });
  for (const s of /** @type {const} */ (['SIGTERM', 'SIGINT', 'SIGHUP'])) process.on(s, () => child.kill(s));
  child.on('error', (e) => { console.error(e.message); process.exit(1); });
  child.on('exit', (code) => process.exit(code ?? 1));
}
