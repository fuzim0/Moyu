export class ApiError extends Error {
  status: number;
  data: any;
  constructor(status: number, message: string, data?: any) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

const CLIENT_KEY = "moyu:client-id";

function readClientId(): string {
  try {
    const existing = sessionStorage.getItem(CLIENT_KEY);
    if (existing) return existing;
    const id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "client-" + Math.random().toString(36).slice(2);
    sessionStorage.setItem(CLIENT_KEY, id);
    return id;
  } catch {
    return "client-" + Math.random().toString(36).slice(2);
  }
}

export const clientId = readClientId();

async function parseError(response: Response): Promise<ApiError> {
  let data: any = null;
  let message = "请求失败（" + response.status + "）";
  try {
    const type = response.headers.get("content-type") || "";
    if (type.includes("application/json")) {
      data = await response.json();
      if (data && data.error) message = data.error;
    } else {
      const text = await response.text();
      if (text) message = text;
    }
  } catch {
    /* ignore */
  }
  return new ApiError(response.status, message, data);
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  headers.set("x-moyu-client", clientId);
  if (init.body && !(init.body instanceof FormData) && !(init.body instanceof Blob) && typeof init.body === "string") {
    headers.set("content-type", "application/json");
  }
  const response = await fetch("/api" + path, { ...init, headers, cache: "no-store" });
  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as T;
  const type = response.headers.get("content-type") || "";
  if (type.includes("application/json")) return (await response.json()) as T;
  return (await response.text()) as unknown as T;
}

export function apiUrl(path: string): string {
  return "/api" + path;
}

export async function requestBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  const headers = new Headers(init.headers || {});
  headers.set("x-moyu-client", clientId);
  const response = await fetch("/api" + path, { ...init, headers, cache: "no-store" });
  if (!response.ok) throw await parseError(response);
  return response.blob();
}

export interface ChangeTable {
  table: string;
  ids: string[];
}

export interface DataChangeEvent {
  revision: number;
  tables: ChangeTable[];
  sourceClientId: string | null;
  at: number;
}

export type ChangeListener = (event: DataChangeEvent) => void;

export function startSync(listener: ChangeListener): () => void {
  if (typeof EventSource === "undefined") return () => undefined;
  let disposed = false;
  const source = new EventSource("/api/events");
  source.addEventListener("change", (event) => {
    try {
      const data = JSON.parse((event as MessageEvent).data) as DataChangeEvent;
      if (data.sourceClientId && data.sourceClientId === clientId) return;
      listener(data);
    } catch {
      /* ignore malformed events */
    }
  });
  source.onerror = () => {
    if (disposed) return;
    /* EventSource reconnects automatically */
  };
  return () => {
    disposed = true;
    source.close();
  };
}

export function eventTouches(event: DataChangeEvent, table: string, id?: string): boolean {
  return event.tables.some((change) => change.table === table && (!id || change.ids.includes(id)));
}
