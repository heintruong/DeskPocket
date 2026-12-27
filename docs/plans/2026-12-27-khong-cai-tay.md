# Lệnh và công cụ nào cũng dùng được ngay trong card

**Trạng thái:** duyệt 27/12 ("Giờ làm đi, tôi check thành quả, bớt hỏi"). Đã code trên macOS, chưa chạy trên Windows.

## Mục tiêu

Lời chủ dự án (27/12):

- "tôi không muốn làm thủ công, người dùng người ta có biết chạy lên đâu mà bắt làm mấy cái này? phải có cách giúp họ làm thẳng trên app"
- "app này như Claude bản thân nó là công cụ hỗ trợ rộng, không tích hợp sâu cho riêng cái gì hết, nên nó phải hỗ trợ hết"
- "Nên có luôn công tắt auto cho phép mấy cái này trong setting. Bản thân setting đang quá chật, đưa nó thành popup riêng như setting của Claude luôn đi, cho rộng"

**Không làm:** luật theo tên chương trình, tự cài công cụ, tự sửa `~/.claude.json`, đưa tiện ích lên cửa hàng (nạp thư mục bằng tay là đủ lúc này).

**Tiện ích trình duyệt còn cần không:** chỉ cho card Trình duyệt chiếu trực tiếp. Agent điều khiển trình duyệt bằng công cụ gì cũng được, không cần tiện ích này.

## A. Lệnh bị sandbox chặn thì card tự xin chạy ngoài

Trên macOS, lệnh cần nối với chương trình khác trên máy (Docker, trình duyệt, cơ sở dữ liệu…) bị sandbox chặn, và Claude Code được dặn là không có cách ra ngoài. Đổi thành: Claude thử trong sandbox, bị chặn thì tự gọi lại, card hiện thẻ xin chạy **ngoài vùng an toàn**, bấm Cho phép là chạy.

Đo 27/12 trên macOS (Claude Code thật đi kèm SDK, model giả, nhà tạm, lệnh nối vào một socket ngoài thư mục):

| Tình huống | Kết quả |
|---|---|
| Trước đây | Bị chặn. Hướng dẫn của Claude Code nói với Claude là không có cách chạy ngoài sandbox |
| `allowUnsandboxedCommands: true`, lệnh thường | Vẫn trong sandbox; hướng dẫn đổi thành "gọi lại, việc hỏi quyền nằm ở thẻ" |
| Gọi lại với `dangerouslyDisableSandbox`, hook trả `ask` | Thẻ hiện ở cả bốn chế độ quyền. Đồng ý thì nối được, từ chối thì không chạy |
| `cat ~/.claude.json` gọi ngoài sandbox | Vẫn bị luật cấm đọc chặn |
| Haiku thật, một lệnh cần nối với chương trình khác, bấm "mọi lệnh trong card" | Bị chặn, tự gọi lại, thẻ ngoài vùng an toàn hiện một lần; câu sau không hỏi nữa |
| Haiku thật, bật Tự cho phép lệnh | Chạy xong, không thẻ nào |

## B. Tự cho phép

- **Trên thẻ** của lệnh chạy ngoài sandbox (trên Windows là mọi lệnh): nút **Cho phép mọi lệnh trong card**. Chỉ nằm trong bộ nhớ của card đang chạy, như nút của công cụ MCP.
- **Trong Cài đặt → Quyền**, mặc định tắt, cho mọi card ở mọi bàn: **Tự cho phép lệnh** và **Tự cho phép công cụ ngoài (MCP)**. Đổi là có tác dụng ngay với lượt đang chạy, cả lúc tắt.

Trang giữ hai công tắc và gửi cho daemon bằng tin `auto {cmd, mcp}` mỗi khi nối vào và mỗi khi đổi. Daemon chỉ nhớ trong RAM; trang mất kết nối thì về tắt.

| Đầu vào | Kết quả mong đợi |
|---|---|
| Lệnh thường, chưa bật gì | Như cũ: trong sandbox, theo chế độ quyền |
| Lệnh xin ra ngoài, chưa bật gì, kể cả ở "Bỏ qua hỏi quyền" | Hỏi, thẻ nói rõ là chạy ngoài vùng an toàn |
| Đã bấm "mọi lệnh trong card" | Lệnh trong và ngoài sandbox của card đó không hỏi nữa |
| Card khác, nhánh, card mở lại từ "Đã đóng" | Hỏi lại từ đầu |
| Bật **Tự cho phép lệnh** | Mọi lệnh ở mọi card chạy không hỏi, trong và ngoài sandbox |
| Bật **Tự cho phép công cụ ngoài** | Mọi công cụ MCP không hỏi, trừ tên không tách rõ được máy chủ |
| Bật lúc đang có thẻ chờ | Thẻ đó được cho phép luôn |
| Tắt giữa lượt | Lần gọi kế tiếp hỏi lại |
| Đang ở Plan mode | Hai công tắc và "mọi lệnh trong card" không có tác dụng: plan mode chỉ để đọc |
| Lệnh đọc chỗ cất đăng nhập, dù đã bật | Vẫn bị chặn |
| Máy chủ do `.mcp.json` của dự án khai, câu hỏi lựa chọn, duyệt kế hoạch, sửa file | Không đổi: vẫn hỏi như trước |
| Trang gửi "cho cả card" ở thẻ không có nút đó; `auto` có giá trị không phải `true` | Từ chối; coi là tắt |
| Repo tự khai `sandbox` lỏng trong `.claude/settings.json` | Không có tác dụng |
| Trang mất kết nối | Hai công tắc về tắt cho tới khi trang nối lại |
| Card "Không thư mục" | Không có lệnh, như cũ |

**Lớp bảo vệ bị nới:**

1. Lệnh đã được cho phép ngoài sandbox chạy với toàn quyền của người dùng: ghi được ngoài thư mục dự án, và chương trình nó gọi đọc được cả chỗ cất đăng nhập (luật cấm đọc chỉ chặn lệnh đọc thẳng). Windows đang ở mức này từ 25/12.
2. Hai công tắc bật từ giao diện. Bật cả hai cùng "Tự nhận sửa file" thì gần như "Bỏ qua hỏi quyền", thứ trước nay chỉ bật được bằng `--allow-bypass`. Vì vậy mặc định tắt, và chỗ bật nói rõ hậu quả.

## C. Cài đặt thành popup rộng

Hộp thoại giữa màn hình, danh mục bên trái, nội dung bên phải: Tài khoản, Giao diện, Quyền, Trình duyệt, Thông báo, Nhân vật. Mọi cài đặt cũ giữ nguyên chức năng. Màn hình hẹp thì danh mục lên trên.

## Các bước

- [x] **1.** A và B: `daemon/`, `src/wire.js`, `src/bridge.js`, thẻ xin quyền; test cho mọi dòng của bảng. Phiên chính.
- [x] **2.** C: `src/panel.js`, CSS. Phiên phụ.
- [x] **3.** Chạy cả hai với nhau, thử thật bằng Haiku, xem sáng và tối, tài liệu. Phiên chính.
