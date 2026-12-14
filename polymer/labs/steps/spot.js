/**
 * ph-spot — вопросы, на которые отвечают нажатием на фото: «Где проводят пробу на горение?», «Чем накрыть горящий образец?».
 * Зоны кадра (polymer/media/meta.js, frames.<кадр>.spots) — невидимые кнопки; найденный предмет подписывается на фото.
 *
 * step: {
 *   frame: 't5', wait: [код, описание]          кадр (нет — заглушка; ответ тогда кнопками-подписями)
 *   names: { zoneId: {…} }                        подписи зон (для найденного предмета и для чтения с экрана)
 *   questions: [{ q, ok: [zoneId…], why, wrong: { zoneId: {…} } }]
 * }
 */
import { h } from '../../../app/dom.js';
import { tr, L } from '../../../app/i18n.js';
import { stage, meta, css, X, Y } from './photo.js';

const T = {
  q: L('Вопрос', 'Сұрақ', 'Question'),
  found: L('Найдено', 'Табылды', 'Found'),
  tap: L('Нажмите на нужное место на фото.', 'Фотодағы керекті жерді басыңыз.', 'Tap the right place in the photo.'),
  no: L('Не то место.', 'Бұл жер емес.', 'Not there.'),
  done: L('Все ответы найдены.', 'Барлық жауап табылды.', 'All answers found.'),
};

export default {
  type: 'ph-spot',
  init(step, ctx) { ctx.local.i = 0; ctx.local.hit = []; },
  render(step, ctx) {
    css();
    const loc = ctx.local;
    const fr = meta(`frames.${step.frame}`);
    const spots = (fr && fr.spots) || {};
    const q = step.questions[Math.min(loc.i, step.questions.length - 1)];
    const done = loc.i >= step.questions.length;
    const answer = (zone) => {
      if (done || ctx.solved()) return;
      if (q.ok.includes(zone)) {
        loc.hit.push(zone);
        ctx.log({ ru: `${tr(q.q, 'ru')} — ${tr(step.names[zone], 'ru').toLowerCase()}`, kk: `${tr(q.q, 'kk')} — ${tr(step.names[zone], 'kk').toLowerCase()}`, en: `${tr(q.q, 'en')} — ${tr(step.names[zone], 'en').toLowerCase()}` });
        loc.i++;
        if (loc.i >= step.questions.length) ctx.solve(q.why || step.doneText || T.done);
        else ctx.feedback(q.why || null, 'good');
      } else {
        ctx.remark({ key: `spot-${step.id}-${loc.i}`, severity: 'minor', text: L(`неверный ответ: «${tr(q.q, 'ru')}»`, `қате жауап: «${tr(q.q, 'kk')}»`, `wrong answer: “${tr(q.q, 'en')}”`) });
        ctx.feedback((q.wrong || {})[zone] || T.no, 'warn');
      }
      ctx.save(); ctx.rerender();
    };
    const kids = [];
    for (const [id, r] of Object.entries(spots)) {
      if (!step.names[id]) continue;
      kids.push(h('button', { class: 'phhit', type: 'button', 'aria-label': tr(step.names[id]), onclick: () => answer(id),
        style: `left:${X(r[0])};top:${Y(r[1])};width:${X(r[2])};height:${Y(r[3])}` }));
    }
    for (const id of new Set(loc.hit)) { const r = spots[id]; if (r) kids.push(h('span', { class: 'phtag', style: `left:${X(r[0] + r[2] / 2)};top:${Y(r[1] + 4)}` }, '✓ ' + tr(step.names[id]))); }
    const { el } = stage({ base: fr ? fr.file : null, wait: fr ? null : step.wait, label: step.title, kids });
    ctx.stand = el;
    ctx.readouts([{ label: T.found, value: `${Math.min(loc.i, step.questions.length)} / ${step.questions.length}`, st: done ? 'ok' : '' }]);
    const box = h('div');
    if (!done) {
      box.append(h('p', { class: 'stepmeta', style: 'margin:0' }, `${tr(T.q)} ${loc.i + 1} / ${step.questions.length}`), h('p', { style: 'font-size:18px;font-weight:600;margin:4px 0 8px' }, tr(q.q)));
      // без кадра (или для чтения с экрана) — ответ кнопками с названиями
      if (!fr) box.append(h('div', { class: 'phpick' }, ...Object.keys(step.names).map((id) => h('button', { class: 'b sm', type: 'button', onclick: () => answer(id) }, tr(step.names[id])))));
      else box.append(h('p', { class: 'muted', style: 'font-size:15px;margin:0' }, tr(T.tap)));
    }
    return box;
  },
  hints(step, ctx) {
    const q = step.questions[Math.min(ctx.local.i, step.questions.length - 1)];
    return [
      L('Вспомните, для чего служит каждый предмет на фото.', 'Фотодағы әр заттың не үшін керек екенін еске түсіріңіз.', 'Recall what each item in the photo is for.'),
      q.why || L('Перечитайте раздел «Если что-то случилось».', '«Бірдеңе болса» бөлімін қайта оқыңыз.', 'Re-read the section on incidents.'),
      { ru: 'Ответ: ' + q.ok.map((z) => tr(step.names[z], 'ru')).join(' или '), kk: 'Жауап: ' + q.ok.map((z) => tr(step.names[z], 'kk')).join(' немесе '), en: 'Answer: ' + q.ok.map((z) => tr(step.names[z], 'en')).join(' or ') },
    ];
  },
};
