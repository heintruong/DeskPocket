@echo off
chcp 65001 >nul
title DeskPocket
pushd "%~dp0"
if not exist scripts\start.mjs (
  echo Chưa giải nén. Bấm chuột phải vào file zip, chọn "Extract All", rồi mở DeskPocket.cmd trong thư mục vừa giải nén.
  pause
  exit /b 1
)
rem Node vừa cài thì cửa sổ mở từ trước chưa thấy nó trong PATH
set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>nul
if errorlevel 1 (
  echo Máy chưa có Node.js. Tải bản LTS ở https://nodejs.org, cài xong thì mở lại DeskPocket.cmd.
  pause
  exit /b 1
)
rem Một dòng: cập nhật thay cả file này lúc nó đang chạy, mà cmd đọc file dần từng dòng
node scripts\start.mjs %* & (if errorlevel 1 pause) & exit /b
