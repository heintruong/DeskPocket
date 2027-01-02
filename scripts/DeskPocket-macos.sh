#!/bin/sh
# Chương trình chính của DeskPocket.app (scripts/pack.mjs đặt vào Contents/MacOS/DeskPocket). Không có Terminal nào, nên lỗi phải hiện bằng hộp thoại.
cd "$(dirname "$0")/../Resources" || exit 1
said=$(./node launch.mjs 2>&1) && exit 0
osascript -e 'on run a' -e 'display alert "DeskPocket chưa chạy được" message (item 1 of a) as critical' -e 'end run' "$(printf '%s' "$said" | tail -n 12)"
exit 1
