import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { REPORT_DATE, formatDateRu } from '../utils/projectEngine';

const MONTHS_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const WEEKDAYS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const YEARS = [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029];

function parseIsoParts(iso?: string): { year: number; month: number; day: number } | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return { year: y, month: m, day: d };
}

function toIso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export interface CalendarAnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface CalendarGridPopoverProps {
  value: string;
  anchorRect: CalendarAnchorRect;
  min?: string;
  max?: string;
  allowClear?: boolean;
  onSelect: (iso: string) => void;
  onClose: () => void;
}

export function CalendarGridPopover({
  value,
  anchorRect,
  min,
  max,
  allowClear = false,
  onSelect,
  onClose,
}: CalendarGridPopoverProps) {
  const initial = parseIsoParts(value) ?? parseIsoParts(REPORT_DATE)!;
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const p = parseIsoParts(value) ?? parseIsoParts(REPORT_DATE)!;
    setViewYear(p.year);
    setViewMonth(p.month);
  }, [value]);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent | PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(ev.target as Node)) {
        onClose();
      }
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        onClose();
      }
    };
    const timer = window.setTimeout(() => {
      window.addEventListener('pointerdown', handleOutside);
      window.addEventListener('mousedown', handleOutside);
      window.addEventListener('keydown', handleKey);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const cells = useMemo(() => {
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
    const firstDow = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay();
    // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
    const offset = (firstDow + 6) % 7;

    const grid: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < offset; i++) {
      grid.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      grid.push({ day: d, iso: toIso(viewYear, viewMonth, d) });
    }
    while (grid.length % 7 !== 0) {
      grid.push({ day: null, iso: null });
    }
    return grid;
  }, [viewYear, viewMonth]);

  const popWidth = 280;
  const popHeight = 315;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  const left = Math.max(8, Math.min(anchorRect.left, vw - popWidth - 8));
  const openAbove = anchorRect.bottom + popHeight + 8 > vh && anchorRect.top > popHeight + 8;
  const top = openAbove
    ? Math.max(8, anchorRect.top - popHeight - 4)
    : Math.min(vh - popHeight - 8, anchorRect.bottom + 4);

  const stepMonth = (delta: number) => {
    let nm = viewMonth + delta;
    let ny = viewYear;
    if (nm < 1) {
      nm = 12;
      ny -= 1;
    } else if (nm > 12) {
      nm = 1;
      ny += 1;
    }
    setViewMonth(nm);
    setViewYear(ny);
  };

  const canSelectReportDate =
    (!min || REPORT_DATE >= min) && (!max || REPORT_DATE <= max);

  return (
    <div
      ref={popoverRef}
      style={{ position: 'fixed', left, top, width: popWidth }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="z-[90] bg-white border border-slate-300 rounded-lg shadow-2xl p-3 text-xs select-none"
      role="dialog"
      aria-label="Выбор даты"
    >
      {/* Header: Month & Year selectors */}
      <div className="flex items-center justify-between gap-1 mb-2.5">
        <button
          type="button"
          onClick={() => stepMonth(-1)}
          className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
          aria-label="Предыдущий месяц"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1 flex-1 justify-center">
          <select
            value={viewMonth}
            onChange={(e) => setViewMonth(Number(e.target.value))}
            aria-label="Месяц"
            className="px-1.5 py-1 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded cursor-pointer outline-none focus:border-blue-500"
          >
            {MONTHS_RU.map((mName, idx) => (
              <option key={mName} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>
          <select
            value={viewYear}
            onChange={(e) => setViewYear(Number(e.target.value))}
            aria-label="Год"
            className="px-1.5 py-1 text-xs font-mono font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded cursor-pointer outline-none focus:border-blue-500"
          >
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => stepMonth(1)}
          className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
          aria-label="Следующий месяц"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 gap-0.5 mb-1 text-center text-[11px] font-medium text-slate-400">
        {WEEKDAYS_RU.map((w) => (
          <div key={w} className="py-0.5">
            {w}
          </div>
        ))}
      </div>

      {/* Days grid */}
      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((cell, idx) => {
          if (!cell.day || !cell.iso) {
            return <div key={`empty-${idx}`} className="h-8" />;
          }
          const isSelected = value === cell.iso;
          const isReportDate = cell.iso === REPORT_DATE;
          const disabled =
            Boolean(min && cell.iso < min) || Boolean(max && cell.iso > max);

          return (
            <button
              key={cell.iso}
              type="button"
              disabled={disabled}
              onClick={() => {
                onSelect(cell.iso!);
                onClose();
              }}
              className={`h-8 w-full rounded text-xs font-mono tabular-nums flex items-center justify-center relative transition-colors ${
                disabled
                  ? 'text-slate-300 cursor-not-allowed'
                  : isSelected
                    ? 'bg-blue-600 text-white font-semibold cursor-pointer'
                    : isReportDate
                      ? 'bg-amber-50 text-amber-900 font-semibold border border-amber-400 hover:bg-amber-100 cursor-pointer'
                      : 'text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer'
              }`}
              title={isReportDate ? 'Дата отчёта проекта (21.01.2025)' : formatDateRu(cell.iso)}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      {/* Footer quick actions */}
      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
        {canSelectReportDate ? (
          <button
            type="button"
            onClick={() => {
              onSelect(REPORT_DATE);
              onClose();
            }}
            className="text-[11px] font-medium text-blue-600 hover:underline cursor-pointer"
          >
            Срез 21.01.2025
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          {allowClear && value && (
            <button
              type="button"
              onClick={() => {
                onSelect('');
                onClose();
              }}
              className="text-[11px] text-slate-500 hover:text-red-600 cursor-pointer"
            >
              Очистить
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
            aria-label="Закрыть календарь"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

interface DatePickerButtonProps {
  value: string;
  onChange: (iso: string) => void;
  disabled?: boolean;
  min?: string;
  max?: string;
  allowClear?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  title?: string;
}

export function DatePickerButton({
  value,
  onChange,
  disabled = false,
  min,
  max,
  allowClear = false,
  placeholder = 'Выбрать дату',
  className = '',
  ariaLabel,
  title,
}: DatePickerButtonProps) {
  const [anchorRect, setAnchorRect] = useState<CalendarAnchorRect | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled) return;
          const rect = btnRef.current?.getBoundingClientRect();
          if (rect) {
            setAnchorRect({
              left: rect.left,
              top: rect.top,
              right: rect.right,
              bottom: rect.bottom,
              width: rect.width,
              height: rect.height,
            });
          }
        }}
        className={`w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded bg-white text-left flex items-center justify-between gap-2 transition-colors ${
          disabled
            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
            : 'text-slate-800 hover:border-blue-400 focus:border-blue-500 cursor-pointer'
        } ${className}`}
      >
        <span className="truncate tabular-nums">
          {value ? formatDateRu(value) : placeholder}
        </span>
        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>

      {anchorRect && !disabled && (
        <CalendarGridPopover
          value={value}
          anchorRect={anchorRect}
          min={min}
          max={max}
          allowClear={allowClear}
          onSelect={(iso) => onChange(iso)}
          onClose={() => setAnchorRect(null)}
        />
      )}
    </>
  );
}
