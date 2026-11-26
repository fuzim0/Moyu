import "../test/setup";
import { rejects } from "node:assert/strict";
import JSZip from "jszip";
import type { JSONContent } from "@tiptap/core";
import { clearAllData, db } from "../data/db";
import { ensureWorkspace, resetToEmptyWorkspace } from "../data/workspace";
import {
  createPage,
  deletePagePermanently,
  duplicatePage,
  getBacklinks,
  getPage,
  getPageContent,
  listActivePages,
  listPages,
  movePage,
  restorePage,
  savePageContent,
  searchPages,
  trashPage,
} from "../data/pages";
import {
  addField,
  addOption,
  createDatabase,
  createRecord,
  getDatabaseByPage,
  listRecords,
  patchRecordValues,
  removeField,
  updateField,
} from "../data/databases";
import { cleanupUnusedAttachments, getAttachment, saveAttachment } from "../data/attachments";
import { buildBackupJson, buildBackupZip, buildMarkdownZip, importBackupFile } from "../data/backup";
import { docToMarkdown, markdownFromPage } from "../lib/markdown";
import { getChildren, getDescendantIds } from "../lib/tree";
import { flushPage, scheduleSave, subscribeSaveState } from "../data/saveManager";
import { loadSettings, saveSettings } from "../data/settings";
import { markdownToDoc } from "../lib/markdownImport";
import { importMarkdownFiles } from "../data/importMarkdown";
import { applyFilter, applySearch, applySort, monthGrid, recordTitle } from "../features/database/viewUtils";
import { createEditorExtensions } from "../editor/extensions";

let failures = 0;
let passes = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passes++;
    console.log("  ✓ " + name);
  } catch (error) {
    failures++;
    console.error("  ✗ " + name);
    console.error("    " + (error instanceof Error ? error.stack?.split("\n").slice(0, 8).join("\n    ") : String(error)));
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function textDoc(...paragraphs: string[]): JSONContent {
  return {
    type: "doc",
    content: paragraphs.map((text) => ({
      type: "paragraph",
      content: text ? [{ type: "text", text }] : undefined,
    })),
  };
}

async function freshWorkspace() {
  await clearAllData();
  const { workspace } = await ensureWorkspace();
  return workspace;
}

console.log("\nData layer tests");

await test("seed creates a usable workspace exactly once", async () => {
  const workspace = await freshWorkspace();
  const pages = await listActivePages(workspace.id);
  assert(pages.length >= 8, "expected seeded pages, got " + pages.length);
  const welcome = pages.find((page) => page.title === "欢迎来到墨屿");
  assert(welcome, "welcome page missing");
  const firstCount = pages.length;
  const again = await ensureWorkspace();
  assert(again.workspace.id === workspace.id, "workspace id changed");
  assert((await listActivePages(workspace.id)).length === firstCount, "seed ran twice");
  const settings = await loadSettings();
  assert(settings.lastPageId === welcome.id, "welcome page should be the last opened page");
  const dbPage = pages.find((page) => page.kind === "database");
  assert(dbPage, "seeded database page missing");
  const database = await getDatabaseByPage(dbPage.id);
  assert(database && (await listRecords(database.id)).length >= 4, "seeded database records missing");
});

await test("page creation, nesting and safe moves", async () => {
  const workspace = await freshWorkspace();
  const parent = await createPage({ workspaceId: workspace.id, title: "父页面" });
  const child = await createPage({ workspaceId: workspace.id, parentId: parent.id, title: "子页面" });
  const grandchild = await createPage({ workspaceId: workspace.id, parentId: child.id, title: "孙页面" });
  let pages = await listActivePages(workspace.id);
  assert(getDescendantIds(pages, parent.id).includes(grandchild.id), "descendants not computed");

  await rejects(() => movePage(parent.id, grandchild.id), /不能把页面移动到/);
  await movePage(grandchild.id, null, 0);
  pages = await listActivePages(workspace.id);
  assert((await getPage(grandchild.id))?.parentId === null, "move to root failed");
  await movePage(grandchild.id, parent.id, 0);
  assert(getChildren(await listActivePages(workspace.id), parent.id).some((page) => page.id === grandchild.id), "move back failed");
});

await test("trash and restore preserve the whole subtree", async () => {
  const workspace = await freshWorkspace();
  const parent = await createPage({ workspaceId: workspace.id, title: "待删除" });
  const child = await createPage({ workspaceId: workspace.id, parentId: parent.id, title: "子项" });
  const ids = await trashPage(parent.id);
  assert(ids.includes(child.id), "trash should include descendants");
  assert((await getPage(parent.id))?.trashedAt !== null, "parent not trashed");
  assert((await getPage(child.id))?.trashedAt !== null, "child not trashed");
  assert(!(await listActivePages(workspace.id)).some((page) => page.id === child.id), "trashed page still active");
  await restorePage(parent.id);
  assert((await getPage(parent.id))?.trashedAt === null, "parent not restored");
  assert((await getPage(child.id))?.trashedAt === null, "child not restored");
});

await test("permanent delete removes descendants, contents and links", async () => {
  const workspace = await freshWorkspace();
  const target = await createPage({ workspaceId: workspace.id, title: "链接目标" });
  const parent = await createPage({ workspaceId: workspace.id, title: "永久删除" });
  const child = await createPage({ workspaceId: workspace.id, parentId: parent.id, title: "子页面" });
  const doc: JSONContent = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "指向目标" },
          { type: "text", text: "的链接", marks: [{ type: "link", attrs: { href: "moyu://page/" + target.id } }] },
        ],
      },
    ],
  };
  await savePageContent(child.id, doc, "指向目标 的链接");
  assert((await getBacklinks(target.id)).some((page) => page.id === child.id), "backlink missing before delete");
  await deletePagePermanently(parent.id);
  assert(!(await getPage(parent.id)), "parent still exists");
  assert(!(await getPage(child.id)), "child still exists");
  assert(!(await getBacklinks(target.id)).some((page) => page.id === child.id), "backlink not cleaned");
});

await test("content saving, search and backlinks", async () => {
  const workspace = await freshWorkspace();
  const target = await createPage({ workspaceId: workspace.id, title: "目标页面" });
  const source = await createPage({ workspaceId: workspace.id, title: "搜索测试笔记", description: "关于知识管理" });
  const doc: JSONContent = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "第一节" }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "这里有一个独一无二的检索词 星海" },
          { type: "text", text: " 关联", marks: [{ type: "link", attrs: { href: "moyu://page/" + target.id } }] },
        ],
      },
    ],
  };
  await savePageContent(source.id, doc, "第一节 这里有一个独一无二的检索词 星海 关联");
  const loaded = await getPageContent(source.id);
  assert(JSON.stringify(loaded.doc).includes("星海"), "content round-trip failed");
  const hits = await searchPages(workspace.id, "星海");
  assert(hits.some((hit) => hit.pageId === source.id), "search by body failed");
  const titleHits = await searchPages(workspace.id, "搜索测试");
  assert(titleHits[0]?.pageId === source.id, "title search ranking failed");
  const backlinks = await getBacklinks(target.id);
  assert(backlinks.some((page) => page.id === source.id), "backlinks not recorded");
  await savePageContent(source.id, textDoc("链接已删除"), "链接已删除");
  assert((await getBacklinks(target.id)).length === 0, "stale backlink not removed");
});

await test("database fields, records, options and cloning", async () => {
  const workspace = await freshWorkspace();
  const page = await createPage({ workspaceId: workspace.id, kind: "database", title: "项目库" });
  const database = await createDatabase(page.id, "项目库");
  const numberField = await addField(database.id, "number", "工时");
  const selectField = await addField(database.id, "select", "阶段");
  const option = await addOption(database.id, selectField.id, "进行中");
  const record = await createRecord(database.id, { [numberField.id]: 3, [selectField.id]: option.id });
  let updated = (await getDatabaseByPage(page.id))!;
  assert(updated.fields.some((field) => field.name === "工时"), "field not added");
  await updateField(database.id, numberField.id, { name: "预计工时" });
  await patchRecordValues(record.id, { [numberField.id]: 8 });
  let records = await listRecords(database.id);
  assert(records[0].values[numberField.id] === 8, "record patch failed");
  assert(records[0].values[selectField.id] === option.id, "select value failed");

  const sourcePage = await createPage({ workspaceId: workspace.id, title: "源数据库页", kind: "database" });
  await createDatabase(sourcePage.id, "源数据库");
  const sourceDb = (await getDatabaseByPage(sourcePage.id))!;
  const sourceSelect = sourceDb.fields.find((field) => field.type === "select")!;
  const sourceOption = sourceSelect.options![0];
  const sourceTitle = sourceDb.fields.find((field) => field.type === "text")!;
  await createRecord(sourceDb.id, { [sourceTitle.id]: "复制记录", [sourceSelect.id]: sourceOption.id });
  const copy = await duplicatePage(sourcePage.id);
  assert(copy, "database page clone failed");
  const copiedDb = (await getDatabaseByPage(copy!.id))!;
  const copiedRecords = await listRecords(copiedDb.id);
  assert(copiedRecords.length === 1, "clone record count");
  const copiedTitle = copiedDb.fields.find((field) => field.type === "text")!;
  const copiedSelect = copiedDb.fields.find((field) => field.type === "select")!;
  assert(copiedRecords[0].values[copiedTitle.id] === "复制记录", "text value not remapped");
  assert(copiedSelect.options?.some((item) => item.id === copiedRecords[0].values[copiedSelect.id]), "select value not remapped");
  assert(copiedDb.fields[0].id !== sourceDb.fields[0].id, "field ids should be new in the clone");

  await removeField(database.id, selectField.id);
  records = await listRecords(database.id);
  assert(!(selectField.id in records[0].values), "field value not cleaned");
  const latest = (await getDatabaseByPage(page.id))!;
  for (const field of latest.fields.slice(1)) {
    await removeField(database.id, field.id);
  }
  const lastField = (await getDatabaseByPage(page.id))!.fields[0];
  await rejects(() => removeField(database.id, lastField.id), /至少需要保留一个字段/);
});

await test("attachments are cleaned up when no longer referenced", async () => {
  await freshWorkspace();
  const workspace = (await ensureWorkspace()).workspace;
  const page = await createPage({ workspaceId: workspace.id, title: "附件页" });
  const attachment = await saveAttachment(new File(["hello attachment"], "note.txt", { type: "text/plain" }));
  assert(attachment.size === 16, "attachment size mismatch");
  assert(await getAttachment(attachment.id), "attachment missing");
  const doc: JSONContent = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "文件：", },
          { type: "text", text: "note.txt", marks: [] },
        ],
      },
      { type: "attachment", attrs: { attachmentId: attachment.id, name: "note.txt", size: 16, mime: "text/plain" } },
    ],
  };
  await savePageContent(page.id, doc, "文件 note.txt");
  await deletePagePermanently(page.id);
  assert(!(await getAttachment(attachment.id)), "orphaned attachment was not deleted");
});

await test("attachment cleanup removes only unreferenced files", async () => {
  const workspace = await freshWorkspace();
  const page = await createPage({ workspaceId: workspace.id, title: "附件清理" });
  const kept = await saveAttachment(new File(["keep"], "keep.txt", { type: "text/plain" }));
  const orphan = await saveAttachment(new File(["orphan"], "orphan.txt", { type: "text/plain" }));
  const doc: JSONContent = {
    type: "doc",
    content: [
      { type: "attachment", attrs: { attachmentId: kept.id, name: "keep.txt", size: 4, mime: "text/plain" } },
    ],
  };
  await savePageContent(page.id, doc, "keep.txt");
  const result = await cleanupUnusedAttachments();
  assert(result.count === 1, "expected one orphan, got " + result.count);
  assert(await getAttachment(kept.id), "referenced attachment was deleted");
  assert(!(await getAttachment(orphan.id)), "orphan attachment was not deleted");
});

await test("full backup zip restores pages, records, links, settings and attachments", async () => {
  const workspace = await freshWorkspace();
  const target = await createPage({ workspaceId: workspace.id, title: "备份目标" });
  const source = await createPage({ workspaceId: workspace.id, title: "备份源" });
  const attachment = await saveAttachment(new File(["backup-bytes"], "data.bin", { type: "application/octet-stream" }));
  const doc: JSONContent = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "备份关键词 银河" },
          { type: "text", text: " 链接", marks: [{ type: "link", attrs: { href: "moyu://page/" + target.id } }] },
        ],
      },
      { type: "attachment", attrs: { attachmentId: attachment.id, name: "data.bin", size: 12, mime: "application/octet-stream" } },
    ],
  };
  await savePageContent(source.id, doc, "备份关键词 银河 链接");
  const dbPage = await createPage({ workspaceId: workspace.id, kind: "database", title: "备份数据库" });
  const database = await createDatabase(dbPage.id, "备份数据库");
  const titleField = database.fields.find((field) => field.type === "text")!;
  await createRecord(database.id, { [titleField.id]: "记录甲" });
  await saveSettings({ theme: "dark", fontSize: 18 });

  const blob = await buildBackupZip();
  assert(blob.size > 500, "backup zip too small");
  const file = new File([await blob.arrayBuffer()], "backup.zip", { type: "application/zip" });
  await clearAllData();
  const result = await importBackupFile(file);
  assert(result.pages >= 3, "imported page count");
  assert(result.attachments === 1, "imported attachment count");
  const pages = await listPages((await ensureWorkspace()).workspace.id);
  const importedSource = pages.find((page) => page.title === "备份源");
  assert(importedSource, "source page missing after import");
  const importedContent = await getPageContent(importedSource!.id);
  assert(importedContent.text.includes("银河"), "content missing after import");
  const importedTarget = pages.find((page) => page.title === "备份目标");
  assert(importedTarget, "target missing");
  assert((await getBacklinks(importedTarget!.id)).some((page) => page.id === importedSource!.id), "link missing after import");
  const importedAttachment = await getAttachment(attachment.id);
  assert(importedAttachment, "attachment missing after import");
  assert((await importedAttachment!.blob.text()) === "backup-bytes", "attachment bytes mismatch");
  const importedSettings = await loadSettings();
  assert(importedSettings.theme === "dark" && importedSettings.fontSize === 18, "settings not restored");
  const importedPage = pages.find((page) => page.title === "备份数据库");
  const importedDatabase = await getDatabaseByPage(importedPage!.id);
  assert(importedDatabase && (await listRecords(importedDatabase.id)).length === 1, "database records missing after import");

  const jsonBlob = await buildBackupJson();
  const json = JSON.parse(await jsonBlob.text());
  assert(json.app === "moyu" && json.version === 1, "json backup shape");
  assert(json.attachments.length === 1, "json backup attachment metadata");
});

await test("markdown export preserves structure and page hierarchy", async () => {
  await freshWorkspace();
  const workspace = (await ensureWorkspace()).workspace;
  const parent = await createPage({ workspaceId: workspace.id, title: "父笔记" });
  const child = await createPage({ workspaceId: workspace.id, parentId: parent.id, title: "子笔记" });
  const doc: JSONContent = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "小节" }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "加粗", marks: [{ type: "bold" }] },
          { type: "text", text: " 和 " },
          { type: "text", text: "链接", marks: [{ type: "link", attrs: { href: "moyu://page/" + parent.id } }] },
        ],
      },
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "条目一" }] }] },
          {
            type: "listItem",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "条目二" }] },
              {
                type: "bulletList",
                content: [
                  { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "嵌套" }] }] },
                ],
              },
            ],
          },
        ],
      },
      { type: "codeBlock", attrs: { language: "ts" }, content: [{ type: "text", text: "const x = 1;" }] },
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "A" }] }] },
              { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "B" }] }] },
            ],
          },
          {
            type: "tableRow",
            content: [
              { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "1" }] }] },
              { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "2" }] }] },
            ],
          },
        ],
      },
    ],
  };
  await savePageContent(child.id, doc, "小节 加粗 链接 条目一 条目二 嵌套 const x = 1;");
  const markdown = docToMarkdown(doc, { resolvePageLink: () => "../父笔记/index.md" });
  assert(markdown.includes("## 小节"), "heading missing");
  assert(markdown.includes("**加粗**"), "bold missing");
  assert(markdown.includes("[链接](../父笔记/index.md)"), "page link missing");
  assert(markdown.includes("- 条目一"), "bullet missing");
  assert(markdown.includes("  - 嵌套"), "nested bullet missing");
  assert(markdown.includes("```ts"), "code fence missing");
  assert(markdown.includes("| A | B |"), "table header missing");
  const pageMarkdown = markdownFromPage("子笔记", doc);
  assert(pageMarkdown.startsWith("# 子笔记"), "page title missing");

  const zipBlob = await buildMarkdownZip();
  const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  const entries = Object.keys(zip.files);
  assert(entries.some((name) => name.endsWith("父笔记/index.md")), "parent page not exported: " + entries.join(", "));
  assert(entries.some((name) => name.endsWith("父笔记/子笔记/index.md")), "nested page path missing");
  assert(entries.some((name) => name.endsWith("README.md")), "readme missing");
});

await test("save manager flushes pending content and reports failures", async () => {
  await freshWorkspace();
  const workspace = (await ensureWorkspace()).workspace;
  const page = await createPage({ workspaceId: workspace.id, title: "保存测试" });
  const statuses: string[] = [];
  const unsubscribe = subscribeSaveState((state) => statuses.push(state.status));
  scheduleSave(page.id, textDoc("立即保存的内容"), "立即保存的内容");
  await flushPage(page.id);
  unsubscribe();
  const content = await getPageContent(page.id);
  assert(content.text.includes("立即保存的内容"), "flush did not persist");
  assert(statuses.includes("saving") && statuses.includes("saved"), "save status not emitted: " + statuses.join(","));
  scheduleSave("missing-page", textDoc("x"), "x");
  await rejects(() => flushPage("missing-page"), /页面不存在/);
});

await test("settings persist and reset returns a blank workspace", async () => {
  await freshWorkspace();
  await saveSettings({ theme: "light", fontSize: 17, contentWidth: 820 });
  const settings = await loadSettings();
  assert(settings.fontSize === 17 && settings.contentWidth === 820, "settings not persisted");
  await resetToEmptyWorkspace();
  const workspace = (await ensureWorkspace()).workspace;
  assert((await listActivePages(workspace.id)).length === 0, "reset should leave no pages");
  const row = await db.settings.get("app");
  assert(row, "settings row should exist after reset");
  const blank = await loadSettings();
  assert(blank.theme === "system", "reset should restore default theme");
});

await test("markdown files import into real pages", async () => {
  const workspace = await freshWorkspace();
  const file = new File(
    [
      "# Markdown 导入测试\n\n这是 **导入** 的正文，含关键词 星河。\n\n- 条目 A\n- 条目 B\n\n\`\`\`js\nconst y = 2;\n\`\`\`\n",
    ],
    "导入测试.md",
    { type: "text/markdown" },
  );
  const created = await importMarkdownFiles([file], workspace.id);
  assert(created.length === 1, "expected one imported page");
  const content = await getPageContent(created[0].id);
  assert(content.text.includes("星河"), "imported body missing: " + content.text);
  assert(JSON.stringify(content.doc).includes("bold"), "bold mark missing");
  assert(JSON.stringify(content.doc).includes("bulletList"), "list missing");
  assert(JSON.stringify(content.doc).includes("codeBlock"), "code block missing");
  const hits = await searchPages(workspace.id, "星河");
  assert(hits.some((hit) => hit.pageId === created[0].id), "imported page not searchable");

  const doc = await markdownToDoc("## 标题\n\n普通段落", createEditorExtensions([]));
  assert(doc.type === "doc", "markdownToDoc shape");
});

await test("database view helpers filter, sort and search", async () => {
  const textField = { id: "f-text", name: "任务", type: "text" as const, width: 200 };
  const statusField = {
    id: "f-status",
    name: "状态",
    type: "select" as const,
    options: [
      { id: "opt-a", name: "未开始", color: "gray" },
      { id: "opt-b", name: "已完成", color: "green" },
    ],
  };
  const numberField = { id: "f-num", name: "工时", type: "number" as const };
  const doneField = { id: "f-done", name: "完成", type: "checkbox" as const };
  const fields = [textField, statusField, numberField, doneField];
  const base = { databaseId: "d", createdAt: 0, updatedAt: 0 };
  const records = [
    { ...base, id: "r1", order: 0, values: { "f-text": "写周报", "f-status": "opt-a", "f-num": 3, "f-done": false } },
    { ...base, id: "r2", order: 1, values: { "f-text": "整理笔记", "f-status": "opt-b", "f-num": 1, "f-done": true } },
    { ...base, id: "r3", order: 2, values: { "f-text": "阅读", "f-status": "opt-a", "f-num": 8, "f-done": false } },
  ] as never[];
  assert(applyFilter(records, fields, null).length === 3, "empty filter");
  assert(applyFilter(records, fields, { fieldId: "f-text", operator: "contains", value: "笔记" }).length === 1, "contains filter");
  assert(applyFilter(records, fields, { fieldId: "f-status", operator: "equals", value: "opt-b" }).length === 1, "select filter");
  assert(applyFilter(records, fields, { fieldId: "f-done", operator: "isChecked", value: "" }).length === 1, "checked filter");
  assert(applyFilter(records, fields, { fieldId: "f-done", operator: "isNotChecked", value: "" }).length === 2, "unchecked filter");
  assert(applyFilter(records, fields, { fieldId: "f-num", operator: "isEmpty", value: "" }).length === 0, "isEmpty filter");
  const ascending = applySort(records, fields, { fieldId: "f-num", direction: "asc" });
  assert(ascending.map((record) => record.id).join(",") === "r2,r1,r3", "number sort ascending");
  const descending = applySort(records, fields, { fieldId: "f-num", direction: "desc" });
  assert(descending.map((record) => record.id).join(",") === "r3,r1,r2", "number sort descending");
  assert(applySearch(records, fields, "阅读").length === 1, "search filter");
  assert(applySearch(records, fields, "已完成").length === 1, "search option label");
  const database = { id: "d", pageId: "p", name: "测试", fields, createdAt: 0, updatedAt: 0 };
  assert(recordTitle(database, records[0] as never) === "写周报", "record title");
  const grid = monthGrid(2026, 10);
  assert(grid.length === 42, "calendar grid 42 cells");
  assert(grid.some((cell) => cell.inMonth), "calendar has current month days");
});

console.log("\n" + passes + " passed, " + failures + " failed");
if (failures > 0) process.exitCode = 1;