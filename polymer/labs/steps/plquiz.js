/**
 * pl-quiz — обычные вопросы шага (как quiz), а на стенде — справка:
 *   step.chart = 'codes' — коды переработки пластиков (step.codes: [{ id, abbr, name, examples }]);
 *   step.chart = 'items' — таблица студента из state.items (step.cols: [{ key, label, options? }]) только для чтения.
 */
import quiz from '../../../app/steps/quiz.js';
import { h } from '../../../app/dom.js';
import { tr, L } from '../../../app/i18n.js';
import { codesChart } from './plcodes.js';

const CSS = `
.plmine{width:100%;border-collapse:collapse;font-size:14px;background:var(--panel,#fff)}
.plmine th,.plmine td{border:1px solid var(--line,#d9dee6);padding:6px 8px;text-align:left;vertical-align:top}
.plmine th{font-size:13px;color:var(--muted,#5b6472);font-weight:600}
.plminew{overflow-x:auto;max-width:100%}
`;
let cssDone = false;
function css() { if (cssDone || typeof document === 'undefined') return; cssDone = true; document.head.append(h('style', null, CSS)); }

function itemsTable(rows, cols) {
  const lab = (c, v) => { if (!c.options) return v ? tr(v) : '—'; const o = c.options.find((x) => x.id === v); return o ? tr(o.short || o.label) : '—'; };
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
