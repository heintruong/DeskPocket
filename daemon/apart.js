// @ts-check
// Bản riêng: một git worktree cho một việc, để việc sửa file trong cùng repo không phải chờ nhau. Đây là chỗ duy nhất daemon chạy `git`.
// `git` chạy NGOÀI sandbox, trên repo có thể không đáng tin, mà cấu hình của repo chạy được chương trình. Luật: docs/ARCHITECTURE.md mục 7, điểm 22.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plain } from '../src/find.js';
import { gitRoot, worktreeGit } from './mcp.js';
import { find } from './mcp-run.js';
import { WIN, oddName, readPlain, realpath } from './paths.js';
import { runDir } from './rundir.js';
import { sameFolder } from './security.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAX_OUT = 64 * 1024 * 1024; // byte `git` được in ra
// Khóa trong cấu hình của repo mà có thì không tạo. Chương trình git chạy lúc tạo và không tắt được bằng tham số: bộ lọc nội dung, hook khai trong cấu hình (git 2.54 trở đi, `core.hooksPath` không tắt được).
// Và mọi lời nạp thêm file: `includeIf` tắt lúc xét mà bật lúc chép, vì git chép file khi đứng ở nhánh khác, thư mục khác.
const REFUSED = /^(filter\..*\.(clean|smudge|process)|hook\..*\.command|include(if\..*)?\.path)$/s;
const FAR = /[\\/]{2}|\?\?/; // chữ dẫn tới ổ mạng hay thiết bị trên Windows: `//máy/x`, `\\máy\x`, `\??\UNC\…`
const LFS_OFF = ['clean=', 'smudge=', 'process=', 'required=false'].flatMap((v) => ['-c', 'filter.lfs.' + v]); // git-lfs của người dùng vẫn mở chương trình mà cấu hình của repo chỉ ra (`lfs.extension.*`, `lfs.customtransfer.*`)
const OLD = [2, 26]; // cũ hơn thì không nhận
const SHARED = ['objects', 'refs', 'packed-refs', 'reftable', 'worktrees', 'info', 'shallow']; // phần của kho mà mọi worktree dùng chung và git cần lúc này; thiếu `logs` là cố ý, xem `vet`

/** Không tạo được, kèm mã cho giao diện (APART_CODES của src/wire.js). */
class No extends Error { constructor(/** @type {string} */ code) { super(code); this.code = code; } }

/** Chữ thường không dấu, số và `-`, tối đa `max` ký tự, cắt giữa hai từ khi được: đi được vào tên nhánh và tên thư mục trên mọi máy. @param {string} s @param {number} max */
const slug = (s, max) => { const all = plain(s).replace(/[^a-z0-9]+/g, '-').replace(/^-/, ''), t = (all.length > max && all.slice(0, max + 1).replace(/-[^-]*$/, '') || all).slice(0, max).replace(/-$/, ''); return !t || oddName(t) ? 'viec' : t; }; // `con`, `nul`: thiết bị trên Windows

/** @typedef {{cwd: string, from: string, branch: string, dirty: number, undo: () => Promise<void>}} Apart `cwd`: chỗ card chạy · `from`: thư mục người dùng chọn · `dirty`: số file chưa commit của repo, không có ở bản riêng · `undo`: gỡ bản vừa tạo, chỉ khi chưa ai dùng nó */

/** @param {{home?: string, env?: NodeJS.ProcessEnv, ms?: number}} [o] `ms`: trần cho cả lần tạo */
export function createApart({ home = os.homedir(), env = process.env, ms = 120_000 } = {}) {
  const root = path.join(realpath(home), '.deskpocket-wt');
  /** @type {Promise<any>} */ let naming = Promise.resolve(); // đặt tên nhánh từng lần một
  /** @type {Set<() => void>} */ const live = new Set(); // cách dừng từng lệnh git đang chạy, trừ lệnh gỡ
  let closed = false;

  /**
   * Một lệnh git ở `dir`. Không qua shell. Tiến trình đứng ở thư mục của daemon: đứng trong repo thì Windows chạy một `git.exe` đặt sẵn ở đó.
   * @param {string} dir @param {string[]} args @param {number} [end] hạn chót @param {{undoing?: boolean, pin?: Record<string, string>}} [o] `undoing`: lệnh gỡ, chạy cả khi daemon đang tắt · `pin`: kho đã xét
   * @returns {Promise<{code: number|null, out: string, err: string}>}
   */
  function git(dir, args, end = Date.now() + ms, { undoing = false, pin = {} } = {}) {
    if (closed && !undoing) return Promise.reject(new No('apart-fail'));
    const e = { ...Object.fromEntries(Object.entries(env).filter(([k]) => !k.toUpperCase().startsWith('GIT_'))), LC_ALL: 'C', // git trả lời bằng ngôn ngữ của máy
      GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none', // repo tải một phần không được tự tải tiếp: `remote.*.uploadpack` là một chương trình
      GIT_LFS_SKIP_SMUDGE: '1', GIT_CEILING_DIRECTORIES: path.dirname(dir), // không leo lên một repo ở trên `dir`: chỉ repo đã xét mới được đọc
      GIT_COMMITTER_NAME: 'DeskPocket', GIT_COMMITTER_EMAIL: 'deskpocket@localhost', ...pin }; // tên trong reflog: `user.name` là chữ do repo viết
    const all = ['-C', dir, '-c', 'core.hooksPath=' + path.join(runDir(), 'no-hooks'), '-c', 'core.fsmonitor=false', '-c', 'safe.bareRepository=explicit', '-c', 'core.protectNTFS=true', '-c', 'core.protectHFS=true', '-c', 'worktree.useRelativePaths=false', ...LFS_OFF, ...args]; // `no-hooks` không bao giờ được tạo
    return new Promise((ok, no) => {
      const c = spawn(WIN ? find('git', e) : 'git', all, { cwd: HERE, env: e, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: !WIN });
      let size = 0, late = false;
      /** @type {Buffer[][]} */ const got = [[], []];
      const letGo = () => { c.stdout.destroy(); c.stderr.destroy(); };
      const stop = () => { // cả nhóm: `git worktree add` mở thêm một `git` để chép file
        late = true;
        if (c.exitCode !== null || c.signalCode) return letGo(); // PID đó có thể đã là của chương trình khác
        try { WIN ? spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => c.kill()) : process.kill(-(/** @type {number} */ (c.pid)), 'SIGKILL'); } catch {}
      };
      const t = setTimeout(stop, Math.max(0, end - Date.now()));
      if (!undoing && args[0] !== 'update-ref') live.add(stop); // `update-ref` xong trong vài mili giây, giết giữa chừng thì sót ref hay `.lock`
      c.once('exit', () => setTimeout(letGo, late ? 0 : 1000)); // bộ lọc của người dùng để lại tiến trình nền thì nó còn giữ ống; `git` đã xong thì đừng chờ nó
      [c.stdout, c.stderr].forEach((s, i) => s.on('data', (b) => { if ((size += b.length) > MAX_OUT) stop(); else got[i].push(b); }));
      c.once('error', (x) => { clearTimeout(t); live.delete(stop); no(new No(/** @type {any} */ (x).code === 'ENOENT' ? 'apart-no-git' : 'apart-fail')); });
      c.once('close', (code) => {
        clearTimeout(t); live.delete(stop);
        const [out, err] = got.map((l) => Buffer.concat(l).toString('utf8'));
        late ? no(new No('apart-fail')) : ok({ code, out, err });
      });
    });
  }

  /** `cwd` có nằm trong một bản riêng của DeskPocket không: nằm ngay trong `root`, không qua symlink, và repo cũng ghi nhận nó. @param {string} cwd @returns {{dir: string, git: string}|null} `git`: chỗ repo ghi về nó */
  function ours(cwd) {
    const seg = path.relative(root, cwd).split(path.sep)[0], dir = path.join(root, seg);
    if (!seg || seg === '..' || path.isAbsolute(seg) || ![root, dir, cwd].every(sameFolder) || gitRoot(cwd).top !== dir) return null;
    const at = worktreeGit(dir);
    return at && { dir, git: at };
  }

  /**
   * Xét repo ở `repo`, và chụp lại cấu hình đã xét. Phải xong **trước** lệnh git đầu tiên ở repo: `rev-parse` thôi cũng đã đi theo `include.path`, và trên Windows đi tới một ổ
   * mạng là gửi thông tin đăng nhập (đã đo từng hướng). Vì thế chỉ đọc bằng Node và `git config --file`.
   *
   * Xét xong rồi để git đọc lại từ repo thì vẫn hở: một lệnh trong sandbox tráo được `commondir`, và khi card đứng ở thư mục cha thì đổi tên để tráo được cả `.git` (đã đo). Nên git chạy
   * với một kho chung dựng riêng trong `runDir`, chỗ sandbox không ghi được: `config` là bản đã xét, phần còn lại là symlink tới kho thật, tráo thì chỉ đổi được dữ liệu. Không có `logs`:
   * reflog của nhánh mới không đi vào repo, nơi file đó có thể là symlink ra ngoài. Windows không có sandbox để mà thoát, và tạo symlink ở đó cần quyền: chỉ ghim đường dẫn.
   * @param {string} repo @param {number} end
   */
  async function vet(repo, end) {
    /** Một file con trỏ của git; không có thì null. @param {string[]} p */
    const line = (...p) => {
      const s = readPlain(path.join(...p))?.toString('utf8').replace(/[\r\n]+$/, '');
      if (s === undefined) return null;
      if (/[\0\uFFFD]/.test(s)) throw new No('apart-fail'); // byte không phải UTF-8: git đi tới một chỗ khác chỗ daemon thấy
      if (WIN && FAR.test(s)) throw new No('apart-remote');
      return s;
    };
    const dot = path.join(repo, '.git'), st = fs.lstatSync(dot, { throwIfNoEntry: false });
    if (!st) throw new No('apart-repo');
    if (WIN && st.isSymbolicLink()) throw new No('apart-remote');
    const to = fs.statSync(dot).isDirectory() ? dot : /^gitdir: (.+)$/.exec(line(dot) ?? '')?.[1];
    if (!to) throw new No('apart-repo');
    const dir = realpath(path.resolve(repo, to)), main = realpath(path.resolve(dir, line(dir, 'commondir') ?? '.'));
    if (WIN) {
      if (line(main, 'objects', 'info', 'alternates')) throw new No('apart-remote'); // kho đó lại trỏ tiếp được tới kho khác
      let trees = /** @type {string[]} */ ([]); try { trees = fs.readdirSync(path.join(main, 'worktrees')); } catch {}
      for (const t of trees) for (const f of ['gitdir', 'commondir']) line(main, 'worktrees', t, f); // `worktree add` hỏi tới từng cái
    }
    const hold = fs.mkdtempSync(path.join(runDir(), 'git-')), conf = path.join(hold, 'config'), own = path.join(hold, 'config.worktree'); // ponytail: để tới khi daemon tắt, vì `undo` còn dùng; vài KB mỗi bản riêng
    const config = (/** @type {string} */ f, /** @type {string[]} */ ...a) => git(HERE, ['config', '--file', f, '--no-includes', ...a], end);
    fs.writeFileSync(conf, readPlain(path.join(main, 'config')) ?? '');
    let split = false; // sparse-checkout bật cái này: mỗi worktree thêm một file cấu hình, nằm trong repo
    if ((await config(conf, '--type=bool', '--get', 'extensions.worktreeConfig')).out.trim() === 'true') {
      split = true;
      fs.writeFileSync(own, readPlain(path.join(dir, 'config.worktree')) ?? '');
      for (const k of ['core.bare', 'core.worktree']) await config(own, '--unset-all', k); // chỉ đúng với worktree gốc
      await config(conf, '--unset-all', 'extensions.worktreeConfig');
      fs.appendFileSync(conf, Buffer.concat([Buffer.from('\n'), fs.readFileSync(own)]));
    }
    const cfg = await config(conf, '-z', '--list');
    if (cfg.code) throw new No('apart-fail');
    for (const item of cfg.out.split('\0')) {
      const [key, ...value] = item.split('\n');
      if (REFUSED.test(key)) throw new No('apart-program');
      if (key === 'extensions.worktreeconfig' && value[0] !== 'false') throw new No('apart-fail'); // còn sót thì git lại đọc `config.worktree` trong repo
      if (WIN && /^(core|extensions)\./.test(key) && FAR.test(value.join('\n'))) throw new No('apart-remote'); // excludesFile, attributesFile, worktree, refStorage…
    }
    if (!WIN) {
      for (const n of SHARED) fs.symlinkSync(path.join(main, n), path.join(hold, n));
      fs.writeFileSync(path.join(hold, 'HEAD'), 'ref: refs/heads/.invalid\n'); // git đòi có, và không nhận symlink
    }
    return { dir, main, hold, own: split ? own : null, pin: { GIT_DIR: dir, GIT_COMMON_DIR: WIN ? main : hold, GIT_WORK_TREE: repo } };
  }

  /** @param {string} from đã qua `resolveFolder` @param {string} title @returns {Promise<Apart>} */
  async function make(from, title) {
    if (WIN && from.startsWith('\\\\')) throw new No('apart-remote'); // ổ mạng gắn chữ cái cũng thành dạng này qua `realpath`
    const end = Date.now() + ms, repo = gitRoot(from).top;
    const v = /(\d+)\.(\d+)/.exec((await git(HERE, ['--version'], end)).out);
    if (!v || Number(v[1]) < OLD[0] || (Number(v[1]) === OLD[0] && Number(v[2]) < OLD[1])) throw new No('apart-no-git');
    const { dir: gitDir, main, hold, own, pin } = await vet(repo, end), run = (/** @type {string[]} */ ...a) => git(repo, a, end, { pin });
    if (`${from}${path.sep}`.startsWith(path.join(repo, '.git') + path.sep)) throw new No('apart-repo');
    // Lệnh duy nhất chưa ghim, để git tự tìm kho và tự xét chủ của thư mục (`safe.directory`, bỏ qua khi có GIT_DIR). Nó đọc cấu hình mà không chạy chương trình nào.
    const top = await git(repo, ['rev-parse', '--show-toplevel', '--absolute-git-dir', '--git-common-dir'], end);
    if (top.code) throw new No(/not a git repository|work tree/.test(top.err) ? 'apart-repo' : 'apart-fail');
    // khác là `core.worktree` chỉ đi nơi khác, hay git thấy một kho không phải kho đã xét
    if (top.out.split(/\r?\n/).slice(0, 3).some((p, i) => realpath(path.resolve(repo, p)) !== realpath([repo, gitDir, main][i]))) throw new No('apart-fail');
    const head = (await run('rev-parse', '-q', '--verify', 'HEAD^{commit}')).out.trim();
    if (!head) throw new No('apart-empty');
    // submodule có cấu hình riêng, chưa xét, nên không vào
    const st = await run('status', '--porcelain', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=all');
    if (st.code) throw new No('apart-fail');

    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    if (!sameFolder(root)) throw new No('apart-fail');
    const name = `${slug(path.basename(repo), 24)}-${crypto.randomBytes(3).toString('hex')}`, dir = path.join(root, name), mark = 'refs/deskpocket/' + name;
    const isNew = async (/** @type {string} */ ref) => (await git(repo, ['update-ref', ref, head, '0'.repeat(head.length)], Date.now() + 10_000, { pin: refPin })).code === 0; // chỉ khi chưa có
    /** @type {string[]} */ const refs = [];
    const refPin = WIN ? pin : { ...pin, GIT_DIR: hold }; // git tìm chỗ ghi ref và reflog theo GIT_DIR, bỏ qua GIT_COMMON_DIR
    /** Hạn riêng: chạy cả khi đã hết giờ. Ref chỉ xóa khi còn trỏ đúng commit xuất phát. */
    const undo = async () => {
      const go = (/** @type {string[]} */ ...a) => git(repo, a, undefined, { undoing: true, pin }).catch(() => {}); // còn sót gì thì lệnh sau vẫn chạy
      await go('worktree', 'remove', '-f', '-f', dir);
      await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
      await go('worktree', 'remove', '-f', '-f', dir); // hỏng nửa chừng thì git chỉ quên nó khi thư mục đã mất
      for (const r of refs) {
        fs.rmSync(path.join(main, r + '.lock'), { force: true }); // `worktree add` khóa nhánh lúc sắp xong, bị giết đúng lúc đó thì khóa nằm lại. Nhánh vừa tạo nên không ai khác giữ
        await git(repo, ['update-ref', '-d', r, head], undefined, { undoing: true, pin: refPin }).catch(() => {});
      }
      try { fs.rmdirSync(path.join(main, 'worktrees')); } catch {} // chỉ mất khi rỗng, như git tự làm
    };
    try {
      fs.mkdirSync(path.join(main, 'worktrees'), { recursive: true }); // git không tạo được nó qua symlink
      if (!await isNew(mark)) throw new No('apart-fail');
      refs.push(mark);
      const branch = await (naming = naming.catch(() => {}).then(async () => {
        const want = 'deskpocket/' + slug(title, 40);
        for (let n = 1; n < 1000; n++) {
          const b = n > 1 ? `${want}-${n}` : want;
          if (await isNew('refs/heads/' + b)) return b;
          if ((await run('show-ref', '--verify', '-q', 'refs/heads/' + b)).code) break; // không phải vì trùng tên
        }
        throw new No('apart-fail');
      }));
      refs.push('refs/heads/' + branch);
      const add = await run('worktree', 'add', '-q', dir, branch);
      if (add.code) throw new No(/file ?name too long/i.test(add.err) ? 'apart-long' : 'apart-fail');
      if (!WIN) {
        const link = path.join(dir, '.git'), text = fs.readFileSync(link, 'utf8');
        if (text.includes(hold)) fs.writeFileSync(link, text.replace(hold, () => main)); // git cũ ghi đường dẫn của kho dựng riêng
        const at = own && worktreeGit(dir);
        if (at) fs.copyFileSync(own, path.join(at, 'config.worktree'), fs.constants.COPYFILE_EXCL); // git tự chép khi repo bật `worktreeConfig`, mà kho dựng riêng thì tắt. EXCL: không ghi qua symlink
      }
      let cwd;
      try { cwd = realpath(path.join(dir, path.relative(repo, from))); } catch { throw new No('apart-sub'); } // thư mục con chưa từng commit
      if (cwd !== dir && !cwd.startsWith(dir + path.sep) || !ours(cwd)) throw new No('apart-sub'); // trong commit nó là symlink, hay là file
      return { cwd, from, branch, dirty: st.out.split('\0').length - 1, undo };
    } catch (err) { await undo(); throw err; }
  }

  return {
    ours,
    /** Daemon tắt: dừng mọi lệnh git đang chạy, không nhận lần tạo mới. Lần đang tạo hỏng ngay và tự gỡ. */
    stop() { closed = true; for (const s of live) s(); },
    /** Tạo một bản riêng cho việc `title` từ commit gần nhất của repo chứa `from`. Không được thì trả mã và không để lại gì. @param {string} from @param {string} title @returns {Promise<Apart|{code: string}>} */
    async create(from, title) {
      try { return await make(from, title); } catch (err) {
        if (!(err instanceof No)) console.error('Không tạo được bản riêng:', err);
        return { code: err instanceof No ? err.code : 'apart-fail' };
      }
    },
  };
}
