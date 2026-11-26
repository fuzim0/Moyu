import { startSync, type ChangeListener } from "./http";

const listeners = new Set<ChangeListener>();
let stop: (() => void) | null = null;

export function ensureSync(): void {
  if (stop) return;
  stop = startSync((event) => {
    for (const listener of [...listeners]) {
      try { listener(event); } catch (error) { console.error("同步事件处理失败", error); }
    }
  });
}

export function subscribeSync(listener: ChangeListener): () => void {
  ensureSync();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function stopSync(): void {
  if (stop) stop();
  stop = null;
  listeners.clear();
}
