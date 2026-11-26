import type { Page } from "../types/models";

export type PageMap = Map<string, Page>;
export type ChildrenMap = Map<string | null, Page[]>;

export function sortPages(a: Page, b: Page): number {
  return a.order - b.order || a.createdAt - b.createdAt;
}

export function buildPageMap(pages: Page[]): PageMap {
  return new Map(pages.map((p) => [p.id, p]));
}

export function buildChildren(pages: Page[]): ChildrenMap {
  const map: ChildrenMap = new Map();
  for (const page of [...pages].sort(sortPages)) {
    const key = page.parentId;
    const list = map.get(key) ?? [];
    list.push(page);
    map.set(key, list);
  }
  return map;
}

export function getChildren(pages: Page[], parentId: string | null): Page[] {
  return pages.filter((p) => p.parentId === parentId).sort(sortPages);
}

export function getDescendantIds(pages: Page[], rootId: string): string[] {
  const result: string[] = [];
  const stack = [rootId];
  const byParent = new Map<string, string[]>();
  for (const page of pages) {
    if (!page.parentId) continue;
    const list = byParent.get(page.parentId) ?? [];
    list.push(page.id);
    byParent.set(page.parentId, list);
  }
  while (stack.length > 0) {
    const id = stack.pop()!;
    const children = byParent.get(id) ?? [];
    for (const child of children) {
      result.push(child);
      stack.push(child);
    }
  }
  return result;
}

export function isDescendantOf(pages: Page[], candidateId: string, ancestorId: string): boolean {
  if (candidateId === ancestorId) return true;
  return getDescendantIds(pages, ancestorId).includes(candidateId);
}

export function getBreadcrumbs(pages: Page[], id: string): Page[] {
  const map = buildPageMap(pages);
  const chain: Page[] = [];
  let current = map.get(id);
  const guard = new Set<string>();
  while (current && !guard.has(current.id)) {
    guard.add(current.id);
    chain.unshift(current);
    current = current.parentId ? map.get(current.parentId) : undefined;
  }
  return chain;
}

export function getRootPages(pages: Page[]): Page[] {
  return pages.filter((p) => p.parentId === null).sort(sortPages);
}

/** All ancestors of a page, used to auto-expand the tree. */
export function getAncestorIds(pages: Page[], id: string): string[] {
  const map = buildPageMap(pages);
  const ids: string[] = [];
  let current = map.get(id);
  const guard = new Set<string>();
  while (current?.parentId && !guard.has(current.id)) {
    guard.add(current.id);
    ids.push(current.parentId);
    current = map.get(current.parentId);
  }
  return ids;
}
