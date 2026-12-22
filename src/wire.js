// Hợp đồng trình duyệt ↔ daemon. Module thuần: trình duyệt và daemon cùng import.
// Mô tả đường truyền: docs/ARCHITECTURE.md mục 6.
export const VERSION = 2;

// Tin từ trình duyệt; mỗi tin có thêm `req` (số nguyên tăng dần). `msg`: UUID của câu người dùng gõ, cũng là `id` của lượt.
// `split.items`: [{title, detail, ref}], mảng rỗng là rẽ nhánh.
export const FROM_UI = {
  ask: ['text', 'cfg', 'msg'], prompt: ['card', 'text', 'cfg', 'msg'], split: ['card', 'turn', 'items'], stop: ['card'], retry: ['card', 'cfg'],
  answer: ['ask', 'value'], close: ['card'], files: ['folder'], dirs: ['folder'],
};

export const FROM_DAEMON = {
  welcome: ['version', 'models', 'account', 'limits', 'folders'],
  ok: ['req'], err: ['req', 'message'],
  root: ['id', 'data'], child: ['id', 'parent', 'data'],
  turn: ['card', 'id', 'text'], unsent: ['card'],
  attach: ['card', 'id', 'kind', 'title', 'content', 'path'], list: ['card', 'id', 'title', 'items'],
  update: ['card', 'patch'], log: ['card', 'line'], stream: ['card', 'text'],
  ask: ['ask', 'card', 'kind', 'data'], usage: ['card', 'context'],
  status: ['auth', 'limits', 'queue'], files: ['folder', 'list'], dirs: ['folder', 'path', 'home', 'list'], bye: ['reason'],
};

// Trả lỗi ngắn (tiếng Việt) hoặc null nếu tin hợp lệ.
export function check(table, msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return 'Tin phải là một object';
  if (typeof msg.t !== 'string' || !Object.hasOwn(table, msg.t)) return `Loại tin lạ: ${msg.t}`;
  for (const f of table[msg.t]) if (msg[f] === undefined) return `Tin ${msg.t} thiếu trường ${f}`;
  if (table === FROM_UI && !Number.isInteger(msg.req)) return `Tin ${msg.t} thiếu trường req`;
  return null;
}

// Các trường card mà `update` được đổi; khóa khác bị bỏ.
export const CARD_FIELDS = ['type', 'status', 'busy', 'title', 'summary', 'body', 'text', 'meta', 'todos', 'error', 'next', 'context', 'ref', 'changes'];

export function cleanPatch(patch) {
  const out = {};
  if (patch && typeof patch === 'object') for (const k of Object.keys(patch)) if (CARD_FIELDS.includes(k)) out[k] = patch[k];
  return out;
}
