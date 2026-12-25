# Cài DeskPocket trên máy của bạn

Hướng dẫn cho đồng nghiệp dùng Windows. Các lệnh gõ trong **PowerShell** hoặc Windows Terminal, từng dòng một.

## 1. Cần có trước

| Thứ | Ghi chú |
|---|---|
| [Node.js](https://nodejs.org) 24 trở lên | Xem bản đang có: `node -v` |
| [Git](https://git-scm.com) và quyền đọc repo DeskPocket | Chưa có quyền thì hỏi người gửi bạn trang này |

Chỉ cần vậy là cài và xem được bản mẫu. Để làm việc thật thì thêm:

| Thứ | Để làm gì |
|---|---|
| Tài khoản Claude | Đã đăng nhập Claude Code trên máy thì DeskPocket dùng luôn đăng nhập đó |
| Máy chủ MCP bạn cần (không bắt buộc) | Cho Claude dùng công cụ ngoài: Jira, Trello, trình duyệt… |

## 2. Cài

```powershell
git clone https://github.com/heintruong/DeskPocket.git
cd DeskPocket
node scripts/setup.mjs
```

Lệnh cuối kiểm Node và cài thư viện (tải vài trăm MB).

## 3. Chạy

```powershell
node daemon/server.js
```

Mở http://localhost:5180. Giữ cửa sổ lệnh mở khi làm việc; tắt bằng `Ctrl+C`. Bàn được lưu, lần sau mở lại vẫn còn.

- **Xem thử, chưa cần Claude:** mở http://localhost:5180/?mock. Đây là bản mẫu với dữ liệu giả, không gọi Claude.
- **Chưa đăng nhập:** app báo ngay trên bàn, kèm nút **Đăng nhập**.

### Nối công cụ ngoài (MCP)

DeskPocket không kèm công cụ nào. Nó dùng các máy chủ MCP bạn đã cài trong Claude Code, như khi chạy `claude` ở thư mục đó:

- **Của dự án:** dự án có file `.mcp.json` thì lần đầu DeskPocket hỏi có mở không, kèm lệnh sẽ chạy. Dự án lạ thì đọc kỹ rồi mới cho phép.
- **Bạn cài cho một dự án:** `claude mcp add` chạy trong thư mục dự án. Có ở mọi card mở thư mục đó.
- **Bạn cài cho mọi nơi:** thêm `--scope user`. Chỉ loại này có ở card **Không thư mục**.

Ví dụ cài cho mọi nơi. Giữ dấu nháy quanh `'--'`, vì PowerShell có thể bỏ mất nó:

```powershell
claude mcp add --scope user tên-máy-chủ -e TÊN_BIẾN=giá_trị '--' node C:\đường\dẫn\tới\máy-chủ.js
```

Card mới dùng được ngay, không phải khởi động lại DeskPocket. Dùng công cụ nào, lấy task ở đâu thì ghi trong `CLAUDE.md` của dự án: Claude đọc nó khi card mở ở thư mục đó.

## 4. Thử một vòng

1. Nhấn `N`, chọn thư mục dự án của bạn, rồi hỏi: "Dự án này làm gì? Chạy test giúp mình".
2. Claude xin phép trước khi chạy lệnh. Đọc lệnh trên thẻ rồi bấm **Cho phép**.
3. Đã nối công cụ quản lý task (Jira, Trello…) thì hỏi "Việc của tôi hôm nay". Các task hiện thành danh sách, mở một dòng thành card riêng.
4. Lần đầu Claude dùng công cụ ngoài cũng xin phép. Bạn cho phép từng lần, công cụ đó trong cả card, hoặc mọi công cụ của máy chủ đó trong cả card.

## 5. Nên biết

- **Lệnh bạn cho phép chạy với toàn quyền của bạn trên máy**, không có lớp ngăn nào như trên macOS. Dự án lạ thì xem kỹ trước khi cho phép, kể cả `npm test`.
- **"Cho phép mọi công cụ của …" gồm cả công cụ ghi và xóa**, ví dụ sửa hay xóa task. Muốn xem từng lần ghi thì đừng bấm nút đó.
- Công cụ điều khiển trình duyệt có thể dùng trình duyệt thật, với các trang bạn đã đăng nhập. Test trên production thì đọc kỹ từng thẻ.
- Hội thoại lưu dạng chữ thường ở hai chỗ trong thư mục người dùng của bạn: `.deskpocket`, và `.claude` như khi dùng Claude Code. Nội dung chỉ gửi tới Claude và các công cụ bạn cho phép.

## 6. Cập nhật

Tắt DeskPocket trước (`Ctrl+C`), không thì bản cũ vẫn chạy tiếp và để lại file thừa. Rồi trong thư mục DeskPocket:

```powershell
git pull
node scripts/setup.mjs
node daemon/server.js
```

## 7. Khi gặp lỗi

| Thấy | Làm |
|---|---|
| `Cổng 5180 đang bận` | DeskPocket đang chạy ở cửa sổ khác. Không phải thì chạy `node daemon/server.js --port 5190` và mở cổng đó |
| `Cannot find package …` khi chạy | Chưa cài thư viện: `node scripts/setup.mjs` |
| `Chưa cài được thư viện` | Xem lại mạng, chạy lại |
| "DeskPocket thiếu bản Claude Code đi kèm" | Lúc cài bị thiếu file. Tắt DeskPocket, xóa thư mục `daemon/node_modules`, chạy `node scripts/setup.mjs` rồi mở lại |
| "Chưa nối được máy chủ MCP: …" | Chạy `claude mcp list` xem máy chủ đó báo lỗi gì, sửa xong thì hỏi lại |
| Claude nói không có công cụ mà bạn đã cài | Trong thư mục của card, chạy `claude mcp list`. Có mà bị tắt thì bật lại bằng `/mcp` trong `claude`. Dự án khai nó mà bạn đã bấm Từ chối thì mở card mới, app sẽ hỏi lại |

Chưa được nữa thì gửi người phát DeskPocket ảnh màn hình và những dòng trong cửa sổ lệnh. Che token trước khi gửi.
