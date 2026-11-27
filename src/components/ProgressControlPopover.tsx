import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { CalendarAnchorRect } from './DatePickerPopover';

const PRESET_PERCENTS = [0, 25, 50, 75, 100];

interface ProgressControlPopoverProps {
  value: number;
  anchorRect: CalendarAnchorRect;
  title?: string;
  onChange: (pct: number) => void;
  onClose: () => void;
}

export function ProgressControlPopover({
  value,
  anchorRect,
  title,
  onChange,
  onClose,
}: ProgressControlPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent | PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(ev.target as Node)) {
        onClose();
      }
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' || ev.key === 'Enter') {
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

  const popWidth = 252;
  const popHeight = 132;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  const left = Math.max(8, Math.min(anchorRect.left - 120, vw - popWidth - 8));
  const openAbove = anchorRect.bottom + popHeight + 8 > vh && anchorRect.top > popHeight + 8;
  const top = openAbove
    ? Math.max(8, anchorRect.top - popHeight - 4)
    : Math.min(vh - popHeight - 8, anchorRect.bottom + 4);

  return (
    <div
      ref={popoverRef}
      style={{ position: 'fixed', left, top, width: popWidth }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="z-[90] bg-white border border-slate-300 rounded-lg shadow-2xl p-3 text-xs space-y-2.5 select-none"
      role="dialog"
      aria-label="Готовность задачи"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-800 truncate">
          {title ? `${title}: ` : 'Выполнение: '}
          <span className="font-mono text-blue-700 tabular-nums">{value}%</span>
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
          aria-label="Закрыть"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <input
        type="range"
        min={0}
        max={100}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-blue-600 cursor-pointer"
      />

      <div className="grid grid-cols-5 gap-1">
        {PRESET_PERCENTS.map((pct) => (
          <button
            key={pct}
            type="button"
            onClick={() => {
              onChange(pct);
              onClose();
            }}
            className={`py-1 rounded text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
              value === pct
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700'
            }`}
          >
            {pct}%
          </button>
        ))}
      </div>
    </div>
  );
}
