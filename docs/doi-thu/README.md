# Nghiên cứu đối thủ

Kho tra cứu: sản phẩm khác làm gì hay, và DeskPocket lấy hay không lấy, vì sao. Mở lại khi chọn việc cho đợt tiếp theo.

Đây **không phải** danh sách việc. Việc đã quyết làm thì có plan ở [docs/plans/](../plans/) và một dòng trong [CAI-THIEN.md](../CAI-THIEN.md); ở đây chỉ trỏ sang.

## Đối thủ đã xem

| Đối thủ | Là gì | Người dùng nhắm tới | Gần DeskPocket | Xem ngày |
|---|---|---|---|---|
| [Agently](agently.md) | App desktop, agent làm việc văn phòng trên một canvas | Chủ doanh nghiệp nhỏ, dân văn phòng | **Gần nhất** | 2/1/2027 |
| [OpenFactory](openfactory.md) | Điều phối nhiều agent viết code trong terminal; cùng công ty với Agently | Dev | Ít, nhưng nhiều ý hay | 2/1/2027 |
| [Nhóm giao diện cho Claude Code](nhom-claude-code.md) | App chính thức, Orca, OpenCove, Cate, Nimbalyst… | Dev | Vừa | 29/12/2026 |

## Kho tính năng

Trạng thái: **Vào app** (đã có plan) · **Để dành** (hay, chưa tới lúc; cột cuối ghi khi nào xem lại) · **Không theo** (kèm lý do) · **Đã có**.

Mã không đánh lại số. Đổi ý thì sửa trạng thái và ghi ngày.

| Mã | Tính năng | Của ai | Trạng thái | Lý do, hoặc khi nào xem lại |
|---|---|---|---|---|
| D1 | Thẻ xin phép nói rõ việc sắp xảy ra, nút đồng ý mang tên việc ("Send", "Post") | Agently | **Vào app** | [Plan dân văn phòng](../plans/2027-01-02-dan-van-phong.md), phần A |
| D2 | Việc đầu tiên được điền sẵn vào ô nhập | Agently | **Vào app** | Cùng plan, phần B |
| D3 | Bộ việc mẫu theo nghề (bán hàng, vận hành, nghiên cứu) | Agently | **Vào app** một phần | Phần B có 4 việc mẫu chung. Chia theo nghề: xem lại khi biết đồng nghiệp thật sự giao việc gì |
| D4 | Lên lịch bằng lời thường ("mỗi sáng thứ Hai"), không chạy chồng, tự ngưng sau 3 lần không ra kết quả | Cả hai | **Để dành** | Sau đợt dân văn phòng. Việc đã chạy được khi đóng trang; còn thiếu máy thức (L7) |
| D5 | Xem Word, Excel ngay trên bàn | (thiếu sót của mình) | **Để dành** | Đợt kế tiếp. Cần chọn cách đọc file mà không thêm thư viện, hoặc xin phép thêm |
| D6 | Dự báo "với tốc độ này thì bao giờ hết gói" | OpenFactory | **Để dành** | Rẻ: đã có số mức dùng (L3), cần lưu vài mốc đo |
| D7 | Báo "im lặng quá lâu", chỉ báo chứ không dừng | OpenFactory | **Đã có** dạng khác | DeskPocket ngắt bước treo để Claude tìm cách khác ([plan](../plans/2026-12-31-canh-viec-treo.md)) |
| D8 | Một danh sách "cần bạn" cho mọi dự án, việc chờ lâu nhất đứng đầu | Cả hai | **Đã có** một phần | Có nhóm Cần bạn từng bàn và số trên tab. Gộp mọi tab: xem lại khi có người dùng từ 3 tab |
| D9 | "Nhắc tôi ngày mai" cho một việc đang chờ | Agently | **Để dành** | Làm cùng D4, chung cơ chế hẹn giờ |
| D10 | Danh sách điều đã luôn cho phép, gỡ được từng mục | Agently | **Để dành** | Điều cho phép hiện chỉ sống trong một card. Cần khi có cho phép lâu dài |
| D11 | Dòng chào: "6 việc cần bạn · 3 đang chạy · 31 đã xong hôm nay" | Agently | **Để dành** | Hợp tính cách của bàn. Xem lại khi làm lại thanh Việc của bạn |
| D12 | Nhờ agent thứ hai review trước khi báo xong | OpenFactory | **Để dành** | Phục vụ dev nhiều hơn dân văn phòng |
| D13 | Đọc lịch sử trò chuyện để gợi ý việc hay lặp lại | Agently | **Để dành** | Đọc chuyện riêng tư, phải xin phép rõ. Xem lại sau D4 |
| D14 | Bản thử trên web, bấm được, dữ liệu mẫu | Cả hai | **Để dành** | Đã có `?mock`. Làm khi chuẩn bị giới thiệu ra ngoài |
| D15 | Bản điện thoại | Agently | **Đã có** dạng khác | Mở bàn từ điện thoại qua mạng ([plan](../plans/2026-12-29-dien-thoai.md)) |
| D16 | Quy trình viết bằng file markdown (vai, bước, kiểm tra, giới hạn) | OpenFactory | **Không theo** | Bắt người dùng học một ngôn ngữ riêng |
| D17 | Tự đổi sang tài khoản khác khi hết gói | OpenFactory | **Không theo** | Rủi ro với điều khoản dùng gói của Anthropic, xem [nhom-claude-code.md](nhom-claude-code.md) |
| D18 | Kết nối riêng cho hàng chục ứng dụng (83 ứng dụng) | Agently | **Không theo** | DeskPocket trung lập, dùng MCP qua một cơ chế chung (chốt 25/12) |
| D19 | Chợ agent, thuê agent | Agently | **Không theo** | Ngoài phạm vi một bàn làm việc cá nhân |
| D20 | Bộ nhớ chung của công ty | Agently | **Không theo** lúc này | Cần server và tài khoản nhóm; dịch vụ hosted chưa quyết |

## Cách ghi

1. Mỗi đối thủ một file `<tên>.md`, theo khung: **Là gì · Hay ở đâu · Yếu ở đâu · So với DeskPocket · Chưa kiểm**.
2. Đầu file ghi **ngày xem, bản đã xem, xem bằng cách nào** (đọc tài liệu, đọc mã, bấm thử, cài thật). Lời quảng cáo của họ thì ghi là lời của họ.
3. Tính năng đáng nhớ thì thêm một dòng vào bảng trên. Dòng "Để dành" phải có điều kiện xem lại, không để "sau này".
4. Lấy ý tưởng, **không chép** mã, hình, nhân vật hay câu chữ của họ (AGENTS.md mục 5).
5. Repo công khai: chỉ ghi điều kiểm được, không chê bai, không ghi chiến lược riêng.
6. Thông tin quá 3 tháng thì coi là cũ: xem lại trước khi dựa vào.
