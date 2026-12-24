/**
 * pl-quiz — обычные вопросы шага (как quiz), а на стенде — справка:
 *   step.chart = 'codes' — коды переработки пластиков (step.codes: [{ id, abbr, name, examples }]);
 *   step.chart = 'items' — таблица только для чтения: step.rows (справочная) или таблица студента из state.items;
 *     step.cols: [{ key, label, options?, pic? }]; pic: 'поле' — в ячейке фото образца: строка[поле] → ref.<ключ> в polymer/media/meta.js
 *     (нажатие увеличивает; нет картинки — только текст).
 */
import quiz from '../../../app/steps/quiz.js';
import { h } from '../../../app/dom.js';
import { tr, L } from '../../../app/i18n.js';
import { codesChart } from './plcodes.js';
import { meta, media } from './photo.js';

const CSS = `
.plmine{width:100%;border-collapse:collapse;font-size:14px;background:var(--panel,#fff)}
.plmine th,.plmine td{border:1px solid var(--line,#d9dee6);padding:6px 8px;text-align:left;vertical-align:top}
.plmine th{font-size:13px;color:var(--muted,#5b6472);font-weight:600}
.plminew{overflow-x:auto;max-width:100%}
.plth{position:relative;display:block;width:clamp(140px,40vw,210px);padding:0;margin:0 0 6px;border:1px solid var(--line,#d9dee6);border-radius:8px;overflow:hidden;background:var(--soft,#eef1f5);cursor:zoom-in}
.plth::after{content:"";position:absolute;right:4px;bottom:4px;width:20px;height:20px;border-radius:50%;background:rgba(20,28,40,.66) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round'%3E%3Ccircle cx='10' cy='10' r='6'/%3E%3Cpath d='M15 15l6 6'/%3E%3C/svg%3E") center/12px no-repeat}
.plth img{display:block;width:100%;height:auto;aspect-ratio:13/5;object-fit:cover}
.plth:focus-visible{outline:2px solid var(--accent,#1f4fa8);outline-offset:2px}
.plzoom{position:fixed;inset:0;z-index:80;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px;background:rgba(12,16,24,.93);cursor:zoom-out}
.plzoom figure{margin:0;width:min(100%,900px);display:grid;gap:10px;justify-items:center}
.plzoom img{display:block;width:100%;height:auto;max-height:70vh;object-fit:contain;border-radius:12px;background:#fff}
.plzclose{font:inherit;font-weight:700;font-size:16px;min-height:46px;min-width:140px;padding:8px 20px;border:0;border-radius:10px;background:#fff;color:#1b2330;cursor:pointer}
.plzclose:focus-visible{outline:3px solid #9fc2ff;outline-offset:2px}
.plzoom figcaption{color:#fff;font-weight:700;font-size:18px;text-align:center}
`;
let cssDone = false;
function css() { if (cssDone || typeof document === 'undefined') return; cssDone = true; document.head.append(h('style', null, CSS)); }

const T = {
  zoom: L('Увеличить фото', 'Фотоны үлкейту', 'Enlarge the photo'),
  close: L('Закрыть', 'Жабу', 'Close'),
};

/** Фото образца во весь экран; закрывается нажатием в любом месте или клавишей Esc. */
function zoom(src, caption, from) {
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); if (from && from.isConnected) from.focus(); };
  const btn = h('button', { class: 'plzclose', type: 'button' }, tr(T.close));
  const ov = h('div', { class: 'plzoom', role: 'dialog', 'aria-modal': 'true', 'aria-label': caption, onclick: () => close() },
    h('figure', null, h('img', { src, alt: caption }), h('figcaption', null, caption)), btn);
  document.addEventListener('keydown', onKey);
  document.body.append(ov);
  btn.focus();
}

function itemsTable(rows, cols) {
  const lab = (c, v) => { if (!c.options) return v ? tr(v) : '—'; const o = c.options.find((x) => x.id === v); return o ? tr(o.short || o.label) : '—'; };
  const cell = (c, r) => {
    const text = lab(c, r[c.key]);
    const m = c.pic && r[c.pic] ? meta(`ref.${r[c.pic]}`) : null;
    if (!m) return h('td', null, text);
    const b = h('button', { class: 'plth', type: 'button', title: tr(T.zoom), 'aria-label': `${tr(T.zoom)}: ${text}` },
      h('img', { src: media(m.file), alt: '', loading: 'lazy', decoding: 'async', style: m.w && m.h ? `aspect-ratio:${m.w}/${m.h}` : null }));
    b.addEventListener('click', () => zoom(media(m.file), text, b));
    return h('td', null, b, text);
  };
  if (!rows.length) return h('p', { class: 'muted' }, tr(L('Таблица появится после урока 1.', 'Кесте 1-сабақтан кейін пайда болады.', 'The table appears after lesson 1.')));
  return h('div', { class: 'plminew' }, h('table', { class: 'plmine' },
    h('thead', null, h('tr', null, h('th', null, '№'), ...cols.map((c) => h('th', null, tr(c.label))))),
    h('tbody', null, ...rows.map((r, i) => h('tr', null, h('td', null, String(i + 1)), ...cols.map((c) => cell(c, r)))))));
}

export default {
  type: 'pl-quiz',
  init: (step, ctx) => quiz.init(step, ctx),
  render(step, ctx) {
    css();
    const node = quiz.render(step, ctx);
    ctx.stand = step.chart === 'codes' ? codesChart(step.codes || []) : itemsTable(step.rows || ctx.state.items || [], step.cols || []);
    return node;
  },
  hints: quiz.hints ? (step, ctx) => quiz.hints(step, ctx) : undefined,
  bind: quiz.bind ? (el, step, ctx) => quiz.bind(el, step, ctx) : undefined,
};
