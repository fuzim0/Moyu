# 技术决策记录

## 1. 桌面壳：WinForms + WebView2，而不是 Tauri

最初目标是 Tauri 2。实际环境没有 Rust 工具链、Cargo 和 MSVC，无法可靠构建 Tauri。Electron 多个稳定版本（33/38/44/45）在本机启动时以 `0xC0000005` 在 `app.whenReady` 前崩溃，不适合交付。

最终采用：

- 原生 C# WinForms .NET Framework 4.8 窗口；
- 官方 WebView2 控件承载渲染层；
- 随包附带的 Node.js 26 运行本地服务。

这满足“独立安装、不通过浏览器访问 127.0.0.1、离线可用”的目标，也避免了为本机无法构建的 Tauri 伪造交付。

## 2. 本地服务与通信

- Node 服务只监听 `127.0.0.1:4177`，固定端口以便 localStorage 草稿和主题缓存跨重启保留。
- 单实例命名互斥 + 命名管道：第二个进程请求已有实例开新窗口，不启动第二个服务。
- 前端与本地服务同源，使用 HTTP API、SSE 和 `fetch`；没有把 localhost 地址暴露给用户。
- 静态文件由同一个 Node 服务提供，桌面壳只加载内部地址。
- WebView2 调试端口只在设置 `MOYU_DEBUG_PORT` 时开启，生产默认关闭。

### 为什么固定端口

如果每次随机端口，浏览器的 localStorage origin 会变化，崩溃草稿、主题缓存和折叠状态缓存会丢失。主题/折叠设置本身在 SQLite，但草稿和 UI 缓存仍在 localStorage。固定端口保证 origin 稳定；代价是端口冲突时需要退出占用程序。

## 3. SQLite 数据层

- 核心数据库：`%APPDATA%\Moyu\moyu.sqlite`。
- 使用 Node 内置 `node:sqlite` 的 `DatabaseSync`，不依赖原生扩展。
- 每张实体表是通用的 `(id TEXT PRIMARY KEY, data TEXT NOT NULL)`；仓储层把 JSON 实体序列化进去。
- 服务端仓储是从原 Dexie 仓储迁移出来的兼容 shim，保留 Table/Query 语义，降低前端改动风险。
- WAL + `synchronous=FULL`；事务提交前不广播 SSE。
- 附件文件保存在 `attachments/`，SQLite 只存元数据；读取时惰性返回 Blob。

## 4. 同步与冲突（单主窗口产品形态）

- SSE `/api/events` 在事务提交后广播表名和 id，作为底层同步能力保留。
- 产品界面采用单主窗口；SSE/版本冲突仍保护编辑器和未来同步能力。
- 页面列表、设置、工作空间通过 SSE 自动刷新。
- 正文保存带 `expectedVersion`：
  - 匹配：版本递增并写入；
  - 不匹配：HTTP 409，返回 `latest` 和 `currentVersion`；
  - 编辑器保留本地内容，显示冲突条，提供「保留我的 / 载入最新 / 另存副本」；
  - 绝不静默覆盖。
- 数据库页在检测到远端记录变化时，如果用户没有在编辑，自动刷新；正在编辑时显示「重新加载」，避免覆盖单元格输入。
- 无 SSE 时页面仍可通过保存的 409 检测冲突。

## 5. 备份与恢复

- 备份是“逻辑 ZIP + 物理 SQLite 快照”的组合：
  - `workspace.json`：便于跨版本恢复/排查；
  - `database.sqlite`：由 `VACUUM INTO` 生成一致快照；
  - 附件、头像、manifest、RESTORE.txt；
  - 同名 `.sha256`。
- 恢复：
  1. 验证 ZIP 结构和校验；
  2. 打开 SQLite 快照做 `PRAGMA integrity_check`；
  3. 生成当前数据的 `safety` 备份；
  4. 替换数据；失败回滚；
  5. 重建设置调度。
- 自动备份：按间隔、保留数量；手动；退出应用时由桌面壳调用 `/api/quit` 创建 `quit` 备份。
- 备份目录可在设置中选择，服务端解析为绝对路径；原始导入 ZIP 归档到 `backups/imports/`。

## 6. 旧版迁移

- 不尝试直接读取 IndexedDB：没有稳定、安全的方式跨浏览器配置文件解析。
- 旧版完整 ZIP 的格式被保留为导入格式；实测旧版导出的 ZIP 可直接导入（10 页面、1 数据库、5 记录）。
- 导入前创建安全备份，先归档原始 ZIP，再替换；失败回滚。
- 旧数据保持原样，直到用户确认迁移无误后自行清理。

## 7. WebView2 渲染兼容

- 旧的经典脚本加载在 WebView2 下会在 bundle 的大模板字符串处报 `Unexpected identifier '$'`；改为 `<script type="module">` 后稳定。
- 构建脚本会修复 CSP 的 `frame-src 'none'>` 缺引号问题，生成合法 meta。
- WebView2 使用固定用户数据目录 `%APPDATA%\Moyu\WebView2`，保持登录/缓存稳定（无账号系统，仅 UI 状态）。

## 8. 明确的取舍

- 没有 Rust/Tauri 二进制；这是环境限制，不是功能假装。
- 没有内置 WebView2 Fixed Runtime（会增加数百 MB）；使用 Evergreen Runtime + 官方引导程序。
- 没有自动更新和云同步。
- 没有在应用内直接打开外部网页；外部链接交给系统浏览器，避免把桌面壳变成浏览器。
## 9. 安装包

- 不使用 Inno Setup 作为最终安装包：构建环境中的 DSH 会把工作区产物标记为 Low Integrity，Inno 进程因此无法写受保护的 Start Menu/HKCU；这不是最终用户环境的普遍问题，但无法在本机完成可信验证。
- 采用自包含 C# 安装程序：内嵌 ZIP 载荷，当前用户安装到 `%LOCALAPPDATA%\Programs\Moyu`；创建开始菜单快捷方式和 HKCU 卸载项；通过官方 WebView2 bootstrapper 检查运行时。
- 构建后必须把安装包设置为 Medium Integrity，否则安装器自身会被 Low Integrity 限制。
- 卸载程序默认保留 `%APPDATA%\Moyu`，符合“程序与数据分离”。
## 10. 单实例与窗口

- 使用命名 Mutex 阻止第二个主实例；第二个进程通过命名管道发送 `activate`。
- 已有窗口从最小化恢复、前置、激活；不会创建第二主窗口。
- 移除所有“新建窗口”入口；渲染层 SSE/版本冲突代码保留，用于同进程编辑器和未来功能，但产品 UI 是单主窗口。
- 窗口状态写入 `%APPDATA%\Moyu\window-state.json`；保存普通尺寸与最大化状态，关闭时最终保存，恢复时按当前显示器工作区校正。

## 11. 安装路径与自动启动

- 安装器使用自包含 C# 安装程序，路径可输入/浏览；校验写权限、磁盘空间、长度、数据目录冲突。
- 换路径时只删除旧程序目录（检测到 `MoyuDesktop.exe`），不触碰 `%APPDATA%\Moyu`。
- 安装器直接启动 app 时，WebView2 会在安装器进程上下文中出现 `CO_E_SERVER_EXEC_FAILURE`。最终实现为：
  1. 创建固定名 `MoyuStart` 的一次性当前用户任务；
  2. 启动 `MoyuLauncher.exe`，等待安装器退出；
  3. 由任务运行应用，避免安装器进程上下文；
  4. 卸载器删除该任务。
- 该任务的 XML 直接使用 `<Command>`，避免 `schtasks /TR` 把含空格路径拆成命令+参数。

## 12. 页面树与工具栏

- 页面树底部“+新建”移除；页面分组标题有顶级新建按钮，行悬停显示子页面加号；不恢复数据库新建 UI。
- 页面树宽度通过 `--sidebar-width` CSS 变量和指针事件调整；最小 210、最大随窗口动态计算，保存到 SQLite 设置。
- 选择工具栏为紧凑横向单行，保留块类型、格式、链接、撤销/重做；块类型菜单与 `/` 菜单共用 `blockTypes.tsx`。

## 13. 图标

- `scripts/IconGen.cs` 生成 16/24/32/48/64/128/256 多尺寸 ICO；
- 深绿色 `#3f6e5a` 圆方形 + 白色“墨”；
- 主 EXE、安装器、卸载器、快捷方式和任务栏统一使用该 ICO。