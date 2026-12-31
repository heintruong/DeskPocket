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
import { NoSwap, above, changed, fold, gently, gist, goodPath, late, looker, mend, merge, stow, sum, swap, whole } from './bring.js';
import { createClear } from './clear.js';
import { gitRoot, worktreeGit } from './mcp.js';
import { find } from './mcp-run.js';
import { PRIVATE_NAMES, WIN, oddName, readPlain, realpath } from './paths.js';
import { alive, runDir, startedAt, startedAtNow } from './rundir.js';
import { sameFolder } from './security.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAX_OUT = 64 * 1024 * 1024; // byte `git` được in ra
// Khóa trong cấu hình của repo mà có thì không tạo. Chương trình git chạy lúc tạo và không tắt được bằng tham số: bộ lọc nội dung, hook khai trong cấu hình (git 2.54 trở đi, `core.hooksPath` không tắt được).
// Và mọi lời nạp thêm file: `includeIf` tắt lúc xét mà bật lúc chép, vì git chép file khi đứng ở nhánh khác, thư mục khác.
const REFUSED = /^(filter\..*\.(clean|smudge|process)|hook\..*\.command|include(if\..*)?\.path)$/s;
const FAR = /[\\/]{2}|\?\?/; // chữ dẫn tới ổ mạng hay thiết bị trên Windows: `//máy/x`, `\\máy\x`, `\??\UNC\…`
const LFS_OFF = ['clean=', 'smudge=', 'process=', 'required=false'].flatMap((v) => ['-c', 'filter.lfs.' + v]); // git-lfs của người dùng vẫn mở chương trình mà cấu hình của repo chỉ ra (`lfs.extension.*`, `lfs.customtransfer.*`)
const OLD = [2, 26]; // cũ hơn thì không nhận
const PLAIN = ['-c', 'core.safecrlf=false', '-c', 'core.sparseCheckout=false', '-c', 'core.quotePath=false']; // `safecrlf=true` của người dùng làm lệnh hỏng; index dựng tạm không được giấu file nào
const SHARED = ['objects', 'refs', 'packed-refs', 'reftable', 'shallow']; // phần của kho thật mà chỗ dựng trỏ tới bằng symlink. Phần git ghi vào hay chép nội dung (`worktrees`, `info`, `logs`) thì không, xem `stand`

const MAX_MERGE = 16 * 1024 * 1024; // byte của một file mà daemon gộp nội dung; lớn hơn thì vướng
const MAX_INDEX = 1024 * 1024 * 1024;
// File cấu hình mà người dùng nên biết là vừa đổi: đưa về như mọi file, nhưng card nêu tên. Công cụ đọc chúng rồi tự chạy lệnh trong đó, còn `.gitignore` quyết file nào git bỏ qua.
// `.claude` hay `.vscode` mà là một mục git ghi được thì nó là symlink: cấu hình thật nằm ở nơi nó dẫn tới.
const AUTO = [/(^|\/)(\.mcp\.json|\.envrc|\.gitignore|\.pre-commit-config\.yaml|\.claude\/settings(\.local)?\.json|\.cursor\/(mcp|hooks)\.json|\.vscode\/(tasks|settings|launch)\.json|\.devcontainer(\/devcontainer)?\.json|\.claude(\/hooks)?|\.vscode|\.cursor|\.husky|\.devcontainer)$/i,
  /(^|\/)(\.claude\/hooks|\.devcontainer|\.husky)\/.+$/i]; // thứ nằm trong một thư mục thì đứng sau: có thể nhiều, mà card chỉ nêu vài tên đầu
const deep = (/** @type {string} */ p) => p.split('/').length;
/** Tên các file như vậy trong phần đã đổi, thứ đáng xem nhất trước. Xóa thì chỉ `.gitignore` là đáng nói. @param {{p: string, theirs: any}[]} files */
const autos = (files) => { const l = files.filter((f) => f.theirs || /(^|\/)\.gitignore$/i.test(f.p)).map((f) => f.p).sort((a, b) => deep(a) - deep(b) || (a < b ? -1 : 1)); return [...new Set(AUTO.flatMap((re) => l.filter((p) => re.test(p))))]; };

/** Không được, kèm mã cho giao diện (APART_CODES, BRING_CODES của src/wire.js) và tên file có liên quan. */
class No extends Error { constructor(/** @type {string} */ code, /** @type {string[]} */ files = []) { super(code); this.code = code; this.files = files; } }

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

/** @param {{home?: string, env?: NodeJS.ProcessEnv, ms?: number, box?: string, shelves?: {times: number, size: number}}} [o] `ms`: trần cho cả lần tạo · `box`: `sandbox-exec`, rỗng là không có · `shelves`: trần của `shelf`, số lần và byte cho mỗi bản riêng. Hai thứ sau chỉ test truyền vào */
export function createApart({ home = os.homedir(), env = process.env, ms = 120_000, box = process.platform === 'darwin' ? '/usr/bin/sandbox-exec' : '', shelves = { times: 200, size: 1024 ** 3 } } = {}) {
  const root = path.join(realpath(home), '.deskpocket-wt');
  /** @type {Promise<any>} */ let naming = Promise.resolve(); // đặt tên nhánh từng lần một
  /** @type {Set<() => void>} */ const live = new Set(); // cách dừng từng lệnh git đang chạy, trừ lệnh gỡ
  /** @type {Set<string>} */ const swapping = new Set(); // lần tráo đang chạy ở chính daemon này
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
   * @param {string} dir @param {string[]} args @param {number} [end] hạn chót @param {{undoing?: boolean, input?: string|Buffer, pin?: Record<string, string>, write?: string[], bare?: boolean, each?: (b: Buffer) => void, born?: (pid: number) => void}} [o] `undoing`: lệnh gỡ, chạy cả khi daemon đang tắt · `input`: cho đầu vào của lệnh · `pin`: kho đã xét · `write`: những chỗ lệnh này được ghi · `bare`: không đụng repo, chạy ngoài sandbox · `each`: nhận phần in ra từng khúc, không giữ lại và không trần · `born`: gọi ngay khi vừa chạy, với PID của nó
   * @returns {Promise<{code: number|null, out: string, raw: Buffer, err: string}>} `raw`: `out` chưa giải mã
   */
  async function git(dir, args, end = Date.now() + ms, { undoing = false, input, pin = {}, write = [], bare = !box, each, born } = {}) {
    const pre = bare ? [] : boxed(await realGit(end), realpath(home), write);
    if (!bare && !await tight(bin)) throw new No('apart-fail');
    if (closed && !undoing) throw new No('apart-fail');
    const e = { ...Object.fromEntries(Object.entries(env).filter(([k]) => !k.toUpperCase().startsWith('GIT_'))), LC_ALL: 'C', // git trả lời bằng ngôn ngữ của máy
      GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none', // repo tải một phần không được tự tải tiếp: `remote.*.uploadpack` là một chương trình
      GIT_NO_REPLACE_OBJECTS: '1', // `refs/replace` nằm ở chỗ lệnh của agent ghi được: thay `HEAD` bằng một commit giả là phần chưa commit của người dùng thành "đã commit". Commit-graph (tắt ở `all`) cũng vậy
      GIT_LFS_SKIP_SMUDGE: '1', GIT_CEILING_DIRECTORIES: path.dirname(dir), // không leo lên một repo ở trên `dir`: chỉ repo đã xét mới được đọc
      GIT_COMMITTER_NAME: 'DeskPocket', GIT_COMMITTER_EMAIL: 'deskpocket@localhost', ...pin }; // tên trong reflog: `user.name` là chữ do repo viết
    const all = ['-C', dir, '-c', 'core.hooksPath=' + path.join(runDir(), 'no-hooks'), '-c', 'core.fsmonitor=false', '-c', 'core.commitGraph=false', '-c', 'safe.bareRepository=explicit', '-c', 'core.protectNTFS=true', '-c', 'core.protectHFS=true', '-c', 'worktree.useRelativePaths=false', ...LFS_OFF, ...args]; // `no-hooks` không bao giờ được tạo
    return new Promise((ok, no) => {
      const c = spawn(!bare ? box : WIN ? find('git', e) : 'git', [...pre, ...all], { cwd: HERE, env: e, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, detached: !WIN });
      if (c.pid) born?.(c.pid);
      c.stdin.on('error', () => {}).end(input); // `git` thoát trước khi đọc hết: mã thoát nói rồi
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
      const take = (/** @type {Buffer} */ b) => { try { if (!late) each?.(b); } catch (e) { console.error('Không nhận được phần git in ra:', e); stop(); } }; // `each` ghi file: đĩa đầy mà ném ra khỏi callback này thì cả daemon thoát
      [c.stdout, c.stderr].forEach((s, i) => s.on('data', (b) => { if (each && !i) take(b); else if ((size += b.length) > MAX_OUT) stop(); else got[i].push(b); }));
      c.once('error', (x) => { clearTimeout(t); live.delete(stop); if (!bare) console.error('Không chạy được sandbox-exec:', x); no(new No(bare && /** @type {any} */ (x).code === 'ENOENT' ? 'apart-no-git' : 'apart-fail')); });
      c.once('close', (code) => {
        clearTimeout(t); live.delete(stop);
        const [raw, err] = got.map((l) => Buffer.concat(l)).map((b, i) => i ? b.toString('utf8') : b), out = raw.toString('utf8');
        if (late) return no(new No('apart-fail'));
        if (!bare && /^sandbox-exec: /m.test(err)) { console.error('sandbox-exec không chạy được git:', err); return no(new No('apart-fail')); } // như khi daemon tự nó nằm trong một sandbox. Không lùi về chạy trần
        if (!bare && /cannot (exec|fork)/.test(err)) return no(new No('apart-filter')); // bộ lọc không `required` bị chặn thì git vẫn thoát mã 0 và chép file chưa lọc. Repo tự khai thì đã bị `vet` từ chối (`apart-program`), nên tới đây là cấu hình của máy
        if (!bare && code && /^fatal: unable to access .*: Operation not permitted$/m.test(err)) return no(new No('apart-config')); // `~/.gitconfig` nạp một file nằm trong `SECRET`
        ok({ code, out, raw: /** @type {Buffer} */ (raw), err });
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
   * Đọc các object `ids` rồi tự băm lại, chỉ trả thứ đúng với mã của nó. `git` gần như không bao giờ tự xét: cây con, blob nó tin theo tên file object, theo `.idx`, `multi-pack-index`, `alternates`, mà cả bốn nằm ở
   * chỗ lệnh của agent ghi được. Băm byte nhận về thì object đến từ đâu cũng vậy. @param {string} dir @param {string[]} ids @param {number} end @param {Record<string, string>} pin
   * @param {boolean|string} [keep] true: giữ nội dung, cho cây và commit · tên thư mục: ghi mỗi nội dung ra một file ở đó, tên là mã
   */
  async function genuine(dir, ids, end, pin, keep = false) {
    const good = /** @type {Map<string, {type: string, body: Buffer}>} */ (new Map());
    let head = '', left = 0, id = '', type = '', h = crypto.createHash('sha1'), body = /** @type {Buffer[]} */ ([]), fd = -1;
    const shut = () => { if (fd >= 0) fs.closeSync(fd); fd = -1; };
    const each = (/** @type {Buffer} */ b) => {
      while (b.length) {
        if (!left) { // `<mã> <loại> <cỡ>`, nội dung, xuống dòng; không có thì chỉ `<mã> missing`
          const n = b.indexOf(10); head += b.toString('latin1', 0, n < 0 ? b.length : n);
          if (n < 0) return;
          const m = /^(\w+) (\w+) (\d+)$/.exec(head); head = ''; b = b.subarray(n + 1);
          if (m) { [, id, type] = m; left = Number(m[3]) + 1; body = []; h = crypto.createHash(id.length === 40 ? 'sha1' : 'sha256').update(`${type} ${m[3]}\0`); if (typeof keep === 'string') { shut(); fd = fs.openSync(path.join(keep, id), 'w', 0o600); } }
          continue;
        }
        const x = b.subarray(0, left - 1); h.update(x); if (keep === true) body.push(x); else if (keep) fs.writeSync(fd, x);
        const n = Math.min(b.length, left); b = b.subarray(n);
        if (!(left -= n) && h.digest('hex') === id) good.set(id, { type, body: Buffer.concat(body) });
      }
    };
    const r = await git(dir, ['cat-file', '--batch'], end, { pin, input: [...new Set(ids)].map((x) => x + '\n').join(''), ...(keep !== true && { each }) }).finally(shut); // object hỏng thì git dừng ở đó: phần sau coi như không có
    if (keep === true) each(r.raw);
    return good;
  }
  /** Các file nằm ngay trong những thư mục `dirs` và ở gốc của commit hay cây `top`: đường dẫn → mã băm, đọc từ những cây đã băm lại. null khi có cây thiếu hay không đúng mã. @param {string} dir @param {string} top @param {Set<string>} dirs @param {number} end @param {Record<string, string>} pin */
  async function entries(dir, top, dirs, end, pin) {
    const out = /** @type {Map<string, string>} */ (new Map()), more = new Set(dirs); // `more`: mỗi thư mục vào một lần, vì cây agent tự dựng lặp được một tên cả nghìn lần ở mỗi tầng
    // Hỏi trước mọi cây theo tên trong một lệnh: thư mục sâu thì mỗi tầng một lệnh là lâu. Git đi theo cây giả thì ra mã khác, không có trong `got`, và vòng dưới hỏi lại theo đúng mã
    const got = await genuine(dir, [top, top + '^{tree}', ...[...dirs].filter((d) => !d.includes('\n')).map((d) => top + ':' + d)], end, pin, true);
    for (let todo = [{ at: '', id: top }], first = true; todo.length; first = false) {
      const next = [], miss = todo.filter((t) => !got.has(t.id));
      if (miss.length) for (const [k, v] of await genuine(dir, miss.map((t) => t.id), end, pin, true)) got.set(k, v);
      for (const { at, id } of todo) {
        const o = got.get(id), tree = first && o?.type === 'commit' && /^tree ([0-9a-f]+)\n/.exec(o.body.toString('latin1'))?.[1];
        if (tree) { next.push({ at, id: tree }); continue; }
        if (o?.type !== 'tree') return null;
        for (let i = 0, b = o.body; i < b.length;) {
          const sp = b.indexOf(32, i), nul = b.indexOf(0, sp), to = nul + 1 + id.length / 2;
          if (sp < 0 || nul < 0 || to > b.length) return null;
          const p = (at && at + '/') + b.toString('utf8', sp + 1, nul), oid = b.toString('hex', nul + 1, to);
          if (b.toString('latin1', i, sp) !== '40000') out.set(p, oid); else if (more.delete(p)) next.push({ at: p, id: oid });
          i = to;
        }
      }
      todo = next;
    }
    return out;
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
  /**
   * Điều daemon tự nhớ về bản riêng ở `dir`. `repo`: nó là của repo nào · `mark`: mốc, phần của bản riêng đã đưa về tới đâu ·
   * `start`: commit của thư mục chính lúc tạo bản riêng, không bao giờ dời; bản riêng cũ không có. Chỉ thứ trong commit này là chắc chắn không do lệnh của bản riêng commit ·
   * `risky`: file mà nội dung ở mốc là của người dùng, chưa commit, chứ không phải daemon đặt vào thư mục chính (Claude chép nó sang bản riêng chẳng hạn): thay hay xóa nó theo bản riêng là
   * mất phần của họ. Không có danh sách thì là mọi file ở mốc mà nội dung không nằm trong commit · `back`: lần đưa về gần nhất dở và đã trả lại, `done`: đã đưa xong bấy nhiêu file, khi daemon chết trước lúc nói được với card.
   * `old`: chỗ giữ bản cũ của lần `done` đó · `by`: daemon nào tạo nó · `leaving`: đang xóa, hay xóa dở (daemon/clear.js). Để ngoài repo vì ref `refs/deskpocket/<tên>` nằm ở chỗ lệnh của agent ghi được: dời nó đi là đổi được phần nào bị coi là mới. Ref đó chỉ còn để git không dọn nội dung của mốc.
   * @typedef {{repo?: string, kho?: string, mark: string, start?: string, risky?: string[], back?: boolean, done?: number, old?: Old, by?: number, leaving?: import('./clear.js').Leaving}} Tag
   * @typedef {{n: number, at: string}} Old `n` file ở thư mục chính đã bị thay hay xóa mà bản cũ được giữ, ở thư mục `at`
   */
  const tag = (/** @type {string} */ dir) => path.join(root, '.moc-' + path.basename(dir)), jot = (/** @type {string} */ p, /** @type {any} */ data) => fs.writeFileSync(p, JSON.stringify(data), { mode: 0o600, flush: true });
  const rewrite = (/** @type {string} */ p, /** @type {any} */ data) => { jot(p + '.tmp', data); fs.renameSync(p + '.tmp', p); }; // chết giữa chừng thì bản cũ còn nguyên
  const note = (/** @type {string} */ dir, /** @type {Tag} */ t) => rewrite(tag(dir), t);
  /** @param {string} dir @returns {Tag|null} null: bản riêng tạo từ trước khi có file này */
  const noted = (dir) => {
    const s = readPlain(tag(dir), MAX_INDEX);
    if (!s) return null;
    try { const t = JSON.parse(s.toString('utf8')); if (/^[0-9a-f]{40,64}$/.test(t.mark) && ['string', 'undefined'].includes(typeof t.repo) && (t.start === undefined || /^[0-9a-f]{40,64}$/.test(t.start)) && (t.risky === undefined || Array.isArray(t.risky))) return t; } catch {}
    throw new No('apart-mark');
  };
  const drop = (/** @type {string} */ dir) => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {} };

  /** Một file con trỏ của git; không có thì null. @param {string[]} p */
  const line = (...p) => {
    const s = readPlain(path.join(...p))?.toString('utf8').replace(/[\r\n]+$/, '');
    if (s === undefined) return null;
    if (/[\0\uFFFD]/.test(s)) throw new No('apart-fail'); // byte không phải UTF-8: git đi tới một chỗ khác chỗ daemon thấy
    if (WIN && FAR.test(s)) throw new No('apart-remote');
    return s;
  };
  /** Kho của repo ở `repo`, chỉ bằng Node. `known`: cùng chỗ với `main`, tên đúng hoa thường như trên đĩa, vì sandbox so theo tên này. @param {string} repo */
  function where(repo) {
    const dot = path.join(repo, '.git'), st = fs.lstatSync(dot, { throwIfNoEntry: false });
    if (!st) throw new No('apart-repo');
    if (WIN && st.isSymbolicLink()) throw new No('apart-remote');
    const to = fs.statSync(dot).isDirectory() ? dot : /^gitdir: (.+)$/.exec(line(dot) ?? '')?.[1];
    if (!to) throw new No('apart-repo');
    const gitDir = realpath(path.resolve(repo, to)), main = realpath(path.resolve(gitDir, line(gitDir, 'commondir') ?? '.'));
    const known = fs.realpathSync.native(main);
    if (known.normalize().toLowerCase() !== main.normalize().toLowerCase()) throw new No('apart-fail');
    return { gitDir, main, known };
  }

  /**
   * Xét repo ở `repo` và dựng kho chung từ bản đã xét. Phải xong **trước** lệnh git đầu tiên ở repo: `rev-parse` thôi cũng đã đi theo `include.path`, và trên Windows đi tới một ổ
   * mạng là gửi thông tin đăng nhập (đã đo từng hướng). Vì thế chỉ đọc bằng Node và `git config --file`. Người gọi dọn `hold`.
   * @param {string} repo @param {number} end
   */
  async function vet(repo, end) {
    const { gitDir, main, known } = where(repo);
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

  /** Chỗ sắp ghi trong kho thật phải đúng là nó: `refs/heads/deskpocket` là symlink thì git tạo file ở nơi symlink dẫn tới. Tráo ngay sau bước này thì vẫn lọt; Node không có `renameat` để đóng hẳn. */
  const still = (/** @type {string} */ main, more = /** @type {string[]} */ ([])) => {
    for (const d of ['', 'worktrees', 'refs', 'refs/heads', 'refs/heads/deskpocket', 'refs/deskpocket', 'reftable', ...more]) {
      const p = path.join(main, d);
      let has = true;
      try { fs.lstatSync(p); } catch (/** @type {any} */ e) { if (!['ENOENT', 'ENOTDIR'].includes(e.code)) throw e; has = false; } // ENOTDIR: repo `reftable` có `refs/heads` là một file
      if (has ? realpath(p) !== p : !d) throw new No('apart-fail'); // symlink cụt thì `realpath` ném lỗi, cũng là từ chối
    }
  };
  const refsAt = (/** @type {string} */ hold, /** @type {string} */ known) => [hold, path.join(known, 'refs'), path.join(known, 'reftable')]; // chỗ `update-ref` ghi: kho dựng riêng và ref của kho thật. Không có `config`, `hooks`, `objects`, `packed-refs`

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
    const refsOf = (/** @type {string} */ at) => refsAt(at, known);
    const isNew = async (/** @type {string} */ ref) => (still(main), await git(repo, ['update-ref', '--no-deref', ref, head, '0'.repeat(head.length)], Date.now() + 10_000, { pin: act, write: refsOf(hold) })).code === 0; // chỉ khi chưa có. `--no-deref`, ở mọi `update-ref`: agent đặt sẵn được một ref trỏ sang nhánh của người dùng
    /** @type {string[]} */ const refs = [];
    const config = fs.readFileSync(path.join(hold, 'config'));
    /** Có thể gọi rất lâu sau khi `hold` đã dọn, nên dựng lại. Không bao giờ ném lỗi. Hạn riêng: chạy cả khi đã hết giờ. Ref chỉ xóa khi còn trỏ đúng commit xuất phát. */
    const undo = async () => {
      const until = Date.now() + 15_000;
      await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
      fs.rmSync(tag(dir), { force: true });
      // Xóa ref thì git ghi lại cả `packed-refs`, đi theo symlink, mà tên ref trong đó do repo đặt (đã đo): không trỏ tới nó. Ai vừa gói ref thì nhánh còn lại, không hại gì
      let again = '';
      try {
        again = stand(main, config, SHARED.filter((n) => n !== 'packed-refs'));
        // Xóa thẳng trong repo thì đi theo symlink đặt ở đó được; đổi tên thì chỉ dời chính cái symlink. Windows: có thể khác ổ, và không có sandbox
        try { WIN ? drop(path.join(trees, name)) : fs.renameSync(path.join(trees, name), path.join(again, 'bo')); } catch {}
        try { fs.rmdirSync(trees); } catch {} // chỉ mất khi rỗng, như git tự làm
        for (const r of refs) {
          still(main);
          if (WIN) fs.rmSync(path.join(main, r + '.lock'), { force: true }); // ở đây `git` bị giết ngang nên không tự gỡ khóa. Nhánh vừa tạo nên không ai khác giữ
          await git(repo, ['update-ref', '--no-deref', '-d', r, head], until, { undoing: true, pin: actIn(again, look), write: refsOf(again) }).catch(() => {}); // còn sót gì thì lệnh sau vẫn chạy
        }
      } catch {} finally { if (again) drop(again); }
    };
    try {
      const branch = await (naming = naming.catch(() => {}).then(async () => {
        const want = 'deskpocket/' + slug(title, 40);
        for (let n = 1; n < 1000; n++) {
          const b = n > 1 ? `${want}-${n}` : want;
          if (await isNew('refs/heads/' + b)) return b;
          if ((await git(repo, ['show-ref', '--verify', '-q', 'refs/heads/' + b], end, { pin: act })).code && (await git(repo, ['symbolic-ref', '-q', 'refs/heads/' + b], end, { pin: act })).code) break; // không phải vì trùng tên, kể cả với một ref trỏ tới nhánh chưa có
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
        still(main); fs.mkdirSync(trees, { recursive: true }); still(main);
        fs.renameSync(made, path.join(trees, name)); // tên này tới giờ mới hiện ra trong repo; có ai đặt sẵn gì ở đó thì hỏng, không ghi đè. `isNew` dưới đây xét lại ngay
      }
      if (!await isNew(mark)) throw new No('apart-fail');
      refs.push(mark);
      note(dir, { repo, kho: known, mark: head, start: head, risky: [], by: process.pid });
      if (closed) throw new No('apart-fail'); // daemon tắt đúng lúc ghi mốc: lệnh đó không bị dừng
      let cwd;
      try { cwd = realpath(path.join(dir, path.relative(repo, from))); } catch { throw new No('apart-sub'); } // thư mục con chưa từng commit
      if (cwd !== dir && !cwd.startsWith(dir + path.sep) || !ours(cwd)) throw new No('apart-sub'); // trong commit nó là symlink, hay là file
      return { cwd, from, branch, dirty: st.out.split('\0').length - 1, undo };
    } catch (err) { await undo(); throw err; }
  }

  /**
   * Chụp bản riêng ở `dir` vào một bản chép của index của nó, rồi so với mốc. Index thật không đổi. Chỉ dùng lệnh nền: chúng không đọc `diff.external`, `textconv`, merge driver.
   * Repo git lồng bên trong có cấu hình riêng chưa ai xét, nên không vào; `--ignore-submodules=dirty` để git không mở một `git status` trong đó.
   * @param {string} dir @param {Awaited<ReturnType<typeof vet>>} kho @param {number} end @param {boolean} keep ghi nội dung vào kho thật, để dời mốc được; không thì chỉ tính mã băm
   */
  async function snap(dir, { gitDir, main, known, hold, look }, end, keep) {
    if (keep) still(main, ['objects']);
    const index = path.join(hold, 'index'), was = path.join(gitDir, 'index'), had = readPlain(was, MAX_INDEX);
    if (had) { fs.writeFileSync(index, had); const at = Math.floor(fs.statSync(was).mtimeMs / 1000); fs.utimesSync(index, at, at); } // file sửa cùng lúc với index thì git đọc lại nội dung, theo giờ của index
    const pin = { ...look, GIT_INDEX_FILE: index }, write = keep ? [hold, path.join(known, 'objects')] : [hold], ref = 'refs/deskpocket/' + path.basename(dir);
    const run = async (/** @type {string[]} */ args, /** @type {Buffer|undefined} */ input = undefined) => { const r = await git(dir, [...PLAIN, ...args], end, { pin, write, input }); if (r.code) { console.error('git', args[0], 'hỏng ở bản riêng:', r.err); throw new No('apart-fail'); } return r; };
    const id = async (/** @type {string} */ x) => (await git(dir, ['rev-parse', '-q', '--verify', x], end, { pin })).out.trim(), kept = noted(dir), mark = kept?.mark ?? await id(ref), base = mark && await id(mark + '^{tree}');
    if (!base) throw new No('apart-mark');
    if (!kept) note(dir, { mark });
    const list = (/** @type {{raw: Buffer}} */ r) => r.raw.toString('latin1').split('\0').filter(Boolean); // latin1: tên không phải UTF-8 vẫn đi về nguyên vẹn
    const others = list(await run(['ls-files', '-z', '--others', '--exclude-standard'])), nested = others.filter((p) => p.endsWith('/')).map((p) => Buffer.from(p, 'latin1').toString());
    const seen = list(await run(['diff-files', '-z', '--name-status', '--no-renames', '--ignore-submodules=dirty'])), gone = [], todo = others.filter((p) => !p.endsWith('/'));
    for (let i = 0; i + 1 < seen.length; i += 2) (seen[i] === 'D' ? gone : todo).push(seen[i + 1]);
    const update = (/** @type {string[]} */ paths, /** @type {string[]} */ ...how) => run(['update-index', ...how, '-z', '--stdin'], Buffer.from(paths.map((p) => p + '\0').join(''), 'latin1'));
    for (const l of list(await run(['ls-files', '-z', '--stage']))) if (l.startsWith('160000 ')) { // submodule: commit đi theo index, còn file sửa dở trong đó thì không
      const p = Buffer.from(l.slice(l.indexOf('\t') + 1), 'latin1').toString();
      if (goodPath(p) && await stirred(path.join(dir, p), end)) nested.push(p + '/');
    }
    await update(gone, '--force-remove'); // trước, và không hỏi đĩa: `d` nay là symlink thì git không chịu nhìn `d/x`
    await update(todo, ...(keep ? [] : ['--info-only']), '--add', '--remove', '--replace');
    const out = (await run(['diff-index', '--cached', '--raw', '-z', '--full-index', '--no-renames', base])).out.split('\0'), files = [];
    for (let i = 0; i + 1 < out.length; i += 2) {
      const [m0, m1, o0, o1] = out[i].slice(1).split(' '), p = out[i + 1], side = (/** @type {string} */ mode, /** @type {string} */ oid) => +mode ? { mode, oid } : null;
      if (m0 === '160000' || m1 === '160000') nested.push(p + '/'); else files.push({ p, base: side(m0, o0), theirs: side(m1, o1) });
    }
    return { files, nested: [...new Set(nested)], auto: autos(files), base, mark, ref, tree: async () => (await run(['write-tree'])).out.trim() };
  }

  /** Trong submodule ở `sub` có gì chưa commit không: chưa lấy về mà có file, hay lấy về rồi và đã sửa. Xét nó như mọi repo rồi mới hỏi git; không xét được thì coi là có. @param {string} sub @param {number} end */
  async function stirred(sub, end) {
    let has; try { has = realpath(sub) === sub && fs.readdirSync(sub); } catch {}
    if (!has || !has.length) return false; // là symlink thì `diff-files` đã thấy
    if (!has.includes('.git')) return true;
    /** @type {Awaited<ReturnType<typeof vet>>|null} */ let kho = null;
    try {
      kho = await vet(sub, end);
      const r = await git(sub, [...PLAIN, 'status', '--porcelain', '-z', '--untracked-files=normal', '--ignore-submodules=dirty'], end, { pin: kho.look });
      return !!r.code || !!r.out;
    } catch { return true; } finally { if (kho) drop(kho.hold); }
  }

  /** Repo của `from` và bản riêng ở `cwd`, khi cả hai đúng là của nhau. Chỉ bằng Node: `cwd`, `from` lấy từ bản lưu, chưa đáng tin. @param {string} cwd @param {string} from */
  function pair(cwd, from) {
    const mine = ours(cwd);
    if (!mine) throw new No('apart-gone');
    if (!sameFolder(from) || WIN && from.startsWith('\\\\')) throw new No('apart-other');
    const repo = gitRoot(from).top;
    let a, b;
    try { a = where(mine.dir); b = where(repo); } catch { throw new No('apart-other'); }
    const { repo: own } = noted(mine.dir) ?? {};
    // Không nhớ repo nào (bản riêng cũ): `.git` ở `repo` là một file chỉ tới kho đó thì ai đặt cũng được, nên kho phải ghi nhận lại nó, hoặc nó là submodule (xét ở `bring`, cần đọc cấu hình)
    if (repo === mine.dir || a.known !== b.known || own && own !== repo || !own && !fs.lstatSync(path.join(repo, '.git')).isDirectory() && b.gitDir !== b.main && !worktreeGit(repo)) throw new No('apart-other');
    return { dir: mine.dir, repo, own };
  }

  /** @type {Map<string, number>} */ const born = new Map(); // giờ khởi động của tiến trình đang mang số ở tên của từng sổ dở
  const books = () => { try { return fs.readdirSync(root).flatMap((name) => { const m = /^\.giu-(\d+)-[0-9a-f]+-(.+)$/.exec(name); return m && !swapping.has(name) ? [{ name, pid: Number(m[1]), own: m[2] }] : []; }); } catch { return []; } };
  const doubt = () => books().filter(({ name, pid }) => pid !== process.pid && !born.has(name) && alive(pid));
  /** Hỏi trước giờ khởi động cho `busy`, để daemon không đứng chờ. */
  const learn = async () => { for (const { name, pid } of doubt()) born.set(name, await startedAt(pid)); };
  /** Daemon khác còn đang tráo ở `dir`. Số `pid` nay có thể đã là của chương trình khác: nó khởi động sau khi `dir` có sổ, hay đã quá mười phút (tráo chỉ vài giây). Chưa biết thì coi là còn. @param {number} pid @param {string} dir */
  const busy = (pid, dir) => { const at = fs.statSync(dir).mtimeMs; return pid !== process.pid && alive(pid) && Date.now() - at < 600_000 && !((born.get(path.basename(dir)) ?? 0) > at + 2000); };
  /**
   * Các lần tráo chưa xong của những lần chạy trước (`~/.deskpocket-wt/.giu-<pid>-<hex>-<tên bản riêng>`, sổ ở `so.json`). Lần đã xong (có `xong`) mà chưa kịp dọn thì ghi nốt mốc rồi dọn. `bag` thường là
   * chính thư mục đó; repo ở ổ khác thì nằm trong repo, còn sổ vẫn ở đây, chỗ lệnh trong sandbox không ghi được.
   * `n` null: sổ không đọc được, nên không trả lại được gì · `wait`: daemon khác có thể còn đang làm.
   * @returns {{dir: string, own: string, repo?: string, bag: string, n: import('./bring.js').Note|null, wait?: boolean}[]}
   */
  function broken() {
    return books().flatMap(({ name, pid, own }) => {
      const dir = path.join(root, name), repo = repoOf(own), bag = repo && fs.existsSync(path.join(repo, name, 'old')) ? path.join(repo, name) : dir;
      try {
        if (!fs.lstatSync(dir).isDirectory()) return [];
        if (busy(pid, dir)) return [{ dir, own, repo, bag, n: null, wait: true }];
        const s = readPlain(path.join(dir, 'so.json'), MAX_INDEX);
        /** @type {import('./bring.js').Note|null} */ let n = null;
        try { n = s && JSON.parse(s.toString('utf8')); } catch {}
        if (n && (n.own !== own || repo && n.root !== repo || ![dir, path.join(n.root, name)].includes(n.bag) || WIN && n.root.startsWith('\\\\') || n.kept && (path.dirname(n.kept) !== shelf(own) || !goodPath(path.basename(n.kept))) || ![...n.jobs.map((j) => j.at), ...n.dirs.map((d) => d[0]), ...n.made, ...n.keep ?? []].every(goodPath))) throw new Error('Sổ không hợp lệ');
        if (!n && fs.existsSync(path.join(bag, 'old'))) throw new Error('Mất sổ'); // không thì chết lúc đang ghi sổ: chưa đụng tới file nào
        if (n && !fs.existsSync(path.join(dir, 'xong'))) return [{ dir, own, repo: n.root, bag: n.bag, n }];
        if (n) finish(n, dir);
        clear(dir, n?.bag ?? bag);
        return [];
      } catch (e) { console.error('Không đọc được sổ của một lần đưa về dở:', dir, e); return [{ dir, own, repo, bag, n: null }]; }
    });
  }
  const repoOf = (/** @type {string} */ own) => { try { return noted(path.join(root, own))?.repo; } catch {} };
  /** Chỗ giữ bản cũ của các file mà bản riêng `own` đã thay hay xóa (file nào thì cất: xem `spare`), mỗi lần đưa về một thư mục. Đó là dữ liệu của người dùng: không gì ở đây tự bị xóa. @param {string} own */
  const shelf = (own) => path.join(root, '.cu-' + own);
  /** Còn giữ thêm được `size` byte cho bản riêng `own` không. ponytail: đếm lại mọi file đang giữ; chỉ tới `shelves.times` lần. @param {string} own @param {number} size */
  const room = async (own, size) => {
    const at = shelf(own);
    if (fs.existsSync(at) && !sameFolder(at)) throw new No('apart-fail');
    const l = await fs.promises.readdir(at, { recursive: true, withFileTypes: true }).catch((e) => { if (e.code === 'ENOENT') return []; throw e; });
    for (const f of l) if (f.isFile()) size += (await fs.promises.lstat(path.join(f.parentPath, f.name))).size;
    return size <= shelves.size && l.filter((f) => f.parentPath === at).length < shelves.times;
  };
  const oldOf = (/** @type {import('./bring.js').Note} */ n) => n.keep?.length && n.kept ? { old: { n: n.keep.length, at: n.kept } } : {};
  /** Lần tráo đã đủ mà daemon chết trước khi cất bản cũ và ghi mốc: làm nốt. ponytail: ref chưa dời theo, `git gc` sau hai tuần mà chưa đưa về lần nào nữa thì mất mốc. @param {import('./bring.js').Note} n */
  function finish(n, /** @type {string} */ dir) {
    const g = late(n); let r; while (!(r = g.next()).done);
    if (r.value) rewrite(path.join(dir, 'so.json'), n); // chết giữa lúc cất thì lần sau vẫn đủ tên
    for (const _ of stow(n));
    if (n.tag && fs.existsSync(path.join(root, n.own))) note(path.join(root, n.own), { ...n.tag, done: n.n, ...oldOf(n) });
  }
  /** Dọn một lần tráo đã xong hay đã trả lại hết. Sổ đi sau file cũ và đi trước dấu `xong`: chết ở bước nào thì lần sau cũng không hiểu nhầm là còn dở. @param {string} dir @param {string} [bag] */
  function clear(dir, bag = dir) { const s = path.join(dir, 'so.json'), old = path.join(bag, 'old'); drop(bag === dir ? old : bag); if (fs.existsSync(old)) return; drop(s); if (!fs.existsSync(s)) drop(dir); }
  /**
   * Khép những lần tráo dở, của `repo` hay của mọi repo. Đã đặt đủ mọi file thì coi là xong: người dùng có thể đã thấy, đã commit, kéo file lùi lại là việc họ không ngờ. Còn thiếu thì trả lại,
   * và ghi `back` để card nói ra. Người gọi biết chắc không card nào đang sửa ở đó. @param {string} [repo]
   */
  function restore(repo) {
    for (const { n, dir } of broken()) if (n && (!repo || n.root === repo) && sameFolder(n.root)) {
      if (n.tag && whole(n)) try { fs.writeFileSync(path.join(dir, 'xong'), ''); finish(n, dir); } catch (e) { console.error('Chưa khép được lần đưa về dở:', e); continue; }
      else if (!mend(n)) { console.error('Còn file cũ chưa trả lại được ở', n.bag); continue; }
      else { const own = path.join(root, n.own); try { const t = noted(own); if (t) note(own, { ...t, back: true }); } catch (e) { console.error('Đã trả lại lần đưa về dở nhưng chưa ghi lại được:', e); } }
      clear(dir, n.bag);
    }
  }
  /** Lần đưa về dở chặn bản riêng ở `dir`: của chính nó, hay của bản khác cùng repo. @param {string} dir */
  const stuck = (dir) => { const own = path.basename(dir), repo = repoOf(own); return broken().find((b) => b.own === own || !!repo && b.repo === repo); };

  /** @param {string} cwd @param {string} from @param {AbortSignal|undefined} signal */
  async function carry(cwd, from, signal) {
    const { dir, repo, own: sure } = pair(cwd, from);
    await learn();
    restore(repo);
    const bad = broken().find((b) => b.own === path.basename(dir) || b.repo === repo);
    if (bad) throw bad.wait ? new No('apart-wait') : new No('apart-half', [path.join(bad.bag, 'old')]);
    const { back: _b, done: _d, old: _o, ...kept } = noted(dir) ?? {};
    if (kept.mark && (_b || _d)) note(dir, /** @type {Tag} */ (kept)); // người dùng bấm lại: đã đọc lời đó
    const end = Date.now() + ms, own = await vet(dir, end);
    /** @type {Awaited<ReturnType<typeof vet>>|null} */ let to = null;
    try {
      to = await vet(repo, end);
      const { hold, act } = to, index = path.join(hold, 'index'), store = path.join(hold, 'new'), stage = path.join(hold, 'stage');
      if (!sure && !fs.lstatSync(path.join(repo, '.git')).isDirectory() && to.gitDir === to.main) { // submodule
        const top = (await git(HERE, ['config', '--file', path.join(hold, 'config'), '--no-includes', '--get', 'core.worktree'], end)).out.replace(/\n$/, '');
        if (!top || realpath(path.resolve(to.gitDir, top)) !== repo) throw new No('apart-other');
      }
      const { files, nested, auto, base, mark, ref, tree } = await snap(dir, own, end, true);
      if (!files.length) throw new No('apart-none', nested);
      if (!files.every((f) => goodPath(f.p))) throw new No('apart-fail');

      // Mọi thứ của thư mục chính đi vào một kho nội dung riêng, dọn cùng `hold`: phần người dùng đang sửa dở không nằm lại trong repo
      fs.mkdirSync(path.join(store, 'info'), { recursive: true }); fs.mkdirSync(stage);
      fs.writeFileSync(path.join(store, 'info', 'alternates'), path.join(to.main, 'objects').replaceAll('\\', '/') + '\n');
      const pin = { ...act, GIT_WORK_TREE: repo, GIT_INDEX_FILE: index, GIT_OBJECT_DIRECTORY: store };
      const run = async (/** @type {string[]} */ args, /** @type {string|undefined} */ input = undefined) => { const r = await git(repo, [...PLAIN, ...args], end, { pin, write: [hold], input }); if (r.code) { console.error('git', args[0], 'hỏng khi đưa về:', r.err); throw new No('apart-fail'); } return r; };
      const look = looker(repo, files), seen = files.map((f) => ({ ...f, here: look(f) }));
      // Hai điều quyết xem thay hay xóa một file có mất gì không: mốc có gì, và nội dung nào đã commit. Cả hai chỉ lấy từ object tự băm lại, và trước khi `store` có gì: phần chưa commit của người dùng sắp vào đó
      const dirs = new Set(files.flatMap((f) => above(f.p))), head = (await git(repo, ['rev-parse', '-q', '--verify', 'HEAD'], end, { pin: to.look })).out.trim();
      const [atMark, atHead] = await Promise.all([mark, head].map((x) => x ? entries(repo, x, dirs, end, to.look) : null));
      if (!atMark || files.some((f) => atMark.get(f.p) !== f.base?.oid)) throw new No('apart-mark');
      const said = /** @type {[string, string][]} */ (seen.flatMap((f) => { const oid = f.here && f.here.st && atHead?.get(f.p); return oid ? [[f.p, oid]] : []; }));
      const real = said.length ? await genuine(repo, said.map((x) => x[1]), end, to.look) : null, inHead = new Map(said.filter(([, oid]) => real?.get(oid)?.type === 'blob'));
      const loose = (/** @type {string} */ p, /** @type {string} */ oid) => inHead.get(p) !== oid; // nội dung này không lấy lại được từ commit đang đứng
      /** @type {Map<string, import('./bring.js').Side>} */ const ourSide = new Map();
      await run(['read-tree', base]); // từ mốc: git so quyền chạy và kiểu xuống dòng với bản trong index
      const there = seen.filter((f) => f.here && f.here.st);
      if (there.length) {
        await run(['update-index', '--add', '--replace', '-z', '--stdin'], there.map((f) => f.p + '\0').join(''));
        const want = new Set(there.map((f) => f.p));
        for (const l of (await run(['ls-files', '-z', '--stage'])).out.split('\0')) { const [, mode, oid, p] = /^(\d+) (\w+) \d\t(.*)$/s.exec(l) ?? []; if (want.has(p)) ourSide.set(p, { mode, oid }); }
      }
      // File chưa commit của người dùng thì không lấy lại được từ git: xem `Tag.risky`. Hỏi commit đang đứng chứ không hỏi index, vì thêm vào index thì nội dung chưa nằm ở lịch sử nào
      const { risky: old, start } = noted(dir) ?? {}; let known = old;
      if (!known) { // không biết ai đặt: coi là của người dùng. Ngoài những file đang xét thì tin git: lần sau đụng tới chúng, `loose` vẫn cất bản cũ
        const listed = async (/** @type {string} */ at) => { const r = await git(repo, [...PLAIN, 'ls-tree', '-r', '-z', '--full-tree', at], end, { pin: to?.look }); return r.code ? null : new Map(r.out.split('\0').filter(Boolean).map((l) => [l.slice(l.indexOf('\t') + 1), l.split(/[ \t]/, 3)[2]])); };
        const all = await listed(base), now = await listed('HEAD'); if (!all) throw new No('apart-mark');
        known = [...[...all].filter(([p, oid]) => now?.get(p) !== oid).map(([p]) => p), ...files.filter((f) => f.base && loose(f.p, f.base.oid)).map((f) => f.p)];
      }
      const risky = new Set(known);
      const blob = async (/** @type {string} */ oid) => {
        if (Number((await run(['cat-file', '-s', oid])).out) > MAX_MERGE) return null;
        const o = (await genuine(repo, [oid], end, pin, true)).get(oid);
        if (o?.type !== 'blob') throw new No('apart-mark');
        return o.body;
      };
      /** @type {string[]} */ const clash = [], /** @type {import('./bring.js').Job[]} */ jobs = [], /** @type {string[]} */ put = [], /** @type {Map<import('./bring.js').Job, NonNullable<import('./bring.js').Side>>} */ olds = new Map();
      /** Gộp ba bên nội dung; null khi vướng hay là file nhị phân. @param {Buffer} ours @param {Buffer} base @param {Buffer} other @returns {Promise<Buffer|null>} */
      const mix = async (...all) => {
        const at = all.map((x, i) => { const f = path.join(hold, 'gop-' + i); fs.writeFileSync(f, x); return f; }), m = await git(repo, [...PLAIN, 'merge-file', '-q', '-p', ...at], end, { pin, write: [hold] });
        return m.code ? null : m.raw; // số chỗ vướng, hoặc 255
      };
      for (const { p, base: b, theirs, here } of seen) {
        const o = ourSide.get(p) ?? null, r = here && merge(b, o, theirs), as = () => r === o || !!r && !!o && r.mode === o.mode && r.oid === o.oid; // `as`: thư mục chính đã đúng như vậy
        if (!here || r === false || here.st && !o) { clash.push(p); continue; } // vế cuối: có file ở đó mà git không chịu đưa vào index (`.gitmodules` là symlink)
        let mixed = false, safe = false; // `mixed`: hai bên có chỗ sửa giống nhau · `safe`: phần chưa commit của người dùng chắc chắn còn nguyên
        if (r && !r.oid && b && o && theirs) {
          const [mine, base, own] = await Promise.all([o, b, theirs].map((x) => blob(x.oid))), m = mine && base && own && await mix(mine, base, own);
          if (!m) { clash.push(p); continue; }
          const f = path.join(hold, 'gop'); fs.writeFileSync(f, m);
          r.oid = (await run(['hash-object', '-w', '--no-filters', f])).out.trim();
          // Gỡ phần của bản riêng ra khỏi kết quả mà không ra lại đúng bản của người dùng: bản riêng có dòng của họ, lần sau nó bỏ dòng đó đi thì mất
          if (loose(p, o.oid)) mixed = !(await mix(m, own, base))?.equals(mine);
          if (risky.has(p) && inHead.has(p)) { // cũng phép gỡ đó, nhưng tính từ bản đã commit: chỉ mất thứ có trong commit thì được
            const head = await blob(/** @type {string} */ (inHead.get(p))), next = head && await mix(head, base, own);
            safe = !!next && !!(await mix(m, next, head))?.equals(mine);
          }
        }
        if (o && !as() && risky.has(p) && loose(p, o.oid) && !safe) { clash.push(p); continue; }
        // Từ nay mốc có nội dung `theirs` của file này. Đó cũng là phần chưa commit của người dùng, vì họ có sẵn đúng như vậy hay vì bản riêng đã gồm phần của họ, thì nhớ lấy
        if (theirs && o && loose(p, o.oid) && (safe || mixed || as() || r && r.oid === theirs.oid && o.oid !== b?.oid)) risky.add(p); else risky.delete(p);
        if (as()) continue;
        const job = { p, at: here.at, st: here.st, put: !!r, keep: !!r && !!o && r.mode === o.mode };
        jobs.push(job);
        if (here.st && o) olds.set(job, o);
        if (r) put.push(`${r.mode} ${r.oid}\t${p}\0`);
      }
      if (clash.length) throw new No('apart-clash', clash);
      if (fs.existsSync(path.join(repo, '.GIT'))) { // ổ đĩa không phân biệt hoa thường: hai tên git coi là khác nhau mà ở đây là một
        const seen = /** @type {Map<string, string>} */ (new Map());
        for (const j of jobs) if (j.put) for (const at of [...above(j.at), j.at]) { const was = seen.get(fold(at)) ?? at; if (was !== at) throw new No('apart-twin', [was, at]); seen.set(fold(at), at); }
      }
      // Mốc đã ở ngoài tầm tay agent, đây là lớp thứ hai: file mà git ở thư mục chính bỏ qua (`.env`) thì không thay, không xóa. Không lấy lại được từ git
      const hidden = await git(repo, [...PLAIN, 'check-ignore', '-z', '--stdin'], end, { pin: to.look, input: jobs.filter((j) => j.st).map((j) => j.p + '\0').join('') });
      if (hidden.out) throw new No('apart-ignored', hidden.out.split('\0').filter(Boolean));
      if (hidden.code !== 0 && hidden.code !== 1) throw new No('apart-fail');
      /** Dựng các file `l` (dòng của `update-index --index-info`) ra `to`, như git đặt chúng vào một thư mục có `.gitattributes` ở `attr`. @param {string[]} l @param {string} to @param {string} attr @param {string} [from] kho nội dung */
      const build = async (l, to, attr, from = store) => {
        fs.mkdirSync(to, { recursive: true });
        await run(['read-tree', '--empty']);
        await run(['update-index', '-z', '--index-info'], l.join(''));
        const r = await git(attr, [...PLAIN, 'checkout-index', '-a', '-q', `--prefix=${to}${path.sep}`.replaceAll('\\', '/')], end, { pin: { ...pin, GIT_WORK_TREE: attr, GIT_OBJECT_DIRECTORY: from }, write: [hold] });
        if (r.code) { console.error('git checkout-index hỏng khi đưa về:', r.err); throw new No('apart-fail'); }
      };
      // Mọi phép so ở trên là so nội dung SAU bộ lọc `clean` và luật xuống dòng của git, mà git không giữ phần nó lược đi (kết quả chạy trong notebook, kiểu xuống dòng). Dựng ngược lại
      // từ nội dung đó mà không ra đúng byte đang nằm trên đĩa thì file có phần như vậy (`raw`), dù `git status` nói là sạch. Chỉ khác kiểu xuống dòng thì giữ bản cũ là đủ; khác hơn thì vướng
      /** Thư mục chỉ có các `.gitattributes` mà `l` cần, để dựng ở đó: bộ lọc nhận tên file (`%f`) thì không thấy file thật của người dùng mà chép phần bị lược trở lại. @param {string} name @param {string[]} l @param {Set<string>} [skip] bản sẽ đổi: git đọc từ index */
      const attrs = (name, l, skip) => {
        const to = path.join(hold, name); fs.mkdirSync(to);
        for (const d of new Set(['', ...l.flatMap(above)])) {
          const f = path.posix.join(d, '.gitattributes');
          let text = null; try { text = skip?.has(f) ? null : readPlain(path.join(repo, f)); } catch {} // symlink thì git cũng bỏ qua
          if (text) { fs.mkdirSync(path.join(to, d), { recursive: true }); fs.writeFileSync(path.join(to, f), text); }
        }
        return to;
      };
      const now = path.join(hold, 'now'), raw = new Set(), lossy = /** @type {string[]} */ ([]);
      if (olds.size) {
        // Dựng từ một kho chỉ có byte đã băm, không nối về repo (`alternates`). Đọc từ repo thì một lệnh của agent canh đúng lúc này ghi đè object bằng byte đang nằm
        // trên đĩa, và phép so thấy hai bên giống nhau. `hash-object` in ra mã nó vừa băm, nên so mã đó là đủ
        const ids = [...new Set([...olds.values()].map((o) => o.oid))], sound = path.join(hold, 'sound'), bytes = path.join(hold, 'bytes');
        fs.mkdirSync(sound); fs.mkdirSync(bytes);
        const good = await genuine(repo, ids, end, pin, bytes);
        if (!ids.every((x) => good.has(x))) { console.error('Nội dung trong kho của repo thiếu hay không đúng mã'); throw new No('apart-mark'); }
        const made = await git(repo, [...PLAIN, '-c', 'core.looseCompression=0', 'hash-object', '-w', '--no-filters', '--stdin-paths'], end, { pin: { ...pin, GIT_OBJECT_DIRECTORY: sound }, write: [hold], input: ids.map((x) => path.join(bytes, x).replaceAll('\\', '/') + '\n').join('') });
        if (made.out.trim() !== ids.join('\n')) { console.error('Không dựng được kho tạm:', made.err); throw new No('apart-fail'); } // đĩa đầy chẳng hạn
        await build([...olds].map(([j, o]) => `${o.mode} ${o.oid}\t${j.p}\0`), now, attrs('attr-now', [...olds.keys()].map((j) => j.p)), sound);
      }
      await gently((function* () {
        for (const j of olds.keys()) {
          const f = path.join(now, j.p), at = path.join(repo, j.at), mine = j.was = yield* sum(at);
          if (mine === (yield* sum(f))) continue;
          if (changed(fs.lstatSync(at, { bigint: true, throwIfNoEntry: false }), j.st)) throw new No('apart-write', [j.at]); // chương trình khác vừa sửa nó sau khi git đọc
          raw.add(j);
          const x = yield* gist(at);
          if (!x || x !== (yield* gist(f))) lossy.push(j.p);
        }
      })());
      if (lossy.length) throw new No('apart-lossy', lossy);
      if (put.length) await build(put, stage, attrs('attr', jobs.filter((j) => j.put).map((j) => j.p), new Set(jobs.map((j) => j.p)))); // `.gitattributes` phải là bản sau khi đưa về
      // Lưới cuối: bản cũ có phần chưa commit thì giữ lại, dù luật ở trên nói là không mất gì. Thư mục chính không còn ở commit lúc tạo bản riêng thì giữ hết: daemon không biết ai đã commit, mà lệnh
      // của agent commit được phần của người dùng lên nhánh này rồi gỡ đi sau khi đưa về. So với `HEAD` của lần đưa về trước thì không được: lần đó commit ấy có thể đã nằm sẵn ở đó. `head` là đúng lần đọc mà `loose` dựa vào
      /** @type {import('./bring.js').Job[]} */ const spare = [];
      await gently((function* () { for (const [j, o] of olds) if ((head !== start || raw.has(j) || loose(j.p, o.oid)) && !(j.put && (yield* sum(path.join(stage, j.p))) === j.was)) spare.push(j); })());
      const mine = path.basename(dir);
      if (spare.length && !await room(mine, spare.reduce((n, j) => n + Number(j.st?.size ?? 0), 0))) throw new No('apart-full', [shelf(mine)]);
      const next = await tree(), after = { repo, mark: next, start, risky: [...risky] };
      if (closed || signal?.aborted) throw new No('apart-off');
      let done = () => {}, /** @type {{old?: Old}} */ told = {};
      if (jobs.length) {
        // Không dùng `hold`: lần mở sau dọn nó, mà file cũ của người dùng thì không được mất. Dời bằng đổi tên nên `bag` phải cùng ổ với repo
        const name = `.giu-${process.pid}-${crypto.randomBytes(6).toString('hex')}-${mine}`, book = path.join(ownRoot(), name), bag = path.join(fs.statSync(root).dev === fs.statSync(repo).dev ? root : repo, name);
        const now = new Date(), kept = path.join(shelf(mine), new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 23).replace('T', '_').replaceAll(':', '') + '-' + crypto.randomBytes(3).toString('hex'));
        /** @type {import('./bring.js').Note|null} */ let sheet = null;
        swapping.add(name);
        try {
          for (const d of new Set([book, bag])) fs.mkdirSync(d, { mode: 0o700 });
          await swap({ root: repo, own: mine, stage, jobs, bag, log: (n) => jot(path.join(book, 'so.json'), sheet = { ...n, tag: after, n: files.length, keep: spare.map((j) => j.at), kept }) });
          if (sheet && await gently(late(sheet))) rewrite(path.join(book, 'so.json'), sheet);
          fs.writeFileSync(path.join(book, 'xong'), ''); // từ đây là đã xong: chết thì lần sau ghi nốt mốc và dọn nốt
          done = () => { swapping.delete(name); };
          if (sheet) try {
            told = oldOf(sheet);
            await gently(stow(sheet));
            await fs.promises.rm(path.join(bag, 'old'), { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }).catch(() => {}); // nhiều file thì lâu, đừng để daemon đứng
            done = () => { clear(book, bag); swapping.delete(name); };
          } catch (e) { console.error('Đã đưa về nhưng chưa cất được bản cũ, còn ở', bag, e); told = { old: { n: sheet.keep?.length ?? 0, at: path.join(bag, 'old') } }; } // sổ còn đó: lần sau cất nốt
        } catch (/** @type {any} */ e) {
          swapping.delete(name);
          if (!(e instanceof NoSwap)) throw e;
          console.error('Đưa về hỏng, ' + (e.half ? 'file cũ còn ở ' + e.half : 'đã trả lại như cũ') + ':', e.cause);
          if (!e.half) clear(book, bag);
          throw new No(e.half ? 'apart-half' : 'apart-write', [e.half ?? e.file]);
        }
      }
      try {
        still(own.main);
        const moved = await git(dir, ['update-ref', '--no-deref', ref, next], Date.now() + 10_000, { undoing: true, pin: own.act, write: refsAt(own.hold, own.known) });
        if (moved.code) throw new Error(moved.err);
        note(dir, after);
      } catch (e) { console.error('Đã đưa về nhưng chưa dời được mốc:', e); if (closed) done = () => {}; } // `closed`: để sổ lại cho lần mở sau ghi nốt. File đã về đủ: lần sau thấy hai bên giống nhau, không áp lại
      finally { done(); }
      return { n: files.length, nested, auto, ...told };
    } finally { drop(own.hold); if (to) drop(to.hold); }
  }
  const failed = (/** @type {unknown} */ err, /** @type {string} */ what) => { if (!(err instanceof No)) console.error(what, err); return err instanceof No ? { code: err.code, files: err.files } : { code: 'apart-fail', files: [] }; };

  const tidy = createClear({ root, ms, PLAIN, MAX_INDEX, No, off: () => closed, git, vet, where, stand, still, refsAt, snap, genuine, entries, line, ours, noted, note, tag, drop, learn, stuck, broken, swapping, shelf, SHARED });

  return {
    ours,
    leaving: tidy.leaving, spare: tidy.spare, dirOf: (/** @type {string} */ own) => path.join(root, own),
    /** Mọi bản riêng, cho Cài đặt → Bản riêng. */
    list: () => tidy.list(),
    /** Xóa một bản riêng → nhánh còn lại (`kept`), hay mã vì sao không. @param {any} own @param {Parameters<typeof tidy.drop>[1]} o @returns {Promise<{kept: string|null, also?: string, did: boolean}|{code: string, files: string[]}>} */
    async drop(own, o) { try { return await tidy.drop(own, o); } catch (err) { return failed(err, 'Không xóa được bản riêng:'); } },
    /** Xóa chỗ giữ bản cũ → chỗ vừa xóa, hay mã vì sao không. @param {any} own @param {{times: any, size: any}} was @returns {Promise<{at: string}|{code: string, files: string[]}>} */
    async clear(own, was) { try { return { at: await tidy.clear(own, was) }; } catch (err) { return failed(err, 'Không xóa được bản cũ:'); } },
    /** @param {any} own @param {boolean} old @returns {string|null} */
    place(own, old) { try { return tidy.place(own, old); } catch { return null; } },
    /** Làm nốt các lần xóa dở, sau `mend`. */
    resume: () => tidy.resume().catch((e) => console.error('Không làm nốt được lần xóa bản riêng:', e)),
    /** Hai thư mục mà `bring` đụng tới, để khóa trước; null khi không đưa về được (`bring` nói vì sao). @param {string} cwd @param {string} from */
    pair(cwd, from) { try { return pair(cwd, from); } catch { return null; } },
    /**
     * Đưa phần mới của bản riêng ở `cwd` về repo của `from`, chưa commit. Người gọi giữ khóa cả hai nơi. Không được thì trả mã, và thư mục chính như cũ (trừ `apart-half`).
     * `n`: số file bản riêng đã đổi · `nested`: repo git lồng bên trong, không đưa · `auto`: file cấu hình tự chạy được (AUTO), đã đưa · `old`: bản cũ được giữ, xem `Old`. @param {string} cwd @param {string} from @param {AbortSignal} [signal] @returns {Promise<{n: number, nested: string[], auto: string[], old?: Old}|{code: string, files: string[]}>}
     */
    async bring(cwd, from, signal) { try { return await carry(cwd, from, signal); } catch (err) { return failed(err, 'Không đưa bản riêng về được:'); } },
    /** Lúc daemon vừa mở, chưa card nào chạy: khép những lần đưa về mà lần chạy trước chết giữa chừng. */
    mend() { try { for (const { name, pid } of doubt()) born.set(name, startedAtNow(pid)); restore(); } catch (e) { console.error('Không trả lại được lần đưa về dở:', e); } },
    /**
     * Phần ở bản riêng chưa đưa về, và một lần đưa về dở nếu có. Không ghi gì vào repo.
     * `n`: số file, -1 khi không đếm được · `half`: chỗ còn giữ bản cũ của các file · `nested`, `auto`: như `bring` · `back`, `done`, `old`: xem `Tag`. @param {string} cwd @returns {Promise<{n: number, nested: string[], auto: string[], half: string|null, back?: boolean, done?: number, old?: Old}>}
     */
    async left(cwd) {
      const none = { n: -1, nested: /** @type {string[]} */ ([]), auto: /** @type {string[]} */ ([]), half: /** @type {string|null} */ (null) };
      /** @type {Awaited<ReturnType<typeof vet>>|null} */ let kho = null;
      try {
        const mine = ours(cwd), end = Date.now() + ms;
        if (!mine) return none;
        await learn();
        const bad = stuck(mine.dir), t = noted(mine.dir);
        if (bad && !bad.wait) none.half = path.join(bad.bag, 'old');
        Object.assign(none, t?.back && { back: true }, t?.done && { done: t.done }, t?.old && { old: t.old });
        kho = await vet(mine.dir, end);
        const { files, nested, auto } = await snap(mine.dir, kho, end, false);
        return { ...none, n: files.length, nested, auto };
      } catch (err) { failed(err, 'Không đếm được phần chưa đưa về:'); return none; } finally { if (kho) drop(kho.hold); }
    },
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
