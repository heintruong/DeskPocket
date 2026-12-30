# Canh lượt treo và lượt chạy quá dài

Chủ dự án duyệt hướng 30/12. Các điểm ghi **[agent chọn]** chưa được duyệt riêng.

## Vì sao

Yêu cầu 30/12: hạn chế việc chạy lạc hướng; test treo thì phải có cách biết; mỗi bước của một chuỗi việc nên có hạn, quá hạn thì xem nó treo hay đang lạc hướng. Từ khi việc chạy tiếp lúc không còn trang nào mở ([plan](2026-12-31-chay-khi-vang.md)), không ai ngồi nhìn để bấm Dừng. Vẫn giữ điều đã chốt 29/12: **không có trần cứng** cho tổng thời gian một lượt.

## Hành vi

Mỗi lượt đang chạy có một đồng hồ canh trong daemon. Hai ngưỡng đứng im, **chủ dự án chốt 31/12** ("Tách hai ngưỡng. Không công cụ nào chạy: 15 phút. Đang có công cụ chạy: 60 phút"): `STEP` 15 phút, `TOOL` 60 phút. Một công cụ MCP có thể chạy im lặng lâu mà không treo; ngắt nó ở 15 phút thì việc không bao giờ xong được. Ngưỡng nhắc tự kiểm [agent chọn]: `CHECK` 30 phút. Đổi bằng `--watch-step <phút>`, `--watch-tool <phút>`, `--watch-check <phút>` của `daemon/server.js`, 0 là tắt riêng cái đó; chưa có ô trong Cài đặt.

1. **Bước treo.** "Động tĩnh" là mọi tin của lượt từ Claude Code trừ `tool_progress` (lệnh treo vẫn phát tin đó); tin của subagent có tính. Không động tĩnh suốt `STEP`, hay suốt `TOOL` khi có ít nhất một công cụ đang chạy, thì daemon ngắt lượt, gửi một **câu cứu** trong cùng session (bước nào, đứng im bao lâu, tìm vì sao, không chạy lại y nguyên, rồi làm tiếp hoặc báo cáo), và ghi một dòng trên card (`watch-cut`). Mỗi câu của người dùng được cứu tối đa 2 lần. Treo lần thứ 3 thì dừng và giữ: card sang `error` mã `stalled`, thông báo lỗi tự đi qua `daemon/notify.js`.
2. **Chạy quá dài.** Quá `CHECK` kể từ câu gần nhất của người dùng hoặc lần nhắc trước thì Claude nhận một **câu kiểm**, không bị ngắt: việc được giao là gì, xong gì, còn gì; lặp một lỗi quá 3 lần hay làm thứ không ai nhờ thì dừng và báo cáo; đúng hướng thì nói một dòng rồi làm tiếp. Card ghi một dòng (`watch-check`). Cứ mỗi `CHECK` một câu.
3. **Đồng hồ đứng** khi card chờ người (quyết định, câu hỏi, kế hoạch) và khi chờ khóa thư mục.
4. **Hai câu này không phải câu của người dùng:** chỉ là dòng ghi chú trong lượt; không thành bong bóng, không về nháp, không vào `unsent`, không làm mốc `/rewind` hay tách nhánh, không đổi tên card; sống qua tải lại, khởi động lại và "Đã đóng".
5. **Máy ngủ rồi thức** không tính là treo.
6. **Tác vụ nền:** xem "Giới hạn".

| # | Đầu vào | Mong đợi |
|---|---|---|
| 1 | lượt có tin đều, tổng dưới `CHECK` | không gì xảy ra |
| 2 | công cụ đang chạy, chỉ có `tool_progress`: quá `STEP` mà chưa tới `TOOL`; rồi quá `TOOL` | chưa ngắt; rồi ngắt, câu cứu chạy trong cùng session, card có dòng `watch-cut` với tên công cụ; không thông báo |
| 3 | không tin nào suốt `STEP` (không công cụ nào đang chạy) | như 2, không có tên công cụ |
| 4 | treo lần 3 sau cùng một câu của người dùng | dừng và giữ, `error` mã `stalled`, không còn trang thì có một thông báo lỗi |
| 5 | người dùng gửi câu mới sau hai lần cứu | số lần cứu tính lại từ 0 |
| 6 | card đang chờ quyết định 2 giờ | không tính; trả lời xong thì đồng hồ chạy lại từ lúc đó |
| 7 | đang chờ khóa thư mục | không tính |
| 8 | subagent chạy lâu, tin của nó chảy đều | không treo |
| 9 | lượt chạy liên tục quá `CHECK` | một câu kiểm, card có dòng `watch-check`, mốc tính lại |
| 10 | lượt xong trước khi Claude đọc câu kiểm | không có câu kiểm, không tự mở lượt mới, không có dòng ghi chú |
| 11 | người dùng gõ thêm câu lúc đang chạy | mốc `CHECK` tính lại từ đó |
| 12 | bấm Dừng lúc câu kiểm sắp tới, hoặc lúc câu cứu đang chạy | như Dừng thường; không còn gì tự chạy sau đó |
| 13 | tắt daemon lúc câu cứu đang chạy; mở lại | card "dừng lúc tắt" như cũ; câu cứu không vào nháp |
| 14 | tải lại trang, mở lại từ "Đã đóng", `/rewind`, tách nhánh trên card từng có ghi chú | ghi chú còn đúng chỗ; mốc rewind và nhánh con chỉ theo câu của người dùng |
| 15 | mọi ngưỡng bằng 0 | không canh gì, hành vi như trước việc này |
| 16 | nhịp đồng hồ tới trễ (máy ngủ 1 giờ) | không ngắt ngay; tính tiếp từ lúc thức |
| 17 | `interrupt()` không được trả lời (Claude Code chưa nhận prompt) | theo đúng đường hủy của nút Dừng, vẫn tới được câu cứu hoặc `stalled` |
| 18 | Plan mode, card "Không thư mục", card ở bản riêng | như card thường |
| 19 | `--watch-step` / `--watch-tool` / `--watch-check` sai (âm, chữ, thiếu số, quá 1440) | daemon báo rồi thoát, như các tùy chọn sai khác |
| 20a | im 14 phút không công cụ, rồi công cụ bắt đầu và im tiếp 20 phút | không ngắt: `tool_use` đã tính lại khoảng im |
| 20b | công cụ im 50 phút rồi trả kết quả, sau đó im không công cụ | ngắt ở 15 phút sau kết quả, không có tên công cụ |
| 20c | hai công cụ cùng chạy, một cái xong | cái còn lại vẫn theo `TOOL` |
| 20d | `TOOL` 0, `STEP` còn bật | công cụ đang chạy thì không bao giờ ngắt; không công cụ thì vẫn 15 phút |
| 20e | `STEP` 0, `TOOL` còn bật | ngược lại |

Ca test: `daemon/test/watch.test.mjs`; phần ghi và phần trang ở `scripts/wire-test.mjs`, `record-test.mjs`, `bridge-test.mjs`.

## Điều tra trước khi làm

Đo 31/12 trên macOS, Claude Code đi kèm SDK 0.3.355, API giả.

- **Bash tự cắt lệnh lâu, nhưng không giết.** Mặc định 2 phút, tối đa 10 phút cho lệnh chạy thường (mô tả công cụ); hết giờ thì lệnh bị **chuyển xuống nền** và Claude đi tiếp (đã đo với hạn 4 giây). Suy ra: Bash hiếm khi tự chạm `TOOL`; thứ treo thật là công cụ MCP, mạng, hay model không trả lời. PowerShell chưa đo.
- **`tool_progress`** tới mỗi 30 giây khi lệnh còn chạy, nên không được tính là động tĩnh.
- **`interrupt()`** lúc công cụ đang chạy, hay lúc API đứng im: có `result` với `terminal_reason` là `aborted_tools` hay `aborted_streaming`; prompt còn mở thì câu đẩy vào ngay sau đó chạy tiếp trong cùng tiến trình, cùng session. Kết quả Claude Code ghi cho công cụ bị ngắt là "người dùng không muốn làm việc này, hãy dừng và chờ", nên câu cứu phải nói rõ không phải người dùng.
- **Hook `PostToolUse`, `PostToolUseFailure`** trả `additionalContext` thì Claude đọc ngay ở lần gọi model kế tiếp.

## Cách làm

- **`daemon/watch.js`:** ngưỡng, đồng hồ thuần (`createClock`), lời câu cứu và câu kiểm. Mỗi 10 giây một nhịp; nhịp tới trễ hơn 30 giây thì bỏ khoảng đó.
- **Câu cứu** đi trong cùng tiến trình: `daemon/sessions.js` nuốt `result` do ngắt, đẩy câu cứu vào prompt đang mở, giữ nguyên lượt, khóa thư mục và chữ Claude đã nói. `interrupt()` không có hồi âm sau `stopMs`, hay Claude Code chưa nhận prompt, thì hủy tiến trình rồi `start` mở tiến trình mới cho **chính lượt đó**: nối session và gửi câu cứu, hoặc chạy lại câu gốc nếu Claude chưa làm gì. Điểm nối session và danh sách việc của lượt đi theo sang tiến trình mới, nên Dừng, tắt daemon hay treo tiếp trước khi nó kịp nói gì thì vẫn nối lại được.
- **Câu kiểm** đi qua hook `PostToolUse` thay cho hàng chờ [agent chọn]: Claude đọc nó cùng kết quả công cụ vừa xong. Không có gì nằm chờ nên không có gì phải rút khi lượt xong hay bị dừng, và nó không bao giờ mở một lượt mới. Dòng ghi chú chỉ hiện khi câu đã thật sự được đưa.
- **Ghi chú** là tin `watch {card, code, tool?, min}` thành một sự kiện `{k: 'watch'}` của lượt đang chạy (`src/record.js`), như dòng nén ngữ cảnh. Không tạo lượt mới, nên tên card, `/rewind` và tách nhánh tự đúng.
- **Có câu của người dùng đang chờ lúc bước treo [agent chọn]:** ngắt, rồi câu đó đi tiếp thay cho câu cứu. Đó là ý mới nhất của người dùng, mà hai câu đưa cùng lúc thì Claude Code gộp lại và có thể bỏ sót một.
- **Lượt `/compact` treo [agent chọn]:** `stalled` ngay, vì không có việc dở để làm tiếp.

## Giới hạn

- **Tác vụ nền** (`run_in_background`) không làm card kẹt ở "đang làm": Claude trả lời xong thì có `result` ngay và card báo xong (đã đo). Nhưng tiến trình Claude Code còn sống tới khi lệnh nền xong, theo mô tả công cụ là tối đa 2 giờ, mặc định 30 phút. Suy ra từ code: trong lúc đó khóa thư mục và một trong ba chỗ chạy vẫn bị giữ, nên card khác cùng thư mục phải chờ, và đồng hồ canh đã nghỉ. Có từ trước, ngoài phạm vi plan này.
- **Câu kiểm cần một công cụ vừa xong.** Lượt chỉ viết chữ, không gọi công cụ nào, thì không được nhắc.
- Đồng hồ không phân biệt được bước **chậm thật** với bước treo: một công cụ MCP chạy im lặng hơn 60 phút sẽ bị ngắt. Cần thì nâng `--watch-tool`.
- Bước bị ngắt trước khi Claude nói gì mà tiến trình phải hủy hẳn: ảnh kèm câu đó không còn, Claude được báo là file không còn.
