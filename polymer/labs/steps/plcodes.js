/**
 * Плитки кодов переработки пластиков (значок-треугольник с цифрой, буквы, полимер, примеры вещей).
 * Общие для шагов pl-quiz (справка на стенде) и pl-items (раскрывающаяся справка над таблицей).
 */
import { h } from '../../../app/dom.js';
import { tr } from '../../../app/i18n.js';

const CSS = `
.plcodes{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));align-content:start}
.plcode{background:var(--panel,#fff);border:1px solid var(--line,#d9dee6);border-radius:10px;padding:10px 12px;display:grid;gap:4px;justify-items:start}
.plcode svg{width:54px;height:50px;color:var(--accent,#1f4fa8)}
.plcode b{font-size:15px}
.plcode span{font-size:13px;color:var(--muted,#5b6472);line-height:1.35}
.plcodes.sm{grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}
.plcodes.sm .plcode{padding:8px 10px}
.plcodes.sm .plcode svg{width:40px;height:37px}
`;
let cssDone = false;
function css() { if (cssDone || typeof document === 'undefined') return; cssDone = true; document.head.append(h('style', null, CSS)); }

/** Значок кода переработки: треугольник из стрелок с цифрой (простая схема, без чужих рисунков). */
function badge(n) {
  return h('span', { html: `<svg viewBox="0 0 60 56" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round">
    <path d="M24 8 L30 2 L36 8"/><path d="M30 2 L50 37"/><path d="M57 34 L50 41 L44 34"/><path d="M50 41 L10 41"/><path d="M10 48 L3 41 L10 34"/><path d="M3 41 L22 8"/>
    <text x="30" y="33" text-anchor="middle" font-size="17" font-weight="700" fill="currentColor" stroke="none" font-family="sans-serif">${n === '0' ? '?' : n}</text></svg>` });
}

export function codesChart(codes, small) {
  css();
  return h('div', { class: 'plcodes' + (small ? ' sm' : '') }, ...codes.filter((c) => c.id !== '0').map((c) => h('div', { class: 'plcode' },
    badge(c.id), h('b', null, `${c.id} · ${c.abbr}`), h('span', null, tr(c.name)), c.examples ? h('span', null, tr(c.examples)) : null)));
}

