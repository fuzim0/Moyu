import { createEditorExtensions } from "../editor/extensions";
import { markdownToDoc } from "../lib/markdownImport";
import { extractText } from "../lib/json";
import { createPage, savePageContent } from "./pages";
import type { Page } from "../types/models";

export async function importMarkdownFiles(
  files: File[],
  workspaceId: string,
  parentId: string | null = null,
): Promise<Page[]> {
  const extensions = createEditorExtensions([]);
  const created: Page[] = [];
  for (const file of files) {
    const markdown = await file.text();
    const doc = await markdownToDoc(markdown, extensions);
    // Remove a leading H1 that only repeats the filename, avoiding duplicate titles.
    const baseName = file.name.replace(/\.(md|markdown)$/i, "").trim() || "导入的笔记";
    if (doc.content?.length && doc.content[0].type === "heading" && Number(doc.content[0].attrs?.level) === 1) {
      const headingText = extractText({ type: "doc", content: [doc.content[0]] }).trim();
      if (headingText === baseName) doc.content.shift();
    }
    const page = await createPage({ workspaceId, parentId, title: baseName });
    await savePageContent(page.id, doc, extractText(doc));
    created.push(page);
  }
  return created;
}
