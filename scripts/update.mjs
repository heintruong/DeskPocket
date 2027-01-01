// Tự cập nhật cho bản tải zip: scripts/start.mjs gọi mỗi lần mở. Hỏi GitHub bản phát hành mới nhất, người dùng đồng ý mới tải và thay.
// Lỗi ở bước nào cũng quay về bản đang có. Chỉ dành cho bản zip: bản cài desktop dùng bộ cập nhật của nó và bỏ file này (docs/ARCHITECTURE.md mục 11).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const RELEASES = 'https://github.com/heintruong/DeskPocket/releases';
export const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar'; // tar của Git Bash không mở được zip

async function askUser(now, next, notes) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return !/^\s*[kn]/i.test(await rl.question(`Có bản DeskPocket ${next} (đang dùng ${now}). Có gì mới: ${notes}\nCập nhật bây giờ? Enter = có, k = để sau: `)); }
  catch { process.exit(0); } // Ctrl+C ở câu hỏi là muốn tắt
  finally { rl.close(); }
}

/** Trả về số bản vừa cập nhật, hoặc undefined nếu vẫn dùng bản đang có. */
export async function update({ root = fileURLToPath(new URL('..', import.meta.url)), releases = RELEASES, ask = askUser, rename = fs.renameSync } = {}) {
  if (fs.existsSync(path.join(root, '.git'))) return; // bản clone thì dùng git pull
  const versionOf = dir => JSON.parse(fs.readFileSync(path.join(dir, 'daemon', 'package.json'), 'utf8')).version;
  const home = path.join(root, '.update'), fresh = path.join(home, 'new'), old = path.join(home, 'old'), zip = path.join(home, 'new.zip'), done = [];
  const move = async (a, b) => { for (let i = 0; ; i++) try { rename(a, b); return done.push([a, b]); } catch (e) { if (i === 4) throw e; await wait(200); } }; // Windows: phần mềm diệt virus có thể giữ file vài giây
  let next;
  try {
    const now = versionOf(root), to = (await fetch(`${releases}/latest`, { redirect: 'manual', signal: AbortSignal.timeout(3000) })).headers.get('location'); // xem chuyển hướng thay vì gọi API: API giới hạn 60 lần mỗi giờ cho cả văn phòng
    next = to?.match(/\/tag\/v(\d+\.\d+\.\d+)$/)?.[1];
    if (!next || next.localeCompare(now, 'en', { numeric: true }) <= 0 || !await ask(now, next, `${releases}/tag/v${next}`)) return;

    console.log('… Đang tải bản mới');
    const res = await fetch(`${releases}/download/v${next}/DeskPocket.zip`, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`tải về bị lỗi ${res.status}`);
    fs.rmSync(home, { recursive: true, force: true }); fs.mkdirSync(fresh, { recursive: true }); fs.mkdirSync(old);
    fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
    const tar = process.platform === 'linux' ? spawnSync(process.execPath, [fileURLToPath(new URL('../daemon/unzip.js', import.meta.url)), 'new.zip', 'new'], { cwd: home, encoding: 'utf8' }) // tar của Linux không mở được zip
      : spawnSync(TAR, ['-xf', 'new.zip', '-C', 'new', '--strip-components', '1'], { cwd: home, encoding: 'utf8' }); // tên ngắn: tar của Windows hỏng với đường dẫn có dấu
    if (tar.status !== 0) throw new Error(`không giải nén được: ${tar.error?.message ?? tar.stderr}`);
    if (versionOf(fresh) !== next) throw new Error(`file tải về ghi bản ${versionOf(fresh)}, không phải ${next}`);

    // shortcut: mất điện đúng lúc đổi tên (vài mili giây) thì thư mục dở dang, phải tải zip lại; bản desktop dùng bộ cài nên không gặp
    for (const name of fs.readdirSync(fresh)) {
      if (fs.existsSync(path.join(root, name))) await move(path.join(root, name), path.join(old, name));
      await move(path.join(fresh, name), path.join(root, name));
    }
    const libs = path.join(old, 'daemon', 'node_modules');
    if (fs.existsSync(libs)) await move(libs, path.join(root, 'daemon', 'node_modules')); // giữ thư viện: setup.mjs chỉ cài lại khi khác bản
    console.log(`✓ Đã lên bản ${next}. Bản cũ còn ở ${old}`);
    return next;
  } catch (e) {
    for (const [a, b] of done.splice(0).reverse()) await move(b, a);
    console.error(next ? `✕ Chưa cập nhật được (${e.message}). Chạy tiếp bản đang có, lần mở sau sẽ hỏi lại.` : 'Chưa xem được có bản mới hay không (lỗi mạng?). Chạy bản đang có.');
  }
}
