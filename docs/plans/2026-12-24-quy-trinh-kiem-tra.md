# Quy trình: một lệnh kiểm tra, vòng đời quy tắc, luật review · Plan ngắn

Ngày: 2026-12-24 · Trạng thái: **chủ dự án đồng ý hướng trong chat 24/12. Đã làm xong, chưa gộp. Nền `html` giữ một màu cứng dự phòng, là ngoại lệ duy nhất trong `check.mjs` (chủ dự án quyết 24/12).** Làm trên nhánh riêng tách từ `main` (gợi ý `chore/quy-trinh-kiem-tra`), sau khi `feat/tien-do` xong.

Bốn thứ học từ tài liệu của BMAD Method (v7), chỉ lấy cách làm, **không cài BMAD**. Không đổi hành vi sản phẩm: chỉ thêm một script và sửa `AGENTS.md`.

## Việc

- [x] **1. Một lệnh chạy hết bài kiểm tra.** Thêm `scripts/test.mjs`:
  - chạy `scripts/check.mjs`, rồi mọi file `scripts/*-test.mjs` (đọc thư mục, không liệt kê tay, để bài mới tự vào), rồi `node --test daemon/`;
  - chạy tuần tự, bài nào hỏng vẫn chạy tiếp các bài sau, cuối cùng in danh sách bài hỏng và thoát mã khác 0;
  - chỉ dùng `node:child_process` và `node:fs`, không thêm thư viện, không thêm `package.json` ở gốc.
  - `AGENTS.md` mục 2: thay 12 dòng lệnh kiểm tra bằng một dòng `node scripts/test.mjs`, kèm ghi chú "chạy riêng một bài: `node scripts/<tên>-test.mjs`". Giữ ba dòng chạy app (`npm install`, `daemon/server.js`, `serve.py`). Điều kiện "xong" ở mục 2 đổi `node scripts/check.mjs báo hợp lệ` thành `node scripts/test.mjs qua hết`.
  - `README.md` nếu có liệt kê lại các lệnh này thì sửa cùng.

- [x] **2. Vòng đời quy tắc.** Thêm một mục vào `AGENTS.md` mục 4:
  > **Lỗi lặp lại:** trước hết đưa vào máy kiểm (`scripts/check.mjs` hoặc một bài test). Chỉ khi không kiểm tự động được mới viết thành quy tắc trong file này. Quy tắc chỉ bị xóa khi thứ nó bảo vệ không còn, hoặc đã có máy kiểm thay nó.

  Áp dụng ngay một ca: luật "không màu cứng, không `[data-mode]`" hiện `check.mjs` chỉ kiểm cho CSS của tiện ích (`widgetProblems`). CSS chính nằm trong `<style>` của `index.html` chưa được kiểm; đếm thô thấy 4 dòng có dạng màu cứng ngoài khai báo token.
  - Xem 4 dòng đó. Là lỗi thật thì đổi sang token. Là ngoại lệ có lý do thì **dừng lại hỏi chủ dự án** trước khi thêm danh sách ngoại lệ.
  - Sau đó cho `check.mjs` quét `<style>` của `index.html` bằng chính biểu thức đang dùng trong `widgetProblems` (tách ra dùng chung, không chép lại), bỏ qua các dòng khai báo token.
  - Đổi hình ảnh thì phải xem lại bằng mắt ở sáng và tối như mục 2 của `AGENTS.md`.

- [x] **3. Luật review trước khi gộp nhánh.** Thêm vào `AGENTS.md` mục 4 (cạnh dòng "nhờ review trước khi gộp nhánh"):
  - Reviewer đọc `AGENTS.md` và `docs/` ở bản `main` (`git show main:<file>`), không đọc bản trên nhánh, để nhánh không tự nới luật của chính nó. Nhánh có sửa luật thì nêu riêng cho chủ dự án duyệt.
  - Mọi lớp bảo vệ bị gỡ hoặc nới (bảo mật localhost của daemon, ranh giới mục 3, một bài test bị xóa hay bị làm yếu) phải được nêu rõ kèm lý do.
  - Mỗi phát hiện phải đối chiếu lại với code rồi xếp loại **xác nhận / có thể / bác bỏ** trước khi báo. Phát hiện bị bác bỏ không đưa vào báo cáo.

- [x] **4. Bảng vào/ra cho logic thuần.** Thêm vào `AGENTS.md` mục 4, ý 1:
  > Plan đụng logic thuần (`src/wire.js`, `layout.js`, `marks.js`, `turns.js`, `folders.js`, `daemon/`) thì phần yêu cầu kèm bảng **đầu vào → đầu ra mong đợi**, gồm cả ca sai và ca biên. Mỗi dòng của bảng thành một ca trong bài test. Giao diện không cần bảng này.

- [x] **5. Kiểm tra.** `node scripts/test.mjs` qua hết. Cố ý làm hỏng một bài (sửa tạm một `assert`) để thấy script báo đúng tên bài và thoát mã khác 0, rồi trả lại. `AGENTS.md` sau khi sửa không dài hơn hiện tại (97 dòng).

## Không làm

- Không cài BMAD, không thêm `_bmad/`, không dùng epic/story/ticket.
- Không thêm file luật mới (`REVIEW.md`, `TESTING.md`…): `AGENTS.md` còn ngắn, chưa cần tách.
- Không thêm CI hay git hook. Cần thì hỏi chủ dự án.
- **Walkthrough** (trình thay đổi theo từng khối: ý định, phần chính, phần phụ, kèm ảnh sáng và tối, chủ dự án duyệt từng khối) không ghi thành luật. Phiên chính tự làm khi nhận một lát lớn từ session phụ.

## Ghi chú cho người làm

- `node --test daemon/` cần `daemon/node_modules` (đã cài sẵn trên máy này). Thiếu thì script báo rõ, không tự chạy `npm install`.
- Các bài `scripts/*-test.mjs` in `…: ok` và thoát 0 khi qua; `scripts/test.mjs` chỉ dựa vào mã thoát.
- File plan này được viết lúc đang ở nhánh `feat/tien-do` và chưa commit; chuyển nhánh thì nó đi theo.
