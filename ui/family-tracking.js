// The Family Tree in the story. Each story reply receives the family as it
// stands, and may report a relative, a birth, a pet, a birthday or lasting
// change, a tie that ended or a death in a hidden <Family_Update> block. This
// module reads those lines and projects them over the stored family, the way
// Bonds, Quests and Rivals do. A chat without a family of its own gets one as
// soon as the story names a relative.
//
// Only what the story says counts: a tie names the other person ("Mother of
// Subaru"), and nothing is worked out from a surname or from closeness. The
// records and their rules live in family-model.js. Nothing here touches the
// DOM, so the same code runs in the workspace and in the host.
import { BLOCK_PLACEMENT, locateHiddenBlocks, replyKey, stamp, takenIn } from './reply-blocks.js';
import { FAMILY_LIMITS, changedLabel, createFamilyBot, fieldsOf, hasFamilyLoop, isFormerTie, kinOffset, kinStep, normalizeFamilyBots } from './family-model.js';
import { bothEnds, broughtUpToDate, growthInLooks, isFull, namedPiece, resized, retold, sizeNote, sortLooks, takenFromLooks, withMore, withNamed } from './family-growth.js';
import { compareNames, isHouseName, nameParts } from './family-names.js';
import { isPlayerName } from './world-model.js';
import { isNobody, isUnsure, numberAtEnd, plainRow } from './loose-lines.js';
import { alsoOf, isAlso, nameBook, namedBlocks, namesOf as goesBy, oldNames, withAlso } from './story-names.js';
import { sinceLast, takeReplies } from './last-reply.js';

export const FAMILY_KEY = /^f[0-9a-f]{16}$/;
export const FAMILY_ABSORBED_MAX = 20000;
export const FAMILY_TRACKING_LIMITS = Object.freeze({ ops: 24, ties: 6, name: 80, why: 300, value: 400, row: 4000, prompt: 5000, line: 1100, brief: 170 });
export const STORY_FAMILY = 'story';
// The note of a change whose reason the story did not give.
export const UNSAID = 'Changed in the story.';
export const familyTrackingDefaults = Object.freeze({ 'familyTree.tracking': true, 'familyTree.absorbed': Object.freeze([]) });

const squash = text => String(text ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim();
const clip = (text, max) => { const clean = squash(text); return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean; };
const fold = text => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[’']s\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const upper = text => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const list = value => Array.isArray(value) ? value : [];

// Whether a chat uses the Family Tree at all, and whether the story may update it.
export const familyOn = values => !!values && typeof values === 'object' && values['familyTree.enabled'] !== false;
export const familyTracking = values => familyOn(values) && values['familyTree.tracking'] !== false;
// The stored families without the reply an own edit last took in, once that reply is gone.
export const familySince = (values, replies) => sinceLast(values, 'familyTree', familyTracking(values) ? replies : null);

// ------------------------------------------------------------------- ties --
// What someone is to another person, and how the tree keeps it. `up` says the
// person named first stands above: a mother, a guardian, a grandmother.
const ROLES = [
  { type: 'parent', up: true, words: { mother: 'mother mom mum mama mommy mummy ma', father: 'father dad papa daddy pa', parent: 'parent' } },
  { type: 'parent', up: false, words: { daughter: 'daughter', son: 'son', child: 'child children kid baby infant newborn offspring' } },
  { type: 'sibling', words: { sister: 'sister', brother: 'brother', sibling: 'sibling twin triplet' } },
  { type: 'partner', words: { wife: 'wife wives bride widow', husband: 'husband groom bridegroom widower', spouse: 'spouse', 'fiancée': 'fiancée fiancee', 'fiancé': 'fiancé fiance', betrothed: 'betrothed intended', partner: 'partner', lover: 'lover', girlfriend: 'girlfriend', boyfriend: 'boyfriend', consort: 'consort', concubine: 'concubine' } },
  { type: 'guardian', up: true, words: { guardian: 'guardian', godmother: 'godmother', godfather: 'godfather', godparent: 'godparent' } },
  { type: 'guardian', up: false, words: { ward: 'ward', goddaughter: 'goddaughter', godson: 'godson', godchild: 'godchild godchildren' } },
  { type: 'kin', words: { grandmother: 'grandmother grandma granny gran nana', grandfather: 'grandfather grandpa granddad grandad', grandparent: 'grandparent', granddaughter: 'granddaughter', grandson: 'grandson', grandchild: 'grandchild grandchildren',
    aunt: 'aunt auntie', uncle: 'uncle', niece: 'niece', nephew: 'nephew', cousin: 'cousin', ancestor: 'ancestor forefather', descendant: 'descendant', relative: 'relative kinsman kinswoman relation' } },
  { type: 'pet', up: false, words: { pet: 'pet cat kitten dog puppy hound horse pony mare stallion bird parrot falcon hawk owl raven crow rabbit fox wolf snake lizard dragon wyvern ferret mouse rat hamster goat pig cow donkey mule turtle frog fish spider' } },
];
const ROLE_BY_WORD = new Map(ROLES.flatMap(({ type, up, words }) => Object.entries(words).flatMap(([role, said]) => said.split(' ').map(word => [word, { type, up, role, word }]))));
const ROLE_WORDS = [...ROLE_BY_WORD.keys()].sort((a, b) => b.length - a.length).join('|');
// What may stand before the role. Words that change the tie stay in its label.
const KEPT = 'older|elder|eldest|oldest|younger|youngest|little|big|middle|twin|half|step|adopted|adoptive|foster|biological|birth|blood|former|ex|divorced|only|first|second|third|fourth|fifth|unborn|estranged|illegitimate|bastard|surrogate|common-law|future|great|grand|maternal|paternal|legal|long-lost|distant|identical|fraternal|arranged';
const DROPPED = 'the|a|an|his|her|their|my|your|own|late|deceased|dead|beloved|dear|new|newborn|infant|baby|firstborn|first-born|new-born|true|real|current|lawful|wedded|legitimate|trusted|loyal|faithful|married';
const PHRASE = new RegExp(`^((?:(?:${KEPT}|${DROPPED})[\\s-]+|step-?|god-?|great-?|grand-?)*)(${ROLE_WORDS})s?((?:[\\s-]in[\\s-]law)?)$`, 'iu');
const compact = text => squash(text).normalize('NFC').toLowerCase().replace(/[()“”"]/g, '').replace(/\s*-\s*/g, '-').replace(/[.!]+$/, '').trim();
// "Divorced wife", "Former fiancée": what a tie that is over is called. A marriage ends in a divorce unless the story says otherwise.
const pastLabel = (label, divorced = true) => `${divorced && /\b(?:wife|husband|spouse)$/i.test(label) ? 'divorced' : 'former'} ${label.charAt(0).toLocaleLowerCase()}${label.slice(1)}`;
// One role as said ("older half-sister", "adoptive mother"), or null when it names none.
export function roleOf(said) {
  const text = compact(said).replace(/^(?:is|was|as|being)\s+/, '');
  const match = PHRASE.exec(text);
  if (!match) return null;
  const known = ROLE_BY_WORD.get(match[2].toLowerCase()), before = match[1].split(/[\s-]+/).filter(Boolean);
  let { type, up, role } = known;
  const has = word => before.includes(word);
  const former = has('former') || has('ex') || has('divorced');
  if (match[3]) { type = 'kin'; role = `${role}-in-law`; up = undefined; }
  else if (has('grand') && ['parent', 'sibling', 'kin'].includes(type)) { type = 'kin'; role = `grand${role}`; up = undefined; }
  else if (has('foster') && type === 'parent') type = 'guardian';
  else if (has('god') && type === 'parent') type = 'guardian';
  const step = has('step') ? 'step' : has('god') ? 'god' : '';
  const front = before.filter(word => new RegExp(`^(?:${KEPT})$`).test(word) && !['former', 'ex', 'divorced', 'step', 'grand', 'god'].includes(word));
  // "Newborn baby", "firstborn": still a child; the age says the rest.
  let label = [...front.filter(word => word !== 'half' && word !== 'great'), `${front.includes('half') ? 'half-' : ''}${front.filter(word => word === 'great').map(() => 'great-').join('')}${step}${role}`].join(' ').replace(/^twin sibling$/, 'twin');
  if (known.word === 'twin' || known.word === 'triplet') label = known.word;
  if (former) label = pastLabel(label);
  return { type, up: type === 'kin' ? undefined : up, role, label: upper(label), former, dead: has('late') || has('deceased') || has('dead'), pet: type === 'pet' && role === 'pet' && known.word !== 'pet' ? known.word : '',
    adopted: has('adopted') || has('adoptive'), step: has('step'), half: has('half'), foster: has('foster'), twin: has('twin') || ['twin', 'triplet'].includes(known.word), newborn: ['newborn', 'infant', 'baby'].some(has) || ['newborn', 'infant', 'baby'].includes(known.word) };
}
const PLAYER = /^(?:you|user|the user|player|the player|me|\{\{user\}\})$/i;
// A name begins with a capital letter or is written in a script without them.
const isNameLike = text => (/^(?:\p{Lu}|[^\p{Ll}]*[^\u0000-\u024f])/u.test(text) || PLAYER.test(text)) && !/[:|]|\s(?:of|the|at|in|from|who|which|with)\s/i.test(text);
// Who a tie names: "Subaru and Emilia" are both meant. What stands behind a comma
// may be another name or a remark ("Subaru, a baker"), so it counts only for
// somebody who is known already.
function anchorsOf(text) {
  const parts = squash(text).split(/\s*[;|]\s*/)[0].split(/\s*,\s*/), listed = parts.length > 1 && /^and\s|\sand\s|\s&\s/i.test(parts.at(-1));
  const names = part => part.split(/\s*(?:&|\/|(?:^|\s)and\s)\s*/i).map(cleanName).filter(name => /\p{L}/u.test(name) && name.length <= FAMILY_TRACKING_LIMITS.name);
  const first = names(parts[0]), sure = listed ? parts.slice(1).flatMap(names) : [], maybe = listed ? [] : parts.slice(1).flatMap(names);
  return { to: [...first.slice(0, 1), ...[...first.slice(1), ...sure].filter(isNameLike)].slice(0, 4), maybe: maybe.filter(isNameLike).slice(0, 4) };
}
function cleanName(text) {
  return squash(text).replace(/^\[([^\]]+)\]$/, '$1').replace(/^["“”'‘’]+|["“”'‘’]+$/g, '').replace(/\s*\([^()]*\)$/, '').replace(/(?<!\b(?:jr|sr))\.+$/i, '').trim();
}
// "Mother of Subaru", "Subaru's older sister", "wife (of Subaru)", "engaged to
// Subaru", or a bare "mother", which means the player's. A remark in brackets
// or "by marriage" tells which kind of tie it is.
const SHADES = /^(?:older|elder|eldest|younger|youngest|twin|half|step|adopted|adoptive|foster|biological|former|ex|divorced|maternal|paternal)$/i;
function tieOf(said) {
  const notes = [];
  const text = squash(said).replace(/^(?:(?:is|was|now|the|a|an)\s+)+/i, '').replace(/\(\s*((?:of|to)\s+[^()]*)\)/gi, ' $1 ').replace(/\(([^()]*)\)/g, (match, note) => { notes.push(squash(note)); return ' '; }).replace(/[()]/g, ' ')
    .replace(/\s+by (blood|birth|marriage|law|adoption)\b/gi, (match, how) => { notes.push(`by ${how.toLowerCase()}`); return ''; }).replace(/\s+/g, ' ').trim();
  // "Uncle of Subaru?" and "(rumoured)" stay out until they are certain.
  if (!text || /\?$/.test(text) || notes.some(isUnsure)) return null;
  const shades = notes.filter(note => SHADES.test(note)).join(' '), dead = notes.some(note => GONE.test(note));
  const role = phrase => {
    let found = roleOf(shades ? `${shades} ${phrase}` : phrase) || roleOf(phrase);
    if (!found) return null;
    if (notes.includes('by adoption')) found = roleOf(`${found.up ? 'adoptive' : 'adopted'} ${phrase}`) || found;
    if ((notes.includes('by marriage') || notes.includes('by law')) && ['parent', 'sibling'].includes(found.type) && !found.step) found = roleOf(`${phrase} in law`) || found;
    return dead ? { ...found, dead: true } : found;
  };
  const wed = /^(?:(newly |formerly |once )?(married|wed|wedded|engaged|betrothed|divorced)) (?:to|with|from) (.+)$/i.exec(text);
  if (wed) { const over = /formerly|once/i.test(wed[1] || '') || /divorced/i.test(wed[2]); return { ...role(`${over ? 'former ' : ''}${/engaged|betrothed/i.test(wed[2]) ? 'betrothed' : 'spouse'}`), ...anchorsOf(wed[3]) }; }
  const by = /^(?:(adopted|fostered|raised|born) (?:by|to|of)) (.+)$/i.exec(text);
  if (by) return { ...role({ adopted: 'adopted child', fostered: 'foster child', raised: 'ward', born: 'child' }[by[1].toLowerCase()]), ...anchorsOf(by[2]) };
  const of = /^(.+?) (?:of|to|for) (.+)$/i.exec(text), first = of && role(of[1]);
  if (first) return { ...first, ...anchorsOf(of[2]) };
  const owned = /^(.+?)(?:['’]s|(?<=s)['’]) (.+)$/i.exec(text), theirs = owned && role(owned[2].split(/\s*,\s*/)[0]);
  if (theirs) return { ...theirs, ...anchorsOf(owned[1]), maybe: [] };
  const bare = role(text);
  return bare ? { ...bare, to: [], maybe: [] } : null;
}
// Several ties in one place: "Mother of Subaru, wife of Kenichi".
export function tiesOf(said) {
  // "Uncle of Subaru and his sister" names Subaru; whoever the sister is stays unsaid.
  const text = squash(said).replace(/(\s(?:of|to)\s.{1,80}?)\s+and\s+(?:his|her|their)\s+[\p{L} -]{2,40}$/iu, '$1'), whole = tieOf(text);
  const cut = text.split(new RegExp(`\\s*(?:;|,|\\band\\b)\\s*(?=(?:(?:${KEPT}|${DROPPED})[\\s-]+|step-?|god-?|great-?|grand-?)*(?:${ROLE_WORDS})s?(?:[\\s-]in[\\s-]law)?(?:\\s+(?:of|to)\\b|\\s*$)|(?:married|engaged|betrothed)\\s+to\\b)`, 'iu')).map(tieOf);
  return cut.length > 1 && cut.every(Boolean) ? cut.slice(0, FAMILY_TRACKING_LIMITS.ties) : whole ? [whole] : [];
}
// "Subaru’s mother" stands for someone whose name is not known yet.
function describedAs(name) {
  const text = squash(name).replace(/^(?:unnamed|unknown|nameless)\s+/i, '');
  if (!/['’]s?\s|\sof\s/i.test(text) && !roleOf(text)) return null;
  const tie = tieOf(text);
  return tie && tie.type !== 'pet' ? tie : null;
}

// ------------------------------------------------------------------ parse --
const VERBS = {
  family: 'family', member: 'family', 'family member': 'family', 'new member': 'family', relative: 'family', new: 'family', added: 'family', add: 'family', joined: 'family', adopted: 'family', married: 'family', wed: 'family', engaged: 'family', betrothed: 'family', pet: 'family', 'new pet': 'family',
  born: 'born', birth: 'born', newborn: 'born', changed: 'changed', change: 'changed', updated: 'changed', update: 'changed', grew: 'changed', growth: 'changed', birthday: 'changed',
  ended: 'ended', separated: 'ended', divorced: 'ended', 'broke off': 'ended', died: 'died', dead: 'died', deceased: 'died', death: 'died', 'passed away': 'died', lost: 'died', killed: 'died', slain: 'died', murdered: 'died', executed: 'died', perished: 'died',
  learned: 'changed', learnt: 'changed', divorce: 'ended', divorces: 'ended', 'split up': 'ended', 'parted ways': 'ended',
  alive: 'alive', returned: 'alive', revived: 'alive', resurrected: 'alive', removed: 'removed', 'not family': 'removed',
};
const VERB_ALT = Object.keys(VERBS).sort((a, b) => b.length - a.length).join('|');
const PLAIN = new RegExp(`^()(${VERB_ALT})\\s*:\\s*(.*)$`, 'i'), NAMED = new RegExp(`^([^:|]{1,80}?)\\s*[.]\\s*(${VERB_ALT})\\s*:\\s*(.*)$`, 'i');
const lineOf = row => PLAIN.exec(row) || NAMED.exec(row);
const LABELS = [
  ['tie', /^(?:tie|ties|relation|relations|relationship|role|connection|is)$/], ['kind', /^(?:kind|type|source|status)$/], ['why', /^(?:why|reason|cause|because|how|note|about|what happened)$/],
  ['when', /^(?:when|date|on|time|date of death|time of death|died on)$/], ['last', /^(?:last|final|dying) words?$/],
  ['closest', /^(?:alignment|likes? (?:the )?(?:most|best)|closest(?: to)?|favou?rite(?: (?:person|relative|family member))?)$/], ['name', /^(?:name|new name|renamed|now called|named|full name|real name)$/],
];
const labelOf = raw => LABELS.find(([, pattern]) => pattern.test(squash(raw).toLowerCase()))?.[0] || '';
const EMPTY = /^["'“”‘’([]*(?:none|nothing(?: (?:yet|new|changed|happened))?|no (?:one|changes?|family|relatives?|update|updates)\b.{0,60}|nobody\b.{0,60}|unchanged|unknown|n\/a|not applicable|-+|\.+)[.!]?["'“”‘’)\]]*$/i;
const NO_VALUE = /^["'“”([]*(?:none|unknown|not (?:known|stated|given|recorded|specified|established|mentioned|yet)\b.{0,40}|n\/a|unspecified|unclear|tbd|same|unchanged|-+|\?+|…|\.+)[.!]?["'”)\]]*$/i;
// What the instructions themselves write as an example.
const PLACEHOLDER_NAME = /^(?:\[[^\]]*\]|name|their name|who|person)$/i;
const PLACEHOLDER = /^(?:\[[^\]]*\]|…|\.{3}|what happened|\+?\s*the new (?:one|part)|date and time|new value|detail|their name|lore, story or pet)$/i;
const PARTED = /^(?:now )?(?:divorced|separated|split up|broken up|annulled)\b/i;
const GONE = /\b(?:dead|deceased|passed away|late|died)\b/i;
const kindOf = said => /\b(?:pet|animal|companion animal)\b/i.test(said) ? 'pet' : /\b(?:lore|card|canon\w*|existing|known|established|lorebook|persona)\b/i.test(said) ? 'existing' : /\b(?:story|new|original|created|custom|invented|made)\b/i.test(said) ? 'custom' : '';
const isTie = text => { const ties = tiesOf(text); return ties.length > 0 && ties.every(tie => tie.to.length); };
// Lines without the word before them: "Kenichi | Father of Subaru", "Mother:
// Naoko | Kind: lore", or a word of its own ("Wedding: Rem | Wife of Subaru").
function nameless(row) {
  const match = /^([^:|]{1,80}?)\s*([:|])\s*(.+)$/.exec(row), entry = (name, rest) => [row, '', 'family', [name, ...rest].join(' | ')];
  // "Lina.Age: 6" and "Lina | Age: 6 | Why: her birthday" on somebody of the family.
  const detail = /^([^:|]{1,80}?)\s*[.|]\s*([A-Z][A-Za-z ]{1,24})\s*:\s*(\S.*)$/.exec(row);
  if (detail && isNameLike(detail[1]) && isProfileWord(detail[2])) return [row, '', 'changed', [detail[1], `${detail[2]}: ${detail[3]}`].join(' | ')];
  if (!match) {
    // "Kenichi is the father of Subaru." and "Subaru's father is Kenichi."
    const said = /^(.{1,80}?)\s+(?:is|was)\s+(.{1,160})$/.exec(row.replace(/\.$/, ''));
    return said && isNameLike(said[1]) && isTie(said[2]) ? entry(said[1], [said[2]]) : said && isTie(said[1]) && isNameLike(said[2]) && said[2].split(' ').length < 6 ? entry(said[2], [said[1]]) : null;
  }
  if (labelOf(match[1])) return null;
  const parts = match[3].split('|').map(squash);
  if (isTie(parts[0])) return entry(match[1], parts);
  // "Mother of Subaru: Naoko".
  if (match[2] === ':' && isTie(match[1]) && isNameLike(parts[0])) return entry(parts[0], [match[1], ...parts.slice(1)]);
  if (match[2] === ':' && roleOf(match[1]) && isNameLike(parts[0])) return entry(parts[0], [match[1], ...parts.slice(1)]);
  return match[2] === ':' && !isProfileWord(match[1]) && isNameLike(parts[0]) && parts.slice(1).some(isTie) ? entry(parts[0], parts.slice(1)) : null;
}
// Lines written one below another ("Family: Lina", then "Age: 6") belong together.
// A second report on the same line, and the ways to set a line's parts apart besides the bar.
const REPORT_AHEAD = /(?:(?:\s*\|\s*|;\s*)(?:\d{1,2}[.)]\s+)?|\s+\d{1,2}[.)]\s+|(?<=[.!?)])\s+)(?=(?:Family|New member|Changed|Ended|Died)\s*:)/g;
const APART = /\s*(?:;|→|⇒|-+>|=+>|\s\/\s|\s[-–—]\s)\s*/, APART_ALL = new RegExp(APART.source, 'g'), LEAD = new RegExp(`^(family|family member|new member|born|birth|changed|ended|died|pet)\\s*(?:\\||=|→|-+>|[-–—]\\s)\\s*(.+)$`, 'i'), HEADING = /^(?:family|family members?|relatives?|new members?|pets?|changed|ended|died|born)\s*:?$/i, TABLE_HEAD = /^(?:name|who|person|family|type)\s*\|[^:]*$/i;
function barred(text) {
  const lead = LEAD.exec(text), row = lead ? `${lead[1]}: ${lead[2]}` : text;
  if (!APART.test(row)) return row;
  const gaps = row.match(APART_ALL);
  return row.split(APART_ALL).reduce((said, part, n) => {
    const label = /^([A-Z][A-Za-z /]{1,24}):\s/.exec(part);
    return said + (label && (labelOf(label[1]) || isProfileWord(label[1])) || isTie(part.split('|')[0]) ? ' | ' : gaps[n - 1]) + part;
  });
}
function rowsOf(body) {
  const rows = [];
  for (const raw of body.replace(/\r\n?/g, '\n').replace(/：/g, ':').replace(/｜/g, '|').split('\n').flatMap(line => line.slice(0, FAMILY_TRACKING_LIMITS.row * 3).replace(/\s+/g, ' ').replace(REPORT_AHEAD, (gap, at, whole) => /^[\s\d.)|*-]*$/.test(whole.slice(0, Math.min(at, 12))) && at < 12 ? gap : '\n').split('\n'))) {
    let row = barred(squash(plainRow(raw).replace(/^(?:(?:[-*•+–—]|\d{1,2}[.)])\s+)+|^[-•]\s*(?=\p{L})/u, '')));
    if (!row || HEADING.test(row) || TABLE_HEAD.test(row)) continue;
    // "Family: Mother: Naoko, Father: Kenichi" is a list of its own.
    const listed = /^family\s*:\s*(.+)$/i.exec(row), roles = listed && listed[1].split(/\s*[,|]\s*(?=[A-Za-z -]{2,24}:\s)/);
    if (roles && roles.length > 1 && roles.every(part => roleOf(part.split(':')[0]))) { rows.push(...roles.map(part => `${part.trim()} |`)); continue; }
    // "Name: Kenichi" starts somebody whose tie stands below.
    row = row.replace(/^(?:name|full name)\s*:\s*(?=\S)/i, 'Family: ');
    // "Naoko, Mother of Subaru, Kind: lore": commas in place of the bars.
    row = row.replace(/\s*[,;]\s*(?=([A-Z][A-Za-z /]{1,24}):\s)/g, (match, said) => labelOf(said) || isProfileWord(said) || roleOf(said) ? ' | ' : match);
    const label = /^([A-Za-z][^:|]{1,40}?)\s*:/.exec(row), previous = rows.at(-1);
    // A role with bars of its own, or under another such line, starts a new entry; under a person it is about them ("Mother: Emilia").
    const own = label && !labelOf(label[1]) && nameless(row) && (!roleOf(label[1]) || row.includes('|') || (previous && roleOf(previous.split(':')[0])));
    if (!lineOf(row) && label && !own && previous && !EMPTY.test(row)) rows[rows.length - 1] += ` | ${row}`;
    else rows.push(row);
  }
  return rows;
}
// "Lina and Theo": two people on one line.
function namesOf(name) {
  const parts = name.split(/\s*(?:&|,?\s+and\s)\s*|\s*,\s*/i).map(cleanName);
  if (parts.length > 1 && parts.length < 7 && parts.every(part => part && isNameLike(part) && !describedAs(part))) return parts;
  // "Eddard Stark, Lord of Winterfell": what follows the comma is a remark.
  const [first, ...rest] = name.split(/\s*,\s*/);
  return [rest.length && isNameLike(first) && !rest.some(part => isNameLike(part)) ? first : name];
}
// "Mother: Emilia" on somebody's line: what the other person is to them.
function theirRole(label, value) {
  const role = roleOf(label), anchors = anchorsOf(value);
  if (!role || !anchors.to.length || role.type === 'kin' || role.type === 'pet') return null;
  const mine = roleOf({ parent: role.up ? role.adopted ? 'adopted child' : role.step ? 'stepchild' : 'child' : role.adopted ? 'adoptive parent' : role.step ? 'stepparent' : 'parent', sibling: role.twin ? 'twin' : `${role.half ? 'half-' : role.step ? 'step' : ''}sibling`, partner: role.former ? 'former partner' : 'partner', guardian: role.up ? 'ward' : 'guardian' }[role.type]);
  return { ...mine, ...(role.type === 'partner' ? { label: otherLabel(role), role: roleOf(otherLabel(role))?.role || mine.role } : {}), theirs: role.label, ...anchors };
}
// The new value of "5 → 6", "6 (was 5)" and "from 5 to 6".
const nowSaid = value => value.replace(/^.{1,120}?\s*(?:→|⇒|-+>|=+>)\s*(?=\S)/, '').replace(/\s*\((?:was|were|from|before|previously|formerly|up from)\b[^()]*\)\s*$/i, '').replace(/^from\s+\S.{0,60}?\s+to\s+(?=\S)/i, '');
const wasSaid = value => squash(/^(.{1,120}?)\s*(?:→|⇒|-+>|=+>)/.exec(value)?.[1] ?? /\((?:was|were|from|before|previously|formerly|up from)\s+([^()]*)\)\s*$/i.exec(value)?.[1] ?? /^from\s+(\S.{0,60}?)\s+to\s/i.exec(value)?.[1] ?? '');
function familyOps(body, dropped) {
  const ops = [];
  let none = false;
  for (const row of rowsOf(body)) {
    if (EMPTY.test(row)) { none = true; continue; }
    const match = lineOf(row) || nameless(row);
    if (!match) { if (!/^[^:|]{1,60}:$/.test(row)) dropped.count++; continue; }
    const verb = match[2].toLowerCase(), op = VERBS[verb], parts = match[3].split('|').map(squash);
    let name = (match[1] || parts.shift() || '').replace(/^name\s*:\s*/i, '');
    if (EMPTY.test(name) && !parts.some(part => part && !NO_VALUE.test(part.replace(/^[^:]*:\s*/, '')))) { none = true; continue; }
    const fields = { ties: [], kind: ['pet', 'new pet'].includes(verb) ? 'pet' : '', why: '', when: '', newName: '', last: '', closest: '', profile: [] };
    let loose = '', verdict = op, other = '';
    // "Lina turned six" and "Kenichi of a fever" say it in the name's place, "†" and "(dead)" stand behind it.
    const turned = op === 'changed' && /^(.+?)\s+(?:has\s+|is\s+)?(?:turn(?:ed|s)|now)\s+(.+)$/i.exec(name);
    if (turned && /\d|years? old/.test(numberAtEnd(` ${turned[2]}`))) { name = turned[1]; parts.push(`Age: ${turned[2]}`); }
    if (op === 'died') { const cause = /^(.+?)(?:\s+[-–—]\s+|\s+(?:of|from|by|in|during)\s+(?=(?:an?|the|old|his|her|their|childbirth|battle)\b))(.+)$/.exec(name); if (cause && !tiesOf(cause[2]).length && !tiesOf(name).length) { name = cause[1]; parts.push(`Why: ${cause[2]}`); } }
    const renamed = op === 'changed' && /^([^→⇒]{1,80}?)\s*(?:→|⇒|-+>|=+>)\s*(.{1,80})$/.exec(name);
    if (renamed && !/\d/.test(name) && isNameLike(renamed[2])) { name = renamed[1]; fields.newName = cleanName(renamed[2]); }
    const aged = /^(.+?)(?:,\s*|\s*\(\s*)(\d{1,3}(?: years? old)?)\s*\)?$/.exec(name);
    if (aged) { name = aged[1]; parts.push(`Age: ${aged[2]}`); }
    if (/[†✝☠]/u.test(name)) { name = name.replace(/\s*[†✝☠]\uFE0F?\s*/gu, ' '); fields.dead = true; }
    // "Naoko (Subaru's mother)", "Naoko, mother of Subaru", "Kenichi (an illness)".
    const inBrackets = /^(.+?)\s*\(([^()]+)\)\s*\.?$/.exec(name), joined = /^([^,]{1,60}?)(?:,\s+|\s+[-–—]\s+|\s+is\s+)(.+)$/.exec(name);
    if (inBrackets) { name = inBrackets[1]; const ties = tiesOf(inBrackets[2]); if (ties.length) fields.ties.push(...ties); else if (GONE.test(inBrackets[2]) && op !== 'died') fields.dead = true; else if (/^[A-Za-z][A-Za-z ]{1,24}:\s/.test(inBrackets[2])) parts.push(inBrackets[2]); else fields.why = inBrackets[2]; }
    else if (joined && tiesOf(joined[2]).length) { name = joined[1]; fields.ties.push(...tiesOf(joined[2])); }
    for (const part of parts) {
      if (!part || PLACEHOLDER.test(part)) continue;
      // "Belongs to Subaru" is a pet's tie, "6 years old" an age, and a bare word on a pet what it is.
      if (fields.kind === 'pet' && /^(?:belongs to|owned by|property of) /i.test(part)) { fields.ties.push({ ...roleOf('pet'), ...anchorsOf(part.replace(/^\S+ \S+ /, '')) }); continue; }
      if (fields.kind === 'pet' && !part.includes(':') && part.split(' ').length < 4 && !tiesOf(part).some(tie => tie.to.length) && !/\s(?:of|to)\s/i.test(part) && roleOf(part.split(' ').at(-1))?.type === 'pet' && !/^pet$/i.test(part)) { fields.profile.push(['Species', part]); continue; }
      if (verb === 'adopted' && /^by \S/i.test(part)) { fields.ties.push({ ...roleOf('adopted child'), ...anchorsOf(part.slice(3)) }); continue; }
      if (/^(?:dead|deceased|late|passed away|no longer alive)$/i.test(part)) { fields.dead = true; continue; }
      if (/^learn(?:ed|t)$/.test(verb) && !part.includes(':')) { fields.profile.push(['Skills', `+ ${part.replace(/^(?:how )?to /i, '')}`]); continue; }
      const gone = op === 'changed' && /^(?:has |was |is )?(?:died|passed away|killed|dead)\b[\s,]*(?:(?:of|from|in|by)\s+)?(.*)$/i.exec(part);
      if (gone) { fields.dead = true; fields.why ||= clip(gone[1], FAMILY_TRACKING_LIMITS.why); continue; }
      if (op === 'changed' && /^(?:status|state|condition|life|alive)\s*:\s*(?:alive|living|yes|survived|lives|returned)\b/i.test(part)) { verdict = 'alive'; continue; }
      if (op === 'changed' && /^(?:\d+|[a-z]+(?:-[a-z]+)?) years? old$/i.test(part)) { fields.profile.push(['Age', part]); continue; }
      const pair = /^([^:]{1,60}):\s*(.*)$/.exec(part), key = pair ? labelOf(pair[1]) : '', value = squash(pair ? pair[2] : part);
      if (!value || PLACEHOLDER.test(value) || (key !== 'why' && NO_VALUE.test(value))) continue;
      if (key === 'tie' || !pair) {
        const ties = tiesOf(value);
        if (ties.length) fields.ties.push(...ties);
        else if (!pair && !fields.kind && kindOf(value) && value.split(' ').length < 4) fields.kind = kindOf(value);
        else if (/\s(?:of|to)\s/i.test(value) && !loose) loose = value;
        else if (!pair && !fields.why) fields.why = clip(value, FAMILY_TRACKING_LIMITS.why);
        continue;
      }
      if (GONE.test(key === 'kind' ? value : /^(?:condition|state|life|alive)$/i.test(pair[1]) ? value : '') || (/^(?:deceased|dead|died|passed away)$/i.test(pair[1]) && !/^(?:no|not|false|alive)\b/i.test(value))) { fields.dead = true; continue; }
      if (key === 'kind' && ['changed', 'family'].includes(op) && PARTED.test(value)) { const ties = tiesOf(value); if (ties.length) fields.ties.push(...ties); else verdict = 'ended'; continue; }
      if (key === 'kind') { const kind = kindOf(value), ties = kind ? [] : tiesOf(value); if (kind) fields.kind = kind; else fields.ties.push(...ties); }
      else if (key === 'name') fields.newName = cleanName(value);
      else if (key) fields[key] ||= clip(value, FAMILY_TRACKING_LIMITS.why);
      else if (roleOf(pair[1])) { const tie = theirRole(pair[1], value); if (tie) fields.ties.push(tie); }
      else if (fields.profile.length < 24) { const now = nowSaid(value), was = now === value ? '' : wasSaid(value); fields.profile.push([squash(pair[1]).replace(/^(?:current)\s+/i, '').slice(0, 70), clip(now, FAMILY_TRACKING_LIMITS.value), ...(was ? [clip(was, FAMILY_TRACKING_LIMITS.value)] : [])]); }
    }
    // "Patrasche | Ground dragon of Subaru": a pet of any species.
    if (loose && !fields.ties.length) {
      const pet = fields.kind === 'pet' && /^(?:an?\s+|the\s+)?(.+?) (?:of|to) (.+)$/i.exec(loose);
      if (pet) { fields.ties.push({ ...roleOf('pet'), pet: pet[1].slice(0, 60), ...anchorsOf(pet[2]) }); } else fields.why ||= clip(loose, FAMILY_TRACKING_LIMITS.why);
    }
    // "6 - her birthday": the reason stands behind the age.
    for (const pair of fields.profile) { const cut = /^age$/i.test(pair[0]) && /^([^-–—(]{1,24}?)\s+[-–—]\s+(.+)$/.exec(pair[1]); if (cut) { pair[1] = cut[1]; fields.why ||= cut[2]; } }
    name = cleanName(name.replace(/^the\s+(?=\p{Ll})/u, ''));
    // Someone without a name goes by the tie; "None | Father of Subaru" is nobody.
    if (isNobody(name)) {
      const tie = /^(?:none|no|nobody|n\/?a|-+)/i.test(name) ? null : fields.ties.find(item => item.type !== 'pet');
      if (!tie) { dropped.count++; continue; }
      name = tie.to[0] ? `${tie.to[0]}'s ${tie.label.toLowerCase()}` : tie.label;
    }
    if (op === 'changed' && fields.dead) verdict = 'died';
    if (verdict === 'died' && isUnsure(fields.why)) { dropped.count++; continue; }
    if (PLACEHOLDER_NAME.test(name)) continue;
    if (!/\p{L}/u.test(name) || name.length > FAMILY_TRACKING_LIMITS.name) { dropped.count++; continue; }
    // Nothing in it that a family tree keeps.
    if (op === 'changed' && verdict === op && !fields.profile.length && !fields.ties.length && !fields.newName && !fields.kind && !fields.last && !fields.closest) { dropped.count++; continue; }
    let people = namesOf(name);
    // "Rem & Subaru" have parted from each other, not each from everybody.
    if (op === 'ended' && people.length === 2 && !fields.ties.length) { other = people[1]; people = people.slice(0, 1); }
    const wedding = /^(?:married|wed|engaged|betrothed)$/.test(verb) && !fields.ties.length && { ...roleOf(/engaged|betrothed/.test(verb) ? 'betrothed' : 'spouse'), to: people.slice(1, 2), maybe: [] };
    if (wedding) { ops.push({ op, name: people[0], verb, ...fields, ties: [wedding] }); continue; }
    // "Twins of Subaru and Rem" are their children.
    const ties = fields.ties.slice(0, FAMILY_TRACKING_LIMITS.ties).map(tie => tie.twin && tie.type === 'sibling' && (op === 'born' || (people.length > 1 && (tie.role === 'sibling' || tie.to.length > 1))) ? { ...roleOf('child'), to: tie.to, maybe: tie.maybe } : tie);
    if (verb === 'adopted') { if (!ties.length) ties.push({ ...roleOf('adopted child'), to: [], maybe: [] }); ties.forEach((tie, n) => { if (tie.type === 'parent' && !tie.up && !tie.adopted) ties[n] = { ...roleOf(`adopted ${tie.label}`), to: tie.to, maybe: tie.maybe }; }); }
    for (const one of people) ops.push({ op: verdict, name: one, verb, ...fields, ties, ...(other ? { other } : {}) });
  }
  return { ops, none };
}
export function parseFamilyReply(text) {
  const located = locateHiddenBlocks(text);
  const found = located?.found.filter(item => item.name === 'Family_Update');
  const blocks = namedBlocks(text);
  for (const block of found ?? []) {
    const dropped = { count: 0 }, { ops, none } = familyOps(block.body, dropped);
    if (ops.length || dropped.count || none) blocks.push({ ops: ops.slice(0, FAMILY_TRACKING_LIMITS.ops), dropped: dropped.count, raw: located.source.slice(block.start, block.end) });
  }
  return blocks.length ? { blocks, ops: blocks.flatMap(block => block.ops), dropped: blocks.reduce((sum, block) => sum + block.dropped, 0) } : null;
}
// One entry for each block of a reply. Only what the story said and when it was sent.
export function familyReplyEntries(message, parsed, index) {
  const seen = new Map(), sent = stamp(message?.send_date);
  return (parsed?.blocks || []).map(block => {
    const n = seen.get(block.raw) || 0;
    seen.set(block.raw, n + 1);
    return { key: replyKey('f', message, n ? `${block.raw}#${n}` : block.raw), index, sent, ops: block.ops, dropped: block.dropped };
  });
}

// ------------------------------------------------------------- projection --
// Your own removals, so the story does not bring the same person or tie back.
// A person is remembered by name, someone unnamed by the tie, a tie by its two people.
export function removedPerson(name) { const role = describedAs(name); return `person:${role ? `${role.label.toLowerCase()} of ${fold(role.to[0]) || 'you'}` : fold(name)}`.slice(0, 240); }
export const removedTie = (first, second) => `tie:${[first, second].sort().join('|')}`.slice(0, 240);
export function withRemoved(bot, marks) {
  const removed = [...new Set([...list(bot.removed), ...marks])].slice(-FAMILY_LIMITS.removed);
  return { ...bot, removed };
}
// Whether a removal covers this name: the same one, a shorter form of it, or the
// full name of somebody taken out under a first name.
export function isRemoved(mark, name, players = []) {
  if (!mark.startsWith('person:')) return false;
  if (mark === removedPerson(name)) return true;
  const gone = mark.slice(7);
  if (describedAs(name) || / of /.test(gone)) return false;
  const { how, weak, marked } = compareNames(name, gone), said = nameParts(name).core, first = nameParts(gone);
  if (!how || weak || marked) return false;
  return how !== 'longer' || (!first.titled && first.core.length === 1 && (said[0] === first.core[0] || (said.at(-1) === first.core[0] && players.some(player => nameParts(player).core[0] === said[0]))));
}
// Someone or a tie you add yourself is welcome again.
// The player says that two members are one person. The older entry stays, and "You" always does. name: the
// one to show from now on, names: what both were called. Of two ties to the same person the older entry's stands.
export function joinMembers(bot, one, two, name, names = []) {
  const found = bot.members.filter(item => [one, two].includes(item.id));
  if (!found.length || one === two) return bot;
  const kept = found.find(item => item.kind === 'user') ?? found[0], other = found.find(item => item !== kept), known = kept.id;
  // Yours from now on: the story no longer takes the entry back.
  const member = { ...kept, name: clip(name, FAMILY_TRACKING_LIMITS.name) }, link = kept.sourceKey || other?.sourceKey;
  delete member.story; delete member.sourceKey;
  const moved = id => id === other?.id ? known : id;
  if (other) {
    if (kept.kind !== 'user') {
      member.profile = { ...other.profile, ...Object.fromEntries(Object.entries(kept.profile ?? {}).filter(([, value]) => value)) };
      // A character with a card keeps no profile here; one that has a profile already keeps that.
      member.kind = kept.kind === other.kind ? kept.kind : Object.keys(member.profile).length ? 'custom' : 'existing';
      if (!kept.deceased && other.deceased) Object.assign(member, { deceased: true, deceasedNote: other.deceasedNote ?? '' }, other.deceasedAt ? { deceasedAt: other.deceasedAt } : null, other.lastWords ? { lastWords: other.lastWords } : null);
      if (!kept.closest && other.closest && other.closest !== kept.id) Object.assign(member, { closest: other.closest }, other.closestWhy ? { closestWhy: other.closestWhy } : null);
      if (member.closest === other.id) { delete member.closest; delete member.closestWhy; }
      delete member.guess;
    }
    member.sourceRef = kept.sourceRef || other.sourceRef || '';
    member.portrait = kept.portrait || other.portrait || '';
  }
  if (link && member.kind === 'existing') member.sourceKey = link;
  const next = { ...bot, members: bot.members.flatMap(item => item === kept ? [withAlso(member, [...found.flatMap(goesBy), ...names], FAMILY_TRACKING_LIMITS.name)] : item === other ? [] : [other && item.closest === other.id ? { ...item, closest: known } : item]) };
  if (!other) return next;
  const FAMILY = ['parent', 'sibling', 'partner'], close = item => FAMILY.includes(item.type), samePair = (a, b) => [a.from, a.to].sort().join('|') === [b.from, b.to].sort().join('|');
  const theirs = item => item.from === other.id || item.to === other.id;
  next.relations = bot.relations.filter(item => !theirs(item));
  for (const item of bot.relations.filter(theirs)) {
    const tie = { ...item, from: moved(item.from), to: moved(item.to) }, there = next.relations.filter(one => samePair(one, tie));
    if (tie.from === tie.to || there.some(one => one.type === tie.type || close(one) && (close(tie) || tie.type === 'kin'))) continue;
    if (['parent', 'guardian'].includes(tie.type) && hasFamilyLoop(tie.from, tie.to, next.relations, tie.type)) continue;
    // A closer tie takes the place of "relative".
    if (close(tie)) next.relations = next.relations.filter(one => !(one.type === 'kin' && samePair(one, tie)));
    next.relations.push(tie);
  }
  next.history = bot.history.map(item => ({ ...item, memberId: moved(item.memberId) }));
  // A tie the player took out stays out, unless the other entry had it.
  const marks = list(bot.removed).map(mark => mark.startsWith('tie:') ? removedTie(...mark.slice(4).split('|').map(moved)) : mark).filter(mark => !next.relations.some(item => removedTie(item.from, item.to) === mark));
  if (marks.length) next.removed = [...new Set(marks)]; else delete next.removed;
  return next;
}
export function withoutRemoved(bot, { person = '', tie = '' }) {
  const removed = list(bot.removed).filter(mark => mark !== tie && !(person && isRemoved(mark, person))), { removed: gone, ...rest } = bot;
  return removed.length ? { ...rest, removed } : rest;
}
// Whether a new name still says the old one, so the old one leads to the same person.
export const saysName = (after, before) => { const { how, marked } = compareNames(after, before); return !marked && ['same', 'longer'].includes(how); };
const FEMALE = /(?:\b|step|grand|god|half-)(?:mother|daughter|sister|wife|aunt|niece|fiancée|girlfriend)(?![a-zé])/i, MALE = /(?:\b|step|grand|god|half-)(?:father|son|brother|husband|uncle|nephew|fiancé|boyfriend)(?![a-zé])/i;
const sexIn = label => GENERIC.has(label) || FEMALE.test(label) === MALE.test(label) ? '' : FEMALE.test(label) ? 'f' : 'm';
function sexOf(bot, id) {
  const said = new Set(bot.relations.filter(item => item.from === id || item.to === id).map(item => sexIn(item.from === id ? item.fromLabel : item.toLabel)).filter(Boolean));
  return said.size === 1 ? [...said][0] : '';
}
// What a role comes down to: a mother and a father are both a parent.
const baseOf = role => role.replace(/mother|father/, 'parent').replace(/daughter|son(?=$|-)/, 'child').replace(/sister|brother/, 'sibling').replace(/^(?:wife|husband|consort)$/, 'spouse').replace(/^fiancée?$/, 'betrothed').replace(/^(?:girlfriend|boyfriend|lover)$/, 'partner').replace(/uncle/, 'aunt').replace(/nephew/, 'niece');
const roleIn = label => roleOf(label.replace(/ or (?:uncle|nephew)$/i, ''));
const ageIn = label => /\b(?:older|elder|eldest|oldest|big)\b/i.test(label) ? 'old' : /\b(?:younger|youngest|little)\b/i.test(label) ? 'young' : '';
const greatsIn = label => (label.match(/great-/gi) || []).length;
const apart = (a, b) => !!a && !!b && a !== b;
// Whether a role in the tree and a reported one can be the same place in the family. `strict` also tells adoptive and half relatives apart.
function samePlace(label, tie, strict) {
  const known = roleIn(label);
  if (!known) return fold(label) === fold(tie.label);
  if (known.type !== tie.type || known.up !== tie.up || known.step !== tie.step || known.foster !== tie.foster || greatsIn(label) !== greatsIn(tie.label) || apart(ageIn(label), ageIn(tie.label)) || apart(sexIn(label), sexIn(tie.label))) return false;
  if (strict && (known.adopted !== tie.adopted || known.half !== tie.half || known.former !== tie.former)) return false;
  const mine = baseOf(known.role), theirs = baseOf(tie.role);
  return mine === theirs || (tie.type === 'partner' && (!strict || mine === 'partner' || theirs === 'partner'));
}
// How the other person of a tie is called, from what is known about them.
const GENDERED = { Parent: ['Mother', 'Father'], Child: ['Daughter', 'Son'], Sibling: ['Sister', 'Brother'], Spouse: ['Wife', 'Husband'], Betrothed: ['Fiancée', 'Fiancé'], Grandparent: ['Grandmother', 'Grandfather'], Grandchild: ['Granddaughter', 'Grandson'],
  Godparent: ['Godmother', 'Godfather'], Godchild: ['Goddaughter', 'Godson'], Stepparent: ['Stepmother', 'Stepfather'], Stepchild: ['Stepdaughter', 'Stepson'], 'Half-sibling': ['Half-sister', 'Half-brother'], Stepsibling: ['Stepsister', 'Stepbrother'],
  'Adoptive parent': ['Adoptive mother', 'Adoptive father'], 'Adopted child': ['Adopted daughter', 'Adopted son'], 'Foster parent': ['Foster mother', 'Foster father'], 'Foster child': ['Foster daughter', 'Foster son'], 'Former spouse': ['Former wife', 'Former husband'], 'Divorced spouse': ['Divorced wife', 'Divorced husband'], 'Former betrothed': ['Former fiancée', 'Former fiancé'],
  'Parent-in-law': ['Mother-in-law', 'Father-in-law'], 'Child-in-law': ['Daughter-in-law', 'Son-in-law'], 'Sibling-in-law': ['Sister-in-law', 'Brother-in-law'], 'Aunt or uncle': ['Aunt', 'Uncle'], 'Niece or nephew': ['Niece', 'Nephew'] };
const GENERIC = new Set([...Object.keys(GENDERED), 'Partner', 'Relative', 'Guardian', 'Ward']);
function otherLabel(tie) {
  const role = tie.role, former = text => tie.former ? upper(pastLabel(text)) : text;
  if (tie.type === 'parent') return tie.up ? tie.step ? 'Stepchild' : tie.adopted ? 'Adopted child' : 'Child' : tie.step ? 'Stepparent' : tie.adopted ? 'Adoptive parent' : 'Parent';
  if (tie.type === 'guardian') return /^god/.test(role) || /god/i.test(tie.label) ? tie.up ? 'Godchild' : 'Godparent' : tie.foster ? tie.up ? 'Foster child' : 'Foster parent' : tie.up ? 'Ward' : 'Guardian';
  if (tie.type === 'sibling') return tie.half ? 'Half-sibling' : tie.step ? 'Stepsibling' : /twin/i.test(tie.label) ? 'Twin' : 'Sibling';
  if (tie.type === 'partner') return former(['wife', 'husband', 'spouse'].includes(role) ? 'Spouse' : ['fiancée', 'fiancé', 'betrothed'].includes(role) ? 'Betrothed' : role === 'lover' ? 'Lover' : 'Partner');
  if (tie.type === 'pet') return 'Caretaker';
  const greats = 'Great-'.repeat((tie.label.match(/great-/gi) || []).length), with_ = text => greats ? greats.replace(/(?!^)G/g, 'g') + text.toLowerCase() : text;
  if (/in-law/.test(role)) return /mother|father|parent/.test(role) ? 'Child-in-law' : /daughter|son|child/.test(role) ? 'Parent-in-law' : 'Sibling-in-law';
  if (/^grand(?:mother|father|parent)/.test(role)) return with_('Grandchild');
  if (/^grand(?:daughter|son|child)/.test(role)) return with_('Grandparent');
  if (/aunt|uncle/.test(role)) return with_('Niece or nephew');
  if (/niece|nephew/.test(role)) return with_('Aunt or uncle');
  return { cousin: 'Cousin', ancestor: 'Descendant', descendant: 'Ancestor' }[role] || 'Relative';
}
// The two roles of a relative you add by hand, such as a grandmother.
export function relativeTie(role) { const tie = roleOf(role); return tie?.type === 'kin' ? { mine: tie.label, theirs: otherLabel(tie) } : null; }
// Fills in "Mother" for "Parent" once a daughter is known to be one, on ties the story made.
function refineLabels(bot) {
  for (const relation of bot.relations) if (relation.story) for (const [side, label] of [['from', 'fromLabel'], ['to', 'toLabel']]) {
    const pair = GENDERED[relation[label]], sex = pair && sexOf(bot, relation[side]);
    if (sex) relation[label] = pair[sex === 'f' ? 0 : 1];
  }
}
const PROFILE_NAMES = [['age', /^(?:age|life stage|age \/ life stage|birthday|years)$/], ['species', /^(?:species|race|heritage|breed|species \/ heritage)$/], ['height', /^(?:height|size)$/], ['build', /^(?:build|body|body type|figure|stature|physique)$/],
  ['physique', /^(?:(?:other )?physical (?:traits?|changes?)|physicals?)$/], ['hair', /^(?:hair|hair ?colou?r|hair ?style)$/], ['eyes', /^(?:eyes?|eye ?colou?r)$/], ['appearance', /^(?:appearance|(?:other )?looks?|description|features)$/],
  ['clothing', /^(?:clothing|clothes|outfits?|usual outfits?|attire|dress|wears)$/], ['occupation', /^(?:occupation|job|work|profession|trade|studies|rank)$/], ['background', /^(?:background|biography|bio|origin|history|past)$/], ['personality', /^(?:personality|nature|character|temperament|traits?)$/],
  ['skills', /^(?:skills?|(?:new )?skill|abilities|ability|milestones?|learned|learnt|talents?|training)$/], ['voice', /^(?:voice|mannerisms?|speech|manner)$/], ['interests', /^(?:interests?|likes|hobbies)$/], ['scent', /^(?:scent|smell)$/], ['needs', /^(?:needs?|care|health)$/]];
// Details with a name of their own inside a longer one. A mark joins the marks there are; the others say how it is now.
const DETAILS = [['appearance', /^(?:tattoo|scar|piercing|burn|birthmark)s?$/, true], ['appearance', /^(?:skin|face|ears|nose|horns?|tail|wings?|beard|freckles|teeth|makeup)$/, false], ['physique', /^(?:weight|strength|stamina|fitness|muscles|endurance|speed)$/, false]];
const usualName = said => squash(said).toLowerCase().replace(/^new\s+/, '');
// The field of a card for what a line calls it: by its label, or a usual word for a standard field.
function fieldFor(fields, said) {
  const text = fold(said), exact = fields.find(item => fold(item.label) === text || fold(item.id) === text) || fields.find(item => item.label.split('/').some(part => fold(part) === text));
  if (exact) return exact.id;
  const usual = PROFILE_NAMES.find(([, pattern]) => pattern.test(usualName(said)))?.[0];
  return usual && fields.some(item => item.id === usual) ? usual : '';
}
const PET_FIELDS = new Set(['age', 'species', 'appearance', 'personality', 'needs']);
// What is only written down when it is told for the first time; anything else new is a change.
// Told for the first time these are only written down, unless the words themselves say that something changed.
const GREW = /\b(?:stronger|broader|leaner|thinner|slimmer|heavier|fuller|taller|shorter|longer|darker|lighter|older|deeper|weaker|softer|harder|tougher|fitter|paler|more|less|now|new|newly|no longer|grew|grown|gained|lost|became|turned|cut|dyed)\b/i;
const NOTED = new Set(['age', 'species', 'height', 'build', 'hair', 'eyes', 'appearance', 'clothing', 'background', 'scent', 'voice']);
// Where a reported detail goes on somebody's card: the field, the name it keeps in there, and whether it only adds.
function placeOf(bot, member, said) {
  const pet = member.kind === 'pet', fields = fieldsOf(bot), id = fieldFor(fields, said), word = usualName(said);
  if (id && !(pet && !PET_FIELDS.has(id))) return { id, name: '', more: id === 'skills' && /^(?:new skill|skill|learned|learnt|training|talent|ability)$/.test(squash(said).toLowerCase()) };
  if (pet) return /^(?:hair|eyes|height|build)$/.test(id) || DETAILS.some(([, pattern]) => pattern.test(word)) ? { id: 'appearance', name: squash(said), more: false } : null;
  const named = DETAILS.find(([, pattern]) => pattern.test(word));
  return named ? { id: named[0], name: word, more: named[2] } : null;
}
const isProfileWord = said => PROFILE_NAMES.some(([, pattern]) => pattern.test(usualName(said))) || DETAILS.some(([, pattern]) => pattern.test(usualName(said)));
const sameValue = (a, b) => { const plain = text => fold(text).replace(/\b(?:years?|yrs?|old|of age|about|around)\b/g, ' ').replace(/\s+/g, ' ').trim(); return fold(a) === fold(b) || (/\d/.test(a) && plain(a) === plain(b)); };
const hash = text => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0; return h.toString(36); };
function freeId(prefix, seed, taken) { const base = `${prefix}_${hash(seed)}`; let id = base; for (let n = 2; taken.has(id); n++) id = `${base}_${n}`; return id; }
const isoOf = value => { const at = Date.parse(value); return Number.isFinite(at) ? new Date(at).toISOString() : new Date(0).toISOString(); };

// The families of a chat with the replies' reports on top. They go to the open
// family; a chat without one gets its own as soon as the page or a report needs it.
export function projectFamily(stored, activeId, replies, { absorbed = [], user = '', aliases = [], timeAt = null, native = true } = {}) {
  const bots = normalizeFamilyBots(list(stored)), all = list(replies), skip = takenIn(absorbed, all);
  let bot = bots.find(item => item.id === activeId) || bots[0] || null;
  if (!bot && native) { bot = createFamilyBot('Your family', STORY_FAMILY); bots.push(bot); }
  const view = { bots, active: bot, seen: all.some(reply => !(list(reply?.ops).length && reply.ops.every(op => op?.op === 'named'))) || list(absorbed).length > 0, dropped: 0, lastUpdate: null, skipped: [] };
  if (!bot) return view;
  const players = [...new Set([user, ...list(aliases)].filter(name => typeof name === 'string' && name.trim()))].slice(0, 9);
  const person = id => bot.members.find(item => item.id === id), root = bot.rootId, others = () => bot.members.filter(item => item.id !== root);
  const skipped = (what, at, name) => { if (view.skipped.length < 40) view.skipped.push({ what, at, name }); };
  // Names around the current reply: everyone it names, whom it brings in, and
  // who of them is somebody next to the player rather than the player.
  let around = [], coming = new Set(), relatives = new Set();
  const everyName = () => [...others().map(item => item.name), ...around];
  // Names the persona had before count too, unless somebody of the family carries them.
  const isPlayer = name => isPlayerName(name, [user]);
  const personRemoved = name => list(bot.removed).some(mark => isRemoved(mark, name, players));
  // A part of the persona's name, or a fuller form of it. Relatives share the
  // family name, so "Mrs. Natsuki" is not the player, and neither is "Lord Stark".
  function meansPlayer(name) {
    if (isPlayer(name)) return true;
    if (relatives.has(fold(name)) || describedAs(name)) return false;
    const said = nameParts(name);
    return players.some(player => {
      const { how, marked } = compareNames(name, player), mine = nameParts(player).core;
      if (!how || marked) return false;
      if (how === 'longer') return !personRemoved(name) && !(mine.length === 1 && isHouseName(mine[0], [...everyName(), name]));
      return !(said.titled && said.core.length === 1 && mine.length > 1) || (!said.surnamed && said.core[0] === mine[0]);
    });
  }
  // People whose name fits a said one in part. A title rules out the other sex, and a junior is not their father.
  const nearTo = name => {
    const said = nameParts(name), house = said.core.length === 1 && isHouseName(said.core[0], [...everyName(), ...players]);
    return others().map(item => { const own = goesBy(item).filter(one => !describedAs(one)).map(one => compareNames(name, one)); return { item, ...own.find(hit => hit.how === 'same') ?? own.find(hit => hit.how) }; }).filter(hit => hit.how && !(hit.marked && hit.how === 'longer') && !apart(said.sex, sexOf(bot, hit.item.id))).map(hit => ({ ...hit, weak: hit.weak || (house && hit.how !== 'same') }));
  };
  // Whoever goes by exactly this name, first by the one shown and then by another one of a joined entry.
  const entitled = name => others().find(item => fold(item.name) === fold(name)) ?? bot.members.find(item => isAlso(item, name));
  // Who a name means: null when nobody, false when it could be several.
  function find(name) {
    if (isPlayer(name)) return person(root);
    const said = fold(name), exact = entitled(name);
    if (exact) return exact;
    const role = describedAs(name);
    if (role) {
      if (coming.has(said) && !role.to.length) return null;
      const to = role.to.length ? find(role.to[0]) : person(root), held = !to ? [] : [true, false].map(strict => holders(role, to.id, strict)).find(found => found.length) || [];
      return held.length === 1 ? held[0] : held.length ? false : null;
    }
    if (meansPlayer(name)) return person(root);
    const near = nearTo(name), same = near.filter(hit => hit.how === 'same'), found = same.length ? same : near;
    return found.length === 1 ? found[0].item : found.length ? false : null;
  }
  // Everyone who has this place next to someone: "Subaru's older sister".
  const holders = (tie, toId, strict) => bot.relations.filter(item => (item.from === toId || item.to === toId) && samePlace(item.from === toId ? item.toLabel : item.fromLabel, tie, strict)).map(item => person(item.from === toId ? item.to : item.from)).filter(item => item && !apart(sexIn(tie.label), sexOf(bot, item.id)));
  // How many generations below the first person the second stands, or null when nothing connects them.
  function generations(from, to) {
    const depth = new Map([[from, 0]]), queue = [from];
    for (const id of queue) for (const item of bot.relations) {
      if ((item.from !== id && item.to !== id) || !['parent', 'sibling', 'partner', 'kin'].includes(item.type) || (item.type === 'kin' && /relative/i.test(item.fromLabel + item.toLabel))) continue;
      const next = item.from === id ? item.to : item.from, down = item.type === 'parent' ? 1 : item.type === 'kin' ? kinOffset(item) : 0;
      if (!depth.has(next)) { depth.set(next, depth.get(id) + (item.from === id ? down : -down)); queue.push(next); }
    }
    return depth.get(to) ?? null;
  }
  const stepOf = tie => tie.type === 'parent' ? tie.up ? -1 : 1 : tie.type === 'kin' ? /relative/.test(tie.role) ? null : kinStep(tie.label) : ['sibling', 'partner'].includes(tie.type) ? 0 : null;
  const anchorsIn = tie => tie.to.length ? tie.to.map(name => find(name)).filter(Boolean) : [person(root)];
  // Whether a person with a similar name is the one a report describes: the same
  // place in the family says yes; another place, sex or generation says no.
  function judge({ item, weak }, ties) {
    let verdict = weak ? 'doubt' : 'likely';
    for (const tie of ties) {
      if (apart(sexIn(tie.label), sexOf(bot, item.id))) return 'no';
      for (const anchor of anchorsIn(tie)) {
        if (anchor.id === item.id) return 'no';
        const known = bot.relations.filter(one => !['guardian', 'pet'].includes(one.type) && ((one.from === item.id && one.to === anchor.id) || (one.from === anchor.id && one.to === item.id))).map(one => one.from === item.id ? one.fromLabel : one.toLabel).filter(label => !/^relative$/i.test(label));
        if (known.length) { if (known.some(label => samePlace(label, tie, false))) verdict = 'sure'; else return 'no'; continue; }
        const apartBy = generations(anchor.id, item.id), step = stepOf(tie);
        if (apartBy === null || step === null) continue;
        if (apartBy !== step) return 'no';
        if (verdict === 'doubt' && tie.type !== 'kin') verdict = 'likely';
      }
    }
    return verdict;
  }
  // Whom a report with ties is about; null for somebody new.
  function subject(op) {
    const exact = entitled(op.name);
    if (isPlayer(op.name)) return person(root);
    if (exact) return exact;
    if (describedAs(op.name) && !nicknamed(op)) return find(op.name);
    if (meansPlayer(op.name)) return person(root);
    const judged = nearTo(op.name).map(hit => ({ item: hit.item, verdict: judge(hit, op.ties) }));
    for (const verdict of ['sure', 'likely']) { const found = judged.filter(hit => hit.verdict === verdict); if (found.length) return found.length === 1 ? found[0].item : false; }
    return judged.some(hit => hit.verdict === 'doubt') ? false : null;
  }
  const about = op => op.ties.length ? subject(op) : find(op.name);
  // "Nana | Sister of Subaru": a role word that is this person's name.
  const nicknamed = op => { const role = describedAs(op.name); return !!role && !role.to.length && !/\s/.test(op.name.trim()) && /^\p{Lu}/u.test(op.name) && op.ties.length > 0 && op.ties.every(tie => tie.type !== role.type || baseOf(tie.role) !== baseOf(role.role)) && /^(?:nana|ward|ma|pa|kid|gran|granny|papa|mama|baby)$/i.test(op.name.trim()); };
  const wasRemoved = mark => list(bot.removed).includes(mark);
  const between = (item, a, b) => (item.from === a && item.to === b) || (item.from === b && item.to === a);
  const linked = (a, b, types) => bot.relations.find(item => types.includes(item.type) && between(item, a, b));
  function reaches(a, b) {
    const seen = new Set([a]), queue = [a];
    for (const id of queue) for (const item of bot.relations) if (item.type !== 'kin' && item.type !== 'pet') { const next = item.from === id ? item.to : item.to === id ? item.from : ''; if (next === b) return true; if (next && !seen.has(next)) { seen.add(next); queue.push(next); } }
    return false;
  }
  function add(name, kind, reply) {
    if (bot.members.length >= FAMILY_LIMITS.members) { skipped('full', reply.index + 1, name); return null; }
    const member = { id: freeId('m', `${reply.key}|${fold(name)}`, new Set(bot.members.map(item => item.id))), name: clip(name, FAMILY_TRACKING_LIMITS.name), kind, sourceRef: '', portrait: '', profile: {}, story: true };
    bot.members.push(member);
    return member;
  }
  // Writes one tie between two people of the tree. True when something changed.
  function tieTogether(member, tie, other, reply) {
    const at = reply.index + 1;
    if (member.id === other.id) return false;
    // A pet belongs to a person, and has no other place in the family.
    if (tie.type === 'pet' ? member.kind !== 'pet' || other.kind === 'pet' : member.kind === 'pet' || other.kind === 'pet') { view.dropped++; return false; }
    if (wasRemoved(removedTie(member.id, other.id))) return false;
    const type = tie.type, memberFirst = type === 'pet' ? false : type === 'parent' || type === 'guardian' ? tie.up : true;
    const [from, to] = memberFirst ? [member.id, other.id] : [other.id, member.id], theirs = tie.theirs || otherLabel(tie), mine = tie.type === 'pet' ? 'Pet' : tie.label;
    const [fromLabel, toLabel] = memberFirst ? [mine, theirs] : [theirs, mine];
    const FAMILY = ['parent', 'sibling', 'partner'];
    const existing = linked(member.id, other.id, FAMILY.includes(type) ? FAMILY : [type]);
    if (existing) {
      if (existing.type !== type || (['parent', 'guardian'].includes(type) && existing.from !== from)) {
        // A marriage that is over leaves room for nothing else; two different ties for one pair are a mistake.
        skipped('conflict', at, `${member.name} and ${other.name}`); return false;
      }
      const same = existing.from === from, now = same ? [existing.fromLabel, existing.toLabel] : [existing.toLabel, existing.fromLabel], said = [fromLabel, toLabel];
      // A marriage, a broken engagement: both roles change. Otherwise only a role that says more replaces one the story wrote.
      const turned = isFormerTie(existing) !== tie.former || (type === 'partner' && stageOf(now.join(' ')) !== stageOf(said.join(' ')));
      // "Divorced from Subaru" about a wife makes her a divorced wife, and a new wedding makes her a wife again.
      const next = turned ? said.map((label, i) => tie.type !== 'partner' || !GENERIC.has(bareLabel(label)) ? label : tie.former && !isFormerTie(existing) ? upper(pastLabel(now[i])) : !tie.former && isFormerTie(existing) && stageOf(bareLabel(now[i])) === stageOf(label) ? upper(bareLabel(now[i])) : label) : existing.story ? now.map((before, i) => saysMore(said[i], before) ? said[i] : before) : now;
      if (next[0] === now[0] && next[1] === now[1]) return false;
      [existing.fromLabel, existing.toLabel] = same ? next : [next[1], next[0]];
      return true;
    }
    if (type === 'kin' && reaches(member.id, other.id)) return false;
    // A tie you wrote yourself stands alone; the story's own "relative" makes room for a closer one.
    if (!['guardian', 'pet'].includes(type) && bot.relations.some(item => !item.story && between(item, member.id, other.id) && item.type !== 'pet' && (item.type !== 'guardian' || type === 'parent'))) return false;
    if (FAMILY.includes(type)) bot.relations = bot.relations.filter(item => !(item.story && item.type === 'kin' && between(item, member.id, other.id)));
    if (bot.relations.length >= FAMILY_LIMITS.relations) { skipped('full', at, member.name); return false; }
    if (hasFamilyLoop(from, to, bot.relations, type)) { skipped('conflict', at, `${member.name} and ${other.name}`); return false; }
    bot.relations.push({ id: freeId('r', `${reply.key}|${type}|${from}|${to}`, new Set(bot.relations.map(item => item.id))), from, to, type, fromLabel: fromLabel.slice(0, 60), toLabel: toLabel.slice(0, 60), story: true });
    return true;
  }
  const saysMore = (after, before) => after !== before && !(GENERIC.has(after) && (!GENERIC.has(before) || after.length <= before.length)) && !fold(after).split(' ').every(word => fold(before).split(' ').includes(word));
  const bareLabel = label => upper(label.replace(/^(?:former|ex|divorced)[\s-]+/i, ''));
  const stageOf = label => /former|ex-|divorced/i.test(label) ? 'over' : /wife|husband|spouse|consort/i.test(label) ? 'wed' : /fianc|betrothed/i.test(label) ? 'engaged' : 'together';
  const when = index => { try { return typeof timeAt === 'function' ? clip(timeAt(index) || '', 120) : ''; } catch { return ''; } };
  function milestone(member, { type, summary, changes, said }, reply) {
    const mine = item => item.id.startsWith('g_');
    if (bot.history.length >= FAMILY_LIMITS.history) { const oldest = bot.history.findIndex(mine); if (oldest < 0) return; bot.history.splice(oldest, 1); }
    bot.history.push({ id: freeId('g', `${reply.key}|${member.id}|${type}|${JSON.stringify(changes)}`, new Set(bot.history.map(item => item.id))), memberId: member.id, type, storyDate: said || when(reply.index) || `Reply ${reply.index + 1}`, summary: clip(summary, 600), changes, createdAt: isoOf(reply.sent) });
  }
  // What a card says after the reported details: the fields that would change, each as it was and as it is now.
  // fresh: a person just met, whose details are written down rather than grown.
  function cardAfter(member, pairs, fresh = false) {
    const now = { ...member.profile }, was = {}, steps = [], pet = member.kind === 'pet', added = new Set();
    const put = (id, value) => { if (!(id in was)) was[id] = member.profile[id] ?? ''; now[id] = value.slice(0, 800); };
    const told = list(pairs).flatMap(pair => {
      const [said, value, before = ''] = pair, at = placeOf(bot, member, said);
      if (!at || typeof value !== 'string' || !value.trim()) return [];
      // "Blue hair, grey eyes" as one: each goes where the card has it.
      if (['appearance', 'build', 'physique'].includes(at.id) && !at.name && !pet && !fresh) {
        const { sizes, rest } = growthInLooks(value);
        if (sizes.length) return [...sizes.map(size => ({ at: size.weight ? { id: 'physique', name: 'weight' } : { id: 'height', name: '' }, value: size.value, before: '' })), ...(rest ? [{ at, value: rest, before }] : [])];
      }
      if (at.id === 'appearance' && !at.name && !pet) { const { hair, eyes, rest } = sortLooks(value); return [...(hair ? [{ at: { id: 'hair', name: '' }, value: hair, before: '' }] : []), ...(eyes ? [{ at: { id: 'eyes', name: '' }, value: eyes, before: '' }] : []), ...(rest ? [{ at, value: rest, before }] : [])]; }
      return [{ at, value, before }];
    });
    for (const { at, value, before } of told) {
      const { id, name, more } = at, had = now[id] ?? '';
      if (name) { const weight = name === 'weight', old = more ? '' : namedPiece(had, name), next = more ? (new RegExp(name.replace(/s$/, ''), 'i').test(value) ? value.replace(/^\+\s*/, '') : `${upper(name)}: ${value.replace(/^\+\s*/, '')}`) : weight ? resized(old, value, true) : value.replace(/^\+\s*/, '');
        if (next === null) { steps.push({ fieldId: id, before: '', after: `${upper(name)}: ${value}` }); continue; }
        if (more) added.add(id);
        put(id, more ? withMore(had, next) : withNamed(had, name, next)); continue; }
      if (id === 'height') { const next = resized(had, value); if (next === null) steps.push({ fieldId: id, before: '', after: value }); else put(id, next); continue; }
      if (id === 'age') { const more = /^\+\s*(\d{1,3})\b/.exec(value), old = /\d+/.exec(had); if (more && !old) continue;
        put(id, more ? had.replace(/\d+/, number => String(Number(number) + Number(more[1]))) : old && /^\d{1,3}$/.test(value) ? had.replace(/\d+/, value) : value); continue; }
      if (/^(?:hair|eyes)$/.test(id) && !had) { const old = takenFromLooks(now.appearance, id); if (old) { was[id] = old.value; if (!('appearance' in was)) was.appearance = null; now.appearance = old.looks; if (!now.appearance) delete now.appearance; } }
      const plus = /^\+\s*(?=\S)/.test(value), whole = ['species', 'build', 'hair', 'eyes', 'clothing', 'occupation', 'scent'].includes(id);
      if (plus || more) added.add(id);
      // A card that is full keeps what it says; the news still goes to the log.
      if (!fresh && !whole && had && isFull(had, value)) { steps.push({ fieldId: id, before: '', after: value.replace(/^\+\s*/, '').slice(0, 800) }); continue; }
      put(id, plus || more ? withMore(now[id] ?? '', value) : fresh ? [now[id], value].filter(Boolean).join('; ') : whole ? value : (id === 'background' && !before && broughtUpToDate(had, value)) || retold(had, value, before));
    }
    const changes = Object.keys(was).filter(id => was[id] !== null && !sameValue(was[id], now[id] ?? '')).map(id => ({ fieldId: id, before: was[id], after: now[id] ?? '' }));
    return { profile: now, changes, steps, added };
  }
  // Whom somebody likes most in the family. True when that changed.
  function likes(member, op) {
    const said = op.closest && anchorsOf(op.closest).to[0];
    if (!said || member.kind !== 'custom') return null;
    const other = NO_VALUE.test(said) || isNobody(said) ? null : find(calledNow(said));
    if (!other || other.id === member.id || other.id === member.closest) return null;
    const nameOf = id => id === root ? user || 'You' : person(id)?.name ?? '', before = nameOf(member.closest);
    member.closest = other.id; if (op.why && !op.profile.length) member.closestWhy = clip(op.why, 200); else delete member.closestWhy;
    return { fieldId: 'closest', before, after: nameOf(other.id) };
  }
  // The day, the cause and the last words of somebody who died.
  function buried(member, op, at = '') {
    let changed = false;
    const put = (key, value, most) => { if (value && !member[key]) { member[key] = clip(value, most); changed = true; } };
    if (!member.deceased) { member.deceased = true; member.deceasedNote = ''; changed = true; }
    put('deceasedAt', op.when || at, 120); put('deceasedNote', op.why, 200);
    if (member.kind === 'custom') put('lastWords', op.last.replace(/^["“”'‘’]+|["“”'‘’]+$/g, ''), 300);
    return changed;
  }
  // Adds or completes someone. Returns false when it has to wait for a line further down.
  function family(op, reply, last) {
    const at = reply.index + 1;
    let ties = op.ties, member = about(op);
    if (member === false) { if (last) skipped('unclear', at, op.name); return last; }
    const described = nicknamed(op) ? null : describedAs(op.name);
    if (!ties.length && described) ties = [described];
    if (!ties.length && op.kind === 'pet') ties = [{ ...roleOf('pet'), to: [] }];
    if (!ties.length && op.op === 'born') ties = [{ ...roleOf('child'), to: [] }];
    if (op.kind === 'pet') ties = ties.map(tie => tie.type === 'pet' ? tie : { ...roleOf('pet'), to: tie.to });
    if (!member && !ties.length) { view.dropped++; return true; }
    const isPet = member ? member.kind === 'pet' : ties.some(tie => tie.type === 'pet');
    // What stood behind a comma is a person only if somebody is known by that name.
    const targets = ties.map(tie => ({ tie, to: tie.to.length ? [...tie.to.map(name => ({ name, member: find(name) })), ...list(tie.maybe).map(name => ({ name, member: find(name), maybe: true })).filter(target => target.member || coming.has(fold(target.name)))] : [{ name: '', member: person(root) }] }));
    const known = targets.some(item => item.to.some(target => target.member));
    if (!member && !known) { if (last) { skipped('outside', at, op.name); } return last; }
    // Someone further down in this reply is waited for.
    if (!last && targets.some(item => item.to.some(target => target.member === null && coming.has(fold(target.name))))) return false;
    if (!member && personRemoved(op.name)) return true;
    let changed = false;
    if (!member) {
      // The one who had no name until now.
      const first = targets.find(item => item.to.some(target => target.member)), to = first.to.find(target => target.member).member;
      const nameless = !described && holders(first.tie, to.id, true).filter(item => describedAs(item.name) && !coming.has(fold(item.name)));
      // "Emilia Natsuki, wife of Subaru" is the Emilia he is with already.
      const spouse = first.tie.type === 'partner' && holders(first.tie, to.id, false).filter(item => !describedAs(item.name) && nameParts(item.name).core[0] === nameParts(op.name).core[0]);
      if (spouse && spouse.length === 1) member = spouse[0];
      else if (nameless && nameless.length === 1) { member = nameless[0]; member.name = clip(op.name, FAMILY_TRACKING_LIMITS.name); changed = true; }
      else {
        const kind = isPet ? 'pet' : op.kind && op.kind !== 'pet' ? op.kind : op.op === 'born' || op.profile.length ? 'custom' : 'existing';
        member = add(op.name, kind, reply);
        if (!member) return true;
        // Nobody said where they come from: details told later show that this story made them.
        if (kind === 'existing' && !op.kind) member.guess = true;
        changed = true;
      }
    } else if (madeHere(member, op)) changed = true;
    for (const { tie, to } of targets) for (const target of to) {
      let other = target.member === null ? find(target.name) : target.member;
      if (other === false) { skipped('unclear', at, target.name); continue; }
      if (!other) {
        // The other parent of a child joins with it; anyone else is outside the family.
        if (target.maybe || personRemoved(target.name) || describedAs(target.name) || !isNameLike(target.name) || /^(?:House|Clan|Family|Clans?|King|Queen|Duke|Lord|Lady)$/i.test(target.name)) continue;
        other = add(target.name, 'existing', reply);
        if (!other) continue;
        changed = true;
      }
      if (tieTogether(member, tie, other, reply)) changed = true;
    }
    if ((op.dead || ties.some(tie => tie.dead)) && member.id !== root && !member.deceased) { buried(member, op.dead ? op : { ...op, why: '' }); changed = true; }
    const petKind = ties.find(tie => tie.pet)?.pet;
    if (['custom', 'pet'].includes(member.kind)) {
      const told = [...op.profile];
      if (petKind && !told.some(([said]) => /^species$/i.test(said)) && fieldsOf(bot).some(item => item.id === 'species')) told.push(['Species', upper(petKind)]);
      if (op.op === 'born' && !told.some(([said]) => /^age$/i.test(said)) && !member.profile.age) told.push(['Age', 'Newborn']);
      // Someone known already keeps what is written; only empty places are filled.
      const { profile, changes } = cardAfter({ ...member, profile: {} }, told, true), news = changes.filter(({ fieldId }) => !member.profile[fieldId] && !(/^(?:hair|eyes)$/.test(fieldId) && takenFromLooks(member.profile.appearance, fieldId)));
      for (const { fieldId } of news) { member.profile[fieldId] = profile[fieldId]; changed = true; }
      if (likes(member, op)) changed = true;
      const age = news.find(({ fieldId }) => fieldId === 'age')?.after;
      if (age && (op.op === 'born' || ties.some(tie => tie.newborn) || /^(?:an? )?(?:newborn|just born|(?:\d+|an?|a few|one|two|few) (?:minutes?|hours?|days?)(?: old)?)\b/i.test(age)) && !bot.history.some(item => item.memberId === member.id)) milestone(member, { type: 'milestone', summary: op.why ? upper(op.why) : 'Born.', changes: [{ fieldId: 'age', before: '', after: age }], said: op.when }, reply);
    }
    if (op.op === 'family' && member.id !== root && member.story && !described && !describedAs(member.name) && fuller(op.name, member.name)) { member.name = clip(op.name, FAMILY_TRACKING_LIMITS.name); changed = true; }
    if (changed) view.lastUpdate = at;
    return true;
  }
  // Details or a word of the reply itself show that somebody the story brought in is no one from a card.
  function madeHere(member, op) {
    if (member.id === root || !member.story || member.kind !== 'existing') return false;
    if (op.kind === 'existing') { delete member.guess; return false; }
    if (op.kind !== 'custom' && !(member.guess && op.profile.length)) return false;
    member.kind = 'custom'; delete member.guess; return true;
  }
  const fuller = (after, before) => { const { how, marked } = compareNames(after, before); return how === 'longer' && !marked; };
  function change(op, reply) {
    const at = reply.index + 1, member = about(op);
    if (!member) {
      // "Changed: Subaru's father | Name: Kenichi" about a father nobody wrote down yet.
      const described = member === null && op.newName && !op.ties.length && describedAs(op.name);
      if ((op.ties.length || described) && member === null) return family({ ...op, op: 'family', ...(described ? { name: op.newName, ties: [described] } : {}) }, reply, true);
      skipped(member === false ? 'unclear' : 'unknown', at, op.name); return true;
    }
    let changed = false;
    if (op.name && op.ties.length) family({ ...op, op: 'family', name: member.id === root ? op.name : member.name, profile: [], why: '' }, reply, true);
    if (op.newName && member.id !== root && fold(op.newName) !== fold(member.name) && !isAlso(member, op.newName) && [null, member].includes(find(op.newName))) { member.name = clip(op.newName, FAMILY_TRACKING_LIMITS.name); changed = true; }
    if (madeHere(member, op)) changed = true;
    if (member.deceased) { if (buried(member, { ...op, when: '', why: '' })) changed = true; }
    else if (['custom', 'pet'].includes(member.kind)) {
      const { profile, changes: told, steps, added } = cardAfter(member, op.profile);
      // What someone wears today is no lasting change.
      const news = told.filter(({ fieldId, before }) => !(fieldId === 'clothing' && before && told.length === 1 && !op.why)), liked = likes(member, op);
      if (news.length) { member.profile = profile; changed = true; }
      if (liked) changed = true;
      const changes = [...news.filter(({ fieldId, before }) => before || op.why || added.has(fieldId) || !NOTED.has(fieldId) || GREW.test(profile[fieldId] ?? '')), ...steps, ...(liked ? [liked] : [])].filter((item, n, all) => all.findIndex(one => one.fieldId === item.fieldId) === n);
      if (changes.length) {
        const ids = changes.map(item => item.fieldId), type = ids.includes('age') ? 'age' : ids.some(id => ['appearance', 'height', 'build', 'physique', 'hair', 'eyes'].includes(id)) ? 'appearance' : ids.includes('personality') ? 'personality' : 'milestone';
        milestone(member, { type, summary: op.why ? upper(op.why) : noteOf(changes, type), changes, said: op.when }, reply);
      }
    }
    if (changed) view.lastUpdate = at;
    return true;
  }
  // The log's own words when a report gives no reason.
  function noteOf(changes, type) {
    const at = id => changes.find(item => item.fieldId === id), height = at('height') && sizeNote(at('height').before, at('height').after);
    if (type === 'age') return `Now ${at('age').after.charAt(0).toLowerCase()}${at('age').after.slice(1)}.`;
    if (height) return height;
    const one = changes.length === 1 && changes[0];
    return one && one.fieldId === 'closest' ? `Likes ${one.after} most now.` : one && !one.before ? `${changedLabel(bot, one.fieldId)}: ${one.after}` : UNSAID;
  }
  function ended(op, reply) {
    const at = reply.index + 1, member = about(op);
    if (!member) { skipped(member === false ? 'unclear' : 'unknown', at, op.name); return; }
    const other = op.other ? [find(calledNow(op.other))].filter(Boolean) : op.ties.flatMap(tie => tie.to.length ? tie.to.map(find) : [person(root)]).filter(Boolean), type = op.ties[0]?.type;
    if (op.other && !other.length) { skipped('unknown', at, op.other); return; }
    const mine = bot.relations.filter(item => (item.from === member.id || item.to === member.id) && (!other.length || other.some(one => item.from === one.id || item.to === one.id)) && (type ? item.type === type : ['partner', 'guardian', 'pet'].includes(item.type)) && !isFormerTie(item));
    // Blood does not end; a marriage, a ward and a pet can.
    let open = mine.filter(item => ['partner', 'guardian', 'pet'].includes(item.type) || /adopt|step|foster|in-law/i.test(`${item.fromLabel} ${item.toLabel}`));
    if (!type && open.some(item => item.type === 'partner')) open = open.filter(item => item.type === 'partner');
    if (open.length !== 1 && !(open.length && other.length)) { if (!mine.length) return; skipped('unclear', at, op.name); return; }
    const divorced = !/^(?:separated|broke off)$/.test(op.verb) && !/\b(?:separat|annul)/i.test(op.why);
    const before = open.map(item => item.from === member.id ? item.fromLabel : item.toLabel);
    for (const item of open) { const wed = item.type === 'partner' && stageOf(`${item.fromLabel} ${item.toLabel}`) === 'wed'; for (const end of ['fromLabel', 'toLabel']) item[end] = upper(pastLabel(item[end], divorced && wed)).slice(0, 60); }
    // When it ended stands nowhere else.
    if (member.kind === 'custom' && !member.deceased) for (const [n, item] of open.entries()) {
      const mine = item.from === member.id, otherId = mine ? item.to : item.from, of = ` of ${otherId === root ? user || 'You' : person(otherId)?.name ?? ''}`, now = mine ? item.fromLabel : item.toLabel;
      milestone(member, { type: 'milestone', summary: op.why ? upper(op.why) : UNSAID, changes: [{ fieldId: 'tie', before: before[n] + of, after: now + of }], said: op.when }, reply);
    }
    view.lastUpdate = at;
  }
  function passing(op, reply, dead) {
    const at = reply.index + 1, member = about(op);
    if (!member || member.id === root) { const described = !member && member !== false && describedAs(op.name); if (!member && dead && (op.ties.length || described)) { family({ ...op, op: 'family', dead: true, ties: op.ties.length ? op.ties : [described] }, reply, true); } else if (!member) skipped(member === false ? 'unclear' : 'unknown', at, op.name); return; }
    if (dead) {
      if (!buried(member, op, member.deceased ? '' : when(reply.index))) return;
    } else { if (!member.deceased) return; for (const key of ['deceased', 'deceasedAt', 'deceasedNote', 'lastWords']) delete member[key]; }
    view.lastUpdate = at;
  }
  function removed(op, reply) {
    const at = reply.index + 1, member = about(op);
    if (!member || member.id === root) return;
    // The story takes back only what it wrote itself; your own entries stay.
    const other = op.ties.flatMap(tie => tie.to.length ? tie.to.map(find) : [person(root)]).filter(Boolean), before = bot.relations.length + bot.members.length;
    bot.relations = bot.relations.filter(item => !(item.story && (item.from === member.id || item.to === member.id) && (!other.length || other.some(one => item.from === one.id || item.to === one.id))));
    if (member.story && !bot.relations.some(item => item.from === member.id || item.to === member.id)) { bot.members = bot.members.filter(item => item !== member); bot.history = bot.history.filter(item => item.memberId !== member.id); }
    if (bot.relations.length + bot.members.length !== before) view.lastUpdate = at;
  }
  const clean = raw => raw && typeof raw.op === 'string' && typeof raw.name === 'string' ? { op: raw.op, verb: raw.verb, name: raw.name, kind: typeof raw.kind === 'string' ? raw.kind : '', why: typeof raw.why === 'string' ? raw.why : '', when: typeof raw.when === 'string' ? raw.when : '', newName: typeof raw.newName === 'string' ? raw.newName : '', other: typeof raw.other === 'string' ? raw.other : '', last: typeof raw.last === 'string' ? raw.last : '', closest: typeof raw.closest === 'string' ? raw.closest : '', dead: raw.dead === true,
    ties: list(raw.ties).filter(tie => tie && typeof tie.type === 'string' && typeof tie.label === 'string' && typeof tie.role === 'string' && Array.isArray(tie.to) && [...tie.to, ...list(tie.maybe)].every(name => typeof name === 'string') && (tie.theirs === undefined || typeof tie.theirs === 'string')), profile: list(raw.profile).filter(pair => Array.isArray(pair) && [2, 3].includes(pair.length)) } : null;
  // Somebody of the family known by a description got a name.
  const book = nameBook(), old = oldNames(all, skip), calledNow = name => book.of(name);
  function callThem({ name, to }) {
    if (typeof name !== 'string' || typeof to !== 'string' || isPlayer(name) || isPlayer(to)) return;
    const bare = text => fold(text).replace(/^(?:the|an?) /, ''), member = others().find(item => bare(item.name) === bare(name)), said = clip(to, FAMILY_TRACKING_LIMITS.name);
    // One more name of a joined entry; the one the player chose stays.
    if (!member) { const joined = bot.members.find(item => isAlso(item, name)); if (joined && find(said) === null) joined.also = alsoOf([...joined.also, said], joined.name, FAMILY_TRACKING_LIMITS.name); return; }
    if (![null, member].includes(find(said))) return;
    member.name = said; book.add(name, said);
  }
  for (const reply of all) {
    if (!reply || skip.has(reply.key) || !Array.isArray(reply.ops) || !Number.isSafeInteger(reply.index) || reply.index < 0 || old(reply)) continue;
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) view.dropped += reply.dropped;
    // Someone may be named before the person they belong to: those lines wait until nobody else joins.
    book.open(reply.index);
    for (const op of reply.ops) if (op?.op === 'named') callThem(op);
    let waiting = reply.ops.filter(op => op?.op !== 'named').map(clean).filter(Boolean).map(op => ({ ...op, name: calledNow(op.name), ties: op.ties.map(tie => ({ ...tie, to: tie.to.map(calledNow) })) }));
    // "Everyone | Age: +1": a year passed for all whose age is told.
    waiting = waiting.flatMap(op => op.op === 'changed' && /^(?:every(?:one|body)|all(?: of them)?|(?:the )?(?:whole |entire )?family)$/i.test(op.name) && op.profile.length && op.profile.every(([said, value]) => /^age$/i.test(said) && /^\+\s*\d/.test(value))
      ? others().filter(item => !item.deceased && /\d/.test(item.profile.age || '')).map(item => ({ ...op, name: item.name })) : [op]);
    const bringing = waiting.filter(op => ['family', 'born'].includes(op.op));
    around = waiting.flatMap(op => [op.name, ...op.ties.flatMap(tie => [...tie.to, ...list(tie.maybe)])]);
    coming = new Set(bringing.map(op => fold(op.name))); relatives = new Set();
    // Whoever is a relative of the player is not the player, however alike the names are.
    relatives = new Set(bringing.filter(op => !isPlayer(op.name) && op.ties.some(tie => !tie.to.length || tie.to.some(meansPlayer))).map(op => fold(op.name)));
    for (let before = Infinity; waiting.length < before;) { before = waiting.length; waiting = waiting.filter(op => !['family', 'born'].includes(op.op) || !family(op, reply, false)); }
    for (const op of waiting) {
      if (op.op === 'changed') change(op, reply);
      else if (op.op === 'ended') ended(op, reply);
      else if (op.op === 'died' || op.op === 'alive') passing(op, reply, op.op === 'died');
      else if (op.op === 'removed') removed(op, reply);
      else family(op, reply, true);
    }
  }
  refineLabels(bot);
  return view;
}

// ----------------------------------------------------------------- prompt --
const lower = text => text.charAt(0).toLocaleLowerCase() + text.slice(1);
const stripped = text => squash(text).replace(/[.;\s]+$/, '');
// Everyone but the player, the closest first, each with their ties to those before them.
function inOrder(bot) {
  const order = [bot.rootId], seen = new Set(order);
  for (const id of order) for (const item of bot.relations) { const next = item.from === id ? item.to : item.to === id ? item.from : ''; if (next && !seen.has(next)) { seen.add(next); order.push(next); } }
  for (const member of bot.members) if (!seen.has(member.id)) order.push(member.id);
  const place = new Map(order.map((id, index) => [id, index])), people = new Map(bot.members.map(item => [item.id, item]));
  return order.slice(1).map(id => {
    const ties = new Map();
    for (const item of bot.relations) if (item.from === id || item.to === id) {
      const other = item.from === id ? item.to : item.from;
      if (place.get(other) < place.get(id)) { const label = lower(item.from === id ? item.fromLabel : item.toLabel); ties.set(label, [...(ties.get(label) || []), other]); }
    }
    return { member: people.get(id), ties: [...ties] };
  });
}
// Characters made in this story who are alive: the ones the story lets grow.
export const growingIn = view => list(view?.active?.members).filter(member => member.kind === 'custom' && !member.deceased).map(member => member.name);
// near: who is in the recent scene. They get their whole card; everybody else only a name, a tie and an age.
// growth: whose background changes are asked for in this reply, once a story month, and how many months it has been.
export function familyPrompt(view, { user = '', tracking = true, near = [], growth = [] } = {}) {
  const who = squash(user) || '{{user}}', bot = view?.active;
  if (!bot) return '';
  const nameOf = id => id === bot.rootId ? who : clip(bot.members.find(item => item.id === id)?.name, 60);
  const people = inOrder(bot), out = ['<Current_Family>'], names = new Set(list(near).map(fold));
  // Someone without any tie yet has no place in the family.
  const placed = people.filter(({ ties }) => ties.length);
  if (!placed.length && !tracking) return '';
  const ORDER = ['age', 'species', 'height', 'build', 'physique', 'hair', 'eyes', 'appearance', 'clothing', 'occupation', 'personality', 'skills', 'background'], room = { background: 260, appearance: 200, skills: 200, personality: 200 };
  const known = fieldsOf(bot).map(item => ({ ...item, place: (ORDER.indexOf(item.id) + 1) || 99 })).sort((one, two) => one.place - two.place);
  const details = ({ member }, full) => {
    if (!['custom', 'pet'].includes(member.kind)) return '';
    const parts = known.filter(item => member.profile[item.id] && (full || ['age', 'species'].includes(item.id))).map(item => `${changedLabel(bot, item.id)}: ${(full ? bothEnds : clip)(stripped(member.profile[item.id]), full ? room[item.id] ?? 140 : 60)}`);
    if (full && member.closest) parts.push(`${changedLabel(bot, 'closest')}: ${nameOf(member.closest)}${member.closestWhy ? ` (${clip(stripped(member.closestWhy), 90)})` : ''}`);
    return parts.length ? ` ${clip(parts.join('; '), full ? FAMILY_TRACKING_LIMITS.line : FAMILY_TRACKING_LIMITS.brief)}.` : '';
  };
  let used = 0;
  if (placed.length) {
    out.push(`${who}'s family, as the story has it:`);
    for (const entry of placed) {
      const { member, ties } = entry;
      const head = `- ${clip(member.name, 80)}${member.kind === 'custom' ? ' (made in this story)' : ''}: ${ties.map(([label, others]) => `${label} of ${others.map(nameOf).join(' and ')}`).join(', ')}.${member.deceased ? ` Dead${member.deceasedAt || member.deceasedNote ? ` (${[member.deceasedAt, member.deceasedNote].filter(Boolean).map(text => clip(stripped(text), 90)).join('; ')})` : ''}.${member.lastWords && names.has(fold(member.name)) ? ` Last words: “${clip(member.lastWords, 160)}”` : ''}` : ''}`;
      const full = `${head}${details(entry, true)}`, line = !member.deceased && names.has(fold(member.name)) && used + full.length < FAMILY_TRACKING_LIMITS.prompt ? full : `${head}${details(entry, false)}`;
      if (used + line.length > FAMILY_TRACKING_LIMITS.prompt) { out.push(`- ${clip(placed.slice(placed.indexOf(entry)).map(item => item.member.name).join(', '), 600)}: also family.`); break; }
      out.push(line); used += line.length;
    }
    out.push('', 'Rules:', '- Keep to these ties, ages and looks until the story shows them changed. Relatives live their own lives: one appears only when the scene gives a reason, never because they are listed here.');
  }
  if (tracking) {
    const empty = !placed.length, usual = ['age', 'species', 'height', 'hair', 'eyes', 'appearance', 'personality', 'background'];
    const fields = known.filter(item => !empty || usual.includes(item.id)).slice(0, 24).map(item => item.id === 'appearance' ? 'Appearance' : clip(item.label.split('/')[0], 30));
    const where = `${BLOCK_PLACEMENT}`;
    // Once, a chat without anybody writes down who is already known.
    if (empty) out.push(!view.seen && !list(bot.removed).length
      ? `Nobody is on ${who}'s family tree yet. In this reply only, add this hidden block ${where}. List each relative, spouse, guardian or pet that the persona, a card or the lore already gives ${who}, or write "Family: none":`
      : `Nobody is on ${who}'s family tree yet, and most replies change nothing about that. Only when this reply names a relative, spouse, guardian or pet of ${who}, or one joins the family, add this hidden block ${where}:`);
    else out.push(`- Only when this reply names a new relative or changes something here, such as a marriage, birth, adoption, pet, birthday, growth, new skill or mark, parting or death, report it ${where}. Most replies need none:`);
    out.push('<!--<Family_Update>', `Family: Name | Mother of ${who} | Kind: lore, story or pet | Age: … | Appearance: …`,
      ...(empty ? [] : ['Changed: Name | Age: the new one | Skills: + the new one | Why: what happened', `Ended: Name | Wife of ${who} | Why: …`, 'Died: Name | When: date and time | Why: … | Last words: …']), '</Family_Update>-->',
      `- The tie names the other person: "Daughter of ${who} and Name", "Husband of Name", or "Late father of Name" once dead. Give the closest one known, with their parents when those are listed: "Brother of Name, son of Name". Only ${who}'s relatives by blood, marriage or adoption, betrothed or spouse, guardians, wards and pets, and the relatives of those; no friends, crushes or households.`,
      `- Kind is lore for someone a card or the lore already describes, story for someone this chat made up. Only story people and pets carry details, in short phrases: ${fields.join(', ')}. Leave out what was not said.`,
      `- Never guess a tie from a surname, closeness or a word like "sister" used in affection. A secret or suspected tie stays out until ${who} learns it for certain.${empty ? '' : ` Someone without a name goes by the tie, such as "${who}'s mother"; once it is known: Changed: ${who}'s mother | Name: the name.`}`,
      ...(empty ? [] : ['- Changed is for what lasts, also when it happened off screen or during a time skip: a birthday, growing taller, a new hairstyle, tattoo or scar, getting stronger, a learned skill, new work, or “Likes most: Name” when somebody’s favorite relative changes. Not for clothes, moods or health of the day, and never for lore people. Write a value as it is now (Height: 170 cm, the full size and not only how much it grew), and only the new part with a + (Skills: + swimming). What happened goes under Why. A Biography is no diary: it gains one short sentence at a turning point of their own life, in words that stay true: “married in Year 417”, not “two years ago”.']));
  }
  const due = tracking ? list(growth).slice(0, 12) : [];
  if (due.length) {
    // "Elin, Tobias (about 14 months)": those with the same time behind them stand together.
    const spans = new Map(); for (const { name, months } of due) spans.set(months, [...(spans.get(months) ?? []), clip(name, 60)]);
    const since = [...spans].map(([months, names]) => `${names.join(', ')} (${months > 1 ? `about ${months} months` : 'about a month'})`).join('; ');
    out.push(`- Time has passed in the story since ${due.length > 1 ? 'these were' : 'this one was'} last looked at: ${since}. In this reply, also write one Changed line for each whose age, body, looks, skills, work or favorite relative would by now have changed naturally for that time, their age, species and life, or “Changed: none”. Keep it believable, and do not make it part of the scene.`);
  }
  out.push('</Current_Family>');
  return out.join('\n');
}

// -------------------------------------------------------------- workspace --
// The families in the workspace: the stored ones with this chat's reports on top.
let fetched = null, memo = null;
export function familyHost(state) {
  if (!state?.nativeMode || !state.host) return { read: false, replies: [], aliases: [], user: '', times: {}, asks: null };
  // The host is asked once for everything drawn in one go.
  if (fetched?.host !== state.host) {
    let read = null;
    try { read = state.host.family ?? null; } catch { read = null; }
    fetched = { host: state.host, read: Array.isArray(read?.replies), replies: list(read?.replies), aliases: list(read?.aliases), user: typeof read?.user === 'string' ? read.user.trim() : '', times: read?.times && typeof read.times === 'object' ? read.times : {}, asks: typeof read?.asks === 'function' ? read.asks : null };
    queueMicrotask(() => { fetched = null; });
  }
  return fetched;
}
export function familyProjection(state) {
  const v = state?.values || {}, { replies, aliases, user } = familyHost(state), used = familyTracking(v) ? replies : null;
  const parts = [v['familyTree.before'], v['familyTree.bots'], v['familyTree.activeBotId'], v['familyTree.absorbed'], used, user, aliases.join('|'), state?.nativeMode === true];
  if (memo && memo.parts.every((part, index) => part === parts[index])) return memo.view;
  const view = familyWith(state, used);
  memo = { parts, view };
  return view;
}
function familyWith(state, used) {
  const { read, replies, aliases, user, times } = familyHost(state), v = familySince(state?.values || {}, read ? replies : null);
  return projectFamily(v['familyTree.bots'], v['familyTree.activeBotId'], used, { absorbed: v['familyTree.absorbed'], user, aliases, timeAt: index => typeof times[index] === 'string' ? times[index] : '', native: state?.nativeMode === true });
}
// Your own change starts from everything the story reported so far. Those
// replies then count once, even after a swipe.
export function familyTakeIn(state) {
  const view = familyProjection(state), { read, replies } = familyHost(state), v = state.values;
  const patch = { 'familyTree.bots': structuredClone(view.bots), 'familyTree.activeBotId': view.active?.id || '' };
  return { ...takeReplies(v, 'familyTree', read && familyTracking(v) ? replies : null, some => ({ 'familyTree.bots': familyWith(state, some).bots }), FAMILY_ABSORBED_MAX), ...patch };
}
// Workspace values with the projected families, for the pages that ask who is the player's partner.
export const familyValues = state => familyHost(state).replies.length || state?.values?.['familyTree.before'] ? { ...state.values, 'familyTree.bots': familyProjection(state).bots } : state?.values;
