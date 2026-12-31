// The story language and your character's pronouns for the presets that have no [[tag]] for
// them: Radiance Within Live, the fixed presets, and a Megumin preset without one of the two.
// In an English story what is left to say is that the trackers are in English too, for a player
// who writes in another language.
import { roomsOn } from './native-rooms.js';
import { missingRules } from './story-language.js';
import { selectedMode } from './release-runtime.js';
import { attachStorySlot } from './native-story-slot.js';
import { SYSTEMS, systemOn } from './ui/systems.js';
import { panelBlocks } from './ui/reply-panels.js';

const SLOT = 'radiance-within:story-language';
// The systems that ask a reply for nothing in words of its own.
const SILENT = new Set(['writing', 'sounds']);
const writesTrackers = values => SYSTEMS.some(system => !SILENT.has(system.id) && (system.id === 'layout' ? roomsOn(values) : systemOn(values, system.id))) || panelBlocks(values).length > 0;

export function attachLanguage({ getContext, currentScope, storage, isReleaseSelected }) {
  function rules(scope, type) {
    if (!scope || currentScope() !== scope) return '';
    const ctx = getContext();
    try {
      const values = JSON.parse(storage.getItem(scope))?.values;
      return missingRules(values, { settings: ctx.chatCompletionSettings, tagged: selectedMode(ctx) === 'megumin', type, trackers: writesTrackers(values) });
    } catch { return ''; }
  }
  // A rule that changed after the reply started no longer goes out with it.
  const isOn = (scope, kind, sent) => { const rule = rules(scope, kind); return sent === undefined ? !!rule : rule === sent; };
  return attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn, write: rules });
}
