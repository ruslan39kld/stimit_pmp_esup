import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface SearchableSelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  compact?: boolean;
  disabled?: boolean;
  disabledTitle?: string;
}

export function SearchableSelect({
  value,
  options,
  onChange,
  placeholder = 'Выбрать...',
  compact = false,
  disabled = false,
  disabledTitle = 'недоступно для вашей роли',
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.sublabel && o.sublabel.toLowerCase().includes(q))
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled) return;
          setOpen((v) => !v);
        }}
        className={`w-full flex items-center justify-between gap-1.5 text-left border border-slate-200 rounded transition-colors ${
          compact ? 'px-2 py-1 text-xs' : 'px-2.5 py-1.5 text-xs'
        } ${
          disabled
            ? 'bg-slate-100 text-slate-500 cursor-not-allowed opacity-75'
            : 'bg-white hover:border-blue-400 cursor-pointer'
        }`}
        title={
          disabled
            ? disabledTitle
            : selected
              ? `${selected.label}${selected.sublabel ? ` (${selected.sublabel})` : ''}`
              : placeholder
        }
      >
        <span className="truncate text-slate-800">
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>

      {open && !disabled && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute left-0 top-full mt-1 z-50 w-64 bg-white border border-slate-300 rounded-md shadow-lg overflow-hidden"
        >
          <div className="p-1.5 border-b border-slate-200 flex items-center gap-1.5 bg-slate-50">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск..."
              className="w-full text-xs bg-transparent outline-none text-slate-800 placeholder:text-slate-400"
            />
          </div>
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <div className="px-3 py-2 text-xs text-slate-400">Ничего не найдено</div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-blue-50 cursor-pointer ${
                      isSelected ? 'bg-blue-50/70 text-blue-700' : 'text-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{opt.label}</div>
                      {opt.sublabel && (
                        <div className="text-[11px] text-slate-500 truncate">{opt.sublabel}</div>
                      )}
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
