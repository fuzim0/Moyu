import { create } from "zustand";
import type { AppSettings, Page, SearchHit, Workspace } from "../types/models";
import { applyAppearance, loadSettings, saveSettings } from "../data/settings";
import { ensureWorkspace, getMeta, setMeta, updateWorkspace } from "../data/workspace";
import {
  createPage as createPageRecord,
  deletePagePermanently,
  duplicatePage as duplicatePageRecord,
  getPage,
  listActivePages,
  movePage as movePageRecord,
  restorePage as restorePageRecord,
  searchPages,
  touchPage,
  toggleFavorite as toggleFavoriteRecord,
  trashPage as trashPageRecord,
  updatePage,
} from "../data/pages";
import { createDatabase, getDatabaseByPage, updateDatabase } from "../data/databases";
import { flushAll, subscribeSaveState, type SaveState } from "../data/saveManager";
import { getAncestorIds, getDescendantIds } from "../lib/tree";
import { createId } from "../lib/id";
import { now } from "../lib/time";

const EXPANDED_KEY = "moyu:expanded";

function loadExpanded(): string[] {
  try {
    const raw = localStorage.getItem(EXPANDED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : [];
  } catch {
    return [];
  }
}

function persistExpanded(ids: Set<string>): void {
  try {
    localStorage.setItem(EXPANDED_KEY, JSON.stringify([...ids]));
  } catch {
    /* non fatal */
  }
}

export function parseHashPageId(): string | null {
  if (typeof window === "undefined") return null;
  const match = /^#\/page\/([^/?#]+)/.exec(window.location.hash);
  return match ? decodeURIComponent(match[1]) : null;
}

function writePageHash(pageId: string | null, replace = false): void {
  if (typeof window === "undefined") return;
  const hash = pageId ? `#/page/${encodeURIComponent(pageId)}` : "#/";
  if (window.location.hash === hash) return;
  try {
    if (replace) window.history.replaceState(null, "", hash);
    else window.history.pushState(null, "", hash);
  } catch {
    /* ignore */
  }
}

export type ToastType = "info" | "success" | "error" | "warning";

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  action?: { label: string; run: () => void | Promise<void> };
}

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface ConfirmRequest extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

export interface AppState {
  booted: boolean;
  bootError: string | null;
  workspace: Workspace | null;
  pages: Page[];
  settings: AppSettings;
  currentPageId: string | null;
  expanded: Set<string>;
  welcomeOpen: boolean;
  searchOpen: boolean;
  settingsOpen: boolean;
  shortcutsOpen: boolean;
  saveState: SaveState;
  toasts: ToastItem[];
  confirmRequest: ConfirmRequest | null;
  searchHits: SearchHit[];
  searching: boolean;

  boot: () => Promise<void>;
  refreshPages: () => Promise<void>;
  openPage: (pageId: string, options?: { replaceHistory?: boolean; silent?: boolean }) => Promise<void>;
  closePage: () => void;
  createPage: (parentId?: string | null, options?: { title?: string; kind?: "doc" | "database" }) => Promise<Page | null>;
  createDatabasePage: (parentId?: string | null) => Promise<Page | null>;
  patchPage: (pageId: string, patch: Partial<Page>) => Promise<void>;
  toggleFavorite: (pageId: string) => Promise<void>;
  duplicatePage: (pageId: string) => Promise<void>;
  movePage: (pageId: string, parentId: string | null, index?: number) => Promise<boolean>;
  trashPage: (pageId: string) => Promise<void>;
  restorePage: (pageId: string) => Promise<void>;
  deletePageForever: (pageId: string) => Promise<void>;
  toggleExpanded: (pageId: string) => void;
  expandPages: (pageIds: string[]) => void;
  setSaveState: (state: SaveState) => void;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  toggleSidebar: () => void;
  setRightPanel: (panel: AppSettings["rightPanel"]) => Promise<void>;
  openSearch: () => void;
  closeSearch: () => void;
  setSearchHits: (hits: SearchHit[]) => void;
  setSearching: (searching: boolean) => void;
  openSettings: () => void;
  closeSettings: () => void;
  setShortcutsOpen: (open: boolean) => void;
  dismissWelcome: () => Promise<void>;
  renameWorkspace: (name: string) => Promise<void>;
  pushToast: (type: ToastType, message: string, action?: ToastItem["action"]) => void;
  dismissToast: (id: string) => void;
  requestConfirm: (options: ConfirmOptions) => Promise<boolean>;
  resolveConfirm: (value: boolean) => void;
}

let bootInFlight = false;

export const useAppStore = create<AppState>()((set, get) => ({
  booted: false,
  bootError: null,
  workspace: null,
  pages: [],
  settings: {
    theme: "system",
    fontFamily: "sans",
    fontSize: 16,
    contentWidth: 760,
    showWordCount: true,
    spellcheck: true,
    lastPageId: null,
    sidebarCollapsed: false,
    rightPanel: null,
  },
  currentPageId: null,
  expanded: new Set(loadExpanded()),
  welcomeOpen: false,
  searchOpen: false,
  settingsOpen: false,
  shortcutsOpen: false,
  saveState: { status: "saved" },
  toasts: [],
  confirmRequest: null,
  searchHits: [],
  searching: false,

  boot: async () => {
    if (get().booted || bootInFlight) return;
    bootInFlight = true;
    try {
      const { workspace } = await ensureWorkspace();
      const settings = await loadSettings();
      applyAppearance(settings);
      const pages = await listActivePages(workspace.id);
      const hashId = parseHashPageId();
      const candidates = pages.filter((page) => page.trashedAt === null);
      const target =
        candidates.find((page) => page.id === hashId) ??
        candidates.find((page) => page.id === settings.lastPageId) ??
        candidates.find((page) => page.parentId === null) ??
        candidates[0] ??
        null;
      const expanded = new Set(loadExpanded());
      if (target) for (const id of getAncestorIds(pages, target.id)) expanded.add(id);
      const onboarded = await getMeta("onboarded");
      set({
        booted: true,
        workspace,
        pages,
        settings,
        currentPageId: target?.id ?? null,
        expanded,
        welcomeOpen: onboarded !== "1",
        bootError: null,
      });
      if (target) {
        await touchPage(target.id);
        const at = now();
        set((state) => ({
          pages: state.pages.map((page) => (page.id === target.id ? { ...page, visitedAt: at } : page)),
        }));
        writePageHash(target.id, true);
        const next = await saveSettings({ lastPageId: target.id });
        set({ settings: next });
      }
    } catch (error) {
      console.error("启动工作空间失败", error);
      set({
        booted: true,
        bootError: error instanceof Error ? error.message : "无法打开本地工作空间",
      });
    } finally {
      bootInFlight = false;
    }
  },

  refreshPages: async () => {
    const workspace = get().workspace;
    if (!workspace) return;
    const pages = await listActivePages(workspace.id);
    set({ pages });
  },

  openPage: async (pageId, options = {}) => {
    const state = get();
    if (!state.workspace || state.currentPageId === pageId) {
      if (state.currentPageId === pageId) writePageHash(pageId, options.replaceHistory);
      return;
    }
    try {
      await flushAll();
      const page = await getPage(pageId);
      if (!page || page.trashedAt !== null) {
        get().pushToast("warning", "页面不存在或已在回收站中");
        return;
      }
      await touchPage(pageId);
      const pages = await listActivePages(state.workspace.id);
      const expanded = new Set(state.expanded);
      for (const id of getAncestorIds(pages, pageId)) expanded.add(id);
      persistExpanded(expanded);
      set({ currentPageId: pageId, pages, expanded });
      if (!options.silent) writePageHash(pageId, options.replaceHistory);
      const settings = await saveSettings({ lastPageId: pageId });
      set({ settings });
    } catch (error) {
      console.error("打开页面失败", error);
      get().pushToast("error", "打开页面失败，请重试");
    }
  },

  closePage: () => {
    set({ currentPageId: null });
    writePageHash(null);
  },

  createPage: async (parentId = null, options = {}) => {
    const workspace = get().workspace;
    if (!workspace) return null;
    try {
      const kind = options.kind ?? "doc";
      const page = await createPageRecord({
        workspaceId: workspace.id,
        parentId,
        title: options.title ?? "",
        kind,
      });
      if (kind === "database") {
        await createDatabase(page.id, page.title || "新建数据库");
      }
      const expanded = new Set(get().expanded);
      if (parentId) expanded.add(parentId);
      persistExpanded(expanded);
      const pages = await listActivePages(workspace.id);
      set({ pages, expanded });
      await get().openPage(page.id);
      return page;
    } catch (error) {
      console.error("创建页面失败", error);
      get().pushToast("error", "创建页面失败，请检查本地存储是否可用");
      return null;
    }
  },

  createDatabasePage: async (parentId = null) => {
    return get().createPage(parentId, { kind: "database", title: "新建数据库" });
  },

  patchPage: async (pageId, patch) => {
    const previous = get().pages;
    set({
      pages: previous.map((page) =>
        page.id === pageId ? { ...page, ...patch, updatedAt: patch.updatedAt ?? Date.now() } : page,
      ),
    });
    try {
      await updatePage(pageId, patch);
      const page = get().pages.find((item) => item.id === pageId);
      if (page?.kind === "database" && patch.title !== undefined) {
        const database = await getDatabaseByPage(pageId);
        if (database && database.name !== patch.title) await updateDatabase(database.id, { name: patch.title });
      }
    } catch (error) {
      console.error("更新页面失败", error);
      set({ pages: previous });
      get().pushToast("error", "页面更新失败，已恢复原状态");
    }
  },

  toggleFavorite: async (pageId) => {
    try {
      const favorite = await toggleFavoriteRecord(pageId);
      set((state) => ({
        pages: state.pages.map((page) => (page.id === pageId ? { ...page, favorite } : page)),
      }));
      get().pushToast("success", favorite ? "已加入收藏" : "已取消收藏");
    } catch (error) {
      console.error("收藏操作失败", error);
      get().pushToast("error", "收藏操作失败");
    }
  },

  duplicatePage: async (pageId) => {
    try {
      const page = await duplicatePageRecord(pageId);
      await get().refreshPages();
      if (page) {
        get().pushToast("success", "已创建页面副本");
        await get().openPage(page.id);
      }
    } catch (error) {
      console.error("复制页面失败", error);
      get().pushToast("error", "复制页面失败");
    }
  },

  movePage: async (pageId, parentId, index) => {
    try {
      await movePageRecord(pageId, parentId, index);
      const workspace = get().workspace;
      if (!workspace) return false;
      const expanded = new Set(get().expanded);
      if (parentId) expanded.add(parentId);
      persistExpanded(expanded);
      const pages = await listActivePages(workspace.id);
      set({ pages, expanded });
      return true;
    } catch (error) {
      console.error("移动页面失败", error);
      get().pushToast("error", error instanceof Error ? error.message : "移动页面失败");
      return false;
    }
  },

  trashPage: async (pageId) => {
    const state = get();
    const page = state.pages.find((item) => item.id === pageId);
    if (!page) return;
    try {
      const ids = await trashPageRecord(pageId);
      await get().refreshPages();
      if (state.currentPageId && ids.includes(state.currentPageId)) {
        const next =
          state.pages.find((item) => item.id === page.parentId && !ids.includes(item.id)) ??
          state.pages.find((item) => item.id !== pageId && !ids.includes(item.id) && item.parentId === null) ??
          state.pages.find((item) => !ids.includes(item.id)) ??
          null;
        if (next) await get().openPage(next.id);
        else {
          set({ currentPageId: null });
          writePageHash(null);
        }
      }
      get().pushToast("info", `已将「${page.title || "无标题"}」移到回收站`, {
        label: "撤销",
        run: async () => {
          await restorePageRecord(pageId);
          await get().refreshPages();
          get().pushToast("success", "已恢复页面");
        },
      });
    } catch (error) {
      console.error("删除页面失败", error);
      get().pushToast("error", "移到回收站失败");
    }
  },

  restorePage: async (pageId) => {
    try {
      await restorePageRecord(pageId);
      await get().refreshPages();
      get().pushToast("success", "页面已恢复");
    } catch (error) {
      console.error("恢复页面失败", error);
      get().pushToast("error", "恢复页面失败");
    }
  },

  deletePageForever: async (pageId) => {
    try {
      await deletePagePermanently(pageId);
      await get().refreshPages();
      get().pushToast("success", "页面已永久删除");
    } catch (error) {
      console.error("永久删除失败", error);
      get().pushToast("error", "永久删除失败");
    }
  },

  toggleExpanded: (pageId) => {
    const expanded = new Set(get().expanded);
    if (expanded.has(pageId)) expanded.delete(pageId);
    else expanded.add(pageId);
    persistExpanded(expanded);
    set({ expanded });
  },

  expandPages: (pageIds) => {
    const expanded = new Set(get().expanded);
    for (const id of pageIds) expanded.add(id);
    persistExpanded(expanded);
    set({ expanded });
  },

  setSaveState: (saveState) => set({ saveState }),

  updateSettings: async (patch) => {
    const next = { ...get().settings, ...patch };
    applyAppearance(next);
    set({ settings: next });
    try {
      const saved = await saveSettings(patch);
      set({ settings: saved });
    } catch (error) {
      console.error("保存设置失败", error);
      get().pushToast("error", "设置保存失败，重启后可能不会保留");
    }
  },

  toggleSidebar: () => {
    void get().updateSettings({ sidebarCollapsed: !get().settings.sidebarCollapsed });
  },

  setRightPanel: async (panel) => {
    await get().updateSettings({ rightPanel: panel });
  },

  openSearch: () => set({ searchOpen: true }),
  closeSearch: () => set({ searchOpen: false, searchHits: [], searching: false }),
  setSearchHits: (searchHits) => set({ searchHits }),
  setSearching: (searching) => set({ searching }),

  openSettings: () => set({ settingsOpen: true, searchOpen: false }),
  closeSettings: () => set({ settingsOpen: false }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),

  dismissWelcome: async () => {
    set({ welcomeOpen: false });
    try {
      await setMeta("onboarded", "1");
    } catch {
      /* non fatal */
    }
  },

  renameWorkspace: async (name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await updateWorkspace({ name: trimmed });
      const workspace = get().workspace;
      if (workspace) set({ workspace: { ...workspace, name: trimmed } });
    } catch (error) {
      console.error("重命名工作空间失败", error);
      get().pushToast("error", "重命名工作空间失败");
    }
  },

  pushToast: (type, message, action) => {
    const id = createId("toast");
    set((state) => ({ toasts: [...state.toasts.slice(-3), { id, type, message, action }] }));
    const duration = action ? 8000 : 4000;
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
    }, duration);
  },

  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
  },

  requestConfirm: (options) => {
    const previous = get().confirmRequest;
    previous?.resolve(false);
    return new Promise<boolean>((resolve) => {
      set({ confirmRequest: { ...options, resolve } });
    });
  },

  resolveConfirm: (value) => {
    const request = get().confirmRequest;
    set({ confirmRequest: null });
    request?.resolve(value);
  },
}));

/** Wire save state into the store without importing the store in the save manager. */
export function connectSaveState(): () => void {
  return subscribeSaveState((state) => useAppStore.getState().setSaveState(state));
}

/** Used by the global keyboard shortcut and the search dialog. */
export async function searchWorkspace(query: string): Promise<SearchHit[]> {
  const workspace = useAppStore.getState().workspace;
  if (!workspace) return [];
  return searchPages(workspace.id, query);
}

export async function saveNow(): Promise<void> {
  await flushAll();
}