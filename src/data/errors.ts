import type { PageContent } from "../types/models";

export class ContentConflictError extends Error {
  latest: PageContent;
  currentVersion: number;
  constructor(latest: PageContent, currentVersion?: number) {
    super("该页面已在其他窗口更新");
    this.name = "ContentConflictError";
    this.latest = latest;
    this.currentVersion = currentVersion ?? latest.version;
  }
}
