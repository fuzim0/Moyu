import { request, requestBlob } from "./http";

export interface ImportResult {
  pages: number;
  databases: number;
  records: number;
  attachments: number;
  [key: string]: unknown;
}

export interface BackupEntry {
  id: string;
  path: string;
  fileName: string;
  kind: string;
  createdAt: number;
  finishedAt?: number;
  size: number;
  checksum: string;
  status: string;
  message?: string;
  counts?: {
    pages: number;
    contents: number;
    databases: number;
    records: number;
    attachments: number;
  } | null;
  exists?: boolean;
}

export async function buildBackupZip(): Promise<Blob> {
  return requestBlob("/export/full");
}

export async function buildBackupJson(): Promise<Blob> {
  return requestBlob("/export/json");
}

export async function buildMarkdownZip(): Promise<Blob> {
  return requestBlob("/export/markdown");
}

export async function importBackupFile(file: File): Promise<ImportResult> {
  const response = await fetch("/api/backups/import?name=" + encodeURIComponent(file.name), {
    method: "POST",
    headers: { "x-moyu-client": sessionStorage.getItem("moyu:client-id") || "" },
    body: file,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || "导入备份失败");
  }
  const data = (await response.json()) as { result: ImportResult };
  return data.result;
}

export async function getBackupConfig(): Promise<{ dir: string }> {
  return request<{ dir: string }>("/backups/config");
}

export async function listBackups(): Promise<BackupEntry[]> {
  return request<BackupEntry[]>("/backups");
}

export async function createBackup(kind: "manual" | "auto" | "safety" | "quit" = "manual"): Promise<BackupEntry> {
  return request<BackupEntry>("/backups/create", {
    method: "POST",
    body: JSON.stringify({ kind }),
  });
}

export async function restoreBackup(id: string): Promise<{ result: ImportResult; safety: BackupEntry }> {
  return request<{ result: ImportResult; safety: BackupEntry }>("/backups/restore", {
    method: "POST",
    body: JSON.stringify({ id }),
  });
}

export async function deleteBackup(id: string): Promise<void> {
  await request("/backups/" + encodeURIComponent(id), { method: "DELETE" });
}