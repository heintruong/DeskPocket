# Bản phát hành "zip kèm Node + PWA"

**Trạng thái:** chủ dự án duyệt 1/1/2027, theo cả bảy khuyến nghị ở mục [Câu hỏi](#câu-hỏi-cho-chủ-dự-án). **Giai đoạn 1 đã viết xong (2/1/2027), chưa gộp**; giai đoạn 2, 3 chưa bắt đầu. Các phép thử nhỏ đã xong, kết quả ở mục [Đã thử](#đã-thử-112027).

Gom L5 và phần "chạy ngầm" của L7 trong [CAI-THIEN.md](../CAI-THIEN.md). L8 (thông báo đẩy) không nằm ở đây; plan này chỉ dựng nền cho nó (service worker, manifest, icon PNG).

## Mục tiêu

Người không rành công nghệ tải một file theo hệ điều hành, giải nén, bấm đúp là chạy:

1. Không cài Node, không giữ cửa sổ đen.
2. Cài được thành ứng dụng từ trình duyệt (PWA). Bấm biểu tượng lúc DeskPocket chưa chạy thì có trang nói rõ, không phải lỗi của trình duyệt.
3. Tắt bằng nút trong Cài đặt; tự chạy khi đăng nhập máy là tùy chọn, mặc định tắt.
4. Hỏi cập nhật ở giao diện. Máy đang dùng v0.3.0 chuyển sang được.

Người dùng đầu tiên: đồng nghiệp trên Windows, máy 16 GB RAM.

**Không làm ở lần này:** biểu tượng khay, Electron hay vỏ khác, thông báo đẩy, giữ máy thức, logo riêng cho thông báo của daemon, nút bật daemon từ trang "chưa chạy" (cần đăng ký giao thức `deskpocket:`, thêm một đường cho trang web lạ gọi vào máy).

## Đã thử (1/1/2027)

Máy thử: heinpc (Windows 11 IoT LTSC 26100, Node 24.21) và Mac (macOS 27.3, Node 26.10). Mã ở `e8738fa`, thư mục nhà giả.

### 1. Chạy không cửa sổ và tắt gọn trên Windows

Đo bằng cách liệt kê mọi cửa sổ đang hiện, 15 ms một lần, trong phiên đăng nhập thật. Tiến trình thử mở thêm một lệnh con không có cờ ẩn, như một chương trình ngoài có thể làm.

| Cách mở từ file `.cmd` | Cửa sổ thấy được | Kết luận |
|---|---|---|
| Hôm nay: `node` chạy thẳng | Cửa sổ đen suốt lúc chạy | |
| `spawn` với `detached` + `windowsHide` | Nháy 63 ms, **rồi cửa sổ của lệnh con bật lên 2 giây** | Không dùng được |
| PowerShell `Start-Process -WindowStyle Hidden` | Cửa sổ `.cmd` hiện 1 giây | Được, chậm hơn |
| **Tiến trình trông coi** (`detached`) mở daemon với `windowsHide` | Nháy khoảng 50 ms, lệnh con không hiện gì | **Chọn** |

- **Đã kiểm chứng:** daemon thật chạy theo cách đã chọn trong 12 giây, chỉ có một lần nháy 60 ms, trang trả 200. Tiến trình trông coi tốn 44 MB RAM, daemon lúc rảnh 68 MB.
- **Đã kiểm chứng, tắt gọn:** thêm tin `quit` vào bản chép của daemon. Đổi một ghi chú rồi tắt ngay:

  | Cách tắt | Kết quả |
  |---|---|
  | Tin `quit` | Thoát mã 0 sau 71 ms, ghi chú đã xuống đĩa |
  | `taskkill` không `/F` | Bị từ chối, daemon vẫn sống |
  | Giết tiến trình | Thoát ngay, **mất ghi chú vừa đổi** |
  | `quit` từ `Origin` lạ · thiếu cookie | 403 · 401 |

- **Phiên hp-server thử độc lập cùng ngày** ([PR #9](https://github.com/heintruong/DeskPocket/pull/9), mục L5 và L7 của CAI-THIEN.md), ra cùng kết luận về `detached`. Thêm hai điều: mở `conhost.exe --headless` bằng `spawn` với `stdio: 'ignore'` thì tiến trình con không chạy, `'inherit'` thì được; và `daemon/accounts.js` mở `claude auth` thiếu `windowsHide`, sửa ở giai đoạn 2.
- **Chưa kiểm:** tắt gọn khi Claude đang chạy một lượt trên Windows; tắt máy hay đăng xuất lúc daemon đang chạy (suy ra: mất tối đa 5 giây thay đổi cuối, là hạn ghi trễ của `daemon/saved.js`).

### 2. Tự chạy khi đăng nhập, không cần quyền quản trị

- **Đã kiểm chứng:** lệnh `conhost.exe --headless <node> <file khởi động>` mở daemon mà **không hiện cửa sổ nào**. Gọi `node` thẳng thì nháy 30 ms.
- **Suy ra:** ghi lệnh đó vào `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` là đủ. Khóa này thuộc về người dùng nên không cần quyền quản trị.
- **Chưa kiểm:** chưa ghi mục thật và chưa đăng nhập lại để xem, chờ chủ dự án đồng ý. Chưa tra được tài liệu chính thức cho cờ `--headless` của `conhost`, và phần mềm diệt virus của công ty có thể để ý tới nó. Tên hiện trong Task Manager → Startup cũng chưa biết.

### 3. macOS: gói `.app` và Gatekeeper

- **Đã kiểm chứng:** một `.app` tối giản (`Info.plist`, một file `sh`, Node chính thức) bấm là chạy, không mở Terminal, tiến trình sống tiếp sau khi file `sh` kết thúc.
- **Đã kiểm chứng:** app có dấu "tải từ mạng" bị chặn, **cả khi ký tạm lẫn không ký, cùng một lời**: "Apple không thể xác minh rằng … không chứa phần mềm độc hại", chỉ có hai nút **Chuyển vào Thùng rác** và **Xong**. Không có nút Mở. Ký tạm vì vậy không được lợi gì.
- **Theo tài liệu Apple** ([hướng dẫn macOS](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac)): cách cho phép là bấm mở một lần cho nó chặn, rồi System Settings → Privacy & Security → **Open Anyway** → nhập mật khẩu đăng nhập. Nút này chỉ có trong khoảng một giờ. Trang đó không nhắc gì tới "chuột phải → Open", nên câu trong CAI-DAT.md nhiều khả năng đã cũ.
- **Đã kiểm chứng:** mở như từ Finder thì `PATH` chỉ còn `/usr/bin:/bin:/usr/sbin:/sbin`. Claude sẽ không thấy `git` của Homebrew, `npx`, `uvx`. Hỏi shell đăng nhập của người dùng thì lấy lại đủ 21 mục trong 0,1 giây.
- **Chưa kiểm:** bấm Open Anyway tới hết; chuột phải → Open; macOS có hỏi lại quyền vào Desktop, Documents khi daemon chạy từ `.app` không.

### 4. Service worker, manifest và CSP

Trình duyệt tích hợp của app Claude tự chặn service worker (yêu cầu không tới daemon), nên đo bằng Chrome 159 không giao diện với hồ sơ tạm, như `ui-check.mjs`. Mọi dòng dưới **đã kiểm chứng** ở `http://localhost:5190`:

| Việc | Kết quả |
|---|---|
| Service worker với CSP hôm nay | Chạy được: `worker-src` rơi về `script-src 'self'`. **Không cần nới** |
| Manifest với CSP hôm nay | Bị chặn bởi `default-src 'none'`. **Cần đúng một dòng: `manifest-src 'self'`** |
| Service worker ở `/src/sw.js` giữ cả trang `/` | Cần header `Service-Worker-Allowed: /` cho riêng file đó |
| Sau hai thay đổi trên | Chrome báo cài được, không lỗi nào |
| Tắt daemon rồi mở lại | Hiện trang "DeskPocket chưa chạy"; bật daemon thì trang tự vào bàn, không phải bấm gì |
| Khung `frame.html` khi có service worker | Vẫn nạp được |
| Cookie khi lấy manifest | Mặc định **không** gửi; thêm `crossorigin="use-credentials"` thì có. Cổng từ xa cần điều này |

Phiên hp-server đã cài được PWA bằng lệnh điều khiển trình duyệt trên Edge và Chrome 159 ở Windows, và cho trang "chưa chạy" tự về bàn bằng `<meta http-equiv="refresh">`, không cần script. Plan theo cách đó.

**Chưa kiểm:** bấm tay để cài PWA (chủ dự án bấm), điện thoại qua HTTPS, tiện ích xem trình duyệt khi bàn nằm trong cửa sổ PWA.

### 5. Dung lượng

Node 26.15.1, SDK 0.3.355. Zip dựng thật cho hai nền tảng; các nền tảng khác tính từ cỡ gói tải về.

| | Không kèm Claude Code | Kèm Claude Code | Trên đĩa sau giải nén |
|---|---|---|---|
| Windows x64 | **54 MB** (đo) | **220 MB** (đo) | 168 MB · 481 MB |
| macOS Apple silicon | **60 MB** (đo) | **217 MB** (đo) | 213 MB · 537 MB |
| macOS Intel, Linux x64 | 50–65 MB (suy ra) | 205–225 MB (suy ra) | |

- GitHub Releases: mỗi file dưới 2 GiB, tối đa 1000 file mỗi bản, không giới hạn tổng dung lượng hay băng thông ([tài liệu](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)). Cả hai cách đều dư chỗ.
- **Đã kiểm chứng, đáng lo hơn dung lượng:** zip có 9.158 file. "Extract All" của Windows sau 40 giây mới xong 6.460 file, trong khi `tar.exe` có sẵn của Windows mất 4 giây cho tất cả. File giải nén bằng Explorer còn mang dấu "tải từ mạng", bằng `tar.exe` thì không.

### Phát hiện thêm

- **Giấy phép Claude Code.** Gói ghi "All rights reserved". [Trang pháp lý](https://code.claude.com/docs/en/legal-and-compliance) cho "preinstalling or running Claude Code in your products" với điều kiện theo Commercial Terms, và đòi cài, chạy đúng bản Anthropic phát hành. Trang **không nói** về file tải công khai trên GitHub. Xem câu hỏi 1.
- **Đăng nhập gói Claude trong app bên thứ ba.** Cũng trang đó không cho bên thứ ba đưa đăng nhập Claude.ai vào app của mình, nhưng cho người dùng tự đăng nhập vào bản Claude Code nguyên gốc. DeskPocket đang theo vế sau. Plan này không đổi gì ở đó, nhưng phát hành rộng hơn thì nên hỏi Anthropic.
- **Updater của v0.3.0 không nhận được zip có `daemon/node_modules`** (đã kiểm chứng): nó báo `ENOTEMPTY`, quay về bản cũ, và lần nào mở cũng hỏi lại. Nó còn bỏ cuộc sau 120 giây tải. Vậy `DeskPocket.zip` ở địa chỉ cũ **phải giữ dạng nhẹ như hôm nay**.
- **Khóa giữa hai tiến trình có sẵn trong Node** (đã kiểm chứng trên cả Windows và macOS): mở một file `node:sqlite` rồi để mở một giao dịch `BEGIN EXCLUSIVE`. Không đặt thêm `locking_mode=EXCLUSIVE`: có nó thì giành đúng cùng lúc là thường không ai được (review 2/1, đo 42/60 lượt). Tám tiến trình giành cùng lúc thì đúng một cái được; giết ngang thì hệ điều hành tự nhả khóa, kể cả khi tiến trình con còn sống.

## Thiết kế

### A. Ba phần tách rời

| Phần | Việc | Không biết gì về |
|---|---|---|
| **Trông coi** (`scripts/keeper.mjs`, mới) | Chạy nền, mở daemon, ghi log, đổi bản khi cập nhật | Trình duyệt, cửa sổ |
| **Daemon** (`daemon/server.js`) | Như hôm nay, thêm khóa, `quit`, cập nhật | Ai đã mở mình, trang hiện ở đâu |
| **Mở cửa sổ** (`scripts/start.mjs`) | Daemon chưa chạy thì gọi trông coi, rồi mở trình duyệt | Bên trong daemon |

Vỏ như Electron sau này chỉ thay phần thứ ba. Hợp đồng cho nó là ba thứ: đọc cổng ở `~/.deskpocket/daemon.json`, mở `http://localhost:<cổng>`, gọi trông coi nếu chưa chạy. Giao diện không gọi vỏ; mọi tính năng chạy được trong trình duyệt thường.

### B. Chỗ cài cố định

Zip chỉ có vài file: file để bấm, Node, và một gói `app.tar.gz`. Lần bấm đầu, nó bung gói vào chỗ cố định rồi chạy từ đó:

| Hệ điều hành | Chỗ cài | File để bấm |
|---|---|---|
| Windows | `%LOCALAPPDATA%\DeskPocket\` | `DeskPocket.cmd` |
| macOS | `~/Library/Application Support/DeskPocket/` | `DeskPocket.app` |
| Linux | `~/.local/share/deskpocket/` | `DeskPocket.sh` |

```
<chỗ cài>/
  current              "0.5.0"
  versions/0.5.0/      node, daemon, src, assets, scripts
  versions/0.4.0/      bản trước, để quay về
  claude/0.3.355/      Claude Code, dùng chung giữa các bản
  extension/           tiện ích trình duyệt, đường dẫn không đổi theo bản
```

Lý do chọn cách này:

- Bung bằng `tar` mất 4 giây thay vì cả phút, và Windows không hỏi lại ở từng file.
- Xóa hay dời thư mục vừa giải nén thì app và mục tự chạy vẫn còn.
- Cập nhật là thêm một thư mục rồi đổi một dòng trong `current`. Không đổi tên file đang bị giữ, và mất điện giữa chừng thì vẫn còn bản cũ nguyên vẹn.
- macOS có thể chạy app tải về từ một chỗ tạm chỉ đọc (hiểu biết chung, chưa thử), nên app không được trông vào file nằm cạnh nó.

Dữ liệu vẫn chỉ ở `~/.deskpocket`. Gỡ app là xóa chỗ cài; không gì tự xóa dữ liệu.

**Claude Code** (theo khuyến nghị ở câu hỏi 1): lần chạy đầu, daemon tải đúng gói từ registry của npm vào `claude/<bản>/`, kiểm SHA-512 ghi trong `package-lock.json`, hiện tiến độ trên bàn. Chưa có nó thì bàn vẫn mở và xem được bản mẫu. Nếu chủ dự án chọn kèm sẵn thì zip chứa luôn thư mục đó và bước tải tự bỏ qua; không có phần nào khác đổi.

**`PATH` trên macOS:** trông coi hỏi shell đăng nhập một lần lúc khởi động, tối đa 3 giây; không được thì dùng `PATH` đang có cộng các chỗ hay gặp, như `DeskPocket.command` hôm nay. Node đi kèm **không** được thêm vào `PATH` của Claude.

### C. Một daemon cho mỗi thư mục nhà

Daemon giữ khóa `~/.deskpocket/lock.db` **trước khi đọc kho**, tới lúc thoát. Có khóa rồi mới ghi `daemon.json` `{pid, port, version}`.

| Tình huống | Kết quả |
|---|---|
| Không ai giữ khóa | Chạy |
| Daemon khác đang giữ, cùng cổng hay khác cổng | Không chạy, thoát mã 3; `start.mjs` mở trang của daemon đang chạy |
| Hai lần bấm đúp cùng lúc | Một cái chạy, cái kia mở trang của nó |
| Daemon trước bị giết ngang, mất điện | Khóa đã tự nhả, chạy bình thường |
| `daemon.json` còn đó nhưng không ai giữ khóa | Coi là file cũ, ghi đè |
| `daemon.json` hỏng hoặc thiếu, khóa đang có người giữ | Báo "DeskPocket đang chạy nhưng không rõ ở cổng nào", không đoán |
| Không tạo được file khóa (quyền, đĩa đầy, ổ mạng không hỗ trợ) | Không chạy, nói rõ lý do. Không chạy mà không có khóa |
| `HOME` khác (test, `--port 5190` với nhà giả) | Khóa khác, chạy song song được |
| Cổng 5180 do app khác giữ | Báo lỗi như hôm nay. Không tự đổi cổng: PWA và tiện ích gắn với cổng |
| v0.3.0 đang chạy ở 5180 | Bản mới nhận ra qua trang như hôm nay và mở nó |
| v0.3.0 đang chạy ở cổng khác | **Không nhận ra được**: bản đó chưa biết khóa. Ghi trong CAI-DAT.md |

### D. Tắt

Cài đặt có nút **Tắt DeskPocket**. Có việc đang chạy thì nút nói rõ mấy việc sẽ dừng và phải bấm lần nữa. Tắt xong, trang hiện cách mở lại, không báo "mất kết nối".

Tin mới `quit: []`, cùng loại với `remote-…`:

| Vào | Kết quả |
|---|---|
| Cổng chính, đủ cookie, `Origin`, `dp-page` | `ok`, rồi `shutdown()` như Ctrl+C |
| Cổng từ xa (điện thoại) | Từ chối `remote-local` |
| `Origin` lạ · thiếu cookie · trang không còn nối | 403 · 401 · 409 |
| Gửi lần hai lúc đang tắt | Không thoát ngang như tín hiệu thứ hai; chờ lần đầu |
| Có trang khác đang mở | Trang đó nhận tin mới `quitting` trước khi mất kết nối, để không báo nhầm là mất mạng |

### E. Trông coi

| Daemon thoát với | Trông coi làm |
|---|---|
| Mã 0 (người dùng tắt) | Thoát theo |
| Mã 75 (cập nhật xong) | Đọc lại `current`, chạy bản đó |
| Mã 75, bản mới không trả lời trong 20 giây hoặc thoát ngay | Ghi lại `current` là bản trước, chạy bản trước, báo ở giao diện |
| Mã 3 (đã có daemon khác) | Thoát theo |
| Mã khác, hay bị giết | Ghi log rồi thoát. Không tự chạy lại: lỗi lặp mãi mà không ai thấy còn tệ hơn |

Log ở `~/.deskpocket/daemon.log`, quyền `0600`, quá 1 MB thì giữ thêm một file cũ. Lỗi **lúc khởi động** không được nằm im trong log: `start.mjs` chờ tối đa 20 giây, không thấy trang thì nói lỗi trong cửa sổ đang mở (Windows, Linux) hoặc hộp thoại (macOS).

### F. Cập nhật từ giao diện

Daemon xem bản mới khi có trang nối vào, tối đa một lần mỗi 6 giờ, bằng cách hôm nay (`releases/latest` chuyển hướng về đâu). Có bản mới thì bàn hiện một dòng báo với **Cập nhật** và **Để sau**. Không đồng ý thì không tải gì.

| Tình huống | Kết quả |
|---|---|
| Bản mới hơn, người dùng bấm Cập nhật | Tải `DeskPocket-<hệ điều hành>-<chip>.zip`, kiểm chữ ký, bung vào `versions/<bản>`, đổi `current`, thoát mã 75 |
| Cùng bản, bản cũ hơn, thẻ không phải `vX.Y.Z` | Im lặng |
| Để sau | Không nhắc lại bản đó trong 24 giờ |
| Có việc đang chạy | Tải trước, hỏi "Cập nhật khi xong việc" hay "Dừng việc và cập nhật" |
| Mất mạng, tải dở, đĩa đầy | Xóa phần tải dở, `current` không đổi, nói lý do |
| Chữ ký thiếu hoặc sai · số bản bên trong khác thẻ | Không bung, xóa file, báo rõ |
| Bấm Cập nhật ở hai trang cùng lúc | Một lần tải, cả hai trang thấy tiến độ |
| Gửi từ cổng từ xa | Từ chối `remote-local` |
| Bản clone có `.git` | Không hỏi, như hôm nay |
| Mở zip 0.5.0 khi máy đã cài 0.6.0 | Chạy 0.6.0, không hạ bản |
| Mở zip 0.6.0 khi 0.5.0 đang chạy, không có việc (thêm 2/1/2027) | Tự chuyển sang 0.6.0. Mở gói là đã đồng ý nên không hỏi lại; không cần mạng hay khóa ký, như mở gói lúc DeskPocket đang tắt |
| Như trên, mà có việc đang chạy | Hỏi "Cập nhật khi xong việc" hay "Dừng việc và cập nhật" |
| Trang đang mở lúc đổi bản | Tự tải lại. Còn câu hỏi đang soạn, file đính kèm hay chữ chưa kịp lưu thì giữ nguyên, có nút **Tải lại trang** |

Giữ hai bản gần nhất; bản cũ hơn xóa ở lần chạy sau, vì Windows không cho xóa Node đang chạy. Cập nhật có sửa `extension/` thì giao diện nhắc tải lại tiện ích, như lời báo lệch bản đang có.

**Đường chuyển cho v0.3.0:** mỗi bản phát hành vẫn có `DeskPocket.zip` dạng nhẹ ở địa chỉ cũ, đúng hình dạng hôm nay. Người dùng v0.3.0 cập nhật như quen, trong cửa sổ đen, và vào bản mới vẫn chạy bằng Node của họ. Ở đó giao diện mời **Chuyển sang bản không cần cửa sổ đen**; đồng ý thì đi đúng đường cập nhật ở trên, cài vào chỗ cố định, rồi daemon cũ tắt. Bàn giữ nguyên vì nằm ở `~/.deskpocket`. Thư mục cũ để người dùng tự xóa, giao diện chỉ ra nó ở đâu.

### G. PWA

- `assets/app.webmanifest`, `assets/icon-192.png`, `icon-512.png` và một bản `maskable`, xuất từ `assets/icon.svg`. `assets/icon.png` hiện có chỉ 256 px nên không dùng được.
- `src/sw.js` mang luôn trang "chưa chạy" trong chính nó, **không dùng Cache** (lúc viết plan định lưu một file; làm thật thì không cần): trang không có script, tự tải lại bằng `<meta http-equiv="refresh">`. **Không bao giờ lưu nội dung bàn**, và không chặn `/events`, `/msg`, `/blob`, `/shot`, `/made`, khung nhúng.

| Yêu cầu | Service worker |
|---|---|
| Mở trang, daemon trả lời (kể cả 401, 403, 500) | Đưa nguyên trả lời đó |
| Mở trang, không nối được, hay nhận 502, 504 | Trang "chưa chạy". Daemon không bao giờ trả hai mã đó: đó là proxy của đường HTTPS báo phía sau nó không có ai (thêm 2/1, từ review) |
| Khung nhúng, ảnh, script, `/events`, mọi `POST`, tên miền khác | Không đụng |

- Trang "chưa chạy" chỉ cách bật theo hệ điều hành, và tự vào bàn khi daemon trả lời. Mở từ điện thoại qua HTTPS thì lời khác: "Không nối được tới máy đang chạy DeskPocket".
- Cài đặt có mục **Cài thành ứng dụng**: có `beforeinstallprompt` thì là một nút, không có thì là hướng dẫn ngắn.

### H. Tự chạy khi đăng nhập máy

Công tắc trong Cài đặt, mặc định tắt, chỉ ở cổng chính. Chỉ bật daemon, không mở trình duyệt.

| Hệ điều hành | Ghi vào | Lệnh |
|---|---|---|
| Windows | `HKCU\…\Run`, tên `DeskPocket` | `conhost.exe --headless "<chỗ cài>\…\node.exe" "…\start.mjs" --no-open` |
| macOS | `~/Library/LaunchAgents/app.deskpocket.plist` | Node và `start.mjs --no-open` |
| Linux | `~/.config/autostart/deskpocket.desktop` | như trên |

| Tình huống | Kết quả |
|---|---|
| Đường dẫn có dấu cách, dấu tiếng Việt, `&`, `%`, `"` | Lệnh vẫn đúng (hàm thuần, có ca test cho từng ký tự) |
| Lệnh Windows dài quá 260 ký tự (giới hạn của khóa `Run`, phải kiểm lại khi làm) | Không ghi, báo lý do |
| Người dùng tự tắt mục đó trong Task Manager hay System Settings | Công tắc đọc trạng thái thật của máy, không nhớ riêng |
| Sau khi cập nhật | Mục không phải ghi lại: nó trỏ vào file khởi động cố định, file đó đọc `current` |

## Bảo mật: lớp nào bị đụng

| Lớp | Thay đổi | Đánh giá |
|---|---|---|
| CSP của trang | Thêm `manifest-src 'self'` | Nới đúng một dòng, chỉ cho file của chính daemon |
| Service worker | `Service-Worker-Allowed: /` cho riêng `src/sw.js` | Mới. Service worker sống lâu hơn trang, nên file này phải nhỏ và không lưu nội dung bàn. Bài test giữ điều đó |
| Cổng chính | Tin mới `quit`, `update-…`, `autostart` | Cùng các lớp với `/msg`; cổng từ xa bị từ chối |
| Cổng từ xa | Manifest và service worker nằm sau khóa thiết bị như mọi file | Không nới; manifest cần `use-credentials` |
| Nguồn bản cập nhật | Kiểm chữ ký Ed25519, khóa công khai nằm trong app | **Chặt hơn hôm nay**: chiếm được tài khoản GitHub thì chưa đủ để đưa mã tới máy người dùng |
| Claude Code tải lúc chạy đầu | Kiểm SHA-512 trong `package-lock.json` | Cùng mức với `npm install` hôm nay |
| Chạy nền, tự chạy | Daemon sống lâu hơn, không còn cửa sổ nhắc rằng nó đang chạy | Cổng mở lâu hơn. Các lớp localhost không đổi. Cài đặt phải cho thấy rõ nó đang chạy và cách tắt |
| Log ra file | `~/.deskpocket/daemon.log`, `0600` | Không ghi nội dung hội thoại, lệnh hay khóa. Rà lại 68 chỗ gọi `console` trong `daemon/` |

Không gỡ lớp bảo vệ nào, không xóa hay làm yếu bài test nào. Ranh giới ở AGENTS.md mục 3 giữ nguyên.

## Giai đoạn

Mỗi giai đoạn phát hành được riêng, mỗi giai đoạn một nhánh.

**Giai đoạn 1 → 0.4.0, vẫn là `DeskPocket.zip` như hôm nay.** Khóa một daemon (C), nút Tắt (D), PWA và trang "chưa chạy" (G). Mọi người đang dùng nhận được ngay.

- Xong khi: các dòng của bảng C, D, G có ca test; chủ dự án cài PWA thật trên Mac và trên Windows; đã xem trang "chưa chạy" ở sáng và tối.

**Giai đoạn 2 → 0.5.0, `DeskPocket-windows-x64.zip`.** Trông coi (E), chỗ cài cố định (B), tải Claude Code, cập nhật từ giao diện (F), tự chạy (H), đường chuyển từ v0.3.0, và `scripts/pack.mjs` để dựng các file phát hành. Cập nhật phải đi cùng bản zip này: máy không còn cửa sổ đen thì không còn chỗ nào khác để hỏi.

- Làm một lát mỏng trước: zip → bung → chạy ẩn → mở trang, trên heinpc, rồi mới thêm cập nhật và tự chạy.
- Xong khi: trên một tài khoản Windows không có Node trong `PATH`, tải bằng Edge, giải nén bằng Explorer, bấm đúp là vào bàn và hỏi được Claude; 0.3.0 → 0.4.0 → 0.5.0 không mất card; cập nhật bị ngắt giữa chừng vẫn mở được bản cũ.

**Giai đoạn 3 → 0.6.0, macOS và Linux.** `.app` cho Apple silicon, zip cho Linux x64, tự chạy trên hai hệ điều hành đó. Ubuntu còn cần `bubblewrap`, `socat` và hồ sơ AppArmor (V28): zip không tự làm được vì cần `sudo`, nên giao diện phải chỉ tới hướng dẫn.

- Xong khi: tải bằng Safari, qua bước Open Anyway, không có Terminal nào hiện; Claude thấy `git`, `npx` như trong terminal.

Kiểm tra theo AGENTS.md mục 2. Cả ba nhánh đều đụng `daemon/` nên mỗi nhánh chạy cả bộ trên Windows và trên Mac một lần trước khi gộp.

**Bài test mới:** `scripts/keeper-test.mjs`, `scripts/install-test.mjs`, `daemon/test/lock.test.mjs`, `daemon/test/quit.test.mjs`; mở rộng `update-test.mjs` (gồm ca "zip ở địa chỉ cũ không được có `node_modules`"), `start-test.mjs`, `check.mjs` (manifest, cỡ icon, service worker không lưu gì). Không sửa các file mà nhánh `test-xanh-tren-linux` đang giữ cho tới khi nhánh đó gộp.

## Giai đoạn 2: làm thật khác plan chỗ nào (2/1/2027)

| Plan viết | Làm | Vì sao |
|---|---|---|
| Tin `update-…` cho bản mới | Tin từ daemon tên `release`; tin từ trang vẫn là `update-get`, `update-later`, `update-go`. Thêm `agent`, `agent-get` cho việc tải Claude Code. `VERSION` 31 | `update` đã là tên một tin của card |
| Mục tự chạy trỏ `start.mjs` của bản đang dùng | Trỏ `launch.mjs` ở gốc chỗ cài | Đúng ý "file khởi động cố định, đọc `current`" ở cùng bảng: cập nhật xong không phải ghi lại |
| Trông coi: "mã 3, thoát theo" | Thoát theo, và `start.mjs` thử lại trong lúc chờ trang | Daemon cũ đang tắt dở còn giữ khóa vài giây; không thử lại thì bấm đúp ngay sau khi tắt báo lỗi |
| "Một file để bấm": `DeskPocket.cmd` ở gốc | File riêng `scripts/DeskPocket.cmd` cho bản kèm Node; `DeskPocket.cmd` ở gốc repo giữ cho bản nhẹ và bản clone | Bản 0.3.0 cập nhật vẫn cần file ở gốc đúng như cũ |
| Nút chính khi còn việc đang chạy: chưa nói | **Cập nhật khi xong việc** là nút chính | Nút nổi nhất không nên là nút làm dừng việc |
| `update-test.mjs` thêm ca "zip ở địa chỉ cũ không được có `node_modules`" | Ca đó nằm ở `install-test.mjs` | Bài này soát đúng danh sách file mà `pack.mjs` đưa vào gói (`INSIDE`) và mọi file của commit. `pack.mjs` trọn vẹn thì cần mạng nên chạy tay |
| Quay về chỉ khi vừa có mã 75 | Mở lại zip của bản đã hỏng thì chạy bản đang có, không thử lại mỗi lần (`bad`). Bản trước nằm ở file `previous` tới khi bản mới trả lời được; mã 3 và mã 4 (mới: cổng bận) không tính là bản hỏng | Review: mất điện lúc đang thử, hay nâng bằng cách mở zip mới, thì bản hỏng được mở mãi; bấm đúp đúng lúc đổi bản thì bị hạ bản nhầm |
| Cài ở mọi hệ điều hành theo bảng B | Mới có Windows; nơi khác `baseDir` trả `null` | Giai đoạn 3 |

Thêm ngoài bảng: SDK nhận đường dẫn Claude Code (`pathToClaudeCodeExecutable`) thì cảnh báo cấu hình nằm trên dòng lệnh, nên bản cài gửi cấu hình qua `settingsDelivery: 'initialize'`.

**Đã thử thật trên heinpc** (Windows 11, `PATH` không có Node, nhà giả có dấu cách, dấu tiếng Việt và `&`; gói ký bằng khóa thử, GitHub giả ở `127.0.0.1`): cài lần đầu 5,4 giây, bấm lại 0,2 giây; 0.5.0 → 0.6.0 từ giao diện 5,7 giây, ghi chú trên bàn còn nguyên; gói thiếu file bị từ chối và bản cũ vẫn chạy; 0.3.0 → 0.4.0 → 0.5.0 → bản cài, bàn còn nguyên; tải Claude Code thật từ npm; mục `Run` thật được ghi, chạy đúng lệnh đã ghi, rồi xóa.

**Bẫy khi viết kịch bản thử:** `conhost --headless` thoát ngay khi stdin của nó đã đóng, và giết luôn chương trình bên trong (0/3 lần chạy được). Không có gì nối vào, như lúc Windows chạy mục `Run` hay WMI mở, thì chạy đủ (3/3). Gọi nó từ một script thì để stdin là ống mở.

**Chưa thử:** đăng xuất rồi đăng nhập lại; bấm đúp bằng chuột, giải nén bằng Explorer, tải bằng Edge; có cửa sổ nào nháy lên trên màn hình thật hay không; hỏi model thật từ bản cài (nhà giả không có đăng nhập). Phần này mới thử với Claude Code thật và API giả, gọi đúng như bản cài gọi: 47 ca của các bài `*-real` qua, gồm cả luật cấm.

## Giai đoạn 3: làm thật khác plan chỗ nào (2/1/2027)

| Plan viết | Làm | Vì sao |
|---|---|---|
| Mục tự chạy macOS, Linux gọi `start.mjs` | Gọi `launch.mjs` ở gốc chỗ cài, như Windows | Cập nhật xong không phải ghi lại |
| `Exec` của Linux bắt đầu bằng Node của app | Bắt đầu bằng `/usr/bin/env` | Đo thật: `gio` và systemd tìm chương trình trước khi đổi `%%` thành `%`, nên đường dẫn có `%` ở vị trí đó thì không chạy |
| Hỏi `PATH` của shell trên macOS | Cả Linux, khi không mở từ terminal (không có `TERM`) | Mở lúc đăng nhập cũng thiếu `PATH` như Finder; và nhờ vậy đoạn mã này được chạy thật trên Linux |
| File để bấm ở chỗ cài của macOS: chưa nói | `DeskPocket.command` | Người chuyển từ bản zip nhẹ không có `.app`, mà macOS chỉ mở được đuôi đó bằng bấm đúp |
| Giao diện chỉ tới hướng dẫn cho Ubuntu | Viên gợi ý ẩn được, và một dòng ở Cài đặt → Ứng dụng. `VERSION` 32 | Bước AppArmor có hệ quả bảo mật, người dùng có quyền không làm, nên không nhắc mãi |
| Không nói tới bản zip nhẹ trên Linux | `scripts/update.mjs` dùng `daemon/unzip.js` ở đó | `tar` của Linux không mở được zip: bản nhẹ trên Linux **chưa bao giờ** tự cập nhật được. Bài test cũ không thấy, vì `tar -a` ở Linux tạo ra một file tar mang tên `.zip` |

**Đã thử thật trên hp-server** (Ubuntu 26.04, gói dựng bằng `pack.mjs` và ký bằng khóa thử, GitHub giả ở `127.0.0.1`, nhà giả có dấu cách, `&`, `%`): cài lần đầu 1 giây, bấm lại 0,13 giây; Claude Code thật tải từ npm và chạy được; `PATH` lấy đúng từ shell đăng nhập; mục tự chạy được systemd dịch đúng, `gio` mở đúng, và chạy như một unit thì daemon sống tiếp sau khi lệnh xong; 0.6.0 → 0.7.0 từ giao diện 2,2 giây, ghi chú còn nguyên.

**Đã thử thật trên MacBook Air M1** (macOS 26.5.1, cùng cách dựng gói, nhà giả có dấu cách, `&`, `%`; bản `.app` thử chỉ thêm cổng 5190 và không mở trình duyệt): mở `.app` lần đầu 5,6 giây, mở lại 0,3 giây và vẫn một daemon; không chạy qua Rosetta; `PATH` lấy đúng từ shell đăng nhập; Claude Code thật tải từ npm và chạy được; `launchd` chạy đúng mục tự chạy, daemon sống tiếp sau khi lệnh xong và sau khi gỡ mục; mục bị tắt bằng `launchctl` thì công tắc thấy là tắt và bật lại được; 0.6.0 → 0.7.0 từ giao diện 3,8 giây, ghi chú còn nguyên.

**macOS chưa thử** (cần người ngồi trước màn hình): Open Anyway với file tải từ mạng, app chạy từ chỗ tạm chỉ đọc, hộp thoại khi lỗi hiện ra sao, tắt ở chính System Settings, đăng xuất rồi đăng nhập lại, có hỏi quyền vào Desktop, Documents không, và máy chưa có Rosetta có bị đòi cài không.

**Bốn ca của `apart-box.test.mjs` cần git 2.54 trở lên** (hook khai trong cấu hình git). Máy macOS dùng git 2.50 của Apple thì bốn ca đó hỏng, ở `main` cũng vậy; git cũ không có loại hook đó nên không có gì phải chặn.

**Linux chưa thử:** đăng xuất rồi đăng nhập lại vào một desktop (máy này không có màn hình), **Run as a Program** trong trình quản lý file, và lời nhắc khi AppArmor đang chặn (cần `sudo` để dựng lại).

## Tài liệu phải sửa

| File | Giai đoạn | Sửa gì |
|---|---|---|
| `docs/CAI-DAT.md` | 1 | Bỏ "chuột phải → Open", thay bằng Open Anyway; cài thành ứng dụng; nút Tắt |
| `docs/CAI-DAT.md` | 2, 3 | Viết lại mục 1–3, 6, 7: không cần Node, không cửa sổ đen, chỗ cài, log ở đâu, gỡ app thế nào |
| `docs/ARCHITECTURE.md` mục 6, 7 | 1, 2 | Tin mới; dòng CSP; service worker; khóa một daemon; nguồn cập nhật |
| `docs/ARCHITECTURE.md` mục 11 | 2 | Cách phát hành mới, giữ khóa ký ở đâu, `DeskPocket.zip` phải giữ dạng nhẹ, bảng "bản cài desktop" |
| `docs/UI-SPEC.md`, `docs/DESIGN.md` | 1, 2 | Các mục mới trong Cài đặt, dòng báo cập nhật, lời của trang "chưa chạy" |
| `README.md`, `README.vi.md` | 2, 3 | Cách cài, bỏ yêu cầu Node 24 |
| `docs/CAI-THIEN.md` | mỗi giai đoạn | L5, L7; L8 ghi là nền đã có |
| `AGENTS.md` mục 1, 2, 6 | 2 | Cách chạy, kiến trúc chạy. Chủ dự án đang sửa dở file này nên chỉ đụng sau khi bản đó đã commit |

## Rủi ro còn lại

- **Windows vẫn cảnh báo lần đầu** vì file chưa ký. Ký số cũng không hết ngay: theo [Microsoft](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation), file mới phải tích lũy uy tín dù đã ký, và chứng chỉ EV không còn được miễn.
- **Smart App Control** (có trên một số máy Windows 11 cài mới) chặn mã chưa ký mà không cho bỏ qua từng app. Node và Claude Code đều có chữ ký; file `.cmd` thì chưa biết bị xử lý ra sao, vì heinpc đang tắt tính năng này. Nên hỏi đồng nghiệp xem máy họ có bật không.
- **Máy công ty** có thể chặn chạy chương trình từ `%LOCALAPPDATA%`, hay đòi proxy để ra mạng. Cần thử trên một máy thật của đồng nghiệp trước khi phát rộng.
- **Mất khóa ký** thì không đưa được bản cập nhật nào nữa, người dùng phải tải tay. Khóa phải có bản sao ở hai nơi.

## Câu hỏi cho chủ dự án

Chủ dự án chốt cả bảy theo khuyến nghị, 1/1/2027.

| # | Câu hỏi | Khuyến nghị, nay là quyết định |
|---|---|---|
| 1 | Claude Code: kèm sẵn trong zip, hay tải ở lần chạy đầu? (Đổi điều đã thống nhất) | **Tải ở lần chạy đầu** từ npm. Không tự phân phối phần mềm "All rights reserved" khi điều khoản chưa nói rõ; zip 54 MB thay vì 220 MB; đổi bản app không phải tải lại Claude Code. Cái mất: lần đầu cần mạng thêm khoảng 170 MB. Muốn kèm sẵn thì hỏi Anthropic trước |
| 2 | Ký số? | **Chưa mua chứng chỉ**, nhưng **tự ký bản cập nhật bằng Ed25519** ngay ở giai đoạn 2: miễn phí, không cần thư viện. Tài khoản Apple Developer thì mua khi có người dùng Mac ngoài chủ dự án |
| 3 | Bộ cài Windows (Inno Setup) thay cho zip? | **Chưa.** Lần bấm đầu đã tự cài vào chỗ cố định. Bộ cài chưa ký vẫn bị cảnh báo như vậy, và thêm một công cụ dựng chỉ chạy trên Windows |
| 4 | Thêm thư viện? | **Không.** Khóa, chữ ký, tải, giải nén đều có sẵn trong Node và hệ điều hành |
| 5 | App tự cài vào chỗ cố định, thay vì chạy ngay trong thư mục vừa giải nén? | **Có**, lý do ở phần B |
| 6 | Nền tảng nào có zip kèm Node? | **Windows x64, macOS Apple silicon, Linux x64.** Mac Intel và chip ARM khác dùng tiếp `DeskPocket.zip` nhẹ |
| 7 | Ở giai đoạn 2, cho ghi mục tự khởi động thật trên heinpc để thử? | **Có**: ghi một mục `DeskPocket` vào `HKCU\…\Run`, chủ dự án đăng xuất rồi đăng nhập lại, kiểm xong thì xóa |
