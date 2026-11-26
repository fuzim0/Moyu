import { db } from "./db";
import { createId } from "../../lib/id";
import { now } from "../../lib/time";
import type {
  CellValue,
  DatabaseField,
  DatabaseModel,
  DatabaseRecord,
  FieldType,
  SelectOption,
} from "../../types/models";

const FIELD_DEFAULT_NAMES: Record<FieldType, string> = {
  text: "文本",
  number: "数字",
  date: "日期",
  checkbox: "复选框",
  select: "单选",
  multiSelect: "多选",
};

const OPTION_COLORS = ["gray", "blue", "green", "amber", "red", "purple"];

export async function createDatabase(pageId: string, name: string): Promise<DatabaseModel> {
  const at = now();
  const database: DatabaseModel = {
    id: createId("dbs"),
    pageId,
    name,
    fields: defaultFields(),
    createdAt: at,
    updatedAt: at,
  };
  await db.transaction("rw", [db.databases, db.records], async () => {
    await db.databases.add(database);
  });
  return database;
}

export async function getDatabaseByPage(pageId: string): Promise<DatabaseModel | undefined> {
  return db.databases.where("pageId").equals(pageId).first();
}

export async function getDatabase(databaseId: string): Promise<DatabaseModel | undefined> {
  return db.databases.get(databaseId);
}

export async function updateDatabase(databaseId: string, patch: Partial<Pick<DatabaseModel, "name" | "fields">>): Promise<void> {
  await db.databases.update(databaseId, { ...patch, updatedAt: now() });
}

export async function listRecords(databaseId: string): Promise<DatabaseRecord[]> {
  const records = await db.records.where("databaseId").equals(databaseId).toArray();
  return records.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

export function defaultFields(): DatabaseField[] {
  return [
    { id: createId("fld"), name: "名称", type: "text", width: 280 },
    {
      id: createId("fld"),
      name: "状态",
      type: "select",
      width: 140,
      options: [
        { id: createId("opt"), name: "未开始", color: "gray" },
        { id: createId("opt"), name: "进行中", color: "blue" },
        { id: createId("opt"), name: "已完成", color: "green" },
      ],
    },
    { id: createId("fld"), name: "截止日期", type: "date", width: 150 },
    { id: createId("fld"), name: "完成", type: "checkbox", width: 90 },
  ];
}

export function emptyValuesFor(fields: DatabaseField[]): Record<string, CellValue> {
  const values: Record<string, CellValue> = {};
  for (const field of fields) {
    values[field.id] =
      field.type === "checkbox" ? false : field.type === "multiSelect" ? [] : field.type === "number" ? null : "";
  }
  return values;
}

export async function addField(databaseId: string, type: FieldType, name?: string): Promise<DatabaseField> {
  const database = await db.databases.get(databaseId);
  if (!database) throw new Error("数据库不存在");
  const field: DatabaseField = {
    id: createId("fld"),
    name: name ?? FIELD_DEFAULT_NAMES[type],
    type,
    width: type === "text" ? 260 : 140,
    ...(type === "select" || type === "multiSelect"
      ? { options: [
          { id: createId("opt"), name: "选项 1", color: "gray" },
          { id: createId("opt"), name: "选项 2", color: "blue" },
        ] }
      : {}),
  };
  await db.databases.update(databaseId, { fields: [...database.fields, field], updatedAt: now() });
  return field;
}

export async function updateField(databaseId: string, fieldId: string, patch: Partial<DatabaseField>): Promise<void> {
  const database = await db.databases.get(databaseId);
  if (!database) throw new Error("数据库不存在");
  const fields = database.fields.map((field) => (field.id === fieldId ? { ...field, ...patch } : field));
  await db.databases.update(databaseId, { fields, updatedAt: now() });
}

export async function removeField(databaseId: string, fieldId: string): Promise<void> {
  const database = await db.databases.get(databaseId);
  if (!database) throw new Error("数据库不存在");
  if (database.fields.length <= 1) throw new Error("数据库至少需要保留一个字段");
  const fields = database.fields.filter((field) => field.id !== fieldId);
  await db.transaction("rw", [db.databases, db.records], async () => {
    await db.databases.update(databaseId, { fields, updatedAt: now() });
    await db.records.where("databaseId").equals(databaseId).modify((record) => {
      delete record.values[fieldId];
    });
  });
}

export async function addOption(databaseId: string, fieldId: string, name: string): Promise<SelectOption> {
  const database = await db.databases.get(databaseId);
  if (!database) throw new Error("数据库不存在");
  const field = database.fields.find((f) => f.id === fieldId);
  if (!field) throw new Error("字段不存在");
  const option: SelectOption = {
    id: createId("opt"),
    name: name || "新选项",
    color: OPTION_COLORS[(field.options?.length ?? 0) % OPTION_COLORS.length],
  };
  const fields = database.fields.map((f) =>
    f.id === fieldId ? { ...f, options: [...(f.options ?? []), option] } : f,
  );
  await db.databases.update(databaseId, { fields, updatedAt: now() });
  return option;
}

export async function updateOption(
  databaseId: string,
  fieldId: string,
  optionId: string,
  patch: Partial<SelectOption>,
): Promise<void> {
  const database = await db.databases.get(databaseId);
  if (!database) throw new Error("数据库不存在");
  const fields = database.fields.map((field) => {
    if (field.id !== fieldId) return field;
    return {
      ...field,
      options: (field.options ?? []).map((option) =>
        option.id === optionId ? { ...option, ...patch } : option,
      ),
    };
  });
  await db.databases.update(databaseId, { fields, updatedAt: now() });
}

export async function removeOption(databaseId: string, fieldId: string, optionId: string): Promise<void> {
  const database = await db.databases.get(databaseId);
  if (!database) throw new Error("数据库不存在");
  const fields = database.fields.map((field) =>
    field.id === fieldId
      ? { ...field, options: (field.options ?? []).filter((option) => option.id !== optionId) }
      : field,
  );
  await db.transaction("rw", [db.databases, db.records], async () => {
    await db.databases.update(databaseId, { fields, updatedAt: now() });
    await db.records.where("databaseId").equals(databaseId).modify((record) => {
      const value = record.values[fieldId];
      if (value === optionId) record.values[fieldId] = "";
      if (Array.isArray(value)) record.values[fieldId] = value.filter((v) => v !== optionId);
    });
  });
}

export async function createRecord(databaseId: string, values?: Record<string, CellValue>): Promise<DatabaseRecord> {
  const database = await db.databases.get(databaseId);
  if (!database) throw new Error("数据库不存在");
  const existing = await db.records.where("databaseId").equals(databaseId).toArray();
  const at = now();
  const record: DatabaseRecord = {
    id: createId("rec"),
    databaseId,
    values: { ...emptyValuesFor(database.fields), ...(values ?? {}) },
    order: existing.length === 0 ? 0 : Math.max(...existing.map((r) => r.order)) + 1,
    createdAt: at,
    updatedAt: at,
  };
  await db.records.add(record);
  return record;
}

export async function updateRecord(recordId: string, values: Record<string, CellValue>): Promise<void> {
  await db.records.update(recordId, { values, updatedAt: now() });
}

export async function patchRecordValues(recordId: string, patch: Record<string, CellValue>): Promise<void> {
  await db.records
    .where("id")
    .equals(recordId)
    .modify((record) => {
      Object.assign(record.values, patch);
      record.updatedAt = now();
    });
}

export async function deleteRecord(recordId: string): Promise<void> {
  await db.records.delete(recordId);
}

export async function duplicateRecord(recordId: string): Promise<DatabaseRecord | null> {
  const record = await db.records.get(recordId);
  if (!record) return null;
  const database = await db.databases.get(record.databaseId);
  if (!database) return null;
  const at = now();
  const copy: DatabaseRecord = {
    ...record,
    id: createId("rec"),
    values: JSON.parse(JSON.stringify(record.values)),
    order: record.order + 0.5,
    createdAt: at,
    updatedAt: at,
  };
  await db.transaction("rw", db.records, async () => {
    await db.records.add(copy);
    const all = await db.records.where("databaseId").equals(record.databaseId).toArray();
    all.sort((a, b) => a.order - b.order);
    for (let i = 0; i < all.length; i++) await db.records.update(all[i].id, { order: i });
  });
  return copy;
}

/** Clone a database attached to another page, remapping field/option ids. */
export async function cloneDatabaseForPage(sourcePageId: string, targetPageId: string): Promise<void> {
  const source = await getDatabaseByPage(sourcePageId);
  if (!source) return;
  const at = now();
  const fieldMap = new Map<string, string>();
  const optionMap = new Map<string, string>();
  const fields: DatabaseField[] = source.fields.map((field) => {
    const newId = createId("fld");
    fieldMap.set(field.id, newId);
    return {
      ...field,
      id: newId,
      options: field.options?.map((option) => {
        const optionId = createId("opt");
        optionMap.set(option.id, optionId);
        return { ...option, id: optionId };
      }),
    };
  });
  const copy: DatabaseModel = {
    ...source,
    id: createId("dbs"),
    pageId: targetPageId,
    name: source.name,
    fields,
    createdAt: at,
    updatedAt: at,
  };
  const records = await listRecords(source.id);
  await db.transaction("rw", [db.databases, db.records], async () => {
    await db.databases.add(copy);
    for (const record of records) {
      const values: Record<string, CellValue> = {};
      for (const [fieldId, value] of Object.entries(record.values)) {
        const newFieldId = fieldMap.get(fieldId);
        if (!newFieldId) continue;
        if (typeof value === "string" && optionMap.has(value)) values[newFieldId] = optionMap.get(value)!;
        else if (Array.isArray(value)) values[newFieldId] = value.map((v) => optionMap.get(v) ?? v);
        else values[newFieldId] = value;
      }
      await db.records.add({
        ...record,
        id: createId("rec"),
        databaseId: copy.id,
        values,
        createdAt: at,
        updatedAt: at,
      });
    }
  });
}

export async function deleteDatabaseForPage(pageId: string): Promise<void> {
  const database = await getDatabaseByPage(pageId);
  if (!database) return;
  await db.transaction("rw", [db.databases, db.records], async () => {
    await db.records.where("databaseId").equals(database.id).delete();
    await db.databases.delete(database.id);
  });
}