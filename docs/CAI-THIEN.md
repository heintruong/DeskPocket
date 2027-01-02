# Danh sách cải thiện

Những việc có thể làm để DeskPocket hữu ích và khác biệt hơn, xếp từ nhỏ tới lớn. Danh sách lấy từ cuộc nghiên cứu ngày 29/12 về điểm mạnh của DeskPocket và những điều người dùng Claude Code đang than phiền.

**Cập nhật lần cuối:** 1/1/2027. Dọn sau phát hành: bản thử lưới nền không gộp (chỉ giữ số đo), các nhánh đã gộp và nhánh dự phòng ở máy chủ dự án đã xóa; không còn phiên phụ hay nhánh nào của đợt 30/12 đang mở. Phát hành `v0.3.0` ngày 31/12 (chủ dự án yêu cầu; kiểm trước phát hành: macOS 24 bài, Windows 24 bài với thư mục tạm tên đầy đủ, `ui-check` 120 bước trên cả hai máy, một vòng thử Haiku thật cho bản riêng, xóa bản riêng và chạy tiếp khi vắng trang; xem V26). Ngày 31/12: phiên "Daemon và tác vụ nền" gộp T3 (chạy tiếp khi vắng) và T4 (canh lượt treo) theo lời chủ dự án (`VERSION` 27, 28); sau đó nhánh L1 dọn bản riêng gộp `main` mới, đổi thành `VERSION` 29 và được gộp sau lượt review thứ sáu và một lượt cả bộ trên Windows. Đêm 30/12 chủ dự án thêm hai mục L7 (chạy ngầm, khay, giữ máy thức, logo thông báo) và L8 (thông báo đẩy cho điện thoại), bàn cùng L5 khi các việc đang chạy xong. Mọi việc của đợt 29–30/12 đã ở `main`: N1, N2, N3, L1 (giai đoạn 1, bước sandbox macOS, giai đoạn 2), L2 giai đoạn 1, L3, L4 (giai đoạn 1, 2, 3a, V10), V1 tới V3, V5 tới V10. Chiều 30/12: bốn bản sửa cuối của đợt và hai chỗ gỡ khi gộp qua một lượt review độc lập, ra bảy mục V16 tới V22; cả bảy đã sửa trên nhánh riêng, qua bốn lượt review nữa (lượt nào cũng còn tìm ra lỗi thật ở "Đưa về") rồi gộp vào `main` (commit gộp `74a9c64`, `VERSION` 25 theo bản điện thoại do phiên khác gộp). Test ở bản đã gộp: macOS 22 bài (daemon 823 ca qua), Windows 22 bài (daemon 746 ca qua, 57 bỏ qua). N3 đã đo lại trên Dev PC (V23). Chưa phát hành: bản nháp ghi chú phát hành cho bản kế tiếp ở [plans/2026-12-30-ghi-chu-phat-hanh.md](plans/2026-12-30-ghi-chu-phat-hanh.md), hướng dẫn cài đặt ([CAI-DAT.md](CAI-DAT.md) mục 5 và 6) đã thêm phần bản riêng và phần không quay về bản cũ. Chưa làm: T1, T2, L5, L6, V14, V15, V23 và các phần ghi "chờ chủ dự án" (V11 tới V13, V24, V25). Tối 30/12: nhánh bàn mượt (hai việc tối ưu của N3 và V21) đã qua review độc lập và gộp vào `main` (commit gộp `fa41bb1`; macOS 22 bài, daemon 823 ca qua; chưa chạy trên Windows, nhánh chỉ đụng giao diện và bài kiểm thuần); commit lưới nền là bản thử, không gộp (xem N3). T2 đã thử xong và chủ dự án chọn hướng (mục T2). Nhánh L4 luật cấm ở cài đặt riêng đã qua review độc lập, sửa bốn điểm, và gộp vào `main` (commit gộp `0b5b281`; macOS 22 bài, daemon 845 ca qua; ở đỉnh nhánh trước khi gộp Windows 21 bài, daemon 768 ca qua, 57 bỏ qua; bản đã gộp chưa chạy lại trên Windows). Nhánh T2 giữ phiên đã qua review độc lập, sửa tám mục, và gộp vào `main` (commit gộp `5adc8b8`; macOS 22 bài, daemon 857 ca qua; ở đỉnh nhánh trước khi gộp Windows daemon 779 ca qua, 58 bỏ qua; bản đã gộp chưa chạy lại trên Windows). Nhánh sửa V14 và V15 đã qua hai lượt review và gộp vào `main` rạng sáng 31/12 (macOS: 23 bài, daemon 857 ca qua, `ui-check` 116 bước; Windows ở đỉnh nhánh trước khi gộp T2: `ui-check` 116 bước, daemon 768 ca qua). Phần test daemon trên Dev PC mất 594 tới 645 giây, vượt trần 600 giây của `scripts/test.mjs`; chủ dự án chốt 31/12: nâng trần lên 1.200 giây, và cả bộ test trên Windows chỉ chạy một lần cho mỗi nhánh ngay trước khi gộp ([AGENTS.md](../AGENTS.md) mục 2).

## Cách dùng file này

- Đây là **danh sách gợi ý, chưa phải việc đã duyệt**. Muốn làm một mục thì vẫn theo [AGENTS.md](../AGENTS.md) mục 4: brainstorm, viết plan, chủ dự án duyệt, rồi mới code.
- Mỗi mục có một mã cố định (N1, T1, L1…). Không đánh số lại khi thêm hay bỏ mục, để plan và PR dẫn về đây bằng mã.
- Một mục đổi trạng thái thì sửa file này trong cùng lần thay đổi: thêm ngày, link plan và số PR.
- Mục làm xong vẫn ở lại, kèm phần còn thiếu nếu có.
- Khi nhiều phiên phụ cùng làm, chỉ phiên điều phối sửa file này; phiên phụ báo trạng thái trong tin kết thúc của nó.
- Khi gộp các nhánh của đợt 29/12: nhiều plan cùng sửa `src/wire.js` (số `VERSION`), `daemon/sessions.js`, `src/bridge.js`, `daemon/closed.js`. Gộp từng nhánh một; nhánh gộp sau phải gộp `main` mới vào trước và kiểm số `VERSION` bằng mắt, vì hai nhánh tăng cùng một số thì git không báo xung đột (29/12: L1, L2, L4 cùng đang ghi 17, `main` là 16).
- Chủ dự án giao quyền duyệt plan cho phiên điều phối (29/12: "plan bạn thấy ổn thì triển khai, nào bạn nghĩ cần tôi review thì hả đưa tôi review"). Plan đụng điểm chưa quyết, đổi quyết định đã chốt, hoặc mở thêm bề mặt bảo mật thì vẫn đưa chủ dự án xem.
- Plan của mục đang code nằm trên nhánh của mục đó, về `main` khi gộp; vì vậy các mục "Đang làm" ghi đường dẫn plan bằng chữ, chưa có link.
- Đêm 30/12 chủ dự án giao chạy nốt các việc đang làm khi họ vắng: gộp khi review và test ổn, test Windows qua Dev PC, sửa nếu có lỗi; push `main` khi mọi việc xong và test qua trên cả macOS lẫn Windows (không tạo tag, không phát hành). Điểm chỉ chủ dự án quyết được thì để riêng, ghi vào mục "Chờ chủ dự án" của plan tương ứng.
- Đợt 29/12 (chủ dự án chốt): mỗi mục một phiên phụ, viết plan ở thư mục `main`; plan được duyệt thì phiên đó code song song ở worktree và nhánh riêng, phiên điều phối review rồi gộp về `main`.
- Điểm nào thuộc "chưa quyết" (AGENTS.md mục 6) thì ghi rõ, và hỏi chủ dự án trước khi viết plan.

| Trạng thái | Nghĩa |
|---|---|
| Chưa làm | Chưa có plan |
| Chưa thử | Chỉ cần chạy thử để biết, chưa cần code |
| Đang viết plan | Chủ dự án đã giao, một phiên phụ đang brainstorm và viết plan |
| Có plan | Plan đã viết, đang chờ duyệt hoặc chờ tới lượt code |
| Đang làm | Plan đã duyệt, đang code |
| Xong | Đã gộp vào `main` |
| Không làm | Đã cân nhắc và quyết định bỏ |

## Tổng quan

| Mã | Gợi ý | Cỡ | Trạng thái |
|---|---|---|---|
| N1 | Tìm việc cũ trên bàn và trong kho "Đã đóng" | Nhỏ | Xong 30/12 |
| N2 | Gợi ý bật thông báo ngay lần đầu | Nhỏ | Xong 30/12; còn chờ chủ dự án bấm thử trên Chrome |
| N3 | Đo độ mượt khi bàn có 50–100 card | Nhỏ | Đo xong, sửa lỗi bàn không nghỉ, đo lại trên Dev PC (30/12). Chủ dự án chốt 30/12: làm hai việc tối ưu không đổi hình ảnh, lưới nền làm thử rồi xem ảnh. Hai việc tối ưu đã gộp 30/12 (`fa41bb1`); lưới nền đã thử và không gộp (trên Dev PC kéo dời chậm hơn 12 đến 29%, Mac không khác), mã bản thử đã bỏ 1/1, số đo giữ ở [plan](plans/2026-12-30-do-do-muot.md). V23 chờ số đo trên máy Windows có màn hình |
| N4 | Dọn bàn một nút | Nhỏ | Xong 29/12 |
| N5 | Mini map của bàn | Nhỏ (ước lượng) | Chưa làm; chủ dự án thêm 31/12, chưa bàn chi tiết |
| T1 | Gõ Telex trên Windows | Thử | Chưa thử |
| T2 | Card quá 30 ngày còn hỏi tiếp được không | Thử | Thử xong 30/12 trên macOS: không, nếu người dùng còn chạy Claude Code ở terminal. Chủ dự án chọn 30/12: daemon giữ phiên của card và ghi tài liệu; xong, gộp 30/12 (`5adc8b8`, [plan](plans/2026-12-30-giu-phien-30-ngay.md)) |
| T3 | Việc chạy tiếp khi không mở trang nào, xong thì máy báo | Vừa | Chủ dự án giao 30/12; xong 31/12 ([plan](plans/2026-12-31-chay-khi-vang.md)), qua review độc lập. Chưa thử với Claude thật; toast trên Windows và `notify-send` trên Linux chưa ai nhìn thấy |
| T4 | Canh lượt treo và lượt chạy quá dài | Vừa | Chủ dự án giao 30/12; xong 31/12 ([plan](plans/2026-12-31-canh-viec-treo.md)), qua review độc lập. Chưa thử với Claude thật. Còn lại: ô chỉnh ngưỡng trong Cài đặt; lệnh nền còn chạy thì vẫn giữ khóa thư mục và một chỗ chạy (có từ trước) |
| L1 | Việc song song trong cùng một repo | Lớn | Giai đoạn 1, bước sandbox macOS và giai đoạn 2 xong 30/12; giai đoạn 4 và 4b (xóa bản riêng từ Cài đặt) xong, gộp 31/12; giai đoạn 3 chưa duyệt |
| L2 | Đưa phiên đang chạy ở terminal lên bàn | Lớn | Giai đoạn 1 xong 30/12; giai đoạn 2 để sau |
| L3 | Hiện mức dùng của từng tài khoản trên tab | Lớn | Xong 30/12 |
| L4 | Lấp khoảng trống so với Claude Code | Lớn | Xong 30/12 (giai đoạn 1, 2, 3a và V10); luật cấm ở `settings.local.json` của dự án và `settings.json` của người dùng: gộp 30/12 (`0b5b281`, [plan](plans/2026-12-30-luat-cam-cai-dat-rieng.md)); hook cá nhân không làm |
| L5 | Cài đặt nhẹ hơn | Lớn | Đang làm: [plan](plans/2027-01-01-zip-kem-node-pwa.md), giai đoạn 1, 2 (Windows) và 3 (Linux, macOS) đã viết, thử trên cả ba hệ điều hành, chưa gộp. Kèm nút Gỡ DeskPocket ([plan](plans/2027-01-02-go-app.md)) và hướng dẫn cài có hình |
| L6 | Giao diện tiếng Anh | Lớn | Chưa làm |
| L7 | Chạy ngầm, biểu tượng khay, giữ máy thức, logo thông báo | Lớn | Chạy ngầm đã viết cùng L5 (không dùng khay, có nút Tắt, tự chạy khi đăng nhập máy); giữ máy thức và logo chưa làm |
| L8 | Thông báo đẩy cho điện thoại | Lớn | Chưa làm; nền đã có từ L5 (service worker, manifest, icon PNG) |
| L9 | Làm việc bằng giọng nói | Lớn | Tạm dừng 29/12 ở bước brainstorm, chưa có plan; [ghi chép và số đo](plans/2026-12-29-giong-noi.md) |
| L10 | Dân văn phòng dùng được ngay: thẻ xin quyền bằng tiếng người, "gõ là chạy", giấu phần kỹ thuật | Lớn | Có [plan](plans/2027-01-02-dan-van-phong.md), duyệt 2/1/2027. Bước 0 xong, lõi daemon xong trên nhánh `van-phong-loi-daemon`; giao diện chờ L5 giai đoạn 1 gộp. Nguồn ý tưởng: [docs/doi-thu/](doi-thu/README.md) |
| K1 | Thêm theme, kênh radio, bộ nhân vật | | Không làm lúc này |

## Nhỏ: rẻ, và làm dày đúng thông điệp chính

Thông điệp chính của sản phẩm là "biết việc nào cần bạn, và mỗi việc một chỗ". Các mục này làm cho điều đó đúng hơn mà không đụng điểm nào đang chờ quyết.

### N1. Tìm việc cũ trên bàn và trong kho "Đã đóng"

- **Vì sao:** tìm và mở lại phiên cũ là một trong những điều người dùng Claude Code than nhiều nhất. Người dùng app dạng canvas cũng hay than khó tìm đồ.
- **Trạng thái:** xong 29/12, [PR #8](https://github.com/heintruong/DeskPocket/pull/8), [plan](plans/2026-12-29-tim-kiem-va-khung.md). Mô tả ở [UI-SPEC.md](UI-SPEC.md) mục 4, dòng "Tìm card".
- **Tìm trong kho "Đã đóng":** xong, gộp vào `main` 30/12 ([plan](plans/2026-12-29-thung-rac.md)). Ô tìm nằm ngay trong danh sách, tìm cả trong nội dung; dòng đã đóng trong ô "Tìm card" cũng khớp theo nội dung. Đã qua review độc lập và sửa bảy điểm. Chưa kiểm: gõ Telex thật trên Windows, trình đọc màn hình.
- **Không làm:** tìm xuyên các tab. Chủ dự án chốt 29/12 là chưa cần, mỗi tab vẫn độc lập.

### N2. Gợi ý bật thông báo ngay lần đầu

- **Vì sao:** người dùng Claude Code hay phải tự viết hook để được báo khi việc xong. DeskPocket đã có sẵn thông báo nhưng ít người biết để bật.
- **Trạng thái:** xong, gộp vào `main` 30/12 ([plan](plans/2026-12-29-goi-y-bat-thong-bao.md)). Lời gợi ý hiện một lần cho mỗi trình duyệt, khi quay lại sau khi lỡ một việc; bật từ lời gợi ý thì cả ba loại cùng bật, công tắc trong Cài đặt giữ như cũ. Đã qua review độc lập và sửa sáu điểm. Thử trên Chrome thật (30/12) lộ một lỗi và đã sửa, gộp vào `main`: Chrome cho phép muộn (ở thanh địa chỉ hoặc sau khi tải lại trang) thì công tắc trong app vẫn tắt và không có thông báo; giờ app nhớ ý muốn bật ngay lúc bấm. Còn chờ chủ dự án bấm thử: bấm vào thông báo để về card, và ca Chặn. Chưa chạy trên Windows.
- **Liên quan:** ý "dùng bàn từ điện thoại" (chủ dự án nêu 29/12) cũng nhằm việc biết card nào cần mình khi rời máy. Plan nháp của ý đó nằm ở nhánh `dien-thoai` (`docs/plans/2026-12-29-dien-thoai.md`), chưa có trên `main` nên chưa có link.

### N3. Đo độ mượt khi bàn có 50–100 card

- **Vì sao:** giật và bừa là lời chê phổ biến nhất với app dạng canvas. Có số đo thì mới nói được "chạy mượt trên Windows" như một điểm mạnh.
- **Trạng thái:** đo xong, gộp vào `main` 30/12: [kết quả](plans/2026-12-30-do-do-muot.md), script `scripts/perf-check.mjs`.
- **Kết quả chính:** trên Mac M5, bàn 100 và 200 card giữ 60 khung/giây ở mọi thao tác. Trên Dev PC Windows (không màn hình, vẽ bằng phần mềm, tức điều kiện xấu hơn máy thật): kéo dời bàn chỉ 19 đến 21 khung/giây. Chỗ chậm lớn nhất là bàn không bao giờ nghỉ: không card nào chạy mà trình duyệt vẫn tốn 75% một lõi trên Mac, vì chấm chạy trên đường nối chỉ bị ẩn chứ hiệu ứng vẫn chạy.
- **Đã sửa (30/12):** lỗi bàn không nghỉ (khuyến nghị 1): chấm chạy chỉ có khi đường nối đang hoạt động. CPU cả trình duyệt lúc đứng yên, bàn 200 card không card nào chạy: Mac 73,7% → 0,5% một lõi, Dev PC 160% → 0,8%. Khi có card đang chạy thì gần như không đổi, vì viền thở của card vẫn làm trang vẽ liên tục. Phiên điều phối cho sửa khi chủ dự án vắng, thành một commit riêng để đảo được; chỉ tự đọc bản sửa, chưa qua review độc lập.
- **Đo lại (30/12 chiều):** một lượt đủ trên Dev PC lúc máy rảnh, vẫn vẽ bằng phần mềm. Bản sửa có tác dụng (bàn 200 card không card nào chạy: 161% → 1,8% một lõi); kéo dời bàn không đổi (15 đến 20 khung/giây). Điểm xấu mới: rê chuột qua card chậm đi khoảng một phần ba trên máy ghép lớp bằng phần mềm, Mac có GPU không bị (V23). GPU thật trên Dev PC không đo được từ xa vì máy không có ai đăng nhập.
- **Chờ chủ dự án:** ba việc tối ưu còn lại (lưới nền bị tô lại mỗi khung khi kéo dời trên máy vẽ yếu, có thể đổi hình ảnh rất nhẹ; gom việc cuộn khi dựng bàn lớn; đường nối chỉ ghi lại khi đổi), và một lần chạy `node scripts/perf-check.mjs --headed` trên máy Windows có người ngồi trước để có số thật của máy đồng nghiệp.
- **Lưu ý:** máy của đồng nghiệp dùng Windows chỉ có 16 GB RAM, nên đo trên máy đó mới có nghĩa.

### N4. Dọn bàn một nút

- **Vì sao:** cùng lý do bừa bộn ở N3.
- **Trạng thái:** xong 29/12, [PR #8](https://github.com/heintruong/DeskPocket/pull/8). Gồm hai phần:
  - Khung: gom card, gập thành một xấp, "Xếp theo tên" trong khung ([plan](plans/2026-12-29-tim-kiem-va-khung.md)).
  - Nút "Sắp xếp lại bàn": xếp cả bàn thành lưới theo tên hoặc thời gian tạo, có Hoàn tác ([plan](plans/2026-12-29-sap-xep-ban.md)).
- **Đã cân nhắc và để lại** (theo plan sắp xếp bàn): luôn tự sắp xếp; sắp theo trạng thái hay thư mục.

### N5. Mini map của bàn

- **Trạng thái:** chưa làm, chưa có plan. Chủ dự án thêm vào danh sách 31/12 ("thêm chức năng mini map"), chưa nói gì thêm về hình dạng hay cách dùng. Mọi dòng dưới đây là gợi ý của phiên ghi mục này, chưa ai duyệt.
- **Vì sao (gợi ý):** bàn là canvas vô hạn, nên khi nhiều card thì dễ lạc; cùng lý do bừa bộn và khó tìm đồ ở N1, N3, N4. Một bản đồ thu nhỏ cho thấy mình đang ở đâu và card nào đang cần mình mà không phải thu nhỏ cả bàn.
- **Đã có sẵn, gần với việc này** ([UI-SPEC.md](UI-SPEC.md) mục 4 và 5): nút "Vừa màn hình", ô "Tìm card", nút "Sắp xếp lại bàn", và `desk.focus` để trượt camera tới một card. Trong `src/` và `docs/` chưa có gì tên mini map (đã tìm 31/12).
- **Cần bàn khi brainstorm:** mini map luôn hiện hay bật tắt được, và nằm ở góc nào (góc trái dưới đã có cụm thu phóng); bấm hoặc kéo trên mini map để dời bàn; card hiện theo màu trạng thái hay chỉ là ô xám; khung gập và ghi chú hiện ra sao; có hiện ở chế độ điện thoại không.
- **Ràng buộc đã biết:** màu trạng thái phải đi qua `life` và phong cách đang chọn, không gắn thẳng vào CSS ([AGENTS.md](../AGENTS.md) mục 3). Mini map không được làm bàn vẽ lại liên tục khi không có gì đổi: N3 đã phải sửa đúng lỗi đó. Thay đổi hình ảnh phải xem ở cả chế độ sáng và tối.
- **Cỡ:** xếp vào Nhỏ là ước lượng; nếu mini map phải theo kịp bàn 200 card lúc đang kéo thì có thể là cỡ Vừa.

## Thử: chưa cần code

Hai mục này chỉ cần chạy thử. Kết quả tốt thì thành điểm mạnh có sẵn, kết quả xấu thì thành một mục phải sửa.

### T1. Gõ Telex trên Windows

- **Vì sao:** lỗi gõ tiếng Việt trong terminal của Claude Code từng bị đóng mà không sửa. Nếu DeskPocket gõ ổn thì đó là điểm mạnh với người dùng Việt.
- **Trạng thái:** chưa thử.
- **Cách thử:** gõ Telex vào ô soạn, ô gõ trong card và ô tìm card, trên Windows với Unikey hoặc bộ gõ của Windows.

### T2. Card quá 30 ngày còn hỏi tiếp được không

- **Vì sao:** Claude Code mặc định xóa hội thoại cũ sau một thời gian (thiết lập `cleanupPeriodDays`). DeskPocket hứa card cũ hỏi tiếp đúng mạch, nên cần biết lời hứa đó giữ được bao lâu.
- **Kết quả thử (30/12, macOS, chưa thử Windows và chưa thử với Claude thật):**
  - DeskPocket tự nó không dọn phiên. Claude Code chạy ở terminal trên cùng thư mục cấu hình thì xóa phiên nghỉ quá `cleanupPeriodDays` (mặc định 30 ngày), kể cả phiên của card.
  - Card có phiên bị xóa báo lỗi một lần; bấm "Thử lại" thì chạy tiếp, nhưng chỉ còn nhớ tối đa 20 câu hỏi gần nhất (50.000 ký tự) và 2.000 ký tự của câu trả lời gần nhất.
  - Rẽ nhánh không làm mới giờ sửa của file phiên gốc.
- **Quyết định (chủ dự án, 30/12):** daemon giữ phiên mà card đang cần khỏi bị dọn (làm mới giờ sửa của file phiên định kỳ), và ghi giới hạn còn lại vào tài liệu. Các hướng không chọn: tự ghi `cleanupPeriodDays` vào cài đặt của người dùng, kiểm phiên trước mỗi câu hỏi, kho phiên riêng.
- **Trạng thái:** xong, gộp 30/12 (`5adc8b8`). `daemon/keep.js` chạy lúc daemon khởi động, mỗi giờ và khi mở thêm tab; file phiên cũ hơn 8 ngày được đặt giờ sửa thành "7 ngày trước".
- **Còn hở (đã ghi ở [CAI-DAT.md](CAI-DAT.md) và plan):**
  - DeskPocket không chạy quá 22 ngày mà Claude Code ở terminal vẫn chạy; máy tắt lâu rồi Claude Code chạy trước daemon.
  - Cả thư mục `projects` của instance là symlink (daemon không đi theo, Claude Code dọn xuyên qua).
  - Một dự án tự khai `cleanupPeriodDays` từ 8 ngày trở xuống.
  - Tab đã đóng thì phiên của nó không được giữ.
  - Thời hạn công ty đặt qua máy chủ quản lý, MDM hay registry: daemon không đọc, nên phiên của card bị giữ quá hạn đó. Đáng làm thành việc riêng nếu máy người dùng do công ty quản lý.
- **Chưa kiểm:** Claude thật, Linux, junction của `projects` trên Windows.

## Lớn: tạo khác biệt thật, cần plan và chủ dự án duyệt

### L1. Việc song song trong cùng một repo

- **Vì sao:** thông điệp chính là "nhiều việc cùng lúc", nhưng hai việc sửa file trong cùng thư mục hiện phải xếp hàng. Các công cụ cùng loại coi git worktree là thứ phải có.
- **Trạng thái:** giai đoạn 1 xong, gộp vào `main` 30/12 ([plan](plans/2026-12-29-worktree.md)): ô soạn có nút "Bản riêng", việc được hỏi trong một git worktree do daemon tạo ở `~/.deskpocket-wt` nên không phải chờ thư mục. Người dùng chọn, không bao giờ tự động; bản riêng bắt đầu từ commit gần nhất. Bước sandbox cho `git` của bản riêng trên macOS cũng xong, gộp 30/12: reviewer tắt các lớp xét rồi thử riêng sandbox, nó chặn ghi ra ngoài repo, đọc chỗ cất bí mật, mạng và chạy chương trình khác; `sandbox-exec` hỏng thì daemon từ chối tạo chứ không chạy trần. Giai đoạn 2 (nút "Đưa về") xong, gộp 30/12: thay đổi của bản riêng vào thư mục chính ở dạng chưa commit, gộp ba bên theo từng file; vướng thì không đổi gì và nêu tên file. Qua bốn lượt review độc lập, mỗi lượt đều tìm ra lối treo hoặc mất dữ liệu và đều đã sửa: treo daemon khi nhiều bản riêng cùng đưa về; xóa file chưa commit; mất dòng chưa commit; mất phần mà git không thấy (CRLF, bộ lọc). Lượt cuối: hơn 6.000 lần đưa ngẫu nhiên và 80 lần giết daemon, không mất byte nào; phiên điều phối tự chạy lại các ca của lượt bốn trên bản sửa cuối, không còn ca mất nào (bản sửa cuối chưa qua một lượt review độc lập đầy đủ).
- **Lưới an toàn của "Đưa về":** file có phần chưa commit mà bị thay hay xóa thì bản cũ được giữ ở `~/.deskpocket-wt/.cu-<bản riêng>/<lần>/`, card nói mấy file và ở đâu; từ chiều 30/12, khi nhánh của thư mục chính đã có commit mới so với lúc tạo bản riêng thì mọi file bị thay hay xóa đều được giữ (chủ dự án chốt: "Cất khi có commit mới"; cái giá ở V25); trần 200 lần và 1 GB mỗi bản riêng, quá thì không đưa. File mà bộ lọc của git sẽ lược mất nội dung thì bị từ chối với lời riêng.
- **Chờ chủ dự án (giai đoạn 2):** chỗ giữ bản cũ không tự dọn và đầy khá nhanh nếu đưa nhiều lần mà không commit (50 lần với một file 5 MB là 245 MB); file cấu hình tự chạy (`.mcp.json`, `.claude/settings.json`, `.envrc`…) được đưa về như file thường, card chỉ nêu tên chứ không chặn; cách gộp là ba bên theo từng file thay cho `git apply` của plan gốc; hạn thời gian bài test daemon nới lên 600 giây vì trên Windows bài này mất hơn 5 phút.
- **Bảo mật:** qua bốn lượt review độc lập; ba lượt đầu tìm ra các đường chạy lệnh, xóa và đọc ngoài repo, đều đã đóng (script tấn công của cả bốn lượt không còn tái hiện). Daemon xét cấu hình của repo trước mọi lệnh `git`, từ chối repo có `include`, chương trình tự khai hay symlink ở chỗ nhạy cảm, và chạy `git` ở một chỗ dựng riêng rồi mới chuyển vào repo.
- **Giới hạn đã chấp nhận:** Windows không có lớp sandbox, chỉ có lớp xét rồi từ chối (chủ dự án chốt 30/12: "Bật cả Windows"). Trên macOS và Linux, repo ở ổ đĩa khác thư mục nhà bị từ chối tạo bản riêng. Người dùng có hook hay bộ lọc khai trong `~/.gitconfig` thì không tạo được bản riêng trên macOS (lời báo nói rõ là do cấu hình git của máy). Chưa có nút xóa bản riêng: phải dùng `git worktree remove` (thuộc giai đoạn 4, chưa duyệt).
- **Chờ chủ dự án xem:** `/clear` ở card bản riêng giữ câu mới trong chính bản riêng đó (chưa ai chốt); hạn mỗi bài trong `scripts/test.mjs` nới từ 120 lên 240 giây vì các bài của bản riêng chạy `git` thật.
- **Giai đoạn 4 và 4b, dọn bản riêng (chủ dự án duyệt 30/12, gộp 31/12, `VERSION` 29):** Cài đặt có mục "Bản riêng" liệt kê mọi bản riêng, giữ nút để xóa; phần đã làm (kể cả chưa commit) được cất lên nhánh `deskpocket/<tên>` trước khi gỡ thư mục; bản không card nào dùng và chưa ai đụng thì tự xóa. Qua sáu lượt review độc lập, ba lượt đầu đều tìm ra lối làm nhánh thiếu file hoặc mất commit, đều đã đóng. Test ở đúng commit gộp: macOS 24 bài (daemon 1.053 ca qua), Windows 24 bài (daemon 965 ca qua, 65 bỏ qua).
  - **Hành vi cần biết:** bản đã xóa dở thì lần xóa lại chỉ gỡ nốt, không commit gì; file sửa hay thêm tay ở đó bị từ chối kèm tên (`apart-new`), người dùng tự chép ra. Commit tay, `--amend`, `reset`, rebase trong bản riêng để lại nhánh `deskpocket/giu-…` giữ phần đã cất. Sổ ghi lần xóa hỏng thì từ chối (`apart-book`), trang chỉ cách gỡ tay. Card đang chạy (kể cả khi vắng trang, hay đang bị đồng hồ canh ngắt) thì từ chối xóa.
  - **Còn hở, đã ghi ở [ARCHITECTURE.md](ARCHITECTURE.md) và plan:** mất cả hai file sổ của một bản xóa dở thì app có thể commit cây thiếu file; file viết vào bản riêng đúng lúc git đang xóa có thể mất; trên Linux chỉnh đồng hồ máy có thể làm nhận nhầm lệnh git cũ còn chạy hay không; repo tắt nhật ký ref thì không giữ được commit đã bị bỏ lại.
  - **Chưa kiểm:** Claude thật; giao diện xóa bản riêng trên Windows; giữ nút bằng ngón tay; nút "Hiện trong thư mục".
- **Chưa duyệt:** giai đoạn 3. Hai điểm chờ quyết sau khi dùng thử: card con có bản riêng không (đổi một luật ở UI-SPEC mục 3), và máy chủ `.mcp.json` đã đồng ý ở repo gốc có dùng luôn ở bản riêng không (nới một lớp bảo mật). [ARCHITECTURE.md](ARCHITECTURE.md) mục 2 ghi "Git worktree để sau".

### L2. Đưa phiên đang chạy ở terminal lên bàn

- **Vì sao:** người dùng bắt đầu ở terminal rồi muốn theo dõi tiếp ở chỗ dễ nhìn hơn.
- **Trạng thái:** giai đoạn 1 xong, gộp vào `main` 30/12 ([plan](plans/2026-12-29-phien-terminal-len-ban.md)). Ô "Hỏi Claude" có dòng "Tiếp một phiên Claude Code…" (tên đổi ở V7); card là bản tách ra, terminal dùng tiếp được; hiện 50 lượt gần nhất. Đã qua review độc lập (không nới lớp bảo mật nào) và thử với Haiku trên phiên thật: phiên gốc không đổi byte nào. Giai đoạn 2 (card tự cập nhật theo terminal) để sau. Chưa kiểm: Claude thật sau khi gộp và trên Windows, phiên `claude --bg`, phiên có việc hẹn giờ.

### L3. Hiện mức dùng của từng tài khoản trên tab

- **Vì sao:** giới hạn gói là điều người dùng Claude Code than nhiều nhất.
- **Trạng thái:** xong, gộp vào `main` 30/12 ([plan](plans/2026-12-29-muc-dung-tai-khoan.md)). Vòng mảnh quanh chấm của tab, từ 75% thêm con số, hết thì ghi giờ đặt lại; mục Mức dùng trong trang Tài khoản. Dùng một hàm hỏi mức dùng còn thử nghiệm của SDK: mất hàm thì không có phần trăm, còn "đã hết" vẫn hiện và tự gỡ khi Claude cho chạy lại. Đã qua review độc lập. Câu ở ca hai tab trùng email đổi theo lời chủ dự án 30/12. Chưa kiểm: chạm giới hạn thật, tín dụng mua thêm.
- **Lưu ý:** chỉ hiện thông tin. Không quảng bá nhiều tab thành cách né giới hạn.

### L4. Lấp khoảng trống so với Claude Code

- **Vì sao:** nguyên tắc của dự án là việc gì làm được trong Claude Code thì trong card cũng phải làm được.
- **Trạng thái:** giai đoạn 1 và 2 xong, gộp vào `main` 30/12 ([plan](plans/2026-12-29-tuong-duong-claude-code.md)); giai đoạn 3a và V10 cũng đã gộp, nhánh đã gỡ. Từng phần:
  - `/compact`: xong. Nén thật trong card, xếp hàng, Dừng và rẽ nhánh được; card báo cả khi Claude Code tự nén.
  - `/clear`, `/rewind`: xong. `/clear` mở ô "Hỏi Claude" với đúng thư mục, model, chế độ của card, card cũ ở nguyên; `/rewind` mở card nhánh từ ngay trước câu được chọn, card cũ và file trên đĩa không đổi. `/new`, `/reset` làm như `/clear`, trừ khi có skill trùng tên.
  - Kèm theo: sửa một lỗi quyền có sẵn (card tách ra chép mức quyền của lần chạy trước thay vì mức đang hiện trên chip).
  - Plugin cá nhân và luật cấm của dự án (giai đoạn 3a): xong, gộp 30/12. Skill và lệnh của plugin người dùng tự cài và bật được nạp qua một bản chép có lọc (chỉ giữ các khóa đã biết; không `allowed-tools`, hook, máy chủ MCP, `bin/`, và không giữ `model`, `effort`); `permissions.deny` trong `.claude/settings.json` của dự án được cộng sau luật cấm của DeskPocket, có tác dụng cả ở bản riêng, trần 200 luật. Qua hai lượt review độc lập với Claude Code thật. Luật cấm trong `settings.local.json` và `~/.claude/settings.json`: chưa làm.
  - V10 (skill của dự án và skill cá nhân cũng qua phép lọc, cho máy có cấu hình quản lý của công ty): xong, gộp 30/12 ([plan](plans/2026-12-30-loc-skill.md)). Mỗi skill của dự án giờ là một thư mục do daemon dựng: `SKILL.md` được viết lại qua phép lọc, `.claude-plugin` bị bỏ, file phụ vẫn nối về dự án. Qua review độc lập; mới thử ở trạng thái mô phỏng máy công ty, chưa thử máy thật. Đánh đổi chờ chủ dự án xem: sửa `SKILL.md` giữa lượt thì lượt sau card mới thấy; `find`, `grep -r` trong thư mục skill không còn thấy file phụ (`Glob`, `Grep`, `Read` thì vẫn thấy); skill dự án và cá nhân giữ `model`, `effort` còn plugin thì bỏ.
  - Hook cá nhân: **không làm lúc này** (chốt 29/12). Hook chạy ngoài sandbox và đổi được lệnh sau khi daemon đã xét. Xem lại khi có người cần một hook cụ thể.

### L5. Cài đặt nhẹ hơn

- **Vì sao:** bản hiện tại là file zip và cần Node. Đây là rào cản với người không phải lập trình viên.
- **Trạng thái:** đang làm theo [plan zip kèm Node + PWA](plans/2027-01-01-zip-kem-node-pwa.md), duyệt 1/1/2027. Giai đoạn 1 (cài thành ứng dụng, nút Tắt, mỗi nhà một daemon) và giai đoạn 2 (Windows: zip kèm Node, chạy nền, cập nhật từ giao diện, tự chạy) đã viết, chưa gộp. Trước khi phát hành giai đoạn 2, chủ dự án phải tạo khóa ký ([ARCHITECTURE.md](ARCHITECTURE.md) mục 11). Giai đoạn 3 (macOS, Linux) chưa bắt đầu.

- **PWA từ `http://localhost`, đã thử trên một máy Windows 11 (Edge và Chrome 159, 1/1/2027), bản nháp, chưa có mã trong repo:** cài được, mở thành cửa sổ riêng. Service worker đặt ở `src/sw.js` với header `Service-Worker-Allowed: /`, CSP thêm `manifest-src 'self'` và `worker-src 'self'`. Tắt daemon rồi mở biểu tượng thì hiện trang "DeskPocket chưa bật" do service worker giữ sẵn; bật daemon lại thì trang tự về bàn nhờ `<meta http-equiv="refresh">`, không cần script. Cài bằng lệnh điều khiển của trình duyệt, chưa bấm tay. Chưa kiểm: nút "Bật DeskPocket" trên trang đó qua một giao thức riêng (`deskpocket://`).

### L6. Giao diện tiếng Anh

- **Vì sao:** là điều kiện để ra ngoài nhóm người dùng Việt. README đã có bản tiếng Anh, app và `docs/` thì chưa.
- **Trạng thái:** chưa làm. AGENTS.md ghi việc đa ngôn ngữ để sau MVP.

### L7. Chạy ngầm, biểu tượng khay, giữ máy thức, logo thông báo

- **Vì sao:** hiện đóng cửa sổ terminal là tắt daemon, nên việc đang chạy dừng theo. Người dùng muốn DeskPocket chạy ngầm, có biểu tượng ở khay để mở và thoát, máy không ngủ khi còn việc đang chạy, và thông báo mang logo của app.
- **Trạng thái:** chưa làm, chưa có plan. Chủ dự án thêm vào danh sách đêm 30/12 và muốn bàn cùng L5 khi các việc đang chạy xong. Điểm công nghệ bên dưới trùng với quyết định "bản cài desktop" (AGENTS.md mục 6), nên phải hỏi chủ dự án trước khi viết plan.
- **Nguồn:** context do một phiên khác gom đêm 30/12 (trong phiên đó là "việc 3"). Phần "đã thấy" là phiên đó đọc từ code; phiên điều phối chỉ đối chiếu lại vài điểm (`shutdown` và ba tín hiệu ở `daemon/server.js`, `isTTY` ở `scripts/update.mjs`). Phần "chưa thử" là hiểu biết chung, phải thử nhỏ trước khi dựa vào.
- **Đã thấy trong repo:**
  - [DeskPocket.cmd](../DeskPocket.cmd) và [DeskPocket.command](../DeskPocket.command) gọi [scripts/start.mjs](../scripts/start.mjs), chạy daemon trong cùng tiến trình với cửa sổ terminal.
  - `shutdown()` ở [daemon/server.js](../daemon/server.js) chỉ chạy khi nhận tín hiệu (`SIGINT`, `SIGTERM`, `SIGHUP`): dừng mọi lượt, chờ ghi bàn tối đa 4 giây.
  - Dùng Node người dùng tự cài; hai file khởi động tự thêm đường dẫn Node vào `PATH`, vì cửa sổ mở bằng bấm đúp không đọc cấu hình shell.
  - `scripts/update.mjs` thay file tại chỗ và chỉ hỏi khi có terminal.
  - [ARCHITECTURE.md](ARCHITECTURE.md) mục 11 có bảng "Khi làm bản cài desktop: phải cân nhắc". AGENTS.md mục 4 không cho thêm thư viện hay framework khi chưa hỏi.
  - Máy của chủ dự án có `osacompile`, `caffeinate`, `swiftc`; máy người dùng khác chưa chắc có `swiftc` (đi kèm Xcode).
- **Điểm phải quyết, công nghệ:**

  | Hướng | Được | Mất |
  |---|---|---|
  | Script riêng từng hệ điều hành, không thêm thư viện | Giữ bản zip, không có bước build | Ba phần code khác nhau, khó thử tự động |
  | Electron hoặc Tauri | Khay, thông báo có logo, tự khởi động, bộ cập nhật, cùng một chỗ | Là quyết định "bản cài desktop": ký số, mang theo Node, đường chuyển từ zip |
  | Một file chạy nhỏ dựng sẵn cho từng nền tảng | Gọn lúc chạy | Cần đường build và ký số; file chưa ký trong zip tải về bị macOS chặn |

- **Nếu đi hướng script (chưa thử điểm nào):**
  - Windows: PowerShell chạy ẩn, biểu tượng bằng `NotifyIcon` của WinForms, thông báo dạng bóng mang luôn biểu tượng app. Rủi ro: máy công ty khóa PowerShell (chính sách chạy script, Constrained Language Mode).
  - macOS: applet JXA dựng bằng `osacompile` ngay trên máy người dùng nên không bị chặn như file tải về; đặt icon cho applet thì thông báo mang logo app. Chưa biết JXA còn dựng được mục trên thanh menu ở macOS 27 không.
  - Linux: khay không thống nhất, GNOME mặc định không có. Gợi ý: chỉ chạy ngầm bằng `systemd --user` và báo bằng `notify-send`, chưa làm khay.
- **Các bẫy nên đưa vào plan:**
  - Thoát trên Windows: không có tín hiệu, giết tiến trình là bỏ qua `shutdown()`. Cần một đường thoát riêng (ví dụ qua stdin của tiến trình con) để mục "Thoát" của khay tắt gọn.
  - `PATH` khi chạy ngầm: app nền trên macOS có `PATH` tối thiểu, phải ghi đường dẫn tuyệt đối của Node lúc cài.
  - Mất terminal: log phải ra file, và phải có chỗ khác để hỏi cập nhật.
  - Hai bản cùng chạy: `start.mjs` đã nhận ra daemon đang chạy sẵn qua cổng; bản chạy ngầm phải giữ được điều đó.
  - Giữ máy thức: daemon tự lo được, không cần khay (`caffeinate -i` trên macOS, `SetThreadExecutionState` qua PowerShell trên Windows, `systemd-inhibit` trên Linux). Chỉ giữ khi có lượt đang chạy. Gập màn hình laptop thì máy vẫn ngủ.
  - Thông báo từ daemon ("việc 1" trong phiên gom context, chưa có mã trong danh sách này) nên là một hàm có phần riêng từng hệ điều hành, để L7 chỉ thay phần đó bằng khay.

- **Đã thử trên một máy Windows 11 (1/1/2027), chưa có mã nào trong repo.** Một bộ canh ghi mọi cửa sổ hiện ra trong lúc thử:

  | Cách bật daemon không cửa sổ | Kết quả |
  |---|---|
  | `spawn(node, …, {detached: true, windowsHide: true})` | **Không dùng được:** daemon ẩn, nhưng mỗi lệnh mà tiến trình con của nó mở thiếu `windowsHide` lại bật một cửa sổ đen 2 đến 3 giây |
  | `conhost.exe --headless node.exe …` | Sạch, kể cả với tiến trình con. Daemon thật, với `node.exe` đặt trong thư mục app và Claude Code đi kèm, chạy 20 giây không hiện cửa sổ nào |
  | `Start-Process node -WindowStyle Hidden` | Sạch, cần PowerShell |

  - Daemon đang ẩn mở một daemon ẩn khác rồi thoát (khởi động lại sau khi cập nhật): `cmd /c start "" conhost.exe --headless …` chạy được. `spawn('conhost.exe', ['--headless', …], {stdio: 'ignore'})` thì **không**, tiến trình con không hề chạy; `stdio: 'inherit'` thì được.
  - `daemon/accounts.js` mở `claude auth` thiếu `windowsHide`.
  - Chưa thử: tự chạy khi đăng nhập máy, Windows Terminal là terminal mặc định, máy công ty có khóa chính sách, mọi thứ trên macOS.

### L8. Thông báo đẩy cho điện thoại

- **Vì sao:** bàn đã dùng được từ điện thoại ([plan điện thoại](plans/2026-12-29-dien-thoai.md)), nhưng thông báo chỉ phát khi trang đang mở, và Chrome trên Android từ chối cả kiểu đó. Người dùng rời máy muốn biết việc xong hay đang chờ mình.
- **Trạng thái:** chưa làm, chưa có plan. Chủ dự án thêm vào danh sách đêm 30/12 và muốn bàn cùng L5 khi các việc đang chạy xong. Phần mã hóa đụng bảo mật, và tin đi qua máy chủ của bên thứ ba: cả hai phải đưa chủ dự án duyệt.
- **Nguồn:** như L7 (trong phiên gom context là "việc 4"). Phiên điều phối chỉ đối chiếu lại: `new Notification` ở `src/notify.js`, CSP `default-src 'none'` ở `daemon/server.js`, kiểu `Device` ở `daemon/remote.js`, chỉ có `assets/icon.svg`, chưa có manifest hay service worker.
- **Đã thấy trong repo:**
  - Thông báo do trang phát bằng `new Notification` ở [src/notify.js](../src/notify.js); Chrome trên Android từ chối, code bắt lỗi rồi bỏ qua.
  - Từ L5 giai đoạn 1 đã có service worker (`src/sw.js`, hiện chỉ lo trang "chưa chạy"), manifest, icon PNG và `manifest-src` trong CSP. Chưa có phần nhận tin đẩy.
  - Thiết bị đã ghép lưu ở [daemon/remote.js](../daemon/remote.js) dạng `{id, name, hash, from, at, seen}`, daemon biết thiết bị nào đang mở trang. Đây là chỗ hợp lý để gắn đăng ký đẩy; gỡ thiết bị thì xóa theo.
  - Đường HTTPS là tùy chọn, qua `tailscale serve`; plan điện thoại ghi đường này mới có test tự động, chưa chạy thật, và ghi thông báo đẩy là phần còn thiếu.
  - Kết nối bật thì việc vẫn chạy tiếp khi không còn trang nào, nên L8 không phụ thuộc việc thông báo từ daemon.
  - Lời văn: thông báo chỉ nói trạng thái và tên việc, không bao giờ nói lệnh, đường dẫn hay câu trả lời (chú thích đầu `src/notify.js`).
- **Kiến thức chung, chưa thử trên máy thật:**
  - Web Push cần service worker và HTTPS, nên chỉ chạy trên đường HTTPS; đường Tailscale http không dùng được.
  - iOS: từ 16.4, và chỉ khi trang được thêm vào Màn hình chính; cần manifest và icon PNG.
  - Tin đi qua máy chủ đẩy của Google, Apple hoặc Mozilla. Nội dung mã hóa đầu cuối, bên đó chỉ thấy địa chỉ đăng ký, cỡ tin và giờ gửi. Nên là tính năng người dùng tự bật, có nói rõ điều này.
  - Tự viết hay dùng thư viện: RFC 8030, 8291, 8292 làm được bằng `node:crypto` (ECDH P-256, HKDF, AES-128-GCM, ký ES256), RFC 8291 có ví dụ đủ số để làm ca test. Lựa chọn kia là thư viện `web-push`, phải hỏi chủ dự án.
  - Mỗi tin đẩy phải hiện một thông báo, không thì trình duyệt thu hồi đăng ký. Máy chủ trả 410 thì xóa đăng ký.
- **Gợi ý thiết kế:**
  - Giữ ranh giới lời văn: tin đẩy chỉ mang mã và tên việc, service worker chọn câu chữ (service worker thuộc phía giao diện, đúng AGENTS.md mục 3).
  - Tránh báo trùng: chỉ đẩy cho thiết bị không có trang nào đang mở.
  - Lợi thêm: có service worker thì Chrome trên Android báo được cả lúc trang đang mở (`registration.showNotification`).
  - Kiểm thử: phần mã hóa có test tự động; phần còn lại cần chủ dự án thử trên điện thoại thật qua đường HTTPS.

### L9. Làm việc bằng giọng nói

- **Vì sao:** chủ dự án nêu 28/12: nói chuyện với cái bàn để nó làm việc với các card, ví dụ máy tính trên bàn còn người dùng ngồi ở sofa. Đọc chính tả vào từng card thì công cụ nào cũng có; ra lệnh cho cả bàn bằng giọng thì chưa.
- **Trạng thái:** tạm dừng 29/12 ở bước brainstorm, chủ dự án làm phần điện thoại trước. Chưa có plan, chưa có code trong app; mới có một trang thử bỏ đi nằm ngoài git. Mọi thứ đã bàn, đã chốt và đã đo: [ghi chép](plans/2026-12-29-giong-noi.md).
- **Đã chốt:** bỏ gọi bằng giọng ("Pocket ơi"), kích hoạt bằng phím tắt hoặc nút trên bàn như dictation của Claude (29/12); AI hỏi lại khi lệnh không rõ hoặc nguy hiểm; card đánh số để gọi; không hỏi lặp lại quyền vô ích; Chrome và Edge là đủ; giai đoạn đầu dùng mô hình chạy trên máy.
- **Số đo chính (65 câu giọng thật của chủ dự án, Mac M5):** mô hình tiếng Việt 74 MB viết đúng gần hết tiếng Việt trong vài chục mili giây nhưng sai mọi từ tiếng Anh; Whisper turbo 1 GB đúng phần lớn từ tiếng Anh, kém hơn ở tiếng Việt, khoảng 1 giây mỗi câu; tiếng gọi ngắn không mô hình nào bắt nổi.
- **Hướng khi làm tiếp (suy ra, chưa đo):** gốc của lỗi là cách đọc từ tiếng Anh kiểu Việt (chủ dự án nhận xét 31/12), nên thử trước một mô hình tiếng Việt cộng AI quản bàn đối chiếu cách đọc với tên card. Phép thử đầu tiên mất khoảng nửa giờ, ghi ở mục 7 của file ghi chép.
- **Phải hỏi trước khi viết plan:** đường âm thanh từ trình duyệt tới daemon (ranh giới hiện chỉ cho JSON, [AGENTS.md](../AGENTS.md) mục 3); thêm thư viện `sherpa-onnx-node` vào daemon; giấy phép mô hình; AI quản bàn dùng tài khoản nào.
- **Dữ liệu không ở trong repo:** 65 câu ghi giọng và mã trang thử chỉ có trên máy Mac của chủ dự án (`spike/giong-noi/`). Giọng người thật không đưa vào repo công khai; đổi máy thì phải tự chép.

## Chưa nên tốn công

### K1. Thêm theme, kênh radio, bộ nhân vật

- **Vì sao không:** cuộc nghiên cứu không tìm thấy bằng chứng nào cho thấy mấy thứ này kéo được người dùng. Chúng làm sản phẩm dễ thương hơn, nhưng không phải lý do người ta chọn dùng.
- **Xem lại khi:** các mục Nhỏ đã xong và có người dùng thật hỏi tới.

### Quyết định của chủ dự án, 30/12 chiều ("làm theo khuyến nghị")

| Việc | Chốt |
|---|---|
| N3, ba việc tối ưu | Làm hai việc không đổi hình ảnh (gom việc cuộn khi dựng bàn, đường nối chỉ ghi lại khi đổi); lưới nền làm thử rồi cho xem ảnh mới quyết |
| L1, dọn (giai đoạn 4 của plan) | Duyệt: danh sách bản riêng trong Cài đặt, nút xóa, dọn chỗ giữ bản cũ |
| L1, card con có bản riêng | Để sau khi dùng thử; giai đoạn 3 của plan vẫn chưa duyệt |
| L1, dùng lại đồng ý `.mcp.json` ở bản riêng | Chưa nới |
| L1, `/clear` ở card bản riêng | Giữ như hiện tại: ở lại bản riêng |
| V11, V12, V13, V24 | Giữ nguyên, xem từng dòng trong bảng |
| V21 | Chấm ở card "Chờ bạn" đứng yên, đường nối vẫn sáng |
| L4, hook cá nhân | Vẫn không làm |
| L4, luật cấm ở `settings.local.json` và `settings.json` của người dùng | Xong, gộp 30/12 (`0b5b281`). Cần biết: tổng luật cấm quá 200 luật hoặc 8.000 ký tự thì card dừng với `deny-big`; phần luật cấm cho bản chép skill riêng chưa làm; ca test (18) nay đo hai lần lấy lần nhanh hơn, ngưỡng 100 ms giữ nguyên |
| `reports/`, `research_notes/` | Không đưa vào repo |

## Lỗi và việc lặt vặt tìm ra trong lúc làm

Không thuộc mục nào ở trên. Mỗi dòng là một việc nhỏ chờ xếp lịch.

| Mã | Việc | Tìm ra khi | Trạng thái |
|---|---|---|---|
| V1 | Danh sách "Đã đóng" đang mở mà bấm chuột vào nút "Đã đóng" thì không đóng (`focusout` đóng trước, cú bấm mở lại). `Esc` vẫn đóng được. Có sẵn ở `main` | Làm N1, 29/12 | Xong 30/12 |
| V2 | `scripts/ui-check.mjs` chập chờn: thỉnh thoảng một cú bấm đầu kịch bản không ăn, trên cả Mac và Windows. Nghi `clickOn` không chờ phần tử đứng yên; chưa chứng minh | Làm N1, 29/12 | Xong 30/12 |
| V3 | Cài đặt lưu ở `localStorage` theo kiểu tab ghi sau cùng thắng: hai tab DeskPocket cùng mở thì theme, âm lượng… có thể ghi đè nhau. Riêng phần thông báo đã được N2 sửa | Review N2, 29/12 | Xong 30/12 |
| V4 | Sau khi một card đã nén (`/compact`, L4), quay về bản 16 làm card đó bị ẩn và "Dọn hết" của bản cũ có thể xóa nó. Cần ghi vào ghi chú phát hành | Review L4, 29/12 | Đã ghi vào [bản nháp ghi chú phát hành](plans/2026-12-30-ghi-chu-phat-hanh.md) và CAI-DAT mục 6 (30/12); còn việc dán vào ghi chú lúc phát hành |
| V5 | `daemon/test/changes.test.mjs:202` lúc đỏ lúc xanh trên Windows: `changes.js` nhận ra file đổi bằng giờ sửa và cỡ, mà hai ảnh trong bài cùng 29 byte. Cho hai ảnh khác cỡ là ổn định | Làm L4, 29/12 | Xong 30/12 |
| V6 | Đổi chip chế độ quyền của một card mà chưa gửi câu nào, rồi tải lại trang: card về mức của lần chạy trước (có thể rộng hơn mức vừa chọn). Sửa thì cần một tin từ trang sang daemon mỗi lần đổi chip. Phần card tách ra đã sửa trong L4 | Review L4, 30/12 | Xong 30/12 |
| V7 | Danh sách "Tiếp một phiên ở terminal…" có cả phiên của app Claude desktop và phiên có thư mục không có trên máy. Chủ dự án chốt 30/12: giữ mọi phiên, đổi tên mục thành "Tiếp một phiên Claude Code…", ẩn phiên thiếu thư mục | Thử L2, 30/12 | Xong 30/12 |
| V8 | Menu "Khung" dùng `menuitemradio` cho hành động (nên là `menuitem`), như menu `/rewind` trước khi sửa | Review L4, 30/12 | Xong 30/12 |
| V9 | Skill cá nhân trong `~/.claude/skills` có symlink trỏ tới `~/.claude.json` thì daemon chép luôn nội dung file đó sang bản chép cho card, và Claude đọc được mà không hỏi: vòng qua luật cấm đọc chỗ cất token. Đã tái hiện trên macOS với thư mục nhà giả | Đo L4 3a, 30/12 | Xong 30/12 |
| V10 | Máy có cấu hình quản lý của công ty: ở đó `managedSettings` của daemon bị bỏ, nên skill của repo lạ có `allowed-tools` ghi file không hỏi. Mới mô phỏng bằng cách bỏ `managedSettings`, chưa thử trên máy như vậy | Đo L4 3a, 30/12 | Xong 30/12 (mô phỏng máy công ty; chưa thử máy thật) |
| V11 | Card có thể tự sửa `.claude/settings.json` của dự án để gỡ luật cấm cho lần chạy sau (hỏi ở "Hỏi từng lần" và "Tự nhận sửa file", không hỏi ở "Bỏ qua quyền"; lệnh ngoài sandbox ghi được không hỏi). Có nên coi file đó là tên cần hỏi ở mọi chế độ không | Review L4 3a, 30/12 | Chủ dự án chốt 30/12 theo khuyến nghị: để vậy ("Bỏ qua quyền" nghĩa là không hỏi); không đổi mã |
| V12 | V6 đổi một hành vi có chủ ý: chip vừa nâng lên "Bỏ qua quyền" mà chưa gửi câu nào nay cũng sống qua lần tải lại trang (trước đây về mức cũ); khởi động lại daemon thì vẫn hạ | Review V6, 30/12 | Chủ dự án chốt 30/12 theo khuyến nghị: giữ hành vi mới (chip còn sau khi tải lại trang; khởi động lại daemon vẫn hạ) |
| V13 | Skill cá nhân quản lý bằng symlink từng file (kiểu stow) hoặc trỏ vào `~/.claude/plugins/…` nay bị bỏ vì V9 siết việc chép; daemon báo tên skill bị bỏ ở terminal. Có nới để nhận lại không | Review V9, 30/12 | Chủ dự án chốt 30/12 theo khuyến nghị: không nới; skill kiểu stow vẫn bị bỏ |
| V14 | Nút "Tách ra" bấm trượt khi card còn đang dài ra theo chữ (6/8 lần khi thử tay). Lỗi thật của app, không chỉ của `ui-check` | Làm V2, 30/12 | Xong, gộp 31/12 (`src/still.js`, hai lượt review). Giới hạn còn lại ghi ở UI-SPEC mục 3 luật 7: card trên bật khung xin quyền đúng lúc ngắm nút card dưới thì nút vẫn trượt; nằm trên nút quá 3 giây thì nút dời. Phần sửa trần 6 giây ở lượt cuối chưa qua review độc lập. Chưa thử bằng tay người và điện thoại thật |
| V15 | `scripts/ui-check.mjs` đôi khi không xóa được hồ sơ Edge tạm trên Windows (`EPERM`), để lại thư mục `deskpocket-edge-*` trong Temp | Thử N2 trên Windows, 30/12 | Xong, gộp 31/12 (`scripts/browser.mjs` có `tidy`, bài `scripts/browser-test.mjs`); `ui-check` và `perf-check` chạy trình duyệt tắt tiếng |
| V16 | "Đưa về" làm mất file chưa commit khi lệnh trong bản riêng đặt `git replace` lên `HEAD`: daemon đọc `HEAD` giả, trả như thành công, file không có trong `.cu-*`. `git()` ở `daemon/apart.js` chưa tắt `refs/replace` (thêm `GIT_NO_REPLACE_OBJECTS=1`). Nặng, có từ trước; chưa thử với agent thật trong sandbox | Review bốn bản sửa, 30/12 | Xong 30/12: daemon tự đọc và băm lại commit, cây và blob của mốc và `HEAD`; object giả (rời, pack, `.idx`, `alternates`) không lừa được |
| V17 | "Đưa về" bỏ dở giữa chừng khi thư mục daemon đang đứng bị xóa: `process.chdir(was)` ở `daemon/bring.js` ném lỗi nên không dọn, card nói thư mục "vẫn như cũ" trong khi file đã bị thay hoặc đang nằm ở `.giu-*`. Bấm lần hai thì về đủ. Cần đường lùi như `stay` trong `daemon/skills.js` | Review bốn bản sửa, 30/12 | Xong 30/12 |
| V18 | Sửa file phụ của skill dự án qua đường dẫn bản dựng luôn báo `File has not been read yet` ở chế độ "Hỏi" và "Tự nhận sửa file" (lỗi mới của V10, trái ca 16 của plan): hook nên chỉ đổi đường dẫn cho `Glob`, `Grep` | Review bốn bản sửa, 30/12 | Xong 30/12. Cái giá: file nằm sau symlink trong skill thì `Edit` qua đường dẫn bản dựng báo "chưa đọc" ở "Hỏi" và "Tự nhận sửa file"; `Read` có nhắc chỗ thật. Chưa thử Claude thật có làm theo lời nhắc không |
| V19 | Skill có `---` trong `description` mất hết khóa sau phép lọc `cleanHead`: skill bị ẩn (`disable-model-invocation`) lại hiện với Claude, `disallowed-tools` mất, card không báo. Không làm lọt `allowed-tools`. Plugin dùng chung hàm nên có thể cũng dính (suy ra) | Review bốn bản sửa, 30/12 | Xong 30/12, gồm cả nửa ký tự (surrogate lẻ); plugin dùng chung nên cũng được sửa |
| V20 | "Đưa về": ba ca hẹp còn mất hoặc từ chối oan. File bị ghi bằng `mmap` hay ghi cùng cỡ rồi đặt lại giờ sửa giữa lúc băm và lúc tráo thì mất phần vừa ghi; `.gitmodules` là symlink chưa theo dõi bị thay không báo; file trên 16 MB chỉ khác kiểu xuống dòng và file UTF-16 có BOM bị từ chối `apart-lossy` oan. Kèm: bộ lọc `smudge` mức máy đọc `%f` qua mặt được phép so byte trên Linux và Windows (mức "có thể") | Review bốn bản sửa, 30/12 | Xong 30/12: băm lại file sau khi dời và sau khi đặt xong, không thay symlink `.gitmodules`, không từ chối oan file lớn và UTF-16. Khe qua bộ lọc khi không có sandbox: xem V24 |
| V21 | Bàn vẫn tính lại kiểu 60 lần mỗi giây khi một card con ở "Chờ bạn", kể cả khi nó nằm trong khung gập (không ai thấy chấm). Phần khung gập và tab khác: sửa. Chấm ở card "Chờ bạn" có chạy không: chờ chủ dự án | Review bốn bản sửa, 30/12 | Khung gập, tab khác, chế độ điện thoại: xong 30/12. Card "Chờ bạn" đang hiện: chủ dự án chốt 30/12 chấm đứng yên, đường nối vẫn sáng; xong và gộp 30/12 (`fa41bb1`). Còn một điểm nhẹ từ review: chấm bị card che nửa bên phải |
| V22 | Việc nhỏ của `daemon/skills.js` và `daemon/translate.js`: `Glob` với mẫu đầy đủ đi qua thư mục con là symlink không thấy file; skill dự án bị bỏ mà không có dòng báo nào; card báo "Chạm giới hạn" cho lỗi không liên quan ở lượt sau một lượt bị từ chối; bốn lỗi nhỏ của `copySkill` (khe `nlink`, chậm với skill 9.000 file có liên kết cứng, đường dẫn `/System/Volumes/Data`, một thư mục con hỏng làm mất cả skill) | Review bốn bản sửa, 30/12 | Xong 30/12 |
| V23 | Rê chuột qua card chậm đi khoảng một phần ba ở bàn 100 đến 200 card trên máy ghép lớp bằng phần mềm (Dev PC qua ssh: 52 → 35 và 42 → 27 khung/giây), từ bản sửa "bàn không nghỉ". Mac có GPU không bị. Nguyên nhân đã khoanh: làm mờ đường nối khi rê (`.eg.dim`) khiến SVG tách thêm lớp ghép. Chưa biết máy Windows có GPU thật có bị không. Số đo: [plan N3](plans/2026-12-30-do-do-muot.md), mục "Đo lại sau khi sửa" | Đo lại N3, 30/12 | Chưa sửa; chờ số đo trên máy Windows có màn hình |
| V24 | "Đưa về", các giới hạn còn lại sau bốn lượt review (đều ghi ở ARCHITECTURE, mục "Biết và để vậy"): máy không có sandbox (Windows, Linux, "Bỏ qua quyền") thì lệnh chạy nền tráo được object trong kho tạm ngay trước khi git dựng lại file, làm mất phần bị bộ lọc lược mà không báo; bản riêng MỚI tạo đúng lúc lệnh của một bản riêng khác đã commit phần của người dùng thì phần đó bị coi là có sẵn; phần đã commit thật mà lệnh của agent xóa object thì không cứu được; nội dung thiếu trong repo vẫn báo `apart-mark`, dễ hiểu nhầm; bộ lọc `smudge` mức máy hỏi git theo tên nhánh bị từ chối oan bằng `apart-lossy` | Review lại V16, 30/12 | Chủ dự án chốt 30/12 theo khuyến nghị: chấp nhận các giới hạn này, đã ghi ở ARCHITECTURE; không đóng tiếp lúc này |
| V25 | Sau quyết định "cất khi có commit mới" (30/12): khi nhánh của thư mục chính có commit mới so với lúc tạo bản riêng, mỗi lần "Đưa về" cất mọi file nó thay hay xóa. Đo: 20 file thì 87 KB mỗi lần; 2.000 file cỡ 20 KB thì 11 MB mỗi lần, khoảng 90 lần là chạm trần 1 GB (`apart-full`). Chưa có nút dọn chỗ giữ bản cũ (L1 giai đoạn 3) | Review lại V16, 30/12 | Chủ dự án duyệt 30/12 phần dọn (trong plan là "Giai đoạn 4: dọn", không phải giai đoạn 3 như phiên điều phối ghi nhầm): danh sách bản riêng trong Cài đặt, nút xóa, dọn chỗ giữ bản cũ. Xong, gộp 31/12 cùng L1 giai đoạn 4 và 4b (có trong `v0.3.0`): Cài đặt → Bản riêng có nút "Xóa bản cũ" cho từng bản riêng. Chỗ giữ bản cũ vẫn không tự dọn |
| V26 | Bộ test daemon hỏng 52 ca trên Windows khi thư mục tạm của hệ điều hành mang dạng tên ngắn 8.3 (`C:\Users\WINWOR~1\…`, gặp ở phiên ssh và có thể gặp ở tài khoản có tên dài hơn 8 ký tự): bài test dựng nhà giả bằng `fs.realpathSync`, hàm này không đổi tên ngắn về tên đầy đủ, còn daemon thì đổi (`realpath` ở `daemon/rundir.js`), nên hai bên so không khớp. Đặt `TEMP`, `TMP` về tên đầy đủ thì cả bộ qua (965 ca, 0 hỏng). Mã này giống hệt ở `v0.2.2`. Chưa có test nào cho sản phẩm trong môi trường tên ngắn | Kiểm trước khi phát hành `v0.3.0`, 31/12 | **Đã sửa 1/1/2027**: mọi bài dựng nhà giả bằng `fs.realpathSync.native`. Cả phần daemon chạy trên Windows với `TEMP` tên ngắn: 964 ca qua, 0 hỏng, nên sản phẩm không có lỗi thật ở chỗ này. Thư mục tạm có **dấu cách** thì hai ca còn hỏng; một ca cho thấy Plan mode trên Windows hỏi thừa với lệnh đọc file trong chính dự án khi đường dẫn dự án có dấu cách (`outsideCwd`), chưa sửa |
| V27 | Trên Linux, card "Không thư mục" bị đổi chỗ làm việc sau lượt đầu. Claude Code dựng sẵn khung trong `.git` trống của chỗ nó làm việc để sandbox có chỗ gắn (`config.worktree` 0 byte, `info/`, `lfs/`, `worktrees/`…; dựng cả khi máy chưa có `bwrap`). `fixedEmpty` (`daemon/rundir.js`) đòi `.git` phải trống nên trả null, và từ lượt sau card chạy ở `dp-<pid>-…/empty`, một thư mục đổi theo mỗi lần mở app | Tìm nguyên nhân ca `/blob` hỏng trên Linux, 1/1/2027; đã đo với Claude Code thật và API giả: lượt 1 ở `~/.deskpocket/empty`, lượt 2 ở thư mục tạm | **Chốt 2/1/2027: không nới.** Phần B của [L10](plans/2027-01-02-dan-van-phong.md) cho card mới một thư mục mặc định bình thường nên không còn gặp; card "Không thư mục" cũ trên Linux thì chấp nhận. Ghi lại hướng đã bỏ: sửa là nới một lớp bảo vệ (`resume.test.mjs` cố ý coi `.git/config` rỗng là không tin được). Hướng: nhận đúng những tên Claude Code dựng, và chỉ khi chúng rỗng; `config`, `HEAD`, `hooks` vẫn bị từ chối. Chưa đo hệ quả với việc hỏi tiếp sau khi mở lại app |
| V28 | Ubuntu (đo trên 26.04): cài `bubblewrap` và `socat` rồi mà mọi lệnh trong sandbox vẫn hỏng với `apply-seccomp: write /proc/self/setgroups … Permission denied`. Luật AppArmor có sẵn của Ubuntu (`/etc/apparmor.d/bwrap-userns-restrict`) cho `bwrap` tạo user namespace nhưng tước quyền của tiến trình bên trong | Chạy bộ test trên máy Ubuntu, 1/1/2027: 9 ca chạy lệnh thật trong sandbox hỏng, cùng một lỗi | Là cấu hình máy, không phải mã. **Đã thử 1/1/2027, chạy được**: tắt luật đó và thêm hồ sơ `bwrap` theo [tài liệu của Claude Code](https://code.claude.com/docs/en/sandbox-troubleshooting). Cả bộ trên Ubuntu 26.04 qua: 23 bài script, phần daemon 1015 ca qua, 0 hỏng, 38 bỏ qua. Cách làm cho người dùng Linux ở [CAI-DAT.md](CAI-DAT.md). Từ 0.6.0 app tự dò và nhắc trên bàn (`daemon/sandbox.js`); lời nhắc cho trường hợp bị AppArmor chặn là suy ra từ lỗi này, chưa dựng lại được trên máy thật |
