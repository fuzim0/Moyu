param(
  [string]$CertFile = $env:MOYU_SIGN_CERT,
  [string]$Password = $env:MOYU_SIGN_PASSWORD,
  [string]$TimestampUrl = "http://timestamp.digicert.com"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Files = @(
  (Join-Path $Root "build\desktop\MoyuDesktop.exe"),
  (Join-Path $Root "build\desktop\MoyuUninstall.exe"),
  (Join-Path $Root "build\installer\Moyu-Setup-1.0.0.exe")
)

if (-not $CertFile -or -not (Test-Path $CertFile)) {
  Write-Host "未配置代码签名证书。发行文件将保持未签名状态。"
  Write-Host "请设置 MOYU_SIGN_CERT 与 MOYU_SIGN_PASSWORD 后重新运行。"
  exit 2
}

$candidates = @(
  "C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64\signtool.exe",
  "C:\Program Files (x86)\Windows Kits\10\bin\10.0.22621.0\x64\signtool.exe",
  "C:\Program Files (x86)\Windows Kits\10\bin\10.0.19041.0\x64\signtool.exe"
)
$SignTool = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $SignTool) {
  $SignTool = (Get-Command signtool.exe -ErrorAction SilentlyContinue).Source
}
if (-not $SignTool) {
  throw "未找到 signtool.exe。请安装 Windows SDK 签名工具。"
}

foreach ($file in $Files) {
  if (-not (Test-Path $file)) { Write-Host ("跳过不存在的文件: " + $file); continue }
  Write-Host ("签名 " + $file)
  & $SignTool sign /fd SHA256 /td SHA256 /tr $TimestampUrl /f $CertFile /p $Password $file
  if ($LASTEXITCODE -ne 0) { throw ("签名失败: " + $file) }
}

Write-Host "签名完成。请运行 Get-AuthenticodeSignature 验证。"
