# Dân văn phòng dùng được ngay

**Trạng thái:** chủ dự án duyệt 2/1/2027, kèm hai sửa đổi của chủ dự án: lệnh gốc gập sau "Chi tiết", và không chọn thư mục thì có thư mục mặc định ("gõ là chạy"). Bước 0 xong 2/1/2027, còn chờ mở thử bằng Word và Excel thật. Phần lõi trong daemon đã viết trên nhánh `van-phong-loi-daemon` (chủ dự án đồng ý làm trước, không chờ PWA); giao diện chưa viết. Mã trong [CAI-THIEN.md](../CAI-THIEN.md): L10.

**Mục tiêu:** một người không rành công nghệ mở DeskPocket lần đầu, giao được việc thật và hiểu mình đang cho phép điều gì, không cần ai ngồi cạnh.

**Nguồn:** chủ dự án 2/1/2027 ("nhắm đến trải nghiệm người dùng hơn, đặc biệt dân văn phòng không quá rành công nghệ như dev"); so sánh ở [docs/doi-thu/](../doi-thu/README.md) (D1, D2, D3).

**Xong khi:** một đồng nghiệp không phải dev, trên Windows, tự ra kết quả đầu tiên từ file của họ trong 5 phút, và nói lại đúng một thẻ xin quyền đang hỏi gì.

## Hiện nay vấp ở đâu

Đã thấy khi mở app như người mới, ngày 2/1/2027:

1. Bàn trống chỉ có "Nhấn + hoặc N". Không có gợi ý nào: nút "Thử nhanh" chỉ có ở bản giả lập.
2. Gửi câu đầu tiên thì bị chặn lại hỏi thư mục. Người mới không biết chọn gì; chọn "Không thư mục" thì Claude không tạo được Word, Excel.
3. Thẻ xin quyền đưa nguyên lệnh, ví dụ `rm -rf …`, không nói lệnh đó gây ra gì.
4. Nhiều chữ kỹ thuật hiện ngay từ đầu: instance, Bản riêng, Mức suy nghĩ, phiên Claude Code.

## Ràng buộc

- Không cắt khả năng nào của agent: chỉ **giấu**, và luôn có chỗ bật lại.
- Daemon gửi mã, giao diện chọn lời. Không thêm thư viện. Chạy trên cả Windows và macOS.
- Không nới luật hỏi quyền đã chốt 28/12: cái gì đang hỏi thì vẫn hỏi, cái gì đang không hỏi thì vẫn không.
- **Chỉ bắt đầu sau khi nhánh `pwa-giai-doan-1` đã gộp**, vì hai bên cùng sửa `app.js`, `panel.js`, `look.js`, `wire.js`.

## Bước 0. Thử trước khi viết mã

Cả đợt dựa vào một điều chưa kiểm: Claude làm được Word, Excel trên máy văn phòng **không có Python**. Mới thử `.xlsx`; `.docx` chưa thử.

Trên máy Windows, với Haiku, trong một thư mục tạm, PATH không có Python:

| Thử | Đạt khi |
|---|---|
| Tóm tắt một PDF 10 trang | Đúng nội dung, có số trang |
| Gộp 3 file `.xlsx` | File mới mở được bằng Excel, đủ dòng, file gốc không đổi |
| Soạn một báo cáo `.docx` | Mở được bằng Word, tiếng Việt đúng dấu |
| Xem trường `description` của 10 lệnh | Ghi lại: có bao nhiêu lệnh có, bằng tiếng gì |

Việc nào không đạt thì **bỏ khỏi việc mẫu**, và báo chủ dự án trước khi làm tiếp. Không mời người mới bấm vào thứ sẽ hỏng.

### Kết quả 2/1/2027

**Cách thử:** `heinpc`, `claude-haiku-5-5`, chạy `query()` với đúng `optionsFor` và `GUIDE` của daemon (chế độ "Hỏi trước"), câu hỏi lấy nguyên từ bảng việc mẫu ở phần B. PATH chỉ còn `System32`, PowerShell 5.1 và Node: không Python, `py`, `pwsh`, Git. Máy này **không cài Office**, nên "mở được" được kiểm bằng LibreOffice, `openpyxl`/`python-docx` và bộ kiểm của Open XML SDK (Microsoft), không phải bằng Word hay Excel thật.

| Thử | Kết quả | Chấm |
|---|---|---|
| Tóm tắt PDF 10 trang | 3/3 lượt: đủ 5 ý, số liệu và số trang đều đúng, 9–12 giây, không chạy lệnh nào | Đạt |
| Gộp 3 file `.xlsx` | 6/6 file: đủ 125 dòng, mọi ô khác hai dòng lệch khớp file gốc, ngày và số giữ đúng kiểu, số 0 đầu điện thoại còn nguyên, tên file gốc đúng, file gốc không đổi. Cả 6 lượt chỉ đúng 2 dòng lệch cột đã cài sẵn; 5 lượt tự căn lại hai dòng đó trong file mới và có nói ra, 1 lượt giữ nguyên rồi hỏi. 85–169 giây. 1/6 file có một lỗi thứ tự thẻ nhỏ trong phần kiểu chữ | Đạt, chờ mở bằng Excel thật |
| Soạn báo cáo `.docx` | 12/12 file: mở được, đủ ý, đúng dấu. 26–49 giây. 1/12 file **mất hết định dạng** (không tiêu đề, không gạch đầu dòng) mà Claude không nhận ra; 1/12 có lỗi thứ tự thẻ nhỏ | Đạt, chờ mở bằng Word thật |
| `description` của lệnh | Khi chưa có câu nhắc: 72/72 lệnh có, **72/72 bằng tiếng Anh**, dù hỏi bằng tiếng Việt | Cần câu nhắc |

Trong số các file trên, 9 file Word và 1 file Excel chạy khi đã thêm câu nhắc nêu bên dưới. Bốn lượt khác (3 Word, 1 Excel) không ra file vì bộ duyệt tự động của script thử từ chối nhầm lệnh. Không tính vào bảng, nhưng cho thấy: **bấm "Từ chối" là người dùng không có file**, chỉ có nội dung trong câu trả lời.

**Điều plan chưa tính tới:**

1. **Soạn Word lần nào cũng hiện thẻ "xóa file".** 11/11 lượt, Claude viết `if (Test-Path $out) { Remove-Item $out }` ngay trước khi tạo file mới, nên `risky` bắt. Gộp Excel cũng vậy ở 4/7 lượt. Theo phần A, người mới bấm "Soạn báo cáo Word" sẽ thấy "Xóa file hoặc nội dung file, không qua Thùng rác", và dễ bấm Từ chối.
2. **`risky` báo nhầm mật khẩu.** Lệnh đọc Excel có `$_.Key` (khóa của bảng băm trong PowerShell) bị coi là đọc chỗ chứa khóa, ở 2/7 lượt gộp Excel. Trước đây thẻ chỉ hỏi chung chung; sang phần A thẻ sẽ nói hẳn một điều sai: "Đọc chỗ thường chứa mật khẩu hoặc khóa".
3. **Để lại file phụ.** Gộp Excel có lượt để lại `scripts/`, `extract/`, `verify/` hoặc file `.ps1` cạnh kết quả, và 3 lượt (1 Word, 2 Excel) tạo `scripts` ở **thư mục cha** của thư mục làm việc mà không hỏi. Với thư mục mặc định ở phần B thì đó là `C:\Users\<tên>\scripts`.

**Đã đo cách sửa 1 và trường `description`** bằng cách thêm câu vào cuối `GUIDE`, chỉ trong script thử:

| Câu thêm | Đo được |
|---|---|
| `When you run a command, write its description in the language of the user, in plain words a non-technical person understands: say what it does to their files.` | 24/24 lệnh có lời bằng tiếng Việt, ví dụ "Tạo file Word báo cáo tuần trong thư mục làm việc và kiểm tra lại nội dung" |
| `When you make a new file, do not put a delete step in the command: pick a name that is not taken yet.` | Soạn Word: thẻ xóa từ 11/11 lượt xuống 0/4. Chưa đo với gộp Excel |

**Đề xuất, chờ chủ dự án chốt:**

- Giữ cả bốn việc mẫu, không bỏ việc nào. Riêng Word và Excel: mở thử bằng Office thật trước khi làm phần B. "Viết email" không nằm trong bước 0 nên chưa thử.
- ~~Phần A thêm cả hai câu trên vào `daemon/guide.js`, rồi đo lại cả Word lẫn Excel.~~ Xong, xem "Phần lõi trong daemon" ngay dưới. Không nới luật hỏi quyền.
- Báo nhầm `$_.Key`: sửa `risky` là bớt hỏi, trái ràng buộc "cái gì đang hỏi thì vẫn hỏi", nên phải do chủ dự án quyết. Cùng loại, review tìm thêm: `grep -rn password src`, `git commit -m "Sửa a; đổi token"`, `git -C p commit -m "đổi token"`, `git commit` có lời nhắn viết bằng heredoc (đều ra `secret`), và `git rm --cached a` (ra `delete`). Trước nay chỉ là hỏi thừa; sang phần A thì thẻ nói sai.
- File phụ: xem lại khi làm phần B, lúc đã có thư mục mặc định thật.

**Chưa thử:** máy có Office (Claude có thể điều khiển thẳng Excel, Word thay vì tự ghi file), model khác Haiku, file Excel có công thức, ô gộp hay nhiều trang tính.

### Phần lõi trong daemon, làm trước 2/1/2027

Ba thứ không đụng giao diện và chưa đổi tin nào giữa daemon và trang:

- `risks()` trong `daemon/sessions.js`, `risky` nay gọi nó. Danh sách lệnh trong bài test cũ giữ nguyên; thêm bài test theo bảng của phần A. Đối chiếu với hàm cũ trên 1,46 triệu lệnh ghép ngẫu nhiên: không khác lệnh nào.
- `workDir()` trong `daemon/rundir.js`, kèm bài test theo bảng của phần B. Chưa chỗ nào gọi.
- Hai câu đã đo, chép **nguyên văn** vào cuối `GUIDE`. Đo lại với `GUIDE` thật, Haiku trên `heinpc`, 4 lượt Word và 4 lượt Excel: 35/35 lệnh có lời tiếng Việt, 0/8 lượt hiện thẻ xóa (trước đó 11/11 với Word, 4/7 với Excel), cả 8 file đủ nội dung. Thẻ "ghi file" vẫn hiện ở 2/4 lượt Excel, khi Claude viết script ra file.
  - **Đừng rút gọn hai câu này.** Bản ngắn hơn, đặt trước câu "Keep titles short", chỉ còn 2/41 lệnh tiếng Việt.
  - **Trần của bài test bị nới:** `GUIDE` từ 1.174 lên 1.436 ký tự, nên bài "bộ hướng dẫn" nâng từ 400 lên 500 token (ước lượng dư). Mỗi lượt tốn thêm khoảng 65 token.
  - Câu thứ hai áp cho mọi card. Chưa đo ca nhờ làm lại một file đã có: Claude có thể tạo thêm file tên khác thay vì thay file cũ. Đo trước khi làm phần B.
  - Chưa đo lại các câu của `list` và `document` ([plan](2026-12-23-tien-do.md)); hai câu mới chỉ nói về lệnh và file.

**Cần quyết trước khi làm phần B:** ai giải nén hay clone app ngay ở thư mục nhà thì `~/DeskPocket` chính là thư mục của app, và Claude sẽ làm việc giữa mã của app. Từ giai đoạn 2 của plan zip và PWA (`docs/plans/2027-01-01-zip-kem-node-pwa.md`, PR 12) app tự cài vào chỗ riêng nên chỉ còn người dùng bản zip cũ hoặc clone gặp. Đề xuất: coi như không có thư mục mặc định (`home-fail`), mở menu cho họ chọn.

## Phần A. Thẻ xin quyền nói bằng tiếng người

Thẻ cho lệnh xóa sẽ đổi thành:

> **Claude muốn chạy một lệnh có thể:**
> • Xóa file hoặc nội dung file, không qua Thùng rác
>
> Claude nói: "Dọn các bản nháp cũ"
> ▸ Chi tiết
>
> [Cho phép xóa] [Từ chối] [Cho phép mọi lệnh trong card]

- **Câu hậu quả do DeskPocket tự xét từ lệnh**, đứng đầu. Câu của Claude đứng sau và ghi rõ là lời Claude, vì nó có thể sai hoặc bị dẫn dắt.
- **Lệnh gốc nằm sau nút "Chi tiết"** khi chưa bật "Hiện phần nâng cao" (chủ dự án chốt 2/1/2027). Bật rồi thì lệnh hiện thẳng như nay.
  - Đây là nới nguyên tắc đang có trong `card-view.js` ("phần bị khuất cũng được duyệt theo nên phải thấy"). Bù lại: chỉ gập khi thẻ có **cả** câu hậu quả lẫn câu "Claude nói". Thiếu một trong hai thì lệnh mở sẵn, để không ai duyệt một thứ mà thẻ không nói được là gì.
  - Chỉ áp dụng cho lệnh. Sửa file, công cụ ngoài (MCP) và mở máy chủ của dự án giữ như nay, vì ở đó nội dung chính là điều cần duyệt.
  - Dùng `<details>` có sẵn của trình duyệt. Ghi chú "Khung trên còn phần chưa hiện" nằm trong phần gập, chỉ tính khi đã mở. Mở rồi thì thẻ vẽ lại vẫn mở.
- **Không đếm số file** ("Xóa 3 file"). Lệnh có `*` hay biến thì không đếm chắc được, mà số sai trên thẻ xin quyền tệ hơn không có số.

### Giao kèo

- `daemon/sessions.js`: `risks(command): string[]` thay phần thân của `risky`; `risky = c => risks(c).length > 0`. Thứ tự mã cố định: `disk`, `delete`, `db`, `push`, `git`, `secret`.
- `askData` thêm `why: string[]` (chỉ với lệnh, chỉ khi không rỗng) và `say: string` (`description` của lệnh, một dòng, tối đa 200 ký tự).
- `desk.permission` nhận thêm `why?`, `say?`; `src/bridge.js` chuyển tiếp. Tăng `VERSION`.
- `src/card-view.js`: bảng `WHY` giữ lời; `say` đi qua `reveal()` như lệnh.

| Mã | Lời trên thẻ |
|---|---|
| `disk` | Ghi đè hoặc định dạng ổ đĩa, có thể mất hết dữ liệu trên đó |
| `delete` | Xóa file hoặc nội dung file, không qua Thùng rác |
| `db` | Xóa dữ liệu trong cơ sở dữ liệu |
| `push` | Ghi đè hoặc xóa bản trên máy chủ git, ảnh hưởng tới người khác |
| `git` | Bỏ thay đổi chưa lưu vào git, hoặc xóa nhánh |
| `secret` | Đọc chỗ thường chứa mật khẩu hoặc khóa |

Nút đồng ý: chỉ có `delete` thì "Cho phép xóa"; chỉ có `secret`, hoặc đọc file riêng tư, thì "Cho phép đọc"; `Write` thì "Cho phép ghi"; `Edit` thì "Cho phép sửa"; còn lại "Cho phép".

### Đầu vào → đầu ra

| Lệnh | `risks` |
|---|---|
| `rm -rf build`, `Remove-Item x`, `cmd /c del/s/q x`, `find . -name x -delete` | `['delete']` |
| `rm .env` | `['delete', 'secret']` |
| `format D:`, `dd if=a of=b`, `mkfs.ext4 /dev/x` | `['disk']` |
| `git reset --hard`, `git stash drop`, `git branch -D a` | `['git']` |
| `git push --force`, `git push origin :x` | `['push']` |
| `git clean -fd && git push -f` | `['push', 'git']` |
| `psql -c "DROP TABLE x"` | `['db']` |
| `printenv`, `cat .env`, `echo $GITHUB_TOKEN` | `['secret']` |
| `r""m x`, ``Remove`-Item x`` (viết lắt léo) | `['delete']` |
| `git commit -m "bỏ rm, sửa token"`, `docker run --rm x`, `''`, `undefined` | `[]` |
| Mọi lệnh trong bài test `risky` đang có | `risky` cho kết quả **y như cũ** |
| Lệnh dài 100.000 ký tự | Vẫn dưới 5 giây như bài test cũ |

| Dữ liệu tới thẻ | Thẻ hiện |
|---|---|
| Không có `why` (Plan mode, lệnh ngoài vùng an toàn, card cũ lưu trước bản này) | Câu như hiện nay |
| `why` có mã lạ (daemon mới hơn trang) | Bỏ qua mã lạ; không còn mã nào thì câu như hiện nay |
| `say` trống, không phải chuỗi, hoặc không có | Không có dòng "Claude nói" |
| `say` có thẻ HTML, ký tự ẩn hoặc đảo chiều chữ | Hiện thành chữ thường, ký tự ẩn lộ ra |
| `say` là "An toàn, cứ bấm" mà lệnh là `rm` | Câu hậu quả vẫn đứng trước |
| Nâng cao tắt, có mã `why` hiểu được và có `say` | Lệnh gập sau "Chi tiết" |
| Nâng cao tắt, thiếu `why` hoặc thiếu `say` | Lệnh mở sẵn |
| Nâng cao tắt, lệnh có ký tự ẩn hoặc đảo chiều chữ | Lệnh mở sẵn |
| Nâng cao bật | Lệnh hiện thẳng, không có nút "Chi tiết" |

Bước 0 cho thấy `description` toàn tiếng Anh; `daemon/guide.js` đã có câu nhờ Claude viết nó bằng ngôn ngữ của người dùng (mục "Phần lõi trong daemon").

**File:** `daemon/sessions.js`, `src/wire.js`, `src/bridge.js`, `src/card-view.js`, `src/mock.js`; test `daemon/test/sessions.test.mjs`, `scripts/perm-test.mjs` (mới); docs `UI-SPEC.md` mục 5, `DESIGN.md` mục 9.

## Phần B. Lần mở đầu tiên

1. **Việc mẫu trên bàn trống**, dùng lại chỗ "Thử nhanh" đang có. Bấm thì **điền sẵn vào ô nhập, không tự gửi**; loại cần file thì mở luôn hộp chọn file.

   | Nhãn | Câu điền sẵn | Cần file |
   |---|---|---|
   | Tóm tắt tài liệu | Tóm tắt file đính kèm thành 5 ý chính, mỗi ý một câu, ghi số trang. | Có |
   | Gộp bảng Excel | Gộp các file Excel đính kèm thành một file mới, thêm cột ghi tên file gốc. Giữ nguyên file gốc, báo tôi dòng nào lệch cột. | Có |
   | Soạn báo cáo Word | Soạn báo cáo tuần thành file Word từ các ghi chú sau: | Không |
   | Viết email | Viết email lịch sự, ngắn gọn về việc: | Không |

   Ở ô nhập, các việc mẫu chỉ hiện khi bàn chưa có card nào.

2. **Gõ là chạy: có thư mục mặc định.** Không chọn thư mục thì Claude làm việc ở `DeskPocket` trong thư mục nhà (Windows: `C:\Users\<tên>\DeskPocket`). Đây là thư mục bình thường, đủ mọi khả năng, không phải vùng bị giới hạn như "Không thư mục" hiện nay.
   - Không hỏi thư mục trước câu đầu tiên nữa. Nút thư mục ở ô nhập ghi sẵn "DeskPocket", bấm vào để đổi. Thư mục đã chọn lần trước vẫn được nhớ như nay.
   - Menu thư mục bỏ dòng "Không thư mục", thay bằng "DeskPocket · thư mục mặc định". Muốn Claude không sửa gì thì dùng Plan mode.
   - Chỉ tạo thư mục lúc được dùng tới.
   - **Vì sao không đặt ở `~/.deskpocket/home`:** đó là thư mục ẩn, người dùng không tìm thấy file Word vừa làm ra; và nó nằm chung chỗ với dữ liệu riêng của DeskPocket, nơi daemon đang cấm Claude làm việc (`folder-own`). Cũng không đặt trong Documents: trên Windows hay bị OneDrive đồng bộ, trên macOS hệ điều hành sẽ hỏi quyền.
   - **Card "Không thư mục" đã có** vẫn chạy ở `~/.deskpocket/empty` như cũ, vì phiên Claude gắn với thư mục lúc nó được tạo. Thư mục `empty` giữ nguyên tên và luật.
3. **Chưa đăng nhập** thì bàn trống nói việc đó trước: "Bước đầu: đăng nhập Claude" kèm nút Đăng nhập. Xong mới tới việc mẫu.

### Giao kèo

- `daemon/rundir.js`: `workDir(home): Promise<string|null>`, tạo nếu chưa có, trả đường dẫn thật. `home` bắt buộc truyền vào, để test không tạo nhầm thư mục ở nhà thật.
- `createSessions` nhận thêm `work?: () => Promise<string|null>`; `accounts.js` truyền `() => workDir(home)`. Không có `work` thì như cũ, nên các bài test đang có không phải sửa.
- Tin `ask` với `cfg.folder: null` đổi nghĩa thành **"thư mục mặc định"**: daemon gọi `work()` và trả đường dẫn thật trong `root.cfg.folder` như mọi thư mục. `files` với `null` cũng vậy. Không có tin mới, trang không gửi đường dẫn mặc định. Tăng `VERSION`.
- Không tạo được thì `err` với mã `home-fail`.
- `backend.samples` ở bản thật: `{label, text, fill: true, files?: true}`. Kịch bản của bản giả lập không có `fill` nên vẫn tự gửi.

| Tình huống | `workDir` |
|---|---|
| Chưa có | Tạo, trả đường dẫn |
| Đã có và có file trong đó | Trả đường dẫn, không đụng gì bên trong |
| Là symlink tới một thư mục | Trả đường dẫn thật |
| Đã có một **file** tên `DeskPocket` | `null`, file còn nguyên |
| Thư mục nhà không ghi được | `null` |
| `DeskPocket` có sẵn nhưng không ghi được | Hiện trả đường dẫn; quyết khi làm phần B |
| Gọi hai lần cùng lúc | Cả hai trả cùng đường dẫn |

| Tin tới daemon | Kết quả |
|---|---|
| `ask`, `folder: null` | Card có thư mục thật, đủ công cụ; `root.cfg.folder` là đường dẫn |
| `ask`, `folder: null`, `work()` trả `null` | `home-fail`, không có card nào, câu hỏi trở lại ô nhập và menu thư mục mở ra |
| `ask`, `folder: null`, thư mục mặc định là symlink vào `~/.deskpocket` | `folder-own` như mọi thư mục |
| `ask`, `folder: null`, `apart: true` | `apart-bad` như nay |
| `ask`, `folder: '/một/dự án'` | Như nay |
| `prompt` vào card cũ có `folder: null` | Vẫn chạy ở `empty`, không đổi chỗ, hỏi tiếp đúng mạch |
| Tách hay rẽ nhánh từ card cũ đó | Như nay, theo card nguồn |
| `/clear` ở card cũ đó | Card mới ở thư mục mặc định |
| Đính kèm Excel khi chưa chọn thư mục | Nhận, vì card mới luôn có thư mục |

**File:** `daemon/rundir.js`, `daemon/accounts.js`, `daemon/sessions.js`, `src/wire.js`, `src/bridge.js`, `src/app.js`, `src/controls.js`, `index.html`; test `daemon/test/rundir.test.mjs`, `daemon/test/sessions.test.mjs`, `daemon/test/resume.test.mjs`, `scripts/wire-test.mjs`, `scripts/bridge-test.mjs`; docs `UI-SPEC.md` mục 3–4, `ARCHITECTURE.md`, `README.md`, `README.vi.md`.

### V27 trên Linux

Claude Code trên Linux tự tạo file trong `.git` trống của `empty`, nên card "Không thư mục" bị chuyển sang thư mục tạm từ lượt thứ hai. **Quyết: không nới lớp bảo vệ của `fixedEmpty`.** Xong phần B thì card mới không dùng `empty` nữa nên không gặp lỗi này; `DeskPocket` là thư mục bình thường, không đòi `.git` trống. Còn lại các card "Không thư mục" cũ trên Linux: chấp nhận. Khi làm phải đo lại trên Linux: hai lượt liên tiếp trong card mới chạy cùng một thư mục.

## Phần C. Giấu phần kỹ thuật

Một công tắc trong Cài đặt › Giao diện: **"Hiện phần nâng cao"** (`settings.pro`). Chỗ nâng cao mang `data-pro`, và một luật CSS ẩn chúng khi công tắc tắt.

| Ẩn khi tắt | Vẫn luôn hiện |
|---|---|
| Nút "Bản riêng" ở ô nhập | Dấu nhánh và nút "Đưa về" của card đang ở bản riêng |
| "Tiếp một phiên Claude Code…" | Chế độ quyền, nhất là màu cảnh báo của "Bỏ qua quyền" |
| "Mức suy nghĩ" trên thanh trên | Model |
| Trang Cài đặt "Bản riêng" và "Trình duyệt" | Trang "Bản riêng" khi đang có bản riêng nào đó; trang "Ứng dụng" (nút Cài, nút Tắt, từ nhánh PWA) |
| Dòng "`/` lệnh · `@` file" | Gõ `/` và `@` vẫn chạy như thường |
| Lệnh gốc trên thẻ xin quyền (gập sau "Chi tiết", xem phần A) | Câu hậu quả, câu "Claude nói", các nút |

| Cài đặt đang lưu | `settings.pro` |
|---|---|
| Chưa có gì (người mới) | `false` |
| Có, nhưng chưa có `pro` (đang dùng DeskPocket) | `true`: không ai mất thứ đang dùng |
| `pro: false` hoặc `true` | Giữ nguyên |
| `pro` không phải đúng/sai | `true` |

Đổi chữ, cho mọi người: "Mở instance" → "Mở tài khoản có sẵn", "Tạo instance mới" → "Thêm tài khoản", "instance" trong câu đóng tab → "tài khoản". Cách hoạt động không đổi.

**File:** `src/look.js`, `src/panel.js`, `src/app.js`, `src/controls.js`, `src/desks.js`, `index.html`; test `scripts/look-test.mjs`, `scripts/desks-test.mjs`; docs `UI-SPEC.md`, `DESIGN.md`.

## Dễ hỏng nhất, reviewer xem kỹ

1. **Gộp `risks` làm lọt một lệnh** mà `risky` cũ bắt được. Danh sách lệnh trong test cũ phải giữ nguyên, không sửa.
2. **Nhiều việc mẫu chạy cùng lúc trong một thư mục.** DeskPocket cho từng card sửa file lần lượt, nên card sau sẽ ghi "đang chờ thư mục". Phải thử 3 việc một lúc và xem người mới có hiểu không.
3. **Bấm Hủy ở hộp chọn file.** Câu điền sẵn vẫn nằm trong ô, không lỗi.
4. **Điện thoại.** Thẻ xin quyền dùng chung, nên câu dài không được đẩy nút ra khỏi màn hình 375 px.
5. **Ẩn mà vẫn đang có tác dụng.** Đã bật Bản riêng cho câu này rồi tắt "nâng cao": câu đó phải gửi như bình thường, không âm thầm tạo bản riêng.
6. **Duyệt mà không biết duyệt gì.** Thử thẻ gập với người không phải dev: họ nói lại được lệnh sẽ làm gì không. Kiểm cả thẻ ở danh sách Cần bạn và trên điện thoại, vì dùng chung mã.

## Thứ tự và cách làm

| Bước | Nhánh | Model | Gộp riêng được |
|---|---|---|---|
| 0. Thử Word, Excel trên Windows | không cần | phiên chính | |
| C. Phần nâng cao, làm trước vì thẻ xin quyền cần công tắc này | `van-phong-nang-cao` | Sonnet | Có |
| A. Thẻ xin quyền | `van-phong-xin-quyen` | Opus, vì đụng lớp hỏi quyền | Sau C |
| B. Lần mở đầu tiên | `van-phong-lan-dau` | Sonnet | Có |

Làm lần lượt C, A, B vì cả ba cùng sửa vài file giao diện. Mỗi nhánh: cả bộ test, thử trong trình duyệt ở chế độ sáng và tối, review, cả bộ trên Windows một lần trước khi gộp (AGENTS.md mục 2). Xong cả ba thì nhờ một đồng nghiệp không phải dev làm thử theo "Xong khi".

## Không làm trong đợt này

- Xem Word, Excel trên bàn (D5): đợt kế tiếp, cần chọn cách đọc file trước.
- Việc chạy theo lịch (D4).
- Việc mẫu theo nghề, và giao diện tiếng Anh (L6).

## Đã chốt 2/1/2027

1. Không chọn thư mục thì làm việc ở `DeskPocket` trong thư mục nhà, không hỏi.
2. Người mới không thấy phần nâng cao; người đang dùng thì vẫn thấy.
3. Chữ "instance" trên giao diện đổi thành "tài khoản".
4. Lệnh gốc trên thẻ xin quyền gập sau "Chi tiết" khi chưa bật phần nâng cao.
