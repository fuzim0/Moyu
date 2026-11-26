import { Copy, Trash2, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { CellValue, DatabaseField, DatabaseModel, DatabaseRecord } from "../../types/models";
import { DatabaseCell } from "./cells";
import { FieldTypeIcon } from "./TableView";
import { formatDateTime } from "../../lib/time";
import { firstTextField, recordTitle } from "./viewUtils";

interface RecordPanelProps {
  database: DatabaseModel;
  record: DatabaseRecord;
  onUpdateCell: (fieldId: string, value: CellValue) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onClose: () => void;
}

export function RecordPanel({ database, record, onUpdateCell, onDelete, onDuplicate, onClose }: RecordPanelProps) {
  const fields = database.fields;
  const titleField = firstTextField(database);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (titleField && !String(record.values[titleField.id] ?? "").trim()) {
      window.setTimeout(() => titleRef.current?.focus(), 80);
    }
  }, [record.id, titleField?.id]);

  return (
    <div className="record-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="record-drawer" role="dialog" aria-label="记录详情">
        <div className="record-drawer-header">
          <span className="record-drawer-label">记录详情</span>
          <div className="record-drawer-actions">
            <button type="button" className="icon-button" title="复制记录" onClick={onDuplicate}>
              <Copy size={16} />
            </button>
            <button type="button" className="icon-button" title="删除记录" onClick={onDelete}>
              <Trash2 size={16} />
            </button>
            <button type="button" className="icon-button" title="关闭" onClick={onClose}>
              <X size={17} />
            </button>
          </div>
        </div>
        <div className="record-drawer-body">
          <div className="record-title-block">
            <p className="record-eyebrow">{recordTitle(database, record)}</p>
            {titleField ? (
              <input
                ref={titleRef}
                className="record-title-input"
                value={String(record.values[titleField.id] ?? "")}
                placeholder="未命名记录"
                onChange={(event) => onUpdateCell(titleField.id, event.target.value)}
              />
            ) : null}
          </div>
          <div className="record-fields">
            {fields
              .filter((field) => field.id !== titleField?.id)
              .map((field) => (
                <div className="record-field" key={field.id}>
                  <div className="record-field-label">
                    <FieldTypeIcon type={field.type} />
                    <span>{field.name || "未命名字段"}</span>
                  </div>
                  <div className="record-field-input">
                    <DatabaseCell
                      field={field}
                      value={record.values[field.id] ?? null}
                      onChange={(value) => onUpdateCell(field.id, value)}
                    />
                  </div>
                </div>
              ))}
          </div>
          <div className="record-meta">
            <span>创建于 {formatDateTime(record.createdAt)}</span>
            <span>更新于 {formatDateTime(record.updatedAt)}</span>
          </div>
        </div>
      </aside>
    </div>
  );
}