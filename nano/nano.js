// Комната «Нано»: вход по коду, команда, недели, задания первой недели. Языки — kk и ru.
import * as api from './api.js';
import { CONFIG } from '../config.js';
import { formatCode, luhnDigit } from '../app/code.js';
import { esc } from '../app/dom.js';
import { S, WEEKS, ROLES } from './texts.js';
import { createParticles } from './particles.js';
import { OBJECTS, DIM, COMP, ORIGIN, DRUGS, PARTS, drugById, objectOk, objectFilled, massOk, moleculesOk, npMassOk, npMoleculesOk, npCountOk, ownerOf } from './data/week1.js';
import * as W2 from './data/week2.js';

const app = document.getElementById('app');
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* нет хранилища */ } },
};
const BUILT = ['w1', 'w2'];    // недели, для которых есть задания
let WEEK = BUILT.includes(ls.get('vlab_nano_week', '')) ? ls.get('vlab_nano_week', '') : 'w1'; // неделя, которая сейчас показана
const weekNo = () => +WEEK.slice(1);
const wk = (k) => (WEEK === 'w1' ? '' : WEEK) + k; // ключ текста своей недели: 'l1Title' → 'w2l1Title'
// Несохранённые ответы и список «что этот студент уже сохранил» — у каждой недели свои.
const pendKey = (w = WEEK) => 'vlab_nano_pending' + (w === 'w1' ? '' : '_' + w);
const sentLs = () => 'vlab_nano_sent' + (WEEK === 'w1' ? '' : '_' + WEEK);

let lang = ls.get('vlab_lang', 'kk') === 'ru' ? 'ru' : 'kk';
const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const particles = createParticles(document.getElementById('pt'));
const THEMES = ['auto', 'light', 'dark'];
function applyTheme() {
  const th = ls.get('vlab_theme', 'auto');
  if (th === 'light' || th === 'dark') document.documentElement.setAttribute('data-theme', th); else document.documentElement.removeAttribute('data-theme');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#040A18');
  particles.theme();
}
if (window.matchMedia) { try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme); } catch (e) { /* старый браузер */ } }
let st = null;                 // состояние с сервера: команда, препарат, ответы команды
let gate = null;               // нет доступа в комнату: {status: 'none' | 'pending' | 'denied', comment}
let gateTick = 0;
let choosing = false;          // студент сам открыл выбор команды («Сменить команду»)
let joining = false;           // запрос «вступить в команду» уже идёт: второе нажатие не должно создать вторую запись
let busy = false;
let loadErr = null;
const drafts = {};             // ключ → значение, которое ещё не подтвердил сервер
const takeover = new Set();    // чужие части, которые студент решил заполнить сам
let pending = ls.get(pendKey(), {});
const others = {};             // состояние остальных недель — для главной: домашние задания, шаги паспорта, «открыта новая неделя»
let otherAt = 0;
let saveTimer = null, saveState = 'idle';
let mineOnly = true;
const quiz = ls.get('vlab_nano_quiz', {}); // разминка (только на устройстве)
let tview = null;              // данные обзора преподавателя

const tr = (x) => (x && (x[lang] || x.kk)) || '';
const t = (k, vars) => { let s = tr(S[k]) || k; if (vars) for (const [a, b] of Object.entries(vars)) s = s.split('{' + a + '}').join(b); return s; };
const errText = (e) => (e && e.text ? tr(e.text) : String((e && e.message) || e));

/* ---------- данные ---------- */
const items = () => (st && st.work && st.work.items) || {};
const submitted = (l) => !!(st && st.work && st.work.submitted && st.work.submitted[l]);
const val = (id) => (id in drafts ? drafts[id] : (items()[id] ? items()[id].v : undefined));
const author = (id) => (items()[id] ? items()[id].by : 0);
const maxTeams = () => (st && st.maxTeams) || 5;
const maxSize = () => (st && st.maxSize) || 5;
/** Открыл ли преподаватель занятие этой группе. Сервер прежней версии списка не присылает — тогда открыты все. */
const isOpen = (n) => openFor(st).includes(n);
/*
 * Занятия, открытые этому студенту, по состоянию недели s. Преподаватель открывает занятия группе, а может открыть их
 * только отдельным командам. Сервер хранит один список на группу, поэтому команды отмечены в нём свободными номерами:
 * 'l4'…'l8' — команды 1…5. Если ни одна не отмечена — занятия открыты всем командам группы.
 */
function openFor(s) {
  if (!s || !Array.isArray(s.open)) return [1, 2, 3];
  const only = s.open.filter((x) => /^l[4-8]$/.test(x)).map((x) => +x.slice(1) - 3);
  if (only.length && !only.includes(s.team)) return [];
  return [1, 2, 3].filter((n) => s.open.includes('l' + n));
}
/** На какой странице студент — для «кто что делает» в кабинете преподавателя. */
const viewName = () => { const r = route(); if (st && (!st.team || choosing)) return 'team'; return r.name === 'lesson' ? WEEK + '/' + r.n : 'home'; };
const isHw = (id) => /^l9\.hw[1-9]$/.test(id);
/** Ключ своего домашнего задания: ответ, который написал этот студент; если его ещё нет — свой номер или свободный ключ. */
const myHwId = () => mySlot('l9.hw');
/** То же для любого ответа «у каждого свой»: 'l9.hw' — домашнее задание, 'l9.t' — входной тест, 'l9.v' — голос. s — состояние недели. */
function mySlot(prefix, s = st) {
  const it = (s && s.work && s.work.items) || {};
  const ours = (id) => id.length === prefix.length + 1 && id.startsWith(prefix) && /[1-9]/.test(id.slice(-1));
  const own = Object.keys(it).find((id) => ours(id) && it[id].by === s.index);
  if (own) return own;
  const mine = prefix + s.index;
  if (!it[mine] && s.index >= 1 && s.index <= 9) return mine;
  for (let n = 1; n <= 9; n++) if (!it[prefix + n]) return prefix + n;
  return mine;
}
/** Решение преподавателя по ответу: {st: 'ok' | 'redo' | 'fixed', c: комментарий} или null. */
const reviewOf = (id) => (st && st.work && st.work.review && st.work.review[id]) || null;
const rememberTeam = () => { if (st && st.team && !api.trial) ls.set('vlab_nano_team', { code: st.code, group: st.group, team: st.team }); };
const objOwner = (o) => ((o.n - 1) % Math.max(1, st.size)) + 1;
const canEdit = (id, owner, lesson) => !submitted(lesson) && (owner === st.index || owner === 0 || takeover.has(id) || author(id) === st.index);
const textFilled = (id) => String(val(id) || '').trim().length >= 3;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Вопрос «да / нет» в окне на странице (вместо confirm браузера). */
function ask(message) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true');
    wrap.innerHTML = `<div class="mbox"><p>${esc(message)}</p><div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn" data-no>${esc(t('cancel'))}</button><button type="button" class="btn pri" data-yes>${esc(t('confirm'))}</button></div></div>`;
    const prev = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    const done = (v) => { wrap.remove(); document.removeEventListener('keydown', onKey, true); if (prev && prev.isConnected && prev.focus) prev.focus(); resolve(v); };
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-no]')) done(false); else if (e.target.closest('[data-yes]')) done(true); });
    document.addEventListener('keydown', onKey, true);
    document.body.append(wrap);
    wrap.querySelector('[data-yes]').focus();
  });
}
function toast(msg) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
  document.body.append(el); setTimeout(() => el.remove(), 4200);
}

/** light — не уточнять статус заявки (пока ждём одобрения, хватает дешёвого запроса состояния). */
async function load(quiet, light) {
  if (!api.me()) { st = null; gate = null; return; }
  if (!quiet) { busy = true; render(); }
  const w = WEEK; // пока ждали ответа, студент мог перейти на другую неделю — тогда этот ответ уже не нужен
  const wasAbsent = !!(st && st.absent);
  try {
    const got = await api.state(w, viewName()); if (w !== WEEK) return; st = got; loadErr = null; gate = null; rememberTeam();
    // Преподаватель отметил студента на занятии: ответы, которые копились на устройстве, уходят на сервер.
    if (wasAbsent && !got.absent && got.team && Object.keys(pending).length) { Object.assign(drafts, pending); setTimeout(flush, 0); }
  }
  catch (e) {
    if (w !== WEEK) return;
    if (e.code === 'bad_code') { api.logout(); st = null; gate = null; loadErr = null; }
    else if (e.code === 'no_access') { st = null; loadErr = null; if (!light || !gate) await loadGate(); }
    else if (!quiet || (!st && !gate)) loadErr = e;
  }
  busy = false;
}
/** Комната закрыта: что с заявкой. «Одобрено», а сервер ещё не пускает — значит, вот-вот пустит: ждём. */
async function loadGate() {
  let a;
  try { a = await api.access(); } catch (e) { a = gate || { status: 'none', comment: '' }; }
  gate = ['open', 'approved'].includes(a.status) ? { status: 'pending', comment: '' } : { status: a.status, comment: a.comment || '' };
}
async function askAccess() {
  try {
    const r = await api.requestAccess(lang);
    if (['open', 'approved'].includes(r.status)) await load(true); else gate = { status: r.status || 'pending', comment: '' };
  } catch (e) { toast(errText(e)); }
}

/*
 * Ответы всей команды лежат на сервере одной записью. Если двое сохраняют в одну секунду, сервер (до версии 1.5.3)
 * может затереть ответ одного из них. Поэтому страница помнит, что этот студент сохранил сам, и если его ответ
 * с сервера пропал, а никто другой эту часть не заполнил, — отправляет его снова.
 */
const sentKey = () => (st && st.team ? [st.code, st.group, st.team, WEEK].join('|') : '');
function sentMap() { const all = ls.get(sentLs(), {}); return (all && all.k === sentKey() && all.items) || {}; }
function sentStore(map) { if (sentKey()) ls.set(sentLs(), { k: sentKey(), items: map }); }
function heal() {
  if (!st || !st.team || st.absent || api.trial) return;
  const sent = sentMap(); let n = 0, changed = false;
  for (const [id, v] of Object.entries(sent)) {
    const lesson = id.split('.')[0];
    if ((id in pending) || (id in drafts)) continue;                      // студент сейчас сам правит это поле
    const cur = items()[id];
    if (cur) { if (cur.by !== st.index) { delete sent[id]; changed = true; } continue; } // часть заполнил другой участник — не трогаем
    if (submitted(lesson) || (lesson !== 'l9' && !isOpen(+lesson.slice(1)))) continue;
    pending[id] = v; n += 1;
  }
  if (changed) sentStore(sent);
  if (n) { ls.set(pendKey(), pending); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 400 + Math.random() * 2200); } // вразнобой, чтобы снова не столкнуться
}

function queueSave(id, v, now) {
  drafts[id] = v; pending[id] = v; ls.set(pendKey(), pending);
  saveState = 'saving'; paintSave();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, now ? 0 : 900);
}
async function flush() {
  clearTimeout(saveTimer);
  if (st && st.absent && !api.trial) { saveState = 'idle'; paintSave(); return; } // не отмечен на занятии: ответы ждут на устройстве, сервер их всё равно не примет
  const batch = pending; if (!Object.keys(batch).length) { saveState = 'idle'; paintSave(); return; }
  pending = {}; saveState = 'saving'; paintSave();
  const w = WEEK;
  try {
    const res = await api.save(w, batch, viewName());
    if (w !== WEEK) return; // неделю сменили, пока шло сохранение: ответ сохранён, показывать его уже негде
    st = res;
    const sent = sentMap(); // что сохранено этим студентом: по этому списку пропавший ответ отправится снова
    for (const id of res.saved || []) { if (batch[id] == null || batch[id] === '') delete sent[id]; else if (id in batch) sent[id] = batch[id]; }
    sentStore(sent);
    const closed = res.closed || []; // занятие закрыли, пока студент печатал
    for (const id of Object.keys(batch)) if (!(id in pending) && (same(drafts[id], items()[id] && items()[id].v) || drafts[id] === '' || (res.locked || []).includes(id) || closed.includes(id))) delete drafts[id];
    if ((res.locked || []).length) toast(t('lockedNote'));
    ls.set(pendKey(), pending);
    if (closed.length) { toast(t('closedNote')); saveState = 'idle'; render(); return; }
    saveState = Object.keys(pending).length ? 'saving' : 'saved';
    update();
  } catch (e) {
    if (w !== WEEK) { ls.set(pendKey(w), { ...batch, ...ls.get(pendKey(w), {}) }); return; } // допишется, когда студент вернётся на ту неделю
    pending = { ...batch, ...pending }; ls.set(pendKey(), pending);
    if (e.code === 'no_access') { saveState = 'error'; await load(true); render(); return; } // доступ закрыли: ответы останутся в браузере
    if (e.code === 'nano_absent') { saveState = 'idle'; await load(true); render(); return; } // преподаватель не отметил студента: ответы остаются в браузере и уйдут после отметки
    if (e.transient) { saveState = 'error'; saveTimer = setTimeout(flush, 8000); } else { saveState = 'idle'; pending = {}; ls.set(pendKey(), pending); toast(errText(e)); }
  }
  paintSave();
}
function paintSave() {
  const el = document.querySelector('.savest'); if (!el) return;
  el.textContent = saveState === 'saving' ? t('saving') : saveState === 'saved' ? '✓ ' + t('saved') : saveState === 'error' ? t('saveErr') : '';
  el.classList.toggle('err', saveState === 'error');
}

/* ---------- маршруты ---------- */
function route() {
  const p = (location.hash || '#/').replace(/^#\/?/, '').split('/').filter(Boolean);
  if (p[0] === 'teacher') return { name: 'teacher' };
  if (BUILT.includes(p[0])) return ['1', '2', '3'].includes(p[1]) ? { name: 'lesson', w: p[0], n: +p[1] } : { name: 'home', w: p[0] };
  return { name: 'home' };
}

const THEME_ICON = {
  auto: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="9" cy="9" r="6.5"/><path d="M9 2.5v13a6.5 6.5 0 0 0 0-13z" fill="currentColor"/></svg>',
  light: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="3.2"/><path d="M9 1.8v1.8M9 14.4v1.8M1.8 9h1.8M14.4 9h1.8M3.9 3.9l1.3 1.3M12.8 12.8l1.3 1.3M3.9 14.1l1.3-1.3M12.8 5.2l1.3-1.3"/></svg>',
  dark: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M15 10.6A6.5 6.5 0 0 1 7.4 3a6.5 6.5 0 1 0 7.6 7.6z"/></svg>',
};
const ICON = { arrow: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 2.5L9.5 7 5 11.5"/></svg>', back: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M9 2.5L4.5 7 9 11.5"/></svg>' };

function topbar() {
  const me = api.me();
  const r = route();
  const back = r.name === 'home' ? `<a class="back" href="../index.html#rooms">${ICON.back} ${esc(t('rooms'))}</a>` : `<a class="back" href="#/">${ICON.back} ${esc(t('roomShort'))}</a>`;
  return `<header class="top">${back}<span class="brand grow">${esc(t('roomShort'))}</span>
    <span class="savest" role="status" aria-live="polite"></span>
    ${(() => { const th = ls.get('vlab_theme', 'auto'); const label = t('theme') + ': ' + t('theme_' + (THEMES.includes(th) ? th : 'auto')); return `<button type="button" class="themebtn" data-act="theme" title="${esc(label)}" aria-label="${esc(label)}">${THEME_ICON[THEMES.includes(th) ? th : 'auto']}</button>`; })()}
    <span class="lang" role="group" aria-label="Тіл · Язык"><button type="button" data-act="lang" data-v="kk" aria-pressed="${lang === 'kk'}">ҚАЗ</button>|<button type="button" data-act="lang" data-v="ru" aria-pressed="${lang === 'ru'}">РУС</button></span>
    ${me && r.name !== 'teacher' ? `<span class="chip"><b>${esc(formatCode(me.code))}</b><span class="dim">${esc(me.group)}</span></span><button type="button" class="linkbtn" data-act="logout">${esc(t('logout'))}</button>` : ''}
  </header>`;
}
function footer() {
  const a = CONFIG.AUTHOR_SHORT || CONFIG.AUTHOR || {};
  return `<footer class="foot"><span>© ${esc(a[lang] || a.ru || '')}, ${new Date().getFullYear()} · ${esc(t('rights'))}</span><span>${api.trial ? `<button type="button" class="linkbtn" data-act="trialAbsent" data-v="1">${esc(t('trialAbsentBtn'))}</button> · ` + esc(t('trialBadge')) + (CONFIG.BACKEND_URL ? ` (<a href="index.html#/teacher">${esc(t('trialExit'))}</a>)` : '') + ' · ' : ''}v${esc(CONFIG.APP_VERSION || '')} · <a href="#/teacher">${esc(t('tTitle'))}</a></span></footer>`;
}

/* ---------- части страницы, которые обновляются без перерисовки видео ---------- */
const DYN = {};
let stale = false; // есть блок, который ждёт перерисовки, пока в нём печатают
function update() {
  document.querySelectorAll('[data-dyn]').forEach((el) => {
    const fn = DYN[el.dataset.dyn]; if (!fn) return;
    const a = document.activeElement;
    if (a && el.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'button'))) {
      // Студент печатает: его часть не трогаем (иначе собьётся ввод), а соседние — ответы товарищей — обновляем сразу.
      const box = a.closest('[data-part]');
      if (box && el.contains(box)) {
        const tmp = document.createElement('div'); tmp.innerHTML = fn();
        const fresh = {}; tmp.querySelectorAll('[data-part]').forEach((x) => { fresh[x.dataset.part] = x; });
        el.querySelectorAll('[data-part]').forEach((old) => {
          const nw = fresh[old.dataset.part];
          if (old !== box && nw && nw.outerHTML !== old.outerHTML) old.replaceWith(nw);
        });
      }
      stale = true; return; // всё остальное в блоке перерисуется, когда поле отпустят
    }
    const key = a && el.contains(a) && a.dataset ? [a.dataset.id, a.dataset.f, a.selectionStart, a.selectionEnd] : null;
    el.innerHTML = fn();
    if (key && key[0]) {
      const again = [...el.querySelectorAll('[data-id]')].find((x) => x.dataset.id === key[0] && (x.dataset.f || '') === (key[1] || ''));
      if (again && !again.disabled) { again.focus(); try { if (key[2] != null && again.setSelectionRange) again.setSelectionRange(key[2], key[3]); } catch (e) { /* не текстовое поле */ } }
    }
  });
  paintSave();
}

function render() {
  const r = route();
  document.documentElement.lang = lang;
  document.title = t('roomShort') + ' · ' + (lang === 'ru' ? 'Виртуальная лаборатория' : 'Виртуалды зертхана');
  let body;
  if (r.name === 'teacher') body = pageTeacher();
  else if (!api.me()) body = pageLogin();
  else if (busy && !st && !gate) body = `<p class="boot">${esc(t('loading'))}</p>`;
  else if (gate) body = pageGate();
  else if (!st) body = `<div class="panel"><div class="note err">${esc(errText(loadErr) || t('loading'))}</div><p style="margin-top:14px"><button class="btn" data-act="reload">${esc(t('retry'))}</button></p></div>`;
  else if (st.absent) body = pageAbsent();
  else if (!st.team || choosing) body = pageTeam();
  else if (r.name === 'lesson') body = pageLesson(r.n);
  else body = pageHome();
  app.innerHTML = topbar() + `<main id="main">${body}</main>` + footer();
  update();
  const key = viewKey();
  particles.shape(key === 'login' || key === 'team' || key === 'gate' || key === 'shut' || key === 'absent' ? 'cloud' : key === 'teacher' ? 'wave' : key === 'l1' ? 'dendrimer' : key === 'l2' ? 'capsule' : key === 'l3' ? 'chain' : 'micelle');
  if (key !== shownKey) { reveal(shownKey, key); shownKey = key; if (r.name === 'lesson') window.scrollTo(0, 0); }
}
/** Какая страница сейчас показана (для переходов): login, team, home, l1…l3, teacher. */
function viewKey() {
  const r = route();
  if (r.name === 'teacher') return 'teacher';
  if (!api.me()) return 'login';
  if (gate) return 'gate';
  if (!st) return 'wait';
  if (st.absent) return 'absent';
  if (!st.team || choosing) return 'team';
  return r.name === 'lesson' ? (isOpen(r.n) ? 'l' + r.n : 'shut') : 'home';
}
let shownKey = '';
const lessonNo = (k) => (/^l\d$/.test(k) ? +k[1] : 0);
/** Блоки новой страницы появляются по очереди, остальные — когда до них докрутят. Между занятиями — сдвиг вбок. */
function reveal(from, to) {
  const main = document.getElementById('main');
  if (!main || reduceMotion || !('IntersectionObserver' in window)) return;
  const a = lessonNo(from), b = lessonNo(to);
  main.style.setProperty('--dx', a && b ? (b > a ? '44px' : '-44px') : '0px');
  main.style.setProperty('--dy', a && b ? '0px' : '26px');
  const kids = [...main.children];
  kids.forEach((el, i) => { el.classList.add('rv'); el.style.transitionDelay = Math.min(i, 6) * 70 + 'ms'; });
  let ioFired = false; // если наблюдатель в этом браузере не сработал вовсе — показать всё сразу
  setTimeout(() => { if (!ioFired) kids.forEach((el) => el.classList.add('in')); }, 1500);
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    ioFired = true;
    if (!e.isIntersecting) return;
    e.target.classList.add('in'); io.unobserve(e.target);
    setTimeout(() => { e.target.style.transitionDelay = ''; }, 900);
  }), { rootMargin: '0px 0px -6% 0px' });
  requestAnimationFrame(() => kids.forEach((el) => io.observe(el)));
}
/** Переход по ссылке: старая страница уходит (между занятиями — в сторону), затем рисуется новая. */
function navRender() {
  const main = document.getElementById('main');
  const to = viewKey();
  if (!main || reduceMotion || to === shownKey) { render(); return; }
  const a = lessonNo(shownKey), b = lessonNo(to);
  main.style.setProperty('--lx', a && b ? (b > a ? '-44px' : '44px') : '0px');
  main.classList.add('leave');
  setTimeout(render, 210);
}

/* ---------- вход ---------- */
function pageLogin() {
  return `<div class="phead"><div class="eyebrow">${esc(t('practice'))}</div><h1>${esc(t('roomTitle'))}</h1><p class="lead">${esc(t('roomLead'))}</p></div>
  <form class="panel hi" data-form="login" style="max-width:520px"><h2>${esc(t('loginTitle'))}</h2><p class="mut">${esc(t('loginText'))}</p>
    <label class="f" for="code">${esc(t('codeLabel'))}</label>
    <input class="code-in" id="code" type="text" inputmode="numeric" autocomplete="off" placeholder="0000-0000" maxlength="11" required>
    <div data-dyn="loginErr"></div>
    <p style="margin-top:16px" class="row"><button class="btn pri" type="submit">${esc(t('loginBtn'))} ${ICON.arrow}</button>${api.trial ? `<button class="btn" type="button" data-act="demo">${esc(t('demoBtn'))}</button>` : ''}</p>
    ${api.trial ? `<div class="note">${esc(t('trialNote'))}</div>` : ''}
  </form>`;
}
let loginError = '';
DYN.loginErr = () => (loginError ? `<div class="note err" role="alert">${esc(loginError)}</div>` : '');

/* ---------- доступ в комнату ---------- */
/** Студент не отмечен преподавателем на занятии: заданий и ответов нет, кнопки не работают. Ответы, начатые раньше, остаются в браузере. */
function pageAbsent() {
  const kept = Object.keys(pending).length;
  return `<div class="phead"><div class="eyebrow">${esc(t('practice'))}</div><h1>${esc(t('absentTitle'))}</h1></div>
    <div class="panel hi gate" style="max-width:560px"><p class="mut" role="status">${esc(t('absentText'))}</p>${kept ? `<div class="note">${esc(t('absentKept'))}</div>` : ''}
    <p class="row" style="margin-top:16px"><button class="btn" type="button" data-act="reload">${esc(t('absentCheck'))}</button>${api.trial ? `<button class="btn pri" type="button" data-act="trialAbsent" data-v="0">${esc(t('trialPresentBtn'))}</button>` : ''}</p></div>`;
}
function pageGate() {
  const head = `<div class="phead"><div class="eyebrow">${esc(t('practice'))}</div><h1>${esc(t('roomTitle'))}</h1><p class="lead">${esc(t('gateLead'))}</p></div>`;
  const back = `<p class="small mut" style="margin:18px 0 0">${esc(t('gateOther'))} <a href="../index.html#rooms">${esc(t('gateBack'))}</a></p>`;
  if (gate.status === 'pending') return head + `<div class="panel hi gate" style="max-width:560px"><h2><span class="pulse" aria-hidden="true"></span>${esc(t('gateSent'))}</h2><p class="mut" role="status">${esc(t('gateWait'))}</p>
    <p class="row" style="margin-top:16px"><button class="btn" type="button" data-act="gateCheck">${esc(t('gateCheck'))}</button>${api.trial ? `<button class="btn pri" type="button" data-act="gateTrial">${esc(t('gateTrial'))}</button>` : ''}</p>
    ${api.trial ? `<div class="note">${esc(t('gateTrialNote'))}</div>` : ''}${back}</div>`;
  return head + `<div class="panel hi gate" style="max-width:560px">${gate.status === 'denied' ? `<div class="note err" role="alert">${esc(t('gateDenied'))}${gate.comment ? ': ' + esc(gate.comment) : ''}</div>` : ''}<h2>${esc(t('gateNeed'))}</h2><p class="mut">${esc(t('gateText'))}</p>
    <p class="row" style="margin-top:16px"><button class="btn pri" type="button" data-act="gateAsk">${esc(t(gate.status === 'denied' ? 'gateAgain' : 'gateAsk'))} ${ICON.arrow}</button></p>${back}</div>`;
}

/* ---------- выбор команды ---------- */
/** Команда, в которой этот студент был в прошлый раз (если сервер вдруг ответил «команды нет»). */
const lastTeam = () => { const x = ls.get('vlab_nano_team', null); return x && x.code === st.code && x.group === st.group ? x.team : 0; };
function pageTeam() {
  const sizes = {}; (st.teams || []).forEach((x) => { sizes[x.team] = x.size; });
  const m = maxSize();
  const was = st.team ? 0 : lastTeam();
  let btns = '';
  // Команды своей группы: с 1 по столько, сколько задал преподаватель. Заполненную выбрать нельзя.
  for (let n = 1; n <= maxTeams(); n++) {
    const k = sizes[n] || 0, mine = st.team === n, full = k >= m && !mine;
    btns += `<button type="button" data-act="join" data-v="${n}"${full ? ' disabled' : ''}${mine || was === n ? ' class="mine"' : ''}><b>${n}</b><span>${mine ? esc(t('teamMine')) : full ? esc(t('teamFull')) : was === n ? esc(t('teamWas')) : k + ' / ' + m}</span></button>`;
  }
  return `<div class="phead"><div class="eyebrow">${esc(t('practice'))}${st.group ? ' · ' + esc(st.group) : ''}</div><h1>${esc(t('chooseTeam'))}</h1><p class="lead">${esc(t('chooseTeamText', { n: m }))}</p></div>
  <div class="panel hi">${was ? `<div class="note warn" role="alert" style="margin-bottom:16px">${esc(t('teamLost', { n: was }))}</div>` : ''}<div class="teams">${btns}</div>${st.team ? `<p style="margin:16px 0 0"><button type="button" class="linkbtn" data-act="stayTeam">${esc(t('teamStay'))}</button></p>` : ''}</div>`;
}

/* ---------- главная комнаты ---------- */
const lt = (n) => t(wk('l' + n + 'Title'));
function lessonStatus(n) {
  const l = 'l' + n;
  if (submitted(l)) return ['done', t('stDone')];
  if (Object.keys(items()).some((id) => id.startsWith(l + '.')) || (WEEK === 'w1' && n === 2 && st.drug)) return ['prog', t('stProg')];
  return ['', t('stNew')];
}
/** Состояние недели w: показанной — свежее, остальных — то, что успели подгрузить для главной. */
const weekState = (w) => (w === WEEK ? st : others[w]) || null;
/** Сдан ли шаг паспорта (занятие 3) на неделе w. Закрытое занятие сервер не показывает — тогда по памяти браузера. */
function stepDone(w) {
  const s = weekState(w);
  const key = [st.code, st.group, st.team].join('|');
  const mem = ls.get('vlab_nano_steps', {}); const mine = mem.k === key && mem.w ? mem.w : {};
  if (s && s.work) {
    const open = openFor(s).includes(3);
    const done = !!(s.work.submitted && s.work.submitted.l3);
    if ((done || open) && !!mine[w] !== done) { mine[w] = done; ls.set('vlab_nano_steps', { k: key, w: mine }); }
  }
  return !!mine[w];
}
function pageHome() {
  const d = drugById(st.drug);
  const no = weekNo();
  const step = BUILT.filter(stepDone).length;
  const lessons = [1, 2, 3].map((n) => {
    const img = WEEK === 'w1' ? `media/l${n}.webp` : `media/${WEEK}l${n}.svg`;
    const top = `<span class="limg" style="background-image:url(${img})"></span><span class="lb"><span class="k">${esc(t('lessonN', { n }))} · 50 ${esc(t('min'))}</span><span class="t">${esc(lt(n))}</span>`;
    // Закрытое занятие — не ссылка: задания преподаватель открывает сам, когда начинается занятие.
    if (!isOpen(n)) return `<div class="lesson locked">${top}<span class="tag">${esc(t('stClosed'))}</span><span class="s">${esc(t('closedHint'))}</span>${api.trial ? `<button type="button" class="linkbtn" data-act="trialOpen" data-v="${n}">${esc(t('trialOpen'))}</button>` : ''}</span></div>`;
    const [c, s] = lessonStatus(n);
    return `<a class="lesson" href="#/${WEEK}/${n}">${top}<span class="tag ${c}">${esc(s)}</span></span></a>`;
  }).join('');
  const nOpen = [1, 2, 3].filter(isOpen).length;
  const openOf = (w) => { if (w === WEEK) return nOpen; const s = others[w]; return s ? openFor(s).length : -1; };
  const openText = (k) => (k === 3 ? t('weekOpen') : k > 0 ? t('weekOpenN', { n: k }) : k === 0 ? t('closedHint') : '');
  const weeks = WEEKS.map((w, i) => {
    const id = 'w' + (i + 1); const built = BUILT.includes(id); const cur = id === WEEK;
    const sub = !built ? t('soon') : cur ? [openText(nOpen), BUILT.length > 1 ? t('weekShown') : ''].filter(Boolean).join(' · ') : openText(openOf(id));
    const body = `<span class="n">${i + 1}</span><span class="grow"><span class="t">${esc(tr(w))}</span><br><span class="s">${esc(sub)}</span></span>`;
    return built && !cur ? `<li class="week go"><a href="#/${id}">${body}<span class="goto">${esc(t('weekGo'))} ${ICON.arrow}</span></a></li>` : `<li class="week${cur ? ' open' : ''}">${body}</li>`;
  }).join('');
  // Домашнее задание любой недели, которое преподаватель вернул на доработку.
  const hwBack = BUILT.map((w) => {
    const s = weekState(w); if (!s || !s.work) return '';
    const rv = s.work.review && s.work.review[mySlot('l9.hw', s)];
    if (!rv || rv.st !== 'redo') return '';
    const canGo = openFor(s).includes(3);
    return `<div class="note warn" role="alert" style="margin-bottom:18px"><b>${esc(t('hwRedoWeek', { n: w.slice(1) }))} ${esc(t('hwRedoHome'))}</b>${rv.c ? ' ' + esc(rv.c) : ''} ${canGo ? `<a href="#/${w}/3">${esc(t('hwGo'))}</a>` : ''}</div>`;
  }).join('');
  // Преподаватель открыл следующую неделю, а студент ещё смотрит прежнюю.
  const later = BUILT.filter((w) => +w.slice(1) > no && openOf(w) > 0).pop();
  const newWeek = later ? `<div class="note good" role="status" style="margin-bottom:18px">${esc(t('weekNew', { n: later.slice(1), t: tr(WEEKS[+later.slice(1) - 1]) }))} <a href="#/${later}">${esc(t('weekNewGo', { n: later.slice(1) }))} →</a></div>` : '';
  return `<div class="phead"><div class="eyebrow">${esc(t('practice'))}</div><h1>${esc(t('roomTitle'))}</h1></div>${newWeek}${hwBack}
  <section class="panel hi"><h2>${esc(t('myTeam'))}</h2><div class="hero">
    <div><div class="big">${esc(t('teamN', { n: st.team }))}</div></div>
    <div class="kv"><span>${esc(t('drug'))}</span><b>${d ? esc(tr(d.name)) : esc(t('drugNone'))}</b></div>
    <div class="kv"><span>${esc(t('inTeam'))}</span><b>${esc(t('people', { n: st.size }))} · ${esc(t('youAre', { n: st.index }))}</b></div>
    ${no >= 2 ? `<div class="kv"><span>${esc(t('roleWord'))}</span><b>${esc(tr(myRole().name))}</b></div>` : ''}
    <div class="kv grow"><span>${esc(t('passport'))}: ${step} / 10</span><div class="bar"><i style="width:${step * 10}%"></i></div></div>
  </div>
  <p class="small mut" style="margin:14px 0 0">${esc(t('teamHint'))} <button type="button" class="linkbtn" data-act="changeTeam">${esc(t('changeTeam'))}</button></p></section>
  <section class="panel"><h2>${esc(t('weekN', { n: no }))}<small>${esc(tr(WEEKS[no - 1]))}</small></h2><div class="lessons">${lessons}</div></section>
  <section class="panel"><h2>${esc(t('weeks'))}</h2><ul class="weeks">${weeks}</ul></section>`;
}

/* ---------- занятия ---------- */
function crumbs(n) {
  const arr = (k, icon, label) => (k >= 1 && k <= 3 && isOpen(k)
    ? `<a class="arr" href="#/${WEEK}/${k}" aria-label="${esc(label)}: ${esc(t('lessonN', { n: k }))}">${icon}</a>`
    : `<span class="arr" aria-disabled="true">${icon}</span>`);
  return `<nav class="lnav" aria-label="${esc(t('weekN', { n: weekNo() }))}">${arr(n - 1, ICON.back, t('prevL'))}<span class="dash" aria-hidden="true">${[1, 2, 3].map((k) => `<i${k === n ? ' class="on"' : ''}></i>`).join('')}</span>${arr(n + 1, ICON.arrow, t('nextL'))}<span class="cnt">${n} / 3</span></nav>`;
}
/** Внизу занятия — крупная ссылка на следующее (после третьего — обратно в комнату). */
function nextLink(n) {
  if (n < 3 && !isOpen(n + 1)) return `<nav class="nextl"><a href="#/"><span class="small">${esc(t('nextClosed'))}</span><span class="big">${esc(t('backRoom'))} ${ICON.arrow}</span></a></nav>`;
  return n < 3
    ? `<nav class="nextl"><a href="#/${WEEK}/${n + 1}"><span class="small">${esc(t('nextL'))} · ${esc(t('lessonN', { n: n + 1 }))}</span><span class="big">${esc(lt(n + 1))} ${ICON.arrow}</span></a></nav>`
    : `<nav class="nextl"><a href="#/"><span class="small">${esc(t('weekN', { n: weekNo() }))}</span><span class="big">${esc(t('backRoom'))} ${ICON.arrow}</span></a></nav>`;
}
function pageLesson(n) {
  const head = `<div class="phead"><div class="eyebrow">${esc(t('weekN', { n: weekNo() }))} · ${esc(t('lessonN', { n }))} · 50 ${esc(t('min'))}</div><h1>${esc(lt(n))}</h1>${crumbs(n)}</div>`;
  if (!isOpen(n)) return head + `<div class="panel hi gate" style="max-width:560px"><h2><span class="pulse" aria-hidden="true"></span>${esc(t('closedTitle'))}</h2><p class="mut" role="status">${esc(t('closedText'))}</p>
    <p class="row" style="margin-top:16px"><a class="btn" href="#/">${esc(t('backRoom'))}</a>${api.trial ? `<button class="btn pri" type="button" data-act="trialOpen" data-v="${n}">${esc(t('trialOpen'))}</button>` : ''}</p></div>`;
  if (WEEK === 'w2') return head + (n === 1 ? lesson21() : `<div data-dyn="w2l${n}"></div>`) + nextLink(n);
  if (n === 1) return head + lesson1() + nextLink(1);
  if (n === 2) return head + `<div data-dyn="l2"></div>` + nextLink(2);
  return head + lesson3() + nextLink(3);
}
/** Чья часть. Со второй недели — с ролью: «Технолог · участник 2». */
const ownerTag = (owner) => {
  const role = WEEK !== 'w1' && owner ? tr(ROLES[W2.roleIndex(owner, st.size, weekNo())].name) : '';
  return owner === st.index ? `<span class="tag me">${esc(t('mine') + (role ? ' · ' + role : ''))}</span>` : `<span class="tag">${esc(role ? role + ' · ' + t('memberN', { n: owner }).toLowerCase() : t('memberN', { n: owner }))}</span>`;
};
// Кнопка сдачи всегда активна: готовность проверяется при нажатии (блок не перерисовывается, пока в нём печатают).
const submitBlock = (lesson, label) => (submitted(lesson)
  ? `<div class="note good" data-part="submit-${lesson}">${esc(t('lockedNote'))}</div>`
  : `<p class="row" style="margin-top:16px" data-part="submit-${lesson}"><button class="btn pri" type="button" data-act="submit" data-v="${lesson}">${esc(label)}</button><span class="small mut grow">${esc(t('submitHint'))}</span></p>`);
const sciFilled = (id) => { const n = val(id) || {}; return !!n.a && !!n.e; };
const READY = { w1: {
  l1: () => OBJECTS.every((o) => objectFilled(val(o.id))),
  l2: () => String(val('l2.m') == null ? '' : val('l2.m')).trim() !== '' && textFilled('l2.form') && textFilled('l2.nano') && textFilled('l2.form.s') && textFilled('l2.nano.s'),
  l3: () => ['l3.n', 'l3.pm', 'l3.pn', 'l3.pc'].every(sciFilled) && textFilled('l3.pain') && textFilled('l3.sum'),
}, w2: {
  l1: () => W2.TECHS.every((o) => W2.techFilled(val(o.id))),
  l2: () => ['l2.k1', 'l2.k2', 'l2.k3'].every(sciFilled) && W2.CHAINS.every((ch) => !!val(ch.id))
    && W2.ROLE_PARTS.slice(0, W2.roleCount(st.size)).every((p) => textFilled(p.id) && textFilled(p.id + '.s')),
  l3: () => W2.errPicks(val('l3.err')).length === 3 && textFilled('l3.fix') && textFilled('l3.fix.s') && textFilled('l3.a') && textFilled('l3.b')
    && ['a', 'b'].includes(val('l3.pick')) && textFilled('l3.why') && W2.SIGN_PARTS.slice(0, W2.roleCount(st.size)).every((p) => textFilled(p.id)),
} };

/* --- занятие 1 --- */
function videoBlock(file, title, qdyn) {
  return `<section class="panel"><h2>${esc(title)}</h2><div class="video"><video controls playsinline preload="metadata" poster="media/${file}-${lang}.webp" src="media/${file}-${lang}.mp4"></video><div class="q" data-dyn="${qdyn}"></div></div></section>`;
}
function lesson1() {
  return videoBlock('hair', t('v1Title'), 'q1') + videoBlock('dim', t('v2Title'), 'q2')
    + `<section class="panel hi"><h2>${esc(t('taskTitle'))}</h2><p class="mut">${esc(t('taskText'))}</p>
      <ul class="rules"><li><b>${esc(t('colD'))}:</b> ${esc(t('ruleD'))}</li><li><b>${esc(t('colC'))}:</b> ${esc(t('ruleC'))}</li><li><b>${esc(t('colO'))}:</b> ${esc(t('ruleO'))}</li></ul>
      <div data-dyn="l1"></div></section>`;
}
DYN.q1 = () => {
  const ok = quiz.q1ok;
  return `<h3>${esc(t('q1'))}</h3><div class="inline"><input type="text" inputmode="numeric" data-quiz="q1" value="${esc(quiz.q1 || '')}" aria-label="${esc(t('q1'))}"><button class="btn sm" type="button" data-act="quiz" data-v="q1">${esc(t('check'))}</button></div>
  ${quiz.q1 != null && quiz.q1tried ? `<div class="note ${ok ? 'good' : 'warn'}" role="status">${esc(t(ok ? 'q1ok' : 'q1no'))}</div>` : ''}`;
};
DYN.q2 = () => {
  const ok = quiz.q2 === '1D';
  return `<h3>${esc(t('q2'))}</h3><div class="opts">${['0D', '1D', '2D', '3D'].map((x) => `<button type="button" data-act="q2" data-v="${x}" aria-pressed="${quiz.q2 === x}">${x}</button>`).join('')}</div>
  ${quiz.q2 ? `<div class="note ${ok ? 'good' : 'warn'}" role="status">${esc(t(ok ? 'q2ok' : 'q2no'))}</div>` : ''}`;
};
const opt = (list, cur) => `<option value="">${esc(t('choose'))}</option>` + list.map(([v, name]) => `<option value="${v}"${cur === v ? ' selected' : ''}>${esc(tr(name))}</option>`).join('');
const labelOf = (list, v) => { const x = list.find((y) => y[0] === v); return x ? tr(x[1]) : '—'; };
const keyText = (o) => (o.d[0] === 'no' ? labelOf(DIM, 'no') : [labelOf(DIM, o.d[0]), labelOf(COMP, o.c[0]), labelOf(ORIGIN, o.o[0])].join(' · '));
DYN.l1 = () => {
  const done = submitted('l1');
  const filled = OBJECTS.filter((o) => objectFilled(val(o.id))).length;
  const score = OBJECTS.filter((o) => objectOk(o, val(o.id))).length;
  const list = OBJECTS.filter((o) => done || !mineOnly || objOwner(o) === st.index || takeover.has(o.id) || author(o.id) === st.index);
  const rows = list.map((o) => {
    const v = val(o.id) || {}; const owner = objOwner(o); const edit = canEdit(o.id, owner, 'l1');
    const by = author(o.id);
    const ok = done ? objectOk(o, val(o.id)) : null;
    const dis = edit ? '' : ' disabled';
    const meta = `${ownerTag(owner)}${by && by !== owner ? `<span class="tag">${esc(t('filledBy', { n: by }))}</span>` : ''}${objectFilled(v) && !done ? `<span class="tag done">✓</span>` : ''}${!edit && !done && !objectFilled(v) ? `<button type="button" class="btn sm" data-act="take" data-v="${o.id}">${esc(t('takeOver'))}</button>` : ''}`;
    const res = done ? `<div class="res"><span class="${ok ? 'okc' : 'noc'}">${ok ? '✓ ' + esc(t('right')) : '✗ ' + esc(t('wrong'))}</span> · ${esc(t('keyIs'))}: ${esc(keyText(o))}${o.dispute ? `<br><span class="tag flag">⚑ ${esc(t('disputed'))}</span> ${esc(tr(o.dispute))}` : ''}</div>` : '';
    return `<div class="obj${owner === st.index ? ' mine' : ''}${done ? (ok ? ' ok' : ' no') : ''}"><span class="num">${o.n}</span><div><div class="nm">${esc(tr(o.name))}</div><div class="meta">${meta}</div></div>
      <select data-id="${o.id}" data-f="d" aria-label="${esc(t('colD'))} — ${o.n}"${dis}>${opt(DIM, v.d)}</select>
      <select data-id="${o.id}" data-f="c" aria-label="${esc(t('colC'))} — ${o.n}"${dis || (v.d === 'no' ? ' disabled' : '')}>${opt(COMP, v.d === 'no' ? '' : v.c)}</select>
      <select data-id="${o.id}" data-f="o" aria-label="${esc(t('colO'))} — ${o.n}"${dis || (v.d === 'no' ? ' disabled' : '')}>${opt(ORIGIN, v.d === 'no' ? '' : v.o)}</select>${res}</div>`;
  }).join('');
  return `${done ? `<div class="note good" role="status"><b>${esc(t('score', { a: score, b: OBJECTS.length }))}</b> · ${esc(t('scoreHint'))}</div>` : ''}
    <div class="row" style="margin-top:14px"><span class="grow"><b>${esc(t('filled', { a: filled, b: OBJECTS.length }))}</b> <span class="mut small">· ${esc(t('split', { n: st.size }))}</span></span>
      ${done ? '' : `<span class="opts"><button type="button" data-act="mine" data-v="1" aria-pressed="${mineOnly}">${esc(t('showMine'))}</button><button type="button" data-act="mine" data-v="0" aria-pressed="${!mineOnly}">${esc(t('showAll'))}</button></span>`}
      ${api.trial && !done && filled < OBJECTS.length ? `<button type="button" class="btn sm" data-act="trialFill">${esc(t('trialFill'))}</button>` : ''}</div>
    <div class="colhead" aria-hidden="true"><span>№</span><span>${esc(t('colObj'))}</span><span>${esc(t('colD'))}</span><span>${esc(t('colC'))}</span><span>${esc(t('colO'))}</span></div>
    <div class="objs">${rows}</div>${submitBlock('l1', t('submitL'))}`;
};

/* --- занятия 2 и 3: части задания по препарату --- */
function partBox(id, lesson, title, text, body, owner) {
  const mine = owner === st.index;
  const edit = canEdit(id, owner, lesson);
  const by = author(id);
  const head = owner === 0 ? `<span class="tag">${esc(t('anyone'))}</span>` : ownerTag(owner);
  return `<div class="part${mine ? ' mine' : ''}" data-part="${id}"><div class="hd"><h3>${esc(title)}</h3>${head}${by && by !== owner && owner !== 0 ? `<span class="tag">${esc(t('filledBy', { n: by }))}</span>` : ''}${!edit && !submitted(lesson) && val(id) == null ? `<button type="button" class="btn sm" data-act="take" data-v="${id}">${esc(t('takeOver'))}</button>` : ''}</div><p class="mut">${text}</p>${body(edit)}</div>`;
}
const textArea = (id, edit, src) => `<textarea data-id="${id}" placeholder="${esc(t('answerPh'))}" maxlength="1500"${edit ? '' : ' disabled'}>${esc(val(id) || '')}</textarea>${src ? `<label class="f" for="s-${id}">${esc(t('source'))}</label><input id="s-${id}" type="text" data-id="${id}.s" maxlength="300" placeholder="https://…" value="${esc(val(id + '.s') || '')}"${edit ? '' : ' disabled'}>` : ''}`;
const partOwner = (id) => ownerOf(PARTS.findIndex((p) => p.id === id), st.size);

DYN.l2 = () => {
  const d = drugById(st.drug);
  if (!d) {
    const takenBy = {}; (st.teams || []).forEach((x) => { if (x.drug && x.team !== st.team) takenBy[x.drug] = x.team; });
    return `<section class="panel hi"><h2>${esc(t('drawTitle'))}</h2><p class="mut">${esc(t('drawText'))}</p><div class="drugs">${DRUGS.map((x) => `<button type="button" data-act="drug" data-v="${x.id}"${takenBy[x.id] ? ' disabled' : ''}><b>${esc(tr(x.name))}</b><span>${esc(tr(x.use))}</span>${takenBy[x.id] ? `<span class="tag">${esc(t('taken'))} · ${esc(t('teamN', { n: takenBy[x.id] }))}</span>` : ''}</button>`).join('')}</div></section>`;
  }
  const m = val('l2.m');
  const mOk = m != null && m !== '' ? massOk(d, m) : null;
  return `<section class="panel hi"><div class="eyebrow">${esc(t('drug'))} · ${esc(t('teamN', { n: st.team }))}</div><h2 style="margin-top:6px;font-size:28px;font-weight:300">${esc(tr(d.name))}</h2><p class="mut"><b>${esc(t('usedFor'))}:</b> ${esc(tr(d.use))}</p>
    <p class="small mut">${esc(t('partsHint', { n: st.size }))}</p>
    ${partBox('l2.m', 'l2', t('pmTitle'), `${esc(t('pmText'))} <a href="https://pubchem.ncbi.nlm.nih.gov/#query=${encodeURIComponent(d.pub)}" target="_blank" rel="noopener">${esc(t('pubchem'))} ↗</a>`, (edit) => `<div class="inline"><input type="text" inputmode="decimal" data-id="l2.m" data-f="num" value="${esc(m == null ? '' : m)}" aria-label="${esc(t('pmTitle'))}"${edit ? '' : ' disabled'}><span class="mut">${esc(t('gmol'))}</span>${edit ? `<button class="btn sm" type="button" data-act="checkNum" data-v="l2.m">${esc(t('check'))}</button>` : ''}</div>${mOk === null || ('l2.m' in pending) ? '' : `<div class="fb ${mOk ? 'okc' : 'noc'}" role="status">${mOk ? '✓ ' + esc(t('right')) : '✗ ' + esc(t('pmNo'))}</div>`}`, partOwner('l2.m'))}
    ${partBox('l2.form', 'l2', t('pfTitle'), esc(t('pf_' + d.id) === 'pf_' + d.id ? t('pfText') : t('pf_' + d.id)), (edit) => textArea('l2.form', edit, true), partOwner('l2.form'))}
    ${partBox('l2.nano', 'l2', t('pnTitle'), esc(t('pnText')), (edit) => textArea('l2.nano', edit, true), partOwner('l2.nano'))}
    ${submitBlock('l2', t('submitL'))}</section>`;
};

function lesson3() {
  const roles = ROLES.map((r) => `<tr><th scope="row">${esc(tr(r.name))}</th><td>${esc(tr(r.does))}</td></tr>`).join('');
  return `<section class="panel"><h2>${esc(t('introTitle'))}</h2><p>${esc(t('introText'))}</p>
      <ol class="rules"><li>${esc(t('rule1'))}</li><li>${esc(t('rule2'))}</li><li>${esc(t('rule3'))}</li></ol><p class="small mut" style="margin-top:10px">${esc(t('milestones'))}</p>
      <details><summary>${esc(t('rolesTitle'))}</summary><table class="roles"><tbody>${roles}</tbody></table><p class="small mut" style="margin-top:8px">${esc(t('rolesNote'))}</p></details>
      <div data-dyn="role"></div></section>
    <div data-dyn="l3"></div>`;
}
DYN.role = () => { const n = Math.min(st.size, ROLES.length) || 1; const r = ROLES[(st.index - 1 + n) % n]; return `<div class="note">${esc(t('nextRole'))} <b>${esc(tr(r.name))}</b></div>`; };
/** Ответ в виде a × 10ⁿ с кнопкой «Проверить»: sym — что считаем (m, N, n), ok — проверка ответа, unit — единица. */
function sciPart(id, title, text, sym, ok, unit, lesson = 'l3', owner = partOwner(id), no = 'npNo') {
  const v = val(id) || {};
  const res = v.a != null && v.a !== '' && v.e != null && v.e !== '' ? ok(v) : null;
  return partBox(id, lesson, title, esc(text), (edit) => `<div class="sci"><span>${sym} =</span><input type="text" inputmode="decimal" data-id="${id}" data-f="a" value="${esc(v.a == null ? '' : v.a)}" aria-label="a"${edit ? '' : ' disabled'}><span>× 10</span><input class="exp" type="text" data-id="${id}" data-f="e" value="${esc(v.e == null ? '' : v.e)}" aria-label="n" autocapitalize="off" autocomplete="off"${edit ? '' : ' disabled'}>${unit ? `<span>${esc(unit)}</span>` : ''}${edit ? `<button class="btn sm" type="button" data-act="checkNum" data-v="${id}">${esc(t('check'))}</button>` : ''}</div>${res === null || (id in pending) ? '' : `<div class="fb ${res ? 'okc' : 'noc'}" role="status">${res ? '✓ ' + esc(t('right')) : '✗ ' + esc(t(no))}</div>`}`, owner);
}
DYN.l3 = () => {
  const d = drugById(st.drug);
  if (!d) return `<section class="panel hi"><h2>${esc(t('stepTitle'))}</h2><div class="note warn">${esc(t('needDrug'))}</div><p style="margin-top:14px"><a class="btn pri" href="#/${WEEK}/2">${esc(t('lessonN', { n: 2 }))} ${ICON.arrow}</a></p></section>`;
  const m = val('l2.m'); const mOk = m != null && m !== '' && massOk(d, m);
  const nv = val('l3.n') || {}; const nOk = nv.a != null && nv.a !== '' ? moleculesOk(d, nv) : null;
  const hwId = myHwId(); // домашнее задание — вне занятия: его дописывают и после сдачи шага; преподаватель проверяет его у каждого отдельно
  const rv = reviewOf(hwId);
  const hwNote = !rv ? '' : rv.st === 'redo' ? `<div class="note warn" role="alert"><b>${esc(t('hwRedo'))}</b>${rv.c ? ': ' + esc(rv.c) : ''}</div>`
    : rv.st === 'fixed' ? `<div class="note">${esc(t('hwFixed'))}</div>` : `<div class="note good">✓ ${esc(t('hwOk'))}</div>`;
  const others = Object.keys(items()).filter((id) => isHw(id) && id !== hwId).map((id) => `<p class="small"><span class="tag">${esc(t('memberN', { n: items()[id].by || id.slice(5) }))}</span> <span class="ans">${esc(items()[id].v)}</span></p>`).join('');
  return `<section class="panel hi"><div class="eyebrow">${esc(t('passport'))} · 1 / 10</div><h2 style="margin-top:6px">${esc(t('stepTitle'))} — ${esc(tr(d.name))}</h2>
    ${submitted('l3') ? `<div class="note good">${esc(t('passportDone'))}</div>` : ''}
    <div class="part" data-part="l3.find"><div class="hd"><h3>${esc(t('findTitle'))}</h3><span class="tag ${mOk ? 'done' : ''}">${mOk ? '✓' : '…'}</span></div><p class="mut">M = <b class="strongc">${m != null && m !== '' ? esc(m) : '—'}</b> ${esc(t('gmol'))} <span class="small">(${esc(t('fromL2'))})</span></p></div>
    ${partBox('l3.n', 'l3', t('pcTitle'), esc(t('pcText')), (edit) => `<div class="sci"><span>N =</span><input type="text" inputmode="decimal" data-id="l3.n" data-f="a" value="${esc(nv.a == null ? '' : nv.a)}" aria-label="a"${edit ? '' : ' disabled'}><span>× 10</span><input class="exp" type="text" inputmode="numeric" data-id="l3.n" data-f="e" value="${esc(nv.e == null ? '' : nv.e)}" aria-label="n"${edit ? '' : ' disabled'}>${edit ? `<button class="btn sm" type="button" data-act="checkNum" data-v="l3.n">${esc(t('check'))}</button>` : ''}</div>${nOk === null || ('l3.n' in pending) ? '' : `<div class="fb ${nOk ? 'okc' : 'noc'}" role="status">${nOk ? '✓ ' + esc(t('right')) : '✗ ' + esc(t('pcNo'))}</div>`}`, partOwner('l3.n'))}
    <div class="part" data-part="l3.np"><div class="hd"><h3>${esc(t('npTitle'))}</h3></div><p class="mut">${esc(t('npText'))}</p></div>
    ${sciPart('l3.pm', t('np1Title'), t('np1Text'), 'm', npMassOk, t('gram'))}
    ${sciPart('l3.pn', t('np2Title'), t('np2Text'), 'N', (v) => npMoleculesOk(d, v), '')}
    ${sciPart('l3.pc', t('np3Title'), t('np3Text'), 'n', npCountOk, '')}
    ${partBox('l3.pain', 'l3', t('ppTitle'), esc(t('ppText')), (edit) => textArea('l3.pain', edit, false), partOwner('l3.pain'))}
    ${partBox('l3.sum', 'l3', t('psTitle'), esc(t('psText')), (edit) => textArea('l3.sum', edit, false), 0)}
    ${submitBlock('l3', t('submit3'))}
    <div class="part mine" data-part="l9.hw"><div class="hd"><h3>${esc(t('hwTitle'))}</h3><span class="tag me">${esc(t('each'))}</span></div><p class="mut">${esc(t('hwText'))}</p>${hwNote}<textarea data-id="${hwId}" data-hw="1" placeholder="${esc(t('answerPh'))}" maxlength="1500"${rv && rv.st === 'ok' ? ' disabled' : ''}>${esc(val(hwId) || '')}</textarea>${api.trial && items()[hwId] && (!rv || rv.st === 'fixed') ? `<p class="row" style="margin-top:8px"><button type="button" class="linkbtn" data-act="trialRedo" data-v="${hwId}">${esc(t('trialRedo'))}</button><button type="button" class="linkbtn" data-act="trialOk" data-v="${hwId}">${esc(t('trialOk'))}</button></p>` : ''}${others}</div>
  </section>`;
};

/* ---------- неделя 2: классификация нанотехнологий ---------- */
/** Роль участника на показанной неделе (со второй недели): по порядку вступления в команду. */
const myRole = () => ROLES[W2.roleIndex(st.index, st.size, weekNo())];
const own2 = (id) => W2.partOwner2(id, st.size);
const checked = {};            // ключ → ответ, для которого нажали «Проверить» (цепочки, «найди ошибку»): подсказка видна, пока ответ не меняли
let testPick = ls.get('vlab_nano_test', {}); // ответы входного теста до отправки: {k: 'код|неделя', a: {номер вопроса: вариант}}
const testKey = () => [st.code, WEEK].join('|');
const tp = () => (testPick.k === testKey() && testPick.a) || {};
/** Карточка роли вверху занятия: кто вы в команде и за что отвечаете сегодня. */
const roleCard = (n) => { const r = myRole(); const duty = W2.ROLE_DUTY[r.id] && W2.ROLE_DUTY[r.id][n]; return `<div class="rolecard" data-part="w2.role"><span class="k">${esc(t('roleYou'))} · ${esc(t('teamN', { n: st.team }))}</span><b>${esc(tr(r.name))}</b><span class="mut">${esc(tr(duty || r.does))}</span></div>`; };
DYN.w2role = () => roleCard(1);
const trialFillBtn = (l) => (api.trial && !submitted(l) ? `<button type="button" class="btn sm" data-act="trialFill2" data-v="${l}">${esc(t('trialFill'))}</button>` : '');

/** Рисунок «два пути»: слева крупный кусок дробят, справа частицу собирают из молекул. */
function figPaths(kind) {
  const arrow = '<path d="M128 75h62"/><path d="M182 67l9 8-9 8"/>';
  if (kind === 'td') {
    const bits = [[222, 48, 8], [250, 44, 5], [276, 52, 9], [304, 46, 6], [228, 78, 6], [254, 74, 9], [282, 82, 5], [306, 76, 8], [224, 106, 9], [252, 104, 6], [278, 110, 8], [304, 104, 5]];
    return `<svg viewBox="0 0 340 150" role="img" aria-label="${esc(t('tdName'))}"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="22" y="30" width="90" height="90" rx="12"/><path d="M22 72l34 6 20-22 36 10M56 78l8 42M76 56l-6-26" opacity=".45"/>${arrow}</g><g fill="var(--cy)">${bits.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g><text x="67" y="143" text-anchor="middle">${esc(t('figBig'))}</text><text x="264" y="143" text-anchor="middle">${esc(t('figNano'))}</text></svg>`;
  }
  const mol = [[30, 40], [52, 34], [78, 44], [100, 36], [38, 62], [64, 58], [92, 66], [28, 86], [54, 82], [80, 90], [104, 84], [42, 108], [70, 112], [96, 106]];
  const ball = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="19" fill="none" stroke="var(--cy)" stroke-width="1.5"/>` + [[0, 0], [9, 0], [-9, 0], [4.5, 8], [-4.5, 8], [4.5, -8], [-4.5, -8]].map(([dx, dy]) => `<circle cx="${cx + dx}" cy="${cy + dy}" r="3" fill="var(--cy)"/>`).join('');
  return `<svg viewBox="0 0 340 150" role="img" aria-label="${esc(t('buName'))}"><g fill="currentColor" opacity=".75">${mol.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3"/>`).join('')}</g><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${arrow}</g>${ball(232, 52)}${ball(290, 52)}${ball(261, 98)}<text x="67" y="143" text-anchor="middle">${esc(t('figMol'))}</text><text x="264" y="143" text-anchor="middle">${esc(t('figNano'))}</text></svg>`;
}
function lesson21() {
  return `<div data-dyn="w2role"></div><div data-dyn="w2test"></div>
    <section class="panel"><h2>${esc(t('twoTitle'))}</h2>
      <div class="two"><div>${figPaths('td')}<h3>${esc(t('tdName'))}</h3><p class="mut">${esc(t('tdText'))}</p></div><div>${figPaths('bu')}<h3>${esc(t('buName'))}</h3><p class="mut">${esc(t('buText'))}</p></div></div>
      <p class="small mut" style="margin-top:14px">${esc(t('natText'))}</p></section>
    <section class="panel"><h2>${esc(t('demoTitle'))}</h2><p>${esc(t('demoText'))}</p><div data-dyn="w2demo"></div></section>
    <section class="panel hi"><h2>${esc(t('w2TaskTitle'))}</h2><p class="mut">${esc(t('w2TaskText'))}</p>
      <ul class="rules"><li><b>${esc(t('colW'))}:</b> ${esc(t('ruleW'))}</li><li><b>${esc(t('colP'))}:</b> ${esc(t('ruleP'))}</li><li><b>${esc(t('colR'))}:</b> ${esc(t('ruleR'))}</li></ul>
      <div data-dyn="w2l1"></div></section>`;
}
/* Входной тест: у каждого свой, попытка одна. Хранится вне занятия (l9.t…), поэтому опоздавший пройдёт его и после сдачи команды. */
DYN.w2test = () => {
  const id = mySlot('l9.t');
  const saved = val(id);
  const done = W2.testDone(saved);
  const order = W2.testOrder(st.code);
  const pick = done ? saved.a.split('').map(Number) : W2.TEST.map((_, i) => tp()[i]);
  const rows = W2.TEST.map((x, i) => `<div class="tq"><p><b>${i + 1}.</b> ${esc(tr(x.q))}</p><div class="opts col">${order[i].map((k) => `<button type="button" data-act="tpick" data-q="${i}" data-v="${k}" aria-pressed="${pick[i] === k}"${done ? ' disabled' : ''}${done && k === 0 ? ' class="ok"' : done && pick[i] === k ? ' class="no"' : ''}>${done && k === 0 ? '✓ ' : ''}${esc(tr(x.o[k]))}</button>`).join('')}</div></div>`).join('');
  return `<section class="panel hi"><h2>${esc(t('tTitle2'))}</h2><p class="mut">${esc(t('tText2'))}</p>
    ${done ? `<div class="note good" role="status"><b>${esc(t('tResult', { a: W2.testScore(saved.a), b: W2.TEST.length }))}</b> · ${esc(t('tResultHint'))}</div>` : ''}${rows}
    ${done ? '' : `<p class="row" style="margin-top:18px"><button class="btn pri" type="button" data-act="tsend">${esc(t('tSend'))}</button></p>`}</section>`;
};
DYN.w2demo = () => partBox('l1.demo', 'l1', t('demoQ'), esc(t('demoQText')), (edit) => textArea('l1.demo', edit, false), 0);
const techKey = (o) => [labelOf(W2.WAY, o.w[0]), labelOf(W2.NATURE, o.p[0]), labelOf(W2.RESULT, o.r[0])].join(' · ');
DYN.w2l1 = () => {
  const done = submitted('l1');
  const all = W2.TECHS;
  const filled = all.filter((o) => W2.techFilled(val(o.id))).length;
  const score = all.filter((o) => W2.techOk(o, val(o.id))).length;
  const list = all.filter((o) => done || !mineOnly || W2.techOwner(o, st.size) === st.index || takeover.has(o.id) || author(o.id) === st.index);
  const rows = list.map((o) => {
    const v = val(o.id) || {}; const owner = W2.techOwner(o, st.size); const edit = canEdit(o.id, owner, 'l1');
    const by = author(o.id);
    const ok = done ? W2.techOk(o, val(o.id)) : null;
    const dis = edit ? '' : ' disabled';
    const meta = `${ownerTag(owner)}${by && by !== owner ? `<span class="tag">${esc(t('filledBy', { n: by }))}</span>` : ''}${W2.techFilled(v) && !done ? `<span class="tag done">✓</span>` : ''}${!edit && !done && !W2.techFilled(v) ? `<button type="button" class="btn sm" data-act="take" data-v="${o.id}">${esc(t('takeOver'))}</button>` : ''}`;
    const res = done ? `<div class="res"><span class="${ok ? 'okc' : 'noc'}">${ok ? '✓ ' + esc(t('right')) : '✗ ' + esc(t('wrong'))}</span> · ${esc(t('keyIs'))}: ${esc(techKey(o))}${o.dispute ? `<br><span class="tag flag">⚑ ${esc(t('disputed2'))}</span> ${esc(tr(o.dispute))}` : ''}${o.why ? `<br>${esc(tr(o.why))}` : ''}</div>` : '';
    return `<div class="obj${owner === st.index ? ' mine' : ''}${done ? (ok ? ' ok' : ' no') : ''}"><span class="num">${o.n}</span><div><div class="nm">${esc(tr(o.name))}</div><div class="meta">${meta}</div></div>
      <select data-id="${o.id}" data-f="w" aria-label="${esc(t('colW'))} — ${o.n}"${dis}>${opt(W2.WAY, v.w)}</select>
      <select data-id="${o.id}" data-f="p" aria-label="${esc(t('colP'))} — ${o.n}"${dis}>${opt(W2.NATURE, v.p)}</select>
      <select data-id="${o.id}" data-f="r" aria-label="${esc(t('colR'))} — ${o.n}"${dis}>${opt(W2.RESULT, v.r)}</select>${res}</div>`;
  }).join('');
  return `${done ? `<div class="note good" role="status"><b>${esc(t('score', { a: score, b: all.length }))}</b> · ${esc(t('scoreHint2'))}</div>` : ''}
    <div class="row" style="margin-top:14px"><span class="grow"><b>${esc(t('filled', { a: filled, b: all.length }))}</b> <span class="mut small">· ${esc(t('split2', { n: st.size }))}</span></span>
      ${done ? '' : `<span class="opts"><button type="button" data-act="mine" data-v="1" aria-pressed="${mineOnly}">${esc(t('showMine2'))}</button><button type="button" data-act="mine" data-v="0" aria-pressed="${!mineOnly}">${esc(t('showAll'))}</button></span>`}
      ${filled < all.length ? trialFillBtn('l1') : ''}</div>
    <div class="colhead" aria-hidden="true"><span>№</span><span>${esc(t('colTech'))}</span><span>${esc(t('colW'))}</span><span>${esc(t('colP'))}</span><span>${esc(t('colR'))}</span></div>
    <div class="objs">${rows}</div>${submitBlock('l1', t('submitL'))}`;
};

/** «Собери цепочку»: этапы переставляют кнопками ▲ ▼; подсказка — только после «Проверить». */
function chainPart(ch) {
  const id = ch.id; const cur = W2.chainOrder(ch, val(id)); const n = cur.length;
  const show = submitted('l2') ? val(id) != null : (checked[id] === cur && !(id in pending));
  const ok = W2.chainOk(ch, val(id));
  return partBox(id, 'l2', tr(ch.title), esc(t('chHint')), (edit) => `<ol class="chain">${cur.split('').map((k, i) => `<li><span class="n">${i + 1}</span><span class="grow">${esc(tr(ch.steps[k]))}</span>${edit ? `<span class="mv"><button type="button" class="btn sm" data-act="chMove" data-id="${id}" data-i="${i}" data-v="-1" aria-label="${esc(t('chUp'))}: ${i + 1}"${i === 0 ? ' disabled' : ''}>▲</button><button type="button" class="btn sm" data-act="chMove" data-id="${id}" data-i="${i}" data-v="1" aria-label="${esc(t('chDown'))}: ${i + 1}"${i === n - 1 ? ' disabled' : ''}>▼</button></span>` : ''}</li>`).join('')}</ol>
    ${edit ? `<p class="row" style="margin-top:10px"><button class="btn sm" type="button" data-act="chCheck" data-v="${id}">${esc(t('check'))}</button></p>` : ''}${show ? `<div class="fb ${ok ? 'okc' : 'noc'}" role="status">${ok ? '✓ ' + esc(t('chOk')) : '✗ ' + esc(t('chNo', { a: W2.chainPlaced(ch, val(id)), b: n }))}</div>` : ''}`, own2(id));
}
DYN.w2l2 = () => {
  const d = drugById(st.drug);
  const sci = (id, title, text, sym, ok, unit) => sciPart(id, title, text, sym, ok, unit, 'l2', own2(id), 'kNo');
  const allOk = W2.cubeCountOk(val('l2.k1')) && W2.cubeAreaOk(val('l2.k2')) && W2.cubeGrowthOk(val('l2.k3'));
  const roles = d
    ? W2.ROLE_PARTS.slice(0, W2.roleCount(st.size)).map((p) => partBox(p.id, 'l2', tr(p.title), esc(tr(p.text)), (edit) => textArea(p.id, edit, true), own2(p.id))).join('')
    : `<div class="note warn" data-part="l2.nodrug">${esc(t('needDrug2'))} <a href="#/w1/2">${esc(t('weekN', { n: 1 }))} · ${esc(t('lessonN', { n: 2 }))} →</a></div>`;
  return `<section class="panel hi"><div class="eyebrow">${esc(t('teamN', { n: st.team }))}${d ? ' · ' + esc(tr(d.name)) : ''}</div>
    ${roleCard(2)}
    <p class="row small mut" style="margin-top:12px"><span class="grow">${esc(t('partsHint', { n: st.size }))}</span>${trialFillBtn('l2')}</p>
    <div class="part" data-part="l2.k"><div class="hd"><h3>${esc(t('kTitle'))}</h3></div><p class="mut">${esc(t('kText'))}</p></div>
    ${sci('l2.k1', t('k1Title'), t('k1Text'), 'N', W2.cubeCountOk, '')}
    ${sci('l2.k2', t('k2Title'), t('k2Text'), 'S', W2.cubeAreaOk, t('cm2'))}
    ${sci('l2.k3', t('k3Title'), t('k3Text'), 'S / S₀', W2.cubeGrowthOk, t('times'))}
    ${allOk ? `<div class="note good" data-part="l2.kdone">${esc(t('kDone'))}</div>` : ''}
    ${W2.CHAINS.map(chainPart).join('')}
    <div class="part" data-part="l2.r"><div class="hd"><h3>${esc(t('rolesHead'))}${d ? ': ' + esc(tr(d.name)) : ''}</h3></div><p class="mut">${esc(t('rolesHint'))}</p></div>
    ${roles}
    ${submitBlock('l2', t('submitL'))}</section>`;
};
/** Домашнее задание второй недели — у каждого по его роли; проверяется преподавателем у каждого отдельно. */
function hwPart2() {
  const hwId = myHwId(); const rv = reviewOf(hwId); const role = myRole();
  const note = !rv ? '' : rv.st === 'redo' ? `<div class="note warn" role="alert"><b>${esc(t('hwRedo'))}</b>${rv.c ? ': ' + esc(rv.c) : ''}</div>`
    : rv.st === 'fixed' ? `<div class="note">${esc(t('hwFixed'))}</div>` : `<div class="note good">✓ ${esc(t('hwOk'))}</div>`;
  const rest = Object.keys(items()).filter((id) => isHw(id) && id !== hwId).map((id) => `<p class="small"><span class="tag">${esc(t('memberN', { n: items()[id].by || id.slice(5) }))}</span> <span class="ans">${esc(items()[id].v)}</span></p>`).join('');
  return `<div class="part mine" data-part="l9.hw"><div class="hd"><h3>${esc(t('hw2Title'))} — ${esc(tr(role.name))}</h3><span class="tag me">${esc(t('each'))}</span></div><p class="mut">${esc(tr(W2.HOMEWORK[role.id]))}</p>${note}<textarea data-id="${hwId}" data-hw="1" placeholder="${esc(t('answerPh'))}" maxlength="1500"${rv && rv.st === 'ok' ? ' disabled' : ''}>${esc(val(hwId) || '')}</textarea>${api.trial && items()[hwId] && (!rv || rv.st === 'fixed') ? `<p class="row" style="margin-top:8px"><button type="button" class="linkbtn" data-act="trialRedo" data-v="${hwId}">${esc(t('trialRedo'))}</button><button type="button" class="linkbtn" data-act="trialOk" data-v="${hwId}">${esc(t('trialOk'))}</button></p>` : ''}${rest}</div>`;
}
DYN.w2l3 = () => {
  const d = drugById(st.drug);
  const done = submitted('l3');
  const picks = W2.errPicks(val('l3.err'));
  const showErr = done ? picks.length === 3 : (checked['l3.err'] === picks && !('l3.err' in pending));
  const sents = W2.ERR_TEXT.map((x, i) => {
    const n = String(i + 1); const on = picks.includes(n);
    return `<li><button type="button" data-act="errT" data-v="${n}" aria-pressed="${on}"${done ? ' disabled' : ''}><span class="n">${n}</span><span class="grow">${esc(tr(x))}${on ? ` <span class="tag flag">${esc(t('errHas'))}</span>` : ''}${done && W2.ERR_KEY.includes(n) ? `<span class="fixk">✓ ${esc(t('fixKey'))}: ${esc(tr(W2.ERR_FIX[n]))}</span>` : ''}</span></button></li>`;
  }).join('');
  const errFb = showErr ? `<div class="fb ${W2.errOk(picks) ? 'okc' : 'noc'}" role="status">${W2.errOk(picks) ? '✓ ' + esc(t('errAll')) : '✗ ' + esc(t('errRes', { a: W2.errFound(picks) }))}</div>` : '';
  // Совет ролей: карточку роли видит только её владелец; под выбором команды подписывается каждая роль.
  const role = myRole(); const card = W2.ROLE_CARDS[role.id];
  const council = `<div class="part" data-part="l3.council"><div class="hd"><h3>${esc(t('councilTitle'))}</h3></div><p class="mut">${esc(t('councilText'))}</p></div>
      <div class="part mine" data-part="l3.card"><div class="hd"><h3>${esc(t('cardTitle'))}: ${esc(tr(role.name))}</h3><span class="tag me">${esc(t('cardOnlyYou'))}</span></div><p>${esc(tr(card.fact))}</p><p><b>${esc(tr(card.stance))}</b></p><p class="small mut">${esc(t('cardHint'))}</p></div>`;
  const signs = `<div class="part" data-part="l3.signs"><div class="hd"><h3>${esc(t('signsTitle'))}</h3></div><p class="mut">${esc(t('signsText'))}</p></div>`
    + W2.SIGN_PARTS.slice(0, W2.roleCount(st.size)).map((p) => partBox(p.id, 'l3', tr(W2.ROLE_CARDS[p.role].sign), esc(t('signText')), (edit) => `<input type="text" data-id="${p.id}" maxlength="300" placeholder="${esc(t('answerPh'))}" value="${esc(val(p.id) || '')}"${edit ? '' : ' disabled'}>`, own2(p.id))).join('');
  const voteId = mySlot('l9.v'); const vote = +val(voteId) || 0;
  const rivals = (st.teams || []).filter((x) => x.size > 0 && x.team !== st.team).map((x) => x.team).sort((a, b) => a - b);
  const voteBox = `<div class="part mine" data-part="l9.v"><div class="hd"><h3>${esc(t('voteTitle'))}</h3><span class="tag me">${esc(t('each'))}</span></div><p class="mut">${esc(t('voteText'))}</p>${rivals.length ? `<div class="opts">${rivals.map((n) => `<button type="button" data-act="vote" data-v="${n}" aria-pressed="${vote === n}">${esc(t('teamN', { n }))}</button>`).join('')}</div>` : `<div class="note">${esc(t('voteNone'))}</div>`}${vote ? `<div class="fb okc" role="status">✓ ${esc(t('voteDone', { n: vote }))}</div>` : ''}</div>`;
  return `<section class="panel"><h2>${esc(t('errTitle'))}</h2><p class="mut">${esc(t('errText'))}</p>
      <div class="part" data-part="l3.err"><div class="hd"><span class="tag">${esc(t('anyone'))}</span><span class="grow"></span>${trialFillBtn('l3')}</div><ol class="sents">${sents}</ol>${done ? '' : `<p class="row" style="margin-top:10px"><button class="btn sm" type="button" data-act="errCheck">${esc(t('check'))}</button></p>`}${errFb}</div>
      ${partBox('l3.fix', 'l3', t('fixTitle'), esc(t('fixText')), (edit) => textArea('l3.fix', edit, true), 0)}</section>
    <section class="panel hi"><div class="eyebrow">${esc(t('passport'))} · 2 / 10</div><h2 style="margin-top:6px">${esc(t('step2Title'))}${d ? ' — ' + esc(tr(d.name)) : ''}</h2>
      ${done ? `<div class="note good" data-part="l3.done">${esc(t('passport2Done'))}</div>` : ''}
      ${partBox('l3.a', 'l3', t('aTitle'), esc(t('aText')), (edit) => textArea('l3.a', edit, false), own2('l3.a'))}
      ${partBox('l3.b', 'l3', t('bTitle'), esc(t('bText')), (edit) => textArea('l3.b', edit, false), own2('l3.b'))}
      ${council}
      <div class="part" data-part="l3.pick"><div class="hd"><h3>${esc(t('pickTitle'))}</h3><span class="tag">${esc(t('anyone'))}</span></div><p class="mut">${esc(t('pickText'))}</p><div class="opts">${[['a', 'pickA'], ['b', 'pickB']].map(([k, key]) => `<button type="button" data-act="pick" data-v="${k}" aria-pressed="${val('l3.pick') === k}"${done ? ' disabled' : ''}>${esc(t(key))}</button>`).join('')}</div></div>
      ${signs}
      ${partBox('l3.why', 'l3', t('whyTitle'), esc(t('whyText')), (edit) => textArea('l3.why', edit, false), 0)}
      <div class="part" data-part="l3.pitch"><div class="hd"><h3>${esc(t('pitchTitle'))}</h3></div><p class="mut">${esc(t('pitchText'))}</p></div>
      ${submitBlock('l3', t('submit3'))}
      ${voteBox}${hwPart2()}</section>`;
};

/* ---------- преподаватель ---------- */
let tErr = '';
function pageTeacher() {
  const head = `<div class="phead"><div class="eyebrow">${esc(t('roomShort'))}</div><h1>${esc(t('tTitle'))}</h1></div>`;
  if (api.trial) return head + `<div class="panel"><div class="note">${esc(t('tTrial'))}</div>${CONFIG.BACKEND_URL ? `<p style="margin-top:14px"><a href="index.html#/teacher">${esc(t('trialExit'))}</a></p>` : ''}</div>`;
  if (!api.teacherToken()) return head + `<form class="panel hi" data-form="tlogin" style="max-width:460px"><p class="mut">${esc(t('tNote'))}</p><label class="f" for="tl">${esc(t('tLogin'))}</label><input id="tl" type="text" autocomplete="username" required><label class="f" for="tp">${esc(t('tPass'))}</label><input id="tp" type="password" autocomplete="current-password" required>${tErr ? `<div class="note err" role="alert">${esc(tErr)}</div>` : ''}<p style="margin-top:16px"><button class="btn pri" type="submit">${esc(t('loginBtn'))}</button></p></form>`;
  return head + `<p class="row"><button class="btn sm" type="button" data-act="tRefresh">${esc(t('refresh'))}</button><button class="linkbtn" type="button" data-act="tLogout">${esc(t('logout'))}</button><span class="small mut grow">${esc(t('tHint'))}</span></p><p class="small"><a href="index.html?demo#/">${esc(t('tAsStudent'))}</a></p><div data-dyn="teacher"></div>`;
}
DYN.teacher = () => {
  if (tErr) return `<div class="note err">${esc(tErr)}</div>`;
  if (!tview) return `<p class="boot">${esc(t('loading'))}</p>`;
  if (!tview.groups.length) return `<div class="panel"><div class="note">${esc(t('tEmpty'))}</div></div>`;
  const names = api.teacherNames();
  const who = (code) => (names[code] ? esc(names[code]) + ' · ' : '') + esc(formatCode(code));
  const teamSel = (code, cur) => `<select data-tmove="${code}" aria-label="${esc(t('team'))}"><option value="0">${esc(t('tRemove'))}</option>${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}"${cur === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select>`;
  return tview.groups.map((g) => `<section class="panel"><h2>${esc(g.group)}</h2>${g.teams.map((tm) => {
    const d = drugById(tm.drug); const w = tm.work.w1 || { items: {}, submitted: {} }; const it = w.items; const v = (id) => (it[id] ? it[id].v : undefined);
    const idx = (code) => tm.members.indexOf(code) + 1;
    const filled = OBJECTS.filter((o) => objectFilled(v(o.id))).length; const score = OBJECTS.filter((o) => objectOk(o, v(o.id))).length;
    const sub = (l) => (w.submitted[l] ? `<span class="tag done">${esc(t('stDone'))} ${new Date(w.submitted[l]).toLocaleTimeString(lang === 'ru' ? 'ru' : 'kk', { hour: '2-digit', minute: '2-digit' })}</span> <button class="btn sm" type="button" data-act="tReopen" data-g="${esc(g.group)}" data-team="${tm.team}" data-v="${l}">${esc(t('reopen'))}</button>` : `<span class="tag">${esc(t('stProg'))}</span>`);
    const txt = (id) => (v(id) ? `<div class="ans">${esc(v(id))}</div>${v(id + '.s') ? `<div class="small dim ans">${esc(v(id + '.s'))}</div>` : ''}<div class="small dim">${it[id] ? who(it[id].by) : ''}</div>` : '<span class="dim">—</span>');
    const objRows = OBJECTS.map((o) => { const a = v(o.id); return `<tr><td>${o.n}</td><td>${esc(tr(o.name))}</td><td>${a ? esc(a.d === 'no' ? labelOf(DIM, 'no') : [labelOf(DIM, a.d), labelOf(COMP, a.c), labelOf(ORIGIN, a.o)].join(' · ')) : '—'}</td><td>${a ? (objectOk(o, a) ? '<span class="okc">✓</span>' : '<span class="noc">✗</span>') : ''}${o.dispute ? ' ⚑' : ''}</td><td class="small dim">${it[o.id] ? idx(it[o.id].by) || '—' : ''}</td></tr>`; }).join('');
    const m = v('l2.m'); const nv = v('l3.n');
    const hw = Object.keys(it).filter((id) => /^l9\.hw\d$/.test(id)).map((id) => `<div class="ans">${esc(it[id].v)}</div><div class="small dim">${who(it[id].by)}</div>`).join('') || '<span class="dim">—</span>';
    return `<div class="tteam"><div class="row"><h3 class="grow" style="margin:0">${esc(t('teamN', { n: tm.team }))}</h3><select data-tdrug="${tm.team}" data-g="${esc(g.group)}" aria-label="${esc(t('drug'))}"><option value="">${esc(t('drugNoneShort'))}</option>${DRUGS.map((x) => `<option value="${x.id}"${tm.drug === x.id ? ' selected' : ''}>${esc(tr(x.name))}</option>`).join('')}</select></div>
      <table><tbody>${tm.members.map((c, i) => `<tr><td>${i + 1}</td><td>${who(c)}</td><td>${teamSel(c, tm.team)}</td></tr>`).join('')}</tbody></table>
      <p class="row" style="margin-top:10px"><b>${esc(t('lessonN', { n: 1 }))}:</b> ${esc(t('filled', { a: filled, b: 18 }))} · ${esc(t('score', { a: score, b: 18 }))} ${sub('l1')}</p>
      <details><summary>${esc(t('answers'))} — ${esc(t('lessonN', { n: 1 }))}</summary><table><tbody>${objRows}</tbody></table></details>
      <p class="row" style="margin-top:10px"><b>${esc(t('lessonN', { n: 2 }))}:</b> M = ${m != null ? esc(m) : '—'} ${d && m != null ? (massOk(d, m) ? '<span class="okc">✓</span>' : '<span class="noc">✗</span>') : ''} ${sub('l2')}</p>
      <details><summary>${esc(t('answers'))} — ${esc(t('lessonN', { n: 2 }))}</summary><table><tbody><tr><th>${esc(t('pfTitle'))}</th><td>${txt('l2.form')}</td></tr><tr><th>${esc(t('pnTitle'))}</th><td>${txt('l2.nano')}</td></tr></tbody></table></details>
      <p class="row" style="margin-top:10px"><b>${esc(t('lessonN', { n: 3 }))}:</b> N = ${nv ? esc(nv.a) + ' × 10^' + esc(nv.e) : '—'} ${d && nv ? (moleculesOk(d, nv) ? '<span class="okc">✓</span>' : '<span class="noc">✗</span>') : ''} ${sub('l3')}</p>
      <details><summary>${esc(t('answers'))} — ${esc(t('lessonN', { n: 3 }))}</summary><table><tbody><tr><th>${esc(t('ppTitle'))}</th><td>${txt('l3.pain')}</td></tr><tr><th>${esc(t('psTitle'))}</th><td>${txt('l3.sum')}</td></tr><tr><th>${esc(t('hwTitle'))}</th><td>${hw}</td></tr></tbody></table></details></div>`;
  }).join('')}</section>`).join('');
};
async function tLoad() {
  if (api.trial || !api.teacherToken()) return;
  try { tview = await api.teacher('nanoOverview'); tErr = ''; } catch (e) { if (e.code === 'auth') { api.teacherLogout(); tview = null; render(); return; } tErr = errText(e); }
  update();
}
async function tDo(action, data) { try { await api.teacher(action, data); await tLoad(); } catch (e) { toast(errText(e)); await tLoad(); } }

/* ---------- события ---------- */
async function act(a, v, el) {
  if (a === 'lang') { lang = v; ls.set('vlab_lang', lang); render(); return; }
  if (a === 'theme') { const th = ls.get('vlab_theme', 'auto'); ls.set('vlab_theme', THEMES[(THEMES.indexOf(th) + 1) % 3] || 'auto'); applyTheme(); render(); return; }
  if (a === 'logout') { await flush(); api.logout(); st = null; gate = null; for (const k of Object.keys(others)) delete others[k]; location.hash = '#/'; render(); return; }
  if (a === 'gateAsk') { el.disabled = true; await askAccess(); render(); return; }
  if (a === 'gateCheck') { el.disabled = true; await load(true); if (gate && gate.status === 'pending') toast(t('gateStill')); render(); return; }
  if (a === 'gateTrial') { api.trialApprove(); await load(true); render(); return; }
  if (a === 'reload') { await load(); render(); return; }
  if (a === 'demo') { const d = '7' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0'); await doLogin(d + luhnDigit(d)); return; }
  if (a === 'join') {
    if (joining) return;
    joining = true; document.querySelectorAll('.teams button').forEach((b) => { b.disabled = true; });
    try { st = await api.join(+v, WEEK); choosing = false; rememberTeam(); } catch (e) { if (e.code !== 'no_access') toast(errText(e)); if (e.code === 'nano_locked') choosing = false; await load(true); }
    joining = false; render(); return;
  }
  if (a === 'changeTeam') { choosing = true; render(); poll(); return; }
  if (a === 'stayTeam') { choosing = false; render(); return; }
  if (a === 'trialAbsent') { api.trialAbsent(v === '1'); await load(true); render(); return; }
  if (a === 'trialOpen') { api.trialOpen(+v, WEEK); await load(true); render(); return; }
  if (a === 'trialRedo' || a === 'trialOk') { await flush(); api.trialReview(WEEK, v, a === 'trialOk' ? 'ok' : 'redo', a === 'trialOk' ? '' : t('trialRedoText')); await load(true); update(); return; }
  if (a === 'quiz') { const inp = document.querySelector('[data-quiz="q1"]'); quiz.q1 = inp.value; quiz.q1tried = true; quiz.q1ok = Number(String(inp.value).replace(/\s/g, '')) === 800; ls.set('vlab_nano_quiz', quiz); update(); return; }
  if (a === 'q2') { quiz.q2 = v; ls.set('vlab_nano_quiz', quiz); update(); return; }
  if (a === 'mine') { mineOnly = v === '1'; update(); return; }
  if (a === 'take') { takeover.add(v); update(); return; }
  if (a === 'trialFill') { const map = {}; OBJECTS.forEach((o) => { if (objOwner(o) !== st.index) map[o.id] = { v: o.d[0] === 'no' ? { d: 'no' } : { d: o.d[0], c: o.c[0], o: o.o[0] }, by: objOwner(o) }; }); st = api.trialFill(WEEK, map); update(); return; }
  if (a === 'checkNum') { flush(); return; }
  /* неделя 2 */
  if (a === 'tpick') { const pick = { ...tp() }; pick[el.dataset.q] = +v; testPick = { k: testKey(), a: pick }; ls.set('vlab_nano_test', testPick); update(); return; }
  if (a === 'tsend') {
    const pick = tp();
    if (W2.TEST.some((_, i) => pick[i] == null)) { toast(t('tNeed')); return; }
    if (!(await ask(t('tConfirm')))) return;
    const str = W2.TEST.map((_, i) => pick[i]).join('');
    queueSave(mySlot('l9.t'), { a: str, s: String(W2.testScore(str)) }, true); update(); return;
  }
  if (a === 'chMove') {
    const ch = W2.chainById(el.dataset.id); const cur = W2.chainOrder(ch, val(ch.id)).split(''); const i = +el.dataset.i, j = i + (+v);
    if (j < 0 || j >= cur.length) return;
    [cur[i], cur[j]] = [cur[j], cur[i]]; delete checked[ch.id];
    queueSave(ch.id, cur.join(''), false); update(); return;
  }
  if (a === 'chCheck') { const ch = W2.chainById(v); const cur = W2.chainOrder(ch, val(v)); checked[v] = cur; queueSave(v, cur, true); update(); return; }
  if (a === 'errT') {
    const cur = new Set(W2.errPicks(val('l3.err')).split(''));
    if (cur.has(v)) cur.delete(v); else if (cur.size >= 3) { toast(t('errNeed3')); return; } else cur.add(v);
    delete checked['l3.err'];
    queueSave('l3.err', [...cur].sort().join(''), false); update(); return;
  }
  if (a === 'errCheck') { const cur = W2.errPicks(val('l3.err')); if (cur.length !== 3) { toast(t('errNeed3')); return; } checked['l3.err'] = cur; queueSave('l3.err', cur, true); update(); return; }
  if (a === 'pick') { queueSave('l3.pick', v, true); update(); return; }
  if (a === 'vote') { queueSave(mySlot('l9.v'), String(v), true); update(); return; }
  if (a === 'trialFill2') {
    const map = {}; const smp = t('trialSample'); const src = 'https://pubchem.ncbi.nlm.nih.gov';
    const put = (id, value) => { const ow = own2(id); if (ow === st.index) return false; map[id] = { v: value, by: ow }; return true; };
    if (v === 'l1') W2.TECHS.forEach((o) => { const ow = W2.techOwner(o, st.size); if (ow !== st.index) map[o.id] = { v: { w: o.w[0], p: o.p[0], r: o.r[0] }, by: ow }; });
    if (v === 'l2') {
      put('l2.k1', { a: '1', e: '15' }); put('l2.k2', { a: '6', e: '5' }); put('l2.k3', { a: '1', e: '5' });
      W2.CHAINS.forEach((ch) => put(ch.id, Object.keys(ch.steps).join('')));
      W2.ROLE_PARTS.slice(0, W2.roleCount(st.size)).forEach((p) => { if (put(p.id, smp)) map[p.id + '.s'] = { v: src, by: own2(p.id) }; });
    }
    if (v === 'l3') { put('l3.a', smp); put('l3.b', smp); W2.SIGN_PARTS.slice(0, W2.roleCount(st.size)).forEach((p) => put(p.id, smp)); }
    st = api.trialFill(WEEK, map); update(); return;
  }
  if (a === 'drug') { const d = drugById(v); if (!(await ask(t('confirmDrug', { d: tr(d.name) })))) return; try { st = await api.setDrug(v, WEEK); } catch (e) { toast(errText(e)); await load(true); } update(); return; }
  if (a === 'submit') { if (!READY[WEEK][v]()) { toast(t('notReady_' + wk(v))); return; } if (!(await ask(t('confirmSubmit')))) return; await flush(); try { st = await api.submit(WEEK, v); } catch (e) { toast(errText(e)); } update(); if (v === 'l1') { const el2 = document.querySelector('[data-dyn="l1"],[data-dyn="w2l1"]'); if (el2) el2.scrollIntoView({ block: 'start' }); } return; }
  if (a === 'tRefresh') { tview = null; update(); await tLoad(); return; }
  if (a === 'tLogout') { api.teacherLogout(); tview = null; render(); return; }
  if (a === 'tReopen') { if (await ask(t('reopenAsk'))) await tDo('nanoReopen', { group: el.dataset.g, team: +el.dataset.team, week: 'w1', lesson: v }); }
}
async function doLogin(raw) {
  loginError = '';
  // Код введён в этой комнате — значит, студент хочет именно сюда: заявка уходит сразу.
  try { await api.login(raw); await start(); if (gate && gate.status === 'none') await askAccess(); render(); loadOther().then(() => { if (st && st.team && route().name === 'home' && !choosing) render(); }); } catch (e) { loginError = errText(e); update(); }
}

app.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) act(b.dataset.act, b.dataset.v, b); });
app.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target.dataset.form;
  if (f === 'login') await doLogin(document.getElementById('code').value);
  if (f === 'tlogin') { try { await api.teacherLogin(document.getElementById('tl').value.trim(), document.getElementById('tp').value); tErr = ''; render(); tLoad(); } catch (err) { tErr = errText(err); render(); } }
});
function fieldChanged(el, final) {
  const id = el.dataset.id; if (!id || !st) return;
  if (el.tagName === 'SELECT') {
    const cur = { ...(val(id) || {}) }; cur[el.dataset.f] = el.value;
    if (WEEK === 'w2') { drafts[id] = cur; if (W2.techFilled(cur)) queueSave(id, { w: cur.w, p: cur.p, r: cur.r }, true); update(); return; }
    if (cur.d === 'no') { delete cur.c; delete cur.o; }
    drafts[id] = cur;
    if (objectFilled(cur)) queueSave(id, cur.d === 'no' ? { d: 'no' } : { d: cur.d, c: cur.c, o: cur.o }, true);
    update(); return;
  }
  if (el.dataset.f === 'a' || el.dataset.f === 'e') {
    const cur = { ...(val(id) || {}) }; cur[el.dataset.f] = el.value.trim(); drafts[id] = cur;
    if (final && cur.a && cur.e) queueSave(id, { a: cur.a, e: cur.e }, true);
    return;
  }
  const text = el.dataset.f === 'num' ? el.value.trim() : el.value;
  if (el.dataset.f === 'num' && !final) { drafts[id] = text; return; }
  queueSave(id, text, final);
}
app.addEventListener('input', (e) => { if (e.target.dataset.id && e.target.tagName !== 'SELECT') fieldChanged(e.target, false); });
app.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.tmove) { tDo('nanoMove', { code: el.dataset.tmove, team: +el.value }); return; }
  if (el.dataset.tdrug) { tDo('nanoSetDrug', { group: el.dataset.g, team: +el.dataset.tdrug, drug: el.value }); return; }
  if (el.dataset.id) fieldChanged(el, true);
});
app.addEventListener('focusout', () => { setTimeout(() => { if (stale) { stale = false; update(); } }, 60); });
app.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.quiz) { e.preventDefault(); act('quiz'); } });

window.addEventListener('hashchange', async () => {
  if (await syncWeek()) { render(); return; }
  navRender(); if (route().name === 'teacher') tLoad(); else poll(); // при переходе — свежий состав команды и ответы
});
window.addEventListener('beforeunload', () => { if (Object.keys(pending).length) flush(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
/** Навигация занятия (стрелки и ссылка «дальше») — когда преподаватель открыл или закрыл соседнее занятие. */
function refreshNav(n) {
  const a = document.querySelector('.lnav'); if (a) a.outerHTML = crumbs(n);
  const b = document.querySelector('.nextl'); if (b) b.outerHTML = nextLink(n);
}
async function poll() {
  if (gate) return;
  if (document.hidden || !st || route().name === 'teacher' || saveState === 'saving') return;
  const snap = () => JSON.stringify([st.work, st.size, st.index, st.drug, st.teams, st.team, st.open, st.maxTeams, st.maxSize, !!st.absent]);
  const r = route();
  const before = snap(), openBefore = JSON.stringify(st.open), teamBefore = st.team, hereOpen = r.name === 'lesson' && isOpen(r.n), absentBefore = !!st.absent;
  await load(true);
  if (!st) { if (gate) render(); return; }
  heal();
  let more = false; // на главной — ещё и остальные недели: вернули домашнее задание, открыли новую неделю
  if (r.name === 'home' && st.team && !choosing) { const b = otherSnap(); await loadOther(); more = otherSnap() !== b; }
  if (snap() === before && !more) return;
  // На странице занятия студент может печатать — её целиком перерисовываем, только если открылось или закрылось само это занятие.
  if (r.name === 'lesson' && st.team && !choosing && !st.absent && !absentBefore && st.team === teamBefore && isOpen(r.n) === hereOpen) {
    update();
    if (JSON.stringify(st.open) !== openBefore) refreshNav(r.n);
  } else render();
}
setInterval(poll, 25000);
/** Ждём одобрения: раз в 8 с пробуем войти; раз в полминуты уточняем, не отклонена ли заявка. */
setInterval(async () => {
  if (!gate || gate.status !== 'pending' || document.hidden || route().name === 'teacher') return;
  gateTick += 1;
  await load(true, gateTick % 4 !== 0);
  if (!gate || gate.status !== 'pending') { render(); if (st && st.team && Object.keys(pending).length) { Object.assign(drafts, pending); flush(); } }
}, 8000);

function setWeek(w) { WEEK = w; ls.set('vlab_nano_week', w); pending = ls.get(pendKey(), {}); }
/** Остальные недели — для главной страницы. Не чаще раза в минуту: это лишний запрос к серверу. */
async function loadOther(force) {
  if (!st || !st.team || (!force && Date.now() - otherAt < 60000)) return;
  otherAt = Date.now();
  for (const w of BUILT) if (w !== WEEK) { try { others[w] = await api.state(w, viewName()); } catch (e) { /* главная обойдётся без этого */ } }
}
const otherSnap = () => JSON.stringify(BUILT.map((w) => { const s = others[w]; return s ? [s.open, s.work && s.work.review, s.work && s.work.submitted] : 0; }));
/** Адрес называет другую неделю: дописать начатое, переключиться и загрузить её ответы. → true, если неделя сменилась. */
async function syncWeek() {
  const w = route().w;
  if (!w || w === WEEK) return false;
  if (!api.me()) { setWeek(w); return false; }
  await flush(); clearTimeout(saveTimer);
  for (let i = 0; i < 30 && saveState === 'saving'; i++) await new Promise((res) => setTimeout(res, 150)); // дождаться сохранения, которое уже в пути
  if (st && st.team) others[WEEK] = st; // прежняя неделя пригодится главной странице
  setWeek(w);
  for (const k of Object.keys(drafts)) delete drafts[k];
  for (const k of Object.keys(checked)) delete checked[k];
  takeover.clear(); mineOnly = true; saveState = 'idle';
  st = null; await load();
  if (Object.keys(pending).length && st && st.team) { Object.assign(drafts, pending); flush(); }
  return true;
}
/**
 * Первая загрузка. Если адрес неделю не называет, показываем последнюю из тех, что преподаватель уже открыл группе:
 * студенту не нужно искать, где сегодняшнее занятие.
 */
async function start() {
  const r = route();
  if (r.w) setWeek(r.w);
  else if (api.me() && r.name !== 'teacher') {
    const last = BUILT[BUILT.length - 1];
    if (WEEK !== last) {
      try {
        const s = await api.state(last, 'home'); others[last] = s; otherAt = Date.now();
        if (s.team && Array.isArray(s.open) && openFor(s).length) { delete others[last]; setWeek(last); st = s; loadErr = null; gate = null; rememberTeam(); return; }
      } catch (e) { /* нет доступа или связи — разберётся обычная загрузка */ }
    }
  }
  await load();
}
(async function boot() {
  applyTheme();
  await start();
  render();
  const home = () => !!(st && st.team) && route().name === 'home';
  if (home()) loadOther().then(() => { if (home() && !choosing) render(); }); // остальные недели — после первой отрисовки, чтобы не задерживать страницу
  if (route().name === 'teacher') tLoad();
  if (Object.keys(pending).length && st && st.team) { Object.assign(drafts, pending); flush(); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('../sw.js', { scope: '../' }).catch(() => {});
})();
