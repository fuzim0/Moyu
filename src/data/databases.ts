import type {
  CellValue,
  DatabaseField,
  DatabaseModel,
  DatabaseRecord,
  FieldType,
  SelectOption,
} from "../types/models";
import { request } from "./http";

export async function createDatabase(pageId: string, name: string): Promise<DatabaseModel> {
  return request<DatabaseModel>("/databases", {
    method: "POST",
    body: JSON.stringify({ pageId, name }),
  });
}

export async function getDatabaseByPage(pageId: string): Promise<DatabaseModel | undefined> {
  const database = await request<DatabaseModel | null>("/databases/by-page/" + encodeURIComponent(pageId));
  return database ?? undefined;
}

export async function getDatabase(databaseId: string): Promise<DatabaseModel | undefined> {
  const database = await request<DatabaseModel | null>("/databases/" + encodeURIComponent(databaseId));
  return database ?? undefined;
}

export async function updateDatabase(
  databaseId: string,
  patch: Partial<Pick<DatabaseModel, "name" | "fields">>,
): Promise<void> {
  await request("/databases/" + encodeURIComponent(databaseId), {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function listRecords(databaseId: string): Promise<DatabaseRecord[]> {
  return request<DatabaseRecord[]>("/databases/" + encodeURIComponent(databaseId) + "/records");
}

export async function addField(databaseId: string, type: FieldType, name?: string): Promise<DatabaseField> {
  return request<DatabaseField>("/databases/" + encodeURIComponent(databaseId) + "/fields", {
    method: "POST",
    body: JSON.stringify({ type, name }),
  });
}

export async function updateField(
  databaseId: string,
  fieldId: string,
  patch: Partial<DatabaseField>,
): Promise<void> {
  await request(
    "/databases/" + encodeURIComponent(databaseId) + "/fields/" + encodeURIComponent(fieldId),
    { method: "PATCH", body: JSON.stringify(patch) },
  );
}

export async function removeField(databaseId: string, fieldId: string): Promise<void> {
  await request(
    "/databases/" + encodeURIComponent(databaseId) + "/fields/" + encodeURIComponent(fieldId),
    { method: "DELETE" },
  );
}

export async function addOption(databaseId: string, fieldId: string, name: string): Promise<SelectOption> {
  return request<SelectOption>(
    "/databases/" + encodeURIComponent(databaseId) + "/fields/" + encodeURIComponent(fieldId) + "/options",
    { method: "POST", body: JSON.stringify({ name }) },
  );
}

export async function updateOption(
  databaseId: string,
  fieldId: string,
  optionId: string,
  patch: Partial<SelectOption>,
): Promise<void> {
  await request(
    "/databases/" +
      encodeURIComponent(databaseId) +
      "/fields/" +
      encodeURIComponent(fieldId) +
      "/options/" +
      encodeURIComponent(optionId),
    { method: "PATCH", body: JSON.stringify(patch) },
  );
}

export async function removeOption(databaseId: string, fieldId: string, optionId: string): Promise<void> {
  await request(
    "/databases/" +
      encodeURIComponent(databaseId) +
      "/fields/" +
      encodeURIComponent(fieldId) +
      "/options/" +
      encodeURIComponent(optionId),
    { method: "DELETE" },
  );
}

export async function createRecord(
  databaseId: string,
  values?: Record<string, CellValue>,
): Promise<DatabaseRecord> {
  return request<DatabaseRecord>("/databases/" + encodeURIComponent(databaseId) + "/records", {
    method: "POST",
    body: JSON.stringify({ values: values ?? {} }),
  });
}

export async function updateRecord(recordId: string, values: Record<string, CellValue>): Promise<void> {
  await request("/records/" + encodeURIComponent(recordId), {
    method: "PUT",
    body: JSON.stringify({ values }),
  });
}

export async function patchRecordValues(recordId: string, patch: Record<string, CellValue>): Promise<void> {
  await request("/records/" + encodeURIComponent(recordId) + "/values", {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function deleteRecord(recordId: string): Promise<void> {
  await request("/records/" + encodeURIComponent(recordId), { method: "DELETE" });
}

export async function duplicateRecord(recordId: string): Promise<DatabaseRecord | null> {
  return request<DatabaseRecord | null>("/records/" + encodeURIComponent(recordId) + "/duplicate", {
    method: "POST",
  });
}
