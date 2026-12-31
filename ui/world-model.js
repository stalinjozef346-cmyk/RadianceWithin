// World State and Inventory: what the story keeps between replies. One pure
// model shared by the workspace and the native tracker.
//
// The format follows the original Megumin Suite World State, in plain lines:
//   Date: …   Clock: …   Loc: …   Wx: …   {{user}}.Hands: …   Mira.Mood: …
//   Offscreen: Tomas = fetching water   Left: Old Hanna   Thread+: …   Thread-: …
// with these changes:
// - The time is a 24-hour clock of its own, apart from the calendar. It moves
//   only when the story moves it, never in real time (see world-clock.js).
// - Off screen is only for someone who stepped away and will be back soon, at
//   most OFFSCREEN_LIMIT people. Someone who leaves for a long time leaves the
//   World State, and anyone not back within OFFSCREEN_LAPSE messages drops out.
// - The author can switch parts off (world.off), and list the lines of the
//   character's own status block (world.card) so nothing is tracked twice.
// - Carrying is limited to the hands, for everyone. Pockets, bags, belts and
//   anything stowed or worn are never part of the World State.
// - Nobody's inventory is part of the World State. The player's belongings
//   live in a separate Inventory, with the money they carry (Wealth); other
//   characters' belongings are never tracked, so the player finds them out in
//   the story.
// - Each other character gains an Opinion line: how they see the player now.
// - Secrets belong to the Notebook, and events still to come to Planted Seeds.
//
// Stored values belong to the author. Story changes are a projection of the
// active transcript on top of them, so a swipe, edit or deleted reply changes
// the scene with it. The first change the author makes takes everything the
// story has done so far into the stored values (see absorbed keys).
import { BLOCK_PLACEMENT, locateHiddenBlocks, namedInUpdates, replyKey, takenIn } from './reply-blocks.js';
import { addMinutes, carryDate, clockLine, clockMinutes, clockValue, dateParts, datedInFull, formatClock, latestOf, keepWeek, minutesLater, moveDate, rollDate, sameDate, splitTime, storyClock, toldClock, weekdayOf, withinPart } from './world-clock.js';
import { byShorterName, isDescribed, nameBook, nameLine, namingRule, otherAlphabet, underName } from './story-names.js';
import { isPlace } from './message-place.js';
import { TAKE_BACK_MAX } from './last-reply.js';
import { remembered } from './remembered.js';

export const WORLD_KEY = /^w[0-9a-f]{16}$/;
export const WORLD_ABSORBED_MAX = 20000;
export const WORLD_LIMITS = Object.freeze({ cast: 24, items: 60, threads: 8, currencies: 12, qty: 9999, amount: 1e12, name: 80, item: 80, note: 80, about: 160, why: 140, log: 60, thread: 200, ops: 240 });
export const SCENE_FIELDS = Object.freeze([
  { id: 'date', line: 'Date', label: 'Calendar', size: 80 },
  { id: 'season', line: 'Season', label: 'Season', size: 60 },
  { id: 'clock', line: 'Clock', label: 'Clock', size: 5 },
  { id: 'location', line: 'Loc', label: 'Location', size: 160 },
  { id: 'weather', line: 'Wx', label: 'Weather', size: 120 },
  { id: 'mood', line: 'Atmosphere', label: 'Atmosphere', size: 120 },
  { id: 'pace', line: 'Scene phase', label: 'Scene phase', size: 40 },
  { id: 'arc', line: 'Arc', label: 'Arc phase', size: 80 },
]);
export const SCENE_PACES = Object.freeze(['Early simmer', 'Building', 'Midpoint tension', 'Climax', 'Breather']);
export const ARC_PHASES = Object.freeze(['Setup', 'Escalation', 'Complication', 'Crisis', 'Resolution']);
// Suggestions on the page only: a story's own calendar may name its seasons differently.
export const SEASON_NAMES = Object.freeze(['Early spring', 'Spring', 'Late spring', 'Early summer', 'Summer', 'Late summer', 'Early autumn', 'Autumn', 'Late autumn', 'Early winter', 'Winter', 'Late winter', 'Dry season', 'Wet season']);
// Someone off screen stepped away and is coming back soon: at most this many,
// each dropping out once this many messages pass without them coming back.
export const OFFSCREEN_LIMIT = 4;
export const OFFSCREEN_LAPSE = 16;
// Somebody no reply spoke of for this many messages is no longer in the scene.
const STILL_HERE = 16;
const FIELD = {
  outfit: { id: 'outfit', line: 'Outfit', label: 'Outfit', size: 360 },
  position: { id: 'position', line: 'Position', label: 'Position', size: 200 },
  condition: { id: 'condition', line: 'Condition', label: 'Condition', size: 240 },
  hands: { id: 'hands', line: 'Hands', label: 'In hands', size: 120 },
  mood: { id: 'mood', line: 'Mood', label: 'Mood', size: 120 },
  agenda: { id: 'agenda', line: 'Agenda', label: 'Agenda', size: 240 },
  opinion: { id: 'opinion', line: 'Opinion', label: 'Opinion of you', size: 200 },
};
export const PLAYER_FIELDS = Object.freeze([FIELD.outfit, FIELD.position, FIELD.condition, FIELD.hands]);
export const NPC_FIELDS = Object.freeze([FIELD.outfit, FIELD.position, FIELD.condition, FIELD.mood, FIELD.agenda, FIELD.hands, FIELD.opinion]);
const PLAYER_IDS = new Set(PLAYER_FIELDS.map(item => item.id));
const NPC_IDS = new Set(NPC_FIELDS.map(item => item.id));
const SIZE = Object.fromEntries([...Object.values(FIELD), ...SCENE_FIELDS].map(item => [item.id, item.size]));

// The parts the author can switch off. A part that is off is left out of what
// replies receive and of the update block, and story lines for it are ignored;
// what is stored for it stays for when it is switched on again.
export const WORLD_PARTS = Object.freeze([
  { id: 'date', group: 'scene', label: 'Calendar' }, { id: 'season', group: 'scene', label: 'Season' }, { id: 'clock', group: 'scene', label: 'Clock' },
  { id: 'location', group: 'scene', label: 'Location' }, { id: 'weather', group: 'scene', label: 'Weather' },
  { id: 'atmosphere', group: 'scene', label: 'Atmosphere' }, { id: 'pace', group: 'scene', label: 'Scene phase' },
  { id: 'arc', group: 'scene', label: 'Arc phase' }, { id: 'threads', group: 'scene', label: 'Open threads' },
  { id: 'player', group: 'people', label: 'You' }, { id: 'cast', group: 'people', label: 'People in the scene' },
  { id: 'offscreen', group: 'people', label: 'Stepped away' },
  { id: 'outfit', group: 'details', label: 'Outfits' }, { id: 'position', group: 'details', label: 'Positions' },
  { id: 'condition', group: 'details', label: 'Conditions' }, { id: 'hands', group: 'details', label: 'In hands' },
  { id: 'feelings', group: 'details', label: 'Moods' }, { id: 'agenda', group: 'details', label: 'Agendas' },
  { id: 'opinion', group: 'details', label: 'Opinions of you' },
]);
const PART_IDS = new Set(WORLD_PARTS.map(part => part.id));
export const SCENE_PART = Object.freeze({ date: 'date', season: 'season', clock: 'clock', location: 'location', weather: 'weather', mood: 'atmosphere', pace: 'pace', arc: 'arc' });
export const DETAIL_PART = Object.freeze({ outfit: 'outfit', position: 'position', condition: 'condition', hands: 'hands', mood: 'feelings', agenda: 'agenda', opinion: 'opinion' });
export const normalizeOff = value => Array.isArray(value) ? [...new Set(value.filter(id => typeof id === 'string' && PART_IDS.has(id)))] : [];
const offSet = value => new Set(normalizeOff(value instanceof Set ? [...value] : value));

// The character's own status block: the lines a card writes in every reply,
// such as Day, Time or Location. Each line may feed one World State part,
// which then takes its value from the reply instead of tracking it twice.
export const CARD_LIMITS = Object.freeze({ items: 24, label: 40, title: 40, value: 200 });
export const CARD_FEEDS = Object.freeze([
  { id: '', label: 'Nothing: only in the reply' }, { id: 'date', label: 'Calendar' }, { id: 'season', label: 'Season' }, { id: 'clock', label: 'Clock' },
  { id: 'time', label: 'Calendar and clock' }, { id: 'location', label: 'Location' }, { id: 'weather', label: 'Weather' },
  { id: 'mood', label: 'Atmosphere' }, { id: 'pace', label: 'Scene phase' }, { id: 'arc', label: 'Arc phase' },
  { id: 'condition', label: 'Your condition' }, { id: 'present', label: 'Who is in the scene' },
]);
const FEED_IDS = new Set(CARD_FEEDS.map(feed => feed.id));
// The World State part each feed stands in for.
export const FEED_PART = Object.freeze({ date: 'date', season: 'season', clock: 'clock', time: 'clock', location: 'location', weather: 'weather', mood: 'atmosphere', pace: 'pace', arc: 'arc', condition: 'condition', present: 'cast' });
const labelFold = text => squash(text).toLowerCase().replace(/[^\p{L}\p{N}&/ ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const FEED_WORDS = [
  ['time', /^(?:date ?(?:&|and|\/) ?time|time ?(?:&|and|\/) ?date|datetime|date time)$/],
  ['date', /^(?:date|day|days|calendar|day count|current date|today|in game date|world date)$/],
  ['clock', /^(?:time|clock|hour|current time|time of day|local time)$/],
  ['season', /^(?:season|current season|time of year)$/],
  ['location', /^(?:location|loc|place|where|area|region|setting|current location|locale)$/],
  ['weather', /^(?:weather|wx|temperature|temp|climate|forecast)$/],
  ['mood', /^(?:atmosphere|ambience|ambiance|scene mood|vibe)$/],
  ['pace', /^(?:pace|scene pace|tempo|scene phase)$/],
  ['arc', /^(?:arc|arc phase|story arc|chapter|act|phase)$/],
  ['condition', /^(?:condition|health|injuries|injury|wounds|status effects?)$/],
  ['present', /^(?:present|people present|characters present|in scene|in the scene|nearby|company|companions)$/],
];
// The part a line of the status block most likely feeds, from its label.
export function cardFeed(label, path = false) {
  if (path) return 'location';
  const said = labelFold(label);
  return FEED_WORDS.find(([, test]) => test.test(said))?.[0] || '';
}
export const sameLabel = (a, b) => labelFold(a) === labelFold(b);
export function normalizeCard(value, { strict = false } = {}) {
  if (!Array.isArray(value)) { fail(strict, 'world.card', 'a list'); return []; }
  if (value.length > CARD_LIMITS.items) fail(strict, 'world.card', `a list of up to ${CARD_LIMITS.items} lines`);
  const result = [], seen = new Set();
  for (const [index, item] of value.slice(0, CARD_LIMITS.items).entries()) {
    const path = `world.card.${index}`;
    if (!isRecord(item)) { fail(strict, path, 'an object'); continue; }
    const label = text(item, 'label', CARD_LIMITS.label, path, strict);
    const key = (item.path === true ? '→' : '') + labelFold(label);
    if (!labelFold(label) || seen.has(key)) { fail(strict, `${path}.label`, 'a label used once'); continue; }
    seen.add(key);
    const feeds = typeof item.feeds === 'string' && FEED_IDS.has(item.feeds) ? item.feeds : '';
    if (Object.hasOwn(item, 'feeds') && feeds !== item.feeds) fail(strict, `${path}.feeds`, 'a World State part');
    const entry = { label, show: item.show !== false, feeds };
    if (item.path === true) entry.path = true;
    result.push(entry);
  }
  return result;
}
// "Day: 417" feeds the calendar as "Day 417".
export function cardValue(item, value) {
  const raw = clip(value, CARD_LIMITS.value);
  const clean = /\.\.$/.test(raw) ? raw : raw.replace(/[.;,]+$/, '').trim();
  if (!clean) return '';
  if (item?.feeds === 'date' && /^\d{1,7}$/.test(clean) && /^days?$/i.test(squash(item.label))) return `Day ${clean}`;
  return clean;
}
// What one status block line said, as recorded at the author's save: the same
// reading afterwards does not undo their edit, a new one does.
export const cardSignature = entry => `${entry?.path === true ? '→' : ''}${labelFold(entry?.label)}|${squash(entry?.value).slice(0, CARD_LIMITS.value)}`;
// ------------------------------------------------------------------- text --
const squash = remembered(text => String(text ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim());
const clip = (text, size) => { const clean = squash(text); return clean.length > size ? clean.slice(0, size - 1).trimEnd() + '…' : clean; };
// A long description ends after a whole part or word, never in the middle of one.
const clipSaid = (text, size) => { const clean = squash(text); if (clean.length <= size) return clean; const cut = clean.slice(0, size - 1), at = [/^(.*)[,;.](?=\s)/, /^(.*)\s/].map(end => end.exec(cut)?.[1].length ?? 0).find(length => length > size * .6); return cut.slice(0, at || undefined).trimEnd() + '…'; };
const folded = text => squash(text).toLowerCase().replace(/^(?:the|a|an)\s+/, '');
const fold = remembered(folded);
const words = text => fold(text).split(/[^\p{L}\p{N}'-]+/u).filter(Boolean);
const VES = { knives: 'knife', loaves: 'loaf', leaves: 'leaf', scarves: 'scarf', wolves: 'wolf', shelves: 'shelf', halves: 'half', wives: 'wife', lives: 'life', thieves: 'thief', elves: 'elf', calves: 'calf', hooves: 'hoof' };
const singular = word => VES[word] ?? (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? /[^aeiou]ies$/.test(word) && word.length > 4 ? `${word.slice(0, -3)}y` : /(?:ch|sh|x|z|ss|[^aeiou]o)es$/.test(word) ? word.slice(0, -2) : word.slice(0, -1) : word);
const itemFold = remembered(text => words(text).map(singular).join(' '));

// What a character holds, and nothing else: at most one thing per hand. A
// part is dropped when it is put somewhere other than the hands (in a pocket,
// on a belt, at the hip, across the back), stowed or worn, or when it is a bag
// listing its contents. Something held that happens to be a bag, a pack of
// cards or a pocket watch stays, and so does anything held in a hand or palm.
const CONTAINERS = 'pockets?|bags?|backpacks?|packs?|knapsacks?|rucksacks?|pouch(?:es)?|satchels?|belts?|holsters?|sheaths?|scabbards?|purses?|wallets?|quivers?|bandoliers?|saddlebags?|sacks?|hips?|side|waist|waistband|boots?|coat|jacket|cloak|vest|sleeves?|back|shoulders?|neck|wrists?|apron|sash|bodice|inventory';
const PLACED = new RegExp(`\\b(?:in|inside|into|on|at|from|under|behind|across|over|within|against|around|down)\\s+(?:(?:his|her|their|my|your|its|the|a|an|one|both|each)\\s+)?(?:[\\w'-]+\\s+){0,2}?(?:${CONTAINERS})\\b`, 'i');
const STOWED = /\b(?:stowed|tucked|strapped|slung|sheathed|holstered|worn|wearing|packed|stashed|clipped|buckled|belted|pocketed|hanging from|hung from|hung at)\b/i;
const LISTING = /\b(?:bags?|backpacks?|packs?|knapsacks?|rucksacks?|pouch(?:es)?|satchels?|purses?|wallets?|sacks?|quivers?)\s*\(/i;
const HELD = /\b(?:hands?|palms?|fists?|fingers?|grip|grips|gripp(?:ed|ing)|grasp(?:s|ed|ing)?|hold(?:s|ing)?|held|clutch(?:es|ed|ing)?|cradl(?:es|ed|ing)|brandish(?:es|ed|ing)|wield(?:s|ed|ing)|raised|outstretched|aloft)\b|\b(?:arms?|wrists?)\s+(?:wrapped|locked|linked|folded|crossed|bound|tied|cuffed|chained|around|behind)\b|\b(?:bound|tied|cuffed|handcuffed|shackled|chained|manacled)\s+(?:together\s+)?(?:behind|in front)\b|\bcarr(?:y|ies|ying)\b.+\b(?:over|across|on)\s+(?:his|her|their|one|both)\s+(?:shoulders?|back)\b/i;
const EMPTY_HANDS = /^(?:empty|none|nothing|free|bare|empty[- ]handed|-+|n\/a)\.?$|\b(?:hands?\s+(?:are|is)\s+(?:empty|free|bare)|empty[- ]handed|nothing\s+in\s+(?:(?:his|her|their|my|your|its)\s+)?hands?)\b/i;
// "(left)", "(right hand)", "(in both hands)": which hand holds it.
const HAND_SIDE = /\(\s*(?:in\s+)?(?:the\s+|his\s+|her\s+|their\s+|my\s+|your\s+|its\s+)?(?:left|right|both|each|one|off|main)(?:\s+hands?)?\s*\)/i;
const TRAILING = /^(?:held|raised|gripped|clutched|tight(?:ly)?|loosely|ready|drawn|outstretched|up|out|aloft|lowered|forgotten)\b/i;
// "a sword, sheathed at her hip": a part that only says where the last thing went belongs to it.
const WHERE_NEXT = /^(?:stowed|tucked|strapped|slung|sheathed|holstered|worn|packed|stashed|clipped|buckled|belted|pocketed|hanging|hung|kept|put away|in|inside|into|on|at|under|behind|across|over|within|against|around|down)\b/i;
// Splits on commas, semicolons and "and a/the …", never inside brackets.
function listParts(text) {
  const parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(' || c === '[') depth++;
    else if ((c === ')' || c === ']') && depth > 0) depth--;
    else if (depth === 0 && (c === ',' || c === ';')) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts.flatMap(part => depth ? [part] : part.split(/\s+(?:and|plus)\s+(?=(?:a|an|the|his|her|their|my|your|its|one|two|some)\b)/i))
    .map(part => part.replace(/^\s*(?:and|plus)\s+/i, '').replace(/[.]+\s*$/, '').trim()).filter(Boolean);
}
export function handsParts(text) {
  const clean = stripQuotes(squash(text));
  if (!clean) return { value: '', dropped: 0 };
  if (EMPTY_HANDS.test(clean)) return { value: 'Empty', dropped: 0 };
  const parts = [];
  for (const part of listParts(clean)) {
    if (parts.length && (TRAILING.test(part) || WHERE_NEXT.test(part))) parts[parts.length - 1] += ', ' + part;
    else parts.push(part);
  }
  // "Empty (right)" is an empty hand; "Bag (left)" is a bag held in the left hand, not a bag listing its contents.
  const things = parts.filter(part => !EMPTY_HANDS.test(part.replace(HAND_SIDE, '').trim()));
  const held = things.filter(part => HELD.test(part) || HAND_SIDE.test(part) || (!PLACED.test(part) && !STOWED.test(part) && !LISTING.test(part)));
  const kept = held.slice(0, 2);
  return { value: kept.length ? clip(kept.join(', '), FIELD.hands.size) : 'Empty', dropped: things.length - kept.length };
}
export const handsValue = text => handsParts(text).value;

// Outfits and notes describe a person, never what they own: an amount of money or a bag with its
// contents is dropped, and what it was in stays ("Long coat with a purse of 12 silver" is a long coat).
// "3 gold buttons", "a 2 piece suit" and "a robe worth 50 gold" are no money on them.
const MONEY = /(?<!\bworth (?:about |over |some )?)\b\d[\d,.]*\s*(?:gold|silver|copper|platinum|coins?|credits?|dollars?|crowns?|marks?|gp|sp|cp|pieces?)\b(?:\s+(?:coins?|pieces?|crowns?|marks?)\b)?(?!\s+(?!(?:in|inside|on|at|and|or|hidden|tucked|left|total|sewn into)\b)\p{L})/iu;
// "satchel (rope, 2 apples)" lists what is in it; "satchel (brown leather)" and "with a brass buckle" say how it looks.
const LOOKS = '(?:leather|cloth|canvas|silk|wool(?:en|len)?|hide|fur|linen|cotton|velvet)\\b', BAG = '(?:bags?|backpacks?|packs?|knapsacks?|rucksacks?|pouch(?:es)?|satchels?|purses?|wallets?|sacks?)';
const CONTENTS = new RegExp(`\\b${BAG}\\s*(?:\\((?![^()]*\\b(?:${LOOKS}|(?:brown|black|white|red|blue|green|gr[ae]y|worn|empty|closed|slung|strapped|over|across)\\b))|(?:of|with|full of|containing|stuffed with)\\s+(?!(?:[a-z-]+\\s+){0,3}(?:${LOOKS}|(?:buckles?|straps?|clasps?|embroidery|trim(?:mings?)?|stitching|patch(?:es)?|handles?|fringes?|holes?|drawstrings?)\\b)))`, 'i');
const ONLY_BAG = new RegExp(`^(?:(?:an?|the|his|her|their|one|\\d+)\\s+)?(?:[\\p{L}-]+\\s+){0,2}${BAG}$`, 'iu');
export function belongingsParts(text) {
  const clean = squash(text);
  if (!clean) return { value: '', dropped: 0 };
  const parts = listParts(clean), kept = [];
  let dropped = 0;
  for (const part of parts) {
    const at = [MONEY, CONTENTS].map(pattern => pattern.exec(part)?.index ?? -1).filter(index => index >= 0);
    if (!at.length) { kept.push(part); continue; }
    dropped++;
    const worn = /^(.*\S)\s+(?:with|and|holding|carrying|hiding|containing)\s+/i.exec(part.slice(0, Math.min(...at)))?.[1] ?? '';
    if (worn && !ONLY_BAG.test(worn)) kept.push(worn);
  }
  return dropped ? { value: kept.join(', '), dropped } : { value: clean, dropped: 0 };
}

// -------------------------------------------------------------- validation --
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = (strict, path, expectation) => { if (strict) throw new TypeError(`${path} must be ${expectation}.`); };
function text(record, key, size, path, strict) {
  if (!Object.hasOwn(record, key)) return '';
  const value = record[key];
  if (typeof value !== 'string') { fail(strict, `${path}.${key}`, 'text'); return ''; }
  if (value.length > size * 4) fail(strict, `${path}.${key}`, `text up to ${size * 4} characters`);
  return clip(value, size);
}

export function normalizePlayer(value, { strict = false } = {}) {
  const result = { outfit: '', position: '', condition: '', hands: '' };
  if (!isRecord(value)) { fail(strict, 'world.player', 'an object'); return result; }
  for (const field of PLAYER_FIELDS) result[field.id] = field.id === 'hands' ? handsValue(text(value, field.id, field.size, 'world.player', strict)) : text(value, field.id, field.size, 'world.player', strict);
  if (isPlace(value.updatedAt) && value.updatedAt !== 0) result.updatedAt = value.updatedAt;
  return result;
}

export function normalizeCast(value, { strict = false } = {}) {
  if (!Array.isArray(value)) { fail(strict, 'world.cast', 'a list'); return []; }
  if (value.length > WORLD_LIMITS.cast) fail(strict, 'world.cast', `a list of up to ${WORLD_LIMITS.cast} people`);
  const result = [], seen = new Set();
  for (const [index, item] of value.slice(0, WORLD_LIMITS.cast).entries()) {
    const path = `world.cast.${index}`;
    if (!isRecord(item)) { fail(strict, path, 'an object'); continue; }
    const name = text(item, 'name', WORLD_LIMITS.name, path, strict);
    if (!name || seen.has(fold(name))) { fail(strict, `${path}.name`, 'a name used once'); continue; }
    seen.add(fold(name));
    const person = { name, present: item.present !== false, note: text(item, 'note', 160, path, strict) };
    for (const field of NPC_FIELDS) person[field.id] = field.id === 'hands' ? handsValue(text(item, field.id, field.size, path, strict)) : text(item, field.id, field.size, path, strict);
    for (const key of ['addedAt', 'updatedAt', 'seenAt']) if (isPlace(item[key]) && item[key] !== 0) person[key] = item[key];
    // When someone stepped away, counted in messages, so they drop out if they do not come back.
    if (!person.present && isPlace(item.awayAt) && item.awayAt !== 0) person.awayAt = item.awayAt;
    if (!person.present && typeof item.place === 'string' && item.place) person.place = clip(item.place, SIZE.location);
    result.push(person);
  }
  return result;
}

function quantity(value) { return Number.isSafeInteger(value) ? Math.max(1, Math.min(WORLD_LIMITS.qty, value)) : 1; }
export function normalizeItems(value, { strict = false } = {}) {
  if (!Array.isArray(value)) { fail(strict, 'inventory.items', 'a list'); return []; }
  if (value.length > WORLD_LIMITS.items) fail(strict, 'inventory.items', `a list of up to ${WORLD_LIMITS.items} items`);
  const result = [], seen = new Set();
  for (const [index, item] of value.slice(0, WORLD_LIMITS.items).entries()) {
    const path = `inventory.items.${index}`;
    if (!isRecord(item)) { fail(strict, path, 'an object'); continue; }
    const name = text(item, 'name', WORLD_LIMITS.item, path, strict);
    if (!name || seen.has(itemFold(name))) { fail(strict, `${path}.name`, 'an item name used once'); continue; }
    seen.add(itemFold(name));
    if (Object.hasOwn(item, 'qty') && (!Number.isSafeInteger(item.qty) || item.qty < 1 || item.qty > WORLD_LIMITS.qty)) fail(strict, `${path}.qty`, `a whole number from 1 to ${WORLD_LIMITS.qty}`);
    const entry = { name, qty: quantity(item.qty), note: text(item, 'note', WORLD_LIMITS.note, path, strict) }, why = text(item, 'why', WORLD_LIMITS.why, path, strict), about = text(item, 'about', WORLD_LIMITS.about, path, strict);
    if (about) entry.about = about;
    if (why) entry.why = why;
    if (isPlace(item.addedAt) && item.addedAt !== 0) entry.addedAt = item.addedAt;
    result.push(entry);
  }
  return result;
}

const money = value => Math.round(Math.max(0, Math.min(WORLD_LIMITS.amount, value)) * 100) / 100;
export function normalizeWealth(value, { strict = false } = {}) {
  if (!Array.isArray(value)) { fail(strict, 'inventory.wealth', 'a list'); return []; }
  if (value.length > WORLD_LIMITS.currencies) fail(strict, 'inventory.wealth', `a list of up to ${WORLD_LIMITS.currencies} currencies`);
  const result = [], seen = new Set();
  for (const [index, item] of value.slice(0, WORLD_LIMITS.currencies).entries()) {
    const path = `inventory.wealth.${index}`;
    if (!isRecord(item)) { fail(strict, path, 'an object'); continue; }
    const currency = text(item, 'currency', 40, path, strict);
    if (!currency || seen.has(fold(currency))) { fail(strict, `${path}.currency`, 'a currency name used once'); continue; }
    if (typeof item.amount !== 'number' || !Number.isFinite(item.amount) || item.amount < 0 || item.amount > WORLD_LIMITS.amount) { fail(strict, `${path}.amount`, 'an amount of at least 0'); continue; }
    seen.add(fold(currency));
    result.push({ currency, amount: money(item.amount) });
  }
  return result;
}

// What came in, went out or moved, and in which message, oldest first. `own`
// marks the author's own changes.
export function normalizeInventoryLog(value, { strict = false } = {}) {
  if (!Array.isArray(value)) { fail(strict, 'inventory.log', 'a list'); return []; }
  const amount = number => typeof number === 'number' && Number.isFinite(number) && number >= 0 && number <= WORLD_LIMITS.amount;
  const result = [];
  for (const [index, item] of value.slice(-WORLD_LIMITS.log).entries()) {
    const path = `inventory.log.${index}`;
    if (!isRecord(item)) { fail(strict, path, 'an object'); continue; }
    const name = text(item, 'name', WORLD_LIMITS.item, path, strict);
    if (!name || !['item', 'money'].includes(item.kind) || !isPlace(item.at) || !amount(item.from) || !amount(item.to)) { fail(strict, path, 'a change with a name, a message number and how many before and after'); continue; }
    const entry = { at: item.at, kind: item.kind, name, from: item.from, to: item.to };
    for (const [key, size] of [['why', WORLD_LIMITS.why], ['where', WORLD_LIMITS.note]]) { const said = text(item, key, size, path, strict); if (said) entry[key] = said; }
    if (item.own === true) entry.own = true;
    result.push(entry);
  }
  return result;
}
// Adds a change to the log: one entry for each thing in a message, and none for
// something that came and went again in the same message.
export function recordChange(log, change) {
  const same = log.find(entry => entry.at === change.at && entry.kind === change.kind && !entry.own === !change.own && (change.kind === 'item' ? sameItem : sameName)(entry.name, change.name));
  const entry = same ?? { at: change.at, kind: change.kind, name: change.name, from: change.from, to: change.to };
  entry.to = change.to;
  const why = clip(change.why ?? '', WORLD_LIMITS.why);
  if (why && !(entry.why ?? '').includes(why)) entry.why = clip(entry.why ? `${entry.why}; ${why}` : why, WORLD_LIMITS.why);
  if (change.where) entry.where = clip(change.where, WORLD_LIMITS.note);
  if (change.own) entry.own = true;
  if (!same) log.push(entry);
  if (entry.from === entry.to && !entry.where) log.splice(log.indexOf(entry), 1);
  if (log.length > WORLD_LIMITS.log) log.splice(0, log.length - WORLD_LIMITS.log);
}
// "in the backpack" and "backpack" are one place.
// Things simply on the player have no place, and "cracked" is what something is like, not where it is.
const ON_THEM = /^(?:(?:carried|kept|worn)\s+)?(?:(?:on|with)\s+(?:him|her|them|you|me|it)(?:self|selves)?|on\s+(?:(?:his|her|their|my|your)\s+)?person|on\s+hand|carried(?:\s+(?:along|openly|loose))?|person)$/i;
const CONDITION = /^(?:slightly |completely |fully |mostly |badly |nearly |almost |half[- ]|partly |partially |still |very |now )?(?:broken|cracked|empty|full|eaten|used|unused|worn|damaged|torn|sealed|unsealed|open(?:ed)?|unopened|new|old|dead|locked|unlocked|folded|wrapped|wet|dry|dirty|clean|lit|unlit|rusty|rusted|sharp|dull|charged|uncharged|intact|bent|burn[et]d?|stained|fresh|stale|spoiled|warm|cold|repaired|mended|depleted|drained|discharged|dying|low|missing|without|no|un(?:powered|usable|touched|lit)|powered|switched|turned|contain(?:s|ing)|holding|filled|with)\b(?!\s+(?:on|in|at|inside|under|across)\b)/i;
// "(tracksuit pocket, dead battery)" says both: where it is kept, and what it is like.
// A size, such as "10 m", is what it is like.
const noteParts = (note, like) => squash(note).split(/\s*(?:;|,(?!\d))\s*/).filter(part => part && (CONDITION.test(part) || MEASURE.test(part)) === like).join(', ');
export const conditionOf = note => noteParts(note, true);
export function placeOf(note) {
  const said = noteParts(note, false);
  if (!said || ON_THEM.test(said)) return '';
  return said.replace(/^(?:(?:now|safely|still)\s+)?(?:(?:stowed|tucked|kept|packed|stored|left|carried|put)\s+(?:(?:away|safely|securely)\s+)?)?(?:(?:(?:tied|fastened|clipped|attached|strapped|buckled|hung|hanging|slung|sheathed|holstered)\s+(?:(?:safely|securely)\s+)?(?:to|from|over|around|on|onto|at|in|across)|in|inside|into|on|at)\s+)?(?:(?:his|her|their|my|your|its|the|a|an)\s+)?/i, '') || said;
}
// How a place reads as a heading: "in the backpack" is Backpack.
export const placeLabel = note => { const place = placeOf(note); return place.charAt(0).toUpperCase() + place.slice(1); };

export const threadList = value => (typeof value === 'string' ? value.split(/\n+/) : Array.isArray(value) ? value : [])
  .map(item => clip(item, WORLD_LIMITS.thread)).filter(Boolean).slice(0, WORLD_LIMITS.threads);

// How the stored lists tell names apart: "The guard" and "Guard" are one
// person, and "Arrow" and "Arrows" one item.
export const sameName = (a, b) => fold(a) === fold(b);
export const sameItem = (a, b) => itemFold(a) === itemFold(b);

// Seeds the structured cast from the older free-text "People in the scene".
// The player's own entry ("me", "you", "Kai (me)") is not a person here.
export function castFromPeople(text) {
  const raw = String(text ?? '');
  const parts = /[;\n]/.test(raw) ? raw.split(/[;\n]+/) : raw.split(',');
  const seen = new Set();
  return parts.map(part => clip(part, WORLD_LIMITS.name)).filter(name => name && !/^(?:me|you|myself|yourself|\{\{user\}\})$|\((?:me|you)\)$/i.test(name) && !seen.has(fold(name)) && seen.add(fold(name)))
    .slice(0, WORLD_LIMITS.cast).map(name => ({ name, present: true, note: '', outfit: '', position: '', condition: '', mood: '', agenda: '', hands: '', opinion: '' }));
}

// The author's stored world, from workspace values.
export function storedWorld(values = {}) {
  const v = isRecord(values) ? values : {};
  const scene = {};
  for (const field of SCENE_FIELDS) scene[field.id] = clip(typeof v[`demo.world.${field.id}`] === 'string' ? v[`demo.world.${field.id}`] : '', field.size);
  // Before the clock had its own line, one Time line held both ("Day 3 · Early evening").
  if (!Object.hasOwn(v, 'demo.world.date') && !Object.hasOwn(v, 'demo.world.clock') && typeof v['demo.world.time'] === 'string') {
    const split = splitTime(v['demo.world.time']);
    scene.date = clip(split.date, 80); scene.clock = split.clock;
  }
  scene.clock = clockValue(scene.clock);
  return {
    scene, threads: threadList(v['demo.world.threads']),
    player: normalizePlayer(isRecord(v['world.player']) ? v['world.player'] : {}),
    cast: normalizeCast(Array.isArray(v['world.cast']) ? v['world.cast'] : []),
    items: normalizeItems(Array.isArray(v['inventory.items']) ? v['inventory.items'] : []),
    wealth: normalizeWealth(Array.isArray(v['inventory.wealth']) ? v['inventory.wealth'] : []),
    log: normalizeInventoryLog(Array.isArray(v['inventory.log']) ? v['inventory.log'] : []),
  };
}

// Workspace values for a world view, as the author's own.
export function worldValues(view) {
  const values = {};
  for (const field of SCENE_FIELDS) values[`demo.world.${field.id}`] = view.scene[field.id] || '';
  values['demo.world.threads'] = view.threads.join('\n');
  // "Reply N" marks what the story changed since the author's last edit.
  const plain = ({ addedAt, updatedAt, ...rest }) => rest;
  values['world.player'] = plain(normalizePlayer(view.player));
  values['world.cast'] = normalizeCast(view.cast).map(plain);
  values['inventory.items'] = normalizeItems(view.items).map(plain);
  values['inventory.wealth'] = normalizeWealth(view.wealth);
  values['inventory.log'] = normalizeInventoryLog(view.log ?? []);
  return values;
}

// A saved world holds everything the story did up to that save, the last reply included. That one
// reply can still be swiped, rewritten or deleted, so the save also keeps the world without it:
// world.before = { index, keys, values }, the reply's place, its update keys and the values then.
// For going back further, the few replies before it are kept too (before.earlier), each with only the
// values that are not as in the world after it. In a list there, a number is the entry at that place in
// the list after it, and [place, fields, gone] is that entry with other fields, or without some.
const written = value => JSON.stringify(value);
function packedList(after, list) {
  const known = after.map(written);
  return list.map(item => {
    const at = known.indexOf(written(item)), kin = at < 0 && item.name !== undefined ? after.findIndex(other => other.name === item.name) : -1;
    if (at >= 0 || kin < 0) return at >= 0 ? at : item;
    return [kin, Object.fromEntries(Object.entries(item).filter(([key, value]) => written(value) !== written(after[kin][key]))), Object.keys(after[kin]).filter(key => !Object.hasOwn(item, key))];
  });
}
const unpackedList = (after, list) => list.map(item => {
  if (!Array.isArray(item)) return Number.isSafeInteger(item) ? after[item] : item;
  const [at, fields, gone] = item, out = { ...after[at], ...(isRecord(fields) ? fields : {}) };
  for (const key of Array.isArray(gone) ? gone : []) delete out[key];
  return out;
});
const packed = (after, values) => Object.fromEntries(Object.entries(values).filter(([key, value]) => written(value) !== written(after[key])).map(([key, value]) => [key, Array.isArray(value) ? packedList(after[key], value) : value]));
const unpacked = (after, values) => ({ ...after, ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Array.isArray(value) && Array.isArray(after[key]) ? unpackedList(after[key], value) : value])) });
// All of them with their whole worlds, the newest first.
export function worldsBefore(value, { strict = false } = {}) {
  const levels = [];
  for (let level = value, after = null; level !== null && level !== undefined && levels.length < TAKE_BACK_MAX; level = level.earlier) {
    if (!isRecord(level) || !Number.isSafeInteger(level.index) || level.index < 0 || !Array.isArray(level.keys) || !level.keys.length || !isRecord(level.values)) { fail(strict, 'world.before', 'nothing, or a reply with its keys and the world before it'); break; }
    const keys = level.keys.filter(key => typeof key === 'string' && WORLD_KEY.test(key)).slice(0, 16);
    if (!keys.length || (after && level.index >= after.index)) break;
    levels.push(after = { index: level.index, keys, values: worldValues(storedWorld(after ? unpacked(after.values, level.values) : level.values)) });
  }
  return levels;
}
// Those worlds as they are saved.
export const packedBefore = levels => levels.reduceRight((earlier, level, at) => {
  return { ...level, values: at ? packed(levels[at - 1].values, level.values) : level.values, ...(earlier ? { earlier } : {}) };
}, null);
export const normalizeBefore = (value, options) => packedBefore(worldsBefore(value, options));
// What the story goes on from: the saved world, or the one without its last replies, as far back as
// none of their updates is in the chat any more. `replies` are all updates in the chat, those of a
// paused part too; null when the chat was not read. `from` is the place of the first one gone, else null.
export function startingWorld(values, replies) {
  const levels = Array.isArray(replies) ? worldsBefore(values?.['world.before']) : [], here = new Set(replies?.map(reply => reply?.key));
  const first = levels.findIndex(level => level.keys.some(key => here.has(key))), gone = first < 0 ? levels : levels.slice(0, first);
  if (!gone.length) return { stored: storedWorld(values), from: null, gone: [] };
  return { stored: storedWorld(gone.at(-1).values), from: gone.at(-1).index, gone: gone.flatMap(level => level.keys) };
}
// The author's change made to a world without the last replies too. `full` is what they saw, `wanted`
// what they made of it. A number they changed moves by as much; anything else they set stands.
// `minutes`: how far they moved the clock on, instead of setting it.
export function rebaseWorld(before, full, wanted, { minutes = 0 } = {}) {
  const [out, had, want] = [before, full, wanted].map(view => storedWorld(worldValues(view)));
  const sceneCleared = !SCENE_FIELDS.some(field => want.scene[field.id]) && !want.threads.length && !want.cast.length;
  if (sceneCleared && (SCENE_FIELDS.some(field => had.scene[field.id]) || had.threads.length || had.cast.length)) Object.assign(out, { scene: want.scene, threads: [], cast: [], player: want.player });
  else {
    if (minutes > 0) { Object.assign(out.scene, addMinutes(out.scene, minutes)); Object.assign(want.scene, { date: had.scene.date, clock: had.scene.clock }); }
    for (const { id } of SCENE_FIELDS) if (want.scene[id] !== had.scene[id]) out.scene[id] = want.scene[id];
    for (const { id } of PLAYER_FIELDS) if (want.player[id] !== had.player[id]) out.player[id] = want.player[id];
    out.threads = threadList([...out.threads.filter(thread => want.threads.includes(thread) || !had.threads.includes(thread)), ...want.threads.filter(thread => !had.threads.includes(thread) && !out.threads.includes(thread))]);
    const find = (people, name) => people.find(person => sameName(person.name, name));
    out.cast = out.cast.filter(person => find(want.cast, person.name) || !find(had.cast, person.name));
    for (const person of want.cast) {
      const old = find(had.cast, person.name), here = find(out.cast, person.name);
      if (here) { for (const key of ['name', 'present', 'note', 'awayAt', ...NPC_IDS]) if (person[key] !== old?.[key]) here[key] = person[key]; }
      else if (!old) out.cast.push(person);
    }
  }
  if (!want.items.length && !want.wealth.length && !want.log.length && had.log.length) return Object.assign(out, { items: [], wealth: [], log: [] });
  const item = (items, name) => items.find(entry => sameItem(entry.name, name));
  out.items = out.items.filter(entry => item(want.items, entry.name) || !item(had.items, entry.name));
  for (const entry of want.items) {
    const old = item(had.items, entry.name), here = item(out.items, entry.name);
    if (!old) { if (here) Object.assign(here, entry); else out.items.push(entry); }
    else if (here) { here.qty += entry.qty - old.qty; for (const key of ['name', 'note', 'about', 'why']) if (entry[key] !== old[key]) here[key] = entry[key]; }
  }
  out.items = out.items.filter(entry => entry.qty > 0);
  const purse = (wealth, name) => wealth.find(entry => sameCurrency(entry.currency, name));
  out.wealth = out.wealth.filter(entry => purse(want.wealth, entry.currency) || !purse(had.wealth, entry.currency));
  for (const entry of want.wealth) {
    const old = purse(had.wealth, entry.currency), here = purse(out.wealth, entry.currency);
    if (here) here.amount = money(here.amount + entry.amount - (old?.amount ?? 0)); else if (!old) out.wealth.push(entry);
  }
  // The author's own entries in the history: new ones, and ones a further step changed.
  const line = entry => JSON.stringify(entry), hadLog = new Set(had.log.map(line)), wantLog = new Set(want.log.map(line)), kept = new Set(out.log.map(line));
  out.log = [...out.log.filter(entry => wantLog.has(line(entry)) || !hadLog.has(line(entry))), ...want.log.filter(entry => !hadLog.has(line(entry)) && !kept.has(line(entry)))];
  return out;
}

// ---------------------------------------------------------------- parsing --
const plainLine = line => line.replace(/^([^:：]{1,120})：\s*/, '$1: ').replace(/<[^>]*>/g, '').replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/\*+|__|`/g, '').replace(/(^|[\s:])_(?=\S)|(?<=\S)_(?=[\s:]|$)/g, '$1').trim();
// Full-width signs and digits, as Chinese and Japanese lines have them: "回復薬ｘ２（鞄）".
const narrow = text => text.replace(/[０-９ｘＸ（）：；｜＋－＝．／＃]/g, sign => String.fromCharCode(sign.charCodeAt(0) - 0xfee0)).replace(/(?<=\d)，(?=\d{3}(?!\d))/g, ',');
// Marks around the whole value go; `"Loud" and merry` keeps its own.
const stripQuotes = value => { const inner = value.replace(/^["'“”„]+|["'“”]+$/g, '').trim(); return /["“”„]/.test(inner) ? value.trim() : inner; };
const UNCHANGED = /^(?:(?:(?:still|exactly) )?(?:the )?same(?: (?:place|as (?:before|above|ever|earlier|previous(?:ly)?|last (?:time|turn|reply|scene))))?|(?:still )?unchanged(?: (?:from|since) .{1,40})?|(?:no|not) (?:real |new |visible )?change[sd]?(?: (?:from|since) .{1,40}| here| this (?:turn|reply))?|as before|n\/a|-+)[.。]?$/i;
// The preset fills a template's unknown fields with "unknown" or "none": a season
// that is not known yet is no season, so the story can still record it later.
const NO_SEASON = /^(?:unknown|none|unclear|unspecified|undetermined|not (?:yet )?(?:established|known|clear|stated|specified|mentioned|shown)|tbd|tba|\?+|—|–)\.?$/i;
// What each line of the update block asks for (see worldPrompt).
const ASKS = Object.freeze({
  outfit: 'everything worn, from head to foot, each piece with its color and material, and what is torn, wet or stained',
  position: 'the exact spot, the pose and what they are doing there',
  condition: 'how their body fares and why, such as tired, hungry, hurt, drunk or soaked; Fine when nothing ails them',
  mood: 'what they feel and what caused it, in a few words',
  agenda: 'what they want right now and how they go about it',
  hands: 'what each hand holds, or Empty',
  about: 'what it looks like, what it does and what state it is in',
  // The player's own Condition where Body State keeps the injuries.
  passing: 'a passing state and why, such as tired, hungry, drunk or soaked, never an injury, which belongs to Body State; Fine when nothing ails them',
});
const ALIKE = 'the same for them';
// A model that copies the example block word for word changes nothing.
const PLACEHOLDERS = new Set([...Object.values(ASKS), ALIKE].map(text => text.toLowerCase()).concat(['the new time', 'the new place', 'the new weather', 'the scene’s new mood', "the scene's new mood", 'a word or two', 'what they want right now',
  'what they hold', 'where they went', 'a new open goal', 'a goal that is settled', '#number of a goal that is settled or no longer matters', 'item name xn (where it is kept)', 'item name (the new place it is kept)', 'item name xn', 'item name', 'where it is kept', 'the new place it is kept', 'how they got it', 'where it went', 'what it was for',
  'the new total of a currency that changed, such as 12 silver', 'name = where they went',
  'the new date, only when a new day begins', 'the full date with weekday, day, month and year, only when a new day begins', 'the full date with weekday, day, month and year', 'the full date with day, month and year, only when a new day begins', 'the full date with day, month and year', 'the new time as hh:mm on a 24-hour clock', 'hh:mm', 'where they went, back soon', 'name = where they went, back soon',
  'early simmer, building, midpoint tension, climax or breather', 'setup, escalation, complication, crisis or resolution',
  'the new season, only when it turns', 'the season',
  'the time as hh:mm on a 24-hour clock', 'where the scene is', 'the weather', 'the scene’s mood', "the scene's mood", 'what they wear', 'where they are', 'an open goal', 'an open question or tension', 'a new open question or tension', '#number of a thread that is settled or no longer matters', 'its new description', 'name']));
// A value that is only a [bracketed] or <angled> slot is a template, not a change.
// Several slots with only separators between them ("[item] x[N] ([where])") are a template too.
const SLOT = /\[[^\]]*\]|<[^>]*>|\{\{[^}]*\}\}/g;
const onlySlots = value => /\[[^\]]*\]|<[^>]*>|\{\{[^}]*\}\}/.test(value) && !value.replace(SLOT, '').replace(/(?:^|\s|\])x(?=\s|\[|$)|[\s×·,;:()\-–—\/|.+]+/gi, '').trim();
const placeholder = value => { if (onlySlots(squash(value))) return true; const v = squash(value).toLowerCase().replace(/[.!]+$/, ''); return PLACEHOLDERS.has(v) || /^(?:\[[^\]]*\]|<[^>]*>|\{\{[^}]*\}\})$/.test(squash(value)) || /^(?:the new total of a currency that changed\b.*|how much of each currency\b.*|(?:where the scene is|the new place), from the room out\b.*|what .{1,80} wears|the state .{1,80} is in|where .{1,80} is now|what .{1,80} holds now|how they see .{1,80} now(?: and why)?, in a few words)$/.test(v); };
const SCENE_ALIAS = {
  date: 'date', calendar: 'date', day: 'date', 'current date': 'date', clock: 'clock', 'current time': 'clock',
  season: 'season', 'current season': 'season', 'time of year': 'season',
  time: 'time', 'time of day': 'time', 'date and time': 'time', 'date & time': 'time', 'date/time': 'time',
  loc: 'location', location: 'location', place: 'location', wx: 'weather', weather: 'weather', atmosphere: 'mood', 'scene mood': 'mood', mood: 'mood',
  pace: 'pace', 'scene pace': 'pace', 'scene phase': 'pace', scene: 'pace', arc: 'arc', 'arc phase': 'arc', 'story arc': 'arc',
};
const FIELD_ALIAS = {
  outfit: 'outfit', clothes: 'outfit', clothing: 'outfit', attire: 'outfit', wearing: 'outfit',
  position: 'position', pos: 'position', location: 'position', loc: 'position', where: 'position', pose: 'position',
  condition: 'condition', health: 'condition', status: 'condition', state: 'condition',
  hands: 'hands', hand: 'hands', 'in hands': 'hands', 'in hand': 'hands', holding: 'hands', held: 'hands', carrying: 'hands', carry: 'hands',
  mood: 'mood', emotion: 'mood', feeling: 'mood', feelings: 'mood',
  agenda: 'agenda', goal: 'agenda', goals: 'agenda', intent: 'agenda', intention: 'agenda', plan: 'agenda', plans: 'agenda', aim: 'agenda',
  opinion: 'opinion', attitude: 'opinion', view: 'opinion', impression: 'opinion',
};
// Opinion of {{user}}, View of Mira, Thinks of you, Feelings toward the traveler.
const OPINION_FIELD = /^(?:opinion|view|impression|attitude|feelings?|thinks)\s+(?:of|on|about|towards?)\b/i;
function characterField(name) {
  const key = squash(name).toLowerCase();
  if (Object.hasOwn(FIELD_ALIAS, key)) return FIELD_ALIAS[key];
  return OPINION_FIELD.test(key) ? 'opinion' : null;
}
const bareName = name => stripQuotes(squash(name).replace(/^\[+|\]+$/g, ''));

function offscreenEntry(value) {
  // "Jo (the cook) = in the kitchen" keeps the bracket in the name; without a sign it says where: "Tomas (in the yard)".
  const match = /^((?:[^()（）=:＝：]|[(（][^()（）]*[)）])+?)\s*(?:[=:＝：]|→|->|\s[-–—]\s)\s*(.*)$/.exec(value) ?? /^(.+?)\s*[(（]\s*(.*?)[)）]?$/.exec(value);
  const name = bareName(match ? match[1] : value);
  return name && name.length <= WORLD_LIMITS.name ? { name, note: clip(match ? match[2] : '', 160) } : null;
}
// "Rem = in the kitchen; Ram = in the garden" is two people, each with where they went; in
// "Rem, Ram = in the kitchen" both went there.
function offscreenEntries(value) {
  const entries = value.split(/\s*[;,；，、]\s*(?=[\p{Lu}\p{Lo}][^=;,＝；，、]{0,60}(?:\s=\s|＝|(?<=\p{Lo})=))/u).map(offscreenEntry).filter(entry => entry && fold(entry.name) !== 'name');
  for (let i = entries.length - 2; i >= 0; i--) entries[i].note ||= entries[i + 1].note;
  return entries;
}

// "Time: Night | Loc: Tavern | Wx: Rain" is three lines; a pipe inside one value is not.
function sceneCells(line) {
  // "[Loc: Kitchen]", "<Loc>Kitchen</Loc>" and "| Loc | Kitchen |"
  const tagged = /^\s*<([\p{L}][\p{L} ._-]{1,40})>([^<>]{1,600})<\/\1>\s*$/u.exec(line), row = tagged ?? /^\s*\|?\s*([^|:]{2,60}?)\s*\|\s*([^|]+?)\s*\|?\s*$/.exec(line);
  if (row && labelled(row[1])) line = `${row[1]}: ${row[2]}`;
  else if (/^\s*\[[^\[\]:]{1,60}:[^\[\]]+\]\s*$/.test(line)) line = line.trim().slice(1, -1);
  if (!/[|;]/.test(line)) return [line];
  const cells = line.split(/\s*(?:\||;(?=\s*[\p{L} ]{2,24}[:：]))\s*/u), named = cells.filter(cell => Object.hasOwn(SCENE_ALIAS, squash(/^[\s*_-]*([^:：]{1,24})[:：]/.exec(plainLine(cell))?.[1] ?? '').toLowerCase()));
  return named.length > 1 && named.length === cells.length ? cells : [line];
}
const labelled = label => { const text = squash(plainLine(label)), dot = text.lastIndexOf('.'); return Object.hasOwn(SCENE_ALIAS, text.toLowerCase()) || dot > 0 && !!characterField(text.slice(dot + 1)); };
// One person's fields together, "Mira.Outfit: apron | Mood: calm", "Mira | Outfit: apron" or "Mira:" with
// "- Outfit: apron" below it, are a line for each field. Loc and Mood alone may be the scene's own.
const FIELD_CELL = /^([^:：]{1,24})[:：]\s*\S/;
const cellField = text => { const label = squash(FIELD_CELL.exec(text)?.[1] ?? ''); return label && characterField(label) ? label : ''; };
function personLines(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], cells = line.split(/\s*\|\s*|\s*;\s*(?=(?:Outfit|Position|Condition|Mood|Agenda|Hands|Opinion):\s)/).map(plainLine).filter(Boolean);
    if (cells.length > 1 && cells.slice(1).every(cellField)) {
      const [, name, first] = /^([^:.]{1,80}?)\s*[:.]\s*(.+)$/.exec(cells[0]) ?? [null, cells[0].replace(/:$/, ''), ''];
      if (first ? cellField(first) : !cellField(cells[0])) { out.push(...[first, ...cells.slice(1)].filter(Boolean).map(cell => `${name}.${cell}`)); continue; }
    }
    const head = /^([^:=.|]{1,80})[:：]$/.exec(plainLine(line)), listed = /^\s*[-*•–—]|^\s{2,}/, name = head && squash(head[1]);
    if (name && !Object.hasOwn(SCENE_ALIAS, name.toLowerCase()) && !characterField(name)) {
      const under = [], bullets = listed.test(lines[i + 1] ?? '') && !(listed.test(line) && !/^\s/.test(lines[i + 1]));
      for (let j = i + 1; j < lines.length && cellField(plainLine(lines[j])) && (bullets ? listed.test(lines[j]) : !Object.hasOwn(SCENE_ALIAS, cellField(plainLine(lines[j])).toLowerCase())); j++) under.push(plainLine(lines[j]));
      if (under.some(cell => !Object.hasOwn(SCENE_ALIAS, cellField(cell).toLowerCase()))) { out.push(...under.map(cell => `${name}.${cell}`)); i += under.length; continue; }
    }
    out.push(line);
  }
  return out;
}
// "a few minutes later", "same" or "half past nine" is no calendar date; "the next day" and "two days
// later" move the one on record. Whatever else a Date line says stands as it is.
const NO_DATE = new Set('a an the few couple of some several one two three four five six seven eight nine ten eleven twelve half quarter past to o clock oclock h hour hours minute minutes second seconds moment moments while later after before just shortly soon same that this still now around about circa ca at in on mid early late day days next following tomorrow today night evening morning afternoon noon midnight dawn dusk sunset sunrise tonight unknown unchanged unclear and or'.split(' '));
const COUNTED_DAYS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
// "two weeks later", "+3 days", "next month": how far the date on record moves.
const TIME_ON = new RegExp(`^(?:about |around |roughly |almost |nearly |exactly |just |~ ?)?(?:(\\+ ?)?(\\d{1,3}|${Object.keys(COUNTED_DAYS).join('|')}) (?:full |whole )?(day|week|fortnight|month|year)s?( (?:later|after|afterwards?|on|passed|have passed|has passed|went by|go(?:es)? by))?|(?:the )?(?:next|following) (day|week|fortnight|month|year))$`, 'i');
function timeOn(text) {
  const match = TIME_ON.exec(squash(text).replace(/[.,]$/, ''));
  if (!match || match[2] && !match[1] && !match[4]) return null;
  const count = match[2] ? COUNTED_DAYS[match[2].toLowerCase()] ?? Number(match[2]) : 1, unit = (match[3] ?? match[5]).toLowerCase();
  if (!count) return {};
  return unit === 'month' ? { days: 0, months: count } : unit === 'year' ? { days: 0, years: count } : { days: count * (unit === 'week' ? 7 : unit === 'fortnight' ? 14 : 1) };
}
function dateSaid(text, bare = true) {
  const on = timeOn(text);
  if (on) return on;
  const said = squash(text).replace(/^still\s+(?=.*\d)/i, ''), list = said.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (/^(?:unchanged|same)\b/i.test(said) && !/^same (?:time|week|month|year)/i.test(said)) return {};
  if (!list.length || /^day\s+\p{N}/iu.test(said) || !list.every(word => NO_DATE.has(word) || /^\d{1,2}$/.test(word)) || (bare && list.every(word => /^\d+$/.test(word)))) return { date: said };
  const days = /\b(\d{1,2}|a|one|two|three|four|five|six|seven|eight|nine|ten)\s+days?\s+(?:later|after)\b/i.exec(said), count = days ? COUNTED_DAYS[days[1].toLowerCase()] ?? Number(days[1]) : /\b(?:next|following)(?:\s+(?:day|morning|afternoon|evening|night))?$|^tomorrow\b/i.test(said) ? 1 : 0;
  return count ? { days: count } : {};
}
// "from the common room to the kitchen" is the kitchen, and so is "Hall, Red Lion → Kitchen, Red Lion".
// Other arrows may be a path down to a room: "Arlen Vale → Red Lion → Kitchen".
function placeSaid(value) {
  const way = /^from\s+(?:the\s+)?[^→]{2,120}?\s+(?:in)?to\s+(?:the\s+)?(?=\S)(.+)$/i.exec(value), steps = value.split(/\s*(?:→|➔|➜|[-=]+>)\s*/).filter(Boolean);
  if (way && !/→|->/.test(value)) return way[1][0].toUpperCase() + way[1].slice(1);
  return steps.length === 2 && steps.every(step => step.includes(',')) ? steps[1] : value;
}
// "- Mira" on a line of its own, as Megumin Suite wrote someone who left.
const GONE_LINE = /^\s*[-–—]\s+(\p{Lu}[^:=|.]{1,60})$/u;
// "Rem's Mood: angry", "Rem Mood: angry", "Rem - Mood: angry" and "Rem: Mood: angry" without their dot.
const FIELD_WORDS = Object.keys(FIELD_ALIAS).sort((a, b) => b.length - a.length).join('|');
const UNDOTTED = new RegExp(`^(\\p{Lu}[^:=.|]{0,60}?)(?:['’]s?\\s+|\\s*[-–—]\\s*|\\s+|\\s*:\\s*)(${FIELD_WORDS})$`, 'iu'), NOT_WHO = /^(?:current|new|scene|the|general|overall|story|player|npc|character|time|date|main)\b/i;
const FIELD_FIRST = new RegExp(`^(${FIELD_WORDS})\\s*[:=]\\s*(\\S.*)$`, 'iu');
// "cheerful (unchanged)", "still in the kitchen": said again, not new.
const SAME_TAIL = /\s*(?:\(\s*|[,;–—-]\s*)(?:still )?(?:unchanged|no change|(?:the )?same(?: as before)?|as before)\s*\)?[.。]?$/i, STILL = /^still\s+(?:in |at |on )?(?=\S)/i;
// "angry | Why: insulted": the reason is not part of the value.
const WHY_TAIL = /\s*[|｜]\s*(?:why|reason|because|note)\s*[:：].*$/i;
const NOT_SAID = /^(?:unknown|unclear|unspecified|undetermined|not (?:yet )?(?:known|clear|stated|specified|shown|revealed)|tbd|tba|\?+)\.?$/i;
const FIT = /^(?:none|normal|fine|healthy|well|ok(?:ay)?|good|no (?:condition|conditions|issues?|ailments?)|nothing(?: (?:notable|special|wrong))?|unharmed|unhurt|recovered|clear(?:ed)?)(?:\s*(?:[,;–—-]|and)\s*(?:unharmed|unhurt|uninjured|well|healthy|nothing (?:ails|wrong with) (?:him|her|them|it|me|you)|no (?:injuries|wounds|complaints|ailments)))?\.?$/i;
// "Same as before, but the cloak is soaked": what was said stands, with this added to it.
const SAME_BUT = /^(?:still )?(?:the )?(?:same(?: (?:outfit|clothes|clothing|attire|place|spot|position|pose|mood))?(?: as (?:before|above|earlier|ever))?|unchanged|as before|no changes?)\s*(?:[,;:(–—-]\s*)?(?:(?:but|though|although|and|only|just)\s+|(?=(?:except|now|with|without|minus|plus)\b))(.{3,}?)\)?$/i;
// "White blouse, black skirt → torn at the hem" says what became of it, not what is worn instead.
const STILL_WORN = /^(?:now\s+)?(?:with|without|no longer|no\b|minus|plus|also|torn|ripped|wet|damp|soaked|drenched|stained|blood\w*|mud\w*|dirty|dusty|open|unbuttoned|unlaced|untied|loosened|missing|removed|singed|burn(?:ed|t))\b/i;
const wornNow = text => { const steps = text.split(/\s*(?:→|➔|➜|[-=]+>)\s*/).filter(Boolean); return steps.length > 1 && STILL_WORN.test(steps.at(-1)) ? steps.join(', ') : latestOf(text); };
const PHASES = /\b(?:simmer|building|build[- ]?up|rising|midpoint|tension|climax|peak|breather|cool[- ]?down|aftermath|opening|falling|calm|quiet|slow burn)\b/i;
const COMES = /^(?:enter(?:s|ed|ing)?|arriv(?:es|ed|ing|als?)|joins?|joined|back|returns?|returned|present|here|in (?:the )?scene|cast|characters(?: present)?|people present)$/i, GOES = /^(?:exit(?:s|ed)?|step(?:s|ped) (?:out|away)|walk(?:s|ed) (?:out|away|off)|went away)$/i;
const NO_THREADS = /^(?:none|nothing|no|n\/a|nil|[-–—]+|no (?:new |open |other )*threads?|none (?:new|open|yet|so far))[.!]?$/i;
// Nothing a line says is longer than this, and a line that only repeats itself must not stall a reader.
const LINE_MAX = 2400;
const linesOf = body => body.split('\n').map(line => line.slice(0, LINE_MAX * 4).replace(/[^\S\n]{3,}/g, '  ').slice(0, LINE_MAX));
// "Day: 3", "Month: June" and "Year: 417" on lines of their own are one date; beside a Date line
// they only add the year it leaves out.
const CALENDAR = /^(?:current\s+)?(?:(month|year|weekday)|day of (?:the )?week)$/i;
function withCalendar(ops, said) {
  if (!Object.keys(said).length) return ops;
  const isDate = op => op.op === 'scene' && op.field === 'date', counted = ops.findIndex(op => isDate(op) && /^Day \d{1,2}$/.test(op.value)), written = ops.findIndex((op, index) => isDate(op) && index !== counted);
  const year = /\d{1,6}/.exec(said.year ?? '')?.[0], ofYear = year ? `Year ${year}` : '';
  if (written >= 0) return !ofYear || dateParts(ops[written].value).year ? ops : ops.map((op, index) => index === written ? { ...op, value: clip(`${op.value}, ${ofYear}`, SIZE.date) } : op);
  const month = squash((said.month ?? '').replace(/\([^)]*\)/g, '')), named = /^\d{1,2}$/.test(month) ? `Month ${Number(month)}` : month, day = month && counted >= 0 ? ops[counted].value : '';
  const date = !month ? ofYear : [said.weekday, /^Month \d/.test(named) && day ? `${named}, ${day}` : `${day.slice(4)} ${named}`.trim(), ofYear].filter(Boolean).join(', ');
  return date ? [...ops.filter((_, index) => !day || index !== counted), { op: 'scene', field: 'date', value: clip(date, SIZE.date) }] : ops;
}
// whole: a <World_State>, where every dash is a bullet.
function worldOps(body, dropped, whole = false) {
  const ops = [], calendar = {};
  let heading = false, listing = false;
  for (const line of personLines(linesOf(body).flatMap(sceneCells))) {
    const clean = plainLine(line);
    if (!clean || UNCHANGED.test(clean)) continue;
    // "Threads:" with one thread on each line below it.
    if (/^threads:$/i.test(clean)) { heading = listing = true; continue; }
    const under = listing ? /^\s*(?:[-–—•*]|#?\d{1,2}[.):])\s+(.+)$/.exec(line) : null;
    if (under) { const words = plainLine(under[1]); if (!NO_THREADS.test(words)) ops.push({ op: 'thread+', text: clip(words, WORLD_LIMITS.thread) }); continue; }
    listing = false;
    const gone = whole || heading ? null : GONE_LINE.exec(line);
    if (gone) { ops.push({ op: 'offscreen', name: bareName(gone[1]), note: '' }); continue; }
    if (/^[^:=]{1,60}:$/.test(clean)) heading = true;
    const match = /^([^:=]{1,120}?)\s*[:=]\s*(.*)$/.exec(clean);
    // "Rem left the room", "Rem leaves"
    const walks = match ? null : /^(\p{Lu}[\p{L}'’. -]{0,60}?)\s+(?:has\s+)?(?:left|leaves|exits|exited|departs|departed|walks out|stepped out|steps out|went out)(?:\s+(?:the\s+)?(?:room|scene|building|inn|house|area|table))?\s*[.!]?$/u.exec(clean);
    if (walks) { ops.push({ op: 'offscreen', name: bareName(walks[1]), note: '' }); continue; }
    if (!match) continue;
    let key = squash(match[1].replace(/[．＃０-９]/g, sign => narrow(sign))), value = stripQuotes(squash(match[2]).replace(WHY_TAIL, ''));
    if (!value || placeholder(value)) continue;
    // "New thread: ...", "Thread closed: #1"
    key = key.replace(/^(?:new|added|opened) threads?$|^threads? (?:added|opened|new)$/i, 'Thread+').replace(/^(?:closed|resolved|settled|finished|ended|removed) threads?$|^threads? (?:closed|resolved|settled|finished|ended|removed)$/i, 'Thread-');
    // "Thread #2: …" is how the current state lists an open thread: copying one back keeps it,
    // other words are what it says now. "Thread-: #2" and "Thread-: #2, #5" close by number.
    const thread = /^threads?\s*(?:([+＋])|([-−‐‑–—－]))?\s*(?:#?\s*(\d{1,2}))?\s*([+＋])?([-−‐‑–—－])?$/iu.exec(key);
    if (thread) {
      if (NO_THREADS.test(value) || UNCHANGED.test(value)) continue;
      // "Threads: one; another" lists several.
      const several = (/^1[.)]\s/.test(value) ? value.split(/\s*[;,|]?\s+(?=\d{1,2}[.)]\s)/).map(part => part.replace(/^\d{1,2}[.)]\s+/, '')) : /^threads?\s*\+?$/i.test(key) && value.includes(' | ') ? value.split(/\s+\|\s+/) : /^threads$/i.test(key) && !/^#?\s*\d/.test(value) ? value.split(/;\s+/) : []).map(squash).filter(Boolean);
      if (several.length > 1 && !thread[2] && !thread[5]) { for (const text of several) ops.push({ op: 'thread+', text: clip(text, WORLD_LIMITS.thread) }); continue; }
      // "Thread #2: settled" closes it as well.
      const [, plus, minus, own, plusAfter, minusAfter] = thread, closes = !!(minus || minusAfter) || (!!own && !plus && !plusAfter && /^(?:done|settled|resolved|closed|completed?|finished|over|dropped|no longer matters)[.!]*$/i.test(value));
      const listed = /^((?:(?:threads?\s*)?#?\s*\d{1,2}\s*(?:,|&|\band\b|$)\s*)+)$/i.exec(narrow(value).replace(/[，、]/g, ',')), first = /^(?:#\s*(?=\d{1,2}\b)|(?=\d{1,2}\s*[.:)–—-]\s))(\d{1,2})[\s.:)–—-]*(.*)$/.exec(value.replace(/^[＃#]?\s*[０-９\d]{1,2}(?=[\s.:)–—-]|$)/, start => narrow(start)));
      if (closes && /^(?:all(?: of them| (?:open )?threads)?|every(?:thing| (?:open )?thread))[.!]?$/i.test(value)) ops.push({ op: 'thread-', text: '', all: true });
      else if (closes && listed) for (const [number] of narrow(value).matchAll(/\d{1,2}/g)) ops.push({ op: 'thread-', text: '', number: Number(number) });
      else {
        const number = Number(own ?? (closes ? first?.[1] : 0) ?? 0), words = clip(first && (closes || first[2]) ? first[2] : value, WORLD_LIMITS.thread);
        ops.push({ op: closes ? 'thread-' : 'thread+', text: words, ...(number && !plus && !plusAfter ? { number } : {}) });
      }
      continue;
    }
    if (/^off[- ]?screen\s*\+?$/i.test(key)) { for (const entry of offscreenEntries(value)) { const kept = belongingsParts(entry.note); dropped.count += kept.dropped; ops.push({ op: 'offscreen', ...entry, note: kept.value }); } continue; }
    // Someone who leaves for a long time leaves the World State; so does an Offscreen- line.
    if (/^(?:off[- ]?screen\s*[-–]|left|gone|departed|leaves|leaving)$/i.test(key)) { for (const { name, note } of offscreenEntries(value)) ops.push({ op: 'forget', name, ...(note ? { note } : {}) }); continue; }
    if (COMES.test(key)) { if (!ALL_HERE.test(value)) for (const name of presentNames(value)) ops.push({ op: 'come', name }); continue; }
    if (GOES.test(key)) { for (const entry of offscreenEntries(value)) ops.push({ op: 'offscreen', ...entry }); continue; }
    const given = nameLine(clean);
    if (given) { ops.push({ op: 'named', ...given }); continue; }
    // "Rem: Mood: angry"
    const inner = !key.includes('.') && !Object.hasOwn(SCENE_ALIAS, key.toLowerCase()) && /^\p{Lu}/u.test(key) ? FIELD_FIRST.exec(value) : null, undotted = UNDOTTED.exec(inner ? `${key} ${inner[1]}` : key);
    if (undotted && !Object.hasOwn(SCENE_ALIAS, key.toLowerCase()) && !NOT_WHO.test(undotted[1])) { key = `${undotted[1]}.${undotted[2]}`; if (inner) value = inner[2]; }
    const away = /^(\p{Lu}[^:=|]{0,79}?)\s*[.]\s*(?:off[- ]?screen|left|away|gone|exit(?:ed|s)?)$/iu.exec(key) ?? (/^(?:off[- ]?screen|left|away|gone|exit(?:ed|s)|left the (?:room|scene|building))\.?$/i.test(value) && /^\p{Lu}[^.]{0,59}$/u.test(key) && !Object.hasOwn(SCENE_ALIAS, key.toLowerCase()) ? [key, key] : null);
    if (away) { ops.push({ op: 'offscreen', name: bareName(away[1]), note: /^(?:yes|true|off[- ]?screen|left|away|gone|exit(?:ed|s)|left the .*)\.?$/i.test(value) ? '' : clip(value, 160) }); continue; }
    const dot = key.lastIndexOf('.');
    if (dot > 0) {
      const name = bareName(key.slice(0, dot)), field = characterField(key.slice(dot + 1));
      if (!name || name.length > WORLD_LIMITS.name || fold(name) === 'name') continue;
      if (!field) { dropped.count++; continue; }
      if (UNCHANGED.test(value) || NOT_SAID.test(value)) continue;
      const more = SAME_BUT.exec(value), again = !more && SAME_TAIL.test(value);
      if (more) value = more[1];
      if (again) value = value.replace(SAME_TAIL, '');
      if (!value) continue;
      if (field === 'condition' && FIT.test(value)) { ops.push({ op: 'set', who: name, field, value: '' }); continue; }
      // "calm → furious" is furious now; an agenda may name its steps that way.
      const now = field === 'agenda' ? value : field === 'outfit' ? wornNow(value) : latestOf(value);
      let kept = { value: clipSaid(now, SIZE[field]), dropped: 0 };
      if (field === 'hands') kept = handsParts(now);
      else if (field === 'outfit') { kept = belongingsParts(now); kept.value = clipSaid(kept.value, SIZE[field]); }
      dropped.count += kept.dropped;
      if (kept.value) ops.push({ op: 'set', who: name, field, value: kept.value, ...(again ? { same: true } : more && field !== 'hands' ? { more: true } : {}) });
      continue;
    }
    const scene = SCENE_ALIAS[key.toLowerCase()], ofDate = scene ? null : CALENDAR.exec(key);
    if (ofDate) { if (!UNCHANGED.test(value) && !NOT_SAID.test(value)) calendar[ofDate[1]?.toLowerCase() ?? 'weekday'] = value; continue; }
    if (!scene) { dropped.count++; continue; }
    if (UNCHANGED.test(value)) continue;
    const again = scene !== 'clock' && scene !== 'time' && scene !== 'date' && (SAME_TAIL.test(value) || STILL.test(value)) || scene === 'location' && NOT_SAID.test(value);
    if (again) value = value.replace(SAME_TAIL, '').replace(STILL, '');
    if (!value) continue;
    // "Scene: Kitchen" is no phase, and "Scene phase: 3" says nothing.
    if (scene === 'pace' && (/^scene$/i.test(key) ? !PHASES.test(value) : !/\p{L}/u.test(value))) { dropped.count++; continue; }
    if (scene === 'season' && NO_SEASON.test(value.trim())) continue;
    if (scene === 'clock') {
      // "Clock: 14:35", "Clock: 2:35 pm", or a part of the day ("Clock: evening").
      const later = minutesLater(value), told = later ? null : toldClock(latestOf(value));
      if (later) { ops.push({ op: 'minutes', minutes: later }); continue; }
      if (told) { ops.push({ op: 'scene', field: 'clock', value: told.clock, ...(told.either ? { either: true } : {}) }); continue; }
      const split = splitTime(clockLine(value));
      if (split.clock) ops.push({ op: 'scene', field: 'clock', value: split.clock, ...(split.part ? { part: split.part } : {}), ...(/\b(?:next|following) (?:day|morning|afternoon|evening)\b|^tomorrow\b/i.test(value) ? { nextDay: true } : {}) });
      else dropped.count++;
    } else if (scene === 'time' || scene === 'date') {
      // A Time or Date line may hold both: "Day 3, 18:10" or "Day 3 · Early evening".
      const split = splitTime(/^day$/i.test(key) && /^\d{1,7}$/.test(value) ? `Day ${value}` : scene === 'time' || /[時时點点시]/.test(value) ? clockLine(value) : latestOf(value));
      // "2 May, 14:20 → 16:45" gives the day before the arrow.
      const { date, ...on } = dateSaid(split.date || (split.clock ? splitTime(value.replace(/\s*(?:→|➔|➜|[-=]+>).*$/, '')).date : ''), scene === 'date');
      if (date) ops.push({ op: 'scene', field: 'date', value: clip(date, SIZE.date) });
      else if (on.days || on.months || on.years) ops.push({ op: 'days', ...on });
      if (split.clock) ops.push({ op: 'scene', field: 'clock', value: split.clock, ...(split.part ? { part: split.part } : {}) });
    } else ops.push({ op: 'scene', field: scene, value: clip(scene === 'location' ? placeSaid(value) : latestOf(value), SIZE[scene]), ...(again ? { same: true } : {}) });
  }
  return withCalendar(ops, calendar);
}

// How many, said in words. "10 m rope" is one rope.
const COUNTS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, 'a dozen': 12, 'half a dozen': 6 };
const COUNT_WORD = '(?:half a dozen|a dozen|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
const UNIT = '(?:mm|cm|m|km|g|kg|lbs?|oz|ml|l|ft|feet|foot|inch(?:es)?|met(?:er|re)s?|yards?|lit(?:er|re)s?|pages?|years?|days?|hours?|minutes?|percent|%)(?![\\p{L}\\p{N}])';
const MEASURE = new RegExp(`^(?:about\\s+|~\\s*)?\\d[\\d.,/]*\\s*${UNIT}$`, 'iu');
const LEAD_NUMBER = new RegExp(`^(?:[x×]\\s*)?(\\d{1,6})\\s*[x×]?\\s+(?!${UNIT})(?:of\\s+)?(?=\\S)`, 'iu');
const LEAD_WORD = new RegExp(`^(${COUNT_WORD})\\s+(?!${UNIT})(?:of\\s+)?(?=\\S)`, 'iu');
const TAIL_NUMBER = /\s*[x×]\s*(\d{1,6})$/i;
const counted = part => LEAD_NUMBER.test(part) || LEAD_WORD.test(part) || TAIL_NUMBER.test(part.replace(/\s*\([^()]*\)\s*$/, '')) || /\(\s*[x×]?\s*\d{1,6}\s*\)|\d\s*[個个개]/.test(part);
// "Rope, in his backpack" and "Phone in his jacket pocket" say where it is kept.
const KEPT = /^(.{2,}?)(?:\s*[,–—]\s*|\s+-\s+|\s+)((?:(?:stowed|tucked|kept|packed|stored|left|hanging|strapped|slung|sheathed|worn|carried|clipped)\s+)?(?:in|inside|into|on|at|from|under|behind|across|around|over)\s+.{2,78})$/i;
// "(bought at the market)" and "(eaten)" say why, not where.
const PUT = /^(?:left|kept|stored|stowed|in|inside|on|at|under|behind)\b/i;
const ANOTHER = /^(?:[Aa]nother|[Oo]ne more|(?:[Aa]n )?(?:[Ee]xtra|[Aa]dditional))\s+(?!of\b)(?=\p{Ll})|^(?:another|one more|(?:an )?(?:extra|additional))\s+(?!of\b)(?=\p{Lu})/u;
const LEFT = /^(?:now|still|total(?: of)?|only)?\s*[x×]?\s*(\d{1,6})\s*(?:(?:are |is )?(?:left|remaining|remain|in total|total|now)(?: (?:over|in all))?)?$/i;
// "Apple x5 – pack", "Apple x5 (pack), bought from the vendor": what follows the count is not its name.
const AFTER = /^(.*(?:[x×]\s*\d{1,6}|\([^()]*\)))(\s*[,–—]\s*|\s+-\s+)([^()]{2,120})$/i;
const REASON = /^(?:bought|purchased|found|given|gifts?|gifted|received|taken|stolen|borrowed|from|made|crafted|won|looted|earned|picked|eaten|ate|drunk|used|sold|lost|broken|burn[et]d?|thrown|handed|returned|spent|paid|destroyed|gone|consumed)\b/i;

// "rope", "arrows x12", "12 arrows", "two apples", "bread ×2 (in the satchel)", "Rope (x2)", "Apple (all)".
function itemEntry(value) {
  // "Apple: 3", "りんご3個" and a Cyrillic "х3" count like "Apple x3".
  let rest = squash(value).replace(/[.。]+$/, '').replace(ANOTHER, 'one ').replace(/\s*:\s*(\d{1,6})$/, ' x$1').replace(/\s*(\d{1,6})\s*[個个개](?=\s*(?:\(|$))/, ' x$1').replace(/(?<=^|\s)[хХ](?=\s*\d)|(?<=\d)[хХ](?=\s)/g, 'x'), note = '', why = '', qty = null, all = false, total = null;
  // "Rope → backpack" is the rope with its new place, "Apple x5 → x3" the apples with how many are left.
  const steps = rest.replace(/\([^()]*\)/g, inside => `(${latestOf(inside.slice(1, -1)).trim()})`).split(/\s*(?:→|➔|➜|[-=]+>)\s*/);
  if (steps.length > 1 && steps[0] && steps.at(-1)) {
    const count = /^[x×]?\s*(\d{1,6})$/.exec(steps.at(-1));
    rest = count ? `${steps[0].replace(TAIL_NUMBER, '')} x${count[1]}` : /\([^()]*\)$/.test(steps[0]) ? steps[0].replace(/\([^()]*\)$/, `(${steps.at(-1)})`) : `${steps[0]} (${steps.at(-1)})`;
  } else rest = steps.join('');
  const after = AFTER.exec(rest), place = after && (PLACED.test(`in ${after[3]}`) || PUT.test(after[3]));
  if (after && (place || REASON.test(after[3]) || !after[1].endsWith(')'))) {
    rest = after[1];
    if (REASON.test(after[3]) && !place) why = after[3]; else note = after[3];
  }
  // "Rope, bought from Otto"
  const told = after ? null : /^([^,]{2,}?)\s*,\s+((?:bought|purchased|found|given|gifted|received|stolen|borrowed|won|looted|handed|sold|traded)\s[^()]+)$/i.exec(rest);
  if (told) [, rest, why] = told;
  for (let turn = 0; turn < 3; turn++) {
    const tail = /\s*\(([^()]{1,120})\)$/.exec(rest);
    if (!tail) break;
    const said = placeholder(tail[1]) ? '' : squash(tail[1]), count = /^[x×]?\s*(\d{1,6})\s*[x×]?$/.exec(said);
    const left = count ? null : LEFT.exec(said);
    if (count) qty ??= Number(count[1]);
    // "(2 left)", "(now 4)": how many there are after the change. "x4 (total)" says it of its own count.
    else if (left) total = Number(left[1]);
    else if (/^(?:none|nothing|no more)(?: left| remaining)?$/i.test(said)) total = 0;
    else if (/^(?:in )?total$/i.test(said)) total = -1;
    else if (!said) { /* the template's own words */ }
    else if (/^all(?: (?:of )?(?:them|it))?$/i.test(said)) all = true;
    else if (REASON.test(said)) why = why ? `${said}; ${why}` : said;
    else note = note ? `${said}, ${note}` : said;
    rest = rest.slice(0, tail.index).trim();
  }
  rest = rest.replace(/\s+[x×]\s*n$/i, '');
  const end = TAIL_NUMBER.exec(rest), lead = end ? null : LEAD_NUMBER.exec(rest), word = end || lead ? null : LEAD_WORD.exec(rest);
  if (end) { qty ??= Number(end[1]); rest = rest.slice(0, end.index).trim(); }
  else if (lead) { qty ??= Number(lead[1]); rest = rest.slice(lead[0].length).trim(); }
  else if (word) { qty ??= COUNTS[word[1].toLowerCase()]; rest = rest.slice(word[0].length).trim(); }
  else if (/^all\s+(?:of\s+)?|\s+all$/i.test(rest)) { all = true; rest = rest.replace(/^all\s+(?:of\s+)?|[\s,:-]+all$/gi, '').trim(); }
  const kept = note ? null : KEPT.exec(rest);
  if (kept && (PLACED.test(kept[2]) || (/[,–—-]\s*$/.test(rest.slice(0, rest.length - kept[2].length)) && PUT.test(kept[2])))) { rest = kept[1].trim(); note = kept[2]; }
  const name = clip(stripQuotes(rest.replace(/^(?:the|his|her|their|my|your|its|some)\s+/, '')), WORLD_LIMITS.item);
  return name && /[\p{L}\p{N}]/u.test(name) ? { name, qty: qty === null ? null : Math.min(WORLD_LIMITS.qty, qty), note: clip(note, WORLD_LIMITS.note), ...(why ? { why } : {}), ...(all ? { all: true } : {}), ...(total === null || (total < 0 && qty === null) ? {} : { total: Math.min(WORLD_LIMITS.qty, total < 0 ? qty : total) }) } : null;
}
// One line may name several things: "rope; torch x3" or "6 carrots, 8 potatoes and 3 onions (sack)".
// A comma only separates things after "Items:", or when at least two of them are counted, so
// "Letter, sealed" stays one.
function itemEntries(value, several = false, lost = false) {
  // "x1,000" is one number, not two things.
  return value.replace(/(\d),(?=\d{3}(?!\d))/g, '$1').split(/\s*;\s*/).filter(Boolean).flatMap(part => {
    const things = listParts(part.replace(/\s*[，、]\s*/g, ', ')).flatMap(item => item.split(new RegExp(`\\s+(?:and|plus)\\s+(?=\\d|${COUNT_WORD}\\s)`, 'i')));
    // "Apple x5, Rope" is two things, "Apple x5, pack" and "Arrow x20, iron tips" one.
    const named = things.length > 1 && counted(things[0]) && things.slice(1).every(thing => /^\p{Lu}/u.test(thing) && !PLACED.test(`in ${thing}`) && !REASON.test(thing));
    if (things.length < 2 || (things.filter(counted).length < 2 && !several && !named)) {
      // One name, unless the inventory turns out to hold each of them ("Rope and apple").
      const entry = itemEntry(part), each = !lost ? [] : part.replace(/\([^()]*\)/g, ' ').split(/\s*(?:[,，、&]|\band\b)\s*/i).filter(Boolean).map(itemEntry);
      return [entry && each.length > 1 && each.every(Boolean) ? { ...entry, each } : entry];
    }
    const items = things.map(itemEntry).filter(Boolean), last = items.at(-1);
    // A place said once, at the end, holds them all.
    if (last?.note && items.slice(0, -1).every(item => !item.note)) for (const item of items) item.note = last.note;
    return items;
  }).filter(item => item && !/^(?:nothing(?: yet)?|none|empty)$/i.test(item.name));
}
// "… | Why: bought at the market | Where: backpack": the first part, and what the others say.
const LINE_FIELDS = [['why', /^(?:why|reason|because|how|for|from|source|note)$/i], ['note', /^(?:where|place|kept|location)$/i], ['qty', /^(?:qty|quantity|count|how many|amount)$/i], ['about', /^(?:about|desc(?:ription)?|details?|looks?(?: like)?|appearance|state|condition|effects?|properties)$/i]];
function lineFields(value) {
  const [head, ...rest] = value.split(/[|｜]/).map(squash), said = { head: narrow(head) };
  let last = '';
  for (const part of rest) {
    const pair = /^([^:：]{1,20}?)\s*[:：]\s*(.*)$/.exec(part), known = pair ? LINE_FIELDS.find(([, pattern]) => pattern.test(pair[1]))?.[0] : null;
    // "About: hand-drawn | shows the sewers", "About: a purse | Size: palm-sized": more of the description.
    const key = known ?? (last === 'about' ? 'about' : pair ? null : 'why'), text = known ? pair[2] : part;
    if (!key || !text || placeholder(text) || UNCHANGED.test(text) || /^(?:none|unknown)\.?$/i.test(text)) continue;
    last = key;
    if (key === 'qty') { if (/^\d{1,6}$/.test(narrow(text))) said.qty = Number(narrow(text)); } else said[key] = key === 'note' ? narrow(text) : key === 'about' && said.about ? `${said.about}, ${text}` : text;
  }
  return said;
}

const SYMBOLS = { '$': 'dollars', '€': 'euros', '£': 'pounds', '¥': 'yen', '₹': 'rupees', '₩': 'won', '₽': 'rubles', '₺': 'lira', '₫': 'dong', '₱': 'pesos', '₴': 'hryvnia', '₪': 'shekels', '฿': 'baht' };
const COIN_TAIL = /\s+(?:coins?|pieces?)$/i;
// "1,250.75", "1.250,75", "1 250" and "12,50" as numbers, or null. Three digits after the last sign
// are thousands, fewer are the part after the point.
const NUMBER = "\\d+(?:[.,'’ \\u00a0\\u202f]\\d+)*";
function amountOf(text) {
  const match = /^([+-]?)(\d+(?:[.,'’ \u00a0\u202f]\d+)*)$/.exec(text.trim());
  if (!match) return null;
  const tail = /[.,](\d{1,2})$/.exec(match[2]) ?? /^0[.,](\d+)$/.exec(match[2]), whole = tail ? match[2].slice(0, -tail[1].length - 1) : match[2];
  const groups = whole.split(/[.,'’ \u00a0\u202f]/);
  if (groups.slice(1).some(group => group.length !== 3)) return null;
  return Number(`${match[1]}${groups.join('')}${tail ? `.${tail[1]}` : ''}`);
}
const SCALES = { k: 1e3, thousand: 1e3, mil: 1e3, m: 1e6, million: 1e6, millions: 1e6, billion: 1e9 };
// "none", "nothing", "0" and "no money carried": the purse is empty.
const NO_MONEY = /^(?:0|none|nothing|empty|broke|penniless|zero|no (?:money|coins?|cash|funds|currency)|not a (?:coin|penny|cent))(?:\s+(?:carried|left|remaining|at all|on (?:him|her|them|hand)|now))*$/i;
// "12 silver, 3 gold", "silver 12", "$40", "1,250 credits", "12 silver (in a purse)".
const GENERIC_MONEY = /^(?:coins?|pieces?|money|cash)$/i;
export const wealthEntries = value => wealthParts(value).map(({ currency, amount }) => ({ currency, amount }));
// Each entry also says whether the name came before the amount ("Mira 30"), and whether it
// was written as a change ("-2 silver") rather than a total. "14 → 12 silver" is 12 silver.
const MONEY_NAME = "[\\p{L}\\p{Sc}][\\p{L}\\p{M}'’ -]{0,60}?";
const PAIRS = new RegExp(`^(?!.*\\b(?:of|in|at|for|worth|per|each|to|from|with)\\b)(?:[+-]?${NUMBER}\\s*${MONEY_NAME}\\s*(?=[+-]?\\d|$)){2,}$`, 'iu'), PAIR = new RegExp(`[+-]?${NUMBER}\\s*[\\p{L}\\p{Sc}][^\\d+]*`, 'gu');
const AMOUNT_FIRST = new RegExp(`^([+-]?\\s*${NUMBER})\\s*(?:(k|thousand|mil|m|millions?|billion)(?=\\s|$)\\s*(?:of\\s+)?)?(?:[枚個个개닢]\\s*の?\\s*)?([\\p{L}\\p{Sc}][\\p{L}\\p{M}\\p{Sc}'’ -]{0,60})$`, 'iu');
const NAME_FIRST = new RegExp(`^([\\p{L}\\p{Sc}][\\p{L}\\p{M}\\p{Sc}'’ -]{0,38}?)\\s*[:=]?\\s*([+-]?${NUMBER})\\s*(k|thousand|m|million|billion)?\\s*[枚個个개닢]?$`, 'iu');
function wealthParts(value) {
  const result = [];
  // A comma between digits belongs to the number.
  const listed = squash(narrow(value)).replace(/\([^)]*\)/g, ' ').split(/\s*(?:,(?!\d)|(?<!\d),|;|，|、|·|&|\/(?=\s*\d)|\s\+\s|\band\b)\s*|\s+(?:und|et|y|e|и|і|i|och|og|oraz|en)\s+/i).map(part => part.trim());
  // "1 gold 20 silver" is two of them.
  for (const raw of listed.flatMap(part => PAIRS.test(part) ? part.match(PAIR) : [part])) {
    let part = raw.replace(/[.]+$/, '').replace(/[−–](?=\s*\d)/g, '-').replace(/^(?:about|around|roughly|approximately|approx\.?|exactly|only|now|total(?:\s+of)?|[~≈])\s*/i, '').trim();
    // "14 silver - 2 silver = 12 silver" is 12 silver.
    if (/\d.*\s=\s*\S*\d/.test(part)) part = part.slice(part.lastIndexOf('=') + 1).trim();
    if (/→|[-=]>/.test(part)) {
      const steps = part.split(/\s*(?:→|[-=]>)\s*/).filter(Boolean), last = steps.at(-1) ?? '';
      part = /[\p{L}\p{Sc}]/u.test(last) ? last : `${last} ${(steps[0] ?? '').replace(/[+-]?\d[\d,.]*/g, '').trim()}`.trim();
    }
    // "one gold", "no silver".
    part = part.replace(new RegExp(`^(${COUNT_WORD}|no|zero)\\s+(?!hundred|thousand|million|billion|few|lot|bit|handful|purse|pouch|bag)(?=\\p{L})`, 'iu'), (_, word) => `${COUNTS[word.toLowerCase()] ?? 0} `);
    if (!part) continue;
    let match = AMOUNT_FIRST.exec(part), amount, currency, nameFirst = false, scale;
    if (match) [, amount, scale, currency] = match;
    else if ((match = NAME_FIRST.exec(part))) { [, currency, amount, scale] = match; nameFirst = true; }
    else continue;
    const number = amountOf(amount.replace(/^([+-])\s+/, '$1'));
    // "silver pieces in his coin purse" is silver, and so is "silver remaining".
    currency = squash(currency).replace(/\s+(?:in|on|at|inside|from|carried|kept|stashed|hidden|left|remaining|remain|total|altogether|to|for|as|by)\b.*$/i, '').replace(COIN_TAIL, '').trim();
    // "10s 3g"
    currency = { g: 'gold', s: 'silver', c: 'copper' }[currency] ?? currency;
    const symbol = SYMBOLS[currency.replace(/^(?:US|A|C|NZ|HK)(?=\$$)/, '')];
    if (symbol) { currency = symbol; nameFirst = false; }
    if (number === null || !currency || currency.split(' ').length > 3 || /^(?:none|nothing|zero)$/i.test(currency)) continue;
    result.push({ currency: clip(currency, 40), amount: money(Math.abs(number) * (SCALES[scale?.toLowerCase()] ?? 1)) * (number < 0 ? -1 : 1), nameFirst, change: /^\s*[+-]/.test(amount) });
  }
  return result;
}
// Money words a story uses; a capitalised name before an amount that is none of these may be a person.
const KNOWN_MONEY = /^(?:gold|silver|copper|platinum|electrum|coins?|credits?|dollars?|crowns?|marks?|gp|sp|cp|pp|pieces?|yen|euros?|pounds?|bits|shillings?|pence|pennies|florins?|ducats?|sovereigns?|gil|zeni|rupees?|money|cash)\b/i;

const GAINED = /^(?:items?\s*\(?\+\)?|adds?|gains?|gets?|buys?|receives?|finds?|obtain(?:s|ed)?|t(?:akes?|ook)|taken|gained|added|picked up|got|bought|purchased|received|found|acquired|looted|made|crafted|won|earned|new items?)$/;
const LOST = /^(?:items?\s*\(?[-–−]\)?|lost|removes?|loses?|uses?|drops?|gives?|sells?|consumes?|used(?: up)?|removed|dropped|gave(?: away)?|given(?: away)?|sold|ate|eaten|drank|consumed|broke|broken|destroyed|discarded|threw away|spent item)$/;
const KEPT_KEY = /^(?:items?|moved|stored|put away|stashed)$/;
const MONEY_KEY = /^(?:wealth|money|purse|coins?|gold|silver|copper|funds|cash|spent|paid)\s*\(?[+\-–−]?\)?$/;
// "Item used", "Lost items" and "Used item" say the same as "Used".
const itemKey = key => { const bare = key.replace(/^items?\s+(?=\p{L})|(?<=\p{L})\s+items?$/gu, ''); return bare !== key && (GAINED.test(bare) || LOST.test(bare)) ? bare : key; };
// "Rope x1 used", "Rope (lost)": a line without a label that says itself that the thing is gone.
const GONE = /^(.+?)(?:\s+(?:was\s+|were\s+)?|\s*[-–—,:]\s*|\s*\()(?:used(?: up)?|lost|sold|eaten|consumed|broken|destroyed|discarded|given away|dropped)\)?[.]?$/i;
// "Paid Otto 2 silver", "Got 5 apples": the verb without its colon.
const SAID = new RegExp(`^(Spent|Paid|Got|Gained|Received|Found|Bought|Earned|Lost|Used|Sold|Ate|Drank)\\s+(?:(?:to\\s+)?\\p{Lu}[\\p{L}'’-]*\\s+)?((?:[+-]?\\d|${COUNT_WORD}\\s).*)$`, 'u');
// "Healing potion x2 → x1"
const STEPPED = /^\p{L}[^|:=→]*[x×]\s*\d{1,6}\s*(?:→|->|=>)\s*[x×]?\s*\d{1,6}$/iu;
const inventoryKey = key => GAINED.test(key) || LOST.test(key) || KEPT_KEY.test(key) || MONEY_KEY.test(key);
// "Apple x5 | Pear x2" are two things, "Apple | x5" is one with its count.
const thingsApart = value => value.replace(/\s*[|｜]\s*(?=(?:\p{L}[^|｜:：]*?\s*[x×]\s*\d{1,6}\s*(?:\([^()]*\)\s*)?(?:[|｜]|$)))/gu, '; ').replace(/\s*[|｜]\s*[x×]?\s*(\d{1,6})(?=\s*(?:[|｜]|$))/g, ' x$1');
function inventoryOps(body, dropped) {
  const ops = [];
  for (const line of linesOf(body)) {
    // "Item: Rope, About: hemp" and "Rope | About: hemp" are written "Item: Rope | About: hemp".
    const clean = plainLine(line).replace(/^([^|｜]*[^\s|｜,;–—-])\s*(?:[,;]|\s[-–—])\s*(?=About:\s)/i, '$1 | ').replace(/^(?=[^:：|｜]{2,80}[|｜]\s*About:\s)/i, 'Item: ');
    if (!clean || UNCHANGED.test(clean) || /^(?:none|nothing(?: changed)?|empty)[.。]?$/i.test(clean)) continue;
    const count = /^(\p{L}[^:|=]{0,59}?)\s*[:=]\s*([+\-–−])\s*(\d{1,6})$/u.exec(clean);
    const steps = /^(\p{L}[^:|=]{0,59}?)\s*[:=]\s*[x×]?\s*\d{1,6}\s*(?:→|->|=>)\s*[x×]?\s*(\d{1,6})$/u.exec(clean);
    // "Rope: -1" is one rope less, "Rope: +2" two more, "Rope: 3 → 2" two.
    const match = count && !inventoryKey(squash(narrow(count[1])).toLowerCase()) ? [clean, `item${count[2] === '+' ? '+' : '-'}`, `${count[1]} x${count[3]}`] : steps && !inventoryKey(squash(narrow(steps[1])).toLowerCase()) ? [clean, 'item', `${steps[1]} x${steps[2]}`] : /^([^:|=]{1,60}?)\s*[:=]\s*(.*)$/.exec(clean) ?? (/^\+\s*\p{L}/u.test(clean) || /^\+\s*\d/.test(clean) ? [clean, 'item+', clean.slice(1)] : GONE.test(clean) ? [clean, 'item-', GONE.exec(clean)[1]] : SAID.test(clean) ? [clean, ...SAID.exec(clean).slice(1)] : STEPPED.test(clean) ? [clean, 'item', clean] : null);
    if (!match) { if (/\p{L}/u.test(clean)) dropped.count++; continue; }
    const lead = narrow(match[1]);
    let key = itemKey(squash(lead).toLowerCase()), who = '';
    const { head: value, ...said } = lineFields(squash(GAINED.test(key) || LOST.test(key) || KEPT_KEY.test(key) ? thingsApart(match[2]) : match[2]));
    if (!value || UNCHANGED.test(value) || placeholder(value)) continue;
    // "Kai.Item+: rope" is Kai's own line only when Kai is the player.
    const dot = lead.lastIndexOf('.');
    if (dot > 0 && inventoryKey(squash(lead.slice(dot + 1)).toLowerCase())) { who = squash(lead.slice(0, dot)); key = squash(lead.slice(dot + 1)).toLowerCase(); }
    const extra = { ...(said.about ? { about: clipSaid(said.about, WORLD_LIMITS.about) } : {}), ...(said.why ? { why: clip(said.why, WORLD_LIMITS.why) } : {}), ...(who ? { who } : {}) };
    // A description on a line that names several things says which is meant of none of them, unless
    // there is one for each: "Phone; Purse | About: black flip phone; red leather".
    const named = extra.about ? itemEntries(value, /^(?:new )?items\b/.test(key)) : [], abouts = new Map();
    if (named.length > 1) {
      const each = said.about.split(/\s*;\s*/);
      if (each.length === named.length) named.forEach((entry, i) => abouts.set(entry.name, { about: clipSaid(each[i], WORLD_LIMITS.about) }));
      delete extra.about;
    }
    const item = (op, { total, ...entry }) => ops.push({ op: total === undefined ? op : 'item', ...entry, ...(total !== undefined ? { qty: total } : said.qty !== undefined && entry.qty === null ? { qty: said.qty } : {}), ...(said.note && !entry.note ? { note: clip(said.note, WORLD_LIMITS.note) } : {}), ...extra, ...abouts.get(entry.name) });
    const several = /^(?:new )?items\b/.test(key);
    if (GAINED.test(key)) for (const entry of itemEntries(value, several)) item('item+', entry);
    else if (LOST.test(key)) for (const entry of itemEntries(value.replace(/\s[-−–](\d{1,6})(?=\s*(?:\(|$))/, ' x$1'), several, true)) {
      // Where it was kept does not say why it went; anything else in brackets does.
      const { note, ...rest } = entry;
      item('item-', { ...rest, ...(note ? { was: note } : {}), ...(note && !rest.why && !PLACED.test(`in ${note}`) ? { why: note } : {}) });
    } else if (KEPT_KEY.test(key)) {
      // "Items:" may list several, as the current inventory does; each is set, none removed.
      const entries = itemEntries(value, several);
      if (!entries.length) ops.push({ op: 'checked', ...(who ? { who } : {}) });
      for (const entry of entries) item('item', entry);
    } else if (MONEY_KEY.test(key)) {
      // "Wealth: spent 2 silver" is a change, whatever the label says.
      const verb = /^(?:(spent|paid|lost|gave)|gained|earned|received|found|got)\s+(?=\S)/i.exec(value), money = (verb ? value.slice(verb[0].length) : value).replace(/^(\d[\d.,]*)\s+(?:out )?of\s+(?:the\s+|his\s+|her\s+|my\s+|your\s+)?\d[\d.,]*(?=\s*\p{L})/iu, '$1');
      const sign = verb ? verb[1] ? 'wealth-' : 'wealth+' : /\+\)?$/.test(key) ? 'wealth+' : /[-–−]\)?$|^(?:spent|paid)/.test(key) ? 'wealth-' : 'wealth';
      const named = /^(gold|silver|copper)/.exec(key)?.[1];
      // "Wealth: none" is an empty purse, unless it says that nothing changed.
      if (sign === 'wealth-' ? /^(?:all|everything|all (?:of )?(?:it|(?:(?:the|his|her|their|my|your) )?(?:money|coins?)))$/i.test(value) : sign === 'wealth' && NO_MONEY.test(value.replace(/\([^)]*\)/g, ' ').replace(/[.!]+\s*$/, '').trim()) && !/\b(?:un|no |not |nothing )\w*\s*chang/i.test(`${value} ${said.why ?? ''}`)) {
        ops.push(named ? { op: 'wealth', currency: named, amount: 0, ...extra } : { op: 'broke', ...extra });
        continue;
      }
      // "Wealth-: all silver" leaves none of it.
      const every = sign === 'wealth-' ? /^all\s+(?:of\s+)?(?:(?:the|his|her|their|my|your)\s+)?(?:\d[\d.,]*\s+)?(\p{L}[\p{L}' -]{1,38}?)(?:\s+(?:coins?|pieces?))?$/iu.exec(money) : null;
      if (every) { ops.push({ op: 'wealth', currency: every[1], amount: 0, ...extra }); continue; }
      const entries = wealthParts(money);
      // "Gold: 12" and "Gold: 5 coins" name their currency in the key.
      if (!entries.length && named && amountOf(value) !== null) entries.push({ currency: named, amount: amountOf(value), change: /^[+-]/.test(value) });
      // "12 crowns, 3 gold crowns": two names alike on one line are two currencies, never one written twice.
      if (!entries.length && !/^(?:unknown|unclear|unsure|unspecified|uncounted)\b/i.test(value)) dropped.count++;
      const apart = ({ currency }) => entries.some(other => !sameCurrency(other.currency, currency) && (kinCurrency(other.currency, currency) || kindOf(other.currency, currency) || kindOf(currency, other.currency)));
      for (const { nameFirst, change, ...entry } of entries) {
        // Under "Gold:", anything but gold or plain coins ("Gold: Mira 30") is not the player's money.
        if (named && !GENERIC_MONEY.test(entry.currency) && !sameCurrency(entry.currency, named)) { dropped.count++; continue; }
        // "Wealth: -2 silver" is two silver less, never a total of nothing.
        const op = { op: change ? entry.amount < 0 ? 'wealth-' : sign === 'wealth' ? 'wealth+' : sign : sign, ...entry, amount: Math.abs(entry.amount), currency: named && GENERIC_MONEY.test(entry.currency) ? named : entry.currency, ...(apart(entry) ? { apart: true } : {}), ...extra };
        if (nameFirst && /^\p{Lu}/u.test(entry.currency) && !KNOWN_MONEY.test(entry.currency)) op.maybePerson = true;
        ops.push(op);
      }
    } else dropped.count++;
  }
  return ops;
}

// What a reply changed, or null when it has no World State or Inventory update.
// A hidden <World_State> (the preset's own first-fill form) is read as a world update.
const WORLD_TAGS = new Set(['World_Update', 'World_State']);
export function parseWorldReply(text) {
  const located = locateHiddenBlocks(text), scene = sceneList(located?.source ?? text);
  const found = located?.found.filter(item => WORLD_TAGS.has(item.name) || item.name === 'Inventory_Update') ?? [];
  if (!found.length && !scene) return null;
  // Each block is its own entry, so a Continue that adds a block leaves the
  // earlier one, and whether the author took it in, as it was (the host keeps
  // the reply's dates from before the Continue; see replyStamps).
  const blocks = [];
  for (const block of found) {
    const dropped = { count: 0 }, part = WORLD_TAGS.has(block.name) ? 'world' : 'inventory';
    const read = part === 'world' ? worldOps(block.body, dropped, block.name === 'World_State') : inventoryOps(block.body, dropped), ops = read.slice(0, WORLD_LIMITS.ops), over = read.length - ops.length;
    // A <World_State> with the place and the people in it is the whole scene.
    if (block.name === 'World_State' && !scene && ops.some(op => op.op === 'scene' && op.field === 'location') && ops.some(op => op.op === 'set')) ops.push({ op: 'whole' });
    if (ops.length || dropped.count) blocks.push({ part, ops, dropped: dropped.count, ...(over ? { over } : {}), raw: located.source.slice(block.start, block.end) });
  }
  if (scene) {
    const last = blocks.findLast(block => block.part === 'world');
    if (last) last.ops.push(scene.op); else blocks.push({ part: 'world', ops: [scene.op], dropped: 0, raw: scene.raw });
  }
  if (!blocks.length) return null;
  const prose = blocks.some(block => block.part === 'world') ? proseOf(located?.source ?? text, located?.found ?? []) + namedInUpdates(text) : '';
  for (const block of blocks) if (block.part === 'world') block.prose = prose;
  return { blocks, ops: blocks.flatMap(block => block.ops), dropped: blocks.reduce((sum, block) => sum + block.dropped, 0), raw: blocks.map(block => block.raw).join('\n') };
}

// A short, stable key for one block of one reply version (see replyKey).
export function worldReplyKey(message, raw) {
  return replyKey('w', message, raw);
}
// Every block of a reply with its key; a repeated block gets its own key.
export function worldReplyEntries(message, parsed, index) {
  const seen = new Map();
  return (parsed?.blocks || []).map(block => {
    const n = seen.get(block.raw) || 0;
    seen.set(block.raw, n + 1);
    return { key: worldReplyKey(message, n ? `${block.raw}#${n}` : block.raw), index, part: block.part, ops: block.ops, dropped: block.dropped, ...(block.over ? { over: block.over } : {}), ...(block.prose !== undefined ? { prose: spokenBy(message, block.prose) } : {}) };
  });
}

// ------------------------------------------------------------- projection --
// Whether two location lines are one place, said in more or fewer words: "Common room, Copper
// Lantern Inn" and "Copper Lantern Inn", but not its cellar, nor the street outside it.
const PLACE_FILLER = new Set('the a an of in at on by near beside inside within and to le la der die das el'.split(' '));
const OUTDOORS = /\b(?:outside|street|alley|road|yard|courtyard|rooftop|in front of)\b/i;
const FLOOR = /\b(?:floor|storey|story|level)\b/i;
// A carriage is one place, whatever road it is on.
const RIDE = /\b(?:carriage|coach|wagon|cart|car|van|taxi|train|bus|ship|boat|airship|ferry|plane)\b/i;
const placeWords = text => words(text).filter(word => !PLACE_FILLER.has(word));
const holds = (a, b) => b.length > 0 && b.every(word => a.includes(word));
// "Hidden Chamber, behind the Study" is not the Study.
const BESIDE = /^\s*(?:just\s+)?(?:behind|beside|next to|near|off|adjacent to|adjoining|opposite|across from|above|below|beneath|under)\b/i;
const itself = text => { const parts = String(text ?? '').split(/(?=[,;–—])/), own = parts.filter((part, index) => !index || !BESIDE.test(part.slice(1))); return own.length < parts.length && placeWords(own[0]).length ? own.join('') : text; };
export function samePlace(one, two) {
  const [a, b] = [one, two].map(itself);
  const [x, y] = [a, b].map(placeWords);
  if (!x.length || !y.length) return true;
  if (OUTDOORS.test(a) !== OUTDOORS.test(b) && !(RIDE.test(a) && RIDE.test(b))) return false;
  if (holds(x, y) || holds(y, x)) return true;
  let parts = [a, b].map(text => text.split(/[,;–—|、，·]|\s-\s/).filter(part => placeWords(part).length));
  // A floor only one of them gives says nothing.
  const floors = parts.map(list => list.filter(part => !FLOOR.test(part)));
  if (floors.every(list => list.length) && (floors[0].length < parts[0].length) !== (floors[1].length < parts[1].length)) parts = floors;
  const [mine, theirs] = parts.map(list => list.map(placeWords)), alike = (one, two) => holds(one, two) || holds(two, one);
  if (RIDE.test(a) && alike(mine[0], theirs[0])) return true;
  // One place told in more detail; with something else in each, whether the room or the town comes first, they are two.
  const other = (list, against) => list.some(part => !against.some(item => alike(part, item)));
  return !(other(mine, theirs) && other(theirs, mine));
}
// Whether a reply's own words name somebody, in any case ending ("Лену") and with whatever follows
// the name ("Rem's", "Emilia-tan"), but not a word that only begins like it ("remember"). What a
// reply says is read once per reply and name.
const NAME_FILLER = new Set('the a an of and old young little big sir lord lady mr mrs ms miss dr von van de'.split(' '));
const DROPPED_VOWEL = /[aeiouyаеёиоуыьэюяйαεηιουωσς]$/u;
const plainWord = word => word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const cased = word => word.toLowerCase() !== word.toUpperCase();
// Where somebody belongs is no word for them: "the village" is not "the village headwoman".
const BELONGS = /^(?:village|town|city|capital|kingdom|castle|palace|mansion|manor|estate|house|household|inn|tavern|shop|market|square|street|road|gate|harbou?r|port|dock|temple|church|shrine|guild|school|academy|library|kitchen|stables?|forest|woods|river|mountain|camp|farm|room|door|window|table|counter)s?$/i;
const spoken = new WeakMap();
function tokensOf(prose) {
  const tokens = new Map();
  for (const token of prose.normalize('NFC').match(/[\p{L}\p{N}\p{M}]+/gu) ?? []) if (cased(token)) { const word = plainWord(token); tokens.set(word, tokens.get(word) || /^\p{Lu}/u.test(token)); }
  return [...tokens];
}
function nameWords(name, playerWords) {
  const own = squash(name).normalize('NFC').replace(/[’]/g, "'").split(/[^\p{L}\p{N}\p{M}']+/u).filter(word => /[\p{L}\p{N}]/u.test(word) && !NAME_FILLER.has(word.toLowerCase()));
  // "Kai's mother" is a mother, whoever Kai is.
  const free = own.filter(word => !/'s$/i.test(word) && !playerWords.has(word.toLowerCase()));
  const kin = free.length < own.length, called = isDescribed(name) ? free.filter(word => !BELONGS.test(word)) : free;
  return (called.length ? called : free.length ? free : own.filter(word => !playerWords.has(word.toLowerCase()))).map(word => ({ word: word.replace(/'.*$/, ''), any: kin || isDescribed(name) || !/^\p{Lu}/u.test(word) })).filter(item => item.word);
}
function namedIn({ word, any }, reply, said) {
  if (!cased(word)) {
    // "山田太郎" is called 太郎, "김민지" 민지.
    const short = /^[\p{Script=Han}\p{Script=Hangul}]{3,4}$/u.test(word) ? word.slice(-2) : word;
    return reply.prose.normalize('NFC').includes(short);
  }
  const whole = plainWord(word), letters = whole.length, tail = letters < 3 ? 0 : letters === 3 ? 2 : 4;
  const stem = letters > 3 && DROPPED_VOWEL.test(whole) ? whole.slice(0, -1) : null;
  said.tokens ??= tokensOf(reply.prose);
  return said.tokens.some(([token, capital]) => (any || capital) && (token === whole || (token.startsWith(whole) && token.length <= letters + tail) || (stem !== null && token.startsWith(stem) && /^[aeiouyаеиоуыьюяαεηιουω]{1,2}[jmuйюмхвν]?$/u.test(token.slice(stem.length)))));
}
function speaksOf(reply, person, playerWords) {
  if (typeof reply.prose !== 'string') return true;
  let said = spoken.get(reply.ops);
  if (!said) spoken.set(reply.ops, said = { names: new Map(), tokens: null });
  if (!said.names.has(person.name)) {
    const own = nameWords(person.name, playerWords);
    said.names.set(person.name, !own.length || own.some(word => namedIn(word, reply, said)));
  }
  return said.names.get(person.name);
}
// A reply that says the player went alone, and one that says the company came along.
const ALONE = /\b(?:alone|by yourself|on your own|sol[oa]|seule?|allein|sozinh[oa]|sam[ao]? jeden)\b|(?<!\p{L})один(?!\p{L})|(?<!\p{L})одна(?!\p{L})|一人で|独自|獨自|혼자/iu;
// ("one envelope lies apart from the others" is no company)
const TOGETHER = /\b(?:(?<!\b(?:from|than|of|among|amongst|like|unlike|between)\s)the others|the rest of (?:them|the)|all of you|you all|the (?:whole )?(?:group|party) (?:\p{L}+)|both of them|the (?:two|three|four|five|six) of (?:you|them))\b/iu;
const COMPANY = { both: 2, two: 2, three: 3, four: 4, five: 5, six: 6 };
// "The bedroom is quiet around the three of you", which then speaks of two people, means those two
// (spoken: how many it speaks of), and nobody else came along.
const cameAlong = (prose, spoken) => [...prose.matchAll(new RegExp(TOGETHER, 'giu'))].some(([words]) => {
  const said = /^(?:the )?(\p{L}+) of (you|them)$/iu.exec(words), many = COMPANY[said?.[1].toLowerCase()];
  return !many || spoken < many - (/you/i.test(said[2]) ? 1 : 0);
});
// Who is in the scene, when a reply lists it: Megumin Suite ends every reply with
// <Scene> / Here: Lona, +Mira / Remote: Kade / </Scene>. Null without such a list.
const SCENE_LIST = /<Scene>([\s\S]*?)<\/Scene>/gi;
function sceneList(source) {
  if (!/<Scene>/i.test(source)) return null;
  const block = [...source.matchAll(SCENE_LIST)].at(-1), here = block && [...block[1].matchAll(/^[\s*_•-]*(?:here|present)[\s*_]*[:：](.*)$/gim)].filter(line => /[^\s*_]/.test(line[1]));
  if (!here?.length || here.some(line => /^[\s*_]*\[/.test(line[1]))) return null;
  return { raw: block[0], op: { op: 'here', names: here.flatMap(line => presentNames(line[1].replace(/(^|[\s,;])\+\s*/g, '$1'))).slice(0, WORLD_LIMITS.cast) } };
}
// Who a reply is by counts as its first word: in a group chat Rem's own reply rarely says "Rem".
const spokenBy = (message, prose) => typeof message?.name === 'string' ? `${squash(message.name).slice(0, 80)}\n${prose}` : prose;
// What a story reply without a World State block says, for the next one that has it: it may still
// speak of people the scene keeps.
export function heardReply(message) {
  const located = locateHiddenBlocks(message.mes);
  return { ops: [], prose: spokenBy(message, proseOf(located?.source ?? message.mes, located?.found ?? []) + namedInUpdates(message.mes)) };
}
// A reply's own words, without its hidden blocks and the model's reasoning.
function proseOf(source, found) {
  let prose = '', from = 0;
  for (const block of [...found].sort((a, b) => a.start - b.start)) { if (block.start > from) prose += source.slice(from, block.start); from = Math.max(from, block.end); }
  prose += source.slice(from);
  return prose.replace(/<(think|thinking|Scene)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
}
const PLAYER_WORDS = new Set(['{{user}}', '<user>', 'user', 'player', 'you', 'your', 'yourself', 'me', 'myself', 'protagonist', 'main character', 'the player', 'player character', 'pc', 'mc']);
export function isPlayerName(name, playerNames = []) {
  const said = fold(name);
  if (!said) return false;
  if (PLAYER_WORDS.has(said) || PLAYER_WORDS.has(squash(name).toLowerCase())) return true;
  return playerNames.some(item => typeof item === 'string' && item.trim() && fold(item) === said);
}
// Exact name first; otherwise a single person whose name contains every word
// said ("Tomas" finds "Old Tomas"), or whose whole name is in what was said. An ambiguous name finds no one.
function findPerson(cast, name) {
  const said = fold(name);
  const exact = cast.find(person => fold(person.name) === said);
  if (exact) return exact;
  const parts = words(name);
  if (!parts.length) return null;
  const partial = cast.filter(person => { const have = new Set(words(person.name)); return parts.every(word => have.has(word)); });
  return partial.length ? partial.length === 1 ? partial[0] : null : byShorterName(cast, name);
}
// loose: "bread" for "loaf of fresh bread", or "tomas's key" for "key", when only one thing
// fits. Something gained is only added to the same thing, never to one that sounds like it.
function findItem(items, name, loose = true) {
  const said = itemFold(name);
  const exact = items.find(item => itemFold(item.name) === said);
  if (exact || !loose) return exact ?? null;
  const parts = said.split(' ').filter(Boolean);
  for (const fits of [have => parts.every(word => have.includes(word)), have => have.length && have.every(word => parts.includes(word))]) {
    const partial = parts.length ? items.filter(item => fits(itemFold(item.name).split(' ').filter(Boolean))) : [];
    if (partial.length === 1) return partial[0];
    if (partial.length) return null;
  }
  return null;
}
// A bracket may be part of a listed item's own name: "Rope (10 m) (at the belt)" is the listed
// "Rope (10 m)", now at the belt, and "Letter (from Mira)" the listed letter, not one with a reason.
function withBracket(items, op) {
  for (const { name } of items) {
    const [, bare, inside] = /^(.+?)\s*[(（]([^()（）]+)[)）]$/.exec(name) ?? [];
    if (!inside || !sameItem(bare, op.name)) continue;
    for (const [key, sign] of [['note', ', '], ['was', ', '], ['why', '; ']]) {
      const said = squash(op[key]), rest = said.slice(inside.length);
      if (said.toLowerCase().startsWith(inside.toLowerCase()) && (!rest || rest.startsWith(sign))) return { ...op, name, [key]: rest.slice(sign.length) };
    }
  }
  return op;
}
// Story currencies are matched by name, singular or plural, so "silvers" and
// "silver coins" both count as silver.
const currencyBase = remembered(name => singular(fold(SYMBOLS[squash(name)] ?? name).replace(COIN_TAIL, '')));
export const sameCurrency = (a, b) => currencyBase(a) === currencyBase(b);
// Many languages bend a currency by its number: 12 srebrników, 3 srebrniki; 5 рублей, 3 рубля; 12 Kronen,
// 1 Krone. Two names are one when they have as many words and each pair of words shares its stem, with
// only endings of number and case behind it, so "srebro" is no "srebrnik" and "silver" no "silver mark".
const ENDINGS = new Set(['', ...'a e i o u y á é í ý ů ą ę ě ë ă s es en as or ur us ae ii ów om ům am em im ym ím ami ách ach ech ych ých ich ymi ými imi ego ého ej iem owi ovi а я о е ё и ы у ю ь й і ї ой ей ою ею ом ем ём ам ям ах ях ами ями ов ев ёв ів їв ый ий ая яя ое ее ые ие ых их ым им ого его ому ему ыми ими'.split(' ')]);
// marka, marek; srebro, sreber; копейка, копеек: a vowel that comes and goes before the last consonant.
const fleeting = (ends, other) => { const held = /^[eoеёо](\p{L})$/u.exec(ends)?.[1]; return !!held && new RegExp(`^й?${held}[aeioyuęąаеиіоуыя]$`, 'u').test(other); };
const SHORT_MONEY = { 'zł': 'złoty', 'kč': 'koruna', 'руб': 'рубль' };
function kinWord(a, b) {
  if (singular(a) === singular(b)) return true;
  let stem = 0;
  while (stem < a.length && a[stem] === b[stem]) stem++;
  // The endings may begin with the same letters: korona, koronami.
  for (let at = stem; at >= Math.max(3, stem - 2); at--) {
    const ends = [a.slice(at), b.slice(at)], fits = end => ENDINGS.has(end) || (/^[nr]$/.test(end) && a[at - 1] === 'e');
    if (ends.every(end => end.length <= at) && (ends.every(fits) || fleeting(ends[0], ends[1]) || fleeting(ends[1], ends[0]))) return true;
  }
  return false;
}
const moneyWords = name => { const said = currencyBase(name); return words(SHORT_MONEY[said.replace(/\.$/, '')] ?? said); };
export function kinCurrency(a, b) {
  const [x, y] = [moneyWords(a), moneyWords(b)];
  return x.length > 0 && x.length === y.length && x.every((word, index) => kinWord(word, y[index]));
}
// "gold crowns" are the story's "crowns"; "silver marks" are not its "silver".
const kindOf = (name, item) => { const said = moneyWords(name); return said.length > 1 && said.map(singular).at(-1) === singular(fold(item)); };
// `apart`: the same line names another currency much like it, so only the same name will do.
function findCurrency(wealth, currencies, name, apart = false) {
  const held = wealth.map(item => item.currency), find = test => held.find(test) ?? currencies.find(test);
  return find(item => sameCurrency(item, name)) ?? (apart ? undefined : find(item => kinCurrency(item, name)) ?? currencies.find(item => kindOf(name, item))) ?? clip(name, 40);
}
const threadFold = text => fold(text).replace(/[.!]+$/, '');
const sameThread = (a, b) => { const x = threadFold(a), y = threadFold(b); return x === y || (y.length >= 8 && x.includes(y)) || (x.length >= 8 && y.includes(x)); };
// An exact thread first, then the one a shortened name points to.
const findThread = (threads, text) => { const exact = threads.findIndex(item => threadFold(item) === threadFold(text)); return exact >= 0 ? exact : threads.findIndex(item => sameThread(item, text)); };

// "Dark hood" tells little of what somebody wears; that they wear nothing says it all. Only
// letters that spell words out are counted: "黒いローブ" is not brief.
const tooBrief = remembered(outfit => !outfit || (outfit.length < 30 && /\p{Script=Latin}/u.test(outfit) && !/^(?:none|nothing|naked|nude|bare|no )/i.test(outfit)));
// What is there in another alphabet is from before the trackers were in English only, and lacks as well.
const unsaidOf = (record, fields) => fields.filter(({ id }) => otherAlphabet(record[id]) || (id !== 'condition' && (id === 'outfit' ? tooBrief(record.outfit) : !record[id])));
// What a record lacks is asked for in the next four replies, then in every other one: a cat has no more
// to wear than its collar, and a stranger no opinion yet. view.unsaid counts the replies without it.
const undescribed = item => !item.about || otherAlphabet(item.about);
const unsaidKey = (who, what) => `${fold(who)}|${what}`;
const asksNow = (view, who, what) => { const times = view.unsaid?.get(unsaidKey(who, what)) ?? 0; return times < 5 || times % 2 === 0; };
// What a line that only adds to the last one makes of it.
const grown = (record, op) => { const said = record[op.field]; return !op.more || !said ? op.value : said.toLowerCase().includes(op.value.toLowerCase()) ? said : `${clipSaid(said, Math.max(20, SIZE[op.field] - op.value.length - 2))}, ${op.value}`.slice(0, SIZE[op.field]); };
export function emptyPerson(name, present = true) {
  return { name: clip(name, WORLD_LIMITS.name), present, note: '', outfit: '', position: '', condition: '', mood: '', agenda: '', hands: '', opinion: '' };
}

// What the character's own status block says, over the story's own lines.
// Lines that feed the same part join in the order the author listed them
// ("Day 417 · June 21"). A value only counts from a message after the
// author's last edit, so an edit stands until the next reply.
// Names split on "·", commas, "and" or a slash ("N/A" is not a slash list).
const PRESENT_SPLIT = /\s*(?:·|•|,|、|，|;|；|&|\/|\b[Aa][Nn][Dd]\b)\s*|\s+(?:und|et|y|e|и|і|i|och|og|oraz)\s+/;
const WE = '(?:you|us|them|me)';
const NOBODY = new RegExp(`^(?:none|nobody|no ?one|no-one|n\\/?a|alone|empty(?: room)?|[-–—]+|(?:just|only) ${WE}|(?:just|only)? ?the two of ${WE}|(?:no ?one|nobody|none|no-one)(?: else)?(?: (?:but|besides|except|other than|apart from) ${WE})?|${WE} alone)$`, 'i');
// "Only Beatrice" and "her knight Julius" are Beatrice and Julius; "you" is nobody new.
const nameOf = part => bareName(part.replace(/[(（][^)）]*[)）]/g, ' ').replace(/^[\s.,;:!?…"“”'‘’*_-]+|[\s.,;:!?…"“”'‘’*_-]+$/g, '').replace(/^(?:only|just)\s+/i, '').replace(/^(?:[a-z][\p{L}'’-]*\s+)+(?=\p{Lu})/u, ''));
// Everyone in the scene, said without a name.
const ALL_HERE = /^(?:every(?:one|body)|all|both(?: of them)?|they|them|(?:the )?others|(?:the )?rest|all of them)(?: else)?(?: (?:present|here|there|in the (?:room|scene)))?(?:\s+(?:except(?: for)?|but|apart from|besides|other than)\s+.+)?$/i;
const NOT_A_NAME = /^(?:you|me|us|them|yourself|myself)$/i;
export function presentNames(value) {
  const whole = squash(value).replace(/[.!…]+$/, '');
  if (!whole || NOBODY.test(whole)) return [];
  return whole.replace(/\bn\/a\b/gi, '').split(PRESENT_SPLIT).map(nameOf).filter(name => name.length >= 2 && /\p{L}/u.test(name) && name.length <= WORLD_LIMITS.name && !NOBODY.test(name) && !NOT_A_NAME.test(name));
}
// The status block readings that count, as groups by the part they feed,
// oldest first. A reading the author already saw at their last save
// (`savedCard`) does not undo the edit; a new one (a swipe) does. Without a
// record, readings from before the save do not count.
function cardGroups(card, { savedAt, savedCard, skipPart }) {
  const groups = new Map();
  const seen = Array.isArray(savedCard) ? new Set(savedCard) : null;
  for (const entry of Array.isArray(card) ? card : []) {
    if (!entry || !FEED_IDS.has(entry.feeds) || !entry.feeds || typeof entry.value !== 'string' || !entry.value.trim()) continue;
    if (!Number.isSafeInteger(entry.index)) continue;
    if (entry.index < savedAt && (!seen || seen.has(entry.sig ?? cardSignature(entry)))) continue;
    if (skipPart.has(FEED_PART[entry.feeds]) || (entry.feeds === 'condition' && skipPart.has('player'))) continue;
    // An earlier clock reading, for a block that now says only "Afternoon", stays its own step.
    const key = entry.backfill ? `${entry.feeds}@${entry.index}` : entry.feeds;
    const group = groups.get(key) || { feeds: entry.feeds, values: [], index: -1 };
    group.values.push(entry.value.trim()); group.index = Math.max(group.index, entry.index);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.index - b.index);
}
// The time the story gives is the time, also when it is earlier than the one on record: then the
// record was wrong. Only a clock that runs in real time may be ahead of the story, so there an
// earlier time on the same day is a slip and the clock keeps running. A time far earlier
// (BACKWARD_DAY or more) is the next morning, so the calendar moves on a day unless that same
// reply gave the date itself. `running` holds what the clock needs to run
// ({ runs, savedStamp, savedAt, stamps }); without it every time is taken.
const BACKWARD_DAY = 6 * 60;
const givenDates = ops => Array.isArray(ops) ? ops.filter(op => op?.op === 'scene' && op.field === 'date' && typeof op.value === 'string' && op.value.trim()).map(op => op.value) : [];
function clockStep(view, value, index, { running, newDay = false } = {}) {
  const given = clockMinutes(value);
  if (!running || given === null || newDay || !Array.isArray(running.stamps)) return 'set';
  // The clock is still the author's own, saved at a later message than this one: this reply came
  // after others were deleted or swiped, so it was not told that time.
  if (view.clockIndex === null && Number.isSafeInteger(running.savedAt) && index < running.savedAt) return 'set';
  const at = running.stamps[index];
  if (!Number.isFinite(at)) return 'set';
  const clock = storyClock(view, { runs: running.runs !== false, savedStamp: running.savedStamp, savedAt: running.savedAt, stamps: running.stamps, now: at });
  const now = clockMinutes(clock.clock);
  if (now === null) return 'set';
  // The clock already ran on to this message: take its date with it.
  if (clock.date !== view.scene.date) { view.scene.date = clock.date; }
  const back = now - given;
  if (back <= 0) return 'set';
  if (back < BACKWARD_DAY) {
    if (running.runs === false) return 'set';
    // Keep the running time, but from this message on.
    view.scene.clock = formatClock(now); view.clockIndex = index;
    return 'keep';
  }
  return 'roll';
}
function applyCardGroup(view, group, { skipPart, isPlayer, room, running, dated }) {
  const { feeds } = group, value = group.values.join(' · ');
  view.fed[feeds] = Math.max(view.fed[feeds] ?? -1, group.index);
  if (feeds === 'time' || feeds === 'clock' || feeds === 'date') {
    const split = splitTime(feeds === 'date' ? latestOf(value) : clockLine(value));
    const date = feeds === 'clock' ? '' : dateSaid(feeds === 'date' && !split.clock ? latestOf(value) : split.date, feeds === 'date').date ?? '';
    const before = view.scene.date;
    if (date && !skipPart.has('date')) view.scene.date = clip(keepWeek(before, date), SIZE.date);
    // "Afternoon" while the clock already reads 15:55 leaves it running.
    const within = split.part && withinPart(clockMinutes(view.scene.clock), split.part);
    if (feeds !== 'date' && split.clock && !within && !skipPart.has('clock') && group.index >= (view.clockIndex ?? -1)) {
      const step = clockStep(view, split.clock, group.index, { running, newDay: Boolean(date) && !skipPart.has('date') && !sameDate(view.scene.date, before) });
      // A block that names the day itself has already moved it on, or says it is still the same one.
      if (step === 'roll' && !date && !dated) view.scene.date = rollDate(view.scene.date, 1);
      if (step !== 'keep') { view.scene.clock = split.clock; view.clockIndex = group.index; }
    }
  } else if (feeds === 'condition') {
    view.player.condition = clip(value, FIELD.condition.size);
  } else if (feeds === 'present') {
    // The status block says who is here: they are in the scene, and anyone
    // else recorded as here has left it. Someone who stepped away stays away.
    const named = presentNames(value).filter(name => !isPlayer(name));
    const here = new Set();
    for (const name of named.slice(0, WORLD_LIMITS.cast)) {
      let person = findPerson(view.cast, name);
      if (!person) {
        if (!room(group.index + 1)) continue;
        person = { ...emptyPerson(name), addedAt: group.index + 1 };
        view.cast.push(person);
      }
      if (!person.present) { person.present = true; person.note = ''; delete person.awayAt; delete person.place; }
      person.seenAt = Math.max(person.seenAt || 0, group.index + 1);
      here.add(person);
    }
    view.cast = view.cast.filter(person => !person.present || here.has(person));
  } else if (SCENE_FIELDS.some(field => field.id === feeds)) {
    if (feeds === 'season' && NO_SEASON.test(value.trim())) return;
    view.scene[feeds] = clip(value, SIZE[feeds]);
  }
}

// Item and money lines that count from the current amount.
const RELATIVE = new Set(['item+', 'item-', 'wealth+', 'wealth-']);

// World State and Inventory are tracked, and paused, each on its own. A chat saved
// before the Inventory had its own switch follows the one they shared.
export const partTracked = (values, part) => part === 'inventory' && values && Object.hasOwn(values, 'inventory.tracking') ? values['inventory.tracking'] !== false : values?.['world.tracking'] !== false;
// Whether replies report the people in the scene, and so the names they turn out to have.
export const keepsCast = values => partTracked(values, 'world') && !offSet(values?.['world.off']).has('cast');
export const trackedReplies = (values, replies) => Array.isArray(replies) ? replies.filter(reply => partTracked(values, reply?.part === 'inventory' ? 'inventory' : 'world')) : [];

// The updates the author's save already holds, by key.
export function heldUpdates(absorbed, list) {
  const skip = takenIn(absorbed, list);
  // An older reply rewritten by hand after the author's save has a new key, but its news is older
  // than what the save took in after it.
  for (const part of ['world', 'inventory']) {
    const own = list.filter(reply => (reply?.part === 'inventory') === (part === 'inventory')), last = Math.max(-1, ...own.filter(reply => skip.has(reply.key)).map(reply => reply.index));
    for (const reply of own) if (reply.index < last) skip.add(reply.key);
  }
  return skip;
}
const copies = list => list.map(entry => ({ ...entry }));

// Off screen keeps only those coming back soon: the most recent few, and none who have
// been away for OFFSCREEN_LAPSE messages or more. In a chat (latest: how long it is), someone
// recorded away before away times were kept has lapsed too.
export function stillAround(cast, latest = 0) {
  const inChat = Number.isSafeInteger(latest) && latest > 0;
  const away = cast.filter(person => !person.present);
  const lapsed = away.filter(person => inChat && (!person.awayAt || latest - person.awayAt >= OFFSCREEN_LAPSE));
  const kept = away.filter(person => !lapsed.includes(person)).map((person, order) => ({ person, order })).sort((a, b) => (b.person.awayAt || 0) - (a.person.awayAt || 0) || b.order - a.order);
  const gone = new Set([...lapsed, ...kept.slice(OFFSCREEN_LIMIT).map(item => item.person)]);
  return gone.size ? cast.filter(person => !gone.has(person)) : cast;
}

// Applies each reply's changes, oldest first, on top of the stored world.
// Reply numbers are counted from 1, as the chat's message numbers are.
// `tail` is the last reply the author took in ({ index, keys }). When that
// reply was swiped or regenerated, its new version's scene and people still
// apply, but its relative item and money lines do not: the old version's are
// already in the stored inventory, and counting both would double them.
//
// `latest` is how many messages the chat has, so someone who stepped away and
// has not come back within OFFSCREEN_LAPSE messages drops out. `off` lists the
// parts switched off. `card` holds what the character's own status block
// last said for each line that feeds a part ({ feeds, value, index, sig }).
// They apply at their own message, in order with the story lines: a reply's
// own story lines first, then its block. A reading the author already saw at
// their last save (`savedAt`, `savedCard`) does not undo the edit. `from` says that `stored` is
// the world before the reply at that place (see startingWorld).
//
// `partWay` leaves out what is done once at the end, so that the world after a message can be gone
// on from: `resume` takes such a world instead of `stored`, with only the replies after it (see
// native-world-history.js).
export function projectWorld(stored, replies, { absorbed = [], playerNames = [], currencies = [], tail = null, latest = 0, off = [], card = [], savedAt = -1, savedCard = null, running = null, from = null, resume = null, partWay = false } = {}) {
  const base = isRecord(stored) ? stored : storedWorld({});
  const view = resume ? { ...resume, scene: { ...resume.scene }, threads: [...resume.threads], player: { ...resume.player }, cast: copies(resume.cast), items: copies(resume.items), wealth: copies(resume.wealth), log: copies(resume.log), events: resume.events.slice(-20), fed: { ...resume.fed } } : {
    scene: { ...(base.scene || {}) }, threads: [...(base.threads || [])],
    player: { ...normalizePlayer(base.player || {}) },
    cast: normalizeCast(base.cast || []).map(person => ({ ...person })),
    items: normalizeItems(base.items || []).map(item => ({ ...item })),
    wealth: normalizeWealth(base.wealth || []).map(item => ({ ...item })),
    log: normalizeInventoryLog(base.log || []),
    events: [], lastUpdate: null, lastWorld: null, lastInventory: null, dropped: 0, droppedWorld: 0, droppedInventory: 0,
    // The message that last set the clock, so it runs on from there; null when the author set it.
    clockIndex: null, fed: {},
  };
  const skipPart = offSet(off);
  // Where the author's own changes stand in the chat: with replies gone since, no later than its end.
  const madeAt = from === null ? savedAt : Math.min(savedAt, from);
  // Whoever the author put here themselves stands with the ones the story spoke of last.
  if (!resume && madeAt > 0) { const last = Math.max(0, ...view.cast.map(person => person.present ? person.seenAt || 0 : 0)) || madeAt; for (const person of view.cast) if (person.present) person.seenAt ||= last; }
  for (const field of SCENE_FIELDS) view.scene[field.id] = typeof view.scene[field.id] === 'string' ? view.scene[field.id] : '';
  const list = Array.isArray(replies) ? replies : [];
  const skip = heldUpdates(absorbed, list);
  const storyCurrencies = Array.isArray(currencies) ? currencies.filter(item => typeof item === 'string' && item.trim()) : [];
  const names = (Array.isArray(playerNames) ? playerNames : []).filter(item => typeof item === 'string' && item.trim());
  const personaWords = new Set(names.flatMap(words));
  // The persona's first or last name alone is the player too, unless someone in the scene has it.
  const isPlayer = name => isPlayerName(name, names) || (personaWords.has(fold(name)) && !view.cast.some(person => fold(person.name) === fold(name)));
  const present = new Set(list.map(reply => reply?.key));
  const tailKeys = Array.isArray(tail?.keys) ? tail.keys.filter(key => typeof key === 'string') : [];
  // With an untaken reply before it, the reply at that place is a new one, written after a few were deleted.
  const replacedAt = from === null && Number.isSafeInteger(tail?.index) && tailKeys.length && !tailKeys.some(key => present.has(key)) && !list.some(reply => reply && reply.index < tail.index && !skip.has(reply.key)) ? tail.index : -1;
  const clockSet = from === null ? running : running && { ...running, savedAt: from };
  const told = new Set(view.events.map(item => `${item.kind}|${item.at}`));
  const event = (kind, at, name = '') => { const once = `${kind}|${at}`; if (!told.has(once)) { told.add(once); view.events.push({ kind, at, ...(name ? { name } : {}) }); } };
  const drop = part => { if (part === 'inventory') view.droppedInventory++; else view.droppedWorld++; };
  const room = at => {
    if (view.cast.length < WORLD_LIMITS.cast) return true;
    // Make room by forgetting whoever has been off screen longest.
    const away = view.cast.filter(person => !person.present).sort((a, b) => (a.awayAt || a.updatedAt || a.addedAt || 0) - (b.awayAt || b.updatedAt || b.addedAt || 0))[0];
    if (!away) { event('cast-full', at); return false; }
    view.cast.splice(view.cast.indexOf(away), 1);
    return true;
  };
  // Whether anything was ever recorded; until then a reply is asked for all the player already has.
  view.inventoryStarted = !!(view.items.length || view.wealth.length || view.log.length || list.some(reply => reply?.part === 'inventory' && reply.ops?.length && !skip.has(reply.key)));
  // Coins reported as an item are money: "Item+: 12 silver coins", or the story's own currency.
  const COINS = /^(?:(?:gold|silver|copper|bronze|platinum|electrum)(?:\s+(?:coins?|pieces?))?|[gscp]p|credits?|dollars?|yen|euros?)$/i;
  const asMoney = given => {
    if (given.op !== 'item+' && given.op !== 'item-') return given;
    // "5 silver from Rem"
    const op = /\s(?:from|to|for)\s/i.test(given.name) ? { ...given, name: given.name.replace(/\s+(?:from|to|for)\s.*$/i, '') } : given;
    const own = [...storyCurrencies, ...view.wealth.map(item => item.currency)].some(name => kinCurrency(name, op.name));
    const amount = op.qty ?? (/\b(?:coin|piece)$/i.test(op.name) ? 1 : null);
    return amount !== null && (own || COINS.test(op.name)) ? { op: op.op === 'item+' ? 'wealth+' : 'wealth-', currency: op.name.replace(COIN_TAIL, ''), amount, ...(op.why ? { why: op.why } : {}) } : given;
  };
  // The people a name on a line means: usually one, or each of "Rem, Ram" and "Rem and Ram" when
  // nobody goes by the whole of it. `known`: only people already recorded.
  const recorded = name => findPerson(view.cast, name) ?? findPerson(view.cast, book.of(name));
  const eachName = (name, known = false) => {
    if (isPlayer(name) || recorded(name)) return [name];
    if (known) {
      // "Rem went home": the name, then what they did.
      const ofPart = part => {
        const said = part.replace(/^(?:the|a|an)\s+/i, ''), starts = person => said.toLowerCase().startsWith(`${fold(person.name)} `) && /^\p{Ll}/u.test(said.slice(fold(person.name).length + 1));
        return recorded(part) || isPlayer(part) ? part : view.cast.find(starts)?.name;
      };
      return [...new Set(squash(name).split(PRESENT_SPLIT).map(bareName).map(ofPart).filter(Boolean))];
    }
    const parts = presentNames(name);
    if (parts.length < 2) return [name];
    // "Aldric, King of Rim" is one person nobody knows yet; "Ton, Chin and Kan" are three.
    const proper = parts.filter(part => /^[\p{Lu}\p{Lo}]/u.test(part));
    if (parts.some(part => recorded(part) || isPlayer(part))) return parts.filter(part => recorded(part) || isPlayer(part) || proper.includes(part));
    return proper.length === parts.length && (parts.length > 2 || /[&\/]|\s(?!of\b|the\b)\p{Ll}+\s/u.test(name) || parts.every(part => !/\s/.test(part))) ? parts : [name];
  };
  // Who steps away or leaves: "Jo (the cook)" may be all of a listed name, or Jo and a word about them.
  // "Everyone", "both", "the others" and "everyone except Rem" are whoever is in the scene.
  const together = (name, at, mine = false) => {
    if (typeof name !== 'string' || !ALL_HERE.test(name) || recorded(name)) return null;
    const but = /\b(?:except(?: for)?|but|apart from|besides|other than)\s+(.+)$/i.exec(name), left = but ? presentNames(but[1]).map(fold) : [], here = view.cast.filter(person => person.present && !left.some(word => fold(person.name) === word || recorded(word) === person));
    if (/^both\b/i.test(name)) return here.length > 2 ? [] : here.map(person => person.name);
    return (/\b(?:others?|else|rest)\b/i.test(name) || mine ? here.filter(person => person.updatedAt !== at) : here).map(person => person.name);
  };
  const goer = op => {
    const whole = words(`${op.name} (${op.note})`).join(' '), exact = op.note && view.cast.find(person => words(person.name).join(' ') === whole), short = op.name.replace(/\s*[(（][^()（）]*[)）]/g, '').trim();
    if (exact) return { ...op, name: exact.name, note: '' };
    return short && !recorded(op.name) ? { ...op, name: short } : op;
  };
  const repeated = new Set();
  // The open threads as each reply was given them.
  let listed = [], listedAt = -1, had = false;
  // Status block readings, applied at their own message.
  const groups = cardGroups(card, { savedAt, savedCard, skipPart });
  let nextGroup = 0;
  // Somebody who is no longer here: they step away, or with Stepped away switched off leave the World State.
  const goes = (person, at, place = '') => {
    if (skipPart.has('offscreen')) { view.cast.splice(view.cast.indexOf(person), 1); return; }
    person.present = false; person.awayAt = at;
    if (place) { person.place = clip(place, SIZE.location); person.note = clip(`at ${place}`, 160); }
  };
  // Who is still here once a whole reply was read. A reply that lists the scene has said so itself.
  // Otherwise whoever it does not speak of stays behind when the story moves to another place, and
  // has gone when no reply spoke of them for STILL_HERE messages. The last one never goes that way.
  let turn = null;
  const endTurn = () => {
    if (!turn) return;
    const { at, from, replies, listed: told } = turn;
    turn = null;
    if (skipPart.has('cast')) return;
    const to = view.scene.location, moved = !skipPart.has('location') && !!from && !!to && !samePlace(from, to);
    const spoke = person => person.updatedAt === at || replies.some(reply => speaksOf(reply, person, personaWords));
    if (moved) {
      // Where somebody stood in the last place says nothing about this one.
      const placed = new Set(replies.flatMap(reply => reply.ops.filter(op => op?.op === 'set' && op.field === 'position').flatMap(op => eachName(op.who)).map(name => isPlayer(name) ? view.player : recorded(name))));
      for (const who of [view.player, ...view.cast.filter(person => person.present)]) if (who.position && !placed.has(who)) who.position = '';
    }
    const before = Math.max(0, ...view.cast.map(person => person.present ? person.seenAt || 0 : 0));
    for (const person of view.cast) if (person.present && (told || !person.seenAt || spoke(person))) person.seenAt = at;
    if (told) return;
    // Replies without a World State block since the one before.
    const heard = replies.flatMap(reply => Array.isArray(reply.heard) ? reply.heard : []);
    for (const person of view.cast) if (person.present && person.seenAt !== at) for (const past of heard) if (past?.at > person.seenAt && speaksOf(past, person, personaWords)) person.seenAt = past.at;
    // In a group chat, whoever the story left behind and who then replies came along after all.
    for (const { prose } of [...heard, ...replies]) {
      const by = typeof prose === 'string' ? recorded(prose.split('\n', 1)[0]) : null;
      if (by && !by.present && by.place && by.awayAt < at) { by.present = true; by.note = ''; by.seenAt = at; delete by.awayAt; delete by.place; }
    }
    if (moved) {
      // "She takes your hand and leads you up the stairs" names nobody: whoever the story last spoke
      // of came along, unless it says the player went alone. So did the others when it says so.
      const present = view.cast.filter(person => person.present), prose = replies.map(reply => reply.prose ?? '').join('\n'), last = Math.max(before, ...present.map(person => person.seenAt === at ? 0 : person.seenAt)), named = present.filter(person => person.seenAt === at).length;
      if (cameAlong(prose, named) || (!ALONE.test(prose) && !named)) for (const person of present) if (person.seenAt === last) person.seenAt = at;
      for (const person of view.cast.filter(person => person.present && person.seenAt !== at)) goes(person, at, from);
      // Somebody the reply itself left there ("Offscreen: Halden = at the tavern") is found there again too.
      for (const person of view.cast) if (!person.present && person.awayAt === at && !person.place && samePlace(person.note, from)) person.place = clip(from, SIZE.location);
      for (const person of view.cast) if (!person.present && person.place && person.awayAt !== at && samePlace(person.place, to) && spoke(person)) { person.present = true; person.note = ''; person.seenAt = at; delete person.awayAt; delete person.place; }
      return;
    }
    // At their last save the author saw them here.
    const here = view.cast.filter(person => person.present), quiet = here.filter(person => at - Math.max(person.seenAt, madeAt) >= STILL_HERE);
    if (quiet.length && quiet.length === here.length) quiet.splice(quiet.indexOf(quiet.reduce((last, person) => person.seenAt > last.seenAt ? person : last)), 1);
    for (const person of quiet) goes(person, at);
  };
  let countedAt = 0;
  const countUnsaid = () => {
    if (!countedAt) return;
    const lacking = [...unsaidOf(view.scene, SCENE_FIELDS).map(field => unsaidKey('', field.id)), ...unsaidOf(view.player, PLAYER_FIELDS).map(field => unsaidKey('{{user}}', field.id)),
      ...view.cast.filter(person => person.present).flatMap(person => unsaidOf(person, NPC_FIELDS).map(field => unsaidKey(person.name, field.id))), ...view.items.filter(undescribed).map(item => unsaidKey(item.name, 'about'))];
    view.unsaid = new Map(lacking.map(key => [key, (view.unsaid?.get(key) ?? 0) + 1]));
    countedAt = 0;
  };
  // Old names a reply still uses after it gave the new one.
  const book = nameBook();
  const blocksBefore = index => { while (nextGroup < groups.length && groups[nextGroup].index < index) { const group = groups[nextGroup++]; applyCardGroup(view, group, { skipPart, isPlayer, room, running, dated: groups.some(other => other.feeds === 'date' && other.index === group.index) }); } };
  for (const reply of list) {
    if (turn && reply?.index + 1 !== turn.at) endTurn();
    if (countedAt && reply?.index + 1 !== countedAt) countUnsaid();
    if (reply && Number.isSafeInteger(reply.index)) blocksBefore(reply.index);
    if (!reply || skip.has(reply.key) || !Array.isArray(reply.ops) || !Number.isSafeInteger(reply.index) || reply.index < 0) continue;
    // shown: only the header the reader sees, of a reply without an update. It says nothing about
    // the people, and is older than what the author saved since.
    if (reply.shown && reply.index < madeAt) continue;
    book.open(reply.index);
    if (!reply.shown) countedAt = reply.index + 1;
    const at = reply.index + 1, part = reply.part === 'inventory' ? 'inventory' : reply.part === 'world' ? 'world' : null;
    const replacement = reply.index === replacedAt;
    // Whether this reply gives a new date, wherever its Date line stands.
    const dates = givenDates(reply.ops).map(date => carryDate(view.scene.date, date)), daysOn = !dates.length && reply.ops.some(op => op?.op === 'days'), newDay = daysOn || dates.some(date => !sameDate(date, view.scene.date));
    let world = false, inventory = false;
    if (part === 'world' && !reply.shown) { turn ??= { at, from: view.scene.location, replies: [], listed: false }; turn.replies.push(reply); }
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) { if (part === 'inventory') view.droppedInventory += reply.dropped; else view.droppedWorld += reply.dropped; }
    if (reply.over > 0) event(`${part}-long`, at, reply.over);
    // The same inventory block twice in one reply counts once.
    if (part === 'inventory') { const same = `${reply.index}|${JSON.stringify(reply.ops)}`; if (repeated.has(same)) continue; repeated.add(same); }
    if (reply.index !== listedAt) { listed = [...view.threads]; listedAt = reply.index; had = view.items.length > 0; }
    // What a reply settles makes room for what it opens, whichever it wrote first.
    for (const raw of [...reply.ops.filter(op => op?.op === 'thread-'), ...reply.ops.filter(op => op?.op !== 'thread-')]) {
      if (!raw || typeof raw.op !== 'string') continue;
      if (raw.op !== 'set' && raw.who && !isPlayer(raw.who)) { drop('inventory'); continue; }
      let op = raw.op === 'offscreen' || raw.op === 'forget' ? goer(raw) : /^item/.test(raw.op) ? asMoney(withBracket(view.items, raw)) : raw;
      if (replacement && part !== 'world' && RELATIVE.has(op.op)) { event('replaced', at); continue; }
      // "20 minutes later" counts from the clock as it stood.
      if (op.op === 'minutes') {
        const base = clockMinutes(view.scene.clock);
        if (replacement || base === null || !Number.isSafeInteger(op.minutes)) continue;
        op = { op: 'scene', field: 'clock', value: formatClock(base + op.minutes), later: Math.floor((base + op.minutes) / 1440) };
      }
      if (op.op === 'scene' && SCENE_FIELDS.some(field => field.id === op.field)) {
        if (skipPart.has(SCENE_PART[op.field])) continue;
        if (op.same && view.scene[op.field]) continue;
        // A header that only counts the days ("Day 12") says nothing against a full date.
        if (op.seen && op.field === 'date' && !dateParts(op.value).month && dateParts(view.scene.date).month && dateParts(op.value).count) continue;
        // "Quarter to ten" is the next one after the time on record.
        if (op.either) { const base = clockMinutes(view.scene.clock), one = clockMinutes(op.value); if (base !== null && !newDay) op = { ...op, value: formatClock([one, one + 720].find(time => time % 1440 >= base) ?? one) }; }
        if (op.field === 'clock' && op.later !== undefined) {
          if (view.scene.clock === op.value && !op.later) continue;
          view.scene.clock = op.value; view.clockIndex = reply.index; world = true;
          if (op.later && !dates.length && !daysOn && view.scene.date) view.scene.date = rollDate(view.scene.date, op.later);
          continue;
        }
        if (op.field === 'clock') {
          // "Evening" while the clock already shows 19:40 leaves it running.
          if (op.part && withinPart(clockMinutes(view.scene.clock), op.part)) continue;
          const step = clockStep(view, op.value, reply.index, { running: clockSet, newDay: newDay || op.nextDay === true });
          if (step === 'keep') continue;
          // From the evening to the small hours is the next day, also when the old date was written again.
          const overnight = step === 'roll' && !newDay && clockMinutes(view.scene.clock) >= 1080 && clockMinutes(op.value) < 360;
          if ((step === 'roll' || op.nextDay) && (!dates.length || overnight) && !daysOn) { view.scene.date = rollDate(view.scene.date, 1); world = true; }
          view.clockIndex = reply.index;
        }
        // "Hall → Kitchen" after the hall is the kitchen.
        const way = op.field === 'location' ? op.value.split(/\s*(?:→|➔|➜|[-=]+>)\s*/).filter(Boolean) : [];
        const value = op.field === 'date' ? clip(keepWeek(view.scene.date, carryDate(view.scene.date, op.value)), SIZE.date) : way.length === 2 && samePlace(way[0], view.scene.location) ? way[1] : op.value;
        if (view.scene[op.field] !== value) { view.scene[op.field] = value; world = true; }
      } else if (op.op === 'days') {
        if (!daysOn || skipPart.has('date') || !view.scene.date || !Number.isSafeInteger(op.days)) continue;
        const next = moveDate(view.scene.date, op);
        if (next !== view.scene.date) { view.scene.date = next; world = true; }
      } else if ((op.op === 'thread+' || op.op === 'thread-') && skipPart.has('threads')) {
        continue;
      } else if (op.op === 'thread+') {
        if (findThread(view.threads, op.text) >= 0) continue;
        const renewed = op.number ? view.threads.indexOf(listed[op.number - 1]) : -1;
        if (renewed >= 0) { view.threads[renewed] = op.text; world = true; continue; }
        if (view.threads.length >= WORLD_LIMITS.threads) { event('threads-full', at); continue; }
        view.threads.push(op.text); world = true;
      } else if (op.op === 'thread-') {
        // Its words say which one it is, then its number in the list the reply was given.
        if (op.all) { const open = view.threads.filter(text => !listed.includes(text)); if (open.length !== view.threads.length) { view.threads.splice(0, view.threads.length, ...open); world = true; } continue; }
        let byWords = op.text ? findThread(view.threads, op.text) : -1;
        // "The storm" is enough to close "The storm is coming" when no other thread speaks of one.
        if (byWords < 0 && op.text && !op.number) { const said = words(op.text).filter(word => !/^(?:the|a|an|of|to|in|on|is|was|and)$/.test(word)), like = said.length ? view.threads.filter(text => { const own = words(text); return said.every(word => own.includes(word)); }) : []; if (like.length === 1) byWords = view.threads.indexOf(like[0]); }
        const index = byWords >= 0 || !op.number ? byWords : view.threads.indexOf(listed[op.number - 1]);
        if (index >= 0) { view.threads.splice(index, 1); world = true; }
      } else if (op.op === 'named') {
        if (skipPart.has('cast') || isPlayer(op.name)) continue;
        // "Субару.Name: Subaru" is the player, taken for somebody else.
        if (isPlayer(op.to)) { const self = otherAlphabet(op.name) ? view.cast.findIndex(person => fold(person.name) === fold(op.name)) : -1; if (self >= 0) { view.cast.splice(self, 1); world = true; } continue; }
        book.add(op.name, op.to);
        const person = findPerson(view.cast, op.name), other = underName(view.cast, op.to, person);
        if (!person) continue;
        // Somebody already here under the name is the same person: what was said last holds.
        if (other) {
          const [newer, older] = (other.updatedAt || other.addedAt || 0) >= (person.updatedAt || person.addedAt || 0) ? [other, person] : [person, other];
          for (const field of NPC_IDS) if (!newer[field] && older[field]) newer[field] = older[field];
          newer.name = clip(op.to, WORLD_LIMITS.name); newer.present ||= older.present; if (newer.present) { delete newer.awayAt; newer.note = ''; }
          view.cast.splice(view.cast.indexOf(older), 1);
        } else person.name = clip(op.to, WORLD_LIMITS.name);
        world = true;
      } else if (op.op === 'set') {
        if (skipPart.has(DETAIL_PART[op.field])) continue;
        for (const name of together(op.who, at) ?? eachName(op.who)) {
          if (isPlayer(name)) {
            if (skipPart.has('player')) continue;
            if (!PLAYER_IDS.has(op.field)) { drop('world'); continue; }
            if (op.same && view.player[op.field]) continue;
            const value = grown(view.player, op);
            if (view.player[op.field] !== value) { view.player[op.field] = value; view.player.updatedAt = at; world = true; }
            continue;
          }
          if (skipPart.has('cast')) continue;
          if (!NPC_IDS.has(op.field)) { drop('world'); continue; }
          const who = findPerson(view.cast, name) ? name : book.of(name);
          let person = findPerson(view.cast, who);
          if (!person) {
            if (!room(at)) continue;
            person = { ...emptyPerson(who), addedAt: at };
            view.cast.push(person);
          }
          if (!op.same || !person[op.field]) person[op.field] = grown(person, op);
          person.present = true; person.note = ''; delete person.awayAt; delete person.place; person.updatedAt = at; world = true;
        }
      } else if (op.op === 'come') {
        if (skipPart.has('cast') || isPlayer(op.name)) continue;
        let person = recorded(op.name);
        if (!person) {
          if (!room(at)) continue;
          person = { ...emptyPerson(op.name), addedAt: at };
          view.cast.push(person);
        }
        if (!person.present || person.addedAt === at) world = true;
        person.present = true; person.note = ''; delete person.awayAt; delete person.place; person.updatedAt = at;
      } else if (op.op === 'here' || op.op === 'whole') {
        // Everybody the reply lists is here, and anyone else has gone.
        if (skipPart.has('cast')) continue;
        const here = op.op === 'whole' ? new Set(view.cast.filter(person => person.updatedAt === at)) : new Set();
        for (const name of op.names ?? []) {
          if (isPlayer(name)) continue;
          let person = recorded(name);
          if (!person) {
            if (!room(at)) continue;
            person = { ...emptyPerson(name), addedAt: at };
            view.cast.push(person); world = true;
          }
          if (!person.present) { person.present = true; person.note = ''; delete person.awayAt; delete person.place; world = true; }
          here.add(person);
        }
        for (const person of view.cast.filter(person => person.present && !here.has(person))) { goes(person, at); world = true; }
        if (turn) turn.listed = true;
      } else if (op.op === 'offscreen') {
        if (skipPart.has('cast')) continue;
        for (const name of together(op.name, at, true) ?? eachName(op.name, true)) {
          // Only someone already in the World State can step away; nobody new comes in this way.
          const person = isPlayer(name) ? null : recorded(name);
          if (!person) continue;
          // With Stepped away switched off, leaving the scene leaves the World State.
          if (skipPart.has('offscreen')) { view.cast.splice(view.cast.indexOf(person), 1); world = true; continue; }
          // "Rem in the kitchen" says where after the name.
          const where = op.name.toLowerCase().startsWith(`${name.toLowerCase()} `) ? op.name.slice(name.length).trim() : '';
          if (person.place && op.note && !samePlace(op.note, person.place)) delete person.place;
          person.present = false; person.note = op.note || clip(where, 160) || person.note; person.awayAt = at; person.updatedAt = at; world = true;
        }
      } else if (op.op === 'forget') {
        if (skipPart.has('cast')) continue;
        // "Left: Everyone" is everyone this reply says nothing else about.
        const gone = together(op.name, at, true) ?? eachName(op.name, true);
        for (const name of gone) {
          const person = isPlayer(name) ? null : recorded(name);
          if (person) { view.cast.splice(view.cast.indexOf(person), 1); world = true; }
        }
      } else if (op.op === 'item+' || op.op === 'item') {
        let item = findItem(view.items, op.name, op.op === 'item' && !/[+-]\s*\d{1,3}$/.test(op.name));
        // "Rope +1" is one more of the listed rope; "Sword +1" keeps its name.
        const more = item ? null : /^(.+?)\s*([+-])\s*(\d{1,3})$/.exec(op.name), base = more && op.qty === null ? findItem(view.items, more[1], false) : null;
        if (base) { item = base; op = { ...op, op: 'item', qty: Math.max(0, base.qty + Number(`${more[2]}${more[3]}`)) }; }
        if (!item && op.op === 'item+' && /^(?:Another|One more|Extra)\s/.test(op.name) && (item = findItem(view.items, op.name.replace(/^\w+(?: more)?\s+/, ''), false))) op = { ...op, name: item.name };
        // A line that only describes something is about a listed item, whatever it calls it; it gives nobody a new one.
        if (!item && op.op === 'item' && op.about && op.qty === null && !op.note && had) {
          const last = words(op.name).map(singular).at(-1) ?? '', alike = last.length < 4 ? [] : view.items.filter(other => { const own = words(other.name).map(singular).at(-1) ?? ''; return own.length > 3 && (own.endsWith(last) || last.endsWith(own)); });
          if (alike.length !== 1) { drop('inventory'); continue; }
          item = alike[0];
        }
        if (item) {
          // "Item:" sets how many, or only the note when no number is given.
          const qty = op.op === 'item' ? (op.qty === null ? item.qty : Math.max(0, op.qty)) : Math.min(WORLD_LIMITS.qty, item.qty + (op.qty ?? 1));
          // Hearing that it is cracked does not say it left the backpack.
          const like = conditionOf(op.note), place = placeOf(op.note), stays = !op.note || (like && !place);
          const from = item.qty, moved = !stays && place.toLowerCase() !== placeOf(item.note).toLowerCase();
          const next = !op.note ? item.note : stays && placeOf(item.note) ? `${placeOf(item.note)}, ${like}` : op.note;
          const altered = moved || like.toLowerCase() !== conditionOf(item.note).toLowerCase() && !!like;
          // What it looks like or does, said for the first time or anew.
          const told = !!op.about && op.about !== item.about;
          if (told) { item.about = op.about; inventory = true; }
          if (qty === from && !altered) continue;
          item.qty = qty;
          if (altered) item.note = clip(next, WORLD_LIMITS.note);
          if (op.why && qty > from) item.why = clip(op.why, WORLD_LIMITS.why);
          recordChange(view.log, { at, kind: 'item', name: item.name, from, to: qty, why: op.why, where: moved && qty === from ? placeOf(op.note) || op.note : '' });
          if (item.qty <= 0) view.items.splice(view.items.indexOf(item), 1);
          inventory = true;
        } else if ((op.qty ?? 1) > 0) {
          if (view.items.length >= WORLD_LIMITS.items) { event('items-full', at); continue; }
          const added = { name: op.name, qty: Math.max(1, Math.min(WORLD_LIMITS.qty, op.qty ?? 1)), note: op.note || '', ...(op.about ? { about: op.about } : {}), ...(op.why ? { why: clip(op.why, WORLD_LIMITS.why) } : {}), addedAt: at };
          view.items.push(added); inventory = true;
          recordChange(view.log, { at, kind: 'item', name: added.name, from: 0, to: added.qty, why: op.why });
        }
      } else if (op.op === 'item-') {
        const several = !findItem(view.items, op.name) && op.each?.every(entry => findItem(view.items, entry.name));
        for (const lost of several ? op.each : [op]) {
          const item = findItem(view.items, lost.name);
          if (!item) { event('item-unknown', at, op.name); continue; }
          // Without a number, "Arrows" are all of them and "Apple" is one.
          const from = item.qty, gone = lost.all ? from : lost.qty ?? (singular(words(lost.name).at(-1) ?? '') !== (words(lost.name).at(-1) ?? '') ? from : 1);
          if (!gone) continue;
          item.qty = from - gone;
          recordChange(view.log, { at, kind: 'item', name: item.name, from, to: Math.max(0, item.qty), why: op.why });
          if (item.qty <= 0) view.items.splice(view.items.indexOf(item), 1);
          inventory = true;
        }
      } else if (op.op === 'broke') {
        for (const entry of view.wealth) if (entry.amount) { recordChange(view.log, { at, kind: 'money', name: entry.currency, from: entry.amount, to: 0, why: op.why }); entry.amount = 0; inventory = true; }
      } else if (op.op === 'wealth' || op.op === 'wealth+' || op.op === 'wealth-') {
        if (!Number.isFinite(op.amount)) continue;
        // "Wealth: Mira 30" is someone else's money, not a currency: a person's name, or a word of one,
        // or a capitalised name before the amount that the player does not already carry or use.
        const said = fold(op.currency);
        const familiar = view.wealth.some(item => kinCurrency(item.currency, op.currency)) || storyCurrencies.some(item => kinCurrency(item, op.currency));
        const partOfName = !familiar && !KNOWN_MONEY.test(op.currency) && view.cast.some(person => words(person.name).includes(said));
        const someone = isPlayer(op.currency) || view.cast.some(person => fold(person.name) === said) || partOfName;
        if (someone || (op.maybePerson && !familiar)) { drop('inventory'); continue; }
        const currency = findCurrency(view.wealth, storyCurrencies, op.currency, op.apart);
        let entry = view.wealth.find(item => item.currency === currency);
        if (!entry) {
          if (op.op === 'wealth-') continue;
          if (view.wealth.length >= WORLD_LIMITS.currencies) { event('wealth-full', at); continue; }
          entry = { currency, amount: 0 };
          view.wealth.push(entry);
        }
        const amount = Math.abs(op.amount);
        const next = money(op.op === 'wealth' ? op.amount : op.op === 'wealth+' ? entry.amount + amount : entry.amount - amount);
        if (next !== entry.amount) { recordChange(view.log, { at, kind: 'money', name: entry.currency, from: entry.amount, to: next, why: op.why }); entry.amount = next; inventory = true; }
      }
    }
    if (world) view.lastWorld = at;
    if (inventory) view.lastInventory = at;
    if (world || inventory) view.lastUpdate = at;
  }
  endTurn();
  countUnsaid();
  blocksBefore(Infinity);
  if (partWay) return view;
  // While Stepped away is switched off, nobody is dropped: they are only not shown.
  if (!skipPart.has('offscreen')) view.cast = stillAround(view.cast, latest);
  // Saved people no longer say which reply spoke of them last, so in a full scene the replies do.
  if (view.cast.filter(person => person.present).length > PROMPT.present) {
    view.active = new Map();
    for (const reply of list) if (reply?.part === 'world' && Array.isArray(reply.ops)) for (let op of reply.ops) {
      for (const name of op?.op === 'set' ? eachName(op.who) : []) {
        const person = recorded(name);
        if (person) view.active.set(person.name, reply.index + 1);
      }
    }
  }
  view.dropped = view.droppedWorld + view.droppedInventory;
  view.events = view.events.slice(-20);
  return view;
}

// Every story currency, then any other currency the player carries.
export function wealthRows(view, currencies = []) {
  const rows = [], seen = new Set(), listed = (Array.isArray(currencies) ? currencies : []).filter(name => typeof name === 'string');
  // A currency listed as "srebrnik" is the "srebrniki" the player carries.
  const close = name => view.wealth.find(item => kinCurrency(item.currency, name) && !listed.some(other => sameCurrency(other, item.currency)));
  for (const name of listed) {
    if (!name.trim() || seen.has(fold(name))) continue;
    seen.add(fold(name));
    const entry = view.wealth.find(item => sameCurrency(item.currency, name)) ?? close(name);
    if (entry) seen.add(fold(entry.currency));
    rows.push({ currency: entry?.currency || name, amount: entry?.amount ?? 0, story: true });
  }
  for (const entry of view.wealth) if (!seen.has(fold(entry.currency))) { seen.add(fold(entry.currency)); rows.push({ ...entry, story: false }); }
  return rows;
}
export const formatAmount = amount => Number.isInteger(amount) ? amount.toLocaleString('en-US') : amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ----------------------------------------------------------------- prompt --
const PROMPT = Object.freeze({ present: 10, items: 60, unsaid: 6, undescribed: 5 });
const line = (key, value) => `${key}: ${value}`;
const itemText = item => item.name + (item.qty > 1 ? ` x${item.qty}` : '') + (item.note ? ` (${clip([placeOf(item.note), conditionOf(item.note)].filter(Boolean).join(', ') || squash(item.note), 60)})` : '');
const listText = items => items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items.join('');

// The people in the scene the prompt tells of: with more than it has room for, those a reply said
// something about last, in the order they came.
function recentlyActive(view) {
  const here = view.cast.filter(person => person.present), last = person => Math.max(person.updatedAt || 0, person.addedAt || 0, view.active?.get(person.name) ?? 0);
  if (here.length <= PROMPT.present) return here;
  const kept = new Set(here.map((person, order) => ({ person, order, at: last(person) })).sort((a, b) => b.at - a.at || b.order - a.order).slice(0, PROMPT.present).map(item => item.person));
  return here.filter(person => kept.has(person));
}

// What the story model receives each reply while tracking is on. `off` lists
// the parts switched off; `card` the lines of the character's own status
// block. `clockRunning` says whether the clock is already running. `body` and `quests`: those systems are
// on, so injuries and quests are theirs to keep.
export function worldPrompt(view, { user = '', world = true, inventory = true, off = [], card = [], cardTitle = '', clockRunning = true, clockRuns = true, known = [], body = false, quests = false, byHand = false } = {}) {
  if (!world && !inventory) return '';
  const name = squash(user) || '{{user}}';
  const skip = offSet(off);
  const status = normalizeCard(card);
  // A part the status block feeds is written there, never in the update block.
  // A line the character leaves out feeds nothing: the update block asks for that part again.
  const fed = new Set(status.filter(item => item.feeds && item.show).flatMap(item => item.feeds === 'time' ? ['date', 'clock'] : [FEED_PART[item.feeds]]));
  const on = id => !skip.has(id);
  const ask = id => on(id) && !fed.has(id);
  const parts = [];
  parts.push(`World state tracking: this keeps ${world ? 'the scene and the people in it' : ''}${world && inventory ? ', and ' : ''}${inventory ? `${name}’s belongings and money` : ''} between replies. It is a continuity record: keep the story consistent with it, and where it disagrees with what the chat has shown, the chat is right and this reply’s update corrects the record.${byHand ? ` It was saved after the chat’s last reply, so what it says now is right, also against older messages.` : ''}`);
  const playerFields = PLAYER_FIELDS.filter(field => on(DETAIL_PART[field.id]));
  const npcFields = NPC_FIELDS.filter(field => on(DETAIL_PART[field.id]));
  const lines = [];
  if (world) {
    for (const field of SCENE_FIELDS) if (on(SCENE_PART[field.id]) && view.scene[field.id]) lines.push(line(field.line, field.id === 'date' ? datedInFull(view.scene.date) : view.scene[field.id]));
    if (on('player')) for (const field of playerFields) if (view.player[field.id]) lines.push(line(`${name}.${field.line}`, view.player[field.id]));
    if (on('cast')) {
      for (const person of recentlyActive(view)) {
        const known = npcFields.filter(field => person[field.id]);
        if (!known.length) lines.push(line('In the scene', person.name));
        for (const field of known) lines.push(line(`${person.name}.${field.line}`, person[field.id]));
      }
      const told = new Set(recentlyActive(view)), others = view.cast.filter(person => person.present && !told.has(person));
      if (others.length) lines.push(line('Also in the scene', listText(others.map(person => person.name))));
    }
    if (on('cast') && on('offscreen')) {
      const away = view.cast.filter(item => !item.present).sort((a, b) => (b.awayAt || 0) - (a.awayAt || 0)).slice(0, OFFSCREEN_LIMIT);
      for (const person of away) lines.push(line('Offscreen', `${person.name} = ${person.note || 'stepped away'}`));
    }
    if (on('threads')) view.threads.forEach((thread, index) => lines.push(line(`Thread #${index + 1}`, thread)));
    parts.push('<Current_World_State>\n' + (lines.length ? lines.join('\n') : 'Nothing is recorded yet.') + '\n</Current_World_State>');
    if (status.length) {
      const shown = status.filter(item => item.show).map(item => item.path ? `${item.label} (the → line)` : item.label);
      const hidden = status.filter(item => !item.show).map(item => item.path ? `${item.label} (the → line)` : item.label);
      const title = squash(cardTitle).slice(0, CARD_LIMITS.title);
      parts.push(`This character has their own status block${title ? `, “${title}”` : ''}, written in the visible reply as the character card asks. ` +
        (shown.length ? `It shows these lines, in this order: ${listText(shown)}. ` : '') +
        (hidden.length ? `Leave ${hidden.length === 1 ? 'this line' : 'these lines'} out of it: ${listText(hidden)}. ` : '') +
        'Never repeat its lines in the hidden update block, and never write a second status block.');
    }
  }
  // Until anything was recorded, a reply is asked for everything the player already has.
  const first = inventory && view.inventoryStarted === false;
  if (inventory) {
    const money = view.wealth.filter(item => item.amount > 0).map(item => `${formatAmount(item.amount)} ${item.currency}`);
    const items = view.items.slice(0, PROMPT.items).map(itemText);
    parts.push('<Current_Inventory>\n' + (first ? 'Nothing is recorded yet.' : line('Wealth', money.join(', ') || 'no money carried') + '\n' + line('Items', items.join('; ') || 'nothing')) + '\n</Current_Inventory>');
  }
  // With nothing recorded yet, the reply's block is the preset's bootstrap
  // form, <World_State>; afterwards it is a <World_Update> of changes only.
  // With Location switched off, the first thing recorded ends the first fill.
  const empty = world && (on('location') ? !view.scene.location && !view.cast.length && !Object.values(view.player).some(value => typeof value === 'string' && value) : !lines.length);
  const tag = empty ? 'World_State' : 'World_Update';
  // The pop-up shows the day with its weekday, the month and the year: a date is asked for until it
  // holds them all.
  const date = dateParts(view.scene.date), threeParts = !!(date.day && date.month && date.year), fullDate = threeParts && !!weekdayOf(view.scene.date);
  // When it is, asked for in every reply: what is only asked for when it changes stays wrong once it is.
  const everyTime = ['date', 'season', ...(clockRuns ? [] : ['clock'])].filter(ask).map(id => SCENE_FIELDS.find(field => field.id === id).line);
  const block = [], goal = quests ? 'question or tension' : 'goal';
  if (world) {
    block.push(`<${tag}>`);
    if (ask('date')) block.push('Date: the full date with weekday, day, month and year');
    if (ask('season')) block.push('Season: the season');
    if (ask('clock')) block.push(`Clock: the ${clockRuns && !(empty && !view.scene.clock) ? 'new ' : ''}time as HH:MM on a 24-hour clock`);
    if (ask('location')) block.push(`Loc: ${empty ? 'where the scene is' : 'the new place'}, from the room out, with what kind of building it is, such as kitchen, ground floor, Red Lion inn, Old Town`);
    if (ask('weather')) block.push(`Wx: the ${empty ? '' : 'new '}weather`);
    if (ask('atmosphere')) block.push(`Atmosphere: the scene’s ${empty ? '' : 'new '}mood`);
    if (ask('pace')) block.push(`Scene phase: ${SCENE_PACES.slice(0, -1).join(', ')} or ${SCENE_PACES.at(-1)}`);
    if (ask('arc')) block.push(`Arc: ${ARC_PHASES.slice(0, -1).join(', ')} or ${ARC_PHASES.at(-1)}`);
    if (on('player')) {
      for (const field of playerFields) if (field.id !== 'condition' || ask('condition')) block.push(`${name}.${field.line}: ${ASKS[field.id === 'condition' && body ? 'passing' : field.id]}`);
    }
    if (on('cast')) {
      for (const field of npcFields) block.push(`Name.${field.line}: ${field.id === 'opinion' ? `how they see ${name} now and why, in a few words` : block.some(said => said === `${name}.${field.line}: ${ASKS[field.id]}`) ? ALIKE : ASKS[field.id]}`);
      // Nobody recorded yet can step away or leave, and no thread can be settled.
      if (on('offscreen') && !empty) block.push('Offscreen: Name = where they went, back soon');
      if (!empty) block.push('Left: Name');
    }
    if (on('threads') && empty && !view.threads.length) block.push(`Thread+: an open ${goal}`);
    else if (on('threads')) block.push(`Thread+: a new open ${goal}`, `Thread-: #number of a ${quests ? 'thread' : 'goal'} that is settled or no longer matters`);
    block.push(`</${tag}>`);
  }
  if (first) block.push('<Inventory_Update>', `Item+: item name xN (where it is kept) | About: ${ASKS.about} | Why: how they got it`, 'Wealth: how much of each currency, such as 12 silver', '</Inventory_Update>');
  else if (inventory) block.push('<Inventory_Update>', `Item+: item name xN (where it is kept) | About: ${ASKS.about} | Why: how they got it`, 'Item-: item name xN | Why: where it went', 'Item: item name (the new place it is kept) | About: its new description', `Wealth: the new total of a currency that changed, such as 12 silver${view.wealth.some(item => item.amount > 0) ? ', with its name spelled exactly as listed' : ''} | Why: what it was for`, '</Inventory_Update>');
  const rules = [];
  if (world) {
    if (on('cast') && npcFields.length) rules.push(`Name is anyone in the scene but ${name}. ${empty ? 'Everyone present gets' : 'Whoever enters the scene, or comes back to it, gets'} every Name line in this reply.`);
    const checked = ['position', 'condition', 'mood', 'agenda'].filter(id => on(DETAIL_PART[id])).map(id => FIELD[id].line);
    if (!empty && on('cast') && checked.length) rules.push(`Every reply, check the ${listText(checked)} of everyone in the scene, which shift often, and rewrite each line that no longer fits.`);
    if (on('outfit') && (on('player') || on('cast'))) rules.push('Take an Outfit from the character card, the lore and the story; where they say nothing, choose what fits the setting and keep to it.');
    if (ask('clock')) rules.push(clockRuns
      ? `The clock runs on its own in real time between replies. Write Clock only when this reply moves time on by more than a few minutes, such as travel, a long talk, a time skip or sleep.${clockRunning ? '' : ' The clock is not running yet, so write Clock in this reply.'}`
      : empty && !view.scene.clock ? '' : `The clock does not run on its own: Clock moves on by the time this reply takes${ask('date') ? ', and after midnight or a night’s sleep Date is the next day' : ''}.`);
    if (everyTime.length) rules.push(`${listText(everyTime)} ${everyTime.length > 1 ? 'go' : 'goes'} into every block, changed or not, as the story stands when this reply ends. The roleplay decides ${everyTime.length > 1 ? 'them' : 'it'}, not the record: when the chat, ${name}’s newest message or the visible reply says another day, month, year, season or time than the one recorded, write what the roleplay says.`);
    if (ask('date')) {
      rules.push('Date is the full date in the story’s own calendar: the weekday, the day, the month and the year, such as Monday, 1 May, Year 417. Take it from the story, the character card and the lorebook; choose only what they leave open, to fit the setting, and keep counting from it.' +
        (!view.scene.date ? (empty ? '' : ' No date is recorded yet: write Date in full in this reply.') :
          (fullDate ? '' : ` The date recorded now, “${view.scene.date}”, is missing its ${[threeParts && 'weekday', !date.day && 'day', !date.month && 'month', !date.year && 'year'].filter(Boolean).join(' and ')}: write Date in full in this reply.`)));
    }
    if (ask('season')) rules.push('Season is the time of year in the story’s own calendar and turns with its months; one day’s weather never changes it.');
    if (ask('pace') || ask('arc')) rules.push(`${ask('pace') ? 'Scene phase is where this scene stands' : ''}${ask('pace') && ask('arc') ? '; ' : ''}${ask('arc') ? `${ask('pace') ? 'Arc' : 'Arc is'} where the larger story stands` : ''}.${(ask('pace') && !view.scene.pace) || (ask('arc') && !view.scene.arc) ? '' : ` Write ${ask('pace') && ask('arc') ? 'them' : 'it'} only when that shifts.`}`);
    if (on('threads') && quests) rules.push('A thread is an open question or tension; quests and tasks belong to the quest journal.');
    if (on('threads') && view.threads.length >= WORLD_LIMITS.threads) rules.push(`All ${WORLD_LIMITS.threads} open threads are taken: close the ones that are settled or no longer matter, or a new one has no place.`);
    if (on('hands') && (on('player') || on('cast'))) rules.push('Hands is only what is held in the hands right now: at most one thing per hand, or Empty. Never list pockets, bags, belts, packs or anything stowed or worn.');
    rules.push(`Never record what anyone else owns or carries${on('hands') && on('cast') ? ' beyond their hands' : ''}: other characters’ belongings stay unknown until the story shows them to ${name}.`);
    if (on('cast') && on('opinion')) rules.push('Opinion rests on what that character has seen and heard.');
    // known: people other trackers keep, such as somebody from Bonds who is elsewhere now.
    if (on('cast')) rules.push(namingRule([...view.cast.map(person => person.name), ...known], name));
    if (on('cast')) rules.push(empty ? 'A field line brings that person into the scene.' : on('offscreen')
      ? `A field line brings that person into the scene. Offscreen is only for someone who steps away for a short while and will be back soon, such as to fetch something or use the bathroom, and only for someone already recorded; keep at most ${OFFSCREEN_LIMIT}. Someone who leaves for a long time, or with no return in sight, such as on a long journey, is not off screen: write Left: Name, and they leave the World State until the story brings them back.`
      : 'A field line brings that person into the scene. When someone leaves the scene, write Left: Name, and they leave the World State until the story brings them back.');
    const stayed = on('cast') ? `, a new Position for ${name} and everyone who came along, and ${on('offscreen') ? 'Offscreen or Left' : 'Left'} for whoever stayed behind` : ` and a new Position for ${name}`;
    if (!empty && on('location') && on('position') && (on('player') || on('cast'))) rules.push(`When the scene moves to another room or place, write its Loc${stayed}.`);
  }
  if (inventory) rules.push(
    `The inventory is ${name}’s alone: every item ${name} owns and has on them, with how many, and what they left in a safe place of their own, with that place. Wealth is only the money ${name} physically carries right now; money in a bank, a house or a chest does not count.`,
    first ? `Nothing is recorded in it yet, so in this reply write everything ${name} already has: what the persona, the character card, the lore and the story so far put in their pockets, bags and hands, one Item+ line each, and their money as Wealth. If ${name} truly has nothing, write only Items: nothing.`
      : `Every reply, check: did ${name} pick up, buy, find, make or receive something to keep, use up, eat, sell, give away, lose or put away something listed, or did money change hands? A gift, a quest reward and the price of a purchase count. Write one line for each, with a listed item named exactly as listed and how many of it came or went.`,
    `Leave out the clothes ${name} is wearing, food and drink finished on the spot, and things only borrowed, used or carried for someone else in passing.`);
  // What the current state still lacks, or says in too few words, by name: people who came in
  // later, and everything recorded before this was asked for.
  const lacking = [];
  if (world && !empty) {
    const lacks = (who, record, fields, key = who) => { const missing = unsaidOf(record, fields).filter(field => asksNow(view, key, field.id)).map(field => field.line); if (missing.length && lacking.length < PROMPT.unsaid) lacking.push(`${who}: ${missing.join(', ')}`); };
    const bare = unsaidOf(view.scene, SCENE_FIELDS).filter(field => !['date', 'clock'].includes(field.id) && ask(SCENE_PART[field.id]) && asksNow(view, '', field.id)).map(field => field.line);
    if (bare.length) lacking.push(bare.join(', '));
    if (on('player')) lacks(name, view.player, playerFields, '{{user}}');
    if (on('cast')) for (const person of recentlyActive(view)) lacks(person.name, person, npcFields);
  }
  const plain = inventory && !first ? view.items.filter(item => undescribed(item) && asksNow(view, item.name, 'about')).slice(0, PROMPT.undescribed).map(item => item.name) : [];
  const closing = world && !empty && on('threads') ? view.threads.flatMap((text, index) => otherAlphabet(text) ? [`#${index + 1}`] : []) : [];
  const still = [
    lacking.length ? `Not recorded yet, too brief or not in English: write these in full in this reply, for whoever is still in the scene: ${lacking.join('; ')}.` : '',
    plain.length ? `Listed without a description, so also write Item: name | About: … for each in this reply’s <Inventory_Update>: ${plain.join('; ')}.` : '',
    closing.length ? `Not in English: close ${closing.join(', ')} with Thread- in this reply, and open the same again in English with Thread+.` : '',
  ].filter(Boolean).join(' ');
  // The preset's World State modes: a <World_Update> holds only what changed,
  // and when nothing did its whole body is exactly No changes. OOC replies
  // carry no HUD, so they carry no block either.
  const extra = !inventory ? '' : first ? ' <Inventory_Update> is the inventory’s first fill in this reply; later ones report only changes.' : ' Leave out <Inventory_Update> when the inventory did not change.';
  const when = !world
    ? `Updates: ${first ? 'write this hidden block in this roleplay reply, as the first fill,' : 'only when the inventory changed in this roleplay reply, write this hidden block'} ${BLOCK_PLACEMENT}. Write one change per line with its complete new value, and leave out every line that did not change:\n`
    : empty
      ? `Updates: nothing is recorded yet, so this roleplay reply’s hidden block is the first fill, in <World_State>: record the scene, ${name} and everyone present with what the story has shown, one line per field, ${BLOCK_PLACEMENT}.${extra} Later replies report only changes, in <World_Update>. An OOC reply has no block:\n`
      : `Updates: write this hidden block in every roleplay reply, ${BLOCK_PLACEMENT}. Write one change per line with its complete new value, and leave out every ${everyTime.length ? 'other ' : ''}line that did not change.${extra} ${everyTime.length ? `When nothing else changed, the World_Update holds only ${listText(everyTime)}.` : 'When nothing in the World_Update changed, its entire body is exactly No changes.'} An OOC reply has no block:\n`;
  return parts.join('\n') + '\n' + when +
    '<!--\n' + block.join('\n') + '\n-->\n' + rules.filter(Boolean).join(' ') + (empty ? '' : still ? ` ${still}` : ' Most replies need only a few lines.');
}
