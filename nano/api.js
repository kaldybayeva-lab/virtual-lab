/**
 * Комната «Нано»: связь с сервером преподавателя (backend/Code.gs, действия nano*).
 * Профиль студента общий с лабораторией (ключ vlab_api_student): вошёл по коду там — вошёл и здесь.
 * Доступ в комнату — отдельная заявка преподавателю (getAccess / requestAccess, room: 'nano'): пока он её
 * не одобрит, сервер на действия комнаты отвечает no_access.
 * Пробный режим (в config.js нет BACKEND_URL; на сайте с сервером — ?demo в адресе, только после входа
 * преподавателя в «Вид преподавателя»): всё хранится только в этом браузере, команда — из четырёх человек,
 * остальные трое «молчат», заявку «одобряет» кнопка на странице.
 */
import { CONFIG } from '../config.js';
import { normalizeCode } from '../app/code.js';

const SK = 'vlab_api_student';
const TK = 'vlab_nano_trial';
const ROOM = 'nano';
const TOK = 'vlab_teacher_token'; // тот же ключ, что у панели преподавателя (в пределах вкладки)
export function teacherToken() { try { const t = JSON.parse(sessionStorage.getItem(TOK) || 'null'); return t && t.token && t.exp > Date.now() ? t.token : ''; } catch (e) { return ''; } }
export const trial = !CONFIG.BACKEND_URL || (new URLSearchParams(location.search).has('demo') && !!teacherToken());

function read(key, fallback) { try { const raw = localStorage.getItem(key); return raw == null ? fallback : JSON.parse(raw); } catch (e) { return fallback; } }
function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* нет хранилища */ } }
function uid() { try { return crypto.randomUUID(); } catch (e) { return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); } }

function student() {
  const s = read(SK, null) || {};
  if (!s.deviceId) { s.deviceId = uid(); write(SK, s); }
  return { name: s.name || '', group: s.group || '', deviceId: s.deviceId };
}

/** Кто вошёл: {code, group} или null. */
export function me() {
  const s = student();
  const code = normalizeCode(s.name);
  return code ? { code, group: s.group } : null;
}
export function logout() { const s = student(); write(SK, { deviceId: s.deviceId, name: '', group: '', names: [] }); }

const ERR = {
  bad_code: { kk: 'Мұндай код жоқ. Цифрларды тексеріңіз немесе оқытушыдан сұраңыз.', ru: 'Такого кода нет. Проверьте цифры или спросите у преподавателя.' },
  rate: { kk: 'Әрекет тым көп. Бір сағаттан кейін қайталаңыз.', ru: 'Слишком много попыток. Попробуйте через час.' },
  network: { kk: 'Оқытушы серверімен байланыс жоқ. Интернетті тексеріп, қайталаңыз.', ru: 'Нет связи с сервером преподавателя. Проверьте интернет и повторите.' },
  timeout: { kk: 'Сервер уақытында жауап бермеді. Қайталап көріңіз.', ru: 'Сервер не ответил вовремя. Попробуйте ещё раз.' },
  busy: { kk: 'Сервер бос емес, сәлден соң қайталаңыз.', ru: 'Сервер занят, повторите чуть позже.' },
  no_access: { kk: 'Бұл бөлмеге кіруге рұқсат жоқ. Өтінім жіберіп, оқытушының мақұлдауын күтіңіз.', ru: 'Нет доступа в эту комнату. Отправьте заявку и дождитесь одобрения преподавателя.' },
  old_server: { kk: 'Бұл бөлме серверде әлі қосылмаған. Оқытушыға айтыңыз.', ru: 'Эта комната ещё не включена на сервере. Сообщите преподавателю.' },
  nano_full: { kk: 'Бұл команда толды — басқасын таңдаңыз.', ru: 'Эта команда уже заполнена — выберите другую.' },
  nano_team: { kk: 'Мұндай нөмірлі команда жоқ. Тізімдегі команданы таңдаңыз.', ru: 'Команды с таким номером нет. Выберите из списка.' },
  nano_closed: { kk: 'Бұл сабақты оқытушы әлі ашқан жоқ.', ru: 'Это занятие преподаватель ещё не открыл.' },
  nano_locked: { kk: 'Сіз жауап сақтап қойдыңыз, сондықтан команданы тек оқытушы ауыстыра алады.', ru: 'Вы уже сохранили ответы, поэтому перевести в другую команду может только преподаватель.' },
  nano_taken: { kk: 'Бұл препаратты тобыңыздың басқа командасы алып қойған.', ru: 'Этот препарат уже взяла другая команда вашей группы.' },
  nano_absent: { kk: 'Оқытушы сізді сабаққа әлі белгілеген жоқ. Сіз сабақта болсаңыз, оқытушыға айтыңыз — жауаптарыңыз жоғалмайды.', ru: 'Преподаватель ещё не отметил вас на занятии. Если вы в кабинете, скажите ему — ваши ответы не пропадут.' },
  nano_noteam: { kk: 'Алдымен команданы таңдаңыз.', ru: 'Сначала выберите команду.' },
  too_big: { kk: 'Жауап тым ұзын. Мәтінді қысқартыңыз.', ru: 'Ответ слишком длинный. Сократите текст.' },
  auth: { kk: 'Сеанс аяқталды — қайта кіріңіз.', ru: 'Сеанс истёк — войдите снова.' },
  bad_login: { kk: 'Логин немесе құпиясөз қате.', ru: 'Неверный логин или пароль.' },
  locked: { kk: 'Сәтсіз әрекет тым көп. Кіру 15 минутқа жабылды.', ru: 'Слишком много неудачных попыток. Вход закрыт на 15 минут.' },
  server: { kk: 'Сервердегі қате. Қайталап көріңіз.', ru: 'Ошибка на сервере. Попробуйте ещё раз.' },
};
export class NanoError extends Error {
  constructor(code, message) { super(message || code); this.code = ERR[code] ? code : 'server'; this.text = ERR[this.code]; }
  get transient() { return ['network', 'timeout', 'busy', 'server'].includes(this.code); }
}

async function call(action, data = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CONFIG.API_TIMEOUT_MS || 30000);
  let res;
  try {
    res = await fetch(CONFIG.BACKEND_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...data, action }), redirect: 'follow', signal: ctrl.signal });
  } catch (e) {
    throw new NanoError(ctrl.signal.aborted ? 'timeout' : 'network');
  } finally { clearTimeout(timer); }
  if (!res.ok) throw new NanoError('server', 'HTTP ' + res.status);
  let body;
  try { body = await res.json(); } catch (e) { throw new NanoError('server', 'ответ не JSON'); }
  if (!body || body.ok === false) throw new NanoError(body && body.error === 'bad_action' ? 'old_server' : (body && body.error) || 'server', body && body.message);
  return body;
}

/* ---------- пробный режим ---------- */
const T = {
  get() { return read(TK, null) || { team: null, drug: '', work: {} }; },
  state(week) {
    const t = T.get();
    if (t.access !== 'approved') throw new NanoError('no_access');
    const w = (week && t.work[week]) || { items: {}, submitted: {} };
    const m = me() || { code: '', group: '' };
    // В пробе: команда 2 уже заполнена (5 из 5), открыто только первое занятие — остальные «открывает преподаватель».
    return { ok: true, trial: true, code: m.code, group: m.group, team: t.team, teams: [{ team: 1, size: 4, drug: 'doxorubicin' }, { team: 2, size: 5, drug: '' }].concat(t.team > 2 ? [{ team: t.team, size: 4, drug: t.drug }] : []),
      maxTeams: 5, maxSize: 5, open: T.open(t, week),
      size: t.team ? 4 : 0, index: t.team ? 1 : 0, drug: t.drug || (week && week !== 'w1' && t.team ? 'paclitaxel' : ''), work: JSON.parse(JSON.stringify({ review: {}, ...w })), now: Date.now(),
      ...(t.absent ? { absent: true, open: [], work: { review: {}, items: {}, submitted: {} } } : {}) };
  },
  need() { if (T.get().absent) throw new NanoError('nano_absent'); }, // в пробе «меня нет на занятии»: сохранять и отправлять нельзя
  open(t, week) { const k = !week || week === 'w1' ? 'open' : 'open_' + week; return Array.isArray(t[k]) ? t[k] : (k === 'open' ? ['l1'] : []); }, // следующие недели «преподаватель ещё не открыл»
  join(team) { T.need(); const t = T.get(); if (team === 2) throw new NanoError('nano_full'); if (team > 5) throw new NanoError('nano_team'); t.team = team; write(TK, t); },
  drug(d) { T.need(); const t = T.get(); if (d === 'doxorubicin' && t.team !== 1) throw new NanoError('nano_taken'); if (!t.drug) t.drug = d; write(TK, t); },
  save(week, items) {
    T.need();
    const t = T.get(); const w = t.work[week] || (t.work[week] = { items: {}, submitted: {} });
    const saved = [], locked = [], closed = [];
    for (const [id, v] of Object.entries(items)) {
      const lesson = id.split('.')[0];
      if (lesson !== 'l9' && !T.open(t, week).includes(lesson)) { closed.push(id); continue; }
      if (w.submitted[lesson]) { locked.push(id); continue; }
      const rv = w.review && w.review[id];
      if (rv && rv.st === 'ok') { locked.push(id); continue; }
      if (rv && rv.st === 'redo' && v != null && v !== '' && JSON.stringify(v) !== JSON.stringify(w.items[id] && w.items[id].v)) rv.st = 'fixed';
      if (v == null || v === '') delete w.items[id]; else w.items[id] = { v, by: 1, at: Date.now() };
      saved.push(id);
    }
    write(TK, t); return { saved, locked, closed };
  },
  submit(week, lesson) { T.need(); const t = T.get(); const w = t.work[week] || (t.work[week] = { items: {}, submitted: {} }); if (!w.submitted[lesson]) w.submitted[lesson] = Date.now(); write(TK, t); },
};
/** Пробный режим: заполнить части «молчащих» участников (чтобы посмотреть задание целиком). map: ключ → {v, by}. */
export function trialFill(week, map) {
  const t = T.get(); const w = t.work[week] || (t.work[week] = { items: {}, submitted: {} });
  for (const [id, it] of Object.entries(map)) if (!w.items[id] && !w.submitted[id.split('.')[0]]) w.items[id] = { v: it.v, by: it.by, at: Date.now() };
  write(TK, t); return T.state(week);
}
/** Пробный режим: «преподаватель вернул домашнее задание на доработку» (или зачёл). */
export function trialReview(week, id, status, comment) {
  const t = T.get(); const w = t.work[week]; if (!w || !w.items[id]) return;
  w.review = w.review || {}; w.review[id] = { st: status, c: comment || '' }; write(TK, t);
}
/** Пробный режим: «преподаватель открыл занятие». */
export function trialOpen(n, week) { const t = T.get(); const k = !week || week === 'w1' ? 'open' : 'open_' + week; t[k] = [...new Set([...T.open(t, week), 'l' + n])].sort(); write(TK, t); }
/** Пробный режим: «преподаватель не отметил меня на занятии» (on) или отметил (off). */
export function trialAbsent(on) { const t = T.get(); if (on) t.absent = true; else delete t.absent; write(TK, t); }
export function resetTrial() { try { localStorage.removeItem(TK); } catch (e) { /* нет хранилища */ } }

/* ---------- действия студента ---------- */

/** Вход по коду: проверка на сервере, группа — оттуда. */
export async function login(raw) {
  const code = normalizeCode(raw);
  if (!code) throw new NanoError('bad_code');
  const s = student();
  let group = 'Демо';
  if (!trial) group = String((await call('checkCode', { code, deviceId: s.deviceId })).group || '');
  write(SK, { deviceId: s.deviceId, name: code, group, names: [] });
  return { code, group };
}
/** Доступ в комнату: {status: 'open' | 'approved' | 'none' | 'pending' | 'denied', comment}. */
export async function access() {
  if (trial) return { status: T.get().access || 'none', comment: '' };
  const r = await call('getAccess', { student: student(), room: ROOM });
  return { status: r.status || 'open', comment: r.comment || '' };
}
/** Заявка преподавателю на доступ в комнату. */
export async function requestAccess(lang) {
  if (trial) { const t = T.get(); if (t.access !== 'approved') t.access = 'pending'; write(TK, t); return { status: t.access }; }
  const r = await call('requestAccess', { student: student(), room: ROOM, clientId: uid(), lang });
  return { status: r.status || 'pending' };
}
/** Пробный режим: «преподаватель одобрил». */
export function trialApprove() { const t = T.get(); t.access = 'approved'; write(TK, t); }
/** view — на какой странице студент ('team', 'home', 'w1/2'): преподаватель видит это в кабинете. */
export async function state(week, view) { return trial ? T.state(week) : call('nanoState', { student: student(), week, view }); }
export async function join(team, week) { if (trial) { T.join(team); return T.state(week); } return call('nanoJoin', { student: student(), team, week }); }
export async function setDrug(drug, week) { if (trial) { T.drug(drug); return T.state(week); } return call('nanoDrug', { student: student(), drug, week }); }
export async function save(week, items, view) { if (trial) { const r = T.save(week, items); return { ...T.state(week), ...r }; } return call('nanoSave', { student: student(), week, items, view }); }
export async function submit(week, lesson) { if (trial) { T.submit(week, lesson); return T.state(week); } return call('nanoSubmit', { student: student(), week, lesson }); }

/* ---------- преподаватель ---------- */
export async function teacherLogin(login_, password) {
  const res = await call('login', { login: login_, password });
  try { sessionStorage.setItem(TOK, JSON.stringify({ token: res.token, exp: res.expiresAt || Date.now() + 12 * 3600 * 1000 })); } catch (e) { /* нет хранилища */ }
  return res.token;
}
export function teacherLogout() { try { sessionStorage.removeItem(TOK); } catch (e) { /* нет хранилища */ } }
export const teacher = (action, data = {}) => call(action, { ...data, token: teacherToken() });
/** Список «код → ФИО» из панели преподавателя (хранится только в этом браузере). */
export function teacherNames() { return read('vlab_teacher_names', {}) || {}; }
