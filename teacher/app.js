// Панель преподавателя: вход, заявки, протоколы, студенты, коды, настройки, экспорт CSV, демо-режим.
// Студенты записаны на сервере кодами; ФИО панель берёт из списка на этом компьютере (names.js)
// и на сервер их не отправляет.
import { CONFIG } from '../config.js';
import { VERSION } from '../app/version.js';
import { S, LANGS, LANG_LABEL, LABS_FALLBACK } from './i18n.js';
import { createServerClient } from './client.js';
import { createDemoClient, DEMO_NAMES } from './demo.js';
import { requestsCsv, reportsCsv, studentsCsv } from './csv.js';
import { normalizeCode, formatCode } from '../app/code.js';
import { createNames, namesCsv, namesFromTable } from './names.js';
import { nanoView, BUILT as NANO_WEEKS } from './nanoview.js';

const REFRESH_MS = 30000;
const LIVE_MS = 15000;      // вкладка «Сейчас» обновляется чаще
const LIVE_ACTIVE_MS = 4 * 60000; // отметка свежее 4 минут — студент сейчас на сайте
const KEY = { lang: 'vlab_teacher_lang', theme: 'vlab_teacher_theme', token: 'vlab_teacher_token', room: 'vlab_teacher_room', nanoWeek: 'vlab_teacher_nano_week', nanoLot: 'vlab_teacher_nano_lot' };

/* ---------- хранение ---------- */
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* нет хранилища */ } },
};
const ss = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch (e) { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* нет хранилища */ } },
  del(k) { try { sessionStorage.removeItem(k); } catch (e) { /* нет хранилища */ } },
};

/* ---------- состояние ---------- */
const st = {
  lang: LANGS.includes(ls.get(KEY.lang)) ? ls.get(KEY.lang) : 'kk',
  theme: ['auto', 'light', 'dark'].includes(ls.get(KEY.theme)) ? ls.get(KEY.theme) : 'auto',
  mode: 'login', token: '', tab: 'requests', loading: false, lastUpdate: 0,
  room: ['organic', 'polymer', 'nano'].includes(ls.get(KEY.room)) ? ls.get(KEY.room) : 'organic', // у каждой комнаты свои вкладки
  nano: null, nanoErr: '', nanoSkew: 0, nanoAt: 0, nanoBusy: false, nanoOpen: new Set(), nanoAsk: '', nanoDrafts: {},
  nanoWeek: NANO_WEEKS.includes(ls.get(KEY.nanoWeek)) ? ls.get(KEY.nanoWeek) : NANO_WEEKS[NANO_WEEKS.length - 1], // какая неделя «Нано» показана в «Командах»
  nanoLot: ss.get(KEY.nanoLot) || {},   // жребий докладчиков: {группа: {команда: код}} — только в этой вкладке
  requests: [], reports: [], students: [], studentsAccess: 'all', settings: null, draft: null, dirty: false,
  bulkBusy: false,
  f: { kind: '', status: 'pending', group: '', lab: '', grade: '', q: '', cgroup: '', cnew: '' },
  openAns: new Set(), changing: new Set(), drafts: {},
  report: null, reportData: null, gradeDraft: null,
  activity: null, actSkew: 0, actErr: '', actAt: 0,
  codes: null, codesLegacy: 0, codesErr: '', codesBusy: false, migrate: '', delAsk: '', clearAsk: false, fresh: new Set(), slips: false,
  newCode: { group: '', count: '25' },
  loginErr: '', loginBusy: false, deferRender: false,
};
let client = null;
let labs = LABS_FALLBACK.slice();
let names = createNames(); // «код → ФИО» — только в этом браузере

/* ---------- язык и форматирование ---------- */
const t = (k) => (S[k] ? S[k][st.lang] || S[k].ru : k);
const tr = (x) => {
  if (x == null) return '';
  if (typeof x === 'object') return x[st.lang] || x.ru || x.en || x.kk || '';
  return String(x);
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const E = (x) => esc(tr(x));
const LOCALE = { ru: 'ru-RU', kk: 'kk-KZ', en: 'en-GB' };
function fmtDate(ms) {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString(LOCALE[st.lang], { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch (e) { return new Date(ms).toISOString().slice(0, 16).replace('T', ' '); }
}
function fmtTime(ms) {
  try { return new Date(ms).toLocaleTimeString(LOCALE[st.lang], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch (e) { return ''; }
}
function fmtNum(x, d = 2) {
  if (x == null || x === '' || !isFinite(Number(x))) return '—';
  const s = Number(x).toFixed(d).replace(/^-/, '−');
  return st.lang === 'en' ? s : s.replace('.', ',');
}
const fmtPts = (x) => fmtNum(x, Number(x) % 1 === 0 ? 0 : (Math.round(Number(x) * 100) % 10 === 0 ? 1 : 2));

function labOf(id) { return labs.find((l) => l.id === id); }
function labShort(id) {
  const l = labOf(id);
  if (!l) return id || '—';
  const n = tr(l.number);
  return /^\d/.test(n) ? '№ ' + n : n;
}
function labName(id) {
  const l = labOf(id);
  return l ? labShort(id) + '. ' + tr(l.title) : id || '—';
}
/* ---------- комнаты сайта ---------- */
const ROOMS = ['organic', 'polymer', 'nano'];
/** Комната заявки на доступ: в поле lab — room-<комната>; пусто — органическая химия (так было до комнат). */
const roomOf = (lab) => { const s = String(lab || '').replace(/^room-/, ''); return !s ? 'organic' : ROOMS.includes(s) ? s : ''; };
const roomName = (room) => (S['room_' + room] ? t('room_' + room) : room || '—');
/** Вкладки комнаты. «Коды» и «Настройки» — общие для всех комнат. */
const ROOM_TABS = {
  organic: ['requests', 'reports', 'students', 'live', 'codes', 'settings'],
  polymer: ['requests', 'reports', 'students', 'live', 'codes', 'settings'],
  nano: ['teams', 'requests', 'codes', 'settings'],
};
/** Комната заявки: допуски и инструктаж — комната работы; доступ — та комната, в которую просят. */
/** Комната работы: lab-p… — «Полимеры», остальные — лаборатория органики. */
const labRoom = (lab) => (/^lab-p\d/.test(String(lab || '')) ? 'polymer' : 'organic');
const reqRoom = (r) => (r.kind === 'access' ? roomOf(r.lab) : labRoom(r.lab));
/** Комната отметки «Сейчас»: работа lab-p… — «Полимеры»; главная новой комнаты приходит как room-<комната>; без работы — органика. */
const actRoom = (e) => { const l = String((e && e.act && e.act.lab) || ''); return /^room-/.test(l) ? roomOf(l) : labRoom(l); };
/** Инструктаж по ТБ: lab-00 у органики, lab-p00 у «Полимеров». */
const isBriefId = (id) => /^lab-p?00$/.test(String(id || ''));
/** Работы выбранной комнаты (столбцы таблицы «Студенты»). */
const roomLabs = () => labs.filter((l) => labRoom(l.id) === st.room);
/** Студент в сводке: у кого есть только работы lab-p… — «Полимеры»; остальные — органика (там видны и студенты без работ). */
const studentRooms = (s) => {
  const ks = Object.keys((s && s.labs) || {});
  const p = ks.some((k) => labRoom(k) === 'polymer'), o = ks.some((k) => labRoom(k) === 'organic');
  return p && !o ? ['polymer'] : p ? ['organic', 'polymer'] : ['organic'];
};
const roomStudents = () => st.students.filter((s) => studentRooms(s).includes(st.room));
const roomActivity = () => (st.activity || []).filter((e) => actRoom(e) === st.room);
/** Вкладки, где сверху ряд кнопок с группами (одна выбранная группа на все эти вкладки комнаты; у «Нано» — и «Команды»). */
const GROUP_TABS = ['requests', 'reports', 'students', 'live', 'teams'];
function groupBar() {
  const nano = st.room === 'nano' && st.nano ? st.nano.groups || [] : []; // «Нано»: группы из «Команд»
  const gs = groupsOf([...roomReqs(), ...roomReports(), ...roomStudents(), ...roomActivity(), ...nano]);
  if (st.f.group && !gs.includes(st.f.group)) gs.push(st.f.group);
  if (!gs.length) return '';
  const b = (v, label) => `<button class="gb" type="button" data-act="f" data-k="group" data-v="${esc(v)}" aria-pressed="${st.f.group === v}">${esc(label)}</button>`;
  return `<nav class="grpbar" aria-label="${esc(t('group'))}">${b('', t('allGroups'))}${gs.map((g) => b(g, g)).join('')}</nav>`;
}
/** Заявки выбранной комнаты. */
const roomReqs = () => st.requests.filter((r) => reqRoom(r) === st.room);
const tv = (k, vars) => Object.entries(vars).reduce((s, [a, b]) => s.split('{' + a + '}').join(b), t(k));
/** Кто ждёт доступа: по комнатам и группам. */
function accessWaiting() {
  const map = new Map();
  for (const r of roomReqs()) {
    if (r.kind !== 'access' || r.status !== 'pending') continue;
    const room = roomOf(r.lab);
    const key = room + '|' + (r.group || '');
    if (!map.has(key)) map.set(key, { room, group: r.group || '', ids: [] });
    map.get(key).ids.push(r.id);
  }
  return [...map.values()].sort((a, b) => ROOMS.indexOf(a.room) - ROOMS.indexOf(b.room) || String(a.group).localeCompare(String(b.group)));
}

function kindName(k) { return t(k === 'briefing' ? 'kindBriefing' : k === 'access' ? 'kindAccess' : 'kindAdmission'); }
function statusName(r) {
  if (r.status === 'pending') return t('stPending');
  if (r.kind === 'access') return t(r.status === 'approved' ? 'stAccessApproved' : 'stAccessDenied');
  return t(r.status === 'approved' ? 'stApproved' : 'stDenied');
}
const ICON = { pending: '◷', approved: '✓', denied: '✕' };
function badge(r) { return `<span class="badge ${esc(r.status)}"><span aria-hidden="true">${ICON[r.status] || ''}</span>${esc(statusName(r))}</span>`; }
function accessName(a) {
  if (a === 'open') return t('accOpen');
  if (a === 'none' || !a) return t('accNone');
  return statusName({ kind: 'access', status: a });
}
const effGrade = (r) => (r.teacherGrade != null ? r.teacherGrade : r.grade);

/* ---------- кто: код и ФИО из списка на этом компьютере ---------- */
const codeOf = (raw) => normalizeCode(tr(raw));
/** Текст: «ФИО (1234-5678)», «1234-5678» или старая запись без кода — как есть. */
function whoText(raw) {
  const c = codeOf(raw);
  if (!c) return tr(raw);
  const n = tr(names.get(c));
  return n ? `${n} (${formatCode(c)})` : formatCode(c);
}
/** HTML: ФИО и код рядом; без ФИО в списке — только код. */
function whoHtml(raw) {
  const c = codeOf(raw);
  if (!c) return E(raw) || '—';
  const n = tr(names.get(c));
  return n ? `${esc(n)} <span class="code">${esc(formatCode(c))}</span>` : `<span class="code">${esc(formatCode(c))}</span>`;
}
/** Для сортировки: ФИО, если известно, иначе код. */
const whoSort = (raw) => { const c = codeOf(raw); return c ? tr(names.get(c)) || '~' + c : tr(raw); };

/* ---------- DOM ---------- */
const $ = (id) => document.getElementById(id);
const main = $('main');

function toast(msg, bad = false) {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast' + (bad ? ' bad' : '');
  el.hidden = false;
  clearTimeout(toast.tm);
  toast.tm = setTimeout(() => { el.hidden = true; }, bad ? 7000 : 3000);
}

function errText(e) {
  const code = e && e.code;
  if (code === 'bad_login') return t('e_bad_login') + (e.attemptsLeft != null ? ' ' + t('e_attempts') + ': ' + e.attemptsLeft + '.' : '');
  if (code === 'locked') {
    const min = e.retryAfter ? Math.ceil(e.retryAfter / 60000) : 15;
    return st.lang === 'en' ? `Too many failed attempts. Try again in ${min} min.` : st.lang === 'kk' ? `Сәтсіз әрекеттер тым көп. ${min} мин кейін қайталаңыз.` : `Слишком много неудачных попыток. Попробуйте через ${min} мин.`;
  }
  // Непредвиденная ошибка сервера: показываем текст — по нему видно, что не так в таблице или скрипте.
  if (code === 'server' && e && e.message) return String(e.message).startsWith('Ошибка сервера') ? e.message : t('e_server') + ': ' + e.message;
  if (S['e_' + code]) return t('e_' + code);
  if (code === 'bad_request' && e && e.message && e.message !== code) return e.message;
  return t('e_server') + (e && e.message ? ': ' + e.message : '');
}

/* ---------- шапка, подвал, тема ---------- */
function applyTheme() {
  const root = document.documentElement;
  if (st.theme === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', st.theme);
  const b = $('themeBtn');
  const label = t(st.theme === 'auto' ? 'themeAuto' : st.theme === 'light' ? 'themeLight' : 'themeDark');
  const icon = st.theme === 'auto'
    ? '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>'
    : st.theme === 'light'
      ? '<circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
      : '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="currentColor"/>';
  b.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
  b.title = label;
  b.setAttribute('aria-label', label);
}

function renderChrome() {
  document.documentElement.lang = st.lang;
  document.title = t('panel') + ' — ' + t('appName');
  $('hEyebrow').innerHTML = `<span>${esc(t('appName'))}</span><span>${esc(t(st.mode === 'login' || st.room === 'organic' ? 'course' : 'course_' + st.room))}</span>`;
  $('hTitle').textContent = t('panel');
  const seg = $('langSeg');
  seg.setAttribute('aria-label', t('langGroup'));
  seg.innerHTML = LANGS.map((l) => `<button class="b sm${l === st.lang ? ' on' : ''}" type="button" data-act="lang" data-v="${l}" aria-pressed="${l === st.lang}" lang="${l}">${LANG_LABEL[l]}</button>`).join('');
  const out = $('logoutBtn');
  out.hidden = st.mode !== 'live';
  out.textContent = st.mode === 'demo' ? t('exitDemo') : t('logout');
  out.dataset.act = 'logout';
  const banner = $('demoBanner');
  banner.hidden = st.mode !== 'demo';
  banner.innerHTML = `<span><b>${esc(t('demoTag'))}</b> ${esc(t('demoBanner'))}</span><button class="b sm" type="button" data-act="logout">${esc(t('exitDemo'))}</button>`;
  const year = new Date().getFullYear();
  $('foot').innerHTML = `<span>© ${esc(tr(CONFIG.AUTHOR_SHORT || CONFIG.AUTHOR))}, ${year}. ${esc(t('rights'))}</span><span>${esc(t('appName'))}, v${esc(VERSION)}</span>${CONFIG.COPYRIGHT_CERT ? `<span class="cert">${esc(tr(CONFIG.COPYRIGHT_CERT))}</span>` : ''}`;
  applyTheme();
}

/* ---------- экраны ---------- */
function viewLogin() {
  const noServer = !CONFIG.BACKEND_URL;
  return `<section class="login">
    <div class="card pad stack">
      <h2>${esc(t('loginTitle'))}</h2>
      <p class="muted small" style="margin:0">${esc(t('loginLead'))}</p>
      ${noServer ? `<div class="note warn">${esc(t('noServer'))}</div>` : ''}
      <form id="loginForm" novalidate>
        <label class="f">${esc(t('login'))}<input type="text" name="login" value="${esc(st.loginName || '')}" autocomplete="username" autocapitalize="none" spellcheck="false" ${noServer ? 'disabled' : ''} required></label>
        <label class="f">${esc(t('password'))}<input type="password" name="password" autocomplete="current-password" ${noServer ? 'disabled' : ''} required></label>
        <div aria-live="polite">${st.loginErr ? `<div class="note bad"><span aria-hidden="true">✕ </span>${esc(st.loginErr)}</div>` : ''}</div>
        <button class="b pri" type="submit" ${noServer || st.loginBusy ? 'disabled' : ''}>${esc(t(st.loginBusy ? 'signingIn' : 'signIn'))}</button>
      </form>
      <div class="or">·</div>
      <button class="b" type="button" data-act="demo">${esc(t('showDemo'))}</button>
      <p class="muted small" style="margin:0">${esc(t('demoLead'))}</p>
    </div>
  </section>`;
}

function tabsBar() {
  const pendIn = (room) => st.requests.filter((r) => r.status === 'pending' && reqRoom(r) === room).length;
  const all = {
    teams: [t('tabTeams'), 0],
    requests: [t('tabRequests'), pendIn(st.room)],
    reports: [t('tabReports'), 0],
    students: [t('tabStudents'), 0],
    live: [t('tabLive'), 0],
    codes: [t('tabCodes'), 0],
    settings: [t('tabSettings'), 0],
  };
  const tabs = ROOM_TABS[st.room].map((id) => [id, ...all[id]]);
  // Сначала — комната (предмет), под ней — её вкладки. У комнаты видно, сколько заявок в ней ждёт.
  const rooms = `<nav class="rooms" aria-label="${esc(t('roomsNav'))}">${ROOMS.map((room) => { const n = pendIn(room); return `<button class="room${st.room === room ? ' on' : ''}" type="button" data-act="pickRoom" data-v="${room}" aria-pressed="${st.room === room}">${esc(roomName(room))}${n ? `<span class="cnt" aria-label="${n} ${esc(t('pendingCount'))}">${n}</span>` : ''}</button>`; }).join('')}</nav>`;
  return rooms + `<nav class="tabs" role="tablist" aria-label="${esc(t('panel'))}">${tabs.map(([id, name, n]) => `<button class="tab" type="button" role="tab" aria-selected="${st.tab === id}" data-act="tab" data-v="${id}">${esc(name)}${n ? `<span class="cnt" aria-label="${n} ${esc(t('pendingCount'))}">${n}</span>` : ''}</button>`).join('')}</nav>`;
}

function topBar(csvKind) {
  return `<div class="bar">
    <span class="upd" aria-live="polite">${st.loading ? esc(t('loading')) : st.lastUpdate ? esc(t('updated')) + ' ' + esc(fmtTime(st.lastUpdate)) : ''}</span>
    <span class="row">
      ${csvKind ? `<button class="b sm" type="button" data-act="csv" data-v="${csvKind}">⇩ ${esc(t('exportCsv'))}</button>` : ''}
      <button class="b sm" type="button" data-act="refresh">⟳ ${esc(t('refresh'))}</button>
    </span>
  </div>`;
}

const groupsOf = (list) => [...new Set(list.map((x) => x.group).filter(Boolean))].sort();
const labsOf = (list) => [...new Set(list.filter((x) => x.kind !== 'access').map((x) => x.lab).filter(Boolean))].sort();
const matchQ = (x) => {
  if (!st.f.q) return true;
  const q = st.f.q.toLowerCase().trim();
  const c = codeOf(x.name);
  const digits = q.replace(/[\s\-]/g, '');
  return whoText(x.name).toLowerCase().includes(q) || (c && /^\d+$/.test(digits) && c.includes(digits));
};

function selectLab(list) {
  return `<label class="f">${esc(t('lab'))}<select data-f="lab"><option value="">${esc(t('allLabs'))}</option>${labsOf(list).map((l) => `<option value="${esc(l)}"${st.f.lab === l ? ' selected' : ''}>${esc(labName(l))}</option>`).join('')}</select></label>`;
}
function searchBox() {
  return `<label class="f">${esc(t('search'))}<input type="search" data-f="q" value="${esc(st.f.q)}" autocomplete="off"></label>`;
}
function chip(k, v, label) {
  return `<button class="chip" type="button" data-act="f" data-k="${k}" data-v="${v}" aria-pressed="${st.f[k] === v}">${esc(label)}</button>`;
}

/* --- заявки --- */
function filteredRequests() {
  return roomReqs().filter((r) => (!st.f.kind || r.kind === st.f.kind) && (!st.f.status || r.status === st.f.status)
    && (!st.f.group || r.group === st.f.group) && (!st.f.lab || r.lab === st.f.lab) && matchQ(r));
}

function viewRequests() {
  const list = filteredRequests();
  const mine = roomReqs();
  const nPend = mine.filter((r) => r.status === 'pending').length;
  const lab = st.room === 'organic' || st.room === 'polymer'; // допуски и инструктаж — в комнатах с лабораторными работами; в «Нано» — только заявки на доступ
  return `${topBar('requests')}
  <div class="chips" role="group">${chip('status', 'pending', t('filterPending') + ' (' + nPend + ')')}${chip('status', '', t('filterAll'))}${chip('status', 'approved', t('stApproved'))}${chip('status', 'denied', t('stDenied'))}</div>
  ${lab ? `<div class="chips" role="group">${chip('kind', '', t('all'))}${chip('kind', 'admission', t('kindAdmission'))}${chip('kind', 'briefing', t('kindBriefing'))}${chip('kind', 'access', t('kindAccess'))}</div>` : ''}
  <div class="filters">${lab ? selectLab(mine) : ''}${searchBox()}</div>
  ${accessWaiting().map((w) => `<div class="card pad waitbar"><div class="grow"><b>${esc(tv('waitTitle', { room: roomName(w.room) }))}</b><div class="small muted">${esc(w.group || '—')} · ${esc(tv('waitCount', { n: w.ids.length }))}</div></div>
    <button class="b good" type="button" data-act="approveMany" data-room="${esc(w.room)}" data-group="${esc(w.group)}"${st.bulkBusy ? ' disabled' : ''}>✓ ${esc(tv('approveAll', { n: w.ids.length }))}</button></div>`).join('')}
  <div class="list">${list.length ? list.map(reqCard).join('') : `<div class="card empty">${esc(t('nothing'))}</div>`}</div>`;
}

function reqCard(r) {
  const isAccess = r.kind === 'access';
  const ok = r.score != null && r.pass != null && Number(r.score) >= Number(r.pass);
  const showDecide = r.status === 'pending' || st.changing.has(r.id);
  const answers = Array.isArray(r.answers) ? r.answers : [];
  const open = st.openAns.has(r.id);
  const autoDenied = r.status === 'denied' && !isAccess && !ok && !tr(r.comment);
  return `<article class="card req${r.status === 'pending' ? ' is-pending' : ''}" aria-label="${esc(whoText(r.name))}">
    <div class="row">${badge(r)}<span class="badge kind">${esc(kindName(r.kind))}</span>${isAccess ? `<span class="small muted">«${esc(roomName(roomOf(r.lab)))}»</span>` : r.lab ? `<span class="small muted">${esc(labName(r.lab))}</span>` : ''}</div>
    <div class="who">${whoHtml(r.name)} <span class="muted grp">${esc(r.group || '—')}</span></div>
    <div class="meta">
      ${isAccess ? '' : `<span>${esc(t('score'))}: <span class="score ${ok ? 'ok' : 'low'}">${esc(r.score)} / ${esc(r.total)}</span> (${esc(t('passMark'))} ${esc(r.pass)}) <span aria-hidden="true">${ok ? '✓' : '✕'}</span> ${esc(ok ? t('atPass') : t('belowPass'))}</span>`}
      ${r.attempt ? `<span>${esc(t('attempt'))} ${esc(r.attempt)}</span>` : ''}
      <span>${esc(t('received'))}: ${esc(fmtDate(r.createdAt))}</span>
      ${r.lang ? `<span>${esc(LANG_LABEL[r.lang] || r.lang)}</span>` : ''}
    </div>
    ${r.status !== 'pending' && tr(r.comment) ? `<div class="cmt">💬 ${E(r.comment)}</div>` : ''}
    ${autoDenied ? `<div class="small muted">${esc(t('autoDenied'))}</div>` : ''}
    ${answers.length ? `<div><button class="b sm link" type="button" data-act="ans" data-id="${esc(r.id)}" aria-expanded="${open}">${esc(open ? t('hideAnswers') : t('answers') + ' (' + answers.length + ')')}</button>
      ${open ? `<ol class="ans">${answers.map((a, i) => `<li class="${a.ok ? 'ok' : 'no'}"><div class="qq">${i + 1}. ${E(a.q)}</div>
        <div><span class="lbl">${esc(t('chosen'))}:</span> ${E(a.chosen) || '—'} <b class="${a.ok ? 'ic-ok' : 'ic-no'}">${a.ok ? '✓ ' + esc(t('right')) : '✕ ' + esc(t('wrong'))}</b></div>
        ${a.ok ? '' : `<div><span class="lbl">${esc(t('correctAns'))}:</span> ${E(a.correct)}</div>`}</li>`).join('')}</ol>` : ''}</div>` : ''}
    ${showDecide ? `<div class="decide">
        <label class="f">${esc(t('comment'))}<textarea data-draft="${esc(r.id)}" rows="2" placeholder="${esc(t('commentPh'))}">${esc(st.drafts[r.id] ?? tr(r.comment) ?? '')}</textarea></label>
        <div class="row">
          <button class="b good" type="button" data-act="decide" data-id="${esc(r.id)}" data-v="approved">✓ ${esc(isAccess ? t('approveAccess') : t('admit'))}</button>
          <button class="b bad" type="button" data-act="decide" data-id="${esc(r.id)}" data-v="denied">✕ ${esc(isAccess ? t('denyAccess') : t('deny'))}</button>
        </div>
      </div>` : `<div class="row small muted"><span>${esc(t('decidedAt'))}: ${esc(fmtDate(r.decidedAt))}</span><button class="b sm link" type="button" data-act="change" data-id="${esc(r.id)}">${esc(t('changeDecision'))}</button></div>`}
  </article>`;
}

/* --- протоколы --- */
/** Протоколы выбранной комнаты (по работе). */
const roomReports = () => st.reports.filter((r) => labRoom(r.lab) === st.room);
function filteredReports() {
  return roomReports().filter((r) => (!st.f.group || r.group === st.f.group) && (!st.f.lab || r.lab === st.f.lab)
    && (!st.f.grade || String(effGrade(r)) === st.f.grade) && matchQ(r));
}

function gnum(g) { return `<span class="gnum g${esc(g)}">${g == null ? '—' : esc(g)}</span>`; }

function viewReports() {
  if (st.report) return viewReport();
  const list = filteredReports();
  return `${topBar('reports')}
  <div class="filters">${selectLab(roomReports())}
    <label class="f">${esc(t('grade'))}<select data-f="grade"><option value="">${esc(t('anyGrade'))}</option>${['5', '4', '3', '2'].map((g) => `<option${st.f.grade === g ? ' selected' : ''}>${g}</option>`).join('')}</select></label>
    ${searchBox()}</div>
  <p class="small muted">${list.length} ${esc(t('reportsCount'))}</p>
  <div class="reps">${list.length ? list.map((r) => `<article class="card rep">
      <div><div class="who">${whoHtml(r.name)} <span class="muted grp">${esc(r.group || '—')}</span></div>
        <div class="meta"><span>${esc(labName(r.lab))}</span><span>${esc(fmtDate(r.finishedAt || r.createdAt))}</span>${r.attempt ? `<span>${esc(t('attempt'))} ${esc(r.attempt)}</span>` : ''}${r.mode === 'exam' ? `<span class="badge exam">${esc(t('modeExam'))}</span>` : ''}${r.teacherGrade != null ? `<span>✎ ${esc(t('changedByTeacher'))}</span>` : ''}</div></div>
      <div class="gbox">${gnum(effGrade(r))}<button class="b sm" type="button" data-act="openRep" data-id="${esc(r.id)}">${esc(t('open'))}</button></div>
    </article>`).join('') : `<div class="card empty">${esc(t('nothing'))}</div>`}</div>`;
}

const SEV = { minor: 'sevMinor', major: 'sevMajor', critical: 'sevCritical', safety: 'sevSafety' };

function resultRows(results) {
  if (!results || typeof results !== 'object') return [];
  const entries = Array.isArray(results) ? results.map((v, i) => [String(i + 1), v]) : Object.entries(results);
  return entries.map(([k, v]) => {
    if (v && typeof v === 'object' && 'value' in v) {
      const val = typeof v.value === 'number' ? fmtNum(v.value, v.digits ?? 2) + (v.unit ? ' ' + tr(v.unit) : '') : tr(v.value);
      return [tr(v.label) || k, val];
    }
    if (typeof v === 'number') return [k, fmtNum(v, Number.isInteger(v) ? 0 : 2)];
    if (v && typeof v === 'object' && !(v.ru || v.kk || v.en)) return [k, JSON.stringify(v)];
    return [k, tr(v)];
  });
}

function viewReport() {
  const head = `<div class="bar no-print"><button class="b sm" type="button" data-act="back">${esc(t('back'))}</button><button class="b sm" type="button" data-act="print">⎙ ${esc(t('print'))}</button></div>`;
  if (!st.reportData) return head + `<div class="card empty">${esc(t('loading'))}</div>`;
  const { report: r, data: d } = st.reportData;
  const g = st.gradeDraft || { grade: '', comment: '' };
  const remarks = Array.isArray(d.remarks) ? d.remarks : [];
  const hints = Array.isArray(d.hints) ? d.hints : [];
  const asg = Array.isArray(d.assignment) ? d.assignment : [];
  const journal = Array.isArray(d.journal) ? d.journal : [];
  const res = resultRows(d.results);
  const full = tr(d.reportText);
  return `${head}
  <article class="card pad doc">
    <div class="eyebrow"><span>${esc(t('tabReports'))}</span><span>${esc(labShort(r.lab))}</span></div>
    <h2>${esc(labName(r.lab))}</h2>
    ${d.truncated ? `<div class="note warn">${esc(t('truncated'))}</div>` : ''}
    <div class="dochead">
      <div><span>${esc(t('student'))}</span>${whoHtml(r.name)}</div>
      <div><span>${esc(t('group'))}</span>${esc(r.group || '—')}</div>
      <div><span>${esc(t('attempt'))}</span>${esc(r.attempt ?? '—')}</div>
      <div><span>${esc(t('langOfWork'))}</span>${esc(LANG_LABEL[r.lang] || r.lang || '—')}, ${esc(r.mode === 'exam' ? t('modeExam') : t('modeTrain'))}</div>
      <div><span>${esc(t('finished'))}</span>${esc(fmtDate(r.finishedAt || r.createdAt))}</div>
    </div>
    <div class="grade">
      <span class="big">${esc(effGrade(r) ?? '—')}</span>
      <div><div class="eyebrow">${esc(r.teacherGrade != null ? t('teacherGrade') : t('autoGrade'))}</div>
        <div>${esc(t('autoGrade'))}: <b>${esc(r.grade ?? '—')}</b>, ${esc(t('penalty'))}: <b class="mono">${esc(fmtPts(r.points ?? 0))}</b></div>
        ${r.teacherGrade != null ? `<div>✎ ${esc(t('changedByTeacher'))}${tr(r.teacherComment) ? ': ' + E(r.teacherComment) : ''}</div>` : ''}</div>
    </div>
    <form class="gradeform" id="gradeForm">
      <label class="f">${esc(t('setGrade'))}<select data-g="grade"><option value="">${esc(t('keepAuto'))} (${esc(r.grade ?? '—')})</option>${[5, 4, 3, 2].map((n) => `<option value="${n}"${String(g.grade) === String(n) ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="f">${esc(t('gradeComment'))}<input type="text" data-g="comment" value="${esc(g.comment)}"></label>
      <button class="b pri" type="submit">${esc(t('save'))}</button>
    </form>

    ${res.length ? `<h3>${esc(t('results'))}</h3><div class="tw"><table class="t"><tbody>${res.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>` : ''}

    <h3>${esc(t('remarks'))}</h3>
    ${remarks.length ? `<div class="tw"><table class="t"><thead><tr><th>${esc(t('step'))}</th><th>${esc(t('severity'))}</th><th>${esc(t('points'))}</th><th>${esc(t('remarks'))}</th></tr></thead><tbody>
      ${remarks.map((m) => `<tr><td>${E(m.step)}</td><td class="sev-${esc(m.severity)}">${m.severity === 'critical' ? '⚠ ' : ''}${esc(t(SEV[m.severity] || 'sevMinor'))}</td><td class="mono">${esc(fmtPts(m.points))}</td><td>${E(m.text)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${esc(t('noRemarks'))}</p>`}

    <h3>${esc(t('hints'))}</h3>
    ${hints.length ? `<ul>${hints.map((h) => `<li>${E(h.step)} — ${esc(t('hintLevel'))} ${esc(h.level)}</li>`).join('')}</ul>` : `<p class="muted">${esc(t('noHints'))}</p>`}

    ${asg.length ? `<h3>${esc(t('assignment'))}</h3><div class="tw"><table class="t"><tbody>${asg.map((a) => `<tr><td>${E(a.task)}</td><td>${E(a.answer) || '—'}</td><td>${a.ok === true ? `<span class="ic-ok">✓ ${esc(t('right'))}</span>` : a.ok === false ? `<span class="ic-no">✕ ${esc(t('wrong'))}</span>` : `<span class="muted">✎ ${esc(t('freeAnswer'))}</span>`}</td></tr>`).join('')}</tbody></table></div>` : ''}

    ${journal.length ? `<h3>${esc(t('journal'))}</h3><ol class="jr">${journal.map((j) => `<li class="${esc(j.kind)}"><time>${E(j.t)}</time><span>${j.kind === 'obs' ? `<b>${esc(t('obs'))}</b> ` : ''}${E(j.text)}</span></li>`).join('')}</ol>` : ''}

    ${full ? `<h3>${esc(t('fullText'))}</h3><pre class="full">${esc(full)}</pre>` : ''}
    <p class="small muted">© ${new Date().getFullYear()}, ${esc(tr(CONFIG.AUTHOR))}. ${esc(t('rights'))}${CONFIG.COPYRIGHT_CERT ? `<br>${esc(tr(CONFIG.COPYRIGHT_CERT))}` : ''}</p>
  </article>`;
}

/* --- студенты --- */
function cellFor(lab, c) {
  if (!c) return '<span class="muted" aria-label="—">–</span>';
  if (c.grade != null) return gnum(c.grade);
  const r = { kind: isBriefId(lab) ? 'briefing' : 'admission', status: c.admission };
  const cls = c.admission === 'approved' ? 'ic-ok' : c.admission === 'pending' ? 'ic-wait' : 'ic-no';
  return c.admission ? `<span class="${cls}" title="${esc(statusName(r))}${c.score != null ? ', ' + esc(c.score) + '/' + esc(c.total) : ''}" aria-label="${esc(statusName(r))}">${ICON[c.admission]}</span>` : '–';
}

/* --- «Сейчас»: кто где --- */
const fill = (str, o) => str.replace(/\{(\w+)\}/g, (_, k) => (o[k] != null ? o[k] : ''));
function fmtDur(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  return m < 60 ? fill(t('durMin'), { n: m }) : fill(t('durH'), { h: Math.floor(m / 60), m: m % 60 });
}
function fmtAgo(ms) {
  const m = Math.round(ms / 60000);
  return m < 1 ? t('agoNow') : m < 60 ? fill(t('agoMin'), { n: m }) : fill(t('agoLong'), { d: fmtDur(ms) });
}
function whereText(a) {
  if (!a) return '';
  if (a.view === 'home') return t('vHome');
  if (a.view === 'lab') return t('vLab');
  if (a.view === 'admission') return isBriefId(a.lab) ? t('vBriefing') : t('vAdmission');
  if (a.view === 'report') return t('vReport');
  return '';
}
function liveRow(e, now) {
  const a = e.act || {};
  const ago = now - e.at;
  const on = ago < LIVE_ACTIVE_MS;
  const lab = a.lab && !/^room-/.test(a.lab) ? `<b>${esc(labShort(a.lab))}</b>` : '';
  let what = '';
  if (a.view === 'exp') {
    const word = isBriefId(a.lab) ? t('stageWord') : a.lab === 'lab-p10' ? t('lessonWord') : t('expWord');
    const exp = `${esc(word)} ${esc(a.exp)}${a.expTitle ? ': ' + E(a.expTitle) : ''}`;
    const step = a.status === 'done' ? `<span class="ic-ok">✓ ${esc(t('vExpDone'))}</span>`
      : a.status === 'failed' ? `<span class="ic-no">⚠ ${esc(t('vExpFailed'))}</span>`
        : a.step ? `${esc(fill(t('stepOf'), { k: a.step, n: a.steps || '?' }))}${a.stepTitle ? ' — «' + E(a.stepTitle) + '»' : ''}${a.stage ? ` <span class="muted">(${E(a.stage)})</span>` : ''}` : '';
    const stuck = a.status === 'active' && e.since && now - e.since >= 60000 ? `, <span class="${now - e.since > 15 * 60000 ? 'ic-wait' : 'muted'}">${esc(fill(t('onStepFor'), { m: fmtDur(now - e.since) }))}</span>` : '';
    const nums = [a.remarks ? `${esc(fill(t('remarksN'), { n: a.remarks }))}${a.penalty ? ' (−' + esc(fmtPts(a.penalty)) + ')' : ''}` : '', a.hints ? esc(fill(t('hintsN2'), { n: a.hints })) : ''].filter(Boolean).join(', ');
    what = `<div>${lab}, ${exp}</div><div>${step}${stuck}</div>${nums ? `<div class="small muted">${nums}</div>` : ''}`;
  } else {
    what = `<div>${lab ? lab + ': ' : ''}${esc(whereText(a))}</div>`;
  }
  return `<li class="live${on ? ' on' : ''}">
    <div class="lh"><span class="dot" aria-hidden="true"></span><b>${whoHtml(e.name)}</b> <span class="small muted">${esc(e.group || '—')}</span><span class="ago small ${on ? '' : 'muted'}">${esc(fmtAgo(ago))}</span></div>
    <div class="lw">${what}</div></li>`;
}
function viewLive() {
  const now = Date.now() - st.actSkew;
  const all = roomActivity().filter((e) => !st.f.group || e.group === st.f.group);
  const list = all.filter((e) => matchQ(e))
    .sort((x, y) => {
      const ox = now - x.at < LIVE_ACTIVE_MS ? 0 : 1, oy = now - y.at < LIVE_ACTIVE_MS ? 0 : 1;
      return ox - oy || (ox === 0 ? String(x.group).localeCompare(y.group) || whoSort(x.name).localeCompare(whoSort(y.name)) : y.at - x.at);
    });
  const active = all.filter((e) => now - e.at < LIVE_ACTIVE_MS).length;
  const head = `<div class="bar"><span class="upd" aria-live="polite">${st.actAt ? esc(t('updated')) + ' ' + esc(fmtTime(st.actAt)) : esc(t('loading'))}</span>
    <span class="row"><button class="b sm" type="button" data-act="refresh">⟳ ${esc(t('refresh'))}</button></span></div>`;
  if (st.actErr === 'old') return `${head}<p class="card note">${esc(t('liveOld'))}</p>`;
  if (st.activity == null) return `${head}<p class="muted">${esc(t('loading'))}</p>`;
  return `${head}
  <p class="muted small">${esc(t('liveHint'))}</p>
  <p><b>${esc(fill(t('liveCount'), { a: active, b: all.length }))}</b></p>
  <div class="filters">${searchBox()}</div>
  ${list.length ? `<ul class="lives">${list.map((e) => liveRow(e, now)).join('')}</ul>` : `<p class="card muted">${esc(t('liveEmpty'))}</p>`}`;
}

async function loadActivity(silent = false) {
  if (!client) return;
  try {
    const res = await client.call('listActivity');
    st.activity = res.activity || [];
    st.actSkew = res.now ? Date.now() - res.now : 0;
    st.actErr = '';
    st.actAt = Date.now();
  } catch (e) {
    if (handleAuth(e)) return;
    if (e && e.code === 'bad_action') { st.actErr = 'old'; st.activity = []; }
    else if (!silent) toast(errText(e), true);
  }
  if (st.tab === 'live') softRender();
}

function filteredStudents() {
  return roomStudents().filter((s) => (!st.f.group || s.group === st.f.group) && matchQ(s))
    .sort((a, b) => String(a.group).localeCompare(String(b.group)) || whoSort(a.name).localeCompare(whoSort(b.name)));
}

function viewStudents() {
  const list = filteredStudents();
  const showAccess = st.studentsAccess === 'approved' && st.room === 'organic'; // столбец доступа — доступ в лабораторию органики
  return `${topBar('students')}
  <div class="filters">${searchBox()}</div>
  ${list.length ? `<div class="card tw"><table class="mx"><thead><tr><th class="nm" scope="col">${esc(t('student'))}</th>${showAccess ? `<th scope="col">${esc(t('access'))}</th>` : ''}${roomLabs().map((l) => `<th scope="col" title="${esc(tr(l.title))}">${esc(labShort(l.id))}</th>`).join('')}</tr></thead>
    <tbody>${list.map((s) => `<tr><td class="nm"><b>${whoHtml(s.name)}</b><br><span class="small muted">${esc(s.group || '—')}</span></td>${showAccess ? `<td><span class="${s.access === 'approved' ? 'ic-ok' : s.access === 'pending' ? 'ic-wait' : 'ic-no'}" title="${esc(accessName(s.access))}">${s.access === 'approved' ? '✓' : s.access === 'pending' ? '◷' : s.access === 'denied' ? '✕' : '–'}</span></td>` : ''}${roomLabs().map((l) => `<td>${cellFor(l.id, s.labs && s.labs[l.id])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="legend"><b>${esc(t('legend'))}:</b><span><span class="gnum" style="font-size:14px">5</span> ${esc(t('grade'))}</span><span class="ic-ok">✓</span> ${esc(t('stApproved'))}<span class="ic-wait">◷</span> ${esc(t('stPending'))}<span class="ic-no">✕</span> ${esc(t('stDenied'))}<span>· —</span></div>`
    : `<div class="card empty">${esc(t('noStudents'))}</div>`}`;
}

/* --- коды студентов и список ФИО на этом компьютере --- */
/** Все известные коды: с сервера и из списка ФИО (если код есть только в списке). */
function codeRows() {
  const all = names.all();
  const rows = (st.codes || []).map((c) => ({ ...c, name: all[c.code] || '' }));
  const known = new Set(rows.map((r) => r.code));
  for (const [code, name] of Object.entries(all)) if (!known.has(code)) rows.push({ code, name, group: '', createdAt: null, usedAt: null });
  return rows;
}
function filteredCodes() {
  return codeRows().filter((c) => (!st.f.cgroup || c.group === st.f.cgroup) && (!st.f.cnew || st.fresh.has(c.code)) && matchQ({ name: c.code }))
    .sort((a, b) => String(a.group).localeCompare(String(b.group)) || (a.createdAt || 0) - (b.createdAt || 0) || a.code.localeCompare(b.code));
}

function viewCodes() {
  if (st.slips) return viewSlips();
  const head = topBar('');
  if (st.codesErr === 'old') return `${head}<div class="note warn">${esc(t('codesOld'))}</div>`;
  if (st.codes == null) return `${head}<div class="card empty">${esc(t('loading'))}</div>`;
  const rows = codeRows();
  const list = filteredCodes();
  const groups = [...new Set([...rows.map((c) => c.group), ...st.students.map((x) => x.group)].filter(Boolean))].sort();
  const withName = rows.filter((c) => tr(c.name)).length;
  const legacy = st.codesLegacy > 0 ? `<section class="card pad legacy">
      <h2>${esc(fill(t('legacyTitle'), { n: st.codesLegacy }))}</h2>
      <p>${esc(t('legacyText'))}</p>
      ${st.migrate === 'ask' ? `<p class="note warn" role="alert">${esc(t('migrateAsk'))}</p>
        <div class="row"><button class="b bad" type="button" data-act="migrateYes">${esc(t('migrateYes'))}</button><button class="b" type="button" data-act="migrateNo">${esc(t('cancel'))}</button></div>`
      : `<button class="b pri" type="button" data-act="migrate"${st.migrate === 'busy' ? ' disabled' : ''}>${esc(t(st.migrate === 'busy' ? 'migrating' : 'migrate'))}</button>`}
    </section>` : '';
  return `${head}
  <p class="small muted">${esc(t('codesLead'))}</p>
  ${legacy}
  <div class="sets">
    <section class="card pad">
      <h2>${esc(t('newCodes'))}</h2>
      <form id="codesForm" class="codesform" novalidate>
        <label class="f">${esc(t('group'))}<input type="text" name="group" list="codeGroups" value="${esc(st.newCode.group)}" maxlength="60" autocomplete="off" required></label>
        <label class="f">${esc(t('codesCount'))}<input type="number" name="count" min="1" max="200" step="1" inputmode="numeric" value="${esc(st.newCode.count)}" required></label>
        <button class="b pri" type="submit"${st.codesBusy ? ' disabled' : ''}>${esc(t('createCodes'))}</button>
        <datalist id="codeGroups">${groups.map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
      </form>
      <p class="small muted">${esc(t('codesRandom'))}</p>
    </section>
    <section class="card pad">
      <h2>${esc(t('localList'))}</h2>
      <p class="small muted" style="margin-top:0">${esc(t('localListNote'))}</p>
      <p class="small"><b>${esc(fill(t('localCount'), { n: withName, m: rows.length }))}</b></p>
      <div class="row">
        <button class="b sm" type="button" data-act="csv" data-v="names"${rows.length ? '' : ' disabled'}>⇩ ${esc(t('dlNames'))}</button>
        <label class="b sm filebtn">⇧ ${esc(t('ulNames'))}<input type="file" id="namesFile" accept=".csv,.tsv,.txt,text/csv,text/plain"></label>
        <button class="b sm" type="button" data-act="slips"${list.length ? '' : ' disabled'}>⎙ ${esc(t('printSlips'))} (${list.length})</button>
      </div>
      ${st.clearAsk ? `<p class="note warn" role="alert">${esc(t('clearAsk'))}</p><div class="row"><button class="b bad sm" type="button" data-act="clearYes">${esc(t('clearNames'))}</button><button class="b sm" type="button" data-act="clearNo">${esc(t('cancel'))}</button></div>`
      : withName ? `<button class="b sm link" type="button" data-act="clearAsk">${esc(t('clearNames'))}</button>` : ''}
    </section>
  </div>
  <div class="filters">
    <label class="f">${esc(t('group'))}<select data-f="cgroup"><option value="">${esc(t('allGroups'))}</option>${groups.map((g) => `<option${st.f.cgroup === g ? ' selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
    ${searchBox()}
  </div>
  ${st.fresh.size ? `<div class="chips" role="group">${chip('cnew', '', t('all'))}${chip('cnew', '1', t('onlyNew') + ' (' + st.fresh.size + ')')}</div>` : ''}
  ${list.length ? `<div class="codes">${list.map(codeRow).join('')}</div>` : `<div class="card empty">${esc(rows.length ? t('nothing') : t('noCodes'))}</div>`}`;
}

function codeRow(c) {
  const used = c.usedAt ? `${esc(t('codeUsed'))}: ${esc(fmtDate(c.usedAt))}` : `<span class="ic-wait">${esc(t('unused'))}</span>`;
  const onServer = (st.codes || []).some((x) => x.code === c.code);
  const del = !onServer || c.usedAt ? ''
    : st.delAsk === c.code
      ? `<button class="b sm bad" type="button" data-act="delYes" data-id="${esc(c.code)}">${esc(t('delAsk'))}</button>`
      : `<button class="b sm" type="button" data-act="delCode" data-id="${esc(c.code)}">${esc(t('delCode'))}</button>`;
  return `<div class="coderow${st.fresh.has(c.code) ? ' fresh' : ''}">
    <span class="code big">${esc(formatCode(c.code))}</span>
    <input type="text" data-nm="${esc(c.code)}" value="${esc(tr(c.name))}" placeholder="${esc(t('namePh'))}" aria-label="${esc(t('fullName'))}, ${esc(formatCode(c.code))}" autocomplete="off" spellcheck="false" maxlength="120">
    <span class="cm"><span>${esc(c.group || '—')}</span><span>${used}</span>${del}</span>
  </div>`;
}

/** Адрес сайта студента (панель лежит в teacher/). */
function siteAddress() {
  try { const u = new URL('../', location.href); return (u.host + u.pathname).replace(/\/$/, ''); } catch (e) { return ''; }
}

function viewSlips() {
  const list = filteredCodes();
  const site = siteAddress();
  return `<div class="bar no-print"><button class="b sm" type="button" data-act="slipsBack">${esc(t('back'))}</button>
    <span class="small muted">${esc(fill(t('slipsCount'), { n: list.length }))}</span>
    <button class="b sm pri" type="button" data-act="print">⎙ ${esc(t('print'))}</button></div>
  <div class="slips">${list.map((c) => `<div class="slip">
      <div class="eyebrow">${esc(t('appName'))}</div>
      <div class="snm">${tr(c.name) ? esc(tr(c.name)) : '&nbsp;'}</div>
      <div class="small">${esc(t('group'))}: ${esc(c.group || '—')}</div>
      <div class="small muted">${esc(t('studentCode'))}</div>
      <div class="scode">${esc(formatCode(c.code))}</div>
      <div class="small">${esc(t('slipLead'))}</div>
      ${site ? `<div class="small mono">${esc(t('slipSite'))}: ${esc(site)}</div>` : ''}
    </div>`).join('')}</div>`;
}

async function loadCodes(silent = false) {
  if (!client) return;
  try {
    const res = await client.call('listCodes');
    st.codes = (res.codes || []).map((c) => ({ ...c, code: normalizeCode(c.code) || String(c.code) }));
    st.codesLegacy = Number(res.legacy) || 0;
    st.codesErr = '';
  } catch (e) {
    if (handleAuth(e)) return;
    if (e && e.code === 'bad_action') { st.codesErr = 'old'; st.codes = []; st.codesLegacy = 0; }
    else if (!silent) toast(errText(e), true);
  }
  if (st.tab === 'codes' || st.codesLegacy) softRender();
}

async function createCodes(form) {
  const group = form.group.value.replace(/\s+/g, ' ').trim();
  const count = Math.floor(Number(form.count.value));
  st.newCode = { group, count: form.count.value };
  if (!group) { toast(t('needGroup'), true); form.group.focus(); return; }
  if (!(count >= 1 && count <= 200)) { toast(t('needCount'), true); form.count.focus(); return; }
  st.codesBusy = true; render();
  try {
    const res = await client.call('createCodes', { group, count });
    const made = (res.codes || []).map((c) => ({ ...c, code: normalizeCode(c.code) || String(c.code) }));
    st.codes = [...(st.codes || []), ...made];
    st.fresh = new Set([...st.fresh, ...made.map((c) => c.code)]);
    Object.assign(st.f, { cgroup: group, cnew: '1', q: '' });
    toast('✓ ' + fill(t('codesMade'), { n: made.length }));
  } catch (e) {
    if (handleAuth(e)) return;
    toast(errText(e), true);
  } finally {
    st.codesBusy = false;
  }
  render();
  loadCodes(true);
}

async function deleteCode(code) {
  st.delAsk = '';
  try {
    await client.call('deleteCode', { code });
    st.codes = (st.codes || []).filter((c) => c.code !== code);
    st.fresh.delete(code);
    names.remove(code);
    toast('✓ ' + t('saved'));
  } catch (e) {
    if (handleAuth(e)) return;
    toast(errText(e), true);
  }
  render();
  loadCodes(true);
}

/**
 * Замена ФИО кодами на сервере, в два шага. Сначала план: список «код — ФИО» приходит сюда, сохраняется
 * в этом браузере и скачивается файлом — и только потом сервер меняет таблицу по этому плану.
 * Так список не потеряется, даже если ответ на второй шаг не дойдёт.
 */
async function migrate() {
  st.migrate = 'busy'; render();
  const day = new Date().toISOString().slice(0, 10);
  const save = (list) => {
    const map = (list || []).map((m) => ({ code: normalizeCode(m.code), name: m.name, group: m.group || '' })).filter((m) => m.code);
    names.merge(map.map((m) => [m.code, m.name]));
    return map;
  };
  const fileOf = (map) => namesCsv(map.map((m) => ({ ...m, createdAt: Date.now(), usedAt: Date.now() })), t, tr);
  let planned = [];
  try {
    const dry = await client.call('migrateToCodes', { dry: true }, { timeout: 120000 });
    planned = save(dry.mapping);
    if (!planned.length) { st.migrate = ''; await loadCodes(true); render(); return; }
    download(`vlab-names-${day}.csv`, fileOf(planned));
    const res = await client.call('migrateToCodes', dry.plan ? { plan: dry.plan } : {}, { timeout: 330000 });
    const done = save(res.mapping);
    const known = new Set(planned.map((m) => m.code));
    if (done.some((m) => !known.has(m.code))) download(`vlab-names-${day}-2.csv`, fileOf(done)); // кто-то добавился между шагами
    st.migrate = '';
    toast('✓ ' + fill(t('migrDone'), { n: done.length }));
    await loadCodes(true);
    loadAll(true);
  } catch (e) {
    st.migrate = '';
    if (handleAuth(e)) return;
    if (planned.length && (e.code === 'timeout' || e.code === 'network')) {
      toast(t('migrSlow'), true); // список уже здесь и в файле; сервер, скорее всего, ещё заменяет
      setTimeout(() => loadCodes(true), 60000);
    } else toast(errText(e), true);
  }
  render();
}

async function importNames(file) {
  if (!file) return;
  try {
    const text = await file.text(); // файл читается здесь, в браузере; никуда не отправляется
    const pairs = namesFromTable(text);
    if (!pairs.length) { toast(t('namesNone'), true); return; }
    names.merge(pairs);
    toast('✓ ' + fill(t('namesLoaded'), { n: pairs.length }));
  } catch (e) {
    toast(t('namesNone'), true);
  }
  render();
}

/* --- настройки --- */
function viewSettings() {
  const d = st.draft;
  if (!d) return topBar('') + `<div class="card empty">${esc(t('loading'))}</div>`;
  const tgl = (lab, k, label) => {
    const on = Boolean(d.labs[lab] && d.labs[lab][k]);
    return `<label class="tgl${on ? ' on' : ''}"><input type="checkbox" data-lab="${esc(lab)}" data-k="${k}"${on ? ' checked' : ''}>${esc(label)}</label>`;
  };
  const ids = [...new Set([...labs.map((l) => l.id), ...Object.keys(d.labs || {})])];
  return `${topBar('')}
  <div class="sets">
    <section class="card pad">
      <h2>${esc(t('siteAccess'))}</h2>
      <div class="labset">${(d.rooms ? ROOMS : ['organic']).map((room) => { const mode = d.rooms ? d.rooms[room] : d.access; return `<div class="labrow"><div class="nm">${esc(roomName(room))}</div>
        <div class="seg" role="group" aria-label="${esc(roomName(room))}">
          <button class="b${mode !== 'approved' ? ' on' : ''}" type="button" data-act="room" data-room="${room}" data-v="all" aria-pressed="${mode !== 'approved'}">${esc(t('accessAll'))}</button>
          <button class="b${mode === 'approved' ? ' on' : ''}" type="button" data-act="room" data-room="${room}" data-v="approved" aria-pressed="${mode === 'approved'}">${esc(t('accessApproved'))}</button>
        </div></div>`; }).join('')}</div>
      <p class="small muted">${esc(t('accessNote'))}</p>
      ${d.rooms ? `<h3 style="margin:18px 0 4px">${esc(t('grantTitle'))}</h3>
      <p class="small muted" style="margin-top:0">${esc(t('grantNote'))}</p>
      ${grantGroups().length ? `<div class="filters" style="align-items:end;margin-bottom:0">
        <label class="f">${esc(t('roomWord'))}<select data-f="groom">${ROOMS.map((room) => `<option value="${room}"${(st.f.groom || 'nano') === room ? ' selected' : ''}>${esc(roomName(room))}</option>`).join('')}</select></label>
        <label class="f">${esc(t('group'))}<select data-f="ggroup"><option value="">${esc(t('chooseGroup'))}</option>${grantGroups().map((g) => `<option${st.f.ggroup === g ? ' selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
        <button class="b" type="button" data-act="grant"${st.f.ggroup && !st.bulkBusy ? '' : ' disabled'}>✓ ${esc(t('grantBtn'))}</button>
      </div>` : `<p class="small muted">${esc(t('grantNoGroups'))}</p>`}` : `<p class="small muted">${esc(t('roomsOld'))}</p>`}
    </section>
    <section class="card pad">
      <h2>${esc(t('labSettings'))}</h2>
      <p class="small muted" style="margin-top:0">${esc(t('labSettingsNote'))}</p>
      <div class="labset">${ids.map((id) => `<div class="labrow"><div class="nm">${esc(labShort(id))}<small>${esc(labOf(id) ? tr(labOf(id).title) : id)}</small></div>
        <div class="tgls">${tgl(id, 'open', t('sOpen'))}${tgl(id, 'hints', t('sHints'))}${tgl(id, 'autoAdmit', t('sAuto'))}</div></div>`).join('')}</div>
    </section>
    <section class="card pad">
      <h2>${esc(t('notify'))}</h2>
      <div class="radio" role="radiogroup" aria-label="${esc(t('notify'))}">
        ${[['off', 'notifyOff'], ['each', 'notifyEach'], ['daily', 'notifyDaily']].map(([v, k]) => `<label><input type="radio" name="notifyMode" value="${v}" data-s="notifyMode"${d.notifyMode === v ? ' checked' : ''}>${esc(t(k))}</label>`).join('')}
      </div>
      <label class="f" style="margin-top:10px">${esc(t('notifyEmail'))}<input type="email" data-s="notifyEmail" value="${esc(d.notifyEmail || '')}" autocomplete="email" inputmode="email"></label>
      <p class="small muted">${esc(t('notifyNote'))}</p>
      <p class="small muted">${esc(t('server'))}: <span class="mono">${esc(st.mode === 'demo' ? t('demoServer') : shortUrl(CONFIG.BACKEND_URL))}</span></p>
    </section>
    <div class="savebar"><span class="small ${st.dirty ? '' : 'muted'} grow">${st.dirty ? '● ' + esc(t('unsaved')) : ''}</span><button class="b pri" type="button" data-act="saveSettings"${st.dirty ? '' : ' disabled'}>${esc(t('saveSettings'))}</button></div>
  </div>`;
}

/** Группы, для которых выданы коды (для «Одобрить группу заранее»). */
const grantGroups = () => [...new Set((st.codes || []).map((c) => c.group).filter(Boolean))].sort();

/* ---------- комната «Нанотехнология»: команды ---------- */
function viewNano() {
  const head = topBar('');
  if (st.nanoErr === 'old') return `${head}<div class="note warn">${esc(t('nvOld'))}</div>`;
  if (st.nanoErr) return `${head}<div class="note bad" role="alert">${esc(st.nanoErr)}</div>`;
  if (!st.nano) return `${head}<div class="card empty">${esc(t('loading'))}</div>`;
  return head + nanoView({
    data: st.f.group ? { ...st.nano, groups: (st.nano.groups || []).filter((g) => g.group === st.f.group) } : st.nano, // выбранная кнопкой группа
    now: Date.now() - st.nanoSkew, lang: st.lang, t, tv, esc, tr,
    who: (code) => whoHtml(code), ago: fmtAgo, time: (ms) => new Date(ms).toLocaleTimeString(LOCALE[st.lang], { hour: '2-digit', minute: '2-digit' }),
    open: st.nanoOpen, ask: st.nanoAsk, drafts: st.nanoDrafts, busy: st.nanoBusy, week: st.nanoWeek, lot: st.nanoLot,
    old: !(st.nano.groups || []).every((g) => g.cfg), // сервер до 1.4.2 настроек группы не отдаёт
  });
}

async function loadNano(silent = false) {
  if (!client) return;
  if (!silent) { st.loading = true; softRender(); }
  try {
    const res = await client.call('nanoOverview');
    st.nano = res;
    st.nanoSkew = res.now ? Date.now() - res.now : 0; // часы компьютера могут отличаться от часов сервера
    st.nanoErr = '';
    st.nanoAt = Date.now();
    st.lastUpdate = Date.now();
  } catch (e) {
    if (handleAuth(e)) return;
    st.nanoErr = e && e.code === 'bad_action' ? 'old' : errText(e);
  }
  st.loading = false;
  if (st.tab === 'teams') softRender();
}

/** Действие преподавателя в комнате (открыть занятие, перевести студента…) и свежий обзор. */
async function nanoDo(action, data, okText) {
  if (st.nanoBusy) return;
  st.nanoBusy = true;
  try {
    await client.call(action, data);
    if (okText) toast('✓ ' + okText);
  } catch (e) {
    if (handleAuth(e)) { st.nanoBusy = false; return; }
    toast(e && e.code === 'bad_action' ? t('nvOld') : errText(e), true);
  }
  st.nanoBusy = false;
  st.nanoAsk = '';
  await loadNano(true);
  render();
}

function shortUrl(u) {
  if (!u) return '—';
  return u.length > 48 ? u.slice(0, 30) + '…' + u.slice(-12) : u;
}

/* ---------- отрисовка ---------- */
function render() {
  renderChrome();
  document.body.classList.toggle('printslips', st.tab === 'codes' && st.slips);
  if (st.mode === 'login') {
    main.innerHTML = viewLogin();
    return;
  }
  if (!ROOM_TABS[st.room].includes(st.tab)) st.tab = ROOM_TABS[st.room][0];
  const body = st.tab === 'requests' ? viewRequests() : st.tab === 'reports' ? viewReports() : st.tab === 'students' ? viewStudents()
    : st.tab === 'live' ? viewLive() : st.tab === 'teams' ? viewNano() : st.tab === 'codes' ? viewCodes() : viewSettings();
  const legacy = st.codesLegacy > 0 && st.tab !== 'codes'
    ? `<div class="note warn row no-print"><span class="grow">${esc(fill(t('legacyBanner'), { n: st.codesLegacy }))}</span><button class="b sm" type="button" data-act="tab" data-v="codes">${esc(t('tabCodes'))}</button></div>` : '';
  const grp = GROUP_TABS.includes(st.tab) && !st.report && !st.slips ? groupBar() : '';
  main.innerHTML = tabsBar() + grp + legacy + `<section role="tabpanel">${body}</section>`;
}

/** Перерисовать, не мешая вводу: если курсор в поле — дождаться, пока его покинут. */
function softRender() {
  const a = document.activeElement;
  if (a && main.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) {
    if (!st.deferRender) {
      st.deferRender = true;
      a.addEventListener('blur', () => { st.deferRender = false; setTimeout(render, 0); }, { once: true });
    }
    return;
  }
  render();
}

/* ---------- данные ---------- */
async function loadAll(silent = false) {
  if (!client) return;
  if (!silent) { st.loading = true; softRender(); }
  try {
    const [rq, rp, sd, se] = await Promise.all([
      client.call('listRequests'), client.call('listReports'), client.call('listStudents'), client.call('getSettings'),
    ]);
    st.requests = rq.requests || [];
    st.reports = rp.reports || [];
    st.students = sd.students || [];
    st.studentsAccess = sd.access || se.access || 'all';
    st.settings = { access: se.access || 'all', rooms: se.rooms || null, notifyMode: se.notifyMode || 'off', notifyEmail: se.notifyEmail || '', labs: se.labs || {} };
    if (!st.dirty) st.draft = JSON.parse(JSON.stringify(st.settings));
    st.lastUpdate = Date.now();
  } catch (e) {
    if (handleAuth(e)) return;
    toast(errText(e), true);
  } finally {
    st.loading = false;
  }
  softRender();
  loadCodes(true);
  if (st.room === 'nano') loadNano(true);
}

function handleAuth(e) {
  if (e && e.code === 'auth' && st.mode === 'live') {
    logout();
    st.loginErr = t('e_auth');
    render();
    return true;
  }
  return false;
}

async function doLogin(form) {
  const login = form.login.value.trim();
  st.loginName = login;
  const password = form.password.value;
  if (!login || !password) { st.loginErr = t('needLogin'); render(); return; }
  st.loginBusy = true; st.loginErr = ''; render();
  const c = createServerClient(CONFIG.BACKEND_URL, () => st.token);
  try {
    const res = await c.call('login', { login, password });
    st.token = res.token;
    ss.set(KEY.token, { token: res.token, exp: res.expiresAt || Date.now() + 12 * 3600 * 1000 });
    client = c;
    names = createNames();
    st.mode = 'live';
    st.loginBusy = false;
    st.tab = 'requests';
    render();
    main.focus();
    loadAll();
  } catch (e) {
    st.loginBusy = false;
    st.loginErr = errText(e);
    render();
    const f = document.querySelector('#loginForm input[name=password]');
    if (f) f.focus();
  }
}

function startDemo() {
  client = createDemoClient();
  names = createNames({ persist: false, seed: DEMO_NAMES }); // демо не трогает настоящий список
  st.mode = 'demo';
  st.tab = 'requests';
  st.f = { kind: '', status: 'pending', group: '', lab: '', grade: '', q: '', cgroup: '', cnew: '' };
  st.dirty = false; st.draft = null; st.report = null;
  render();
  main.focus();
  loadAll();
}

function logout() {
  ss.del(KEY.token);
  client = null;
  Object.assign(st, { mode: 'login', token: '', requests: [], reports: [], students: [], settings: null, draft: null, dirty: false, report: null, reportData: null, loginErr: '', drafts: {},
    codes: null, codesLegacy: 0, codesErr: '', migrate: '', delAsk: '', clearAsk: false, slips: false, activity: null });
  st.openAns.clear(); st.changing.clear(); st.fresh.clear();
  names = createNames();
  try { const u = new URL(location.href); if (u.searchParams.has('demo')) { u.searchParams.delete('demo'); history.replaceState(null, '', u); } } catch (e) { /* нет URL */ }
}

async function decide(id, status) {
  const r = st.requests.find((x) => x.id === id);
  if (!r) return;
  const comment = (st.drafts[id] ?? tr(r.comment) ?? '').trim();
  try {
    const res = await client.call('decide', { id, status, comment });
    Object.assign(r, { status, comment, decidedAt: res.decidedAt || Date.now() });
    st.changing.delete(id);
    delete st.drafts[id];
    toast('✓ ' + t('saved') + ': ' + whoText(r.name) + ' — ' + statusName(r));
    render();
    loadAll(true);
  } catch (e) {
    if (!handleAuth(e)) toast(errText(e), true);
  }
}

async function openReport(id) {
  st.report = id; st.reportData = null; st.gradeDraft = null;
  render();
  window.scrollTo(0, 0);
  try {
    const res = await client.call('getReport', { id });
    st.reportData = { report: res.report, data: res.data || {} };
    st.gradeDraft = { grade: res.report.teacherGrade ?? '', comment: tr(res.report.teacherComment) || '' };
  } catch (e) {
    if (handleAuth(e)) return;
    toast(errText(e), true);
    st.report = null;
  }
  render();
}

async function saveGrade() {
  const r = st.reportData && st.reportData.report;
  if (!r) return;
  const g = st.gradeDraft || { grade: '', comment: '' };
  try {
    const res = await client.call('setGrade', { id: r.id, grade: g.grade === '' ? null : Number(g.grade), comment: g.comment });
    r.teacherGrade = res.teacherGrade ?? null;
    r.teacherComment = r.teacherGrade == null ? '' : g.comment;
    const inList = st.reports.find((x) => x.id === r.id);
    if (inList) Object.assign(inList, { teacherGrade: r.teacherGrade, teacherComment: r.teacherComment, gradedAt: res.gradedAt });
    toast('✓ ' + t('saved'));
    render();
    loadAll(true);
  } catch (e) {
    if (!handleAuth(e)) toast(errText(e), true);
  }
}

/** Одобрить всех, кто ждёт доступа в комнату (из одной группы), одним действием. */
async function approveMany(room, group) {
  const w = accessWaiting().find((x) => x.room === room && x.group === group);
  if (!w || st.bulkBusy) return;
  st.bulkBusy = true; render();
  let done = [];
  try {
    try {
      done = (await client.call('decideMany', { ids: w.ids, status: 'approved' })).ids || [];
    } catch (e) {
      if (!e || e.code !== 'bad_action') throw e;
      for (const id of w.ids) { await client.call('decide', { id, status: 'approved', comment: '' }); done.push(id); } // сервер прежней версии — по одной
    }
    const now = Date.now();
    for (const r of st.requests) if (done.includes(r.id)) Object.assign(r, { status: 'approved', decidedAt: now });
    toast('✓ ' + tv('approvedN', { n: done.length }) + ' · «' + roomName(room) + '»' + (group ? ' · ' + group : ''));
  } catch (e) {
    if (!handleAuth(e)) toast(errText(e), true);
  }
  st.bulkBusy = false;
  render();
  loadAll(true);
}

/** Одобрить доступ в комнату всей группе заранее. */
async function grantGroup() {
  const room = st.f.groom || 'nano';
  const group = st.f.ggroup;
  if (!group || st.bulkBusy) return;
  st.bulkBusy = true; render();
  try {
    const res = await client.call('grantRoom', { room, group });
    toast('✓ «' + roomName(room) + '» · ' + group + '. ' + tv('grantDone', { n: res.granted || 0, a: res.already || 0, d: res.denied || 0 }));
  } catch (e) {
    if (!handleAuth(e)) toast(errText(e), true);
  }
  st.bulkBusy = false;
  render();
  loadAll(true);
}

async function saveSettings() {
  try {
    const res = await client.call('setSettings', st.draft);
    st.settings = { access: res.access, rooms: res.rooms || null, notifyMode: res.notifyMode, notifyEmail: res.notifyEmail, labs: res.labs };
    st.draft = JSON.parse(JSON.stringify(st.settings));
    st.dirty = false;
    toast('✓ ' + t('saved') + (res.warning ? '. ' + res.warning : ''));
    render();
    loadAll(true);
  } catch (e) {
    if (!handleAuth(e)) toast(errText(e), true);
  }
}

function download(name, text) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/** CSV собирается здесь, в браузере: ФИО из списка на этом компьютере попадают только в скачанный файл. */
function exportCsv(kind) {
  const f = { t, tr, lang: st.lang, labName: (id) => (/^room-/.test(String(id)) ? roomName(roomOf(id)) : labName(id)), labShort, kindName, statusName, accessName, roomName: (r) => roomName(roomOf(r.lab)) };
  const day = new Date().toISOString().slice(0, 10);
  const named = (list) => list.map((x) => ({ ...x, name: whoText(x.name) }));
  if (kind === 'requests') download(`vlab-requests-${day}.csv`, requestsCsv(named(filteredRequests()), f));
  else if (kind === 'reports') download(`vlab-reports-${day}.csv`, reportsCsv(named(filteredReports()), f));
  else if (kind === 'students') download(`vlab-students-${day}.csv`, studentsCsv(named(filteredStudents()), roomLabs(), f));
  else if (kind === 'names') download(`vlab-names-${day}.csv`, namesCsv(codeRows(), t, tr));
}

/* ---------- события ---------- */
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const v = el.dataset.v;
  const id = el.dataset.id;
  switch (act) {
    case 'lang':
      st.lang = v; ls.set(KEY.lang, v); render(); break;
    case 'logout':
      logout(); render(); break;
    case 'demo':
      startDemo(); break;
    case 'tab':
      st.tab = v; st.report = null; st.slips = false; render(); if (v === 'live') loadActivity(); if (v === 'codes') loadCodes(); if (v === 'teams') loadNano(!!st.nano); break;
    case 'pickRoom':
      st.room = v; ls.set(KEY.room, v); st.tab = ROOM_TABS[v][0]; st.report = null; st.slips = false;
      st.f.kind = ''; st.f.group = ''; st.f.lab = ''; st.f.q = '';
      render(); if (st.tab === 'teams') loadNano(!!st.nano); break;
    case 'refresh':
      if (st.tab === 'live') loadActivity(); else if (st.tab === 'teams') loadNano(); else if (st.tab === 'codes') { loadCodes(); loadAll(true); } else loadAll(); break;
    case 'nanoLesson':
      nanoDo('nanoConfig', { group: el.dataset.grp, lesson: v, on: el.dataset.on === '1' }, el.dataset.grp + ' · ' + tv(el.dataset.on === '1' ? 'nvLessonOn' : 'nvLessonOff', { n: v.slice(-1) })); break;
    case 'nanoWeek':
      st.nanoWeek = NANO_WEEKS.includes(v) ? v : st.nanoWeek; ls.set(KEY.nanoWeek, st.nanoWeek); st.nanoAsk = ''; render(); break;
    case 'nanoLot': { // жребий: в каждой команде группы — один случайный участник
      const g = ((st.nano && st.nano.groups) || []).find((y) => y.group === el.dataset.grp);
      if (!g) break;
      const pick = {};
      g.teams.forEach((tm) => { if (tm.members.length) pick[tm.team] = tm.members[Math.floor(Math.random() * tm.members.length)]; });
      st.nanoLot = { ...st.nanoLot, [g.group]: pick }; ss.set(KEY.nanoLot, st.nanoLot); render(); break;
    }
    case 'nanoLotClear': {
      const rest = { ...st.nanoLot }; delete rest[el.dataset.grp];
      st.nanoLot = rest; ss.set(KEY.nanoLot, st.nanoLot); render(); break;
    }
    case 'nanoTeamOpen': // занятия недели — только отмеченным командам (или всем, если не отмечена ни одна)
      nanoDo('nanoConfig', { group: el.dataset.grp, lesson: v, on: el.dataset.on === '1' }, t('nvSaved')); break;
    case 'nanoAtt': { // отметки «на занятии»: start — отметить всех (никому ничего не закрывается), потом снимаете отсутствующих
      const g = ((st.nano && st.nano.groups) || []).find((y) => y.group === el.dataset.grp);
      if (!g) break;
      const everyone = g.teams.reduce((acc, tm) => acc.concat(tm.members), []).concat(g.idle || []);
      const now = Array.isArray(g.present) ? g.present.filter((c) => everyone.includes(c)) : [];
      let codes;
      if (v === 'off') { nanoDo('nanoPresent', { group: g.group, off: true }, t('nvSaved')); break; }
      if (v === 'start' || v === 'all') codes = everyone;
      else if (v === 'none') codes = [];
      else codes = el.dataset.on === '1' ? [...new Set([...now, el.dataset.code])] : now.filter((c) => c !== el.dataset.code);
      nanoDo('nanoPresent', { group: g.group, codes }, t('nvSaved')); break;
    }
    case 'nanoAns':
      if (st.nanoOpen.has(v)) st.nanoOpen.delete(v); else st.nanoOpen.add(v);
      render(); break;
    case 'nanoReview': {
      // Домашнее задание одного студента: зачесть, вернуть на доработку (с комментарием) или снять решение.
      const dk = el.dataset.dk || '';
      const data = { group: el.dataset.grp, team: Number(el.dataset.team), week: st.nanoWeek, id, status: v || '', comment: v === 'redo' ? (st.nanoDrafts[dk] || '').trim() : '' };
      if (v === 'redo') delete st.nanoDrafts[dk];
      nanoDo('nanoReview', data, t(v === 'ok' ? 'nvHwOk' : v === 'redo' ? 'nvHwRedo' : 'nvSaved')); break;
    }
    case 'nanoAsk':
      st.nanoAsk = v; render(); break;
    case 'nanoAskNo':
      st.nanoAsk = ''; render(); break;
    case 'nanoReopenYes':
      nanoDo('nanoReopen', { group: el.dataset.grp, team: Number(el.dataset.team), week: st.nanoWeek, lesson: v }); break;
    case 'f':
      st.f[el.dataset.k] = v; render(); break;
    case 'ans':
      if (st.openAns.has(id)) st.openAns.delete(id); else st.openAns.add(id);
      render(); break;
    case 'change':
      st.changing.add(id); render(); break;
    case 'decide':
      decide(id, v); break;
    case 'openRep':
      openReport(id); break;
    case 'back':
      st.report = null; st.reportData = null; render(); break;
    case 'print':
      window.print(); break;
    case 'csv':
      exportCsv(v); break;
    case 'access':
      st.draft.access = v; st.dirty = true; render(); break;
    case 'room':
      if (st.draft.rooms) st.draft.rooms[el.dataset.room] = v;
      if (el.dataset.room === 'organic') st.draft.access = v; // органика — прежняя настройка «доступ к сайту»
      st.dirty = true; render(); break;
    case 'approveMany':
      approveMany(el.dataset.room, el.dataset.group); break;
    case 'grant':
      grantGroup(); break;
    case 'saveSettings':
      saveSettings(); break;
    case 'migrate':
      st.migrate = 'ask'; render(); break;
    case 'migrateNo':
      st.migrate = ''; render(); break;
    case 'migrateYes':
      migrate(); break;
    case 'delCode':
      st.delAsk = id; render(); break;
    case 'delYes':
      deleteCode(id); break;
    case 'clearAsk':
      st.clearAsk = true; render(); break;
    case 'clearNo':
      st.clearAsk = false; render(); break;
    case 'clearYes':
      names.clear(); st.clearAsk = false; toast(t('namesCleared')); render(); break;
    case 'slips':
      st.slips = true; render(); window.scrollTo(0, 0); break;
    case 'slipsBack':
      st.slips = false; render(); break;
    default:
  }
});

$('themeBtn').addEventListener('click', () => {
  st.theme = st.theme === 'auto' ? 'light' : st.theme === 'light' ? 'dark' : 'auto';
  ls.set(KEY.theme, st.theme);
  applyTheme();
});

main.addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (ev.target.id === 'loginForm') doLogin(ev.target);
  else if (ev.target.id === 'gradeForm') saveGrade();
  else if (ev.target.id === 'codesForm') createCodes(ev.target);
});

main.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.dataset.nm) names.set(el.dataset.nm, el.value); // только в этом браузере
  else if (el.dataset.nrc) st.nanoDrafts[el.dataset.nrc] = el.value; // комментарий к домашнему заданию, пока не отправлен
  else if (el.form && el.form.id === 'codesForm') st.newCode[el.name] = el.value;
  else if (el.dataset.draft) st.drafts[el.dataset.draft] = el.value;
  else if (el.dataset.g && st.gradeDraft) st.gradeDraft[el.dataset.g] = el.value;
  else if (el.dataset.f === 'q') {
    st.f.q = el.value;
    const pos = el.selectionStart;
    render();
    const box = main.querySelector('input[data-f="q"]');
    if (box) { box.focus(); try { box.setSelectionRange(pos, pos); } catch (e) { /* пусто */ } }
  } else if (el.dataset.s === 'notifyEmail') { st.draft.notifyEmail = el.value; st.dirty = true; markDirty(); }
});

main.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.id === 'namesFile') { importNames(el.files && el.files[0]); el.value = ''; }
  else if (el.dataset.ncfg) nanoDo('nanoConfig', { group: el.dataset.grp, [el.dataset.ncfg]: Number(el.value) }, t('nvSaved'));
  else if (el.dataset.nmove) nanoDo('nanoMove', { code: el.dataset.nmove, team: Number(el.value) });
  else if (el.dataset.ndrug) nanoDo('nanoSetDrug', { group: el.dataset.grp, team: Number(el.dataset.ndrug), drug: el.value });
  else if (el.dataset.nm) { names.set(el.dataset.nm, el.value); }
  else if (el.dataset.f && el.dataset.f !== 'q') { st.f[el.dataset.f] = el.value; render(); }
  else if (el.dataset.g && st.gradeDraft) st.gradeDraft[el.dataset.g] = el.value;
  else if (el.dataset.lab) {
    const lab = el.dataset.lab;
    st.draft.labs[lab] = { open: true, hints: true, autoAdmit: false, ...(st.draft.labs[lab] || {}), [el.dataset.k]: el.checked };
    st.dirty = true;
    el.closest('.tgl').classList.toggle('on', el.checked);
    markDirty();
  } else if (el.dataset.s === 'notifyMode') { st.draft.notifyMode = el.value; st.dirty = true; markDirty(); }
});

/** Показать «несохранённые изменения», не перерисовывая форму. */
function markDirty() {
  const bar = main.querySelector('.savebar');
  if (!bar) return;
  bar.querySelector('span').textContent = '● ' + t('unsaved');
  bar.querySelector('span').classList.remove('muted');
  bar.querySelector('button').disabled = false;
}

setInterval(() => {
  if (st.mode !== 'login' && !document.hidden && !st.loading) loadAll(true);
}, REFRESH_MS);
setInterval(() => {
  if (st.mode !== 'login' && st.tab === 'live' && !document.hidden) loadActivity(true);
  if (st.mode !== 'login' && st.tab === 'teams' && !document.hidden && !st.nanoBusy && !st.nanoAsk) loadNano(true);
}, LIVE_MS);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && st.mode !== 'login' && Date.now() - st.lastUpdate > REFRESH_MS) loadAll(true);
});

/* ---------- названия работ из манифеста (если он уже есть) ---------- */
async function loadManifest() {
  try {
    const m = await import('../labs/manifest.js');
    const arr = [m.ALL, m.default, m.labs, m.manifest, m.LABS, m.MANIFEST].find((x) => Array.isArray(x) || (x && Array.isArray(x.labs)));
    const list = Array.isArray(arr) ? arr : arr && arr.labs;
    if (!list || !list.length) return;
    const ok = (x) => x && typeof x === 'object' && x.ru && x.kk && x.en;
    const merged = LABS_FALLBACK.map((fb) => {
      const e = list.find((x) => x && x.id === fb.id);
      return e ? { ...fb, title: ok(e.title) ? e.title : fb.title } : fb;
    });
    for (const e of list) {
      // у работ «Полимеров» номер для показа — display («Вводное», «1», «2»…): их number (00, 01) совпадает с номерами органики
      if (e && e.id && !merged.some((x) => x.id === e.id) && ok(e.title)) merged.push({ id: e.id, number: e.display || e.number || e.id.replace('lab-', ''), title: e.title });
    }
    labs = merged;
    render();
  } catch (e) { /* манифеста пока нет — используем список из i18n.js */ }
}

/* ---------- старт ---------- */
function start() {
  const saved = ss.get(KEY.token);
  const wantDemo = /[?&]demo(=1|&|$)/.test(location.search);
  if (wantDemo) { startDemo(); }
  else if (saved && saved.token && saved.exp > Date.now() && CONFIG.BACKEND_URL) {
    st.token = saved.token;
    client = createServerClient(CONFIG.BACKEND_URL, () => st.token);
    st.mode = 'live';
    render();
    loadAll();
  } else {
    render();
  }
  loadManifest();
}

start();
