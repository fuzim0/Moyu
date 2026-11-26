import { AlertTriangle, Loader2, PanelLeft, RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { Sidebar } from "./components/Sidebar";
import { PageView } from "./components/PageView";
import { EmptyWorkspace } from "./components/EmptyWorkspace";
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
  const sidebarCollapsed = useAppStore((state) => state.settings.sidebarCollapsed);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);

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
      } else if (key === "n" && event.shiftKey) {
        event.preventDefault();
        void state.openNewWindow();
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

  if (!booted) {
    return (
      <>
        <BootScreen error={bootError} />
        <Toasts />
      </>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar />
      <div className={`sidebar-scrim${sidebarCollapsed ? " hidden" : ""}`} onClick={toggleSidebar} aria-hidden />
      <main className="main-area">
        {bootError ? (
          <BootScreen error={bootError} />
        ) : (
          <ErrorBoundary key={currentPageId ?? "empty"}>
            {currentPageId ? <PageView pageId={currentPageId} /> : <EmptyWorkspace />}
          </ErrorBoundary>
        )}
      </main>
      <SearchDialog />
      <SettingsDialog />
      <WelcomeDialog />
      <ShortcutsDialog />
      <ConfirmDialog />
      <Toasts />
    </div>
  );
}