param()

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Build = Join-Path $Root "build\desktop"
$InstallOut = Join-Path $Root "build\installer"
$Csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$Manifest = Join-Path $Root "desktop\app.manifest"
$Icon = Join-Path $Root "desktop\moyu.ico"

New-Item -ItemType Directory -Force $InstallOut | Out-Null

Write-Host "[1/4] 编译安装后延迟启动器"
$LauncherArgs = @(
  "/nologo", "/target:winexe", "/platform:x64", "/codepage:65001",
  ("/win32icon:" + $Icon), ("/win32manifest:" + $Manifest),
  ("/out:" + (Join-Path $Build "MoyuLauncher.exe")),
  "/r:System.dll",
  (Join-Path $Root "installer\MoyuLauncher.cs")
)
if (Test-Path (Join-Path $Build "MoyuLauncher.exe")) { icacls (Join-Path $Build "MoyuLauncher.exe") /setintegritylevel Low | Out-Null; Remove-Item (Join-Path $Build "MoyuLauncher.exe") -Force }
& $Csc @LauncherArgs
if ($LASTEXITCODE -ne 0) { throw "启动器编译失败" }
icacls (Join-Path $Build "MoyuLauncher.exe") /setintegritylevel Medium | Out-Null

Write-Host "[1/4] 编译卸载程序"
if (Test-Path (Join-Path $Build "MoyuUninstall.exe")) {
  icacls (Join-Path $Build "MoyuUninstall.exe") /setintegritylevel Low | Out-Null
  Remove-Item (Join-Path $Build "MoyuUninstall.exe") -Force
}
$UninstallArgs = @(
  "/nologo", "/target:winexe", "/platform:x64", "/codepage:65001",
  ("/win32icon:" + $Icon), ("/win32manifest:" + $Manifest),
  ("/out:" + (Join-Path $Build "MoyuUninstall.exe")),
  "/r:System.dll", "/r:System.Core.dll", "/r:System.Drawing.dll", "/r:System.Windows.Forms.dll",
  (Join-Path $Root "installer\MoyuUninstall.cs")
)
& $Csc @UninstallArgs
if ($LASTEXITCODE -ne 0) { throw "卸载程序编译失败" }
icacls (Join-Path $Build "MoyuUninstall.exe") /setintegritylevel Medium | Out-Null

Write-Host "[2/4] 打包应用载荷"
$Payload = Join-Path $InstallOut "payload.zip"
if (Test-Path $Payload) { Remove-Item $Payload -Force }
if (Test-Path (Join-Path $Build "run-test.cmd")) { Remove-Item (Join-Path $Build "run-test.cmd") -Force }
Compress-Archive -Path (Join-Path $Build "*") -DestinationPath $Payload -CompressionLevel Optimal
icacls $Payload /setintegritylevel Medium | Out-Null

Write-Host "[3/4] 编译安装程序"
$Setup = Join-Path $InstallOut "Moyu-Setup-1.0.0.exe"
if (Test-Path $Setup) {
  icacls $Setup /setintegritylevel Low | Out-Null
  Remove-Item $Setup -Force
}
$SetupArgs = @(
  "/nologo", "/target:winexe", "/platform:x64", "/codepage:65001",
  ("/win32icon:" + $Icon), ("/win32manifest:" + $Manifest),
  ("/out:" + $Setup),
  ("/resource:" + $Payload + ",Payload.zip"),
  "/r:System.dll", "/r:System.Core.dll", "/r:System.Drawing.dll", "/r:System.Windows.Forms.dll",
  "/r:System.IO.Compression.dll", "/r:System.IO.Compression.FileSystem.dll",
  (Join-Path $Root "installer\MoyuSetup.cs"),
  (Join-Path $Root "installer\StartupTask.cs")
)
& $Csc @SetupArgs
if ($LASTEXITCODE -ne 0) { throw "安装程序编译失败" }
icacls $Setup /setintegritylevel Medium | Out-Null

Write-Host "[4/4] 完成安装包"
Write-Host ("安装包: " + $Setup)
Get-Item $Setup | Select-Object FullName, Length