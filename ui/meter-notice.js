// The notice under a reply that tired you, drained your mana, or gave all of it back: one stroke of a brush,
// green for Stamina and blue for Mana, paler the less is left, with one line of how it feels and how much
// there is. Stamina breathes, with a pair of lungs beside it; mana runs out of a crystal. Which reply has
// one, and what it says, is told in ui/meter-alerts.js; the pictures are in ui/assets.
// Pure: no DOM, no host. host-character-state.js puts it under the reply.
import { esc } from './ui.js';

const NAMES = { stamina: 'Stamina State', mana: 'Mana State' };
const LINE = { stamina: '<i><i></i></i>', mana: '<i></i><i></i>' }, SPARKS = '<i class="radiance-meter-sparks"><i></i><i></i><i></i><i></i><i></i></i>';

// news: what one reply did, as [{ kind, stage, percent, text }].
export function renderMeterNotices(news) {
  return (news ?? []).map(({ kind, stage, percent, text }) => `<div class="radiance-meter-notice is-${kind} is-${stage}"><i class="radiance-meter-paint"></i><i class="radiance-meter-icon"><i></i></i><i class="radiance-meter-haze"></i>${kind === 'mana' ? SPARKS : ''}<i class="radiance-meter-screen"></i><i class="radiance-meter-line">${LINE[kind]}</i><p>${esc(text)}</p><small>${NAMES[kind]} • ${Number(percent)}%</small></div>`).join('');
}
