# lit-html (vendored)

Thư viện vẽ giao diện của DeskPocket (lý do chọn: [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) mục 3).

- Nguồn: gói npm `lit-html@3.3.3` (`npm pack lit-html@3.3.3`), không chạy script nào của gói.
- Giấy phép: BSD-3-Clause, bản gốc ở [LICENSE](LICENSE).
- Ngày chép: 22/12/2026.
- File chép nguyên văn (bản production ESM, mọi import đều tương đối):
  - `lit-html.js`
  - `directive.js` (do `directives/unsafe-html.js` import)
  - `directives/unsafe-html.js`

Các dòng `//# sourceMappingURL` trỏ tới file `.map` không được chép: DevTools có thể cảnh báo thiếu file, vô hại.

Không sửa các file này. Cần nâng bản thì tải lại gói mới và chép đè, ghi lại ở đây.
