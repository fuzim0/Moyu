import type { Editor } from "@tiptap/core";
import {
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Lightbulb,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Paperclip,
  Pilcrow,
  Quote,
  Table2,
} from "lucide-react";
import type { SlashItem } from "./slashStore";

interface Range {
  from: number;
  to: number;
}

export interface SlashActions {
  insertImage: (editor: Editor, range: Range) => void;
  insertFile: (editor: Editor, range: Range) => void;
  insertPageLink: (editor: Editor, range: Range) => void;
}

export function createSlashItems(actions: SlashActions): SlashItem[] {
  return [
    {
      id: "paragraph",
      label: "正文",
      hint: "普通文本段落",
      group: "基础块",
      keywords: ["text", "paragraph", "p", "正文", "段落"],
      icon: <Pilcrow size={18} />,
      run: (editor: Editor, range: Range) => {
        editor.chain().focus().deleteRange(range).setParagraph().run();
      },
    },
    {
      id: "heading1",
      label: "一级标题",
      hint: "页面大标题",
      group: "基础块",
      keywords: ["h1", "heading", "title", "标题", "一级"],
      icon: <Heading1 size={18} />,
      run: (editor: Editor, range: Range) => {
        editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run();
      },
    },
    {
      id: "heading2",
      label: "二级标题",
      hint: "章节标题",
      group: "基础块",
      keywords: ["h2", "heading", "标题", "二级"],
      icon: <Heading2 size={18} />,
      run: (editor: Editor, range: Range) => {
        editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run();
      },
    },
    {
      id: "heading3",
      label: "三级标题",
      hint: "小节标题",
      group: "基础块",
      keywords: ["h3", "heading", "标题", "三级"],
      icon: <Heading3 size={18} />,
      run: (editor: Editor, range: Range) => {
        editor.chain().focus().deleteRange(range).setHeading({ level: 3 }).run();
      },
    },
    {
      id: "bulletList",
      label: "无序列表",
      hint: "并列的想法",
      group: "基础块",
      keywords: ["bullet", "list", "ul", "列表", "无序"],
      icon: <List size={18} />,
      run: (editor: Editor, range: Range) => {
        editor.chain().focus().deleteRange(range).toggleBulletList().run();
      },
    },
    {
      id: "orderedList",
      label: "有序列表",
      hint: "有顺序的步骤",
      group: "基础块",
      keywords: ["ordered", "list", "ol", "列表", "有序", "编号"],
      icon: <ListOrdered size={18} />,
      run: (editor: Editor, range: Range) => {
        editor.chain().focus().deleteRange(range).toggleOrderedList().run();
      },
    },
    {
      id: "taskList",
      label: "待办事项",
      hint: "可以勾选的任务",
      group: "基础块",
      keywords: ["todo", "task", "check", "待办", "任务", "清单"],
      icon: <ListTodo size={18} />,
      run: (editor: Editor, range: Range) => {
        editor.chain().focus().deleteRange(range).toggleTaskList().run();
      },
    },
    {
      id: "blockquote",
      label: "引用",
      hint: "摘录或强调段落",
      group: "基础块",
      keywords: ["quote", "blockquote", "引用", "摘录"],
      icon: <Quote size={18} />,
      run: (editor: Editor, range: Range) => {
        editor.chain().focus().deleteRange(range).toggleBlockquote().run();
      },
    },
    {
      id: "callout",
      label: "提示块",
      hint: "醒目的信息卡片",
      group: "基础块",
      keywords: ["callout", "tip", "notice", "提示", "高亮块", "注意"],
      icon: <Lightbulb size={18} />,
      run: (editor: Editor, range: Range) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertContent([
            { type: "callout", attrs: { emoji: "💡" }, content: [{ type: "paragraph" }] },
            { type: "paragraph" },
          ])
          .run();
      },
    },
    {
      id: "divider",
      label: "分割线",
      hint: "分隔内容段落",
      group: "基础块",
      keywords: ["divider", "hr", "line", "分割线", "分隔"],
      icon: <Minus size={18} />,
      run: (editor: Editor, range: Range) => {
        editor.chain().focus().deleteRange(range).setHorizontalRule().run();
      },
    },
    {
      id: "image",
      label: "图片",
      hint: "从本地选择图片",
      group: "媒体",
      keywords: ["image", "photo", "picture", "图片", "照片"],
      icon: <ImageIcon size={18} />,
      run: (editor: Editor, range: Range) => actions.insertImage(editor, range),
    },
    {
      id: "file",
      label: "文件附件",
      hint: "任意文件，保存在本地",
      group: "媒体",
      keywords: ["file", "attachment", "文件", "附件"],
      icon: <Paperclip size={18} />,
      run: (editor: Editor, range: Range) => actions.insertFile(editor, range),
    },
    {
      id: "table",
      label: "表格",
      hint: "按行列组织内容",
      group: "高级",
      keywords: ["table", "grid", "表格"],
      icon: <Table2 size={18} />,
      run: (editor: Editor, range: Range) => {
        editor.chain().focus().deleteRange(range).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      },
    },
    {
      id: "codeBlock",
      label: "代码块",
      hint: "等宽字体的代码区域",
      group: "高级",
      keywords: ["code", "pre", "代码", "代码块"],
      icon: <Code2 size={18} />,
      run: (editor: Editor, range: Range) => {
        editor.chain().focus().deleteRange(range).setCodeBlock().run();
      },
    },
    {
      id: "pageLink",
      label: "链接到页面",
      hint: "连接到另一个页面",
      group: "高级",
      keywords: ["page", "link", "wiki", "链接", "页面", "双链"],
      icon: <Link2 size={18} />,
      run: (editor: Editor, range: Range) => actions.insertPageLink(editor, range),
    },
  ];
}
