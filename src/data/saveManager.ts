import type { JSONContent } from "@tiptap/core";
import { savePageContent } from "./pages";

export type SaveStatus = "saved" | "saving" | "pending" | "error";

export interface SaveState {
  status: SaveStatus;
  at?: number;
  error?: string;
}

interface PendingEntry {
  pageId: string;
  doc: JSONContent;
  text: string;
  version: number;
  timer: ReturnType<typeof setTimeout> | null;
}

interface Draft {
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
const listeners = new Set<(state: SaveState) => void>();

function emit(state: SaveState): void {
  for (const listener of listeners) {
    try {
      listener(state);
    } catch {
      /* a broken listener must not break saving */
    }
  }
}

export function subscribeSaveState(listener: (state: SaveState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function draftKey(pageId: string): string {
  return `${DRAFT_PREFIX}${pageId}`;
}

function writeDraft(entry: PendingEntry): void {
  const draft: Draft = {
    pageId: entry.pageId,
    doc: entry.doc,
    text: entry.text,
    version: entry.version,
    at: Date.now(),
  };
  try {
    localStorage.setItem(draftKey(entry.pageId), JSON.stringify(draft));
  } catch {
    /* quota exceeded or private mode: the DB write is still attempted */
  }
}

function clearDraft(pageId: string): void {
  try {
    localStorage.removeItem(draftKey(pageId));
  } catch {
    /* ignore */
  }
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
  const entry: PendingEntry = existing ?? { pageId, doc, text, version: 0, timer: null };
  entry.version += 1;
  entry.doc = doc;
  entry.text = text;
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    void flushPage(pageId);
  }, DEBOUNCE_MS);
  pending.set(pageId, entry);
  writeDraft(entry);
  emit({ status: "pending", at: Date.now() });
}

/**
 * Write a page's latest content now. Safe to call repeatedly: concurrent
 * calls coalesce and always end with the newest version persisted.
 */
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
      if (entry.timer) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      const version = entry.version;
      const doc = entry.doc;
      const text = entry.text;
      emit({ status: "saving", at: Date.now() });
      try {
        const writtenAt = await savePageContent(pageId, doc, text);
        if (pending.get(pageId)?.version === version) {
          pending.delete(pageId);
          clearDraft(pageId);
          emit({ status: "saved", at: writtenAt });
          return;
        }
        // Newer content arrived while saving: loop and save it too.
      } catch (error) {
        const message = error instanceof Error ? error.message : "未知错误";
        emit({ status: "error", error: `保存失败：${message}` });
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

export async function flushAll(): Promise<void> {
  const ids = [...pending.keys(), ...running.keys()];
  if (ids.length === 0) return;
  await Promise.allSettled([...new Set(ids)].map((id) => flushPage(id)));
}

export function hasPendingWrites(): boolean {
  return pending.size > 0 || running.size > 0;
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

export type { Draft };
