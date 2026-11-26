import { Extension } from "@tiptap/core";
import { getSelectedTopBlock, moveBlock } from "../blockUtils";

export const BlockShortcuts = Extension.create({
  name: "blockShortcuts",

  addKeyboardShortcuts() {
    return {
      "Alt-Shift-ArrowUp": () => {
        const block = getSelectedTopBlock(this.editor);
        return block ? moveBlock(this.editor, block, -1) : false;
      },
      "Alt-Shift-ArrowDown": () => {
        const block = getSelectedTopBlock(this.editor);
        return block ? moveBlock(this.editor, block, 1) : false;
      },
      "Mod-Alt-1": () => this.editor.chain().focus().toggleHeading({ level: 1 }).run(),
      "Mod-Alt-2": () => this.editor.chain().focus().toggleHeading({ level: 2 }).run(),
      "Mod-Alt-3": () => this.editor.chain().focus().toggleHeading({ level: 3 }).run(),
      "Mod-Alt-0": () => this.editor.chain().focus().setParagraph().run(),
      "Mod-Shift-7": () => this.editor.chain().focus().toggleOrderedList().run(),
      "Mod-Shift-8": () => this.editor.chain().focus().toggleBulletList().run(),
      "Mod-Shift-9": () => this.editor.chain().focus().toggleTaskList().run(),
    };
  },
});
