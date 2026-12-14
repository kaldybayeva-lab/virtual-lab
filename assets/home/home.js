// Главная страница: три комнаты. Языки — қазақша и русский (общая настройка с лабораторией: vlab_lang).
import { CONFIG } from '../../config.js';

const ROOMS = [
  {
    id: 'organic', img: 'assets/home/room-organic.webp', href: 'lab.html',
    label: { kk: 'ЗЕРТХАНА', ru: 'ЛАБОРАТОРИЯ' },
    name: { kk: 'Органикалық молекулалардың функционалдық туындыларының химиясы', ru: 'Химия функциональных производных органических молекул' },
    desc: { kk: 'Виртуалды зертхана: қауіпсіздік нұсқамасы, рұқсат, тәжірибелер және хаттама.', ru: 'Виртуальная лаборатория: инструктаж, допуск, опыты и протокол.' },
    meta: { kk: 'Зертханалық жұмыстар', ru: 'Лабораторные работы' },
  },
  {
    id: 'polymer', img: 'assets/home/room-polymer.webp', href: 'polymer.html',
    label: { kk: 'ЗЕРТХАНА', ru: 'ЛАБОРАТОРИЯ' },
    name: { kk: 'Полимерлік материалдардың сапасын бақылау', ru: 'Контроль качества полимерных материалов' },
    desc: { kk: 'Сынау әдістері, сапа көрсеткіштері және хаттамалар.', ru: 'Методы испытаний, показатели качества и протоколы.' },
    meta: { kk: 'Зертханалық жұмыстар', ru: 'Лабораторные работы' },
  },
  {
    id: 'nano', img: 'assets/home/room-nano.webp', href: 'nano/index.html',
    label: { kk: 'ПРАКТИКА', ru: 'ПРАКТИКА' },
    name: { kk: 'Полимерлі дәрілік формаларды құрудағы нанотехнология', ru: 'Нанотехнология в создании полимерных лекарственных форм' },
    desc: { kk: '«Наностартап» жобасы: кейстер, есептер және команда бөлмелері.', ru: 'Проект «Наностартап»: кейсы, расчёты и комнаты команд.' },
    meta: { kk: '10 апта · командамен', ru: '10 недель · в командах' },
  },
];

const T = {
  brand: { kk: 'Виртуалды зертхана', ru: 'Виртуальная лаборатория' },
  navHome: { kk: 'Басты бет', ru: 'Главная' },
  navRooms: { kk: 'Бөлмелер', ru: 'Комнаты' },
  navTeacher: { kk: 'Оқытушыға', ru: 'Преподавателю' },
  title1: { kk: 'Виртуалды', ru: 'Виртуальная' },
  title2: { kk: 'зертхана', ru: 'лаборатория' },
  tagline: { kk: 'ТӘЖІРИБЕ · ЖОБА · НӘТИЖЕ', ru: 'ОПЫТ · ПРОЕКТ · РЕЗУЛЬТАТ' },
  cta: { kk: 'Бөлмені таңдау', ru: 'Выбрать комнату' },
  roomsEyebrow: { kk: 'БӨЛМЕЛЕР', ru: 'КОМНАТЫ' },
  roomsTitle: { kk: 'Бөлмені таңдаңыз', ru: 'Выберите комнату' },
  hint: { kk: 'БӨЛМЕЛЕР', ru: 'КОМНАТЫ' },
  homeBtn: { kk: 'Басты бет', ru: 'Главная' },
  prev: { kk: 'Алдыңғы бөлме', ru: 'Предыдущая комната' },
  next: { kk: 'Келесі бөлме', ru: 'Следующая комната' },
  enter: { kk: 'Кіру', ru: 'Войти' },
  soon: { kk: 'Жақында ашылады', ru: 'Скоро откроется' },
  rights: { kk: 'Барлық құқықтар қорғалған', ru: 'Все права защищены' },
};

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* нет хранилища */ } },
};

let lang = store.get('vlab_lang', 'kk') === 'ru' ? 'ru' : 'kk';
let ex = false;
let act = Math.max(0, ROOMS.findIndex((r) => r.id === store.get('vlab_last_room', 'organic')));
const stage = $('#stage');
const cards = $('#rooms');
const tr = (x) => (x && (x[lang] || x.kk)) || '';

ROOMS.forEach((r, i) => {
  const slot = document.createElement('div');
  slot.className = 'slot' + (r.soon ? ' soon' : '');
  slot.innerHTML = `<div class="card" role="button" tabindex="0" style="animation-delay:${(1.5 + i * 0.15).toFixed(2)}s">
    <div class="cimg c-ease"><img src="${r.img}" alt=""></div>
    <div class="cbody c-ease">
      <div class="clabel c-ease${r.soon ? '' : ' cy'}"></div>
      <h3 class="cname c-ease"></h3>
      <div class="cdet c-ease"><p></p><div class="crow"><span class="meta"></span>${r.soon
    ? '<span class="soonmark"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#8FA9CC" stroke-width="1.5" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 5v3l2 2"/></svg><span class="soontext"></span></span>'
    : `<a class="go" href="${r.href}"><span class="gotext"></span> <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="#fff" stroke-width="1.8" aria-hidden="true"><path d="M5 2.5L9.5 7 5 11.5"/></svg></a>`}</div></div>
    </div></div>`;
  const card = slot.firstElementChild;
  const pick = (e) => {
    if (e.target.closest('a.go')) { store.set('vlab_last_room', r.id); return; }
    if (!ex) { act = i; setEx(true); return; }
    if (act !== i) { act = i; layout(); return; }
    if (r.href) { store.set('vlab_last_room', r.id); location.href = r.href; }
  };
  card.addEventListener('click', pick);
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } });
  cards.append(slot);
  r.slot = slot;
});

function applyLang() {
  document.documentElement.lang = lang;
  document.title = lang === 'ru' ? 'Виртуальная лаборатория' : 'Виртуалды зертхана';
  $$('[data-t]').forEach((el) => { el.textContent = tr(T[el.dataset.t]); });
  $$('[data-t-label]').forEach((el) => { el.setAttribute('aria-label', tr(T[el.dataset.tLabel])); });
  $$('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  ROOMS.forEach((r) => {
    const s = r.slot;
    $('.clabel', s).textContent = tr(r.label);
    $('.cname', s).textContent = tr(r.name);
    $('.cdet p', s).textContent = tr(r.desc);
    $('.meta', s).textContent = tr(r.meta);
    if (r.soon) $('.soontext', s).textContent = tr(T.soon); else $('.gotext', s).textContent = tr(T.enter);
    $('.card', s).setAttribute('aria-label', tr(r.name) + (r.soon ? ' — ' + tr(T.soon) : ''));
  });
  const a = CONFIG.AUTHOR_SHORT || CONFIG.AUTHOR || {};
  const copy = `© ${a[lang] || a.ru || ''}, ${new Date().getFullYear()} · ${tr(T.rights)} · v${CONFIG.APP_VERSION || ''}`;
  $$('.copyline').forEach((el) => { el.textContent = copy; });
}

/** Размеры и положение карточек: внизу в ряд (на телефоне — столбиком) или галереей. */
function layout() {
  const W = stage.clientWidth, H = stage.clientHeight;
  const mob = W <= 640;
  const hero = $('#hero');
  $('#hint').style.bottom = (mob ? 18 + 3 * 66 + 16 + 12 : 148) + 'px';
  hero.style.top = (mob ? Math.max(104, Math.min(210, (H - 250 - hero.offsetHeight) / 2 + 30)) : Math.max(130, Math.min(236, H * 0.29))) + 'px';
  ROOMS.forEach((r, i) => {
    const s = r.slot;
    let x, top, w, h, rot = 0, z = 0, op = 1, zi = 2, ih = 0, fs, front = false;
    if (!ex) {
      if (mob) { w = W - 40; h = 66; x = 0; top = H - 18 - (3 - i) * 66 - (2 - i) * 8; fs = 14.5; }
      else { w = Math.min(360, (W - 112 - 48) / 3); h = 92; x = (i - 1) * (w + 24); top = H - 44 - 92; fs = 16; }
    } else {
      const rel = ((i - act + 4) % 3) - 1;
      front = rel === 0; op = front ? 1 : 0.5; zi = front ? 3 : 2;
      if (mob) {
        const fh = Math.max(340, Math.min(480, H - 160 - 96));
        w = W - 72; x = rel * W * 0.8; top = front ? 156 : 184; h = front ? fh : fh - 56;
        rot = -rel * 28; z = front ? 0 : -180; ih = Math.min(190, fh * 0.4); fs = front ? 19 : 17;
      } else {
        const fh = Math.max(380, Math.min(500, H - 176 - 124));
        w = Math.min(400, Math.max(300, W * 0.31)); x = rel * (w + 30); top = front ? 176 : 210; h = front ? fh : fh - 68;
        rot = -rel * 34; z = front ? 0 : -260; ih = Math.min(236, fh * 0.46); fs = front ? 21 : 18;
      }
    }
    s.classList.toggle('front', front);
    s.style.cssText = `left:calc(50% + ${(x - w / 2).toFixed(1)}px);top:${top.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;transform:translateZ(${z}px) rotateY(${rot}deg);opacity:${op};z-index:${zi}`;
    const img = $('.cimg', s), body = $('.cbody', s), lab = $('.clabel', s), det = $('.cdet', s);
    img.style.height = ih + 'px'; img.style.opacity = ex ? 1 : 0;
    body.style.top = ex ? (ih + 18) + 'px' : '50%';
    body.style.transform = ex ? 'none' : 'translateY(-50%)';
    lab.style.maxHeight = ex ? '24px' : '0'; lab.style.opacity = ex ? 1 : 0; lab.style.marginBottom = ex ? '6px' : '0';
    $('.cname', s).style.fontSize = fs + 'px';
    det.style.maxHeight = front ? '220px' : '0'; det.style.opacity = front ? 1 : 0;
    const go = $('a.go', s); if (go) go.tabIndex = front ? 0 : -1;
  });
  $$('.wipe').forEach((w) => w.classList.toggle('on', ex && +w.dataset.bg === act));
  $$('.dots span').forEach((d, i) => d.classList.toggle('on', i === act));
}

function setEx(v) {
  ex = v;
  stage.classList.toggle('ex', ex);
  ['#bg', '#hero', '#rhead', '#hint', '#ctrls'].forEach((s) => $(s).classList.toggle('ex', ex));
  $('#rhead').setAttribute('aria-hidden', String(!ex));
  closeMenu();
  layout();
}

function closeMenu() { $('#mmenu').hidden = true; $('.burger').setAttribute('aria-expanded', 'false'); }

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act],[data-lang]');
  if (!b) { if (!e.target.closest('#mmenu')) closeMenu(); return; }
  if (b.dataset.lang) { lang = b.dataset.lang; store.set('vlab_lang', lang); applyLang(); layout(); return; }
  const a = b.dataset.act;
  if (a === 'open') { e.preventDefault(); setEx(true); }
  else if (a === 'close') setEx(false);
  else if (a === 'prev') { act = (act + 2) % 3; layout(); }
  else if (a === 'next') { act = (act + 1) % 3; layout(); }
  else if (a === 'menu') { const m = $('#mmenu'); m.hidden = !m.hidden; b.setAttribute('aria-expanded', String(!m.hidden)); }
});

let lastWheel = 0;
stage.addEventListener('wheel', (e) => {
  const now = Date.now();
  if (now - lastWheel < 900 || Math.abs(e.deltaY) < 8) return;
  if (e.deltaY > 0 && !ex) { lastWheel = now; setEx(true); } else if (e.deltaY < 0 && ex) { lastWheel = now; setEx(false); }
}, { passive: true });

let tp = null;
stage.addEventListener('touchstart', (e) => { const t = e.touches[0]; tp = t ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
stage.addEventListener('touchend', (e) => {
  const t = e.changedTouches[0]; if (!t || !tp) return;
  const dx = tp.x - t.clientX, dy = tp.y - t.clientY; tp = null;
  if (Math.abs(dy) > Math.abs(dx)) { if (Math.abs(dy) > 40) setEx(dy > 0); }
  else if (Math.abs(dx) > 40 && ex) { act = (act + (dx > 0 ? 1 : 2)) % 3; layout(); }
}, { passive: true });

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (!$('#mmenu').hidden) closeMenu(); else if (ex) setEx(false); }
  if (!ex) return;
  if (e.key === 'ArrowRight') { act = (act + 1) % 3; layout(); }
  if (e.key === 'ArrowLeft') { act = (act + 2) % 3; layout(); }
});

window.addEventListener('resize', layout);
applyLang();
layout();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
if (location.hash === '#rooms') setEx(true);

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
