import { FileText, Plus, Table2, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useAppStore } from "../state/store";

export function PageTabs() {
  const pages = useAppStore((state) => state.pages);
  const openTabs = useAppStore((state) => state.openTabs);
  const currentPageId = useAppStore((state) => state.currentPageId);
  const openPage = useAppStore((state) => state.openPage);
  const closeTab = useAppStore((state) => state.closeTab);
  const createPage = useAppStore((state) => state.createPage);
  const scrollRef = useRef<HTMLDivElement>(null);

  const tabs = openTabs
    .map((id) => pages.find((page) => page.id === id))
    .filter((page): page is NonNullable<typeof page> => Boolean(page));

  useEffect(() => {
    const active = scrollRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    active?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [currentPageId, tabs.length]);

  return (
    <div className="page-tabs" role="tablist" aria-label="已打开的页面">
      <div className="page-tabs-scroll" ref={scrollRef}>
        {tabs.length === 0 ? (
          <span className="page-tabs-empty">未打开页面</span>
        ) : (
          tabs.map((page) => {
            const active = page.id === currentPageId;
            return (
              <div
                key={page.id}
                className={`page-tab${active ? " active" : ""}`}
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                title={page.title || "无标题"}
                data-page-id={page.id}
                onClick={() => void openPage(page.id)}
                onAuxClick={(event) => {
                  if (event.button === 1) {
                    event.preventDefault();
                    void closeTab(page.id);
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    void openPage(page.id);
                  }
                }}
              >
                <span className="page-tab-icon" aria-hidden>
                  {page.icon ? (
                    page.icon
                  ) : page.kind === "database" ? (
                    <Table2 size={13} />
                  ) : (
                    <FileText size={13} />
                  )}
                </span>
                <span className="page-tab-title">{page.title || "无标题"}</span>
                <button
                  type="button"
                  className="page-tab-close"
                  title="关闭标签（不会删除页面）"
                  aria-label={`关闭「${page.title || "无标题"}」标签`}
                  onClick={(event) => {
                    event.stopPropagation();
                    void closeTab(page.id);
                  }}
                >
                  <X size={12} />
                </button>
              </div>
            );
          })
        )}
      </div>
      <button
        type="button"
        className="page-tab-new"
        title="新建页面 (Ctrl+N)"
        aria-label="新建页面"
        onClick={() => void createPage(null)}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}
