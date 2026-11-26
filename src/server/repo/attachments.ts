import { db } from "./db";
import { createId } from "../../lib/id";
import { now } from "../../lib/time";
import { collectAttachmentIds } from "../../lib/json";
import type { Attachment } from "../../types/models";

const urlCache = new Map<string, string>();

export async function saveAttachment(file: File | Blob, name?: string): Promise<Attachment> {
  const blob = file instanceof Blob ? file : new Blob([file]);
  const attachment: Attachment = {
    id: createId("att"),
    name: name ?? (file instanceof File ? file.name : "附件"),
    mime: blob.type || "application/octet-stream",
    size: blob.size,
    blob,
    createdAt: now(),
  };
  await db.attachments.add(attachment);
  return attachment;
}

export async function getAttachment(id: string): Promise<Attachment | undefined> {
  return db.attachments.get(id);
}

export async function getAttachmentUrl(id: string): Promise<string | null> {
  const cached = urlCache.get(id);
  if (cached) return cached;
  const attachment = await db.attachments.get(id);
  if (!attachment) return null;
  const url = URL.createObjectURL(attachment.blob);
  urlCache.set(id, url);
  return url;
}

export function releaseAttachmentUrl(id: string): void {
  const url = urlCache.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    urlCache.delete(id);
  }
}

export async function deleteAttachment(id: string): Promise<void> {
  await db.attachments.delete(id);
  releaseAttachmentUrl(id);
}

/** Delete only the given attachments when no page content still references them. */
export async function deleteUnreferencedAttachments(candidateIds: string[]): Promise<void> {
  if (candidateIds.length === 0) return;
  const contents = await db.contents.toArray();
  const used = new Set<string>();
  for (const content of contents) for (const id of collectAttachmentIds(content.doc)) used.add(id);
  const removable = candidateIds.filter((id) => !used.has(id));
  if (removable.length === 0) return;
  await db.attachments.bulkDelete(removable);
  for (const id of removable) releaseAttachmentUrl(id);
}

/** Delete attachments that are no longer referenced by any page content. */
export async function cleanupUnusedAttachments(): Promise<{ count: number; bytes: number }> {
  const contents = await db.contents.toArray();
  const used = new Set<string>();
  for (const content of contents) for (const id of collectAttachmentIds(content.doc)) used.add(id);
  const attachments = await db.attachments.toArray();
  const unused = attachments.filter((attachment) => !used.has(attachment.id));
  if (unused.length > 0) {
    await db.attachments.bulkDelete(unused.map((attachment) => attachment.id));
    for (const attachment of unused) releaseAttachmentUrl(attachment.id);
  }
  return {
    count: unused.length,
    bytes: unused.reduce((sum, attachment) => sum + attachment.size, 0),
  };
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
  const [attachments, pages, records] = await Promise.all([
    db.attachments.toArray(),
    db.pages.count(),
    db.records.count(),
  ]);
  let estimatedQuota: number | undefined;
  let estimatedUsage: number | undefined;
  try {
    if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      estimatedQuota = estimate.quota;
      estimatedUsage = estimate.usage;
    }
  } catch {
    /* estimate is best effort */
  }
  return {
    attachments: attachments.length,
    attachmentBytes: attachments.reduce((sum, item) => sum + item.size, 0),
    pages,
    records,
    estimatedQuota,
    estimatedUsage,
  };
}