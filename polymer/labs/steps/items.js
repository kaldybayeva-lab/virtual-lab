/**
 * pl-items — своя таблица студента, удобная на телефоне: каждая вещь — карточка с полями
 * (практическое занятие «Пластики вокруг нас»: вещи из сумки студента, код переработки, вид, пробы руками).
 *
 * step: {
 *   mode: 'add'  — студент сам добавляет вещи (от min до max);
 *         'test' — дописывает пробы к вещам, записанным раньше (state[saveAs] пришёл из урока 1),
 *   fields: [{ key, label, text?: true, placeholder?, options?: [{ id, label, hint? }] }],
 *   head?: (row) → подпись карточки в режиме 'test' (что это за вещь),
 *   min, max, saveAs: 'items', doneText,
 *   codes?: [...] — справка «Коды переработки» над карточками (раскрывается, таблица не теряется)
 * }
 * state[saveAs] = [{ [key]: значение, … }] — из него собирается таблица протокола.
 */
import { h } from '../../../app/dom.js';
import { tr, L } from '../../../app/i18n.js';
import { codesChart } from './plcodes.js';

const T = {
  item: L('Вещь', 'Зат', 'Item'),
  add: L('+ Добавить вещь', '+ Зат қосу', '+ Add an item'),
  del: L('Убрать', 'Алып тастау', 'Remove'),
  pick: L('— выберите —', '— таңдаңыз —', '— choose —'),
  save: L('Готово — записать таблицу', 'Дайын — кестені жазу', 'Done — record the table'),
  saved: L('Таблица записана. Её можно поправить — изменения попадут в протокол.', 'Кесте жазылды. Оны түзетуге болады — өзгерістер хаттамаға түседі.', 'The table is recorded; edits still go to the report.'),
  filled: L('Заполнено', 'Толтырылды', 'Filled'),
  needMore: L('Заполните все поля хотя бы у {n} вещей.', 'Кемінде {n} заттың барлық жолын толтырыңыз.', 'Fill every field for at least {n} items.'),
  needAll: L('Заполните все поля у каждой вещи.', 'Әр заттың барлық жолын толтырыңыз.', 'Fill every field for each item.'),
  partial: L('У вещи {i} заполнены не все поля — заполните или уберите её.', '{i}-заттың барлық жолы толтырылмаған — толтырыңыз немесе алып тастаңыз.', 'Item {i} is incomplete: fill it in or remove it.'),
  ref: L('▸ Коды переработки — открыть справку', '▸ Қайта өңдеу кодтары — анықтаманы ашу', '▸ Recycling codes — open the guide'),
  refClose: L('▾ Коды переработки — свернуть', '▾ Қайта өңдеу кодтары — жабу', '▾ Recycling codes — close'),
  empty: L('Вещей из урока 1 нет — сначала пройдите урок 1.', '1-сабақтағы заттар жоқ — алдымен 1-сабақты өтіңіз.', 'No items from lesson 1 yet.'),
};
const fmt = (s, o) => tr(s).replace(/\{(\w+)\}/g, (_, k) => (o[k] != null ? o[k] : ''));

const CSS = `
.plst{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));align-content:start}
.plc{background:var(--panel,#fff);border:1px solid var(--line,#d9dee6);border-radius:10px;padding:12px 14px;display:grid;gap:8px}
.plc.ok{border-color:var(--ok,#2e7d4f)}
.plh{display:flex;align-items:center;gap:8px;font-weight:700}
.plh .n{flex:1;min-width:0;overflow-wrap:anywhere}
.plc label{display:grid;gap:3px;font-size:13px;color:var(--muted,#5b6472)}
.plc input,.plc select{font:inherit;font-size:16px;min-height:44px;width:100%;box-sizing:border-box;padding:6px 10px;border:1px solid var(--line,#c9d0da);border-radius:8px;background:var(--bg,#fff);color:var(--ink,#1b2330)}
.plc .hint{font-size:13px;color:var(--accent,#1f4fa8)}
.pladd{min-height:120px;border:1.5px dashed var(--line,#c9d0da);border-radius:10px;background:none;font:inherit;font-weight:700;color:var(--accent,#1f4fa8);cursor:pointer}
.pladd:hover{background:var(--soft,rgba(31,79,168,.05))}
.plwarn{color:var(--bad,#b3261e);font-size:15px;margin:8px 0 0}
.plref{grid-column:1/-1;border:1px solid var(--line,#d9dee6);border-radius:10px;background:var(--panel,#fff);padding:0 12px}
.plref>summary{cursor:pointer;font-weight:700;color:var(--accent,#1f4fa8);min-height:44px;display:flex;align-items:center}
.plref[open]{padding-bottom:12px}
`;
let cssDone = false;
function css() { if (cssDone || typeof document === 'undefined') return; cssDone = true; document.head.append(h('style', null, CSS)); }

const complete = (row, fields) => fields.every((f) => (f.text ? String(row[f.key] || '').trim() : row[f.key]));
const optLabel = (f, v) => { const o = (f.options || []).find((x) => x.id === v); return o ? o.label : ''; };

export default {
  type: 'pl-items',
  init(step, ctx) {
    const S = ctx.state;
    if (!Array.isArray(S[step.saveAs])) S[step.saveAs] = [];
    if (step.mode === 'add' && !S[step.saveAs].length) S[step.saveAs].push({});
    ctx.local.warn = '';
  },
  render(step, ctx) {
    css();
    const S = ctx.state, loc = ctx.local;
    const rows = S[step.saveAs] = Array.isArray(S[step.saveAs]) ? S[step.saveAs] : [];
    const add = step.mode === 'add';
    const fields = step.fields;

    /* стенд: карточки вещей */
    const grid = h('div', { class: 'plst' });
    if (step.codes) {
      const sum = h('summary', null, tr(loc.refOpen ? T.refClose : T.ref));
      const det = h('details', { class: 'plref' }, sum, codesChart(step.codes, true));
      if (loc.refOpen) det.open = true;
      det.addEventListener('toggle', () => { loc.refOpen = det.open; sum.textContent = tr(det.open ? T.refClose : T.ref); });
      grid.append(det);
    }
    const ro = () => {
      const k = rows.filter((r) => complete(r, fields)).length;
      const n = add ? Math.max(step.min || 1, rows.length) : rows.length;
      ctx.readouts([{ label: T.filled, value: `${k} / ${n}`, st: k >= n && k >= (add ? step.min || 1 : 1) ? 'ok' : '' }]);
    };
    rows.forEach((row, i) => {
      const card = h('div', { class: 'plc' + (complete(row, fields) ? ' ok' : '') });
      const mark = () => { card.classList.toggle('ok', complete(row, fields)); ro(); };
      const head = add ? `${tr(T.item)} ${i + 1}` : `${i + 1}. ${step.head ? tr(step.head(row)) : row.name || ''}`;
      card.append(h('div', { class: 'plh' }, h('span', { class: 'n' }, head),
        add && rows.length > 1 ? h('button', { class: 'b sm', type: 'button', onclick: () => { rows.splice(i, 1); ctx.save(); ctx.rerender(); } }, tr(T.del)) : null));
      for (const f of fields) {
        if (f.text) {
          const inp = h('input', { type: 'text', maxlength: '60', autocomplete: 'off', placeholder: f.placeholder ? tr(f.placeholder) : null, value: row[f.key] || '' });
          inp.addEventListener('input', () => { row[f.key] = inp.value.slice(0, 60); mark(); });
          inp.addEventListener('change', () => ctx.save());
          card.append(h('label', null, tr(f.label), inp));
        } else {
          const sel = h('select', null, h('option', { value: '' }, tr(T.pick)), ...f.options.map((o) => h('option', { value: o.id }, tr(o.label))));
          sel.value = row[f.key] || '';
          const hint = h('span', { class: 'hint' });
          const showHint = () => { const o = f.options.find((x) => x.id === sel.value); hint.textContent = o && o.hint ? '→ ' + tr(o.hint) : ''; };
          showHint();
          sel.addEventListener('change', () => { row[f.key] = sel.value; showHint(); mark(); ctx.save(); });
          card.append(h('label', null, tr(f.label), sel, hint));
        }
      }
      grid.append(card);
    });
    if (add && rows.length < (step.max || 10)) grid.append(h('button', { class: 'pladd', type: 'button', onclick: () => { rows.push({}); ctx.save(); ctx.rerender(); } }, tr(T.add)));
    if (!add && !rows.length) grid.append(h('p', { class: 'muted' }, tr(T.empty)));
    ctx.stand = grid;

    /* панель: проверка и запись в журнал */
    const wrap = h('div', { class: 'wfull' });
    const warn = h('p', { class: 'plwarn', role: 'alert' }, loc.warn || '');
    const go = () => {
      const bad = rows.findIndex((r) => !complete(r, fields) && Object.keys(r).some((k) => r[k]));
      const ok = rows.filter((r) => complete(r, fields));
      if (bad >= 0) loc.warn = fmt(T.partial, { i: bad + 1 });
      else if (add && ok.length < (step.min || 1)) loc.warn = fmt(T.needMore, { n: step.min || 1 });
      else if (!add && (!rows.length || ok.length < rows.length)) loc.warn = tr(T.needAll);
      else loc.warn = '';
      if (loc.warn) { warn.textContent = loc.warn; return; }
      if (add) for (let i = rows.length - 1; i >= 0; i--) if (!complete(rows[i], fields)) rows.splice(i, 1); // пустые карточки
      if (!ctx.solved()) {
        for (const r of rows) {
          const line = (lang) => `${r.name || ''}: ${fields.filter((f) => !f.text).map((f) => tr(optLabel(f, r[f.key]), lang).toLowerCase()).join('; ')}`;
          ctx.log({ ru: line('ru'), kk: line('kk'), en: line('en') }, 'obs');
        }
        ctx.solve(step.doneText || T.saved);
      }
      ctx.save(); ctx.rerender();
    };
    if (ctx.solved()) wrap.append(h('p', { class: 'fb good' }, tr(T.saved)));
    else wrap.append(h('button', { class: 'b pri', type: 'button', onclick: go }, tr(T.save)), warn);
    ro();
    return wrap;
  },
  hints(step) {
    return step.tips || [step.mode === 'add' ? fmt(T.needMore, { n: step.min || 1 }) : T.needAll];
  },
};
