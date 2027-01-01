@echo off
chcp 65001 >nul
title DeskPocket
if not exist "%~dp0launch.mjs" (
  echo Chưa giải nén. Bấm chuột phải vào file zip, chọn "Extract All", rồi mở DeskPocket.cmd trong thư mục vừa giải nén.
  pause
  exit /b 1
)
rem Một dòng: cài bản mới thay cả file này lúc nó đang chạy, mà cmd đọc file dần từng dòng
"%~dp0node.exe" "%~dp0launch.mjs" %* & (if errorlevel 1 pause) & exit /b
