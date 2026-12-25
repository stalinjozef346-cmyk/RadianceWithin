// Settings that belong to you rather than to one story. Every chat keeps its own
// copy, and a chat that was never saved starts from the settings you changed last in your
// SillyTavern account, so the blocks, fields, switches and Writing Check options you chose
// carry over to new chats. What the check ignores does not, for it names the phrasings of one
// story, nor do the story currencies, for each world has its own money, and tracked story data
// never does.
import { normalizeBase, oldStarts } from './ui/bonds-model.js';

export const PREFERENCES_KEY = 'radiance-within:preferences';
// Each SillyTavern account keeps its own copy; PREFERENCES_KEY is the one earlier versions
// shared between accounts.
export const preferencesKey = account => `${PREFERENCES_KEY}:${account}`;
const EXACT = new Set([
  'addons.color', 'onomatopoeia.enabled', 'story.language', 'story.pronouns',
  'blockStack.order', 'blockStack.custom', 'blockFields.bonds', 'blockFields.sheet',
  'bonds.tracking', 'bonds.standing', 'world.tracking', 'inventory.tracking', 'world.off', 'world.clockRuns',
  'notebook.maxTruths', 'notebook.tracking',
  'bodyState.enabled', 'bodyState.tracking', 'questState.tracking', 'familyTree.enabled', 'familyTree.tracking', 'npcRelations.enabled', 'npcRelations.tracking', 'abilities.enabled', 'abilities.tracking',
  'reputation.enabled', 'reputation.tracking', 'rivalState.enabled', 'rivalState.tracking',
  'seeds.enabled', 'seeds.planting', 'layout.enabled',
  'writing.enabled', 'writing.note', 'writing.window', 'writing.own',
]);
export const carried = key => typeof key === 'string' && (EXACT.has(key) || /^blockStack\.overrides\.[^.]+\.visibility$/.test(key));

// The carried settings of one saved workspace, as text, or null.
export function preferencesOf(serialized) {
  try {
    const values = JSON.parse(serialized)?.values;
    if (!values || typeof values !== 'object' || Array.isArray(values)) return null;
    const picked = Object.fromEntries(Object.entries(values).filter(([key]) => carried(key)));
    return Object.keys(picked).length ? JSON.stringify(picked) : null;
  } catch { return null; }
}

// Whether two sets of carried settings say the same, whatever order they were written in.
export function sameSettings(a, b) {
  if (a === b) return true;
  let one, two;
  try { one = JSON.parse(a); two = JSON.parse(b); } catch { return false; }
  if (!one || !two) return one === two;
  return [...new Set([...Object.keys(one), ...Object.keys(two)])].every(key => JSON.stringify(one[key]) === JSON.stringify(two[key]));
}

// A fresh chat state with the saved preferences laid over its defaults. Only
// keys the fresh state already has, or block visibility, are taken, and only
// with a value of the same kind, so an old or damaged copy cannot break a chat.
export function withPreferences(state, serialized) {
  let prefs;
  try { prefs = JSON.parse(serialized); } catch { return state; }
  if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) return state;
  const values = state.values;
  const kind = value => Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  for (const [key, value] of Object.entries(prefs)) {
    if (!carried(key)) continue;
    if (Object.hasOwn(values, key) ? kind(values[key]) === kind(value) : /^blockStack\.overrides\./.test(key) && typeof value === 'string') values[key] = value;
  }
  return state;
}

// The same settings in every chat, when you ask for that: a chat's saved text is read with your
// account's settings laid over its own, and saved with its own ones as they were (keepOwnSettings),
// so switching it off gives every chat its own settings back.
const OVERRIDE = /^blockStack\.overrides\./;
const blockTags = list => (Array.isArray(list) ? list : []).map(block => block?.tag).filter(tag => typeof tag === 'string' && tag);
// Tags of blocks a chat no longer has stay hidden in its older replies.
function retireTags(values, before) {
  const now = new Set(blockTags(values['blockStack.custom'])), gone = before.filter(tag => !now.has(tag));
  if (gone.length) values['blockStack.oldTags'] = [...new Set([...(values['blockStack.oldTags'] ?? []), ...gone])].slice(-60);
}
// The starting values in the settings every chat shares, which later settings no longer hold: they
// are kept beside them, for the chats that were counted from them.
const startsOf = prefs => { const base = normalizeBase(prefs?.['bonds.base']); return Object.keys(base).length ? base : oldStarts(prefs?.['blockFields.bonds']); };
export function withStarts(prefs, before) {
  try {
    const base = startsOf(JSON.parse(before));
    return Object.keys(base).length ? JSON.stringify({ ...JSON.parse(prefs), 'bonds.base': base }) : prefs;
  } catch { return prefs; }
}
// The starting values a chat from before 0.5.0 counted its bonds from stay with it: the shared trackers have none.
export function keepStarts(values, prefs = {}) {
  if (Object.hasOwn(values, 'bonds.base')) return;
  for (const base of [startsOf(prefs), oldStarts(values['blockFields.bonds'])]) {
    if (Object.keys(base).length) { values['bonds.base'] = base; return; }
  }
}
export function shareSettings(serialized, preferences) {
  let state, prefs;
  try { state = JSON.parse(serialized); prefs = JSON.parse(preferences); } catch { return serialized; }
  const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
  if (!record(state?.values) || !record(prefs)) return serialized;
  const values = state.values, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const kind = value => Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  const before = blockTags(values['blockStack.custom']);
  let changed = false;
  keepStarts(values, prefs);
  for (const key of Object.keys(values)) if (OVERRIDE.test(key) && carried(key) && !Object.hasOwn(prefs, key)) { delete values[key]; changed = true; }
  for (const [key, value] of Object.entries(prefs)) {
    if (!carried(key) || Object.hasOwn(values, key) && (same(values[key], value) || kind(values[key]) !== kind(value))) continue;
    if (OVERRIDE.test(key) && typeof value !== 'string') continue;
    values[key] = value; changed = true;
  }
  if (!changed) return serialized;
  retireTags(values, before);
  return JSON.stringify(state);
}
// A chat's text with its settings put back to these, its own.
export function keepOwnSettings(serialized, settings) {
  let state, own;
  try { state = JSON.parse(serialized); own = JSON.parse(settings); } catch { return serialized; }
  if (!own || typeof own !== 'object' || !state?.values) return serialized;
  const before = blockTags(state.values['blockStack.custom']);
  state.values = { ...Object.fromEntries(Object.entries(state.values).filter(([key]) => !carried(key))), ...own };
  retireTags(state.values, before);
  return JSON.stringify(state);
}
