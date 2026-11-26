import { Check, Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Menu, MenuItem } from "../../components/ui/Menu";
import type { CellValue, DatabaseField, SelectOption } from "../../types/models";
import { formatDateLabel, optionById } from "./viewUtils";

export interface CellProps {
  field: DatabaseField;
  value: CellValue;
  onChange: (value: CellValue) => void;
  autoFocus?: boolean;
  placeholder?: string;
  disabled?: boolean;
}

export function OptionChip({ option }: { option: SelectOption }) {
  return <span className={`chip color-${option.color || "gray"}`}>{option.name}</span>;
}

function TextCell({ field, value, onChange, autoFocus, placeholder, disabled }: CellProps) {
  const [draft, setDraft] = useState(String(value ?? ""));
  const timer = useRef<number | null>(null);
  const lastSaved = useRef(String(value ?? ""));

  useEffect(() => {
    const next = String(value ?? "");
    if (next !== lastSaved.current) {
      setDraft(next);
      lastSaved.current = next;
    }
  }, [value]);

  const commit = (next: string) => {
    if (next === lastSaved.current) return;
    lastSaved.current = next;
    onChange(next);
  };

  return (
    <input
      className={`cell-input${field.type === "number" ? " number-input" : ""}`}
      value={draft}
      placeholder={placeholder ?? (field.type === "number" ? "0" : "")}
      inputMode={field.type === "number" ? "decimal" : "text"}
      autoFocus={autoFocus}
      disabled={disabled}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => commit(next), 380);
      }}
      onBlur={() => {
        if (timer.current) window.clearTimeout(timer.current);
        commit(draft);
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function NumberCell({ field, value, onChange, autoFocus, disabled }: CellProps) {
  return (
    <TextCell
      field={field}
      value={value}
      onChange={(next) => {
        const trimmed = String(next).trim();
        if (trimmed === "") onChange(null);
        else {
          const parsed = Number(trimmed);
          onChange(Number.isFinite(parsed) ? parsed : null);
        }
      }}
      autoFocus={autoFocus}
      disabled={disabled}
    />
  );
}

function DateCell({ field, value, onChange, autoFocus, disabled }: CellProps) {
  return (
    <div className="date-cell">
      <input
        type="date"
        className="cell-input"
        value={typeof value === "string" ? value : ""}
        autoFocus={autoFocus}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value || null)}
      />
      {typeof value === "string" && value ? <span className="date-label">{formatDateLabel(value)}</span> : null}
    </div>
  );
}

function CheckboxCell({ value, onChange, disabled }: CellProps) {
  return (
    <button
      type="button"
      className={`db-checkbox${value ? " checked" : ""}`}
      disabled={disabled}
      onClick={() => onChange(!value)}
      aria-pressed={Boolean(value)}
      aria-label={value ? "取消完成" : "标记完成"}
    >
      {value ? <Check size={13} /> : null}
    </button>
  );
}

function SelectCell({ field, value, onChange, disabled }: CellProps) {
  const selected = optionById(field, String(value ?? ""));
  return (
    <Menu
      className="select-cell"
      trigger={({ toggle }) => (
        <button type="button" className={`cell-select-trigger${selected ? "" : " empty"}`} onClick={toggle} disabled={disabled}>
          {selected ? <OptionChip option={selected} /> : <span className="cell-placeholder">选择…</span>}
        </button>
      )}
    >
      {(close) => (
        <>
          {(field.options ?? []).map((option) => (
            <MenuItem
              key={option.id}
              active={selected?.id === option.id}
              label={<OptionChip option={option} />}
              onClick={() => {
                onChange(option.id);
                close();
              }}
            />
          ))}
          {selected ? (
            <MenuItem
              label="清除选择"
              icon={<Minus size={14} />}
              onClick={() => {
                onChange("");
                close();
              }}
            />
          ) : null}
        </>
      )}
    </Menu>
  );
}

function MultiSelectCell({ field, value, onChange, disabled }: CellProps) {
  const selectedIds = Array.isArray(value) ? value.map(String) : [];
  const options = field.options ?? [];
  return (
    <Menu
      className="select-cell"
      trigger={({ toggle }) => (
        <button type="button" className="cell-select-trigger multi" onClick={toggle} disabled={disabled}>
          {selectedIds.length === 0 ? (
            <span className="cell-placeholder">选择…</span>
          ) : (
            selectedIds.slice(0, 2).map((id) => {
              const option = optionById(field, id);
              return option ? <OptionChip key={id} option={option} /> : null;
            })
          )}
          {selectedIds.length > 2 ? <span className="more-count">+{selectedIds.length - 2}</span> : null}
        </button>
      )}
    >
      {(close) => (
        <>
          {options.map((option) => {
            const active = selectedIds.includes(option.id);
            return (
              <MenuItem
                key={option.id}
                active={active}
                label={
                  <span className="multi-option">
                    <OptionChip option={option} />
                    {active ? <Check size={13} /> : null}
                  </span>
                }
                onClick={() => {
                  const next = active ? selectedIds.filter((id) => id !== option.id) : [...selectedIds, option.id];
                  onChange(next);
                }}
              />
            );
          })}
          {selectedIds.length > 0 ? (
            <MenuItem
              label="清除选择"
              icon={<Minus size={14} />}
              onClick={() => {
                onChange([]);
                close();
              }}
            />
          ) : null}
        </>
      )}
    </Menu>
  );
}

export function DatabaseCell(props: CellProps) {
  switch (props.field.type) {
    case "number":
      return <NumberCell {...props} />;
    case "date":
      return <DateCell {...props} />;
    case "checkbox":
      return <CheckboxCell {...props} />;
    case "select":
      return <SelectCell {...props} />;
    case "multiSelect":
      return <MultiSelectCell {...props} />;
    default:
      return <TextCell {...props} />;
  }
}

export function AddOptionButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="add-option-button" onClick={onClick}>
      <Plus size={13} /> 新选项
    </button>
  );
}