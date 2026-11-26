import type { Editor } from "@tiptap/core";
import { Image as ImageIcon, Link2, Paperclip } from "lucide-react";
import type { SlashItem } from "./slashStore";
import { applyBlockType, insertBlockType, BLOCK_DEFINITIONS } from "./blockTypes";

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
  const blocks: SlashItem[] = BLOCK_DEFINITIONS.map((definition) => ({
    id: definition.id,
    label: definition.label,
    hint: definition.hint,
    group: definition.group,
    keywords: definition.keywords,
    icon: definition.icon,
    run: (editor: Editor, range: Range) => {
      editor.chain().focus().deleteRange(range).run();
      if (definition.mode === "insert") insertBlockType(editor, definition.id);
      else applyBlockType(editor, definition.id);
    },
  }));

  return [
    ...blocks,
    {
      id: "image",
      label: "图片",
      hint: "从本地选择图片",
      group: "媒体",
      keywords: ["image", "photo", "picture", "图片", "照片"],
      icon: <ImageIcon size={17} />,
      run: (editor, range) => actions.insertImage(editor, range),
    },
    {
      id: "file",
      label: "文件附件",
      hint: "任意文件，保存在本地",
      group: "媒体",
      keywords: ["file", "attachment", "文件", "附件"],
      icon: <Paperclip size={17} />,
      run: (editor, range) => actions.insertFile(editor, range),
    },
    {
      id: "pageLink",
      label: "链接到页面",
      hint: "连接到另一个页面",
      group: "高级",
      keywords: ["page", "link", "wiki", "链接", "页面", "双链"],
      icon: <Link2 size={17} />,
      run: (editor, range) => actions.insertPageLink(editor, range),
    },
  ];
}
