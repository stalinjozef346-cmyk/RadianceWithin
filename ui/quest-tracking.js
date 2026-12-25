// Quest tracking for story replies: the player's quests, tasks and promises as
// the story leaves them. Each story reply receives the open ones and reports in
// a hidden <Quests_Update> block what was offered, accepted, moved on, finished
// or given up. Nothing is written back by the host: the workspace and the
// pop-up read the active transcript, so swipes, edits and deleted replies count
// as shown, and the author's own change takes the story's reports into the journal.
// Pure except for the projector at the end, which reads state.host.quests.
import { QUEST_LIMITS, cleanQuestText, normalizeQuests, setQuestProjector } from './quest-model.js';
import { findPerson } from './bonds-model.js';
import { BLOCK_PLACEMENT, locateHiddenBlocks, plainWidth, replyKey, takenIn } from './reply-blocks.js';
import { dayName, dueStands, pointOf, seedDue, spanText } from './story-due.js';
import { formatClock } from './world-clock.js';
import { isPlayerName } from './world-model.js';
import { namedBlocks } from './story-names.js';
import { plainRow } from './loose-lines.js';
import { sinceLast, takeReplies } from './last-reply.js';

export const QUESTS_KEY = /^q[0-9a-f]{16}$/;
export const QUESTS_ABSORBED_MAX = 20000;
export const QUEST_TRACK_LIMITS = Object.freeze({ ops: 24, reason: 240, full: 14, closed: 6, prompt: 7000 });
export const OWN_GOAL = 'Your own goal';

const squash = value => cleanQuestText(value).replace(/\s+/g, ' ').trim();
const clip = (value, max) => { const text = squash(value); return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text; };
const unmark = value => String(value ?? '').replace(/<[^<>]*>/g, '').replace(/\*\*+|__+|`+/g, '');
// The quotation marks round a whole title go; the ones inside it stay, as in 'The "Old Gate"'.
const QUOTES = { '"': '"', '“': '”“', '”': '”', '„': '“”', '«': '»', '»': '«', '「': '」', '『': '』', '《': '》' };
const QUOTE = /["“”„«»「」『』《》]/g;
function unquote(value) {
  const text = squash(value);
  if (/^[‚‘][^‚‘]+[‘’]$/.test(text)) return text.slice(1, -1).trim();
  // One mark alone at an end: the other one got lost.
  if (text.match(QUOTE)?.length === 1) return text.replace(/^["“”„«»「」『』《》]|["“”„«»「」『』《》]$/, '').trim();
  if (text.length < 3 || !QUOTES[text[0]]?.includes(text.at(-1))) return text;
  // In '"Old Gate" and "New Gate"' the first mark closes before the end: one that opens stands after a space.
  const inside = text.slice(1, -1).trim(), next = inside.search(QUOTE);
  return next <= 0 || /[\s(\[]/.test(inside[next - 1]) || '„「『《'.includes(inside[next]) ? inside : text;
}
const fold = value => plainWidth(value).replace(QUOTE, '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/[’`]/g, "'").replace(/^(?:the|a|an)\s+/, '').replace(/[.!]+$/, '');
const STOP = new Set(['the', 'a', 'an', 'to', 'for', 'of', 'with', 'in', 'on', 'at', 'from', 'by', 'and', 'his', 'her', 'their', 'your', 'my', 'some', 'is', 'are']);
const keyWords = value => [...new Set(fold(value).split(/[^\p{L}\p{N}']+/u).map(word => word.replace(/'s$|'+$/, '')).filter(word => word && !STOP.has(word)))];
const overlap = (a, b) => { const shared = a.filter(word => b.includes(word)).length; return shared ? shared / (a.length + b.length - shared) : 0; };
const holds = (all, some) => some.length > 0 && some.every(word => all.includes(word));
const onlyOne = list => list.length === 1 ? list[0] : null;
const isOpen = quest => quest.status === 'offered' || quest.status === 'active' || quest.status === 'ready';

// ----------------------------------------------------------------- parse --
const VERBS = {
  offered: 'offered', offer: 'offered', new: 'offered', posted: 'offered', requested: 'offered', request: 'offered',
  accepted: 'accepted', accept: 'accepted', started: 'accepted', taken: 'accepted', agreed: 'accepted', begun: 'accepted', resumed: 'accepted',
  progress: 'progress', 'in progress': 'progress', progressed: 'progress', advanced: 'progress', step: 'progress',
  ongoing: 'progress', continued: 'progress', continuing: 'progress', active: 'progress',
  ready: 'ready', 'ready to turn in': 'ready', 'ready to hand in': 'ready', 'ready to report': 'ready', 'goals met': 'ready', 'all goals met': 'ready',
  updated: 'updated', update: 'updated', changed: 'updated', renamed: 'updated',
  postponed: 'held', paused: 'held', 'on hold': 'held', delayed: 'held',
  completed: 'completed', complete: 'completed', done: 'completed', finished: 'completed', 'handed in': 'completed', 'turned in': 'completed', fulfilled: 'completed',
  accomplished: 'completed', achieved: 'completed', solved: 'completed', resolved: 'completed',
  rewarded: 'rewarded', 'reward received': 'rewarded', paid: 'rewarded',
  failed: 'failed', expired: 'failed', withdrawn: 'failed',
  abandoned: 'abandoned', dropped: 'abandoned', cancelled: 'abandoned', canceled: 'abandoned', 'given up': 'abandoned',
  declined: 'declined', 'turned down': 'declined', refused: 'declined', rejected: 'declined',
};
const WORDS = Object.keys(VERBS).sort((a, b) => b.length - a.length).join('|'), KIND = '(?:(?:main|side|new|personal)\\s+)?(quest|task|chore|errand|job|goal|promise|favou?r|bounty|mission)';
const VERB = new RegExp(`^\\[?(${WORDS})(?:\\s+(quest|task|chore|errand|job|goal|promise))?\\s*(?:\\]\\s*:?|:|\\||\\s[–—-]\\s|→|->)\\s*(.+)$`, 'i');
// "Quest completed: Goblin hunt", "Task offered: ..."
const KIND_VERB = new RegExp(`^${KIND}\\s+(${WORDS})\\s*:\\s*(.+)$`, 'i');
// "Side quest: Deliver a letter | From: Otto": what it is without what became of it.
const KIND_ONLY = new RegExp(`^${KIND}\\s*:\\s*(.+)$`, 'i');
// "Goblin hunt [completed] from Captain Holt", as the list the story is given puts it.
const LISTED = new RegExp(`^([^|[\\]]{2,140}?)\\s*(?:\\[\\s*(${WORDS})\\b[^\\]]*\\]|\\(\\s*(${WORDS})\\s*\\))(?:\\s+from\\s+([^|]{1,80}?))?\\s*(?:[|:]\\s*(.*))?$`, 'i');
const LABELS = [
  ['kind', /^(?:type|kind)$/], ['giver', /^(?:from|giver|given by|quest giver|client|asked by|for)$/], ['to', /^(?:title|name|new (?:title|name)|now called|renamed(?: to)?)$/],
  ['ungoal', /^(?:goals?|objectives?|steps?)\s+(?:removed|dropped|cancell?ed|struck|no longer needed)$/],
  ['goal', /^(?:goals?|objectives?|steps?|to do)(?:\s*\d{1,2})?$/], ['reward', /^(?:rewards?|payment|pay|promised)$/],
  ['location', /^(?:where|location|place|at)$/], ['deadline', /^(?:due|deadline|when|by when|until|before)$/],
  ['description', /^(?:about|description|details?|summary)$/], ['info', /^(?:notes?|info|information|additional information|hint)$/],
  ['why', /^(?:why|reason|because|how)$/], ['status', /^status$/],
];
const labelOf = raw => { const key = squash(raw).toLowerCase(); return LABELS.find(([, pattern]) => pattern.test(key))?.[0] || ''; };
const EMPTY_LINE = /^(?:none|nothing(?: (?:new|changed|to (?:report|add|change)))?|no (?:new |open |active |quest |other )*(?:changes?|updates?|quests?|tasks?|chores?|requests?|entries)(?: (?:this|here|in this|to report|yet)\b.{0,20})?|unchanged|(?:the )?same(?: as before)?|as before|n\/a|-+|\.+)\.?$/i;
// "30 silver → 50 silver" is 50 silver.
const latest = value => { const last = value.split(/\s*(?:→|➔|➜|[-=]>)\s*/).filter(Boolean).at(-1); return last ?? value; };
const LIFTED = /^(?:lifted|removed|cancell?ed|gone|no longer\b.*|no deadline(?: (?:any ?more|now))?|none (?:any ?more|now))\.?$/i;
const UNSAID = /^(?:unknown|unspecified|not (?:said|stated|specified|given|mentioned|known|set)|unclear|n\/a|na|tbd|\?+|-+|none (?:given|stated|mentioned|specified))\.?$/i;
const NO_REWARD = /^(?:none|no|nothing|no reward|none offered|no reward offered|free|unpaid)\.?$/i;
// Thanks and trust are not a payment: how somebody feels about it is kept by Bonds.
const FEELING = "(?:gratitude|thanks|a thank you|trust|good ?will|respect|affection|approval|appreciation|friendship|reputation)";
const GOODWILL = new RegExp(`^(?:(?:just|only|simply)\\s+)?(?:(?:his|her|their|my|the|[\\p{L}-]+['’]s?)\\s+)?(?:(?:sincere|heartfelt|deep|quiet|honest|warm|increased|more)\\s+)?${FEELING}(?:\\s*(?:,|and|&)\\s*(?:(?:his|her|their|some|more)\\s+)?${FEELING})*\\.?$`, 'iu');
// What the instructions themselves write as an example: never a real entry.
const PLACEHOLDER = /^(?:title|quest title|\[[^\]]*\]|name|who asks|what to do|what was promised|place|when|the request in one sentence)$/i;
const RECEIVED = /^(.*?)[\s,;:(–—-]*\b(?<!\b(?:half|part|partly|partially)\s)(?:received|collected|paid(?: out)?|handed over|given)\b(?:\s+(?:in (?:advance|full)|already|up ?front|on the spot|(?:by|from)\s[^()|]{1,60}))?\)?\.?$/i;
const NOT_RECEIVED = /\b(?:not|never|un|isn't|wasn't|yet to be|to be)\s*(?:yet\s+)?(?:been\s+)?(?:received|collected|paid|handed over|given)\b|\bunpaid\b/i;
const COUNTED = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const NUMBER_WORD = `(?:${Object.keys(COUNTED).join('|')})`;
const OF = new RegExp(`\\b(${NUMBER_WORD}|\\d[\\d,]*)\\s+(of|out of)\\s+(?:the\\s+)?(${NUMBER_WORD}|\\d[\\d,]*)\\b`, 'gi');
const digits = word => COUNTED[word.toLowerCase()] ?? word;
const whole = value => { const n = Number(String(value).replace(/,/g, '')); return Number.isSafeInteger(n) && n >= 0 && n <= QUEST_LIMITS.count ? n : null; };

// "Goblins defeated 3/5", "Goblins defeated: 3 of 5", "Find the cat (done)", "Goblins +1".
// moving: a report of progress, where a bare "Find the cat done" says it is done; in a
// new request it is only how the goal is put ("Get the washing done").
export function parseGoal(raw, moving = false) {
  let value = squash(raw).replace(/^(?:[-*•]|\d{1,2}[.)])\s+/, '').replace(OF, (_, a, of, b) => `${digits(a)} ${of} ${digits(b)}`);
  // "[x] Report to Holt" and "[ ] Report to Holt"
  const box = /^(?:\[\s*([xX✓✔]?)\s*\]|([☑✅✓✔])|[☐⬜])\uFE0F?\s*(?=\S)/u.exec(value);
  if (box) value = value.slice(box[0].length) + (/\d\s*\/\s*\d|\(done\)$/.test(value) ? '' : box[1] || box[2] ? ' (done)' : ' (open)');
  // "3/5 (two more slain)": what is said after the count is not the goal's name.
  value = value.replace(/(\d\s*(?:\/|\bof\b|\bout of\b)\s*\d[\d,]*)(?:\s*\([^()]*\)|\s+[–—-]\s+[^()]*)$/i, '$1');
  if (!value || EMPTY_LINE.test(value)) return null;
  const text = part => clip(squash(part).replace(/[\s:;,(\[–—-]+$/, ''), QUEST_LIMITS.objectiveText);
  const count = /^(.*?)[\s:(\[–—-]*(\d[\d,]*)\s*(?:\/|\bof\b|\bout of\b)\s*(\d[\d,]*)\s*[)\]]?\.?$/i.exec(value);
  if (count) {
    const current = whole(count[2]), target = whole(count[3]);
    if (current !== null && target) return { text: text(count[1]), current: Math.min(current, target), target };
  }
  const plus = /^(.*?)[\s:(–—-]*\+\s*(\d[\d,]*)\s*\)?$/.exec(value);
  if (plus && whole(plus[2])) return { text: text(plus[1]), add: whole(plus[2]) };
  // "Field cleared 50%": how much of the goal is met, whatever it counts.
  const share = moving && /^(.*?)[\s:(–—-]*(\d{1,3})\s*%\s*\)?\.?$/.exec(value);
  if (share) return { text: text(share[1]), share: Math.min(100, Number(share[2])), said: value };
  // Still open: said, but nothing moved.
  const still = /^(.*?)(?:\s*[:(\[–—]\s*|\s+-\s+)(?:(?:still )?(?:open|pending|ongoing|in progress|under way|underway|to do|unchanged|remaining|waiting)|not (?:yet )?started|started|begun)\s*[)\]]?\.?$/iu.exec(value);
  if (still && moving) return { text: text(still[1]), open: true };
  const so = moving && /^(.*?)\s*:\s*(?:(\d[\d,]*)|all(?: (?:of them|\p{L}+|\d+))?(?: (?:done|met))?)\.?$/iu.exec(value);
  if (so && squash(so[1])) return { text: text(so[1]), ...(so[2] ? { count: whole(so[2]) } : { done: true }), said: value };
  const done = /^(.*?)(?:\s*[:(\[–—]\s*|\s+-\s+)(not (?:yet )?(?:done|met|finished)|not yet|done|met|completed?|finished|yes|✓|✔)\s*[)\]]?\.?$/iu.exec(value)
    ?? (moving ? /^(.*?)(?:\s+(?![✓✔✅])|\s*(?=[✓✔✅]))(not (?:yet )?(?:done|met|finished)|done|met|completed?|finished|✓|✔|✅)\uFE0F?\.?$/iu : /^(.*?)\s*(✓|✔)$/u).exec(value);
  if (done && squash(done[1])) return { text: text(done[1]), ...(/^not/i.test(done[2]) ? { current: 0 } : { done: true }) };
  if (/^(?:done|met|completed?|finished|all|✓|✔)\.?$/iu.test(value)) return { text: '', done: true };
  // "Two goblins defeated": a number that is part of the words, for a goal that counts.
  const said = moving && new RegExp(`^(?:(${NUMBER_WORD}|\\d{1,6})\\s+(\\S.*)|(\\S.*?)\\s+(${NUMBER_WORD}|\\d{1,6}))$`, 'i').exec(value);
  if (said) return { text: text(value), count: whole(digits(said[1] ?? said[4])), rest: text(said[2] ?? said[3]) };
  return { text: text(value) };
}
function rewardOf(raw) {
  const value = squash(raw);
  if (!value || UNSAID.test(value) || PLACEHOLDER.test(value)) return null;
  if (NO_REWARD.test(value) || GOODWILL.test(value)) return { mode: 'none' };
  const got = NOT_RECEIVED.test(value) ? null : RECEIVED.exec(value);
  if (!got && !NOT_RECEIVED.test(value) && /^(?:received|collected|paid(?: out)?|handed over)\b(?!.*\b(?:later|soon|tomorrow|tonight|after|when|once|on)\b)/i.test(value)) return { received: true, text: '' };
  if (got || /^(?:yes|y)$/i.test(value)) return { received: true, text: clip(got?.[1] ?? '', QUEST_LIMITS.rewardText), ...(/\b(?:in advance|up ?front)\b/i.test(value) ? { early: true } : {}) };
  return { text: clip(value.replace(/[\s,;(]*\b(?:not (?:yet )?(?:received|paid)|unpaid)\b\)?\.?$/i, ''), QUEST_LIMITS.rewardText) };
}
function kindOf(raw) {
  const value = fold(raw);
  if (/\b(?:chores?|housework|household)\b/.test(value)) return 'chore';
  if (/\b(?:quest|bounty|mission|contract|commission)\b/.test(value)) return 'quest';
  return /\b(?:task|errand|favou?r|promise|goal|job|request|plan)\b/.test(value) ? 'task' : '';
}
const FIELD_MAX = { giver: QUEST_LIMITS.giverName, location: QUEST_LIMITS.location, deadline: QUEST_LIMITS.deadline, description: 600, info: 600, status: 40 };
// What the journal itself adds to a deadline ("within 5 days (said on 1 May; 2 days left)") is not part of it.
const DUE_NOTE = /\s*\((?:said on|its time has passed|due (?:by|today|now)|\d+ days? left)\b.*\)\.?$/i;
const moves = op => op.op === 'progress' || op.op === 'completed';
// "Goblins defeated 3/5, Report to Holt 1/1" and "1) find Rem 2) give her the letter" are two goals each.
function goalsIn(value) {
  const parts = value.split(/\s*;\s*/).flatMap(part => /^1[.)]\s/.test(part) ? part.split(/\s*,?\s+(?=\d{1,2}[.)]\s)/) : [part]);
  return parts.flatMap(part => { const listed = part.split(/\s*,\s+(?:and\s+)?/); return listed.length > 1 && listed.every(item => /\d\s*(?:\/|\bof\b|\bout of\b)\s*\d|(?:\(\s*done\s*\)|[✓✔✅]\uFE0F?)$/i.test(item)) ? listed : [part]; });
}
function readField(op, key, raw) {
  const value = key === 'goal' || key === 'why' ? squash(raw) : latest(squash(raw));
  if (!value || key !== 'why' && EMPTY_LINE.test(value) && key !== 'reward' || key === 'reward' && /^(?:(?:the )?same|unchanged|no changes?|as before)\b.{0,20}$/i.test(value)) return;
  if (key === 'to') { op.to = clip(unquote(value), QUEST_LIMITS.title); return; }
  if (key === 'ungoal') { (op.ungoals ??= []).push(...value.split(/\s*;\s*/).filter(Boolean).slice(0, QUEST_LIMITS.objectives).map(part => clip(part.replace(/\s*\d+\s*\/\s*\d+$/, ''), QUEST_LIMITS.objectiveText))); return; }
  if (key === 'deadline' && LIFTED.test(value)) { op.lifted = true; return; }
  if (key === 'goal') {
    for (const part of goalsIn(value)) {
      const goal = parseGoal(part, moves(op));
      if (goal && !PLACEHOLDER.test(goal.text) && op.goals.length < QUEST_LIMITS.objectives) op.goals.push(goal);
    }
  } else if (key === 'reward') { const reward = rewardOf(value); if (reward) op.reward = reward; }
  else if (key === 'kind') { const kind = kindOf(value); if (kind) op.kind = kind; }
  else if (key === 'why') op.reason = clip(value, QUEST_TRACK_LIMITS.reason);
  else if (!UNSAID.test(value) && !/^none\.?$/i.test(value) && !PLACEHOLDER.test(value)) op[key] = clip(key === 'deadline' ? value.replace(DUE_NOTE, '') || value : value, FIELD_MAX[key]);
}
function readPart(op, raw) {
  const part = squash(raw);
  if (!part) return;
  const pair = /^([^:]{1,30}?)\s*:\s*(.*)$/.exec(part), key = pair ? labelOf(pair[1]) : '';
  if (key) { readField(op, key, pair[2]); return; }
  const goal = parseGoal(part, moves(op));
  if (goal && ('current' in goal || 'add' in goal || 'share' in goal || goal.done || goal.open || 'count' in goal && !('rest' in goal))) { if (op.goals.length < QUEST_LIMITS.objectives) op.goals.push(goal); }
  else if (op.op === 'offered' || op.op === 'accepted') op.description ||= clip(part, FIELD_MAX.description);
  else op.reason ||= clip(part, QUEST_TRACK_LIMITS.reason);
}
// "(Part 1)", "(2)", "(第二章)": a bracket that is part of a title, not a reason.
const PART = /^(?:(?!(?:day|night|reply|message|turn|at|by|on|in|around|about)\b)[\p{L}.]{1,14}\s*)?(?:#|n[°ºo]\.?)?\s*(?:\d{1,3}|[ivx]{1,5})$|^(?:part|act|chapter|book|volume|phase|stage|round)\s+[\p{L}\d]+$|^第?[一二三四五六七八九十\d]{1,3}[部章話话回卷幕]$/iu;
// An offer has nothing to explain yet, so a few words in brackets are its name as well: "(The Night Shift)".
const named = (op, note) => PART.test(note) || op === 'offered' && !kindOf(note) && !/[.!?,;]/.test(note) && note.split(/\s+/).length <= 4;
const STATUS_AFTER = /^([^|]{2,140}?)\s*(?::|\||–|—|\s-\s|→|->)\s*(accepted|completed|failed|abandoned|declined|in progress|progress|updated)\b\s*[:.]?\s*(.*)$/i;
const FIELD_NAMES = '(?:from|giver|given by|goals?|objectives?|rewards?|where|location|due|deadline|type|about|why|reason|status)';
// What a line says when it leaves out the verb, with the verb the rest of it means; or the line itself.
function withVerb(line) {
  if (VERB.test(line)) return { line };
  const kind = KIND_VERB.exec(line);
  if (kind) return { line: `${kind[2]} ${/^(?:bounty|mission)$/i.test(kind[1]) ? 'quest' : /^favou?r$/i.test(kind[1]) ? 'task' : kind[1]}: ${kind[3]}` };
  const listed = LISTED.exec(line);
  if (listed) return { line: `${listed[2] ?? listed[3]}: ${listed[1]}${listed[4] ? ` | From: ${listed[4]}` : ''}${listed[5] ? ` | ${listed[5]}` : ''}` };
  const only = KIND_ONLY.exec(line);
  if (only && (only[2].includes('|') || !/\d\s*\/\s*\d+\s*$/.test(only[2])) && !labelOf(line.split(':')[0])) return { line: `offered: ${only[2]}`, kind: kindOf(only[1]), loose: true };
  // "Goblin hunt | Goal: Goblins defeated 3/5"
  if (/^[^:|]{2,140}\|\s*[^:|]{1,30}:/.test(line) && !labelOf(line.split('|')[0])) return { line: `offered: ${line}`, loose: true };
  // "Goblin hunt: Goblins defeated 3/5"
  if (/^[^:|]{2,140}:\s*[^:|]*\d\s*\/\s*\d+/.test(line) && !labelOf(line.split(':')[0])) return { line: `progress: ${line}` };
  return { line };
}
// echo: the record itself, copied back; its lines without a verb are no news.
function questOps(body, dropped, echo = false) {
  const ops = [];
  for (const raw of plainWidth(unmark(body)).replace(/\r\n?/g, '\n').split('\n')) {
    const plain = squash(plainRow(raw)).replace(new RegExp(`\\s+[–—-]\\s+(?=${FIELD_NAMES}\\s*:)`, 'gi'), ' | ');
    if (!plain || EMPTY_LINE.test(plain)) continue;
    const { line, kind: lineKind, loose } = echo ? { line: plain } : withVerb(plain);
    // "Slay the wolves: Completed (all dead)" says it the other way round.
    const after = VERB.test(line) ? null : STATUS_AFTER.exec(line), match = VERB.exec(after && !labelOf(after[1]) ? `${after[2]}: ${after[1]} ${after[3]}` : line);
    if (!match) {
      // A field on its own line belongs to the entry above it.
      const pair = /^([^:|]{1,30}?)\s*:\s*(.*)$/.exec(line);
      if (ops.length && pair && labelOf(pair[1])) { for (const part of line.split('|')) readPart(ops.at(-1), part); continue; }
      // "[x] Report to Holt" under it is one of its goals.
      const goal = ops.length && /^(?:\[\s*[xX✓✔]?\s*\]|[☑✅✓✔☐⬜])/u.test(line) ? parseGoal(line, moves(ops.at(-1))) : null;
      if (goal && ops.at(-1).goals.length < QUEST_LIMITS.objectives) { ops.at(-1).goals.push(goal); continue; }
      dropped.count++;
      continue;
    }
    const op = { op: VERBS[match[1].toLowerCase()], title: '', goals: [], reason: '' };
    if (match[2]) op.kind = kindOf(match[2]) || undefined;
    if (lineKind) op.kind = lineKind;
    if (loose) op.loose = true;
    const parts = match[3].split('|');
    let head = squash(parts.shift());
    if (EMPTY_LINE.test(head)) continue;
    // "Offered: Quest: Deliver a letter"
    const within = KIND_ONLY.exec(head);
    if (within) { op.kind ??= kindOf(within[1]) || undefined; head = squash(within[2]); }
    if (op.op === 'updated') { const steps = head.split(/\s*(?:→|➔|➜|[-=]>|\brenamed (?:to|as)\b)\s*/i).filter(Boolean); if (steps.length === 2) { head = steps[0]; op.to = clip(unquote(steps[1]), QUEST_LIMITS.title); } }
    const reason = /^(.+?)\s*\(([^()]*)\)\s*\.?$/.exec(head);
    if (reason && !/^\d[\d,]*\s*\/\s*\d/.test(reason[2]) && !named(op.op, squash(reason[2]))) { head = squash(reason[1]); op.reason = clip(reason[2], QUEST_TRACK_LIMITS.reason); }
    // "Progress: Kill 5 goblins 3/5" and "Progress: Kill 5 goblins: goblins defeated 3/5".
    if (op.op === 'progress' || op.op === 'updated' || loose) {
      const counted = /^(.{2,140}?)(?:\s*[:–—]\s*(.*?))?[\s(]+(\d[\d,]*\s*\/\s*\d[\d,]*)\)?$/.exec(head);
      if (counted) { const goal = parseGoal(`${counted[2] ?? ''} ${counted[3]}`); if (goal) { op.goals.push(goal); head = squash(counted[1]); } }
    }
    op.title = clip(unquote(head), QUEST_LIMITS.title);
    for (const part of parts) readPart(op, part);
    if (!op.title || PLACEHOLDER.test(op.title) || !/\p{L}/u.test(op.title)) { dropped.count++; continue; }
    if (op.op === 'offered' && /\b(?:accepted|active|in progress|started)\b/i.test(op.status ?? '')) op.op = 'accepted';
    // "Updated: Slay the wolves | Status: Completed" ends it.
    const ended = (loose || ['updated', 'progress'].includes(op.op)) && /^(?:completed|failed|abandoned|declined)\b/i.exec(op.status ?? '');
    if (ended) op.op = VERBS[ended[0].toLowerCase()] ?? op.op;
    delete op.status;
    ops.push(op);
  }
  return ops;
}
// What a reply changed in the journal, or null when it has no quest update.
export function parseQuestsReply(text) {
  const located = locateHiddenBlocks(text);
  const found = located?.found.filter(item => item.name === 'Quests_Update') ?? [];
  const blocks = namedBlocks(text);
  if (!found.length && !blocks.length) return null;
  for (const block of found) {
    const dropped = { count: 0 };
    const raw = located.source.slice(block.start, block.end);
    const ops = questOps(block.body, dropped, /^\W*Current/i.test(raw)).slice(0, QUEST_TRACK_LIMITS.ops);
    if (ops.length || dropped.count) blocks.push({ ops, dropped: dropped.count, raw });
  }
  return blocks.length ? { blocks, ops: blocks.flatMap(block => block.ops), dropped: blocks.reduce((sum, block) => sum + block.dropped, 0) } : null;
}
export const questsReplyKey = (message, raw) => replyKey('q', message, raw);
export function questsReplyEntries(message, parsed, index) {
  const seen = new Map();
  return (parsed?.blocks || []).map(block => {
    const n = seen.get(block.raw) || 0;
    seen.set(block.raw, n + 1);
    return { key: questsReplyKey(message, n ? `${block.raw}#${n}` : block.raw), index, ops: block.ops, dropped: block.dropped };
  });
}

// ------------------------------------------------------------- projection --
// The same id every time a reply is read, so the page finds the quest again.
function storyQuestId(seed, taken) {
  const hash = start => { let h = start >>> 0; for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0'); };
  const base = `q_s${hash(2166136261)}${hash(0x9747b28c)}`;
  let id = base;
  for (let n = 2; taken.some(quest => quest.id === id); n++) id = `${base}_${n}`;
  return id;
}
const sameGiver = (quest, giver) => !giver || fold(quest.giver.name) === fold(giver) || overlap(keyWords(quest.giver.name), keyWords(giver)) >= 0.5;
// "Part 1" and "Part 2", "the second trial": what tells two quests of one name apart.
const COUNTING = /^(?:\d+|[ivx]+|first|second|third|fourth|fifth|sixth|next|another|again|final|last)$/;
const numbersIn = value => keyWords(value).filter(word => COUNTING.test(word)).sort().join(' ');
// The goals of a new request speak of what the quest is already about.
const goalsFit = (quest, goals) => !goals.length || goals.some(goal => {
  const said = stems(goal.text || quest.title);
  return [quest.title, ...quest.objectives.map(item => item.text)].some(text => { const words = stems(text); return fold(text) === fold(goal.text) || holds(words, said) || holds(said, words) || overlap(words, said) >= 0.5; });
});
// The quest a reply means: the same title, an open one first; then the only one
// whose title says the same. A new request (define) joins an open one only when it is
// surely the same: one title holds every word of the other, the numbers agree, the goals
// fit and it comes from the same person. A quest that is only much like it stays apart,
// and so does one that is taken on (taking) while the similar one is already under way.
export function findQuest(records, title, { define = false, taking = false, giver = '', goals = [] } = {}) {
  const exact = records.filter(quest => fold(quest.title) === fold(title));
  if (exact.length) return exact.find(isOpen) ?? exact[0];
  const said = keyWords(title);
  if (!said.length) return null;
  const open = records.filter(isOpen), holding = quest => { const words = keyWords(quest.title); return holds(words, said) || holds(said, words); };
  if (define) return onlyOne(open.filter(quest => sameGiver(quest, giver) && holding(quest) && numbersIn(quest.title) === numbersIn(title) && goalsFit(quest, goals)));
  const number = numbersIn(title), sameNumber = quest => { const own = numbersIn(quest.title); return !number || own === number || !own && !taking; };
  for (const pool of [open, records.filter(quest => !isOpen(quest))]) {
    const like = pool.filter(sameNumber);
    const found = onlyOne(like.filter(holding))
      ?? onlyOne(like.filter(quest => (!taking || quest.status === 'offered') && overlap(keyWords(quest.title), said) >= 0.5));
    if (found) return found;
  }
  return null;
}
export function findObjective(objectives, goal) {
  const unmet = objectives.filter(item => item.current < item.target);
  if (!goal.text) return objectives.length === 1 ? objectives[0] : (goal.target ? onlyOne(objectives.filter(item => item.target === goal.target)) : null) ?? onlyOne(unmet);
  const numbered = /^(?:goal|objective|step)?\s*#?(\d{1,2})$/i.exec(goal.text);
  if (numbered && objectives[Number(numbered[1]) - 1]) return objectives[Number(numbered[1]) - 1];
  const exact = objectives.find(item => fold(item.text) === fold(goal.text));
  if (exact) return exact;
  const said = keyWords(goal.text);
  const part = onlyOne(objectives.filter(item => { const words = keyWords(item.text); return holds(words, said) || holds(said, words); }));
  if (part) return part;
  const scored = objectives.map(item => ({ item, score: overlap(keyWords(item.text), said) })).sort((a, b) => b.score - a.score);
  if (scored[0]?.score >= 0.4 && scored[0].score > (scored[1]?.score ?? 0)) return scored[0].item;
  // Said in other words, but the same count: "wolves slain 3/5" for "Wolves killed 2/5".
  return goal.target > 1 ? onlyOne(unmet.filter(item => item.target === goal.target)) : null;
}
// "Letters delivered 50%" as a count of the goal it means; a goal without one is counted out of 100.
function shareOf(objectives, { text, share, said }) {
  if (objectives.some(item => fold(item.text) === fold(said))) return { text: said };
  const listed = findObjective(objectives, { text }), target = listed && listed.target > 1 ? listed.target : 100;
  return share === 100 ? { text, done: true } : { text, current: Math.floor(target * share / 100), target };
}
const goalText = item => item.target === 1 ? item.text : `${item.text} ${item.current}/${item.target}`;

// timeAt: the story time at a message, from which a deadline counts.
export function projectQuests(records, replies, { absorbed = [], tail = null, playerNames = [], timeAt = null } = {}) {
  const view = { records: normalizeQuests(Array.isArray(records) ? records : []), events: [], lastUpdate: null, dropped: 0 };
  const list = Array.isArray(replies) ? replies : [];
  const skip = takenIn(absorbed, list);
  const names = (Array.isArray(playerNames) ? playerNames : []).filter(item => typeof item === 'string' && item.trim());
  const playerWords = names.flatMap(keyWords);
  const present = new Set(list.map(reply => reply?.key));
  const tailKeys = Array.isArray(tail?.keys) ? tail.keys.filter(key => typeof key === 'string') : [];
  // The reply the author's last change took in, when it has since been swiped to another
  // version. Its counts are already in the journal, so only what it starts or ends still counts.
  const replacedAt = Number.isSafeInteger(tail?.index) && tailKeys.length && !tailKeys.some(key => present.has(key)) ? tail.index : -1;
  const event = (kind, at, name = '') => view.events.push({ kind, at, name });
  const dueFrom = index => { try { return typeof timeAt === 'function' ? clip(timeAt(index) || '', QUEST_LIMITS.dueFrom) : ''; } catch { return ''; } };
  const giverOf = raw => {
    const name = clip(squash(raw).replace(/\s*\((?:npc|guild|other)\)\s*$/i, ''), QUEST_LIMITS.giverName);
    if (!name) return { kind: 'other', name: 'Not said' };
    if (isPlayerName(name, names) || holds(playerWords, keyWords(name)) || /^(?:you|me|myself|self|yourself|(?:her|him|them)sel(?:f|ves)|self[- ](?:imposed|set|given|assigned)|own (?:goal|idea|initiative|choice)|your own goal|\{\{user\}\}|the player)$/i.test(name) || /\(own goal\)$/i.test(name)) return { kind: 'other', name: OWN_GOAL };
    if (/\(guild\)\s*$/i.test(squash(raw)) || /\b(?:guild|company|order|association|union|syndicate|council|consortium)\b/i.test(name)) return { kind: 'guild', name };
    return { kind: /\b(?:board|notice|poster|letter|sign|rumou?r)\b/i.test(name) ? 'other' : 'npc', name };
  };
  const objectivesOf = (goals, title) => {
    const made = [];
    for (const goal of goals.length ? goals : [{ text: title }]) {
      const text = clip(goal.text || title, QUEST_LIMITS.objectiveText), target = goal.target || 1;
      if (!text || made.some(item => fold(item.text) === fold(text))) continue;
      made.push({ id: `g${made.length + 1}`, text, target, current: goal.done ? target : Math.min(target, goal.current ?? 0) });
    }
    return made;
  };
  const rewardFor = (reward, before, { settle = false } = {}) => {
    if (!reward) return before;
    if (reward.mode === 'none') return before.mode === 'specified' && before.received ? before : { mode: 'none', text: '', received: false };
    const text = reward.text || (before.mode === 'specified' ? before.text : '');
    // "Reward: received" for a reward nobody described yet is still worth keeping.
    if (!text) return reward.received && settle ? { mode: 'specified', text: 'Reward received', received: true } : before;
    return { mode: 'specified', text: settle && before.mode === 'specified' ? before.text : text, received: settle && reward.received ? true : before.mode === 'specified' && before.received };
  };
  // "Completed: Goblin hunt, Mend the fence" ends both when the journal lists each of them.
  const eachQuest = op => {
    if (typeof op?.title !== 'string' || !/[;,&+]|\band\b/i.test(op.title) || view.records.some(quest => fold(quest.title) === fold(op.title))) return [op];
    const parts = op.title.split(/\s*(?:[;,&+]|\band\b)\s*/i).filter(Boolean);
    return parts.length > 1 && parts.every(part => view.records.some(quest => fold(quest.title) === fold(part))) ? parts.map(title => ({ ...op, title })) : [op];
  };
  // Said again in other words, the request itself is not a change worth telling.
  const FACTS = [['location', 'location', 'place'], ['deadline', 'deadline', 'deadline'], ['description', 'description', ''], ['info', 'additionalInfo', '']];

  for (const reply of list) {
    if (!reply || skip.has(reply.key) || !Array.isArray(reply.ops) || !Number.isSafeInteger(reply.index) || reply.index < 0) continue;
    const at = reply.index + 1;
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) view.dropped += reply.dropped;
    let changed = false;
    for (let op of reply.ops.flatMap(eachQuest)) {
      if (op?.op === 'named') {
        if (typeof op.to !== 'string' || isPlayerName(op.name, names) || isPlayerName(op.to, names)) continue;
        for (const [n, quest] of view.records.entries()) if (quest.giver.kind === 'npc' && fold(quest.giver.name) === fold(op.name)) view.records[n] = { ...quest, giver: { ...quest.giver, name: clip(op.to, QUEST_LIMITS.giverName) } };
        continue;
      }
      if (!op || typeof op.title !== 'string' || !op.title) continue;
      if (reply.index === replacedAt && (op.op === 'progress' || op.op === 'ready')) { event('replaced', at); continue; }
      let goals = Array.isArray(op.goals) ? op.goals : [];
      // A line without a verb about a listed quest tells how far it is; about any other it is a new request.
      const known = op.loose ? findQuest(view.records, op.title, { giver: op.giver }) : null;
      if (known && isOpen(known) && op.op === 'offered') { goals = goals.filter(goal => goal.current > 0 || goal.add || goal.done || 'share' in goal || 'count' in goal); if (!goals.length) continue; op = { ...op, op: 'progress' }; }
      if (op.op === 'ready') { goals = [{ all: true }]; op = { ...op, op: 'progress' }; }
      const defines = op.op === 'offered' || op.op === 'accepted';
      const complete = goals.length > 0 || !!op.giver, request = complete || !!(op.description || op.reward || op.location || op.deadline);
      // "Completed: The Lost Ring (Silver)" beside another Lost Ring names that one, not a reason.
      const whole = op.reason && view.records.find(quest => fold(quest.title) === fold(`${op.title} (${op.reason})`))?.title;
      if (whole) op = { ...op, title: whole, reason: '' };
      let quest = findQuest(view.records, op.title, { define: op.op === 'offered' || op.op === 'accepted' && request, taking: op.op === 'accepted', giver: op.giver, goals });
      // The same job again after it ended is a new entry; a bare "Accepted" of a done one says nothing,
      // and of one that failed or was turned down takes that one up again.
      if (quest && !isOpen(quest) && defines) { if (complete) quest = null; else if (quest.status === 'completed') { view.dropped++; continue; } }
      const lines = [];
      let next = null, reworded = false;
      if (!quest) {
        if (!defines) { view.dropped++; event('unknown', at, op.title); continue; }
        // A full journal lets go of what the story finished longest ago; what is open and what the player wrote stays.
        if (view.records.length >= QUEST_LIMITS.records) {
          const ended = quest => quest.log.reduce((last, entry) => Math.max(last, entry.at ?? 0), 0);
          const oldest = view.records.filter(quest => quest.id.startsWith('q_s') && ['completed', 'failed', 'abandoned'].includes(quest.status)).sort((a, b) => ended(a) - ended(b))[0];
          if (!oldest) { event('full', at, op.title); continue; }
          view.records.splice(view.records.indexOf(oldest), 1);
        }
        const giver = giverOf(op.giver);
        const kind = op.kind || (giver.kind === 'guild' ? 'quest' : 'task');
        next = {
          id: storyQuestId(`${reply.key}|${fold(op.title)}`, view.records), kind, title: op.title,
          description: op.description || '', additionalInfo: op.info || '', giver, location: op.location || '', deadline: op.deadline || '', dueFrom: op.deadline ? dueFrom(reply.index) : '',
          status: op.op === 'accepted' ? 'active' : 'offered', objectives: objectivesOf(goals, op.title),
          // A chore pays nothing unless something was promised for it.
          reward: rewardFor(op.reward, { mode: kind === 'chore' ? 'none' : 'unspecified', text: '', received: false }, { settle: !!op.reward?.early }), notes: '', log: [],
        };
        lines.push(op.op === 'accepted' ? 'Taken on' : 'Offered');
      } else {
        const before = quest;
        next = { ...quest, giver: { ...quest.giver }, reward: { ...quest.reward }, objectives: quest.objectives.map(item => ({ ...item })), log: [...(quest.log ?? [])] };
        const closed = !isOpen(before), overwrite = op.op === 'updated';
        if (closed && ['progress', 'updated', 'offered', 'failed', 'abandoned', 'declined', 'held'].includes(op.op)) { view.dropped++; continue; }
        // What the story says about a quest: a new request fills what is still empty, an update replaces it.
        if (defines || overwrite) {
          const filled = [];
          for (const [key, name, said] of FACTS) if (op[key] && (overwrite ? fold(next[name]) !== fold(op[key]) : !next[name])) { next[name] = op[key]; if (key === 'deadline') next.dueFrom = dueFrom(reply.index); if (said) filled.push(said); else reworded = true; }
          if (overwrite && op.kind && op.kind !== before.kind) { next.kind = op.kind; filled.push('type'); if (op.kind === 'chore' && before.reward.mode === 'unspecified') next.reward = { mode: 'none', text: '', received: false }; }
          if (op.reward && (overwrite || before.reward.mode === 'unspecified' || before.kind === 'chore' && before.reward.mode === 'none')) {
            const reward = rewardFor(op.reward, before.reward, { settle: op.reward.received === true });
            if (JSON.stringify(reward) !== JSON.stringify(before.reward)) { next.reward = reward; filled.push('reward'); }
          }
          if (op.giver && (overwrite || before.giver.name === 'Not said') && !sameGiver(before, op.giver)) { next.giver = giverOf(op.giver); filled.push('giver'); }
          if (filled.length && overwrite) lines.push(`Changed: ${filled.join(', ')}`);
          else if (filled.length && before.status === 'offered' && op.op === 'offered') lines.push(`Added: ${filled.join(', ')}`);
        }
        if (op.op === 'accepted' && (before.status === 'offered' || closed)) { next.status = 'active'; lines.unshift(closed ? 'Taken up again' : 'Taken on'); }
        // Moving a quest nobody recorded as accepted means it was taken on.
        if (op.op === 'progress' && before.status === 'offered') { next.status = 'active'; lines.push('Taken on'); }
        if (['progress', 'updated', 'accepted', 'completed'].includes(op.op)) {
          if (goals.some(goal => goal.all)) for (const item of next.objectives) if (item.current < item.target) { item.current = item.target; lines.push(item.target === 1 ? `Done: ${item.text}` : goalText(item)); }
          for (let goal of goals) {
            if (goal.all || goal.open) continue;
            if ('share' in goal) goal = shareOf(next.objectives, goal);
            let item = findObjective(next.objectives, goal);
            if ('count' in goal) {
              const listed = item ?? findObjective(next.objectives, { text: goal.rest ?? goal.text });
              if (listed && listed.target > 1) { item = listed; goal = { text: item.text, current: goal.count }; }
              else if (!item && !('rest' in goal)) goal = { text: goal.said };
            }
            // Changed terms can put a goal in other words. One that the same report also
            // names as it is listed stays, and the other one is new.
            const renamed = overwrite && item && goal.text && fold(goal.text) !== fold(item.text) && !holds(keyWords(item.text), keyWords(goal.text)) && !/^(?:goal|objective|step)?\s*#?\d{1,2}$/i.test(goal.text);
            if (renamed && goals.some(other => other !== goal && fold(other.text ?? '') === fold(item.text))) item = null;
            else if (renamed) item.text = goal.text;
            if (!item) {
              // A new step the story added.
              if (goal.text && next.objectives.length < QUEST_LIMITS.objectives && op.op !== 'completed') {
                let n = next.objectives.length + 1;
                while (next.objectives.some(other => other.id === `g${n}`)) n++;
                const added = { id: `g${n}`, text: goal.text, target: goal.target || 1, current: 0 };
                added.current = goal.done ? added.target : Math.min(added.target, goal.current ?? 0);
                next.objectives.push(added);
                lines.push(`New goal: ${goalText(added)}`);
              } else if (op.op !== 'completed') view.dropped++;
              continue;
            }
            const was = item.current, target = item.target;
            // A goal said without a count takes the one it is reported with: "Deliver three letters 1/3".
            if (goal.target && goal.target !== item.target && (overwrite || item.target === 1)) item.target = goal.target;
            // A goal named without a count in a progress report is the one that got done.
            const plain = op.op === 'progress' && goal.current === undefined && !goal.add && item.target === 1;
            const to = goal.done || plain ? item.target : goal.add ? item.current + goal.add : goal.current ?? item.current;
            // A count goes down only when the story says so with a reason, never because a line was repeated.
            const least = overwrite || op.op === 'progress' && op.reason ? 0 : was;
            item.current = Math.max(Math.min(least, item.target), Math.min(item.target, to));
            if (renamed) lines.push(`Goal now: ${goalText(item)}`);
            else if (item.current !== was || item.target !== target) lines.push(item.target === 1 ? `${item.current ? 'Done' : 'Not done after all'}: ${item.text}` : goalText(item));
          }
        }
        if (overwrite && op.to && fold(op.to) !== fold(next.title) && !view.records.some(quest => quest.id !== next.id && fold(quest.title) === fold(op.to))) { lines.push(`Now called: ${op.to}`); next.title = op.to; }
        if (overwrite && op.lifted && next.deadline) { next.deadline = ''; next.dueFrom = ''; lines.push('No deadline any more'); }
        for (const text of overwrite ? op.ungoals ?? [] : []) {
          const item = next.objectives.length > 1 ? findObjective(next.objectives, { text }) : null;
          if (item) { next.objectives = next.objectives.filter(other => other !== item); lines.push(`Goal dropped: ${item.text}`); }
        }
        // What happened on the way is worth keeping even when no goal moved by it.
        const latestLog = (before.log ?? []).slice(-3);
        if (op.op === 'held') { if (latestLog.at(-1)?.text !== 'On hold') lines.push('On hold'); } else if (!lines.length && !goals.length && op.reason && op.op === 'progress' && !latestLog.some(entry => entry.reason === op.reason)) lines.push('In progress');
        if (op.op === 'completed') {
          // Handed in: whatever was still open on the list was settled by it.
          next.objectives = next.objectives.map(item => ({ ...item, current: item.target }));
          if (before.status !== 'completed') { next.status = 'completed'; lines.length = 0; lines.push('Completed'); }
          const reward = rewardFor(op.reward, before.reward, { settle: true });
          if (reward.received && !before.reward.received) lines.push('Reward received');
          next.reward = reward;
        } else if (op.op === 'rewarded') {
          const reward = rewardFor({ text: op.reward?.text || '', received: true }, before.reward, { settle: true });
          if (reward.received && !before.reward.received) { next.reward = reward; lines.push('Reward received'); }
        } else if (op.op === 'failed') { next.status = 'failed'; lines.push('Failed'); }
        else if (op.op === 'abandoned' || op.op === 'declined') { next.status = 'abandoned'; lines.push(op.op === 'declined' || before.status === 'offered' ? 'Turned down' : 'Given up'); }
        if (!lines.length) {
          const [clean] = reworded ? normalizeQuests([next]) : [];
          if (clean) view.records = view.records.map(item => item.id === clean.id ? clean : item);
          continue;
        }
      }
      // One entry for each message, however many lines it used.
      const same = next.log.at(-1)?.at === at ? next.log.at(-1) : null;
      const said = [same?.reason, op.reason].filter(Boolean).map(squash), reason = said.join(/[.!?…]$/.test(said[0] ?? '') ? ' ' : '; ');
      const entry = { at, text: clip([same?.text, ...lines].filter(Boolean).join('. '), QUEST_LIMITS.logText), ...(reason ? { reason: clip(reason, QUEST_LIMITS.logText) } : {}) };
      next.log = [...(same ? next.log.slice(0, -1) : next.log), entry].slice(-QUEST_LIMITS.log);
      const [clean] = normalizeQuests([next]);
      if (!clean) { view.dropped++; continue; }
      // The latest changed quest comes first, as with the author's own changes.
      view.records = [clean, ...view.records.filter(item => item.id !== clean.id)];
      changed = true;
    }
    if (changed) view.lastUpdate = at;
  }
  // What the author's own change took in still counts as the story's last change.
  if (view.lastUpdate === null) view.lastUpdate = view.records.flatMap(quest => quest.log ?? []).reduce((last, entry) => Math.max(last, entry.at), 0) || null;
  return view;
}
// How the giver's feelings moved with this quest, from their bond: everything in the
// message that ended it, and any other change along the way whose reason names it.
const ENDED = /(?:^|\. )(?:Completed|Failed|Given up|Turned down)\b/;
// "Fold the towels" is what "he spent an hour folding towels" is about.
const stems = value => [...new Set(keyWords(value).map(word => word.replace(/(?<=\p{L}{3})(?:ing|ed|es|s|e)$/u, '')))];
const names = (reason, title) => { const said = stems(reason); return title.length > 0 && title.filter(word => said.includes(word)).length / title.length >= 0.6; };
export function questBond(quest, people) {
  if (quest.giver.kind !== 'npc' || quest.giver.name === 'Not said' || !Array.isArray(people)) return null;
  const person = findPerson(people, quest.giver.name), title = stems(quest.title), log = quest.log ?? [];
  if (!person) return null;
  const ended = new Set(log.filter(entry => ENDED.test(entry.text)).map(entry => entry.at)), along = new Set(log.map(entry => entry.at));
  const moved = (person.log ?? []).filter(entry => entry.kind === 'change' && entry.applied && (ended.has(entry.at) || along.has(entry.at) && names(entry.reason, title)));
  if (!moved.length) return null;
  const totals = new Map();
  for (const entry of moved) totals.set(entry.field, Math.round(((totals.get(entry.field) ?? 0) + entry.applied) * 10) / 10);
  const fields = [...totals].filter(([, sum]) => sum).map(([field, sum]) => ({ field, sum }));
  return fields.length ? { name: person.name, fields, reasons: [...new Set(moved.map(entry => entry.reason).filter(Boolean))] } : null;
}

// --------------------------------------------------------------- deadline --
// How the deadline of an open quest stands now, or null when nothing says so.
function dueOf(quest, now) {
  const due = quest.deadline && now && isOpen(quest) ? seedDue({ when: quest.deadline, plantedTime: quest.dueFrom }) : null, stands = dueStands(due, due && pointOf(now));
  return stands.left === null ? null : { ...stands, exact: due.exact, day: dayName(due.from, due.days), clock: due.minutes === null ? '' : formatClock(due.minutes) };
}
const daysText = count => `${count} ${count === 1 ? 'day' : 'days'}`;
// For the player: "Due 6 May · 3 days left", or the deadline as it was said.
export function dueShown(quest, now) {
  const due = dueOf(quest, now);
  if (!due) return { text: quest.deadline, passed: false };
  if (due.passed) return { text: due.left < 0 ? due.day ? `Overdue since ${due.day}` : `Overdue by ${daysText(-due.left)}` : `Overdue since ${due.clock}`, passed: true };
  if (due.night) return { text: 'Due tonight', passed: false };
  if (due.left === 0) return { text: `Due today${due.clock && `${due.exact ? ' at' : ' by'} ${due.clock}`}`, passed: false };
  return { text: due.day ? `Due ${due.day}${due.clock && `, ${due.clock}`} · ${daysText(due.left)} left` : `${quest.deadline} · ${daysText(due.left)} left`, passed: false };
}
// For the story: the deadline as it was said, when that was, and what is left of it.
function dueNote(quest, now) {
  const due = dueOf(quest, now), notes = [quest.dueFrom ? `said on ${quest.dueFrom}` : ''], at = due?.clock && `, ${due.clock}`;
  if (due?.passed) notes.push(`its time has passed: it was due by ${due.day || 'then'}${at}${due.left < 0 ? `, ${daysText(-due.left)} ago` : ''}`);
  else if (due?.night) notes.push('due now, in this night');
  else if (due?.left === 0) notes.push(`due today${due.clock && `${due.exact ? ' at' : ' by'} ${due.clock}`}${due.minutes === null ? '' : `, in ${spanText(due.minutes)}`}`);
  else if (due) notes.push(`${due.day ? `due by ${due.day}${at}, ` : ''}${daysText(due.left)} left`);
  const said = notes.filter(Boolean).join('; ');
  return `Due: ${squash(quest.deadline)}${said ? ` (${said})` : ''}`;
}

// ----------------------------------------------------------------- prompt --
const STATUS_TEXT = { offered: 'offered, not accepted yet', active: 'in progress', ready: 'goals met, not reported or handed in yet' };
function questLines(quest, who, now) {
  const own = quest.giver.name === OWN_GOAL;
  const facts = [
    quest.reward.mode === 'specified' ? `Reward: ${squash(quest.reward.text)}${quest.reward.received ? ' (received)' : ''}` : quest.reward.mode === 'none' ? 'Reward: none' : '',
    quest.location ? `Where: ${squash(quest.location)}` : '', quest.deadline ? dueNote(quest, now) : '',
  ].filter(Boolean);
  const about = clip([quest.description, quest.additionalInfo].filter(Boolean).join(' '), 260);
  return [`- ${squash(quest.title)} [${STATUS_TEXT[quest.status]}${quest.kind === 'chore' ? ', chore' : ''}]${own ? ` ${who}'s own goal` : ` from ${squash(quest.giver.name)}`}`,
    `  Goals: ${quest.objectives.map(item => `${squash(item.text)} ${item.current}/${item.target}`).join('; ')}`,
    facts.length ? `  ${facts.join(' | ')}` : '', about ? `  About: ${about}` : ''].filter(Boolean).join('\n');
}
// What the story model receives each reply while quest tracking is on.
// bonds: the chat tracks Bonds too, so feelings are reported there. now: the story time.
export function questsPrompt(view, { user = '', bonds = false, now = '' } = {}) {
  const who = squash(user) || '{{user}}', records = view?.records || [];
  const open = records.filter(isOpen).sort((a, b) => Number(a.status === 'offered') - Number(b.status === 'offered')), closed = records.filter(quest => !isOpen(quest));
  const out = [`Quest journal: what ${who} has been asked to do, has taken on or has promised, carried between replies.`, '<Current_Quests>'];
  let used = 0, short = 0;
  for (const [index, quest] of open.entries()) {
    const full = questLines(quest, who, now);
    if (index < QUEST_TRACK_LIMITS.full && used + full.length < QUEST_TRACK_LIMITS.prompt) { out.push(full); used += full.length; }
    else if (short < 40) { out.push(`- ${squash(quest.title)} [${STATUS_TEXT[quest.status]}]`); short++; }
  }
  if (!open.length) out.push(`(Nothing open.${records.length ? '' : ` If ${who} already has an open request, promise or goal from earlier in the story, record it now, with its progress so far.`})`);
  if (closed.length) out.push(`Closed: ${closed.slice(0, QUEST_TRACK_LIMITS.closed).map(quest => `${squash(quest.title)} (${quest.status})`).join('; ')}`);
  out.push('</Current_Quests>',
    'How the journal works:',
    `- Every reply, check: did someone ask ${who} for something, did ${who} agree to it or turn it down, and did anything move, finish or fail? If so, report it.`,
    `- An entry is anything ${who} is asked to do, promises or sets out to do that takes more than this one reply: a guild job, a favour, an errand, a search, a plan. Not a passing remark, and not something already over within this reply.`,
    `- Offered: someone asks, or a job is posted, and ${who} has not agreed yet. Accepted: ${who}'s own words or actions took it on. Never accept anything for ${who}.`,
    '- Type: Quest for a real job or mission, Task for an errand, favour, promise or goal, Chore for everyday help such as cleaning, laundry, cooking or carrying. Chores, and many tasks, come with no reward: leave Reward out then, and never write thanks, trust or goodwill as one.',
    '- Goals are short and can be checked off, each with a count: "Goblins defeated 0/5", or 0/1 for a single thing. Progress gives the new total, only as far as the story showed.',
    '- Updated: only when the terms themselves change, not when they are repeated.',
    '- Write only what was said: never invent a reward, a deadline or a place. One entry per request: use a listed title exactly as written, and never list the same request twice.',
    `- When every goal is met but someone still has to hear of it, only report the goals. Completed: it is over and nothing is left to report. Failed: it can no longer be done, or its time ran out and that ends it. Abandoned: ${who} gives it up or turns it down.`,
    ...(bonds ? [`- What ${who} does for someone, or lets slide, can change how that person feels. When something asked for is completed, failed or dropped, consider the person who asked and report what moved in Bonds_Update as well, naming what was done in the reason. A chore done properly is worth about +1, more only for real effort, risk or a kept promise that mattered; letting someone down costs. A polite no usually costs nothing.`] : []),
    '- The people in the story remember what they asked for. Let an open quest come up when one of them would naturally mention it, never as a reminder to the player.',
    `When the journal changes in this reply, report it ${BLOCK_PLACEMENT}, one line for each change:`,
    '<!--', '<Quests_Update>',
    'Offered: Title | Type: Quest, Task or Chore | From: who asks | Goal: what to do 0/1 | Reward: what was promised | Where: place | Due: when | About: the request in one sentence',
    `Accepted: Title (how ${who} agreed)`,
    'Progress: Title | Goal: the goal as listed 3/5 | Why: what happened',
    'Updated: Title | Reward: the new terms | Why: what changed it',
    'Completed: Title | Reward: received | Why: how it ended',
    'Failed: Title (why)',
    'Abandoned: Title (why)',
    '</Quests_Update>', '-->',
    `Something ${who} takes on right away starts with Accepted and carries the same fields as Offered. About says what was asked, never how far it got. Leave out fields nobody mentioned, and leave Quests_Update out when the journal did not change.`);
  return out.join('\n');
}

// -------------------------------------------------------------- workspace --
// Whether a chat tracks quests: the block is in its stack and it is switched on. A hidden block has no tab, but the story still keeps it.
export const questsTracked = values => !!values && Array.isArray(values['blockStack.order']) && values['blockStack.order'].includes('quests') && values['questState.tracking'] !== false;
// Quests in the workspace: the stored journal with this chat's reports applied.
let fetched = null, memo = null;
export function questsHost(state) {
  if (!state?.nativeMode || !state.host) return { replies: [], user: '', times: {} };
  // The host is asked once for everything drawn in one go.
  if (fetched?.host !== state.host) {
    let read = null;
    try { read = state.host.quests ?? null; } catch { read = null; }
    fetched = { host: state.host, known: Array.isArray(read?.replies), replies: Array.isArray(read?.replies) ? read.replies : [], user: typeof read?.user === 'string' ? read.user.trim() : '', times: read?.times && typeof read.times === 'object' ? read.times : {} };
    queueMicrotask(() => { fetched = null; });
  }
  return fetched;
}
// null while nothing is counted: a paused tracker keeps what it has.
// Who gave a quest that is still open: Bonds does not leave them out as met in passing.
export const openAskers = records => records.filter(quest => ['offered', 'active', 'ready'].includes(quest.status)).map(quest => quest.giver.name);
const questsTold = (state, replies) => questsTracked(state?.values) && questsHost(state).known ? replies : null;
function countQuests(values, replies, told, user, times) {
  const v = sinceLast(values, 'questState', told);
  return projectQuests(v['questState.records'], replies, { absorbed: v['questState.absorbed'], playerNames: user ? [user] : [], tail: { index: v['questState.tailIndex'], keys: v['questState.tailKeys'] }, timeAt: index => times[index] });
}
export function questsProjection(state) {
  const v = state?.values || {}, { replies, user, times } = questsHost(state), used = questsTracked(state?.values) ? replies : [];
  const parts = [v['questState.before'], v['questState.records'], v['questState.absorbed'], v['questState.tailIndex'], v['questState.tailKeys'], used.length ? used : null, user];
  if (memo && memo.parts.every((part, index) => part === parts[index])) return memo.view;
  const view = countQuests(v, used, questsTold(state, used), user, times);
  memo = { parts, view };
  return view;
}
// The author's own change takes everything the story has reported so far into
// the journal. Those replies then count once, even after a swipe.
function takeIn(state) {
  const { replies, user, times } = questsHost(state), v = state?.values;
  if (!questsTracked(v)) return;
  Object.assign(v, takeReplies(v, 'questState', questsTold(state, replies), list => ({ 'questState.records': countQuests(v, list, list, user, times).records }), QUESTS_ABSORBED_MAX));
}
setQuestProjector({ read: state => questsHost(state).replies.length || state?.values?.['questState.before'] ? questsProjection(state).records : null, takeIn });
