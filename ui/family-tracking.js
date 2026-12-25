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
import { FAMILY_LIMITS, createFamilyBot, hasFamilyLoop, isFormerTie, kinOffset, kinStep, normalizeFamilyBots } from './family-model.js';
import { compareNames, isHouseName, nameParts } from './family-names.js';
import { isPlayerName } from './world-model.js';
import { nameBook, namedBlocks, oldNames } from './story-names.js';
import { sinceLast, takeReplies } from './last-reply.js';

export const FAMILY_KEY = /^f[0-9a-f]{16}$/;
export const FAMILY_ABSORBED_MAX = 20000;
export const FAMILY_TRACKING_LIMITS = Object.freeze({ ops: 24, ties: 6, name: 80, why: 300, value: 400, row: 4000, prompt: 5000, line: 420, brief: 170 });
export const STORY_FAMILY = 'story';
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
const KEPT = 'older|elder|eldest|oldest|younger|youngest|little|big|middle|twin|half|step|adopted|adoptive|foster|biological|birth|blood|former|ex|only|first|second|third|fourth|fifth|unborn|estranged|illegitimate|bastard|surrogate|common-law|future|great|grand|maternal|paternal|legal|long-lost|distant|identical|fraternal|arranged';
const DROPPED = 'the|a|an|his|her|their|my|your|own|late|deceased|dead|beloved|dear|new|newborn|infant|baby|firstborn|first-born|new-born|true|real|current|lawful|wedded|legitimate|trusted|loyal|faithful|married';
const PHRASE = new RegExp(`^((?:(?:${KEPT}|${DROPPED})[\\s-]+|step-?|god-?|great-?|grand-?)*)(${ROLE_WORDS})s?((?:[\\s-]in[\\s-]law)?)$`, 'iu');
const compact = text => squash(text).normalize('NFC').toLowerCase().replace(/[()“”"]/g, '').replace(/\s*-\s*/g, '-').replace(/[.!]+$/, '').trim();
// One role as said ("older half-sister", "adoptive mother"), or null when it names none.
export function roleOf(said) {
  const text = compact(said).replace(/^(?:is|was|as|being)\s+/, '');
  const match = PHRASE.exec(text);
  if (!match) return null;
  const known = ROLE_BY_WORD.get(match[2].toLowerCase()), before = match[1].split(/[\s-]+/).filter(Boolean);
  let { type, up, role } = known;
  const has = word => before.includes(word);
  const former = has('former') || has('ex');
  if (match[3]) { type = 'kin'; role = `${role}-in-law`; up = undefined; }
  else if (has('grand') && ['parent', 'sibling', 'kin'].includes(type)) { type = 'kin'; role = `grand${role}`; up = undefined; }
  else if (has('foster') && type === 'parent') type = 'guardian';
  else if (has('god') && type === 'parent') type = 'guardian';
  const step = has('step') ? 'step' : has('god') ? 'god' : '';
  const front = before.filter(word => new RegExp(`^(?:${KEPT})$`).test(word) && !['former', 'ex', 'step', 'grand', 'god'].includes(word));
  // "Newborn baby", "firstborn": still a child; the age says the rest.
  let label = [...front.filter(word => word !== 'half' && word !== 'great'), `${front.includes('half') ? 'half-' : ''}${front.filter(word => word === 'great').map(() => 'great-').join('')}${step}${role}`].join(' ').replace(/^twin sibling$/, 'twin');
  if (known.word === 'twin' || known.word === 'triplet') label = known.word;
  if (former) label = `former ${label}`;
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
const SHADES = /^(?:older|elder|eldest|younger|youngest|twin|half|step|adopted|adoptive|foster|biological|former|ex|maternal|paternal)$/i;
function tieOf(said) {
  const notes = [];
  const text = squash(said).replace(/^(?:is|was|the|a|an)\s+/i, '').replace(/\(\s*((?:of|to)\s+[^()]*)\)/gi, ' $1 ').replace(/\(([^()]*)\)/g, (match, note) => { notes.push(squash(note)); return ' '; }).replace(/[()]/g, ' ')
    .replace(/\s+by (blood|birth|marriage|law|adoption)\b/gi, (match, how) => { notes.push(`by ${how.toLowerCase()}`); return ''; }).replace(/\s+/g, ' ').trim();
  if (!text) return null;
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
  const text = squash(said), whole = tieOf(text);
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
  ended: 'ended', separated: 'ended', divorced: 'ended', 'broke off': 'ended', died: 'died', dead: 'died', deceased: 'died', death: 'died', 'passed away': 'died', lost: 'died',
  alive: 'alive', returned: 'alive', revived: 'alive', resurrected: 'alive', removed: 'removed', 'not family': 'removed',
};
const VERB_ALT = Object.keys(VERBS).sort((a, b) => b.length - a.length).join('|');
const PLAIN = new RegExp(`^()(${VERB_ALT})\\s*:\\s*(.*)$`, 'i'), NAMED = new RegExp(`^([^:|]{1,80}?)\\s*[.]\\s*(${VERB_ALT})\\s*:\\s*(.*)$`, 'i');
const lineOf = row => PLAIN.exec(row) || NAMED.exec(row);
const LABELS = [
  ['tie', /^(?:tie|ties|relation|relations|relationship|role|connection|is)$/], ['kind', /^(?:kind|type|source|status)$/], ['why', /^(?:why|reason|cause|because|how|note|about|what happened)$/],
  ['when', /^(?:when|date|on)$/], ['name', /^(?:name|new name|renamed|now called|named|full name|real name)$/],
];
const labelOf = raw => LABELS.find(([, pattern]) => pattern.test(squash(raw).toLowerCase()))?.[0] || '';
const EMPTY = /^["'“”‘’([]*(?:none|nothing(?: (?:yet|new|changed|happened))?|no (?:one|changes?|family|relatives?|update|updates)\b.{0,60}|nobody\b.{0,60}|unchanged|unknown|n\/a|not applicable|-+|\.+)[.!]?["'“”‘’)\]]*$/i;
const NO_VALUE = /^["'“”([]*(?:none|unknown|not (?:known|stated|given|recorded|specified|established|mentioned|yet)\b.{0,40}|n\/a|unspecified|unclear|tbd|same|unchanged|-+|\?+|…|\.+)[.!]?["'”)\]]*$/i;
// What the instructions themselves write as an example.
const PLACEHOLDER_NAME = /^(?:\[[^\]]*\]|name|their name|who|person)$/i;
const PLACEHOLDER = /^(?:\[[^\]]*\]|…|\.{3}|what happened|the new one|new value|detail|their name|lore, story or pet)$/i;
const GONE = /\b(?:dead|deceased|passed away|late|died)\b/i;
const unmark = text => String(text ?? '').replace(/\*+|`+|__+/g, '');
const kindOf = said => /\b(?:pet|animal|companion animal)\b/i.test(said) ? 'pet' : /\b(?:lore|card|canon\w*|existing|known|established|lorebook|persona)\b/i.test(said) ? 'existing' : /\b(?:story|new|original|created|custom|invented|made)\b/i.test(said) ? 'custom' : '';
const isTie = text => { const ties = tiesOf(text); return ties.length > 0 && ties.every(tie => tie.to.length); };
// Lines without the word before them: "Kenichi | Father of Subaru", "Mother:
// Naoko | Kind: lore", or a word of its own ("Wedding: Rem | Wife of Subaru").
function nameless(row) {
  const match = /^([^:|]{1,80}?)\s*([:|])\s*(.+)$/.exec(row);
  if (!match || labelOf(match[1])) return null;
  const parts = match[3].split('|').map(squash), entry = (name, rest) => [row, '', 'family', [name, ...rest].join(' | ')];
  if (isTie(parts[0])) return entry(match[1], parts);
  if (match[2] === ':' && roleOf(match[1]) && isNameLike(parts[0])) return entry(parts[0], [match[1], ...parts.slice(1)]);
  return match[2] === ':' && !isProfileWord(match[1]) && isNameLike(parts[0]) && parts.slice(1).some(isTie) ? entry(parts[0], parts.slice(1)) : null;
}
// Lines written one below another ("Family: Lina", then "Age: 6") belong together.
function rowsOf(body) {
  const rows = [];
  for (const raw of body.replace(/\r\n?/g, '\n').replace(/：/g, ':').replace(/｜/g, '|').split('\n')) {
    let row = squash(unmark(raw.slice(0, FAMILY_TRACKING_LIMITS.row).replace(/<[^<>]*>/g, '').replace(/^\s*(?:(?:[-*•+–—]|\d{1,2}[.)])\s+)+/, ''))).replace(/^\|\s*/, '').replace(/^[-•]\s*(?=\p{L})/u, '');
    if (!row) continue;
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
    const fields = { ties: [], kind: ['pet', 'new pet'].includes(verb) ? 'pet' : '', why: '', when: '', newName: '', profile: [] };
    let loose = '';
    // "Naoko (Subaru's mother)", "Naoko, mother of Subaru", "Kenichi (an illness)".
    const inBrackets = /^(.+?)\s*\(([^()]+)\)\s*\.?$/.exec(name), joined = /^([^,]{1,60}?)(?:,\s+|\s+[-–—]\s+|\s+is\s+)(.+)$/.exec(name);
    if (inBrackets) { name = inBrackets[1]; const ties = tiesOf(inBrackets[2]); if (ties.length) fields.ties.push(...ties); else fields.why = inBrackets[2]; }
    else if (joined && tiesOf(joined[2]).length) { name = joined[1]; fields.ties.push(...tiesOf(joined[2])); }
    for (const part of parts) {
      if (!part || PLACEHOLDER.test(part)) continue;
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
      if (key === 'kind') { const kind = kindOf(value), ties = kind ? [] : tiesOf(value); if (kind) fields.kind = kind; else fields.ties.push(...ties); }
      else if (key === 'name') fields.newName = cleanName(value);
      else if (key) fields[key] ||= clip(value, FAMILY_TRACKING_LIMITS.why);
      else if (roleOf(pair[1])) { const tie = theirRole(pair[1], value); if (tie) fields.ties.push(tie); }
      else if (fields.profile.length < 24) fields.profile.push([squash(pair[1]).slice(0, 70), clip(value.replace(/^.{1,120}?\s*(?:→|⇒|-+>|=+>)\s*(?=\S)/, ''), FAMILY_TRACKING_LIMITS.value)]);
    }
    // "Patrasche | Ground dragon of Subaru": a pet of any species.
    if (loose && !fields.ties.length) {
      const pet = fields.kind === 'pet' && /^(?:an?\s+|the\s+)?(.+?) (?:of|to) (.+)$/i.exec(loose);
      if (pet) { fields.ties.push({ ...roleOf('pet'), pet: pet[1].slice(0, 60), ...anchorsOf(pet[2]) }); } else fields.why ||= clip(loose, FAMILY_TRACKING_LIMITS.why);
    }
    name = cleanName(name.replace(/^the\s+(?=\p{Ll})/u, ''));
    if (PLACEHOLDER_NAME.test(name)) continue;
    if (!/\p{L}/u.test(name) || name.length > FAMILY_TRACKING_LIMITS.name) { dropped.count++; continue; }
    const people = namesOf(name), wedding = /^(?:married|wed|engaged|betrothed)$/.test(verb) && !fields.ties.length && { ...roleOf(/engaged|betrothed/.test(verb) ? 'betrothed' : 'spouse'), to: people.slice(1, 2), maybe: [] };
    if (wedding) { ops.push({ op, name: people[0], verb, ...fields, ties: [wedding] }); continue; }
    // "Twins of Subaru and Rem" are their children.
    const ties = fields.ties.slice(0, FAMILY_TRACKING_LIMITS.ties).map(tie => tie.twin && tie.type === 'sibling' && (op === 'born' || (people.length > 1 && (tie.role === 'sibling' || tie.to.length > 1))) ? { ...roleOf('child'), to: tie.to, maybe: tie.maybe } : tie);
    if (verb === 'adopted') { if (!ties.length) ties.push({ ...roleOf('adopted child'), to: [], maybe: [] }); ties.forEach((tie, n) => { if (tie.type === 'parent' && !tie.up && !tie.adopted) ties[n] = { ...roleOf(`adopted ${tie.label}`), to: tie.to, maybe: tie.maybe }; }); }
    for (const one of people) ops.push({ op, name: one, verb, ...fields, ties });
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
  'Adoptive parent': ['Adoptive mother', 'Adoptive father'], 'Adopted child': ['Adopted daughter', 'Adopted son'], 'Foster parent': ['Foster mother', 'Foster father'], 'Foster child': ['Foster daughter', 'Foster son'], 'Former spouse': ['Former wife', 'Former husband'], 'Former betrothed': ['Former fiancée', 'Former fiancé'],
  'Parent-in-law': ['Mother-in-law', 'Father-in-law'], 'Child-in-law': ['Daughter-in-law', 'Son-in-law'], 'Sibling-in-law': ['Sister-in-law', 'Brother-in-law'], 'Aunt or uncle': ['Aunt', 'Uncle'], 'Niece or nephew': ['Niece', 'Nephew'] };
const GENERIC = new Set([...Object.keys(GENDERED), 'Partner', 'Relative', 'Guardian', 'Ward']);
function otherLabel(tie) {
  const role = tie.role, former = text => tie.former ? `Former ${text.charAt(0).toLowerCase()}${text.slice(1)}` : text;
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
const PROFILE_NAMES = [['age', /^(?:age|life stage|age \/ life stage|birthday|years)$/], ['species', /^(?:species|race|heritage|breed|species \/ heritage)$/], ['appearance', /^(?:appearance|looks?|description|features|hair|eyes)$/], ['height', /^(?:height|size)$/], ['scent', /^(?:scent|smell)$/],
  ['clothing', /^(?:clothing|clothes|outfits?|usual outfits?|attire|dress|wears)$/], ['personality', /^(?:personality|nature|character|temperament|traits?)$/], ['voice', /^(?:voice|mannerisms?|speech|manner)$/], ['interests', /^(?:interests?|likes|hobbies)$/],
  ['skills', /^(?:skills?|abilities|milestones?|learned|learnt|talents?)$/], ['background', /^(?:background|origin|history|past|occupation|job|work)$/], ['needs', /^(?:needs?|care|health)$/]];
// The template's own field for what a line calls it: by its label, or a usual word for a standard field.
function fieldFor(template, said) {
  const text = fold(said), exact = template.find(item => fold(item.label) === text || fold(item.id) === text) || template.find(item => item.label.split('/').some(part => fold(part) === text));
  if (exact) return exact.id;
  const usual = PROFILE_NAMES.find(([, pattern]) => pattern.test(squash(said).toLowerCase()))?.[0];
  return usual && template.some(item => item.id === usual) ? usual : '';
}
const isProfileWord = said => PROFILE_NAMES.some(([, pattern]) => pattern.test(squash(said).toLowerCase()));
const PET_FIELDS = new Set(['age', 'species', 'appearance', 'personality', 'needs']);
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
    return others().filter(item => !describedAs(item.name)).map(item => ({ item, ...compareNames(name, item.name) })).filter(hit => hit.how && !(hit.marked && hit.how === 'longer') && !apart(said.sex, sexOf(bot, hit.item.id))).map(hit => ({ ...hit, weak: hit.weak || (house && hit.how !== 'same') }));
  };
  // Who a name means: null when nobody, false when it could be several.
  function find(name) {
    if (isPlayer(name)) return person(root);
    const said = fold(name), exact = others().find(item => fold(item.name) === said);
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
    const said = fold(op.name), exact = others().find(item => fold(item.name) === said);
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
      const next = turned ? said : existing.story ? now.map((before, i) => saysMore(said[i], before) ? said[i] : before) : now;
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
  const stageOf = label => /former|ex-/i.test(label) ? 'over' : /wife|husband|spouse|consort/i.test(label) ? 'wed' : /fianc|betrothed/i.test(label) ? 'engaged' : 'together';
  const when = index => { try { return typeof timeAt === 'function' ? clip(timeAt(index) || '', 120) : ''; } catch { return ''; } };
  function milestone(member, { type, summary, changes, said }, reply) {
    const mine = item => item.id.startsWith('g_');
    if (bot.history.length >= FAMILY_LIMITS.history) { const oldest = bot.history.findIndex(mine); if (oldest < 0) return; bot.history.splice(oldest, 1); }
    bot.history.push({ id: freeId('g', `${reply.key}|${member.id}|${type}|${JSON.stringify(changes)}`, new Set(bot.history.map(item => item.id))), memberId: member.id, type, storyDate: said || when(reply.index) || `Reply ${reply.index + 1}`, summary: clip(summary, 600), changes, createdAt: isoOf(reply.sent) });
  }
  const profileOf = (member, pairs) => {
    const found = {};
    for (const [said, value] of list(pairs)) {
      const id = fieldFor(bot.template, said);
      if (!id || (member.kind === 'pet' && !PET_FIELDS.has(id)) || typeof value !== 'string' || !value.trim()) continue;
      found[id] = found[id] ? clip(`${found[id]}; ${value}`, FAMILY_TRACKING_LIMITS.value) : clip(value, FAMILY_TRACKING_LIMITS.value);
    }
    return found;
  };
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
      if (nameless && nameless.length === 1) { member = nameless[0]; member.name = clip(op.name, FAMILY_TRACKING_LIMITS.name); changed = true; }
      else {
        const kind = isPet ? 'pet' : op.kind && op.kind !== 'pet' ? op.kind : op.op === 'born' || op.profile.length ? 'custom' : 'existing';
        member = add(op.name, kind, reply);
        if (!member) return true;
        changed = true;
      }
    } else if (member.id !== root && member.story && member.kind === 'existing' && op.kind === 'custom') { member.kind = 'custom'; changed = true; }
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
    if ((op.dead || ties.some(tie => tie.dead)) && member.id !== root && !member.deceased) { member.deceased = true; member.deceasedNote = clip([op.when, op.dead ? op.why : ''].filter(Boolean).join(' · '), 200); changed = true; }
    const petKind = ties.find(tie => tie.pet)?.pet;
    if (['custom', 'pet'].includes(member.kind)) {
      const said = profileOf(member, op.profile);
      if (petKind && !said.species && bot.template.some(item => item.id === 'species')) said.species = upper(petKind);
      if (op.op === 'born' && !said.age && !member.profile.age && bot.template.some(item => item.id === 'age')) said.age = 'Newborn';
      const news = Object.entries(said).filter(([id]) => !member.profile[id]);
      for (const [id, value] of news) { member.profile[id] = value; changed = true; }
      const age = news.find(([id]) => id === 'age');
      if (age && (op.op === 'born' || ties.some(tie => tie.newborn) || /^(?:an? )?(?:newborn|just born|(?:\d+|an?|a few|one|two|few) (?:minutes?|hours?|days?)(?: old)?)\b/i.test(age[1])) && !bot.history.some(item => item.memberId === member.id)) milestone(member, { type: 'milestone', summary: op.why ? upper(op.why) : 'Born.', changes: [{ fieldId: 'age', before: '', after: age[1] }], said: op.when }, reply);
    }
    if (op.op === 'family' && member.id !== root && member.story && !described && !describedAs(member.name) && fuller(op.name, member.name)) { member.name = clip(op.name, FAMILY_TRACKING_LIMITS.name); changed = true; }
    if (changed) view.lastUpdate = at;
    return true;
  }
  const fuller = (after, before) => { const { how, marked } = compareNames(after, before); return how === 'longer' && !marked; };
  function change(op, reply) {
    const at = reply.index + 1, member = about(op);
    if (!member) { if (op.ties.length && member === null) return family({ ...op, op: 'family' }, reply, true); skipped(member === false ? 'unclear' : 'unknown', at, op.name); return true; }
    let changed = false;
    if (op.name && op.ties.length) family({ ...op, op: 'family', name: member.id === root ? op.name : member.name, profile: [], why: '' }, reply, true);
    if (op.newName && member.id !== root && fold(op.newName) !== fold(member.name) && [null, member].includes(find(op.newName))) { member.name = clip(op.newName, FAMILY_TRACKING_LIMITS.name); changed = true; }
    if (['custom', 'pet'].includes(member.kind)) {
      const said = profileOf(member, op.profile), changes = [];
      for (const [id, value] of Object.entries(said)) {
        const before = member.profile[id] || '';
        if (sameValue(before, value)) continue;
        // What someone wears today is no lasting change.
        if (id === 'clothing' && before && Object.keys(said).length === 1 && !op.why) continue;
        member.profile[id] = value; changed = true;
        if (before || op.why) changes.push({ fieldId: id, before, after: value });
      }
      if (changes.length) {
        const ids = changes.map(item => item.fieldId), type = ids.includes('age') ? 'age' : ids.includes('appearance') || ids.includes('height') ? 'appearance' : ids.includes('personality') ? 'personality' : 'milestone';
        milestone(member, { type, summary: op.why ? upper(op.why) : type === 'age' ? `Now ${changes.find(item => item.fieldId === 'age').after}.` : 'Changed in the story.', changes, said: op.when }, reply);
      }
    }
    if (changed) view.lastUpdate = at;
    return true;
  }
  function ended(op, reply) {
    const at = reply.index + 1, member = about(op);
    if (!member) { skipped(member === false ? 'unclear' : 'unknown', at, op.name); return; }
    const other = op.ties.flatMap(tie => tie.to.length ? tie.to.map(find) : [person(root)]).filter(Boolean), type = op.ties[0]?.type;
    const mine = bot.relations.filter(item => (item.from === member.id || item.to === member.id) && (!other.length || other.some(one => item.from === one.id || item.to === one.id)) && (type ? item.type === type : ['partner', 'guardian', 'pet'].includes(item.type)) && !isFormerTie(item));
    // Blood does not end; a marriage, a ward and a pet can.
    let open = mine.filter(item => ['partner', 'guardian', 'pet'].includes(item.type) || /adopt|step|foster|in-law/i.test(`${item.fromLabel} ${item.toLabel}`));
    if (!type && open.some(item => item.type === 'partner')) open = open.filter(item => item.type === 'partner');
    if (open.length !== 1 && !(open.length && other.length)) { if (!mine.length) return; skipped('unclear', at, op.name); return; }
    for (const item of open) { item.fromLabel = `Former ${lowerFirst(item.fromLabel)}`.slice(0, 60); item.toLabel = `Former ${lowerFirst(item.toLabel)}`.slice(0, 60); }
    view.lastUpdate = at;
  }
  const lowerFirst = text => text.charAt(0).toLocaleLowerCase() + text.slice(1);
  function passing(op, reply, dead) {
    const at = reply.index + 1, member = about(op);
    if (!member || member.id === root) { if (!member && dead && op.ties.length) { family({ ...op, op: 'family', dead: true }, reply, true); } else if (!member) skipped(member === false ? 'unclear' : 'unknown', at, op.name); return; }
    if (dead) {
      if (member.deceased) return;
      member.deceased = true;
      member.deceasedNote = clip([op.when || when(reply.index), op.why].filter(Boolean).join(' · '), 200);
    } else { if (!member.deceased) return; delete member.deceased; delete member.deceasedNote; }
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
  const clean = raw => raw && typeof raw.op === 'string' && typeof raw.name === 'string' ? { op: raw.op, verb: raw.verb, name: raw.name, kind: typeof raw.kind === 'string' ? raw.kind : '', why: typeof raw.why === 'string' ? raw.why : '', when: typeof raw.when === 'string' ? raw.when : '', newName: typeof raw.newName === 'string' ? raw.newName : '', dead: raw.dead === true,
    ties: list(raw.ties).filter(tie => tie && typeof tie.type === 'string' && typeof tie.label === 'string' && typeof tie.role === 'string' && Array.isArray(tie.to) && [...tie.to, ...list(tie.maybe)].every(name => typeof name === 'string') && (tie.theirs === undefined || typeof tie.theirs === 'string')), profile: list(raw.profile).filter(pair => Array.isArray(pair) && pair.length === 2) } : null;
  // Somebody of the family known by a description got a name.
  const book = nameBook(), old = oldNames(all, skip), calledNow = name => book.of(name);
  function callThem({ name, to }) {
    if (typeof name !== 'string' || typeof to !== 'string' || isPlayer(name) || isPlayer(to)) return;
    const bare = text => fold(text).replace(/^(?:the|an?) /, ''), member = others().find(item => bare(item.name) === bare(name)), said = clip(to, FAMILY_TRACKING_LIMITS.name);
    if (!member || ![null, member].includes(find(said))) return;
    member.name = said; book.add(name, said);
  }
  for (const reply of all) {
    if (!reply || skip.has(reply.key) || !Array.isArray(reply.ops) || !Number.isSafeInteger(reply.index) || reply.index < 0 || old(reply)) continue;
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) view.dropped += reply.dropped;
    // Someone may be named before the person they belong to: those lines wait until nobody else joins.
    book.open(reply.index);
    for (const op of reply.ops) if (op?.op === 'named') callThem(op);
    let waiting = reply.ops.filter(op => op?.op !== 'named').map(clean).filter(Boolean).map(op => ({ ...op, name: calledNow(op.name), ties: op.ties.map(tie => ({ ...tie, to: tie.to.map(calledNow) })) }));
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
export function familyPrompt(view, { user = '', tracking = true, near = [] } = {}) {
  const who = squash(user) || '{{user}}', bot = view?.active;
  if (!bot) return '';
  const nameOf = id => id === bot.rootId ? who : clip(bot.members.find(item => item.id === id)?.name, 60);
  const people = inOrder(bot), out = ['<Current_Family>'], names = new Set(list(near).map(fold));
  // Someone without any tie yet has no place in the family.
  const placed = people.filter(({ ties }) => ties.length);
  if (!placed.length && !tracking) return '';
  const details = ({ member }, full) => {
    if (!['custom', 'pet'].includes(member.kind)) return '';
    const parts = bot.template.filter(item => member.profile[item.id] && (full || ['age', 'species'].includes(item.id))).map(item => `${item.label.split('/')[0].trim()}: ${clip(stripped(member.profile[item.id]), full ? 140 : 60)}`);
    return parts.length ? ` ${clip(parts.join('; '), full ? FAMILY_TRACKING_LIMITS.line : FAMILY_TRACKING_LIMITS.brief)}.` : '';
  };
  let used = 0;
  if (placed.length) {
    out.push(`${who}'s family, as the story has it:`);
    for (const entry of placed) {
      const { member, ties } = entry;
      const head = `- ${clip(member.name, 80)}${member.kind === 'custom' ? ' (made in this story)' : ''}: ${ties.map(([label, others]) => `${label} of ${others.map(nameOf).join(' and ')}`).join(', ')}.${member.deceased ? ` Dead${member.deceasedNote ? ` (${clip(member.deceasedNote, 120)})` : ''}.` : ''}`;
      const full = `${head}${details(entry, true)}`, line = !member.deceased && (names.has(fold(member.name)) || used < FAMILY_TRACKING_LIMITS.prompt / 2) && used + full.length < FAMILY_TRACKING_LIMITS.prompt ? full : `${head}${details(entry, false)}`;
      if (used + line.length > FAMILY_TRACKING_LIMITS.prompt) { out.push(`- ${clip(placed.slice(placed.indexOf(entry)).map(item => item.member.name).join(', '), 600)}: also family.`); break; }
      out.push(line); used += line.length;
    }
    out.push('', 'Rules:', '- Keep these ties, ages and looks as they are. Relatives live their own lives: one appears only when the scene gives a reason, never because they are listed here.');
  }
  if (tracking) {
    const empty = !placed.length, usual = ['age', 'species', 'appearance', 'personality', 'background'];
    const fields = bot.template.filter(item => !empty || usual.includes(item.id)).slice(0, 16).map(item => clip(item.label.split('/')[0], 30));
    const where = `${BLOCK_PLACEMENT}`;
    // Once, a chat without anybody writes down who is already known.
    if (empty) out.push(!view.seen && !list(bot.removed).length
      ? `Nobody is on ${who}'s family tree yet. In this reply only, add this hidden block ${where}. List each relative, spouse, guardian or pet that the persona, a card or the lore already gives ${who}, or write "Family: none":`
      : `Nobody is on ${who}'s family tree yet, and most replies change nothing about that. Only when this reply names a relative, spouse, guardian or pet of ${who}, or one joins the family, add this hidden block ${where}:`);
    else out.push(`- Only when this reply names a new relative or changes something here, such as a marriage, birth, adoption, pet, birthday, parting or death, report it ${where}. Most replies need none:`);
    out.push('<!--<Family_Update>', `Family: Name | Mother of ${who} | Kind: lore, story or pet | Age: … | Appearance: …`,
      ...(empty ? [] : ['Changed: Name | Age: the new one | Why: what happened', `Ended: Name | Wife of ${who} | Why: …`, 'Died: Name | Why: …']), '</Family_Update>-->',
      `- The tie names the other person: "Daughter of ${who} and Name", "Husband of Name". Give the closest one known. Only ${who}'s relatives by blood, marriage or adoption, betrothed or spouse, guardians, wards and pets, and the relatives of those; no friends, crushes or households.`,
      `- Kind is lore for someone a card or the lore already describes, story for someone this chat made up. Only story people and pets carry details, in short phrases: ${fields.join(', ')}${fields.length ? '' : 'none'}. Leave out what was not said.`,
      `- Never guess a tie from a surname, closeness or a word like "sister" used in affection. A secret or suspected tie stays out until ${who} learns it for certain.${empty ? '' : ` Someone without a name goes by the tie, such as "${who}'s mother"; once it is known: Changed: ${who}'s mother | Name: the name.`}`,
      ...(empty ? [] : ['- Changed is for a birthday, growing up or a lasting change, not for clothes, moods or health of the day.']));
  }
  out.push('</Current_Family>');
  return out.join('\n');
}

// -------------------------------------------------------------- workspace --
// The families in the workspace: the stored ones with this chat's reports on top.
let fetched = null, memo = null;
export function familyHost(state) {
  if (!state?.nativeMode || !state.host) return { read: false, replies: [], aliases: [], user: '', times: {} };
  // The host is asked once for everything drawn in one go.
  if (fetched?.host !== state.host) {
    let read = null;
    try { read = state.host.family ?? null; } catch { read = null; }
    fetched = { host: state.host, read: Array.isArray(read?.replies), replies: list(read?.replies), aliases: list(read?.aliases), user: typeof read?.user === 'string' ? read.user.trim() : '', times: read?.times && typeof read.times === 'object' ? read.times : {} };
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
