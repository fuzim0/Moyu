import {
  ArrowDownUp,
  ArrowUp,
  ArrowDown,
  CalendarDays,
  Columns3,
  Filter,
  Plus,
  Search,
  Table2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  CellValue,
  DatabaseField,
  DatabaseModel,
  DatabaseRecord,
  DatabaseViewState,
  FieldType,
  SelectOption,
  SortRule,
} from "../../types/models";
import type { Page } from "../../types/models";
import { useAppStore } from "../../state/store";
import {
  addField,
  createDatabase,
  createRecord,
  deleteRecord,
  duplicateRecord,
  getDatabaseByPage,
  listRecords,
  patchRecordValues,
  removeField,
  updateField,
} from "../../data/databases";
import { getPage } from "../../data/pages";
import { subscribeSync } from "../../data/syncHub";
import { eventTouches } from "../../data/http";
import { Menu, MenuItem } from "../../components/ui/Menu";
import { TableView } from "./TableView";
import { KanbanView } from "./KanbanView";
import { CalendarView } from "./CalendarView";
import { RecordPanel } from "./RecordPanel";
import { FieldDialog } from "./FieldDialog";
import {
  applyFilter,
  applySearch,
  applySort,
  firstDateField,
  firstSelectField,
  firstTextField,
  FILTER_OPERATORS,
  loadViewState,
  saveViewState,
} from "./viewUtils";

interface DatabasePageProps {
  page: Page;
}

type FieldDialogState = { mode: "add" } | { mode: "edit"; field: DatabaseField } | null;

export function DatabasePage({ page }: DatabasePageProps) {
  const pushToast = useAppStore((state) => state.pushToast);
  const requestConfirm = useAppStore((state) => state.requestConfirm);

  const [database, setDatabase] = useState<DatabaseModel | null>(null);
  const [records, setRecords] = useState<DatabaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewState, setViewState] = useState<DatabaseViewState>(() => loadViewState(page.id));
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [focusRecordId, setFocusRecordId] = useState<string | null>(null);
  const [fieldDialog, setFieldDialog] = useState<FieldDialogState>(null);
  const [remoteStale, setRemoteStale] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      let model = await getDatabaseByPage(page.id);
      if (!model) {
        const pageRow = await getPage(page.id);
        model = await createDatabase(page.id, pageRow?.title || "数据库");
      }
      const rows = await listRecords(model.id);
      setDatabase(model);
      setRecords(rows);
      setViewState((current) => {
        if (current.view === "kanban" && !current.groupFieldId) {
          return { ...current, groupFieldId: firstSelectField(model!)?.id ?? null };
        }
        if (current.view === "calendar" && !current.dateFieldId) {
          return { ...current, dateFieldId: firstDateField(model!)?.id ?? null };
        }
        return current;
      });
    } catch (error) {
      console.error("加载数据库失败", error);
      setLoadError(error instanceof Error ? error.message : "加载数据库失败");
    } finally {
      setLoading(false);
    }
  }, [page.id]);

  useEffect(() => {
    setViewState(loadViewState(page.id));
    void load();
  }, [load, page.id]);

  useEffect(() => {
    if (!database) return;
    saveViewState(database.id, viewState);
  }, [database, viewState]);

  useEffect(() => {
    if (selectedRecordId && !records.some((record) => record.id === selectedRecordId)) {
      setSelectedRecordId(null);
    }
  }, [records, selectedRecordId]);

  useEffect(() => {
    if (!database) return;
    return subscribeSync((event) => {
      const databaseChanged = eventTouches(event, "databases", database.id);
      const recordsChanged = event.tables.some((change) => change.table === "records");
      if (!databaseChanged && !recordsChanged) return;
      const editing =
        Boolean(selectedRecordId) ||
        Boolean(fieldDialog) ||
        Boolean(document.activeElement && document.activeElement.closest(".database-view"));
      if (editing) {
        setRemoteStale(true);
        return;
      }
      setRemoteStale(false);
      void load();
    });
  }, [database?.id, selectedRecordId, fieldDialog, load]);

  const patchView = (patch: Partial<DatabaseViewState>) => setViewState((current) => ({ ...current, ...patch }));

  const visibleRecords = useMemo(() => {
    if (!database) return [];
    const searched = applySearch(records, database.fields, viewState.search);
    const filtered = applyFilter(searched, database.fields, viewState.filter);
    return applySort(filtered, database.fields, viewState.sort);
  }, [database, records, viewState.search, viewState.filter, viewState.sort]);

  const selectedRecord = records.find((record) => record.id === selectedRecordId) ?? null;
  const primaryField = database ? firstTextField(database) : undefined;

  const switchView = (view: DatabaseViewState["view"]) => {
    if (!database) return;
    const patch: Partial<DatabaseViewState> = { view };
    if (view === "kanban" && !viewState.groupFieldId) {
      patch.groupFieldId = firstSelectField(database)?.id ?? null;
    }
    if (view === "calendar" && !viewState.dateFieldId) {
      patch.dateFieldId = firstDateField(database)?.id ?? null;
    }
    patchView(patch);
  };

  const handleUpdateCell = useCallback(
    async (recordId: string, fieldId: string, value: CellValue) => {
      setRecords((current) =>
        current.map((record) =>
          record.id === recordId ? { ...record, values: { ...record.values, [fieldId]: value } } : record,
        ),
      );
      try {
        await patchRecordValues(recordId, { [fieldId]: value });
      } catch (error) {
        console.error("保存单元格失败", error);
        pushToast("error", "保存失败，正在重新读取数据");
        await load();
      }
    },
    [load, pushToast],
  );

  const handleAddRecord = async (options: { optionId?: string; date?: string; open?: boolean } = {}) => {
    if (!database) return;
    const values: Record<string, CellValue> = {};
    const groupField =
      database.fields.find((field) => field.id === viewState.groupFieldId) ?? firstSelectField(database);
    if (options.optionId && groupField) values[groupField.id] = options.optionId;
    const dateField = database.fields.find((field) => field.id === viewState.dateFieldId) ?? firstDateField(database);
    if (options.date && dateField) values[dateField.id] = options.date;
    try {
      const record = await createRecord(database.id, values);
      setRecords((current) => [...current, record]);
      setFocusRecordId(record.id);
      if (options.open) setSelectedRecordId(record.id);
    } catch (error) {
      console.error("创建记录失败", error);
      pushToast("error", "创建记录失败");
    }
  };

  const handleDeleteRecord = async (recordId: string) => {
    const confirmed = await requestConfirm({
      title: "删除这条记录？",
      message: "记录删除后无法恢复，但不会影响页面中的其他内容。",
      confirmLabel: "删除记录",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await deleteRecord(recordId);
      setRecords((current) => current.filter((record) => record.id !== recordId));
      setSelectedRecordId(null);
      pushToast("success", "记录已删除");
    } catch (error) {
      console.error("删除记录失败", error);
      pushToast("error", "删除记录失败");
    }
  };

  const handleDuplicateRecord = async (recordId: string) => {
    try {
      const copy = await duplicateRecord(recordId);
      if (copy) {
        await load();
        pushToast("success", "已复制记录");
      }
    } catch (error) {
      console.error("复制记录失败", error);
      pushToast("error", "复制记录失败");
    }
  };

  const handleDeleteField = async (field: DatabaseField) => {
    if (!database) return;
    const confirmed = await requestConfirm({
      title: `删除字段「${field.name || "未命名字段"}」？`,
      message: "该字段在所有记录中的数据都会被删除，此操作无法撤销。",
      confirmLabel: "删除字段",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await removeField(database.id, field.id);
      if (viewState.filter?.fieldId === field.id) patchView({ filter: null });
      if (viewState.sort?.fieldId === field.id) patchView({ sort: null });
      if (viewState.groupFieldId === field.id) patchView({ groupFieldId: null });
      if (viewState.dateFieldId === field.id) patchView({ dateFieldId: null });
      setFieldDialog(null);
      await load();
      pushToast("success", "字段已删除");
    } catch (error) {
      console.error("删除字段失败", error);
      pushToast("error", error instanceof Error ? error.message : "删除字段失败");
    }
  };

  const handleSaveField = async (data: { name: string; type: FieldType; options?: SelectOption[] }) => {
    if (!database) return;
    try {
      if (fieldDialog?.mode === "edit") {
        await updateField(database.id, fieldDialog.field.id, {
          name: data.name || "未命名字段",
          ...(data.options ? { options: data.options } : {}),
        });
      } else {
        const created = await addField(database.id, data.type, data.name || undefined);
        if (data.options && data.options.length > 0) {
          await updateField(database.id, created.id, { options: data.options });
        }
        if (data.type === "select" || data.type === "multiSelect") {
          patchView({ groupFieldId: data.type === "select" ? created.id : viewState.groupFieldId });
        }
      }
      await load();
      pushToast("success", fieldDialog?.mode === "edit" ? "字段已更新" : "字段已添加");
    } catch (error) {
      console.error("保存字段失败", error);
      pushToast("error", "保存字段失败");
      throw error;
    }
  };

  if (loading) {
    return (
      <div className="database-view">
        <div className="db-loading">
          <div className="skeleton-line w-60" />
          <div className="skeleton-line w-90" />
          <div className="skeleton-line w-80" />
        </div>
      </div>
    );
  }

  if (loadError || !database) {
    return (
      <div className="database-view">
        <div className="db-empty tall">
          <p>数据库加载失败：{loadError ?? "未知错误"}</p>
          <button type="button" className="button" onClick={() => void load()}>
            重新加载
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="database-view">
      <div className="db-toolbar">
        <div className="view-tabs" role="tablist" aria-label="数据库视图">
          <button
            type="button"
            role="tab"
            aria-selected={viewState.view === "table"}
            className={`view-tab${viewState.view === "table" ? " active" : ""}`}
            onClick={() => switchView("table")}
          >
            <Table2 size={15} /> 表格
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewState.view === "kanban"}
            className={`view-tab${viewState.view === "kanban" ? " active" : ""}`}
            onClick={() => switchView("kanban")}
          >
            <Columns3 size={15} /> 看板
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewState.view === "calendar"}
            className={`view-tab${viewState.view === "calendar" ? " active" : ""}`}
            onClick={() => switchView("calendar")}
          >
            <CalendarDays size={15} /> 日历
          </button>
        </div>
        <div className="db-toolbar-right">
          <div className="search-field db-search">
            <Search size={14} />
            <input
              className="search-input"
              placeholder="搜索记录…"
              value={viewState.search}
              onChange={(event) => patchView({ search: event.target.value })}
            />
            {viewState.search ? (
              <button type="button" className="icon-button tiny" onClick={() => patchView({ search: "" })}>
                <X size={13} />
              </button>
            ) : null}
          </div>
          <Menu
            align="end"
            trigger={({ toggle }) => (
              <button
                type="button"
                className={`icon-button${viewState.filter ? " active" : ""}`}
                title="筛选"
                onClick={toggle}
              >
                <Filter size={16} />
                {viewState.filter ? <span className="control-dot" /> : null}
              </button>
            )}
          >
            {() => (
              <FilterControl
                fields={database.fields}
                filter={viewState.filter}
                onChange={(filter) => patchView({ filter })}
              />
            )}
          </Menu>
          <Menu
            align="end"
            trigger={({ toggle }) => (
              <button
                type="button"
                className={`icon-button${viewState.sort ? " active" : ""}`}
                title="排序"
                onClick={toggle}
              >
                <ArrowDownUp size={16} />
                {viewState.sort ? <span className="control-dot" /> : null}
              </button>
            )}
          >
            {() => (
              <SortControl
                fields={database.fields}
                sort={viewState.sort}
                onChange={(sort) => patchView({ sort })}
              />
            )}
          </Menu>
          <button type="button" className="button primary small" onClick={() => void handleAddRecord({ open: false })}>
            <Plus size={15} /> 新建记录
          </button>
        </div>
      </div>

      {remoteStale ? (
        <div className="db-sync-banner">
          <span>另一个窗口更新了这个数据库。</span>
          <button
            type="button"
            className="button small"
            onClick={() => {
              setRemoteStale(false);
              void load();
            }}
          >
            重新加载
          </button>
        </div>
      ) : null}
      <div className="db-surface">
        {viewState.view === "table" ? (
          <TableView
            database={database}
            records={visibleRecords}
            sort={viewState.sort}
            focusRecordId={focusRecordId}
            onUpdateCell={handleUpdateCell}
            onOpenRecord={setSelectedRecordId}
            onDeleteRecord={(recordId) => void handleDeleteRecord(recordId)}
            onDuplicateRecord={(recordId) => void handleDuplicateRecord(recordId)}
            onAddRecord={() => void handleAddRecord({ open: false })}
            onAddField={() => setFieldDialog({ mode: "add" })}
            onOpenField={(field) => setFieldDialog({ mode: "edit", field })}
            onDeleteField={(field) => void handleDeleteField(field)}
            onSort={(fieldId, direction) => patchView({ sort: { fieldId, direction } })}
          />
        ) : viewState.view === "kanban" ? (
          <KanbanView
            database={database}
            records={visibleRecords}
            groupFieldId={viewState.groupFieldId}
            onGroupFieldChange={(groupFieldId) => patchView({ groupFieldId })}
            onChangeGroup={(recordId, optionId) => {
              const groupField =
                database.fields.find((field) => field.id === viewState.groupFieldId) ?? firstSelectField(database);
              if (groupField) void handleUpdateCell(recordId, groupField.id, optionId);
            }}
            onOpenRecord={setSelectedRecordId}
            onAddRecord={(optionId) => void handleAddRecord({ optionId, open: true })}
            onAddField={() => setFieldDialog({ mode: "add" })}
            onUpdateCell={handleUpdateCell}
          />
        ) : (
          <CalendarView
            database={database}
            records={visibleRecords}
            dateFieldId={viewState.dateFieldId}
            onDateFieldChange={(dateFieldId) => patchView({ dateFieldId })}
            onOpenRecord={setSelectedRecordId}
            onAddRecordOn={(date) => void handleAddRecord({ date, open: true })}
            onAddField={() => setFieldDialog({ mode: "add" })}
          />
        )}
      </div>

      <div className="db-footer">
        <span>{visibleRecords.length} 条记录</span>
        <span className="db-footer-sep">·</span>
        <span>{database.fields.length} 个字段</span>
        {viewState.filter || viewState.sort || viewState.search ? (
          <button
            type="button"
            className="link-button"
            onClick={() => patchView({ filter: null, sort: null, search: "" })}
          >
            清除筛选与排序
          </button>
        ) : null}
      </div>

      {selectedRecord ? (
        <RecordPanel
          database={database}
          record={selectedRecord}
          onUpdateCell={(fieldId, value) => void handleUpdateCell(selectedRecord.id, fieldId, value)}
          onDelete={() => void handleDeleteRecord(selectedRecord.id)}
          onDuplicate={() => void handleDuplicateRecord(selectedRecord.id)}
          onClose={() => setSelectedRecordId(null)}
        />
      ) : null}

      <FieldDialog
        open={Boolean(fieldDialog)}
        mode={fieldDialog?.mode ?? "add"}
        field={fieldDialog?.mode === "edit" ? fieldDialog.field : undefined}
        onClose={() => setFieldDialog(null)}
        onSave={handleSaveField}
        onDelete={
          fieldDialog?.mode === "edit" ? () => handleDeleteField(fieldDialog.field) : undefined
        }
      />
    </div>
  );
}

function FilterControl({
  fields,
  filter,
  onChange,
}: {
  fields: DatabaseField[];
  filter: DatabaseViewState["filter"];
  onChange: (filter: DatabaseViewState["filter"]) => void;
}) {
  const fallbackField = fields[0];
  const field = fields.find((item) => item.id === filter?.fieldId) ?? fallbackField;
  if (!field) return null;
  const operators = FILTER_OPERATORS[field.type] ?? FILTER_OPERATORS.text;

  if (!filter) {
    return (
      <div className="control-panel">
        <div className="control-title">筛选记录</div>
        <button
          type="button"
          className="button small"
          onClick={() =>
            onChange({ fieldId: field.id, operator: operators[0].value, value: "" })
          }
        >
          <Plus size={14} /> 添加筛选条件
        </button>
        <p className="control-hint">筛选只影响当前视图，不会修改数据。</p>
      </div>
    );
  }

  const needsValue = filter.operator === "contains" || filter.operator === "equals";
  return (
    <div className="control-panel">
      <div className="control-title">筛选记录</div>
      <div className="control-row">
        <select
          className="input small"
          value={filter.fieldId}
          onChange={(event) => {
            const nextField = fields.find((item) => item.id === event.target.value);
            const nextOperators = nextField ? FILTER_OPERATORS[nextField.type] ?? FILTER_OPERATORS.text : operators;
            onChange({ fieldId: event.target.value, operator: nextOperators[0].value, value: "" });
          }}
        >
          {fields.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name || "未命名字段"}
            </option>
          ))}
        </select>
        <select
          className="input small"
          value={filter.operator}
          onChange={(event) =>
            onChange({ ...filter, operator: event.target.value as NonNullable<typeof filter>["operator"] })
          }
        >
          {operators.map((operator) => (
            <option key={operator.value} value={operator.value}>
              {operator.label}
            </option>
          ))}
        </select>
      </div>
      {needsValue ? (
        field.type === "select" ? (
          <select
            className="input small"
            value={filter.value}
            onChange={(event) => onChange({ ...filter, value: event.target.value })}
          >
            <option value="">选择选项…</option>
            {(field.options ?? []).map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        ) : (
          <input
            className="input small"
            type={field.type === "date" ? "date" : field.type === "number" ? "number" : "text"}
            placeholder="筛选值"
            value={filter.value}
            onChange={(event) => onChange({ ...filter, value: event.target.value })}
          />
        )
      ) : null}
      <button type="button" className="button ghost small" onClick={() => onChange(null)}>
        <X size={13} /> 清除筛选
      </button>
    </div>
  );
}

function SortControl({
  fields,
  sort,
  onChange,
}: {
  fields: DatabaseField[];
  sort: SortRule | null;
  onChange: (sort: SortRule | null) => void;
}) {
  const fallback = fields[0];
  if (!fallback) return null;
  if (!sort) {
    return (
      <div className="control-panel">
        <div className="control-title">排序</div>
        <button
          type="button"
          className="button small"
          onClick={() => onChange({ fieldId: fallback.id, direction: "asc" })}
        >
          <Plus size={14} /> 添加排序规则
        </button>
        <p className="control-hint">排序只影响当前视图。</p>
      </div>
    );
  }
  return (
    <div className="control-panel">
      <div className="control-title">排序</div>
      <select
        className="input small"
        value={sort.fieldId}
        onChange={(event) => onChange({ ...sort, fieldId: event.target.value })}
      >
        {fields.map((field) => (
          <option key={field.id} value={field.id}>
            {field.name || "未命名字段"}
          </option>
        ))}
      </select>
      <div className="segment-control">
        <button
          type="button"
          className={sort.direction === "asc" ? "active" : ""}
          onClick={() => onChange({ ...sort, direction: "asc" })}
        >
          <ArrowUp size={14} /> 升序
        </button>
        <button
          type="button"
          className={sort.direction === "desc" ? "active" : ""}
          onClick={() => onChange({ ...sort, direction: "desc" })}
        >
          <ArrowDown size={14} /> 降序
        </button>
      </div>
      <button type="button" className="button ghost small" onClick={() => onChange(null)}>
        <X size={13} /> 清除排序
      </button>
    </div>
  );
}