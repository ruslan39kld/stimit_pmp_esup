import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Bot, Send, Sparkles, User, Zap } from 'lucide-react';
import { useDisplayPreferences } from '../context/DisplayPreferencesContext';
import type {
  ConstructionSpecItem,
  Contractor,
  CumulativeEstimateItem,
  DeliveryLogEntry,
  EstimateLine,
  ModuleId,
  ProjectMeta,
  RiskItem,
  ScheduleConflict,
  Task,
  TeamMember,
} from '../types/project';
import {
  type AiActionLink,
  type LocalAiContext,
  answerWithLocalProjectData,
  buildProjectContextSummaryForApi,
  extractActionsForReply,
} from '../utils/localAiAssistant';
import { REPORT_DATE, formatDateRu, formatNumberRu } from '../utils/projectEngine';
import { MethodologyPanel } from './MethodologyPanel';

interface AiConsultantViewProps {
  meta: ProjectMeta;
  tasks: Task[];
  team: TeamMember[];
  contractors: Contractor[];
  cumulativeItems: CumulativeEstimateItem[];
  estimateLines: EstimateLine[];
  risks: RiskItem[];
  conflicts: ScheduleConflict[];
  specs: ConstructionSpecItem[];
  deliveries: DeliveryLogEntry[];
  selectedMonth: string;
  allowedModules?: Set<ModuleId>;
  onNavigateModule: (module: ModuleId, options?: { taskFilter?: string }) => void;
  onLocateTaskOnGantt: (uid?: number, options?: { onlyCritical?: boolean }) => void;
  onInspectPerson?: (personId: string) => void;
  onSelectRisk?: (riskId: string) => void;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  actions?: AiActionLink[];
  suggestedChips?: string[];
  fallbackNote?: string;
}

const SCENARIO_CHIPS = [
  'Сколько денег потрачено на ПИР?',
  'Где сейчас работы по монолиту?',
  'Что просрочено?',
  'Что на критическом пути?',
  'Кто перегружен?',
  'Кто что делает в системе?',
  'Как добавить новый проект?',
  'Срыв поставки',
  'Перегруз прораба',
  'Сдвиг критической работы',
];

const EXTERNAL_AI_TIMEOUT_MS = 5000;

export function AiConsultantView({
  meta,
  tasks,
  team,
  contractors,
  cumulativeItems,
  estimateLines,
  risks,
  conflicts,
  specs,
  deliveries,
  selectedMonth,
  allowedModules,
  onNavigateModule,
  onLocateTaskOnGantt,
  onInspectPerson,
  onSelectRisk,
}: AiConsultantViewProps) {
  const { hidePrices, displayCompactRub } = useDisplayPreferences();
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const totalBudget = useMemo(
    () => tasks.filter((t) => !t.summary).reduce((s, t) => s + t.budget, 0),
    [tasks]
  );

  const localContext: LocalAiContext = useMemo(
    () => ({
      meta,
      tasks,
      team,
      contractors,
      cumulativeItems,
      estimateLines,
      risks,
      conflicts,
      specs,
      deliveries,
      selectedMonth,
      hidePrices,
      allowedModules,
    }),
    [
      meta,
      tasks,
      team,
      contractors,
      cumulativeItems,
      estimateLines,
      risks,
      conflicts,
      specs,
      deliveries,
      selectedMonth,
      hidePrices,
      allowedModules,
    ]
  );

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      role: 'assistant',
      content: `Я локальный консультант PMP ЕСУП по проекту «${meta.projectName}» (срез ${formatDateRu(REPORT_DATE)}, ${formatNumberRu(tasks.length)} работ, бюджет ${displayCompactRub(totalBudget)}, ${risks.length} рисков).\nОтвечаю мгновенно из данных системы: деньги по разделам/подрядчикам/CBS, работы и сроки, просрочки, критический путь, загрузка команды, риски, роли и инструкции.`,
      actions: [
        { label: 'Накопительная ведомость', module: 'cumulative' },
        { label: 'Просроченные работы', module: 'tasks', taskFilter: 'overdue' },
        { label: 'Критический путь в Ганте', module: 'gantt', onlyCritical: true },
      ].filter((a) => !allowedModules || allowedModules.has(a.module as ModuleId)) as AiActionLink[],
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [useExternalAi, setUseExternalAi] = useState(false);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const projectContext = useMemo(
    () => buildProjectContextSummaryForApi(localContext),
    [localContext]
  );

  const handleActionClick = (action: AiActionLink) => {
    if (
      action.module === 'gantt' &&
      (action.taskUid !== undefined || action.onlyCritical)
    ) {
      onLocateTaskOnGantt(action.taskUid, { onlyCritical: action.onlyCritical });
      return;
    }
    if (action.module === 'team' && action.personId && onInspectPerson) {
      onInspectPerson(action.personId);
      return;
    }
    if (action.module === 'risks' && action.riskId && onSelectRisk) {
      onSelectRisk(action.riskId);
      return;
    }
    onNavigateModule(action.module, { taskFilter: action.taskFilter });
  };

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || loading) return;

    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content }];
    if (!textToSend) setInput('');

    // По умолчанию отвечаем мгновенно по локальному движку сценариев без ожидания внешнего ИИ
    if (!useExternalAi) {
      const local = answerWithLocalProjectData(content, localContext);
      setMessages([
        ...nextMessages,
        {
          role: 'assistant',
          content: local.answer,
          actions: local.actions,
          suggestedChips: local.suggestedChips,
        },
      ]);
      return;
    }

    setMessages(nextMessages);
    setLoading(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), EXTERNAL_AI_TIMEOUT_MS);

    try {
      const res = await fetch('/api/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: nextMessages.slice(-8).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          projectContext,
        }),
      });

      let replyText: string | undefined;
      if (res.ok) {
        const data = (await res.json()) as { reply?: string };
        replyText = data.reply?.trim();
      }

      if (replyText) {
        const actions = extractActionsForReply(content, replyText, localContext);
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: replyText!, actions },
        ]);
      } else {
        const local = answerWithLocalProjectData(content, localContext);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: local.answer,
            actions: local.actions,
            suggestedChips: local.suggestedChips,
            fallbackNote: 'Внешний ИИ не ответил — ответ сформирован локально по данным системы',
          },
        ]);
      }
    } catch {
      const local = answerWithLocalProjectData(content, localContext);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: local.answer,
          actions: local.actions,
          suggestedChips: local.suggestedChips,
          fallbackNote: 'Внешний ИИ не ответил за 5 с — ответ сформирован локально по данным системы',
        },
      ]);
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <MethodologyPanel moduleId="ai" />

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col h-[calc(100vh-210px)] min-h-[520px]">
        {/* Compact Header */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-bold text-[#111]">
              AI-консультант по данным проекта и PMBOK
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center border border-slate-300 rounded overflow-hidden bg-white text-xs">
              <button
                type="button"
                onClick={() => setUseExternalAi(false)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                  !useExternalAi
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-[#111] hover:bg-slate-50'
                }`}
              >
                <Zap className="w-3 h-3" />
                <span>Локально (мгновенно)</span>
              </button>
              <button
                type="button"
                onClick={() => setUseExternalAi(true)}
                className={`px-2.5 py-1 font-medium cursor-pointer transition-colors border-l border-slate-300 ${
                  useExternalAi
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-[#111] hover:bg-slate-50'
                }`}
              >
                Внешний ИИ (5 с)
              </button>
            </div>
            <span className="text-xs font-mono text-slate-700 tabular-nums">
              {formatNumberRu(tasks.length)} работ · {risks.length} рисков ·{' '}
              {displayCompactRub(totalBudget)}
            </span>
          </div>
        </div>

        {/* Scrollable Chat History */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-3 ${
                m.role === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {m.role === 'assistant' && (
                <div className="w-7 h-7 rounded bg-blue-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}
              <div
                className={`max-w-3xl rounded-lg px-4 py-3 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-blue-600 text-white whitespace-pre-wrap'
                    : 'bg-slate-50 border border-slate-200 text-[#111]'
                }`}
              >
                {m.fallbackNote && (
                  <div className="text-[11px] font-medium text-slate-700 mb-1.5 pb-1 border-b border-slate-200">
                    {m.fallbackNote}
                  </div>
                )}
                <div className="whitespace-pre-wrap">{m.content}</div>

                {m.role === 'assistant' && m.suggestedChips && m.suggestedChips.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
                      Попробуйте спросить:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {m.suggestedChips.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => sendMessage(chip)}
                          className="px-2.5 py-1 text-xs font-medium bg-white hover:bg-blue-50 text-[#111] hover:text-blue-700 border border-slate-300 rounded cursor-pointer transition-colors"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {m.role === 'assistant' && m.actions && m.actions.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-slate-200 flex flex-wrap gap-1.5">
                    {m.actions.map((act, aIdx) => (
                      <button
                        key={`${act.module}-${act.taskUid ?? act.personId ?? act.riskId ?? aIdx}`}
                        type="button"
                        onClick={() => handleActionClick(act)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded cursor-pointer transition-colors"
                      >
                        <span>{act.label}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {m.role === 'user' && (
                <div className="w-7 h-7 rounded bg-slate-800 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-start gap-3">
              <div className="w-7 h-7 rounded bg-blue-600 text-white flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-xs text-[#111]">
                Запрос к внешнему ИИ (авто-возврат на локальный движок через 5 с)...
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Form + Scenario Chips BELOW Input */}
        <div className="border-t border-slate-200 bg-slate-50 p-3 space-y-2.5 shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Спросите про деньги («сколько потрачено на ПИР»), критический путь, перегруз команды, просрочки или роли..."
              className="flex-1 px-3.5 py-2 text-xs text-[#111] bg-white border border-slate-300 rounded focus:border-blue-600 outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Отправить</span>
            </button>
          </form>

          {/* Scenario Chips placed strictly BELOW the input form */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-700 mr-1">
              Быстрые сценарии:
            </span>
            {SCENARIO_CHIPS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => sendMessage(q)}
                className="px-2.5 py-1 text-xs font-medium bg-white hover:bg-blue-50 text-[#111] hover:text-blue-700 border border-slate-300 rounded transition-colors cursor-pointer disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
