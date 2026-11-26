interface ServerDb {
  [key: string]: any;
  transaction: (mode: string, tables: any, fn: () => Promise<unknown>) => Promise<unknown>;
}

function getDb(): ServerDb {
  const factory = (globalThis as unknown as { __MOYU_DB_FACTORY__?: () => ServerDb }).__MOYU_DB_FACTORY__;
  if (!factory) throw new Error("SQLite store is not initialized (missing __MOYU_DB_FACTORY__)");
  return factory();
}

/**
 * Lazy proxy so repository modules can be imported before the SQLite store is
 * constructed (important for single-file desktop bundling).
 */
export const db: any = new Proxy(
  {},
  {
    get(_target, property) {
      const real = getDb() as any;
      const value = real[property];
      return typeof value === "function" ? value.bind(real) : value;
    },
  },
);

/** Used by tests and the reset flow. */
export async function clearAllData(): Promise<void> {
  const database = getDb() as any;
  await database.transaction(
    "rw",
    [database.pages, database.contents, database.databases, database.records, database.attachments, database.settings, database.links, database.meta, database.workspaces],
    async () => {
      await Promise.all([
        database.pages.clear(),
        database.contents.clear(),
        database.databases.clear(),
        database.records.clear(),
        database.attachments.clear(),
        database.settings.clear(),
        database.links.clear(),
        database.meta.clear(),
        database.workspaces.clear(),
      ]);
    },
  );
}
