/**
 * pl-quiz — обычные вопросы шага (как quiz), а на стенде — справка:
 *   step.chart = 'codes' — коды переработки пластиков (step.codes: [{ id, abbr, name, examples }]);
 *   step.chart = 'items' — таблица студента из state.items (step.cols: [{ key, label, options? }]) только для чтения.
 */
import quiz from '../../../app/steps/quiz.js';
import { h } from '../../../app/dom.js';
import { tr, L } from '../../../app/i18n.js';

const CSS = `
.plcodes{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));align-content:start}
.plcode{background:var(--panel,#fff);border:1px solid var(--line,#d9dee6);border-radius:10px;padding:10px 12px;display:grid;gap:4px;justify-items:start}
.plcode svg{width:54px;height:50px;color:var(--accent,#1f4fa8)}
.plcode b{font-size:15px}
.plcode span{font-size:13px;color:var(--muted,#5b6472);line-height:1.35}
.plmine{width:100%;border-collapse:collapse;font-size:14px;background:var(--panel,#fff)}
.plmine th,.plmine td{border:1px solid var(--line,#d9dee6);padding:6px 8px;text-align:left;vertical-align:top}
.plmine th{font-size:13px;color:var(--muted,#5b6472);font-weight:600}
.plminew{overflow-x:auto;max-width:100%}
`;
let cssDone = false;
function css() { if (cssDone || typeof document === 'undefined') return; cssDone = true; document.head.append(h('style', null, CSS)); }

/** Значок кода переработки: треугольник из стрелок с цифрой (простая схема, без чужих рисунков). */
function badge(n) {
  return h('span', { html: `<svg viewBox="0 0 60 56" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round">
    <path d="M24 8 L30 2 L36 8"/><path d="M30 2 L50 37"/><path d="M57 34 L50 41 L44 34"/><path d="M50 41 L10 41"/><path d="M10 48 L3 41 L10 34"/><path d="M3 41 L22 8"/>
    <text x="30" y="33" text-anchor="middle" font-size="17" font-weight="700" fill="currentColor" stroke="none" font-family="sans-serif">${n === '0' ? '?' : n}</text></svg>` });
}

function codesChart(codes) {
  return h('div', { class: 'plcodes' }, ...codes.filter((c) => c.id !== '0').map((c) => h('div', { class: 'plcode' },
    badge(c.id), h('b', null, `${c.id} · ${c.abbr}`), h('span', null, tr(c.name)), c.examples ? h('span', null, tr(c.examples)) : null)));
}

function itemsTable(rows, cols) {
  const lab = (c, v) => { if (!c.options) return v || '—'; const o = c.options.find((x) => x.id === v); return o ? tr(o.short || o.label) : '—'; };
  if (!rows.length) return h('p', { class: 'muted' }, tr(L('Таблица появится после урока 1.', 'Кесте 1-сабақтан кейін пайда болады.', 'The table appears after lesson 1.')));
  return h('div', { class: 'plminew' }, h('table', { class: 'plmine' },
    h('thead', null, h('tr', null, h('th', null, '№'), ...cols.map((c) => h('th', null, tr(c.label))))),
    h('tbody', null, ...rows.map((r, i) => h('tr', null, h('td', null, String(i + 1)), ...cols.map((c) => h('td', null, lab(c, r[c.key]))))))));
}

export default {
  type: 'pl-quiz',
  init: (step, ctx) => quiz.init(step, ctx),
  render(step, ctx) {
    css();
    const node = quiz.render(step, ctx);
    ctx.stand = step.chart === 'codes' ? codesChart(step.codes || []) : itemsTable(ctx.state.items || [], step.cols || []);
    return node;
  },
  hints: quiz.hints ? (step, ctx) => quiz.hints(step, ctx) : undefined,
  bind: quiz.bind ? (el, step, ctx) => quiz.bind(el, step, ctx) : undefined,
};
