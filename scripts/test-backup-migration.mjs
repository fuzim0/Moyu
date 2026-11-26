import JSZip from "jszip";
import assert from "node:assert/strict";
import fs from "node:fs";

const BASE = "http://127.0.0.1:4203";
const HEAD = { "x-moyu-client": "backup-test" };
async function api(path, options = {}) {
  const res = await fetch(BASE + "/api" + path, { ...options, headers: { ...HEAD, ...(options.headers || {}) } });
  const type = res.headers.get("content-type") || "";
  const data = type.includes("json") ? await res.json() : await res.text();
  if (!res.ok) throw new Error((data && data.error) || "HTTP " + res.status);
  return data;
}
const logo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z3ZkAAAAASUVORK5CYII=";
let boot = await api("/boot");
await api("/workspace/logo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dataUrl: logo }) });
await api("/workspace", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "备份前名称" }) });
const manual = await api("/backups/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "manual" }) });
assert.equal(manual.status, "valid");
assert.ok(fs.existsSync(manual.path + ".sha256"), "checksum sidecar");
await api("/workspace", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "备份后修改" }) });
const restore = await api("/backups/restore", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: manual.id }) });
assert.equal(restore.safety.kind, "safety");
boot = await api("/boot");
assert.equal(boot.workspace.name, "备份前名称");
assert.equal(boot.workspace.logo, logo, "logo restored from backup");
console.log("RESTORE_LOGO_OK", restore.result.pages);

// Automatic backup schedules for a due interval.
await api("/settings", {
  method: "PATCH",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ backupIntervalMinutes: 1, lastBackupAt: Date.now() - 120000, backupRetention: 3 }),
});
await new Promise((resolve) => setTimeout(resolve, 6500));
const afterAuto = await api("/backups");
assert.ok(afterAuto.some((entry) => entry.kind === "auto" && entry.status === "valid"), "automatic backup created");
await api("/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ backupIntervalMinutes: 0 }) });
console.log("AUTO_BACKUP_OK", afterAuto.map((e) => e.kind).join(","));

// Legacy web zip (no manifest, no database.sqlite, logo absent).
const zip = new JSZip();
const now = Date.now();
const attId = "att_legacy";
const attachmentBytes = Buffer.from("legacy attachment bytes");
zip.file("attachments/" + attId, attachmentBytes);
zip.file("workspace.json", JSON.stringify({
  app: "moyu",
  version: 1,
  exportedAt: new Date().toISOString(),
  workspace: { id: "ws_legacy", name: "旧版知识库", icon: "📚", createdAt: now, updatedAt: now },
  pages: [
    { id: "p1", workspaceId: "ws_legacy", parentId: null, kind: "doc", title: "旧版欢迎页", icon: "🏝️", description: "", favorite: true, trashedAt: null, order: 0, createdAt: now, updatedAt: now, visitedAt: now },
    { id: "p2", workspaceId: "ws_legacy", parentId: "p1", kind: "doc", title: "旧版子页面", icon: "", description: "", favorite: false, trashedAt: null, order: 0, createdAt: now, updatedAt: now, visitedAt: 0 },
    { id: "p3", workspaceId: "ws_legacy", parentId: null, kind: "database", title: "旧版任务库", icon: "📋", description: "", favorite: false, trashedAt: null, order: 1, createdAt: now, updatedAt: now, visitedAt: 0 },
  ],
  contents: [
    { pageId: "p1", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "旧版正文关键词 LEGACY-777" }] }] }, text: "旧版正文关键词 LEGACY-777", updatedAt: now },
    { pageId: "p2", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "子页面内容" }] }] }, text: "子页面内容", updatedAt: now },
  ],
  databases: [{ id: "d_legacy", pageId: "p3", name: "旧版任务库", fields: [{ id: "f1", name: "任务", type: "text", width: 240 }, { id: "f2", name: "状态", type: "select", options: [{ id: "o1", name: "未开始", color: "gray" }] }], createdAt: now, updatedAt: now }],
  records: [{ id: "r_legacy", databaseId: "d_legacy", values: { f1: "迁移后的任务", f2: "o1" }, order: 0, createdAt: now, updatedAt: now }],
  settings: { theme: "dark", fontSize: 17, contentWidth: 820, backupIntervalMinutes: 0, backupDir: "", backupRetention: 10, lastBackupAt: null },
  links: [],
  attachments: [{ id: attId, name: "legacy.txt", mime: "text/plain", size: attachmentBytes.length, path: "attachments/" + attId }],
}, null, 2));
zip.file("README.txt", "legacy web backup");
const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });
const form = new FormData();
form.append("file", new Blob([zipBuffer], { type: "application/zip" }), "legacy-web-backup.zip");
const importRes = await fetch(BASE + "/api/backups/import?name=legacy-web-backup.zip", { method: "POST", headers: HEAD, body: zipBuffer });
const importData = await importRes.json();
assert.ok(importRes.ok, importData.error);
assert.equal(importData.result.pages, 3);
assert.ok(importData.safety && importData.safety.kind === "safety");
assert.ok(fs.existsSync(importData.originalPath), "original legacy zip preserved");
boot = await api("/boot");
assert.equal(boot.workspace.name, "旧版知识库");
assert.equal(boot.settings.theme, "dark");
const legacyPages = await api("/pages");
assert.equal(legacyPages.length, 3);
const legacyContent = await api("/pages/p1/content");
assert.ok(legacyContent.text.includes("LEGACY-777"));
const legacyDb = await api("/databases/by-page/p3");
const legacyRecords = await api("/databases/" + legacyDb.id + "/records");
assert.equal(legacyRecords.length, 1);
assert.equal(legacyRecords[0].values.f1, "迁移后的任务");
const attRes = await fetch(BASE + "/api/attachments/" + attId + "/raw", { headers: HEAD });
assert.equal(attRes.status, 200);
assert.equal(Buffer.from(await attRes.arrayBuffer()).toString(), "legacy attachment bytes");
console.log("LEGACY_MIGRATION_OK", importData.result, "safety", importData.safety.id);
console.log("BACKUP MIGRATION TESTS PASSED");
