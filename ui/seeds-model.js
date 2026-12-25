// Planted Seeds: events already set in motion that will happen later in the
// story, tracked off screen. A seed may be a threat (an assassin will strike
// within three days), a promise someone is waiting on (a visit within the
// week), a canon event of the story's world (the Teleportation Incident), or
// any other coming event. Seeds are hidden from the player: the page never
// shows a seed in play, the player cannot change one, and only the story ends
// one, as attended or dismissed.
//
// Stored per chat workspace as `seeds.items`. Story replies plant a seed,
// report that the player learned of one inside the story, or end one, in a
// hidden <Seeds_Update> block; this module reads those lines and projects them
// over the stored list the way Abilities, World State and Bonds do (see
// docs/seeds.md). Nothing here touches the DOM, so the same code runs in the
// workspace and in the host.
import { BLOCK_PLACEMENT, locateHiddenBlocks, plainWidth, replyKey, takenIn } from './reply-blocks.js';
import { dayName, dueStands, pointOf, seedDue, spanText } from './story-due.js';
import { formatClock } from './world-clock.js';
import { isPlace } from './message-place.js';

export const SEEDS_KEY = /^s[0-9a-f]{16}$/;
export const SEEDS_ABSORBED_MAX = 20000;
export const SEED_LIMITS = Object.freeze({ open: 16, canon: 16, past: 30, what: 400, when: 120, changes: 300, reason: 200, time: 80, ops: 12, prompt: 8000 });
export const SEED_KINDS = Object.freeze(['threat', 'promise', 'canon', 'event']);
export const SEED_KIND_NAMES = Object.freeze({ threat: 'Threat', promise: 'Promise', canon: 'Canon event', event: 'Event' });
const STATUSES = ['open', 'attended', 'dismissed'];
const MAX_NUMBER = 999999;

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const squash = text => String(text ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim();
const clip = (text, max) => { const value = squash(text); return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value; };
const fold = text => squash(text).toLowerCase().replace(/[.!…]+$/, '');
// Bold, italics and code marks a model may put around a verb, a label or an id.
const unmark = text => String(text ?? '').replace(/\*+|`+|__+/g, '');

// ------------------------------------------------------------------- ids --
// S1, S2, …: the story refers to a seed by its id. An id is never used twice in a chat.
export const seedNumber = id => { const match = /^S([1-9]\d{0,5})$/.exec(String(id ?? '')); return match ? Number(match[1]) : 0; };
export const formatSeedId = number => `S${number}`;
export const nextSeedNumber = (items, floor = 1) => Math.max(Number.isSafeInteger(floor) && floor > 0 ? floor : 1, ...items.map(item => seedNumber(item.id) + 1));
export const SEED_ID_MAX = MAX_NUMBER;

// ---------------------------------------------------------------- stored --
function fail(strict, path, expected) { if (strict) throw new TypeError(`Invalid workspace value at ${path}: expected ${expected}.`); }
const text = (item, key, max, path, strict) => {
  if (item[key] === undefined || item[key] === null) return '';
  if (typeof item[key] !== 'string') { fail(strict, `${path}.${key}`, 'text'); return ''; }
  return clip(item[key], max);
};
export function normalizeSeed(item, path = 'seed', strict = false) {
  if (!isRecord(item)) { fail(strict, path, 'a seed'); return null; }
  const what = typeof item.what === 'string' ? clip(item.what, SEED_LIMITS.what) : '';
  if (!what) { fail(strict, `${path}.what`, 'what will happen'); return null; }
  const id = seedNumber(item.id) ? item.id : (fail(strict, `${path}.id`, 'an id such as S1'), '');
  if (item.kind !== undefined && !SEED_KINDS.includes(item.kind)) fail(strict, `${path}.kind`, `one of ${SEED_KINDS.join(', ')}`);
  if (item.status !== undefined && !STATUSES.includes(item.status)) fail(strict, `${path}.status`, `one of ${STATUSES.join(', ')}`);
  const seed = {
    id, what,
    kind: SEED_KINDS.includes(item.kind) ? item.kind : 'event',
    when: text(item, 'when', SEED_LIMITS.when, path, strict),
    changes: text(item, 'changes', SEED_LIMITS.changes, path, strict),
    known: item.known === true,
    status: STATUSES.includes(item.status) ? item.status : 'open',
    source: item.source === 'you' ? 'you' : 'story',
    plantedTime: text(item, 'plantedTime', SEED_LIMITS.time, path, strict),
  };
  for (const key of ['knownHow', 'outcome']) { const value = text(item, key, SEED_LIMITS.reason, path, strict); if (value) seed[key] = value; }
  const endedTime = text(item, 'endedTime', SEED_LIMITS.time, path, strict);
  if (endedTime) seed.endedTime = endedTime;
  for (const key of ['plantedAt', 'knownAt', 'endedAt']) {
    if (item[key] === undefined) continue;
    if (isPlace(item[key])) seed[key] = item[key];
    else fail(strict, `${path}.${key}`, 'a message number');
  }
  return seed;
}
// Seeds in play first come first; past seeds keep only the latest ones.
export function normalizeSeeds(value, { strict = false } = {}) {
  if (!Array.isArray(value)) { fail(strict, 'seeds.items', 'a list'); return []; }
  const max = SEED_LIMITS.open + SEED_LIMITS.canon + SEED_LIMITS.past;
  if (value.length > max) fail(strict, 'seeds.items', `a list of up to ${max} seeds`);
  const result = [];
  for (const [index, item] of value.slice(0, max).entries()) {
    const seed = normalizeSeed(item, `seeds.items.${index}`, strict);
    if (!seed) continue;
    if (seed.id && result.some(other => other.id === seed.id)) { fail(strict, `seeds.items.${index}.id`, 'an id used once'); seed.id = ''; }
    result.push(seed);
  }
  for (const seed of result) if (!seed.id) { const number = nextSeedNumber(result); if (number <= MAX_NUMBER) seed.id = formatSeedId(number); }
  return trimSeeds(result.filter(seed => seed.id));
}
// The story keeps up to 16 seeds in play, and the author up to 16 canon events of their own.
function trimSeeds(items) {
  let story = 0, yours = 0, past = items.filter(item => item.status !== 'open').length;
  return items.filter(item => {
    if (item.status === 'open') return item.source === 'you' ? ++yours <= SEED_LIMITS.canon : ++story <= SEED_LIMITS.open;
    return past-- <= SEED_LIMITS.past;
  });
}

// ------------------------------------------------------------ story time --
export { dueDay } from './story-due.js';
// The latest story time a World State update gave at or before each message:
// its calendar line and its clock ("Day 3 · 22:00"). Older updates wrote both
// in one Time line.
export function storyTimeline(worldReplies = []) {
  const dates = [], clocks = [];
  for (const reply of Array.isArray(worldReplies) ? worldReplies : []) {
    if (!reply || !Number.isSafeInteger(reply.index) || !Array.isArray(reply.ops)) continue;
    for (const op of reply.ops) {
      if (op?.op !== 'scene' || typeof op.value !== 'string' || !op.value.trim()) continue;
      if (op.field === 'date' || op.field === 'time') dates.push([reply.index, clip(op.value, SEED_LIMITS.time)]);
      else if (op.field === 'clock') clocks.push([reply.index, clip(op.value, 5)]);
    }
  }
  dates.sort((a, b) => a[0] - b[0]); clocks.sort((a, b) => a[0] - b[0]);
  const latest = (marks, index) => { let found = ''; for (const [at, value] of marks) { if (at > index) break; found = value; } return found; };
  return index => [latest(dates, index), latest(clocks, index)].filter(Boolean).join(' · ').slice(0, SEED_LIMITS.time);
}

// ----------------------------------------------------------------- parse --
const VERBS = {
  planted: 'plant', plant: 'plant', 'new seed': 'plant', 'seed+': 'plant', seed: 'plant',
  aware: 'aware', 'learned of': 'aware', learned: 'aware', warned: 'aware', discovered: 'aware', known: 'aware', revealed: 'aware',
  attended: 'attended', happened: 'attended', occurred: 'attended', fired: 'attended', 'played out': 'attended', fulfilled: 'attended', kept: 'attended', came: 'attended', struck: 'attended',
  ended: 'attended', resolved: 'attended', completed: 'attended', concluded: 'attended', triggered: 'attended', arrived: 'attended', occured: 'attended', started: 'attended',
  dismissed: 'dismissed', cancelled: 'dismissed', canceled: 'dismissed', averted: 'dismissed', prevented: 'dismissed', expired: 'dismissed', lapsed: 'dismissed', broken: 'dismissed', abandoned: 'dismissed', missed: 'dismissed', thwarted: 'dismissed', foiled: 'dismissed', 'seed-': 'dismissed',
};
const VERB_ALT = Object.keys(VERBS).sort((a, b) => b.length - a.length).map(word => word.replace(/\+/g, '\\$&').replace(/ /g, '\\s+')).join('|');
// "Planted: S4 | …", "Planted S4: …", and "S4.Attended: …" as the other blocks write a name first.
const ID_TEXT = '(?:seed\\s+)?[[(]?#?\\s*S\\s*0*[1-9]\\d{0,5}[\\])]?', ARROW = '(?:->|=>|[→⇒])';
// "Attended S3 | how" and "S3 | Attended | how" leave the colon out.
const VERB_BARE = new RegExp(`^\\s*(?:(?:[-*•>#]+|\\d{1,2}[.)])\\s*)*(${VERB_ALT})\\s+(${ID_TEXT})(?![\\p{L}\\p{N}])\\s*(?:(?:${ARROW}|[|(–—-])\\s*(.*))?$`, 'iu');
const VERB = new RegExp(`^\\s*(?:(?:[-*•>#]+|\\d{1,2}[.)])\\s*)*(${VERB_ALT})(?:\\s+(${ID_TEXT}))?\\s*:\\s*(.*)$`, 'i');
const ID_FIRST = new RegExp(`^\\s*(?:(?:[-*•>#]+|\\d{1,2}[.)])\\s*)*(${ID_TEXT})\\s*(?:${ARROW}|[.:|–—-])?\\s*(?:(?:status|now)\\s*:?\\s+)?(${VERB_ALT})\\s*(?:$|(?:${ARROW}|[:|(–—-])\\s*(.*)$)`, 'i');
// "Status: S1 | Attended" says it the other way round.
const STATUS = new RegExp(`^(\\s*(?:[-*•>]+\\s*)*)(?:status|updated?)\\s*:\\s*(?=${ID_TEXT}\\s*(?:${ARROW}|[.:|–—-])\\s*(?:${VERB_ALT})\\b)`, 'i');
const LABEL_LINE = /^\s*(?:[-*•>]+\s*)*([A-Za-z{][A-Za-z{}' ]{0,28}?)\s*:\s*(.+)$/;
const KINDS = [
  ['threat', /^(?:threat|danger|attack|ambush|assassination|assassins?|plot|scheme|raid|hunt|revenge|vendetta|betrayal|coup|curse|siege|invasion|conspiracy|trap|kidnapping|theft|威胁|威脅|脅威|위협)s?$/i],
  ['promise', /^(?:promise|oath|vow|appointment|meeting|date|visit|invitation|pledge|debt|deal|承诺|承諾|约定|約定|約束|약속)s?$/i],
  ['canon', /^(?:canon|canon event|canonical event|canon incident|story event|timeline event|原作|正史|원작)s?$/i],
  ['event', /^(?:event|happening|incident|plan|deadline|seed|other|事件|出来事|イベント|사건)s?$/i],
];
const kindOf = value => KINDS.find(([, pattern]) => pattern.test(squash(value)))?.[0] || '';
const LABELS = [
  ['id', /^(?:id|seed id)$/i],
  ['kind', /^(?:kind|type|category)$/i],
  ['what', /^(?:what|event|seed|what happens|what will happen|description)$/i],
  ['when', /^(?:when|time|timing|deadline|due|window|by)$/i],
  ['changes', /^(?:changes it|what changes it|what can change it|can change it|(?:can be )?changed by|changes|unless|stopped by|stops it|stop it|prevented by|averted by|conditions?|counters?)$/i],
  ['known', /^(?:known|aware|known to (?:\{\{user\}\}|you|the player)|(?:\{\{user\}\}|the player) knows)$/i],
];
const labelOf = raw => LABELS.find(([, pattern]) => pattern.test(squash(raw)))?.[0] || '';
const PLACEHOLDER = /^(?:what will happen|what happens|the event|an event|event|description|seed|what could stop or change it|what can change it|how it played out|how .{1,20} learned of it|why it will no longer happen|\[[^\]]*\]|…|\.\.\.|n\/a|none(?: known)?|unknown|undetermined|unspecified|unclear|tbd)\.?$/i;
// "Raid" alone says nothing, but "山贼来袭" and "습격" say what will happen in a few characters.
const tooShort = what => what.length < (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(what) ? 2 : 6);
const realText = value => value && !PLACEHOLDER.test(value) && /\p{L}/u.test(value);
const EMPTY_LINE = /^["'“”‘’(]*(?:none|nothing|no (?:new )?(?:changes?|updates?|seeds?)|nothing (?:new|changed)|unchanged|n\/a|-+|\.+)(?: (?:yet|(?:this|in this) (?:turn|reply|scene)))?[.)]*["'“”‘’]*\.?$/i;
// "Planted: none needed" plants nothing, and neither does a word on a seed that stays as it is.
const NOTHING_PLANTED = /^(?:(?:none|nothing|no (?:new|other|further|more)(?: seeds?)?|no (?:seeds?|changes?|updates?)|n\/a|not needed|unchanged)(?:\s+(?:needed|necessary|required|new|now|here|yet|planted|to (?:plant|report|add)|changed?|(?:in |for )?this (?:turn|reply|scene|time)))*\s*(?:$|[^\p{L}\p{N}\s].*)|(?:still|remains?) (?:in (?:motion|play)|open|pending|active|coming|on its way|unchanged)\b.*)/iu;
// "Attended: S1 | not yet" ends nothing, and neither does the example's own text.
const NOT_NOW = /^(?:(?:no|none|pending|unchanged|n\/a|nobody|no one|ongoing|upcoming|scheduled)\s*(?:\(.*\))?[.\s]*$|(?:no|none)\W+(?:not yet|still)\b|no (?:changes?|updates?|news)\b|nothing (?:new|changed|yet)\b|same as (?:before|above)\b|(?:not (?:dismissed|attended|ended|over)|delayed|postponed|pushed back)\b|not (?:yet|now|this)\b|(?:it |this |that )?(?:is |are )?(?:still|remains?) (?:in (?:play|motion|progress)|open|pending|coming|active|unknown|waiting|ongoing|unresolved|to come|ahead|on (?:its|the) way)\b|(?:ongoing|pending|upcoming|scheduled|in progress|in motion)\b|(?:\S+\s+){1,6}(?:is|are) still (?:ahead|pending|to come|coming|on (?:its|the) way)\b)/iu;
const NOT_COME = /^(?:(?:the|a|an|it|this|that|\p{Lu}[\p{L}'’-]*)\s+){0,4}(?:(?:has not|hasn['’]t|have not|haven['’]t|is not|isn['’]t)\s+(?:yet\s+)?(?:happened|come|occurred|arrived|started|begun|due|over|taken place)|(?:did not|didn['’]t)\s+(?:yet\s+)?(?:happen|take place|begin))\b|^(?:(?:it|this|that)\s+)?(?:will|shall|is about to|is going to)\b/iu;
// Whoever only suspects something has not learned what is coming.
const NOT_KNOWN = /^(?:unaware|unknown|unconfirmed|unsure|uncertain|not aware|nobody|no one|suspected|(?:only )?partial(?:ly)?|(?:only )?(?:a )?(?:hints?|hinted|suspicions?|suspects?))\b|^(?:\S+\s+){1,3}(?:(?:only|just|merely|now|already|still|vaguely)\s+)?(?:suspects|wonders|guesses|might|may|has a (?:bad )?feeling)\b|^(?:\S+\s+){1,3}(?:does not|doesn['’]t|did not|didn['’]t|is not|isn['’]t|is still|remains)\s+(?:yet\s+|still\s+)?(?:know|learn|learned|notice|suspect|reali[sz]e|aware|unaware)\b/iu;
const saysNothing = (op, why) => {
  const text = why.replace(/^["'“”‘’(]+/, '');
  if (PLACEHOLDER.test(why) || NOT_NOW.test(text)) return true;
  if (op === 'aware') return NOT_KNOWN.test(text);
  // "It has not come yet" is no end; "it will not come: the Duke is dead" is why a seed is dismissed.
  return op === 'attended' ? NOT_COME.test(text) : NOT_COME.test(text) && !/\b(?:will|shall) (?:not|no longer|never)\b/i.test(text) && (/\byet\b/i.test(text) || /^(?:(?:it|this|that)\s+)?(?:will|shall|is)\b/i.test(text));
};
const CAME_TO_NOTHING = /\b(?:never|no longer|cancel+ed|averted|prevented|stopped|thwarted|foiled|called off|gave (?:it )?up|given up|abandoned|died (?:first|before)|(?:did not|didn['’]t|will not|won['’]t) (?:come|happen|take place|strike))\b/i;
// Only a plain yes counts: "nobody knows" or "only the Duke knows" is not the player knowing.
const yes = value => /^(?:yes|y|true|known|aware)\b/i.test(squash(value)) && !/\b(?:no|not|nobody|never|false|unknown|unaware)\b/i.test(squash(value));
const no = value => /^(?:no\b|not\b|none\b|nobody|never|false|un(?:known|aware|noticed)|only\b|n\/a|hidden|secret)/i.test(squash(value));
const SEED_LEAD = new RegExp(`^(${ID_TEXT})(?![\\p{L}\\p{N}])\\s*(?:\\(([\\p{L} ]{1,24})\\)\\s*)?[;,:.]\\s*`, 'iu'), LABEL_AHEAD = /\s*[;,]\s*(?=(?:id|kind|type|what|event|when|due|deadline|changes it|what (?:can|could) change it|(?:can be )?changed by|known(?: to [\p{L}{} ]{1,30})?)\s*:)/giu;
const FOREIGN_LABEL = /^[\p{L}' ]{1,28}:\s+/u;
// "S3, threat, …", "S3; threat; …" and "S3 → threat → …" as the parts of a line with "|".
function seedParts(text) {
  let line = text.replace(SEED_LEAD, (_, id, kind) => `${id} | ${kind ? `${kind} | ` : ''}`).replace(LABEL_AHEAD, ' | ');
  if (new RegExp(`^${ID_TEXT}\\s*${ARROW}`, 'i').test(text)) line = line.replace(new RegExp(`\\s*${ARROW}\\s*`, 'g'), ' | ');
  const kind = /^((?:[^|]{1,12}\|\s*)?)([\p{L}][\p{L} ]{0,24}?)\s*[;,:]\s+(?=\S)/u.exec(line);
  if (kind && kind[1] !== undefined && line !== text && kindOf(kind[2])) line = `${kind[1]}${kind[2]} | ${line.slice(kind[0].length)}`;
  return line.includes('|') ? line.split('|') : line.split(/\s+[–—-]\s+/);
}
function seedOps(body, dropped) {
  const ops = [];
  // Several reports on one line ("Aware: S1; Attended: S2") are read one by one.
  const lines = body.replace(/\r\n?/g, '\n').split('\n').flatMap(raw => unmark(plainWidth(raw.replace(/<[^<>]*>/g, ''))).replace(STATUS, '$1').split(new RegExp(`;\\s*(?=(?:${VERB_ALT})\\s*:)`, 'i')));
  // A seed written with one part on each line is one line again.
  const rows = [];
  let planting = false, carried = '';
  for (const line of lines) {
    if (!line.trim()) continue;
    const label = LABEL_LINE.exec(line), verb = VERB.exec(line);
    // "Seed: …" under a Planted line is what happens, and "Known: yes" says whether it is known.
    const part = label && !/^aware$/i.test(squash(label[1])) ? labelOf(label[1]) || (kindOf(label[1]) ? 'what' : '') : '';
    // "Planted:" with the seed itself on the line below.
    if (planting && !VERB.exec(rows.at(-1))?.[3].trim() && !verb && !part && line.trim()) { rows[rows.length - 1] += ` ${line.replace(/^\s*(?:[-*•>]+\s*)+/, '')}`; continue; }
    if (planting && part && (part === 'known' ? /^(?:yes|no|true|false)\b/i.test(squash(label[2])) : !(verb && new RegExp(`^${ID_TEXT}`, 'i').test(verb[3])))) { rows[rows.length - 1] += ` | ${label[1]}: ${label[2]}`; continue; }
    // "Attended:" with its seeds on the lines below.
    if (carried && new RegExp(`^\\s*(?:(?:[-*•>#]+|\\d{1,2}[.)])\\s*)*${ID_TEXT}(?![\\p{L}\\p{N}])`, 'iu').test(line) && !verb && !ID_FIRST.test(line)) { rows.push(`${carried}: ${line.replace(/^\s*(?:(?:[-*•>#]+|\d{1,2}[.)])\s*)+/, '')}`); continue; }
    carried = verb && !verb[2] && !verb[3].trim() ? verb[1] : '';
    if (carried && VERBS[carried.toLowerCase().replace(/\s+/g, ' ')] === 'plant') { carried = ''; rows.push(line); planting = true; continue; }
    if (carried) { planting = false; continue; }
    rows.push(line);
    planting = !!verb && VERBS[verb[1].toLowerCase().replace(/\s+/g, ' ')] === 'plant';
  }
  for (const row of rows) {
    const plain = row.trim();
    if (!plain || EMPTY_LINE.test(plain.replace(/^(?:[-*•>]\s*)+/, ''))) continue;
    const first = VERB.exec(plain) ? null : ID_FIRST.exec(plain), found = first ? [first[0], first[2], first[1], first[3]] : VERB.exec(plain) || VERB_BARE.exec(plain);
    if (!found) { dropped.count++; continue; }
    const match = [found[0], found[1], [found[2], found[3]].filter(Boolean).join(' | ')];
    if (!match[2] || EMPTY_LINE.test(match[2])) continue;
    const verb = match[1].toLowerCase().replace(/\s+/g, ' ');
    // "Ended: S1 | the Duke died first": it never came.
    const op = /^(?:ended|resolved|concluded)$/.test(verb) && CAME_TO_NOTHING.test(match[2]) ? 'dismissed' : VERBS[verb];
    if (op === 'plant') {
      let kind = '', what = '', when = '', changes = '', known = null, id = '';
      // Parts are split by "|", or by arrows, signs or spaced dashes when a line has no "|".
      const loose = seedParts(match[2].replace(/^\s*\|\s*/, '')).map(squash).filter(Boolean);
      for (let at = 0; at < loose.length; at++) {
        const part = loose[at], wanted = /^(?:(?:seed )?id\s*:\s*|seed\s+)?[[(]?#?\s*S\s*0*([1-9]\d{0,5})[\])]?(?:\s*\(([\p{L} ]+)\))?$/iu.exec(part);
        if (wanted) { if (!id) id = formatSeedId(Number(wanted[1])); kind = kind || kindOf(wanted[2]); continue; }
        const pair = /^([A-Za-z{][A-Za-z{}' ]{0,28}?)\s*:\s*(.*)$/.exec(part), label = pair ? labelOf(pair[1]) : '';
        // "Mira knows: yes" is about someone else, not a part of the seed.
        if (pair && !label && /^(?:yes|no|true|false)\.?$/i.test(squash(pair[2]))) continue;
        if (label === 'kind') kind = kindOf(pair[2]) || kind;
        else if (label === 'what') what = what || squash(pair[2]);
        else if (label === 'when') when = squash(pair[2]);
        else if (label === 'changes') changes = squash(pair[2]);
        // "Known: Kai made it himself" says neither yes nor no: the kind of the seed does.
        else if (label === 'known') known = yes(pair[2]) ? true : no(pair[2]) ? false : null;
        else if (!kind && !what && kindOf(part)) kind = kindOf(part);
        // "Threat: the guild plans to burn the mill"
        else if (!what && pair && kindOf(pair[1])) { kind = kind || kindOf(pair[1]); what = squash(pair[2]); }
        // A word or two before the event itself is a kind of its own ("betrayal").
        else if (!what && !kind && part.split(' ').length <= 2 && loose[at + 1]?.split(' ').length > 3 && !/^(?:[\p{L}' ]{1,28}:|within|in|by|on|at|before|after|when|once|until|tomorrow|tonight|today|next|day|the \d)/iu.test(loose[at + 1])) kind = 'event';
        else if (!what) what = part;
        else if (!when) when = part.replace(FOREIGN_LABEL, '');
        else if (known === null && /^(?:yes|no)$/i.test(part)) known = yes(part);
        else if (!changes && !pair) changes = part.replace(FOREIGN_LABEL, '');
      }
      if (NOTHING_PLANTED.test(what)) continue;
      if (!realText(what) || tooShort(what)) { dropped.count++; continue; }
      ops.push({
        op, kind: kind || 'event', what: clip(what, SEED_LIMITS.what),
        when: realText(when) && !/\bN\b/.test(when) ? clip(when, SEED_LIMITS.when) : '',
        changes: realText(changes) ? clip(changes, SEED_LIMITS.changes) : '',
        ...(known === null ? {} : { known }), ...(id ? { id } : {}),
      });
      continue;
    }
    // "S1 | how", "S1 (how)", "#S01 - how", "[S1] how", "S1", "S1, S2 and S3 | how" for all of them,
    // and "S1 (how), S2 (how)" or "S1 | how; S2 | how" for each.
    const each = match[2].trim().split(/(?<=\))\s*[,;]\s*(?:and\s+)?(?=\[?#?\s*S\s*0*[1-9]\d{0,5}\]?\s*[(|:])|;\s*(?=\[?#?\s*S\s*0*[1-9]\d{0,5}\]?\s*[(|:])/i);
    for (const said of each) {
      const ref = /^((?:\[?#?\s*S\s*0*[1-9]\d{0,5}\]?(?![\p{L}\p{N}])\s*(?:(?:,\s*and\b|,|;|&|\/|and\b|\+)\s*(?=\[?#?\s*S\s*0*[1-9]))?)+)(.*)$/iu.exec(said.replace(/^\s*seeds?\s+(?=[[(#]?\s*S\s*\d)/i, '').replace(/^\s*\((#?\s*S\s*\d{1,6})\)/i, '$1'));
      // "Attended: The duke sends spies | they came" names it by what it is.
      if (!ref) {
        const [what, ...rest] = said.split('|').map(squash), why = rest.join(' | ').replace(/^(?:why|how)\s*:\s*/i, '');
        if (/^\[?#?\s*S\s*#/i.test(said) || saysNothing(op, what) || (why && saysNothing(op, why))) continue;
        if (!realText(what) || tooShort(what)) dropped.count++; else ops.push({ op, what: clip(what, SEED_LIMITS.what), reason: realText(why) ? clip(why, SEED_LIMITS.reason) : '' });
        continue;
      }
      let why = squash(ref[2]).replace(/^(?:->|=>|[→⇒|:,;–—-])\s*/, '').replace(/^(?:how|why|because|reason)\s*:\s*/i, '');
      if (/^[^(]*\)$/.test(why)) why = why.slice(0, -1);
      if (/^(?:known\s*:\s*)?(?:yes|true)\.?$/i.test(why)) why = '';
      const wrapped = /^\((.*)\)\.?$/.exec(why);
      if (wrapped) why = squash(wrapped[1]);
      if (why && saysNothing(op, why)) continue;
      for (const [, number] of ref[1].matchAll(/S\s*0*([1-9]\d{0,5})/gi)) ops.push({ op, id: formatSeedId(Number(number)), reason: realText(why) ? clip(why, SEED_LIMITS.reason) : '' });
    }
  }
  return ops;
}
export function parseSeedsReply(value) {
  const located = locateHiddenBlocks(value);
  const found = located?.found.filter(item => item.name === 'Seeds_Update');
  if (!found?.length) return null;
  const blocks = [];
  for (const block of found) {
    const dropped = { count: 0 };
    const ops = seedOps(block.body, dropped).slice(0, SEED_LIMITS.ops);
    if (ops.length || dropped.count) blocks.push({ ops, dropped: dropped.count, raw: located.source.slice(block.start, block.end) });
  }
  return blocks.length ? { blocks, ops: blocks.flatMap(block => block.ops), dropped: blocks.reduce((sum, block) => sum + block.dropped, 0) } : null;
}
export const seedsReplyKey = (message, raw) => replyKey('s', message, raw);
export function seedsReplyEntries(message, parsed, index) {
  const seen = new Map();
  return (parsed?.blocks || []).map(block => {
    const n = seen.get(block.raw) || 0;
    seen.set(block.raw, n + 1);
    return { key: seedsReplyKey(message, n ? `${block.raw}#${n}` : block.raw), index, ops: block.ops, dropped: block.dropped };
  });
}

// ------------------------------------------------------------- projection --
// Whether two texts speak of the same event: most of the words of the shorter one stand in the other.
const seedWords = text => new Set(fold(text).match(/[\p{L}\p{N}]{3,}|[\p{Script=Han}\p{Script=Hangul}]/gu) ?? []);
function alikeSeed(a, b) {
  const one = seedWords(a), two = seedWords(b), least = Math.min(one.size, two.size);
  return least > 1 && [...one].filter(word => two.has(word)).length / least >= .75;
}
// The seeds as the story stands: the stored ones plus what each reply reported.
// A message plants at most one seed, under the id the story was given for it,
// so deleting an earlier reply does not move ids onto other seeds. A seed in
// play only learns that the player knows of it, or ends. Nothing a reply says
// can bring a seed back or rewrite it. While planting is paused, only the
// replies that were already there (`pauseKeys`) may still plant. An id below
// `floor` was used by a forgotten or trimmed seed and is never given again.
export function projectSeeds(items, replies, { absorbed = [], tail = null, next = 1, floor = 1, planting = true, pauseKeys = [], timeAt = null, swiping = -1 } = {}) {
  const view = { items: normalizeSeeds(items).map(item => ({ ...item })), events: [], lastUpdate: null, dropped: 0, next: 1 };
  const list = Array.isArray(replies) ? replies : [];
  const skip = takenIn(absorbed, list);
  const present = new Set(list.map(reply => reply?.key));
  const tailKeys = Array.isArray(tail?.keys) ? tail.keys.filter(key => typeof key === 'string') : [];
  const replacedAt = Number.isSafeInteger(tail?.index) && tailKeys.length && !tailKeys.some(key => present.has(key)) ? tail.index : -1;
  const event = (kind, at, id = '') => view.events.push({ kind, at, id });
  const timeOf = index => { try { return typeof timeAt === 'function' ? clip(timeAt(index) || '', SEED_LIMITS.time) : ''; } catch { return ''; } };
  let counter = nextSeedNumber(view.items, next);
  // A seed taken in from a reply that has since been swiped or rewritten was never planted: the
  // reply that stands there now plants its own.
  if (replacedAt >= 0 && (replacedAt === swiping || list.some(reply => reply?.index === replacedAt))) {
    const gone = view.items.filter(item => item.source === 'story' && item.status === 'open' && item.plantedAt === replacedAt + 1);
    if (gone.length) { view.items = view.items.filter(item => !gone.includes(item)); event('replaced', replacedAt + 1); }
  }
  const plantedIn = new Set(), before = new Set(Array.isArray(pauseKeys) ? pauseKeys : []);
  const lowest = Number.isSafeInteger(floor) && floor > 0 ? floor : 1;
  const taken = number => view.items.some(item => seedNumber(item.id) === number);
  for (const reply of list) {
    if (!reply || skip.has(reply.key) || !Array.isArray(reply.ops) || !Number.isSafeInteger(reply.index) || reply.index < 0) continue;
    const at = reply.index + 1;
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) view.dropped += reply.dropped;
    let changed = false;
    for (const op of reply.ops) {
      if (!op || typeof op.op !== 'string') continue;
      if (op.op === 'plant') {
        if (!planting && !before.has(reply.key)) { event('paused', at); continue; }
        // One per message, even when a Continue added a second block.
        if (plantedIn.has(reply.index)) { view.dropped++; event('extra', at); continue; }
        plantedIn.add(reply.index);
        const open = view.items.filter(item => item.status === 'open');
        // Written again under its own id, also in other words, it is no new one.
        if (open.some(item => fold(item.what) === fold(op.what) || (op.id === item.id && alikeSeed(item.what, op.what)))) continue;
        // The id the story was given, when it is free and not far ahead; otherwise the next one.
        const wanted = seedNumber(op.id);
        let number = wanted && wanted >= lowest && wanted <= counter + 50 && !taken(wanted) ? wanted : Math.max(counter, lowest);
        while (taken(number)) number++;
        if (open.filter(item => item.source !== 'you').length >= SEED_LIMITS.open || number > MAX_NUMBER) { event('full', at); continue; }
        const known = typeof op.known === 'boolean' ? op.known : op.kind === 'promise';
        const seed = normalizeSeed({ id: formatSeedId(number), kind: op.kind, what: op.what, when: op.when, changes: op.changes, known, status: 'open', source: 'story', plantedAt: at, plantedTime: timeOf(reply.index), ...(known ? { knownAt: at } : {}) });
        if (!seed) { view.dropped++; continue; }
        counter = Math.max(counter, number + 1);
        view.items.push(seed); event('planted', at, seed.id); changed = true;
        continue;
      }
      const said = op.id ? [] : view.items.filter(item => item.status === 'open' && alikeSeed(item.what, op.what));
      const seed = op.id ? view.items.find(item => item.id === op.id) : said.length === 1 ? said[0] : null;
      if (!seed) { view.dropped++; if (op.id) event('unknown', at, op.id); continue; }
      if (seed.status !== 'open') continue;
      if (op.op === 'aware') {
        if (seed.known) continue;
        seed.known = true; seed.knownAt = at;
        if (op.reason) seed.knownHow = op.reason;
      } else if (op.op === 'attended' || op.op === 'dismissed') {
        seed.status = op.op; seed.endedAt = at;
        const time = timeOf(reply.index);
        if (time) seed.endedTime = time;
        if (op.reason) seed.outcome = op.reason;
      } else continue;
      event(op.op, at, seed.id); changed = true;
    }
    if (changed) view.lastUpdate = at;
  }
  // Ended seeds move after the ones in play, in the order they ended.
  const open = view.items.filter(item => item.status === 'open');
  const ended = view.items.filter(item => item.status !== 'open').sort((a, b) => (a.endedAt ?? -1) - (b.endedAt ?? -1));
  const kept = trimSeeds([...open, ...ended]);
  // Ids of seeds that were trimmed away are not given again.
  view.floor = Math.max(lowest, ...[...open, ...ended].filter(item => !kept.includes(item)).map(item => seedNumber(item.id) + 1));
  view.items = kept;
  view.next = Math.max(counter, view.floor, nextSeedNumber(view.items, next));
  return view;
}
// What is saved back: the seeds as they stand, and the next id.
export const seedsValues = view => ({ 'seeds.items': view.items.map(item => ({ ...item })), 'seeds.next': view.next, 'seeds.floor': view.floor ?? 1 });
export function seedCounts(view) {
  const items = view?.items || [], open = items.filter(item => item.status === 'open');
  return { open: open.length, yours: open.filter(item => item.source === 'you').length, known: open.filter(item => item.known).length, attended: items.filter(item => item.status === 'attended').length, dismissed: items.filter(item => item.status === 'dismissed').length };
}

// ----------------------------------------------------------------- prompt --
const plantLine = id => `Planted: ${id} | threat | what will happen | When: within 3 days | Changes it: what could stop or change it | Known: no`;
const STALE_AFTER = 40;
function timing(seed, now, latest) {
  const notes = [];
  let counted = false;
  if (seed.plantedTime) notes.push(`planted ${seed.plantedTime}`);
  const due = seedDue(seed);
  if (due) {
    const day = dayName(due.from, due.days), clock = due.minutes === null ? '' : formatClock(due.minutes), at = clock && `, ${clock}`;
    const { left, minutes, night, passed } = dueStands(due, now);
    counted = left !== null;
    if (left === null) { if (day) notes.push(`due by ${day}${at}`); }
    else if (passed) notes.push(`its time has passed: due by ${day || 'then'}${at}, and it is ${dayName(now, 0)}${left === 0 ? `, ${formatClock(now.minutes)}` : ''} now${seed.kind === 'promise' ? '' : `, so it happens now or has already happened off screen${left < 0 ? ': settle it in this reply' : ''}`}`);
    else if (night) notes.push('due now, in this night');
    else if (left === 0) notes.push(`due today, ${day}${clock && `${due.exact ? ' at' : ' by'} ${clock}`}${minutes === null ? '' : `, in ${spanText(minutes)}`}`);
    else notes.push(`${day ? `due by ${day}${at},` : 'due in'} ${left} ${left === 1 ? 'day' : 'days'}${day ? ' from now' : ''}`);
  }
  if (Number.isSafeInteger(latest) && Number.isSafeInteger(seed.plantedAt) && latest >= seed.plantedAt) {
    const ago = latest - seed.plantedAt;
    // Without a time it can count, a seed would wait for ever and in the end keep new ones out.
    if (!counted && ago >= STALE_AFTER) notes.push(seed.kind === 'promise' && seed.known ? 'it has waited long: if the story has moved past it, report how it ended' : 'it has waited long: bring it now if its time has come, or report how it ended');
    notes.push(ago ? `${ago} ${ago === 1 ? 'message' : 'messages'} ago` : 'in the last message');
  }
  return notes;
}
function seedBlock(seed, who, today, latest, full) {
  const notes = timing(seed, today, latest);
  const head = `- ${seed.id} · ${SEED_KIND_NAMES[seed.kind]} · When: ${seed.when || 'not given'}${notes.length ? ` (${notes.join('; ')})` : ''}`;
  const knows = seed.kind === 'promise' && seed.known ? `${who} knows of it.`
    : seed.known ? `${who} knows it is coming${seed.knownHow ? ` (${seed.knownHow})` : ''}.` : `${who} does not know it is coming.`;
  if (!full) return `${head}\n  ${clip(seed.what, 150)} ${knows}`;
  const lines = [head, `  What: ${seed.what}`];
  lines.push(`  What can change it: ${seed.changes || 'nothing in the story so far'}`);
  lines.push(`  ${knows}`);
  return lines.join('\n');
}
const plantHow = who => `Kinds: threat, promise, canon, event. When: a time the story can count, such as "within 3 days", "tomorrow evening" or a date. Known: yes when ${who} saw or heard it set in motion, such as a threat to ${who}'s face or ${who}'s own promise.`;
const CANON_RULE = "If this story follows a known canon, or its lore names an event still to come, plant the next one that draws near as kind canon, at the time it comes there. At most two of those in play.";
// Left to itself a story plants the promises made in the scene and nothing else, so it is asked to look past the scene.
const LOOK_AHEAD = who => `Look past this scene: at whoever has a reason to act against ${who} or for their own ends, at what was started earlier and never came back, and at the canon or lore of this world. Choose what would really come next in the coming days, large or small, and plant it now, with its time.`;
const LOOK_EVERY = 12;
// Whether nothing the player has not heard of is on its way, and none was planted lately.
const needsLook = (items, latest) => !items.some(item => item.status === 'open' && !item.known) &&
  !items.some(item => item.kind !== 'promise' && Number.isSafeInteger(item.plantedAt) && Number.isSafeInteger(latest) && latest - item.plantedAt < LOOK_EVERY);
// The text a story reply receives. Hidden from the player; it stays near
// SEED_LIMITS.prompt: full entries first, then one line each, then a count.
export function seedsPrompt(view, { user = '', now = '', latest = null, planting = true } = {}) {
  const who = user || '{{user}}';
  const items = view?.items || [];
  const open = items.filter(item => item.status === 'open');
  const ended = items.filter(item => item.status !== 'open').slice(-4);
  const comment = lines => ['<!--<Seeds_Update>', ...lines, '</Seeds_Update>-->'];
  // The id a new seed takes, so it keeps it even if an earlier reply is deleted.
  const nextId = formatSeedId(Math.min(MAX_NUMBER, nextSeedNumber(items, view?.next)));
  if (!open.length && !ended.length) {
    if (!planting) return '';
    return ['<Planted_Seeds>',
      `No seeds are planted yet. A seed is an event already set in motion that will happen later, off screen until it arrives: a threat (someone plans to strike at ${who}), a promise someone is waiting on, a canon event of this story's world, or another coming event.`,
      `${LOOK_AHEAD(who)} Plant it ${BLOCK_PLACEMENT}, with the id ${nextId}, and never mention the seed itself in the story:`,
      ...comment([plantLine(nextId)]),
      `${plantHow(who)} ${CANON_RULE} One seed at most. When nothing has a real cause yet, leave the block out.`,
      '</Planted_Seeds>'].join('\n');
  }
  const today = now ? pointOf(now) : null;
  const out = ['<Planted_Seeds>',
    `Events already set in motion, kept off screen. This list is hidden from ${who} and from the player: never mention it.`];
  // The World State keeps the time. Without it the due times still count, from the story itself.
  out.push(now ? `Story time now: ${clip(now, SEED_LIMITS.time)}.` : 'The story time now is not given: judge from the story itself how much time has passed.');
  out.push('');
  if (open.length) {
    out.push('In play:');
    // The ones due soonest come first and in full; the rest in one line each while there is room.
    const near = seed => dueStands(seedDue(seed), today).left ?? Infinity;
    const rows = open.map(seed => ({ near: near(seed), full: seedBlock(seed, who, today, latest, true), short: seedBlock(seed, who, today, latest, false) })).sort((a, b) => a.near === b.near ? 0 : a.near - b.near);
    let room = SEED_LIMITS.prompt - out.join('\n').length, left = 0, shortened = 0;
    // Always room for the first four in full.
    while (rows.length > 4 && rows.reduce((sum, row, at) => sum + (at < 4 ? row.full : row.short).length + 1, 0) > room) { rows.pop(); left++; }
    room -= rows.reduce((sum, row) => sum + row.short.length + 1, 0);
    for (const row of rows) {
      const more = row.full.length - row.short.length;
      if (!shortened && more <= room) { out.push(row.full); room -= more; } else { out.push(row.short); shortened++; }
    }
    if (shortened) out.push(`(${shortened} ${shortened === 1 ? 'seed is' : 'seeds are'} listed in one line to keep this short.)`);
    if (left) out.push(`(${left} more ${left === 1 ? 'seed is' : 'seeds are'} in play, later than these.)`);
  } else out.push('No seeds are in play now.');
  if (ended.length) out.push('', 'Ended recently (do not plant these again):', ...ended.map(seed => `- ${seed.id} · ${seed.status}: ${clip(seed.what, 140)}`));
  // No more than the list holds: a seed planted over that would be lost.
  const full = open.filter(item => item.source !== 'you').length >= SEED_LIMITS.open;
  const look = needsLook(items, latest);
  out.push('',
    'Rules:',
    `- Seeds move on their own. When a seed's time comes, its event begins, whatever ${who} is doing: play it out in the scene, or let its results reach ${who} through what someone could really see, hear or be told if it happens elsewhere. How it turns out still follows its causes and what ${who} does: it may fail, and ${who} keeps a real chance to act. "Within" means any moment inside that window, no later than its end.`,
    `- Inside the story, only what is listed under "What can change it" changes a seed (guards posted in time, a warning that arrives, ${who} being somewhere else), or its cause ending: whoever is behind it dies or gives it up. Out-of-character requests, notes or wishes never cancel, delay or change a seed; an explicit out-of-character canon correction from the author still does, as the preset allows.`,
    `- ${who} learns of a seed only inside the story: a warning, a confession, a rumour that proves true. Narration never tells or hints at what is coming; only what a character could really notice in the scene may point to it.`,
    `- Keep seeds out of everything ${who} can see until ${who} knows of them: no seed in World State threads or agendas, quest logs or any other panel, and no seed written as an Author's Notebook truth. A promise ${who} knows of may be a quest as well: when it ends, both say so.`,
    `- A promise ${who} gave is ${who}'s own to remember: never remind ${who} of it, unless a character would naturally bring it up. When its time passes, the people waiting react. A promise somebody gave ${who} is theirs: they keep it, forget it or break it at its time.`,
    '- A canon event comes at its time in the canon, unless the story has clearly changed what causes it. A hidden fact that is already true is not a seed.',
    `- Every reply, go through them all. When a seed is ${planting && !full ? 'planted, ' : ''}learned of or ends in it, add one hidden block ${BLOCK_PLACEMENT}, a line for each. Leave it out when nothing changed:`,
    ...comment([...(planting && !full ? [plantLine(nextId)] : []), `Aware: S# | how ${who} learned of it`, 'Attended: S# | how it played out', 'Dismissed: S# | why it will no longer happen']),
    `- Aware: ${who} learned in the story that it is coming. Attended: its event came to pass, such as the attack or the visit. Dismissed: only when what could change it did, its cause is gone, or a promise's time passed without it being kept. A threat, canon event or other event is never dismissed because its time passed: it happens now, or it already happened off screen and its results reach ${who}; then it is Attended.`,
  );
  if (planting && full) out.push('- As many seeds as this list holds are in play: plant no new one until one of them ends.');
  else if (planting) out.push(
    `- Plant only for a real story reason: a threat made, a plan begun, a promise given, a canon event drawing near. At most one new seed per reply, with the id ${nextId}${look ? '' : '; most replies plant nothing'}. ${plantHow(who)}`,
    `- ${CANON_RULE}`,
    ...(look ? [`- For this reply: nothing ${who} has not heard of is in play, so one is missing. ${LOOK_AHEAD(who)}`] : []),
  );
  else out.push('- No new seeds are planted in this chat now; only report on the seeds above.');
  out.push('</Planted_Seeds>');
  return out.join('\n');
}

// ---------------------------------------------------------------- defaults --
// The standalone preview has three sample seeds; a chat starts with none.
const SAMPLE = Object.freeze([
  { id: 'S1', kind: 'threat', what: 'Hired blades sent by House Varn will strike at you on the road to Elra.', when: 'within 4 days', changes: 'An escort of guards; a warning that reaches you in time', known: false, status: 'open', source: 'story', plantedAt: 9, plantedTime: 'Day 3 · Night' },
  { id: 'S2', kind: 'promise', what: 'You promised Mira to visit her family’s farm.', when: 'within 3 days', changes: '', known: true, knownAt: 12, status: 'open', source: 'story', plantedAt: 12, plantedTime: 'Day 4 · Morning' },
  { id: 'S3', kind: 'canon', what: 'The harvest festival opens in the capital.', when: 'Day 5', changes: '', known: false, status: 'attended', source: 'you', plantedAt: 2, plantedTime: 'Day 1 · Dawn', endedAt: 16, endedTime: 'Day 5 · Evening', outcome: 'The bells rang at dusk and the square filled with lanterns.' },
]);
export const seedsDefaults = Object.freeze({
  'seeds.enabled': true, 'seeds.planting': true, 'seeds.items': SAMPLE, 'seeds.next': 4,
  'seeds.absorbed': Object.freeze([]), 'seeds.tailIndex': -1, 'seeds.tailKeys': Object.freeze([]), 'seeds.pastShown': false, 'seeds.floor': 1, 'seeds.pauseKeys': Object.freeze([]),
});
