// Hợp đồng trình duyệt ↔ daemon. Module thuần: trình duyệt và daemon cùng import.
// Mô tả đường truyền: docs/ARCHITECTURE.md mục 6.
export const VERSION = 20; // 17: nhiều trang cùng lúc, mọi `POST` mang header `dp-page` · 18: bố cục gửi từng phần, việc làm ở một trang tới mọi trang, Kết nối; bản `main` cũng từng dùng 18 cho một giao thức khác · 19: `pages-full` có `max`, `port-denied` · 20: `peek`

// Mỗi trang đang mở bàn có một mã `page`, daemon cho nó trong `welcome`. `POST /msg` và `POST /blob` mang mã đó ở header `dp-page`. Quá số trang thì `/events` trả 503.
// Từ chối `POST /msg` (409): đã đủ trang nên trang này chưa vào được · trang này không còn nối.
// `pages-full` có thêm `max`, trần đang chạm: `MAX_PAGES` là của cả bàn; `MAX_TABS` là của một thiết bị ở một cửa, vì trình duyệt chỉ mở 6 kết nối tới một địa chỉ, đủ 6 trang thì mọi `POST` treo.
export const MAX_PAGES = 8, MAX_TABS = 5, PAGE_CODES = ['pages-full', 'page-gone'];

// Thiết bị ghép được cùng lúc. Từ chối các tin `remote-…`: địa chỉ không nhận · mạng không mã hóa · cổng từ xa đang bận · hệ điều hành không cho mở cổng đó · tin tới từ cổng từ xa · đủ thiết bị · chưa bật, hoặc cửa chưa mở được
// nên chưa có đường dẫn ghép · đã áp dụng nhưng không ghi được file, nên khởi động lại là mất.
export const MAX_DEVICES = 5, REMOTE_CODES = ['remote-bad', 'remote-plain', 'remote-port', 'remote-denied', 'remote-local', 'remote-full', 'remote-off', 'remote-save'];

// UUID v4 cho mọi trang: `crypto.randomUUID` không có khi trang mở qua http ở địa chỉ khác localhost.
export function uuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}

// Tin từ trình duyệt; mỗi tin có thêm `req` (số nguyên tăng dần). `msg`: UUID của câu người dùng gõ, cũng là `id` của lượt.
// `split.items`: [{title, detail, ref, list?, row?}], mảng rỗng là rẽ nhánh; `list`, `row`: id danh sách và số dòng, khi việc là một dòng của danh sách.
// `close`: cất cả nhánh vào kho "Đã đóng"; `ok` có thêm `id` là mục vừa cất, không có khi nhánh trống nên bỏ hẳn.
// `answer.value` của xin quyền: true, false, 'card' (cho phép công cụ này trong cả card) hoặc 'server' (mọi công cụ của máy chủ này trong cả card); với lệnh, 'card' là mọi lệnh của card; với Read, Glob, Grep, 'card' là mọi lần đọc file có tên riêng tư trong card; với công cụ dựng sẵn khác (tìm web…), 'card' là công cụ đó; daemon chỉ nhận hai giá trị sau khi thẻ có `forCard`. `answer.note` (tùy chọn): lời ghi quyết định cho bản lưu. `view`: các phần bố cục vừa đổi, hình dạng ở `readPart` (src/record.js), tối đa MAX_VIEW byte: `cards` chỉ các card vừa đổi, mỗi card cả chỗ của nó; `notes`, `groups` thì cả cụm; phần không gửi thì giữ nguyên. `prompt.auto` (tùy chọn): true khi một nút viết câu đó chứ không phải người dùng gõ. `acct`: id tài khoản (tab) mà tin này thuộc về, cũng là tên instance
// Claude Code của nó: `claude` hoặc `claude-<tên>`. `acct-add.inst`: instance cần mở thành tab. `acct-list`: hỏi các instance chưa mở.
// `atts`: id các file đính kèm, đã tải lên bằng `POST /blob` (bên dưới); không có file thì mảng rỗng.
export const FROM_UI = {
  ask: ['acct', 'text', 'cfg', 'msg', 'atts'], prompt: ['acct', 'card', 'text', 'cfg', 'msg', 'atts'], split: ['acct', 'card', 'turn', 'items'], stop: ['acct', 'card'], retry: ['acct', 'card', 'cfg', 'atts'],
  answer: ['acct', 'ask', 'value'], close: ['acct', 'card'], files: ['folder'], dirs: ['folder'], // files, dirs chạy ở tab đầu danh sách
  'acct-add': ['inst'], 'acct-list': [], 'acct-set': ['acct', 'name', 'color'], 'acct-remove': ['acct'], 'acct-login': ['acct', 'kind'],
  'acct-cancel': ['acct'], 'acct-check': ['acct'], view: ['acct', 'view'],
  thumb: ['acct', 'card', 'shot', 'data'], // bản nhỏ của một ảnh, do trang làm từ bản gốc ở `GET /shot/<id>`; `data`: data URL, dạng ở `isThumb` (src/record.js)
  auto: ['cmd', 'mcp'], // công tắc tự cho phép lệnh, công cụ MCP: trang gửi mỗi khi nối vào và mỗi khi đổi; daemon không lưu
  reveal: ['acct', 'card', 'path'], // chỉ ra một file của card trong trình quản lý file của máy, không mở nó; `path`: đúng như ở `changes` hoặc `artifacts` của card. Từ chối: MADE_CODES
  // Kết nối từ thiết bị khác, chỉ nhận ở cổng chính. `remote-nets`: `ok.list` là [{addr, name, kind: 'private'|'lan'}] · `remote-set`: có thêm `addr`, `https`, mỗi cái có thể null, bật thì phải có ít nhất một
  // · `remote-pair`: `ok` có thêm `url` để đưa cho thiết bị và `until` (ms) lúc nó hết hạn · `remote-drop`: gỡ thiết bị `device`, nó mất kết nối ngay
  'remote-nets': [], 'remote-set': ['on'], 'remote-pair': [], 'remote-drop': ['device'],
  peek: ['acct', 'item'], // xem một mục của kho "Đã đóng" mà không mở lại: `ok` có thêm `cards`, mỗi card như `restore.data`, gốc trước; không gì đổi, không phát tin nào
  reopen: ['acct', 'item'], forget: ['acct', 'item'], // kho "Đã đóng": mở lại, xóa hẳn một mục (`item`: id card gốc của nhánh); `forget` với `item` null là dọn hết
};

// Một phần tử của `accounts`: {id, name, color, main, agent: máy có Claude Code để chạy không, auth: true|false|null (đang hỏi lần đầu), email, plan, models: [{id, name}],
// folders, login: null|'claude'|'console' (đang chờ đăng nhập), error}. Daemon luôn gửi cả danh sách khi có gì đổi.
// Mỗi lần trang nối vào, và khi một tab vừa mở: mỗi tab một `desk` rồi một `restore` cho mỗi card đã lưu, cha trước con. Trang gỡ card cũ của bàn khi có
// `desk`. `desk.held` (tùy chọn): {[id card]: câu Claude chưa đọc mà lần dừng trước trả lại}, đã nằm trong nháp ở `view`. `note`: null hoặc một mã trong SAVED_CODES. `restore.data`: card như `pack` + `forPage` của src/record.js; `parent` null là card đầu; `code` (tùy chọn): 'folder-gone', 'folder-own' khi card chỉ còn để xem.
// `restore.at` (tùy chọn): chỗ của card, khi nó vừa được mở lại từ kho "Đã đóng" (lúc dựng cả bàn thì chỗ nằm trong `desk.view`).
// `closed.list`: cả kho "Đã đóng" của tab, mới nhất trước: [{id, name, count, folder: string|null, at: ms}]; gửi sau loạt `restore` và mỗi khi kho đổi. `closed.note` chỉ có ở tin đi sau loạt `restore`: null hoặc mã `closed-…` của SAVED_CODES.
export const FROM_DAEMON = {
  // `welcome` có thêm `page` (ở trên) và `auto`: hai công tắc {cmd, mcp} đang áp dụng, null khi chưa trang nào nói từ lúc bàn không có ai: trang này nói của nó (tin `auto`).
  // Hai trường đó không nằm trong bảng: gặp daemon bản cũ thì tin vẫn phải tới chỗ so `version`, để trang nói ra là lệch bản
  welcome: ['version', 'accounts'], accounts: ['list'], // `welcome` có thêm `ext`: đường dẫn thư mục tiện ích trình duyệt trên máy này (Cài đặt cho chép khi cài tiện ích)
  // Kết nối, trong bản chụp và mỗi khi đổi. `state`: 'off' · 'on' · 'net-gone' (địa chỉ mạng không còn trên máy) · 'port-busy' (cổng từ xa bị chiếm) · 'port-denied' (hệ điều hành không cho mở cổng đó); ba trạng thái sau thì daemon tự thử lại.
  // `devices`: [{id, name, from, at, seen, live}], `from` địa chỉ lúc ghép (null: ghép qua HTTPS; chỉ gửi phía 'local'), `at` lúc ghép, `seen` lần cuối thấy (ms), `live` đang mở bàn. `side`: 'local' hoặc 'remote', trang này vào bằng cổng nào
  remote: ['on', 'addr', 'https', 'port', 'state', 'devices', 'side'],
  pages: ['n'], // số trang đang mở, cả ở máy lẫn từ thiết bị khác; mỗi khi một trang vào hay rời
  ok: ['req'], err: ['req', 'message'], // `err` có thể mang `code` (ATT_CODES): giao diện chọn lời theo mã · `ok` của acct-add có thêm `id`, của acct-list có thêm `list` (tên các instance)
  // `root`, `child`, `restore` có thể mang `by`: trang đã yêu cầu. Chỉ nó xếp chỗ cho card mới và trượt camera tới
  // Việc một trang vừa làm, cho các trang khác; `by`: trang đó, nó đã làm rồi nên không làm lần nữa:
  queued: ['card', 'id', 'text', 'atts'], // câu vừa gõ, Claude chưa đọc tới; `auto` như ở `prompt`
  answered: ['card', 'ask', 'value', 'note'], // quyết định đã được trả lời; `note`: lời ghi do trang đó viết, có thể trống
  gone: ['cards'], // đã đóng: cả nhánh, gốc đứng đầu
  thumb: ['card', 'shot', 'data'], auto: ['cmd', 'mcp'], // bản nhỏ đầu tiên của một ảnh · hai công tắc vừa đổi
  view: ['acct'], // các phần bố cục daemon vừa nhận (`cards`, `notes`, `groups`), không có camera. Trang đã gửi cũng nhận: từ đó nó biết phần nào của mình đã tới, theo đúng thứ tự daemon nhận
  root: ['acct', 'id', 'data', 'cfg'], child: ['id', 'parent', 'data', 'cfg'], // `cfg`: {model, effort, mode, folder} mà daemon giữ cho card; trang theo nó, không theo mặc định của mình
  cfg: ['card', 'cfg'], // `cfg` của card vừa đổi: có trang gửi điều người dùng chọn (`by`), hoặc kế hoạch vừa được duyệt (không có `by`)
  turn: ['card', 'id', 'text', 'atts'], unsent: ['card'], // `atts`: [{name, kind}] file đi kèm, ở `queued` cũng vậy
  shot: ['card', 'id', 'tool'], // một ảnh do công cụ MCP `tool` trả về, tải ở `GET /shot/<id>`; `id` null kèm `code` (SHOT_CODES) là ảnh không hiện được
  // `attach.kind` md, html: `content` là nội dung. image, pdf, video, audio (FILES của src/artifact.js): file card tạo ra, `content` rỗng, `id` là `path`, có thêm `size` (byte)
  // và `at` (lúc sửa, ms); lấy ở `GET /made/<id card>/<path>`, mỗi đoạn của `path` qua encodeURIComponent. Cùng `id` là file đó vừa đổi
  attach: ['card', 'id', 'kind', 'title', 'content', 'path'], list: ['card', 'id', 'title', 'items'],
  update: ['card', 'patch'], log: ['card', 'line'], stream: ['card', 'text'],
  ask: ['acct', 'ask', 'card', 'kind', 'data'], // `again`: đang mở từ trước lúc trang này vào, lịch sử của card đã có nó
  usage: ['card', 'context'],
  status: ['acct', 'auth', 'limits', 'queue'], desk: ['acct', 'view', 'note'], restore: ['acct', 'id', 'parent', 'data'], closed: ['acct', 'list'], files: ['folder', 'list'], dirs: ['folder', 'path', 'home', 'list'],
};

// File đính kèm: `POST /blob`, thân là byte thô, header `dp-acct` (id tab) và `dp-name` (tên file, encodeURIComponent) → {id, kind, size}.
// Ảnh, PDF, chữ (Claude đọc thẳng trong câu): cỡ mỗi file · số file mỗi câu, gồm cả loại khác · tổng cỡ mỗi câu.
export const MAX_FILE = 5 * 1024 * 1024, MAX_ATTS = 10, MAX_ATTS_SIZE = 20 * 1024 * 1024;
// Loại khác (daemon ghi ra đĩa, Claude mở bằng công cụ, chỉ card có thư mục): cỡ mỗi file · tổng cỡ của một card.
export const MAX_OTHER = 50 * 1024 * 1024, MAX_CARD = 200 * 1024 * 1024;
// Mã lỗi ở `/blob`: ảnh, PDF, chữ quá 5 MB · quá 50 MB · file trống · kho đầy · không ghi được ra đĩa · trang chưa nối · tab không còn. Ở câu hỏi: quá số file ·
// quá tổng cỡ · card quá tổng cỡ loại khác · card không có thư mục nên không nhận loại khác · file hết hạn, đã dùng hoặc không phải của tab này.
export const ATT_CODES = ['att-too-big', 'att-huge', 'att-empty', 'att-full', 'att-disk', 'att-offline', 'att-tab', 'att-many', 'att-sum', 'att-card', 'att-folder', 'att-gone'];

// Ảnh công cụ trả về, cỡ mỗi ảnh như MAX_FILE: số ảnh mỗi lượt · ký tự của một bản nhỏ. Mã: quá 5 MB hoặc 40 triệu điểm ảnh · không phải PNG, JPEG, GIF, WebP · quá số ảnh.
export const MAX_SHOTS = 12, MAX_THUMB = 64 * 1024, SHOT_CODES = ['shot-big', 'shot-bad', 'shot-many'];

// File card tạo ra để xem trong app: số sản phẩm loại file mỗi card; quá thì chỉ nằm trong `changes`, nơi dòng không so được từng dòng (`hidden`) và file còn đó có thêm
// `kind` (một loại của FILES, hoặc 'other'), `size`, `at`. Mã từ chối `reveal`: không phải file của card (hoặc đã trỏ ra ngoài thư mục, hoặc card không còn) · file hay thư mục không còn · máy không mở được trình quản lý file.
export const MAX_MADE = 12, MADE_CODES = ['made-none', 'made-gone', 'made-open'];

// `closed-…`: cùng chuyện đó với file kho "Đã đóng", nằm ở `closed.note` để không che mã của bàn.
// Bản lưu của bàn: file hỏng · do bản DeskPocket mới hơn ghi (cả hai được để sang bên) · không đọc được nên không ghi đè. `view` bị từ chối: quá cỡ · sai hình dạng.
export const SAVED_CODES = ['corrupt', 'newer', 'unread', 'closed-corrupt', 'closed-newer', 'closed-unread'], VIEW_CODES = ['view-too-big', 'view-bad'];

// Card không chạy tiếp như cũ được: thư mục làm việc không còn (từ chối câu, hoặc `restore.code`) · Claude Code đã dọn session cũ (nằm ở `error` của card và của lượt).
// Từ chối `reopen`: `closed-gone`: mục không còn trong kho · `closed-busy`: tiến trình cũ của nhánh chưa thoát · `closed-stay`: dựng lại hỏng, mục còn trong kho.
// Từ chối `peek`: `closed-gone` như trên · `closed-huge`: cắt lịch sử cũ rồi mà vẫn quá lớn để gửi một lần; mở lại thì vẫn được.
// Từ chối `close`, card ở lại bàn: `closed-shut`: kho không ghi được trong lần chạy này · `closed-big`: nhánh lớn hơn file kho · `closed-stuck`: có card không gói được.
// `folder-own`: thư mục nằm trong chỗ cất dữ liệu của DeskPocket (từ chối câu, hoặc `restore.code`).
export const CARD_CODES = ['folder-gone', 'folder-own', 'session-gone', 'closed-gone', 'closed-busy', 'closed-stay', 'closed-shut', 'closed-big', 'closed-stuck', 'closed-huge'];

const MAGIC = [['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]], ['image/jpeg', [0xff, 0xd8, 0xff]], ['image/gif', [0x47, 0x49, 0x46, 0x38]], ['application/pdf', [0x25, 0x50, 0x44, 0x46, 0x2d]]];
// Loại file theo nội dung, không theo tên hay Content-Type: {kind: 'image'|'pdf'|'text'|'other', mime}; file trống thì null. `bytes`: cả file.
export function fileKind(bytes) {
  const at = (sig, from = 0) => sig.every((b, i) => bytes[from + i] === b);
  const mime = MAGIC.find(([, sig]) => at(sig))?.[0] ?? (at([0x52, 0x49, 0x46, 0x46]) && at([0x57, 0x45, 0x42, 0x50], 8) ? 'image/webp' : null);
  if (mime) return { kind: mime === 'application/pdf' ? 'pdf' : 'image', mime };
  if (!bytes.length) return null;
  const other = { kind: 'other', mime: 'application/octet-stream' };
  if (bytes.includes(0)) return other; // chữ thì không có byte 0
  try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return other; }
  return { kind: 'text', mime: 'text/plain' };
}

// Trả lỗi ngắn (tiếng Việt) hoặc null nếu tin hợp lệ.
export function check(table, msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return 'Tin phải là một object';
  if (typeof msg.t !== 'string' || !Object.hasOwn(table, msg.t)) return `Loại tin lạ: ${msg.t}`;
  for (const f of table[msg.t]) if (msg[f] === undefined) return `Tin ${msg.t} thiếu trường ${f}`;
  if (table === FROM_UI && !Number.isInteger(msg.req)) return `Tin ${msg.t} thiếu trường req`;
  return null;
}

// Các trường card mà `update` được đổi; khóa khác bị bỏ. `noMcp`: tên các máy chủ MCP không nối được ở lượt này, null khi đã nối lại; không lưu.
export const CARD_FIELDS = ['type', 'status', 'busy', 'title', 'summary', 'body', 'text', 'meta', 'todos', 'error', 'next', 'context', 'ref', 'changes', 'noMcp'];

export function cleanPatch(patch) {
  const out = {};
  if (patch && typeof patch === 'object') for (const k of Object.keys(patch)) if (CARD_FIELDS.includes(k)) out[k] = patch[k];
  return out;
}
