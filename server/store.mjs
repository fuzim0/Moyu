import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const TABLE_DEFS = {
  workspaces: { pk: "id" },
  pages: { pk: "id" },
  contents: { pk: "pageId" },
  databases: { pk: "id" },
  records: { pk: "id" },
  attachments: { pk: "id" },
  settings: { pk: "key" },
  links: { pk: "id" },
  meta: { pk: "key" },
  backups: { pk: "id" },
};

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function now() {
  return Date.now();
}

function cloneRow(row) {
  return { ...row };
}

class Query {
  constructor(table, conditions = [], filters = [], sort = null, reverse = false, indexField = null) {
    this.table = table;
    this.conditions = conditions;
    this.filters = filters;
    this.sort = sort;
    this.reverse = reverse;
    this.indexField = indexField || table.pk;
  }

  _chain(conditions = this.conditions, filters = this.filters) {
    return new Query(this.table, conditions, filters, this.sort, this.reverse, this.indexField);
  }

  equals(value) {
    return this._chain([...this.conditions, (row) => row[this.indexField] === value]);
  }

  anyOf(values) {
    const set = new Set(values);
    return this._chain([...this.conditions, (row) => set.has(row[this.indexField])]);
  }

  filter(fn) {
    return this._chain(this.conditions, [...this.filters, fn]);
  }

  _rows() {
    let rows = [...this.table.rows.values()];
    for (const condition of this.conditions) rows = rows.filter(condition);
    for (const filter of this.filters) rows = rows.filter(filter);
    if (this.sort) {
      rows.sort((a, b) => {
        const av = a[this.sort];
        const bv = b[this.sort];
        if (av === bv) return 0;
        return av < bv ? -1 : 1;
      });
    }
    if (this.reverse) rows.reverse();
    return rows;
  }

  async toArray() {
    return this._rows();
  }

  async first() {
    return this._rows()[0];
  }

  async last() {
    return this._rows().at(-1);
  }

  async count() {
    return this._rows().length;
  }

  async each(fn) {
    for (const row of this._rows()) await fn(row);
  }

  async delete() {
    for (const row of this._rows()) {
      await this.table.delete(row[this.table.pk]);
    }
  }

  async modify(changesOrFn) {
    let count = 0;
    for (const row of this._rows()) {
      const copy = cloneRow(row);
      const result = typeof changesOrFn === "function" ? changesOrFn(copy) : Object.assign(copy, changesOrFn);
      if (result === false) continue;
      await this.table.put(copy);
      count++;
    }
    return count;
  }

  reverse() {
    return new Query(this.table, this.conditions, this.filters, this.sort, !this.reverse);
  }

  sortBy(field) {
    return this._chain().toArray().then((rows) => rows.sort((a, b) => (a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0)));
  }
}

class Table {
  constructor(store, name, def) {
    this.store = store;
    this.name = name;
    this.pk = def.pk;
    this.rows = new Map();
    this.indexField = this.pk;
  }

  _get(id) {
    return this.rows.get(id);
  }

  async get(id) {
    return this.rows.get(id);
  }

  async add(row) {
    const id = row[this.pk];
    if (id === undefined || id === null) throw new Error("Missing primary key for " + this.name);
    if (this.rows.has(id)) throw new Error("ConstraintError: key already exists in " + this.name + ": " + id);
    await this.store._mutate(this, async () => {
      await this.store._prepareRowFiles(this, row);
      this.rows.set(id, row);
      this.store._mark(this, id, "put");
    });
    return id;
  }

  async put(row) {
    const id = row[this.pk];
    if (id === undefined || id === null) throw new Error("Missing primary key for " + this.name);
    await this.store._mutate(this, async () => {
      await this.store._prepareRowFiles(this, row);
      this.rows.set(id, row);
      this.store._mark(this, id, "put");
    });
    return id;
  }

  async update(id, changes) {
    const existing = this.rows.get(id);
    if (!existing) return 0;
    await this.store._mutate(this, async () => {
      const next = Object.assign(cloneRow(existing), changes);
      await this.store._prepareRowFiles(this, next);
      this.rows.set(id, next);
      this.store._mark(this, id, "put");
    });
    return 1;
  }

  async delete(id) {
    if (!this.rows.has(id)) return;
    await this.store._mutate(this, async () => {
      this.store._noteDelete(this.name, this.rows.get(id));
      this.rows.delete(id);
      this.store._mark(this, id, "delete");
    });
  }

  async bulkAdd(rows) {
    for (const row of rows) {
      const id = row[this.pk];
      if (this.rows.has(id)) throw new Error("ConstraintError: key already exists in " + this.name + ": " + id);
    }
    await this.store._mutate(this, async () => {
      for (const row of rows) {
        await this.store._prepareRowFiles(this, row);
        this.rows.set(row[this.pk], row);
        this.store._mark(this, row[this.pk], "put");
      }
    });
    return rows.map((row) => row[this.pk]);
  }

  async bulkPut(rows) {
    await this.store._mutate(this, async () => {
      for (const row of rows) {
        await this.store._prepareRowFiles(this, row);
        this.rows.set(row[this.pk], row);
        this.store._mark(this, row[this.pk], "put");
      }
    });
    return rows.map((row) => row[this.pk]);
  }

  async bulkDelete(ids) {
    await this.store._mutate(this, async () => {
      for (const id of ids) {
        if (!this.rows.has(id)) continue;
        this.store._noteDelete(this.name, this.rows.get(id));
        this.rows.delete(id);
        this.store._mark(this, id, "delete");
      }
    });
  }

  async clear() {
    await this.store._mutate(this, async () => {
      for (const [id, row] of this.rows) {
        this.store._noteDelete(this.name, row);
        this.store._mark(this, id, "delete");
      }
      this.rows.clear();
    });
  }

  async count() {
    return this.rows.size;
  }

  async toArray() {
    return [...this.rows.values()];
  }

  where(field) {
    return new Query(this, [], [], null, false, field);
  }

  filter(fn) {
    return new Query(this).filter(fn);
  }

  toCollection() {
    return new Query(this);
  }

  orderBy(field) {
    const query = new Query(this, [], [], field);
    return query;
  }
}

export class SqliteStore {
  constructor(options) {
    this.dataDir = options.dataDir;
    this.attachmentsDir = ensureDir(path.join(options.dataDir, "attachments"));
    this.log = options.log ?? ((...args) => console.log("[store]", ...args));
    ensureDir(options.dataDir);
    this.sqlitePath = path.join(options.dataDir, "moyu.sqlite");
    this.sqlite = new DatabaseSync(this.sqlitePath);
    this.sqlite.exec("PRAGMA journal_mode = WAL");
    this.sqlite.exec("PRAGMA synchronous = FULL");
    this.sqlite.exec("PRAGMA foreign_keys = ON");
    this.tables = {};
    this.db = null;
    this.revision = 0;
    this.onCommit = options.onCommit ?? null;
    this.sourceClientId = null;
    this.tx = null;
    this.txDepth = 0;
    this.pendingFiles = [];
    this.pendingDeletes = [];
    this._statements = new Map();
    this._initSchema();
    this._buildFacade();
    this._load();
  }

  _initSchema() {
    for (const name of Object.keys(TABLE_DEFS)) {
      this.sqlite.exec(
        'CREATE TABLE IF NOT EXISTS "' + name + '" ("id" TEXT PRIMARY KEY, "data" TEXT NOT NULL)',
      );
    }
    this.sqlite.exec('CREATE TABLE IF NOT EXISTS "app_meta" ("key" TEXT PRIMARY KEY, "value" TEXT NOT NULL)');
    const row = this.sqlite.prepare('SELECT "value" FROM "app_meta" WHERE "key" = ?').get("schema_version");
    if (!row) this.sqlite.prepare('INSERT INTO "app_meta" ("key", "value") VALUES (?, ?)').run("schema_version", "1");
  }

  _buildFacade() {
    for (const [name, def] of Object.entries(TABLE_DEFS)) {
      this.tables[name] = new Table(this, name, def);
    }
    const store = this;
    this.db = {
      workspaces: this.tables.workspaces,
      pages: this.tables.pages,
      contents: this.tables.contents,
      databases: this.tables.databases,
      records: this.tables.records,
      attachments: this.tables.attachments,
      settings: this.tables.settings,
      links: this.tables.links,
      meta: this.tables.meta,
      backups: this.tables.backups,
      transaction: (mode, tablesArg, fn) => store.transaction(mode, tablesArg, fn),
      close: () => store.close(),
    };
    globalThis.__MOYU_DB_FACTORY__ = () => this.db;
  }

  _load() {
    for (const name of Object.keys(TABLE_DEFS)) {
      const rows = this.sqlite.prepare('SELECT "id", "data" FROM "' + name + '"').all();
      for (const entry of rows) {
        let row;
        try {
          row = JSON.parse(entry.data);
        } catch (error) {
          this.log("corrupt row in " + name + " " + entry.id + ": " + error.message);
          continue;
        }
        if (name === "attachments") {
          row.path = row.path || path.join("attachments", row.id);
          this._attachBlobGetter(row);
        }
        this.tables[name].rows.set(String(entry.id), row);
      }
    }
    const rev = this.sqlite.prepare('SELECT "value" FROM "app_meta" WHERE "key" = ?').get("revision");
    this.revision = rev ? Number(rev.value) || 0 : 0;
  }

  _attachBlobGetter(row) {
    const absolute = path.isAbsolute(row.path) ? row.path : path.join(this.dataDir, row.path);
    Object.defineProperty(row, "blob", {
      configurable: true,
      enumerable: false,
      get() {
        try {
          if (!fs.existsSync(absolute)) return null;
          return new Blob([fs.readFileSync(absolute)], { type: row.mime || "application/octet-stream" });
        } catch {
          return null;
        }
      },
    });
    Object.defineProperty(row, "__filePath", {
      configurable: true,
      enumerable: false,
      get() {
        return absolute;
      },
    });
  }

  _serialize(table, row) {
    if (table.name === "attachments") {
      const copy = { ...row };
      delete copy.blob;
      delete copy.__filePath;
      if (!copy.path) copy.path = path.join("attachments", copy.id);
      return JSON.stringify(copy);
    }
    return JSON.stringify(row);
  }

  async _prepareRowFiles(table, row) {
    if (table.name !== "attachments") return;
    if (!row.path) row.path = path.join("attachments", row.id);
    const absolute = path.isAbsolute(row.path) ? row.path : path.join(this.dataDir, row.path);
    ensureDir(path.dirname(absolute));
    if (row.blob && typeof row.blob.arrayBuffer === "function") {
      const buffer = Buffer.from(await row.blob.arrayBuffer());
      const temp = absolute + ".tmp";
      fs.writeFileSync(temp, buffer);
      fs.renameSync(temp, absolute);
      this.pendingFiles.push(absolute);
      row.size = buffer.length;
    }
    this._attachBlobGetter(row);
  }

  _noteDelete(tableName, row) {
    if (tableName !== "attachments" || !row || !row.path) return;
    this.pendingDeletes.push(path.isAbsolute(row.path) ? row.path : path.join(this.dataDir, row.path));
  }

  _mark(table, id, op) {
    if (!this.tx) return;
    let changes = this.tx.changes.get(table.name);
    if (!changes) {
      changes = new Map();
      this.tx.changes.set(table.name, changes);
    }
    const previous = changes.get(id);
    if (previous === "put" && op === "delete") changes.set(id, "delete");
    else if (previous === "delete" && op === "put") changes.set(id, "put");
    else changes.set(id, op);
  }

  _normalizeTables(tablesArg) {
    const list = Array.isArray(tablesArg) ? tablesArg : [tablesArg];
    return list.map((table) => {
      if (typeof table === "string") return table;
      return table.name;
    });
  }

  async _mutate(table, fn) {
    if (this.tx) {
      if (!this.tx.tableNames.has(table.name)) {
        throw new Error("Table " + table.name + " not part of transaction");
      }
      await fn();
      return;
    }
    return this.transaction("rw", [table], fn);
  }

  async transaction(_mode, tablesArg, fn) {
    if (typeof tablesArg === "function") {
      fn = tablesArg;
      tablesArg = Object.values(this.tables);
    }
    const tableNames = this._normalizeTables(tablesArg);
    if (this.tx) {
      this.txDepth++;
      try {
        return await fn();
      } finally {
        this.txDepth--;
      }
    }
    const snapshots = new Map();
    for (const name of tableNames) {
      const table = this.tables[name];
      if (!table) throw new Error("Unknown table " + name);
      snapshots.set(name, new Map(table.rows));
    }
    const source = this.sourceClientId;
    this.tx = {
      tableNames: new Set(tableNames),
      snapshots,
      changes: new Map(),
      source,
    };
    this.txDepth = 1;
    const pendingStart = this.pendingFiles.length;
    const pendingDeleteStart = this.pendingDeletes.length;
    try {
      const result = await fn();
      await this._commit();
      return result;
    } catch (error) {
      this._restoreSnapshots();
      for (const file of this.pendingFiles.slice(pendingStart)) {
        try { fs.unlinkSync(file); } catch { /* ignore */ }
      }
      this.pendingFiles.length = pendingStart;
      this.pendingDeletes.length = pendingDeleteStart;
      throw error;
    } finally {
      this.tx = null;
      this.txDepth = 0;
    }
  }

  _restoreSnapshots() {
    if (!this.tx) return;
    for (const [name, snapshot] of this.tx.snapshots) this.tables[name].rows = snapshot;
  }

  async _commit() {
    const changes = this.tx.changes;
    if (changes.size === 0) {
      this.pendingFiles.length = 0;
      this.pendingDeletes.length = 0;
      return;
    }
    const summary = [];
    this.sqlite.exec("BEGIN IMMEDIATE");
    try {
      for (const [name, ids] of changes) {
        const table = this.tables[name];
        const upsert = this.sqlite.prepare(
          'INSERT INTO "' + name + '" ("id", "data") VALUES (?, ?) ON CONFLICT("id") DO UPDATE SET "data" = excluded."data"',
        );
        const remove = this.sqlite.prepare('DELETE FROM "' + name + '" WHERE "id" = ?');
        for (const [id, op] of ids) {
          if (op === "delete") {
            remove.run(String(id));
          } else {
            const row = table.rows.get(id);
            if (row) upsert.run(String(id), this._serialize(table, row));
          }
        }
        summary.push({ table: name, ids: [...ids.keys()] });
      }
      this.revision += 1;
      this.sqlite.prepare('INSERT INTO "app_meta" ("key", "value") VALUES (?, ?) ON CONFLICT("key") DO UPDATE SET "value" = excluded."value"').run("revision", String(this.revision));
      this.sqlite.exec("COMMIT");
    } catch (error) {
      try { this.sqlite.exec("ROLLBACK"); } catch { /* ignore */ }
      throw error;
    }
    const createdFiles = new Set(this.pendingFiles);
    for (const file of this.pendingDeletes) {
      if (createdFiles.has(file)) continue;
      try { fs.unlinkSync(file); } catch { /* ignore */ }
    }
    this.pendingFiles.length = 0;
    this.pendingDeletes.length = 0;
    const event = {
      revision: this.revision,
      tables: summary,
      sourceClientId: this.tx ? this.tx.source : null,
      at: now(),
    };
    if (this.onCommit) {
      try { this.onCommit(event); } catch (error) { this.log("onCommit failed", error); }
    }
  }

  setSourceClientId(clientId) {
    this.sourceClientId = clientId;
  }

  getTable(name) {
    return this.tables[name];
  }

  snapshotDatabase(destination) {
    ensureDir(path.dirname(destination));
    if (fs.existsSync(destination)) fs.unlinkSync(destination);
    const escaped = destination.replace(/'/g, "''");
    this.sqlite.exec("VACUUM INTO '" + escaped + "'");
    return destination;
  }

  integrityCheck(file = this.sqlitePath) {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const row = db.prepare("PRAGMA integrity_check").get();
      return row && (row.integrity_check === "ok" || row["integrity_check"] === "ok");
    } finally {
      db.close();
    }
  }

  close() {
    try { this.sqlite.close(); } catch { /* ignore */ }
  }
}

export function createStore(options) {
  return new SqliteStore(options);
}