# 构建与打包

## 环境

- Windows 10/11 x64
- Node.js 26（必须支持 `node:sqlite` 和 `DatabaseSync`）
- .NET Framework 4.8 的 `csc.exe`
- Microsoft.Web.WebView2 SDK（net462）与 WebView2Loader.dll
- Playwright + Chrome（仅 UI/桌面自动化测试）

本仓库的路径按以下位置组织：

```
desktop/                 C# 桌面壳源码、manifest、moyu.ico
server/                  Node 本地服务、SQLite store、备份
src/                     React/TypeScript 前端
src/server/repo/         服务端仓储层
scripts/                 构建、测试、打包脚本
installer/               自包含安装/卸载程序源码
legacy-web/              旧版浏览器构建，仅供迁移导出
build/desktop/           暂存桌面发布文件
```

## 构建前端与本地服务

```powershell
npm install
node scripts/build-server.mjs
node scripts/build-server-bundle.mjs
node scripts/build.mjs
```

输出：

- `dist/`：前端
- `build/desktop/server.mjs`：单文件 Node 服务（含 JSZip 与仓储代码）
- `server/repo-bundle.mjs`：开发用仓储 bundle

## 编译桌面壳

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-desktop.ps1
```

脚本会：

1. 构建前端和服务端；
2. 复制 `dist/` 到 `build/desktop/app/`；
3. 复制 `node.exe`、WebView2 DLL、WebView2 Runtime 引导程序；
4. 使用 `csc.exe` 编译 `MoyuDesktop.exe`（含 manifest 和图标）；
5. 生成便携版 `build/Moyu-Portable-1.0.0.zip`；
6. 如指定 `-Installer`，调用 `build-custom-installer.ps1` 生成自包含安装包。

如果 `MoyuDesktop.exe` 正在运行，Windows 会锁定它，脚本会提示先退出应用。

## 测试

服务端：

```powershell
node scripts/test-store.mjs
node scripts/test-repo-server.mjs
node scripts/test-api.mjs
node scripts/test-backup-migration.mjs
```

前端/桌面：

```powershell
# 先在 4203 启动 API 服务
node scripts/ui-redesign-test.mjs
node scripts/multi-window-test.mjs

# 先启动带 MOYU_DEBUG_PORT 的桌面壳
node scripts/desktop-shell-test.mjs
```

测试脚本使用临时数据目录；不会读写真实 `%APPDATA%\Moyu`。

## 安装包

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-desktop.ps1 -Installer
```

安装包源码：

- `installer/MoyuSetup.cs`：自包含安装程序，内嵌 `Payload.zip`；
- `installer/MoyuUninstall.cs`：卸载程序；
- `scripts/build-custom-installer.ps1`：编译、打包、设置完整性标签。

输出：`build/installer/Moyu-Setup-1.0.0.exe`。

安装包：

- 当前用户安装到 `%LOCALAPPDATA%\Programs\Moyu`，不需要管理员权限；
- 创建开始菜单快捷方式，可选桌面快捷方式；
- 写入 HKCU 卸载信息；
- 检测 WebView2 Runtime，缺失时运行附带的官方引导程序；
- 卸载时删除程序、快捷方式和卸载注册项，默认保留 `%APPDATA%\Moyu`。

> 构建环境若把工作区文件标记为 Low Integrity，安装包/便携程序会继承该标签而无法写用户目录。构建脚本会把安装包设置为 Medium Integrity；分发前请确认 `icacls "Moyu-Setup-1.0.0.exe"` 不再显示 Low。