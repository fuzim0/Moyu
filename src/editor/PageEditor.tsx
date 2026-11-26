import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import { AlertTriangle, History, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Page, PageContent } from "../types/models";
import { createEditorExtensions } from "./extensions";
import { createSlashItems, type SlashActions } from "./slashItems";
import { BubbleToolbar } from "./BubbleToolbar";
import { SlashMenu } from "./SlashMenu";
import { BlockHandle } from "./BlockHandle";
import { PagePicker } from "../components/PagePicker";
import { SaveIndicator } from "../components/SaveIndicator";
import { pickFile } from "../lib/files";
import { countWords, headingOutline } from "../lib/json";
import { saveAttachment } from "../data/attachments";
import { discardDraft, flushPage, readDraft, scheduleSave, type Draft } from "../data/saveManager";
import { useAppStore } from "../state/store";

interface PageEditorProps {
  page: Page;
  initialContent: PageContent;
  onEditorReady?: (editor: Editor | null) => void;
  onOutline?: (items: { level: number; text: string; index: number }[]) => void;
}

interface PageLinkRequest {
  from: number;
  to: number;
}

export function PageEditor({ page, initialContent, onEditorReady, onOutline }: PageEditorProps) {
  const spellcheck = useAppStore((state) => state.settings.spellcheck);
  const showWordCount = useAppStore((state) => state.settings.showWordCount);
  const pushToast = useAppStore((state) => state.pushToast);
  const saveState = useAppStore((state) => state.saveState);

  const editorRef = useRef<Editor | null>(null);
  const actionsRef = useRef<SlashActions | null>(null);
  const outlineTimer = useRef<number | null>(null);
  const [stats, setStats] = useState(() => countWords(initialContent.text ?? ""));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pageLinkRequest, setPageLinkRequest] = useState<PageLinkRequest | null>(null);

  const publishOutline = useCallback(
    (doc: JSONContent) => {
      if (outlineTimer.current) window.clearTimeout(outlineTimer.current);
      outlineTimer.current = window.setTimeout(() => {
        onOutline?.(headingOutline(doc));
      }, 400);
    },
    [onOutline],
  );

  const insertImageFiles = useCallback(
    async (files: File[]) => {
      const editor = editorRef.current;
      if (!editor) return;
      const nodes: JSONContent[] = [];
      for (const file of files) {
        if (!file.type.startsWith("image/")) continue;
        if (file.size > 25 * 1024 * 1024) {
          pushToast("warning", `图片「${file.name}」超过 25MB，未插入`);
          continue;
        }
        try {
          const attachment = await saveAttachment(file);
          nodes.push({
            type: "image",
            attrs: { src: `attachment:${attachment.id}`, alt: file.name, title: file.name },
          });
        } catch (error) {
          console.error(error);
          pushToast("error", `图片「${file.name}」保存失败`);
        }
      }
      if (nodes.length > 0) editor.chain().focus().insertContent(nodes).run();
    },
    [pushToast],
  );

  const insertFileAttachments = useCallback(
    async (files: File[]) => {
      const editor = editorRef.current;
      if (!editor) return;
      const nodes: JSONContent[] = [];
      for (const file of files) {
        if (file.size > 50 * 1024 * 1024) {
          pushToast("warning", `文件「${file.name}」超过 50MB，未插入`);
          continue;
        }
        try {
          const attachment = await saveAttachment(file);
          nodes.push({
            type: "attachment",
            attrs: {
              attachmentId: attachment.id,
              name: attachment.name,
              size: attachment.size,
              mime: attachment.mime,
            },
          });
        } catch (error) {
          console.error(error);
          pushToast("error", `文件「${file.name}」保存失败`);
        }
      }
      if (nodes.length > 0) editor.chain().focus().insertContent(nodes).run();
    },
    [pushToast],
  );

  const editor = useEditor({
    extensions: createEditorExtensions(
      createSlashItems({
        insertImage: (editorInstance, range) => {
          void (async () => {
            const files = await pickFile("image/*");
            if (!files[0]) return;
            const file = files[0];
            if (file.size > 25 * 1024 * 1024) {
              pushToast("warning", "图片超过 25MB，未插入");
              return;
            }
            try {
              const attachment = await saveAttachment(file);
              editorInstance
                .chain()
                .focus()
                .deleteRange(range)
                .insertContentAt(range.from, {
                  type: "image",
                  attrs: { src: `attachment:${attachment.id}`, alt: file.name, title: file.name },
                })
                .run();
            } catch (error) {
              console.error(error);
              pushToast("error", "图片保存失败");
            }
          })();
        },
        insertFile: (editorInstance, range) => {
          void (async () => {
            const files = await pickFile("*/*", true);
            if (files.length === 0) return;
            const nodes: JSONContent[] = [];
            for (const file of files) {
              if (file.size > 50 * 1024 * 1024) {
                pushToast("warning", `文件「${file.name}」超过 50MB，未插入`);
                continue;
              }
              try {
                const attachment = await saveAttachment(file);
                nodes.push({
                  type: "attachment",
                  attrs: {
                    attachmentId: attachment.id,
                    name: attachment.name,
                    size: attachment.size,
                    mime: attachment.mime,
                  },
                });
              } catch (error) {
                console.error(error);
                pushToast("error", `文件「${file.name}」保存失败`);
              }
            }
            if (nodes.length > 0) {
              editorInstance
                .chain()
                .focus()
                .deleteRange(range)
                .insertContentAt(range.from, nodes)
                .run();
            }
          })();
        },
        insertPageLink: (_editorInstance, range) => {
          setPageLinkRequest({ from: range.from, to: range.to });
        },
      }),
    ),
    content: initialContent.doc,
    editable: true,
    autofocus: false,
    editorProps: {
      attributes: {
        class: "moyu-prosemirror",
        spellcheck: String(spellcheck),
      },
      handleClick: (view, _pos, event) => {
        const anchor = (event.target as HTMLElement | null)?.closest("a");
        if (!anchor) return false;
        const href = anchor.getAttribute("href") ?? "";
        if (href.startsWith("moyu://page/")) {
          event.preventDefault();
          const id = decodeURIComponent(href.slice("moyu://page/".length).split(/[/?#]/)[0]);
          void useAppStore.getState().openPage(id);
          return true;
        }
        if ((event.metaKey || event.ctrlKey) && /^https?:/i.test(href)) {
          event.preventDefault();
          window.open(href, "_blank", "noopener,noreferrer");
          return true;
        }
        return false;
      },
      handleDrop: (view, event) => {
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (files.length === 0) return false;
        event.preventDefault();
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
        const images = files.filter((file) => file.type.startsWith("image/"));
        const others = files.filter((file) => !file.type.startsWith("image/"));
        void (async () => {
          if (images.length > 0) {
            const nodes: JSONContent[] = [];
            for (const file of images) {
              if (file.size > 25 * 1024 * 1024) {
                pushToast("warning", `图片「${file.name}」超过 25MB，未插入`);
                continue;
              }
              try {
                const attachment = await saveAttachment(file);
                nodes.push({ type: "image", attrs: { src: `attachment:${attachment.id}`, alt: file.name } });
              } catch (error) {
                console.error(error);
                pushToast("error", `图片「${file.name}」保存失败`);
              }
            }
            if (nodes.length > 0 && editorRef.current) {
              const position = coords?.pos ?? editorRef.current.state.selection.from;
              editorRef.current.chain().focus().insertContentAt(position, nodes).run();
            }
          }
          await insertFileAttachments(others);
        })();
        return true;
      },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []);
        if (files.length === 0) return false;
        event.preventDefault();
        void (async () => {
          await insertImageFiles(files.filter((file) => file.type.startsWith("image/")));
          await insertFileAttachments(files.filter((file) => !file.type.startsWith("image/")));
        })();
        return true;
      },
    },
    onCreate: ({ editor: created }) => {
      editorRef.current = created;
      onEditorReady?.(created);
      setStats(countWords(created.getText()));
      publishOutline(created.getJSON());
    },
    onUpdate: ({ editor: updated }) => {
      scheduleSave(page.id, updated.getJSON(), updated.getText());
      setStats(countWords(updated.getText()));
      publishOutline(updated.getJSON());
    },
  });

  useEffect(() => {
    editorRef.current = editor;
    onEditorReady?.(editor);
    return () => {
      onEditorReady?.(null);
    };
  }, [editor, onEditorReady]);

  useEffect(() => {
    if (!editor) return;
    editor.view.dom.setAttribute("spellcheck", String(spellcheck));
    const isE2E = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("e2e");
    if (isE2E) {
      (window as unknown as { __moyuEditor?: Editor }).__moyuEditor = editor;
    }
    return () => {
      if (isE2E && (window as unknown as { __moyuEditor?: Editor }).__moyuEditor === editor) {
        delete (window as unknown as { __moyuEditor?: Editor }).__moyuEditor;
      }
    };
  }, [editor, spellcheck]);

  useEffect(() => {
    const stored = readDraft(page.id);
    if (stored && stored.at > initialContent.updatedAt + 1200) {
      setDraft(stored);
    }
  }, [page.id, initialContent.updatedAt]);

  useEffect(() => {
    if (saveState.status === "saved" && draft) {
      setDraft(null);
    }
  }, [saveState.status, draft]);

  useEffect(() => {
    return () => {
      if (outlineTimer.current) window.clearTimeout(outlineTimer.current);
      void flushPage(page.id).catch(() => undefined);
    };
  }, [page.id]);

  useEffect(() => {
    return () => {
      useSlashStoreClose();
    };
  }, []);

  const restoreDraft = () => {
    if (!editor || !draft) return;
    editor.commands.setContent(draft.doc);
    scheduleSave(page.id, editor.getJSON(), editor.getText());
    discardDraft(page.id);
    setDraft(null);
    pushToast("success", "已恢复未保存的草稿");
    editor.commands.focus("end");
  };

  const discardDraftAndClose = () => {
    discardDraft(page.id);
    setDraft(null);
    pushToast("info", "已丢弃未保存的草稿");
  };

  const pageLinkPicker = (
    <PagePicker
      open={Boolean(pageLinkRequest)}
      title="链接到页面"
      onSelect={(target) => {
        const request = pageLinkRequest;
        setPageLinkRequest(null);
        if (!target || !request || !editor) return;
        editor
          .chain()
          .focus()
          .deleteRange({ from: request.from, to: request.to })
          .insertContentAt(request.from, [
            {
              type: "text",
              text: target.title || "无标题",
              marks: [{ type: "link", attrs: { href: `moyu://page/${target.id}` } }],
            },
            { type: "text", text: " " },
          ])
          .run();
      }}
      onClose={() => setPageLinkRequest(null)}
    />
  );

  if (!editor) {
    return <div className="editor-loading">正在准备编辑器…</div>;
  }

  return (
    <div className="editor-shell" data-page-id={page.id}>
      {draft ? (
        <div className="draft-banner">
          <History size={16} />
          <div className="draft-text">
            <strong>发现未保存的草稿</strong>
            <span>上次编辑可能没有成功写入本地数据库。</span>
          </div>
          <button type="button" className="button primary small" onClick={restoreDraft}>
            恢复草稿
          </button>
          <button type="button" className="button ghost small" onClick={discardDraftAndClose}>
            丢弃
          </button>
        </div>
      ) : null}
      {saveState.status === "error" ? (
        <div className="draft-banner error">
          <AlertTriangle size={16} />
          <div className="draft-text">
            <strong>自动保存失败</strong>
            <span>{saveState.error ?? "请检查浏览器存储空间，然后重试。"}</span>
          </div>
          <button
            type="button"
            className="button primary small"
            onClick={() => {
              void flushPage(page.id).catch(() => undefined);
            }}
          >
            重试保存
          </button>
        </div>
      ) : null}
      <EditorContent editor={editor} />
      <BubbleToolbar editor={editor} />
      <BlockHandle editor={editor} />
      <SlashMenu />
      {pageLinkPicker}
      <div className="editor-status">
        {showWordCount ? (
          <span>
            {stats.words.toLocaleString("zh-CN")} 字 · {stats.chars.toLocaleString("zh-CN")} 字符
          </span>
        ) : (
          <span />
        )}
        <span className="editor-status-right">
          <SaveIndicator pageId={page.id} />
        </span>
      </div>
    </div>
  );
}

function useSlashStoreClose() {
  // Imported lazily to avoid keeping a stale menu when the page unmounts.
  void import("./slashStore").then(({ useSlashStore }) => useSlashStore.getState().close());
}