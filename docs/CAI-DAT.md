# Cài DeskPocket trên máy của bạn

Hướng dẫn cho đồng nghiệp dùng Windows.

## 1. Cần có trước

| Máy | Cần gì |
|---|---|
| Windows 10, 11 (x64) | Không cần cài gì. Lần đầu cần mạng để tải Claude Code, khoảng 170 MB |
| macOS 13.5 trở lên (chip Apple), Linux x64 | Như trên: không cần cài gì, lần đầu cần mạng. Linux xem thêm mục dưới |
| Máy khác: Mac chip Intel, chip ARM chạy Windows hay Linux | [Node.js](https://nodejs.org) 24 trở lên, bản LTS |

Chỉ cần vậy là cài và xem được bản mẫu. Để làm việc thật thì thêm:

| Thứ | Để làm gì |
|---|---|
| Tài khoản Claude | Đã đăng nhập Claude Code trên máy thì DeskPocket dùng luôn đăng nhập đó |
| Máy chủ MCP bạn cần (không bắt buộc) | Cho Claude dùng công cụ ngoài: Jira, Trello, trình duyệt… |

### Thêm cho Linux

Lớp sandbox của Claude Code cần `bubblewrap` và `socat` (Ubuntu: `sudo apt install bubblewrap socat`). DeskPocket không tự cài được vì cần `sudo`. Máy thiếu, hay đang chặn lớp này, thì trên bàn có lời nhắc; sửa xong thì mở lại DeskPocket.

Ubuntu (đã thử trên 26.04) còn chặn user namespace bằng AppArmor: cài đủ hai gói rồi mà mọi lệnh trong sandbox vẫn hỏng với `apply-seccomp: write /proc/self/setgroups … Permission denied`. Tắt luật `bwrap-userns-restrict` có sẵn, rồi thêm hồ sơ `bwrap` theo [tài liệu của Claude Code](https://code.claude.com/docs/en/sandbox-troubleshooting). Nội dung file `/etc/apparmor.d/bwrap`:

```
abi <abi/4.0>,
include <tunables/global>
profile bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,
  include if exists <local/bwrap>
}
```

Tạo file đó bằng `sudo`, rồi chạy lần lượt:

```bash
sudo ln -s /etc/apparmor.d/bwrap-userns-restrict /etc/apparmor.d/disable/
```

```bash
sudo systemctl reload apparmor
```

**Hệ quả:** từ đó **mọi chương trình** trên máy đều dùng được `bwrap` để vượt lớp chặn user namespace của Ubuntu, không riêng Claude Code. Không chấp nhận được thì đừng làm bước này.

## 2. Cài và chạy

### Windows

1. Tải [DeskPocket-windows-x64.zip](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket-windows-x64.zip).
2. Bấm chuột phải vào file zip, chọn **Extract All**.
3. Mở thư mục vừa giải nén, bấm đúp **DeskPocket.cmd**. Windows có thể hỏi vì file tải từ mạng: chọn **Run**, hoặc **More info → Run anyway**.

![Ba bước trên Windows: giải nén file zip, bấm đúp DeskPocket.cmd, chọn More info rồi Run anyway](images/cai-windows.svg)

*Hình vẽ minh họa, cửa sổ trên máy bạn có thể hơi khác.*

Cửa sổ đen hiện vài giây rồi trình duyệt tự mở http://localhost:5180. Từ đó DeskPocket chạy nền, đóng cửa sổ đen được. Lần đầu, trên bàn có dòng cho biết đang tải Claude Code tới đâu; tải xong là giao việc được.

DeskPocket tự chép mình vào `%LOCALAPPDATA%\DeskPocket`, nên thư mục vừa giải nén để đâu cũng được. Những lần sau mở bằng **DeskPocket.cmd** trong `%LOCALAPPDATA%\DeskPocket` (dán đường dẫn đó vào thanh địa chỉ của Explorer), hoặc file cũ nếu bạn giữ cả thư mục vừa giải nén. Lỡ xóa thì tải lại, bàn vẫn còn.

### macOS (chip Apple)

1. Tải [DeskPocket-macos-arm64.zip](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket-macos-arm64.zip) và mở nó. Kéo **DeskPocket** vào **Applications**.
2. Bấm đúp **DeskPocket**. Lần đầu macOS chặn vì file tải từ mạng: bấm **Done** (đừng bấm **Move to Trash**), mở **System Settings → Privacy & Security**, kéo xuống bấm **Open Anyway** rồi nhập mật khẩu máy. Nút này chỉ hiện trong khoảng một giờ sau khi bị chặn.

![Ba bước trên macOS: kéo vào Applications, bấm Done khi bị chặn, bấm Open Anyway trong Privacy & Security](images/cai-macos.svg)

*Hình vẽ minh họa, cửa sổ trên máy bạn có thể hơi khác.*

Không có cửa sổ nào của riêng DeskPocket: vài giây sau trình duyệt tự mở http://localhost:5180, và app chạy nền từ đó. Bấm đúp lần nữa là mở lại trang. App tự chép mình vào `~/Library/Application Support/DeskPocket`.

### Linux x64

1. Tải [DeskPocket-linux-x64.zip](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket-linux-x64.zip) và giải nén.
2. Mở terminal trong thư mục vừa giải nén, chạy `./DeskPocket.sh`. Trong trình quản lý file thì bấm chuột phải vào nó, chọn **Run as a Program**.

Trình duyệt tự mở http://localhost:5180, DeskPocket chạy nền, đóng terminal được. App tự chép mình vào `~/.local/share/deskpocket`; từ đó mở bằng `~/.local/share/deskpocket/DeskPocket.sh`, và xóa thư mục vừa giải nén được.

### Máy khác: bản có cửa sổ dòng lệnh

1. Tải [DeskPocket.zip](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket.zip), giải nén vào chỗ bạn muốn giữ lâu dài.
2. Bấm đúp **DeskPocket.command** (Linux: mở terminal trong thư mục đó, chạy `./DeskPocket.command`). Lần đầu nó tải vài trăm MB thư viện, xong thì trình duyệt tự mở.

Trên macOS lần đầu cũng phải qua **Open Anyway** như trên.

Bản này chạy trong cửa sổ dòng lệnh: giữ cửa sổ đó mở khi làm việc. Mọi hệ điều hành dùng được bản này nếu đã có Node.js 24.

### Cài thành ứng dụng

DeskPocket đang mở trong Edge hoặc Chrome: bấm ⚙ → **Ứng dụng** → **Cài**. Từ đó nó có cửa sổ và biểu tượng riêng. Cũng ở đây có công tắc **Tự chạy khi đăng nhập máy**: bật cả hai thì mỗi ngày chỉ cần bấm biểu tượng.

![Cài đặt, mục Ứng dụng: nút Cài, công tắc tự chạy, nút Tắt và nút Gỡ](images/cai-ung-dung.webp)

## 3. Dùng hằng ngày

Mở DeskPocket như ở mục 2. Bàn được lưu, lần sau mở lại vẫn còn.

- **Tắt:** Cài đặt → Ứng dụng → **Tắt DeskPocket**. Chỉ đóng trang thì DeskPocket vẫn chạy. Còn việc đang chạy thì nút hỏi lại một lần. Bản còn cửa sổ dòng lệnh thì đóng cửa sổ đó cũng là tắt.
- **Tự chạy khi đăng nhập máy (bản chạy nền, không bắt buộc):** Cài đặt → Ứng dụng. DeskPocket chạy nền, không mở cửa sổ nào; mở bàn bằng biểu tượng ứng dụng hoặc trang đã lưu. Tắt ở đó, hoặc trong cài đặt của máy (Windows: Task Manager → Startup apps; macOS: System Settings → General → Login Items).
- **Cài thành ứng dụng (không bắt buộc):** Cài đặt → Ứng dụng → **Cài**, trong Edge hoặc Chrome. DeskPocket có cửa sổ và biểu tượng riêng. Biểu tượng này chỉ mở bàn, không bật DeskPocket: bấm lúc chưa chạy thì có trang chỉ cách mở, và nó tự vào bàn khi DeskPocket chạy.
- **Mỗi máy chỉ chạy một DeskPocket.** Bấm đúp lần nữa thì nó mở trang đang chạy. Riêng bản 0.3.0 trở về trước chưa biết việc này: tắt hẳn bản cũ trước khi mở bản mới.

- **Xem thử, chưa cần Claude:** mở http://localhost:5180/?mock. Đây là bản mẫu với dữ liệu giả, không gọi Claude.
- **Chưa đăng nhập:** app báo ngay trên bàn, kèm nút **Đăng nhập**.

### Nối công cụ ngoài (MCP)

DeskPocket không kèm công cụ nào. Nó dùng các máy chủ MCP bạn đã cài trong Claude Code, như khi chạy `claude` ở thư mục đó:

- **Của dự án:** dự án có file `.mcp.json` thì lần đầu DeskPocket hỏi có mở không, kèm lệnh sẽ chạy. Dự án lạ thì đọc kỹ rồi mới cho phép.
- **Bạn cài cho một dự án:** `claude mcp add` chạy trong thư mục dự án. Có ở mọi card mở thư mục đó.
- **Bạn cài cho mọi nơi:** thêm `--scope user`. Chỉ loại này có ở card **Không thư mục**.

Ví dụ cài cho mọi nơi. Giữ dấu nháy quanh `'--'`, vì PowerShell có thể bỏ mất nó:

```powershell
claude mcp add --scope user tên-máy-chủ -e TÊN_BIẾN=giá_trị '--' node C:\đường\dẫn\tới\máy-chủ.js
```

Card mới dùng được ngay, không phải khởi động lại DeskPocket. Dùng công cụ nào, lấy task ở đâu thì ghi trong `CLAUDE.md` của dự án: Claude đọc nó khi card mở ở thư mục đó. `CLAUDE.md` và skill riêng của bạn (`~/.claude/CLAUDE.md`, `~/.claude/skills`) cũng có tác dụng trong mọi card, như ở terminal.

Một skill riêng không hiện trong card, hay thiếu file phụ, thì xem `.deskpocket\daemon.log` (hay cửa sổ dòng lệnh đang chạy DeskPocket): ở đó có một dòng nêu tên skill và lý do. Skill bị bỏ khi có hơn 10.000 mục hoặc quá 200 MB (thường vì `node_modules` nằm trong skill), hoặc khi `SKILL.md` là symlink trỏ ra ngoài thư mục của skill. File phụ trỏ ra ngoài hay không đọc được thì chỉ file đó bị bỏ.

### Xem trình duyệt khi agent test (không bắt buộc)

Tab mà Claude đang test hiện trực tiếp trên một card, phóng to thì bấm và gõ được. Cần cài tiện ích DeskPocket một lần:

1. Mở `chrome://extensions` (Edge: `edge://extensions`), bật **Chế độ dành cho nhà phát triển**.
2. Bấm **Tải tiện ích đã giải nén**, chọn thư mục `extension` trong thư mục DeskPocket.

   Khi chưa thấy tiện ích, ⚙ → **Trình duyệt** có hai nút sao chép: địa chỉ trang tiện ích (trang web không tự mở được trang đó) và đường dẫn thư mục `extension` trên máy bạn, để dán vào ô chọn thư mục.
3. Tải lại trang DeskPocket. ⚙ → **Trình duyệt** cho biết đã nối với tiện ích chưa; công tắc **Xem trình duyệt khi agent test** ở đó bật sẵn.

- Mở DeskPocket trong **cùng trình duyệt và cùng hồ sơ** với tab đang test, ở cổng 5180. Playwright tự mở một trình duyệt riêng nên không chiếu được.
- Trong lúc chiếu, trình duyệt hiện thanh báo tiện ích đang gỡ lỗi. Bấm **Hủy** ở đó là ngừng chiếu tới hết lượt.
- Tiện ích xin quyền gỡ lỗi, một quyền mạnh. Nó chỉ gắn vào tab đang bị công cụ khác điều khiển, và hình không được lưu ở đâu.

## 4. Thử một vòng

1. Nhấn `N`, chọn thư mục dự án của bạn, rồi hỏi: "Dự án này làm gì? Chạy test giúp mình".
2. Claude xin phép trước khi chạy lệnh. Đọc lệnh trên thẻ rồi bấm **Cho phép**, hoặc nút cho phép trong cả card nếu không muốn bị hỏi lại ở card đó. Tìm web, mở trang cũng có nút như vậy.
3. Đã nối công cụ quản lý task (Jira, Trello…) thì hỏi "Việc của tôi hôm nay". Các task hiện thành danh sách, mở một dòng thành card riêng.
4. Lần đầu Claude dùng công cụ ngoài cũng xin phép. Bạn cho phép từng lần, công cụ đó trong cả card, hoặc mọi công cụ của máy chủ đó trong cả card.

## 5. Nên biết

- **Lệnh bạn cho phép chạy với toàn quyền của bạn trên máy**, không có lớp ngăn nào như trên macOS. Dự án lạ thì xem kỹ trước khi cho phép, kể cả `npm test`.
- **Trên macOS**, lệnh chạy trong một vùng an toàn: chỉ ghi được trong thư mục dự án và không nối được với chương trình khác trên máy. Lệnh nào cần hơn thế thì thẻ ghi **ngoài vùng an toàn**; cho phép là nó chạy với toàn quyền của bạn.
- **Không muốn bị hỏi:** Cài đặt → Quyền có hai công tắc, **Tự cho phép lệnh** và **Tự cho phép công cụ ngoài (MCP)**, mặc định tắt. Bật thì Claude chạy mà không hỏi ở mọi card, kể cả lệnh xóa file, và cả khi bạn đã đóng trang. Plan mode vẫn hỏi.
- **Đóng trang thì việc vẫn chạy tiếp**, tới khi xong hoặc cần bạn duyệt. Muốn được báo lúc đó thì bật Cài đặt → Thông báo và chọn loại, ví dụ Xong. Thông báo đến từ máy đang chạy DeskPocket: trên Windows nó ghi tên "Windows PowerShell", trên macOS mang biểu tượng Script Editor. Muốn dừng hết thì tắt DeskPocket. Máy ngủ thì việc cũng đứng lại.
- **"Cho phép mọi công cụ của …" gồm cả công cụ ghi và xóa**, ví dụ sửa hay xóa task. Muốn xem từng lần ghi thì đừng bấm nút đó.
- Công cụ điều khiển trình duyệt có thể dùng trình duyệt thật, với các trang bạn đã đăng nhập. Test trên production thì đọc kỹ từng thẻ.
- Hội thoại lưu dạng chữ thường ở hai chỗ trong thư mục người dùng của bạn: `.deskpocket`, và `.claude` như khi dùng Claude Code. Nội dung chỉ gửi tới Claude và các công cụ bạn cho phép.
- **Card để lâu vẫn hỏi tiếp được.** Claude Code tự xóa cuộc trò chuyện cũ hơn 30 ngày. DeskPocket giữ lại cuộc trò chuyện của các card trên bàn và trong "Đã đóng" (lưu ý: "Đã đóng" vẫn tự dọn mục quá 30 ngày hay quá 50 mục khi bạn đóng card mới). Những trường hợp nó không giữ được:
  - Hơn khoảng ba tuần không mở DeskPocket mà vẫn dùng Claude Code ở terminal (cùng tài khoản).
  - Bạn đóng tab của tài khoản đó.
  - Bạn đã dời thư mục `projects` của Claude Code (trong `.claude`) sang chỗ khác bằng symlink hay junction.
  - Một dự án bạn mở bằng Claude Code ở terminal đặt `cleanupPeriodDays` ngắn (từ 8 ngày trở xuống) trong `.claude/settings.json` hay `settings.local.json` của nó.
  - Bạn đã tự đặt `cleanupPeriodDays` trong `.claude/settings.json` ở thư mục người dùng (tab khác thì trong thư mục cấu hình của tab đó), hay công ty đặt trong file `managed-settings.json` trên máy: DeskPocket để nguyên, thời hạn đó có hiệu lực. Muốn giữ lâu thì đặt số lớn, ví dụ `"cleanupPeriodDays": 3650`.

  **Máy công ty:** DeskPocket chỉ đọc được thời hạn ở hai file trên. Công ty đặt qua máy chủ quản lý, MDM (macOS) hay registry (Windows) thì DeskPocket **không thấy**, và cuộc trò chuyện của card được giữ **lâu hơn** thời hạn công ty đặt. Công ty có quy định lưu giữ thì đặt thêm `cleanupPeriodDays` vào `.claude/settings.json` của bạn.

  Cuộc trò chuyện đã mất thì card vẫn còn nguyên chữ để đọc. Câu hỏi tiếp báo lỗi một lần; bấm Thử lại thì Claude bắt đầu cuộc mới, chỉ biết tối đa 20 câu bạn đã hỏi và phần đầu (2.000 ký tự) của câu trả lời gần nhất, không còn nhớ file đã đọc hay kết quả công cụ.
- **Bản riêng** (nút trong ô soạn, cho hai việc trong cùng một repo git) nằm ở thư mục `.deskpocket-wt` trong thư mục người dùng của bạn. Nút **Đưa về** đưa thay đổi của bản riêng vào thư mục của bạn ở dạng chưa commit. File nào của bạn bị nó thay hay xóa mà còn phần chưa commit thì bản cũ được giữ lại trong `.deskpocket-wt`, card ghi rõ mấy file và ở đâu; nếu nhánh của bạn đã có commit mới từ lúc tạo bản riêng thì mọi file bị thay đều được giữ. Chỗ giữ này **không tự dọn**: đủ 200 lần hoặc 1 GB cho một bản riêng thì Đưa về dừng lại cho tới khi bạn dọn bớt. **Xóa:** Cài đặt → Bản riêng liệt kê mọi bản riêng, kèm chỗ giữ bản cũ của từng bản; giữ nút để xóa. Xóa bản riêng thì phần đã làm còn ở nhánh `deskpocket/…`, kể cả commit bạn đã bỏ lại ở đó (nhánh `deskpocket/giu-…`, lời báo nói tên; không cần thì xóa nhánh đó, nhất là khi bạn từng lỡ commit file bí mật); còn file bị git bỏ qua (`.env`, `node_modules`) thì mất, cùng repo git riêng nào nằm trong đó. Trang nêu tên trước khi bạn giữ nút. Bản riêng mới xóa được một phần (có chương trình đang mở file ở đó) thì đừng làm tiếp trong đó: thứ viết thêm không được cất vào nhánh nữa, lần xóa sau sẽ dừng lại và nêu tên để bạn chép ra. Xóa bản cũ là mất hẳn. Bản riêng không còn card nào và chưa ai đụng vào thì tự xóa.
- **Trên Windows, bản riêng không có vùng an toàn** cho các lệnh git của nó. DeskPocket xét cấu hình git của repo trước và từ chối repo có dấu hiệu lạ, nhưng với repo bạn không tin thì đừng bật Bản riêng.

## 6. Cập nhật

Bàn của bạn nằm ở chỗ khác nên cập nhật không đụng tới.

**Bản chạy nền:** có bản mới thì trên bàn hiện một dòng với **Cập nhật** và **Để sau** (im 24 giờ). Không bấm Cập nhật thì không tải gì. Còn việc đang chạy thì DeskPocket tải trước rồi hỏi: cập nhật khi xong việc, hay dừng việc và cập nhật. Bản mới không chạy được thì nó tự quay về bản trước và nói ra.

**Cập nhật bằng gói tải về:** mở gói mới như lúc cài (mục 2), kể cả khi DeskPocket đang chạy. Nó tự chuyển sang bản mới; còn việc đang chạy thì nó hỏi trước. Từ 0.3.2 trở đi; đang dùng bản cũ hơn thì bấm **Tắt** ở Cài đặt → Ứng dụng trước, rồi mới mở gói.

Trang đang mở tự tải lại sau khi cập nhật. Bạn đang soạn dở thì nó chờ bạn bấm **Tải lại trang**.

DeskPocket kiểm chữ ký của file tải về; chữ ký sai thì không cài. Cập nhật xong mà có lời báo tiện ích trình duyệt khác bản thì tải lại tiện ích (mục 7).

**Bản có cửa sổ dòng lệnh:** mỗi lần mở, cửa sổ đó hỏi khi có bản mới: bấm **Enter** để cập nhật, gõ **k** rồi Enter để để sau. DeskPocket đang mở sẵn thì tắt rồi mở lại mới thấy câu hỏi. Trang đang mở từ trước thì tải lại sau khi cập nhật. **Linux:** bản 0.5.0 trở về trước báo "Chưa cập nhật được" ở bước này, vì không mở được file zip; tải bản mới bằng tay một lần (mục 2), bàn vẫn còn.

**Chuyển sang bản không cần cửa sổ đen:** trên bàn có lời mời chuyển (Windows từ bản 0.5.0; macOS chip Apple và Linux x64 từ bản 0.6.0). Đồng ý thì DeskPocket tự tải, cài vào chỗ cố định, tắt bản cũ rồi mở lại từ đó. Bàn giữ nguyên. Thư mục DeskPocket cũ bạn tự xóa được; đã nạp tiện ích trình duyệt từ thư mục đó thì nạp lại từ thư mục `extension` ở chỗ cài trước khi xóa. Từ đó mở DeskPocket bằng file ở chỗ cài.

| Máy | Chỗ cài | File để mở ở đó |
|---|---|---|
| Windows | `%LOCALAPPDATA%\DeskPocket` | `DeskPocket.cmd` |
| macOS | `~/Library/Application Support/DeskPocket` | `DeskPocket.command` (hoặc tải bản `.app` ở mục 2) |
| Linux | `~/.local/share/deskpocket` | `DeskPocket.sh` |

**Đừng quay về bản cũ** khi trên bàn đã có card từng được nén (`/compact`, hoặc Claude tự nén): bản cũ không đọc được card đó. Cũng vậy khi đã có card mang dòng "DeskPocket can thiệp" (một bước đứng im bị ngắt, hay một việc chạy lâu được nhắc). Cần quay về thì chép thư mục `.deskpocket` ra chỗ khác trước.

Bạn có tự sửa file trong thư mục DeskPocket thì bản cập nhật sẽ thay chúng. Bản trước đó còn ở thư mục `.update\old` (bản có cửa sổ dòng lệnh) hay `versions` ở chỗ cài (bản chạy nền), tới lần cập nhật sau.

Dùng Git thì `git pull` rồi bấm đúp **DeskPocket.cmd**: thư viện đổi thì nó tự cài lại.

### Gỡ DeskPocket

**Bản chạy nền:** Cài đặt → Ứng dụng → **Gỡ…**. Mọi mục đều chọn sẵn để xóa; bỏ dấu chọn ở thứ muốn giữ, rồi giữ nút **Giữ để gỡ**.

![Hộp Gỡ DeskPocket: ứng dụng, Claude Code đã tải, và bàn, mỗi mục một ô chọn](images/go.webp)

- **Bàn, hội thoại và cài đặt:** xóa là mất hẳn. Giữ lại thì lần sau cài là thấy bàn cũ.
- **Claude Code đã tải cho DeskPocket:** giữ lại thì lần sau cài không phải tải lần nữa.
- **Bản riêng** (chỉ hiện khi có): phần đã làm được cất vào nhánh của repo trước khi xóa. Bản nào chưa xóa được thì DeskPocket chưa gỡ gì, và nói vì sao.

Dự án của bạn, Claude Code ở terminal và đăng nhập của nó không bị đụng tới. Trang báo đang gỡ thì chờ khoảng nửa phút rồi hãy tắt máy.

Vài thứ bạn tự bỏ, nếu có:

- **Biểu tượng ứng dụng** đã cài từ trình duyệt: mở nó, bấm **⋯** ở góc cửa sổ, chọn **Uninstall DeskPocket** (Gỡ cài đặt).
- **Tiện ích DeskPocket:** mở `chrome://extensions` (Edge: `edge://extensions`), bấm **Remove**.
- File zip và thư mục đã giải nén.

Không mở được DeskPocket để bấm nút thì xóa tay: chỗ cài ở bảng trên, thư mục `.deskpocket` trong thư mục người dùng của bạn, và trên macOS thì cả **DeskPocket** trong Applications cùng file `~/Library/LaunchAgents/app.deskpocket.plist` nếu có. Còn thư mục `.deskpocket-wt` thì xem mục 5 trước khi xóa.

**Bản có cửa sổ dòng lệnh:** đóng cửa sổ đó, xóa thư mục bạn đã giải nén. Bàn nằm ở `.deskpocket` trong thư mục người dùng, muốn bỏ hẳn thì xóa cả thư mục đó.

## 7. Khi gặp lỗi

Bản chạy nền ghi lỗi vào `.deskpocket\daemon.log` trong thư mục người dùng của bạn.

| Thấy | Làm |
|---|---|
| `Chưa mở được DeskPocket` | Cài chưa xong: lý do ở ngay sau dòng đó. Thường là ổ đĩa đầy, hoặc phần mềm diệt virus đang giữ file |
| `DeskPocket chưa chạy được` | Cửa sổ đen in kèm những dòng cuối của log. Dòng đó nói cổng đang bận thì xem dòng dưới |
| `Cổng 5180 đang bận` | Một app khác đang dùng cổng đó. Mở PowerShell trong thư mục DeskPocket, chạy `.\DeskPocket.cmd --port 5190`. Linux, macOS: mở terminal ở chỗ cài, chạy `./DeskPocket.sh --port 5190` hay `./DeskPocket.command --port 5190` |
| `Máy chưa có Node.js` dù vừa cài | Đóng mọi cửa sổ đen rồi bấm lại; vẫn thế thì khởi động lại máy |
| `Chưa cập nhật được` | DeskPocket vẫn chạy bản đang có, lần mở sau sẽ hỏi lại. Lặp lại mãi thì tải zip ở mục 2 và giải nén ra thư mục mới |
| "Tiện ích DeskPocket khác bản với app" | Mở `chrome://extensions`, bấm nút tải lại ở tiện ích DeskPocket, rồi tải lại trang |
| "Chưa tải được Claude Code" | Xem lại mạng rồi bấm **Thử lại** trên bàn. Mạng công ty chặn `registry.npmjs.org` thì nhờ IT mở |
| "Chưa cập nhật được" trên bàn | Dòng đó nói lý do. DeskPocket vẫn chạy bản đang có; bấm **Thử lại**, hoặc tải zip ở mục 2 và mở từ đó. Cửa sổ nói bản đó "đã không chạy được trên máy này" mà bạn vẫn muốn thử lại thì xóa file `bad` ở chỗ cài (mục 6) rồi mở lại |
| `Chưa cài được thư viện` | Xem lại mạng, bấm lại **DeskPocket.cmd** |
| "DeskPocket thiếu bản Claude Code đi kèm" | Chỉ ở bản có cửa sổ dòng lệnh: lúc cài bị thiếu file. Tắt DeskPocket, xóa thư mục `daemon/node_modules`, rồi bấm lại **DeskPocket.cmd** |
| "Chưa nối được máy chủ MCP: …" | Chạy `claude mcp list` xem máy chủ đó báo lỗi gì, sửa xong thì hỏi lại |
| Claude nói không có công cụ mà bạn đã cài | Trong thư mục của card, chạy `claude mcp list`. Có mà bị tắt thì bật lại bằng `/mcp` trong `claude`. Dự án khai nó mà bạn đã bấm Từ chối thì mở card mới, app sẽ hỏi lại |

Chưa được nữa thì gửi người phát DeskPocket ảnh màn hình và những dòng trong cửa sổ lệnh hay cuối `daemon.log`. Che token trước khi gửi.
