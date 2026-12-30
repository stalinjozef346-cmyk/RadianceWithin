// Bonds: how each other character feels about the player, carried between
// story replies. The story reports a change and its reason in a hidden
// <Bonds_Update> block, and what happened decides how large it is. This model
// keeps it believable, by the same rule for every tracker:
// - each character starts at numbers of their own, which the story gives them
//   when they first deal with the player;
// - one reply moves a tracker by a few points at most, and about ten replies
//   together by a budget, so small moments cannot stack up scene after scene;
// - the higher a meter already is, the less a rise moves it;
// - a "major" turning point may go further, once in a long while;
// - a change without a reason does not count;
// - somebody met only in passing is set aside until the story comes back to them.
// Standing, where the player stands with them all in all, is one more tracker with a scale, titles
// and amounts of its own (standing.js). It follows the player's trackers and can be switched off.
// Pure: no DOM, no host. The workspace and the native prompt slot both use it.
import { BLOCK_PLACEMENT, locateHiddenBlocks, plainWidth, replyKey, takenIn } from './reply-blocks.js';
import { isPlayerName, presentNames, sameName } from './world-model.js';
import { JOINED, alsoOf, isAlso, namedBlocks, nameBook, nameLine, namesOf, namingRule, otherAlphabet, sameOne, underName } from './story-names.js';
export { sameOne };
// Whether a name means this person, by any name they go by here.
export const isCalled = (person, name) => namesOf(person).some(own => sameOne(own, name));
import { meaningFor, tellsPast } from './bond-trackers.js';
import { STANDING, STANDING_RULES, askedStanding, clampStanding, isTitle, standingChange, standingField, standingOf, standingShown, titleIndex, titleNumber, titleOf } from './standing.js';
import { isPlace } from './message-place.js';
import { remembered } from './remembered.js';
import { isNobody, numberAtEnd, plainRow, saysNoNews, signedStart } from './loose-lines.js';

export const BONDS_KEY = /^b[0-9a-f]{16}$/;
export const BONDS_ABSORBED_MAX = 20000;
export const BONDS_LIMITS = Object.freeze({ people: 40, log: 300, keep: 40, fields: 24, ops: 48, name: 80, field: 40, about: 120, reason: 160, text: 80, starts: 1200, was: 6, shown: 12, recent: 3 });
// For a 0-100 meter, up or down: the most one reply can move it, the most about ten replies can,
// and the most a turning point can, past that budget. A meter with another maximum scales them.
export const STEPS = Object.freeze({ reply: 5, budget: 12, major: 15 });
// Starting numbers reach at most this share of a meter.
export const START_CEILING = 0.8;
// Chat messages, so about ten story replies with the player's turns between them.
export const BONDS_WINDOW = 20;
export const MAJOR_COOLDOWN = 40;
const LIMIT_KINDS = ['cap', 'budget', 'top', 'cooldown', 'range', 'harm', 'unforgivable'];
// These counted for more than was asked, not for less.
const RAISED = new Set(['harm', 'unforgivable']);
export const isRaised = entry => RAISED.has(entry?.limit);

const squash = text => String(text ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim();
const clip = (text, size) => { const clean = squash(text); return clean.length > size ? clean.slice(0, size - 1).trimEnd() + '…' : clean; };
const fold = remembered(text => squash(text).toLowerCase().replace(/^(?:the|a|an)\s+/, ''));
const words = text => fold(text).split(/[^\p{L}\p{N}'-]+/u).filter(Boolean);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const round1 = number => Math.round(number * 10) / 10;
const finite = value => typeof value === 'number' && Number.isFinite(value);

// The trackers as counted: meters and numbers move by steps; text and list fields are set as
// written. base: what a chat from before 0.5.0 started everyone at, by label, so its numbers stay.
// was: the names a tracker had before, for chats that still tell of it by one of them.
export function bondFields(fields, base = null) {
  const result = [], seen = new Set(), starts = isRecord(base) ? Object.entries(base) : [], named = new Set((Array.isArray(fields) ? fields : []).map(field => fold(field?.label)));
  for (const field of Array.isArray(fields) ? fields : []) {
    if (!isRecord(field) || typeof field.label !== 'string' || !squash(field.label) || seen.has(fold(field.label))) continue;
    seen.add(fold(field.label));
    const type = ['meter', 'number', 'text', 'list'].includes(field.type) ? field.type : 'meter', about = clip(field.about, BONDS_LIMITS.about);
    const was = (Array.isArray(field.was) ? field.was : []).filter(label => typeof label === 'string' && squash(label) && !named.has(fold(label))).slice(-BONDS_LIMITS.was);
    const start = [field.label, ...was].map(name => starts.find(([label]) => fold(label) === fold(name))?.[1]).find(value => value !== undefined);
    result.push({ label: clip(field.label, BONDS_LIMITS.field), type, max: type === 'meter' ? Math.max(1, finite(field.max) ? field.max : 100) : null, ...(about ? { about } : {}), ...(was.length ? { was } : {}), ...(start === undefined ? {} : { start }) });
    if (result.length >= BONDS_LIMITS.fields) break;
  }
  return result;
}
// Trackers had one starting value for everybody before 0.5.0: those of saved fields, by label.
export function oldStarts(fields) {
  return normalizeBase(Object.fromEntries((Array.isArray(fields) ? fields : []).filter(field => isRecord(field) && typeof field.label === 'string' && squash(field.label) && Object.hasOwn(field, 'start')).map(field => [field.label, field.start])));
}
export function normalizeBase(value) {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).slice(0, BONDS_LIMITS.fields).map(([label, start]) => [clip(label, BONDS_LIMITS.field), typeof start === 'string' ? clip(start, BONDS_LIMITS.text) : start])
    .filter(([label, start]) => label && (finite(start) && Math.abs(start) <= 1e6 || typeof start === 'string' && start)));
}
const numeric = field => field.type === 'meter' || field.type === 'number' || field.type === 'standing';
// A number within the range of its tracker; a plain number has none.
const within = (field, value) => field.type === 'standing' ? clampStanding(value) : field.type === 'meter' ? Math.max(0, Math.min(field.max, value)) : value;
const findField = (fields, label) => fields.find(field => fold(field.label) === fold(label)) ?? fields.find(field => field.was?.some(was => fold(was) === fold(label)));
// The trackers of a chat, and those of them that show. Standing comes after the player's own, unless
// one of these has its name; switched off, it still counts what older replies said of it.
function chatFields(fields, stored) {
  const own = bondFields(fields, stored?.base), standing = stored?.standing;
  if (!standing || own.some(field => fold(field.label) === fold(STANDING))) return { tracked: own, shown: own, kept: false };
  // A tracker that once had that name has another now.
  const others = own.map(({ was, ...field }) => { const names = was?.filter(name => fold(name) !== fold(STANDING)); return names?.length ? { ...field, was: names } : field; });
  const tracked = [...others, standingField(standing)];
  return { tracked, shown: standing.on ? tracked : others, kept: !standing.on };
}
// The trackers of a chat as its pages show them, Standing among them while it is on.
export const shownFields = values => chatFields(isRecord(values) ? values['blockFields.bonds'] : [], { base: baseOf(values), standing: standingOf(values) }).shown;
// People as they show: without a Standing that is switched off, whose numbers are only kept.
export const shownPeople = view => view.kept ? dropBondFields(view.people, [STANDING]) : view.people;

// ---------------------------------------------------------------- stored --
function fail(strict, path, expected) { if (strict) throw new Error(`Invalid workspace value at ${path}: expected ${expected}.`); }
const LOG_KINDS = ['change', 'known', 'set', 'edit'];
// The budget reads the recent history, so the log keeps everything from the last
// turning-point window, plus the newest older changes, within a hard limit. The first impression
// stays: it says since when somebody is known.
export function trimLog(log) {
  if (log.length <= BONDS_LIMITS.keep) return log;
  const newest = Math.max(...log.map(entry => entry.at)), first = log[0].kind === 'known' ? 1 : 0;
  let older = log.filter(entry => entry.at <= newest - MAJOR_COOLDOWN).length - BONDS_LIMITS.keep;
  for (let i = first; older > 0 && i < log.length;) { if (log[i].at <= newest - MAJOR_COOLDOWN) { log.splice(i, 1); older--; } else i++; }
  // Over the hard limit, the oldest entries go first, but never a turning point the
  // cooldown still reads, and changes the budget reads only after everything else.
  const recentMajor = entry => entry.major && entry.at > newest - MAJOR_COOLDOWN;
  const inBudget = entry => entry.at > newest - BONDS_WINDOW;
  for (const keep of [entry => recentMajor(entry) || inBudget(entry), recentMajor]) {
    for (let i = first; log.length > BONDS_LIMITS.log && i < log.length;) { if (!keep(log[i])) log.splice(i, 1); else i++; }
  }
  return log;
}
function normalizeLog(value, path, strict) {
  if (!Array.isArray(value)) { if (value !== undefined) fail(strict, path, 'a list'); return []; }
  const result = [];
  if (value.length > BONDS_LIMITS.log) fail(strict, path, `a list of up to ${BONDS_LIMITS.log} changes`);
  for (const [index, entry] of value.slice(-BONDS_LIMITS.log).entries()) {
    const at = `${path}.${index}`;
    if (!isRecord(entry) || !isPlace(entry.at)) { fail(strict, at, 'a change with a reply number'); continue; }
    const kind = LOG_KINDS.includes(entry.kind) ? entry.kind : 'change';
    const item = { at: entry.at, kind, field: clip(typeof entry.field === 'string' ? entry.field : '', BONDS_LIMITS.field), reason: clip(typeof entry.reason === 'string' ? entry.reason : '', BONDS_LIMITS.reason) };
    for (const key of ['requested', 'applied', 'from', 'to']) if (finite(entry[key]) && Math.abs(entry[key]) <= 1e6) item[key] = round1(entry[key]);
    if (typeof entry.text === 'string' && entry.text.trim()) item.text = clip(entry.text, BONDS_LIMITS.starts);
    if (entry.major === true) item.major = true;
    if (entry.unforgivable === true) item.unforgivable = true;
    if (LIMIT_KINDS.includes(entry.limit)) item.limit = entry.limit;
    result.push(item);
  }
  return result;
}
export function normalizeBondPeople(value, { strict = false } = {}) {
  if (!Array.isArray(value)) { fail(strict, 'bonds.people', 'a list'); return []; }
  if (value.length > BONDS_LIMITS.people) fail(strict, 'bonds.people', `a list of up to ${BONDS_LIMITS.people} people`);
  const result = [];
  for (const [index, item] of value.slice(0, BONDS_LIMITS.people).entries()) {
    const path = `bonds.people.${index}`;
    if (!isRecord(item) || typeof item.name !== 'string' || !squash(item.name)) { fail(strict, `${path}.name`, 'a name'); continue; }
    const name = clip(item.name, BONDS_LIMITS.name);
    if (result.some(person => sameName(person.name, name))) { fail(strict, `${path}.name`, 'a name used once'); continue; }
    const values = {};
    if (isRecord(item.values)) {
      for (const [label, raw] of Object.entries(item.values).slice(0, BONDS_LIMITS.fields + 1)) {
        const key = clip(label, BONDS_LIMITS.field);
        if (!key) continue;
        if (finite(raw) && Math.abs(raw) <= 1e6) values[key] = round1(raw);
        else if (typeof raw === 'string') values[key] = clip(raw, BONDS_LIMITS.text);
        else fail(strict, `${path}.values.${key}`, 'a number or text');
      }
    } else if (item.values !== undefined) fail(strict, `${path}.values`, 'an object');
    const person = { name, values, log: normalizeLog(item.log, `${path}.log`, strict) }, also = alsoOf(item.also, name, BONDS_LIMITS.name);
    if (also.length) person.also = also;
    for (const key of ['addedAt', 'updatedAt']) if (isPlace(item[key]) && item[key] !== 0) person[key] = item[key];
    result.push(person);
  }
  return result;
}
// Whether a chat tracks Bonds: the block is in its stack, it has fields or Standing, and tracking is not paused.
export function bondsTracked(values) {
  if (!values || typeof values !== 'object' || values['bonds.tracking'] === false) return false;
  const order = Array.isArray(values['blockStack.order']) ? values['blockStack.order'] : [];
  return order.includes('bonds') && (standingOf(values).on || bondFields(values['blockFields.bonds']).length > 0);
}
export const storedBonds = values => ({ people: normalizeBondPeople(isRecord(values) ? values['bonds.people'] ?? [] : []), base: baseOf(values), standing: standingOf(values) });
export const baseOf = values => !isRecord(values) ? {} : isRecord(values['bonds.base']) ? normalizeBase(values['bonds.base']) : oldStarts(values['blockFields.bonds']);
// Where in the chat somebody last changed, also after a save, which keeps their history only.
export const changedAt = person => person.updatedAt || person.log?.at(-1)?.at || person.addedAt || -1e7;
// What is saved back: the people, without the "Reply N" badges of this view.
export function bondsValues(view) {
  return { 'bonds.people': view.people.map(person => ({ name: person.name, ...(person.also?.length ? { also: [...person.also] } : {}), values: { ...person.values }, log: trimLog(person.log.map(entry => ({ ...entry }))) })) };
}

// Everybody without what these trackers held.
export function dropBondFields(people, labels) {
  const gone = new Set(labels.map(fold));
  if (!gone.size) return people;
  return people.map(person => ({ ...person, values: Object.fromEntries(Object.entries(person.values).filter(([label]) => !gone.has(fold(label)))), log: person.log.flatMap(entry => {
    if (entry.kind !== 'known') return gone.has(fold(entry.field)) ? [] : [entry];
    const all = startsIn(entry.text), kept = all.filter(([label]) => !gone.has(fold(label)));
    return kept.length === all.length ? [entry] : kept.length ? [{ ...entry, text: kept.map(start => start.join(' ')).join(', ') }] : [];
  }) }));
}
// Saved people of a chat that still holds a tracker under a name it had before.
function underNewNames(people, fields) {
  return people.map(person => {
    const has = label => Object.keys(person.values).some(key => fold(key) === fold(label));
    const renamed = new Map(fields.filter(field => field.was && !has(field.label)).flatMap(field => field.was.filter(has).slice(-1).map(was => [was, field.label])));
    return renamed.size ? renameBondFields([person], renamed)[0] : person;
  });
}
// Fields under new names, with everybody's numbers and history: renamed is a Map of old label to new.
export function renameBondFields(people, renamed) {
  if (!renamed.size) return people;
  // A name that a tracker of old left behind brings none of its numbers along.
  const from = [...renamed.keys()].map(fold);
  people = dropBondFields(people, [...renamed.values()].filter(label => !from.includes(fold(label))));
  const to = label => { for (const [was, now] of renamed) if (fold(was) === fold(label)) return now; return label; };
  return people.map(person => ({ ...person, values: Object.fromEntries(Object.entries(person.values).map(([label, value]) => [to(label), value])), log: person.log.map(entry => entry.field ? { ...entry, field: to(entry.field) } : entry.kind === 'known' && entry.text ? { ...entry, text: startsIn(entry.text).map(([label, value]) => `${to(label)} ${value}`).join(', ') } : entry) }));
}
// "Affection 12, Trust 6": the starting numbers an entry of the history names.
const numbersIn = text => String(text ?? '').split(', ').map(part => /^(.*\S)\s+(-?\d+(?:\.\d+)?)$/.exec(part)).filter(Boolean).map(match => [match[1], Number(match[2])]);
// Read again for every reply of a long chat, so what each says is kept.
const saidBefore = new Map();
function startsIn(text) {
  let known = saidBefore.get(text);
  if (!known) { if (saidBefore.size > 500) saidBefore.clear(); saidBefore.set(text, known = numbersIn(text)); }
  return known;
}
// Meters whose maximum changed: everyone keeps the same share of the bar. scales: label to the new size over the old.
export function scaleBondFields(people, scales) {
  if (!scales.size) return people;
  const by = label => { for (const [name, scale] of scales) if (fold(name) === fold(label)) return scale; return 1; };
  const scaled = (value, scale) => finite(value) ? round1(value * scale) : value;
  return people.map(person => ({ ...person, values: Object.fromEntries(Object.entries(person.values).map(([label, value]) => [label, scaled(value, by(label))])),
    log: person.log.map(entry => entry.kind === 'known' ? { ...entry, text: startsIn(entry.text).map(([label, value]) => `${label} ${scaled(value, by(label))}`).join(', ') }
      : by(entry.field) === 1 ? entry : { ...entry, ...Object.fromEntries(['requested', 'applied', 'from', 'to'].filter(key => finite(entry[key])).map(key => [key, scaled(entry[key], by(entry.field))])) }) }));
}

// ----------------------------------------------------------------- parse --
// "=", "unchanged (she only listened)", "same as before".
const UNCHANGED = /^["'“”‘’]*(?:\(?\s*=\s*\)?|same(?: as (?:before|last time))?|unchanged|not? change[sd]?|n\/a|-+)(?:\s*\(.*\)|\s+(?:this|here|yet|for now|so far|today)\b[^,;]*)?\.?["'“”‘’]*\.?$/i;
const PLACEHOLDER_NAMES = new Set(['name', 'npc name', '[name]', 'npc', 'character', 'other name', 'another name', 'character name', '[character]']);
const PLACEHOLDER_REASONS = new Set(['what in this reply moved them', 'what in this reply changed them', 'what happened', 'their shared history', 'why these numbers fit them', 'reason', 'why', 'the reason', 'none', 'no reason', 'n/a', 'na', 'n.a', 'nothing', 'unknown', 'same', 'unchanged', 'no change', 'tbd', 'todo',
  'no reason given', 'none given', 'not given', 'not stated', 'unspecified', 'ok', 'okay', 'idk', 'major', 'minor', 'change', 'update', 'because', 'reasons', 'misc',
  '无', '無', '同', '同上', '没有', '沒有', '不明', '未知', '理由', '原因', 'なし', '特になし', '없음', '이유']);
// "感謝" and "笑" are whole reasons: one Chinese character, or two of Japanese or Korean, is a word.
const WORD_LETTERS = /\p{Script=Han}|(?:[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]\s*){2}/u;
// A reason says something: at least three letters, not one letter repeated, and not a stand-in.
const realReason = reason => {
  const text = squash(reason).replace(/^\[([^[\]]*)\]$/, '$1').replace(/^(?:reason|why|cause|because)\s*[:=]\s*/i, ''), letters = text.match(/\p{L}/gu) || [];
  const plain = text.toLowerCase().replace(/[.!?…]+$/, '').replace(/\.$/, '');
  return (WORD_LETTERS.test(text) || letters.length >= 3 && new Set(letters.map(letter => letter.toLowerCase())).size > 1) && !PLACEHOLDER_REASONS.has(plain) && !PLACEHOLDER_REASONS.has(plain.replace(/\./g, '')) && !SLOTS.test(text) ? text : '';
};
const SLOTS = /^\s*(?:\[[^\]]*\]\s*)+$/;
const NUMBER = '(\\d+(?:\\.\\d+)?)';
const SIGN = '([+\\-−–])';

// Where the bracket that closes at `end` opens, so "(he smiled (a little))" stays one.
function opensAt(value, end) {
  for (let at = end, depth = 0; at >= 0; at--) {
    if (value[at] === ')') depth++;
    else if (value[at] === '(' && --depth === 0) return at;
  }
  return -1;
}
// The last bracket of a value, and what stands before it.
function tailBracket(value) {
  const end = /\)\s*\.?$/.exec(value)?.index ?? -1, open = end < 0 ? -1 : opensAt(value, end);
  return open < 0 ? null : { before: squash(value.slice(0, open)), inside: squash(value.slice(open + 1, end)) };
}
// What follows a number: each bracket, and what stands between and after them. A bracket
// the reply never closed goes on to the end.
function notesOf(rest) {
  const notes = [];
  let depth = 0, from = 0;
  const cut = to => { const note = rest.slice(from, to).replace(/^[\s|,;:.→⇒←=<>/–—-]+|[\s|,;:–—-]+$/g, ''); if (/[\p{L}\p{N}]/u.test(note)) notes.push(note); from = to + 1; };
  for (let at = 0; at < rest.length; at++) {
    if (rest[at] === '(' ? ++depth === 1 : rest[at] === ')' && depth > 0 && --depth === 0) cut(at);
  }
  cut(rest.length);
  return notes;
}
// The story marks a turning point with the word major, beside the number or the reason:
// "+4 major (…)", "major +4 (…)", "+4 (…) major", "+4 | major | …", "+4 (…, a major turning point)".
// "-50 unforgivable (…)" is the same mark, and one more for Standing.
const MARK = '(?:major|unforgivable)';
const AMOUNT = new RegExp(`^([(\\[]?${MARK}\\b[\\s)\\]:,|]*)?(${SIGN}?\\s*${NUMBER}(?:\\s*/\\s*\\d+(?:\\.\\d+)?)?)(?![\\p{L}\\d])`, 'iu');
const TURN = '\\s+(?:turning[ -]?point|change|shift|moment|event|step|breakthrough|setback)';
const MAJOR = [new RegExp(`^(?:a\\s+)?major(?:${TURN})?\\s*(?:[:|,;–—-]\\s*|[.!]*$)`, 'i'), new RegExp(`(?:^|\\s*[|,;:.–—-]\\s*)(?:(?:(?:this|it) (?:is|was) )?a\\s+major${TURN}|major(?:${TURN})?)[.!]*$`, 'i')];
// The reason without that word, and whether it was there. "(a major turning point)" alone still says why.
function withoutMajor(note) {
  const left = MAJOR.reduce((text, mark) => text.replace(mark, ''), note);
  return { major: left !== note, note: left || (/^major\W*$/i.test(note) ? '' : note) };
}

// The mark that costs two titles stands beside the number, or opens the reason: a reason may well
// end with the word and mean no more than it says.
const GRAVE = /^unforgivable\b\s*(?:[:|,;–—-]\s*|[.!]*$)/i;
// "30 -> 32" and "20/100 to 21/100" say where a number was and where it went.
const TOTAL = `${NUMBER}(?:\\s*/\\s*\\d+(?:\\.\\d+)?)?`;
const FROM_TO = new RegExp(`^${TOTAL}\\s*(?:-+>|=+>|[→⇒➔➜]|to\\b)\\s*${TOTAL}(?![\\p{L}\\d])`, 'iu');
// The same below zero, and "-33/100": where Standing is now.
// "+1-2" and "+1 to +2" are at least one point; "+2 → 22" is two, and says where that leads.
const RANGE = /^([+\-−–]\s*[1-5])\s*(?:-|–|to|or|\/)\s*[+\-−–]?\s*[1-5](?=\s*(?:[(|,;:—]|$))/i;
const LEADS_TO = /^\s*(?:-+>|=+>?|[→⇒➔➜])\s*(?![^(|,;]*[+−])(?:([+\-−–]?\d+(?:\.\d+)?)(?:\s*\/\s*\d+)?\s*%?\s*(?=[(|,;:—–[]|$)|\p{Lu}[^(|,;\d]{0,40}(?=[(|,;:—–[]))/u;
const FROM_THERE = /^(?:(?:up|down) )?(?:from )?[+\-−–]?\d+(?:\s*\/\s*\d+)?\s*(?:(?:-+>|=+>|[→⇒➔➜]|to)\s*[+\-−–]?\d+(?:\s*\/\s*\d+)?)\s*(?:[;,:—–]\s*|$)/i;
const ONLY_TOTAL = /^(?:(?:up|down) from|was|from) [+\-−–]?\d+(?:\s*\/\s*\d+)?$|^(?:capped|cap|max(?:imum)?|limit)$|^(?:(?:now|total|new|is|at|→|->|=|=>|to)\s*:?\s*)*[+\-−–]?\d+(?:\.\d+)?(?:\s*\/\s*\d+)?\s*%?$|^\p{L}[\p{L}' -]{0,38}?\s*[:=]\s*(?:=|same|unchanged|no change|[+±]?0)$/iu;
const SIGNED_TOTAL = new RegExp(`^(?:[+\\-−–]?\\s*${TOTAL}\\s*(?:-+>|=+>|[→⇒➔➜]|to\\b)\\s*([+\\-−–]?)\\s*${TOTAL}|([+\\-−–])\\s*${NUMBER}\\s*/\\s*\\d+(?:\\.\\d+)?)$`, 'iu');
function signedTotal(value) {
  const match = SIGNED_TOTAL.exec(value);
  return match && (/[-−–]/.test(match[2] || match[4] || '') ? -1 : 1) * Number(match[3] ?? match[5]);
}

// "+3 (she laughed)", "+3 major (you saved her)", "45/100 (+5 reason)", "-2 — you lied", "+1 because you smiled", "30 -> 32 (you helped)", "45".
// Words that say a tracker kept in words is not known, and the ones the instruction shows.
const NO_WORDS = /^(?:unknown|unconfirmed|undetermined|undecided|tbd|the new words|new words|not (?:yet )?(?:known|established|determined|decided|set|confirmed)(?: yet)?)[.?!]*$/i;
function changeValue(raw) {
  let grave = false, value = signedStart(squash(raw).replace(/^["'“”‘’]\s*([^"'“”‘’()]{1,20}?)\s*["'“”‘’](?=\s*(?:\(|$))/, '$1').replace(/^\[\s*([+\-−–]?\s*\d[^[\]]{0,20})\]/, '$1').replace(/\[(\s*[+\-−–]\s*\d[^[\]]*)\]/, '($1)').replace(/^from\s+(?=[+\-−–]?\d)/i, '').replace(/^\(\s*([+\-−–]\s*\d+(?:\.\d+)?)\s*\)/, '$1')).replace(/^([+\-−–]?\s*\d+),(\d{1,2})(?!\d)/, '$1.$2')
    .replace(RANGE, '$1').replace(FROM_TO, (all, from, to) => `${Number(to) < Number(from) ? '-' : '+'}${round1(Math.abs(to - from))}`), reason = '', major = false;
  const said = tailBracket(squash(raw))?.before ?? squash(raw), stepped = value !== squash(raw);
  const amount = AMOUNT.exec(value), leads = amount && /^\D/.test(amount[2]) ? LEADS_TO.exec(value.slice(amount[0].length)) : null;
  const after = amount ? (leads ? ' ' : '') + value.slice(amount[0].length + (leads?.[0].length ?? 0)).replace(/^(\s*)\[(?!\s*[+\-−–]?\d)([^\]]*)\]\s*\.?$/, '$1($2)') : '', lead = amount ? /^(?:[\s,![\]]|(?:major|unforgivable)\b)*/i.exec(after)[0] : '';
  const rest = after.slice(lead.length), marked = /major|unforgivable/i.test(lead), moved = !!amount && /^\D/.test(amount[2]);
  // Only a bracket, a "|", a dash or a colon after a number starts the reason: "3 wounds" is text.
  // A signed number is a change, so the words right after it are its reason too.
  const plain = moved && /^[\p{L}"'“‘«]/u.test(rest);
  if (amount && (plain || /^(?:[(|;]|\.?$)/.test(rest) || moved && marked || (moved || !rest.includes('(')) && /^(?:[:—–]|-\s)/.test(rest) || moved && /^(?:->|=>|→|⇒|←|<-|\/\/)/.test(rest) || moved && /^\.\s+\p{L}/u.test(rest))) {
    value = squash(amount[2]);
    grave = /unforgivable/i.test(`${amount[1] ?? ''} ${lead}`);
    const parts = notesOf(rest.replace(/^(?:points?|pts?)\b\.?/i, '')).map(item => item.replace(FROM_THERE, '')).map(item => { const left = item.replace(GRAVE, ''); grave ||= left !== item; return left; });
    const notes = parts.filter(item => item && !ONLY_TOTAL.test(item)).map(withoutMajor);
    major = !!amount[1] || marked || lead.includes('!') || grave || notes.some(item => item.major);
    reason = notes.map(item => item.note).filter(Boolean).join('; ');
  } else {
    const bracket = tailBracket(value), split = bracket ? null : /^([^—–:]*?\d[^—–:]*?)\s*(?:—|–|:|\s-\s)\s*(.+)$/.exec(value);
    if (bracket) { reason = bracket.inside; value = bracket.before; }
    else if (split) { value = squash(split[1]); reason = squash(split[2]); }
    // "unforgivable (you killed her brother)" says all there is to say.
    const left = value.replace(GRAVE, '');
    grave = left !== value;
    if (grave) reason = [left, reason].filter(Boolean).join('; ');
    major = grave || /^major\W*$/i.test(value);
  }
  let delta = null, target = null;
  // A delta in the brackets wins over a written total: "45/100 (+5 reason)" is +5.
  const inReason = new RegExp(`^${SIGN}\\s*${NUMBER}\\b\\s*(.*)$`).exec(reason);
  const signed = new RegExp(`^${SIGN}\\s*${NUMBER}$`).exec(value) ?? new RegExp(`^([-−–])\\s*${NUMBER}\\s*/\\s*\\d+$`).exec(value);
  if (inReason) { delta = (inReason[1] === '+' ? 1 : -1) * Number(inReason[2]); const left = withoutMajor(squash(inReason[3]).replace(/^[,;:\s]+/, '')); major ||= left.major; reason = left.note; }
  else if (signed) delta = (signed[1] === '+' ? 1 : -1) * Number(signed[2]);
  if (delta === null) { const total = new RegExp(`^[+]?\\s*${NUMBER}(?:\\s*/\\s*\\d+(?:\\.\\d+)?)?$`).exec(value); if (total) target = Number(total[1]); }
  // "you helped her (+2)" and "(you helped her) +2": the reason first.
  const words = delta !== null && !reason && /\p{L}/u.test(value) ? value : '', last = delta === null && target === null ? /^(\S.{2,}?)\s*[,:—–]?\s+([+−]|-)(\d+(?:\.\d+)?)$/.exec(squash(raw)) : null;
  if (words) reason = words; else if (last) { reason = last[1].replace(/^\((.*)\)$/, '$1'); delta = (last[2] === '+' ? 1 : -1) * Number(last[3]); }
  if (delta !== null && Math.abs(delta) > 1e6) delta = null;
  if (target !== null && target > 1e6) target = null;
  // A text field keeps the words as they were written.
  let text = last ? squash(raw) : delta === null && target === null || words ? value : plain || stepped ? said : '';
  const because = delta === null && target === null && !reason ? /^(.+?)\s*[|;]\s*(?:reason|why|because)\b\s*[:=]?\s*(.+)$/i.exec(text) : null;
  if (because) { text = because[1]; reason = because[2]; }
  if (NO_WORDS.test(text = text.replace(/^\[([^[\]]*)\]$/, '$1'))) text = '';
  // Standing goes below zero, so "-10 → 5" says where it was and where it is, and "-33/100" where it is.
  const total = delta === null && target === null || !inReason && /^[+\-−–].*\//.test(value) ? signedTotal(value) : leads?.[1] && delta !== null ? Number(leads[1].replace(/[−–]/, '-')) : null;
  return { delta, target, text, reason: clip(realReason(reason.replace(/^[,;:\s]+/, '')), BONDS_LIMITS.reason), major, ...(grave ? { unforgivable: true } : {}), ...(total === null ? {} : { total }), ...(target !== null && (!value.includes('/') || /^\+/.test(value)) ? { bare: true } : {}) };
}
// "Affection 60, Trust 55 (childhood friends)", also as "+60", "[60]", "60/100", "Affection 60 and
// Trust 55", with a reason behind each number, or with one after a dash or a comma.
const START_ITEM = new RegExp(`^(?=.*\\p{L})(.{1,40}?)(?:\\s*(?:[:=→>]|->|=>)\\s*|\\s+[-−–]\\s+|\\s+|(?=\\d))([+\\-−–]?)${NUMBER}(?:\\s*/\\s*\\d+(?:\\.\\d+)?)?\\s*%?$`, 'u');
// "about 20", "20-25", "twenty" and "20." are 20.
const plainItem = part => numberAtEnd(part.replace(/[.!]+$/, '')).replace(/(?:[~≈]|\b(?:about|around|approximately|approx\.?|roughly|circa|ca\.|nearly|almost)\s)\s*(?=\d)/i, '').replace(/(\d)\s*(?:-|–|to)\s*\d+(\s*(?:\/\s*\d+)?\s*%?)$/, '$1$2');
function knownValues(raw) {
  const text = squash(raw).replace(/[[(]\s*([+\-−–]?\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?)\s*[\])]/g, ' $1').replace(/^\s*[{[]([^{}[\]]*)[}\]]/, '$1'), values = [], notes = [], rest = [];
  let left = '';
  // A bracket right after a number, after another bracket or at the end says why; any other belongs to the name of the tracker.
  for (let at = 0; at < text.length; at++) {
    if (text[at] !== '(') { left += text[at]; continue; }
    let end = at, depth = 0;
    for (; end < text.length; end++) if (text[end] === '(') depth++; else if (text[end] === ')' && --depth === 0) break;
    if (!/(?:\d\s*%?|,)\s*$/.test(left) && !/^\W*$/.test(text.slice(end + 1))) { left += text[at]; continue; }
    notes.push(text.slice(at + 1, end)); left += ', '; at = end;
  }
  left = left.replace(new RegExp(`(?<=\\d)\\s*?(?:${JOINED.source}|—|–|\\s-\\s|\\.\\s+(?=\\p{L}))`, 'gu'), ', ');
  const parts = left.split(/\s*[,;|，、]\s*/).map(part => [part, plainItem(part)]);
  // "20 Affection, 15 Trust", when no number stands behind its name.
  const turned = !parts.some(([, part]) => START_ITEM.test(part));
  for (const [part, plain] of parts) {
    const match = START_ITEM.exec(turned ? plain.replace(/^([+\-−–]?\d+(?:\.\d+)?)\s+(\p{L}[\p{L}\p{M}' -]{0,38})$/u, '$2 $1') : plain), title = match ? null : /^(\p{L}[\p{L}\p{M}' -]{0,38}?)\s*[:=]?\s+(\p{L}[^\d]{0,40})$/u.exec(plain);
    if (match) values.push({ field: squash(match[1]), value: (/[-−–]/.test(match[2]) ? -1 : 1) * Number(match[3]) });
    else if (part) { rest.push(part); if (title) values.push({ field: squash(title[1]), title: squash(title[2]) }); }
  }
  const reason = [...new Set(notes)].join('; ') || rest.join(', ').replace(/^(?:reason|why|because)\b\s*[:=]?\s*/i, '');
  return { values: values.some(item => item.title === undefined) ? values : [], reason: clip(realReason(reason), BONDS_LIMITS.reason) };
}

// "Mira.Start: …", and "Mira.Known: …" as it was before 0.5.0.
const START = '(?:(?:known|starts?|starting|initial|first|beginning|begins?)(?: (?:at|with|from))?(?: (?:numbers?|values?|points?|scores?|levels?|impressions?|bonds?))?|first impression|history)';
const START_LINE = new RegExp(`^${START}$`, 'i'), START_AFTER = new RegExp(`^(.{1,80}?)(?:['’]s)?\\s*(?:[-–—|→/(]\\s*)?(?<![\\p{L}\\p{N}])(?:${START}|new)\\)?$`, 'iu'), START_BEFORE = new RegExp(`^${START}\\s*[:=–—-]+\\s*(?=.*\\d)`, 'i');
const LABEL = "\\p{L}[\\p{L}\\p{M}' -]{0,38}?", SIGNED = '[+\\-−–]\\s*\\d+(?:\\.\\d+)?', MORE = '\\s*(?:[(|,;:/—–→]|$|[-=]|\\.(?:\\s|$)|(?:major|unforgivable|because|for)\\b)';
const PIECE = new RegExp(`^(${LABEL})\\s*[:=—→]?\\s*([+\\-−–]?\\d.*)$`, 'u'), TURNED = new RegExp(`^(${SIGNED})\\s+(?:in |to )?(${LABEL})(?=${MORE})(.*)$`, 'u');
// "Status: friends (why)".
const WORDS = new RegExp(`^(${LABEL})\\s*:\\s*(\\D.*)$`, 'u');
const NAMED_PIECE = new RegExp(`^[^:.(\\d]{1,80}:\\s*${LABEL}\\s*[:=]?\\s*${SIGNED}`, 'u');
// Where one more change begins on the same line: "…, Affection +1", "…) | Tomas.Trust: -1".
const NEXT = new RegExp(`(?:\\s*[|;,、/]|(?<=\\)))\\s*(?:(?:and|&)\\s+)?(?=(?:[^\\s.:|;,()][^.:|;,()]{0,60}[.:]\\s*)?${LABEL}\\s*[:=]?\\s*${SIGNED}${MORE})`, 'gu');
const NEXT_TOTAL = new RegExp(`\\s*[|;,、]\\s*(?=[\\p{Lu}\\p{Lo}][\\p{L}\\p{M}' -]{0,38}?\\s*[:=—→]?\\s*\\d+(?:\\.\\d+)?${MORE})`, 'gu');
const NEXT_TURNED = new RegExp(`(?:\\s*[|;,、/]|(?<=\\)))\\s*(?:(?:and|&)\\s+)?(?=${SIGNED}\\s+${LABEL}${MORE})`, 'gu');
// "… | Status: friends": a tracker kept in words after another one.
const NEXT_WORDS = /\s*[|;]\s*(?!(?:reason|why|cause|because|note)\b)(?=\p{Lu}[\p{L}\p{M}' -]{0,38}?\s*:\s*\S)/giu;
// The parts of a line, cut where a pattern says so, but never inside a bracket.
function cutAt(text, pattern) {
  let depth = 0;
  const open = [...text].map(letter => { if (letter === '(') return depth++ ? '·' : letter; if (letter === ')' && depth) return --depth ? '·' : letter; return depth ? '·'.repeat(letter.length) : letter; }).join(''), parts = [];
  let from = 0;
  for (const match of open.matchAll(pattern)) { if (match.index === 0) continue; parts.push(text.slice(from, match.index).trim()); from = match.index + match[0].length; }
  parts.push(text.slice(from).trim());
  return parts.filter(Boolean);
}
// "Mira Trust +2 (why)", "Mira | Trust | +2 | why": a change without its colon. "Mira.Trust (+2): why" the same.
const NO_COLON = /^([^:：]{2,100}?)(?:\s*(?:[|=,;→]|->|=>)\s*|\s+|(?<=[)\]]))(?=(?:[+−]\s*\d|[-–]\d)\d*(?:\.\d+)?(?![\p{L}\d]))/u;
const IN_BRACKETS = /^([^:：+\d]{2,100}?)\s*[([]\s*([+\-−–]\s*\d+(?:\.\d+)?)\s*[)\]]\s*[:：,–—-]*\s*(.*)$/u;
const AMOUNT_FIRST = /^["'“‘([]?\s*(?:[+\-−–]?\s*\d|(?:major|unforgivable|plus|minus|up|down|increase|decrease|rose|fell|raised|lowered)\b|[▲▼↑↓⬆⬇])/iu;
// Words that head a list, and nobody's name.
const NO_HEAD = /^(?:(?:current |new |updated )?(?:bonds?|standing|trackers?|feelings?|relationships?)(?: (?:changes?|updates?|tracking))?|changes?|updates?|notes?|reasons?|summary|(?:new |other )?(?:characters?|people|npcs?)|moved?|moves)$/i;
// "Name: Mira", "Field: Trust", "Change: +2": a change as a sheet of its own.
const SHEET_LINE = /^(?:(?:name|character|npc|person|who)\s*[:：]\s*([^:：.|]{1,60}|[^:：.|]{1,8}\.[^:：.|]{1,50})|(?:field|tracker|bond|stat)\s*[:：]\s*([^:：.|]{1,40}))$/i, STEP_LABEL = /^(?:change|value|new value|delta|amount|points?)\s*[:：=]\s*/i;
const REASON_LINE = /^(?:(?:reason|why|cause)\s*[:：-]\s*(.+)|(?:[-–—>→]+\s*)?(because\s.+)|\((.+)\)\.?)$/i;
const OWN_LINE = /^[^:：=+\-−–(（.．\d|]{1,40}?\s*[:：=|]?\s*[+\-−–]?\s*\d/u;
function bondOps(body, dropped) {
  const ops = [];
  // "Mira:" on a line of its own, with her fields on the lines below it, or "Mira.Start:" with her first numbers.
  let group = '', starting = false;
  // First numbers of one person are one first impression, however many lines they are on.
  const start = (name, { values, reason }) => {
    const same = ops.find(op => op.op === 'known' && op.name === name);
    if (!same) ops.push({ op: 'known', name, values, reason });
    else { same.values.push(...values); if (reason && !same.reason.includes(reason)) same.reason = clip([same.reason, reason].filter(Boolean).join('; '), BONDS_LIMITS.reason); }
  };
  // whole: a name and a tracker with no dot between them; which is which the chat's own trackers say.
  const push = (name, field, value, whole = '', text = false) => {
    const change = changeValue(value);
    if (change.delta === null && change.target === null && !change.unforgivable && (whole && !text || !change.text)) return false;
    ops.push({ op: 'change', name: clip(name, BONDS_LIMITS.name), field, ...change, ...(whole ? { whole: clip(whole, BONDS_LIMITS.name + BONDS_LIMITS.field) } : {}) });
    return true;
  };
  const read = clean => {
    const bracketed = IN_BRACKETS.exec(clean);
    if (bracketed) clean = `${bracketed[1]}: ${bracketed[2]} ${/^\(/.test(bracketed[3]) ? bracketed[3] : bracketed[3] ? `(${bracketed[3]})` : ''}`;
    else clean = clean.replace(NO_COLON, '$1: ').replace(/^([^:：=]{2,100}?)\s*=\s*(?=\d)/, '$1: ');
    const match = /^([^:：]{1,120}?)\s*[:：]\s*(.*)$/.exec(clean);
    if (!match) { dropped.count++; return; }
    if (nameLine(clean)) return;
    // A name stays as it is written: "エミリア（幼少）" is the person the World State lists.
    const key = squash(match[1].replace(/[[\]]/g, '').replace(/[.．\s]+$/, '')), value = squash(plainWidth(match[2]));
    if (!value || UNCHANGED.test(value)) return;
    const dot = Math.max(key.lastIndexOf('.'), key.lastIndexOf('．'));
    const rest = (parts, name, whole) => { for (const part of parts) if (/^[^:(\d]*[.．]/.test(part) || NAMED_PIECE.test(part)) read(part); else { const piece = PIECE.exec(part) ?? WORDS.exec(part); if (!piece || !push(name, squash(piece[1]), piece[2], whole)) dropped.count++; } };
    if (dot > 0) {
      const name = squash(key.slice(0, dot)), field = squash(plainWidth(key.slice(dot + 1)));
      if (!name || !field || PLACEHOLDER_NAMES.has(name.toLowerCase())) return;
      if (START_LINE.test(field)) {
        const known = knownValues(value);
        if (known.values.length) start(clip(name, BONDS_LIMITS.name), known);
        else if (!/^(?:none|no|not|unknown|tbd|later)\b/i.test(value)) dropped.count++;
        return;
      }
      const parts = (!AMOUNT_FIRST.test(value) ? [value] : /^\d/.test(value) ? cutAt(value, NEXT).flatMap(part => cutAt(part, NEXT_TOTAL)) : cutAt(value, NEXT)).flatMap(part => cutAt(part, NEXT_WORDS));
      if (!push(name, field, parts[0])) dropped.count++;
      rest(parts.slice(1), name);
      return;
    }
    if (PLACEHOLDER_NAMES.has(key.toLowerCase())) return;
    // "Rem (start): Affection 20", "Rem: Start: Affection 20" and "Start: Rem | Affection 20".
    const after = START_AFTER.exec(key), named = START_LINE.test(key) ? /^([^\d|:,;(]{2,60}?)\s*(?:[|:,;–—]|->|→)\s*(.+)$/u.exec(value) : null;
    const [who, numbers] = named ? [named[1], named[2]] : after ? [after[1], value] : START_BEFORE.test(value) ? [key, value.replace(START_BEFORE, '')] : [];
    if (who && !PLACEHOLDER_NAMES.has(who.toLowerCase())) {
      const known = knownValues(numbers);
      if (known.values.length) { start(clip(who, BONDS_LIMITS.name), known); return; }
    }
    if (AMOUNT_FIRST.test(value) && !TURNED.test(value)) {
      const parts = cutAt(value, NEXT);
      if (!push(key, '', parts[0], key)) dropped.count++;
      rest(parts.slice(1), key, key);
      return;
    }
    // "Mira: Affection +2 (reason) | Trust -1 (reason)", as the original Bonds lines read.
    let any = false;
    const from = ops.length;
    for (const cut of cutAt(value, TURNED.test(value) ? NEXT_TURNED : NEXT).flatMap(part => cutAt(part, NEXT_TOTAL))) {
      if (/^[^:(\d]*[.．]\s*\p{L}/u.test(cut) && /[+\-−–]\s*\d/.test(cut)) { read(cut); any = true; continue; }
      const parts = [];
      for (const part of cut.split(/\s*[|;]\s*/)) {
        const last = parts.at(-1) ?? '';
        // "Trust +4 (he smiled; a little)" and "Trust +4 | major | reason" are one change.
        if (last && !PIECE.test(part) && (last.split('(').length > last.split(')').length || !last.includes('(') || /^(?:major|unforgivable)\b/i.test(part))) parts[parts.length - 1] += `; ${part}`;
        else parts.push(part);
      }
      for (const part of parts) {
        const piece = PIECE.exec(part) ?? (([all, amount, label, after] = []) => all && [all, label, `${amount}${after}`])(TURNED.exec(part) ?? undefined);
        if (piece && /\d/.test(piece[2])) any = push(key, squash(piece[1]), piece[2]) || any;
      }
    }
    // Only where they stand, without a word of why: the record itself, said again.
    if (ops.slice(from).every(op => op.op === 'change' && op.delta === null && !op.reason && !op.unforgivable)) ops.length = from;
    // "Mira’s Status: friends (why)" and "Mira: Status: friends (why)", for a tracker kept in words.
    const said = any ? null : WORDS.exec(value);
    if (said) push(key, squash(said[1]), said[2]); else if (!any && (!/\s/.test(key) || !push(key, '', value, key, true))) dropped.count++;
  };
  const rows = body.split('\n').map(plainRow).filter(Boolean);
  let before = 0, open = '';
  for (const [n, row] of rows.entries()) {
    let clean = row;
    // "Mira.Trust:" with its change on the line below, or "Mira.Nicknames:" with a list there.
    if (open && !/^[^(\d]*[:：]/.test(clean)) {
      const list = [];
      if (!AMOUNT_FIRST.test(plainWidth(clean))) for (let i = n; i < rows.length && !/[:：|]/.test(rows[i]) && !NO_COLON.test(rows[i]) && list.length < 12; i++) { list.push(rows[i]); rows[i] = ''; }
      clean = `${open}: ${list.length ? list.join(', ') : clean}`;
    }
    else if (open && STEP_LABEL.test(clean)) clean = `${open}: ${clean.replace(STEP_LABEL, '')}`;
    open = '';
    if (!clean) continue;
    const label = SHEET_LINE.exec(clean);
    if (label?.[1] && !/\d/.test(label[1])) { group = PLACEHOLDER_NAMES.has(label[1].toLowerCase()) ? '' : label[1]; starting = false; continue; }
    if (label?.[2] && group) { open = `${group}.${label[2]}`; continue; }
    if (UNCHANGED.test(clean) || saysNoNews(clean) || /^recent\s*:\s*(?:reply \d|earlier\b)/i.test(clean)) continue;
    // The reason of the line above, on a line of its own.
    const why = REASON_LINE.exec(clean), last = ops.at(-1);
    if (why && last && !last.reason && ops.length > before) { last.reason = clip(realReason(why[1] ?? why[2] ?? why[3]), BONDS_LIMITS.reason); continue; }
    if (why?.[3]) clean = why[3].trim();
    const next = rows[n + 1] ?? '', named = clean.replace(/^\[(.+)\]$/, '$1').trim();
    const head = /^([^:：]{1,80}?)\s*[:：]$/.exec(clean) ?? (/^["“'‘]?[\p{Lu}\p{Lo}][^:：=|;!?\d+]{0,60}$/u.test(named) && named.split(/\s+/).length <= 6 && (OWN_LINE.test(plainWidth(next)) || START_LINE.test(next.replace(/[:：].*$/, ''))) ? [named, named] : null);
    if (head) {
      const of = /^(.+?)\s*[.．]\s*([^.．]+)$/.exec(head[1]);
      if (group && START_LINE.test(head[1])) { starting = true; continue; }
      starting = !!of && START_LINE.test(of[2]);
      if (of && !starting && /[:：]$/.test(clean)) open = head[1];
      group = starting ? of[1] : head[1];
      if (PLACEHOLDER_NAMES.has(group.toLowerCase()) || NO_HEAD.test(group)) group = '';
      continue;
    }
    before = ops.length;
    let grouped = false;
    if (group && starting) {
      // A change with its sign, below the first numbers, is a change.
      const signed = /^[^\d(（]*[+\-−–]\s*\d/.test(plainWidth(clean)) && ops.some(op => op.op === 'known' && op.name === clip(group, BONDS_LIMITS.name));
      const known = signed || /^[^:：\d]*[.．]/.test(clean) || nameLine(clean) ? null : knownValues(plainWidth(clean));
      if (known?.values.length) { start(clip(group, BONDS_LIMITS.name), known); before = ops.findIndex(op => op.op === 'known' && op.name === clip(group, BONDS_LIMITS.name)); continue; }
      starting = false;
    }
    if (group && !nameLine(clean)) {
      const own = /^([^:：=+\-−–(（.．\d|]{1,40}?)\s*(?:[:：=|]\s*|(?=[+\-−–]\s*\d)|(?<=\s)(?=\d))(.+)$/u.exec(clean);
      if (own && (START_LINE.test(own[1]) || !PIECE.test(plainWidth(own[2])))) { clean = `${group}.${own[1]}: ${own[2]}`; grouped = true; }
      else group = '';
    }
    read(clean);
    if (grouped) for (const op of ops.slice(before)) if (op.op === 'change') op.grouped = true;
    // "Trust +2, Affection +1 (you helped her)" is two changes with one reason.
    for (let i = ops.length - 2; i >= before; i--) if (ops[i].op === 'change' && ops[i + 1].op === 'change' && !ops[i].reason && ops[i + 1].reason) { ops[i].reason = ops[i + 1].reason; ops[i].shared = true; }
  }
  return ops;
}

// What a reply changed, or null when it has no Bonds update.
export function parseBondsReply(text) {
  const located = locateHiddenBlocks(text);
  const found = located?.found.filter(item => item.name === 'Bonds_Update') ?? [];
  const blocks = namedBlocks(text);
  if (!found.length && !blocks.length) return null;
  for (const block of found) {
    const dropped = { count: 0 };
    const ops = bondOps(block.body, dropped).slice(0, BONDS_LIMITS.ops);
    if (ops.length || dropped.count) blocks.push({ ops, dropped: dropped.count, raw: located.source.slice(block.start, block.end) });
  }
  if (!blocks.length) return null;
  return { blocks, ops: blocks.flatMap(block => block.ops), dropped: blocks.reduce((sum, block) => sum + block.dropped, 0) };
}
export const bondsReplyKey = (message, raw) => replyKey('b', message, raw);
// Every block of a reply with its key; a repeated block gets its own key.
export function bondsReplyEntries(message, parsed, index) {
  const seen = new Map();
  return (parsed?.blocks || []).map(block => {
    const n = seen.get(block.raw) || 0;
    seen.set(block.raw, n + 1);
    return { key: bondsReplyKey(message, n ? `${block.raw}#${n}` : block.raw), index, ops: block.ops, dropped: block.dropped };
  });
}

// ----------------------------------------------------------------- steps --
// How far a rise moves a meter that is already high.
function topFactor(current, max) {
  const share = current / max;
  return share < 0.5 ? 1 : share < 0.7 ? 0.75 : share < 0.85 ? 0.5 : 0.3;
}
// A bare number is either the new total or a change written without its plus sign: "Trust: 2" for
// somebody at 30 is +2, and 0 is no change. What no reply could bring the number down to is a change.
function isStep(field, current, said) {
  const scale = field.type === 'meter' ? field.max / 100 : 1;
  return said === 0 || said <= current && (current - said > STEPS.major * scale ? said <= STEPS.major * scale : field.type === 'meter' && said <= STEPS.reply * scale);
}
// How much of a requested change counts, and why less, if less.
export function countedChange({ field, current, requested, major = false, unforgivable = false, log = [], at }) {
  if (!finite(requested) || requested === 0) return { applied: 0, limit: '', major: false };
  const up = requested > 0, scale = field.type === 'meter' ? field.max / 100 : 1;
  const mine = log.filter(entry => entry.kind === 'change' && fold(entry.field) === fold(field.label) && entry.at <= at);
  if (field.type === 'standing') return standingChange({ current, requested, major, unforgivable, log: mine, at, window: BONDS_WINDOW, cooldown: MAJOR_COOLDOWN });
  const majorFree = major && !mine.some(entry => entry.major && entry.at > at - MAJOR_COOLDOWN);
  let limit = major && !majorFree ? 'cooldown' : '';
  // The step is for the whole reply: earlier lines and blocks of this reply for this field use it up.
  const step = Math.max(0.1, (majorFree ? STEPS.major : STEPS.reply) * scale);
  const spent = after => mine.filter(entry => entry.at > after && finite(entry.applied) && Math.sign(entry.applied) === Math.sign(requested)).reduce((sum, entry) => sum + Math.abs(entry.applied), 0);
  let amount = Math.abs(requested);
  const free = Math.max(0, step - spent(at - 1));
  if (amount > free) { amount = free; limit ||= 'cap'; }
  if (!majorFree) {
    const left = Math.max(0, Math.max(0.3, STEPS.budget * scale) - spent(at - BONDS_WINDOW));
    if (amount > left) { amount = left; limit = 'budget'; }
  }
  if (up && field.type === 'meter') {
    const factor = topFactor(current, field.max);
    // Near the top a rise counts for less, but never for less than a tenth.
    if (factor < 1 && amount > 0) { amount = Math.max(Math.min(0.1, amount), amount * factor); limit ||= 'top'; }
  }
  let next = current + (up ? 1 : -1) * round1(amount);
  if (field.type === 'meter' && (next > field.max || next < 0)) { next = Math.max(0, Math.min(field.max, next)); limit ||= 'range'; }
  if (field.type === 'number' && next < 0 && current >= 0) { next = 0; limit ||= 'range'; }
  return { applied: round1(next - current), limit, major: majorFree };
}

// ------------------------------------------------------------- projection --
// Where somebody stands on a tracker: null for a meter or number nobody has given them yet.
export const valueOf = (person, field) => {
  const stored = person.values?.[field.label] ?? Object.entries(person.values || {}).find(([label]) => fold(label) === fold(field.label))?.[1], first = person.starting ? undefined : field.start;
  if (!numeric(field)) return typeof stored === 'string' ? stored : typeof first === 'string' ? first : '';
  // An empty text for a number: the author left it to the story, whatever an older chat started at.
  const value = finite(stored) ? stored : finite(first) && stored !== '' ? first : null;
  // A meter whose maximum the author lowered reads as full, never beyond it.
  return value === null ? value : within(field, value);
};
// Moved by the story before it ever got a first number: all it holds is what those changes added up to.
export function unstarted(person, field) {
  if (!numeric(field) || finite(field.start)) return false;
  const log = Array.isArray(person.log) ? person.log : [], mine = log.filter(entry => entry.kind === 'change' && fold(entry.field) === fold(field.label) && finite(entry.applied));
  return mine.length > 0 && round1(mine.reduce((sum, entry) => sum + entry.applied, 0)) === valueOf(person, field)
    && !log.some(entry => entry.kind === 'edit' && fold(entry.field) === fold(field.label) || entry.kind === 'known' && startsIn(entry.text).some(([label]) => fold(label) === fold(field.label)));
}
function setValue(person, field, value) {
  for (const label of Object.keys(person.values)) if (label !== field.label && fold(label) === fold(field.label)) delete person.values[label];
  person.values[field.label] = value;
}
// A name said in a reply: the same person, the single one whose name holds every word said, or
// the single one whose whole name is in what was said.
export function findPerson(people, name) {
  const near = nearPerson(people, name);
  if (near || !words(name).length) return near;
  const same = people.filter(person => isCalled(person, name));
  return same.length === 1 ? same[0] : null;
}
// Which trackers a line means: "Trust", "Trust in Kai", "Trust level", or each of "Trust & Affection".
const ABOUT = /\s+(?:(?:level|meter|score|points?|value|change|toward|towards)\b.*|(?:in|for|of|with) \S.*)$/i, MARKED = /^(?:major|unforgivable)\s+|\s*[([]?\b(?:major|unforgivable)\b[)\]]?$/gi;
function fieldsSaid(fields, said) {
  const own = findField(fields, said) ?? findField(fields, said.replace(MARKED, '')) ?? findField(fields, said.replace(ABOUT, ''));
  if (own) return [own];
  const each = said.split(/\s*[,，、/&+|]\s*|\s+(?:and|und|et|y|e|и|і|i)\s+/u).map(part => findField(fields, part));
  return each.length > 1 && each.every(Boolean) ? [...new Set(each)] : [];
}
// The name and the tracker of "Mira Trust", "Mira’s Trust", "Mira → Trust" or "Trust (Mira)", by the trackers there are.
const EDGE = /^[\s([|>:.,;–—-]+|[\s.,:;|/([\\>=–—→-]+$/gu;
function apartFrom(fields, whole) {
  const said = squash(whole).replace(MARKED, '').replace(/[)\]]+$/, '');
  const labels = fields.flatMap(field => [field.label, ...(field.was ?? [])].map(label => [label, field])).sort((a, b) => b[0].length - a[0].length);
  for (const [label, field] of labels) {
    const own = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const found = new RegExp(`^(.+?)(?:['’]s)?[\\s.,:;|/([>=–—→-]+${own}$`, 'iu').exec(said) ?? new RegExp(`^${own}[\\s.,:;|/([>=–—→-]+(?:(?:of|from|for)\\s+)?(.+)$`, 'iu').exec(said);
    const name = found && found[1].replace(EDGE, '').replace(/\s+(?:both|each|all|alike)$/i, '');
    if (name && /\p{L}/u.test(name) && !PLACEHOLDER_NAMES.has(name.toLowerCase())) return { name, field };
  }
  return null;
}
const SHORT_TITLE = /^(?:dr|mr|mrs|ms|st|prof|lt|capt|sgt|sr|fr|cmdr|gen|col|maj)$/i;
// One line of a reply for each tracker it means.
function eachTracker(fields, op) {
  if (op.op !== 'change' || typeof op.name !== 'string' || typeof op.field !== 'string') return [op];
  let name = op.name, said = op.field;
  const whole = typeof op.whole === 'string' ? apartFrom(fields, op.whole) : null;
  if (whole) { name = whole.name; if (!said) said = whole.field.label; }
  let found = said ? fieldsSaid(fields, said) : [];
  // "Trust: Mira +2 (why), Tomas +1 (why)".
  if (!found.length && said && !whole && (op.delta !== null || op.target !== null) && /^[\p{Lu}\p{Lo}]/u.test(said)) { found = fieldsSaid(fields, op.name); if (found.length) name = said; }
  if (!found.length && said && !whole) {
    // "Dr. Mira Trust" and, below another heading, "Mira Trust".
    const own = apartFrom(fields, said);
    if (own) { name = SHORT_TITLE.test(op.name) ? `${op.name}. ${own.name}` : op.grouped ? own.name : `${op.name}.${own.name}`; found = [own.field]; }
  }
  return found.length ? found.map(field => ({ ...op, name, field: findField(fields, said.replace(MARKED, '')) === field ? said : field.label })) : [{ ...op, name }];
}
// "Everyone" is nobody in particular.
const EVERYONE = /^(?:(?:every(?:one|body)|all|both|others?|the (?:others|group|party|crowd))(?: (?:else|present|here|of (?:them|you)))?|they|them|alle|beide|tous|toutes|tout le monde|tod[oa]s|ambos|ambas|tutti|entrambi|wszyscy|obaj|все|оба|всі|herkes|hepsi|semua|大家|所有人|全员|全員|皆|みんな|二人とも|모두|둘 다)$/iu;
// The people a name on a line means: usually one, or each of "Mira, Tomas" and "Mira and Tomas"
// when nobody goes by the whole of it, as the World State reads them (its eachName).
function eachName(people, name, known) {
  if (isNobody(name)) return [];
  if (nearPerson(people, name) || /[()（）]/.test(name)) return [name];
  if (EVERYONE.test(name)) return [];
  const parts = presentNames(name.replace(/^both\s+/i, '').replace(new RegExp(JOINED, 'gu'), ', ').replace(/\s*\+\s*/g, ', '));
  if (parts.length < 2) return [name];
  // "Aldric, King of Rim" is one person, whether anybody knows him yet or not.
  const proper = parts.filter(part => /^[\p{Lu}\p{Lo}]/u.test(part));
  if (parts.some(known)) return parts.filter(part => known(part) || proper.includes(part) && (parts.length > 2 || JOINED.test(name) || !/\s/.test(part)));
  return proper.length === parts.length && (parts.length > 2 || JOINED.test(name) || parts.every(part => !/\s/.test(part))) ? parts : [name];
}
function nearPerson(people, name) {
  const exact = people.find(person => sameName(person.name, name)) ?? people.find(person => isAlso(person, name));
  if (exact) return exact;
  const said = words(name);
  if (!said.length) return null;
  const partial = people.filter(person => namesOf(person).some(own => said.every(word => words(own).includes(word))));
  return partial.length === 1 ? partial[0] : null;
}

const FIRST = 'First impression';
// Starting numbers count before what the same reply changed, wherever it wrote them.
const startsFirst = ops => { const at = ops.findIndex(op => op?.op === 'change'); return at < 0 ? ops : [...ops.slice(0, at), ...ops.slice(at).filter(op => op?.op === 'known'), ...ops.slice(at).filter(op => op?.op !== 'known')]; };
function startAt(person, field, value) {
  // Nobody starts at the top.
  const first = round1(field.type === 'standing' ? clampStanding(value, STANDING_RULES.start) : field.type === 'meter' ? Math.max(0, Math.min(field.max * START_CEILING, value)) : Math.max(-1e6, Math.min(1e6, value)));
  setValue(person, field, first);
  return `${field.label} ${first}`;
}
// Two entries of one person become one: this one, with what the other gained.
function addPerson(kept, other, fields) {
  const stands = new Set();
  for (const field of fields) {
    const said = other.values?.[field.label];
    if (said === undefined) continue;
    if (!numeric(field)) { setValue(kept, field, said); continue; }
    const own = valueOf(kept, field), theirs = valueOf(other, field), mine = (person, kind) => person.log.filter(entry => entry.kind === kind && fold(entry.field) === fold(field.label)), set = person => mine(person, 'edit').at(-1)?.at ?? -Infinity;
    const gained = (person, since = -Infinity) => mine(person, 'change').filter(entry => finite(entry.applied) && entry.at > since).reduce((sum, entry) => sum + entry.applied, 0);
    if (theirs === null) continue;
    let next = theirs;
    if (own !== null) {
      // A number set by hand stands, with what the first entry gained after it, and so does a first number the first entry never had.
      if (set(other) > set(kept)) next = theirs + gained(kept, set(other));
      else if (unstarted(kept, field) && !unstarted(other, field)) next = theirs + own;
      // Otherwise what the other entry gained since its own first number.
      else next = own + (finite(field.start) && !other.log.some(entry => entry.kind === 'known') ? theirs - field.start : gained(other));
      if (!unstarted(kept, field)) stands.add(fold(field.label));
    }
    setValue(kept, field, round1(within(field, next)));
  }
  // The first numbers the other entry was given were not counted, so the history does not name them.
  const theirLog = other.log.map(entry => { const all = entry.kind === 'known' ? startsIn(entry.text) : [], left = all.filter(([label]) => !stands.has(fold(label))); if (left.length === all.length) return entry; return { ...entry, text: left.map(start => start.join(' ')).join(', ') }; });
  kept.log = [...kept.log, ...theirLog].sort((a, b) => a.at - b.at); trimLog(kept.log);
  const also = alsoOf([...namesOf(kept), ...namesOf(other)], kept.name, BONDS_LIMITS.name).filter(name => kept.also?.includes(name) || other.also?.includes(name));
  if (also.length) kept.also = also; else delete kept.also;
}
// The player says that two entries are one person. name: the one to show from now on; the other stays a
// name that later replies find them by. Whoever was known first keeps their numbers, and what the other
// entry gained comes on top. at: the message it was said at. One of the two may have no bond yet.
export function joinPeople(people, one, two, name, { fields = [], at = 0 } = {}) {
  const found = [one, two].map(said => people.find(person => sameName(person.name, said))).filter(Boolean);
  if (!found.length || sameName(one, two)) return people;
  const since = person => person.log[0]?.at ?? Infinity, [first, second] = found.length > 1 && since(found[1]) < since(found[0]) ? [found[1], found[0]] : found;
  const kept = { ...first, values: { ...first.values }, log: first.log.map(entry => ({ ...entry })) }, shownName = clip(name, BONDS_LIMITS.name);
  if (second) addPerson(kept, second, fields);
  kept.name = shownName;
  const also = alsoOf([...found.flatMap(namesOf), one, two], shownName, BONDS_LIMITS.name), other = also.find(item => [one, two].some(said => sameName(said, item))) ?? '';
  if (also.length) kept.also = also; else delete kept.also;
  kept.log.push({ at, kind: 'edit', field: '', text: clip(`Joined with ${other} by you`, BONDS_LIMITS.starts), reason: '' });
  trimLog(kept.log);
  return people.flatMap(person => person === found[0] ? [kept] : person === found[1] ? [] : [person]);
}
// onReply(index, view): called after each update that counted, for the history below.
export function projectBonds(stored, replies, { fields = [], absorbed = [], tail = null, playerNames = [], onReply = null } = {}) {
  // kept: Standing is switched off, and what is known of it only stays with the people.
  const { tracked, shown: showing, kept: keeping } = chatFields(fields, stored), quiet = field => keeping && field.type === 'standing';
  const view = {
    fields: showing, tracked, kept: keeping,
    people: underNewNames(normalizeBondPeople(stored?.people || []), tracked).map(person => ({ ...person, values: { ...person.values }, log: person.log.map(entry => ({ ...entry })) })),
    events: [], held: [], lastUpdate: null, dropped: 0, limited: 0, unexplained: 0,
  };
  const list = Array.isArray(replies) ? replies : [];
  const skip = takenIn(absorbed, list);
  const names = (Array.isArray(playerNames) ? playerNames : []).filter(item => typeof item === 'string' && item.trim());
  const personaWords = new Set(names.flatMap(words));
  // The player, however a reply names them: "Kai", "Tanaka Kai", "Mr. Kai Tanaka", "Kai (you)", "Kai-kun", "Kai’s".
  const HONORIFIC = /-(?:kun|chan|san|sama|senpai|sempai|sensei|dono|tan|chin|nii|nee|niisan|neesan|oniisan|oneesan)\b/giu;
  const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'mx', 'sir', 'lady', 'lord', 'dame', 'dr', 'master', 'mistress', 'young', 'old']);
  const isPlayer = raw => {
    const name = squash(raw).replace(/\s*\((?:you|me|player|user|{{user}})\)\s*$/i, '').replace(/['’]s$/i, '').replace(HONORIFIC, '');
    if (isPlayerName(name, names) || /\((?:you|me)\)\s*$/i.test(squash(raw))) return true;
    // Every word of the persona's name, in any order and with or without a title, or one of its words alone.
    // A title with only part of the name ("Mrs. Tanaka") can be a relative, so it stays a person.
    const all = words(name.replace(/\./g, ' ')), said = all.filter(word => !TITLES.has(word));
    if (!said.length || !said.every(word => personaWords.has(word)) || view.people.some(person => sameName(person.name, name) || isAlso(person, name))) return false;
    return names.some(persona => words(persona).every(word => said.includes(word))) || (all.length === 1 && said.length === 1);
  };
  const present = new Set(list.map(reply => reply?.key));
  const tailKeys = Array.isArray(tail?.keys) ? tail.keys.filter(key => typeof key === 'string') : [];
  const replacedAt = Number.isSafeInteger(tail?.index) && tailKeys.length && !tailKeys.some(key => present.has(key)) ? tail.index : -1;
  const told = new Set();
  const event = (kind, at) => { const once = `${kind}|${at}`; if (!told.has(once)) { told.add(once); view.events.push({ kind, at }); } };
  const note = (person, entry) => {
    // One line per field and direction for each reply: several lines or blocks of one reply merge.
    const same = entry.kind === 'change' && person.log.find(item => item.kind === 'change' && item.at === entry.at && item.field === entry.field && Math.sign(item.applied) === Math.sign(entry.applied));
    if (same) {
      same.requested = round1(same.requested + entry.requested); same.applied = round1(same.applied + entry.applied);
      if (entry.reason && !same.reason.includes(entry.reason)) same.reason = clip(`${same.reason}; ${entry.reason}`, BONDS_LIMITS.reason);
      if (entry.major) same.major = true;
      if (entry.unforgivable) { same.unforgivable = true; same.limit = entry.limit; }
      if (entry.limit) same.limit ||= entry.limit;
    } else {
      // Starting numbers on lines of their own are one first impression.
      const first = entry.kind === 'known' && person.log.at(-1);
      if (first && first.kind === 'known' && first.at === entry.at) { first.text = clip([first.text, entry.text].filter(Boolean).join(', '), BONDS_LIMITS.starts); if (first.reason === FIRST) first.reason = entry.reason; else if (entry.reason !== FIRST && !first.reason.includes(entry.reason)) first.reason = clip(`${first.reason}; ${entry.reason}`, BONDS_LIMITS.reason); }
      else person.log.push(entry);
    }
    trimLog(person.log);
  };
  const join = (kept, other) => {
    addPerson(kept, other, tracked);
    view.people.splice(view.people.indexOf(other), 1);
  };
  const book = nameBook();
  // One line about several people is a line about each of them.
  const recorded = name => findPerson(view.people, name) ?? findPerson(view.people, book.of(name));
  const eachOp = op => {
    if (op.op === 'named' || isPlayer(op.name)) return [op];
    const names = eachName(view.people, op.name, name => isPlayer(name) || !!recorded(name));
    if (!names.length) view.dropped++;
    return names.length === 1 ? [{ ...op, name: names[0] }] : names.filter(name => !isPlayer(name)).map(name => ({ ...op, name }));
  };
  // The same line twice in one reply is said twice, not done twice.
  let place = -1, before = new Set();
  const again = (index, op) => {
    if (index !== place) { place = index; before = new Set(); }
    if (op.op !== 'change' || !op.reason) return false;
    const line = JSON.stringify([fold(op.name), fold(op.field), op.delta, op.target, op.total, op.reason]);
    return before.has(line) || !before.add(line);
  };
  for (const reply of list) {
    if (!reply || skip.has(reply.key) || !Array.isArray(reply.ops) || !Number.isSafeInteger(reply.index) || reply.index < 0) continue;
    const at = reply.index + 1;
    book.open(reply.index);
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) view.dropped += reply.dropped;
    // A new version of the last reply the author took in: its changes were already counted.
    if (reply.index === replacedAt) { if (reply.ops.some(op => op?.op !== 'named')) event('replaced', at); continue; }
    let changed = false;
    for (const line of startsFirst(reply.ops).filter(op => op && typeof op.name === 'string').flatMap(op => eachTracker(tracked, op))) for (const op of eachOp(line)) {
      if (again(reply.index, op)) continue;
      if (isPlayer(op.name)) { if (op.op !== 'named') view.dropped++; continue; }
      if (op.op === 'named') {
        if (typeof op.to !== 'string') continue;
        // "Субару.Name: Subaru" is the player, who has no bond with themself.
        if (isPlayer(op.to)) { const self = otherAlphabet(op.name) ? view.people.findIndex(person => sameName(person.name, op.name)) : -1; if (self >= 0) { view.people.splice(self, 1); changed = true; } continue; }
        book.add(op.name, op.to);
        const known = findPerson(view.people, op.name), other = underName(view.people, op.to, known);
        if (!known) continue;
        // Under another name of somebody the player joined, it is one more name; the one the player chose stays.
        if (!other && known.also && !sameName(known.name, op.name) && isAlso(known, op.name)) { if (!isCalled(known, op.to)) { known.also = alsoOf([...known.also, op.to], known.name, BONDS_LIMITS.name); changed = true; } continue; }
        const kept = other && (other.addedAt || 0) < (known.addedAt || 0) ? other : known;
        if (other) join(kept, kept === known ? other : known);
        kept.name = clip(op.to, BONDS_LIMITS.name); changed = true;
        if (kept.also && !(kept.also = alsoOf(kept.also, kept.name, BONDS_LIMITS.name)).length) delete kept.also;
        continue;
      }
      const said = findPerson(view.people, op.name) ? op.name : book.of(op.name);
      let person = findPerson(view.people, said), fresh = false;
      // Somebody new comes in with the first thing that counts. When everybody's places are taken, whoever
      // was met in passing the longest ago makes room.
      const enter = () => {
        if (!fresh) return;
        if (view.people.length >= BONDS_LIMITS.people) view.people.splice(view.people.indexOf(leastMissed(view.people.filter(other => inPassing(other, tracked, at)))), 1);
        view.people.push(person);
      };
      if (!person) {
        if (view.people.length >= BONDS_LIMITS.people && !leastMissed(view.people.filter(other => inPassing(other, tracked, at)))) { event('people-full', at); continue; }
        person = { name: clip(said, BONDS_LIMITS.name), values: {}, log: [], addedAt: at };
        fresh = true;
      }
      if (op.op === 'known') {
        // The first numbers of somebody new, and of a tracker added since; never new ones for what they already have.
        // Somebody new whose name could be one of several people has none of them yet.
        if (fresh && view.people.some(other => isCalled(other, op.name))) { event('known-late', at); continue; }
        const set = [], given = new Set();
        let late = false;
        for (let item of Array.isArray(op.values) ? op.values : []) {
          const field = findField(tracked, item.field) ?? findField(tracked, String(item.field).replace(ABOUT, ''));
          if (!field || !numeric(field) || given.has(field)) continue;
          if (!finite(item.value)) { if (field.type !== 'standing' || typeof item.title !== 'string') continue; item = { ...item, value: titleNumber(item.title, field.titles, 0) }; if (item.value === null) continue; }
          const moved = fresh ? null : valueOf(person, field);
          if (moved !== null && !unstarted(person, field)) { late = true; continue; }
          given.add(field); set.push(startAt(person, field, item.value));
          // What moved them before their first number was given counts on top of it.
          if (moved) setValue(person, field, round1(within(field, valueOf(person, field) + moved)));
        }
        if (!set.length) {
          // Replies were not told of somebody met in passing, so one that meets them again gives them first
          // numbers anew: they are back, with those they had.
          if (late && inPassing(person, tracked, at)) { note(person, { at, kind: 'known', field: '', text: '', reason: op.reason }); person.updatedAt = at; changed = true; }
          else if (late) event('known-late', at); else view.dropped++;
          continue;
        }
        enter();
        // "Standing 25 (Familiar)" says the number again, not why.
        const titles = tracked.find(field => field.type === 'standing')?.titles, why = titles ? op.reason.split('; ').filter(part => !isTitle(part, titles)).join('; ') : op.reason;
        note(person, { at, kind: 'known', field: '', text: set.join(', '), reason: why || FIRST });
        person.updatedAt = at; changed = true;
        continue;
      }
      // "Juno.Trust (major): +4" marks the change, not another field.
      const label = op.field.replace(/^(?:major|unforgivable)\s+|\s*[([]?\b(?:major|unforgivable)\b[)\]]?$/gi, ''), field = findField(tracked, op.field) ?? findField(tracked, label);
      if (!field) { view.dropped++; continue; }
      if (!numeric(field)) {
        const text = clip(op.text || (op.target ?? op.delta ?? ''), BONDS_LIMITS.text);
        if (!text || text === valueOf(person, field)) continue;
        enter();
        setValue(person, field, text);
        note(person, { at, kind: 'set', field: field.label, text, reason: op.reason });
        person.updatedAt = at; changed = true;
        continue;
      }
      const overall = field.type === 'standing', marked = label !== op.field && fold(field.label) === fold(label);
      const gravely = overall && (op.unforgivable === true || marked && /unforgivable/i.test(op.field)), grave = gravely && !(op.delta > 0);
      // Nothing unforgivable is a great deed.
      const major = (op.major || marked) && (grave || !gravely);
      // A title is no reason: "35 (Familiar)" only says it again.
      const reason = isTitle(op.reason, tracked.find(item => item.type === 'standing')?.titles) && (overall || op.shared) ? '' : op.reason;
      const total = !overall ? op.target : op.total ?? op.target ?? (op.delta === null && op.text ? titleNumber(op.text.split(/->|=>|[→⇒]|\bto\b/).at(-1), field.titles, valueOf(person, field) ?? 0) : null);
      if (op.delta === null && total === null && !grave) { view.dropped++; continue; }
      // A total for a tracker nobody has given them yet is where they start.
      const known = valueOf(person, field), current = known ?? 0;
      if (known === null && op.delta === null && !grave) {
        if (op.bare && !op.target && !overall) continue;
        if (!reason) { if (!quiet(field)) view.unexplained++; continue; }
        enter();
        note(person, { at, kind: 'known', field: '', text: startAt(person, field, total), reason });
        person.updatedAt = at; changed = true;
        continue;
      }
      // What cannot be forgiven has one size, whatever number stands beside it.
      const requested = grave ? -Math.max(1, Math.abs(op.delta ?? 0)) : overall ? askedStanding({ ...op, total: op.total ?? (op.delta === null && op.target === null ? total : null), major }, current) : round1(op.delta ?? (op.bare && isStep(field, current, op.target) ? op.target : op.target - current));
      if (!requested) continue;
      if (!reason) { if (!quiet(field)) view.unexplained++; continue; }
      const result = countedChange({ field, current, requested, major, unforgivable: grave, log: person.log, at });
      // Nothing counted: kept for the status line, not in the person's history.
      if (!result.applied) {
        if (quiet(field)) continue;
        view.limited++;
        view.held.push({ at, name: person.name, field: field.label, requested, reason, limit: result.limit || 'budget' });
        if (view.held.length > 20) view.held.shift();
        continue;
      }
      enter();
      setValue(person, field, round1(current + result.applied));
      const entry = { at, kind: 'change', field: field.label, requested, applied: result.applied, reason };
      if (result.major) entry.major = true;
      if (result.unforgivable) entry.unforgivable = true;
      if (result.limit) { entry.limit = result.limit; if (!isRaised(entry) && !quiet(field)) view.limited++; }
      note(person, entry);
      person.updatedAt = at; changed = true;
    }
    if (changed) { view.lastUpdate = at; onReply?.(reply.index, view); }
  }
  return view;
}

// ------------------------------------------------------------ in passing --
// Whoever only sold the player something once is not kept before the story's eyes for good. quiet: the
// messages without a word of them, about 15 replies. moves: how many replies may have moved them after
// their first numbers. share: a first number that high says the two have a past.
export const PASSING = Object.freeze({ quiet: 30, moves: 2, share: 0.5 });
// The message from which on somebody counts as met in passing: never when there was more between them.
function passingFrom(person, fields) {
  if (person.passing !== undefined) return person.passing;
  const log = Array.isArray(person.log) ? person.log : [];
  let moves = 0, moved = log[0]?.at;
  // Without a history nothing says how they met, and one that was cut does not say it all.
  if (!log.length || log.length >= BONDS_LIMITS.keep) return Infinity;
  for (const entry of log) {
    if (entry.kind === 'edit' || entry.major || entry.unforgivable) return Infinity;
    if (entry.at > moved && (entry.kind !== 'known' || !entry.text)) { moved = entry.at; if (++moves > PASSING.moves) return Infinity; }
  }
  const past = (field, value) => field?.type === 'standing' ? titleIndex(value) !== titleIndex(0) : field?.type === 'meter' && value >= field.max * PASSING.share && tellsPast(field.label);
  const overall = fields.find(field => field.type === 'standing');
  if (overall && past(overall, valueOf(person, overall) ?? 0)) return Infinity;
  if (log.some(entry => entry.kind === 'known' && startsIn(entry.text).some(([label, value]) => past(findField(fields, label), value)))) return Infinity;
  return log.at(-1).at + PASSING.quiet;
}
export const inPassing = (person, fields, at) => finite(at) && at >= passingFrom(person, fields);
// Of these people, the one the story has not spoken of for the longest.
export const leastMissed = people => people.reduce((least, person) => !least || person.log.at(-1).at < least.log.at(-1).at ? person : least, null);
// Who is left out at message `at`: met in passing, not in the scene now (here: the names), and waiting for
// nothing. askers: names whoever gave a quest that is still open, asked only when there is somebody to leave out.
export function setAside(people, fields, { at, here = [], askers = null } = {}) {
  const found = people.filter(person => inPassing(person, fields, at) && !here.some(name => isCalled(person, name)));
  const waiting = found.length && askers?.() || [];
  return waiting.length ? found.filter(person => !waiting.some(name => isCalled(person, name))) : found;
}

// A person as one reply left them: their numbers, and the changes of the last reply that moved any.
// newest: the number of the chat's last reply. What was set by hand at a reply that is gone since comes
// after it, and does not hide what that last reply changed itself. The gone reply took its own changes
// along, so such an entry says anew what the number was set from.
const asLeft = (person, passing, newest = Infinity, fields = []) => {
  const { log } = person, at = log.at(-1)?.at, later = at > newest;
  let from = log.length;
  while (from > 0 && (later ? log[from - 1].at >= newest : log[from - 1].at === at)) from--;
  const own = log.slice(from).map((entry, i) => { const field = later && entry.kind === 'edit' && findField(fields, entry.field), told = field && numeric(field) ? toldBy(log.slice(0, from + i), field) : undefined; return told === undefined ? entry : { ...entry, from: told }; });
  return { ...person, values: { ...person.values }, log: own, passing };
};
// What a history makes of one number: null once it was taken away, undefined when it does not say.
function toldBy(log, field) {
  let value, moved = false;
  for (const entry of log) {
    if (entry.kind === 'known') {
      const first = startsIn(entry.text).find(([label]) => fold(label) === fold(field.label));
      // Two people who became one: which number counted is not said. Nor is what a first number went on top of.
      if (first && (finite(value) || moved)) return undefined;
      if (first) value = first[1];
    } else if (fold(entry.field) !== fold(field.label)) continue;
    else if (entry.kind === 'edit') value = finite(entry.to) ? entry.to : null;
    else if (entry.kind === 'change' && value !== undefined && finite(entry.applied)) value = round1((value ?? 0) + entry.applied);
    else if (entry.kind === 'change') moved = true;
  }
  return value;
}
// A saved person before everything later than reply `at` was recorded; null when nobody knew them yet.
function asOf(person, at, fields) {
  const values = { ...person.values }, then = { ...person, values, log: person.log.filter(entry => entry.at <= at) };
  if (then.log.length === person.log.length) return then;
  // Their whole story is in the log unless its oldest part was cut off or the author wrote it.
  const whole = person.log.length < BONDS_LIMITS.keep || person.log[0].kind === 'known';
  for (let i = person.log.length - 1; i >= 0; i--) {
    const entry = person.log[i], field = findField(fields, entry.field);
    if (entry.at <= at) continue;
    if (entry.kind === 'known') for (const [label, first] of startsIn(entry.text)) for (const key of Object.keys(values)) if (fold(key) === fold(label)) {
      // A first number that came after a change went on top of it.
      if (finite(values[key]) && person.log.slice(0, i).some(item => item.kind === 'change' && fold(item.field) === fold(label))) values[key] = round1(values[key] - first); else delete values[key];
    }
    if (!field) continue;
    const own = item => item.kind === 'known' ? startsIn(item.text).some(([label]) => fold(label) === fold(field.label)) : fold(item.field) === fold(field.label);
    if (entry.kind === 'change' && numeric(field) && finite(entry.applied)) {
      const before = round1((valueOf(then, field) ?? 0) - entry.applied);
      // A change was the first thing said about it: they had no number until then. Rounded, once the maximum changed.
      if (Math.abs(before) <= (field.max ?? 0) / 50 && whole && !person.log.slice(0, i).some(own)) delete values[field.label]; else setValue(then, field, before);
    } else if (entry.kind === 'edit' && numeric(field)) {
      // A swipe may have taken out what the number was changed from.
      const told = toldBy(person.log.slice(0, i), field), before = told === undefined ? entry.from : told;
      if (finite(before)) setValue(then, field, before); else delete values[field.label];
    } else if (entry.kind === 'edit' || entry.kind === 'set') {
      const before = numeric(field) ? null : person.log.slice(0, i).findLast(item => ['set', 'edit'].includes(item.kind) && own(item));
      if (before) setValue(then, field, before.text ?? ''); else delete values[field.label];
    }
  }
  if (!then.log.length && whole && (person.log[0].kind !== 'edit' || !Object.keys(values).length)) return null;
  return then;
}
// The histories in the records name messages by their number. Once messages before the newest reply taken
// in are deleted, each reply left stands further up: it is known again by what it said. What a deleted
// reply did counts from just before the next one.
function placedNow(stored, taken, { tail, ...options }) {
  const people = normalizeBondPeople(stored?.people || []), newest = taken.findLast(reply => tail?.keys?.includes(reply.key));
  if (!newest || newest.index === tail.index) return { people, tail: tail?.index };
  const places = new Map([[tail.index + 1, newest.index + 1]]), said = entry => JSON.stringify([entry.kind, entry.field, entry.reason]);
  for (const { name, log } of projectBonds({ ...stored, people: [] }, taken, { ...options, absorbed: [] }).people) {
    const own = people.find(person => fold(person.name) === fold(name))?.log ?? [];
    for (let i = log.length - 1, at = own.length - 1; i >= 0 && at >= 0; i--) {
      const found = own.findLastIndex((entry, n) => n <= at && entry.at >= log[i].at && said(entry) === said(log[i]));
      if (found < 0) continue;
      if (!places.has(own[found].at)) places.set(own[found].at, log[i].at);
      at = found - 1;
    }
  }
  const known = [...places].sort((a, b) => a[0] - b[0]), now = at => {
    const next = known.findIndex(([was]) => was >= at), before = known.at(next < 0 ? -1 : next - 1);
    return places.get(at) ?? Math.min(next ? at - before[0] + before[1] : at, next < 0 ? Infinity : known[next][1] - 1);
  };
  return { people: people.map(person => ({ ...person, log: person.log.map(entry => ({ ...entry, at: now(entry.at) })) })), tail: newest.index };
}
// Bonds as each reply left them, from one pass over the replies: at(index) gives the people after
// the reply at that place. What a save already took in is undone from each person's own history.
// last: the place of the chat's last reply.
export function bondsHistory(stored, replies, { last = Infinity, ...options } = {}) {
  const list = Array.isArray(replies) ? replies : [], taken = takenIn(options.absorbed, list), { tracked, kept: hidden } = chatFields(options.fields, stored), states = [], { people: kept, tail } = placedNow(stored, list.filter(reply => reply && taken.has(reply.key)), options), base = underNewNames(kept, tracked);
  let saved = Number.isSafeInteger(tail) && options.tail.keys?.length && tail <= last ? tail : -1;
  for (const reply of list) if (reply && taken.has(reply.key) && reply.index > saved) saved = reply.index;
  // What the author changed by hand stands from the reply it was changed at.
  for (const person of base) for (const entry of person.log) if (entry.kind === 'edit' && entry.at - 1 > saved) saved = Math.min(last, entry.at - 1);
  // passing: from which message on they count as met in passing, since most of their history stays behind.
  // A Standing that is switched off counts for that too.
  const left = people => { const since = people.map(person => passingFrom(person, tracked)); return shownPeople({ people, kept: hidden }).map((person, i) => asLeft(person, since[i], last + 1, tracked)); };
  const { fields } = projectBonds(stored, list, { ...options, onReply(index, view) {
    if (states.at(-1)?.index === index) states.pop();
    states.push({ index, people: left(view.people) });
  } });
  const start = left(base), earlier = new Map(), before = index => {
    const people = base.map(person => asOf(person, index + 1, tracked)).filter(Boolean), since = list.filter(reply => reply && reply.index <= index && !taken.has(reply.key));
    return left(since.length ? projectBonds({ ...stored, people }, since, { ...options, absorbed: [] }).people : people);
  };
  return { fields, at(index) {
    if (index < saved) {
      if (!earlier.has(index)) earlier.set(index, before(index));
      return earlier.get(index);
    }
    let low = 0, high = states.length;
    while (low < high) { const mid = (low + high) >> 1; if (states[mid].index <= index) low = mid + 1; else high = mid; }
    return low ? states[low - 1].people : start;
  } };
}

// Changes the story asked for that counted for less, or for more, in words.
export const LIMIT_TEXT = Object.freeze({
  cap: 'more than one reply can move it',
  budget: 'it already moved as much as it can over the last few replies',
  top: 'it is already high, so rises count for less',
  cooldown: 'a turning point already counted for this recently',
  range: 'it reached the end of its range',
  harm: `serious harm costs at least ${STANDING_RULES.harm[0]} points`,
  unforgivable: 'something that cannot be forgiven costs two titles at once',
});
export const shown = value => finite(value) ? (Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '')) : String(value ?? '');
export const signed = value => (value > 0 ? '+' : value < 0 ? '−' : '±') + shown(Math.abs(value));

// ----------------------------------------------------------------- prompt --
const PROMPT = Object.freeze({ people: 10 });
// People the story has met who have no bond yet: whoever
// is in the scene, and anyone who left with an opinion of the player.
// cast: { name, present, opinion } from the World State.
export function startingPeople(people, cast) {
  const found = [];
  for (const person of Array.isArray(cast) ? cast : []) {
    const name = typeof person?.name === 'string' ? person.name.trim() : '', opinion = typeof person?.opinion === 'string' ? person.opinion.trim() : '';
    if (!name || !person.present && !opinion || [...people, ...found].some(other => isCalled(other, name))) continue;
    found.push({ name: clip(name, BONDS_LIMITS.name), values: {}, log: [], starting: true, present: !!person.present });
  }
  return found;
}
function personLine(person, fields) {
  const parts = fields.map(field => { const value = valueOf(person, field); if (field.type === 'standing' && value !== null) return `${field.label} ${standingShown(value)} (${titleOf(value, field.titles)}${unstarted(person, field) ? ', first number not set' : ''})`; return `${field.label} ${numeric(field) && value !== null ? `${Math.round(value)}${field.type === 'meter' ? `/${field.max}` : ''}` : value || (numeric(field) ? 'not set' : 'no words yet')}${unstarted(person, field) ? ' (first number not set)' : ''}`; });
  return `${person.name}: ${parts.join(', ')}`;
}
// Standing for the story: what it is, with the chat's own titles, and what moves it.
const NEUTRAL_TITLE = 4;
function standingMeaning({ label, min, max, titles }, name) {
  const from = titles.map((title, i) => `${title} ${(i - NEUTRAL_TITLE) * STANDING_RULES.tier}`).filter((_, i) => i !== NEUTRAL_TITLE).join(', ');
  return `- ${label}: where ${name} stands with them all in all, from ${min} to ${max}. It weighs the trackers, what happened between them, how ${name} treated them and theirs, and how they met. Titles begin at ${from}; less than ${STANDING_RULES.tier} either way is ${titles[NEUTRAL_TITLE]}.`;
}
function standingMoves({ label }, name) {
  const { reply, deed, harm } = STANDING_RULES;
  return [
    `- ${label} starts at 0 for a stranger, about 20 for someone ${name} just saved, about -20 for someone ${name} robbed, further out for old friends, family or enemies.`,
    `- It follows deeds, by 1 to ${reply} a reply: an insult costs 1 to ${reply}, and kind words alone do not raise it reply after reply. Saving their life: up to +${deed} major. Serious harm: -${harm[0]} to -${harm[1]} major. What cannot be forgiven, such as killing someone they love, costs two titles: Name.${label}: -50 unforgivable (what happened). Mark a deed once, when it happens, and not if their first number holds it already.`,
  ];
}
// What the story model receives each reply while Bonds tracking is on. at: the message the chat is at, from
// which people met in passing are left out; askers: see setAside.
export function bondsPrompt(view, { user = '', present = [], naming = false, at = null, askers = null } = {}) {
  const fields = view.fields || [];
  if (!fields.length) return '';
  const name = squash(user) || '{{user}}';
  const here = (Array.isArray(present) ? present : []).filter(item => typeof item === 'string' && item.trim());
  // People in the scene first, then whoever changed most recently.
  const aside = setAside(view.people, view.tracked ?? fields, { at, here, askers });
  const ranked = view.people.filter(person => !aside.includes(person)).sort((a, b) => Number(here.some(item => isCalled(b, item))) - Number(here.some(item => isCalled(a, item))) || changedAt(b) - changedAt(a));
  // People in the scene with no bond yet are listed too, so the story sees them as someone who can have one.
  const starting = startingPeople(view.people, here.map(item => ({ name: item, present: true }))).slice(0, PROMPT.people);
  const listed = ranked.slice(0, Math.max(PROMPT.people - starting.length, ranked.filter(person => here.some(item => isCalled(person, item))).length));
  const lines = [], people = shownPeople({ ...view, people: listed }), told = at => at < 0 ? 'earlier' : `reply ${at}`;
  for (const person of people) {
    lines.push(personLine(person, fields));
    const recent = person.log.filter(entry => entry.kind !== 'edit' && (!entry.field || findField(fields, entry.field))).slice(-BONDS_LIMITS.recent);
    if (recent.length) lines.push(`- Recent: ${recent.map(entry => entry.kind === 'known' ? `${told(entry.at)} ${entry.text ? 'first numbers' : 'met again'}${entry.reason ? ` (${entry.reason})` : ''}` : entry.kind === 'set' ? `${told(entry.at)} ${entry.field} became ${entry.text}` : `${told(entry.at)} ${entry.field} ${signed(entry.applied)} (${entry.reason})`).join('; ')}`);
  }
  for (const person of starting) lines.push(`${person.name}: in the scene, ${fields.some(numeric) ? 'no numbers' : 'nothing written'} yet`);
  const counted = fields.filter(numeric), overall = fields.find(field => field.type === 'standing'), felt = counted.filter(field => field !== overall);
  const measured = field => field === overall ? standingMeaning(field, name) : `- ${field.label}${field.type === 'text' ? ' (a few words)' : field.type === 'list' ? ' (a list)' : field.type === 'number' ? ' (a count)' : ''}: ${meaningFor(field, name)}`;
  const first = [...felt.slice(0, 6).map(field => `${field.label} [number]`), ...(felt.length > 6 ? ['…'] : []), ...(overall ? [`${overall.label} [number]`] : [])].join(', ');
  return [
    `Bonds tracking: how each other character feels about ${name}, carried between replies. Feelings only: never clothing, posture or place.`,
    '<Current_Bonds>',
    ...(lines.length ? lines : ['No one yet.']),
    '</Current_Bonds>',
    fields.some(field => field.type === 'meter') ? `What each tracker measures${counted.length < fields.length ? '. A number goes' : ','} from 0 (none of it) to its maximum (as strong as it gets):` : 'What each tracker measures:',
    ...fields.map(measured),
    `How bonds move${felt.length || !overall ? `, the same way for every tracker${overall ? ` but ${overall.label}` : ''}` : ''}:`,
    ...(counted.length ? [
      `- First numbers: a character with no numbers yet gets them in the reply where something personal first passes between them and ${name}, such as help, an insult, a personal talk or a shared danger, or at once when the two have a past or meet again. Someone who only does their job for a moment, such as selling one thing or waving ${name} through a gate, or who only stands by, gets none yet. Then, and wherever a tracker is still "not set", write a Start line with a number for each. Take them from who that character is: their temper, their place in the world, and what they already know of, heard about or lived through with ${name}. No two characters start alike: a wary guard, a curious child, an old friend and a sworn enemy each begin somewhere else.`,
      `- Every reply, check each character who dealt with ${name}: what passed between them, and what did it leave that character feeling? Move the trackers it touched, up or down, and leave the others. A real exchange, such as help, teasing, shared work, a confidence, rudeness or worry, usually moves one of them by 1 or 2. Someone who only stood by, or an exchange with nothing personal in it, moves nothing.`,
    ] : []),
    ...(felt.length ? [
      '- Small talk, a compliment, one favour or a shared meal is worth 1, at most 2. The same kind of gesture again earns less, and one that is expected earns nothing. A lie, a threat, cruelty or help that cost something is worth 3 to 5.',
      '- One reply moves a tracker by 5 at most. Only a real turning point, such as a rescue, a confession or a betrayal, goes further, up to 15: mark it rarely, with the word major right after the number: Name.Field: +8 major (what happened).',
      '- The higher a number already is, the harder it is to raise. Strangers do not become close within a scene, and nobody reaches the top in a day.',
      ...(felt.some(field => field.type === 'meter' && field.max !== 100) ? ['- These amounts are for a tracker out of 100. Scale them for one with another maximum.'] : []),
    ] : []),
    ...(overall ? standingMoves(overall, name) : []),
    ...(counted.length < fields.length ? ['- A tracker kept in words is written once the story shows it, and again only when it changes, with the reason.'] : []),
    `When something changed, add this ${BLOCK_PLACEMENT}, one line for each character and tracker that moved, with the reason in brackets:`,
    '<!--',
    '<Bonds_Update>',
    ...(counted.length ? [`Name.Start: ${first} (why these numbers fit them)`, 'Name.Field: +1 (what in this reply moved them)'] : []),
    ...(counted.length < fields.length ? ['Name.Field: the new words (what in this reply changed them)'] : []),
    '</Bonds_Update>',
    '-->',
    `Leave Bonds_Update out only when nobody’s feelings moved${counted.length ? ' and no first numbers are due' : ''}.`,
    ...(naming ? [namingRule([...listed, ...starting].map(person => person.name), name)].filter(Boolean) : []),
  ].join('\n');
}
