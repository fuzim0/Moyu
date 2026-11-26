import type { Editor } from "@tiptap/core";
import {
  ChevronRight,
  Download,
  FilePlus2,
  Link2,
  ListTree,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  Copy,
  Star,
  Trash2,
  MoveRight as MoveIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../state/store";
import { getBreadcrumbs, getDescendantIds } from "../lib/tree";
import { formatRelative } from "../lib/time";
import { EmojiPicker } from "./EmojiPicker";
import { Menu, MenuItem, MenuSeparator } from "./ui/Menu";
import { PagePicker } from "./PagePicker";
import { exportPageMarkdown } from "../lib/pageExport";
import type { Page } from "../types/models";

interface PageHeaderProps {
  page: Page;
  editorRef: React.RefObject<Editor | null>;
  onFocusEditor: () => void;
  autoFocusTitle: boolean;
}

export function PageHeader({ page, editorRef, onFocusEditor, autoFocusTitle }: PageHeaderProps) {
  const pages = useAppStore((state) => state.pages);
  const settings = useAppStore((state) => state.settings);
  const saveState = useAppStore((state) => state.saveState);
  const patchPage = useAppStore((state) => state.patchPage);
  const toggleFavorite = useAppStore((state) => state.toggleFavorite);
  const duplicatePage = useAppStore((state) => state.duplicatePage);
  const trashPage = useAppStore((state) => state.trashPage);
  const requestConfirm = useAppStore((state) => state.requestConfirm);
  const pushToast = useAppStore((state) => state.pushToast);
  const openPage = useAppStore((state) => state.openPage);
  const createPage = useAppStore((state) => state.createPage);
  const movePage = useAppStore((state) => state.movePage);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const setRightPanel = useAppStore((state) => state.setRightPanel);

  const [title, setTitle] = useState(page.title);
  const [description, setDescription] = useState(page.description);
  const [moveOpen, setMoveOpen] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const titleTimer = useRef<number | null>(null);
  const descriptionTimer = useRef<number | null>(null);

  useEffect(() => {
    setTitle(page.title);
    setDescription(page.description);
  }, [page.id, page.title, page.description]);

  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [title]);

  useEffect(() => {
    if (autoFocusTitle && page.title === "") {
      const timer = window.setTimeout(() => {
        titleRef.current?.focus();
        titleRef.current?.setSelectionRange(0, 0);
      }, 120);
      return () => window.clearTimeout(timer);
    }
  }, [autoFocusTitle, page.id, page.title]);

  const commitTitle = (value: string) => {
    if (titleTimer.current) window.clearTimeout(titleTimer.current);
    titleTimer.current = window.setTimeout(() => {
      if (value !== page.title) void patchPage(page.id, { title: value });
    }, 280);
  };

  const commitDescription = (value: string) => {
    if (descriptionTimer.current) window.clearTimeout(descriptionTimer.current);
    descriptionTimer.current = window.setTimeout(() => {
      if (value !== page.description) void patchPage(page.id, { description: value });
    }, 350);
  };

  const breadcrumbs = getBreadcrumbs(pages, page.id);
  const descendantIds = getDescendantIds(pages, page.id);
  const editedAt = saveState.at ?? page.updatedAt;

  return (
    <header className="page-header">
      <div className="page-topbar">
        <div className="topbar-left">
          {settings.sidebarCollapsed ? (
            <button type="button" className="icon-button" title="展开侧边栏" onClick={toggleSidebar}>
              <PanelLeft size={17} />
            </button>
          ) : null}
          <nav className="breadcrumbs" aria-label="页面路径">
            {breadcrumbs.slice(0, -1).map((item) => (
              <span className="crumb-wrap" key={item.id}>
                <button
                  type="button"
                  className="crumb"
                  onClick={() => openPage(item.id)}
                  title={item.title || "无标题"}
                >
                  {item.icon ? <span className="crumb-icon">{item.icon}</span> : null}
                  <span className="crumb-text">{item.title || "无标题"}</span>
                </button>
                <ChevronRight size={12} className="crumb-sep" />
              </span>
            ))}
            <span className="crumb current">{breadcrumbs.at(-1)?.title || "无标题"}</span>
          </nav>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className={`icon-button${page.favorite ? " is-favorite" : ""}`}
            title={page.favorite ? "取消收藏" : "收藏页面"}
            onClick={() => toggleFavorite(page.id)}
          >
            <Star size={17} fill={page.favorite ? "currentColor" : "none"} />
          </button>
          <button
            type="button"
            className={`icon-button${settings.rightPanel === "outline" ? " active" : ""}`}
            title="大纲"
            onClick={() => setRightPanel(settings.rightPanel === "outline" ? null : "outline")}
          >
            <ListTree size={17} />
          </button>
          <button
            type="button"
            className={`icon-button${settings.rightPanel === "backlinks" ? " active" : ""}`}
            title="反向链接"
            onClick={() => setRightPanel(settings.rightPanel === "backlinks" ? null : "backlinks")}
          >
            <PanelRight size={17} />
          </button>
          <Menu
            align="end"
            trigger={({ toggle }) => (
              <button type="button" className="icon-button" title="页面操作" onClick={toggle}>
                <MoreHorizontal size={18} />
              </button>
            )}
          >
            {(close) => (
              <>
                <MenuItem
                  icon={<FilePlus2 size={16} />}
                  label="添加子页面"
                  onClick={() => {
                    close();
                    void createPage(page.id);
                  }}
                />
                <MenuItem
                  icon={<Copy size={16} />}
                  label="复制页面"
                  onClick={() => {
                    close();
                    void duplicatePage(page.id);
                  }}
                />
                <MenuSeparator />
                <MenuItem
                  icon={<Download size={16} />}
                  label="导出为 Markdown"
                  onClick={() => {
                    close();
                    void exportPageMarkdown(page)
                      .then(() => pushToast("success", "Markdown 已导出"))
                      .catch((error) => {
                        console.error(error);
                        pushToast("error", "导出失败，请重试");
                      });
                  }}
                />
                <MenuItem
                  icon={<Link2 size={16} />}
                  label="复制页面链接"
                  onClick={() => {
                    close();
                    const url = `${window.location.origin}${window.location.pathname}#/page/${page.id}`;
                    void navigator.clipboard
                      ?.writeText(url)
                      .then(() => pushToast("success", "页面链接已复制"))
                      .catch(() => pushToast("error", "复制失败"));
                  }}
                />
                <MenuItem
                  icon={<MoveIcon size={16} />}
                  label="移动到…"
                  onClick={() => {
                    close();
                    setMoveOpen(true);
                  }}
                />
                <MenuSeparator />
                <MenuItem
                  icon={<Trash2 size={16} />}
                  label="移到回收站"
                  danger
                  onClick={async () => {
                    close();
                    const count = descendantIds.length;
                    const confirmed = await requestConfirm({
                      title: "移到回收站？",
                      message:
                        count > 0
                          ? `「${page.title || "无标题"}」及其 ${count} 个子页面会被移到回收站，可随时恢复。`
                          : `「${page.title || "无标题"}」会被移到回收站，可随时恢复。`,
                      confirmLabel: "移到回收站",
                      danger: true,
                    });
                    if (confirmed) await trashPage(page.id);
                  }}
                />
              </>
            )}
          </Menu>
        </div>
      </div>

      <div className="page-heading">
        <div className="page-icon-row">
          <EmojiPicker
            value={page.icon}
            onChange={(icon) => void patchPage(page.id, { icon })}
            onRemove={() => void patchPage(page.id, { icon: "" })}
          />
        </div>
        <textarea
          ref={titleRef}
          className="page-title-input"
          value={title}
          rows={1}
          placeholder="无标题"
          spellCheck={false}
          onChange={(event) => {
            setTitle(event.target.value);
            commitTitle(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              if (event.currentTarget.value !== page.title) void patchPage(page.id, { title: event.currentTarget.value });
              onFocusEditor();
            }
            if (event.key === "Escape") {
              setTitle(page.title);
              event.currentTarget.blur();
            }
          }}
          onBlur={(event) => {
            if (titleTimer.current) window.clearTimeout(titleTimer.current);
            if (event.currentTarget.value !== page.title) void patchPage(page.id, { title: event.currentTarget.value });
          }}
        />
        <input
          className="page-description-input"
          value={description}
          placeholder={page.kind === "database" ? "添加数据库说明…" : "添加一段页面描述…"}
          onChange={(event) => {
            setDescription(event.target.value);
            commitDescription(event.target.value);
          }}
          onBlur={(event) => {
            if (descriptionTimer.current) window.clearTimeout(descriptionTimer.current);
            if (event.currentTarget.value !== page.description) void patchPage(page.id, { description: event.currentTarget.value });
          }}
        />
        <div className="page-meta">
          <span>编辑于 {formatRelative(editedAt)}</span>
          {descendantIds.length > 0 ? <span>· {descendantIds.length} 个子页面</span> : null}
          {page.favorite ? <span>· 已收藏</span> : null}
        </div>
      </div>

      <PagePicker
        open={moveOpen}
        title="移动页面到…"
        excludeIds={[page.id, ...descendantIds]}
        allowRoot
        rootLabel="移动到根目录"
        onSelect={(target) => {
          setMoveOpen(false);
          if (target === null) {
            void movePage(page.id, null);
          } else if (target) {
            void movePage(page.id, target.id);
          }
        }}
        onClose={() => setMoveOpen(false)}
      />
    </header>
  );
}