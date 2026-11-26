import { Database, FileText, Loader2, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../state/store";
import { searchPages, getRecentPages, searchDatabaseRecords } from "../data/pages";
import type { Page, SearchHit } from "../types/models";
import { flushAll } from "../data/saveManager";
import { Modal } from "./ui/Modal";

interface RecordHit {
  page: Page;
  title: string;
  databaseId: string;
}

type ResultItem =
  | { kind: "page"; hit: SearchHit }
  | { kind: "record"; hit: RecordHit };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function Highlighted({ text, query }: { text: string; query: string }) {
  const terms = query.trim().split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (terms.length === 0 || !text) return <>{text}</>;
  const regex = new RegExp(`(${terms.join("|")})`, "gi");
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? <mark key={index}>{part}</mark> : <span key={index}>{part}</span>,
      )}
    </>
  );
}

export function SearchDialog() {
  const open = useAppStore((state) => state.searchOpen);
  const closeSearch = useAppStore((state) => state.closeSearch);
  const openPage = useAppStore((state) => state.openPage);
  const workspace = useAppStore((state) => state.workspace);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [recordHits, setRecordHits] = useState<RecordHit[]>([]);
  const [recent, setRecent] = useState<Page[]>([]);
  const [loading, setLoading] = useState(false);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setHits([]);
    setRecordHits([]);
    setIndex(0);
    setLoading(false);
    if (workspace) {
      void getRecentPages(workspace.id, 6).then(setRecent);
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open, workspace]);

  useEffect(() => {
    if (!open || !workspace) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setHits([]);
      setRecordHits([]);
      setLoading(false);
      setIndex(0);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void flushAll()
        .catch(() => undefined)
        .then(() =>
          Promise.all([
            searchPages(workspace.id, trimmed, 30),
            searchDatabaseRecords(workspace.id, trimmed),
          ]),
        )
        .then(([pageHits, records]) => {
          if (cancelled) return;
          setHits(pageHits);
          setRecordHits(records);
          setIndex(0);
        })
        .catch((error) => console.error("搜索失败", error))
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, workspace]);

  const items: ResultItem[] = useMemo(
    () => [
      ...hits.map((hit) => ({ kind: "page" as const, hit })),
      ...recordHits.map((hit) => ({ kind: "record" as const, hit })),
    ],
    [hits, recordHits],
  );

  useEffect(() => {
    const selected = listRef.current?.querySelector<HTMLElement>(`[data-result-index="${index}"]`);
    selected?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const openIndex = (target: number) => {
    const item = items[target];
    if (!item) return;
    const pageId = item.kind === "page" ? item.hit.pageId : item.hit.page.id;
    closeSearch();
    void openPage(pageId);
  };

  const showRecent = query.trim() === "";

  return (
    <Modal open={open} onClose={closeSearch} width={660} className="search-modal" hideClose>
      <div className="search-dialog-head">
        <Search size={18} className="search-dialog-icon" />
        <input
          ref={inputRef}
          className="search-dialog-input"
          placeholder="搜索页面标题、正文或数据库记录…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              const max = showRecent ? Math.max(0, recent.length - 1) : Math.max(0, items.length - 1);
              setIndex((value) => Math.min(max, value + 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setIndex((value) => Math.max(0, value - 1));
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (showRecent) {
                const page = recent[index];
                if (page) {
                  closeSearch();
                  void openPage(page.id);
                }
              } else {
                openIndex(index);
              }
            } else if (event.key === "Escape") {
              closeSearch();
            }
          }}
        />
        {loading ? <Loader2 size={16} className="spin" /> : <kbd className="search-esc">Esc</kbd>}
      </div>
      <div className="search-results" ref={listRef}>
        {showRecent ? (
          <>
            <div className="search-section-label">最近访问</div>
            {recent.length === 0 ? (
              <div className="search-empty">
                <p>还没有访问记录。创建页面后，最近打开的内容会出现在这里。</p>
              </div>
            ) : (
              recent.map((page, recentIndex) => (
                <button
                  type="button"
                  key={page.id}
                  className={`search-result${recentIndex === index ? " active" : ""}`}
                  onMouseEnter={() => setIndex(recentIndex)}
                  onClick={() => {
                    closeSearch();
                    void openPage(page.id);
                  }}
                >
                  <span className="search-result-icon">{page.icon || (page.kind === "database" ? <Database size={16} /> : <FileText size={16} />)}</span>
                  <span className="search-result-main">
                    <span className="search-result-title">{page.title || "无标题"}</span>
                    <span className="search-result-snippet">{page.description || "最近打开"}</span>
                  </span>
                  <span className="search-result-kind">{page.kind === "database" ? "数据库" : "页面"}</span>
                </button>
              ))
            )}
            <div className="search-tips">
              <span>输入关键词开始搜索</span>
              <span>·</span>
              <span>↑ ↓ 选择，Enter 打开</span>
            </div>
          </>
        ) : items.length === 0 && !loading ? (
          <div className="search-empty">
            <Search size={22} />
            <p>没有找到与「{query}」相关的内容。</p>
            <span>试试更短的关键词，或只保留一个词。</span>
          </div>
        ) : (
          <>
            {hits.length > 0 ? <div className="search-section-label">页面</div> : null}
            {hits.map((hit, hitIndex) => (
              <button
                type="button"
                key={`page-${hit.pageId}`}
                data-result-index={hitIndex}
                className={`search-result${index === hitIndex ? " active" : ""}`}
                onMouseEnter={() => setIndex(hitIndex)}
                onClick={() => openIndex(hitIndex)}
              >
                <span className="search-result-icon">{hit.icon || (hit.kind === "database" ? <Database size={16} /> : <FileText size={16} />)}</span>
                <span className="search-result-main">
                  <span className="search-result-title">
                    <Highlighted text={hit.title} query={query} />
                  </span>
                  {hit.snippet ? (
                    <span className="search-result-snippet">
                      <Highlighted text={hit.snippet} query={query} />
                    </span>
                  ) : null}
                </span>
                <span className="search-result-kind">{hit.kind === "database" ? "数据库" : "页面"}</span>
              </button>
            ))}
            {recordHits.length > 0 ? <div className="search-section-label">数据库记录</div> : null}
            {recordHits.map((record, recordIndex) => {
              const flatIndex = hits.length + recordIndex;
              return (
                <button
                  type="button"
                  key={`record-${record.page.id}-${recordIndex}`}
                  data-result-index={flatIndex}
                  className={`search-result${index === flatIndex ? " active" : ""}`}
                  onMouseEnter={() => setIndex(flatIndex)}
                  onClick={() => openIndex(flatIndex)}
                >
                  <span className="search-result-icon">🗂️</span>
                  <span className="search-result-main">
                    <span className="search-result-title">
                      <Highlighted text={record.title} query={query} />
                    </span>
                    <span className="search-result-snippet">位于「{record.page.title || "无标题"}」</span>
                  </span>
                  <span className="search-result-kind">记录</span>
                </button>
              );
            })}
          </>
        )}
      </div>
      <div className="search-dialog-footer">
        <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
        <span><kbd>Enter</kbd> 打开</span>
        <span><kbd>Esc</kbd> 关闭</span>
        <span className="search-footer-right">搜索范围：标题、正文、数据库记录</span>
      </div>
    </Modal>
  );
}