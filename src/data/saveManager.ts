import type { JSONContent } from "@tiptap/core";
import type { PageContent } from "../types/models";
import { savePageContent } from "./pages";
import { ContentConflictError } from "./errors";

export type SaveStatus = "saved" | "saving" | "pending" | "error";

export interface SaveState {
  pageId?: string;
  status: SaveStatus;
  at?: number;
  error?: string;
}

interface PendingEntry {
  pageId: string;
  doc: JSONContent;
  text: string;
  version: number;
  baseVersion: number;
  timer: ReturnType<typeof setTimeout> | null;
}

export interface Draft {
  pageId: string;
  doc: JSONContent;
  text: string;
  version: number;
  at: number;
}

const DEBOUNCE_MS = 700;
const DRAFT_PREFIX = "moyu:draft:";

const pending = new Map<string, PendingEntry>();
const running = new Map<string, Promise<void>>();
const versions = new Map<string, number>();
const conflicts = new Map<string, PageContent>();
const statusListeners = new Set<(state: SaveState) => void>();
const conflictListeners = new Set<(pageId: string, latest: PageContent | null) => void>();

function emit(state: SaveState): void {
  for (const listener of statusListeners) {
    try { listener(state); } catch { /* ignore */ }
  }
}

function emitConflict(pageId: string, latest: PageContent | null): void {
  for (const listener of conflictListeners) {
    try { listener(pageId, latest); } catch { /* ignore */ }
  }
}

export function subscribeSaveState(listener: (state: SaveState) => void): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

export function subscribeConflicts(
  listener: (pageId: string, latest: PageContent | null) => void,
): () => void {
  conflictListeners.add(listener);
  return () => conflictListeners.delete(listener);
}

export function setContentVersion(pageId: string, version: number): void {
  if (!Number.isFinite(version)) return;
  const current = versions.get(pageId) ?? 0;
  if (version > current) versions.set(pageId, version);
}

export function getContentVersion(pageId: string): number {
  return versions.get(pageId) ?? 0;
}

export function getConflict(pageId: string): PageContent | null {
  return conflicts.get(pageId) ?? null;
}

function draftKey(pageId: string): string {
  return DRAFT_PREFIX + pageId;
}

function writeDraft(entry: PendingEntry): void {
  try {
    localStorage.setItem(
      draftKey(entry.pageId),
      JSON.stringify({
        pageId: entry.pageId,
        doc: entry.doc,
        text: entry.text,
        version: entry.version,
        at: Date.now(),
      } satisfies Draft),
    );
  } catch {
    /* quota/unavailable: DB write is still attempted */
  }
}

function clearDraft(pageId: string): void {
  try { localStorage.removeItem(draftKey(pageId)); } catch { /* ignore */ }
}

export function readDraft(pageId: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(pageId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Draft;
    if (!parsed || parsed.pageId !== pageId || !parsed.doc) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function discardDraft(pageId: string): void {
  clearDraft(pageId);
}

export function scheduleSave(pageId: string, doc: JSONContent, text: string): void {
  const existing = pending.get(pageId);
  const entry: PendingEntry = existing ?? {
    pageId,
    doc,
    text,
    version: 0,
    baseVersion: getContentVersion(pageId),
    timer: null,
  };
  entry.version += 1;
  entry.doc = doc;
  entry.text = text;
  if (!existing) entry.baseVersion = getContentVersion(pageId);
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    void flushPage(pageId).catch(() => undefined);
  }, DEBOUNCE_MS);
  pending.set(pageId, entry);
  writeDraft(entry);
  emit({ pageId, status: "pending", at: Date.now() });
}

export async function flushPage(pageId: string): Promise<void> {
  const active = running.get(pageId);
  if (active) {
    await active.catch(() => undefined);
    if (!pending.has(pageId)) return;
  }
  const task = (async () => {
    for (;;) {
      const entry = pending.get(pageId);
      if (!entry) return;
      if (conflicts.has(pageId)) return;
      if (entry.timer) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      const version = entry.version;
      const doc = entry.doc;
      const text = entry.text;
      const baseVersion = entry.baseVersion;
      emit({ pageId, status: "saving", at: Date.now() });
      try {
        const result = await savePageContent(pageId, doc, text, baseVersion);
        setContentVersion(pageId, result.version);
        if (pending.get(pageId)?.version === version) {
          pending.delete(pageId);
          clearDraft(pageId);
          conflicts.delete(pageId);
          emitConflict(pageId, null);
          emit({ pageId, status: "saved", at: result.updatedAt });
          return;
        }
        const current = pending.get(pageId);
        if (current) current.baseVersion = result.version;
      } catch (error) {
        if (error instanceof ContentConflictError) {
          setContentVersion(pageId, error.currentVersion);
          conflicts.set(pageId, error.latest);
          emitConflict(pageId, error.latest);
          emit({ pageId, status: "error", error: "该页面已在其他窗口更新，请选择保留哪个版本" });
          throw error;
        }
        const message = error instanceof Error ? error.message : "未知错误";
        emit({ pageId, status: "error", error: "保存失败：" + message });
        throw error;
      }
    }
  })();
  running.set(pageId, task);
  try {
    await task;
  } finally {
    running.delete(pageId);
  }
}

export async function forceSavePage(pageId: string, doc: JSONContent, text: string): Promise<void> {
  const entry = pending.get(pageId);
  if (entry?.timer) clearTimeout(entry.timer);
  emit({ pageId, status: "saving", at: Date.now() });
  try {
    const result = await savePageContent(pageId, doc, text, undefined, true);
    setContentVersion(pageId, result.version);
    pending.delete(pageId);
    conflicts.delete(pageId);
    clearDraft(pageId);
    emitConflict(pageId, null);
    emit({ pageId, status: "saved", at: result.updatedAt });
  } catch (error) {
    const message = error instanceof Error ? error.message : "未知错误";
    emit({ pageId, status: "error", error: "保存失败：" + message });
    throw error;
  }
}

export function acceptRemoteContent(pageId: string, latest: PageContent): void {
  const entry = pending.get(pageId);
  if (entry?.timer) clearTimeout(entry.timer);
  pending.delete(pageId);
  conflicts.delete(pageId);
  clearDraft(pageId);
  setContentVersion(pageId, latest.version);
  emitConflict(pageId, null);
  emit({ pageId, status: "saved", at: latest.updatedAt });
}

export async function flushAll(): Promise<void> {
  const ids = [...new Set([...pending.keys(), ...running.keys()])];
  if (ids.length === 0) return;
  await Promise.allSettled(ids.map((id) => flushPage(id)));
}

export function hasPendingWrites(): boolean {
  return pending.size > 0 || running.size > 0;
}

export function hasPendingForPage(pageId: string): boolean {
  return pending.has(pageId) || running.has(pageId);
}

export function pendingPageIds(): string[] {
  return [...new Set([...pending.keys(), ...running.keys()])];
}

export function cancelAllTimers(): void {
  for (const entry of pending.values()) {
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = null;
  }
}
