// The story language and your character's pronouns for the presets that have no [[tag]] for
// them: Radiance Within Live, the fixed presets, and a Megumin preset without one of the two.
import { missingRules } from './story-language.js';
import { selectedMode } from './release-runtime.js';
import { attachStorySlot } from './native-story-slot.js';

const SLOT = 'radiance-within:story-language';

export function attachLanguage({ getContext, currentScope, storage, isReleaseSelected }) {
  function rules(scope, type) {
    if (!scope || currentScope() !== scope) return '';
    const ctx = getContext();
    try { return missingRules(JSON.parse(storage.getItem(scope))?.values, { settings: ctx.chatCompletionSettings, tagged: selectedMode(ctx) === 'megumin', type }); } catch { return ''; }
  }
  // A rule that changed after the reply started no longer goes out with it.
  const isOn = (scope, kind, sent) => { const rule = rules(scope, kind); return sent === undefined ? !!rule : rule === sent; };
  return attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn, write: rules });
}
