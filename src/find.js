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
  const s = text.normalize('NFC').replace(/\s+/g, ' ').trim(); let hit = 0;
  for (let o = 0; o < s.length; o += 4000) { const m = marks(s.slice(o, o + 4200 + word.length), word)[0]; if (m) { hit = o + m[0]; break; } } // từng khúc, gối nhau: chỉ cần chỗ đầu, mà `marks` thì dò hết
  const from = Math.max(0, Math.min(hit - BEFORE, s.length - SNIP)), to = from + SNIP;
  return (from ? '…' : '') + s.slice(from, to).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '') + (to < s.length ? '…' : '');
}

/** `s` cắt theo chỗ khớp với `q`: [[đoạn, có khớp không]]. `q` rỗng thì nguyên văn. */
export function pieces(s, q) {
  s = s.normalize('NFC'); const out = []; let at = 0;
  for (const [a, b] of marks(s, q)) { out.push([s.slice(at, a), false], [s.slice(a, b), true]); at = b; }
  return [...out, [s.slice(at), false]].filter(([t]) => t);
}

/** Chữ tìm được của một card, đang trên bàn hay lấy từ file: mô tả, câu hỏi, câu trả lời, danh sách việc, câu chờ Claude đọc. Không có tên. */
export const textsOf = c => [c.summary, ...c.turns.flatMap(t => [t.text, t.body || t.stream, ...(t.lists ?? []).flatMap(l => [l.title, ...l.items.flatMap(i => [i.ref, i.title, i.detail])])]), ...(c.queue ?? []).map(q => q.text)].filter(Boolean);
/** Như trên cho cả nhánh đã đóng, gốc đứng đầu: thêm mã và tên các card con. Tên gốc đã là tên của mục. */
export const branchTexts = cards => cards.flatMap((c, i) => [...(i ? [c.ref, c.title].filter(Boolean) : []), ...textsOf(c)]);

const flats = new WeakMap(); // mảng `texts` → bản đã bỏ dấu của nó
/** rows = [{id, name, texts: [string]}] → [{id, at: 'name'|'text'|null, snippet}], khớp ở tên đứng trước, trong mỗi loại giữ thứ tự vào. */
export function find(q, rows) {
  const k = words(q);
  if (!k.length) return rows.map(r => ({ id: r.id, at: null, snippet: '' }));
  const byName = [], byText = [];
  // Bỏ dấu là phần tốn nhất, nên nhớ theo mảng `texts`: người gọi đưa lại đúng mảng đó (việc đã đóng) thì lần sau khỏi làm; đừng sửa mảng đã đưa.
  // ponytail: card trên bàn đưa mảng mới mỗi lần gõ nên vẫn làm lại; bàn nhiều card dài mà chậm thì giữ mảng cho từng card
  for (const r of rows) {
    const name = plain(r.name ?? ''), rest = k.filter(w => !name.includes(w));
    if (!rest.length) { byName.push({ id: r.id, at: 'name', snippet: '' }); continue; }
    const texts = r.texts ?? [], flat = flats.get(texts) ?? texts.map(t => plain(t ?? '')); flats.set(texts, flat);
    if (!rest.every(w => flat.some(t => t.includes(w)))) continue;
    byText.push({ id: r.id, at: 'text', snippet: snippet(texts[flat.findIndex(t => t.includes(rest[0]))], rest[0]) });
  }
  return [...byName, ...byText];
}

/** Thứ tự tên trên bàn: theo tiếng Việt, "Việc 2" đứng trước "Việc 10". */
export const names = new Intl.Collator('vi', { numeric: true });

/** Mục lục của bàn trên điện thoại (docs/UI-SPEC.md §4): các việc chia theo khung, card nhánh dưới card cha.
 *  rows: [{id, up: id các card cha, gần nhất trước, frame: id khung hoặc null, name, need: cần bạn, n: số thứ tự tạo}] · frames: id khung theo thứ tự trên bàn · by: 'made' (mới nhất trước) hoặc 'name'
 *  → [{frame, need: số dòng cần bạn, rows: [{id, depth}]}], đoạn không có dòng nào thì bỏ, ngoài khung (null) đứng cuối.
 *  Việc nào có card cần bạn, dù ở nhánh, thì lên đầu. Card cha không có trong `rows` (đã lọc bỏ) thì treo vào tổ tiên gần nhất còn đó. */
export function shelves(rows, frames, by) {
  const at = new Map(rows.map(r => [r.id, { ...r, kids: [] }])), tops = [];
  for (const r of at.values()) { const p = r.up.find(id => at.has(id)); (p === undefined ? tops : at.get(p).kids).push(r); }
  const urgent = r => (r.top = r.need | r.kids.reduce((any, k) => urgent(k) | any, 0));
  tops.forEach(urgent);
  const order = l => l.sort((a, b) => b.top - a.top || (by === 'name' ? names.compare(a.name, b.name) : b.n - a.n) || 0);
  const out = new Map([...frames, null].map(f => [f, { frame: f, need: 0, rows: [] }]));
  const put = (s, l, depth) => { for (const r of order(l)) { s.rows.push({ id: r.id, depth }); s.need += r.need ? 1 : 0; put(s, r.kids, depth + 1); } };
  for (const f of out.keys()) put(out.get(f), tops.filter(r => (out.has(r.frame) ? r.frame : null) === f), 0);
  return [...out.values()].filter(s => s.rows.length);
}
