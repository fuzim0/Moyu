import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import JSZip from "jszip";

const BACKUP_FORMAT = 2;

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function safeName(name) {
  return String(name || "backup").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 80);
}

function sha256Buffer(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

async function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(file);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

export class BackupManager {
  constructor({ store, repo, dataDir, appVersion, getSettings, saveSettings, log, serialize }) {
    this.store = store;
    this.repo = repo;
    this.dataDir = dataDir;
    this.appVersion = appVersion || "1.0.0";
    this.getSettings = getSettings;
    this.saveSettings = saveSettings;
    this.log = log || ((...args) => console.log("[backup]", ...args));
    this.timer = null;
    this.running = null;
    this.serialize = serialize || ((task) => task());
  }

  defaultDir() {
    const settings = this.getSettings();
    return settings.backupDir && settings.backupDir.trim()
      ? path.resolve(settings.backupDir.trim())
      : path.join(this.dataDir, "backups");
  }

  async list() {
    const rows = await this.store.db.backups.toArray();
    rows.sort((a, b) => b.createdAt - a.createdAt);
    return rows.map((row) => {
      const exists = row.path && fs.existsSync(row.path);
      return {
        ...row,
        size: exists ? fs.statSync(row.path).size : 0,
        exists,
        status: exists ? row.status || "valid" : "missing",
      };
    });
  }

  async create(kind = "manual") {
    if (this.running) {
      this.log("backup already running, joining");
      return this.running;
    }
    this.running = this._create(kind).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  async _create(kind) {
    const settings = this.getSettings();
    const dir = ensureDir(this.defaultDir());
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
    const fileName = "moyu-backup-" + stamp + "-" + kind + ".zip";
    const target = path.join(dir, fileName);
    const temp = target + ".tmp";
    const tempDir = ensureDir(path.join(this.dataDir, "backups", "tmp"));
    const snapshot = path.join(tempDir, "database-" + Date.now() + ".sqlite");
    const startedAt = Date.now();
    let row = null;
    try {
      this.log("creating " + kind + " backup at " + target);
      const logicalBlob = await this.repo.buildBackupZip();
      const zip = await JSZip.loadAsync(await logicalBlob.arrayBuffer());
      const workspaceJson = await zip.file("workspace.json").async("string");
      const payload = JSON.parse(workspaceJson);
      this.store.snapshotDatabase(snapshot);
      if (!this.store.integrityCheck(snapshot)) throw new Error("SQLite 完整性检查失败");
      const dbBuffer = fs.readFileSync(snapshot);
      zip.file("database.sqlite", dbBuffer);
      const logo = payload.workspace && payload.workspace.logo;
      if (logo && logo.startsWith("data:")) {
        const match = /^data:([^;]+);base64,(.*)$/s.exec(logo);
        if (match) zip.file("branding/logo." + (match[1].includes("png") ? "png" : "bin"), Buffer.from(match[2], "base64"));
      }
      const manifest = {
        format: "moyu-backup",
        version: BACKUP_FORMAT,
        kind,
        appVersion: this.appVersion,
        createdAt: startedAt,
        workspaceId: payload.workspace && payload.workspace.id,
        counts: {
          pages: payload.pages ? payload.pages.length : 0,
          contents: payload.contents ? payload.contents.length : 0,
          databases: payload.databases ? payload.databases.length : 0,
          records: payload.records ? payload.records.length : 0,
          attachments: payload.attachments ? payload.attachments.length : 0,
        },
        databaseSha256: sha256Buffer(dbBuffer),
      };
      zip.file("manifest.json", JSON.stringify(manifest, null, 2));
      zip.file(
        "RESTORE.txt",
        [
          "墨屿完整备份（zip）",
          "包含 workspace.json、附件、SQLite 快照 database.sqlite 与 manifest.json。",
          "请在「设置 → 数据 → 备份与恢复」中恢复；导入会替换当前数据。",
          "恢复前墨屿会自动创建当前数据的安全备份。",
          "createdAt: " + new Date(startedAt).toISOString(),
          "appVersion: " + this.appVersion,
        ].join("\n"),
      );
      const out = await zip.generateAsync({
        type: "nodebuffer",
        compression: "DEFLATE",
        compressionOptions: { level: 6 },
      });
      await fsp.writeFile(temp, out);
      await fsp.rename(temp, target);
      const checksum = await sha256File(target);
      await fsp.writeFile(target + ".sha256", checksum + "\n", "utf8");
      const stat = await fsp.stat(target);
      row = {
        id: "bk_" + crypto.randomUUID().replace(/-/g, ""),
        path: target,
        fileName,
        kind,
        createdAt: startedAt,
        finishedAt: Date.now(),
        size: stat.size,
        checksum,
        status: "valid",
        message: "",
        counts: manifest.counts,
      };
      await this.store.db.backups.add(row);
      await this._applyRetention(kind);
      if (kind === "auto" || kind === "quit") {
        try {
          const next = await this.saveSettings({ lastBackupAt: Date.now() });
          if (next) this.log("lastBackupAt updated");
        } catch (error) {
          this.log("failed to update lastBackupAt", error);
        }
      }
      this.log("backup created", target, stat.size);
      return { ...row, exists: true };
    } catch (error) {
      this.log("backup failed", error);
      try { if (fs.existsSync(temp)) fs.unlinkSync(temp); } catch { /* ignore */ }
      try { if (fs.existsSync(target)) fs.unlinkSync(target); } catch { /* ignore */ }
      const failed = {
        id: row ? row.id : "bk_failed_" + crypto.randomUUID().replace(/-/g, ""),
        path: target,
        fileName,
        kind,
        createdAt: startedAt,
        finishedAt: Date.now(),
        size: 0,
        checksum: "",
        status: "failed",
        message: error instanceof Error ? error.message : String(error),
        counts: null,
      };
      try { await this.store.db.backups.add(failed); } catch { /* ignore */ }
      throw error;
    } finally {
      try { if (fs.existsSync(snapshot)) fs.unlinkSync(snapshot); } catch { /* ignore */ }
    }
  }

  async _applyRetention(kind) {
    if (kind !== "auto") return;
    const settings = this.getSettings();
    const keep = Math.max(1, Math.min(100, Number(settings.backupRetention) || 10));
    const rows = (await this.store.db.backups.toArray())
      .filter((row) => row.kind === "auto")
      .sort((a, b) => b.createdAt - a.createdAt);
    for (const row of rows.slice(keep)) {
      try { if (row.path && fs.existsSync(row.path)) fs.unlinkSync(row.path); } catch { /* ignore */ }
      try { if (row.path && fs.existsSync(row.path + ".sha256")) fs.unlinkSync(row.path + ".sha256"); } catch { /* ignore */ }
      try { await this.store.db.backups.delete(row.id); } catch { /* ignore */ }
    }
  }

  async verify(entry) {
    if (!entry || !entry.path || !fs.existsSync(entry.path)) throw new Error("备份文件不存在");
    const sidecar = entry.path + ".sha256";
    if (fs.existsSync(sidecar)) {
      const expected = (await fsp.readFile(sidecar, "utf8")).trim();
      const actual = await sha256File(entry.path);
      if (expected !== actual) throw new Error("备份文件校验失败：校验和不一致");
    }
    const zip = await JSZip.loadAsync(await fsp.readFile(entry.path));
    const manifestFile = zip.file("manifest.json");
    let manifest = null;
    if (manifestFile) manifest = JSON.parse(await manifestFile.async("string"));
    const workspaceFile = zip.file("workspace.json");
    if (!workspaceFile) throw new Error("备份缺少 workspace.json");
    const payload = JSON.parse(await workspaceFile.async("string"));
    if (!payload.app || payload.app !== "moyu") throw new Error("这不是墨屿备份");
    const dbFile = zip.file("database.sqlite");
    if (dbFile) {
      const buffer = await dbFile.async("nodebuffer");
      if (manifest && manifest.databaseSha256) {
        const actual = sha256Buffer(buffer);
        if (actual !== manifest.databaseSha256) throw new Error("备份内 SQLite 快照校验失败");
      }
      const temp = path.join(this.dataDir, "backups", "tmp", "verify-" + Date.now() + ".sqlite");
      ensureDir(path.dirname(temp));
      await fsp.writeFile(temp, buffer);
      try {
        if (!this.store.integrityCheck(temp)) throw new Error("备份内 SQLite 快照损坏");
      } finally {
        try { fs.unlinkSync(temp); } catch { /* ignore */ }
      }
    }
    return {
      manifest,
      payload,
      counts: {
        pages: Array.isArray(payload.pages) ? payload.pages.length : 0,
        contents: Array.isArray(payload.contents) ? payload.contents.length : 0,
        databases: Array.isArray(payload.databases) ? payload.databases.length : 0,
        records: Array.isArray(payload.records) ? payload.records.length : 0,
        attachments: Array.isArray(payload.attachments) ? payload.attachments.length : 0,
      },
    };
  }

  async restore(entryOrId) {
    const entry = typeof entryOrId === "string"
      ? (await this.store.db.backups.get(entryOrId))
      : entryOrId;
    if (!entry) throw new Error("找不到该备份");
    const verification = await this.verify(entry);
    const safety = await this.create("safety");
    const buffer = await fsp.readFile(entry.path);
    const file = new File([buffer], entry.fileName || path.basename(entry.path), { type: "application/zip" });
    const result = await this.repo.importBackupFile(file);
    await this.syncLogoFile();
    return { result, safety, verification, source: entry };
  }

  async importFile(buffer, originalName) {
    const dir = ensureDir(this.defaultDir());
    const importsDir = ensureDir(path.join(dir, "imports"));
    const storedName = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15) + "-" + safeName(originalName);
    const originalPath = path.join(importsDir, storedName);
    await fsp.writeFile(originalPath, buffer);
    const safety = await this.create("safety");
    const file = new File([buffer], originalName, { type: "application/zip" });
    const result = await this.repo.importBackupFile(file);
    await this.syncLogoFile();
    return { result, safety, originalPath };
  }

  async syncLogoFile() {
    try {
      const workspace = await this.repo.getWorkspace();
      if (!workspace || !workspace.logo) return;
      const match = /^data:image\/([a-zA-Z0-9.+-]+);base64,(.*)$/s.exec(workspace.logo);
      if (!match) return;
      const ext = match[1].includes("png") ? "png" : match[1].includes("webp") ? "webp" : "jpg";
      const dir = ensureDir(path.join(this.dataDir, "branding"));
      await fsp.writeFile(path.join(dir, "logo." + ext), Buffer.from(match[2], "base64"));
    } catch (error) {
      this.log("logo sync failed", error);
    }
  }

  async deleteBackup(id) {
    const entry = await this.store.db.backups.get(id);
    if (!entry) return false;
    if (entry.path && fs.existsSync(entry.path)) {
      try { fs.unlinkSync(entry.path); } catch { /* ignore */ }
      try { if (fs.existsSync(entry.path + ".sha256")) fs.unlinkSync(entry.path + ".sha256"); } catch { /* ignore */ }
    }
    await this.store.db.backups.delete(id);
    return true;
  }

  schedule() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const settings = this.getSettings();
    if (settings.autoBackupEnabled === false) return;
    const minutes = Number(settings.backupIntervalMinutes) || 0;
    if (minutes <= 0) return;
    const last = Number(settings.lastBackupAt) || 0;
    const due = (last > 0 ? last : Date.now()) + minutes * 60000;
    const delay = Math.max(3000, Math.min(2147483647, due - Date.now()));
    this.timer = setTimeout(async () => {
      try {
        await this.serialize(() => this.create("auto"));
      } catch (error) {
        this.log("automatic backup failed", error);
      } finally {
        this.schedule();
      }
    }, delay);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}