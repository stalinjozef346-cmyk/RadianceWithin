// Fame & Infamy in the story: what groups of people have heard about the
// player. Each story reply receives it, and may report a deed that got around,
// a rumor, news, a bounty, a public role or tie, and how far any of them
// spread, in a hidden <Fame_Update> block. This module reads those lines and
// projects them over the stored records, the way Abilities and Quests do.
//
// A group is a place, a faction or a circle, never one person: how one person
// feels is kept by Bonds. The records themselves, and the rules for what may
// count as known, live in reputation-model.js. Nothing here touches the DOM,
// so the same code runs in the workspace and in the host.
import { BLOCK_PLACEMENT, locateHiddenBlocks, plainWidth, replyKey, takenIn } from './reply-blocks.js';
import { REPUTATION_LIMITS, normalizeReputationAudiences, normalizeReputationRecords, reputationView } from './reputation-model.js';
import { isNobody, plainRow, saysNoNews, spelledSum } from './loose-lines.js';
import { isPlayerName, wealthEntries } from './world-model.js';
import { namesOf, withAlso } from './story-names.js';

export const FAME_KEY = /^f[0-9a-f]{16}$/;
export const FAME_ABSORBED_MAX = 20000;
export const FAME_LIMITS = Object.freeze({ ops: 24, perLine: 6, prompt: 6000, perGroup: 6, about: 180, log: 8, reason: 200, line: 12000 });
export const fameDefaults = Object.freeze({
  'reputation.enabled': true, 'reputation.tracking': true, 'reputation.filled': true,
  'reputation.absorbed': Object.freeze([]), 'reputation.tailIndex': -1, 'reputation.tailKeys': Object.freeze([]),
});

const squash = text => String(text ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim();
const clip = (text, max) => { const clean = squash(text); return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean; };
const fold = text => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[’']s\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const words = text => fold(text).split(' ').filter(Boolean);
const stem = word => word.length > 3 ? word.replace(/(?:ies)$/, 'y').replace(/(?<!s)s$/, '') : word;

// ----------------------------------------------------------------- groups --
// Words that say only that a group is a group: "Arlam villagers" is "the people of Arlam Village".
const GENERIC = new Set(['the', 'a', 'an', 'of', 'in', 'at', 'from', 'and', 'all', 'whole', 'village', 'villager', 'resident', 'people', 'folk', 'townsfolk', 'townspeople', 'town', 'city',
  'citizen', 'inhabitant', 'local', 'community', 'member', 'staff', 'household', 'servant', 'general', 'every', 'everyone', 'public',
  'crowd', 'market', 'square', 'onlooker', 'bystander', 'passerby', 'passersby', 'witness', 'witnesse', 'shopper']);
const core = name => words(name).map(stem).filter(word => !GENERIC.has(word));
const PUBLIC = /^(?:everyone|everybody|(?:the )?(?:general )?public|(?:the )?(?:whole )?world|(?:all )?people|strangers)$/i;
const FACTION = /\b(?:guild|order|knights?|watch|church|cult|clan|faction|army|company|house|family|families|court|council|guards?|bandits?|gang|crew|syndicate|academy|school|police|agency|union|party|camp|corps|merchants?|nobles?|nobility|temple|tribe|militia|adventurers?)\b/i;
const PLACE = /\b(?:village|villagers|town|townsfolk|townspeople|city|capital|residents|citizens|mansion|manor|castle|kingdom|empire|district|market|street|slums?|port|harbou?r|island|province|region|country|inn|tavern|public)\b/i;
export const groupKind = name => FACTION.test(name) ? 'faction' : PLACE.test(name) ? 'place' : 'circle';
export function sameGroup(a, b) {
  if (fold(a) === fold(b)) return true;
  const x = core(a), y = core(b);
  return x.length > 0 && y.length > 0 && x.join(' ') === y.join(' ');
}
// "Petra" is Petra Leyte and "Natsuki Subaru" is Subaru, while "Emilia's camp" is nobody's name.
export function isOneOf(name, people) {
  const said = words(name);
  if (!said.length) return false;
  if (people.some(other => fold(other) === said.join(' '))) return true;
  if (FACTION.test(name) || PLACE.test(name)) return false;
  const proper = said.length > 1 && !/[’']s\b/.test(name) && squash(name).split(' ').every(word => /^\p{Lu}/u.test(word));
  return people.some(other => { const theirs = words(other); return said.every(word => word.length > 2 && theirs.includes(word)) || (proper && theirs.length === 1 && said.includes(theirs[0])); });
}
// By the name shown first, and then by every name a joined group has.
const isGroup = (item, name) => namesOf(item).some(own => sameGroup(own, name));
function findGroup(audiences, name) {
  const exact = audiences.find(item => fold(item.name) === fold(name)) ?? audiences.find(item => namesOf(item).some(own => fold(own) === fold(name))) ?? audiences.find(item => sameGroup(item.name, name)) ?? audiences.find(item => isGroup(item, name));
  if (exact) return exact;
  // "The mansion servants" when only one mansion is known, but never the citizens of a city whose knights are.
  const said = core(name);
  if (said.length) {
    const fuller = audiences.filter(item => namesOf(item).some(own => groupKind(own) === groupKind(name) && said.every(word => core(own).includes(word))));
    return fuller.length === 1 ? fuller[0] : null;
  }
  // "The villagers" when only one village is known.
  const roots = words(name).map(word => word.slice(0, 6)).filter(root => root.length === 6);
  const near = audiences.filter(item => namesOf(item).some(own => words(own).some(word => roots.includes(word.slice(0, 6)))));
  return near.length === 1 ? near[0] : null;
}
// The player says that two groups are one. The older one stays. name: the one to show from now on; names:
// what both were called. What reached either has reached it, and what both had heard counts once.
export function joinGroups({ audiences, records }, one, two, name, names = []) {
  const found = audiences.filter(item => [one, two].includes(item.id)), [kept, other] = found;
  if (!kept || one === two) return { audiences, records };
  const joined = withAlso({ ...kept, name: clip(name, REPUTATION_LIMITS.name), description: kept.description || other?.description || '' }, [...found.flatMap(namesOf), ...names], REPUTATION_LIMITS.name);
  const next = audiences.flatMap(item => item === kept ? [joined] : item === other ? [] : [item]);
  if (!other) return { audiences: next, records };
  const latest = record => Math.max(record.at ?? 0, ...(record.log ?? []).map(entry => entry.at ?? 0)), notice = record => fold([record.bounty.issuer, record.bounty.jurisdiction, record.bounty.currency].join('|'));
  const again = (a, b) => a.kind === b.kind && (fold(a.title) === fold(b.title) || a.eventId === b.eventId && (a.kind === 'deed' || a.kind === 'bounty' && notice(a) === notice(b)));
  const moved = records.map(record => ({ ...record, audienceIds: [...new Set(record.audienceIds.map(id => id === other.id ? kept.id : id))],
    ...(record.bounty && names.some(said => fold(said) === fold(record.bounty.jurisdiction)) ? { bounty: { ...record.bounty, jurisdiction: joined.name } } : {}) }));
  // Of the same news told twice, the newer account stands here.
  for (const [index, record] of moved.entries()) {
    const twin = moved.slice(0, index).find(item => item.audienceIds.includes(kept.id) && again(item, record));
    if (!twin || !record.audienceIds.includes(kept.id)) continue;
    const old = latest(record) > latest(twin) ? twin : record;
    old.audienceIds = old.audienceIds.filter(id => id !== kept.id);
  }
  return { audiences: next, records: moved.filter(record => record.audienceIds.length) };
}

// --------------------------------------------------------------- headlines --
const SMALL = new Set(['the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'from', 'and', 'or', 'by', 'with', 'for', 'is', 'was', 'as', 'his', 'her', 'their', 'your', 'he', 'she', 'they', 'you', 'who', 'that']);
const marks = title => new Set(words(title).filter(word => !SMALL.has(word)).map(stem));
function likeness(a, b) {
  const x = marks(a), y = marks(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const word of x) if (y.has(word)) shared++;
  return shared / (x.size + y.size - shared);
}
// The record a line names: its headline, or the one clearly closest to it.
function findRecord(records, title, { least = .34, kinds = null } = {}) {
  const pool = kinds ? records.filter(record => kinds.includes(record.kind)) : records;
  const exact = pool.findLast(record => fold(record.title) === fold(title));
  if (exact) return exact;
  const ranked = pool.map(record => ({ record, score: likeness(record.title, title) })).filter(item => item.score >= least).sort((a, b) => b.score - a.score);
  return ranked.length && (ranked.length === 1 || ranked[0].score > ranked[1].score || ranked[0].record.eventId === ranked[1].record.eventId) ? ranked[0].record : null;
}

// ------------------------------------------------------------------ parse --
const LABELS = [
  ['audience', /^(?:(?:known |heard |now )?among|audiences?|groups?|(?:the )?groups? that heard|known (?:to|by)|heard by|who knows|who heard|reached|reaches|spread to)$/],
  ['impact', /^(?:(?:now )?seen as|seen|(?:viewed|regarded|perceived) as|impact|reactions?|reception|reputation|opinion|tone|view)$/], ['weight', /^(?:weight|significance|size|scale|importance)$/],
  ['source', /^(?:sources?|told by|witness(?:es)?|reported by|from)$/], ['channel', /^(?:spread|channel|through|via|how it spread|by way of)$/],
  ['about', /^(?:about|summary|details?|what happened|description)$/], ['why', /^(?:why|reason|because|how)$/],
  ['doer', /^(?:doer|identity|recogni[sz]ed|attribution)$/], ['certainty', /^(?:certainty|truth|belief|believed)$/],
  ['amount', /^(?:amount|reward|price|sum)$/], ['issuer', /^(?:issuer|issued by|posted by|placed by)$/], ['jurisdiction', /^(?:jurisdiction|area|valid in|region|where)$/],
  ['terms', /^(?:terms|wanted for|conditions?|wants)$/], ['status', /^status$/], ['type', /^(?:type|kind)$/], ['relation', /^(?:relation|role|tie)$/],
  ['event', /^(?:event|same event as|part of)$/],
];
const labelOf = raw => { const key = squash(raw).toLowerCase(); return LABELS.find(([, pattern]) => pattern.test(key))?.[0] || ''; };
const VERBS = {
  deed: 'deed', deeds: 'deed', feat: 'deed', 'known for': 'deed', fame: 'deed', infamy: 'deed',
  rumor: 'rumor', rumour: 'rumor', rumors: 'rumor', rumours: 'rumor', gossip: 'rumor', news: 'news',
  bounty: 'bounty', wanted: 'bounty', 'known as': 'profile', title: 'profile', occupation: 'profile', connection: 'profile',
  spread: 'spread', confirmed: 'confirmed', proven: 'confirmed', disputed: 'disputed', denied: 'disputed', doubted: 'disputed', debunked: 'debunked', disproven: 'debunked', disproved: 'debunked',
  closed: 'closed', lifted: 'closed', cleared: 'closed', withdrawn: 'closed', paid: 'closed', claimed: 'closed', expired: 'closed', changed: 'changed', updated: 'changed',
};
const VERB_ALT = Object.keys(VERBS).sort((a, b) => b.length - a.length).join('|');
const VERB = new RegExp(`^\\s*(?:[-•]\\s*)?(?:(.{1,80}?)\\.)?(${VERB_ALT})\\s*:\\s*(.+)$`, 'i');
// The same line in other shapes: "Deed | …", "Deed - …", "New deed: …", "Deed (admired, minor): …", "Arlam villagers | Deed | …".
const REPORT = 'deed|feat|rumou?r|news|bounty|known as|spread|confirmed|disputed|debunked|closed|changed';
const LEAD = new RegExp(`^(?:(?:new|another|latest|also)\\s+)?(${REPORT})s?\\s*(?:\\(([^()|:]{1,60})\\)\\s*[:|]|[:|=→]|-+>|[-–—]\\s)\\s*(.*)$`, 'i'), OF_GROUP = new RegExp(`^([^:|]{1,80}?)\\s*\\|\\s*(${REPORT})s?\\s*[|:]\\s*(.*)$`, 'i'),
  GROUP_FIRST = new RegExp(`^((?:among|groups?|audience|heard by)\\s*:[^|]*)\\|\\s*((?:${REPORT})s?\\s*:.*)$`, 'i'), ALONE = new RegExp(`^(?:new\\s+)?(${REPORT})s?\\s*:?\\s*$`, 'i'), TABLE_HEAD = /^(?:type|kind|report|group)\s*\|[^:]*$/i;
// Fields set apart by a comma, a slash or a full stop instead of a bar, and a second report on the same line.
const FIELD_AHEAD = /(?:\s*[,;/]\s*|(?<=[.!?"”)])\s+)(?=(?:Among|Seen as|Weight|Source|About|Type|Amount|Issuer|Terms|Status|Why|Certainty|Doer)\s*:)/g;
const REPORT_AHEAD = /(?:(?:\s*\|\s*|;\s*)(?:\d{1,2}[.)]\s+)?|\s+\d{1,2}[.)]\s+|(?<=[.!?)])\s+)(?=(?:Deed|Rumou?r|News|Bounty|Known as|Confirmed|Disputed|Debunked|Closed|Changed)\s*:)|(?:\s*\|\s*|;\s*|(?<=[.!?)])\s+)(?:\d{1,2}[.)]\s+)?(?=Spread\s*:(?!\s*to\b)[^|]*(?:→|->|\bto\b))/g;
function canon(row) {
  const text = row.replace(FIELD_AHEAD, ' | '), first = GROUP_FIRST.exec(text), own = first ? null : OF_GROUP.exec(text), lead = LEAD.exec(first ? first[2] : text);
  if (own && !new RegExp(`^(?:${REPORT})$`, 'i').test(own[1])) return `${own[1]}.${own[2]}: ${own[3]}`;
  if (!lead || (/^spread$/i.test(lead[1]) && !first && /^spread\s*:/i.test(text))) return text;
  return `${lead[1]}: ${lead[3]}${lead[2] ? lead[2].split(',').map(part => impactOf(part) ? ` | Seen as: ${part.trim()}` : weightOf(part) ? ` | Weight: ${part.trim()}` : '').join('') : ''}${first ? ` | ${first[1].trim()}` : ''}`;
}
const NONE = /^(?:none|nothing|no|no one|nobody|not applicable|n\/a|unknown|-+|—|\.+)\.?$/i;
const HAS_NONE = /^[^\p{L}]*(?:unknown|none|nothing(?! changed)|nobody|no (?:reputation|fame|one|group))/iu;
const EMPTY_LINE = /^["'“”‘’]*(?:unknown|none|nothing(?: (?:yet|changed|new))?|no changes?|unchanged|no (?:reputation|fame|infamy)(?: yet)?|no (?:one|group) (?:knows|has heard)\b.{0,60}|nobody (?:knows|has heard)\b.{0,60}|n\/a|-+|\.+)\.?["'“”‘’]*\.?$/i;
// What the instructions themselves write as an example.
const PLACEHOLDER = /^(?:\[[^\]]*\]|(?:a )?short headline|headline|title|the headline(?: as listed)?|what (?:is said|people say)|(?:the|every) group that heard|another group|role or tie|who|name)$/i;
const TEMPLATE = /^(?:admired, condemned, divisive or neutral|minor, notable or major|who (?:saw or )?told it|one sentence|\d+ currency|who posted it|what it asks for|occupation, family or connection|how)$/i;
const IMPACT = [['mixed', /\b(?:divisive|divided|mixed|split|both)\b/i], ['negative', /\b(?:condemn\w*|negative|bad|badly|fear\w*|hate[ds]?|hatred|shame\w*|infam\w*|notorious|disliked?|distrust\w*|scorn\w*|disgrace\w*|criminal|shock\w*|danger\w*|despis\w*|threat\w*|terrif\w*|horrif\w*|outrag\w*|mock\w*|ridicul\w*|suspicious|suspect\w*)\b/i],
  ['positive', /\b(?:admir\w*|positive|good|prais\w*|respect\w*|heroi[cs]\w*|hero|liked|approv\w*|celebrat\w*|gratitude|grateful|fame|famous|honou?r\w*|impress\w*|awe\w*|amaz\w*|proud\w*|trust\w*|belov\w*|welcom\w*)\b/i], ['neutral', /\b(?:neutral|curious|curiosity|none|indifferent|amus\w*)\b/i]];
// "Admired → condemned" and "from admired to condemned" are what they are now, "not admired" is nothing it can say,
// and "respected but feared" is both.
const later = (value, read) => {
  const text = squash(value).replace(/\((?:was|were|from|before|previously|formerly|up|down)\b[^()]*\)/gi, ' '), change = /^from\s+(.+?)\s+to\s+(.+)$/i.exec(text) ?? (read(text.split(/\sto\s/i)[0]) ? /^(\S+)\s+to\s+(.+)$/i.exec(text) : null);
  return (change && read(change[2])) || text.split(/→|⇒|-+>|=+>|\b(?:now|became|turned)\b/i).map(read).filter(Boolean).at(-1) || '';
};
const impactOf = value => later(value, part => {
  const text = part.replace(/\b(?:not|no longer|never|hardly|barely|isn['’]t|without)\s+(?:(?:very|really|so|yet|exactly|a|an|the)\s+)*[\p{L}-]+/giu, ' '), found = IMPACT.filter(([, pattern]) => pattern.test(text)).map(([id]) => id);
  return found.includes('negative') && found.includes('positive') ? 'mixed' : found[0] ?? '';
});
const weightOf = value => later(value, weightIn);
const weightIn = value => /\b(?:major|big|huge|great|legendary|high)\b/i.test(value) ? 'major' : /\b(?:notable|medium|moderate|significant)\b/i.test(value) ? 'notable' : /\b(?:minor|small|little|low|slight)\b/i.test(value) ? 'minor' : '';
const certaintyOf = value => /\b(?:debunk\w*|disprov\w*|false|untrue)\b/i.test(value) ? 'debunked' : /\b(?:disput\w*|contested|denied|doubt\w*)\b/i.test(value) ? 'disputed' : /\b(?:unverified|unconfirmed|uncertain|rumou?r)\b/i.test(value) ? 'unverified' : /\b(?:confirmed|verified|true|proven|certain)\b/i.test(value) ? 'confirmed' : '';
const sourceKind = value => /\b(?:rumou?r\w*|gossip\w*|hearsay|whisper\w*|unknown|unnamed|anonymous|second[- ]hand)\b/i.test(value) ? 'hearsay' : /\b(?:evidence|proof|documents?|photo\w*|footage|recording)\b/i.test(value) ? 'evidence'
  : /\b(?:official\w*|notice|decree|proclamation|regist\w+|records?|magistrate|announce\w*|herald|court|bulletin)\b/i.test(value) ? 'official' : 'witness';
const channelOf = value => /\b(?:notice|poster|board|sign|decree|posted)\b/i.test(value) ? 'notice' : /\b(?:news\w*|paper|press|bulletin|gazette)\b/i.test(value) ? 'press' : /\b(?:broadcast|radio|tv|television|stream\w*|online|internet|social media|video)\b/i.test(value) ? 'broadcast'
  : /\b(?:guild|report\w*|records?|orders?|briefing|official\w*|register)\b/i.test(value) ? 'organization' : 'word_of_mouth';
const statusOf = value => /\b(?:paid|claimed|collected|fulfilled)\b/i.test(value) ? 'paid' : /\b(?:expired?|lapsed)\b/i.test(value) ? 'expired' : /\b(?:withdrawn|lifted|cleared|cancell?ed|dropped|closed|over)\b/i.test(value) ? 'withdrawn' : /\bactive\b/i.test(value) ? 'active' : '';
const typeOf = value => /\b(?:family|partner|wife|husband|child|son|daughter|sibling|brother|sister|parent|spouse|engaged|married)\b/i.test(value) ? 'family' : /\b(?:connection|friend|ally|contact|associate|patron|guest|companion)\b/i.test(value) ? 'connection' : 'occupation';
const trailingReason = value => { const match = /^(.*?)\s*\(([^()]*)\)\s*\.?$/.exec(value); return match && match[1] ? [squash(match[1]), squash(match[2])] : [squash(value), '']; };
const quotes = value => value.replace(/^["“”'‘’]+(.*?)["“”'‘’]+$/, '$1').replace(/\.$/, '');
// "Arlam villagers, the mansion staff and Kadomon’s customers": the groups a line names.
// Not a group: "who saw it", "soon the guild", "no one else", "same as before".
const NO_GROUP = /^(?:who|whom|that|which|as|they|he|she|it|his|her|because|since|after|when|while|but|not|soon|maybe|perhaps|possibly|probably|later|via|through|by|via|same|unchanged|(?:the )?group (?:that|who) heard|(?:the )?others?|etc)\b/i;
const groupsOf = value => joinedNames(squash(value).replace(/^(?:only|just)\s+/i, '').replace(/\s+(?:but not|except|though not|not yet)\b.*$/i, '')).map(part => squash(part.replace(/\s*\([^()]*\)\s*$/, '').replace(/\s+[-–—]\s+(?!\p{Lu}).*$/u, '')).replace(/^(?:including|especially|mostly|mainly|now)\s+/i, '').replace(/^(?:some|most|many|several|half|a few|all)\s+of\s+(?:the\s+)?|^(?:some|most|many|several|a few)\s+/i, '').replace(/^(?:the|also)\s+(?=\S+\s)/i, '').replace(/\.$/, ''))
  .filter(part => part && !NONE.test(part) && !isNobody(part) && !NO_GROUP.test(part) && !PLACEHOLDER.test(part)).slice(0, FAME_LIMITS.perLine);
// "The guard and the sailors" are two groups, "House of Ash and Ember" is one.
function joinedNames(value) {
  const parts = value.split(/(\s*(?:[,;，、]|->|→|\s\/\s|\band\b|&|\+)\s*)/i), names = [parts[0]];
  for (let i = 1; i < parts.length; i += 2) {
    const next = parts[i + 1];
    if (/^\s*(?:and|&)\s*$/i.test(parts[i]) && /\bof(?: the)? \p{Lu}[\p{L}'’-]*$/u.test(names.at(-1)) && FACTION.test(names.at(-1)) && /^\p{Lu}[\p{L}'’-]*$/u.test(next) && !FACTION.test(next) && !PLACE.test(next)) names[names.length - 1] += parts[i] + next;
    else names.push(next);
  }
  return names;
}
// Whoever was there, which is no lasting group: they are the people of the place it happened at.
const CROWD = /^(?:(?:every(?:one|body)|all|those|people|onlookers?|bystanders?|witness(?:es)?|passers-?by|(?:the )?(?:crowd|audience|spectators|onlookers|bystanders|witnesses))(?:\s+(?:(?:who|that)\s+)?(?:(?:was|were|is|are|had been)\s+)?(?:present|there|here|nearby|around|watching|in the (?:scene|room)|at the scene|who (?:saw|heard) it|(?:saw|heard) it)))$/i;
// Read as Wealth reads money: "1.250 Silber", "12,5 srebra", "銀貨200枚". What it does not
// know as a sum ("500 gold for his head", "250") is the first number and the words after it.
function amountOf(value, currencies = []) {
  // "Five hundred gold", and the first sum of "500–600 gold".
  const said = spelledSum(squash(value).replace(/^(?:[+\-−–]\s*|(?:now |raised |increased |up |lowered |reduced |cut |down )?(?:by|to) |now )/i, '').replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))).replace(/(\d)\s*(?:-|–|—|\bto\b|\bor\b)\s*\d[\d,.]*/g, '$1'), match = /(\d[\d,.'’ ]*\d|\d)\s*(.*)$/.exec(said);
  if (!match) return null;
  const sum = wealthEntries(said)[0] ?? { amount: wealthEntries(`${match[1]} coins`)[0]?.amount, currency: match[2].replace(/\s*\([^()]*\)\s*$/, '').replace(/[.,;].*$/, '') };
  const amount = Math.abs(sum.amount);
  return amount <= REPUTATION_LIMITS.bountyAmount ? { amount, currency: clip(chatCurrency(sum.currency, currencies), REPUTATION_LIMITS.currency) } : null;
}
// "15 silver coins" is paid in the chat's own "silver", and "250 gold" in its "gold coins".
function chatCurrency(name, currencies) {
  const said = words(name).map(stem), own = currencies.map(item => ({ item, parts: words(item).map(stem) })).filter(entry => entry.parts.length);
  if (!said.length) return name;
  const longer = own.filter(entry => said.every(word => entry.parts.includes(word)));
  return (own.find(entry => entry.parts.join(' ') === said.join(' ')) ?? own.find(entry => entry.parts.every(word => said.includes(word))) ?? (longer.length === 1 ? longer[0] : null))?.item ?? name;
}
const GROUP_ONLY = /^\s*(?:among|groups?|audience|heard by)\s*:[^|:]*$/i;
const unmark = text => String(text ?? '').replace(/\*+|`+|__+/g, '');
// Several reports on one line are read one by one, and one written over several
// lines ("Deed: …", then "Among: …") as one.
function reportRows(body) {
  const rows = [];
  let alone = '';
  for (const raw of plainWidth(body).replace(/\r\n?/g, '\n').split('\n').flatMap(text => unmark(text.slice(0, FAME_LIMITS.line).replace(/<[^<>]*>/g, '').replace(/\s+/g, ' ').replace(/^\s*(?:(?:[-*•+–—]|\d{1,2}[.)])\s+)+/, '')).replace(REPORT_AHEAD, (gap, at, whole) => at && !GROUP_ONLY.test(whole.slice(0, at)) ? '\n' : gap).split('\n')).flatMap(text => text.split(new RegExp(`;\\s*(?=(?:${VERB_ALT})\\s*:)`, 'i')))) {
    let row = canon(plainRow(raw));
    // "Deed" as a heading, over its headline.
    if (ALONE.test(row)) { alone = ALONE.exec(row)[1]; continue; }
    if (alone && row) { if (!VERB.test(row)) row = `${alone}: ${row}`; alone = ''; }
    const pair = /^(?:[-•]\s*)?([A-Za-z][A-Za-z ]{1,24}?)\s*:\s*(.+)$/.exec(row);
    const goesOn = pair && rows.length && VERB.test(rows.at(-1)) && labelOf(pair[1]) && (!VERB.test(row) || (/^spread$/i.test(pair[1]) && !/→|[-=]>|\bto\b/.test(pair[2])));
    if (goesOn) rows[rows.length - 1] += ` | ${row.replace(/^[-•]\s*/, '')}`;
    else if (row) rows.push(row);
  }
  return rows;
}
function fameOps(body, dropped) {
  const ops = [];
  for (const row of reportRows(body)) {
    // "Unknown" answers the first fill; anywhere else it changes nothing.
    if (EMPTY_LINE.test(row)) { if (HAS_NONE.test(row)) ops.push({ op: 'checked', title: '' }); continue; }
    const match = VERB.exec(row);
    if (!match && (saysNoNews(row) || /^(?:nothing|none|no|nobody|no one)\b[^:|]*$/i.test(row))) { ops.push({ op: 'checked', title: '' }); continue; }
    if (!match) { if (!TABLE_HEAD.test(row)) dropped.count++; continue; }
    const verb = match[2].toLowerCase(), op = VERBS[verb], fields = {}, groups = [];
    const parts = match[3].split('|').map(squash);
    let head = parts.shift() || '';
    for (const part of parts) {
      const pair = /^([^:]{1,30}):\s*(.*)$/.exec(part), key = pair ? labelOf(pair[1]) : '', value = pair ? squash(pair[2]) : '';
      if (!pair && part) {
        // Cells without their labels: how it is seen and how big it is are words of their own, a group is told by its name.
        const short = part.split(' ').length <= 3;
        if (op === 'bounty' && !fields.amount && /^\D{0,3}\d/.test(part)) { fields.amount = part; fields.placed = true; }
        else if (op === 'bounty' && fields.placed && !fields.issuer) fields.issuer = part;
        else if (op === 'bounty' && fields.placed && !fields.terms) fields.terms = part;
        else if (op === 'profile' && !fields.type && /^(?:occupation|family|connection)$/i.test(part)) { fields.type = part; fields.placed = true; }
        else if (short && !fields.impact && impactOf(part)) { fields.impact = part; fields.placed = true; }
        else if (short && !fields.weight && weightOf(part)) { fields.weight = part; fields.placed = true; }
        else if (!fields.about) fields.about = part;
        else (fields.cells ??= []).push(part);
        continue;
      }
      if (key === 'impact' && op === 'deed' && isNobody(value)) { fields.impact = 'neutral'; continue; }
      if (!key || !value || TEMPLATE.test(value) || saysNoNews(value) || (isNobody(value) && !(key === 'source' || key === 'doer') || /^(?:n\/?a|none|-+)$/i.test(value))) continue;
      if (key === 'audience') groups.push(...groupsOf(value));
      else if (key === 'about' && fields.about) fields.about += ` ${value}`;
      else fields[key] = value;
    }
    // "Arlam villagers.Fame: +3 (he pulled Petra out of the river)".
    if (match[1]) groups.push(...groupsOf(match[1]));
    if (NONE.test(head) || EMPTY_LINE.test(head)) { if (['deed', 'rumor', 'news', 'profile'].includes(op)) ops.push({ op: 'checked', title: '' }); continue; }
    if (/^(?:fame|infamy)$/.test(verb)) {
      // "+3 among the Arlam villagers (he mended the bridge)".
      const where = /^([+-]?\s*\d+(?:\s*points?)?)\s+(?:among|with|in|to|for|from)\s+([^()]+?)\s*(\(.+)$/i.exec(head);
      if (where) { groups.push(...groupsOf(where[2])); head = `${where[1]} ${where[3]}`; }
      const less = /^[-−]/.test(head), change = /^[+-]?\s*(\d+)\s*(?:points?)?\s*(?:\((.+)\)|[-–—:]\s*(.+))?\.?$/.exec(head);
      if (change) {
        head = change[2] || change[3] || fields.about || fields.why || '';
        fields.weight ??= Number(change[1]) >= 20 ? 'major' : Number(change[1]) >= 8 ? 'notable' : 'minor';
      }
      fields.impact ??= (verb === 'fame') !== less ? 'admired' : 'condemned';
    }
    let [title, why] = trailingReason(head);
    if (op === 'spread') {
      const arrow = /^(.+?)\s*(?:->|→|=>|⇒)\s*(.+)$/.exec(title), to = arrow ?? /^(.+)\s+to\s+(.+?)$/i.exec(title);
      if (to) { title = squash(to[1]); groups.push(...groupsOf(to[2])); }
      // "The river rescue (Arlam villagers -> sailors)".
      else if (/->|→/.test(why)) { groups.push(...groupsOf(why.split(/->|→/).at(-1))); why = ''; }
    } else if (['deed', 'rumor', 'news', 'bounty', 'profile'].includes(op)) {
      const arrow = /^(.+?)\s*(?:->|→|=>|⇒)\s*(.+)$/.exec(title);
      if (arrow) { title = squash(arrow[1]); groups.push(...groupsOf(arrow[2])); }
      // A reason in brackets says what it was about when nothing else does.
      if (why && !fields.about) { fields.about = why; (fields.cells ??= []).unshift(why); why = ''; }
    }
    title = clip(quotes(title), REPUTATION_LIMITS.title);
    if (!title || PLACEHOLDER.test(title) || !/\p{L}/u.test(title)) { dropped.count++; continue; }
    if (op === 'spread' && !groups.length) { dropped.count++; continue; }
    if (op === 'closed' && !fields.status) fields.status = /^(?:closed|cleared)$/.test(verb) ? why || 'withdrawn' : verb;
    ops.push({ op, title, groups: [...new Set(groups)].slice(0, FAME_LIMITS.perLine), fields, reason: clip(fields.why || why, FAME_LIMITS.reason) });
  }
  return ops;
}
export function parseFameReply(text) {
  const located = locateHiddenBlocks(text);
  const found = located?.found.filter(item => item.name === 'Fame_Update');
  if (!found?.length) return null;
  const blocks = [];
  for (const block of found) {
    const dropped = { count: 0 };
    const ops = fameOps(block.body, dropped).slice(0, FAME_LIMITS.ops);
    if (ops.length || dropped.count) blocks.push({ ops, dropped: dropped.count, raw: located.source.slice(block.start, block.end) });
  }
  return blocks.length ? { blocks, ops: blocks.flatMap(block => block.ops), dropped: blocks.reduce((sum, block) => sum + block.dropped, 0) } : null;
}
export function fameReplyEntries(message, parsed, index) {
  const seen = new Map();
  return (parsed?.blocks || []).map(block => {
    const n = seen.get(block.raw) || 0;
    seen.set(block.raw, n + 1);
    return { key: replyKey('f', message, n ? `${block.raw}#${n}` : block.raw), index, ops: block.ops, dropped: block.dropped };
  });
}
// The characters a reply reports on, by name: one person is no group.
const PERSON_LINE = /^\s*(\p{Lu}[\p{L}\p{M}'’ -]{1,40}?)\.(?:Position|Mood|Agenda|Hands|Opinion|Outfit|Condition|Trust|Affection|Tension|Respect|Loyalty)\s*:/gmu;
export const namesIn = text => [...new Set([...String(text ?? '').matchAll(PERSON_LINE)].map(match => squash(match[1])))];

// ------------------------------------------------------------- projection --
const hash = text => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0; return h.toString(36); };
function freeId(prefix, seed, taken) {
  const base = `${prefix}_${hash(seed)}`;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
  return id;
}
const SEEN_AS = { positive: 'admired', negative: 'condemned', mixed: 'divisive', neutral: 'neutral' };
export const seenAs = impact => SEEN_AS[impact] || 'neutral';
const money = bounty => !(bounty.amount > 0) ? 'no sum named' : `${Number(bounty.amount).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${bounty.currency}`;
export const bountyText = money;

// people: characters by name. timeAt: the story time at a message.
export function projectFame(stored, replies, { absorbed = [], tail = null, playerNames = [], people = [], currencies = [], filled = null, timeAt = null, placeAt = null } = {}) {
  const audiences = normalizeReputationAudiences(stored?.audiences ?? []);
  const records = normalizeReputationRecords(stored?.records ?? [], audiences).map(record => ({ ...record, audienceIds: [...record.audienceIds], source: { ...record.source }, ...(record.bounty ? { bounty: { ...record.bounty } } : {}), ...(record.log ? { log: [...record.log] } : {}) }));
  const view = { audiences, records, events: [], lastUpdate: null, dropped: 0 };
  const list = Array.isArray(replies) ? replies : [], skip = takenIn(absorbed, list);
  const names = (Array.isArray(playerNames) ? playerNames : []).filter(item => typeof item === 'string' && item.trim());
  const persons = (Array.isArray(people) ? people : []).filter(item => typeof item === 'string' && item.trim());
  const present = new Set(list.map(reply => reply?.key));
  const tailKeys = Array.isArray(tail?.keys) ? tail.keys.filter(key => typeof key === 'string') : [];
  // The reply an own edit last took in was swiped away: its replacement does not count on top.
  const replacedAt = Number.isSafeInteger(tail?.index) && tailKeys.length && !tailKeys.some(key => present.has(key)) ? tail.index : -1;
  const event = (kind, at, name = '') => view.events.push({ kind, at, name });
  const taken = new Set([...audiences.map(item => item.id), ...records.flatMap(record => [record.id, record.eventId])]);
  const dated = new Map();
  view.started = filled === true || (filled === null && (records.length > 0 || audiences.length > 0)) || list.some(reply => reply && !skip.has(reply.key) && Array.isArray(reply.ops) && reply.ops.length > 0);
  const isPerson = name => isPlayerName(name, names) || /^(?:you|me|myself|\{\{user\}\})$/i.test(name) || isOneOf(name, names) || isOneOf(name, persons);
  const nameOf = id => audiences.find(item => item.id === id)?.name ?? '';
  // The groups a line names; one that is new to this chat is added.
  function reach(groups, at) {
    const ids = [];
    const heard = audiences.filter(item => records.some(record => record.audienceIds.includes(item.id)));
    for (let raw of groups) {
      // "Both groups" and "all listed groups" are the ones on record.
      if (heard.length && /^(?:both|all|every|each)(?: (?:of )?(?:(?:the|these|those) )?(?:(?:listed|known) )?(?:groups?|of them))?$/i.test(raw) && (heard.length === 2 || !/^both/i.test(raw))) { ids.push(...heard.map(item => item.id).filter(id => !ids.includes(id))); continue; }
      if (isPerson(raw)) continue;
      if (CROWD.test(raw)) {
        const place = typeof placeAt === 'function' ? clip(placeAt(at - 1) || '', 60) : '', here = place && audiences.find(item => { const own = core(item.name), there = core(place); return own.length && own.every(word => there.includes(word)); });
        raw = here ? here.name : place ? `People at ${place}` : 'People who were there';
      } else raw = raw.replace(/^(?:every(?:one|body)|all|those)(?: (?:who|that) (?:was|were|is|are))? (?=(?:in|at|on|aboard) )/i, 'People ');
      const name = PUBLIC.test(raw) ? 'The public' : clip(raw.charAt(0).toUpperCase() + raw.slice(1), REPUTATION_LIMITS.name);
      let audience = findGroup(audiences, name);
      if (!audience) {
        if (audiences.length >= REPUTATION_LIMITS.audiences) { event('groups', at, name); continue; }
        audience = { id: freeId('group', fold(name), taken), name, kind: groupKind(name), description: '' };
        taken.add(audience.id); audiences.push(audience);
      }
      if (!ids.includes(audience.id)) ids.push(audience.id);
    }
    return ids;
  }
  const note = (record, at, text, reason = '') => { record.log = [...(record.log ?? []), { at, text: clip(text, 160), ...(reason ? { reason } : {}) }].slice(-FAME_LIMITS.log); };
  // The model's own rules decide what may be known; a record they refuse is left out.
  const valid = record => normalizeReputationRecords([record], audiences)[0] ?? null;
  const replace = (record, next) => { const checked = valid(next); if (!checked) return false; records[records.indexOf(record)] = checked; if (dated.has(record.id)) dated.set(checked.id, dated.get(record.id)); return true; };
  // One audience holds an event as a deed once.
  const deedIn = (eventId, audienceId, but = null) => records.some(record => record !== but && record.kind === 'deed' && record.eventId === eventId && record.audienceIds.includes(audienceId));

  function sourceFor(op, kind, playerSaid) {
    const said = op.fields.source || (kind === 'bounty' ? op.fields.issuer : '') || '';
    const told = said && playerSaid(said) ? 'self' : said ? sourceKind(`${said} ${op.fields.channel || ''}`) : kind === 'rumor' ? 'hearsay' : 'witness';
    // Who it was, without what they did: "Two old women gossiping by the well" are two old women.
    const first = said.replace(/\s*[,(;].*$/, '').replace(/(\S)\s+(?:who|that|(?:over)?heard|saw|seeing|(?:over)?hearing|watched|watching|witness(?:ed|ing)|gossip(?:ed|ing)|whisper(?:ed|ing)|telling|told|were|was|are|is|posted|posting|reads?|reading|sa(?:id|ys)|saying|spread(?:ing)?|announc(?:ed|ing)|shar(?:ed|ing)|repeat(?:ed|ing)|claim(?:s|ed|ing)|call(?:ed|ing)|report(?:s|ed|ing)|confirm(?:s|ed|ing)|recogni[sz](?:ed|ing))\b.*$/i, '$1').replace(/[.\s]+$/, ''), name = clip(first ? first.charAt(0).toUpperCase() + first.slice(1) : kind === 'rumor' ? 'Talk going around' : kind === 'profile' ? 'Common knowledge' : kind === 'bounty' ? 'Someone unnamed' : 'People who were there', REPUTATION_LIMITS.name);
    return { kind: told, name, detail: clip([said && fold(said) !== fold(name) ? said : '', op.fields.channel, op.reason].filter(Boolean).join('. ') || op.fields.about || op.title, REPUTATION_LIMITS.sourceDetail), channel: channelOf(op.fields.channel || said) };
  }
  const saidByPlayer = said => { const first = squash(said).replace(/[,(;].*$/, '').replace(/(\S)\s+(?:himself|herself|themsel(?:f|ves)|itself)$/i, '$1'); return isPlayerName(first, names) || isOneOf(first, names) || /^(?:himself|herself|themsel(?:f|ves)|\{\{user\}\}|own (?:words|claim))$/i.test(first); };
  // "Wanted: Rudeus" is a price on Rudeus, and only one on the player belongs here.
  const onSomebodyElse = title => { const who = /^(?:wanted(?:,? dead or alive)?\s*[:–—-]|(?:a |the )?(?:bounty|price) on(?: the head of)?\s)\s*(.+)$/i.exec(title)?.[1]; return !!who && isOneOf(who, persons) && !isOneOf(who, names) && !isPlayerName(who, names); };
  function add(op, reply, at) {
    let kind = op.op;
    if (kind === 'bounty' && onSomebodyElse(op.title)) { view.dropped++; return false; }
    const personal = op.groups.length > 0 && op.groups.every(isPerson);
    if (personal) return false;
    if (!op.groups.length) {
      // A listed headline without a group is that record, and the group may stand without its label.
      const listed = findRecord(records, op.title, { least: .67, kinds: [kind] }) ?? (certaintyOf(op.fields.about || '') ? findRecord(records, op.title, { least: .67 }) : null), cells = [op.fields.about, ...(op.fields.cells ?? [])].filter(Boolean);
      const group = cells.find(cell => audiences.some(item => isGroup(item, cell))) ?? (op.fields.placed ? cells.find(cell => words(cell).length <= 6 && !/[.!?]$/.test(cell) && !/^(?:by|with|in|at|on|after|before|he|she|they|it|his|her|their|for|from|when|while|to|because|without)\b/i.test(cell)) : null);
      const said = certaintyOf(op.fields.certainty || op.fields.about || '');
      // After the group a line of bare cells goes on with who told it, and ends with what it was about.
      if (group) { const rest = [...new Set(cells)].filter(cell => cell !== group); op = { ...op, groups: [group], fields: { ...op.fields, about: rest.at(-1) ?? '', ...(rest.length > 1 && !op.fields.source ? { source: rest[0] } : {}) } }; }
      else if (listed) return ['confirmed', 'disputed', 'debunked'].includes(said) ? settle(listed, { ...op, op: said }, at) : change(listed, op, at);
    }
    const ids = reach(op.groups, at);
    if (!ids.length) { view.dropped++; return false; }
    const source = sourceFor(op, kind, saidByPlayer);
    const hidden = /\b(?:unknown|unrecogni[sz]ed|masked|alleged|no|not)\b/i.test(op.fields.doer || '');
    // Hearsay, an own claim or an unknown doer is no deed yet.
    if (['deed', 'profile'].includes(kind) && (hidden || ['hearsay', 'self'].includes(source.kind))) kind = 'rumor';
    let certainty = certaintyOf(op.fields.certainty || '') || (kind === 'rumor' ? 'unverified' : 'confirmed');
    if (kind === 'rumor' && certainty === 'confirmed') certainty = 'unverified';
    if (['deed', 'profile'].includes(kind) && certainty !== 'confirmed') kind = 'rumor';
    if (kind === 'news' && certainty === 'confirmed' && (hidden || !['witness', 'evidence', 'official'].includes(source.kind))) certainty = 'unverified';
    if (kind === 'bounty') { if (hidden) certainty = 'unverified'; else source.kind = 'official'; }
    const impact = impactOf(op.fields.impact || '') || (kind === 'deed' && !op.fields.impact ? 'positive' : 'neutral');
    const same = findRecord(records, op.title, { least: .67, kinds: [kind] });
    // Reported before: only the groups that had not heard it are news.
    if (same) {
      const fresh = ids.filter(id => !same.audienceIds.includes(id) && !(kind === 'deed' && deedIn(same.eventId, id)));
      // A closed notice is no longer listed, so one that is posted again stands again.
      if (kind === 'bounty') { if (change(same, { ...op, fields: { ...op.fields, status: op.fields.status || 'active' } }, at)) { if (fresh.length) spread(same, fresh, at, op.reason); return true; } }
      if (!fresh.length) return false;
      // A role another group knows less, or something else, about stays its own: the villagers did not hear of the wage.
      const alike = kind === 'profile' ? !op.fields.about || likeness(op.fields.about, same.profile.relation) >= .5 : kind !== 'deed' || impact === same.impact;
      if (alike) return spread(same, fresh, at, op.reason);
      ids.splice(0, ids.length, ...fresh);
    }
    if (records.length >= REPUTATION_LIMITS.records) { event('full', at, op.title); return false; }
    const linked = same ?? (op.fields.event ? findRecord(records, op.fields.event) : null) ?? findRecord(records, op.title, { least: .6 });
    const id = freeId('story', `${reply.key}|${kind}|${fold(op.title)}`, taken);
    const audienceIds = kind === 'deed' && linked ? ids.filter(item => !deedIn(linked.eventId, item)) : ids;
    if (!audienceIds.length) return false;
    const record = { id, eventId: linked?.eventId ?? id, kind, title: op.title, summary: clip(op.fields.about || '', REPUTATION_LIMITS.summary), storyDate: '', audienceIds, reported: true,
      attribution: hidden ? 'alleged' : 'identified', certainty, impact, significance: weightOf(op.fields.weight || '') || (kind === 'bounty' ? 'notable' : 'minor'), source, by: 'story', at };
    if (kind === 'bounty') {
      const sum = amountOf(op.fields.amount || '', currencies) ?? { amount: 0, currency: '' };
      // "A king's ransom" is no sum, but it is part of what is offered.
      if (!sum.amount && op.fields.amount) op.fields.terms = `${op.fields.terms || op.fields.about || op.title}. Reward: ${op.fields.amount}`;
      record.bounty = { amount: sum.amount, currency: sum.currency || currencies[0] || 'coins', issuer: clip(op.fields.issuer || source.name, REPUTATION_LIMITS.issuer), jurisdiction: clip(op.fields.jurisdiction || nameOf(audienceIds[0]), REPUTATION_LIMITS.jurisdiction),
        terms: clip(op.fields.terms || op.fields.about || op.title, REPUTATION_LIMITS.terms), status: statusOf(op.fields.status || '') || 'active' };
    }
    if (kind === 'profile') record.profile = { type: typeOf(`${op.fields.type || ''} ${op.fields.type ? '' : `${op.fields.relation || ''} ${op.title}`}`), name: clip(op.title, REPUTATION_LIMITS.name), relation: clip(op.fields.relation || op.fields.about || op.title, 240) };
    const checked = valid(record);
    if (!checked) { view.dropped++; return false; }
    records.push(checked); taken.add(checked.id); dated.set(checked.id, reply.index); event('added', at, checked.title);
    return true;
  }
  function spread(record, ids, at, reason) {
    const fresh = ids.filter(id => !record.audienceIds.includes(id) && !(record.kind === 'deed' && deedIn(record.eventId, id, record)));
    if (!fresh.length) return false;
    record.audienceIds.push(...fresh);
    note(record, at, `Reached ${fresh.map(nameOf).join(', ')}`, reason);
    return true;
  }
  function change(record, op, at) {
    const next = structuredClone(record), said = [];
    const impact = op.fields.impact ? impactOf(op.fields.impact) : '', weight = op.fields.weight ? weightOf(op.fields.weight) : '';
    if (impact && impact !== record.impact) { next.impact = impact; said.push(`Now ${seenAs(impact)} (was ${seenAs(record.impact)})`); }
    if (weight && weight !== record.significance) { next.significance = weight; said.push(`Now ${weight} (was ${record.significance})`); }
    if (op.op === 'changed' && op.fields.about && squash(op.fields.about) !== squash(record.summary)) { next.summary = clip(op.fields.about, REPUTATION_LIMITS.summary); said.push('The account changed'); }
    if (record.kind === 'bounty') {
      let sum = op.fields.amount ? amountOf(op.fields.amount, currencies) : null;
      // "+50 silver" and "raised by 50 silver" change what stands.
      const step = sum && /^(?:([+\-−–])|(?:raised|increased|up|lowered|reduced|cut|down)\s+by\b)/i.exec(op.fields.amount);
      if (step && (!sum.currency || fold(sum.currency) === fold(record.bounty.currency))) sum = { ...sum, amount: Math.max(0, record.bounty.amount + (/^(?:[-−–]|lowered|reduced|cut|down)/i.test(step[0]) ? -sum.amount : sum.amount)) };
      const status = op.fields.status ? statusOf(op.fields.status) : '';
      if (sum && (sum.amount !== record.bounty.amount || (sum.currency && fold(sum.currency) !== fold(record.bounty.currency)))) { next.bounty.amount = sum.amount; if (sum.currency) next.bounty.currency = sum.currency; said.push(`${money(next.bounty)} (was ${money(record.bounty)})`); }
      if (status && status !== record.bounty.status) { next.bounty.status = status; said.push(status === 'active' ? 'Active again' : status === 'paid' ? 'Paid out' : status === 'expired' ? 'Expired' : 'Withdrawn'); }
      if (op.op === 'changed' && op.fields.terms && squash(op.fields.terms) !== squash(record.bounty.terms)) { next.bounty.terms = clip(op.fields.terms, REPUTATION_LIMITS.terms); said.push('New terms'); }
    }
    if (!said.length) return false;
    note(next, at, said.join(', '), op.reason);
    return replace(record, next);
  }
  // Confirmed, disputed or debunked: what the record becomes.
  function settle(record, op, at) {
    const next = structuredClone(record);
    if (op.op === 'confirmed') {
      if (record.certainty === 'confirmed') return false;
      next.certainty = 'confirmed'; next.attribution = 'identified';
      if (record.kind === 'bounty') next.source.kind = 'official';
      else {
        if (!['witness', 'evidence', 'official'].includes(next.source.kind)) next.source = { ...next.source, kind: op.reason ? sourceKind(op.reason) === 'hearsay' ? 'witness' : sourceKind(op.reason) : 'witness' };
        // Settled talk is a deed when people think well or badly of it, and plain news otherwise.
        if (record.kind !== 'news' || record.impact !== 'neutral') next.kind = record.impact === 'neutral' || next.audienceIds.some(id => deedIn(record.eventId, id, record)) ? 'news' : 'deed';
      }
    } else {
      if (record.certainty === op.op) return false;
      next.certainty = op.op;
      if (['deed', 'profile'].includes(record.kind)) { next.kind = 'news'; delete next.profile; }
    }
    note(next, at, op.op === 'confirmed' ? 'Confirmed' : op.op === 'disputed' ? 'Disputed' : 'Debunked', op.reason);
    return replace(record, next);
  }
  for (const reply of list) {
    if (!reply || skip.has(reply.key) || !Array.isArray(reply.ops) || !Number.isSafeInteger(reply.index) || reply.index < 0) continue;
    const at = reply.index + 1;
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) view.dropped += reply.dropped;
    if (reply.index === replacedAt) { if (reply.ops.some(op => op?.op !== 'checked')) event('replaced', at); continue; }
    let changed = false;
    for (const op of reply.ops) {
      if (!op || typeof op.title !== 'string' || op.op === 'checked') continue;
      const input = { ...op, groups: Array.isArray(op.groups) ? op.groups : [], fields: op.fields && typeof op.fields === 'object' ? op.fields : {} };
      if (['deed', 'rumor', 'news', 'bounty', 'profile'].includes(op.op)) { if (add(input, reply, at)) changed = true; continue; }
      let record = findRecord(records, op.title, op.op === 'closed' ? { kinds: ['bounty'] } : {});
      // "The headline - why" and "the granary bounty", when only one can be meant.
      if (!record) { const cut = /^(.+?)(?:\s[-–—]\s|:\s)(.+)$/.exec(op.title); record = cut && findRecord(records, cut[1], op.op === 'closed' ? { kinds: ['bounty'] } : {}); if (record && !input.reason) input.reason = cut[2]; }
      if (!record && /\bbount(?:y|ies)\b/i.test(op.title)) {
        const open = records.filter(item => item.kind === 'bounty' && item.bounty.status === 'active'), rest = [...marks(op.title)].filter(word => word !== 'bounty'), about = open.filter(item => rest.every(word => marks(`${item.title} ${item.bounty.terms} ${item.bounty.issuer}`).has(word)));
        record = about.length === 1 ? about[0] : null;
      }
      if (!record) { view.dropped++; event('unknown', at, op.title); continue; }
      if (op.op === 'spread') { if (!input.groups.every(isPerson) && spread(record, reach(input.groups, at), at, input.reason)) changed = true; }
      else if (op.op === 'confirmed' || op.op === 'disputed' || op.op === 'debunked') { if (settle(record, input, at)) changed = true; }
      else if (change(record, input, at)) changed = true;
      if (op.op === 'changed' && input.groups.length) { const now = records.find(item => item.id === record.id); if (now && spread(now, reach(input.groups, at), at, op.reason)) changed = true; }
    }
    if (changed) view.lastUpdate = at;
  }
  // When it happened, by the story's own calendar.
  if (typeof timeAt === 'function') for (const record of records) if (dated.has(record.id) && !record.storyDate) record.storyDate = clip(timeAt(dated.get(record.id)) || '', REPUTATION_LIMITS.storyDate);
  view.records = normalizeReputationRecords(records, audiences);
  if (view.lastUpdate === null) for (const record of view.records) for (const at of [record.at, ...(record.log ?? []).map(entry => entry.at)]) if (Number.isSafeInteger(at) && at > (view.lastUpdate ?? 0)) view.lastUpdate = at;
  return view;
}
// What is saved back: the groups and records as shown.
export const fameValues = view => ({ 'reputation.audiences': view.audiences.map(item => ({ ...item })), 'reputation.records': structuredClone(view.records), 'reputation.filled': view.started === true });
// One group's standing, from a projected view.
export const groupView = (view, id) => reputationView({ values: { 'reputation.audiences': view.audiences, 'reputation.records': view.records } }, id);

// ----------------------------------------------------------------- prompt --
const RANK = { major: 0, notable: 1, minor: 2 };
function recordLine(record, view) {
  const about = clip(record.summary, FAME_LIMITS.about), date = record.storyDate ? `, ${record.storyDate}` : '';
  if (record.kind === 'bounty') return `- Bounty, ${record.bounty.status}${record.certainty === 'confirmed' ? '' : `, ${record.certainty}`}: ${record.title}. ${money(record.bounty)} from ${record.bounty.issuer}${view.audiences.some(item => item.name === record.bounty.jurisdiction) ? '' : `, valid in ${record.bounty.jurisdiction}`}. ${clip(record.bounty.terms, FAME_LIMITS.about)}`;
  if (record.kind === 'profile') return `- Known as: ${record.profile.name}${fold(record.profile.relation) === fold(record.profile.name) ? '' : `. ${record.profile.relation}`}`;
  if (record.kind === 'deed') return `- Deed, ${seenAs(record.impact)}, ${record.significance}: ${record.title}${about ? `. ${about}` : ''} (from ${record.source.name}${date})`;
  return `- ${record.kind === 'rumor' ? 'Rumor' : 'News'}, ${record.certainty}${record.attribution === 'alleged' ? ', the doer is not known for sure' : ''}: ${record.title}${about ? `. ${about}` : ''} (from ${record.source.name}${date})`;
}
function groupBlock(view, audience, full) {
  const here = groupView(view, audience.id);
  const standing = [here.recognitionLabel, here.fameScore > 0 ? `fame: ${here.fameLabel}` : '', here.infamyScore > 0 ? `infamy: ${here.infamyLabel}` : ''].filter(Boolean).join('; ');
  const head = `${audience.name} (${audience.kind}): ${standing}`;
  if (!full) return head;
  const open = here.records.filter(record => !(record.kind === 'bounty' && record.bounty.status !== 'active') && record.certainty !== 'debunked');
  const order = record => record.kind === 'bounty' ? -1 : record.kind === 'profile' ? 0.5 : RANK[record.significance] + (record.kind === 'deed' ? 0 : .6);
  const sorted = open.map((record, index) => ({ record, index })).sort((a, b) => order(a.record) - order(b.record) || b.index - a.index).map(item => item.record);
  const shown = sorted.slice(0, FAME_LIMITS.perGroup), more = sorted.length - shown.length;
  return [head, ...shown.map(record => recordLine(record, view)), ...(more > 0 ? [`- and ${more} smaller ${more === 1 ? 'thing' : 'things'}`] : [])].join('\n');
}
// bonds, quests, abilities: which of those the chat tracks too, so each thing is reported where it belongs.
// alias: the name the player is publicly known by, when it is not their own.
export function famePrompt(view, { user = '', tracking = true, bonds = false, quests = false, abilities = false, alias = '', currencies = [] } = {}) {
  const who = squash(user) || '{{user}}', groups = view?.audiences ?? [];
  const known = groups.filter(audience => view.records.some(record => record.audienceIds.includes(audience.id)));
  const template = [
    `Deed: Short headline | Among: every group that heard | Seen as: admired, condemned, divisive or neutral | Weight: minor, notable or major | Source: who saw or told it | About: one sentence`,
    `Rumor: What is said | Among: every group that heard | Seen as: admired, condemned, divisive or neutral | Source: who told it | About: one sentence`,
    `Known as: role or tie | Type: occupation, family or connection | Among: every group that heard | About: one sentence`,
    `Bounty: Short headline | Among: every group that heard | Amount: 100 ${currencies[0] || 'coins'} | Issuer: who posted it | Terms: what it asks for`,
  ];
  const counts = `A group is a village, a household, a guild, an order, never one person${bonds ? ' (how one person feels belongs in Bonds)' : ''}. Name the lasting group, such as the villagers, not the crowd of the moment.`;
  const never = `A Bounty is a price on ${who}, never one on anybody else. Not for this: chores, small talk, everyday kindness, or anything nobody else saw or was told.`;
  if (!known.length) {
    if (!tracking) return '';
    if (view.started === false) return ['<Player_Reputation>', `Nothing is written down yet about what people have heard of ${who}. In this reply, ${BLOCK_PLACEMENT}, write down what groups already know or say about ${who}, as the persona, the character card, the lore and the story so far give it: a public role or title, known ties, deeds that got around, rumors, bounties. One line each, only the kinds that apply:`,
      '<!--<Fame_Update>', ...template, '</Fame_Update>-->', `If no group has heard of ${who} yet, write only: Unknown. ${counts} ${never} Later replies report only what is new.`, '</Player_Reputation>'].join('\n');
    return ['<Player_Reputation>', `No group has heard of ${who} yet, so strangers know nothing about ${who}. Only if something ${who} did, or something said about ${who}, gets around to a group in this reply, report it ${BLOCK_PLACEMENT}, with the lines that apply:`,
      '<!--<Fame_Update>', ...template, '</Fame_Update>-->', `${counts} ${never} Otherwise leave the block out.`, '</Player_Reputation>'].join('\n');
  }
  const out = ['<Player_Reputation>', `What groups of people have heard about ${who}, true or not. Strangers judge ${who} by this.${alias ? ` The public knows ${who} as ${alias}.` : ''}`, ''];
  let used = out.join('\n').length;
  const ranked = known.map(audience => ({ audience, latest: Math.max(...view.records.map((record, index) => record.audienceIds.includes(audience.id) ? index : -1)) })).sort((a, b) => b.latest - a.latest);
  let left = 0;
  for (const { audience } of ranked) {
    const full = groupBlock(view, audience, true);
    const text = used + full.length < FAME_LIMITS.prompt ? full : groupBlock(view, audience, false);
    if (used + text.length > FAME_LIMITS.prompt + 1200) { left++; continue; }
    out.push(text); used += text.length + 1;
  }
  if (left) out.push(`(${left} more ${left === 1 ? 'group has' : 'groups have'} heard of ${who}.)`);
  const unaware = groups.filter(audience => !known.includes(audience));
  if (unaware.length) out.push(`Have heard nothing yet: ${unaware.map(audience => audience.name).join(', ')}`);
  out.push('', 'Rules:',
    `- A group knows only what is listed under it, and someone outside every group has heard nothing. Knowing the name is not knowing the face: a stranger connects them only when ${who} is named, described or recognized.`,
    `- Let it show in how members of a group greet, serve, trust, warn or avoid ${who}, more the better known it is, and without reciting it. Some believe a rumor and some doubt it. An active bounty tempts those who want the money.`);
  if (tracking) out.push(
    `- ${BLOCK_PLACEMENT[0].toUpperCase() + BLOCK_PLACEMENT.slice(1)}, report only what is new in this reply. Leave the block out when nothing got around. Every reply, check: did something ${who} did, or was said to have done, reach a group, spread to another one, turn out true or false, or did a bounty change?`,
    '<!--<Fame_Update>', ...template,
    'Spread: the headline as listed -> another group (who carried it)', 'Confirmed: the headline as listed (how)', 'Disputed: the headline as listed (why)', 'Debunked: the headline as listed (why)',
    'Changed: the headline as listed | Seen as: the new view | Why: what changed it', 'Closed: the bounty as listed | Status: paid, withdrawn or expired', '</Fame_Update>-->',
    `- ${counts} Word needs someone to carry it: people who were not there hear of it in a later reply, once somebody reaches them. A Deed is known to be true and known to be ${who}'s; anything less sure is a Rumor. ${never}`,
    `- Report each thing once: use a listed headline and group name exactly as written, and Spread when another group hears of it.${quests ? ` A finished quest is a Deed only when a group hears of it.` : ''}${abilities ? ` An ability shown to a crowd belongs in Abilities_Update as well.` : ''}`,
  );
  out.push('</Player_Reputation>');
  return out.join('\n');
}
