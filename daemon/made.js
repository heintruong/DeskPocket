// @ts-check
// File mà card tạo hoặc sửa, để xem ngay trong app (`GET /made/…` của daemon/server.js) hoặc chỉ ra trong thư mục (tin `reveal`).
// Loại xét theo chữ ký trong nội dung, không theo tên. Bảng đầu vào → đầu ra: docs/plans/2026-12-28-xem-moi-file.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileKind } from '../src/wire.js';
import { MAX_PIXELS, pixels } from './shots.js';
import { WIN, real, inside } from './paths.js';

/** @typedef {{kind: 'image'|'pdf'|'video'|'audio'|'other', mime: string}} Kind */
const HEAD = 256 * 1024; // byte đọc ở đầu file. ponytail: ảnh JPEG có phần mô tả dài hơn chừng này thì không thấy kích thước, thành `other`
const OTHER = /** @type {Kind} */ ({ kind: 'other', mime: 'application/octet-stream' });
const BRANDS = /** @type {Record<string, Kind>} */ ({ avif: { kind: 'image', mime: 'image/avif' }, avis: { kind: 'image', mime: 'image/avif' }, 'M4A ': { kind: 'audio', mime: 'audio/mp4' }, 'qt  ': { kind: 'video', mime: 'video/quicktime' } });

/** Loại theo khoảng 32 byte đầu. Tên chỉ dùng cho SVG, vì nó là chữ. @param {Buffer} b @param {string} name @returns {Kind} */
export function signature(b, name) {
  if (b.length < 12) return OTHER;
  const k = fileKind(b), at = (/** @type {number} */ i, /** @type {number} */ j) => b.toString('latin1', i, j);
  if (k?.kind === 'image' || k?.kind === 'pdf') return /** @type {Kind} */ (k);
  if (at(4, 8) === 'ftyp') return BRANDS[at(8, 12)] ?? { kind: 'video', mime: 'video/mp4' };
  if (b.readUInt32BE(0) === 0x1a45dfa3) return { kind: 'video', mime: 'video/webm' };
  // FF FE là đầu của chữ UTF-16 (PowerShell ghi `> a.txt` ra như vậy), FF FF là byte đệm: không phải MP3
  if (at(0, 3) === 'ID3' || (b[0] === 0xff && b[1] >= 0xe0 && b[1] < 0xfe)) return { kind: 'audio', mime: 'audio/mpeg' };
  if (at(0, 4) === 'RIFF' && at(8, 12) === 'WAVE') return { kind: 'audio', mime: 'audio/wav' };
  if (at(0, 4) === 'OggS') return { kind: 'audio', mime: 'audio/ogg' };
  if (at(0, 4) === 'fLaC') return { kind: 'audio', mime: 'audio/flac' };
  if (/\.svg$/i.test(name) && /^\ufeff?\s*<(svg|\?xml)/.test(b.toString('utf8', 0, 256))) return { kind: 'image', mime: 'image/svg+xml' };
  return OTHER;
}

/** Như `signature`, và ảnh quá nhiều điểm ảnh hay không đọc được kích thước thì là `other` (SVG không có điểm ảnh). @param {Buffer} head @param {string} name @returns {Kind} */
export function madeKind(head, name) {
  const k = signature(head, name), n = k.kind === 'image' && k.mime !== 'image/svg+xml' ? pixels(head, k.mime) : 1;
  return n && n <= MAX_PIXELS ? k : OTHER;
}

/** Mở để đọc một file thường: không đi theo symlink, không treo ở ống dẫn. Người gọi đóng `fd`. @param {string} abs @returns {{fd: number, st: fs.Stats}|null} */
export function openFile(abs) {
  let fd;
  if (WIN) try { if (fs.lstatSync(abs).isSymbolicLink()) return null; } catch { return null; } // Windows không có O_NOFOLLOW
  try { fd = fs.openSync(abs, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK); } catch { return null; }
  try { const st = fs.fstatSync(fd); if (st.isFile()) return { fd, st }; } catch {}
  fs.closeSync(fd);
  return null;
}

/** Mở file và nhận loại. Người gọi đóng `fd`. @param {string} abs @returns {({fd: number, size: number, at: number} & Kind)|null} `at`: lúc sửa, ms */
export function openMade(abs) {
  const f = openFile(abs);
  if (!f) return null;
  try {
    const head = Buffer.alloc(Math.min(HEAD, f.st.size)), n = fs.readSync(f.fd, head, 0, head.length, 0);
    return { fd: f.fd, size: f.st.size, at: Math.round(f.st.mtimeMs), ...madeKind(head.subarray(0, n), path.basename(abs)) };
  } catch { fs.closeSync(f.fd); return null; }
}

/** Đường dẫn trong danh sách của card là khóa có dấu `/`; trang chạy trên Windows có thể gửi `\`. @param {string} p */
export const keyOf = (p) => WIN ? p.replaceAll('\\', '/') : p;
/** Đường dẫn tuyệt đối của `p`, null khi nó ra ngoài `cwd` hoặc đi qua một symlink (kể cả symlink trỏ vào trong). @param {string} cwd đường dẫn thật @param {string} p */
export function placeOf(cwd, p) {
  const abs = path.resolve(cwd, p);
  if (p.split('/').includes('..') || !inside(abs, cwd)) return null; // `inside` trước: trên Windows nó loại ổ mạng, tên thiết bị mà không hỏi đĩa
  try { return real(abs) === abs ? abs : null; } catch { return null; }
}

/** Phần file mà header `Range` xin: null là cả file (không có, hoặc không hiểu), `none` là ngoài file (416). @param {string|undefined} header @param {number} size @returns {{start: number, end: number}|'none'|null} */
export function byteRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!m || !(m[1] || m[2])) return null;
  if (!m[1]) return Number(m[2]) ? { start: Math.max(0, size - Number(m[2])), end: size - 1 } : 'none';
  const start = Number(m[1]), end = m[2] ? Number(m[2]) : Infinity;
  return end < start ? null : start >= size ? 'none' : { start, end: Math.min(end, size - 1) };
}

/**
 * Lệnh chỉ ra file `abs` trong trình quản lý file, không mở nó. Windows: `explorer` tự cắt dòng lệnh theo dấu phẩy và dấu cách, nên phải tự đặt nháy quanh
 * đúng phần đường dẫn (tên file ở đó không chứa được dấu nháy); đường dẫn đầy đủ để không chạy nhầm một `explorer.exe` nằm ở thư mục hiện tại.
 * @param {string} abs @param {string} [os] @returns {[string, string[], object]}
 */
export const revealCommand = (abs, os = process.platform) => os === 'win32' ? [path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), [`/select,"${abs}"`], { stdio: 'ignore', windowsVerbatimArguments: true }]
  : os === 'darwin' ? ['open', ['-R', abs], { stdio: 'ignore' }] : ['xdg-open', [path.dirname(abs)], { stdio: 'ignore' }];
/** Lệnh mở thư mục `abs` trong trình quản lý file. @param {string} abs @param {string} [os] @returns {[string, string[], object]} */
export const folderCommand = (abs, os = process.platform) => os === 'win32' ? [path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), [`"${abs}"`], { stdio: 'ignore', windowsVerbatimArguments: true }] : [os === 'darwin' ? 'open' : 'xdg-open', [abs], { stdio: 'ignore' }];
/** Chạy `command` → đã mở được chưa. Chỉ biết là đã chạy: `explorer` thoát với mã 1 cả khi mọi thứ ổn. @param {Function} spawn @param {[string, string[], object]} command @returns {Promise<boolean>} */
export const reveal = async (spawn, command) => { try { const c = spawn(...command); await new Promise((ok, no) => { c.once('spawn', ok); c.once('error', no); }); c.unref?.(); return true; } catch { return false; } };
