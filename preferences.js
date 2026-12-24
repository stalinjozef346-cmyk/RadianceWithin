// Settings that belong to you rather than to one story. Every chat keeps its own
// copy, and a chat that was never saved starts from the settings you changed last in your
// SillyTavern account, so the blocks, fields, switches, story currencies and
// Writing Check options you chose carry over to new chats. What the check ignores does
// not, for it names the phrasings of one story, and tracked story data never does.
export const PREFERENCES_KEY = 'radiance-within:preferences';
// Each SillyTavern account keeps its own copy; PREFERENCES_KEY is the one earlier versions
// shared between accounts.
export const preferencesKey = account => `${PREFERENCES_KEY}:${account}`;
const EXACT = new Set([
  'addons.color', 'onomatopoeia.enabled', 'story.language', 'story.pronouns',
  'blockStack.order', 'blockStack.custom', 'blockFields.bonds', 'blockFields.sheet',
  'bonds.tracking', 'world.tracking', 'inventory.tracking', 'world.off', 'world.clockRuns', 'world.currencies',
  'notebook.maxTruths', 'notebook.tracking',
  'bodyState.enabled', 'bodyState.tracking', 'questState.tracking', 'familyTree.enabled', 'familyTree.tracking', 'npcRelations.enabled', 'npcRelations.tracking', 'abilities.enabled', 'abilities.tracking',
  'reputation.enabled', 'reputation.tracking', 'rivalState.enabled', 'rivalState.tracking',
  'seeds.enabled', 'seeds.planting', 'layout.enabled',
  'writing.enabled', 'writing.note', 'writing.window',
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
// account's settings laid over its own. Story currencies stay with the chat, for each world has
// its own money. Nothing is written, so switching it off gives every chat its own settings back.
const shared = key => carried(key) && key !== 'world.currencies';
const OVERRIDE = /^blockStack\.overrides\./;
export function shareSettings(serialized, preferences) {
  let state, prefs;
  try { state = JSON.parse(serialized); prefs = JSON.parse(preferences); } catch { return serialized; }
  const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
  if (!record(state?.values) || !record(prefs)) return serialized;
  const values = state.values, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const tags = list => (Array.isArray(list) ? list : []).map(block => block?.tag).filter(tag => typeof tag === 'string' && tag);
  const kind = value => Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  const before = tags(values['blockStack.custom']);
  let changed = false;
  for (const key of Object.keys(values)) if (OVERRIDE.test(key) && shared(key) && !Object.hasOwn(prefs, key)) { delete values[key]; changed = true; }
  for (const [key, value] of Object.entries(prefs)) {
    if (!shared(key) || Object.hasOwn(values, key) && (same(values[key], value) || kind(values[key]) !== kind(value))) continue;
    if (OVERRIDE.test(key) && typeof value !== 'string') continue;
    values[key] = value; changed = true;
  }
  if (!changed) return serialized;
  // A block of your own that this chat had and the shared set does not: its tag stays hidden in older replies.
  const now = new Set(tags(values['blockStack.custom'])), gone = before.filter(tag => !now.has(tag));
  if (gone.length) values['blockStack.oldTags'] = [...new Set([...(values['blockStack.oldTags'] ?? []), ...gone])].slice(-60);
  return JSON.stringify(state);
}
