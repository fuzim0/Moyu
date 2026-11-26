import { useEffect, useRef, useState } from "react";

const EMOJIS = [
  "🏝️","📚","✍️","💡","📝","📌","🎯","🧭","🌱","🔥","⭐","✅","🧩","🗂️","📋","📖",
  "✒️","🪶","🧠","🔍","🗺️","🏷️","📅","⏳","🎨","🎵","🌙","☀️","🌊","🏔️","🌿","🍂",
  "🧪","⚙️","💻","⌨️","📷","🎬","🎙️","📮","🔖","🧵","🪴","🕯️","☕","🍵","🥀","🌻",
  "🐚","🪵","🗿","🧱","🛠️","📐","📊","📈","💼","🗒️","📎","🔗","🏛️","🚪","🪞","🧳",
];

interface EmojiPickerProps {
  value: string;
  onChange: (emoji: string) => void;
  onRemove?: () => void;
}

export function EmojiPicker({ value, onChange, onRemove }: EmojiPickerProps) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  return (
    <div className="emoji-picker" ref={ref}>
      <button
        type="button"
        className={`page-icon-button${value ? "" : " empty"}`}
        onClick={() => setOpen((v) => !v)}
        title={value ? "更换页面图标" : "添加页面图标"}
        aria-label="页面图标"
      >
        {value || "＋"}
      </button>
      {open ? (
        <div className="emoji-panel">
          <div className="emoji-grid">
            {EMOJIS.map((emoji) => (
              <button
                type="button"
                key={emoji}
                className={`emoji-option${emoji === value ? " active" : ""}`}
                onClick={() => {
                  onChange(emoji);
                  setOpen(false);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
          <div className="emoji-footer">
            <input
              className="input small"
              placeholder="自定义图标"
              value={custom}
              maxLength={4}
              onChange={(event) => setCustom(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && custom.trim()) {
                  onChange(custom.trim());
                  setCustom("");
                  setOpen(false);
                }
              }}
            />
            {value && onRemove ? (
              <button type="button" className="button ghost small" onClick={() => { onRemove(); setOpen(false); }}>
                移除图标
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
