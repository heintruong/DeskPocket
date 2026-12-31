// @ts-check
// Đổi message của Agent SDK thành tin cho trình duyệt (src/wire.js, FROM_DAEMON).
// Mỗi lần chạy một translator: nhớ session, uuid cuối, chữ và todo của lượt đang chạy; `next()` khi sang lượt kế.

import path from 'node:path';
import { inside, real, relative } from './paths.js';
import { picturesIn } from './shots.js';
import { MAX_SHOTS } from '../src/wire.js';

const AUTH_ERROR = 'Chưa đăng nhập Claude Code. Chạy `claude` trong terminal rồi gõ /login, sau đó bấm Thử lại.';
const ASK_TOOLS = ['AskUserQuestion', 'ExitPlanMode']; // card đã giữ câu hỏi và câu trả lời
const TASK_TOOLS = ['TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet'];

/** @param {string} s @param {number} n */
const cut = (s, n) => { const a = [...s.replace(/\s+/g, ' ').trim()]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join(''); };
// Cùng cách short() trong src/mock.js: hoa chữ đầu, 46 ký tự.
/** @param {string} t */
export const short = t => { t = t.replace(/\s+/g, ' ').trim(); return (t[0]?.toUpperCase() + t.slice(1)).slice(0, 46) + (t.length > 46 ? '…' : ''); };
/** Bỏ dấu markdown (cùng tập mà src/md.js hiểu, thêm link và trích dẫn) cho chỗ chỉ hiện chữ thường. @param {string} t */
export const plain = t => {
  /** @type {string[]} */ const code = [];
  return t.replace(/^```.*$\n?/gm, '').replace(/`([^`\n]+)`/g, (_, c) => `\0${code.push(c) - 1}\0`)
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?)/gm, '')
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
    .replace(/(\*{1,3}|~~)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/\0(\d+)\0/g, (_, i) => code[i] ?? '').trim();
};
/** @param {number} n */
const pad = n => String(n).padStart(2, '0');

/** @typedef {Map<string, {t: string, done: boolean, now?: true}>} Tasks danh sách việc của Claude: task id -> mục; `now`: đang làm */

/** @param {{card: string, emit: (msg: any) => void, cwd?: string|null, tasks?: Tasks, hide?: (s: string) => string, said?: string[], from?: {sid: string|null, lastUuid: string|null}|null, shoot?: ReturnType<typeof import('./shots.js').createShots>['put']}} o
 * `cwd`: thư mục làm việc, để dòng log hiện đường dẫn tương đối ·
 * `tasks`: danh sách việc của lượt mà lần chạy này nối tiếp; translator giữ bản sao riêng · `hide`: che bí mật trong câu báo lỗi, chạy **trước** khi cắt ngắn (cắt trước thì lọt nửa đầu của bí mật) · `said`: chữ Claude đã nói ở chính lượt này, trong tiến trình trước (daemon/watch.js) · `from`: chính lượt đó, khi lần chạy này làm tiếp nó: điểm nối giữ nguyên tới khi Claude nói tiếp · `shoot`: cất một ảnh mà công cụ trả về */
export function createTranslator({ card, emit, cwd = null, tasks = new Map(), hide = (s) => s, said = [], from = null, shoot = () => ({ code: 'shot-bad' }) }) {
  /** @type {string|null} */ let sessionId = from?.sid ?? null;
  /** @type {string|null} */ let lastUuid = from?.lastUuid ?? null;
  /** @type {any} */ let limits = null;
  let refused = false; // tin từ chối đã tới trong chính lượt này: của lượt trước thì không giải thích được lỗi của lượt này
  /** @type {string|undefined} */ let assistantError;
  /** @type {string[]} */ let texts = [...said];
  let streamed = said.length > 0; // lượt này đã có chữ chạy ra
  let told = false; // câu trả lời của lượt này đã gửi
  let failed = false; // result gần nhất là lỗi
  /** @type {Map<string, string>} */ const pendingCreate = new Map(); // tool_use_id -> subject
  /** @type {Set<string>} */ const quiet = new Set(); // tool_use_id của ASK_TOOLS
  /** @type {Map<string, string>} */ const mcp = new Map(); // tool_use_id -> tên công cụ MCP
  let shots = 0; // ảnh đã hiện ở lượt này
  /** @type {string|undefined} */ let compacted; // `compact_result` của lần nén gần nhất. Gõ `/compact` lúc đang chạy thì tin này tới trước khi lượt của nó bắt đầu, nên `next()` không xóa
  /** @type {Set<string>} */ const pendingList = new Set(); // tool_use_id của TaskList
  let todos = structuredClone(tasks);
  /** Đường dẫn trong thư mục làm việc thì tương đối; ngoài thư mục, kể cả qua symlink, thì giữ nguyên. @param {string} f */
  const shown = f => cwd && inside(f, cwd) ? relative(real(cwd), real(path.resolve(cwd, f))) || '.' : f;
  const update = (/** @type {object} */ patch) => emit({ t: 'update', card, patch });
  const list = () => [...todos.values()].map(x => ({ ...x }));
  const sendTodos = () => update({ todos: list() });

  function rateMessage() {
    const s = limits?.resetsAt;
    if (!s) return 'Chạm giới hạn dùng Claude. Thử lại sau.';
    const d = new Date(s * 1000), day = d.toDateString() === new Date().toDateString() ? '' : ` ngày ${d.getDate()}/${d.getMonth() + 1}`; // giới hạn tuần: chỉ có giờ thì sai nghĩa
    return `Chạm giới hạn dùng Claude. Thử lại sau ${pad(d.getHours())}:${pad(d.getMinutes())}${day}.`;
  }

  function onAssistant(/** @type {any} */ m) {
    if (m.local_command_source && compacted === 'failed') return; // Claude Code báo nén hỏng, không phải Claude trả lời
    if (m.error) assistantError = m.error;
    // Chỉ chữ hoặc tool mới là đã trả lời: lượt mới nghĩ xong đã dừng, hay tin báo lỗi của Claude Code, thì không phải điểm nối
    else if (m.uuid && (m.message?.content ?? []).some((/** @type {any} */ b) => b.type === 'tool_use' || (b.type === 'text' && b.text?.trim()))) lastUuid = m.uuid;
    for (const b of m.message?.content ?? []) {
      if (b.type === 'text' && b.text) texts.push(b.text);
      else if (b.type === 'tool_use') {
        const i = b.input ?? {};
        if (b.name === 'TaskCreate') pendingCreate.set(b.id, String(i.subject ?? ''));
        else if (b.name === 'TaskList') pendingList.add(b.id);
        else if (b.name === 'TaskUpdate') {
          const id = String(i.taskId), x = todos.get(id);
          if (!x) continue;
          const was = JSON.stringify(x);
          if (i.status === 'deleted') todos.delete(id);
          else if (['pending', 'in_progress', 'completed'].includes(i.status)) {
            x.done = i.status === 'completed';
            if (i.status === 'in_progress') x.now = true; else delete x.now;
          }
          if (typeof i.subject === 'string' && i.subject.trim()) x.t = i.subject;
          if (!todos.has(id) || JSON.stringify(x) !== was) sendTodos();
        } else if (ASK_TOOLS.includes(b.name)) quiet.add(b.id);
        else if (!TASK_TOOLS.includes(b.name)) {
          const file = i.file_path ?? i.notebook_path;
          const arg = file != null ? shown(String(file)) : String(i.command ?? i.pattern ?? '').replace(/\s+/g, ' ').slice(0, 80);
          if (b.name.startsWith('mcp__')) mcp.set(b.id, b.name);
          emit({ t: 'log', card, line: `› ${b.name}${arg ? ' ' + arg : ''}` });
        }
      }
    }
  }

  function onUser(/** @type {any} */ m) {
    if (!Array.isArray(m.message?.content)) return;
    if (m.uuid && lastUuid && m.message.content.some((/** @type {any} */ b) => b.type === 'tool_result')) lastUuid = m.uuid; // giữ kết quả tool khi fork
    for (const b of m.message.content) {
      if (b.type !== 'tool_result') continue;
      const tool = mcp.get(b.tool_use_id);
      if (tool) for (const pic of picturesIn(b.content)) {
        const r = shots >= MAX_SHOTS ? { code: 'shot-many' } : shoot(pic);
        if (r.id) shots++;
        emit({ t: 'shot', card, id: r.id ?? null, tool, ...(r.code && { code: r.code }) });
      }
      const subject = pendingCreate.get(b.tool_use_id);
      if (subject !== undefined) {
        pendingCreate.delete(b.tool_use_id);
        const id = m.tool_use_result?.task?.id;
        if (b.is_error || id == null) continue;
        if (todos.has(String(id))) todos.clear(); // Claude Code đánh số lại từ đầu: danh sách cũ không còn
        todos.set(String(id), { t: subject, done: false });
        sendTodos();
      } else if (pendingList.delete(b.tool_use_id) && !b.is_error) {
        const l = m.tool_use_result?.tasks; // danh sách thật của Claude Code: thay cho bản dựng từ các lời gọi
        if (!Array.isArray(l)) continue;
        const was = JSON.stringify(list());
        todos.clear();
        for (const x of l) if (x?.id != null) todos.set(String(x.id), { t: String(x.subject ?? ''), done: x.status === 'completed', ...(x.status === 'in_progress' ? { now: true } : {}) });
        if (JSON.stringify(list()) !== was) sendTodos();
      } else if (b.is_error && !quiet.has(b.tool_use_id)) {
        const c = (typeof b.content === 'string' ? b.content : JSON.stringify(b.content ?? '')).replace(/^PreToolUse:\S+ hook error: /, '');
        emit({ t: 'log', card, line: '✕ ' + cut(hide(c), 80) });
      }
    }
  }

  /** Câu trả lời của lượt và tóm tắt. */
  function answer(/** @type {string} */ body) {
    told = true;
    const first = plain(body.trimStart().slice(0, 2000).split(/\n\s*\n/)[0]); // tóm tắt chỉ cần 160 ký tự; regex của plain() chậm dần theo bình phương độ dài
    return { body, summary: [...first].length > 160 ? [...first].slice(0, 159).join('') + '…' : first };
  }

  /** Lượt `/compact` đã xong. Nối tiếp nó là nối ngay sau câu `/compact`: nối ở `compact_boundary` thì Claude quên sạch (đã đo). */
  function onCompact(/** @type {any} */ m, /** @type {string} */ state, /** @type {boolean} */ more) {
    failed = false; told = true; // chữ tiếng Anh của Claude Code không ra card
    lastUuid = state === 'done' ? m.user_message_uuid ?? null : null;
    emit({ t: 'compact', card, state, auto: false });
    update(more ? { busy: 'đang nghĩ…', body: '' } : { status: 'done', busy: null, body: '' });
  }

  function onResult(/** @type {any} */ m, /** @type {boolean} */ more) {
    failed = true;
    const compact = m.local_command !== 'compact' || m.is_error ? null : compacted === 'success' ? 'done' : compacted === 'failed' ? 'failed' : 'none';
    compacted = undefined;
    if (m.terminal_reason === 'aborted_streaming') {
      update({ status: 'done', busy: null });
      emit({ t: 'log', card, line: '✕ Đã dừng' });
    } else if (compact === 'done') {
      onCompact(m, compact, more);
    } else if (assistantError === 'authentication_failed') {
      update({ status: 'error', busy: null, error: AUTH_ERROR });
    // Bị từ chối mà Claude vẫn trả lời xong, không lỗi nào, thì là xong. Nén hỏng thì xét cả lần từ chối của lượt trước: giới hạn không đổi thì Claude Code không báo lại, và tin lỗi của lệnh bị bỏ qua ở `onAssistant`
    } else if (assistantError === 'rate_limit' || (refused && (m.is_error || assistantError)) || (compact === 'failed' && limits?.status === 'rejected' && !(limits.resetsAt * 1000 < Date.now()))) {
      update({ status: 'error', busy: null, error: rateMessage() });
    } else if (m.is_error) {
      update({ status: 'error', busy: null, error: cut(hide(String(m.result ?? m.errors?.[0] ?? 'Có lỗi.')), 160) });
    } else if (compact) {
      onCompact(m, compact, more);
    } else {
      failed = false;
      const a = answer(texts.join('\n\n') || String(m.result ?? ''));
      update(more ? { busy: 'đang nghĩ…', ...a } : { status: 'done', busy: null, ...a });
    }
  }

  return {
    /** @param {any} m @param {boolean} [more] còn câu đang chờ: có result thì card vẫn đang làm */
    feed(m, more = false) {
      switch (m.type) {
        case 'system':
          if (m.subtype === 'init') sessionId = m.session_id ?? sessionId;
          else if (m.subtype === 'status' && m.status === 'compacting') update({ busy: 'compacting' });
          else if (m.subtype === 'status' && m.compact_result) { compacted = m.compact_result; update({ busy: 'đang nghĩ…' }); } // tự nén giữa lượt: lượt còn chạy tiếp
          else if (m.subtype === 'compact_boundary' && m.compact_metadata?.trigger === 'auto') emit({ t: 'compact', card, state: 'done', auto: true });
          break;
        case 'stream_event': {
          const d = m.event?.delta;
          if (m.parent_tool_use_id) break;
          if (m.event?.type === 'content_block_start' && m.event.content_block?.type === 'text' && streamed) emit({ t: 'stream', card, text: '\n\n' }); // như `body`
          if (m.event?.type === 'content_block_delta' && d?.type === 'text_delta') { streamed = true; emit({ t: 'stream', card, text: d.text }); }
          break;
        }
        case 'assistant': if (!m.parent_tool_use_id) onAssistant(m); break;
        case 'user': if (!m.parent_tool_use_id) onUser(m); break;
        case 'rate_limit_event':
          limits = m.rate_limit_info;
          refused = limits?.status === 'rejected';
          break;
        case 'result': onResult(m, more); refused = false; break;
      }
    },
    /** Claude chuyển sang câu kế: chốt câu trả lời của lượt đang chạy rồi tính lại từ đầu. Danh sách việc đi theo, lượt cũ giữ bản của nó. */
    next() {
      if (!told && texts.length) update(answer(texts.join('\n\n')));
      texts = []; told = false; streamed = false; shots = 0; lastUuid = null; assistantError = undefined;
      todos = structuredClone(todos);
    },
    todos: list,
    /** Danh sách việc của lượt đang chạy, còn đổi theo lượt đó. */
    tasks: () => todos,
    failed: () => failed,
    texts: () => texts,
    /** Tin cuối của câu trả lời, để resume hay fork tiếp; null khi Claude chưa thật sự trả lời. */
    lastUuid: () => lastUuid,
    sessionId: () => sessionId,
  };
}
