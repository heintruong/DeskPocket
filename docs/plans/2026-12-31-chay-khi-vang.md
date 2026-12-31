# Việc chạy tiếp khi không còn trang nào mở, và báo khi xong

Chủ dự án duyệt hướng 30/12. Các điểm ghi **[agent chọn]** chưa được duyệt riêng.

## Vì sao

Yêu cầu 30/12: mở web, giao vài việc, tắt trình duyệt, đi làm chuyện khác, quay lại thì việc vẫn được làm không gián đoạn từ lúc tắt, xong thì báo. Trước đó, trang cuối cùng rời mà công tắc Kết nối tắt (mặc định) thì daemon dừng mọi lượt, và chỉ trang mới phát được thông báo.

## Hai lớp bảo vệ bị nới

Cả hai do chủ dự án yêu cầu 30/12.

1. **"Không ai xem thì không gì chạy"** khi Kết nối tắt: bỏ. Lượt chạy tới xong, tốn hạn mức và sửa file khi không ai nhìn. Còn lại: quyết định vẫn chờ người, tắt daemon là dừng.
2. **Tự cho phép về tắt khi không còn trang:** bỏ. Công tắc đang bật thì lệnh nguy hiểm tới lúc vắng cũng chạy. Còn lại: chỉ ở RAM, tắt daemon là mất, chưa trang nào nói thì là tắt, giao diện nói rõ nó còn áp dụng sau khi đóng trang.

## Phần A: trang cuối cùng rời

- Không gì dừng, dù Kết nối bật hay tắt: lượt chạy tiếp không trần giờ, quyết định đang mở thì chờ, việc đang chờ (kiểm thư mục, chờ tiến trình cũ thoát) chạy tiếp, câu Claude chưa đọc ở lại hàng chờ.
- `auto` giữ nguyên.
- Kết nối chỉ còn một nghĩa: mở cửa cho thiết bị khác. Bỏ `accounts.link`, `accounts.left`, `empty` của `createPages`, `link` của `createRemote`.
- Không đổi: tắt daemon thì dừng và giữ, quyết định bị từ chối; `/msg` từ trang không giữ `/events` vẫn 409; đóng tab tài khoản như cũ. `halted` chỉ còn đặt khi tắt daemon hoặc đọc file của lần chạy bị ngắt.
- **[agent chọn]** Trang đang mất kết nối mà bạn đổi công tắc tự cho phép: nối lại thì điều bạn vừa chọn thắng, không bị giá trị daemon đang giữ bật lại. Trước đây một trang rớt mạng làm `auto` về trống nên không có ca này.

| # | Đầu vào | Mong đợi |
|---|---|---|
| A1 | một trang rời, còn trang khác | như cũ: chạy tiếp, quyết định giữ nguyên |
| A2 | Kết nối tắt · trang cuối rời lúc lượt đang chạy | lượt chạy tới xong; trang vào sau thấy đủ kết quả; card không mang `halted` |
| A3 | Kết nối tắt · trang cuối rời lúc quyết định đang mở | quyết định chờ; trang vào sau nhận lại nó (`again`) và trả lời được |
| A4 | quyết định mới mở lúc không có trang | chạy tới đó thì chờ, hiện khi có trang vào |
| A5 | câu Claude chưa đọc lúc trang cuối rời | ở lại hàng chờ và được đọc như thường, không về nháp, không có `unsent` |
| A6 | việc đang chờ (chờ tiến trình cũ thoát, kiểm thư mục) lúc trang cuối rời | chạy tiếp |
| A7 | `auto` đang bật · trang cuối rời · lệnh nguy hiểm tới lúc vắng · trang mới vào | lệnh được cho phép; trang mới thấy `auto` đang bật và không ghi đè nó bằng giá trị cũ của mình |
| A8 | chưa trang nào nói `auto` | tắt |
| A9 | tắt Kết nối lúc không còn trang nào | lượt chạy tiếp |
| A10 | gỡ thiết bị đang có lượt chạy, không còn trang | chạy tiếp |
| A11 | tắt daemon, dù còn trang hay không | dừng và giữ, quyết định bị từ chối, `auto` mất |

Mỗi dòng một ca trong `daemon/test/pages.test.mjs`; nửa "trang" của A7 ở `scripts/bridge-test.mjs`.

## Phần B: thông báo từ daemon khi không có trang

- **Khi nào:** không trang nào đang nối, và cài đặt thông báo gần nhất mà một trang đã gửi cho phép loại đó. Loại và luật là của `shouldNotify` (`src/notify.js`), daemon import đúng hàm đó.
- **Tin `notify {on, kinds: {need, error, done}, say: {need, error, done}}`**, gửi khi trang vào và mỗi khi cài đặt đổi. Daemon giữ ở RAM, chung mọi tab, tin sau cùng thắng. Kiểm ở `src/wire.js`: `on` và ba `kinds` là boolean, ba `say` là chuỗi 1 đến 40 ký tự, không khóa nào khác. `say` là lời giao diện chọn: daemon không có câu nào.
- **Nội dung:** tiêu đề là `say[loại]`, thân là tên card, làm sạch và cắt bằng chính `short` của `src/notify.js`. Không có lệnh, đường dẫn hay câu trả lời.
- **`daemon/notify.js`:** `watch` (tin của daemon → loại thông báo hay không), `commandOf` (tham số cho từng nền tảng) là hàm thuần; `createNews` nối chúng với `spawn` và có `tell(loại, tên)` để việc khác gọi.
  - macOS: `osascript` với `on run argv`, chữ đi qua tham số.
  - Windows: Windows PowerShell với script cố định, XML đã escape của toast đi qua biến môi trường, logo qua `appLogoOverride`.
  - Linux: `notify-send` kèm icon.
  - Không có lệnh, thoát lỗi, quá 10 giây: tiến trình được dọn, một dòng `console.error`, lượt không bị ảnh hưởng.
- **Logo:** `assets/icon.png` làm từ `assets/icon.svg`.
- **Giới hạn chấp nhận [agent chọn]:** điện thoại còn nối (kể cả đang khóa màn hình) vẫn tính là có trang nên daemon im; không giới hạn nhịp thông báo; trang vào lại không được báo bù.
- **[agent chọn]** Tin `notify` chỉ nhận ở cổng chính, như các tin `remote-…`: thông báo hiện trên máy chạy daemon, còn điện thoại có cài đặt riêng (mặc định tắt) và vào sau cùng sẽ làm máy im.
- **[agent chọn]** `on` là điều công tắc trong Cài đặt đang hiện: bật **và** trình duyệt đã cho phép.
- **Đã biết:** thông báo qua `osascript` mang biểu tượng Script Editor, không đổi được khi chưa có app riêng; để lại cho việc "biểu tượng khay".

| # | Đầu vào | Mong đợi |
|---|---|---|
| B1 | không trang · `on`, `kinds.done` bật · card đang chạy sang xong | một thông báo: tiêu đề `say.done`, thân là tên card |
| B2 | như B1 nhưng còn một trang | không báo |
| B3 | chưa trang nào gửi `notify` | không báo |
| B4 | `on` tắt, hoặc loại đó tắt | không báo |
| B5 | quyết định mở lúc không có trang | đúng một thông báo `need`, không hai |
| B6 | card sang lỗi | một thông báo `error` |
| B7 | card vừa tạo; card bị Dừng; tin không đổi trạng thái | không báo |
| B8 | tên card có xuống dòng, ký tự điều khiển, ký tự đổi hướng chữ, dài 500 chữ | làm sạch, cắt còn 80 |
| B9 | tên card có `"`, `'`, `` ` ``, `$(…)`, `%VAR%`, `<`, `&`, `;` | tới hệ điều hành nguyên văn, không chạy gì, XML không vỡ (xét tham số dựng ra cho cả ba nền tảng) |
| B10 | `notify` sai dạng: `on` không phải boolean, thiếu `say`, chuỗi 1000 ký tự, `__proto__` | từ chối, cài đặt cũ giữ nguyên |
| B11 | lệnh hệ điều hành không có, thoát mã lỗi, treo quá hạn | lượt không ảnh hưởng, tiến trình được dọn |
| B12 | hai trang gửi `notify` khác nhau | tin sau thắng |
| B13 | nền tảng lạ | im |
| B14 | tắt daemon | không báo gì thêm |

Ca B ở `daemon/test/notify.test.mjs`; phần kiểm tin ở `scripts/wire-test.mjs`; phần trang gửi tin ở `scripts/bridge-test.mjs`; cửa nhận tin ở `daemon/test/remote.test.mjs`.

## Để sau

- Canh việc treo, lạc hướng: phiên sau, dùng `tell` của `daemon/notify.js`.
- Biểu tượng khay, và cùng lúc đó logo DeskPocket cho thông báo trên macOS.
