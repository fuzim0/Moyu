import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Highlight from "@tiptap/extension-highlight";
import { TextStyle } from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import { Table } from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableHeader from "@tiptap/extension-table-header";
import TableCell from "@tiptap/extension-table-cell";
import type { Extensions } from "@tiptap/core";
import { Callout } from "./extensions/Callout";
import { AttachmentNode } from "./extensions/AttachmentNode";
import { AttachmentImage } from "./extensions/AttachmentImage";
import { SlashCommand } from "./extensions/SlashCommand";
import { BlockShortcuts } from "./extensions/BlockShortcuts";
import type { SlashItem } from "./slashStore";

export function createEditorExtensions(slashItems: SlashItem[]): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: {
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
      },
      codeBlock: { HTMLAttributes: { class: "code-block" } },
    }),
    Placeholder.configure({
      placeholder: "输入 / 插入块，或直接开始写作…",
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Highlight.configure({ multicolor: true }),
    TextStyle,
    Color,
    Table.configure({ resizable: false, allowTableNodeSelection: true }),
    TableRow,
    TableHeader,
    TableCell,
    Callout,
    AttachmentNode,
    AttachmentImage,
    SlashCommand.configure({ items: slashItems }),
    BlockShortcuts,
  ];
}