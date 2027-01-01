// @ts-check
// Tải một file lớn xuống đĩa, vừa tải vừa tính mã băm. Dùng cho Claude Code (claude-code.js) và bản cập nhật (updates.js).
import { createHash } from 'node:crypto';
import fsp from 'node:fs/promises';

const STALL = 30_000; // ms không nhận thêm byte nào thì coi là hỏng. Không đặt hạn cho cả file: mạng chậm vẫn phải tải được
const MAX = 500 * 1024 * 1024; // byte
/**
 * @param {string} url @param {string} file @param {{algo: string, tick?: (got: number, total: number) => void, stall?: number, max?: number}} o `tick`: tối đa hai lần mỗi giây, total 0 khi không biết
 * @returns {Promise<Buffer>} mã băm. Hỏng thì ném, file dở do người gọi xóa
 */
export async function fetchFile(url, file, { algo, tick, stall = STALL, max = MAX }) {
  const ac = new AbortController(), hash = createHash(algo), out = await fsp.open(file, 'wx', 0o600);
  let timer = setTimeout(() => ac.abort(), stall), got = 0, told = 0;
  try {
    const res = await fetch(url, { signal: ac.signal, headers: { 'accept-encoding': 'identity' } });
    if (!res.ok || !res.body) throw Object.assign(new Error(`máy chủ trả ${res.status}`), { code: res.status === 404 ? 'get-none' : 'get-net' });
    const total = Number(res.headers.get('content-length')) || 0;
    for await (const b of res.body) {
      clearTimeout(timer); timer = setTimeout(() => ac.abort(), stall);
      if ((got += b.length) > max) throw Object.assign(new Error('file quá lớn'), { code: 'get-net' });
      hash.update(b); await out.writeFile(b);
      if (Date.now() - told > 500) { told = Date.now(); tick?.(got, total); }
    }
    if (total && got !== total) throw Object.assign(new Error('tải chưa đủ'), { code: 'get-net' });
    return hash.digest();
  } finally { clearTimeout(timer); await out.close(); }
}
