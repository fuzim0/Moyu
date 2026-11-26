import { Minus, Square, X } from "lucide-react";
import { useRef } from "react";
import { PageTabs } from "./PageTabs";
import { beginWindowDrag, endWindowDrag, isDesktop, moveWindowDrag, showAppMenu, windowClose, windowMinimize, windowToggleMaximize } from "../lib/desktop";

export function AppTitleBar() {
  const menubuttonRef = useRef<HTMLButtonElement>(null);
  const dragging = useRef(false);
  const desktop = isDesktop();

  const isControl = (target: EventTarget | null) =>
    target instanceof Element && Boolean(target.closest("button, a, input, [role='tab']"));

  return (
    <header
      className="app-titlebar"
      onPointerDown={(event) => {
        if (!desktop || event.button !== 0 || isControl(event.target)) return;
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        void beginWindowDrag(event.screenX, event.screenY);
      }}
      onPointerMove={(event) => {
        if (!dragging.current) return;
        void moveWindowDrag(event.screenX, event.screenY);
      }}
      onPointerUp={(event) => {
        if (!dragging.current) return;
        dragging.current = false;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        void endWindowDrag();
      }}
      onPointerCancel={() => {
        dragging.current = false;
        void endWindowDrag();
      }}
      onDoubleClick={(event) => {
        if (!desktop || isControl(event.target)) return;
        void windowToggleMaximize();
      }}
    >
      {desktop ? (
        <button
          ref={menubuttonRef}
          type="button"
          className="app-menu-mark"
          title="应用菜单"
          aria-label="应用菜单"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            void showAppMenu({ x: Math.round(rect.left), y: Math.round(rect.bottom) });
          }}
        >
          墨
        </button>
      ) : null}
      <PageTabs />
      {desktop ? (
        <div className="window-controls" aria-label="窗口控制">
          <button type="button" className="window-control" title="最小化" aria-label="最小化" onClick={() => void windowMinimize()}>
            <Minus size={15} />
          </button>
          <button type="button" className="window-control" title="最大化 / 还原" aria-label="最大化或还原" onClick={() => void windowToggleMaximize()}>
            <Square size={13} />
          </button>
          <button type="button" className="window-control close" title="关闭" aria-label="关闭" onClick={() => void windowClose()}>
            <X size={15} />
          </button>
        </div>
      ) : null}
    </header>
  );
}