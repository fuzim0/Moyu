import {
  ChevronRight,
  Copy,
  Database as DatabaseIcon,
  FilePlus2,
  FileText,
  MoveRight,
  MoreHorizontal,
  Plus,
  Star,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../state/store";
import { getChildren, getDescendantIds, sortPages } from "../lib/tree";
import type { Page } from "../types/models";
import { Menu, MenuItem, MenuSeparator } from "./ui/Menu";
import { PagePicker } from "./PagePicker";

export function PageRow({
  page,
  depth,
  onNavigate,
}: {
  page: Page;
  depth: number;
  onNavigate?: () => void;
}) {
  const pages = useAppStore((state) => state.pages);
  const currentPageId = useAppStore((state) => state.currentPageId);
  const expanded = useAppStore((state) => state.expanded);
  const openPage = useAppStore((state) => state.openPage);
  const toggleExpanded = useAppStore((state) => state.toggleExpanded);
  const patchPage = useAppStore((state) => state.patchPage);
  const createPage = useAppStore((state) => state.createPage);
  const duplicatePage = useAppStore((state) => state.duplicatePage);
  const trashPage = useAppStore((state) => state.trashPage);
  const toggleFavorite = useAppStore((state) => state.toggleFavorite);
  const movePage = useAppStore((state) => state.movePage);
  const requestConfirm = useAppStore((state) => state.requestConfirm);

  const children = getChildren(pages, page.id);
  const isExpanded = expanded.has(page.id);
  const isActive = currentPageId === page.id;
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(page.title);
  const [moveOpen, setMoveOpen] = useState(false);
  const [dropPosition, setDropPosition] = useState<"before" | "inside" | "after" | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftTitle(page.title);
  }, [page.title]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const commitRename = () => {
    setEditing(false);
    if (draftTitle !== page.title) void patchPage(page.id, { title: draftTitle });
  };

  const navigate = () => {
    void openPage(page.id);
    onNavigate?.();
  };

  const descendantCount = getDescendantIds(pages, page.id).length;

  return (
    <div className="tree-node">
      <div
        className={`tree-row${isActive ? " active" : ""}${dragging ? " dragging" : ""}${dropPosition ? ` drop-${dropPosition}` : ""}`}
        style={{ paddingLeft: 6 + depth * 14 }}
        draggable={!editing}
        onDragStart={(event) => {
          event.dataTransfer.setData("text/moyu-page", page.id);
          event.dataTransfer.effectAllowed = "move";
          setDragging(true);
        }}
        onDragEnd={() => {
          setDragging(false);
          setDropPosition(null);
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("text/moyu-page")) return;
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          const ratio = (event.clientY - rect.top) / rect.height;
          setDropPosition(ratio < 0.28 ? "before" : ratio > 0.72 ? "after" : "inside");
        }}
        onDragLeave={() => setDropPosition(null)}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          const draggedId = event.dataTransfer.getData("text/moyu-page");
          const position = dropPosition;
          setDropPosition(null);
          if (!draggedId || draggedId === page.id || !position) return;
          if (position === "inside") {
            void movePage(draggedId, page.id);
            return;
          }
          const siblings = pages
            .filter((item) => item.parentId === page.parentId && item.id !== draggedId)
            .sort(sortPages);
          let index = siblings.findIndex((item) => item.id === page.id);
          if (index < 0) index = siblings.length;
          if (position === "after") index += 1;
          void movePage(draggedId, page.parentId, index);
        }}
      >
        <button
          type="button"
          className={`tree-chevron${children.length === 0 ? " empty" : ""}${isExpanded ? " expanded" : ""}`}
          onClick={(event) => {
            event.stopPropagation();
            if (children.length > 0) toggleExpanded(page.id);
          }}
          tabIndex={children.length === 0 ? -1 : 0}
          aria-label={isExpanded ? "折叠子页面" : "展开子页面"}
        >
          {children.length > 0 ? <ChevronRight size={14} /> : null}
        </button>
        <button type="button" className="tree-main" onClick={navigate}>
          <span className="tree-icon">
            {page.icon ? (
              page.icon
            ) : page.kind === "database" ? (
              <DatabaseIcon size={15} />
            ) : (
              <FileText size={15} />
            )}
          </span>
          {editing ? (
            <input
              ref={inputRef}
              className="tree-rename"
              value={draftTitle}
              onChange={(event) => setDraftTitle(event.target.value)}
              onClick={(event) => event.stopPropagation()}
              onBlur={commitRename}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitRename();
                } else if (event.key === "Escape") {
                  setDraftTitle(page.title);
                  setEditing(false);
                }
              }}
            />
          ) : (
            <span className={`tree-title${page.title ? "" : " untitled"}`}>{page.title || "无标题"}</span>
          )}
          {page.favorite ? <Star size={11} className="tree-star" fill="currentColor" /> : null}
        </button>
        <button
          type="button"
          className="tree-add"
          title={`在「${page.title || "无标题"}」下新建子页面`}
          aria-label="新建子页面"
          onClick={(event) => {
            event.stopPropagation();
            void createPage(page.id);
            onNavigate?.();
          }}
        >
          <Plus size={13} />
        </button>
        <Menu
          align="end"
          className="tree-menu"
          trigger={({ toggle }) => (
            <button
              type="button"
              className="tree-more"
              onClick={(event) => {
                event.stopPropagation();
                toggle();
              }}
              title="页面操作"
            >
              <MoreHorizontal size={14} />
            </button>
          )}
        >
          {(close) => (
            <>
              <MenuItem
                icon={<FilePlus2 size={15} />}
                label="添加子页面"
                onClick={() => {
                  close();
                  void createPage(page.id);
                }}
              />
              <MenuItem
                icon={<FileText size={15} />}
                label="重命名"
                onClick={() => {
                  close();
                  setEditing(true);
                }}
              />
              <MenuItem
                icon={<Star size={15} />}
                label={page.favorite ? "取消收藏" : "收藏页面"}
                onClick={() => {
                  close();
                  void toggleFavorite(page.id);
                }}
              />
              <MenuItem
                icon={<Copy size={15} />}
                label="复制页面"
                onClick={() => {
                  close();
                  void duplicatePage(page.id);
                }}
              />
              <MenuItem
                icon={<MoveRight size={15} />}
                label="移动到…"
                onClick={() => {
                  close();
                  setMoveOpen(true);
                }}
              />
              <MenuSeparator />
              <MenuItem
                icon={<Trash2 size={15} />}
                label="移到回收站"
                danger
                onClick={async () => {
                  close();
                  const confirmed = await requestConfirm({
                    title: "移到回收站？",
                    message:
                      descendantCount > 0
                        ? `「${page.title || "无标题"}」及其 ${descendantCount} 个子页面会被移到回收站，可随时恢复。`
                        : `「${page.title || "无标题"}」会被移到回收站，可随时恢复。`,
                    confirmLabel: "移到回收站",
                    danger: true,
                  });
                  if (confirmed) {
                    await trashPage(page.id);
                    onNavigate?.();
                  }
                }}
              />
            </>
          )}
        </Menu>
      </div>
      {isExpanded && children.length > 0 ? (
        <div className="tree-children">
          {children.map((child) => (
            <PageRow key={child.id} page={child} depth={depth + 1} onNavigate={onNavigate} />
          ))}
        </div>
      ) : null}
      <PagePicker
        open={moveOpen}
        title="移动页面到…"
        excludeIds={[page.id, ...getDescendantIds(pages, page.id)]}
        allowRoot
        rootLabel="移动到根目录"
        onSelect={(target) => {
          setMoveOpen(false);
          void movePage(page.id, target?.id ?? null);
        }}
        onClose={() => setMoveOpen(false)}
      />
    </div>
  );
}