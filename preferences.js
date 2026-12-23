// Settings that belong to you rather than to one story. Every chat keeps its own
// copy, and a chat that was never saved starts from the copy saved last in your
// SillyTavern account, so the blocks, fields, switches, story currencies and
// Writing Check options you chose carry over to new chats. What the check ignores does
// not, for it names the phrasings of one story, and tracked story data never does.
export const PREFERENCES_KEY = 'radiance-within:preferences';
// Each SillyTavern account keeps its own copy; PREFERENCES_KEY is the one earlier versions
// shared between accounts.
export const preferencesKey = account => `${PREFERENCES_KEY}:${account}`;
const EXACT = new Set([
  'addons.color', 'onomatopoeia.enabled',
  'blockStack.order', 'blockStack.custom', 'blockFields.bonds', 'blockFields.sheet',
  'bonds.tracking', 'world.tracking', 'inventory.tracking', 'world.off', 'world.clockRuns', 'world.currencies',
  'notebook.maxTruths', 'notebook.tracking',
  'bodyState.enabled', 'bodyState.tracking', 'questState.tracking', 'familyTree.enabled', 'familyTree.tracking', 'npcRelations.enabled', 'npcRelations.tracking', 'abilities.enabled', 'abilities.tracking',
  'reputation.enabled', 'reputation.tracking', 'rivalState.enabled', 'rivalState.tracking',
  'seeds.enabled', 'seeds.planting',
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
