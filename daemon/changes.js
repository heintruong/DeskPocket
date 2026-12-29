// @ts-check
// Thành quả của một card: những file **card này** đã đổi, tính từ kết quả tool và ổ đĩa, không nhờ Claude khai.
// Write, Edit thì tool nói rõ đã đổi gì. Bash thì chỉ biết bằng cách so ổ đĩa, và chỉ so **trong lúc lệnh chạy**: mốc lấy ngay trước
// lệnh, chốt khi có kết quả. Vậy file người dùng lưu lúc Claude đang nghĩ hay đang chờ duyệt quyền không tính vào đây; lưu đúng lúc
// một lệnh đang chạy (kể cả lệnh chạy nền) thì không phân biệt được, nên vẫn bị tính.
// Mỗi file là một chuỗi đoạn {b: trước, a: sau}. Đoạn nối tiếp nhau thì gộp; ở giữa có người khác sửa thì thành hai đoạn.
// Hình dạng trả về: `changes` trong docs/UI-SPEC.md mục 2.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { real, inside, relative, listFiles } from './paths.js';
import { openFile, openMade } from './made.js';
import { diffLines } from '../src/artifact.js';

const BIG = 200 * 1024;
const MAX_DIFF = 1e6; // ký tự: tổng diff gửi đi cho một card
const AROUND = 3;
const SCAN = 20000;

/** Nội dung file: chữ; `null` là không có file; không đọc được thì `why`: lon, nhiphan, mu (đổi qua lệnh, không có bản cũ).
 * @typedef {string|null|{why: 'lon'|'nhiphan'|'mu'}} State
 * @typedef {{path: string, status: 'modified'|'added'|'deleted', lines: {k: string, t: string}[], add?: number, del?: number, via?: 'bash', hidden?: 'lon'|'nhiphan', kind?: import('./made.js').Kind['kind'], size?: number, at?: number}} Change
 * `kind`, `size`, `at` (lúc sửa, ms): của file đang có trên đĩa, chỉ khi có `hidden` và file còn đó */
const LON = /** @type {State} */ ({ why: 'lon' }), MU = /** @type {State} */ ({ why: 'mu' });
/** PDF có thể toàn chữ ASCII (reportlab ghi như vậy) nhưng không phải thứ để so từng dòng. @param {Buffer|string} v @returns {State} */
const text = (v) => v.length > BIG ? LON : v.includes('\0') || String(v.slice(0, 5)) === '%PDF-' ? { why: 'nhiphan' } : String(v).replace(/^\ufeff/, '').replace(/\r\n/g, '\n');
/** @param {State} v */
const why = (v) => v && typeof v === 'object' ? v.why : null;
/** @param {State} x @param {State} y */
const same = (x, y) => x === y || (!!why(x) && !!why(y));

/** Không đi theo symlink, không treo ở ống dẫn. @param {string} abs @returns {State} */
function readFile(abs) {
  const f = openFile(abs);
  if (!f) return null;
  try { return f.st.size > BIG ? LON : text(fs.readFileSync(f.fd)); } catch { return null; } finally { fs.closeSync(f.fd); }
}

/** @param {string} s */
const lines = (s) => s === '' ? [] : s.replace(/\n$/, '').split('\n');
/** Diff cắt thành khối, giữ `AROUND` dòng quanh chỗ đổi. null: quá nhiều để so. @param {string|null} b @param {string|null} a */
function hunks(b, a) {
  const d = diffLines(lines(b ?? ''), lines(a ?? ''));
  if (!d) return null;
  /** @type {{k: string, t: string}[]} */ const out = [];
  let o = 1, n = 1; // số dòng bên cũ, bên mới tại d[i]
  for (let i = 0; i < d.length;) {
    let next = i; while (next < d.length && d[next].k === ' ') next++;
    if (next === d.length) break;
    const from = Math.max(i, next - AROUND); o += from - i; n += from - i;
    let to = next, quiet = 0; // khối kéo dài tới khi có hơn 2*AROUND dòng không đổi
    for (let j = next; j < d.length && quiet <= 2 * AROUND; j++) if (d[j].k === ' ') quiet++; else { quiet = 0; to = j; }
    const part = d.slice(from, Math.min(d.length, to + 1 + AROUND));
    const del = part.filter((l) => l.k !== '+').length, add = part.filter((l) => l.k !== '-').length;
    out.push({ k: ' ', t: `@@ -${del ? o : o - 1},${del} +${add ? n : n - 1},${add} @@` }, ...part);
    o += del; n += add; i = from + part.length;
  }
  return out;
}

/** @param {string} cwd */
export function createChanges(cwd) {
  const root = real(cwd);
  /** @type {Map<string, {b: State, a: State, via?: 'bash'}[]>} */ const files = new Map();
  /** @type {Map<string, string>|null} */ let seen = null; // có lệnh đang chạy: file → thời gian sửa và cỡ ở lần quét gần nhất
  /** @type {Set<string>} */ const open = new Set(); // các lệnh đang chạy
  let whole = true, since = 0; // lần quét đó có thấy hết file không, và lúc nào
  /** @type {Map<string, State>} */ const cur = new Map(); // nội dung đã biết của file từ lúc lệnh bắt đầu
  /** @type {Promise<any>} */ let turn = Promise.resolve(); // quét lần lượt
  /** @type {Map<string, {key: string, v: {kind: import('./made.js').Kind['kind'], size: number, at: number}}>} */ const infos = new Map(); // loại đã nhận, tới khi file đổi
  const queue = (/** @type {() => Promise<any>} */ f) => (turn = turn.then(f, f));

  /** @param {string} p @param {State} b @param {State} a @param {'bash'} [via] */
  function add(p, b, a, via) {
    const segs = files.get(p) ?? [], l = segs.at(-1);
    if (l && same(l.a, b)) { l.a = a; if (via && b !== a) l.via = via; } else segs.push({ b, a, ...(via ? { via } : {}) });
    files.set(p, segs);
    cur.set(p, a);
  }
  /** Loại, cỡ, lúc sửa của file `p` đang có trên đĩa; null khi không còn. @param {string} p */
  function info(p) {
    const abs = path.join(root, p), had = infos.get(p);
    let key;
    try { const s = fs.lstatSync(abs); key = `${s.mtimeMs}:${s.size}`; } catch { return null; }
    if (had?.key === key) return had.v;
    const f = openMade(abs);
    if (!f) return null;
    fs.closeSync(f.fd);
    const v = { kind: f.kind, size: f.size, at: f.at };
    infos.set(p, { key, v });
    return v;
  }
  // ponytail: file bị ghi lại đúng cỡ cũ trong cùng một nhịp đồng hồ của ổ đĩa (Windows: tới 16 ms) thì không thấy là đã đổi. Mốc lấy trước khi lệnh
  // chạy, nên phải có người ghi file đó ngay trước lệnh vài ms mới gặp. Muốn chắc thì phải đọc nội dung mọi file ở mỗi lần quét
  const stat = async (/** @type {string} */ p) => {
    try { const s = await fsp.lstat(path.join(root, p)); return s.isFile() ? { key: `${s.mtimeMs}:${s.size}`, born: s.birthtimeMs } : null; } catch { return null; }
  };
  // ponytail: chỉ thấy file mà listFiles thấy (bỏ thư mục ẩn, node_modules), tối đa SCAN file. Kho lớn hơn thì cần git status
  async function scan() {
    const names = await listFiles(root, SCAN), all = [...new Set([...names, ...(seen?.keys() ?? [])])];
    /** @type {Map<string, {key: string, born: number}>} */ const out = new Map();
    for (let i = 0; i < all.length; i += 200) await Promise.all(all.slice(i, i + 200).map(async (p) => { const s = await stat(p); if (s) out.set(p, s); }));
    return { out, full: names.length < SCAN };
  }
  /** So với lần quét trước: những gì lệnh đã đổi. */
  async function settle() {
    if (!seen) return;
    const old = seen, { out, full } = await scan();
    if (seen !== old) return; // thư mục đã được nhả trong lúc quét
    for (const p of new Set([...old.keys(), ...out.keys()])) {
      const now = out.get(p);
      if (old.get(p) === now?.key) continue;
      if (!old.has(p) && !whole && now && now.born < since) continue; // có từ trước, chỉ là lần quét trước không thấy
      add(p, cur.has(p) ? /** @type {State} */ (cur.get(p)) : old.has(p) ? MU : null, now ? readFile(path.join(root, p)) : null, 'bash');
    }
    seen = new Map([...out].map(([p, s]) => [p, s.key]));
    whole = full;
  }

  return {
    info,
    // Bốn hàm dưới không bao giờ làm hỏng lượt. `id`: id của lần gọi tool.
    /** Ngay trước khi lệnh chạy, khi card đã giữ khóa thư mục. @param {string} id */
    start: (id) => queue(async () => {
      open.add(id);
      if (seen) return;
      since = Date.now();
      const { out, full } = await scan();
      cur.clear();
      for (const p of files.keys()) cur.set(p, readFile(path.join(root, p)));
      seen = new Map([...out].map(([p, s]) => [p, s.key]));
      whole = full;
    }).catch(() => {}),
    /** Lệnh chưa chạy: đang chờ duyệt, hoặc bị từ chối. @param {string} id */
    cancel: (id) => queue(async () => { if (open.delete(id) && !open.size) seen = null; }),
    /** Lệnh đã xong, kể cả lỗi. @param {string} id */
    ended: (id) => queue(async () => {
      if (!open.has(id)) return;
      try { await settle(); } finally { open.delete(id); if (!open.size) seen = null; }
    }).catch(() => {}),
    /** Trước khi Write, Edit sửa file: có lệnh đang chạy nền thì chốt phần của nó đã. */
    look: () => queue(settle).catch(() => {}),

    /**
     * Kết quả của Write, Edit, NotebookEdit (`tool_use_result` của SDK). Trả về file vừa ghi, hoặc null nếu không phải việc ghi file
     * trong thư mục. @param {any} r @returns {{path: string, created: boolean, content: string|null}|null}
     */
    note(r) {
      if (!r || typeof r !== 'object' || r.staged || r.error) return null;
      const nb = typeof r.notebook_path === 'string' && typeof r.original_file === 'string';
      const file = nb ? r.notebook_path : 'originalFile' in r ? r.filePath : null;
      if (typeof file !== 'string') return null;
      if (!inside(file, root)) return null; // trước `real`: trên Windows `real` ném khi không biết file trỏ đi đâu
      const abs = real(path.resolve(root, file));
      const p = relative(root, abs), was = nb ? r.original_file : r.originalFile;
      const created = !nb && was == null && (r.type === 'create' || r.oldString === '');
      const a = readFile(abs);
      add(p, created ? null : was == null ? LON : text(was), a); // Claude Code bỏ bản cũ khi nó quá lớn
      if (seen) try { const s = fs.lstatSync(abs); seen.set(p, `${s.mtimeMs}:${s.size}`); } catch {}
      return { path: p, created, content: typeof a === 'string' ? a : null };
    },

    /** Nhả khóa thư mục: từ đây file đổi là việc của người khác. */
    end() { seen = null; open.clear(); },

    /** @returns {Promise<Change[]>} */
    list: () => queue(settle).catch(() => {}).then(() => {
      let room = MAX_DIFF;
      /** @type {Change[]} */ const out = [];
      for (const [p, all] of [...files].sort(([x], [y]) => x < y ? -1 : 1)) {
        const segs = all.filter((s) => why(s.b) || why(s.a) || s.a !== s.b);
        if (!segs.length) continue;
        const first = segs[0].b, last = segs[segs.length - 1].a;
        if (first === null && last === null) continue;
        /** @type {Change} */ const c = { path: p, status: first === null ? 'added' : last === null ? 'deleted' : 'modified', lines: [] };
        if (segs.some((s) => s.via)) c.via = 'bash';
        for (const s of segs) {
          const w = [why(s.a), why(s.b)].find((x) => x === 'lon' || x === 'nhiphan');
          const h = w || why(s.b) ? null : hunks(/** @type {string|null} */ (s.b), /** @type {string|null} */ (s.a));
          if (h) c.lines.push(...h);
          else if (w || !why(s.b)) c.hidden = /** @type {'lon'|'nhiphan'} */ (w ?? 'lon');
          else if (segs.length > 1) c.lines.push({ k: ' ', t: '@@ có phần đổi qua lệnh, không có bản cũ để so @@' });
        }
        const size = c.lines.reduce((n, l) => n + l.t.length + 1, 0);
        if (size > room) c.hidden = 'lon';
        if (c.hidden) { c.lines = []; if (c.status !== 'deleted') Object.assign(c, info(p)); } else room -= size;
        if (c.lines.length) { c.add = c.lines.filter((l) => l.k === '+').length; c.del = c.lines.filter((l) => l.k === '-').length; }
        out.push(c);
      }
      return out;
    }),
  };
}
