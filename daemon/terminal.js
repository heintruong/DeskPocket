// @ts-check
// Phiên Claude Code mà người dùng đã mở ở terminal, để đưa lên bàn thành card. Chỉ đọc, và chỉ qua hàm của SDK: dạng file hội thoại là chuyện
// nội bộ của Claude Code. Card là một bản tách ra: mọi lượt mang `cut`, nên câu đầu ở card luôn fork (`route` trong daemon/sessions.js). Hai bên ghi
// chung một phiên thì mất lượt của nhau mà không báo lỗi (đã đo). Plan: docs/plans/2026-12-29-phien-terminal-len-ban.md.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTranslator, short } from './translate.js';
import { apply, pack, trim } from '../src/record.js';
import { finish, last } from '../src/turns.js';

const READER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'terminal-read.js');
export const MAX_LIST = 50; // phiên trong danh sách
const MAX_TURNS = 50; // lượt cũ hiện trên card; Claude vẫn nhớ phần trước đó
const MAX_CARD = 2 * 1024 * 1024; // như một card trong file lưu (daemon/saved.js)
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isSession = (/** @type {any} */ v) => typeof v === 'string' && UUID.test(v);

const blocks = (/** @type {any} */ m) => Array.isArray(m.message.content) ? m.message.content.filter((/** @type {any} */ b) => b && typeof b === 'object') : [];
const STOPPED = /^\[Request interrupted by user[^\]]*\]$/;
/**
 * Một tin `user` là gì: câu người dùng gõ (`ask`), lệnh `!` hay `/lệnh` chỉ đáng hiện khi Claude trả lời nó (`maybe`), dấu người dùng đã dừng (`stop`),
 * hay thứ không phải lời người dùng (null: kết quả công cụ, kết quả của lệnh, bản tóm tắt compact). Các thẻ này không có trong tài liệu SDK.
 * @param {any} m @returns {{k: 'ask'|'maybe'|'stop', text: string, atts: {name: string, kind: string}[]}|null}
 */
function said(m) {
  if (m.isCompactSummary || m.is_meta || (m.origin?.kind && m.origin.kind !== 'human')) return null; // `origin`: vd. báo việc nền đã xong; Claude trả lời nó thì lời đó thuộc câu trước
  const list = blocks(m), raw = typeof m.message.content === 'string' ? m.message.content : list.filter((b) => b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n');
  const text = raw.replace(/<(system-reminder|ide_\w+)>[\s\S]*?<\/\1>/g, '').trim();
  const atts = list.filter((b) => b.type === 'image' || b.type === 'document').map((b) => b.type === 'image' ? { name: 'image', kind: 'image' } : { name: 'document', kind: 'pdf' });
  if (STOPPED.test(text)) return { k: 'stop', text, atts };
  const sh = /^<bash-input>([\s\S]*?)<\/bash-input>/.exec(text), cmd = /<command-name>([\s\S]*?)<\/command-name>/.exec(text);
  if (sh) return { k: 'maybe', text: '! ' + sh[1].trim(), atts };
  if (cmd && text.startsWith('<command-')) return { k: 'maybe', text: [cmd[1].trim(), /<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1].trim()].filter(Boolean).join(' '), atts };
  if (/^<(bash-std|local-command-|task-notification>)/.test(text)) return null;
  return text || atts.length ? { k: 'ask', text, atts } : null;
}

/**
 * Bản ghi card (như `pack` của src/record.js, chưa có `id`) từ một phiên, null khi không có câu nào để hiện.
 * @param {{info: {sessionId: string, cwd?: string, customTitle?: string, firstPrompt?: string, summary?: string}, messages: any[], status: string|null, cfg: {model: string, effort: string}}} o
 * `status`: phiên ở terminal đang `idle`, `busy`, `waiting`, đã đóng (`off`), hay không biết (null)
 */
export function cardOf({ info, messages, status, cfg }) {
  /** @type {{m: any, s: NonNullable<ReturnType<typeof said>>, rest: any[]}[]} */ const parts = [];
  let cutOff = false; // phần đầu của phiên không hiện được
  for (const m of messages) {
    if (!m?.message || typeof m.message !== 'object' || m.parent_tool_use_id) continue; // hỏng, hoặc của subagent
    if (typeof m.message.content !== 'string' && !Array.isArray(m.message.content)) continue;
    if (m.isCompactSummary) cutOff = true;
    if (m.type === 'user') {
      const s = said(m);
      if (s && s.k !== 'stop') parts.push({ m, s, rest: [] }); else parts.at(-1)?.rest.push(m);
    } else if (m.type === 'assistant' && m.message.model !== '<synthetic>') { // `<synthetic>`: lời báo lỗi của Claude Code, không phải câu trả lời
      if (parts.length) parts.at(-1)?.rest.push(m); else cutOff = true; // trả lời một câu đã nằm trong bản tóm tắt
    }
  }
  let turns = parts.filter((p) => p.s.k === 'ask' || p.rest.some((m) => m.type === 'assistant'));
  const whole = (/** @type {typeof parts[0]|undefined} */ p) => { const end = p?.rest.at(-1); return end?.type === 'assistant' && ['end_turn', 'stop_sequence'].includes(end.message.stop_reason); };
  const halted = (/** @type {typeof parts[0]} */ p) => p.rest.some((x) => x.type === 'user' && said(x)?.k === 'stop');
  // Câu gõ thêm khi Claude đang làm câu `i`: Claude đọc nó giữa chừng rồi làm cả hai, nên hai lượt là một việc
  const joined = (/** @type {number} */ i) => !!turns[i + 1]?.m.isQueuedCommand && !whole(turns[i]) && !halted(turns[i]);
  // Terminal đang làm dở câu cuối: card không mang theo, không thì Claude ở hai nơi cùng làm một việc. Không biết terminal ra sao thì coi như đang làm
  const busy = turns.length > 0 && !whole(turns.at(-1)) && !['idle', 'off'].includes(status ?? '');
  // Đang chạy một `/lệnh` chưa có trả lời: nó không thành lượt, nhưng ghi chú trên card vẫn phải nói là có việc chưa xong
  const late = ['busy', 'waiting'].includes(status ?? '') && parts.at(-1) !== turns.at(-1);
  if (busy) {
    let at = turns.length - 1;
    while (at > 0 && joined(at - 1)) at--;
    turns.length = at;
  }
  if (!turns.length) return null;
  if (turns.length > MAX_TURNS) { turns = turns.slice(-MAX_TURNS); cutOff = true; }
  const cwd = info.cwd ?? '', name = info.customTitle || info.firstPrompt || turns[0].s.text || info.summary || '';
  /** @type {any} */
  const c = { id: '', type: 'work', title: name && short(name), status: 'done', turns: [], queue: [],
    origin: { from: busy || late ? 'terminal-busy' : status === null || status === 'off' ? 'terminal' : 'terminal-open', turn: turns[turns.length - 1].m.uuid }, ...(cutOff && { trimmed: true }),
    cfg: { model: cfg.model, effort: cfg.effort, mode: 'ask', folder: cwd } }; // quyền của terminal không theo sang
  for (const [i, p] of turns.entries()) {
    const { m, s, rest } = p;
    // dòng `✕` mang 80 chữ đầu của kết quả công cụ bị lỗi: không chép vào bản lưu. Ảnh công cụ trả về không được cất ở đây nên cũng không nhắc tới
    const tr = createTranslator({ card: '', emit: (x) => { if (x.t !== 'shot' && (x.t !== 'log' || !x.line.startsWith('✕'))) apply(c, x); }, cwd });
    apply(c, { t: 'turn', id: m.uuid, text: s.text, atts: s.atts });
    for (const x of rest) try { tr.feed(x); } catch {} // tin sai hình dạng: bỏ riêng nó
    // dừng ở lời gọi công cụ hay kết quả của nó: terminal bị đóng giữa lúc làm, không để lại dấu đã dừng
    const uuid = tr.lastUuid(), end = rest.at(-1), stopped = halted(p) || !!end && blocks(end).some((b) => b.type === 'tool_use' || b.type === 'tool_result');
    if (uuid) tr.feed({ type: 'result', subtype: 'success', is_error: false, result: '' });
    const t = /** @type {any} */ (last(c));
    if (joined(i)) finish(c, 'done'); // câu trả lời nằm ở lượt sau
    else if (!uuid || stopped) finish(c, 'stopped');
    if (uuid) Object.assign(t, { sid: info.sessionId, lastUuid: uuid, cut: true });
  }
  c.status = /** @type {any} */ (last(c)).state;
  return trim(pack(c), MAX_CARD);
}

/**
 * @param {{env: Record<string, string|undefined>, claude: string, run?: typeof execFile, listMs?: number, askMs?: number}} o
 * `env`: môi trường của tab, chọn thư mục cấu hình · `claude`: file chạy Claude Code. SDK chọn thư mục theo biến môi trường của tiến trình gọi nó, mà daemon
 * phục vụ nhiều tab cùng lúc, nên việc đọc nằm ở một tiến trình con; phiên dài cũng không làm daemon đứng.
 */
export function createTerminal({ env, claude, run = execFile, listMs = 15000, askMs = 5000 }) {
  /** @param {string} file @param {string[]} args @param {number} ms @returns {Promise<any>} */
  const json = (file, args, ms) => new Promise((ok, no) => {
    run(file, args, { env: /** @type {any} */ (env), timeout: ms, killSignal: 'SIGKILL', maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, out) => {
      if (err) return no(err);
      try { ok(JSON.parse(String(out))); } catch (e) { no(e); }
    });
  });
  /** Phiên đang mở → trạng thái; null khi không hỏi được. */
  const open = () => json(claude, ['agents', '--json'], askMs)
    .then((l) => new Map((Array.isArray(l) ? l : []).filter((x) => isSession(x?.sessionId)).map((x) => [x.sessionId, ['idle', 'busy', 'waiting'].includes(x.status) ? x.status : 'busy'])))
    .catch(() => null);
  return {
    /** Các phiên gần đây có thư mục còn làm việc được (`unfitFolder`), mới nhất trước. `status` null: không mở, hoặc không biết. @param {string} tmp @param {string|null} own */
    async list(tmp, own) {
      const [l, on] = await Promise.all([json(process.execPath, [READER, 'list', tmp, own ?? ''], listMs), open()]);
      return l.map((/** @type {any} */ x) => ({ ...x, status: on?.get(x.id) ?? null }));
    },
    /** → bản ghi card, hoặc mã: `term-gone`, `term-empty`. @param {string} session @param {{model: string, effort: string}} cfg */
    async read(session, cfg) {
      const on = await open(); // trước khi đọc: lượt vừa xong giữa hai lần thì `cardOf` thấy nó đã xong
      return json(process.execPath, [READER, 'read', session, JSON.stringify({ status: on ? on.get(session) ?? 'off' : null, model: cfg.model, effort: cfg.effort })], listMs);
    },
  };
}
