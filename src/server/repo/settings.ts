import { db } from "./db";
import { DEFAULT_SETTINGS, type AppSettings } from "../../types/models";

const SETTINGS_KEY = "app";
const CACHE_KEY = "moyu:settings";

export function readCachedSettings(): AppSettings {
  if (typeof window === "undefined") return { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function cacheSettings(settings: AppSettings): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(settings));
  } catch {
    /* storage can be unavailable; the DB remains the source of truth */
  }
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const row = await db.settings.get(SETTINGS_KEY);
    const stored = (row?.value ?? {}) as Partial<AppSettings>;
    const merged: AppSettings = { ...DEFAULT_SETTINGS, ...stored };
    cacheSettings(merged);
    return merged;
  } catch (error) {
    console.warn("无法从本地数据库读取设置，使用默认设置", error);
    return readCachedSettings();
  }
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await loadSettings();
  const next: AppSettings = { ...current, ...patch };
  await db.settings.put({ key: SETTINGS_KEY, value: next });
  cacheSettings(next);
  return next;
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
  root.style.setProperty("--editor-font-size", `${settings.fontSize}px`);
  root.style.setProperty("--content-width", `${settings.contentWidth}px`);
}