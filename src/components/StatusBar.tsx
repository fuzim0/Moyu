import { useAppStore } from "../state/store";
import { SaveIndicator } from "./SaveIndicator";

export function StatusBar() {
  const currentPageId = useAppStore((state) => state.currentPageId);
  const page = useAppStore((state) => state.pages.find((item) => item.id === currentPageId));
  const stats = useAppStore((state) => (currentPageId ? state.pageStats[currentPageId] : undefined));
  const showWordCount = useAppStore((state) => state.settings.showWordCount);

  return (
    <footer className="status-bar" aria-label="页面状态" data-testid="status-bar">
      <div className="status-bar-left" aria-live="polite">
        {!currentPageId ? (
          <span>未打开页面</span>
        ) : page?.kind === "database" ? (
          <span>数据库视图</span>
        ) : showWordCount ? (
          <span>
            {stats ? stats.words.toLocaleString("zh-CN") : "0"} 字
            <span className="status-dot" aria-hidden>
              ·
            </span>
            {stats ? stats.chars.toLocaleString("zh-CN") : "0"} 字符
          </span>
        ) : null}
      </div>
      <div className="status-bar-right">
        {currentPageId ? <SaveIndicator pageId={currentPageId} compact /> : null}
      </div>
    </footer>
  );
}
