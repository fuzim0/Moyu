param(
  [switch]$Installer
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Build = Join-Path $Root "build\desktop"
$Sdk = Join-Path $Root "webview2sdk-stable\lib\net462"
$Runtime = Join-Path $Root "webview2sdk-stable\runtimes\win-x64\native"
$Csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"

if (Get-Process -Name MoyuDesktop -ErrorAction SilentlyContinue) {
  throw "MoyuDesktop.exe 正在运行。请先关闭墨屿，再构建桌面程序。"
}

Write-Host "[1/6] 构建前端和本地服务"
Push-Location $Root
try {
  node scripts/build-server.mjs
  if ($LASTEXITCODE -ne 0) { throw "server repository build failed" }
  node scripts/build-server-bundle.mjs
  if ($LASTEXITCODE -ne 0) { throw "server bundle build failed" }
  node scripts/build.mjs
  if ($LASTEXITCODE -ne 0) { throw "renderer build failed" }
} finally {
  Pop-Location
}

Write-Host "[2/6] 准备发布目录"
New-Item -ItemType Directory -Force $Build | Out-Null
$AppOut = Join-Path $Build "app"
if (Test-Path $AppOut) { Remove-Item -Recurse -Force $AppOut }
New-Item -ItemType Directory -Force $AppOut | Out-Null
Copy-Item -Recurse -Force (Join-Path $Root "dist\*") $AppOut

$NodeOut = Join-Path $Build "node"
New-Item -ItemType Directory -Force $NodeOut | Out-Null
$NodeSource = Join-Path $env:ProgramFiles "nodejs\node.exe"
if (-not (Test-Path $NodeSource)) { $NodeSource = (Get-Command node.exe).Source }
Copy-Item $NodeSource (Join-Path $NodeOut "node.exe") -Force
$NodeLicense = Join-Path $env:ProgramFiles "nodejs\LICENSE"
if (Test-Path $NodeLicense) { Copy-Item $NodeLicense (Join-Path $NodeOut "LICENSE") -Force }

Copy-Item (Join-Path $Sdk "Microsoft.Web.WebView2.Core.dll") $Build -Force
Copy-Item (Join-Path $Sdk "Microsoft.Web.WebView2.WinForms.dll") $Build -Force
Copy-Item (Join-Path $Runtime "WebView2Loader.dll") $Build -Force
if (Test-Path (Join-Path $Root "MicrosoftEdgeWebView2Setup.exe")) {
  Copy-Item (Join-Path $Root "MicrosoftEdgeWebView2Setup.exe") $Build -Force
}
Copy-Item (Join-Path $Root "README.md") $Build -Force
Copy-Item (Join-Path $Root "MIGRATION.md") $Build -Force
Copy-Item (Join-Path $Root "docs\DESKTOP.md") $Build -Force
if (Test-Path (Join-Path $Build "run-test.cmd")) { Remove-Item (Join-Path $Build "run-test.cmd") -Force }
if (Test-Path (Join-Path $Build "portable.marker")) { Remove-Item (Join-Path $Build "portable.marker") -Force }

Write-Host "[3/6] 编译 WebView2 桌面壳"
$Sources = @(Get-ChildItem (Join-Path $Root "desktop\*.cs") | ForEach-Object { $_.FullName })
$CscArgs = @(
  "/nologo", "/target:winexe", "/platform:x64", "/codepage:65001",
  ("/win32icon:" + (Join-Path $Root "desktop\moyu.ico")),
  ("/win32manifest:" + (Join-Path $Root "desktop\app.manifest")),
  ("/out:" + (Join-Path $Build "MoyuDesktop.exe")),
  "/r:System.dll", "/r:System.Core.dll", "/r:System.Drawing.dll", "/r:System.Windows.Forms.dll",
  "/r:C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Web.Extensions.dll",
  "/r:C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Net.Http.dll",
  ("/r:" + (Join-Path $Sdk "Microsoft.Web.WebView2.Core.dll")),
  ("/r:" + (Join-Path $Sdk "Microsoft.Web.WebView2.WinForms.dll"))
) + $Sources
& $Csc @CscArgs
if ($LASTEXITCODE -ne 0) { throw "C# compile failed" }

Write-Host "[4/6] 准备便携版"
$Portable = Join-Path $Root "build\Moyu-Portable"
if (Test-Path $Portable) { Remove-Item -Recurse -Force $Portable }
New-Item -ItemType Directory -Force $Portable | Out-Null
Copy-Item -Recurse -Force (Join-Path $Build "*") $Portable
Set-Content -Path (Join-Path $Portable "portable.marker") -Encoding ASCII -Value "moyu-portable"
$Cmd = "@echo off" + [char]13 + [char]10 + "start " + [char]34 + [char]34 + " " + [char]34 + "%~dp0MoyuDesktop.exe" + [char]34 + [char]13 + [char]10
Set-Content -Path (Join-Path $Portable "Start-Moyu.cmd") -Encoding UTF8 -Value $Cmd
$Zip = Join-Path $Root "build\Moyu-Portable-1.0.0.zip"
if (Test-Path $Zip) { Remove-Item $Zip -Force }
Compress-Archive -Path (Join-Path $Portable "*") -DestinationPath $Zip -CompressionLevel Optimal

Write-Host "[5/6] 完成"
Write-Host ("桌面程序: " + (Join-Path $Build "MoyuDesktop.exe"))
Write-Host ("便携版:   " + $Zip)

if ($Installer) {
  Write-Host "[6/6] 生成自包含安装包"
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root "scripts\build-custom-installer.ps1")
  if ($LASTEXITCODE -ne 0) { throw "custom installer build failed" }
}