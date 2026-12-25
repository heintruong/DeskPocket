# DeskPocket

[English](README.md) · Tiếng Việt

Một "bàn làm việc" để làm việc với Claude bằng **card trên canvas** thay cho khung chat. Mỗi card là một việc với khung chat đầy đủ bên trong; tài liệu, thành quả và nhánh mới là các card nối thêm, có nhân vật pixel làm việc trên từng card. Xin quyền, câu hỏi lựa chọn, kế hoạch và bước tiếp theo nằm ngay trên card. Dùng cho mọi việc với Claude (hỏi đáp, lên kế hoạch, sửa file…); lấy task từ devlog chỉ là một kịch bản.

> Trạng thái: **đã nối Claude thật**, chạy local. Đã có: hỏi đáp chữ chạy dần, log tool, todo, xin quyền trên card, Dừng, Thử lại, chọn thư mục làm việc, nhiều lượt trong một card, rẽ nhánh, plan mode, câu hỏi lựa chọn, tài liệu và Thành quả tự ra bàn, danh sách việc để tách từng dòng thành card riêng, đính kèm file (ảnh, PDF, chữ; loại khác khi card có thư mục), thông báo hệ thống khi bạn ở tab hoặc cửa sổ khác (bật trong Cài đặt), **mỗi tab một tài khoản Claude với bàn riêng** (mỗi tab là một instance Claude Code ở thư mục nhà, `~/.claude` hoặc `~/.claude-<tên>`, dùng chung với terminal; đăng nhập, đặt tên, chọn mặc định trong ngăn cài đặt; model lấy thật từ Claude Code). Bàn được lưu trong `~/.deskpocket` và về lại khi mở app; card cũ hỏi tiếp được, và việc dừng lúc tắt có nút Tiếp tục tất cả. Card đóng được cất vào "Đã đóng" và mở lại được. Máy chủ MCP đã cài trong Claude Code, và máy chủ dự án khai trong `.mcp.json` (hỏi trước khi mở), dùng được trên card; công cụ nào cũng xin quyền khi gọi, cho phép được theo công cụ hoặc theo máy chủ trong từng card, và ảnh nó trả về hiện trên card. Chưa có: devlog.

## Chạy

```bash
node scripts/setup.mjs              # một lần, và sau mỗi lần lấy bản mới: kiểm Node, cài thư viện
node daemon/server.js               # daemon + giao diện, tùy chọn --port N, --allow-bypass
```

Mở http://localhost:5180. Gửi cho đồng nghiệp: [docs/CAI-DAT.md](docs/CAI-DAT.md). Daemon dùng đăng nhập Claude Code sẵn có trên máy (chạy `claude` rồi gõ `/login`). Đã thử trên macOS (Node 26). Đã thử trên Windows 11 (Node 24) với Claude thật; ở đó Claude chạy lệnh bằng **PowerShell, không có sandbox**, nên lệnh nào không phải chỉ đọc đều hỏi. Làm riêng giao diện với dữ liệu giả thì chạy `python3 scripts/serve.py` và mở `?mock`. App dùng ES module nên phải mở qua server, không mở thẳng file được. Server này tắt cache, nên sửa code xong chỉ cần tải lại trang.

## Cấu trúc

```
index.html              khung trang và CSS (mọi màu đọc từ token của theme)
src/app.js              `desk` API, vẽ và đóng card, kéo, camera, ô soạn, khung chi tiết, tab (bản đồ module: docs/ARCHITECTURE.md mục 3)
src/ui.js               icon, hàm DOM nhỏ, chip, thông báo nhanh
src/widgets.js          khuôn và danh sách tiện ích trên bàn; mỗi tiện ích một file trong src/widgets/
src/widgets/radio.js    dải radio (giao diện)
src/state.js            mọi card và các bàn (tab): camera, vòng ngữ cảnh
src/layout.js           tự xếp chỗ card, đường nối
src/card-view.js        nội dung card việc và ghi chú: hội thoại, xin quyền, khung gõ
src/beside.js           card đi kèm: tài liệu, Thành quả, Tiến độ
src/bridge.js           backend thật: nối với daemon, suy ra nhân vật / ăn mừng / camera từ trạng thái card
src/desks.js            tab tài khoản, trang cài đặt tài khoản, thông báo kết nối (hàm thuần)
src/mock.js             backend giả (`?mock`): kịch bản demo (hỏi đáp, kế hoạch, thao tác file, devlog)
src/controls.js         chip model / chế độ / effort, menu `/` và `@`
src/attach.js           file đính kèm: chọn, dán, kéo thả, kiểm loại và cỡ, tải lên
src/att-view.js         thẻ của file đính kèm, ảnh công cụ trả về, xem ảnh lớn
src/notify.js           thông báo hệ thống khi bạn ở chỗ khác, tiêu đề tab trình duyệt
src/folders.js          hộp chọn thư mục làm việc
src/path.js             tách, nối đường dẫn kiểu macOS và Windows
src/md.js               markdown nhỏ cho câu trả lời (escape trước khi định dạng)
src/radio.js            radio: 7 kênh, danh sách bài và điều khiển thẻ `<audio>`
src/artifact.js         sản phẩm của agent: diff theo dòng, khung HTML sandbox
src/frame.html          khung chạy HTML của agent, tách khỏi quyền của app
src/splash.js           logo màn hình tải
src/look.js             đăng ký theme, bộ nhân vật đang dùng, lưu cài đặt người dùng
src/themes/clean.js     theme mặc định (mẫu để viết theme mới)
src/life.js             hợp đồng vòng đời card: khoảnh khắc, trạng thái, lưới an toàn
src/fx.js               phong cách hiệu ứng card (xuất hiện, ăn mừng, gồng, biến mất, trạng thái)
src/sfx.js              âm thanh (WebAudio, không cần file)
src/sprite.js           vẽ nhân vật pixel từ bộ nhân vật
src/validate.js         luật hợp lệ của nhân vật (dùng chung app và script)
src/panel.js            bảng Cài đặt
src/record.js           dữ liệu của card: dựng từ tin, đổi ra JSON và ngược lại, cắt bớt (giao diện và daemon dùng chung)
src/wire.js             hợp đồng tin trình duyệt ↔ daemon (dùng chung hai bên)
src/vendor/lit-html/    thư viện vẽ lit-html 3.3.3 chép từ npm (BSD-3, nguồn ở README.md trong thư mục)
daemon/server.js        daemon local: phục vụ giao diện, SSE + POST
daemon/security.js      kiểm tra Host, Origin, token, đường dẫn file, thư mục
daemon/queue.js         khóa thư mục, giới hạn lượt chạy, hàng quyết định theo card
daemon/translate.js     đổi message của Agent SDK thành tin cho trình duyệt
daemon/desk-tools.js    công cụ `document`, `list` để Claude đưa tài liệu, danh sách việc lên bàn
daemon/mcp.js           máy chủ MCP người dùng đã cài: đọc cấu hình, luật quyền từng công cụ, che bí mật
daemon/shots.js         ảnh do công cụ MCP trả về: kiểm loại và cỡ, giữ bản gốc trong bộ nhớ
daemon/guide.js         bộ hướng dẫn cho Claude: cách dùng bàn, đi kèm mọi lượt
daemon/changes.js       Thành quả: file nào card đã đổi, diff ra sao
daemon/paths.js         đường dẫn nằm trong hay ngoài thư mục làm việc
daemon/sessions.js      card ↔ session Claude: gọi query(), cấu hình chốt, dừng, thử lại, đóng
daemon/blobs.js         kho file đính kèm: ảnh, PDF, chữ trong bộ nhớ, loại khác trên đĩa; hạn, trần
daemon/rundir.js        thư mục tạm của lần chạy, dọn thư mục daemon chết để lại; chỗ làm việc cố định của card "Không thư mục"
daemon/saved.js         bản lưu của mỗi bàn: dựng card từ tin đã phát, ghi trễ, đọc lại và phát cho trang
daemon/closed.js        kho "Đã đóng" của mỗi bàn: cất nhánh, danh sách, luật dọn
daemon/store.js         kho: ghi nguyên tử file JSON trong ~/.deskpocket/
daemon/accounts.js      tài khoản: mỗi tab một instance Claude Code (~/.claude, ~/.claude-<tên>), một bộ session
daemon/test/            kiểm tra daemon (`node --test "daemon/test/*.test.mjs"`)
assets/characters/      bộ nhân vật: pocket.js, office (dân văn phòng), workers (công nhân), index.js (đăng ký)
assets/icon.svg         logo app (card thò khỏi túi jean, nền tím lavender)
scripts/test.mjs        chạy hết các bài kiểm tra bên dưới và của daemon
scripts/update.mjs      bản zip tự cập nhật từ GitHub Releases khi mở (docs/ARCHITECTURE.md mục 11)
DeskPocket.cmd          bấm đúp trên Windows: cài nếu cần, chạy, mở trình duyệt (gọi scripts/start.mjs)
scripts/setup.mjs       kiểm Node, cài thư viện của daemon (không đụng tới Claude)
scripts/fake-home.mjs   thư mục nhà giả cho bài kiểm tra daemon, để không đụng nhà thật
scripts/check.mjs       kiểm tra asset nhân vật, theme, CSS tiện ích và màu trong index.html
scripts/md-test.mjs     kiểm tra src/md.js
scripts/artifact-test.mjs  kiểm tra src/artifact.js
scripts/wire-test.mjs   kiểm tra src/wire.js
scripts/bridge-test.mjs  kiểm tra src/bridge.js với daemon giả
scripts/desks-test.mjs  kiểm tra tab và trang tài khoản (src/desks.js)
scripts/layout-test.mjs  kiểm tra xếp chỗ card và đường nối (src/layout.js)
scripts/turns-test.mjs  kiểm tra danh sách lượt (src/turns.js)
scripts/record-test.mjs  kiểm tra dữ liệu của card (src/record.js)
scripts/attach-test.mjs  kiểm tra file đính kèm (src/attach.js)
scripts/notify-test.mjs  kiểm tra thông báo và tiêu đề tab với Notification giả (src/notify.js)
scripts/folders-test.mjs  kiểm tra hộp chọn thư mục (src/folders.js, src/path.js)
scripts/radio-test.mjs  kiểm tra radio với thẻ audio giả (src/radio.js)
scripts/serve.py        server dev (tắt cache)
scripts/draw-people.py  vẽ hai bộ office và workers, xuất sprite sheet PNG
scripts/export-sheet.mjs  xuất một bộ nhân vật ra sprite sheet PNG (mẫu cho họa sĩ)
```

## Tài liệu

- [docs/CAI-DAT.md](docs/CAI-DAT.md): một trang cho đồng nghiệp: cài, chạy, thử một vòng, cập nhật, khi gặp lỗi.
- [docs/DESIGN.md](docs/DESIGN.md): tinh thần thiết kế, bố cục, card, màu, chữ, khoảng cách, thành phần dùng chung, chuyển động, lời văn, trợ năng, nợ thiết kế.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): kiến trúc hệ thống (trình duyệt, daemon local, Agent SDK), các quyết định đã chốt, giao thức, bảo mật, kết quả rà kiến trúc, lộ trình.
- [docs/UI-SPEC.md](docs/UI-SPEC.md): loại card, luật hoạt động, `desk` API giữa giao diện và backend, các điểm chưa quyết cho PRD.
- [docs/THEMES.md](docs/THEMES.md): viết theme, danh sách token, viết hiệu ứng và gói âm thanh.
- [docs/CHARACTERS.md](docs/CHARACTERS.md): bộ nhân vật, chuẩn asset, JSON nhân vật, vẽ bộ phận, tư thế và cả bộ mới.

## Nhạc của radio

Music by **Purrple Cat** ([purrplecat.com](https://purrplecat.com)), cả 7 tuyến trên [jazzplaylist.com](https://jazzplaylist.com/jazz-playlists/) (Late Night Jazz, Rainy Day Jazz, Morning Coffee Jazz, Cozy Fireside Jazz, Study Jazz, City Jazz After Dark, Upbeat Jazz; 105 bài), giấy phép [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (theo [trang giới thiệu](https://jazzplaylist.com/about/), xem ngày 23/12/2026). Nhạc giữ nguyên, không chỉnh sửa.

Repo không chứa file nhạc: app **tạm thời** phát thẳng từ máy chủ của họ. Trước khi phát hành cho người khác phải chép file về hoặc hỏi nghệ sĩ.

## Kiểm tra

```bash
node scripts/test.mjs                  # mọi bài: check.mjs, scripts/*-test.mjs, daemon (không gọi Claude thật)
node scripts/<tên>-test.mjs            # chạy riêng một bài
node scripts/check.mjs nhan-vat.json [--pack <id-bộ>]   # kiểm tra thêm một file nhân vật
```
