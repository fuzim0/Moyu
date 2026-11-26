import type { JSONContent } from "@tiptap/core";

/** A page is either a rich-text document or a database. */
export type PageKind = "doc" | "database";

export interface Workspace {
  id: string;
  name: string;
  icon: string;
  createdAt: number;
  updatedAt: number;
}

export interface Page {
  id: string;
  workspaceId: string;
  parentId: string | null;
  kind: PageKind;
  title: string;
  icon: string;
  description: string;
  favorite: boolean;
  /** Unix ms when moved to trash, null when active. */
  trashedAt: number | null;
  order: number;
  createdAt: number;
  updatedAt: number;
  /** Last time this page was opened. */
  visitedAt: number;
}

export interface PageContent {
  pageId: string;
  doc: JSONContent;
  text: string;
  updatedAt: number;
}

export type FieldType = "text" | "number" | "date" | "checkbox" | "select" | "multiSelect";

export interface SelectOption {
  id: string;
  name: string;
  color: string;
}

export interface DatabaseField {
  id: string;
  name: string;
  type: FieldType;
  options?: SelectOption[];
  width?: number;
}

export interface DatabaseModel {
  id: string;
  pageId: string;
  name: string;
  fields: DatabaseField[];
  createdAt: number;
  updatedAt: number;
}

export type CellValue = string | number | boolean | string[] | null;

export interface DatabaseRecord {
  id: string;
  databaseId: string;
  values: Record<string, CellValue>;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  blob: Blob;
  createdAt: number;
}

export type ViewKind = "table" | "kanban" | "calendar";

export interface SortRule {
  fieldId: string;
  direction: "asc" | "desc";
}

export interface FilterRule {
  fieldId: string;
  operator: "contains" | "equals" | "notEmpty" | "isEmpty" | "isChecked" | "isNotChecked";
  value: string;
}

export interface DatabaseViewState {
  view: ViewKind;
  sort: SortRule | null;
  filter: FilterRule | null;
  groupFieldId: string | null;
  dateFieldId: string | null;
  search: string;
}

export interface LinkRecord {
  id: string;
  sourcePageId: string;
  targetPageId: string;
  createdAt: number;
}

export type ThemeMode = "light" | "dark" | "system";
export type FontFamily = "sans" | "serif";

export interface AppSettings {
  theme: ThemeMode;
  fontFamily: FontFamily;
  /** Editor base font size in px. */
  fontSize: number;
  /** Max content width in px. */
  contentWidth: number;
  showWordCount: boolean;
  spellcheck: boolean;
  lastPageId: string | null;
  sidebarCollapsed: boolean;
  rightPanel: "outline" | "backlinks" | null;
}

export interface SearchHit {
  pageId: string;
  title: string;
  icon: string;
  snippet: string;
  score: number;
  kind: PageKind;
  updatedAt: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  fontFamily: "sans",
  fontSize: 16,
  contentWidth: 760,
  showWordCount: true,
  spellcheck: true,
  lastPageId: null,
  sidebarCollapsed: false,
  rightPanel: null,
};
