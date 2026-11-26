import JSZip from "jszip";
import { db } from "./db";
import { DEFAULT_SETTINGS, type AppSettings, type Attachment, type DatabaseModel, type DatabaseRecord, type Page, type PageContent, type Workspace } from "../../types/models";
import { collectPageLinkIds, extractText } from "../../lib/json";
import { sanitizeFilename, dateStamp } from "../../lib/files";
import { buildChildren, getBreadcrumbs, sortPages } from "../../lib/tree";
import { markdownFromPage } from "../../lib/markdown";
import { getWorkspace } from "./workspace";

export const BACKUP_VERSION = 1;

interface BackupAttachmentMeta {
  id: string;
  name: string;
  mime: string;
  size: number;
  path: string;
}

interface BackupPayload {
  app: "moyu";
  version: number;
  exportedAt: string;
  workspace: Workspace;
  pages: Page[];
  contents: PageContent[];
  databases: DatabaseModel[];
  records: DatabaseRecord[];
  settings: AppSettings;
  links: { id: string; sourcePageId: string; targetPageId: string; createdAt: number }[];
  attachments: BackupAttachmentMeta[];
}

async function collectBackup(withAttachments: boolean): Promise<{
  payload: BackupPayload;
  files: { path: string; blob: Blob; attachment: Attachment }[];
}> {
  const workspace = await getWorkspace();
  if (!workspace) throw new Error("工作空间尚未初始化");
  const [pages, contents, databases, records, links, settingRow, attachments] = await Promise.all([
    db.pages.toArray(),
    db.contents.toArray(),
    db.databases.toArray(),
    db.records.toArray(),
    db.links.toArray(),
    db.settings.get("app"),
    db.attachments.toArray(),
  ]);
  const attachmentMetas: BackupAttachmentMeta[] = [];
  const files: { path: string; blob: Blob; attachment: Attachment }[] = [];
  for (const attachment of attachments) {
    const path = `attachments/${attachment.id}`;
    attachmentMetas.push({
      id: attachment.id,
      name: attachment.name,
      mime: attachment.mime,
      size: attachment.size,
      path,
    });
    if (withAttachments) files.push({ path, blob: attachment.blob, attachment });
  }
  const storedSettings = (settingRow?.value ?? {}) as Partial<AppSettings>;
  const payload: BackupPayload = {
    app: "moyu",
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    workspace,
    pages,
    contents,
    databases,
    records,
    links,
    settings: { ...DEFAULT_SETTINGS, ...storedSettings },
    attachments: attachmentMetas,
  };
  return { payload, files };
}

export async function buildBackupZip(): Promise<Blob> {
  
  const { payload, files } = await collectBackup(true);
  const zip = new JSZip();
  zip.file("workspace.json", JSON.stringify(payload, null, 2));
  zip.file(
    "README.txt",
    [
      "墨屿 · 本地知识工作空间 完整备份",
      `导出时间：${new Date().toLocaleString("zh-CN")}`,
      "",
      "workspace.json 保存页面、正文、数据库、设置与链接；attachments/ 保存附件原始文件。",
      "在「墨屿 → 设置 → 数据 → 导入备份」中选择本 zip 即可完整恢复。",
      "请注意：导入会替换当前工作空间的全部数据，请先导出当前数据的备份。",
    ].join("\n"),
  );
  for (const file of files) zip.file(file.path, file.blob);
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

export async function buildBackupJson(): Promise<Blob> {
  
  const { payload } = await collectBackup(false);
  const data = {
    ...payload,
    note: "此 JSON 备份不包含附件二进制内容，完整备份请使用 zip 格式。",
  };
  return new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
}

function validatePayload(raw: unknown): BackupPayload {
  if (!raw || typeof raw !== "object") throw new Error("备份文件格式不正确");
  const data = raw as Partial<BackupPayload>;
  if (data.app !== "moyu") throw new Error("这不是墨屿的备份文件");
  if (typeof data.version !== "number" || data.version > BACKUP_VERSION) {
    throw new Error("备份版本过新，请升级墨屿后再导入");
  }
  if (!data.workspace || !Array.isArray(data.pages) || !Array.isArray(data.contents)) {
    throw new Error("备份文件缺少必要的数据");
  }
  if (data.pages.some((page) => !page || typeof page !== "object" || typeof page.id !== "string")) {
    throw new Error("备份中的页面数据不完整");
  }
  if (data.contents.some((content) => !content || typeof content.pageId !== "string" || !content.doc || typeof content.doc !== "object")) {
    throw new Error("备份中的正文数据不完整");
  }
  if ((data.databases ?? []).some((database) => !database || typeof database.id !== "string" || !Array.isArray(database.fields))) {
    throw new Error("备份中的数据库数据不完整");
  }
  if ((data.records ?? []).some((record) => !record || typeof record.id !== "string" || !record.values || typeof record.values !== "object")) {
    throw new Error("备份中的记录数据不完整");
  }
  if ((data.attachments ?? []).some((attachment) => !attachment || typeof attachment.id !== "string" || typeof attachment.path !== "string")) {
    throw new Error("备份中的附件信息不完整");
  }
  return {
    app: "moyu",
    version: data.version,
    exportedAt: data.exportedAt ?? new Date().toISOString(),
    workspace: data.workspace,
    pages: data.pages,
    contents: data.contents,
    databases: Array.isArray(data.databases) ? data.databases : [],
    records: Array.isArray(data.records) ? data.records : [],
    settings: { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) },
    links: Array.isArray(data.links) ? data.links : [],
    attachments: Array.isArray(data.attachments) ? data.attachments : [],
  };
}

export interface ImportResult {
  pages: number;
  databases: number;
  records: number;
  attachments: number;
}

async function replaceAllData(payload: BackupPayload, attachmentBlobs: Map<string, Blob>): Promise<ImportResult> {
  // Persist any in-flight edits before the database is replaced.
  
  const now = Date.now();
  const workspace: Workspace = {
    id: payload.workspace.id || `ws_${now.toString(36)}`,
    name: payload.workspace.name || "我的知识空间",
    icon: payload.workspace.icon || "🏝️",
    logo: payload.workspace.logo || "",
    createdAt: payload.workspace.createdAt || now,
    updatedAt: now,
  };
  const pages = payload.pages.map((page) => ({
    ...page,
    workspaceId: workspace.id,
    favorite: Boolean(page.favorite),
    trashedAt: page.trashedAt ?? null,
    order: Number.isFinite(page.order) ? page.order : 0,
    description: page.description ?? "",
    icon: page.icon ?? "",
    title: page.title ?? "",
    kind: page.kind === "database" ? "database" : "doc",
  })) as Page[];
  const pageIds = new Set(pages.map((p) => p.id));
  // Repair orphaned or cyclic parents so that every imported page is reachable.
  const pageMap = new Map(pages.map((page) => [page.id, page]));
  for (const page of pages) {
    if (page.parentId && !pageIds.has(page.parentId)) page.parentId = null;
    const seen = new Set<string>();
    let cursor: Page | undefined = page;
    while (cursor?.parentId) {
      if (seen.has(cursor.id)) {
        page.parentId = null;
        break;
      }
      seen.add(cursor.id);
      cursor = pageMap.get(cursor.parentId);
      if (!cursor) {
        page.parentId = null;
        break;
      }
    }
  }
  const pageContents: PageContent[] = payload.contents
    .filter((content) => pageIds.has(content.pageId) && content.doc)
    .map((content) => ({
      pageId: content.pageId,
      doc: content.doc,
      text: extractText(content.doc),
      updatedAt: content.updatedAt || now,
      version: content.version ?? 1,
    }));
  // Ensure every doc page has a content row so the editor always opens cleanly.
  for (const page of pages) {
    if (page.kind === "doc" && !pageContents.some((content) => content.pageId === page.id)) {
      pageContents.push({ pageId: page.id, doc: { type: "doc", content: [{ type: "paragraph" }] }, text: "", updatedAt: now, version: 1 });
    }
  }
  const databases = payload.databases.filter((database) => pageIds.has(database.pageId));
  const databaseIds = new Set(databases.map((database) => database.id));
  const records = payload.records.filter((record) => databaseIds.has(record.databaseId));
  const links = new Map<string, { id: string; sourcePageId: string; targetPageId: string; createdAt: number }>();
  for (const content of pageContents) {
    for (const target of collectPageLinkIds(content.doc)) {
      if (!pageIds.has(target) || target === content.pageId) continue;
      links.set(`${content.pageId}:${target}`, {
        id: `${content.pageId}:${target}`,
        sourcePageId: content.pageId,
        targetPageId: target,
        createdAt: now,
      });
    }
  }
  const attachments: Attachment[] = [];
  for (const meta of payload.attachments) {
    const blob = attachmentBlobs.get(meta.id);
    if (!blob) continue;
    attachments.push({
      id: meta.id,
      name: meta.name || "附件",
      mime: meta.mime || blob.type || "application/octet-stream",
      size: blob.size,
      blob,
      createdAt: now,
    });
  }
  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...payload.settings,
    lastPageId: payload.settings.lastPageId && pageIds.has(payload.settings.lastPageId) ? payload.settings.lastPageId : null,
  };

  await db.transaction(
    "rw",
    [db.workspaces, db.pages, db.contents, db.databases, db.records, db.attachments, db.settings, db.links, db.meta],
    async () => {
      await Promise.all([
        db.workspaces.clear(),
        db.pages.clear(),
        db.contents.clear(),
        db.databases.clear(),
        db.records.clear(),
        db.attachments.clear(),
        db.settings.clear(),
        db.links.clear(),
      ]);
      await db.workspaces.add(workspace);
      if (pages.length > 0) await db.pages.bulkAdd(pages);
      if (pageContents.length > 0) await db.contents.bulkAdd(pageContents);
      if (databases.length > 0) await db.databases.bulkAdd(databases);
      if (records.length > 0) await db.records.bulkAdd(records);
      if (attachments.length > 0) await db.attachments.bulkAdd(attachments);
      if (links.size > 0) await db.links.bulkAdd([...links.values()]);
      await db.settings.put({ key: "app", value: settings });
      await db.meta.put({ key: "seeded", value: "1" });
      await db.meta.put({ key: "onboarded", value: "1" });
    },
  );
  return { pages: pages.length, databases: databases.length, records: records.length, attachments: attachments.length };
}

export async function importBackupFile(file: File): Promise<ImportResult> {
  const isJson = file.name.toLowerCase().endsWith(".json") || file.type === "application/json";
  const buffer = await file.arrayBuffer();
  if (isJson) {
    const raw = JSON.parse(new TextDecoder().decode(buffer)) as unknown;
    const payload = validatePayload(raw);
    return replaceAllData(payload, new Map());
  }
  const zip = await JSZip.loadAsync(buffer);
  const manifest = zip.file("workspace.json");
  if (!manifest) throw new Error("备份包中缺少 workspace.json");
  const raw = JSON.parse(await manifest.async("string")) as unknown;
  const payload = validatePayload(raw);
  const blobs = new Map<string, Blob>();
  for (const meta of payload.attachments) {
    const entry = zip.file(meta.path) ?? zip.file(`attachments/${meta.id}`);
    if (!entry) continue;
    const buffer = await entry.async("uint8array");
    const bytes = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
    blobs.set(meta.id, new Blob([bytes], { type: meta.mime || "application/octet-stream" }));
  }
  return replaceAllData(payload, blobs);
}

// ---------------------------------------------------------------------------
// Markdown export
// ---------------------------------------------------------------------------

function relativePath(fromParts: string[], toParts: string[]): string {
  let common = 0;
  while (common < fromParts.length && common < toParts.length && fromParts[common] === toParts[common]) common++;
  const up = fromParts.length - common;
  return [...Array(up).fill(".."), ...toParts.slice(common)].join("/");
}

export async function buildMarkdownZip(): Promise<Blob> {
  
  const workspace = await getWorkspace();
  if (!workspace) throw new Error("工作空间尚未初始化");
  const [pages, contents, attachments] = await Promise.all([
    db.pages.toArray(),
    db.contents.toArray(),
    db.attachments.toArray(),
  ]);
  const activePages = pages.filter((page) => page.trashedAt === null).sort(sortPages);
  const children = buildChildren(activePages);
  const contentMap = new Map(contents.map((content) => [content.pageId, content]));
  const paths = new Map<string, string[]>();
  const used = new Set<string>();

  const assign = (page: Page, parentParts: string[]): void => {
    const base = sanitizeFilename(page.title);
    let name = base;
    let index = 2;
    while (used.has([...parentParts, name].join("/").toLowerCase())) {
      name = `${base} (${index++})`;
    }
    const parts = [...parentParts, name];
    used.add(parts.join("/").toLowerCase());
    paths.set(page.id, parts);
    for (const child of children.get(page.id) ?? []) assign(child, parts);
  };
  for (const root of children.get(null) ?? []) assign(root, []);

  const attachmentPaths = new Map<string, string>();
  const assetNames = new Set<string>();
  for (const attachment of attachments) {
    let name = sanitizeFilename(attachment.name, "附件");
    const dot = name.lastIndexOf(".");
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    let candidate = name;
    let index = 2;
    while (assetNames.has(candidate.toLowerCase())) candidate = `${base} (${index++})${ext}`;
    assetNames.add(candidate.toLowerCase());
    attachmentPaths.set(attachment.id, `attachments/${candidate}`);
  }

  const rootName = `墨屿导出-${dateStamp()}`;
  const zip = new JSZip();
  const root = zip.folder(rootName)!;
  root.file(
    "README.md",
    [
      `# ${workspace.name} · Markdown 导出`,
      "",
      `导出时间：${new Date().toLocaleString("zh-CN")}`,
      "",
      "每个页面位于同名文件夹中的 index.md，页面层级对应文件夹层级；附件位于 attachments 目录。",
      "页面之间的链接已转换为相对路径，图片和附件链接保持可用。",
    ].join("\n"),
  );
  for (const attachment of attachments) {
    const target = attachmentPaths.get(attachment.id);
    if (target) root.file(target, attachment.blob);
  }

  for (const page of activePages) {
    const parts = paths.get(page.id);
    if (!parts) continue;
    const content = contentMap.get(page.id);
    const resolveImage = (src: string): string => {
      if (src.startsWith("attachment:")) {
        const id = src.slice("attachment:".length);
        const target = attachmentPaths.get(id);
        if (target) return relativePath(parts, target.split("/"));
      }
      return src;
    };
    const resolveAttachment = (id: string): string => {
      const target = attachmentPaths.get(id);
      return target ? relativePath(parts, target.split("/")) : "#";
    };
    const resolvePageLink = (id: string): string | null => {
      const targetParts = paths.get(id);
      if (!targetParts) return null;
      return relativePath(parts, [...targetParts, "index.md"]);
    };
    const markdown = markdownFromPage(page.title || "无标题", (content as PageContent | undefined)?.doc, {
      resolveImage,
      resolveAttachment,
      resolvePageLink,
    });
    root.file([...parts, "index.md"].join("/"), markdown);
  }
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
}