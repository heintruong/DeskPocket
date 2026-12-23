// Hợp đồng trình duyệt ↔ daemon. Module thuần: trình duyệt và daemon cùng import.
// Mô tả đường truyền: docs/ARCHITECTURE.md mục 6.
export const VERSION = 5;

// Tin từ trình duyệt; mỗi tin có thêm `req` (số nguyên tăng dần). `msg`: UUID của câu người dùng gõ, cũng là `id` của lượt.
// `split.items`: [{title, detail, ref}], mảng rỗng là rẽ nhánh. `acct`: id tài khoản (tab) mà tin này thuộc về, cũng là tên instance
// Claude Code của nó: `claude` hoặc `claude-<tên>`. `acct-add.inst`: instance cần mở thành tab. `acct-list`: hỏi các instance chưa mở.
export const FROM_UI = {
  ask: ['acct', 'text', 'cfg', 'msg'], prompt: ['acct', 'card', 'text', 'cfg', 'msg'], split: ['acct', 'card', 'turn', 'items'], stop: ['acct', 'card'], retry: ['acct', 'card', 'cfg'],
  answer: ['acct', 'ask', 'value'], close: ['acct', 'card'], files: ['folder'], dirs: ['folder'], // files, dirs chạy ở tab đầu danh sách
  'acct-add': ['inst'], 'acct-list': [], 'acct-set': ['acct', 'name', 'color'], 'acct-remove': ['acct'], 'acct-login': ['acct', 'kind'],
  'acct-cancel': ['acct'], 'acct-check': ['acct'],
};

// Một phần tử của `accounts`: {id, name, color, main, auth: true|false|null (đang hỏi lần đầu), email, plan, models: [{id, name}],
// folders, login: null|'claude'|'console' (đang chờ đăng nhập), error}. Daemon luôn gửi cả danh sách khi có gì đổi.
export const FROM_DAEMON = {
  welcome: ['version', 'accounts'], accounts: ['list'],
  ok: ['req'], err: ['req', 'message'], // `ok` của acct-add có thêm `id`, của acct-list có thêm `list` (tên các instance)
  root: ['acct', 'id', 'data'], child: ['id', 'parent', 'data'],
  turn: ['card', 'id', 'text'], unsent: ['card'],
  attach: ['card', 'id', 'kind', 'title', 'content', 'path'], list: ['card', 'id', 'title', 'items'], mark: ['card', 'text'],
  update: ['card', 'patch'], log: ['card', 'line'], stream: ['card', 'text'],
  ask: ['acct', 'ask', 'card', 'kind', 'data'], usage: ['card', 'context'],
  status: ['acct', 'auth', 'limits', 'queue'], files: ['folder', 'list'], dirs: ['folder', 'path', 'home', 'list'], bye: ['reason'],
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
