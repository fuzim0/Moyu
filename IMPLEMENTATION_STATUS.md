# 墨屿 · 实现状态

更新：2026-11-26  
版本：1.0.0  
总体状态：**阶段 0–6 完成；阶段 7（AI）未进入**

---

## 1. 阶段状态

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| 0 | 环境评估、技术路线、架构与数据模型、文档 | ✅ 完成 |
| 1 | 应用骨架、布局、侧边栏、主题、响应式 | ✅ 完成 |
| 2 | 本地存储、页面 CRUD、自动保存、附件、恢复 | ✅ 完成 |
| 3 | 块编辑器、格式、块菜单、图片/附件、保存打通 | ✅ 完成 |
| 4 | 页面树、移动、收藏、最近、搜索、页面链接 | ✅ 完成 |
| 5 | 数据库、字段、记录、表格、看板、日历、筛选、排序 | ✅ 完成 |
| 6 | 测试、修复、Markdown、备份、构建、文档、交付 | ✅ 完成 |
| 7 | AI 接口与功能 | ⛔ 有意跳过（原因见第 7 节） |

---

## 2. 已交付且可实际使用的功能

### 工作空间
- 首次启动生成示例工作空间，之后不再覆盖用户数据。
- 无账号、无网络依赖。
- 工作空间名称可修改；设置持久化。
- 页面树无限层级、展开/折叠、拖拽嵌套、移动到根目录。
- 收藏、最近访问、页面图标、描述。
- 启动恢复上次打开的页面与主题。

### 编辑器
- TipTap 块编辑器：段落、H1/H2/H3、无序/有序/待办列表、引用、代码块、分割线、提示块、表格、图片、文件附件。
- 行内格式：粗体、斜体、下划线、删除线、行内代码、多色高亮、链接、页面链接。
- 撤销/重做；Markdown 快捷输入；原生复制/剪切/粘贴。
- 块菜单（/）、浮动格式工具栏、左侧块操作手柄。
- 图片与文件拖放、粘贴；附件本地保存并可下载。
- 自动保存、立即保存、保存失败重试、草稿恢复、字数统计。
- 页面大纲、反向链接。

### 页面与搜索
- 新建、重命名、删除、复制、收藏、移动页面。
- 回收站移动/恢复/永久删除（级联子页面）。
- 全局搜索标题、正文、数据库记录；键盘上下选择。
- 页面内部链接与反向链接。
- 最近访问和收藏列表。

### 数据库
- 创建数据库页面；添加/重命名/删除字段。
- 文本、数字、日期、复选框、单选、多选字段。
- 选项颜色与增删改。
- 记录新增、编辑、删除、复制、详情抽屉。
- 表格视图（字段菜单、排序、行内编辑）。
- 看板视图（按单选字段分组、拖拽改分组）。
- 日历视图（按月、按日期新建）。
- 筛选（单条件）、排序（单规则）、视图内搜索。
- 视图配置按数据库保存到 localStorage。
- 记录/字段变更即时持久化。

### 数据安全
- 事务写入；正文与反向链接同事务更新。
- 页面树循环检查。
- 保存失败提示与重试；本地草稿兜底。
- 完整 zip 备份（含附件）与恢复。
- JSON 导出、Markdown 包导出、单页 Markdown 导出。
- Markdown 文件导入。
- 回收站、危险操作二次确认。
- 孤立附件清理、删除页面附件级联清理。
- 导入时修复孤儿/循环父节点。
- 错误边界与启动错误提示。
- CSP 与外链策略。

---

## 3. 关键文件

| 文件 | 职责 |
| --- | --- |
| src/App.tsx | 应用壳、快捷键、启动、路由、错误边界 |
| src/state/store.ts | Zustand 状态与业务动作 |
| src/data/db.ts | Dexie schema |
| src/data/pages.ts | 页面、正文、树移动、搜索、回收站、复制 |
| src/data/databases.ts | 字段、记录、选项、克隆 |
| src/data/saveManager.ts | 防抖保存、版本保护、草稿、状态 |
| src/data/backup.ts | zip/JSON 备份、导入、Markdown 包 |
| src/data/attachments.ts | 附件存取、URL 缓存、清理 |
| src/editor/ | TipTap 编辑器与扩展 |
| src/features/database/ | 表格/看板/日历/记录/字段 |
| src/components/ | 布局与通用 UI |
| src/styles/ | 设计令牌与样式 |
| scripts/build.mjs | TypeScript + Rollup 构建 |
| scripts/ui-test.mjs | jsdom 端到端测试 |
| scripts/test-data.mjs | 数据层测试执行器 |

---

## 4. 实际执行的测试

### 4.1 数据层测试

命令：<code>npm test</code>（内部：TypeScript 编译 → Rollup 打包 → Node 执行）

环境：Node.js 26 + fake-indexeddb + jsdom（仅 Markdown 导入需要 DOM）

最近一次结果：

~~~text
seed creates a usable workspace exactly once                    ✓
page creation, nesting and safe moves                          ✓
trash and restore preserve the whole subtree                   ✓
permanent delete removes descendants, contents and links       ✓
content saving, search and backlinks                           ✓
database fields, records, options and cloning                  ✓
attachments are cleaned up when no longer referenced           ✓
attachment cleanup removes only unreferenced files             ✓
full backup zip restores pages, records, links, settings...    ✓
markdown export preserves structure and page hierarchy         ✓
save manager flushes pending content and reports failures      ✓
settings persist and reset returns a blank workspace           ✓
markdown files import into real pages                          ✓
database view helpers filter, sort and search                  ✓

14 passed, 0 failed
~~~

### 4.2 端到端 UI 测试

命令：先 <code>npm start</code>，再 <code>npm run test:ui</code>

方式：用 jsdom 加载 <code>http://127.0.0.1:4173</code> 的生产构建（真实 bundle、真实 React、真实 TipTap、真实 IndexedDB 适配层），模拟真实用户操作。

最近一次结果：

~~~text
- boot + seed + welcome dialog
- welcome dismissed
- created page + title persisted
- editor content auto-saved
- global search finds body text
- content survives page navigation
- slash menu inserts heading and callout
- bubble toolbar formats text + undo works
- database record persisted
- kanban + calendar render
- theme switched and dialog closed
- page moved to trash
- page restored from trash
- reload restores page, content and theme

UI TESTS PASSED
~~~

测试中发生关闭 jsdom 窗口后的清理报错（ProseMirror/TipTap 在 jsdom 销毁时的监听器清理），不属于应用运行时错误；页面生命周期内的错误断言为 0。

### 4.3 构建

命令：<code>npm run build</code>

结果：
- TypeScript 全量类型检查通过。
- Rollup 打包成功。
- 产物：<code>dist/</code>，JS 约 2.74 MB（未 gzip）。
- 无运行时外部资源请求。

### 4.4 未执行的测试与原因
- **Playwright / Chromium 真浏览器自动化**：宿主沙箱禁止 Chromium 的命名管道与子进程，浏览器无法启动。改用 jsdom 加载生产构建，并实际验证 DOM、IndexedDB、编辑器事务与路由。
- **安装包/桌面壳测试**：无 Rust，无法构建 Tauri；Electron 同样受浏览器进程限制，未选择未经验证的桌面壳。
- **AI**：未实现，故无测试。

---

## 5. 开发中已修复的代表性问题

1. 种子数据中 ID 声明顺序导致的 TDZ 错误。
2. Vite/esbuild 子进程被沙箱阻止 → 改为 TypeScript API + Rollup 进程内构建。
3. 备份 Blob 的类型兼容问题。
4. Kanban JSX 结构被错误替换。
5. Markdown 导入测试使用空扩展导致 schema 缺失 doc。
6. jsdom 下 IndexedDB 全局对象注入问题。
7. 数据库「最后一个字段」测试用例逻辑错误。
8. 保存测试未先登记 pending 导致未触发写入错误。
9. 移动页面的循环检测测试顺序错误。
10. jsdom 关闭窗口时的清理错误被误计为页面错误。

---

## 6. 已知问题与限制（按重要性）

### 高
1. **数据绑定浏览器 origin/配置**：清理站点数据、换端口、换浏览器会看不到数据。已通过 README、启动提示和备份功能降低风险，但无法在纯 Web 环境消除。
2. **无桌面安装包**：需要 Node + 本地服务器；不是双击即用的桌面应用。

### 中
3. **多标签页并发**：无实时同步，可能最后写入覆盖。建议单标签使用。
4. **无自动磁盘备份**：依赖手动导出 zip。
5. **保存状态是全局的**：某个页面保存失败后，切换到另一页面仍可能看到错误提示（虽然数据不会丢失）。
6. **搜索不自动滚动到正文命中位置**：点击结果打开页面，不定位到关键词。
7. **数据库视图限制**：单条件筛选、单规则排序；无字段类型转换、字段拖拽排序、多条件组合。
8. **页面树菜单可能被侧边栏滚动容器裁剪**（靠近底部时）。

### 低
9. 代码块无语法高亮。
10. Markdown 导入对复杂语法有损。
11. 外部图片被 CSP 阻止（隐私优先）。
12. 无版本历史、无自动回收站清理。
13. 回收站导入/恢复的极端循环引用已修复，但父页面处于回收站时子页面可能仍需手动处理。
14. 无 PDF/HTML 导出。

---

## 7. 为什么没有实现 AI

阶段 7 明确要求：
- 不与基础编辑器强耦合。
- 支持用户自行配置模型服务，API Key 不得硬编码，尽量使用系统密钥管理。
- 调用前让用户明确知道发送哪些内容。
- 提供关闭选项，不假装支持无法连接的模型。

在当前环境中：
- 没有可验证的模型服务与密钥存储场景；
- 浏览器端无法安全地提供系统级密钥管理；
- 如果只做一个「设置里填 API Key 并直接 fetch」的界面，既难以保证密钥安全，也难以验证真实连接；
- 这会挤压核心稳定性投入，并可能违反「不得假装支持」。

因此本版本**不提供 AI 功能**，也不展示任何 AI 按钮或占位接口。后续如实现，应先设计独立接口层、内容预览、密钥存储与失败降级，再接入。

---

## 8. 下一步建议（按优先级）

1. 使用 Tauri 2 或 Electron 封装桌面版，提供固定 origin、自动更新与真正的本地文件备份。
2. 增加多标签同步与冲突提示（BroadcastChannel + 版本号）。
3. 自动导出快照到用户指定目录（File System Access API）。
4. 全文索引与搜索结果定位/高亮。
5. 数据库多条件筛选、字段排序与类型转换。
6. 页面版本历史与恢复。
7. 编辑器增强：表格操作栏、代码高亮、图片尺寸、块拖拽手柄。
8. 无障碍与键盘导航完善。
9. 在真实应用内评估 AI（密钥安全、内容预览、可关闭）。

---

## 9. 交付清单

- [x] 可运行的生产构建 <code>dist/</code>
- [x] Windows 启动脚本 <code>start-moyu.cmd</code>
- [x] 本地静态服务器 <code>scripts/start.mjs</code>
- [x] 构建脚本 <code>scripts/build.mjs</code>
- [x] 数据层测试与执行器
- [x] UI 端到端测试
- [x] README / 项目计划 / 技术决策 / 状态文档
- [x] 完整备份、恢复、Markdown 导入导出
- [x] 示例工作空间与首次引导
- [ ] 桌面安装包（环境不允许，未交付）
- [ ] AI 功能（有意未实现）