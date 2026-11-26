import { ArrowDown, ArrowUp, Copy, MoreHorizontal, Plus, Settings2, Trash2, Type, Hash, CalendarDays, CheckSquare, CircleDot, Tags } from "lucide-react";
import { Menu, MenuItem, MenuSeparator } from "../../components/ui/Menu";
import type { CellValue, DatabaseField, DatabaseModel, DatabaseRecord, SortRule } from "../../types/models";
import { DatabaseCell } from "./cells";
import { formatDateLabel, recordTitle } from "./viewUtils";

export function FieldTypeIcon({ type }: { type: DatabaseField["type"] }) {
  const size = 13;
  switch (type) {
    case "number":
      return <Hash size={size} />;
    case "date":
      return <CalendarDays size={size} />;
    case "checkbox":
      return <CheckSquare size={size} />;
    case "select":
      return <CircleDot size={size} />;
    case "multiSelect":
      return <Tags size={size} />;
    default:
      return <Type size={size} />;
  }
}

interface TableViewProps {
  database: DatabaseModel;
  records: DatabaseRecord[];
  sort: SortRule | null;
  focusRecordId: string | null;
  onUpdateCell: (recordId: string, fieldId: string, value: CellValue) => void;
  onOpenRecord: (recordId: string) => void;
  onDeleteRecord: (recordId: string) => void;
  onDuplicateRecord: (recordId: string) => void;
  onAddRecord: () => void;
  onAddField: () => void;
  onOpenField: (field: DatabaseField) => void;
  onDeleteField: (field: DatabaseField) => void;
  onSort: (fieldId: string, direction: "asc" | "desc") => void;
}

export function TableView({
  database,
  records,
  sort,
  focusRecordId,
  onUpdateCell,
  onOpenRecord,
  onDeleteRecord,
  onDuplicateRecord,
  onAddRecord,
  onAddField,
  onOpenField,
  onDeleteField,
  onSort,
}: TableViewProps) {
  return (
    <div className="table-view">
      <div className="table-scroll">
        <table className="db-table">
          <thead>
            <tr>
              <th className="row-gutter" />
              {database.fields.map((field, fieldIndex) => (
                <th key={field.id} style={{ width: field.width ?? 180, minWidth: field.width ?? 140 }}>
                  <Menu
                    className="field-header-menu"
                    trigger={({ toggle }) => (
                      <button type="button" className="field-header" onClick={toggle}>
                        <span className={`field-type-icon${sort?.fieldId === field.id ? " sorted" : ""}`}>
                          <FieldTypeIcon type={field.type} />
                        </span>
                        <span className="field-name">{field.name || "未命名字段"}</span>
                        {sort?.fieldId === field.id ? (
                          <span className="sort-arrow">
                            {sort.direction === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
                          </span>
                        ) : null}
                      </button>
                    )}
                  >
                    {(close) => (
                      <>
                        <MenuItem
                          icon={<Settings2 size={15} />}
                          label="字段设置"
                          onClick={() => {
                            close();
                            onOpenField(field);
                          }}
                        />
                        <MenuItem
                          icon={<ArrowUp size={15} />}
                          label="升序排列"
                          onClick={() => {
                            close();
                            onSort(field.id, "asc");
                          }}
                        />
                        <MenuItem
                          icon={<ArrowDown size={15} />}
                          label="降序排列"
                          onClick={() => {
                            close();
                            onSort(field.id, "desc");
                          }}
                        />
                        <MenuSeparator />
                        <MenuItem
                          icon={<Trash2 size={15} />}
                          label="删除字段"
                          danger
                          onClick={() => {
                            close();
                            onDeleteField(field);
                          }}
                        />
                      </>
                    )}
                  </Menu>
                </th>
              ))}
              <th className="add-field-header">
                <button type="button" className="add-field-button" onClick={onAddField} title="添加字段">
                  <Plus size={15} /> 字段
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {records.map((record) => (
              <tr key={record.id} onDoubleClick={() => onOpenRecord(record.id)}>
                <td className="row-gutter">
                  <Menu
                    align="start"
                    trigger={({ toggle }) => (
                      <button type="button" className="row-menu-button" onClick={toggle} title="记录操作">
                        <MoreHorizontal size={15} />
                      </button>
                    )}
                  >
                    {(close) => (
                      <>
                        <MenuItem
                          icon={<Type size={15} />}
                          label="打开记录"
                          onClick={() => {
                            close();
                            onOpenRecord(record.id);
                          }}
                        />
                        <MenuItem
                          icon={<Copy size={15} />}
                          label="复制记录"
                          onClick={() => {
                            close();
                            onDuplicateRecord(record.id);
                          }}
                        />
                        <MenuSeparator />
                        <MenuItem
                          icon={<Trash2 size={15} />}
                          label="删除记录"
                          danger
                          onClick={() => {
                            close();
                            onDeleteRecord(record.id);
                          }}
                        />
                      </>
                    )}
                  </Menu>
                </td>
                {database.fields.map((field, fieldIndex) => (
                  <td key={field.id} className={fieldIndex === 0 ? "primary-cell" : ""}>
                    <DatabaseCell
                      field={field}
                      value={record.values[field.id] ?? null}
                      onChange={(value) => onUpdateCell(record.id, field.id, value)}
                      autoFocus={fieldIndex === 0 && focusRecordId === record.id}
                    />
                  </td>
                ))}
                <td className="add-field-cell" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {records.length === 0 ? (
        <div className="db-empty">
          <p>还没有记录。把第一条任务、想法或条目写下来吧。</p>
          <button type="button" className="button primary" onClick={onAddRecord}>
            <Plus size={16} /> 添加第一条记录
          </button>
        </div>
      ) : null}
      <button type="button" className="add-row-button" onClick={onAddRecord}>
        <Plus size={15} /> 新建记录
      </button>
      <div className="db-hint">
        双击记录可打开详情 · {records.length} 条记录
        {database.fields.some((field) => field.type === "date")
          ? ""
          : ""}
      </div>
    </div>
  );
}
