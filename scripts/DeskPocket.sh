#!/bin/sh
# File để bấm của bản kèm Node, trên Linux và ở chỗ cài của macOS. Cài nếu cần, chạy nền, mở trình duyệt (scripts/launch.mjs); tùy chọn đi theo, ví dụ --port 5190.
# Cả phần chạy nằm trong một khối: cài bản mới thay cả file này lúc nó đang chạy, mà sh đọc file dần từng dòng.
{
  here=$(CDPATH='' cd "$(dirname "$(readlink -f "$0")")" && pwd) || exit 1 # mở qua symlink cũng được
  if [ -f "$here/launch.mjs" ] && [ -f "$here/node" ]; then
    [ -x "$here/node" ] || chmod +x "$here/node" # vài chương trình giải nén làm mất quyền chạy
    "$here/node" "$here/launch.mjs" "$@"
    code=$?
  else
    echo 'Chưa giải nén. Giải nén cả file zip, rồi mở file này trong thư mục vừa giải nén.'
    code=1
  fi
  [ "$code" -ne 0 ] && [ -t 0 ] && { printf 'Nhấn Enter để đóng. '; read -r _; } # mở bằng bấm đúp thì cửa sổ đóng ngay, không kịp đọc lỗi
  exit "$code"
}
