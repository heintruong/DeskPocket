// @ts-check
// Nút "Gỡ DeskPocket" (docs/plans/2027-01-02-go-app.md). Daemon chỉ làm phần cần làm khi còn chạy, rồi tắt với một mã thoát; trông coi xóa phần còn lại (scripts/remove.mjs).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { codeOf, sizes } from '../scripts/remove.mjs';

const ID = /<key>CFBundleIdentifier<\/key>\s*<string>app\.deskpocket<\/string>/;
/** `DeskPocket.app` ở hai chỗ người ta hay để. App không biết mình được mở từ đâu: macOS có thể chạy nó từ một chỗ tạm. Tên trùng mà mã định danh khác thì không phải của mình. @param {string[]} dirs */
const apps = (dirs) => dirs.map((d) => path.join(d, 'DeskPocket.app')).filter((p) => { try { return fs.lstatSync(p).isDirectory() && ID.test(fs.readFileSync(path.join(p, 'Contents', 'Info.plist'), 'utf8')); } catch { return false; } });

/** @param {{base: string|null, autostart: (m: {on: boolean}) => Promise<any>, leave: (o: {code: number, removed: {left: string[]}}) => void, home?: string, places?: string[]}} o `base`: chỗ cài, null khi không phải bản cài · `leave`: tắt daemon · `places`: nơi tìm `DeskPocket.app` */
export function createRemove({ base, autostart, leave, home = os.homedir(), places = process.platform === 'darwin' ? ['/Applications', path.join(home, 'Applications')] : [] }) {
  const none = { ok: false, message: 'remove-none', code: 'remove-none' };
  let going = false;
  return {
    handle: {
      'remove-info': async () => base ? { ok: true, list: [await sizes({ base, home })] } : none,
      /** `last`: việc sau khi đã trả lời trang. @param {any} m */
      async remove({ claude, desk }) {
        if (!base || going) return none;
        going = true;
        const r = await autostart({ on: false }); // trước hết: còn mục đó mà app đã mất thì mỗi lần đăng nhập máy lại mở một file không có
        if (!r.ok && r.code !== 'start-none') { going = false; return r; }
        /** @type {string[]} */ const left = [];
        for (const p of apps(places)) await fs.promises.rm(p, { recursive: true, force: true }).catch(() => { left.push(p); });
        return { ok: true, last: () => leave({ code: codeOf({ claude, desk }), removed: { left } }) };
      },
    },
  };
}
