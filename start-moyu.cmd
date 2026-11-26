@echo off
setlocal
if exist "%~dp0MoyuDesktop.exe" (
  start "" "%~dp0MoyuDesktop.exe"
  exit /b 0
)
if exist "%~dp0build\desktop\MoyuDesktop.exe" (
  start "" "%~dp0build\desktop\MoyuDesktop.exe"
  exit /b 0
)
echo 未找到桌面程序。
echo 请运行安装包，或在开发目录先执行构建脚本。
pause
