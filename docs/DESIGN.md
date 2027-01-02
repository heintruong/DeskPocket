# Thiết kế DeskPocket

Tài liệu này nói DeskPocket **trông, chuyển động và nói chuyện ra sao**, và vì sao. Thế mạnh của sản phẩm là giao diện, nên mọi thay đổi về giao diện phải khớp với tài liệu này. Muốn làm khác thì sửa tài liệu trước.

| Tài liệu | Lo phần nào |
|---|---|
| **DESIGN.md** (file này) | Tinh thần thiết kế, bố cục, thành phần, chữ, khoảng cách, chuyển động, lời văn, trợ năng |
| [THEMES.md](THEMES.md) | Danh sách token màu và hình khối, viết theme, hiệu ứng, âm thanh |
| [UI-SPEC.md](UI-SPEC.md) | Card nào làm gì, luật card, thao tác chi tiết |
| [CHARACTERS.md](CHARACTERS.md) | Chuẩn vẽ nhân vật |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Công nghệ, ranh giới giữa giao diện và backend |

Viết từ giao diện hiện có (`index.html`, `src/`), ngày 2026-12-22. Những chỗ code đang lệch khỏi tài liệu ghi ở mục 11.

## 1. Tinh thần thiết kế

1. **Dễ thương nhưng chuyên nghiệp.** Màu pastel ấm, bo góc mềm, nhân vật pixel, hiệu ứng có hồn. Nhưng chữ rõ, bố cục gọn, không màu mè trên nội dung chính. Người dùng phải thấy vui khi làm việc, không thấy đang chơi game.
2. **Một bàn làm việc, không phải khung chat.** Việc nằm thành card trên canvas, nối thành cây. Nhìn bàn là biết đang có những việc gì và chúng liên quan ra sao.
3. **Kết quả trước, quá trình sau.** Card và khung chi tiết đưa câu trả lời, thay đổi, sản phẩm lên trên. Log và tool của lượt đã xong gập lại thành một dòng.
4. **Việc cần bạn luôn thấy, làm bằng một cú bấm.** Quyết định (xin quyền, lựa chọn, kế hoạch) nằm ngay trên card. Dải "Việc của bạn" và phím `G` đưa bạn tới đúng chỗ. Tiêu đề tab đếm số việc chờ và việc vừa xong; ở chỗ khác thì có thông báo hệ thống, nếu người dùng bật.
5. **Chuyển động và nhân vật có ý nghĩa, không cản việc.** Mỗi hiệu ứng kể một chuyện thật: card mới tới, việc xong, card bị đóng. Không trang trí suông. Không hiệu ứng nào che hay làm chậm nội dung.
6. **Theo theme, không viết cứng.** Màu, hình khối, hiệu ứng, âm thanh, nhân vật đều đổi được bằng theme hoặc cài đặt. Giao diện chỉ đọc token.

## 2. Bố cục màn hình

```
┌ thanh trên cùng ─────────────────────────────────────────────────────┐
│ logo · tab tài khoản          model · chế độ · effort ● ngữ cảnh · ⚙ ☾│
├──────────────────────────────────────────────────────────────────────┤
│                    ( Cần bạn 1 · Đang chạy 0 · Mới xong 0 )          │ ← dải "Việc của bạn"
│                                                                      │
│      canvas lưới: card nối với nhau, kéo để dời bàn, ⌘/Ctrl+cuộn zoom │
│                                                                      │
│ (− 100% + ⛶)        ( + Hỏi Claude · Ghi chú )              (♪ radio) │ ← thu phóng, thanh công cụ, radio
└──────────────────────────────────────────────────────────────────────┘
```

- **Lớp nổi** (ô soạn, khung chi tiết, menu, thông báo nhanh) nằm trên canvas, bóng `shadow-hi`, không che thanh trên cùng. **Hộp thoại** (Cài đặt, chọn thư mục, xem ảnh) thì che cả màn hình bằng nền mờ.
- **Bàn trống:** nút `+` lớn giữa màn hình, một câu mời, hàng "Thử nhanh". Không để màn hình trắng.
- **Chỉ báo kết nối:** chấm `●` ngay trước vòng ngữ cảnh, `mint` / `butter` / `rose`. Mất kết nối hoặc chưa đăng nhập thì thêm một viên thuốc giữa phía trên, ngay dưới dải "Việc của bạn": chấm `rose`, một câu, tối đa một nút.
- **Viên thuốc nổi** (dải, báo mất kết nối, thanh công cụ, radio) cùng một kiểu: nền `card`, bo tròn, bóng `shadow-hi`.
- **Điện thoại** (dưới 640px, `body.phone`): không có canvas, một cột kín màn hình. Trên là tab và chấm kết nối, giữa là mục lục của bàn, dưới là ô giao việc luôn thấy; card và Cài đặt mở kín màn hình.

  ```
  ┌ tab tài khoản          ● ⚙ ┐
  │ [ Tìm…                ] ⇅  │
  │ Tất cả·Cần bạn 1·Đang chạy…│
  │ ⌄ Tên khung  3   1 cần bạn │
  │ ▌card (xin quyền trả lời   │
  │ ▌ngay trên dòng)           │
  │   └▌card nhánh             │
  │ ⌄ Ngoài khung  2           │
  ├────────────────────────────┤
  │ Hỏi hay nhờ Claude làm gì… │
  │ thư mục · model · chế độ 📎 ↑│
  └────────────────────────────┘
  ```

  Một dòng là khuôn mặt của card: cùng nền, cùng bóng, vạch màu trạng thái ở mép trái (qua `life.state`), nhân vật mini theo tư thế của card. Cỡ chạm tối thiểu 44px (chip nhỏ hơn thì vùng chạm vẫn 44px), ô gõ chữ 16px để iOS không tự phóng to. Bố cục đứng trong phần màn hình mà bàn phím chừa lại (`--vt`, `--vh`) và tránh tai thỏ, thanh dưới (`env(safe-area-inset-*)`).
- Card đặt từ trái sang phải theo cây: card con nằm bên phải card cha, anh em xếp dọc, giao diện tự đẩy để không chồng nhau.

## 3. Card

Card là thành phần quan trọng nhất. Card làm việc rộng **380px**, kéo góc để đổi từ 320 tới 720px (card sản phẩm ghim và ghi chú có cỡ riêng). Bo góc `var(--radius)`, nền `card`, bóng `shadow`. Card việc, từ trên xuống:

| Vùng | Nội dung | Ghi chú |
|---|---|---|
| Dải màu trạng thái | Dải mỏng ở mép trên | Màu do trạng thái khai báo trong `src/life.js`, không viết trong CSS |
| Đầu card | Chip trạng thái, mã việc, chip thư mục, nút ⤢ và ✕ ở bên phải | Nút đầu card là icon 15px, không chữ. Kéo card bằng vùng này |
| Tiêu đề | Tên việc đậm 600, tối đa 2 dòng; card nhánh có thêm dòng "Nhánh từ: …" màu `muted` | Card chưa bắt đầu hiện **đủ** tên, không cắt |
| Mô tả việc | Chỉ ở card chưa bắt đầu (tách từ danh sách): chi tiết nguyên văn trong khung cuộn được, dòng nhắc khi còn phần chưa hiện, nút **Bắt đầu** | Thay chỗ khung chat tới khi có lượt đầu |
| Khung chat | Các lượt: câu của bạn là bong bóng bên phải, thao tác gập một dòng, câu trả lời markdown 13px. Cao tối đa 420px rồi cuộn; ngăn với phần trên và dưới bằng viền `hair` | Lượt đang chạy hiện 6 dòng log cuối, chữ `mono`. Câu chờ Claude đọc thì mờ |
| Dưới khung chat | Todo, chip sản phẩm | Không cuộn theo khung chat |
| Vùng hành động | Quyết định → các bước chạy → bước tiếp theo | Viền `wait-line` cho vùng quyết định. Mỗi vùng tối đa **một** nút chính |
| Chân card | Ô gõ có chip model và nút gửi; khi bận thì thêm dòng "đang làm…" phía trên và nút **Dừng** cạnh nút gửi | Ô gõ luôn mở |

- **Nhân vật** ngồi ở góc trên phải, đè lên mép card, bong bóng chữ phía trên. Không bao giờ che nút.
- **Trong khung chi tiết**, nhân vật của card đang mở ngồi trên mép trên khung, lệch trái, không nằm trong vùng đọc. Phía trên khung luôn chừa 72px cho nó, nên không phải thu nhỏ hay dời nó vào trong; khung chỉ lùi xuống và cách đáy ít nhất 16px. Ẩn nhân vật trong Cài đặt, hoặc cửa sổ cao từ 450px trở xuống (vùng đọc cần chỗ hơn), thì khung không có nhân vật, không chừa chỗ và về giữa màn hình. Bong bóng chỉ để nhìn: nhân vật mang `aria-hidden`, trạng thái đã có ở chip và dòng bận.
- **Card ghi chú** (vàng `note`) và **card đi kèm** (tài liệu, Thành quả, Tiến độ) là hai kiểu riêng, không có trạng thái. Card đi kèm nối với card nguồn bằng **nét đứt**: nét liền là việc, nét đứt là thứ để xem.
- **Card việc nổi, card đi kèm nằm phẳng.** Card việc là thứ bạn làm cùng Claude nên nổi trên bàn: nền `card`, bóng `shadow`, dải màu trạng thái. Card đi kèm chỉ để xem nên lùi lại như tờ giấy đặt trên bàn: nền gần màu bàn (`--paper`), viền mảnh (`--rim`), không dải màu, **không bóng** trừ khi đang kéo. Nhìn lướt là biết đâu là việc. Ở chế độ tối bóng gần như không thấy, nên nền và viền phải đủ để phân biệt.
  - **Không hộp trong hộp:** chữ nằm thẳng trên giấy. Chỉ code, ảnh thu nhỏ HTML và ô gõ có nền hoặc viền riêng; code và ô gõ dùng nền `card` để nổi lên khỏi giấy.
  - **Chữ phụ** trên giấy đậm hơn `muted` thường (pha thêm `text`), đạt ít nhất 4.5:1 ở cả hai chế độ.
  - `--paper`, `--rim` pha từ token có sẵn ngay tại `.card.doc` trong `index.html`, không phải token của theme.
- **Card mới** hiện bằng khoảnh khắc `appear`; card đóng thì cả nhánh cháy dọc đường nối (`fuse`).

## 4. Màu

Toàn bộ danh sách token ở [THEMES.md](THEMES.md) mục 2. Luật dùng màu:

- **Ý nghĩa màu cố định trong mọi theme và cả hai chế độ:** `peach` Todo, Đã dừng (việc còn dở) · `peri` Đang làm · `mint` Xong · `butter` Chờ bạn · `rose` Lỗi. Không dùng màu trạng thái để trang trí.
- **Chữ trên nền nhạt của màu trạng thái** dùng biến thể `-t` (ví dụ `mint-t`). Không đặt chữ `text` lên nền pastel.
- **`accent`** chỉ dành cho: nút chính, ô đang focus, đường nối đang chạy, thứ đang được chọn. Một vùng không có hai nút accent.
- **Hành động nguy hiểm** (Từ chối, đóng hẳn) dùng `rose`/`rose-t` nhạt, không dùng đỏ đậm toàn khối. Riêng nút giữ để bỏ card dùng viền `rose-t` đậm hơn; giữ để **cất** card thì mở lại được, nên dùng màu nhấn (`accent-soft`, `peri-t`).
- Nền lồng bên trong card (log, ô gõ, code) dùng `code`; đường kẻ mảnh dùng `hair`; viền nút và ô nhập dùng `line`.
- **Không viết màu cứng** trong CSS hay trong template JS. Cần màu mới thì thêm token (theo [AGENTS.md](../AGENTS.md) mục 3).

## 5. Chữ

- Phông: token `font` (Inter) cho giao diện, `mono` (JetBrains Mono) cho code, log, lệnh, đường dẫn file, mã ticket.
- Độ đậm: 500 cho chữ nút và nhãn thường, **600 cho tiêu đề, nút, chip**, 700 chỉ cho chữ rất nhỏ cần nổi (chữ cái trong chấm tài khoản). Không dùng 300.
- **Thang cỡ chữ** dùng cho mọi chỗ mới:

| Cỡ | Dùng cho |
|---|---|
| 11px | Nhãn rất phụ, chữ trong chip nhỏ, đếm số |
| 11.5px | Dòng phụ, log, đường dẫn, dòng thứ hai trong danh sách |
| 12–12.5px | Chữ thân trong card, nút, chip, ô gõ |
| 13–14px | Chữ chính trong khung chi tiết, tiêu đề card |
| 15–17px | Tiêu đề khung, câu hỏi gốc, tiêu đề bàn trống |

  Code hiện có còn vài cỡ lẻ ngoài thang (mục 11). Chỗ mới không thêm cỡ mới.
- Câu dài trong khung chi tiết giới hạn khoảng 760px chiều rộng để dễ đọc.

## 6. Hình khối và khoảng cách

- **Bo góc:** card và bảng lớn dùng `var(--radius)` (Clean: 16px). Bên trong card, nút và ô gõ bo **9–10px**, chip và ô nhỏ bo **6–8px**. Viên thuốc nổi bo tròn hoặc 13px.
- **Chiều cao điều khiển:** 26px (nút nhỏ trong danh sách), 28–30px (nút và chip thường), 34px (nút lớn, ô soạn).
- **Khoảng cách:** bội của 2px, thường gặp 6, 8, 10, 12, 14px. Đệm card 14px. Khoảng giữa các nút cạnh nhau 6px.
- **Bóng:** chỉ hai mức, `shadow` (nằm yên) và `shadow-hi` (nổi lên: hover, kéo, lớp nổi). Không tự viết bóng khác.

## 7. Thành phần dùng chung

Trước khi tạo kiểu mới, dùng lại các thành phần đã có trong `index.html`:

| Thành phần | Lớp CSS | Khi nào dùng |
|---|---|---|
| Nút | `.btn`, `.btn.pri`, `.btn.danger`, `.btn.hold` | Thường · chính · nguy hiểm · giữ để xác nhận phá card |
| Nhóm nút | `.btns` (`.wrap` để xuống dòng; `.btn.line` chiếm cả một dòng, chữ dài cắt bằng `…`) | Mọi hàng nút |
| Chip | `.chip` (`.st` theo trạng thái, `.id` cho mã và tool) | Nhãn ngắn, không bấm được |
| Chip bấm được | `.mchip`, `.art`, `.fold` | Đổi cấu hình, mở sản phẩm, thư mục |
| Ô gõ | `.promptbox` | Ô gõ ở chân card và trong khung chi tiết |
| File đính kèm | `.atts` > `.att` (`.pic` có hình, `.up` đang tải) | Thẻ trên ô gõ và trong bong bóng câu hỏi. File thường cao 26px, tên dài cắt bằng `…`; ảnh 52px vuông trên ô gõ, tối đa 120×84px trong bong bóng. Đang tải thì mờ 45%; file trên 5 MB thì mờ 80%, nền đầy dần theo phần trăm và có số |
| Chỗ nhận file đang kéo | `.drop` | Viền đứt 2px `accent`, chỉ hiện ở nơi thả được |
| Ảnh công cụ trả về | `.atts.shots` | Dưới câu trả lời của lượt, tối đa 120×84px như trong bong bóng. Ảnh không hiện được thì một dòng `.cut` nói số ảnh và lý do |
| Xem file agent làm ra | `.picv`, `.vidv`, `.audv`, `.pdfv` | Trong khung mở rộng và trong trình xem diff. Ảnh vừa khung trên nền `code`, con trỏ kính lúp; bấm thì đúng cỡ và cuộn. Video, âm thanh, PDF dùng điều khiển của trình duyệt. Card ghim: `.thumb.mthumb` (ảnh, khung hình đầu của video) hoặc `.fileth` (biểu tượng, tên, cỡ) |
| Ô thông tin file | `.fbox` | Khi không xem được: biểu tượng theo loại màu `accent`, tên, "Loại · cỡ", một câu nói vì sao, nút **Hiện trong thư mục**. Căn giữa trên nền `code`, không dùng màu lỗi: file không xem được không phải là lỗi của việc |
| Xem ảnh lớn | `.imgv` | `<dialog>` cùng nền mờ với hộp chọn thư mục; bấm bất kỳ đâu hoặc `Esc` để đóng |
| Vùng quyết định | `.decide`, `.run`, `.next` | Xin quyền, lựa chọn, kế hoạch · các bước chạy · bước tiếp theo |
| Lượt không trọn | `.errbox` | Lỗi + **Thử lại**, Đã dừng + **Tiếp tục**. Một khung cho cả hai, nền lấy từ màu trạng thái của card. Lỗi dùng chữ `rose-t`; Đã dừng không phải lỗi nên dùng chữ `text` thường |
| Lệnh | `.cmd` | Lệnh shell, đường dẫn xin quyền. Luôn chữ `mono`, giữ xuống dòng, không ghép chữ (ligature), cao tối đa 220px rồi cuộn |
| Nội dung sẽ ghi | `.diff.ask`, `.cut`, `.uc` | Trong vùng xin quyền: dòng cũ/mới · cảnh báo (còn phần chưa hiện, bị cắt, ngoài thư mục) · ký tự ẩn hiện thành mã |
| Khung chat | `.thread`, `.turn` | Dùng chung cho card và khung chi tiết. Nút **Rẽ nhánh từ đây** hiện khi rê chuột, chỗ của nó luôn được chừa để chữ không nhảy |
| Danh sách việc | `.wl`, `.wr`, `.wsel`, `.wgo` | Trong một lượt: mỗi dòng có ô chọn, mã, tên, chi tiết thu gọn hai dòng, nút **Tách ra**; đã tách thì thay bằng chip trạng thái của card đó |
| Todo | `.todos` > `.td` (`.ok` xong, `.now` đang làm); `.prog` là khung của card Tiến độ | Cùng một dòng ở card việc và card Tiến độ. Ô vuông 15px: xong thì tick `mint-t` trên nền pha `mint` (như `.step.ok`), đang làm thì thành vòng tròn xoay viền `peri-t` (khác hẳn ô `.tick`), chữ đậm; giảm chuyển động thì đứng yên. Lượt đã dừng, lỗi hay xong thì không việc nào là đang làm: vẽ như chưa làm. Card việc có card Tiến độ trên bàn thì chỉ còn một dòng `.todos.one`: số việc chữ `--sub`, tên việc đang làm chữ đậm, cắt bằng "…". Chưa làm thì chữ `--sub` (`muted` pha 30% `text`, đủ 4,5:1), viền ô `muted`. `.prog` cao tối đa 300px rồi cuộn; việc đã xong của danh sách dài nằm trong `<details>` |
| Ô tick | `.tick` | Bật tắt một thứ ngay trên hàng đầu card (Tiến độ), và chọn loại thông báo trong Cài đặt (`.kinds`). `<input type="checkbox">` thật trong `<label>`, ô vuông cùng kiểu với ô chọn dòng `.wsel`, chữ 11.5px `muted`, không co: thư mục và mã co trước |
| Thanh bôi đen | `#qbar` | Nổi cạnh đoạn đang bôi: Hỏi về đoạn này · Tách thành việc riêng |
| Ô tìm card | `#find` (`.seg` nút lọc, `.fl` danh sách, `.fr` một dòng, `mark` chữ khớp) | Ô nổi giữa phía trên bàn, đè lên dải "Việc của bạn": ô gõ, một hàng nút lọc liền nhau, danh sách kết quả. Chấm đầu dòng lấy màu trạng thái qua `life`; chữ khớp tô nền `accent-soft`, chữ `peri-t`, không dùng màu trạng thái |
| Ô sắp xếp lại bàn | `.menu.tidy` (`.seg` tiêu chuẩn, `.cb` hai nút) | Mở từ nút lưới trong cụm thu phóng: tên ô, hai nút liền nhau chọn tiêu chuẩn, một dòng `muted` nói hậu quả, **Thôi** và nút chính **Sắp xếp** |
| Thanh chọn | `#selbar` (dùng `.ag-all`) | Viên thuốc nổi ngay trên thanh công cụ khi có card đang chọn: "N card đang chọn" và một nút chính **Gom thành khung** |
| Khung | `.grp` (`.gh` đầu khung, `.gn` tên, `.gc` số card; `.over` sắp nhận card đang thả) | Vùng gom việc, nằm dưới card và đường nối nên lùi lại: nền `card` pha loãng còn thấy lưới, viền mảnh từ `edge`, không bóng, bo góc `radius` + 8px. Lề 24px quanh card; phía trên chừa 112px: hàng tên 40px rồi chỗ cho nhân vật. Tên 14px đậm, thẳng mép trái card; rê chuột có nền `code` vì bấm được. Sắp nhận card thì viền `accent`, nền `accent-soft`. Gọi là "khung", không gọi "nhóm" hay "thư mục", không dùng biểu tượng thư mục |
| Xấp card (khung đang gập) | `.grp.folded` > `.pl` (`.pt` tên và số card, `.ps` ba con số) | Trông như một xấp card thật, 320×88px: tờ trên nền `card`, bo `radius`, dải màu ở mép trên; hai tờ dưới xoay lệch 1–2°, rê chuột thì xòe thêm một chút (giảm chuyển động thì đổi ngay, không chạy). Viền mảnh `line` quanh từng tờ, vì ở chế độ tối bóng gần như không thấy. Dải màu theo nhóm cần chú ý nhất đang có card (Cần bạn, rồi Đang chạy, rồi Mới xong), không có thì `line`. Ba con số dùng lại `.ag` của dải "Việc của bạn", cỡ 11.5px, nhóm trống thì mờ. Sắp nhận card, hoặc đang đứng ở nó bằng bàn phím: vòng `accent` |
| Chữ đang chạy | `.stream` | Đoạn Claude đang viết dở, chữ thô 13px (khung chi tiết 13.5px). Đoạn đã xong thành markdown ngay và không vẽ lại nữa |
| Câu trả lời đã xong | `.md` (`src/md.js`) | Tiêu đề, danh sách lồng nhau, ô đánh dấu, bảng (rộng quá thì cuộn ngang), trích dẫn, đường kẻ, code, link. Link chỉ mở `http`, `https`, `mailto`, ở tab mới; nhãn ghi tên một trang khác thì tên trang thật hiện bên cạnh; đường dẫn file hiện thành chữ code. Địa chỉ `http`, `https` nằm trong code (một đoạn hay cả khối) cũng bấm được, chữ giữ nguyên. **Ảnh trên mạng không tự tải**, hiện thành link "Ảnh: …": tải về là báo cho máy chủ lạ biết bạn đang đọc gì, và địa chỉ ảnh có thể mang dữ liệu ra ngoài |
| Viên thuốc nổi | `.ag-row`, toolbar, radio | Điều khiển nổi trên canvas |
| Radio | `.w-radio` trong `#dock` (`.r-disc` đĩa, cũng là nút mở menu kênh, `.r-ch` tên kênh, `.r-name` tên bài, `.r-by` link ghi công, `.r-say` trạng thái); CSS nằm trong `src/widgets/radio.js` | Ba dòng chữ nhỏ, bề ngang cố định để dải không co giãn khi đổi bài. Đĩa có vành `accent-soft` khi rê chuột hoặc khi menu mở. Menu kênh dùng `.menu` chung (`pickMenu` trong `src/controls.js`). Dòng dưới là link ghi công, tạm nhường chỗ cho trạng thái (chữ thường, `aria-live`); lỗi dùng `rose-t`. Không bỏ dòng ghi công: giấy phép CC BY yêu cầu |
| Danh sách thả xuống | `.ag-list`, menu `/` `@` | Danh sách chọn |
| Hộp chọn thư mục | `.fpick` | `<dialog>` giữa màn hình, cùng nền mờ với khung chi tiết. Một nút chính, ghi tên thứ sẽ được chọn |
| Hộp Cài đặt | `#panel` (`.pn-nav` danh mục, `.pn-body` nội dung) | `<dialog>` giữa màn hình, `min(860px, 94vw)` × `min(620px, 86vh)`, cùng nền mờ với hộp chọn thư mục. Danh mục đứng yên bên trái, nội dung cuộn riêng, đổi mục thì khung không đổi cỡ. Từ 640px bề ngang trở xuống thì danh mục thành một hàng ở trên, cuộn ngang |
| Một dòng cài đặt | `.set` (`row()` trong `src/desks.js`) | Tên 13px và mô tả `.hint` bên trái, điều khiển bên phải, các dòng ngăn bằng viền `hair`. Dòng cảnh báo khi đang bật thứ nguy hiểm: `.hint.warn` ngay dưới. Câu chung cho cả trang: `.hint.foot` ở cuối |
| Dòng bản riêng | `.ownh`, `.ownq` (`src/owns.js`) | Tên, nhánh và các ý ngắn bên trái, nút bên phải; điện thoại thì nút xuống dưới, chia đều. Bản cũ là dòng con thụt vào với viền trái `hair`. Lời báo trước khi xóa là hộp nền `code` ngay dưới dòng; phần sẽ mất dùng `rose-t`, nút giữ là `.btn.hold` như khi đóng card |
| Công tắc | `.switch` | Bật tắt một cài đặt. `<input type="checkbox" role="switch">` thật, 38×22px, bật thì nền `accent`, tắt thì nền `edge`. Chọn một trong hai, ba giá trị thì dùng `.seg` |
| Lời gợi ý | `#tip` | Viên thuốc cùng chỗ, cùng kiểu với viên báo mất kết nối (`#notice`), nhưng icon màu `--sub` thay cho chấm `rose`: đây không phải lỗi. Một câu, nút từ chối rồi nút chính. Ở lại tới khi được trả lời, trả lời rồi thì không hỏi lại. Hiện bằng mờ dần 150ms. Chỉ dùng khi người dùng vừa gặp đúng chuyện mà lời gợi ý giải quyết, và cho bản DeskPocket mới (icon mũi tên xuống): mỗi lúc một viên, bản mới đi trước. Nút chính không bao giờ là việc làm mất thứ đang chạy |
| Trang "chưa chạy" | `src/sw.js` | Ngoài app nên không có theme: màu hệ thống (`Canvas`, `CanvasText`) tự theo sáng tối, như trang ghép thiết bị. Logo 88px nhạt màu đi, một tiêu đề, một câu trấn an là bàn vẫn còn, hai bước, một dòng nhỏ. Không nút, không script |
| Thông báo nhanh | `#toast` | Phản hồi 1,8 giây, câu dài thì lâu hơn (50 ms mỗi chữ cái) |
| Tab tài khoản | `#tabs`, `.tab` (`.dot` chấm màu, `.dot.use` vòng mức dùng, `.tu` chữ mức dùng, `.tn` tên, `.tc` số việc, `.tr` chấm đang chạy) | Mỗi tài khoản một tab trên thanh trên cùng. Chấm là chữ cái đầu trên nền nhạt 32% của màu tài khoản, chữ dùng token `-t` của màu đó (như chip trạng thái), đọc rõ ở cả sáng và tối. Tab ẩn hiện **số việc Cần bạn** (màu nhóm Cần bạn), không có thì **một chấm nhấp nháy** khi có card đang chạy (màu nhóm Đang chạy; giảm chuyển động thì đứng yên). Tab đang mở hiện **bánh răng nhỏ**: bấm lần nữa là mở trang cài đặt tài khoản. Tên dài cắt bằng `…`; nhiều tab thì hàng tab cuộn ngang, không đẩy mất phần bên phải. **Vòng mức dùng** dày 2px, cách chấm một khe nhỏ, luôn là màu `-t` của chính tài khoản trên nền `hair`, đứng yên. Không đổi vàng hay đỏ khi gần hết: `butter`, `rose` đã có nghĩa ở mục 4, và hàng tab không phải đèn báo động. Chữ mức dùng 11px, `muted` |
| Thanh mức dùng | `.use1` trong `.uses` | Một khung giới hạn ở trang Tài khoản: tên trái, phần trăm phải, thanh 6px màu `-t` của tài khoản trên nền `hair` (`role="meter"`), giờ đặt lại bên dưới |

Icon là SVG nét mảnh tự vẽ trong bảng `I` của `src/ui.js`, cỡ 12–15px, dùng `currentColor`. Không trộn bộ icon khác.

## 8. Chuyển động và âm thanh

- Mọi hiệu ứng vòng đời card đi qua `life` và **phong cách hiệu ứng** đang chọn (`pop`, `fade`, `pixel`), theo [THEMES.md](THEMES.md) mục 4. Không gắn animation thẳng vào card.
- **Thời lượng:** phản hồi tức thì 150–200ms (hover, mở danh sách); chuyển cảnh 250–600ms; ăn mừng có thể dài hơn nhưng không chặn thao tác.
- **Chuyển động liên tục** chỉ cho thứ đang chạy thật: chấm sáng trên đường nối của card đang làm, đĩa và cột sóng radio khi nhạc thật sự chạy (đang tải thì đứng yên), nhân vật đang làm việc. Card nằm yên thì đứng yên; card chờ bạn thì đường nối vẫn sáng, chấm nằm yên ở cổng của card.
- **Giảm chuyển động** (`prefers-reduced-motion`) là bắt buộc. Hiệu ứng thay bằng đổi màu hoặc viền tĩnh, logo màn hình tải đứng yên, nhân vật thôi nhún nhảy (vẫn đổi tư thế). `life.js` đã có lưới an toàn; thành phần mới phải tự tôn trọng nếu có animation riêng.
- **Âm thanh** chỉ cho khoảnh khắc vòng đời và việc cần bạn (`appear`, `done`, `wait`, `send`, `disappear`, `fuse`). Có lựa chọn tắt. Mặc định là gói `soft`, nhẹ, không làm giật mình.

## 9. Lời văn

- **Tiếng Việt, ngắn, thân thiện, rõ.** Ưu tiên động từ: "Cho phép", "Thử lại", "Tiếp tục", "Ghim ra bàn".
- **Nhãn nút** 1–3 chữ. Nhãn trạng thái dùng đúng bộ: Todo, Đang làm, Chờ bạn, Xong, Đã dừng, Lỗi.
- **Báo lỗi** nói chuyện gì đã xảy ra và làm gì được tiếp: "Không dời được file: bạn đã từ chối lệnh." kèm nút **Thử lại**.
- **Tính năng chưa có** báo thật thà bằng thông báo nhanh ("có ở bản thật"), không giả vờ chạy.
- **Thông báo hệ thống:** tiêu đề là trạng thái ("Cần bạn duyệt", "Có lỗi", "Xong"), thân là tên việc, không gì khác. Mất kết nối: "Mất kết nối với DeskPocket", thân là số việc đang làm dở. Nó hiện cả ở màn hình khóa nên không ghi lệnh, đường dẫn hay câu trả lời. Giọng nghiêm túc, không emoji.
- **Lời gợi ý** nói chuyện vừa xảy ra trước, rồi mới mời: "Có việc đã xong lúc bạn ở chỗ khác. Lần sau báo bạn ngay nhé?". Từ chối thì chỉ chỗ bật sau này, không nài thêm.
- **Tắt và chưa chạy:** luôn nói bàn đã được lưu trước, rồi mới nói cách mở lại. Không dùng chữ "daemon", "máy chủ" hay "cổng".
- **Bong bóng nhân vật** được phép tinh nghịch, rất ngắn, viết thường: "đọc nè…", "cần bạn duyệt!", "xong ✨", "cất mình đi hả?". Chỉ ở bong bóng; nút, nhãn và lỗi giữ giọng nghiêm túc.
- **Cất, bỏ, xóa hẳn** là ba việc khác nhau: "cất" thì mở lại được trong Đã đóng; "bỏ" là mất (ghi chú, card trống), phải ghi "Không mở lại được"; "xóa hẳn" là bỏ khỏi Đã đóng. Không dùng "hủy" hay "xóa" cho việc cất.
- Giữ thuật ngữ quen thuộc của Claude Code khi người dùng đã biết (Plan mode, `/compact`, `@file`), không dịch gượng.

## 10. Tương tác và trợ năng

- **Bàn phím:** `N` hỏi Claude, `G` tới việc cần bạn, `/` hoặc `⌘/Ctrl + F` tìm card, `⌘/Ctrl + G` gom card đang chọn thành khung, `Enter` hoặc `Space` ở một xấp card để mở nó, `Esc` đóng lớp nổi (từng lớp một), `↑ ↓ Enter Tab` trong menu và trình xem diff. Danh sách đầy đủ ở [UI-SPEC.md](UI-SPEC.md) mục 4.
- **Hành động khó hoàn tác** phải hỏi lại: đóng card thì nhân vật hỏi, giữ nút để cất hoặc bỏ; mở lại hay xóa hẳn một việc đã đóng thì bấm hai lần tại chỗ, không hộp thoại (`twice` trong `src/controls.js`; nút chờ lần hai màu nhấn, riêng việc xóa thì màu hồng). Việc hoàn tác được thì thông báo nhanh kèm nút **Hoàn tác**. Bấm đúp không được kích hoạt hai hành động liên tiếp.
- **Rê chuột lên card** làm sáng cả nhánh, làm mờ phần còn lại, để thấy quan hệ.
- **Không dựng lại phần đang được thao tác** (ô đang gõ, chữ đang bôi đen, nút đang bấm). Cập nhật đúng chỗ đổi.
- **Tương phản:** chữ `-t` trên nền pastel đạt khoảng 4.5:1. Chữ `muted` chỉ cho thông tin phụ.
- **Nút chỉ có icon** phải có `aria-label` hoặc `title`. Vùng nổi chính có `aria-label`.
- Mọi thay đổi hình ảnh phải xem ở **cả chế độ sáng và tối** trước khi coi là xong ([AGENTS.md](../AGENTS.md) mục 2).

## 11. Nợ thiết kế đã biết

Các chỗ code đang lệch khỏi tài liệu. Sửa dần khi chạm tới, không cần làm riêng một đợt:

| Nợ | Chi tiết | Hướng sửa |
|---|---|---|
| Cỡ chữ lẻ | `index.html` dùng 12 cỡ chữ khác nhau (9, 13.5, 14.5px…) | Gom về thang ở mục 5. Nếu cần theme đổi được thì thêm token cỡ chữ |
| Bo góc và khoảng cách chưa thành token | 8 giá trị bo góc (5–18px) và khoảng cách viết tay | Gom về mục 6; token hóa khi có theme thứ hai cần đổi |
| Chưa có kiểu `:focus-visible` cho nút | Đi bằng phím Tab khó thấy đang ở nút nào; mới có kiểu focus cho ô gõ và trong hộp Cài đặt | Thêm vòng focus dùng `accent-soft` cho mọi nút và chip bấm được |
| Còn màu cứng | Một dòng: `html,body{background:var(--bg,#F7F3EC)}`, để không nháy trắng trước khi nạp theme (màn chờ `#splash` lấy theo bằng `inherit`). Chế độ tối vẫn thấy nền kem trước khi theme nạp | Giữ; là ngoại lệ duy nhất trong `scripts/check.mjs`. Máy kiểm chỉ bắt các dạng màu cứng thường gặp, tên màu ngoài danh sách của nó vẫn lọt |
| Style viết thẳng trong template JS | Khoảng 10 chỗ `style="margin…"` trong `src/app.js`, `src/card-view.js` | Chuyển sang lớp CSS khi sửa tới card đó |
| Canvas chưa thiết kế cho cảm ứng | Màn hình hẹp có chế độ điện thoại (mục 2); máy tính bảng thì vẫn là canvas, mà kéo và rê chuột đều giả định có chuột | Để sau, chưa có trong lộ trình |
