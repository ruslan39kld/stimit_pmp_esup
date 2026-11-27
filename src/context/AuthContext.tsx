import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { RoleDefinition, RoleId, RolePermissions, UserAccount } from '../types/auth';

export const ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    id: 'director',
    label: 'Директор',
    shortDesc: 'Только портфель и укрупнённые цифры, без редактирования',
    permissionsSummary:
      'Верхнеуровневый контроль портфеля объектов, просрочек и бюджетов в режиме «только чтение».',
    visibleSections: [
      'Дашборд директора (сводка портфеля, суммы освоения, остаток и просрочки)',
      'Все проекты (реестр объектов портфеля, гейты G1–G6 и ключевые риски — просмотр)',
      'Библиотека методологии управления стройкой',
    ],
    editableActions: [
      'Детализация по любому объекту портфеля прямо на Дашборде директора',
      'Переключение режима «Скрыть цены» и размера шрифта (А− / А / А+) в шапке',
      'Редактирование данных отключено (режим верхнеуровневого контроля)',
    ],
    restrictedActions: [
      'Операционные разделы (Гант, Задачник, Сметы, Команда, Риски) скрыты от перегрузки',
      'Ввод выполнения, сдвиг работ и изменение бюджета недоступны',
    ],
    workScenarios: [
      'Утренний контроль: директор открывает «Дашборд директора», видит 4 главных KPI портфеля и кликает по строке медцентра — сразу раскрывается перечень просроченных работ.',
      'Проверка портфеля: переходит в «Все проекты», сверяет статус гейтов G1–G6 и топ-риски по объектам.',
    ],
    demoEmail: 'director@pmp-esup.ru',
    demoPassword: 'dir2025',
  },
  {
    id: 'pm',
    label: 'Руководитель проекта',
    shortDesc: 'Полный доступ: видит и редактирует все разделы',
    permissionsSummary:
      'Полное управление календарно-сетевым графиком, сметной накопительной ведомостью, ресурсами, финансами и рисками.',
    visibleSections: [
      'Все модули системы: Дашборд директора, Портфель, Дашборд, Гант, Задачник (WBS)',
      'Накопительная ведомость, Финансы (CBS/EVM), Команда, Подрядчики, Стройспецифика',
      'Риски (5×5), Паспорт проекта, Оценка проекта, AI-консультант и Методология',
    ],
    editableActions: [
      'Редактирование графика Ганта: сдвиг дат, длительность, связи FS/SS, добавление и удаление работ',
      'Ввод месячного выполнения и привязка работ к позициям в Накопительной ведомости',
      'Настройка статей сметы CBS, управление командой/подрядчиками, рисками, паспортом и создание проектов',
      'Применение управленческих рекомендаций «Что делать» по просроченным задачам',
    ],
    restrictedActions: [
      'Создание и удаление учётных записей пользователей и смена ролей (только Администратор)',
    ],
    workScenarios: [
      'Штаб строительства: руководитель сдвигает на Ганте монолит 3-го этажа — система автоматически сдвигает последователи и переносит платежи в Финансах.',
      'Закрытие месяца: проверяет введённое сметчиком выполнение по накопительной ведомости и запускает рекомендации «Что делать» для разгрузки прорабов.',
    ],
    demoEmail: 'pm@pmp-esup.ru',
    demoPassword: 'pm2025',
  },
  {
    id: 'manager',
    label: 'Менеджер проекта',
    shortDesc: 'Гант, задачи, связи, объёмы, команда; смета и финансы — чтение',
    permissionsSummary:
      'Оперативное управление сроками, связями работ, физическими объёмами и командой на стройплощадке.',
    visibleSections: [
      'Оперативный контур: Дашборд, Диаграмма Ганта, Задачник (WBS)',
      'Команда, Подрядчики, Стройспецифика и журнал поставок, Риски (5×5), AI-консультант',
      'Накопительная ведомость и Финансы — только просмотр факта освоения',
    ],
    editableActions: [
      'Перенос сроков и изменение длительности работ в Ганте и Задачнике, настройка связей Предшественники/Последователи',
      'Учёт поставок материалов и выполненных объёмов в Стройспецифике с автопересчётом % готовности',
      'Назначение ответственных ИТР, ведение рисков и применение рекомендаций «Что делать»',
    ],
    restrictedActions: [
      'Ввод и корректировка сумм (₽ / объёмы) в Накопительной ведомости и Финансах',
      'Управление справочниками пользователей и создание/удаление проектов',
    ],
    workScenarios: [
      'Менеджер двигает работы в Ганте: при задержке поставки окон сдвигает задачу на 14 дней — все последующие отделочные работы сдвигаются автоматически.',
      'Учёт на площадке: при поступлении 400 м³ бетона фиксирует поставку в Стройспецифике — процент готовности связанной работы обновляется сразу.',
    ],
    demoEmail: 'manager@pmp-esup.ru',
    demoPassword: 'mgr2025',
  },
  {
    id: 'estimator',
    label: 'Сметчик',
    shortDesc: 'Главный экран — Накопительная ведомость; Финансы; Гант и Задачник — чтение',
    permissionsSummary:
      'Ведение Накопительной ведомости (КС-2/КС-3), контроль Финансов (CBS/EVM) и сверка с календарным графиком в режиме чтения.',
    visibleSections: [
      'Главный рабочий стол — «Накопительная ведомость» (открывается сразу при входе)',
      'Финансы (план/факт, S-кривая, статьи CBS)',
      'Задачник (WBS) и Диаграмма Ганта — только чтение для сверки привязок работ',
    ],
    editableActions: [
      'Ввод выполнения за отчётный месяц в рублях (₽) или в физических объёмах по строкам Накопительной ведомости',
      'Привязка и отвязка сметных позиций к конкретным работам календарного графика (WBS)',
      'Ведение сметных статей CBS в Финансах (введённый факт автоматически обновляет связанные работы и Финансы)',
    ],
    restrictedActions: [
      'Сдвиг дат, изменение длительности, связей и % готовности вручную в Ганте и Задачнике',
      'Модули команды, подрядчиков, рисков, стройспецифики и портфеля скрыты',
    ],
    workScenarios: [
      'Сметчик вводит выполнение за месяц по строкам накопительной: вписывает 5 000 000 ₽ по устройству фундаментной плиты — накопительный итог, % освоения и остаток по строке пересчитываются автоматически.',
      'Сверка со сметой: нажимает на WBS-привязку в строке накопительной — открывается нужная работа на Ганте в режиме просмотра.',
    ],
    demoEmail: 'smeta@pmp-esup.ru',
    demoPassword: 'est2025',
  },
  {
    id: 'bureau',
    label: 'Проектное бюро',
    shortDesc: 'Экран «Загрузка данных»: загрузка графиков и смет, статус обработки, черновики',
    permissionsSummary:
      'Подготовка исходных данных нового объекта, импорт графиков и ведомостей объёмов, проверка статуса обработки и передача черновиков в портфель.',
    visibleSections: [
      'Главный рабочий стол — «Загрузка данных» (что загрузить, куда, статус обработки, черновики проектов)',
      'Все проекты (реестр объектов портфеля — только просмотр)',
      'Библиотека методологии управления стройкой',
    ],
    editableActions: [
      'Загрузка готовых графиков и ведомостей объёмов (Excel/CSV) в зоне «Загрузка данных»',
      'Генерация ИИ-каркаса по параметрам объекта, авторасстановка связей FS/SS и проверка предупреждений черновика',
      'Передача проверенного черновика в портфель на утверждение РП и Менеджеру',
    ],
    restrictedActions: [
      'Рабочие разделы исполнения (Гант, Финансы, Риски, Команда, Задачник) скрыты',
      'Изменение сроков, смет и назначений после передачи проекта в портфель',
    ],
    workScenarios: [
      'Импорт ведомости объёмов: инженер проектного бюро загружает Excel-файл в «Загрузке данных», проверяет распознанные блоки и предупреждения и передаёт черновик в портфель.',
      'Быстрая подготовка объекта: задаёт этажность, площадь и бюджет — система формирует черновик графика со связями FS/SS, готовый для утверждения РП.',
    ],
    demoEmail: 'bureau@pmp-esup.ru',
    demoPassword: 'bur2025',
  },
  {
    id: 'foreman',
    label: 'Прораб',
    shortDesc: 'Ежедневный отчёт, журнал факта; Гант и Задачник — просмотр',
    permissionsSummary:
      'Полевой экран для планшета и телефона: ежедневный отчёт по участку с автообновлением графика, плюс просмотр своих работ, сроков и связей в Ганте и Задачнике без цен.',
    visibleSections: [
      'Главный рабочий стол — «Ежедневный отчёт» (крупная форма для работы на объекте)',
      'Факт работ за период (журнал собственных отправленных отчётов прораба)',
      'Диаграмма Ганта и Задачник (WBS) — только просмотр сроков, связей и места участка в проекте',
    ],
    editableActions: [
      'Фиксация погодных условий, численности ИТР/рабочих/водителей и количества смен на площадке',
      'Учёт работающей строительной техники и субподрядных организаций за день',
      'Ввод фактического объёма выполнения работ за день (накопительный итог, %, Гант, Стройспецифика и Накопительная ведомость пересчитываются автоматически)',
      'Добавление дополнительных работ из календарного графика в сменное задание',
    ],
    restrictedActions: [
      'Редактирование дат, процентов и связей в Ганте и Задачнике отключено (правка факта только через «Ежедневный отчёт»)',
      'Цены, расценки и бюджеты (₽), Накопительная ведомость, Финансы и Портфель скрыты',
    ],
    workScenarios: [
      'Закрытие смены на монолите: прораб открывает «Ежедневный отчёт», указывает 400 м³ по вертикальным конструкциям — накопительный объём вырастает с 3 240 до 3 640 м³ (67%), полоска факта в Ганте обновляется сразу.',
      'Сверка графика: открывает «Диаграмма Ганта» или «Задачник (WBS)» в режиме просмотра, проверяет сроки, связи и место своего участка в общем графике.',
    ],
    demoEmail: 'prorab@pmp-esup.ru',
    demoPassword: 'prorab2025',
  },
  {
    id: 'admin',
    label: 'Администратор',
    shortDesc: 'Справочники: сотрудники, подрядчики, пользователи, создание проектов',
    permissionsSummary:
      'Администрирование учётных записей, прав доступа, корпоративных справочников и инициализация новых проектов.',
    visibleSections: [
      'Панель «Пользователи и роли» (управление аккаунтами и ролями)',
      'Справочники команды ИТР и подрядных организаций',
      'Все проектные модули (Портфель, Дашборд, Гант, Задачник, Накопительная, Финансы, Риски) — только просмотр',
    ],
    editableActions: [
      'Добавление, смена роли и удаление пользователей системы в модальном окне «Пользователи и роли»',
      'Пополнение справочников сотрудников команды и подрядных организаций',
      'Создание новых проектов (с нуля, из шаблона или импортом Excel/CSV) и удаление тестовых объектов',
    ],
    restrictedActions: [
      'Редактирование календарного графика Ганта, сроков, связей и объёмов',
      'Ввод выполнения в Накопительной ведомости и правка сметы CBS / финансов',
      'Изменение рисков, паспорта проекта и применение рекомендаций по графику',
    ],
    workScenarios: [
      'Онбординг сотрудника: администратор создаёт учётную запись для нового сметчика в разделе «Пользователи и роли» и добавляет нового фасадного субподрядчика.',
      'Запуск нового объекта: запускает мастер создания проекта, загружает Excel-смету и передаёт готовый проект руководителю.',
    ],
    demoEmail: 'admin@pmp-esup.ru',
    demoPassword: 'adm2025',
  },
];

export const DEFAULT_USERS: UserAccount[] = [
  {
    id: 'u-director',
    name: 'Авдеев Виктор Степанович',
    email: 'director@pmp-esup.ru',
    password: 'dir2025',
    role: 'director',
    title: 'Генеральный директор / Куратор портфеля (демо)',
  },
  {
    id: 'u-pm',
    name: 'Савельев Максим Олегович',
    email: 'pm@pmp-esup.ru',
    password: 'pm2025',
    role: 'pm',
    title: 'Руководитель проекта (PMP, демо)',
  },
  {
    id: 'u-manager',
    name: 'Белов Сергей Тихонович',
    email: 'manager@pmp-esup.ru',
    password: 'mgr2025',
    role: 'manager',
    title: 'Менеджер строительного проекта (демо)',
  },
  {
    id: 'u-estimator',
    name: 'Трофимова Дарья Геннадьевна',
    email: 'smeta@pmp-esup.ru',
    password: 'est2025',
    role: 'estimator',
    title: 'Ведущий инженер-сметчик (демо)',
  },
  {
    id: 'u-bureau',
    name: 'Кузнецова Елена Андреевна',
    email: 'bureau@pmp-esup.ru',
    password: 'bur2025',
    role: 'bureau',
    title: 'Ведущий инженер проектного бюро (демо)',
  },
  {
    id: 'u-foreman',
    name: 'Комаров Илья Фёдорович',
    email: 'prorab@pmp-esup.ru',
    password: 'prorab2025',
    role: 'foreman',
    title: 'Прораб строительного участка (демо)',
  },
  {
    id: 'u-admin',
    name: 'Ермаков Денис Георгиевич',
    email: 'admin@pmp-esup.ru',
    password: 'adm2025',
    role: 'admin',
    title: 'Системный администратор (демо)',
  },
];

export function getRolePermissions(role: RoleId): RolePermissions {
  switch (role) {
    case 'director':
      return {
        canViewAllModules: false,
        canEditSchedule: false,
        canEditTasks: false,
        canEditLinks: false,
        canEditSpecs: false,
        canEditTeamAssignments: false,
        canEditEstimate: false,
        canEditFinances: false,
        canEditRisks: false,
        canEditPassport: false,
        canManageDirectories: false,
        canManageUsers: false,
        canCreateProjects: false,
        canDeleteProjects: false,
        canApplyRecommendations: false,
        canSubmitDailyReport: false,
        canEditForecast: false,
      };
    case 'pm':
      return {
        canViewAllModules: true,
        canEditSchedule: true,
        canEditTasks: true,
        canEditLinks: true,
        canEditSpecs: true,
        canEditTeamAssignments: true,
        canEditEstimate: true,
        canEditFinances: true,
        canEditRisks: true,
        canEditPassport: true,
        canManageDirectories: true,
        canManageUsers: false,
        canCreateProjects: true,
        canDeleteProjects: true,
        canApplyRecommendations: true,
        canSubmitDailyReport: true,
        canEditForecast: true,
      };
    case 'manager':
      return {
        canViewAllModules: true,
        canEditSchedule: true,
        canEditTasks: true,
        canEditLinks: true,
        canEditSpecs: true,
        canEditTeamAssignments: true,
        canEditEstimate: false,
        canEditFinances: false,
        canEditRisks: true,
        canEditPassport: true,
        canManageDirectories: false,
        canManageUsers: false,
        canCreateProjects: false,
        canDeleteProjects: false,
        canApplyRecommendations: true,
        canSubmitDailyReport: false,
        canEditForecast: true,
      };
    case 'estimator':
      return {
        canViewAllModules: true,
        canEditSchedule: false,
        canEditTasks: false,
        canEditLinks: false,
        canEditSpecs: false,
        canEditTeamAssignments: false,
        canEditEstimate: true,
        canEditFinances: true,
        canEditRisks: false,
        canEditPassport: false,
        canManageDirectories: false,
        canManageUsers: false,
        canCreateProjects: false,
        canDeleteProjects: false,
        canApplyRecommendations: false,
        canSubmitDailyReport: false,
        canEditForecast: false,
      };
    case 'bureau':
      return {
        canViewAllModules: true,
        canEditSchedule: false,
        canEditTasks: false,
        canEditLinks: false,
        canEditSpecs: false,
        canEditTeamAssignments: false,
        canEditEstimate: false,
        canEditFinances: false,
        canEditRisks: false,
        canEditPassport: false,
        canManageDirectories: false,
        canManageUsers: false,
        canCreateProjects: true,
        canDeleteProjects: false,
        canApplyRecommendations: false,
        canSubmitDailyReport: false,
        canEditForecast: false,
      };
    case 'foreman':
      return {
        canViewAllModules: false,
        canEditSchedule: false,
        canEditTasks: false,
        canEditLinks: false,
        canEditSpecs: false,
        canEditTeamAssignments: false,
        canEditEstimate: false,
        canEditFinances: false,
        canEditRisks: false,
        canEditPassport: false,
        canManageDirectories: false,
        canManageUsers: false,
        canCreateProjects: false,
        canDeleteProjects: false,
        canApplyRecommendations: false,
        canSubmitDailyReport: true,
        canEditForecast: false,
      };
    case 'admin':
      return {
        canViewAllModules: true,
        canEditSchedule: false,
        canEditTasks: false,
        canEditLinks: false,
        canEditSpecs: false,
        canEditTeamAssignments: false,
        canEditEstimate: false,
        canEditFinances: false,
        canEditRisks: false,
        canEditPassport: false,
        canManageDirectories: true,
        canManageUsers: true,
        canCreateProjects: true,
        canDeleteProjects: true,
        canApplyRecommendations: false,
        canSubmitDailyReport: false,
        canEditForecast: false,
      };
  }
}

export function getRoleLabel(role: RoleId): string {
  return ROLE_DEFINITIONS.find((r) => r.id === role)?.label || role;
}

interface AuthContextValue {
  users: UserAccount[];
  currentUser: UserAccount | null;
  permissions: RolePermissions;
  loginWithCredentials: (email: string, password: string) => { ok: boolean; error?: string; user?: UserAccount };
  loginAsRole: (role: RoleId) => UserAccount | null;
  logout: () => void;
  addUser: (user: Omit<UserAccount, 'id'>) => void;
  updateUserRole: (userId: string, role: RoleId) => void;
  deleteUser: (userId: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [users, setUsers] = useState<UserAccount[]>(() => [...DEFAULT_USERS]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  const currentUser = useMemo(
    () => (currentUserId ? users.find((u) => u.id === currentUserId) || null : null),
    [users, currentUserId]
  );

  const permissions = useMemo(
    () => getRolePermissions(currentUser?.role || 'director'),
    [currentUser]
  );

  const loginWithCredentials = useCallback(
    (email: string, password: string) => {
      const normEmail = email.trim().toLowerCase();
      const found = users.find(
        (u) => u.email.trim().toLowerCase() === normEmail && u.password === password
      );
      if (!found) {
        return { ok: false, error: 'Неверный email или пароль. Проверьте данные или выберите плитку роли.' };
      }
      setCurrentUserId(found.id);
      return { ok: true, user: found };
    },
    [users]
  );

  const loginAsRole = useCallback(
    (role: RoleId) => {
      const found = users.find((u) => u.role === role) || DEFAULT_USERS.find((u) => u.role === role) || null;
      if (!found) return null;
      setCurrentUserId(found.id);
      return found;
    },
    [users]
  );

  const logout = useCallback(() => {
    setCurrentUserId(null);
  }, []);

  const addUser = useCallback((user: Omit<UserAccount, 'id'>) => {
    const id = `u-${Date.now().toString(36)}`;
    setUsers((prev) => [...prev, { ...user, id }]);
  }, []);

  const updateUserRole = useCallback((userId: string, role: RoleId) => {
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role } : u)));
  }, []);

  const deleteUser = useCallback(
    (userId: string) => {
      if (userId === currentUserId) return;
      setUsers((prev) => prev.filter((u) => u.id !== userId));
    },
    [currentUserId]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      users,
      currentUser,
      permissions,
      loginWithCredentials,
      loginAsRole,
      logout,
      addUser,
      updateUserRole,
      deleteUser,
    }),
    [
      users,
      currentUser,
      permissions,
      loginWithCredentials,
      loginAsRole,
      logout,
      addUser,
      updateUserRole,
      deleteUser,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
