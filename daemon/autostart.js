// @ts-check
// Tự chạy khi đăng nhập máy (docs/plans/2027-01-01-zip-kem-node-pwa.md phần H). Chỉ có ở bản cài: mục đó trỏ vào file khởi động cố định ở chỗ cài, nên cập nhật không phải ghi lại.
// Trạng thái đọc từ máy mỗi lần hỏi, không nhớ riêng: người dùng có thể tự tắt nó trong Task Manager, System Settings, hay cài đặt của desktop Linux.
// Windows: khóa Run. macOS: ~/Library/LaunchAgents. Linux: ~/.config/autostart.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', OFF = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', NAME = 'DeskPocket';
const MAX = 260; // ký tự: giới hạn của một lệnh trong khóa `Run`, theo tài liệu của Microsoft

/** Một tham số theo cách Windows tách dòng lệnh (CommandLineToArgvW). @param {string} s */
const quote = (s) => `"${s.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
/** Lệnh cho khóa `Run`. `conhost --headless`: chương trình dòng lệnh chạy mà không hiện cửa sổ. Khóa kiểu REG_SZ nên `%` giữ nguyên. @param {string} base @param {string} [sys] */
export const windowsCommand = (base, sys = process.env.SystemRoot ?? 'C:\\Windows') => [quote(path.win32.join(sys, 'System32', 'conhost.exe')), '--headless', quote(path.win32.join(base, 'node.exe')), quote(path.win32.join(base, 'launch.mjs')), '--no-open'].join(' ');

const LABEL = 'app.deskpocket';
/** Mục cho launchd. `AbandonProcessGroup`: launch.mjs xong việc thì thoát, launchd không được dọn luôn daemon chạy nền. @param {string} base */
export const launchAgent = (base) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array>${[path.posix.join(base, 'node'), path.posix.join(base, 'launch.mjs'), '--no-open'].map((s) => `<string>${s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</string>`).join('')}</array>
  <key>RunAtLoad</key><true/>
  <key>AbandonProcessGroup</key><true/>
</dict></plist>
`;
/** Một tham số của `Exec`: trong ngoặc kép thì thêm `\\` trước `"`, `` ` ``, `$`, `\\`; cả giá trị lại là một chuỗi có `\\` của riêng nó; `%` viết đôi (Desktop Entry Specification). @param {string} s */
const execArg = (s) => `"${s.replace(/["`$\\]/g, '\\$&').replace(/\\/g, '\\\\').replace(/%/g, '%%')}"`;
/** Mục cho desktop Linux. Qua `env`: gio và systemd tìm chương trình trước khi đổi `%%` thành `%`, nên đường dẫn có `%` phải là tham số (đã đo 2/1/2027). @param {string} base */
export const desktopEntry = (base) => `[Desktop Entry]\nType=Application\nName=DeskPocket\nComment=Chạy nền, không mở cửa sổ\nExec=/usr/bin/env ${[path.posix.join(base, 'node'), path.posix.join(base, 'launch.mjs')].map(execArg).join(' ')} --no-open\nTerminal=false\n`;

/** @param {{base: string|null, run?: (args: string[]) => Promise<{code: number, out: string}>, ctl?: (args: string[]) => Promise<{code: number, out: string}>, platform?: NodeJS.Platform, home?: string, config?: string}} o `run`: chạy reg.exe · `ctl`: chạy launchctl · `config`: XDG_CONFIG_HOME (test thay) */
export function createAutostart({ base, platform = process.platform, run = reg, ctl = launchctl, home = os.homedir(), config = process.env.XDG_CONFIG_HOME }) {
  if (platform !== 'win32') return fileEntry(base, platform === 'darwin' ? path.join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`) : path.join(config && path.isAbsolute(config) ? config : path.join(home, '.config'), 'autostart', 'deskpocket.desktop'),
    platform === 'darwin' ? launchAgent : desktopEntry, platform === 'darwin' ? mac(ctl) : LINUX);
  const no = (/** @type {string} */ code) => ({ ok: false, message: code, code });
  /** @returns {Promise<boolean>} */
  async function state() {
    if ((await run(['query', RUN, '/v', NAME])).code !== 0) return false;
    const r = await run(['query', OFF, '/v', NAME]); // Task Manager ghi ở đây: byte đầu lẻ là đã tắt
    return r.code !== 0 || !/REG_BINARY\s+[0-9A-F][13579BDF]/i.test(r.out);
  }
  return {
    /** `on`: true bật, false tắt, null chỉ hỏi → `on` đúng như máy đang có. @param {any} m */
    async autostart({ on }) {
      if (!base) return no('start-none');
      if (on === true) {
        const cmd = windowsCommand(base);
        if (cmd.length > MAX) return no('start-long');
        if ((await run(['add', RUN, '/v', NAME, '/t', 'REG_SZ', '/d', cmd, '/f'])).code !== 0) return no('start-fail');
        await run(['delete', OFF, '/v', NAME, '/f']); // từng bị tắt trong Task Manager: bạn vừa bật lại ở đây. Không có mục đó thì lệnh báo lỗi, và không sao
      } else if (on === false && (await run(['query', RUN, '/v', NAME])).code === 0 && (await run(['delete', RUN, '/v', NAME, '/f'])).code !== 0) return no('start-fail');
      else if (on === false) await run(['delete', OFF, '/v', NAME, '/f']); // dấu của Task Manager: không để lại gì trong registry
      return { ok: true, on: await state() };
    },
  };
}
/** Người dùng có tự tắt mục đó ở chỗ khác không, và bỏ lần tắt đó. @typedef {{off: (text: string) => Promise<boolean>, allow: () => Promise<any>}} Elsewhere */
/** @type {Elsewhere} GNOME, KDE ghi thêm một dòng vào chính file đó; ghi lại file là bỏ. */
const LINUX = { off: async (text) => /^(Hidden\s*=\s*true|X-GNOME-Autostart-enabled\s*=\s*false)\s*$/mi.test(text), allow: async () => {} };
/** macOS giữ danh sách mục bị tắt riêng. @param {(args: string[]) => Promise<{code: number, out: string}>} ctl @returns {Elsewhere} */
const mac = (ctl) => { const who = `gui/${process.getuid?.() ?? 0}`; return { off: async () => new RegExp(`"${LABEL.replace('.', '\\.')}" => (disabled|true)`).test((await ctl(['print-disabled', who])).out), allow: () => ctl(['enable', `${who}/${LABEL}`]) }; };
/** Tự chạy bằng một file ở chỗ của hệ điều hành (macOS, Linux). @param {string|null} base @param {string} file @param {(base: string) => string} text @param {Elsewhere} elsewhere */
function fileEntry(base, file, text, elsewhere) {
  const mine = (/** @type {string} */ now) => now.includes(/** @type {string} */ (text(/** @type {string} */ (base)).split('\n').find((l) => l.includes('launch.mjs')))); // mục của một chỗ cài khác thì không phải DeskPocket này tự chạy
  const no = (/** @type {string} */ code) => ({ ok: false, message: code, code }), read = () => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
  return {
    /** @param {any} m */
    async autostart({ on }) {
      if (!base || /[\x00-\x1f=]/.test(base)) return no('start-none'); // ký tự điều khiển: không mục nào ghi được đúng. Dấu `=`: `env` tưởng là gán biến
      try {
        if (on === true) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text(base)); await elsewhere.allow(); }
        else if (on === false) fs.rmSync(file, { force: true });
      } catch (e) { console.error('Chưa ghi được mục tự chạy:', /** @type {any} */ (e).code); return no('start-fail'); }
      const now = read(); return { ok: true, on: now !== null && mine(now) && !await elsewhere.off(now) };
    },
  };
}
const launchctl = (/** @type {string[]} */ args) => call('/bin/launchctl', args);
const reg = (/** @type {string[]} */ args) => call(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe'), args);
/** @param {string} file @param {string[]} args @returns {Promise<{code: number, out: string}>} */
const call = (file, args) => new Promise((ok) => {
  execFile(file, args, { windowsHide: true, timeout: 10_000 }, (e, out) => ok({ code: e ? typeof e.code === 'number' ? e.code : 1 : 0, out }));
});
