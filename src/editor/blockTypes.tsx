import type { Editor } from "@tiptap/core";
import {
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Lightbulb,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Table2,
} from "lucide-react";
import type { ReactNode } from "react";
import { Selection } from "@tiptap/pm/state";

export type BlockTypeId =
  | "paragraph"
  | "heading1"
  | "heading2"
  | "heading3"
  | "bulletList"
  | "orderedList"
  | "taskList"
  | "blockquote"
  | "callout"
  | "codeBlock"
  | "divider"
  | "table";

export interface BlockDefinition {
  id: BlockTypeId;
  label: string;
  hint: string;
  group: "文本块" | "列表" | "高级";
  keywords: string[];
  icon: ReactNode;
  mode: "convert" | "insert";
}

export const BLOCK_DEFINITIONS: BlockDefinition[] = [
  { id: "paragraph", label: "普通文本", hint: "正文段落", group: "文本块", keywords: ["text", "paragraph", "p", "正文"], icon: <Pilcrow size={17} />, mode: "convert" },
  { id: "heading1", label: "标题 1", hint: "页面大标题", group: "文本块", keywords: ["h1", "heading", "标题1"], icon: <Heading1 size={17} />, mode: "convert" },
  { id: "heading2", label: "标题 2", hint: "章节标题", group: "文本块", keywords: ["h2", "heading", "标题2"], icon: <Heading2 size={17} />, mode: "convert" },
  { id: "heading3", label: "标题 3", hint: "小节标题", group: "文本块", keywords: ["h3", "heading", "标题3"], icon: <Heading3 size={17} />, mode: "convert" },
  { id: "bulletList", label: "项目符号列表", hint: "并列的想法", group: "列表", keywords: ["bullet", "ul", "无序列表"], icon: <List size={17} />, mode: "convert" },
  { id: "orderedList", label: "有序列表", hint: "有顺序的步骤", group: "列表", keywords: ["ordered", "ol", "有序列表"], icon: <ListOrdered size={17} />, mode: "convert" },
  { id: "taskList", label: "待办事项", hint: "可以勾选的任务", group: "列表", keywords: ["todo", "task", "待办"], icon: <CheckSquare size={17} />, mode: "convert" },
  { id: "blockquote", label: "引用", hint: "摘录或强调", group: "文本块", keywords: ["quote", "引用"], icon: <Quote size={17} />, mode: "convert" },
  { id: "callout", label: "提示块", hint: "醒目的信息卡片", group: "文本块", keywords: ["callout", "提示块"], icon: <Lightbulb size={17} />, mode: "convert" },
  { id: "codeBlock", label: "代码块", hint: "等宽字体代码", group: "高级", keywords: ["code", "代码"], icon: <Code2 size={17} />, mode: "convert" },
  { id: "divider", label: "分割线", hint: "分隔内容", group: "高级", keywords: ["divider", "hr", "分割线"], icon: <Minus size={17} />, mode: "insert" },
  { id: "table", label: "表格", hint: "按行列组织内容", group: "高级", keywords: ["table", "表格"], icon: <Table2 size={17} />, mode: "insert" },
];

export function currentBlockType(editor: Editor): BlockTypeId {
  if (editor.isActive("heading", { level: 1 })) return "heading1";
  if (editor.isActive("heading", { level: 2 })) return "heading2";
  if (editor.isActive("heading", { level: 3 })) return "heading3";
  if (editor.isActive("taskList")) return "taskList";
  if (editor.isActive("bulletList")) return "bulletList";
  if (editor.isActive("orderedList")) return "orderedList";
  if (editor.isActive("blockquote")) return "blockquote";
  if (editor.isActive("callout")) return "callout";
  if (editor.isActive("codeBlock")) return "codeBlock";
  if (editor.isActive("table")) return "table";
  if (editor.isActive("horizontalRule")) return "divider";
  return "paragraph";
}

export function currentBlockLabel(editor: Editor): BlockDefinition {
  const id = currentBlockType(editor);
  return BLOCK_DEFINITIONS.find((block) => block.id === id) ?? BLOCK_DEFINITIONS[0];
}

function findTopLevel(editor: Editor): { pos: number; node: any } | null {
  const { $from } = editor.state.selection;
  if ($from.depth < 1) return null;
  return { pos: $from.before(1), node: $from.node(1) };
}

function wrapCallout(editor: Editor): boolean {
  const top = findTopLevel(editor);
  if (!top) return false;
  if (top.node.type.name === "callout") return true;
  const { state } = editor;
  const callout = state.schema.nodes.callout.create({ emoji: "💡" }, top.node);
  if (!callout) return false;
  const tr = state.tr.replaceWith(top.pos, top.pos + top.node.nodeSize, callout);
  tr.setSelection(Selection.near(tr.doc.resolve(top.pos + 2)));
  editor.view.dispatch(tr);
  editor.commands.focus();
  return true;
}

function unwrapCallout(editor: Editor): boolean {
  const top = findTopLevel(editor);
  if (!top || top.node.type.name !== "callout") return false;
  const { state } = editor;
  const tr = state.tr.replaceWith(top.pos, top.pos + top.node.nodeSize, top.node.content);
  tr.setSelection(Selection.near(tr.doc.resolve(Math.min(top.pos + 1, tr.doc.content.size))));
  editor.view.dispatch(tr);
  editor.commands.focus();
  return true;
}

export function insertBlockType(editor: Editor, id: BlockTypeId): boolean {
  if (id === "divider") return editor.chain().focus().setHorizontalRule().run();
  if (id === "table") return editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
  return false;
}

/** Convert the current text block while preserving its text. */
export function applyBlockType(editor: Editor, id: BlockTypeId): boolean {
  if (!editor.isEditable) return false;
  const current = currentBlockType(editor);
  if (current === id) return true;
  if (id === "divider" || id === "table") return insertBlockType(editor, id);

  if (id === "callout") return wrapCallout(editor);
  if (current === "callout") unwrapCallout(editor);

  editor.chain().focus().clearNodes().run();

  switch (id) {
    case "paragraph":
      return true;
    case "heading1":
      return editor.chain().focus().setHeading({ level: 1 }).run();
    case "heading2":
      return editor.chain().focus().setHeading({ level: 2 }).run();
    case "heading3":
      return editor.chain().focus().setHeading({ level: 3 }).run();
    case "bulletList":
      return editor.chain().focus().toggleBulletList().run();
    case "orderedList":
      return editor.chain().focus().toggleOrderedList().run();
    case "taskList":
      return editor.chain().focus().toggleTaskList().run();
    case "blockquote":
      return editor.chain().focus().toggleBlockquote().run();
    case "codeBlock":
      return editor.chain().focus().setCodeBlock().run();
    default:
      return false;
  }
}
