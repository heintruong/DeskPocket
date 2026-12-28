# Card Trình duyệt: xem trực tiếp tab mà agent đang test

**Trạng thái:** đã duyệt 27/12, cùng ngày đổi cách nối sang extension (chủ dự án: "Đồng ý, đổi đi"). Bước 1–4 xong, còn thử thật.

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
| Extension này điều khiển tab, extension khác mirror tab đó | 60 hình/giây ở nền, 4,8 ở mức nhỏ; bấm từ phía mirror thì trang nhận được, extension kia vẫn chạy |
| Playwright tự mở trình duyệt | Nối bằng `--remote-debugging-pipe` (đọc mã 1.63), bên ngoài không vào được |

`setFocusEmulationEnabled` làm trang tưởng mình luôn đang được nhìn. Trang nào đổi hành vi khi bị ẩn thì trong lúc mirror sẽ không đổi.

**Chưa đo:** Chrome thật của người dùng, `bsk` thật, Windows, Edge, Claude in Chrome trong card.

## Vì sao là extension

Bản đầu của plan cho daemon nối vào cổng gỡ lỗi từ xa của Chrome. Cách đó bắt người dùng tự bật ở `chrome://inspect/#remote-debugging`, và Chrome hỏi lại khi có kết nối mới. `bsk` không có lệnh chiếu trực tiếp; lấy hình qua từng công cụ cũng trái với hướng một cơ chế chung.

Trang DeskPocket nói chuyện **thẳng** với extension (`externally_connectable`), không qua daemon. Daemon không đổi và không có thêm quyền nào.

**Giới hạn đi kèm:** DeskPocket phải mở trong cùng trình duyệt và cùng hồ sơ (profile) với tab đang test, ở cổng mặc định 5180.

## Người dùng thấy gì

1. Cài đặt có công tắc **Xem trình duyệt khi agent test**, mặc định bật (đổi 27/12: cài tiện ích đã là đồng ý; mặc định tắt thì cài xong vẫn không thấy gì mà không biết vì sao). Bật mà chưa có extension thì hiện các bước cài.
2. Agent điều khiển một tab thì card **Trình duyệt** hiện cạnh card việc. Mỗi card việc có tối đa một card này; các lần test sau, kể cả ở tab khác, dùng lại nó.
3. Card nhỏ chỉ để xem. Phóng to thì bấm, cuộn và gõ được, kể cả tiếng Việt.
4. Đang mirror thì card ở `working`: viền thở có sẵn, đi qua `life`. Hết lượt thì ngắt khỏi tab, giữ hình cuối.
5. Đóng card là ngừng mirror. Như các card đi kèm khác, nó không tự ra lại; card việc có nút để mở.

## Cách làm

- **`extension/` (mới):** Manifest V3, một quyền duy nhất là `debugger`. Mã extension cố định nhờ `key` trong manifest nên trang biết gọi ai.
- **`src/live.js` (mới):** nối tới extension khi có lượt đang chạy, đoán tab thuộc card nào, chọn mức hình.
- **Hai mức:** nhỏ là 480 px, khoảng 5 hình/giây. Phóng to là tối đa 1280 px, tới 60 hình/giây. Card ra khỏi màn hình hoặc app bị ẩn thì ngừng chiếu. Phóng to: trang vẽ xong một hình thì extension mới lấy hình kế tiếp. Card nhỏ: extension nhận mọi hình, cứ 200 ms chuyển hình mới nhất (xem "Sửa sau khi thử trên Windows").
- **Card:** thêm một loại đi kèm trong `src/beside.js`, cạnh Tiến độ và Thành quả. Không lưu vào file của bàn. `?mock` có một kịch bản với hình giả.

### Tab nào thuộc card nào

| Đầu vào | Kết quả mong đợi |
|---|---|
| Tab chuyển từ không bị điều khiển sang bị điều khiển, đúng lúc một card đang chạy công cụ MCP hoặc lệnh | Tab thuộc card đó |
| Như trên, nhưng công cụ do subagent gọi | Tab thuộc card của lượt |
| Hai card cùng đang chạy công cụ | Card gọi công cụ gần nhất |
| Không card nào đang chạy công cụ | Bỏ qua, không mirror |
| Tab đã bị điều khiển từ trước khi card chạy công cụ (người dùng đang mở DevTools) | Bỏ qua |
| Tab đã bị điều khiển từ trước (công cụ giữ tab qua nhiều lượt, đo với bsk 27/12), chưa hiện ở card nào, **đổi địa chỉ** đúng lúc một card đang chạy công cụ | Tab thuộc card đó |
| Như trên, nhưng không card nào đang chạy công cụ, hoặc tab đang hiện ở một card | Bỏ qua; tab đang hiện thì ở lại card của nó |
| Tab đã gắn với card này ở lượt trước, lượt mới lại chạy công cụ và tab vẫn bị điều khiển | Dùng lại |
| Card đang mirror mà agent mở và điều khiển tab mới | Chuyển sang tab mới, cùng một card trình duyệt |
| Tab đang mirror bị đóng | Về tab trước đó nếu còn, không thì giữ hình cuối |
| Người dùng mở DevTools đúng lúc công cụ đang chạy | Nhận nhầm. Chấp nhận: đóng card là dừng |

### Ca sai

| Đầu vào | Kết quả mong đợi |
|---|---|
| Công tắc tắt | Không gọi extension |
| Chưa cài extension, trình duyệt không phải Chrome hay Edge | Lượt chạy bình thường; cài đặt nói lý do |
| Người dùng bấm Hủy trên thanh báo của Chrome | Ngừng chiếu tới hết lượt đó |
| Extension bị tắt hay tải lại giữa chừng | Giữ hình cuối, lượt không bị ảnh hưởng |
| Trang ở địa chỉ khác, hoặc khung con, gọi extension | Bị ngắt ngay |
| Trang xin chiếu một tab không bị ai điều khiển | Bỏ qua |
| Tin điều khiển khi card không phóng to, tọa độ ngoài khung, loại lạ | Bỏ qua |

### Chạy cả hai với nhau (27/12, macOS, Chrome 159 ẩn, hồ sơ tạm)

App ở `?mock` với extension thật, một extension khác đóng vai công cụ mở và điều khiển tab nằm nền: card tự ra và thở; card nhỏ 5 hình/giây, phóng to 58; bấm, gõ phím, gõ tiếng Việt qua bộ gõ, xóa và cuộn đều tới trang; trang chuyển địa chỉ thì vẫn gõ tiếp được; hết lượt thì gỡ khỏi tab và giữ hình; lần test sau dùng lại card. Console không có lỗi.

### Sửa sau khi thử trên Windows (27/12, Windows 11, Edge 159)

Card nhỏ để trống với trang đứng yên, và giữ hình cũ khi trang chỉ vẽ lại vài khung. Nguyên nhân: `everyNthFrame: 12` đếm số lần trang vẽ, trang không vẽ đủ 12 lần thì không có hình. Bản đo trên macOS dùng trang có chuyển động nên không thấy.

| Cách | Hình cuối tới card (6 lần đổi rồi đứng yên) | CPU cả trình duyệt, trang chuyển động liên tục |
|---|---|---|
| `everyNthFrame: 12` | 1/6 | 26% một nhân |
| Báo nhận chậm 200 ms | 2/6: hình tới lúc còn nợ thì Chrome bỏ luôn | 36% |
| **Báo nhận ngay, extension giữ hình mới nhất (đang dùng)** | 6/6 | 37% |

Không chiếu gì thì trang đó tốn 15%.

| Đầu vào (mức nhỏ) | Kết quả mong đợi |
|---|---|
| Nhiều hình tới trong 200 ms | Báo nhận từng hình ngay, chỉ chuyển hình mới nhất |
| Một hình rồi trang đứng yên | Hình đó vẫn tới card |
| Đang chờ chuyển thì card phóng to, tab bị gỡ hoặc trang đóng | Bỏ hình đang chờ |

### Cài cho dễ (28/12)

- **Icon:** `extension/icons/` có 16, 32, 48, 128 px, xuất từ `assets/icon.svg` (logo tự làm của app), nền trong suốt.
- **Nút sao chép** ở ⚙ → Trình duyệt, khi chưa thấy tiện ích hoặc tiện ích khác bản: địa chỉ trang tiện ích (`chrome://extensions`, Edge thì `edge://extensions`; trang web không mở được trang đó) và đường dẫn thư mục `extension`. Daemon cho biết đường dẫn trong `welcome.ext`; ở `?mock` không có daemon nên chỉ có nút đầu.
- **Chưa làm nút tải hay cài một bấm:** ngoài store, Chrome và Edge chỉ nhận tiện ích đã giải nén, mà thư mục đó đã nằm sẵn trong bản zip. Để dành tới khi đưa lên store.

| Đầu vào | Kết quả mong đợi |
|---|---|
| `welcome` có `ext` | `backend.extDir()` trả đúng đường dẫn đó |
| Chưa nối, hoặc `welcome` không có `ext` | `null`: không có nút đường dẫn |

### Hình lớn hết mức trong khung phóng to (28/12)

Chủ dự án: "card dài nhưng browser ở trong bé tí". Hai nguyên nhân: hình cuối mức nhỏ (480 px) được vẽ đúng cỡ gốc, và chiều cao hình tính bằng một con số cố định trừ đi từ cửa sổ. Giờ khung Trình duyệt luôn cao hết cửa sổ, hình lấy hết phần còn lại sau đầu khung và ô gõ, theo đúng tỉ lệ của tab (`--ar`, đặt trong `drawLive`); lề của khung này gọn hơn. Hình mức nhỏ phóng lên thì mờ hơn hình đang chiếu.

**Toàn màn hình (28/12):** nút trên thanh của khung Trình duyệt. Khung chiếm trọn cửa sổ, đầu khung, ô gõ và dòng gợi ý được cất đi, chỉ còn thanh địa chỉ và hình. Bấm **Thu lại** hoặc Esc để về khung thường; Esc lần nữa mới về card. Đây là bố cục của app, không phải chế độ toàn màn hình của trình duyệt: chế độ đó có thể bị từ chối, và giữ phím Esc.

## Bảo mật

Quyền `debugger` với tới được mọi tab, nên extension tự giới hạn, không trông vào trang:

- Chỉ nhận kết nối từ `http://localhost:5180` và `http://127.0.0.1:5180`, khung chính. Trang khác chiếm được cổng 5180 lúc DeskPocket tắt thì gọi được extension, nhưng vẫn vướng các giới hạn dưới đây.
- Chỉ gắn vào tab **đang bị một công cụ khác điều khiển**, không bao giờ vào tab DeskPocket.
- Chỉ dùng một danh sách lệnh cố định: chiếu hình, giả lập đang được nhìn, chuột, phím, chữ. Không chạy JavaScript, không đọc cookie. Trang gửi dữ liệu, không gửi tên lệnh.
- Trang đóng hoặc mất kết nối thì gỡ khỏi mọi tab.
- Hình, tên tab và địa chỉ trang chỉ nằm trong RAM của trang DeskPocket: không ghi ra đĩa, không gửi daemon, không đưa cho Claude.

## Các bước

- [x] **1. Extension** và test với `chrome` giả.
- [x] **2. Giao diện:** card nhỏ, phóng to, điều khiển, công tắc, kịch bản mock. Xem ở sáng và tối.
- [x] **3. Chạy cả hai với nhau** trên Chrome tạm, có một extension khác đóng vai công cụ.
- [x] **4. Tài liệu:** UI-SPEC, ARCHITECTURE, CAI-DAT và hai README.
- [ ] **5. Thử thật.** Đã xong trên Windows với Edge thật và `bsk` (27/12), cả MCP lẫn dòng lệnh. Còn: Chrome thật, Claude in Chrome, macOS với bản sửa card nhỏ.
