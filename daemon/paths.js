// @ts-check
// Đường dẫn trong thư mục làm việc: nằm trong hay ngoài, có những file nào.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const HOME = os.homedir();

/** realpath của phần còn tồn tại gần nhất, nối lại phần chưa tồn tại. @param {string} abs */
export const real = (abs) => {
  try { return fs.realpathSync(abs); } catch {
    const up = path.dirname(abs);
    return up === abs ? abs : path.join(real(up), path.basename(abs));
  }
};

/** So trên đường dẫn thật nên symlink trong `cwd` trỏ ra ngoài không lọt. @param {string} p @param {string} cwd */
export const inside = (p, cwd) => {
  const abs = real(path.resolve(cwd, p.startsWith('~') ? path.join(HOME, p.slice(1)) : p));
  const root = real(cwd);
  return abs === root || abs.startsWith(root.endsWith(path.sep) ? root : root + path.sep); // root là `/` thì đã có sẵn dấu `/`
};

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
