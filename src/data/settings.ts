import { DEFAULT_SETTINGS, type AppSettings } from "../types/models";
import { request } from "./http";

const CACHE_KEY = "moyu:settings";

function mergeSettings(value: Partial<AppSettings> | null | undefined): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...(value || {}),
    sidebarSections: {
      ...DEFAULT_SETTINGS.sidebarSections,
      ...((value && value.sidebarSections) || {}),
    },
  };
}

export function readCachedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, sidebarSections: { ...DEFAULT_SETTINGS.sidebarSections } };
    return mergeSettings(JSON.parse(raw) as Partial<AppSettings>);
  } catch {
    return { ...DEFAULT_SETTINGS, sidebarSections: { ...DEFAULT_SETTINGS.sidebarSections } };
  }
}

export function cacheSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(settings));
  } catch {
    /* localStorage may be unavailable; SQLite remains authoritative */
  }
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const stored = await request<Partial<AppSettings>>("/settings");
    const merged = mergeSettings(stored);
    cacheSettings(merged);
    return merged;
  } catch (error) {
    console.warn("无法读取设置，使用本地缓存", error);
    return readCachedSettings();
  }
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const saved = await request<Partial<AppSettings>>("/settings", {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  const merged = mergeSettings(saved);
  cacheSettings(merged);
  return merged;
}

export function resolveTheme(mode: AppSettings["theme"]): "light" | "dark" {
  if (mode === "system") {
    return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return mode;
}

export function applyAppearance(settings: AppSettings): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = resolveTheme(settings.theme);
  root.dataset.font = settings.fontFamily;
  root.style.setProperty("--editor-font-size", settings.fontSize + "px");
  root.style.setProperty("--content-width", settings.contentWidth + "px");
}
