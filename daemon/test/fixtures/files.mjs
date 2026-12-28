// Đầu file giả cho các bài test: đúng chữ ký và kích thước, không phải ảnh xem được.
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
/** Chữ latin1, đệm byte 0 cho đủ 32 byte. */
export const pad = s => Buffer.concat([Buffer.from(s, 'latin1'), Buffer.alloc(Math.max(0, 32 - s.length))]);
export const png = (w, h, more = 0) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), u32(13), Buffer.from('IHDR'), u32(w), u32(h), Buffer.from([8, 6, 0, 0, 0]), Buffer.alloc(more)]);
export const avif = (w, h, ...more) => Buffer.concat([pad('\0\0\0\x20ftypavif'), ...[[w, h], ...more].map(([w, h]) => Buffer.concat([u32(20), Buffer.from('ispe'), u32(0), u32(w), u32(h)]))]);
