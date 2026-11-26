import type { Editor } from "@tiptap/core";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2, Type, MoreVertical } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "../components/ui/Menu";
import {
  convertBlock,
  deleteBlock,
  duplicateBlock,
  getTopBlockAt,
  insertParagraphAfter,
  moveBlock,
  type TopBlock,
} from "./blockUtils";

interface HandleState {
  top: number;
  block: TopBlock;
}

export function BlockHandle({ editor }: { editor: Editor }) {
  const [state, setState] = useState<HandleState | null>(null);
  const hideTimer = useRef<number | null>(null);
  const shellRef = useRef<HTMLElement | null>(null);

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setState(null), 220);
  }, []);

  const cancelHide = useCallback(() => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = null;
  }, []);

  useEffect(() => {
    const dom = editor.view.dom;
    shellRef.current = dom.closest(".editor-shell") as HTMLElement | null;

    const onMove = (event: MouseEvent) => {
      cancelHide();
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest(".block-handle")) return;
      const blockEl = target.closest(
        "p, h1, h2, h3, li, blockquote, pre, table, figure, div[data-callout], div[data-attachment]",
      ) as HTMLElement | null;
      if (!blockEl || !dom.contains(blockEl)) {
        scheduleHide();
        return;
      }
      try {
        const pos = editor.view.posAtDOM(blockEl, 0);
        const block = getTopBlockAt(editor, pos);
        if (!block) return;
        const nodeDom = editor.view.nodeDOM(block.pos) as HTMLElement | null;
        const shell = shellRef.current ?? dom;
        if (!nodeDom) return;
        const rect = nodeDom.getBoundingClientRect();
        const shellRect = shell.getBoundingClientRect();
        setState({ top: rect.top - shellRect.top + 2, block });
      } catch {
        scheduleHide();
      }
    };

    dom.addEventListener("mousemove", onMove);
    dom.addEventListener("mouseleave", scheduleHide);
    return () => {
      dom.removeEventListener("mousemove", onMove);
      dom.removeEventListener("mouseleave", scheduleHide);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, [editor, cancelHide, scheduleHide]);

  if (!state) return null;

  return (
    <div
      className="block-handle"
      style={{ top: state.top }}
      onMouseEnter={cancelHide}
      onMouseLeave={scheduleHide}
      data-editor-ui="true"
    >
      <button
        type="button"
        className="handle-button"
        title="在下方添加块"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          insertParagraphAfter(editor, state.block);
          setState(null);
        }}
      >
        <Plus size={15} />
      </button>
      <Menu
        align="start"
        trigger={({ toggle }) => (
          <button
            type="button"
            className="handle-button"
            title="块操作"
            onMouseDown={(event) => event.preventDefault()}
            onClick={toggle}
          >
            <MoreVertical size={15} />
          </button>
        )}
      >
        {(close) => (
          <>
            <MenuLabel>块操作</MenuLabel>
            <MenuItem
              icon={<ArrowUp size={15} />}
              label="上移"
              shortcut="Alt Shift ↑"
              onClick={() => {
                moveBlock(editor, state.block, -1);
                close();
                setState(null);
              }}
            />
            <MenuItem
              icon={<ArrowDown size={15} />}
              label="下移"
              shortcut="Alt Shift ↓"
              onClick={() => {
                moveBlock(editor, state.block, 1);
                close();
                setState(null);
              }}
            />
            <MenuItem
              icon={<Copy size={15} />}
              label="复制块"
              onClick={() => {
                duplicateBlock(editor, state.block);
                close();
                setState(null);
              }}
            />
            <MenuItem
              icon={<Plus size={15} />}
              label="在下方添加段落"
              onClick={() => {
                insertParagraphAfter(editor, state.block);
                close();
                setState(null);
              }}
            />
            <MenuSeparator />
            <MenuLabel>转换为</MenuLabel>
            <MenuItem
              icon={<Type size={15} />}
              label="正文"
              onClick={() => {
                convertBlock(editor, state.block, "paragraph");
                close();
                setState(null);
              }}
            />
            <MenuItem
              label="一级标题"
              onClick={() => {
                convertBlock(editor, state.block, 1);
                close();
                setState(null);
              }}
            />
            <MenuItem
              label="二级标题"
              onClick={() => {
                convertBlock(editor, state.block, 2);
                close();
                setState(null);
              }}
            />
            <MenuItem
              label="三级标题"
              onClick={() => {
                convertBlock(editor, state.block, 3);
                close();
                setState(null);
              }}
            />
            <MenuSeparator />
            <MenuItem
              icon={<Trash2 size={15} />}
              label="删除块"
              danger
              onClick={() => {
                deleteBlock(editor, state.block);
                close();
                setState(null);
              }}
            />
          </>
        )}
      </Menu>
    </div>
  );
}
