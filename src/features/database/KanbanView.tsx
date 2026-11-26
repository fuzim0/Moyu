import { CalendarDays, GripVertical, Plus } from "lucide-react";
import { useState } from "react";
import type { CellValue, DatabaseField, DatabaseModel, DatabaseRecord } from "../../types/models";
import { OptionChip } from "./cells";
import { firstSelectField, formatDateLabel, optionById, recordTitle } from "./viewUtils";

interface KanbanViewProps {
  database: DatabaseModel;
  records: DatabaseRecord[];
  groupFieldId: string | null;
  onGroupFieldChange: (fieldId: string) => void;
  onChangeGroup: (recordId: string, optionId: string) => void;
  onOpenRecord: (recordId: string) => void;
  onAddRecord: (optionId?: string) => void;
  onAddField: () => void;
  onUpdateCell: (recordId: string, fieldId: string, value: CellValue) => void;
}

export function KanbanView({
  database,
  records,
  groupFieldId,
  onGroupFieldChange,
  onChangeGroup,
  onOpenRecord,
  onAddRecord,
  onAddField,
  onUpdateCell,
}: KanbanViewProps) {
  const fields = database.fields;
  const selectFields = fields.filter((field) => field.type === "select");
  const groupField = fields.find((field) => field.id === groupFieldId) ?? firstSelectField(database);
  const [dragOver, setDragOver] = useState<string | null>(null);

  if (!groupField) {
    return (
      <div className="db-empty tall">
        <p>看板需要一个单选字段来作为分组依据。</p>
        <button type="button" className="button" onClick={onAddField}>
          添加单选字段
        </button>
      </div>
    );
  }

  const options = groupField.options ?? [];
  const columns = [
    ...options.map((option) => ({
      id: option.id,
      name: option.name,
      color: option.color,
      records: records.filter((record) => record.values[groupField.id] === option.id),
    })),
    {
      id: "",
      name: "未分组",
      color: "gray",
      records: records.filter((record) => {
        const value = record.values[groupField.id];
        return !value || !optionById(groupField, String(value));
      }),
    },
  ];

  const dateField = fields.find((field) => field.type === "date");
  const priorityField = fields.find((field) => field.type === "select" && field.id !== groupField.id);
  const primaryField = fields.find((field) => field.type === "text") ?? fields[0];

  return (
    <div className="kanban-view">
      <div className="kanban-toolbar">
        <span className="kanban-label">分组依据</span>
        <select
          className="input small"
          value={groupField.id}
          onChange={(event) => onGroupFieldChange(event.target.value)}
        >
          {selectFields.map((field) => (
            <option key={field.id} value={field.id}>
              {field.name}
            </option>
          ))}
        </select>
      </div>
      <div className="kanban-board">
        {columns.map((column) => (
          <div
            key={column.id || "ungrouped"}
            className={`kanban-column${dragOver === (column.id || "ungrouped") ? " drag-over" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setDragOver(column.id || "ungrouped");
            }}
            onDragLeave={() => setDragOver(null)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(null);
              const recordId = event.dataTransfer.getData("text/moyu-record");
              if (recordId) onChangeGroup(recordId, column.id);
            }}
          >
            <div className="kanban-column-header">
              <span className="kanban-column-dot" data-color={column.color} />
              <span className="kanban-column-title">{column.name}</span>
              <span className="kanban-column-count">{column.records.length}</span>
              <button
                type="button"
                className="icon-button tiny"
                title="在此分组中新建记录"
                onClick={() => onAddRecord(column.id || undefined)}
              >
                <Plus size={14} />
              </button>
            </div>
            <div className="kanban-column-body">
              {column.records.map((record) => {
                const title = recordTitle(database, record);
                const dateValue = dateField ? record.values[dateField.id] : null;
                const priority = priorityField ? optionById(priorityField, String(record.values[priorityField.id] ?? "")) : undefined;
                return (
                  <div
                    key={record.id}
                    className="kanban-card"
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/moyu-record", record.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onClick={() => onOpenRecord(record.id)}
                  >
                    <div className="kanban-card-top">
                      <GripVertical size={13} className="kanban-grip" />
                      <span className="kanban-card-title">{title}</span>
                    </div>
                    <div className="kanban-card-meta">
                      {priority ? <OptionChip option={priority} /> : null}
                      {typeof dateValue === "string" && dateValue ? (
                        <span className="kanban-date">
                          <CalendarDays size={12} /> {formatDateLabel(dateValue)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
              {column.records.length === 0 ? (
                <button
                  type="button"
                  className="kanban-empty"
                  onClick={() => onAddRecord(column.id || undefined)}
                >
                  <Plus size={13} /> 添加记录
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}