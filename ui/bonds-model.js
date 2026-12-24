// Bonds: how each other character feels about the player, carried between
// story replies. The story reports a change and its reason in a hidden
// <Bonds_Update> block; this model decides how much of it counts, so feelings
// grow at a believable pace whatever the story asks for:
// - each field has a pace (slow, steady, quick) with a most-per-reply step;
// - each field has a budget over about the last ten replies, so steady small
//   gains cannot stack up scene after scene;
// - the higher a meter already is, the less a rise moves it;
// - drops may be larger than rises: trust is lost faster than it is built;
// - a "major" turning point may go further, once in a long while;
// - a change without a reason does not count.
// Pure: no DOM, no host. The workspace and the native prompt slot both use it.
import { BLOCK_PLACEMENT, locateHiddenBlocks, plainWidth, replyKey, takenIn } from './reply-blocks.js';
import { isPlayerName, presentNames, sameName } from './world-model.js';
import { isDescribed, namedBlocks, nameBook, nameLine, namingRule, underName } from './story-names.js';
import { compareNames } from './family-names.js';

export const BONDS_KEY = /^b[0-9a-f]{16}$/;
export const BONDS_ABSORBED_MAX = 20000;
export const BONDS_LIMITS = Object.freeze({ people: 40, log: 300, keep: 40, fields: 24, ops: 48, name: 80, field: 40, reason: 160, text: 80, shown: 12, recent: 3 });
// Steps and budgets are for a 0-100 meter; a meter with another maximum scales them.
// Drops are larger than rises: feelings are lost faster than they are built.
export const PACES = Object.freeze({
  slow: Object.freeze({ label: 'Slow', rise: 2, riseBudget: 6, drop: 5, dropBudget: 15 }),
  steady: Object.freeze({ label: 'Steady', rise: 3, riseBudget: 10, drop: 8, dropBudget: 24 }),
  quick: Object.freeze({ label: 'Quick', rise: 6, riseBudget: 18, drop: 12, dropBudget: 36 }),
});
// A turning point the story marks major may move this many steps, once in a while, past the budget.
export const MAJOR_STEPS = Object.freeze({ rise: 2, drop: 3 });
// Starting numbers from a shared history reach at most this share of a meter.
export const KNOWN_CEILING = 0.8;
// Chat messages, so about ten story replies with the player's turns between them.
export const BONDS_WINDOW = 20;
export const MAJOR_COOLDOWN = 40;
const LIMIT_KINDS = ['cap', 'budget', 'top', 'cooldown', 'range'];

const squash = text => String(text ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim();
const clip = (text, size) => { const clean = squash(text); return clean.length > size ? clean.slice(0, size - 1).trimEnd() + '…' : clean; };
const folded = text => squash(text).toLowerCase().replace(/^(?:the|a|an)\s+/, '');
// The same few names are compared thousands of times in a long chat, so what each reads as is kept.
const folds = new Map();
const fold = text => {
  if (typeof text !== 'string' || text.length > 200) return folded(text);
  let known = folds.get(text);
  if (known === undefined) { if (folds.size > 5000) folds.clear(); folds.set(text, known = folded(text)); }
  return known;
};
const words = text => fold(text).split(/[^\p{L}\p{N}'-]+/u).filter(Boolean);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const round1 = number => Math.round(number * 10) / 10;
const finite = value => typeof value === 'number' && Number.isFinite(value);

// Fields people usually build slowly, and ones that flare and fade.
const DEFAULT_PACE = { affection: 'slow', trust: 'slow', respect: 'slow', loyalty: 'slow', reputation: 'slow', friendship: 'slow', love: 'slow',
  desire: 'steady', fear: 'steady', grudge: 'steady', suspicion: 'steady', rivalry: 'steady', tension: 'quick', anger: 'quick', irritation: 'quick' };
const hasPace = pace => typeof pace === 'string' && Object.hasOwn(PACES, pace);
export const paceOf = field => hasPace(field?.pace) ? field.pace : (Object.hasOwn(DEFAULT_PACE, fold(field?.label)) ? DEFAULT_PACE[fold(field?.label)] : 'steady');

// The Bonds fields as tracked: meters and numbers move at a pace; text and
// list fields are set as written.
export function bondFields(fields) {
  const result = [], seen = new Set();
  for (const field of Array.isArray(fields) ? fields : []) {
    if (!isRecord(field) || typeof field.label !== 'string' || !squash(field.label) || seen.has(fold(field.label))) continue;
    seen.add(fold(field.label));
    const type = ['meter', 'number', 'text', 'list'].includes(field.type) ? field.type : 'meter';
    const max = type === 'meter' ? Math.max(1, finite(field.max) ? field.max : 100) : null;
    const start = type === 'meter' ? Math.max(0, Math.min(max, finite(field.start) ? field.start : 0)) : type === 'number' ? (finite(field.start) ? field.start : 0) : String(field.start ?? '');
    result.push({ label: clip(field.label, BONDS_LIMITS.field), type, max, start, pace: paceOf(field) });
    if (result.length >= BONDS_LIMITS.fields) break;
  }
  return result;
}
const numeric = field => field.type === 'meter' || field.type === 'number';
const findField = (fields, label) => fields.find(field => fold(field.label) === fold(label));

// ---------------------------------------------------------------- stored --
function fail(strict, path, expected) { if (strict) throw new Error(`Invalid workspace value at ${path}: expected ${expected}.`); }
const LOG_KINDS = ['change', 'known', 'set', 'edit'];
// The pace reads the recent history, so the log keeps everything from the last
// turning-point window, plus the newest older changes, within a hard limit.
export function trimLog(log) {
  if (log.length <= BONDS_LIMITS.keep) return log;
  const newest = Math.max(...log.map(entry => entry.at));
  let older = log.filter(entry => entry.at <= newest - MAJOR_COOLDOWN).length - BONDS_LIMITS.keep;
  for (let i = 0; older > 0 && i < log.length;) { if (log[i].at <= newest - MAJOR_COOLDOWN) { log.splice(i, 1); older--; } else i++; }
  // Over the hard limit, the oldest entries go first, but never a turning point the
  // cooldown still reads, and changes the budget reads only after everything else.
  const recentMajor = entry => entry.major && entry.at > newest - MAJOR_COOLDOWN;
  const inBudget = entry => entry.at > newest - BONDS_WINDOW;
  for (const keep of [entry => recentMajor(entry) || inBudget(entry), recentMajor]) {
    for (let i = 0; log.length > BONDS_LIMITS.log && i < log.length;) { if (!keep(log[i])) log.splice(i, 1); else i++; }
  }
  return log;
}
function normalizeLog(value, path, strict) {
  if (!Array.isArray(value)) { if (value !== undefined) fail(strict, path, 'a list'); return []; }
  const result = [];
  if (value.length > BONDS_LIMITS.log) fail(strict, path, `a list of up to ${BONDS_LIMITS.log} changes`);
  for (const [index, entry] of value.slice(-BONDS_LIMITS.log).entries()) {
    const at = `${path}.${index}`;
    if (!isRecord(entry) || !Number.isSafeInteger(entry.at) || entry.at < 0) { fail(strict, at, 'a change with a reply number'); continue; }
    const kind = LOG_KINDS.includes(entry.kind) ? entry.kind : 'change';
    const item = { at: entry.at, kind, field: clip(typeof entry.field === 'string' ? entry.field : '', BONDS_LIMITS.field), reason: clip(typeof entry.reason === 'string' ? entry.reason : '', BONDS_LIMITS.reason) };
    for (const key of ['requested', 'applied', 'from', 'to']) if (finite(entry[key]) && Math.abs(entry[key]) <= 1e6) item[key] = round1(entry[key]);
    if (typeof entry.text === 'string' && entry.text.trim()) item.text = clip(entry.text, 120);
    if (entry.major === true) item.major = true;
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
      for (const [label, raw] of Object.entries(item.values).slice(0, BONDS_LIMITS.fields)) {
        const key = clip(label, BONDS_LIMITS.field);
        if (!key) continue;
        if (finite(raw) && Math.abs(raw) <= 1e6) values[key] = round1(raw);
        else if (typeof raw === 'string') values[key] = clip(raw, BONDS_LIMITS.text);
        else fail(strict, `${path}.values.${key}`, 'a number or text');
      }
    } else if (item.values !== undefined) fail(strict, `${path}.values`, 'an object');
    const person = { name, values, log: normalizeLog(item.log, `${path}.log`, strict) };
    for (const key of ['addedAt', 'updatedAt']) if (Number.isSafeInteger(item[key]) && item[key] > 0) person[key] = item[key];
    result.push(person);
  }
  return result;
}
// Whether a chat tracks Bonds: the block is in its stack, it has fields, and tracking is not paused.
export function bondsTracked(values) {
  if (!values || typeof values !== 'object' || values['bonds.tracking'] === false) return false;
  const order = Array.isArray(values['blockStack.order']) ? values['blockStack.order'] : [];
  return order.includes('bonds') && bondFields(values['blockFields.bonds']).length > 0;
}
export const storedBonds = values => ({ people: normalizeBondPeople(isRecord(values) ? values['bonds.people'] ?? [] : []) });
// What is saved back: the people, without the "Reply N" badges of this view.
export function bondsValues(view) {
  return { 'bonds.people': view.people.map(person => ({ name: person.name, values: { ...person.values }, log: trimLog(person.log.map(entry => ({ ...entry }))) })) };
}

// Fields under new names, with everybody's numbers and history: renamed is a Map of old label to new.
export function renameBondFields(people, renamed) {
  const to = label => { for (const [was, now] of renamed) if (fold(was) === fold(label)) return now; return label; };
  return people.map(person => ({ ...person, values: Object.fromEntries(Object.entries(person.values).map(([label, value]) => [to(label), value])), log: person.log.map(entry => entry.field ? { ...entry, field: to(entry.field) } : entry) }));
}

// ----------------------------------------------------------------- parse --
const plainLine = line => line.replace(/<[^>]*>/g, '').replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/\*+|__|`/g, '').trim();
const UNCHANGED = /^["'“”‘’]*(?:\(?\s*=\s*\)?|same|unchanged|no changes?|n\/a|-+)\.?["'“”‘’]*\.?$/i;
const PLACEHOLDER_NAMES = new Set(['name', 'npc name', '[name]', 'npc', 'character']);
const PLACEHOLDER_REASONS = new Set(['what in this reply moved them', 'what happened', 'their shared history', 'reason', 'why', 'the reason', 'none', 'no reason', 'n/a', 'na', 'n.a', 'nothing', 'unknown', 'same', 'unchanged', 'no change', 'tbd', 'todo',
  'no reason given', 'none given', 'not given', 'not stated', 'unspecified', 'ok', 'okay', 'idk', 'major', 'minor', 'change', 'update', 'because', 'reasons', 'misc',
  '无', '無', '同', '同上', '没有', '沒有', '不明', '未知', '理由', '原因', 'なし', '特になし', '없음', '이유']);
// "感謝" and "笑" are whole reasons: one Chinese character, or two of Japanese or Korean, is a word.
const WORD_LETTERS = /\p{Script=Han}|(?:[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]\s*){2}/u;
// A reason says something: at least three letters, not one letter repeated, and not a stand-in.
const realReason = reason => {
  const text = squash(reason), letters = text.match(/\p{L}/gu) || [];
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
  const cut = to => { const note = rest.slice(from, to).replace(/^[\s|,;:.–—-]+|[\s|,;:–—-]+$/g, ''); if (/[\p{L}\p{N}]/u.test(note)) notes.push(note); from = to + 1; };
  for (let at = 0; at < rest.length; at++) {
    if (rest[at] === '(' ? ++depth === 1 : rest[at] === ')' && depth > 0 && --depth === 0) cut(at);
  }
  cut(rest.length);
  return notes;
}
// The story marks a turning point with the word major, beside the number or the reason:
// "+4 major (…)", "major +4 (…)", "+4 (…) major", "+4 | major | …", "+4 (…, a major turning point)".
const AMOUNT = new RegExp(`^([(\\[]?major\\b[\\s)\\]:,|]*)?(${SIGN}?\\s*${NUMBER}(?:\\s*/\\s*\\d+(?:\\.\\d+)?)?)(?![\\p{L}\\d])`, 'iu');
const TURN = '\\s+(?:turning[ -]?point|change|shift|moment|event|step|breakthrough|setback)';
const MAJOR = [new RegExp(`^(?:a\\s+)?major(?:${TURN})?\\s*(?:[:|,;–—-]\\s*|[.!]*$)`, 'i'), new RegExp(`(?:^|\\s*[|,;:.–—-]\\s*)(?:(?:(?:this|it) (?:is|was) )?a\\s+major${TURN}|major(?:${TURN})?)[.!]*$`, 'i')];
// The reason without that word, and whether it was there. "(a major turning point)" alone still says why.
function withoutMajor(note) {
  const left = MAJOR.reduce((text, mark) => text.replace(mark, ''), note);
  return { major: left !== note, note: left || (/^major\W*$/i.test(note) ? '' : note) };
}

// "30 -> 32" and "20/100 to 21/100" say where a number was and where it went.
const TOTAL = `${NUMBER}(?:\\s*/\\s*\\d+(?:\\.\\d+)?)?`;
const FROM_TO = new RegExp(`^${TOTAL}\\s*(?:-+>|=+>|[→⇒➔➜]|to\\b)\\s*${TOTAL}(?![\\p{L}\\d])`, 'iu');

// "+3 (she laughed)", "+3 major (you saved her)", "45/100 (+5 reason)", "-2 — you lied", "+1 because you smiled", "30 -> 32 (you helped)", "45".
function changeValue(raw) {
  let value = squash(raw).replace(/^([+\-−–]?\s*\d+),(\d{1,2})(?!\d)/, '$1.$2').replace(FROM_TO, (all, from, to) => `${Number(to) < Number(from) ? '-' : '+'}${round1(Math.abs(to - from))}`), reason = '', major = false;
  const said = tailBracket(squash(raw))?.before ?? squash(raw), stepped = value !== squash(raw);
  const amount = AMOUNT.exec(value), after = amount ? value.slice(amount[0].length) : '', lead = amount ? /^(?:[\s,![\]]|major\b)*/i.exec(after)[0] : '';
  const rest = after.slice(lead.length), marked = /major/i.test(lead), moved = !!amount && /^\D/.test(amount[2]);
  // Only a bracket, a "|", a dash or a colon after a number starts the reason: "3 wounds" is text.
  // A signed number is a change, so the words right after it are its reason too.
  const plain = moved && /^[\p{L}"'“‘«]/u.test(rest);
  if (amount && (plain || /^(?:[(|;]|\.?$)/.test(rest) || moved && marked || (moved || !rest.includes('(')) && /^(?:[:—–]|-\s)/.test(rest))) {
    value = squash(amount[2]);
    major = !!amount[1] || marked || lead.includes('!');
    const notes = notesOf(rest.replace(/^(?:points?|pts?)\b\.?/i, '')).map(withoutMajor);
    major ||= notes.some(item => item.major);
    reason = notes.map(item => item.note).filter(Boolean).join('; ');
  } else {
    const bracket = tailBracket(value), split = bracket ? null : /^([^—–:]*?\d[^—–:]*?)\s*(?:—|–|:|\s-\s)\s*(.+)$/.exec(value);
    if (bracket) { reason = bracket.inside; value = bracket.before; }
    else if (split) { value = squash(split[1]); reason = squash(split[2]); }
    major = /^major\W*$/i.test(value);
  }
  let delta = null, target = null;
  // A delta in the brackets wins over a written total: "45/100 (+5 reason)" is +5.
  const inReason = new RegExp(`^${SIGN}\\s*${NUMBER}\\b\\s*(.*)$`).exec(reason);
  const signed = new RegExp(`^${SIGN}\\s*${NUMBER}$`).exec(value);
  if (inReason) { delta = (inReason[1] === '+' ? 1 : -1) * Number(inReason[2]); const left = withoutMajor(squash(inReason[3]).replace(/^[,;:\s]+/, '')); major ||= left.major; reason = left.note; }
  else if (signed) delta = (signed[1] === '+' ? 1 : -1) * Number(signed[2]);
  if (delta === null) { const total = new RegExp(`^${NUMBER}(?:\\s*/\\s*\\d+(?:\\.\\d+)?)?$`).exec(value); if (total) target = Number(total[1]); }
  if (delta !== null && Math.abs(delta) > 1e6) delta = null;
  if (target !== null && target > 1e6) target = null;
  // A text field keeps the words as they were written.
  const text = delta === null && target === null ? value : plain || stepped ? said : '';
  return { delta, target, text, reason: clip(realReason(reason.replace(/^[,;:\s]+/, '')), BONDS_LIMITS.reason), major, ...(target !== null && !value.includes('/') ? { bare: true } : {}) };
}
// "Known: Affection 60, Trust 55 (childhood friends)".
function knownValues(raw) {
  const value = squash(raw), bracket = tailBracket(value), reason = bracket?.inside ?? '', values = [];
  for (const part of (bracket?.before ?? value).split(/\s*[,;|，、]\s*/)) {
    const match = new RegExp(`^([\\p{L}][\\p{L}' -]{0,38}?)\\s*[:=]?\\s*${NUMBER}(?:\\s*/\\s*\\d+(?:\\.\\d+)?)?$`, 'u').exec(part);
    if (match) values.push({ field: squash(match[1]), value: Number(match[2]) });
  }
  return { values, reason: clip(realReason(reason), BONDS_LIMITS.reason) };
}

const PIECE = /^(\p{L}[\p{L}' -]{0,38}?)\s*[:=]?\s*([+\-−–]?\d.*)$/u;
function bondOps(body, dropped) {
  const ops = [];
  // "Mira:" on a line of its own, with her fields on the lines below it.
  let group = '';
  for (const line of body.split('\n')) {
    let clean = plainLine(line);
    if (!clean || UNCHANGED.test(clean)) continue;
    const head = /^([^:：]{1,80}?)\s*[:：]$/.exec(clean);
    if (head) { group = PLACEHOLDER_NAMES.has(head[1].toLowerCase()) ? '' : head[1]; continue; }
    if (group && !nameLine(clean)) {
      const own = /^([^:：=+\-−–(（.．\d]{1,40}?)\s*(?:[:：=]\s*|(?=[+\-−–]\s*\d))(.+)$/u.exec(clean);
      if (own && (/^(?:known|start|starting|starts at|history)$/i.test(own[1]) || !PIECE.test(plainWidth(own[2])))) clean = `${group}.${own[1]}: ${own[2]}`;
      else group = '';
    }
    const match = /^([^:：]{1,120}?)\s*[:：]\s*(.*)$/.exec(clean);
    if (!match) { dropped.count++; continue; }
    if (nameLine(clean)) continue;
    // A name stays as it is written: "エミリア（幼少）" is the person the World State lists.
    const key = squash(match[1]), value = squash(plainWidth(match[2]));
    if (!value || UNCHANGED.test(value)) continue;
    const dot = Math.max(key.lastIndexOf('.'), key.lastIndexOf('．'));
    if (dot > 0) {
      const name = squash(key.slice(0, dot)), field = squash(plainWidth(key.slice(dot + 1)));
      if (!name || !field || PLACEHOLDER_NAMES.has(name.toLowerCase())) continue;
      if (/^(?:known|start|starting|starts at|history)$/i.test(field)) {
        const known = knownValues(value);
        if (known.values.length) ops.push({ op: 'known', name: clip(name, BONDS_LIMITS.name), values: known.values, reason: known.reason });
        else dropped.count++;
        continue;
      }
      const change = changeValue(value);
      if (change.delta === null && change.target === null && !change.text) { dropped.count++; continue; }
      ops.push({ op: 'change', name: clip(name, BONDS_LIMITS.name), field, ...change });
      continue;
    }
    // "Mira: Affection +2 (reason) | Trust -1 (reason)", as the original Bonds lines read.
    if (PLACEHOLDER_NAMES.has(key.toLowerCase())) continue;
    let any = false;
    const from = ops.length, parts = [];
    // "Trust +2, Affection +1 (you helped her)" is two changes with one reason.
    const apart = value.replace(/([+\-−–]\s*\d+(?:\.\d+)?)\s*[,、]\s*(?=\p{L}[\p{L}' -]{0,38}?\s*[:=]?\s*[+\-−–]\s*\d)/gu, '$1 | '), shared = apart !== value;
    for (const part of apart.split(/\s*[|;]\s*/)) {
      const last = parts.at(-1) ?? '';
      // "Trust +4 (he smiled; a little)" and "Trust +4 | major | reason" are one change.
      if (last && !PIECE.test(part) && (last.split('(').length > last.split(')').length || !last.includes('(') || /^major\b/i.test(part))) parts[parts.length - 1] += `; ${part}`;
      else parts.push(part);
    }
    for (const part of parts) {
      const piece = PIECE.exec(part);
      if (!piece) continue;
      const change = changeValue(piece[2]);
      if (change.delta === null && change.target === null) continue;
      ops.push({ op: 'change', name: clip(key, BONDS_LIMITS.name), field: squash(piece[1]), ...change });
      any = true;
    }
    if (shared) for (let i = ops.length - 2; i >= from; i--) ops[i].reason ||= ops[i + 1].reason;
    if (!any) dropped.count++;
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

// ---------------------------------------------------------------- pacing --
// How far a rise moves a meter that is already high.
function topFactor(current, max) {
  const share = current / max;
  return share < 0.5 ? 1 : share < 0.7 ? 0.75 : share < 0.85 ? 0.5 : 0.3;
}
// A bare number is either the new total or a change written without its plus sign: "Trust: 2" for
// somebody at 30 is +2, and 0 is no change. What no reply could bring the number down to is a change.
function isStep(field, current, said) {
  const drop = PACES[paceOf(field)].drop * (field.type === 'meter' ? field.max / 100 : 1), most = drop * MAJOR_STEPS.drop;
  return said === 0 || said <= current && (current - said > most ? said <= most : field.type === 'meter' && said <= drop);
}
// How much of a requested change counts, and why less, if less.
export function pacedChange({ field, current, requested, major = false, log = [], at }) {
  if (!finite(requested) || requested === 0) return { applied: 0, limit: '', major: false };
  const pace = hasPace(field.pace) ? PACES[field.pace] : PACES.steady, up = requested > 0;
  const scale = field.type === 'meter' ? field.max / 100 : 1;
  const mine = log.filter(entry => entry.kind === 'change' && fold(entry.field) === fold(field.label) && entry.at <= at);
  const majorFree = major && !mine.some(entry => entry.major && entry.at > at - MAJOR_COOLDOWN);
  let limit = major && !majorFree ? 'cooldown' : '';
  // The step is for the whole reply: earlier lines and blocks of this reply for this field use it up.
  const step = Math.max(0.1, (up ? pace.rise : pace.drop) * scale) * (majorFree ? (up ? MAJOR_STEPS.rise : MAJOR_STEPS.drop) : 1);
  const thisReply = mine.filter(entry => entry.at === at && finite(entry.applied) && Math.sign(entry.applied) === Math.sign(requested)).reduce((sum, entry) => sum + Math.abs(entry.applied), 0);
  let amount = Math.abs(requested);
  if (amount > step - thisReply) { amount = Math.max(0, step - thisReply); limit ||= 'cap'; }
  if (!majorFree) {
    const used = mine.filter(entry => entry.at > at - BONDS_WINDOW && finite(entry.applied) && Math.sign(entry.applied) === Math.sign(requested))
      .reduce((sum, entry) => sum + Math.abs(entry.applied), 0);
    const left = Math.max(0, Math.max(0.3, (up ? pace.riseBudget : pace.dropBudget) * scale) - used);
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
export const valueOf = (person, field) => {
  const stored = person.values?.[field.label] ?? Object.entries(person.values || {}).find(([label]) => fold(label) === fold(field.label))?.[1];
  // A meter whose maximum the author lowered reads as full, never beyond it.
  if (field.type === 'meter') return finite(stored) ? Math.max(0, Math.min(field.max, stored)) : field.start;
  return numeric(field) ? (finite(stored) ? stored : field.start) : (typeof stored === 'string' ? stored : String(field.start ?? ''));
};
function setValue(person, field, value) {
  for (const label of Object.keys(person.values)) if (label !== field.label && fold(label) === fold(field.label)) delete person.values[label];
  person.values[field.label] = value;
}
// "Kadomon" is "Kadomon the fruit vendor", "Mira" is "Mira Holt", "Doran" is "Harbour master Doran"
// and "the archive keeper" is "Archive Keeper". "Emilia's father", "the mother of Emilia" and
// "Emilia and Rem" are not Emilia, "Hale Junior" is not Hale, and "Lena Hale" may be another Hale.
const JOINED = /&|\s(?:[Aa]nd|und|et|y|e|и|і|i|й|та|och|og|oraz|en|és|ve|și|şi|dan|và|και|κι|और|และ)\s/u;
const KIN_WORDS = new Set('of to von vom van de del di da do du af av'.split(' ')), LATER = new Set('jr sr junior senior ii iii iv'.split(' '));
const nameWords = name => { const list = String(name ?? '').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean); return list.length > 1 && /^(?:the|an?)$/i.test(list[0]) ? list.slice(1) : list; };
export function sameOne(a, b) {
  const [short, long] = [nameWords(a), nameWords(b)].sort((x, y) => x.length - y.length), low = long.map(word => word.toLowerCase());
  if (!short.length) return false;
  for (let at = 0; at + short.length <= long.length; at++) {
    if (!short.every((word, i) => word.toLowerCase() === low[at + i])) continue;
    if (short.length === long.length) return true;
    const before = long.slice(0, at), next = low[at + short.length];
    if (next === 's' || LATER.has(next) || KIN_WORDS.has(low[at - 1]) || JOINED.test(String(a)) || JOINED.test(String(b))) continue;
    if (!before.length || !/^\p{Lu}/u.test(before.at(-1)) || isDescribed(before.join(' ')) || compareNames(a, b).how === 'same') return true;
  }
  return false;
}
// A name said in a reply: the same person, the single one whose name holds every word said, or
// the single one whose whole name is in what was said.
export function findPerson(people, name) {
  const near = nearPerson(people, name);
  if (near || !words(name).length) return near;
  const same = people.filter(person => sameOne(person.name, name));
  return same.length === 1 ? same[0] : null;
}
// "Everyone" is nobody in particular.
const EVERYONE = /^(?:(?:every(?:one|body)|all|both|others?|the (?:others|group|party|crowd))(?: (?:else|present|here|of (?:them|you)))?|they|them|alle|beide|tous|toutes|tout le monde|tod[oa]s|ambos|ambas|tutti|entrambi|wszyscy|obaj|все|оба|всі|herkes|hepsi|semua|大家|所有人|全员|全員|皆|みんな|二人とも|모두|둘 다)$/iu;
// The people a name on a line means: usually one, or each of "Mira, Tomas" and "Mira and Tomas"
// when nobody goes by the whole of it, as the World State reads them (its eachName).
function eachName(people, name, known) {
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
  const exact = people.find(person => sameName(person.name, name));
  if (exact) return exact;
  const said = words(name);
  if (!said.length) return null;
  const partial = people.filter(person => said.every(word => words(person.name).includes(word)));
  return partial.length === 1 ? partial[0] : null;
}

// onReply(index, view): called after each update that counted, for the history below.
export function projectBonds(stored, replies, { fields = [], absorbed = [], tail = null, playerNames = [], onReply = null } = {}) {
  const tracked = bondFields(fields);
  const view = {
    fields: tracked,
    people: normalizeBondPeople(stored?.people || []).map(person => ({ ...person, values: { ...person.values }, log: person.log.map(entry => ({ ...entry })) })),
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
    if (!said.length || !said.every(word => personaWords.has(word)) || view.people.some(person => sameName(person.name, name))) return false;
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
      if (entry.limit) same.limit ||= entry.limit;
    } else person.log.push(entry);
    trimLog(person.log);
  };
  // Two entries of one person become one: the older one, with what the newer one gained.
  const join = (kept, other) => {
    for (const field of tracked) {
      const said = other.values?.[field.label];
      if (said === undefined) continue;
      if (!numeric(field)) { setValue(kept, field, said); continue; }
      const start = finite(field.start) ? field.start : 0, next = round1(valueOf(kept, field) + (valueOf(other, field) - start));
      setValue(kept, field, field.type === 'meter' ? Math.max(0, Math.min(field.max, next)) : next);
    }
    kept.log = [...kept.log, ...other.log].sort((a, b) => a.at - b.at); trimLog(kept.log);
    view.people.splice(view.people.indexOf(other), 1);
  };
  const book = nameBook();
  // One line about several people is a line about each of them.
  const recorded = name => findPerson(view.people, name) ?? findPerson(view.people, book.of(name));
  const eachOp = op => {
    if (!op || typeof op.name !== 'string') return [];
    if (op.op === 'named' || isPlayer(op.name)) return [op];
    const names = eachName(view.people, op.name, name => isPlayer(name) || !!recorded(name));
    if (!names.length) view.dropped++;
    return names.length === 1 ? [{ ...op, name: names[0] }] : names.filter(name => !isPlayer(name)).map(name => ({ ...op, name }));
  };
  for (const reply of list) {
    if (!reply || skip.has(reply.key) || !Array.isArray(reply.ops) || !Number.isSafeInteger(reply.index) || reply.index < 0) continue;
    const at = reply.index + 1;
    book.open(reply.index);
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) view.dropped += reply.dropped;
    // A new version of the last reply the author took in: its changes were already counted.
    if (reply.index === replacedAt) { if (reply.ops.some(op => op?.op !== 'named')) event('replaced', at); continue; }
    let changed = false;
    for (const line of reply.ops) for (const op of eachOp(line)) {
      if (isPlayer(op.name)) { if (op.op !== 'named') view.dropped++; continue; }
      if (op.op === 'named') {
        if (typeof op.to !== 'string' || isPlayer(op.to)) continue;
        book.add(op.name, op.to);
        const known = findPerson(view.people, op.name), other = underName(view.people, op.to, known);
        if (!known) continue;
        const kept = other && (other.addedAt || 0) < (known.addedAt || 0) ? other : known;
        if (other) join(kept, kept === known ? other : known);
        kept.name = clip(op.to, BONDS_LIMITS.name); changed = true;
        continue;
      }
      const said = findPerson(view.people, op.name) ? op.name : book.of(op.name);
      let person = findPerson(view.people, said), fresh = false;
      if (!person) {
        if (view.people.length >= BONDS_LIMITS.people) { event('people-full', at); continue; }
        person = { name: clip(said, BONDS_LIMITS.name), values: {}, log: [], addedAt: at };
        fresh = true;
      }
      if (op.op === 'known') {
        // Starting numbers for an established relationship, once, before anything else is recorded,
        // with the history that explains them; never a second name for someone already tracked.
        if (!fresh && (person.log.length || Object.keys(person.values).length)) { view.dropped++; event('known-late', at); continue; }
        if (!op.reason) { view.unexplained++; continue; }
        if (fresh && view.people.some(other => { const a = words(other.name), b = words(op.name); return a.length && b.length && (a.every(word => b.includes(word)) || b.every(word => a.includes(word))); })) { view.dropped++; event('known-late', at); continue; }
        const set = [];
        for (const item of op.values) {
          const field = findField(tracked, item.field);
          if (!field || !numeric(field)) continue;
          // A history earns a head start, not the top: a meter starts at most at 80% of its range.
          const value = round1(field.type === 'meter' ? Math.max(0, Math.min(field.max * KNOWN_CEILING, item.value)) : Math.max(-1e6, Math.min(1e6, item.value)));
          setValue(person, field, value);
          set.push(`${field.label} ${value}`);
        }
        if (!set.length) { view.dropped++; continue; }
        if (fresh) view.people.push(person);
        note(person, { at, kind: 'known', field: '', text: set.join(', '), reason: op.reason || 'History from before the story' });
        person.updatedAt = at; changed = true;
        continue;
      }
      // "Juno.Trust (major): +4" marks the change, not another field.
      const label = op.field.replace(/^major\s+|\s*[([]?\bmajor\b[)\]]?$/gi, ''), field = findField(tracked, op.field) ?? findField(tracked, label);
      if (!field) { view.dropped++; continue; }
      if (!numeric(field)) {
        const text = clip(op.text || (op.target ?? op.delta ?? ''), BONDS_LIMITS.text);
        if (!text || text === valueOf(person, field)) continue;
        if (fresh) view.people.push(person);
        setValue(person, field, text);
        note(person, { at, kind: 'set', field: field.label, text, reason: op.reason });
        person.updatedAt = at; changed = true;
        continue;
      }
      if (op.delta === null && op.target === null) { view.dropped++; continue; }
      const current = valueOf(person, field);
      const requested = round1(op.delta ?? (op.bare && isStep(field, current, op.target) ? op.target : op.target - current));
      if (!requested) continue;
      if (!op.reason) { view.unexplained++; continue; }
      const result = pacedChange({ field, current, requested, major: op.major || label !== op.field && fold(field.label) === fold(label), log: person.log, at });
      // Nothing counted: kept for the status line, not in the person's history.
      if (!result.applied) {
        view.limited++;
        view.held.push({ at, name: person.name, field: field.label, requested, reason: op.reason, limit: result.limit || 'budget' });
        if (view.held.length > 20) view.held.shift();
        continue;
      }
      if (fresh) view.people.push(person);
      setValue(person, field, round1(current + result.applied));
      const entry = { at, kind: 'change', field: field.label, requested, applied: result.applied, reason: op.reason };
      if (result.major) entry.major = true;
      if (result.limit) { entry.limit = result.limit; view.limited++; }
      note(person, entry);
      person.updatedAt = at; changed = true;
    }
    if (changed) { view.lastUpdate = at; onReply?.(reply.index, view); }
  }
  return view;
}

// A person as one reply left them: their numbers, and the changes of the last reply that moved any.
const asLeft = person => { const at = person.log.at(-1)?.at; let from = person.log.length; while (from > 0 && person.log[from - 1].at === at) from--; return { ...person, values: { ...person.values }, log: person.log.slice(from) }; };
// A saved person before everything later than reply `at` was recorded; null when nobody knew them yet.
function asOf(person, at, fields) {
  const values = { ...person.values }, then = { ...person, values, log: person.log.filter(entry => entry.at <= at) };
  if (then.log.length === person.log.length) return asLeft(person);
  for (let i = person.log.length - 1; i >= 0; i--) {
    const entry = person.log[i], field = findField(fields, entry.field);
    if (entry.at <= at || !field) continue;
    if (entry.kind === 'change' && numeric(field) && finite(entry.applied)) setValue(then, field, round1(valueOf(then, field) - entry.applied));
    else if (entry.kind === 'edit' && finite(entry.from)) setValue(then, field, entry.from);
    else if (entry.kind === 'set') {
      const before = person.log.slice(0, i).findLast(item => item.kind === 'set' && fold(item.field) === fold(entry.field));
      if (before) setValue(then, field, before.text); else delete then.values[field.label];
    }
  }
  // Their whole story is in the log unless its oldest part was cut off or the author wrote it.
  if (!then.log.length && person.log.length < BONDS_LIMITS.keep && person.log[0].kind !== 'edit') return null;
  return asLeft(then);
}
// Bonds as each reply left them, from one pass over the replies: at(index) gives the people after
// the reply at that place. What a save already took in is undone from each person's own history.
// last: the place of the chat's last message.
export function bondsHistory(stored, replies, { last = Infinity, ...options } = {}) {
  const list = Array.isArray(replies) ? replies : [], taken = takenIn(options.absorbed, list), base = normalizeBondPeople(stored?.people || []), states = [], tail = options.tail?.index;
  let saved = Number.isSafeInteger(tail) && options.tail.keys?.length && tail <= last ? tail : -1;
  for (const reply of list) if (reply && taken.has(reply.key) && reply.index > saved) saved = reply.index;
  const { fields } = projectBonds(stored, list, { ...options, onReply(index, view) {
    if (states.at(-1)?.index === index) states.pop();
    states.push({ index, people: view.people.map(asLeft) });
  } });
  const start = base.map(asLeft), earlier = new Map();
  return { fields, at(index) {
    if (index < saved) {
      if (!earlier.has(index)) earlier.set(index, base.map(person => asOf(person, index + 1, fields)).filter(Boolean));
      return earlier.get(index);
    }
    let low = 0, high = states.length;
    while (low < high) { const mid = (low + high) >> 1; if (states[mid].index <= index) low = mid + 1; else high = mid; }
    return low ? states[low - 1].people : start;
  } };
}

// Changes the story asked for that counted for less, in words.
export const LIMIT_TEXT = Object.freeze({
  cap: 'more than one reply can move it',
  budget: 'it already moved as much as it can over the last few replies',
  top: 'it is already high, so rises count for less',
  cooldown: 'a turning point already counted for this recently',
  range: 'it reached the end of its range',
});
export const shown = value => finite(value) ? (Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '')) : String(value ?? '');
export const signed = value => (value > 0 ? '+' : value < 0 ? '−' : '±') + shown(Math.abs(value));
export const PACE_TEXT = Object.freeze({
  slow: 'Built over many scenes',
  steady: 'Changes over a few scenes',
  quick: 'Can flare up or fade within a scene',
});

// ----------------------------------------------------------------- prompt --
const PROMPT = Object.freeze({ people: 10 });
// People the story has met who have no bond yet, at the starting values: whoever
// is in the scene, and anyone who left with an opinion of the player.
// cast: { name, present, opinion } from the World State.
export function startingPeople(people, cast) {
  const found = [];
  for (const person of Array.isArray(cast) ? cast : []) {
    const name = typeof person?.name === 'string' ? person.name.trim() : '', opinion = typeof person?.opinion === 'string' ? person.opinion.trim() : '';
    if (!name || !person.present && !opinion || [...people, ...found].some(other => sameOne(other.name, name))) continue;
    found.push({ name: clip(name, BONDS_LIMITS.name), values: {}, log: [], starting: true, present: !!person.present });
  }
  return found;
}
function personLine(person, fields) {
  const parts = fields.map(field => numeric(field)
    ? `${field.label} ${Math.round(valueOf(person, field))}${field.type === 'meter' ? `/${field.max}` : ''}`
    : `${field.label} ${valueOf(person, field) || 'not set'}`);
  return `${person.name}: ${parts.join(', ')}`;
}
// What the story model receives each reply while Bonds tracking is on.
export function bondsPrompt(view, { user = '', present = [], naming = false } = {}) {
  const fields = view.fields || [];
  if (!fields.length) return '';
  const name = squash(user) || '{{user}}';
  const here = (Array.isArray(present) ? present : []).filter(item => typeof item === 'string' && item.trim());
  // People in the scene first, then whoever changed most recently.
  const ranked = [...view.people].sort((a, b) => Number(here.some(item => sameOne(item, b.name))) - Number(here.some(item => sameOne(item, a.name))) || (b.updatedAt || b.addedAt || 0) - (a.updatedAt || a.addedAt || 0));
  // People in the scene with no bond yet are listed too, so the story sees them as someone who can have one.
  const starting = startingPeople(view.people, here.map(item => ({ name: item, present: true }))).slice(0, PROMPT.people);
  const listed = ranked.slice(0, Math.max(PROMPT.people - starting.length, ranked.filter(person => here.some(item => sameOne(item, person.name))).length));
  const lines = [];
  for (const person of listed) {
    lines.push(personLine(person, fields));
    const recent = person.log.filter(entry => entry.kind !== 'edit').slice(-BONDS_LIMITS.recent);
    if (recent.length) lines.push(`- Recent: ${recent.map(entry => entry.kind === 'known' ? `reply ${entry.at} starting numbers (${entry.reason})` : entry.kind === 'set' ? `reply ${entry.at} ${entry.field} became ${entry.text}` : `reply ${entry.at} ${entry.field} ${signed(entry.applied)} (${entry.reason})`).join('; ')}`);
  }
  for (const person of starting) lines.push(`${personLine(person, fields)} (in the scene, no first impression recorded yet)`);
  const paced = fields.filter(numeric);
  const starts = fields.map(field => `${field.label} ${numeric(field) ? field.start : field.start || 'not set'}`).join(', ');
  return [
    `Bonds tracking: how each other character feels about ${name}, carried between replies. Feelings only: never clothing, posture or place.`,
    '<Current_Bonds>',
    ...(lines.length ? lines : ['No one yet.']),
    '</Current_Bonds>',
    paced.length ? `Fields and pace: ${paced.map(field => `${field.label} (${PACES[paceOf(field)].label.toLowerCase()})`).join(', ')}. Someone new starts at ${starts}.` : `Someone new starts at ${starts}.`,
    'How bonds move:',
    `- Every reply, check each character who dealt with ${name}: what passed between them, and did it leave that character feeling a little warmer, closer, more wary or more annoyed? A real exchange, such as help, kindness, teasing, shared work, a confidence, rudeness or worry, usually moves one number by 1 or 2, up or down. Someone who only stood by, or an exchange with nothing personal in it, moves nothing.`,
    `- First impression: when someone marked as having none first deals with ${name}, record it now, one number up or down by 1 to 3, with what caused it.`,
    '- Small talk, a compliment, one favour or a shared meal is worth +1, at most +2. The same kind of gesture again earns less, and one that is expected earns nothing.',
    '- Feelings are built slowly and lost faster: a lie, cruelty or betrayal can cost more than kindness earns.',
    '- The higher a number already is, the harder it is to raise. Strangers do not become close within a scene, and nobody reaches the top in a day.',
    '- Mark a change major only for a real turning point, such as a rescue, a confession or a betrayal, and rarely, with the word right after the number: Name.Field: +4 major (what happened).',
    `- Someone seen for the first time who already shares a history with ${name} from before the story (from the character card or the lore) may get starting numbers once, with a Known line.`,
    '- The extension limits every change as well: a bigger step is cut down to the pace of its field, so ask only for what the moment earns.',
    `When a number moved, add this ${BLOCK_PLACEMENT}, inside an HTML comment the reader never sees, one line for each number that moved, with the reason in brackets:`,
    '<!--',
    '<Bonds_Update>',
    'Name.Field: +1 (what in this reply moved them)',
    'Name.Known: Affection 60, Trust 55 (their shared history)',
    '</Bonds_Update>',
    '-->',
    'Leave Bonds_Update out only when nobody’s feelings moved.',
    ...(naming ? [namingRule([...listed, ...starting].map(person => person.name), name)].filter(Boolean) : []),
  ].join('\n');
}
