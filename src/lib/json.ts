import type { JSONContent } from "@tiptap/core";

export const EMPTY_DOC: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

export function cloneJSON<T>(value: T): T {
  if (typeof structuredClone === "function") {
    try {
      return structuredClone(value);
    } catch {
      /* fall through */
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Extract plain text from a TipTap document, useful for search and word count. */
export function extractText(doc: JSONContent | null | undefined): string {
  if (!doc) return "";
  const parts: string[] = [];
  const walk = (node: JSONContent): void => {
    if (node.type === "text" && typeof node.text === "string") {
      parts.push(node.text);
      return;
    }
    if (node.type === "hardBreak") {
      parts.push("\n");
      return;
    }
    if (node.type === "image") {
      if (node.attrs?.alt) parts.push(String(node.attrs.alt));
      return;
    }
    if (node.type === "attachment") {
      if (node.attrs?.name) parts.push(String(node.attrs.name));
      return;
    }
    const isBlock = node.type && node.type !== "doc" && node.type !== "text";
    if (node.content) for (const child of node.content) walk(child);
    if (isBlock && node.type !== "listItem") parts.push("\n");
  };
  walk(doc);
  return parts.join("").replace(/\n{3,}/g, "\n\n").trim();
}

export function countWords(text: string): { chars: number; words: number } {
  const compact = text.replace(/\s+/g, "");
  const chinese = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z0-9_]+/g) ?? []).length;
  return { chars: compact.length, words: chinese + latin };
}

export function collectAttachmentIds(doc: JSONContent | null | undefined): string[] {
  const ids = new Set<string>();
  if (!doc) return [];
  const walk = (node: JSONContent): void => {
    if (node.type === "image" && typeof node.attrs?.src === "string") {
      const match = /^attachment:([^?]+)$/.exec(node.attrs.src);
      if (match) ids.add(match[1]);
    }
    if (node.type === "attachment" && typeof node.attrs?.attachmentId === "string") {
      ids.add(node.attrs.attachmentId);
    }
    if (node.content) for (const child of node.content) walk(child);
  };
  walk(doc);
  return [...ids];
}

/** Collect target page ids from moyu://page/<id> links. */
export function collectPageLinkIds(doc: JSONContent | null | undefined): string[] {
  const ids = new Set<string>();
  if (!doc) return [];
  const walk = (node: JSONContent): void => {
    for (const mark of node.marks ?? []) {
      if (mark.type === "link" && typeof mark.attrs?.href === "string") {
        const match = /^moyu:\/\/page\/([^/?#]+)/.exec(mark.attrs.href);
        if (match) ids.add(decodeURIComponent(match[1]));
      }
    }
    if (node.type === "text" && typeof node.text === "string") {
      const matches = node.text.matchAll(/moyu:\/\/page\/([^\s)]+)/g);
      for (const m of matches) ids.add(decodeURIComponent(m[1]));
    }
    if (node.content) for (const child of node.content) walk(child);
  };
  walk(doc);
  return [...ids];
}

export function headingOutline(doc: JSONContent | null | undefined): { level: number; text: string; index: number }[] {
  const result: { level: number; text: string; index: number }[] = [];
  if (!doc?.content) return result;
  let index = 0;
  for (const node of doc.content) {
    if (node.type === "heading") {
      const level = Number(node.attrs?.level ?? 1);
      const text = extractText({ type: "doc", content: [node] }).replace(/\n/g, " ").trim();
      if (text) result.push({ level, text, index: index++ });
    }
  }
  return result;
}
