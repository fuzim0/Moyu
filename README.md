# 墨屿（Moyu）

一个不需要账号、不依赖云端的本地个人知识工作空间。1.0.0 起交付为真正可安装的 Windows 桌面应用：页面、数据库、附件、设置与备份都保存在本机，不通过浏览器访问 `127.0.0.1`。

- Windows 10/11 x64
- 内置 SQLite 数据库与本地文件目录
- 原生 WebView2 窗口，无地址栏、无浏览器标签页
- 离线可用；不连接任何第三方服务

## 安装与启动

推荐使用安装包：

1. 运行 `Moyu-Setup-1.0.0.exe`。
2. 如果系统缺少 Microsoft Edge WebView2 Runtime，安装程序会调用随包附带的官方引导程序安装。
3. 从开始菜单或桌面快捷方式启动「墨屿」。

便携版解压后双击 `MoyuDesktop.exe` 或 `Start-Moyu.cmd`。便携版不写注册表，但数据仍默认保存在 `%APPDATA%\Moyu`，与程序目录分离。

快捷键 `Ctrl+Shift+N` 或「文件 → 新建窗口」可打开第二个窗口。所有窗口共享同一个本地数据库，并会实时同步。

## 数据保存位置

默认数据目录：`%APPDATA%\Moyu`。

| 路径 | 内容 |
| --- | --- |
| `moyu.sqlite`（及 WAL/SHM） | 页面、正文、数据库、记录、设置、链接的 SQLite 主库 |
| `attachments/` | 图片和文件附件原文件 |
| `backups/` | 磁盘备份，默认位置；可在设置中改到其他文件夹 |
| `backups/imports/` | 从旧版/外部导入的原始 ZIP 归档 |
| `branding/logo.*` | 知识空间头像文件 |
| `logs/desktop.log` | 桌面壳与本地服务日志 |
| `WebView2/` | WebView2 用户数据（界面缓存，不属于知识数据） |

卸载程序不会删除 `%APPDATA%\Moyu`。更新或重装也不会覆盖它。

## 功能

- 无限层级页面树、收藏、最近访问、拖拽排序、回收站。
- 侧边栏「收藏 / 最近访问 / 页面」三段可独立折叠，状态保存在设置中，重启后保留。
- 页面标题下方不再显示「添加一段页面描述」；数据库页不再显示「添加数据库说明」。旧数据中的描述字段仍保留在数据库和备份里。
- 顶部只保留搜索入口；页面和数据库的新建入口移动到底部「新建」菜单，`Ctrl+N` 仍可用。
- 知识空间头像支持本地 PNG/JPG/WEBP：可预览、缩放、拖动裁剪为圆角方形，立即保存，重启保留，可恢复默认；头像进入完整 ZIP 备份。
- 编辑器浮动工具栏改为纵向分组：顶部块类型入口（普通文本显示为「T 普通文本 >」）、文字格式、链接/行内代码/清除格式、撤销/重做。块类型菜单与 `/` 菜单共用同一套定义和转换逻辑，转换保留文字。
- 选中文字工具栏已移除「链接到页面」；普通 URL 链接、`/` 菜单中的页面链接、反向链接和页面链接系统仍保留。
- 支持标题、列表、待办、引用、提示块、代码块、分割线、表格、图片、附件、高亮、Markdown 输入、自动保存、草稿恢复。
- 数据库支持表格/看板/日历视图、字段、选项、筛选、排序、记录详情。
- 多窗口实时同步；正文保存使用版本号校验，冲突时显示「保留我的 / 载入最新 / 另存副本」，绝不静默覆盖未保存编辑。
- 备份：手动、定时、退出应用时自动创建；可指定文件夹；保留数量可设置；SHA-256 校验；恢复前自动创建安全快照；恢复使用 SQLite `VACUUM INTO` 一致快照。

## 从旧版浏览器版迁移

旧版墨屿的 IndexedDB 数据不会被桌面程序直接读取，也不会被删除。请在**原来的浏览器配置文件和原来的访问地址**中打开旧版，执行「设置 → 数据 → 导出完整备份」，再在桌面版执行「设置 → 数据 → 导入备份」。

详细步骤、安全保证和故障处理见 [MIGRATION.md](MIGRATION.md)。

## 备份与恢复

- 默认备份目录：`%APPDATA%\Moyu\backups`。
- 设置 → 数据 → 自动磁盘备份：可设 15 分钟到 6 小时的间隔、保留数量、用户选择的文件夹；可立即备份。
- 每次正常关闭程序都会创建一份 `quit` 备份。
- 每份备份包含 `manifest.json`、逻辑数据 `workspace.json`、SQLite 快照 `database.sqlite`、附件与知识空间头像；旁边有 `.sha256` 校验文件。
- 恢复前会先验证备份，并自动创建 `safety` 安全快照；恢复过程失败会回滚。
- 从设置里手动导出的完整 ZIP 也可导入；旧版浏览器导出的 ZIP 兼容。
- JSON 导出不包含附件二进制；迁移请使用完整 ZIP。

## 构建与测试

开发环境需要 Node.js 26（使用内置 `node:sqlite`）。桌面壳使用 .NET Framework 4.8 的 `csc.exe` 和 WebView2 SDK 编译，安装包是仓库内的自包含 C# 安装程序（`installer/MoyuSetup.cs`）。

```powershell
npm install
node scripts/build.mjs
node scripts/build-server.mjs
node scripts/build-server-bundle.mjs
powershell -ExecutionPolicy Bypass -File scripts/build-desktop.ps1
```

测试脚本（分别在对应服务启动后运行）：

```powershell
node scripts/test-store.mjs
node scripts/test-repo-server.mjs
node scripts/test-api.mjs
node scripts/test-backup-migration.mjs
node scripts/ui-redesign-test.mjs
node scripts/multi-window-test.mjs
node scripts/desktop-shell-test.mjs
```

更完整的构建、测试和打包说明见 [docs/BUILD.md](docs/BUILD.md)，架构取舍见 [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md)，实际测试记录见 [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md)。

## 已知限制

- 仅提供 Windows x64 版本；桌面壳依赖 Microsoft Edge WebView2 Runtime。
- 未使用 Tauri/Rust：构建环境没有 Rust/MSVC，且当前 Electron 运行时在本机崩溃；改用原生 WinForms + WebView2 壳。详见架构文档。
- 本地 HTTP 服务使用固定的内部回环端口 4177（不展示给用户）。如果该端口被其他程序占用，程序会启动失败。单实例互斥防止第二个墨屿进程抢占端口。
- 不支持自动更新；备份不是云同步。
- 旧版迁移必须由用户先在原浏览器导出 ZIP；桌面程序不会扫描或修改浏览器 IndexedDB。
- 外部网页链接会交给系统默认浏览器打开，不在应用内导航。
- 原生文件夹选择器、菜单和窗口行为只在 Windows 上验证。