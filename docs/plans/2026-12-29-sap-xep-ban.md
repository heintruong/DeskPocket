# Nút sắp xếp lại bàn

**Trạng thái:** đã duyệt 29/12 (chủ dự án: "Duyệt, làm đi") và làm xong cùng ngày. Kết quả ở cuối file. Làm trên nhánh `tim-kiem-va-nhom` (PR #8), vì dùng lại `tidy` và khung của nhánh đó.

## Mục tiêu

Lời chủ dự án (29/12): "thêm nút sắp xếp lại bàn, click vào confirm thì sắp xếp lại bàn theo một tiêu chuẩn, tên hoặc thời gian tạo".

Khung đã có "Xếp theo tên" cho các việc bên trong nó. Cả bàn thì chưa: bàn bừa ra là phải kéo tay từng card.

**Xong là khi:** bấm một nút, chọn tiêu chuẩn, xác nhận, là mọi thứ trên bàn đang xem đứng thành lưới gọn theo tiêu chuẩn đó, và lỡ tay thì hoàn tác được.

**Không làm ở bản này:**

- Luôn tự sắp xếp: đây là một lần bấm, sau đó kéo tự do.
- Sắp theo trạng thái, thư mục hay tiêu chuẩn khác.
- Sắp lại bên trong khung: khung đã có "Xếp theo tên" của nó.
- Hoàn tác sau khi thông báo đã tắt.

## Người dùng thấy gì

1. **Nút:** trong cụm thu phóng ở góc dưới trái, cạnh "Vừa màn hình". Bàn có dưới hai thứ để xếp thì nút mờ.
2. **Bấm nút** thì một ô nhỏ hiện ngay trên nó:
   - Tên ô: "Sắp xếp lại bàn".
   - Hai nút liền nhau, chọn một: **Theo tên** · **Theo thời gian tạo**. Lần sau mở lại vẫn là lựa chọn lần trước.
   - Một dòng nói rõ hậu quả: "Việc, khung và ghi chú trên bàn này sẽ xếp thành lưới. Chỗ bạn tự đặt sẽ đổi."
   - Nút **Sắp xếp** và **Thôi**. `Esc` hoặc bấm ra ngoài là thôi.
3. **Bấm Sắp xếp:**
   - Mỗi **việc** (card đầu cùng mọi card con) là một khối. *(Sửa 2/1/2027: trước đây giữ nguyên hình nhánh, nên card con đã kéo đi thì sắp xếp lại không thấy gì đổi. Nay card con về lại cạnh card cha.)* Mỗi **khung** là một khối: khung mở tính cả hộp của nó, khung gập tính xấp; card trong khung giữ nguyên chỗ so với nhau.
   - Các khối xếp thành lưới, bắt đầu từ góc trên trái của những thứ đang có trên bàn.
   - **Theo tên:** A tới Z theo tên card đầu hoặc tên khung, "Việc 2" trước "Việc 10".
   - **Theo thời gian tạo:** cũ trước, mới sau. Khung tính theo việc cũ nhất của nó.
   - **Ghi chú** đứng sau cùng, giữ thứ tự đang có.
   - Camera thu về vừa cả bàn. Việc đang chạy vẫn chạy.
4. **Hoàn tác:** thông báo "Đã sắp xếp lại bàn" kèm nút **Hoàn tác**, hiện 8 giây như lúc cất card. Hoàn tác đưa mọi thứ và camera về đúng chỗ cũ.
5. Chỉ bàn đang xem. Mở lại DeskPocket thì bàn vẫn như vừa xếp.

## Cách làm

- **Thời gian tạo:** card không ghi giờ tạo. Daemon đánh số card tăng dần (`d1`, `d2`…, hoặc `<tab>-d1`), kể cả card mở lại từ "Đã đóng" vẫn giữ số cũ, nên thứ tự tạo lấy từ số đó. Không thêm trường nào vào card, không đụng daemon.
- **Tính toán thuần** trong `src/layout.js`, có test theo bảng dưới:
  - `tidy(blocks, gap, by)` nhận thêm `by`: `'name'` (như hiện nay) hoặc `'made'`. Khối có `last: true` (ghi chú) luôn đứng sau cùng.
  - `madeOf(id)`: số thứ tự tạo lấy từ id card.
- **Giao diện:** `src/app.js` gom các khối, gọi `tidy`, dời card bằng đúng hàm đang dời việc trong khung; ô chọn dùng lại kiểu nút liền nhau của ô tìm và `toast` có Hoàn tác. Chỉ dùng token có sẵn.
- `desk` API và backend không đổi.

### Bảng `madeOf(id)`

| # | `id` | Kết quả |
|---|---|---|
| 1 | `'d12'` | `12` |
| 2 | `'claude-work-d7'` | `7` |
| 3 | `'c5'` (card của mock) | `5` |
| 4 | `'guide-0'`, `''`, `undefined` | `Infinity` |

### Bảng `tidy(blocks, gap, by)`: phần thêm

Tám ca cũ của `tidy(blocks, gap)` giữ nguyên (không truyền `by` là theo tên).

| # | Đầu vào | Kết quả |
|---|---|---|
| 9 | `by: 'made'`, ba khối `n` = 3, 1, 2 | thứ tự 1, 2, 3 |
| 10 | `by: 'made'`, hai khối cùng `n` | giữ thứ tự vào |
| 11 | `by: 'made'`, một khối không có `n` | đứng sau các khối có `n` |
| 12 | `by: 'made'`, tên "b" có `n` 1, tên "a" có `n` 2 | "b" trước "a": không xét tên |
| 13 | `by: 'name'`, khối "a" có `last: true`, khối "z" không có | "z" trước "a" |
| 14 | `by: 'made'`, hai khối `last: true` | sau cùng, giữ thứ tự vào |
| 15 | `by` lạ (`'x'`) | như `'name'` |

## Lựa chọn mình tự quyết, chủ dự án xem lại khi duyệt

1. Nút nằm trong cụm thu phóng, cạnh "Vừa màn hình".
2. "Confirm" là nút Sắp xếp trong ô chọn tiêu chuẩn, không phải một hộp hỏi riêng; thêm Hoàn tác 8 giây.
3. Thời gian tạo xếp cũ trước, mới sau.
4. Khung là một khối, bên trong không đổi; ghi chú đứng sau cùng.
5. Làm chung PR #8, không tách nhánh.

## Kiểm tra

- `node scripts/test.mjs` trên macOS và Windows.
- Trình duyệt tích hợp, sáng và tối, console không lỗi: bàn có việc rời, khung mở, khung gập, ghi chú; xếp theo tên, theo thời gian tạo, Hoàn tác, tải lại trang với daemon.
- Thêm bước sắp xếp và hoàn tác vào `scripts/ui-check.mjs` rồi chạy trên Dev PC.

Việc nhỏ, một giai đoạn: phiên chính tự làm.

## Kết quả (29/12)

**Đã kiểm:**

- `node scripts/test.mjs` qua hết 19 bài trên macOS và Windows; bảng `madeOf` và bảy ca thêm của `tidy` nằm trong `scripts/layout-test.mjs`.
- Mock, trình duyệt tích hợp, sáng và tối, console sạch: bàn "Bàn có khung" (một khung mở, một khung gập, hai việc rời) xếp theo tên, xếp theo thời gian tạo, Hoàn tác về đúng chỗ cũ, ô chọn nhớ lựa chọn lần trước.
- Windows: `node scripts/ui-check.mjs` trên Dev PC qua hết 15 bước, gồm hai bước mới (sắp xếp theo thời gian tạo với một khung và một ghi chú, Hoàn tác); đã xem ảnh.

**Chưa kiểm:** tải lại trang và khởi động lại daemon sau khi sắp xếp (vị trí đi qua đúng đường lưu bố cục đang có, nhưng chưa thử riêng); bàn rất nhiều card; card đang chạy dài ra ngay sau khi sắp xếp.

**Khác plan:** không có.
