// NPC Relationships in the story. Each story reply receives how the people
// around the player stand with each other, and may report a new tie, a change
// (on stage or off), or what the player's character found out, in a hidden
// <Relations_Update> block. This module reads those lines and projects them
// over the stored records, the way Family Tree and Rivals do.
//
// Two things are kept apart: what is true, and what the player's character
// knows. A change the character did not witness stays "off-screen" until the
// story reports that they learned of it. Records and their rules live in
// npc-relationship-model.js. Nothing here touches the DOM, so the same code
// runs in the workspace and in the host.
import { BLOCK_PLACEMENT, locateHiddenBlocks, replyKey, stamp, takenIn } from './reply-blocks.js';
import { LOVE_STEPS, RELATIONSHIP_LIMITS, alreadySo, changeKind, changeTitle, isLove, normalizeRelationshipData, onlyLove, planRelationshipRemoval, relationshipLabel, relationshipView, removeRelationshipRecord } from './npc-relationship-model.js';
import { compareNames, isHouseName, nameParts } from './family-names.js';
import { isRemoved, removedPerson, removedTie } from './family-tracking.js';
export { removedTie };
import { isPlayerName } from './world-model.js';
import { sinceLast, takeReplies } from './last-reply.js';
import { isRivalPartner, rivalPlayerPartners } from './rival-model.js';
import { daysBetween, pointOf } from './story-due.js';
import { namedBlocks } from './story-names.js';
import { isNobody, saysNoNews } from './loose-lines.js';
import { agesIn, looksChild, plainText, saysAdult, saysChild, youngerThanOne } from './story-ages.js';

export const RELATIONS_KEY = /^n[0-9a-f]{16}$/;
export const RELATIONS_ABSORBED_MAX = 20000;
export const RELATIONS_LIMITS = Object.freeze({ ops: 16, name: 80, role: 100, tie: 60, summary: 400, why: 300, when: 100, row: 3000, prompt: 3600, full: 12, quietDays: 3, quietReplies: 12, pairs: 3, enough: 6, note: 400 });
export const relationsTrackingDefaults = Object.freeze({ 'npcRelations.enabled': true, 'npcRelations.tracking': true, 'npcRelations.absorbed': Object.freeze([]) });

const squash = text => String(text ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const clip = (text, max) => { const clean = squash(text); return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean; };
const fold = text => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[’']s\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const upper = text => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const list = value => Array.isArray(value) ? value : [];

// Whether a chat uses NPC Relationships at all, and whether the story may update them.
export const relationsOn = values => !!values && typeof values === 'object' && values['npcRelations.enabled'] !== false;
export const relationsTracking = values => relationsOn(values) && values['npcRelations.tracking'] !== false;
// The stored ties without the reply an own edit last took in, once that reply is gone.
export const relationsSince = (values, replies) => sinceLast(values, 'npcRelations', relationsTracking(values) ? replies : null);

// ------------------------------------------------------------------ words --
// Phrases that mean something else than the words in them: family friends are friends.
const KIN = '(?:twin|triplet|sister|brother|sibling|mother|father|parent|daughter|son|cousin|aunt|uncle|niece|nephew|relative|relation|kin|famil(?:y|ies|ial)|in-law)s?';
const PHRASES = [
  ['former_partners', /\bexes\b|\bex\b(?![- ]\p{L})|\bex[- ](?:husband|wife|wives|spouse|lover|partner|couple|boyfriend|girlfriend|fianc)|\bold flames?\b|\bbrok?en? up\b|\bbroke up\b/u],
  ['partners', /\bpartners? (?:in|for) (?:love|life)\b/],
  ['engaged', /\bto be (?:married|wed)\b|\bpromised to (?:each other|one another|wed|marry)\b/],
  ['interest', /\blove interests?\b|^\s*(?:an? |the )?(?:mutual |new |early |growing |romantic |shy )?interest\b(?! in (?!each))|^\s*(?:mutually |romantically )?interested\s*$|\bcrush(?:es|ing)?\b|\binfatuat|\bsmitten\b|\bflirt|\battract(?:ed|ion)\b|\bdrawn to\b|\bsweet on\b|\bfalling (?:for|in love)\b|\bunrequited\b|\bone-?sided\b|\bpining\b|\badmirer\b|\bunspoken\b|\bromantic (?:interest|tension|feelings?)\b|\bmutual interest\b|\bmore than (?:just )?friends\b|\b(?:growing|mutual|budding|deep|hidden|secret) feelings\b|\bfeelings for\b|\binterested in\b|\b(?:budding|blossoming|slow) (?:romance|love|feelings)\b|\bhints? of (?:romance|love)\b|\bsecretly in love\b/],
  ['rivals', /\b(?:romantic|love) rivals?\b|\brivals? (?:in|for|of|over)\b/],
  ['allies', /\b(?:brothers?|sisters?|comrades?)[- ]in[- ]arms\b|\b(?:sworn|blood) (?:brother|sister|sibling)s?\b/],
  ['friends', /\bfamily friends?\b|\bfriends? of (?:the|his|her|their) family\b/],
  ['service', /\bsworn (?:sword|shield|protector|guard|knight|servant|retainer|man|maid)/],
  ['close_friends', /\b(?:like|close as) (?:an? )?(?:brother|sister|sibling|famil(?:y|ies)|twin)s?\b/],
  ['mentor', /\b(?:father|mother|parent|brother|sister) figure\b|\blike (?:a |an? )?(?:father|mother|parent|son|daughter)s?\b|\bparishioner|\bconfessor\b/],
  ['colleagues', /\b(?:sparring|training|police|patrol|trad(?:e|ing)|business|crime|guild|lab|study|hunting|drinking|travell?ing|adventuring|combat|battle|work|dan(?:ce|cing)|chess) partners?\b|\bpartners in\b(?! (?:love|life)\b)/],
  ['family', new RegExp(`\\b(?:separated|estranged|divided|long-lost|lost) ${KIN}\\b`)],
];
const BOND_WORDS = [
  ...PHRASES,
  ['former_partners', /\bdivorc|\bformer(?:ly)? (?:lovers?|partners?|spouses?|couple|married|engaged|betrothed|dating|husband|wife)\b|\bonce (?:lovers|married|engaged)\b/],
  ['separated', /\bseparat|\bon (?:a )?break\b|\btaking a break\b|\bestranged (?:spouses?|couple|partners?|husband|wife)\b|\bsplit up\b/],
  ['married', /\bmarried\b|\bmarriage\b|\bwed(?:ded)?\b|\bspouses?\b|\bnewly-?weds?\b|\bhusband\b|\bwife\b|\bwives\b|\bconsorts?\b/],
  ['engaged', /\bengaged\b|\bbetroth|\bfianc/],
  ['family', new RegExp(`\\b${KIN}\\b|\\bgrand(?:mother|father|parent|daughter|son|child)|\\bstep-?(?:mother|father|sister|brother|son|daughter|sibling)|\\bhalf-?(?:sister|brother|sibling)|\\bchild(?:ren)?\\b`)],
  ['courting', /\bdating\b|\bcourt(?:ing|ship)\b|\blovers?\b|\bsweethearts?\b|\bseeing each other\b|\bin love\b|\bromantic\b|\bromance\b|\bboyfriends?\b|\bgirlfriends?\b|\bsuitor\b|\bgoing (?:steady|out)\b|^\s*together\b|\btogether now\b|\bin an? (?:\p{L}+ )?relationship\b|\bromantically\b|\baffair\b|\bsoul-?mates?\b|\ban item\b|\blov(?:e|es|ed) each other\b|\bbeloved\b|\bparamour|\bfling\b|\bwith benefits\b|\b(?:first|on a) dates?\b/u],
  ['colleagues', /\bbusiness\b|\bcolleagues?\b|\bco-?workers?\b|\bwork(?:ing)? (?:together|relationship)\b|\bteam-?mates?\b|\bclass-?mates?\b|\bguild-?mates?\b|\bcrew\b|\bprofessional\b|\bfellow\b|\btraders?\b/],
  ['partners', /\bpartners?\b|\bcouple\b|\bliving together\b|\bmoved in together\b|\b(?:bonded|fated|true) mates\b|\bmated\b/],
  ['mentor', /\bmentor|\bteacher\b|\bstudents?\b|\bapprentice|\bdisciples?\b|\btutor|\bpupil\b|\binstructor\b|\btrain(?:er|ee)\b/],
  ['service', /\bmasters?\b|\bmistress\b|\bservants?\b|\bmaids?\b|\bbutler\b|\blords?\b|\blady\b|\bretainers?\b|\bvassals?\b|\bliege\b|\bemploy|\bboss\b|\bstaff\b|\bsubordinates?\b|\bsuperior\b|\bbodyguard\b|\bcommander\b|\bcontract(?:or|ed)?\b|\bknight and\b|\band (?:her|his|their) knight\b/],
  ['close_friends', /\b(?:close|best|dear|old|childhood|lifelong|good|trusted) friends?\b|\bfriends? since\b|\bconfidant|\binseparable\b/],
  ['friends', /\bfriend(?:s|ship)?\b|\bpals\b|\bbudd(?:y|ies)\b|\bchums\b|^\s*(?:good |best |old )?mates\b/],
  ['allies', /\ballie[sd]\b|\bally\b|\balliance\b|\bcomrades?\b|\bcompanions?\b|\ballegiance\b|\bpatrons?\b|\bpatroness\b|\bsponsors?\b|\bbenefactors?\b|\bsupporters?\b/],
  ['enemies', /\b(?:arch-?)?enem(?:y|ies)\b|\b(?:arch-?)?nemes[ie]s\b|\bfoes?\b|\bfeud|\bhatred\b/],
  ['rivals', /\b(?:arch-?)?rivals?\b|\brivalry\b|\bcompetitors?\b|\badversar/],
  ['acquaintances', /\bacquaint|\bstrangers?\b|\bneighbou?rs?\b|\bknow (?:of )?each other\b|\bjust met\b|\b(?:met|new|newly) (?:recently|met|acquainted)\b/],
];
const TONE_WORDS = [
  ['reconciling', /\breconcil|\bmaking up\b|\bmending\b|\bhealing\b|\brebuilding\b|\bthawing\b|\bbetter\b|\bimprov/],
  ['conflict', /\bconflict|\bhostil|\bfighting\b|\bbitter|\bangry\b|\bfurious\b|\bquarrel|\bat odds\b|\bat war\b|\bfeuding\b|\bhate(?:s|d|ful)?\b|\bopenly against\b/],
  ['strained', /\bstrain|\btens(?:e|er|ion|ions)\b|\buneasy\b|\bjealous|\bresentful\b|\bwary\b|\bawkward\b|\btroubled\b|\bsuspicious\b|\bfrayed\b|\bmistrust|\bworse(?:ning)?\b|\bsour(?:ed|ing)?\b|\bunhapp|\bmiserable\b|\bon the rocks\b|\bshaky\b|\bfragile\b/],
  ['distant', /\bdistant\b|\bcold(?:er|ly)?\b|\bcool(?:er|ing)?\b|\bestranged\b|\bdrift(?:ed|ing)\b|\baloof\b|\bapart\b/],
  ['warm', /\bwarm|\baffection|\bclose(?:r|st)?\b|\bloving\b|\bhapp(?:y|ier)\b|\btender\b|\bdevoted\b|\bfond(?:er)?\b|\bcaring\b|\bprotective\b|\bfriendl(?:y|ier)\b|\bloyal\b|\btrusting\b|\bplayful\b/],
  ['steady', /\bstead(?:y|ier)\b|\bstable\b|\bneutral\b|\bcalm(?:er)?\b|\bcordial\b|\bpolite\b|\brespectful\b|\bformal\b|\bnormal\b|\bgood\b|\bcivil\b|\beven\b|\bprofessional\b|\bfine\b/],
];
const pick = (table, text) => { const said = ` ${text.toLowerCase().normalize('NFC')} `; return table.find(([, pattern]) => pattern.test(said))?.[0] || ''; };
// "Former friends", "ex-colleagues", "no longer dating": the tie that was.
const PAST = /^(?:they (?:are|were) )?(?:no longer|not(?: really)?(?=.*\bany ?more\b)|formerly|former|once|previously|ex)[- ]+(.+?)(?: any ?more)?$/i;
const endedBond = bond => isLove(bond) ? 'former_partners' : bond === 'family' ? 'family' : 'acquaintances';
// Two who are in love and something else besides: "Colleagues, dating", "Couple,
// with a child". Love wins, except between relatives.
const ROMANCE = BOND_WORDS.filter(([bond]) => ['interest', 'courting', 'engaged', 'married'].includes(bond)).concat([['partners', /\bcouple\b|\bliving together\b|\bpartners in (?:love|life)\b/]]);
const RELATIVES = new RegExp(`^(?:(?:the|two|her|his|their|twin|half|step|foster|adoptive|adopted|estranged|distant|second|first|close|little|big|older|younger|blood)[- ]+)*(?:step-?|half-?|grand)?${KIN}$`, 'i');
function besides(said) {
  const love = pick(ROMANCE, said.replace(/\b(?:romantic|love) rivals?\b/gi, ' '));
  return love && !said.split(/\s*(?:[,;&/]|\b(?:and|but|also|who are)\b)\s*/i).some(part => RELATIVES.test(part)) ? love : '';
}
export function bondOf(text) {
  const said = squash(text), past = PAST.exec(said), was = past && !/^former_partners$/.test(pick(PHRASES, said)) ? pick(BOND_WORDS, past[1]) : '';
  if (was) return endedBond(was);
  // "Not dating yet" and "no romance so far" are no romance.
  if (/^(?:no|not|never|nothing)\b/i.test(said) && !/\b(?:longer|any ?more)\b/i.test(said)) return '';
  const bond = pick(BOND_WORDS, said);
  return isLove(bond) ? bond : besides(said) || bond;
}
const OPPOSITE = { warm: 'distant', steady: 'strained', reconciling: 'strained', strained: 'steady', conflict: 'steady', distant: 'steady' };
export function toneOf(text) {
  // A distant cousin and a close relative say how they are related, not how they get on.
  const said = squash(text).replace(new RegExp(`\\b(?:distant|close)(?= (?:\\p{L}+ )?${KIN}\\b)`, 'giu'), ''), not = /\b(?:no longer|not|never|less|hardly|far from)\s+(.+)$/i.exec(said), mood = not ? pick(TONE_WORDS, not[1]) : '';
  return mood ? pick(TONE_WORDS, said.slice(0, not.index)) || OPPOSITE[mood] : pick(TONE_WORDS, said);
}
// Of two moods the one that says more: "warm but strained" is strained.
const worse = (one, two) => TONE_WORDS.find(([tone]) => tone === one || tone === two)[0];
// What a tie feels like when nobody says so.
const usualTone = bond => ({ friends: 'warm', close_friends: 'warm', interest: 'warm', courting: 'warm', partners: 'warm', engaged: 'warm', married: 'warm', enemies: 'conflict', rivals: 'strained', separated: 'distant', former_partners: 'distant' }[bond] || 'steady');
// "Friends → rivals", "from friends to enemies", "once friends, now enemies": where it led.
function afterTurn(said) {
  // "Couple (from dating)" is a couple, and "Love interest (Mira → Tomas)" says whose it is.
  said = said.replace(/\s*\((?:from|was|were|previously|formerly|before|no longer|up from|after)\b[^()]*\)/gi, '').replace(/\([^()]*(?:→|⇒|[-=]+>)[^()]*\)/gu, inside => bondOf(inside) || toneOf(inside) ? inside : '').trim();
  const turn = /^.*(?:→|⇒|[-=]+>)\s*(.+)$/u.exec(said) || /^\s*from\b.+?\bto\b\s+(.+)$/i.exec(said) || /^.+?\b(?:turned(?: into)?|now|became|becoming)\b\s+(.+)$/i.exec(said);
  return turn && (bondOf(turn[1]) || toneOf(turn[1])) ? turn[1] : said;
}
// "Twin sisters, warm", "Dating · strained", "Friends (uneasy)": the tie and its tone.
export function tieOf(said) {
  const parts = afterTurn(squash(said).replace(/\b(?:step|stage) ?\d{0,2}(?:\s*[:.)–-]\s*|\s*\((?=[^()]*\)))/gi, '')).replace(/\(([^()]*)\)/g, ', $1').split(/\s*[,;·/]\s*|\s+[-–—]\s+|\s+but\s+/).map(part => part.replace(/^(?:still|now|currently)\s+(?=\S)/i, '')).filter(part => part && !/^(?:the )?(?:same(?: (?:tie|bond|as before))?|unchanged|no change|as before|still|tone)$/i.test(part));
  let tone = '';
  const rest = [];
  for (const part of parts) {
    const count = part.split(' ').length, bond = bondOf(part), mood = toneOf(part);
    // A word that is only a mood, not a name for the tie.
    if (mood && count < 5 && (!bond || (rest.length && !tone))) { tone = worse(tone, mood); continue; }
    rest.push(part);
  }
  const name = rest.join(', ').replace(/^interest$/i, 'Love interest'), bond = bondOf(name);
  return { name: clip(name.replace(/[.\s]+$/, ''), RELATIONS_LIMITS.tie), bond: bond || (name ? 'other' : ''), tone: tone || toneOf(name) };
}

// ------------------------------------------------------------------ parse --
const VERBS = { new: 'new', tie: 'new', ties: 'new', pair: 'new', relation: 'new', relationship: 'new', connection: 'new', bond: 'new', known: 'new', changed: 'changed', change: 'changed', updated: 'changed', update: 'changed', now: 'changed', 'off-screen': 'changed', offscreen: 'changed',
  learned: 'learned', learnt: 'learned', learns: 'learned', discovered: 'learned', 'found out': 'learned', revealed: 'learned', ended: 'changed', person: 'person', persons: 'person', people: 'person', about: 'person', profile: 'person', removed: 'removed', 'not true': 'removed' };
const SAID = Object.keys(VERBS).sort((a, b) => b.length - a.length).join('|');
// "New:", "New tie:", "[New]", "Changed -".
const VERB = new RegExp(`^(?:(${SAID})(?: (?:tie|relation(?:ship)?|connection|pair|bond))?\\s*:\\s*|[[(](${SAID})(?: (?:tie|relation(?:ship)?|connection|pair|bond))?[\\])]\\s*:?\\s*|(new|changed|learned|learnt|off-?screen|ended|removed|person)(?:\\s+[-–—]\\s+|\\s*\\|\\s*))(.*)$`, 'i');
const verbIn = row => { const match = VERB.exec(row); return match ? { verb: (match[1] || match[2] || match[3]).toLowerCase(), rest: match[4] } : null; };
const EMPTY = /^["'“”([]*(?:none|nothing\b.{0,40}|no (?:one|changes?|ties|new|updates?)\b.{0,60}|unchanged|n\/a|[-–—]+|\.+)[.!]?["'”)\]]*$/i;
const NO_VALUE = /^["'“”([]*(?:none|unknown|not (?:known|stated|given|recorded|specified)\b.{0,40}|n\/a|unspecified|same|unchanged|[-–—]+|\?+|…|\.+)[.!]?["'”)\]]*$/i;
const PLACEHOLDER = /^(?:step(?:, tone)?|step as .{1,60} now knows it(?:, tone)?|how they met and what draws them to each other|who they are|name|name \(.*\)|their tie|tone|bond|…|\.{3}|what connects them|what happened|the reason|what .{1,60} found out|yes or no)$/i;
const LABELS = [
  ['tie', /^(?:tie|bond|step|stage|relation(?:ship)?|status|now|type)$/], ['tone', /^(?:tone|mood|feeling|atmosphere)$/], ['summary', /^(?:what(?: happened| connects them| (?:they|he|she|.{1,40}) (?:found out|learned|learns))?|summary|details?|description|state|note)$/],
  ['why', /^(?:why|reason|cause|because)$/], ['when', /^(?:when|since|date|time)$/], ['how', /^(?:how|source|learned (?:from|how|by|through))$/],
];
const labelOf = raw => { const said = squash(raw).toLowerCase(); return LABELS.find(([, pattern]) => pattern.test(said))?.[0] || (/(?<![\p{L}])(?:knows?|knew|known|aware|unaware|unknown|visible|public|secret|hidden|off-?screen|witnessed|saw)(?![\p{L}])/u.test(said) && said.length < 60 ? 'knows' : ''); };
// Who knows of it. Only what plainly says that the player's character does
// counts as known: "only Ram knows" and "nobody knows" do not, and a sentence
// about what somebody else knows says nothing about them.
const SELF = '\ue000', KNOWS = '(?:knows?|knew|known|aware|saw|seen|witnessed|heard|told|learned|learnt|noticed|informed|present|there|found out)';
const PLAIN = new Set(`${SELF} know knows knew known aware unaware unknown saw seen witnessed told heard informed found out there present been visible public publicly openly open secret hidden off screen offscreen off-screen yes no not never yet nothing true false it this that of about to from by is isn't are was were wasn't does doesn't doesnt do did didn't didnt has have hasn't still already now fully only the a knowledge common who anyone everyone everybody nobody none one all but except and`.split(' '));
const DENIED = /\b(?:no|not|never|nothing|unknown|unaware|secret|hidden|off-?screen|false|nobody|none|dont|doesnt|didnt|isnt|wasnt)\b|n['’]t\b/;
const HEDGED = /\b(?:cannot|can|could|might|may|would|will|should|must|suspects?|guess(?:es)?|unsure|maybe|perhaps|if|until|unless|soon|later|before|without)\b/;
function selfIn(text, names) {
  const raw = squash(text).replace(/[’‘`]/g, "'"), letter = '[\\p{L}\\p{N}-]';
  let said = raw;
  if (names.length) {
    const any = names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    // A word of the player's name next to somebody else's is a relative ("Lena
    // Moreno"), and a small "will" in a sentence is no Will.
    said = raw.replace(new RegExp(`(?<!${letter})(?:${any})(?: (?:${any}))*(?!'s|${letter})`, 'giu'), (word, at) => {
      const before = /(\S+) $/.exec(raw.slice(0, at))?.[1] || '', after = /^ ([\p{L}'-]+)/u.exec(raw.slice(at + word.length))?.[1] || '';
      const other = near => /^\p{Lu}/u.test(near) && !/[,;:&()/]$/.test(near) && !PLAIN.has(near.toLowerCase()) && !/^(?:does|can|to|yes|no)$/i.test(near) && !nameParts(`${near} X`).titled;
      if (other(before) || other(after)) return word;
      return /^\p{Ll}/u.test(word) && before && !/^(?:to|by|from|only|does|but|except|and|&)$/i.test(before) ? word : SELF;
    });
  }
  said = said.toLowerCase().replace(/\b(?:the |your )?(?:main character|player character|character|player|protagonist|user|mc|pc)\b|\byou\b|\{\{user\}\}/g, SELF);
  return squash(said.replaceAll(SELF, ` ${SELF} `));
}
const tokensOf = said => said.split(/[^\p{L}\p{N}'\ue000-]+/u).filter(Boolean), othersIn = said => tokensOf(said).filter(word => !PLAIN.has(word));
function plainly(said) {
  const self = said.includes(SELF);
  if (new RegExp(`\\b(?:but|except(?: for)?|besides|other than|than) ${SELF}`).test(said)) return /\b(?:nobody|no one|none|nothing)\b/.test(said);
  if (/\bonly\b/.test(said) && !self) return false;
  if (DENIED.test(said)) return false;
  if (HEDGED.test(said)) return null;
  if (/\b(?:everyone|everybody|common knowledge)\b|^all$/.test(said)) return true;
  const others = othersIn(said).length > 0, verb = new RegExp(`${SELF}[^,;.]{0,40}\\b${KNOWS}\\b|\\b${KNOWS}\\b(?: (?:to|by))? ${SELF}`).test(said);
  if (self) return verb ? true : others ? null : true;
  return others ? null : new RegExp(`\\b(?:${KNOWS}|visible|public(?:ly)?|open(?:ly)?|yes|true)\\b`).test(said) ? true : null;
}
// "Subaru knows: yes", with its label, or a part that stands alone. Null when it does not say.
function knowsFrom(value, label, names) {
  const said = selfIn(value, names);
  if (!label) return plainly(said);
  const about = selfIn(label, names), hides = /\b(?:secret|hidden|off-?screen)\b/.test(about), lead = /^[✓✔✅]/u.test(said) ? 'yes' : /^\W*(yes|y|true|fully|no|n|false|not|never|nothing|unknown|nobody|none)(?![\p{L}'’])/u.exec(said)?.[1] || '', yes = /^(?:yes|y|true|fully)$/.test(lead);
  // What is said of somebody else.
  if (!about.includes(SELF) && othersIn(about).length) return null;
  const frame = /\b(?:nobody|no one|none|everyone|everybody|only)\b/.test(about) || DENIED.test(about) ? plainly(about) : true;
  if (frame === false) return hides && lead && !yes ? true : lead && !yes ? null : false;
  if (frame === null) return null;
  if (lead) return yes ? !(/\bonly\b/.test(said) && !said.includes(SELF)) : false;
  // "Who knows: Rem, Subaru" is a list; "he saw it" goes on about the player.
  if (/\b(?:who|to|by)\b/.test(about) && said.split(/\s*(?:,|&|\+|\/|\band\b)\s*/).includes(SELF) && !DENIED.test(said) && !HEDGED.test(said) && !/\b(?:but|except|only)\b/.test(said)) return true;
  if (about.includes(SELF) && /^(?:he|she|they|i) (?:was|were|has|have|had|saw|heard|witnessed|overheard|learned|learnt|noticed)\b/.test(said) && !DENIED.test(said) && !HEDGED.test(said)) return true;
  const result = plainly(said);
  return result === true && othersIn(said).length && !said.includes(SELF) && !/\b(?:everyone|everybody)\b/.test(said) ? null : result;
}
// A part that only says who knows, not what is so.
function saysWhoKnows(part, names) {
  const said = selfIn(part, names).replace(/[.!]+$/, '');
  if (!/(?:^|[^\p{L}])(?:knows?|known|aware|unaware|unknown|secret|hidden|off-?screen|public|saw|seen|witnessed|visible|told|heard|there|present|found|informed|knowledge)(?![\p{L}])/u.test(said)) return false;
  return !othersIn(said).length || /^(?:only )?[^,.;]{1,40}? (?:knows?|(?:is|are) (?:un)?aware|doesn't know|does not know)(?: (?:it|this|of it|of this|about it|about this|yet))?$/.test(said) || /^(?:un)?known (?:only )?to [^,.;]{1,40}$/.test(said);
}
const selfKnows = (part, names) => { const said = selfIn(part, names); return new RegExp(`^${SELF} (?:now |already )?(?:knows|saw|heard|witnessed|overheard)\\b`).test(said) && !DENIED.test(said); };
// The words a line may use for the player's character.
export function playerWords(user, aliases = []) {
  const all = [user, ...list(aliases)].filter(name => typeof name === 'string' && name.trim()).slice(0, 9).flatMap(name => [squash(name).toLowerCase().replace(/[’‘`]/g, "'"), ...nameParts(name).core.filter(word => word.length > 1)]);
  return [...new Set(all)].sort((a, b) => b.length - a.length);
}
const unmark = text => String(text ?? '').replace(/\*+|`+|__+/g, '').replace(/(^|[\s([|])_+(?=\S)/g, '$1').replace(/(\S)_+(?=[\s:.,)\]|]|$)/g, '$1');
const cleanName = text => squash(text).replace(/^\[([^\]]+)\]$/, '$1').replace(/^["“”'‘’]+|["“”'‘’]+$/g, '').replace(/(?<!\b(?:jr|sr))\.+$/i, '').replace(/^the\s+(?=\p{Ll})/u, '').trim();
function personOf(text) {
  // "Mira (smith (15))" has its brackets inside the role.
  const match = /^(.+?)\s*\(([^()]*)\)\s*$/.exec(squash(text)) ?? /^([^()]+?)\s*\((.+)\)\s*$/.exec(squash(text)), name = cleanName(match ? match[1] : text), role = match ? clip(match[2], RELATIONS_LIMITS.role) : '';
  return { name, role: NO_VALUE.test(role) || PLACEHOLDER.test(role) || /^(?:role|who they are)$/i.test(role) ? '' : upper(role) };
}
// "Rem & Ram", "Doran (stall owner's son) and Lissa", "Rem, Ram and Frederica".
function peopleOf(said) {
  // "Mira, innkeeper & Tomas, smith": what somebody is, behind each name.
  const sides = squash(said).split(/\s*(?:&|↔)\s*/);
  if (sides.length === 2) said = sides.map(side => side.replace(/^(\p{Lu}[^,()–—]*?)(?:,|\s+[-–—])\s+(?=\p{Ll})(?!(?:and|und|et|y|e|i|och|og|и|та|with)\s)([^()]+)$/u, '$1 ($2)')).join(' & ');
  // "Rem, the maid" and "Tom Holt, Jr." are one person each.
  const parts = [], text = squash(said).replace(/,\s*((?:jr|sr|jnr|snr|esq)\b\.?|(?:ii|iii|iv)\b)/gi, ' $1').replace(/(?<!\)),\s+((?:the|an?|his|her|their)\s+[^,&|()↔/+]{2,60}?)(?=\s*(?:,|&|↔|\/|\+|$|\s(?:and|with)\s))/gi, ' ($1)');
  let depth = 0, from = 0, read = 0;
  const separators = /\s*(?:<?[-–—=]*>|[↔⇄→⇒➔⟶⟷×♥❤♡💕💞💗💘💖💍;]\uFE0F?|&|\+|\/)\s*|\s*,?\s+(?:and|with|vs\.?|x)\s+|\s*,\s*|\s+[-–—]\s+/giu;
  const marks = [...text.matchAll(separators)];
  for (const mark of marks) {
    for (; read < mark.index; read++) depth += text[read] === '(' ? 1 : text[read] === ')' ? -1 : 0;
    if (depth > 0) continue;
    parts.push(text.slice(from, mark.index)); from = mark.index + mark[0].length;
  }
  parts.push(text.slice(from));
  // "Rem und Ram", "Rem y Ram", when nothing else parts them.
  if (parts.length === 1) { const other = /^(\p{Lu}[^()]*?)\s+(?:und|et|y|e|i|och|og|и|та)\s+(\p{Lu}[^()]*)$/u.exec(text); if (other) return [other[1], other[2]].map(personOf); }
  return parts.map(personOf);
}
// "Mira & unknown": nobody yet.
const SOMEBODY = /^(?:some(?:one|body|\s(?:man|woman))(?: (?:new|else))?|(?:a |an )?(?:new|another|other|unknown|unnamed|undisclosed) (?:person|one|face|man|woman|character)|who (?:they|he|she) (?:are|is))$/i;
const namesFit = people => people.length > 1 && people.length < 4 && people.every(({ name }) => /\p{L}/u.test(name) && !name.includes(':') && !isNobody(name) && !SOMEBODY.test(name) && name.length <= RELATIONS_LIMITS.name && !PLACEHOLDER.test(name) && name.split(' ').length < 7);
const looksPair = text => { const people = peopleOf(text); return namesFit(people) && !tieOf(text).tone && !isLove(bondOf(text)) && people.every(({ name }) => /^[\p{Lu}\p{Lo}]/u.test(name) && name.split(' ').length < 5); };
const alone = row => { const verb = verbIn(row), parts = (verb?.rest ?? '').split('|'); return !!verb && VERBS[verb.verb] !== 'person' && parts.length < 4 && namesFit(peopleOf(parts[0])); };
function rowsOf(body) {
  const rows = [];
  for (const raw of body.replace(/\r\n?/g, '\n').replace(/：/g, ':').replace(/｜/g, '|').split('\n')) {
    const row = squash(unmark(raw.slice(0, RELATIONS_LIMITS.row).replace(/<[^<>]*>/g, '').replace(/^\s*(?:(?:[-*•+–—]|\d{1,2}[.)])\s+)+/, ''))).replace(/^\|\s*/, '');
    if (!row) continue;
    // "Tone: warm" on a line of its own belongs to the pair above it.
    const label = /^(\p{L}[^:|]{0,60}?)\s*:/u.exec(row), verb = verbIn(row);
    if (rows.length && label && (labelOf(label[1]) || (/^(?:likes?|loves|dislikes?|hates?|wants?|wishes|hopes?|goals?|values?|nature|personality|character)$/i.test(label[1]) && /^(?:persons?|people|about|profile)\b/i.test(rows.at(-1)))) && !(verb && namesFit(peopleOf(verb.rest.split('|')[0])) && !(labelOf(verb.verb) === 'tie' && !/[&↔]/u.test(verb.rest) && tieOf(verb.rest.split('|')[0]).tone + bondOf(verb.rest.split('|')[0]))) && !EMPTY.test(row)) rows[rows.length - 1] += ` | ${row}`;
    // Under "New: Mira & Tomas", what they are and what happened, on lines without a name for them.
    else if (rows.length && !verb && !row.includes('|') && alone(rows.at(-1)) && !EMPTY.test(row) && !saysNoNews(row) && !looksPair(row.split(/\s*:\s*/)[0])) rows[rows.length - 1] += ` | ${row}`;
    else rows.push(row);
  }
  return rows;
}
// "Person: Fiona (baker) | Likes: … | Dislikes: … | Wants: …": what they are like.
const TRAITS = ['Likes', 'Dislikes', 'Wants', 'Nature'];
// A trait begins the line or follows a bar, a comma, a dash or the like.
const TRAIT = /(^|[|,;:.–—-]\s*|\s+[-–—]\s+)(?:(likes?|loves|dislikes?|hates?|wants?|wishes(?: for)?|hopes?(?: for)?|goals?|values?|nature|personality|character)\s*:\s*|(likes|loves|dislikes|hates|wants|wishes for|hopes for)\s+)(?=\S)/gi;
const traitOf = word => /^(?:dis|hate)/i.test(word) ? 'Dislikes' : /^(?:like|love)/i.test(word) ? 'Likes' : /^(?:want|wish|hope|goal)/i.test(word) ? 'Wants' : 'Nature';
export const traitsIn = note => { const found = {}; for (const part of String(note ?? '').split(/(?=\b(?:Likes|Dislikes|Wants|Nature): )/)) { const match = /^(Likes|Dislikes|Wants|Nature): (.+)$/s.exec(part.trim()); if (match) found[match[1]] = match[2].replace(/[.\s]+$/, ''); else if (part.trim()) found[''] = part.trim(); } return found; };
const noteOf = traits => [traits[''], ...TRAITS.filter(name => traits[name]).map(name => `${name}: ${traits[name]}.`)].filter(Boolean).join(' ');
function personOp(rest) {
  const marks = [...rest.matchAll(TRAIT)], traits = {}, lead = squash((marks.length ? rest.slice(0, marks[0].index) : rest).split('|')[0]).replace(/[\s:,;–—-]+$/, '');
  marks.forEach((mark, n) => { const value = squash(rest.slice(mark.index + mark[0].length, marks[n + 1]?.index).split('|').filter((part, at) => !at || !/^\s*\p{L}[^:]{0,60}:/u.test(part)).join(', ')).replace(/\s+,/g, ',').replace(/^[\s,.]+|[\s,.;]+$/g, ''); if (value && !NO_VALUE.test(value) && !PLACEHOLDER.test(value)) traits[traitOf(mark[2] || mark[3])] ||= clip(value, 90); });
  const pair = lead.includes('&') ? peopleOf(lead) : [], role = pair.length ? null : /^([^,()]+),\s*(.+)$/.exec(lead), all = pair.length > 1 ? pair : [personOf(role ? `${role[1]} (${role[2]})` : lead)];
  return all.filter(who => /\p{L}/u.test(who.name) && !PLACEHOLDER.test(who.name) && who.name.length <= RELATIONS_LIMITS.name && who.name.split(' ').length < 7 && (Object.keys(traits).length || who.role)).map(who => ({ op: 'person', a: who, traits: { ...traits } }));
}
// "New couple: Mira & Tomas", "Engaged: Mira & Tomas": the step in place of the word for the line.
const STEP_HEAD = /^(?:(new|changed?|updated?|now)\s+)?(love interests?|interest|crush|couple|dating|courting|romance|engaged|engagement|married|marriage|separated|broken up|breakup)\s*:\s*([^|]+)(.*)$/i, LIKES = /(?:^|[|:;]\s*)(?:likes?|dislikes?|wants?)\s*:/i;
const STEP_NAMES = { engagement: 'engaged', marriage: 'married', romance: 'dating', breakup: 'broken up', crush: 'crush' };
// "Kei learned that Mira & Tomas are dating" as the line it stands for.
function plainHead(row, names) {
  const step = STEP_HEAD.exec(row);
  if (step && namesFit(peopleOf(step[3]))) { const next = squash(step[4].split('|')[1] ?? ''); return `${step[1] || 'New'}: ${step[3].trim()} | ${isLove(bondOf(next)) ? next : STEP_NAMES[step[2].toLowerCase()] || step[2]}${isLove(bondOf(next)) ? step[4].replace(/^\s*\|[^|]*/, '') : ` ${step[4]}`}`; }
  const self = names.length ? `${names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}|` : '';
  return row.replace(new RegExp(`^(?:learned\\s*:\\s*)?(?:${self}you)(?: (?:${self}you))*\\s+(?:now |has |just |also )?(?:learned|learnt|learns|found out|finds out|discovered|heard|noticed|saw)\\b\\s*(?:that|about|of|how)?\\s*:?\\s*(?=\\S)`, 'i'), 'Learned: ');
}
// What stands with the names and is no part of them: "… & Hanna are engaged", "… & Hanna (now engaged)", "… and Hanna's romance".
function tieAmong(people, parts) {
  const last = people.at(-1);
  if (people.length < 2) return;
  last.name = last.name.replace(/['’]s? (?:relationship|romance|love|love story|bond|affair|marriage|engagement|courtship|connection)$/i, '');
  const said = /^(.{2,60}?)\s+(?:are|is|were|was|have been|has been|got|became)\s+(?:both |now |secretly |already |finally |still )*(.+)$/iu.exec(last.name);
  if (said) { last.name = said[1]; parts.unshift(isLove(tieOf(said[2]).bond) ? said[2] : `They are ${said[2]}`); }
  const role = last.role, rest = parts.slice(0, 2).some(part => isLove(tieOf(part).bond));
  if (role && !rest && people.slice(0, -1).every(person => !person.role) && isLove(tieOf(role).bond) && !/['’]s?\b|\b(?:of|to|once|ex|widow|for)\b/i.test(role)) { last.role = ''; parts.unshift(role.replace(/^now /i, '')); }
}
function relationOps(body, dropped, names) {
  const ops = [];
  let none = false;
  for (const told of rowsOf(body)) {
    const row = plainHead(told, names);
    if (EMPTY.test(row) || saysNoNews(row.replace(/^new\s*:\s*/i, ''))) { none = true; continue; }
    const match = verbIn(row), op = match ? VERBS[match.verb] : 'new';
    let rest = match ? match.rest : row;
    // "New:" over a list of them.
    if (match && !rest.trim()) continue;
    // "Rowan | Likes: rain | …" is a Person line without its word.
    if (op === 'person' || !match && LIKES.test(row) && !namesFit(peopleOf(row.split('|')[0]))) { ops.push(...personOp(op === 'person' ? rest : rest.replace(/^([^|:]{1,80}):\s*(?=\p{L}+:)/u, '$1 | '))); continue; }
    // "Rem and Ram: Family, warm | …", without bars after the names.
    if (!match || !rest.split('|')[0].includes('&') || /^[^|]*:/.test(rest)) { const pair = /^([^:|]{3,170}?)\s*:\s*(.+)$/.exec(rest); if (pair && namesFit(peopleOf(pair[1])) && !labelOf(pair[1])) rest = `${pair[1]} | ${pair[2]}`; }
    // Words left in the brackets or quotes of a form that was filled in.
    let parts = rest.replace(/\[([^[\]|]*)\]/g, '$1').split('|').map(part => squash(part).replace(/^["“]([^"“”]*)["”][.]?$/, '$1'));
    if (EMPTY.test(parts[0]) && parts.length < 3) { none = true; continue; }
    // No bars at all: "Mira & Tomas — couple, warm — she likes his hands", or sentences after the names.
    if (parts.length === 1) { const cut = parts[0].split(/\s+[–—-]\s+|\s*;\s*/); if (cut.length > 1 && namesFit(peopleOf(cut[0]))) parts = cut; }
    if (parts.length === 2) parts = [parts[0], ...parts[1].split(/\s+[–—]\s+|\s*;\s*|(?<=\p{Ll}{2})\.\s+(?=\p{Lu})/u)];
    // "Engaged, warm: he proposed on the bridge".
    const headed = /^([^:]{3,40}):\s+(.+)$/.exec(parts[1] ?? '');
    if (headed && !labelOf(headed[1]) && isLove(tieOf(headed[1]).bond)) parts.splice(1, 1, headed[1], headed[2]);
    const people = peopleOf(parts.shift());
    tieAmong(people, parts);
    if (people.some(person => PLACEHOLDER.test(person.name))) continue;
    if (!namesFit(people)) { if (match || parts.length) dropped.count++; continue; }
    const said = { tie: '', tone: '', summary: '', why: '', when: '', how: '', knows: /^off-?screen$/.test(match?.verb) ? false : null };
    const loose = [];
    for (const part of parts) {
      if (!part || PLACEHOLDER.test(part)) continue;
      const pair = /^([^:]{1,60}):\s*(.*)$/.exec(part), key = pair ? labelOf(pair[1]) || (/^(?:yes|no)\b/i.test(pair[2]) && selfIn(pair[1], names) === SELF ? 'knows' : '') : '', value = squash(key ? pair[2] : part);
      if (!value || PLACEHOLDER.test(value) || (key !== 'knows' && (NO_VALUE.test(value) || key !== 'tie' && saysNoNews(value)))) continue;
      if (key === 'knows') { said.knows = knowsFrom(value, pair[1], names) ?? said.knows; if (/^what\b/i.test(pair[1]) && value.split(' ').length > 2) loose.push(value); }
      else if (key) said[key] ||= value;
      else if (saysWhoKnows(value, names)) said.knows = knowsFrom(value, '', names) ?? said.knows;
      // "Kai knows Rem stole the ring" says both that they know and what is so.
      else if (selfKnows(value, names)) { said.knows ??= true; loose.push(value); }
      else {
        // "She likes him. (Kai knows)", "She likes him. Kai does not know."
        const end = /^(.+?)(?:\s*\(([^()]{3,60})\)|(?<=[.!])\s+([^.!]{3,60}))[.!]?$/.exec(value), who = end && (end[2] ?? end[3]);
        if (who && said.knows === null && saysWhoKnows(who, names)) { said.knows = knowsFrom(who, '', names); loose.push(end[1]); } else loose.push(value);
      }
    }
    // The first part names the tie, unless it reads as a sentence.
    const sentence = text => text.split(' ').length > 8 || (/[.!?]$/.test(text) && text.split(' ').length > 4) || /^(?:they|he|she|it|that|how|both|one of them)\b/i.test(text);
    // What somebody found out names the tie only when it plainly is a name for one.
    const nameOnly = text => text.split(' ').length < 6 && !!(tieOf(text).bond && bondOf(text) || (loose.length > 1 && tieOf(text).tone)) && !/^(?:his|her|their|my|an?|the)\b/i.test(text) && !/\b(?:is|are|was|were|has|have|had|owes?|told|said|saw|did|got|about|over)\b/i.test(text);
    if (!said.tie && loose.length && !(sentence(loose[0]) || (op === 'learned' && !nameOnly(loose[0])))) said.tie = loose.shift();
    if (!said.tone && loose.length > 1 && loose[0].split(' ').length < 4 && toneOf(loose[0]) && !bondOf(loose[0])) said.tone = loose.shift();
    if (!said.summary && loose.length) said.summary = loose.shift();
    if (op === 'learned') said.summary = plainHead(said.summary, names).replace(/^Learned: (?=\S)/, '');
    // "They are secretly engaged" says what they are.
    const plain = op === 'learned' && !said.tie ? /^(?:that )?(?:they|the two(?: of them)?|both)\b.{0,30}?\b(?:are|were|got|have been|became)\b(.{0,60})/i.exec(said.summary)?.[1] || /^(?:that )?(?:he|she|\p{Lu}[\p{L}'’-]+) (?:is|was) (?:(?:his|her|their|\p{Lu}[\p{L}-]+['’]s) )(\p{L}+(?: \p{L}+)?)/u.exec(said.summary)?.[1] || '' : '';
    if (plain && bondOf(plain)) said.found = bondOf(plain);
    const tie = tieOf(said.tie), mood = said.tone ? toneOf(said.tone) : '';
    if (op !== 'learned' && op !== 'removed' && !tie.bond && !tie.tone && !mood && !said.summary) { if (parts.some(part => NO_VALUE.test(part) || saysNoNews(part))) none = true; else dropped.count++; continue; }
    const fields = { tie: tie.name, bond: tie.bond, tone: mood || tie.tone, summary: clip(said.summary, RELATIONS_LIMITS.summary), why: clip(said.why, RELATIONS_LIMITS.why), when: clip(said.when, RELATIONS_LIMITS.when), how: clip(said.how, RELATIONS_LIMITS.why), knows: said.knows, ...(said.found ? { found: said.found } : {}), ...(match?.verb === 'ended' ? { ended: true } : {}) };
    for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) ops.push({ op, a: people[i], b: people[j], ...fields });
  }
  return { ops, none };
}
// names: what the player's character is called (playerWords), to tell what they know.
export function parseRelationsReply(text, names = []) {
  const located = locateHiddenBlocks(text);
  const found = located?.found.filter(item => item.name === 'Relations_Update') ?? [];
  const blocks = namedBlocks(text);
  if (!found.length && !blocks.length) return null;
  for (const block of found) {
    const dropped = { count: 0 }, { ops, none } = relationOps(block.body, dropped, names);
    if (ops.length || dropped.count || none) blocks.push({ ops: ops.slice(0, RELATIONS_LIMITS.ops), dropped: dropped.count, raw: located.source.slice(block.start, block.end) });
  }
  return blocks.length ? { blocks, ops: blocks.flatMap(block => block.ops), dropped: blocks.reduce((sum, block) => sum + block.dropped, 0) } : null;
}
// One entry for each block of a reply. Only what the story said and when it was sent.
export function relationsReplyEntries(message, parsed, index) {
  const seen = new Map(), sent = stamp(message?.send_date);
  return (parsed?.blocks || []).map(block => {
    const n = seen.get(block.raw) || 0;
    seen.set(block.raw, n + 1);
    return { key: replyKey('n', message, n ? `${block.raw}#${n}` : block.raw), index, sent, ops: block.ops, dropped: block.dropped };
  });
}

// ------------------------------------------------------------- projection --
const hash = text => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0; return h.toString(36); };
function freeId(prefix, seed, taken) { const base = `${prefix}_${hash(seed)}`; let id = base; for (let n = 2; taken.has(id); n++) id = `${base}_${n}`; return id; }
const wordsIn = text => new Set(fold(text).split(' ').filter(word => word.length > 2));
// Which tie says more about two people, for one that is only named again.
const WEIGHT = { former_partners: 1, interest: 2, separated: 3, courting: 4, partners: 5, engaged: 6, married: 7 };
const outranks = (next, before) => WEIGHT[next] > WEIGHT[before] || ['separated', 'former_partners'].includes(next);
// The same news in slightly different words.
function alike(a, b) {
  const one = wordsIn(a), two = wordsIn(b);
  if (!one.size || !two.size) return fold(a) === fold(b);
  const shared = [...one].filter(word => two.has(word)).length;
  return shared / Math.min(one.size, two.size) >= .7;
}
const SOUR = new Set(['conflict', 'distant', 'strained']);
// Whether what somebody found out is about this moment: "they had a quarrel" and
// "They quarrelled at night". Names and small words say nothing about that.
const SMALL = new Set('that they them their there these those this with from have been were about told tell heard said says learn found after when what which whom into over each other between both some more than then still very just also only does because would could will shall'.split(' '));
const matters = (text, names) => { const skip = new Set(fold(names).split(' ')); return new Set(fold(text).split(' ').filter(word => word.length > 3 && !SMALL.has(word) && !skip.has(word)).map(word => word.slice(0, 5))); };
function sameMatter(said, known, names) {
  const one = matters(said, names), two = matters(known, names);
  if (!one.size || !two.size) return alike(said, known);
  return [...one].filter(word => two.has(word)).length / Math.min(one.size, two.size) >= .5;
}
// Whether somebody is described as a child: by their age, or by what they are.
// "Mother of two children", "children's teacher" and "minor noble" are grown up.
const COUNT = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen'], NUMBER = `(\\d{1,5}|(?<!\\b(?:(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand|hundred and|thousand and)[- ])(?:${COUNT.join('|')}))`;
const AGES = [new RegExp(`\\b${NUMBER}[- ]?(?:years?|yrs?)[- ]?old\\b`, 'i'), new RegExp(`\\b${NUMBER}[- ]?(?:yo\\b|y/o\\b|y\\.o\\.|years? of age\\b)`, 'i'), new RegExp(`\\bage[ds]?\\s*:?\\s*(?:about |around |only |just )?${NUMBER}\\b`, 'i'), new RegExp(`\\b(?:boy|girl|child|kid|lad|lass) of (?:about |around |only |just )?${NUMBER}\\b`, 'i'), new RegExp(`\\b(?:turn(?:s|ed|ing)|going on)\\s+${NUMBER}\\b`, 'i'), new RegExp(`(?:^|[,;(]\\s*)${NUMBER}(?: years?| ?[fm])?\\s*(?=$|[,;)])`, 'i')];
const KIDS = /^(?:child|children|kids?|toddlers?|infants?|new-?borns?|baby|babies|boys?|girls?|minors?|teens?|teenagers?|adolescents?|pre-?teens?|tweens?|youngsters?|juveniles?|school-?(?:girl|boy|child|kid)s?|lads?|lass(?:ie)?s?|urchins?|kiddos?|pupils?|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d{1,2}(?:st|nd|rd|th))-?graders?)$/i;
const YOUNG = /\bunderaged?\b|\b(?:early|mid|late)[- ]teens\b|\bpre-?schoolers?\b|\bschool-?aged?\b|\bteen-?aged?\b(?! years)|\bin (?:his|her|their) (?:early |late |mid-?)?teens\b|\b(?:high|middle|elementary|primary|secondary|grade)[- ]?school(?:er|ers|[- ](?:student|pupil|girl|boy|kid|freshman|senior|junior|sophomore)s?)\b/i;
const NOT_GROWN = /\bnot (?:yet |quite |even )*(?:an? )?(?:adult|grown|of age)\b/i;
const LOOKS = /\b(?:looks?|looking|appears?|appearance|resembles?|body|form)\b.{0,30}\b(?:child|kid|girl|boy|toddler|teen(?:ager)?)\b|\bchild-?(?:sized|bodied)\b/i;
// Asked for everyone after every reply, and the answer never changes.
const judged = new Map();
function minor(role, nature = '') {
  const key = `${role}\n${nature}`;
  if (!judged.has(key)) { if (judged.size > 2000) judged.clear(); judged.set(key, isMinor(role, nature)); }
  return judged.get(key);
}
function isMinor(role, nature) {
  const said = plainText(squash(role)), more = plainText(squash(nature)), all = `${said}; ${more}`;
  if (LOOKS.test(all) || looksChild(all) || NOT_GROWN.test(all)) return true;
  let grown = false;
  for (const phrase of [...said.replace(/\by\/o\b/gi, 'yo').split(/[;/]/), more]) for (const pattern of AGES) {
    const match = pattern.exec(phrase), age = match ? COUNT.indexOf(match[1].toLowerCase()) + 1 || Number(match[1]) : 0;
    // "Mother of a five-year-old", "with a son of twelve": somebody else's age.
    if (!age || /\b(?:of|with|to|for)\s+(?:an?|her|his|their|two|three|the)\b[^,;]*$/i.test(phrase.slice(0, match.index))) continue;
    if (age < 18) return true;
    grown = true;
  }
  for (const age of [...agesIn(said), ...agesIn(more)]) { if (age < 18) return true; grown = true; }
  if (grown || /\b(?:adult|grown)\b/i.test(all) || saysAdult(all)) return false;
  const heads = text => text.split(/[,;/.]/).map(part => squash(part).split(/\s+(?:of|to|for|with|who|whom|whose|that|in|at|from|than|and|on|by|behind|as|d['’]une?|\d{1,2}$)(?:\s+|$)/i)[0]);
  if (heads(all).some(part => YOUNG.test(part)) || /\bin (?:his|her|their) (?:early |late |mid-?)?teens\b/i.test(all)) return true;
  return heads(said).some(part => KIDS.test(part.split(' ').at(-1)) && !/^(?:not|no longer|hardly)\b/i.test(part) && !/\b(?:only|eldest|oldest|youngest|first-?born|second|third|middle|adopted|illegitimate|bastard|foster|love) child$/i.test(part))
    || heads(more).some(part => /^(?:an? |the )?(?:little |young |small |mere )?(?:child|kid|boy|girl|teen(?:ager)?|minor|toddler|schoolgirl|schoolboy)$/i.test(part)) || saysChild(said) || saysChild(more, { whole: true });
}
// A name says it in brackets, "Mira (15)", or is only a word for a child: "The boy", "Schoolgirl".
const minorName = name => { const said = plainText(squash(name)), note = /\((.+)\)/.exec(said)?.[1]; return !!note && minor(note) || KIDS.test(said) || YOUNG.test(said) || /^(?:the|an?)\s/i.test(said) && minor(said); };
// Everyone the family records and the World State know to be under 18, by name.
export function youngPeople(values, cast = values?.['world.cast']) {
  const members = list(values?.['familyTree.bots']).flatMap(bot => list(bot?.members)).filter(member => member && !['user', 'pet'].includes(member.kind) && typeof member.profile?.age === 'string');
  return [...new Set([...members.filter(({ name, profile: { age } }) => minor(age) || youngerThanOne(age) || minorName(name)), ...list(cast).filter(person => person && minorName(person.name))]
    .map(person => person.name).filter(name => typeof name === 'string' && name.trim()))];
}
// Told of a pair, the character learns who the two are, but not this.
const KINSHIP = /['’]s\s|\b(?:wife|husband|spouse|lover|mistress|fianc|betrothed|widow|mother|father|pregnant|expecting|unborn|ex-|partner|girlfriend|boyfriend|heir)/i;
// "Adult basket maker" answers the age rule; the page needs only the trade.
const trade = role => { const rest = role.replace(/^(?:an? )?(?:adult|grown-?up)[\s,;]+(?=\p{L})/iu, ''); return rest === role || minor(rest) ? role : upper(rest); };
const plainRole = role => !SECRET_ROLE.test(role) && !KINSHIP.test(role);
// A role like this is not for the player's character to see before they learn of it.
const SECRET_ROLE = /\b(?:secret|hidden|sp(?:y|ies)|assassin|kill|murder|traitor|impost[oe]r|undercover|disguise|agent|informant|sent (?:to|by|for)|hired|conspir|cult|in truth|actually|posing|pretend)/i;
// The records of a chat with the replies' reports on top.
// An entry that only says what somebody is called now reports nothing about couples.
export const namesOnly = reply => list(reply?.ops).length > 0 && reply.ops.every(op => op?.op === 'named');
export function projectRelations(stored, replies, { absorbed = [], user = '', aliases = [], met = [], partners = [], young = [], timeAt = null } = {}) {
  const data = normalizeRelationshipData(stored && typeof stored === 'object' ? stored : {}), all = list(replies), skip = takenIn(absorbed, all);
  const view = { data, knowledge: {}, changed: {}, seen: all.some(reply => reply && !namesOnly(reply)) || list(absorbed).length > 0, dropped: 0, lastUpdate: null, lastSaid: null, others: 0, lastTime: '', skipped: [] };
  const players = [...new Set([user, ...list(aliases)].filter(name => typeof name === 'string' && name.trim()))].slice(0, 9);
  const skipped = (what, at, name) => { if (view.skipped.length < 40) view.skipped.push({ what, at, name }); };
  const actor = id => data.actors.find(item => item.id === id), removed = () => list(data.removed);
  // Friends, relatives, a lord and his maid: written down once, but no romance. They go.
  const kept = data.connections.map(onlyLove).filter(Boolean);
  if (kept.length < data.connections.length || kept.some((link, n) => link !== data.connections[n])) {
    const stays = new Set(kept.flatMap(link => [link.aId, link.bId])), left = new Set(data.connections.flatMap(link => [link.aId, link.bId]).filter(id => !stays.has(id)));
    data.connections = kept;
    data.actors = data.actors.filter(item => !left.has(item.id));
  }
  const isPlayer = name => isPlayerName(name, [user]) || players.some(player => { const { how, weak, marked } = compareNames(name, player); return !!how && !weak && !marked && !(how === 'longer' && isHouseName(fold(player), [name, ...data.actors.map(item => item.name)])); });
  // Who a name means: null when nobody yet, false when it could be several.
  function find(name) {
    const said = fold(name), exact = data.actors.find(item => fold(item.name) === said);
    if (exact) return exact;
    const hits = data.actors.map(item => ({ item, ...compareNames(name, item.name) })).filter(hit => hit.how && !hit.weak && !(hit.marked && hit.how === 'longer')), same = hits.filter(hit => hit.how === 'same'), found = same.length ? same : hits;
    return found.length === 1 ? found[0].item : found.length ? false : null;
  }
  const between = (a, b) => data.connections.find(item => (item.aId === a && item.bId === b) || (item.aId === b && item.bId === a));
  const alone = id => !data.connections.some(link => link.aId === id || link.bId === id);
  // World truth: the newest state that is no discovery.
  const truth = connection => connection.events.findLast(event => event.kind !== 'discovery') ?? connection.baseline;
  const revision = connection => connection.events.findLast(event => event.kind !== 'discovery')?.sequence ?? 0;
  const knownRevision = connection => connection.events.reduce((most, event) => event.visibility === 'known' ? Math.max(most, event.asOf) : most, connection.baseline.visibility === 'known' ? 0 : -1);
  const when = (op, index) => { let time = op.when; if (!time) { try { time = typeof timeAt === 'function' ? timeAt(index) || '' : ''; } catch { time = ''; } } return clip(time, RELATIONSHIP_LIMITS.storyTime) || `Reply ${index + 1}`; };
  function person({ name, role: said }, reply, seen) {
    const role = said && trade(said);
    const found = find(name);
    if (found) {
      if (found.origin === 'story') {
        const { how, marked } = compareNames(name, found.name);
        const before = { name: found.seen?.name ?? found.name, role: found.seen?.role ?? found.role };
        if (how === 'longer' && !marked) found.name = clip(name, RELATIONSHIP_LIMITS.name);
        if (role && !found.role) found.role = role;
        // A line the character does not know of may say more about somebody than they know.
        const shown = seen ? { name: compareNames(name, before.name).how === 'longer' ? clip(name, RELATIONSHIP_LIMITS.name) : before.name, role: before.role || role || (plainRole(found.role) ? found.role : '') } : before;
        if (shown.name !== found.name || shown.role !== found.role) found.seen = shown; else delete found.seen;
      }
      return found;
    }
    if (found === false) { skipped('unclear', reply.index + 1, name); return null; }
    if (data.actors.length >= RELATIONSHIP_LIMITS.actors) {
      // Somebody the story brought in who has no tie left makes room.
      const idle = data.actors.findIndex(item => item.origin === 'story' && alone(item.id) && !removed().some(mark => mark.startsWith('tie:') && mark.includes(item.id)));
      if (idle < 0) { skipped('full', reply.index + 1, name); return null; }
      data.actors.splice(idle, 1);
    }
    const added = { id: freeId('a', `${reply.key}|${fold(name)}`, new Set(data.actors.map(item => item.id))), name: clip(name, RELATIONSHIP_LIMITS.name), role: role || '', note: '', origin: 'story', ...(role && !seen ? { seen: { name: clip(name, RELATIONSHIP_LIMITS.name), role: '' } } : {}) };
    data.actors.push(added);
    return added;
  }
  // The moment the character knows best: what the Known view shows.
  const knownMoment = connection => connection.events.reduce((best, event) => event.visibility === 'known' && event.asOf >= (best?.asOf ?? 0) ? event : best, connection.baseline.visibility === 'known' ? { asOf: 0, state: connection.baseline.state } : null);
  // A full journal lets go of the story's oldest entry, unseen ones first, and
  // never of what is so now or of what the character knows.
  function room(connection) {
    if (connection.events.length < RELATIONSHIP_LIMITS.events) return true;
    const best = knownMoment(connection), kept = new Set([revision(connection), best?.asOf]), mine = connection.events.filter(event => event.id.startsWith('e_') && event !== best && (event.kind === 'discovery' || !kept.has(event.sequence)));
    const told = new Set(connection.events.filter(event => event.kind === 'discovery').map(event => event.asOf));
    const oldest = mine.find(event => event.visibility === 'offscreen' && !told.has(event.sequence)) || mine[0];
    if (!oldest) return false;
    connection.events = connection.events.filter(event => event !== oldest && !(oldest.kind !== 'discovery' && event.kind === 'discovery' && event.asOf === oldest.sequence));
    return true;
  }
  function record(connection, event, reply, n) {
    if (!room(connection)) { skipped('journal', reply.index + 1, pairName(connection)); return false; }
    const sequence = Math.max(0, ...connection.events.map(item => item.sequence)) + 1;
    connection.events.push({ id: freeId('e', `${reply.key}|${n}`, new Set(connection.events.map(item => item.id))), sequence, asOf: event.kind === 'discovery' ? event.asOf : sequence, kind: event.kind, visibility: event.visibility, storyTime: event.storyTime, source: event.source, title: event.title, summary: event.summary, why: event.why || '', state: event.state });
    return true;
  }
  const pairName = connection => `${actor(connection.aId)?.name} and ${actor(connection.bId)?.name}`;
  function apply(op, reply, n) {
    const at = reply.index + 1;
    if (isPlayer(op.a.name) || isPlayer(op.b.name)) { view.dropped++; return; }
    if (fold(op.a.name) === fold(op.b.name)) { view.dropped++; return; }
    if (op.op === 'removed') {
      const a = find(op.a.name), b = find(op.b.name), link = a && b && between(a.id, b.id);
      // The story takes back only what it wrote itself.
      if (!link || link.origin !== 'story' || link.events.some(event => !event.id.startsWith('e_'))) return;
      data.connections = data.connections.filter(item => item !== link);
      data.actors = data.actors.filter(item => !(item.origin === 'story' && [a.id, b.id].includes(item.id) && alone(item.id)));
      view.lastUpdate = at;
      return;
    }
    const gone = name => !find(name) && removed().some(mark => isRemoved(mark, name));
    if (gone(op.a.name) || gone(op.b.name)) return;
    const knownPair = (() => { const a = find(op.a.name), b = find(op.b.name); return a && b ? between(a.id, b.id) : null; })();
    if (!knownPair && data.connections.length >= RELATIONSHIP_LIMITS.connections) { skipped('full', at, `${op.a.name} and ${op.b.name}`); return; }
    // Love interests and couples only. Friends, sisters or a lord and his maid are left out.
    if (!knownPair && !isLove(op.bond || op.found)) { view.others++; return; }
    if (op.op === 'learned' && op.bond && !isLove(op.bond)) { view.others++; return; }
    const no = forbidden(op, knownPair);
    if (no) { skipped(no, at, `${op.a.name} and ${op.b.name}`); return; }
    const told = op.knows === true || op.op === 'learned', a = person(op.a, reply, told), b = a && person(op.b, reply, told);
    if (!a || !b || a === b) { if (a && b) skipped('unclear', at, op.b.name); return; }
    const link = between(a.id, b.id), time = when(op, reply.index), source = `Reply ${at}`;
    const done = item => { view.lastUpdate = at; view.changed[item.id] = reply.index; };
    if (!link) {
      if (removed().includes(removedTie(a.id, b.id))) return;
      const bond = op.ended ? 'former_partners' : isLove(op.bond) ? op.bond : op.found;
      const state = { bond, tone: op.tone || usualTone(bond), summary: upper(op.summary || op.tie || `${relationshipLabel({ bond })}.`), ...(named(op) && !op.ended ? { tie: named(op) } : {}) };
      data.connections.push({ id: freeId('c', `${reply.key}|${n}`, new Set(data.connections.map(item => item.id))), aId: a.id, bId: b.id, origin: 'story', note: op.why, baseline: { visibility: told ? 'known' : 'offscreen', storyTime: time, source: op.how ? clip(`${source}: ${op.how}`, RELATIONSHIP_LIMITS.source) : source, state }, events: [] });
      done(data.connections.at(-1));
      return;
    }
    // What the character finds out, in the line's own words: a newer secret
    // between the two is not given away with it.
    function discover(state, asOf) {
      if (record(link, { kind: 'discovery', asOf, visibility: 'known', storyTime: time, source: op.how ? clip(`${source}: ${op.how}`, RELATIONSHIP_LIMITS.source) : source, title: 'Your character found out', summary: upper(op.summary || op.how || `About ${pairName(link)}.`), state }, reply, n)) done(link);
    }
    const now = truth(link), before = now.state, known = knownMoment(link), called = op.bond === 'other' ? named(op) : '', said = op.bond && op.bond !== 'other' ? op.bond : op.op === 'learned' ? op.found || '' : '';
    const after = moved(op, before, now === link.baseline ? link.origin !== 'story' : !now.id.startsWith('e_'));
    const differs = after.bond !== before.bond || after.tone !== before.tone, renamed = (after.tie || '') !== (before.tie || '');
    const news = !!op.summary && !after.yours && !alike(op.summary, before.summary) && !link.events.some(event => alike(op.summary, event.summary));
    delete after.yours;
    if (op.op === 'learned' || (!differs && !(op.op === 'changed' && renamed) && (!news || (op.op === 'new' && !known && op.knows === true)))) {
      // The same tie under a better name.
      if (op.op !== 'learned' && renamed && link.origin === 'story' && !before.tie) { before.tie = after.tie; view.lastUpdate = at; }
      if (op.op !== 'learned' && op.knows !== true) return;
      const moments = [{ sequence: 0, state: link.baseline.state }, ...link.events.filter(event => event.kind !== 'discovery')].filter(moment => moment.sequence >= Math.max(0, known?.asOf ?? 0));
      const names = [op.a.name, op.b.name, user, ...players].join(' ');
      let hit = op.summary ? moments.findLast(moment => sameMatter(op.summary, moment.state.summary, names)) : null;
      if (hit && said && hit.state.bond !== said) hit = null;
      if (!hit && said) {
        const fits = test => moments.findLastIndex(moment => moment.state.bond === said && test(moment.state.tone));
        let index = op.tone ? fits(tone => tone === op.tone) : -1;
        if (index < 0 && op.tone) index = fits(tone => SOUR.has(tone) === SOUR.has(op.tone));
        // Without a word on how things stand between them, only since when it is so.
        if (index < 0) { index = moments.findLastIndex(moment => moment.state.bond === said); while (index > 0 && moments[index - 1].state.bond === said) index--; }
        hit = moments[index] || null;
      }
      if (!hit && called) hit = moments.findLast(moment => fold(moment.state.tie) === fold(called)) || null;
      if (!hit && !said && op.tone && !called) hit = moments.findLast(moment => moment.state.tone === op.tone) || null;
      // An older step they never knew of, found out late.
      if (!hit && op.op === 'learned' && said) hit = [{ sequence: 0, state: link.baseline.state }, ...link.events.filter(event => event.kind !== 'discovery')].findLast(moment => moment.state.bond === said) || null;
      // Found out, and nothing here says so yet: then it is news to the records too.
      if (!hit && (said || called) && op.op === 'learned') return apply({ ...op, op: 'changed', bond: said || op.bond, knows: true }, reply, n);
      const words = op.summary ? upper(op.summary) : '';
      if (hit) {
        const same = hit.sequence <= (known?.asOf ?? -1), tie = said || called || hit.state.bond === 'family' || !op.summary || sameMatter(op.summary, hit.state.summary, names) ? named(op) || hit.state.tie || '' : '';
        if (same && (!words || alike(words, known.state.summary))) return;
        const state = { bond: hit.state.bond, tone: hit.state.tone, ...(tie ? { tie } : {}) };
        return discover({ ...state, summary: words || `${relationshipLabel(state)}.` }, hit.sequence);
      }
      if (!words && !op.how) return;
      if (!known || alike(words || op.how, known.state.summary)) return;
      return discover({ ...known.state, ...(op.tone ? { tone: op.tone } : {}), summary: words || upper(op.how) }, Math.max(0, known?.asOf ?? 0));
    }
    const state = { ...after, summary: upper(op.summary || before.summary) };
    // The character sees what happens, but the line does not say what else is between
    // them: something they do not know stays unknown.
    const believed = known?.state, bondSaid = said === after.bond || (!!called && after.tie === called), toneSecret = !op.tone && after.tone === before.tone && (believed?.bond === after.bond ? after.tone !== believed.tone : ['strained', 'conflict', 'distant', 'reconciling'].includes(after.tone) && after.tone !== usualTone(after.bond));
    const blind = op.knows === true && ((after.bond !== believed?.bond && !bondSaid) || toneSecret);
    if (!record(link, { kind: changeKind(before, state), visibility: op.knows === true && !blind ? 'known' : 'offscreen', storyTime: time, source, title: upper(changeTitle(before, state)), summary: op.summary ? state.summary : `${relationshipLabel(state)}.`, why: op.why, state }, reply, n)) return;
    done(link);
    // Seen together, but not as what they are to each other: that stays unknown.
    if (blind && (bondSaid || believed)) {
      const tie = bondSaid ? after.tie : believed?.tie;
      discover({ bond: bondSaid ? after.bond : believed.bond, tone: op.tone || believed?.tone || 'steady', ...(tie ? { tie } : {}), summary: op.summary ? state.summary : believed?.summary || 'Something changed between them.' }, revision(link));
    }
  }
  function describe({ a: { name, role }, traits }) {
    const found = find(name);
    if (!found) return;
    if (role && !found.role) { found.role = trade(role); if (found.origin === 'story') found.seen = { name: found.seen?.name ?? found.name, role: '' }; }
    const before = traitsIn(found.note);
    if (found.origin === 'story' || !found.note) { found.note = clip(noteOf({ ...before, ...traits }), RELATIONS_LIMITS.note); return; }
    // What you wrote about somebody yourself stays as it is; only what is missing is added, while there is room.
    for (const name of TRAITS) { const more = `${found.note} ${name}: ${traits[name]}.`; if (traits[name] && !before[name] && more.length <= RELATIONS_LIMITS.note) found.note = more; }
  }
  // Love is for adults, and somebody who is with the player's character does not
  // fall for someone else out of sight. Such a line is left out.
  const taken = new Set(list(partners).filter(name => typeof name === 'string' && name.trim()));
  // young: names the other records of the chat hold as under 18, worked out only when somebody is asked for.
  const youths = new Map();
  let children = null;
  function isYouth(name) {
    if (!youths.has(name)) { children ??= list(typeof young === 'function' ? young() : young); youths.set(name, minorName(name) || children.some(child => { const { how, weak, marked } = compareNames(name, child); return fold(child) === fold(name) || (!!how && !weak && !marked); })); }
    return youths.get(name);
  }
  const isYoung = item => !!item && (minor(item.role, `${traitsIn(item.note).Nature || ''}; ${traitsIn(item.note)[''] || ''}`) || isYouth(item.name));
  function forbidden(op, link) {
    if (!isLove(op.bond || op.found)) return '';
    for (const side of [op.a, op.b]) {
      const item = find(side.name) || null;
      if (minor(side.role) || isYouth(side.name) || isYoung(item)) return 'young';
      if (!link && taken.size && (isRivalPartner(side.name, taken) || (item && isRivalPartner(item.name, taken)))) return 'partner';
    }
    return '';
  }
  // Told only later that somebody is a child: the story's own romance goes.
  function onlyAdults() {
    const wrong = data.connections.filter(link => link.origin === 'story' && link.events.every(event => event.id.startsWith('e_')) && (isYoung(actor(link.aId)) || isYoung(actor(link.bId))));
    if (!wrong.length) return;
    const left = new Set(wrong.flatMap(link => [link.aId, link.bId]));
    data.connections = data.connections.filter(link => !wrong.includes(link));
    data.actors = data.actors.filter(item => !(item.origin === 'story' && left.has(item.id) && alone(item.id)));
  }
  // What a line makes of a pair that is already there. Said again with "New" it
  // only fills in, and what you put right yourself stays until something changes it.
  function moved(op, before, yours) {
    const name = named(op), keep = { bond: before.bond, tone: before.tone, ...(before.tie ? { tie: before.tie } : {}) }, again = op.op === 'new';
    if (yours && again) return { ...keep, yours: true };
    let bond = before.bond, tie = before.tie || '', tone = op.tone;
    // "Changed: friends" is the end of a romance.
    if (bond !== 'former_partners' && (op.ended || (!again && ['friends', 'close_friends', 'acquaintances', 'enemies', 'rivals'].includes(op.bond)))) {
      tie = bond === 'interest' ? 'Feelings faded' : ''; bond = 'former_partners';
      if (!tone || tone === before.tone) tone = ['enemies', 'rivals'].includes(op.bond) ? 'conflict' : 'distant';
    } else if (isLove(op.bond) && op.bond !== bond) {
      if (!again || outranks(op.bond, bond)) { bond = op.bond; tie = name; }
    } else if (isLove(op.bond) && name && (!tie || !again)) tie = name;
    if (!tone) {
      const usual = usualTone(bond);
      tone = bond !== before.bond && usual !== 'steady' && SOUR.has(usual) !== SOUR.has(before.tone) ? usual : before.tone;
    }
    return { bond, tone, ...(tie ? { tie } : {}) };
  }
  // The tie as the story names it, when that says more than the plain bond.
  // Somebody known by a description got a name. When both stand here, their ties move to one of them.
  function callThem({ name, to }) {
    if (typeof name !== 'string' || typeof to !== 'string' || isPlayer(name) || isPlayer(to)) return;
    const person = data.actors.find(item => fold(item.name) === fold(name)), other = find(to) || null;
    if (!person || person.origin !== 'story') return;
    if (!other || other === person) { person.name = clip(to, RELATIONSHIP_LIMITS.name); if (person.seen) person.seen = { ...person.seen, name: person.name }; return; }
    const links = data.connections.filter(link => link.aId === person.id || link.bId === person.id);
    if (links.some(link => { const far = link.aId === person.id ? link.bId : link.aId; return far === other.id || between(other.id, far); })) return;
    for (const link of links) if (link.aId === person.id) link.aId = other.id; else link.bId = other.id;
    if (!other.note && person.note) other.note = person.note;
    if (!other.role && person.role) other.role = person.role;
    data.actors.splice(data.actors.indexOf(person), 1);
  }
  const named = op => op.tie && fold(op.tie) !== fold(relationshipLabel({ bond: op.bond })) && op.tie.length <= RELATIONSHIP_LIMITS.tie ? upper(op.tie) : '';
  const text = (value, max) => typeof value === 'string' ? clip(value, max) : '';
  const clean = raw => raw?.op === 'person' ? typeof raw.a?.name === 'string' ? { op: 'person', a: { name: raw.a.name, role: text(raw.a.role, RELATIONS_LIMITS.role) }, traits: Object.fromEntries(TRAITS.filter(name => typeof raw.traits?.[name] === 'string' && raw.traits[name].trim()).map(name => [name, text(raw.traits[name], 90)])) } : null : raw && typeof raw.op === 'string' && raw.a && raw.b && typeof raw.a.name === 'string' && typeof raw.b.name === 'string' ? { op: raw.op, a: { name: raw.a.name, role: text(raw.a.role, RELATIONS_LIMITS.role) }, b: { name: raw.b.name, role: text(raw.b.role, RELATIONS_LIMITS.role) }, tie: text(raw.tie, RELATIONS_LIMITS.tie), bond: text(raw.bond, 40), found: text(raw.found, 40), ended: raw.ended === true, tone: text(raw.tone, 40),
    summary: text(raw.summary, RELATIONS_LIMITS.summary), why: text(raw.why, RELATIONS_LIMITS.why), when: text(raw.when, RELATIONS_LIMITS.when), how: text(raw.how, RELATIONS_LIMITS.why), knows: raw.knows === true ? true : raw.knows === false ? false : null } : null;
  for (const reply of all) {
    if (!reply || skip.has(reply.key) || !Array.isArray(reply.ops) || !Number.isSafeInteger(reply.index) || reply.index < 0) continue;
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) view.dropped += reply.dropped;
    for (const op of reply.ops) if (op?.op === 'named') callThem(op);
    const ops = reply.ops.map(op => op?.op === 'named' ? null : clean(op));
    ops.forEach((op, n) => { if (op && op.op !== 'person') apply(op, reply, n); });
    // What somebody is like, once the pair they are in is there.
    for (const op of ops) if (op?.op === 'person') describe(op);
    onlyAdults();
  }
  view.young = data.actors.filter(isYoung).map(item => item.id);
  // Whom the character has met or heard of: World State and Bonds know the first, a known tie tells the second.
  const known = new Set(data.connections.filter(link => knownRevision(link) >= 0).flatMap(link => [link.aId, link.bId])), seen = new Set(list(met).map(fold));
  for (const item of data.actors) view.knowledge[item.id] = seen.has(fold(item.name)) || list(met).some(name => { const { how, weak, marked } = compareNames(name, item.name); return !!how && !weak && !marked; }) ? 'met' : known.has(item.id) ? 'heard_of' : 'unknown';
  // When something was last written about them: by a reply, also one already taken in, or by you.
  const last = all.findLast(reply => reply && Number.isSafeInteger(reply.index) && reply.index >= 0 && !namesOnly(reply));
  if (last) { view.lastSaid = last.index + 1; view.lastTime = when({}, last.index); }
  for (const link of data.connections) if (link.origin !== 'example') {
    const time = truth(link).storyTime, gap = view.lastTime ? daysBetween(pointOf(view.lastTime), pointOf(time)) : 1;
    if (time && (gap > 0 || (gap === null && !last))) view.lastTime = time;
  }
  return view;
}

// ----------------------------------------------------------------- prompt --
const dot = text => text.endsWith('…') ? text : `${text}.`;
const stripped = text => squash(text).replace(/[.;\s]+$/, '');
export function relationsPrompt(view, { user = '', tracking = true, family = false, notebook = false, near = [], now = '', silence = 0, regulars = null } = {}) {
  const who = squash(user) || '{{user}}', overview = relationshipView({ values: { 'npcRelations.data': view.data } }), known = new Map(relationshipView({ values: { 'npcRelations.data': view.data } }, 'known').connections.map(item => [item.id, item]));
  const young = id => view.young.includes(id);
  const links = overview.connections.filter(item => item.origin !== 'example' && !young(item.aId) && !young(item.bId));
  if (!links.length && !tracking) return '';
  const people = new Map(overview.actors.map(item => [item.id, item])), close = new Set(list(near).map(fold)), here = id => close.has(fold(people.get(id)?.name));
  const rank = item => (here(item.aId) ? 1 : 0) + (here(item.bId) ? 1 : 0);
  const order = links.map((item, n) => ({ item, n, rank: rank(item) })).sort((a, b) => b.rank - a.rank || (view.changed[b.item.id] ?? -1) - (view.changed[a.item.id] ?? -1) || b.n - a.n).map(entry => entry.item);
  const toneName = tone => ({ conflict: 'in conflict' }[tone] || tone), told = state => `${clip(relationshipLabel(state), 60)}, ${toneName(state.tone)}`;
  const out = ['<Current_Relations>'], today = now ? pointOf(now) : null, ago = time => today && time ? daysBetween(pointOf(time), today) : null;
  if (links.length) {
    out.push(`Love interests and couples among the people around ${who}, as they stand now:`);
    let used = 0;
    order.some((item, n) => {
      const a = people.get(item.aId), b = people.get(item.bId), full = n < RELATIONS_LIMITS.full || rank(item) > 0;
      const name = person => `${clip(person.name, 60)}${full && person.role ? ` (${clip(person.role, 60)})` : ''}`;
      const seen = known.get(item.id), stale = seen && (seen.current.bond !== item.current.bond || seen.current.tone !== item.current.tone);
      const hidden = unseen(view.data, item.id), newest = !!hidden && hidden.sequence === revisionOf(view.data, item.id), words = seen && fold(seen.current.summary) !== fold(relationshipLabel(seen.current)) && !alike(seen.current.summary, item.current.summary) && !(newest === false && sameMatter(seen.current.summary, item.current.summary, `${a.name} ${b.name} ${who}`)) ? clip(stripped(seen.current.summary), 110) : '';
      const secret = !seen ? ` ${who} does not know.` : stale && seen.current.bond === 'other' && !seen.current.tie && words ? ` ${who} knows only: ${dot(words)}` : stale ? ` ${who} still believes: ${dot(`${told(seen.current)}${full && words ? `. ${words}` : ''}`)}` : newest ? ` ${who} does not know ${dot(`this${words ? `, only: ${words}` : ''}`)}`
        : full && hidden && !alike(hidden.summary, item.current.summary) ? ` ${who} does not know: ${dot(clip(stripped(hidden.summary), 110))}` : full && words ? ` ${who} knows: ${dot(words)}` : '';
      const summary = full && fold(item.current.summary) !== fold(relationshipLabel(item.current)) ? ` ${dot(clip(stripped(item.current.summary), 150))}` : '';
      const step = bondSince(view.data, item.id), days = ago(step.time), since = days > 0 ? `, for ${step.already ? 'at least ' : ''}${days} ${days === 1 ? 'day' : 'days'}` : days === 0 && !step.already ? ', since today' : '';
      const line = `- ${name(a)} and ${name(b)}: ${told(item.current)}${since}.${summary}${secret}`;
      if (used + line.length > RELATIONS_LIMITS.prompt) { out.push(`- ${order.length - n} more, not in this scene.`); return true; }
      used += line.length; out.push(line); return false;
    });
    const driven = order.flatMap(item => [item.aId, item.bId]).filter((id, n, all) => all.indexOf(id) === n && people.get(id).note).slice(0, 8);
    if (driven.length) out.push('', 'What they are like:', ...driven.map(id => `- ${clip(people.get(id).name, 60)}: ${clip(people.get(id).note, 260)}`));
    out.push('', 'Rules:', `- Let this show only when a scene gives a reason: a ring, a name that slips, a bad mood. What ${who} does not know stays out of ${who}'s sight until they see or hear it.`);
  }
  if (tracking) {
    const where = `${BLOCK_PLACEMENT}`, days = ago(view.lastTime);
    const first = !links.length && !view.seen && !list(view.data.removed).length;
    // Story time makes these lives move, never the clock on the wall.
    const alive = links.filter(item => item.current.bond !== 'former_partners').length;
    let quiet = !first && (days !== null ? days >= RELATIONS_LIMITS.quietDays || (days >= 1 && silence >= RELATIONS_LIMITS.quietReplies) : silence >= RELATIONS_LIMITS.quietReplies);
    // Who keeps coming back is worked out only when it is asked for.
    const regular = first || (quiet && alive < RELATIONS_LIMITS.pairs) ? list(typeof regulars === 'function' ? regulars() : regulars).slice(0, 8).map(name => clip(name, 40)) : [], one = regular.length ? `one of those who keep coming back (${regular.join(', ')})` : 'somebody who keeps coming back';
    if (quiet && !alive && !regular.length) quiet = false;
    if (first) out.push(`Some people around ${who} have love lives of their own, and nothing is written down about them yet. In this reply only, add the hidden block below ${where}. Write down, on a New line each, up to three love interests or couples among them that the card, the lore or the scenes so far already give. ${regular.length ? `If there are none, let ${one} have met a new person out of ${who}'s sight and taken an interest in them.` : 'If there are none, write "New: none".'}`);
    else if (!links.length) out.push(`No love interest or couple is written down yet among the people around ${who}.`);
    out.push(`- This is about romance and nothing else: love interests, boyfriends and girlfriends, husbands and wives. Never write down friendships, family, work or any other tie.`,
      `- The steps are ${LOVE_STEPS.map(id => relationshipLabel({ bond: id }).toLowerCase()).join(', ')}; two people can also be separated or broken up. They take one step at a time, with days or weeks of story time between two steps, and only when what they like, want and live through carries it. Couples also quarrel over real things, cool off, make up or part, and an interest may not be returned.`,
      `- Adults only, never relatives, and never somebody who is with ${who} or in love with ${who}. What the card and the lore say about somebody's heart counts.`);
    if (quiet) {
      const steps = 'two of them spent time together, gave a gift, had a talk, quarrelled, made up, took one step or parted', meets = `${one} met a new person and took an interest in them`;
      out.push(`- ${days > 0 ? `Nothing was written about their love lives for ${days} ${days === 1 ? 'day' : 'days'}.` : 'Nothing was written about their love lives for a while.'} With this reply, write down one small, believable thing that happened out of ${who}'s sight since then: ${[alive ? steps : '', alive < RELATIONS_LIMITS.pairs ? meets : ''].filter(Boolean).join('; or ')}. It stays out of the scene.`);
    }
    if (alive >= RELATIONS_LIMITS.enough) out.push('- There are enough of them: start no new romance unless the scene does.');
    if (!first) out.push(`- ${quiet ? 'Report it' : `Report ${where}, only when this reply starts or moves such a romance, lets ${who} find out about one, or skips three days or more. Their lives went on in that time, so one small, believable thing happened out of ${who}'s sight, ${[alive ? 'between two of them' : '', alive < RELATIONS_LIMITS.pairs ? 'between somebody who keeps coming back and a new person they take an interest in' : ''].filter(Boolean).join(', or ')}`}${quiet ? ` ${where}` : ''}:`);
    out.push('<!--<Relations_Update>', `New: Name (who they are) & Name (who they are) | Step, tone | How they met and what draws them to each other | ${who} knows: yes or no`,
      ...(links.length ? [`Changed: Name & Name | Step, tone | What happened | Why: the reason | ${who} knows: yes or no`, `Learned: Name & Name | Step as ${who} now knows it, tone | What ${who} found out | How: …`] : []), 'Person: Name | Likes: … | Dislikes: … | Wants: …', '</Relations_Update>-->',
      `- The tone is one of: warm, steady, strained, in conflict, distant, reconciling. "${who} knows" is yes only for what ${who} saw or was told, never for what only others know. A Person line once for each of them, and when it changes.`,
      `- One of the two keeps coming back in this story, such as ${who}'s friends and relatives; the other may be a new person with a name, a job and a place of their own. No passers-by, never ${who}, and nothing that is not a romance.${family ? ` Couples inside ${who}'s own family belong in Family_Update; a relative's wedding ${who} knows of goes there too.` : ''}${notebook ? ' A truth kept in the notebook is not copied here.' : ''}`);
  }
  out.push('</Current_Relations>');
  return out.join('\n');
}
const connectionIn = (data, id) => data.connections.find(item => item.id === id);
// When the present step began. A couple that was one already when the story first told of
// them has been so for longer than that.
export function stepBegan(data, id) {
  const { baseline, events } = connectionIn(data, id), moments = [baseline, ...events.filter(event => event.kind !== 'discovery')];
  let first = moments.length - 1;
  while (first > 0 && moments[first - 1].state.bond === moments[first].state.bond) first--;
  return moments[first];
}
const bondSince = (data, id) => { const { baseline, origin } = connectionIn(data, id), began = stepBegan(data, id); return { time: began.storyTime, already: began === baseline && alreadySo(origin, baseline.state) }; };
const revisionOf = (data, id) => connectionIn(data, id).events.findLast(event => event.kind !== 'discovery')?.sequence ?? 0;
// The newest change the character neither saw nor found out about.
const unseen = (data, id) => { const { events } = connectionIn(data, id); return events.findLast(event => event.kind !== 'discovery' && event.visibility === 'offscreen' && !events.some(other => other.kind === 'discovery' && other.asOf === event.sequence)); };

// -------------------------------------------------------------- workspace --
let fetched = null, memo = null;
export function relationsHost(state) {
  if (!state?.nativeMode || !state.host) return { read: false, replies: [], aliases: [], user: '', times: {}, now: '', near: [], partners: [], young: [], silence: 0, regulars: [] };
  // The host is asked once for everything drawn in one go.
  if (fetched?.host !== state.host) {
    let read = null;
    try { read = state.host.relations ?? null; } catch { read = null; }
    fetched = { host: state.host, read: Array.isArray(read?.replies), replies: list(read?.replies), aliases: list(read?.aliases), user: typeof read?.user === 'string' ? read.user.trim() : '', times: read?.times && typeof read.times === 'object' ? read.times : {}, now: typeof read?.now === 'string' ? read.now : '', near: list(read?.near), partners: list(read?.partners), young: list(read?.young), silence: Number.isSafeInteger(read?.silence) ? read.silence : 0, regulars: typeof read?.regulars === 'function' ? read.regulars : list(read?.regulars) };
    queueMicrotask(() => { fetched = null; });
  }
  return fetched;
}
export function relationsProjection(state, met = []) {
  const v = state?.values || {}, { replies, aliases, user, partners: told, young } = relationsHost(state), used = relationsTracking(v) ? replies : null, partners = told.length ? told : [...rivalPlayerPartners(v)];
  const parts = [v['npcRelations.before'], v['npcRelations.data'], v['npcRelations.absorbed'], used, user, aliases.join('|'), met.join('|'), partners.join('|'), young.join('|'), v['familyTree.bots'], v['world.cast']];
  if (memo && memo.parts.every((part, index) => part === parts[index])) return memo.view;
  const view = relationsWith(state, used, met, partners);
  memo = { parts, view };
  return view;
}
function relationsWith(state, used, met, partners) {
  const { read, replies, aliases, user, times, young } = relationsHost(state), v = relationsSince(state?.values || {}, read ? replies : null);
  return projectRelations(v['npcRelations.data'], used, { absorbed: v['npcRelations.absorbed'], user, aliases, met, partners, young: () => [...young, ...youngPeople(v)], timeAt: index => typeof times[index] === 'string' ? times[index] : '' });
}
// Your own change starts from everything the story reported so far. Those
// replies then count once, even after a swipe.
export function relationsTakeIn(state, met = []) {
  const { read, replies, partners: told } = relationsHost(state), v = state.values, partners = told.length ? told : [...rivalPlayerPartners(v)], patch = { 'npcRelations.data': structuredClone(relationsProjection(state, met).data) };
  return { ...takeReplies(v, 'npcRelations', read && relationsTracking(v) ? replies : null, some => ({ 'npcRelations.data': relationsWith(state, some, met, partners).data }), RELATIONS_ABSORBED_MAX), ...patch };
}
// Takes a record out. What you remove by hand leaves a mark, so that the story does not bring it back.
export function withoutRelation(data, target) {
  const plan = planRelationshipRemoval(data, target), next = removeRelationshipRecord(data, target), gone = data.connections.find(item => target.kind === 'connection' && item.id === target.id);
  const marks = [...plan.actors.map(actor => removedPerson(actor.name)), ...(gone ? [removedTie(gone.aId, gone.bId)] : [])];
  // Somebody the story brought in only for a tie to the one you removed goes along.
  if (plan.actors.length) next.actors = next.actors.filter(actor => actor.origin !== 'story' || next.connections.some(item => [item.aId, item.bId].includes(actor.id)) || list(next.removed).some(mark => mark.startsWith('tie:') && mark.includes(actor.id))
    || !data.connections.some(item => [item.aId, item.bId].includes(actor.id)));
  return marks.length ? { ...next, removed: [...new Set([...list(next.removed), ...marks])].slice(-RELATIONSHIP_LIMITS.removed) } : next;
}
// Somebody or a tie you add yourself is welcome again.
export function welcomeRelation(data, names, tie = '') {
  const removed = list(data.removed).filter(mark => mark !== tie && !names.some(name => isRemoved(mark, name))), { removed: gone, ...rest } = data;
  return removed.length ? { ...rest, removed } : rest;
}
