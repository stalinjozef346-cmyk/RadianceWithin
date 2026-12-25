// A change on a page takes what the story reported so far into the stored records. The newest of
// those replies can still be swiped, rewritten or deleted. So a record also notes what that one
// reply had changed (<name>.before = { index, keys, values }), and once none of the reply's
// updates is in the chat any more, those changes are taken back out. What the player changed
// stays, and whatever stands in the chat now counts again. The World State keeps its own
// (world.before in world-model.js).

// The stored values each tracker's replies change.
const PARTS = {
  bonds: ['bonds.people'], questState: ['questState.records'], abilities: ['abilities.items'], seeds: ['seeds.items'], rivalState: ['rivalState.data'],
  bodyState: ['bodyState.regions', 'bodyState.organs', 'bodyState.trackers', 'bodyState.armor'], reputation: ['reputation.audiences', 'reputation.records'],
  familyTree: ['familyTree.bots'], npcRelations: ['npcRelations.data'], notebook: ['demo.notebook'],
};
export const LAST_REPLY_PARTS = Object.freeze(Object.keys(PARTS));
export const lastReplyDefaults = Object.freeze(Object.fromEntries(LAST_REPLY_PARTS.map(name => [`${name}.before`, null])));

const isRecord = value => !!value && typeof value === 'object' && !Array.isArray(value);
// The saved form of a value whatever the order of its fields: saving writes them in an order of its own.
const written = value => JSON.stringify(value, (key, item) => isRecord(item) ? Object.fromEntries(Object.keys(item).sort().map(name => [name, item[name]])) : item);
const same = (a, b) => a === b || written(a) === written(b);
// List entries by what names them; entries without a name by all they hold.
function keyed(list) {
  const map = new Map();
  for (const item of Array.isArray(list) ? list : []) {
    const base = isRecord(item) && (item.id ?? item.name) !== undefined ? `id:${item.id ?? item.name}` : `is:${written(item)}`;
    let key = base;
    for (let n = 2; map.has(key); n++) key = `${base}#${n}`;
    map.set(key, item);
  }
  return map;
}
// had: with that reply, was: without it, now: as it stands after the player's own changes.
export function takeBack(had, was, now) {
  if (same(had, now)) return was;
  if (same(had, was)) return now;
  if (Array.isArray(had) && Array.isArray(was) && Array.isArray(now)) {
    const [h, w, n] = [had, was, now].map(keyed), out = [];
    for (const [key, item] of n) {
      if (!h.has(key)) out.push(item);
      else if (w.has(key)) out.push(takeBack(h.get(key), w.get(key), item));
      // The reply brought it in: it goes, unless the player has changed it since.
      else if (!same(h.get(key), item)) out.push(item);
    }
    let at = 0;
    for (const [key, item] of w) { if (!h.has(key) && !n.has(key)) out.splice(Math.min(at, out.length), 0, item); at++; }
    return out;
  }
  if (isRecord(had) && isRecord(was) && isRecord(now)) {
    const out = {};
    for (const key of new Set([...Object.keys(now), ...Object.keys(was)])) {
      const value = takeBack(had[key], was[key], now[key]);
      if (value !== undefined) out[key] = value;
    }
    return out;
  }
  return now;
}
// Only the entries of a list, and the parts of a record, that the reply changed are kept.
function changes(had, was) {
  if (isRecord(had) && isRecord(was)) {
    const out = { had: {}, was: {} };
    for (const key of new Set([...Object.keys(had), ...Object.keys(was)])) if (!same(had[key], was[key])) { const part = changes(had[key], was[key]); if (part.had !== undefined) out.had[key] = part.had; if (part.was !== undefined) out.was[key] = part.was; }
    return out;
  }
  if (!Array.isArray(had) || !Array.isArray(was)) return { had, was };
  const h = keyed(had), w = keyed(was), out = { had: [], was: [] }, parts = new Map();
  for (const [key, item] of h) {
    const old = w.get(key);
    if (!w.has(key)) out.had.push(item);
    else if (!same(item, old)) {
      // Of a whole family only what changed in it, not every portrait twice.
      const part = isRecord(item) && isRecord(old) ? changes(item, old) : { had: item, was: old }, name = isRecord(item) ? item.id !== undefined ? { id: item.id } : { name: item.name } : null;
      parts.set(key, name ? { ...name, ...part.was } : part.was); out.had.push(name ? { ...name, ...part.had } : part.had);
    }
  }
  for (const [key, item] of w) if (!h.has(key)) out.was.push(item); else if (parts.has(key)) out.was.push(parts.get(key));
  return out;
}

// The Family Tree and NPC Relationships know the last reply taken in by this note alone.
const tailed = (values, name) => Object.hasOwn(values, `${name}.tailIndex`);
// The values to go on from. replies: every update of this tracker in the chat, hidden ones too;
// null while the tracker is paused or the chat was not read, when nothing is taken back.
export function sinceLast(values, name, replies) {
  const before = values?.[`${name}.before`];
  if (!isRecord(before) || !Array.isArray(before.keys) || !isRecord(before.values) || !Array.isArray(replies) || replies.some(reply => before.keys.includes(reply?.key))) return values;
  const out = { ...values, [`${name}.before`]: null, ...(tailed(values, name) ? { [`${name}.tailIndex`]: -1, [`${name}.tailKeys`]: [] } : {}) };
  const taken = values[`${name}.absorbed`];
  if (Array.isArray(taken)) out[`${name}.absorbed`] = taken.filter(key => !before.keys.includes(key));
  for (const part of PARTS[name]) if (isRecord(before.values[part])) out[part] = takeBack(before.values[part].had, before.values[part].was, values[part]);
  return out;
}
// The notes for a change of the player's own: which replies the stored records hold from now on,
// and what the newest one changed. valuesOf(replies): the stored values with those replies counted.
export function takeReplies(values, name, replies, valuesOf, max = 20000) {
  if (!Array.isArray(replies)) return {};
  const from = sinceLast(values, name, replies), patch = {};
  for (const key of ['before', 'tailIndex', 'tailKeys', 'absorbed']) if (from[`${name}.${key}`] !== values[`${name}.${key}`]) patch[`${name}.${key}`] = from[`${name}.${key}`];
  if (!replies.length) { for (const part of PARTS[name]) if (from[part] !== values[part]) patch[part] = from[part]; return patch; }
  const index = Math.max(...replies.map(reply => reply.index)), keys = replies.filter(reply => reply.index === index).map(reply => reply.key).slice(-16);
  const known = from[`${name}.before`], taken = from[`${name}.absorbed`];
  let before = known;
  // Already taken in with an earlier change: what it did is known, and the stored records hold both.
  if (!known || !keys.some(key => known.keys.includes(key))) {
    const had = valuesOf(replies), was = valuesOf(replies.filter(reply => reply.index !== index));
    before = { index, keys, values: Object.fromEntries(PARTS[name].filter(part => !same(had[part], was[part])).map(part => [part, structuredClone(changes(had[part], was[part]))])) };
  }
  return { ...patch, [`${name}.absorbed`]: [...new Set([...(Array.isArray(taken) ? taken : []), ...replies.map(reply => reply.key)])].slice(-max), ...(tailed(values, name) ? { [`${name}.tailIndex`]: index, [`${name}.tailKeys`]: keys } : {}), [`${name}.before`]: before };
}
// Two entries made one: the same is done to what the newest reply had changed, so once that reply is
// swiped away the joined entry stands as it would without it. remake(values): the parts as they become.
export function remade(values, name, remake) {
  const now = remake(values), before = values[`${name}.before`];
  if (!isRecord(before) || !isRecord(before.values)) return now;
  const was = remake(sinceLast(values, name, [])), notes = { ...before.values };
  for (const part of PARTS[name]) if (Object.hasOwn(now, part)) { if (same(now[part], was[part])) delete notes[part]; else notes[part] = structuredClone(changes(now[part], was[part])); }
  return { ...now, [`${name}.before`]: { ...before, values: notes } };
}
// What the player took out of the records leaves the note too: nothing of it is kept anywhere.
export function forget(values, name) {
  const before = values?.[`${name}.before`];
  if (!isRecord(before) || !isRecord(before.values)) return {};
  const without = (had, was, now) => {
    if (isRecord(had) && isRecord(was)) { const out = { had: { ...had }, was: { ...was } }; for (const key of Object.keys(had)) if (Object.hasOwn(was, key)) ({ had: out.had[key], was: out.was[key] } = without(had[key], was[key], now?.[key])); return out; }
    if (!Array.isArray(had) || !Array.isArray(was)) return { had, was };
    const h = keyed(had), w = keyed(was), here = keyed(now), gone = key => h.has(key) && !here.has(key), inside = new Map([...h].filter(([key, item]) => !gone(key) && isRecord(item) && isRecord(w.get(key))).map(([key, item]) => [key, without(item, w.get(key), here.get(key))]));
    return { had: [...h].filter(([key]) => !gone(key)).map(([key, item]) => inside.get(key)?.had ?? item), was: [...w].filter(([key]) => !gone(key)).map(([key, item]) => inside.get(key)?.was ?? item) };
  };
  return { [`${name}.before`]: { ...before, values: Object.fromEntries(Object.entries(before.values).map(([part, note]) => [part, without(note.had, note.was, values[part])])) } };
}
// A saved note, checked for its shape; the trackers check the records themselves whenever they read them.
export function normalizeLastReply(value, name, goodKey) {
  if (!isRecord(value) || !Number.isSafeInteger(value.index) || value.index < 0 || !Array.isArray(value.keys) || !isRecord(value.values)) return null;
  const keys = value.keys.filter(key => typeof key === 'string' && goodKey.test(key)).slice(0, 32);
  const kept = PARTS[name].filter(part => isRecord(value.values[part]) && value.values[part].had && value.values[part].was).map(part => [part, { had: value.values[part].had, was: value.values[part].was }]);
  return keys.length ? { index: value.index, keys, values: Object.fromEntries(kept) } : null;
}
