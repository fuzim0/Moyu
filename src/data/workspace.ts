import type { Workspace } from "../types/models";
import { request } from "./http";

export async function getMeta(key: string): Promise<string | null> {
  const result = await request<{ value: string | null }>("/meta/" + encodeURIComponent(key));
  return result.value;
}

export async function setMeta(key: string, value: string): Promise<void> {
  await request("/meta/" + encodeURIComponent(key), {
    method: "PUT",
    body: JSON.stringify({ value }),
  });
}

export async function getWorkspace(): Promise<Workspace | undefined> {
  try {
    return await request<Workspace>("/workspace");
  } catch {
    return undefined;
  }
}

export async function ensureWorkspace(): Promise<{ workspace: Workspace; firstRun: boolean }> {
  const boot = await request<{ workspace: Workspace; onboarded?: boolean }>("/boot");
  return { workspace: boot.workspace, firstRun: !boot.onboarded };
}

export async function updateWorkspace(
  patch: Partial<Pick<Workspace, "name" | "icon" | "logo">>,
): Promise<void> {
  await request("/workspace", { method: "PATCH", body: JSON.stringify(patch) });
}

export async function setWorkspaceLogo(dataUrl: string): Promise<Workspace> {
  return request<Workspace>("/workspace/logo", {
    method: "POST",
    body: JSON.stringify({ dataUrl }),
  });
}

export async function resetWorkspaceLogo(): Promise<Workspace> {
  return request<Workspace>("/workspace/logo", { method: "DELETE" });
}

export interface AppPaths {
  dataDir: string;
  appDir: string;
}

export async function getAppPaths(): Promise<AppPaths> {
  return request<AppPaths>("/health");
}

export async function resetToEmptyWorkspace(full = false): Promise<void> {
  await request("/workspace/reset", { method: "POST", body: JSON.stringify({ full }) });
}