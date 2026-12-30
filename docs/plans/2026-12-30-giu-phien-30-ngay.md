# Giữ phiên của card khỏi bị Claude Code dọn sau 30 ngày (T2)

Chủ dự án chọn 30/12: daemon giữ phiên (B) và ghi tài liệu (A).

## Vấn đề

Claude Code xóa file phiên có giờ sửa cũ hơn `cleanupPeriodDays` (mặc định 30 ngày). Lượt của daemon không kích hoạt việc dọn, nhưng Claude Code mà người dùng chạy ở terminal trên cùng thư mục cấu hình thì có, và xóa cả phiên của card.

## Đã đo (30/12, macOS, Claude Code 2.1.355, API giả, thư mục nhà giả)

- Dọn theo giờ sửa của file. Phiên được đổi giờ sửa thì còn.
- `<session>/tool-results/` và `file-history/<session>/` bị dọn theo giờ sửa **riêng**, kể cả khi file phiên còn mới. `<session>/subagents/` đi theo file phiên.
- Phiên của card (`sdk-ts`) không hiện trong `claude -c` và `claude --resume` tương tác. Nó có được `claude -c -p` chọn.

## Cách làm

`daemon/keep.js`, không thêm tin nào giữa daemon và giao diện, không có lời văn mới.

- **Giữ phiên nào:** mọi `sid` ghi ở một lượt hay ở `base` của card trên bàn và trong kho "Đã đóng", của mọi tab đang mở. Nhánh chưa hỏi câu nào nối phiên của card gốc qua chính các trường này, nên không cần tìm thêm. Tab đã đóng thì không.
- **Giữ thế nào:** file `projects/*/<sid>.jsonl` và mọi thứ trong `projects/*/<sid>/` cũ hơn 8 ngày được đặt giờ sửa thành "7 ngày trước". Chỉ đổi giờ sửa. Ngưỡng 8 ngày (sau review) để mỗi file đổi nhiều nhất một lần một ngày, không phải mỗi giờ: phần mềm sao lưu, đồng bộ dựa vào giờ sửa khỏi chép lại hoài.
- **Vì sao "7 ngày trước" mà không phải "bây giờ":** phiên đưa từ terminal lên bàn vẫn hiện trong danh sách `--resume` của terminal; đặt "bây giờ" thì nó và phiên của card nhảy lên trước việc người dùng vừa làm. Đổi lại, sau lần daemon chạy cuối còn được 22 ngày thay vì 30. Và các phiên cũ đã đưa lên bàn đều hiện 7–8 ngày: đứng trên phiên 10 ngày của người dùng trong danh sách ở terminal, mất thứ tự gốc giữa chúng.
- **Không chen vào lựa chọn của người dùng:** `settings.json` của thư mục cấu hình, hay `managed-settings.json` (và `managed-settings.d/`) của máy, có khai `cleanupPeriodDays` thì daemon không đụng gì. Công ty đặt thời hạn lưu thì giữ đúng thời hạn đó.
- **Khi nào:** lúc daemon khởi động, mỗi giờ, và khi mở thêm tab. Mỗi giờ thay vì mỗi ngày vì đồng hồ hẹn giờ có thể không đếm lúc máy ngủ, còn một lần chạy chỉ là vài lần đọc thư mục.
- **An toàn:** không đi theo symlink; `projects/` phải nằm trong thư mục cấu hình của tab. Lỗi ở một file thì bỏ qua file đó.

`file-history/` (để `/rewind` file ở terminal) không giữ: daemon không bật checkpointing nên phiên của card không có.

## Khe còn lại

- DeskPocket không chạy quá 22 ngày trong khi người dùng vẫn chạy Claude Code ở terminal: phiên có thể bị dọn trước.
- Máy tắt lâu rồi mở lại: ai chạy trước thì thắng. Daemon đổi giờ ngay khi khởi động. Claude Code tương tác dọn khoảng 10 phút sau câu đầu tiên (đã đo), phiên SDK khoảng 6 giây.
- `projects/` của instance là symlink (người dùng dời sang ổ khác): daemon dừng, vì không đi theo symlink ra ngoài thư mục cấu hình, còn Claude Code vẫn dọn xuyên qua (review đo). **Thư mục dự án** bên trong `projects/` là symlink thì daemon cũng bỏ qua, nhưng Claude Code cũng không dọn qua đó (đã đo trên macOS, có đối chứng), nên không mất gì.
- Một dự án khai `cleanupPeriodDays` trong `.claude/settings.json` hay `settings.local.json`: mở Claude Code ở đó là dọn cả thư mục cấu hình theo số ấy. Khai 5 thì phiên 7 ngày bị xóa (đã đo cả hai file); từ 8 ngày trở xuống thì phiên của card có thể mất. Daemon không biết người dùng mở terminal ở đâu nên không xét.
- Cài đặt do máy chủ quản lý, hồ sơ MDM (macOS) và registry (Windows) daemon không đọc: thời hạn khai ở đó bị **kéo dài** cho phiên của card. Chuyện tuân thủ, ghi ở CAI-DAT và ghi chú phát hành. Muốn đọc thêm MDM, registry thì là việc riêng.
- Cách Claude Code đặt file là chi tiết bên trong. Một bài test chạy Claude Code thật đi kèm SDK sẽ đỏ nếu chỗ đặt file đổi. Cách nó chọn file để dọn mà đổi thì test không biết.

Phiên đã mất thì như trước: card báo `session-gone` một lần, câu sau mở phiên mới kèm tối đa 20 câu bạn đã hỏi và 2.000 ký tự đầu của câu trả lời gần nhất.

## Đầu vào → đầu ra

| # | Đầu vào | Mong đợi |
|---|---|---|
| 1 | Phiên của card, file 45 ngày | Giờ sửa thành 7 ngày trước; nội dung không đổi |
| 2 | Phiên của card, file 3 ngày | Không đổi |
| 3 | Phiên không thuộc DeskPocket, cùng thư mục, 45 ngày | Không đổi |
| 4 | `<sid>/tool-results/` cũ, file phiên mới | File trong `tool-results` thành 7 ngày trước |
| 5 | Mã phiên ở lượt cũ (không phải lượt cuối), ở `base`, ở card trong "Đã đóng" | Đều được giữ |
| 6 | Mã phiên không còn file; không có `projects/`; không có thư mục cấu hình | Không làm gì, không ném |
| 7 | `<sid>.jsonl` là symlink; thư mục dự án là symlink; symlink trong `<sid>/` | Đích không đổi |
| 8 | `projects/` là symlink ra ngoài thư mục cấu hình | Không làm gì |
| 9 | `settings.json` khai `cleanupPeriodDays` (5 hay 90) | Không đổi file nào |
| 10 | `managed-settings.json` hay `managed-settings.d/*.json` khai `cleanupPeriodDays` | Không đổi file nào |
| 11 | `settings.json` hỏng | Vẫn giữ |
| 12 | Đổi giờ một file bị từ chối | Các file khác vẫn được đổi |
| 13 | Hai tab | Mỗi tab chỉ đụng thư mục cấu hình của mình, theo bàn của mình |
| 14 | Tab đã đóng | Phiên của nó không được giữ |
| 15 | Một lượt với Claude Code thật (API giả) | File phiên nằm đúng chỗ `keep.js` tìm, và được giữ |
| 16 | Phiên của card, file 7,9 ngày và 8,1 ngày | 7,9: không đổi; 8,1: thành 7 ngày trước |
| 17 | Chạy hai lần liên tiếp | Lần hai không đổi file nào |
| 18 | `sid` trong file bàn là `memory`, rỗng, `.`, `..`, có `/` hay `\`, rất dài, tên file | Bị bỏ; không file nào ngoài phiên đổi giờ |
| 19 | Mở lại một tab đã đóng | Phiên của nó được giữ ngay |
| 20 | Giữ phiên ném lỗi | Báo ở terminal, daemon chạy tiếp |
| 21 | `server.js` khởi động; tới giờ hẹn mỗi giờ | Cả hai lần đều giữ |
