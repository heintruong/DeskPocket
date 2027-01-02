// @ts-check
// Cập nhật từ giao diện (docs/plans/2027-01-01-zip-kem-node-pwa.md phần F): xem GitHub Releases có bản mới không, người dùng đồng ý thì tải gói của máy này, kiểm chữ ký, bung cạnh bản đang chạy rồi mới đổi.
// Bản cài: đổi `current` rồi daemon thoát mã 75, trông coi (scripts/keeper.mjs) mở bản mới. Bản zip nhẹ trên nền tảng có gói: cài vào chỗ cố định rồi mở từ đó. Bản clone: không làm gì.
// Lớp tin cậy là chữ ký Ed25519, không phải HTTPS hay tài khoản GitHub: khóa công khai nằm trong release-key.js, trống thì từ chối mọi bản cập nhật.
import { createHash, verify } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { APP, NODE, baseDir, baseOf, compare, currentOf, unpack, use } from '../scripts/launch.mjs';
import { codeOf } from './claude-code.js';
import { fetchFile } from './download.js';
import { unzip } from './unzip.js';

const RELEASES = 'https://github.com/heintruong/DeskPocket/releases';
/** Số bản phát hành mới nhất, hoặc undefined. Xem chuyển hướng thay vì gọi API: API giới hạn 60 lần mỗi giờ cho cả văn phòng. Đừng lấy từ scripts/update.mjs: lúc bản zip nhẹ vừa tự cập nhật, tiến trình này còn giữ module đó của bản cũ. */
const latest = async (/** @type {string} */ releases) => (await fetch(`${releases}/latest`, { redirect: 'manual', signal: AbortSignal.timeout(10_000) })).headers.get('location')?.match(/\/tag\/v(\d+\.\d+\.\d+)$/)?.[1];

const EVERY = 6 * 3600_000, LATER = 24 * 3600_000, IDLE = 2000; // ms: giữa hai lần xem · "Để sau" im bao lâu · nhịp xem đã hết việc chưa
/** Nền tảng có gói kèm Node. */
const PACKS = { 'win32-x64': 'DeskPocket-windows-x64.zip', 'darwin-arm64': 'DeskPocket-macos-arm64.zip', 'linux-x64': 'DeskPocket-linux-x64.zip' };
/** Thư mục chứa gói bên trong zip `name`: macOS gói tất cả vào một `.app`. @param {string} name */
export const inside = (name) => name.includes('macos') ? 'DeskPocket.app/Contents/Resources/' : 'DeskPocket/';
/** Điều được ký: tên gói, số bản, mã băm của file. Gói cũ hay gói của hệ điều hành khác, dù ký thật, không thế chỗ được. @param {string} name @param {string} version @param {Buffer} sum */
export const signed = (name, version, sum) => Buffer.from(`deskpocket-release\n${name}\n${version}\n${sum.toString('hex')}\n`);

/**
 * @param {{root: string, version: string, key: string, emit: (m: any) => void, busy: () => boolean, leave: (o: {code: number, next: string, after?: () => void}) => void, open: (base: string) => void, own: string, releases?: string, base?: string|null, now?: () => number, idle?: number, pack?: string}} o
 * `root`: thư mục app đang chạy · `key`: khóa công khai, PEM · `busy`: có việc đang chạy · `leave`: tắt daemon với mã `code`, ngay trước khi thoát thì gọi `after`; `next`: bản sắp mở · `open`: mở DeskPocket ở chỗ cài · `own`: ~/.deskpocket · phần còn lại để test thay
 */
export function createUpdates({ root, version, key, emit, busy, leave, open, own, releases = RELEASES, base = baseDir(), now = Date.now, idle = IDLE, pack = /** @type {any} */ (PACKS)[`${process.platform}-${process.arch}`] }) {
  const home = baseOf(root), kind = fs.existsSync(path.join(root, '.git')) ? 'clone' : home ? 'installed' : 'zip', place = home ?? base, file = path.join(own, 'update.json');
  const can = kind !== 'clone' && !!pack && !!place && !!key;
  /** @type {null|{state: 'new'|'loading'|'ready'|'waiting'|'failed'|'back', version: string, got?: number, total?: number, code?: string}} */ let st = null;
  let asked = 0, working = false, going = false; /** @type {NodeJS.Timeout|undefined} */ let timer;
  const view = () => ({ t: 'release', state: 'none', move: kind === 'zip', ...st });
  const say = (/** @type {typeof st} */ s) => { st = s; emit(view()); };
  const no = (/** @type {string} */ code) => ({ ok: false, message: code, code });
  const put = (/** @type {string} */ v) => { try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return d.version === v && d.until > now(); } catch { return false; } };

  async function check() {
    // Người dùng vừa mở gói mới hơn trong lúc bản này còn chạy: launch.mjs đã cài nó và đổi `current`, rồi mở trang của bản này. Mở gói là đã đồng ý, nên không hỏi lại và không cần khóa ký
    const placed = kind === 'installed' && !working && !['ready', 'waiting'].includes(st?.state ?? '') && currentOf(/** @type {string} */ (home));
    if (placed && compare(placed, version) > 0) return busy() ? say({ state: 'ready', version: placed }) : go(placed);
    if (!can || st || now() - asked < EVERY) return;
    asked = now();
    const v = await latest(releases).catch(() => null);
    if (!v || st || put(v) || compare(v, version) < (kind === 'zip' ? 0 : 1)) return; // bản zip nhẹ: cùng số bản cũng đáng chuyển, vì gói kia không cần Node và cửa sổ đen
    say({ state: 'new', version: v });
  }
  async function load(/** @type {string} */ v) {
    const tmp = path.join(/** @type {string} */ (place), `.tai-${process.pid}`), at = `${releases}/download/v${v}/${pack}`;
    try {
      say({ state: 'loading', version: v, got: 0, total: 0 });
      fs.mkdirSync(tmp, { recursive: true });
      for (const d of fs.readdirSync(path.dirname(tmp))) if (/^\.tai-\d+$/.test(d) && d !== path.basename(tmp)) fs.rmSync(path.join(path.dirname(tmp), d), { recursive: true, force: true }); // phần tải dở của daemon bị giết ngang
      await fetchFile(at + '.sig', path.join(tmp, 'sig'), { algo: 'sha512', max: 4096 }).catch((e) => { throw e.code === 'get-none' ? Object.assign(e, { code: 'up-sig' }) : e; });
      const file = path.join(tmp, 'goi.zip'); await fetchFile(at, file, { algo: 'sha512', tick: (got, total) => say({ state: 'loading', version: v, got, total }) });
      const zip = fs.readFileSync(file), sum = createHash('sha512').update(zip).digest(); // kiểm đúng những byte sắp bung
      let good = false; try { good = verify(null, signed(pack, v, sum), key, Buffer.from(fs.readFileSync(path.join(tmp, 'sig'), 'utf8'), 'base64')); } catch {}
      if (!good) throw Object.assign(new Error('chữ ký không đúng'), { code: 'up-sig' });
      const names = ['version', APP, NODE, 'launch.mjs'], from = path.join(tmp, 'goi'); fs.mkdirSync(from);
      for (const [n, data] of unzip(zip, names.map((x) => inside(pack) + x))) fs.writeFileSync(path.join(from, path.basename(n)), data);
      if (fs.readFileSync(path.join(from, 'version'), 'utf8').trim() !== v) throw Object.assign(new Error('số bản trong gói khác thẻ'), { code: 'up-version' });
      await unpack(from, /** @type {string} */ (place));
      if (busy()) say({ state: 'ready', version: v }); else go(v);
    } catch (e) {
      console.error(`Chưa cập nhật được lên ${v}:`, /** @type {any} */ (e).code ?? '', /** @type {any} */ (e).message);
      say({ state: 'failed', version: v, code: codeOf(e) });
    } finally { working = false; fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  /** Đổi sang bản `v` và tắt. @param {string} v */
  async function go(v) {
    if (going) return; // hai trang cùng vào, hay cùng bấm
    going = true; clearInterval(timer);
    const to = /** @type {string} */ (place), had = currentOf(to);
    try { if (!had || compare(v, had) >= 0) await use(to, v); } catch (e) { going = false; console.error('Chưa đổi được sang bản mới:', e); return say({ state: 'failed', version: v, code: codeOf(e) }); }
    if (kind === 'installed') leave({ code: 75, next: v }); else leave({ code: 0, next: v, after: () => open(to) });
  }
  return {
    kind, check,
    /** Bản mới vừa không chạy được nên trông coi đã quay về bản này. @param {string} v */
    back(v) { st = { state: 'back', version: v }; },
    /** Tin `release` cho trang vừa vào, null khi không có gì để nói. */
    view: () => st && view(),
    handle: {
      'update-get': async () => {
        if (!key) return no('up-key');
        if (!can || !st) return no('up-none');
        if (!working && ['new', 'failed', 'back'].includes(st.state)) { working = true; load(st.version); } // trang thứ hai bấm: thấy tiến độ của lần đang tải
        return { ok: true };
      },
      'update-later': async () => {
        if (!st || working || !['new', 'failed', 'back'].includes(st.state)) return no('up-none');
        const doc = JSON.stringify({ version: st.version, until: now() + LATER }); asked = now();
        try { fs.writeFileSync(file, doc, { mode: 0o600 }); } catch (e) { console.error('Chưa ghi được "Để sau":', /** @type {any} */ (e).code); }
        say(null); return { ok: true };
      },
      'update-go': async (/** @type {any} */ { now: at }) => {
        if (!st || !['ready', 'waiting'].includes(st.state)) return no('up-none');
        const v = st.version;
        if (at === true || !busy()) { setImmediate(() => go(v)); return { ok: true }; } // trả lời xong mới tắt
        clearInterval(timer); timer = setInterval(() => { if (!busy()) go(v); }, idle);
        say({ state: 'waiting', version: v }); return { ok: true };
      },
    },
  };
}
