@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 未检测到 Node.js。请先安装 Node.js 20 或更高版本，然后重新运行。
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  echo 首次启动，正在构建墨屿...
  call node scripts\build.mjs
  if errorlevel 1 (
    echo 构建失败，请查看上方错误信息。
    pause
    exit /b 1
  )
)
start "墨屿本地服务" cmd /k "node scripts\start.mjs"
timeout /t 2 >nul
start "" http://127.0.0.1:4173
echo.
echo 墨屿正在 http://127.0.0.1:4173 运行。
echo 请保持"墨屿本地服务"窗口开启；关闭该窗口即停止本地服务。
echo 你的数据保存在浏览器本地，请定期在设置中导出备份。
timeout /t 4 >nul