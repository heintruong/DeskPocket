# Bốn lỗi khi dùng thử (27/12)

Chủ dự án thử card thật (Haiku, "Tự nhận sửa file") và gặp bốn lỗi. Ba lỗi đầu đã sửa; lỗi 4 mới sửa phần chắc chắn, còn chờ thử với Chrome thật.

## 1. "Quyền gì cho phép một lần rồi thì đừng hỏi nữa"

Nguyên nhân: chỉ thẻ của công cụ MCP và của lệnh ngoài sandbox có nút cho cả card. WebSearch hỏi hai lần một lượt, lệnh thường hỏi ba lần.

Sửa ở `permit` và `may` (`daemon/sessions.js`), chỗ mọi thẻ xin quyền đi qua. Test: `daemon/test/outside.test.mjs`.

| Đầu vào | Kết quả mong đợi |
|---|---|
| Thẻ WebSearch, bấm "Cho phép" | Chạy một lần, lần sau vẫn hỏi |
| Thẻ WebSearch, bấm "Cho phép công cụ này trong card" | WebSearch của card đó thôi hỏi, kể cả ở Plan mode; WebFetch, lệnh, sửa file vẫn hỏi; card khác vẫn hỏi |
| Thẻ lệnh thường (trong sandbox), bấm nút cho cả card | Lệnh trong sandbox của card đó thôi hỏi |
| Như trên, rồi lệnh xin ra ngoài sandbox, hoặc chạm đường dẫn ngoài thư mục | Vẫn hỏi |
| Thẻ lệnh ngoài sandbox, bấm "mọi lệnh trong card" | Như trước: mọi lệnh của card thôi hỏi |
| Thẻ lệnh ở Plan mode | Không có nút; trang tự gửi "cả card" thì là từ chối |
| Thẻ sửa file | Không có nút (đã có chế độ "Tự nhận sửa file"; sửa ra ngoài thư mục phải hỏi từng lần); gửi "cả card" là từ chối |
| Trả lời lạ (`'server'` ở thẻ lệnh, số, mảng…) | Từ chối |

Lớp bảo vệ bị nới: lệnh thường và công cụ dựng sẵn (tìm web, mở trang) trước đây lần nào cũng hỏi, nay hỏi tới khi người dùng tự bấm cho cả card. Chỉ trong card đó, chỉ lần chạy daemon đó. Không thêm công tắc nào ở Cài đặt.

## 2 và 3. Card không biết dùng trình duyệt của người dùng, không tìm công cụ có sẵn

Nguyên nhân: card chỉ nạp `CLAUDE.md` và skill của dự án, nên không thấy skill và lời dặn riêng của người dùng trong `~/.claude`, thứ Claude Code ở terminal vẫn thấy. Không viết luật riêng cho công cụ nào: nạp đúng thứ người dùng đã tự đặt.

| Đầu vào | Kết quả mong đợi |
|---|---|
| `~/.claude/CLAUDE.md` có chữ | Chữ đó đi kèm lời hướng dẫn chung của card mới |
| `~/.claude/skills/x/SKILL.md` | Card có skill `x`, là bản chép nằm ngoài `~/.claude` |
| Skill gọi Read vào file phụ của nó (bản chép) | Được, không hỏi |
| Read thẳng vào `~/.claude/skills/…`, `~/.claude/.credentials.json` | Vẫn bị chặn |
| Skill của dự án trùng tên | Skill của dự án thắng |
| Thư mục trong `skills` không có `SKILL.md` | Bỏ qua |
| `SKILL.md` đổi | Lượt kế chép lại; không đổi thì không chép |
| `~/.claude/settings.json`, hook, plugin, rules | Vẫn không nạp |
| Tab khác (`~/.claude-<tên>`) | Lấy ở thư mục của tab đó |

Lớp bảo vệ bị nới (quyết định 22/12, ARCHITECTURE mục 2 và Q3): chữ do chính người dùng viết trong `~/.claude` nay vào card. Repo lạ vẫn không tự chạy mã hay đổi quyền được. Test: `daemon/test/sessions.test.mjs`, và `daemon/test/locks-real.test.mjs` với Claude Code thật.

Giới hạn: `@file` trong `CLAUDE.md` của người dùng không được theo; skill của plugin không nạp; card cũ giữ lời hướng dẫn cũ.

## 4. bsk chạy mà không có card Trình duyệt

Đã đo trên Chrome thật của chủ dự án, qua bsk (27/12). Tiện ích đã cài và trả lời đúng; gắn chung một tab với bsk thì vẫn có hình, bsk không bị ảnh hưởng. Có hai nguyên nhân:

1. **Công tắc đang lưu là tắt** (`live: false` trong cài đặt của trang). Mặc định cũ là tắt, và app không nói gì. Nay mặc định bật: cài tiện ích đã là đồng ý. Máy đã lưu giá trị cũ thì giữ giá trị đó.
2. **bsk giữ tab qua nhiều lượt.** Tab đã bị điều khiển từ trước khi card chạy công cụ thì bị bỏ qua (dòng "DevTools" của plan card Trình duyệt), nên lượt sau dùng lại tab đó là không có card. Nay tiện ích báo `moved` khi một tab như vậy đổi địa chỉ; đúng lúc một card đang chạy công cụ thì tab thuộc card đó. Bảng ở plan card Trình duyệt, test ở `scripts/live-test.mjs`. Tiện ích lên bản 2: phải bấm tải lại ở `chrome://extensions`, Cài đặt → Trình duyệt nhắc việc này.

Chấp nhận: bạn mở DevTools ở một tab rồi tự chuyển trang đúng lúc card đang chạy lệnh thì tab đó bị nhận nhầm; đóng card Trình duyệt là dừng.

Chưa thử: cả vòng với card thật sau khi tải lại tiện ích; Claude in Chrome; Edge; Windows.
