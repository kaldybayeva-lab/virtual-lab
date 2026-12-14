/**
 * Комната страницы. Лаборатория органики — lab.html (по умолчанию), «Полимеры» — polymer.html с <html data-room="polymer">.
 * Движок app/ общий: от комнаты зависят список работ (labs/manifest.js), доступ и заявка (app/api.js),
 * название дисциплины на главной (app/i18n.js) и знак на главной (app/ui/pages.js).
 */
export const ROOM = (globalThis.document && globalThis.document.documentElement && globalThis.document.documentElement.dataset.room) || 'organic';

/** Ключ хранилища, свой у каждой комнаты (у органики — прежний, чтобы ничего не потерялось). */
export const roomKey = (key) => (ROOM === 'organic' ? key : `${key}_${ROOM}`);

/** Вводное занятие (инструктаж): у органики — lab-00, у других комнат — работа с признаком briefing. */
export const isBriefing = (lab) => !!lab && (lab.briefing === true || lab.id === 'lab-00');
