// @ts-check
// Lấy file ra khỏi một file zip. Gói cập nhật thì chỉ lấy vài tên biết trước, không đi theo tên ghi trong zip để quyết định ghi vào đâu. Bung cả zip thì tên nào ra ngoài thư mục đích là dừng, chưa ghi gì.
// Không dùng `tar`: bản của Linux không mở được zip. ponytail: đọc cả zip vào bộ nhớ, không hiểu zip64; gói phát hành khoảng 60 MB, năm file.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MAX = 300 * 1024 * 1024; // byte của một file sau khi bung

/** @param {Buffer} zip @param {string[]|null} names tên đầy đủ trong zip, null: mọi file @returns {Map<string, Buffer>} thiếu một file thì ném */
export function unzip(zip, names, max = MAX) {
  const end = zip.lastIndexOf('PK\x05\x06', undefined, 'latin1'), out = new Map(), bad = (/** @type {string} */ why) => Object.assign(new Error(`file zip hỏng: ${why}`), { code: 'get-unpack' });
  if (end < 0 || end + 22 > zip.length) throw bad('không có mục lục');
  let at = zip.readUInt32LE(end + 16);
  for (let n = zip.readUInt16LE(end + 10); n > 0; n--) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== 0x02014b50) throw bad('mục lục sai');
    const how = zip.readUInt16LE(at + 10), crc = zip.readUInt32LE(at + 16), size = zip.readUInt32LE(at + 20), full = zip.readUInt32LE(at + 24), len = zip.readUInt16LE(at + 28), head = zip.readUInt32LE(at + 42), name = zip.toString('utf8', at + 46, at + 46 + len);
    if (names ? names.includes(name) : !name.endsWith('/')) {
      if (head + 30 > zip.length || zip.readUInt32LE(head) !== 0x04034b50) throw bad(name);
      const from = head + 30 + zip.readUInt16LE(head + 26) + zip.readUInt16LE(head + 28), raw = zip.subarray(from, from + size);
      if (full > max || (how !== 0 && how !== 8)) throw bad(name);
      let data = raw; if (how) try { data = zlib.inflateRawSync(raw, { maxOutputLength: full || 1 }); } catch { throw bad(name); } // không bung quá số byte mà mục lục khai
      if (data.length !== full || zlib.crc32(data) !== crc) throw bad(name);
      out.set(name, data);
    }
    at += 46 + len + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  for (const n of names ?? []) if (!out.has(n)) throw bad(`thiếu ${n}`);
  return out;
}
/** Bung cả `zip` vào `dir`, bỏ thư mục ngoài cùng (`DeskPocket/`). Mọi file `.command`, `.sh` có quyền chạy. @param {Buffer} zip @param {string} dir */
export function unzipAll(zip, dir) {
  const all = [...unzip(zip, null)].map(([name, data]) => { const to = path.resolve(dir, name.slice(name.indexOf('/') + 1)); return { name, data, to }; });
  for (const { name, to } of all) if (!name.includes('/') || !to.startsWith(path.resolve(dir) + path.sep)) throw Object.assign(new Error(`file zip hỏng: ${name}`), { code: 'get-unpack' });
  for (const { to, data } of all) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data, { mode: /\.(command|sh)$/.test(to) ? 0o755 : 0o644 }); }
}
// scripts/update.mjs chạy file này bằng tiến trình riêng: bản zip nhẹ vừa cập nhật xong thì mở daemon ngay trong tiến trình đó, mà module đã nạp thì không nạp lại được
if (import.meta.main) unzipAll(fs.readFileSync(process.argv[2]), process.argv[3]);
