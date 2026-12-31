// The Notebook: hidden truths the story keeps. One pure model shared by the
// workspace and the native tracker, so both see the same live notebook.
//
// The format follows the original Megumin Suite notebook. The story model
// receives live truths in an <Author_Notebook> block (id line, then Truth,
// Hidden from, Comes out when, What it changes, Clue ideas, Clues planted)
// and reports what changed in a <Notebook_Update> block, one change per line:
//   Clue T1: <clue>   Learned T1: <names>   Truth-: T1 <how>   Truth+: T4 <truth>
// While no truth is live the story is asked to open the notebook, as the
// original does; a <Notebook> block of entries is read too.
//
// Stored truths belong to the author. Story changes are a projection of the
// active transcript on top of them, so a swipe, edit or deleted reply changes
// the notebook with it. The first change the author makes takes everything
// the story has done so far into the stored notebook (see absorbed keys).
import { BLOCK_PLACEMENT, locateHiddenBlocks, replyKey, takenIn, withoutHiddenBlocks } from './reply-blocks.js';
import { sinceLast, takeReplies } from './last-reply.js';
import { findRivalByName, rivalNameWords } from './rival-model.js';
import { ALL_THERE, namedBlocks, nameBook, withoutMissed } from './story-names.js';
import { isPlayerName } from './world-model.js';
import { isPlace } from './message-place.js';

export const NOTEBOOK_CAP = Object.freeze({ min: 1, max: 10, fallback: 3 });
export const NOTEBOOK_MAX_TRUTHS = 100;
export const NOTEBOOK_ABSORBED_MAX = 20000;
export const NOTEBOOK_KEY = /^n[0-9a-f]{16}$/;
export const RESOLUTIONS = Object.freeze([
  { id: 'player', label: 'Resolved by your character' },
  { id: 'offscreen', label: 'Resolved off screen' },
  { id: 'out', label: 'Came out in the story' },
  { id: 'learned', label: 'Everyone it was hidden from found out' },
  { id: 'user', label: 'You filed it away' },
]);
const RESOLUTION_IDS = new Set(RESOLUTIONS.map(item => item.id));
export const resolutionLabel = how => RESOLUTIONS.find(item => item.id === how)?.label || 'Filed away';

export const NOTEBOOK_LIMITS = Object.freeze({ truth: 1200, field: 600, clue: 300, note: 400, names: 400, ops: 24, clues: 40, row: 4000 });
const LIMIT = NOTEBOOK_LIMITS;
// What one truth takes in the prompt, and in short once the truths before it have filled the space.
const PROMPT = Object.freeze({ space: 6000, full: { truth: 1200, field: 600, clue: 200, clues: 6 }, short: { truth: 280, field: 120, clue: 120, clues: 2 }, ended: 3, recent: 60 });

export function notebookCap(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(NOTEBOOK_CAP.min, Math.min(NOTEBOOK_CAP.max, Math.round(number))) : NOTEBOOK_CAP.fallback;
}

// Ids look like T1 or T01. Only safe-integer numbers count, so an imported id
// such as TInfinity can never steer a new id onto an existing truth.
export function truthNumber(id) {
  const match = /^T(\d{1,15})$/.exec(typeof id === 'string' ? id : '');
  const number = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}
const formatId = number => 'T' + String(number).padStart(2, '0');
// The next unused id after every id already given out. `floor` is the highest
// number handed out before, so a deleted truth's id is never reused.
export function nextTruthId(truths, floor = 0) {
  const list = Array.isArray(truths) ? truths : [];
  const taken = new Set(list.map(item => item?.id));
  const used = new Set(list.map(item => truthNumber(item?.id)).filter(Boolean));
  let number = Math.max(Number.isSafeInteger(floor) && floor > 0 ? floor : 0, ...used, 0) + 1;
  while (taken.has(formatId(number)) || used.has(number)) number++;
  return { id: formatId(number), number };
}

const squash = text => String(text ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim();
const clip = (text, size) => { const clean = squash(text); return clean.length > size ? clean.slice(0, size - 1).trimEnd() + '…' : clean; };
const fold = text => squash(text).toLowerCase().replace(/^the\s+/, '');
const sameText = (a, b) => fold(a) === fold(b);
// "Mira, Old Tomas (asleep) and the reader" -> ["Mira", "Old Tomas", "the reader"].
// Reasons and asides are not names: "Ari, who was away" keeps only "Ari".
const REASON_START = /^(?:who|which|that|because|since|as|until|while|unless|though|although|after|before|when|except|but)\b/i;
const REASON_TAIL = /\s+(?:who|which|because|since|until|while|unless|though|although|except|but)\b.*$|\s+[-–—:]\s+.*$/i;
const NAME_SPLIT = /\s*[,;/&+、，；،]\s*|\s+(?:and|und|et|y|e|и)\s+|\.\s+(?=\p{Lu}|the reader)/iu;
const QUOTES = /^["'“”„«»‘’]+|["'“”„«»‘’]+$/g;
const READER = '(?:(?:the|der|die|le|la|el|il) )?(?:readers?|audience|leser(?:in)?|lecteur|lectrice|lector|lettore|leitor|czytelnik|читатель|读者|讀者|読者|독자)';
// "everyone except Mira and Tomas" is one entry, kept whole: Mira and Tomas know. It stands
// last, so that the names after "except" are never read as more people it is hidden from.
const BUT = '(?:except(?:ing)?(?: for)?|but(?: not)?|save(?: for)?|apart from|aside from|other than|besides)';
const ALL_BUT = new RegExp(`(?:^|[,;，；]|\\band\\b)\\s*((?:(?:every|any)(?:one|body)|all|the (?:whole|entire|rest))\\b[^,;，；]{0,60}?),?\\s+${BUT}\\s+(\\S.*)$`, 'iu');
const BUT_NOTE = new RegExp(`\\(\\s*(${BUT}\\s[^()]*)\\)`, 'gi'), READER_TOO = new RegExp(`\\s*[,，]\\s*(?:and\\s+)?${READER}[\\s.]*$`, 'iu');
const isGroup = name => /^(?:(?:every|any)(?:one|body)|all|the (?:whole|entire|rest))\b/i.test(name);
const allBut = (who, names) => names.length ? `${who} except ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ` : ''}${names.at(-1)}` : who;
// Such an entry as { who: "everyone", names: ["Mira", "Tomas"] }.
function exceptions(entry) {
  const match = ALL_BUT.exec(entry);
  return match ? { who: match[1].trim(), names: hiddenNames(match[2]) } : { who: entry, names: [] };
}
export function hiddenNames(text) {
  const result = [], seen = new Set();
  const plain = squash(text).replace(/\{\{user\}\}/gi, '\uE000').replace(BUT_NOTE, ' $1 ;').replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, ' ');
  const group = ALL_BUT.exec(plain);
  if (group) {
    // A bracket ends the exceptions, and a reader behind a comma is one more it is hidden from.
    const [but, ...after] = group[2].split(';'), names = hiddenNames(but.replace(READER_TOO, ''));
    const others = hiddenNames([plain.slice(0, group.index), ...after, ...(READER_TOO.test(but) ? ['the reader'] : [])].join(', '));
    return [...others, allBut(group[1].trim(), names).slice(0, 300)].map(name => name.replace(/\uE000/g, '{{user}}'));
  }
  for (const part of plain.split(NAME_SPLIT)) {
    const name = part.trim().replace(/^(?:and|or)\s+/i, '').replace(REASON_TAIL, '').replace(/[.!?:]+$/, '').trim().replace(QUOTES, '').trim().replace('\uE000', '{{user}}');
    if (!name || REASON_START.test(name) || /^(?:no one|nobody|none|-)$/i.test(name) || seen.has(fold(name))) continue;
    seen.add(fold(name)); result.push(name.slice(0, 120));
  }
  return result.slice(0, 20);
}
const READER_ONLY = new RegExp(`^${READER}$`, 'iu'), READER_INSIDE = new RegExp(`(?:^|\\s)${READER}(?:\\s|$)`, 'iu');
const isReader = name => READER_ONLY.test(fold(name));
const possessive = name => /['’]s\s+\p{L}/u.test(name);
const isPlayer = (name, players) => isPlayerName(name, players) || (!possessive(name) && players.some(player => findRivalByName([{ profile: { name: player } }], name)));
// Which of the names a truth is hidden from is meant. "Tomas" names "Old Tomas",
// "Rem found the letter" names Rem, "the player" names your character, and
// "Mira's sister" is not Mira. A name that could mean two people names no one.
function matchName(names, said, players = []) {
  const exact = names.filter(name => fold(name) === fold(said));
  names = names.filter(name => !isGroup(name));
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  if (isReader(said)) return names.find(isReader) || null;
  if (isPlayerName(said, players)) return names.find(name => isPlayer(name, players)) || null;
  if (possessive(said)) return null;
  // An entry that also holds a reader word is a list that was not told apart: one name of it is not all of it.
  const others = names.filter(name => !READER_INSIDE.test(fold(name)) && !possessive(name)), parts = rivalNameWords(said);
  const found = findRivalByName(others.map(name => ({ profile: { name } })), said);
  if (found) return found.profile.name;
  const led = parts.length > 1 ? others.filter(name => rivalNameWords(name).includes(parts[0])) : [];
  return led.length === 1 ? led[0] : null;
}
// The same truth in other words, or cut short: most of the words that matter are
// the same, and neither names somebody or denies something the other does not.
const SMALL = new Set('the and for are was were has had his her hers its him she they them their this that these those with from into onto who whom which what when where but because been being have will would could than then'.split(' '));
const DENIES = /\b(?:not|never|no|nobody|nothing|without)\b|n['’]t\b/gi;
const known = new Map();
function wordsOf(text) {
  let found = known.get(text);
  if (!found) {
    const words = new Set((fold(text).match(/[\p{L}\p{N}]{3,}/gu) || []).filter(word => !SMALL.has(word)));
    const names = [...new Set((squash(text).match(/(?<![\p{L}\p{N}])\p{Lu}[\p{L}\p{N}]{2,}/gu) || []).map(word => word.toLowerCase()))].filter(word => words.has(word));
    found = { words, names, denies: (squash(text).match(DENIES) || []).length };
    if (known.size >= 2000) known.clear();
    known.set(text, found);
  }
  return found;
}
function sameWords(a, b) {
  if (sameText(a, b)) return true;
  const [short, long] = fold(a).length < fold(b).length ? [fold(a), fold(b)] : [fold(b), fold(a)];
  return short.endsWith('…') && short.length > 40 && long.startsWith(short.slice(0, -1).trimEnd());
}
function alike(a, b, share) {
  if (sameWords(a, b)) return true;
  const one = wordsOf(a), two = wordsOf(b);
  if (Math.min(one.words.size, two.words.size) < 4 || one.denies !== two.denies) return false;
  if (one.names.some(word => !two.words.has(word)) && two.names.some(word => !one.words.has(word))) return false;
  let common = 0;
  for (const word of one.words) if (two.words.has(word)) common++;
  return common / (one.words.size + two.words.size - common) >= share;
}
// Marks one truth as it reads now, so opening it never opens another one that later takes its id.
export function truthMark(truth) {
  const text = squash(truth?.truth);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return `${truth?.id}#${hash.toString(16).padStart(8, '0')}`;
}
export const TRUTH_MARK = /^[^#]{1,120}#[0-9a-f]{8}$/;

// Truths read from storage or another frame are checked again before use.
export function sanitizeTruths(list) {
  const result = [], seen = new Set();
  for (const item of Array.isArray(list) ? list.slice(0, NOTEBOOK_MAX_TRUTHS) : []) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.truth !== 'string' || !item.truth.trim() || seen.has(item.id)) continue;
    seen.add(item.id);
    const text = key => typeof item[key] === 'string' ? item[key] : '';
    const truth = {
      id: item.id, truth: item.truth, hiddenFrom: text('hiddenFrom'), when: text('when'), changes: text('changes'), clueIdeas: text('clueIdeas'),
      clues: (Array.isArray(item.clues) ? item.clues : []).filter(clue => clue && typeof clue.text === 'string' && clue.text.trim())
        .map(clue => ({ turn: isPlace(clue.turn) ? clue.turn : 0, text: clue.text })),
      past: item.past === true,
    };
    if (item.origin === 'story') truth.origin = 'story';
    if (isPlace(item.addedAt)) truth.addedAt = item.addedAt;
    if (truth.past && item.resolved && RESOLUTION_IDS.has(item.resolved.how)) {
      truth.resolved = { how: item.resolved.how, note: typeof item.resolved.note === 'string' ? item.resolved.note.slice(0, LIMIT.note) : '' };
      if (isPlace(item.resolved.at)) truth.resolved.at = item.resolved.at;
    }
    result.push(truth);
  }
  return result;
}

// ---------------------------------------------------------------- parsing --
// Where a reply's notebook blocks may sit is shared with World State tracking
// (see reply-blocks.js): inside an HTML comment anywhere, bare at the very end
// of the reply, or as a child of the final <Blocks> envelope.
// A block directly wrapped in its own comment keeps the comment in its key
// text, as before the locator was shared, so replies already taken in by
// saved chats keep their keys.
function locate(text) {
  const located = locateHiddenBlocks(text);
  const found = located?.found.filter(item => item.name === 'Notebook_Update' || item.name === 'Notebook').map(item => {
    const source = located.source;
    const before = /<!--[ \t\n]*$/.exec(source.slice(Math.max(0, item.start - 200), item.start));
    const after = /^[ \t\n]*-->/.exec(source.slice(item.end, item.end + 200));
    const wrapped = before && after;
    return { ...item, kind: item.name === 'Notebook_Update' ? 'update' : 'setup', keyStart: wrapped ? item.start - before[0].length : item.start, keyEnd: wrapped ? item.end + after[0].length : item.end };
  });
  return found?.length ? { source: located.source, found } : null;
}

// The reply without its hidden tracking blocks (notebook, world and inventory
// updates), for every reader of story prose.
export const withoutNotebookTail = withoutHiddenBlocks;

const LABELS = [
  ['truth', /^(?:the )?truth$/],
  ['hiddenFrom', /^(?:hidden|kept|secret) (?:from|to)$|^hidden$|^unknown to$|^who (?:does not|doesn['’]t) know(?: it)?$/],
  ['when', /^(?:it )?comes? out(?: when| if| once)?$|^when it comes out$|^reveal(?:s|ed)?(?: when| if| once| condition)?$/],
  ['changes', /^what (?:it|this) changes?$|^what changes(?: once it is out)?$|^changes$|^consequences?$/],
  ['clueIdeas', /^(?:possible |potential )?clue ideas?$|^(?:possible|potential) clues?$|^ideas? for clues$/],
  // What the notebook itself lists under a truth is not the story's to write.
  ['skip', /^clues? planted$|^live truths?$|^next id$|^known (?:to|by)$|^who (?:already )?knows(?: it)?$/],
];
const ID = 'T\\s*0*(\\d{1,6})(?![\\p{L}\\p{N}])';
const ID_END = '\\s*[\\])]?\\s*(?:->|=>|[→⇒:.|\\-–—])?\\s*';
const ID_AT_START = new RegExp(`^(?:truth\\s+)?[#[(]*\\s*${ID}${ID_END}`, 'iu');
// "Clue T1, T2: …" is about both.
const IDS_AT_START = new RegExp(`^[#[(]*\\s*${ID}(?:\\s*(?:,|;|&|/|and)\\s*#?\\s*${ID})+${ID_END}`, 'iu');
const DASH = '[-−‐‑–—－]', PLUS = '[+＋]';
const KIND = `(?:new |planted )?clues?(?: planted)?|hints?|(?:learn(?:ed|t)|found out|discovered|revealed)(?: (?:by|to))?|known (?:to|by)|truth\\s*${DASH}|(?:truth )?(?:resolved|closed)|truth\\s*${PLUS}|new truth|truth(?=\\s+T\\s*\\d)`;
// "Clue T1: …", "Clue: T1 …" or "Truth+: T4 …", and "T1.Clue: …" as the other blocks write a name first.
const CHANGE = new RegExp(`^(${KIND})(?=\\s*:|\\s*(?:truth\\s+)?[#[(]*\\s*T\\s*\\d)\\s*:?\\s*(.*)$`, 'iu');
const CHANGE_AFTER_ID = new RegExp(`^[#[(]*\\s*(T\\s*0*\\d{1,6})\\s*[\\])]?\\s*[.:|\\-–—]?\\s*(${KIND})\\s*:\\s*(.*)$`, 'iu');
const NOTHING = /^(?:no|none|nothing|n\/a|no (?:new )?(?:changes?|updates?|clues?|truths?)|nothing (?:new|changed)|unchanged|-+)(?: (?:yet|so far|(?:this|in this) (?:turn|reply|scene)))?$/i;
const isEmpty = text => /^\[[^\]]*\]$/.test(text) || NOTHING.test(squash(text).replace(/^\((.*)\)$/, '$1').replace(/[.!]+$/, '').trim());
// "Truth-: T1 not yet" closes nothing.
const NOT_OUT = /^\(?(?:(?:only |just )?(?:part(?:ly|ially)?|half|almost|nearly|hinted|suspected|rumou?red)\b.*|no|none|not (?:yet|out|now)|nothing|still (?:hidden|live|secret)|remains? (?:hidden|secret)|unchanged|n\/a)(?:\s*[.,;:()–—-].*| yet\b.*)?$/i;
// The instructions' own example, copied.
const EXAMPLE = /^\(?(?:\[|<|the small thing this reply showed|who on its hidden from list|everyone on its hidden from list who|who does not know it, only|everyone in the story who does not know it, each|what is actually true, in|what has to happen for it to|who acts differently once|two or three small things that point|player\s*[,/|]\s*off-?screen|how it came out\)?$)/i;
const readId = rest => {
  const many = IDS_AT_START.exec(rest), match = many ?? ID_AT_START.exec(rest);
  if (!match) return null;
  const ids = many ? [...many[0].matchAll(/T\s*0*(\d{1,6})/gi)].map(item => 'T' + Number(item[1])) : ['T' + Number(match[1])];
  return { id: ids[0], ids, rest: rest.slice(match[0].length).replace(/^(?:->|=>|[→⇒])\s*/, '') };
};
// "Learned: Mira (T01)" and "Clue: a wet boot print (T01)" name the truth at the end.
const idAtEnd = rest => { const match = /^(.+?)\s*[[(]\s*(?:truth\s+)?T\s*0*(\d{1,6})\s*[\])]\s*\.?$/iu.exec(rest); return match ? { id: `T${Number(match[2])}`, ids: [`T${Number(match[2])}`], rest: match[1] } : null; };
const BULLET = /^\s*(?:[-*•–—]|\d{1,2}[.)])\s+/;
// Markdown marks are not part of a line: quotes, headings, bold and italics.
const unmark = text => text.replace(/\*+|`+|__+/g, '').replace(/^\s*(?:>\s*)+/, '').replace(/^\s*#+\s+/, '').replace(/^\s*_+(?=\S)|(?<=\S)_+\s*$/g, '');
function labelled(line) {
  const match = /^([A-Za-z][A-Za-z'’ ]{1,34}?)\s*:\s*(.*)$/.exec(line);
  const key = match && squash(match[1]).toLowerCase(), found = match && LABELS.find(([, pattern]) => pattern.test(key));
  // "Clue planted: T1 a wet boot" is a change, "Clues planted:" the notebook's own heading.
  return found && !(found[0] === 'skip' && ID_AT_START.test(match[2])) ? [found[0], match[2]] : null;
}
const isLine = text => !!(labelled(text) || CHANGE.test(text) || CHANGE_AFTER_ID.test(text));
// Lines as { text, bullet }. Labels written on one line with | between them are read as lines of their own.
function linesOf(body) {
  const lines = [];
  for (const raw of body.replace(/\r\n?/g, '\n').split('\n')) {
    let text = raw.slice(0, LIMIT.row).replace(/<[^<>]*>/g, '').replace(/：/g, ':').replace(/｜/g, '|'), bullet = false;
    while (BULLET.test(text)) { text = text.replace(BULLET, ''); bullet = true; }
    text = unmark(text);
    while (BULLET.test(text)) { text = text.replace(BULLET, ''); bullet = true; }
    const pieces = [];
    for (const piece of text.split('|').map(squash)) {
      if (!piece) continue;
      if (!pieces.length || isLine(piece)) pieces.push(piece); else pieces[pieces.length - 1] += ` | ${piece}`;
    }
    pieces.forEach((piece, index) => lines.push({ text: piece, bullet: bullet && !index }));
  }
  return lines;
}
const plain = text => squash(text).replace(/\s*\|\s*/g, '; ');
const RESOLVED_WORDS = [
  ['player', /^(?:(?:resolved |solved |found out |worked out )?by (?:the )?player(?:['’]s character)?|(?:the )?player(?:['’]s character)?|pc)\b/i],
  ['offscreen', /^(?:(?:resolved |settled )?off[\s-]?screen|out of sight)\b/i],
  ['out', /^(?:(?:it )?came out|out|story|in (?:the )?story|revealed)\b/i],
];
function resolveOp(id, rest) {
  let how = 'out', note = squash(rest);
  for (const [name, pattern] of RESOLVED_WORDS) { const match = pattern.exec(note); if (match) { how = name; note = note.slice(match[0].length); break; } }
  note = note.replace(/^[\s|:,.\-–—]+/, '').replace(/^\((.*)\)\.?$/, '$1');
  return { op: 'resolve', id, how, note: clip(plain(note), LIMIT.note) };
}
// Someone who only suspects, or did not find out, has not learned it, whether the line says so or a note in brackets.
const UNSURE = /\b(?:not|never|suspects?|suspected|suspicious|guess(?:es|ed)?|wonders?|almost|nearly|might|may|maybe|perhaps|possibly|un(?:aware|known|confirmed|certain|clear)|doubts?)\b|n['’]t\b/i;
const learners = text => hiddenNames(withoutMissed(text).split(/\s*[,;、，；]\s*|\s+(?:and|&)\s+/i).filter(part => !UNSURE.test(part)).map(part => part.replace(/^(?:(?:only|just|both|then|also|to|by)\s+)+/i, '').replace(/:\s.*$/, '')).join(', '));
// A part of the line behind a | is one more name, not a reason.
const NAMES_ONLY = /^(?:the )?\p{Lu}[\p{L}'’-]*(?:(?: ?[,&] ?| (?:(?:and|of|the|von|van|de) ){0,2})\p{Lu}[\p{L}'’-]*)*$/u;
// "Learned T1: everyone present": who that was, the World State knows.
const THERE = 'everyone present';
const NO_WHO = /^(?:no[ -]?one|nobody|none|names?|nothing)\b/i, WHO = /^(?:the\s+\p{L}|\p{Lu}|\p{Lo}|\{\{user)/u;
const EXCEPT = /\b(?:except(?: for)?|but(?: not)?|save(?: for)?|apart from|other than|besides)\b/i;
// The changes of one block, oldest first, and how many of its lines could not be read.
function readOps(body, setup) {
  const ops = [];
  let dropped = 0, entry = null, open = null, owner = null;
  const flush = () => {
    if (!entry) return;
    const item = entry, truth = clip(plain(item.truth ?? '').replace(/^truth\s*:\s*/i, ''), LIMIT.truth);
    entry = null;
    if (EXAMPLE.test(truth) || (truth && isEmpty(truth))) return;
    // An id with nothing under it only named the truth the next lines are about.
    if (!truth) { if (['hiddenFrom', 'when', 'changes', 'clueIdeas'].some(key => item[key])) dropped++; return; }
    if (item.loose && !item.hiddenFrom && !setup) { dropped++; return; }
    const text = (key, max) => { const value = clip(plain(item[key] ?? ''), max); return EXAMPLE.test(value) ? '' : value; };
    ops.push({ op: 'add', id: item.id || null, truth, hiddenFrom: text('hiddenFrom', LIMIT.names), when: text('when', LIMIT.field), changes: text('changes', LIMIT.field), clueIdeas: text('clueIdeas', LIMIT.field) });
  };
  const change = (kind, ids, rest) => {
    if (EXAMPLE.test(rest) || (rest && isEmpty(rest))) return;
    if (!ids.length) { dropped++; return; }
    if (kind === '-') { if (!NOT_OUT.test(rest)) for (const id of ids) ops.push(resolveOp(id, rest)); return; }
    if (!rest) return;
    for (const id of ids) {
      if (kind === 'clue') ops.push({ op: 'clue', id, text: clip(plain(rest).replace(/^planted\s*:\s*/i, ''), LIMIT.clue) });
      else {
        const said = rest.split('|').filter((part, index) => !index || NAMES_ONLY.test(squash(part))).join(', '), all = /^(?:every(?:one|body)|all(?: of them)?)\b/i.test(said), left = all && EXCEPT.exec(said);
        const names = all ? [ALL_THERE.test(squash(said.slice(0, left?.index))) ? THERE : 'everyone'] : learners(said).map(name => ALL_THERE.test(name) ? THERE : name);
        if (names.length) ops.push({ op: 'learned', id, names, ...(names.includes(THERE) ? { there: true } : {}), ...(left ? { except: hiddenNames(said.slice(left.index + left[0].length)) } : {}) });
      }
    }
  };
  for (const { text, bullet } of linesOf(body)) {
    const idOnly = /^[#[(]*\s*T\s*0*(\d{1,6})\s*[\])]?\s*[:.]?$/i.exec(text);
    if (idOnly) { flush(); owner = 'T' + Number(idOnly[1]); entry = { id: owner }; open = null; continue; }
    const field = labelled(text);
    if (field) {
      const [key, value] = field;
      if (key === 'truth' && entry?.truth) { flush(); entry = {}; }
      if (!entry && key === 'skip') { open = 'skip'; continue; }
      entry ??= {};
      if (key === 'skip') open = 'skip';
      else { if (!entry[key]) entry[key] = value; open = key; }
      continue;
    }
    const swapped = CHANGE_AFTER_ID.exec(text), match = swapped ? [text, swapped[2], `${swapped[1]} ${swapped[3]}`] : CHANGE.exec(text);
    if (match) {
      const word = match[1].toLowerCase().replace(/\s+/g, '');
      const kind = /clue|^hint/.test(word) ? 'clue' : /^(?:learn|found|discovered|revealed|known)/.test(word) ? 'learned' : word === 'newtruth' || word === 'truth' || /[+＋]$/.test(word) ? '+' : '-';
      const named = readId(match[2]) ?? (kind === '+' ? null : idAtEnd(match[2]));
      // "Clue: …" with no truth named is one of the ideas a new truth lists.
      if (kind === 'clue' && !named && entry?.truth && open !== 'skip') { if (!isEmpty(match[2])) entry.clueIdeas = [entry.clueIdeas, match[2]].filter(Boolean).join('; '); open = 'clueIdeas'; continue; }
      flush();
      if (kind === '+') { entry = { id: named?.id || null, truth: named ? named.rest : match[2] }; open = 'truth'; continue; }
      const ids = named?.ids ?? (owner ? [owner] : []), rest = named ? named.rest : match[2];
      // The words of a clue may stand on the lines below it.
      open = ids.length && kind !== '-' ? { kind, ids, rest: !!rest, list: !rest || /[,;]$/.test(rest) } : null;
      if (rest || kind === '-') change(kind, ids, rest);
      continue;
    }
    if (isEmpty(text)) { open = open && typeof open === 'object' ? null : open; continue; }
    if (open === 'skip') continue;
    if (open && typeof open === 'object') {
      const last = ops.at(-1);
      // A wrapped clue goes on, a listed one is the next.
      if (open.kind === 'clue' && open.rest && !bullet && last?.op === 'clue') last.text = clip(`${last.text} ${plain(text)}`, LIMIT.clue);
      // Below "Learned T1:" stands one name on each line.
      else if (open.kind === 'clue' || open.list || bullet) { change(open.kind, open.ids, text); open.rest = true; }
      else dropped++;
      continue;
    }
    const named = readId(text);
    // "T1: The ferryman did it." starts a truth when the lines of one follow it.
    if (named?.rest && (setup || !entry)) { flush(); owner = named.id; entry = { id: named.id, truth: named.rest, loose: true }; open = 'truth'; continue; }
    // A line with a label of its own is no name.
    if (entry && open === 'hiddenFrom' && /^\p{Lu}[\p{L}' ]{1,30}:\s/u.test(text)) { open = 'skip'; continue; }
    // The rest of a long line, or a list under its label, belongs to that label.
    if (entry && typeof open === 'string') { entry[open] = [entry[open], text].filter(Boolean).join(open === 'hiddenFrom' && bullet ? ', ' : bullet && open === 'clueIdeas' ? '; ' : ' ').slice(0, LIMIT.row); continue; }
    dropped++;
  }
  flush();
  return { ops, dropped };
}
// What a reply changed in the notebook, or null when it has no update. A Continue
// can add a second block, so each block is told apart.
export function parseNotebookReply(text) {
  const located = locate(text), named = namedBlocks(text);
  if (!located && !named.length) return null;
  const blocks = (located?.found ?? []).map(block => { const read = readOps(block.body, block.kind === 'setup'); return { ops: read.ops.slice(0, LIMIT.ops), dropped: read.dropped, raw: located.source.slice(block.keyStart, block.keyEnd) }; });
  const said = [...named, ...blocks.filter(block => block.ops.length || block.dropped)];
  return said.length ? { blocks: said, ops: said.flatMap(block => block.ops), dropped: said.reduce((sum, block) => sum + block.dropped, 0), raw: blocks.map(block => block.raw).join('\n') } : null;
}
// One entry for each block a reply holds. Taken in earlier, a reply with several was known by one key for all of them.
export function notebookReplyEntries(message, parsed, index) {
  const seen = new Map(), whole = parsed?.raw && !parsed.blocks.some(block => block.raw === parsed.raw) ? notebookReplyKey(message, parsed.raw) : null;
  return (parsed?.blocks || []).map(block => {
    const n = seen.get(block.raw) || 0;
    seen.set(block.raw, n + 1);
    return { key: notebookReplyKey(message, n ? `${block.raw}#${n}` : block.raw), ...(whole ? { whole } : {}), index, ops: block.ops, dropped: block.dropped };
  });
}

// ------------------------------------------------------------- projection --
// "Ari worked it out" is your character's doing also without the word player.
const FOUND = /^(?:has |had |finally |then )?(?:found|worked|figured|learn(?:ed|t)|discovered|confronted|uncovered|read|saw|heard|solved|reali[sz]ed|pieced|got|forced|caught|overheard|exposed|asked|proved|deduced|tricked|made)\b/;
const APPLY_ORDER = { clue: 0, learned: 1, resolve: 2, add: 3 };
// Applies each reply's changes, oldest first, on top of the stored truths.
// Within a reply, clues and reveals come before additions, so a truth filed
// away in a reply frees its place for a new truth in the same reply. A clue
// for a truth the same reply adds follows that addition. Reply numbers are
// counted from 1, as the chat's message numbers are entered elsewhere.
// An own edit takes in every reply so far. A version of the last one that comes
// after it counts again: nothing here adds up, and a truth, clue or reveal that
// is there already is left as it is.
// presentAt: who was in the scene at a reply, for one that says everyone there found out.
export function projectNotebook(stored, replies, { cap, absorbed = [], nextId = 0, playerNames = [], presentAt = null } = {}) {
  const limit = notebookCap(cap), players = playerNames.filter(name => typeof name === 'string' && name.trim());
  const truths = sanitizeTruths(stored).map(item => ({ ...item, clues: item.clues.map(clue => ({ ...clue })), ...(item.resolved ? { resolved: { ...item.resolved } } : {}) }));
  const all = Array.isArray(replies) ? replies.filter(reply => reply && Array.isArray(reply.ops) && Number.isSafeInteger(reply.index) && reply.index >= 0) : [];
  const skip = takenIn(absorbed, all), isTaken = reply => skip.has(reply.key) || skip.has(reply.whole);
  // What stands before the last reply taken in was there at that edit, whether or not its lines could be read then.
  const before = Math.max(-1, ...all.filter(isTaken).map(reply => reply.index));
  let floor = Math.max(Number.isSafeInteger(nextId) && nextId > 0 ? nextId : 0, ...truths.map(item => truthNumber(item.id) ?? 0), 0);
  const events = [], book = nameBook();
  let lastUpdate = null, dropped = 0;
  const live = () => truths.filter(item => !item.past).length;
  const byNumber = id => { const number = truthNumber(id); return number === null ? null : truths.find(item => truthNumber(item.id) === number) || null; };
  const addClue = (truth, op, at) => {
    if (truth.past || !op.text || truth.clues.length >= LIMIT.clues || truth.clues.some(clue => alike(clue.text, op.text, .85))) return false;
    truth.clues.push({ turn: at, text: op.text });
    return true;
  };
  const learn = (truth, op, at) => {
    const names = hiddenNames(truth.hiddenFrom), there = op.names.includes(THERE), but = op.except ?? [];
    if (truth.past || !names.length) return false;
    const spared = new Set(but.map(name => matchName(names, name, players)));
    // "Everyone except" somebody who is not on the list says too little.
    if (op.except && !there && (!but.length || spared.has(null))) return false;
    const found = there && typeof presentAt === 'function' ? presentAt(at - 1) : null, you = players[0] || '{{user}}';
    const told = op.names.flatMap(name => name === THERE ? [...(Array.isArray(found) ? found : []), you] : name === 'everyone' ? [] : isPlayerName(name, players) ? [you] : [book.of(name)])
      .filter(name => !there || !but.some(who => matchName([name], who, players)));
    const gone = new Set(op.names.includes('everyone') ? names.filter(name => !spared.has(name)) : told.map(name => matchName(names, name, players)).filter(Boolean));
    // What your character finds out in a reply, whoever reads that reply has found out too.
    if ([...gone, ...told].some(name => isPlayer(name, players))) { told.push('the reader'); for (const name of names) if (isReader(name) && !spared.has(name)) gone.add(name); }
    const group = names.find(isGroup);
    let known = false;
    // Hidden from "everyone": whoever found it out is now an exception.
    if (group && !gone.has(group)) {
      const { who, names: knows } = exceptions(group);
      for (const name of told) if (WHO.test(name) && !NO_WHO.test(name) && name.split(/\s+/).length <= 4 && !matchName(knows, name, players) && !(isReader(name) && [...gone].some(isReader)) && allBut(who, [...knows, name]).length <= 300) { knows.push(name); known = true; }
      if (known) names[names.indexOf(group)] = allBut(who, knows.sort((a, b) => Number(isReader(a)) - Number(isReader(b))));
    }
    if (!gone.size && !known) return false;
    const left = names.filter(name => !gone.has(name));
    truth.hiddenFrom = left.join(', ');
    if (!left.length) { truth.past = true; truth.resolved = { how: 'learned', note: '', at }; }
    return true;
  };
  // Whoever a truth is hidden from under a description stays kept from it under their name.
  const callThem = ({ name, to }) => {
    if (typeof name !== 'string' || typeof to !== 'string' || hiddenNames(to).length !== 1 || isPlayer(name, players) || isPlayer(to, players)) return false;
    book.add(name, to);
    let changed = false;
    for (const truth of truths) {
      const names = truth.past ? [] : hiddenNames(truth.hiddenFrom), called = item => { const { who, names: but } = exceptions(item); return but.some(one => fold(one) === fold(name)) ? allBut(who, but.map(one => fold(one) === fold(name) ? to : one)) : fold(item) === fold(name) ? to : item; };
      const at = names.findIndex(item => called(item) !== item);
      if (at < 0) continue;
      names[at] = called(names[at]); truth.hiddenFrom = hiddenNames(names.join(', ')).join(', '); changed = true;
    }
    return changed;
  };
  for (const reply of all) {
    if (isTaken(reply) || reply.index < before) continue;
    const at = reply.index + 1;
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) dropped += reply.dropped;
    book.open(reply.index);
    for (const op of reply.ops) if (op?.op === 'named' && callThem(op)) lastUpdate = at;
    const ops = reply.ops.map((op, order) => ({ op, order })).filter(({ op }) => op && Object.hasOwn(APPLY_ORDER, op.op))
      .sort((a, b) => APPLY_ORDER[a.op.op] - APPLY_ORDER[b.op.op] || a.order - b.order).map(({ op }) => op);
    const named = new Set(ops.filter(op => op.op === 'add').map(op => truthNumber(op.id)).filter(Boolean));
    const added = new Map(), later = [], justLearned = new Set();
    let changed = false;
    for (const op of ops) {
      if (op.op === 'add') {
        // A truth copied from the notebook, also in other words, is no new one.
        const same = byNumber(op.id), copyOf = item => { if (truthNumber(op.id)) added.set(truthNumber(op.id), item); };
        const copied = truths.find(item => sameWords(item.truth, op.truth));
        if (copied) { copyOf(copied); continue; }
        // A truth without that line is hidden from your character and the reader.
        const hidden = op.hiddenFrom?.trim() ? hiddenNames(op.hiddenFrom).map(name => book.of(name)) : [players[0] || '{{user}}', 'the reader'];
        if (!hidden.length) { events.push({ kind: 'no-one', at }); continue; }
        if (live() >= limit) { events.push({ kind: 'full', at }); continue; }
        const reworded = truths.find(item => alike(item.truth, op.truth, item === same ? .7 : .85));
        if (reworded) { copyOf(reworded); events.push({ kind: 'copy', at }); continue; }
        // A full notebook lets go of the truth of its own that came out longest ago.
        if (truths.length >= NOTEBOOK_MAX_TRUTHS) {
          const oldest = truths.filter(item => item.past && item.origin === 'story').sort((a, b) => (a.resolved?.at ?? 0) - (b.resolved?.at ?? 0))[0];
          if (!oldest) { events.push({ kind: 'store-full', at }); continue; }
          truths.splice(truths.indexOf(oldest), 1);
        }
        const wanted = truthNumber(op.id);
        const number = wanted && wanted > floor && wanted <= floor + NOTEBOOK_MAX_TRUTHS && !same ? wanted : nextTruthId(truths, floor).number;
        floor = Math.max(floor, number);
        const truth = { id: formatId(number), truth: op.truth, hiddenFrom: hidden.join(', '), when: op.when || '', changes: op.changes || '',
          clueIdeas: op.clueIdeas || '', clues: [], past: false, origin: 'story', addedAt: at };
        truths.push(truth);
        if (wanted) added.set(wanted, truth);
        changed = true;
        continue;
      }
      const truth = byNumber(op.id);
      // A clue for an id this reply adds waits for that addition.
      if (op.op !== 'resolve' && (!truth || truth.past) && named.has(truthNumber(op.id))) { later.push(op); continue; }
      if (!truth) { dropped++; continue; }
      // How it came out says more than that everyone knows now.
      if (truth.past && !(op.op === 'resolve' && justLearned.has(truth))) continue;
      if (op.op === 'clue') { if (!addClue(truth, op, at)) continue; }
      else if (op.op === 'learned') { if (!learn(truth, op, at)) continue; if (truth.past) justLearned.add(truth); }
      else {
        const note = typeof op.note === 'string' ? op.note : '', how = RESOLUTION_IDS.has(op.how) ? op.how : 'out';
        const byPlayer = how === 'out' && players.some(name => fold(note).startsWith(fold(name) + ' ') && FOUND.test(fold(note).slice(fold(name).length + 1)));
        truth.past = true;
        truth.resolved = { how: byPlayer ? 'player' : how, note, at };
      }
      changed = true;
    }
    for (const op of later) { const truth = added.get(truthNumber(op.id)); if (truth && (op.op === 'clue' ? addClue(truth, op, at) : learn(truth, op, at))) changed = true; }
    if (changed) lastUpdate = at;
  }
  // After an own edit the changes sit in the record, with the reply that made them.
  if (lastUpdate === null) lastUpdate = Math.max(0, ...truths.flatMap(item => [item.addedAt ?? 0, item.resolved?.how !== 'user' ? item.resolved?.at ?? 0 : 0, ...item.clues.map(clue => clue.turn)])) || null;
  return { truths, nextId: floor, events: events.slice(-20), lastUpdate, dropped };
}
// Whether this chat's story keeps a notebook, and the notebook as its replies left it.
export const notebookOn = values => !!values && typeof values === 'object' && values['notebook.tracking'] !== false;
// told: the replies as the chat was read, or null when it was not.
export function notebookOf(values, replies, { user = '', told = replies, presentAt = null } = {}) {
  const on = notebookOn(values), v = sinceLast(values && typeof values === 'object' ? values : {}, 'notebook', on ? told : null);
  return projectNotebook(v['demo.notebook'], on ? replies : [], { cap: v['notebook.maxTruths'], absorbed: v['notebook.absorbed'], nextId: v['notebook.nextId'],
    playerNames: [user], presentAt });
}

// The values to save when the author changes something: the notebook as it stands, the replies in
// it, and what the newest of them changed.
export function notebookTakeIn(values, replies, view, { user = '', presentAt = null } = {}) {
  const patch = takeReplies(values, 'notebook', replies, list => ({ 'demo.notebook': notebookOf(values, list, { user, presentAt }).truths }), NOTEBOOK_ABSORBED_MAX);
  return replies?.length ? { ...patch, 'demo.notebook': view.truths, 'notebook.nextId': view.nextId } : patch;
}

// ----------------------------------------------------------------- prompt --
const AMOUNT = limit => limit === 1 ? 'one truth' : limit === 2 ? 'one or two truths' : limit === 3 ? 'two or three truths' : `two to ${limit} truths`;
const ENDED = { player: 'worked out by', offscreen: 'settled off screen, unseen so far', out: 'came out in the story', learned: 'everyone it was hidden from knows now' };
// What the story model receives each reply while tracking is on: the live
// truths in the original notebook form, what came out lately, and the rules.
// While nothing is live it is asked to open the notebook in this reply.
// `latest` is the number of messages so far; `seeds` says whether Planted Seeds keeps what is still to come.
export function notebookPrompt(truths, { cap, nextId = 0, user = '', latest = null, seeds = false } = {}) {
  const who = squash(user) || '{{user}}', limit = notebookCap(cap), all = sanitizeTruths(truths);
  const live = all.filter(item => !item.past), room = limit - live.length;
  const next = nextTruthId(all, Number.isSafeInteger(nextId) ? nextId : 0), sample = live[0]?.id;
  const entry = (item, size) => [
    item.id,
    'Truth: ' + clip(item.truth, size.truth),
    'Hidden from: ' + (hiddenNames(item.hiddenFrom).map(name => name === '{{user}}' ? who : name).join(', ') || 'no one'),
    item.when.trim() && 'Comes out when: ' + clip(item.when, size.field),
    item.changes.trim() && 'What it changes: ' + clip(item.changes, size.field),
    item.clueIdeas.trim() && 'Clue ideas: ' + clip(item.clueIdeas, size.field),
    ...(item.clues.length ? ['Clues planted:', ...item.clues.slice(-size.clues).map(clue => `- ${clue.turn < 1 ? 'earlier' : `reply ${clue.turn}`}: ${clip(clue.text, size.clue)}`)] : []),
  ].filter(Boolean).join('\n');
  const form = id => [`Truth+: ${id} what is actually true, in a few plain sentences, enough to write every later clue and the reveal from`,
    'Hidden from: everyone in the story who does not know it, each by name, and the reader when the story has not shown it on the page',
    'Comes out when: what has to happen for it to come out',
    'What it changes: who acts differently once it is out, and how',
    'Clue ideas: two or three small things that point to it and could also mean something else'];
  const out = ['<Author_Notebook>', `The author's private notebook: hidden truths that are already so in this story and have not come out yet. Only you read it. ${who}, the player and the characters do not know it exists; never mention it.`, ''];
  let used = 0;
  for (const item of live) {
    const full = entry(item, PROMPT.full), text = used + full.length <= PROMPT.space ? full : entry(item, PROMPT.short);
    out.push(text, ''); used += text.length;
  }
  if (live.length) out.push(`Live truths: ${live.length} of ${limit}. Next id: ${next.id}.`, '');
  const ended = all.filter(item => item.past && item.resolved && item.resolved.how !== 'user' && (!Number.isSafeInteger(latest) || latest - (item.resolved.at ?? 0) <= PROMPT.recent))
    .sort((a, b) => (b.resolved.at ?? 0) - (a.resolved.at ?? 0)).slice(0, PROMPT.ended);
  if (ended.length) out.push('Out already (play out what they change; never hide them again or write them as new truths):',
    ...ended.map(item => `- ${item.id}${item.resolved.at > 0 ? `, reply ${item.resolved.at}` : ''}, ${ENDED[item.resolved.how]}${item.resolved.how === 'player' ? ` ${who}` : ''}: ${clip(item.truth, 200)}${item.resolved.note ? ` (${clip(item.resolved.note, 120)})` : ''}`), '');
  if (!live.length) out.push(`${ended.length ? 'No truth is live now' : 'It is empty'}, so write ${AMOUNT(limit)} in this reply, built from the setting, the characters and their lore, and the story so far. If this story follows a known canon, draw on what that canon keeps hidden, where the story has not changed it. A good truth has not been given away on the page yet, and once it is out, earlier scenes read differently.`,
    `Write each one like this, from ${next.id} on, one below the other, ${BLOCK_PLACEMENT}:`, '<!--<Notebook_Update>', ...form(next.id), '</Notebook_Update>-->', '');
  out.push('Rules:',
    `- A truth is about the world and the other characters, and it is true now: a deed, a past, a tie, a hidden motive. ${seeds ? 'Something still to come belongs in Seeds_Update, not here.' : 'Something still to come is not one.'} ${who}'s own past, thoughts and secrets belong to the player, and nothing ${who} already knows is a hidden truth.`,
    '- Keep the story consistent with every truth. Whoever knows one guards it, avoids it or acts on it; whoever it is hidden from, or never had a way to hear of it, does not know, suspect or hint at it without a cause in the story.',
    '- Plant a clue now and then: small, really there in the scene, and able to mean something else. Most replies carry none, and nobody points it out.',
    `- When ${who} goes where a truth is kept, asks someone who would tell, or puts the clues together, ${who} finds it. A truth is safe through where it is and who guards it, never by refusing an answer the scene gives. When one comes out, play out what it changes.`,
    '- The player can read the Character thoughts, the World State lines, the quests and the reasons in the other update blocks. While a truth is hidden from the reader, none of them gives it away; a thought may circle around it at most.');
  if (live.length) out.push(
    `- Every reply, check: did the story show a clue, who on a Hidden from list saw, was told or worked out a truth, or did one come out? Report it ${BLOCK_PLACEMENT}, with only the lines that apply. Otherwise leave the block out; most replies need none.`,
    '<!--<Notebook_Update>', `Clue ${sample}: the small thing this reply showed`, `Learned ${sample}: everyone on its Hidden from list who found it out, each by name`, `Truth-: ${sample} player, offscreen or out (how it came out)`, ...(room > 0 ? form(next.id) : []), '</Notebook_Update>-->',
    `- Learned is for someone who found it out while others still do not know. Truth- closes it for good: player when ${who} worked it out, offscreen when it was settled out of sight, out when it came out in the story. A guess, a suspicion or a rumour is not a reveal.`,
    `- A truth never changes once written; it gains clues and comes out. One that what the chat has shown makes impossible is closed as offscreen. ${room > 0 ? `Write a new one only when the story has grown a new secret, at most one per reply, and only while fewer than ${limit} are live.` : `No Truth+ now: ${live.length} ${live.length === 1 ? 'is' : 'are'} live and the limit is ${limit}.`}`);
  out.push('- An OOC reply has no block.', '</Author_Notebook>');
  return out.join('\n');
}

// A short, stable key for one reply version (see replyKey).
export function notebookReplyKey(message, raw) {
  return replyKey('n', message, raw);
}
