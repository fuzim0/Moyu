import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { createStore } from "../server/store.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "moyu-store-"));
const events = [];
let store = createStore({ dataDir: dir, onCommit: (event) => events.push(event) });
const db = store.db;

await db.transaction("rw", [db.workspaces, db.pages, db.contents], async () => {
  await db.workspaces.add({ id: "w", name: "本地", icon: "🏝️", logo: "", createdAt: 1, updatedAt: 1 });
  await db.pages.add({ id: "p1", workspaceId: "w", parentId: null, title: "第一页", order: 0, createdAt: 1, updatedAt: 1 });
  await db.pages.add({ id: "p2", workspaceId: "w", parentId: "p1", title: "第二页", order: 0, createdAt: 1, updatedAt: 1 });
  await db.contents.add({ pageId: "p1", doc: { type: "doc", content: [] }, text: "hello", updatedAt: 1, version: 1 });
});
assert.equal(await db.pages.count(), 2);
assert.equal(events.length, 1);
assert.equal((await db.pages.where("workspaceId").equals("w").toArray()).length, 2);
assert.equal((await db.pages.where("id").anyOf(["p1", "p2"]).toArray()).length, 2);
assert.equal((await db.pages.where("parentId").equals("p1").first()).id, "p2");
await db.pages.where("id").anyOf(["p2"]).modify({ title: "改名" });
assert.equal((await db.pages.get("p2")).title, "改名");

// rollback a failing transaction
await assert.rejects(() =>
  db.transaction("rw", [db.pages], async () => {
    await db.pages.add({ id: "p3", workspaceId: "w", parentId: null, title: "临时", order: 2 });
    throw new Error("boom");
  }),
);
assert.equal(await db.pages.get("p3"), undefined);
assert.equal(await db.pages.count(), 2);

// attachment file persistence
const blob = new Blob(["attachment-content"], { type: "text/plain" });
await db.attachments.add({ id: "a1", name: "note.txt", mime: "text/plain", size: 0, blob, createdAt: 1 });
assert.equal(fs.existsSync(path.join(dir, "attachments", "a1")), true);
assert.equal(await (await db.attachments.get("a1")).blob.text(), "attachment-content");

// snapshot + integrity
const snapshot = store.snapshotDatabase(path.join(dir, "snap.sqlite"));
assert.equal(store.integrityCheck(snapshot), true);
store.close();

// reload from SQLite
store = createStore({ dataDir: dir, onCommit: () => {} });
assert.equal((await store.db.pages.get("p2")).title, "改名");
assert.equal((await store.db.contents.get("p1")).text, "hello");
assert.equal(await (await store.db.attachments.get("a1")).blob.text(), "attachment-content");

// deletion removes attachment file after commit
await store.db.attachments.delete("a1");
assert.equal(fs.existsSync(path.join(dir, "attachments", "a1")), false);
store.close();
console.log("STORE TESTS PASSED", dir);
