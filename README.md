# DeskPocket

Một "bàn làm việc" để làm việc với Claude bằng **card trên canvas** thay cho khung chat. Mỗi câu hỏi, câu trả lời, kết quả là một card nối với nhau thành cây, có nhân vật pixel làm việc trên từng card. Xin quyền, câu hỏi lựa chọn, kế hoạch và bước tiếp theo nằm ngay trên card. Dùng cho mọi việc với Claude (hỏi đáp, lên kế hoạch, sửa file…); lấy task từ devlog chỉ là một kịch bản.

> Trạng thái: **prototype giao diện**. Chưa nối Claude thật. Mọi dữ liệu đến từ `src/mock.js`.

## Chạy

```bash
python3 scripts/serve.py
```

Mở http://localhost:5180. App dùng ES module nên phải mở qua server, không mở thẳng file được. Server này tắt cache, nên sửa code xong chỉ cần tải lại trang.

## Cấu trúc

```
index.html              khung trang và CSS (mọi màu đọc từ token của theme)
src/app.js              canvas, card, đường nối, camera, và `desk` API
src/mock.js             backend giả: kịch bản demo (hỏi đáp, kế hoạch, thao tác file, devlog)
src/controls.js         chip model / chế độ / effort, menu `/` và `@`
src/md.js               markdown nhỏ cho câu trả lời (escape trước khi định dạng)
src/artifact.js         sản phẩm của agent: diff theo dòng, khung HTML sandbox
src/look.js             đăng ký theme, bộ nhân vật đang dùng, lưu cài đặt người dùng
src/themes/clean.js     theme mặc định (mẫu để viết theme mới)
src/life.js             hợp đồng vòng đời card: khoảnh khắc, trạng thái, lưới an toàn
src/fx.js               phong cách hiệu ứng card (xuất hiện, ăn mừng, gồng, biến mất, trạng thái)
src/sfx.js              âm thanh (WebAudio, không cần file)
src/sprite.js           vẽ nhân vật pixel từ bộ nhân vật
src/validate.js         luật hợp lệ của nhân vật (dùng chung app và script)
src/panel.js            bảng Cài đặt
assets/characters/      bộ nhân vật: pocket.js (văn phòng), index.js (đăng ký)
assets/icon.svg         logo app (card thò khỏi túi jean, nền tím lavender)
scripts/check.mjs       kiểm tra asset nhân vật và theme
scripts/md-test.mjs     kiểm tra src/md.js
scripts/artifact-test.mjs  kiểm tra src/artifact.js
scripts/serve.py        server dev (tắt cache)
scripts/export-sheet.mjs  xuất một bộ nhân vật ra sprite sheet PNG (mẫu cho họa sĩ)
```

## Tài liệu

- [docs/DESIGN.md](docs/DESIGN.md): tinh thần thiết kế, bố cục, card, màu, chữ, khoảng cách, thành phần dùng chung, chuyển động, lời văn, trợ năng, nợ thiết kế.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): kiến trúc hệ thống (trình duyệt, daemon local, Agent SDK), các quyết định đã chốt, giao thức, bảo mật, kết quả rà kiến trúc, lộ trình.
- [docs/UI-SPEC.md](docs/UI-SPEC.md): loại card, luật hoạt động, `desk` API giữa giao diện và backend, các điểm chưa quyết cho PRD.
- [docs/THEMES.md](docs/THEMES.md): viết theme, danh sách token, viết hiệu ứng và gói âm thanh.
- [docs/CHARACTERS.md](docs/CHARACTERS.md): bộ nhân vật, chuẩn asset, JSON nhân vật, vẽ bộ phận, tư thế và cả bộ mới.

## Kiểm tra

```bash
node scripts/check.mjs                 # asset nhân vật + mọi theme
node scripts/md-test.mjs               # bộ hiển thị markdown (src/md.js)
node scripts/artifact-test.mjs         # diff theo dòng, khung HTML sandbox (src/artifact.js)
node scripts/check.mjs nhan-vat.json [--pack <id-bộ>]   # kiểm tra thêm một file nhân vật
```
