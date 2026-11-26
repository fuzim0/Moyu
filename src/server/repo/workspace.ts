import { db } from "./db";
import { createId } from "../../lib/id";
import { now } from "../../lib/time";
import { DEFAULT_SETTINGS, type AppSettings, type Workspace } from "../../types/models";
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

async function createEmptyWorkspace(onboarded: "0" | "1"): Promise<{ workspace: Workspace; firstRun: boolean }> {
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
    [db.workspaces, db.settings, db.meta],
    async () => {
      await db.workspaces.add(workspace);
      await db.settings.put({ key: "app", value: settings });
      await db.meta.put({ key: "seeded", value: "1" });
      await db.meta.put({ key: "onboarded", value: onboarded });
    },
  );
  cacheSettings(settings);
  return { workspace, firstRun: onboarded === "0" };
}

async function seedWorkspace(): Promise<{ workspace: Workspace; firstRun: boolean }> {
  return createEmptyWorkspace("0");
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