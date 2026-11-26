import { create } from "zustand";
import { DEFAULT_SETTINGS, type AppSettings, type Page, type PageContent, type SearchHit, type Workspace } from "../types/models";
import { applyAppearance, loadSettings, saveSettings } from "../data/settings";
import { ensureWorkspace, getMeta, getWorkspace, resetWorkspaceLogo, setMeta, setWorkspaceLogo, updateWorkspace } from "../data/workspace";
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

import { flushPage, getConflict, hasPendingForPage, subscribeConflicts, subscribeSaveState, type SaveState } from "../data/saveManager";
import type { DataChangeEvent } from "../data/http";
import { subscribeSync } from "../data/syncHub";
import { getAncestorIds, getDescendantIds } from "../lib/tree";
import { createId } from "../lib/id";
import { now } from "../lib/time";

const EXPANDED_KEY = "moyu:expanded";
const TABS_KEY = "moyu:open-tabs";

export interface PageStats {
  words: number;
  chars: number;
}

interface StoredTabState {
  tabs: string[];
  current: string | null;
}

function loadTabState(): StoredTabState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(TABS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { tabs?: unknown; current?: unknown };
    if (!Array.isArray(parsed.tabs)) return null;
    const tabs = parsed.tabs.filter((value): value is string => typeof value === "string");
    const current = typeof parsed.current === "string" ? parsed.current : null;
    return { tabs: [...new Set(tabs)], current };
  } catch {
    return null;
  }
}

function persistTabs(tabs: string[], current: string | null): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(TABS_KEY, JSON.stringify({ tabs, current }));
  } catch {
    /* non fatal */
  }
}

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
  openTabs: string[];
  pageStats: Record<string, PageStats>;
  saveStates: Record<string, SaveState>;
  expanded: Set<string>;
  welcomeOpen: boolean;
  searchOpen: boolean;
  settingsOpen: boolean;
  shortcutsOpen: boolean;
  saveState: SaveState;
  conflicts: Record<string, PageContent>;
  syncRevision: number;
  lastSyncAt: number | null;
  toasts: ToastItem[];
  confirmRequest: ConfirmRequest | null;
  searchHits: SearchHit[];
  searching: boolean;

  boot: () => Promise<void>;
  refreshPages: () => Promise<void>;
  openPage: (pageId: string, options?: { replaceHistory?: boolean; silent?: boolean; newTab?: boolean }) => Promise<void>;
  closeTab: (pageId: string) => Promise<void>;
  closePage: () => void;
  createPage: (parentId?: string | null, options?: { title?: string; kind?: "doc" | "database" }) => Promise<Page | null>;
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
  setPageStats: (pageId: string, stats: PageStats) => void;
  setConflict: (pageId: string, latest: PageContent | null) => void;
  setSyncState: (revision: number) => void;
  updateWorkspaceLogo: (dataUrl: string | null) => Promise<void>;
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
    ...DEFAULT_SETTINGS,
    sidebarSections: { ...DEFAULT_SETTINGS.sidebarSections },
  },
  currentPageId: null,
  openTabs: [],
  pageStats: {},
  saveStates: {},
  expanded: new Set(loadExpanded()),
  welcomeOpen: false,
  searchOpen: false,
  settingsOpen: false,
  shortcutsOpen: false,
  saveState: { status: "saved" },
  conflicts: {},
  syncRevision: 0,
  lastSyncAt: null,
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
      const fallbackTarget =
        candidates.find((page) => page.id === hashId) ??
        candidates.find((page) => page.id === settings.lastPageId) ??
        candidates.find((page) => page.parentId === null) ??
        candidates[0] ??
        null;
      const validIds = new Set(candidates.map((page) => page.id));
      const storedTabs = loadTabState();
      let openTabs: string[];
      let activeId: string | null;
      if (storedTabs) {
        openTabs = storedTabs.tabs.filter((id) => validIds.has(id));
        if (hashId && validIds.has(hashId)) {
          if (!openTabs.includes(hashId)) openTabs.push(hashId);
          activeId = hashId;
        } else {
          activeId = storedTabs.current && openTabs.includes(storedTabs.current)
            ? storedTabs.current
            : openTabs[0] ?? null;
        }
        if (activeId && !openTabs.includes(activeId)) openTabs.push(activeId);
      } else {
        openTabs = fallbackTarget ? [fallbackTarget.id] : [];
        activeId = fallbackTarget?.id ?? null;
      }
      const activePage = activeId ? candidates.find((page) => page.id === activeId) ?? null : null;
      const expanded = new Set(loadExpanded());
      if (activePage) for (const id of getAncestorIds(pages, activePage.id)) expanded.add(id);
      const onboarded = await getMeta("onboarded");
      persistTabs(openTabs, activeId);
      set({
        booted: true,
        workspace,
        pages,
        settings,
        currentPageId: activePage?.id ?? null,
        openTabs,
        expanded,
        welcomeOpen: onboarded !== "1",
        bootError: null,
      });
      if (activePage) {
        await touchPage(activePage.id);
        const at = now();
        set((state) => ({
          pages: state.pages.map((page) => (page.id === activePage.id ? { ...page, visitedAt: at } : page)),
        }));
        writePageHash(activePage.id, true);
        const next = await saveSettings({ lastPageId: activePage.id });
        set({ settings: next });
      } else {
        writePageHash(null, true);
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
    const state = get();
    const pages = await listActivePages(workspace.id);
    const validIds = new Set(pages.map((page) => page.id));
    const openTabs = state.openTabs.filter((id) => validIds.has(id));
    let currentPageId = state.currentPageId;
    if (currentPageId && !validIds.has(currentPageId)) {
      currentPageId =
        openTabs[0] ??
        pages.find((page) => page.parentId === null)?.id ??
        pages[0]?.id ??
        null;
    }
    if (currentPageId && !openTabs.includes(currentPageId)) openTabs.push(currentPageId);
    set({ pages, openTabs, currentPageId });
    persistTabs(openTabs, currentPageId);
    if (currentPageId !== state.currentPageId) writePageHash(currentPageId);
  },

  openPage: async (pageId, options = {}) => {
    const state = get();
    if (!state.workspace) return;
    if (state.currentPageId === pageId) {
      if (!state.openTabs.includes(pageId)) {
        const openTabs = [...state.openTabs, pageId];
        set({ openTabs });
        persistTabs(openTabs, pageId);
      }
      writePageHash(pageId, options.replaceHistory);
      return;
    }
    try {
      const page = await getPage(pageId);
      if (!page || page.trashedAt !== null) {
        get().pushToast("warning", "页面不存在或已在回收站中");
        return;
      }
      const existing = state.openTabs.includes(pageId);
      if (!existing && !options.newTab && state.currentPageId && hasPendingForPage(state.currentPageId)) {
        try {
          await flushPage(state.currentPageId);
        } catch {
          get().pushToast("error", "当前页面还有内容没有保存成功，已保留当前标签");
          return;
        }
      }
      await touchPage(pageId);
      const pages = await listActivePages(state.workspace.id);
      const expanded = new Set(state.expanded);
      for (const id of getAncestorIds(pages, pageId)) expanded.add(id);
      persistExpanded(expanded);
      let openTabs = state.openTabs;
      if (!existing) {
        if (options.newTab || !state.currentPageId || !state.openTabs.includes(state.currentPageId)) {
          openTabs = [...state.openTabs, pageId];
        } else {
          openTabs = state.openTabs.map((id) => (id === state.currentPageId ? pageId : id));
        }
      }
      set({ currentPageId: pageId, pages, expanded, openTabs });
      persistTabs(openTabs, pageId);
      if (!options.silent) writePageHash(pageId, options.replaceHistory);
      const settings = await saveSettings({ lastPageId: pageId });
      set({ settings });
    } catch (error) {
      console.error("打开页面失败", error);
      get().pushToast("error", "打开页面失败，请重试");
    }
  },

  closeTab: async (pageId) => {
    const state = get();
    const index = state.openTabs.indexOf(pageId);
    if (index < 0) return;
    if (getConflict(pageId)) {
      get().pushToast("warning", "这个页面有未解决的同步冲突，请先处理后再关闭标签");
      return;
    }
    if (hasPendingForPage(pageId)) {
      try {
        await flushPage(pageId);
      } catch {
        get().pushToast("error", "这个页面还有内容没有保存成功，标签已保留");
        return;
      }
    }
    if (getConflict(pageId)) {
      get().pushToast("warning", "这个页面有未解决的同步冲突，请先处理后再关闭标签");
      return;
    }
    const latest = get();
    const openTabs = latest.openTabs.filter((id) => id !== pageId);
    let currentPageId = latest.currentPageId;
    if (currentPageId === pageId) {
      currentPageId = openTabs[Math.min(index, openTabs.length - 1)] ?? null;
    }
    set({ openTabs, currentPageId });
    persistTabs(openTabs, currentPageId);
    writePageHash(currentPageId);
    if (currentPageId) {
      void touchPage(currentPageId);
      void saveSettings({ lastPageId: currentPageId }).then((settings) => set({ settings })).catch(() => undefined);
    }
  },

  closePage: () => {
    const currentPageId = get().currentPageId;
    if (currentPageId) {
      void get().closeTab(currentPageId);
      return;
    }
    set({ currentPageId: null, openTabs: [] });
    persistTabs([], null);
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

  patchPage: async (pageId, patch) => {
    const previous = get().pages;
    set({
      pages: previous.map((page) =>
        page.id === pageId ? { ...page, ...patch, updatedAt: patch.updatedAt ?? Date.now() } : page,
      ),
    });
    try {
      await updatePage(pageId, patch);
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
      await trashPageRecord(pageId);
      await get().refreshPages();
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

  setSaveState: (saveState) =>
    set((state) => ({
      saveState,
      saveStates: saveState.pageId
        ? { ...state.saveStates, [saveState.pageId]: saveState }
        : state.saveStates,
    })),

  setPageStats: (pageId, pageStats) =>
    set((state) => ({
      pageStats: { ...state.pageStats, [pageId]: pageStats },
    })),

  setConflict: (pageId, latest) =>
    set((state) => {
      const conflicts = { ...state.conflicts };
      if (latest) conflicts[pageId] = latest;
      else delete conflicts[pageId];
      return { conflicts };
    }),

  setSyncState: (revision) => set({ syncRevision: revision, lastSyncAt: Date.now() }),

  updateWorkspaceLogo: async (dataUrl) => {
    try {
      const workspace = dataUrl ? await setWorkspaceLogo(dataUrl) : await resetWorkspaceLogo();
      set({ workspace });
      get().pushToast("success", dataUrl ? "知识空间头像已更新" : "已恢复默认图标");
    } catch (error) {
      console.error("更新工作空间头像失败", error);
      get().pushToast("error", "更新知识空间头像失败");
    }
  },

  updateSettings: async (patch) => {
    const current = get().settings;
    const next: AppSettings = {
      ...current,
      ...patch,
      sidebarSections: {
        ...current.sidebarSections,
        ...((patch.sidebarSections as AppSettings["sidebarSections"]) || {}),
      },
    };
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

export function connectConflicts(): () => void {
  return subscribeConflicts((pageId, latest) => useAppStore.getState().setConflict(pageId, latest));
}

let refreshTimer: ReturnType<typeof setTimeout> | null = null;

/** Start the multi-window SSE listener. Views subscribe separately for content edits. */
export function startAppSync(): () => void {
  const stop = subscribeSync((event: DataChangeEvent) => {
    const state = useAppStore.getState();
    state.setSyncState(event.revision);
    const tables = new Set(event.tables.map((change) => change.table));
    if (tables.has("settings")) {
      void loadSettings().then((next) => {
        applyAppearance(next);
        useAppStore.setState({ settings: next });
      });
    }
    if (tables.has("workspaces")) {
      void getWorkspace().then((workspace) => {
        if (workspace) useAppStore.setState({ workspace });
      });
    }
    if (tables.has("pages") || tables.has("contents")) {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(async () => {
        try {
          const latest = useAppStore.getState();
          await latest.refreshPages();
          const after = useAppStore.getState();
          if (after.currentPageId && !after.pages.some((page) => page.id === after.currentPageId)) {
            const fallback = after.pages.find((page) => page.parentId === null) ?? after.pages[0];
            if (fallback) await after.openPage(fallback.id);
            else {
              useAppStore.setState({ currentPageId: null });
              if (typeof window !== "undefined") window.history.replaceState(null, "", "#/");
            }
          }
        } catch (error) {
          console.error("同步页面列表失败", error);
        }
      }, 140);
    }
  });
  return () => {
    stop();
    if (refreshTimer) clearTimeout(refreshTimer);
  };
}