// Rivals in the story. Each story reply receives the accepted rivals as they
// stand now, and may report what happened with one of them, a change in how
// they stand to the player, or someone who has set out to become a rival, in a
// hidden <Rivals_Update> block. This module reads those lines and projects them
// over the stored rivals, the way Abilities, Quests and Fame do.
//
// Nobody becomes a rival by a reply alone: a newcomer waits under Proposals
// until you accept or decline them. How warmly someone feels is kept by Bonds,
// and what groups heard by Fame & Infamy. The records and their rules live in
// rival-model.js. Nothing here touches the DOM, so the same code runs in the
// workspace and in the host.
import { BLOCK_PLACEMENT, locateHiddenBlocks, replyKey, takenIn } from './reply-blocks.js';
import { RIVAL_LIMITS, dismissStoryMarks, findRivalByName, isRivalPartner, makeEventRoom, normalizeRivalData, rivalNameWords, rivalPlayerPartners, rivalView } from './rival-model.js';
import { isPlayerName } from './world-model.js';
import { sinceLast } from './last-reply.js';
import { JOINED, nameBook, namedBlocks, oldNames } from './story-names.js';
import { isNobody, isUnsure, plainRow, saysNoNews } from './loose-lines.js';

export const RIVALS_KEY = /^r[0-9a-f]{16}$/;
export const RIVALS_ABSORBED_MAX = 20000;
export const TRACKING_LIMITS = Object.freeze({ ops: 24, name: 80, prompt: 6500, full: 5, moment: 220, line: 180, detail: 160, lately: 2, row: 4000, field: 1200 });
export const rivalTrackingDefaults = Object.freeze({
  'rivalState.enabled': true, 'rivalState.tracking': true,
  'rivalState.absorbed': Object.freeze([]), 'rivalState.tailIndex': -1, 'rivalState.tailKeys': Object.freeze([]),
});

const squash = text => String(text ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim();
const clip = (text, max) => { const clean = squash(text); return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean; };
const fold = text => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[’']s\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const upper = text => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const list = value => Array.isArray(value) ? value : [];

// Whether a chat uses Rivals at all, and whether the story may update it.
export const rivalsOn = values => !!values && typeof values === 'object' && values['rivalState.enabled'] !== false;
export const rivalsTracking = values => rivalsOn(values) && values['rivalState.tracking'] !== false;
// Accepted rivals by name, for the systems that need to know a name is one person.
export const rivalNames = values => list(values?.['rivalState.data']?.established).map(rival => rival?.profile?.name).filter(name => typeof name === 'string' && name.trim());

// ------------------------------------------------------------------ parse --
const LABELS = [
  ['cause', /^(?:cause|because|basis|why now|set up by|reason for it)$/], ['tie', /^(?:ties?|relationship|relation|before|bond)$/],
  ['said', /^(?:said|says|quote|words|moment|did|what they (?:said|did)|said or did|evidence)$/], ['wants', /^(?:wants?|motives?|motivation|goals?|drive|drives them)$/],
  ['approach', /^(?:approach|attitude|stance|manner)$/], ['kind', /^(?:kind|type)$/], ['about', /^(?:about|summary|what happened|details?|description|outcome|result|winner|who won)$/],
  ['role', /^(?:role|now)$/], ['condition', /^(?:condition|state|status)$/], ['why', /^(?:why|reason|how)$/], ['place', /^(?:place|location|where|last seen|seen)$/],
];
const labelOf = raw => { const key = squash(raw).toLowerCase(); return LABELS.find(([, pattern]) => pattern.test(key))?.[0] || ''; };
const VERBS = {
  new: 'new', rival: 'new', 'new rival': 'new', event: 'event', development: 'event', happened: 'event', contest: 'event', duel: 'event',
  approach: 'approach', attitude: 'approach', stance: 'approach', role: 'role', condition: 'condition', status: 'condition',
  learned: 'learned', learnt: 'learned', skills: 'learned', skill: 'learned', weakness: 'learned', seen: 'seen', 'last seen': 'seen', state: 'condition', health: 'condition',
};
const VERB_ALT = Object.keys(VERBS).sort((a, b) => b.length - a.length).join('|');
// "Julius.Event: …", "Julius: Event: …", or "Event: …" under a line that names them.
const NAMELESS = new RegExp(`^()(${VERB_ALT})(?: ?#?\\d{1,2})?\\s*:\\s*(.*)$`, 'i'), NAMED = new RegExp(`^([^:|]{1,80}?)\\s*[.:]\\s*(${VERB_ALT})(?: ?#?\\d{1,2})?\\s*:\\s*(.*)$`, 'i');
const lineOf = row => NAMELESS.exec(row) || NAMED.exec(row);
// Other ways to write the same: "Julius | Event | …", "Julius.Event | …", "Julius.Event (contest): …",
// "Julius (New): …", "Julius - Event: …", "Julius's approach: …", "Name: Julius | New: …".
const CELLS = new RegExp(`^([^:|]{1,80}?)\\s*(?:\\|\\s*|\\.\\s*)(${VERB_ALT})\\s*[:|=]\\s*(.*)$`, 'i'), KIND_SAID = new RegExp(`^([^:|]{1,80}?)\\s*\\.\\s*(${VERB_ALT})\\s*\\(([^()|:]{1,40})\\)\\s*:\\s*(.*)$`, 'i'),
  WRAPPED = new RegExp(`^([^:|()[\\]]{1,80}?)\\s*[([](${VERB_ALT})[)\\]]\\s*[:|=]\\s*(.*)$`, 'i'), APART = new RegExp(`^([^:|]{1,80}?)\\s*(?:-+>|=>|[→⇒>/,–—]|\\s-)\\s*(${VERB_ALT})\\s*[:=]\\s*(.*)$`, 'i'),
  BESIDE = new RegExp(`^(\\p{Lu}[^:|.]{0,79}?)(?:['’]s?)?\\s+(?:new |current )?(event|approach|attitude|stance|role|condition|status|learned|last seen)\\s*[:=]\\s*(.*)$`, 'iu'),
  LED = new RegExp(`^(?:rival|name|character|who)\\s*:\\s*([^|:]{1,80}?)\\s*\\|\\s*((?:${VERB_ALT})\\s*:.*)$`, 'i'), AFTER = new RegExp(`^(${VERB_ALT})\\s*(?:\\|\\s*([^|]+\\|.*)|[([]([^()[\\]|:]{1,80})[)\\]]\\s*[:|]\\s*(.*))$`, 'i'), TITLED = /^(?:name|character|who)\s*:\s*([^|:]{1,80})$/i;
const NO_NAME = /^(?:known|current|currently|new|the|his|her|their|its|last|main|other|another|no|any|this|that|latest|overall|rivals?|field|value)$/i, THEIRS = /^(?:his|her|their|its|the)$/i;
// Fields that a line sets apart by a comma, a slash or a full stop instead of a bar, and a second report after the first.
const FIELD_AHEAD = /\s*[,;/]\s*(?=(?:Kind|About|Cause|Tie|Said|Wants|Approach|Role|Condition|Place|Why)\s*:)|(?<=[.!?"”)])\s+(?=(?:Kind|About|Cause|Tie|Said|Wants)\s*:)/g;
const REPORT_AHEAD = /(?<=[.!?][)"”]?|[);,])\s+(?=\p{Lu}[^|.:]{0,60}\.(?:Event|Approach|Role|Condition|Learned|New)\s*:)/gu;
function canon(row) {
  const text = row.replace(REPORT_AHEAD, (gap, at) => row[at - 1] !== ',' || row.lastIndexOf(':', at) > 0 ? ' | ' : gap).replace(/[,;] \| /g, ' | ').replace(FIELD_AHEAD, ' | '), led = LED.exec(text);
  if (led && !(/^rival/i.test(text) && /\|\s*(?:cause|said|wants|tie)\s*:/i.test(led[2]))) return `${led[1]}.${led[2]}`;
  const kind = KIND_SAID.exec(text);
  if (kind) return `${kind[1]}.${kind[2]}: ${kind[4]}${VERBS[kind[2].toLowerCase()] === 'event' ? ` | Kind: ${kind[3]}` : ''}`;
  if (lineOf(text)) return text;
  // "Event | Julius | …" and "Event (Julius): …".
  const after = AFTER.exec(text);
  if (after?.[2]) return `${after[1]}: ${after[2]}`;
  if (after) return VERBS[after[1].toLowerCase()] === 'event' && pick(KIND, after[3]) && !/\s/.test(after[3]) ? `${after[1]}: ${after[4]} | Kind: ${after[3]}` : /^(?:why|now|new|changed|updated?|current)$/i.test(after[3]) ? `${after[1]}: ${after[4]}` : `${after[3]}.${after[1]}: ${after[4]}`;
  if (labelOf(text.split(':')[0])) return text;
  const said = CELLS.exec(text) || WRAPPED.exec(text) || APART.exec(text) || BESIDE.exec(text);
  if (!said || (NO_NAME.test(said[1]) && !THEIRS.test(said[1]))) return text;
  return `${THEIRS.test(said[1]) ? '' : `${said[1]}.`}${said[2]}: ${said[3]}`;
}
const EMPTY_LINE = /^["'“”‘’(]*(?:unknown|none|nothing(?: (?:yet|changed|new|happened))?|no changes?|unchanged|no (?:new )?(?:rivals?|rivalry|one|developments?|events?)\b.{0,60}|nobody\b.{0,60}|n\/a|not applicable|-+|\.+)\.?["'“”‘’)]*\.?$/i;
// The same for what stands after a verb, where "Nobody won the duel" is a headline.
const EMPTY_HEAD = /^["'“”‘’(]*(?:(?:unknown|none|nothing|no changes?|unchanged|nobody|no (?:new )?(?:rivals?|rivalry|one|developments?|events?))(?: (?:yet|changed|new|happened|here|so far|this time|in this (?:reply|scene)))*|n\/a|not applicable|-+|\.+)[.!]?["'“”‘’)]*\.?$/i;
// What the instructions themselves write as an example.
const PLACEHOLDER_NAME = /^(?:\[[^\]]*\]|name|their name|the rival|rival|who)$/i;
const PLACEHOLDER = /^(?:\[[^\]]*\]|short headline|headline|their own words or deed|what drives them|one sentence(?:,? .*)?|a skill or weakness .*|friendly, envious.*|declared, envy.*|stranger, acquaintance.*|contest, encounter.*|active, injured.*|rival, ally.*|why|how)$/i;
const QUOTE = new Set(`"“”'‘’`);
function quotes(value) {
  const text = squash(value);
  if (!QUOTE.has(text[0]) || !QUOTE.has(text.at(-1))) return text;
  let from = 0, to = text.length;
  while (from < to && QUOTE.has(text[from])) from++;
  while (to > from && QUOTE.has(text[to - 1])) to--;
  return text.slice(from, to);
}
const trailingReason = value => { const match = /^(.*?)\s*\(([^()]*)\)\s*\.?$/.exec(value); return match && match[1] ? [squash(match[1]), squash(match[2])] : [squash(value).replace(/\.$/, ''), '']; };
const APPROACH = [['friendship', /\b(?:friendship|befriend\w*|make friends|wants? to be friends)\b/i], ['envious', /\b(?:env(?:y|ious)|jealous\w*|resentful)\b/i],
  ['hostile', /\b(?:hostile|hostility|hateful|hatred|enemy|bitter|vengeful|aggressive|murderous)\b/i], ['friendly', /\b(?:friendly|respectful|good[- ]natured|playful|warm|civil|sporting)\b/i]];
const ROLE = [['villain', /\bvillain\b/i], ['antagonist', /\b(?:antagonist|enemy|foe|opponent)\b/i], ['ally', /\b(?:ally|allied|friend|companion|partner in)\b/i], ['rival', /\brival\b/i]];
const SPOUSE = '(?:wife|husband|spouse|lover|sweetheart|girlfriend|boyfriend|fianc[eé]e?|betrothed|partner)', CARE = '(?:infirmary|hospital|healers?|clinic|sickbed)';
const CONDITION = [['missing', /\b(?:missing|vanished|disappeared|whereabouts|captured|kidnapped|abducted|taken(?! (?:to|ill|care|aback))|lost(?=$| (?:in the|somewhere|without|since|contact|track|at sea)\b)|(?:presumed|believed|feared|maybe|possibly|thought|perhaps) (?:to be )?dead)\b/i],
  ['injured', new RegExp(`\\b(?:injur\\w*|wound\\w*|hurt|crippled|maimed|sick|ill|unwell|poisoned|unconscious|bedridden|recovering|healing|bleeding|burn(?:ed|t)|broken|left for dead|lost (?:consciousness|blood|(?:an?|his|her|their|one|both|two) (?:\\w+ )?(?:arm|leg|hand|eye|finger|foot|feet|blood)s?)|(?:nearly|almost|half|barely|near)[- ](?:dead|died|killed|alive|death)|(?:close to|at) death|taken (?:ill|to (?:an? |the )?${CARE}))\\b`, 'i')],
  ['deceased', /\b(?:dead(?! (?:tired|drunk|set|serious|end))|deceased|killed(?! (?:an?|his|her|their|the|someone|two|three|many)\b)|died|slain|murdered|executed|perished|death)\b/i],
  ['active', /\b(?:recovered|healed|cured|returned|revived|resurrected|alive|unharmed|unhurt|healthy|well again|fine|safe|active|found (?:alive|safe|well|unharmed)|back (?:in|on|at|to|from|home|again)|well)\b|^(?:is |was )?(?:found|back|ok(?:ay)?)$/i],
  ['retired', /\b(?:ended|settled|retired|gave up|given up|concluded|resolved|withdrew|finished|is over|all over|over for good)\b|^over\b(?![- ](?:work|exert|whelm))/i]];
// Which state a value names: the first one said, without what is denied ("no
// longer hostile"), and the later one where it tells a change ("hostile → friendly").
const DENIED = /\b(?:no longer|not|never|isn['’]?t|wasn['’]?t|aren['’]?t|without|stopped being|formerly|former|once|previously)\s+(?:(?:an?|the|his|her|their|any|being|even|yet|really|quite|just|so|very|fully)\s+)*[\p{L}-]+(?: anymore| any ?more)?/giu;
const undenied = text => squash(text).replace(DENIED, ' ');
function first(table, text) {
  for (const clause of undenied(text).split(/[,;:]|\.\s|\s[-–—]+\s|\bbut\b|\band\b/i)) {
    let best = '', at = Infinity;
    for (const [id, pattern] of table) { const match = pattern.exec(clause.trim()); if (match && match.index < at) { best = id; at = match.index; } }
    if (best) return best;
  }
  return '';
}
function stateOf(table, value) {
  const text = squash(value), change = /^(?:from\s+)?(.{2,30}?)\s+to\s+(.+)$/i.exec(text);
  const later = text.split(/→|⇒|-+>|=+>|\b(?:now|then|turned|became|becomes?)\b/i).slice(1).map(part => first(table, part)).filter(Boolean).at(-1);
  return later || (change && first(table, change[1]) && first(table, change[2])) || first(table, text);
}
const approachOf = value => stateOf(APPROACH, value);
// "No longer an ally" leaves them a rival, as they were before.
const roleOf = value => stateOf(ROLE, value) || (/\b(?:no longer|not|stopped being)\s+(?:an?\s+|the\s+|his\s+|her\s+|their\s+)*(?:ally|allied|friend|companion|enemy|antagonist|villain|foe)\b/i.test(value) ? 'rival' : '');
// "Was injured, recovered" is well again, "alive but injured" is not: where a value
// says both, what it says last counts.
const LAST_WORD = CONDITION.filter(([id]) => ['active', 'injured', 'missing'].includes(id));
function conditionOf(value) {
  const text = squash(value);
  if (/\bback from the dead\b/i.test(text)) return 'active';
  const read = stateOf(CONDITION, text);
  if (['active', 'injured', 'missing'].includes(read)) {
    const said = undenied(text).replace(/\b(recovered|healed|cured|back|returned)\s+(?:from|of|after)\s+[^,;.]*/gi, '$1');
    let last = '', end = -1;
    for (const [id, pattern] of LAST_WORD) for (const match of said.matchAll(new RegExp(pattern.source, 'gi'))) if (match.index + match[0].length > end) { last = id; end = match.index + match[0].length; }
    if (last && read !== last && (read === 'active' || last === 'active')) return last;
  }
  return read || (/\b(?:not|no longer|isn['’]?t) (?:yet |very |feeling |so )*(?:well|healthy|fine|unharmed)\b/i.test(text) ? 'injured'
    : /\b(?:not|no longer|never) (?:yet |really |actually )*(?:dead|injured|hurt|wounded|missing|sick|ill|unconscious)\b/i.test(text) ? 'active' : /\b(?:no longer|not) alive\b/i.test(text) ? 'deceased' : '');
}
const CAUSE = [['envy', /\b(?:env(?:y|ies|ied|ious)|jealous\w*)\b/i], ['grudge', /\b(?:grudge|revenge|aveng\w*|resent\w*|humiliat\w*|debt|wronged)\b/i], ['competition', /\b(?:compet\w*|same goal|race|prize|contest|position)\b/i],
  ['opposition', /\b(?:oppos\w*|beliefs?|ideals?|faction|enemy|enemies)\b/i], ['declared', /\b(?:declar\w*|challeng\w*|vow\w*|dare[ds]?|sworn|swore)\b/i]];
const IN_JEST = 'teas\\w*|jok\\w*|banter\\w*|flirt\\w*|for fun|in jest|scold\\w*';
const NOT_A_RIVALRY = new RegExp(`\\b(?:${IN_JEST}|playful)\\b`, 'i'), ONLY_JEST = new RegExp(`\\b(?:${IN_JEST})\\b|^playful\\W*$`, 'i');
const PARTNER = new RegExp(`\\b(?:romantic|dating|beloved|${SPOUSE})(?![a-zé])`, 'i');
// Someone else's wife, an old flame, a sparring partner or your partner's brother is not the player's partner.
const OTHER_PARTNER = [/\b(?:sparring|business|training|trading|drinking|dance|chess|study|lab|work|hunting|travel(?:l?ing)?|crime|quest|party)[- ]partner\b|\bpartners? in\b/gi, /\bromantic (?:rival\w*|compet\w+)/gi, /\b(?:not|no longer|never|isn['’]?t)\b[^,;.()]*/gi,
  new RegExp(`\\b(?:ex|former|late|once|estranged)[- ]+(?:an?\\s+)?${SPOUSE}(?![a-zé])`, 'gi'), new RegExp(`${SPOUSE}['’]s\\s`, 'gi'), new RegExp(`\\b(?:of|to|by|for|with)\\s+(?:\\S+['’]s|your|\\{\\{user\\}\\}['’]s)\\s+(?:\\w+\\s+)?${SPOUSE}(?![a-zé])`, 'gi')];
function isPlayersPartner(tie, names) {
  let text = squash(tie);
  for (const pattern of OTHER_PARTNER) text = text.replace(pattern, ' ');
  const mine = who => /\{\{user\}\}|^you\b|\byour\b/i.test(who.trim()) || rivalNameWords(who).some(word => names.some(name => rivalNameWords(name).includes(word)));
  // "Wife of", "engaged to" and "dating" someone: it matters who.
  text = text.replace(new RegExp(`\\b(?:${SPOUSE}\\s+(?:of|to)|(?:married|engaged|betrothed)\\s+to|dating)\\s+([^,;.()]+)`, 'gi'), (match, who) => {
    const person = who.split(/\b(?:who|that|whom|whose|which|and|but)\b/i)[0];
    return mine(person) && !/\S['’]s\s/.test(person) ? ' partner ' : ' ';
  }).replace(new RegExp(`(\\S+)['’]s\\s+(?:\\w+\\s+)?${SPOUSE}(?![a-zé])`, 'gi'), (match, who) => mine(who) ? match : ' ');
  return PARTNER.test(text);
}
const TIE = [['family', /\b(?:family|brother|sister|sibling|father|mother|son|daughter|cousin|uncle|aunt|relative|parent)\b/i], ['colleague', /\b(?:colleague|classmate|teammate|co-?worker|comrade|fellow|guild ?mate|employer|employee)\b/i], ['mentor', /\b(?:mentor|teacher|student|pupil|master|apprentice|senior|junior|superior|instructor)\b/i],
  ['friend', /\b(?:friend|companion|ally)\b/i], ['none', /\b(?:none|no relationship|strangers?|never met|just met|nobody)\b/i], ['acquaintance', /\b(?:acquaint\w*|known|neighbou?r|met)\b/i]];
const KIND = [['contest', /\b(?:contests?|duel\w*|match|race|competition|challenge|bet|wager|game|tournament|trial)\b/i], ['training', /\b(?:train\w*|spar\w*|practice)\b/i], ['aid', /\b(?:aid|help\w*|rescue[ds]?|support\w*|sav(?:ed|es))\b/i],
  ['conflict', /\b(?:conflict|fight|clash|argument|battle|quarrel|attack|sabotage|insult)\b/i], ['revelation', /\b(?:discover\w*|revelation|reveal\w*|learned|secret)\b/i], ['loss', /\b(?:loss|lost|grief|defeat)\b/i],
  ['sacrifice', /\bsacrifice\b/i], ['relationship', /\b(?:relationship|truce|reconcil\w*|bond|alliance|promise|pact)\b/i], ['encounter', /\b(?:encounter|meeting|met)\b/i]];
const pick = (table, value) => table.find(([, pattern]) => pattern.test(value))?.[0] || '';

// Several reports on one line are read one by one, and one written over several
// lines ("Julius.New: envious", then "Said: …") as one.
// A line that only names someone, or starts a report, holds the lines below it,
// until the next name or report.
function reportRows(body) {
  const rows = [];
  let owner = '', open = null, bare = false, title = null, headed = false;
  for (const raw of body.replace(/\r\n?/g, '\n').replace(/：/g, ':').replace(/｜/g, '|').replace(/．/g, '.').split('\n')) {
    const marked = /^\s*(?:#|\*\*[^*]+\*\*\s*$)/.test(raw), text = canon(squash(plainRow(raw.slice(0, TRACKING_LIMITS.row).replace(/^\s*\|/, '')).replace(/^(?:(?:[-*•+–—]|\d{1,2}[.)])\s+)+|^\s*[-•]\s*(?=\p{L})/u, '')));
    // "Julius.Event: … | Julius.Condition: …" is two reports.
    const pieces = [];
    for (const part of text.split('|')) { const named = NAMED.exec(part.trim()); if (!pieces.length || (named && !labelOf(named[1]))) pieces.push(part); else pieces[pieces.length - 1] += `|${part}`; }
    for (const row of pieces.map(squash)) {
      if (!row) continue;
      const pair = /^([A-Za-z][A-Za-z ]{1,24}?)\s*:\s*(.+)$/.exec(row), label = pair ? labelOf(pair[1]) : '', line = lineOf(row);
      if (label && open && (['new', 'event'].includes(open.op) || !(line && !line[1]))) { open.text += ` | ${row}`; bare = false; continue; }
      const header = /^([^|]{1,80}?)\s*:$/.exec(row) ?? TITLED.exec(row);
      if (line) {
        // "Julius" alone on a line, over "Event: …", names whom it is about.
        if (title && !line[1]) { owner = title.text; rows.splice(rows.indexOf(title), 1); }
        title = null; headed = false;
        if (line[1]) owner = line[1];
        else if (VERBS[line[2].toLowerCase()] === 'new' && line[3] && !approachOf(line[3].split('|')[0])) owner = line[3].split('|')[0].trim();
        open = { text: row, op: VERBS[line[2].toLowerCase()], owner: line[1] ? '' : owner };
        bare = !line[3];
        rows.push(open);
      } else if (header && !labelOf(header[1])) { owner = header[1]; open = null; bare = false; headed = true; }
      else if (bare) { open.text += ` ${row}`; bare = false; }
      // A sentence that goes on below its event.
      else if (!headed && open?.op === 'event' && open === rows.at(-1) && !row.includes(':') && /\s.*[.!?]["”)]*$/.test(row)) open.text += labelOf(open.text.split('|').at(-1).split(':')[0]) === 'about' ? ` ${row}` : ` | ${row}`;
      else {
        rows.push({ text: headed && !row.includes(':') ? `${owner}: ${row.replace(/\|/g, ',')}` : row, owner: '' });
        title = !/[|:]/.test(row) && (marked || (/^[^\p{Ll}]/u.test(row) && !/[.!?]$/.test(row))) && row.split(' ').length <= 6 ? rows.at(-1) : null;
      }
    }
  }
  return rows;
}
const EMPTY_FACT = /^(?:none|nothing|no|unknown|not)\b(?: (?:seen|known|yet|new|shown|learn(?:ed|t)|revealed|told|so far|skills?|weakness(?:es)?|or|really))*[.!]?$/i;
const cleanName = text => quotes(squash(text).replace(/^\[([^\]]+)\]$/, '$1').replace(/[’']s$/, ''));
const TABLE_HEAD = /^(?:rival|name|who|character)\s*\|\s*(?:field|what|type|change|event|update)\b[^:]*$/i, LOOSE = /^([\p{Lu}\p{Lo}](?:[^:|().]|\.\s){0,60}?)\s*:\s*([^:|]+)$/u;
// A state with its cause after a dash, a comma or "because" instead of in brackets.
const CAUSE_AFTER = /^([^,;–—]{2,40}?)\s*(?:[,;–—]|\s[-/]|\bbecause\b|\bsince\b)\s*(?:because |since |as )?(\S+ .+)$/i;
const READ = { approach: value => approachOf(value), role: value => roleOf(value), condition: value => conditionOf(value) };
function stateAndCause(key, text) {
  const [value, why] = trailingReason(text), cut = why ? null : CAUSE_AFTER.exec(value), state = cut && READ[key](cut[1]);
  // "Injured, now recovered" is one state told twice, not a state and its cause.
  if (key === 'condition' && conditionOf(value) === 'deceased' && isUnsure(why)) return [`presumed ${value}`, why];
  return cut && state && READ[key](value) === state && !READ[key](cut[2]) ? [cut[1], cut[2]] : [value, why];
}
function rivalOps(body, dropped) {
  const ops = [];
  for (const { text: row, owner } of reportRows(body)) {
    if (EMPTY_LINE.test(row) || saysNoNews(row) || TABLE_HEAD.test(row)) continue;
    const match = lineOf(row), loose = match ? null : LOOSE.exec(row);
    // "Julius: beat you in the yard": what happened, or one word for how they are now.
    if (loose && !EMPTY_HEAD.test(loose[2]) && !saysNoNews(loose[2])) { ops.push({ op: 'loose', name: cleanName(loose[1]), value: loose[2], reason: '', fields: {} }); continue; }
    if (!match) { if (!loose) dropped.count++; continue; }
    const verb = match[2].toLowerCase(), op = VERBS[verb], fields = {};
    let name = cleanName(match[1] || owner);
    const parts = match[3].split('|').map(squash);
    let head = (parts.shift() || '').slice(0, TRACKING_LIMITS.field);
    for (const long of parts) {
      const part = long.slice(0, TRACKING_LIMITS.field), pair = /^([^:]{1,30}):\s*(.*)$/.exec(part), key = pair ? labelOf(pair[1]) : '', value = pair ? squash(pair[2]) : '';
      if (!pair && part) {
        // Cells without their labels: a word for the kind, the cause or the tie, then their words, then what they want.
        if (op === 'learned') { head += `; ${part}`; continue; }
        const short = part.split(' ').length <= 2, slot = op === 'event' ? (short && !fields.kind && pick(KIND, part) ? 'kind' : 'about')
          : op !== 'new' ? 'about' : short && !fields.approach && !approachOf(head) && approachOf(part) ? 'approach' : short && !fields.cause && pick(CAUSE, part) ? 'cause' : short && !fields.tie && pick(TIE, part) ? 'tie' : !fields.said ? 'said' : 'wants';
        if (!PLACEHOLDER.test(part) && !EMPTY_HEAD.test(part)) { if (!fields[slot]) fields[slot] = part; else if (slot === 'about') fields.more ??= part; }
        continue;
      }
      if (op === 'learned' && !key && value && VERBS[squash(pair[1]).toLowerCase()] === 'learned') { head += `; ${part}`; continue; }
      if (!key || !value || PLACEHOLDER.test(value) || EMPTY_HEAD.test(value) || saysNoNews(value)) continue;
      fields[key] = key === 'about' && fields.about ? `${fields.about} ${value}` : value;
    }
    if (EMPTY_HEAD.test(head) || (op !== 'event' && saysNoNews(head)) || (op === 'learned' && EMPTY_FACT.test(head))) continue;
    if (op === 'event') {
      fields.kind ??= ['contest', 'duel'].includes(verb) ? 'contest' : '';
      if (!head && fields.about) { head = fields.about; delete fields.about; }
      // A change noted with an event may give its reason in brackets, like the plain lines.
      for (const key of ['approach', 'role', 'condition']) if (fields[key]) { const [value, why] = stateAndCause(key, fields[key]); fields[key] = value; if (why) fields.why ??= why; }
    }
    // "New: Julius | Approach: envious" and "New: Julius (envious)" name them after the colon.
    if (op === 'new' && !name) { const [said, note] = trailingReason(head); name = cleanName(said); head = fields.approach || note; if (/^(?:friendly|envious|hostile|friendship)$/i.test(name)) { dropped.count++; continue; } }
    if (op === 'new' && (isNobody(name) || /^(?:some|any|every)(?:one|body)$/i.test(name))) { dropped.count++; continue; }
    if (op === 'new') name = name.replace(/\s*\([^()]*\)$/, '');
    const blankName = PLACEHOLDER_NAME.test(name), blankHead = op === 'new' ? PLACEHOLDER.test(head) : !head || PLACEHOLDER.test(head);
    if (blankName || (op !== 'new' && blankHead)) { if (!blankName || !blankHead) dropped.count++; continue; }
    if (name ? !/\p{L}/u.test(name) || name.length > TRACKING_LIMITS.name : op === 'new') { dropped.count++; continue; }
    const [value, why] = op === 'event' || op === 'learned' ? [head, ''] : READ[op] ? stateAndCause(op, head) : trailingReason(head);
    if (READ[op] && saysNoNews(why)) continue;
    ops.push({ op, name, value: quotes(value), reason: clip(fields.why || why, TRACKING_LIMITS.line), fields });
  }
  return ops;
}
export function parseRivalsReply(text) {
  const located = locateHiddenBlocks(text);
  const found = located?.found.filter(item => item.name === 'Rivals_Update');
  const blocks = namedBlocks(text);
  for (const block of found ?? []) {
    const dropped = { count: 0 };
    const ops = rivalOps(block.body, dropped).slice(0, TRACKING_LIMITS.ops);
    if (ops.length || dropped.count) blocks.push({ ops, dropped: dropped.count, raw: located.source.slice(block.start, block.end) });
  }
  return blocks.length ? { blocks, ops: blocks.flatMap(block => block.ops), dropped: blocks.reduce((sum, block) => sum + block.dropped, 0) } : null;
}
export function rivalsReplyEntries(message, parsed, index) {
  const seen = new Map();
  return (parsed?.blocks || []).map(block => {
    const n = seen.get(block.raw) || 0;
    seen.set(block.raw, n + 1);
    return { key: replyKey('r', message, n ? `${block.raw}#${n}` : block.raw), index, ops: block.ops, dropped: block.dropped };
  });
}

// ------------------------------------------------------------- projection --
const hash = text => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0; return h.toString(36); };
function freeId(prefix, seed, taken) {
  const base = `${prefix}_${hash(seed)}`;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
  taken.add(id);
  return id;
}
const blankProfile = name => Object.fromEntries(['name', 'age', 'pronouns', 'species', 'appearance', 'clothing', 'occupation', 'affiliation', 'personality', 'values', 'goals', 'skills', 'weaknesses', 'voice'].map(key => [key, key === 'name' ? name : '']));
const blankGrounding = () => ({ setting: '', location: '', playerContext: '', knownReputation: '', knownSkills: '', opportunity: '', motive: '', connection: '', powerFit: '', loreLimits: '', sources: [] });
// What is known of a rival now: the reference with every development on top.
export function knownOf(rival) {
  const known = { approach: rival.initialApproach, role: 'rival', condition: 'active', skills: rival.profile.skills, appearance: rival.profile.appearance, affiliation: rival.profile.affiliation, lastSeen: '' };
  for (const event of rival.events) if (event.visibility === 'known') Object.assign(known, event.delta);
  return known;
}
export const ROLE_NOW = Object.freeze({ rival: 'A rival again', ally: 'Now an ally', antagonist: 'Now an antagonist', villain: 'Now a villain', unknown: 'Role unknown' });
export const APPROACH_NOW = Object.freeze({ friendly: 'Now a friendly rival', envious: 'Now envious', hostile: 'Now hostile', friendship: 'Now seeking friendship', unknown: 'Approach unknown' });
export const CONDITION_NOW = Object.freeze({ active: 'Back in action', injured: 'Injured', missing: 'Missing', deceased: 'Dead', retired: 'The rivalry is over', unknown: 'Condition unknown' });

// The opaque marks of one person as a story suggestion. Declining or letting them go
// keeps only these, never a name, and the story does not suggest them again: not under
// the full name, nor by one word of it. Someone else who shares a word stays welcome.
const mark = (kind, text) => `opportunity_${kind}_${hash(text)}`;
const storyTrigger = name => mark('story', rivalNameWords(name).join(' '));
export function storyMarks(name) {
  const words = rivalNameWords(name);
  return [...new Set([storyTrigger(name), ...(words.length > 1 ? [words[0], words.at(-1)].map(word => mark('part', word)) : [])])];
}
function isRefused(name, marks) {
  const words = rivalNameWords(name);
  return marks.includes(storyTrigger(name)) || (words.length === 1 ? marks.includes(mark('part', words[0])) : words.some(word => marks.includes(mark('story', word))));
}
const apart = name => name.split(/\s*[,;&+/、，]\s*|\s+(?:and|und|et|y|и)\s+/iu).map(squash).filter(Boolean);
// partners: names of the player's partners, folded. timeAt, placeAt: the story time and place at a message.
export function projectRivals(stored, replies, { absorbed = [], tail = null, playerNames = [], partners = new Set(), timeAt = null, placeAt = null } = {}) {
  const data = normalizeRivalData(stored ?? { proposals: [], established: [], dismissedTriggers: [] });
  const view = { data, events: [], lastUpdate: null, dropped: 0 };
  const all = list(replies), skip = takenIn(absorbed, all);
  const names = list(playerNames).filter(item => typeof item === 'string' && item.trim());
  const present = new Set(all.map(reply => reply?.key));
  const tailKeys = list(tail?.keys).filter(key => typeof key === 'string');
  // The reply an own edit last took in was swiped away: its replacement does not count on top.
  const replacedAt = Number.isSafeInteger(tail?.index) && tailKeys.length && !tailKeys.some(key => present.has(key)) ? tail.index : -1;
  const event = (kind, at, name = '') => { if (!view.events.some(item => item.kind === kind && item.at === at && item.name === name)) view.events.push({ kind, at, name }); };
  const taken = new Set([...data.established, ...data.proposals].flatMap(item => [item.id, item.triggerId]).concat(data.dismissedTriggers));
  const isPlayer = name => isPlayerName(name, names) || names.some(own => { const said = fold(name).split(' '), mine = fold(own).split(' '); return said.every(word => mine.includes(word)) || mine.every(word => said.includes(word)); });
  const when = (read, index, name) => { try { return typeof read === 'function' ? clip(read(index, name) || '', RIVAL_LIMITS.storyTime) : ''; } catch { return ''; } };

  // Somebody known by a description got a name: they are the same rival, the same
  // proposal, or the same person you declined.
  function callThem({ name, to }) {
    if (typeof name !== 'string' || typeof to !== 'string' || isPlayer(name) || isPlayer(to)) return false;
    const called = rivalNameWords(name).join(' '), said = clip(to, TRACKING_LIMITS.name), is = item => rivalNameWords(item.profile.name).join(' ') === called;
    if (data.dismissedTriggers.includes(storyTrigger(name))) data.dismissedTriggers = dismissStoryMarks(data, storyMarks(said)).dismissedTriggers;
    const rival = data.established.find(is), waiting = rival ? null : data.proposals.find(is), person = rival ?? waiting;
    // A longer form of the name leads to them already.
    if (!person || findRivalByName([person], said)) return false;
    const twin = findRivalByName(data.proposals.filter(item => item !== person && item.origin === 'story'), said);
    if (findRivalByName(data.established, said) || (twin && waiting)) { if (waiting) data.proposals.splice(data.proposals.indexOf(waiting), 1); return !!waiting; }
    if (twin) data.proposals.splice(data.proposals.indexOf(twin), 1);
    person.profile = { ...person.profile, name: said };
    return true;
  }
  const book = nameBook(), old = oldNames(all, skip);
  function propose(op, reply, at) {
    const name = clip(op.name, TRACKING_LIMITS.name);
    if (!name || isPlayer(name)) { view.dropped++; return false; }
    const rival = findRivalByName(data.established, name);
    if (rival) {
      // Said again about someone you already accepted: at most it starts a finished rivalry anew.
      if (knownOf(rival).condition !== 'retired') return false;
      const approach = approachOf(op.value || op.fields.approach || '') || approachOf(op.fields.approach || '');
      return record(rival, { title: 'The rivalry started again', summary: said(op), kind: 'relationship', delta: { condition: 'active', role: 'rival', ...(approach ? { approach } : {}) } }, reply, at);
    }
    if (findRivalByName(data.proposals, name) || isRefused(name, [...taken])) return false;
    const all = [op.value, op.reason, op.fields.cause, op.fields.tie].filter(Boolean).join(' ');
    if (NOT_A_RIVALRY.test(op.fields.cause || '') || ONLY_JEST.test(op.value)) return false;
    if (isPlayersPartner(op.fields.tie, names) || isRivalPartner(name, partners)) { event('partner', at, name); return false; }
    const moment = said(op);
    if (!moment) { view.dropped++; return false; }
    if (data.proposals.length >= RIVAL_LIMITS.proposals) { event('full', at, name); return false; }
    const approach = approachOf(op.value || op.fields.approach || '') || approachOf(op.fields.approach || '');
    data.proposals.push({
      id: freeId('rival_story', `${reply.key}|${fold(name)}`, taken), triggerId: taken.has(storyTrigger(name)) ? freeId('opportunity_story', `${reply.key}|${fold(name)}`, taken) : storyTrigger(name), origin: 'story',
      existing: { source: 'story', reference: `Reply ${at} of this chat`, relationship: pick(TIE, op.fields.tie || '') || 'acquaintance', basis: pick(CAUSE, op.fields.cause || '') || pick(CAUSE, all) || 'declared', moment: clip(moment, RIVAL_LIMITS.profileText) },
      profile: blankProfile(name), portrait: '', approach: approach && approach !== 'friendship' ? approach : 'friendly',
      grounding: { ...blankGrounding(), motive: clip(op.fields.wants || '', RIVAL_LIMITS.groundingText), location: when(placeAt, reply.index), sources: [{ kind: 'scene', label: 'Story scene', reference: `Reply ${at} of this chat`, note: '' }] },
    });
    taken.add(data.proposals.at(-1).triggerId);
    event('proposed', at, name);
    return true;
  }
  const said = op => { const words = op.fields.said ? squash(op.fields.said) : ''; return [words, op.fields.about].filter(Boolean).join(' ') || op.reason || ''; };
  function record(rival, { title, summary = '', kind = 'encounter', delta = {}, place = '' }, reply, at) {
    const last = rival.events.findLast(item => item.visibility === 'known');
    // The same headline once more, in the next few replies, is the same event.
    if (last && fold(last.title) === fold(title) && last.at !== undefined && at - last.at <= 10 && !Object.keys(delta).some(key => delta[key] !== knownOf(rival)[key])) return false;
    const storyTime = when(timeAt, reply.index), where = place || when(placeAt, reply.index, rival.profile.name);
    // Hearing of someone is not seeing them.
    const met = place || !['revelation', 'loss'].includes(kind);
    const seen = met ? clip([where, storyTime].filter(Boolean).join(' · '), RIVAL_LIMITS.deltaText) : '';
    rival.events.push({ id: freeId('event', `${reply.key}|${rival.id}|${rival.events.filter(item => item.visibility === 'known').length}|${fold(title)}`, taken), kind, visibility: 'known', title: clip(title, RIVAL_LIMITS.eventTitle), summary: clip(summary, RIVAL_LIMITS.eventSummary),
      storyTime, source: `Reply ${at}`, delta: { ...delta, ...(seen ? { lastSeen: seen } : {}) }, by: 'story', at });
    makeEventRoom(rival.events);
    return true;
  }
  // A line without a name belongs to the rival its text names. A change of state may
  // also mean the only one there is; an event could be about anybody, unless it says he, she or they.
  // "Julius and Rolf" and "Both" are each of them.
  function whom(op) {
    const own = data.established.find(rival => fold(rival.profile.name) === fold(op.name)), listed = data.established.filter(rival => !['deceased', 'retired'].includes(knownOf(rival).condition));
    if (!op.name || own) return [own ?? whose(op)].filter(Boolean);
    if (/^both(?: (?:of them|rivals))?$/i.test(op.name) && listed.length === 2) return listed;
    const each = [...new Set(apart(op.name).map(name => findRivalByName(data.established, name)).filter(Boolean))];
    return each.length > 1 ? each : [whose(op)].filter(Boolean);
  }
  function whose(op) {
    if (op.name) return findRivalByName(data.established, op.name);
    const text = ` ${fold(`${op.value} ${op.fields.about || ''} ${op.reason}`)} `;
    const named = data.established.filter(rival => rivalNameWords(rival.profile.name).some(word => text.includes(` ${word} `)));
    return named.length === 1 ? named[0] : (op.op !== 'event' || /^(?:he|she|they|his|her|their)\b/i.test(op.value)) && data.established.length === 1 ? data.established[0] : null;
  }
  for (const reply of all) {
    if (!reply || skip.has(reply.key) || !Array.isArray(reply.ops) || !Number.isSafeInteger(reply.index) || reply.index < 0 || old(reply)) continue;
    const at = reply.index + 1;
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) view.dropped += reply.dropped;
    if (reply.index === replacedAt) { if (reply.ops.some(op => op?.op !== 'named')) event('replaced', at); continue; }
    let changed = false;
    // One entry for each thing that happened with a rival in this reply, with what it changed.
    const entries = new Map();
    book.open(reply.index);
    for (const raw of reply.ops) {
      if (!raw || typeof raw.op !== 'string') continue;
      if (raw.op === 'named') { if (callThem(raw)) { changed = true; book.add(raw.name, raw.to); } continue; }
      const op = { ...raw, name: typeof raw.name === 'string' ? book.of(raw.name) : '', value: typeof raw.value === 'string' ? raw.value : '', reason: typeof raw.reason === 'string' ? raw.reason : '', fields: raw.fields && typeof raw.fields === 'object' ? raw.fields : {} };
      if (op.op === 'new') {
        // "Sera & Oren" are two newcomers, "Sera, a knight" and "Kai, Lord of Ash" are one.
        const names = apart(op.name), several = names.length > 1 && names.every(part => /^[^\p{Ll}]/u.test(part) && !/\s(?:of|the)\s/i.test(part));
        for (const name of several ? names : [JOINED.test(op.name) ? op.name : op.name.replace(/,.*$/, '')]) if (propose({ ...op, name }, reply, at)) changed = true;
        continue;
      }
      // "Event: Julius | Beat you" and "Approach: Julius - friendly" name them first.
      const lead = op.name || op.op === 'loose' ? null : /^([^:|–—→,(]{2,80}?)\s*(?:-+>|[:–—→,]|\s-|$)\s*(.*)$/u.exec(op.value), led = lead && data.established.find(rival => { const own = rivalNameWords(rival.profile.name); return rivalNameWords(lead[1]).every(word => own.includes(word)); });
      if (led && (lead[2] || op.fields.about)) {
        op.name = led.profile.name; op.value = lead[2] || op.fields.about;
        if (!lead[2]) op.fields = { ...op.fields, about: op.fields.more || '' };
        if (READ[op.op] && !op.reason) [op.value, op.reason] = stateAndCause(op.op, op.value);
      }
      const rivals = whom(op);
      if (op.op === 'loose') {
        const state = squash(op.value).split(' ').length < 3 ? ['condition', 'approach', 'role'].find(key => READ[key](op.value)) : '';
        if (!rivals.length || !(state || squash(op.value).split(' ').length > 2) || /^(?:still|remains?|same|unchanged|no)\b/i.test(op.value)) { view.dropped++; continue; }
        op.op = state || 'event';
        if (state) [op.value, op.reason] = stateAndCause(state, op.value); else op.value = upper(op.value);
      }
      if (!rivals.length) {
        // Someone still waiting for your decision is no rival yet.
        if (!op.name || !(findRivalByName(data.proposals, op.name) || isRefused(op.name, data.dismissedTriggers) || isPlayer(op.name))) { view.dropped++; if (op.name) event('unknown', at, clip(op.name, TRACKING_LIMITS.name)); }
        continue;
      }
      for (const rival of rivals) {
      if (!entries.has(rival)) entries.set(rival, { events: [], delta: {}, titles: [], notes: [], learned: [], place: '' });
      const entry = entries.get(rival), known = { ...knownOf(rival), ...entry.delta };
      const set = (key, value, title) => {
        if (!value) { view.dropped++; return; }
        if (known[key] === value) return;
        entry.delta[key] = value; entry.titles.push(title); if (op.reason) entry.notes.push(upper(op.reason));
      };
      if (op.op === 'event') {
        entry.events.push({ title: op.value, summary: [op.fields.about, op.reason].filter(Boolean).join(' '), kind: pick(KIND, op.fields.kind || '') || pick(KIND, op.value) || 'encounter' });
        if (op.fields.approach) set('approach', approachOf(op.fields.approach), '');
        if (op.fields.role) set('role', roleOf(op.fields.role), '');
        if (op.fields.condition) set('condition', conditionOf(op.fields.condition), '');
        if (op.fields.place) entry.place = op.fields.place;
      } else if (op.op === 'approach') { const next = approachOf(op.value); set('approach', next, APPROACH_NOW[next]); }
      else if (op.op === 'role') { const next = roleOf(op.value); set('role', next, ROLE_NOW[next]); }
      else if (op.op === 'condition') { const next = conditionOf(op.value); set('condition', next, CONDITION_NOW[next]); }
      else if (op.op === 'learned') {
        const fact = clip(op.value, 400), before = known.skills || '';
        if (!fact || fold(before).includes(fold(fact))) continue;
        entry.delta.skills = clip([before.replace(/[.;\s]+$/, ''), fact].filter(Boolean).join('; '), RIVAL_LIMITS.deltaText);
        entry.titles.push('Learned more about them'); entry.learned.push(fact);
      } else if (op.op === 'seen') entry.place = op.value;
      }
    }
    for (const [rival, entry] of entries) {
      // Changes belong to what happened in the same reply; on their own they are the event.
      if (entry.events.length) {
        const main = entry.events.at(-1);
        main.delta = entry.delta;
        for (const text of [...entry.notes, ...entry.learned.map(fact => `Learned: ${fact}`)]) if (!fold(main.summary).includes(fold(text))) main.summary = `${main.summary}${main.summary && !/[.!?…]$/.test(main.summary) ? '.' : ''} ${text}`.trim();
      } else if (entry.titles.length) {
        const only = entry.titles.every(text => text === 'Learned more about them');
        entry.events.push({ title: [...new Set(entry.titles)].filter(Boolean).join(', ').replace(/, (\p{Lu})/gu, (match, letter) => `, ${letter.toLowerCase()}`), summary: [...entry.notes, ...entry.learned.map(upper)].join('. '), kind: only ? 'revelation' : 'relationship', delta: entry.delta });
      } else if (entry.place) entry.events.push({ title: `Seen: ${clip(entry.place, 120)}`, kind: 'encounter', delta: {} });
      for (const item of entry.events) if (record(rival, { ...item, delta: item.delta ?? {}, place: entry.place }, reply, at)) changed = true;
    }
    if (changed) view.lastUpdate = at;
  }
  view.data = normalizeRivalData(data);
  if (view.lastUpdate === null) for (const rival of view.data.established) for (const item of rival.events) if (item.at !== undefined && item.at > (view.lastUpdate ?? 0)) view.lastUpdate = item.at;
  return view;
}

// The stored rivals of a chat with the replies' reports on top. Switching Rivals off
// hides them from the story, not from you: the page still shows how they stand.
export function rivalsOf(values, replies, { known = true, user = '', timeAt = null, placeAt = null } = {}) {
  // known: whether the replies were read at all; without them nothing is taken back.
  const v = sinceLast(values && typeof values === 'object' ? values : {}, 'rivalState', known && values?.['rivalState.tracking'] !== false ? replies : null);
  return projectRivals(v['rivalState.data'], v['rivalState.tracking'] !== false ? replies : [], {
    absorbed: v['rivalState.absorbed'], tail: { index: Number.isSafeInteger(v['rivalState.tailIndex']) ? v['rivalState.tailIndex'] : -1, keys: v['rivalState.tailKeys'] },
    playerNames: [user], partners: rivalPlayerPartners(v), timeAt, placeAt });
}

// ----------------------------------------------------------------- prompt --
const APPROACH_WORD = { friendly: 'friendly rival', envious: 'envious rival', hostile: 'hostile rival', friendship: 'rival who seeks friendship', unknown: 'rival' };
const stripped = text => squash(text).replace(/[.;\s]+$/, '');
function standing(rival) {
  const { role, approach, condition } = rival.known;
  const word = role === 'ally' ? 'once a rival, now an ally' : role === 'antagonist' || role === 'villain' ? `${APPROACH_WORD[approach] ?? 'rival'} and ${role}` : APPROACH_WORD[approach] ?? 'rival';
  return [word, clip(rival.profile.occupation, 60), condition === 'injured' ? 'injured' : condition === 'missing' ? 'missing, whereabouts unknown' : ''].filter(Boolean).join(', ');
}
function rivalLine(rival, full) {
  const p = rival.profile, g = rival.grounding, part = (label, text, max = TRACKING_LIMITS.detail) => stripped(text) ? ` ${label}: ${clip(stripped(text), max)}.` : '';
  const head = `- ${clip(p.name, 80)} (${standing(rival)}):`;
  const why = part('Drive', g.motive || (rival.existing ? '' : g.opportunity), 200);
  if (!full) return `${head}${why || part('It began', rival.existing?.moment ?? '', 140) || ' no more is written down.'}`;
  // A character of the story keeps their own card or lore; an original one has only this.
  const look = rival.existing ? '' : [part('Who', [p.age, p.pronouns, p.species].filter(item => stripped(item)).join(', '), 100), part('Looks', [rival.known.appearance, p.clothing].filter(item => stripped(item)).join('; '), 260), part('Nature', p.personality), part('Goals', p.goals), part('Weak points', p.weaknesses, 120), part('Speech', p.voice, 100)].join('');
  const lately = rival.history.filter(event => event.title).slice(-TRACKING_LIMITS.lately).map(event => stripped(clip(event.summary ? `${stripped(event.title)}: ${event.summary}` : event.title, TRACKING_LIMITS.line)));
  return `${head}${why}${part('It began', rival.existing?.moment ?? '', TRACKING_LIMITS.moment)}${look}${part(rival.existing ? 'Known skills' : 'Skills', rival.known.skills, 200)}${rival.known.lastSeen ? part('Last seen', rival.known.lastSeen, 120) : ''}${lately.length ? ` Lately: ${lately.join('; ')}.` : ''}`.replace(/([!?…”"])\.(?=\s|$)/g, '$1');
}
// bonds, fame, quests: which of those the chat tracks too, so each thing is
// reported where it belongs. near: rivals the last replies name.
export function rivalsPrompt(view, { user = '', tracking = true, bonds = false, fame = false, quests = false, near = [] } = {}) {
  const who = squash(user) || '{{user}}';
  const rivals = list(view?.established), waiting = list(view?.proposals).filter(item => item.existing).map(item => item.profile.name);
  const fresh = 'Name.New: friendly, envious or hostile | Cause: declared, envy, competition, grudge or opposition | Tie: stranger, acquaintance, friend, colleague, mentor or family | Said: their own words or deed | Wants: what drives them';
  const strict = `New is only for someone who in earnest sets out to rival ${who}: a challenge, a vow to outdo ${who}, envy of what ${who} achieved, a grudge, or going after the same goal against ${who}. Teasing, scolding, flirting, a game for fun, a nameless attacker or a romantic partner is no rival. The player decides afterwards, so treat nobody as an accepted rival before they are listed.${waiting.length ? ` Do not report New again: ${waiting.map(name => clip(name, 60)).join(', ')}.` : ''}`;
  if (!rivals.length) {
    if (!tracking) return '';
    return ['<Current_Rivals>', `${who} has no rival, and most scenes need none; never invent one for this. Only if someone in this reply clearly becomes one, report it ${BLOCK_PLACEMENT}:`,
      '<!--<Rivals_Update>', fresh, '</Rivals_Update>-->', `${strict} Otherwise leave the block out.`, '</Current_Rivals>'].join('\n');
  }
  const partner = rivals.filter(rival => rival.partner), gone = rivals.filter(rival => !rival.partner && ['deceased', 'retired'].includes(rival.known.condition)), active = rivals.filter(rival => !partner.includes(rival) && !gone.includes(rival));
  const isNear = rival => near.some(name => fold(name) === fold(rival.profile.name));
  const latest = rival => Math.max(0, ...rival.history.map(event => event.at ?? 0));
  // Whoever the scene names first, then whoever something happened with last.
  const ranked = [...active].sort((a, b) => Number(isNear(b)) - Number(isNear(a)) || latest(b) - latest(a));
  const out = ['<Current_Rivals>'];
  let used = 0;
  if (ranked.length) out.push(`People who measure themselves against ${who}:`);
  ranked.forEach((rival, index) => {
    const full = rivalLine(rival, true), line = index < TRACKING_LIMITS.full && used + full.length < TRACKING_LIMITS.prompt ? full : rivalLine(rival, false);
    out.push(line); used += line.length;
  });
  if (partner.length) out.push(`Once a rival, now ${who}'s partner: ${partner.map(rival => rival.profile.name).join(', ')}. Any contest between them is playful.`);
  const dead = gone.filter(rival => rival.known.condition === 'deceased'), over = gone.filter(rival => rival.known.condition === 'retired');
  if (dead.length) out.push(`Dead: ${dead.map(rival => rival.profile.name).join(', ')}.`);
  if (over.length) out.push(`The rivalry is over: ${over.map(rival => rival.profile.name).join(', ')}.`);
  out.push('', 'Rules:', `- This list is the narrator's. ${who} and everyone in the story know only what they saw or were told, and so does the rival.`,
    '- A rival has a life of their own. Bring one in only when the scene gives them a real reason, never because they are listed here or because someone needs saving. They compete, envy, hinder or help as their own nature, goals and limits allow; growth, help or a change of side needs a cause, a way to know and time to get there.');
  if (tracking) out.push(
    `- ${BLOCK_PLACEMENT[0].toUpperCase() + BLOCK_PLACEMENT.slice(1)}, report for every listed rival it concerned what this reply changed between them and ${who}, or what ${who} learned about them. Leave the block out when nothing did; most replies need none.`,
    '<!--<Rivals_Update>', 'Name.Event: Short headline | Kind: contest, encounter, training, aid, conflict, discovery, loss or sacrifice | About: one sentence with how it ended',
    'Name.Approach: friendly, envious, hostile or friendship (why)', 'Name.Role: rival, ally, antagonist or villain (why)', 'Name.Condition: active, injured, missing, dead or over (why)', 'Name.Learned: a skill or weakness that was seen or told', fresh, '</Rivals_Update>-->',
    `- Use the listed names, only the lines that apply, and only what ${who} saw or was told. Approach, Role and Condition only when they changed, each with a cause in the story; "over" means the rivalry is settled for good.${bonds ? ' How warmly someone feels still goes in Bonds_Update.' : ''}${quests ? ` A challenge ${who} takes on is also a quest.` : ''}${fame ? ' What a crowd saw of it is for Fame_Update as well.' : ''}`,
    `- ${strict}`);
  out.push('</Current_Rivals>');
  return out.join('\n');
}
// The public view of the projected rivals, as the page and the prompt use it.
export const rivalsView = (values, projected) => rivalView({ values: { ...values, 'rivalState.data': projected.data } });
