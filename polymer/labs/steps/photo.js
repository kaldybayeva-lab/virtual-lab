/**
 * Фото-стол комнаты «Полимеры»: сцена опыта собирается из картинок, которые генерирует преподаватель.
 * Основа — фото стола (1672 × 941); предметы — вырезки того же ракурса (сравнением с пустым столом, вместе с отражением),
 * они кладутся слоями поверх основы. Пока картинки нет — вместо неё аккуратная заглушка с описанием кадра.
 * Координаты слоёв — в пикселях картинки (polymer/media/meta.js); на экране — в процентах, поэтому сцена тянется
 * под любую ширину, а на телефоне обрезается по краям (важное держим ближе к центру).
 */
import { h } from '../../../app/dom.js';
import { tr } from '../../../app/i18n.js';
import META from '../../media/meta.js';

export const W = 1672, H = 941;
const BASE = new URL('../../media/', import.meta.url).href;
export const media = (file) => BASE + file;
export const X = (v) => (v / W) * 100 + '%';
export const Y = (v) => (v / H) * 100 + '%';
/** Метаданные кадра или вырезки: META.kit.lamp → { file, x, y, w, h, ox, oy, ow, oh }; нет картинки — null. */
export const meta = (path) => path.split('.').reduce((o, k) => (o ? o[k] : null), META) || null;

const CSS = `
.phs{position:relative;aspect-ratio:1672/941;overflow:hidden;border-radius:6px;background:#e6ecf1;box-shadow:0 18px 40px var(--shade,rgba(20,48,107,.1))}
@media(max-width:600px){.phs{border-radius:0;margin:0 -14px}}
.phsc{position:absolute;top:0;bottom:0;left:50%;height:100%;aspect-ratio:1672/941;transform:translateX(-50%);container-type:inline-size}
.phsc img{position:absolute;display:block;user-select:none;-webkit-user-drag:none;pointer-events:none}
.phsc .base{inset:0;width:100%;height:100%;transition:opacity .45s}
.phsc .lay{transition:opacity .35s,transform .4s cubic-bezier(.3,1.4,.5,1)}
.phsc .lay.off{opacity:0;transform:translateY(-1cqw)}
.phsc .lay.gone{opacity:0;transform:scale(.96)}
.phsc .x2{opacity:0;transition:opacity .7s}
.phsc .x2.on{opacity:1}
.phglow{position:absolute;width:7cqw;height:9cqw;margin:-5.5cqw 0 0 -3.5cqw;border-radius:50%;pointer-events:none;opacity:0;transition:opacity .8s .3s;background:radial-gradient(closest-side,rgba(255,200,110,.38),rgba(255,170,80,.12) 55%,transparent);mix-blend-mode:screen}
.phglow.on{opacity:1;animation:phfl 2.4s ease-in-out infinite}
@keyframes phfl{0%,100%{transform:scale(1)}30%{transform:scale(1.06,1.1)}60%{transform:scale(.96,.94)}}
.phhit{position:absolute;border:0;background:none;padding:0;cursor:pointer;border-radius:1cqw}
.phhit:hover{background:rgba(31,91,196,.08)}
.phhit:focus-visible{outline:3px solid #1F5BC4;outline-offset:2px}
.phhit.sel{box-shadow:0 0 0 .3cqw #1F5BC4}
.phring{position:absolute;width:5cqw;height:5cqw;margin:-2.5cqw 0 0 -2.5cqw;border-radius:50%;pointer-events:none;border:.25cqw solid #fff;box-shadow:0 0 0 .2cqw #1F5BC4,0 0 1.2cqw rgba(31,91,196,.45)}
.phring::after{content:"";position:absolute;inset:-.25cqw;border-radius:50%;box-shadow:0 0 0 .2cqw rgba(31,91,196,.6);animation:phping 1.6s ease-out infinite}
@keyframes phping{from{transform:scale(1);opacity:.9}to{transform:scale(2.1);opacity:0}}
.phtag{position:absolute;transform:translate(-50%,-100%);padding:max(3px,.45cqw) max(7px,.9cqw);border-radius:6px;background:rgba(255,255,255,.92);color:#14213D;font:600 max(12px,1.35cqw)/1.2 var(--f-body,sans-serif);box-shadow:0 .3cqw 1cqw rgba(20,48,107,.18);white-space:nowrap;pointer-events:none}
.phtag.dash{background:rgba(255,255,255,.7);border:.15cqw dashed #1F5BC4}
.phwait{position:absolute;inset:0;display:grid;place-items:center;padding:6%;text-align:center;background:repeating-linear-gradient(135deg,#f4f1ea 0 18px,#efebe2 18px 36px);color:#4A5672}
.phwait b{display:block;font:600 2.6cqw/1.1 var(--f-hand,cursive);color:#1F5BC4;margin-bottom:1cqw}
.phwait span{font:500 1.5cqw/1.45 var(--f-body,sans-serif);max-width:60ch}
.phmini{position:absolute;left:1.2%;bottom:2%;padding:.4cqw 1cqw;border-radius:.6cqw;background:rgba(255,255,255,.88);font:600 1.6cqw/1.2 var(--f-hand,cursive);color:#1F5BC4}
.scenebox.stand{min-width:0;max-width:100%}
.phshelf{margin-top:12px;min-width:0}
.phshelf h3{font:600 22px/1.2 var(--f-hand,cursive);color:var(--accent-2);margin:0 0 6px}
.phrow{display:flex;gap:10px;overflow-x:auto;padding:2px 2px 8px;touch-action:pan-x;scrollbar-width:thin}
.phcard{flex:1 0 112px;max-width:170px;display:flex;flex-direction:column;align-items:center;gap:6px;border:0;border-radius:4px;padding:10px 8px 8px;background:var(--panel,#fff);color:var(--ink);box-shadow:0 8px 22px var(--shade,rgba(20,48,107,.1));cursor:grab;touch-action:pan-x;user-select:none;-webkit-user-select:none;font:inherit;transition:opacity .2s,transform .2s,box-shadow .2s}
.phcard .pic{height:84px;width:100%;display:grid;place-items:center}
.phcard .pic img{max-height:84px;max-width:100%;object-fit:contain;pointer-events:none}
.phcard .pic i{font:600 30px/1 var(--f-hand,cursive);color:var(--accent-2);font-style:normal}
.phcard span{font-size:13.5px;line-height:1.25;text-align:center}
.phcard.sel{box-shadow:0 0 0 2px var(--accent-2),0 8px 22px var(--shade)}
.phcard.used{opacity:.35;cursor:default}
.phcard.no{animation:phno .4s}
@keyframes phno{25%{transform:translateX(-6px)}50%{transform:translateX(6px)}75%{transform:translateX(-3px)}}
.phghost{position:fixed;left:0;top:0;pointer-events:none;z-index:50;filter:drop-shadow(0 14px 18px rgba(0,30,60,.28));will-change:transform}
.phs.over{box-shadow:0 0 0 3px #1F5BC4,0 18px 40px var(--shade)}
.phpick{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}
.phpick .b.done::after{content:" ✓";color:var(--good)}
@media (prefers-reduced-motion:reduce){.phsc .lay,.phsc .x2,.phsc .base,.phcard{transition:none}.phring::after,.phglow.on{animation:none}}
`;
let styled = false;
export function css() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  document.head.append(h('style', { id: 'ph-style' }, CSS));
}

/** Картинка слоем: m — метаданные вырезки ({x,y,w,h}) или null (полный кадр). */
export function img(file, m, cls = '') {
  const style = m ? `left:${X(m.x)};top:${Y(m.y)};width:${X(m.w)};height:${Y(m.h)}` : 'inset:0;width:100%;height:100%';
  return h('img', { src: media(file), alt: '', class: cls, style, decoding: 'async' });
}

/** Заглушка вместо кадра, которого ещё нет. */
export function waiting(code, text) {
  return h('div', { class: 'phwait' }, h('div', null, h('b', null, code), h('span', null, tr(text))));
}

/**
 * Сцена: { base: файл | null, wait: [код, текст] — если base нет, kids: [узлы поверх] }.
 * Возвращает { el, sc } — el в стенд (ctx.stand), sc — слой с координатами (cqw), куда кладут вырезки и кнопки.
 */
export function stage({ base, wait, label, kids = [] }) {
  css();
  const sc = h('div', { class: 'phsc' });
  if (base) sc.append(img(base, null, 'base'));
  else if (wait) sc.append(waiting(wait[0], wait[1]));
  sc.append(...kids);
  const el = h('div', { class: 'phs', role: 'img', 'aria-label': label ? tr(label) : null }, sc);
  return { el, sc };
}

/** Пульсирующее кольцо «сюда» в точке картинки. */
export function ring(x, y) { return h('span', { class: 'phring', style: `left:${X(x)};top:${Y(y)}` }); }

/** Прозрачная кнопка поверх предмета на фото. */
export function hit(m, label, onclick, pad = 10) {
  return h('button', { class: 'phhit', type: 'button', 'aria-label': tr(label), title: tr(label), onclick,
    style: `left:${X(m.ox - pad)};top:${Y(m.oy - pad)};width:${X(m.ow + 2 * pad)};height:${Y(m.oh + 2 * pad)}` });
}

/** Подпись-ярлык над точкой (для предметов, у которых ещё нет фото). */
export function tag(x, y, text, dash = false) { return h('span', { class: 'phtag' + (dash ? ' dash' : ''), style: `left:${X(x)};top:${Y(y)}` }, tr(text)); }
