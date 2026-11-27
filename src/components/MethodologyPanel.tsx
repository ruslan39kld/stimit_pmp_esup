import { useState } from 'react';
import { ArrowRight, BookOpen, Building2, ChevronDown, ChevronUp } from 'lucide-react';
import { METHODOLOGY_GUIDES } from '../data/staticData';
import type { ModuleId } from '../types/project';

interface MethodologyPanelProps {
  moduleId: ModuleId;
  defaultOpen?: boolean;
}

export function openMethodologyArticle(articleId?: string) {
  window.dispatchEvent(
    new CustomEvent('pmp-esup:open-methodology', {
      detail: { articleId: articleId || null },
    })
  );
}

export function MethodologyPanel({ moduleId, defaultOpen = false }: MethodologyPanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const guide = METHODOLOGY_GUIDES[moduleId];

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shrink-0">
      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex-1 flex items-center justify-between gap-3 text-left hover:opacity-85 transition-opacity cursor-pointer min-w-0"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="text-xs font-semibold text-[#111] truncate">{guide.title}</span>
            <span className="hidden sm:inline text-xs text-slate-400">·</span>
            <span className="hidden sm:inline text-xs text-slate-700 truncate">{guide.subtitle}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-blue-600 shrink-0 whitespace-nowrap">
            <span>{open ? 'Скрыть подсказку' : 'Как работать правильно'}</span>
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {guide.articleId && moduleId !== 'methodology' && (
          <button
            type="button"
            onClick={() => openMethodologyArticle(guide.articleId)}
            className="hidden md:inline-flex items-center gap-1 pl-3 border-l border-slate-200 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Методология</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>

      {open && (
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">
              Что делать руководителю проекта
            </div>
            <ul className="space-y-1.5 text-xs text-[#111] leading-relaxed">
              {guide.steps.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="font-mono text-blue-600 font-semibold shrink-0">{idx + 1}.</span>
                  <span>{step}</span>
                </li>
              ))}
            </ul>
            {guide.articleId && moduleId !== 'methodology' && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => openMethodologyArticle(guide.articleId)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  <span>Открыть подробную статью в разделе «Методология»</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
          <div className="bg-white border border-slate-200 rounded-md p-3 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-blue-700 mb-1">
                <Building2 className="w-3.5 h-3.5" />
                <span>На примере проекта</span>
              </div>
              <p className="text-xs text-[#111] leading-relaxed">{guide.hospitalExample}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
