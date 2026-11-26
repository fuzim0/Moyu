interface DesktopWebView {
  postMessage: (message: string) => void;
  addEventListener: (type: "message", listener: (event: { data: unknown }) => void) => void;
  removeEventListener?: (type: "message", listener: (event: { data: unknown }) => void) => void;
}

interface DesktopWindow extends Window {
  chrome?: { webview?: DesktopWebView };
}

function webview(): DesktopWebView | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as DesktopWindow).chrome?.webview;
}

export function isDesktop(): boolean {
  return Boolean(webview());
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const requests = new Map<string, PendingRequest>();
let listening = false;

function ensureListener(): void {
  const view = webview();
  if (!view || listening) return;
  listening = true;
  view.addEventListener("message", (event) => {
    try {
      const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      if (!data || !data.id) return;
      const pending = requests.get(String(data.id));
      if (!pending) return;
      requests.delete(String(data.id));
      clearTimeout(pending.timer);
      if (data.ok) pending.resolve(data.data);
      else pending.reject(new Error(data.error || "桌面操作失败"));
    } catch {
      /* ignore malformed bridge messages */
    }
  });
}

function requestDesktop(type: string, payload: unknown = {}, timeout = 120000): Promise<unknown> {
  const view = webview();
  if (!view) return Promise.reject(new Error("当前不在桌面应用中"));
  ensureListener();
  const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      requests.delete(id);
      reject(new Error("桌面操作超时"));
    }, timeout);
    requests.set(id, { resolve, reject, timer });
    view.postMessage(JSON.stringify({ id, type, payload }));
  });
}

export async function chooseDirectory(initial?: string): Promise<string | null> {
  if (!isDesktop()) return null;
  try {
    const result = (await requestDesktop("choose-folder", { initial: initial || "" })) as { path?: string } | null;
    return result && result.path ? result.path : null;
  } catch (error) {
    console.warn("选择文件夹失败", error);
    return null;
  }
}

export async function openPath(path: string): Promise<void> {
  if (isDesktop()) {
    try {
      await requestDesktop("open-path", { path });
    } catch (error) {
      console.warn("打开文件夹失败", error);
    }
  }
}

export async function showAppMenu(point?: { x: number; y: number }): Promise<void> {
  if (!isDesktop()) return;
  try { await requestDesktop("show-menu", point || {}); } catch { /* ignore */ }
}

export async function windowMinimize(): Promise<void> {
  if (!isDesktop()) return;
  try { await requestDesktop("window-minimize", {}); } catch { /* ignore */ }
}

export async function windowToggleMaximize(): Promise<void> {
  if (!isDesktop()) return;
  try { await requestDesktop("window-toggle-maximize", {}); } catch { /* ignore */ }
}

export async function windowClose(): Promise<void> {
  if (!isDesktop()) return;
  try { await requestDesktop("window-close", {}); } catch { /* ignore */ }
}

export async function beginWindowDrag(x: number, y: number): Promise<void> {
  if (!isDesktop()) return;
  try { await requestDesktop("window-drag-start", { x, y }); } catch { /* ignore */ }
}

export async function moveWindowDrag(x: number, y: number): Promise<void> {
  if (!isDesktop()) return;
  try { await requestDesktop("window-drag-move", { x, y }, 15000); } catch { /* ignore */ }
}

export async function endWindowDrag(): Promise<void> {
  if (!isDesktop()) return;
  try { await requestDesktop("window-drag-end", {}); } catch { /* ignore */ }
}