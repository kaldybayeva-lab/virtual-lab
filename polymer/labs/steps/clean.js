/**
 * ph-clean — «Уберите лишнее со стола»: на фото стола предметы; лишнее (еда, напитки, телефон, открытая склянка)
 * студент убирает нажатием — предмет исчезает с фото; нужное (очки, перчатки) должно остаться.
 *
 * step: {
 *   set: 'tb'                                     группа вырезок в polymer/media/meta.js (основа — пустой стол)
 *   items: [{ id, bad: true|false, label, why }]  why — пояснение, показывается при нажатии
 *   keepRemark: { severity, text }                 замечание, если студент пытается убрать нужное
 * }
 * Результат: state.clean = { removed: [id…], tries: n }
 */
import { h } from '../../../app/dom.js';
import { tr, L } from '../../../app/i18n.js';
import { stage, img, hit, meta, tag } from './photo.js';

const T = {
  removed: L('Убрано', 'Алынды', 'Removed'),
  remove: L('Убрать', 'Алу', 'Remove'),
  keep: L('Это нужно на столе', 'Бұл үстелде керек', 'This belongs on the bench'),
  done: L('Рабочее место готово: на столе только то, что нужно для работы.', 'Жұмыс орны дайын: үстелде тек жұмысқа керек заттар.', 'The workplace is ready: only what the work needs is on the bench.'),
};

export default {
  type: 'ph-clean',
  init(step, ctx) { ctx.local.gone = []; },
  render(step, ctx) {
    const loc = ctx.local, S = ctx.state;
    const bad = step.items.filter((i) => i.bad);
    const left = () => bad.filter((i) => !loc.gone.includes(i.id)).length;
    const box = h('div');
    const layers = {}, tags = {};
    const { el, sc } = stage({ base: meta('table').file, label: step.title });
    for (const it of step.items) {
      const m = meta(`${step.set}.${it.id}`);
      if (m) {
        layers[it.id] = img(m.file, m, 'lay' + (loc.gone.includes(it.id) ? ' gone' : ''));
        sc.append(layers[it.id]);
      } else if (it.slot) {
        tags[it.id] = tag(it.slot[0], it.slot[1], it.label, true);
        if (loc.gone.includes(it.id)) tags[it.id].hidden = true;
        sc.append(tags[it.id]);
      }
    }
    const take = (it) => {
      if (loc.gone.includes(it.id) || ctx.solved()) return;
      if (!it.bad) {
        ctx.remark({ key: `keep-${it.id}`, severity: (step.keepRemark || {}).severity || 'minor', text: it.wrong || (step.keepRemark || {}).text || T.keep });
        ctx.feedback(it.why || T.keep, 'warn');
        ctx.save();
        return;
      }
      loc.gone.push(it.id);
      if (layers[it.id]) layers[it.id].classList.add('gone');
      if (tags[it.id]) tags[it.id].hidden = true;
      if (hits[it.id]) hits[it.id].hidden = true;
      ctx.log(L(`Убрано со стола: ${tr(it.label, 'ru').toLowerCase()}`, `Үстелден алынды: ${tr(it.label, 'kk').toLowerCase()}`, `Removed from the bench: ${tr(it.label, 'en').toLowerCase()}`));
      S.clean = { removed: loc.gone.slice() };
      draw();
      if (!left()) ctx.solve(step.doneText || T.done); else ctx.feedback(it.why, 'good');
      ctx.save();
    };
    const hits = {};
    for (const it of step.items) {
      const m = meta(`${step.set}.${it.id}`) || (it.slot ? { ox: it.slot[0] - 90, oy: it.slot[1] - 120, ow: 180, oh: 150 } : null);
      if (!m) continue;
      hits[it.id] = hit(m, it.label, () => take(it));
      if (loc.gone.includes(it.id)) hits[it.id].hidden = true;
      sc.append(hits[it.id]);
    }
    ctx.stand = el;
    const list = h('div', { class: 'phpick' });
    const draw = () => {
      list.replaceChildren(...step.items.map((it) => {
        const gone = loc.gone.includes(it.id);
        const b = h('button', { class: 'b sm' + (gone ? ' done' : ''), type: 'button', disabled: gone || null, onclick: () => take(it) }, tr(it.label));
        return b;
      }));
      ctx.readouts([{ label: T.removed, value: `${bad.length - left()} / ${bad.length}`, st: left() ? '' : 'ok' }]);
    };
    draw();
    box.append(list);
    return box;
  },
  hints(step) {
    const bad = step.items.filter((i) => i.bad).map((i) => tr(i.label).toLowerCase()).join(', ');
    return [
      L('В лаборатории не едят, не пьют и не держат на столе посторонних вещей.', 'Зертханада тамақ ішпейді, сусын ішпейді және үстелде бөгде заттар ұстамайды.', 'No eating, drinking or personal items on the lab bench.'),
      L('Средства защиты (очки, перчатки) должны быть под рукой — их не убирают.', 'Қорғаныс құралдары (көзілдірік, қолғап) қол астында болуы керек — оларды алмайды.', 'Protective equipment (goggles, gloves) stays within reach.'),
      { ru: 'Уберите: ' + bad, kk: 'Алыңыз: ' + bad, en: 'Remove: ' + bad },
    ];
  },
};
