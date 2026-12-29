# Chip cấu hình của card sống qua lần tải lại trang (V6)

**Lỗi.** Đổi chip chế độ quyền (hoặc model, mức suy nghĩ) của một card mà chưa gửi câu nào, rồi tải lại trang: chip về cấu hình của lần chạy
trước, có thể rộng quyền hơn mức vừa chọn.

**Nguyên nhân gốc.** Bản lưu ghi cấu hình *đang chạy* (`e.model`, `e.effort`, `e.mode` trong `daemon/sessions.js`), không ghi cái *đang hiện
trên chip*. Hai thứ khác nhau từ lúc người dùng đổi chip tới lúc Claude đọc câu kế tiếp, và daemon không được báo.

**Cách sửa.** Bản ghi của card (`cfg` trong `daemon/saved.js`) giữ cái trên chip. Nó chỉ đổi ở `saved.pick`, gọi khi: câu mới được nhận (`ask`,
`prompt`, `retry`), card con ra đời (`split`), kế hoạch được duyệt, và tin mới `pick {acct, card, cfg}` mà trang gửi mỗi khi người dùng đổi chip.
`pick` không đụng `e.mode`: quyền của lần đang chạy vẫn chỉ đổi theo câu gửi như trước.

## Đầu vào → đầu ra

| # | Đầu vào | Mong đợi |
|---|---|---|
| 1 | Lần chạy trước "Bỏ qua quyền", `pick` xuống "Hỏi từng lần", tải lại trang | `restore` mang `ask`, model và mức suy nghĩ vừa chọn; không gì tự chạy |
| 2 | Card đang chạy ở `ask`, `pick` lên `bypass` | Lần đang chạy vẫn hỏi như cũ, `setPermissionMode` và `setModel` không được gọi; tải lại trang thì chip là `bypass` |
| 3 | Card đang chạy ở `bypass`, `pick` xuống `ask` | Lần đang chạy không đổi (đúng lời "áp dụng từ câu kế tiếp" ở menu); tải lại trang thì chip là `ask` |
| 4 | Đang chạy, câu chờ mang cấu hình A, sau đó `pick` B, rồi Claude đọc câu chờ | Câu chờ chạy bằng A; bản lưu là B |
| 5 | `pick` nhiều lần liên tiếp | Lần cuối thắng; trang gửi lần lượt từng tin, mỗi tin mang cấu hình của lần bấm đó |
| 6 | `pick` rồi gửi câu mang cấu hình khác | Bản lưu theo câu vừa gửi |
| 7 | Card không tồn tại, card đã đóng, card của tab khác | Từ chối "không còn"; mọi bản lưu và kho "Đã đóng" giữ nguyên |
| 8 | `cfg` sai: không phải object, thiếu trường, chế độ, model hoặc mức suy nghĩ lạ, `__proto__` | Từ chối, bản lưu giữ nguyên |
| 9 | `cfg.folder` khác thư mục của card | Bỏ qua thư mục: bản lưu và lần chạy sau vẫn ở thư mục của card |
| 10 | Card con chưa chạy lần nào, `pick`, tải lại trang | Con giữ mức vừa chọn, cha không đổi |
| 11 | `pick` trên cha, rồi `split` không kèm `cfg` | Con lấy mức đang hiện của cha |
| 12 | `pick` `bypass` hoặc `edits`, khởi động lại daemon | Về `ask` kèm lời báo (`lowered`): luật `wake` thắng |
| 13 | `pick` `plan`, khởi động lại daemon | Giữ `plan` |
| 14 | Card mang `lowered`, `pick` sang chế độ khác | Lời báo mất, cả sau khi tải lại trang |
| 15 | Card mang `lowered`, `pick` chỉ đổi model | Lời báo còn |
| 16 | Duyệt kế hoạch với "Tự nhận sửa file" | Bản lưu là `edits`, như chip trên trang |
| 17 | `pick`, đóng card, mở lại từ "Đã đóng" | Mức vừa chọn, qua luật `wake` như mọi card mở lại |
| 18 | Trang gọi `backend.pick` khi card chỉ để xem hoặc đã mất ở daemon | Promise bị từ chối kèm lý do, giao diện báo |
| 19 | Đổi chip lúc mất kết nối hoặc tab khác đang dùng bàn | Giao diện báo lý do, chip về mức cuối cùng daemon đã giữ, lời báo `lowered` cũng trở lại |
| 20 | Hai lần đổi liên tiếp, một hoặc cả hai lần bị từ chối | Chip đứng ở lần cuối được giữ; không lần nào thì về mức ban đầu |
| 21 | Card ở bản riêng (`apart`), `pick` kèm thư mục khác, tải lại trang rồi khởi động lại daemon | Như card thường: cấu hình mới được giữ, thư mục vẫn là bản riêng, nhãn nhánh còn nguyên, câu sau chạy ở đó |
| 22 | Daemon đã lưu nhưng câu trả lời bị mất | Trang gửi lại một lần; tới được thì chip giữ mức mới, khớp bản lưu. Bị daemon từ chối thì không gửi lại |

Ca 1–4, 6–17 và 21: `daemon/test/pick.test.mjs`. Ca 5, 18 và 22: thêm ở `scripts/bridge-test.mjs`. Ca 19, 20: `repick` trong `scripts/turns-test.mjs`.

## Phiên bản tin

Thêm loại tin nên `VERSION` lên **21** (20 là bản riêng của L1, vào `main` trước): trang cũ không biết gửi `pick` thì chip vẫn mất như lỗi này, còn trang mới gặp daemon cũ thì mỗi lần
đổi chip là một lần bị từ chối. Lệch bản thì trang cũ tự tải lại, như mọi lần.
