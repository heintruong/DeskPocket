# DeskPocket: đặc tả giao diện

Tài liệu này mô tả **giao diện làm được gì** và **ranh giới giữa giao diện và phần điều khiển** (backend). Đây chưa phải PRD. Các câu hỏi về business logic nằm ở mục 7, là đầu vào cho PRD sau này.

App dùng `src/bridge.js`: nối daemon local, chạy Claude thật. Mở với `?mock` thì backend là `src/mock.js`, mọi dữ liệu và kịch bản trong đó là giả. Cả hai tuân theo mục 5 và 6.

---

## 1. Khái niệm

| Khái niệm | Là gì |
|---|---|
| **Bàn (desk)** | Canvas vô hạn nền lưới, kéo nền để di chuyển, Ctrl/⌘ + cuộn để zoom (35–160%) |
| **Card** | Đơn vị làm việc trên bàn. Mỗi card có một **loại** và một **trạng thái** |
| **Đường nối** | Nối card cha (cạnh phải) với card con (cạnh trái); chỉ đi ngang và dọc, bo góc ở chỗ rẽ. Card con bị kéo sang trái (hoặc sát mép phải) card cha thì đường đi ra bên phải card cha, vòng qua phía trên card con (con nằm dưới) hoặc phía dưới (con nằm trên), rồi vào card con từ bên trái |
| **Nhánh** | Một card cùng toàn bộ con cháu của nó |
| **Nhân vật** | Bé pixel ngồi trên mép card, cho biết việc đang diễn ra. Xem [CHARACTERS.md](CHARACTERS.md) |

## 2. Loại card

Mọi card có các trường chung do giao diện quản lý: `id`, `type`, `parent`, `status`, `locked`, `fresh` (vừa xong mà bạn chưa xem; xem dải "Việc của bạn" ở mục 4), `charSlot` (ô nhân vật 0–3), `events` (các prompt người dùng đã gõ và các quyết định đã chọn), `logs` (các dòng log), `cfg` (model, chế độ, effort; xem mục 4), `artifacts` (sản phẩm agent làm ra, xem bên dưới).

**Sản phẩm** (`artifacts [{id, kind, title, path, versions:[{content, at}]}]`): thứ agent làm ra (tài liệu, kế hoạch, trang HTML), gắn vào card đã làm ra nó qua `desk.attach` (mục 5). Gắn lại cùng `id` là thêm **phiên bản**, không thay bản cũ. Card hiện mỗi sản phẩm thành một chip (icon theo loại, tiêu đề, `vN` khi có nhiều bản). Kế hoạch trong `desk.approve` tự thành sản phẩm `id:'plan'`. Loại có trình xem: `md` (markdown) và `html` (chạy trong `src/frame.html`, một `iframe` sandbox chỉ `allow-scripts`, khác origin với app, CSP chặn mọi kết nối mạng; màu của trang là của trang, không theo theme). Sản phẩm là file trong repo hay chỉ nằm trên bàn là câu hỏi mở (mục 7): `path` chỉ để hiển thị.

Card Claude làm việc (`root`, `reply`, `task`, `report`) còn có các **vùng trên card** do backend bật qua `desk`: vùng quyết định, các bước chạy, bước tiếp theo, todo, lỗi (mục 3, luật 10).

| Loại | Dùng cho | Dữ liệu riêng (backend cung cấp) | Người dùng làm được |
|---|---|---|---|
| `root` | Câu hỏi gốc người dùng gõ ở ô soạn | `text`, `meta` (dòng tóm tắt, ví dụ "đã trả lời"); kịch bản devlog: `count` (số task), `revisions [{n, text, added}]` | Gõ prompt (mở nhánh mới; devlog: sửa câu hỏi), mở rộng, đóng |
| `reply` | Câu trả lời của Claude cho một lượt | `title`, `summary` (2–3 dòng), `body` (markdown, hiện ở card mở rộng), `todos` | Gõ prompt (nở `reply` mới nối sau), mở rộng, đóng |
| `task` | Một việc cần làm (ví dụ ticket từ devlog) | `title`, `summary`; tùy chọn `ref`, `assignee {name, color}` (`color` là tên token màu, ví dụ `'peri'`; giá trị khác thì chấm không màu), `file` (thiếu thì không hiện) | Gõ prompt, mở rộng, đóng |
| `doc` | Một sản phẩm (hoặc danh sách thay đổi của một `report`) được **ghim ra bàn**. Do giao diện tạo (nút Ghim ra bàn), không phải backend; là card con của card nguồn | `src` (id card nguồn), `art` (id sản phẩm). Luôn hiện bản mới nhất: `md` thu nhỏ cuộn được, `html` là ảnh thu nhỏ không nhận chuột; có bản mới thì nháy viền. Không có trạng thái, không vào dải "Việc của bạn" | Mở rộng (mở thẳng trình xem), đóng (bỏ ghim) |
| `report` | Kết quả Claude làm ra (file đã sửa), luôn là card con riêng | `title`, `summary`, `add`, `del`, `files` (tổng, hiện trên card), `changes [{path, status, from?, lines?, add?, del?}]` (từng file: `status` là `modified`│`added`│`deleted`│`renamed`; `from` là đường dẫn cũ khi đổi tên; `lines [{k:'+'│'-'│' ', t}]` là diff của file, có thể bỏ trống; `add`/`del` mặc định đếm từ `lines`), `revisions [{n, text, add, del}]` | Gõ prompt (sửa thêm), bấm bước tiếp theo Claude đề xuất, mở rộng, đóng. **Không** có nút Commit/PR/Deploy cố định |
| `note` | Ghi chú tay, không gọi Claude | `text` | Gõ chữ trực tiếp, đóng |

### Trạng thái

Danh sách trạng thái là **chung cho cả app** và chỉ khai báo ở `src/life.js`. Đó là nguồn sự thật duy nhất: nhãn, màu, chữ khi bận, đường nối sáng. Bảng dưới là các trạng thái hiện có:

| `status` | Ý nghĩa | Hiển thị |
|---|---|---|
| `todo` | Chưa làm | Dải màu `--peach`; ô gõ prompt mở |
| `working` | Claude đang làm | Dải `--peri`, chấm sáng chạy trên đường nối vào card; ô gõ thay bằng "Claude đang làm…"; phong cách có sẵn thêm viền sáng nhịp thở |
| `wait` | Đang chờ người dùng (vùng quyết định đang mở) | Dải `--butter`, đường nối sáng; ô gõ thay bằng "Đang chờ bạn…" và nút Dừng |
| `done` | Xong | Dải `--mint`; ô gõ mở lại |
| `error` | Lỗi | Dải `--rose`; hiện `error` (chuỗi) và nút **Thử lại**; ô gõ vẫn mở |

Khi `working`/`wait`, ô gõ được thay bằng chữ bận (`busy` của card nếu có, không thì chữ của trạng thái) và nút **Dừng**.

**Thêm trạng thái:** một dòng `defineState(...)` trong `src/life.js`, chọn token màu có sẵn (hoặc thêm token theo [THEMES.md](THEMES.md) mục 2), và tùy chọn khai báo chuyển động trong `states` của phong cách. Không sửa `app.js` hay CSS. Chi tiết: [THEMES.md](THEMES.md) mục 4.



`locked` (chỉ đọc) là cờ riêng, xếp chồng lên trạng thái: dải màu xám, không có ô gõ và nút đóng, và các nút hành động bị vô hiệu.

## 3. Luật hoạt động

1. **Nối:** card con xuất hiện bên phải card cha, cách 110px. Các con cùng cha xếp dọc, cách nhau 76px để nhân vật ngồi trên card dưới không đè lên card trên. Nhánh nào cao lên thì các nhánh anh em bên dưới tự dịch xuống.
2. **Chỉ đọc:** khi người dùng gõ prompt vào một card, **card cha của nó** chuyển sang chỉ đọc, vì công việc đã tiếp tục ở card sau. Card `root` không bao giờ bị khóa.
3. **Mở khóa:** đóng hết card con của một card đang chỉ đọc thì card đó mở lại, gõ tiếp và đóng được.
4. **Đóng:** đóng một card là đóng **cả nhánh** của nó. Đóng card đang có vùng quyết định (hoặc nhánh chứa nó) được tính là **hủy**: xin quyền trả `false`, câu hỏi lựa chọn trả `null`, kế hoạch trả `{ok:false}`.
   Về logic, cả nhánh rời bàn **ngay** (`desk.alive` trả `false`). Về hình ảnh, nhánh biến mất **như dây cháy**: card bị đóng chạy `disappear`, một tia lửa chạy dọc từng đường nối tới card con, chạm tới đâu card đó biến mất tới đó; các nhánh anh em cháy song song. Mỗi đoạn dây khoảng 350ms, nhánh sâu thì nhanh hơn để cả nhánh xong trong khoảng 2,5 giây. Giảm chuyển động: không có tia lửa. Xem [THEMES.md](THEMES.md) mục 4 (`fuse`).
   Khi **người dùng** bấm ✕, card không đóng ngay mà phải qua bước xác nhận:
   - Nhân vật của card hiện lên (kể cả khi card chưa có nhân vật) ở tư thế `panic` và hỏi "Hủy thật hả?!". Một ô nhỏ hiện nút **Thôi** và **Giữ để xóa**, kèm số card nối sau sẽ bị hủy theo.
   - **Giữ** nút (chuột, chạm, hoặc giữ `Space`/`Enter`) trong 0,9 giây. Trong lúc giữ: thanh nút đầy dần, card "gồng" theo phong cách hiệu ứng đang chọn (pixel: nứt và rung; lò xo: co và lắc; mờ dịu: mờ và xám dần), có tiếng `crack` ở mỗi 1/4.
   - **Buông sớm** thì card hồi lại và nhân vật nói "phù… suýt nữa". Giữ đủ thì card chạy hiệu ứng biến mất của cùng phong cách. Vòng đời đầy đủ: [THEMES.md → mục 4](THEMES.md).
   - **Thôi**, `Esc`, hoặc bấm ra ngoài: hủy thao tác, nhân vật trở về như cũ.
   - Backend đóng card bằng `desk.close` thì **không** qua bước xác nhận.
   - Card `doc` (sản phẩm đã ghim) đóng **ngay**, không hỏi: nó không chạy gì, và sản phẩm vẫn còn trên card nguồn để ghim lại. Mỗi sản phẩm ghim tối đa một lần; bấm Ghim lần nữa thì trượt tới card đã ghim. Đóng nhánh nguồn thì card ghim cháy theo như mọi card con.
5. **Gõ vào card trước:** khi card con chưa bị gõ vào, người dùng vẫn gõ được vào card cha. Backend quyết định nên tạo nhánh mới hay cập nhật card con. Daemon luôn mở **nhánh mới**: Claude nhớ tới hết card đó và không biết gì của nhánh kia, kể cả nhánh đã đóng. Câu hỏi bị dừng hoặc lỗi trước khi Claude trả lời chữ nào hay gọi công cụ nào thì được kèm làm **bối cảnh** cho câu mới: Claude biết người dùng đã nói câu đó, nhưng coi việc trong câu là đã hủy và không tự làm, trừ khi câu mới yêu cầu (ví dụ "làm tiếp đi"); đã trả lời dở thì Claude nhớ phần đó ([ARCHITECTURE.md](ARCHITECTURE.md) mục 5, luật chọn session). Gõ vào **card gốc** thì mở **nhánh mới** (một `reply` mới dưới card gốc). Với daemon ở lát 1, nếu câu gốc đã được trả lời thì nhánh này là session mới, Claude **không nhớ** câu gốc. Kịch bản devlog của mock giữ cách sửa câu hỏi ở luật 7.
6. **Nhân vật:** card lưu **số ô** (`charSlot`), không lưu nhân vật. Card `root` dùng ô 1 (nhân vật của tài khoản). Con trực tiếp của `root` lần lượt dùng ô 2, 3, 4 rồi quay vòng. Card sâu hơn dùng ô của card cha. Đổi bộ nhân vật thì mọi card đổi theo ngay.
7. **Bản sửa:** sửa một báo cáo là **thêm** một `revision`, không thay nội dung cũ.
   **Sửa câu hỏi gốc** cũng vậy: câu hỏi đầu tiên luôn giữ nguyên trên card, mỗi lần gõ vào card gốc thêm một `revision`. Task tìm thêm được **nối vào cuối danh sách** con của card gốc; task đã từng tìm ra thì không tạo lại; card đang làm dở không bị đụng tới. Card gốc vẫn không bao giờ bị khóa. Card gốc hiện lời sửa mới nhất và số task, kèm `+N` của lần sửa gần nhất.
8. **Camera:** card mới nằm ngoài màn hình thì camera tự trượt tới, và thu nhỏ nếu cần để thấy cả nhóm.
9. **Kéo:** kéo được card từ bất kỳ đâu trên card, trừ ô nhập, nút bấm và vùng sửa chữ. Kéo một card **đang được chọn** thì cả nhóm chọn đi theo (mục 4, "Chọn nhiều card").
10. **Vùng trên card:** mọi thứ cần người dùng bấm nằm **ngay trên card nơi nó có tác dụng**, không tách thành node riêng. Cây chỉ dài ra khi có mạch làm việc mới hoặc kết quả (`report`).
    - **Vùng quyết định** (một vùng mở một lúc; card ở `wait`): xin quyền (Cho phép / Từ chối; hiện **đúng việc sắp xảy ra**: động từ hợp với tool, lệnh giữ nguyên xuống dòng, sửa file thì có đường dẫn và nội dung cũ → mới; dài thì cuộn trong khung, và khi khung còn phần chưa hiện thì ngay trên hai nút có dòng nhắc cuộn (đo thật, theo cả đổi cỡ cửa sổ, phông, zoom trình duyệt); bị cắt thì nói còn bao nhiêu dòng; ký tự ẩn hoặc đảo chiều chữ hiện thành mã `U+202E`, chữ viết từ phải sang trái hiện đúng thứ tự trong lệnh; giống nhau ở card, dải và khung chi tiết), câu hỏi lựa chọn (2–4 lựa chọn, có thể chọn nhiều, ô "Khác…"), duyệt kế hoạch (markdown; **Duyệt · tự nhận sửa file**, **Duyệt · hỏi từng lần**, **Sửa** để góp ý). Như Claude Code, duyệt kế hoạch là rời Plan mode: giao diện đặt chế độ của card theo nút đã bấm. Mỗi quyết định được ghi vào `events` để card mở rộng hiện lại.
    - **Các bước chạy:** danh sách bước, thanh tiến độ, kết quả (commit, PR, deploy…).
    - **Bước tiếp theo:** khi một lượt xong, Claude có thể để lại một câu hỏi kèm 1–3 nút (nút đầu là đề xuất). Bấm nút = gửi prompt của nút như gõ tay. Gõ prompt khác thì bước tiếp theo biến mất.
    - **Todo:** danh sách việc Claude đang làm; xong hết thì gọn thành "✓ k/k việc".
    - **Lỗi:** trạng thái `error`, thông báo và nút Thử lại (chạy lại tại chỗ, không nở card mới). Card **đã có card con** (không tính card `doc`) thì không có Thử lại, vì chạy lại sẽ đổi session dưới chân card con; daemon cũng từ chối. Ngoại lệ: lỗi do **prompt chưa gửi được** thì Thử lại gửi lại đúng prompt đó, xong thì card về trạng thái trước (lượt từng lỗi thật vẫn là lỗi). Card đã mất phiên (mất kết nối) thì báo hãy hỏi câu mới, không có Thử lại.
    - **Chống bấm nhầm:** bấm đúp chỉ tính một lần, và một quyết định vừa hiện chưa nhận câu trả lời trong 0,5 giây đầu, để lần bấm thứ hai không duyệt luôn lệnh kế tiếp chưa kịp đọc. **Từ chối**, **Dừng**, ✕ không phải chờ 0,5 giây đó.

**Thư mục:** mỗi card gốc làm trong **đúng một thư mục** (hoặc không thư mục), chọn lúc gửi câu hỏi và **không đổi được** sau đó. Card gốc hiện chip 📁 tên thư mục; mọi card con dùng chung thư mục đó (`cfg.folder` được kế thừa như model), khung chi tiết của mọi card cũng ghi thư mục.


## 4. Thao tác chung

| Thao tác | Cách làm |
|---|---|
| Mở app | Màn hình tải: card trong logo trồi lên khỏi túi, nhún nhẹ, rồi chìm lại và mờ dần ra bàn làm việc. Hiện tối thiểu ~1,1 giây; giảm chuyển động thì logo đứng yên. Logo lấy từ `assets/icon.svg` (các lớp `card`, `pocket` là phần được chuyển động). Màn hình này cũng chờ `backend.ready` (đã nối xong, hoặc biết là chưa nối được) |
| Chỉ báo kết nối (thanh trên cùng, trước vòng ngữ cảnh) | Chấm nhỏ, chỉ hiện khi backend có `onStatus` (mock không có): `butter` đang nối, `mint` đã nối, `rose` mất kết nối hoặc chưa đăng nhập Claude Code. Rê chuột để đọc trạng thái (`note`). **Chưa đăng nhập:** viên thuốc dưới dải nói cách đăng nhập, tự mất khi Claude trả lời được hoặc khi nối lại mà đã đăng nhập; vẫn gửi được. **Mất kết nối:** một viên thuốc dưới dải "Việc của bạn" nói lý do, kèm nút nếu có việc làm được (**Tải lại trang** khi DeskPocket vừa khởi động lại, **Dùng ở tab này** khi tab khác đang dùng); nút gửi ở ô soạn, card và khung chi tiết bị khóa, `Enter` không gửi và giữ nguyên chữ đang gõ; card đang chạy hoặc đang chờ chuyển sang lỗi. Chữ đang gõ, vùng chọn và focus ở mọi ô giữ nguyên khi mất và khi nối lại |
| Vòng ngữ cảnh (thanh trên cùng) | Phần trăm ngữ cảnh của **card được cập nhật gần nhất** (`desk.update(card, {context})`). Mock không gửi `context` nên giữ số mẫu |
| Hỏi Claude | Nút `+` giữa màn hình, nút "Hỏi Claude", hoặc phím `N` → ô soạn → `Enter`. **Thư mục làm việc:** chip 📁 đầu tiên của ô soạn chọn thư mục cho câu hỏi: một thư mục gần đây (`backend.folders`), **Không thư mục** (Claude chỉ trò chuyện), hoặc "Chọn thư mục khác…" (gõ đường dẫn; ở `?mock` chỉ báo "có ở bản thật"). Backend từ chối câu hỏi (ví dụ thư mục không có thật) thì hiện thông báo nhanh và mở lại ô soạn với câu vừa gõ. Lần đầu chưa chọn thì bấm gửi sẽ mở menu này trước, giống Claude Code. Lựa chọn được nhớ cho lần sau. **Thử nhanh:** nếu backend có `samples`, một hàng chip câu mẫu hiện dưới ô gõ (ẩn khi đã gõ chữ) và trên màn hình bàn trống; bấm một chip là gửi luôn câu đó. Ô soạn có chip model · chế độ (bấm để đổi mặc định) và nút 📎 đính kèm ảnh (ảnh hiện thành chip, gỡ được; **chưa gửi đi đâu**, card ghi log "Ảnh chưa được gửi ở bản này") |
| Model, chế độ, effort (thanh trên cùng) | 3 chip mặc định: model (Opus 5.5 · Sonnet 5.5 · Haiku 5.5), chế độ quyền (Hỏi từng lần · Tự nhận sửa file · Plan mode · Bỏ qua quyền), effort (Thấp · Vừa · Cao · Rất cao). Lưu cùng cài đặt người dùng (`settings.claude`); giá trị lưu cũ không còn trong danh sách thì về mặc định. "Tự nhận sửa file" cũng cho Claude xóa file trong thư mục mà không hỏi: menu và `title` của chip nói rõ. **Chỉ áp cho card tạo thủ công** (card gốc từ ô soạn) |
| Cấu hình riêng của card | Chip model ở hàng ô gõ của mỗi card; bấm để đổi model, chế độ, effort cho card đó. Card tạo từ một card trước đó **chép cấu hình của card cha lúc được tạo**; đổi thanh trên cùng không ảnh hưởng card đã có. Chip có màu accent khi model của card khác card cha |
| Lệnh `/` | Gõ `/` ở đầu ô gõ (ô soạn, card, card mở rộng): menu lệnh lọc theo chữ, ↑ ↓ Enter/Tab để chọn, `Esc` để đóng. `/model` mở bảng cấu hình, `/plan` bật Plan mode, `/compact` nén ngữ cảnh (vòng ngữ cảnh giảm; chỉ ở mock, với daemon thì báo "có ở bản sau"), `/clear` và `/rewind` **chỉ báo "chưa quyết"** (mục 7). Lệnh do backend cung cấp (`backend.commands`, ví dụ `/review`) được gửi như prompt |
| File `@` | Gõ `@`: danh sách file (`backend.files`) của thư mục mà card đó làm việc (ô soạn: thư mục đang chọn), lọc theo chữ. Danh sách về muộn thì menu tự hiện, không cần gõ lại; chọn thì chèn `@đường/dẫn`. Các `@…` trong prompt được gửi kèm trong `cfg.files` |
| Dừng | Nút **Dừng** trên card đang làm hoặc đang chờ: hủy vùng quyết định đang mở và gọi `backend.stop`. Card báo "✕ Đã dừng" ngay, chữ đã chạy được giữ lại và không có thêm chữ nào |
| Chọn nhiều card | **⌘/Ctrl + bấm** card để thêm/bỏ khỏi nhóm chọn; **Shift + kéo nền trống** để quét khung chọn (kéo nền thường vẫn là di chuyển bàn). Card được chọn có viền accent. Kéo một card đang chọn thì cả nhóm đi theo. `Esc` hoặc bấm nền trống: bỏ chọn. Hiện chỉ dùng để dời |
| Ghi chú | Nút "Ghi chú" |
| Thấy toàn bộ bàn | Nút "Vừa màn hình" |
| Mở rộng card | Nút ⤢ trên card `root` / `reply` / `task` / `report`. Khung một cột, thứ tự **kết quả → việc bạn làm được → card con → quá trình**: <br>• **Đầu khung:** đường dẫn cha (ví dụ "Câu hỏi gốc › DEV-142 ›") và tiêu đề, trạng thái, thư mục, model. <br>• **Kết quả:** `reply` là câu trả lời markdown đầy đủ và todo; `task` là mô tả, người giao, file, rồi kết quả của `report` con nếu đã có; `report` là `+add −del · N files`, tóm tắt, các bản sửa, và mục **Thay đổi · N file**: mỗi file một dòng (chữ trạng thái M/A/D/R, đường dẫn, `cũ → mới` khi đổi tên, `+a −d`), bấm để mở diff của file ngay bên dưới; từ 3 file trở xuống thì file có diff mở sẵn; nút **Xem toàn bộ** mở trình xem diff; `root` là câu hỏi và bản sửa mới nhất. <br>• **Việc bạn làm được:** vùng quyết định, các bước chạy và bước tiếp theo của card (trên `task`: cả của `report` con), **bấm được ngay trong khung**, đi qua cùng xử lý như trên card. Bấm bước tiếp theo hoặc Dừng thì khung đóng để thấy việc mới trên bàn. <br>• **Card con:** chip màu trạng thái. <br>• **Quá trình** (thu gọn): các lượt, tool, quyết định đã chọn, nhãn chỉ đọc; tự mở khi card đang chạy hoặc chờ, trừ khi bạn đã tự đóng hoặc mở. <br>Bấm đường dẫn hoặc chip card con thì khung chuyển sang card đó, không đóng. Card thay đổi khi khung đang mở thì khung tự vẽ lại (giữ chữ đang gõ). **Bôi đen chữ** trong phần kết quả thì hiện nút **Hỏi về đoạn này**: ô gõ được điền sẵn `> "đoạn đã chọn" · ` |
| Xem sản phẩm | Bấm chip sản phẩm trên card hoặc trong phần kết quả của khung mở rộng: khung chuyển sang **trình xem**. Đường dẫn thêm card nguồn, tiêu đề là tên sản phẩm. Thanh trên: ‹ về card, `path`, các phiên bản `v1 · v2 …` (bản mới nhất tự theo bản mới đến; chọn bản cũ thì đứng yên), **So với vN** (`md`: diff theo dòng giữa bản đang xem và bản trước), **Toàn màn hình** (`html`), **Ghim ra bàn** / **Tới bản ghim**. Bôi đen chữ trong `md` để hỏi như phần kết quả. **Trình xem diff** (từ **Xem toàn bộ** của một `report`): danh sách file bên trái, diff của file đang chọn bên phải, `↑ ↓` để chuyển file, Ghim ra bàn thành card `doc` liệt kê các file. Bôi đen dòng diff (trong khung hay trình xem) thì đoạn hỏi kèm tên file: `> đường/dẫn: "đoạn" · `. **Kế hoạch đang chờ duyệt:** dưới trình xem có hai nút Duyệt, ô gõ cuối khung thành ô góp ý (Enter = Sửa kế hoạch), nút nổi khi bôi đen đổi thành **Góp ý đoạn này**. `Esc` lần đầu về card, lần hai đóng khung |
| Việc của bạn (giữa phía trên bàn) | Viên thuốc đếm card theo **nhóm** của trạng thái (`group` trong `defineState`, [THEMES.md](THEMES.md) mục 4): **Cần bạn** (`wait`, `error`), **Đang chạy** (`working`), **Mới xong** (`done`, chỉ `reply` và `report` còn cờ `fresh`). Nhóm 0 card thì mờ; cả ba đều 0 thì gọn thành "Bàn yên tĩnh"; bàn trống thì ẩn. Bấm một nhóm: danh sách card (tiêu đề, chữ bận hoặc lỗi); bấm một dòng thì camera trượt tới card và card nháy viền. Card đang **xin quyền** (`desk.permission`) hiện luôn đủ nội dung xin quyền và hai nút **Cho phép** / **Từ chối** ngay trên dòng, trả lời được mà không cần tới card; câu hỏi lựa chọn và kế hoạch vẫn phải tới card. Cờ `fresh` bật khi card chuyển sang `done`, tắt khi bạn mở chi tiết, gõ vào card, hoặc tới card qua dải. Tiêu đề tab trình duyệt thành `(N) DeskPocket` khi có N card cần bạn |
| Tới việc cần bạn | Phím `G`: tới card "Cần bạn" kế tiếp, xoay vòng |
| Đóng ô soạn / card mở rộng | `Esc` (đang xem sản phẩm thì `Esc` đầu tiên về card) |
| Rê chuột lên card | Sáng nhánh của card (cha, ông… và con cháu), làm mờ phần còn lại |
| Cài đặt (⚙ trên thanh trên cùng) | Tab Giao diện: theme, sáng/tối, **Tự ghim** (mặc định tắt; bật thì mọi sản phẩm và danh sách thay đổi của `report` tự ghim ra bàn cạnh card nguồn, kể cả những thứ đã có trên bàn lúc bật; mỗi thứ chỉ tự ghim một lần, bỏ ghim thì không tự ra lại), hiệu ứng, âm thanh. Tab Nhân vật: bộ nhân vật, hiện/ẩn nhân vật trên card, sửa 4 ô. Tự đóng khi bấm ra ngoài, khi focus rời khỏi bảng, hoặc khi nhấn `Esc`. Xem [THEMES.md](THEMES.md), [CHARACTERS.md](CHARACTERS.md) |
| Tab tài khoản (thanh trên cùng) | **Mockup:** bấm một tab thì tab đó sáng lên, bàn làm việc không đổi. Nút `+` chỉ báo "có ở bản thật". Cách tab hoạt động thật nằm ở mục 7 |
| Sáng/tối (☾ ☀) | Đổi nhanh chế độ |
| Radio (góc phải dưới) | Dải gọn: đĩa nhạc (quay khi phát) + tên kênh (dài quá thì cắt bằng `…`, rê chuột để xem đủ) + kênh trước / phát–tạm dừng / kênh sau. **Chưa phát âm thanh thật**: danh sách kênh mới là giao diện, nguồn nhạc chưa chọn |

## 5. `desk` API: những gì backend được gọi

Backend **chỉ** thay đổi bàn làm việc qua object `desk` (định nghĩa trong `src/app.js`). Mọi hàm đều an toàn khi gọi trên card đã bị đóng: chúng không làm gì (`child` và `run` trả `null`, các hàm quyết định trả giá trị hủy).

| Hàm | Làm gì |
|---|---|
| `desk.root(data) → card` | Tạo card `root` ở chỗ trống: mép trái màn hình nếu bàn trống, không thì dưới những gì đang có |
| `desk.child(parent, data, opts?) → card` | Tạo card con (`data.type` bắt buộc); trả `null` nếu `parent` đã bị đóng. `opts.quiet`: không tự trượt camera, dùng khi tạo nhiều card rồi gọi `focus` một lần |
| `desk.update(card, patch)` | Gộp `patch` vào dữ liệu card rồi vẽ lại. Dùng để đổi `status` và dữ liệu riêng. `status` phải là trạng thái đã đăng ký trong `src/life.js`; trạng thái lạ hiển thị như `todo` kèm cảnh báo console. Trường chung đặt được: `busy` (chữ bận riêng của card, `null` để bỏ), `todos [{t, done}]`, `next {ask, actions:[{label, prompt?}]}` (bước tiếp theo; `prompt` mặc định bằng `label`; `null` để xóa), `error` (chuỗi, kèm `status:'error'`), `meta` (card gốc), `context` (phần trăm ngữ cảnh, hiện ở thanh trên cùng). `retry` (`true`/`false`: ép hiện hoặc ẩn Thử lại, bỏ trống thì theo luật 10). `status` khác `wait` thì vùng quyết định đang mở của card bị hủy (trả giá trị hủy) |
| `desk.stream(card, text)` | Nối chữ đang chạy ra vào `card.stream`. Card hiện chữ đang chạy, hoặc phần đã chạy được khi lượt bị dừng. `desk.update` với `body` thì xóa `stream`; Thử lại thì bỏ phần dở; gõ prompt mới thì phần dở thành `body` rồi `stream` bắt đầu lại từ rỗng |
| `desk.log(card, line)` | Thêm một dòng log; card hiện 6 dòng cuối. Dòng bắt đầu bằng `✓` hiện màu xanh, `✕` hiện màu đỏ |
| `desk.mood(card, state, bubble?)` | Đặt trạng thái nhân vật: `idle` · `think` · `type` · `wait` · `done`, kèm bong bóng chữ tùy chọn. `null` cất nhân vật đi. `idle` chỉ làm dịu nhân vật đang có, không tự thêm nhân vật mới |
| `desk.celebrate(card)` | Hiệu ứng ăn mừng của phong cách đang chọn (pháo giấy, vòng sáng hoặc pixel bắn lên) cộng âm thanh `done` |
| `desk.permission(card, {tool, command, change?}) → Promise<boolean>` | Hiện vùng xin quyền **trên chính `card`** (card chuyển `wait`); trả `true` khi Cho phép, `false` khi Từ chối, khi card bị đóng hoặc khi bấm Dừng. `command`: lệnh, đường dẫn hoặc địa chỉ. `change` (tool sửa file): `{old, new, over?, all?, mode?, cell?, outside?}`; `old` (null khi ghi cả file) và `new` là `{text, more}`, `more` = số dòng không hiện hết; `over` ghi đè file có sẵn; `all` thay mọi chỗ khớp; `mode` (`replace` · `insert` · `delete`), `cell` cho notebook; `outside` đường dẫn thật khi nằm ngoài thư mục làm việc |
| `desk.choose(card, {question, options:[{label, hint?}], multi?}) → Promise<string│string[]│null>` | Câu hỏi lựa chọn trên card. Trả nhãn đã chọn (mảng nếu `multi`), hoặc chữ người dùng gõ ở ô "Khác…"; `null` khi hủy |
| `desk.attach(card, {id?, kind, title, content, path?}) → id│null` | Gắn sản phẩm vào card (mục 2). `kind`: `'md'` hoặc `'html'`; loại khác bị bỏ qua kèm cảnh báo console một lần. Cùng `id` thì thêm phiên bản (nội dung y hệt bản cuối thì bỏ qua); bỏ `id` thì giao diện tự đặt. Trả `id`, hoặc `null` nếu card đã đóng hay loại lạ |
| `desk.approve(card, {plan}) → Promise<{ok, mode?, note?}>` | Kế hoạch (markdown) trên card, đồng thời là sản phẩm `id:'plan'` (mỗi lần gọi lại là một phiên bản). Duyệt: `{ok:true, mode:'edits'│'ask'}` (giao diện đã đặt `card.cfg.mode`). Sửa: `{ok:false, note}`. Hủy: `{ok:false}` |
| `desk.run(card, {label, steps}) → {step(i), done(result)}` | Các bước chạy trên card (card chuyển `working`; `done` chuyển `done`) |
| `desk.close(card)` | Đóng card và cả nhánh |
| `desk.alive(card) → boolean` | Card còn trên bàn không. Backend nên kiểm tra sau mỗi bước chờ |
| `desk.children(card) → card[]` | Các card con trực tiếp |
| `desk.focus(...cards)` | Trượt và zoom camera để thấy các card này |

Giao diện tự lo những việc sau, backend **không** phải làm:
- Vị trí card, đường nối, hiệu ứng xuất hiện và biến mất (cả dây cháy), âm thanh `appear`/`disappear`/`send`/`wait`/`fuse`.
- Ghi prompt và quyết định vào `events`; đặt `wait` khi vùng quyết định mở và `working` khi người dùng trả lời.
- Áp luật chỉ đọc và mở khóa; xóa `next` và các bước chạy cũ khi người dùng gửi prompt mới.
- Cấu hình `cfg` của card và các lệnh `/`.

## 6. Backend: những gì giao diện gọi

Một backend là object như sau. App dùng `src/bridge.js` (daemon, Claude thật); mở với `?mock` thì dùng `src/mock.js`.

```js
export const backend = {
  ask(text, desk, cfg)          // người dùng hỏi câu mới từ ô soạn. Trả Promise; bị từ chối thì giao diện hiện `message`
  prompt(card, text, desk, cfg) // người dùng gõ vào card, hoặc bấm một bước tiếp theo (gửi `prompt` của nút)
  stop(card, desk)              // người dùng bấm Dừng
  retry(card, desk, cfg)        // người dùng bấm Thử lại trên card lỗi: chạy lại tại chỗ
  blocked(card)                 // tùy chọn: lý do card chưa nhận prompt lúc này (chuỗi), hoặc null; giao diện báo lý do, giữ chữ đang gõ
  close(card, desk)             // người dùng đóng card (backend giải phóng session, hủy quyết định đang chờ)
  ready: Promise                // tùy chọn: app chờ nó trước khi ẩn màn tải
  onStatus(fn)                  // tùy chọn: fn({connected, auth, limits, queue, note, action}); connected null = đang nối,
                                //   note: câu nói rõ trạng thái, action: {label, run} hoặc null
  onFiles(fn)                   // tùy chọn: gọi fn khi danh sách `files` của một thư mục vừa về
  commands: [{ name, hint }]    // lệnh thêm cho menu `/` (dữ liệu)
  files: ['đường/dẫn', …]       // danh sách cho menu `@` (dữ liệu); hoặc hàm (folder) → string[], được gọi ở mỗi lần gõ
  samples: [{ label, text }]    // câu mẫu cho hàng "Thử nhanh" (dữ liệu, tùy chọn; mock có một câu cho mỗi kịch bản)
};
// cfg = { model, mode, effort, folder, files: ['@…'], images: [tên ảnh] }
//   folder: đường dẫn thư mục của card gốc, hoặc null = không thư mục (Claude không đọc, không sửa file)
//   ask: lấy từ thanh trên cùng; prompt/retry: cfg của chính card.
```

Các hàm chạy bất đồng bộ; giao diện không chờ kết quả. Lệnh `/` dựng sẵn (`/model`, `/plan`, `/compact`, `/clear`, `/rewind`) do giao diện xử lý, không gửi xuống backend. Backend tự quyết định tạo card gì, nối vào đâu, và nhân vật làm gì.

## 7. Chưa quyết: đầu vào cho PRD

Những điểm sau **chưa** được thiết kế. Nhiều điểm mới chỉ có bản giả lập ở mock:

- **Card ↔ session Claude:** đã chốt mỗi nhánh một session, gõ vào card không phải cuối nhánh thì fork ([ARCHITECTURE.md](ARCHITECTURE.md) mục 2); đóng card thì lượt đang chạy của cả nhánh bị dừng. Còn mở: sửa câu hỏi gốc thì chạy tiếp cùng session hay mở session mới (mock chỉ giả lập "nối thêm task", lát 1 mở session mới); session của DeskPocket có nên nằm chung danh sách `claude --resume` không.
- **Devlog là gì:** file trong repo, Jira, Linear hay GitHub Issues? Card `task` được tạo từ đâu?
- **Thư mục và bàn làm việc:** mỗi thư mục là một bàn riêng, hay nhiều thư mục chung một bàn như hiện nay? "Chọn thư mục khác…" mở hộp chọn của hệ điều hành ra sao (app web hay app desktop)? Danh sách thư mục gần đây lấy từ đâu khi daemon khởi động lại? (Lát 1 tạm: gõ đường dẫn; nhớ thư mục đã dùng trong lần chạy daemon đó.)
- **Nhiều tài khoản:** tab tài khoản hoạt động thế nào; mỗi tab là một bàn riêng hay dùng chung? Hiện tab chỉ là **mockup**: bấm thì đổi tab đang sáng, mọi tab dùng chung một bàn.
- **Dịch vụ hosted:** chưa quyết (bản local đã chốt, xem [ARCHITECTURE.md](ARCHITECTURE.md)).
- **Lưu trữ:** bố cục bàn, lịch sử card, nhiều dự án; mở lại app thì thấy gì.
- **Mức tương đương Claude Code ở bản đầu:** đã chạy thật: model, chế độ quyền, effort, Dừng, `@`, xin quyền, todo. Giao diện đã có nhưng mới chạy ở mock: plan mode, câu hỏi lựa chọn, ảnh đính kèm, `/compact`. Chưa quyết: MCP, lệnh và skill của dự án trong menu `/`, `/clear` và `/rewind` làm gì với session, ảnh gửi đi thế nào.
- **Loại card còn thiếu:** terminal, preview, trình duyệt của agent. (Câu hỏi lựa chọn, kế hoạch, lỗi đã có, dưới dạng vùng trên card.)
- **Sản phẩm của agent:** là file trong repo hay chỉ nằm trên bàn? Phiên bản lưu ở đâu, giữ bao lâu? Trang HTML có được gọi mạng (CDN, font) không; hiện chặn hết. Ảnh và các loại khác chưa có trình xem.
- **Nhiều người cùng làm việc** (ý tưởng của chủ dự án, 22/12): nhiều người cùng xem và thao tác một bàn, dùng chung một tài khoản AI. Cần quyết đồng bộ thời gian thực, ai được duyệt quyền hay đóng card, hiện ai đang làm gì. Dùng chung tài khoản AI phải theo điều khoản của Anthropic (gói cho nhóm hoặc API key của tổ chức, không chia sẻ tài khoản cá nhân). Hệ quả cho giao diện hiện nay: mọi thay đổi bàn nên đi qua một chỗ (như `desk` API) để sau này phát được cho người khác.
- **Nhiều agent có vai riêng:** mỗi nhân vật một bộ skill, tự phân việc. Để sau; hiện chỉ có một agent.
- **Nguồn nhạc cho radio:** nhúng YouTube, stream radio có giấy phép, hay file tự host.
