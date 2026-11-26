const base = "http://127.0.0.1:4201/api";
const client = "test-client";
async function api(path, options = {}) {
  const response = await fetch(base + path, {
    ...options,
    headers: { "x-moyu-client": client, ...(options.headers || {}) },
  });
  const type = response.headers.get("content-type") || "";
  if (!response.ok) {
    const data = type.includes("json") ? await response.json() : { error: await response.text() };
    const error = new Error(data.error || "HTTP " + response.status);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return type.includes("json") ? response.json() : response;
}

const boot = await api("/boot");
console.log("BOOT", boot.workspace.name, boot.pages.length, boot.settings.theme);
const welcome = boot.pages.find((page) => page.title === "欢迎来到墨屿");
const content = await api("/pages/" + welcome.id + "/content");
console.log("CONTENT", content.version, content.text.slice(0, 20));
const created = await api("/pages", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ title: "API 测试页面", parentId: null }),
});
console.log("CREATED", created.id);
const saved = await api("/pages/" + created.id + "/content", {
  method: "PUT",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    expectedVersion: 1,
    text: "API 版本一",
    doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "API 版本一" }] }] },
  }),
});
console.log("SAVED", saved);
let conflict = null;
try {
  await api("/pages/" + created.id + "/content", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ expectedVersion: 1, text: "旧版本", doc: { type: "doc", content: [] } }),
  });
} catch (error) { conflict = error; }
console.log("CONFLICT", conflict && conflict.status, conflict && conflict.data && conflict.data.latest && conflict.data.latest.version);

const dbPage = await api("/pages", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ title: "API 数据库", kind: "database" }),
});
const database = await api("/databases/by-page/" + dbPage.id);
const records = await api("/databases/" + database.id + "/records");
console.log("DATABASE", database.name, records.length);
const fields = database.fields;
const record = await api("/databases/" + database.id + "/records", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ values: { [fields[0].id]: "接口记录" } }),
});
console.log("RECORD", record.id);

const logoData = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z3ZkAAAAASUVORK5CYII=";
const workspace = await api("/workspace/logo", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ dataUrl: logoData }),
});
console.log("LOGO", workspace.logo === logoData);

const backup = await api("/backups/create", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ kind: "manual" }),
});
console.log("BACKUP", backup.fileName, backup.size, backup.status);
const backups = await api("/backups");
console.log("BACKUPS", backups.length, backups[0].status);
const restored = await api("/backups/restore", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ id: backup.id }),
});
console.log("RESTORE", restored.result.pages, restored.safety && restored.safety.kind);
const boot2 = await api("/boot");
console.log("RESTORED_BOOT", boot2.workspace.name, boot2.workspace.logo === logoData, boot2.pages.length);
const exportRes = await fetch(base + "/export/markdown", { headers: { "x-moyu-client": client } });
console.log("EXPORT_MD", exportRes.status, exportRes.headers.get("content-type"), (await exportRes.arrayBuffer()).byteLength);
const storage = await api("/storage");
console.log("STORAGE", storage.attachments, storage.pages);
console.log("API TESTS PASSED");
