# Xem mọi file agent làm ra: ảnh, PDF, video, âm thanh

**Trạng thái:** đã duyệt 28/12 (chủ dự án: "Duyệt, làm đi"). Ba giai đoạn xong cùng ngày, chưa commit. Kết quả thử ở cuối file.

## Mục tiêu

Lời chủ dự án (28/12): "thêm xem PDF và ảnh luôn đi, thêm xem video luôn, nói chung claude/agent đẻ ra được cái gì thì xem được cái đó".

Hôm nay chỉ Markdown và HTML có trình xem ([UI-SPEC](../UI-SPEC.md) mục 2). Ảnh, PDF, video mà Claude tạo ra (thường qua lệnh: script Python vẽ biểu đồ, `ffmpeg`, `pandoc`…) chỉ hiện một dòng "nhị phân" hoặc "lớn" trong Thành quả, không mở được.

**Xong là khi:** file nào card tạo hoặc sửa trong thư mục làm việc cũng mở được từ card, theo ba mức:

| Loại | Xem thế nào |
|---|---|
| Ảnh (PNG, JPEG, GIF, WebP, AVIF, SVG), PDF, video (MP4, WebM, MOV), âm thanh (MP3, WAV, M4A, OGG, FLAC) | Ngay trong app |
| File chữ (code, CSV, JSON, log…) | Như cũ: diff trong Thành quả, file mới thì hiện đủ nội dung |
| Mọi loại còn lại (Word, Excel, zip…), hoặc video mà trình duyệt không giải mã được | Ô thông tin (tên, loại, cỡ) và nút **Hiện trong thư mục** |

**Không làm ở bản này** (mỗi dòng là một trần đã biết):

- Vẽ Word, Excel, PowerPoint ngay trong app: cần thêm thư viện, hỏi riêng sau.
- File Claude tạo **ngoài** thư mục làm việc (Desktop, thư mục tạm): Thành quả không theo dõi chỗ đó nên không thấy.
- Nút "mở bằng app của máy": agent tạo được file `.bat`, `.command`, bấm mở là chạy. Chỉ có "Hiện trong thư mục", người dùng tự bấm đúp.
- Lịch sử phiên bản cho file nhị phân: trình xem luôn hiện file đang có trên đĩa.
- Xem file của card đang nằm trong kho "Đã đóng": mở lại card rồi xem.
- Card không có thư mục: như cũ, Claude ở đó không ghi file.

## Người dùng thấy gì

1. Claude **tạo mới** một file ảnh, PDF, video hay âm thanh trong thư mục thì card có thêm một chip, như `.md` và `.html` hiện nay. Tối đa 12 chip loại này mỗi card; quá số đó thì file vẫn nằm trong Thành quả (một script đẻ 500 khung hình không làm ngập card).
2. Trong **Thành quả**, dòng nào là file xem được thì bấm vào là mở trình xem, kể cả file có sẵn mà Claude sửa. Dòng loại khác mở ô thông tin.
3. Trình xem (khung mở rộng có sẵn): ảnh vừa khung, bấm để xem đúng cỡ; PDF bằng trình xem PDF của trình duyệt; video và âm thanh có nút phát, tua được. Nút **Toàn màn hình** dùng lại. Đầu khung luôn có **Hiện trong thư mục**.
4. Ghim ra thành card đi kèm được như tài liệu: ảnh và video hiện hình thu nhỏ, PDF và âm thanh hiện ô biểu tượng kèm tên. Ô nhắn "Hỏi hoặc nhờ sửa…" vẫn có; câu gửi đi nhắc đường dẫn để Claude tự mở file.
5. Claude sửa lại file thì trình xem hiện bản mới. File bị xóa hoặc chuyển chỗ thì hiện "File không còn ở chỗ cũ".
6. Mở lại DeskPocket: chip và dòng Thành quả còn đó, file còn trên đĩa thì vẫn xem được.

Hình thức theo [DESIGN.md](../DESIGN.md): chỉ dùng token, không viết riêng cho chế độ tối, lời văn do giao diện chọn.

## Cách làm

**Byte không đi qua JSON.** Video nặng hàng trăm MB, nên trang lấy file bằng một đường GET mới, theo mẫu `/shot/<id>` đang có:

```
GET /made/<id card>/<đường dẫn tương đối trong thư mục của card>
```

- Daemon không giữ thêm trạng thái: danh sách được phép chính là `changes` và `artifacts` mà card đã lưu.
- Loại file xét theo **chữ ký trong nội dung**, không theo đuôi hay tên (như `fileKind` trong `src/wire.js`). Riêng SVG là chữ nên xét thêm đuôi `.svg`, và chỉ hiện qua `<img>` (script trong SVG không chạy).
- Daemon gửi **mã và dữ liệu**: mỗi dòng `changes` có thêm `kind` (`image`, `pdf`, `video`, `audio`, `other`), `size`, `at` (lúc sửa); file tạo mới loại xem được thì thêm một tin `attach`. Không có câu chữ nào mới trong daemon.
- Giao diện không biết đường `/made`: `src/bridge.js` dựng URL rồi đưa vào `desk.attach(card, {kind, title, path, src})`. `src/mock.js` đưa `src` trỏ vào file mẫu trong `assets/`.
- **Hiện trong thư mục** là một tin mới từ trang, `reveal: [acct, card, path]`, cùng danh sách được phép. Daemon gọi `open -R`, `explorer /select,` hoặc `xdg-open` (thư mục chứa), tham số dạng mảng, không qua shell.

### Lớp bảo vệ bị đụng tới: cần chủ dự án đồng ý

| Thay đổi | Vì sao | Giữ gì để bù |
|---|---|---|
| Thêm đường `GET /made/…` trả byte của file trong thư mục dự án | Không có thì không xem được file lớn | Cookie và cùng nguồn như `/shot`; chỉ file card đã đổi; chỉ bốn loại xem được; `nosniff`; ảnh, video, âm thanh kèm `CSP: default-src 'none'; sandbox` |
| CSP của app: `media-src` thêm `'self'` | `<video>`, `<audio>` phát file từ daemon | Nguồn nhạc radio giữ nguyên, không thêm nguồn ngoài nào |
| Cho PDF từ `/made` được nạp trong `iframe`, không kèm `sandbox` | Trình xem PDF của Chrome, Edge không chạy trong khung sandbox | Chỉ khi chữ ký là `%PDF-`; `frame-src 'self'` vẫn chặn khung chuyển hướng ra ngoài; mọi file khác nạp trong khung vẫn bị 403 |
| Tin `reveal` cho daemon chạy một lệnh của hệ điều hành | Lối ra cho loại không xem được | Chỉ mở thư mục, không mở file; đường dẫn lấy từ danh sách của card, không lấy chữ trang gửi làm tham số tự do |

### Bảng đầu vào → đầu ra (mỗi dòng là một ca test)

**Loại file theo 32 byte đầu** (hàm thuần, cạnh `fileKind`):

| Đầu vào | Kết quả |
|---|---|
| Chữ ký PNG, JPEG, GIF, `RIFF…WEBP` | `image`, đúng mime |
| `ftyp` ở byte 4, nhãn `avif`/`avis` | `image/avif` |
| `ftyp`, nhãn `M4A ` | `audio/mp4` |
| `ftyp`, nhãn `qt  ` | `video/quicktime` |
| `ftyp`, nhãn khác | `video/mp4` |
| `1A 45 DF A3` | `video/webm` |
| `%PDF-` | `pdf` |
| `ID3`, hoặc `FF Ex`/`FF Fx` | `audio/mpeg` |
| `RIFF…WAVE` | `audio/wav` |
| `OggS` | `audio/ogg` |
| `fLaC` | `audio/flac` |
| Chữ bắt đầu bằng `<svg` hoặc `<?xml`, tên `.svg` | `image/svg+xml` |
| Chữ `<svg…`, tên `.txt` | không phải loại xem được |
| File tên `anh.png` nhưng nội dung là HTML | không phải loại xem được |
| `RIFF…AVI `, file trống, file cụt dưới 12 byte | `other` |
| Ảnh quá 40 triệu điểm ảnh (`pixels` của `daemon/shots.js`) | `other` |

**`Range`** (hàm thuần, cỡ file 1000):

| Header | Trả về |
|---|---|
| không có | 200, cả file |
| `bytes=0-` | 206, 0–999 |
| `bytes=100-199` | 206, 100–199 |
| `bytes=900-5000` | 206, 900–999 |
| `bytes=-100` | 206, 900–999 |
| `bytes=1000-` | 416 |
| `bytes=5-2`, `bytes=a-b`, `bytes=0-1,5-6`, đơn vị khác | 200, cả file |

**Đường `/made`**:

| Yêu cầu | Trả về |
|---|---|
| Không có cookie | 401 |
| Từ trang khác (`Origin`, `Sec-Fetch-Site`) | 403 |
| Card không có trên bàn, hoặc thư mục của card không còn | 404 |
| Đường dẫn không nằm trong `changes` hay `artifacts` của card | 404 |
| Đường dẫn có `..`, hoặc là symlink trỏ ra ngoài thư mục | 404 |
| File đã bị xóa | 404 |
| File chữ, hoặc loại `other` | 404 |
| Tên riêng tư (`secret()` của `daemon/sessions.js`) | 404 |
| Ảnh, video, âm thanh, nạp trong `iframe` | 403 |
| Ảnh, video, âm thanh, nạp qua `<img>`, `<video>`, `<audio>` | 200 hoặc 206, mime theo chữ ký, có `sandbox` |
| PDF nạp trong `iframe` | 200, `application/pdf`, không `sandbox` |
| Đường dẫn có dấu cách, tiếng Việt có dấu, `\` trên Windows | 200, đúng file |

**Tin `reveal`**: đường dẫn ngoài danh sách của card, hoặc ra ngoài thư mục → `err`, không chạy lệnh nào. Trong danh sách → đúng một lệnh, đúng tham số cho từng hệ điều hành (test bằng `spawn` giả).

## Thứ tự làm

Theo [AGENTS.md](../../AGENTS.md) mục 4.8, mỗi giai đoạn một session phụ; phiên chính review và chạy thử.

1. **Daemon** (Opus, vì đụng bảo mật): nhận loại theo chữ ký, `changes` có `kind`/`size`/`at`, tin `attach` cho file mới, đường `/made` có `Range`, tin `reveal`, CSP, tăng `VERSION` của `src/wire.js`, test theo ba bảng trên.
2. **Giao diện** (Sonnet): `desk.attach` nhận `src`, bốn loại mới trong trình xem và card đi kèm, dòng Thành quả mở được, ô thông tin cho loại khác, file mẫu trong `?mock` (ảnh và video; PDF thử với daemon thật).
3. **Phiên chính:** review nhánh; chạy thử thật bằng Haiku (nhờ Claude vẽ một biểu đồ PNG, xuất một PDF, dựng một video ngắn); xem bằng mắt ở sáng và tối; chạy test trên Windows qua Dev PC; sửa `docs/UI-SPEC.md` mục 2 và 5, `docs/ARCHITECTURE.md` mục 6 và 7, `README.md`, `README.vi.md`.

## Cần đo trước khi tin

- `explorer /select,` với đường dẫn có dấu cách và dấu phẩy trên Windows.
- Trình duyệt tích hợp của app Claude có trình xem PDF không. Nếu không thì PDF thử bằng Chrome, và ô PDF trong app vẫn có nút Hiện trong thư mục.
- MOV và MP4 mã HEVC: Chrome trên Windows có thể không phát. Khi `<video>` báo lỗi thì đổi sang ô thông tin.

## Lựa chọn của agent (chủ dự án chưa nói, đổi được)

- Chip chỉ cho file **tạo mới**, tối đa 12; file sửa thì mở từ Thành quả.
- PDF dùng trình xem của trình duyệt, không thêm thư viện.
- Có cả âm thanh, vì gần như không tốn thêm gì so với video.
- Card đi kèm của PDF và âm thanh là ô biểu tượng, không nhúng trình xem thu nhỏ.

## Kết quả thử (28/12)

**Đã kiểm:**

- `node scripts/test.mjs` qua hết 18 bài trên macOS và trên Windows (Dev PC, Node 24).
- Chạy thật bằng Haiku trong trình duyệt tích hợp của app Claude, macOS: card tạo PNG, MP4, MP3, PDF và zip bằng lệnh. Bốn chip hiện ra; ảnh, PDF (trong `iframe`, qua CSP của daemon), video (phát và tua), âm thanh đều xem được; zip mở ô thông tin; Thành quả mở được từng dòng; "Hiện trong thư mục" trả `ok`.
- Tải lại trang và khởi động lại daemon: chip còn, ảnh và PDF vẫn nạp được. Xóa file video rồi mở chip: "File không còn ở chỗ cũ".
- Gọi thẳng `/made`: zip, file không có trong danh sách, đường dẫn `..` ra ngoài thư mục đều 404.
- Xem bằng mắt ở sáng và tối.

**Chưa kiểm:**

- Nút **Toàn màn hình**: bấm trong trình duyệt tích hợp thì không vào toàn màn hình và cũng không báo lỗi. Nút tìm đúng phần tử và dùng chung đoạn mã với trang HTML có từ trước, nên nhiều khả năng do trình duyệt đó; cần thử bằng Chrome.
- `explorer /select,` trên Windows thật, và cả luồng xem file trên Chrome, Edge của Windows.
- Video mã HEVC, MOV; file lớn hàng trăm MB.

**Khác plan:**

- Dấu hiệu MP3 bỏ `FF FE` và `FF FF`: `FF FE` là đầu file chữ UTF-16 mà PowerShell hay tạo.
- PDF toàn ký tự ASCII vẫn là nhị phân, để không hiện thành diff chữ.
- Ảnh không đọc được kích thước thành `other`, vì không kiểm được trần điểm ảnh.
- Symlink bị từ chối cả khi trỏ vào trong thư mục.
- Trong Thành quả, file xem được hiện ở khung bên phải thay cho diff, giữ danh sách và phím lên xuống.
- Tài liệu `md`, `html` có đường dẫn cũng có nút Hiện trong thư mục.
- SVG có sẵn mà Claude sửa chỉ hiện diff chữ; SVG tạo mới thì thành chip.
