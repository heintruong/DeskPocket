# Tab là một instance Claude · Plan ngắn

Ngày: 2026-12-23 · Trạng thái: **chủ dự án chốt trong chat 23/12, đang làm** trên nhánh `feat/tai-khoan` (commit thứ hai, sau `28f40b9`).

Nối tiếp [plan tài khoản](2026-12-23-tai-khoan.md). Giữ nguyên: mỗi tab một tài khoản, một bàn riêng; cầu nối, bàn riêng, model thật. Chỉ đổi **đăng nhập của tab cất ở đâu** và **vòng đời của tab**.

## Luật (chủ dự án chốt)

1. **Tab là một instance Claude Code**: `claude` (đăng nhập mặc định của máy, `~/.claude`) hoặc `claude-<tên>` với thư mục cấu hình `~/.claude-<tên>`. Terminal dùng chung được: `alias claude-worker='CLAUDE_CONFIG_DIR=~/.claude-worker claude'`. DeskPocket không còn tạo thư mục trong `~/.deskpocket/accounts/`.
2. **Instance gắn với một tài khoản.** Không có nút Đăng xuất ở tab nào. Đăng nhập (gói Claude hoặc Console, như hiện nay) chỉ hiện khi instance chưa đăng nhập hoặc mất đăng nhập. Cần tài khoản khác thì tạo instance khác.
3. **`+`** cho chọn một instance có sẵn chưa mở thành tab (`claude` và các thư mục `~/.claude-*`), hoặc gõ tên để **tạo instance mới**. Instance đã đăng nhập thì tab dùng được ngay.
4. **Đóng tab** thay cho "Xóa tài khoản này": bỏ tab và card của nó, **không đăng xuất, không xóa gì trên đĩa**. Mở lại sau bằng `+`. Luôn còn ít nhất một tab. Tab còn card đang chạy thì chưa đóng được (như hiện nay).
5. **Mỗi instance chỉ mở ở một tab.** Không tách tab khỏi tài khoản.
6. DeskPocket **không xóa instance**. Muốn bỏ hẳn thì người dùng tự xóa thư mục.

**Không làm:** nhiều tab chung một tài khoản; module tài khoản riêng; instance nằm ngoài quy ước `~/.claude-<tên>`; ép đăng nhập lại phải đúng tài khoản cũ (DeskPocket không đăng xuất được nên chỉ đổi được qua terminal); chuyển dữ liệu từ `~/.deskpocket/accounts/<id>` kiểu cũ (chủ dự án không còn tab nào kiểu đó).

## Thiết kế

- **Id tài khoản = tên instance.** Hợp lệ: `/^claude(-[a-z0-9]+)*$/`, dài tối đa 40. Kiểm cả khi đọc từ file, vì id thành đường dẫn `path.join(home, '.' + id)`. `claude`: **không** đặt `CLAUDE_CONFIG_DIR` (đặt về `~/.claude` làm mất đăng nhập); còn lại đặt `CLAUDE_CONFIG_DIR` và bỏ biến đăng nhập của máy như `envFor` hiện nay.
- **`accounts.json`** `{version: 2, list: [{id, name, color}]}`: chỉ là danh sách tab đang mở. Bản 1: `main` thành `claude`, dòng khác bỏ. Rỗng thì bắt đầu với `claude` "Cá nhân".
- **Id card:** `claude` không tiền tố, còn lại `<id>-`.
- **`main: boolean`** trong danh sách giữ nghĩa "instance mặc định của máy" (`id === 'claude'`), chỉ để giao diện ghi chú.
- **Hợp đồng bản 4** (`src/wire.js`):
  - `acct-add {inst}`: mở tab cho instance `inst`; chưa có thư mục thì tạo (`0700`). Từ chối: tên sai, đã mở, đã đủ 8. `ok` mang `id`.
  - `acct-list {}`: `ok` mang `list`: tên các instance có trên đĩa mà chưa mở (`claude` nếu chưa mở, và các thư mục `~/.claude-*` tên hợp lệ; không đi theo symlink ra ngoài thư mục nhà).
  - `acct-remove {acct}`: đóng tab. Từ chối: tab cuối cùng, còn lượt chưa thoát. Không gọi `claude auth logout`, không `rm`.
  - Bỏ `acct-logout`.
- **`files`, `dirs`** chạy ở tab đầu tiên trong danh sách (không còn chắc có `main`).
- **Giao diện:** mọi chỗ đang về `'main'` (bàn mặc định, bàn bị xóa, `settings.desk` lạ) thì về **tab đầu danh sách**. `backend.desks`: `add(inst)`, thêm `instances() → Promise<string[]>`, bỏ `logout`. `+` mở một menu (kiểu `.menu` có sẵn): các instance chưa mở, rồi ô gõ "Tạo instance mới" có sẵn tiền tố `claude-`. Tên tab mặc định: "Cá nhân" cho `claude`, còn lại là phần sau `claude-` viết hoa chữ đầu. Trang Tài khoản: bỏ Đăng xuất; có dòng nhỏ ghi instance và thư mục của nó (`claude-worker` · `~/.claude-worker`); "Xóa tài khoản này" thành **Đóng tab này**, hỏi lại: "Đóng tab này? Card trong tab sẽ mất. Đăng nhập của instance giữ nguyên." với **Thôi** và **Đóng**; ẩn khi chỉ còn một tab.

## Việc

- [x] **1. Daemon:** `daemon/accounts.js` (id, `envFor`, đọc bản 1 và 2, `acct-add {inst}`, `acct-list`, `acct-remove` không đăng xuất không xóa, bỏ `acct-logout` và thư mục `accounts/`), `daemon/server.js` (`files`/`dirs` ở tab đầu, `ok` mang `list`), `src/wire.js` bản 4. Test: tên sai (`../x`, `claude/../x`, `Claude-A`, `claude-`, mảng) không tạo gì ngoài thư mục nhà giả; mở instance có sẵn không ghi đè gì trong đó; đóng tab không gọi `spawn` và thư mục còn nguyên; không đóng được tab cuối; `acct-list` không liệt kê instance đang mở, file `.claude.json`, tên sai; đọc `accounts.json` bản 1.
  - Kết quả: xong, `node --test daemon/` qua 168/168. Khác plan: `createAccounts` nhận `home` (mặc định `os.homedir()`), `dir` mặc định `<home>/.deskpocket`; `~/.<id>` là file hay symlink thì `acct-add` từ chối; lúc khởi động, tab có instance đã mất khỏi đĩa (hoặc thành symlink) thì bỏ khỏi danh sách chứ không tạo lại; thứ tự tab theo file, không ép `claude` lên đầu; thư mục `~/.deskpocket/accounts/` cũ nếu còn thì để nguyên, không đọc không xóa.
- [x] **2. Cầu nối và mock:** `src/bridge.js`, `src/mock.js`, `scripts/bridge-test.mjs`.
  - Kết quả: xong, `scripts/bridge-test.mjs` qua. Mock: `claude` "Cá nhân" (đã đăng nhập), `claude-worker` "Worker" (chưa); `instances()` trả `claude-personal` (đã đăng nhập) và `claude-work`; tab đã đóng mở lại vẫn giữ đăng nhập.
- [x] **3. Giao diện:** `src/app.js`, `src/desks.js`, `src/panel.js`, `index.html`, `scripts/desks-test.mjs`. Thử với `?mock` ở sáng và tối.
  - Kết quả: xong, đã thử với `?mock` ở sáng và tối, console không lỗi. Khác plan: menu `+` nằm ở `addMenu` trong `src/controls.js` (HTML và luật tên là hàm thuần `addMenuHtml`, `newInstance` trong `src/desks.js`); đóng tab đang xem thì về **tab bên trái nó** (không có thì tab đầu), bàn đã lưu không còn là tab thì về tab đầu; `src/look.js` đổi cài đặt đã lưu `desk: 'main'` và `desks.main` thành `claude`; dòng nhắc trùng tài khoản đổi lời (không còn Đăng xuất để nhắc tới); thông báo nhanh nổi trên menu (`#toast` z-index 41).
- [x] **4. Tài liệu:** `ARCHITECTURE.md` (mục 2, 6, 7), `UI-SPEC.md` (mục 4, 6), `AGENTS.md`, `README.md`, và ghi chú đầu [plan tài khoản](2026-12-23-tai-khoan.md) rằng luật 3 và phần xóa, đăng xuất đã được plan này thay.
  - Kết quả: session phụ bị auto mode chặn lệnh sửa tài liệu, nên phiên chính sửa: `ARCHITECTURE.md`, `UI-SPEC.md`, `AGENTS.md`, `README.md` và ghi chú đầu plan tài khoản.
- [x] **5. Phiên chính:** chạy hết bài kiểm tra, daemon thật với Haiku, review độc lập.
  - Kết quả (23/12): 168 test daemon và 8 script qua. Daemon thật: `accounts.json` bản 1 tự chuyển `main` thành `claude`, tab đầu vẫn đăng nhập, Haiku trả lời một câu, menu `+` hiện ô tạo instance (máy chưa có `~/.claude-*` nào), trang Tài khoản không còn Đăng xuất, nút Đóng tab ẩn vì chỉ có một tab. Chưa tạo instance thật nào: chờ chủ dự án tự tạo và đăng nhập.
  - Review độc lập: không có lỗi Nghiêm trọng hay Lớn. Đã sửa: hai ca test chập chờn (đếm cả thư mục tạm chung của máy); tab `claude` bỏ `CLAUDE_CONFIG_DIR` kể cả khi daemon được chạy với biến đó; `acct-list` chỉ mời thư mục Claude Code đã dùng (có `.claude.json` hoặc `projects`), vì công cụ khác cũng đặt thư mục `~/.claude-<tên>`; đóng tab không còn xóa mặc định (model, chế độ, thư mục) của bàn đó, mở lại là dùng tiếp.
