// Hợp đồng trình duyệt ↔ daemon. Module thuần: trình duyệt và daemon cùng import.
// Mô tả đường truyền: docs/ARCHITECTURE.md mục 6.
export const VERSION = 32; // 32: `welcome.app.sandbox` (trang cũ không nhắc rằng máy Linux thiếu sandbox); 31: bản cài và cập nhật từ giao diện: tin `agent-get`, `update-get`, `update-later`, `update-go`, `autostart`, `agent`, `release`, mã GET_CODES (trang cũ không biết `agent`, `release` nên không hỏi cập nhật và không nói đang tải Claude Code); 30: tin `quit`, `quitting` (trang cũ không biết `quitting` nên báo mất kết nối khi DeskPocket được tắt); 29: dọn bản riêng: tin `own-list`, `own-drop`, `own-clear`, `own-reveal`, `owns`, `locked`, mã `apart-rest` và OWN_CODES, `err` có thể có `files`; 28: tin `watch` và mã `stalled` (trang cũ không biết tin này nên card tự ngắt, tự nhắc mà không nói gì); 27: tin `notify`, và đóng hết trang thì việc chạy tiếp, `auto` giữ nguyên (trang cũ không gửi `notify` nên daemon không báo được gì khi vắng, và còn nói điều ngược lại ở Cài đặt); 26: mã `deny-unread-local`, `deny-unread-user` (trang cũ không biết hai mã này nên card im lặng khi luật cấm không đọc được); 25: gộp hai dãy số. Từ nhánh `dien-thoai`: nhiều trang cùng lúc (mọi `POST` mang header `dp-page`, bố cục gửi từng phần, việc làm ở một trang tới mọi trang), Kết nối (`remote-…`, `pages-full` có `max`), `cfg` (cấu hình card do daemon giữ; `pick` nay mang phần vừa đổi và tới mọi trang), `peek`; bỏ `bye`, `status`, `split.cfg`. Từ `main`: 24: tin `bring` (đưa bản riêng về: daemon cũ không biết tin này) và trường `bring` của card; 23: `lessSkills` của card (skill của dự án và skill riêng cũng qua phép lọc); 22: `skipped`, `noSkills` của card, mã `deny-big` và `deny-big-apart` (luật cấm của dự án, plugin cá nhân); 21: tin `pick` (trang cũ không gửi nên chip vừa đổi mất khi tải lại trang); 20: `cfg.apart` (bản riêng): daemon cũ bỏ qua nó thì Claude sửa thẳng vào thư mục chính; 18: `term-list`, `term-open` và `origin` của card; 17: tin `compact` (trang cũ không biết tin này nên lượt `/compact` trống trơn). Trang và daemon lệch bản thì trang cũ phải tải lại

// Mỗi trang đang mở bàn có một mã `page`, daemon cho nó trong `welcome`. `POST /msg` và `POST /blob` mang mã đó ở header `dp-page`. Quá số trang thì `/events` trả 503.
// Từ chối `POST /msg` (409): đã đủ trang nên trang này chưa vào được · trang này không còn nối.
// `pages-full` có thêm `max`, trần đang chạm: `MAX_PAGES` là của cả bàn; `MAX_TABS` là của một thiết bị ở một cửa, vì trình duyệt chỉ mở 6 kết nối tới một địa chỉ, đủ 6 trang thì mọi `POST` treo.
export const MAX_PAGES = 8, MAX_TABS = 5, PAGE_CODES = ['pages-full', 'page-gone'];

// Thiết bị ghép được cùng lúc. Từ chối các tin `remote-…`: địa chỉ không nhận · mạng không mã hóa · cổng từ xa đang bận · hệ điều hành không cho mở cổng đó · tin tới từ cổng từ xa · đủ thiết bị · chưa bật, hoặc cửa chưa mở được
// nên chưa có đường dẫn ghép · đã áp dụng nhưng không ghi được file, nên khởi động lại là mất.
export const MAX_DEVICES = 5, REMOTE_CODES = ['remote-bad', 'remote-plain', 'remote-port', 'remote-denied', 'remote-local', 'remote-full', 'remote-off', 'remote-save'];

// Tải Claude Code hay bản mới (`agent`, `release`), đổi bản, tự chạy. `get-…`: mạng · máy chủ không có file đó · mã băm không khớp · không bung được · đĩa đầy · không ghi được.
// `up-…`: app chưa có khóa để kiểm chữ ký · chữ ký thiếu hay sai · số bản trong gói khác · không có gì để cập nhật. `start-…`: bản này không tự chạy được · đường dẫn quá dài · hệ điều hành không cho ghi.
export const GET_CODES = ['get-net', 'get-none', 'get-sum', 'get-unpack', 'get-full', 'get-disk', 'up-key', 'up-sig', 'up-version', 'up-none', 'start-none', 'start-long', 'start-fail', 'remove-none'];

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
  bring: ['acct', 'card'], // đưa kết quả của bản riêng về thư mục chính; thêm `stop: true` là thôi chờ. `ok` nghĩa là đã nhận, kết quả tới ở trường `bring` của card
  pick: ['acct', 'card', 'cfg'], // người dùng vừa đổi chip cấu hình của card; `cfg`: phần vừa đổi. Của card từ đây, nên được lưu và tới mọi trang (tin `cfg`); không đụng lần đang chạy; `cfg.folder` bị bỏ qua
  answer: ['acct', 'ask', 'value'], close: ['acct', 'card'], files: ['folder'], dirs: ['folder'], // files, dirs chạy ở tab đầu danh sách
  'acct-add': ['inst'], 'acct-list': [], 'acct-set': ['acct', 'name', 'color'], 'acct-remove': ['acct'], 'acct-login': ['acct', 'kind'],
  'acct-cancel': ['acct'], 'acct-check': ['acct'], view: ['acct', 'view'],
  thumb: ['acct', 'card', 'shot', 'data'], // bản nhỏ của một ảnh, do trang làm từ bản gốc ở `GET /shot/<id>`; `data`: data URL, dạng ở `isThumb` (src/record.js)
  auto: ['cmd', 'mcp'], // công tắc tự cho phép lệnh, công cụ MCP: trang gửi mỗi khi nối vào và mỗi khi đổi; daemon không lưu
  // cài đặt thông báo, để daemon báo thay khi không còn trang nào: {on, kinds: {need, error, done}, say: {need, error, done}}, `say` là tiêu đề của từng loại (1…40 ký tự), do trang chọn. Gửi khi nối vào và mỗi khi đổi,
  // tin sau cùng thắng, daemon không lưu. Chỉ nhận ở cổng chính (`remote-local`): thông báo hiện trên máy đó
  notify: ['on', 'kinds', 'say'],
  reveal: ['acct', 'card', 'path'], // chỉ ra một file của card trong trình quản lý file của máy, không mở nó; `path`: đúng như ở `changes` hoặc `artifacts` của card. Từ chối: MADE_CODES
  // Kết nối từ thiết bị khác, chỉ nhận ở cổng chính. `remote-nets`: `ok.list` là [{addr, name, kind: 'private'|'lan'}] · `remote-set`: có thêm `addr`, `https`, mỗi cái có thể null, bật thì phải có ít nhất một
  // · `remote-pair`: `ok` có thêm `url` để đưa cho thiết bị và `until` (ms) lúc nó hết hạn · `remote-drop`: gỡ thiết bị `device`, nó mất kết nối ngay
  'remote-nets': [], 'remote-set': ['on'], 'remote-pair': [], 'remote-drop': ['device'],
  peek: ['acct', 'item'], // xem một mục của kho "Đã đóng" mà không mở lại: `ok` có thêm `cards`, mỗi card như `restore.data`, gốc trước; không gì đổi, không phát tin nào
  'term-list': ['acct'], 'term-open': ['acct', 'session', 'cfg'], // phiên Claude Code ở terminal: hỏi danh sách · tách phiên `session` thành một card (một `restore`, rồi `ok` có `id` của card)
  reopen: ['acct', 'item'], forget: ['acct', 'item'], // kho "Đã đóng": mở lại, xóa hẳn một mục (`item`: id card gốc của nhánh); `forget` với `item` null là dọn hết
  // Bản riêng của cả máy, không theo tab. `own`: tên bản riêng, như ở danh sách.
  // `own-list`: `ok.list` là [{own, repo: thư mục gốc hoặc null, branch hoặc null, at: lúc tạo (ms), state: 'ok'|'rest' (đã xóa dở)|'lost' (repo gốc không còn ở đó)|'gone' (chỉ còn chỗ giữ bản cũ)|'aside' (Windows: một chương trình đang giữ nên nó nằm tạm ở `.xoa-<own>`), left: số file chưa đưa về, -1 là không đếm được,
  // hidden: {files, more} file bị git bỏ qua nên xóa là mất, repos: {files, more} repo git độc lập nằm trong những chỗ bị bỏ qua đó, mất cùng lịch sử của nó, cut: chưa xem hết bên trong, seen: mã của hai danh sách đó, nested: {files, more} repo git nằm bên trong, old: null hoặc {times, size, at} bản cũ đang giữ, no: mã vì sao không xét được,
  // desk: [{acct, id, title}] card trên bàn đang dùng, closed: số mục "Đã đóng" đang dùng, away: có card ở tab đang đóng, hay không biết chắc}]
  // `own-drop`: xóa; `seen` như trang đã hiện, `ok.id` là nhánh còn lại (không có: nhánh đã gộp nên xóa luôn), `ok.also` (tùy chọn) là nhánh mới giữ những commit không còn ở nhánh nào của nó · `own-clear`: xóa chỗ giữ bản cũ; `times`, `size` như trang đã hiện · `own-reveal`: mở trong trình quản lý file, `old` true là chỗ giữ bản cũ
  'own-list': [], 'own-drop': ['own', 'seen'], 'own-clear': ['own', 'times', 'size'], 'own-reveal': ['own', 'old'],
  quit: [], // tắt daemon như Ctrl+C, chỉ nhận ở cổng chính (`remote-local`). `ok` tới trước, rồi mọi trang nhận `quitting`
  // Bản cài, cập nhật, tự chạy lúc đăng nhập máy: chỉ nhận ở cổng chính (`remote-local`). Từ chối: GET_CODES.
  // `agent-get`: thử tải lại Claude Code · `update-get`: tải bản mới mà tin `release` đang nói; không có việc chạy thì tải xong là đổi bản luôn · `update-later`: 24 giờ không nhắc bản đó
  // · `update-go`: đổi sang bản đã tải xong, `now` true là dừng việc đang chạy, false là chờ xong việc · `autostart`: `on` true, false, hay null là chỉ hỏi; `ok.on` là trạng thái thật của máy
  'agent-get': [], 'update-get': [], 'update-later': [], 'update-go': ['now'], autostart: ['on'],
  // Gỡ khỏi máy, chỉ ở bản cài, cùng cổng như trên. `remove-info`: `ok.list` là [{app, claude, desk}] số byte · `remove`: `claude`, `desk` true là xóa cả Claude Code đã tải, cả ~/.deskpocket. Bản riêng thì trang xóa trước bằng `own-drop`, `own-clear`
  'remove-info': [], remove: ['claude', 'desk'],
  'closed-texts': ['acct'], // chữ để tìm trong kho "Đã đóng", trang hỏi khi mở chỗ tìm; trả lời ở `ok.list`: [{id, texts: [string]}]
};

// Một phần tử của `accounts`: {id, name, color, main, agent: máy có Claude Code để chạy không, auth: true|false|null (đang hỏi lần đầu), email, plan, models: [{id, name}],
// folders, limits, login: null|'claude'|'console' (đang chờ đăng nhập), error}. Daemon luôn gửi cả danh sách khi có gì đổi.
// `limits`: mức dùng gói. null: chưa biết · {at: lúc đo (ms), windows: [{kind: 'five_hour'|'seven_day'|'model' (tuần, riêng một model)|'other', name: tên model hoặc null,
// used: 0…100, resets: lúc đặt lại (ms) hoặc null, hit: đã hết}]}; `windows` trống: Claude không báo giới hạn gói cho tài khoản này. Lời và ngưỡng: `usageOf` của src/desks.js.
// Mỗi lần trang nối vào, và khi một tab vừa mở: mỗi tab một `desk` rồi một `restore` cho mỗi card đã lưu, cha trước con. Trang gỡ card cũ của bàn khi có
// `desk`. `desk.held` (tùy chọn): {[id card]: câu Claude chưa đọc mà lần dừng trước trả lại}, đã nằm trong nháp ở `view`. `note`: null hoặc một mã trong SAVED_CODES. `restore.data`: card như `pack` + `forPage` của src/record.js; `parent` null là card đầu; `code` (tùy chọn): 'folder-gone', 'folder-own' khi card chỉ còn để xem.
// `restore.at` (tùy chọn): chỗ của card, khi nó vừa được mở lại từ kho "Đã đóng" (lúc dựng cả bàn thì chỗ nằm trong `desk.view`).
// `closed.list`: cả kho "Đã đóng" của tab, mới nhất trước: [{id, name, count, folder: string|null, at: ms}]; gửi sau loạt `restore` và mỗi khi kho đổi. `closed.note` chỉ có ở tin đi sau loạt `restore`: null hoặc mã `closed-…` của SAVED_CODES.
export const FROM_DAEMON = {
  // `welcome` có thêm `page` (ở trên) và `auto`: hai công tắc {cmd, mcp} đang áp dụng, còn nguyên cả khi trước đó không còn trang nào; null khi chưa trang nào nói từ lúc daemon chạy: trang này nói của nó (tin `auto`).
  // Hai trường đó không nằm trong bảng: gặp daemon bản cũ thì tin vẫn phải tới chỗ so `version`, để trang nói ra là lệch bản
  welcome: ['version', 'accounts'], accounts: ['list'], // `welcome` có thêm `app`: {version, kind: 'clone'|'zip'|'installed', root: thư mục đang chạy, sandbox: 'missing'|'blocked'|null, chỉ có ở Linux} và `ext`: đường dẫn thư mục tiện ích trình duyệt trên máy này (Cài đặt cho chép khi cài tiện ích)
  // Kết nối, trong bản chụp và mỗi khi đổi. `state`: 'off' · 'on' · 'net-gone' (địa chỉ mạng không còn trên máy) · 'port-busy' (cổng từ xa bị chiếm) · 'port-denied' (hệ điều hành không cho mở cổng đó); ba trạng thái sau thì daemon tự thử lại.
  // `devices`: [{id, name, from, at, seen, live}], `from` địa chỉ lúc ghép (null: ghép qua HTTPS; chỉ gửi phía 'local'), `at` lúc ghép, `seen` lần cuối thấy (ms), `live` đang mở bàn. `side`: 'local' hoặc 'remote', trang này vào bằng cổng nào
  remote: ['on', 'addr', 'https', 'port', 'state', 'devices', 'side'],
  pages: ['n'], // số trang đang mở, cả ở máy lẫn từ thiết bị khác; mỗi khi một trang vào hay rời
  ok: ['req'], err: ['req', 'message'], // `err` có thể mang `code` (ATT_CODES): giao diện chọn lời theo mã · `ok` của acct-add có thêm `id`, của acct-list có thêm `list` (tên các instance), của closed-texts cũng vậy ([{id, texts}]), của term-list là `list: [{id, name, folder, at: ms, status: null|'idle'|'busy'|'waiting'}]`, mới nhất trước; `status` null: không mở, hoặc không biết
  // `root`, `child`, `restore` có thể mang `by`: trang đã yêu cầu. Chỉ nó xếp chỗ cho card mới và trượt camera tới
  // Việc một trang vừa làm, cho các trang khác; `by`: trang đó, nó đã làm rồi nên không làm lần nữa:
  queued: ['card', 'id', 'text', 'atts'], // câu vừa gõ, Claude chưa đọc tới; `auto` như ở `prompt`
  answered: ['card', 'ask', 'value', 'note'], // quyết định đã được trả lời; `note`: lời ghi do trang đó viết, có thể trống
  owns: [], // danh sách bản riêng vừa đổi: trang đang hiện nó thì hỏi lại
  locked: ['card', 'code'], // card từ nay chỉ để xem, vì bản riêng của nó vừa bị xóa; `code` như ở `restore`
  quitting: [], // daemon đang tắt vì có người tắt nó (nút Tắt, Ctrl+C): kết nối sắp đóng, không phải mất mạng. `next` (tùy chọn): số bản sắp mở, khi nó tắt để cập nhật · `removed` (tùy chọn): {left: [đường dẫn]} khi nó đang được gỡ khỏi máy, `left` là DeskPocket.app không xóa được
  // Claude Code của bản cài, trong bản chụp và mỗi khi đổi; `state`: 'loading' (có `got`, `total` byte, `total` 0 là chưa biết) · 'failed' (`code` trong GET_CODES) · 'ok'. Bản khác có sẵn nó nên không gửi tin này
  agent: ['state'],
  // Bản mới. `state`: 'none' (thôi báo) · 'new' · 'loading' (`got`, `total`) · 'ready' (tải xong, đang có việc chạy) · 'waiting' (sẽ đổi khi xong việc) · 'failed' (`code`) · 'back' (bản đó không chạy được nên đã quay về). `version`: bản đang nói tới.
  // `move`: đang là bản zip nhẹ, nên đây là lời mời chuyển sang bản chạy nền
  release: ['state', 'move'],
  gone: ['cards'], // đã đóng: cả nhánh, gốc đứng đầu
  thumb: ['card', 'shot', 'data'], auto: ['cmd', 'mcp'], // bản nhỏ đầu tiên của một ảnh · hai công tắc vừa đổi
  view: ['acct'], // các phần bố cục daemon vừa nhận (`cards`, `notes`, `groups`), không có camera. Trang đã gửi cũng nhận: từ đó nó biết phần nào của mình đã tới, theo đúng thứ tự daemon nhận
  root: ['acct', 'id', 'data', 'cfg'], child: ['id', 'parent', 'data', 'cfg'], // `cfg`: {model, effort, mode, folder} mà daemon giữ cho card; trang theo nó, không theo mặc định của mình
  cfg: ['card', 'cfg'], // `cfg` của card vừa đổi: có trang gửi điều người dùng chọn (`by`), hoặc kế hoạch vừa được duyệt (không có `by`)
  turn: ['card', 'id', 'text', 'atts'], unsent: ['card'], // `unsent`: câu Claude chưa đọc về lại ô gõ; có thêm `id` thì chỉ câu đó · `atts`: [{name, kind}] file đi kèm, ở `queued` cũng vậy
  shot: ['card', 'id', 'tool'], // một ảnh do công cụ MCP `tool` trả về, tải ở `GET /shot/<id>`; `id` null kèm `code` (SHOT_CODES) là ảnh không hiện được
  // `attach.kind` md, html: `content` là nội dung. image, pdf, video, audio (FILES của src/artifact.js): file card tạo ra, `content` rỗng, `id` là `path`, có thêm `size` (byte)
  // và `at` (lúc sửa, ms); lấy ở `GET /made/<id card>/<path>`, mỗi đoạn của `path` qua encodeURIComponent. Cùng `id` là file đó vừa đổi
  attach: ['card', 'id', 'kind', 'title', 'content', 'path'], list: ['card', 'id', 'title', 'items'],
  compact: ['card', 'state', 'auto'], // ngữ cảnh của lượt đang chạy vừa được nén. `state`: 'done' · 'none' (chưa có gì để nén) · 'failed' (hội thoại còn nguyên); `auto`: Claude Code tự nén, không phải người dùng gõ `/compact`. Đang nén thì `busy` là mã 'compacting'
  // daemon vừa can thiệp vào lượt đang chạy (daemon/watch.js). `code`: 'watch-cut' (một bước đứng im `min` phút nên đã ngắt, Claude làm tiếp; `tool`: công cụ đó, null khi không công cụ nào đang chạy)
  // · 'watch-check' (chạy liên tục `min` phút nên đã nhắc Claude tự kiểm, không ngắt)
  watch: ['card', 'code', 'min'],
  update: ['card', 'patch'], log: ['card', 'line'], stream: ['card', 'text'],
  ask: ['acct', 'ask', 'card', 'kind', 'data'], // `again`: đang mở từ trước lúc trang này vào, lịch sử của card đã có nó
  usage: ['card', 'context'],
  desk: ['acct', 'view', 'note'], restore: ['acct', 'id', 'parent', 'data'], closed: ['acct', 'list'], files: ['folder', 'list'], dirs: ['folder', 'path', 'home', 'list'],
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
// `apart-gone`: như `folder-gone`, của card ở bản riêng. `apart-rest`: bản riêng đã xóa dở · `apart-leaving`: đang được xét để xóa, có thể rồi bị từ chối, nên chỉ câu gửi đúng lúc đó mới nhận mã này.
// Bản riêng (git worktree, daemon/apart.js): `ask` có `cfg.apart: true` thì card chạy ở một bản sao của repo. `root.cfg.folder` khi đó là chỗ của bản sao, và có `data.apart`:
// {from: thư mục người dùng chọn, branch, dirty: số file chưa commit ở đó, không có trong bản sao}; `child` của nó cũng mang `data.apart`. Không tạo được thì từ chối câu:
// tin hỏi sai (`apart` không phải true, hay không có thư mục) · máy không có git đủ mới · không phải repo git · repo chưa có commit · thư mục con chưa từng commit · đường dẫn quá dài (Windows) · repo tự khai chương trình cho git chạy hay nạp thêm file cấu hình · ở ổ mạng, hay trỏ tới đó (Windows) · lỗi khác.
export const APART_CODES = ['apart-bad', 'apart-no-git', 'apart-repo', 'apart-empty', 'apart-sub', 'apart-long', 'apart-program', 'apart-filter', 'apart-config', 'apart-remote', 'apart-volume', 'apart-name', 'apart-fail'];
/**
 * `bring` của card giữ một bản riêng: phần chưa đưa về thư mục chính. `left`: số file, -1 là không đếm được · `going`: đang chờ thư mục, hay đang đưa (không lưu) · `done`: vừa đưa bấy nhiêu file ·
 * `nested`: repo git nằm bên trong có thay đổi, không đưa · `auto`: file cấu hình trong phần đó mà người dùng nên xem (công cụ tự chạy lệnh từ đó, hay `.gitignore`), thứ đáng xem nhất trước · `old`: lần đưa về gần nhất đã thay hay xóa `n` file ở thư mục chính mà bản cũ được giữ, ở thư mục `at` · `no`: vì sao chưa đưa được, một mã ở BRING_CODES hay APART_CODES. `files`: vài tên đầu, `more`: còn bấy nhiêu.
 * @typedef {{left?: number, going?: 'wait'|'now', done?: number, nested?: {files: string[], more: number}, auto?: {files: string[], more: number}, old?: {n: number, at: string}, no?: {code: string, files: string[], more: number}}} Bring
 */
// File cũng đã đổi ở thư mục chính, hay phần đưa về sẽ thay, xóa một file chưa commit ở đó mà không phải DeskPocket đặt vào · file mà git ở thư mục chính bỏ qua (`.env`) nên không lấy lại được · thư mục chính không còn là repo của bản riêng · mốc trong repo đã mất · không ghi được một file, đã trả lại · một lần đưa về dở giữa chừng (có khi vì daemon bị tắt) và chưa trả lại hết, `files[0]` là chỗ giữ bản cũ · một DeskPocket khác có thể đang đưa về cùng repo · lần đưa về trước dở giữa chừng và đã trả lại hết · hai tên chỉ khác hoa thường mà ổ đĩa coi là một · hết chỗ giữ bản cũ, `files[0]` là chỗ đó · file ở thư mục chính có phần mà bộ lọc của git lược đi, nên commit cũng không giữ được.
// Từ chối thẳng tin `bring` thì là mã ở CARD_CODES: `apart-running`: Claude còn làm ở bản riêng đó · `apart-gone`.
export const BRING_CODES = ['apart-clash', 'apart-ignored', 'apart-other', 'apart-mark', 'apart-write', 'apart-half', 'apart-wait', 'apart-back', 'apart-twin', 'apart-full', 'apart-lossy'];

// Từ chối `own-drop`, `own-clear`, ngoài mã ở APART_CODES, BRING_CODES, `apart-gone`, `apart-running`: có thêm file sẽ mất, hay có thêm bản cũ, so với lúc trang hiện · có repo git nằm bên trong · đang gộp, rebase dở · chương trình khác đang mở (Windows) · người dùng đã khóa nó bằng `git worktree lock` · Windows: đang nằm tạm ở `.xoa-…`, xem `aside` · commit bị bỏ lại ở đó thiếu một phần lịch sử nên không giữ được, thử lại cũng vậy · bản đã xóa dở có thứ mới, hay đã đổi từ lúc đó, so với bản đã cất · `git` của lần xóa trước còn đang chạy · phần ghi nhận của lần xóa đó bị mất hay hỏng, phải gỡ tay. Ba mã sau chỉ có ở bản đã xóa dở. Ngoài chúng, `apart-rest` và `apart-aside`, từ chối là bản riêng vẫn như trước lúc bấm.
// `err.files`: {files: vài tên đầu, more}.
export const OWN_CODES = ['apart-more', 'apart-nested', 'apart-mid', 'apart-held', 'apart-locked', 'apart-aside', 'apart-torn', 'apart-new', 'apart-busy', 'apart-book'];

// Từ chối `term-open`, `term-list`: `term-gone`: không còn phiên đó · `term-empty`: chưa có câu nào xong để hiện · `term-fail`: không đọc được.
// `compact-none`: `/compact` ở chỗ chưa có cuộc trò chuyện nào để nén · `compact-files`: `/compact` kèm file.
// `deny-big`: dự án và người dùng khai quá nhiều luật cấm để đưa vào Claude Code nên lượt không chạy (nằm ở `error` như `session-gone`). `deny-big-apart`: ở thư mục gốc thì vừa, ở bản riêng thì không, vì mỗi luật phải chặn ở cả hai chỗ.
// `desk-command`: `/clear`, `/rewind` hay tên khác của chúng (`ownCommand` trong src/turns.js): bàn lo, không gửi tới Claude Code.
// `stalled`: treo lần nữa sau khi daemon đã cứu đủ số lần, nên đã dừng (nằm ở `error` như `session-gone`).
export const WATCH_CODES = ['watch-cut', 'watch-check'];
export const CARD_CODES = ['folder-gone', 'apart-gone', 'apart-rest', 'apart-leaving', 'apart-running', 'folder-own', 'session-gone', 'closed-gone', 'closed-busy', 'closed-stay', 'closed-shut', 'closed-big', 'closed-stuck', 'closed-huge', 'term-gone', 'term-empty', 'term-fail', 'compact-none', 'compact-files', 'desk-command', 'deny-big', 'deny-big-apart', 'stalled'];
// Câu là lệnh nén ngữ cảnh của Claude Code, có thể kèm lời dặn.
export const COMPACT = /^\/compact(\s|$)/;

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

const NEWS = ['need', 'error', 'done'], each = (o, ok) => !!o && typeof o === 'object' && Object.keys(o).length === NEWS.length && NEWS.every(k => Object.hasOwn(o, k) && ok(o[k]));
const goodNotify = ({ on, kinds, say }) => typeof on === 'boolean' && each(kinds, v => typeof v === 'boolean') && each(say, v => typeof v === 'string' && v.length <= 40 && !!v.trim());

// Trả lỗi ngắn (tiếng Việt) hoặc null nếu tin hợp lệ.
export function check(table, msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return 'Tin phải là một object';
  if (typeof msg.t !== 'string' || !Object.hasOwn(table, msg.t)) return `Loại tin lạ: ${msg.t}`;
  for (const f of table[msg.t]) if (msg[f] === undefined) return `Tin ${msg.t} thiếu trường ${f}`;
  if (table === FROM_UI && !Number.isInteger(msg.req)) return `Tin ${msg.t} thiếu trường req`;
  if (table === FROM_UI && msg.t === 'notify' && !goodNotify(msg)) return 'Tin notify sai dạng';
  if (table === FROM_UI && msg.t === 'remove' && !(typeof msg.claude === 'boolean' && typeof msg.desk === 'boolean')) return 'Tin remove sai dạng'; // không đoán thứ bị xóa
  return null;
}

// Các trường card mà `update` được đổi; khóa khác bị bỏ. `noMcp`: tên các máy chủ MCP không nối được ở lượt này, null khi đã nối lại; không lưu.
// `noSkills`: tên các skill, lệnh bị bỏ: không đọc chắc được phần tác giả tự giới hạn, hoặc skill của dự án trỏ ra ngoài, quá lớn, không đọc được. `lessSkills`: `[{name, keys}]`, skill, lệnh vẫn dùng được nhưng mất các khai báo `keys` ở phần đầu
// (`*`: có phần viết theo cách daemon không đọc ra tên). Cả hai: của dự án, riêng của người dùng và của plugin; nói một lần cho mỗi bản của skill hay plugin, lượt sau là null; không lưu.
// `skipped`: phần cấu hình không nạp được ở lượt này, mỗi thứ một mã trong SKIP_CODES, null khi đã nạp đủ; không lưu.
export const CARD_FIELDS = ['type', 'status', 'busy', 'title', 'summary', 'body', 'text', 'meta', 'todos', 'error', 'next', 'context', 'ref', 'changes', 'noMcp', 'skipped', 'noSkills', 'lessSkills', 'apart', 'bring'];
// `deny-unread`: `.claude/settings.json` của dự án không đọc được nên lượt chạy không có luật cấm của nó · `deny-unread-local`: `.claude/settings.local.json`, ở thư mục làm việc hay ở gốc repo · `deny-unread-user`: `settings.json` của người dùng, trong thư mục cấu hình của tab · `plugins-off`: Claude Code chỉ khởi động được khi không có plugin cá nhân.
export const SKIP_CODES = ['deny-unread', 'deny-unread-local', 'deny-unread-user', 'plugins-off'];

export function cleanPatch(patch) {
  const out = {};
  if (patch && typeof patch === 'object') for (const k of Object.keys(patch)) if (CARD_FIELDS.includes(k)) out[k] = patch[k];
  return out;
}
