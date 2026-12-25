// Where in the chat something happened: the number of a message, counted from 1. The records of a
// chat that goes on from another one ("Continue in a new chat", next-chat.js) also hold numbers
// below zero: that many messages before its first one. So how long ago something was still counts.
export const isPlace = value => Number.isSafeInteger(value) && value > -1e7;
export const placeText = (at, word = 'Reply') => at < 0 ? 'Earlier chat' : `${word} ${at}`;

const PLACES = new Set(['at', 'addedAt', 'updatedAt', 'seenAt', 'awayAt', 'plantedAt', 'knownAt', 'endedAt', 'turn']);
const NAMED = /^Reply (\d{1,7})( of this chat)?$/, KEEPS = 2000;
// The parts of a workspace that are made from replies, and how the values of each begin.
const PARTS = Object.freeze({ world: ['world.', 'inventory.', 'demo.world.'], bonds: ['bonds.'], questState: ['questState.'], bodyState: ['bodyState.'], abilities: ['abilities.'], familyTree: ['familyTree.'],
  npcRelations: ['npcRelations.'], reputation: ['reputation.'], rivalState: ['rivalState.'], notebook: ['notebook.', 'demo.notebook'], seeds: ['seeds.'] });

// The values for a chat whose first message is this chat's message `from` (counted from 0).
// length: how many messages this chat has; a larger number is no place in it but a date.
export function movedPlaces(values, from, length) {
  // 0 is no place, so the last message left behind shares one with the player's before it.
  const move = at => at > from || at < 0 ? at - from : Math.min(-1, at - from);
  const walk = value => {
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, PLACES.has(key) && isPlace(item) && item !== 0 && item <= length ? move(item) : walk(item)]));
    const said = typeof value === 'string' ? NAMED.exec(value) : null;
    return !said ? value : Number(said[1]) > from ? `Reply ${said[1] - from}${said[2] ?? ''}` : `Reply ${said[1]} of the chat before`;
  };
  const out = { ...values };
  for (const [name, prefixes] of Object.entries(PARTS)) {
    for (const key of Object.keys(values)) if (prefixes.some(prefix => key.startsWith(prefix))) out[key] = walk(values[key]);
    // What the last reply taken in had changed can only be taken back where that reply is.
    const before = out[`${name}.before`], tail = out[`${name}.tailIndex`], taken = out[`${name}.absorbed`];
    if (before) out[`${name}.before`] = before.index >= from ? { ...before, index: before.index - from } : null;
    if (Number.isSafeInteger(tail) && tail >= 0) { out[`${name}.tailIndex`] = tail >= from ? tail - from : -1; if (tail < from) out[`${name}.tailKeys`] = []; }
    if (Array.isArray(taken)) out[`${name}.absorbed`] = taken.slice(-KEEPS);
  }
  if (Number.isSafeInteger(out['world.savedAt']) && out['world.savedAt'] > 0) out['world.savedAt'] = Math.max(0, out['world.savedAt'] - from);
  return out;
}
