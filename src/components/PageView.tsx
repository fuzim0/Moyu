import type { Editor } from "@tiptap/core";
import { FileWarning } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore } from "../state/store";
import { createPage, getPageContent, savePageContent } from "../data/pages";
import type { PageContent } from "../types/models";
import { PageHeader } from "./PageHeader";
import { PageEditor } from "../editor/PageEditor";
import { acceptRemoteContent, hasPendingForPage, setContentVersion } from "../data/saveManager";
import { eventTouches } from "../data/http";
import { subscribeSync } from "../data/syncHub";
import { RightPanel, type OutlineItem } from "./RightPanel";
import { DatabasePage } from "../features/database/DatabasePage";

export function PageView({ pageId, isActive }: { pageId: string; isActive: boolean }) {
  const page = useAppStore((state) => state.pages.find((item) => item.id === pageId));
  const rightPanel = useAppStore((state) => state.settings.rightPanel);
  const setConflict = useAppStore((state) => state.setConflict);
  const pushToast = useAppStore((state) => state.pushToast);
  const [content, setContent] = useState<PageContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const editorRef = useRef<Editor | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
    setOutline([]);
  }, [pageId]);

  useEffect(() => {
    if (!page || page.kind !== "doc") {
      setContent(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void getPageContent(page.id)
      .then((loaded) => {
        if (cancelled) return;
        setContent(loaded);
        setContentVersion(page.id, loaded.version);
        setConflict(page.id, null);
        setLoading(false);
      })
      .catch((error) => {
        console.error("读取页面内容失败", error);
        if (cancelled) return;
        setLoadError(error instanceof Error ? error.message : "读取页面内容失败");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page?.id, page?.kind]);

  useEffect(() => {
    if (!page || !isActive) return;
    document.title = `${page.title || "无标题"} · 墨屿`;
  }, [page?.title, isActive]);

  useEffect(() => {
    if (!page || page.kind !== "doc") return;
    return subscribeSync((event) => {
      if (!eventTouches(event, "contents", page.id)) return;
      if (hasPendingForPage(page.id)) {
        void getPageContent(page.id).then((latest) => {
          setConflict(page.id, latest);
          pushToast("warning", "该页面已在另一个窗口更新，请选择保留哪个版本");
        }).catch((error) => console.error("读取冲突版本失败", error));
        return;
      }
      void getPageContent(page.id).then((latest) => {
        setContent(latest);
        setContentVersion(page.id, latest.version);
        setConflict(page.id, null);
        pushToast("info", "已同步另一个窗口的修改");
      }).catch((error) => console.error("同步页面内容失败", error));
    });
  }, [page?.id, page?.kind, setConflict, pushToast]);

  const handleEditorReady = useCallback((editor: Editor | null) => {
    editorRef.current = editor;
  }, []);

  const handleOutline = useCallback((items: OutlineItem[]) => {
    setOutline(items);
  }, []);

  const focusEditor = useCallback(() => {
    editorRef.current?.commands.focus("start");
  }, []);

  const jumpToHeading = useCallback((index: number) => {
    const dom = editorRef.current?.view.dom;
    if (!dom) return;
    const headings = dom.querySelectorAll("h1, h2, h3");
    headings[index]?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  if (!page) {
    return (
      <div className="page-missing">
        <FileWarning size={30} />
        <h2>页面不存在</h2>
        <p>它可能已被删除，或者仍在回收站中。</p>
      </div>
    );
  }

  return (
    <div className={`page-view${isActive ? "" : " is-hidden"}`} aria-hidden={!isActive}>
      <div className="page-main">
        <div className="page-scroll" ref={scrollRef}>
          <PageHeader
            page={page}
            editorRef={editorRef}
            onFocusEditor={focusEditor}
            autoFocusTitle={!page.title}
            isActive={isActive}
          />
          <div className={`page-body${page.kind === "database" ? " wide" : ""}`}>
            {page.kind === "database" ? (
              <DatabasePage page={page} />
            ) : loading ? (
              <div className="page-loading">
                <div className="skeleton-line w-80" />
                <div className="skeleton-line w-95" />
                <div className="skeleton-line w-70" />
                <div className="skeleton-line w-85" />
              </div>
            ) : loadError ? (
              <div className="page-error">
                <p>页面内容读取失败：{loadError}</p>
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    setLoading(true);
                    setLoadError(null);
                    void getPageContent(page.id).then((loaded) => {
                      setContent(loaded);
                      setContentVersion(page.id, loaded.version);
                      setLoading(false);
                    });
                  }}
                >
                  重试
                </button>
              </div>
            ) : content ? (
              <PageEditor
                key={page.id}
                page={page}
                initialContent={content}
                isActive={isActive}
                onEditorReady={handleEditorReady}
                onOutline={handleOutline}
              />
            ) : null}
          </div>
        </div>
      </div>
      {page.kind === "doc" && rightPanel ? (
        <RightPanel pageId={page.id} outline={outline} onJump={jumpToHeading} />
      ) : null}
    </div>
  );
}