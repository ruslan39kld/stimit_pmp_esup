import type { CumulativeEstimateItem, CumulativeSectionId, Task } from '../types/project';

export interface CumulativeSectionMeta {
  id: CumulativeSectionId;
  code: string;
  title: string;
}

export const CUMULATIVE_SECTIONS: CumulativeSectionMeta[] = [
  { id: 'pir', code: '01', title: 'ПИР' },
  { id: 'prep', code: '02', title: 'Подготовительные' },
  { id: 'main', code: '03', title: 'Главный корпус' },
  { id: 'pak', code: '04', title: 'ПАК' },
  { id: 'networks', code: '05', title: 'Наружные сети' },
  { id: 'blag', code: '06', title: 'Благоустройство' },
];

export const CUMULATIVE_MONTH_OPTIONS: Array<{ key: string; label: string }> = [
  { key: '2025-01', label: 'Январь 2025 (закрытие до среза)' },
  { key: '2025-02', label: 'Февраль 2025 (текущий отчётный месяц)' },
  { key: '2025-03', label: 'Март 2025' },
  { key: '2025-04', label: 'Апрель 2025' },
  { key: '2025-05', label: 'Май 2025' },
  { key: '2025-06', label: 'Июнь 2025' },
  { key: '2025-07', label: 'Июль 2025' },
  { key: '2025-08', label: 'Август 2025' },
  { key: '2025-09', label: 'Сентябрь 2025' },
  { key: '2025-10', label: 'Октябрь 2025' },
  { key: '2025-11', label: 'Ноябрь 2025' },
  { key: '2025-12', label: 'Декабрь 2025' },
];

export const DEFAULT_CUMULATIVE_MONTH = '2025-02';

interface RawCumulativeSeed {
  id: string;
  sectionId: CumulativeSectionId;
  sectionTitle: string;
  cbsCode: string;
  name: string;
  unit: string;
  quantity: number;
  unitPriceNoVat: number;
  contractorId: string;
  baseCumulativeFact: number;
  jan2025Fact: number;
  linkedTaskUids: number[];
}

const HOSPITAL_CUMULATIVE_SEEDS: RawCumulativeSeed[] = [
  // 01. ПИР — 1 450 000 000 ₽
  {
    id: 'cum-01-01',
    sectionId: 'pir',
    sectionTitle: 'ПИР',
    cbsCode: 'CBS-01.01',
    name: 'Инженерно-геодезические и инженерно-геологические изыскания площадки',
    unit: 'компл.',
    quantity: 5,
    unitPriceNoVat: 19_000_000,
    contractorId: 'geo',
    baseCumulativeFact: 32_000_000,
    jan2025Fact: 6_000_000,
    linkedTaskUids: [17],
  },
  {
    id: 'cum-01-02',
    sectionId: 'pir',
    sectionTitle: 'ПИР',
    cbsCode: 'CBS-01.02',
    name: 'Разработка генерального плана и проекта организации строительства (ПОС)',
    unit: 'компл.',
    quantity: 1,
    unitPriceNoVat: 125_000_000,
    contractorId: 'proekt',
    baseCumulativeFact: 30_000_000,
    jan2025Fact: 6_000_000,
    linkedTaskUids: [17],
  },
  {
    id: 'cum-01-03',
    sectionId: 'pir',
    sectionTitle: 'ПИР',
    cbsCode: 'CBS-01.03',
    name: 'Рабочая документация АР, КЖ, КМ Главного лечебного корпуса',
    unit: 'компл.',
    quantity: 12,
    unitPriceNoVat: 32_500_000,
    contractorId: 'proekt',
    baseCumulativeFact: 46_000_000,
    jan2025Fact: 10_000_000,
    linkedTaskUids: [25, 35, 51, 944],
  },
  {
    id: 'cum-01-04',
    sectionId: 'pir',
    sectionTitle: 'ПИР',
    cbsCode: 'CBS-01.04',
    name: 'Рабочая документация ПАК, КПП 2–5, подземного и наземного паркинга',
    unit: 'компл.',
    quantity: 4,
    unitPriceNoVat: 45_000_000,
    contractorId: 'proekt',
    baseCumulativeFact: 30_000_000,
    jan2025Fact: 6_000_000,
    linkedTaskUids: [46, 47, 48, 945],
  },
  {
    id: 'cum-01-05',
    sectionId: 'pir',
    sectionTitle: 'ПИР',
    cbsCode: 'CBS-01.05',
    name: 'Проектирование внутренних инженерных систем, АСУД и медгазов (ИОС)',
    unit: 'компл.',
    quantity: 8,
    unitPriceNoVat: 42_500_000,
    contractorId: 'proekt',
    baseCumulativeFact: 22_000_000,
    jan2025Fact: 5_000_000,
    linkedTaskUids: [118, 120, 121, 125],
  },
  {
    id: 'cum-01-06',
    sectionId: 'pir',
    sectionTitle: 'ПИР',
    cbsCode: 'CBS-01.06',
    name: 'Технологические решения и медико-техническое задание (МТЗ)',
    unit: 'компл.',
    quantity: 2,
    unitPriceNoVat: 110_000_000,
    contractorId: 'proekt',
    baseCumulativeFact: 14_000_000,
    jan2025Fact: 3_000_000,
    linkedTaskUids: [1000],
  },
  {
    id: 'cum-01-07',
    sectionId: 'pir',
    sectionTitle: 'ПИР',
    cbsCode: 'CBS-01.07',
    name: 'Сопровождение ГГЭ и авторский надзор за строительством объекта',
    unit: 'мес.',
    quantity: 25,
    unitPriceNoVat: 4_000_000,
    contractorId: 'tz',
    baseCumulativeFact: 8_000_000,
    jan2025Fact: 2_000_000,
    linkedTaskUids: [6625, 123],
  },

  // 02. Подготовительные — 2 150 000 000 ₽
  {
    id: 'cum-02-01',
    sectionId: 'prep',
    sectionTitle: 'Подготовительные',
    cbsCode: 'CBS-02.01',
    name: 'Освобождение территории, вырубка, устройство временного ограждения',
    unit: 'м²',
    quantity: 48_000,
    unitPriceNoVat: 2_500,
    contractorId: 'gen',
    baseCumulativeFact: 108_000_000,
    jan2025Fact: 12_000_000,
    linkedTaskUids: [211, 213],
  },
  {
    id: 'cum-02-02',
    sectionId: 'prep',
    sectionTitle: 'Подготовительные',
    cbsCode: 'CBS-02.02',
    name: 'Временные дороги из плит ПАГ, бытовой городок и временное электроснабжение',
    unit: 'м²',
    quantity: 18_000,
    unitPriceNoVat: 12_500,
    contractorId: 'gen',
    baseCumulativeFact: 80_000_000,
    jan2025Fact: 15_000_000,
    linkedTaskUids: [691, 232, 942],
  },
  {
    id: 'cum-02-03',
    sectionId: 'prep',
    sectionTitle: 'Подготовительные',
    cbsCode: 'CBS-02.03',
    name: 'Монтаж, эксплуатация и демонтаж башенных кранов (5 ед.)',
    unit: 'шт.',
    quantity: 5,
    unitPriceNoVat: 48_000_000,
    contractorId: 'gen',
    baseCumulativeFact: 40_000_000,
    jan2025Fact: 8_000_000,
    linkedTaskUids: [680, 681, 682, 683, 1028],
  },
  {
    id: 'cum-02-04',
    sectionId: 'prep',
    sectionTitle: 'Подготовительные',
    cbsCode: 'CBS-02.04',
    name: 'Устройство шпунтового ограждения котлована и обвязочного пояса с забиркой',
    unit: 'т',
    quantity: 3_600,
    unitPriceNoVat: 145_000,
    contractorId: 'geo',
    baseCumulativeFact: 76_000_000,
    jan2025Fact: 16_000_000,
    linkedTaskUids: [685, 686, 703],
  },
  {
    id: 'cum-02-05',
    sectionId: 'prep',
    sectionTitle: 'Подготовительные',
    cbsCode: 'CBS-02.05',
    name: 'Механизированная разработка котлована, вывоз и утилизация грунта',
    unit: 'м³',
    quantity: 185_000,
    unitPriceNoVat: 2_400,
    contractorId: 'geo',
    baseCumulativeFact: 58_000_000,
    jan2025Fact: 10_000_000,
    linkedTaskUids: [688, 689, 703],
  },
  {
    id: 'cum-02-06',
    sectionId: 'prep',
    sectionTitle: 'Подготовительные',
    cbsCode: 'CBS-02.06',
    name: 'Устройство песчаного и щебёночного основания под фундаментные плиты',
    unit: 'м³',
    quantity: 62_000,
    unitPriceNoVat: 4_500,
    contractorId: 'geo',
    baseCumulativeFact: 34_000_000,
    jan2025Fact: 8_000_000,
    linkedTaskUids: [693, 1101, 695],
  },
  {
    id: 'cum-02-07',
    sectionId: 'prep',
    sectionTitle: 'Подготовительные',
    cbsCode: 'CBS-02.07',
    name: 'Устройство бетонной подготовки (бетон В7,5) и гидроизоляции с защитной стяжкой',
    unit: 'м²',
    quantity: 40_000,
    unitPriceNoVat: 8_000,
    contractorId: 'geo',
    baseCumulativeFact: 11_000_000,
    jan2025Fact: 4_000_000,
    linkedTaskUids: [695, 696],
  },

  // 03. Главный корпус — 18 400 000 000 ₽
  {
    id: 'cum-03-01',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.01',
    name: 'Монолитные железобетонные фундаментные плиты (бетон В30 W8, армирование)',
    unit: 'м³',
    quantity: 28_000,
    unitPriceNoVat: 32_000,
    contractorId: 'mon',
    baseCumulativeFact: 38_000_000,
    jan2025Fact: 10_000_000,
    linkedTaskUids: [702, 707],
  },
  {
    id: 'cum-03-02',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.02',
    name: 'Монолитные вертикальные конструкции — колонны и стены (бетон В35)',
    unit: 'м³',
    quantity: 46_000,
    unitPriceNoVat: 38_000,
    contractorId: 'mon',
    baseCumulativeFact: 33_000_000,
    jan2025Fact: 12_000_000,
    linkedTaskUids: [711, 714, 717, 720, 777],
  },
  {
    id: 'cum-03-03',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.03',
    name: 'Монолитные железобетонные плиты перекрытий и покрытий (бетон В30)',
    unit: 'м³',
    quantity: 64_000,
    unitPriceNoVat: 36_000,
    contractorId: 'mon',
    baseCumulativeFact: 16_000_000,
    jan2025Fact: 6_000_000,
    linkedTaskUids: [723, 726, 729, 778],
  },
  {
    id: 'cum-03-04',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.04',
    name: 'Наружная кладка из газобетонных блоков и кирпича, перегородки ГКЛ',
    unit: 'м²',
    quantity: 82_000,
    unitPriceNoVat: 11_000,
    contractorId: 'klad',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [837, 983],
  },
  {
    id: 'cum-03-05',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.05',
    name: 'Устройство эксплуатируемой инверсионной кровли Главного корпуса',
    unit: 'м²',
    quantity: 19_500,
    unitPriceNoVat: 24_000,
    contractorId: 'krov',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [982],
  },
  {
    id: 'cum-03-06',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.06',
    name: 'Навесной вентилируемый фасад (керамогранит, кассеты, утеплитель)',
    unit: 'м²',
    quantity: 54_000,
    unitPriceNoVat: 28_500,
    contractorId: 'krov',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [844],
  },
  {
    id: 'cum-03-07',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.07',
    name: 'Светопрозрачные конструкции — наружные окна, витражи и входные группы',
    unit: 'м²',
    quantity: 22_000,
    unitPriceNoVat: 38_000,
    contractorId: 'okna',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [846, 847, 981, 861],
  },
  {
    id: 'cum-03-08',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.08',
    name: 'Устройство цементно-песчаной стяжки и антистатических наливных полов',
    unit: 'м²',
    quantity: 98_000,
    unitPriceNoVat: 7_500,
    contractorId: 'otd',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [984],
  },
  {
    id: 'cum-03-09',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.09',
    name: 'Чистовая отделка лечебных отделений, операционных блоков и чистых помещений',
    unit: 'м²',
    quantity: 110_000,
    unitPriceNoVat: 22_000,
    contractorId: 'otd',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [999, 6536, 6548, 6559],
  },
  {
    id: 'cum-03-10',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.10',
    name: 'Поставка, монтаж и ПНР больничных, грузовых и пассажирских лифтов',
    unit: 'шт.',
    quantity: 24,
    unitPriceNoVat: 32_000_000,
    contractorId: 'lift',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [5501, 5504, 5505],
  },
  {
    id: 'cum-03-11',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.11',
    name: 'Внутренние системы отопления, общеобменной вентиляции, холодоснабжения и ИТП',
    unit: 'м²',
    quantity: 110_000,
    unitPriceNoVat: 18_500,
    contractorId: 'inz',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [5059, 6551, 6550],
  },
  {
    id: 'cum-03-12',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.12',
    name: 'Внутреннее электроснабжение, освещение, слаботочные сети, АУПТ и СКУД',
    unit: 'м²',
    quantity: 110_000,
    unitPriceNoVat: 15_000,
    contractorId: 'inz',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [99, 6537, 6549],
  },
  {
    id: 'cum-03-13',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.13',
    name: 'Системы медицинского газоснабжения (кислород, вакуум, сжатый воздух)',
    unit: 'точка',
    quantity: 2_400,
    unitPriceNoVat: 295_000,
    contractorId: 'inz',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [135],
  },
  {
    id: 'cum-03-14',
    sectionId: 'main',
    sectionTitle: 'Главный корпус',
    cbsCode: 'CBS-03.14',
    name: 'Поставка, монтаж и ПНР тяжёлого медицинского оборудования (МРТ, КТ, ангиограф)',
    unit: 'компл.',
    quantity: 26,
    unitPriceNoVat: 53_500_000,
    contractorId: 'gen',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [5279, 5278, 1000],
  },

  // 04. ПАК — 3 400 000 000 ₽
  {
    id: 'cum-04-01',
    sectionId: 'pak',
    sectionTitle: 'ПАК',
    cbsCode: 'CBS-04.01',
    name: 'Разработка грунта и бетонная подготовка ПАК и подземного паркинга',
    unit: 'м³',
    quantity: 32_000,
    unitPriceNoVat: 9_000,
    contractorId: 'geo',
    baseCumulativeFact: 12_000_000,
    jan2025Fact: 3_000_000,
    linkedTaskUids: [867, 868, 886],
  },
  {
    id: 'cum-04-02',
    sectionId: 'pak',
    sectionTitle: 'ПАК',
    cbsCode: 'CBS-04.02',
    name: 'Монолитный железобетонный каркас и фундаментные плиты подземного паркинга',
    unit: 'м³',
    quantity: 18_500,
    unitPriceNoVat: 34_000,
    contractorId: 'mon',
    baseCumulativeFact: 19_000_000,
    jan2025Fact: 6_000_000,
    linkedTaskUids: [869, 6614, 6615, 6616, 6617],
  },
  {
    id: 'cum-04-03',
    sectionId: 'pak',
    sectionTitle: 'ПАК',
    cbsCode: 'CBS-04.03',
    name: 'Монолитные конструкции и перекрытия этажей корпуса ПАК',
    unit: 'м³',
    quantity: 11_000,
    unitPriceNoVat: 36_000,
    contractorId: 'mon',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [869, 871, 872, 873, 874],
  },
  {
    id: 'cum-04-04',
    sectionId: 'pak',
    sectionTitle: 'ПАК',
    cbsCode: 'CBS-04.04',
    name: 'Кровля и фасадные системы ПАК и наземного паркинга',
    unit: 'м²',
    quantity: 19_000,
    unitPriceNoVat: 24_000,
    contractorId: 'krov',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [875, 877, 890],
  },
  {
    id: 'cum-04-05',
    sectionId: 'pak',
    sectionTitle: 'ПАК',
    cbsCode: 'CBS-04.05',
    name: 'Кладочные работы, заполнение проёмов и витражное остекление ПАК',
    unit: 'м²',
    quantity: 14_000,
    unitPriceNoVat: 21_500,
    contractorId: 'klad',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [5609, 5610, 5611],
  },
  {
    id: 'cum-04-06',
    sectionId: 'pak',
    sectionTitle: 'ПАК',
    cbsCode: 'CBS-04.06',
    name: 'Внутренняя отделка специальных помещений ПАК и проездов паркинга',
    unit: 'м²',
    quantity: 24_000,
    unitPriceNoVat: 15_500,
    contractorId: 'otd',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [5617],
  },
  {
    id: 'cum-04-07',
    sectionId: 'pak',
    sectionTitle: 'ПАК',
    cbsCode: 'CBS-04.07',
    name: 'Инженерные сети, вентиляция, АУПТ и СОУЭ корпусов ПАК и паркинга',
    unit: 'компл.',
    quantity: 3,
    unitPriceNoVat: 220_000_000,
    contractorId: 'inz',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [163, 972, 962, 964],
  },
  {
    id: 'cum-04-08',
    sectionId: 'pak',
    sectionTitle: 'ПАК',
    cbsCode: 'CBS-04.08',
    name: 'Строительство КПП 2–5, трансформаторной и вспомогательных сооружений',
    unit: 'компл.',
    quantity: 4,
    unitPriceNoVat: 74_500_000,
    contractorId: 'gen',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [47],
  },

  // 05. Наружные сети — 3 100 000 000 ₽
  {
    id: 'cum-05-01',
    sectionId: 'networks',
    sectionTitle: 'Наружные сети',
    cbsCode: 'CBS-05.01',
    name: 'Наружные сети водоснабжения (В1, В2) с колодцами и узлами учёта',
    unit: 'п.м.',
    quantity: 4_800,
    unitPriceNoVat: 65_000,
    contractorId: 'inz',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [91],
  },
  {
    id: 'cum-05-02',
    sectionId: 'networks',
    sectionTitle: 'Наружные сети',
    cbsCode: 'CBS-05.02',
    name: 'Хозяйственно-бытовая канализация и внутриплощадочная КНС',
    unit: 'п.м.',
    quantity: 3_600,
    unitPriceNoVat: 95_000,
    contractorId: 'inz',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [978, 83],
  },
  {
    id: 'cum-05-03',
    sectionId: 'networks',
    sectionTitle: 'Наружные сети',
    cbsCode: 'CBS-05.03',
    name: 'Дождевая (ливневая) канализация и локальные очистные сооружения',
    unit: 'п.м.',
    quantity: 4_200,
    unitPriceNoVat: 85_000,
    contractorId: 'inz',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [89],
  },
  {
    id: 'cum-05-04',
    sectionId: 'networks',
    sectionTitle: 'Наружные сети',
    cbsCode: 'CBS-05.04',
    name: 'Наружные сети теплоснабжения в ППУ-изоляции (2Ду400) до корпусов',
    unit: 'п.м.',
    quantity: 2_900,
    unitPriceNoVat: 140_000,
    contractorId: 'energo',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [84],
  },
  {
    id: 'cum-05-05',
    sectionId: 'networks',
    sectionTitle: 'Наружные сети',
    cbsCode: 'CBS-05.05',
    name: 'Наружные сети электроснабжения 20 кВ, БКТП и резервные ДГУ',
    unit: 'компл.',
    quantity: 4,
    unitPriceNoVat: 175_000_000,
    contractorId: 'energo',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [85],
  },
  {
    id: 'cum-05-06',
    sectionId: 'networks',
    sectionTitle: 'Наружные сети',
    cbsCode: 'CBS-05.06',
    name: 'Наружные кабельные линии 0,4 кВ и распределительные пункты площадки',
    unit: 'п.м.',
    quantity: 8_500,
    unitPriceNoVat: 44_000,
    contractorId: 'energo',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [6627],
  },
  {
    id: 'cum-05-07',
    sectionId: 'networks',
    sectionTitle: 'Наружные сети',
    cbsCode: 'CBS-05.07',
    name: 'Подземный коммуникационный коллектор (сборные ж/б блоки, гидроизоляция)',
    unit: 'п.м.',
    quantity: 1_200,
    unitPriceNoVat: 310_000,
    contractorId: 'mon',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [86],
  },
  {
    id: 'cum-05-08',
    sectionId: 'networks',
    sectionTitle: 'Наружные сети',
    cbsCode: 'CBS-05.08',
    name: 'Наружные сети связи, ВОЛС, СС и периметральное видеонаблюдение',
    unit: 'п.м.',
    quantity: 6_000,
    unitPriceNoVat: 39_500,
    contractorId: 'inz',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [90],
  },

  // 06. Благоустройство — 1 700 000 000 ₽
  {
    id: 'cum-06-01',
    sectionId: 'blag',
    sectionTitle: 'Благоустройство',
    cbsCode: 'CBS-06.01',
    name: 'Вертикальная планировка территории и разработка грунта под проезды',
    unit: 'м³',
    quantity: 95_000,
    unitPriceNoVat: 2_800,
    contractorId: 'blag',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [2649, 1130],
  },
  {
    id: 'cum-06-02',
    sectionId: 'blag',
    sectionTitle: 'Благоустройство',
    cbsCode: 'CBS-06.02',
    name: 'Устройство проездов, автостоянок и вертолётной площадки из асфальтобетона',
    unit: 'м²',
    quantity: 42_000,
    unitPriceNoVat: 12_500,
    contractorId: 'blag',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [10571, 936],
  },
  {
    id: 'cum-06-03',
    sectionId: 'blag',
    sectionTitle: 'Благоустройство',
    cbsCode: 'CBS-06.03',
    name: 'Устройство тротуаров из брусчатки, бортового камня и монолитных подпорных стен',
    unit: 'м²',
    quantity: 26_000,
    unitPriceNoVat: 11_000,
    contractorId: 'blag',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [937, 938, 1131],
  },
  {
    id: 'cum-06-04',
    sectionId: 'blag',
    sectionTitle: 'Благоустройство',
    cbsCode: 'CBS-06.04',
    name: 'Устройство периметрального ограждения, шлагбаумов и ворот с СКУД',
    unit: 'п.м.',
    quantity: 2_400,
    unitPriceNoVat: 75_000,
    contractorId: 'blag',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [10570],
  },
  {
    id: 'cum-06-05',
    sectionId: 'blag',
    sectionTitle: 'Благоустройство',
    cbsCode: 'CBS-06.05',
    name: 'Озеленение территории, устройство газонов, высадка деревьев и установка МАФ',
    unit: 'м²',
    quantity: 52_000,
    unitPriceNoVat: 4_500,
    contractorId: 'blag',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [932, 933, 934, 935],
  },
  {
    id: 'cum-06-06',
    sectionId: 'blag',
    sectionTitle: 'Благоустройство',
    cbsCode: 'CBS-06.06',
    name: 'Наружное электроосвещение территории и архитектурная подсветка фасадов',
    unit: 'шт.',
    quantity: 220,
    unitPriceNoVat: 950_000,
    contractorId: 'energo',
    baseCumulativeFact: 0,
    jan2025Fact: 0,
    linkedTaskUids: [87, 88],
  },
];

export function buildHospitalCumulativeEstimate(
  scale = 1
): CumulativeEstimateItem[] {
  const safeScale = scale > 0 ? scale : 1;
  return HOSPITAL_CUMULATIVE_SEEDS.map((seed) => {
    const unitPriceNoVat = Math.round(seed.unitPriceNoVat * safeScale);
    const costNoVat = Math.round(seed.quantity * unitPriceNoVat);
    const vatAmount = Math.round(costNoVat * 0.2);
    const costWithVat = costNoVat + vatAmount;
    const baseCumulativeFact = Math.round(seed.baseCumulativeFact * safeScale);
    const janFact = Math.round(seed.jan2025Fact * safeScale);
    const monthlyFacts: Record<string, number> =
      janFact > 0 ? { '2025-01': janFact } : {};
    const autoMonthlyFacts: Record<string, number> =
      janFact > 0 ? { '2025-01': janFact } : {};

    return {
      id: seed.id,
      sectionId: seed.sectionId,
      sectionTitle: seed.sectionTitle,
      cbsCode: seed.cbsCode,
      name: seed.name,
      unit: seed.unit,
      quantity: seed.quantity,
      unitPriceNoVat,
      costNoVat,
      vatAmount,
      costWithVat,
      contractorId: seed.contractorId,
      baseCumulativeFact,
      monthlyFacts,
      autoMonthlyFacts,
      manualMonthlyMonths: {},
      linkedTaskUids: [...seed.linkedTaskUids],
    };
  });
}

export function getCumulativeItemTotalFact(item: CumulativeEstimateItem): number {
  let sumMonthly = 0;
  for (const val of Object.values(item.monthlyFacts || {})) {
    sumMonthly += Number(val) || 0;
  }
  return Math.max(0, item.baseCumulativeFact + sumMonthly);
}

export type CumulativeRowStatus = 'Выполнено' | 'В работе' | 'Не начато';

export interface CumulativeRowMetrics {
  linkedLeaves: Task[];
  linkedCount: number;
  completedLinkedCount: number;
  allLinkedCompleted: boolean;
  scheduleProgressRatio: number;
  scheduleFactRub: number;
  rawCumulativeFact: number;
  effectiveCumulativeFact: number;
  deviationRub: number;
  remainingRub: number;
  percent: number;
  isCompleted: boolean;
  status: CumulativeRowStatus;
}

export function resolveLinkedLeafTasks(
  linkedTaskUids: number[],
  taskMap: Map<number, Task>,
  childrenMap: Map<number | null, number[]>
): Task[] {
  const leafSet = new Set<number>();
  const visited = new Set<number>();

  const collect = (uid: number) => {
    if (visited.has(uid)) return;
    visited.add(uid);
    const t = taskMap.get(uid);
    if (!t) return;
    if (!t.summary) {
      leafSet.add(uid);
      return;
    }
    const kids = childrenMap.get(uid) || [];
    for (const k of kids) collect(k);
  };

  for (const uid of linkedTaskUids) {
    collect(uid);
  }

  const result: Task[] = [];
  for (const uid of leafSet) {
    const t = taskMap.get(uid);
    if (t) result.push(t);
  }
  return result;
}

export function computeCumulativeRowMetrics(
  item: CumulativeEstimateItem,
  taskMap: Map<number, Task>,
  childrenMap: Map<number | null, number[]>
): CumulativeRowMetrics {
  const linkedLeaves = resolveLinkedLeafTasks(item.linkedTaskUids, taskMap, childrenMap);
  const linkedCount = linkedLeaves.length;
  const completedLinkedCount = linkedLeaves.filter((t) => t.progress >= 100).length;
  const allLinkedCompleted = linkedCount > 0 && completedLinkedCount === linkedCount;

  let scheduleProgressRatio = 0;
  if (linkedCount > 0) {
    let totalW = 0;
    let weightedProg = 0;
    for (const t of linkedLeaves) {
      const w = t.budget > 0 ? t.budget : 1;
      totalW += w;
      weightedProg += w * (Math.max(0, Math.min(100, t.progress)) / 100);
    }
    scheduleProgressRatio = totalW > 0 ? weightedProg / totalW : 0;
  }

  const scheduleFactRub = allLinkedCompleted
    ? item.costNoVat
    : Math.round(item.costNoVat * scheduleProgressRatio);

  const rawCumulativeFact = getCumulativeItemTotalFact(item);
  const effectiveCumulativeFact = allLinkedCompleted
    ? Math.max(rawCumulativeFact, item.costNoVat)
    : rawCumulativeFact;

  const deviationRub = effectiveCumulativeFact - scheduleFactRub;
  const isCompleted =
    allLinkedCompleted || (item.costNoVat > 0 && effectiveCumulativeFact >= item.costNoVat);
  const remainingRub = isCompleted
    ? 0
    : Math.max(0, item.costNoVat - effectiveCumulativeFact);
  const percent = allLinkedCompleted
    ? 100
    : item.costNoVat > 0
      ? Math.min(100, (effectiveCumulativeFact / item.costNoVat) * 100)
      : 0;

  const status: CumulativeRowStatus = isCompleted
    ? 'Выполнено'
    : effectiveCumulativeFact > 0 || scheduleFactRub > 0
      ? 'В работе'
      : 'Не начато';

  return {
    linkedLeaves,
    linkedCount,
    completedLinkedCount,
    allLinkedCompleted,
    scheduleProgressRatio,
    scheduleFactRub,
    rawCumulativeFact,
    effectiveCumulativeFact,
    deviationRub,
    remainingRub,
    percent,
    isCompleted,
    status,
  };
}

function buildTaskLookup(tasks: Task[]) {
  const taskMap = new Map<number, Task>();
  const childrenMap = new Map<number | null, number[]>();
  for (const t of tasks) {
    taskMap.set(t.uid, t);
    const arr = childrenMap.get(t.pid) ?? [];
    arr.push(t.uid);
    childrenMap.set(t.pid, arr);
  }
  return { taskMap, childrenMap };
}

export function syncCumulativeFromScheduleDelta(
  items: CumulativeEstimateItem[],
  prevTasks: Task[],
  nextTasks: Task[],
  targetMonthKey: string = DEFAULT_CUMULATIVE_MONTH
): {
  nextItems: CumulativeEstimateItem[];
  autoUpdatedCodes: string[];
  autoClosedCodes: string[];
} {
  const prevLookup = buildTaskLookup(prevTasks);
  const nextLookup = buildTaskLookup(nextTasks);

  const autoUpdatedCodes: string[] = [];
  const autoClosedCodes: string[] = [];
  let changed = false;

  const nextItems = items.map((item) => {
    const prevMetrics = computeCumulativeRowMetrics(
      item,
      prevLookup.taskMap,
      prevLookup.childrenMap
    );
    const nextMetrics = computeCumulativeRowMetrics(
      item,
      nextLookup.taskMap,
      nextLookup.childrenMap
    );

    const deltaRatio =
      nextMetrics.scheduleProgressRatio - prevMetrics.scheduleProgressRatio;
    const isManual = Boolean(item.manualMonthlyMonths?.[targetMonthKey]);
    const needsCompletionClose =
      nextMetrics.allLinkedCompleted && nextMetrics.rawCumulativeFact < item.costNoVat;

    if (Math.abs(deltaRatio) < 1e-6 && !needsCompletionClose) {
      return item;
    }

    const deltaRub = Math.round(item.costNoVat * deltaRatio);
    const prevAuto =
      item.autoMonthlyFacts?.[targetMonthKey] ??
      (isManual ? 0 : (item.monthlyFacts?.[targetMonthKey] ?? 0));

    let nextAuto = Math.max(0, prevAuto + deltaRub);

    if (nextMetrics.allLinkedCompleted) {
      let otherMonthsSum = 0;
      for (const [mKey, mVal] of Object.entries(item.monthlyFacts || {})) {
        if (mKey !== targetMonthKey) {
          otherMonthsSum += Number(mVal) || 0;
        }
      }
      const basePlusOthers = item.baseCumulativeFact + otherMonthsSum;
      if (basePlusOthers + nextAuto < item.costNoVat) {
        nextAuto = item.costNoVat - basePlusOthers;
      }
    }

    const nextAutoFacts = {
      ...(item.autoMonthlyFacts || {}),
      [targetMonthKey]: nextAuto,
    };

    changed = true;

    // Manual override takes priority: keep monthlyFacts[targetMonthKey] intact
    if (isManual) {
      return {
        ...item,
        autoMonthlyFacts: nextAutoFacts,
      };
    }

    const prevMonthVal = item.monthlyFacts?.[targetMonthKey] ?? 0;
    if (nextAuto !== prevMonthVal) {
      autoUpdatedCodes.push(item.cbsCode);
    }
    if (nextMetrics.allLinkedCompleted && nextAuto > prevMonthVal) {
      autoClosedCodes.push(item.cbsCode);
    }

    return {
      ...item,
      autoMonthlyFacts: nextAutoFacts,
      monthlyFacts: {
        ...(item.monthlyFacts || {}),
        [targetMonthKey]: nextAuto,
      },
    };
  });

  // Fallback for any leaf task whose fact changed and is not directly linked to any row
  const directlyLinkedLeafUids = new Set<number>();
  for (const item of nextItems) {
    const resolved = resolveLinkedLeafTasks(
      item.linkedTaskUids,
      nextLookup.taskMap,
      nextLookup.childrenMap
    );
    for (const leaf of resolved) directlyLinkedLeafUids.add(leaf.uid);
  }

  const sectionDeltaRub = new Map<CumulativeSectionId, number>();
  for (const tNext of nextTasks) {
    if (tNext.summary || directlyLinkedLeafUids.has(tNext.uid)) continue;
    const tPrev = prevLookup.taskMap.get(tNext.uid);
    const deltaFact = tNext.fact - (tPrev?.fact ?? 0);
    if (deltaFact === 0) continue;

    let secId: CumulativeSectionId = 'main';
    const p = tNext.path || '';
    if (p.startsWith('1.1.2')) secId = 'pir';
    else if (p.startsWith('1.1.3') || p.startsWith('1.1.4.1')) secId = 'prep';
    else if (p.startsWith('1.1.4.3')) secId = 'pak';
    else if (p.startsWith('1.1.4.4')) secId = 'networks';
    else if (p.startsWith('1.1.4.5')) secId = 'blag';

    sectionDeltaRub.set(secId, (sectionDeltaRub.get(secId) ?? 0) + deltaFact);
  }

  if (sectionDeltaRub.size > 0) {
    for (const [secId, extraRub] of sectionDeltaRub.entries()) {
      if (extraRub === 0) continue;
      const targetIdx = nextItems.findIndex(
        (it) => it.sectionId === secId && !it.manualMonthlyMonths?.[targetMonthKey]
      );
      if (targetIdx === -1) continue;
      const targetItem = nextItems[targetIdx];
      const prevMonth = targetItem.monthlyFacts?.[targetMonthKey] ?? 0;
      const prevAuto = targetItem.autoMonthlyFacts?.[targetMonthKey] ?? prevMonth;
      const nextVal = Math.max(0, prevMonth + extraRub);
      const nextAutoVal = Math.max(0, prevAuto + extraRub);
      nextItems[targetIdx] = {
        ...targetItem,
        autoMonthlyFacts: {
          ...(targetItem.autoMonthlyFacts || {}),
          [targetMonthKey]: nextAutoVal,
        },
        monthlyFacts: {
          ...(targetItem.monthlyFacts || {}),
          [targetMonthKey]: nextVal,
        },
      };
      if (!autoUpdatedCodes.includes(targetItem.cbsCode)) {
        autoUpdatedCodes.push(targetItem.cbsCode);
      }
      changed = true;
    }
  }

  return {
    nextItems: changed ? nextItems : items,
    autoUpdatedCodes,
    autoClosedCodes,
  };
}

export function syncCumulativeItemsWithSchedule(
  items: CumulativeEstimateItem[],
  tasks: Task[],
  targetMonthKey: string = DEFAULT_CUMULATIVE_MONTH
): { nextItems: CumulativeEstimateItem[]; autoClosedCodes: string[] } {
  const { taskMap, childrenMap } = buildTaskLookup(tasks);

  const autoClosedCodes: string[] = [];
  let changed = false;

  const nextItems = items.map((item) => {
    const metrics = computeCumulativeRowMetrics(item, taskMap, childrenMap);
    if (metrics.allLinkedCompleted && metrics.rawCumulativeFact < item.costNoVat) {
      const missing = item.costNoVat - metrics.rawCumulativeFact;
      const curMonth = item.monthlyFacts?.[targetMonthKey] ?? 0;
      const curAuto = item.autoMonthlyFacts?.[targetMonthKey] ?? curMonth;
      const isManual = Boolean(item.manualMonthlyMonths?.[targetMonthKey]);
      changed = true;

      if (isManual) {
        return {
          ...item,
          autoMonthlyFacts: {
            ...(item.autoMonthlyFacts || {}),
            [targetMonthKey]: curAuto + missing,
          },
        };
      }

      autoClosedCodes.push(item.cbsCode);
      return {
        ...item,
        autoMonthlyFacts: {
          ...(item.autoMonthlyFacts || {}),
          [targetMonthKey]: curAuto + missing,
        },
        monthlyFacts: {
          ...(item.monthlyFacts || {}),
          [targetMonthKey]: curMonth + missing,
        },
      };
    }
    return item;
  });

  return { nextItems: changed ? nextItems : items, autoClosedCodes };
}

