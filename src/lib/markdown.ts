import type { JSONContent } from "@tiptap/core";

export interface MarkdownResolvers {
  resolveImage?: (src: string, alt: string) => string;
  resolveAttachment?: (attachmentId: string, name: string) => string;
  resolvePageLink?: (pageId: string) => string | null;
}

function escapeInline(text: string): string {
  return text.replace(/([\\`*[\]<>])/g, "\\$1");
}

function applyMarks(text: string, node: JSONContent, resolvers: MarkdownResolvers): string {
  let result = text;
  const marks = node.marks ?? [];
  // Link last so its brackets wrap the already formatted text.
  let link: { href: string } | null = null;
  for (const mark of marks) {
    if (mark.type === "bold") result = `**${result}**`;
    else if (mark.type === "italic") result = `*${result}*`;
    else if (mark.type === "strike") result = `~~${result}~~`;
    else if (mark.type === "code") result = `\`${result}\``;
    else if (mark.type === "highlight") result = `==${result}==`;
    else if (mark.type === "underline") result = `<u>${result}</u>`;
    else if (mark.type === "link" && typeof mark.attrs?.href === "string") {
      let href = mark.attrs.href;
      if (href.startsWith("moyu://page/")) {
        const id = href.slice("moyu://page/".length).split(/[/?#]/)[0];
        const resolved = resolvers.resolvePageLink?.(decodeURIComponent(id));
        if (resolved) href = resolved;
      }
      link = { href };
    }
  }
  if (link) result = `[${result}](${link.href.replace(/\)/g, "%29")})`;
  return result;
}

function inline(nodes: JSONContent[] | undefined, resolvers: MarkdownResolvers): string {
  if (!nodes) return "";
  return nodes
    .map((node) => {
      if (node.type === "text") return applyMarks(escapeInline(node.text ?? ""), node, resolvers);
      if (node.type === "hardBreak") return "  \n";
      if (node.type === "image") {
        const src = String(node.attrs?.src ?? "");
        const alt = String(node.attrs?.alt ?? "图片");
        return `![${alt}](${resolvers.resolveImage?.(src, alt) ?? src})`;
      }
      if (node.type === "attachment") {
        const id = String(node.attrs?.attachmentId ?? "");
        const name = String(node.attrs?.name ?? "附件");
        return `[📎 ${name}](${resolvers.resolveAttachment?.(id, name) ?? `attachment:${id}`})`;
      }
      return inline(node.content, resolvers);
    })
    .join("");
}

function indentBlock(text: string, prefix: string): string {
  return text
    .split("\n")
    .map((line) => (line ? prefix + line : prefix.trimEnd()))
    .join("\n");
}

function renderList(node: JSONContent, resolvers: MarkdownResolvers, depth: number, ordered: boolean): string {
  const items = node.content ?? [];
  return items
    .map((item, index) => {
      const marker = ordered ? `${index + 1}. ` : "- ";
      const children = item.content ?? [];
      const first = children[0];
      const rest = children.slice(1);
      let line = "";
      if (first && first.type === "paragraph") {
        line = marker + inline(first.content, resolvers);
      } else if (first) {
        line = marker + blockToMarkdown(first, resolvers, depth + 1);
      } else {
        line = marker.trimEnd();
      }
      const restText = rest
        .map((child) => blockToMarkdown(child, resolvers, depth + 1))
        .filter(Boolean)
        .map((text) => indentBlock(text, "  "))
        .join("\n");
      return restText ? `${line}\n${restText}` : line;
    })
    .join("\n");
}

function renderTaskList(node: JSONContent, resolvers: MarkdownResolvers): string {
  return (node.content ?? [])
    .map((item) => {
      const checked = Boolean(item.attrs?.checked);
      const paragraph = item.content?.[0];
      return `- [${checked ? "x" : " "}] ${paragraph?.type === "paragraph" ? inline(paragraph.content, resolvers) : ""}`;
    })
    .join("\n");
}

function renderTable(node: JSONContent, resolvers: MarkdownResolvers): string {
  const rows = node.content ?? [];
  if (rows.length === 0) return "";
  const cells = rows.map((row) =>
    (row.content ?? []).map((cell) => inline(cell.content?.[0]?.content ?? cell.content, resolvers).replace(/\|/g, "\\|")),
  );
  const columnCount = Math.max(...cells.map((row) => row.length));
  const normalized = cells.map((row) => [...row, ...Array(Math.max(0, columnCount - row.length)).fill("")]);
  const header = normalized[0];
  const divider = header.map(() => "---");
  const body = normalized.slice(1);
  return [header, divider, ...body].map((row) => `| ${row.join(" | ")} |`).join("\n");
}

function blockToMarkdown(node: JSONContent, resolvers: MarkdownResolvers, depth = 0): string {
  switch (node.type) {
    case "paragraph":
      return inline(node.content, resolvers);
    case "heading": {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1)));
      return `${"#".repeat(level)} ${inline(node.content, resolvers)}`;
    }
    case "bulletList":
      return renderList(node, resolvers, depth, false);
    case "orderedList":
      return renderList(node, resolvers, depth, true);
    case "taskList":
      return renderTaskList(node, resolvers);
    case "listItem": {
      const first = node.content?.[0];
      return first ? blockToMarkdown(first, resolvers, depth) : "";
    }
    case "blockquote": {
      const inner = (node.content ?? []).map((child) => blockToMarkdown(child, resolvers, depth)).join("\n\n");
      return indentBlock(inner, "> ");
    }
    case "callout": {
      const emoji = String(node.attrs?.emoji ?? "💡");
      const inner = (node.content ?? []).map((child) => blockToMarkdown(child, resolvers, depth)).join("\n\n");
      const lines = inner.split("\n");
      if (lines.length > 0) lines[0] = `${emoji} ${lines[0]}`;
      return indentBlock(lines.join("\n"), "> ");
    }
    case "codeBlock": {
      const language = String(node.attrs?.language ?? "");
      const code = (node.content ?? []).map((child) => child.text ?? "").join("");
      const fence = code.includes("```") ? "````" : "```";
      return `${fence}${language}\n${code}\n${fence}`;
    }
    case "horizontalRule":
      return "---";
    case "image": {
      const alt = String(node.attrs?.alt ?? "图片");
      const src = String(node.attrs?.src ?? "");
      return `![${alt}](${resolvers.resolveImage?.(src, alt) ?? src})`;
    }
    case "attachment": {
      const id = String(node.attrs?.attachmentId ?? "");
      const name = String(node.attrs?.name ?? "附件");
      return `[📎 ${name}](${resolvers.resolveAttachment?.(id, name) ?? `attachment:${id}`})`;
    }
    case "table":
      return renderTable(node, resolvers);
    case "tableRow":
      return renderTable({ type: "table", content: [node] }, resolvers);
    case "taskItem":
      return renderTaskList({ type: "taskList", content: [node] }, resolvers);
    default:
      if (node.content) {
        return node.content.map((child) => blockToMarkdown(child, resolvers, depth)).filter(Boolean).join("\n\n");
      }
      return node.text ?? "";
  }
}

export function docToMarkdown(doc: JSONContent | null | undefined, resolvers: MarkdownResolvers = {}): string {
  if (!doc?.content?.length) return "";
  return doc.content
    .map((node) => blockToMarkdown(node, resolvers))
    .filter((block) => block.trim().length > 0)
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function markdownFromPage(title: string, doc: JSONContent | null | undefined, resolvers: MarkdownResolvers = {}): string {
  const body = docToMarkdown(doc, resolvers);
  const firstLine = doc?.content?.[0];
  const hasDuplicateTitle =
    firstLine?.type === "heading" &&
    Number(firstLine.attrs?.level ?? 0) === 1 &&
    inline(firstLine.content, resolvers).trim() === title.trim();
  if (hasDuplicateTitle) return body + "\n";
  return `# ${title || "无标题"}\n\n${body}\n`;
}
