/**
 * ph-quiz — обычные вопросы шага (как quiz), а на стенде — фото по теме (step.frame; нет кадра — заглушка step.wait).
 */
import quiz from '../../../app/steps/quiz.js';
import { stage, meta } from './photo.js';

export default {
  type: 'ph-quiz',
  init: (step, ctx) => quiz.init(step, ctx),
  render(step, ctx) {
    const node = quiz.render(step, ctx);
    const fr = meta(`frames.${step.frame}`);
    ctx.stand = stage({ base: fr ? fr.file : null, wait: fr ? null : step.wait, label: step.title }).el;
    return node;
  },
  hints: quiz.hints ? (step, ctx) => quiz.hints(step, ctx) : undefined,
  bind: quiz.bind ? (el, step, ctx) => quiz.bind(el, step, ctx) : undefined,
};
