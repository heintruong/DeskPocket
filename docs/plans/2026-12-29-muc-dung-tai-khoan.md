# Mức dùng của từng tài khoản trên tab

**Trạng thái:** đã duyệt 29/12, đồng ý cả hai đề xuất bên dưới (duyệt qua phiên điều phối, trích lời chủ dự án: "plan bạn thấy ổn thì triển khai"), và làm xong cùng ngày. Kết quả ở cuối file. Mục L3 trong danh sách cải thiện `docs/CAI-THIEN.md`. Làm trên nhánh `worktree-l3-muc-dung`, chưa gộp.

## Cần chủ dự án xem khi duyệt

1. **Tab hiện gì?** Đề xuất: một vòng mảnh quanh chấm màu của tab, đầy dần theo mức dùng. Từ 75% mới có thêm con số. Hết thì ghi "hết tới 19:20". Cách khác là luôn hiện con số: rõ hơn, nhưng tab dài ra và lúc nào cũng nhắc tới giới hạn.
2. **Dùng một hàm SDK còn thử nghiệm được không?** Đề xuất: **được**. Đó là cách duy nhất có khai báo kiểu để hỏi phần trăm mà không tốn lượt. Anthropic ghi rõ nó có thể đổi hoặc bị bỏ. Bản SDK trong repo được ghim cứng nên nó chỉ đổi khi mình tự nâng bản, và có một bài test báo ngay lúc đó. Mất hàm thì vòng không có phần trăm, mọi thứ khác vẫn chạy; "đã hết" vẫn hiện khi Claude từ chối và tự gỡ khi Claude cho chạy lại.

Plan bên dưới viết theo đề xuất. Đồng ý cả hai thì chỉ cần nói "duyệt".

## Mục tiêu

Giới hạn gói là điều người dùng Claude Code than nhiều nhất. Mỗi tab là một tài khoản, nên mỗi tab phải cho biết tài khoản đó đã dùng tới đâu, và khi hết thì bao giờ đặt lại.

Hôm nay chỉ biết khi đã chạm giới hạn: card báo lỗi, và một câu nằm trong chú thích của chấm kết nối. Tải lại trang là câu đó mất.

**Xong là khi:** mở DeskPocket, chưa hỏi câu nào, tab đã đăng nhập bằng gói Claude đã cho thấy mức dùng; bấm vào tab đang mở thì thấy đủ khung 5 giờ, khung tuần và giờ đặt lại.

**Không làm ở bản này:**

- Gợi ý hay giúp chuyển sang tab khác, so sánh các tab, xếp tab theo mức còn lại, tự chạy lại khi hết giới hạn.
- Thông báo hệ thống hay âm báo về giới hạn.
- Tiền, tín dụng mua thêm (usage credits), thống kê theo ngày hay theo card.
- Hỏi định kỳ khi không ai làm gì.

## Người dùng thấy gì

### Trên tab

| Tình trạng | Tab trông ra sao | Rê chuột, trình đọc màn hình |
|---|---|---|
| Chưa có số, chưa đăng nhập, hoặc tài khoản không có giới hạn gói | Như hôm nay, không vòng, không dấu hỏi | Như hôm nay |
| Dưới 75% | Vòng mảnh quanh chấm, đầy theo mức dùng | "5 giờ: 42%, đặt lại 19:20. Tuần: 61%, đặt lại 07:00 31/12." |
| Từ 75% | Thêm con số nhỏ màu `muted` sau tên: "82%" | Như trên |
| Đã hết | Vòng đầy, chấm nhạt đi, chữ nhỏ "hết tới 19:20" (khác ngày và còn từ 12 giờ: "hết tới 31/12") | "5 giờ: đã dùng hết, đặt lại 19:20." rồi các khung còn lại |

- Vòng lấy khung **đầy hơn** trong hai khung 5 giờ và tuần. Giới hạn riêng của một model không tính vào vòng: hết phần Opus thì tài khoản vẫn dùng được model khác.
- Vòng dùng màu của chính tài khoản (`--ct`) trên nền `hair`, ở mọi mức. Không chuyển vàng hay đỏ: `butter` là "Chờ bạn", `rose` là "Lỗi" (DESIGN mục 4), và hàng tab không nên thành đèn báo động. Vòng đứng yên, không nhấp nháy.
- Vòng nằm trong khoảng hở sẵn quanh chấm nên tab không rộng thêm. Số việc Cần bạn, chấm đang chạy và bánh răng giữ nguyên chỗ.

### Trong trang Tài khoản

Bấm tab đang mở thì ra trang này như hôm nay. Thêm mục **Mức dùng** ngay dưới Kết nối:

- Mỗi khung một dòng: tên ("5 giờ", "Tuần", "Tuần, riêng Opus"), thanh mảnh, phần trăm, "Đặt lại lúc 19:20".
- Dòng cuối: "Đo lúc 14:05, tính cả phần dùng ngoài DeskPocket."
- Chưa có số: "Chưa có số. Hỏi Claude một câu, hoặc bấm Kiểm tra lại." Nút **Kiểm tra lại** đang có sẽ hỏi luôn mức dùng.
- Tài khoản dùng API key hay không có giới hạn gói: "Claude không báo giới hạn gói cho tài khoản này."
- Chưa đăng nhập: ẩn cả mục.

### Card

- **Gần hết:** card không đổi gì.
- **Đã hết:** card đang chạy vẫn chạy tới khi Claude từ chối. Lúc đó card thành Lỗi với câu và nút **Thử lại** như hôm nay. Card khác, tab khác không bị đụng.
- Câu báo thêm ngày khi giờ đặt lại không phải hôm nay: "Chạm giới hạn dùng Claude. Thử lại sau 07:00 ngày 31/12." Hôm nay câu này chỉ có giờ, nên sai nghĩa với giới hạn tuần.
- **Không khóa ô gửi** khi tab ghi "hết": số đo có thể chậm hơn thực tế, và tài khoản có tín dụng mua thêm thì vẫn chạy được. Claude là bên quyết định.
- Claude đã trả lời trọn vẹn thì card là Xong, kể cả khi trong lượt có tin "bị từ chối". Hôm nay daemon coi đó là lỗi và bỏ câu trả lời.

### Số cũ

- Trong một khung, mức dùng chỉ tăng (suy ra, chưa thấy tài liệu nói). Vậy số cũ là mức **tối thiểu** và vẫn dùng được tới giờ đặt lại.
- Qua giờ đặt lại thì khung đó hết hiệu lực: vòng, số, chữ "hết" tự biến mất, không đoán là 0%. Trang xem lại mỗi phút.
- Khung không có giờ đặt lại: hết hiệu lực sau 1 giờ kể từ lúc đo.

### Lời văn

Chỉ nói sự thật về tài khoản của chính tab đó: đã dùng bao nhiêu, đặt lại lúc nào. Không có câu nào nhắc tab khác, tài khoản khác, "còn trống", "chuyển sang", hay nâng gói.

## Dữ liệu lấy từ đâu

Đã kiểm trên SDK 0.3.355 (bản trong `daemon/package.json`), macOS, ngày 29/12.

| Điều cần biết | Trả lời | Căn cứ |
|---|---|---|
| `rate_limit_info` có gì | `status` (`allowed`, `allowed_warning`, `rejected`), và tùy lúc: `resetsAt` (giây), `rateLimitType`, `utilization`, các trường `overage…`, `errorCode`… | `sdk.d.ts`; [tài liệu TypeScript](https://code.claude.com/docs/en/agent-sdk/typescript) liệt kê ít hơn |
| Có phần trăm không | Có trường `utilization` nhưng tùy lúc. Các fixture thật trong repo và một lượt Haiku hôm nay đều không có nó ở cấp ngoài | Đọc fixture, chạy thật |
| Đơn vị | Ở event là 0–1 (tài liệu bản Python; tài liệu TypeScript không nói). Ở hàm hỏi riêng là 0–100 | Tài liệu, `sdk.d.ts` |
| Có phân biệt 5 giờ và tuần không | Có: `five_hour`, `seven_day`, `seven_day_opus`, `seven_day_sonnet`… | `sdk.d.ts` |
| Hỏi riêng được không | **Được**, không gửi câu nào, không tốn lượt: `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({skipBehaviors: true})`. Trả từng khung với `utilization` và `resets_at` | `sdk.d.ts`, chạy thật: 0,4–1 giây |
| Chưa đăng nhập, hoặc dùng API key | Trả ngay `rate_limits_available: false`, `rate_limits: null` | Chạy thật với thư mục cấu hình tạm và khóa giả |
| Hỏi được ngay sau một lượt không | Được, trên chính tiến trình của lượt đó | Chạy thật với Haiku |

Event hôm nay còn mang `unifiedWindows` có đủ hai khung, nhưng cả `sdk.d.ts` lẫn tài liệu đều không nhắc tới, nên **không dùng**. Nếu sau này mất hàm hỏi riêng thì đây là đường dự phòng đáng xem.

**Chưa biết, không đoán:**

- `status` là gì khi tài khoản đang chạy bằng tín dụng mua thêm. Nếu là `allowed` thì chữ "hết" bị gỡ ở đầu lượt rồi có thể hiện lại sau lần đo.
- `seven_day_overage_included` là khung của cả tài khoản hay của vài model: `sdk.d.ts` chỉ nêu tên, và chỗ gần nhất (`model_scoped`) nhắc "overage-included-models allowlist" mà không nói hai thứ là một. Tạm ghi là `other`, nên tab hiện "hết"; chạy được bằng model khác thì chữ đó tự gỡ.
- Hỏi mức dùng dày quá thì có bị chặn không. Vì vậy có giãn cách 60 giây.
- Hàm hỏi riêng trả gì đúng lúc đã chạm giới hạn. Chưa gặp `rejected` thật, và không cố chạy cho tới đó.

## Cách làm

**Daemon hỏi khi nào:**

1. Lúc `probeAccount` hỏi tài khoản: daemon khởi động, trang nối vào sau hơn một giờ, đăng nhập xong, bấm Kiểm tra lại. Email, gói, model được gửi **trước**; mức dùng về sau, chờ tối đa 8 giây rồi thôi, nên màn hình đăng nhập không chậm đi.
2. Sau mỗi lượt, cùng lúc với `getContextUsage` và chung mức chờ 5 giây đang có. Mỗi tài khoản cách nhau ít nhất 60 giây.
3. Khi có `rate_limit_event` `rejected`: ghi ngay khung đó là đã hết. Khi có `allowed` hay `allowed_warning`: gỡ ngay các khung đang ghi hết của cả tài khoản, vì lần đo sau có thể còn cách 60 giây, hoặc không bao giờ tới nếu SDK mất hàm.

**Đường đi của dữ liệu:** mỗi phần tử của `accounts` có thêm `limits`:

```js
limits: null                       // chưa biết
limits: { at, windows: [] }        // đã hỏi, Claude không báo giới hạn gói
limits: { at, windows: [{ kind: 'five_hour'|'seven_day'|'model'|'other', name: string|null, used: 0…100, resets: ms|null, hit: boolean }] }
```

- Daemon chỉ gửi mã và số. Lời, ngưỡng 75% và cách viết giờ nằm ở giao diện.
- `accounts` đã được gửi lại ở mỗi lần nối, và chỉ gửi khi có đổi, nên tải lại trang không mất số.
- **Bỏ tin `status`** và phần nhớ giới hạn trong `src/bridge.js`: tin này đang đưa nguyên dạng của SDK ra giao diện, hai trường kia luôn `null`, và `limits` mới thay hẳn nó. Không tăng `VERSION`: trang và daemon lệch bản thì chỉ không thấy vòng, không rơi dữ liệu.
- `limits` chỉ nằm trong RAM, không ghi ra đĩa, không ghi log.

**File:**

| File | Đổi gì |
|---|---|
| `daemon/limits.js` (mới) | Ba hàm thuần `fromUsage`, `rated`, `measured` theo bảng dưới. Tên hàm thử nghiệm của SDK chỉ xuất hiện ở đây |
| `daemon/sessions.js`, `daemon/translate.js`, `daemon/accounts.js` | Hỏi ở hai chỗ trên, giữ `limits` theo tài khoản, bỏ `limitState`; câu báo có ngày |
| `src/wire.js`, `src/bridge.js` | `accounts` có `limits`, bỏ `status` |
| `src/desks.js` | `usageOf`, `clock` (thuần), vòng và chữ trong `tabsHtml`, mục Mức dùng, `notice` đọc dạng mới |
| `src/panel.js` | Mục Mức dùng được cập nhật riêng, không dựng lại cả trang: menu Model đang mở không được đóng lại chỉ vì một lượt vừa xong |
| `src/app.js`, `index.html` | Vẽ lại hàng tab mỗi phút; CSS của vòng và thanh, chỉ dùng token có sẵn |
| `src/mock.js` | Dữ liệu mẫu, mục dưới |
| `docs/` | ARCHITECTURE mục 5 và 6, UI-SPEC mục 4 và 6, DESIGN mục 7; hai README nếu có dòng liệt kê tính năng |

### Bảng `fromUsage(u, now)`

`u` là kết quả của hàm hỏi riêng. Trả `null` nghĩa là không biết thêm gì, giữ số cũ.

| # | Đầu vào | Kết quả |
|---|---|---|
| 1 | `five_hour` 11, `seven_day` 20, đủ `resets_at` | `at: now`, hai khung đúng thứ tự, `resets` đổi ra ms, `hit: false` |
| 2 | `rate_limits_available: false`, `rate_limits: null` | `windows: []` |
| 3 | `rate_limits_available: true`, `rate_limits: null` (không lấy được) | `null` |
| 4 | `undefined`, `null`, chuỗi, `{}` | `null` |
| 5 | `five_hour: null`, `seven_day` 20 | chỉ khung tuần |
| 6 | `utilization` là `null`, `NaN` hoặc chữ | bỏ khung đó |
| 7 | `utilization: 100`, `utilization_precise: 99.8` | `used: 100`, `hit: true` |
| 8 | `utilization` 130 · −5 | 100 và `hit: true` · 0 |
| 9 | `resets_at` là `null` hoặc chữ không phải ngày | `resets: null`, khung vẫn giữ |
| 10 | `seven_day_opus` 40 | `kind: 'model'`, `name: 'Opus'` |
| 11 | `seven_day_opus` 40 và `model_scoped` có "Opus" 41 | một dòng Opus, 41 |
| 12 | `model_scoped` có `display_name` trống hoặc không phải chuỗi · dài 200 ký tự · 20 dòng | bỏ dòng · cắt còn 40 ký tự · giữ 8 dòng đầu |
| 13 | Có `extra_usage`, `seven_day_oauth_apps` và khóa lạ | bỏ qua |

### Bảng `rated(old, info, now)`

`info` là `rate_limit_info`.

| # | Đầu vào | Kết quả |
|---|---|---|
| 1 | `old: null`, `rejected`, `five_hour`, `resetsAt` | một khung 5 giờ, `used: 100`, `hit: true`, `resets` đổi từ giây ra ms |
| 2 | `old` có 5 giờ 80 và tuần 20, `rejected` `five_hour` | 5 giờ thành đã hết, tuần giữ nguyên |
| 3 | `rejected` `seven_day_opus` | khung `model` "Opus" đã hết |
| 4 | `rejected`, `rateLimitType` thiếu, lạ, `overage` hoặc `seven_day_overage_included` | khung `other` đã hết |
| 5 | `rejected` `five_hour`, thiếu `resetsAt` | giữ `resets` cũ của khung đó, không có thì `null` |
| 6 | `allowed`, `allowed_warning`, `old` có khung cả tài khoản đã hết (kể cả `other`) | bỏ mọi khung đó, `at` giữ nguyên; không còn khung nào thì `null` (chưa biết) |
| 6b | `allowed`, `allowed_warning`, chỉ khung của một model đã hết | giữ, trừ khi tin nói đúng khung đó |
| 6c | `allowed`, `allowed_warning`, không khung nào hết | trả đúng `old` |
| 7 | `info` là `null` hoặc `{}` | trả đúng `old` |

### Bảng `measured(old, l)`

Kết quả đo `l` thay cho `old`. Hàm hỏi riêng không bao giờ nói về khung `other`.

| # | Đầu vào | Kết quả |
|---|---|---|
| 1 | `old` không có khung `other` đang hết | `l` |
| 2 | `other` đang hết, chưa tới giờ đặt lại | `l` thêm khung đó |
| 3 | `other` đang hết, đã tới giờ đặt lại | `l` |
| 4 | `other` đang hết, không có giờ đặt lại, ghi cách đây dưới 1 giờ | `l` thêm khung đó, `at` giữ của `old` để đo lại không gia hạn cho nó |
| 5 | Như 4, đã 1 giờ | `l` |

### Bảng hành vi của daemon (với `query` giả)

| # | Tình huống | Kết quả |
|---|---|---|
| 1 | Hỏi tài khoản, mức dùng về chậm | `accounts` có email trước, rồi `accounts` có `limits` |
| 2 | Mức dùng không bao giờ về | sau 8 giây thì thôi, tiến trình đóng, `auth` vẫn đúng |
| 3 | SDK không có hàm hỏi mức dùng | `limits: null`, không lỗi |
| 4 | Hàm ném lỗi khi đã có số cũ | giữ số cũ |
| 5 | Lượt xong | hỏi một lần; card Xong trước khi có số |
| 6 | Hai lượt xong cách nhau dưới 60 giây | chỉ hỏi một lần |
| 7 | Hỏi sau lượt bị treo | tối đa 5 giây thì nhả thư mục và chỗ chạy |
| 8 | Lượt bị Dừng | không hỏi |
| 9 | Hỏi lại thấy email khác | xóa số của tài khoản cũ |
| 10 | Tab đóng trong lúc chờ | không gửi gì về tab đó |
| 11 | Hai tab, một tab bị từ chối | chỉ `limits` của tab đó đổi |
| 12 | Event `rejected`, `result` lỗi | card Lỗi, `limits` có khung đã hết |
| 13 | Event `rejected`, `result` thành công | card Xong, có câu trả lời |
| 13b | Event `rejected` kèm lỗi của Claude (`billing_error`…), `result` ghi thành công | card Lỗi |
| 13c | Bị từ chối, lượt sau `allowed`; SDK mất hàm, hàm luôn lỗi, hoặc chưa đủ 60 giây | "hết" được gỡ, `accounts` gửi đúng một lần |
| 13d | Bị từ chối, không rõ khung | vẫn là hết sau lần đo cuối lượt, dù đo lại ngay hay chưa |
| 14 | Trang nối lại | `welcome` mang đủ `limits` |
| 15 | Bản SDK đang cài | còn đúng tên hàm thử nghiệm; mất thì test đỏ khi nâng bản |

### Bảng câu báo trên card

| # | `resetsAt` | Câu |
|---|---|---|
| 1 | 19:20 hôm nay | "… Thử lại sau 19:20." |
| 2 | 07:00 ngày 31/12, hôm nay 29/12 | "… Thử lại sau 07:00 ngày 31/12." |
| 3 | không có | "… Thử lại sau." |

### Bảng `usageOf(limits, now)`

Trả `{level: null|'ok'|'near'|'full', used, until, rows}`. `until` là ms hoặc `null`.

| # | Đầu vào | Kết quả |
|---|---|---|
| 1 | `null`, `undefined`, `windows: []`, `windows` không phải mảng | `level: null`, không dòng nào, không ném lỗi |
| 2 | 5 giờ 42, tuần 61 | `ok`, `used: 61`, hai dòng |
| 3 | 5 giờ 74 · 75 | `ok` · `near` |
| 4 | 5 giờ đã hết, tuần 61 | `full`, `until` là giờ đặt lại của khung 5 giờ |
| 5 | Cả hai đã hết | `full`, `until` là giờ **muộn hơn** |
| 6 | 5 giờ đã hết nhưng đã qua giờ đặt lại, tuần 61 | `ok`, `used: 61`, chỉ còn dòng tuần |
| 7 | `now` đúng bằng giờ đặt lại | khung đó hết hiệu lực |
| 8 | Không có giờ đặt lại, đo cách đây 59 phút · 60 phút | còn tính · hết hiệu lực |
| 9 | Opus đã hết, 5 giờ 20 | `ok`, `used: 20`, dòng Opus ghi đã hết |
| 10 | Chỉ có khung `other` đã hết | `full` |
| 11 | Đã hết, không có giờ đặt lại | `full`, `until: null`, tab ghi "hết" |

`clock(ms, now)`: cùng ngày "19:20"; khác ngày "07:00 31/12"; trên tab, khác ngày và còn từ 12 giờ thì chỉ ghi "31/12", còn lại thì chỉ ghi giờ. Tên model là dữ liệu ngoài nên phải escape.

### Bản mock (`?mock`)

Ba tài khoản mẫu cho đủ mọi tình trạng, không cần thêm kịch bản. Giờ đặt lại tính từ lúc mở trang.

| Tab | Số mẫu | Để xem |
|---|---|---|
| Cá nhân | 5 giờ 42%, tuần 61%, riêng Opus 30% | bình thường |
| Worker | chưa đăng nhập: không có số; đăng nhập giả xong thì 5 giờ 82% | chưa có số, rồi gần hết |
| Personal (mở bằng `+`) | 5 giờ đã hết, đặt lại sau 2 giờ | đã hết |

## Lựa chọn mình tự quyết, chủ dự án xem lại khi duyệt

1. Chi tiết nằm trong trang Tài khoản và lời khi rê chuột, không thêm ô bật ra mới.
2. Ngưỡng "gần hết" là 75%. Máy chủ Anthropic cũng trả mốc cảnh báo 75 trong lần thử, nhưng trường đó không có tài liệu nên ghi thành hằng số của mình.
3. Không hỏi định kỳ. Mỗi lần hỏi ngoài lượt là một tiến trình Claude Code cho mỗi tab, mà máy đồng nghiệp chỉ có 16 GB RAM. Đổi lại, tab để không lâu có thể thấp hơn thực tế nếu bạn dùng tài khoản đó ở chỗ khác; "Đo lúc" nói rõ điều này.
4. Mất kết nối thì giữ số, vì tab cũng được giữ.

## Kiểm tra

- `node scripts/test.mjs` trên macOS và Windows. Test mới: `daemon/test/limits.test.mjs`; thêm ca vào `accounts`, `sessions`, `translate`, `desks-test`, `bridge-test`.
- **Test bị thay, không bị nới:** các ca về tin `status` trong `translate.test.mjs`, `bridge-test.mjs`, `wire-test.mjs` chuyển sang kiểm `limits` trong `accounts`. Ca "mất kết nối thì xóa giới hạn" đổi thành "giữ" theo lựa chọn 4.
- Mock trong trình duyệt tích hợp, sáng và tối, console không lỗi: ba tab mẫu ở trên, 8 tab, tên dài, giảm chuyển động, đọc bằng nhãn; mở menu Model ở trang Tài khoản trong lúc một card xong.
- Daemon thật với Haiku: số có ngay khi mở, đổi sau một lượt, còn đó sau khi tải lại trang; đối chiếu với `/usage` trong Claude Code.
- Windows: hỏi mức dùng thật một lần trên Dev PC, và ảnh từ `scripts/ui-check.mjs`.
- **Sẽ không kiểm được:** chạm giới hạn thật, và tài khoản có tín dụng mua thêm. Hai ca này chỉ có `query` giả.

Làm trong một phiên, hai bước: daemon và hợp đồng trước, giao diện và mock sau.

## Kết quả (29/12)

**Đã kiểm:**

- `node scripts/test.mjs` qua hết 20 bài trên macOS và Windows. Mỗi dòng của các bảng ở trên có ca test: `daemon/test/limits.test.mjs`, `translate.test.mjs`, `scripts/desks-test.mjs`, `bridge-test.mjs`. Có bài báo ngay nếu bản SDK đang cài không còn hàm hỏi mức dùng, bài giữ tên hàm đó chỉ nằm trong `daemon/limits.js`, và bài chặn các từ kiểu "tab khác", "chuyển", "còn trống" trong lời của tab và mục Mức dùng.
- Mock, trình duyệt tích hợp, console sạch: ba tab mẫu, đăng nhập giả, mở và đóng trang Tài khoản. Ảnh sáng và tối của bốn tình trạng, của 8 tab tên dài và của mục Mức dùng: đã xem.
- Daemon thật với Haiku trên macOS (bàn lưu ở thư mục tạm): số có ngay khi mở, khớp `/usage` của Claude Code cả phần trăm lẫn giờ đặt lại; xong một lượt thì "Đo lúc" đổi mà ô chọn Model đang được chọn không bị dựng lại; tải lại trang số vẫn còn.
- Windows (Dev PC): hỏi mức dùng thật một lần, có số sau 1,4 giây; `node scripts/ui-check.mjs` qua hết 15 bước, thấy vòng trong ảnh.

**Khác với plan lúc duyệt:** trên tab, giờ đặt lại còn dưới 12 giờ thì ghi giờ dù đã sang ngày khác. Plan ghi ngày mỗi khi khác ngày, nên 22:38 mà hai tiếng nữa đặt lại thì tab ghi "hết tới 30/12", đọc như phải chờ cả ngày.

**Sửa sau review độc lập (29/12):** "đã hết" tự gỡ khi Claude cho chạy lại; khung không rõ tên không bị lần đo cuối lượt xóa mất; lỗi kèm tin bị từ chối luôn là Lỗi; trang không nhờ hỏi lại đăng nhập sau mỗi lần đo; giờ trên tab không đọc nhầm thành giờ đã qua; tab không rộng thêm vì vòng; bài chặn lời gợi ý quét thêm thông báo kết nối, cả trang Tài khoản và câu lỗi trên card. Câu báo hai tab trùng email không còn mời mở instance khác, mà nói hai tab dùng chung một giới hạn (chủ dự án đồng ý 30/12).

**Chưa kiểm được:** chạm giới hạn thật, và tài khoản có tín dụng mua thêm; hai ca này chỉ có `query` giả. Chưa nghe bằng trình đọc màn hình, mới xem nhãn.

**Giới hạn đã biết:**

- Lượt xong trong vòng 60 giây sau lần hỏi trước thì số chưa đổi, tới lượt sau mới đo lại; "Đo lúc" cho biết điều đó.
- Nhiều tab hoặc cửa sổ hẹp thì hàng tab cuộn ngang như trước, nên chữ "hết tới…" của tab cuối có thể nằm ngoài khung nhìn.
