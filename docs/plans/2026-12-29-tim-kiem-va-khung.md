# Tìm card và gom card vào khung

**Trạng thái:** đã duyệt 29/12 (chủ dự án: "Khung đặt tên được, khi chọn nhiều card hiển thị option gom thành khung thay vì chỉ có option cmd G. còn lại ok, duyệt và làm"). Ba giai đoạn xong cùng ngày, chưa commit. Kết quả thử và chỗ làm khác plan ở cuối file. Một agent đã đọc soát với vai người code theo; sáu điểm nó nêu đã được sửa vào plan.

## Mục tiêu

Lời chủ dự án (29/12): "thêm chức năng tìm kiếm card, và chức năng group card để sắp xếp bàn làm việc".

Bàn nhiều card thì khó tìm lại một việc và khó giữ gọn. Hôm nay chỉ có chọn nhiều card để dời ([UI-SPEC](../UI-SPEC.md) mục 4) và dải "Việc của bạn" để tới card theo trạng thái.

**Xong là khi:**

- Gõ vài chữ là tới được card cần tìm trên bàn đang xem, kể cả card nằm trong khung đang gập và việc đã cất trong "Đã đóng".
- Gom được các việc liên quan vào một **khung có tên**, gập khung lại thành một xấp nhỏ khi chưa cần, mở ra thì mọi thứ ở đúng chỗ cũ. Mở lại DeskPocket thì khung còn nguyên.

**Không làm ở bản này** (mỗi dòng là một trần đã biết):

- Tìm trong nội dung của việc đã đóng: kho "Đã đóng" chỉ đưa cho trang tên, thư mục, số card. Tìm theo tên và thư mục thôi.
- Tìm xuyên các bàn (tab): chỉ bàn đang xem, như phím `G` và dải "Việc của bạn".
- Khung lồng trong khung, màu riêng cho từng khung, ghi chú nằm trong khung.
- Chế độ "luôn tự xếp": xếp theo tên là một lần bấm, sau đó bạn kéo tự do.
- Khung tự né nhau: hai khung có thể chồng lên nhau nếu bạn kéo chồng.
- Khung đẩy card ngoài ra khỏi hộp của nó: khung luôn vừa khít card của mình, nên một card ngoài có thể nằm lọt trong hộp (gom các card nằm xa nhau, hoặc card trong khung dài ra). Nó vẫn là card ngoài: không đi theo khi dời hay gập khung. Kéo nó rồi thả trong khung thì nó vào.

## Phần 1: Tìm card

### Người dùng thấy gì

1. **Mở:** nút kính lúp trên thanh trên cùng (cạnh ⚙), phím `/` khi không đứng trong ô gõ, hoặc `⌘/Ctrl + F` ở bất kỳ đâu. `Esc` hoặc bấm ra ngoài thì đóng.
2. **Ô tìm nổi** ở giữa phía trên bàn, đè lên dải "Việc của bạn" trong lúc mở. Dưới ô gõ là một hàng nút liền nhau để lọc, chọn một: **Tất cả · Cần bạn · Đang chạy · Xong · Đã đóng**. Ba nút giữa dùng đúng các nhóm trạng thái đang có (`group` của `defineState`).
3. **Kết quả** hiện ngay dưới, cập nhật khi gõ. Mỗi dòng: chấm trạng thái, tên card, chip thư mục và tên khung (nếu có), một đoạn trích có tô chữ khớp. Tối đa 50 dòng, còn nữa thì ghi "còn N kết quả, gõ thêm để thu hẹp".
4. **Khớp thế nào:** không phân biệt hoa thường, không cần dấu ("du an" ra "Dự án"), như hộp chọn thư mục. Gõ nhiều từ thì mọi từ phải có mặt. Tìm trong: tên card, mã việc (`ref`), tên thư mục, tên khung, câu bạn hỏi và câu Claude trả lời ở từng lượt, chữ của ghi chú. Card khớp ở tên đứng trước card chỉ khớp ở nội dung.
5. **Chưa gõ gì** thì danh sách là mọi card của nút lọc đang chọn: dùng như một mục lục của bàn.
6. **Tới card:** `↑` `↓` chọn dòng, `Enter` hoặc bấm thì ô tìm đóng, camera trượt tới card và card nháy viền, như bấm một dòng của "Việc của bạn". Card nằm trong khung đang gập thì khung mở ra trước. Dòng là một việc đã đóng thì ghi rõ "Mở lại" và làm đúng việc của nút mở lại trong danh sách "Đã đóng".
7. Không có gì khớp: "Không thấy card nào khớp." Lời văn do giao diện chọn, theo [DESIGN.md](../DESIGN.md).

### Cách làm

- Logic tìm là một module thuần mới, `src/find.js`: `find(q, rows)` với `rows = [{id, name, texts: [string]}]`, trả `[{id, at: 'name'|'text'|null, snippet}]`. Bỏ dấu dùng lại `plain` của `src/folders.js` (đưa ra dùng chung, không viết lại).
- Giao diện (`src/app.js` hoặc một file nhỏ cạnh `controls.js`) gom `rows` từ `cards` của bàn đang xem, ghi chú và `closed.list`, lọc theo nút, rồi gọi `find`. Gom lại mỗi lần gõ, có trễ khoảng 120 ms.
  `ponytail:` quét lại toàn bộ chữ mỗi lần gõ; bàn rất nhiều card dài mà chậm thì giữ sẵn bản đã bỏ dấu cho từng card.
- Đi tới card dùng đúng `goTo` đang có. Không thêm đường nào khác.
- Không đụng daemon, không đụng `desk` API.

### Bảng `find(q, rows)`

| # | `q` | `rows` | Kết quả mong đợi |
|---|---|---|---|
| 1 | `''` | 3 dòng | cả 3, đúng thứ tự vào, `at: null`, không đoạn trích |
| 2 | `'   '` | 3 dòng | như ca 1 |
| 3 | `'du an'` | tên "Dự án A" | khớp, `at: 'name'` |
| 4 | `'DỰ ÁN'` | tên "du an a" | khớp, `at: 'name'` |
| 5 | `'đăng nhập'` | tên "Sửa dang nhap" | khớp (đ như d) |
| 6 | `'login bug'` | tên "Bug", texts ["login fails"] | khớp (mỗi từ ở một nơi), `at: 'text'` |
| 7 | `'login bug'` | tên "Bug", texts ["nothing"] | không khớp: thiếu một từ |
| 8 | `'abc'` | không dòng nào có | `[]` |
| 9 | `'a'` | dòng 1 khớp ở nội dung, dòng 2 khớp ở tên | dòng 2 đứng trước dòng 1 |
| 10 | `'a'` | hai dòng cùng khớp ở tên | giữ thứ tự vào |
| 11 | `'kim'` | texts có một chuỗi 5.000 ký tự, "kim" ở giữa | `snippet` dài không quá 90 ký tự, chứa "kim", có "…" ở đầu và cuối |
| 12 | `'a.b('` | tên "a.b(c)" · tên "axb(c)" | chỉ dòng đầu khớp: ký tự đặc biệt là chữ thường, không phải biểu thức |
| 13 | `'dự án'` | tên viết dạng tách dấu (NFD, như tên file macOS) | khớp |
| 14 | `'x'` | `rows` rỗng | `[]` |
| 15 | `'x'` | dòng thiếu `texts` hoặc `name` là `null` | không ném lỗi, coi như chuỗi rỗng |

## Phần 2: Khung

### Tên gọi

Trên giao diện gọi là **khung**. Không gọi "nhóm" (đang là nhóm trạng thái và nhóm chọn) và không gọi "thư mục", không dùng biểu tượng 📁: hai thứ đó đang là thư mục làm việc của card. Khung lúc gập trông như **một xấp card nhỏ**.

### Luật chính: khung chứa cả việc, không chứa từng card

Điểm chủ dự án còn phân vân: kéo một card vào khung thì card con đi theo, giữ liên kết, hay chỉ card đó vào. **Đề xuất: cả nhánh đi theo**, tức đơn vị của khung là một việc (card đầu và mọi card con, card đi kèm). Lý do:

- Đóng card và kho "Đã đóng" vốn đã tính theo cả nhánh; khung theo cùng một đơn vị thì không sinh thêm khái niệm.
- Đường nối không bao giờ chạy ra khỏi khung, nên lúc gập không có đường nối chĩa vào chỗ trống.
- Card con sinh ra sau (tách việc, rẽ nhánh) tự thuộc khung của card đầu, không phải kéo lại.

Hệ quả: một việc ở trong đúng một khung hoặc không khung nào. Khung chỉ ghi id các **card đầu**, và **một việc thuộc khung nào là theo id, không theo chỗ đứng**.

**Việc đã cất vẫn nhớ khung của nó.** Đóng một việc thì id của nó ở lại trong khung; Hoàn tác hay mở lại từ "Đã đóng" thì việc về đúng khung cũ mà không cần luật riêng. Id chỉ rời khung khi: kéo việc ra, bỏ khung, xóa hẳn việc khỏi "Đã đóng", hoặc đóng mà không có gì được cất (nhánh trống, hay backend không có kho như ở `?mock`).

### Người dùng thấy gì

| Việc | Cách làm |
|---|---|
| Gom thành khung | Chọn card (⌘/Ctrl + bấm, hoặc Shift + kéo nền), một thanh nhỏ hiện ở dưới: "N card đang chọn · **Gom thành khung**"; hoặc `⌘/Ctrl + G`. Khung mới lấy mọi việc có card được chọn, tên đang ở chế độ sửa để gõ luôn. Việc đang ở khung khác thì chuyển sang khung mới. Ghi chú được chọn thì bỏ qua |
| Khung trông thế nào | Vùng bo tròn, nền nhạt, nằm dưới card và đường nối, luôn vừa khít các card của nó (tự giãn khi card dài ra hay có card con mới). Đầu khung: tên (bấm để sửa, tối đa 60 ký tự), số card, nút gập, menu `⋯` |
| Dời khung | Kéo ở **đầu khung**: mọi card trong khung đi theo. Phần thân khung không bắt chuột: kéo ở đó vẫn là dời bàn, Shift + kéo vẫn là quét chọn |
| Xếp trong khung | Kéo card như thường. Thả trong khung thì chỉ card đó dời, như hiện nay |
| Thêm vào khung | Kéo một card (hoặc nhóm chọn) rồi thả **con trỏ** trong một khung (bấm mà không kéo thì không tính): cả việc vào khung; các card còn lại của việc dời đúng quãng vừa kéo, giữ nguyên hình nhánh. Lúc đang kéo, khung sẽ nhận sáng viền. Thả lên một khung đang gập cũng được: việc vào khung, đặt dưới cùng, canh trái |
| Lấy ra khỏi khung | Kéo card thả ra ngoài khung: cả việc rời khung, cũng dời đúng quãng vừa kéo. Trong lúc kéo khung đứng yên, thả xong mới co lại |
| Gập | Nút gập ở đầu khung: khung thành **xấp nhỏ** ở góc trên trái của khung, ghi tên, số card, và số card theo ba nhóm Cần bạn · Đang chạy · Mới xong (để việc cần bạn không bị giấu). Card và đường nối của khung ẩn đi, việc bên trong **vẫn chạy**. Kéo xấp để dời cả khung |
| Mở | Bấm xấp (hoặc `Enter` khi đang đứng ở xấp): card hiện lại đúng chỗ cũ. Nếu trong lúc gập đã có card khác nằm vào chỗ đó thì cả khung dời xuống chỗ trống, như một nhánh mở lại từ "Đã đóng" |
| Tới card trong khung gập | Tìm kiếm, phím `G`, dải "Việc của bạn", thông báo: khung tự mở rồi camera mới tới card |
| Xếp theo tên | Menu `⋯` → "Xếp theo tên": các việc trong khung xếp thành lưới theo tên card đầu (A→Z, "Việc 2" trước "Việc 10"), mỗi việc giữ nguyên hình nhánh. Một lần bấm, sau đó kéo tự do |
| Bỏ khung | Menu `⋯` → "Bỏ khung": khung mất, card ở lại nguyên chỗ. Không hỏi lại vì không mất gì |
| Đóng card trong khung | Như hiện nay; khung co lại theo các việc còn trên bàn. Khung không còn việc nào trên bàn thì không hiện nữa, nhưng còn được nhớ chừng nào còn việc của nó trong "Đã đóng" |
| Mở lại từ "Đã đóng", Hoàn tác | Việc về đúng khung cũ, kể cả khi khung đã hết việc và không còn hiện: khung hiện lại với tên cũ. Khung đang gập thì mở ra |
| Mở lại DeskPocket | Khung, tên, card trong khung, đang gập hay mở đều về như lúc rời đi. Ở `?mock` khung dùng được nhưng không lưu, như mọi thứ khác |

Card đang ẩn trong khung gập được coi như card của một bàn không hiện: không hiệu ứng vòng đời, camera không trượt tới; thông báo và tiêu đề tab vẫn đếm như thường. **Ẩn bằng `visibility`, như bàn không hiện đang làm, không dùng `display:none`:** card ẩn phải giữ nguyên kích thước, vì card con sinh ra trong lúc gập (tách việc, Thành quả, Tiến độ tự ghim) được đặt theo bề rộng và đáy của card cha (`spawnChild`, `subBottom`). Hiệu ứng thì chặn ở đúng chỗ đang chặn bàn không hiện, không chặn trong từng hiệu ứng.

### Cách làm

- **Khung là chuyện riêng của giao diện, như ghi chú.** Backend không biết khung; `desk` API không đổi. Không phá ranh giới nào ở AGENTS mục 3.
- **Lưu:** bố cục bàn (`view`) có thêm trường tùy chọn `groups: [{id, name, cards: [id card đầu], folded?: true}]`. `readView` trong `src/record.js` (daemon cũng dùng nó) kiểm hình dạng. File cũ không có `groups` vẫn đọc được. Không tin mới, không đổi `VERSION` của `src/wire.js`.
- **Code:** một file mới `src/groups.js` giữ danh sách khung của từng bàn và vẽ khung, xấp. Phần tính toán thuần nằm trong `src/layout.js` để test được: hộp của khung, khung nào nhận một điểm thả, xếp lưới theo tên.
- **Những chỗ mọi luồng cùng đi qua**, sửa ở đó chứ không vá từng nơi:
  - `relayout` (đã gom một lần mỗi khung hình): thêm việc vẽ lại hộp khung.
  - `settle`, `clearOf`: card đang ẩn và card đang hiện không đẩy nhau; card ẩn vẫn đẩy nhau như thường để lúc mở ra không đè nhau. `clearOf` nhận một nhóm card đầu thay vì một.
  - `goTo`: mở khung đang gập trước khi tới card.
  - Chỗ gọi `life.appear` và các khoảnh khắc khác: điều kiện "bàn đang hiện" thành "card đang hiện".
  - `pointerup` của bàn: tính lại khung của các card vừa kéo, chỉ khi con trỏ đã thật sự di chuyển (hôm nay một cú bấm thường cũng đi qua nhánh kéo).
  - `closeCard`, `takeDown`, `desk.clear`, `desk.layout`, `desk.returned`.
- **Không làm mất khung lúc bàn đang dựng lại:** bố cục có thể được ghi khi card còn đang về, và trang không có tín hiệu "đã về hết" riêng. `desk.layout` ghi lại nguyên danh sách id của khung, kể cả id chưa có card.
- **Dọn id chết** (card không dựng lại được, file cũ): một lần, khi danh sách "Đã đóng" của bàn về lần đầu sau `desk.clear`. Daemon gửi danh sách đó sau loạt `restore`, nên lúc ấy đã biết đủ: id nào không có trên bàn và cũng không có trong "Đã đóng" thì gỡ, khung hết id thì xóa hẳn. Ngoài lần đó, id chỉ rời khung theo bốn trường hợp ở luật chính. Không thêm tín hiệu mới vào `desk` API, daemon không phải biết khung.
  Giai đoạn 2 phải kiểm lại thứ tự `restore` rồi `closed` trong daemon, cả lúc nối lại; khác thì dừng lại báo.
- **Đầu khung nằm trên nhân vật.** Nhân vật ngồi ở mép trên card đầu (khoảng `GAP` 76 trong `src/layout.js` chừa chỗ cho nó), nên tên khung phải cao hơn nhân vật. `head` của `boxOf` là cả khoảng từ mép trên card tới mép trên khung; con số thật do người code đo rồi xem bằng mắt.
- **Màu và hình:** chỉ dùng token có sẵn. Cần token mới thì thêm vào `REQUIRED_TOKENS` và [THEMES.md](../THEMES.md), và báo lại trước. Số card theo trạng thái trên xấp lấy dáng vẻ từ `states` của phong cách, như dải "Việc của bạn".

### Bảng `readView`: trường `groups`

| # | Đầu vào (`view.groups`) | Kết quả |
|---|---|---|
| 1 | không có trường | view hợp lệ, kết quả cũng không có `groups` (như `cam`; các ca cũ của `scripts/record-test.mjs` không đổi) |
| 2 | `[]` | hợp lệ, `groups: []` |
| 3 | `[{id:'g1', name:'Lỗi tuần này', cards:['c1','c2']}]` | giữ nguyên |
| 4 | như ca 3, thêm `folded: true` | giữ `folded` |
| 5 | `folded: 'yes'` | `null` (cả view bị từ chối, như một ghi chú sai hình dạng) |
| 6 | `name` dài 61 ký tự | `null` |
| 7 | `name: ''` | hợp lệ (giao diện hiện "Khung chưa có tên") |
| 8 | `cards: []` | hợp lệ (giao diện xóa khung hết id) |
| 9 | `cards` có phần tử không phải chuỗi, hoặc chuỗi dài hơn 64 | `null` |
| 10 | `groups` không phải mảng | `null` |
| 11 | 51 khung | `null` (trần 50 khung mỗi bàn) |
| 12 | một khung có 201 id | `null` (trần 200 việc mỗi khung) |
| 13 | khóa lạ trong một khung (`color: 'red'`) | bỏ khóa lạ, phần còn lại giữ |
| 14 | cùng một id card ở hai khung | hợp lệ ở `readView`; giao diện cho card vào khung đứng trước |
| 15 | hai khung trùng `id` | `null` |

### Bảng `layout.js`

`boxOf(rects, pad, head)`: hộp của khung từ các card của nó.

| # | Đầu vào | Kết quả |
|---|---|---|
| 1 | một card `{x:100,y:100,w:300,h:200}`, pad 28, head 44 | `{x:72, y:28, w:356, h:300}` |
| 2 | hai card rời nhau | hộp bao cả hai, cộng lề và đầu khung |
| 3 | không card nào | `null` |

`dropFrame(point, frames)`: khung nhận điểm thả; `frames` theo thứ tự vẽ, sau đè trước.

| # | Đầu vào | Kết quả |
|---|---|---|
| 1 | điểm nằm trong một khung | id khung đó |
| 2 | điểm nằm ngoài mọi khung | `null` |
| 3 | điểm nằm trong hai khung chồng nhau | khung vẽ sau (nằm trên) |
| 4 | điểm đúng trên mép | tính là trong |
| 5 | không có khung nào | `null` |

`tidy(blocks, gap)`: xếp lưới theo tên; `blocks = [{id, name, w, h}]`, trả `[{id, x, y}]` tính từ góc trên trái.

| # | Đầu vào | Kết quả |
|---|---|---|
| 1 | `[]` | `[]` |
| 2 | một khối | `(0,0)` |
| 3 | bốn khối 100×50 tên d, b, a, c; gap 10 | 2 cột: a `(0,0)`, b `(110,0)`, c `(0,60)`, d `(110,60)` |
| 4 | ba khối a 100×50, b 300×80, c 100×50; gap 10 | a `(0,0)`, b `(110,0)`, c `(0,90)`: hàng cao theo khối cao nhất |
| 5 | tên "Việc 10", "Việc 2", "việc 1" | thứ tự: việc 1, Việc 2, Việc 10 |
| 6 | tên "Ăn", "An", "Âm" | theo bảng chữ cái tiếng Việt: An, Ăn, Âm |
| 7 | hai khối cùng tên | giữ thứ tự vào |
| 8 | năm khối | 3 cột (số cột = căn bậc hai của số khối, làm tròn lên) |

## Lựa chọn mình tự quyết, chủ dự án xem lại khi duyệt

1. Cả nhánh đi theo khi kéo vào hoặc ra khỏi khung (lý do ở trên).
2. Gọi là "khung", lúc gập là xấp card, không dùng 📁.
3. Nút lọc của ô tìm: Tất cả · Cần bạn · Đang chạy · Xong · Đã đóng.
4. Phím: `/` và `⌘/Ctrl + F` để tìm (chặn hộp tìm của trình duyệt), `⌘/Ctrl + G` để gom.
5. Khung luôn tự vừa khít card, không có tay kéo đổi cỡ.
6. "Xếp theo tên" là một lần bấm, xếp lưới.
7. Việc đã cất vẫn nhớ khung của nó; khung hết việc trên bàn thì không hiện, hết cả trong "Đã đóng" thì xóa hẳn.
8. Những thứ ở mục "Không làm ở bản này".

## Giai đoạn

Mỗi giai đoạn một session phụ (AGENTS mục 4.8), xong giai đoạn nào thì phiên chính review và chạy thử thật giai đoạn đó.

| # | Việc | Model | Xong là khi |
|---|---|---|---|
| 1 | Tìm card: `src/find.js` và `scripts/find-test.mjs` theo bảng, ô tìm, nút kính lúp, phím | Sonnet | Bảng `find` qua hết; tìm và tới được card trên bàn mock và bàn thật |
| 2 | Khung, phần mở: `readView`, `boxOf`, `dropFrame` và test theo bảng; gom, vẽ, sửa tên, dời, kéo vào, kéo ra, bỏ khung, lưu và mở lại | Opus | Hai bảng qua hết; tải lại trang thì khung còn nguyên |
| 3 | Gập, mở, xếp theo tên (`tidy` và test), nối với tìm kiếm, `G`, "Việc của bạn", thông báo | Opus | Bảng `tidy` qua hết; card cần bạn trong khung gập vẫn thấy và tới được |

Tài liệu sửa trong cùng giai đoạn: [UI-SPEC](../UI-SPEC.md) mục 3 (luật khung), mục 4 (hai dòng thao tác mới, sửa câu "Hiện chỉ dùng để dời" của chọn nhiều card) và chỗ mô tả `view`; [DESIGN.md](../DESIGN.md) nếu thêm thành phần; `README.md` và `README.vi.md`.

## Kiểm tra

- `node scripts/test.mjs` qua hết, trên macOS và Windows (giai đoạn 2 đụng `src/record.js` mà daemon dùng).
- Trình duyệt tích hợp của app Claude, cả sáng và tối, console không lỗi: mọi dòng của hai bảng "Người dùng thấy gì".
- Với daemon thật (Haiku): gập một khung đang có card chạy và card xin quyền; tắt hẳn DeskPocket rồi mở lại.
- Sẽ nói rõ thứ chưa kiểm được khi báo kết quả.

## Kết quả (29/12)

**Đã kiểm:**

- `node scripts/test.mjs` qua hết 19 bài trên macOS và trên Windows (Dev PC, 362 ca qua, 0 hỏng).
- Mock, trình duyệt tích hợp, sáng và tối: tìm không dấu, tìm theo dòng danh sách việc và theo tên khung; gom từ thanh chọn và bằng phím; đặt tên; kéo trong khung, kéo ra; gập, mở; tìm tới card trong khung gập thì khung mở.
- Giao diện trên Windows (`node scripts/ui-check.mjs`): bản mock chạy trên Dev PC, Edge 159 không giao diện lái qua cổng gỡ lỗi bằng chuột và phím thật của trình duyệt. 13 bước đều qua: Ctrl + bấm, thanh chọn, Ctrl + G, đặt tên, gập, kéo xấp, Ctrl + F, tìm không dấu, Enter mở khung gập, phím `/`, xếp theo tên, bấm xấp. Console sạch; đã xem ảnh chụp sáng và tối.
- Daemon thật với Haiku: gom một card đang chạy vào khung, gập, khởi động lại daemon, khung vẫn gập và mở ra đủ nội dung.

**Chưa kiểm:** card xin quyền thật và card Trình duyệt trong khung gập; bấm thông báo hệ thống thật; chế độ giảm chuyển động; âm thanh; chạm trần 50 khung, 200 việc.

**Khác plan:**

1. Mỗi khung gập là một lớp riêng: card ẩn chỉ đẩy nhau trong cùng khung. Làm đúng chữ "card ẩn vẫn đẩy nhau" thì kéo xấp này tới gần xấp kia làm xấp kia nhảy đi.
2. Xấp nằm ở góc trên trái của các card, không phải của hộp khung (góc hộp cao hơn 112px nên xấp đè lên card phía trên).
3. Câu hỏi mới nằm dưới xấp, không nằm dưới vùng card đang ẩn.
4. "Xếp theo tên" mà lưới chạm card ngoài thì cả khung dời xuống chỗ trống, như lúc mở.
5. Hai khung chồng nhau: card thả trong khung của chính nó thì ở lại; ngoài ra khung vẽ sau nhận.
6. Kho "Đã đóng" không đọc được trong lần chạy này (`closed-unread`) thì không dọn id chết: `backend.closed.on` đưa thêm mã đó cho giao diện.
7. Tìm cả trong các dòng danh sách việc và mô tả của card chưa chạy. Hàm bỏ dấu `plain` nằm ở `src/find.js`, `src/folders.js` dùng lại.
8. `scripts/check.mjs` kiểm thêm cú pháp mọi file trong `src/`: không bài test nào nạp `src/app.js`.

**Thêm sau khi mở PR (chủ dự án yêu cầu 29/12):**

- `scripts/ui-check.mjs`: kịch bản lái Edge hoặc Chrome không giao diện, dùng để xem giao diện trên Windows qua ssh.
- Kịch bản mock **Bàn có khung**: bàn dựng sẵn có một khung mở, một khung gập và hai card rời; chữ trên các card là bài hướng dẫn dùng khung và tìm card. Nó dựng bàn bằng `desk.clear` và `desk.restore`, nên `desk` API không đổi. Chỉ có ở mock: chủ dự án chốt 29/12 là không thêm lối vào trong app thật.
- Camera đưa cả tên khung vào màn hình khi tới card nằm ngay dưới tên khung.

**Còn biết mà chưa làm:** đóng riêng card con, rồi đóng card đầu, rồi chỉ mở lại card con thì nó thành card đầu mới và không thuộc khung nào.

## Sau review (29/12)

Hai lượt review độc lập trên PR #8, đọc `AGENTS.md` và `docs/` ở bản `main`. Mọi phát hiện đã được đối chiếu với code; các điểm dưới đây là **xác nhận** và đã sửa trong cùng PR.

| Phát hiện | Sửa |
|---|---|
| Mở ô tìm làm mất câu đang soạn trong "Hỏi Claude" (chữ và file đính kèm) | Đang soạn dở thì ô soạn ở lại |
| Giữ `Enter` ở nút sắp xếp lại bàn thì tự xác nhận, và lần thứ hai ghi đè mốc Hoàn tác | Ô sắp xếp bỏ qua `Enter` lặp |
| Trang và daemon lệch bản thì bên cũ làm rơi `groups`: tab cũ còn mở ghi đè mất khung đã lưu | `VERSION` của `src/wire.js` lên 16, trang cũ buộc tải lại. Plan từng ghi "không đổi `VERSION`": lý do đó chưa tính ca này |
| Sau khi sắp xếp, card dài ra đè lên card hàng dưới, vì mọi card đầu bị tính là đã kéo | Việc rời sau khi xếp tính là chưa kéo (cả "Xếp theo tên" trong khung) |
| Hoàn tác sắp xếp bỏ rơi card sinh ra sau đó; sau khi nối lại thì card đứng yên, chỉ camera nhảy | Hoàn tác theo id; card sinh sau đi theo card nó gắn vào |
| Mở một khung thì xấp của khung gập khác nằm đè lên card | Xấp của khung khác cũng là vật cản khi dời khung xuống chỗ trống |
| "Bỏ khung" làm mất tên khung và việc card đã cất nhớ khung, không lấy lại được | Thông báo "Đã bỏ khung" kèm Hoàn tác 8 giây |
| `scripts/ui-check.mjs` chạy daemon với biến môi trường thật; `--browser` sai thì để lại daemon | Env tối thiểu, API trỏ cổng chết như `daemon/test/server.test.mjs`; kiểm đường dẫn trước khi bật gì |
| Chữ khớp trong ô tìm tô bằng `butter`, một màu trạng thái | Nền `accent-soft`, chữ `peri-t` |
| Phần quyết định id nào rời khung không có test | `scripts/groups-test.mjs`; `scripts/bridge-test.mjs` kiểm mã đi kèm danh sách "Đã đóng" |
| ARCHITECTURE, DESIGN, UI-SPEC, cây file của README.vi thiếu module và thành phần mới | Đã bổ sung |

**Test bị sửa, không bị nới:** ba chỗ ghi cứng số bản 15 (`scripts/wire-test.mjs`, `scripts/bridge-test.mjs`, `daemon/test/server.test.mjs`) đổi thành 16 theo `VERSION`.

**Chưa xử lý:** `desk.returned` (mở lại từ "Đã đóng") chưa coi xấp của khung gập là vật cản; đóng riêng card con, rồi card đầu, rồi chỉ mở lại card con thì nó không thuộc khung nào.

**Chờ chủ dự án duyệt riêng:** `AGENTS.md` mục 2 thêm dòng `node scripts/ui-check.mjs`, lái Edge hoặc Chrome không giao diện với hồ sơ tạm. Luật ở `main` là không dùng Chrome để thử DeskPocket trừ khi được yêu cầu.

Đã kiểm sau khi sửa: `node scripts/test.mjs` qua hết 20 bài trên macOS và Windows; `scripts/ui-check.mjs` qua 15 bước trên Dev PC; trên mock đã thử ô soạn ở lại khi mở ô tìm, Bỏ khung rồi Hoàn tác, sắp xếp rồi Hoàn tác.

### Review lần hai, trên commit sửa (29/12)

Một lượt review độc lập đọc lại từng dòng của bảng trên. Chín dòng đúng; các điểm còn lại đã sửa:

| Phát hiện | Sửa |
|---|---|
| "Xếp theo tên" trong khung sau khi đổi thành "chưa kéo" bị `settle` ném một cột của lưới xuống xa, vì `settle` đẩy theo đáy cả nhánh của việc đứng trên cùng cột, kể cả việc ngoài khung. Lỗi do chính commit sửa gây ra | Trả về "đã kéo", đúng như plan đã duyệt. Việc rời sau "Sắp xếp lại bàn" vẫn tính là chưa kéo |
| Câu đang soạn vẫn mất: tìm xong, bấm `N` hay "Hỏi Claude" để viết tiếp thì ô soạn bị xóa | Ô soạn đang mở thì mở lại chỉ đưa con trỏ về, không xóa |
| Ca mới của `scripts/bridge-test.mjs` dùng nhầm tab chưa đọc lời báo, nên qua cả khi code sai | Dùng đúng tab đã đọc; đã thử làm hỏng code và ca này bắt được |
| Giữ `Enter`: xếp xong thì ô sắp xếp mở lại ngay | Nút lưới cũng bỏ qua `Enter` lặp |

**Giới hạn còn lại, đã ghi trong code:** Hoàn tác sắp xếp sau khi nối lại không đưa ghi chú về chỗ cũ (ghi chú có id mới mỗi lần bàn dựng lại). Việc rời dài ra không đẩy xấp và khung có card đã kéo ở hàng dưới. Ô soạn ở giữa màn hình có thể che card vừa tìm tới.

Đã kiểm sau lượt sửa này: `node scripts/test.mjs` qua hết 20 bài trên macOS; trên Windows qua 4 trong 5 lần chạy, lần hỏng không lặp lại và không giữ được nhật ký nên chưa biết bài nào; `scripts/ui-check.mjs` qua 15 bước trên Dev PC; trên mock đã thử soạn dở, tìm, chọn kết quả, bấm `N`: câu còn nguyên.
