import {
  ChevronRight,
  PanelLeftClose,
  Plus,
  Search,
  Settings as SettingsIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useAppStore } from "../state/store";
import { getChildren, sortPages } from "../lib/tree";
import { PageRow } from "./PageTreeItem";
import { WorkspaceLogoDialog } from "./WorkspaceLogoDialog";
import { PageIcon } from "./PageIcon";
import type { Page } from "../types/models";

function SectionHeader({
  title,
  open,
  count,
  onToggle,
  onAdd,
  addLabel,
}: {
  title: string;
  open: boolean;
  count?: number;
  onToggle: () => void;
  onAdd?: () => void;
  addLabel?: string;
}) {
  return (
    <div className="sidebar-section-head">
      <button type="button" className="sidebar-section-title sidebar-section-toggle" onClick={onToggle} aria-expanded={open}>
        <ChevronRight size={13} className={open ? "section-chevron open" : "section-chevron"} />
        <span className="section-title-text">{title}</span>
        {typeof count === "number" && count > 0 ? <span className="section-count">{count}</span> : null}
      </button>
      {onAdd ? (
        <button
          type="button"
          className="section-add"
          title={addLabel ?? "新建页面"}
          aria-label={addLabel ?? "新建页面"}
          onClick={onAdd}
        >
          <Plus size={14} />
        </button>
      ) : null}
    </div>
  );
}

const HIDDEN_SEED_ROOTS = new Set(["欢迎来到墨屿", "阅读笔记", "小说创作", "任务清单", "灵感收集"]);

export function Sidebar() {
  const workspace = useAppStore((state) => state.workspace);
  const pages = useAppStore((state) => state.pages);
  const settings = useAppStore((state) => state.settings);
  const createPage = useAppStore((state) => state.createPage);
  const openSearch = useAppStore((state) => state.openSearch);
  const openSettings = useAppStore((state) => state.openSettings);
  const openPage = useAppStore((state) => state.openPage);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const movePage = useAppStore((state) => state.movePage);
  const [logoOpen, setLogoOpen] = useState(false);

  const sections = settings.sidebarSections ?? { favorites: true, recents: true, pages: true };
  const roots = getChildren(pages, null);
  const visibleRoots = roots.filter((page) => !HIDDEN_SEED_ROOTS.has(page.title));
  const favorites = pages.filter((page) => page.favorite && !HIDDEN_SEED_ROOTS.has(page.title)).sort(sortPages);
  const recents = useMemo(
    () =>
      pages
        .filter((page) => page.visitedAt > 0 && !HIDDEN_SEED_ROOTS.has(page.title))
        .sort((a, b) => b.visitedAt - a.visitedAt)
        .slice(0, 5),
    [pages],
  );

  const toggleSection = (key: keyof typeof sections) => {
    void updateSettings({ sidebarSections: { ...sections, [key]: !sections[key] } });
  };

  const navigate = (page: Page) => {
    void openPage(page.id);
  };

  const createRootPage = () => {
    void createPage(null);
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
        <button type="button" className="icon-button sidebar-collapse" title="收起侧边栏 (Ctrl+\)" onClick={toggleSidebar}>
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
                  <span className="simple-page-icon"><PageIcon value={page.icon} size={16} fallback="📄" /></span>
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
                  <span className="simple-page-icon"><PageIcon value={page.icon} size={16} fallback={page.kind === "database" ? "🗂️" : "📄"} /></span>
                  <span className="simple-page-title">{page.title || "无标题"}</span>
                </button>
              ))
            )
          ) : null}
        </section>

        <section className="sidebar-section pages-section">
          <SectionHeader
            title="我的"
            open={sections.pages}
            count={visibleRoots.length}
            onToggle={() => toggleSection("pages")}
            onAdd={createRootPage}
            addLabel="新建页面"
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
              {visibleRoots.length === 0 ? (
                <div className="sidebar-empty">
                  <p>还没有页面</p>
                  <button type="button" className="button ghost small" onClick={createRootPage}>
                    <Plus size={14} /> 新建第一个页面
                  </button>
                </div>
              ) : (
                visibleRoots.map((page) => (
                  <PageRow
                    key={page.id}
                    page={page}
                    depth={0}
                    onNavigate={() => undefined}
                  />
                ))
              )}
            </div>
          ) : null}
        </section>
      </div>

      <div className="sidebar-footer">
        <button type="button" className="sidebar-footer-button" onClick={openSettings} title="设置">
          <SettingsIcon size={16} />
          <span>设置</span>
        </button>
      </div>
      <WorkspaceLogoDialog open={logoOpen} onClose={() => setLogoOpen(false)} />
    </aside>
  );
}