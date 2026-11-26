import type { Editor } from "@tiptap/core";
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  Highlighter,
  Italic,
  Link2,
  MoreHorizontal,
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
  isActive: boolean;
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

const TEXT_COLORS = [
  { label: "默认", color: null },
  { label: "深绿", color: "var(--accent)" },
  { label: "红色", color: "var(--danger)" },
  { label: "蓝色", color: "#3f6f9f" },
  { label: "褐色", color: "#8a6a3b" },
  { label: "灰色", color: "var(--muted)" },
];

const TOOLBAR_HALF = 148;
const TOOLBAR_HEIGHT_ESTIMATE = 124;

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

export function BubbleToolbar({ editor, isActive }: BubbleToolbarProps) {
  const [position, setPosition] = useState<BubblePosition>({ visible: false, left: 0, top: 0, below: false });
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [textPaletteOpen, setTextPaletteOpen] = useState(false);
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isActive) return;
    setPosition((current) => ({ ...current, visible: false }));
    setLinkOpen(false);
    setPaletteOpen(false);
    setTextPaletteOpen(false);
    setTypeMenuOpen(false);
    setMoreOpen(false);
  }, [isActive]);

  useEffect(() => {
    const update = () => {
      const { selection } = editor.state;
      if (selection.empty || !editor.isEditable) {
        setPosition((current) => (current.visible ? { ...current, visible: false } : current));
        setLinkOpen(false);
        setPaletteOpen(false);
        setTextPaletteOpen(false);
        setTypeMenuOpen(false);
        setMoreOpen(false);
        return;
      }
      try {
        const start = editor.view.coordsAtPos(selection.from);
        const end = editor.view.coordsAtPos(selection.to);
        const editorRect = editor.view.dom.getBoundingClientRect();
        const rawLeft = (start.left + end.right) / 2;
        const minLeft = Math.max(TOOLBAR_HALF + 8, editorRect.left + TOOLBAR_HALF + 8);
        const maxLeft = Math.min(window.innerWidth - TOOLBAR_HALF - 8, editorRect.right - TOOLBAR_HALF - 8);
        const left = maxLeft > minLeft ? Math.max(minLeft, Math.min(maxLeft, rawLeft)) : (minLeft + maxLeft) / 2;
        const above = Math.min(start.top, end.top) - 8;
        const below = above < 56;
        const top = below ? Math.max(start.bottom, end.bottom) + 8 : above;
        setPosition({ visible: true, left, top: Math.max(8, top), below });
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
      setMoreOpen(false);
    }
  }, [position.visible]);

  const block = currentBlockLabel(editor);
  const blockId = currentBlockType(editor);
  const menuSide = position.left + TOOLBAR_HALF + 316 < window.innerWidth ? "right" : "left";
  const menuAbove = position.top + 470 > window.innerHeight;
  const menuStyle = menuAbove
    ? { bottom: "calc(100% + 6px)", top: "auto" as const, maxHeight: Math.max(180, position.top - 18) }
    : { top: "calc(100% + 6px)", maxHeight: Math.max(180, window.innerHeight - position.top - 52) };

  const openLinkEditor = () => {
    const href = String(editor.getAttributes("link").href ?? "");
    setLinkValue(href);
    setLinkOpen((value) => !value);
    setPaletteOpen(false);
    setTextPaletteOpen(false);
    setTypeMenuOpen(false);
    setMoreOpen(false);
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

  if (!isActive || !position.visible) return null;

  return createPortal(
    <div
      className={`bubble-toolbar bubble-toolbar-compact bubble-toolbar-multiline${position.below ? " below" : ""}`}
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
          setTextPaletteOpen(false);
          setLinkOpen(false);
          setMoreOpen(false);
        }}
      >
        <span className="bubble-block-icon">
          {block.id === "paragraph" ? <span className="bubble-block-t">T</span> : block.icon}
        </span>
        <span className="bubble-block-label">{block.label}</span>
        <ChevronDown size={12} className="bubble-block-arrow" />
      </button>

      <ToolButton
        title="文字颜色"
        active={Boolean(editor.getAttributes("textStyle").color)}
        onRun={() => {
          setTextPaletteOpen((value) => !value);
          setPaletteOpen(false);
          setLinkOpen(false);
          setTypeMenuOpen(false);
          setMoreOpen(false);
        }}
      >
        <span className="bubble-color-a">A</span>
      </ToolButton>
      <ToolButton title="加粗 (Ctrl+B)" active={editor.isActive("bold")} onRun={() => editor.chain().focus().toggleBold().run()}>
        <Bold size={15} />
      </ToolButton>
      <ToolButton title="斜体 (Ctrl+I)" active={editor.isActive("italic")} onRun={() => editor.chain().focus().toggleItalic().run()}>
        <Italic size={15} />
      </ToolButton>
      <ToolButton title="下划线 (Ctrl+U)" active={editor.isActive("underline")} onRun={() => editor.chain().focus().toggleUnderline().run()}>
        <UnderlineIcon size={15} />
      </ToolButton>
      <ToolButton title="清除格式" onRun={() => editor.chain().focus().unsetAllMarks().run()}>
        <span className="bubble-clear-format">Tx</span>
      </ToolButton>

      <ToolButton title="普通链接" active={editor.isActive("link")} onRun={openLinkEditor}>
        <Link2 size={15} />
      </ToolButton>
      <ToolButton title="删除线" active={editor.isActive("strike")} onRun={() => editor.chain().focus().toggleStrike().run()}>
        <Strikethrough size={15} />
      </ToolButton>
      <ToolButton title="行内代码" active={editor.isActive("code")} onRun={() => editor.chain().focus().toggleCode().run()}>
        <Code size={15} />
      </ToolButton>
      <ToolButton
        title="高亮"
        active={editor.isActive("highlight")}
        onRun={() => {
          setPaletteOpen((value) => !value);
          setTextPaletteOpen(false);
          setLinkOpen(false);
          setTypeMenuOpen(false);
          setMoreOpen(false);
        }}
      >
        <Highlighter size={15} />
      </ToolButton>
      <ToolButton
        title="更多格式"
        active={moreOpen}
        onRun={() => {
          setMoreOpen((value) => !value);
          setPaletteOpen(false);
          setTextPaletteOpen(false);
          setLinkOpen(false);
          setTypeMenuOpen(false);
        }}
      >
        <MoreHorizontal size={16} />
      </ToolButton>

      {moreOpen ? (
        <div className={`bubble-popover bubble-more-panel${position.top > window.innerHeight * 0.6 ? " above" : ""}`} style={position.left < window.innerWidth / 2 ? { left: 0, right: "auto" } : undefined}>
          <button
            type="button"
            className="bubble-more-block"
            onMouseDown={(event) => {
              event.preventDefault();
              setTypeMenuOpen(true);
              setMoreOpen(false);
            }}
          >
            <span className="bubble-more-block-icon">
              {block.id === "paragraph" ? <span className="bubble-block-t">T</span> : block.icon}
            </span>
            <span>{block.label}</span>
            <ChevronDown size={13} className="bubble-more-block-arrow" />
          </button>
          <div className="bubble-more-rule" />
          <div className="bubble-more-section">
            <div className="bubble-more-label">文字颜色</div>
            <div className="bubble-color-row">
              {TEXT_COLORS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  className={`bubble-color-choice${item.color ? "" : " is-default"}`}
                  style={item.color ? { color: item.color } : undefined}
                  title={item.label}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    if (item.color) editor.chain().focus().setColor(item.color).run();
                    else editor.chain().focus().unsetColor().run();
                    setMoreOpen(false);
                  }}
                >
                  <span
                    className="bubble-color-swatch"
                    style={item.color ? { background: item.color } : undefined}
                  >
                    A
                  </span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="bubble-more-rule" />
          <div className="bubble-more-section">
            <div className="bubble-more-label">格式</div>
            <div className="bubble-more-actions">
              <button type="button" className={`bubble-more-action${editor.isActive("bold") ? " active" : ""}`} onMouseDown={(event) => { event.preventDefault(); editor.chain().focus().toggleBold().run(); }}>
                <Bold size={15} /><span>加粗</span>
              </button>
              <button type="button" className={`bubble-more-action${editor.isActive("italic") ? " active" : ""}`} onMouseDown={(event) => { event.preventDefault(); editor.chain().focus().toggleItalic().run(); }}>
                <Italic size={15} /><span>斜体</span>
              </button>
              <button type="button" className={`bubble-more-action${editor.isActive("underline") ? " active" : ""}`} onMouseDown={(event) => { event.preventDefault(); editor.chain().focus().toggleUnderline().run(); }}>
                <UnderlineIcon size={15} /><span>下划线</span>
              </button>
              <button type="button" className={`bubble-more-action${editor.isActive("strike") ? " active" : ""}`} onMouseDown={(event) => { event.preventDefault(); editor.chain().focus().toggleStrike().run(); }}>
                <Strikethrough size={15} /><span>删除线</span>
              </button>
              <button type="button" className={`bubble-more-action${editor.isActive("highlight") ? " active" : ""}`} onMouseDown={(event) => { event.preventDefault(); setPaletteOpen(true); setMoreOpen(false); }}>
                <Highlighter size={15} /><span>高亮</span>
              </button>
              <button type="button" className={`bubble-more-action${editor.isActive("code") ? " active" : ""}`} onMouseDown={(event) => { event.preventDefault(); editor.chain().focus().toggleCode().run(); }}>
                <Code size={15} /><span>行内代码</span>
              </button>
              <button type="button" className="bubble-more-action" onMouseDown={(event) => { event.preventDefault(); openLinkEditor(); }}>
                <Link2 size={15} /><span>链接</span>
              </button>
              <button type="button" className="bubble-more-action" onMouseDown={(event) => { event.preventDefault(); editor.chain().focus().unsetAllMarks().run(); setMoreOpen(false); }}>
                <RemoveFormatting size={15} /><span>清除格式</span>
              </button>
            </div>
          </div>
          <div className="bubble-more-rule" />
          <div className="bubble-more-section">
            <div className="bubble-more-label">历史</div>
            <div className="bubble-more-actions compact">
              <button type="button" className="bubble-more-action" onMouseDown={(event) => { event.preventDefault(); editor.chain().focus().undo().run(); }}>
                <Undo2 size={15} /><span>撤销</span>
              </button>
              <button type="button" className="bubble-more-action" onMouseDown={(event) => { event.preventDefault(); editor.chain().focus().redo().run(); }}>
                <Redo2 size={15} /><span>重做</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {textPaletteOpen ? (
        <div className="bubble-popover text-color-palette">
          <span className="palette-label">文字颜色</span>
          {TEXT_COLORS.map((item) => (
            <button
              key={item.label}
              type="button"
              className={`color-dot${item.color ? "" : " is-default"}`}
              style={item.color ? { background: item.color } : undefined}
              title={item.label}
              onMouseDown={(event) => {
                event.preventDefault();
                if (item.color) editor.chain().focus().setColor(item.color).run();
                else editor.chain().focus().unsetColor().run();
                setTextPaletteOpen(false);
              }}
            />
          ))}
        </div>
      ) : null}

      {paletteOpen ? (
        <div className="bubble-popover highlight-palette">
          <span className="palette-label">高亮</span>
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
