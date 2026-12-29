// Tìm card (docs/UI-SPEC.md §4): khớp không cần dấu, không phân biệt hoa thường, mọi từ phải có mặt. Thuần; kiểm bằng scripts/find-test.mjs.
export const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase(); // "du an" finds "Dự án"

const SNIP = 88, BEFORE = 30; // đoạn trích: số chữ (chưa kể hai dấu …) và số chữ đứng trước chỗ khớp
const words = q => plain(q).split(/\s+/).filter(Boolean);

/** Các đoạn [đầu, cuối) của `s` khớp với một từ của `q`, đã gộp. `s` phải ở dạng NFC: chữ tách dấu thì đoạn tô cắt mất dấu. */
export function marks(s, q) {
  let p = '', i = 0; const at = []; // at[k]: chữ gốc sinh ra ký tự bỏ dấu thứ k
  for (const ch of s) { const f = plain(ch); for (let k = 0; k < f.length; k++) at.push([i, i + ch.length]); p += f; i += ch.length; }
  const found = [];
  for (const w of words(q)) for (let k = p.indexOf(w); k >= 0; k = p.indexOf(w, k + w.length)) found.push([at[k][0], at[k + w.length - 1][1]]);
  const out = [];
  for (const [a, b] of found.sort((x, y) => x[0] - y[0])) { const l = out.at(-1); l && a <= l[1] ? l[1] = Math.max(l[1], b) : out.push([a, b]); }
  return out;
}

function snippet(text, word) {
  const s = text.normalize('NFC').replace(/\s+/g, ' ').trim(), hit = marks(s, word)[0]?.[0] ?? 0;
  const from = Math.max(0, Math.min(hit - BEFORE, s.length - SNIP)), to = from + SNIP;
  return (from ? '…' : '') + s.slice(from, to).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '') + (to < s.length ? '…' : '');
}

/** rows = [{id, name, texts: [string]}] → [{id, at: 'name'|'text'|null, snippet}], khớp ở tên đứng trước, trong mỗi loại giữ thứ tự vào. */
export function find(q, rows) {
  const k = words(q);
  if (!k.length) return rows.map(r => ({ id: r.id, at: null, snippet: '' }));
  const byName = [], byText = [];
  // ponytail: bỏ dấu lại toàn bộ chữ mỗi lần gõ; bàn nhiều card dài mà chậm thì giữ sẵn bản đã bỏ dấu cho từng card
  for (const r of rows) {
    const name = plain(r.name ?? ''), rest = k.filter(w => !name.includes(w));
    if (!rest.length) { byName.push({ id: r.id, at: 'name', snippet: '' }); continue; }
    const texts = (r.texts ?? []).map(t => t ?? ''), flat = texts.map(plain);
    if (!rest.every(w => flat.some(t => t.includes(w)))) continue;
    byText.push({ id: r.id, at: 'text', snippet: snippet(texts[flat.findIndex(t => t.includes(rest[0]))], rest[0]) });
  }
  return [...byName, ...byText];
}
