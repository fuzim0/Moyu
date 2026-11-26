import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { useCallback } from "react";

const EMOJIS = ["💡", "📌", "⚠️", "📚", "✅", "🎯", "🧭", "🌱", "🔖"];

export function CalloutView({ node, updateAttributes }: NodeViewProps) {
  const emoji = String(node.attrs.emoji ?? "💡");
  const next = useCallback(() => {
    const index = EMOJIS.indexOf(emoji);
    updateAttributes({ emoji: EMOJIS[(index + 1) % EMOJIS.length] });
  }, [emoji, updateAttributes]);

  return (
    <NodeViewWrapper className="callout" data-callout="" data-emoji={emoji}>
      <button
        type="button"
        className="callout-emoji"
        contentEditable={false}
        title="点击切换图标"
        onClick={next}
      >
        {emoji}
      </button>
      <NodeViewContent className="callout-content" />
    </NodeViewWrapper>
  );
}
