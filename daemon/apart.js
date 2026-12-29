// @ts-check
// Bản riêng: một git worktree cho một việc, để việc sửa file trong cùng repo không phải chờ nhau. Đây là chỗ duy nhất daemon chạy `git`.
// `git` chạy ngoài sandbox của Claude Code, trên repo có thể không đáng tin, mà cấu hình của repo chạy được chương trình. Trên macOS nó có sandbox riêng (`boxed`). Luật: docs/ARCHITECTURE.md mục 7, điểm 22.
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plain } from '../src/find.js';
import { gitRoot, worktreeGit } from './mcp.js';
import { find } from './mcp-run.js';
import { PRIVATE_NAMES, WIN, oddName, readPlain, realpath } from './paths.js';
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
const SHARED = ['objects', 'refs', 'packed-refs', 'reftable', 'shallow']; // phần của kho thật mà chỗ dựng trỏ tới bằng symlink. Phần git ghi vào hay chép nội dung (`worktrees`, `info`, `logs`) thì không, xem `stand`

/** Không tạo được, kèm mã cho giao diện (APART_CODES của src/wire.js). */
class No extends Error { constructor(/** @type {string} */ code) { super(code); this.code = code; } }

/** Chữ thường không dấu, số và `-`, tối đa `max` ký tự, cắt giữa hai từ khi được: đi được vào tên nhánh và tên thư mục trên mọi máy. @param {string} s @param {number} max */
const slug = (s, max) => { const all = plain(s).replace(/[^a-z0-9]+/g, '-').replace(/^-/, ''), t = (all.length > max && all.slice(0, max + 1).replace(/-[^-]*$/, '') || all).slice(0, max).replace(/-$/, ''); return !t || oddName(t) ? 'viec' : t; }; // `con`, `nul`: thiết bị trên Windows

// Chỗ cất bí mật trong thư mục nhà mà `git` không được đọc: nó chép được nội dung file sang bản riêng, nơi agent đọc được. Thêm `.claude*`, xem `boxed`
const SECRET = [...PRIVATE_NAMES, '.config/gh', '.config/git/credentials', '.config/gcloud', '.azure', '.kube', '.docker', '.codex', '.deskpocket', 'Library/Keychains'];
/**
 * Tham số cho `sandbox-exec` (macOS) để chạy đúng một `git`: không mở được chương trình nào khác (bộ lọc, hook, `sh`), không mạng, không dừng được tiến trình ở ngoài, chỉ ghi vào `write`, không đọc chỗ cất bí mật.
 * Hệ điều hành xét đường dẫn thật, nên symlink không đi vòng được. Đường dẫn vào bằng `-D`, không ghép vào hồ sơ: tên thư mục do người khác đặt không sửa được luật.
 * Chỉ phủ `git`. Thao tác file bằng Node của daemon không nằm trong này. @param {string} bin @param {string} home
 * @param {string[]} write đường dẫn thật đã chốt lúc xét. Đừng tính lại ở đây: `.git` vừa bị tráo thành symlink thì nơi nó dẫn tới lại thành chỗ được ghi (ca S5c)
 */
export function boxed(bin, home, write) {
  let own = /** @type {string[]} */ ([]); try { own = fs.readdirSync(home).filter((n) => /^\.claude($|\.json|-)/i.test(n)); } catch {}
  const real = (/** @type {string} */ p) => { try { return fs.realpathSync.native(p); } catch { return p; } }; // sandbox so với tên đúng như trên đĩa, cả hoa thường
  home = real(home);
  const no = [...new Set([...SECRET, '.claude', ...own].map((n) => path.join(home, n)).flatMap((p) => [p, real(p)]))]; // `~/.ssh` hay là symlink vào repo dotfiles
  const all = (/** @type {string} */ k, /** @type {string[]} */ l) => l.map((_, i) => `(subpath (param "${k}${i}"))`).join(' ');
  const rules = ['(version 1)', '(allow default)', '(deny process-exec*)', '(allow process-exec* (literal (param "BIN")))', '(deny network*)',
    '(deny signal)', '(allow signal (target same-sandbox))', // `git worktree add` bị dừng thì tự dừng con của nó
    '(deny file-write*)', `(allow file-write* (literal "/dev/null") ${all('W', write)})`,
    `(deny file-read-data ${all('NO', no)} (prefix (param "JSON")) (prefix (param "DASH")))`];
  const vars = { BIN: real(bin), JSON: path.join(home, '.claude.json'), DASH: path.join(home, '.claude-'), ...Object.fromEntries([...write.map((p, i) => ['W' + i, p]), ...no.map((p, i) => ['NO' + i, p])]) };
  return ['-p', rules.join('\n'), ...Object.entries(vars).flatMap(([k, v]) => ['-D', `${k}=${v}`]), bin];
}

/** @typedef {{cwd: string, from: string, branch: string, dirty: number, undo: () => Promise<void>}} Apart `cwd`: chỗ card chạy · `from`: thư mục người dùng chọn · `dirty`: số file chưa commit của repo, không có ở bản riêng · `undo`: gỡ bản vừa tạo, chỉ khi chưa ai dùng nó */

/** @param {{home?: string, env?: NodeJS.ProcessEnv, ms?: number, box?: string}} [o] `ms`: trần cho cả lần tạo · `box`: `sandbox-exec`, rỗng là không có; chỉ test truyền vào */
export function createApart({ home = os.homedir(), env = process.env, ms = 120_000, box = process.platform === 'darwin' ? '/usr/bin/sandbox-exec' : '' } = {}) {
  const root = path.join(realpath(home), '.deskpocket-wt');
  /** @type {Promise<any>} */ let naming = Promise.resolve(); // đặt tên nhánh từng lần một
  /** @type {Set<() => void>} */ const live = new Set(); // cách dừng từng lệnh git đang chạy, trừ lệnh gỡ
  let closed = false, bin = '';
  /** @type {Promise<boolean>|null} */ let holds = null; // sandbox có chặn thật không, thử một lần

  /** `git` thật, không phải lệnh trung gian (`/usr/bin/git` của Apple mở một chương trình khác, sandbox sẽ chặn). Hỏi lại khi file đó không còn, như sau một lần nâng cấp. @param {number} end */
  async function realGit(end) {
    if (!bin || !fs.existsSync(bin)) bin = realpath(path.join((await git(HERE, ['--exec-path'], end, { undoing: true, bare: true })).out.trim(), 'git'));
    return bin;
  }

  /** Thử một lệnh mà chính hồ sơ này phải chặn. Nó chạy được là `sandbox-exec` không áp hồ sơ nữa: khi đó `git` sẽ chạy trần mà không ai biết. @param {string} git0 */
  const tight = (git0) => holds ??= new Promise((ok) => execFile(box, [...boxed(git0, realpath(home), []).slice(0, -1), '/usr/bin/true'], { timeout: 5000 }, (err) => {
    if (!err) console.error('sandbox-exec không chặn gì: tắt Bản riêng cho tới khi khởi động lại DeskPocket.');
    ok(!!err);
  }));

  /**
   * Một lệnh git ở `dir`. Không qua shell. Tiến trình đứng ở thư mục của daemon: đứng trong repo thì Windows chạy một `git.exe` đặt sẵn ở đó.
   * @param {string} dir @param {string[]} args @param {number} [end] hạn chót @param {{undoing?: boolean, pin?: Record<string, string>, write?: string[], bare?: boolean}} [o] `undoing`: lệnh gỡ, chạy cả khi daemon đang tắt · `pin`: kho đã xét · `write`: những chỗ lệnh này được ghi · `bare`: không đụng repo, chạy ngoài sandbox
   * @returns {Promise<{code: number|null, out: string, err: string}>}
   */
  async function git(dir, args, end = Date.now() + ms, { undoing = false, pin = {}, write = [], bare = !box } = {}) {
    const pre = bare ? [] : boxed(await realGit(end), realpath(home), write);
    if (!bare && !await tight(bin)) throw new No('apart-fail');
    if (closed && !undoing) throw new No('apart-fail');
    const e = { ...Object.fromEntries(Object.entries(env).filter(([k]) => !k.toUpperCase().startsWith('GIT_'))), LC_ALL: 'C', // git trả lời bằng ngôn ngữ của máy
      GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none', // repo tải một phần không được tự tải tiếp: `remote.*.uploadpack` là một chương trình
      GIT_LFS_SKIP_SMUDGE: '1', GIT_CEILING_DIRECTORIES: path.dirname(dir), // không leo lên một repo ở trên `dir`: chỉ repo đã xét mới được đọc
      GIT_COMMITTER_NAME: 'DeskPocket', GIT_COMMITTER_EMAIL: 'deskpocket@localhost', ...pin }; // tên trong reflog: `user.name` là chữ do repo viết
    const all = ['-C', dir, '-c', 'core.hooksPath=' + path.join(runDir(), 'no-hooks'), '-c', 'core.fsmonitor=false', '-c', 'safe.bareRepository=explicit', '-c', 'core.protectNTFS=true', '-c', 'core.protectHFS=true', '-c', 'worktree.useRelativePaths=false', ...LFS_OFF, ...args]; // `no-hooks` không bao giờ được tạo
    return new Promise((ok, no) => {
      const c = spawn(!bare ? box : WIN ? find('git', e) : 'git', [...pre, ...all], { cwd: HERE, env: e, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: !WIN });
      let size = 0, late = false;
      /** @type {Buffer[][]} */ const got = [[], []];
      const letGo = () => { c.stdout.destroy(); c.stderr.destroy(); };
      const kill = (/** @type {NodeJS.Signals} */ how) => { try { process.kill(-(/** @type {number} */ (c.pid)), how); } catch {} }; // cả nhóm: `git worktree add` mở thêm một `git` để chép file
      const stop = () => {
        late = true;
        if (c.exitCode !== null || c.signalCode) return letGo(); // PID đó có thể đã là của chương trình khác
        if (WIN) return void spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => c.kill());
        kill('SIGTERM'); // để `git` tự gỡ file `.lock` của nó
        const hard = setTimeout(() => { kill('SIGKILL'); letGo(); }, 1000);
        c.once('close', () => { clearTimeout(hard); kill('SIGKILL'); }); // chờ ống đóng chứ không chỉ chờ `git` thoát: con của nó còn đang gỡ khóa
      };
      const t = setTimeout(stop, Math.max(0, end - Date.now()));
      if (!undoing && args[0] !== 'update-ref') live.add(stop); // `update-ref` xong trong vài mili giây, giết giữa chừng thì sót ref hay `.lock`
      c.once('exit', () => setTimeout(letGo, 1000)); // bộ lọc của người dùng để lại tiến trình nền thì nó còn giữ ống; `git` đã xong thì đừng chờ nó
      [c.stdout, c.stderr].forEach((s, i) => s.on('data', (b) => { if ((size += b.length) > MAX_OUT) stop(); else got[i].push(b); }));
      c.once('error', (x) => { clearTimeout(t); live.delete(stop); if (!bare) console.error('Không chạy được sandbox-exec:', x); no(new No(bare && /** @type {any} */ (x).code === 'ENOENT' ? 'apart-no-git' : 'apart-fail')); });
      c.once('close', (code) => {
        clearTimeout(t); live.delete(stop);
        const [out, err] = got.map((l) => Buffer.concat(l).toString('utf8'));
        if (late) return no(new No('apart-fail'));
        if (!bare && /^sandbox-exec: /m.test(err)) { console.error('sandbox-exec không chạy được git:', err); return no(new No('apart-fail')); } // như khi daemon tự nó nằm trong một sandbox. Không lùi về chạy trần
        if (!bare && /cannot (exec|fork)/.test(err)) return no(new No('apart-filter')); // bộ lọc không `required` bị chặn thì git vẫn thoát mã 0 và chép file chưa lọc. Repo tự khai thì đã bị `vet` từ chối (`apart-program`), nên tới đây là cấu hình của máy
        if (!bare && code && /^fatal: unable to access .*: Operation not permitted$/m.test(err)) return no(new No('apart-config')); // `~/.gitconfig` nạp một file nằm trong `SECRET`
        ok({ code, out, err });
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

  /** Chỗ chứa mọi bản riêng, tạo khi cần. */
  const ownRoot = () => { fs.mkdirSync(root, { recursive: true, mode: 0o700 }); if (!sameFolder(root)) throw new No('apart-fail'); return root; };

  /**
   * Kho chung dựng riêng cho một lần tạo hay gỡ, ở chỗ lệnh trong sandbox không ghi được. Xét repo xong rồi để `git` đọc và ghi thẳng ở đó thì vẫn hở: một lệnh đang chạy tráo được
   * `commondir`, cả `.git` (đã đo), hay đặt symlink vào `worktrees/<tên>` để `git` ghi, xóa file ngoài repo. Nên `config` và `info` là bản đã đọc, `worktrees` là thư mục thật ở đây, xong
   * mới chuyển sang kho thật; không có `logs`, nên reflog của nhánh mới cũng ở lại đây. Ghi qua symlink chỉ còn `update-ref`: tráo `refs` thì ra ngoài được một file chỉ có mã commit, tên do daemon đặt.
   * Windows không có sandbox để mà thoát, và tạo symlink ở đó cần quyền: chỉ dùng chỗ này để xét. @param {string} main @param {Buffer|string} config @param {string[]} [shared]
   */
  function stand(main, config, shared = SHARED) {
    const near = (/** @type {string} */ d) => WIN || fs.statSync(d).dev === fs.statSync(main).dev; // cùng ổ thì mới chuyển được bằng một lần đổi tên. Linux: `/tmp` thường là ổ riêng
    const at = near(runDir()) ? runDir() : ownRoot();
    if (!near(at)) throw new No('apart-volume');
    const hold = fs.mkdtempSync(path.join(at, `.git-${process.pid}-`)); // dấu chấm đầu: `sweep` dọn theo tên này trong `~/.deskpocket-wt`, nên không bản riêng nào được trùng
    fs.writeFileSync(path.join(hold, 'config'), config);
    if (!WIN) {
      for (const n of shared) fs.symlinkSync(path.join(main, n), path.join(hold, n));
      for (const d of ['worktrees', 'info']) fs.mkdirSync(path.join(hold, d));
      fs.writeFileSync(path.join(hold, 'HEAD'), 'ref: refs/heads/.invalid\n'); // git đòi có, và không nhận symlink
    }
    return hold;
  }
  const drop = (/** @type {string} */ dir) => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {} };

  /**
   * Xét repo ở `repo` và dựng kho chung từ bản đã xét. Phải xong **trước** lệnh git đầu tiên ở repo: `rev-parse` thôi cũng đã đi theo `include.path`, và trên Windows đi tới một ổ
   * mạng là gửi thông tin đăng nhập (đã đo từng hướng). Vì thế chỉ đọc bằng Node và `git config --file`. Người gọi dọn `hold`.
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
    const gitDir = realpath(path.resolve(repo, to)), main = realpath(path.resolve(gitDir, line(gitDir, 'commondir') ?? '.'));
    const known = fs.realpathSync.native(main); // cùng chỗ đó, tên đúng hoa thường như trên đĩa: sandbox so theo tên này
    if (known.normalize().toLowerCase() !== main.normalize().toLowerCase()) throw new No('apart-fail');
    if (WIN) {
      if (line(main, 'objects', 'info', 'alternates')) throw new No('apart-remote'); // kho đó lại trỏ tiếp được tới kho khác
      let trees = /** @type {string[]} */ ([]); try { trees = fs.readdirSync(path.join(main, 'worktrees')); } catch {}
      for (const t of trees) for (const f of ['gitdir', 'commondir']) line(main, 'worktrees', t, f); // `worktree add` hỏi tới từng cái
    }
    const hold = stand(main, readPlain(path.join(main, 'config')) ?? '');
    try {
      const conf = path.join(hold, 'config'), own = path.join(hold, 'config.worktree');
      const config = (/** @type {string} */ f, /** @type {string[]} */ ...a) => git(HERE, ['config', '--file', f, '--no-includes', ...a], end, { write: [hold] });
      // sparse-checkout bật `worktreeConfig`: mỗi worktree thêm một file cấu hình, nằm trong repo
      const split = (await config(conf, '--type=bool', '--get', 'extensions.worktreeConfig')).out.trim() === 'true';
      if (split) {
        fs.writeFileSync(own, readPlain(path.join(gitDir, 'config.worktree')) ?? '');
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
      // Daemon tự đọc: `git worktree add` chép `sparse-checkout` sang bản riêng, mà nó là symlink tới chỗ cất token thì token vào nơi lệnh trong sandbox đọc được
      for (const [d, f] of [[main, 'attributes'], [main, 'exclude'], [gitDir, 'sparse-checkout']]) {
        const text = readPlain(path.join(d, 'info', f));
        if (text && !WIN) fs.writeFileSync(path.join(hold, 'info', f), text);
      }
      const look = { GIT_DIR: gitDir, GIT_COMMON_DIR: WIN ? main : hold, GIT_WORK_TREE: repo };
      // `look`: lệnh chỉ đọc, cần HEAD và index của worktree đang đứng. `act`: lệnh ghi, không đụng `gitDir`; git tìm chỗ ghi ref và reflog theo GIT_DIR, bỏ qua GIT_COMMON_DIR
      return { gitDir, main, known, hold, own: split && !WIN ? own : null, look, act: actIn(hold, look) };
    } catch (err) { drop(hold); throw err; }
  }
  const actIn = (/** @type {string} */ hold, /** @type {Record<string, string>} */ look) => WIN ? look : { ...look, GIT_DIR: hold, GIT_COMMON_DIR: hold };

  /** @param {string} from đã qua `resolveFolder` @param {string} title @returns {Promise<Apart>} */
  async function make(from, title) {
    if (WIN && from.startsWith('\\\\')) throw new No('apart-remote'); // ổ mạng gắn chữ cái cũng thành dạng này qua `realpath`
    const end = Date.now() + ms, repo = gitRoot(from).top;
    const v = /(\d+)\.(\d+)/.exec((await git(HERE, ['--version'], end, { bare: true })).out);
    if (!v || Number(v[1]) < OLD[0] || (Number(v[1]) === OLD[0] && Number(v[2]) < OLD[1])) throw new No('apart-no-git');
    if (`${from}${path.sep}`.startsWith(path.join(repo, '.git') + path.sep)) throw new No('apart-repo');
    const kho = await vet(repo, end);
    try { return await build(from, title, repo, kho, end); } finally { drop(kho.hold); }
  }

  /** @param {string} from @param {string} title @param {string} repo @param {Awaited<ReturnType<typeof vet>>} kho @param {number} end @returns {Promise<Apart>} */
  async function build(from, title, repo, { gitDir, main, known, hold, own, look, act }, end) {
    // Lệnh duy nhất chưa ghim, để git tự tìm kho và tự xét chủ của thư mục (`safe.directory`, bỏ qua khi có GIT_DIR). Nó đọc cấu hình mà không chạy chương trình nào.
    const top = await git(repo, ['rev-parse', '--show-toplevel', '--absolute-git-dir', '--git-common-dir'], end);
    if (top.code) throw new No(/not a git repository|work tree/.test(top.err) ? 'apart-repo' : 'apart-fail');
    // khác là `core.worktree` chỉ đi nơi khác, hay git thấy một kho không phải kho đã xét
    if (top.out.split(/\r?\n/).slice(0, 3).some((p, i) => realpath(path.resolve(repo, p)) !== realpath([repo, gitDir, main][i]))) throw new No('apart-fail');
    const head = (await git(repo, ['rev-parse', '-q', '--verify', 'HEAD^{commit}'], end, { pin: look })).out.trim();
    if (!head) throw new No('apart-empty');
    // submodule có cấu hình riêng, chưa xét, nên không vào
    const st = await git(repo, ['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=all'], end, { pin: look });
    if (st.code) throw new No('apart-fail');

    ownRoot();
    const name = `${slug(path.basename(repo), 24)}-${crypto.randomBytes(3).toString('hex')}`, dir = path.join(root, name), trees = path.join(main, 'worktrees'), mark = 'refs/deskpocket/' + name;
    /** Chỗ sắp ghi trong kho thật phải đúng là nó: `refs/heads/deskpocket` là symlink thì git tạo file ở nơi symlink dẫn tới. Tráo ngay sau bước này thì vẫn lọt; Node không có `renameat` để đóng hẳn. */
    const still = () => {
      for (const d of ['', 'worktrees', 'refs', 'refs/heads', 'refs/heads/deskpocket', 'refs/deskpocket', 'reftable']) {
        const p = path.join(main, d);
        let has = true;
        try { fs.lstatSync(p); } catch (/** @type {any} */ e) { if (!['ENOENT', 'ENOTDIR'].includes(e.code)) throw e; has = false; } // ENOTDIR: repo `reftable` có `refs/heads` là một file
        if (has ? realpath(p) !== p : !d) throw new No('apart-fail'); // symlink cụt thì `realpath` ném lỗi, cũng là từ chối
      }
    };
    const refsOf = (/** @type {string} */ at) => [at, path.join(known, 'refs'), path.join(known, 'reftable')]; // chỗ `update-ref` ghi: kho dựng riêng và ref của kho thật. Không có `config`, `hooks`, `objects`, `packed-refs`
    const isNew = async (/** @type {string} */ ref) => (still(), await git(repo, ['update-ref', ref, head, '0'.repeat(head.length)], Date.now() + 10_000, { pin: act, write: refsOf(hold) })).code === 0; // chỉ khi chưa có
    /** @type {string[]} */ const refs = [];
    const config = fs.readFileSync(path.join(hold, 'config'));
    /** Có thể gọi rất lâu sau khi `hold` đã dọn, nên dựng lại. Không bao giờ ném lỗi. Hạn riêng: chạy cả khi đã hết giờ. Ref chỉ xóa khi còn trỏ đúng commit xuất phát. */
    const undo = async () => {
      const until = Date.now() + 15_000;
      await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
      // Xóa ref thì git ghi lại cả `packed-refs`, đi theo symlink, mà tên ref trong đó do repo đặt (đã đo): không trỏ tới nó. Ai vừa gói ref thì nhánh còn lại, không hại gì
      let again = '';
      try {
        again = stand(main, config, SHARED.filter((n) => n !== 'packed-refs'));
        // Xóa thẳng trong repo thì đi theo symlink đặt ở đó được; đổi tên thì chỉ dời chính cái symlink. Windows: có thể khác ổ, và không có sandbox
        try { WIN ? drop(path.join(trees, name)) : fs.renameSync(path.join(trees, name), path.join(again, 'bo')); } catch {}
        try { fs.rmdirSync(trees); } catch {} // chỉ mất khi rỗng, như git tự làm
        for (const r of refs) {
          still();
          if (WIN) fs.rmSync(path.join(main, r + '.lock'), { force: true }); // ở đây `git` bị giết ngang nên không tự gỡ khóa. Nhánh vừa tạo nên không ai khác giữ
          await git(repo, ['update-ref', '-d', r, head], until, { undoing: true, pin: actIn(again, look), write: refsOf(again) }).catch(() => {}); // còn sót gì thì lệnh sau vẫn chạy
        }
      } catch {} finally { if (again) drop(again); }
    };
    try {
      const branch = await (naming = naming.catch(() => {}).then(async () => {
        const want = 'deskpocket/' + slug(title, 40);
        for (let n = 1; n < 1000; n++) {
          const b = n > 1 ? `${want}-${n}` : want;
          if (await isNew('refs/heads/' + b)) return b;
          if ((await git(repo, ['show-ref', '--verify', '-q', 'refs/heads/' + b], end, { pin: act })).code) break; // không phải vì trùng tên
        }
        if (!(await git(repo, ['show-ref', '--verify', '-q', 'refs/heads/deskpocket'], end, { pin: act })).code) throw new No('apart-name'); // có nhánh tên đó thì git không tạo được `deskpocket/…`
        throw new No('apart-fail');
      }));
      refs.push('refs/heads/' + branch);
      // Trong lúc chép, `git` khóa nhánh và `packed-refs`: dừng giữa chừng là sót khóa trong repo (1 trên 2.400 lần), còn symlink thì dẫn khóa ra ngoài. Nên nó chỉ thấy một `refs` riêng, có đúng nhánh vừa tạo.
      const at = (/** @type {string} */ f) => path.join(hold, f);
      if (!WIN) {
        fs.unlinkSync(at('packed-refs')); fs.renameSync(at('refs'), at('refs-that'));
        fs.mkdirSync(at('refs/heads/deskpocket'), { recursive: true }); fs.writeFileSync(at('refs/heads/' + branch), head + '\n');
      }
      const add = await git(repo, ['worktree', 'add', '-q', dir, branch], end, { pin: act, write: [hold, dir] });
      if (add.code) throw new No(/file ?name too long/i.test(add.err) ? 'apart-long' : 'apart-fail');
      if (!WIN) {
        fs.rmSync(at('refs'), { recursive: true }); fs.renameSync(at('refs-that'), at('refs'));
        const made = at('worktrees/' + fs.readdirSync(at('worktrees'))[0]);
        if (own) fs.copyFileSync(own, path.join(made, 'config.worktree')); // git tự chép khi repo bật `worktreeConfig`, mà kho dựng riêng thì tắt
        fs.writeFileSync(path.join(dir, '.git'), `gitdir: ${path.join(trees, name)}\n`);
        still(); fs.mkdirSync(trees, { recursive: true }); still();
        fs.renameSync(made, path.join(trees, name)); // tên này tới giờ mới hiện ra trong repo; có ai đặt sẵn gì ở đó thì hỏng, không ghi đè. `isNew` dưới đây xét lại ngay
      }
      if (!await isNew(mark)) throw new No('apart-fail');
      refs.push(mark);
      if (closed) throw new No('apart-fail'); // daemon tắt đúng lúc ghi mốc: lệnh đó không bị dừng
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
