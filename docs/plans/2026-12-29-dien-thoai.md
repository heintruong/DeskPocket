# Dùng bàn từ điện thoại, nhiều máy cùng lúc

**Trạng thái:** chủ dự án duyệt 29/12 ("Duyệt plan chỉ tailscale"), kèm ba chỗ sửa đã đưa vào bản này: domain riêng, HTTPS là tùy chọn có hướng dẫn, bỏ trần giờ. Giai đoạn 0 đến 4 đã xong, đã qua ba lượt review và đã sửa. Chủ dự án thử lần đầu trên điện thoại Android ngày 30/12 và yêu cầu thêm phần "việc đã đóng: chạm là xem". `main` đã được gộp vào nhánh (`b50bf98`, `VERSION` 25); nhánh đã gộp vào `main` và đã push lên GitHub ngày 30/12 theo yêu cầu của chủ dự án. Chủ dự án thử lại trên điện thoại sau khi gộp và báo ổn. Còn lại: các điểm ở mục "Chờ chủ dự án" ngay dưới.

## Hiện trạng (30/12, sau một đêm tự chạy)

Chủ dự án cho phép trước khi ngủ: commit vào nhánh `dien-thoai` khi test qua, không gộp `main`, không push; thử trên thư mục nhà thật được, miễn không đụng phiên khác.

| Commit | Nội dung |
|---|---|
| `8ce4c17` | Giai đoạn 1 đến 4 |
| `c85e713` | Sửa theo review bảo mật (0 nghiêm trọng, 3 vừa, 7 nhỏ; sửa 9, để 1 chờ đo, kèm 1 điểm chờ quyết) |
| `ae00eab` | Sửa theo review giao diện (0 nghiêm trọng, 4 vừa, 9 nhỏ; sửa cả 13) |
| `7f91f96` | Chỉnh nốt sau lượt chạy trên Windows |
| `44d4a1f` | Việc đã đóng: chạm là xem, mở lại phải bấm nút hai lần; tin `peek` |
| `b50bf98` | Gộp `main` (`c27ec19`) vào nhánh, `VERSION` 25 |
| `1856cf8` | Sau review bản gộp: đổi chip ở card lưu thiếu cấu hình |

Mã commit ở đây là mã sau khi đẩy lên GitHub. Trước khi đẩy, địa chỉ Tailscale thật của hai máy trong file này được thay bằng địa chỉ ví dụ ở mọi commit của nhánh, vì repo là công khai; nội dung khác không đổi.

**Đã kiểm ở commit cuối `7f91f96`** (phần "chưa kiểm" nằm ở mục "Chờ chủ dự án"):

| Kiểm gì | Kết quả |
|---|---|
| macOS, `node scripts/test.mjs` | Qua 21 bài; `check.mjs` đạt |
| macOS, `scripts/ui-check.mjs`, ở `ae00eab` | Qua 48 bước (lúc đó kịch bản có 48), console không lỗi; đã xem ảnh sáng và tối. Chưa chạy lại trên macOS ở `7f91f96` |
| Windows (Dev PC, Node 24), `node scripts/test.mjs` lúc máy rảnh | 5 lần chạy: 4 lần qua 21 bài (daemon 410 qua, 0 trượt, 6 bỏ qua), 1 lần trượt một ca chập chờn có sẵn của `main` (dòng dưới) |
| Windows, `scripts/ui-check.mjs` (Edge không giao diện) | Qua 50 bước, 35 ảnh đã xem |
| Claude thật (Haiku), ở `ae00eab`, lái thẳng giao thức | 3 lượt đều qua; bản `main` đọc được file do nhánh ghi; `~/.deskpocket` trả lại khớp từng byte |

Ca chập chờn trên Windows: `daemon/test/sessions.test.mjs`, ca "tạo ảnh, PDF, video…", thiếu `có sẵn.png` trong danh sách file đổi. `daemon/changes.js` nhận ra file đổi bằng mốc sửa cộng với cỡ file; ca test ghi đè ngay một file bằng nội dung khác **cùng cỡ**. Đo trên Dev PC: ghi đè như vậy thì mốc sửa không đổi ở 1814/2000 lần (macOS: 0/2000). Nhánh này không sửa `changes.js`, `made.js` hay ca test đó, và `main` vẫn giữ nguyên cả hai, nên `main` cũng có ca này. Chạy riêng ca đó 40 lần thì qua cả 40: chỉ trượt khi chạy cả bộ, nên nguyên nhân trên là suy ra từ số đo, chưa tái hiện được theo ý muốn. Chưa sửa: việc của `main`, làm ở nhánh riêng.

Hai lần chạy đầu trên Windows ở `7f91f96` hỏng (ba ca "chờ mãi không thấy") là lúc Dev PC đang chạy test của các phiên khác, CPU 100%; ba ca đó chạy riêng ngay sau đều qua 5/5.

**Sau khi gộp `main` (`b50bf98`):** macOS qua 22 bài (daemon 797 qua, 0 trượt, 20 bỏ qua), phiên chính và bên review mỗi bên tự chạy một lần; Windows qua 22 bài cả 3 lần (daemon 728 qua, 49 bỏ qua) và `ui-check` qua 93 bước, theo lời session gộp. Review độc lập bản gộp: không lỗi chặn, hai điểm nhỏ đã sửa (đổi chip ở card lưu thiếu cấu hình; plan ghi trạng thái cũ). Chưa thử với Claude thật sau khi gộp.

**Khác với thiết kế bên dưới** (code và `docs/` là bản đúng):

- Mỗi thiết bị ở một cửa mở tối đa **5 trang**, tổng vẫn 8: trình duyệt chỉ có 6 kết nối tới một địa chỉ, trang thứ 6 làm mọi `POST` treo, kể cả nút Dừng.
- Khóa thiết bị ở cửa http **gắn với địa chỉ máy đã ghép**; khóa ghép qua HTTPS chỉ dùng ở cửa HTTPS.
- File lưu là `remote-<cổng chính>.json`, không phải `remote.json`.
- Cấu hình của card (model, chế độ, mức suy nghĩ, thư mục) do daemon giữ; trang chỉ gửi chip người dùng đã đổi. Tin mới `cfg`.
- Cổng chính từ chối yêu cầu mang header của proxy (siết thêm).
- `VERSION` của bản gộp là 25 (nhánh từng dùng 19 và 20, `main` từng tới 24).
- Sau khi gộp `main`: cấu hình card của nhánh và tin `pick` của `main` là một cơ chế. Daemon giữ một bản, `pick` mang phần vừa đổi và phát `cfg` tới mọi trang. Bỏ khỏi giao thức: `split.cfg`, `root.msg`, `root.folder` (nay là `root.cfg.folder`), `status`, `bye`.
- Trên máy cảm ứng, Enter là xuống dòng và gửi bằng nút (phiên chính quyết; plan không nói tới).
- Máy tính bảng vẫn là canvas, theo `DESIGN.md`; chỉ cửa sổ hẹp dưới 640px mới vào chế độ điện thoại.
- Thư viện QR là `uqr` 0.1.3 (MIT), trùng mã băm với gói trên npm.
- Địa chỉ của thiết bị được gửi cho trang ở cổng chính để hiện trong danh sách; trang từ xa không nhận.

**Chờ chủ dự án:**

1. **Thiết bị đã ghép và hai tính năng mới của `main`** (review bản gộp nêu, chưa chặn gì): `term-list`, `term-open` cho điện thoại xem tên, thư mục và nội dung 50 phiên Claude Code gần nhất, kể cả phiên chưa từng lên bàn; `bring` ("Đưa về") ghi vào thư mục chính bằng một lần chạm. Thiết bị đã ghép vốn chạy được lệnh trên máy nên đây không phải quyền mới. Bên review nghiêng về giữ nguyên phần phiên Claude Code và cho "Đưa về" bấm hai lần trên điện thoại.
2. **Thử tiếp trên điện thoại thật** (giai đoạn 5). Lần đầu (30/12, Android, bản trước khi gộp): quét mã QR và vào bàn được, mở lại được việc đã đóng. Lần hai (30/12, bản sau khi gộp, DeskPocket chạy lại ở đúng cổng cũ): chủ dự án thử và báo ổn, không nêu chi tiết từng bước hay thiết bị. Phiên chính không tự thử được trên iPhone (không điều khiển được cửa sổ iPhone Mirroring), nên chưa có số đo nào của iOS do máy ghi lại.
3. **Trang ở cổng khác cùng địa chỉ Tailscale chiếm được chỗ của bàn** qua `GET /events` trên đường http (không đọc được nội dung). Cách chặn bằng `Referer` cần đo trên iOS trước.
4. **`--pair` in mã ghép ra stdout**, có thể lọt vào log dịch vụ (mã sống 5 phút, dùng một lần).
5. **Đường HTTPS** qua `tailscale serve` hay proxy thật mới có test tự động, chưa chạy thật.

## Lời chủ dự án (29/12)

- "Tôi muốn làm việc với desk đang chạy qua điện thoại."
- "Ở gần hoặc ở xa máy, muốn kiểm tra các task đang thực hiện, thêm task mới mà không cần phải túc trực bên máy tính, như chức năng remote của Claude thôi."
- "Hiện tại cứ dùng giải pháp qua Tailscale. Mobile giao diện sao cho hiệu quả trong công việc là được, không cần kéo thả."
- Về bản nháp đầu: "Chỉ có thể một máy hoạt động mỗi lúc thôi sao? Không thể song song các máy?"
- "Giao diện điện thoại thì cập nhật lại vì vừa thêm chức năng gom nhóm, search và auto sắp xếp."
- "Có thể để app mở một QR ở mục kết nối để điện thoại vào, app tự detect các mạng như Tailscale, cho người dùng chọn, bảo mật mỗi kết nối qua một mã khóa, chứng chỉ HTTPS bỏ qua, đâu phải người dùng nào cũng biết bật. Mac và điện thoại đã có Tailscale từ trước."
- Khi duyệt: "Nếu người dùng host app trên một server/VPS và muốn truy cập qua domain được trỏ vào thì sao?"
- "HTTPS không bỏ nữa, chỉ là optional, hướng dẫn người dùng thiết lập Tailscale và HTTPS cho Tailscale trong một trang, section trong tab Kết nối, gọn vào, có instruction cho người dùng biết có hướng dẫn càng tốt."
- "Chừng nào máy chạy daemon còn mở thì app còn dùng được, không set tối đa giờ hoạt động."

## Mục tiêu

1. **Nhiều trang cùng mở một bàn, cùng lúc.** Trang trên máy, điện thoại, máy thứ hai: trang nào cũng thấy bàn đang sống và làm được việc, không trang nào đẩy trang nào ra.
2. **Điện thoại vào bàn bằng quét một mã QR** ở Cài đặt → Kết nối. Không cần HTTPS, không cần gõ lệnh. HTTPS là bước tùy chọn, có hướng dẫn ngay trong mục đó; cùng cơ chế ấy dùng được cho domain riêng trỏ vào một server.
3. **Trên điện thoại:** xem card nào đang chạy, xong, đang chờ mình; mở một card để đọc, hỏi tiếp, trả lời, duyệt; giao việc mới.
4. **Rời hết các trang thì việc vẫn chạy**; mở lại thì thấy đúng trạng thái lúc đó.

## Không làm ở lần này

- App riêng cho iOS hay Android. Muốn có biểu tượng thì "Thêm vào màn hình chính".
- Dịch vụ hosted hay máy chủ đứng giữa (`AGENTS.md` mục 6).
- **Thông báo đẩy** lúc trang đang đóng: cần một máy chủ đẩy, và trên iOS cần cài trang thành app. Phải tự mở trang để xem. Đây là chỗ kém Remote của Claude rõ nhất. (Có HTTPS thì thông báo của trình duyệt chạy được lúc trang đang mở, như trên máy.)
- Giữ máy thức. Máy ngủ thì mọi thứ dừng.
- Hai người cùng sửa một thứ trong cùng một giây: người gửi sau thắng (xem phần B).
- Trên điện thoại: kéo thả, xếp canvas, đường nối, ghi chú tay, tiện ích trên bàn, radio, tạo hay sửa khung, "Sắp xếp lại bàn", đổi phong cách và nhân vật, thêm bớt tab, đăng nhập, "Hiện trong thư mục".

## Điều tra (29/12)

Hai agent đã đọc code theo plan này; các dòng dưới là điều đã đối chiếu với code.

**Daemon hôm nay chỉ có một trang:**

- Một biến `sse`, `emit` chỉ ghi vào đó; trang mới vào thì trang cũ nhận `bye` (`daemon/server.js`).
- Trang rời đi **hoặc bị chiếm** thì `disconnectAll()` dừng mọi lượt và từ chối mọi quyết định (`daemon/sessions.js`). Luật "không ai xem thì không gì chạy".
- Mỗi lần có trang nối vào, `play` phát lại cả bàn qua `emit` chung. `play` **sửa bản ghi**: lượt đang chạy thành "Đã dừng". Phát cho mọi trang thì trang đang mở sẽ gỡ bàn, và lúc gỡ nó gửi câu trả lời hủy cho các quyết định đang mở.
- Mọi trang dùng chung một cookie `dp`, nên daemon không biết tin `POST` đến từ trang nào.
- Hai công tắc `auto` là một giá trị chung trong RAM.

**Việc một trang làm mà trang khác không biết** (daemon chỉ trả `ok` cho trang gửi):

| Việc | Trang khác thấy gì hôm nay |
|---|---|
| Hỏi câu mới, gõ vào card rảnh, thử lại, tách việc, dừng, mở lại, xóa hẳn | thấy đủ (`root`, `child`, `turn`, `update`, `restore`, `closed`) |
| Gõ vào card **đang bận** | không thấy tới khi Claude đọc câu đó |
| Trả lời một quyết định | không thấy; thiếu cả dòng mốc "Bạn đã cho phép…" |
| Đóng card | không thấy: không có tin "card đã đi" |
| Bố cục (`view`) | không thấy |
| Bật tắt `auto`, hình thu nhỏ (`thumb`) | không thấy |
| Tên và hình của file đính kèm trong câu hỏi | không thấy: `turn` không mang |

**Bố cục (`view`)** gồm: camera; với mỗi card là chỗ, cỡ, ô nhân vật, cờ "Mới xong", nháp, chỗ các card ghim; ghi chú (không có id); khung. Trang gửi **cả** `view` mỗi giây khi có đổi. Daemon gộp `cards` theo từng card, còn camera, ghi chú, khung thì thay cả cụm bằng bản của trang gửi sau. Hai trang cùng mở thì trang có bản cũ chỉ cần dời một card là xóa ghi chú và khung của trang kia.

**Trang** cũng coi mất kết nối là đã dừng: `lost()` đổi card đang chạy sang lỗi (`src/bridge.js`).

**Cài đặt** nằm ở `localStorage` của từng trình duyệt (`src/look.js`).

**Trên máy này** (đã xem 29/12): Tailscale đã cài (`/Applications/Tailscale.app`, lệnh `tailscale` chưa có trong `PATH`), địa chỉ `100.101.102.103` ở `utun9`. Node còn thấy `en0` (Wi-Fi), hai `bridge` của máy ảo và một VPN khác ở `utun10` `10.49.0.2`.

**Trên đường http, không bật HTTPS** (trang mở bằng `http://<địa chỉ>:<cổng>`) thì:

- `crypto.randomUUID()` không có. Trang dùng nó ở `src/bridge.js`, `src/app.js`, `src/groups.js`: phải thay bằng một hàm dùng `crypto.getRandomValues`.
- Trình duyệt không gửi header `Sec-Fetch-*`. Lớp chặn bằng `Sec-Fetch-Site` và `Sec-Fetch-Dest` không còn ở cổng từ xa; còn lại `Host`, `Origin`, cookie `SameSite=Strict`, `X-Frame-Options`, CSP.
- Không có thông báo hệ thống, không có `navigator.clipboard`, cookie không đặt được cờ `Secure`.
- Qua Tailscale thì đường truyền vẫn được Tailscale mã hóa giữa hai máy. Qua Wi-Fi thường thì **không**: ai nghe được mạng đó là lấy được khóa thiết bị.

**Chưa đo, phải đo ở giai đoạn 0:** các header trình duyệt điện thoại thật sự gửi qua http tới một địa chỉ IP; iOS và Android khóa màn hình thì SSE đứt và nối lại ra sao; Chrome Android có chặn hay cảnh báo trang http không; cookie có còn sau khi "Thêm vào màn hình chính" không; cỡ dữ liệu của một bàn thật.

## Thiết kế

### A. Nhiều trang cùng lúc

- Daemon giữ **một tập kết nối**, tối đa 8. Tin về bàn phát cho mọi trang. Không còn chiếm kết nối, không còn `bye` vì trang khác.
- Mỗi kết nối `/events` nhận một `page` (mã ngẫu nhiên) trong `welcome`. Mọi `POST` mang header `dp-page`; trang đó không còn nối thì 409 như hôm nay. Trả lời của `files`, `dirs` chỉ về trang đã hỏi.
- **Trang mới vào nhận một bản chụp của riêng nó**, các trang khác không bị đụng tới. Bản chụp lấy từ bản ghi **mà không sửa bản ghi**: card đang chạy vẫn `working`, chữ đang chạy tới đâu hiện tới đó, kèm chữ bận (`busy`), giới hạn dùng, trạng thái `auto`, rồi các quyết định đang mở (lấy từ hàng quyết định trong RAM, không ghi vào lịch sử lượt lần hai, không kêu chuông lần hai). Chụp và vào danh sách phát trong cùng một nhịp, để chữ đang chạy không lặp hay hụt.
- `root`, `child`, `restore` mang `by` (`page` đã yêu cầu). Chỉ trang đó xếp chỗ cho card mới và trượt camera tới; các trang khác nhận chỗ qua đồng bộ bố cục.
- Âm thanh và hiệu ứng: mỗi trang theo cài đặt của chính nó.

**Khi nào dừng.** "Kết nối" là công tắc ở phần C, mặc định tắt.

| Kết nối | Sự kiện | Lượt đang chạy | Quyết định đang mở |
|---|---|---|---|
| bất kỳ | một trang rời, còn trang khác | chạy tiếp | giữ nguyên |
| tắt | trang cuối cùng rời | dừng và giữ (như hôm nay) | từ chối (như hôm nay) |
| bật | trang cuối cùng rời | chạy tiếp | chờ |
| bật | quyết định mới mở lúc không có trang | chạy tới đó thì chờ | chờ, hiện khi có trang vào |
| bất kỳ | `POST /msg` từ trang không còn nối | 409 | |
| bất kỳ | trang thứ 9 xin vào | 503, trang báo "Đã đủ 8 nơi đang mở bàn này" | |
| bất kỳ | tắt daemon | như hôm nay | như hôm nay |
| bất kỳ | không còn trang nào | `auto` về tắt (như hôm nay) | |

- **Không có trần giờ** (chủ dự án chốt 29/12): chừng nào máy chạy daemon còn mở thì việc còn chạy và bàn còn vào được. Hệ quả biết trước: một lượt đang chờ bạn trả lời sẽ chờ mãi và giữ khóa thư mục của nó tới khi có người trả lời hoặc bấm Dừng.
- Phía trang: mất kết nối thì card đang chạy **không** đổi sang lỗi, chỉ có chấm kết nối và một dòng báo. Nối lại thì lấy bản chụp của daemon, rồi gửi lại các thay đổi bố cục của mình mà daemon chưa nhận.

### B. Đồng bộ giữa các trang

Daemon là nguồn sự thật; việc gì một trang làm thì mọi trang thấy. Tin mới từ daemon:

| Tin | Khi nào | Trang làm gì |
|---|---|---|
| `queued {card, id, text, atts: [{name, kind}]}` | một trang gõ vào card đang bận | hiện câu đang chờ; đã có `id` đó thì bỏ qua |
| `turn` thêm `atts: [{name, kind}]` | như cũ | hiện tên file đính kèm |
| `answered {card, ask, value, note}` | một trang trả lời quyết định | đóng thẻ, ghi dòng mốc; đổi chế độ nếu là duyệt kế hoạch |
| `gone {cards}` | một trang đóng card (cả nhánh) | gỡ các card đó, không gửi gì lại |
| `thumb {card, shot, data}` | daemon nhận bản nhỏ đầu tiên | dùng luôn, không tự làm lại |
| `auto {cmd, mcp}` | có trang đổi công tắc, và trong bản chụp | hiện đúng trạng thái của daemon |
| `view {acct, …phần đã đổi, by}` | một trang gửi bố cục | áp phần đó; `by` là mình thì bỏ qua |

**Bố cục gửi theo từng phần.** Trang chỉ gửi phần **nó vừa đổi**: từng card (theo id), `notes`, `groups`, `cam`. Daemon gộp theo đúng phần nhận được rồi phát cho các trang khác.

| Trang A | Trang B | Kết quả |
|---|---|---|
| dời card 1 | dời card 2 | cả hai chỗ đều giữ |
| dời card 1 | đổi tên một khung | cả hai đều giữ (hôm nay: bản khung cũ của A xóa tên mới) |
| dời card 1 | dời card 1, sau A | chỗ của B |
| sửa ghi chú | sửa ghi chú khác trong cùng giây | bản `notes` gửi sau thắng |
| gõ nháp ở card 1 | đang đứng trong ô gõ của card 1 | B giữ chữ của mình, không bị thay giữa chừng |
| gõ nháp ở card 1 | không đứng ở card 1 | B thấy nháp của A |
| xem một card "Mới xong" | | cờ tắt ở mọi trang |
| đổi camera | | lưu như cũ, **không** phát cho trang khác |
| gửi thiếu `groups` | | khung giữ nguyên (hôm nay: xóa hết khung) |

`ponytail:` ghi chú và khung thay cả cụm, người gửi sau thắng. Khi hai người thật sự cùng sửa một bàn thì cho ghi chú một id và gộp từng cái.

Giới hạn biết trước: Thử lại một lượt có file đính kèm chỉ làm được ở trang đã gửi file đó; trang khác nhận `att-gone`.

### C. Kết nối

**Mục "Kết nối" trong Cài đặt** (chỉ trang trên máy thấy đủ):

1. Công tắc **Cho thiết bị khác vào bàn này**, kèm dòng nói thẳng: bật thì việc chạy cả khi không còn trang nào mở.
2. **Chọn mạng.** Daemon tự dò các mạng của máy và đưa danh sách: tên, địa chỉ, nhãn. Mạng riêng như Tailscale ghi "đã mã hóa" và được chọn sẵn. Wi-Fi hay mạng dây thường vẫn hiện, ghi "không mã hóa, chưa dùng được", không chọn được.
3. **Thêm thiết bị:** hiện mã QR và đường dẫn chép được, đếm ngược 5 phút. Thiết bị vào được thì khung tự đóng, báo "iPhone đã kết nối".
4. **Danh sách thiết bị:** tên, lần cuối thấy, đang mở hay không, nút **Gỡ**.
5. **Địa chỉ HTTPS (tùy chọn):** một ô dán địa chỉ `https://…`. Có thì mã QR dùng địa chỉ này.
6. **Hướng dẫn**, gọn trong chính mục này, mở ra khi cần. Một dòng luôn thấy ở đầu mục chỉ tới nó: "Chưa dùng Tailscale bao giờ? Xem hướng dẫn 3 bước". Daemon không dò thấy mạng riêng nào thì hướng dẫn tự mở sẵn.

**Nội dung hướng dẫn** (lời cuối cùng viết ở giai đoạn 4, theo [DESIGN.md](../DESIGN.md) mục 9):

- **Vào bàn từ điện thoại, 3 bước:** cài Tailscale trên máy này và trên điện thoại, đăng nhập cùng một tài khoản · bật công tắc ở trên, chọn mạng Tailscale · bấm Thêm thiết bị rồi quét mã.
- **Thêm HTTPS (không bắt buộc), 2 bước:** chạy `tailscale serve --bg <cổng từ xa>` trên máy này (lệnh có nút chép; tailnet chưa bật HTTPS thì lệnh in ra một đường dẫn để bật, theo tài liệu Tailscale) · dán địa chỉ `https://<tên-máy>.<tailnet>.ts.net` mà lệnh in ra vào ô Địa chỉ HTTPS. Một câu nói được gì: thông báo của trình duyệt, nút chép, và thêm một lớp chặn trang web lạ.
- **Dùng domain riêng** (server, VPS): một đoạn ngắn, xem "Domain riêng" bên dưới.

Trên điện thoại: quét QR là vào thẳng bàn. Thiết bị chưa ghép hoặc đã bị gỡ mở địa chỉ thì thấy một trang: "Thiết bị này chưa được kết nối. Trên máy, mở Cài đặt → Kết nối rồi quét mã."

Chấm kết nối trên mọi trang có thêm dòng "N nơi đang mở bàn này".

**Hai cổng, hai phía.** Cổng chính (5180) **không đổi gì**: vẫn chỉ `127.0.0.1`, vẫn chỉ `Host`/`Origin` localhost. Khi Kết nối bật, daemon nghe thêm **cổng từ xa** (cổng chính cộng 1, đổi bằng `--remote-port N`) **trên đúng địa chỉ của mạng đã chọn**, không phải mọi mạng. Yêu cầu tới cổng nào thì thuộc phía đó; ở cổng từ xa mọi thứ đều cần khóa thiết bị.

Cổng từ xa có hai đường vào, bật riêng từng đường:

- **Trực tiếp (http):** daemon nghe ở `<địa chỉ mạng riêng>:<cổng từ xa>`. Điện thoại mở `http://100.101.102.103:5181`.
- **Qua HTTPS (tùy chọn):** daemon nghe thêm ở `127.0.0.1:<cổng từ xa>`; đứng trước là một proxy lo chứng chỉ và chuyển về đó (`tailscale serve`, hoặc reverse proxy của người dùng). Điện thoại mở địa chỉ `https://…` đã khai. Proxy phải giữ nguyên header `Host`.

| Cổng | `Host` | `Origin` (khi có) | Kết quả |
|---|---|---|---|
| 5180 | `localhost:5180`, `127.0.0.1:5180` | `http://localhost:5180` | phía máy, như cũ |
| 5180 | `100.101.102.103:5181`, tên khác | bất kỳ | 403 (như cũ) |
| 5181 | `100.101.102.103:5181` | `http://100.101.102.103:5181` | phía từ xa, đường trực tiếp |
| 5181 | `mac.tail1234.ts.net` (đúng địa chỉ HTTPS đã khai) | `https://mac.tail1234.ts.net` | phía từ xa, đường HTTPS |
| 5181 | `MAC.Tail1234.ts.net` | | như trên (so chữ thường) |
| 5181 | `mac.tail1234.ts.net`, khi chưa khai địa chỉ HTTPS | bất kỳ | 403 |
| 5181 | `localhost:5181`, `127.0.0.1:5181`, `evil.com`, `mac.tail1234.ts.net.evil.com` | bất kỳ | 403 |
| 5181 | `100.101.102.103:5181` | `http://localhost:5180`, `https://mac.tail1234.ts.net`, `http://evil.com` | 403 (`Origin` phải cùng đường với `Host`) |
| 5181 | `mac.tail1234.ts.net` | `http://mac.tail1234.ts.net`, `http://100.101.102.103:5181` | 403 |
| 5181 | `POST` thiếu `Origin` | | 403 (như cũ) |

Trên đường HTTPS: cookie có thêm `Secure`, và các lớp `Sec-Fetch-*` áp dụng như ở cổng chính.

**Dò mạng** (hàm thuần, từ `os.networkInterfaces()`):

| Giao diện mạng | Kết quả |
|---|---|
| `lo0` `127.0.0.1` (nội bộ) | bỏ |
| `utun4` `100.101.102.103` | `{addr, name: 'Tailscale', kind: 'private'}` |
| `100.64.0.0`, `100.127.255.255` (hai mép dải `100.64.0.0/10`) | `private` |
| `100.63.255.255`, `100.128.0.0` (ngoài dải) | `lan` |
| `en0` `192.168.1.20` | `{addr, name: 'en0', kind: 'lan'}` (trên Windows `name` là "Wi-Fi") |
| `utun10` `10.49.0.2` (VPN khác), `bridge100` `192.168.139.3` (máy ảo) | `lan` |
| `169.254.x.x` | bỏ |
| mọi địa chỉ IPv6 | bỏ |
| không có gì | `[]` |

`ponytail:` chỉ nhận ra Tailscale qua dải địa chỉ. Mạng riêng khác (ZeroTier, WireGuard tự dựng) hiện là "không mã hóa"; thêm cách nhận ra khi có người dùng.

**Bật, tắt** (tin `remote-set`, chỉ nhận ở cổng chính):

Tin là `{on, addr, https}`; `addr` và `https` đều có thể `null`, nhưng bật thì phải có ít nhất một.

| Tin | Kết quả |
|---|---|
| `{on: true, addr}`, `addr` có trong danh sách vừa dò, loại `private` | nghe ở `addr:<cổng từ xa>`, lưu lại |
| như trên, loại `lan` | từ chối `remote-plain` |
| `addr` không có trong danh sách (`0.0.0.0`, `127.0.0.1`, một tên máy, không phải chuỗi) | từ chối `remote-bad` |
| `https: 'https://mac.tail1234.ts.net'` | nghe thêm ở `127.0.0.1:<cổng từ xa>`, lưu lại |
| `https: 'https://desk.example.com/'` · `'https://desk.example.com:8443'` | nhận, lưu không có `/` cuối · nhận |
| `https: 'http://desk.example.com'` | từ chối `remote-bad` (tên máy thì phải là https) |
| `https` có đường dẫn, `?`, `#`, `user:pass@` | từ chối `remote-bad` |
| `https: 'https://localhost'`, `'https://127.0.0.1'`, `'https://[::1]'` | từ chối `remote-bad` |
| `https` không phải chuỗi, dài quá 253 ký tự | từ chối `remote-bad` |
| `{on: true, addr: null, https: null}` | từ chối `remote-bad` |
| cổng từ xa đang bị chiếm | từ chối `remote-port` |
| `{on: false}` | đóng cổng, đóng các trang từ xa; **giữ** danh sách thiết bị |
| bất kỳ, gửi ở cổng từ xa | từ chối `remote-local` |
| lúc khởi động, địa chỉ đã lưu không còn trên máy (Tailscale chưa chạy) | trạng thái `net-gone`, thử lại mỗi 30 giây; thiết bị giữ nguyên |

**Ghép: mỗi thiết bị một khóa.** Lưu ở `~/.deskpocket/remote.json` (`0600`): `{version, on, addr, https, devices: [{id, name, hash, at, seen}]}`; chỉ lưu SHA-256 của khóa.

- `remote-pair` (chỉ ở cổng chính) trả `{url, until}`; `url` là `<địa chỉ HTTPS nếu đã khai, không thì http://<addr>:<cổng>>/#<mã ghép>`, mã ghép 128 bit ngẫu nhiên, sống 5 phút, dùng một lần. Phần sau `#` không đi trong yêu cầu HTTP, nên không nằm trong log nào. Xin mã mới thì mã cũ chết. Đã đủ 5 thiết bị thì từ chối `remote-full`.
- Trang ghép (`src/pair.html`, `src/pair.js`) đọc mã sau `#`, gửi `POST /pair {code, name}`, rồi vào bàn. `name` do trang đoán từ trình duyệt ("iPhone", "Android"…).

| `POST /pair` ở cổng từ xa | Kết quả |
|---|---|
| mã đúng, còn hạn | 200; `Set-Cookie: dpd=<32 byte ngẫu nhiên>; HttpOnly; SameSite=Strict; Path=/; Max-Age=90 ngày` (thêm `Secure` trên đường HTTPS); mã hết dùng |
| mã đó gửi lần hai · mã sai · quá 5 phút · chưa xin mã nào | 403 |
| `Origin` thiếu hoặc sai | 403 |
| thân không phải JSON · quá 1 KB | 400 · 413 |
| `name` trống, quá 40 ký tự, có ký tự điều khiển | dọn như tên file đính kèm; trống thì "Thiết bị" |
| gọi ở cổng chính | 404 |

| Cookie `dpd` ở cổng từ xa | Đường | Kết quả |
|---|---|---|
| không có, sai, hoặc của thiết bị đã gỡ | `GET /`, `GET /src/pair.js`, `POST /pair` | trang ghép · phục vụ |
| như trên | mọi đường khác | 401 |
| đúng | `GET /` | `index.html` kèm cookie `dp` |
| đúng | `/events`, `/msg`, `/blob`, `/shot`, `/made`, file tĩnh | xét `dp` và `Origin` như cũ; thiếu `dp` thì 401 |
| đúng, rồi bị gỡ lúc đang nối | | SSE của nó đóng ngay; lượt chạy tiếp theo bảng A |

- So khóa bằng `timingSafeEqual` trên SHA-256. Daemon khởi động lại thì thiết bị tải lại trang và nhận `dp` mới, không phải ghép lại.
- `remote-set`, `remote-pair`, `remote-drop {device}`, `remote-nets` chỉ nhận ở cổng chính: cầm được điện thoại không ghép thêm được thiết bị.
- Daemon báo trang: `remote {on, addr, port, state, devices: [{id, name, at, seen, live}], side}` trong bản chụp và mỗi khi đổi. `side` là `local` hoặc `remote`, để trang ẩn thứ chỉ có nghĩa trên máy ("Hiện trong thư mục", đăng nhập, mục Kết nối).
- Mã QR vẽ ở trang. Cần **một thư viện QR nhỏ giấy phép MIT** chép vào `src/vendor/` như lit-html; chọn cụ thể ở giai đoạn 3, ghi nguồn và giấy phép.
- Khóa thiết bị gắn với địa chỉ đã ghép: ghép qua http rồi mới thêm HTTPS thì thiết bị phải quét lại một lần (cookie của hai địa chỉ là hai thứ khác nhau).

**Domain riêng** (app chạy trên một server hay VPS, domain trỏ vào đó). Đây là đường HTTPS ở trên, không có cơ chế riêng:

- Người dùng tự dựng một reverse proxy có chứng chỉ (Caddy, nginx…) chuyển `https://desk.example.com` về `127.0.0.1:<cổng từ xa>`, giữ nguyên `Host`, rồi khai địa chỉ đó. Với domain thì HTTPS là **bắt buộc**: daemon không nhận địa chỉ `http://` có tên máy.
- Server thường không có trình duyệt để mở Cài đặt, nên daemon nhận hai cờ dòng lệnh: `--remote-https <địa chỉ>` (bật Kết nối với địa chỉ đó, như `remote-set`) và `--pair` (in một đường dẫn ghép ra terminal, như `remote-pair`). Cùng các bảng ở trên, không có luật riêng.
- **Rủi ro phải nói rõ trong hướng dẫn:** domain công khai thì cả internet gõ được vào cổng đó. Thứ đứng giữa internet và quyền chạy lệnh trên server là khóa thiết bị (256 bit) và mã ghép (128 bit, 5 phút, một lần). Hướng dẫn khuyên vẫn nên đặt sau một mạng riêng, hoặc thêm một lớp đăng nhập ở reverse proxy.
- Lần này **không thử trên một VPS thật**; chỉ có test tự động cho đường HTTPS và hai cờ.

### D. Giao diện điện thoại

Cùng một trang `index.html`, vào **chế độ điện thoại** khi màn hình hẹp (đề xuất: dưới 640px). Vẫn `src/card-view.js`, `desk` API, `life`, token.

- **Màn hình chính là ô Tìm card mở sẵn, kín màn hình** ([plan tìm card và khung](2026-12-29-tim-kiem-va-khung.md)): ô gõ ở trên, hàng lọc **Tất cả · Cần bạn · Đang chạy · Xong · Đã đóng**, danh sách ở dưới. Chưa gõ gì thì là mục lục cả bàn. Dùng lại `find` (`src/find.js`) và phần gom dòng của `src/search.js`: khớp không dấu, tìm cả trong câu hỏi và câu trả lời, việc đã đóng có nút Mở lại.
- **Danh sách chia theo khung.** Mỗi khung một đoạn mang tên khung, chạm tên để gập hay mở; card ngoài khung nằm ở đoạn cuối. Đoạn nào có card Cần bạn thì hiện số. Khung đang gập trên bàn thì đoạn của nó bắt đầu ở dạng gập. Gập mở trên điện thoại là của riêng điện thoại, **không** gập khung trên bàn.
- **Thứ tự** trong mỗi đoạn: card Cần bạn lên đầu, rồi theo **mới nhất** hoặc **theo tên**, cùng hai cách của nút "Sắp xếp lại bàn". Chỉ đổi thứ tự hiển thị, không xếp lại bàn.
- **Mỗi dòng:** nhân vật của card, chấm trạng thái, tên việc, chữ bận hoặc lỗi, chip thư mục, đoạn trích khi đang tìm. Card nhánh thụt vào dưới card cha. Dòng đang xin quyền hiện đủ nội dung và nút ngay trên dòng, như dải "Việc của bạn" (dùng lại `agRow`, `act`).
- **Trên cùng:** các tab tài khoản và chấm kết nối. **Dưới cùng, luôn thấy:** ô giao việc mới với chip thư mục, model, chế độ, mức suy nghĩ, nút đính kèm.
- **Chạm một dòng:** card mở kín màn hình, đúng card trên máy (khung chat, vùng quyết định, todo, bước tiếp theo, Thành quả, sản phẩm, ô gõ; đóng, dừng, thử lại, rẽ nhánh, tách việc). Nút quay lại về danh sách.
- Card tạo từ điện thoại nằm ngoài khung, được xếp chỗ trên bàn như card mới. Điện thoại không tự ghim sản phẩm ra bàn và không đổi chỗ card nào.
- **Cài đặt là của từng thiết bị**, như hiện nay: phong cách, âm thanh, model và chế độ mặc định. Hai công tắc `auto` thì theo daemon (phần B).
- Cỡ chạm tối thiểu 44px; ô gõ không bị bàn phím che; tôn trọng `env(safe-area-inset-*)`. Nút chép dùng cách không cần `navigator.clipboard`, hoặc ẩn.
- Chất lượng hình ảnh theo [DESIGN.md](../DESIGN.md); kiểm cả sáng và tối.

## Các giai đoạn

Mỗi giai đoạn một session phụ (`AGENTS.md` mục 4, điểm 8), cùng nhánh `dien-thoai`. Giai đoạn 1 và 2 có ích ngay cả khi chưa có điện thoại: mở hai tab trên máy là thử được.

| # | Việc | Ai | Xong khi |
|---|---|---|---|
| 0 | Đo thật: một script tạm nghe ở địa chỉ Tailscale của Mac, phục vụ một trang và một luồng SSE, in ra header. Chủ dự án mở bằng điện thoại. Đo thêm đường HTTPS qua `tailscale serve` (cần chủ dự án đồng ý chạy lệnh đó trên máy): `Host` daemon nhận được, kể cả khi máy khách gửi `Host` giả | phiên chính, cùng chủ dự án | Có số đo cho mọi dòng "chưa đo" ở trên, ghi vào plan này |
| 1 | Phần A: tập kết nối, `page`, bản chụp sống, luật khi nào dừng; trang bỏ `bye` và `lost()` kiểu cũ | Opus | Mỗi dòng bảng A là một ca test; hai tab cùng mở, tải lại một tab giữa lúc một lượt đang chạy và đang xin quyền, tab kia không đổi gì |
| 2 | Phần B: tin đồng bộ, bố cục từng phần | Opus | Mỗi dòng hai bảng B là một ca test; hai tab: gõ, trả lời, đóng, dời, gom khung ở tab này thì tab kia thấy |
| 3 | Phần C: cổng từ xa, dò mạng, ghép, gỡ; hàm thay `randomUUID` | Opus (bảo mật) | Mỗi dòng các bảng C là một ca test |
| 4 | Phần D và mục Kết nối, mã QR | Opus | Thử trong trình duyệt tích hợp ở cỡ điện thoại, sáng và tối, console sạch |
| 5 | Tài liệu, thử thật | phiên chính | `node scripts/test.mjs` qua trên macOS và Windows (Dev PC); chủ dự án thử trên điện thoại thật, Wi-Fi và 4G, bằng Haiku |

Tài liệu sửa cùng lúc: `ARCHITECTURE.md` mục 6 (tin mới, nhiều trang, mất kết nối) và mục 7 (điểm 1–4, thêm điểm về cổng từ xa và thiết bị), `UI-SPEC.md` mục 4–6, `DESIGN.md` mục 2, `THEMES.md` nếu thêm token, `README.md` và `README.vi.md`, `AGENTS.md` mục 1 và 6.

## Kết quả đo giai đoạn 0

**Đường http, Android (29/12).** Chrome 159 trên Android mở `http://100.101.102.103:5199` (trang đo tạm, nghe riêng trên địa chỉ Tailscale của Mac), máy khách là `100.64.0.9`. Đọc từ log của trang đo:

| Điều đo | Kết quả |
|---|---|
| Trang http mở được, không bị chặn | được |
| `Host` daemon nhận | `100.101.102.103:5199`, đúng như gõ |
| `Origin` | có ở `POST` (`http://100.101.102.103:5199`); **không có** ở `GET` (trang, ảnh, `EventSource`) |
| `Sec-Fetch-*` | **không có** ở yêu cầu nào |
| Cookie `HttpOnly; SameSite=Strict` đặt qua http | được gửi lại ở `POST`, ảnh và SSE; JavaScript không đọc được |
| `isSecureContext` · `crypto.randomUUID` · `crypto.getRandomValues` | `false` · không có · có |
| `navigator.clipboard` · `serviceWorker` · `Notification` | không có · không có · có hàm (chưa thử xin quyền) |
| Cỡ màn hình | 400 × 745 |
| SSE khi trang bị ẩn | daemon thấy kết nối đóng **5 giây** sau khi trang báo `hidden` |
| SSE tự nối lại | một lần đứt ngắn lúc mới mở thì `EventSource` tự nối lại sau 3 giây |
| Mở lại điện thoại sau 23 phút tắt màn hình | trang báo `visible`, 3 giây sau `EventSource` **tự nối lại**; trang không tải lại (bộ đếm trong trang chạy tiếp), cookie còn nguyên |

Khớp với plan: cổng từ xa trên đường http phải dựa vào `Host`, `Origin` của `POST`, cookie và khóa thiết bị, không dựa vào `Sec-Fetch-*`; hàm thay `randomUUID` là bắt buộc; điện thoại rời trang là mất kết nối gần như ngay, nên luật "rời hết các trang thì việc vẫn chạy" là cần thật.

**Chưa đo:** iOS Safari; cookie sau "Thêm vào màn hình chính"; đường HTTPS qua `tailscale serve` (`Host` daemon nhận, ca `Host` giả); cỡ dữ liệu của một bàn thật.

## Đã duyệt (29/12)

1. **Daemon nghe ở ngoài `127.0.0.1`**, trên địa chỉ mạng riêng người dùng chọn, bằng http; HTTPS là tùy chọn. **Chỉ mạng riêng như Tailscale**: Wi-Fi thường hiện nhưng chưa chọn được.
2. **"Không ai xem thì không gì chạy" không còn đúng khi Kết nối bật**, và **không có trần giờ**.
3. **Nhiều trang cùng lúc thay luật "một trang hoạt động".** Mọi trang ngang quyền; sửa cùng một thứ thì người gửi sau thắng.
4. **Thiết bị ghép sống 90 ngày.** Ai cầm thiết bị đã ghép và vào được mạng đó thì làm được mọi thứ bàn làm được, kể cả chạy lệnh trên máy bạn. Trên đường http không còn lớp `Sec-Fetch-*`.
5. **Thêm một thư viện QR** (MIT) vào `src/vendor/`.

## Mới thêm sau khi duyệt, chủ dự án xem lại

- **Domain riêng đi chung đường HTTPS**, không có cơ chế riêng; với domain thì HTTPS bắt buộc. Thêm hai cờ dòng lệnh `--remote-https` và `--pair` cho server không có trình duyệt. Không thử trên VPS thật ở lần này.
- **Domain công khai là mở cổng ra internet.** Plan chỉ ghi rủi ro vào hướng dẫn, không thêm lớp bảo vệ nào ngoài khóa thiết bị và mã ghép.
- Ghép qua http rồi mới bật HTTPS thì thiết bị phải quét lại một lần.

## Thêm 30/12: việc đã đóng, chạm là xem; mở lại phải bấm nút và xác nhận

Lời chủ dự án, sau khi thử trên điện thoại: "Khi tôi nhấn vào từng card đã bị đóng thì nó lại tự mở lại luôn. Tôi không thích như vậy. Tôi chỉ muốn nó được mở lại khi tôi click vào cái nút mở lại và nó confirm với tôi. Còn khi tôi click vào cái card thì nó phải hiện chi tiết của cái card đó cho tôi coi." Và: "điện thoại hay máy tính phải xài được giống như nhau".

Hiện nay: dòng đã đóng ở mục lục điện thoại (`src/phone.js`) và ở ô Tìm card trên máy (`findRows` của `src/app.js`) đều gọi thẳng `reopen`. Trang chỉ có tên, số card, thư mục và lúc cất của mỗi mục (`closed.list`), không có nội dung.

Yêu cầu:

1. **Chạm vào một dòng đã đóng là xem**, ở điện thoại và ở ô Tìm card trên máy: tên, thư mục, cất lúc nào, và nội dung hỏi đáp của card gốc cùng các card nối sau. Chỉ đọc: bàn, kho, session của Claude không đổi, trang khác không thấy gì.
2. **Mở lại chỉ bằng nút "Mở lại", có xác nhận.** Nút nằm trong màn xem. Xác nhận theo kiểu sẵn có của app (`DESIGN.md`: bấm hai lần tại chỗ, nút đổi thành "Bấm lần nữa", không hộp thoại). Chip "Mở lại" trên dòng bỏ đi, vì cả dòng nay làm việc khác.
3. Nút "Mở lại" trong menu **Đã đóng (N)** trên máy cũng bấm hai lần (phiên chính quyết, để hai nơi giống nhau). **Hoàn tác** ngay sau khi cất vẫn một lần bấm.
4. Mục đang xem mà bị trang khác mở lại hay xóa hẳn: màn xem đóng lại kèm một dòng báo.

Daemon thêm một tin để đọc một mục (tên do người làm chọn, ở đây gọi là `peek`), trả lời ngay trong `POST /msg`, không phát cho trang nào:

| Đầu vào | Đầu ra mong đợi |
|---|---|
| `peek {acct, item}`, mục có trong kho | `ok`, kèm các card của nhánh như `restore.data`, gốc trước, cha trước con. Kho, bàn, file trên đĩa không đổi; không tin nào được phát; không tiến trình Claude nào được gọi |
| Cùng mục, hỏi hai lần liền | Hai câu trả lời giống nhau |
| `item` không có trong kho, hay vừa bị mở lại, xóa hẳn | Từ chối `closed-gone` |
| `item` không phải chuỗi, hay là id của tab khác | Từ chối như `reopen` đang làm với đầu vào đó |
| `acct` lạ | Từ chối như mọi tin gửi tới tab không có |
| Kho không đọc được trong lần chạy này | Từ chối, không ném lỗi, daemon không chết |
| Mục đang về bàn (đã `reopen`, file bàn chưa ghi xong) | `closed-gone` |
| Nhánh rất lớn | Câu trả lời có trần cỡ; quá trần thì cắt theo luật `trim` sẵn có hoặc từ chối kèm mã, không treo trang |
| Ảnh và file đính kèm của lượt | Hiện được như ở card thường nếu không phải thêm đường mới; không thì ghi rõ là chưa hiện |
| Gửi từ cổng từ xa, thiết bị đã ghép | Như ở cổng chính |
| Gửi từ trang chưa ghép, hay sai `dp-page` | Bị chặn như mọi tin khác, trước khi tới kho |
| Trang cũ (bản trước) nối vào daemon mới, và ngược lại | Theo luật `VERSION` sẵn có: trang cũ phải tải lại |

## Phiên chính tự quyết, nói ra để chủ dự án sửa nếu muốn

- Phân biệt phía máy và phía từ xa bằng cổng riêng, không bằng `Host`: cổng chính giữ nguyên từng dòng.
- Mã ghép nằm sau `#` của đường dẫn trong QR; không có cách ghép bằng gõ số.
- Tắt Kết nối thì giữ danh sách thiết bị; muốn cắt một máy thì Gỡ.
- Tối đa 8 trang cùng nối, 5 thiết bị ghép; mã ghép sống 5 phút.
- Chỉ nghe trên một mạng mỗi lúc. Tailscale dùng được cả khi ở gần lẫn ở xa.
- Điện thoại không tạo, sửa khung và không gập khung trên bàn.
- Ngưỡng chế độ điện thoại 640px; cửa sổ hẹp trên máy cũng vào chế độ này. Máy tính bảng thì không (xem "Hiện trạng").
- Bản này chưa được một agent đọc soát lại sau hai lần viết lại; lượt soát đầu và lượt khảo sát nhiều trang đã đưa vào phần Điều tra.
