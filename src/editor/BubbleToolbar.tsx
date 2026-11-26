import type { Editor } from "@tiptap/core";
import {
  Bold,
  Code,
  Highlighter,
  Italic,
  Link2,
  RemoveFormatting,
  Strikethrough,
  Underline as UnderlineIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PagePicker } from "../components/PagePicker";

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
  const [pickerOpen, setPickerOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => {
      const { selection } = editor.state;
      if (selection.empty || !editor.isEditable) {
        setPosition((current) => (current.visible ? { ...current, visible: false } : current));
        setLinkOpen(false);
        setPaletteOpen(false);
        return;
      }
      try {
        const start = editor.view.coordsAtPos(selection.from);
        const end = editor.view.coordsAtPos(selection.to);
        const left = Math.max(160, Math.min(window.innerWidth - 160, (start.left + end.right) / 2));
        const above = Math.min(start.top, end.top) - 10;
        const below = above < 54;
        const top = below ? Math.max(start.bottom, end.bottom) + 10 : above;
        setPosition({ visible: true, left, top, below });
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

  // Refresh active states after every transaction.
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
    }
  }, [position.visible]);

  const openLinkEditor = () => {
    const href = String(editor.getAttributes("link").href ?? "");
    setLinkValue(href);
    setLinkOpen((value) => !value);
    setPaletteOpen(false);
  };

  const applyLink = () => {
    const raw = linkValue.trim();
    if (!raw) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkOpen(false);
      return;
    }
    const href = /^(https?:|mailto:|moyu:|#|\/)/i.test(raw) ? raw : `https://${raw}`;
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    setLinkOpen(false);
  };

  if (!position.visible) {
    return pickerOpen ? (
      <PagePicker
        open={pickerOpen}
        title="链接到页面"
        onSelect={(page) => {
          setPickerOpen(false);
          if (!page) return;
          editor
            .chain()
            .focus()
            .extendMarkRange("link")
            .setLink({ href: `moyu://page/${page.id}` })
            .run();
        }}
        onClose={() => setPickerOpen(false)}
      />
    ) : null;
  }

  return createPortal(
    <div
      className={`bubble-toolbar${position.below ? " below" : ""}`}
      style={{ left: position.left, top: position.top }}
      ref={barRef}
    >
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
        <ToolButton title="行内代码" active={editor.isActive("code")} onRun={() => editor.chain().focus().toggleCode().run()}>
          <Code size={16} />
        </ToolButton>
        <span className="bubble-divider" />
        <ToolButton
          title="高亮"
          active={editor.isActive("highlight")}
          onRun={() => {
            setPaletteOpen((value) => !value);
            setLinkOpen(false);
          }}
        >
          <Highlighter size={16} />
        </ToolButton>
        <ToolButton title="链接" active={editor.isActive("link")} onRun={openLinkEditor}>
          <Link2 size={16} />
        </ToolButton>
        <ToolButton
          title="链接到页面"
          onRun={() => {
            setPickerOpen(true);
            setLinkOpen(false);
          }}
        >
          <span className="bubble-text">页</span>
        </ToolButton>
        <span className="bubble-divider" />
        <ToolButton title="清除格式" onRun={() => editor.chain().focus().unsetAllMarks().run()}>
          <RemoveFormatting size={16} />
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
      <PagePicker
        open={pickerOpen}
        title="链接到页面"
        onSelect={(page) => {
          setPickerOpen(false);
          if (!page) return;
          editor
            .chain()
            .focus()
            .extendMarkRange("link")
            .setLink({ href: `moyu://page/${page.id}` })
            .run();
        }}
        onClose={() => setPickerOpen(false)}
      />
    </div>,
    document.body,
  );
}