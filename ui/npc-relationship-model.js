// How the people around the player stand with each other: records, their rules,
// and the two views on them (everything, and what the player's character knows).
// What the story reports is read and added in relations-tracking.js.
const metadata = entries => Object.freeze(entries.map(entry => Object.freeze(entry)));
export const RELATIONSHIP_LIMITS = Object.freeze({ actors: 60, connections: 80, events: 40, name: 160, role: 160, note: 9000, tie: 60, storyTime: 120, source: 400, summary: 1600, why: 6000, title: 160, sequence: 1000000, removed: 60, totalChars: 800000 });
export const RELATIONSHIP_BONDS = metadata([
  { id: 'acquaintances', label: 'Acquaintances' }, { id: 'friends', label: 'Friends' },
  { id: 'close_friends', label: 'Close friends' }, { id: 'interest', label: 'Love interest' }, { id: 'colleagues', label: 'Colleagues' },
  { id: 'family', label: 'Family' }, { id: 'courting', label: 'Dating' },
  { id: 'partners', label: 'Couple' }, { id: 'engaged', label: 'Engaged' },
  { id: 'married', label: 'Married' }, { id: 'separated', label: 'Separated' },
  { id: 'former_partners', label: 'Broken up' }, { id: 'allies', label: 'Allies' },
  { id: 'mentor', label: 'Mentor and student' }, { id: 'service', label: 'Master and servant' },
  { id: 'rivals', label: 'Rivals' }, { id: 'enemies', label: 'Enemies' }, { id: 'other', label: 'Connected' },
]);
// This page is about love and nothing else: the steps of a romance, and its end.
// The other bonds above are only there to read what older saves hold.
export const LOVE_STEPS = Object.freeze(['interest', 'courting', 'partners', 'engaged', 'married']);
export const LOVE_BONDS = Object.freeze([...LOVE_STEPS, 'separated', 'former_partners']);
export const isLove = bond => LOVE_BONDS.includes(bond);
// A pair with everything before their romance left out, or null when there is none.
export function onlyLove(connection) {
  if (isLove(connection.baseline.state.bond) && connection.events.every(event => isLove(event.state.bond))) return connection;
  const moments = [{ ...connection.baseline, sequence: 0 }, ...connection.events.filter(event => event.kind !== 'discovery')], first = moments.find(moment => isLove(moment.state.bond));
  if (!first) return null;
  const baseline = { visibility: first.visibility, storyTime: first.storyTime, source: first.source, state: { ...first.state } };
  // Friends after a romance: it is over.
  const over = state => isLove(state.bond) ? state : { bond: 'former_partners', tone: state.tone, summary: state.summary };
  const events = connection.events.filter(event => event.kind === 'discovery' ? event.asOf >= first.sequence && isLove(event.state.bond) : event.sequence > first.sequence).map(event => ({ ...event, asOf: event.asOf === first.sequence ? 0 : event.asOf, state: over(event.state) }));
  return { ...connection, baseline, events };
}
export const RELATIONSHIP_TONES = metadata([
  { id: 'warm', label: 'Warm' }, { id: 'steady', label: 'Steady' },
  { id: 'strained', label: 'Strained' }, { id: 'conflict', label: 'In conflict' },
  { id: 'distant', label: 'Distant' }, { id: 'reconciling', label: 'Reconciling' },
]);
export const RELATIONSHIP_EVENT_KINDS = metadata([
  { id: 'friendship', label: 'Friendship' }, { id: 'commitment', label: 'Love' },
  { id: 'conflict', label: 'Quarrel' }, { id: 'repair', label: 'Made up' },
  { id: 'separation', label: 'Breakup' }, { id: 'life_event', label: 'Life event' },
  { id: 'discovery', label: 'Found out' },
]);
export const RELATIONSHIP_KNOWLEDGE = metadata([
  { id: 'met', label: 'Met your character' }, { id: 'heard_of', label: 'Heard of, not met' },
  { id: 'unknown', label: 'Unknown to your character' },
]);

const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const reserved = new Set(['__proto__', 'prototype', 'constructor']);
const choices = entries => new Set(entries.map(entry => entry.id));
const bonds = choices(RELATIONSHIP_BONDS), tones = choices(RELATIONSHIP_TONES);
const kinds = choices(RELATIONSHIP_EVENT_KINDS);
const origins = new Set(['manual', 'example', 'story']), visibilities = new Set(['known', 'offscreen']);
// Same rule as Quests: control and text-direction characters are invisible and
// can reorder a name on screen. Saves and imports refuse them; recovery removes them.
const HIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
const HIDDEN_ALL = new RegExp(HIDDEN.source, 'g');
export const hasHiddenRelationshipText = value => typeof value === 'string' && HIDDEN.test(value);
// Zero-width characters alone do not make a name or a required answer.
export const isBlankRelationshipText = value => !String(value ?? '').replace(/[\s\u200B-\u200D\u2060\uFEFF]/g, '');
const number = value => value.toLocaleString('en-US');
const empty = () => ({ actors: [], connections: [] });
export const relationshipDefaults = Object.freeze({ 'npcRelations.data': Object.freeze({ actors: Object.freeze([]), connections: Object.freeze([]) }) });

function reject(message, strict) { if (strict) throw new TypeError(message); return null; }
function identifier(value, label, strict) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value) && !reserved.has(value)
    ? value : reject(`${label} needs a safe, nonempty identifier.`, strict);
}
function text(value, max, label, strict, required = false) {
  if (typeof value !== 'string') return reject(`${label} must be text.`, strict);
  if (strict && HIDDEN.test(value)) return reject(`${label} contains hidden control or text-direction characters. Remove them and try again.`, strict);
  const result = value.replace(HIDDEN_ALL, '').trim();
  if (isBlankRelationshipText(result)) return required ? reject(`${label} cannot be empty.`, strict) : '';
  return result.length <= max ? result : reject(`${label} is limited to ${number(max)} characters.`, strict);
}
function field(record, key, max, label, strict, required = false) {
  return text(own(record, key) ? record[key] : '', max, label, strict, required);
}
// Recovery clears a bad optional note and keeps the record it belongs to.
function optionalField(record, key, max, label, strict) {
  const value = field(record, key, max, label, strict);
  return value === null ? '' : value;
}
function option(value, values, label, strict) {
  return typeof value === 'string' && values.has(value) ? value : reject(`${label} needs a supported option.`, strict);
}
function integer(value, minimum, maximum, label, strict) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum && value <= maximum
    ? value : reject(`${label} needs a whole number from ${number(minimum)} to ${number(maximum)}.`, strict);
}
// Records from before a person, a pair and a change each had one note kept
// several boxes. Their text stays, as one note.
const OLD_NOTES = {
  actor: [['personality', 'Personality'], ['likes', 'Likes'], ['dislikes', 'Dislikes'], ['values', 'Values'], ['goals', 'Goals'], ['boundaries', 'Boundaries'], ['availability', 'Availability']],
  context: [['sharedContext', ''], ['compatibility', 'What brings them together'], ['tensions', 'What pulls them apart'], ['constraints', 'Limits']],
  basis: [['cause', ''], ['opportunity', ''], ['compatibility', ''], ['agency', ''], ['continuity', '']],
};
function noteOf(item, key, max, label, strict, old, fields) {
  if (own(item, key)) return field(item, key, max, label, strict);
  const said = isRecord(old) ? fields.map(([name, title]) => typeof old[name] === 'string' && old[name].trim() ? `${title ? `${title}: ` : ''}${old[name].trim()}` : '').filter(Boolean).join(' ') : '';
  return said.replace(HIDDEN_ALL, '').slice(0, max).trim();
}
function list(input, key, maximum, label, noun, strict) {
  const value = own(input, key) ? input[key] : [];
  if (!Array.isArray(value)) { reject(`${label} must be a list.`, strict); return []; }
  if (value.length > maximum) reject(`Keep at most ${number(maximum)} ${noun}.`, strict);
  return value;
}

function normalizeActor(item, strict) {
  if (!isRecord(item)) return reject('Each person must be a record.', strict);
  const id = identifier(item.id, 'Person ID', strict);
  const name = field(item, 'name', RELATIONSHIP_LIMITS.name, 'Name', strict, true);
  const role = optionalField(item, 'role', RELATIONSHIP_LIMITS.role, 'Role in the story', strict);
  const note = noteOf(item, 'note', RELATIONSHIP_LIMITS.note, 'What drives them', strict, item, OLD_NOTES.actor) ?? '';
  const origin = own(item, 'origin') ? option(item.origin, origins, 'Person origin', strict) : item.sourceKind === 'example' ? 'example' : 'manual';
  if ([id, name, origin].includes(null)) return null;
  // What the player's character knows of them, when the story has said more than that.
  const seen = isRecord(item.seen) ? { name: optionalField(item.seen, 'name', RELATIONSHIP_LIMITS.name, 'Known name', strict) || name, role: optionalField(item.seen, 'role', RELATIONSHIP_LIMITS.role, 'Known role', strict) } : null;
  return { id, name, role, note, origin, ...(seen && (seen.name !== name || seen.role !== role) ? { seen } : {}) };
}
function normalizeStateSnapshot(item, strict) {
  if (!isRecord(item)) return reject('A relationship snapshot must be a record.', strict);
  const bond = option(item.bond, bonds, 'Relationship bond', strict);
  const tone = option(item.tone, tones, 'Relationship tone', strict);
  const summary = field(item, 'summary', RELATIONSHIP_LIMITS.summary, 'Relationship summary', strict, true);
  // What the tie is called when a plain bond says too little: "Twin sisters".
  const tie = own(item, 'tie') ? optionalField(item, 'tie', RELATIONSHIP_LIMITS.tie, 'Relationship name', strict) : '';
  return [bond, tone, summary].includes(null) ? null : { bond, tone, summary, ...(tie ? { tie } : {}) };
}
// A place used to be kept on its own; it reads as part of where the record comes from.
function sourceOf(item, label, strict) {
  const source = optionalField(item, 'source', RELATIONSHIP_LIMITS.source, label, strict), place = typeof item.location === 'string' ? item.location.replace(HIDDEN_ALL, '').trim() : '';
  return place && !source.includes(place) ? (source ? `${source} · ${place}` : place).slice(0, RELATIONSHIP_LIMITS.source).trim() : source;
}
function normalizeBaseline(item, strict) {
  if (!isRecord(item)) return reject('Each connection needs a starting relationship.', strict);
  const visibility = option(item.visibility, visibilities, 'Who knows about it', strict);
  const storyTime = optionalField(item, 'storyTime', RELATIONSHIP_LIMITS.storyTime, 'Story time', strict);
  const source = sourceOf(item, 'Source', strict), state = normalizeStateSnapshot(item.state, strict);
  return [visibility, state].includes(null) ? null : { visibility, storyTime, source, state };
}
function normalizeEvent(item, strict, { knownOnly = false } = {}) {
  if (!isRecord(item)) return reject('Each change must be a record.', strict);
  const id = identifier(item.id, 'Change ID', strict);
  const sequence = integer(item.sequence, 1, RELATIONSHIP_LIMITS.sequence, 'Change sequence', strict);
  const kind = option(item.kind, kinds, 'Kind of change', strict);
  const visibility = option(item.visibility, visibilities, 'Who knows about it', strict);
  if (knownOnly && visibility !== 'known') return null;
  const asOf = sequence === null ? null : integer(item.asOf, 0, sequence, 'As-of revision', strict);
  const title = field(item, 'title', RELATIONSHIP_LIMITS.title, 'Title', strict, true);
  const summary = field(item, 'summary', RELATIONSHIP_LIMITS.summary, 'What happened', strict, true);
  const storyTime = optionalField(item, 'storyTime', RELATIONSHIP_LIMITS.storyTime, 'Story time', strict);
  const source = sourceOf(item, 'Source', strict);
  const why = knownOnly ? '' : noteOf(item, 'why', RELATIONSHIP_LIMITS.why, 'What led to this', strict, item.basis, OLD_NOTES.basis) ?? '';
  const state = normalizeStateSnapshot(item.state, strict);
  if ([id, sequence, asOf, kind, visibility, title, summary, state].includes(null)) return null;
  if (kind === 'discovery' && visibility !== 'known') return reject('A discovery must be known to your character.', strict);
  if (kind === 'discovery' && asOf >= sequence) return reject('A discovery must describe an earlier relationship revision.', strict);
  if (kind !== 'discovery' && asOf !== sequence) return reject('A world development must describe its own sequence.', strict);
  return { id, sequence, asOf, kind, visibility, storyTime, source, title, summary, why, state };
}
function normalizeEvents(input, strict, { knownOnly = false, labelErrors = false } = {}) {
  if (!Array.isArray(input)) return reject('Relationship developments must be a list.', strict);
  if (strict && input.length > RELATIONSHIP_LIMITS.events) return reject(`Keep at most ${RELATIONSHIP_LIMITS.events} changes for a tie.`, strict);
  // Recovery order: known entries first, so private volume or duplicate IDs
  // cannot displace a valid public development; then the world entries those
  // discoveries refer to; then the newest off-screen entries, so a long journal
  // loses its oldest private history rather than its current state. Story
  // order is restored afterward.
  let candidates = input;
  if (!strict) {
    const records = input.filter(isRecord), known = records.filter(item => item.visibility === 'known');
    const referenced = new Set(known.filter(item => item.kind === 'discovery').map(item => Number(item.asOf)));
    const newestFirst = records.filter(item => item.visibility === 'offscreen').sort((p, q) => (Number(q.sequence) || 0) - (Number(p.sequence) || 0));
    candidates = [...known, ...newestFirst.filter(item => referenced.has(Number(item.sequence))), ...newestFirst.filter(item => !referenced.has(Number(item.sequence)))];
  }
  const result = [], ids = new Set(), sequences = new Set();
  for (const raw of candidates) {
    if (knownOnly && (!isRecord(raw) || raw.visibility !== 'known')) continue;
    if (result.length >= RELATIONSHIP_LIMITS.events) break;
    let event;
    try { event = normalizeEvent(raw, strict, { knownOnly }); } catch (error) {
      if (!labelErrors) throw error;
      throw new TypeError(`change ${input.indexOf(raw) + 1}: ${error.message}`);
    }
    if (!event) continue;
    if (ids.has(event.id) || sequences.has(event.sequence)) { reject('Each development needs a unique ID and sequence.', strict); continue; }
    ids.add(event.id); sequences.add(event.sequence); result.push(event);
  }
  result.sort((a, b) => a.sequence - b.sequence);
  if (knownOnly) return result;
  const worldRevisions = new Set([0, ...result.filter(event => event.kind !== 'discovery').map(event => event.sequence)]);
  return result.filter(event => {
    if (event.kind !== 'discovery' || worldRevisions.has(event.asOf)) return true;
    reject('A discovery must refer to the baseline or an earlier world development.', strict);
    return false;
  });
}
function normalizeConnection(item, strict, labelErrors = false) {
  if (!isRecord(item)) return reject('Each connection must be a record.', strict);
  const id = identifier(item.id, 'Connection ID', strict);
  if (item.aId === '') return reject('Choose the first person.', strict);
  if (item.bId === '') return reject('Choose the second person.', strict);
  const aId = identifier(item.aId, 'First person ID', strict), bId = identifier(item.bId, 'Second person ID', strict);
  if (aId && aId === bId) return reject('A tie needs two different people.', strict);
  const origin = option(item.origin, origins, 'Connection origin', strict);
  const note = noteOf(item, 'note', RELATIONSHIP_LIMITS.note, 'What to keep in mind about them', strict, item.context, OLD_NOTES.context) ?? '';
  const baseline = normalizeBaseline(item.baseline, strict);
  const events = normalizeEvents(own(item, 'events') ? item.events : [], strict, { labelErrors });
  return [id, aId, bId, origin, baseline, events].includes(null) ? null : { id, aId, bId, origin, note, baseline, events };
}
const pairKey = (aId, bId) => JSON.stringify([aId, bId].sort());
// Imported files name the part that failed ("NPC Relationships, connection 2: ...").
export function normalizeRelationshipData(data, { strict = false, labelErrors = false } = {}) {
  if (!strict || !labelErrors) return normalizeData(data, strict, false);
  try { return normalizeData(data, true, true); } catch (error) {
    throw new TypeError(error.message.startsWith('NPC Relationships') ? error.message : `NPC Relationships: ${error.message}`);
  }
}
function labelled(where, run) {
  if (!where) return run();
  try { return run(); } catch (error) {
    throw new TypeError(error.message.startsWith('change') ? `${where}, ${error.message}` : `${where}: ${error.message}`);
  }
}
function normalizeData(data, strict, labelErrors) {
  if (!isRecord(data)) { reject('NPC relationship data must be a record.', strict); return empty(); }
  const actorInput = list(data, 'actors', RELATIONSHIP_LIMITS.actors, 'People', 'people', strict);
  const connectionInput = list(data, 'connections', RELATIONSHIP_LIMITS.connections, 'Ties', 'ties', strict);
  const actors = [], actorIds = new Set();
  for (const [index, raw] of actorInput.entries()) {
    if (actors.length >= RELATIONSHIP_LIMITS.actors) break;
    const where = labelErrors ? `NPC Relationships, person ${index + 1}` : '';
    const actor = labelled(where, () => normalizeActor(raw, strict));
    if (!actor) continue;
    if (actorIds.has(actor.id)) { labelled(where, () => reject('Every person needs a unique ID.', strict)); continue; }
    actorIds.add(actor.id); actors.push(actor);
  }
  const connectionIds = new Set(), pairs = new Set(), connections = [];
  for (const [index, raw] of connectionInput.entries()) {
    if (connections.length >= RELATIONSHIP_LIMITS.connections) break;
    const where = labelErrors ? `NPC Relationships, tie ${index + 1}` : '';
    const connection = labelled(where, () => normalizeConnection(raw, strict, labelErrors));
    if (!connection) continue;
    if (!actorIds.has(connection.aId) || !actorIds.has(connection.bId)) { labelled(where, () => reject('Both people of a tie must be in the list.', strict)); continue; }
    const pair = pairKey(connection.aId, connection.bId);
    if (connectionIds.has(connection.id) || pairs.has(pair)) { labelled(where, () => reject('Two people can have only one tie.', strict)); continue; }
    connectionIds.add(connection.id); pairs.add(pair); connections.push(connection);
  }
  // What was taken out by hand, so that the story does not bring it back.
  const removed = own(data, 'removed') ? list(data, 'removed', RELATIONSHIP_LIMITS.removed, 'Removed records', 'removed records', strict).map(mark => text(mark, 240, 'A removed record', strict)).filter(Boolean).slice(-RELATIONSHIP_LIMITS.removed) : [];
  const result = { actors, connections, ...(removed.length ? { removed } : {}) };
  if (JSON.stringify(result).length > RELATIONSHIP_LIMITS.totalChars) {
    reject('The NPC relationship journal is too large. Export a copy before removing old records.', strict);
    trimOversized(result);
  }
  return result;
}
// Tolerant recovery of an oversized journal. The oldest off-screen developments
// go first, one per connection in turn, so every pair keeps its recent history
// and current state. Known records, each pair's latest world development and any
// moment a discovery refers to are kept. Only if that is not enough does the
// last resort run: keep known records (and what discoveries need), then drop
// whole connections from the end. A recovered journal never holds a dangling discovery.
function trimOversized(result) {
  const limit = RELATIONSHIP_LIMITS.totalChars;
  let size = JSON.stringify(result).length;
  const queues = result.connections.map(connection => {
    const latest = connection.events.filter(event => event.kind !== 'discovery').at(-1)?.sequence;
    const referenced = new Set(connection.events.filter(event => event.kind === 'discovery').map(event => event.asOf));
    const candidates = connection.events.filter(event => event.visibility === 'offscreen' && event.kind !== 'discovery' && event.sequence !== latest && !referenced.has(event.sequence));
    return { connection, candidates, removed: new Set() };
  });
  // Each removal saves at least the entry's own JSON, so the estimate never runs below the real size.
  for (let round = 0; size > limit; round++) {
    let progressed = false;
    for (const queue of queues) {
      const event = queue.candidates[round];
      if (!event || size <= limit) continue;
      queue.removed.add(event); size -= JSON.stringify(event).length; progressed = true;
    }
    if (!progressed) break;
  }
  for (const queue of queues) if (queue.removed.size) queue.connection.events = queue.connection.events.filter(event => !queue.removed.has(event));
  if (JSON.stringify(result).length <= limit) return;
  for (const connection of result.connections) {
    const required = new Set(connection.events.filter(event => event.kind === 'discovery' && event.visibility === 'known').map(event => event.asOf));
    connection.events = connection.events.filter(event => event.visibility === 'known' || required.has(event.sequence));
  }
  while (JSON.stringify(result).length > limit && result.connections.length) result.connections.pop();
}
function rawData(state) {
  return isRecord(state) && isRecord(state.values) && own(state.values, 'npcRelations.data') ? state.values['npcRelations.data'] : empty();
}
export function getRelationshipData(state) { return normalizeRelationshipData(rawData(state)); }
const strictData = data => normalizeRelationshipData(data, { strict: true });
export function upsertRelationshipActor(data, actor) {
  const result = strictData(data), next = normalizeActor(actor, true);
  const index = result.actors.findIndex(item => item.id === next.id);
  if (index < 0) result.actors.push(next); else result.actors[index] = next;
  return strictData(result);
}
export function addRelationshipConnection(data, connection) {
  const result = strictData(data); result.connections.push(normalizeConnection(connection, true)); return strictData(result);
}
export function appendRelationshipEvent(data, connectionId, event) {
  const result = strictData(data); identifier(connectionId, 'Connection ID', true);
  const connection = result.connections.find(item => item.id === connectionId);
  if (!connection) throw new TypeError('This tie is no longer available.');
  const next = normalizeEvent(event, true);
  if (connection.events.some(item => item.id === next.id)) throw new TypeError('This development has already been recorded.');
  const latest = Math.max(0, ...connection.events.map(item => item.sequence));
  if (next.sequence <= latest) throw new TypeError('A new development must follow the recorded sequence.');
  connection.events.push(next); return strictData(result);
}

// Your character does not know after all: of one moment, or of the whole couple. What happened stays, only
// the entries that say they found out go.
export function hideRelationship(data, connectionId, sequence = null) {
  const next = normalizeRelationshipData(data, { strict: true }), connection = next.connections.find(item => item.id === connectionId);
  if (!connection) throw new TypeError('This couple is no longer recorded.');
  const meant = asOf => sequence === null || asOf === sequence;
  if (meant(0)) connection.baseline.visibility = 'offscreen';
  connection.events = connection.events.filter(event => event.kind !== 'discovery' || !meant(event.asOf));
  for (const event of connection.events) if (event.kind !== 'discovery' && meant(event.sequence)) event.visibility = 'offscreen';
  return normalizeRelationshipData(next, { strict: true });
}

function removalTarget(value) {
  if (!isRecord(value)) throw new TypeError('Choose a relationship record to remove.');
  const kind = option(value.kind, new Set(['actor', 'connection', 'event']), 'Removal kind', true);
  const id = identifier(value.id, 'Removal target ID', true);
  const allowed = kind === 'event' ? ['kind', 'id', 'connectionId'] : ['kind', 'id'];
  if (Object.keys(value).some(key => !allowed.includes(key))) throw new TypeError('The removal target contains unsupported fields.');
  return kind === 'event' ? { kind, id, connectionId: identifier(value.connectionId, 'Connection ID', true) } : { kind, id };
}

// The impact preview and the mutation share one plan. Callers must keep this
// out-of-character operation behind their own current-view/draft checks.
function buildRemovalPlan(data, input) {
  const target = removalTarget(input), actorsById = new Map(data.actors.map(actor => [actor.id, actor]));
  let actors = [], connections = [], events = [];
  if (target.kind === 'actor') {
    const actor = actorsById.get(target.id);
    if (!actor) throw new TypeError('This person is no longer available.');
    actors = [{ id: actor.id, name: actor.name }];
    connections = data.connections.filter(item => [item.aId, item.bId].includes(actor.id));
  } else {
    const connectionId = target.kind === 'event' ? target.connectionId : target.id;
    const connection = data.connections.find(item => item.id === connectionId);
    if (!connection) throw new TypeError('This tie is no longer available.');
    if (target.kind === 'connection') connections = [connection];
    else {
      const event = connection.events.find(item => item.id === target.id);
      if (!event) throw new TypeError('This change is no longer available.');
      events = connection.events.filter(item => item.id === event.id || (event.kind !== 'discovery' && item.kind === 'discovery' && item.asOf === event.sequence))
        .map(item => ({ connectionId: connection.id, id: item.id, title: item.title, isDependent: item.id !== event.id }));
    }
  }
  if (target.kind !== 'event') events = connections.flatMap(connection => connection.events.map(event => ({ connectionId: connection.id, id: event.id, title: event.title, isDependent: true })));
  const summaries = connections.map(connection => ({ id: connection.id, aName: actorsById.get(connection.aId).name, bName: actorsById.get(connection.bId).name }));
  return { target, actors, connections: summaries, events, counts: { actors: actors.length, connections: summaries.length, events: events.length } };
}

export function planRelationshipRemoval(data, target) {
  return buildRemovalPlan(strictData(data), target);
}

export function removeRelationshipRecord(data, target) {
  const result = strictData(data), plan = buildRemovalPlan(result, target);
  const actorIds = new Set(plan.actors.map(actor => actor.id)), connectionIds = new Set(plan.connections.map(connection => connection.id));
  const eventIds = new Map();
  for (const event of plan.events) {
    if (!eventIds.has(event.connectionId)) eventIds.set(event.connectionId, new Set());
    eventIds.get(event.connectionId).add(event.id);
  }
  result.actors = result.actors.filter(actor => !actorIds.has(actor.id));
  result.connections = result.connections.filter(connection => !connectionIds.has(connection.id));
  for (const connection of result.connections) {
    const removed = eventIds.get(connection.id);
    if (removed) connection.events = connection.events.filter(event => !removed.has(event.id));
  }
  return strictData(result);
}

export const relationshipLabel = state => state?.tie || RELATIONSHIP_BONDS.find(item => item.id === state?.bond)?.label || 'Connected';
// What kind of change it was, and its headline, from the tie before and after.
const COMMITTED = new Set(['interest', 'courting', 'partners', 'engaged', 'married']), APART = new Set(['separated', 'former_partners']), BAD = new Set(['strained', 'conflict', 'distant']);
export function changeKind(before, after) {
  if (after.bond !== before.bond) {
    if (COMMITTED.has(after.bond)) return 'commitment';
    if (APART.has(after.bond)) return 'separation';
    if (['friends', 'close_friends', 'allies'].includes(after.bond)) return 'friendship';
    if (['enemies', 'rivals'].includes(after.bond)) return 'conflict';
  }
  if (after.tone === 'reconciling' || (BAD.has(before.tone) && !BAD.has(after.tone))) return 'repair';
  return BAD.has(after.tone) && after.tone !== before.tone ? 'conflict' : 'life_event';
}
const HEADLINES = { conflict: 'Trouble between them', repair: 'On better terms', life_event: 'A turn in their lives' };
export function changeTitle(before, after) {
  const name = relationshipLabel(after);
  return (after.bond !== before.bond || (after.tie && after.tie !== before.tie) ? name : HEADLINES[changeKind(before, after)] || name).slice(0, RELATIONSHIP_LIMITS.title);
}
function publicEvent(event, knownOnly) {
  // Journal revision gaps count off-screen developments. The known projection
  // has already folded revisions and ordered history before it reaches the UI.
  const revisions = knownOnly ? {} : { sequence: event.sequence, asOf: event.asOf };
  return { id: event.id, ...revisions, kind: event.kind, visibility: event.visibility, title: event.title, summary: event.summary, storyTime: event.storyTime, source: event.source, state: { ...event.state }, why: knownOnly ? '' : event.why };
}
// Taken down by the story as more than an interest: they were so before it was told.
export const alreadySo = (origin, state) => origin === 'story' && !!state && state.bond !== 'interest';
function projectedConnection(connection, knownOnly = false) {
  let chosen = !knownOnly || connection.baseline?.visibility === 'known' ? connection.baseline : null;
  let revision = chosen ? 0 : -1;
  for (const event of connection.events) {
    if (knownOnly) {
      if (event.visibility !== 'known' || event.asOf < revision) continue;
      revision = event.asOf; chosen = event;
    } else if (event.kind !== 'discovery') chosen = event;
  }
  if (!chosen) return null;
  let storyTime = chosen.storyTime;
  if (knownOnly && chosen.kind === 'discovery') {
    // Original metadata may be used only when independently known. Never read
    // an off-screen source or time merely because its revision was learned.
    if (chosen.asOf === 0 && connection.baseline?.visibility === 'known') storyTime = connection.baseline.storyTime;
    else {
      const knownOriginal = connection.events.find(event => event.kind !== 'discovery' && event.visibility === 'known' && event.sequence === chosen.asOf);
      if (knownOriginal) storyTime = knownOriginal.storyTime;
    }
  }
  // The starting record, when this view may show it (Known: only a known baseline).
  const base = connection.baseline && (!knownOnly || connection.baseline.visibility === 'known') ? connection.baseline : null;
  const start = base ? { visibility: base.visibility, storyTime: base.storyTime, source: base.source, state: { ...base.state } } : null;
  return {
    id: connection.id, aId: connection.aId, bId: connection.bId, origin: connection.origin, start,
    note: knownOnly ? '' : connection.note,
    current: { ...chosen.state, storyTime, source: chosen.source },
    history: connection.events.filter(event => !knownOnly || event.visibility === 'known').map(event => publicEvent(event, knownOnly)),
  };
}
function knownView(raw) {
  // Filter before validation, deduplication, limits, graph membership and folds.
  // Even malformed or oversized private records cannot crowd out known content.
  const actors = [], ids = new Set(), shown = new Set((Array.isArray(raw.connections) ? raw.connections : []).filter(item => isRecord(item)
    && (item.baseline?.visibility === 'known' || (Array.isArray(item.events) && item.events.some(event => event?.visibility === 'known')))).flatMap(item => [item.aId, item.bId]));
  // Only people in a tie that has something known; what drives them stays out.
  const candidates = Array.isArray(raw.actors) ? raw.actors.filter(item => isRecord(item) && shown.has(item.id)) : [];
  for (const candidate of candidates) {
    if (actors.length >= RELATIONSHIP_LIMITS.actors) break;
    const actor = normalizeActor(candidate, false);
    if (!actor || ids.has(actor.id)) continue;
    const { seen, ...shownActor } = actor;
    ids.add(actor.id); actors.push({ ...shownActor, ...(seen || {}), note: '' });
  }
  const connections = [], connectionIds = new Set(), pairs = new Set();
  for (const item of Array.isArray(raw.connections) ? raw.connections : []) {
    if (!isRecord(item) || !ids.has(item.aId) || !ids.has(item.bId) || item.aId === item.bId) continue;
    const baseline = isRecord(item.baseline) && item.baseline.visibility === 'known' ? normalizeBaseline(item.baseline, false) : null;
    const visibleEvents = Array.isArray(item.events) ? item.events.filter(event => isRecord(event) && event.visibility === 'known') : [];
    const events = normalizeEvents(visibleEvents, false, { knownOnly: true });
    if (!baseline && !events.length) continue;
    if (connections.length >= RELATIONSHIP_LIMITS.connections) break;
    const id = identifier(item.id, 'Connection ID', false), origin = option(item.origin, origins, 'Connection origin', false);
    if (!id || !origin) continue;
    const pair = pairKey(item.aId, item.bId);
    if (connectionIds.has(id) || pairs.has(pair)) continue;
    const connection = projectedConnection({ id, aId: item.aId, bId: item.bId, origin, baseline, events, note: '' }, true);
    if (!connection) continue;
    connectionIds.add(id); pairs.add(pair); connections.push(connection);
  }
  // The public limit is assessed only against public data. No private fields or
  // secret count can affect the result or its serialization for editor guards.
  let result = { mode: 'known', actors: [], connections };
  const reconcileActors = () => {
    const used = new Set(result.connections.flatMap(item => [item.aId, item.bId]));
    result.actors = actors.filter(actor => used.has(actor.id));
  };
  reconcileActors();
  while (JSON.stringify(result).length > RELATIONSHIP_LIMITS.totalChars && result.connections.length) { result.connections.pop(); reconcileActors(); }
  return result;
}
export function relationshipView(state, mode = 'overview') {
  const raw = rawData(state);
  if (!isRecord(raw)) return { mode: mode === 'overview' ? 'overview' : 'known', actors: [], connections: [] };
  if (mode !== 'overview') return knownView(raw);
  const data = normalizeRelationshipData(raw);
  return { mode: 'overview', actors: data.actors.map(actor => ({ ...actor })), connections: data.connections.map(connection => projectedConnection(connection)).filter(Boolean) };
}

export function relationshipExample() {
  const actor = (id, name, role, note) => ({ id, name, role, note, origin: 'example' });
  const actors = [
    actor('nr_example_blake', 'Blake', 'Your character’s brother', 'Likes: early walks, old maps. Dislikes: saying no. Wants: his guild charter, and a home to come back to.'),
    actor('nr_example_fiona', 'Fiona', 'Guild archivist', 'Likes: quiet evenings, straight answers. Dislikes: broken promises. Wants: to keep her work at the archive.'),
    actor('nr_example_mara', 'Mara', 'Caravan quartermaster', 'Likes: order, market days. Dislikes: being told last. Wants: a permanent post in town.'),
    actor('nr_example_dorian', 'Dorian', 'Caravan scout', 'Likes: the open road. Dislikes: arguments. Wants: to lead a long expedition.'),
  ];
  const event = (id, sequence, kind, storyTime, title, summary, bond, tone, why) => ({
    id, sequence, asOf: sequence, kind, visibility: 'offscreen', storyTime, source: 'Example', title, summary, why, state: { bond, tone, summary },
  });
  const connections = [
    {
      id: 'nr_example_blake_fiona', aId: actors[0].id, bId: actors[1].id, origin: 'example', note: 'They work on the same archive restoration for the guild.',
      baseline: { visibility: 'offscreen', storyTime: 'Late spring', source: 'Example', state: { bond: 'interest', tone: 'warm', summary: 'Blake finds reasons to stay late at the archive. Fiona saves him the good lamp.' } },
      events: [
        event('nr_bf_dating', 1, 'commitment', 'Early summer', 'Dating', 'Blake asks whether their evening walks could become dates, and Fiona agrees.', 'courting', 'warm', 'She likes people who keep turning up.'),
        event('nr_bf_conflict', 2, 'conflict', 'Late summer', 'Trouble between them', 'Blake misses an evening after taking on another route. They argue about promises, but stay together.', 'courting', 'strained', 'He overcommits; she dislikes broken plans.'),
        event('nr_bf_repair', 3, 'repair', 'Early autumn', 'On better terms', 'Blake keeps a more realistic schedule for several weeks, and Fiona starts to trust it.', 'courting', 'reconciling', 'An apology backed by what he did.'),
        event('nr_bf_married', 4, 'commitment', 'Following spring', 'Married', 'Blake and Fiona marry in a small ceremony.', 'married', 'warm', 'Their plans for work, home and family fit together.'),
      ],
    },
    {
      id: 'nr_example_mara_dorian', aId: actors[2].id, bId: actors[3].id, origin: 'example', note: 'Mara wants a stable home; Dorian wants another long expedition.',
      baseline: { visibility: 'known', storyTime: 'Last autumn', source: 'Example', state: { bond: 'partners', tone: 'steady', summary: 'Mara and Dorian were planning their next season together.' } },
      events: [
        event('nr_md_argument', 1, 'conflict', 'Midwinter', 'Trouble between them', 'Dorian commits to a distant expedition before talking to Mara, and they argue about where to build a life.', 'partners', 'conflict', 'A major decision made without her.'),
        event('nr_md_separation', 2, 'separation', 'Late winter', 'Separated', 'After several hard conversations they agree to separate.', 'separated', 'distant', 'Their plans did not fit, and neither would pretend.'),
      ],
    },
  ];
  return { actors, connections };
}
export function addRelationshipExample(data) {
  const result = strictData(data), sample = relationshipExample();
  const sampleActorIds = new Set(sample.actors.map(actor => actor.id)), sampleConnectionIds = new Set(sample.connections.map(connection => connection.id));
  const existingActors = result.actors.filter(actor => sampleActorIds.has(actor.id));
  const existingConnections = result.connections.filter(connection => sampleConnectionIds.has(connection.id));
  if (existingActors.length || existingConnections.length) {
    if (existingActors.length === sample.actors.length && existingConnections.length === sample.connections.length) return result;
    throw new TypeError('Part of this example already exists. Existing records will not be overwritten.');
  }
  result.actors.push(...sample.actors); result.connections.push(...sample.connections); return strictData(result);
}
// 'absent', 'complete' or 'partial': how much of the illustrative example is present.
// What restoring the example would add. A sample pair counts as present when
// that pair is already tracked, under any ID, because it would not be added.
export function relationshipExampleNeeds(data) {
  const current = normalizeRelationshipData(data), sample = relationshipExample();
  const actorIds = new Set(current.actors.map(actor => actor.id)), connectionIds = new Set(current.connections.map(connection => connection.id));
  const pairs = new Set(current.connections.map(connection => pairKey(connection.aId, connection.bId)));
  const actors = sample.actors.filter(actor => !actorIds.has(actor.id)).length;
  const connections = sample.connections.filter(connection => !connectionIds.has(connection.id) && !pairs.has(pairKey(connection.aId, connection.bId))).length;
  const fits = current.actors.length + actors <= RELATIONSHIP_LIMITS.actors && current.connections.length + connections <= RELATIONSHIP_LIMITS.connections;
  return { actors, connections, total: sample.actors.length + sample.connections.length, fits };
}
export function relationshipExampleStatus(data) {
  const needs = relationshipExampleNeeds(data), missing = needs.actors + needs.connections;
  return missing === 0 ? 'complete' : missing === needs.total ? 'absent' : 'partial';
}
// Adds back only the example records that are missing. Records already present,
// edited or not, are kept exactly as they are; nothing of the user's is replaced.
export function restoreRelationshipExample(data) {
  const result = strictData(data), sample = relationshipExample();
  const actorIds = new Set(result.actors.map(actor => actor.id)), connectionIds = new Set(result.connections.map(connection => connection.id));
  const pairs = new Set(result.connections.map(connection => pairKey(connection.aId, connection.bId)));
  const actors = sample.actors.filter(actor => !actorIds.has(actor.id));
  const connections = sample.connections.filter(connection => !connectionIds.has(connection.id) && !pairs.has(pairKey(connection.aId, connection.bId)));
  if (!actors.length && !connections.length) return result;
  if (result.actors.length + actors.length > RELATIONSHIP_LIMITS.actors || result.connections.length + connections.length > RELATIONSHIP_LIMITS.connections) {
    throw new TypeError(`There is no room to restore the example. It needs ${actors.length} free ${actors.length === 1 ? 'place' : 'places'} for people and ${connections.length} for ties.`);
  }
  result.actors.push(...actors); result.connections.push(...connections);
  return strictData(result);
}
