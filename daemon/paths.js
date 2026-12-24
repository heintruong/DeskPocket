// @ts-check
// Đường dẫn trong thư mục làm việc: nằm trong hay ngoài, có những file nào.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const HOME = os.homedir();

const ID = /^claude(-[a-z0-9]+)*$/;
/** Tên instance Claude Code, cũng là id tab. Nó thành đường dẫn (~/.<id>, ~/.deskpocket/desk-<id>.json) nên chỉ nhận đúng dạng này, kể cả khi đọc từ file. */
export const goodId = (/** @type {any} */ v) => typeof v === 'string' && v.length <= 40 && ID.test(v);

/** realpath của phần còn tồn tại gần nhất, nối lại phần chưa tồn tại. Đi từ gốc xuống: số lần hỏi đĩa theo phần có thật, không theo độ dài chuỗi. @param {string} abs */
export const real = (abs) => {
  try { return fs.realpathSync(abs); } catch {}
  let at = path.parse(abs).root, i = 0;
  const parts = abs.slice(at.length).split(path.sep).filter(Boolean);
  try { for (; i < parts.length; i++) at = fs.realpathSync(path.join(at, parts[i])); } catch {}
  return path.join(at, ...parts.slice(i));
};

/** Chỗ mà `p` trỏ tới: `~` là thư mục nhà, tương đối thì tính từ `cwd`. @param {string} p @param {string} cwd */
export const target = (p, cwd) => path.resolve(cwd, p.startsWith('~') ? path.join(HOME, p.slice(1)) : p);

/** So trên đường dẫn thật nên symlink trong `cwd` trỏ ra ngoài không lọt. @param {string} p @param {string} cwd */
export const inside = (p, cwd) => {
  const abs = real(target(p, cwd));
  const root = real(cwd);
  return abs === root || abs.startsWith(root.endsWith(path.sep) ? root : root + path.sep); // root là `/` thì đã có sẵn dấu `/`
};

/**
 * `p` có nằm trong thư mục `root` không, so bằng định danh thư mục (dev, inode) chứ không bằng chữ: bắt cả chữ hoa chữ thường trên APFS và
 * `/System/Volumes/Data/…`, là những cách viết khác của cùng một chỗ mà `inside` coi là ở ngoài. Dùng cho lệnh cấm: `inside` sai thì mở, không khóa.
 * @param {string} p tuyệt đối @param {string} root
 */
export function under(p, root) {
  const id = (/** @type {string} */ f) => { try { const s = fs.statSync(f, { bigint: true }); return `${s.dev}:${s.ino}`; } catch { return null; } };
  const want = id(root);
  if (!want) return false;
  for (let d = real(p); ; d = path.dirname(d)) {
    if (id(d) === want) return true;
    if (path.dirname(d) === d) return false;
  }
}

/** ponytail: tối đa 2000 file, bỏ thư mục ẩn và node_modules; đủ cho menu `@`. @param {string} root */
export async function listFiles(root, max = 2000) {
  /** @type {string[]} */ const out = [];
  const dirs = [''];
  while (dirs.length && out.length < max) {
    const rel = /** @type {string} */ (dirs.shift());
    let ents;
    try { ents = await fsp.readdir(path.join(root, rel), { withFileTypes: true }); } catch { continue; }
    ents.sort((a, b) => a.name.localeCompare(b.name));
    for (const d of ents) {
      if (d.name.startsWith('.') || d.name === 'node_modules') continue;
      const p = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) dirs.push(p); else if (d.isFile()) out.push(p);
    }
  }
  return out.slice(0, max);
}

/** Tên các thư mục con (kể cả ẩn và symlink tới thư mục), cho hộp chọn thư mục. @param {string} dir */
export async function listDirs(dir) {
  /** @type {string[]} */ const out = [];
  for (const d of await fsp.readdir(dir, { withFileTypes: true }))
    if (d.isDirectory() || (d.isSymbolicLink() && await fsp.stat(path.join(dir, d.name)).then((s) => s.isDirectory(), () => false))) out.push(d.name);
  return out.sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
}
