import { db } from "./db";
import { createId } from "../../lib/id";
import { now } from "../../lib/time";
import { cloneJSON, collectAttachmentIds, collectPageLinkIds, EMPTY_DOC, extractText } from "../../lib/json";
import { getChildren, getDescendantIds, isDescendantOf, sortPages } from "../../lib/tree";
import type { DatabaseField, Page, PageContent, PageKind, SearchHit } from "../../types/models";
import { cloneDatabaseForPage } from "./databases";
import { deleteUnreferencedAttachments } from "./attachments";

export class ContentConflictError extends Error {
  latest: PageContent;
  currentVersion: number;
  constructor(latest: PageContent) {
    super("页面已在其他窗口更新");
    this.name = "ContentConflictError";
    this.latest = latest;
    this.currentVersion = latest.version;
  }
}

export interface SaveContentResult {
  updatedAt: number;
  version: number;
}

export interface CreatePageInput {
  workspaceId: string;
  parentId?: string | null;
  title?: string;
  icon?: string;
  kind?: PageKind;
  description?: string;
}

export async function listPages(workspaceId: string): Promise<Page[]> {
  return db.pages.where("workspaceId").equals(workspaceId).toArray();
}

export async function listActivePages(workspaceId: string): Promise<Page[]> {
  const pages = await listPages(workspaceId);
  return pages.filter((p) => p.trashedAt === null).sort(sortPages);
}

export async function listTrashedPages(workspaceId: string): Promise<Page[]> {
  const pages = await listPages(workspaceId);
  return pages.filter((p) => p.trashedAt !== null).sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0));
}

export async function getPage(pageId: string): Promise<Page | undefined> {
  return db.pages.get(pageId);
}

export async function createPage(input: CreatePageInput): Promise<Page> {
  const at = now();
  let parentId = input.parentId ?? null;
  if (parentId) {
    const parent = await db.pages.get(parentId);
    if (!parent || parent.trashedAt !== null) parentId = null;
  }
  const siblings = await db.pages
    .where("workspaceId")
    .equals(input.workspaceId)
    .filter((p) => p.parentId === parentId && p.trashedAt === null)
    .toArray();
  const order = siblings.length === 0 ? 0 : Math.max(...siblings.map((p) => p.order)) + 1;
  const page: Page = {
    id: createId("pg"),
    workspaceId: input.workspaceId,
    parentId,
    kind: input.kind ?? "doc",
    title: input.title ?? "",
    icon: input.icon ?? "",
    description: input.description ?? "",
    favorite: false,
    trashedAt: null,
    order,
    createdAt: at,
    updatedAt: at,
    visitedAt: 0,
  };
  await db.transaction("rw", [db.pages, db.contents, db.workspaces], async () => {
    await db.pages.add(page);
    if (page.kind === "doc") {
      await db.contents.add({ pageId: page.id, doc: cloneJSON(EMPTY_DOC), text: "", updatedAt: at, version: 1 });
    }
    await db.workspaces.update(input.workspaceId, { updatedAt: at });
  });
  return page;
}

export async function updatePage(pageId: string, patch: Partial<Omit<Page, "id" | "workspaceId" | "createdAt">>): Promise<Page | undefined> {
  const at = now();
  const changes: Partial<Page> = { ...patch, updatedAt: patch.updatedAt ?? at };
  await db.pages.update(pageId, changes);
  return db.pages.get(pageId);
}

export async function toggleFavorite(pageId: string): Promise<boolean> {
  const page = await db.pages.get(pageId);
  if (!page) return false;
  const favorite = !page.favorite;
  await db.pages.update(pageId, { favorite, updatedAt: now() });
  return favorite;
}

export async function touchPage(pageId: string): Promise<void> {
  await db.pages.update(pageId, { visitedAt: now() });
}

export async function getPageContent(pageId: string): Promise<PageContent> {
  const content = await db.contents.get(pageId);
  if (content) return content;
  return { pageId, doc: cloneJSON(EMPTY_DOC), text: "", updatedAt: 0, version: 0 };
}

/**
 * Persist content and rebuild the outgoing links of a page atomically.
 * Returns the timestamp written to the DB.
 */
export async function savePageContent(
  pageId: string,
  doc: unknown,
  text: string,
  expectedVersion?: number,
): Promise<SaveContentResult> {
  const at = now();
  const contentDoc = doc as PageContent["doc"];
  const previous = await db.contents.get(pageId);
  const previousVersion = previous?.version ?? 0;
  if (expectedVersion !== undefined && expectedVersion !== previousVersion) {
    const latest: PageContent = previous ?? {
      pageId,
      doc: cloneJSON(EMPTY_DOC),
      text: "",
      updatedAt: 0,
      version: 0,
    };
    throw new ContentConflictError(latest);
  }
  const version = previousVersion + 1;
  let written = at;
  await db.transaction("rw", [db.pages, db.contents, db.links], async () => {
    const page = await db.pages.get(pageId);
    if (!page) throw new Error("页面不存在，内容未保存");
    const existing = await db.contents.get(pageId);
    written = Math.max(at, (existing?.updatedAt ?? 0) + 1);
    await db.contents.put({ pageId, doc: contentDoc, text, updatedAt: written, version });
    await db.pages.update(pageId, { updatedAt: written });
    const targets = [...new Set(collectPageLinkIds(contentDoc))].filter((id) => id !== pageId);
    await db.links.where("sourcePageId").equals(pageId).delete();
    if (targets.length > 0) {
      await db.links.bulkPut(
        targets.map((targetPageId) => ({
          id: `${pageId}:${targetPageId}`,
          sourcePageId: pageId,
          targetPageId,
          createdAt: at,
        })),
      );
    }
  });
  return { updatedAt: written, version };
}

/** Fill missing content rows (e.g. imported/older data). */
export async function ensureContent(pageId: string): Promise<PageContent> {
  const existing = await db.contents.get(pageId);
  if (existing) return existing;
  const content: PageContent = {
    pageId,
    doc: cloneJSON(EMPTY_DOC),
    text: "",
    updatedAt: now(),
    version: 1,
  };
  await db.contents.put(content);
  return content;
}

export async function movePage(pageId: string, newParentId: string | null, targetIndex?: number): Promise<void> {
  const page = await db.pages.get(pageId);
  if (!page) throw new Error("页面不存在");
  const all = await listPages(page.workspaceId);
  if (newParentId) {
    const target = all.find((p) => p.id === newParentId);
    if (!target) throw new Error("目标页面不存在");
    if (target.trashedAt !== null) throw new Error("不能移动到回收站中的页面");
    if (isDescendantOf(all, newParentId, pageId)) throw new Error("不能把页面移动到它自己或它的子页面中");
  }
  const oldParentId = page.parentId;
  const destination = all
    .filter((p) => p.parentId === newParentId && p.id !== pageId && p.trashedAt === null)
    .sort(sortPages);
  const index = Math.max(0, Math.min(targetIndex ?? destination.length, destination.length));
  const destinationIds = destination.map((p) => p.id);
  destinationIds.splice(index, 0, pageId);

  await db.transaction("rw", [db.pages, db.contents], async () => {
    await db.pages.update(pageId, { parentId: newParentId, order: index, updatedAt: now() });
    for (let i = 0; i < destinationIds.length; i++) {
      const id = destinationIds[i];
      if (id === pageId) continue;
      const sibling = destination.find((p) => p.id === id);
      if (sibling && sibling.order !== i) await db.pages.update(id, { order: i });
    }
    if (oldParentId !== newParentId) {
      const oldSiblings = all
        .filter((p) => p.parentId === oldParentId && p.id !== pageId && p.trashedAt === null)
        .sort(sortPages);
      for (let i = 0; i < oldSiblings.length; i++) {
        if (oldSiblings[i].order !== i) await db.pages.update(oldSiblings[i].id, { order: i });
      }
    }
    if (page.kind === "doc") {
      const content = await db.contents.get(pageId);
      if (!content) await db.contents.put({ pageId, doc: cloneJSON(EMPTY_DOC), text: "", updatedAt: now(), version: 1 });
    }
  });
}

/** Move a page to trash together with all its descendants. */
export async function trashPage(pageId: string): Promise<string[]> {
  const page = await db.pages.get(pageId);
  if (!page) return [];
  const all = await listPages(page.workspaceId);
  const ids = [pageId, ...getDescendantIds(all, pageId)];
  const at = now();
  await db.pages.where("id").anyOf(ids).modify({ trashedAt: at, updatedAt: at });
  // Remove from recent/favorites UI automatically because trashed pages are filtered.
  return ids;
}

export async function restorePage(pageId: string): Promise<void> {
  const page = await db.pages.get(pageId);
  if (!page) return;
  const all = await listPages(page.workspaceId);
  const ids = [pageId, ...getDescendantIds(all, pageId)];
  const parent = page.parentId ? all.find((p) => p.id === page.parentId) : undefined;
  const parentMissing = !parent || parent.trashedAt !== null;
  await db.transaction("rw", db.pages, async () => {
    await db.pages.where("id").anyOf(ids).modify({ trashedAt: null, updatedAt: now() });
    if (parentMissing) {
      const roots = all.filter((p) => p.parentId === null && p.trashedAt === null).sort(sortPages);
      await db.pages.update(pageId, { parentId: null, order: roots.length });
    }
  });
}

/** Permanently delete a page and its descendants, contents, databases and orphaned attachments. */
export async function deletePagePermanently(pageId: string): Promise<void> {
  const page = await db.pages.get(pageId);
  if (!page) return;
  const all = await listPages(page.workspaceId);
  const ids = [pageId, ...getDescendantIds(all, pageId)];
  const databases = await db.databases.where("pageId").anyOf(ids).toArray();
  const dbIds = databases.map((d) => d.id);
  const contents = await db.contents.where("pageId").anyOf(ids).toArray();
  const attachmentIds = new Set<string>();
  for (const content of contents) for (const id of collectAttachmentIds(content.doc)) attachmentIds.add(id);

  await db.transaction(
    "rw",
    [db.pages, db.contents, db.databases, db.records, db.attachments, db.links],
    async () => {
      if (dbIds.length > 0) {
        await db.records.where("databaseId").anyOf(dbIds).delete();
        await db.databases.bulkDelete(dbIds);
      }
      await db.contents.where("pageId").anyOf(ids).delete();
      await db.links.where("sourcePageId").anyOf(ids).delete();
      await db.links.where("targetPageId").anyOf(ids).delete();
      await db.pages.bulkDelete(ids);
    },
  );
  if (attachmentIds.size > 0) {
    await deleteUnreferencedAttachments([...attachmentIds]);
  }
}

export async function duplicatePage(pageId: string): Promise<Page | null> {
  const page = await db.pages.get(pageId);
  if (!page) return null;
  const all = await listPages(page.workspaceId);
  if (page.trashedAt !== null) return null;

  const cloneSubtree = async (source: Page, parentId: string | null): Promise<Page> => {
    const at = now();
    const copy: Page = {
      ...source,
      id: createId("pg"),
      parentId,
      title: parentId === null ? `${source.title || "无标题"} 副本` : source.title,
      order: source.order + 1,
      favorite: false,
      trashedAt: null,
      createdAt: at,
      updatedAt: at,
      visitedAt: 0,
    };
    await db.pages.add(copy);
    const content = await db.contents.get(source.id);
    if (source.kind === "doc") {
      await db.contents.put({
        pageId: copy.id,
        doc: content ? cloneJSON(content.doc) : cloneJSON(EMPTY_DOC),
        text: content?.text ?? "",
        updatedAt: at,
        version: 1,
      });
    }
    if (source.kind === "database") {
      await cloneDatabaseForPage(source.id, copy.id);
    }
    const children = getChildren(all, source.id);
    for (const child of children) {
      if (child.trashedAt === null) await cloneSubtree(child, copy.id);
    }
    return copy;
  };

  let copy: Page | null = null;
  await db.transaction(
    "rw",
    [db.pages, db.contents, db.databases, db.records, db.attachments, db.links],
    async () => {
      copy = await cloneSubtree(page, page.parentId);
      // Shift following siblings to make room.
      const siblings = all
        .filter((p) => p.parentId === page.parentId && p.trashedAt === null && p.id !== page.id && p.order > page.order)
        .sort(sortPages);
      for (const sibling of siblings) {
        await db.pages.update(sibling.id, { order: sibling.order + 1 });
      }
    },
  );
  return copy;
}

export async function getBacklinks(pageId: string): Promise<Page[]> {
  const links = await db.links.where("targetPageId").equals(pageId).toArray();
  if (links.length === 0) return [];
  const sources = await db.pages.where("id").anyOf([...new Set(links.map((l) => l.sourcePageId))]).toArray();
  return sources.filter((p) => p.trashedAt === null).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function searchPages(workspaceId: string, rawQuery: string, limit = 40): Promise<SearchHit[]> {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return [];
  const terms = query.split(/\s+/).filter(Boolean);
  const [pages, contents] = await Promise.all([
    db.pages.where("workspaceId").equals(workspaceId).toArray(),
    db.contents.toArray(),
  ]);
  const contentMap = new Map(contents.map((c) => [c.pageId, c]));
  const hits: SearchHit[] = [];
  for (const page of pages) {
    if (page.trashedAt !== null) continue;
    const title = (page.title || "无标题").toLowerCase();
    const text = (contentMap.get(page.id) as PageContent | undefined)?.text ?? "";
    const haystack = `${title}\n${text}\n${page.description}`.toLowerCase();
    if (!terms.every((term) => haystack.includes(term))) continue;
    let score = 0;
    if (title === query) score += 120;
    else if (title.startsWith(query)) score += 80;
    else if (title.includes(query)) score += 60;
    else if (terms.every((term) => title.includes(term))) score += 40;
    const bodyIndex = text.toLowerCase().indexOf(terms[0]);
    if (bodyIndex >= 0) score += 20;
    score += Math.min(10, Math.floor((page.visitedAt || page.updatedAt) / 1e12));
    let snippet = "";
    if (bodyIndex >= 0) {
      const start = Math.max(0, bodyIndex - 34);
      snippet = `${start > 0 ? "…" : ""}${text.slice(start, start + 110).replace(/\n/g, " ")}${bodyIndex + 110 < text.length ? "…" : ""}`;
    } else if (page.description) {
      snippet = page.description;
    }
    hits.push({ pageId: page.id, title: page.title || "无标题", icon: page.icon, kind: page.kind, snippet, score, updatedAt: page.updatedAt });
  }
  return hits.sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt).slice(0, limit);
}

export async function getRecentPages(workspaceId: string, limit = 6): Promise<Page[]> {
  const pages = await db.pages.where("workspaceId").equals(workspaceId).toArray();
  return pages
    .filter((p) => p.trashedAt === null && p.visitedAt > 0)
    .sort((a, b) => b.visitedAt - a.visitedAt)
    .slice(0, limit);
}

export async function getFavoritePages(workspaceId: string): Promise<Page[]> {
  const pages = await db.pages.where("workspaceId").equals(workspaceId).toArray();
  return pages.filter((p) => p.trashedAt === null && p.favorite).sort(sortPages);
}

export async function searchDatabaseRecords(workspaceId: string, query: string): Promise<{ page: Page; title: string; databaseId: string }[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const pages = (await listActivePages(workspaceId)).filter((p) => p.kind === "database");
  if (pages.length === 0) return [];
  const databases = await db.databases.where("pageId").anyOf(pages.map((p) => p.id)).toArray();
  const results: { page: Page; title: string; databaseId: string }[] = [];
  for (const database of databases) {
    const records = await db.records.where("databaseId").equals(database.id).toArray();
    const firstTextField = database.fields.find((f) => f.type === "text");
    for (const record of records) {
      const text = Object.values(record.values)
        .filter((v) => typeof v === "string" || typeof v === "number")
        .join(" ")
        .toLowerCase();
      if (!text.includes(q)) continue;
      const title = String(firstTextField ? record.values[firstTextField.id] ?? "" : "") || "未命名记录";
      const page = pages.find((p) => p.id === database.pageId);
      if (page) results.push({ page, title, databaseId: database.id });
      if (results.length >= 20) return results;
    }
  }
  return results;
}

export async function getPageAttachmentUsage(): Promise<Set<string>> {
  const contents = await db.contents.toArray();
  const ids = new Set<string>();
  for (const content of contents) for (const id of collectAttachmentIds(content.doc)) ids.add(id);
  return ids;
}

export function defaultFieldsForNewDatabase(): DatabaseField[] {
  return [
    { id: createId("fld"), name: "名称", type: "text" },
    { id: createId("fld"), name: "状态", type: "select", options: defaultStatusOptions() },
    { id: createId("fld"), name: "截止日期", type: "date" },
    { id: createId("fld"), name: "完成", type: "checkbox" },
  ];
}

export function defaultStatusOptions() {
  return [
    { id: createId("opt"), name: "未开始", color: "gray" },
    { id: createId("opt"), name: "进行中", color: "blue" },
    { id: createId("opt"), name: "已完成", color: "green" },
  ];
}