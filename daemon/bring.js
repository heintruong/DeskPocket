// @ts-check
// Nửa sau của "Đưa về": quyết từng file giữ, thay hay vướng, rồi tráo file vào thư mục chính. `git` không ghi vào đó: nó dựng kết quả ở chỗ riêng (daemon/apart.js),
// file này đặt vào, và hỏng giữa chừng thì trả lại hết. Luật: docs/ARCHITECTURE.md mục 7, điểm 23.
import fs from 'node:fs';
import path from 'node:path';
import { WIN, oddName } from './paths.js';

/** @typedef {{mode: string, oid: string}|null} Side một file như git thấy; null là không có */
/** @typedef {{p: string, at: string|null, st: fs.BigIntStats|null, put: boolean, keep: boolean}} Job `p`: đường dẫn trong repo · `at`, `st`: file đang nằm ở đó, tên đúng như trên đĩa · `put`: có file mới ở `stage` · `keep`: giữ quyền của file cũ */

const same = (/** @type {Side} */ x, /** @type {Side} */ y) => x === y || !!x && !!y && x.mode === y.mode && x.oid === y.oid;
/**
 * Gộp ba bên cho một file: `b` lúc tách ra, `o` ở thư mục chính, `t` ở bản riêng. false: vướng. `oid` rỗng: cả hai cùng sửa, phải gộp nội dung.
 * @param {Side} b @param {Side} o @param {Side} t @returns {Side|false}
 */
export function merge(b, o, t) {
  if (same(o, t) || same(b, t)) return o;
  if (same(o, b)) return t;
  if (!o || !t || ![b ?? o, o, t].every((x) => x.mode.startsWith('100'))) return false;
  if (!b) return o.oid === t.oid && t; // cùng thêm một nội dung, chỉ khác quyền chạy
  return { mode: t.mode === b.mode ? o.mode : t.mode, oid: t.oid === b.oid || t.oid === o.oid ? o.oid : o.oid === b.oid ? t.oid : '' };
}

const DOTGIT = /^(\.git|git~\d+)$/i, UNSEEN = /[\u200c-\u200f\u202a-\u202e\u206a-\u206f\ufeff]/g; // chữ mà HFS+ bỏ qua khi so tên
/** Đường dẫn `p` do git đưa ra dùng được trên đĩa: không leo ra ngoài, không vào `.git`. Index của bản riêng ai cũng sửa được, và git chỉ lặng lẽ bỏ qua tên như vậy. @param {string} p */
export const goodPath = (p) => !/[\0\uFFFD]/.test(p) && p.split('/').every((s) => s && s !== '.' && s !== '..' && !DOTGIT.test(s.replace(UNSEEN, '').replace(/[. ]+$/, '')))
  && !(WIN && (/[\\:]/.test(p) || oddName(path.resolve('C:\\', p))));

const flat = (/** @type {string} */ s) => s.normalize(), stat = (/** @type {string} */ p) => fs.lstatSync(p, { bigint: true, throwIfNoEntry: false });
/**
 * Đang có gì ở `p` trong `root`: null là chỗ trống, false là chỗ không đặt file vào được (đi qua symlink, có thư mục, tên chỉ khác hoa thường với một file khác). Chỗ mà file
 * đang chiếm sẽ bị xóa cùng lần này (`gone`) thì tính là trống. @param {string} root @param {string[]} gone
 */
export function looker(root, gone) {
  const off = new Set(gone.map(flat)), cache = /** @type {Map<string, string[]>} */ (new Map());
  const names = (/** @type {string} */ d) => { let l = cache.get(d); if (!l) cache.set(d, l = fs.readdirSync(path.join(root, d))); return l; };
  const empty = (/** @type {string} */ d) => names(d).every((n) => { const at = `${d}/${n}`; return off.has(flat(at)) || !!stat(path.join(root, at))?.isDirectory() && empty(at); });
  return (/** @type {string} */ p) => {
    const segs = p.split('/');
    let at = '';
    for (const [i, s] of segs.entries()) {
      const list = names(at);
      let name = /** @type {string|undefined} */ (s);
      if (!list.includes(s)) {
        if (!stat(path.join(root, at, s))) return null;
        name = list.find((n) => flat(n).toLowerCase() === flat(s).toLowerCase()); // ổ đĩa không phân biệt hoa thường, hay viết dấu kiểu khác
        if (name === undefined) return false;
      }
      at = at ? `${at}/${name}` : name;
      const st = stat(path.join(root, at));
      if (!st) return null;
      if (i < segs.length - 1) { if (st.isDirectory()) continue; return off.has(flat(at)) ? null : false; }
      if (flat(at) !== flat(p)) return off.has(flat(at)) ? null : false;
      if (st.isDirectory()) return empty(at) ? null : false;
      return st.isFile() || st.isSymbolicLink() ? { at, st } : false;
    }
    return false;
  };
}

/** Đặt không được, và thư mục chính như cũ. `half`: trả lại cũng hỏng, file cũ còn ở `half`. */
export class NoSwap extends Error { /** @param {string} file @param {unknown} cause @param {string|null} half */ constructor(file, cause, half) { super('Không đặt được file', { cause }); this.file = file; this.half = half; } }

/**
 * Tráo các file `jobs` vào `root`: dời hết file cũ sang `bag`, rồi đặt file mới từ `stage`. Đồng bộ, nên không việc nào khác của daemon chen vào giữa. Lỗi thì trả lại theo thứ tự ngược.
 * Lệnh chạy nền trong thư mục đó tráo được một thư mục thành symlink bất cứ lúc nào, nên vào hẳn (`chdir`), hỏi đang đứng ở đâu, rồi mới dùng tên trần, như `copySkill` của daemon/sessions.js.
 * @param {string} root đường dẫn thật @param {string} stage @param {Job[]} jobs @param {string} bag chưa có; còn lại sau khi xong nghĩa là không trả lại hết được
 */
export function swap(root, stage, jobs, bag) {
  /** Vào thư mục chứa `rel`; trả tên để dùng từ đó. @param {string} rel */
  const at = (rel) => {
    const abs = path.join(root, rel), dir = path.dirname(abs);
    if (WIN) { if (fs.realpathSync.native(dir) !== dir) throw new Error('Thư mục vừa bị đổi: ' + dir); return abs; }
    process.chdir(dir);
    if (process.cwd() !== dir) throw new Error('Thư mục vừa bị đổi: ' + dir);
    return path.basename(abs);
  };
  /** @type {(() => void)[]} */ const back = [];
  const was = process.cwd();
  let now = '';
  try {
    fs.mkdirSync(bag, { mode: 0o700 });
    fs.writeFileSync(path.join(bag, 'DANH-SACH.txt'), `Bản cũ của các file trong ${root}, DeskPocket giữ trong lúc đưa bản riêng về:\n` + jobs.map((j, n) => j.at ? `${n}\t${j.at}\n` : '').join('')); // chỉ còn khi máy tắt ngang
    for (const [n, j] of jobs.entries()) {
      if (!j.at || !j.st) continue;
      const rel = now = j.at, held = path.join(bag, String(n));
      fs.renameSync(at(rel), held);
      back.push(() => { const f = at(rel); if (stat(f)) throw new Error('Đã có file khác ở đó'); fs.renameSync(held, f); });
      const st = stat(held); // xem sau khi dời: không còn khe nào giữa lần xem và lần thay
      if (!st || ['ino', 'size', 'mtimeNs'].some((k) => /** @type {any} */ (st)[k] !== /** @type {any} */ (j.st)[k])) throw new Error('File vừa đổi');
      for (let d = path.posix.dirname(rel); !j.put && d !== '.'; d = path.posix.dirname(d)) { // thư mục rỗng thì git cũng xóa
        const dir = d, mode = Number(stat(path.join(root, d))?.mode ?? 0o755) & 0o777;
        try { fs.rmdirSync(at(dir)); } catch { break; }
        back.push(() => fs.mkdirSync(at(dir), { mode }));
      }
    }
    for (const j of jobs) {
      if (!j.put) continue;
      const rel = now = j.at ?? j.p, from = path.join(stage, j.p), st = /** @type {fs.BigIntStats} */ (stat(from)); // thiếu ở `stage`: git đã bỏ qua nó, ném lỗi ở dòng dưới
      const link = st.isSymbolicLink() && fs.readlinkSync(from);
      if (!WIN && !link && j.keep && j.st) fs.chmodSync(from, Number(j.st.mode) & 0o777);
      for (let i = rel.indexOf('/'); i > 0; i = rel.indexOf('/', i + 1)) {
        const dir = rel.slice(0, i);
        try { fs.mkdirSync(at(dir)); } catch (/** @type {any} */ e) { if (e.code === 'EEXIST') continue; throw e; }
        back.push(() => fs.rmdirSync(at(dir)));
      }
      const f = at(rel), gone = () => fs.unlinkSync(at(rel));
      // không cách nào trong ba cách này ghi đè: ai vừa tạo file ở đó thì hỏng, và trả lại
      if (link) fs.symlinkSync(link, f);
      else try { fs.linkSync(from, f); } catch (/** @type {any} */ e) {
        if (e.code === 'EEXIST') throw e;
        try { fs.copyFileSync(from, f, fs.constants.COPYFILE_EXCL); } catch (/** @type {any} */ x) { if (x.code !== 'EEXIST') try { gone(); } catch {} throw x; } // ổ khác, hay ổ không có liên kết cứng
      }
      back.push(gone);
    }
  } catch (err) {
    let half = null;
    for (const f of back.reverse()) try { f(); } catch (e) { half = bag; console.error('Không trả lại được một file sau khi đưa về hỏng:', e); }
    if (!half) try { fs.rmSync(bag, { recursive: true, force: true }); } catch {}
    throw new NoSwap(now, err, half);
  } finally { if (!WIN) process.chdir(was); }
  try { fs.rmSync(bag, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch (e) { console.error('Không dọn được chỗ giữ file cũ:', e); }
}
