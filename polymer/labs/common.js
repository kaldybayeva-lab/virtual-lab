/** Общие помощники работ комнаты «Полимеры». */
import { L } from '../../app/i18n.js';

/** Вопрос теста или опыта: correct — индекс верного варианта. */
export const Q = (q, options, correct, why) => ({ q, options, correct, why });

/** Итоги этапа для протокола: число замечаний, их баллы, подсказки. */
export function stageResults(run, extra = {}) {
  const rem = (run && run.remarks) || [];
  const hints = (run && run.hints) || [];
  return {
    remarks: rem.length,
    points: Math.round(rem.reduce((a, r) => a + (r.points || 0), 0) * 100) / 100,
    safety: rem.filter((r) => r.severity === 'safety').length,
    critical: rem.filter((r) => r.severity === 'critical').length,
    hints: hints.length,
    ...extra,
  };
}

export const NEED_ALL = L('Ответьте на все вопросы', 'Барлық сұраққа жауап беріңіз', 'Answer every question');
export const OK = L('без замечаний', 'ескертусіз', 'no remarks');
export const WITH = L('с замечаниями', 'ескертулермен', 'with remarks');
