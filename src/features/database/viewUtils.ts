import type {
  CellValue,
  DatabaseField,
  DatabaseModel,
  DatabaseRecord,
  DatabaseViewState,
  SelectOption,
  SortRule,
} from "../../types/models";
import { todayISO } from "../../lib/time";

const VIEW_PREFIX = "moyu:view:";

export const DEFAULT_VIEW_STATE: DatabaseViewState = {
  view: "table",
  sort: null,
  filter: null,
  groupFieldId: null,
  dateFieldId: null,
  search: "",
};

export function loadViewState(databaseId: string): DatabaseViewState {
  try {
    const raw = localStorage.getItem(`${VIEW_PREFIX}${databaseId}`);
    if (!raw) return { ...DEFAULT_VIEW_STATE };
    const parsed = JSON.parse(raw) as Partial<DatabaseViewState>;
    return { ...DEFAULT_VIEW_STATE, ...parsed };
  } catch {
    return { ...DEFAULT_VIEW_STATE };
  }
}

export function saveViewState(databaseId: string, state: DatabaseViewState): void {
  try {
    localStorage.setItem(`${VIEW_PREFIX}${databaseId}`, JSON.stringify(state));
  } catch {
    /* non fatal */
  }
}

export function firstSelectField(database: DatabaseModel): DatabaseField | undefined {
  return database.fields.find((field) => field.type === "select" || field.type === "multiSelect");
}

export function firstDateField(database: DatabaseModel): DatabaseField | undefined {
  return database.fields.find((field) => field.type === "date");
}

export function firstTextField(database: DatabaseModel): DatabaseField | undefined {
  return database.fields.find((field) => field.type === "text") ?? database.fields[0];
}

export function optionById(field: DatabaseField, optionId: string): SelectOption | undefined {
  return field.options?.find((option) => option.id === optionId);
}

export function cellText(field: DatabaseField, value: CellValue | undefined): string {
  if (value === null || value === undefined) return "";
  switch (field.type) {
    case "checkbox":
      return value ? "已完成" : "未完成";
    case "select":
      return optionById(field, String(value))?.name ?? "";
    case "multiSelect":
      return Array.isArray(value)
        ? value.map((id) => optionById(field, String(id))?.name ?? "").filter(Boolean).join("、")
        : "";
    case "date":
      return String(value);
    default:
      return String(value);
  }
}

export function recordTitle(database: DatabaseModel, record: DatabaseRecord): string {
  const field = firstTextField(database);
  if (!field) return "未命名记录";
  const value = record.values[field.id];
  return typeof value === "string" && value.trim() ? value : "未命名记录";
}

export function formatDateLabel(value: string): string {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

export function applyFilter(
  records: DatabaseRecord[],
  fields: DatabaseField[],
  filter: DatabaseViewState["filter"],
): DatabaseRecord[] {
  if (!filter) return records;
  const field = fields.find((item) => item.id === filter.fieldId);
  if (!field) return records;
  const value = filter.value;
  return records.filter((record) => {
    const current = record.values[field.id];
    if (filter.operator === "isEmpty") {
      return current === null || current === undefined || current === "" || (Array.isArray(current) && current.length === 0);
    }
    if (filter.operator === "notEmpty") {
      return !(current === null || current === undefined || current === "" || (Array.isArray(current) && current.length === 0));
    }
    if (filter.operator === "isChecked") return Boolean(current);
    if (filter.operator === "isNotChecked") return !current;
    if (filter.operator === "contains") {
      return cellText(field, current).toLowerCase().includes(value.toLowerCase());
    }
    if (filter.operator === "equals") {
      if (field.type === "select") return String(current ?? "") === value;
      if (field.type === "date") return String(current ?? "") === value;
      return cellText(field, current).toLowerCase() === value.toLowerCase();
    }
    return true;
  });
}

export function applySort(
  records: DatabaseRecord[],
  fields: DatabaseField[],
  sort: SortRule | null,
): DatabaseRecord[] {
  if (!sort) return records;
  const field = fields.find((item) => item.id === sort.fieldId);
  if (!field) return records;
  const direction = sort.direction === "asc" ? 1 : -1;
  return [...records].sort((a, b) => {
    const left = a.values[field.id];
    const right = b.values[field.id];
    const leftEmpty = left === null || left === undefined || left === "";
    const rightEmpty = right === null || right === undefined || right === "";
    if (leftEmpty && rightEmpty) return a.order - b.order;
    if (leftEmpty) return 1;
    if (rightEmpty) return -1;
    if (field.type === "number") return (Number(left) - Number(right)) * direction;
    if (field.type === "checkbox") return (Number(Boolean(left)) - Number(Boolean(right))) * direction;
    if (field.type === "date") return String(left).localeCompare(String(right)) * direction;
    return cellText(field, left).localeCompare(cellText(field, right), "zh-CN") * direction;
  });
}

export function applySearch(
  records: DatabaseRecord[],
  fields: DatabaseField[],
  search: string,
): DatabaseRecord[] {
  const q = search.trim().toLowerCase();
  if (!q) return records;
  return records.filter((record) =>
    fields.some((field) => cellText(field, record.values[field.id]).toLowerCase().includes(q)),
  );
}

export function recordsForDay(records: DatabaseRecord[], field: DatabaseField, day: string): DatabaseRecord[] {
  return records.filter((record) => {
    const value = record.values[field.id];
    return typeof value === "string" && value === day;
  });
}

export function monthGrid(year: number, month: number): { date: string; inMonth: boolean; isToday: boolean }[] {
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday-first
  const start = new Date(year, month, 1 - startOffset);
  const cells: { date: string; inMonth: boolean; isToday: boolean }[] = [];
  const today = todayISO();
  for (let i = 0; i < 42; i++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    cells.push({ date: iso, inMonth: date.getMonth() === month, isToday: iso === today });
  }
  return cells;
}

export const FILTER_OPERATORS: Record<string, { value: NonNullable<DatabaseViewState["filter"]>["operator"]; label: string }[]> = {
  text: [
    { value: "contains", label: "包含" },
    { value: "equals", label: "等于" },
    { value: "notEmpty", label: "不为空" },
    { value: "isEmpty", label: "为空" },
  ],
  number: [
    { value: "equals", label: "等于" },
    { value: "notEmpty", label: "不为空" },
    { value: "isEmpty", label: "为空" },
  ],
  date: [
    { value: "equals", label: "是" },
    { value: "notEmpty", label: "已设置" },
    { value: "isEmpty", label: "未设置" },
  ],
  checkbox: [
    { value: "isChecked", label: "已勾选" },
    { value: "isNotChecked", label: "未勾选" },
  ],
  select: [
    { value: "equals", label: "是" },
    { value: "isEmpty", label: "未选择" },
  ],
  multiSelect: [
    { value: "contains", label: "包含" },
    { value: "isEmpty", label: "未选择" },
  ],
};
