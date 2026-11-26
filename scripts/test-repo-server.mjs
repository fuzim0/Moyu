import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { createStore } from "../server/store.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "moyu-repo-"));
const events = [];
const store = createStore({ dataDir: dir, onCommit: (event) => events.push(event) });
const repo = await import("../server/repo-bundle.mjs");

const { workspace, firstRun } = await repo.ensureWorkspace();
assert.equal(firstRun, true);
const pages = await repo.listActivePages(workspace.id);
assert.ok(pages.length >= 8, "seed pages " + pages.length);
const welcome = pages.find((p) => p.title === "欢迎来到墨屿");
assert.ok(welcome);
const content = await repo.getPageContent(welcome.id);
assert.ok(content.text.includes("欢迎"), "seed content");
assert.equal(content.version, 1);

const page = await repo.createPage({ workspaceId: workspace.id, title: "冲突测试" });
let current = await repo.getPageContent(page.id);
assert.equal(current.version, 1);
const saved = await repo.savePageContent(page.id, { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "版本一" }] }] }, "版本一", current.version);
assert.equal(saved.version, 2);
await assert.rejects(
  () => repo.savePageContent(page.id, { type: "doc", content: [] }, "", 1),
  (error) => error.name === "ContentConflictError" && error.latest.version === 2,
);
const forced = await repo.savePageContent(page.id, { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "版本二" }] }] }, "版本二", 2);
assert.equal(forced.version, 3);

const dbPage = await repo.createPage({ workspaceId: workspace.id, kind: "database", title: "测试数据库" });
const database = await repo.createDatabase(dbPage.id, "测试数据库");
const field = await repo.addField(database.id, "number", "数值");
const record = await repo.createRecord(database.id, { [field.id]: 42 });
await repo.patchRecordValues(record.id, { [field.id]: 43 });
assert.equal((await repo.listRecords(database.id))[0].values[field.id], 43);

const attachment = await repo.saveAttachment(new File(["hello"], "hello.txt", { type: "text/plain" }));
assert.ok(fs.existsSync(path.join(dir, "attachments", attachment.id)), "attachment file");
const doc = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "备份关键词 星海" }] },
    { type: "attachment", attrs: { attachmentId: attachment.id, name: "hello.txt", size: 5, mime: "text/plain" } },
  ],
};
await repo.savePageContent(page.id, doc, "备份关键词 星海", 3);

const zip = await repo.buildBackupZip();
assert.ok(zip.size > 1000);
const zipFile = new File([await zip.arrayBuffer()], "backup.zip", { type: "application/zip" });
const beforePages = (await repo.listPages(workspace.id)).length;
const result = await repo.importBackupFile(zipFile);
assert.ok(result.pages >= beforePages);
const restoredWorkspace = (await repo.ensureWorkspace()).workspace;
const restoredPages = await repo.listActivePages(restoredWorkspace.id);
const restored = restoredPages.find((p) => p.title === "冲突测试");
assert.ok(restored);
const restoredContent = await repo.getPageContent(restored.id);
assert.ok(restoredContent.text.includes("星海"));
const restoredAttachment = await repo.getAttachment(attachment.id);
assert.equal(await restoredAttachment.blob.text(), "hello");

const mdZip = await repo.buildMarkdownZip();
assert.ok(mdZip.size > 1000);
assert.ok(events.length > 0, "commit events");
store.close();
console.log("SERVER REPO TESTS PASSED", dir, "pages", restoredPages.length);
