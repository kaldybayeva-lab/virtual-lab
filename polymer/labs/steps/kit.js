/**
 * ph-kit — «Соберите установку»: под фото пустого стола полка; студент перетаскивает предметы на стол
 * (или нажимает предмет, потом стол). Нужный предмет встаёт на своё место — туда, где его нарисовал генератор,
 * вместе с отражением; лишний возвращается на полку с замечанием. Нажатие на предмет на столе возвращает его на полку.
 *
 * step: {
 *   items: [{ id, need: true|false, label, src: 'kitN.lamp' | 'glass.flask' | 'brush', why, slot: [x, y] }]
 *     src — вырезка в polymer/media/meta.js (нет — на полке карточка с названием, на столе ярлык в точке slot);
 *     why — почему лишнее (замечание и подсказка)
 *   shelf: [id…]                    порядок на полке (по умолчанию — как в items)
 * }
 * Результат: state.kit[step.id] = [id…] — что стоит на столе.
 */
import { h } from '../../../app/dom.js';
import { tr, L } from '../../../app/i18n.js';
import { stage, img, meta, media, tag, W, css } from './photo.js';

const T = {
  shelf: L('Полка', 'Сөре', 'Shelf'),
  onTable: L('На столе', 'Үстелде', 'On the bench'),
  tap: L('Теперь нажмите на стол.', 'Енді үстелді басыңыз.', 'Now tap the bench.'),
  placed: (n) => L(`${n.ru} — на месте.`, `${n.kk} — орнында.`, `${n.en} — in place.`),
  back: (n) => L(`${n.ru} — снова на полке.`, `${n.kk} — қайтадан сөреде.`, `${n.en} — back on the shelf.`),
  notNeeded: (n) => L(`${n.ru}: для этого опыта не нужно.`, `${n.kk}: бұл тәжірибеге керек емес.`, `${n.en}: not needed for this experiment.`),
  done: L('Установка собрана.', 'Қондырғы жиналды.', 'The set-up is assembled.'),
};

export default {
  type: 'ph-kit',
  init(step, ctx) { ctx.local.on = []; },
  render(step, ctx) {
    css();
    const loc = ctx.local, S = ctx.state;
    const items = step.items;
    const need = items.filter((i) => i.need);
    const byId = (id) => items.find((i) => i.id === id);
    const m = (it) => (it.src ? meta(it.src) : null);
    const thumbOf = (it) => { const x = m(it); return x && (x.thumb || x.file) ? media(x.thumb || x.file) : null; };

    /* сцена */
    const lay = {}, tags = {}, hits = {};
    const { el, sc } = stage({ base: meta('table').file, label: step.title });
    for (const it of need) {
      const x = m(it);
      if (x && x.file) { lay[it.id] = img(x.file, x, 'lay off'); sc.append(lay[it.id]); } else if (it.slot) { tags[it.id] = tag(it.slot[0], it.slot[1], it.label); tags[it.id].hidden = true; sc.append(tags[it.id]); }
      const box = x && x.ox != null ? x : it.slot ? { ox: it.slot[0] - 80, oy: it.slot[1] - 110, ow: 160, oh: 130 } : null;
      if (box) {
        hits[it.id] = h('button', { class: 'phhit', type: 'button', hidden: true, 'aria-label': tr(it.label), title: tr(it.label),
          style: `left:${(box.ox - 8) / W * 100}%;top:${(box.oy - 8) / 941 * 100}%;width:${(box.ow + 16) / W * 100}%;height:${(Math.min(box.oh, 380) + 8) / 941 * 100}%`,
          onclick: (e) => { e.stopPropagation(); takeBack(it.id); } });
        sc.append(hits[it.id]);
      }
    }
    /* полка */
    const order = (step.shelf || items.map((i) => i.id)).map(byId).filter(Boolean);
    const cards = {};
    const row = h('div', { class: 'phrow' }, ...order.map((it) => {
      const t = thumbOf(it);
      cards[it.id] = h('button', { class: 'phcard', type: 'button', 'data-id': it.id },
        h('div', { class: 'pic' }, t ? h('img', { src: t, alt: '' }) : h('i', null, tr(it.label).slice(0, 1))), h('span', null, tr(it.label)));
      return cards[it.id];
    }));
    const wrap = h('div', null, el, h('div', { class: 'phshelf' }, h('h3', null, tr(T.shelf)), row));
    ctx.stand = wrap;

    let sel = null;
    const draw = () => {
      for (const it of need) {
        const on = loc.on.includes(it.id);
        if (lay[it.id]) lay[it.id].classList.toggle('off', !on);
        if (tags[it.id]) tags[it.id].hidden = !on;
        if (hits[it.id]) hits[it.id].hidden = !on || ctx.solved();
      }
      for (const it of order) {
        const c = cards[it.id];
        c.classList.toggle('used', loc.on.includes(it.id));
        c.classList.toggle('sel', sel === it.id);
        c.setAttribute('aria-pressed', String(sel === it.id));
      }
      ctx.readouts([{ label: T.onTable, value: `${need.filter((i) => loc.on.includes(i.id)).length} / ${need.length}`, st: need.every((i) => loc.on.includes(i.id)) ? 'ok' : '' }]);
      S.kit = S.kit || {}; S.kit[step.id] = loc.on.slice();
    };
    const place = (id) => {
      const it = byId(id); sel = null;
      if (!it || loc.on.includes(id) || ctx.solved()) { draw(); return; }
      if (!it.need) {
        ctx.remark({ key: `kit-${step.id}-${id}`, severity: 'minor', text: it.why || T.notNeeded({ ru: tr(it.label, 'ru'), kk: tr(it.label, 'kk'), en: tr(it.label, 'en') }) });
        ctx.feedback(it.why || T.notNeeded({ ru: tr(it.label, 'ru'), kk: tr(it.label, 'kk'), en: tr(it.label, 'en') }), 'warn');
        const c = cards[id]; c.classList.remove('no'); void c.offsetWidth; c.classList.add('no');
        draw(); ctx.save(); return;
      }
      loc.on.push(id);
      ctx.log(L(`На стол: ${tr(it.label, 'ru').toLowerCase()}`, `Үстелге: ${tr(it.label, 'kk').toLowerCase()}`, `On the bench: ${tr(it.label, 'en').toLowerCase()}`));
      draw();
      if (need.every((i) => loc.on.includes(i.id))) { ctx.solve(step.doneText || T.done); draw(); }
      else ctx.feedback(T.placed({ ru: tr(it.label, 'ru'), kk: tr(it.label, 'kk'), en: tr(it.label, 'en') }), 'info');
      ctx.save();
    };
    const takeBack = (id) => {
      if (ctx.solved()) return;
      loc.on = loc.on.filter((x) => x !== id);
      const it = byId(id);
      ctx.feedback(T.back({ ru: tr(it.label, 'ru'), kk: tr(it.label, 'kk'), en: tr(it.label, 'en') }), 'info');
      draw(); ctx.save();
    };

    /* перетаскивание: указатель с карточки на стол; короткое нажатие — выбор */
    let drag = null;
    const inside = (e) => { const r = el.getBoundingClientRect(); return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; };
    row.addEventListener('pointerdown', (e) => {
      const c = e.target.closest('.phcard');
      if (!c || c.classList.contains('used') || e.button > 0 || ctx.solved()) return;
      drag = { id: c.dataset.id, c, x0: e.clientX, y0: e.clientY, pid: e.pointerId, g: null };
    });
    const move = (e) => {
      if (!drag || e.pointerId !== drag.pid) return;
      if (!drag.g) {
        if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 8) return;
        const it = byId(drag.id), x = m(it), k = el.querySelector('.phsc').getBoundingClientRect().width / W;
        const t = thumbOf(it);
        drag.w = Math.max(60, (x && x.ow ? x.ow : 160) * k);
        drag.g = t ? h('img', { src: t, alt: '', class: 'phghost', style: `width:${drag.w}px` }) : h('div', { class: 'phghost phcard' }, h('span', null, tr(it.label)));
        document.body.append(drag.g);
        try { drag.c.setPointerCapture(e.pointerId); } catch (_) { /* без захвата */ }
        sel = null; draw();
      }
      e.preventDefault();
      const gh = drag.g.getBoundingClientRect().height || drag.w;
      drag.g.style.transform = `translate(${e.clientX - drag.w / 2}px,${e.clientY - gh * 0.85}px)`;
      el.classList.toggle('over', inside(e));
    };
    const end = (e, cancel) => {
      if (!drag || e.pointerId !== drag.pid) return;
      const d = drag; drag = null; el.classList.remove('over');
      if (!d.g) { if (!cancel) { sel = sel === d.id ? null : d.id; if (sel) ctx.feedback(T.tap, 'info'); draw(); } return; }
      d.g.remove();
      if (!cancel && inside(e)) place(d.id);
    };
    const up = (e) => end(e, false), cancel = (e) => end(e, true);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    row.addEventListener('click', (e) => { // клавиатура: Enter на карточке — выбор
      const c = e.target.closest('.phcard');
      if (!c || e.detail !== 0 || c.classList.contains('used')) return;
      sel = sel === c.dataset.id ? null : c.dataset.id; if (sel) ctx.feedback(T.tap, 'info'); draw();
    });
    el.setAttribute('tabindex', '0');
    el.addEventListener('click', () => { if (sel) place(sel); });
    el.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && sel) { e.preventDefault(); place(sel); } });
    this._off = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); };
    draw();
    return h('p', { class: 'muted', style: 'font-size:15px;margin:0' }, tr(L('Перетащите предмет с полки на стол или нажмите предмет, а потом стол. Предмет на столе можно вернуть на полку нажатием.', 'Затты сөреден үстелге сүйреңіз немесе алдымен затты, содан кейін үстелді басыңыз. Үстелдегі затты басып, сөреге қайтаруға болады.', 'Drag an item from the shelf to the bench, or tap the item and then the bench. Tap an item on the bench to put it back.')));
  },
  bind() { const off = this._off; this._off = null; return off || null; },
  hints(step) {
    const need = step.items.filter((i) => i.need).map((i) => tr(i.label).toLowerCase()).join(', ');
    const extra = step.items.filter((i) => !i.need).map((i) => tr(i.label).toLowerCase()).join(', ');
    return [
      L('Возьмите только то, что нужно для этого опыта, — лишнее мешает и считается ошибкой.', 'Тек осы тәжірибеге керектісін алыңыз — артығы кедергі келтіреді және қате саналады.', 'Take only what this experiment needs; extra items count as mistakes.'),
      { ru: 'Лишнее на полке: ' + extra, kk: 'Сөредегі артық заттар: ' + extra, en: 'Not needed: ' + extra },
      { ru: 'Нужно: ' + need, kk: 'Керек: ' + need, en: 'Needed: ' + need },
    ];
  },
};
