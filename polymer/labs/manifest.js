/**
 * Работы комнаты «Полимеры» — «Контроль качества полимерных материалов» (ККПМ / ПМСБ 4308), 4 курс.
 * Страница комнаты — polymer.html (<html data-room="polymer">); движок app/ общий с лабораторией органики.
 * dir — папка работы относительно app/; у работ в разработке её нет (на главной — «в разработке»).
 * briefing — вводное занятие (инструктаж): его запись открывает остальные работы.
 * Номера (number) — сегмент маршрута в polymer.html (#/lab/01) и не пересекаются с органикой: у каждой страницы свой список.
 */
import { L } from '../../app/i18n.js';

const A = { light: '#1f4fa8', dark: '#8fb6f2' };
const row = (n, title, extra = {}) => ({ id: `lab-p${n}`, number: n, display: String(Number(n)), order: Number(n), status: 'draft', requires: ['lab-p00'], accent: A, title, ...extra });

export const POLYMER = [
  row('00', L('Техника безопасности и правила работы', 'Қауіпсіздік техникасы және еңбек ережелері', 'Lab safety and work rules'),
    { display: L('Вводное', 'Кіріспе', 'Intro'), status: 'ready', requires: [], briefing: true, dir: '../polymer/labs/lab-p00' }),
  // практическое занятие 1-й недели (уроки 2–3): урок 2 открывается после допуска преподавателя
  row('10', L('Пластики вокруг нас', 'Айналамыздағы пластиктер', 'Plastics around us'),
    { display: L('Практика', 'Практика', 'Practice'), mark: L('П', 'П', 'P'), order: 0.5, status: 'ready', dir: '../polymer/labs/lab-p10' }),
  row('01', L('Предварительные испытания полимеров', 'Полимерлерді алдын ала сынау', 'Preliminary tests of polymers'),
    { status: 'ready', dir: '../polymer/labs/lab-p01' }),
  row('02', L('Определение плотности методом гидростатического взвешивания', 'Гидростатикалық өлшеу әдісімен тығыздықты анықтау', 'Density by hydrostatic weighing')),
  row('03', L('Определение содержания влаги и летучих веществ', 'Ылғал мен ұшпа заттардың құрамын анықтау', 'Moisture and volatile content')),
  row('04', L('Определение содержания связующего в композите', 'Композиттегі байланыстырғыштың құрамын анықтау', 'Binder content of a composite')),
  row('05', L('Определение физических свойств', 'Физикалық қасиеттерін анықтау', 'Physical properties')),
  row('06', L('Водопоглощение и химическая стойкость', 'Суды сіңіру және химиялық төзімділік', 'Water absorption and chemical resistance')),
  row('07', L('Определение механических свойств', 'Механикалық қасиеттерін анықтау', 'Mechanical properties')),
  row('08', L('Определение теплостойкости', 'Ыстыққа төзімділікті анықтау', 'Heat resistance')),
  row('09', L('Анализ полимеров по поведению в пламени', 'Полимерлерді жалындағы әрекеті бойынша талдау', 'Identifying polymers by their behaviour in a flame')),
];
