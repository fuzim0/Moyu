import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSlashStore } from "./slashStore";

export function SlashMenu() {
  const open = useSlashStore((state) => state.open);
  const items = useSlashStore((state) => state.items);
  const index = useSlashStore((state) => state.index);
  const rect = useSlashStore((state) => state.rect);
  const choose = useSlashStore((state) => state.choose);
  const setIndex = useSlashStore((state) => state.setIndex);
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const [placement, setPlacement] = useState<"below" | "above">("below");

  useLayoutEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    if (!menu) return;
    const menuRect = menu.getBoundingClientRect();
    const margin = 12;
    let left = rect ? rect.left : window.innerWidth / 2 - menuRect.width / 2;
    left = Math.max(margin, Math.min(window.innerWidth - menuRect.width - margin, left));
    let top = rect ? rect.bottom + 8 : window.innerHeight / 2;
    let placement: "below" | "above" = "below";
    if (rect && top + menuRect.height > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - menuRect.height - 8);
      placement = "above";
    }
    setPosition({ left, top });
    setPlacement(placement);
  }, [open, rect, items.length]);

  useEffect(() => {
    if (!open) return;
    const selected = menuRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    selected?.scrollIntoView({ block: "nearest" });
  }, [index, open]);

  if (!open) return null;

  let lastGroup = "";
  return createPortal(
    <div
      className={`slash-menu placement-${placement}`}
      style={{ left: position.left, top: position.top }}
      ref={menuRef}
      onMouseDown={(event) => event.preventDefault()}
      role="listbox"
    >
      <div className="slash-header">
        <span>插入内容</span>
        <kbd>↑↓</kbd>
        <kbd>Enter</kbd>
        <kbd>Esc</kbd>
      </div>
      {items.length === 0 ? (
        <div className="slash-empty">没有匹配的块类型</div>
      ) : (
        <div className="slash-list">
          {items.map((item, itemIndex) => {
            const showGroup = item.group !== lastGroup;
            lastGroup = item.group;
            return (
              <div key={item.id}>
                {showGroup ? <div className="slash-group">{item.group}</div> : null}
                <button
                  type="button"
                  data-index={itemIndex}
                  className={`slash-item${index === itemIndex ? " active" : ""}`}
                  onMouseEnter={() => setIndex(itemIndex)}
                  onClick={() => choose(itemIndex)}
                  role="option"
                  aria-selected={index === itemIndex}
                >
                  <span className="slash-icon">{item.icon}</span>
                  <span className="slash-label">
                    <span className="slash-title">{item.label}</span>
                    <span className="slash-hint">{item.hint}</span>
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>,
    document.body,
  );
}
