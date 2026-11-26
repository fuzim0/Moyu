import { AlertCircle, Check, Loader2, RefreshCw } from "lucide-react";
import { flushPage } from "../data/saveManager";
import { useAppStore } from "../state/store";
import type { SaveState } from "../data/saveManager";

const EMPTY_SAVE: SaveState = { status: "saved" };
import { formatClock } from "../lib/time";

export function SaveIndicator({ pageId, compact = false }: { pageId?: string; compact?: boolean }) {
  const saveState = useAppStore((state) =>
    (pageId ? state.saveStates[pageId] : state.saveState) ?? EMPTY_SAVE,
  );
  if (saveState.status === "error") {
    return (
      <button
        type="button"
        className="save-indicator error"
        title={saveState.error ?? "保存失败"}
        onClick={() => {
          if (pageId) void flushPage(pageId).catch(() => undefined);
        }}
      >
        <AlertCircle size={13} />
        <span>{compact ? "保存失败" : `${saveState.error ?? "保存失败"} · 点击重试`}</span>
        <RefreshCw size={12} />
      </button>
    );
  }
  if (saveState.status === "saving" || saveState.status === "pending") {
    return (
      <span className="save-indicator saving">
        <Loader2 size={13} className="spin" />
        <span>{compact ? "保存中" : "正在保存…"}</span>
      </span>
    );
  }
  return (
    <span className="save-indicator">
      <Check size={13} />
      <span>{saveState.at ? `已保存 ${formatClock(saveState.at)}` : "已保存"}</span>
    </span>
  );
}