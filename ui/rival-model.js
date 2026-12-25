import { validEmbeddedPortrait } from './portrait-model.js';
import { isFormerTie } from './family-model.js';
import { isPlace } from './message-place.js';

// Rival proposals, accepted rivals and what happened with each of them.
// Suitability assessment, lore retrieval and off-screen simulation belong to
// the future native adapter. This model never creates a rival automatically.
const metadata = entries => Object.freeze(entries.map(entry => Object.freeze(entry)));
export const RIVAL_LIMITS = Object.freeze({
  proposals: 8, established: 12, events: 80, sources: 12,
  dismissedTriggers: 256, id: 80, shortText: 160, profileText: 1200,
  groundingText: 1200, sourceLabel: 160, sourceReference: 400, sourceNote: 1200,
  eventTitle: 160, eventSummary: 1600, storyTime: 120, eventSource: 400,
  basisText: 1200, deltaText: 1200, portraitChars: 90000,
  totalPortraitChars: 1200000, portraitFileBytes: 6000000,
  portraitPixels: 40000000, totalChars: 1500000,
});
export const RIVAL_APPROACHES = metadata([
  { id: 'friendly', label: 'Friendly rivalry' },
  { id: 'envious', label: 'Envious' },
  { id: 'hostile', label: 'Hostile' },
  { id: 'friendship', label: 'Seeking friendship' },
]);
export const RIVAL_PROFILE_FIELDS = metadata([
  { id: 'name', label: 'Name', required: true, max: 160 },
  { id: 'age', label: 'Age', required: false, max: 160 },
  { id: 'pronouns', label: 'Pronouns', required: false, max: 160 },
  { id: 'species', label: 'Species', required: true, max: 160 },
  { id: 'appearance', label: 'Appearance', required: true, max: 1200 },
  { id: 'clothing', label: 'Clothing & equipment', required: true, max: 1200 },
  { id: 'occupation', label: 'Occupation', required: true, max: 160 },
  { id: 'affiliation', label: 'Affiliation', required: false, max: 160 },
  { id: 'personality', label: 'Personality', required: true, max: 1200 },
  { id: 'values', label: 'Values', required: true, max: 1200 },
  { id: 'goals', label: 'Independent goals', required: true, max: 1200 },
  { id: 'skills', label: 'Skills & capabilities', required: true, max: 1200 },
  { id: 'weaknesses', label: 'Weaknesses & limits', required: true, max: 1200 },
  { id: 'voice', label: 'Voice & mannerisms', required: false, max: 1200 },
]);
export const RIVAL_GROUNDING_FIELDS = metadata([
  { id: 'setting', label: 'Setting & lore', max: 1200 },
  { id: 'location', label: 'Current location', max: 1200 },
  { id: 'playerContext', label: 'Player context', max: 1200 },
  { id: 'knownReputation', label: 'Reputation they can know', max: 1200 },
  { id: 'knownSkills', label: 'Skills they have seen', max: 1200 },
  { id: 'opportunity', label: 'Why now', max: 1200 },
  { id: 'motive', label: 'Personal motive', max: 1200 },
  { id: 'connection', label: 'Plausible connection', max: 1200 },
  { id: 'powerFit', label: 'Capability & balance', max: 1200 },
  { id: 'loreLimits', label: 'Lore boundaries', max: 1200 },
]);
export const RIVAL_SOURCE_TYPES = metadata([
  { id: 'scene', label: 'Story scene' },
  { id: 'lorebook', label: 'Lorebook entry' },
  { id: 'character_card', label: 'Character card' },
  { id: 'public_report', label: 'Public report' },
  { id: 'user', label: 'User-provided context' },
  { id: 'example', label: 'Illustrative example' },
]);
// An existing character (card, lorebook, NPC cast, family) can become a rival
// too. Their biography is never copied: the proposal links to where they come
// from and records what set the rivalry up in the story.
export const RIVAL_EXISTING_SOURCES = metadata([
  { id: 'character_card', label: 'Character card' },
  { id: 'lorebook', label: 'Lorebook entry' },
  { id: 'npc', label: 'NPC Relationships cast' },
  { id: 'family', label: 'Family Tree member' },
  { id: 'story', label: 'Character from the story so far' },
]);
export const RIVAL_RELATIONSHIPS = metadata([
  { id: 'none', label: 'No relationship yet' },
  { id: 'acquaintance', label: 'Acquaintance' },
  { id: 'friend', label: 'Friend' },
  { id: 'colleague', label: 'Classmate, teammate or colleague' },
  { id: 'mentor', label: 'Mentor, student or senior' },
  { id: 'family', label: 'Family' },
  { id: 'romantic', label: 'Romantic partner' },
]);
export const RIVAL_BASES = metadata([
  { id: 'declared', label: 'Declared a rivalry or challenge' },
  { id: 'envy', label: 'Envies your accomplishments' },
  { id: 'competition', label: 'Competing for the same goal' },
  { id: 'grudge', label: 'Holds a grudge' },
  { id: 'opposition', label: 'Opposed goals or beliefs' },
]);
// A rivalry with an existing character starts as one of these; "seeking
// friendship" is not a rivalry with someone already in the story.
export const RIVAL_EXISTING_APPROACHES = Object.freeze(['friendly', 'envious', 'hostile']);
export const RIVAL_PARTNER_REFUSAL = 'A romantic partner cannot become a rival. Playful competition between partners stays part of their relationship.';
export const RIVAL_EVENT_KINDS = metadata([
  { id: 'encounter', label: 'Encounter' }, { id: 'contest', label: 'Contest' }, { id: 'training', label: 'Training' },
  { id: 'relationship', label: 'Relationship' }, { id: 'aid', label: 'Aid' },
  { id: 'conflict', label: 'Conflict' }, { id: 'revelation', label: 'Discovery' },
  { id: 'loss', label: 'Loss' }, { id: 'sacrifice', label: 'Sacrifice' },
]);
export const RIVAL_ROLES = metadata([
  { id: 'unknown', label: 'Unknown' }, { id: 'rival', label: 'Rival' },
  { id: 'ally', label: 'Ally' }, { id: 'antagonist', label: 'Antagonist' },
  { id: 'villain', label: 'Villain' },
]);
export const RIVAL_CONDITIONS = metadata([
  { id: 'unknown', label: 'Unknown' }, { id: 'active', label: 'Active' },
  { id: 'injured', label: 'Injured' }, { id: 'missing', label: 'Missing' },
  { id: 'deceased', label: 'Dead' }, { id: 'retired', label: 'Rivalry over' },
]);

const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const reserved = new Set(['__proto__', 'prototype', 'constructor']);
const choices = entries => new Set(entries.map(entry => entry.id));
const approaches = choices(RIVAL_APPROACHES);
const knownApproaches = new Set(['unknown', ...approaches]);
const origins = new Set(['manual', 'example', 'story']);
const sourceTypes = choices(RIVAL_SOURCE_TYPES);
const eventKinds = choices(RIVAL_EVENT_KINDS);
const roles = choices(RIVAL_ROLES);
const conditions = choices(RIVAL_CONDITIONS);
const visibilities = new Set(['known', 'hidden']);
const existingSources = choices(RIVAL_EXISTING_SOURCES);
const relationships = choices(RIVAL_RELATIONSHIPS);
const bases = choices(RIVAL_BASES);
const existingApproaches = new Set(RIVAL_EXISTING_APPROACHES);
const basisFields = ['cause', 'opportunity', 'capability', 'continuity'];
// An existing character keeps their own card or lore, and the moment that set the
// rivalry up is its ground, so the grounding of a new character is optional there.
const deltaTextFields = ['skills', 'appearance', 'affiliation', 'lastSeen'];
const deltaFields = new Set(['approach', 'role', 'condition', ...deltaTextFields]);
const emptyData = () => ({ proposals: [], established: [], dismissedTriggers: [] });
export const rivalDefaults = Object.freeze({
  'rivalState.data': Object.freeze({
    proposals: Object.freeze([]), established: Object.freeze([]), dismissedTriggers: Object.freeze([]),
  }),
});

function reject(message, strict) {
  if (strict) throw new TypeError(message);
  return null;
}
function identifier(value, label, strict) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value) && !reserved.has(value)
    ? value : reject(`${label} needs a safe, nonempty identifier.`, strict);
}
function option(value, values, label, strict) {
  return typeof value === 'string' && values.has(value)
    ? value : reject(`${label} needs a supported option.`, strict);
}
function text(value, max, label, strict, required = false) {
  if (typeof value !== 'string') return reject(`${label} must be text.`, strict);
  const clean = value.trim();
  if (required && !clean) return reject(`${label} cannot be empty.`, strict);
  return clean.length <= max ? clean : reject(`${label} is limited to ${max} characters.`, strict);
}
function field(item, key, max, label, strict, required = false) {
  return text(own(item, key) ? item[key] : '', max, label, strict, required);
}
export function normalizeRivalPortrait(value, { strict = false } = {}) {
  if (value === '' || validEmbeddedPortrait(value, RIVAL_LIMITS.portraitChars)) return value;
  reject('The rival picture needs a complete embedded PNG, JPEG or WebP within the picture size and dimension limits.', strict);
  return '';
}
function textSection(value, fields, label, strict) {
  const input = value === undefined ? {} : value;
  if (!isRecord(input)) return reject(`${label} must be a record.`, strict);
  const result = {};
  for (const spec of fields) {
    const clean = field(input, spec.id, spec.max, spec.label, strict);
    if (clean === null) return null;
    result[spec.id] = clean;
  }
  return result;
}
function normalizeSources(value, strict) {
  if (!Array.isArray(value) || value.length > RIVAL_LIMITS.sources) {
    return reject(`Sources must be a list of at most ${RIVAL_LIMITS.sources} references.`, strict);
  }
  const result = [];
  for (const source of value) {
    // Reject the containing record, not just one relationship/source that may
    // change the apparent justification for accepting a character.
    if (!isRecord(source)) return reject('Each source must be a record.', strict);
    const kind = option(source.kind, sourceTypes, 'Source type', strict);
    const label = field(source, 'label', RIVAL_LIMITS.sourceLabel, 'Source label', strict);
    const reference = field(source, 'reference', RIVAL_LIMITS.sourceReference, 'Source reference', strict);
    const note = field(source, 'note', RIVAL_LIMITS.sourceNote, 'Source note', strict);
    if ([kind, label, reference, note].includes(null)) return null;
    result.push({ kind, label, reference, note });
  }
  return result;
}
function normalizeGrounding(value, strict) {
  const result = textSection(value, RIVAL_GROUNDING_FIELDS, 'Grounding', strict);
  if (!result) return null;
  const sources = normalizeSources(isRecord(value) && own(value, 'sources') ? value.sources : [], strict);
  return sources ? { ...result, sources } : null;
}

// Existing characters: where they come from, how they relate to the player
// and what set the rivalry up. Drafts may leave the choices blank.
function normalizeExisting(value, strict) {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) { reject('Existing character details must be a record.', strict); return undefined; }
  const choice = (key, values, name) => {
    const raw = own(value, key) ? value[key] : '';
    return raw === '' ? '' : option(raw, values, name, strict);
  };
  const source = option(value.source, existingSources, 'Where the existing character comes from', strict);
  const relationship = choice('relationship', relationships, 'Relationship to your character');
  const basis = choice('basis', bases, 'What set up the rivalry');
  const reference = field(value, 'reference', RIVAL_LIMITS.sourceReference, 'Where to find them', strict);
  const moment = field(value, 'moment', RIVAL_LIMITS.profileText, 'What they said or did', strict);
  if ([source, relationship, basis, reference, moment].includes(null)) return undefined;
  return { source, reference, relationship, basis, moment };
}
export const isExistingRival = record => isRecord(record?.existing);

// Only fixed labels are returned: never echo biography, source, trigger or
// private-event contents in form errors or public completeness indicators.
export function rivalProposalIssues(proposal) {
  if (!isRecord(proposal)) return ['Create a proposal before accepting.'];
  const issues = [];
  const profile = isRecord(proposal.profile) ? proposal.profile : {};
  const grounding = isRecord(proposal.grounding) ? proposal.grounding : {};
  const existing = isRecord(proposal.existing) ? proposal.existing : null;
  for (const spec of RIVAL_PROFILE_FIELDS) {
    const value = own(profile, spec.id) ? profile[spec.id] : '';
    // An existing character's biography lives in their own source; only the name is needed here.
    const required = existing ? spec.id === 'name' : spec.required;
    if (typeof value !== 'string' || value.trim().length > spec.max) issues.push(`Check ${spec.label.toLowerCase()} before accepting.`);
    else if (required && !value.trim()) issues.push(`Add ${spec.label.toLowerCase()} before accepting.`);
  }
  if (existing) {
    if (!existingSources.has(existing.source)) issues.push('Choose where the existing character comes from.');
    if (typeof existing.reference !== 'string' || !existing.reference.trim()) issues.push('Add where to find the existing character before accepting.');
    if (!relationships.has(existing.relationship)) issues.push('Choose their relationship to your character before accepting.');
    else if (existing.relationship === 'romantic') issues.push(RIVAL_PARTNER_REFUSAL);
    if (!bases.has(existing.basis)) issues.push('Choose what set up the rivalry before accepting.');
    if (typeof existing.moment !== 'string' || !existing.moment.trim()) issues.push('Describe what they said or did in the story that set up the rivalry before accepting.');
    if (approaches.has(proposal.approach) && !existingApproaches.has(proposal.approach)) issues.push('A rivalry with an existing character starts as a friendly rivalry, envious or hostile.');
  }
  for (const spec of RIVAL_GROUNDING_FIELDS) {
    const value = own(grounding, spec.id) ? grounding[spec.id] : '';
    if (typeof value !== 'string' || value.trim().length > spec.max) issues.push(`Check ${spec.label.toLowerCase()} before accepting.`);
    else if (!existing && !value.trim()) issues.push(`Add ${spec.label.toLowerCase()} before accepting.`);
  }
  if (!approaches.has(proposal.approach)) issues.push('Choose an initial approach before accepting.');
  const sources = grounding.sources;
  if (!Array.isArray(sources) || (!existing && !sources.length)) issues.push('Add at least one source before accepting.');
  else if (sources.length > RIVAL_LIMITS.sources) issues.push(`Keep at most ${RIVAL_LIMITS.sources} source references.`);
  else {
    if (sources.some(source => !isRecord(source) || !sourceTypes.has(source.kind))) {
      issues.push('Choose a supported type for every source.');
    }
    if (sources.some(source => !isRecord(source) || !['label', 'reference'].every(key =>
      typeof source[key] === 'string' && source[key].trim()
      && source[key].trim().length <= (key === 'label' ? RIVAL_LIMITS.sourceLabel : RIVAL_LIMITS.sourceReference)))) {
      issues.push('Complete the label and reference for every source before accepting.');
    }
    if (sources.some(source => isRecord(source) && own(source, 'note')
      && (typeof source.note !== 'string' || source.note.trim().length > RIVAL_LIMITS.sourceNote))) {
      issues.push('Check the source notes before accepting.');
    }
  }
  return issues;
}

function normalizeProposal(item, strict, noun = 'Proposal') {
  if (!isRecord(item)) return reject(`Each ${noun.toLowerCase()} must be a record.`, strict);
  const id = identifier(item.id, `${noun} ID`, strict);
  const triggerId = identifier(item.triggerId, 'Opportunity ID', strict);
  const origin = option(item.origin, origins, `${noun} origin`, strict);
  const profile = textSection(item.profile, RIVAL_PROFILE_FIELDS, 'Character profile', strict);
  const portrait = normalizeRivalPortrait(own(item, 'portrait') ? item.portrait : '', { strict });
  const approach = option(item.approach, approaches, 'Initial approach', strict);
  const grounding = normalizeGrounding(item.grounding, strict);
  const existing = normalizeExisting(own(item, 'existing') ? item.existing : null, strict);
  if ([id, triggerId, origin, profile, approach, grounding].includes(null) || existing === undefined) return null;
  // An existing character's details stay in their own source: only the name is kept.
  if (existing) for (const spec of RIVAL_PROFILE_FIELDS) {
    if (spec.id === 'name' || !profile[spec.id]) continue;
    if (strict) throw new TypeError('An existing character’s details stay in their own card, lorebook entry or record. Only their name is stored here.');
    profile[spec.id] = '';
  }
  return existing ? { id, triggerId, origin, existing, profile, portrait, approach, grounding } : { id, triggerId, origin, profile, portrait, approach, grounding };
}
function normalizeDelta(value, strict) {
  const input = value === undefined ? {} : value;
  if (!isRecord(input)) return reject('Event changes must be a record.', strict);
  if (Object.keys(input).some(key => !deltaFields.has(key))) {
    return reject('Story events can update only the allowed known-state fields, never the approved profile.', strict);
  }
  const result = {};
  for (const [key, values] of [['approach', knownApproaches], ['role', roles], ['condition', conditions]]) {
    if (!own(input, key)) continue;
    const clean = option(input[key], values, `Event ${key}`, strict);
    if (clean === null) return null;
    result[key] = clean;
  }
  for (const key of deltaTextFields) {
    if (!own(input, key)) continue;
    const clean = text(input[key], RIVAL_LIMITS.deltaText, `Event ${key}`, strict);
    if (clean === null) return null;
    result[key] = clean;
  }
  return result;
}
function normalizeEvent(item, strict) {
  if (!isRecord(item)) return reject('Each story event must be a record.', strict);
  const id = identifier(item.id, 'Event ID', strict);
  const kind = option(item.kind, eventKinds, 'Event type', strict);
  const visibility = option(item.visibility, visibilities, 'Event visibility', strict);
  const title = field(item, 'title', RIVAL_LIMITS.eventTitle, 'Event title', strict, true);
  // A story reply reports what happened; the other origins also say why it could.
  const reported = item.by === 'story';
  const summary = field(item, 'summary', RIVAL_LIMITS.eventSummary, 'Event summary', strict, !reported);
  const storyTime = field(item, 'storyTime', RIVAL_LIMITS.storyTime, 'Event story time', strict, !reported);
  const source = field(item, 'source', RIVAL_LIMITS.eventSource, 'Event source', strict, true);
  let basis = null;
  if (!reported) {
    if (!isRecord(item.basis)) return reject('Each event needs its narrative basis.', strict);
    basis = {};
    for (const key of basisFields) {
      const clean = field(item.basis, key, RIVAL_LIMITS.basisText, `Event ${key}`, strict, true);
      if (clean === null) return null;
      basis[key] = clean;
    }
  }
  // The reply it came from.
  const at = own(item, 'at') ? isPlace(item.at) ? item.at : reject('Event reply needs a whole number.', strict) : undefined;
  const delta = normalizeDelta(item.delta, strict);
  if ([id, kind, visibility, title, summary, storyTime, source, delta, at].includes(null)) return null;
  return { id, kind, visibility, title, summary, storyTime, source, ...(basis ? { basis } : {}), delta, ...(reported ? { by: 'story' } : {}), ...(at !== undefined ? { at } : {}) };
}
function normalizeEvents(value, strict) {
  if (!Array.isArray(value)) return reject('Story events must be a list.', strict);
  if (strict && value.length > RIVAL_LIMITS.events) {
    return reject(`Keep at most ${RIVAL_LIMITS.events} events for each rival.`, strict);
  }
  const ids = new Set(), result = [];
  // On recovery, private entries cannot consume the slots or IDs of known
  // developments. Preserve recorded order after selecting valid entries.
  const candidates = strict ? value.map((event, index) => ({ event, index }))
    : ['known', 'hidden'].flatMap(visibility => value.flatMap((event, index) =>
      isRecord(event) && event.visibility === visibility ? [{ event, index }] : []));
  for (const { event, index } of candidates) {
    if (result.length >= RIVAL_LIMITS.events) break;
    const record = normalizeEvent(event, strict);
    if (!record) continue;
    if (ids.has(record.id)) { reject('Each event in a rival history needs a unique ID.', strict); continue; }
    ids.add(record.id); result.push({ record, index });
  }
  return result.sort((a, b) => a.index - b.index).map(entry => entry.record);
}
function normalizeEstablished(item, strict) {
  if (!isRecord(item)) return reject('Each established rival must be a record.', strict);
  const proposal = normalizeProposal({
    id: item.id, triggerId: item.triggerId, origin: item.origin, ...(own(item, 'existing') ? { existing: item.existing } : {}),
    profile: item.profile, portrait: own(item, 'portrait') ? item.portrait : '', approach: item.initialApproach, grounding: item.grounding,
  }, strict, 'Rival');
  if (!proposal) return null;
  if (rivalProposalIssues(proposal).length) {
    return reject('An established rival needs a complete approved profile and grounding.', strict);
  }
  const events = normalizeEvents(own(item, 'events') ? item.events : [], strict);
  if (!events) return null;
  return {
    id: proposal.id, triggerId: proposal.triggerId, origin: proposal.origin, ...(proposal.existing ? { existing: proposal.existing } : {}),
    profile: proposal.profile, portrait: proposal.portrait, grounding: proposal.grounding,
    initialApproach: proposal.approach, events,
  };
}
function list(value, key, strict) {
  if (!own(value, key)) return [];
  if (Array.isArray(value[key])) return value[key];
  reject(`${key === 'dismissedTriggers' ? 'Suppressed opportunities' : key === 'proposals' ? 'Proposals' : 'Established rivals'} must be a list.`, strict);
  return [];
}

// Imported files name the part that failed ("Rivals, proposal 2: ..."), never
// its private contents.
export function normalizeRivalData(value, { strict = false, labelErrors = false } = {}) {
  if (!labelErrors || !strict) return normalizeRivalCollection(value, strict, false);
  try { return normalizeRivalCollection(value, strict, true); } catch (error) {
    throw new TypeError(error.message.startsWith('Rivals') ? error.message : `Rivals: ${error.message}`);
  }
}
function normalizeRivalCollection(value, strict, labelErrors) {
  if (!isRecord(value)) { reject('Rival data must be a record.', strict); return emptyData(); }
  const proposalInput = list(value, 'proposals', strict);
  const establishedInput = list(value, 'established', strict);
  let dismissedInput = list(value, 'dismissedTriggers', strict);
  for (const [items, max, label] of [
    [proposalInput, RIVAL_LIMITS.proposals, 'proposals'],
    [establishedInput, RIVAL_LIMITS.established, 'established rivals'],
    [dismissedInput, RIVAL_LIMITS.dismissedTriggers, 'declined opportunities'],
  ]) if (items.length > max) reject(`Keep at most ${max} ${label}.`, strict);
  // Room is always kept to decline every pending proposal. When a saved
  // workspace is recovered, the oldest decline markers make way first.
  if (!strict) dismissedInput = dismissedInput.slice(Math.max(0, dismissedInput.length - (RIVAL_LIMITS.dismissedTriggers - Math.min(proposalInput.length, RIVAL_LIMITS.proposals))));

  const result = emptyData(), dismissed = new Set(), ids = new Set(), triggers = new Set(), linkedNames = new Set();
  for (const raw of dismissedInput) {
    if (result.dismissedTriggers.length >= RIVAL_LIMITS.dismissedTriggers) break;
    const id = identifier(raw, 'Suppressed opportunity ID', strict);
    if (!id) continue;
    if (dismissed.has(id)) { reject('Suppressed opportunities must have unique IDs.', strict); continue; }
    dismissed.add(id); result.dismissedTriggers.push(id);
  }
  if (strict && result.dismissedTriggers.length + proposalInput.length > RIVAL_LIMITS.dismissedTriggers) {
    reject(`There is no room to keep every pending proposal declinable: declined opportunities and pending proposals are limited to ${RIVAL_LIMITS.dismissedTriggers} together.`, strict);
  }
  // An accepted record wins over a stale draft during tolerant recovery.
  for (const [items, destination, max, normalize, noun] of [
    [establishedInput, result.established, RIVAL_LIMITS.established, normalizeEstablished, 'established rival'],
    [proposalInput, result.proposals, Math.min(RIVAL_LIMITS.proposals, RIVAL_LIMITS.dismissedTriggers - dismissed.size), normalizeProposal, 'proposal'],
  ]) {
    for (const [index, item] of items.entries()) {
      if (destination.length >= max) break;
      const where = labelErrors ? `Rivals, ${noun} ${index + 1}: ` : '';
      let record;
      try { record = normalize(item, strict); } catch (error) { throw new TypeError(`${where}${error.message}`); }
      if (!record) continue;
      if (dismissed.has(record.triggerId)) { reject(`${where}This opportunity was already declined. It cannot be proposed again.`, strict); continue; }
      if (ids.has(record.id) || triggers.has(record.triggerId)) {
        reject(`${where}Every proposal and established rival must have a unique character and opportunity ID.`, strict); continue;
      }
      const linked = record.existing ? foldName(record.profile.name) : '';
      if (linked && linkedNames.has(linked)) { reject(`${where}${EXISTING_TWICE}`, strict); continue; }
      if (linked) linkedNames.add(linked);
      ids.add(record.id); triggers.add(record.triggerId); destination.push(record);
    }
  }
  let portraitTotal = 0;
  for (const record of [...result.established, ...result.proposals]) {
    portraitTotal += record.portrait.length;
    if (portraitTotal > RIVAL_LIMITS.totalPortraitChars) {
      reject('The rival pictures are too large to save together. Use smaller pictures before saving.', strict);
      portraitTotal -= record.portrait.length;
      record.portrait = '';
    }
  }
  if (JSON.stringify(result).length > RIVAL_LIMITS.totalChars) {
    reject('The rival collection is too large. Export a backup before reducing stored records.', strict);
    // Recover public records first; private volume must not displace the last
    // known history. If public content alone is too large, discard whole
    // trailing records, never a partial event or an altered approved profile.
    for (const rival of result.established) rival.events = rival.events.filter(event => event.visibility === 'known');
    if (JSON.stringify(result).length > RIVAL_LIMITS.totalChars) {
      // Tolerant recovery gives character/history records priority over optional
      // images. An oversized picture collection must not erase a rival.
      for (const record of [...result.established, ...result.proposals]) record.portrait = '';
    }
    while (JSON.stringify(result).length > RIVAL_LIMITS.totalChars && result.established.length) result.established.pop();
    while (JSON.stringify(result).length > RIVAL_LIMITS.totalChars && result.proposals.length) result.proposals.pop();
  }
  return result;
}
function rawData(state) {
  return isRecord(state) && isRecord(state.values) && own(state.values, 'rivalState.data')
    ? state.values['rivalState.data'] : emptyData();
}
export function getRivalData(state) {
  return normalizeRivalData(rawData(state));
}
function strictData(data) { return normalizeRivalData(data, { strict: true }); }
function pendingIndex(data, proposalId) {
  identifier(proposalId, 'Proposal ID', true);
  const index = data.proposals.findIndex(proposal => proposal.id === proposalId);
  if (index < 0) throw new TypeError('This proposal is no longer available.');
  return index;
}
const EXISTING_TWICE = 'This existing character already has a rival proposal or is already a rival.';
const foldName = value => typeof value === 'string' ? value.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ') : '';
// Titles, honorifics and particles say nothing about who is meant: "Sir Al" is not "Sir Julius".
const NAME_FILLER = new Set(('the of and van von de der den la le da di du del old young sir ser lady lord master mistress miss mister mr mrs ms madam madame dame captain commander general colonel major '
  + 'sergeant lieutenant guildmaster chief elder knight prince princess king queen emperor empress duke duchess baron baroness count countess marquis marquess doctor dr professor instructor teacher saint st '
  + 'bishop archbishop priest priestess sister brother san sama kun chan dono senpai sensei').split(' '));
const plainName = value => foldName(value).normalize('NFKD').replace(/([a-z])[\u0300-\u036f]+/g, '$1').normalize('NFC').replace(/[’']s$/, '').replace(/[’']/g, '');
// The words of a name that tell who it is; a name made of titles alone keeps them.
export function rivalNameWords(value) {
  const words = plainName(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean), own = words.filter(word => !NAME_FILLER.has(word));
  return own.length ? own : words;
}
// "Julius J." is Julius Juukulius: an initial stands for a word, but never alone.
const holdsAll = (words, others) => words.some(word => others.includes(word)) && words.every(word => others.includes(word) || (/^[a-z]$/.test(word) && others.some(other => other.startsWith(word))));
// The record a name means: the same name, or the only one whose name holds every word said ("Julius" is Julius Juukulius).
export function findRivalByName(records, name) {
  const said = foldName(name), list = Array.isArray(records) ? records : [];
  if (!said) return null;
  const exact = list.find(record => foldName(record?.profile?.name) === said);
  if (exact) return exact;
  const parts = rivalNameWords(name), same = list.filter(record => rivalNameWords(record?.profile?.name).join(' ') === parts.join(' '));
  if (!parts.length) return null;
  if (same.length === 1) return same[0];
  const near = list.filter(record => { const theirs = rivalNameWords(record?.profile?.name); return holdsAll(parts, theirs) || holdsAll(theirs, parts); });
  return near.length === 1 ? near[0] : null;
}
export function addRivalProposal(data, proposal) {
  const result = strictData(data);
  if (result.proposals.length >= RIVAL_LIMITS.proposals) {
    throw new TypeError(`Keep at most ${RIVAL_LIMITS.proposals} pending proposals. Accept or decline one first.`);
  }
  const record = normalizeProposal(proposal, true);
  if (result.dismissedTriggers.includes(record.triggerId)) throw new TypeError('This opportunity was already declined. It cannot be proposed again.');
  // Room is always kept to decline every pending proposal; the oldest decline
  // markers make way, so declines never use up the space for new proposals.
  makeDeclineRoom(result, 1);
  result.proposals.push(record);
  return strictData(result);
}
function makeDeclineRoom(result, extra) {
  const overflow = result.dismissedTriggers.length + result.proposals.length + extra - RIVAL_LIMITS.dismissedTriggers;
  if (overflow > 0) result.dismissedTriggers.splice(0, overflow);
}
export function updateRivalProposal(data, proposal) {
  const result = strictData(data);
  const reviewed = normalizeProposal(proposal, true);
  if (result.established.some(rival => rival.id === reviewed.id)) {
    throw new TypeError('Established character profiles cannot be customized.');
  }
  const index = pendingIndex(result, reviewed.id);
  const current = result.proposals[index];
  if (reviewed.triggerId !== current.triggerId || reviewed.origin !== current.origin) {
    throw new TypeError('A proposal’s opportunity and origin cannot be changed.');
  }
  if (Boolean(reviewed.existing) !== Boolean(current.existing)) {
    throw new TypeError('A proposal cannot switch between a new character and an existing one. Draft a new proposal instead.');
  }
  result.proposals[index] = reviewed;
  return strictData(result);
}
export function acceptRivalProposal(data, proposalId) {
  const result = strictData(data);
  const index = pendingIndex(result, proposalId);
  const proposal = result.proposals[index];
  const issues = rivalProposalIssues(proposal);
  if (issues.length) throw new TypeError(`Complete the proposal before accepting. ${issues.join(' ')}`);
  result.established.push({
    id: proposal.id, triggerId: proposal.triggerId, origin: proposal.origin, ...(proposal.existing ? { existing: proposal.existing } : {}),
    profile: proposal.profile, portrait: proposal.portrait, grounding: proposal.grounding,
    initialApproach: proposal.approach, events: [],
  });
  result.proposals.splice(index, 1);
  return strictData(result);
}
export function declineRivalProposal(data, proposalId) {
  const result = strictData(data);
  const index = pendingIndex(result, proposalId);
  result.dismissedTriggers.push(result.proposals[index].triggerId);
  result.proposals.splice(index, 1);
  return strictData(result);
}
export function applyRivalEvent(data, rivalId, event) {
  const result = strictData(data);
  identifier(rivalId, 'Rival ID', true);
  const rival = result.established.find(record => record.id === rivalId);
  if (!rival) throw new TypeError('This established rival is no longer available.');
  const record = normalizeEvent(event, true);
  if (rival.events.some(existing => existing.id === record.id)) {
    throw new TypeError('This story event has already been recorded.');
  }
  rival.events.push(record);
  makeEventRoom(rival.events);
  return strictData(result);
}
// The oldest events make room; what they changed stays with the next one.
export function makeEventRoom(events) {
  while (events.length > RIVAL_LIMITS.events) {
    // Hidden ones give way first, so they never decide what stays visible.
    const hidden = events.findIndex(event => event.visibility !== 'known');
    if (hidden >= 0) { events.splice(hidden, 1); continue; }
    events[1] = { ...events[1], delta: { ...events[0].delta, ...events[1].delta } };
    events.shift();
  }
  return events;
}
function establishedRival(result, rivalId) {
  const rival = result.established.find(record => record.id === rivalId);
  if (!rival) throw new TypeError('This established rival is no longer available.');
  return rival;
}
// An accepted rival can be let go. Their reference and history are never edited by hand.
// storyMarks: the opaque marks that keep the story from suggesting them again.
export function removeRival(data, rivalId, storyMarks = []) {
  const result = strictData(data), rival = establishedRival(result, rivalId);
  result.established.splice(result.established.indexOf(rival), 1);
  markDismissed(result, [rival.triggerId, ...storyMarks]);
  return strictData(result);
}
// Adds the marks nobody else on the page still holds.
function markDismissed(result, marks) {
  const held = new Set([...result.dismissedTriggers, ...result.proposals.map(item => item.triggerId), ...result.established.map(item => item.triggerId)]);
  const fresh = [...new Set(marks)].filter(id => id && !held.has(id));
  makeDeclineRoom(result, fresh.length);
  result.dismissedTriggers.push(...fresh);
}
export function dismissStoryMarks(data, marks) {
  const result = strictData(data);
  markDismissed(result, marks);
  return strictData(result);
}

// Members the Family Tree records as the player's partner, by folded name.
export function rivalPlayerPartners(values) {
  const names = new Set();
  // While the Family Tree is off, nobody is known as a partner from it.
  if (values?.['familyTree.enabled'] === false) return names;
  for (const bot of Array.isArray(values?.['familyTree.bots']) ? values['familyTree.bots'] : []) {
    const members = Array.isArray(bot?.members) ? bot.members : [], self = members.find(member => member?.kind === 'user');
    if (!self) continue;
    for (const edge of Array.isArray(bot.relations) ? bot.relations : []) {
      if (edge?.type !== 'partner' || ![edge.from, edge.to].includes(self.id) || isFormerTie(edge)) continue;
      const other = members.find(member => member?.id === (edge.from === self.id ? edge.to : edge.from));
      if (other && other.kind !== 'user') names.add(foldName(other.name));
    }
  }
  names.delete('');
  return names;
}
// "Emilia" in the story is the Family Tree's "Emilia Tivey".
export const isRivalPartner = (name, partners) => partners.has(foldName(name)) || Boolean(findRivalByName([...partners].map(item => ({ profile: { name: item } })), name));
export const RIVAL_FAMILY_PARTNER = `${RIVAL_PARTNER_REFUSAL} The Family Tree lists them as your character’s partner.`;
export function rivalView(state) {
  const raw = rawData(state);
  const partners = rivalPlayerPartners(state?.values);
  const partnerIssue = record => record.existing && record.existing.relationship !== 'romantic' && isRivalPartner(record.profile.name, partners) ? [RIVAL_FAMILY_PARTNER] : [];
  if (!isRecord(raw)) return { proposals: [], established: [] };
  // Project out secrets BEFORE normalization, event deduplication, slot/size
  // limits or derivation. Even corrupt/excess private records cannot alter a
  // public count, status, order, timestamp, render stamp or visible history.
  const data = normalizeRivalData({
    proposals: own(raw, 'proposals') ? raw.proposals : [],
    established: Array.isArray(raw.established) ? raw.established.map(rival => {
      if (!isRecord(rival)) return null;
      return {
        id: rival.id, triggerId: rival.triggerId, origin: rival.origin, ...(own(rival, 'existing') ? { existing: rival.existing } : {}),
        profile: rival.profile, portrait: own(rival, 'portrait') ? rival.portrait : '', grounding: rival.grounding, initialApproach: rival.initialApproach,
        events: Array.isArray(rival.events) ? rival.events.filter(event => isRecord(event) && event.visibility === 'known') : [],
      };
    }) : [],
    dismissedTriggers: own(raw, 'dismissedTriggers') ? raw.dismissedTriggers : [],
  });
  return {
    proposals: data.proposals.map(proposal => ({
      id: proposal.id, origin: proposal.origin, ...(proposal.existing ? { existing: proposal.existing } : {}), profile: proposal.profile, portrait: proposal.portrait,
      approach: proposal.approach, grounding: proposal.grounding,
      issues: [...rivalProposalIssues(proposal), ...partnerIssue(proposal)],
    })),
    established: data.established.map(rival => {
      const known = {
        approach: rival.initialApproach, role: 'rival', condition: 'active',
        skills: rival.profile.skills, appearance: rival.profile.appearance,
        affiliation: rival.profile.affiliation, lastSeen: '',
      };
      const history = [];
      for (const event of rival.events) {
        if (event.visibility !== 'known') continue;
        Object.assign(known, event.delta);
        history.push({
          id: event.id, kind: event.kind, title: event.title, summary: event.summary, storyTime: event.storyTime, source: event.source,
          changed: { ...event.delta }, ...(event.at !== undefined ? { at: event.at } : {}),
        });
      }
      return {
        id: rival.id, origin: rival.origin, ...(rival.existing ? { existing: rival.existing } : {}), profile: rival.profile, portrait: rival.portrait,
        grounding: rival.grounding, initialApproach: rival.initialApproach, known, history,
        // Married or courting since: the page says so and the story plays it as playful at most.
        partner: isRivalPartner(rival.profile.name, partners),
      };
    }),
  };
}

export function exampleRivalProposal() {
  // Opaque stable trigger prevents the same declined example reappearing.
  // Every setting fact below is invented preview data, not retrieved lore.
  return {
    id: 'rv_example_001', triggerId: 'rt_example_001', origin: 'example', portrait: '',
    profile: {
      name: 'Tarin Vale', age: '28', pronouns: 'They / them', species: 'Human',
      appearance: 'Lean, weathered scout with warm brown skin, close-cropped dark curls and a pale scar along one eyebrow. Moves carefully on an old ankle injury.',
      clothing: 'Mended charcoal travel coat, a guild-issued padded vest, reinforced boots and a plain round shield. Equipment is practical and well maintained.',
      occupation: 'Guild route scout and shield duelist', affiliation: 'Northbridge Adventurers’ Guild',
      personality: 'Dryly funny, patient under pressure and competitive without enjoying humiliation. Respects preparation; can become stubborn when their experience is dismissed.',
      values: 'Keep promises, bring the whole escort home and give junior guild members a fair chance.',
      goals: 'Earn a route-leader charter and reopen a safe crossing near their home village. Competing with the player is one part of a life with other obligations.',
      skills: 'Solid shieldwork, route planning, weather reading and organizing a small escort. Experienced against roadside threats; neither a master swordsman nor a spellcaster.',
      weaknesses: 'An old ankle injury limits long sprints. Weak against sustained magic, reluctant to delegate and unable to afford expensive equipment.',
      voice: 'Short, practical sentences with occasional deadpan humor. Offers a concrete challenge instead of grand threats.',
    },
    approach: 'friendly',
    grounding: {
      setting: 'Illustrative setting only: a modest frontier guild awards route-leader charters through supervised trials. No existing bot, lorebook or canon is being claimed.',
      location: 'Northbridge guild hall, after a publicly scheduled shieldwork trial. Both applicants have a reason and permission to be there.',
      playerContext: 'In this example, the player is another charter applicant who has just completed the same trial. Identity and abilities beyond that introduction are unknown.',
      knownReputation: 'Tarin heard a public guild report crediting the player’s recent escort. They do not know private deeds, hidden affiliations or the player’s inner motives.',
      knownSkills: 'Tarin watched the player’s shieldwork during today’s trial. Unshown magic, concealed equipment and private training remain unknown to them.',
      opportunity: 'The trial assessor has invited both applicants to a debrief. A shared professional goal makes a voluntary practice match plausible now; no rivalry is required outside this example.',
      motive: 'Tarin wants to improve before the charter assessment and believes the player could be a useful, challenging training partner.',
      connection: 'They can introduce themselves at the scheduled debrief and propose practice in the guild yard. Later meetings require agreed schedules or another established contact route.',
      powerFit: 'Tarin is better at escort planning and defensive endurance, with limited mobility and no magic. Their ability is fixed by experience; it does not scale automatically to beat the player.',
      loreLimits: 'This is an original example character. Do not overwrite a canon NPC, invent access to secret lore, import outside factions or guarantee future rescue, betrayal or friendship.',
      sources: [
        { kind: 'example', label: 'Illustrative guild trial', reference: 'Example scene: Northbridge charter trial and debrief', note: 'Invented to demonstrate proposal review; replace with actual scene references in a real integration.' },
        { kind: 'example', label: 'Illustrative public report', reference: 'Example notice: completed escort report on the guild board', note: 'Only this public account is available to the candidate. No private feats are inferred.' },
      ],
    },
  };
}
