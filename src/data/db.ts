import Dexie, { type Table } from "dexie";
import type {
  Attachment,
  DatabaseModel,
  DatabaseRecord,
  LinkRecord,
  Page,
  PageContent,
  Workspace,
} from "../types/models";

interface SettingRow {
  key: string;
  value: unknown;
}

interface MetaRow {
  key: string;
  value: string;
}

export class MoyuDatabase extends Dexie {
  pages!: Table<Page, string>;
  contents!: Table<PageContent, string>;
  databases!: Table<DatabaseModel, string>;
  records!: Table<DatabaseRecord, string>;
  attachments!: Table<Attachment, string>;
  settings!: Table<SettingRow, string>;
  links!: Table<LinkRecord, string>;
  meta!: Table<MetaRow, string>;
  workspaces!: Table<Workspace, string>;

  constructor(name = "moyu-workspace") {
    super(name);
    this.version(1).stores({
      workspaces: "id",
      pages: "id, workspaceId, parentId, kind, updatedAt, visitedAt, title",
      contents: "pageId, updatedAt",
      databases: "id, pageId",
      records: "id, databaseId, [databaseId+order]",
      attachments: "id, createdAt",
      settings: "key",
      links: "id, sourcePageId, targetPageId, [sourcePageId+targetPageId]",
      meta: "key",
    });
  }
}

export const db = new MoyuDatabase();

/** Used by tests and the "reset everything" flow. */
export async function clearAllData(): Promise<void> {
  await db.transaction(
    "rw",
    [db.pages, db.contents, db.databases, db.records, db.attachments, db.settings, db.links, db.meta, db.workspaces],
    async () => {
      await Promise.all([
        db.pages.clear(),
        db.contents.clear(),
        db.databases.clear(),
        db.records.clear(),
        db.attachments.clear(),
        db.settings.clear(),
        db.links.clear(),
        db.meta.clear(),
        db.workspaces.clear(),
      ]);
    },
  );
}
