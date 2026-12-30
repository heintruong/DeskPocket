// @ts-check
// Nửa sau của "Đưa về": quyết từng file giữ, thay hay vướng, rồi tráo file vào thư mục chính. `git` không ghi vào đó: nó dựng kết quả ở chỗ riêng (daemon/apart.js),
// file này đặt vào, và hỏng giữa chừng thì trả lại hết. Luật: docs/ARCHITECTURE.md mục 7, điểm 23.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { WIN, oddName, standing } from './paths.js';

/** @typedef {{mode: string, oid: string}|null} Side một file như git thấy; null là không có */
/** @typedef {{p: string, at: string, st: fs.BigIntStats|null, put: boolean, keep: boolean, was?: string}} Job `p`: đường dẫn trong repo · `at`: chỗ của nó ở thư mục chính, tên đúng như trên đĩa · `st`: file đang nằm ở đó · `put`: có file mới ở `stage` · `keep`: giữ quyền của file cũ · `was`: mã băm của file cũ lúc so với git */
/** @typedef {{root: string, own: string, bag: string, jobs: {at: string, old: boolean, was?: string, sum: string|null, x?: boolean}[], dirs: [string, number][], made: string[], tag?: any, n?: number, keep?: string[], kept?: string}} Note
 * Sổ của một lần tráo, đủ để trả lại sau khi daemon chết giữa chừng. `own`: tên bản riêng · `bag`: file cũ nằm ở `old/` trong đó, đúng đường dẫn cũ · `was`: mã băm của file cũ · `sum`: của file mới, `x`: nó chạy được · `dirs`: thư mục có thể mất, cùng quyền · `made`: thư mục chưa có ·
 * `tag`: điều daemon ghi về bản riêng khi xong (daemon/apart.js), `n`: số file bản riêng đã đổi · `keep`: file cũ phải giữ lại, xong thì dời sang `kept` chứ không xóa */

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

const flat = (/** @type {string} */ s) => s.normalize(), stat = (/** @type {string} */ p) => { try { return fs.lstatSync(p, { bigint: true, throwIfNoEntry: false }); } catch (/** @type {any} */ e) { if (e.code !== 'ENOTDIR') throw e; } }; // ENOTDIR: thư mục chứa nó nay là một file
/** Hai tên mà ổ đĩa không phân biệt hoa thường và kiểu viết dấu coi là một thì có cùng `fold`. @param {string} s */
export const fold = (s) => flat(s).toLowerCase();
const join = (/** @type {string[]} */ ...l) => l.filter(Boolean).join('/');
/** Các thư mục chứa `p`, từ ngoài vào. @param {string} p */
export const above = (p) => p.split('/').slice(0, -1).map((_, i, l) => l.slice(0, i + 1).join('/'));
/**
 * Tìm chỗ của từng file trong `root`: false là không đặt vào được (đi qua symlink, có thư mục, là một file khác mà tên chỉ khác hoa thường), `st` null là chỗ trống. `at` theo tên
 * trên đĩa: git ghi `src`, `Thư` mà ổ đĩa có `Src`, hay viết dấu kiểu khác, thì vẫn là thư mục đó. Chỗ mà file đang chiếm sẽ bị xóa cùng lần này thì tính là trống.
 * @param {string} root @param {{p: string, theirs: Side}[]} files mọi file bản riêng đã đổi
 */
export function looker(root, files) {
  const cache = /** @type {Map<string, string[]>} */ (new Map());
  const names = (/** @type {string} */ d) => { let l = cache.get(d); if (!l) cache.set(d, l = fs.readdirSync(path.join(root, d))); return l; };
  const kind = (/** @type {string} */ p) => stat(path.join(root, p));
  /** Tên trên đĩa của `s` trong `d`. null: không có; false: có mà không tìm ra tên. */
  const real = (/** @type {string} */ d, /** @type {string} */ s) => names(d).includes(s) ? s : kind(join(d, s)) ? names(d).find((n) => fold(n) === fold(s)) ?? false : null;
  const onDisk = (/** @type {string} */ p) => {
    let at = '';
    for (const s of p.split('/')) { if (at && !kind(at)?.isDirectory()) return null; const n = real(at, s); if (!n) return null; at = join(at, n); }
    return kind(at)?.isDirectory() ? null : at;
  };
  const off = new Set(files.filter((f) => !f.theirs).map((f) => onDisk(f.p)));
  const empty = (/** @type {string} */ d) => names(d).every((n) => { const at = join(d, n); return off.has(at) || !!kind(at)?.isDirectory() && empty(at); });
  return (/** @type {{p: string, base: Side, theirs: Side}} */ { p, base, theirs }) => {
    const segs = p.split('/');
    let at = '';
    for (const [i, s] of segs.entries()) {
      const free = { at: join(at, ...segs.slice(i)), st: null }, name = real(at, s);
      if (!name) return name === null && free;
      at = join(at, name);
      const st = kind(at);
      if (!st) return free;
      if (i < segs.length - 1) { if (st.isDirectory()) continue; return off.has(at) && free; }
      if (st.isDirectory()) return empty(at) && free;
      if (theirs && off.has(at)) return free; // đổi tên, chỉ khác hoa thường hay kiểu viết dấu
      if (!base && flat(name) !== flat(s)) return false;
      return (st.isFile() || st.isSymbolicLink()) && { at, st };
    }
    return false;
  };
}

/** Đặt không được, và thư mục chính như cũ. `half`: trả lại chưa hết, file cũ còn ở `half`. */
export class NoSwap extends Error { /** @param {string} file @param {unknown} cause @param {string|null} half */ constructor(file, cause, half) { super('Không đặt được file', { cause }); this.file = file; this.half = half; } }

/**
 * Vào thư mục chứa `rel` trong `root`; trả tên để dùng từ đó. Lệnh chạy nền ở đó tráo được một thư mục thành symlink bất cứ lúc nào, nên vào hẳn (`chdir`), hỏi đang đứng ở đâu,
 * rồi mới dùng tên trần, như `copySkill` của daemon/sessions.js. @param {string} root @param {string} rel
 */
function enter(root, rel) {
  const abs = path.join(root, rel), dir = path.dirname(abs);
  if (WIN) { if (fs.realpathSync.native(dir) !== dir) throw new Error('Thư mục vừa bị đổi: ' + dir); return abs; }
  process.chdir(dir);
  if (process.cwd() !== dir) throw new Error('Thư mục vừa bị đổi: ' + dir);
  return path.basename(abs);
}
/** Mã băm của một file thường hay symlink; thứ khác thì rỗng. Dừng sau mỗi MB để người gọi nhường được. @param {string} f @returns {Generator<void, string>} */
export function* sum(f) {
  const st = stat(f), h = crypto.createHash('sha256');
  if (st?.isSymbolicLink()) return h.update('link ' + fs.readlinkSync(f)).digest('hex');
  if (!st?.isFile()) return '';
  yield* pieces(f, (b) => h.update(b));
  return h.digest('hex');
}
/** Mã mà git đặt cho đúng những byte đang nằm trên đĩa, không qua bộ lọc nào; thứ không phải file thường hay symlink thì rỗng. @param {string} f @param {string} algo @returns {Generator<void, string>} */
export function* blob(f, algo) {
  const st = stat(f), h = crypto.createHash(algo), link = st?.isSymbolicLink() && fs.readlinkSync(f, { encoding: 'buffer' });
  if (link) return h.update(`blob ${link.length}\0`).update(link).digest('hex');
  if (!st?.isFile()) return '';
  h.update(`blob ${st.size}\0`);
  yield* pieces(f, (b) => h.update(b));
  return h.digest('hex');
}
/** Đọc `f` từng MB. @param {string} f @param {(b: Buffer) => void} each @returns {Generator<void, void>} */
function* pieces(f, each) { const fd = fs.openSync(f, 'r'), b = Buffer.alloc(1 << 20); try { for (let n; (n = fs.readSync(fd, b)); yield) each(b.subarray(0, n)); } finally { fs.closeSync(fd); } }
const GIT_OWN = /\r|(?<=\$Id): [0-9a-f]{40,64} (?=\$)/g, TAIL = 80; // `TAIL`: dài hơn một `$Id: … $` bị cắt đôi ở cuối quãng đọc
/** Như `sum` nhưng bỏ qua những gì chính git đổi khi dựng lại file: kiểu xuống dòng, mã nó điền vào `$Id$`, thứ tự byte của UTF-16 (có BOM). `exact`: file nhị phân (có byte 0) thì so đúng từng byte, vì `* text` khiến git lược cả `\r` trong ảnh. Không phải file thường thì rỗng. @param {string} f @param {boolean} [exact] @returns {Generator<void, string>} */
export function* gist(f, exact = false) {
  if (!stat(f)?.isFile()) return '';
  const h = crypto.createHash('sha256'), raw = crypto.createHash('sha256');
  let rest = '', bom = -1, bin = false;
  yield* pieces(f, (b) => {
    if (bom < 0) bom = b.length > 1 ? b.readUInt16BE() : 0;
    const wide = bom === 0xfeff || bom === 0xfffe;
    raw.update(b); bin ||= exact && !wide && b.includes(0);
    if (bom === 0xfeff) b.subarray(0, b.length & ~1).swap16();
    const as = wide ? 'utf16le' : 'latin1', s = (rest + b.toString(as)).replace(GIT_OWN, '');
    rest = s.slice(-TAIL); h.update(s.slice(0, -TAIL), 'utf16le');
  });
  return bin ? raw.digest('hex') : h.update(rest, 'utf16le').digest('hex');
}
/** Chạy hết `g`, cứ 20 mili giây lại nhường cho việc khác của daemon. @template T @param {Generator<void, T>} g @returns {Promise<T>} */
export async function gently(g) { for (let since = Date.now(); ;) { const r = g.next(); if (r.done) return r.value; if (Date.now() - since > 20) { await new Promise((ok) => setImmediate(ok)); since = Date.now(); } } }
/** File ở đó không còn là file đã xem lúc có `was`. @param {fs.BigIntStats|undefined} st @param {fs.BigIntStats|null} was */
export const changed = (st, was) => !st || !was || st.ino !== was.ino || st.size !== was.size || st.mtimeNs !== was.mtimeNs;
const heldAt = (/** @type {{bag: string}} */ n, /** @type {string} */ at) => path.join(n.bag, 'old', at);

/** File chạy được, theo chủ của nó. Windows không có quyền này, symlink thì không tính. */
const runs = (/** @type {fs.BigIntStats|undefined} */ st) => !WIN && !!st?.isFile() && !!(Number(st.mode) & 0o100);
/** Mọi file của lần tráo ghi ở `n` đã đúng chỗ, đúng nội dung, đúng quyền chạy: daemon chết ngay trước khi kịp ghi là đã xong. @param {Note} n */
export function whole(n) {
  const back = standing(), at = (/** @type {string} */ rel) => stat(path.join(n.root, rel));
  try {
    return n.jobs.every((j) => {
      const st = at(j.at);
      if (!j.sum) return !st || st.isDirectory() || n.jobs.some((k) => k.sum && fold(k.at) === fold(j.at) && at(k.at)?.ino === st.ino); // chỗ đó nay là thư mục, hay là file mới mà tên chỉ khác hoa thường
      const g = sum(enter(n.root, j.at)); let r; while (!(r = g.next()).done);
      return r.value === j.sum && (j.x === undefined || runs(st) === j.x);
    });
  } catch { return false; } finally { back(); }
}

/**
 * Xem lại file cũ của lần tráo đã đặt đủ: cái nào không còn đúng byte lúc so với git thì thêm vào `keep`. Một chương trình đang giữ nó mở vẫn ghi vào được sau khi nó bị dời đi. So mã băm chứ không so cỡ và giờ sửa:
 * ghi qua `mmap`, hay ghi cùng cỡ rồi đặt lại giờ, thì hai thứ đó như cũ. Trả true khi có thêm. @param {Note} n @returns {Generator<void, boolean>}
 */
export function* late(n) {
  const keep = new Set(n.keep), had = keep.size;
  for (const j of n.jobs) {
    if (!j.was || keep.has(j.at)) continue; // không có `was`: sổ của bản DeskPocket cũ
    const f = heldAt(n, j.at);
    let now = ''; try { if (!stat(f)) continue; now = yield* sum(f); } catch {} // không đọc được thì cũng giữ
    if (now !== j.was) keep.add(j.at);
  }
  n.keep = [...keep];
  return keep.size > had;
}
/** Dời các file `keep` của lần tráo đã xong từ `bag` sang `kept`, chạy lại mấy lần cũng được. Dừng sau mỗi file để người gọi nhường được. @param {Note} n @returns {Generator<void, void>} */
export function* stow({ bag, keep = [], kept = '' }) {
  for (const at of keep) {
    const from = heldAt({ bag }, at), to = path.join(kept, at), st = stat(from);
    if (!st) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
    if (!WIN && st.isFile() && st.nlink === 1n) fs.chmodSync(from, runs(st) ? 0o700 : 0o600);
    try { fs.renameSync(from, to); } catch (/** @type {any} */ e) {
      if (e.code !== 'EXDEV') throw e; // repo ở ổ khác
      if (st.isSymbolicLink()) { if (!stat(to)) fs.symlinkSync(fs.readlinkSync(from), to); } else { fs.copyFileSync(from, to + '.tmp'); fs.renameSync(to + '.tmp', to); }
      fs.unlinkSync(from);
    }
    yield;
  }
}

/**
 * Trả thư mục chính về như trước lần tráo ghi ở `n`, chạy lại mấy lần cũng được. Không đụng thứ mà người khác đã sửa hay đặt vào từ lúc đó: file mới chỉ bị bỏ khi còn đúng nội dung đã đặt.
 * Trả false khi còn file cũ chưa về được chỗ (chỗ đó nay có file khác). @param {Note} n @param {Set<string>} [placed] vừa đặt những file nào, khi biết chắc
 */
export function mend(n, placed) {
  const back = standing(), has = (/** @type {string} */ rel) => stat(path.join(n.root, rel));
  let ok = true;
  const each = (/** @type {Note['jobs']} */ l, /** @type {(j: Note['jobs'][0]) => void} */ f) => { for (const j of l) try { f(j); } catch (e) { ok = false; console.error('Chưa trả lại được', j.at, e); } };
  try {
    each(n.jobs, (j) => {
      if (!j.sum || placed && !placed.has(j.at) || j.old && !stat(heldAt(n, j.at)) || !has(j.at)) return;
      const f = enter(n.root, j.at);
      const g = sum(f); let r; while (!(r = g.next()).done);
      if (r.value === j.sum) fs.unlinkSync(f);
    });
    for (const d of n.made.toReversed()) try { fs.rmdirSync(enter(n.root, d)); } catch {}
    for (const [d, mode] of n.dirs) try { if (!has(d)) fs.mkdirSync(enter(n.root, d), { mode }); } catch {} // hỏng thì dòng dưới báo
    each(n.jobs, (j) => {
      if (!j.old || !stat(heldAt(n, j.at))) return;
      const f = enter(n.root, j.at);
      if (stat(f)) throw new Error('Đã có file khác ở đó');
      fs.renameSync(heldAt(n, j.at), f);
    });
  } finally { back(); }
  return ok;
}

/**
 * Tráo các file `jobs` vào `root`: dời hết file cũ sang `bag`, rồi đặt file mới từ `stage`. Lỗi thì trả lại. Trước khi đụng tới file đầu tiên thì đưa sổ cho `log` ghi xuống đĩa.
 * Cứ 20 mili giây lại nhường cho việc khác của daemon một lần; người gọi giữ khóa thư mục nên không card nào chen vào.
 * @param {{root: string, own: string, stage: string, jobs: Job[], bag: string, log: (n: Note) => void}} o `root`: đường dẫn thật · `bag`: cùng ổ với `root`
 */
export async function swap({ root, own, stage, jobs, bag, log }) {
  const back = standing(), has = (/** @type {string} */ rel) => stat(path.join(root, rel)), placed = /** @type {Set<string>} */ (new Set()), dirs = /** @type {Map<string, number>} */ (new Map()), made = /** @type {Set<string>} */ (new Set()), wipe = /** @type {Map<string, string[]>} */ (new Map());
  const keepDir = (/** @type {string} */ d) => { const st = has(d); if (st?.isDirectory()) dirs.set(d, Number(st.mode) & 0o777); };
  /** `d` và mọi thư mục bên trong, trong trước. @param {string} d @returns {string[]} */
  const inside = (d) => { keepDir(d); return [...fs.readdirSync(path.join(root, d)).map((n) => join(d, n)).filter((x) => has(x)?.isDirectory()).flatMap(inside), d]; };
  /** @type {Note} */ const n = { root, own, bag, jobs: [], dirs: [], made: [] };
  let now = '', since = Date.now(), begun = false;
  const breathe = async () => { if (Date.now() - since < 20) return; back(); await new Promise((r) => setImmediate(r)); since = Date.now(); };
  try {
    for (const j of jobs) {
      now = j.at;
      let hash = null;
      if (j.put) for (const g = sum(path.join(stage, j.p)); hash === null; await breathe()) { const r = g.next(); if (r.done) hash = r.value; }
      if (hash === '') throw new Error('Git không dựng file này');
      n.jobs.push({ at: j.at, old: !!j.st, was: j.was, sum: hash, ...(j.put && { x: runs(j.keep && j.st?.isFile() ? j.st : stat(path.join(stage, j.p))) }) });
      if (!j.put) above(j.at).forEach(keepDir);
      else { above(j.at).forEach((d) => { if (!has(d)?.isDirectory()) made.add(d); }); if (has(j.at)?.isDirectory()) wipe.set(j.at, inside(j.at)); }
      await breathe();
    }
    n.dirs = [...dirs]; n.made = [...made].sort(); // ngoài trước, trong sau
    log(n); begun = true;
    for (const j of jobs) {
      if (!j.st) continue;
      const held = heldAt(n, now = j.at);
      fs.mkdirSync(path.dirname(held), { recursive: true });
      fs.renameSync(enter(root, j.at), held);
      const st = stat(held); // xem sau khi dời: không còn khe nào giữa lần xem và lần thay
      if (changed(st, j.st)) throw new Error('File vừa đổi');
      if (j.was !== undefined) for (const g = sum(held); ; await breathe()) { const r = g.next(); if (!r.done) continue; if (r.value !== j.was) throw new Error('File vừa đổi'); break; } // ghi qua `mmap`, hay ghi cùng cỡ rồi đặt lại giờ sửa: inode, cỡ, giờ đều như cũ
      if (!j.put) for (const d of above(j.at).reverse()) try { fs.rmdirSync(enter(root, d)); } catch { break; } // thư mục rỗng thì git cũng xóa
      await breathe();
    }
    for (const j of jobs) {
      if (!j.put) continue;
      now = j.at;
      for (const d of wipe.get(j.at) ?? []) if (has(d)) fs.rmdirSync(enter(root, d)); // chỉ còn thư mục rỗng; ai vừa đặt gì vào thì hỏng ở đây
      for (const d of above(j.at)) try { fs.mkdirSync(enter(root, d)); } catch (/** @type {any} */ e) { if (e.code !== 'EEXIST') throw e; }
      const from = path.join(stage, j.p), link = stat(from)?.isSymbolicLink() && fs.readlinkSync(from);
      if (!WIN && !link && j.keep && j.st) fs.chmodSync(from, Number(j.st.mode) & 0o777);
      const f = enter(root, j.at);
      // không cách nào ở đây ghi đè: ai vừa tạo file ở đó thì hỏng, và trả lại
      if (link) fs.symlinkSync(link, f); else place(from, f, path.join(bag, 'new'));
      placed.add(j.at);
      await breathe();
    }
  } catch (err) {
    back();
    throw new NoSwap(now, err, begun && !mend(n, placed) ? path.join(bag, 'old') : null);
  } finally { back(); }
}
/** Đặt `from` vào `f` một lần là đủ cả file: daemon chết lúc đang chép thì chỉ dở ở `tmp`. @param {string} from @param {string} f @param {string} tmp cùng ổ với `f` */
function place(from, f, tmp) {
  const link = (/** @type {string} */ x) => { try { fs.linkSync(x, f); return true; } catch (/** @type {any} */ e) { if (e.code === 'EEXIST') throw e; return false; } };
  if (link(from)) return;
  fs.copyFileSync(from, tmp); // khác ổ
  if (!link(tmp)) try { fs.copyFileSync(tmp, f, fs.constants.COPYFILE_EXCL); } catch (/** @type {any} */ e) { if (e.code !== 'EEXIST') try { fs.unlinkSync(f); } catch {} throw e; } // ponytail: ổ không có liên kết cứng (exFAT): chết đúng lúc chép thì sót một file cụt
  fs.unlinkSync(tmp);
}
