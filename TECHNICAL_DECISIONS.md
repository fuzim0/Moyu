# 墨屿 · 技术决策记录

更新：2026-11-26  
对应版本：1.0.0

---

## 环境事实（决策的前提）

检查结果：

- 操作系统：Windows。
- Node.js 26.13.1，npm 11.20.0，Git 可用。
- **没有 Rust / Cargo**，无法构建 Tauri 2。
- 宿主文件沙箱允许工作区写入，但阻止 Node 子进程管道与命名管道。
- 因此：
  - Vite/esbuild 的 worker 进程无法启动。
  - Chromium / Playwright 无法启动（mojo 命名管道被拒绝）。
  - npm 生命周期脚本可能失败；使用 <code>--ignore-scripts</code> 安装依赖。
- 浏览器 IndexedDB 在真实用户环境中可用；测试使用 fake-indexeddb。

这些限制直接决定了构建与测试方案。

---

## ADR-001：应用形态选择本地 Web 应用

**决策**：交付为本地静态 Web 应用，通过本机 HTTP 服务访问；数据持久化到 IndexedDB。

**理由**：
- Tauri 2 不可用（无 Rust）。
- Electron 需要下载/启动 Chromium 子进程，当前环境无法验证；交付不可验证的桌面壳风险更高。
- Web 应用可以完整实现核心目标：无账号、离线核心功能、本地持久化、导出备份。
- 题目明确允许「最终只能开发 Web 应用」时使用 IndexedDB，并要求完整导出与备份；本项目满足并额外提供 zip/JSON/Markdown。

**代价**：
- 需要 Node 本地服务器；不是安装包。
- 数据与 origin 绑定。
- 没有系统级文件选择/自动磁盘备份。
- 浏览器存储可能被用户清除。

**缓解**：
- 固定端口 4173、启动器、README 警告。
- 完整 zip 备份与恢复、回收站、草稿。
- 未来可用 Tauri/Electron 封装。

---

## ADR-002：IndexedDB + Dexie，而非 SQLite

**决策**：使用 Dexie 4 封装 IndexedDB。

**理由**：
- 浏览器环境没有可直接使用的 SQLite；WASM SQLite 会增加体积与持久化复杂度。
- IndexedDB 是浏览器提供的持久化数据库，支持事务、索引、Blob。
- Dexie 提供清晰的 schema、事务和查询 API，维护活跃。
- 附件以 Blob 保存，避免 base64 膨胀。

**数据表**：
- workspaces、pages、contents、databases、records、attachments、settings、links、meta。

**事务边界**：
- 保存正文：contents + pages.updatedAt + links。
- 删除页面：pages + contents + databases + records + links + attachments（仅未引用）。
- 导入：全部表在单个事务中替换。
- 移动页面：pages（父节点与排序）。

**限制**：
- IndexedDB 不是文件系统；数据不在用户可见目录。
- 需要备份导出。
- 没有 SQL 的复杂查询；搜索在内存中进行。
- schema 版本 1；未来字段变更必须写 Dexie upgrade。

---

## ADR-003：TipTap 3 作为块编辑器

**决策**：使用 TipTap 3（ProseMirror）而不是从零实现 contenteditable。

**理由**：
- 成熟的光标、选择、撤销、输入规则、粘贴、列表、表格基础。
- 扩展模型适合自定义 Callout、附件节点、Slash 菜单。
- React 集成成熟。

**自定义内容**：
- Attachment 节点（附件卡片 NodeView）。
- AttachmentImage：图片通过 attachment:<id> 引用，NodeView 异步解析 Blob URL。
- Callout 节点（可编辑内容 + emoji）。
- SlashCommand（Suggestion 插件 + 自定义菜单）。
- BlockShortcuts（Alt+Shift+上下移动等）。

**取舍**：
- 没有引入完整 UI 组件库；工具栏与菜单自建，以保持视觉统一。
- 代码块没有语法高亮（减少依赖）。
- 表格仅提供插入，没有完整表格操作栏。

---

## ADR-004：自动保存策略

**决策**：按页面串行、防抖 700ms、切换/隐藏时 flush；失败保留 pending 并允许重试；localStorage 草稿兜底。

**保存流程**：
1. TipTap onUpdate → scheduleSave(pageId, doc, text)。
2. 记录版本号、写 localStorage 草稿、重置计时器。
3. 计时结束 → flushPage：
   - 清理计时器；
   - 在事务中写 contents、pages.updatedAt、links；
   - 若保存期间版本变化，循环保存最新版本；
   - 成功后删除草稿并发出 saved 状态。
4. 失败发出 error 状态；pending 保留；UI 顶部显示重试。
5. 页面卸载/窗口隐藏/关闭时 flushAll。

**为什么不用每次按键写库**：
- 降低事务频率与 UI 抖动。
- 700ms 内的内容由同步 localStorage 草稿保护，崩溃后可恢复。

**已知取舍**：
- localStorage 草稿可能受配额限制；写入失败被静默忽略（数据库写入仍尝试）。
- 保存状态是全局的，多页面错误提示可能混淆。
- 多标签页没有冲突合并。

---

## ADR-005：附件存储与引用清理

**决策**：附件以 Blob 存 IndexedDB；正文使用 attachment:<id> / attachment 节点引用；删除页面时只清理不再被任何正文引用的附件。

**理由**：
- 避免 data URL 让文档 JSON 臃肿。
- 备份时可以单独打包原始文件。
- 图片 NodeView 使用 Object URL 缓存，避免重复读取。

**清理策略**：
- 删除页面前收集该页正文引用的附件 id。
- 删除后扫描剩余 contents，保留仍被引用的附件。
- 设置中提供「清理未引用附件」，处理编辑中删除图片造成的孤儿。

---

## ADR-006：状态管理使用 Zustand

**决策**：单一 Zustand store 管理应用级状态（workspace、pages、settings、当前页面、展开状态、保存状态、弹窗、Toast）。

**理由**：
- 轻量、无 Provider 嵌套。
- 在事件回调和异步动作中易于使用 getState。
- 页面正文不放入全局 store，避免每次输入触发全局渲染；编辑器内部维护文档。

**边界**：
- 数据仓库（data/）不依赖 store。
- saveManager 通过订阅回调通知 store，避免循环依赖。
- 数据库视图的表格/筛选状态保存在组件与 localStorage，不进入全局 store。

---

## ADR-007：构建流程使用 TypeScript + Rollup（替代 Vite）

**背景**：Vite 7 依赖 esbuild 子进程；宿主沙箱拒绝 spawn/命名管道，构建失败。

**决策**：
- <code>tsconfig.build.json</code> 将 src 编译到 .build（noEmit false）。
- Rollup（进程内 JS API）打包为 IIFE。
- 插件：node-resolve、commonjs、json、replace。
- CSS 文件按顺序拼接为 dist/styles.css。
- 复制 index.html、public 资源，并注入 CSP。
- 静态服务器只依赖 Node 内置模块。

**优点**：
- 完全在单进程内，无子进程。
- 构建可重复，类型检查严格。
- 产物不依赖 CDN。

**代价**：
- 没有 HMR；开发体验不如 Vite。
- 自定义脚本需要维护。
- Vite/Vitest 等未使用依赖已从项目中移除。

**验证**：
- 实际执行构建成功（2.73 MB JS）。
- 生产构建在 jsdom 中通过完整 UI 流程测试。

---

## ADR-008：测试使用 fake-indexeddb + jsdom

**背景**：Chromium/Playwright 无法启动。

**决策**：
- 数据层测试：Node + fake-indexeddb，直接调用 repository，覆盖事务、搜索、备份、移动、清理。
- UI 测试：jsdom 加载真实的生产构建页面，使用 fake-indexeddb 作为共享后端，模拟点击、输入、快捷键与编辑器命令。
- 编辑器通过仅在 ?e2e=1 时暴露的 window.__moyuEditor 测试钩子访问，不影响正常用户。

**覆盖**：
- 真实 React 渲染、真实 TipTap 事务、真实 Dexie、真实 IndexedDB 语义。
- 关闭并重开新 DOM，共享同一 IndexedDB，验证持久化与主题恢复。

**限制**：
- jsdom 没有布局引擎，无法验证像素级视觉/拖拽几何。
- 不能完全替代真实浏览器；真实浏览器测试因环境限制未执行。

---

## ADR-009：安全与隐私

**决策**：
- 不引入第三方网络请求、字体、分析或 CDN。
- 生产构建注入 CSP：
  - default-src self
  - script-src self
  - style-src self + unsafe-inline（TipTap 内联颜色/高亮）
  - img-src self + data + blob
  - connect-src self
  - object-src none、frame-src none、base-uri self
- 外部链接只有在 Ctrl/⌘ 点击时打开新窗口。
- Markdown 导入不主动抓取外部图片。
- API Key 与 AI 功能不存在。

**权衡**：
- CSP 阻止外部图片显示（隐私优先），可能影响部分 Markdown 导入内容的视觉。
- 没有沙箱化 iframe；编辑器内容由 ProseMirror schema 限制，不渲染任意脚本。

---

## ADR-010：暂不实现 AI

见 IMPLEMENTATION_STATUS.md 第 7 节。核心原因：无法真实连接/验证模型服务，浏览器端无法安全管理系统密钥，且不能在用户不知情时发送内容；宁可明确不提供，也不做虚假入口。

---

## 数据一致性与边界情况

- 页面移动前检查目标不是自身/后代；不检查目标是否 trashed → 已检查。
- 回收站恢复时，如果父页面仍在回收站，恢复到根目录。
- 删除父页面时递归收集后代；子页面正文、数据库、记录、链接级联删除。
- 复制页面时深拷贝正文；数据库复制会重映射字段 id 与选项 id。
- 导入备份时：
  - 验证 app 标识与版本；
  - 修复不存在的父页面引用；
  - 修复循环父子关系；
  - 重建链接索引；
  - 缺少正文的 doc 页面补空正文；
  - 设置中的 lastPageId 若不存在则清空。
- 保存正文会更新页面 updatedAt，但不会改变 order，因此侧边栏顺序稳定。
- 搜索在内存中扫描标题、正文、描述，大小写不敏感，支持多个空格分隔词。

---

## 未来技术路线

1. **桌面封装**：Tauri 2 + SQLite/文件系统（需 Rust 工具链），或 Electron + better-sqlite3。
2. **自动备份**：File System Access API 选择目录，定期写 zip/JSON；桌面版直接写文件。
3. **多标签同步**：BroadcastChannel 广播保存事件 + 版本号，或使用 SharedWorker 作为写入协调者。
4. **搜索索引**：对正文建立倒排索引，或迁移到 SQLite FTS。
5. **数据库能力**：多条件筛选、字段类型迁移、关系字段、分组聚合。
6. **版本历史**：保存页面快照（可压缩、限量），提供回滚。
7. **AI**：独立 AI 服务层 + 密钥管理 + 内容预览 + 可关闭；不与编辑器强耦合。

---

## 结论

本版本选择了一条在当前环境**可构建、可运行、可验证**的路线，并以数据可靠性为最高优先级。它没有桌面安装包，也没有 AI；这些是明确记录的限制，而不是隐藏的缺口。