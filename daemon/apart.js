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
import { WIN, oddName, realpath } from './paths.js';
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
   * @param {string} dir @param {string[]} args @param {number} [end] hạn chót @param {boolean} [undoing] lệnh gỡ: chạy cả khi daemon đang tắt
   * @returns {Promise<{code: number|null, out: string, err: string}>}
   */
  function git(dir, args, end = Date.now() + ms, undoing = false) {
    if (closed && !undoing) return Promise.reject(new No('apart-fail'));
    const e = { ...Object.fromEntries(Object.entries(env).filter(([k]) => !k.toUpperCase().startsWith('GIT_'))), LC_ALL: 'C', // git trả lời bằng ngôn ngữ của máy
      GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none', // repo tải một phần không được tự tải tiếp: `remote.*.uploadpack` là một chương trình
      GIT_LFS_SKIP_SMUDGE: '1', GIT_CEILING_DIRECTORIES: path.dirname(dir) }; // không leo lên một repo ở trên `dir`: chỉ repo đã xét mới được đọc
    const all = ['-C', dir, '-c', 'core.hooksPath=' + path.join(runDir(), 'no-hooks'), '-c', 'core.fsmonitor=false', '-c', 'safe.bareRepository=explicit', ...LFS_OFF, ...args]; // `no-hooks` không bao giờ được tạo
    return new Promise((ok, no) => {
      const c = spawn(WIN ? find('git', e) : 'git', all, { cwd: HERE, env: e, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: !WIN });
      let size = 0, late = false;
      /** @type {Buffer[][]} */ const got = [[], []];
      const stop = () => { // cả nhóm: `git worktree add` mở thêm một `git` để chép file
        late = true;
        try { WIN ? spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => c.kill()) : process.kill(-(/** @type {number} */ (c.pid)), 'SIGKILL'); } catch {}
        c.once('exit', () => { c.stdout.destroy(); c.stderr.destroy(); }); // Windows: chương trình do `sh` của git mở nằm ngoài cây tiến trình, còn sống và giữ ống; đừng chờ nó
      };
      const t = setTimeout(stop, Math.max(0, end - Date.now()));
      if (!undoing) live.add(stop);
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
   * Chỗ git ghi về repo ở `repo`, sau khi xét mọi thứ trong đó dẫn git đi nơi khác hay chạy chương trình. Phải xong **trước** lệnh git đầu tiên ở repo: `rev-parse` thôi
   * cũng đã đi theo `include.path`, và trên Windows đi tới một ổ mạng là gửi thông tin đăng nhập (đã đo từng hướng). Vì thế chỉ đọc bằng Node và `git config --file`.
   * @param {string} repo @param {number} end
   */
  async function vet(repo, end) {
    /** Một file con trỏ của git; không có thì null. @param {string[]} p */
    const line = (...p) => {
      let s; try { s = fs.readFileSync(path.join(...p), 'utf8').replace(/[\r\n]+$/, ''); } catch { return null; }
      if (WIN && FAR.test(s)) throw new No('apart-remote');
      return s;
    };
    const dot = path.join(repo, '.git'), to = fs.existsSync(dot) ? line(dot) : undefined; // null: là thư mục
    if (to === undefined) throw new No('apart-repo');
    const dir = to === null ? dot : path.resolve(repo, /^gitdir: (.+)$/.exec(to)?.[1] ?? '.'), main = path.resolve(dir, line(dir, 'commondir') ?? '.');
    if (WIN) {
      if (line(main, 'objects', 'info', 'alternates')) throw new No('apart-remote'); // kho đó lại trỏ tiếp được tới kho khác
      let trees = /** @type {string[]} */ ([]); try { trees = fs.readdirSync(path.join(main, 'worktrees')); } catch {}
      for (const t of trees) for (const f of ['gitdir', 'commondir']) line(main, 'worktrees', t, f); // `worktree add` hỏi tới từng cái
    }
    for (const f of new Set([path.join(main, 'config'), path.join(main, 'config.worktree'), path.join(dir, 'config.worktree')])) {
      if (!fs.existsSync(f)) continue;
      const cfg = await git(HERE, ['config', '--file', f, '--no-includes', '-z', '--list'], end);
      if (cfg.code) throw new No('apart-fail');
      for (const item of cfg.out.split('\0')) {
        const [key, ...value] = item.split('\n');
        if (REFUSED.test(key)) throw new No('apart-program');
        if (WIN && /^(core|extensions)\./.test(key) && FAR.test(value.join('\n'))) throw new No('apart-remote'); // excludesFile, attributesFile, worktree, refStorage…
      }
    }
    return [dir, main];
  }

  /** @param {string} from đã qua `resolveFolder` @param {string} title @returns {Promise<Apart>} */
  async function make(from, title) {
    if (WIN && from.startsWith('\\\\')) throw new No('apart-remote'); // ổ mạng gắn chữ cái cũng thành dạng này qua `realpath`
    const end = Date.now() + ms, repo = gitRoot(from).top, run = (/** @type {string[]} */ ...a) => git(repo, a, end);
    const v = /(\d+)\.(\d+)/.exec((await git(HERE, ['--version'], end)).out);
    if (!v || Number(v[1]) < OLD[0] || (Number(v[1]) === OLD[0] && Number(v[2]) < OLD[1])) throw new No('apart-no-git');
    const vetted = await vet(repo, end);
    if (`${from}${path.sep}`.startsWith(path.join(repo, '.git') + path.sep)) throw new No('apart-repo');
    const top = await run('rev-parse', '--show-toplevel', '--absolute-git-dir', '--git-common-dir');
    if (top.code) throw new No(/not a git repository|work tree/.test(top.err) ? 'apart-repo' : 'apart-fail');
    // khác là `core.worktree` chỉ đi nơi khác, hay git thấy một kho không phải kho đã xét
    if (top.out.split(/\r?\n/).slice(0, 3).some((p, i) => realpath(path.resolve(repo, p)) !== realpath([repo, ...vetted][i]))) throw new No('apart-fail');
    const head = (await run('rev-parse', '-q', '--verify', 'HEAD^{commit}')).out.trim();
    if (!head) throw new No('apart-empty');
    // submodule có cấu hình riêng, chưa xét, nên không vào
    const st = await run('status', '--porcelain', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=all');
    if (st.code) throw new No('apart-fail');

    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    if (!sameFolder(root)) throw new No('apart-fail');
    const name = `${slug(path.basename(repo), 24)}-${crypto.randomBytes(3).toString('hex')}`, dir = path.join(root, name), mark = 'refs/deskpocket/' + name;
    const isNew = async (/** @type {string} */ ref) => (await run('update-ref', ref, head, '0'.repeat(head.length))).code === 0; // chỉ khi chưa có
    /** @type {string[]} */ const refs = [];
    /** Hạn riêng: chạy cả khi đã hết giờ. Ref chỉ xóa khi còn trỏ đúng commit xuất phát. */
    const undo = async () => {
      const go = (/** @type {string[]} */ ...a) => git(repo, a, undefined, true).catch(() => {}); // còn sót gì thì lệnh sau vẫn chạy
      await go('worktree', 'remove', '-f', '-f', dir);
      await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
      await go('worktree', 'remove', '-f', '-f', dir); // hỏng nửa chừng thì git chỉ quên nó khi thư mục đã mất
      for (const r of refs) await go('update-ref', '-d', r, head);
    };
    try {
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
