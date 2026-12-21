// Кабинет преподавателя, комната «Нанотехнология»: группы, команды, кто что делает сейчас и что прислано.
// Данные — ответ сервера nanoOverview. ФИО берутся только из списка в этом браузере (x.who), на сервере их нет.
import { OBJECTS, objectFilled, objectOk, DRUGS, drugById, massOk, moleculesOk, npMassOk, npMoleculesOk, npCountOk, PARTS, ownerOf, DIM, COMP, ORIGIN } from '../nano/data/week1.js';
import * as W2 from '../nano/data/week2.js';
import { S as ROOM, ROLES, WEEKS as WEEK_NAMES } from '../nano/texts.js';

export const BUILT = ['w1', 'w2']; // недели, для которых на сайте есть задания
const LESSONS = [1, 2, 3];
const ONLINE_MS = 90000; // «сейчас на сайте»: страница студента отмечается раз в 25 с
const MAX_TEAM = 12;

/** Сколько человек сейчас на сайте в группе. */
export function onlineCount(g, now) {
  return Object.values(g.seen || {}).filter((s) => now - s.t < ONLINE_MS).length;
}

/**
 * x: { data, now, lang, t, tv, esc, tr, who(code) → html, ago(ms), time(ms), open: Set, ask: строка-ключ, drafts: {ключ: комментарий}, busy, old,
 *      week: 'w1' | 'w2' — какая неделя показана, lot: {группа: {команда: код докладчика}} — результат жребия }
 * old — сервер прежней версии: настроек группы и отметок «сейчас на сайте» он не отдаёт.
 */
export function nanoView(x) {
  const { t, tv, esc } = x;
  const WEEK = BUILT.includes(x.week) ? x.week : 'w1';
  const weekNo = +WEEK.slice(1);
  const isW2 = WEEK === 'w2';
  const lots = x.lot || {};
  const rt = (k) => { const s = ROOM[k]; return s ? s[x.lang] || s.ru : k; }; // подписи из комнаты (каз/рус)
  const groups = (x.data && x.data.groups) || [];
  if (!groups.length) return `<div class="card empty">${esc(t('nvEmpty'))}</div>`;

  const label = (list, v) => { const p = list.find((y) => y[0] === v); return p ? x.tr(p[1]) : '—'; };
  const where = (v) => {
    if (v === 'team') return t('nvAtTeam');
    if (v === 'home') return t('nvAtHome');
    const m = /^w\d+\/(\d)$/.exec(v || '');
    return m ? tv('nvAtLesson', { n: m[1] }) : t('nvAtSite');
  };
  const presence = (g, code, lastAt) => {
    const s = g.seen && g.seen[code];
    if (s && x.now - s.t < ONLINE_MS) return `<span class="pres on"><i class="dot" aria-hidden="true"></i>${esc(where(s.v))}</span>`;
    const last = Math.max(s ? s.t : 0, lastAt || 0);
    return `<span class="pres"><i class="dot" aria-hidden="true"></i>${last ? esc(x.ago(x.now - last)) : esc(t('nvNever'))}</span>`;
  };
  const teamSelect = (g, code, cur) => {
    const max = Math.max(g.cfg ? g.cfg.teams : 5, cur || 0, ...g.teams.filter((tm) => tm.members.length).map((tm) => tm.team));
    let opts = `<option value="0"${cur ? '' : ' selected'}>${esc(t('nvNoTeam'))}</option>`;
    for (let n = 1; n <= Math.min(MAX_TEAM, max); n++) opts += `<option value="${n}"${cur === n ? ' selected' : ''}>${n}</option>`;
    return `<select data-nmove="${esc(code)}" aria-label="${esc(t('nvTeamCol'))}"${x.busy ? ' disabled' : ''}>${opts}</select>`;
  };

  const groupHtml = (g) => {
    const cfg = g.cfg || null;
    const isOpen = (n) => !cfg || cfg.open.includes(WEEK + '.l' + n);
    // Занятия недели можно открыть только отдельным командам: в списке группы команды 1…5 отмечены как 'l4'…'l8'.
    const only = cfg ? [1, 2, 3, 4, 5].filter((n) => cfg.open.includes(WEEK + '.l' + (n + 3))) : [];
    const teamOpen = (team, n) => isOpen(n) && (!only.length || only.includes(team));
    const inTeams = g.teams.reduce((a, tm) => a + tm.members.length, 0);
    const idle = g.idle || [];
    const live = g.teams.filter((tm) => tm.members.length);
    const sent = (n) => live.filter((tm) => ((tm.work[WEEK] || {}).submitted || {})['l' + n]).length;
    // Присутствие на занятии: present — null (отметки не ведутся, студенты не ограничены), массив кодов или undefined (сервер без этой функции).
    const present = g.present;
    const attOn = Array.isArray(present);
    const everyone = g.teams.reduce((acc, tm) => acc.concat(tm.members), []).concat(idle);
    const here = (code) => attOn && present.includes(String(code));
    const attBtn = (code) => `<button class="attbox${here(code) ? ' on' : ''}" type="button" data-act="nanoAtt" data-grp="${esc(g.group)}" data-v="toggle" data-on="${here(code) ? 0 : 1}" data-code="${esc(code)}" aria-pressed="${here(code)}" aria-label="${esc(t('nvAttHere'))}"${x.busy ? ' disabled' : ''}>${here(code) ? '✓' : ''}</button>`;
    const attCell = (code) => (attOn ? `<td class="att">${attBtn(code)}</td>` : '');
    const attLine = present === undefined ? `<div class="nline"><span class="small muted">${esc(t('nvAtt'))}</span><span class="small muted">${esc(t('nvAttOld'))}</span></div>`
      : !attOn ? `<div class="nline"><span class="small muted">${esc(t('nvAtt'))}</span><span class="row"><button class="b sm" type="button" data-act="nanoAtt" data-grp="${esc(g.group)}" data-v="start"${everyone.length && !x.busy ? '' : ' disabled'}>${esc(t('nvAttStart'))}</button></span><span class="small muted">${esc(t('nvAttNote'))}</span></div>`
      : `<div class="nline"><span class="small muted">${esc(t('nvAtt'))}</span><b>${esc(tv('nvAttCount', { a: everyone.filter(here).length, b: everyone.length }))}</b><span class="row"><button class="b sm" type="button" data-act="nanoAtt" data-grp="${esc(g.group)}" data-v="all"${x.busy ? ' disabled' : ''}>${esc(t('nvAttAll'))}</button><button class="b sm" type="button" data-act="nanoAtt" data-grp="${esc(g.group)}" data-v="none"${x.busy ? ' disabled' : ''}>${esc(t('nvAttNone'))}</button><button class="b sm link" type="button" data-act="nanoAtt" data-grp="${esc(g.group)}" data-v="off"${x.busy ? ' disabled' : ''}>${esc(t('nvAttOff'))}</button></span><span class="small muted">${esc(t('nvAttOnNote'))}</span></div>`;

    const lessonBtns = cfg ? LESSONS.map((n) => {
      const on = isOpen(n);
      return `<button class="b sm lessonsw${on ? ' on' : ''}" type="button" data-act="nanoLesson" data-grp="${esc(g.group)}" data-v="${WEEK}.l${n}" data-on="${on ? 0 : 1}" aria-pressed="${on}"${x.busy ? ' disabled' : ''}>${esc(tv(on ? 'nvLessonOn' : 'nvLessonOff', { n }))}</button>`;
    }).join('') : '';
    const numSelect = (key, cur, from, to) => `<select data-ncfg="${key}" data-grp="${esc(g.group)}"${x.busy ? ' disabled' : ''}>${Array.from({ length: to - from + 1 }, (_, i) => `<option${cur === from + i ? ' selected' : ''}>${from + i}</option>`).join('')}</select>`;
    const lot = lots[g.group] || null;
    // Голоса «инвесторов» (вторая неделя): каждый студент голосует за чужую команду; ответы лежат в данных его команды.
    const tally = {}; let voted = 0;
    if (isW2) live.forEach((tm) => { const it = ((tm.work[WEEK] || {}).items) || {}; Object.keys(it).forEach((id) => { if (!/^l9\.v[1-9]$/.test(id)) return; const n = Number(it[id].v); if (!n || n === tm.team) return; tally[n] = (tally[n] || 0) + 1; voted += 1; }); });
    const voteLine = isW2 ? `<div class="nline"><span class="small muted">${esc(t('nvVotes'))}</span><span class="small">${voted ? Object.keys(tally).map(Number).sort((a, b) => tally[b] - tally[a] || a - b).map((n) => `<b>${esc(tv('nvTeamN', { n }))}</b> — ${tally[n]}`).join(' · ') + ' <span class="muted">· ' + esc(tv('nvVoted', { a: voted, b: inTeams })) + '</span>' : `<span class="muted">${esc(t('nvVotesNone'))}</span>`}</span></div>` : '';
    const controls = cfg ? `<div class="ncfg">
        <div class="nline"><span class="small muted">${esc(tv('nvLessons', { n: weekNo }))}</span><span class="row">${lessonBtns}</span></div>
        <div class="nline"><span class="small muted">${esc(t('nvFor'))}</span><span class="row">${[1, 2, 3, 4, 5].filter((n) => n <= cfg.teams).map((n) => { const on = only.includes(n); return `<button class="b sm lessonsw${on ? ' on' : ''}" type="button" data-act="nanoTeamOpen" data-grp="${esc(g.group)}" data-v="${WEEK}.l${n + 3}" data-on="${on ? 0 : 1}" aria-pressed="${on}"${x.busy ? ' disabled' : ''}>${esc(tv('nvTeamN', { n }))}</button>`; }).join('')}</span><span class="small muted">${esc(t(only.length ? 'nvForOnly' : 'nvForAll'))}</span></div>
        <div class="nline"><label class="f">${esc(t('nvTeamsCfg'))}${numSelect('teams', cfg.teams, 1, MAX_TEAM)}</label><label class="f">${esc(t('nvSizeCfg'))}${numSelect('size', cfg.size, 2, 6)}</label>
          <span class="row"><button class="b sm" type="button" data-act="nanoLot" data-grp="${esc(g.group)}"${live.length ? '' : ' disabled'}>${esc(t(lot ? 'nvLotAgain' : 'nvLot'))}</button>${lot ? `<button class="b sm link" type="button" data-act="nanoLotClear" data-grp="${esc(g.group)}">${esc(t('nvLotClear'))}</button>` : ''}</span></div>
        ${attLine}
        ${voteLine}
      </div>` : '';
    const summary = [
      tv('nvStats', { a: inTeams, b: idle.length }) + (x.old ? '' : ' · ' + tv('nvOnline', { c: onlineCount(g, x.now) })),
      ...LESSONS.filter((n) => sent(n)).map((n) => tv('nvSentCount', { n, a: sent(n), b: live.length })),
    ].join(' · ');

    const teamHtml = (tm) => {
      const d = drugById(tm.drug);
      const w = tm.work[WEEK] || { items: {}, submitted: {} };
      const it = w.items || {};
      const sub = w.submitted || {};
      const v = (id) => (it[id] ? it[id].v : undefined);
      const size = Math.max(1, tm.members.length);
      const idx = (code) => tm.members.indexOf(String(code)) + 1;
      const isSci = (id) => (isW2 ? ['l2.k1', 'l2.k2', 'l2.k3'] : ['l3.n', 'l3.pm', 'l3.pn', 'l3.pc']).includes(id); // ответы в виде a × 10ⁿ
      const has = (id) => (isW2 && W2.chainById(id) ? !!v(id) : !isW2 && id === 'l2.m' ? v(id) != null && String(v(id)).trim() !== '' : isSci(id) ? !!(v(id) && v(id).a) : String(v(id) || '').trim().length >= 3);
      const sci = (id, ok) => { const a = v(id); return a && a.a ? `${esc(a.a)} × 10^${esc(a.e)} ${mark(ok(a))}<div class="small muted">${it[id] ? x.who(it[id].by) : ''}</div>` : '<span class="muted">—</span>'; };
      const cards = isW2 ? W2.TECHS : OBJECTS; // что классифицируют на первом занятии недели
      const filled = isW2 ? cards.filter((o) => W2.techFilled(v(o.id))).length : cards.filter((o) => objectFilled(v(o.id))).length;
      const right = isW2 ? cards.filter((o) => W2.techOk(o, v(o.id))).length : cards.filter((o) => objectOk(o, v(o.id))).length;
      const started = (n) => Object.keys(it).some((id) => id.startsWith('l' + n + '.')) || (!isW2 && n === 2 && !!tm.drug);
      // Входной тест второй недели: у каждого свой (ключи l9.t1…l9.t9, автор — код студента).
      const testOf = (code) => { const id = Object.keys(it).find((k) => /^l9\.t[1-9]$/.test(k) && String(it[k].by) === code); return id && W2.testDone(it[id].v) ? it[id].v.a : null; };
      const key = (n) => g.group + '|' + tm.team + '|l' + n;

      const status = (n) => {
        const l = 'l' + n;
        if (sub[l]) {
          const ask = x.ask === key(n);
          return `<span class="badge approved">✓ ${esc(tv('nvSent', { t: x.time(sub[l]) }))}</span>${ask
            ? `<span class="small">${esc(t('nvReturnAsk'))}</span><button class="b sm bad" type="button" data-act="nanoReopenYes" data-grp="${esc(g.group)}" data-team="${tm.team}" data-v="${l}">${esc(t('nvYes'))}</button><button class="b sm" type="button" data-act="nanoAskNo">${esc(t('cancel'))}</button>`
            : `<button class="b sm" type="button" data-act="nanoAsk" data-v="${esc(key(n))}"${x.busy ? ' disabled' : ''}>${esc(t('nvReturn'))}</button>`}`;
        }
        if (!teamOpen(tm.team, n)) return `<span class="badge kind">${esc(t('nvClosed'))}</span>`;
        return started(n) ? `<span class="badge pending">${esc(t('nvWork'))}</span>` : `<span class="badge kind">${esc(t('nvNotStarted'))}</span>`;
      };
      const mark = (ok) => (ok ? '<span class="okc" aria-label="✓">✓</span>' : '<span class="noc" aria-label="✗">✗</span>');
      const txt = (id) => (v(id) ? `<div class="ans">${esc(v(id))}</div>${v(id + '.s') ? `<div class="small muted ans">${esc(v(id + '.s'))}</div>` : ''}<div class="small muted">${it[id] ? x.who(it[id].by) : ''}</div>` : '<span class="muted">—</span>');
      const answers2 = (n) => {
        if (n === 1) {
          const tests = tm.members.map((code) => { const a = testOf(code); return `<tr><td>${x.who(code)}</td><td>${a ? `<b>${W2.testScore(a)} / ${W2.TEST.length}</b> <span class="small muted">${a.split('').map((ch) => (ch === '0' ? '✓' : '✗')).join(' ')}</span>` : '<span class="muted">—</span>'}</td></tr>`; }).join('');
          return `<table class="nans"><tbody><tr><th colspan="2">${esc(t('nvTestTitle'))}</th></tr>${tests}<tr><th>${esc(rt('demoQ'))}</th><td>${txt('l1.demo')}</td></tr></tbody></table>
            <table class="nans"><tbody>${W2.TECHS.map((o) => { const a = v(o.id); return `<tr><td>${o.n}</td><td>${esc(x.tr(o.name))}</td><td>${a ? esc([label(W2.WAY, a.w), label(W2.NATURE, a.p), label(W2.RESULT, a.r)].join(' · ')) : '—'}</td><td>${a ? mark(W2.techOk(o, a)) : ''}${o.dispute ? ' ⚑' : ''}</td><td class="small muted">${it[o.id] ? idx(it[o.id].by) || '—' : ''}</td></tr>`; }).join('')}</tbody></table>`;
        }
        if (n === 2) {
          const chain = (ch) => (v(ch.id) ? `${W2.chainOk(ch, v(ch.id)) ? mark(true) + ' ' + esc(rt('chOk')) : mark(false) + ' ' + esc(tv('nvChainPlaced', { a: W2.chainPlaced(ch, v(ch.id)), b: Object.keys(ch.steps).length }))}<div class="small muted">${it[ch.id] ? x.who(it[ch.id].by) : ''}</div>` : '<span class="muted">—</span>');
          return `<table class="nans"><tbody><tr><th>${esc(rt('k1Title'))}</th><td>${sci('l2.k1', W2.cubeCountOk)}</td></tr><tr><th>${esc(rt('k2Title'))}</th><td>${sci('l2.k2', W2.cubeAreaOk)}</td></tr><tr><th>${esc(rt('k3Title'))}</th><td>${sci('l2.k3', W2.cubeGrowthOk)}</td></tr>
            ${W2.CHAINS.map((ch) => `<tr><th>${esc(x.tr(ch.title))}</th><td>${chain(ch)}</td></tr>`).join('')}
            ${W2.ROLE_PARTS.slice(0, W2.roleCount(size)).map((p) => `<tr><th>${esc(x.tr(p.title))}</th><td>${txt(p.id)}</td></tr>`).join('')}</tbody></table>`;
        }
        const picks = W2.errPicks(v('l3.err')); const pick = v('l3.pick');
        return `<table class="nans"><tbody><tr><th>${esc(rt('errTitle'))}</th><td>${picks ? `${esc(picks.split('').join(', '))} ${mark(W2.errOk(picks))} <span class="small muted">${esc(tv('nvErr', { a: W2.errFound(picks) }))} · ${esc(t('nvErrKey'))}: ${W2.ERR_KEY.split('').join(', ')}</span>` : '<span class="muted">—</span>'}</td></tr>
          <tr><th>${esc(rt('fixTitle'))}</th><td>${txt('l3.fix')}</td></tr><tr><th>${esc(rt('aTitle'))}</th><td>${txt('l3.a')}</td></tr><tr><th>${esc(rt('bTitle'))}</th><td>${txt('l3.b')}</td></tr>
          <tr><th>${esc(rt('pickTitle'))}</th><td>${pick === 'a' || pick === 'b' ? `<b>${esc(rt(pick === 'a' ? 'pickA' : 'pickB'))}</b>` : '<span class="muted">—</span>'}</td></tr><tr><th>${esc(rt('whyTitle'))}</th><td>${txt('l3.why')}</td></tr>
          ${W2.SIGN_PARTS.slice(0, W2.roleCount(size)).map((p) => `<tr><th>${esc(x.tr(W2.ROLE_CARDS[p.role].sign))}</th><td>${txt(p.id)}</td></tr>`).join('')}</tbody></table>`;
      };
      const fact2 = (n) => {
        if (n === 1) return `${esc(tv('nvFilled', { a: filled, b: cards.length }))} · ${esc(tv('nvRight', { a: right }))}`;
        if (n === 2) return `${esc(tv('nvCalc', { a: [W2.cubeCountOk(v('l2.k1')), W2.cubeAreaOk(v('l2.k2')), W2.cubeGrowthOk(v('l2.k3'))].filter(Boolean).length }))} · ${esc(tv('nvChains', { a: W2.CHAINS.filter((ch) => W2.chainOk(ch, v(ch.id))).length }))}`;
        const picks = W2.errPicks(v('l3.err')); const pick = v('l3.pick');
        return [picks ? tv('nvErr', { a: W2.errFound(picks) }) : '', pick === 'a' || pick === 'b' ? tv('nvPick', { n: pick === 'a' ? 1 : 2 }) : ''].filter(Boolean).map(esc).join(' · ');
      };
      const answers = (n) => {
        if (isW2) return answers2(n);
        if (n === 1) {
          return `<table class="nans"><tbody>${OBJECTS.map((o) => { const a = v(o.id); return `<tr><td>${o.n}</td><td>${esc(x.tr(o.name))}</td><td>${a ? esc(a.d === 'no' ? label(DIM, 'no') : [label(DIM, a.d), label(COMP, a.c), label(ORIGIN, a.o)].join(' · ')) : '—'}</td><td>${a ? mark(objectOk(o, a)) : ''}${o.dispute ? ' ⚑' : ''}</td><td class="small muted">${it[o.id] ? idx(it[o.id].by) || '—' : ''}</td></tr>`; }).join('')}</tbody></table>`;
        }
        if (n === 2) return `<table class="nans"><tbody><tr><th>${esc(rt('pfTitle'))}</th><td>${txt('l2.form')}</td></tr><tr><th>${esc(rt('pnTitle'))}</th><td>${txt('l2.nano')}</td></tr></tbody></table>`;
        const hw = Object.keys(it).filter((id) => /^l9\.hw\d$/.test(id)).map((id) => `<div class="ans">${esc(it[id].v)}</div><div class="small muted">${x.who(it[id].by)}</div>`).join('') || '<span class="muted">—</span>';
        return `<table class="nans"><tbody><tr><th>${esc(rt('np1Title'))}</th><td>${sci('l3.pm', npMassOk)}</td></tr><tr><th>${esc(rt('np2Title'))}</th><td>${d ? sci('l3.pn', (a) => npMoleculesOk(d, a)) : '—'}</td></tr><tr><th>${esc(rt('np3Title'))}</th><td>${sci('l3.pc', npCountOk)}</td></tr><tr><th>${esc(rt('ppTitle'))}</th><td>${txt('l3.pain')}</td></tr><tr><th>${esc(rt('psTitle'))}</th><td>${txt('l3.sum')}</td></tr><tr><th>${esc(rt('hwTitle'))}</th><td>${hw}</td></tr></tbody></table>`;
      };
      const fact = (n) => {
        if (isW2) return fact2(n);
        if (n === 1) return `${esc(tv('nvFilled', { a: filled, b: OBJECTS.length }))} · ${esc(tv('nvRight', { a: right }))}`;
        if (n === 2) { const m = v('l2.m'); return `M = ${m != null && m !== '' ? esc(m) : '—'} ${d && m != null && m !== '' ? mark(massOk(d, m)) : ''}`; }
        const nv = v('l3.n'); return `N = ${nv && nv.a ? esc(nv.a) + ' × 10^' + esc(nv.e) : '—'} ${d && nv && nv.a ? mark(moleculesOk(d, nv)) : ''}`;
      };
      // Домашнее задание: у каждого участника своё, преподаватель проверяет каждое отдельно от команды.
      const rev = w.review || {};
      const hwIds = Object.keys(it).filter((id) => /^l9\.hw[1-9]$/.test(id)).sort();
      const hwOf = (code) => hwIds.find((id) => String(it[id].by) === code);
      const hwState = (id) => (rev[id] && rev[id].st) || 'wait';
      const hwBadge = (id) => { const s = hwState(id); return `<span class="badge ${s === 'ok' ? 'approved' : s === 'redo' ? 'denied' : 'pending'}">${esc(t(s === 'ok' ? 'nvHwOk' : s === 'redo' ? 'nvHwRedo' : s === 'fixed' ? 'nvHwFixed' : 'nvHwWait'))}</span>`; };
      const hwKey = key(9);
      const hwOpen = x.open.has(hwKey);
      const toCheck = hwIds.filter((id) => ['wait', 'fixed'].includes(hwState(id))).length;
      const hwList = hwIds.map((id) => {
        const s = hwState(id); const dk = hwKey + '|' + id;
        return `<div class="nhw"><div class="row"><span class="grow">${x.who(it[id].by)}</span>${hwBadge(id)}<span class="small muted">${esc(x.time(it[id].at))}</span></div>
          <div class="ans">${esc(it[id].v)}</div>${rev[id] && rev[id].c ? `<div class="small"><b>${esc(t('nvHwComment'))}:</b> ${esc(rev[id].c)}</div>` : ''}
          <div class="row nhwact">${s !== 'ok' ? `<button class="b sm good" type="button" data-act="nanoReview" data-grp="${esc(g.group)}" data-team="${tm.team}" data-id="${id}" data-v="ok"${x.busy ? ' disabled' : ''}>✓ ${esc(t('nvHwAccept'))}</button>` : ''}
            <input type="text" data-nrc="${esc(dk)}" maxlength="500" placeholder="${esc(t('nvHwCommentPh'))}" aria-label="${esc(t('nvHwCommentPh'))}" value="${esc(x.drafts[dk] || '')}">
            <button class="b sm" type="button" data-act="nanoReview" data-grp="${esc(g.group)}" data-team="${tm.team}" data-id="${id}" data-v="redo" data-dk="${esc(dk)}"${x.busy ? ' disabled' : ''}>↩ ${esc(t('nvReturn'))}</button>
            ${rev[id] ? `<button class="b sm link" type="button" data-act="nanoReview" data-grp="${esc(g.group)}" data-team="${tm.team}" data-id="${id}" data-v=""${x.busy ? ' disabled' : ''}>${esc(t('nvHwClear'))}</button>` : ''}</div></div>`;
      }).join('');
      const hwRow = `<div class="nlesson"><div class="row"><b>${esc(t('nvHw'))}</b><span class="small muted grow">${esc(tv('nvHwCount', { a: hwIds.length, b: tm.members.length }))}${toCheck ? ' · ' + esc(tv('nvHwToCheck', { n: toCheck })) : ''}</span>${hwIds.length ? `<button class="b sm link" type="button" data-act="nanoAns" data-v="${esc(hwKey)}" aria-expanded="${hwOpen}">${hwOpen ? '▾' : '▸'} ${esc(t('nvAnswers'))}</button>` : ''}</div>${hwOpen && hwIds.length ? `<div class="nansbox">${hwList}</div>` : ''}</div>`;
      const hwMark = (code) => { const id = hwOf(code); if (!id) return '—'; const s = hwState(id); return s === 'ok' ? '✓' : s === 'redo' ? '↩' : s === 'fixed' ? '↻' : '…'; };

      const lessonRows = LESSONS.map((n) => {
        const k = key(n);
        const canOpen = started(n) || sub['l' + n];
        const open = x.open.has(k);
        return `<div class="nlesson"><div class="row"><b>${esc(tv('nvL', { n }))}</b><span class="small muted grow">${canOpen ? fact(n) : ''}</span>${status(n)}${canOpen ? `<button class="b sm link" type="button" data-act="nanoAns" data-v="${esc(k)}" aria-expanded="${open}">${open ? '▾' : '▸'} ${esc(t('nvAnswers'))}</button>` : ''}</div>${open && canOpen ? `<div class="nansbox">${answers(n)}</div>` : ''}</div>`;
      }).join('');

      const members = tm.members.map((code, i) => {
        const mine = Object.keys(it).filter((id) => String(it[id].by) === code);
        const lastAt = mine.reduce((a, id) => Math.max(a, Number(it[id].at) || 0), 0);
        const objs = cards.filter((o) => ((o.n - 1) % size) + 1 === i + 1);
        const parts = isW2 ? W2.partsFor(size).filter((p) => W2.partOwner2(p.id, size) === i + 1).map((p) => p.id)
          : PARTS.map((p, k) => [p, k]).filter(([, k]) => ownerOf(k, size) === i + 1).map(([p]) => p.id);
        const test = isW2 ? testOf(code) : null;
        const part = (isW2 ? [tv('nvTest', { a: test ? W2.testScore(test) : '—', b: W2.TEST.length })] : [])
          .concat([tv(isW2 ? 'nvTech' : 'nvObj', { a: objs.filter((o) => (isW2 ? W2.techFilled(v(o.id)) : objectFilled(v(o.id)))).length, b: objs.length })])
          .concat(parts.length ? [tv('nvParts', { a: parts.filter(has).length, b: parts.length })] : [])
          .concat(hwIds.length ? [t('nvHwShort') + ' ' + hwMark(code)] : []).join(' · ');
        // Роль участника в проекте — та же, что сайт показывает студенту (по порядку вступления в команду).
        const role = ROLES[W2.roleIndex(i + 1, size, weekNo)];
        return `<tr><td class="num">${i + 1}</td>${attCell(code)}<td class="nm">${x.who(code)}<div class="small role">${esc(x.tr(role.name))}</div></td><td>${presence(g, code, lastAt)}</td><td class="small muted">${esc(part)}</td><td>${teamSelect(g, code, tm.team)}</td></tr>`;
      }).join('');

      const sp = lot && lot[tm.team] && tm.members.includes(lot[tm.team]) ? lot[tm.team] : '';
      const speaker = sp ? `<p class="nspeaker"><span class="small muted">${esc(t('nvSpeaker'))}</span> <b>${x.who(sp)}</b> <span class="small muted">· ${esc(tv('nvMemberNo', { n: tm.members.indexOf(sp) + 1 }))} · ${esc(x.tr(ROLES[W2.roleIndex(tm.members.indexOf(sp) + 1, size, weekNo)].name))}</span></p>` : '';
      return `<article class="card pad nteam"><div class="row"><h3 class="grow">${esc(tv('nvTeamN', { n: tm.team }))} <span class="small muted">${tm.members.length}${cfg ? ' / ' + cfg.size : ''}</span></h3>
          <select data-ndrug="${tm.team}" data-grp="${esc(g.group)}" aria-label="${esc(rt('drug'))}"${x.busy ? ' disabled' : ''}><option value="">${esc(t('nvNoDrug'))}</option>${DRUGS.map((y) => `<option value="${y.id}"${tm.drug === y.id ? ' selected' : ''}>${esc(x.tr(y.name))}</option>`).join('')}</select></div>
        ${speaker}${tm.members.length ? `<div class="scroll"><table class="nmem"><thead><tr><th>№</th>${attOn ? `<th class="att">${esc(t('nvAttCol'))}</th>` : ''}<th class="nm">${esc(t('nvMember'))} · ${esc(t('nvRole'))}</th><th>${esc(t('nvNow'))}</th><th>${esc(t('nvPart'))}</th><th>${esc(t('nvTeamCol'))}</th></tr></thead><tbody>${members}</tbody></table></div>` : ''}
        ${lessonRows}${hwRow}</article>`;
    };

    const idleHtml = idle.length ? `<article class="card pad nteam"><h3>${esc(t('nvIdle'))} <span class="small muted">${idle.length}</span></h3>
        <div class="scroll"><table class="nmem"><tbody>${idle.map((code) => `<tr>${attCell(code)}<td class="nm">${x.who(code)}</td><td>${presence(g, code, 0)}</td><td>${teamSelect(g, code, 0)}</td></tr>`).join('')}</tbody></table></div></article>` : '';

    return `<section class="ngroup"><div class="row nhead"><h2 class="grow">${esc(g.group)}</h2><span class="small muted">${esc(summary)}</span></div>
      ${controls}
      <div class="nteams">${g.teams.filter((tm) => tm.members.length || Object.keys(tm.work || {}).length || tm.drug).map(teamHtml).join('')}${idleHtml}</div>
      ${!live.length && !idle.length ? `<p class="small muted">${esc(t('nvNoOne'))}</p>` : ''}</section>`;
  };

  const weekTabs = `<div class="nweeks" role="group" aria-label="${esc(t('nvWeekPick'))}">${BUILT.map((w) => `<button class="b sm${w === WEEK ? ' on' : ''}" type="button" data-act="nanoWeek" data-v="${w}" aria-pressed="${w === WEEK}"><b>${esc(tv('nvWeek', { n: w.slice(1) }))}</b> <span class="small">${esc(x.tr(WEEK_NAMES[+w.slice(1) - 1]))}</span></button>`).join('')}</div>`;
  // Советы ролям (вторая неделя): то, что сайт показывает каждой роли, — чтобы преподаватель видел это у себя.
  const rolesOn = x.open.has('roles');
  const rolesBlock = isW2 ? `<article class="card pad nroles"><div class="row"><b class="grow">${esc(t('nvRoles'))}</b><button class="b sm link" type="button" data-act="nanoAns" data-v="roles" aria-expanded="${rolesOn}">${rolesOn ? '▾' : '▸'} ${esc(t(rolesOn ? 'nvHide' : 'nvShow'))}</button></div>${rolesOn ? `<div class="scroll"><table class="nans"><thead><tr><th>${esc(t('nvRole'))}</th><th>${esc(tv('nvL', { n: 1 }))}</th><th>${esc(tv('nvL', { n: 2 }))}</th><th>${esc(tv('nvL', { n: 3 }))}: ${esc(rt('cardTitle'))}</th><th>${esc(rt('signsTitle'))}</th></tr></thead><tbody>${ROLES.map((r) => `<tr><th>${esc(x.tr(r.name))}</th><td>${esc(x.tr(W2.ROLE_DUTY[r.id][1]))}</td><td>${esc(x.tr(W2.ROLE_DUTY[r.id][2]))}</td><td>${esc(x.tr(W2.ROLE_CARDS[r.id].fact))}<br><b>${esc(x.tr(W2.ROLE_CARDS[r.id].stance))}</b></td><td>${esc(x.tr(W2.ROLE_CARDS[r.id].sign))}</td></tr>`).join('')}</tbody></table></div>` : ''}</article>` : '';
  return weekTabs + rolesBlock + (x.old ? `<div class="note warn">${esc(t('nvOld'))}</div>` : `<p class="small muted">${esc(t('nvLessonsNote'))}</p>`) + groups.map(groupHtml).join('');
}
