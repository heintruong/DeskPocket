#!/bin/sh
# macOS: bấm đúp file này. Linux: ./DeskPocket.command. Cài nếu cần, chạy, mở trình duyệt (scripts/start.mjs); tùy chọn đi theo, ví dụ --port 5190.
# Cả phần chạy nằm trong một khối: cập nhật thay cả file này lúc nó đang chạy, mà sh đọc file dần từng dòng.
{
  cd "$(dirname "$0")" || exit 1
  wait_key() { [ -t 0 ] && { printf 'Nhấn Enter để đóng. '; read -r _; }; } # bấm đúp thì cửa sổ đóng ngay, không kịp đọc lỗi
  if [ ! -f scripts/start.mjs ]; then
    echo 'Chưa giải nén. Giải nén file zip, rồi mở DeskPocket.command trong thư mục vừa giải nén.'
    wait_key; exit 1
  fi
  # Cửa sổ mở bằng bấm đúp không đọc cấu hình shell: thêm các chỗ Node hay được cài
  PATH="$PATH:/usr/local/bin:/opt/homebrew/bin:$HOME/.local/bin"
  if ! command -v node >/dev/null 2>&1; then
    echo 'Máy chưa có Node.js. Tải bản LTS ở https://nodejs.org, cài xong thì mở lại DeskPocket.command.'
    wait_key; exit 1
  fi
  node scripts/start.mjs "$@"
  code=$?
  [ "$code" -ne 0 ] && wait_key
  exit "$code"
}
