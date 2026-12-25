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
| `t4c-jira` trong Claude Code | Xem và cập nhật task Jira |
| `bsk` và tiện ích trình duyệt của nó | Cho Claude thử trang web trên trình duyệt của bạn. Kiểm tra: `bsk doctor` |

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

### Nối Jira và trình duyệt

DeskPocket dùng các máy chủ MCP cài trong Claude Code ở **mức người dùng** (`--scope user`). `claude mcp add` mặc định chỉ cài cho một dự án, nên nếu Claude Code dùng được mà DeskPocket thì không, hãy thêm lại:

```powershell
claude mcp add --scope user bsk '--' bsk mcp
```

Với `t4c-jira`, vào thư mục dự án đang dùng nó, chạy `claude mcp get t4c-jira` để xem lệnh và các biến, rồi thêm lại đúng như vậy. Giữ dấu nháy quanh `'--'`, vì PowerShell có thể bỏ mất nó:

```powershell
claude mcp add --scope user t4c-jira -e TÊN_BIẾN=giá_trị '--' node C:\đường\dẫn\tới\máy-chủ.js
```

Card mới dùng được ngay, không phải khởi động lại DeskPocket.

## 4. Thử một vòng

1. Nhấn `N`, hỏi "Việc của tôi trên Jira hôm nay". Lần đầu app hỏi thư mục làm việc: chọn **Không thư mục** nếu chỉ xem Jira và test web. Các task hiện thành danh sách.
2. Mở một dòng thành card riêng, rồi nhờ: "Test task này trên stage".
3. Claude xin phép trước khi dùng trình duyệt. Bạn cho phép từng lần, hoặc cho cả card.
4. Nhờ Claude ghi kết quả vào task. **Mỗi lần ghi vào Jira đều hỏi**, và thẻ hiện đủ nội dung sẽ ghi. Đọc rồi mới bấm Cho phép.

## 5. Nên biết

- `bsk` dùng trình duyệt thật của bạn, với các trang bạn đã đăng nhập. Test trên production thì đọc kỹ thẻ xin quyền, và đừng cho phép cả card.
- Trên Windows, Claude trong DeskPocket không chạy lệnh (terminal) và không mở được file Word, Excel, zip. Hãy gửi PDF, CSV, ảnh hoặc dán chữ.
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
| Card báo "Chưa nối Jira" | `claude mcp get t4c-jira` xem nó có ở mức người dùng (User config) và nối được không. Chưa thì làm theo mục 3 |
| Claude không điều khiển được trình duyệt | `bsk doctor`, làm theo gợi ý nó in ra |

Chưa được nữa thì gửi người phát DeskPocket ảnh màn hình và những dòng trong cửa sổ lệnh. Che token trước khi gửi.
