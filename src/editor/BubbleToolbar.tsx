import type { Editor } from "@tiptap/core";
import {
  Bold,
  Check,
  ChevronRight,
  Code,
  Highlighter,
  Italic,
  Link2,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { applyBlockType, currentBlockLabel, currentBlockType, BLOCK_DEFINITIONS } from "./blockTypes";

interface BubbleToolbarProps {
  editor: Editor;
}

interface BubblePosition {
  visible: boolean;
  left: number;
  top: number;
  below: boolean;
}

const HIGHLIGHTS = [
  { label: "黄色", color: "var(--hl-yellow)" },
  { label: "绿色", color: "var(--hl-green)" },
  { label: "蓝色", color: "var(--hl-blue)" },
  { label: "粉色", color: "var(--hl-pink)" },
];

function ToolButton({
  title,
  active,
  onRun,
  children,
}: {
  title: string;
  active?: boolean;
  onRun: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={`bubble-button${active ? " active" : ""}`}
      title={title}
      aria-label={title}
      onMouseDown={(event) => {
        event.preventDefault();
        onRun();
      }}
    >
      {children}
    </button>
  );
}

export function BubbleToolbar({ editor }: BubbleToolbarProps) {
  const [position, setPosition] = useState<BubblePosition>({ visible: false, left: 0, top: 0, below: false });
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => {
      const { selection } = editor.state;
      if (selection.empty || !editor.isEditable) {
        setPosition((current) => (current.visible ? { ...current, visible: false } : current));
        setLinkOpen(false);
        setPaletteOpen(false);
        setTypeMenuOpen(false);
        return;
      }
      try {
        const start = editor.view.coordsAtPos(selection.from);
        const end = editor.view.coordsAtPos(selection.to);
        const editorRect = editor.view.dom.getBoundingClientRect();
        const rawLeft = (start.left + end.right) / 2;
        const minLeft = Math.max(120, editorRect.left + 124);
        const maxLeft = Math.min(window.innerWidth - 120, editorRect.right - 124);
        const left = maxLeft > minLeft ? Math.max(minLeft, Math.min(maxLeft, rawLeft)) : (minLeft + maxLeft) / 2;
        const above = Math.min(start.top, end.top) - 12;
        const below = above < 270;
        const top = below ? Math.max(start.bottom, end.bottom) + 12 : above;
        setPosition({ visible: true, left, top: Math.max(12, top), below });
      } catch {
        setPosition((current) => ({ ...current, visible: false }));
      }
    };
    editor.on("selectionUpdate", update);
    editor.on("transaction", update);
    editor.on("blur", () => {
      window.setTimeout(() => {
        if (!barRef.current?.contains(document.activeElement)) {
          setPosition((current) => ({ ...current, visible: false }));
        }
      }, 120);
    });
    window.addEventListener("resize", update);
    return () => {
      editor.off("selectionUpdate", update);
      editor.off("transaction", update);
      window.removeEventListener("resize", update);
    };
  }, [editor]);

  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((value) => value + 1);
    editor.on("transaction", bump);
    return () => {
      editor.off("transaction", bump);
    };
  }, [editor]);

  useEffect(() => {
    if (!position.visible) {
      setLinkOpen(false);
      setPaletteOpen(false);
      setTypeMenuOpen(false);
    }
  }, [position.visible]);

  const block = currentBlockLabel(editor);
  const blockId = currentBlockType(editor);
  const menuSide = position.left + 120 + 316 < window.innerWidth ? "right" : "left";
  const menuAbove = position.top + 440 > window.innerHeight;
  const menuStyle = menuAbove
    ? { bottom: -5, top: "auto" as const, maxHeight: Math.max(180, position.top - 18) }
    : { top: -5, maxHeight: Math.max(180, window.innerHeight - position.top - 18) };

  const openLinkEditor = () => {
    const href = String(editor.getAttributes("link").href ?? "");
    setLinkValue(href);
    setLinkOpen((value) => !value);
    setPaletteOpen(false);
    setTypeMenuOpen(false);
  };

  const applyLink = () => {
    const raw = linkValue.trim();
    if (!raw) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkOpen(false);
      return;
    }
    const href = /^(https?:|mailto:|moyu:|#|\/)/i.test(raw) ? raw : "https://" + raw;
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    setLinkOpen(false);
  };

  const grouped = useMemo(() => {
    const groups = new Map<string, typeof BLOCK_DEFINITIONS>();
    for (const definition of BLOCK_DEFINITIONS) {
      const list = groups.get(definition.group) ?? [];
      list.push(definition);
      groups.set(definition.group, list);
    }
    return [...groups.entries()];
  }, []);

  if (!position.visible) return null;

  return createPortal(
    <div
      className={`bubble-toolbar bubble-toolbar-vertical${position.below ? " below" : ""}`}
      style={{ left: position.left, top: position.top }}
      ref={barRef}
      data-testid="bubble-toolbar"
    >
      <button
        type="button"
        className="bubble-block-trigger"
        title="转换正文块类型"
        aria-expanded={typeMenuOpen}
        onMouseDown={(event) => {
          event.preventDefault();
          setTypeMenuOpen((value) => !value);
          setPaletteOpen(false);
          setLinkOpen(false);
        }}
      >
        <span className="bubble-block-icon">{block.id === "paragraph" ? <span className="bubble-block-t">T</span> : block.icon}</span>
        <span className="bubble-block-label">{block.label}</span>
        <ChevronRight size={14} className="bubble-block-arrow" />
      </button>

      <div className="bubble-separator" />

      <div className="bubble-row">
        <ToolButton title="加粗 (Ctrl+B)" active={editor.isActive("bold")} onRun={() => editor.chain().focus().toggleBold().run()}>
          <Bold size={16} />
        </ToolButton>
        <ToolButton title="斜体 (Ctrl+I)" active={editor.isActive("italic")} onRun={() => editor.chain().focus().toggleItalic().run()}>
          <Italic size={16} />
        </ToolButton>
        <ToolButton title="下划线 (Ctrl+U)" active={editor.isActive("underline")} onRun={() => editor.chain().focus().toggleUnderline().run()}>
          <UnderlineIcon size={16} />
        </ToolButton>
        <ToolButton title="删除线" active={editor.isActive("strike")} onRun={() => editor.chain().focus().toggleStrike().run()}>
          <Strikethrough size={16} />
        </ToolButton>
        <ToolButton
          title="高亮"
          active={editor.isActive("highlight")}
          onRun={() => {
            setPaletteOpen((value) => !value);
            setLinkOpen(false);
            setTypeMenuOpen(false);
          }}
        >
          <Highlighter size={16} />
        </ToolButton>
      </div>

      <div className="bubble-row">
        <ToolButton title="行内代码" active={editor.isActive("code")} onRun={() => editor.chain().focus().toggleCode().run()}>
          <Code size={16} />
        </ToolButton>
        <ToolButton title="普通链接" active={editor.isActive("link")} onRun={openLinkEditor}>
          <Link2 size={16} />
        </ToolButton>
        <ToolButton title="清除格式" onRun={() => editor.chain().focus().unsetAllMarks().run()}>
          <RemoveFormatting size={16} />
        </ToolButton>
      </div>

      <div className="bubble-separator" />

      <div className="bubble-row">
        <ToolButton title="撤销 (Ctrl+Z)" onRun={() => editor.chain().focus().undo().run()}>
          <Undo2 size={16} />
        </ToolButton>
        <ToolButton title="重做 (Ctrl+Shift+Z)" onRun={() => editor.chain().focus().redo().run()}>
          <Redo2 size={16} />
        </ToolButton>
      </div>

      {paletteOpen ? (
        <div className="bubble-popover highlight-palette">
          <span className="palette-label">高亮颜色</span>
          {HIGHLIGHTS.map((item) => (
            <button
              key={item.label}
              type="button"
              className="color-dot"
              style={{ background: item.color }}
              title={item.label}
              onMouseDown={(event) => {
                event.preventDefault();
                editor.chain().focus().toggleHighlight({ color: item.color }).run();
                setPaletteOpen(false);
              }}
            />
          ))}
          <button
            type="button"
            className="button ghost tiny"
            onMouseDown={(event) => {
              event.preventDefault();
              editor.chain().focus().unsetHighlight().run();
              setPaletteOpen(false);
            }}
          >
            清除
          </button>
        </div>
      ) : null}

      {linkOpen ? (
        <div className="bubble-popover link-editor">
          <input
            className="input small"
            placeholder="粘贴链接，或输入网址"
            value={linkValue}
            onChange={(event) => setLinkValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                applyLink();
              }
              if (event.key === "Escape") setLinkOpen(false);
            }}
          />
          <button type="button" className="button primary small" onMouseDown={(event) => { event.preventDefault(); applyLink(); }}>
            应用
          </button>
          {editor.isActive("link") ? (
            <button
              type="button"
              className="button ghost small"
              onMouseDown={(event) => {
                event.preventDefault();
                editor.chain().focus().extendMarkRange("link").unsetLink().run();
                setLinkOpen(false);
              }}
            >
              移除
            </button>
          ) : null}
        </div>
      ) : null}

      {typeMenuOpen ? (
        <div className={`block-type-menu side-${menuSide}`} role="menu" aria-label="正文块类型" style={menuStyle}>
          {grouped.map(([group, definitions]) => (
            <div key={group} className="block-type-group">
              <div className="block-type-group-title">{group}</div>
              {definitions.map((definition) => {
                const active = definition.mode === "convert" && definition.id === blockId;
                return (
                  <button
                    key={definition.id}
                    type="button"
                    className={`block-type-item${active ? " active" : ""}`}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      applyBlockType(editor, definition.id);
                      setTypeMenuOpen(false);
                    }}
                  >
                    <span className="block-type-item-icon">{definition.icon}</span>
                    <span className="block-type-item-text">
                      <span className="block-type-item-label">{definition.label}</span>
                      <span className="block-type-item-hint">
                        {definition.mode === "insert" ? "插入 · " + definition.hint : definition.hint}
                      </span>
                    </span>
                    {active ? <Check size={14} className="block-type-check" /> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}