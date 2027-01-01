# Cài DeskPocket trên máy của bạn

Hướng dẫn cho đồng nghiệp dùng Windows.

## 1. Cần có trước

| Thứ | Ghi chú |
|---|---|
| [Node.js](https://nodejs.org) 24 trở lên | Tải bản LTS, bấm Next tới hết |

Chỉ cần vậy là cài và xem được bản mẫu. Để làm việc thật thì thêm:

| Thứ | Để làm gì |
|---|---|
| Tài khoản Claude | Đã đăng nhập Claude Code trên máy thì DeskPocket dùng luôn đăng nhập đó |
| Máy chủ MCP bạn cần (không bắt buộc) | Cho Claude dùng công cụ ngoài: Jira, Trello, trình duyệt… |

### Thêm cho Linux

Lớp sandbox của Claude Code cần `bubblewrap` và `socat` (Ubuntu: `sudo apt install bubblewrap socat`).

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

1. Tải [bản mới nhất](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket.zip).
2. Bấm chuột phải vào file zip, chọn **Extract All**. Đặt thư mục ở chỗ nào bạn muốn giữ lâu dài.
3. Mở thư mục vừa giải nén, bấm đúp **DeskPocket.cmd**.

**macOS, Linux:** giải nén rồi bấm đúp **DeskPocket.command** (Linux: mở terminal trong thư mục đó, chạy `./DeskPocket.command`). Lần đầu macOS chặn vì file tải từ mạng: đóng hộp báo đó, mở **System Settings → Privacy & Security**, kéo xuống bấm **Open Anyway** rồi nhập mật khẩu máy. Nút này chỉ hiện trong khoảng một giờ sau khi bị chặn. Từ đây chỗ nào ghi DeskPocket.cmd thì bạn dùng DeskPocket.command.

Windows có thể hỏi vì file tải từ mạng: chọn **Run**, hoặc **More info → Run anyway**. Lần đầu nó tải vài trăm MB thư viện, xong thì trình duyệt tự mở http://localhost:5180.

## 3. Dùng hằng ngày

Bấm đúp **DeskPocket.cmd**. Giữ cửa sổ đen mở khi làm việc. Bàn được lưu, lần sau mở lại vẫn còn.

- **Tắt:** Cài đặt → Ứng dụng → **Tắt DeskPocket**, hoặc đóng cửa sổ đen. Chỉ đóng trang thì DeskPocket vẫn chạy. Còn việc đang chạy thì nút hỏi lại một lần.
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

Một skill riêng không hiện trong card, hay thiếu file phụ, thì xem cửa sổ dòng lệnh đang chạy DeskPocket: ở đó có một dòng nêu tên skill và lý do. Skill bị bỏ khi có hơn 10.000 mục hoặc quá 200 MB (thường vì `node_modules` nằm trong skill), hoặc khi `SKILL.md` là symlink trỏ ra ngoài thư mục của skill. File phụ trỏ ra ngoài hay không đọc được thì chỉ file đó bị bỏ.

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

Mỗi lần mở, DeskPocket tự xem có bản mới không. Có thì cửa sổ đen hỏi: bấm **Enter** để cập nhật, gõ **k** rồi Enter để để sau. Bàn của bạn nằm ở chỗ khác nên không bị đụng tới. DeskPocket đang mở sẵn thì đóng cửa sổ đen rồi mở lại mới thấy câu hỏi. Trang DeskPocket đang mở từ trước thì tải lại sau khi cập nhật.

**Đừng quay về bản cũ** khi trên bàn đã có card từng được nén (`/compact`, hoặc Claude tự nén): bản cũ không đọc được card đó. Cũng vậy khi đã có card mang dòng "DeskPocket can thiệp" (một bước đứng im bị ngắt, hay một việc chạy lâu được nhắc). Cần quay về thì chép thư mục `.deskpocket` ra chỗ khác trước.

Bạn có tự sửa file trong thư mục DeskPocket thì bản cập nhật sẽ thay chúng. Bản trước đó còn ở thư mục `.update\old`, tới lần cập nhật sau.

Dùng Git thì `git pull` rồi bấm đúp **DeskPocket.cmd**: thư viện đổi thì nó tự cài lại.

## 7. Khi gặp lỗi

| Thấy | Làm |
|---|---|
| `Cổng 5180 đang bận` | Một app khác đang dùng cổng đó. Mở PowerShell trong thư mục DeskPocket, chạy `.\DeskPocket.cmd --port 5190` |
| `Máy chưa có Node.js` dù vừa cài | Đóng mọi cửa sổ đen rồi bấm lại; vẫn thế thì khởi động lại máy |
| `Chưa cập nhật được` | DeskPocket vẫn chạy bản đang có, lần mở sau sẽ hỏi lại. Lặp lại mãi thì tải zip ở mục 2 và giải nén ra thư mục mới |
| "Tiện ích DeskPocket khác bản với app" | Mở `chrome://extensions`, bấm nút tải lại ở tiện ích DeskPocket, rồi tải lại trang |
| `Chưa cài được thư viện` | Xem lại mạng, bấm lại **DeskPocket.cmd** |
| "DeskPocket thiếu bản Claude Code đi kèm" | Lúc cài bị thiếu file. Tắt DeskPocket, xóa thư mục `daemon/node_modules`, rồi bấm lại **DeskPocket.cmd** |
| "Chưa nối được máy chủ MCP: …" | Chạy `claude mcp list` xem máy chủ đó báo lỗi gì, sửa xong thì hỏi lại |
| Claude nói không có công cụ mà bạn đã cài | Trong thư mục của card, chạy `claude mcp list`. Có mà bị tắt thì bật lại bằng `/mcp` trong `claude`. Dự án khai nó mà bạn đã bấm Từ chối thì mở card mới, app sẽ hỏi lại |

Chưa được nữa thì gửi người phát DeskPocket ảnh màn hình và những dòng trong cửa sổ lệnh. Che token trước khi gửi.
