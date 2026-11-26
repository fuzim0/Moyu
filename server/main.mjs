import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createStore } from "./store.mjs";
import { BackupManager } from "./backups.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function argValue(name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}

const appVersion = "1.0.0";
const dataDir = path.resolve(argValue("--data-dir", path.join(process.env.APPDATA || process.cwd(), "Moyu")));
const appDir = path.resolve(argValue("--app-dir", path.join(__dirname, "..", "dist")));
const requestedPort = Number(argValue("--port", "0"));
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(path.join(dataDir, "attachments"), { recursive: true });
fs.mkdirSync(path.join(dataDir, "backups"), { recursive: true });
fs.mkdirSync(path.join(dataDir, "logs"), { recursive: true });

const log = (...messages) => {
  const line = new Date().toISOString() + " " + messages.map((m) => (typeof m === "string" ? m : JSON.stringify(m))).join(" ");
  console.log(line);
  try { fs.appendFileSync(path.join(dataDir, "logs", "server.log"), line + "\n"); } catch { /* ignore */ }
};

process.on("uncaughtException", (error) => log("uncaught", error && error.stack ? error.stack : String(error)));
process.on("unhandledRejection", (error) => log("unhandled", error && error.stack ? error.stack : String(error)));

const sseClients = new Set();
let store = null;
let repo = null;
let backupManager = null;
let settings = null;

const storeInstance = createStore({
  dataDir,
  log: (...messages) => log("[store]", ...messages),
  onCommit: (event) => {
    const payload = "event: change\ndata: " + JSON.stringify(event) + "\n\n";
    for (const client of sseClients) {
      try { client.write(payload); } catch { sseClients.delete(client); }
    }
  },
});
store = storeInstance;

repo = await import("./repo-bundle.mjs");

async function bootstrap() {
  const { workspace } = await repo.ensureWorkspace();
  settings = await repo.loadSettings();
  backupManager = new BackupManager({
    store,
    repo,
    dataDir,
    appVersion,
    getSettings: () => settings,
    saveSettings: async (patch) => {
      settings = await repo.saveSettings(patch);
      return settings;
    },
    log: (...messages) => log("[backup]", ...messages),
    serialize: (task) => serialize(task),
  });
  await backupManager.syncLogoFile();
  backupManager.schedule();
  log("bootstrapped workspace", workspace.id, "pages", (await repo.listActivePages(workspace.id)).length);
}

await bootstrap();

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

function fail(res, status, error, extra) {
  const message = error instanceof Error ? error.message : String(error);
  if (status >= 500) log("api error", message, error && error.stack ? error.stack : "");
  json(res, status, Object.assign({ error: message }, extra || {}));
}

async function readBody(req, limit = 260 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("请求内容过大"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readJson(req, limit) {
  const buffer = await readBody(req, limit);
  if (buffer.length === 0) return {};
  return JSON.parse(buffer.toString("utf8"));
}

function sendBuffer(res, buffer, contentType, downloadName) {
  res.writeHead(200, {
    "Content-Type": contentType || "application/octet-stream",
    "Content-Length": buffer.length,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...(downloadName ? { "Content-Disposition": 'attachment; filename="' + encodeURIComponent(downloadName) + '"' } : {}),
  });
  res.end(buffer);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

async function serveStatic(req, res, pathname) {
  let relative = pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1));
  if (relative.includes("..")) { res.writeHead(403); res.end("Forbidden"); return; }
  const file = path.join(appDir, relative);
  const rel = path.relative(appDir, file);
  if (rel.startsWith("..") || path.isAbsolute(rel)) { res.writeHead(403); res.end("Forbidden"); return; }
  try {
    const stat = await fsp.stat(file);
    if (stat.isDirectory()) throw new Error("directory");
    const data = await fsp.readFile(file);
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": data.length,
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=0, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(data);
  } catch {
    if (path.extname(relative)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    try {
      const data = await fsp.readFile(path.join(appDir, "index.html"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": data.length, "Cache-Control": "no-cache" });
      res.end(data);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("App not built");
    }
  }
}

let writeQueue = Promise.resolve();
function serialize(task) {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}

async function attachmentMeta(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    mime: row.mime,
    size: row.size,
    createdAt: row.createdAt,
    url: "/api/attachments/" + row.id + "/raw",
  };
}

function clientId(req) {
  return String(req.headers["x-moyu-client"] || "anonymous");
}

async function handleApi(req, res, url) {
  const method = req.method || "GET";
  const parts = url.pathname.split("/").filter(Boolean);
  const isWrite = method !== "GET" && method !== "HEAD";

  const run = async () => {
    if (method === "GET" && parts.length === 2 && parts[1] === "health") {
      return json(res, 200, { ok: true, version: appVersion, revision: store.revision, dataDir, appDir });
    }
    if (method === "GET" && parts.length === 2 && parts[1] === "boot") {
      const { workspace } = await repo.ensureWorkspace();
      const settings = await repo.loadSettings();
      const pages = await repo.listActivePages(workspace.id);
      const onboarded = await repo.getMeta("onboarded");
      return json(res, 200, {
        workspace,
        settings,
        pages,
        onboarded: onboarded === "1",
        revision: store.revision,
        dataDir,
        appVersion,
        backupDefaultDir: backupManager.defaultDir(),
      });
    }
    if (parts[1] === "info" && method === "GET") {
      return json(res, 200, { dataDir, appDir, appVersion, revision: store.revision, platform: process.platform });
    }
    if (parts[1] === "settings" && parts.length === 2) {
      if (method === "GET") return json(res, 200, await repo.loadSettings());
      if (method === "PATCH") {
        const body = await readJson(req);
        settings = await repo.saveSettings(body || {});
        backupManager.schedule();
        return json(res, 200, settings);
      }
    }
    if (parts[1] === "meta" && parts.length === 3) {
      if (method === "GET") return json(res, 200, { value: await repo.getMeta(parts[2]) });
      if (method === "PUT") {
        const body = await readJson(req);
        await repo.setMeta(parts[2], String(body.value === undefined ? "" : body.value));
        return json(res, 200, { ok: true });
      }
    }
    if (parts[1] === "workspace" && parts.length === 2 && method === "GET") {
      const workspace = await repo.getWorkspace();
      return workspace ? json(res, 200, workspace) : fail(res, 404, "工作空间不存在");
    }
    if (parts[1] === "workspace" && parts.length === 2 && method === "PATCH") {
      const body = await readJson(req);
      await repo.updateWorkspace(body || {});
      return json(res, 200, await repo.getWorkspace());
    }
    if (parts[1] === "workspace" && parts[2] === "reset" && method === "POST") {
      const body = await readJson(req).catch(() => ({}));
      backupManager.stop();
      if (backupManager.running) { try { await backupManager.running; } catch { /* ignore */ } }
      await repo.resetToEmptyWorkspace();
      if (body && body.full) {
        for (const sub of ["attachments", "backups", "branding"]) {
          const target = path.join(dataDir, sub);
          try { fs.rmSync(target, { recursive: true, force: true }); } catch { /* ignore */ }
          try { fs.mkdirSync(target, { recursive: true }); } catch { /* ignore */ }
        }
      }
      settings = await repo.loadSettings();
      await backupManager.syncLogoFile();
      backupManager.schedule();
      return json(res, 200, { ok: true, workspace: await repo.getWorkspace() });
    }
    if (parts[1] === "workspace" && parts[2] === "logo" && parts.length === 3) {
      if (method === "DELETE") {
        await repo.updateWorkspace({ logo: "" });
        try { fs.rmSync(path.join(dataDir, "branding"), { recursive: true, force: true }); } catch { /* ignore */ }
        return json(res, 200, await repo.getWorkspace());
      }
      if (method === "POST") {
        const body = await readJson(req, 10 * 1024 * 1024);
        const dataUrl = String(body.dataUrl || "");
        if (!/^data:image\/(png|jpeg|jpg|webp);base64,/.test(dataUrl)) return fail(res, 400, "图标必须是 PNG/JPG/WEBP 图片");
        if (dataUrl.length > 6 * 1024 * 1024) return fail(res, 400, "图标文件过大");
        await repo.updateWorkspace({ logo: dataUrl });
        await backupManager.syncLogoFile();
        return json(res, 200, await repo.getWorkspace());
      }
    }
    if (parts[1] === "pages") {
      if (parts.length === 2 && method === "GET") {
        const workspace = await repo.getWorkspace();
        const trashed = url.searchParams.get("trashed");
        if (trashed === "all") return json(res, 200, await repo.listPages(workspace.id));
        if (trashed === "1") return json(res, 200, await repo.listTrashedPages(workspace.id));
        return json(res, 200, await repo.listActivePages(workspace.id));
      }
      if (parts.length === 2 && method === "POST") {
        const workspace = await repo.getWorkspace();
        const body = await readJson(req);
        const page = await repo.createPage({
          workspaceId: workspace.id,
          parentId: body.parentId === undefined ? null : body.parentId,
          title: body.title || "",
          icon: body.icon || "",
          kind: body.kind === "database" ? "database" : "doc",
          description: body.description || "",
        });
        if (page.kind === "database") await repo.createDatabase(page.id, page.title || "新建数据库");
        return json(res, 201, page);
      }
      const id = parts[2];
      const sub = parts[3];
      if (id && !sub) {
        if (method === "GET") {
          const page = await repo.getPage(id);
          return page ? json(res, 200, page) : fail(res, 404, "页面不存在");
        }
        if (method === "PATCH") {
          const body = await readJson(req);
          const page = await repo.updatePage(id, body || {});
          return page ? json(res, 200, page) : fail(res, 404, "页面不存在");
        }
        if (method === "DELETE") {
          await repo.deletePagePermanently(id);
          return json(res, 200, { ok: true });
        }
      }
      if (id && sub === "content") {
        if (method === "GET") return json(res, 200, await repo.getPageContent(id));
        if (method === "PUT") {
          const body = await readJson(req, 30 * 1024 * 1024);
          const force = body.force === true;
          const result = await repo.savePageContent(id, body.doc, String(body.text || ""), force ? undefined : body.expectedVersion);
          return json(res, 200, result);
        }
      }
      if (id && sub === "favorite" && method === "POST") {
        const favorite = await repo.toggleFavorite(id);
        return json(res, 200, { favorite });
      }
      if (id && sub === "touch" && method === "POST") {
        await repo.touchPage(id);
        return json(res, 200, { ok: true });
      }
      if (id && sub === "trash" && method === "POST") {
        return json(res, 200, { ids: await repo.trashPage(id) });
      }
      if (id && sub === "restore" && method === "POST") {
        await repo.restorePage(id);
        return json(res, 200, { ok: true });
      }
      if (id && sub === "move" && method === "POST") {
        const body = await readJson(req);
        await repo.movePage(id, body.parentId === undefined ? null : body.parentId, body.index);
        return json(res, 200, { ok: true });
      }
      if (id && sub === "duplicate" && method === "POST") {
        return json(res, 200, await repo.duplicatePage(id));
      }
      if (id && sub === "backlinks" && method === "GET") {
        return json(res, 200, await repo.getBacklinks(id));
      }
    }
    if (parts[1] === "search") {
      const workspace = await repo.getWorkspace();
      const q = url.searchParams.get("q") || "";
      if (parts[2] === "records") return json(res, 200, await repo.searchDatabaseRecords(workspace.id, q));
      return json(res, 200, await repo.searchPages(workspace.id, q, Number(url.searchParams.get("limit")) || 40));
    }
    if (parts[1] === "trash" && method === "GET") {
      const workspace = await repo.getWorkspace();
      return json(res, 200, await repo.listTrashedPages(workspace.id));
    }
    if (parts[1] === "databases") {
      if (parts[2] === "by-page" && parts[3] && method === "GET") {
        const database = await repo.getDatabaseByPage(parts[3]);
        return json(res, 200, database || null);
      }
      if (parts.length === 2 && method === "POST") {
        const body = await readJson(req);
        return json(res, 201, await repo.createDatabase(body.pageId, body.name || "数据库"));
      }
      const id = parts[2];
      if (id && parts.length === 3) {
        if (method === "GET") { const db = await repo.getDatabase(id); return db ? json(res, 200, db) : fail(res, 404, "数据库不存在"); }
        if (method === "PATCH") { const body = await readJson(req); await repo.updateDatabase(id, body || {}); return json(res, 200, await repo.getDatabase(id)); }
      }
      if (id && parts[3] === "records") {
        if (method === "GET") return json(res, 200, await repo.listRecords(id));
        if (method === "POST") { const body = await readJson(req); return json(res, 201, await repo.createRecord(id, body.values || {})); }
      }
      if (id && parts[3] === "fields" && parts.length === 4 && method === "POST") {
        const body = await readJson(req);
        return json(res, 201, await repo.addField(id, body.type, body.name));
      }
      if (id && parts[3] === "fields" && parts[4]) {
        const fieldId = parts[4];
        if (parts.length === 5) {
          if (method === "PATCH") { const body = await readJson(req); await repo.updateField(id, fieldId, body || {}); return json(res, 200, { ok: true }); }
          if (method === "DELETE") { await repo.removeField(id, fieldId); return json(res, 200, { ok: true }); }
        }
        if (parts[5] === "options") {
          if (parts.length === 6 && method === "POST") {
            const body = await readJson(req);
            return json(res, 201, await repo.addOption(id, fieldId, body.name || "新选项"));
          }
          const optionId = parts[6];
          if (optionId && method === "PATCH") { const body = await readJson(req); await repo.updateOption(id, fieldId, optionId, body || {}); return json(res, 200, { ok: true }); }
          if (optionId && method === "DELETE") { await repo.removeOption(id, fieldId, optionId); return json(res, 200, { ok: true }); }
        }
      }
    }
    if (parts[1] === "records" && parts[2]) {
      const recordId = parts[2];
      if (method === "DELETE" && parts.length === 3) { await repo.deleteRecord(recordId); return json(res, 200, { ok: true }); }
      if (method === "PATCH" && parts[3] === "values") { const body = await readJson(req); await repo.patchRecordValues(recordId, body || {}); return json(res, 200, { ok: true }); }
      if (method === "PUT" && parts.length === 3) { const body = await readJson(req); await repo.updateRecord(recordId, body.values || {}); return json(res, 200, { ok: true }); }
      if (method === "POST" && parts[3] === "duplicate") return json(res, 200, await repo.duplicateRecord(recordId));
    }
    if (parts[1] === "attachments") {
      if (parts.length === 2 && method === "POST") {
        const name = decodeURIComponent(String(req.headers["x-file-name"] || "附件"));
        const mime = String(req.headers["x-file-mime"] || "application/octet-stream");
        const buffer = await readBody(req, 120 * 1024 * 1024);
        const file = new File([buffer], name, { type: mime });
        const attachment = await repo.saveAttachment(file);
        return json(res, 201, await attachmentMeta(attachment));
      }
      if (parts[2] === "cleanup" && method === "POST") {
        const before = await store.db.attachments.toArray();
        const ids = before.map((row) => row.id);
        await repo.deleteUnreferencedAttachments(ids);
        const after = await store.db.attachments.toArray();
        const removed = before.filter((row) => !after.some((item) => item.id === row.id));
        return json(res, 200, {
          ok: true,
          count: removed.length,
          bytes: removed.reduce((sum, row) => sum + (row.size || 0), 0),
        });
      }
      const id = parts[2];
      if (id && parts[3] === "raw" && method === "GET") {
        const row = await store.db.attachments.get(id);
        if (!row) return fail(res, 404, "附件不存在");
        const filePath = row.__filePath;
        if (!filePath || !fs.existsSync(filePath)) return fail(res, 404, "附件文件缺失");
        const data = await fsp.readFile(filePath);
        return sendBuffer(res, data, row.mime || "application/octet-stream", url.searchParams.get("download") === "1" ? row.name : null);
      }
      if (id && !parts[3] && method === "GET") {
        const row = await store.db.attachments.get(id);
        return row ? json(res, 200, await attachmentMeta(row)) : fail(res, 404, "附件不存在");
      }
      if (id && !parts[3] && method === "DELETE") {
        await repo.deleteAttachment(id);
        return json(res, 200, { ok: true });
      }
    }
    if (parts[1] === "storage" && method === "GET") {
      const usage = await repo.getStorageUsage();
      const rows = await store.db.attachments.toArray();
      return json(res, 200, Object.assign({}, usage, {
        dataDir,
        attachmentBytes: rows.reduce((sum, row) => sum + (row.size || 0), 0),
        attachments: rows.length,
      }));
    }
    if (parts[1] === "backups") {
      if (method === "GET" && parts.length === 2) return json(res, 200, await backupManager.list());
      if (method === "GET" && parts[2] === "config" && parts.length === 3) return json(res, 200, { dir: backupManager.defaultDir() });
      if (method === "POST" && parts[2] === "create") {
        const body = await readJson(req);
        return json(res, 200, await backupManager.create(body.kind || "manual"));
      }
      if (method === "POST" && parts[2] === "import") {
        const name = decodeURIComponent(String(url.searchParams.get("name") || "import.zip"));
        const buffer = await readBody(req, 500 * 1024 * 1024);
        const result = await backupManager.importFile(buffer, name);
        settings = await repo.loadSettings();
        backupManager.schedule();
        return json(res, 200, result);
      }
      if (method === "POST" && parts[2] === "restore") {
        const body = await readJson(req);
        const result = await backupManager.restore(body.id || body.path);
        settings = await repo.loadSettings();
        backupManager.schedule();
        return json(res, 200, result);
      }
      if (parts[2] && method === "DELETE" && parts.length === 3) {
        return json(res, 200, { ok: await backupManager.deleteBackup(parts[2]) });
      }
    }
    if (parts[1] === "export" && method === "GET") {
      if (parts[2] === "full") {
        const blob = await repo.buildBackupZip();
        return sendBuffer(res, Buffer.from(await blob.arrayBuffer()), "application/zip", "墨屿完整备份.zip");
      }
      if (parts[2] === "json") {
        const blob = await repo.buildBackupJson();
        return sendBuffer(res, Buffer.from(await blob.arrayBuffer()), "application/json", "墨屿数据.json");
      }
      if (parts[2] === "markdown") {
        const blob = await repo.buildMarkdownZip();
        return sendBuffer(res, Buffer.from(await blob.arrayBuffer()), "application/zip", "墨屿Markdown.zip");
      }
    }
    if (parts[1] === "quit" && method === "POST") {
      try {
        const workspace = await repo.getWorkspace();
        const pages = workspace ? await repo.listActivePages(workspace.id) : [];
        if (pages.length > 0) await backupManager.create("quit");
      } catch (error) {
        log("quit backup failed", error);
      }
      backupManager.stop();
      return json(res, 200, { ok: true });
    }
    return fail(res, 404, "接口不存在: " + method + " " + url.pathname);
  };

  const source = clientId(req);
  const execute = async () => {
    store.setSourceClientId(source);
    try {
      return await run();
    } finally {
      store.setSourceClientId(null);
    }
  };
  try {
    return await serialize(execute);
  } catch (error) {
    if (error && error.name === "ContentConflictError") {
      return fail(res, 409, error, { latest: error.latest, currentVersion: error.currentVersion, code: "content_conflict" });
    }
    return fail(res, 500, error);
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (url.pathname === "/api/events" && req.method === "GET") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.write("retry: 1500\n");
      res.write("event: ready\ndata: " + JSON.stringify({ revision: store.revision, at: Date.now() }) + "\n\n");
      sseClients.add(res);
      const heartbeat = setInterval(() => {
        try { res.write(": ping " + Date.now() + "\n\n"); } catch { /* ignore */ }
      }, 20000);
      req.on("close", () => {
        clearInterval(heartbeat);
        sseClients.delete(res);
      });
      return;
    }
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    return await serveStatic(req, res, url.pathname);
  } catch (error) {
    log("http error", error && error.stack ? error.stack : String(error));
    try { res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Internal error"); } catch { /* ignore */ }
  }
});

server.listen(requestedPort, "127.0.0.1", () => {
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : requestedPort;
  console.log("MOYU_READY " + JSON.stringify({ port, dataDir, appDir, version: appVersion, pid: process.pid }));
  log("server listening on http://127.0.0.1:" + port, "data=" + dataDir, "app=" + appDir);
});

server.on("error", (error) => {
  log("server error", error && error.stack ? error.stack : String(error));
  process.exit(1);
});

process.on("SIGTERM", async () => {
  log("SIGTERM");
  try { backupManager.stop(); } catch { /* ignore */ }
  try { store.close(); } catch { /* ignore */ }
  process.exit(0);
});

process.on("SIGINT", async () => {
  log("SIGINT");
  try { backupManager.stop(); } catch { /* ignore */ }
  try { store.close(); } catch { /* ignore */ }
  process.exit(0);
});