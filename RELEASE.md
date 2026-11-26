# 墨屿 1.0.0 发布说明

## 交付文件

| 文件 | 用途 | SHA-256 |
| --- | --- | --- |
| `build/installer/Moyu-Setup-1.0.0.exe` | 当前用户安装包（自包含，含 Node/WebView2 壳/前端载荷） | `F47729A6207F329CB0399D33A8ED64FAEFDB0EEC0B99ECA801357CF063D80570` |
| `build/Moyu-Portable-1.0.0.zip` | 便携版，解压后运行 `MoyuDesktop.exe` 或 `Start-Moyu.cmd` | `6BBA53C4FCB0C51E125148DDF084E5BBD75E939911B1E0423088E4CEB60930EB` |

安装包面向 Windows 10/11 x64，安装到 `%LOCALAPPDATA%\Programs\Moyu`，不需要管理员权限。数据始终保存在 `%APPDATA%\Moyu`，卸载不会删除数据。

## 已验证的实际行为

- SQLite 主库、仓储层、正文版本/409 冲突、附件、完整备份/恢复通过。
- 旧版浏览器真实导出 ZIP 导入通过（10 页面、1 数据库、5 记录），原始 ZIP 归档和安全快照均创建。
- 多窗口 SSE 同步、冲突条「保留我的 / 载入最新 / 另存副本」通过。
- WebView2 实际桌面窗口、桌面桥第二窗口、原生 `Ctrl+Shift+N` 通过。
- 最终安装包：默认路径静默安装成功；开始菜单快捷方式、HKCU 卸载项创建成功；卸载后程序/快捷方式/注册项删除，数据保留。
- 关闭最后一个窗口会创建 `quit` 备份。
- 自动备份、用户目录、退出备份、校验和恢复安全快照通过。

## 安装包选择说明

最终交付使用仓库内自包含 C# 安装程序（`installer/MoyuSetup.cs` + `MoyuUninstall.cs`），而不是 Inno Setup。原因是本次构建环境把工作区产物标记为 Low Integrity，Inno 安装进程无法写受保护的 Start Menu/HKCU；自包含安装程序已通过实际安装/启动/卸载验证。构建脚本会把安装包显式设置为 Medium Integrity。

## 数据与恢复

详细迁移见 [MIGRATION.md](MIGRATION.md)，架构见 [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md)，构建见 [docs/BUILD.md](docs/BUILD.md)。

界面截图：`docs/screenshots/`。
