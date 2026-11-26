import type { JSONContent } from "@tiptap/core";
import { db } from "./db";
import { createId } from "../../lib/id";
import { now, todayISO } from "../../lib/time";
import { extractText } from "../../lib/json";
import { DEFAULT_SETTINGS, type AppSettings, type DatabaseField, type DatabaseModel, type DatabaseRecord, type Page, type PageContent, type Workspace } from "../../types/models";
import { cacheSettings } from "./settings";

export async function getMeta(key: string): Promise<string | null> {
  const row = await db.meta.get(key);
  return row?.value ?? null;
}

export async function setMeta(key: string, value: string): Promise<void> {
  await db.meta.put({ key, value });
}

export async function getWorkspace(): Promise<Workspace | undefined> {
  return db.workspaces.toCollection().first();
}

export async function updateWorkspace(patch: Partial<Pick<Workspace, "name" | "icon" | "logo">>): Promise<void> {
  const workspace = await getWorkspace();
  if (!workspace) return;
  await db.workspaces.update(workspace.id, { ...patch, updatedAt: now() });
}

/**
 * Make sure a workspace exists. On the very first launch a small, genuinely
 * useful workspace is seeded; afterwards the user's data is never overwritten.
 */
export async function ensureWorkspace(): Promise<{ workspace: Workspace; firstRun: boolean }> {
  const existing = await getWorkspace();
  if (existing) return { workspace: existing, firstRun: false };
  const seeded = await getMeta("seeded");
  if (seeded === "1") {
    const at = now();
    const workspace: Workspace = { id: createId("ws"), name: "我的知识空间", icon: "🏝️", logo: "", createdAt: at, updatedAt: at };
    await db.workspaces.add(workspace);
    return { workspace, firstRun: false };
  }
  const result = await seedWorkspace();
  return { ...result, firstRun: true };
}

// ---------------------------------------------------------------------------
// Seed content
// ---------------------------------------------------------------------------

type Inline = JSONContent;
const t = (text: string, marks?: Inline["marks"]): Inline => ({ type: "text", text, ...(marks ? { marks } : {}) });
const p = (...content: Inline[]): JSONContent => ({ type: "paragraph", ...(content.length ? { content } : {}) });
const h = (level: number, text: string): JSONContent => ({ type: "heading", attrs: { level }, content: [t(text)] });
const ul = (items: string[]): JSONContent => ({
  type: "bulletList",
  content: items.map((item) => ({ type: "listItem", content: [p(t(item))] })),
});
const ol = (items: string[]): JSONContent => ({
  type: "orderedList",
  attrs: { start: 1, type: null },
  content: items.map((item) => ({ type: "listItem", content: [p(t(item))] })),
});
const tasks = (items: { text: string; checked: boolean }[]): JSONContent => ({
  type: "taskList",
  content: items.map((item) => ({
    type: "taskItem",
    attrs: { checked: item.checked },
    content: [p(t(item.text))],
  })),
});
const quote = (text: string): JSONContent => ({ type: "blockquote", content: [p(t(text))] });
const callout = (emoji: string, ...content: JSONContent[]): JSONContent => ({
  type: "callout",
  attrs: { emoji },
  content,
});
const code = (text: string, language = "ts"): JSONContent => ({
  type: "codeBlock",
  attrs: { language },
  content: [t(text)],
});
const hr: JSONContent = { type: "horizontalRule" };
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });
const pageLink = (pageId: string): Inline["marks"] => [
  { type: "link", attrs: { href: `moyu://page/${pageId}`, target: "_blank", rel: "noopener noreferrer", class: null } },
];
const table = (rows: string[][]): JSONContent => ({
  type: "table",
  content: rows.map((row, rowIndex) => ({
    type: "tableRow",
    content: row.map((cell) => ({
      type: rowIndex === 0 ? "tableHeader" : "tableCell",
      attrs: { colspan: 1, rowspan: 1, colwidth: null },
      content: [p(t(cell))],
    })),
  })),
});

function buildSeedData(welcomeId: string, quickstartId: string, editorGuideId: string, ideasId: string) {
  const at = now();
  const readingId = createId("pg");
  const readingNoteId = createId("pg");
  const writingId = createId("pg");
  const characterId = createId("pg");
  const tasksPageId = createId("pg");
  const statusField: DatabaseField = {
    id: createId("fld"),
    name: "状态",
    type: "select",
    width: 140,
    options: [
      { id: createId("opt"), name: "未开始", color: "gray" },
      { id: createId("opt"), name: "进行中", color: "blue" },
      { id: createId("opt"), name: "已完成", color: "green" },
    ],
  };
  const priorityField: DatabaseField = {
    id: createId("fld"),
    name: "优先级",
    type: "select",
    width: 120,
    options: [
      { id: createId("opt"), name: "高", color: "red" },
      { id: createId("opt"), name: "中", color: "amber" },
      { id: createId("opt"), name: "低", color: "gray" },
    ],
  };
  const titleField: DatabaseField = { id: createId("fld"), name: "任务", type: "text", width: 320 };
  const dateField: DatabaseField = { id: createId("fld"), name: "截止日期", type: "date", width: 150 };
  const doneField: DatabaseField = { id: createId("fld"), name: "完成", type: "checkbox", width: 90 };
  const fields = [titleField, statusField, priorityField, dateField, doneField];
  const [notStarted, inProgress, done] = statusField.options!;
  const [high, medium, low] = priorityField.options!;
  const dateOffset = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const taskRecords: { values: DatabaseRecord["values"]; order: number }[] = [
    { values: { [titleField.id]: "设计「墨屿」首页原型", [statusField.id]: inProgress.id, [priorityField.id]: high.id, [dateField.id]: dateOffset(2), [doneField.id]: false }, order: 0 },
    { values: { [titleField.id]: "整理本周阅读笔记", [statusField.id]: notStarted.id, [priorityField.id]: medium.id, [dateField.id]: dateOffset(4), [doneField.id]: false }, order: 1 },
    { values: { [titleField.id]: "导出第一份本地备份", [statusField.id]: done.id, [priorityField.id]: high.id, [dateField.id]: todayISO(), [doneField.id]: true }, order: 2 },
    { values: { [titleField.id]: "写作练习：雨夜场景", [statusField.id]: notStarted.id, [priorityField.id]: low.id, [dateField.id]: dateOffset(7), [doneField.id]: false }, order: 3 },
    { values: { [titleField.id]: "复盘本月学习计划", [statusField.id]: notStarted.id, [priorityField.id]: medium.id, [dateField.id]: dateOffset(10), [doneField.id]: false }, order: 4 },
  ];

  const contents: Record<string, JSONContent> = {
    [welcomeId]: doc(
      callout(
        "🏝️",
        p(t("欢迎来到墨屿。这是一个完全属于你的本地知识空间：不需要账号，也不依赖云端，所有内容都保存在这台设备上。")),
      ),
      h(2, "从这里开始"),
      p(
        t("左侧的页面目录会随着你的积累慢慢生长。你可以拖动页面调整层级，用星标把常用页面放进「收藏」，按 "),
        t("Ctrl/⌘ + K", [{ type: "bold" }]),
        t(" 直接搜索全部内容。"),
      ),
      ul([
        "打开「快速上手」，用五分钟熟悉页面、数据库与搜索。",
        "在「编辑器指南」里输入 / ，试试标题、列表、代码块和提示块。",
        "去「任务清单」数据库新增一条自己的任务。",
      ]),
      h(2, "今天可以做什么"),
      tasks([
        { text: "在「灵感收集」里写下今天的一个念头", checked: false },
        { text: "给「阅读笔记」添加一本书的摘录", checked: false },
        { text: "在设置中导出第一份备份", checked: false },
      ]),
      quote("真正的知识管理，不是收集更多，而是让重要的内容随时可被找回。"),
      h(3, "数据在你手中"),
      p(t("墨屿使用浏览器的本地数据库（IndexedDB）保存页面、数据库与附件。请定期在「设置 → 数据」中导出备份，备份是一份完整的 zip 压缩包。")),
      hr,
      p(t("下一步：") , t("快速上手", pageLink(quickstartId)), t(" · "), t("编辑器指南", pageLink(editorGuideId))),
    ),
    [quickstartId]: doc(
      callout("🚀", p(t("五分钟认识墨屿的工作方式。"))),
      h(2, "1. 建立你的结构"),
      ol([
        "用侧边栏顶部的 + 创建页面，页面之间可以无限嵌套。",
        "拖动页面到另一个页面中间，就能把它变成子页面。",
        "把长期使用的页面加星标，它会出现在「收藏」里。",
        "数据库也是一种页面：用表格记录任务、书单或任何结构化信息。",
      ]),
      h(2, "2. 记住几个快捷键"),
      table([
        ["快捷键", "作用"],
        ["Ctrl/⌘ + K", "全局搜索"],
        ["Ctrl/⌘ + N", "新建页面"],
        ["Ctrl/⌘ + S", "立即保存"],
        ["Ctrl/⌘ + \\", "收起 / 展开侧边栏"],
        ["/", "在编辑器中呼出块菜单"],
      ]),
      h(2, "3. 让知识产生连接"),
      p(t("在任意页面输入 / ，选择「链接到页面」，就可以连接到另一页。被链接页面的右侧会出现「反向链接」，知识因此从孤岛变成网络。")),
      callout("💡", p(t("提示：右侧面板的「大纲」可以快速跳转到长文档的任意章节。"))),
      h(2, "4. 记得备份"),
      p(t("设置 → 数据 → 导出完整备份。建议在重要整理之后导出一份，保存到你信任的磁盘。")),
    ),
    [editorGuideId]: doc(
      h(1, "编辑器指南"),
      p(
        t("这是一个段落，包含 "),
        t("加粗", [{ type: "bold" }]),
        t("、"),
        t("斜体", [{ type: "italic" }]),
        t("、"),
        t("删除线", [{ type: "strike" }]),
        t("、"),
        t("行内代码", [{ type: "code" }]),
        t("、"),
        t("高亮", [{ type: "highlight", attrs: { color: "var(--hl-yellow)" } }]),
        t("，以及一个"),
        t("指向欢迎页的链接", pageLink(welcomeId)),
        t("。"),
      ),
      h(2, "标题层级"),
      p(t("用一级到三级标题组织长文档。输入 # 加空格可以快速创建标题。")),
      h(3, "三级标题示例"),
      h(2, "列表"),
      ul(["无序列表：用于并列的想法", "可以按 Enter 继续，按 Tab 缩进", "按两次 Enter 退出列表"]),
      ol(["有序列表：用于步骤", "第二步", "第三步"]),
      tasks([
        { text: "已完成的任务会显示勾选状态", checked: true },
        { text: "点击左侧方框即可切换完成", checked: false },
      ]),
      h(2, "引用与代码"),
      quote("引用块适合放摘录、他人的观点，或需要强调的一句话。"),
      code("function greet(name: string) {\n  return `你好，${name}`;\n}\n\ngreet(\"墨屿\");", "ts"),
      h(2, "提示块"),
      callout("📌", p(t("提示块用于放置注意事项、灵感或需要一眼看到的信息。"), t(" 它同样可以包含多个段落。"))),
      h(2, "表格"),
      table([
        ["能力", "说明"],
        ["自动保存", "停止输入约 0.7 秒后写入本地数据库"],
        ["撤销 / 重做", "Ctrl/⌘ + Z / Shift + Ctrl/⌘ + Z"],
        ["Markdown 输入", "# 标题、- 列表、> 引用、``` 代码块"],
      ]),
      h(2, "图片与附件"),
      p(t("输入 / 选择「图片」或「文件附件」，文件会复制进本地附件库，不经过任何服务器。")),
      hr,
      p(t("回到 "), t("欢迎页", pageLink(welcomeId)), t("，或去 "), t("灵感收集", pageLink(ideasId)), t(" 写下你的第一个想法。")),
    ),
    [ideasId]: doc(
      callout("💡", p(t("这里是想法的临时码头。先写下来，之后再归类、连接、展开。"))),
      ul([
        "如果把知识库当成一座岛，导航比面积更重要。",
        "写作的阻力往往来自「必须写好」，而不是「开始写」。",
        "为每本书只保留三条真正会使用的笔记。",
        "一个页面只回答一个问题。",
      ]),
      p(t("随时把想到的句子丢进来，之后再整理。")),
    ),
  };

  const pages: Page[] = [];
  const addPage = (
    id: string,
    parentId: string | null,
    title: string,
    icon: string,
    order: number,
    options: { description?: string; kind?: Page["kind"]; favorite?: boolean } = {},
  ) => {
    pages.push({
      id,
      workspaceId: "",
      parentId,
      kind: options.kind ?? "doc",
      title,
      icon,
      description: options.description ?? "",
      favorite: options.favorite ?? false,
      trashedAt: null,
      order,
      createdAt: at,
      updatedAt: at,
      visitedAt: 0,
    });
  };

  addPage(welcomeId, null, "欢迎来到墨屿", "🏝️", 0, { favorite: true });
  addPage(quickstartId, welcomeId, "快速上手", "🚀", 0);
  addPage(editorGuideId, welcomeId, "编辑器指南", "✍️", 1);
  addPage(readingId, null, "阅读笔记", "📚", 1, { description: "读过的书、文章与摘录，按主题整理。" });
  addPage(readingNoteId, readingId, "《深度工作》摘录", "📖", 0);
  addPage(writingId, null, "小说创作", "✒️", 2, { description: "长篇创作的角色、场景与线索。" });
  addPage(characterId, writingId, "人物小传 · 林晚", "🧭", 0);
  addPage(ideasId, null, "灵感收集", "💡", 4, { description: "稍纵即逝的句子，先放在这里。" });
  addPage(tasksPageId, null, "任务清单", "📋", 3, {
    description: "用表格管理近期任务，切换到看板可以按状态查看。",
    kind: "database",
  });

  contents[readingId] = doc(
    callout("📚", p(t("阅读不是收集，而是与自己的问题对话。"))),
    h(2, "在读"),
    tasks([
      { text: "《深度工作》—— 已读到第三章", checked: false },
      { text: "《写作这回事》—— 摘录写作原则", checked: false },
    ]),
    h(2, "归档原则"),
    ul(["每本书只保留真正会使用的三条笔记", "摘录必须写一句自己的回应", "读完后把行动放进任务清单"]),
    p(t("关联："), t("灵感收集", pageLink(ideasId))),
  );
  contents[readingNoteId] = doc(
    h(2, "核心观点"),
    ol([
      "高质量工作产出 = 时间 × 专注度。",
      "深度工作是一种可以训练的能力，而不是天赋。",
      "注意力残留会显著降低下一项任务的表现。",
    ]),
    quote("你的注意力在哪里，你的人生就在哪里。"),
    h(2, "我的行动"),
    tasks([
      { text: "每天上午保留 90 分钟无打扰写作", checked: false },
      { text: "把手机放到另一个房间", checked: true },
      { text: "为深度工作时段准备一个固定的开场仪式", checked: false },
    ]),
    p(t("写下一个场景："), t("灵感收集", pageLink(ideasId))),
  );
  contents[writingId] = doc(
    h(2, "创作原则"),
    ul(["先写场景，再补设定", "每个角色都要有一个说不出口的欲望", "悬念来自信息差，而不是隐瞒"]),
    callout("🧭", p(t("长篇不是一次冲刺，而是一张慢慢展开的地图。"))),
    p(t("人物小传见 "), t("林晚", pageLink(characterId)), t("。")),
  );
  contents[characterId] = doc(
    p(t("「她一直在等一场不会来的雨。」", [{ type: "italic" }])),
    h(2, "基本信息"),
    ul(["年龄：29", "职业：旧书店店主", "常出现的地点：城南的骑楼、雨后的码头"]),
    h(2, "性格"),
    p(t("克制、敏锐，习惯用玩笑掩饰真正的在意。对旧物有近乎固执的珍惜，却很少保存自己的照片。")),
    h(2, "待展开"),
    tasks([
      { text: "她为什么回到这座城？", checked: false },
      { text: "那本一直没有卖出去的书是什么？", checked: false },
      { text: "与另一位主角的第一次冲突", checked: false },
    ]),
  );

  const database: DatabaseModel = {
    id: createId("dbs"),
    pageId: tasksPageId,
    name: "任务清单",
    fields,
    createdAt: at,
    updatedAt: at,
  };
  const records: DatabaseRecord[] = taskRecords.map((item) => ({
    id: createId("rec"),
    databaseId: database.id,
    values: item.values,
    order: item.order,
    createdAt: at,
    updatedAt: at,
  }));

  return { at, pages, contents, database, records };
}

async function seedWorkspace(): Promise<{ workspace: Workspace; firstRun: boolean }> {
  const at = now();
  const workspace: Workspace = {
    id: createId("ws"),
    name: "我的知识空间",
    icon: "🏝️",
    logo: "",
    createdAt: at,
    updatedAt: at,
  };
  const welcomeId = createId("pg");
  const quickstartId = createId("pg");
  const editorGuideId = createId("pg");
  const ideasId = createId("pg");
  const seed = buildSeedData(welcomeId, quickstartId, editorGuideId, ideasId);
  for (const page of seed.pages) page.workspaceId = workspace.id;
  seed.pages.find((page) => page.id === welcomeId)!.visitedAt = at;
  const pageContents: PageContent[] = Object.entries(seed.contents).map(([pageId, document]) => ({
    pageId,
    doc: document,
    text: extractText(document),
    updatedAt: at,
    version: 1,
  }));
  const settings: AppSettings = { ...DEFAULT_SETTINGS, lastPageId: welcomeId };

  await db.transaction(
    "rw",
    [db.workspaces, db.pages, db.contents, db.databases, db.records, db.settings, db.meta, db.links],
    async () => {
      await db.workspaces.add(workspace);
      await db.pages.bulkAdd(seed.pages);
      await db.contents.bulkAdd(pageContents);
      await db.databases.add(seed.database);
      await db.records.bulkAdd(seed.records);
      await db.settings.put({ key: "app", value: settings });
      await db.meta.put({ key: "seeded", value: "1" });
      await db.meta.put({ key: "onboarded", value: "0" });
    },
  );
  cacheSettings(settings);
  return { workspace, firstRun: true };
}
/** Remove everything and return to a blank, usable workspace. */
export async function resetToEmptyWorkspace(): Promise<void> {
  const at = now();
  const workspace: Workspace = {
    id: createId("ws"),
    name: "我的知识空间",
    icon: "🏝️",
    logo: "",
    createdAt: at,
    updatedAt: at,
  };
  const settings: AppSettings = { ...DEFAULT_SETTINGS };
  await db.transaction(
    "rw",
    [db.workspaces, db.pages, db.contents, db.databases, db.records, db.attachments, db.backups, db.settings, db.links, db.meta],
    async () => {
      await Promise.all([
        db.workspaces.clear(),
        db.pages.clear(),
        db.contents.clear(),
        db.databases.clear(),
        db.records.clear(),
        db.attachments.clear(),
        db.backups.clear(),
        db.settings.clear(),
        db.links.clear(),
        db.meta.clear(),
      ]);
      await db.workspaces.add(workspace);
      await db.settings.put({ key: "app", value: settings });
      await db.meta.put({ key: "seeded", value: "1" });
      await db.meta.put({ key: "onboarded", value: "1" });
    },
  );
  cacheSettings(settings);
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("moyu:")) localStorage.removeItem(key);
    }
  } catch {
    /* ignore */
  }
}