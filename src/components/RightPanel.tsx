import { ArrowUpRight, Link2, ListTree, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useAppStore } from "../state/store";
import { getBacklinks } from "../data/pages";
import { formatRelative } from "../lib/time";
import type { Page } from "../types/models";
import { PageIcon } from "./PageIcon";

export interface OutlineItem {
  level: number;
  text: string;
  index: number;
}

interface RightPanelProps {
  pageId: string;
  outline: OutlineItem[];
  onJump: (index: number) => void;
}

export function RightPanel({ pageId, outline, onJump }: RightPanelProps) {
  const panel = useAppStore((state) => state.settings.rightPanel);
  const setRightPanel = useAppStore((state) => state.setRightPanel);
  const openPage = useAppStore((state) => state.openPage);
  const saveAt = useAppStore((state) => state.saveState.at);
  const [backlinks, setBacklinks] = useState<Page[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (panel !== "backlinks") return;
    let cancelled = false;
    setLoading(true);
    void getBacklinks(pageId)
      .then((links) => {
        if (!cancelled) setBacklinks(links);
      })
      .catch((error) => console.error("读取反向链接失败", error))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [panel, pageId, saveAt]);

  if (!panel) return null;

  return (
    <aside className="right-panel" aria-label={panel === "outline" ? "页面大纲" : "反向链接"}>
      <div className="right-panel-header">
        <div className="right-panel-tabs">
          <button
            type="button"
            className={`panel-tab${panel === "outline" ? " active" : ""}`}
            onClick={() => setRightPanel("outline")}
          >
            <ListTree size={14} /> 大纲
          </button>
          <button
            type="button"
            className={`panel-tab${panel === "backlinks" ? " active" : ""}`}
            onClick={() => setRightPanel("backlinks")}
          >
            <Link2 size={14} /> 反向链接
            {backlinks.length > 0 ? <span className="panel-count">{backlinks.length}</span> : null}
          </button>
        </div>
        <button type="button" className="icon-button" title="关闭面板" onClick={() => setRightPanel(null)}>
          <X size={15} />
        </button>
      </div>
      <div className="right-panel-body">
        {panel === "outline" ? (
          outline.length === 0 ? (
            <div className="panel-empty">
              <ListTree size={20} />
              <p>添加标题后，这里会生成页面大纲。</p>
            </div>
          ) : (
            <ul className="outline-list">
              {outline.map((item) => (
                <li key={`${item.index}-${item.text}`} style={{ paddingLeft: (item.level - 1) * 12 }}>
                  <button type="button" className="outline-item" onClick={() => onJump(item.index)}>
                    {item.text}
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : loading ? (
          <div className="panel-loading">正在读取…</div>
        ) : backlinks.length === 0 ? (
          <div className="panel-empty">
            <Link2 size={20} />
            <p>还没有页面链接到这里。在编辑器中输入 / 并选择「链接到页面」，就能建立关联。</p>
          </div>
        ) : (
          <ul className="backlink-list">
            {backlinks.map((page) => (
              <li key={page.id}>
                <button type="button" className="backlink-item" onClick={() => openPage(page.id)}>
                  <span className="backlink-icon"><PageIcon value={page.icon} size={16} fallback="📄" /></span>
                  <span className="backlink-main">
                    <span className="backlink-title">{page.title || "无标题"}</span>
                    <span className="backlink-meta">
                      {page.description || `更新于 ${formatRelative(page.updatedAt)}`}
                    </span>
                  </span>
                  <ArrowUpRight size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
