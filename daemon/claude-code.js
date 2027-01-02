// @ts-check
// Claude Code của bản cài: không nằm trong gói tải về (giấy phép không cho phân phối lại) mà được tải từ npm ở lần chạy đầu, đúng bản và đúng mã SHA-512 ghi trong package-lock.json.
// Nằm ở `<chỗ cài>/claude/<bản>/`, dùng chung giữa các bản DeskPocket. Bản clone và bản zip nhẹ thì có sẵn trong node_modules. Plan: docs/plans/2027-01-01-zip-kem-node-pwa.md phần B.
import fs from 'node:fs';
import path from 'node:path';
import { isVersion, move, untar, versions } from '../scripts/launch.mjs';
import { fetchFile } from './download.js';

const NAME = `claude-agent-sdk-${process.platform}-${process.arch}`, EXE = process.platform === 'win32' ? 'claude.exe' : 'claude';

/**
 * @param {{dir: string, base: string|null, emit: (m: any) => void, ready: () => void, query: (a: any) => any, registry?: string}} o `dir`: thư mục daemon/ · `base`: chỗ cài, null khi không phải bản cài · `ready`: vừa có Claude Code · `query`: của SDK · `registry`: test trỏ sang chỗ khác
 */
export function createClaudeCode({ dir, base, emit, ready, query, registry }) {
  const own = path.join(dir, 'node_modules', '@anthropic-ai', NAME, EXE);
  /** @type {{version: string, resolved: string, integrity: string}|null} */ let pkg = null;
  try { pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package-lock.json'), 'utf8')).packages['node_modules/@anthropic-ai/' + NAME] ?? null; } catch {}
  const at = base && pkg && !fs.existsSync(own) ? path.join(base, 'claude', pkg.version) : null, file = at ? path.join(at, EXE) : own;
  /** @type {{state: 'loading', got: number, total: number}|{state: 'failed', code: string}|null} */ let now = null;
  const view = () => ({ t: 'agent', ...(now ?? { state: 'ok' }) });
  const say = (/** @type {typeof now} */ s) => { now = s; emit(view()); };
  /** @type {Promise<void>|null} */ let busy = null;
  /** Phần tải dở của lần trước, và bản mà không bản DeskPocket nào đang cài còn dùng (mỗi bản khoảng nửa GB). Chỉ một daemon chạy nên không đụng việc của ai. */
  function tidy() {
    if (!base || !at) return;
    const all = path.dirname(at), used = new Set(versions(base).map((v) => { try { return JSON.parse(fs.readFileSync(path.join(base, 'versions', v, 'daemon', 'package-lock.json'), 'utf8')).packages['node_modules/@anthropic-ai/' + NAME].version; } catch { return ''; } }));
    try { for (const d of fs.readdirSync(all)) if (/\.tai-\d+$/.test(d) || isVersion(d) && !used.has(d)) fs.rmSync(path.join(all, d), { recursive: true, force: true }); } catch {} // chưa có gì, hoặc đang bị giữ: để lần sau
  }
  async function load() {
    const tmp = `${at}.tai-${process.pid}`;
    try {
      say({ state: 'loading', got: 0, total: 0 });
      fs.mkdirSync(tmp, { recursive: true });
      const url = new URL(/** @type {any} */ (pkg).resolved), tgz = path.join(tmp, 'goi.tgz');
      const sum = await fetchFile(registry ? registry + url.pathname : url.href, tgz, { algo: 'sha512', tick: (got, total) => say({ state: 'loading', got, total }) });
      if ('sha512-' + sum.toString('base64') !== pkg?.integrity) throw Object.assign(new Error('mã SHA-512 không khớp'), { code: 'get-sum' });
      await untar(tmp, fs.readFileSync(tgz), ['--strip-components', '1']);
      if (!fs.existsSync(path.join(tmp, EXE))) throw Object.assign(new Error('gói không có ' + EXE), { code: 'get-unpack' });
      fs.rmSync(tgz); if (process.platform !== 'win32') fs.chmodSync(path.join(tmp, EXE), 0o755);
      fs.rmSync(/** @type {string} */ (at), { recursive: true, force: true }); await move(tmp, at);
      say(null); ready();
    } catch (e) {
      console.error('Chưa tải được Claude Code:', /** @type {any} */ (e).code ?? '', /** @type {any} */ (e).message);
      say({ state: 'failed', code: codeOf(e) });
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  /** Chưa có thì tải; đang tải thì thôi. */
  const get = () => { if (at && !busy && !fs.existsSync(file)) busy = load().finally(() => { busy = null; }); };
  tidy();
  return {
    file, get,
    /** Hỏi Claude. Bản cài để Claude Code ở chỗ chung giữa các bản, SDK không tự tìm tới đó. `initialize`: không có nó thì cấu hình nằm trên dòng lệnh, người dùng khác của máy đọc được. */
    query: at ? (/** @type {any} */ a) => query({ ...a, options: { ...a.options, pathToClaudeCodeExecutable: file, settingsDelivery: 'initialize' } }) : query,
    handle: { 'agent-get': async () => { get(); return { ok: true }; } },
    /** Tin `agent` cho trang vừa vào, null khi không có gì để nói. */
    view: () => now && view(),
  };
}
/** Lỗi khi tải → mã cho giao diện (GET_CODES của src/wire.js). @param {any} e */
export const codeOf = (e) => /^(get|up)-/.test(e?.code) ? e.code : ['ENOSPC', 'EDQUOT'].includes(e?.code) ? 'get-full' : ['EACCES', 'EPERM', 'EROFS', 'EBUSY'].includes(e?.code) ? 'get-disk' : 'get-net';
