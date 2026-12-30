// A change on a page takes what the story reported so far into the stored records. The newest of
// those replies can still be swiped, rewritten or deleted. So a record also notes what that one
// reply had changed (<name>.before = { index, keys, values }), and once none of the reply's
// updates is in the chat any more, those changes are taken back out. What the player changed
// stays, and whatever stands in the chat now counts again. The replies before it have a note of the
// same kind (before.earlier), for going back further than one reply: a few of them, not the whole
// chat. The World State keeps its own (world.before in world-model.js).
export const TAKE_BACK_MAX = 4;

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
// What a group calls the player is one thing: its words, and whether they are kind, never come from two.
const WHOLE = new Set(['nickname']);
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
      const value = WHOLE.has(key) && !same(had[key], now[key]) && !same(had[key], was[key]) ? now[key] : takeBack(had[key], was[key], now[key]);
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
    for (const key of new Set([...Object.keys(had), ...Object.keys(was)])) if (!same(had[key], was[key])) { const part = WHOLE.has(key) ? { had: had[key], was: was[key] } : changes(had[key], was[key]); if (part.had !== undefined) out.had[key] = part.had; if (part.was !== undefined) out.was[key] = part.was; }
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
const isNote = note => isRecord(note) && Array.isArray(note.keys) && isRecord(note.values);
// The values without the newest reply taken in.
function withoutLast(values, name) {
  const before = values[`${name}.before`], earlier = isNote(before.earlier) ? before.earlier : null;
  const out = { ...values, [`${name}.before`]: earlier, ...(tailed(values, name) ? { [`${name}.tailIndex`]: earlier?.index ?? -1, [`${name}.tailKeys`]: earlier?.keys ?? [] } : {}) };
  const taken = values[`${name}.absorbed`];
  if (Array.isArray(taken)) out[`${name}.absorbed`] = taken.filter(key => !before.keys.includes(key));
  for (const part of PARTS[name]) if (isRecord(before.values[part])) out[part] = takeBack(before.values[part].had, before.values[part].was, values[part]);
  return out;
}
// The values to go on from. replies: every update of this tracker in the chat, hidden ones too;
// null while the tracker is paused or the chat was not read, when nothing is taken back.
export function sinceLast(values, name, replies) {
  if (!Array.isArray(replies) || !isNote(values?.[`${name}.before`])) return values;
  const here = new Set(replies.map(reply => reply?.key));
  let out = values;
  while (isNote(out[`${name}.before`]) && !out[`${name}.before`].keys.some(key => here.has(key))) out = withoutLast(out, name);
  return out;
}
// The same number of notes at most, whatever they were added to.
const upTo = (note, left) => !isNote(note) || left < 1 ? null : note.earlier ? { ...note, earlier: upTo(note.earlier, left - 1) } : note;
// The notes for a change of the player's own: which replies the stored records hold from now on,
// and what the newest one changed. valuesOf(replies): the stored values with those replies counted.
export function takeReplies(values, name, replies, valuesOf, max = 20000) {
  if (!Array.isArray(replies)) return {};
  const from = sinceLast(values, name, replies), patch = {};
  for (const key of ['before', 'tailIndex', 'tailKeys', 'absorbed']) if (from[`${name}.${key}`] !== values[`${name}.${key}`]) patch[`${name}.${key}`] = from[`${name}.${key}`];
  if (!replies.length) { for (const part of PARTS[name]) if (from[part] !== values[part]) patch[part] = from[part]; return patch; }
  const known = from[`${name}.before`], taken = from[`${name}.absorbed`], held = new Set(Array.isArray(taken) ? taken : []);
  const places = [...new Set(replies.map(reply => reply.index))].sort((a, b) => b - a), keysAt = index => replies.filter(reply => reply.index === index).map(reply => reply.key).slice(-16);
  const index = places[0], keys = keysAt(index);
  // The newest replies one by one, down to one that was taken in with an earlier change: what that
  // one did is known (or not kept any more), and the stored records hold both.
  const noteFrom = (at, had, left) => {
    const own = at < places.length && left > 0 ? keysAt(places[at]) : [];
    if (!own.length || (isNote(known) && own.some(key => known.keys.includes(key)))) return own.length ? upTo(known, left) : null;
    if (at > 0 && own.every(key => held.has(key))) return null;
    const was = valuesOf(replies.filter(reply => reply.index < places[at]));
    const note = { index: places[at], keys: own, values: Object.fromEntries(PARTS[name].filter(part => !same(had[part], was[part])).map(part => [part, structuredClone(changes(had[part], was[part]))])) };
    const earlier = noteFrom(at + 1, was, left - 1);
    return earlier ? { ...note, earlier } : note;
  };
  const before = isNote(known) && keys.some(key => known.keys.includes(key)) ? known : noteFrom(0, valuesOf(replies), TAKE_BACK_MAX);
  return { ...patch, [`${name}.absorbed`]: [...new Set([...(Array.isArray(taken) ? taken : []), ...replies.map(reply => reply.key)])].slice(-max), ...(tailed(values, name) ? { [`${name}.tailIndex`]: index, [`${name}.tailKeys`]: keys } : {}), [`${name}.before`]: before };
}
// Two entries made one: the same is done to what the newest replies had changed, so once one is
// swiped away the joined entry stands as it would without it. remake(values): the parts as they become.
export function remade(values, name, remake) {
  const now = remake(values);
  const noteOf = (from, had) => {
    const before = from[`${name}.before`];
    if (!isNote(before)) return null;
    const without = withoutLast(from, name), was = remake(without), notes = { ...before.values };
    for (const part of PARTS[name]) if (Object.hasOwn(had, part)) { if (same(had[part], was[part])) delete notes[part]; else notes[part] = structuredClone(changes(had[part], was[part])); }
    return { ...before, values: notes, ...(before.earlier ? { earlier: noteOf(without, was) } : {}) };
  };
  const before = noteOf(values, now);
  return before ? { ...now, [`${name}.before`]: before } : now;
}
// The notes after something in the records got another name or scale: change(list) is made in each.
export function renoted(values, name, part, change) {
  const noteOf = note => !isNote(note) ? null : { ...note, values: note.values[part] ? { ...note.values, [part]: { had: change(note.values[part].had), was: change(note.values[part].was) } } : note.values, ...(note.earlier ? { earlier: noteOf(note.earlier) } : {}) };
  const before = noteOf(values[`${name}.before`]);
  return before ? { [`${name}.before`]: before } : {};
}
// What the player took out of the records leaves the note too: nothing of it is kept anywhere.
export function forget(values, name) {
  if (!isNote(values?.[`${name}.before`])) return {};
  const without = (had, was, now) => {
    if (isRecord(had) && isRecord(was)) { const out = { had: { ...had }, was: { ...was } }; for (const key of Object.keys(had)) if (Object.hasOwn(was, key)) ({ had: out.had[key], was: out.was[key] } = without(had[key], was[key], now?.[key])); return out; }
    if (!Array.isArray(had) || !Array.isArray(was)) return { had, was };
    const h = keyed(had), w = keyed(was), here = keyed(now), gone = key => h.has(key) && !here.has(key), inside = new Map([...h].filter(([key, item]) => !gone(key) && isRecord(item) && isRecord(w.get(key))).map(([key, item]) => [key, without(item, w.get(key), here.get(key))]));
    return { had: [...h].filter(([key]) => !gone(key)).map(([key, item]) => inside.get(key)?.had ?? item), was: [...w].filter(([key]) => !gone(key)).map(([key, item]) => inside.get(key)?.was ?? item) };
  };
  // What an earlier reply brought and a later one took away again is no removal of the player's.
  const noteOf = from => {
    const before = from[`${name}.before`];
    if (!isNote(before)) return null;
    const note = { ...before, values: Object.fromEntries(Object.entries(before.values).map(([part, item]) => [part, without(item.had, item.was, from[part])])) };
    return before.earlier ? { ...note, earlier: noteOf(withoutLast({ ...from, [`${name}.before`]: note }, name)) } : note;
  };
  return { [`${name}.before`]: noteOf(values) };
}
// A saved note, checked for its shape; the trackers check the records themselves whenever they read them.
export function normalizeLastReply(value, name, goodKey, left = TAKE_BACK_MAX) {
  if (left < 1 || !isRecord(value) || !Number.isSafeInteger(value.index) || value.index < 0 || !Array.isArray(value.keys) || !isRecord(value.values)) return null;
  const keys = value.keys.filter(key => typeof key === 'string' && goodKey.test(key)).slice(0, 32);
  const kept = PARTS[name].filter(part => isRecord(value.values[part]) && value.values[part].had && value.values[part].was).map(part => [part, { had: value.values[part].had, was: value.values[part].was }]);
  if (!keys.length) return null;
  const earlier = normalizeLastReply(value.earlier, name, goodKey, left - 1);
  return { index: value.index, keys, values: Object.fromEntries(kept), ...(earlier && earlier.index < value.index ? { earlier } : {}) };
}
