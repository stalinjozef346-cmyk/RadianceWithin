import { alsoOf } from './story-names.js';
import { validEmbeddedPortrait } from './portrait-model.js';
import { isPlace } from './message-place.js';

// The Family Tree's records and their rules. What the story reports about the
// family is read and applied by family-tracking.js; nothing here calls a model.

const metadata = entries => Object.freeze(entries.map(entry => Object.freeze(entry)));
export const FAMILY_LIMITS = Object.freeze({ bots: 6, members: 32, relations: 96, template: 24, profileFields: 48, history: 120, removed: 60, portraitChars: 90000, totalPortraitChars: 1200000, totalChars: 2000000 });
// What every character made in the story has on their card, in the order of the editor. Death and the one
// they like most are kept on the member itself, so those two sections carry no fields here.
export const FAMILY_SECTIONS = metadata([
  { id: 'physical', label: 'Physical traits', fields: metadata([
    { id: 'height', label: 'Height', hint: 'Such as 160 cm. The story updates the number as they grow.' },
    { id: 'build', label: 'Build', hint: 'Such as slim, sturdy or muscular.' },
    { id: 'physique', label: 'Other physical traits', hint: 'Weight, strength, pointed ears, a limp.' },
  ]) },
  { id: 'looks', label: 'Appearance', fields: metadata([
    { id: 'hair', label: 'Hair', hint: 'Colour, length and style.' },
    { id: 'eyes', label: 'Eyes', hint: 'Colour and shape.' },
    { id: 'appearance', label: 'Other looks', hint: 'Skin, freckles, scars, tattoos and other visible marks.' },
  ]) },
  { id: 'attire', label: 'Attire', fields: metadata([{ id: 'clothing', label: 'Attire', hint: 'Usual clothing and lasting style, not the outfit of the day.' }]) },
  { id: 'age', label: 'Age', fields: metadata([{ id: 'age', label: 'Age', hint: 'Age or life stage in the story, such as 6 years.' }]) },
  { id: 'biography', label: 'Biography', fields: metadata([{ id: 'background', label: 'Biography', hint: 'Where they come from and what has happened to them.' }]) },
  { id: 'passing', label: 'Death', fields: metadata([]) },
  { id: 'occupation', label: 'Occupation', fields: metadata([{ id: 'occupation', label: 'Occupation', hint: 'Work, studies, rank or role.' }]) },
  { id: 'alignment', label: 'Alignment in the family', fields: metadata([]) },
]);
export const FAMILY_FIELDS = Object.freeze(FAMILY_SECTIONS.flatMap(section => section.fields));
const FIXED = new Set(FAMILY_FIELDS.map(item => item.id));
// The rest of a card, under "More details". Each family can shape this part under Template.
export const DEFAULT_FAMILY_TEMPLATE = metadata([
  { id: 'species', label: 'Species / heritage', hint: 'Record established species or heritage; leave unknown details open.' },
  { id: 'personality', label: 'Personality', hint: 'Distinct, age-appropriate traits, strengths, fears, and emerging tendencies.' },
  { id: 'skills', label: 'Skills / milestones', hint: 'Learned abilities and important developmental or story milestones.' },
  { id: 'interests', label: 'Interests', hint: 'Lasting interests, favorite activities, and meaningful preferences.' },
  { id: 'voice', label: 'Voice / mannerisms', hint: 'Speech, expressions, gestures, or age-appropriate ways of communicating.' },
  { id: 'scent', label: 'Scent', hint: 'A simple, characteristic scent, such as clean linen or cedar soap.' },
  { id: 'needs', label: 'Needs / care', hint: 'Relevant care needs, routines, accommodations, and important boundaries.' },
]);
// Everything a card of this family can hold.
export const fieldsOf = bot => [...FAMILY_FIELDS, ...(bot?.template ?? [])];
// What the log calls a changed value.
export const changedLabel = (bot, id) => id === 'closest' ? 'Likes most' : id === 'tie' ? 'Tie' : id === 'appearance' ? 'Appearance' : fieldsOf(bot).find(item => item.id === id)?.label.split('/')[0].trim() || 'Detail';
// What the story noted down by itself, as against a milestone you wrote.
export const isStoryChange = entry => typeof entry?.id === 'string' && entry.id.startsWith('g_');
export const RELATION_TYPES = metadata([
  { id: 'parent', label: 'Parent / child', fromLabel: 'Parent', toLabel: 'Child' },
  { id: 'partner', label: 'Partners / spouses', fromLabel: 'Partner', toLabel: 'Partner' },
  { id: 'sibling', label: 'Siblings', fromLabel: 'Sibling', toLabel: 'Sibling' },
  { id: 'guardian', label: 'Guardian / ward', fromLabel: 'Guardian', toLabel: 'Ward' },
  { id: 'pet', label: 'Caretaker / pet', fromLabel: 'Caretaker', toLabel: 'Pet' },
  // A grandmother, cousin or in-law whose link through the people between is not known.
  { id: 'kin', label: 'Other relatives', fromLabel: 'Relative', toLabel: 'Relative' },
]);
export const GROWTH_TYPES = metadata([
  { id: 'age', label: 'Age / life-stage change' },
  { id: 'appearance', label: 'Lasting appearance change' },
  { id: 'personality', label: 'Lasting personality change' },
  { id: 'milestone', label: 'Important milestone' },
]);

const kinds = new Set(['user', 'existing', 'custom', 'pet']);
const relationTypes = new Map(RELATION_TYPES.map(item => [item.id, item]));
const growthTypes = new Set(GROWTH_TYPES.map(item => item.id));
const reservedIds = new Set(['__proto__', 'prototype', 'constructor']);
const own = (record, key) => Object.prototype.hasOwnProperty.call(record, key);
const clone = value => structuredClone(value);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value) && !reservedIds.has(value);
const standardTemplate = () => DEFAULT_FAMILY_TEMPLATE.map(item => ({ ...item }));
const member = (id, name, kind, profile = {}, sourceRef = '') => ({ id, name, kind, sourceRef, portrait: '', profile });
const edge = (id, from, to, type, fromLabel, toLabel) => ({ id, from, to, type, fromLabel, toLabel });

function sampleFamilies() {
  return [{
    id: 'rowan', name: 'Rowan', cardRef: 'Example bot: Rowan', rootId: 'self', template: standardTemplate(),
    members: [
      member('elian', 'Elian', 'existing', {}, 'Example lorebook: Elian'),
      member('mira', 'Mira', 'existing', {}, 'Example lorebook: Mira'),
      member('self', 'You', 'user'),
      member('lina', 'Lina', 'existing', {}, 'Example lorebook: Lina'),
      member('rowan', 'Rowan', 'existing', {}, 'Example character card: Rowan'),
      member('aster', 'Aster', 'custom', {
        age: '6 years', species: 'Human', appearance: 'Soft brown curls, hazel eyes, a scattering of freckles, and an expressive smile.', height: '114 cm',
        scent: 'Clean linen with a faint trace of the garden soap used at home.', clothing: 'Comfortable knitted layers, sturdy play clothes, and a yellow raincoat for walks.',
        personality: 'Curious and observant. Kind to small creatures, proud of doing things independently, and shy around unfamiliar adults.',
        voice: 'Quick, thoughtful questions; counts on her fingers and tucks a curl behind one ear when concentrating.',
        interests: 'Drawing imaginary gardens, collecting smooth stones, and listening to family stories.',
        skills: 'Reads short familiar words, ties one shoelace with patience, and tends a small pot of seedlings.',
        background: 'A newly created child in this fictional family. Details are editable local examples, not existing lorebook canon.',
        needs: 'Reassurance in unfamiliar places, an unhurried bedtime story, and supervision appropriate to her age.',
      }),
      member('theo', 'Theo', 'custom', {
        age: '1 year', species: 'Human', appearance: 'Fine dark hair, round cheeks, bright brown eyes, and a small cowlick.', height: '75 cm',
        scent: 'Fresh cotton and the mild soap used for his clothes.', clothing: 'Soft, practical clothes with easy fastenings and warm socks.',
        personality: 'An emerging preference for familiar faces; playful, persistent with simple puzzles, and soothed by gentle singing.',
        voice: 'Babbles, laughs, points, and uses a few familiar sounds to ask for attention.',
        interests: 'Stacking cups, picture books, and watching the family cat from a safe distance.',
        skills: 'Cruises along furniture, explores safe objects, and recognizes familiar routines.',
        background: 'A newly created infant in this fictional family. His personality is developing and should not be treated as a fixed adult identity.',
        needs: 'Close supervision, patient care, predictable rest, and age-appropriate play.',
      }),
      member('mochi', 'Mochi', 'pet', { age: '3 years', species: 'Cat', appearance: 'Small cream-colored cat with amber eyes and a soft plume of a tail.', personality: 'Affectionate on her own terms; often naps beside the family bookshelf.', needs: 'A quiet retreat, regular care, and gentle interactions.' }),
    ],
    relations: [
      edge('elian_self', 'elian', 'self', 'parent', 'Father', 'Child'),
      edge('mira_self', 'mira', 'self', 'parent', 'Mother', 'Child'),
      edge('elian_lina', 'elian', 'lina', 'parent', 'Father', 'Daughter'),
      edge('mira_lina', 'mira', 'lina', 'parent', 'Mother', 'Daughter'),
      edge('lina_self', 'lina', 'self', 'sibling', 'Sister', 'Sibling'),
      edge('self_rowan', 'self', 'rowan', 'partner', 'Partner', 'Partner'),
      edge('self_aster', 'self', 'aster', 'parent', 'Parent', 'Daughter'),
      edge('rowan_aster', 'rowan', 'aster', 'parent', 'Parent', 'Daughter'),
      edge('self_theo', 'self', 'theo', 'parent', 'Parent', 'Son'),
      edge('rowan_theo', 'rowan', 'theo', 'parent', 'Parent', 'Son'),
      edge('self_mochi', 'self', 'mochi', 'pet', 'Caretaker', 'Pet'),
    ],
    history: [{ id: 'aster_six', memberId: 'aster', type: 'age', storyDate: 'Early spring · Year 12', summary: 'Aster turned six after a year passed in the story. Her established age and height were updated together.', changes: [{ fieldId: 'age', before: '5 years', after: '6 years' }, { fieldId: 'height', before: '108 cm', after: '114 cm' }], createdAt: '2026-11-27T00:00:00.000Z' }],
  }, {
    id: 'marin', name: 'Marin', cardRef: 'Example bot: Marin', rootId: 'self', template: standardTemplate(),
    members: [member('self', 'You', 'user'), member('marin', 'Marin', 'existing', {}, 'Example character card: Marin')],
    relations: [edge('self_marin', 'self', 'marin', 'partner', 'Partner', 'Partner')], history: [],
  }];
}

export const familyDefaults = {
  'familyTree.enabled': true,
  'familyTree.activeBotId': 'rowan',
  'familyTree.bots': sampleFamilies(),
};

function invalid(message, strict) { if (strict) throw new TypeError(message); }
// Readable names for stored fields, so a message says where the problem is.
const FIELD_NAMES = { deceasedAt: 'date of their death', lastWords: 'last words', closestWhy: 'reason for whom they like most', name: 'name', kind: 'kind', sourceRef: 'card or lorebook reference', sourceKey: 'source link', label: 'field name', hint: 'field guidance',
  fromLabel: 'first role', toLabel: 'second role', cardRef: 'card reference', rootId: 'root', storyDate: 'story date', summary: 'note',
  before: 'before value', after: 'after value', createdAt: 'saved date', quote: 'quoted reply', deceasedNote: 'note about their passing' };
const fieldName = key => FIELD_NAMES[key] || key;
const shortName = value => typeof value === 'string' && value.trim() ? value.trim().slice(0, 40) : '';
function text(value, fallback, label, strict, maximum = 800) {
  if (typeof value !== 'string') { invalid(`${label} must be text.`, strict); return fallback; }
  if (value.length > maximum) invalid(`${label} is limited to ${maximum} characters.`, strict);
  return value.slice(0, maximum).trim();
}
function field(record, key, fallback, location, strict, maximum = 800) {
  return own(record, key) ? text(record[key], fallback, `${location}: the ${fieldName(key)}`, strict, maximum) : fallback;
}
// A text that is only kept when there is one.
function said(record, key, location, strict, maximum) { const found = field(record, key, '', location, strict, maximum); return found ? { [key]: found } : {}; }
function identifier(value, label, strict) {
  if (!safeId(value)) { invalid(`${label} needs a short ID made of letters, digits, underscores or hyphens.`, strict); return ''; }
  return value;
}
function required(record, key, location, strict, maximum = 100) {
  const result = field(record, key, '', location, strict, maximum);
  if (!result) invalid(`${location}: the ${fieldName(key)} is empty.`, strict);
  return result;
}
function list(value, location, noun, maximum, strict, fallback = []) {
  if (!Array.isArray(value)) { invalid(`${location}: the ${noun} must be a list.`, strict); return clone(fallback); }
  if (value.length > maximum) invalid(`${location}: at most ${maximum} ${noun} can be kept.`, strict);
  return value.slice(0, maximum);
}
function uniqueRecords(value, location, noun, maximum, strict, cleaner, labelFor, fallback = []) {
  const seen = new Set(), result = [];
  list(value, location, noun, maximum, strict, fallback).forEach((item, index) => {
    const at = labelFor(index, item);
    if (!isRecord(item)) { invalid(`${at}: this entry can't be read.`, strict); return; }
    const id = identifier(item.id, `${at}: the ID`, strict);
    if (!id) return;
    if (seen.has(id)) { invalid(`${at}: its ID is used twice.`, strict); return; }
    const clean = cleaner(item, at);
    if (clean) { seen.add(id); result.push(clean); }
  });
  return result;
}
function normalizeTemplate(value, location, strict) {
  return uniqueRecords(value, location, 'template fields', FAMILY_LIMITS.template, strict, (item, at) => {
    const label = required(item, 'label', at, strict, 70);
    // Fields every card has by itself are no part of a family's own template, also in older saves.
    return label && !FIXED.has(item.id) ? { id: item.id, label, hint: field(item, 'hint', '', at, strict, 300) } : null;
  }, (index, item) => `${location}, template field ${index + 1}${shortName(item?.label) ? ` (${shortName(item.label)})` : ''}`);
}
function normalizeProfile(value, kind, location, strict) {
  if (!isRecord(value)) { invalid(`${location}: the profile can't be read.`, strict); return {}; }
  if (!['custom', 'pet'].includes(kind)) {
    if (Object.keys(value).length) invalid(`${location}: existing characters and you keep only a name, connections and a picture, not a profile.`, strict);
    return {};
  }
  // Empty values are not stored, so only filled fields count toward the limit.
  const entries = Object.entries(value).filter(([, raw]) => !(typeof raw === 'string' && !raw.trim()));
  if (entries.length > FAMILY_LIMITS.profileFields) invalid(`${location}: a profile can keep at most ${FAMILY_LIMITS.profileFields} filled fields.`, strict);
  const result = {};
  entries.slice(0, FAMILY_LIMITS.profileFields).forEach(([id, raw]) => {
    if (!identifier(id, `${location}: a profile field`, strict)) return;
    const cleaned = text(raw, '', `${location}: the profile field “${id}”`, strict);
    if (cleaned) result[id] = cleaned;
  });
  return result;
}
function normalizePortrait(value, location, strict) {
  if (value === '' || validEmbeddedPortrait(value, FAMILY_LIMITS.portraitChars)) return value;
  invalid(`${location}: the picture must be an embedded PNG, JPEG or WebP within the size and dimension limits.`, strict);
  return '';
}
function normalizeMembers(value, location, strict) {
  const sourceRefs = new Set();
  return uniqueRecords(value, location, 'members', FAMILY_LIMITS.members, strict, (item, at) => {
    const name = required(item, 'name', at, strict, 100);
    let kind = field(item, 'kind', 'custom', at, strict, 20);
    if (!kinds.has(kind)) { invalid(`${at}: this kind of family member is not supported.`, strict); kind = 'custom'; }
    if (!name) return null;
    const sourceRef = field(item, 'sourceRef', '', at, strict, 300);
    // Legacy sourceRef is free text and may begin with "card:". Only a
    // deliberate identity link participates in source-level uniqueness.
    let sourceKey = '';
    if (own(item,'sourceKey')) {
      sourceKey = required(item,'sourceKey',at,strict,300);
      if (!/^card:.+$/u.test(sourceKey) && !/^lore:[A-Za-z0-9_-]{1,100}:[A-Za-z0-9_-]{1,100}$/.test(sourceKey)) {
        invalid(`${at}: the source link is not valid.`, strict); return null;
      }
      if (kind === 'custom') { invalid(`${at}: a character linked to a card or lorebook entry keeps that original, not a new profile.`, strict); kind = 'existing'; }
      // A repaired copy keeps the later member, unlinked.
      if (sourceRefs.has(sourceKey)) { invalid(`${at}: this card or lorebook entry is already linked to another member of this family.`, strict); sourceKey = ''; }
      else sourceRefs.add(sourceKey);
    }
    return { id: item.id, name, kind, sourceRef, ...(sourceKey ? {sourceKey} : {}), portrait: normalizePortrait(own(item, 'portrait') ? item.portrait : '', at, strict), profile: normalizeProfile(own(item, 'profile') ? item.profile : {}, kind, at, strict),
      ...(item.deceased === true && kind !== 'user' ? { deceased: true, ...said(item, 'deceasedAt', at, strict, 120), deceasedNote: field(item, 'deceasedNote', '', at, strict, 200), ...(kind === 'custom' ? said(item, 'lastWords', at, strict, 300) : {}) } : {}),
      ...(kind === 'custom' && safeId(item.closest) ? { closest: item.closest, ...said(item, 'closestWhy', at, strict, 200) } : {}), ...(item.guess === true && kind === 'existing' && !sourceKey ? { guess: true } : {}), ...(alsoOf(item.also, name, 100).length ? { also: alsoOf(item.also, name, 100) } : {}), ...(item.story === true ? { story: true } : {}) };
  }, (index, item) => `${location}, member ${index + 1}${shortName(item?.name) ? ` (${shortName(item.name)})` : ''}`);
}
// Parent links and guardian links are checked for loops separately: an adult
// may be the guardian of their own elderly parent.
function reachable(start, target, relations, type) {
  const visited = new Set(), queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    if (current === target) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    relations.filter(item => item.type === type && item.from === current).forEach(item => queue.push(item.to));
  }
  return false;
}
const FAMILY_LINKS = { parent: 'parent and child', sibling: 'sibling', partner: 'partner' };
export const hasFamilyLoop = (from, to, relations, type) => ['parent', 'guardian'].includes(type) && reachable(to, from, relations, type);
// "Divorced wife", "Former fiancée": the tie is over but still part of the family's history.
const FORMER = /^(?:former|ex|divorced)\b/i;
export const isFormerTie = relation => FORMER.test(relation?.fromLabel || '') || FORMER.test(relation?.toLabel || '');
// How many generations below someone their relative with this role stands:
// a grandmother -2, an uncle -1, a cousin 0, a nephew 1.
export function kinStep(label) {
  const said = String(label || '').toLowerCase(), greats = (said.match(/\bgreat\b|great-?(?=grand|great|uncle|aunt)/g) || []).length;
  if (/in-?\s?law/.test(said)) return /father|mother|parent/.test(said) ? -1 : /son|daughter|child/.test(said) ? 1 : 0;
  if (/grand-?(?:nephew|niece)/.test(said)) return 2;
  if (/grand-?(?:uncle|aunt)/.test(said)) return -2;
  if (/grand-?(?:son|daughter|child|kid)/.test(said)) return 2 + greats;
  if (/grand/.test(said)) return -2 - greats;
  if (/\b(?:uncle|aunt|auntie)\b/.test(said)) return -1 - greats;
  if (/\b(?:nephew|niece)\b/.test(said)) return 1 + greats;
  if (/ancestor|forefather|foremother/.test(said)) return -3;
  if (/descendant/.test(said)) return 3;
  return 0;
}
// The generation of the second person of an "other relatives" link, seen from the first.
export const kinOffset = relation => -kinStep(relation.fromLabel) || kinStep(relation.toLabel) || 0;
function normalizeRelations(value, members, location, strict) {
  const byId = new Map(members.map(item => [item.id, item])), keys = new Set(), result = [], ids = new Set();
  const nameOf = id => byId.get(id)?.name || 'someone';
  list(value, location, 'connections', FAMILY_LIMITS.relations, strict).forEach((item, index) => {
    const at = `${location}, connection ${index + 1}${isRecord(item) && byId.has(item.from) && byId.has(item.to) ? ` (${shortName(nameOf(item.from))} and ${shortName(nameOf(item.to))})` : ''}`;
    if (!isRecord(item)) { invalid(`${at}: this entry can't be read.`, strict); return; }
    const id = identifier(item.id, `${at}: the ID`, strict), from = identifier(item.from, `${at}: the first person`, strict), to = identifier(item.to, `${at}: the second person`, strict);
    if (!id || !from || !to) return;
    if (ids.has(id)) { invalid(`${at}: its ID is used twice.`, strict); return; }
    const definition = relationTypes.get(item.type);
    if (!definition) { invalid(`${at}: choose a supported kind of connection.`, strict); return; }
    if (!byId.has(from) || !byId.has(to)) { invalid(`${at}: it refers to a family member who isn't here.`, strict); return; }
    if (from === to) { invalid(`${at}: a person can't be connected to themselves.`, strict); return; }
    const fromPet = byId.get(from).kind === 'pet', toPet = byId.get(to).kind === 'pet';
    if (item.type === 'pet' ? fromPet || !toPet : fromPet || toPet) { invalid(`${at}: pets use a caretaker-to-pet connection, separate from the human family.`, strict); return; }
    const pair = ['partner', 'sibling', 'kin'].includes(item.type) ? [from, to].sort().join(':') : `${from}:${to}`;
    const key = `${item.type}:${pair}`;
    if (keys.has(key)) { invalid(`${at}: that connection is already recorded.`, strict); return; }
    if (['parent', 'guardian'].includes(item.type) && reachable(to, from, result, item.type)) {
      invalid(`${at}: that would make ${nameOf(from)} their own ${item.type === 'parent' ? 'ancestor' : 'guardian'}.`, strict); return;
    }
    const clean = { id, from, to, type: item.type, fromLabel: field(item, 'fromLabel', definition.fromLabel, at, strict, 60) || definition.fromLabel, toLabel: field(item, 'toLabel', definition.toLabel, at, strict, 60) || definition.toLabel, ...(item.story === true ? { story: true } : {}) };
    keys.add(key); ids.add(id); result.push(clean);
  });
  return result;
}
function normalizeHistory(value, members, location, strict) {
  const byId = new Map(members.map(item => [item.id, item]));
  return uniqueRecords(value, location, 'milestones', FAMILY_LIMITS.history, strict, (item, at) => {
    const person = byId.get(item.memberId);
    if (!person || !['custom', 'pet'].includes(person.kind)) { invalid(`${at}: milestones belong to an original family member or pet of this family.`, strict); return null; }
    if (!growthTypes.has(item.type)) { invalid(`${at}: milestones are age changes, lasting appearance or personality changes, or important milestones. Routine changes are left out.`, strict); return null; }
    const summary = required(item, 'summary', at, strict, 1000);
    if (!summary) return null;
    const changed = new Set(), changes = [];
    list(item.changes, at, 'changes', FAMILY_LIMITS.profileFields, strict).forEach((change, index) => {
      const where = `${at}, change ${index + 1}`;
      if (!isRecord(change)) { invalid(`${where}: a change needs before and after values.`, strict); return; }
      const fieldId = identifier(change.fieldId, `${where}: the profile field`, strict);
      if (!fieldId) return;
      if (changed.has(fieldId)) { invalid(`${where}: each profile field can change only once in a milestone.`, strict); return; }
      const before = field(change, 'before', '', where, strict), after = field(change, 'after', '', where, strict);
      if (before === after) { invalid(`${where}: the before and after values are the same.`, strict); return; }
      changed.add(fieldId); changes.push({ fieldId, before, after });
    });
    if (!changes.length) { invalid(`${at}: a milestone needs at least one changed profile field.`, strict); return null; }
    let createdAt = field(item, 'createdAt', '', at, strict, 40);
    if (createdAt && Number.isFinite(Date.parse(createdAt))) createdAt = new Date(createdAt).toISOString();
    else { invalid(`${at}: the saved date is missing or not valid.`, strict); createdAt = new Date(0).toISOString(); }
    const result = { id: item.id, memberId: person.id, type: item.type, storyDate: field(item, 'storyDate', '', at, strict, 120), summary, changes, createdAt };
    if (own(item, 'reviewedReply')) {
      const source = item.reviewedReply;
      if (!isRecord(source) || !isPlace(source.turn) || source.turn === 0
        || !(source.swipe === null || Number.isSafeInteger(source.swipe) && source.swipe >= 0)) {
        invalid(`${at}: the reviewed reply must name a reply and swipe.`, strict); return null;
      }
      const quote = required(source,'quote',at,strict,345);
      if (!quote) return null;
      result.reviewedReply = {turn:source.turn, swipe:source.swipe, quote};
    }
    return result;
  }, (index, item) => `${location}, milestone ${index + 1}${shortName(item?.storyDate) ? ` (${shortName(item.storyDate)})` : ''}`);
}
function normalizeBot(item, location, strict) {
  const name = required(item, 'name', location, strict, 100);
  if (!name) return null;
  const template = own(item, 'template') ? normalizeTemplate(item.template, location, strict) : standardTemplate();
  const members = normalizeMembers(own(item, 'members') ? item.members : [], location, strict);
  let users = members.filter(person => person.kind === 'user');
  if (users.length !== 1) {
    invalid(`${location}: each family needs exactly one “You”.`, strict);
    if (!users.length) {
      let id = 'self'; for (let n = 2; members.some(person => person.id === id); n++) id = `self_${n}`;
      // On tolerant recovery, preserve the family rather than returning another bot's sample.
      if (members.length === FAMILY_LIMITS.members) members.pop();
      members.unshift(member(id, 'You', 'user')); users = [members[0]];
    } else {
      users.slice(1).forEach(person => { person.kind = 'existing'; person.profile = {}; });
      users = [users[0]];
    }
  }
  let rootId = field(item, 'rootId', users[0].id, location, strict, 80);
  if (rootId !== users[0].id) { invalid(`${location}: the family must be centred on “You”.`, strict); rootId = users[0].id; }
  // Whoever somebody likes most is a person of this family.
  for (const person of members) if (person.closest && (person.closest === person.id || !members.some(one => one.id === person.closest))) { delete person.closest; delete person.closestWhy; }
  const relations = normalizeRelations(own(item, 'relations') ? item.relations : [], members, location, strict);
  const history = normalizeHistory(own(item, 'history') ? item.history : [], members, location, strict);
  // Who you took out of the tree, by folded name or pair, so the story does not bring them back.
  const removed = own(item, 'removed') ? [...new Set(list(item.removed, location, 'removed names', FAMILY_LIMITS.removed, strict).map(entry => text(entry, '', `${location}: a removed name`, strict, 240)).filter(Boolean))] : [];
  return { id: item.id, name, cardRef: field(item, 'cardRef', '', location, strict, 300), rootId, template, members, relations, history, ...(removed.length ? { removed } : {}) };
}

export function normalizeFamilyBots(value, { strict = false } = {}) {
  if (!Array.isArray(value)) { invalid('Family Tree: the families must be a list.', strict); return clone(familyDefaults['familyTree.bots']); }
  const result = uniqueRecords(value, 'Family Tree', 'bot families', FAMILY_LIMITS.bots, strict, (item, at) => normalizeBot(item, at, strict),
    (index, item) => `Family Tree, ${shortName(item?.name) || `family ${index + 1}`}`);
  let portraitTotal = 0;
  for (const bot of result) for (const person of bot.members) {
    portraitTotal += person.portrait.length;
    if (portraitTotal > FAMILY_LIMITS.totalPortraitChars) {
      invalid('Family Tree: the saved pictures are too large together. Use smaller pictures or remove unused ones.', strict);
      portraitTotal -= person.portrait.length; person.portrait = '';
    }
  }
  if (JSON.stringify(result).length > FAMILY_LIMITS.totalChars) {
    invalid('Family Tree: the families are too large to save. Export a copy, then remove pictures or older milestones.', strict);
    // Recovery only: strict edits/imports reject atomically before this point.
    // Keep identities and relationship graphs while reducing large optional data.
    for (const bot of result) for (const person of bot.members) person.portrait = '';
    let totalSize = JSON.stringify(result).length;
    const histories = result.map(bot => ({ bot, size: JSON.stringify(bot.history).length }));
    while (totalSize > FAMILY_LIMITS.totalChars) {
      const largest = histories.filter(item => item.bot.history.length).sort((a, b) => b.size - a.size)[0];
      if (!largest) break;
      const removed = largest.bot.history.shift();
      const reduction = JSON.stringify(removed).length + (largest.bot.history.length ? 1 : 0);
      largest.size -= reduction; totalSize -= reduction;
    }
    for (const cap of [400, 200, 100]) {
      if (totalSize <= FAMILY_LIMITS.totalChars) break;
      for (const bot of result) for (const person of bot.members) for (const id of Object.keys(person.profile)) person.profile[id] = person.profile[id].slice(0, cap);
      totalSize = JSON.stringify(result).length;
    }
  }
  return result;
}

export function getFamilyBots(state) {
  return normalizeFamilyBots(state?.values && own(state.values, 'familyTree.bots') ? state.values['familyTree.bots'] : familyDefaults['familyTree.bots']);
}
export function getActiveFamily(state) {
  const bots = getFamilyBots(state);
  return bots.find(bot => bot.id === state?.values?.['familyTree.activeBotId']) || bots[0] || null;
}
// A pair keeps one family link (a guardian link may sit alongside it). Older
// saves that hold two still open, and the Connections dialog points them out;
// checkNewFamilyLinks stops an edit from adding another.
export function familyLinkConflicts(bot) {
  const pairs = new Map();
  for (const item of bot?.relations || []) {
    if (!FAMILY_LINKS[item.type]) continue;
    const [first, second] = [item.from, item.to].sort(), key = first + ' ' + second;
    const entry = pairs.get(key) || { key, ids: [first, second], types: [] };
    if (!entry.types.includes(item.type)) entry.types.push(item.type);
    pairs.set(key, entry);
  }
  const name = id => bot.members.find(item => item.id === id)?.name || 'someone';
  return [...pairs.values()].filter(entry => entry.types.length > 1).map(entry => ({ key: entry.key, names: entry.ids.map(name), types: entry.types, links: entry.types.map(type => FAMILY_LINKS[type]) }));
}
export function checkNewFamilyLinks(before, after) {
  const pairOf = item => [item.from, item.to].sort().join(' ');
  const typesIn = (bot, key) => (bot?.relations || []).filter(item => FAMILY_LINKS[item.type] && pairOf(item) === key).map(item => item.type);
  for (const entry of familyLinkConflicts(after)) {
    const allowed = typesIn(before, entry.key);
    const added = after.relations.find(item => FAMILY_LINKS[item.type] && pairOf(item) === entry.key && !allowed.includes(item.type));
    if (!added) continue;
    const kept = allowed[0] || entry.types.find(type => type !== added.type);
    const name = id => after.members.find(item => item.id === id)?.name || 'someone';
    throw new TypeError(`${name(added.from)} and ${name(added.to)} already have a ${FAMILY_LINKS[kept]} link. Two people keep one family link, though a guardian link can be added alongside it.`);
  }
}
export function relationsFor(bot, id) {
  return (bot?.relations || []).filter(item => item.from === id || item.to === id).map(item => ({ ...item, otherId: item.from === id ? item.to : item.from, label: item.from === id ? item.toLabel : item.fromLabel }));
}
function relativeWord(label, male, female, neutral) {
  if (/(?:\b|step|grand|god)(father|son|brother|husband|nephew|uncle|fiancé)(?![a-zé])/i.test(label)) return male;
  if (/(?:\b|step|grand|god)(mother|daughter|sister|wife|niece|aunt|fiancée)(?![a-zé])/i.test(label)) return female;
  return neutral;
}
// "Half-sister" once both have two known parents and share only one of them.
function halfOr(bot, id, word) {
  const parentsOf = child => (bot.relations || []).filter(item => item.type === 'parent' && item.to === child && !/adopt|step/i.test(item.fromLabel)).map(item => item.from);
  const mine = parentsOf(bot.rootId), theirs = parentsOf(id);
  return mine.length > 1 && theirs.length > 1 && theirs.filter(one => mine.includes(one)).length === 1 ? `Half-${word.toLowerCase()}` : word;
}
function wayToUser(bot, id, over) {
  const queue = [{ id: bot.rootId, path: [] }], visited = new Set([bot.rootId]);
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index];
    // Ties by blood and marriage say more than one through an unknown link.
    for (const relation of relationsFor(bot, current.id).filter(item => item.type !== 'pet' && (over || !isFormerTie(item))).sort((a, b) => Number(a.type === 'kin') - Number(b.type === 'kin'))) {
      if (visited.has(relation.otherId)) continue;
      const direction = relation.type === 'parent' ? relation.from === current.id ? 'down' : 'up' : relation.type;
      const path = [...current.path, { ...relation, direction, via: current.id }];
      if (relation.otherId === id) {
        const directions = path.map(item => item.direction), last = path.at(-1), via = bot.members.find(item => item.id === last.via)?.name || 'family';
        if (path.some(isFormerTie)) return `${last.label} of ${via}`;
        if (directions.every(item => item === 'up')) return `${'Great-'.repeat(Math.max(0, path.length - 2))}${relativeWord(last.label, 'Grandfather', 'Grandmother', 'Grandparent')}`;
        if (directions.every(item => item === 'down')) return `${'Great-'.repeat(Math.max(0, path.length - 2))}${relativeWord(last.label, 'Grandson', 'Granddaughter', 'Grandchild')}`;
        if (directions.join('/') === 'up/down') return halfOr(bot, id, relativeWord(last.label, 'Brother', 'Sister', 'Sibling'));
        if (directions.join('/') === 'down/up') return 'Co-parent';
        if (directions.join('/') === 'sibling/down') return relativeWord(last.label, 'Nephew', 'Niece', "Sibling's child");
        if (directions.join('/') === 'up/sibling') return relativeWord(last.label, 'Uncle', 'Aunt', "Parent's sibling");
        if (directions.join('/') === 'up/up/down') return relativeWord(last.label, 'Uncle', 'Aunt', "Parent's sibling");
        if (directions.join('/') === 'up/down/down') return relativeWord(last.label, 'Nephew', 'Niece', "Sibling's child");
        if (['sibling/partner', 'partner/sibling', 'up/down/partner'].includes(directions.join('/'))) return relativeWord(last.label, 'Brother-in-law', 'Sister-in-law', 'Sibling-in-law');
        if (directions.join('/') === 'down/partner') return relativeWord(last.label, 'Son-in-law', 'Daughter-in-law', 'Child-in-law');
        if (directions.join('/') === 'up/up/down/down') return 'Cousin';
        if (directions.join('/') === 'partner/up') return relativeWord(last.label, 'Father-in-law', 'Mother-in-law', 'Parent-in-law');
        if (directions.join('/') === 'partner/down') return "Partner's child";
        if (directions.join('/') === 'up/partner') return "Parent's partner";
        return `${last.label} of ${via}`;
      }
      visited.add(relation.otherId); queue.push({ id: relation.otherId, path });
    }
  }
  return '';
}
export function relationshipToUser(bot, id) {
  if (!bot || !bot.members?.some(person => person.id === id)) return 'Not linked yet';
  if (id === bot.rootId) return 'You';
  const person = bot.members.find(item => item.id === id);
  if (person.kind === 'pet') {
    const carers = (bot.relations || []).filter(item => item.type === 'pet' && item.to === id).map(item => item.from);
    if (!carers.length) return 'Not linked yet';
    if (carers.includes(bot.rootId)) return 'Your pet';
    return `${carers.map(carer => bot.members.find(item => item.id === carer)?.name).filter(Boolean).join(' & ')}’s pet`;
  }
  const ties = relationsFor(bot, bot.rootId).filter(item => item.otherId === id), direct = ties.find(item => item.type !== 'kin' && !isFormerTie(item)) || ties[0];
  if (direct) return direct.label;
  // A marriage that is over no longer makes in-laws: such a tie counts only when nothing else leads there.
  const found = wayToUser(bot, id, false) || wayToUser(bot, id, true);
  if (found) return found;
  // Someone with connections elsewhere in the family is not yet linked to you;
  // someone with none waits in the tree's "Not connected yet" area.
  return (bot.relations || []).some(item => item.from === id || item.to === id) ? 'Not linked to you' : 'Not connected yet';
}

let sequence = 0;
export function createFamilyBot(name, id = '') {
  const identifierValue = id || `bot_${Date.now().toString(36)}_${(++sequence).toString(36)}`;
  return normalizeFamilyBots([{ id: identifierValue, name, cardRef: '', rootId: 'self', template: standardTemplate(), members: [member('self', 'You', 'user')], relations: [], history: [] }], { strict: true })[0];
}

export function applyFamilyGrowth(bot, { memberId, type, storyDate = '', summary, updates, reviewedReply, id = '', createdAt = new Date().toISOString() } = {}) {
  const next = normalizeFamilyBots([bot], { strict: true })[0];
  const person = next?.members.find(item => item.id === memberId);
  if (!person || !['custom', 'pet'].includes(person.kind)) throw new TypeError('Record growth for a newly created family character or pet. Existing characters keep their original card or lorebook profile.');
  if (!growthTypes.has(type)) throw new TypeError('Choose an age change, lasting appearance change, lasting personality change, or important milestone. Routine updates are excluded.');
  const reason = text(summary, '', 'Why this change matters', true, 1000);
  if (!reason) throw new TypeError('Briefly explain why this is a meaningful change.');
  if (!isRecord(updates)) throw new TypeError('Choose the profile fields that changed.');
  const allowed = new Set(fieldsOf(next).map(item => item.id)), changes = [];
  for (const [fieldId, value] of Object.entries(updates)) {
    if (!safeId(fieldId) || !allowed.has(fieldId)) throw new TypeError('Growth updates use fields from this family’s character template.');
    const after = text(value, '', 'Updated profile field', true), before = person.profile[fieldId] || '';
    if (after !== before) changes.push({ fieldId, before, after });
  }
  if (!changes.length) throw new TypeError('Nothing meaningful changed in the selected profile fields.');
  if (type === 'age' && !changes.some(change => change.fieldId === 'age')) {
    throw new TypeError('An age change needs a new age. Update the age, or choose another kind of change.');
  }
  if (!text(storyDate, '', 'The story date', true, 120)) throw new TypeError('Add when this happened in the story, such as “Sixth birthday” or “Early spring”.');
  // A milestone of your own takes the room of the oldest change the story noted.
  if (next.history.length >= FAMILY_LIMITS.history) { const oldest = next.history.findIndex(isStoryChange); if (oldest >= 0) next.history.splice(oldest, 1); }
  if (next.history.length >= FAMILY_LIMITS.history) throw new TypeError(`This family already has ${FAMILY_LIMITS.history} milestones, the most it can keep. Remove an older one to record another.`);
  let eventId = id || `growth_${Date.now().toString(36)}_${(++sequence).toString(36)}`;
  identifier(eventId, 'Growth entry', true);
  if (next.history.some(item => item.id === eventId)) throw new TypeError('That growth entry is already recorded.');
  if (reviewedReply && next.history.some(item=>item.memberId===memberId && item.reviewedReply?.turn===reviewedReply.turn && item.reviewedReply.swipe===reviewedReply.swipe && item.reviewedReply.quote===reviewedReply.quote)) throw new TypeError('This source was already recorded for this member.');
  for (const change of changes) person.profile[change.fieldId] = change.after;
  next.history.push({ id: eventId, memberId: person.id, type, storyDate: text(storyDate, '', 'The story date', true, 120), summary: reason, changes, createdAt, ...(reviewedReply ? {reviewedReply} : {}) });
  return normalizeFamilyBots([next], { strict: true })[0];
}
// Corrects a milestone's story date and note. The recorded before and after values stay.
export function updateFamilyGrowth(bot, id, { storyDate, summary } = {}) {
  const next = normalizeFamilyBots([bot], { strict: true })[0], entry = next?.history.find(item => item.id === id);
  if (!entry) throw new TypeError('This milestone is no longer here. Open the Growth tab again.');
  const date = text(storyDate, '', 'The story date', true, 120), note = text(summary, '', 'Why this change matters', true, 1000);
  if (!date) throw new TypeError('Add when this happened in the story, such as “Sixth birthday” or “Early spring”.');
  if (!note) throw new TypeError('Briefly explain why this is a meaningful change.');
  entry.storyDate = date; entry.summary = note;
  return normalizeFamilyBots([next], { strict: true })[0];
}
// Removes a milestone from the journal. The person's current details stay as they are.
export function removeFamilyGrowth(bot, id) {
  const next = normalizeFamilyBots([bot], { strict: true })[0];
  if (!next?.history.some(item => item.id === id)) throw new TypeError('This milestone is no longer here. Open the Growth tab again.');
  next.history = next.history.filter(item => item.id !== id);
  return normalizeFamilyBots([next], { strict: true })[0];
}

const fold = value => typeof value === 'string' ? value.normalize('NFC').trim().toLowerCase() : '';
export function familySourceChoices(cardResult, family, name) {
  const target = fold(name), matches = new Map();
  for (const card of cardResult?.matches || []) matches.set(card.ref, {ref:card.ref, label:card.label});
  for (const person of family.members) {
    if (person.kind !== 'user' && fold(person.name) === target) {
      matches.set('member:'+person.id, {ref:'member:'+person.id, label:'Already in this family · ' + person.name});
    }
  }
  return {complete:cardResult?.complete === true, matches:[...matches.values()]};
}
