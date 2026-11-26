# 墨屿（Moyu）

一个不需要账号、不依赖云端的本地个人知识工作空间。1.0.0 起交付为真正可安装的 Windows 桌面应用：页面、数据库、附件、设置与备份都保存在本机，不通过浏览器访问 `127.0.0.1`。

- Windows 10/11 x64
- 内置 SQLite 数据库与本地文件目录
- 原生 WebView2 无边框窗口，集成页面标签、应用菜单和窗口控制，无地址栏、无浏览器标签页
- 离线可用；不连接任何第三方服务

## 安装与启动

推荐使用安装包：

1. 运行 `Moyu-Setup-1.0.0.exe`。
2. 在安装界面确认或修改安装位置（可直接输入或浏览选择），如果系统缺少 Microsoft Edge WebView2 Runtime，安装程序会调用随包附带的官方引导程序安装。
3. 从开始菜单或桌面快捷方式启动「墨屿」。安装器自动启动使用一次性当前用户任务，避免 WebView2 在安装器进程上下文中初始化失败。

便携版解压后双击 `MoyuDesktop.exe` 或 `Start-Moyu.cmd`。便携版不写注册表，数据保存在解压目录的 `data\` 中，与安装版 `%APPDATA%\Moyu` 隔离。

> **SmartScreen：**当前发行文件没有 Authenticode 签名，Windows 可能显示“发布者未知”或下载安全提示。请核对 [RELEASE.md](RELEASE.md) 的 SHA-256，只从可信来源获取文件；不能通过修改 EXE 属性消除该提示。签名流程见 [docs/SIGNING.md](docs/SIGNING.md)。

墨屿采用单实例运行：重复双击快捷方式、直接运行 `MoyuDesktop.exe`、或从安装程序自动启动时，只会激活已有主窗口，不会创建多个主窗口。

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

- 无限层级页面树、收藏、最近访问、拖拽排序、回收站；页面总栏命名为“我的”，新建工作空间不包含任何默认示例页；标题与正文间距压缩，移除中间“编辑于”元信息。
- 顶部多页面标签栏与窗口标题栏融合：页面树/搜索/面包屑/页面链接是导航，替换当前标签；顶部 `+` 打开页面选择器，只有它主动创建新标签；已打开页面只切换不重复。标签可关闭但不删除页面，状态在当前会话内保留，编辑器实例保持挂载，切换不会重建正文、丢失光标、撤销历史或滚动位置。
- 侧边栏「收藏 / 最近访问 / 页面」三段可独立折叠，状态保存在设置中，重启后保留。
- 页面标题下方不再显示「添加一段页面描述」；数据库页不再显示「添加数据库说明」。旧数据中的描述字段仍保留在数据库和备份里。
- 顶部只保留搜索入口；页面树左下角不再有「+新建」。页面分组标题右侧提供精简的顶级页面新建按钮，每个页面行悬停时右侧显示子页面加号；不再提供新建数据库入口。
- 知识空间头像和页面图标支持本地 PNG/JPG/WEBP：默认完整预览，可拖动、鼠标滚轮/滑杆缩放、方向键/小键盘微调、确认裁剪或取消；页面图标写入页面数据，重启和移动层级后仍正确，头像进入完整 ZIP 备份。
- 编辑器选择文字后的浮动工具栏改为 Notion 风格 280px 卡片：块类型、A/B/I/U/Tx、链接/删除线/代码/高亮/更多分行；位置会根据选区上方/下方空间自适应；保留文字颜色、高亮、行内代码、链接和全部格式操作。
- 选中文字工具栏已移除「链接到页面」；普通 URL 链接、`/` 菜单中的页面链接、反向链接和页面链接系统仍保留。
- 支持标题、列表、待办、引用、提示块、代码块、分割线、表格、图片、附件、高亮、Markdown 输入、自动保存、草稿恢复。
- 数据库支持表格/看板/日历视图、字段、选项、筛选、排序、记录详情。
- 单实例运行并激活已有主窗口；正文保存使用版本号校验，检测到异常冲突时显示「保留我的 / 载入最新 / 另存副本」，绝不静默覆盖未保存编辑。
- 备份：自动磁盘备份可开关，间隔可输入 1–99999 分钟；自动备份全部保留，不自动删除；手动/退出备份仍可用；SHA-256 校验；恢复前自动创建安全快照；恢复使用 SQLite `VACUUM INTO` 一致快照。
- 设置 → 数据可打开真实本地数据库目录，并提供三步确认的“清空重置”，清理应用自己的页面、附件、备份、设置和图标，不删除程序文件。
- 页面树宽度可拖动调整，双击恢复默认，设置保存在本地 SQLite；无边框窗口标题栏内有绿色“墨”应用菜单和最小化/最大化/关闭；最小化或关闭默认隐藏到系统托盘，托盘菜单可恢复或退出；窗口大小、位置和最大化状态在正常关闭时保存并在下次启动恢复。
- 窗口缩小时保持页面树、标签、正文和右侧大纲可达，优先压缩页面工作区和留白；右侧大纲关闭按钮始终在面板标题栏内。

## 从旧版浏览器版迁移

旧版墨屿的 IndexedDB 数据不会被桌面程序直接读取，也不会被删除。请在**原来的浏览器配置文件和原来的访问地址**中打开旧版，执行「设置 → 数据 → 导出完整备份」，再在桌面版执行「设置 → 数据 → 导入备份」。

详细步骤、安全保证和故障处理见 [MIGRATION.md](MIGRATION.md)。

## 备份与恢复

- 默认备份目录：`%APPDATA%\Moyu\backups`。
- 设置 → 数据 → 自动磁盘备份：可设开关、1–99999 分钟自定义间隔、用户选择的文件夹；自动备份全部保留，不自动删除；可立即备份。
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
node scripts/ui-fix-test.mjs
node scripts/toolbar-format-test.mjs
node scripts/toolbar-clamp-check.mjs
node scripts/stage3-ui-test.mjs
```

更完整的构建、测试和打包说明见 [docs/BUILD.md](docs/BUILD.md)，架构取舍见 [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md)，实际测试记录见 [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md)。

## 已知限制

- 仅提供 Windows x64 版本；桌面壳依赖 Microsoft Edge WebView2 Runtime。安装包会检测 Runtime，缺失时提示并可运行随包附带的官方引导程序。
- 当前发行文件未进行 Authenticode 签名，SmartScreen 可能显示“发布者未知”；签名流程见 [docs/SIGNING.md](docs/SIGNING.md)，但消除 SmartScreen 信誉提示仍需合法证书和分发积累。
- 安装后的“自动启动”通过一次性当前用户任务启动，以避免 WebView2 在安装器进程上下文中出现 `CO_E_SERVER_EXEC_FAILURE`；该任务在启动后保留为一次性任务，卸载时清理。
- 未使用 Tauri/Rust：构建环境没有 Rust/MSVC，且当前 Electron 运行时在本机崩溃；改用原生 WinForms + WebView2 壳。详见架构文档。
- 本地 HTTP 服务使用固定的内部回环端口 4177（不展示给用户）。如果该端口被其他程序、残留进程占用，程序会启动失败并写入日志。单实例互斥防止第二个墨屿正常实例抢占端口。
- 不支持自动更新；备份不是云同步。
- 便携版旧版本使用过 `%APPDATA%\Moyu`，本版新数据在解压目录 `data\`；旧数据不会被删除，但不会自动迁移。
- 旧版迁移必须由用户先在原浏览器导出 ZIP；桌面程序不会扫描或修改浏览器 IndexedDB。
- 外部网页链接会交给系统默认浏览器打开，不在应用内导航。
- 原生文件夹选择器、菜单和窗口行为只在 Windows 上验证；SmartScreen 的发布者信誉无法由代码单方面保证。
- 安装路径兼容中文、空格、常见符号和较长路径；超过 235 个字符会给出明确提示。
- 页面正文右侧保留固定比例留白，标题和正文列对齐，避免内容贴右侧窗口边缘。