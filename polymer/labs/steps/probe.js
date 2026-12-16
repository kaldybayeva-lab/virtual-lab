/**
 * ph-probe — проба на нескольких образцах по фото: «до» → действие (проткнуть спицей, согнуть, разорвать) → «после»,
 * затем студент записывает, что увидел. Без действия (осмотр) — сразу вопросы по кадру.
 *
 * step: {
 *   samples: [{ id, label, before: 'n1' | null, after: 'n1b' | null, wait: [код, описание], waitAfter: [код, описание],
 *               act: {…} (подпись действия, если своя), answers: { key: optionId } }]
 *     before/after — ключи кадров в polymer/media/meta.js (frames.*); нет кадра — заглушка с описанием
 *   act: {…}                               подпись кнопки действия (нет — проба без действия)
 *   actLog(sample) → {…}                   запись в журнал о действии
 *   questions: [{ key, q, options: [{ id, label }] }]   что записать; верный ответ — sample.answers[key]
 *   saveAs: 'needle'                       → state[saveAs][sampleId] = { key: optionId }
 *   why: { key: { optionId: {…} } }         пояснение к верному ответу
 * }
 */
import { h } from '../../../app/dom.js';
import { tr, L } from '../../../app/i18n.js';
import { questionBlock } from '../../../app/steps/_common.js';
import { stage, img, meta, waiting, css, X, Y } from './photo.js';

const T = {
  sample: L('Образец', 'Үлгі', 'Sample'),
  recorded: L('Записано', 'Жазылды', 'Recorded'),
  first: L('Сначала проведите пробу.', 'Алдымен сынаманы жүргізіңіз.', 'Run the test first.'),
  done: L('Наблюдения по всем образцам записаны в журнал.', 'Барлық үлгілер бойынша бақылаулар журналға жазылды.', 'Observations for all samples are recorded.'),
  next: L('Следующий образец', 'Келесі үлгі', 'Next sample'),
};

const frame = (key) => (key ? meta(`frames.${key}`) : null);

export default {
  type: 'ph-probe',
  init(step, ctx) { ctx.local.cur = step.samples[0].id; ctx.local.acted = {}; ctx.local.q = {}; ctx.local.ok = {}; },
  render(step, ctx) {
    css();
    const loc = ctx.local, S = ctx.state;
    const sm = step.samples.find((s) => s.id === loc.cur) || step.samples[0];
    const acted = !step.act || !!loc.acted[sm.id];
    const fb = frame(sm.before), fa = frame(sm.after);
    const kids = [];
    // кадр «после» лежит поверх «до» и проявляется после действия
    if (step.act) {
      if (fa) kids.push(img(fa.file, null, 'x2' + (acted ? ' on' : '')));
      if (fa && fa.glow) kids.push(h('span', { class: 'phglow' + (acted ? ' on' : ''), style: `left:${X(fa.glow[0])};top:${Y(fa.glow[1])}` }));
      else if (!fa && sm.waitAfter) { const w = waiting(sm.waitAfter[0], sm.waitAfter[1]); w.classList.add('x2'); if (acted) w.classList.add('on'); kids.push(w); }
    }
    // общий кадр с несколькими образцами (осмотр): рамка вокруг текущего, нажатие на образец на фото — выбор
    if (fb && fb.spots) for (const s of step.samples) {
      const r = fb.spots[s.spot]; if (!r) continue;
      kids.push(h('button', { class: 'phhit' + (s.id === sm.id ? ' sel' : ''), type: 'button', 'aria-label': tr(s.label), title: tr(s.label),
        style: `left:${X(r[0])};top:${Y(r[1])};width:${X(r[2])};height:${Y(r[3])}`,
        onclick: () => { if (loc.cur !== s.id) { loc.cur = s.id; ctx.save(); ctx.rerender(); } } }));
      kids.push(h('span', { class: 'phtag', style: `left:${X(r[0] + r[2] / 2)};top:${Y(r[1] - 8)}` }, tr(s.short || s.label)));
    }
    const { el } = stage({ base: fb ? fb.file : null, wait: fb ? null : sm.wait, label: sm.label, kids });
    ctx.stand = el;

    const wrap = h('div');
    /* выбор образца */
    if (step.samples.length > 1) wrap.append(h('div', { class: 'phpick', role: 'group', 'aria-label': tr(T.sample) }, ...step.samples.map((s) => h('button', {
      class: 'b sm' + (s.id === sm.id ? ' on' : '') + (loc.ok[s.id] ? ' done' : ''), type: 'button', 'aria-pressed': String(s.id === sm.id),
      onclick: () => { if (loc.cur !== s.id) { loc.cur = s.id; ctx.save(); ctx.rerender(); } } }, tr(s.label)))));
    /* действие */
    if (step.act && !acted) {
      wrap.append(h('button', { class: 'b pri', type: 'button', onclick: () => {
        loc.acted[sm.id] = 1;
        if (step.actLog) ctx.log(step.actLog(sm));
        if (step.advance) ctx.advance(step.advance);
        if (!step.questions.length) { // проба без записи наблюдения (зажечь спиртовку)
          loc.ok[sm.id] = 1;
          if (step.samples.every((s) => loc.ok[s.id])) ctx.solve(step.doneText || T.done);
        }
        ctx.save(); ctx.rerender();
      } }, tr(sm.act || step.act)));
      ctx.readouts(readouts());
      return wrap;
    }
    /* вопросы */
    loc.q[sm.id] = loc.q[sm.id] || {};
    const check = () => {
      const all = step.questions.every((q) => loc.q[sm.id][q.key] && loc.q[sm.id][q.key].right != null);
      if (all && !loc.ok[sm.id]) {
        loc.ok[sm.id] = 1;
        S[step.saveAs] = S[step.saveAs] || {};
        S[step.saveAs][sm.id] = { ...sm.answers };
        const txt = step.questions.map((q) => q.options.find((o) => o.id === sm.answers[q.key]).label);
        ctx.log({ ru: `${tr(sm.label, 'ru')}: ${txt.map((x) => tr(x, 'ru').toLowerCase()).join('; ')}`, kk: `${tr(sm.label, 'kk')}: ${txt.map((x) => tr(x, 'kk').toLowerCase()).join('; ')}`, en: `${tr(sm.label, 'en')}: ${txt.map((x) => tr(x, 'en').toLowerCase()).join('; ')}` }, 'obs');
        if (step.samples.every((s) => loc.ok[s.id])) ctx.solve(step.doneText || T.done);
        ctx.save();
        draw();
      }
      ctx.readouts(readouts());
    };
    const qbox = h('div');
    const draw = () => {
      const nx = step.samples.find((s) => !loc.ok[s.id]);
      if (loc.ok[sm.id] && nx) qbox.append(h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'b', type: 'button', onclick: () => { loc.cur = nx.id; ctx.save(); ctx.rerender(); } }, tr(T.next) + ': ' + tr(nx.label))));
    };
    for (const q of step.questions) {
      const mem = loc.q[sm.id][q.key] = loc.q[sm.id][q.key] || {};
      const right = q.options.findIndex((o) => o.id === sm.answers[q.key]);
      qbox.append(questionBlock({
        q: q.q, options: q.options.map((o) => ({ label: o.label })), correct: right, shuffle: q.shuffle,
        why: step.why && step.why[q.key] ? step.why[q.key][sm.answers[q.key]] : null,
        onWrong: () => { ctx.remark({ key: `obs-${step.id}-${sm.id}-${q.key}`, severity: 'minor', text: L(`неточная запись наблюдения (${tr(sm.label, 'ru').toLowerCase()})`, `бақылаудың дәл емес жазбасы (${tr(sm.label, 'kk').toLowerCase()})`, `inaccurate observation record (${tr(sm.label, 'en').toLowerCase()})`) }); ctx.save(); },
        onRight: () => { ctx.save(); check(); },
      }, mem, ctx.rng));
    }
    wrap.append(qbox);
    if (loc.ok[sm.id]) draw();
    ctx.readouts(readouts());
    return wrap;

    function readouts() {
      if (!step.questions.length) return [];
      const k = step.samples.filter((s) => loc.ok[s.id]).length;
      return [{ label: T.recorded, value: `${k} / ${step.samples.length}`, st: k === step.samples.length ? 'ok' : '' }];
    }
  },
  hints(step, ctx) {
    const sm = step.samples.find((s) => s.id === ctx.local.cur) || step.samples[0];
    const ans = step.questions.map((q) => tr(q.options.find((o) => o.id === sm.answers[q.key]).label)).join('; ');
    return [
      step.act ? L('Проведите пробу кнопкой под выбором образца и посмотрите на фото «после».', 'Үлгіні таңдағаннан кейін батырмамен сынама жүргізіп, «кейінгі» фотоға қараңыз.', 'Run the test with the button and look at the “after” photo.') : L('Рассмотрите образец на фото.', 'Фотодағы үлгіні қарап шығыңыз.', 'Look at the sample in the photo.'),
      L('Записывают то, что видно, а не то, что ожидают по теории.', 'Теория бойынша күтілгенді емес, көрінгенді жазады.', 'Record what you see, not what theory makes you expect.'),
      { ru: `${tr(sm.label, 'ru')}: ${ans}`, kk: `${tr(sm.label, 'kk')}: ${ans}`, en: `${tr(sm.label, 'en')}: ${ans}` },
    ];
  },
};
