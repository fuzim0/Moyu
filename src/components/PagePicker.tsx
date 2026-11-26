import { Database, FileText, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../state/store";
import { buildChildren } from "../lib/tree";
import type { Page } from "../types/models";
import { Modal } from "./ui/Modal";
import { PageIcon } from "./PageIcon";

interface PagePickerProps {
  open: boolean;
  title?: string;
  excludeIds?: string[];
  allowRoot?: boolean;
  rootLabel?: string;
  onSelect: (page: Page | null) => void;
  onClose: () => void;
}

export function PagePicker({ open, title = "选择页面", excludeIds = [], allowRoot = false, rootLabel = "移动到根目录", onSelect, onClose }: PagePickerProps) {
  const pages = useAppStore((state) => state.pages);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const exclude = new Set(excludeIds);

  const flat = useMemo(() => {
    const children = buildChildren(pages);
    const rows: { page: Page; depth: number }[] = [];
    const walk = (parentId: string | null, depth: number) => {
      for (const child of children.get(parentId) ?? []) {
        rows.push({ page: child, depth });
        walk(child.id, depth + 1);
      }
    };
    walk(null, 0);
    return rows;
  }, [pages]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return flat.filter(({ page }) => {
      if (exclude.has(page.id)) return false;
      if (!q) return true;
      return (page.title || "无标题").toLowerCase().includes(q);
    });
  }, [flat, query, exclude]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(allowRoot ? 0 : 0);
    }
  }, [open, allowRoot]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  const choose = (targetIndex: number) => {
    if (allowRoot && targetIndex === -1) {
      onSelect(null);
      return;
    }
    const item = filtered[targetIndex];
    if (item) onSelect(item.page);
  };

  return (
    <Modal open={open} onClose={onClose} title={title} width={520}>
      <div className="page-picker">
        <div className="search-field">
          <Search size={16} />
          <input
            autoFocus
            className="search-input"
            placeholder="搜索页面…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setIndex((value) => Math.min(filtered.length - 1, value + 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setIndex((value) => Math.max(0, value - 1));
              } else if (event.key === "Enter") {
                event.preventDefault();
                choose(index);
              }
            }}
          />
        </div>
        <div className="page-picker-list" ref={listRef}>
          {allowRoot ? (
            <button
              type="button"
              className={`picker-row root-row${index === -1 ? " active" : ""}`}
              onClick={() => onSelect(null)}
            >
              <span className="picker-icon">⌂</span>
              <span className="picker-title">{rootLabel}</span>
            </button>
          ) : null}
          {filtered.length === 0 ? (
            <div className="picker-empty">没有找到页面</div>
          ) : (
            filtered.map(({ page, depth }, itemIndex) => (
              <button
                type="button"
                key={page.id}
                className={`picker-row${itemIndex === index ? " active" : ""}`}
                style={{ paddingLeft: 12 + Math.min(depth, 6) * 16 }}
                onClick={() => onSelect(page)}
                onMouseEnter={() => setIndex(itemIndex)}
              >
                <PageIcon value={page.icon} size={16} fallback={page.kind === "database" ? <Database size={15} /> : <FileText size={15} />} />
                <span className="picker-title">{page.title || "无标题"}</span>
              </button>
            ))
          )}
        </div>
        <p className="picker-hint">↑ ↓ 选择 · Enter 确认 · Esc 关闭</p>
      </div>
    </Modal>
  );
}