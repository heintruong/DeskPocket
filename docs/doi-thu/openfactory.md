# OpenFactory

**Xem ngày 2/1/2027**, bản 1.35.0, bằng cách đọc [trang giới thiệu](https://openfactory.agently.dev), [README, tài liệu và mã nguồn](https://github.com/AgentlyLabs/OpenFactory). **Chưa chạy thử.**

## Là gì

Chương trình trong terminal để điều phối nhiều agent viết code (Claude Code, Codex…) trên nhiều tài khoản. Giấy phép MIT, JavaScript, không dùng thư viện ngoài. Repo tạo ngày 24/12/2026, khoảng 1.600 sao sau 9 ngày. Cùng công ty với [Agently](agently.md).

Cần Git, Node 18 trở lên, và quen dùng terminal.

## Hay ở đâu

- **Ai đang làm gì** chia bốn nhóm: cần bạn, im lặng quá lâu (mặc định 5 phút), đang làm, xong. Im lặng thì chỉ báo, không tự dừng.
- **Một danh sách cần bạn cho mọi dự án**, việc chờ lâu nhất đứng đầu. Câu trả lời cho một câu hỏi đã cũ thì bị từ chối.
- **Mức dùng từng tài khoản** có đường 7 ngày và dự báo bao giờ hết gói nếu giữ tốc độ này.
- **Quy trình:** một agent làm, agent thứ hai kiểm; mỗi bước bàn giao theo ba mục Đã làm, Đã kiểm, Còn mở; một bước không lặp quá 3 lần; gộp code luôn để người quyết.
- **Chạy theo lịch**, không chạy chồng, tự ngưng sau 3 lần không ra kết quả.
- **Nói thật về giới hạn:** tự công bố phép đo cho thấy cách của họ mất 571 giây so với 150 giây của Claude Code thường ở một app nhỏ, và hai bên đều đạt 6/6.

## Yếu ở đâu

- Chỉ hợp với dev: terminal, Git, file cấu hình.
- Trên Windows có lệnh từ chối chạy, và tài liệu ghi vài phần chưa thử.
- Việc nhỏ thì chậm hơn dùng thẳng Claude Code (theo số đo của chính họ).

## So với DeskPocket

Khác người dùng, nên không đua tính năng. Lấy được ý về **trạng thái** (ai cần mình, ai đang im) và **mức dùng** (dự báo hết gói). Phần quy trình và vai là cho dev, và bắt người dùng học thêm.

## Chưa kiểm

- Chưa chạy, nên độ ổn định và các con số trên là lời của họ.
- Số sao tăng rất nhanh, chưa rõ có bao nhiêu người dùng thật.
