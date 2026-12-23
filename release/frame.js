// The live frame: a Chat Completion preset with the same layout as the fixed release, whose
// cards hold one SillyTavern macro each instead of the text. The extension fills every macro
// from the active engine version in each request (Megumin's slot filling, done through
// SillyTavern's macro step so its token count and history trimming see the full text).
import { markers, hostPrompts, storyTypes } from './contract.js';
import { SLOTS, macroName } from './engine-format.js';

export const frameName = 'Radiance Within Live';
const prefix = 'radiance-within-live-';
export const frameIdentifier = key => prefix + key;
// Cards the person may switch on or off in Prompt Manager without leaving the frame.
export const optionalCards = Object.freeze(new Set([frameIdentifier('prefill')]));

// `without` leaves slot cards out, to rebuild the frame an earlier Radiance Within installed.
export function buildFramePreset({ without = [] } = {}) {
  const prompts = [];
  const order = [];
  function host(identifier, enabled = true) {
    if (Object.hasOwn(markers, identifier)) prompts.push({ identifier, name: markers[identifier], system_prompt: true, marker: true });
    else prompts.push({ identifier, name: hostPrompts[identifier], system_prompt: true, role: 'system', content: '' });
    order.push({ identifier, enabled });
  }
  function slot({ key, label, role }) {
    const identifier = frameIdentifier(key);
    prompts.push({ identifier, name: label, role, system_prompt: false, content: `{{${macroName(key)}}}`,
      injection_position: 0, injection_trigger: [...storyTypes] });
    // Megumin ships its prefill card switched off; it is meant for models that accept a prefill.
    order.push({ identifier, enabled: key !== 'prefill' });
  }
  const where = place => SLOTS.filter(item => item.where === place && !without.includes(item.key)).forEach(slot);
  host('main');
  where('front');
  Object.keys(markers).forEach(key => host(key));
  host('enhanceDefinitions', false);
  host('nsfw', false);
  host('jailbreak');
  where('back');
  where('tail');
  return {
    prompts, prompt_order: [{ character_id: 100001, order }],
    assistant_prefill: '', assistant_impersonation: '', send_if_empty: '',
    new_chat_prompt: '', new_group_chat_prompt: '', new_example_chat_prompt: '',
    continue_nudge_prompt: '[Continue your last message without repeating its original content.]',
    group_nudge_prompt: '[Write the next reply only as {{char}}.]',
    impersonation_prompt: '[Write the next reply as {{user}}.]',
    continue_prefill: false, wi_format: '{0}', scenario_format: '{{scenario}}', personality_format: '{{personality}}',
  };
}

// Which slot cards are switched on in the saved preset, in send order.
export function enabledSlots(settings) {
  const order = settings?.prompt_order?.[0]?.order;
  if (!Array.isArray(order)) return [];
  const on = new Set(order.filter(row => row?.enabled).map(row => row.identifier));
  return SLOTS.filter(slot => on.has(frameIdentifier(slot.key))).map(slot => slot.key);
}

// The same exact comparison the fixed release uses, except for the optional cards' switch.
export function matchesPreset(active, canonical, optional = new Set()) {
  if (!active || typeof active !== 'object') return false;
  const wanted = canonical.prompt_order[0];
  if (!Array.isArray(active.prompt_order) || active.prompt_order.length !== 1 ||
    String(active.prompt_order[0]?.character_id) !== String(wanted.character_id)) return false;
  const actual = active.prompt_order[0].order;
  if (!Array.isArray(actual) || actual.length !== wanted.order.length ||
    !wanted.order.every((row, index) => row.identifier === actual[index]?.identifier &&
      (optional.has(row.identifier) ? typeof actual[index]?.enabled === 'boolean' : row.enabled === actual[index]?.enabled))) return false;
  if (!Array.isArray(active.prompts) || active.prompts.length !== canonical.prompts.length) return false;
  if (Object.keys(canonical).some(key => !['prompts', 'prompt_order'].includes(key) && active[key] !== canonical[key])) return false;
  return canonical.prompts.every(prompt => {
    const matches = active.prompts.filter(p => p.identifier === prompt.identifier);
    if (matches.length !== 1) return false;
    const saved = matches[0];
    return saved.role === prompt.role && saved.content === prompt.content &&
      Boolean(saved.marker) === Boolean(prompt.marker) && saved.system_prompt === prompt.system_prompt &&
      !saved.extension && !saved.position && !saved.forbid_overrides &&
      (saved.injection_position ?? 0) === (prompt.injection_position ?? 0) &&
      JSON.stringify(saved.injection_trigger ?? []) === JSON.stringify(prompt.injection_trigger ?? []);
  });
}

export function matchesFrame(settings) {
  return matchesPreset(settings, buildFramePreset(), optionalCards);
}

// Cards added to the frame after its first release. A frame that matches an
// earlier build exactly was installed by an older Radiance Within, not edited:
// it needs one reinstall to gain the new slots.
export const ADDED_SLOTS = Object.freeze(['dialogueColor']);
export function matchesOlderFrame(settings) {
  return !matchesFrame(settings) && matchesPreset(settings, buildFramePreset({ without: ADDED_SLOTS }), optionalCards);
}
