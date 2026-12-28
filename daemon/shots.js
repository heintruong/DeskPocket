// @ts-check
// Ảnh do công cụ MCP trả về. Bản gốc nằm trong RAM tới khi daemon tắt hoặc hết chỗ; bản nhỏ do trang
// làm thì lưu cùng card (src/record.js). Nội dung ảnh là của người ngoài: chỉ nhận theo chữ ký, không theo kiểu mà công cụ khai.
import crypto from 'node:crypto';
import { MAX_FILE, fileKind } from '../src/wire.js';

/** Mọi ảnh trong kết quả của một công cụ, dạng base64. @param {any} content @returns {string[]} */
export const picturesIn = (content) => (Array.isArray(content) ? content : []).filter((b) => b?.type === 'image').map((b) => String(b.source?.data ?? b.data ?? ''));

export const MAX_PIXELS = 40_000_000; // giải mã hết là khoảng 160 MB trong trình duyệt; vài chục byte cũng khai được hàng tỷ điểm ảnh
/**
 * Số điểm ảnh mà trình duyệt sẽ giải mã, đọc từ đầu file; 0 khi không đọc được. @param {Buffer} b @param {string} mime
 */
export function pixels(b, mime) {
  try {
    if (mime === 'image/png') return b.toString('latin1', 12, 16) === 'IHDR' ? b.readUInt32BE(16) * b.readUInt32BE(20) : 0;
    if (mime === 'image/webp') {
      const k = b.toString('latin1', 12, 16);
      if (k === 'VP8X') return (b.readUIntLE(24, 3) + 1) * (b.readUIntLE(27, 3) + 1);
      if (k === 'VP8L' && b[20] === 0x2f) { const v = b.readUInt32LE(21); return ((v & 0x3fff) + 1) * ((v >>> 14 & 0x3fff) + 1); }
      return k === 'VP8 ' && b.readUIntBE(23, 3) === 0x9d012a ? (b.readUInt16LE(26) & 0x3fff) * (b.readUInt16LE(28) & 0x3fff) : 0;
    }
    if (mime === 'image/avif') { // mỗi hộp `ispe` là kích thước của một ảnh trong file (ảnh chính, bản nhỏ, mảnh ghép): lấy cái lớn nhất
      let n = 0;
      for (let i = 0; (i = b.indexOf('ispe', i)) >= 0; i += 4) n = Math.max(n, b.readUInt32BE(i + 8) * b.readUInt32BE(i + 12));
      return n;
    }
    if (mime === 'image/gif') { // khung hình đầu lớn hơn khung chung thì trình duyệt nới khung chung ra
      let i = 13 + (b[10] & 0x80 ? 3 << (b[10] & 7) + 1 : 0);
      for (; b.readUInt8(i) === 0x21; i++) for (i += 2; b.readUInt8(i); i += b[i] + 1);
      return b[i] === 0x2c ? Math.max(b.readUInt16LE(6), b.readUInt16LE(i + 1) + b.readUInt16LE(i + 5)) * Math.max(b.readUInt16LE(8), b.readUInt16LE(i + 3) + b.readUInt16LE(i + 7)) : 0;
    }
    for (let i = 2; b.readUInt8(i) === 0xff; i += 2 + b.readUInt16BE(i + 2)) { // JPEG: tới phần mô tả khung hình (SOF)
      while (b.readUInt8(i + 1) === 0xff) i++;
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return b.readUInt16BE(i + 5) * b.readUInt16BE(i + 7);
      if (m === 0xda) break;
    }
  } catch { /* file cụt */ }
  return 0;
}

/** @param {{max?: number}} [o] `max`: tổng cỡ, chung mọi tab */
export function createShots({ max = 100 * 1024 * 1024 } = {}) {
  /** @type {Map<string, {data: Buffer, mime: string}>} */ const all = new Map(); // cũ nhất đứng đầu
  let total = 0;
  return {
    /** → `id`, hoặc `code` vì sao không nhận. @param {string} b64 @returns {{id?: string, code?: string}} */
    put(b64) {
      if (b64.length > MAX_FILE * 4 / 3 + 4) return { code: 'shot-big' };
      const data = Buffer.from(b64, 'base64'), k = fileKind(data);
      const n = k?.kind === 'image' ? pixels(data, k.mime) : 0;
      if (!k || !n) return { code: 'shot-bad' };
      if (n > MAX_PIXELS) return { code: 'shot-big' };
      const id = crypto.randomUUID();
      all.set(id, { data, mime: k.mime });
      total += data.length;
      for (const [old, x] of all) { if (total <= max) break; all.delete(old); total -= x.data.length; }
      return { id };
    },
    /** Xóa hẳn: không mở lại được nữa. @param {string[]} ids */
    drop(ids) { for (const id of ids) { total -= all.get(id)?.data.length ?? 0; all.delete(id); } },
    /** @param {string} id */
    get: (id) => all.get(id),
  };
}
