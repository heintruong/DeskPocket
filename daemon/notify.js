// @ts-check
// Báo cho người dùng khi không còn trang nào mở: đóng trình duyệt thì việc vẫn chạy (docs/ARCHITECTURE.md mục 6), mà thông báo của trang (src/notify.js) thì không còn.
// Khi nào báo và cách làm sạch tên card dùng chung với trang. Lời do trang gửi (tin `notify`): ở đây không có câu nào.
// Thông báo hiện cả ở màn hình khóa: chỉ có trạng thái và tên card, không bao giờ có lệnh, đường dẫn hay câu trả lời.
import path from 'node:path';
import { spawn as run } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { shouldNotify, short } from '../src/notify.js';

/** @typedef {'need'|'error'|'done'} Kind */
/** @typedef {{on: boolean, kinds: Record<Kind, boolean>, say: Record<Kind, string>}} Wish cài đặt thông báo của trang nói sau cùng, đã qua `check` của src/wire.js */

const ICON = fileURLToPath(new URL('../assets/icon.png', import.meta.url)); // toast của Windows không nhận SVG

/** Nghe mọi tin về bàn, theo đúng thứ tự phát → tin này có đáng báo không. Trạng thái tính như `settle` của src/turns.js: `done` mà lượt chưa có câu trả lời là đã bị dừng. */
export function createWatch() {
  /** @type {Map<string, {status: string, title: string, said: boolean}>} `said`: lượt cuối đã có câu trả lời */ const cards = new Map();
  return (/** @type {any} */ m, /** @type {Pick<Wish, 'on'|'kinds'>} */ { on, kinds }) => {
    if (m.t === 'gone') { for (const id of m.cards) cards.delete(id); return null; }
    if (['root', 'child', 'restore'].includes(m.t)) { cards.set(m.id, { status: m.data.status, title: m.data.title ?? '', said: cards.get(m.id)?.said ?? false }); return null; } // `restore` giữa lượt: bản chụp cho trang vừa vào
    const c = cards.get(m.card);
    if (!c) return null;
    if (m.t === 'turn' || m.t === 'stream') c.said = false;
    if (m.t !== 'update') return null;
    const { status, title, body } = m.patch, was = c.status;
    if (title != null) c.title = title;
    if (body != null) c.said = true;
    if (status) c.status = status === 'done' && !c.said ? 'stopped' : status;
    const kind = /** @type {Kind|null} */ (shouldNotify(was, c.status, { away: true, on, kinds }));
    return kind && { kind, name: c.title };
  };
}

/** Cho chữ nằm giữa hai thẻ và trong thuộc tính ở nháy kép; `short` đã bỏ ký tự điều khiển. @param {string} s */
const xml = (s) => s.toWellFormed().replace(/[\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
// Ứng dụng chưa cài thì không có tên riêng để đứng tên toast: mượn tên có sẵn của Windows PowerShell. Script cố định, chữ đi qua biến môi trường.
const TOAST = `$ErrorActionPreference = 'Stop'
$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
$x = New-Object Windows.Data.Xml.Dom.XmlDocument
$x.LoadXml($env:DP_TOAST)
$id = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id).Show((New-Object Windows.UI.Notifications.ToastNotification $x))`;

/**
 * Lệnh hiện một thông báo: [chương trình, tham số, biến môi trường thêm vào], null khi không biết nền tảng này. Không qua shell nào, nên chữ không chạy được gì.
 * macOS: biểu tượng luôn là của Script Editor, chưa đổi được khi DeskPocket chưa là một app. @param {string} os @param {string} title @param {string} body @returns {[string, string[], Record<string, string>]|null}
 */
export function commandOf(os, title, body) {
  if (os === 'darwin') return ['/usr/bin/osascript', ['-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title (item 1 of argv)', '-e', 'end run', '--', title, body], {}];
  if (os === 'win32') return [path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', TOAST],
    { DP_TOAST: `<toast><visual><binding template="ToastGeneric"><text>${xml(title)}</text><text>${xml(body)}</text><image placement="appLogoOverride" src="${xml(pathToFileURL(ICON).href)}"/></binding></visual></toast>` }];
  // thân được hiểu như HTML, và notify-send còn đọc `\n`, `\t`… trong đó: thoát cả hai để chữ hiện ra đúng như nó là
  if (os === 'linux') return ['notify-send', ['--app-name=DeskPocket', `--icon=${ICON}`, '--', title, body.replace(/\\/g, '\\\\').replace(/[&<>]/g, (c) => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])], {}];
  return null;
}

/** @param {{alone: () => boolean, spawn?: Function, os?: string, ms?: number}} o `alone`: không trang nào đang nối · `ms`: quá hạn thì lệnh của hệ điều hành bị dừng · phần còn lại cho test */
export function createNews({ alone, spawn = run, os = process.platform, ms = 10_000 }) {
  const watch = createWatch(), over = new AbortController();
  /** @type {Wish} */ let wish = { on: false, kinds: { need: false, error: false, done: false }, say: { need: '', error: '', done: '' } }; // chỉ ở RAM: chưa trang nào nói thì không báo
  /** @param {string} title @param {string} body */
  function show(title, body) {
    const c = commandOf(os, title, body);
    if (!c) return;
    let told = false;
    const bad = (/** @type {string} */ why) => { if (!told && !over.signal.aborted) console.error(`Không hiện được thông báo của hệ điều hành: ${why}`); told = true; };
    try {
      const p = spawn(c[0], c[1], { stdio: 'ignore', windowsHide: true, timeout: ms, killSignal: 'SIGKILL', signal: over.signal, env: { ...process.env, ...c[2] } });
      p.on('error', (/** @type {any} */ e) => bad(e.code ?? e.name));
      p.on('exit', (/** @type {number|null} */ code) => { if (code !== 0) bad(code === null ? 'quá lâu' : `mã ${code}`); });
    } catch (e) { bad(/** @type {any} */ (e).code ?? String(e)); }
  }
  /** Báo một chuyện của card tên `name`, nếu không có trang nào và cài đặt cho phép loại đó. Mọi thông báo của daemon đi qua đây; không bao giờ ném. @param {Kind} kind @param {string} name */
  function tell(kind, name) {
    if (!over.signal.aborted && wish.on && wish.kinds[kind] && alone()) show(short(wish.say[kind]), short(name));
  }
  return {
    tell,
    /** Mọi tin daemon phát đều qua đây, cả khi có trang: để biết trạng thái trước đó. @param {any} m */
    hear(m) { const n = watch(m, wish); if (n) tell(n.kind, n.name); },
    handle: { /** Trang nói sau cùng thắng. @param {any} m */ notify: async ({ on, kinds, say }) => { wish = { on, kinds, say }; return { ok: true }; } },
    /** Daemon đang tắt: không báo gì thêm, lệnh đang chạy thì dừng. */
    stop() { over.abort(); },
  };
}
