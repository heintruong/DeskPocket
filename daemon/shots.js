// @ts-check
// Ảnh do công cụ MCP trả về. Bản gốc nằm trong RAM tới khi daemon tắt hoặc hết chỗ; bản nhỏ do trang
// làm thì lưu cùng card (src/record.js). Nội dung ảnh là của người ngoài: chỉ nhận theo chữ ký, không theo kiểu mà công cụ khai.
import crypto from 'node:crypto';
import { MAX_FILE, fileKind } from '../src/wire.js';

/** Mọi ảnh trong kết quả của một công cụ, dạng base64. @param {any} content @returns {string[]} */
export const picturesIn = (content) => (Array.isArray(content) ? content : []).filter((b) => b?.type === 'image').map((b) => String(b.source?.data ?? b.data ?? ''));

/** @param {{max?: number}} [o] `max`: tổng cỡ, chung mọi tab */
export function createShots({ max = 100 * 1024 * 1024 } = {}) {
  /** @type {Map<string, {data: Buffer, mime: string}>} */ const all = new Map(); // cũ nhất đứng đầu
  let total = 0;
  return {
    /** → `id`, hoặc `code` vì sao không nhận. @param {string} b64 @returns {{id?: string, code?: string}} */
    put(b64) {
      if (b64.length > MAX_FILE * 4 / 3 + 4) return { code: 'shot-big' };
      const data = Buffer.from(b64, 'base64'), k = fileKind(data);
      if (k?.kind !== 'image') return { code: 'shot-bad' };
      const id = crypto.randomUUID();
      all.set(id, { data, mime: k.mime });
      total += data.length;
      for (const [old, x] of all) { if (total <= max) break; all.delete(old); total -= x.data.length; }
      return { id };
    },
    /** @param {string} id */
    get: (id) => all.get(id),
  };
}
