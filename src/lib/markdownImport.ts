import { generateJSON } from "@tiptap/html";
import { marked } from "marked";
import type { JSONContent } from "@tiptap/core";
import type { Extensions } from "@tiptap/core";

export async function markdownToDoc(markdown: string, extensions: Extensions): Promise<JSONContent> {
  const html = await marked.parse(markdown, { gfm: true, breaks: false });
  const doc = generateJSON(html, extensions) as JSONContent;
  if (!doc.content || doc.content.length === 0) {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }
  return doc;
}
