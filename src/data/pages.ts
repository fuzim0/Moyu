import type { Page, PageContent, SearchHit } from "../types/models";
import { ApiError, request } from "./http";
import { ContentConflictError } from "./errors";

export interface CreatePageInput {
  workspaceId?: string;
  parentId?: string | null;
  title?: string;
  icon?: string;
  kind?: "doc" | "database";
  description?: string;
}

export interface SaveContentResult {
  updatedAt: number;
  version: number;
}

export async function listPages(_workspaceId?: string): Promise<Page[]> {
  return request<Page[]>("/pages?trashed=all");
}

export async function listActivePages(_workspaceId?: string): Promise<Page[]> {
  return request<Page[]>("/pages");
}

export async function listTrashedPages(_workspaceId?: string): Promise<Page[]> {
  return request<Page[]>("/pages?trashed=1");
}

export async function getPage(pageId: string): Promise<Page | undefined> {
  try {
    return await request<Page>("/pages/" + encodeURIComponent(pageId));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return undefined;
    throw error;
  }
}

export async function createPage(input: CreatePageInput): Promise<Page> {
  return request<Page>("/pages", {
    method: "POST",
    body: JSON.stringify({
      parentId: input.parentId ?? null,
      title: input.title ?? "",
      icon: input.icon ?? "",
      kind: input.kind ?? "doc",
      description: input.description ?? "",
    }),
  });
}

export async function updatePage(
  pageId: string,
  patch: Partial<Omit<Page, "id" | "createdAt">>,
): Promise<Page | undefined> {
  try {
    return await request<Page>("/pages/" + encodeURIComponent(pageId), {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return undefined;
    throw error;
  }
}

export async function toggleFavorite(pageId: string): Promise<boolean> {
  const result = await request<{ favorite: boolean }>("/pages/" + encodeURIComponent(pageId) + "/favorite", { method: "POST" });
  return result.favorite;
}

export async function touchPage(pageId: string): Promise<void> {
  await request("/pages/" + encodeURIComponent(pageId) + "/touch", { method: "POST" });
}

export async function getPageContent(pageId: string): Promise<PageContent> {
  return request<PageContent>("/pages/" + encodeURIComponent(pageId) + "/content");
}

export async function savePageContent(
  pageId: string,
  doc: unknown,
  text: string,
  expectedVersion?: number,
  force = false,
): Promise<SaveContentResult> {
  try {
    return await request<SaveContentResult>("/pages/" + encodeURIComponent(pageId) + "/content", {
      method: "PUT",
      body: JSON.stringify({ doc, text, expectedVersion, force }),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409 && error.data?.latest) {
      throw new ContentConflictError(error.data.latest, error.data.currentVersion);
    }
    throw error;
  }
}

export async function ensureContent(pageId: string): Promise<PageContent> {
  return getPageContent(pageId);
}

export async function movePage(pageId: string, newParentId: string | null, targetIndex?: number): Promise<void> {
  await request("/pages/" + encodeURIComponent(pageId) + "/move", {
    method: "POST",
    body: JSON.stringify({ parentId: newParentId, index: targetIndex }),
  });
}

export async function trashPage(pageId: string): Promise<string[]> {
  const result = await request<{ ids: string[] }>("/pages/" + encodeURIComponent(pageId) + "/trash", { method: "POST" });
  return result.ids;
}

export async function restorePage(pageId: string): Promise<void> {
  await request("/pages/" + encodeURIComponent(pageId) + "/restore", { method: "POST" });
}

export async function deletePagePermanently(pageId: string): Promise<void> {
  await request("/pages/" + encodeURIComponent(pageId), { method: "DELETE" });
}

export async function duplicatePage(pageId: string): Promise<Page | null> {
  return request<Page | null>("/pages/" + encodeURIComponent(pageId) + "/duplicate", { method: "POST" });
}

export async function getBacklinks(pageId: string): Promise<Page[]> {
  return request<Page[]>("/pages/" + encodeURIComponent(pageId) + "/backlinks");
}

export async function searchPages(_workspaceId: string, query: string, limit = 40): Promise<SearchHit[]> {
  return request<SearchHit[]>("/search?q=" + encodeURIComponent(query) + "&limit=" + limit);
}

export async function getRecentPages(_workspaceId: string, limit = 6): Promise<Page[]> {
  const pages = await listActivePages();
  return pages
    .filter((page) => page.visitedAt > 0)
    .sort((a, b) => b.visitedAt - a.visitedAt)
    .slice(0, limit);
}

export async function getFavoritePages(_workspaceId: string): Promise<Page[]> {
  const pages = await listActivePages();
  return pages.filter((page) => page.favorite);
}

export async function searchDatabaseRecords(
  _workspaceId: string,
  query: string,
): Promise<{ page: Page; title: string; databaseId: string }[]> {
  return request("/search/records?q=" + encodeURIComponent(query));
}
