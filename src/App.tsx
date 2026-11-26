import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { Sidebar } from "./components/Sidebar";
import { PageView } from "./components/PageView";
import { EmptyWorkspace } from "./components/EmptyWorkspace";
import { AppTitleBar } from "./components/AppTitleBar";
import { StatusBar } from "./components/StatusBar";
import { SearchDialog } from "./components/SearchDialog";
import { SettingsDialog } from "./components/SettingsDialog";
import { WelcomeDialog } from "./components/WelcomeDialog";
import { ShortcutsDialog } from "./components/ShortcutsDialog";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { Toasts } from "./components/Toasts";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { connectConflicts, connectSaveState, parseHashPageId, startAppSync, useAppStore } from "./state/store";
import { flushAll, hasPendingWrites } from "./data/saveManager";
import { applyAppearance } from "./data/settings";

function BootScreen({ error }: { error?: string | null }) {
  if (error) {
    return (
      <div className="boot-screen">
        <div className="boot-logo">墨</div>
        <div className="boot-error">
          <AlertTriangle size={20} />
          <div>
            <h2>无法打开本地工作空间</h2>
            <p>{error}</p>
            <p className="boot-error-hint">
              浏览器的本地数据库可能被禁用，或存储空间已满。请尝试允许站点存储后重新加载。
            </p>
            <div className="boot-actions">
              <button type="button" className="button primary" onClick={() => window.location.reload()}>
                <RefreshCw size={15} /> 重新加载
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="boot-screen">
      <div className="boot-logo">墨</div>
      <div className="boot-loading">
        <Loader2 size={16} className="spin" />
        <span>正在打开本地工作空间…</span>
      </div>
      <p className="boot-note">所有数据只保存在这台设备上</p>
    </div>
  );
}

export default function App() {
  const booted = useAppStore((state) => state.booted);
  const bootError = useAppStore((state) => state.bootError);
  const boot = useAppStore((state) => state.boot);
  const currentPageId = useAppStore((state) => state.currentPageId);
  const openTabs = useAppStore((state) => state.openTabs);
  const sidebarCollapsed = useAppStore((state) => state.settings.sidebarCollapsed);
  const settings = useAppStore((state) => state.settings);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const [sidebarWidth, setSidebarWidth] = useState(settings.sidebarWidth);
  const draggingRef = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastWidthRef = useRef(settings.sidebarWidth);

  useEffect(() => {
    const disconnectSave = connectSaveState();
    const disconnectConflicts = connectConflicts();
    const stopSync = startAppSync();
    void boot();
    return () => {
      disconnectSave();
      disconnectConflicts();
      stopSync();
    };
  }, [boot]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      const state = useAppStore.getState();
      if (key === "k") {
        event.preventDefault();
        state.openSearch();
      } else if (key === "n" && !event.shiftKey) {
        event.preventDefault();
        void state.createPage(null);
      } else if (key === "s") {
        event.preventDefault();
        void flushAll().then(() => {
          const status = useAppStore.getState().saveState;
          state.pushToast(
            status.status === "error" ? "error" : "success",
            status.status === "error" ? status.error ?? "保存失败，请重试" : "已保存到本地",
          );
        });
      } else if (key === "\\") {
        event.preventDefault();
        state.toggleSidebar();
      } else if (key === ",") {
        event.preventDefault();
        state.openSettings();
      } else if (event.shiftKey && event.code === "Slash") {
        event.preventDefault();
        state.setShortcutsOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const onNavigation = () => {
      const id = parseHashPageId();
      if (id) void useAppStore.getState().openPage(id, { replaceHistory: true, silent: true });
    };
    window.addEventListener("popstate", onNavigation);
    window.addEventListener("hashchange", onNavigation);
    return () => {
      window.removeEventListener("popstate", onNavigation);
      window.removeEventListener("hashchange", onNavigation);
    };
  }, []);

  useEffect(() => {
    const flush = () => {
      if (hasPendingWrites()) void flushAll().catch(() => undefined);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const settings = useAppStore.getState().settings;
      if (settings.theme === "system") applyAppearance(settings);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const maxSidebarWidth = useCallback(() => {
    if (typeof window === "undefined") return 420;
    return Math.min(420, Math.max(220, window.innerWidth - 540));
  }, []);

  const clampSidebarWidth = useCallback(
    (value: number) => Math.max(210, Math.min(maxSidebarWidth(), value)),
    [maxSidebarWidth],
  );

  useEffect(() => {
    if (!draggingRef.current) {
      const next = clampSidebarWidth(settings.sidebarWidth);
      lastWidthRef.current = next;
      setSidebarWidth(next);
    }
  }, [settings.sidebarWidth, clampSidebarWidth]);

  useEffect(() => {
    const onResize = () => {
      setSidebarWidth((current) => {
        const next = clampSidebarWidth(current);
        if (next !== current) {
          lastWidthRef.current = next;
          if (saveTimer.current) clearTimeout(saveTimer.current);
          saveTimer.current = setTimeout(() => void updateSettings({ sidebarWidth: next }), 300);
        }
        return next;
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [clampSidebarWidth, updateSettings]);

  const scheduleWidthSave = (value: number) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void updateSettings({ sidebarWidth: value }), 320);
  };

  const beginResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    draggingRef.current = true;
    const startX = event.clientX;
    const startWidth = sidebarWidth;
    document.body.classList.add("resizing-sidebar");
    const onMove = (moveEvent: PointerEvent) => {
      const next = clampSidebarWidth(startWidth + moveEvent.clientX - startX);
      lastWidthRef.current = next;
      setSidebarWidth(next);
      scheduleWidthSave(next);
    };
    const onUp = () => {
      draggingRef.current = false;
      document.body.classList.remove("resizing-sidebar");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      void updateSettings({ sidebarWidth: lastWidthRef.current });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp, { once: true });
  };

  if (!booted) {
    return (
      <>
        <BootScreen error={bootError} />
        <Toasts />
      </>
    );
  }

  return (
    <div className="app-frame">
      <AppTitleBar />
      <div className="app-shell" style={{ "--sidebar-width": `${sidebarWidth}px` } as CSSProperties}>
        <Sidebar />
        {!sidebarCollapsed ? (
          <div
            className="sidebar-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="调整页面树宽度"
            tabIndex={0}
            onPointerDown={beginResize}
            onDoubleClick={() => {
              setSidebarWidth(272);
              void updateSettings({ sidebarWidth: 272 });
            }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") return;
              event.preventDefault();
              const next =
                event.key === "Home"
                  ? 210
                  : event.key === "End"
                    ? maxSidebarWidth()
                    : clampSidebarWidth(sidebarWidth + (event.key === "ArrowRight" ? 16 : -16));
              lastWidthRef.current = next;
              setSidebarWidth(next);
              scheduleWidthSave(next);
            }}
          />
        ) : null}
        <div className={`sidebar-scrim${sidebarCollapsed ? " hidden" : ""}`} onClick={toggleSidebar} aria-hidden />
        <div className="main-column">
          <main className="main-area">
            {bootError ? (
              <BootScreen error={bootError} />
            ) : openTabs.length > 0 ? (
              openTabs.map((pageId) => (
                <div
                  key={pageId}
                  className={`tab-page-host${pageId === currentPageId ? "" : " is-hidden"}`}
                >
                  <ErrorBoundary>
                    <PageView pageId={pageId} isActive={pageId === currentPageId} />
                  </ErrorBoundary>
                </div>
              ))
            ) : (
              <EmptyWorkspace />
            )}
          </main>
          <StatusBar />
        </div>
      </div>
      <SearchDialog />
      <SettingsDialog />
      <WelcomeDialog />
      <ShortcutsDialog />
      <ConfirmDialog />
      <Toasts />
    </div>
  );
}