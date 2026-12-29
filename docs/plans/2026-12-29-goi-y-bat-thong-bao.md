# Gợi ý bật thông báo

**Trạng thái:** đã làm và gộp vào `main`, còn hai bước bấm tay ở mục "Chờ chủ dự án" cuối file. Đã duyệt 29/12 qua phiên điều phối, theo lời chủ dự án giao: "plan bạn thấy ổn thì triển khai, nào bạn nghĩ cần tôi review thì hả đưa tôi review". Mục N2 của danh sách cải thiện (`docs/CAI-THIEN.md`). Làm ở worktree và nhánh riêng `worktree-n2-goi-y-thong-bao`, phiên điều phối review rồi gộp. Kết quả ở cuối file.

## Câu hỏi đã chốt

1. **Bật từ lời gợi ý thì có báo cả khi việc Xong không?** Quyết định 24/12 là khi bật thì có sẵn Cần bạn và Lỗi, còn Xong tắt. Nếu giữ nguyên cho lối này, người vừa đọc "có việc đã xong", bấm bật, lần sau việc xong vẫn không được báo.
   - **Khuyến nghị: có.** Bấm "Bật thông báo" ở lời gợi ý thì cả ba loại cùng bật. Bật bằng công tắc trong Cài đặt vẫn như cũ.
   - **Chốt 29/12: theo khuyến nghị.**

Quyết định "app không hỏi quyền lúc mở" giữ nguyên, không cần đổi.

## Mục tiêu

Lời chủ dự án (24/12, khi đặt hàng thông báo): "nếu người dùng tab sang tab khác trên trình duyệt hay qua windows khác làm việc, thì làm sao biết task đó xong hay lỗi? họ đâu thể nào nhìn chằm chằm vào app liên tục". Ngày 29/12 chủ dự án giao làm mục N2.

Thông báo đã có ([plan](2026-12-24-thong-bao.md)) nhưng mặc định tắt và nằm trong Cài đặt, nên ít người biết. Lời gợi ý xuất hiện đúng lúc người dùng vừa bỏ lỡ một việc, vì lúc đó họ hiểu ngay nó để làm gì.

**Xong là khi:** người chưa từng mở Cài đặt, lần đầu quay lại app sau khi lỡ một việc, thấy một lời gợi ý và bật được thông báo ngay tại đó; đã trả lời thì không bao giờ bị hỏi lại.

**Không làm ở bản này:**

- Hỏi quyền lúc mở app, hoặc gợi ý khi chưa lỡ việc nào.
- Nhắc lại sau khi người dùng chọn "Không cần".
- Nhắc người đã bật nhưng sau đó bị trình duyệt thu quyền. Cài đặt đã nói lý do.
- Thông báo khi trang DeskPocket đã đóng, hoặc phát hiện hệ điều hành đang tắt thông báo của trình duyệt.

## Người dùng thấy gì

1. Bạn giao việc rồi sang cửa sổ khác. Trong lúc đó một card ở bàn bất kỳ chuyển sang Cần bạn, Lỗi hoặc Xong.
2. Bạn quay lại. Ngay dưới dải "Việc của bạn" có một viên thuốc, cùng kiểu và cùng chỗ với viên báo mất kết nối, nhưng thay chấm đỏ bằng hình cái chuông:

   > 🔔 Có việc đã xong lúc bạn ở chỗ khác. Lần sau báo bạn ngay nhé?  [ Không cần ]  [ **Bật thông báo** ]

   (Emoji chỉ để minh họa, bản thật là icon SVG nét mảnh.) Câu đầu theo việc đáng chú ý nhất đã lỡ:

   | Đã lỡ | Câu đầu |
   |---|---|
   | Cần bạn | "Có việc chờ bạn duyệt lúc bạn ở chỗ khác." |
   | Lỗi | "Có việc gặp lỗi lúc bạn ở chỗ khác." |
   | Xong | "Có việc đã xong lúc bạn ở chỗ khác." |

3. Viên thuốc không che màn hình, không phát âm thanh, không giành con trỏ đang gõ. Nó ở đó tới khi bạn trả lời. Đang mất kết nối thì viên báo mất kết nối được ưu tiên, lời gợi ý chờ.
4. **Bấm Bật thông báo:** viên thuốc biến mất, trình duyệt hỏi quyền (nếu chưa có).

   | Bạn trả lời trình duyệt | DeskPocket nói (thông báo nhanh) |
   |---|---|
   | Cho phép | "Đã bật thông báo. Chọn loại muốn nhận trong Cài đặt." |
   | Chặn | "Trình duyệt đang chặn thông báo.", nút **Xem cách mở** đưa tới Cài đặt → Thông báo, nơi đã có sẵn hướng dẫn |
   | Đóng bảng hỏi | "Chưa bật thông báo. Muốn bật thì vào Cài đặt → Thông báo." |

5. **Bấm Không cần:** viên thuốc biến mất, thông báo nhanh "Muốn bật sau thì vào Cài đặt → Thông báo."

**Hiện mấy lần:** một lần cho mỗi trình duyệt. Bấm nút nào cũng là đã trả lời, và gạt công tắc trong Cài đặt cũng vậy. Tải lại trang mà chưa trả lời thì lời gợi ý chỉ hiện lại khi lỡ một việc khác.

**Không hiện khi:** thông báo đang bật; trình duyệt không có thông báo; trình duyệt đã chặn sẵn. Ở hai ca sau nút bật không làm được gì, nên app im lặng và để Cài đặt giải thích.

**Bản mock (`?mock`):** chạy y như thật, không có luật riêng. Mock và bản thật cùng địa chỉ thì chung cài đặt và chung quyền của trình duyệt, nên trả lời ở một bên là xong cả hai.

## Cách làm

Chỉ ở giao diện. `desk` API, daemon và backend không đổi, không thêm thư viện hay token.

- **`src/look.js`:** thêm `notifyTip: true` vào `DEFAULTS` (còn được gợi ý hay không). Người đang dùng bản cũ cũng nhận giá trị này, kể cả người từng bật rồi tắt: bản cũ không ghi lại điều đó, nên họ thấy lời gợi ý một lần.
- **`src/notify.js`:** hai hàm thuần theo bảng dưới, `canTip` và `topNews`.
- **`src/app.js`:**
  - `tellAway` là chỗ duy nhất mọi lần đổi trạng thái đi qua. Khi `canTip` đúng thì gọi lại `shouldNotify` với cả ba loại bật, và ghi loại việc đã lỡ vào một `Set`. Nhờ vậy các luật cũ giữ nguyên: đang nhìn app, bị bấm Dừng, card vừa dựng lại hay mất kết nối thì không tính.
  - Chỗ đang nghe `focus` và `visibilitychange` để dọn thông báo cũng là chỗ hiện lời gợi ý.
- **`src/panel.js`:** xuất hàm `setNotify` đang có để lời gợi ý và công tắc dùng chung một đường xin quyền. Hàm này đặt thêm `notifyTip: false` ngay khi được gọi, trước khi chờ trình duyệt trả lời, và nhận thêm lựa chọn bật cả ba loại. Phải gọi thẳng trong cú bấm, vì trình duyệt chỉ cho hỏi quyền từ thao tác của người dùng.
- **`index.html`, `src/ui.js`:** phần tử `#tip` ngay sau `#notice`, dùng chung CSS của viên thuốc đó; icon chuông trong bảng `I`. Chữ nằm trong `role="status"` để trình đọc màn hình đọc được. Hiện ra bằng mờ dần 150ms, giảm chuyển động thì hiện ngay.
- **Tài liệu, cùng lần thay đổi:** UI-SPEC mục 4 (dòng "Thông báo hệ thống" và "Cài đặt"), DESIGN (bảng thành phần, lời văn), README hai thứ tiếng nếu có nhắc tới việc bật thông báo.

### Bảng `canTip({ tip, on, permission })`

| # | `tip` | `on` | `permission` | Kết quả |
|---|---|---|---|---|
| 1 | `true` | `false` | `'default'` | `true` |
| 2 | `true` | `false` | `'granted'` (đã cho phép từ trước) | `true` |
| 3 | `true` | `false` | `'denied'` | `false` |
| 4 | `true` | `false` | `'none'` | `false` |
| 5 | `true` | `true` | `'granted'` | `false` |
| 6 | `true` | `true` | `'default'` (quyền bị thu lại) | `false` |
| 7 | `false` | `false` | `'default'` | `false` |

### Bảng `topNews(kinds)`

| # | Đầu vào (`Set`) | Kết quả |
|---|---|---|
| 1 | trống | `null` |
| 2 | `done` | `'done'` |
| 3 | `done`, `error` | `'error'` |
| 4 | `done`, `error`, `need` | `'need'` |
| 5 | loại lạ (`'x'`) | `null` |

## Lựa chọn mình tự quyết, chủ dự án xem lại khi duyệt

1. Hiện lúc người dùng **quay lại** app sau khi lỡ việc, không hiện lúc mở app hay lúc giao việc đầu tiên.
2. Là viên thuốc có hai nút, không phải thông báo nhanh: thông báo nhanh tắt sau 8 giây và chỉ có một nút.
3. "Không cần" là câu trả lời cuối, không nhắc lại.
4. Trình duyệt đã chặn sẵn thì không gợi ý.
5. Không báo số việc đã lỡ: dải "Việc của bạn" ngay phía trên đã đếm.

## Kiểm tra

- `node scripts/test.mjs` trên macOS và Windows. Mỗi dòng của hai bảng là một ca trong `scripts/notify-test.mjs`.
- Trình duyệt tích hợp với `?mock`, sáng và tối, console không lỗi. Trình duyệt này chặn thông báo sẵn, nên ca "không hiện vì bị chặn" thử thật, còn các ca khác thử bằng `Notification` giả và giả lập mất focus:
  - ba câu gợi ý, hai nút, ba câu trả lời của trình duyệt;
  - tải lại trang sau khi đã trả lời; gạt công tắc trong Cài đặt lúc lời gợi ý đang hiện;
  - lời gợi ý đứng cùng viên mất kết nối, thông báo nhanh, ô tìm card và cửa sổ hẹp.
- **Cần chủ dự án đồng ý khi tới bước này:** thử một lần trên Chrome thật để thấy bảng hỏi quyền và thông báo thật. Trình duyệt tích hợp không thử được phần này, và phần tương tự của plan 24/12 cũng chưa được đánh dấu xong.

## Kết quả (29/12)

Làm đúng plan, thêm một luật: khi dải "Việc của bạn" đang mở danh sách, đang hiện nút "Tiếp tục N việc", hoặc ô tìm card đang mở, lời gợi ý tạm ẩn rồi hiện lại. Không có luật này thì chúng đè lên nhau.

**Đã kiểm:**

- `node scripts/test.mjs` qua hết 20 bài trên macOS, có 12 ca mới của hai bảng.
- Trình duyệt tích hợp, `?mock`, console không lỗi:
  - Quyền thật của trình duyệt này là bị chặn: không gợi ý.
  - Với `Notification` giả và giả lập mất focus: cả ba câu (Cần bạn, Lỗi, Xong); cho phép, chặn, đóng bảng hỏi; "Không cần"; trả lời rồi thì tải lại trang và lỡ việc khác cũng không hỏi lại; chưa trả lời thì tải lại trang không hiện cho tới lần lỡ sau.
  - Bật từ lời gợi ý thì cả ba loại có tick; bật bằng công tắc lúc lời gợi ý đang hiện thì nó biến mất và Xong không có tick.
  - Nhường chỗ cho viên mất kết nối (hiện viên đó bằng tay), danh sách của dải và ô tìm card; thông báo nhanh nằm ngay dưới; đang gõ thì con trỏ ở nguyên; cửa sổ 600px không tràn; sáng và tối.

**Chưa kiểm:**

- Bảng hỏi quyền và thông báo thật trên Chrome: chờ chủ dự án đồng ý.
- Windows, và lời gợi ý với daemon thật (mới thử trên mock; hai bên đi cùng một chỗ đổi trạng thái).
- Chế độ giảm chuyển động (có luật CSS, chưa bật lên xem).

### Sau review độc lập (29/12)

Sáu phát hiện đều đúng với code và đã sửa:

| Phát hiện | Sửa |
|---|---|
| Dòng "Tiếp tục N việc" không tự tắt nên giấu lời gợi ý mãi. Đoạn "tạm ẩn khi đang hiện nút Tiếp tục N việc" ở trên không còn đúng | Lời gợi ý đứng dưới dòng đó, thông báo nhanh lùi xuống theo; chỉ còn nhường chỗ cho danh sách của dải, ô tìm card và viên mất kết nối |
| Để yên lời gợi ý rồi đi vắng đợt nữa thì vẫn nói chuyện của đợt cũ | `addMissed` (thuần, 4 ca test): lần lỡ đầu của đợt mới bỏ chuyện cũ |
| Bấm nút bằng `Enter` thì focus rơi về `body` | Focus về nút ⚙; giữ `Enter` không mở luôn Cài đặt |
| Icon chuông dùng `accent`, trái DESIGN mục 4 | Dùng `--sub` |
| Trả lời ở tab này, tab kia vẫn hỏi và có thể ghi đè | `src/look.js` nghe sự kiện `storage`, nạp lại `notify` và `notifyTip`. Các cài đặt khác vẫn theo tab ghi sau cùng, như trước nay |
| Trình đọc màn hình có thể không đọc câu gợi ý | Hiện khung trước, đặt chữ ở khung hình sau; chữ không đổi thì không đặt lại |

Đã thử lại trên `?mock`: hai dòng cùng hiện ở sáng và tối, đợt đi vắng mới, `Enter` thật, hai tab thật (bật ở tab này, tab kia ẩn lời gợi ý, công tắc đổi theo và không ghi đè). **Chưa kiểm:** VoiceOver hay trình đọc màn hình khác.

### Thử trên Chrome thật (30/12, chủ dự án đồng ý)

Chrome 159 trên Mac, `?mock` ở `http://localhost:5194`, lái bằng `bsk` vì Claude in Chrome không nối được. Tab chạy trong cửa sổ nền nên thật sự bị ẩn (`visibilityState` là `hidden`), quyền và `Notification` là thật.

**Đã thấy:** địa chỉ mới có quyền `default`; một việc xong lúc tab ẩn thật thì khi quay lại lời gợi ý hiện (phần "quay lại" vẫn giả lập, vì cửa sổ nền không lên trước được); bấm thật vào **Bật thông báo** thì Chrome trả `default`, app nói "Chưa bật thông báo…", không hỏi lại, công tắc vẫn tắt; console không lỗi.

**Chưa thấy, phải có người bấm:** bảng hỏi quyền là của Chrome, nằm ngoài trang nên công cụ lái trang không thấy và không bấm được. Vì vậy chưa thử Cho phép, Chặn, và thông báo thật của cả ba loại.

**Lưu ý khi thử bằng mock:** kịch bản mock chạy bằng hẹn giờ của trang, mà Chrome làm chậm hẹn giờ của tab ẩn (rất chậm sau 5 phút), nên việc giả lâu xong hơn. Đó là giới hạn của mock.

### Lỗi lộ ra khi chủ dự án thử tay (30/12)

**Hiện tượng:** Chrome đã cho phép mà không có thông báo nào. Nhật ký macOS cho thấy trong lúc thử không thông báo nào của trang tới hệ thống; quyền là `granted` nhưng `settings.notify.on` là `false`.

**Nguyên nhân:** `setNotify` chỉ ghi "bật" khi trình duyệt trả lời "cho phép" ngay trong lần hỏi đó. Cho phép muộn hơn (ở thanh địa chỉ, hay tải lại trang khi bảng hỏi còn mở) thì có quyền mà công tắc vẫn tắt, và lời gợi ý đã tính là trả lời nên không hỏi lại. Suy ra từ trạng thái đọc được; chưa biết chủ dự án đã đi đúng đường nào trong hai đường đó.

**Sửa:** ý muốn bật được ghi ngay lúc bấm; chỉ báo khi có cả ý muốn lẫn quyền, nên quyền đến lúc nào cũng có tác dụng. Trang Cài đặt nghe thay đổi quyền của trình duyệt và tự cập nhật công tắc. Ca test trong `scripts/notify-test.mjs` hỏng trên code cũ, qua trên code mới.

**Đã thấy trên Chrome 159 và macOS thật sau khi sửa** (quyền đã cấp sẵn, phần mất focus giả lập): bấm Bật thông báo thì bật cả ba loại; "Xong", "Cần bạn duyệt", "Có lỗi" đều được Chrome báo là đã hiện. Icon SVG của app hiện đúng trên thông báo (ảnh của chủ dự án), điểm plan 24/12 còn để ngỏ.

**Chưa thấy:** bấm vào thông báo để về card, ca Chặn, và cho phép muộn trên Chrome thật (mới có ca test).

### Trên Windows (30/12, Dev PC, Node 24, Edge 159 không giao diện)

- `node scripts/test.mjs` qua hết 20 bài; `node scripts/ui-check.mjs` qua hết 24 bước. Không phải sửa gì.
- Thử riêng lời gợi ý bằng một kịch bản tạm (không để trong repo): im lúc đi vắng, hiện khi quay lại, nằm gọn một dòng ở cả sáng và tối, bấm **Bật thông báo** thì bật cả ba loại, sau đó app gửi "Có lỗi" và "Xong". Console không có lỗi.
- **Giả lập:** quyền, `Notification` và việc rời cửa sổ. Thông báo thật của Windows chưa thấy.

## Chờ chủ dự án

Hai bước phải có người bấm, vì bảng hỏi quyền và thông báo nằm ngoài trang:

1. **Bấm vào thông báo:** ở `http://localhost:5194/?mock`, bấm **Tài liệu**, chọn **Không thư mục** nếu được hỏi, sang app khác khoảng 20 giây, rồi bấm vào thông báo "Xong". Chrome phải ra trước và về đúng card. Địa chỉ này đang bật cả ba loại, không cần bật lại.
2. **Ca Chặn:** ở `http://127.0.0.1:5194/?mock`, bấm **Sửa nhiều file**, chọn **Không thư mục**, sang app khác khoảng 15 giây rồi quay lại. Bấm **Bật thông báo**, rồi **Chặn** ở bảng hỏi của Chrome. Phải thấy "Trình duyệt đang chặn thông báo." kèm nút **Xem cách mở**.

**Chạy lại server thử:** ở thư mục dự án trên `main`, chạy `python3 scripts/serve.py 5194`; tắt bằng `Ctrl + C`. Phải đúng cổng 5194, vì quyền của Chrome gắn theo địa chỉ. Tab nào mở từ lần thử trước thì tải lại.

**Quyền đang có trong Chrome:** `localhost:5194` được cấp quyền thông báo; `127.0.0.1:5194` chưa cấp cũng chưa chặn. Muốn gỡ thì bấm biểu tượng cạnh địa chỉ trang.
