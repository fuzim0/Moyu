# 代码签名与 SmartScreen 状态

## 当前状态

当前构建**没有 Authenticode 代码签名证书**，因此：

- `MoyuDesktop.exe`、`Moyu-Setup-1.0.0.exe`、`MoyuUninstall.exe` 都是未签名文件；
- Windows SmartScreen 可能显示“发布者未知”并阻止启动；
- 从网络下载 ZIP 时，Windows 可能显示“打开这些文件可能会对你的计算机有害”；
- 这些是操作系统基于签名和信誉的提示，**不能通过修改 EXE 文件属性或伪造元数据消除**；
- 本项目不会伪造发布者或数字签名。

用户可核对 [RELEASE.md](../RELEASE.md) 中的 SHA-256，只应从可信来源获取发行文件。

## 签名前需要提供

1. 合法的 Authenticode 代码签名证书（PFX；
2. 证书密码；
3. 可选：时间戳服务 URL（默认使用公共 RFC 3161 服务）。

## 签名流程

`scripts/sign-release.ps1` 提供签名接口。示例：

```powershell
$env:MOYU_SIGN_CERT = "C:\secure\moyu-codesign.pfx"
$env:MOYU_SIGN_PASSWORD = "***"
powershell -ExecutionPolicy Bypass -File scripts/sign-release.ps1
```

脚本会使用 Windows SDK 的 `signtool.exe`，对以下文件执行 SHA-256 签名和时间戳：

- `build/desktop/MoyuDesktop.exe`
- `build/desktop/MoyuUninstall.exe`
- `build/installer/Moyu-Setup-1.0.0.exe`

便携版 ZIP 本身不能获得 SmartScreen 的 EXE 签名；应签名 ZIP 内的 EXE 后重新打包。

## 验证

```powershell
Get-AuthenticodeSignature "build\installer\Moyu-Setup-1.0.0.exe" | Format-List Status,SignerCertificate,TimeStamperCertificate
Get-AuthenticodeSignature "build\desktop\MoyuDesktop.exe" | Format-List Status,SignerCertificate,TimeStamperCertificate
```

预期 `Status` 为 `Valid`。新签名的应用仍可能因信誉不足触发 SmartScreen，签名验证的是发布者身份，不保证立即消除所有下载安全提示。
