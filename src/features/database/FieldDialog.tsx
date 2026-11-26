import { Plus, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createId } from "../../lib/id";
import type { DatabaseField, FieldType, SelectOption } from "../../types/models";
import { Modal } from "../../components/ui/Modal";

const FIELD_TYPES: { type: FieldType; label: string; hint: string }[] = [
  { type: "text", label: "文本", hint: "标题、备注、任意文字" },
  { type: "number", label: "数字", hint: "数值、时长、金额" },
  { type: "date", label: "日期", hint: "截止日期、日程" },
  { type: "checkbox", label: "复选框", hint: "完成 / 未完成" },
  { type: "select", label: "单选", hint: "从一组选项中选一个" },
  { type: "multiSelect", label: "多选", hint: "可以选择多个标签" },
];

const OPTION_COLORS = ["gray", "blue", "green", "amber", "red", "purple"];

interface FieldDialogProps {
  open: boolean;
  mode: "add" | "edit";
  field?: DatabaseField;
  onClose: () => void;
  onSave: (data: { name: string; type: FieldType; options?: SelectOption[] }) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
}

export function FieldDialog({ open, mode, field, onClose, onSave, onDelete }: FieldDialogProps) {
  const [name, setName] = useState("");
  const [type, setType] = useState<FieldType>("text");
  const [options, setOptions] = useState<SelectOption[]>([]);
  const [newOption, setNewOption] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(field?.name ?? "");
    setType(field?.type ?? "text");
    setOptions(field?.options ? field.options.map((option) => ({ ...option })) : []);
    setNewOption("");
  }, [open, field]);

  const isChoice = type === "select" || type === "multiSelect";

  const addOption = () => {
    const trimmed = newOption.trim();
    if (!trimmed) return;
    setOptions((current) => [
      ...current,
      { id: createId("opt"), name: trimmed, color: OPTION_COLORS[current.length % OPTION_COLORS.length] },
    ]);
    setNewOption("");
  };

  const save = async () => {
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        type,
        options: isChoice ? options : undefined,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "add" ? "添加字段" : "字段设置"}
      subtitle={mode === "add" ? "字段决定了这一列可以记录什么。" : "修改名称、选项或删除字段。"}
      width={520}
      footer={
        <>
          {mode === "edit" && onDelete ? (
            <button type="button" className="button danger-ghost" onClick={() => void onDelete()}>
              <Trash2 size={15} /> 删除字段
            </button>
          ) : null}
          <span className="footer-spacer" />
          <button type="button" className="button ghost" onClick={onClose}>
            取消
          </button>
          <button type="button" className="button primary" onClick={() => void save()} disabled={saving}>
            {saving ? "保存中…" : mode === "add" ? "添加字段" : "保存"}
          </button>
        </>
      }
    >
      <div className="field-form">
        <label className="form-label">
          字段名称
          <input
            className="input"
            value={name}
            placeholder={FIELD_TYPES.find((item) => item.type === type)?.label}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void save();
            }}
            autoFocus
          />
        </label>
        {mode === "add" ? (
          <div className="field-type-grid">
            {FIELD_TYPES.map((item) => (
              <button
                type="button"
                key={item.type}
                className={`field-type-card${type === item.type ? " active" : ""}`}
                onClick={() => {
                  setType(item.type);
                  if (mode === "add" && (item.type === "select" || item.type === "multiSelect") && options.length === 0) {
                    setOptions([
                      { id: createId("opt"), name: "选项 1", color: "gray" },
                      { id: createId("opt"), name: "选项 2", color: "blue" },
                    ]);
                  }
                }}
              >
                <span className="field-type-name">{item.label}</span>
                <span className="field-type-hint">{item.hint}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="form-label">
            字段类型
            <div className="field-type-readonly">{FIELD_TYPES.find((item) => item.type === type)?.label}</div>
          </div>
        )}
        {isChoice ? (
          <div className="option-editor">
            <div className="form-label">选项</div>
            <div className="option-list">
              {options.map((option) => (
                <div className="option-row" key={option.id}>
                  <select
                    className={`option-color color-${option.color}`}
                    value={option.color}
                    onChange={(event) =>
                      setOptions((current) =>
                        current.map((item) => (item.id === option.id ? { ...item, color: event.target.value } : item)),
                      )
                    }
                    title="选项颜色"
                  >
                    {OPTION_COLORS.map((color) => (
                      <option key={color} value={color}>
                        {color}
                      </option>
                    ))}
                  </select>
                  <input
                    className="input small"
                    value={option.name}
                    onChange={(event) =>
                      setOptions((current) =>
                        current.map((item) => (item.id === option.id ? { ...item, name: event.target.value } : item)),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="icon-button"
                    title="删除选项"
                    onClick={() => setOptions((current) => current.filter((item) => item.id !== option.id))}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
            <div className="option-add-row">
              <input
                className="input small"
                value={newOption}
                placeholder="新选项名称"
                onChange={(event) => setNewOption(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addOption();
                  }
                }}
              />
              <button type="button" className="button ghost small" onClick={addOption}>
                <Plus size={14} /> 添加
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}