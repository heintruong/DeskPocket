// @ts-check
// Card ↔ session Claude: mỗi card một việc, nhiều lượt trong một session (docs/ARCHITECTURE.md mục 2, 5).
// Cấu hình chốt và hành vi thật của SDK: "Kết quả spike" cuối docs/plans/2026-12-22-lat-1-claude-that.md.
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { createApart } from './apart.js';
import { FolderLock, Limiter, DecisionQueue } from './queue.js';
import { createTranslator, short } from './translate.js';
import { resolveFolder, ownFolder, unfitFolder, trueCase } from './security.js';
import { HOME, PRIVATE_NAMES, WIN, idOf, inside, listDirs, listDrives, listFiles, loginFiles, oddName, real, realpath, remote, target, under } from './paths.js';
import { createChanges } from './changes.js';
import { deskTools, DESK_TOOLS, MAX_DOC } from './desk-tools.js';
import { GUIDE } from './guide.js';
import { mcpRule, argText, hider, standIn, serverAsk, serverId } from './mcp.js';
import { createBlobs, blocks, oneLine } from './blobs.js';
import { createShots } from './shots.js';
import { fileKind, MAX_MADE, COMPACT } from '../src/wire.js';
import { ownCommand } from '../src/turns.js';
import { FILES } from '../src/artifact.js';
import { openFile, openMade, placeOf, keyOf, revealCommand } from './made.js';
import { isThumb } from '../src/record.js';
import { runDir } from './rundir.js';
import { denyOf } from './deny.js';
import { ownPlugins, plugRoot } from './plugins.js';

const TOOLS = ['AskUserQuestion', 'ExitPlanMode', 'Read', 'Write', 'Edit', 'NotebookEdit', 'Bash', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Skill',
  'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet', 'ToolSearch']; // có ToolSearch thì công cụ MCP chỉ được nạp khi Claude cần; thiếu nó thì nạp hết vào mọi card
const COMMANDS = ['Bash', 'PowerShell', 'Monitor']; // mọi công cụ chạy được lệnh
/**
 * Công cụ và sandbox theo nền tảng, quyết ở **một chỗ** vì hai việc phải đi cùng nhau. Windows không có sandbox sẵn (`claude sandbox install` cần quyền
 * quản trị, chưa thử), nên lệnh chạy bằng PowerShell với toàn quyền của người dùng, như Claude Code ở đó. Sandbox tắt hẳn chứ không để "có thì dùng": có sandbox thì
 * Claude Code tự cho phép lệnh. macOS, Linux: lệnh chạy trong sandbox; bị chặn thì Claude gọi lại với `dangerouslyDisableSandbox`. Trong hay ngoài sandbox, chỉ lệnh nguy hiểm mới hỏi
 * (`risky`, docs/plans/2026-12-28-bot-hoi-quyen.md). Mặc định cấm mọi công cụ chạy lệnh; chỉ card có thư mục mới mở PowerShell (`optionsFor`). @param {string} os
 */
const shell = (os) => os === 'win32'
  ? { tools: TOOLS.map((t) => t === 'Bash' ? 'PowerShell' : t), lock: { sandbox: { enabled: false }, disallowedTools: COMMANDS } }
  : { tools: TOOLS, lock: { sandbox: { enabled: true, allowUnsandboxedCommands: true, filesystem: { denyRead: ['~/.claude.json*', '~/.claude', '~/.claude-*'] } } } };
/**
 * Claude Code cất token của người dùng và của máy chủ MCP ở đây (`.claude.json`, `.credentials.json`, `backups/`…): công cụ đọc file không được mở, kể cả
 * khi thư mục làm việc là thư mục nhà. Lệnh thì sandbox chặn: luật này tự đi vào đó, và `shell` cấm thêm cả thư mục vì mẫu `[…]` chưa thử trên Linux. Chừa đúng `plans/`: cấm đọc là cấm luôn ghi, mà plan mode ghi kế hoạch vào đó.
 * Luật không có dạng "trừ ra" (`!`, `[!p]`, `[^p]` đều không chạy, đã đo 25/12) nên ba mẫu cộng lại là "mọi tên trừ `plans`". `~/` để không phụ thuộc chữ ổ đĩa của Windows.
 */
const NO_READ = { deny: ['.claude.json*', ...['.claude', '.claude-*'].flatMap((d) => ['[a-oq-z0-9._-]*', 'p[a-km-z]*', 'plu*'].map((n) => `${d}/${n}`))].map((p) => `Read(~/${p})`) };
/** Công tắc tự cho phép nào phủ công cụ này: lệnh, công cụ MCP, hay không cái nào (sửa file, câu hỏi, kế hoạch; tên MCP không tách rõ được máy chủ). @param {string} tool @returns {'cmd'|'mcp'|null} */
const kindOf = (tool) => COMMANDS.includes(tool) ? 'cmd' : mcpRule(tool)?.forCard ? 'mcp' : null;
const ALL_CMD = 'cmd', SECRET = 'secret'; // khóa trong `granted`: mọi lệnh của card · mọi lần đọc file có tên riêng tư; không công cụ nào tên vậy
const READS = ['Read', 'Glob', 'Grep'], WEB = ['WebFetch', 'WebSearch'], TALK = ['AskUserQuestion', 'ExitPlanMode'];
const EDITS = ['Edit', 'Write', 'NotebookEdit']; // không có "cả card": đã có chế độ "Tự nhận sửa file", và sửa ra ngoài thư mục thì lần nào cũng hỏi
const LOCK_TOOLS = ['Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell'];
const MODES = { ask: 'default', edits: 'acceptEdits', plan: 'plan', bypass: 'bypassPermissions' };
const STRICT = ['plan', 'ask', 'edits', 'bypass']; // từ chặt tới lỏng
const stricter = (/** @type {string} */ a, /** @type {string} */ b) => STRICT.indexOf(b) < STRICT.indexOf(a) ? b : a;
/** Dùng khi chưa hỏi được Claude Code có những model nào. */
export const FALLBACK = [{ id: 'opus', name: 'Opus' }, { id: 'sonnet', name: 'Sonnet' }, { id: 'fable', name: 'Fable' }, { id: 'haiku', name: 'Haiku' }];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const THINK = 'đang nghĩ…';
const WAIT_TURN = 'đang chờ lượt…';
const WAIT_FOLDER = 'đang chờ thư mục (nhánh khác đang làm)…';
const GONE = 'Không tìm thấy card này.';
const RUNNING = 'Card này đang chạy.';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const EMPTY = 'Câu hỏi đang trống.';
const BAD_ID = 'Mã câu không hợp lệ hoặc đã dùng.';
const NO_MODE = 'Không đổi được chế độ quyền nên đã dừng lượt này. Hãy gửi lại câu của bạn.';
const LOST = 'No conversation found with session ID'; // Claude Code đã dọn session này (đã đo: `errors` của result `error_during_execution`)
const EXITED = /exited with code/; // SDK ném khi tiến trình Claude Code tự thoát với lỗi
const LEFT = 'Kết nối đã đổi trước khi câu này chạy. Hãy gửi lại.';
const MAX_RECENT = 8; // thư mục gần đây trong menu
const DENY = { behavior: 'deny', message: 'Người dùng từ chối.' };

/** Bỏ biến của phiên Claude host để Claude Code con chạy như mở từ terminal. @param {NodeJS.ProcessEnv} env */
export const cleanEnv = (env) => Object.fromEntries(Object.entries(env).filter(([k]) => !(
  (k = WIN ? k.toUpperCase() : k) === 'CLAUDECODE' || k === 'CLAUDE_PID' || k === 'CLAUDE_EFFORT' || k === 'AI_AGENT' || k.startsWith('CLAUDE_AGENT_SDK_') ||
  (k.startsWith('CLAUDE_CODE_') && k !== 'CLAUDE_CODE_OAUTH_TOKEN' && !k.startsWith('CLAUDE_CODE_USE_')))));

const emptyDir = () => path.join(runDir(), 'empty');
/** Lời dặn Claude ở đầu session của một bản riêng. Nằm trong câu, không trong GUIDE: GUIDE dùng chung cho mọi card. @param {{from: string, branch: string, dirty?: number}} a */
const apartNote = (a) => `<workspace>You are in a separate git worktree of ${JSON.stringify(a.from)}, on its own branch ${JSON.stringify(a.branch)}, made from the latest commit so that this work does not wait for other work in that folder. Edit files only here, not in that folder.${a.dirty ? ` ${a.dirty} uncommitted file(s) there are not in this copy.` : ''} Files that git ignores (installed packages, .env) are not here either: install or create what you need. Leave your changes uncommitted unless the user asks for a commit.</workspace>`;
/** Tên session, để nhận ra trong `claude --resume`. Nó thành tham số dòng lệnh và hiện ở terminal nên là một dòng, không ký tự điều khiển hay đảo chiều. @param {string} t */
const nameFor = (t) => 'DeskPocket · ' + short(oneLine(t));

/** Skill trong thư mục `src`: tên → thư mục thật. Có `root` (skill của dự án) thì thư mục hay SKILL.md nằm ngoài `root` (qua symlink), hay SKILL.md trỏ tới chỗ
 * cất đăng nhập (`root` có thể là thư mục nhà), bị bỏ riêng skill đó; không có (skill riêng của người dùng) thì SKILL.md phải nằm trong chính thư mục của skill.
 * @param {string} src @param {string|null} [root] @param {(n: string, why: string) => void} [drop] nghe skill bị bỏ @param {() => Set<string>} [login] SKILL.md của dự án là liên kết cứng tới một file trong đó thì cũng bỏ */
function skillsOf(src, root = null, drop = () => {}, login = () => new Set()) {
  /** @type {Map<string, string>} */ const out = new Map();
  /** @type {string[]} */ let names = [];
  try { names = fs.readdirSync(src); } catch {} // chưa có, hoặc không phải thư mục
  for (const n of names) {
    const dir = path.join(src, n), md = path.join(dir, 'SKILL.md');
    try {
      const st = fs.statSync(md, { bigint: true });
      if (!st.isFile()) continue;
      if (root && (!inside(dir, root) || store(realpath(md)) || st.nlink > 1n && login().has(idOf(st)))) drop(n, 'nằm ngoài dự án');
      else if (!inside(md, root ?? dir)) drop(n, 'SKILL.md là symlink trỏ ra ngoài thư mục của skill');
      else out.set(n, native(dir));
    } catch {}
  }
  return out;
}

const hashOf = (/** @type {string} */ s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
/** Chỗ chép skill riêng của người dùng có thư mục cấu hình `user`. @param {string} user */
const ownSkills = (user) => path.join(runDir(), 'skills-' + hashOf(user));
const MAX_ITEMS = 10_000, MAX_SKILL = 200 * 1024 * 1024; // mỗi skill. Chép là việc đồng bộ, và symlink rẽ nhánh thì nhân đôi qua mỗi tầng
class TooBig extends Error {}
const native = fs.realpathSync.native; // đúng chữ hoa chữ thường trên đĩa, như `process.cwd()`
/**
 * Chép skill ở `root` sang `to`, symlink thành nội dung. Bản chép được đọc mà không hỏi, còn luật cấm đọc chỗ cất token xét theo đường dẫn nên không theo tới
 * đó: thứ gì trỏ ra ngoài `root` thì bỏ, là liên kết cứng tới chỗ cất token (`login`) thì bỏ, và chỉ nhận file thường với thư mục.
 * `root` phải là đường dẫn thật (`native`) và **không** được giải lại ở đây: skill có thể nằm trong dự án mà lệnh của card đang ghi, và lệnh đó tráo được `root`
 * hay thư mục con thành symlink bất cứ lúc nào, kể cả qua lại giữa hai lần hỏi đĩa. Nên không tin tên: vào hẳn thư mục (`chdir`), hỏi hệ điều hành đang đứng ở đâu,
 * rồi mở file bằng tên trần từ đó; đã đứng trong thư mục thì tráo đường dẫn không đổi được gì. Hàm này đồng bộ nên không ai khác thấy thư mục hiện tại đổi.
 * Windows thì chỉ hỏi lại sau khi mở, tức còn khe: ở đó không có sandbox, lệnh của card tự đọc được chỗ cất token rồi.
 * @param {string} root @param {string} to @param {() => Set<string>} [login] hỏi lại được: Claude Code ghi file đăng nhập bằng cách thay file mới
 * @returns {number} số mục bị bỏ: trỏ ra ngoài, không đọc được, không phải file thường
 */
export function copySkill(root, to, login = () => new Set()) {
  let items = MAX_ITEMS, room = MAX_SKILL, left = 0;
  const buf = Buffer.allocUnsafe(256 * 1024), secrets = login();
  const enter = (/** @type {string} */ dir) => { if (WIN) return; process.chdir(dir); if (process.cwd() !== dir) throw Object.assign(new Error('Thư mục vừa bị đổi: ' + dir), { code: 'ESTALE' }); };
  /** Mở file thật `abs` nằm trong `root`; null: không nhận. @param {string} abs */
  const open = (abs) => {
    try { enter(path.dirname(abs)); } catch { return null; }
    const f = openFile(WIN ? abs : path.basename(abs));
    if (!f) return null;
    try {
      const id = idOf(fs.fstatSync(f.fd, { bigint: true }));
      if (f.st.nlink > 1) for (const x of login()) secrets.add(x);
      if (!secrets.has(id) && (!WIN || native(abs) === abs && idOf(fs.statSync(abs, { bigint: true })) === id)) return f;
    } catch {}
    fs.closeSync(f.fd);
    return null;
  };
  /** @param {string} dir @param {string} to @param {string[]} up các thư mục đang chép dở: symlink trỏ ngược lên chúng là một vòng */
  const walk = (dir, to, up) => {
    let names;
    try { enter(dir); names = fs.readdirSync(WIN ? dir : '.'); } catch (e) { if (dir === root) throw e; left++; return; }
    fs.mkdirSync(to, { recursive: true, mode: 0o700 });
    for (const n of names) {
      if (--items < 0) throw new TooBig(`quá ${MAX_ITEMS} mục`);
      const at = path.join(dir, n), into = path.join(to, n);
      let abs, st;
      try { abs = native(at); st = abs.startsWith(root + path.sep) || up.includes(abs) ? fs.statSync(abs) : null; } catch {} // symlink gãy
      if (st?.isDirectory()) { if (!up.includes(abs)) walk(abs, into, [...up, abs]); continue; }
      const f = st && open(abs);
      if (!f) { left++; continue; }
      try {
        if (f.st.size > room) throw new TooBig(`quá ${MAX_SKILL / 1024 / 1024} MB`);
        const w = fs.openSync(into, 'wx', f.st.mode & 0o777);
        try {
          for (let k; (k = fs.readSync(f.fd, buf)); fs.writeSync(w, buf, 0, k)) if ((room -= k) < 0) throw new TooBig(`quá ${MAX_SKILL / 1024 / 1024} MB`);
        } finally { fs.closeSync(w); }
      } finally { fs.closeSync(f.fd); }
    }
  };
  let was = path.parse(root).root;
  try { was = process.cwd(); } catch {} // thư mục daemon đang đứng đã bị xóa
  try { walk(root, to, [root]); } finally { if (!WIN) process.chdir(was); }
  return left;
}
/** @type {Map<string, {at: number, big: string|null}>} */ const copied = new Map(); // chỗ chép → giờ của SKILL.md lúc đó; `big`: quá lớn nên không chép
/** @type {Map<string, string>} */ const told = new Map(); // chỗ chép → lý do đã ghi ra terminal
/**
 * Skill riêng của người dùng (`<user>/skills`, thứ Claude Code ở terminal vẫn thấy): tên → bản chép. Chép ra khỏi thư mục cấu hình vì ở đó công cụ đọc
 * file và sandbox đều bị cấm (NO_READ), mà skill cần đọc file phụ của chính nó. Skill nào chép hỏng thì thiếu skill đó, lượt vẫn chạy. Thư mục của skill nằm ở
 * chỗ bị cấm (ngoài `skills/`), hoặc chứa cả thư mục cấu hình, thì bỏ. Skill bị bỏ thì terminal của daemon có một dòng nêu tên và lý do.
 * ponytail: chỉ chép lại khi SKILL.md đổi; sửa file phụ mà không đụng SKILL.md thì khởi động lại daemon mới thấy.
 * @param {string} user
 */
function userSkills(user) {
  /** @type {Map<string, string>} */ const out = new Map();
  const drop = (/** @type {string} */ n, /** @type {string} */ why) => {
    const to = path.join(ownSkills(user), n);
    if (told.get(to) !== why) { told.set(to, why); console.error(`Bỏ skill riêng "${oneLine(n)}" (${path.basename(user)}): ${why}.`); }
  };
  for (const [n, real] of skillsOf(path.join(user, 'skills'), null, drop)) {
    const to = path.join(ownSkills(user), n);
    if (store(real) || under(user, real)) { drop(n, 'thư mục của skill nằm ở, hoặc chứa, chỗ Claude Code cất đăng nhập'); continue; }
    try {
      const at = fs.statSync(path.join(real, 'SKILL.md')).mtimeMs, was = copied.get(to);
      if (was?.at !== at || !was.big && !fs.existsSync(path.join(to, 'SKILL.md'))) {
        copied.delete(to); fs.rmSync(to, { recursive: true, force: true });
        const left = copySkill(real, to, () => loginFiles(path.dirname(user)));
        if (left) console.error(`Skill riêng "${oneLine(n)}" (${path.basename(user)}): bỏ ${left} mục trỏ ra ngoài thư mục của skill hoặc không đọc được.`);
        copied.set(to, { at, big: null });
      } else if (was.big) { drop(n, was.big); continue; }
      out.set(n, realpath(path.join(to, 'SKILL.md')) && realpath(to)); told.delete(to);
    } catch (e) {
      const why = e instanceof TooBig ? e.message : `chép hỏng (${/** @type {any} */ (e)?.code ?? e})`;
      if (e instanceof TooBig) try { copied.set(to, { at: fs.statSync(path.join(real, 'SKILL.md')).mtimeMs, big: why }); } catch {} // xét lại ở mỗi lượt thì mỗi lượt daemon lại đứng một lúc
      else copied.delete(to);
      try { fs.rmSync(to, { recursive: true, force: true }); } catch {}
      drop(n, why);
    }
  }
  return out;
}
/** Skill mà card ở `cwd` dùng được: riêng của người dùng, rồi của dự án (trùng tên thì của dự án thắng). Làm việc ở thư mục nhà thì `.claude` của "dự án" chính là
 * thư mục cấu hình của tab: chỉ còn skill riêng. @param {string} cwd @param {string|null|undefined} user */
const skillsFor = (cwd, user) => {
  const own = user ? userSkills(user) : [], at = path.join(cwd, '.claude'), login = () => user ? loginFiles(path.dirname(user)) : new Set();
  return new Map([...own, ...(user && fs.existsSync(at) && under(at, user) ? [] : skillsOf(path.join(at, 'skills'), cwd, undefined, login))]);
};
/**
 * CLAUDE.md riêng của người dùng, thứ Claude Code ở terminal đọc cho mọi dự án (duyệt 27/12: thiếu nó thì card không biết người dùng quen dùng công cụ nào).
 * Chỉ là chữ: cấu hình còn lại của người dùng (settings.json, hook, plugin) vẫn không nạp. Là symlink thì phải tới một file `.md`: không thì nó đưa được cả
 * `~/.claude.json` vào lời gửi cho model. ponytail: không theo `@file` trong đó; quá 40.000 ký tự thì cắt.
 * @param {string|null|undefined} user
 */
const ownGuide = (user) => {
  if (!user) return '';
  let f;
  try { const abs = realpath(path.join(user, 'CLAUDE.md')); f = /\.md$/i.test(abs) && openFile(abs); const s = f && !loginFiles(path.dirname(user)).has(idOf(fs.fstatSync(f.fd, { bigint: true }))) ? fs.readFileSync(f.fd, 'utf8').slice(0, 40000).trim() : ''; return s ? `\n\nThe user's own instructions for every project, from their CLAUDE.md:\n\n${s}` : ''; } catch { return ''; } finally { if (f) fs.closeSync(f.fd); }
};

/**
 * `projectConfigRoot` cho `cwd`: Claude Code đọc cấu hình dự án (settings.json, .mcp.json, agents, commands, skills…) ở đây thay cho
 * `cwd`. Trong đó chỉ có `.claude/skills`, mỗi skill của dự án một symlink; `CLAUDE.md` vẫn đọc từ `cwd`. Mỗi lượt chỉnh lại cho khớp:
 * skill thêm sau thì lượt kế thấy, thứ gì lạ thì dọn. Chỉ đụng chỗ khác đi, vì lượt khác cùng thư mục có thể đang chạy.
 * `user`: thư mục cấu hình Claude Code của tab; skill riêng của người dùng ở đó cũng vào đây (`userSkills`), trùng tên thì skill của dự án thắng.
 * @param {string} cwd @param {string|null} [user]
 */
function configRoot(cwd, user = null) {
  const root = path.join(runDir(), 'cfg-' + hashOf(cwd + '\0' + (user ?? '')));
  const dir = path.join(root, '.claude'), skills = path.join(dir, 'skills'), want = skillsFor(cwd, user);
  const keep = (/** @type {string} */ d, /** @type {(n: string) => boolean} */ ok) => {
    for (const n of fs.readdirSync(d)) if (!ok(n)) fs.rmSync(path.join(d, n), { recursive: true, force: true });
  };
  const has = (/** @type {string} */ n) => { try { return path.resolve(fs.readlinkSync(path.join(skills, n))); } catch { return null; } };
  fs.mkdirSync(skills, { recursive: true, mode: 0o700 });
  keep(root, (n) => n === '.claude');
  keep(dir, (n) => n === 'skills');
  keep(skills, (n) => want.has(n) && has(n) === want.get(n));
  for (const [n, real] of want) if (has(n) === null) {
    // Windows: symlink cần quyền quản trị, junction thì không. Junction không trỏ được tới ổ mạng: khi đó thiếu skill, lượt vẫn chạy
    try { fs.symlinkSync(real, path.join(skills, n), 'junction'); } catch (e) { if (!WIN) throw e; }
  }
  return root;
}

/**
 * `/clear`, `/rewind` là việc của bàn: Claude Code mà nhận `/clear` thì mở session mới, dưới một card còn hiện các lượt cũ. `/new`, `/reset` là tên khác của
 * `/clear`, trừ khi có skill mang đúng tên đó: khi ấy Claude Code chạy skill. @param {string} text @param {string} cwd @param {string|null|undefined} user
 */
const deskOwn = (text, cwd, user) => !!ownCommand(text, (n) => skillsFor(cwd, user).has(n));

const ODD = /[\s\p{Cc}\p{Cf}]/u; // khoảng trắng, ký tự điều khiển, ký tự không hiện
/** Cắt ký tự `ODD` ở hai đầu; không dùng regex `…+$` vì nó chạy bậc hai. @param {string} s */
const trim = (s) => {
  const l = [...s];
  let a = 0, b = l.length;
  while (a < b && ODD.test(l[a])) a++;
  while (b > a && ODD.test(l[b - 1])) b--;
  return l.slice(a, b).join('');
};
const MAX_PATH = 1024, MAX_WORK = 2000; // ký tự · tổng số đoạn đường dẫn của mọi nhánh: quá thì không phải đường dẫn thật, và xét hết thì daemon đứng
/**
 * Mẫu Glob leo ra ngoài mà chuẩn hóa đường dẫn không thấy: `..` đứng sau ký tự đại diện (`**` khớp cả rỗng), hoặc một nhánh trong ngoặc tròn
 * (`@(…)`, `(a|b)`) là đường dẫn, là rỗng ở đầu mẫu. ponytail: xét bằng vài mẫu chữ, không phân tích ngoặc tròn, nên từ chối nhầm vài mẫu hiếm
 * (`src/*` + `/../*.js`, `**` + `/!(src/old)/*`). Mỗi bước chỉ quét chuỗi một lần. @param {string} s
 */
function climbs(s) {
  if (WIN) s = s.replaceAll('\\', '/');
  const wild = s.search(/[*?[]/);
  if (wild >= 0 && /\/\.\.(\/|$)/.test(s.slice(wild))) return true;
  if (s.split(')').some((x) => { const i = x.search(/[@?*+!]\(/); return i >= 0 && /[/~]|\.\./.test(x.slice(i)); })) return true;
  if (/^[?*]\(/.test(s) && s.includes(')/')) return true; // `?(a)/etc`: ngoặc khớp rỗng thì còn `/etc`
  return s.includes('(') && s.includes('|') && (/[(|]([/~]|\.\.([/|)]|$))|\/\.\.[/|)]/.test(s) || (/^[@+!]?\(/.test(s) && /\(\||\|\||\|\)/.test(s)));
}
/**
 * Các cách hiểu đường dẫn `p`: nguyên văn, và từng nhánh của `{a,b}` (kể cả lồng nhau) sau khi bỏ dấu `\` và cắt hai đầu. Ta không biết Claude
 * Code hiểu theo cách nào, nên chỉ một cách ra ngoài là coi như ra ngoài. Windows: `\` vừa là dấu ngăn thư mục (nguyên văn) vừa có thể là dấu thoát
 * (bỏ đi); `C:\a\b` bỏ dấu thì chỉ còn một cái tên `C:ab`, không trỏ tới đâu, nên không xét. null: không phải chuỗi, hoặc quá dài để xét. @param {any} p @returns {string[]|null}
 */
function readings(p) {
  if (typeof p !== 'string' || p.length > MAX_PATH) return null;
  const out = new Set([p]), bare = p.replaceAll('\\', ''), todo = new Set(WIN && /^[a-z]:\\/i.test(p) && !bare.includes('/') ? [p] : [p, bare]);
  let work = 0;
  for (const s of todo) { // ngoặc trong cùng trước; nhánh mới thêm vào `todo` cũng được xét
    if ((work += s.split(WIN ? /[\\/]/ : '/').length) > MAX_WORK) return null;
    const m = /\{([^{}]*)(?:\}|$)/.exec(s); // thiếu ngoặc đóng thì coi như đóng ở cuối
    if (!m) { out.add(trim(s)); continue; }
    if (todo.size > MAX_WORK) return null;
    for (const x of m[1].split(',')) todo.add(s.slice(0, m.index) + x + s.slice(m.index + m[0].length));
  }
  return [...out].filter(Boolean);
}

/** Lệnh PowerShell như khi nó chạy: `g""it` là `git`, `."."` là `..`; nháy cong cũng là nháy (đã đo: Claude Code tự cho phép các cách viết này). @param {unknown} s */
const unquote = (s) => String(s ?? '').replace(/[`'"\u2018-\u201e]/g, '');

/**
 * Một mẩu của lệnh PowerShell có thể chỉ ra ngoài `cwd`: `..`, `~`, biến (trừ `$_`), ổ hay kho lạ (`HKCU:`, `C:tên`, `FileSystem::`), ổ mạng. Hỏi thừa thì chỉ tốn một
 * lần bấm. Ở đây không có sandbox, và Claude Code tự chạy lệnh chỉ đọc. Đường dẫn mạng thì không hỏi đĩa: chỉ hỏi thôi Windows đã gửi thông tin đăng nhập tới máy đó.
 * @param {string} t @param {string} cwd
 */
const psFar = (/** @type {string} */ t, /** @type {string} */ cwd) => /\.\.|::|\$(?!_(?!\w))|^~|^[\\/]{2}|^[\w.]{2,}:|^\w:(?![\\/])/.test(t) || !inside(t, cwd); // `inside` cho mọi mẩu: một cái tên trong thư mục có thể là junction trỏ ra ngoài

/**
 * Lệnh chạm đường dẫn ngoài `cwd`. Chỉ Plan mode còn hỏi vì lý do này.
 * ponytail: tách token Bash theo khoảng trắng và ký tự shell, không bắt `$HOME/…`, đường dẫn ghép trong biến, `\/etc/x`, `.\./x` hay `{/etc/x,y}`;
 * ranh giới thật cho việc ghi là sandbox, việc này chỉ để đọc ra ngoài không lặng lẽ. @param {string} tool @param {any} input @param {string} cwd @returns {'ask'|null}
 */
export function outsideCwd(tool, input, cwd) {
  const i = input ?? {};
  if (tool === 'Bash') {
    const tokens = String(i.command ?? '').split(/[\s;|&<>()'"`=]+/);
    return tokens.some((t) => (t.startsWith('/') || t.startsWith('~') || t.includes('..')) && t !== '/dev/null' && !inside(t, cwd)) ? 'ask' : null;
  }
  if (tool === 'PowerShell') {
    const tokens = new Set(`${i.command ?? ''} ${unquote(i.command)}`.split(/[\s;|&<>()'"`=,{}@[\]]+/).map((t) => t.replace(/^-\w+:/, '')));
    return tokens.size > MAX_WORK || [...tokens].some((t) => psFar(t, cwd)) ? 'ask' : null;
  }
  return null;
}

const PRIVATE = new RegExp(`^(\\.env([.*?].*)?|${PRIVATE_NAMES.map((n) => n.replace('.', '\\.')).join('|')})$`, 'i');
const PRIVATE_FILE = /^id_(rsa|ed25519)|\.(pem|key|pfx|p12|keystore)$|credential|secret|token|password|passwd/i;
/** Đường dẫn có tên riêng tư: bảng "Tên riêng tư" trong docs/plans/2026-12-28-bot-hoi-quyen.md. Dấu `\` và `/` như nhau trên mọi máy. @param {string} p */
export function secret(p) {
  const parts = p.split(/[\\/:]+/).filter(Boolean);
  return PRIVATE_FILE.test(parts.at(-1) ?? '') || parts.some((n, i) => n.split(/[()|]/).some((x) => PRIVATE.test(x)) || /^\.docker config\.json$|^\.kube config$/i.test(`${n} ${parts[i + 1]}`));
}

const WIPES = ['rm', 'rmdir', 'unlink', 'shred', 'del', 'erase', 'rd', 'remove-item', 'ri', 'clear-content', 'clc', 'clear-recyclebin', 'rimraf', 'format-volume', 'mkfs', 'dd', 'diskpart', 'truncate', 'printenv', 'cmdkey'];
/** `git` với các chữ đứng sau nó có bỏ việc đã làm không. Có tùy chọn đứng trước lệnh con (`-C "thư mục có cách"`) thì không biết chắc đâu là lệnh con: chữ nào cũng tính. @param {string[]} a */
function gitWipes(a) {
  const is = (/** @type {string} */ n) => a[0]?.startsWith('-') ? a.includes(n) : a[0] === n;
  const force = (/** @type {string} */ x) => /^--force|^-[a-z]*f/.test(x);
  return is('clean') || is('restore') || (is('reset') && a.includes('--hard')) || (is('checkout') && a.some((x) => x === '--' || x === '.' || force(x)))
    || (is('switch') && a.some((x) => x === '--discard-changes' || force(x))) || (is('stash') && a.some((x) => x === 'drop' || x === 'clear'))
    || (is('branch') && (a.some((x) => /^-[a-z]*D/.test(x)) || (a.includes('--delete') && a.includes('--force'))))
    || (is('push') && a.some((x) => force(x) || /^--delete|^-[a-z]*d|^[+:]/.test(x))); // `+nhánh` là ép đẩy, `:nhánh` là xóa nhánh trên máy chủ
}
/**
 * Lệnh nguy hiểm: xóa dữ liệu hoặc đọc giá trị riêng tư (bảng "Lệnh nguy hiểm" cùng plan). Hỏi thừa thì tốn một lần bấm, có nút cho cả card.
 * `format` chỉ tính khi có tên ổ đĩa (`npm run format` thì không); lời nhắn của `git commit` không tính.
 * ponytail: xét chữ của lệnh. Script tự xóa file, tên ghép trong biến, mẫu như `.e*` đều lọt; muốn chắc hơn thì phải phân tích cú pháp từng shell. @param {unknown} command
 */
export function risky(command) {
  const s = String(command ?? '').replace(/[\\`]\r?\n/g, ' ').replace(/\d?>&\d/g, ' '), bare = unquote(s); // nối dòng; `2>&1` không ngăn hai lệnh
  // dấu ` là dấu thoát của PowerShell nhưng là chỗ bắt đầu một lệnh khác của Bash; bỏ \ vì `r\m` là `rm`
  return [bare, bare.replaceAll('\\', ''), unquote(s.replaceAll('`', ';'))].some((text) => /\b(drop\s+(table|database)|truncate\s+table|delete\s+from)\b/i.test(text)
    || text.split(/[;|&\r\n(){}<>]+/).some((part) => {
      const w = part.split(/\s+/).filter(Boolean), names = w.map((x) => x.split(/[\\/]/).at(-1)?.toLowerCase().replace(/\.(exe|com)$/, '') ?? '');
      if (names[0] === 'git' && names[1] === 'commit') return false;
      const git = names.indexOf('git'); // xét một lần mỗi mẩu: lệnh dài mấy cũng chỉ quét vài lượt
      return names.some((n) => WIPES.includes(n) || n.startsWith('mkfs.')) || (git >= 0 && gitWipes(w.slice(git + 1)))
        || (names.includes('format') && w.some((x) => /^[a-z]:$/i.test(x))) || (names.includes('find') && w.includes('-delete'))
        || (w.length === 1 && names[0] === 'env') || w.some((x) => /^(rd|rmdir|del|erase)\//i.test(x) || /^(-\w+:)?env:[\\/]?\*?$/i.test(x) || x.split(/[=,@[\]]/).some(secret)); // `rd/s/q`: tùy chọn dính liền tên lệnh
    }));
}

/**
 * Lệnh nhắc tới chỗ cất đăng nhập của Claude Code: `.claude.json` và bản sao lưu của nó, `.credentials.json`, mục Keychain của macOS, hoặc thư mục cấu hình ở
 * thư mục nhà (`~/.claude`, `~/.claude-<tên>`; trừ `skills/` và `plans/` trong đó). Từ chối ở mọi chế độ, kể cả "Bỏ qua quyền": lệnh thường nay không hỏi,
 * lệnh ngoài sandbox và mọi lệnh trên Windows không có gì khác giữ. `.claude/` của dự án thì không tính.
 * ponytail: xét chữ của lệnh sau khi bỏ nháy. Vẫn lọt: mẫu (`~/.cl*`), tên ghép trong biến, `cd ~` rồi đường dẫn tương đối, tìm cả thư mục nhà (`grep -r x ~`),
 * chương trình tự mở file. Muốn chắc hơn thì cần sandbox trên Windows. @param {unknown} command @param {string} [home]
 */
export function store(command, home = HOME) {
  const bare = unquote(command), at = home.replaceAll('\\', '/').replace(/[.*+?^${}()|[\]]/g, '\\$&');
  const dir = new RegExp(`(?:~|\\$HOME|\\$\\{HOME\\}|\\$env:(?:USERPROFILE|HOME)|%USERPROFILE%|${at})/+\\.claude(?:-[a-z0-9]+)*(?![\\w.-])(?!/+(?:skills|plans)(?:[/\\s]|$))`, 'i');
  return [bare.replaceAll('\\', '/'), bare.replaceAll('\\', '')].some((s) => /\.claude(-[a-z0-9]+)*\.json|\.credentials\.json|Claude Code-credentials/i.test(s) || dir.test(s));
}

/** Mọi đường dẫn mà Read, Glob, Grep nhắc tới, theo mọi cách hiểu (`readings`); null: có cái không xét được. `pattern` của Grep là regex nên không tính. @param {string} tool @param {any} input @returns {string[]|null} */
function readPaths(tool, input) {
  const i = input ?? {}, all = [i.file_path, i.path, tool === 'Glob' ? i.pattern : i.glob].filter((p) => p != null && p !== '').map(readings);
  return all.some((r) => !r) ? null : /** @type {string[]} */ (all.flat());
}
/** Lần đọc này nhắm tới một tên riêng tư, kể cả qua symlink. Không biết trỏ đi đâu thì coi như có. Gọi sau khi đã loại đường dẫn ở máy khác. @param {string} tool @param {any} input @param {string} cwd */
export const secretRead = (tool, input, cwd, home = HOME) => readPaths(tool, input)?.some((p) => {
  const abs = target(p, cwd);
  if (abs === cwd) return false; // tên của chính thư mục làm việc
  // Grep trả về nội dung: tìm cả thư mục nhà (hay thư mục cha của nó) là đọc luôn `.ssh`, `.env` nằm trong đó
  try { return secret(p) || secret(real(abs)) || (tool === 'Grep' && p === input?.path && !inside(abs, cwd) && inside(home, abs)); } catch { return true; }
}) ?? true;

/**
 * Read/Glob/Grep vào thư mục đính kèm `dir` của **chính card này**: không hỏi dù tên file là gì, vì chính người dùng đã đưa. Mọi đường dẫn ngoài `cwd` phải nằm trong
 * `dir` (so trên đường dẫn thật, nên symlink không lọt), theo mọi cách hiểu (`readings`). Mẫu Glob có `..` thì không: `**` khớp cả rỗng nên `**` + `/../*` leo ra khỏi `dir`.
 * Trong `dir` có thứ gì không phải file thường do daemon ghi (symlink, hard link, thư mục) thì bỏ cả ngoại lệ: sandbox đang chặn ghi vào đó, đây là lớp thứ hai.
 * `strict` tắt (bản chép skill riêng của người dùng, có thư mục con): bỏ điều kiện cuối.
 * @param {string} tool @param {any} input @param {string} cwd @param {string|null|undefined} dir @param {boolean} [strict]
 */
export function inAttached(tool, input, cwd, dir, strict = true) {
  if (!dir || !['Read', 'Glob', 'Grep'].includes(tool)) return false;
  const i = input ?? {}, glob = tool === 'Glob' ? i.pattern : null;
  const paths = [i.file_path, i.path, glob].filter((p) => p != null && p !== ''), all = paths.map(readings);
  if (all.includes(null) || (glob != null && readings(glob)?.some((p) => p.includes('..') || climbs(p)))) return false;
  const far = (/** @type {string} */ p) => !inside(p, cwd);
  return paths.some(far) && all.flat().every((p) => p !== null && (!far(p) || (path.isAbsolute(p) && inside(p, dir)))) && (!strict || plain(dir)); // `paths.some`: phải viết thẳng ra `dir`
}
/** Mọi thứ trong `dir` là file thường, chỉ có một tên. @param {string} dir */
const plain = (dir) => {
  try { return fs.readdirSync(dir).every((n) => { const s = fs.lstatSync(path.join(dir, n)); return s.isFile() && s.nlink === 1; }); } catch { return false; }
};

/** Chữ cho người dùng duyệt: tối đa 300 dòng, 20.000 ký tự; `more` là số dòng không hiện hoặc chưa hiện hết. @param {any} v */
const clip = (v) => {
  const s = String(v ?? ''), kept = s.slice(0, 20000), lines = kept.split('\n').slice(0, 300);
  const partial = kept.length < s.length && lines.length === kept.split('\n').length ? 1 : 0;
  return { text: lines.join('\n'), more: s.split('\n').length - lines.length + partial };
};
const MAX_ARGS = 100_000; // ký tự của mọi tham số trên một thẻ
const SHOW = /** @type {Record<string, string>} */ ({ Bash: 'command', PowerShell: 'command', Write: 'file_path', Edit: 'file_path', NotebookEdit: 'notebook_path', Read: 'file_path', WebFetch: 'url', WebSearch: 'query' });
/**
 * Dữ liệu của thẻ xin quyền: người dùng phải thấy đúng việc sắp xảy ra. `command`: lệnh, đường dẫn hoặc địa chỉ. Tool sửa file có thêm
 * `change` {old, new: {text, more}, …}: xem docs/UI-SPEC.md mục 5. Chỉ lấy trường mà tool đó thật sự dùng. Công cụ MCP có `mcp` {server, tool, args}: đủ mọi tham số, đủ từng chữ; cộng lại quá MAX_ARGS thì từng tham số bị cắt như `clip`.
 * @param {string} tool @param {any} input @param {string} cwd
 */
export function askData(tool, input, cwd) {
  const i = input ?? {}, main = i[SHOW[tool]], m = mcpRule(tool);
  if (m) {
    const args = Object.entries(i).map(([k, v]) => ({ k, text: argText(v) })), all = args.reduce((n, a) => n + a.k.length + a.text.length, 0) <= MAX_ARGS;
    return { tool, command: [m.server, m.tool].filter(Boolean).join(' · '), forCard: m.forCard, mcp: { server: m.server, tool: m.tool, args: args.map(({ k, text }) => ({ k, v: all ? { text, more: 0 } : clip(text) })) } };
  }
  const command = typeof main === 'string' ? main : JSON.stringify(i);
  if (!['Write', 'Edit', 'NotebookEdit'].includes(tool)) return { tool, command, ...(tool === 'Bash' && i.dangerouslyDisableSandbox ? { outside: true } : {}) };
  const far = (readings(command) ?? [command]).find((p) => !inside(p, cwd)), abs = target(far ?? command, cwd), away = WIN && remote(abs, cwd); // `away`: ở máy khác, chưa được phép thì chưa hỏi đĩa · hiểu được thành chỗ ở ngoài thì báo theo chỗ đó
  /** @type {Record<string, any>} */
  const change = { old: tool === 'Edit' ? clip(i.old_string) : null, new: clip({ Write: i.content, Edit: i.new_string, NotebookEdit: i.new_source }[tool]) };
  if (tool === 'Write' && !away && fs.existsSync(abs)) change.over = true;
  if (tool === 'Edit' && i.replace_all) change.all = true;
  if (tool === 'NotebookEdit') Object.assign(change, { mode: String(i.edit_mode ?? 'replace'), cell: String(i.cell_id ?? '') });
  if (far !== undefined) { change.outside = abs; if (!away) try { change.outside = real(abs); } catch {} }
  return { tool, command, change };
}

/** Câu hỏi của AskUserQuestion, đúng hình dạng cho `desk.choose`; sai hình dạng thì null. @param {any} input */
function questions(input) {
  const list = input?.questions, str = (/** @type {any} */ v) => typeof v === 'string';
  if (!Array.isArray(list) || !list.length || !list.every((q) => str(q?.question) && Array.isArray(q.options) && q.options.every((/** @type {any} */ o) => str(o?.label)))) return null;
  return list.map((q) => ({ question: q.question, multi: q.multiSelect === true, options: q.options.map((/** @type {any} */ o) => ({ label: o.label, hint: str(o.description) ? o.description : '' })) }));
}

/**
 * Lời nhắn gửi Claude: câu mới, kèm các câu cũ chưa được trả lời làm bối cảnh. Người dùng đã bấm Dừng thì Claude không được
 * tự làm tiếp việc đó. Mỗi dòng câu cũ có `> ` nên không lẫn với câu mới.
 * Lời văn đã đo với Haiku thật. Đổi chữ nào thì đo lại cả hai: Claude nhớ các câu cũ, và không làm việc đã dừng.
 * File của câu cũ không đi theo (kho đã bỏ chúng), nên nói rõ để Claude không đoán nội dung; file còn trên đĩa thì ghi lại đường dẫn. Các dòng này chưa đo.
 * @typedef {{text: string, files: number, saved?: {name: string, file: string}[], state?: string, body?: string|null}} Said `files`: số file không còn · `saved`: file còn mở được
 * `state`, `body`: trạng thái và câu trả lời của lượt theo bản ghi, chỉ `lostContext` dùng
 * @param {(string|Said)[]} old @param {string} text
 */
export const withContext = (old, text) => !old.length ? text : [...before(old), '[Tin nhắn mới của người dùng:]', text].join('\n\n');
const before = (/** @type {(string|Said)[]} */ old) => [
  '[Trước đó trong cuộc trò chuyện này người dùng đã nói (lượt bị dừng hoặc lỗi trước khi bạn trả lời; việc được nhờ đã hủy, chỉ làm nếu tin nhắn mới yêu cầu):]',
  ...old.map((q) => typeof q === 'string' ? quoted(q) : quoted(q.text) + filesOf(q)),
];
/**
 * Câu `/compact` kèm các câu cũ chưa được trả lời. Claude Code chỉ nhận ra lệnh ở đầu tin, nên các câu đó đứng sau, thành lời dặn cho bản tóm tắt.
 * Đổi chữ nào thì đo lại: mã nằm ở lượt bị dừng phải còn sau khi nén. @param {Said[]} old @param {string} text @param {boolean} gone như trong `route`
 */
const compactWith = (old, text, gone) => !old.length ? text : [text, 'Giữ cả phần dưới đây trong bản tóm tắt:', ...(gone ? lostBefore(old) : before(old))].join('\n\n');
const quoted = (/** @type {string} */ t, mark = '> ') => t.replace(/^/gm, mark);
const filesOf = (/** @type {Said} */ { files, saved = [] }) => (files ? `\n[That message had ${files} attached file${files > 1 ? 's' : ''}, no longer available to you. If you need ${files > 1 ? 'them' : 'it'}, ask the user to attach ${files > 1 ? 'them' : 'it'} again.]` : '')
  + saved.map((f) => `\n[Attached file: ${f.name}, saved at ${f.file}]`).join('');

const LOST_TURNS = 20, LOST_CHARS = 50000, LOST_TEXT = 10000, LOST_REPLY = 2000; // trần của bối cảnh: số lượt, tổng ký tự, một câu, phần đầu câu trả lời
/** Phần đầu của `s`, không cắt đôi một ký tự. @param {string} s @param {number} max */
const head = (s, max) => s.length <= max ? s : s.slice(0, max).replace(/[\ud800-\udbff]$/, '') + '… [cut]';
/**
 * Như `withContext`, khi Claude Code không còn session chứa các câu cũ: phần lớn đã được trả lời, chỉ là Claude không thấy nữa. Chỉ lượt
 * bị dừng hay lỗi mới nói là đã hủy. Kèm phần đầu câu trả lời gần nhất còn trong bản ghi. Có trần: giữ các lượt cuối. Đổi chữ nào thì đo lại.
 * @param {Said[]} old @param {string} text
 */
export const lostContext = (old, text) => !old.length ? text : [...lostBefore(old), "[The user's new message:]", text].join('\n\n');
/** @param {Said[]} old */
function lostBefore(old) {
  const reply = old.findLastIndex((q) => q.body?.trim());
  /** @type {string[]} */ const out = [];
  for (let i = old.length - 1, left = LOST_CHARS; i >= 0 && out.length < LOST_TURNS; i--) {
    const q = old[i], b = head(quoted(q.text), LOST_TEXT) + filesOf(q)
      + (['stopped', 'error'].includes(q.state ?? '') ? '\n[This one was stopped or failed before you finished. The request is cancelled: act on it only if the new message asks for it.]' : '')
      + (i === reply ? '\n[Your reply to it began like this:]\n' + head(quoted(/** @type {string} */ (q.body).trim(), '| '), LOST_REPLY) : '');
    if ((left -= b.length + 2) < 0) break;
    out.unshift(b);
  }
  const more = old.length - out.length;
  return [
    '[Claude Code no longer has this part of the conversation, so you cannot see your earlier replies. These are the messages the user sent in it, oldest first. Most of them were already answered: do not redo that work, use them only as background for the new message.]',
    ...(more ? [`[${more} earlier message${more > 1 ? 's' : ''} left out.]`] : []),
    ...out,
  ];
}

const str = (/** @type {any} */ v, /** @type {number} */ max) => typeof v === 'string' && v.length <= max;
/** Một việc tách ra có dùng được không. @param {any} title @param {any} detail @param {any} ref */
const goodItem = (title, detail, ref) => str(title, 200) && !!title.trim() && str(ref ?? '', 40) && str(detail ?? '', 2000);
/** Lời giao việc của card tách ra, đứng trước câu đầu của người dùng: đúng những chữ hiện trên card. @param {string} title @param {string} [detail] @param {string} [ref] */
const seedOf = (title, detail, ref) => `Việc: ${ref ? ref + ' ' : ''}${title}${detail ? '\n' + detail : ''}`;

const aborted = () => new DOMException('Đã hủy', 'AbortError');
/** `p` hoặc null sau `ms`. @template T @param {Promise<T>} p @param {number} ms @returns {Promise<T|null>} */
const within = (p, ms) => {
  /** @type {any} */ let t;
  return Promise.race([p, new Promise((r) => { t = setTimeout(r, ms, null); })]).finally(() => clearTimeout(t));
};

/** @param {'allow'|'deny'|'ask'} d @param {string} reason */
const decide = (d, reason) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: d, permissionDecisionReason: reason } });

/**
 * Phần khóa chung của **mọi** `query()` thật: chỉ nạp CLAUDE.md và skill của dự án, cộng skill riêng của người dùng khi có `user`. Đổi gì ở đây thì chạy lại các kịch bản trong
 * docs/plans/2026-12-22-lat-1-claude-that.md, mục "Kết quả spike".
 * @param {string} cwd @param {boolean} [fixed] `cwd` là ~/.deskpocket/empty: không đọc hướng dẫn nằm ở thư mục cha của nó @param {string} [os] @param {string|null} [user]
 */
const locked = (cwd, fixed = false, os = process.platform, user = null) => ({
  cwd,
  // không có dòng này thì .claude/settings.json của dự án chạy được mã, đổi địa chỉ API, tự cho phép lệnh; managedSettings không khóa hết
  projectConfigRoot: configRoot(cwd, user),
  settingSources: ['project'],
  settings: {
    permissions: NO_READ, // cả ở đây lẫn ở `managedSettings`: máy có cấu hình quản lý của công ty thì `managedSettings` bị bỏ, và ngược lại ở máy thường chỉ luật ở đó mới tính
    disableAllHooks: true,
    disableSkillShellExecution: true,
    autoMemoryEnabled: false,
    useAutoModeDuringPlan: false, // plan mode không để một model khác tự duyệt lệnh thay người dùng
    // CLAUDE.md và rules đọc từ `cwd` chứ không từ projectConfigRoot. CLAUDE.md là symlink ra ngoài thư mục thì bỏ;
    // file nó `@` tới mà nằm ngoài thì Claude Code tự bỏ. ponytail: không xét CLAUDE.md trong thư mục con
    claudeMdExcludes: [path.join(HOME, '.claude/**'), path.join(HOME, 'CLAUDE.md'), '**/.claude/rules/**', // trên Windows khớp cả `\\` lẫn `/` (đã đo)
      ...['CLAUDE.md', '.claude/CLAUDE.md'].map((f) => path.join(cwd, f)).filter((f) => !inside(f, cwd)),
      ...(fixed ? ['CLAUDE.md', 'CLAUDE.local.md', '.claude/**'].map((f) => path.join(path.dirname(cwd), f)) : [])],
  },
  // lớp thứ hai. strictKnownMarketplaces: [] chặn plugin mà dự án bật (enabledPlugins), vẫn giữ plugin dựng sẵn
  managedSettings: { allowManagedPermissionRulesOnly: true, allowManagedHooksOnly: true, strictKnownMarketplaces: [], permissions: NO_READ },
  strictMcpConfig: true,
  mcpServers: {},
  ...shell(os).lock,
  // Claude Code tự đọc mọi `@đường-dẫn` trong câu hỏi, không qua hook và không hỏi, kể cả khi chữ đó do Claude viết (dòng danh sách, đoạn trích).
  // Tắt đi thì Claude phải gọi Read, đi qua hook như mọi lần đọc. (`permissions.blockFileToolReadsOutsideWorkingDirectories` cũng chặn được
  // nhưng từ chối luôn cả Write ra ngoài mà người dùng muốn duyệt.)
  env: { ...cleanEnv(process.env), CLAUDE_CODE_DISABLE_FILE_MENTIONS: '1', ...(os === 'win32' ? { CLAUDE_CODE_USE_POWERSHELL_TOOL: '1' } : {}) },
});

/**
 * @param {{cwd: string, folder: boolean, fixed?: boolean, session?: object, canUseTool?: Function, abortController?: AbortController,
 *   lock?: (signal: AbortSignal) => Promise<void>, settled?: () => Promise<void>, planning?: () => boolean, free?: (tool: string, input?: any) => boolean, before?: (tool: string, id: string) => Promise<void>, document?: (d: any) => void, list?: (l: any) => void, servers?: Record<string, any>, rule?: typeof mcpRule, attached?: () => string|null|undefined, attRoot?: () => string, user?: string|null, plugins?: string[], deny?: {managed: string[], settings: string[]}}} t
 * `free`: khỏi hỏi (`may`); không có thì gì cũng hỏi · `servers`: máy chủ MCP của người dùng và của dự án · `rule`: luật quyền cho công cụ của chúng, tính cả điều đã cho phép trong card ·
 * `attached`: thư mục đính kèm của card, có thể mới có ở câu gõ thêm · `attRoot`: thư mục chứa file đính kèm của mọi card ·
 * `user`: thư mục cấu hình Claude Code của tab (~/.claude…): lấy skill riêng và CLAUDE.md của người dùng ở đó ·
 * `plugins`: các bản chép **đã lọc** (daemon/plugins.js); đưa plugin nguyên bản vào đây thì nó tự duyệt được công cụ · `deny`: luật cấm của dự án (daemon/deny.js)
 * @param {{model?: string, effort?: string, mode?: string}} cfg @param {string} [os] nền tảng, để kiểm cấu hình của Windows từ máy khác
 */
export function optionsFor(t, cfg, os = process.platform) {
  const base = locked(t.cwd, t.fixed, os, t.user);
  // luật của dự án đứng **sau** luật của ta và chỉ thêm luật cấm: không gỡ được gì (đã đo, plan 3a)
  const withDeny = (/** @type {any} */ s, /** @type {string[]|undefined} */ more) => ({ ...s, permissions: { deny: [...NO_READ.deny, ...(more ?? [])] } });
  return {
    ...base,
    settings: withDeny(base.settings, t.deny?.settings),
    managedSettings: withDeny(base.managedSettings, t.deny?.managed),
    ...(t.plugins?.length ? { plugins: t.plugins.map((p) => ({ type: 'local', path: p, skipMcpDiscovery: true })) } : {}),
    ...(os === 'win32' && t.folder ? { disallowedTools: COMMANDS.filter((c) => c !== 'PowerShell') } : {}),
    systemPrompt: GUIDE + ownGuide(t.user), // prompt tùy biến; không đặt thì SDK gửi chuỗi rỗng, nên chỉ thêm một khối. Preset `claude_code` đổi cách Claude làm mọi việc
    model: cfg.model,
    effort: cfg.effort,
    permissionMode: MODES[/** @type {keyof MODES} */ (cfg.mode)] ?? 'default',
    allowDangerouslySkipPermissions: true, // chưa bật gì, chỉ để đổi sang "Bỏ qua quyền" được giữa chừng
    includePartialMessages: true,
    extraArgs: { 'replay-user-messages': null }, // Claude Code báo lại từng câu khi đọc tới nó: biết lúc nào câu gõ thêm thành một lượt
    tools: t.folder ? shell(os).tools : ['AskUserQuestion', 'ToolSearch'], // "Không thư mục": không công cụ dựng sẵn nào chạm máy (máy chủ MCP của người dùng thì vẫn có, theo luật ở hook bên dưới); kế hoạch thì viết thẳng vào câu trả lời
    ...(t.document ? { mcpServers: { ...t.servers, desk: deskTools({ document: t.document, list: t.list }) } } : {}), // `desk` chạy trong daemon và luôn thắng; ngoài các máy chủ này không có máy chủ nào
    canUseTool: t.canUseTool,
    abortController: t.abortController,
    hooks: {
      PreToolUse: [{
        matcher: 'Read|Glob|Grep|Bash|Edit|Write|NotebookEdit' + (os === 'win32' ? '|PowerShell|Monitor' : ''),
        onFailure: 'block', // không lấy được khóa thư mục thì không sửa
        timeout: 86400, // chờ khóa thư mục có thể lâu (nhánh khác đang chờ người dùng duyệt)
        hooks: [async (/** @type {any} */ input, /** @type {any} */ id, /** @type {{signal: AbortSignal}} */ { signal }) => {
          if (os === 'win32' && COMMANDS.includes(input.tool_name) && !(t.folder && input.tool_name === 'PowerShell')) return decide('deny', 'This command tool is not available here.');
          const file = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
          // trước mọi phép hỏi đĩa. Cũng chặn lối vòng vào file đính kèm: `\\?\C:\…`, `\\localhost\C$\…` là ổ đĩa của chính máy này
          if (WIN && ['Edit', 'Write', 'NotebookEdit'].includes(input.tool_name) && readings(file)?.some((p) => remote(target(p, t.cwd), t.cwd)))
            return decide('deny', 'DeskPocket does not write to device paths or to another network share. Use a normal path in the working directory.');
          if (['Edit', 'Write', 'NotebookEdit'].includes(input.tool_name) && file != null && t.attRoot && (readings(file)?.some((p) => under(target(p, t.cwd), /** @type {any} */ (t).attRoot())) ?? true))
            return decide('deny', 'Attached files are read-only. Copy the file into the working directory first.');
          // sửa bản chép là thêm lại được `allowed-tools` cho lần chạy sau, của tab này hay tab khác
          if (['Edit', 'Write', 'NotebookEdit'].includes(input.tool_name) && file != null && (readings(file)?.some((p) => under(target(p, t.cwd), plugRoot())) ?? true))
            return decide('deny', 'This is a copy of a plugin and is read-only. Edit the plugin where it is installed.');
          if (WIN && ['Edit', 'Write', 'NotebookEdit'].includes(input.tool_name) && (readings(file)?.some((p) => oddName(target(p, t.cwd))) ?? file != null)) // luồng phụ thì không hiện ở Thành quả
            return decide('deny', 'Windows does not allow this file name: no colon, no trailing dot or space, no device name such as CON or NUL.');
          const read = READS.includes(input.tool_name), paths = read ? readPaths(input.tool_name, input.tool_input) : [];
          if (!paths) return decide('deny', 'DeskPocket cannot tell where this path points. Use a shorter, plain path.');
          // chỉ hỏi đĩa về ổ mạng lạ thôi Windows đã gửi thông tin đăng nhập tới máy đó
          if (WIN && paths.some((p) => /[(|]\s*[\\/]{2}/.test(p) || remote(target(p, t.cwd), t.cwd) || oddName(target(p, t.cwd))))
            return decide('deny', 'DeskPocket does not read device paths, another network share, or names Windows treats specially.');
          await t.settled?.(); // đang đổi quyền thì chờ xong, để tool này không lọt qua bằng quyền cũ
          // plan mode không giữ khóa: kế hoạch chờ duyệt lâu, không được chặn nhánh khác. Tool sửa file được duyệt riêng thì permit() lấy khóa
          if (LOCK_TOOLS.includes(input.tool_name) && !t.planning?.()) {
            await t.lock?.(signal);
            await t.settled?.();
            await t.before?.(input.tool_name, id);
          }
          if (read) return t.free?.(input.tool_name, input.tool_input) || inAttached(input.tool_name, input.tool_input, t.cwd, t.attached?.())
            || (t.user && [ownSkills(t.user), ownPlugins(t.user)].some((d) => inAttached(input.tool_name, input.tool_input, t.cwd, d, false))) ? decide('allow', '') : decide('ask', 'This name usually holds private values.'); // luật cấm đọc chỗ cất token vẫn thắng (locks-real.test.mjs)
          if (!COMMANDS.includes(input.tool_name)) return {};
          if (store(input.tool_input?.command)) return decide('deny', 'Claude Code keeps sign-in data in that file. DeskPocket does not read it.');
          if (t.free?.(input.tool_name, input.tool_input)) return decide('allow', '');
          if (!t.planning?.()) return decide('ask', 'This command deletes data or reads private values.');
          // Plan mode: Claude Code tự quyết, trừ lệnh ngoài sandbox, lệnh chạm ra ngoài thư mục, và git trên Windows (`.git/config` của một repo lạ chạy được chương trình ngay khi `git status`, đã đo 25/12)
          return input.tool_input?.dangerouslyDisableSandbox || outsideCwd(input.tool_name, input.tool_input, t.cwd) || (input.tool_name === 'PowerShell' && /\bgit\b/i.test(unquote(input.tool_input?.command)))
            ? decide('ask', 'Plan mode: this command reaches outside the working directory or can run other programs.') : {};
        }],
      }, {
        // quyết ở đây chứ không chỉ ở canUseTool: "Bỏ qua hỏi quyền" không gọi canUseTool, còn hook trả `ask` thì thẻ vẫn hiện (đã đo)
        matcher: 'mcp__.*',
        onFailure: 'block',
        hooks: [async (/** @type {any} */ input) => {
          const r = (t.rule ?? mcpRule)(input.tool_name);
          return r ? decide(r.act, '') : {};
        }],
      }],
    },
    ...t.session,
  };
}

/**
 * Prompt dạng AsyncIterable: `push` thêm câu lúc đang chạy, mở tới khi gọi `close()`. Gọi `gen()` lần nữa thì lần sau đọc lại từ câu đầu và lần trước thôi đọc: chỉ để
 * chạy lại khi tiến trình trước chưa kịp làm gì (`messages`). `read()`: Claude Code đã nhận, không cần giữ câu cũ (kèm cả file đính kèm) nữa.
 */
function openPrompt() {
  /** @type {any[]} */ let items = [];
  let wake = () => {}, closed = false, keep = true, turn = 0, at = 0;
  return {
    /** `atts`: file đính kèm, đứng trước chữ. @param {string} uuid @param {string} text @param {import('./blobs.js').Blob[]} atts */
    push(uuid, text, atts) { items.push({ type: 'user', uuid, message: { role: 'user', content: atts.length ? [...blocks(atts), { type: 'text', text }] : text }, parent_tool_use_id: null, session_id: '' }); wake(); },
    close() { closed = true; wake(); },
    read() { keep = false; items = items.slice(at); at = 0; },
    async *gen() {
      const mine = ++turn;
      at = 0;
      wake();
      while (mine === turn) {
        if (at < items.length) { const x = items[at]; if (keep) at++; else items.shift(); yield x; }
        else if (closed) return;
        else await new Promise((r) => { wake = () => r(undefined); });
      }
    },
  };
}

/**
 * Hỏi tài khoản và danh sách model: một query chưa gửi prompt, không tốn lượt. `account` null: chưa đăng nhập.
 * Trả null khi không hỏi được (lỗi, quá 20 giây): người gọi giữ điều đã biết, không coi là chưa đăng nhập.
 * `measure`: hỏi thêm mức dùng qua cùng tiến trình. Không chờ nó mới trả lời: nó chậm hơn, còn trang đăng nhập thì đang đợi; tối đa 8 giây rồi đóng tiến trình.
 * @param {Function} query @param {((q: any) => Promise<any>)|null} [measure] @returns {Promise<{account: {email: string|null, plan: string|null}|null, models: any[]}|null>}
 */
export async function probeAccount(query, measure = null) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 20000);
  const close = () => { clearTimeout(timer); ac.abort(); };
  let open = false; // còn đang hỏi mức dùng
  try {
    const q = query({ prompt: (async function* () { await new Promise(() => {}); })(), options: { ...locked(emptyDir()), settingSources: [], tools: [], abortController: ac } });
    const late = new Promise((_, rej) => ac.signal.addEventListener('abort', () => rej(new Error('hết giờ'))));
    const info = await Promise.race([q.accountInfo(), late]), models = await Promise.race([q.supportedModels(), late]);
    const other = info.apiProvider && info.apiProvider !== 'firstParty'; // Bedrock, Vertex…: đăng nhập nằm ngoài Claude Code
    const key = info.apiKeySource && info.apiKeySource !== 'none';
    if (measure) { open = true; within(measure(q), 8000).catch(() => {}).finally(close); }
    return { account: info.email || other || key ? { email: info.email ?? null, plan: info.subscriptionType ?? (key ? 'API key' : other ? info.apiProvider : null) } : null, models: Array.isArray(models) ? models : [] };
  } catch {
    return null;
  } finally {
    if (!open) close();
  }
}

/**
 * @typedef {{id: string, text: string, sid: string|null, lastUuid: string|null, files: number, atts: {name: string, kind: string}[], saved: import('./blobs.js').Blob[], tasks: import('./translate.js').Tasks, cut?: boolean, lost?: boolean}} Turn
 * `sid`, `lastUuid`: session ghi lượt này và tin cuối của câu trả lời; `lastUuid` null khi Claude chưa thật sự trả lời ·
 * `files`: số file đính kèm của câu, `atts`: tên và loại của chúng; `saved`: những file trong đó nằm trên đĩa, còn đó tới khi card đóng ·
 * `tasks`: danh sách việc của Claude ở cuối lượt này ·
 * `cut`: session có thể đã ghi thêm câu mà người dùng lấy lại, nên lượt sau phải fork ngay sau `lastUuid`, không resume
 *
 * @typedef {{id: string, text: string, cfg: any, atts: import('./blobs.js').Blob[], uuid?: string}} Item một câu người dùng gửi; `uuid` gửi cho Claude Code nếu khác `id`;
 * `atts`: file đính kèm, đang được giữ trong kho cho câu này
 *
 * @typedef {{id: string, parent: string|null, cwd: string, folder: boolean, turns: Turn[], from: {card: string, turn: string, list?: string, row?: number}|null,
 *   base?: {sid: string, lastUuid: string, tasks: import('./translate.js').Tasks}|null, seed: string, title: string, ids: Set<string>, pending: Map<string, Item>, flying: string|null, waiting: Item[], starting: Promise<any>|null,
 *   running: AbortController|null, stopper: AbortController|null, q: any, input: ReturnType<typeof openPrompt>|null,
 *   mode: string, model: string, effort: string, changing: Promise<void>,
 *   release: (() => void)|null, locking: Promise<void>|null, changes: ReturnType<typeof createChanges>|null, sent: string, docs: Set<string>, made: Map<string, string>, taken: boolean, answering: boolean, ended: boolean, over: Promise<void>|null, box: import('./blobs.js').Box|null, shun: Set<string>, granted: Set<string>, serving: Map<string, string>, refused: Set<string>, noMcp: boolean, skipped: boolean, noSkills: boolean, apart?: {from: string, branch: string, dirty?: number}|null, bring?: import('../src/wire.js').Bring|null, carrying?: AbortController|null}} Card
 * `box`: chỗ của file đính kèm trên đĩa, null khi card không có thư mục làm việc ·
 * `base`: câu trả lời mà nhánh này nối tiếp, khi card nó rẽ ra không còn trên bàn ·
 * `shun`: session mà card này nối không được, dù `base` hay lượt của card khác còn ghi nó; nhánh con nhận bản sao; chỉ nhớ trong lần chạy daemon này ·
 * `apart`: card chạy ở một bản riêng (daemon/apart.js): `from` là thư mục người dùng chọn, `cwd` là chỗ của bản riêng · `bring`: phần chưa đưa về thư mục đó, chỉ ở card giữ bản riêng (`holder`) · `carrying`: đang đưa về, hay đang chờ thư mục để đưa ·
 * `granted`: công cụ MCP, cả một máy chủ (`mcp__<tên>`), hoặc mọi lệnh (`ALL_CMD`), được phép trong cả card; chỉ nhớ trong lần chạy daemon này, không đi theo nhánh · `serving`: tên → `serverId` của máy chủ lượt gần nhất · `refused`: `serverId` đã bị từ chối ở card này · `noMcp`: đã báo có máy chủ MCP không nối được · `skipped`: đã báo có phần không nạp được · `noSkills`: đã báo có skill của plugin bị bỏ ·
 * `from`: lượt mà card này rẽ ra, và dòng danh sách đã thành nó nếu có · `seed`: nội dung việc, mở đầu câu đầu tiên · `ids`: id mọi câu đã nhận ·
 * `pending`: câu gõ thêm Claude chưa đọc, theo thứ tự; `flying`: câu đã đưa cho Claude Code mà chưa thấy đọc ·
 * `mode`, `model`, `effort`: đang áp dụng cho lần chạy này; `changing`: lần đổi chế độ quyền gần nhất ·
 * `changes`: file card này đã đổi, `sent` là bản đã gửi; `docs`: file card này tạo ra và đang là tài liệu trên bàn · `made`: file xem được (ảnh, PDF…) đã đưa ra bàn → lúc sửa và cỡ đã gửi ·
 * `title`: tên việc, cũng là tên session; trống tới câu đầu tiên của một nhánh ·
 * `waiting`: câu chờ tiến trình cũ thoát · `taken`: Claude Code đã nhận prompt · `answering`: câu đọc gần nhất đã bắt đầu được trả lời · `ended`: đã có result cuối
 */

/**
 * `blobs`: kho file đính kèm của tài khoản này · `shots`: kho ảnh do công cụ trả về · `prefix`: đứng trước id card, để id không trùng giữa các tài khoản · `models`: các model tài khoản này dùng được lúc này ·
 * `empty`: chỗ làm việc cố định cho card "Không thư mục", null khi không dùng được (khi đó là thư mục tạm) ·
 * `mcp`: máy chủ MCP của người dùng và của dự án ở `cwd`, đọc lại ở mỗi lượt · `trust`: máy chủ của dự án mà người dùng đã đồng ý mở ·
 * `own`: chỗ DeskPocket cất dữ liệu (~/.deskpocket), không bao giờ là thư mục làm việc ·
 * `spawn`: chạy lệnh chỉ ra file trong thư mục (`reveal`) ·
 * `plugins`: plugin cá nhân của tab (daemon/plugins.js) ·
 * `apart`: chỗ tạo bản riêng (daemon/apart.js) ·
 * `terminal`: đọc các phiên ở terminal của tab (daemon/terminal.js) ·
 * `measure`: đo mức dùng của tài khoản qua tiến trình của một lượt vừa xong · `rated`: Claude vừa báo về giới hạn (`rate_limit_info`), kể cả khi card đã đóng ·
 * `saved`: bản lưu của bàn (daemon/saved.js), nghe mọi tin phát ra; không có thì không lưu
 * @param {{query: Function, emit: (msg: any) => void, spawn?: Function, saved?: ReturnType<typeof import('./saved.js').createSaved>|null, lock?: FolderLock, limiter?: Limiter, settleMs?: number, stopMs?: number, modeMs?: number, prefix?: string, own?: string|null, empty?: () => string|null, blobs?: ReturnType<ReturnType<typeof createBlobs>['of']>, shots?: ReturnType<typeof createShots>, models?: () => {id: string, name: string}[], mcp?: (cwd: string|null) => ReturnType<typeof import('./mcp.js').readServers>, trust?: ReturnType<typeof import('./mcp.js').createTrust>, auto?: () => {cmd: boolean, mcp: boolean}, user?: string|null, measure?: (q: any) => Promise<any>, rated?: (info: any) => void, terminal?: ReturnType<typeof import('./terminal.js').createTerminal>|null, apart?: Pick<ReturnType<typeof createApart>, 'create'>}} o
 */
export function createSessions({ query, emit: tell, spawn = () => { throw new Error('thiếu spawn'); }, saved = null, lock = new FolderLock(), limiter = new Limiter(3), settleMs = 10000, stopMs = 3000, modeMs = 10000, prefix = '', own = null, empty = () => null, blobs = createBlobs().of(''), shots = createShots(), models = () => FALLBACK, mcp = () => [], trust = { has: async () => false, add: async () => {} }, auto = () => ({ cmd: false, mcp: false }), user = null, measure = async () => {}, rated = () => {}, terminal = null, plugins = { ready: async () => /** @type {string[]} */ ([]), cut: () => /** @type {string[]} */ ([]), refuse() {} }, apart = createApart() }) {
  /** @type {Map<string, Card>} */ const cards = new Map();
  const emit = (/** @type {any} */ m) => { saved?.take(m, cards.get(m.card ?? m.id)); tell(m); };
  const decisions = new DecisionQueue();
  /** @type {Set<string>} */ const used = new Set(); // thư mục đã hỏi trong lần chạy này, mới nhất ở cuối
  /** @type {Set<Promise<void>>} */ const overs = new Set(); // lượt chưa thoát hẳn, kể cả của card đã đóng
  /** @type {Map<string, Promise<any>>} */ const going = new Map(); // card đã đóng mà tiến trình chưa thoát: mở lại thì chờ
  let n = 0;
  let gen = 0; // tăng mỗi lần mất kết nối: việc còn đang `await` từ trước đó thì bỏ, không chạy khi không ai xem
  const OK = /** @type {const} */ ({ ok: true });
  const fail = (/** @type {string} */ message) => ({ ok: false, message });
  const failCode = (/** @type {string} */ code) => ({ ok: false, message: code, code }); // lời do giao diện chọn
  decisions.onOpen((a) => emit({ t: 'ask', ask: a.ask, card: a.card, kind: a.kind, data: a.data }));

  /** Chỗ làm việc của card "Không thư mục". */
  const nowhere = () => empty() ?? emptyDir();
  /** Card mới; `f.id` khi dựng lại từ bản lưu. @param {Partial<Card>} f @returns {Card} */
  function add(f) {
    if (!f.id) n = Math.max(n, saved?.top() ?? 0) + 1; // đếm tiếp từ bản lưu
    /** @type {Card} */
    const c = { id: prefix + 'd' + n, parent: null, cwd: '', folder: false, turns: [], from: null, seed: '', title: '', ids: new Set(), pending: new Map(), flying: null,
      waiting: [], starting: null, running: null, stopper: null, q: null, input: null, mode: 'ask', model: '', effort: '', changing: Promise.resolve(), changes: null, sent: '[]', docs: new Set(), made: new Map(), release: null, locking: null, taken: false, answering: false, ended: false, over: null, box: f.folder ? blobs.box() : null, shun: new Set(), granted: new Set(), serving: new Map(), refused: new Set(), noMcp: false, skipped: false, noSkills: false, ...f };
    if (c.folder) c.changes = createChanges(c.cwd);
    cards.set(c.id, c);
    return c;
  }
  /**
   * Card sống từ một bản ghi trong file lưu (`readCard` đã kiểm hình dạng). File chưa đáng tin, nên từ đó chỉ lấy thứ để **nối tiếp**, không
   * lấy quyền: chế độ lỏng hơn "hỏi từng lần" luôn về `ask`, và trang nói rõ (`lowered`); người dùng chọn lại
   * trên card. Mọi lần chạy dùng `cfg` do trang gửi, qua `bad()` như câu mới. Lời giao việc (`seed`) dựng lại từ chữ người dùng thấy trên card.
   * File vẫn quyết định thư mục và loại card. Thư mục xét lại ngay trước mỗi lần chạy (`stuck`). Mã session đi thẳng vào lệnh của Claude Code (nó còn nhận cả đường dẫn file), nên phải là UUID.
   * `from` chỉ được trỏ tới card cha, vốn đứng trước: không thành vòng. @param {any} c
   */
  function wake(c) {
    const cfg = c.cfg, uuid = (/** @type {any} */ v) => goodId(v) ? v : null;
    if (cfg) {
      if (!['ask', 'plan'].includes(cfg.mode)) { cfg.mode = 'ask'; c.lowered = true; }
      if (!EFFORTS.includes(cfg.effort)) cfg.effort = 'medium';
    }
    if (c.changes) c.recount = 'old'; // mốc so file không được lưu
    const folder = typeof cfg?.folder === 'string', from = c.parent && c.from?.card === c.parent ? c.from : null;
    const e = add({ id: c.id, parent: c.parent ?? null, cwd: folder ? cfg.folder : nowhere(), folder, apart: (folder && c.apart) || null, bring: (folder && c.apart && c.bring) || null, title: c.title ?? '', seed: c.turns.length || !goodItem(c.title, c.summary, c.ref) ? '' : seedOf(c.title, c.summary, c.ref),
      from, base: !from && c.base && goodId(c.base.sid) && goodId(c.base.lastUuid) ? c.base : null, ...(cfg ? { model: cfg.model, effort: cfg.effort, mode: cfg.mode } : {}),
      turns: c.turns.map((/** @type {any} */ t) => ({ id: t.id, text: t.text, sid: uuid(t.sid), lastUuid: uuid(t.lastUuid), files: t.atts.length, atts: t.atts, saved: [], tasks: t.tasks ?? new Map(), ...(t.cut ? { cut: true } : {}), ...(t.lost || [t.sid, t.lastUuid].some((v) => v != null && !uuid(v)) ? { lost: true } : {}) })),
      ids: new Set(c.turns.map((/** @type {any} */ t) => t.id)), docs: new Set((c.artifacts ?? []).flatMap((/** @type {any} */ a) => a.path && !FILES.includes(a.kind) ? [a.path] : [])),
      made: new Map((c.artifacts ?? []).flatMap((/** @type {any} */ a) => a.path && FILES.includes(a.kind) ? [[a.path, `${a.at}:${a.size}`]] : [])) });
    if (e.apart && !unfit(e.cwd) && holder(e.cwd) === e) recount(e.cwd, true); // bị cắt ngang lúc đang làm, hay file ở đó vừa được sửa tay
    return e;
  }
  saved?.ready.then(() => saved.wake(wake)); // trước mọi việc khác chờ `ready`
  const recorded = (/** @type {string} */ id, /** @type {string} */ turn) => saved?.turn(id, turn);
  const ours = (/** @type {string} */ cwd) => ownFolder(cwd, own);
  /** Vì sao card này không chạy được: thư mục làm việc không còn là thư mục thật, chứa cả chỗ tạm của DeskPocket, hoặc nằm trong chỗ cất dữ liệu của nó. @param {Card} e */
  const stuck = (e) => { const no = e.folder ? unfit(e.cwd) : null; return no === 'folder-gone' && e.apart ? 'apart-gone' : no; };
  const unfit = (/** @type {string} */ cwd) => unfitFolder(cwd, runDir(), own);
  const children = (/** @type {string} */ id) => [...cards.values()].filter((c) => c.parent === id);
  /** Còn chạy thật, không phải đã xong, đã dừng hay bị hủy mà tiến trình chưa thoát. @param {Card} e */
  const live = (e) => !!e.running && !e.running.signal.aborted && !e.ended && !e.stopper?.signal.aborted;
  /**
   * Các lượt ngược từ cuối card `e`, qua cả những card mà nó rẽ ra. `open`: lượt đang chạy, chưa biết trả lời gì.
   * @param {Card} e
   */
  function* path(e) {
    /** @type {Card|undefined} */ let c = e;
    for (let i = e.turns.length - 1; c;) {
      for (; i >= 0; i--) yield { c, t: c.turns[i], tip: i === c.turns.length - 1, open: i === c.turns.length - 1 && live(c) };
      const { from, base } = /** @type {Card} */ (c);
      if (!from && base) yield { c, t: { id: '', text: '', files: 0, atts: [], saved: [], ...base }, tip: false, open: false };
      c = cards.get(from?.card ?? '');
      if (c) i = c.turns.findIndex((t) => t.id === from?.turn);
    }
  }
  /**
   * Trình duyệt thấy `done` ngay khi có result hoặc bấm Dừng, còn tiến trình Claude Code vài giây sau mới thoát hẳn: người dùng gõ tiếp
   * hay Thử lại trong khoảng đó thì chờ, không báo "đang chạy". Quá `settleMs` thì hủy hẳn tiến trình cũ; vẫn không thoát thì
   * `running` còn đó. @param {Card} e
   */
  const exited = async (e) => {
    if (e.running && !live(e) && e.over) {
      await within(e.over, settleMs);
      if (e.running) { e.running.abort(); await within(e.over, settleMs / 5); }
    }
  };
  /** Chờ `e` thoát, và chờ cả lượt vừa bị dừng mà nó rẽ ra: chưa có result thì chưa biết lượt đó đã trả lời dở hay chưa. @param {Card} e */
  const settled = async (e) => {
    await exited(e);
    for (const { c, t, tip, open } of path(e)) {
      if (tip && c !== e && !c.ended) await exited(c);
      if (t.lastUuid && !open) break;
    }
  };
  /** Câu trả lời mà nhánh `e` nối tiếp, ghi lại lúc cất nó: card nó rẽ ra có thể không còn khi mở lại. @param {Card} e */
  function baseOf(e) {
    if (e.base) return e.base;
    for (const { c, t, open } of path(e)) if (c !== e && !open && t.sid && t.lastUuid) return { sid: t.sid, lastUuid: t.lastUuid, tasks: t.tasks };
    return null;
  }
  /** Tin từ trình duyệt chưa đáng tin: đúng kiểu, đúng danh sách, không thì báo lỗi. @param {any} cfg @param {any} [text] */
  const bad = (cfg, text = '') => typeof text !== 'string' ? 'Câu hỏi phải là chữ.'
    : !cfg || typeof cfg !== 'object' ? 'Thiếu cấu hình.'
    : typeof cfg.mode !== 'string' || !Object.hasOwn(MODES, cfg.mode) ? 'Chế độ quyền không hợp lệ.'
    : !models().some((m) => m.id === cfg.model) ? 'Model không hợp lệ.'
    : !EFFORTS.includes(cfg.effort) ? 'Mức suy nghĩ không hợp lệ.'
    : cfg.folder !== null && typeof cfg.folder !== 'string' ? 'Thư mục không hợp lệ.' : null;

  /** Luật quyền của công cụ MCP trong card `e`: hook và `permit` cùng hỏi hàm này. @param {Card} e @returns {typeof mcpRule} */
  const ruleOf = (e) => (tool) => { const r = mcpRule(tool); return r && { ...r, act: may(e, tool) ? 'allow' : 'ask' }; };
  /**
   * Khỏi hỏi: chỉ việc nguy hiểm mới hỏi (bảng trong docs/plans/2026-12-28-bot-hoi-quyen.md), trừ khi người dùng đã cho phép trong card hoặc bật công tắc trong Cài đặt.
   * "Bỏ qua quyền" không hỏi gì. Xét lại ở từng lần gọi nên đổi là có tác dụng ngay. Plan mode chỉ để đọc: với lệnh thì công tắc và điều đã cho phép không tính.
   * Sửa file do Claude Code quyết theo chế độ. @param {Card} e @param {string} tool @param {any} [input]
   */
  const may = (e, tool, input) => {
    if (TALK.includes(tool)) return false;
    const k = kindOf(tool), m = mcpRule(tool);
    if (e.mode === 'bypass' || e.granted.has(tool) || (m?.forCard && e.granted.has(allOf(m.server)))) return true;
    if (READS.includes(tool)) return e.granted.has(SECRET) || !secretRead(tool, input, e.cwd);
    if (e.mode === 'plan') return false;
    if (k && auto()[k]) return true;
    return m ? m.act === 'allow' : k === 'cmd' ? e.granted.has(ALL_CMD) || !risky(input?.command) : WEB.includes(tool);
  };
  /** Khóa trong `granted` cho mọi công cụ của một máy chủ; không trùng tên công cụ nào, vì tên công cụ còn `__` ở sau. */
  const allOf = (/** @type {string} */ server) => 'mcp__' + server;

  /**
   * Máy chủ MCP cho lượt sắp chạy. Máy chủ do repo khai là lệnh của người lạ, chạy ngoài sandbox, mà SDK mở không hỏi: phải hỏi **trước** khi có tiến trình nào. "Bỏ qua quyền" thì mở luôn và không ghi nhớ, trừ máy chủ mà card này đã từ chối.
   * @param {Card} e @param {ReturnType<typeof mcp>} list @param {AbortSignal[]} signals @param {(patch: object) => void} update
   */
  async function serversOf(e, list, signals, update) {
    /** @type {Record<string, any>} */ const out = {};
    const cwd = e.folder ? e.cwd : null;
    for (const { name, conf, from, dir } of list) {
      const id = serverId(cwd, name, conf);
      if (from === 'repo' && !(await trust.has(id))) {
        if (e.refused.has(id)) continue;
        if (e.mode !== 'bypass') {
          update({ status: 'wait' });
          const ok = await decisions.open(e.id, 'perm', serverAsk(name, conf), signals[0]);
          if (signals.some((s) => s.aborted)) throw aborted();
          update({ status: 'working', busy: THINK });
          if (ok !== true) { e.refused.add(id); continue; }
          await trust.add(id);
        }
      }
      out[name] = { id, conf: standIn(conf, dir) };
    }
    // cùng tên mà đã là máy chủ khác: điều cho phép trong card là cho máy chủ cũ
    for (const [name, { id }] of Object.entries(out)) {
      if (e.serving.get(name) !== id) for (const g of e.granted) if (g === allOf(name) || g.startsWith(allOf(name) + '__')) e.granted.delete(g);
      e.serving.set(name, id);
    }
    return Object.fromEntries(Object.entries(out).map(([name, x]) => [name, x.conf]));
  }

  const goodId = (/** @type {any} */ v) => typeof v === 'string' && UUID.test(v);

  /**
   * Mọi thứ Claude phải hỏi người dùng: xin quyền, duyệt kế hoạch, câu hỏi lựa chọn. Giá trị trình duyệt gửi về chưa đáng tin: không
   * đúng hình dạng thì coi như từ chối. @param {Card} e @param {AbortController} ac @param {(m: any) => void} send @param {(b: string) => void} busy
   */
  const permit = (e, ac, send, busy) => async (/** @type {string} */ tool, /** @type {any} */ input, /** @type {any} */ opts) => {
    const gone = () => cards.get(e.id) !== e || ac.signal.aborted || e.stopper?.signal.aborted; // card đã đóng hoặc đã dừng: không mở thẻ nào
    e.changes?.cancel(opts?.toolUseID); // lệnh chưa chạy: file đổi lúc chờ duyệt là việc của người dùng
    const qs = tool === 'AskUserQuestion' ? questions(input) : null;
    if (gone() || (tool === 'AskUserQuestion' && !qs)) return DENY;
    if (DESK_TOOLS.includes(tool)) return { behavior: 'allow', updatedInput: input }; // chỉ đưa chữ lên bàn
    const m = ruleOf(e)(tool);
    if (may(e, tool, input)) { // lệnh ngoài sandbox vẫn tới đây dù hook đã cho phép (đã đo 27/12)
      if (LOCK_TOOLS.includes(tool)) await before(e, tool, opts?.toolUseID); // mốc của hook vừa bị bỏ ở trên
      return { behavior: 'allow', updatedInput: input };
    }
    if (tool === 'ExitPlanMode' && !(typeof input?.plan === 'string' && input.plan.trim())) return { behavior: 'deny', message: 'Kế hoạch đang trống. Hãy viết kế hoạch vào file kế hoạch rồi trình lại.' };
    send({ t: 'update', card: e.id, patch: { status: 'wait' } });
    const ask = (/** @type {string} */ kind, /** @type {object} */ data) => decisions.open(e.id, kind, data, opts?.signal);
    // còn quyết định khác đang mở (tool chạy song song) thì card vẫn chờ người dùng
    const back = () => { if (e.running === ac && !ac.signal.aborted && !decisions.has(e.id)) send({ t: 'update', card: e.id, patch: { status: 'working' } }); };
    if (qs) {
      /** @type {Record<string, string>} */ const answers = {};
      for (const [i, q] of qs.entries()) {
        const v = gone() ? null : await ask('choice', { ...q, at: qs.length > 1 ? `${i + 1}/${qs.length}` : undefined });
        const s = Array.isArray(v) && v.every((x) => typeof x === 'string') ? v.join(', ') : v;
        if (typeof s !== 'string' || !s.trim() || gone()) { back(); return { behavior: 'deny', message: 'Người dùng không trả lời câu hỏi.' }; }
        answers[q.question] = s;
      }
      back();
      return { behavior: 'allow', updatedInput: { ...input, answers } };
    }
    if (tool === 'ExitPlanMode') {
      const v = await ask('plan', { plan: input.plan });
      back();
      if (v?.ok !== true || gone()) return typeof v?.note === 'string' && v.note.trim()
        ? { behavior: 'deny', message: `Người dùng chưa duyệt kế hoạch và góp ý:\n${v.note}\nHãy sửa kế hoạch theo góp ý rồi trình lại.` } : DENY;
      const mode = v.mode === 'edits' ? 'edits' : 'ask'; // không bao giờ thành bypass
      saved?.pick(e.id, { mode });
      e.mode = allowed(e, mode);
      return { behavior: 'allow', updatedInput: input, updatedPermissions: [{ type: 'setMode', mode: MODES[/** @type {keyof MODES} */ (e.mode)], destination: 'session' }] };
    }
    // "Đã cho phép một lần thì đừng hỏi nữa" (27/12): mọi thẻ đều có nút cho cả card, trừ sửa file (EDITS) và công cụ MCP phải hỏi từng lần.
    // Lệnh: mọi lệnh của card. Đọc file có tên riêng tư: mọi lần đọc như vậy. Công cụ khác (tìm web ở Plan mode…): đúng công cụ đó
    const one = !m && !kindOf(tool) && !EDITS.includes(tool);
    const wide = one || (kindOf(tool) === 'cmd' && e.mode !== 'plan');
    const all = (/** @type {any} */ v) => (m?.forCard && (v === 'card' || v === 'server')) || (wide && v === 'card'); // trang nói "cả card" ở thẻ không có lựa chọn đó thì là từ chối
    const ok = await decisions.open(e.id, 'perm', { ...askData(tool, input, e.cwd), ...(wide ? { forCard: true } : {}) }, opts?.signal, {
      got: (v) => { if (all(v)) e.granted.add(m ? v === 'card' ? tool : allOf(m.server) : !one ? ALL_CMD : READS.includes(tool) ? SECRET : tool); },
      free: () => may(e, tool, input), // vừa bật công tắc, hoặc Claude gọi nhiều công cụ cùng lúc: thẻ trước vừa cho phép cả công cụ này
    });
    back();
    if (ok !== true && !all(ok)) return DENY;
    if (LOCK_TOOLS.includes(tool)) {
      if (e.mode === 'plan') await lockFolder(e, ac, opts?.signal, busy); // trong plan mode thì hook chưa lấy khóa
      await before(e, tool, opts?.toolUseID); // mốc mới: mốc lấy ở hook đã cũ
    }
    return { behavior: 'allow', updatedInput: input };
  };

  /** Ngay trước khi một tool sửa file hay chạy lệnh. @param {Card} e @param {string} tool @param {string} id của lần gọi tool */
  const before = async (e, tool, id) => { await (['Bash', 'PowerShell'].includes(tool) ? e.changes?.start(id) : e.changes?.look()); };

  /** Gửi Thành quả nếu khác lần trước, kể cả khi lượt đã bị dừng: người dùng cần thấy phần đã làm dở. @param {Card} e */
  async function showChanges(e) {
    const gone = () => cards.get(e.id) !== e && !going.has(e.id); // vừa cất vào kho: phần nó đã làm vẫn được ghi
    if (!e.changes || gone()) return;
    const list = await e.changes.list();
    for (const c of list) if (c.kind && secret(c.path)) c.kind = 'other'; // tên riêng tư: `/made` không trả, nên đừng mời xem
    const key = JSON.stringify(list);
    if (key === e.sent || gone()) return;
    e.sent = key;
    emit({ t: 'update', card: e.id, patch: { changes: list } });
    showMade(e, list);
  }

  /**
   * File xem được mà card **tạo mới** thành một sản phẩm trên bàn; file đã đưa ra mà đổi tiếp thì báo lại cùng `id`. SVG là chữ nên dòng của nó có diff, không có `kind`.
   * Đi theo Thành quả vì file tạo bằng lệnh chỉ lộ ra ở đó. @param {Card} e @param {import('./changes.js').Change[]} list
   */
  function showMade(e, list) {
    for (const { path: p, status, kind } of list) {
      if (status === 'deleted' || secret(p) || !(e.made.has(p) || (status === 'added' && e.made.size < MAX_MADE)) || !(kind || /\.svg$/i.test(p))) continue;
      const f = e.changes?.info(p), key = `${f?.at}:${f?.size}`;
      if (!f || !FILES.includes(f.kind) || e.made.get(p) === key) continue;
      e.made.set(p, key);
      emit({ t: 'attach', card: e.id, id: p, kind: f.kind, title: p.split('/').at(-1), content: '', path: p, size: f.size, at: f.at });
    }
  }

  /**
   * Chỗ trên đĩa của `file`, một file mà card này đã đổi hay đưa ra; `code` khi không được. Trang gửi gì cũng chưa đáng tin: phải khớp đúng một dòng trong bản lưu của
   * card, mà bản lưu cũng chưa đáng tin, nên còn phải nằm trong thư mục và không qua symlink. @param {string} card @param {any} file @returns {{abs?: string, code?: string}}
   */
  function madeAt(card, file) {
    const e = cards.get(card), p = typeof file === 'string' ? keyOf(file) : '';
    if (!e?.folder || !p || !saved?.made(card, p)) return { code: 'made-none' };
    if (stuck(e)) return { code: 'made-gone' };
    const abs = placeOf(e.cwd, p);
    return abs ? { abs } : { code: 'made-none' };
  }

  /** Nhả khóa thư mục. Từ đây file đổi là việc của card khác, nên ghi lại thay đổi trước đã. @param {Card} e */
  async function unlock(e) {
    try { await showChanges(e); } catch {} // khóa phải được nhả dù có gì
    e.changes?.end();
    e.release?.();
    e.release = null;
    e.locking = null;
  }

  /** File .md, .html card này tạo trong thư mục là một tài liệu; Claude sửa tiếp file đó là phiên bản mới. @param {Card} e @param {any} m @param {(m: any) => void} send */
  function noteFile(e, m, send) {
    const f = e.changes?.note(m.tool_use_result), ext = f && /\.(md|html?)$/i.exec(f.path);
    if (!f || !ext || !(f.created || e.docs.has(f.path)) || f.content === null || !f.content.trim() || f.content.length > MAX_DOC) return;
    e.docs.add(f.path);
    send({ t: 'attach', card: e.id, id: f.path, kind: ext[1].toLowerCase() === 'md' ? 'md' : 'html', title: f.path.split('/').at(-1), content: f.content, path: f.path });
  }

  /** Khóa thư mục giữ tới hết lượt; nhiều hook cùng lượt dùng chung một lần lấy. */
  function lockFolder(/** @type {Card} */ e, /** @type {AbortController} */ ac, /** @type {AbortSignal} */ hookSignal, /** @type {(b: string) => void} */ busy) {
    e.locking ??= (async () => {
      // Dừng (stopper), đóng/mất kết nối (ac) hay SDK hủy hook đều cắt việc chờ khóa, không dựa vào interrupt() của SDK.
      const signal = AbortSignal.any([ac.signal, /** @type {AbortController} */ (e.stopper).signal, hookSignal].filter(Boolean));
      if (signal.aborted) throw aborted();
      /** @type {(() => void)|null} */ let release = null;
      const got = lock.acquire(e.cwd, signal).then((r) => { release = r; });
      got.catch(() => {}); // bị hủy trước khi kịp await bên dưới thì không thành unhandled rejection
      await new Promise((r) => setImmediate(r));
      if (!release && !signal.aborted) { busy(WAIT_FOLDER); await got; busy(THINK); }
      if (e.running !== ac || signal.aborted) { release?.(); throw aborted(); } // lượt đã xong hoặc bị dừng trong lúc chờ
      e.release = release;
    })().catch((err) => { e.locking = null; throw err; });
    return e.locking;
  }

  /**
   * Luật duy nhất chọn session và lời nhắn cho một lần chạy mới: docs/ARCHITECTURE.md mục 5. Đi ngược tới lượt gần nhất mà Claude
   * đã thật sự trả lời. Là lượt cuối của chính card này thì resume, còn lại fork ngay sau câu trả lời ấy; không có thì session mới.
   * `tasks`: danh sách việc ở cuối lượt được nối tiếp, vì resume và fork đều nhớ tới hết lượt ấy.
   * Câu của các lượt chưa được trả lời trên đường đi được kèm làm bối cảnh. `t.text` là câu gốc nên bối cảnh không lồng nhau.
   * Gọi khi `e` không chạy. @param {Card} e @param {string} text @param {boolean} again Thử lại: session đang có lượt lỗi ở cuối nên luôn fork
   */
  function route(e, text, again) {
    /** @type {Said[]} */ const said = [];
    /** @type {{resume?: string, forkSession?: boolean, resumeSessionAt?: string}} */ let session = {};
    let gone = false; // có câu nằm trong session không nối lại được
    const context = () => COMPACT.test(text) ? compactWith(said, text, gone) : gone ? lostContext(said, text) : withContext(said, text);
    for (const { c, t, tip, open } of path(e)) {
      if (open) continue; // lượt nguồn còn đang chạy: chưa trả lời, cũng chưa bị hủy
      const shunned = !!t.sid && e.shun.has(t.sid);
      if (t.sid && t.lastUuid && !shunned) {
        const own = c === e && tip && !again && !t.cut;
        session = own ? { resume: t.sid } : { resume: t.sid, forkSession: true, resumeSessionAt: t.lastUuid };
        return { session, tasks: t.tasks, text: context() };
      }
      // file trên đĩa của chính card này thì Claude còn mở được; của card mà nó rẽ ra thì không
      const saved = c === e ? t.saved.flatMap((b) => b.file ? { name: b.name, file: b.file } : []) : [];
      const kept = recorded(c.id, t.id);
      gone ||= !!t.lost || shunned;
      if (!t.id || COMPACT.test(t.text)) continue; // `base`: không có câu nào để kèm · nén không thành: không phải việc được nhờ
      said.unshift({ text: t.text, files: t.files - saved.length, saved, state: kept?.state, body: kept?.body });
    }
    return { session, tasks: undefined, text: context() };
  }

  /** Câu `/compact` ở card chưa có cuộc trò chuyện nào để nén (`seed`: việc chưa bắt đầu). Gọi khi `e` không chạy. @param {Card} e @param {string} text @param {boolean} [again] */
  const nothing = (e, text, again = false) => COMPACT.test(text) && (!!e.seed || !route(e, text, again).session.resume);

  /**
   * Đưa câu chờ kế tiếp cho Claude Code, mỗi lần một câu: đưa hai câu thì nó gộp thành một lượt và có thể bỏ sót câu trước (đã đo
   * với Claude thật). Chờ tới khi câu trước đã bắt đầu được trả lời (`answering`): từ đó, lần gọi model kế tiếp chính là lần đọc câu
   * này, nên model, mức suy nghĩ và plan mode đổi ở đây là đúng lúc. Đổi khi đã đọc thì muộn mất một câu trả lời. @param {Card} e
   */
  function feedNext(e) {
    if (!e.answering || e.flying) return;
    for (const [id, { text, cfg, atts }] of e.pending) {
      const no = () => { if (live(e)) emit({ t: 'log', card: e.id, line: '✕ Chưa đổi được model hoặc mức suy nghĩ' }); };
      if (cfg.model !== e.model) e.q.setModel(e.model = cfg.model).catch(no);
      if (cfg.effort !== e.effort) e.q.applyFlagSettings({ effortLevel: e.effort = cfg.effort }).catch(no);
      if (cfg.mode === 'plan') setMode(e, 'plan');
      e.flying = id;
      e.input?.push(id, text, atts);
      return;
    }
  }

  /**
   * Chế độ được dùng lúc này khi câu đang đọc muốn `mode`: câu còn chờ mà chặt hơn thì theo nó ngay, vì đó là ý mới nhất của người
   * dùng. Câu chờ ở plan mới chỉ kéo xuống mức hỏi; sang hẳn plan khi Claude đọc tới. @param {Card} e @param {string} mode
   */
  const allowed = (e, mode) => [...e.pending.values()].reduce((m, x) => stricter(m, x.cfg.mode === 'plan' ? 'ask' : x.cfg.mode), mode);

  /**
   * Đổi chế độ quyền của lần chạy đang mở; chưa mở `query` thì optionsFor đọc `e.mode`. Lần lượt từng cái, và chỉ tin chế độ mà Claude
   * Code trả về. Siết mà không được thì dừng hẳn lượt, không để nó chạy tiếp bằng quyền cũ. @param {Card} e @param {string} mode
   */
  function setMode(e, mode) {
    if (mode === e.mode) return;
    const { q, running: ac } = e, tighter = stricter(mode, e.mode) === mode;
    e.mode = mode;
    if (!q || !ac) return;
    e.changing = e.changing.then(async () => {
      const r = await within(q.setPermissionMode(MODES[/** @type {keyof MODES} */ (mode)]), modeMs);
      if (r?.mode !== MODES[/** @type {keyof MODES} */ (mode)]) throw new Error('chế độ không đổi');
    }).catch(() => {
      if (e.running !== ac || !live(e)) return;
      if (!tighter) return emit({ t: 'log', card: e.id, line: '✕ Chưa nới được quyền, Claude vẫn làm theo chế độ cũ' });
      giveBack(e);
      e.stopper?.abort();
      ac.abort();
      decisions.cancelCard(e.id, false);
      emit({ t: 'update', card: e.id, patch: { status: 'error', busy: null, error: NO_MODE } });
    });
  }

  /** Câu gõ thêm khi `e` đang chạy. @param {Card} e @param {Item} x */
  function queue(e, x) {
    e.pending.set(x.id, x);
    saved?.touch(e.id);
    setMode(e, allowed(e, e.mode));
    feedNext(e);
  }

  /** Chạy `f`; ném lỗi thì các file vừa giữ về lại kho, không kẹt ở câu sẽ không chạy. @param {Item['atts']} atts @param {() => void} f */
  const orBack = (atts, f) => { try { f(); } catch (err) { blobs.back(atts); throw err; } };

  /** Bỏ các câu Claude chưa đọc. File của chúng về lại kho, có hạn, để câu gửi lại được. @param {Card} e */
  function putBack(e) {
    for (const x of [...e.pending.values(), ...e.waiting]) blobs.back(x.atts);
    e.pending.clear();
    e.waiting = [];
  }

  /** Trả các câu Claude chưa đọc về ô nhập. @param {Card} e */
  function giveBack(e) {
    const last = e.turns.at(-1);
    if (e.flying && last) last.cut = true;
    if (!e.pending.size && !e.waiting.length) return;
    putBack(e);
    emit({ t: 'unsent', card: e.id });
  }

  /**
   * Mở một tiến trình Claude Code cho card `e`, bắt đầu bằng câu đầu trong `items`; các câu sau, và câu gõ thêm lúc đang chạy, thành
   * lượt kế khi Claude đọc tới. Không chờ: kết quả đi qua `emit`. @param {Card} e @param {Item[]} items @param {boolean} [again]
   */
  function run(e, [first, ...rest], again = false) {
    const ac = new AbortController(), stopper = new AbortController(), input = openPrompt(), { cfg } = first;
    if (e.seed) { first = { ...first, text: [e.seed, first.text].filter(Boolean).join('\n\n') }; e.seed = ''; }
    const { session, tasks, text: words } = route(e, first.text, again), note = e.apart && !session.resume ? apartNote(e.apart) : ''; // session nối tiếp thì đã có lời dặn
    const text = !note ? words : (words.startsWith('/') ? [words, note] : [note, words]).join('\n\n'); // lệnh `/…` chỉ được nhận ra ở đầu tin
    Object.assign(e, { running: ac, stopper, input, pending: new Map(rest.map((x) => [x.id, x])), flying: null, locking: null, taken: false, answering: false, ended: false,
      model: cfg.model, effort: cfg.effort, changing: Promise.resolve() });
    e.mode = allowed(e, cfg.mode);
    let hide = (/** @type {string} */ s) => s; // che bí mật của cấu hình MCP trong câu báo lỗi
    const send = (/** @type {any} */ m) => {
      // card đã đóng thì im lặng; đã bấm Dừng cũng vậy, vì stop() đã báo xong
      if (cards.get(e.id) === e && !stopper.signal.aborted) emit(m);
    };
    const update = (/** @type {object} */ patch) => send({ t: 'update', card: e.id, patch });
    const busy = (/** @type {string} */ b) => update({ busy: b });
    const tr = createTranslator({ card: e.id, emit: send, cwd: e.folder ? e.cwd : null, tasks, hide: (s) => hide(s), shoot: shots.put });
    /** @type {Turn} */ let t;
    const begin = (/** @type {Item} */ x) => {
      e.turns.push(t = { id: x.id, text: x.text, sid: null, lastUuid: null, files: x.atts.length, atts: x.atts.map(({ name, kind }) => ({ name, kind })), saved: x.atts.filter((b) => b.box), tasks: tr.tasks() });
      send({ t: 'turn', card: e.id, id: x.id, text: x.text });
      if (!e.title && !COMPACT.test(x.text)) update({ title: e.title = short(x.text) }); // nhánh mở bằng `/compact`: câu thật đầu tiên đặt tên
      if (tr.todos().some((d) => !d.done)) update({ todos: tr.todos() }); // còn việc dở thì lượt mới mang theo; xong hết thì chờ Claude đụng tới
    };
    begin(first);
    /** @type {any} */ const opening = session.resume ? session : { title: nameFor(e.title) }; // nối lại hay rẽ nhánh thì Claude Code giữ tên cũ
    input.push(first.uuid ?? first.id, text, first.atts);
    let waited = false;
    const turn = limiter.run(async () => {
      if (waited) busy(THINK);
      const found = mcp(e.folder ? e.cwd : null);
      hide = hider(found.map((x) => x.conf));
      const servers = await serversOf(e, found, [ac.signal, stopper.signal], update);
      const plugs = await Promise.race([plugins.ready(), new Promise((_, no) => ac.signal.addEventListener('abort', () => no(aborted()), { once: true }))]);
      if (ac.signal.aborted) throw aborted();
      // sát lúc chạy: đã chờ lượt, chờ người dùng lâu thì thư mục có thể vừa đổi
      const no = stuck(e), fixed = e.folder ? null : empty();
      if (no) throw new Error(no);
      if (!e.folder) e.cwd = fixed ?? emptyDir();
      const deny = e.folder ? denyOf(e.cwd, user, e.apart?.from) : { managed: [], settings: [], code: null };
      if (deny.code?.startsWith('deny-big')) throw new Error(deny.code); // bỏ bớt luật cấm rồi chạy là làm trái ý dự án
      const skip = (/** @type {string[]} */ codes) => { if (codes.length || e.skipped) update({ skipped: codes.length ? codes : null }); e.skipped = codes.length > 0; };
      skip(deny.code ? [deny.code] : []);
      const cut = plugs.length ? plugins.cut() : [];
      if (cut.length || e.noSkills) update({ noSkills: cut.length ? cut : null });
      e.noSkills = cut.length > 0;
      const open = (/** @type {string[]} */ dirs) => (e.q = query({ prompt: input.gen(), options: optionsFor({
        cwd: e.cwd, folder: e.folder, fixed: !!fixed, session: opening, abortController: ac, canUseTool: permit(e, ac, send, busy),
        lock: (signal) => lockFolder(e, ac, signal, busy),
        planning: () => e.mode === 'plan', free: (tool, input) => may(e, tool, input), before: (tool, id) => before(e, tool, id),
        document: (d) => send({ t: 'attach', card: e.id, ...d, path: null }),
        list: (l) => send({ t: 'list', card: e.id, ...l }),
        servers, rule: ruleOf(e),
        attached: () => e.box?.dir,
        attRoot: blobs.root, user, plugins: dirs, deny,
        settled: async () => {
          for (let p; p !== e.changing;) await (p = e.changing);
          if (ac.signal.aborted) throw aborted();
        },
      }, { ...cfg, mode: e.mode }) }));
      /**
       * Mọi tin của lượt. Máy có chính sách của công ty (`disableSideloadFlags`) thì Claude Code thoát ngay khi được đưa plugin, chưa phát tin nào: chạy lại một lần không có
       * plugin. Lần đó chạy được thì đúng là do plugin, và các lượt sau thôi đưa vào; cũng hỏng thì là lỗi khác, đi tiếp như thường.
       */
      const messages = async function* () {
        let some = false;
        if (plugs.length) try {
          for await (const m of open(plugs)) { if (!some) { some = true; input.read(); } yield m; }
          return;
        } catch (err) { if (some || ac.signal.aborted || stopper.signal.aborted || !EXITED.test(String(/** @type {any} */ (err)?.message))) throw err; }
        for await (const m of open([])) {
          if (!some) { some = true; input.read(); if (plugs.length) { plugins.refuse(); skip([...(deny.code ? [deny.code] : []), 'plugins-off']); } }
          yield m;
        }
      };
      let begun = false; // Claude Code đã mở được session
      let read = false; // Claude Code đã đọc câu đầu
      let rested = false; // lượt `t` đã có result, còn câu chờ
      let late = false; // đã dừng mà Claude Code vẫn đọc câu chờ: từ đây không còn là câu trả lời của lượt `t`
      try {
        for await (const m of messages()) {
          if (m.type === 'rate_limit_event') rated(m.rate_limit_info);
          if (m.type === 'user' && m.isReplay) read = true;
          // Phiên nối tiếp còn việc nền chưa xong: Claude Code báo việc đó dừng rồi phát một `result` rỗng trước khi đọc câu đầu. Coi nó là kết quả của
          // câu thì card báo xong khi Claude còn chưa làm, và Dừng hay đóng trang không dừng được gì (đo 29/12)
          if (m.type === 'result' && !read && m.origin?.kind === 'task-notification') continue;
          const squeezing = m.type === 'system' && m.subtype === 'status' && m.status === 'compacting';
          if (m.type === 'assistant' || squeezing || (m.type === 'system' && m.subtype === 'init')) begun = true; // lượt `/compact`: `init` tới sau khi nén xong
          if (m.type === 'system' && m.subtype === 'init') {
            e.taken = true;
            blobs.free(first.atts);
            // Claude Code chờ máy chủ nối xong (hay hỏng) rồi mới phát tin này
            const off = (m.mcp_servers ?? []).filter((/** @type {any} */ x) => x.name !== 'desk' && x.status !== 'connected').map((/** @type {any} */ x) => String(x.name));
            if (off.length || e.noMcp) update({ noMcp: off.length ? off : null });
            e.noMcp = off.length > 0;
          }
          if (['stream_event', 'assistant', 'result'].includes(m.type) && !e.answering) { e.answering = true; feedNext(e); }
          // Claude đọc câu chờ. Câu `/compact` thì tin phát lại tới sau khi nén xong, nên tính từ lúc bắt đầu nén: dòng "đang nén", và nút Dừng, là của nó
          const flying = e.flying && e.pending.get(e.flying);
          if (e.flying && (m.type === 'user' && m.isReplay && m.uuid === e.flying || squeezing && rested && flying && COMPACT.test(flying.text))) {
            if (flying?.cfg.mode === 'plan') await unlock(e); // người dùng có thể bấm Dừng trong lúc chờ: xem `pending` sau đó
            const x = e.pending.get(e.flying);
            e.flying = null;
            if (!x) late = true;
            else {
              e.pending.delete(x.id);
              blobs.free(x.atts);
              setMode(e, allowed(e, x.cfg.mode)); // nới quyền thì tới lúc này mới nới
              e.answering = rested = false;
              tr.next();
              begin(x);
            }
          }
          // lệnh đã xong, kể cả lỗi. Lệnh chạy nền thì tool trả về ngay, còn lệnh xong lúc có task_notification
          if (m.type === 'user' && Array.isArray(m.message?.content) && !m.tool_use_result?.backgroundTaskId) for (const b of m.message.content) if (b.type === 'tool_result') e.changes?.ended(b.tool_use_id);
          if (m.type === 'system' && m.subtype === 'task_notification') e.changes?.ended(m.tool_use_id);
          if (late && m.type !== 'result') continue;
          if (m.type === 'user' && m.tool_use_result) noteFile(e, m, send);
          if (m.type === 'result') await showChanges(e); // có Thành quả rồi mới báo xong
          const sure = m.subtype === 'error_during_execution' && m.errors?.some((/** @type {any} */ x) => String(x).includes(LOST));
          const lost = m.type === 'result' && session.resume && !stopper.signal.aborted && (sure || m.is_error && !begun);
          if (lost) forget(session.resume, sure ? null : e);
          tr.feed(lost ? { ...m, errors: ['session-gone'], result: undefined } : m, e.pending.size > 0);
          if (!late && !lost) Object.assign(t, { sid: tr.sessionId(), lastUuid: tr.lastUuid() });
          if (m.type !== 'result') continue;
          if (tr.failed() && !stopper.signal.aborted) giveBack(e);
          rested = true;
          if (e.pending.size) continue; // còn câu chờ: Claude Code chạy tiếp trong tiến trình này
          e.ended = true;
          if (t.cut) ac.abort(); // Claude Code sắp tự chạy câu người dùng đã lấy lại
          else {
            try { // không trả lời trong 5 giây thì bỏ, để prompt vẫn đóng và lượt nhả chỗ
              if (!stopper.signal.aborted) await Promise.allSettled([
                within(e.q.getContextUsage({ detail: 'summary' }), 5000).then((u) => { if (u) send({ t: 'usage', card: e.id, context: u.percentage }); }),
                within(measure(e.q), 5000),
              ]);
            } catch {}
          }
          input.close(); // hai câu hỏi trên cần prompt còn mở
        }
        if (!e.ended) throw new Error('Claude Code dừng mà không có kết quả.');
      } catch (err) {
        // nối session mà tiến trình thoát ngay, chưa mở được gì: coi như session không còn, không thì card kẹt ở lỗi này mãi. Không khởi động được
        // tiến trình (thiếu file chạy…) thì không phải: session vẫn còn đó
        if (!e.ended && session.resume && !begun && !stopper.signal.aborted && !ac.signal.aborted && EXITED.test(String(/** @type {any} */ (err)?.message))) { forget(session.resume, e); throw new Error('session-gone'); }
        if (!e.ended) throw err; // SDK ném lỗi ngay sau mỗi result lỗi: result đã báo rồi
      } finally {
        input.close();
      }
    }, ac.signal);
    if (limiter.waiting) { waited = true; busy(WAIT_TURN); } // FIFO: có người chờ thì mình cũng đang chờ
    const over = e.over = turn.catch((err) => {
      if (ac.signal.aborted || stopper.signal.aborted) return;
      giveBack(e);
      update({ status: 'error', busy: null, error: hide(String(err?.message ?? err)).slice(0, 160) }); // che trước rồi mới cắt: cắt trước thì lọt nửa đầu của bí mật
    }).finally(async () => {
      blobs.free(first.atts); // lượt hỏng trước khi Claude Code nhận câu
      await unlock(e);
      if (e.running === ac) { e.running = null; e.q = null; e.input = null; }
      overs.delete(over);
      if (e.apart && cards.get(e.id) === e) recount(e.cwd);
      saved?.touch(e.id); // lượt bị dừng: mã session và tin cuối có thể tới sau tin "đã dừng"
    });
    overs.add(over);
  }

  /**
   * Không nối lại session `sid` nữa: câu sau mở session mới, kèm các câu cũ (`route`). Claude Code nói rõ là không còn thì bỏ ở mọi card. Lỗi khác
   * chỉ là đoán, nên chỉ bỏ ở card gặp lỗi (`only`); lượt của card khác mà nó nối tiếp thì để nguyên. `base` không bị xóa, `shun` che nó: xóa thì
   * không còn gì cho biết nhánh này từng nối tiếp một session. @param {string} sid @param {Card|null} only
   */
  function forget(sid, only) {
    for (const c of only ? [only] : cards.values()) {
      c.shun.add(sid);
      for (const t of c.turns) if (t.sid === sid) { t.sid = t.lastUuid = null; t.lost = true; saved?.touch(c.id); }
    }
  }

  /** Chạy các câu trong `e.waiting` khi tiến trình cũ đã thoát. Câu gõ thêm trong lúc chờ đi cùng. @param {Card} e */
  async function start(e) {
    const g = gen;
    try {
      emit({ t: 'update', card: e.id, patch: { status: 'working', busy: THINK } });
      await settled(e);
    } catch (err) { // câu không được nằm lại `waiting`: file của nó kẹt, và mọi câu sau chờ theo một lần chạy đã hỏng
      for (const x of e.waiting) e.ids.delete(x.id);
      putBack(e);
      if (cards.get(e.id) === e) emit({ t: 'update', card: e.id, patch: { status: 'done', busy: null } });
      throw err;
    }
    if (g !== gen) return fail(LEFT); // câu cũ đã về nháp; câu đang ở `waiting` là của trang mới, lần `start` của nó sẽ lấy
    const items = e.waiting;
    e.waiting = [];
    if (cards.get(e.id) !== e) return fail(GONE);
    if (!items.length) return OK; // bấm Dừng trong lúc chờ: đã trả lại câu
    if (live(e)) { for (const x of items) queue(e, x); return OK; } // Thử lại đã mở lần chạy mới
    const refuse = (/** @type {Item} */ x) => { e.ids.delete(x.id); blobs.back(x.atts); };
    let no = stuck(e); // chờ tiến trình cũ tới cả chục giây: thư mục có thể vừa đổi, session có thể vừa mất
    while (!no && !e.running && items.length && nothing(e, items[0].text)) refuse(/** @type {Item} */ (items.shift())); // chỉ câu `/compact`; câu gõ sau nó vẫn chạy (`prompt` báo riêng từng câu)
    if (!items.length) no = 'compact-none';
    if (e.running || no) {
      items.forEach(refuse);
      emit({ t: 'update', card: e.id, patch: { status: 'done', busy: null } });
      return no ? failCode(no) : fail(RUNNING);
    }
    orBack(items.flatMap((x) => x.atts), () => run(e, items));
    return OK;
  }

  /**
   * Dừng card theo nút Dừng: báo "Đã dừng" ngay, từ đó lượt này im lặng. CLI chưa nhận prompt thì `interrupt()` bị bỏ qua, nên hủy hẳn; nhận
   * rồi thì interrupt (để phần đã trả lời được ghi vào session), quá `stopMs` không có result thì cũng hủy. Khóa thư mục nhả khi tiến trình thoát.
   * @param {Card} e
   */
  function halt(e) {
    const ac = e.running, on = live(e);
    if (!on && !e.waiting.length) return; // đã xong hoặc đã dừng
    giveBack(e);
    if (on) e.stopper?.abort(); // cắt việc chờ khóa thư mục ngay
    decisions.cancelCard(e.id, false);
    emit({ t: 'update', card: e.id, patch: { status: 'done', busy: null } });
    if (!on || !ac) return; // chỉ có câu chờ tiến trình cũ thoát
    emit({ t: 'log', card: e.id, line: '✕ Đã dừng' });
    if (!e.taken) return ac.abort();
    e.q.interrupt().catch(() => ac.abort());
    const t = setTimeout(() => { if (!e.ended) ac.abort(); }, stopMs);
    e.over?.finally(() => clearTimeout(t));
  }

  /**
   * Bản riêng cho một việc mới. Trang đi mất trong lúc tạo thì gỡ ngay: không card nào biết tới nó. Tắt daemon thì lệnh git bị dừng (`stop` của daemon/apart.js) rồi `idle` chờ gỡ xong.
   * @param {string} from @param {string} title @param {number} g `gen` lúc nhận câu
   */
  function copyOf(from, title, g) {
    const job = apart.create(from, title).then(async (a) => {
      if ('code' in a || g === gen) return a;
      await a.undo();
      return { code: LEFT };
    });
    const over = job.then(() => {}, () => {}).finally(() => overs.delete(over));
    overs.add(over);
    return job;
  }

  /** Không đọc được phiên ở terminal. Chỉ ghi loại lỗi: lời báo của tiến trình con có thể mang nội dung phiên. @param {any} err */
  const badTerm = (err) => { console.error(`Không đọc được phiên Claude Code: ${err?.killed ? 'quá lâu' : err?.code ?? err?.name}`); return failCode('term-fail'); };
  /** Bản riêng nằm ở `cwd`, theo các card trên bàn. `dirty` là của lần tạo, card đầu đã nói. @param {string|null} cwd */
  const apartAt = (cwd) => { const a = [...cards.values()].find((e) => e.apart && e.cwd === cwd)?.apart; return a ? { ...a, dirty: 0 } : null; };
  /** Bản riêng ở `cwd` là của một việc và mọi card của việc đó. Phần chưa đưa về chỉ ghi ở một card: card đứng đầu trên bàn. @param {string} cwd */
  const holder = (cwd) => [...cards.values()].find((e) => e.apart && e.cwd === cwd);
  /** @param {string} cwd @param {import('../src/wire.js').Bring} bring */
  const mark = (cwd, bring) => { const e = holder(cwd); if (e && JSON.stringify(e.bring ?? {}) !== JSON.stringify(bring)) { e.bring = bring; emit({ t: 'update', card: e.id, patch: { bring } }); } };
  /** @type {Map<string, Promise<void>>} */ const counting = new Map(), counters = new Limiter(2); // mỗi lần đếm là chục lệnh git, mà mở app là đếm mọi bản riêng
  const few = (/** @type {string[]} */ l) => ({ files: l.slice(0, 5), more: Math.max(0, l.length - 5) });
  const names = (/** @type {{nested: string[], auto: string[]}} */ r) => ({ ...(r.nested.length && { nested: few(r.nested) }), ...(r.auto.length && { auto: few(r.auto) }) });
  /** Đếm lại phần chưa đưa về của bản riêng ở `cwd`, sau một lượt ở đó. Lần đếm sau thắng lần trước; đang đưa về thì thôi, việc đó xong thì tự đếm.
   * @param {string} cwd @param {boolean} [back] không phải vừa xong một lượt (card dựng lại từ bản lưu, hay một lần đưa về không thành): không có gì đổi, hay không đếm được, thì giữ điều đã ghi */
  function recount(cwd, back = false) {
    const job = counters.run(() => apart.left(cwd)).then((r) => {
      const left = r.n;
      const e = holder(cwd);
      if (counting.get(cwd) !== job || !e || e.carrying) return;
      const was = e.bring?.no?.code === 'apart-half' ? undefined : e.bring?.no, no = r.half ? { no: { code: 'apart-half', ...few([r.half]) } } : back && was ? { no: was } : {}; // chỗ giữ bản cũ của các file: theo đĩa, tới khi trả lại hết
      if (back && e.bring && !r.half && e.bring.no === was && (left < 0 || left === e.bring.left)) return;
      mark(cwd, left ? { left, ...names(r), ...no } : { left, ...(e.bring?.done && { done: e.bring.done, ...(e.bring.auto && { auto: e.bring.auto }) }), ...names(r), ...no });
    }).finally(() => { overs.delete(job); if (counting.get(cwd) === job) counting.delete(cwd); });
    counting.set(cwd, job); overs.add(job);
  }
  /**
   * Đưa phần mới của bản riêng về thư mục của người dùng: một lượt sửa file ở đó như mọi lượt khác, nên phải tới lượt. Chờ thì không giữ chỗ nào; có đủ cả cây repo đích và bản riêng
   * thì mới bắt đầu. Hỏi tiếp ở bản riêng trong lúc chờ thì đưa về luôn cả phần mới của lượt đó. @param {Card} e card giữ bản riêng
   */
  function carry(e) {
    const ac = e.carrying = new AbortController(), { cwd } = e, { from } = /** @type {NonNullable<Card['apart']>} */ (e.apart), { done: _d, no: _n, going: _g, ...had } = e.bring ?? { left: -1 }, at = apart.pair(cwd, from);
    let free = () => {};
    const job = (async () => {
      if (at) free = await lock.acquireTree([at.repo, from, cwd], ac.signal, () => mark(cwd, { ...had, going: 'wait' }));
      mark(cwd, { ...had, going: 'now' });
      return apart.bring(cwd, from, ac.signal);
    })().catch(() => ({ code: 'apart-off', files: [] })).then((r) => {
      e.carrying = null;
      if (!('code' in r)) return mark(cwd, { left: 0, done: r.n, ...names(r) });
      if (r.code === 'apart-none') return mark(cwd, { left: 0, ...names({ nested: r.files, auto: [] }) });
      mark(cwd, { ...had, ...(r.code !== 'apart-off' && { no: { code: r.code, ...few(r.files) } }) });
      if (holder(cwd)) recount(cwd, true); // `left` là của lúc bấm, có khi trước cả một lượt
    }).finally(() => { free(); overs.delete(job); });
    overs.add(job);
  }
  const codeOf = (/** @type {string} */ id) => { const e = cards.get(id); return e ? stuck(e) : null; };

  /** Dừng lượt, trả deny cho quyết định, nhả khóa, xóa khỏi bảng. @param {Card[]} list */
  function drop(list) {
    for (const e of list) {
      cards.delete(e.id);
      decisions.cancelCard(e.id, false);
      putBack(e);
      blobs.unbox(e.box);
      e.running?.abort();
      e.carrying?.abort();
    }
    for (const cwd of new Set(list.filter((e) => e.apart).map((e) => e.cwd))) if (holder(cwd) && !holder(cwd)?.bring) recount(cwd); // card giữ bản riêng vừa rời bàn: card khác ở đó giữ tiếp
    for (const e of list) e.release?.(); // hủy hết người chờ trước, để khóa không chuyển sang lượt sắp bị dừng
  }
  /** @param {string} id @returns {Card[]} */
  const branch = (id) => { const e = cards.get(id); return e ? [e, ...children(id).flatMap((c) => branch(c.id))] : []; };

  return {
    /** @param {{text: string, cfg: any, msg: string, atts?: any}} m `msg`: UUID do trình duyệt đặt, là id của lượt · `atts`: id các file đính kèm */
    async ask({ text, cfg, msg, atts = [] }) {
      const no = bad(cfg, text) ?? (goodId(msg) ? null : BAD_ID) , g = gen;
      if (no) return fail(no);
      if (![undefined, false].includes(cfg.apart) && (cfg.apart !== true || cfg.folder === null)) return failCode('apart-bad');
      if (COMPACT.test(text)) return failCode('compact-none');
      await saved?.ready; // bàn cũ được phát lại trước, card mới đứng sau và mang id mới
      const r = await resolveFolder(cfg.folder);
      if (g !== gen) return fail(LEFT);
      if (r.error) return fail(r.error);
      // Claude ghi được trong `cwd`, nên cấu hình khóa (configRoot) không được nằm trong đó
      if (r.cwd && inside(runDir(), r.cwd)) return fail('Thư mục này quá rộng, chứa cả chỗ tạm của DeskPocket. Hãy chọn thư mục hẹp hơn.');
      if (r.cwd && ours(r.cwd)) return failCode('folder-own');
      if (deskOwn(text, r.cwd ?? nowhere(), user)) return failCode('desk-command');
      // xong bản riêng rồi mới có card: không card nào trỏ vào một thư mục chưa có
      const own = cfg.apart && r.cwd ? await copyOf(r.cwd, short(text), g) : null;
      if (own && 'code' in own) return own.code === LEFT ? fail(LEFT) : failCode(own.code);
      const cwd = own?.cwd ?? r.cwd ?? nowhere(), box = r.cwd ? blobs.box() : null, { list, code } = blobs.hold(atts, box);
      if (!list) { blobs.unbox(box); await own?.undo(); return failCode(code); }
      // `/clear` ở card của một bản riêng: câu mới vẫn ở đúng chỗ đó, nên card mới cũng là card của bản riêng ấy
      const near = own ? null : apartAt(r.cwd);
      const at = own ? { from: own.from, branch: own.branch, dirty: own.dirty } : near, pick = near?.from ?? r.cwd;
      if (pick) { used.delete(pick); used.add(pick); } // dùng lại thì về cuối: mới nhất
      try { orBack(list, () => {
        const e = add({ cwd, folder: !!r.cwd, box, apart: at, ids: new Set([msg]), title: short(text) });
        emit({ t: 'root', id: e.id, msg, ...(at && { folder: cwd }), data: { type: 'work', title: short(text), status: 'working', busy: THINK, ...(at && { apart: at }) } });
        saved?.pick(e.id, cfg);
        run(e, [{ id: msg, text, cfg, atts: list }]);
      }); } catch (err) { blobs.unbox(box); throw err; } // file đã về kho, thư mục của card thì không ai dùng nữa
      return OK;
    },

    /** Câu mới trong card. Đang chạy thì vào hàng, Claude đọc ở chỗ nghỉ kế tiếp. @param {{card: string, text: string, cfg: any, msg: string, atts?: any}} m */
    async prompt({ card, text, cfg, msg, atts = [] }) {
      const e = cards.get(card);
      const no = bad(cfg, text) ?? (!e ? GONE : !goodId(msg) || e.ids.has(msg) ? BAD_ID : !text.trim() && (!e.seed || e.waiting.length) ? EMPTY : null); // câu trống: bắt đầu việc đã tách ra
      if (no || !e) return fail(no ?? GONE);
      const why = live(e) ? null : stuck(e);
      if (why) return failCode(why);
      if (deskOwn(text, e.cwd, user)) return failCode('desk-command');
      if (COMPACT.test(text) && atts?.length) return failCode('compact-files');
      // card này hay card nó rẽ ra đang thoát thì để `start` xét, khi đã biết lượt cuối trả lời tới đâu
      if (!live(e) && !e.waiting.length && ![...path(e)].some(({ c }) => c.running && !live(c)) && nothing(e, text)) return failCode('compact-none');
      const h = blobs.hold(atts, e.box);
      if (!h.list) return failCode(h.code);
      e.ids.add(msg);
      saved?.pick(card, cfg);
      const x = { id: msg, text, cfg, atts: h.list };
      if (live(e)) { queue(e, x); return OK; }
      e.waiting.push(x);
      if (e.waiting.length === 1) e.starting = start(e);
      const r = await e.starting;
      return r?.ok && !e.ids.has(msg) ? failCode('compact-none') : r; // các câu khác chạy, riêng câu này bị bỏ (`start`)
    },

    /**
     * Tách card từ một lượt: mỗi việc một card chưa làm, chờ người dùng gõ câu đầu; `items` rỗng là rẽ nhánh, một card trống.
     * `cfg`: cấu hình đang hiện trên card nguồn, có thể khác lần chạy gần nhất của nó. Ghi vào bản lưu của card con để mở lại trang không ra
     * mức quyền rộng hơn; thiếu thì bản lưu chép cái đã lưu của card nguồn. Card vẫn chạy bằng `cfg` của câu đầu. @param {{card: string, turn: string, items: any, cfg?: any}} m
     */
    async split({ card, turn, items, cfg = null }) {
      const e = cards.get(card), t = e?.turns.find((x) => x.id === turn);
      if (!e) return fail(GONE);
      if (!t) return fail('Không tìm thấy lượt này.');
      if (!Array.isArray(items) || items.length > 100 || !items.every((i) => i && goodItem(i.title, i.detail, i.ref)
        && (i.list === undefined && i.row === undefined || str(i.list, 400) && Number.isInteger(i.row) && i.row >= 0)))
        return fail('Danh sách việc không hợp lệ.');
      const no = cfg && bad({ ...cfg, folder: null }); // thư mục luôn là của card nguồn
      if (no) return fail(no);
      const make = (/** @type {object} */ data, /** @type {Partial<Card>} */ f = {}) => {
        const c = add({ parent: e.id, cwd: e.cwd, folder: e.folder, apart: e.apart, from: { card, turn }, shun: new Set(e.shun), ...f });
        emit({ t: 'child', id: c.id, parent: e.id, data: { type: 'work', status: 'todo', ...data, ...(e.apart && { apart: e.apart }) } });
        if (cfg) saved?.pick(c.id, cfg);
      };
      if (!items.length) make({ meta: 'Nhánh từ: ' + short(t.text) });
      for (const { ref, title, detail, list, row } of items) {
        make({ title, ...(ref ? { ref } : {}), ...(detail ? { summary: detail } : {}) },
          { ...(list === undefined ? {} : { from: { card, turn, list, row } }), title, seed: seedOf(title, detail, ref) });
      }
      return OK;
    },

    /**
     * Người dùng vừa đổi chip cấu hình của card. Chỉ ghi vào bản lưu, để tải lại trang không ra mức quyền rộng hơn cái vừa chọn: không đụng lần
     * đang chạy, và mọi lần chạy sau vẫn theo `cfg` của câu gửi. Thư mục trong `cfg` bị bỏ qua. @param {{card: string, cfg: any}} m
     */
    async pick({ card, cfg }) {
      if (!cards.has(card)) return fail(GONE);
      const no = bad(cfg && { ...cfg, folder: null });
      if (no) return fail(no);
      saved?.pick(card, cfg);
      return OK;
    },

    /** Nút "Đưa về" của card ở bản riêng, và `stop` là "Thôi" khi đang chờ. Kết quả đi theo `bring` của card. @param {{card: string, stop?: any}} m */
    async bring({ card, stop }) {
      const e = cards.get(card), own = e?.apart && holder(e.cwd);
      if (!e || !own) return fail(GONE);
      if (stop) own.carrying?.abort();
      if (stop || own.carrying) return OK; // bấm đúp
      if (stuck(own)) return failCode('apart-gone');
      if ([...cards.values()].some((c) => c.cwd === e.cwd && (live(c) || c.waiting.length))) return failCode('apart-running');
      carry(own);
      return OK;
    },

    /** Nút Dừng: luôn thắng, câu chưa đọc trả về ô nhập. @param {{card: string}} m */
    async stop({ card }) {
      const e = cards.get(card);
      if (!e) return fail(GONE);
      halt(e);
      return OK;
    },

    /**
     * Thử lại: bỏ lượt cuối rồi chạy lại đúng câu đó, từ trước lượt ấy; model, chế độ lấy theo `cfg` mới. Cùng id lượt để giao diện
     * thay tại chỗ, còn Claude Code nhận id mới vì id cũ đã nằm trong session. File của câu đã bỏ khỏi kho lúc Claude Code nhận câu, nên
     * trình duyệt phải tải lên lại; thiếu thì từ chối, không lặng lẽ chạy câu hỏi mà không có file. @param {{card: string, cfg: any, atts?: any}} m
     */
    async retry({ card, cfg, atts = [] }) {
      const no = bad(cfg), g = gen, e = cards.get(card);
      if (no) return fail(no);
      if (!e) return fail(GONE);
      saved?.pick(card, cfg); // trước lúc chờ: chip đổi trong lúc đó là ý mới hơn
      await settled(e);
      if (g !== gen) return fail(LEFT);
      if (cards.get(card) !== e) return fail(GONE);
      if (e.running) return fail(RUNNING);
      const why = stuck(e);
      if (why) return failCode(why);
      const t = e.turns.at(-1);
      if (!t) return fail('Không có gì để thử lại.');
      if (deskOwn(t.text, e.cwd, user)) return failCode('desk-command'); // lượt có từ trước khi bàn tự lo lệnh này
      if (nothing(e, t.text, true)) return failCode('compact-none');
      if (!Array.isArray(atts) || atts.length !== t.files) return failCode('att-gone');
      const { list, code } = blobs.hold(atts, e.box, t.saved);
      if (!list) return failCode(code);
      orBack(list, () => {
        emit({ t: 'update', card, patch: { status: 'working', busy: THINK } });
        e.turns.pop();
        blobs.remove(t.saved); // trình duyệt vừa tải lên bản mới
        run(e, [{ id: t.id, text: t.text, cfg, atts: list, uuid: crypto.randomUUID() }], true);
      });
      return OK;
    },

    /** File `file` của card để trang xem, mở sẵn; null khi không được: ngoài danh sách, không còn, không phải loại xem được, tên riêng tư. Người gọi đóng `fd`. @param {string} card @param {string} file */
    made(card, file) {
      const { abs } = madeAt(card, file), f = abs && !secret(file) ? openMade(abs) : null;
      if (f && !FILES.includes(f.kind)) { fs.closeSync(f.fd); return null; }
      return f;
    },

    /** Chỉ ra một file của card trong trình quản lý file của máy. Loại nào cũng được, vì không mở nó. @param {{card: string, path: any}} m */
    async reveal({ card, path: file }) {
      const { abs, code } = madeAt(card, file);
      if (!abs) return failCode(/** @type {string} */ (code));
      if (!fs.lstatSync(abs, { throwIfNoEntry: false })?.isFile()) return failCode('made-gone');
      try { // chỉ biết là đã chạy được: `explorer` thoát với mã 1 cả khi mọi thứ ổn
        await new Promise((ok, no) => { const c = spawn(...revealCommand(abs)); c.once('spawn', ok); c.once('error', no); c.unref?.(); });
      } catch { return failCode('made-open'); }
      return OK;
    },

    /** Công tắc tự cho phép vừa đổi: thẻ đang chờ mà nay khỏi hỏi thì cho phép luôn. */
    recheck() { decisions.recheck(); },

    /** `note`: lời ghi quyết định, chỉ để lưu. @param {{ask: string, value: any, note?: any}} m */
    async answer({ ask, value, note }) {
      if (!decisions.opened.has(ask)) return fail('Quyết định này không còn.');
      saved?.decided(ask, note); // trước khi quyết định kế tiếp của card mở ra
      decisions.answer(ask, value);
      return OK;
    },

    /**
     * Đóng cả nhánh: cất vào kho "Đã đóng", và hủy ngay mọi lượt đang chạy. Mã session, tin cuối, Thành quả tới lúc tiến trình thoát vẫn vào kho.
     * → `id` của mục kho, không có khi nhánh trống nên bỏ hẳn. Không cất được thì từ chối bằng mã. @param {{card: string}} m
     */
    async close({ card }) {
      const list = branch(card);
      if (!list.length) return OK;
      const no = saved?.bar(card);
      if (no) return failCode(no); // chưa đụng gì tới nhánh: card ở lại bàn, lượt đang chạy vẫn chạy
      list[0].base = baseOf(list[0]);
      for (const e of list) {
        const texts = [...e.pending.values(), ...e.waiting].map((x) => x.text);
        giveBack(e);
        if (texts.length) saved?.paused(e.id, texts, false);
      }
      const id = saved?.close(card);
      for (const e of list) if (e.running && e.over) going.set(e.id, e.over.finally(() => going.delete(e.id)));
      drop(list);
      if (id) emit({ t: 'closed', list: saved?.closed() });
      return { ok: true, ...(id && { id }) };
    },

    /** Mở lại một nhánh trong kho "Đã đóng": về bàn như card đọc từ file, không gì tự chạy. Lượt cuối của nó chưa thoát hẳn thì chờ. @param {{item: any}} m */
    async reopen({ item }) {
      await saved?.ready;
      const ids = saved?.inside(item) ?? [], still = () => ids.filter((id) => going.has(id));
      if (still().length) await within(Promise.all(still().map((id) => going.get(id))), settleMs);
      if (still().length) return failCode('closed-busy');
      let back;
      try { back = saved?.reopen(item, wake, codeOf); } catch (err) {
        console.error('Không mở lại được một mục Đã đóng:', err);
        for (const id of ids) cards.delete(id); // mục còn nguyên trong kho
        return failCode('closed-stay');
      }
      if (!back) return failCode('closed-gone');
      for (const m of back) emit(m);
      emit({ t: 'closed', list: saved?.closed() });
      return OK;
    },

    /** Các phiên Claude Code gần đây của tab này, để chọn đưa lên bàn: chỉ phiên có thư mục mà card làm việc được. */
    async 'term-list'() {
      try { return { ok: true, list: await terminal?.list(runDir(), own) ?? [] }; } catch (err) { return badTerm(err); }
    },
    /** Đưa một phiên ở terminal lên bàn: một card tách ra từ nó, không gì tự chạy. Phiên gốc không bị ghi vào. @param {{session: any, cfg: any}} m */
    async 'term-open'({ session, cfg }) {
      const no = bad(cfg), g = gen;
      if (no) return fail(no);
      if (!terminal || !goodId(session)) return failCode('term-gone');
      await saved?.ready;
      let r;
      try { r = await terminal.read(session, cfg); } catch (err) { return badTerm(err); }
      if (g !== gen) return fail(LEFT);
      if (r.code || !saved) return failCode(r.code ?? 'term-fail');
      r.card.cfg.folder = trueCase(r.card.cfg.folder);
      const at = apartAt(r.card.cfg.folder);
      if (at) r.card.apart = at; // phiên mở ngay trong một bản riêng
      const id = prefix + 'd' + (n = Math.max(n, saved.top()) + 1);
      try { emit(saved.adopt({ ...r.card, id }, wake, codeOf)); } catch (err) { cards.delete(id); return badTerm(err); }
      return { ok: true, id };
    },

    /** Chữ để tìm trong kho "Đã đóng"; trang tự khớp, daemon không quét. */
    async 'closed-texts'() {
      await saved?.ready;
      return { ok: true, list: saved?.closedTexts() ?? [] };
    },

    /** Xóa hẳn một mục trong kho "Đã đóng"; `item` null là dọn hết. Session của Claude Code không bị đụng tới. @param {{item: any}} m */
    async forget({ item }) {
      await saved?.ready;
      const pics = saved?.shots(item) ?? [];
      if (saved?.forget(item)) { shots.drop(pics); emit({ t: 'closed', list: saved.closed() }); }
      return OK;
    },

    /** Bố cục của bàn, để lưu. @param {{view: any}} m */
    async view({ view }) {
      const code = saved?.look(view);
      return code ? failCode(code) : OK;
    },

    /** Bản nhỏ của một ảnh, do trang làm, để lưu cùng card. Chưa đáng tin: phải là ảnh thật, của một ảnh đang thiếu bản nhỏ. @param {{card: string, shot: any, data: any}} m */
    async thumb({ card, shot, data }) {
      const k = isThumb(data) ? fileKind(Buffer.from(data.slice(data.indexOf(',') + 1), 'base64')) : null;
      return k?.kind === 'image' && data.startsWith(`data:${k.mime};`) && saved?.thumb(card, shot, data) ? OK : failCode('shot-bad');
    },

    /** @param {{folder: string|null}} m */
    async files({ folder }) {
      const r = await resolveFolder(folder);
      if (r.error) return fail(r.error);
      emit({ t: 'files', folder, list: r.cwd ? await listFiles(r.cwd) : [] });
      return OK;
    },

    /** Các thư mục con, cho hộp chọn thư mục; `null` là thư mục nhà. @param {{folder: string|null}} m */
    async dirs({ folder }) {
      if (WIN && folder === '/') { emit({ t: 'dirs', folder, path: '/', home: real(HOME), list: await listDrives() }); return OK; } // trên mọi ổ đĩa
      const r = await resolveFolder(folder ?? '~');
      if (!r.cwd) return fail(r.error ?? 'Không tìm thấy thư mục này.');
      let list;
      try { list = await listDirs(r.cwd); } catch { return fail('Máy không cho DeskPocket đọc thư mục này.'); }
      emit({ t: 'dirs', folder, path: r.cwd, home: real(HOME), list });
      return OK;
    },

    /** Mất kết nối, tab khác chiếm, hay daemon sắp tắt: không ai xem thì không gì chạy. Dừng mọi lượt như nút Dừng, mọi quyết định trả deny; card ở lại để hỏi tiếp. */
    disconnectAll() {
      gen++;
      for (const e of cards.values()) {
        e.carrying?.abort();
        const on = live(e), texts = [...e.pending.values(), ...e.waiting].map((x) => x.text);
        if (!on && !e.waiting.length) continue;
        halt(e);
        saved?.paused(e.id, texts, on);
      }
      decisions.cancelAll(false);
    },
    /** Tab đã đóng: như trên, và bỏ mọi card khỏi bộ nhớ, cùng file đính kèm của chúng. Bản lưu còn nguyên. */
    dispose() {
      this.disconnectAll();
      drop([...cards.values()]);
    },
    /** Mã vì sao card `id` chỉ để xem được, null khi chạy được. @param {string} id */
    codeOf,

    /** Xong khi mọi lượt đã thoát hẳn (gọi sau `disconnectAll`, lúc tắt daemon). */
    idle: async () => { while (overs.size) await Promise.all(overs); }, // lượt xong thì còn việc đếm phần chưa đưa về

    /** Còn lượt chưa thoát hẳn: chưa đăng xuất hay xóa tài khoản được. */
    busy: () => overs.size > 0,

    /** Thư mục gần đây, mới nhất trước: đã dùng trong lần chạy này, rồi tới của các card trong bản lưu. Chỉ để gợi ý: chọn rồi vẫn qua `resolveFolder` như mọi thư mục. */
    folders() {
      /** @type {string[]} */ const out = [];
      for (const f of new Set([...[...used].reverse(), ...saved?.folders() ?? []])) if (out.length < MAX_RECENT && !unfit(f)) out.push(f);
      return out;
    },
  };
}
