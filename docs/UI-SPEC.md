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
| **Lượt** | Một câu bạn gõ và mọi thứ Claude làm để trả lời câu đó. Các lượt nối tiếp nhau trong khung chat của card |
| **Nhân vật** | Bé pixel ngồi trên mép card, cho biết việc đang diễn ra. Xem [CHARACTERS.md](CHARACTERS.md) |

## 2. Loại card

Mọi card có các trường chung do giao diện quản lý: `id`, `type`, `parent`, `status`, `fresh` (vừa xong mà bạn chưa xem; xem dải "Việc của bạn" ở mục 4), `charSlot` (ô nhân vật 0–3), `turns` và `queue` (các lượt, xem bên dưới), `cfg` (model, chế độ, effort; xem mục 4), `artifacts` (sản phẩm agent làm ra, xem bên dưới).

**Lượt** (`src/turns.js`): `turns [{id, text, state, logs, events, stream, body, todos, error}]`. `text` là câu bạn gõ, `id` là UUID của câu đó, `state` là `running` · `done` · `stopped` · `error`, `events` là các quyết định đã hỏi và đã chọn, `stream` là chữ đang chạy, `body` là câu trả lời cuối. Chỉ lượt cuối mới thay đổi được. `queue [{id, text}]` là các câu gõ trong lúc Claude bận và Claude chưa đọc.

**Sản phẩm** (`artifacts [{id, kind, title, path, versions:[{content, at}]}]`): thứ agent làm ra (tài liệu, kế hoạch, trang HTML), gắn vào card đã làm ra nó qua `desk.attach` (mục 5). Gắn lại cùng `id` là thêm **phiên bản**, không thay bản cũ. Card hiện mỗi sản phẩm thành một chip (icon theo loại, tiêu đề, `vN` khi có nhiều bản). Kế hoạch trong `desk.approve` tự thành sản phẩm `id:'plan'`. Với Claude thật, sản phẩm đến từ hai chỗ: Claude dùng công cụ `document` của DeskPocket, và mỗi file `.md`, `.html`, `.htm` mà Claude **tạo mới** trong thư mục (sửa tiếp file đó là phiên bản mới; sửa một file có sẵn thì chỉ nằm trong Thành quả). Loại có trình xem: `md` (markdown) và `html` (chạy trong `src/frame.html`, một `iframe` sandbox chỉ `allow-scripts`, khác origin với app, CSP chặn mọi kết nối mạng; màu của trang là của trang, không theo theme). Sản phẩm là file trong repo hay chỉ nằm trên bàn là câu hỏi mở (mục 7): `path` chỉ để hiển thị.

**Danh sách việc:** khi câu trả lời là từ hai việc trở lên mà bạn có thể làm riêng (việc chưa làm, lỗi tìm được, đề xuất), Claude đưa ra một danh sách qua công cụ `list`. Danh sách nằm trong lượt đã tạo ra nó: `turn.lists [{id, title, items:[{title, detail, ref}]}]`, tối đa 100 dòng; tên 200 ký tự, chi tiết 2.000, mã (`ref`) 40. Quá thì daemon trả lại cho Claude sửa, **không cắt bớt**. Luật ở mục 3, luật 11.

**Mốc** (`marks [{k, t, at, n?, cmd?}]`, `src/marks.js`): mỗi điều đã xảy ra với việc này là một dòng, hiện trên card **Tiến độ**. Dữ liệu của card `work`, do giao diện giữ; một dòng, tối đa 120 ký tự (dài hơn thì cắt kèm "…"), giữ 500 mốc cuối.

| `k` | Khi nào | Lời |
|---|---|---|
| `ask` | `desk.turn` | Câu bạn nhờ; câu trống là "Bắt đầu" |
| `you` | Bạn trả lời một quyết định | Lời trong lịch sử lượt ("Bạn đã duyệt kế hoạch · …"). Cho phép liên tiếp thì gộp một dòng: "Bạn đã cho phép 4 lần, gần nhất: npm test" (`n` là số lần, `cmd` là lệnh gần nhất) |
| `todo` | Một todo chuyển từ chưa xong sang xong trong lượt; todo đã xong mang từ lượt trước sang thì không ghi lại | Tên todo |
| `files` | Thành quả đổi | "Đã đổi N file", mỗi lượt một dòng, số mới thay số cũ |
| `doc` | Tài liệu hoặc phiên bản mới | "Tài liệu: tên · v2" |
| `done` · `bad` | Lượt xong · dừng, lỗi | "Xong lượt này" · "Đã dừng", lời lỗi |
| `claude` | Claude gọi công cụ `mark` (`desk.mark`) | Chữ của Claude, nguyên văn |

Mọi loại trừ `claude` do bàn tự ghi, backend không gửi.

Card làm việc (`work`) còn có các **vùng trên card** do backend bật qua `desk`: vùng quyết định, các bước chạy, bước tiếp theo, todo, lỗi (mục 3, luật 10).

| Loại | Dùng cho | Dữ liệu riêng (backend cung cấp) | Người dùng làm được |
|---|---|---|---|
| `work` | Một việc: khung chat đầy đủ với Claude. Card câu hỏi đầu tiên, card nhánh và card tách ra từ danh sách là cùng một loại | `title` (tên việc, từ câu hỏi đầu), `meta` (dòng nguồn của card nhánh, ví dụ "Nhánh từ: …"); việc có mô tả sẵn: `summary`, `ref`, `assignee {name, color}` (`color` là tên token màu, ví dụ `'peri'`; giá trị khác thì chấm không màu), `file`, hiện tới khi có lượt đầu; `changes [{path, status, from?, lines?, add?, del?}]` (các file đã đổi: `status` là `modified`│`added`│`deleted`│`renamed`; `from` là đường dẫn cũ khi đổi tên; `lines [{k:'+'│'-'│' ', t}]` là diff, có thể bỏ trống; `add`/`del` mặc định đếm từ `lines`; `via: 'bash'` là file đổi qua lệnh; `hidden`: `'lon'` (quá lớn) hoặc `'nhiphan'`, file không có diff để hiện thì ghi lý do thay cho số dòng), gọi là **Thành quả**: chỉ gồm file **card này** đã đổi, so từ trước lần sửa đầu tiên của card tới bây giờ (file bạn tự lưu không bị tính, trừ khi lưu đúng lúc một lệnh Bash của card đang chạy), hiện thành chip **Thành quả · N file** | Gõ tiếp (cả khi Claude đang chạy), rẽ nhánh từ một lượt, đổi cỡ, mở rộng, đóng |
| `doc` | Một sản phẩm, hoặc **Thành quả** của một card, nằm trên bàn. Do giao diện tạo (tự ra, hoặc nút Ghim ra bàn), không phải backend; là card con của card nguồn, nối bằng **nét đứt** | `src` (id card nguồn), `art` (id sản phẩm, `'changes'` cho Thành quả, `'progress'` cho Tiến độ). **Tiến độ** hiện mốc của card nguồn, mỗi mốc một dòng có chấm màu, chữ và giờ; mốc mới nhất in đậm, đang chạy thì thêm dòng nhấp nháy ghi việc đang làm. Mốc của Claude có **chấm rỗng** và chú thích "Claude ghi: …", để chữ Claude viết không lẫn với điều bàn tự thấy. Dài quá khung thì cuộn, bám mốc mới nhất tới khi bạn cuộn lên; đầu nào còn mốc khuất thì đầu đó hiện "⋯". Thành quả hiện câu trả lời của **lượt gần nhất có làm đổi danh sách file** (hỏi thêm mà không sửa gì thì câu này đứng yên) và danh sách file (8 file đầu, còn lại bấm để mở); mọi file đã về như cũ thì nói rõ. **Thành quả và Tiến độ không lặp tiêu đề:** đầu card chỉ có nhãn loại và số file hoặc số mốc; tên việc nằm ở chú thích khi rê chuột vào đầu card. Luôn hiện bản mới nhất: `md` thu nhỏ cuộn được, `html` là ảnh thu nhỏ không nhận chuột; có bản mới thì nháy viền. Không có trạng thái, không vào dải "Việc của bạn" | **Tài liệu ghim có ô gõ:** câu được gửi về **card nguồn**, kèm tên hoặc đường dẫn của tài liệu để Claude biết bạn nói về cái nào. **Thành quả và Tiến độ không có ô gõ:** gõ ở đó không thêm được gì so với gõ ở card nguồn ngay bên cạnh. Mở rộng (mở thẳng trình xem; Tiến độ không có), đóng (bỏ ghim) |
| `note` | Ghi chú tay, không gọi Claude | `text` | Gõ chữ trực tiếp, đóng |

### Trạng thái

Danh sách trạng thái là **chung cho cả app** và chỉ khai báo ở `src/life.js`. Đó là nguồn sự thật duy nhất: nhãn, màu, chữ khi bận, đường nối sáng. Bảng dưới là các trạng thái hiện có:

| `status` | Ý nghĩa | Hiển thị |
|---|---|---|
| `todo` | Chưa làm. Card tách từ danh sách bắt đầu ở đây | Dải màu `--peach`; mô tả việc, nút **Bắt đầu** và ô gõ mở |
| `working` | Claude đang làm | Dải `--peri`, chấm sáng chạy trên đường nối vào card; phong cách có sẵn thêm viền sáng nhịp thở |
| `wait` | Đang chờ người dùng (vùng quyết định đang mở) | Dải `--butter`, đường nối sáng; dòng bận là "Đang chờ bạn…" |
| `done` | Xong | Dải `--mint` |
| `error` | Lỗi | Dải `--rose`; hiện `error` (chuỗi) và nút **Thử lại**; ô gõ vẫn mở |

Khi `working`/`wait`, card có thêm dòng bận (`busy` của card nếu có, không thì chữ của trạng thái) và nút **Dừng** cạnh nút gửi. Ô gõ **luôn mở**.

**Thêm trạng thái:** một dòng `defineState(...)` trong `src/life.js`, chọn token màu có sẵn (hoặc thêm token theo [THEMES.md](THEMES.md) mục 2), và tùy chọn khai báo chuyển động trong `states` của phong cách. Không sửa `app.js` hay CSS. Chi tiết: [THEMES.md](THEMES.md) mục 4.

## 3. Luật hoạt động

1. **Nối:** card con xuất hiện bên phải card cha, cách 110px. Các con cùng cha xếp dọc, cách nhau 76px để nhân vật ngồi trên card dưới không đè lên card trên. Nhánh nào cao lên thì các nhánh anh em bên dưới tự dịch xuống. Các card câu hỏi đầu tiên cũng vậy khi chúng nằm cùng cột; card đã kéo sang cột khác thì đứng yên.
2. **Hỏi tiếp ở lại trong card:** gõ vào card là thêm một **lượt** vào chính card đó. Không card nào thành chỉ đọc. Card mới chỉ xuất hiện khi có thứ để xem hoặc khi bạn tách việc.
   **Thứ để xem tự ra bàn** (cài đặt "Tự đưa ra bàn", mặc định bật): tài liệu, Thành quả và Tiến độ mọc cạnh card nguồn, **không** làm trượt camera. Mỗi lượt tối đa 3 tài liệu, còn lại nằm thành nút trên card. Mỗi thứ chỉ tự ra một lần: đóng rồi thì không tự bật lại, kể cả khi có bản mới. Kế hoạch không tự ra, vì nó đang chờ bạn ngay trên card. Mỗi card việc có tối đa **một** card Tiến độ, và chỉ khi có ít nhất một mốc ngoài `ask`, `done`, `bad`: hỏi đáp thường không sinh card này.
   **Ô tick "Tiến độ"** trên hàng đầu card việc: có tick nghĩa là card Tiến độ của nó đang trên bàn. Đóng card đó bằng ✕ thì mất tick; bỏ tick thì card đóng; tick lại thì card ra bàn lại với đủ mốc, vì mốc vẫn ghi khi card đang ẩn. Đã bỏ tick thì mốc mới không tự bật card lại. Ô chỉ hiện khi có gì để xem (cùng điều kiện với card Tiến độ). Tắt "Tự đưa ra bàn" thì ô có đó nhưng chưa tick.
3. **Gõ khi Claude đang chạy:** câu mới hiện mờ ở cuối khung chat với chữ "Đang chờ Claude đọc". Claude đọc ở chỗ nghỉ kế tiếp, lúc đó câu thành một lượt. Nếu Claude đọc câu mới giữa chừng và trả lời gộp thì lượt trước ghi "Claude trả lời gộp ở lượt sau". **Dừng**, lỗi hoặc mất kết nối thì các câu chưa đọc quay về ô gõ, đứng trước chữ bạn đang gõ dở. Câu bị từ chối cũng quay về ô gõ, kèm thông báo nhanh nói lý do; trạng thái card không đổi.
4. **Đóng:** đóng một card là đóng **cả nhánh** của nó. Đóng card đang có vùng quyết định (hoặc nhánh chứa nó) được tính là **hủy**: xin quyền trả `false`, câu hỏi lựa chọn trả `null`, kế hoạch trả `{ok:false}`.
   Về logic, cả nhánh rời bàn **ngay** (`desk.alive` trả `false`). Về hình ảnh, nhánh biến mất **như dây cháy**: card bị đóng chạy `disappear`, một tia lửa chạy dọc từng đường nối tới card con, chạm tới đâu card đó biến mất tới đó; các nhánh anh em cháy song song. Mỗi đoạn dây khoảng 350ms, nhánh sâu thì nhanh hơn để cả nhánh xong trong khoảng 2,5 giây. Giảm chuyển động: không có tia lửa. Xem [THEMES.md](THEMES.md) mục 4 (`fuse`).
   Khi **người dùng** bấm ✕, card không đóng ngay mà phải qua bước xác nhận:
   - Nhân vật của card hiện lên (kể cả khi card chưa có nhân vật) ở tư thế `panic` và hỏi "Hủy thật hả?!". Một ô nhỏ hiện nút **Thôi** và **Giữ để xóa**, kèm số card nối sau sẽ bị hủy theo.
   - **Giữ** nút (chuột, chạm, hoặc giữ `Space`/`Enter`) trong 0,9 giây. Trong lúc giữ: thanh nút đầy dần, card "gồng" theo phong cách hiệu ứng đang chọn (pixel: nứt và rung; lò xo: co và lắc; mờ dịu: mờ và xám dần), có tiếng `crack` ở mỗi 1/4.
   - **Buông sớm** thì card hồi lại và nhân vật nói "phù… suýt nữa". Giữ đủ thì card chạy hiệu ứng biến mất của cùng phong cách. Vòng đời đầy đủ: [THEMES.md → mục 4](THEMES.md).
   - **Thôi**, `Esc`, hoặc bấm ra ngoài: hủy thao tác, nhân vật trở về như cũ.
   - Backend đóng card bằng `desk.close` thì **không** qua bước xác nhận.
   - Card `doc` (sản phẩm đã ghim) đóng **ngay**, không hỏi: nó không chạy gì, và sản phẩm vẫn còn trên card nguồn để ghim lại. Mỗi sản phẩm ghim tối đa một lần; bấm Ghim lần nữa thì trượt tới card đã ghim. Đóng nhánh nguồn thì card ghim cháy theo như mọi card con.
5. **Rẽ nhánh từ đây:** nút hiện khi rê chuột lên một lượt đã xong, bị dừng hoặc lỗi (màn hình chạm thì luôn hiện). Bấm thì mở card `work` mới nối vào card này, dòng nguồn ghi "Nhánh từ: …", con trỏ nằm sẵn trong ô gõ (trừ khi bạn đang gõ ở ô khác). Claude ở card mới nhớ tới hết lượt đó và không biết các lượt sau. Card mới lấy tên từ câu đầu tiên bạn gõ vào. Lượt bị dừng hoặc lỗi trước khi Claude trả lời chữ nào hay gọi công cụ nào thì câu của nó được kèm làm **bối cảnh**: Claude biết bạn đã nói câu đó nhưng coi việc trong câu là đã hủy, trừ khi câu mới yêu cầu ([ARCHITECTURE.md](ARCHITECTURE.md) mục 5, luật chọn session).
6. **Nhân vật:** card lưu **số ô** (`charSlot`), không lưu nhân vật. Card câu hỏi đầu tiên dùng ô 1 (nhân vật của tài khoản). Con trực tiếp của nó lần lượt dùng ô 2, 3, 4 rồi quay vòng. Card sâu hơn dùng ô của card cha. Đổi bộ nhân vật thì mọi card đổi theo ngay.
7. **Khung chat:** cao tối đa 420px rồi cuộn. Đang ở cuối thì chữ mới tự kéo xuống theo; đã cuộn lên thì đứng yên và hiện nút **Xuống cuối**. Lăn chuột trong khung chat không làm bàn chạy. Chữ trong khung chat bôi đen được, và vùng đang bôi đen giữ nguyên khi chữ mới chảy ra. Thao tác của lượt đã xong gập thành "N thao tác · M quyết định"; lượt đang chạy hiện 6 dòng cuối. Quyết định, todo và ô gõ nằm **ngoài** phần cuộn nên luôn thấy.
   **Đổi cỡ:** kéo góc dưới phải của card. Rộng 320–720px (mặc định 380px), khung chat cao 160–900px. Bấm đúp vào góc thì về cỡ thường. Cỡ được nhớ tới khi tải lại trang.
8. **Camera:** card mới nằm ngoài màn hình thì camera tự trượt tới (trừ card tự ra bàn, luật 2), và thu nhỏ nếu cần để thấy cả nhóm.
9. **Kéo:** kéo được card từ bất kỳ đâu trên card, trừ ô nhập, nút bấm, khung chat và vùng sửa chữ (với card `work` là đầu card và viền). Kéo một card **đang được chọn** thì cả nhóm chọn đi theo (mục 4, "Chọn nhiều card").
10. **Vùng trên card:** mọi thứ cần người dùng bấm nằm **ngay trên card nơi nó có tác dụng**, không tách thành node riêng. Cây chỉ dài ra khi có thứ để xem hoặc khi bạn tách việc.
    - **Vùng quyết định** (một vùng mở một lúc; card ở `wait`): xin quyền (Cho phép / Từ chối; hiện **đúng việc sắp xảy ra**: động từ hợp với tool, lệnh giữ nguyên xuống dòng, sửa file thì có đường dẫn và nội dung cũ → mới; dài thì cuộn trong khung, và khi khung còn phần chưa hiện thì ngay trên hai nút có dòng nhắc cuộn (đo thật, theo cả đổi cỡ cửa sổ, phông, zoom trình duyệt); bị cắt thì nói còn bao nhiêu dòng; ký tự ẩn hoặc đảo chiều chữ hiện thành mã `U+202E`, chữ viết từ phải sang trái hiện đúng thứ tự trong lệnh; giống nhau ở card, dải và khung chi tiết), câu hỏi lựa chọn (2–4 lựa chọn, có thể chọn nhiều, ô "Khác…"; Claude hỏi nhiều câu một lần thì hiện **từng câu một**, có nhãn "Câu 1/2"; hủy một câu là hủy cả lần hỏi), duyệt kế hoạch (markdown; **Duyệt · tự nhận sửa file**, **Duyệt · hỏi từng lần**, **Sửa** để góp ý). Như Claude Code, duyệt kế hoạch là rời Plan mode: giao diện đặt chế độ của card theo nút đã bấm. Mỗi quyết định được ghi vào `events` của lượt, mở phần "thao tác" của lượt đó để xem lại.
    - **Các bước chạy:** danh sách bước, thanh tiến độ, kết quả (commit, PR, deploy…).
    - **Bước tiếp theo:** khi một lượt xong, Claude có thể để lại một câu hỏi kèm 1–3 nút (nút đầu là đề xuất). Bấm nút = gửi prompt của nút như gõ tay. Gõ prompt khác thì bước tiếp theo biến mất.
    - **Todo:** danh sách việc Claude đang làm; xong hết thì gọn thành "✓ k/k việc".
    - **Lỗi:** trạng thái `error`, thông báo và nút Thử lại (chạy lại **lượt cuối** tại chỗ, không thêm lượt). Card đã có nhánh vẫn thử lại được, vì mỗi nhánh có session riêng. Card đã mất phiên (mất kết nối) thì báo hãy hỏi câu mới, không có Thử lại.
    - **Chống bấm nhầm:** bấm đúp chỉ tính một lần, và một quyết định vừa hiện chưa nhận câu trả lời trong 0,5 giây đầu, để lần bấm thứ hai không duyệt luôn lệnh kế tiếp chưa kịp đọc. **Từ chối**, **Dừng**, ✕ không phải chờ 0,5 giây đó.
11. **Tách việc:** Claude không bao giờ tự mở thêm một việc; chỉ bạn tách.
    - **Từ danh sách:** mỗi dòng có nút **Tách ra**; chọn từ hai dòng thì đầu danh sách có **Tách N dòng đã chọn**. Đầu danh sách chỉ ghi số việc; tên danh sách hiện khi rê chuột. Cạnh đó có nút **Chọn hết** (chọn mọi dòng chưa thành card; đã chọn hết thì thành **Bỏ chọn**), hiện khi còn từ hai dòng chưa tách. Dòng đã tách hiện trạng thái của card đó (Todo, Đang làm, Chờ bạn, Xong…), bấm là tới card. Đóng card đó thì nút **Tách ra** trở lại.
    - **Từ chữ bôi đen** trong câu trả lời, trên card hay trong khung mở rộng: thanh nhỏ có **Hỏi về đoạn này** và **Tách thành việc riêng**. Đoạn dài quá 2.000 ký tự thì báo bôi ngắn lại, không cắt.
    - **Card tách ra nằm chờ ở Todo và không chạy gì.** Nó hiện đủ mã, tên và chi tiết; chi tiết dài thì cuộn trong khung, và có dòng nhắc khi còn phần chưa hiện, như vùng xin quyền. Bấm **Bắt đầu**, hoặc gõ thêm lời dặn rồi gửi, thì Claude mới nhận việc: tên và chi tiết trở thành câu đầu tiên, lời dặn đứng sau. Claude nhớ câu chuyện tới hết lượt có danh sách.
    - Chữ trong dòng do Claude viết, có thể chép từ một file lạ: luôn hiện nguyên văn (không markdown, không HTML), ký tự ẩn hiện thành mã `U+202E`.

**Thư mục:** mỗi card câu hỏi đầu tiên làm trong **đúng một thư mục** (hoặc không thư mục), chọn lúc gửi câu hỏi và **không đổi được** sau đó. Đầu card hiện chip 📁 tên thư mục; mọi card con dùng chung thư mục đó (`cfg.folder` được kế thừa như model), khung chi tiết của mọi card cũng ghi thư mục.


## 4. Thao tác chung

| Thao tác | Cách làm |
|---|---|
| Mở app | Màn hình tải: card trong logo trồi lên khỏi túi, nhún nhẹ, rồi chìm lại và mờ dần ra bàn làm việc. Hiện tối thiểu ~1,1 giây; giảm chuyển động thì logo đứng yên. Logo lấy từ `assets/icon.svg` (các lớp `card`, `pocket` là phần được chuyển động). Màn hình này cũng chờ `backend.ready` (đã nối xong, hoặc biết là chưa nối được) |
| Chỉ báo kết nối (thanh trên cùng, trước vòng ngữ cảnh) | Chấm nhỏ, chỉ hiện khi backend có `onStatus` (mock không có): `butter` đang nối, `mint` đã nối, `rose` mất kết nối hoặc **tab đang xem** chưa đăng nhập. Rê chuột để đọc trạng thái (kết nối, email của tab, "chạm giới hạn dùng Claude"). Lời và màu do `notice(conn, acct)` trong `src/desks.js` ghép từ kết nối chung và tài khoản của tab đang xem; mất kết nối thắng trước. **Chưa đăng nhập:** viên thuốc dưới dải ghi "Tab này chưa đăng nhập Claude." kèm nút **Đăng nhập** mở trang Tài khoản; vẫn gửi được; Claude trả lời được thì cầu nối nhờ daemon hỏi lại tài khoản đó. **Mất kết nối:** một viên thuốc dưới dải "Việc của bạn" nói lý do, kèm nút nếu có việc làm được (**Tải lại trang** khi DeskPocket vừa khởi động lại, **Dùng ở tab này** khi tab trình duyệt khác đang dùng); nút gửi ở ô soạn, card và khung chi tiết bị khóa, `Enter` không gửi và giữ nguyên chữ đang gõ; card đang chạy hoặc đang chờ ở **mọi** bàn chuyển sang lỗi. Chữ đang gõ, vùng chọn và focus ở mọi ô giữ nguyên khi mất và khi nối lại |
| Vòng ngữ cảnh (thanh trên cùng) | Phần trăm ngữ cảnh của **card được cập nhật gần nhất trên bàn đang xem** (`desk.update(card, {context})`); mỗi bàn nhớ số của mình. Mock không gửi `context` nên giữ số mẫu |
| Hỏi Claude | Nút `+` giữa màn hình, nút "Hỏi Claude", hoặc phím `N` → ô soạn → `Enter`. **Thư mục làm việc:** chip 📁 đầu tiên của ô soạn chọn thư mục cho câu hỏi: một thư mục gần đây của bàn đang xem (`backend.folders(desk)`), **Không thư mục** (Claude chỉ trò chuyện), hoặc "Chọn thư mục khác…" mở **hộp chọn thư mục** (dòng dưới; ở `?mock` chỉ báo "có ở bản thật"). Backend từ chối câu hỏi (ví dụ thư mục không có thật) thì hiện thông báo nhanh và mở lại ô soạn với câu vừa gõ. Lần đầu chưa chọn thì bấm gửi sẽ mở menu này trước, giống Claude Code. Lựa chọn được nhớ cho lần sau. **Thử nhanh:** nếu backend có `samples`, một hàng chip câu mẫu hiện dưới ô gõ (ẩn khi đã gõ chữ) và trên màn hình bàn trống; bấm một chip là gửi luôn câu đó. Ô soạn có chip model · chế độ (bấm để đổi mặc định) và nút 📎 đính kèm ảnh (ảnh hiện thành chip, gỡ được; **chưa gửi đi đâu**, card ghi log "Ảnh chưa được gửi ở bản này") |
| Hộp chọn thư mục (`src/folders.js`) | Duyệt thư mục trên máy qua `backend.browse`. Mở ở nơi chứa thư mục đang dùng, chưa có thì ở thư mục nhà. **Ô gõ:** lọc theo tên, không cần dấu; gõ hay dán đường dẫn (`/…`, `~/…`) thì đi tới đó; gõ `.` ở đầu để thấy thư mục ẩn. **Thanh đường dẫn:** bấm để quay lên. Bấm một dòng để mở nó. **Nút chọn** ghi rõ tên thư mục sẽ được chọn: dòng đang tô sáng, không có thì thư mục đang mở; khóa khi chữ gõ không khớp gì, hoặc khi đang ở gốc máy. **Phím:** `↑` `↓` tô sáng, `Enter` mở dòng tô sáng (không có thì chọn thư mục đang mở), `⌫` khi ô trống lên một cấp, `Esc` đóng, quay lại ô soạn |
| Model, chế độ, effort (thanh trên cùng) | 3 chip mặc định **của bàn đang xem**: model (danh sách lấy từ Claude Code của tài khoản đó, hiện Opus 5.6 · Sonnet 5.6 · Fable 5.2 · Haiku 5.5; chưa hỏi được thì Opus · Sonnet · Fable · Haiku không kèm số; model cũ `claude-…` không liệt kê), chế độ quyền (Hỏi từng lần · Tự nhận sửa file · Plan mode · Bỏ qua quyền), effort (Thấp · Vừa · Cao · Rất cao `xhigh` · Tối đa `max`; model không có mức đó thì Claude Code tự hạ). Lưu cùng cài đặt người dùng: `settings.claude` là của bàn đang xem, bàn khác nằm trong `settings.desks[id]`; cài đặt lưu từ bản cũ thành của tab đầu. Giá trị không còn trong danh sách thì về mặc định (model về Opus, không có thì dòng đầu). "Tự nhận sửa file" cũng cho Claude xóa file trong thư mục mà không hỏi: menu và `title` của chip nói rõ. **Chỉ áp cho card tạo thủ công** (card gốc từ ô soạn). Plan mode với "Không thư mục": Claude trả lời kế hoạch bằng chữ, không có bước duyệt, vì không có gì để làm tiếp |
| Cấu hình riêng của card | Chip model ở hàng ô gõ của mỗi card; bấm để đổi model, chế độ, effort cho card đó. Card tạo từ một card trước đó **chép cấu hình của card cha lúc được tạo**; đổi thanh trên cùng không ảnh hưởng card đã có. Chip có màu accent khi model của card khác card cha. **Card đang chạy:** menu ghi "áp dụng từ câu kế tiếp bạn gửi", vì backend chỉ biết cấu hình mới khi có câu mới. Khi câu đó được gửi: chế độ **chặt hơn** có hiệu lực ngay cho cả việc đang chạy, chế độ **lỏng hơn** chỉ từ lúc Claude đọc câu đó ([ARCHITECTURE.md](ARCHITECTURE.md) mục 5) |
| Lệnh `/` | Gõ `/` ở đầu ô gõ (ô soạn, card, card mở rộng): menu lệnh lọc theo chữ, ↑ ↓ Enter/Tab để chọn, `Esc` để đóng. `/model` mở bảng cấu hình, `/plan` bật Plan mode, `/compact` nén ngữ cảnh (vòng ngữ cảnh giảm; chỉ ở mock, với daemon thì báo "có ở bản sau"), `/clear` và `/rewind` **chỉ báo "chưa quyết"** (mục 7). Lệnh do backend cung cấp (`backend.commands`, ví dụ `/review`) được gửi như prompt |
| File `@` | Gõ `@`: danh sách file (`backend.files`) của thư mục mà card đó làm việc (ô soạn: thư mục đang chọn), lọc theo chữ. Danh sách về muộn thì menu tự hiện, không cần gõ lại; chọn thì chèn `@đường/dẫn`. Các `@…` trong prompt được gửi kèm trong `cfg.files`. Claude tự mở file đó bằng tool đọc, nên file ngoài thư mục bị chặn như mọi lần đọc |
| Dừng | Nút **Dừng** trên card đang làm hoặc đang chờ: hủy vùng quyết định đang mở và gọi `backend.stop`. Lượt báo "✕ Đã dừng" ngay, chữ đã chạy được giữ lại và không có thêm chữ nào; các câu Claude chưa đọc quay về ô gõ |
| Chọn nhiều card | **⌘/Ctrl + bấm** card để thêm/bỏ khỏi nhóm chọn; **Shift + kéo nền trống** để quét khung chọn (kéo nền thường vẫn là di chuyển bàn). Card được chọn có viền accent. Kéo một card đang chọn thì cả nhóm đi theo. `Esc` hoặc bấm nền trống: bỏ chọn. Hiện chỉ dùng để dời |
| Ghi chú | Nút "Ghi chú" |
| Thu phóng (cụm góc trái dưới) | **−**, mức thu phóng, **+**, rồi nút **Vừa màn hình**. − và + đổi mỗi lần 1,2 lần quanh giữa màn hình, trong khoảng 35–160%; bấm vào con số thì về 100%. Ctrl/⌘ + cuộn vẫn thu phóng quanh con trỏ. Vừa màn hình: thấy toàn bộ card của bàn đang xem |
| Gõ trong card | `Enter` gửi, `Shift+Enter` xuống dòng; ô gõ cao dần tới khoảng 6 dòng rồi cuộn. `Enter` để chốt một âm tiết của bộ gõ tiếng Việt thì không gửi. Chữ đang gõ giữ nguyên khi card vẽ lại |
| Mở rộng card | Nút ⤢ trên card `work`: **cùng khung chat đó**, rộng hơn, dùng chung cách vẽ lượt với card. <br>• **Đầu khung:** đường dẫn card cha, tiêu đề, trạng thái, thư mục, model. <br>• **Thân:** các lượt; lượt đang chạy hiện đủ log. <br>• **Chân khung** (không cuộn theo): todo, sản phẩm, vùng quyết định, bước tiếp theo, lỗi, chip card nối sau, ô gõ. Mọi nút **bấm được ngay trong khung**, đi qua cùng xử lý như trên card, và khung vẫn mở khi lượt mới bắt đầu. <br>Ô gõ trong khung và ô gõ trên card là **một bản nháp**. Bấm đường dẫn hoặc chip card con thì khung chuyển sang card đó, không đóng. **Bôi đen chữ** trong khung chat, ở đây hay trên card, thì hiện **Hỏi về đoạn này** (ô gõ được điền `> "đoạn đã chọn" · `, giữ chữ đang gõ dở) và **Tách thành việc riêng** (luật 11) |
| Xem sản phẩm | Bấm chip sản phẩm trên card hoặc trong khung mở rộng: khung chuyển sang **trình xem**. Đường dẫn thêm card nguồn, tiêu đề là tên sản phẩm. Thanh trên: ‹ về card, `path`, các phiên bản `v1 · v2 …` (bản mới nhất tự theo bản mới đến; chọn bản cũ thì đứng yên), **So với vN** (`md`: diff theo dòng giữa bản đang xem và bản trước), **Toàn màn hình** (`html`), **Ghim ra bàn** / **Tới bản ghim**. Bôi đen chữ trong `md` để hỏi như trong khung chat. **Trình xem diff** (từ chip **Thành quả · N file**): danh sách file bên trái, diff của file đang chọn bên phải, `↑ ↓` để chuyển file, Ghim ra bàn thành card `doc` liệt kê các file. Bôi đen dòng diff (trong khung hay trình xem) thì đoạn hỏi kèm tên file: `> đường/dẫn: "đoạn" · `. **Kế hoạch đang chờ duyệt:** dưới trình xem có hai nút Duyệt, ô gõ cuối khung thành ô góp ý (Enter = Sửa kế hoạch), nút nổi khi bôi đen đổi thành **Góp ý đoạn này**. `Esc` lần đầu về card, lần hai đóng khung |
| Việc của bạn (giữa phía trên bàn) | Viên thuốc đếm card theo **nhóm** của trạng thái (`group` trong `defineState`, [THEMES.md](THEMES.md) mục 4): **Cần bạn** (`wait`, `error`), **Đang chạy** (`working`), **Mới xong** (`done`, chỉ card `work` còn cờ `fresh`). Nhóm 0 card thì mờ; cả ba đều 0 thì gọn thành "Bàn yên tĩnh"; bàn trống thì ẩn. Bấm một nhóm: danh sách card (tiêu đề, chữ bận hoặc lỗi); bấm một dòng thì camera trượt tới card và card nháy viền. Card đang **xin quyền** (`desk.permission`) hiện luôn đủ nội dung xin quyền và hai nút **Cho phép** / **Từ chối** ngay trên dòng, trả lời được mà không cần tới card. **Câu hỏi lựa chọn** cũng hiện đủ và trả lời được ngay trên dòng. Kế hoạch vẫn phải tới card, vì cần đọc kỹ. Cờ `fresh` bật khi card chuyển sang `done`, tắt khi bạn mở chi tiết, gõ vào card, hoặc tới card qua dải. Tiêu đề tab trình duyệt thành `(N) DeskPocket` khi có N card cần bạn |
| Tới việc cần bạn | Phím `G`: tới card "Cần bạn" kế tiếp **trên bàn đang xem**, xoay vòng. Việc ở bàn khác hiện thành số trên tab của bàn đó |
| Đóng ô soạn / card mở rộng | `Esc` (đang xem sản phẩm thì `Esc` đầu tiên về card) |
| Tự xếp chỗ | Card dài ra thì đẩy card **cùng cột** bên dưới xuống (cả nhánh của card đó) để không chồng lên nhau. **Card bạn đã kéo thì đứng yên ở chỗ bạn đặt**, kể cả khi việc đang chạy làm các card khác dài ra; card ở cột khác không đẩy nhau. Card cha bị đẩy thì card con đi theo |
| Rê chuột lên card | Sáng nhánh của card (cha, ông… và con cháu), làm mờ phần còn lại |
| Cài đặt (⚙ trên thanh trên cùng) | Tab Tài khoản: dòng "Trang cài đặt tài khoản" bên dưới. Tab Giao diện: theme, sáng/tối, **Tự đưa ra bàn** (mặc định bật; mục 3, luật 2. Bật lại thì những thứ đã có trên bàn cũng ra. Trình duyệt đã lưu cài đặt từ bản cũ thì giữ giá trị đã lưu, tức là **tắt**), hiệu ứng, âm thanh. Tab Nhân vật: bộ nhân vật, hiện/ẩn nhân vật trên card, sửa 4 ô. Tự đóng khi bấm ra ngoài (bấm vào hàng tab tài khoản không tính), khi focus rời khỏi bảng, hoặc khi nhấn `Esc`. Xem [THEMES.md](THEMES.md), [CHARACTERS.md](CHARACTERS.md) |
| Tab tài khoản (thanh trên cùng) | **Mỗi tab là một tài khoản Claude với một bàn riêng** (chốt 23/12). Riêng theo tab: card, camera, card đang chọn, vòng ngữ cảnh, thư mục gần đây, model/chế độ/effort/thư mục mặc định. **Mỗi tab là một instance Claude Code** của máy, dùng chung được với terminal: `claude` (đăng nhập mặc định, `~/.claude`) hoặc `claude-<tên>` (`~/.claude-<tên>`); mỗi instance chỉ mở ở một tab và gắn với một tài khoản. Tối đa 8 tab, luôn còn ít nhất một. **Bấm tab khác:** chuyển bàn (đóng khung chi tiết và menu, bỏ chọn; ô soạn đang mở và chữ trong đó giữ nguyên). **Bấm tab đang mở:** mở trang cài đặt của tài khoản đó (đang mở sẵn thì đóng). **`+`:** mở một menu: các instance Claude Code đã dùng trên máy mà chưa mở thành tab (tên và thư mục; instance vừa tạo mà chưa chạy lần nào thì gõ tên để mở), rồi ô **Tạo instance mới** có sẵn tiền tố `claude-`, chỉ gõ phần tên (chữ thường không dấu, số, dấu gạch nối) rồi `Enter`; tên sai thì báo lý do bằng thông báo nhanh, menu giữ nguyên. Đóng menu bằng `Esc` hoặc bấm ra ngoài. Chọn hoặc tạo xong thì chuyển sang tab mới và mở trang cài đặt của nó; instance đã đăng nhập thì dùng được ngay. Tên tab lúc đầu: "Cá nhân" cho `claude`, còn lại là phần sau `claude-` viết hoa chữ đầu. **Đổi tab không dừng việc:** bàn ẩn vẫn chạy, không kéo màn hình đang xem, không chạy hiệu ứng xuất hiện, ăn mừng, biến mất (âm báo "cần bạn" vẫn kêu). Mỗi tab: chấm màu với chữ cái đầu, tên (dài thì `…`), rồi **số việc Cần bạn**, hoặc một chấm khi có card đang chạy, nếu là tab ẩn; bánh răng nhỏ nếu là tab đang mở. Nhiều tab thì hàng tab cuộn ngang. Tối đa 3 lượt chạy cùng lúc tính chung mọi tab, và hai tab cùng làm một thư mục vẫn chờ nhau. Tải lại trang hay mất kết nối dừng mọi việc ở mọi tab; danh sách tab và đăng nhập thì được giữ. Tab biến mất khỏi danh sách (bị đóng): card của nó rời bàn ngay, đang xem thì về tab bên trái nó, không có thì tab đầu danh sách. Bàn đã lưu mà không còn là tab thì về tab đầu danh sách |
| Trang cài đặt tài khoản (tab Tài khoản của ngăn cài đặt) | Nói về tài khoản của bàn đang xem; đổi bàn thì trang đổi theo. Từ trên xuống: **Tên** (1–24 ký tự, lưu khi rời ô hoặc `Enter`; đang gõ mà danh sách đổi thì ô không bị dựng lại) và 5 ô màu. **Kết nối:** đang hỏi ("Đang hỏi Claude Code…"); đã đăng nhập (email · gói, nút **Kiểm tra lại**); chưa đăng nhập (nút **Đăng nhập bằng gói Claude**, **Dùng Console (trả theo lượt dùng)**); đang chờ ("Trình duyệt đang mở trang đăng nhập. Xong ở đó thì quay lại đây.", nút **Hủy**). Đăng nhập do Claude Code tự làm trên trình duyệt của máy: DeskPocket không nhận, không thấy, không lưu mật khẩu, mã hay API key. Đăng nhập không xong thì báo dưới nút; email trùng với tab khác thì có dòng nhắc kèm tên tab kia. **Mặc định cho card mới:** model, chế độ quyền, mức suy nghĩ, cùng giá trị với 3 chip thanh trên. **Không có Đăng xuất ở tab nào:** instance gắn với một tài khoản, cần tài khoản khác thì mở instance khác bằng `+`. Dưới phần kết nối có dòng nhỏ ghi instance và thư mục của nó (`claude-worker · ~/.claude-worker`; với `claude`: "claude · đăng nhập mặc định của Claude Code trên máy"). **Đóng tab này:** hỏi lại ("Đóng tab này? Card trong tab sẽ mất. Đăng nhập của instance giữ nguyên.") với **Thôi** và **Đóng**. Đóng tab không đăng xuất, không xóa gì trên đĩa; mở lại bằng `+`. Có ở mọi tab kể cả `claude`, ẩn khi chỉ còn một tab. Tab còn card đang chạy thì chưa đóng được. DeskPocket không xóa instance: muốn bỏ hẳn thì tự xóa thư mục của nó. Lệnh bị từ chối hiện lý do bằng thông báo nhanh |
| Sáng/tối (☾ ☀) | Đổi nhanh chế độ |
| Radio (góc phải dưới) | Nhạc của Purrple Cat (CC BY 4.0), **7 kênh**, mỗi kênh 15 bài: Late Night Jazz, Rainy Day Jazz, Morning Coffee Jazz, Cozy Fireside Jazz, Study Jazz, City Jazz After Dark, Upbeat Jazz. Dải gọn: đĩa nhạc (quay khi nhạc đang chạy) + tên kênh + tên bài (dài quá thì cắt bằng `…`, rê chuột để xem tên bài, album và ghi công) + dòng "Purrple Cat · CC BY 4.0" (bấm để mở trang ghi giấy phép) + bài trước / phát–tạm dừng / bài sau. **Đổi kênh:** bấm cái đĩa mở menu 7 kênh, kênh đang chọn có dấu ✓; `↑` `↓` `Home` `End` di chuyển, `Enter` chọn, `Esc`, `Tab`, bấm lại cái đĩa hay bấm ra ngoài thì đóng. Chọn kênh khác thì về bài đầu của kênh đó, đang phát thì phát luôn; chọn lại kênh đang nghe thì không đổi gì. Kênh đã chọn được nhớ qua lần mở sau (mặc định Rainy Day Jazz), chung cho mọi tab tài khoản. Bài trước, bài sau đi trong kênh; hết bài tự sang bài sau, hết kênh quay lại đầu kênh. Không tự phát khi mở app; trước lần bấm phát đầu tiên không tải gì; đổi bài hay đổi kênh lúc đang dừng chỉ đổi tên. Dòng dưới tên bài báo "Đang tải…"; bài lỗi thì tự sang bài khác; lỗi liền cả một vòng thì dừng, báo "Không tải được nhạc" kèm thông báo nhanh, bấm phát để thử lại. Đổi tab tài khoản không ảnh hưởng nhạc. Chạy cả ở `?mock`. Nguồn và giấy phép: [README](../README.md) |

## 5. `desk` API: những gì backend được gọi

Backend **chỉ** thay đổi bàn làm việc qua object `desk` (định nghĩa trong `src/app.js`). Mọi hàm đều an toàn khi gọi trên card đã bị đóng: chúng không làm gì (`child` và `run` trả `null`, các hàm quyết định trả giá trị hủy).

| Hàm | Làm gì |
|---|---|
| `desk.root(data, on?) → card` | Tạo card câu hỏi đầu tiên (`data.type` là `work`) trên bàn `on` (id tài khoản; bỏ trống là bàn đang xem), ở chỗ trống của bàn đó: mép trái theo camera của bàn đó nếu bàn trống, không thì dưới những gì đang có. Card nhớ bàn của mình ở `card.desk`; card con ở cùng bàn với cha |
| `desk.child(parent, data, opts?) → card` | Tạo card con (`data.type` bắt buộc); trả `null` nếu `parent` đã bị đóng. `opts.quiet`: không tự trượt camera, dùng khi tạo nhiều card rồi gọi `focus` một lần |
| `desk.update(card, patch)` | Gộp `patch` vào dữ liệu card rồi vẽ lại. Dùng để đổi `status` và dữ liệu riêng. `status` phải là trạng thái đã đăng ký trong `src/life.js`; trạng thái lạ hiển thị như `todo` kèm cảnh báo console. `body`, `todos` và `error` thuộc về **lượt cuối**; `done` hoặc `error` kết thúc lượt đang chạy (`done` mà không có `body` là bị dừng). `body` khi card vẫn `working`: lượt này xong nhưng còn câu đang chờ. Trường chung đặt được: `busy` (chữ bận riêng của card, `null` để bỏ), `todos [{t, done}]`, `next {ask, actions:[{label, prompt?}]}` (bước tiếp theo; `prompt` mặc định bằng `label`; `null` để xóa), `error` (chuỗi, kèm `status:'error'`), `meta` (dòng nguồn), `context` (phần trăm ngữ cảnh, hiện ở thanh trên cùng). `retry` (`true`/`false`: ép hiện hoặc ẩn Thử lại, bỏ trống thì theo luật 10). `status` khác `wait` thì vùng quyết định đang mở của card bị hủy (trả giá trị hủy) |
| `desk.turn(card, {id, text})` | Claude bắt đầu đọc câu này: thêm một lượt mới và bỏ câu có cùng `id` khỏi `queue`. `id` trùng lượt cuối thì lượt đó làm lại từ đầu (Thử lại). Lượt trước còn chạy thì được tính là xong |
| `desk.unsent(card)` | Trả các câu Claude chưa đọc về ô gõ của card |
| `desk.stream(card, text)` | Nối chữ đang chạy ra vào lượt cuối. `desk.update` với `body` thì thay phần chữ đã chạy; lượt bị dừng thì giữ phần đã chạy được |
| `desk.log(card, line)` | Thêm một dòng log vào lượt cuối; lượt đang chạy hiện 6 dòng cuối. Dòng bắt đầu bằng `›` là một thao tác (được đếm khi gập lại), `✓` hiện màu xanh, `✕` hiện màu đỏ |
| `desk.mood(card, state, bubble?)` | Đặt trạng thái nhân vật: `idle` · `think` · `type` · `wait` · `done`, kèm bong bóng chữ tùy chọn. `null` cất nhân vật đi. `idle` chỉ làm dịu nhân vật đang có, không tự thêm nhân vật mới |
| `desk.celebrate(card)` | Hiệu ứng ăn mừng của phong cách đang chọn (pháo giấy, vòng sáng hoặc pixel bắn lên) cộng âm thanh `done`. Card ở bàn đang ẩn thì không làm gì |
| `desk.permission(card, {tool, command, change?}) → Promise<boolean>` | Hiện vùng xin quyền **trên chính `card`** (card chuyển `wait`); trả `true` khi Cho phép, `false` khi Từ chối, khi card bị đóng hoặc khi bấm Dừng. `command`: lệnh, đường dẫn hoặc địa chỉ. `change` (tool sửa file): `{old, new, over?, all?, mode?, cell?, outside?}`; `old` (null khi ghi cả file) và `new` là `{text, more}`, `more` = số dòng không hiện hết; `over` ghi đè file có sẵn; `all` thay mọi chỗ khớp; `mode` (`replace` · `insert` · `delete`), `cell` cho notebook; `outside` đường dẫn thật khi nằm ngoài thư mục làm việc |
| `desk.choose(card, {question, options:[{label, hint?}], multi?, at?}) → Promise<string│string[]│null>` | Câu hỏi lựa chọn trên card. Trả nhãn đã chọn (mảng nếu `multi`, gồm cả chữ gõ thêm), hoặc chữ người dùng gõ ở ô "Khác…"; `null` khi hủy. `at` (`'1/2'`): câu thứ mấy trong một lần hỏi nhiều câu |
| `desk.attach(card, {id?, kind, title, content, path?}) → id│null` | Gắn sản phẩm vào card (mục 2). `kind`: `'md'` hoặc `'html'`; loại khác bị bỏ qua kèm cảnh báo console một lần. Cùng `id` thì thêm phiên bản (nội dung y hệt bản cuối thì bỏ qua); bỏ `id` thì giao diện tự đặt. Trả `id`, hoặc `null` nếu card đã đóng hay loại lạ |
| `desk.list(card, {id, title, items})` | Đưa danh sách việc vào lượt cuối (mục 2). Cùng `id` trong một lượt thì thay danh sách cũ |
| `desk.mark(card, text)` | Thêm một mốc do Claude đặt vào card Tiến độ của `card` (mục 2, `k: 'claude'`). Một dòng chữ thường, không markdown; ký tự ẩn hiện thành mã. Chữ trống thì bỏ qua |
| `desk.approve(card, {plan}) → Promise<{ok, mode?, note?}>` | Kế hoạch (markdown) trên card, đồng thời là sản phẩm `id:'plan'` (mỗi lần gọi lại là một phiên bản). Duyệt: `{ok:true, mode:'edits'│'ask'}` (giao diện đã đặt `card.cfg.mode`). Sửa: `{ok:false, note}`. Hủy: `{ok:false}` |
| `desk.run(card, {label, steps}) → {step(i), done(result)}` | Các bước chạy trên card (card chuyển `working`; `done` chuyển `done`) |
| `desk.close(card)` | Đóng card và cả nhánh |
| `desk.alive(card) → boolean` | Card còn trên bàn không. Backend nên kiểm tra sau mỗi bước chờ |
| `desk.children(card) → card[]` | Các card con trực tiếp |
| `desk.focus(...cards)` | Trượt và zoom camera để thấy các card này; card ở bàn đang ẩn bị bỏ qua |

Giao diện tự lo những việc sau, backend **không** phải làm:
- Vị trí card, đường nối, hiệu ứng xuất hiện và biến mất (cả dây cháy), âm thanh `appear`/`disappear`/`send`/`wait`/`fuse`.
- Mốc lớp nền của card Tiến độ (mục 2), và việc card Tiến độ tự ra bàn.
- Ghi quyết định vào `events` của lượt; xếp câu vừa gõ vào `queue`; đặt `wait` khi vùng quyết định mở và `working` khi người dùng trả lời.
- Xóa `next` và các bước chạy cũ khi người dùng gửi câu mới lúc card không bận.
- Cấu hình `cfg` của card và các lệnh `/`.

## 6. Backend: những gì giao diện gọi

Một backend là object như sau. App dùng `src/bridge.js` (daemon, Claude thật); mở với `?mock` thì dùng `src/mock.js`.

```js
export const backend = {
  ask(text, desk, cfg, on)      // người dùng hỏi câu mới từ ô soạn của bàn `on` (id tài khoản, lấy lúc bấm gửi); card ra bằng desk.root(data, on).
                                //   Trả Promise; bị từ chối thì giao diện hiện `message`
  prompt(card, text, desk, cfg, id) // người dùng gõ vào card (cả khi card đang chạy), hoặc bấm một bước tiếp theo.
                                //   id: UUID của câu, dùng lại cho desk.turn. Bị từ chối thì trả Promise lỗi: chữ quay về ô gõ
  split(card, {turn, items}, desk) // items rỗng: rẽ nhánh từ lượt `turn`. Có items [{title, detail, ref}]: tách mỗi việc một card con ở `todo`,
                                //   chưa chạy gì. `prompt` với câu trống trên card đó nghĩa là Bắt đầu
  stop(card, desk)              // người dùng bấm Dừng
  retry(card, desk, cfg)        // người dùng bấm Thử lại trên card lỗi: chạy lại lượt cuối tại chỗ
  blocked(card)                 // tùy chọn: lý do card chưa nhận prompt lúc này (chuỗi), hoặc null; giao diện báo lý do, giữ chữ đang gõ
  close(card, desk)             // người dùng đóng card (backend giải phóng session, hủy quyết định đang chờ)
  ready: Promise                // tùy chọn: app chờ nó trước khi ẩn màn tải
  onStatus(fn)                  // tùy chọn: fn({connected, note, action}), chỉ nói về kết nối; connected null = đang nối,
                                //   note: câu nói rõ trạng thái, action: {label, run} hoặc null
  desks: {                      // tài khoản, mỗi tài khoản một tab và một bàn; id là tên instance Claude Code ('claude' hoặc 'claude-<tên>')
    on(fn),                     //   fn(list) mỗi khi có gì đổi. Phần tử: {id, name, color, main, auth: true|false|null (đang hỏi), email, plan,
                                //   models: [{id, name}], folders, login: null|'claude'|'console' (đang chờ đăng nhập), error, limits}
    add(inst) → Promise<id>,    //   mở tab cho instance `inst` (chưa có thì tạo); xong khi danh sách đã có id mới
    instances() → Promise<string[]>, // các instance có trên máy mà chưa mở thành tab
    set(id, {name, color}), remove(id), login(id, kind), cancel(id), check(id) // Promise; bị từ chối thì `message` là lý do.
                                //   remove: đóng tab, không đăng xuất. Không có đăng xuất
  }
  folders(desk)                 // thư mục gần đây của bàn `desk` → string[]
  browse(folder)                // tùy chọn: thư mục con của folder (null: thư mục nhà) → Promise {path, home, list}, bị từ chối thì hiện message.
  onFiles(fn)                   // tùy chọn: gọi fn khi danh sách `files` của một thư mục vừa về
  commands: [{ name, hint }]    // lệnh thêm cho menu `/` (dữ liệu)
  files: ['đường/dẫn', …]       // danh sách cho menu `@` (dữ liệu); hoặc hàm (folder) → string[], được gọi ở mỗi lần gõ
  samples: [{ label, text }]    // câu mẫu cho hàng "Thử nhanh" (dữ liệu, tùy chọn; mock có một câu cho mỗi kịch bản)
};
// cfg = { model, mode, effort, folder, files: ['@…'], images: [tên ảnh] }
//   folder: đường dẫn thư mục của card đầu nhánh, hoặc null = không thư mục (Claude không đọc, không sửa file)
//   ask: lấy từ thanh trên cùng; prompt/retry: cfg của chính card.
```

Các hàm chạy bất đồng bộ; giao diện không chờ kết quả. Lệnh `/` dựng sẵn (`/model`, `/plan`, `/compact`, `/clear`, `/rewind`) do giao diện xử lý, không gửi xuống backend. Backend tự quyết định tạo card gì, nối vào đâu, và nhân vật làm gì.

## 7. Chưa quyết: đầu vào cho PRD

Những điểm sau **chưa** được thiết kế. Nhiều điểm mới chỉ có bản giả lập ở mock:

- **Card ↔ session Claude:** đã chốt mỗi card một session, rẽ nhánh từ một lượt thì fork ([ARCHITECTURE.md](ARCHITECTURE.md) mục 2); đóng card thì lượt đang chạy của cả nhánh bị dừng. Còn mở: session của DeskPocket có nên nằm chung danh sách `claude --resume` không.
- **Devlog là gì:** file trong repo, Jira, Linear hay GitHub Issues? Hiện chỉ có cách hỏi Claude đọc một file rồi tách từng dòng.
- **Thư mục và bàn làm việc:** mỗi thư mục là một bàn riêng, hay nhiều thư mục chung một bàn như hiện nay? Danh sách thư mục gần đây lấy từ đâu khi daemon khởi động lại? (Hiện chỉ nhớ thư mục đã dùng trong lần chạy daemon đó.)
- **Tài khoản:** mỗi tab một tài khoản, một bàn riêng đã chốt và đã làm (mục 4). Còn mở: ô dán API key, nhân vật riêng cho từng tài khoản, model cũ, và cách đăng nhập khi phát hành cho người khác (đăng nhập gói Claude phải bỏ hoặc được Anthropic duyệt, [ARCHITECTURE.md](ARCHITECTURE.md) mục 2).
- **Dịch vụ hosted:** chưa quyết (bản local đã chốt, xem [ARCHITECTURE.md](ARCHITECTURE.md)).
- **Lưu trữ:** bố cục bàn, lịch sử card, nhiều dự án; mở lại app thì thấy gì.
- **Mức tương đương Claude Code ở bản đầu:** đã chạy thật: model, chế độ quyền, effort, Dừng, `@`, xin quyền, todo, plan mode, câu hỏi lựa chọn, tài liệu, Thành quả, danh sách và tách việc. Giao diện đã có nhưng mới chạy ở mock: ảnh đính kèm, `/compact`. Chưa quyết: MCP, lệnh và skill của dự án trong menu `/`, `/clear` và `/rewind` làm gì với session, ảnh gửi đi thế nào.
- **Loại card còn thiếu:** terminal, preview, trình duyệt của agent. (Câu hỏi lựa chọn, kế hoạch, lỗi đã có, dưới dạng vùng trên card.)
- **Sản phẩm của agent:** là file trong repo hay chỉ nằm trên bàn? Phiên bản lưu ở đâu, giữ bao lâu? Trang HTML có được gọi mạng (CDN, font) không; hiện chặn hết. Ảnh và các loại khác chưa có trình xem.
- **Nhiều người cùng làm việc** (ý tưởng của chủ dự án, 22/12): nhiều người cùng xem và thao tác một bàn, dùng chung một tài khoản AI. Cần quyết đồng bộ thời gian thực, ai được duyệt quyền hay đóng card, hiện ai đang làm gì. Dùng chung tài khoản AI phải theo điều khoản của Anthropic (gói cho nhóm hoặc API key của tổ chức, không chia sẻ tài khoản cá nhân). Hệ quả cho giao diện hiện nay: mọi thay đổi bàn nên đi qua một chỗ (như `desk` API) để sau này phát được cho người khác.
- **Nhiều agent có vai riêng:** mỗi nhân vật một bộ skill, tự phân việc. Để sau; hiện chỉ có một agent.
- **Nguồn nhạc cho radio khi phát hành:** hiện tạm phát thẳng từ máy chủ của Purrple Cat (mục 4). Còn mở: chép file về hay hỏi nghệ sĩ, có cần chỉnh âm lượng riêng không.
