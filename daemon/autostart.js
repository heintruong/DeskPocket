// @ts-check
// Tự chạy khi đăng nhập máy (docs/plans/2027-01-01-zip-kem-node-pwa.md phần H). Chỉ có ở bản cài: mục đó trỏ vào file khởi động cố định ở chỗ cài, nên cập nhật không phải ghi lại.
// Trạng thái đọc từ máy mỗi lần hỏi, không nhớ riêng: người dùng có thể tự tắt nó trong Task Manager.
import { execFile } from 'node:child_process';
import path from 'node:path';

const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', OFF = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', NAME = 'DeskPocket';
const MAX = 260; // ký tự: giới hạn của một lệnh trong khóa `Run`, theo tài liệu của Microsoft

/** Một tham số theo cách Windows tách dòng lệnh (CommandLineToArgvW). @param {string} s */
const quote = (s) => `"${s.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
/** Lệnh cho khóa `Run`. `conhost --headless`: chương trình dòng lệnh chạy mà không hiện cửa sổ. Khóa kiểu REG_SZ nên `%` giữ nguyên. @param {string} base @param {string} [sys] */
export const windowsCommand = (base, sys = process.env.SystemRoot ?? 'C:\\Windows') => [quote(path.win32.join(sys, 'System32', 'conhost.exe')), '--headless', quote(path.win32.join(base, 'node.exe')), quote(path.win32.join(base, 'launch.mjs')), '--no-open'].join(' ');

/** @param {{base: string|null, run?: (args: string[]) => Promise<{code: number, out: string}>, platform?: NodeJS.Platform}} o `run`: chạy reg.exe (test thay) */
export function createAutostart({ base, platform = process.platform, run = reg }) {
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
      if (!base || platform !== 'win32') return no('start-none');
      if (on === true) {
        const cmd = windowsCommand(base);
        if (cmd.length > MAX) return no('start-long');
        if ((await run(['add', RUN, '/v', NAME, '/t', 'REG_SZ', '/d', cmd, '/f'])).code !== 0) return no('start-fail');
        await run(['delete', OFF, '/v', NAME, '/f']); // từng bị tắt trong Task Manager: bạn vừa bật lại ở đây. Không có mục đó thì lệnh báo lỗi, và không sao
      } else if (on === false && (await run(['query', RUN, '/v', NAME])).code === 0 && (await run(['delete', RUN, '/v', NAME, '/f'])).code !== 0) return no('start-fail');
      return { ok: true, on: await state() };
    },
  };
}
/** @param {string[]} args @returns {Promise<{code: number, out: string}>} */
const reg = (args) => new Promise((ok) => {
  execFile(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe'), args, { windowsHide: true, timeout: 10_000 }, (e, out) => ok({ code: e ? typeof e.code === 'number' ? e.code : 1 : 0, out }));
});
