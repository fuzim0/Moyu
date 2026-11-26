import type { Page } from "../types/models";
import { getPageContent } from "../data/pages";
import { getAttachment } from "../data/attachments";
import { markdownFromPage } from "./markdown";
import { downloadBlob, sanitizeFilename } from "./files";
import { flushAll } from "../data/saveManager";

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("读取附件失败"));
    reader.readAsDataURL(blob);
  });
}

/** Export a single page as a self-contained Markdown file (images embedded). */
export async function exportPageMarkdown(page: Page): Promise<void> {
  await flushAll();
  const content = await getPageContent(page.id);
  const cache = new Map<string, string>();
  const resolveAttachment = async (id: string): Promise<string> => {
    if (cache.has(id)) return cache.get(id)!;
    const attachment = await getAttachment(id);
    if (!attachment) return "";
    const url = await blobToDataUrl(attachment.blob);
    cache.set(id, url);
    return url;
  };

  // Pre-resolve attachments referenced by the document.
  const docText = JSON.stringify(content.doc ?? {});
  const ids = [...docText.matchAll(/attachment:([a-zA-Z0-9_-]+)/g)].map((match) => match[1]);
  const attachmentIds = new Set(ids);
  for (const node of content.doc?.content ?? []) {
    const walk = (item: { type?: string; attrs?: Record<string, unknown>; content?: unknown[] }) => {
      if (item.type === "attachment" && typeof item.attrs?.attachmentId === "string") {
        attachmentIds.add(item.attrs.attachmentId);
      }
      for (const child of (item.content ?? []) as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] }[]) {
        walk(child);
      }
    };
    walk(node as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] });
  }
  const urls = new Map<string, string>();
  for (const id of attachmentIds) {
    const url = await resolveAttachment(id);
    if (url) urls.set(id, url);
  }

  const markdown = markdownFromPage(page.title || "无标题", content.doc, {
    resolveImage: (src) => {
      if (!src.startsWith("attachment:")) return src;
      return urls.get(src.slice("attachment:".length)) ?? src;
    },
    resolveAttachment: (id) => urls.get(id) ?? `attachment:${id}`,
    resolvePageLink: (id) => `moyu://page/${id}`,
  });
  downloadBlob(new Blob([markdown], { type: "text/markdown;charset=utf-8" }), `${sanitizeFilename(page.title || "无标题")}.md`);
}