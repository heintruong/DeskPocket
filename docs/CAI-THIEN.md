# Danh sách cải thiện

Những việc có thể làm để DeskPocket hữu ích và khác biệt hơn, xếp từ nhỏ tới lớn. Danh sách lấy từ cuộc nghiên cứu ngày 29/12 về điểm mạnh của DeskPocket và những điều người dùng Claude Code đang than phiền.

**Cập nhật lần cuối:** 30/12. N1, N2, L3 và L2 giai đoạn 1 đã review và sửa xong, chờ chủ dự án cho gộp. L4 đã xong giai đoạn 1 và 2, giai đoạn 2 đang review. L1 giai đoạn 1 đã sửa lượt hai, đang review bảo mật lần ba. Chưa nhánh nào được gộp.

## Cách dùng file này

- Đây là **danh sách gợi ý, chưa phải việc đã duyệt**. Muốn làm một mục thì vẫn theo [AGENTS.md](../AGENTS.md) mục 4: brainstorm, viết plan, chủ dự án duyệt, rồi mới code.
- Mỗi mục có một mã cố định (N1, T1, L1…). Không đánh số lại khi thêm hay bỏ mục, để plan và PR dẫn về đây bằng mã.
- Một mục đổi trạng thái thì sửa file này trong cùng lần thay đổi: thêm ngày, link plan và số PR.
- Mục làm xong vẫn ở lại, kèm phần còn thiếu nếu có.
- Khi nhiều phiên phụ cùng làm, chỉ phiên điều phối sửa file này; phiên phụ báo trạng thái trong tin kết thúc của nó.
- Khi gộp các nhánh của đợt 29/12: nhiều plan cùng sửa `src/wire.js` (số `VERSION`), `daemon/sessions.js`, `src/bridge.js`, `daemon/closed.js`. Gộp từng nhánh một; nhánh gộp sau phải gộp `main` mới vào trước và kiểm số `VERSION` bằng mắt, vì hai nhánh tăng cùng một số thì git không báo xung đột (29/12: L1, L2, L4 cùng đang ghi 17, `main` là 16).
- Chủ dự án giao quyền duyệt plan cho phiên điều phối (29/12: "plan bạn thấy ổn thì triển khai, nào bạn nghĩ cần tôi review thì hả đưa tôi review"). Plan đụng điểm chưa quyết, đổi quyết định đã chốt, hoặc mở thêm bề mặt bảo mật thì vẫn đưa chủ dự án xem.
- Plan của mục đang code nằm trên nhánh của mục đó, về `main` khi gộp; vì vậy các mục "Đang làm" ghi đường dẫn plan bằng chữ, chưa có link.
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
| N1 | Tìm việc cũ trên bàn và trong kho "Đã đóng" | Nhỏ | Xong 29/12; tìm trong kho "Đã đóng": đã review và sửa, chờ gộp |
| N2 | Gợi ý bật thông báo ngay lần đầu | Nhỏ | Đã review và sửa, chờ gộp (29/12) |
| N3 | Đo độ mượt khi bàn có 50–100 card | Nhỏ | Chưa làm |
| N4 | Dọn bàn một nút | Nhỏ | Xong 29/12 |
| T1 | Gõ Telex trên Windows | Thử | Chưa thử |
| T2 | Card quá 30 ngày còn hỏi tiếp được không | Thử | Chưa thử |
| L1 | Việc song song trong cùng một repo | Lớn | Giai đoạn 1: đã sửa lượt hai, đang review bảo mật lần ba (30/12) |
| L2 | Đưa phiên đang chạy ở terminal lên bàn | Lớn | Giai đoạn 1: đã review và sửa, chờ gộp (30/12) |
| L3 | Hiện mức dùng của từng tài khoản trên tab | Lớn | Đã review và sửa, chờ gộp (29/12) |
| L4 | Lấp khoảng trống so với Claude Code | Lớn | Giai đoạn 1 đã review và sửa; giai đoạn 2 đang review (30/12) |
| L5 | Cài đặt nhẹ hơn | Lớn | Chưa làm, thuộc mục chưa quyết |
| L6 | Giao diện tiếng Anh | Lớn | Chưa làm |
| K1 | Thêm theme, kênh radio, bộ nhân vật | | Không làm lúc này |

## Nhỏ: rẻ, và làm dày đúng thông điệp chính

Thông điệp chính của sản phẩm là "biết việc nào cần bạn, và mỗi việc một chỗ". Bốn mục này làm cho điều đó đúng hơn mà không đụng điểm nào đang chờ quyết.

### N1. Tìm việc cũ trên bàn và trong kho "Đã đóng"

- **Vì sao:** tìm và mở lại phiên cũ là một trong những điều người dùng Claude Code than nhiều nhất. Người dùng app dạng canvas cũng hay than khó tìm đồ.
- **Trạng thái:** xong 29/12, [PR #8](https://github.com/heintruong/DeskPocket/pull/8), [plan](plans/2026-12-29-tim-kiem-va-khung.md). Mô tả ở [UI-SPEC.md](UI-SPEC.md) mục 4, dòng "Tìm card".
- **Tìm trong kho "Đã đóng":** code xong, đã sửa cả bảy điểm của review độc lập, test qua trên macOS và Windows, chờ gộp (29/12), nhánh `worktree-n1-thung-rac`, plan `plans/2026-12-29-thung-rac.md`. Chốt: tìm cả trong nội dung, và dòng đã đóng trong ô "Tìm card" cũng khớp theo nội dung. Chủ dự án chốt 29/12: thùng rác chính là kho "Đã đóng" đang có, giữ nguyên nó và thêm tìm kiếm ngay trong đó; không làm mục riêng. Hiện việc đã đóng chỉ tìm được theo tên và thư mục, qua ô Tìm card.
- **Không làm:** tìm xuyên các tab. Chủ dự án chốt 29/12 là chưa cần, mỗi tab vẫn độc lập.

### N2. Gợi ý bật thông báo ngay lần đầu

- **Vì sao:** người dùng Claude Code hay phải tự viết hook để được báo khi việc xong. DeskPocket đã có sẵn thông báo nhưng ít người biết để bật.
- **Trạng thái:** code xong, đã sửa cả sáu điểm của review độc lập, chờ gộp (29/12); chưa thử trên Windows và Chrome thật. Nhánh `worktree-n2-goi-y-thong-bao`, plan `plans/2026-12-29-goi-y-bat-thong-bao.md`. Chốt: bật từ lời gợi ý thì cả ba loại (Cần bạn, Lỗi, Xong) cùng bật; công tắc trong Cài đặt giữ như cũ. Bước thử trên Chrome thật còn chờ chủ dự án đồng ý. Thông báo hệ thống đã có ([plan](plans/2026-12-24-thong-bao.md)), mặc định tắt, và app không hỏi lúc mở. Chỉ chạy khi trang DeskPocket còn mở.
- **Liên quan:** ý "dùng bàn từ điện thoại" (chủ dự án nêu 29/12) cũng nhằm việc biết card nào cần mình khi rời máy. Plan nháp của ý đó nằm ở nhánh `dien-thoai` (`docs/plans/2026-12-29-dien-thoai.md`), chưa có trên `main` nên chưa có link.

### N3. Đo độ mượt khi bàn có 50–100 card

- **Vì sao:** giật và bừa là lời chê phổ biến nhất với app dạng canvas. Có số đo thì mới nói được "chạy mượt trên Windows" như một điểm mạnh.
- **Trạng thái:** chưa làm, chưa có số đo nào. PR #8 tự ghi là chưa kiểm trần 50 khung và 200 việc mỗi khung trên giao diện.
- **Lưu ý:** máy của đồng nghiệp dùng Windows chỉ có 16 GB RAM, nên đo trên máy đó mới có nghĩa.

### N4. Dọn bàn một nút

- **Vì sao:** cùng lý do bừa bộn ở N3.
- **Trạng thái:** xong 29/12, [PR #8](https://github.com/heintruong/DeskPocket/pull/8). Gồm hai phần:
  - Khung: gom card, gập thành một xấp, "Xếp theo tên" trong khung ([plan](plans/2026-12-29-tim-kiem-va-khung.md)).
  - Nút "Sắp xếp lại bàn": xếp cả bàn thành lưới theo tên hoặc thời gian tạo, có Hoàn tác ([plan](plans/2026-12-29-sap-xep-ban.md)).
- **Đã cân nhắc và để lại** (theo plan sắp xếp bàn): luôn tự sắp xếp; sắp theo trạng thái hay thư mục.

## Thử: chưa cần code

Hai mục này chỉ cần chạy thử. Kết quả tốt thì thành điểm mạnh có sẵn, kết quả xấu thì thành một mục phải sửa.

### T1. Gõ Telex trên Windows

- **Vì sao:** lỗi gõ tiếng Việt trong terminal của Claude Code từng bị đóng mà không sửa. Nếu DeskPocket gõ ổn thì đó là điểm mạnh với người dùng Việt.
- **Trạng thái:** chưa thử.
- **Cách thử:** gõ Telex vào ô soạn, ô gõ trong card và ô tìm card, trên Windows với Unikey hoặc bộ gõ của Windows.

### T2. Card quá 30 ngày còn hỏi tiếp được không

- **Vì sao:** Claude Code mặc định xóa hội thoại cũ sau một thời gian (thiết lập `cleanupPeriodDays`). DeskPocket hứa card cũ hỏi tiếp đúng mạch, nên cần biết lời hứa đó giữ được bao lâu.
- **Trạng thái:** chưa thử. Repo chưa xử lý thiết lập này. Khảo sát của L2 ghi theo tài liệu Claude Code: phiên bị xóa sau `cleanupPeriodDays`, mặc định 30 ngày.

## Lớn: tạo khác biệt thật, cần plan và chủ dự án duyệt

### L1. Việc song song trong cùng một repo

- **Vì sao:** thông điệp chính là "nhiều việc cùng lúc", nhưng hai việc sửa file trong cùng thư mục hiện phải xếp hàng. Các công cụ cùng loại coi git worktree là thứ phải có.
- **Trạng thái:** giai đoạn 1 code xong nhưng review bảo mật chưa cho gộp (29/12): repo lạ có `includeIf` trong cấu hình git chạy được mã ngoài sandbox khi tạo bản riêng (đã tái hiện). Đã sửa lượt một. Review lần hai (29/12) còn tìm ra một lỗi đua: tiến trình đang chạy trong sandbox ở cùng repo đổi `.git/commondir` ngay sau bước xét thì lệnh của nó chạy ngoài sandbox (đã tái hiện 8/8). Đã sửa lượt hai (30/12): trên macOS và Linux `git` chạy bằng bản cấu hình đã xét; các script tấn công của hai lượt review không còn chạy được lệnh. Đang review lần ba; chưa sang giai đoạn 2, chưa gộp cho tới khi một lượt review bảo mật không còn phát hiện nặng. Chờ chủ dự án quyết: có cho `git` của bản riêng chạy trong sandbox trên macOS trước khi phát hành không (phiên L1 khuyến nghị có). Chủ dự án duyệt giai đoạn 1 và 2 ("L1 chỉ giai đoạn 1 và 2, chưa nới MCP"), nhánh `worktree-l1-worktree`, plan `plans/2026-12-29-worktree.md`. Chốt: người dùng chọn chạy ở bản riêng, không tự động; bản riêng bắt đầu từ commit gần nhất; "Đưa về" đưa thay đổi vào thư mục chính ở dạng chưa commit; chỉ tự xóa bản chưa ai đụng.
- **Chưa duyệt:** giai đoạn 3 và 4. Hai điểm chờ quyết sau khi dùng thử: card con có bản riêng không (đổi một luật ở UI-SPEC mục 3), và máy chủ `.mcp.json` đã đồng ý ở repo gốc có dùng luôn ở bản riêng không (nới một lớp bảo mật). [ARCHITECTURE.md](ARCHITECTURE.md) mục 2 ghi "Git worktree để sau".

### L2. Đưa phiên đang chạy ở terminal lên bàn

- **Vì sao:** người dùng bắt đầu ở terminal rồi muốn theo dõi tiếp ở chỗ dễ nhìn hơn.
- **Trạng thái:** giai đoạn 1 code xong; review độc lập xác nhận không nới lớp bảo mật nào, đã sửa cả năm điểm, test qua trên macOS và Windows, chờ gộp (30/12). Chủ dự án đồng ý 30/12 cho thử với Haiku trên một phiên trong `~/.claude` thật; đang thử. Chủ dự án duyệt 29/12, nhánh `worktree-l2-phien-terminal`, plan `plans/2026-12-29-phien-terminal-len-ban.md`. Chốt: card là bản tách ra, terminal dùng tiếp được; card chưa tự cập nhật theo terminal (giai đoạn 2, để sau); chọn phiên từ ô "Hỏi Claude"; hiện 50 lượt gần nhất. Khảo sát trên macOS kết luận làm được, và an toàn nếu card là một bản tách ra từ phiên terminal; Windows chưa đo. Tab DeskPocket dùng chung thư mục cấu hình với terminal nên về nguyên tắc đọc được phiên, nhưng chưa ai thử.

### L3. Hiện mức dùng của từng tài khoản trên tab

- **Vì sao:** giới hạn gói là điều người dùng Claude Code than nhiều nhất.
- **Trạng thái:** code xong, đã sửa bảy trong tám điểm của review độc lập (điểm còn lại ghi vào mục chưa biết của plan), test qua trên macOS và Windows, chờ gộp (29/12). Chủ dự án đồng ý 30/12 đổi câu ở ca hai tab trùng email thành "Đang trùng tài khoản với tab …, nên hai tab dùng chung một giới hạn"; phiên L3 đang sửa. Nhánh `worktree-l3-muc-dung`, plan `plans/2026-12-29-muc-dung-tai-khoan.md`. Chốt: vòng mảnh quanh chấm của tab, từ 75% thêm con số; dùng hàm hỏi mức dùng còn thử nghiệm của SDK, mất hàm thì chỉ không hiện vòng. Daemon đã nhận `rate_limit_event` (`daemon/translate.js`), giao diện chưa hiện mức dùng.
- **Lưu ý:** chỉ hiện thông tin. Không quảng bá nhiều tab thành cách né giới hạn.

### L4. Lấp khoảng trống so với Claude Code

- **Vì sao:** nguyên tắc của dự án là việc gì làm được trong Claude Code thì trong card cũng phải làm được.
- **Trạng thái:** giai đoạn 1 code xong, đã review và sửa sáu điểm nhẹ; giai đoạn 2 (`/clear`, `/rewind`) code xong, đang review (30/12). Chủ dự án duyệt 29/12, nhánh `worktree-l4-tuong-duong-claude-code`, plan `plans/2026-12-29-tuong-duong-claude-code.md`. Giai đoạn 3a đang bổ sung plan, phiên điều phối đọc trước khi code. Từng phần:
  - `/compact`: giai đoạn 1, chạy thật trong card.
  - `/clear`, `/rewind`: giai đoạn 2. Chốt 29/12: `/clear` mở ô "Hỏi Claude" với đúng thư mục, model, chế độ của card, card cũ ở nguyên; `/rewind` mở card nhánh từ ngay trước câu được chọn, card cũ và file trên đĩa không đổi.
  - Plugin cá nhân: giai đoạn 3a. Chốt 29/12: nạp phần chữ (skill, lệnh); không hook, không máy chủ MCP, không chương trình.
  - `settings.json` của dự án: giữ là không nạp; chỉ nhận luật cấm (`permissions.deny`), giai đoạn 3a.
  - Hook cá nhân: **không làm lúc này** (chốt 29/12). Phiên L4 đo được hook chạy ngoài sandbox và đổi được lệnh sau khi daemon đã xét. Xem lại khi có người cần một hook cụ thể.

### L5. Cài đặt nhẹ hơn

- **Vì sao:** bản hiện tại là file zip và cần Node. Đây là rào cản với người không phải lập trình viên.
- **Trạng thái:** chưa làm. Bản cài desktop thuộc mục chưa quyết; trước khi viết plan phải đọc [ARCHITECTURE.md](ARCHITECTURE.md) mục 11.

### L6. Giao diện tiếng Anh

- **Vì sao:** là điều kiện để ra ngoài nhóm người dùng Việt. README đã có bản tiếng Anh, app và `docs/` thì chưa.
- **Trạng thái:** chưa làm. AGENTS.md ghi việc đa ngôn ngữ để sau MVP.

## Chưa nên tốn công

### K1. Thêm theme, kênh radio, bộ nhân vật

- **Vì sao không:** cuộc nghiên cứu không tìm thấy bằng chứng nào cho thấy mấy thứ này kéo được người dùng. Chúng làm sản phẩm dễ thương hơn, nhưng không phải lý do người ta chọn dùng.
- **Xem lại khi:** các mục Nhỏ đã xong và có người dùng thật hỏi tới.

## Lỗi và việc lặt vặt tìm ra trong lúc làm

Không thuộc mục nào ở trên. Mỗi dòng là một việc nhỏ chờ xếp lịch.

| Mã | Việc | Tìm ra khi | Trạng thái |
|---|---|---|---|
| V1 | Danh sách "Đã đóng" đang mở mà bấm chuột vào nút "Đã đóng" thì không đóng (`focusout` đóng trước, cú bấm mở lại). `Esc` vẫn đóng được. Có sẵn ở `main` | Làm N1, 29/12 | Chưa sửa |
| V2 | `scripts/ui-check.mjs` chập chờn: thỉnh thoảng một cú bấm đầu kịch bản không ăn, trên cả Mac và Windows. Nghi `clickOn` không chờ phần tử đứng yên; chưa chứng minh | Làm N1, 29/12 | Chưa rõ nguyên nhân |
| V3 | Cài đặt lưu ở `localStorage` theo kiểu tab ghi sau cùng thắng: hai tab DeskPocket cùng mở thì theme, âm lượng… có thể ghi đè nhau. Riêng phần thông báo đã được N2 sửa | Review N2, 29/12 | Chưa sửa |
| V4 | Sau khi một card đã nén (`/compact`, L4), quay về bản 16 làm card đó bị ẩn và "Dọn hết" của bản cũ có thể xóa nó. Cần ghi vào ghi chú phát hành | Review L4, 29/12 | Chờ ghi khi phát hành |
| V5 | `daemon/test/changes.test.mjs:202` lúc đỏ lúc xanh trên Windows: `changes.js` nhận ra file đổi bằng giờ sửa và cỡ, mà hai ảnh trong bài cùng 29 byte. Cho hai ảnh khác cỡ là ổn định | Làm L4, 29/12 | Chưa sửa |
