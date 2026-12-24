# Gửi ảnh và file cho Claude

Trạng thái: **đã duyệt** (24/12), cả ba điểm theo đề xuất: đường `POST /blob`; ảnh, PDF và file chữ; thả vào chỗ trống thì mở ô "Hỏi Claude". Làm ngay sau card Tiến độ, trên nhánh `feat/gui-file` từ `main`.

## Hiện nay

- Ô "Hỏi Claude" có nút kẹp giấy nhưng chỉ giữ **tên file**; daemon nhận `cfg.images` rồi ghi dòng "Ảnh chưa được gửi ở bản này".
- Ô nhập trên card chỉ nhận chữ. Không chỗ nào nhận kéo thả hay dán.
- `POST /msg` giới hạn 1 MB (`MAX_BODY`), nên ảnh không đi chung với tin được.
- Daemon đẩy câu hỏi cho SDK ở `openPrompt().push` với `content` là chuỗi. SDK nhận `content` là mảng khối (chữ, ảnh, tài liệu), nên không cần công cụ mới cho Claude.

## Sẽ có gì

1. **Ba cách đính, ở cả hai ô nhập** (ô "Hỏi Claude" và ô trên card, kể cả khung mở rộng):
   - nút kẹp giấy mở hộp chọn file của máy;
   - kéo file từ máy thả vào card hoặc vào ô "Hỏi Claude";
   - dán ảnh từ clipboard vào ô nhập.
2. **Loại file bản đầu:** ảnh (PNG, JPEG, GIF, WebP), PDF, và file chữ (mã nguồn, `.md`, `.txt`, `.json`, `.csv`…). File khác bị từ chối ngay ở giao diện với một câu nói rõ lý do.
3. **Giới hạn:** mỗi file tối đa 5 MB, mỗi câu tối đa 10 file và 20 MB. Vượt thì không đính, có báo.
4. **Trước khi gửi:** mỗi file là một thẻ nhỏ trên ô nhập, ảnh có hình thu nhỏ, có nút gỡ. Đang tải lên thì thẻ mờ và nút gửi chờ.
5. **Sau khi gửi:** bong bóng câu hỏi trong card hiện các thẻ đó (ảnh thu nhỏ, bấm để xem lớn; file khác chỉ tên). Câu Claude chưa đọc mà bị trả về ô nhập thì file đính quay về theo.
6. **Claude nhận:** ảnh thành khối ảnh, PDF thành khối tài liệu, file chữ thành khối chữ có tên file ở đầu. Chạy được ở cả card "Không thư mục", vì không cần công cụ đọc file.

## Cách làm

**Đường tải lên riêng, không nới `/msg`.**
- Thêm `POST /blob` ở daemon: thân là byte thô, qua đúng các lớp hiện có của `/msg` (Host, Origin, cookie token), trần 5 MB mỗi lần. Trả `{id, kind, size}`.
- Daemon tự nhận loại bằng **byte đầu file**, không tin tên hay `Content-Type` trình duyệt gửi. File chữ phải là UTF-8 hợp lệ.
- File nằm trong bộ nhớ daemon, gắn với tab (`acct`). Chưa dùng sau 10 phút thì bỏ; tổng đang giữ có trần (100 MB), đầy thì từ chối. Không ghi ra đĩa.
- Tin `ask` và `prompt` thêm trường `atts: [id]`, thay cho `cfg.images`. `src/wire.js` lên VERSION 6.
- `openPrompt().push` nhận thêm danh sách khối. Daemon lấy file theo id, dựng `content` dạng mảng, rồi bỏ file khỏi bộ nhớ khi Claude Code đã nhận câu (`taken`). Câu bị trả về (`unsent`) thì giữ lại tới hạn 10 phút.
- Lỗi đi bằng **mã**: `att-too-big`, `att-kind`, `att-gone`, `att-full`. Lời tiếng Việt do giao diện chọn. Xóa câu "Ảnh chưa được gửi ở bản này" trong daemon.

**Giao diện.**
- Phần đính file nằm ở một module mới `src/attach.js` (chọn, thả, dán, kiểm loại và cỡ, tải lên, thẻ), dùng chung cho cả hai ô qua `attachInput` trong `src/controls.js`. Logic thuần (nhận loại theo đuôi và byte đầu, cộng giới hạn) có test `scripts/attach-test.mjs`.
- Hình thu nhỏ là `data:` URL do trình duyệt tự tạo từ file, **không đổi CSP** (`img-src 'self' data:` đã có).
- `desk.turn` nhận thêm `atts: [{name, kind, thumb?}]` để vẽ thẻ trong bong bóng; mock (`src/mock.js`) nhận và hiện lại như daemon thật.
- Thả file: card sáng viền khi kéo file vào, theo token có sẵn; không thêm màu cứng.

## Không làm ở bản này

- Thu nhỏ ảnh lớn trước khi gửi. Ảnh quá 5 MB bị từ chối, chưa tự nén.
- ~~File nhị phân khác (Word, Excel, zip, video, âm thanh).~~ Đã duyệt làm ở phần bổ sung "File loại khác" cuối plan.
- Lưu file đính qua lần tải lại trang: thẻ trong bong bóng mất hình thu nhỏ sau khi tải lại, cho tới lát 3 (lưu trữ). Phía Claude thì ảnh vẫn nằm trong session.
- Kéo thả thư mục, và kéo file từ card này sang card khác.

## Điểm cần chủ dự án quyết

1. **Đường `POST /blob` mới ở daemon.** Đây là thêm một cửa vào, có đủ các lớp bảo mật như `/msg`, trần 5 MB. Cách khác là nâng trần `/msg` lên khoảng 30 MB và gửi base64 trong JSON: ít code hơn nhưng nới một giới hạn đang có. Đề xuất: `/blob`.
2. **Loại file bản đầu:** ảnh, PDF, file chữ như trên, hay chỉ ảnh trước. Đề xuất: cả ba, vì phần khó (tải lên, thẻ, kéo thả) dùng chung.
3. **Thả file vào chỗ trống của bàn** (không trúng card nào): mở ô "Hỏi Claude" với file đã đính, hay không làm gì. Đề xuất: mở ô "Hỏi Claude".

## Các việc

- [x] **1. Daemon nhận file:** `POST /blob`, kho trong bộ nhớ (hạn, trần), nhận loại theo byte đầu, mã lỗi. Test: sai Origin, thiếu token, quá cỡ, loại lạ, hết hạn, đầy kho, tab khác không lấy được file.
- [x] **2. Daemon gửi cho Claude:** `atts` trong `ask`/`prompt`, dựng khối, bỏ file khi `taken`, giữ khi `unsent`. Wire VERSION 6. Test với `query` giả: đúng khối, đúng thứ tự, câu gõ thêm giữa lượt.
- [x] **3. Giao diện đính file:** `src/attach.js`, nút kẹp giấy ở cả hai ô và khung mở rộng, kéo thả, dán, thẻ, giới hạn, lời báo lỗi. `scripts/attach-test.mjs`.
- [x] **4. Hiện trong card:** thẻ trong bong bóng câu hỏi, xem ảnh lớn, trả về ô nhập khi `unsent`; mock.
- [ ] **5. Thử thật:** Haiku đọc được ảnh, PDF, file chữ; card "Không thư mục"; ảnh dán từ clipboard; file 5 MB; sáng và tối; console sạch.
- [ ] **6. Tài liệu và review:** `docs/ARCHITECTURE.md` (đường `/blob`, kho file), `docs/UI-SPEC.md`, `docs/DESIGN.md`, `AGENTS.md` (bỏ "gửi ảnh" khỏi "chưa có", thêm script test); review độc lập, soi kỹ phần bảo mật của `/blob`.

## Tiến độ

24/12: xong việc 1–4 và phần tài liệu của việc 6 trên nhánh `feat/gui-file`, chưa commit. Review độc lập và lần thử Claude thật đầu tiên: xem mục Kết quả. Khác plan:

- Tin `retry` cũng mang `atts`, vì Claude Code nhận câu là daemon bỏ file: trình duyệt giữ file, tải lên lại rồi mới Thử lại.
- Tên file và id tab đi trong header `dp-name`, `dp-acct` của `/blob`.
- Phần nhận loại và các con số giới hạn nằm ở `src/wire.js` để hai bên dùng chung; phần vẽ thẻ nằm ở `src/att-view.js`, vì lit-html không nạp được trong Node mà cầu nối và test cần `src/attach.js`.
- Loại chỉ xét theo nội dung, không theo đuôi. Giao diện từ chối thêm ảnh hỏng và ảnh quá 8000 px mỗi cạnh (giới hạn của Claude API).

## Kết quả thử và review (24/12, phiên chính)

- **Claude thật (Haiku):** đọc đúng ảnh, file chữ và PDF dán vào ô soạn; ảnh 3,5 MB và 4,6 MB dán vào ô trên card đều đọc được, nên giữ trần 5 MB.
- **Review:** không thấy lỗ hổng ở `/blob` hay kho file. Đã sửa theo review: file không kẹt khi có lỗi sau lúc giữ, mọi lỗi của `/blob` đi bằng mã, mã riêng cho quá số file và quá tổng cỡ, ảnh mang tên tới Claude, báo Claude khi file của câu bị dừng không còn.

**Giới hạn đã biết, chưa xử lý:**
- Lịch sử session được gửi lại mỗi lượt, nên nhiều file lớn dồn trong một card có thể vượt trần yêu cầu của API (khoảng 32 MB). Đo 24/12 (Haiku 5.5, macOS): 12 ảnh PNG nhiễu, tổng 52 MB, qua ba lượt trong một session (mỗi lượt khoảng 17 MB) đều chạy, không vượt trần. Chưa đo với PDF lớn.
- PDF chỉ nhận theo byte đầu. PDF hỏng, có mật khẩu hay quá dài thì Claude Code báo lỗi; đã thử PDF hỏng: Claude Code tự gỡ tài liệu, báo lỗi gọn, card dùng tiếp được.

**Chưa thử:** kéo thả bằng chuột thật, hộp chọn file của máy, và dòng báo Claude về file không còn. Card "Không thư mục": đã thử 24/12 ca từ chối file loại khác (`.xlsx`).

## Bổ sung: file loại khác (đã duyệt 24/12; xong B1–B4)

Chủ dự án: "claude hay agent nhận file gì thì chúng ta nên nhận file đấy". Phần trên phủ loại model đọc thẳng (ảnh, PDF, chữ). Phần này thêm loại agent xử lý bằng công cụ: Word, Excel, zip, notebook, âm thanh, video và mọi file khác.

**Ba điểm đã duyệt, đổi so với phần trên:**
1. **Ghi file ra đĩa.** Phần trên chốt "chỉ trong bộ nhớ"; file loại khác buộc phải nằm trên đĩa để Claude mở bằng `Read` hoặc lệnh.
2. **Claude đọc thư mục đính kèm của chính card đó mà không hỏi quyền.** Chỉ thư mục đó, chỉ đọc.
3. **Chất lượng tùy máy.** Claude đọc bằng lệnh có sẵn trên máy, trong sandbox, không cài thêm. Không hứa đọc được mọi file.

**Hành vi:**
- **Card có thư mục:** file không thuộc ảnh, PDF, chữ được nhận. Daemon ghi vào thư mục tạm riêng của card, nằm ngoài thư mục làm việc. Câu gửi Claude có một khối chữ (tiếng Anh) ghi tên file và đường dẫn. Đóng card, xóa tab hoặc daemon thoát thì xóa thư mục.
- **Card "Không thư mục":** vẫn chỉ nhận ảnh, PDF, chữ, vì card này không có công cụ chạm máy. File loại khác bị từ chối ở giao diện với lời "chọn thư mục để gửi loại file này". Ô "Hỏi Claude" xét theo thư mục đang chọn.
- **Giới hạn:** file loại khác tối đa 50 MB mỗi file. Ảnh, PDF, chữ giữ 5 MB, 10 file và 20 MB mỗi câu. Trần tổng trên đĩa: **200 MB mỗi card, 1 GB cả daemon** (đề xuất của bên làm: bốn file lớn nhất mỗi card, năm card đầy như vậy).
- **Thẻ file** hiện như file chữ (tên, không hình thu nhỏ).

**Cách làm, các điểm phải giữ:**
- Vẫn tải lên qua `POST /blob` với đủ các lớp hiện có; không thêm đường vào mới. Trần thân của `/blob` nâng lên 50 MB, còn trần 5 MB cho ảnh, PDF, chữ thì ép sau khi nhận loại. `/msg` giữ 1 MB.
- File loại khác không giữ trong bộ nhớ: ghi thẳng ra đĩa khi nhận, để 50 MB không nằm trong RAM. Hạn 10 phút cho file chưa dùng vẫn áp dụng.
- Tên file trên đĩa do daemon đặt (id ngẫu nhiên cộng đuôi đã làm sạch), không dùng nguyên tên người dùng đưa; thư mục tạo với quyền chỉ chủ máy đọc (0700), không theo symlink. Tên gốc chỉ đi trong khối chữ gửi Claude, đã qua `cleanName`.
- Quyền đọc không hỏi: mở đúng một ngoại lệ ở chỗ kiểm đọc ngoài thư mục (`daemon/sessions.js`, hàm xét `Read`/`Glob`/`Grep`) cho thư mục đính kèm của chính card; card khác và tab khác không đọc được. Không cho ghi. Lệnh `Bash` đọc được hay không tùy sandbox: kiểm thực tế, nếu phải nới sandbox thì dừng và hỏi.
- Test không ghi vào thư mục tạm thật của máy ngoài thư mục test tự tạo; không đụng `~/.claude*`, `~/.deskpocket`.

**Các việc:**
- [x] **B1. Daemon:** nhận loại "khác", ghi đĩa, trần, hạn, dọn khi đóng card, xóa tab, thoát; khối đường dẫn gửi Claude; ngoại lệ đọc. Test: cách ly card và tab, tên file độc hại (`../`, ký tự điều khiển), symlink, quá cỡ, dọn dẹp, card "Không thư mục" từ chối ở cả daemon.
- [x] **B2. Giao diện:** nhận file loại khác khi card có thư mục, lời từ chối khi không, giới hạn 50 MB, tiến độ tải lên cho file lớn. `scripts/attach-test.mjs`.
- [x] **B3. Thử thật với Haiku** (phiên chính, macOS; đã thử `.zip` và `.xlsx`, chưa thử `.docx`, `.ipynb`): file nằm ở `att/card-…/<uuid>.zip` trong thư mục tạm của daemon. `Bash` trong sandbox đọc được (`unzip -l`, giải nén ra `$TMPDIR` của sandbox), Claude đọc đúng nội dung; ghi vào thư mục đính kèm thì bị chặn (`touch: Operation not permitted`). Lệnh vẫn hiện thẻ xin quyền, đúng phạm vi đã duyệt. `.xlsx` ở card có thư mục đọc đúng, ở card "Không thư mục" bị từ chối; file 49 MB tải lên được, 51 MB bị từ chối.
- [x] **B4. Tài liệu và review:** `docs/ARCHITECTURE.md` (ghi đĩa, ngoại lệ đọc), `docs/UI-SPEC.md`, `AGENTS.md`; review độc lập soi phần ghi đĩa và ngoại lệ đọc.

**Tiến độ 24/12:** xong B1, B2 và phần tài liệu của B4, chưa commit. B3 và review do phiên chính làm, đã sửa theo review. Ghi chú khi làm:

- **`Bash` trong sandbox đọc được thư mục đính kèm mà không phải nới gì**, theo cấu hình: SDK ghi "files can be read unless a deny covers them" và DeskPocket không đặt `denyRead`. Đã xác nhận bằng chạy thật trên macOS 24/12, chưa xác nhận trên Linux. Lệnh vẫn qua thẻ xin quyền, vì ngoại lệ đã duyệt chỉ cho `Read`, `Glob`, `Grep`; `.docx`, `.xlsx`, `.zip` thường phải mở bằng lệnh nên người dùng sẽ thấy thẻ này.
- Daemon chỉ biết card có thư mục hay không khi câu hỏi tới, nên file loại khác vẫn được nhận ở `/blob` rồi mới bị từ chối ở câu hỏi (`att-folder`). Giao diện chặn từ lúc đính.
- File chữ quá 5 MB bị từ chối, không chuyển thành "loại khác".
- Nhánh rẽ ra từ một card không đọc được file đính kèm của card đó, dù lịch sử của nó có nhắc đường dẫn: muốn dùng thì đính lại.
- Mã `att-kind` bỏ; thêm `att-huge`, `att-empty`, `att-disk`, `att-card`, `att-folder`. Wire VERSION 7.

**Giới hạn đã biết của phần này:**
- Phần đang nhận của các upload song song chưa tính vào trần 100 MB trong bộ nhớ (mỗi cái tới 5 MB).
- File chữ 5–50 MB bị ghi hết ra đĩa rồi mới bị từ chối và xóa, vì phải xem hết mới biết là chữ.
- Có sẵn từ trước, ngoài phạm vi nhánh này: `outsideCwd` không nhận ra hai cách viết đường dẫn ra ngoài, là dấu cách ở đầu đường dẫn và mẫu `Glob` `{/a,/etc}/*`. **Đã sửa 24/12** cho cả lớp cách viết này (`readings` trong `daemon/sessions.js`); `inAttached` có cùng điểm mù, cũng đã sửa.
