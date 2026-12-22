// @ts-check
// Đổi message của Agent SDK thành tin cho trình duyệt (src/wire.js, FROM_DAEMON).
// Mỗi lượt một translator: nhớ session, uuid cuối, chữ của lượt, todo của lượt.

const AUTH_ERROR = 'Chưa đăng nhập Claude Code. Chạy `claude` trong terminal rồi gõ /login, sau đó bấm Thử lại.';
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

/** @param {{card: string, emit: (msg: any) => void, question?: string, limitState?: {sent: string}}} o
 * `limitState.sent`: trạng thái giới hạn đã báo gần nhất, dùng chung giữa các lượt để báo được lúc trở lại `allowed` */
export function createTranslator({ card, emit, question, limitState = { sent: 'allowed' } }) {
  /** @type {string|null} */ let sessionId = null;
  /** @type {string|null} */ let lastUuid = null;
  /** @type {any} */ let limits = null;
  /** @type {string|undefined} */ let assistantError;
  /** @type {string[]} */ const texts = [];
  /** @type {Map<string, string>} */ const pendingCreate = new Map(); // tool_use_id -> subject
  /** @type {Map<string, {t: string, done: boolean}>} */ const todos = new Map(); // task id -> mục
  const update = (/** @type {object} */ patch) => emit({ t: 'update', card, patch });
  const sendTodos = () => update({ todos: [...todos.values()].map(x => ({ ...x })) });

  function sendLimits() {
    const k = limits?.status ?? 'none';
    if (limitState.sent === k) return;
    limitState.sent = k;
    emit({ t: 'status', auth: null, limits, queue: null });
  }

  function rateMessage() {
    const s = limits?.resetsAt;
    if (!s) return 'Chạm giới hạn dùng Claude. Thử lại sau.';
    const d = new Date(s * 1000);
    return `Chạm giới hạn dùng Claude. Thử lại sau ${pad(d.getHours())}:${pad(d.getMinutes())}.`;
  }

  function onAssistant(/** @type {any} */ m) {
    if (m.error) assistantError = m.error;
    // Chỉ chữ hoặc tool mới là đã trả lời: lượt mới nghĩ xong đã dừng, hay tin báo lỗi của Claude Code, thì không phải điểm nối
    else if (m.uuid && (m.message?.content ?? []).some((/** @type {any} */ b) => b.type === 'tool_use' || (b.type === 'text' && b.text?.trim()))) lastUuid = m.uuid;
    for (const b of m.message?.content ?? []) {
      if (b.type === 'text' && b.text) texts.push(b.text);
      else if (b.type === 'tool_use') {
        const i = b.input ?? {};
        if (b.name === 'TaskCreate') pendingCreate.set(b.id, String(i.subject ?? ''));
        else if (b.name === 'TaskUpdate') {
          const x = todos.get(String(i.taskId));
          if (i.status === 'completed' && x && !x.done) { x.done = true; sendTodos(); }
        } else if (!TASK_TOOLS.includes(b.name)) {
          const arg = String(i.file_path ?? i.command ?? i.pattern ?? '').replace(/\s+/g, ' ').slice(0, 80);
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
      const subject = pendingCreate.get(b.tool_use_id);
      if (subject !== undefined) {
        pendingCreate.delete(b.tool_use_id);
        const id = m.tool_use_result?.task?.id;
        if (!b.is_error && id != null) { todos.set(String(id), { t: subject, done: false }); sendTodos(); }
      } else if (b.is_error) {
        const c = typeof b.content === 'string' ? b.content : JSON.stringify(b.content ?? '');
        emit({ t: 'log', card, line: '✕ ' + cut(c, 80) });
      }
    }
  }

  function onResult(/** @type {any} */ m) {
    if (m.terminal_reason === 'aborted_streaming') {
      update({ status: 'done', busy: null });
      emit({ t: 'log', card, line: '✕ Đã dừng' });
    } else if (assistantError === 'authentication_failed') {
      update({ status: 'error', busy: null, error: AUTH_ERROR });
    } else if (assistantError === 'rate_limit' || limits?.status === 'rejected') {
      sendLimits();
      update({ status: 'error', busy: null, error: rateMessage() });
    } else if (m.is_error) {
      update({ status: 'error', busy: null, error: cut(String(m.result ?? m.errors?.[0] ?? 'Có lỗi.'), 160) });
    } else {
      const body = texts.join('\n\n') || String(m.result ?? '');
      const first = plain(body.trimStart().slice(0, 2000).split(/\n\s*\n/)[0]); // tóm tắt chỉ cần 160 ký tự; regex của plain() chậm dần theo bình phương độ dài
      /** @type {Record<string, any>} */
      const patch = { status: 'done', busy: null, body, summary: [...first].length > 160 ? [...first].slice(0, 159).join('') + '…' : first };
      if (question) patch.title = short(question);
      update(patch);
    }
  }

  return {
    /** @param {any} m */
    feed(m) {
      switch (m.type) {
        case 'system':
          if (m.subtype === 'init') sessionId = m.session_id ?? sessionId;
          break;
        case 'stream_event': {
          const d = m.event?.delta;
          if (!m.parent_tool_use_id && m.event?.type === 'content_block_delta' && d?.type === 'text_delta') emit({ t: 'stream', card, text: d.text });
          break;
        }
        case 'assistant': if (!m.parent_tool_use_id) onAssistant(m); break;
        case 'user': if (!m.parent_tool_use_id) onUser(m); break;
        case 'rate_limit_event':
          limits = m.rate_limit_info;
          if (limits?.status) sendLimits();
          break;
        case 'result': onResult(m); break;
      }
    },
    /** Tin cuối của câu trả lời, để resume hay fork tiếp; null khi Claude chưa thật sự trả lời. */
    lastUuid: () => lastUuid,
    sessionId: () => sessionId,
  };
}
