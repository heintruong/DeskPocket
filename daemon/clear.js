// @ts-check
// Dọn bản riêng: xóa một bản, và xóa chỗ giữ bản cũ của nó. Không byte nào người dùng hay agent viết được mất mà chưa nằm trên một nhánh, hoặc chưa được người dùng bấm xóa sau khi thấy tên.
// Mọi lệnh `git` đi qua `git()` của daemon/apart.js. Luật: docs/ARCHITECTURE.md mục 7, điểm 25; bảng ca: docs/plans/2026-12-29-worktree.md, giai đoạn 4.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { above, blob, fold, gently, gist, goodPath } from './bring.js';
import { WIN, below, readPlain, realpath } from './paths.js';
import { alive, removing, startedAt } from './rundir.js';
import { sameFolder } from './security.js';

/** Tên mà daemon đặt cho bản riêng (`build` của daemon/apart.js). Thứ khác trong `~/.deskpocket-wt` là của người dùng: không liệt kê, không đụng. */
const OWN = /^[a-z0-9][a-z0-9-]{0,23}-[0-9a-f]{6}$/, HEX = /^[0-9a-f]{40,64}$/;
const MID = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_LOG', 'rebase-merge', 'rebase-apply', 'sequencer', 'MERGE_AUTOSTASH']; // việc dở của git: commit mà nó đang giữ có thể chưa nằm trên nhánh nào
const MID_REF = ['CHERRY_PICK_HEAD', 'REVERT_HEAD', 'MERGE_AUTOSTASH']; // trong số đó, những thứ là ref: kho `reftable` không có file cho chúng
const DEEP = 20_000; // số thư mục tối đa đi qua để tìm repo git ở chỗ bị bỏ qua, mỗi bản riêng. Quá thì trang nói là chưa xem hết
const REMOVE_MS = 600_000; // riêng cho lần xóa: `node_modules` lớn trên Windows. Dừng giữa chừng thì còn một bản xóa dở
const SAVED_AS = { GIT_AUTHOR_NAME: 'DeskPocket', GIT_AUTHOR_EMAIL: 'deskpocket@localhost' };
const isOwn = (/** @type {any} */ x) => typeof x === 'string' && OWN.test(x); // tên từ trang: mảng một phần tử cũng lọt `OWN.test`
const exists = (/** @type {string} */ p) => !!fs.lstatSync(p, { throwIfNoEntry: false });
const utf8 = (/** @type {string} */ s) => Buffer.from(s, 'latin1').toString(), slash = (/** @type {string} */ p) => WIN ? p.replaceAll('\\', '/') : p, zed = (/** @type {string[]} */ l) => Buffer.from(l.map((p) => p + '\0').join(''), 'latin1'), rmdir = (/** @type {string} */ d) => { try { fs.rmdirSync(d); } catch {} }; // `rmdir` không xóa được thư mục có gì bên trong · `slash`: git trên Windows chỉ nhận ra worktree khi đường dẫn trong file `gitdir` viết bằng `/`

/**
 * Điều cần để làm nốt một lần xóa, ghi trước khi dời nhánh nào: `git`: chỗ repo ghi về bản riêng · `commit`: nơi mọi nội dung của nó đã nằm · `ref`: nhánh giữ commit đó, `was`: chỗ của nhánh ấy trước khi dời · `also`: nhánh giữ những commit chỉ còn trong nhật ký của nó
 * `act`: `git worktree remove` đang chạy: từ lúc nào, PID, `born`: giờ khởi động mà hệ điều hành trả về cho PID đó. Daemon chết thì nó vẫn chạy tiếp, và lần mở sau phải biết
 * @typedef {{git: string, commit: string, ref: string, was?: string, also?: string, act?: {at: number, pid?: number, born?: number}}} Leaving
 * @typedef {{commit: string, hidden: string[], odd: [string, string][], staged: string[]}} Book sổ của lần xóa đầu, cho những lần bấm lại. `hidden`: thứ bị git bỏ qua, đã báo là sẽ mất · `odd`: file mà bản trên đĩa khác bản trong commit theo cách git coi là một (kiểu xuống dòng) → `Kind` của bản trên đĩa · `staged`: nội dung nằm trong index lúc đó mà không có ở commit
 * @typedef {{times: number, size: number, at: string}} Shelf
 * @typedef {{own: string, repo: string|null, at: number, state: 'ok'|'rest'|'lost'|'gone'|'aside', branch: string|null, left: number, nested: string[], hidden: {files: string[], more: number}, repos: {files: string[], more: number}, cut: boolean, seen: string, old: Shelf|null, no?: string}} Row
 * `state`: dùng được · đã xóa dở · repo không còn ghi nhận nó nên không cất phần đã làm vào nhánh được · chỉ còn chỗ giữ bản cũ · Windows: đang nằm tạm ở `.xoa-…` (`probe`). `left`: số file chưa đưa về, -1 là không đếm được · `hidden`: file bị git bỏ qua, sẽ mất · `repos`: repo git độc lập nằm trong đó, `cut`: chưa xem hết · `seen`: mã của danh sách đó
 */

/** @param {any} k các hàm bên trong của `createApart` */
export function createClear({ root, ms, PLAIN, MAX_INDEX, No, off, git, vet, where, stand, still, refsAt, snap, genuine, entries, line, ours, noted, note, tag, drop, learn, stuck, broken, swapping, shelf, SHARED }) {
  /** @type {Set<string>} */ const going = new Set(); // bản riêng đang được xóa
  /** @type {Map<string, Set<string>>} */ const told = new Map(); // mã → các file bị bỏ qua mà một trang đã thấy
  const dirOf = (/** @type {any} */ own) => { const dir = path.join(root, isOwn(own) ? own : '\0'); if (![root, dir].every(sameFolder)) throw new No('apart-gone'); return dir; };
  const names = () => { try { return sameFolder(root) ? fs.readdirSync(root) : []; } catch { return []; } };
  const tagged = (/** @type {string} */ dir) => { try { return noted(dir); } catch { return null; } };
  /** @returns {Leaving|null} */
  const leavingOf = (/** @type {any} */ t) => { const l = t?.leaving; return l && HEX.test(l.commit) && typeof l.ref === 'string' && l.ref.startsWith('refs/heads/') && (l.was === undefined || HEX.test(l.was)) && typeof l.git === 'string' && path.isAbsolute(l.git) ? l : null; };
  const seenOf = (/** @type {string[]} */ l) => { const id = crypto.createHash('sha256').update(l.join('\0')).digest('hex').slice(0, 16); told.set(id, new Set(l)); return id; };
  const deep = (/** @type {{repos: string[], cut: boolean}} */ { repos, cut }) => [...repos.map((p) => 'repo:/' + p), ...(cut ? ['repo:?'] : [])]; // cùng tập với file bị bỏ qua: không đường dẫn tương đối nào có dạng này
  /** Repo git độc lập ở những chỗ bị git bỏ qua: xóa là mất cả lịch sử của nó, mà git chỉ nêu tên thư mục ngoài cùng. Đi từ ngoài vào, không theo symlink. @param {string} dir @param {string[]} hidden */
  async function buried(dir, hidden) {
    const todo = hidden.filter((p) => p.endsWith('/') && !fs.lstatSync(path.join(dir, p.slice(0, -1)), { throwIfNoEntry: false })?.isSymbolicLink()), repos = /** @type {string[]} */ ([]); let n = 0, blind = false;
    for (; n < todo.length && n < DEEP; n++) {
      const l = await fs.promises.readdir(path.join(dir, todo[n]), { withFileTypes: true }).catch((e) => { blind ||= e.code !== 'ENOENT'; return []; }), has = new Set(l.map((d) => d.name));
      if (has.has('.git') || ['HEAD', 'objects', 'refs'].every((f) => has.has(f))) repos.push(todo[n]); // có tên nó rồi thì không cần đi sâu hơn
      else for (const d of l) if (d.isDirectory()) todo.push(todo[n] + d.name + '/');
    }
    return { repos: repos.sort(), cut: blind || n < todo.length };
  }
  const scar = (/** @type {string} */ dir) => path.join(root, '.do-' + path.basename(dir));
  // Thứ tự ghi: sổ ở tên tạm, `leaving` vào mốc, rồi sổ mới mang tên thật; bỏ một lần xóa chưa đụng gì thì ngược lại. Nên `.do-…` còn đó mà `leaving` không đọc được thì chắc chắn là hỏng: có thể đã mất file, không được coi là lần xóa đầu
  const jot = (/** @type {string} */ dir, /** @type {Book} */ b) => fs.writeFileSync(scar(dir) + '.tmp', JSON.stringify(b), { mode: 0o600, flush: true }), seal = (/** @type {string} */ dir) => fs.renameSync(scar(dir) + '.tmp', scar(dir)), unseal = (/** @type {string} */ dir) => { if (exists(scar(dir))) fs.renameSync(scar(dir), scar(dir) + '.tmp'); };
  const wipe = (/** @type {string} */ dir) => { for (const p of [scar(dir), scar(dir) + '.tmp']) fs.rmSync(p, { force: true }); };
  const lost = (/** @type {string} */ dir) => { const t = tagged(dir); return !leavingOf(t) && (!!t?.leaving || exists(scar(dir))); };
  /** Mất sổ thì coi như chưa báo gì: chỉ từ chối nhiều hơn. @param {string} dir @param {Leaving} l @returns {Book} */
  const book = (dir, l) => { const text = (/** @type {any} */ x) => typeof x === 'string'; for (const p of [scar(dir), scar(dir) + '.tmp']) try { const b = JSON.parse(readPlain(p, MAX_INDEX)?.toString('utf8') ?? ''); if (b.commit === l.commit && [...b.hidden, ...b.staged, ...b.odd.flat()].every(text) && b.odd.every((/** @type {any} */ o) => o.length === 2)) return b; } catch {} return { commit: l.commit, hidden: [], odd: [], staged: [] }; };
  /** Thứ trong `hidden` còn ở đó và vẫn là thứ đã báo: git ghi `/` ở cuối tên thư mục, và trên Windows cả tên junction. Đổi loại thì là thứ mới. @param {string} dir @param {string[]} hidden */
  const there = (dir, hidden) => hidden.filter((p) => { const st = fs.lstatSync(path.join(dir, p.replace(/\/$/, '')), { throwIfNoEntry: false }); return st && (st.isDirectory() || WIN && st.isSymbolicLink() && p.endsWith('/')) === p.endsWith('/'); });
  /** `git worktree remove` của `l` còn chạy, có khi từ một daemon đã chết. Không kịp ghi PID, hay Windows không trả lời, thì không biết: coi là còn, trong thời gian dài nhất nó được phép chạy. @param {string} own @param {Leaving|null} l */
  const busy = async (own, l) => { if (!l?.act) return false; const { at, pid, born } = l.act, asked = WIN ? await removing(own) : null; if (asked !== null) return asked; if (WIN || !pid) return Date.now() - at < REMOVE_MS; if (!alive(pid)) return false; const now = await startedAt(pid); return !now || (born ? Math.abs(now - born) <= 1000 : now <= at + 5000); }; // khác đi: PID đã về tay chương trình khác. Có `born` thì không dựa vào đồng hồ của máy, nó có thể vừa được chỉnh; lệch một giây vì `ps` ở Linux làm tròn
  /** Windows: bản riêng còn nằm ở `.xoa-…` vì lần thử đổi tên không trả về được (`probe`), hay daemon chết đúng lúc đó. */
  const back = () => { for (const n of names()) { const own = /^\.xoa-(.+)$/.exec(n)?.[1]; if (isOwn(own) && !going.has(own) && !exists(path.join(root, own)) && sameFolder(path.join(root, n))) try { fs.renameSync(path.join(root, n), path.join(root, own)); } catch {} } };

  /** Chỗ giữ bản cũ của `own`: số lần, dung lượng. @param {string} own @returns {Promise<Shelf|null>} */
  async function weigh(own) {
    const at = shelf(own);
    if (!sameFolder(at)) return null;
    let times = 0, size = 0;
    for (const f of await fs.promises.readdir(at, { recursive: true, withFileTypes: true }).catch((e) => { if (e.code === 'ENOENT') return []; throw e; })) { // vừa được trang khác xóa
      if (f.parentPath === at && f.isDirectory()) times++; // Finder bỏ `.DS_Store` vào đó khi người dùng mở ra xem
      if (!f.isDirectory()) size += (await fs.promises.lstat(path.join(f.parentPath, f.name)).catch(() => null))?.size ?? 0;
    }
    return times ? { times, size, at } : null;
  }

  /** `vet` cho bản riêng `dir`, và chắc nó là của repo đã tách ra nó: `.git` ở đó agent sửa được, mà phần đã làm phải vào đúng repo của người dùng. @param {string} dir @param {any} t @param {number} end */
  async function enter(dir, t, end) {
    const kho = await vet(dir, end);
    const home = () => { try { return where(t.repo).known; } catch { return null; } }; // thư mục đã tạo ra nó có thể không còn mà repo vẫn còn: nó là một worktree khác, đã gỡ. Khi đó so với kho nhớ lúc tạo
    if (path.dirname(kho.gitDir) === path.join(kho.main, 'worktrees') && (!t?.repo || t.kho === kho.known || home() === kho.known)) return kho;
    drop(kho.hold); throw new No('apart-other');
  }
  /** Worktree khác của cùng repo nằm bên trong `dir`, kể cả ở chỗ git bỏ qua: `.claude/worktrees/…` do Claude Code tạo. @param {string} main @param {string} dir @returns {string[]} */
  const inner = (main, dir) => {
    const at = path.join(main, 'worktrees'); let l = /** @type {string[]} */ ([]); try { l = fs.readdirSync(at); } catch {}
    return l.flatMap((n) => { try { const d = realpath(path.dirname(path.resolve(at, n, line(at, n, 'gitdir') ?? ''))); return d !== dir && below(d, dir) ? [path.relative(dir, d).replaceAll('\\', '/') + '/'] : []; } catch { return []; } });
  };
  /** Git còn giữ gì chỉ có ở bản riêng này: việc dở, hay ref `refs/worktree/…`. @param {string} dir @param {any} kho @param {number} end */
  async function midway(dir, { gitDir, look }, end) {
    if (MID.some((f) => exists(path.join(gitDir, f)))) return true;
    const ask = (/** @type {string[]} */ ...a) => git(dir, [...PLAIN, ...a], end, { pin: look }), r = await ask('for-each-ref', '--format=%(refname)', 'refs/worktree/', 'refs/bisect/', 'refs/rewritten/');
    if (r.code || r.out) return true;
    if (exists(path.join(gitDir, 'reftable'))) for (const n of MID_REF) if (!(await ask('rev-parse', '-q', '--verify', n)).code) return true;
    return false;
  }
  /** Bản riêng chưa từng đứng ở commit nào khác `start`: một commit rồi `reset` thì chỉ còn trong nhật ký này. Không có nhật ký (kho `reftable` cất chỗ khác, `core.logAllRefUpdates=false`) thì coi như không biết. @param {string} gitDir @param {string} start */
  const fresh = (gitDir, start) => { const l = [...(readPlain(path.join(gitDir, 'logs', 'HEAD'), MAX_INDEX)?.toString('latin1') ?? '').matchAll(/^[0-9a-f]+ ([0-9a-f]+)/gm)]; return !!l.length && l.every((m) => m[1] === start); };

  /** Index riêng trong `hold` và cách chạy git với nó. `old`: bản chép index của bản riêng, rỗng khi không có. @param {string} dir @param {any} kho @param {number} end @param {boolean} keep */
  function bench(dir, { gitDir, known, hold, look }, end, keep) {
    const index = path.join(hold, 'dia'), had = readPlain(path.join(gitDir, 'index'), MAX_INDEX), old = had ? path.join(hold, 'dia-cu') : '', write = keep ? [hold, path.join(known, 'objects')] : [hold];
    if (had) fs.writeFileSync(old, had);
    const run = async (/** @type {string[]} */ args, /** @type {{input?: string|Buffer, at?: string, ok?: number[], more?: object}} */ { input, at = index, ok = [0], more } = {}) => {
      const r = await git(dir, [...PLAIN, ...args], end, { pin: { ...look, GIT_INDEX_FILE: at, ...more }, write, input });
      if (!ok.includes(r.code) || /could not open directory/.test(r.err)) { console.error('git', args[0], 'hỏng khi xét bản riêng để xóa:', r.err); throw new No('apart-fail'); } // thư mục không đọc được thì git chỉ cảnh báo
      return r;
    };
    const list = (/** @type {{raw: Buffer}} */ r) => r.raw.toString('latin1').split('\0').filter(Boolean); // latin1: tên không phải UTF-8 vẫn đi về nguyên vẹn
    const stage = async (/** @type {string} */ at) => list(await run(['ls-files', '-z', '--stage'], { at })).map((l) => { const [, mode, oid, n, p] = /^(\d+) (\w+) (\d)\t(.*)$/s.exec(l) ?? []; return { mode, oid, n, p }; });
    const update = (/** @type {string[]} */ paths, /** @type {string[]} */ ...how) => paths.length ? run(['update-index', ...how, '-z', '--stdin'], { input: zed(paths) }) : null;
    return { index, old, run, list, stage, update };
  }
  /** Kho của các submodule mà bản riêng từng lấy về: có commit riêng, có thể chưa đẩy đi đâu. @param {string} gitDir */
  const mods = (gitDir) => { try { return fs.readdirSync(path.join(gitDir, 'modules')).map((n) => n + '/'); } catch { return []; } };
  const put = (/** @type {{n: string, mode: string, oid: string}} */ f) => f.n === '0' && f.mode !== '160000' && !/^0+$/.test(f.oid); // mục của index có nội dung

  /**
   * Bản riêng đúng như trên đĩa lúc này, trong một index dựng mới từ `HEAD`. Không dùng index của nó: cờ `assume-unchanged`, giờ sửa giả ở đó giấu được file đã đổi, với cả `git worktree remove`.
   * `keep`: ghi nội dung vào kho, để commit được. @param {string} dir @param {any} kho @param {number} end @param {boolean} keep
   */
  async function disk(dir, kho, end, keep) {
    const { gitDir, main } = kho;
    if (keep) still(main, ['objects']);
    const { index, old, run, list, stage, update } = bench(dir, kho, end, keep);
    const head = (await run(['rev-parse', '-q', '--verify', 'HEAD^{commit}'])).out.trim(), ref = (await run(['symbolic-ref', '-q', 'HEAD'], { ok: [0, 1] })).out.trim() || null;
    await run(['read-tree', head]);
    const inHead = await stage(index), subs = new Set(inHead.filter((f) => f.mode === '160000').map((f) => f.p)), names = new Set(inHead.map((f) => f.p));
    const was = old ? await stage(old) : [], hush = new Set(old ? list(await run(['ls-files', '-z', '-t'], { at: old })).filter((l) => l[0] === 'S').map((l) => l.slice(2)) : []);
    const on = (/** @type {string} */ p) => { const n = utf8(p); return goodPath(n) && !above(n).some((d) => fs.lstatSync(path.join(dir, d), { throwIfNoEntry: false })?.isSymbolicLink()) ? fs.lstatSync(path.join(dir, n), { throwIfNoEntry: false }) : undefined; };
    await update([...hush].filter((p) => names.has(p) && !on(p)), '--skip-worktree'); // để git còn đọc `.gitignore`, `.gitattributes` ở đó: nó lấy bản trong index
    const others = list(await run(['ls-files', '-z', '--others', '--exclude-standard'])), nested = others.filter((p) => p.endsWith('/')).map(utf8);
    const seen = list(await run(['diff-files', '-z', '--name-status', '--no-renames', '--ignore-submodules=all'])), gone = [], todo = others.filter((p) => !p.endsWith('/'));
    for (let i = 0; i + 1 < seen.length; i += 2) { const p = seen[i + 1]; if (seen[i] !== 'D') todo.push(p); else if (!subs.has(p) && !hush.has(p)) gone.push(p); } // `hush`: sparse-checkout không đặt nó ra đĩa, chứ không ai xóa
    for (const f of was) if (!names.has(f.p) && f.mode !== '160000') try { const st = on(f.p); if (st && !st.isDirectory()) todo.push(f.p); } catch {} // thêm bằng `git add -f`: git đang bỏ qua nó nên `others` không có
    await update(gone, '--force-remove');
    await update(todo, ...(keep ? [] : ['--info-only']), '--add', '--remove', '--replace');
    const now = await stage(index), hidden = list(await run(['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory', '--no-empty-directory'])).map(utf8).sort();
    for (const p of [...subs, ...was.filter((f) => f.mode === '160000').map((f) => f.p)]) try { if (goodPath(utf8(p)) && fs.readdirSync(path.join(dir, utf8(p))).length) nested.push(utf8(p) + '/'); } catch {} // submodule đã lấy về: có commit riêng, có thể chưa đẩy đi đâu
    nested.push(...mods(gitDir), ...inner(main, dir));
    const kept = new Set(now.map((f) => f.oid)), have = new Set(inHead.map((f) => f.oid)), staged = was.filter((f) => put(f) && !kept.has(f.oid)), added = staged.filter((f) => !have.has(f.oid)); // đã `git add` mà nay trên đĩa là bản khác
    const same = (await run(['diff-index', '--cached', '--quiet', head], { ok: [0, 1] })).code === 0;
    return { index, head, ref, now, added, staged: staged.map((f) => f.oid), same, hidden, nested: [...new Set(nested)], run };
  }

  /**
   * Như `disk`, cho một bản đã xóa dở: phần đã làm nằm trọn ở `l.commit`, nên từ đây không commit gì nữa, chỉ xét thứ còn trên đĩa. File vắng mặt không nói lên điều gì: lần trước gỡ, git cũ còn đang xóa, hay người dùng xóa;
   * luật bỏ qua cũng có thể đã mất cùng `.gitignore`, nên lấy danh sách ở sổ. `top`: commit mà bản riêng đang đứng, `stray` sẽ giữ nó: nhờ vậy `git reset` ở đó đưa index về được một trạng thái đã biết. @param {string} dir @param {any} kho @param {number} end @param {Leaving} l
   */
  async function rest(dir, kho, end, l) {
    const { index, old, run, stage } = bench(dir, kho, end, false), b = book(dir, l);
    await run(['read-tree', l.commit]);
    const now = await stage(index), known = new Set([...now.map((f) => f.oid), ...b.staged]);
    let top = (await run(['rev-parse', '-q', '--verify', 'HEAD^{commit}'], { ok: [0, 1, 128] })).out.trim();
    if (top === l.commit || !HEX.test(top) || (await genuine(dir, [top], end, kho.look, true)).get(top)?.type !== 'commit') top = '';
    if (top) { const at = path.join(kho.hold, 'dia-dang-dung'); await run(['read-tree', top], { at }); for (const f of await stage(at)) known.add(f.oid); }
    const late = (old ? await stage(old) : []).filter((f) => put(f) && !known.has(f.oid)).map((f) => utf8(f.p)); // `git add` sau đó: có khi chỉ còn ở index
    return { index, head: l.commit, now, hidden: there(dir, b.hidden), nested: [...new Set([...mods(kho.gitDir), ...inner(kho.main, dir)])], run, was: new Map(b.odd), late, top };
  }

  /**
   * Mỗi file trên đĩa phải đúng byte với bản trong index, hay nằm trong `hidden`. Đi bằng Node chứ không hỏi git: thứ git không thấy thì `git worktree remove` cũng xóa mà không nói. → `found`: những file của index có trên đĩa, `odd`: xem `Book`
   * `x.was`: bản đã xóa dở. Khi đó loại file và quyền chạy cũng phải đúng, vì không commit nào ghi lại chúng nữa.
   * @param {string} dir @param {any} kho @param {{now: {p: string, mode: string, oid: string}[], hidden: string[], was?: Map<string, string>, late?: string[]}} x @param {number} end @returns {Promise<{found: Set<string>, odd: [string, string][]}>}
   */
  async function matched(dir, { hold, look }, x, end) {
    const flat = (/** @type {string} */ s) => s.normalize(), skip = new Set(x.hidden.map((p) => flat(p.replace(/\/$/, ''))));
    const files = x.now.filter((f) => f.mode !== '160000').map((f) => ({ ...f, name: utf8(f.p) })), exact = new Map(files.map((f) => [flat(f.name), f])), loose = new Map(files.map((f) => [fold(f.name), f]));
    const stray = /** @type {string[]} */ ([]), odd = /** @type {{p: string, oid: string}[]} */ ([]), found = /** @type {Set<string>} */ (new Set()), kinds = /** @type {[string, string][]} */ ([]), late = [...(x.late ?? [])];
    const walk = function* (/** @type {string} */ at) {
      for (const d of fs.readdirSync(path.join(dir, at), { withFileTypes: true })) {
        const p = at ? at + '/' + d.name : d.name;
        if (p === '.git' || skip.has(flat(p))) continue;
        if (d.isDirectory()) { yield* /** @type {Generator<void>} */ (walk(p)); continue; }
        if (!d.isFile() && !d.isSymbolicLink()) continue; // ống, socket: không có byte nào
        const f = exact.get(flat(p)) ?? loose.get(fold(p));
        if (!f) { if (!x.was) stray.push(p); else if (d.name !== '.DS_Store') late.push(p.replace(/\/\.git(\/.*)?$/, '/')); continue; } // Finder đặt `.DS_Store` vào khi người dùng mở ra xem
        found.add(f.p);
        const file = path.join(dir, p), oid = yield* blob(file, f.oid.length === 40 ? 'sha1' : 'sha256'), kind = `${d.isSymbolicLink() ? '120000' : !WIN && fs.lstatSync(file).mode & 0o100 ? '100755' : '100644'} ${oid}`;
        if (kind !== `${f.mode} ${f.oid}`) { if (!x.was) kinds.push([f.p, kind]); else if (x.was.get(f.p) !== kind) late.push(p); }
        if (oid !== f.oid && !x.was) odd.push({ p, oid: f.oid });
      }
    };
    await gently(walk(''));
    if (late.length) throw new No('apart-new', [...new Set(late)]);
    if (stray.length) { console.error('Git không nhận những file này:', stray); throw new No('apart-lossy', stray); }
    if (odd.length) { // ponytail: khác hơn kiểu xuống dòng thì từ chối, kể cả khi bộ lọc của máy dựng lại được đúng byte (git-crypt cài ở mức máy trên Windows, Linux)
      const at = path.join(hold, 'noi-dung'); fs.mkdirSync(at);
      const good = await genuine(dir, odd.map((f) => f.oid), end, look, at), lossy = /** @type {string[]} */ ([]);
      await gently((function* () { for (const { p, oid } of odd) { const a = good.has(oid) && (yield* gist(path.join(dir, p), true)); if (!a || a !== (yield* gist(path.join(at, oid), true))) lossy.push(p); } })());
      if (lossy.length) throw new No('apart-lossy', lossy);
    }
    return { found, odd: kinds };
  }

  /** `commit` có đủ các file `files`, và từng cây, từng nội dung đọc lại từ kho đúng với mã của nó. Nội dung có sẵn ở `start` thì không đọc lại: bản riêng được dựng từ đó. @param {string} dir @param {string} commit @param {{p: string, oid: string}[]} files @param {string|undefined} start @param {number} end @param {any} look */
  async function sound(dir, commit, files, start, end, look) {
    const list = files.map((f) => ({ p: utf8(f.p), oid: f.oid })), dirs = new Set(list.flatMap((f) => above(f.p)));
    if (!list.every((f) => goodPath(f.p))) throw new No('apart-fail');
    const [got, from] = [await entries(dir, commit, dirs, end, look), start ? await entries(dir, start, dirs, end, look) : null];
    return !!got && list.every((f) => got.get(f.p) === f.oid) && await real(dir, list.filter((f) => from?.get(f.p) !== f.oid).map((f) => f.oid), end, look);
  }
  const real = async (/** @type {string} */ dir, /** @type {string[]} */ ids, /** @type {number} */ end, /** @type {any} */ look) => { if (!ids.length) return true; const good = await genuine(dir, ids, end, look); return ids.every((x) => good.get(x)?.type === 'blob'); };

  /** Đưa mọi thứ trên đĩa lên một nhánh. @param {string} dir @param {any} kho @param {Awaited<ReturnType<typeof disk>>} x @param {string|undefined} start @param {number} end @param {[string, string, string][]} made @param {(commit: string, ref: string, was?: string) => void} plan ghi sổ, gọi trước khi dời hay tạo nhánh */
  async function save(dir, kho, x, start, end, made, plan) {
    const { hold, look } = kho, own = path.basename(dir), subs = new Set(x.now.filter((f) => f.mode === '160000').map((f) => f.p));
    const make = async (/** @type {string} */ at, /** @type {string} */ parent, /** @type {string} */ words) => {
      const tree = (await x.run(['write-tree'], { at })).out.trim();
      return (await x.run(['commit-tree', tree, '-p', parent, '-m', words], { more: SAVED_AS })).out.trim();
    };
    let commit = x.head;
    if (x.added.length) {
      const at = path.join(hold, 'dia-them'), input = Buffer.from(x.added.map((f) => `${f.mode} ${f.oid}\t${f.p}\0`).join(''), 'latin1');
      if (!await real(dir, x.added.map((f) => f.oid), end, look)) throw new No('apart-mark');
      await x.run(['read-tree', x.head], { at });
      await x.run(['update-index', '--replace', '-z', '--index-info'], { at, input });
      commit = await make(at, commit, 'DeskPocket: phần đã git add ở bản riêng ' + own);
    }
    if (!x.same || commit !== x.head) commit = await make(x.index, commit, 'DeskPocket: phần chưa commit ở bản riêng ' + own);
    if (!await sound(dir, commit, x.now.filter((f) => !subs.has(f.p)), start, end, look)) { console.error('Nội dung trong kho của repo thiếu hay không đúng mã'); throw new No('apart-mark'); }
    const mine = x.ref?.startsWith('refs/heads/deskpocket/');
    if (x.ref?.startsWith('refs/heads/') && commit === x.head) return plan(commit, x.ref); // đã nằm trên nhánh đang đứng
    if (!mine) { await hang(dir, own, kho, commit, made, (ref) => plan(commit, ref)); return; } // `HEAD` rời nhánh, hay ở nhánh của người dùng: không đẩy nhánh đó đi
    const ref = /** @type {string} */ (x.ref);
    plan(commit, ref, x.head);
    if (!await move(dir, kho, ref, commit, x.head, made) || (await x.run(['rev-parse', '-q', '--verify', ref])).out.trim() !== commit) throw new No('apart-fail');
  }
  /** Dời `ref` từ `was` sang `commit`, và nhớ vào `made` để `undo` trả lại được. @param {string} dir thư mục có thật để git đứng @param {any} kho @param {string} ref @param {string} commit @param {string} was @param {[string, string, string][]} made */
  async function move(dir, { main, known, hold, act }, ref, commit, was, made) {
    still(main);
    const ok = (await git(dir, ['update-ref', '--no-deref', ref, commit, was], Date.now() + 10_000, { pin: act, write: refsAt(hold, known) })).code === 0;
    if (ok && commit !== was) made.push([ref, commit, was]);
    return ok;
  }
  /** `l.commit` phải nằm trên một nhánh trước khi gỡ tiếp: daemon có thể chết trước lúc dời nhánh, người dùng có thể đã xóa hay dời nó. Đỉnh nhánh phải đúng là commit đó: người dùng commit tiếp lên đó thì commit ấy có thể thiếu file, hay mang bản cũ còn trong index, nên phần đã làm có nhánh khác. → nhánh đó @param {string} at @param {string} own @param {any} kho @param {Leaving} l @param {number} end @param {[string, string, string][]} made @param {(ref: string) => void} plan */
  async function held(at, own, kho, l, end, made, plan) {
    const top = (await git(at, [...PLAIN, 'rev-parse', '-q', '--verify', l.ref], end, { pin: kho.look })).out.trim();
    if (top === l.commit || top && top === l.was && await move(at, kho, l.ref, l.commit, top, made)) return l.ref;
    return hang(at, own, kho, l.commit, made, plan);
  }
  /** Một nhánh mới giữ `commit`. @param {string} dir như ở `move` @param {string} own @param {any} kho @param {string} commit @param {[string, string, string][]} made @param {(ref: string) => void} plan @returns {Promise<string>} */
  async function hang(dir, own, kho, commit, made, plan) {
    for (let n = 1; n <= 50; n++) {
      const ref = `refs/heads/deskpocket/giu-${own}${n > 1 ? '-' + n : ''}`;
      plan(ref);
      if (!await move(dir, kho, ref, commit, '0'.repeat(commit.length), made)) continue;
      if ((await git(dir, [...PLAIN, 'rev-parse', '-q', '--verify', ref], Date.now() + 10_000, { pin: kho.look })).out.trim() !== commit) break;
      return ref;
    }
    throw new No('apart-fail');
  }
  /** Gỡ ref trong repo. git ghi lại cả `packed-refs` khi xóa ref, nên kho dựng ở đây không trỏ tới nó. Người gọi `drop(at)`. @param {any} kho */
  function shears({ main, known, hold }) {
    const at = stand(main, fs.readFileSync(path.join(hold, 'config')), SHARED.filter((/** @type {string} */ n) => n !== 'packed-refs')), d = WIN ? main : at;
    return { at, cut: async (/** @type {string} */ ref, /** @type {string} */ was) => { still(main); return (await git(hold, ['update-ref', '--no-deref', '-d', ref, was], Date.now() + 10_000, { undoing: true, pin: { GIT_DIR: d, GIT_COMMON_DIR: d }, write: refsAt(at, known) })).code === 0; } };
  }
  /** Chưa xóa được gì: mọi nhánh về như trước, nên `HEAD`, index và file của bản riêng lại khớp nhau. Nhánh mà ai đó vừa dời thì để yên. @param {string} dir @param {any} kho @param {[string, string, string][]} made */
  async function undo(dir, kho, made) {
    const { main, known, hold, act } = kho;
    for (const [ref, now, was] of made.reverse()) try {
      if (/^0+$/.test(was)) { const { at, cut } = shears(kho); try { if (!await cut(ref, now)) throw new Error('git không gỡ được'); } finally { drop(at); } continue; }
      still(main);
      const r = await git(dir, ['update-ref', '--no-deref', ref, was, now], Date.now() + 10_000, { undoing: true, pin: act, write: refsAt(hold, known) });
      if (r.code) throw new Error(r.err);
    } catch (e) { console.error('Chưa trả lại được nhánh', ref, e); }
  }
  /**
   * Commit chỉ còn trong nhật ký của bản riêng (`--amend`, `reset`, commit lúc `HEAD` rời): không nhánh, tag hay nhánh remote nào tới được. Nhật ký mất cùng bản riêng, nên cho chúng một nhánh.
   * @param {string} dir @param {any} kho @param {{head: string, top?: string, run: (a: string[], o?: any) => Promise<any>}} x @param {number} end @param {[string, string, string][]} made @param {(ref: string) => void} plan
   */
  async function stray(dir, kho, x, end, made, plan) {
    const { gitDir, look } = kho, log = exists(path.join(gitDir, 'reftable')) ? (await x.run(['log', '-g', '--format=%H', 'HEAD'], { ok: [0, 128] })).out : (readPlain(path.join(gitDir, 'logs', 'HEAD'), MAX_INDEX)?.toString('latin1') ?? '').replace(/^([0-9a-f]+) ([0-9a-f]+).*$/gm, '$1\n$2');
    const ids = [...new Set([...log.split('\n'), x.top ?? ''])].filter((l) => HEX.test(l) && !/^0+$/.test(l));
    if (!ids.length) return;
    const good = await genuine(dir, ids, end, look, true), real = ids.filter((i) => good.get(i)?.type === 'commit'); // không còn trong kho, hay nội dung không đúng mã: không còn gì để giữ
    if (!real.length) return;
    const r = await x.run(['rev-list', '--parents', '--ignore-missing', '--stdin', '--not', '--branches', '--tags', '--remotes'], { input: real.join('\n') + '\n', ok: [0, 128] });
    if (r.code) { console.error('Commit bị bỏ lại ở bản riêng thiếu một phần lịch sử:', r.err); throw new No('apart-torn'); }
    const l = r.out.split('\n').filter(Boolean).map((r) => r.split(' '));
    const under = new Set(l.flatMap(([, ...up]) => up)), tips = l.map(([c]) => c).filter((c) => !under.has(c));
    if (!tips.length) return;
    let top = tips.length > 1 ? '' : tips[0];
    for (let i = 0; tips.length > 1 && i < tips.length; i += 100) // dòng lệnh của Windows có trần
      top = (await x.run(['commit-tree', x.head + '^{tree}', ...[...(top ? [top] : []), ...tips.slice(i, i + 100)].flatMap((c) => ['-p', c]), '-m', 'DeskPocket: các commit không còn ở nhánh nào của bản riêng ' + path.basename(dir)], { more: SAVED_AS })).out.trim();
    await hang(dir, path.basename(dir), kho, top, made, plan);
  }

  const point = (/** @type {string} */ dir, /** @type {string} */ to) => { const f = path.join(dir, '.git'); fs.rmSync(f, { force: true }); fs.writeFileSync(f, `gitdir: ${slash(to)}\n`, { flag: 'wx' }); };
  /** Windows: có chương trình đang mở gì đó bên trong, hay đang đứng ở đó, thì không đổi tên được: biết trước khi xóa file nào. @param {string} dir */
  function probe(dir) {
    if (!WIN) return;
    const to = path.join(root, '.xoa-' + path.basename(dir));
    try { fs.renameSync(dir, to); } catch { throw new No('apart-held'); }
    for (let i = 0; ; i++) try { fs.renameSync(to, dir); return; } catch { if (exists(dir)) return; if (i > 20) throw new No('apart-aside', [to]); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); } // vừa đổi được xong: thường là phần mềm diệt virus. Vẫn không được thì `back` trả về sau
  }
  /** Windows: bỏ mọi junction, symlink bên trong trước. `git` coi junction là thư mục thường và xóa luôn nơi nó dẫn tới, như `node_modules` nối về thư mục chính. `keep`: symlink có trong index, git phải thấy nó còn đó và tự xóa đúng. @param {string} at @param {Set<string>} keep @returns {Generator<void>} */
  function* unlink(at, keep) { for (const d of fs.readdirSync(at, { withFileTypes: true })) { const p = path.join(at, d.name); if (d.isSymbolicLink()) { if (!keep.has(p)) try { fs.unlinkSync(p); } catch { fs.rmdirSync(p); } } else if (d.isDirectory()) yield* unlink(p, keep); yield; } }

  /**
   * `git worktree remove`, không `--force`, ở một kho dựng riêng chỉ có đúng worktree này và mượn nội dung của kho thật: sandbox không phải mở thêm chỗ ghi nào. `HEAD` và index ở đó là đúng những file
   * vừa xét (`found`), nên file ai vừa thêm hay sửa thì git từ chối. → đã xóa hết chưa: 'done' · 'none' (chưa đụng tới file nào) · 'some'
   * @param {string} dir @param {any} kho @param {{index: string, now: {p: string, mode: string}[], hidden: string[], was?: any}} x @param {Set<string>} found @param {(act: Leaving['act']) => void} pen ghi vào sổ là lệnh đó đang chạy
   */
  async function remove(dir, { main, hold }, x, found, pen) {
    const alone = path.join(hold, 'rieng'), adm = path.join(alone, 'worktrees', 'ban'), objects = path.join(alone, 'objects'), index = path.join(adm, 'index'), end = Date.now() + REMOVE_MS;
    for (const d of [path.join(objects, 'info'), path.join(alone, 'refs'), adm]) fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(objects, 'info', 'alternates'), path.join(main, 'objects').replaceAll('\\', '/') + '\n');
    fs.copyFileSync(path.join(hold, 'config'), path.join(alone, 'config'));
    fs.mkdirSync(path.join(alone, 'info')); for (const f of ['attributes', 'exclude']) { const text = readPlain(path.join(WIN ? main : hold, 'info', f)); if (text) fs.writeFileSync(path.join(alone, 'info', f), text); } // thiếu thì file bị bỏ qua ở đây thành file lạ
    if (x.was) fs.appendFileSync(path.join(alone, 'info', 'exclude'), ['', '.DS_Store', ...x.hidden.map((p) => '/' + p.replace(/[\\*?[\]!# ]/g, '\\$&').replace(/[\r\n]/g, '?')), ''].join('\n')); // lần trước có thể đã gỡ `.gitignore`
    await git(hold, ['config', '--file', path.join(alone, 'config'), '--unset-all', 'extensions.refstorage'], end, { write: [hold] }); // ref ở đây là file thường
    fs.writeFileSync(path.join(alone, 'HEAD'), 'ref: refs/heads/.invalid\n');
    fs.copyFileSync(x.index, index);
    const pin = { GIT_DIR: alone, GIT_COMMON_DIR: alone }, run = async (/** @type {string[]} */ args, /** @type {Buffer|undefined} */ input = undefined) => {
      const r = await git(hold, [...PLAIN, ...args], end, { pin: { ...pin, GIT_WORK_TREE: dir, GIT_INDEX_FILE: index, ...SAVED_AS }, write: [hold], input });
      if (r.code) { console.error('git', args[0], 'hỏng khi xóa bản riêng:', r.err); throw new No('apart-fail'); }
      return r.out.trim();
    };
    const away = x.now.filter((f) => !found.has(f.p)); // không có trên đĩa: submodule chưa lấy về; file mà sparse-checkout không đặt ra, hay lần trước đã gỡ. File thì ở lại index với cờ này: git vẫn đọc `.gitignore`, `.gitattributes` từ đó, không thì nó coi file còn lại là lạ, là đã đổi
    for (const [how, sub] of /** @type {[string, boolean][]} */ ([['--force-remove', true], ['--skip-worktree', false]])) { const l = away.filter((f) => (f.mode === '160000') === sub); if (l.length) await run(['update-index', how, '-z', '--stdin'], zed(l.map((f) => f.p))); }
    fs.writeFileSync(path.join(adm, 'HEAD'), await run(['commit-tree', await run(['write-tree']), '-m', 'x']) + '\n');
    fs.writeFileSync(path.join(adm, 'commondir'), '../..\n'); fs.writeFileSync(path.join(adm, 'gitdir'), slash(path.join(dir, '.git')) + '\n');
    if (WIN) await gently(unlink(dir, new Set(x.now.filter((f) => f.mode === '120000').map((f) => path.join(dir, utf8(f.p))))));
    point(dir, adm);
    let over = false; const at = Date.now(); pen({ at }); // trước khi chạy: daemon chết ngay sau đó thì vẫn biết là có thể còn một lệnh đang xóa
    const r = await git(hold, [...PLAIN, '-c', 'status.showUntrackedFiles=all', 'worktree', 'remove', dir], end, { pin, write: [hold, dir], undoing: true, born: (/** @type {number} */ pid) => {
      const tell = (/** @type {number|undefined} */ born) => { if (!over) try { pen({ at, pid, ...(born && { born }) }); } catch (e) { console.error('Chưa ghi được PID của git đang xóa:', e); } };
      tell(undefined); if (!WIN) startedAt(pid).then((born) => { if (born) tell(born); });
    } }).catch((/** @type {any} */ e) => ({ err: String(e), code: null }));
    over = true; // từ đây mốc có thể đã được xóa: đừng ghi lại nó
    rmdir(dir);
    if (!exists(dir)) return 'done';
    console.error('git worktree remove chưa xóa được', dir, r.err);
    return r.code !== null && exists(adm) ? 'none' : 'some'; // đã bắt đầu xóa thì git bỏ luôn `adm`, dù xóa không hết
  }

  /** Nhánh ở `commit` đã nằm trọn trong commit `top` chưa, xét trên những commit tự băm lại: đường nối giữa hai commit nằm ở chỗ agent ghi được. @param {string} at @param {string} commit @param {string} top @param {number} end @param {any} pin */
  async function merged(at, commit, top, end, pin) {
    const r = await git(at, ['rev-list', '--ancestry-path', `${commit}..${top}`], end, { pin }), ids = r.out.split('\n').filter(Boolean);
    if (r.code) return false;
    const good = await genuine(at, [commit, ...ids], end, pin, true), seen = new Set([top]);
    for (const id of seen) {
      const o = good.get(id);
      if (o?.type !== 'commit') continue;
      if (id === commit) return true;
      for (const m of o.body.toString('latin1').split('\n\n', 1)[0].matchAll(/^parent ([0-9a-f]+)$/gm)) seen.add(m[1]);
    }
    return false;
  }

  /**
   * Phần sau khi thư mục đã mất, chạy lại mấy lần cũng được: chỗ ghi nhận trong repo, nhánh nếu đã gộp, mốc. Phần nào hỏng thì ghi ra và để lần mở sau làm nốt: bản riêng đã xóa rồi, phần đã làm nằm ở nhánh.
   * → tên nhánh còn lại, null khi nó đã gộp nên bị xóa. @param {string} dir @param {Leaving} l @param {any} kho @param {string|undefined} repo @returns {Promise<string|null>}
   */
  async function finish(dir, l, kho, repo) {
    const { main, hold } = kho, trees = path.join(main, 'worktrees'), end = Date.now() + ms, d = WIN ? main : hold, base = { GIT_DIR: d, GIT_COMMON_DIR: d, GIT_GRAFT_FILE: path.join(hold, 'khong-co') };
    let kept = /** @type {string|null} */ (l.ref.slice('refs/heads/'.length)), whole = true, tool = /** @type {ReturnType<typeof shears>|null} */ (null);
    const part = async (/** @type {() => any} */ f) => { try { await f(); } catch (e) { whole = false; console.error('Đã xóa bản riêng, chưa dọn hết phần của nó trong repo:', dir, e); } };
    await part(() => {
      if (path.dirname(l.git) === trees && exists(l.git) && path.resolve(l.git, line(l.git, 'gitdir') ?? '') === path.join(dir, '.git')) {
        if (WIN) drop(l.git); else { still(main); fs.renameSync(l.git, path.join(hold, 'bo')); } // đổi tên thì chỉ dời chính nó, không đi theo symlink đặt ở đó
      }
      rmdir(trees);
      tool = shears(kho);
    });
    if (!tool) return kept;
    const { at: stood, cut } = tool;
    const ask = async (/** @type {string[]} */ ...a) => await git(hold, a, end, { pin: base }), value = async (/** @type {string} */ ref) => (await ask('rev-parse', '-q', '--verify', ref)).out.trim();
    try {
      try {
        const packed = readPlain(path.join(main, 'packed-refs'), MAX_INDEX)?.toString('latin1').includes(` ${l.ref}\n`); // xóa bản rời thì bản cũ trong đó lại hiện ra
        const heads = () => [main, ...(() => { try { return fs.readdirSync(trees).map((n) => path.join(trees, n)); } catch { return []; } })()].map((d) => line(d, 'HEAD'));
        if (!repo || packed || !l.ref.startsWith('refs/heads/deskpocket/') || heads().includes('ref: ' + l.ref)) throw null;
        // Đã gộp là đã nằm trong một nhánh khác, nơi thư mục chính đang đứng. `HEAD` rời hay việc dở (rebase lên chính nhánh này…) thì không: người dùng rời đi hay hủy là không nhánh nào còn giữ commit
        const at = where(repo).gitDir, on = /^ref: (refs\/heads\/.+)$/.exec(line(at, 'HEAD') ?? '')?.[1];
        if (!on || on === l.ref || MID.some((f) => exists(path.join(at, f))) || (await ask('symbolic-ref', '-q', on)).code !== 1) throw null; // nhánh đó chỉ là ref trỏ sang nhánh khác, có khi chính là nhánh sắp xóa
        const top = await value(on);
        if (HEX.test(top) && await value(l.ref) === l.commit && await merged(hold, l.commit, top, end, base) && await cut(l.ref, l.commit)) kept = null;
      } catch (e) { if (e) console.error('Đã xóa bản riêng, nhánh còn lại:', l.ref, e); }
      await part(async () => { const mark = 'refs/deskpocket/' + path.basename(dir), at = await value(mark); if (at) await cut(mark, at); });
      if (whole) await part(() => { wipe(dir); fs.rmSync(tag(dir), { force: true }); });
    } finally { drop(stood); }
    return kept;
  }

  /** Làm nốt những lần xóa mà daemon, hay `git` của nó, đã dừng giữa chừng. Bản riêng còn file thì chỉ nối lại với repo: gỡ tiếp hay không là do người dùng bấm. `git` còn đang xóa thì chưa đụng gì. → những bản đó: nó có thể xong ngay sau câu hỏi này, nhưng bản riêng thì chưa được nối lại, nên lượt này vẫn là còn đang xóa. @returns {Promise<Set<string>>} */
  async function settle() {
    const doing = new Set();
    for (const n of names()) {
      const own = /^\.moc-(.+)$/.exec(n)?.[1] ?? '', dir = path.join(root, own), t = OWN.test(own) ? tagged(dir) : null, l = leavingOf(t), end = Date.now() + ms;
      if (!l || going.has(own)) continue;
      try {
        if (await busy(own, l)) { doing.add(own); continue; }
        if (going.has(own)) continue;
        if (exists(dir)) {
          if (!sameFolder(dir)) continue;
          rmdir(dir);
          if (exists(dir)) { if (l.act) note(dir, { .../** @type {any} */ (t), leaving: { ...l, act: undefined } }); let to = ''; try { to = where(dir).gitDir; } catch {} if (to !== l.git && exists(l.git)) point(dir, l.git); continue; } // có thể còn trỏ vào kho dựng tạm của `remove`
        } else if (exists(path.join(root, '.xoa-' + own))) continue; // còn nằm tạm ở đó, chưa hề xóa xong
        const kho = await vet(t?.repo, end);
        try { const ref = await held(/** @type {string} */ (t?.repo), own, kho, l, end, [], (r) => note(dir, { .../** @type {any} */ (t), leaving: { ...l, ref: r, was: undefined } })); await finish(dir, { ...l, ref }, kho, t?.repo); } finally { drop(kho.hold); }
      } catch (e) { console.error('Chưa làm nốt được lần xóa bản riêng', own, e); }
    }
    return doing;
  }

  /** @param {string} own @param {{seen?: string, auto?: boolean, ready: (dir: string) => Promise<boolean>}} o */
  async function run(own, { seen, auto = false, ready }) {
    const dir = dirOf(own), end = Date.now() + ms;
    if (!ours(dir)) throw new No('apart-gone');
    if (lost(dir)) throw new No('apart-book');
    if (!await ready(dir)) throw new No('apart-running');
    await learn();
    const bad = stuck(dir), t = noted(dir);
    if (bad) throw bad.wait ? new No('apart-wait') : new No('apart-half', [path.join(bad.bag, 'old')]);
    const kho = await enter(dir, t, end);
    try {
      if (!t && (await git(dir, ['show-ref', '--verify', '-q', 'refs/deskpocket/' + own], end, { pin: kho.look })).code) throw new No('apart-gone'); // worktree của người dùng, trùng dạng tên
      if (exists(path.join(kho.gitDir, 'locked'))) throw new No('apart-locked'); // `git worktree lock`: kho dựng riêng ở `remove` không biết điều này
      if (await midway(dir, kho, end)) throw new No('apart-mid');
      const l = leavingOf(t), first = l ? null : await disk(dir, kho, end, !auto), x = first ?? await rest(dir, kho, end, /** @type {Leaving} */ (l));
      if (x.nested.length) throw new No('apart-nested', x.nested);
      if (auto && !(first && t?.start && first.head === t.start && first.ref?.startsWith('refs/heads/deskpocket/') && first.same && !first.added.length && !first.hidden.length && fresh(kho.gitDir, t.start))) return { kept: null, did: false };
      const known = told.get(String(seen));
      if (!auto && !(x.hidden.every((p) => [p, ...above(p).map((d) => d + '/')].some((q) => known?.has(q))) && deep(await buried(dir, x.hidden)).every((q) => known?.has(q)))) throw new No('apart-more');
      const { found, odd } = await matched(dir, kho, x, end);
      probe(dir);
      const made = /** @type {[string, string, string][]} */ ([]);
      let leaving = /** @type {Leaving} */ (l);
      const pen = (/** @type {Partial<Leaving>} */ part) => { leaving = { ...leaving, ...part }; note(dir, { ...(t ?? { mark: x.head }), leaving }); };
      const back = async () => { await undo(dir, kho, made); if (!l) unseal(dir); if (t) note(dir, t); else fs.rmSync(tag(dir), { force: true }); if (!l) wipe(dir); };
      try {
        if (first) await save(dir, kho, first, t?.start, end, made, (commit, ref, was) => { const fresh = leaving?.commit !== commit; if (fresh) jot(dir, { commit, hidden: first.hidden, odd, staged: first.staged }); pen({ git: kho.gitDir, commit, ref, was }); if (fresh) seal(dir); });
        else {
          if (!await sound(dir, leaving.commit, x.now.filter((f) => f.mode !== '160000'), t?.start, end, kho.look)) { console.error('Commit của lần xóa trước thiếu hay không đúng mã'); throw new No('apart-mark'); }
          await held(dir, own, kho, leaving, end, made, (ref) => pen({ ref, was: undefined }));
        }
        await stray(dir, kho, x, end, made, (also) => pen({ also }));
        if (off()) throw new No('apart-off');
      } catch (e) { await back(); throw e; }
      const how = await remove(dir, kho, x, found, (act) => pen({ act })).catch((e) => { console.error('Chưa xóa được bản riêng:', e); return 'none'; });
      if (how !== 'done') {
        let tied = false;
        try { point(dir, kho.gitDir); } catch (e) { console.error('Chưa nối lại được bản riêng với repo:', dir, e); }
        try { tied = where(dir).gitDir === kho.gitDir; } catch {}
        if (l || how !== 'none' || !tied) { pen({ act: undefined }); throw new No('apart-rest'); }
        await back();
        throw new No('apart-fail');
      }
      const kept = await finish(dir, leaving, kho, t?.repo);
      return { kept, ...(leaving.also && { also: leaving.also.slice('refs/heads/'.length) }), did: true };
    } finally { drop(kho.hold); }
  }

  return {
    /** Bản riêng chứa `cwd` đang được xét để xóa ('now', có thể rồi bị từ chối), hay đã xóa dở ('rest'): không card nào được chạy ở đó. @param {string} cwd @returns {'now'|'rest'|null} */
    leaving(cwd) { const own = path.relative(root, cwd).split(path.sep)[0]; return !isOwn(own) ? null : going.has(own) ? 'now' : tagged(path.join(root, own))?.leaving || exists(scar(own)) ? 'rest' : null; },
    /** Bản riêng có thể tự xóa, trước khi xét kỹ. Bản do một daemon khác còn sống tạo ra thì không: card của nó có thể chưa kịp nằm trên đĩa. */
    spare: () => names().filter((n) => { const t = OWN.test(n) && tagged(path.join(root, n)); return t && t.start && !t.leaving && !exists(scar(n)) && !(t.by && t.by !== process.pid && alive(t.by)); }),
    /**
     * Xóa bản riêng `own`. `ready`: chờ mọi tiến trình ở đó thoát, false khi còn việc đang làm; gọi khi đã chặn việc mới. `auto`: chỉ xóa khi chưa ai đụng vào. `seen`: mã của danh sách file bị bỏ qua mà người dùng đã thấy.
     * `kept`: nhánh còn lại · `also`: nhánh mới giữ những commit chỉ còn trong nhật ký của nó. @param {any} own @param {{seen?: any, auto?: boolean, ready: (dir: string) => Promise<boolean>}} o @returns {Promise<{kept: string|null, also?: string, did: boolean}>}
     */
    async drop(own, o) {
      if (!isOwn(own)) throw new No('apart-gone');
      if (going.has(own)) throw new No('apart-running');
      back(); const doing = await settle();
      if (going.has(own)) throw new No('apart-running'); // trang khác vừa vào trước
      const aside = path.join(root, '.xoa-' + own); if (!exists(path.join(root, own)) && exists(aside)) throw new No('apart-aside', [aside]);
      going.add(own);
      try { if (doing.has(own) || await busy(own, leavingOf(tagged(path.join(root, own))))) throw new No('apart-busy'); return await run(own, o); } finally { going.delete(own); }
    },
    /** Xóa chỗ giữ bản cũ của `own`, khi nó đúng là thứ người dùng đã thấy. @param {any} own @param {{times: any, size: any}} was @returns {Promise<string>} chỗ vừa xóa */
    async clear(own, { times, size }) {
      if (!isOwn(own) || !sameFolder(root) || exists(shelf(own)) && !sameFolder(shelf(own))) throw new No('apart-gone');
      const at = shelf(own);
      await learn();
      const now = await weigh(own), busy = broken().find((/** @type {any} */ b) => b.own === own); // từ đây tới lần đổi tên không nhường cho việc nào khác
      if (busy || [...swapping].some((n) => n.replace(/^\.giu-\d+-[0-9a-f]+-/, '') === own)) throw new No('apart-half', busy ? [path.join(busy.bag, 'old')] : []);
      if (!now || !sameFolder(at)) throw new No('apart-gone'); // trang khác vừa xóa
      if (now.times !== times || now.size !== size || fs.readdirSync(at, { withFileTypes: true }).filter((f) => f.isDirectory()).length !== times) throw new No('apart-more');
      const to = path.join(root, `.bo-${crypto.randomBytes(3).toString('hex')}-${own}`);
      try { fs.renameSync(at, to); } catch { throw new No('apart-held'); } // Windows: đang mở
      const dir = path.join(root, own), t = tagged(dir);
      if (t?.old) { const { old: _, ...rest } = t; note(dir, rest); }
      await fs.promises.rm(to, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch((e) => console.error('Chưa xóa hết bản cũ, lần mở sau xóa nốt:', to, e));
      return at;
    },
    /** Chỗ để chỉ ra trong trình quản lý file: bản riêng, hay chỗ giữ bản cũ (`old`). @param {any} own @param {boolean} old */
    place(own, old) { const dir = isOwn(own) ? path.join(root, own) : '', aside = path.join(root, '.xoa-' + own), at = old && dir ? shelf(own) : dir && !exists(dir) && exists(aside) ? aside : dir; if (!at || !sameFolder(root) || !sameFolder(at) || !old && !ours(dir) && !tagged(dir)) throw new No('apart-gone'); return at; },
    /** Mọi bản riêng, và mọi chỗ giữ bản cũ còn lại sau khi bản riêng đã mất. Chỉ đọc. @returns {Promise<Row[]>} */
    async list() {
      await learn();
      back(); const doing = await settle();
      const all = names(), owns = [...new Set(all.map((n) => n.replace(/^\.(cu|xoa)-/, '')).filter((n) => OWN.test(n)))], out = [];
      for (const own of owns) {
        const dir = path.join(root, own), old = await weigh(own).catch(() => null), t = tagged(dir), l = leavingOf(t), has = sameFolder(dir);
        /** @type {Row} */ const row = { own, repo: t?.repo ?? null, at: 0, state: 'gone', branch: null, left: -1, nested: [], hidden: { files: [], more: 0 }, repos: { files: [], more: 0 }, cut: false, seen: '', old };
        if (has && l && (doing.has(own) || await busy(own, l))) { out.push({ ...row, state: 'rest', at: fs.statSync(dir, { throwIfNoEntry: false })?.birthtimeMs ?? 0, branch: l.ref.slice('refs/heads/'.length), no: 'apart-busy' }); continue; }
        if (has && lost(dir)) { out.push({ ...row, state: 'rest', at: fs.statSync(dir).birthtimeMs, no: 'apart-book' }); continue; }
        if (has && ours(dir)) {
          let kho = null, not = false; const end = Date.now() + ms;
          Object.assign(row, { state: t?.leaving ? 'rest' : 'ok', at: fs.statSync(dir).birthtimeMs });
          try {
            kho = await enter(dir, t, end);
            row.branch = /^ref: refs\/heads\/(.+)$/.exec(line(kho.gitDir, 'HEAD') ?? '')?.[1] ?? null;
            if (row.branch === '.invalid') row.branch = /^refs\/heads\/(.+)$/.exec((await git(dir, [...PLAIN, 'symbolic-ref', '-q', 'HEAD'], end, { pin: kho.look })).out.trim())?.[1] ?? null; // kho `reftable`
            if (l) { const top = (await git(dir, [...PLAIN, 'rev-parse', '-q', '--verify', l.ref], end, { pin: kho.look })).out.trim(); row.branch = [l.commit, l.was].includes(top) && top ? l.ref.slice('refs/heads/'.length) : null; } // null: xóa thì `held` cho nó nhánh mới
            const { files, nested } = l ? { files: null, nested: mods(kho.gitDir) } : await snap(dir, kho, end, false), r = l ? null : await git(dir, [...PLAIN, 'ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory', '--no-empty-directory'], end, { pin: { ...kho.look, GIT_INDEX_FILE: path.join(kho.hold, 'index') }, write: [kho.hold] });
            if (r?.code) throw new Error(r.err);
            const hidden = r ? r.out.split('\0').filter(Boolean).sort() : there(dir, book(dir, /** @type {Leaving} */ (l)).hidden), few = (/** @type {string[]} */ l) => ({ files: l.slice(0, 5), more: Math.max(0, l.length - 5) }), far = await buried(dir, hidden);
            Object.assign(row, { left: files?.length ?? -1, nested: [...new Set([...nested, ...inner(kho.main, dir)])], hidden: few(hidden), repos: few(far.repos), cut: far.cut, seen: seenOf([...hidden, ...deep(far)]) });
          } catch (e) { row.no = e instanceof No ? e.code : 'apart-fail'; not = !t && row.no === 'apart-mark'; if (row.no === 'apart-fail') console.error('Không xét được bản riêng', own, e); } finally { if (kho) drop(kho.hold); }
          if (!not) { out.push(row); continue; } // không có mốc: worktree của người dùng, trùng dạng tên
        } else if (has && t) { out.push({ ...row, state: 'lost', at: fs.statSync(dir).birthtimeMs }); continue; }
        const aside = path.join(root, '.xoa-' + own);
        if (!has && sameFolder(aside)) out.push({ ...row, state: 'aside', at: fs.statSync(aside).birthtimeMs }); else if (old) out.push(row);
      }
      return out.sort((a, b) => b.at - a.at || (a.own < b.own ? -1 : 1));
    },
    /** Lúc daemon vừa mở: làm nốt những lần xóa mà lần chạy trước chết giữa chừng. Bản riêng còn file thì để yên. */
    async resume() {
      back();
      for (const n of names()) {
        const bo = /^\.bo-[0-9a-f]{6}-(.+)$/.exec(n)?.[1];
        if (bo && OWN.test(bo) && sameFolder(path.join(root, n))) await fs.promises.rm(path.join(root, n), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
      }
      await settle();
    },
  };
}
