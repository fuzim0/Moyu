import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import type { DatabaseField, DatabaseModel, DatabaseRecord } from "../../types/models";
import { formatDateLabel, monthGrid, optionById, recordTitle, recordsForDay } from "./viewUtils";
import { OptionChip } from "./cells";

interface CalendarViewProps {
  database: DatabaseModel;
  records: DatabaseRecord[];
  dateFieldId: string | null;
  onDateFieldChange: (fieldId: string) => void;
  onOpenRecord: (recordId: string) => void;
  onAddRecordOn: (date: string) => void;
  onAddField: () => void;
}

export function CalendarView({
  database,
  records,
  dateFieldId,
  onDateFieldChange,
  onOpenRecord,
  onAddRecordOn,
  onAddField,
}: CalendarViewProps) {
  const dateFields = database.fields.filter((field) => field.type === "date");
  const dateField: DatabaseField | undefined =
    database.fields.find((field) => field.id === dateFieldId) ?? dateFields[0];
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());

  if (!dateField) {
    return (
      <div className="db-empty tall">
        <p>日历视图需要一个日期字段。</p>
        <button type="button" className="button" onClick={onAddField}>
          添加日期字段
        </button>
      </div>
    );
  }

  const grid = monthGrid(year, month);
  const statusField = database.fields.find((field) => field.type === "select");
  const pad = (n: number) => String(n).padStart(2, "0");
  const todayIso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

  const moveMonth = (delta: number) => {
    const next = new Date(year, month + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth());
  };

  return (
    <div className="calendar-view">
      <div className="calendar-toolbar">
        <div className="calendar-nav">
          <button type="button" className="icon-button" onClick={() => moveMonth(-1)} title="上个月">
            <ChevronLeft size={17} />
          </button>
          <button
            type="button"
            className="calendar-title"
            onClick={() => {
              setYear(today.getFullYear());
              setMonth(today.getMonth());
            }}
            title="回到今天"
          >
            {year} 年 {month + 1} 月
          </button>
          <button type="button" className="icon-button" onClick={() => moveMonth(1)} title="下个月">
            <ChevronRight size={17} />
          </button>
        </div>
        <div className="calendar-tools">
          <span className="kanban-label">日期字段</span>
          <select
            className="input small"
            value={dateField.id}
            onChange={(event) => onDateFieldChange(event.target.value)}
          >
            {dateFields.map((field) => (
              <option key={field.id} value={field.id}>
                {field.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="calendar-weekdays">
        {["一", "二", "三", "四", "五", "六", "日"].map((day) => (
          <div key={day} className="calendar-weekday">
            {day}
          </div>
        ))}
      </div>
      <div className="calendar-grid">
        {grid.map((cell) => {
          const dayRecords = recordsForDay(records, dateField, cell.date);
          return (
            <div key={cell.date} className={`calendar-cell${cell.inMonth ? "" : " outside"}${cell.isToday ? " today" : ""}`}>
              <div className="calendar-cell-head">
                <span className="calendar-date">{Number(cell.date.slice(-2))}</span>
                <button
                  type="button"
                  className="calendar-add"
                  title={`在 ${formatDateLabel(cell.date)} 添加记录`}
                  onClick={() => onAddRecordOn(cell.date)}
                >
                  <Plus size={12} />
                </button>
              </div>
              <div className="calendar-events">
                {dayRecords.slice(0, 3).map((record) => {
                  const status = statusField ? optionById(statusField, String(record.values[statusField.id] ?? "")) : undefined;
                  return (
                    <button
                      key={record.id}
                      type="button"
                      className={`calendar-event${status ? ` event-${status.color}` : ""}`}
                      onClick={() => onOpenRecord(record.id)}
                      title={recordTitle(database, record)}
                    >
                      {recordTitle(database, record)}
                    </button>
                  );
                })}
                {dayRecords.length > 3 ? (
                  <button type="button" className="calendar-more" onClick={() => onOpenRecord(dayRecords[3].id)}>
                    +{dayRecords.length - 3} 条
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      <div className="calendar-legend">
        <span>点击单元格右上角 + 可在当天新建记录</span>
        <span>共 {records.length} 条记录</span>
      </div>
    </div>
  );
}