# Card Trình duyệt: xem trực tiếp tab mà agent đang test

**Trạng thái:** hướng làm đã duyệt 27/12. Plan này chờ duyệt. Chưa code.

## Mục tiêu

Lời chủ dự án (27/12): khi agent test trên trình duyệt, dù dùng `bsk`, Playwright hay Claude in Chrome, thì có "một node bên cạnh thể hiện test đó (mọi test sau đó đều dùng lại card này)", "phóng to card và xem nó", "có thể tương tác nếu muốn như browser bình thường", "không phải tạo thêm một browser, chỉ là mirror/stream nó vô card", "xung quanh card thêm chút hiệu ứng mờ mờ cho biết đang hoạt động".

Bổ sung khi duyệt: "giảm fps của card preview nếu khả thi. chỉ bật full 60fps nếu xem chi tiết".

**Không làm:** mở trình duyệt riêng, ghi hình lại, luật hay code riêng cho từng công cụ, Firefox và Safari.

## Đã đo (27/12, macOS, Chrome 159, hồ sơ tạm)

| Câu hỏi | Kết quả |
|---|---|
| Biết tab nào đang bị điều khiển | `Target.getTargets` có cờ `attached`: đúng cả khi công cụ nối qua cổng debug lẫn qua extension (`chrome.debugger`) |
| Mirror cùng lúc với công cụ đang điều khiển | Được, ở cả hai kiểu nối |
| Bấm chuột từ phía mirror | Trang nhận được |
| Xem đầy đủ (1280 px) | 57 hình/giây, khoảng 16 MB/giây với trang nhiều chữ |
| Card nhỏ (480 px, `everyNthFrame: 12`) | 4,7 hình/giây, khoảng 155 KB/giây |
| Tab nằm sau tab khác | **0 hình**. Bật `Emulation.setFocusEmulationEnabled`: 55 hình/giây |
| Cửa sổ thu nhỏ | 18 hình/giây, bật như trên: 60 |
| Playwright tự mở trình duyệt | Nối bằng `--remote-debugging-pipe` (đọc mã 1.63), bên ngoài không vào được |

`setFocusEmulationEnabled` làm trang tưởng mình luôn đang được nhìn. Trang nào đổi hành vi khi bị ẩn thì trong lúc mirror sẽ không đổi.

**Chưa đo:** Chrome thật của người dùng, Windows, Edge, Claude in Chrome trong card.

## Người dùng thấy gì

1. Cài đặt có công tắc **Xem trình duyệt khi agent test**, mặc định tắt. Bật thì có hướng dẫn mở `chrome://inspect/#remote-debugging` và nói rõ quyền được cấp.
2. Agent điều khiển một tab thì card **Trình duyệt** hiện cạnh card việc. Mỗi card việc có tối đa một card này; các lần test sau, kể cả ở tab khác, dùng lại nó.
3. Card nhỏ chỉ để xem. Phóng to thì bấm, cuộn và gõ được, kể cả tiếng Việt.
4. Đang mirror thì card ở `working`: viền thở có sẵn, đi qua `life`. Hết lượt thì ngắt khỏi tab, giữ hình cuối.
5. Đóng card là ngừng mirror. Như các card đi kèm khác, nó không tự ra lại; card việc có nút để mở.

## Cách làm

- **`daemon/live.js` (mới):** nối tới Chrome bằng `WebSocket` có sẵn của Node 24, không thêm thư viện. Địa chỉ đọc từ `DevToolsActivePort` trong thư mục hồ sơ mặc định của Chrome và Edge.
- **Hình:** `GET /live/<card>` trả `multipart/x-mixed-replace`, hiện bằng một thẻ `<img>`. Không đi qua SSE, CSP không phải nới.
- **Hai mức:** nhỏ là 480 px, khoảng 5 hình/giây. Phóng to là tối đa 1280 px, tới 60 hình/giây; lúc đó card nhỏ dừng. Card ra khỏi màn hình hoặc app bị ẩn thì ngừng hẳn.
- **Điều khiển:** một loại tin mới qua `POST /msg`. Di chuột gộp theo khung hình.
- **Giao diện:** thêm một loại card đi kèm trong `src/beside.js`, cạnh Tiến độ và Thành quả. Không lưu vào file của bàn. `?mock` có một kịch bản với hình giả.

### Tab nào thuộc card nào

| Đầu vào | Kết quả mong đợi |
|---|---|
| Tab chuyển từ không bị điều khiển sang bị điều khiển, đúng lúc một card đang chạy công cụ MCP hoặc lệnh | Tab thuộc card đó |
| Như trên, nhưng công cụ do subagent gọi | Tab thuộc card của lượt |
| Hai card cùng đang chạy công cụ | Card gọi công cụ gần nhất |
| Không card nào đang chạy công cụ | Bỏ qua, không mirror |
| Tab đã bị điều khiển từ trước khi card chạy công cụ (người dùng đang mở DevTools) | Bỏ qua |
| Tab đã gắn với card này ở lượt trước, lượt mới lại chạy công cụ và tab vẫn bị điều khiển | Dùng lại |
| Card đang mirror mà agent mở và điều khiển tab mới | Chuyển sang tab mới, cùng một card trình duyệt |
| Tab đang mirror bị đóng | Về tab trước đó nếu còn, không thì giữ hình cuối |
| Người dùng mở DevTools đúng lúc công cụ đang chạy | Nhận nhầm. Chấp nhận: đóng card là dừng |

### Ca sai

| Đầu vào | Kết quả mong đợi |
|---|---|
| Công tắc tắt | Không đọc file, không nối gì |
| Chưa bật gỡ lỗi từ xa trong Chrome, hoặc Chrome chưa mở | Lượt chạy bình thường; phần cài đặt nói lý do |
| Người dùng từ chối hộp hỏi của Chrome | Không hỏi lại cho tới khi bật lại công tắc hoặc daemon khởi động lại |
| `DevToolsActivePort` cũ, sai dạng | Coi như chưa bật |
| Chrome tắt giữa chừng | Giữ hình cuối, lượt không bị ảnh hưởng |
| `GET /live/…` thiếu cookie, từ trang khác, hoặc nạp làm khung | 401 hoặc 403 như `/shot/` |
| Tin điều khiển cho card không mirror, tọa độ ngoài khung, loại phím lạ | Từ chối |

## Bảo mật

Đây là quyền mới của daemon nên thêm một điểm vào [ARCHITECTURE.md](../ARCHITECTURE.md) mục 7:

- Chrome không cấp quyền theo từng tab: đã cho nối thì daemon với tới được cả các trang đã đăng nhập. Vì vậy mặc định tắt, và code chỉ gắn vào tab đã nhận ra theo bảng trên.
- Chỉ dùng một danh sách lệnh cố định: xem danh sách tab, gắn, ngắt, chiếu hình, giả lập đang được nhìn, chuột, phím, chữ. Không chạy JavaScript, không đọc cookie.
- Địa chỉ nối chỉ là `127.0.0.1`, cổng và đường dẫn lấy từ file của Chrome, không nhận từ trang.
- Hình, tên tab và địa chỉ trang không ghi ra đĩa, không ghi log, không đưa cho Claude.

## Các bước

- [ ] **0. Thử với Chrome thật**, chủ dự án bấm cho phép: hộp hỏi hiện mấy lần, tab nền có ra hình không. Quá phiền hoặc không ra hình thì dừng, bàn lại phương án extension.
- [ ] **1. Daemon:** `daemon/live.js`, `/live/`, tin điều khiển, và test với một máy chủ CDP giả cho từng dòng của hai bảng.
- [ ] **2. Giao diện:** card nhỏ, phóng to, điều khiển, công tắc, kịch bản mock. Xem ở sáng và tối.
- [ ] **3. Thử thật:** Haiku cùng một công cụ trình duyệt, trên macOS và Windows. Đo CPU ở hai mức.
- [ ] **4. Tài liệu:** UI-SPEC, ARCHITECTURE, DESIGN, CAI-DAT và hai README.
