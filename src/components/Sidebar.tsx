import {
  ChevronRight,
  Database as DatabaseIcon,
  FilePlus2,
  HelpCircle,
  Moon,
  PanelLeftClose,
  Plus,
  Search,
  Settings as SettingsIcon,
  Sun,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useAppStore } from "../state/store";
import { getChildren, sortPages } from "../lib/tree";
import { resolveTheme } from "../data/settings";
import { PageRow } from "./PageTreeItem";
import { Menu, MenuItem } from "./ui/Menu";
import { WorkspaceLogoDialog } from "./WorkspaceLogoDialog";
import type { Page } from "../types/models";

function isNarrowScreen(): boolean {
  return typeof window !== "undefined" && window.innerWidth < 860;
}

function SectionHeader({
  title,
  open,
  count,
  onToggle,
}: {
  title: string;
  open: boolean;
  count?: number;
  onToggle: () => void;
}) {
  return (
    <button type="button" className="sidebar-section-title sidebar-section-toggle" onClick={onToggle} aria-expanded={open}>
      <ChevronRight size={13} className={open ? "section-chevron open" : "section-chevron"} />
      <span className="section-title-text">{title}</span>
      {typeof count === "number" && count > 0 ? <span className="section-count">{count}</span> : null}
    </button>
  );
}

export function Sidebar() {
  const workspace = useAppStore((state) => state.workspace);
  const pages = useAppStore((state) => state.pages);
  const settings = useAppStore((state) => state.settings);
  const createPage = useAppStore((state) => state.createPage);
  const createDatabasePage = useAppStore((state) => state.createDatabasePage);
  const openSearch = useAppStore((state) => state.openSearch);
  const openSettings = useAppStore((state) => state.openSettings);
  const setShortcutsOpen = useAppStore((state) => state.setShortcutsOpen);
  const openPage = useAppStore((state) => state.openPage);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const movePage = useAppStore((state) => state.movePage);
  const [logoOpen, setLogoOpen] = useState(false);

  const sections = settings.sidebarSections ?? { favorites: true, recents: true, pages: true };
  const roots = getChildren(pages, null);
  const favorites = pages.filter((page) => page.favorite).sort(sortPages);
  const recents = useMemo(
    () =>
      pages
        .filter((page) => page.visitedAt > 0)
        .sort((a, b) => b.visitedAt - a.visitedAt)
        .slice(0, 5),
    [pages],
  );
  const resolvedTheme = resolveTheme(settings.theme);

  const toggleSection = (key: keyof typeof sections) => {
    void updateSettings({ sidebarSections: { ...sections, [key]: !sections[key] } });
  };

  const navigate = (page: Page) => {
    void openPage(page.id);
    if (isNarrowScreen()) void updateSettings({ sidebarCollapsed: true });
  };

  const afterCreate = () => {
    if (isNarrowScreen()) void updateSettings({ sidebarCollapsed: true });
  };

  return (
    <aside className={`sidebar${settings.sidebarCollapsed ? " collapsed" : ""}`}>
      <div className="sidebar-header">
        <button
          type="button"
          className="workspace-mark"
          title="更换知识空间头像"
          onClick={() => setLogoOpen(true)}
          data-testid="workspace-logo"
        >
          {workspace?.logo ? <img src={workspace.logo} alt="知识空间头像" /> : <span>{workspace?.icon || "🏝️"}</span>}
        </button>
        <button type="button" className="workspace-name" onClick={openSettings} title="打开设置">
          <span>{workspace?.name || "我的知识空间"}</span>
          <span className="workspace-sub">本地工作空间</span>
        </button>
        <button type="button" className="icon-button sidebar-collapse" title="收起侧边栏 (Ctrl+\\)" onClick={toggleSidebar}>
          <PanelLeftClose size={17} />
        </button>
      </div>

      <div className="sidebar-actions">
        <button type="button" className="sidebar-action" onClick={openSearch}>
          <Search size={16} />
          <span>搜索</span>
          <kbd>Ctrl K</kbd>
        </button>
      </div>

      <div className="sidebar-scroll">
        <section className="sidebar-section">
          <SectionHeader
            title="收藏"
            open={sections.favorites}
            count={favorites.length}
            onToggle={() => toggleSection("favorites")}
          />
          {sections.favorites ? (
            favorites.length === 0 ? (
              <div className="section-empty">还没有收藏的页面</div>
            ) : (
              favorites.map((page) => (
                <button type="button" key={page.id} className="simple-page-row" onClick={() => navigate(page)}>
                  <span className="simple-page-icon">{page.icon || "📄"}</span>
                  <span className="simple-page-title">{page.title || "无标题"}</span>
                </button>
              ))
            )
          ) : null}
        </section>

        <section className="sidebar-section">
          <SectionHeader
            title="最近访问"
            open={sections.recents}
            count={recents.length}
            onToggle={() => toggleSection("recents")}
          />
          {sections.recents ? (
            recents.length === 0 ? (
              <div className="section-empty">打开页面后会出现在这里</div>
            ) : (
              recents.map((page) => (
                <button type="button" key={page.id} className="simple-page-row" onClick={() => navigate(page)}>
                  <span className="simple-page-icon">{page.icon || (page.kind === "database" ? "🗂️" : "📄")}</span>
                  <span className="simple-page-title">{page.title || "无标题"}</span>
                </button>
              ))
            )
          ) : null}
        </section>

        <section className="sidebar-section pages-section">
          <SectionHeader
            title="页面"
            open={sections.pages}
            count={roots.length}
            onToggle={() => toggleSection("pages")}
          />
          {sections.pages ? (
            <div
              className="page-tree"
              onDragOver={(event) => {
                if (!event.dataTransfer.types.includes("text/moyu-page")) return;
                event.preventDefault();
              }}
              onDrop={(event) => {
                const draggedId = event.dataTransfer.getData("text/moyu-page");
                if (!draggedId) return;
                event.preventDefault();
                const rootSiblings = pages
                  .filter((page) => page.parentId === null && page.id !== draggedId)
                  .sort(sortPages);
                void movePage(draggedId, null, rootSiblings.length);
              }}
            >
              {roots.length === 0 ? (
                <div className="sidebar-empty">
                  <p>还没有页面</p>
                  <button
                    type="button"
                    className="button ghost small"
                    onClick={() => {
                      void createPage(null);
                      afterCreate();
                    }}
                  >
                    <Plus size={14} /> 新建第一个页面
                  </button>
                </div>
              ) : (
                roots.map((page) => (
                  <PageRow
                    key={page.id}
                    page={page}
                    depth={0}
                    onNavigate={() => {
                      if (isNarrowScreen()) void updateSettings({ sidebarCollapsed: true });
                    }}
                  />
                ))
              )}
            </div>
          ) : null}
        </section>
      </div>

      <div className="sidebar-footer">
        <Menu
          align="start"
          trigger={({ toggle }) => (
            <button type="button" className="sidebar-footer-button" onClick={toggle} title="新建页面或数据库">
              <Plus size={16} />
              <span>新建</span>
            </button>
          )}
        >
          {(close) => (
            <>
              <MenuItem
                icon={<FilePlus2 size={15} />}
                label="新建页面"
                shortcut="Ctrl N"
                onClick={() => {
                  close();
                  void createPage(null);
                  afterCreate();
                }}
              />
              <MenuItem
                icon={<DatabaseIcon size={15} />}
                label="新建数据库"
                onClick={() => {
                  close();
                  void createDatabasePage(null);
                  afterCreate();
                }}
              />
            </>
          )}
        </Menu>
        <button type="button" className="sidebar-footer-button" onClick={openSettings} title="设置">
          <SettingsIcon size={16} />
          <span>设置</span>
        </button>
        <button
          type="button"
          className="sidebar-footer-button icon-only"
          title={resolvedTheme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
          onClick={() => void updateSettings({ theme: resolvedTheme === "dark" ? "light" : "dark" })}
        >
          {resolvedTheme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <button
          type="button"
          className="sidebar-footer-button icon-only"
          title="快捷键"
          onClick={() => setShortcutsOpen(true)}
        >
          <HelpCircle size={16} />
        </button>
      </div>
      <WorkspaceLogoDialog open={logoOpen} onClose={() => setLogoOpen(false)} />
    </aside>
  );
}
