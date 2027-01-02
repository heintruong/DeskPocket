<p align="center"><img src="assets/icon.svg" width="112" alt=""></p>

<h1 align="center">DeskPocket</h1>

<p align="center"><b>Bàn làm việc để làm việc với Claude Code.</b><br>Mỗi việc là một card trên canvas, thay cho một khung chat dài.</p>

<p align="center">
  <a href="https://github.com/heintruong/DeskPocket/releases/latest"><img src="https://img.shields.io/github/v/release/heintruong/DeskPocket?color=6E77EE" alt="Bản phát hành mới nhất"></a>
  <img src="https://img.shields.io/badge/Windows%20%7C%20macOS-4573C9" alt="Windows, macOS">
</p>

<p align="center">
  <a href="#bắt-đầu">Bắt đầu</a> ·
  <a href="#tính-năng">Tính năng</a> ·
  <a href="#cách-hoạt-động">Cách hoạt động</a> ·
  <a href="#tài-liệu">Tài liệu</a> ·
  <a href="README.md">English</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/desk-dark.webp">
  <img src="docs/images/desk-light.webp" alt="Một bàn DeskPocket: danh sách việc được tách thành card. Một card đã xong, các file đã đổi nằm bên cạnh; card khác đang xin quyền sửa file.">
</picture>

Mỗi card giữ trọn cuộc trò chuyện của nó. Tài liệu, thành quả và nhánh mới là các card nối thêm bên cạnh, có nhân vật pixel làm việc trên từng card. DeskPocket chạy ngay trên máy bạn, dùng đăng nhập Claude Code sẵn có.

> [!NOTE]
> Bản đầu, đang dùng hằng ngày với Claude thật. Chưa có: devlog. Ảnh chụp từ bản mẫu có sẵn trong app.

## Bắt đầu

Để làm việc thật thì cần tài khoản Claude; bản mẫu thì không.

**Windows:** [tải bản mới nhất](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket-windows-x64.zip), giải nén rồi bấm đúp `DeskPocket.cmd`. Không phải cài gì thêm: app chạy nền, tự mở trình duyệt, và lần đầu tải Claude Code (khoảng 170 MB). Có bản mới thì bàn hiện lời mời, bạn đồng ý mới tải. Hướng dẫn từng bước: [docs/CAI-DAT.md](docs/CAI-DAT.md).

**macOS (chip Apple):** [tải bản mới nhất](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket-macos-arm64.zip), mở ra, kéo **DeskPocket** vào Applications rồi bấm đúp. Lần đầu bị chặn vì file tải từ mạng: vào **System Settings → Privacy & Security** bấm **Open Anyway**.

**Linux (x64):** [tải bản mới nhất](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket-linux-x64.zip), giải nén rồi chạy `./DeskPocket.sh`. Lớp sandbox của Claude Code còn cần `bubblewrap`, `socat`, và thêm một bước trên Ubuntu: [xem ở đây](docs/CAI-DAT.md#thêm-cho-linux).

**Máy khác** (Mac Intel, chip ARM khác): cài [Node.js](https://nodejs.org) 24 trở lên, [tải bản này](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket.zip), giải nén rồi bấm đúp `DeskPocket.command`, hoặc chạy `./DeskPocket.command` trong terminal. Nó tự cài thứ cần thiết và chạy trong cửa sổ đó.

**Chạy từ terminal, dùng Git và Node.js 24 trở lên:**

```bash
git clone https://github.com/heintruong/DeskPocket.git
cd DeskPocket
node scripts/start.mjs
```

App mở ở http://localhost:5180. **Chỉ muốn xem thử?** Vào http://localhost:5180/?mock để xem bản mẫu với dữ liệu giả.

> [!WARNING]
> Trên Windows, lệnh chạy bằng PowerShell với toàn quyền của bạn, không có sandbox. DeskPocket chỉ hỏi trước những lệnh trông nguy hiểm (xóa dữ liệu, đọc giá trị riêng tư), còn lại chạy luôn, nên hãy cẩn thận với dự án lạ.

## Tính năng

<table>
<tr>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/decisions-dark.webp">
  <img src="docs/images/decisions-light.webp" alt="Hai card đang chờ bạn: một kế hoạch cần duyệt và một câu hỏi lựa chọn.">
</picture>

**Bạn luôn là người quyết.** Xin quyền, câu hỏi lựa chọn và kế hoạch nằm ngay trên card, cho thấy đúng điều sắp xảy ra. DeskPocket chỉ hỏi khi việc đó trông nguy hiểm: xóa dữ liệu, đọc giá trị riêng tư, ghi ra ngoài thư mục, và sửa file nếu bạn chưa chọn tự nhận sửa file. Trên macOS và Linux, lệnh chạy trong sandbox trước. Không muốn bị hỏi gì nữa thì chọn "Bỏ qua quyền" cho card đó.

</td>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/results-dark.webp">
  <img src="docs/images/results-light.webp" alt="Một card đã xong, trang HTML nó làm ra nằm thành card bên cạnh.">
</picture>

**Thành quả nằm trên bàn.** Tài liệu và trang HTML có lịch sử phiên bản, kèm diff của mọi file mà card đã đổi. Ảnh, PDF, video và âm thanh mà card làm ra thì mở xem ngay trong app; loại khác thì chỉ ra trong thư mục.

</td>
</tr>
</table>

- **Nhiều việc song song:** hỏi tiếp, rẽ nhánh từ bất kỳ câu trả lời nào, tách danh sách thành từng card, Dừng, Thử lại. Hai việc trong cùng một repo git? Bật **Bản riêng** để việc thứ hai làm ở một git worktree của nó; xong thì bấm một nút là thay đổi về thư mục của bạn, chưa commit. File nào hai bên cùng sửa đúng một chỗ thì không gì bị đụng tới và card nêu tên file đó.
- **Không mất việc:** bàn được lưu trong `~/.deskpocket` và về lại khi mở app, card cũ hỏi tiếp được. Việc dừng lúc tắt có nút Tiếp tục tất cả. Card đóng được cất vào "Đã đóng", tìm lại được bằng chữ trong cuộc trao đổi, xem lại nội dung hoặc mở lại được. Claude Code tự xóa cuộc trò chuyện sau 30 ngày; DeskPocket giữ lại của các card còn trên bàn và trong "Đã đóng" ([giới hạn](docs/CAI-DAT.md)).
- **Tiếp một phiên Claude Code:** đưa một phiên bạn đã mở ở terminal hay app Claude lên bàn thành card rồi hỏi tiếp ở đó. Card là bản tách ra, nên phiên gốc vẫn nguyên.
- **Bàn gọn gàng:** gom các việc liên quan vào một khung có tên, gập khung thành một xấp nhỏ khi chưa cần, xếp theo tên. Một nút xếp cả bàn thành lưới theo tên hoặc thời gian tạo, có Hoàn tác. Tìm card bằng vài chữ (`/` hoặc `⌘/Ctrl + F`), không cần gõ dấu.
- **Theo đúng dự án của bạn:** đọc `CLAUDE.md` và skill, của dự án lẫn của riêng bạn (`~/.claude`), cả skill và lệnh của các plugin bạn đã bật trong Claude Code (không gồm hook, máy chủ MCP và chương trình của plugin); tôn trọng luật cấm `permissions.deny` trong `.claude/settings.json`, `.claude/settings.local.json` của dự án và trong `~/.claude/settings.json` của riêng bạn; dùng các máy chủ MCP đã cài trong Claude Code. Máy chủ khai trong `.mcp.json` của dự án chỉ mở khi bạn đồng ý. Công cụ đã cài thì dùng được luôn; chỉ công cụ có tên nói là xóa mới hỏi, cho phép được theo công cụ hoặc theo máy chủ trong từng card.
- **Nhiều tài khoản:** mỗi tab là một instance Claude Code (`~/.claude` hoặc `~/.claude-<tên>`, dùng chung với terminal) với bàn riêng, và cho thấy đã dùng bao nhiêu giới hạn của gói, bao giờ đặt lại.
- **Bàn trên điện thoại:** ở điện thoại, bàn thành một danh sách; giao việc, trả lời xin quyền và mở trọn từng card. Mặc định tắt, xem [bên dưới](#dùng-trên-điện-thoại).
- **Xem test trên trình duyệt:** Claude test trong Chrome hoặc Edge của bạn thì tab đó chiếu trực tiếp lên một card; phóng to để bấm và gõ. Mặc định tắt, cần cài [tiện ích](docs/CAI-DAT.md) trong `extension/`.
- **Đóng trang, việc vẫn chạy:** việc đang làm chạy tiếp cả khi không còn trang nào mở, và máy báo bạn khi có việc cần duyệt, lỗi hoặc xong (bật trong Cài đặt).
- **Việc treo thì tự gỡ:** Claude im 15 phút, hay một công cụ im 60 phút, thì bước đó bị ngắt để Claude tìm cách khác; việc chạy dài thì cứ 30 phút Claude được nhắc tự kiểm xem có đang đúng hướng không.
- **Còn có:** `/compact`, `/clear` và `/rewind` ngay trong card, đính kèm file (ảnh, PDF, chữ; loại khác khi card có thư mục), plan mode, thông báo hệ thống, theme sáng và tối, radio nhạc jazz.

## Dùng trên điện thoại

DeskPocket mở cửa trong một mạng riêng đã mã hóa như [Tailscale](https://tailscale.com/download), không mở ra Wi-Fi thường. Có địa chỉ HTTPS của riêng bạn thì vào được cả ở địa chỉ đó.

1. Cài Tailscale trên máy này và trên điện thoại, đăng nhập cùng một tài khoản.
2. Trong DeskPocket, mở **Cài đặt → Kết nối** rồi bật công tắc.
3. Bấm **Thêm thiết bị**, quét mã bằng máy ảnh của điện thoại. Mỗi mã dùng một lần, trong 5 phút.

HTTPS là tùy chọn, cách thêm có ngay trong mục đó. Trỏ proxy vào đúng cổng ghi ở đó, không bao giờ trỏ vào cổng chính của DeskPocket (5180): cổng chính không hỏi khóa thiết bị.

Tên miền công khai thì cả internet gõ được vào cổng đó: giữa người lạ và quyền chạy lệnh trên máy bạn chỉ có khóa thiết bị và mã 5 phút. Nên đặt nó sau một mạng riêng, hoặc thêm một lớp đăng nhập ở proxy.

Máy không có trình duyệt thì chạy daemon với `--remote-https <địa chỉ>` và `--pair` (in đường dẫn ghép ra terminal lúc khởi động). `--remote-https` chỉ mở đường HTTPS, không mở địa chỉ mạng riêng.

> [!WARNING]
> Thiết bị đã thêm làm được mọi thứ như bạn ngồi ở máy, kể cả chạy lệnh. Chỉ thêm máy của bạn; mất máy nào thì gỡ nó ở cùng mục đó.

## Cách hoạt động

```mermaid
flowchart TB
  A["Trình duyệt<br>card trên canvas"] <-->|localhost, hoặc mạng riêng khi bạn bật| B["Daemon DeskPocket<br>Node.js"]
  B <-->|Claude Agent SDK| C["Claude Code<br>mỗi card một session"]
  C --> D["Dự án của bạn<br>file, lệnh, MCP"]
  B --> E[("~/.deskpocket<br>bàn đã lưu")]
```

## Phát triển

```bash
node scripts/setup.mjs              # một lần, và sau mỗi lần lấy bản mới: kiểm Node, cài thư viện
node daemon/server.js               # daemon + giao diện, tùy chọn --port N, --remote-port N, --remote-https <địa chỉ>, --pair, --watch-step <phút>, --watch-tool <phút>, --watch-check <phút>
python3 scripts/serve.py            # chỉ giao diện với dữ liệu giả, mở ?mock
```

Daemon dùng đăng nhập Claude Code sẵn có trên máy (chạy `claude` rồi gõ `/login`). Đã thử trên macOS (Node 26) và Windows 11 (Node 24) với Claude thật. App dùng ES module nên phải mở qua server, không mở thẳng file được. `serve.py` tắt cache, nên sửa code xong chỉ cần tải lại trang. Quy ước cho người đóng góp và agent: [AGENTS.md](AGENTS.md).

## Cấu trúc

<details>
<summary>Cây thư mục, mỗi file một dòng</summary>

```
index.html              khung trang và CSS (mọi màu đọc từ token của theme)
src/app.js              `desk` API, vẽ và đóng card, kéo, camera, ô soạn, khung chi tiết, tab (bản đồ module: docs/ARCHITECTURE.md mục 3)
src/ui.js               icon, hàm DOM nhỏ, chip, thông báo nhanh
src/widgets.js          khuôn và danh sách tiện ích trên bàn; mỗi tiện ích một file trong src/widgets/
src/widgets/radio.js    dải radio (giao diện)
src/state.js            mọi card và các bàn (tab): camera, vòng ngữ cảnh
src/layout.js           tự xếp chỗ card, đường nối, hộp khung, xếp lưới
src/groups.js           khung gom việc: gom, gập thành xấp, id nào thuộc khung nào
src/find.js             khớp chữ khi tìm card và tìm trong "Đã đóng" (không dấu), thứ tự và chia khung của danh sách điện thoại, thuần
src/search.js           ô tìm card
src/closed-view.js      xem một việc đã đóng, chỉ để đọc
src/phone.js            chế độ điện thoại: mục lục của bàn thay cho canvas
src/owns.js             mục Bản riêng trong Cài đặt: danh sách, xóa, dọn bản cũ
src/remove.js           hộp Gỡ DeskPocket trong Cài đặt
src/remote.js           mục Kết nối trong Cài đặt: công tắc, mạng, mã QR, thiết bị, hướng dẫn
src/install.js          mục Ứng dụng trong Cài đặt: cài thành ứng dụng (PWA)
src/sw.js               service worker: trang "DeskPocket chưa chạy" khi mở bàn lúc daemon tắt
src/release.js          lời cho bản mới và cho việc tải Claude Code
src/card-view.js        nội dung card việc và ghi chú: hội thoại, xin quyền, khung gõ
src/still.js            nút đang ngắm hay đang nhấn thì đứng yên lúc card đang dài ra theo chữ
src/beside.js           card đi kèm: tài liệu, Thành quả, Tiến độ
src/bridge.js           backend thật: nối với daemon, suy ra nhân vật / ăn mừng / camera từ trạng thái card
src/desks.js            tab tài khoản, trang cài đặt tài khoản, thông báo kết nối (hàm thuần)
src/mock.js             backend giả (`?mock`): kịch bản demo (hỏi đáp, kế hoạch, thao tác file, devlog, bàn có khung kiêm hướng dẫn)
src/controls.js         chip model / chế độ / effort, menu `/` và `@`
src/attach.js           file đính kèm: chọn, dán, kéo thả, kiểm loại và cỡ, tải lên
src/att-view.js         thẻ của file đính kèm, ảnh công cụ trả về, xem ảnh lớn
src/live.js             card Trình duyệt: tab nào thuộc card nào, nối với tiện ích, chuột và phím
src/notify.js           thông báo hệ thống khi bạn ở chỗ khác, tiêu đề tab trình duyệt
src/folders.js          hộp chọn thư mục làm việc
src/path.js             tách, nối đường dẫn kiểu macOS và Windows
src/md.js               markdown nhỏ cho câu trả lời (escape trước khi định dạng)
src/radio.js            radio: 7 kênh, danh sách bài và điều khiển thẻ `<audio>`
src/artifact.js         sản phẩm của agent: diff theo dòng, khung HTML sandbox
src/pair.html, pair.js  trang ghép: thứ duy nhất một thiết bị chưa ghép thấy được
src/frame.html          khung chạy HTML của agent, tách khỏi quyền của app
src/splash.js           logo màn hình tải
src/look.js             đăng ký theme, bộ nhân vật đang dùng, lưu cài đặt người dùng
src/themes/clean.js     theme mặc định (mẫu để viết theme mới)
src/life.js             hợp đồng vòng đời card: khoảnh khắc, trạng thái, lưới an toàn
src/fx.js               phong cách hiệu ứng card (xuất hiện, ăn mừng, gồng, biến mất, trạng thái)
src/sfx.js              âm thanh (WebAudio, không cần file)
src/sprite.js           vẽ nhân vật pixel từ bộ nhân vật
src/validate.js         luật hợp lệ của nhân vật (dùng chung app và script)
src/panel.js            bảng Cài đặt
src/record.js           dữ liệu của card: dựng từ tin, đổi ra JSON và ngược lại, cắt bớt (giao diện và daemon dùng chung)
src/wire.js             hợp đồng tin trình duyệt ↔ daemon (dùng chung hai bên)
src/vendor/lit-html/    thư viện vẽ lit-html 3.3.3 chép từ npm (BSD-3, nguồn ở README.md trong thư mục)
src/vendor/uqr/         thư viện tạo mã QR uqr 0.1.3 chép từ npm (MIT, nguồn ở README.md trong thư mục)
daemon/server.js        daemon local: phục vụ giao diện, SSE + POST
daemon/security.js      kiểm tra Host, Origin, token, đường dẫn file, thư mục
daemon/queue.js         khóa thư mục, giới hạn lượt chạy, hàng quyết định theo card
daemon/apart.js         bản riêng của repo (git worktree) cho việc song song; chỗ duy nhất daemon chạy git
daemon/clear.js         xóa bản riêng và chỗ giữ bản cũ, không làm mất phần chưa nằm trên nhánh nào
daemon/bring.js         đưa thay đổi của bản riêng vào thư mục của bạn: được hết hoặc không gì đổi, không ghi xuyên symlink
daemon/translate.js     đổi message của Agent SDK thành tin cho trình duyệt
daemon/desk-tools.js    công cụ `document`, `list` để Claude đưa tài liệu, danh sách việc lên bàn
daemon/mcp.js           máy chủ MCP người dùng đã cài: đọc cấu hình, luật quyền từng công cụ, che bí mật
daemon/plugins.js       plugin cá nhân: hỏi danh sách đang bật, chép phần chữ có lọc
daemon/skills.js        skill của dự án và skill riêng: dựng bản đã lọc cho card; phép lọc và hàm chép chung
daemon/deny.js          luật cấm `permissions.deny` của dự án và của bạn
daemon/shots.js         ảnh do công cụ MCP trả về: kiểm loại và cỡ, giữ bản gốc trong bộ nhớ
daemon/guide.js         bộ hướng dẫn cho Claude: cách dùng bàn, đi kèm mọi lượt
daemon/changes.js       Thành quả: file nào card đã đổi, diff ra sao
daemon/made.js          file card làm ra để xem trong app: nhận loại theo chữ ký, Range, lệnh chỉ ra file trong thư mục
daemon/paths.js         đường dẫn nằm trong hay ngoài thư mục làm việc
daemon/sessions.js      card ↔ session Claude: gọi query(), cấu hình chốt, dừng, thử lại, đóng
daemon/blobs.js         kho file đính kèm: ảnh, PDF, chữ trong bộ nhớ, loại khác trên đĩa; hạn, trần
daemon/rundir.js        thư mục tạm của lần chạy, dọn thư mục daemon chết để lại; chỗ làm việc cố định của card "Không thư mục"
daemon/saved.js         bản lưu của mỗi bàn: dựng card từ tin đã phát, ghi trễ, đọc lại và phát cho trang
daemon/closed.js        kho "Đã đóng" của mỗi bàn: cất nhánh, danh sách, luật dọn
daemon/keep.js          giữ phiên của card khỏi bị Claude Code dọn sau 30 ngày
daemon/terminal.js      phiên Claude Code ở terminal hay app Claude: danh sách, dựng card từ một phiên
daemon/terminal-read.js tiến trình con đọc phiên bằng hàm của SDK, theo môi trường của tab
daemon/store.js         kho: ghi nguyên tử file JSON trong ~/.deskpocket/
daemon/pages.js         các trang đang mở bàn, tin nào tới trang nào
daemon/notify.js        thông báo của hệ điều hành khi không còn trang nào mở
daemon/watch.js         canh lượt treo và lượt chạy quá dài: đồng hồ và lời nhắc Claude
daemon/lock.js          mỗi thư mục nhà một daemon: khóa, cổng đang chạy
daemon/claude-code.js   bản cài: tải Claude Code từ npm ở lần chạy đầu, kiểm mã băm
daemon/updates.js       cập nhật từ giao diện: xem bản mới, tải, kiểm chữ ký, đổi bản
daemon/release-key.js   khóa công khai để kiểm chữ ký bản cập nhật (trống thì từ chối mọi bản)
daemon/download.js      tải một file ra đĩa, tính mã băm dọc đường
daemon/unzip.js         lấy vài file đã biết tên ra khỏi một file zip
daemon/autostart.js     tự chạy khi đăng nhập máy (Windows: khóa Run; macOS: LaunchAgents; Linux: autostart)
daemon/remove.js        nút Gỡ DeskPocket: phần làm lúc daemon còn chạy
daemon/sandbox.js       Linux: máy có chạy được sandbox của Claude Code không, để nhắc
daemon/remote.js        Kết nối: dò mạng, công tắc, cổng từ xa, ghép và gỡ thiết bị
daemon/limits.js        mức dùng gói: hỏi SDK, đổi ra dạng gửi cho trang (hàm thuần)
daemon/accounts.js      tài khoản: mỗi tab một instance Claude Code (~/.claude, ~/.claude-<tên>), một bộ session
daemon/test/            kiểm tra daemon (`node --test "daemon/test/*.test.mjs"`)
extension/              tiện ích Chrome/Edge: chiếu tab mà công cụ khác đang điều khiển (bg.js), lệnh được phép (input.js), icon xuất từ assets/icon.svg (icons/)
assets/characters/      bộ nhân vật: pocket.js, office (dân văn phòng), workers (công nhân), index.js (đăng ký)
assets/icon.svg         logo app (card thò khỏi túi jean, nền tím lavender)
assets/icon.png         logo cho thông báo, 256×256, xuất từ icon.svg (macOS: đặt width và height 256 trong bản chép của SVG rồi `sips -s format png`)
assets/app.webmanifest  khai báo ứng dụng (PWA), dùng icon-192.png, icon-512.png và icon-maskable.png, xuất từ icon.svg
scripts/test.mjs        chạy hết các bài kiểm tra bên dưới và của daemon
scripts/update.mjs      bản zip tự cập nhật từ GitHub Releases khi mở (docs/ARCHITECTURE.md mục 11)
DeskPocket.cmd          bấm đúp trên Windows: cài nếu cần, chạy, mở trình duyệt (gọi scripts/start.mjs); dùng cho bản clone và bản zip nhẹ
scripts/pack.mjs        dựng các file phát hành: DeskPocket.zip (nhẹ), ba gói kèm Node (Windows, macOS, Linux), chữ ký
scripts/DeskPocket.cmd  file để bấm trong bản kèm Node: gọi launch.mjs bằng Node nằm cạnh nó
scripts/DeskPocket.sh   như trên cho Linux, và ở chỗ cài của macOS
scripts/DeskPocket-macos.sh  chương trình chính của DeskPocket.app
scripts/launch.mjs      bản kèm Node: cài vào chỗ cố định, mở bản đang dùng (file `current`)
scripts/keeper.mjs      bản kèm Node: trông coi daemon chạy nền, ghi log, đổi bản khi cập nhật, quay về khi bản mới hỏng
scripts/remove.mjs      bản kèm Node: xóa bản cài khỏi máy sau khi daemon thoát
DeskPocket.command      như trên cho macOS (bấm đúp) và Linux (./DeskPocket.command)
scripts/setup.mjs       kiểm Node, cài thư viện của daemon (không đụng tới Claude)
scripts/fake-home.mjs   thư mục nhà giả cho bài kiểm tra daemon, để không đụng nhà thật
scripts/check.mjs       kiểm tra asset nhân vật, theme, CSS tiện ích và màu trong index.html
scripts/md-test.mjs     kiểm tra src/md.js
scripts/artifact-test.mjs  kiểm tra src/artifact.js
scripts/wire-test.mjs   kiểm tra src/wire.js
scripts/bridge-test.mjs  kiểm tra src/bridge.js với daemon giả
scripts/desks-test.mjs  kiểm tra tab và trang tài khoản (src/desks.js)
scripts/layout-test.mjs  kiểm tra xếp chỗ card, đường nối, hộp khung, xếp lưới (src/layout.js)
scripts/groups-test.mjs  kiểm tra id nào ở lại, id nào rời khung (src/groups.js)
scripts/find-test.mjs    kiểm tra khớp chữ khi tìm card, danh sách điện thoại (src/find.js)
scripts/owns-test.mjs    kiểm tra lời của mục Bản riêng (src/owns.js)
scripts/remote-test.mjs  kiểm tra phần thuần của mục Kết nối (src/remote.js)
scripts/install-test.mjs  kiểm tra gói phát hành và việc cài (scripts/pack.mjs, launch.mjs, daemon/unzip.js)
scripts/keeper-test.mjs  kiểm tra trông coi với daemon giả (scripts/keeper.mjs)
scripts/release-test.mjs  kiểm tra lời mời bản mới và lời lúc tải Claude Code (src/release.js)
scripts/pwa-test.mjs    kiểm tra manifest, icon, service worker, cách cài (src/install.js, src/sw.js)
scripts/ui-check.mjs     tùy chọn: lái Edge hoặc Chrome không giao diện qua tìm card, khung, sắp xếp lại bàn, phiên Claude Code, chế độ điện thoại, mục Kết nối, bấm nút lúc card đang nhận chữ
scripts/browser.mjs     phần dùng chung của ui-check và perf-check: lấy `desk` ra để thử, đóng trình duyệt và dọn hồ sơ tạm
scripts/browser-test.mjs  kiểm tra phần dọn đó (scripts/browser.mjs)
scripts/perf-check.mjs   tùy chọn: đo độ mượt của bàn khi có nhiều card, trên bản mock
scripts/turns-test.mjs  kiểm tra danh sách lượt (src/turns.js)
scripts/record-test.mjs  kiểm tra dữ liệu của card (src/record.js)
scripts/attach-test.mjs  kiểm tra file đính kèm (src/attach.js)
scripts/look-test.mjs   kiểm tra cài đặt chung của các tab trình duyệt (src/look.js)
scripts/notify-test.mjs  kiểm tra thông báo và tiêu đề tab với Notification giả (src/notify.js)
scripts/live-test.mjs   kiểm tra card Trình duyệt và tiện ích với `chrome` giả (src/live.js, extension/)
scripts/folders-test.mjs  kiểm tra hộp chọn thư mục (src/folders.js, src/path.js)
scripts/radio-test.mjs  kiểm tra radio với thẻ audio giả (src/radio.js)
scripts/serve.py        server dev (tắt cache)
scripts/draw-people.py  vẽ hai bộ office và workers, xuất sprite sheet PNG
scripts/export-sheet.mjs  xuất một bộ nhân vật ra sprite sheet PNG (mẫu cho họa sĩ)
```

</details>

## Tài liệu

- [docs/CAI-DAT.md](docs/CAI-DAT.md): một trang cho đồng nghiệp: cài, chạy, thử một vòng, cập nhật, khi gặp lỗi.
- [docs/DESIGN.md](docs/DESIGN.md): tinh thần thiết kế, bố cục, card, màu, chữ, khoảng cách, thành phần dùng chung, chuyển động, lời văn, trợ năng, nợ thiết kế.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): kiến trúc hệ thống (trình duyệt, daemon local, Agent SDK), các quyết định đã chốt, giao thức, bảo mật, kết quả rà kiến trúc, lộ trình.
- [docs/UI-SPEC.md](docs/UI-SPEC.md): loại card, luật hoạt động, `desk` API giữa giao diện và backend, các điểm chưa quyết cho PRD.
- [docs/THEMES.md](docs/THEMES.md): viết theme, danh sách token, viết hiệu ứng và gói âm thanh.
- [docs/CHARACTERS.md](docs/CHARACTERS.md): bộ nhân vật, chuẩn asset, JSON nhân vật, vẽ bộ phận, tư thế và cả bộ mới.
- [docs/CAI-THIEN.md](docs/CAI-THIEN.md): danh sách gợi ý cải thiện, xếp từ nhỏ tới lớn, kèm trạng thái từng mục.

## Nhạc của radio

Music by **Purrple Cat** ([purrplecat.com](https://purrplecat.com)), cả 7 tuyến trên [jazzplaylist.com](https://jazzplaylist.com/jazz-playlists/) (Late Night Jazz, Rainy Day Jazz, Morning Coffee Jazz, Cozy Fireside Jazz, Study Jazz, City Jazz After Dark, Upbeat Jazz; 105 bài), giấy phép [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (theo [trang giới thiệu](https://jazzplaylist.com/about/), xem ngày 23/12/2026). Nhạc giữ nguyên, không chỉnh sửa.

Repo không chứa file nhạc: app **tạm thời** phát thẳng từ máy chủ của họ. Trước khi phát hành cho người khác phải chép file về hoặc hỏi nghệ sĩ.

## Kiểm tra

```bash
node scripts/test.mjs                  # mọi bài: check.mjs, scripts/*-test.mjs, daemon (không gọi Claude thật)
node scripts/<tên>-test.mjs            # chạy riêng một bài
node scripts/check.mjs nhan-vat.json [--pack <id-bộ>]   # kiểm tra thêm một file nhân vật
```
