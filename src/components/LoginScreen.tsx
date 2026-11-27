import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Ban,
  Briefcase,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Eye,
  Hammer,
  HardHat,
  Info,
  KeyRound,
  Lightbulb,
  Lock,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ROLE_DEFINITIONS, useAuth } from '../context/AuthContext';
import type { RoleId } from '../types/auth';

const ROLE_ICONS: Record<RoleId, typeof Briefcase> = {
  director: Briefcase,
  pm: HardHat,
  manager: ClipboardCheck,
  estimator: Calculator,
  bureau: Compass,
  foreman: Hammer,
  admin: ShieldCheck,
};

export function LoginScreen() {
  const { loginWithCredentials, loginAsRole } = useAuth();
  const [selectedRole, setSelectedRole] = useState<RoleId>('pm');
  const [email, setEmail] = useState('pm@pmp-esup.ru');
  const [password, setPassword] = useState('pm2025');
  const [error, setError] = useState<string | null>(null);
  const [showAboutModal, setShowAboutModal] = useState(false);

  useEffect(() => {
    if (!showAboutModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAboutModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAboutModal]);

  const handleSelectTile = (role: RoleId) => {
    const def = ROLE_DEFINITIONS.find((r) => r.id === role);
    setSelectedRole(role);
    if (def) {
      setEmail(def.demoEmail);
      setPassword(def.demoPassword);
    }
    setError(null);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = loginWithCredentials(email, password);
    if (!res.ok) {
      setError(res.error || 'Ошибка входа');
    }
  };

  const currentDef =
    ROLE_DEFINITIONS.find((r) => r.id === selectedRole) || ROLE_DEFINITIONS[0];
  const ActiveRoleIcon = ROLE_ICONS[currentDef.id];

  return (
    <div className="min-h-screen bg-slate-50 text-[#111] flex flex-col">
      <div className="h-7 px-4 bg-amber-50 border-b border-amber-200 text-amber-950 text-xs font-medium flex items-center justify-center gap-2 shrink-0">
        <Info className="w-3.5 h-3.5 text-amber-700 shrink-0" />
        <span>Демо-режим: изменения не сохраняются после обновления страницы</span>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-7xl bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          {/* Top Brand Bar */}
          <div className="px-6 py-4 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="px-3 py-2 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-sm tracking-wide shrink-0">
                PMP
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-[#111] leading-tight">
                  PMP ЕСУП
                </h1>
                <p className="text-xs font-medium text-slate-800 mt-0.5">
                  Единая система управления проектами · Project Management Professional (PMP)
                </p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Система управления строительными проектами уровня PMP · демонстрационные данные
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="text-xs text-slate-700 hidden xl:block">
                Нажмите на роль слева, чтобы изучить её права и войти в 1 клик
              </div>
              <button
                type="button"
                onClick={() => setShowAboutModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Info className="w-4 h-4" />
                <span>О проекте</span>
              </button>
            </div>
          </div>

          {/* Main Split Layout: Left = Role Tiles + Login Form, Right = Full-Height Role Rights Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            {/* Left Column: Role Tiles + Login Form */}
            <div className="lg:col-span-5 p-5 sm:p-6 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/40 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#111]">
                    Выбор роли и демо-доступы
                  </h2>
                  <span className="text-xs text-slate-700">
                    {ROLE_DEFINITIONS.length} ролей доступа
                  </span>
                </div>

              <div className="space-y-2">
                {ROLE_DEFINITIONS.map((roleDef) => {
                  const Icon = ROLE_ICONS[roleDef.id];
                  const active = selectedRole === roleDef.id;
                  return (
                    <div
                      key={roleDef.id}
                      onClick={() => handleSelectTile(roleDef.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectTile(roleDef.id);
                        }
                      }}
                      className={`p-3 rounded-lg border text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        active
                          ? 'bg-blue-50/80 border-blue-600'
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded flex items-center justify-center shrink-0 mt-0.5 ${
                            active
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-[#111]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#111] truncate">
                            {roleDef.label}
                          </div>
                          <div className="text-xs text-slate-700 leading-snug line-clamp-2">
                            {roleDef.shortDesc}
                          </div>
                          <div className="text-[11px] font-mono text-slate-600 mt-1">
                            {roleDef.demoEmail} · {roleDef.demoPassword}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          loginAsRole(roleDef.id);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-blue-600 text-white rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <span>Войти</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Email & Password Login Form */}
            <form
              onSubmit={handleFormSubmit}
              className="p-4 bg-white border border-slate-200 rounded-lg space-y-3"
            >
              <div>
                <h2 className="text-sm font-bold text-[#111]">
                  Вход по логину и паролю
                </h2>
                <p className="text-xs text-slate-700 mt-0.5">
                  Подставлены данные выбранной роли или введите аккаунт пользователя.
                </p>
              </div>

              {error && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded text-xs font-semibold text-red-700">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#111] mb-1">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setError(null);
                      }}
                      placeholder="name@pmp-esup.ru"
                      className="w-full pl-8 pr-2.5 py-1.5 text-xs text-[#111] border border-slate-300 rounded-md focus:border-blue-600 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111] mb-1">
                    Пароль
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError(null);
                      }}
                      placeholder="••••••••"
                      className="w-full pl-8 pr-2.5 py-1.5 text-xs text-[#111] border border-slate-300 rounded-md focus:border-blue-600 outline-none font-mono"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2 px-4 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-md cursor-pointer transition-colors"
              >
                Войти в систему
              </button>
            </form>
          </div>

          {/* Right Column: Expanded Full-Height Role Rights Panel */}
          <div className="lg:col-span-7 p-6 sm:p-7 bg-white flex flex-col justify-between gap-6">
            <div className="space-y-5">
              {/* Role Header */}
              <div className="pb-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                    <ActiveRoleIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-700">
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Права роли</span>
                    </div>
                    <h2 className="text-2xl font-bold text-[#111] tracking-tight mt-0.5">
                      {currentDef.label}
                    </h2>
                    <p className="text-base text-slate-800 leading-relaxed mt-1">
                      {currentDef.permissionsSummary}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => loginAsRole(currentDef.id)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Войти как {currentDef.label}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {/* Three Structured Permission Blocks */}
              <div className="space-y-4">
                {/* Что видит */}
                <section className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#111]">
                    <Eye className="w-4 h-4 text-blue-600" />
                    <span>Что видит</span>
                  </div>
                  <ul className="space-y-1.5 text-[15px] text-[#111] leading-relaxed">
                    {currentDef.visibleSections.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="text-blue-600 font-bold mt-0.5">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                {/* Что редактирует */}
                <section className="p-4 rounded-lg bg-emerald-50/50 border border-emerald-200 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    <span>Что редактирует</span>
                  </div>
                  <ul className="space-y-1.5 text-[15px] text-[#111] leading-relaxed">
                    {currentDef.editableActions.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="text-emerald-700 font-bold mt-0.5">✓</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                {/* Что недоступно */}
                <section className="p-4 rounded-lg bg-red-50/40 border border-red-200 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-900">
                    <Ban className="w-4 h-4 text-red-700" />
                    <span>Что недоступно</span>
                  </div>
                  <ul className="space-y-1.5 text-[15px] text-[#111] leading-relaxed">
                    {currentDef.restrictedActions.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="text-red-700 font-bold mt-0.5">✕</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </div>

            {/* Примеры рабочих ситуаций */}
            <section className="pt-4 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#111]">
                <Lightbulb className="w-4 h-4 text-amber-600" />
                <span>Примеры рабочих ситуаций</span>
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {currentDef.workScenarios.map((scenario, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-[15px] text-[#111] leading-relaxed flex items-start gap-2.5"
                  >
                    <span className="font-mono text-sm font-bold text-blue-700 shrink-0">
                      0{idx + 1}.
                    </span>
                    <span>{scenario}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
      </div>

      {showAboutModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="about-system-title"
          onClick={() => setShowAboutModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden text-[#111]"
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white font-bold text-xs tracking-wide shrink-0">
                  PMP
                </div>
                <div>
                  <h2 id="about-system-title" className="text-lg font-bold text-[#111] leading-tight">
                    О системе PMP ЕСУП
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Единая система управления проектами · Project Management Professional (PMP)
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Закрыть окно"
                onClick={() => setShowAboutModal(false)}
                className="p-1.5 text-slate-500 hover:text-[#111] hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-sm leading-relaxed">
              <section className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  Что это
                </h3>
                <p className="text-[#111]">
                  Единая система управления строительными проектами уровня PMP. Связывает график работ, сметы, подрядчиков, поставки материалов и ежедневные отчёты прорабов в одной системе.
                </p>
              </section>

              <section className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  На чём построено
                </h3>
                <p className="text-[#111]">
                  За основу взят реальный производственный график строительства крупного медицинского центра (5 161 задача, 4 344 связи, 13 подрядчиков, 30,2 млрд ₽), все названия, ФИО и организации обезличены.
                </p>
              </section>

              <section className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  ФИНАНСОВЫЙ ЦЕНТР ДИРЕКТОРА
                </h3>
                <p className="text-[#111]">
                  Аналитика уровня Power BI встроена в систему: 10 тематических разделов — сводная портфеля, выручка план-факт, сверка контуров УУ/БУ, корректировка прогноза, выполнение годового плана, валовая маржа, рейтинг прибыль/убыток, деньги по срокам (S-кривая), просрочки, генподряд/субподряд. Интерактивные матрицы в разрезе Месяц / Квартал / Год с проваливанием Портфель → Проект → Раздел → Работа. На всех графиках — отсечка «Сегодня»: слева факт, справа план. Клик по любой цифре ведёт к её источнику. Аналитическая модель повторяет структуру корпоративных отчётов Power BI: контуры УУ и БУ, план-факт, нарастающие итоги.
                </p>
              </section>

              <section className="p-4 rounded-lg bg-blue-50/50 border border-blue-200 space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-blue-800">
                  Гибкая настройка под заказчика
                </h3>
                <p className="text-[#111]">
                  Это демо-версия, показывающая возможности системы. Под ваш проект можно настроить: свои роли и права доступа, структуру сметы (CBS/КС-2/КС-3), формы отчётов прораба, интеграции с MS Project, 1С и корпоративными справочниками, а также подключить AI-ассистента на ваших регламентах. Дашборды настраиваются под роль: директору — укрупнённые финансовые показатели и контроль отклонений без операционных деталей. Единый подход подходит предприятию любого типа — строительство, производство, монтаж: задачи, сроки, деньги и ответственные управляются одинаково.
                </p>
              </section>

              <section className="p-4 rounded-lg bg-amber-50/70 border border-amber-200 space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900">
                  Демо-режим
                </h3>
                <p className="text-[#111]">
                  Вы можете свободно менять даты, вносить факт, создавать отчёты и проекты. После обновления страницы все данные возвращаются к исходному состоянию.
                </p>
              </section>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setShowAboutModal(false)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors cursor-pointer"
              >
                <span>Понятно, войти в демо</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
