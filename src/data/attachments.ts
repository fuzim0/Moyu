import type { Attachment } from "../types/models";
import { apiUrl, clientId, request } from "./http";

function encodeHeader(value: string): string {
  return encodeURIComponent(value || "");
}

export async function saveAttachment(file: File | Blob, name?: string): Promise<Attachment> {
  const blob = file instanceof Blob ? file : new Blob([file]);
  const fileName = name ?? (file instanceof File ? file.name : "附件");
  const headers = new Headers();
  headers.set("x-moyu-client", clientId);
  headers.set("x-file-name", encodeHeader(fileName));
  headers.set("x-file-mime", blob.type || "application/octet-stream");
  const response = await fetch("/api/attachments", { method: "POST", headers, body: blob });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || "附件保存失败");
  }
  const meta = await response.json();
  return {
    id: meta.id,
    name: meta.name,
    mime: meta.mime,
    size: meta.size,
    blob,
    createdAt: meta.createdAt,
  };
}

export async function getAttachment(id: string): Promise<Attachment | undefined> {
  try {
    const meta = await request<{ id: string; name: string; mime: string; size: number; createdAt: number }>(
      "/attachments/" + encodeURIComponent(id),
    );
    const response = await fetch(apiUrl("/attachments/" + encodeURIComponent(id) + "/raw"));
    if (!response.ok) return undefined;
    const blob = await response.blob();
    return { ...meta, blob };
  } catch {
    return undefined;
  }
}

export async function getAttachmentUrl(id: string): Promise<string | null> {
  try {
    await request("/attachments/" + encodeURIComponent(id));
    return apiUrl("/attachments/" + encodeURIComponent(id) + "/raw");
  } catch {
    return null;
  }
}

export function releaseAttachmentUrl(_id: string): void {
  /* URLs are served by the local app server; nothing to revoke */
}

export async function deleteAttachment(id: string): Promise<void> {
  await request("/attachments/" + encodeURIComponent(id), { method: "DELETE" });
}

export async function deleteUnreferencedAttachments(_candidateIds: string[]): Promise<void> {
  await request("/attachments/cleanup", { method: "POST" });
}

export async function cleanupUnusedAttachments(): Promise<{ count: number; bytes: number }> {
  return request<{ count: number; bytes: number }>("/attachments/cleanup", { method: "POST" });
}

export interface StorageUsage {
  attachments: number;
  attachmentBytes: number;
  pages: number;
  records: number;
  estimatedQuota?: number;
  estimatedUsage?: number;
}

export async function getStorageUsage(): Promise<StorageUsage> {
  return request<StorageUsage>("/storage");
}
