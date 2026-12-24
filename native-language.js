// The story language and your character's pronouns for the presets that have no [[tag]] for
// them: Radiance Within Live, the fixed presets, and a Megumin preset without one of the two.
import { missingRules } from './story-language.js';
import { selectedMode } from './release-runtime.js';

const SLOT = 'radiance-within:story-language';

export function attachLanguage({ getContext, currentScope, storage, isReleaseSelected }) {
  const { eventSource, eventTypes, event_types } = getContext();
  const types = eventTypes ?? event_types;
  const listeners = [];
  let epoch = 0, slot = false, owner = null, disposed = false;
  const on = (key, fn) => { if (types?.[key]) { listeners.push([types[key], fn]); eventSource.on(types[key], fn); } };
  function rules(scope, type) {
    if (!scope || currentScope() !== scope) return '';
    const ctx = getContext();
    try { return missingRules(JSON.parse(storage.getItem(scope))?.values, { settings: ctx.chatCompletionSettings, tagged: selectedMode(ctx) === 'megumin', type }); } catch { return ''; }
  }
  function clear() {
    epoch++;
    owner = null;
    if (slot) { slot = false; getContext().setExtensionPrompt(SLOT, '', -1, 0, false, 0); }
  }
  async function start(type, options, dryRun) {
    if (dryRun !== false) return;
    clear();
    const kind = type || 'normal';
    // A group's automatic turns are story replies too, and need the language like any other.
    if (!['normal', 'swipe', 'regenerate', 'continue'].includes(kind) || options?.quiet_prompt || options?.quietToLoud || options?.signal?.aborted) return;
    const scope = currentScope(), chat = getContext().chat, version = epoch, rule = rules(scope, kind);
    const current = () => !disposed && version === epoch && getContext().chat === chat && !options?.signal?.aborted && rules(scope, kind) === rule;
    if (!rule || !current()) return;
    try {
      if (await isReleaseSelected() !== true || !current()) return;
      owner = { scope, kind, rule }; slot = true;
      getContext().setExtensionPrompt(SLOT, rule, 1, 0, false, 0, async () => current() && await isReleaseSelected() === true && current());
    } catch { if (version === epoch) clear(); }
  }
  on('GENERATION_STARTED', start);
  for (const type of ['CHAT_COMPLETION_SETTINGS_READY', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED']) on(type, clear);
  return {
    // A changed setting takes effect with the next reply.
    refresh() { if (slot && rules(owner.scope, owner.kind) !== owner.rule) clear(); },
    dispose() { disposed = true; clear(); for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn); },
  };
}
