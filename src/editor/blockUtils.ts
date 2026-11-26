import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Selection } from "@tiptap/pm/state";

export interface TopBlock {
  pos: number;
  node: PMNode;
  index: number;
}

export function getTopBlockAt(editor: Editor, pos: number): TopBlock | null {
  const { doc } = editor.state;
  const clamped = Math.max(0, Math.min(pos, doc.content.size));
  const $pos = doc.resolve(clamped);
  for (let depth = $pos.depth; depth >= 1; depth--) {
    if (depth === 1) {
      return { pos: $pos.before(1), node: $pos.node(1), index: $pos.index(0) };
    }
  }
  return null;
}

export function getSelectedTopBlock(editor: Editor): TopBlock | null {
  const { selection } = editor.state;
  return getTopBlockAt(editor, selection.from);
}

export function moveBlock(editor: Editor, block: TopBlock, direction: -1 | 1): boolean {
  const { doc } = editor.state;
  const targetIndex = block.index + direction;
  if (targetIndex < 0 || targetIndex >= doc.childCount) return false;
  const tr = editor.state.tr;
  const size = block.node.nodeSize;
  tr.delete(block.pos, block.pos + size);
  const insertPos = direction < 0 ? block.pos - doc.child(block.index - 1).nodeSize : block.pos + doc.child(block.index + 1).nodeSize;
  tr.insert(insertPos, block.node);
  tr.setSelection(Selection.near(tr.doc.resolve(insertPos + 1)));
  editor.view.dispatch(tr);
  editor.commands.focus();
  return true;
}

export function deleteBlock(editor: Editor, block: TopBlock): boolean {
  const { doc, schema } = editor.state;
  const tr = editor.state.tr;
  if (doc.childCount <= 1) {
    tr.delete(block.pos, block.pos + block.node.nodeSize);
    const paragraph = schema.nodes.paragraph.create();
    tr.insert(tr.doc.content.size, paragraph);
    tr.setSelection(Selection.near(tr.doc.resolve(tr.doc.content.size - 1)));
  } else {
    tr.delete(block.pos, block.pos + block.node.nodeSize);
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(block.pos + 1, tr.doc.content.size))));
  }
  editor.view.dispatch(tr);
  editor.commands.focus();
  return true;
}

export function duplicateBlock(editor: Editor, block: TopBlock): boolean {
  const tr = editor.state.tr;
  const insertPos = block.pos + block.node.nodeSize;
  tr.insert(insertPos, block.node.copy(block.node.content));
  tr.setSelection(Selection.near(tr.doc.resolve(insertPos + 1)));
  editor.view.dispatch(tr);
  editor.commands.focus();
  return true;
}

export function insertParagraphAfter(editor: Editor, block: TopBlock): boolean {
  const { schema } = editor.state;
  const tr = editor.state.tr;
  const insertPos = block.pos + block.node.nodeSize;
  tr.insert(insertPos, schema.nodes.paragraph.create());
  tr.setSelection(Selection.near(tr.doc.resolve(insertPos + 1)));
  editor.view.dispatch(tr);
  editor.commands.focus();
  return true;
}

export function convertBlock(editor: Editor, block: TopBlock, target: "paragraph" | 1 | 2 | 3): boolean {
  const chain = editor.chain().focus().setNodeSelection(block.pos);
  if (target === "paragraph") return chain.setParagraph().run();
  return chain.setHeading({ level: target }).run();
}

export function toggleCheckboxAt(editor: Editor, block: TopBlock): boolean {
  return editor.chain().focus().setNodeSelection(block.pos).run();
}
