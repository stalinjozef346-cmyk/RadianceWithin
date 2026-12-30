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
import { REPUTATION_LIMITS, audienceView, normalizeReputationAudiences, normalizeReputationRecords, standings } from './reputation-model.js';
import { FAME_TITLES, INFAMY_TITLES, NICKNAME_MAX, deedSide, fading, isFolk, isOrganization, isSettlement, isWorld, leaning, nicknameDue, scoresOf, sideByName, sideOf as groupSide, titleRank, worldSide, worldStanding } from './renown.js';
import { namesNow, normalizeTurns, renamedTurns, turnLines } from './infamy.js';
import { isNobody, plainRow, saysNoNews, spelledSum } from './loose-lines.js';
import { isPlayerName, wealthEntries } from './world-model.js';
import { namesOf, withAlso } from './story-names.js';

export const FAME_KEY = /^f[0-9a-f]{16}$/;
export const FAME_ABSORBED_MAX = 20000;
export const FAME_LIMITS = Object.freeze({ ops: 24, perLine: 6, prompt: 6000, perGroup: 6, lore: 260, sides: 4, about: 180, log: 8, reason: 200, line: 12000 });
export const fameDefaults = Object.freeze({
  'reputation.enabled': true, 'reputation.tracking': true, 'reputation.filled': true,
  // The notices under the replies, and what they said for replies that are taken into the records.
  'reputation.infamyNotices': true, 'reputation.fameNotices': true, 'reputation.turns': Object.freeze([]),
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
  'citizen', 'inhabitant', 'dweller', 'populace', 'local', 'community', 'member', 'staff', 'household', 'servant', 'general', 'every', 'everyone', 'public',
  'crowd', 'market', 'square', 'onlooker', 'bystander', 'passerby', 'passersby', 'witness', 'witnesse', 'shopper']);
// Words that name the same people: the City Watch is the city guard, and a land's criminals are its underworld.
const SAME_WORD = new Map(Object.entries({ criminal: 'underworld', crime: 'underworld', underground: 'underworld', leadership: 'leader', watch: 'guard', watchman: 'guard', watchmen: 'guard', guardsman: 'guard', guardsmen: 'guard',
  trader: 'merchant', nobility: 'noble', nobleman: 'noble', noblemen: 'noble', aristocrat: 'noble', aristocracy: 'noble', ninja: 'shinobi', playerbase: 'player', gamer: 'player', user: 'player', fanbase: 'fan', watcher: 'viewer', spectator: 'viewer',
  cop: 'police', policeman: 'police', policemen: 'police', pd: 'police', media: 'press', journalist: 'press', reporter: 'press', cultist: 'cult', senator: 'senate', regular: 'patron', customer: 'patron' }));
// Words for some of a group's own people. "The underworld's brokers" are the underworld and "elders of the Hyuga
// clan" the clan, while the Smugglers' Guild is a guild of its own, and a village's leaders are not the village.
const PART = new Set(['acolyte', 'advisor', 'agent', 'associate', 'believer', 'boss', 'broker', 'captain', 'chief', 'circle', 'clergy', 'clerk', 'command', 'commander', 'contact', 'courier', 'dealer', 'department', 'detective', 'developer', 'disciple', 'echelon', 'elder', 'element', 'elite', 'employee', 'enforcer', 'executive',
  'fence', 'figure', 'follower', 'force', 'handler', 'head', 'headquarter', 'higher', 'informant', 'information', 'informer', 'inner', 'insider', 'investigator', 'kingpin', 'leader', 'leadership', 'lieutenant', 'lower', 'master', 'network', 'officer', 'official', 'operative', 'patrol', 'priest', 'priestess', 'rank',
  'receptionist', 'recruit', 'representative', 'runner', 'scout', 'senior', 'smuggler', 'soldier', 'spy', 'thug', 'trader', 'trainee', 'troop', 'upper', 'ups', 'worker', 'worshipper']);
const BODY = /^(?:guild|sect|order|knight|church|cult|clan|faction|army|company|house|family|court|council|guard|bandit|gang|crew|syndicate|police|agency|union|party|camp|corp|class|merchant|noble|temple|tribe|militia|adventurer|underworld|blackmarket|cartel|mafia|yakuza|mob|triad|familia|group|government|marine|forum|organi[sz]ation|association|alliance|brotherhood|sisterhood|legion|garrison|navy|fleet)$/;
// Whose people they are not: those who inform the police or look into the underworld are no part of it.
const NOT_ITS = /^(?!(?:underworld|blackmarket|cartel|mafia|yakuza|mob|triad|syndicate|gang) )\S+ inform\w+$|^(?:underworld|blackmarket) (?:investigator|detective|officer|official|patrol|department|force)$/;
// Also its own: "Class 1-A students", "Loki Familia adventurers", "forum users".
const ITS_OWN = /^(?:class student|familia adventurer|forum user|order knight)$/;
// Several bodies have several heads: "the clan heads" are no one clan's.
const HEADS = /^(?:head|leader|master|chief|boss)$/;
const LINK = /^(?:of|in|from|within|at)$/, LINK_ABROAD = /^(?:de|du|des|del|d|der|von|vom|di|da|do|della|van|z|ze)$/;
const LEADING = /^(?:der|die|das|les?|la|el|los|las|il|gli)\s+(?=\S)/i;
const TOWN = { village: 'village', villager: 'village', town: 'town', townsfolk: 'town', townspeople: 'town', city: 'town' };
// The word that says what a group is: "cult" in "the Witch Cult", "hunter" in "hunters of the Witch Cult".
function headWord(list) {
  const link = list.findIndex(item => item.link), first = list[link - 1], rest = list.filter(item => !item.link && !item.generic), last = rest.at(-1);
  if (link > 0 && !first.generic && (first.body || first.many)) return first;
  const abroad = last?.body ? -1 : rest.findIndex(item => LINK_ABROAD.test(item.word));
  if (abroad > 0) return rest[abroad - 1];
  return last && !last.body && last.proper && /^(?:house|clan|class)$/.test(rest[0].word) ? rest[0] : last;
}
// Every group is compared with every name a reply gives: a name is taken apart once.
// core: what is left without the words any group has. whole: the same without the words for some of its people (part
// says that there were any). key: one for every name of one group, and its words (keys). heads: see headWord, of core
// and of whole. town: the kind of place it names. alone, bare: see NAMED_AFTER. lone: one word that is a name.
const namesApart = new Map();
function partsOf(name) {
  let known = namesApart.get(name);
  if (known) return known;
  // "S.A. Group" is "SA Group", "Class 1-A" is "Class 1A" and the Hyūga are the Hyuga.
  const plain = String(name ?? '').normalize('NFKD').replace(/\u0304/g, '').normalize('NFKC').replace(/(?<!\p{L})\p{L}(?:\.\p{L})+(?!\p{L})/gu, said => said.replaceAll('.', '')).replace(/(\d)[\s-]*(\p{L})(?!\p{L})/gu, '$1$2')
    .replace(/[’']s\b/gi, '').replace(/\bblack market\b/gi, 'blackmarket').replace(/\b(?:(knight)s?|(pirate)s?) (?:order|crew)s?\b/gi, '$1$2s').replace(/\b(high) school\b|\b(?:royal|imperial) (capital)\b/gi, '$1$2').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const said = plain.replace(LEADING, '').split(' ').filter(Boolean), shouted = !/\p{Ll}/u.test(plain);
  const list = said.map((raw, index) => {
    const low = raw.toLowerCase(), base = stem(low.replace(/sses$/, 'ss')), word = SAME_WORD.get(base) ?? base, many = base !== low || /(?:men|children)$/.test(low) || word !== base;
    return { word, base, many, link: LINK.test(low), generic: base === 'civilian' ? many : GENERIC.has(base) && !(low === 'a' && index === said.length - 1), proper: /^[\p{Lu}\d]/u.test(raw),
      // An organization by its letters: the LAPD, ANBU.
      body: BODY.test(word) || (!shouted && /^\p{Lu}{3,}$/u.test(raw) && !/^(?:USA|UAE|NYC)$/.test(raw)) };
  });
  // A clan's servants are not the clan, while a mansion's are its household.
  if (list.some(item => /^(?:clan|family)$/.test(item.word))) for (const item of list) if (item.base === 'servant') item.generic = false;
  const isOwn = (word, owner) => ITS_OWN.test(`${owner?.word} ${word}`), parts = new Set();
  for (let from = 0, to; from < list.length; from = to + 1) {
    // One run of such words, up to the end or to "of": "clerks", "higher ranks", "senior members".
    for (to = from; to < list.length && !list[to].link && (list[to].generic || PART.has(list[to].base) || isOwn(list[to].base, headWord(list.slice(0, to))) || (list[to + 1]?.link && isOwn(list[to].base, headWord(list.slice(to + 2))))); to++);
    const run = list.slice(from, to).filter(item => !item.generic), before = list.slice(0, from), after = list.slice(to + 1);
    if (!run.length || (to < list.length && !list[to].link)) continue;
    const named = before.some(item => !item.generic);
    // After "of" they are the name itself: "the Guild of Smugglers", "Cult of the Dragon Priest".
    const last = named && before.findLast(item => item.link || !item.generic);
    if (named && (last.link || (!last.body && !run.at(-1).many && run.at(-1).proper && before.some(item => item.link)))) continue;
    const owner = headWord(named ? before : after);
    if (!owner?.body) continue;
    const own = run.filter(item => !NOT_ITS.test(`${owner.word} ${item.base}`)), others = (named ? before : after).filter(item => !item.link && !item.generic);
    if (others.length === 1 && !/^(?:underworld|blackmarket|mafia|yakuza|mob|triad)$/.test(owner.word) && own.some(item => HEADS.test(item.base) && item.many)) continue;
    for (const item of own) parts.add(item);
  }
  const wordsOf = items => [...new Set(items.filter(item => !item.link && !item.generic).map(item => item.word))], kept = list.filter(item => !parts.has(item));
  const whole = wordsOf(kept), head = headWord(kept)?.word ?? '', towns = [...new Set(list.map(item => Object.hasOwn(TOWN, item.base) ? TOWN[item.base] : '').filter(Boolean))];
  // Once it has a name, a clan is a family and a house, a camp is a faction, a crime family its family, and the crew
  // of a name in two words its gang: the Straw Hat Pirates.
  const own = kept.filter(item => !item.link && !item.generic), titled = own.length > 2 && own[0].proper && own[1].proper && !own[1].body;
  const type = word => whole.length < 2 ? word : word === 'house' || (word === 'clan' && !own.some(item => item.base === 'clan' && item.many)) ? 'family' : word === 'camp' ? 'faction' : titled && /^(?:gang|bandit|pirate)$/.test(word) ? 'crew' : word;
  const key = [...new Set(whole.filter(word => !(word === 'underworld' && whole.length > 2 && head !== word)).map(type))].sort(), link = list.findLastIndex(item => item.link);
  known = { core: wordsOf(list), whole, key: key.join(' '), keys: key, part: parts.size > 0, heads: [headWord(list)?.word ?? '', head], town: towns.length === 1 ? towns[0] : '',
    // What stands at the end of "Order of the Silver Dawn victims", and the name before it.
    tail: link >= 0 ? wordsOf(list.slice(link)) : [],
    // "The Hyuga" is a name by itself, only an organization has members, and only a family a household.
    alone: ['member', 'household'].find(word => list.some(item => item.base === word)) ?? (/^[Tt]he \p{Lu}/u.test(plain) ? 'the' : ''),
    lone: said.length === 1 && !list[0]?.many && !list[0]?.body && plain === said[0],
    bare: !list.some((item, index) => item.body || (item.link && !list.slice(0, index).every(before => before.generic)) || PART.has(item.base) || (item.generic && !item.link && !/^(?:the|member|household)$/.test(item.base))) };
  if (namesApart.size > 2000) namesApart.clear();
  namesApart.set(name, known);
  return known;
}
const core = name => partsOf(name).core;
const PUBLIC = /^(?:everyone|everybody|(?:the )?(?:general )?public|(?:the )?(?:whole )?world|(?:all )?people|strangers)$/i;
const FACTION = /\b(?:guild|order|knights?|watch|church|cult|clan|faction|army|company|house|family|families|court|council|guards?|bandits?|gang|crew|syndicate|academy|school|police|agency|union|party|camp|corps|merchants?|nobles?|nobility|temple|tribe|militia|adventurers?|sect|department|bureau|navy|battalion|regiment|brigade|legion|alliance|association|league|society|federation|corporation|organi[sz]ation|ministry|government|resistance|brotherhood|sisterhood|familia)\b|(?<!\p{L})(?:gilde|gildia|gremio|guilde|gilda|гильдия)(?!\p{L})|gilde\b|ギルド|公会/iu;
const PLACE = /\b(?:village|villagers|town|townsfolk|townspeople|city|capital|residents|citizens|mansion|manor|castle|kingdom|empire|district|market|street|slums?|port|harbou?r|island|province|region|country|inn|tavern|public)\b|^(?:the )?(?:people|folk) (?:of|from) /i;
export const groupKind = name => isFolk(name) ? 'place' : FACTION.test(name) || sideByName(name) === 'criminal' ? 'faction' : PLACE.test(name) ? 'place' : 'circle';
// "The Hyuga" are the Hyuga clan, "Overgeared members" the Overgeared Guild and "Akatsuki agents" the Akatsuki, but
// Oakvale is not the Oakvale clan. What may follow a name that is said alone, by how it is said.
const NAMED_AFTER = { '': /^(?:agent|operative|enforcer|executive|employee|organi[sz]ation)$/, the: /^(?:family|order|familia|syndicate|cartel|alliance|brotherhood|sisterhood|agent|operative|enforcer|executive|employee|organi[sz]ation)$/, member: BODY, household: /^family$/ };
const isNamedAfter = (short, long, name) => short.bare && short.keys.length > 0 && long.keys.length === short.keys.length + 1 && !PLACE.test(name)
  && short.keys.every(word => long.keys.includes(word)) && NAMED_AFTER[short.alone].test(long.keys.find(word => !short.keys.includes(word)));
const isCalled = (a, b) => { const one = partsOf(a), two = partsOf(b); return isNamedAfter(one, two, a) || isNamedAfter(two, one, b); };
// The village guards and the city guards are two, Arlam Village and Arlam Town one.
const isSameName = (a, b) => { const one = partsOf(a), two = partsOf(b); return one.key !== '' && one.key === two.key && (one.whole.length > 1 || !one.town || !two.town || one.town === two.town); };
export const sameGroup = (a, b) => fold(a) === fold(b) || isSameName(a, b) || isCalled(a, b);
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
// Words that make it another group than the one without them.
const OTHERS = /^(?:former|ex|retired|exiled|rogue|rival|enemy|foreign|lesser|other)$/;
const OTHER_PLACE = /^(?:royal|imperial|palace|castle|prison|gate|night|honou?r|harbou?r|temple|camp|tower|bridge|caravan|upper|lower|inner|outer|north|south|east|west)$/;
// Whether the words of a name are the short form of a fuller one: "the City Watch" for "Highmere City Watch", but
// neither "the Witch Cult" for "Witch Cult hunters" nor "the city guards" for "palace guards".
function isShorter(said, own) {
  const added = own.core.filter(word => !said.whole.includes(word));
  // Pirates in general are no one crew, and Oakvale is not its guard, in whatever language.
  if (said.lone || added.some(word => OTHERS.test(word)) || said.key === 'pirate' || (added.includes(own.tail.at(-1)) && said.whole.some(word => own.tail.includes(word))) || (said.town && own.town && said.town !== own.town && said.whole.length === 1)) return false;
  if (said.town && said.whole.length === 1 && !added.includes('capital') && added.some(word => OTHER_PLACE.test(word))) return false;
  return [own.core, own.whole].some((words, index) => own.heads[index] === said.heads[1] && said.whole.every(word => words.includes(word)));
}
function findGroup(audiences, name) {
  const by = test => audiences.find(item => test(item.name)) ?? audiences.find(item => namesOf(item).some(test));
  const exact = by(own => fold(own) === fold(name)) ?? by(own => isSameName(own, name));
  if (exact) return exact;
  // "The Moretti", unless there is a Moretti family and a Moretti syndicate.
  const called = audiences.filter(item => namesOf(item).some(own => isCalled(own, name)));
  if (called.length) return called.length === 1 ? called[0] : null;
  // "The mansion servants" when only one mansion is known, but never the citizens of a city whose knights are.
  const said = partsOf(name);
  if (said.whole.length) {
    const fuller = audiences.filter(item => namesOf(item).some(own => groupKind(own) === groupKind(name) && isShorter(said, partsOf(own))));
    return fuller.length === 1 ? fuller[0] : null;
  }
  // "The villagers" when only one village is known. Its elders are no answer.
  const roots = words(name).map(word => word.slice(0, 6)).filter(root => root.length === 6);
  const isFolk = own => { const list = words(own), at = list.findIndex(word => roots.includes(word.slice(0, 6))), end = list.findIndex((word, index) => index > at && LINK.test(word)); return at >= 0 && list.slice(at, end < 0 ? list.length : end).every(word => GENERIC.has(stem(word))); };
  const near = audiences.filter(item => namesOf(item).some(isFolk));
  return near.length === 1 ? near[0] : null;
}
// A bounty holds where its group is, as that is called now.
export const renamed = (record, names, name) => record.bounty?.jurisdiction && names.some(own => fold(own) === fold(record.bounty.jurisdiction)) ? { ...record, bounty: { ...record.bounty, jurisdiction: name } } : record;
// What the log of a record says of the groups it reached, as they are called now. The log itself stays as it was written.
const REACHED = 'Reached ';
export function logText(text, audiences) {
  const now = said => audiences.some(item => item.name === said) ? said : audiences.find(item => namesOf(item).some(own => fold(own) === fold(said)))?.name ?? said;
  return text.startsWith(REACHED) ? REACHED + [...new Set(text.slice(REACHED.length).split(', ').map(now))].join(', ') : text;
}
// The player says that two groups are one. The older one stays. name: the one to show from now on; names:
// what both were called. What reached either has reached it, and what both had heard counts once.
export function joinGroups({ audiences, records }, one, two, name, names = []) {
  const found = audiences.filter(item => [one, two].includes(item.id)), [kept, other] = found;
  if (!kept || one === two) return { audiences, records };
  // Which side it is on: as the player said of either, else as the story did.
  const { side, sideBy } = found.find(item => item.sideBy === 'you') ?? found.find(item => item.side) ?? {}, rest = { ...kept };
  delete rest.side; delete rest.sideBy;
  const joined = withAlso({ ...other?.nickname ? { nickname: other.nickname } : {}, ...rest, ...(side ? { side, ...(sideBy ? { sideBy } : {}) } : {}), name: clip(name, REPUTATION_LIMITS.name), description: kept.description || other?.description || '' }, [...found.flatMap(namesOf), ...names], REPUTATION_LIMITS.name);
  const next = audiences.flatMap(item => item === kept ? [joined] : item === other ? [] : [item]);
  if (!other) return { audiences: next, records };
  const latest = record => Math.max(record.at ?? 0, ...(record.log ?? []).map(entry => entry.at ?? 0)), notice = record => fold([record.bounty.issuer, record.bounty.jurisdiction, record.bounty.currency].join('|'));
  const again = (a, b) => a.kind === b.kind && (fold(a.title) === fold(b.title) || a.eventId === b.eventId && (a.kind === 'deed' || a.kind === 'bounty' && notice(a) === notice(b)));
  const moved = records.map(record => ({ ...renamed(record, [...names, ...namesOf(joined)], joined.name), audienceIds: [...new Set(record.audienceIds.map(id => id === other.id ? kept.id : id))] }));
  // Of the same news told twice, the newer account stands here.
  for (const [index, record] of moved.entries()) {
    const twin = moved.slice(0, index).find(item => item.audienceIds.includes(kept.id) && again(item, record));
    if (!twin || !record.audienceIds.includes(kept.id)) continue;
    const old = latest(record) > latest(twin) ? twin : record;
    old.audienceIds = old.audienceIds.filter(id => id !== kept.id);
  }
  return { audiences: next, records: moved.filter(record => record.audienceIds.length) };
}

// Groups that the story named twice before a name told that they are one: "the underworld" and "the underworld's
// brokers". A name you gave stays, otherwise the one for the whole group. Two that you named yourself stay two.
// moved: the groups that went into another, by id.
function isStoryNamed({ id, name, also = [] }) {
  const [from, seed] = id.split('_'), gave = own => hash(fold(own)) === seed;
  return from === 'group' && (gave(name) || (!partsOf(name).part && also.some(own => gave(own) && sameGroup(own, name))));
}
function tidyGroups(kept) {
  let result = kept;
  const moved = new Map(), isOne = (one, two) => isSameName(one.name, two.name) || (isCalled(one.name, two.name) && !result.audiences.some(item => item !== one && item !== two && (isCalled(item.name, one.name) || isCalled(item.name, two.name))));
  for (let i = 0; i < result.audiences.length; i++) for (let j = i + 1; j < result.audiences.length; j++) {
    const pair = [result.audiences[i], result.audiences[j]];
    if (!isOne(...pair) || !pair.some(isStoryNamed)) continue;
    const shown = pair.find(group => !isStoryNamed(group)) ?? pair.find(group => !partsOf(group.name).part) ?? pair[0];
    result = joinGroups(result, pair[0].id, pair[1].id, shown.name, pair.map(group => group.name));
    result.audiences[i].kind = shown.kind;
    for (const [from, to] of moved) if (to === pair[1].id) moved.set(from, pair[0].id);
    moved.set(pair[1].id, pair[0].id);
    j = i;
  }
  return { ...result, moved };
}
// The stored groups and records with that done, or {} where nothing is named twice.
export function tidyValues(values) {
  const audiences = normalizeReputationAudiences(values['reputation.audiences'] ?? []), next = tidyGroups({ audiences, records: normalizeReputationRecords(values['reputation.records'] ?? [], audiences) });
  return { 'reputation.audiences': next.audiences, 'reputation.records': normalizeReputationRecords(next.records, next.audiences) };
}

// --------------------------------------------------------------- headlines --
const SMALL = new Set(['the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'from', 'and', 'or', 'by', 'with', 'for', 'is', 'was', 'as', 'his', 'her', 'their', 'your', 'he', 'she', 'they', 'you', 'who', 'that']);
// Every record is compared with every line, for each reply again: a headline is taken apart once.
const headlines = new Map();
function headline(title) {
  const text = String(title ?? '');
  let known = headlines.get(text);
  if (!known) { if (headlines.size > 4000) headlines.clear(); headlines.set(text, known = { fold: fold(text), marks: new Set(words(text).filter(word => !SMALL.has(word)).map(stem)) }); }
  return known;
}
const marks = title => headline(title).marks;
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
  const name = headline(title).fold, exact = pool.findLast(record => headline(record.title).fold === name);
  if (exact) return exact;
  const ranked = pool.map(record => ({ record, score: likeness(record.title, title) })).filter(item => item.score >= least).sort((a, b) => b.score - a.score);
  return ranked.length && (ranked.length === 1 || ranked[0].score > ranked[1].score || ranked[0].record.eventId === ranked[1].record.eventId) ? ranked[0].record : null;
}

// ------------------------------------------------------------------ parse --
const LABELS = [
  ['audience', /^(?:(?:known |heard |now )?among|audiences?|groups?|(?:the )?groups? that heard|known (?:to|by)|heard by|who knows|who heard|reached|reaches|spread to)$/],
  ['public', /^(?:(?:to|for) (?:the )?(?:public|world|society|people|ordinary people)|public(?: view| opinion)?|morally|the deed itself)$/], ['impact', /^(?:(?:now )?seen as|seen|(?:viewed|regarded|perceived) as|impact|reactions?|reception|reputation|opinion|tone|view)$/], ['weight', /^(?:weight|significance|size|scale|importance)$/],
  ['source', /^(?:sources?|told by|witness(?:es)?|reported by|from)$/], ['channel', /^(?:spread|channel|through|via|how it spread|by way of)$/],
  ['about', /^(?:about|summary|details?|what happened|description)$/], ['why', /^(?:why|reason|because|how)$/],
  ['doer', /^(?:doer|identity|recogni[sz]ed|attribution)$/], ['certainty', /^(?:certainty|truth|belief|believed)$/],
  ['amount', /^(?:amount|reward|price|sum)$/], ['issuer', /^(?:issuer|issued by|posted by|placed by)$/], ['jurisdiction', /^(?:jurisdiction|area|valid in|region|where)$/],
  ['terms', /^(?:terms|wanted for|conditions?|wants)$/], ['status', /^status$/], ['type', /^(?:type|kind)$/], ['relation', /^(?:relation|role|tie)$/],
  ['organization', /^(?:organi[sz]ation|organi[sz]ation(?:'s)? name|belongs to|affiliation)$/],
  ['event', /^(?:event|same event as|part of)$/], ['fresh', /^(?:new|just (?:now|happened)|happened now)$/], ['side', /^sides?$/],
];
const labelOf = raw => { const key = squash(raw).toLowerCase(); return LABELS.find(([, pattern]) => pattern.test(key))?.[0] || ''; };
const VERBS = {
  deed: 'deed', deeds: 'deed', feat: 'deed', 'known for': 'deed', fame: 'deed', infamy: 'deed',
  rumor: 'rumor', rumour: 'rumor', rumors: 'rumor', rumours: 'rumor', gossip: 'rumor', news: 'news',
  bounty: 'bounty', wanted: 'bounty', 'known as': 'profile', title: 'profile', occupation: 'profile', connection: 'profile',
  nickname: 'nickname', faction: 'side',
  spread: 'spread', confirmed: 'confirmed', proven: 'confirmed', disputed: 'disputed', denied: 'disputed', doubted: 'disputed', debunked: 'debunked', disproven: 'debunked', disproved: 'debunked',
  closed: 'closed', lifted: 'closed', cleared: 'closed', withdrawn: 'closed', paid: 'closed', claimed: 'closed', expired: 'closed', changed: 'changed', updated: 'changed',
};
const VERB_ALT = Object.keys(VERBS).sort((a, b) => b.length - a.length).join('|');
const VERB = new RegExp(`^\\s*(?:[-•]\\s*)?(?:(.{1,80}?)\\.)?(${VERB_ALT})\\s*:\\s*(.+)$`, 'i');
// The same line in other shapes: "Deed | …", "Deed - …", "New deed: …", "Deed (admired, minor): …", "Arlam villagers | Deed | …".
const REPORT = 'deed|feat|rumou?r|news|bounty|known as|nickname|faction|spread|confirmed|disputed|debunked|closed|changed';
const LEAD = new RegExp(`^(?:(?:new|another|latest|also)\\s+)?(${REPORT})s?\\s*(?:\\(([^()|:]{1,60})\\)\\s*[:|]|[:|=→]|-+>|[-–—]\\s)\\s*(.*)$`, 'i'), OF_GROUP = new RegExp(`^([^:|]{1,80}?)\\s*\\|\\s*(${REPORT})s?\\s*[|:]\\s*(.*)$`, 'i'),
  GROUP_FIRST = new RegExp(`^((?:among|groups?|audience|heard by)\\s*:[^|]*(?:\\|\\s*[A-Za-z ]{2,20}:[^|]*)*?)\\|\\s*((?:${REPORT})s?\\s*:.*)$`, 'i'), ALONE = new RegExp(`^(?:new\\s+)?(${REPORT})s?\\s*:?\\s*$`, 'i'), TABLE_HEAD = /^(?:type|kind|report|group)\s*\|[^:]*$/i;
// Fields set apart by a comma, a slash or a full stop instead of a bar, and a second report on the same line.
const FIELD_AHEAD = /(?:\s*[,;/]\s*|\s+[–—-]+\s+|(?<=[.!?"”)])\s+)(?=(?:Among|Seen as|To the public|Weight|Source|About|Type|Amount|Issuer|Side|Terms|Status|Why|Certainty|Doer|Organi[sz]ation|New)\s*:)/g;
const REPORT_AHEAD = /(?:(?:\s*\|\s*|;\s*)(?:\d{1,2}[.)]\s+)?|\s+\d{1,2}[.)]\s+|(?<=[.!?)])\s+)(?=(?:Deed|Rumou?r|News|Bounty|Known as|Nickname|Faction|Confirmed|Disputed|Debunked|Closed|Changed)\s*:)|(?:\s*\|\s*|;\s*|(?<=[.!?)])\s+)(?:\d{1,2}[.)]\s+)?(?=Spread\s*:(?!\s*to\b)[^|]*(?:→|->|\bto\b))/g;
function canon(row) {
  // "Group: the Moretti mafia | Side: criminal" says what a group is, and reports nothing.
  const text = row.replace(FIELD_AHEAD, ' | ').replace(/^(?:groups?|organi[sz]ation|audience)(?=\s*:[^|]*\|\s*side\s*:[^|]*$)/i, 'Faction'), first = GROUP_FIRST.exec(text), own = first ? null : OF_GROUP.exec(text), lead = LEAD.exec(first ? first[2] : text);
  if (own && !new RegExp(`^(?:${REPORT})$`, 'i').test(own[1])) return `${own[1]}.${own[2]}: ${own[3]}`;
  if (!lead || (/^spread$/i.test(lead[1]) && !first && /^spread\s*:/i.test(text))) return text;
  return `${lead[1]}: ${lead[3]}${lead[2] ? lead[2].split(',').map(part => impactOf(part) ? ` | Seen as: ${part.trim()}` : weightOf(part) ? ` | Weight: ${part.trim()}` : '').join('') : ''}${first ? ` | ${first[1].trim()}` : ''}`;
}
const NONE = /^(?:none|nothing|no|no one|nobody|not applicable|n\/a|unknown|-+|—|\.+)\.?$/i;
const HAS_NONE = /^[^\p{L}]*(?:unknown|none|nothing(?! changed)|nobody|no (?:reputation|fame|one|group))/iu;
const EMPTY_LINE = /^["'“”‘’]*(?:unknown|none|nothing(?: (?:yet|changed|new))?|no changes?|unchanged|no (?:reputation|fame|infamy)(?: yet)?|no (?:one|group) (?:knows|has heard)\b.{0,60}|nobody (?:knows|has heard)\b.{0,60}|n\/a|-+|\.+)\.?["'“”‘’]*\.?$/i;
// What the instructions themselves write as an example.
const PLACEHOLDER = /^(?:\[[^\]]*\]|(?:a )?short headline|headline|title|the headline(?: as listed)?|what (?:is said|people say)|(?:the|every) group that heard|another group|role or tie|what (?:they|people) call .{1,80}|an? (?:new )?organi[sz]ation(?:'s name)?|who|name)$/i;
const TEMPLATE = /^(?:admired, condemned,? (?:divisive )?or neutral|minor, notable(?:, major)? or (?:major|legendary)|good, bad or neither|lawful, criminal or neither|who (?:saw or )?told it|one sentence|\d+ currency|who posted it|what it asks for|occupation, family or connection|how|lawful, or criminals and enemies|one .{1,80} belongs to or works with(?:, if any)?)$/i;
const IMPACT = [['mixed', /\b(?:divisive|divided|mixed|split|both)\b/i], ['negative', new RegExp(`\\b(?:condemn\\w*|negative(?:ly)?|bad(?![ -]?ass)|badly|fear(?!less)\\w*|hate[ds]?|hatred|shame\\w*|infam\\w*|notorious|disliked?|distrust\\w*|scorn\\w*|disgrace\\w*|criminal|shock\\w*|danger\\w*|despis\\w*|threat\\w*|terrif(?!ic\\b)\\w*|horr(?:if\\w*|or|ible)|outrag\\w*|mock\\w*|ridicul\\w*|suspicious|suspect\\w*|revil\\w*|loath\\w*|abhor\\w*|resent\\w*|mistrust\\w*|untrustworthy|disrespect\\w*|disapprov\\w*|disgust\\w*|appall\\w*|dishonou?r\\w*|villain\\w*|monst(?:er|rous)|ang(?:er\\w*|ry)|furious|unpopular|unwelcome`
  + `|unfavou?rabl[ey]|cruel\\w*|evil|wicked|vile|ruthless\\w*|merciless|heartless|brutal\\w*|savage(?:ry)?|barbar(?:ic|ous)|sadistic|inhuman|terror|dread(?:ed|ful)?|hostil\\w*|vilified|despicable|contempt\\w*|indignant|indignation|unforgivable|atrocious|enraged|treacherous|shunned|blamed|questioned|criticized|criticised|terrible|awful|revulsion|repulsed|betrayed|afraid|scared|frighten\\w*|(?:an? (?:[\\p{L}-]+ )?|^(?:as |public )?(?=\\p{L}+(?:\\W*$|,| of | and )))(?:tyrant|butcher|murderer|killer|traitor|coward|menace|demon|enemy))(?!\\p{L})`, 'iu')],
  ['positive', /\b(?:admir\w*|positive|good(?! (?:people|folks?|citizens|men|riddance)\b)|prais\w*|respect\w*|(?<!anti-?)heroi[cs]\w*|(?<!anti-?)hero(?!(?:['’]s)? (?:party|guild|order)\b)|liked|approv\w*|celebrat\w*|gratitude|grateful|fame|famous|honou?r\w*|impress\w*|awe\w*|amaz\w*|proud\w*|trust\w*|belov\w*|welcom\w*|loved|ador(?:ed|ing|ation)|rever(?:ed|ence)|appreciat\w*|thank(?:s|ed|ful)|cheer(?:s|ed|ing)|applau\w*|acclaim\w*|worship\w*|esteem\w*|favou?rabl[ey]|positively|popular|fearless|renowned|venerated|cherished|relieved|courageous|well[ -]regarded|(?:an? (?:[\w-]+ )?|^(?:as )?(?=\w+(?:\W*$|,| of | and )))(?:saviou?r|saint|champion|protector|benefactor))\b/i], ['neutral', /\b(?:neutral|curious|curiosity|none|indifferent|amus\w*)\b/i]];
const sidesIn = text => IMPACT.filter(([, pattern]) => pattern.test(text)).map(([id]) => id);
// "Admired → condemned" and "from admired to condemned" are what they are now, "not admired" and "admired by no one"
// take it back, and "respected but feared" is both. "A threat to good people" went from nothing to nothing.
const later = (value, read) => {
  const text = squash(value).replace(/\((?:was|were|from|before|previously|formerly|up|down)\b[^()]*\)/gi, ' '), change = /^from\s+(.+?)\s+to\s+(.+)$/i.exec(text) ?? (read(text.split(/\sto\s/i)[0]) ? /^(?!(?:threat|danger|hostil|cruel|shock|brutal|ruthless)\w*\s)(\S+)\s+to\s+(.+)$/i.exec(text) : null);
  return (change && read(change[2])) || text.split(/→|⇒|-+>|=+>|\b(?:now|became|turned)\b/i).map(read).filter(Boolean).at(-1) || '';
};
// "Admired (he saved them from danger)" and "a hero who beat the monster": why it is seen so is no second view of
// it, unless it names one. What somebody is famous for tells how they are seen.
const REASON = /^(\W*(?:\p{L}+ly )?(?:admired|condemned|praised|respected|feared|hated))\s*(?:[([—–:;]|-\s|(?:for|because|after|despite)\b)(.*)$/iu, WHY = /^(.{4,60}?)\s+(?:for|because|after|since|who|that)\s(.*)$/iu;
const SECOND = /\b(?:but|yet|though|some|others?|by|admired|condemned|divi\w*|mixed)\b|(?:[,;&]|\band)\s+(?:\p{L}+ly )?(?:feared|hated|loathed|reviled|despised|respected|praised|loved)\b/iu;
const TAKEN_BACK = /\p{L}+ by (?:no one|nobody|none)\b|(?:\b(?:not|neither|nor|no longer|no one|no|nobody|none|never|hardly|barely|isn['’]t|without|(?<!or )less|far from|anything but|false|fake|so-called|opposite of|lack(?:s|ing)?(?: of)?)|(?<!at )\bonce|\bformerly)\s+(?:(?:(?!only\b)\p{L}+ly|very|so|yet|any|all|an?|the|their|his|her)\s+)*[\p{L}-]+/giu;
// "Condemned, even if a few admire it": what most of them think.
const FEW = /(?:\b\p{L}+ by |\b(?:even if|even though|though|although|but|while|with)\s+)?(?:\bonly )?(?<!quite )\b(?:a few|a handful)\b[^,;)]*/giu;
const TRUST_LOST = /\b(?:lost|los(?:es|ing|s of)|broken?|shattered|betrayed)\s+(?:(?:all|any|the|their|his|her|its|your|much|of)\s+)*(?:trust|respect|honou?r|admiration)\b|\b(?:trust|respect|honou?r|admiration)\s+(?:(?:is|was|has been)\s+)?(?:lost|gone|broken|shattered|betrayed)\b/giu;
const impactOf = value => later(value, part => {
  const most = part.replace(FEW, ' '), said = sidesIn(most).length ? most : part;
  const why = REASON.exec(said) ?? WHY.exec(said), one = why && !SECOND.test(why[2]) && !/\bfam(?:e|ous)\b/i.test(why[1]) && sidesIn(why[1]).length === 1;
  let less = false;
  const found = sidesIn((one ? why[1] : said).replace(TRUST_LOST, ' distrusted ').replace(TAKEN_BACK, text => { less ||= sidesIn(text).length > 0; return ' '; }));
  return found.includes('negative') && found.includes('positive') ? 'mixed' : found[0] ?? (less ? 'neutral' : '');
});
const weightOf = value => later(value, weightIn);
const weightIn = value => /\b(?:legend\w*|extraordinary|historic\w*|world[- ](?:shaking|shattering|changing))\b/i.test(value) ? 'legendary' : /\b(?:major|big|huge|great|high)\b/i.test(value) ? 'major' : /\b(?:notable|medium|moderate|significant)\b/i.test(value) ? 'notable' : /\b(?:minor|small|little|low|slight)\b/i.test(value) ? 'minor' : '';
// What the public makes of a deed, and which side a group is on.
const publicOf = value => /\b(?:neither|neutral|none|mixed|unknown|unclear|not (?:good|bad))\b/i.test(value) ? '' : /^\W*(?:\S+\s){0,2}?(?:bad|evil|wrong|wicked|cruel|criminal|crime|immoral|condemned|harmful)\b/i.test(value) ? 'bad' : /^\W*(?:\S+\s){0,2}?(?:good|great|right|heroic|noble|brave|just|kind|moral|admired|admirable)\b/i.test(value) ? 'good'
  : { positive: 'good', negative: 'bad' }[impactOf(value)] ?? '';
const sideSaid = value => {
  const text = value.replace(/\b(?:not|no|non|never)[\s-]+(?:an?\s+)?[\p{L}-]+/giu, ' ');
  return /\b(?:neither|neutral|both|mixed)\b/i.test(text) ? 'neither' : /\b(?:criminals?|crime|unlawful|illegal|outlaws?|lawless|evil|bad|(?:against|outside|above) the law)\b/i.test(text) ? 'criminal' : /\b(?:law(?:ful)?|legal|legitimate|good|official)\b/i.test(text) ? 'lawful' : sideByName(text) || (sideByName(value) ? 'neither' : '');
};
// The fixed words of a line in the language of the story: "bewundert", "potępiany", "悪い".
const ABROAD = {
  impact: { admired: /bewunder|verehrt|podziwia|admirad|admirée?s?(?!\p{L})|ammirat|восхищ|称賛|賞賛|尊敬|钦佩|赞赏/iu, condemned: /verurteilt|verachtet|gehasst|potępi|condenad|condamn|condannat|осужд|非難|軽蔑|谴责/iu },
  public: { bad: /^(?:schlecht|böse|zł[yaeo]|mal[oa]?|mauvais|cattiv|плох|悪|坏|恶)/iu, good: /^(?:gut(?!\p{L})|dobr|buen|bien|bom|boa|bon|buon|хорош|良|善|好)/iu },
  weight: { legendary: /légendaire|leggendari|легендар|伝説|传奇/iu, major: /groß|bedeutend|schwer|duż|ważn|poważn|mayor|grande|importante?|majeur|maggiore|крупн|важн|重大|大/iu, notable: /bemerkenswert|beachtlich|znacząc|notevole|заметн|注目/iu, minor: /gering|klein|mał[yae]|drobn|menor|pequeñ|mineur|minore|незначит|小/iu },
  side: { neither: /^(?:weder|keine|ani|żadn|ni(?!\p{L})|ningun|aucun|nessun|ни(?!\p{L})|どちら|中立)/iu, criminal: /kriminell|przestępcz|kryminaln|criminel|преступ|незакон|犯罪|違法/iu, lawful: /gesetz|rechtmäßig|praworządn|legaln|légal|законн|合法/iu },
};
const READERS = { impact: impactOf, public: publicOf, weight: weightOf, side: sideSaid };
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
// Some of the people of an organization on the same line, by no name of their own: "Moretti mafia leadership and cellar
// associates".
const THEIRS = /(?:^|\s)(?:associates?|leadership|lieutenants|enforcers|henchm[ae]n|goons|thugs|accomplices|underlings|subordinates|insiders|operatives|confederates|cronies|brokers|fixers|capos|inner circle|crew|(?:his|her|their|trusted|loyal) men)$/i;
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
const GROUP_ONLY = /^\s*(?:among|groups?|audience|heard by)\s*:[^|:]*(?:\|\s*[A-Za-z ]{2,20}:[^|:]*)*$/i;
const GROUP_BARE = /^[^|:]*\p{L}[^|:]*$/u;
const unmark = text => String(text ?? '').replace(/\*+|`+|__+/g, '');
// Several reports on one line are read one by one, and one written over several
// lines ("Deed: …", then "Among: …") as one.
function reportRows(body) {
  const rows = [];
  let alone = '';
  for (const raw of plainWidth(body).replace(/\r\n?/g, '\n').split('\n').flatMap(text => unmark(text.slice(0, FAME_LIMITS.line).replace(/<[^<>]*>/g, '').replace(/\s+/g, ' ').replace(/^\s*(?:(?:[-*•+–—]|\d{1,2}[.)])\s+)+/, '')).replace(REPORT_AHEAD, (gap, at, whole) => at && !GROUP_ONLY.test(whole.slice(0, at)) && !(gap.includes('|') && GROUP_BARE.test(whole.slice(0, at)) && !/\bamong\s*:/i.test(whole)) ? '\n' : gap).split('\n')).flatMap(text => text.split(new RegExp(`;\\s*(?=(?:${VERB_ALT})\\s*:)`, 'i')))) {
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
    let head = parts.shift() || '', viewed = false;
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
      // Two views on one line are both told.
      else if (key === 'impact' && viewed) fields.impact += `, ${value}`;
      else { fields[key] = value; if (key === 'impact') viewed = true; }
    }
    for (const [key, read] of Object.entries(READERS)) if (fields[key] && !read(fields[key])) fields[key] = Object.entries(ABROAD[key]).find(([, pattern]) => pattern.test(fields[key]))?.[0] ?? fields[key];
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
    // "The Moretti mafia = criminal" and "The Moretti mafia (criminal)".
    if (op === 'side') { const cut = /^(.+?)\s*(?:[:=]|->|→|\s[–—-])\s*(.+)$/.exec(title); if (cut && sideSaid(cut[2])) [, title, fields.side] = cut; fields.side ??= why || fields.impact || fields.about || ''; }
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
const PERSON_LINE = /^\s*(\p{Lu}[\p{L}\p{M}'’ -]{1,40}?)\.(?:Position|Mood|Agenda|Hands|Opinion|Outfit|Condition|Known|Standing|Trust|Affection|Tension|Respect|Loyalty)\s*:/gmu;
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

// A rival, a prisoner or a former squire of the Royal Knights is none of theirs, but "Spy for the enemy" and
// "Member of a rival gang" are somebody's.
const APART = /(?<!\b(?:for|of|against|to|with) (?:(?:the|an?) )?)\b(?:rival|enemy|foe|opponent|adversary|nemesis|challenger|prisoner|captive|hostage|detainee|suspect|fugitive|target|victim|traitor|deserter)(?=$|\s*[,;(]|\s(?:of|to|for|in|from|against|with|by)\b)|\b(?:wanted|hunted|arrested|detained|imprisoned|accused|expelled|banished|exiled) (?:by|from|in)\b|\b(?:former|ex)\b/i;
// The organization a public tie is with: the field made for it, or the end of "Member of the Witch's Cult".
// Without a remark behind it, and "Knight in training" or "Agent of chaos" name none.
function organizationOf({ title, fields }) {
  if (APART.test(title) || APART.test(fields.relation || '')) return '';
  const bare = text => clip(quotes(squash(text).replace(/(?<=\S)\s*(?:[,;(]|\s\/\s).*$/, '')), REPUTATION_LIMITS.name), said = bare(fields.organization);
  if (said) return isNobody(said) || /^(?:none|no|n\/?a|unknown|not (?:known|applicable|specified|stated|named)|independent|self-employed|freelance|unaffiliated|[-–—]+)(?:$|\s)/i.test(said) ? '' : said;
  const named = /\b(?:members?|associates?|agents?|servants?|followers?|acolytes?|allies|ally|soldiers?|knights?) (?:of|with|in) (.+)$/i.exec(title)?.[1] ?? '';
  return /^(?:[Tt]he\s|\p{Lu})/u.test(named) ? bare(named) : '';
}

// Who stands behind a bounty: as the story says, or by who posted it when that says enough. "Bandits" is
// as good a word as "criminals", while the Thieves' Bane Guild and the Crime Investigation Office hunt them.
const FOES = /\b(?:enem(?:y|ies)|foes?|crim(?:e|es|inals?|inality)|outlaws?|unlawful|illegal|lawless|not (?:lawful|legal)|villain\w*|evil|hostiles?|bandits?|brigands?|gang(?:s|sters?)?|cult(?:s|ists?)?|syndicate|thie(?:f|ves)|smugglers?|assassins?|slavers?|pirates?|underworld|cartel|mafia|yakuza|mob|demons?)\b/i;
const LAW = /(?<!\bnot )\b(?:law(?:ful\w*|men)?|legal|legitimate|official\w*|authorit(?:y|ies)|police|watch|guards?|knights?|magistrate|court|crown)\b/i, HUNTERS = /\b(?:bane|slayers?|hunters?|takers?|catchers?|against|anti|stop|victims?|investigat\w*|prevention|units?|division|office|ministry)\b/i;
function sideOf({ side = '', issuer = '' }) {
  const foes = side.search(FOES), law = side.search(LAW);
  if (foes >= 0 || law >= 0) return law >= 0 && (foes < 0 || law < foes) ? 'lawful' : 'enemies';
  if (FOES.test(issuer) && !LAW.test(issuer) && !HUNTERS.test(issuer)) return 'enemies';
  return side && !isNobody(side) ? 'lawful' : '';
}

// people: characters by name. now: the story time, for what has faded since. timeAt: the story time at a message. admirers: see admirersOf. turns: what
// earlier replies did to your name, as kept with the records; view.turns has those and the ones of the replies here.
export function projectFame(stored, replies, { absorbed = [], tail = null, playerNames = [], people = [], currencies = [], filled = null, now: today = '', timeAt = null, placeAt = null, admirers = '', turns = [] } = {}) {
  const groups = normalizeReputationAudiences(stored?.audiences ?? []), { audiences, records: kept, moved } = tidyGroups({ audiences: groups, records: normalizeReputationRecords(stored?.records ?? [], groups) });
  const records = kept.map(record => ({ ...record, audienceIds: [...record.audienceIds], source: { ...record.source }, ...(record.bounty ? { bounty: { ...record.bounty } } : {}), ...(record.log ? { log: [...record.log] } : {}) }));
  const view = { audiences, records, moved, events: [], lastUpdate: null, dropped: 0 };
  const list = Array.isArray(replies) ? replies : [], skip = takenIn(absorbed, list);
  const names = (Array.isArray(playerNames) ? playerNames : []).filter(item => typeof item === 'string' && item.trim());
  const persons = (Array.isArray(people) ? people : []).filter(item => typeof item === 'string' && item.trim());
  const present = new Set(list.map(reply => reply?.key));
  const tailKeys = Array.isArray(tail?.keys) ? tail.keys.filter(key => typeof key === 'string') : [];
  // The reply an own edit last took in was swiped away: its replacement does not count on top.
  const replacedAt = Number.isSafeInteger(tail?.index) && tailKeys.length && !tailKeys.some(key => present.has(key)) ? tail.index : -1;
  const event = (kind, at, name = '') => view.events.push({ kind, at, name });
  const taken = new Set([...audiences.map(item => item.id), ...records.flatMap(record => [record.id, record.eventId])]);
  // The story time at a reply, by the story's own calendar.
  const dates = new Map(), dateAt = index => { if (!dates.has(index)) dates.set(index, typeof timeAt === 'function' ? clip(timeAt(index) || '', REPUTATION_LIMITS.storyDate) : ''); return dates.get(index); };
  view.started = filled === true || (filled === null && (records.length > 0 || audiences.length > 0)) || list.some(reply => reply && !skip.has(reply.key) && Array.isArray(reply.ops) && reply.ops.length > 0);
  const isPerson = name => isPlayerName(name, names) || /^(?:you|me|myself|\{\{user\}\})$/i.test(name) || isOneOf(name, names) || isOneOf(name, persons);
  const nameOf = id => audiences.find(item => item.id === id)?.name ?? '';
  // What the whole world thinks at a reply, and which side the story says a group is on.
  const worldAt = at => worldStanding(audiences, records, fading(records, dateAt(at - 1)));
  const sides = new Map();
  function takeSides(ops) {
    for (const op of ops) if (op?.op === 'side' && typeof op.title === 'string') { const side = sideSaid(op.fields?.side ?? ''); if (side) for (const name of new Set([op.title, ...groupsOf(op.title)])) if (!isPerson(name)) sides.set(name, side); }
  }
  // The player's word on it stays.
  const sideAt = name => groupSide({ name, side: findGroup(audiences, name)?.side ?? [...sides].find(([own]) => sameGroup(own, name))?.[1] });
  function setSides() {
    let changed = false;
    for (const [name, side] of sides) {
      const group = findGroup(audiences, name);
      if (group && !isWorld(group) && group.sideBy !== 'you' && group.side !== side) { group.side = side; if (group.kind === 'circle') group.kind = 'faction'; changed = true; }
      // An organization you are tied to need not have heard anything itself.
      for (const record of records) if (record.profile?.organization && record.profile.side !== side && sameGroup(record.profile.organization, name)) { record.profile = { ...record.profile, side }; changed = true; }
    }
    return changed;
  }
  // The groups a line names; one that is new to this chat is added. wide: whether the whole world can have heard it.
  // Before it knows the player, the public is the people around.
  // owner: the organization the line is about, if any.
  function reach(groups, at, wide = () => worldAt(at).open, owner = '') {
    const ids = [], own = name => core(name).filter(word => !BODY.test(word)), there = core((typeof placeAt === 'function' && placeAt(at - 1)) || ''),
      // Those who are there, in the gang's own house, are the gang.
      isHome = name => CROWD.test(name) && groups.some(other => sideAt(other) === 'criminal' && own(other).some(word => there.includes(word))),
      named = name => !isHome(name) && (!THEIRS.test(name) || /\s\p{Lu}/u.test(name) || !!findGroup(audiences, name)), bodies = groups.concat(owner || []).filter(name => named(name) && (sideAt(name) === 'criminal' || groupKind(name) === 'faction'));
    const gang = bodies.find(name => sideAt(name) === 'criminal') ?? (bodies.length === 1 ? bodies[0] : '');
    if (gang && groups.some(name => !named(name))) groups = [...groups.filter(named), ...(groups.some(name => named(name) && sameGroup(name, gang)) ? [] : [gang])];
    const heard = audiences.filter(item => records.some(record => record.audienceIds.includes(item.id)));
    for (let raw of groups) {
      // "Both groups" and "all listed groups" are the ones on record.
      if (heard.length && /^(?:both|all|every|each)(?: (?:of )?(?:(?:the|these|those) )?(?:(?:listed|known) )?(?:groups?|of them))?$/i.test(raw) && (heard.length === 2 || !/^both/i.test(raw))) { ids.push(...heard.map(item => item.id).filter(id => !ids.includes(id))); continue; }
      if (isPerson(raw)) continue;
      const isAll = PUBLIC.test(raw), isLocal = isAll && !wide();
      if (isLocal && groups.some(other => !PUBLIC.test(other) && !CROWD.test(other))) continue;
      if (isLocal || CROWD.test(raw)) {
        const place = typeof placeAt === 'function' ? clip(placeAt(at - 1) || '', 60) : '', here = place && audiences.find(item => { const own = core(item.name), there = core(place); return own.length && own.every(word => there.includes(word)); });
        const town = isLocal && place.split(',').map(squash).find(part => /\b(?:village|town|city|capital)\b/i.test(part) && isSettlement({ name: part, kind: 'place' }));
        raw = here ? here.name : town ? town : place ? `People at ${place}` : 'People who were there';
      } else raw = raw.replace(/^(?:every(?:one|body)|all|those)(?: (?:who|that) (?:was|were|is|are))? (?=(?:in|at|on|aboard) )/i, 'People ');
      const name = isAll && !isLocal ? 'The public' : clip(raw.charAt(0).toUpperCase() + raw.slice(1), REPUTATION_LIMITS.name);
      let audience = findGroup(audiences, name);
      if (!audience) {
        if (audiences.length >= REPUTATION_LIMITS.audiences) { event('groups', at, name); continue; }
        // "Costuul" by itself is a place when the story is there.
        const kind = groupKind(name), side = [...sides].find(([own]) => sameGroup(own, name))?.[1];
        const isThere = kind === 'circle' && ((partsOf(name).bare && partsOf(name).alone === '') || /\s(?:people|folk)$/i.test(name)) && core(name).every(word => core((typeof placeAt === 'function' && placeAt(at - 1)) || '').includes(word));
        audience = { id: freeId('group', fold(name), taken), name, kind: isThere ? 'place' : kind, description: '', ...(side ? { side } : {}) };
        if (side && kind === 'circle') audience.kind = 'faction';
        taken.add(audience.id); audiences.push(audience);
      } else if (partsOf(audience.name).part && !partsOf(name).part && sameGroup(audience.name, name) && audience.id.split('_')[1] === hash(fold(audience.name))) {
        // The story named only its brokers until now: from here on the whole group gives the name.
        for (const record of records) Object.assign(record, renamed(record, [audience.name], name));
        Object.assign(audience, withAlso({ ...audience, name, kind: groupKind(name) }, namesOf(audience), REPUTATION_LIMITS.name));
      }
      // First heard of from afar, by its bare name, it turns out to be a place once the story is there.
      if (audience.kind === 'circle' && partsOf(audience.name).bare && String((typeof placeAt === 'function' && placeAt(at - 1)) || '').split(',').some(part => fold(part) === fold(audience.name))) audience.kind = 'place';
      if (!ids.includes(audience.id)) ids.push(audience.id);
    }
    return ids;
  }
  const note = (record, at, text, reason = '') => { record.log = [...(record.log ?? []), { at, text: clip(text, 160), ...(reason ? { reason } : {}) }].slice(-FAME_LIMITS.log); };
  // The model's own rules decide what may be known; a record they refuse is left out.
  const valid = record => normalizeReputationRecords([record], audiences)[0] ?? null;
  const replace = (record, next) => { const checked = valid(next); if (!checked) return false; records[records.indexOf(record)] = checked; return true; };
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
  const onSomebodyElse = title => { const who = /^(?:wanted(?:,? dead or alive)?\s*[:–—-]|(?:a |the )?(?:bounty|price) on(?: the head of)?\s)\s*(.+)$/i.exec(title)?.[1] ?? persons.find(name => fold(name) === fold(title)); return !!who && isOneOf(who, persons) && !isOneOf(who, names) && !isPlayerName(who, names); };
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
      else if (listed) return ['confirmed', 'disputed', 'debunked'].includes(said) ? inEach(listed, item => settle(item, { ...op, op: said }, at)) : inEach(listed, item => change(item, op, at));
    }
    const source = sourceFor(op, kind, saidByPlayer);
    const hidden = /\b(?:unknown|unrecogni[sz]ed|masked|alleged|no|not)\b/i.test(op.fields.doer || '');
    // Hearsay, an own claim or an unknown doer is no deed yet.
    if (['deed', 'profile'].includes(kind) && (hidden || ['hearsay', 'self'].includes(source.kind))) kind = 'rumor';
    // What somebody is known as from the start may be known everywhere; a deed gets there by its weight.
    const ids = reach(op.groups, at, () => (kind === 'deed' && weightOf(op.fields.weight || '') === 'legendary') || (kind === 'profile' && !told) || worldAt(at).open, organizationOf(op));
    if (!ids.length) { view.dropped++; return false; }
    let certainty = certaintyOf(op.fields.certainty || '') || (kind === 'rumor' ? 'unverified' : 'confirmed');
    if (kind === 'rumor' && certainty === 'confirmed') certainty = 'unverified';
    if (['deed', 'profile'].includes(kind) && certainty !== 'confirmed') kind = 'rumor';
    if (kind === 'news' && certainty === 'confirmed' && (hidden || !['witness', 'evidence', 'official'].includes(source.kind))) certainty = 'unverified';
    if (kind === 'bounty') { if (hidden) certainty = 'unverified'; else source.kind = 'official'; }
    const verdict = isTalk({ kind }) ? publicOf(op.fields.public || '') : '', said = impactOf(op.fields.impact || ''), gangs = ids.filter(isGang);
    // Criminals and ordinary people on one line have no view in common: the one that goes against the public is the criminals'.
    if (verdict && gangs.length && gangs.length < ids.length) {
      const theirs = said === (verdict === 'bad' ? 'positive' : 'negative'), split = (list, view) => add({ ...op, groups: list.map(nameOf), fields: { ...op.fields, impact: view } }, reply, at);
      return [split(ids.filter(id => !isGang(id)), theirs ? '' : op.fields.impact), split(gangs, theirs ? op.fields.impact : 'neutral')].includes(true);
    }
    // Without a word on how it is seen, ordinary people think what the public does, and otherwise nobody is said to
    // think better or worse of you.
    const impact = said || (gangs.length ? '' : ofPublic(verdict)) || 'neutral';
    // The Watch and the bandits can put the same words on their notices, and still those are two.
    const side = kind === 'bounty' ? sideOf(op.fields) : '', isOther = ({ bounty }) => !!side && !!bounty?.side && bounty.side !== side && fold(bounty.issuer) !== fold(op.fields.issuer);
    let same = findRecord(records.filter(item => !isOther(item)), op.title, { least: .67, kinds: [kind] }), heard = same && isTalk(same) ? accountsOf(same).filter(item => item.kind === kind) : [same];
    // Reported before: only the groups that had not heard it are news.
    if (same) {
      if (verdict) for (const item of accountsOf(same)) if (!item.public) item.public = verdict;
      const fresh = ids.filter(id => !heard.some(item => item.audienceIds.includes(id)) && !(kind === 'deed' && deedIn(same.eventId, id)));
      // One reply that says both of one group tells of a group that is divided.
      const other = { positive: 'negative', negative: 'positive' }[impact], torn = heard.filter(item => other && isTalk(item) && item.at === at && item.impact === other).flatMap(item => item.audienceIds.filter(id => ids.includes(id)));
      if (torn.length) { changeFor(same, { ...op, op: 'changed', groups: torn.map(nameOf), fields: { impact: 'divisive' } }, at); same = records.find(item => item.id === same.id); }
      // A closed notice is no longer listed, so one that is posted again stands again.
      if (kind === 'bounty') { if (change(same, { ...op, fields: { ...op.fields, status: op.fields.status || 'active' } }, at)) { if (fresh.length) spread(same, fresh, at, op.reason); return true; } }
      if (!fresh.length) return torn.length > 0;
      // A role another group knows less, or something else, about stays its own: the villagers did not hear of the wage.
      const alike = kind === 'profile' ? !op.fields.about || likeness(op.fields.about, same.profile.relation) >= .5 : !isTalk(same) || impact === same.impact || (kind !== 'deed' && !op.fields.impact);
      if (alike) return spread(same, fresh, at, op.reason);
      ids.splice(0, ids.length, ...fresh);
    }
    if (records.length >= REPUTATION_LIMITS.records) { event('full', at, op.title); return false; }
    const linked = same ?? (op.fields.event ? findRecord(records, op.fields.event) : null) ?? findRecord(records, op.title, { least: .6 });
    const id = freeId('story', `${reply.key}|${kind}|${fold(op.title)}`, taken);
    const audienceIds = kind === 'deed' && linked ? ids.filter(item => !deedIn(linked.eventId, item)) : ids;
    if (!audienceIds.length) return false;
    const record = { id, eventId: linked?.eventId ?? id, kind, title: op.title, summary: clip(op.fields.about || '', REPUTATION_LIMITS.summary), storyDate: dateAt(reply.index), audienceIds, reported: true,
      attribution: hidden ? 'alleged' : 'identified', certainty, impact, ...(verdict ? { public: verdict } : {}), significance: weightOf(op.fields.weight || '') || (kind === 'bounty' ? 'notable' : 'minor'), source, by: 'story', at };
    if (kind === 'bounty') {
      const sum = amountOf(op.fields.amount || '', currencies) ?? { amount: 0, currency: '' };
      // "A king's ransom" is no sum, but it is part of what is offered.
      if (!sum.amount && op.fields.amount) op.fields.terms = `${op.fields.terms || op.fields.about || op.title}. Reward: ${op.fields.amount}`;
      record.bounty = { amount: sum.amount, currency: sum.currency || currencies[0] || 'coins', issuer: clip(op.fields.issuer || source.name, REPUTATION_LIMITS.issuer), jurisdiction: clip(op.fields.jurisdiction || nameOf(audienceIds[0]), REPUTATION_LIMITS.jurisdiction),
        terms: clip(op.fields.terms || op.fields.about || op.title, REPUTATION_LIMITS.terms), status: statusOf(op.fields.status || '') || 'active', ...(side ? { side } : {}) };
    }
    if (kind === 'profile') record.profile = { type: typeOf(`${op.fields.type || ''} ${op.fields.type ? '' : `${op.fields.relation || ''} ${op.title}`}`), name: clip(op.title, REPUTATION_LIMITS.name), relation: clip(op.fields.relation || op.fields.about || op.title, 240), ...(organizationOf(op) ? { organization: organizationOf(op), ...orgSide(organizationOf(op)) } : {}) };
    const checked = valid(record);
    if (!checked) { view.dropped++; return false; }
    records.push(checked); taken.add(checked.id); event('added', at, checked.title);
    return true;
  }
  function spread(record, ids, at, reason) {
    const fresh = ids.filter(id => !record.audienceIds.includes(id) && !(record.kind === 'deed' && deedIn(record.eventId, id, record)));
    if (!fresh.length) return false;
    record.audienceIds.push(...fresh);
    note(record, at, REACHED + fresh.map(nameOf).join(', '), reason);
    return true;
  }
  // Groups that see one thing in different ways have an account of it each: the same event under the same headline.
  const isTalk = record => ['deed', 'rumor', 'news'].includes(record.kind);
  const isGang = id => groupSide(audiences.find(item => item.id === id)) === 'criminal', ofPublic = verdict => ({ good: 'positive', bad: 'negative' })[verdict] ?? '';
  const orgSide = name => { const side = findGroup(audiences, name)?.side ?? [...sides].find(([own]) => sameGroup(own, name))?.[1]; return side ? { side } : {}; };
  const accountsOf = record => !isTalk(record) ? [record] : records.filter(item => item === record || (isTalk(item) && item.eventId === record.eventId && (headline(item.title).fold === headline(record.title).fold || likeness(item.title, record.title) >= .67) && !item.audienceIds.some(id => record.audienceIds.includes(id))));
  // What is true of it is true for all of them.
  const inEach = (record, act) => accountsOf(record).map(act).includes(true);
  const impactSaid = (record, op) => isTalk(record) && op.fields.impact ? impactOf(op.fields.impact) : '';
  function apart(record, ids, impact, at, reason) {
    const fresh = ids.filter(id => !(record.kind === 'deed' && deedIn(record.eventId, id, record)));
    if (!fresh.length) return false;
    if (records.length >= REPUTATION_LIMITS.records) { event('full', at, record.title); return false; }
    const own = valid({ ...structuredClone(record), id: freeId('story', `${record.id}|${impact}`, taken), impact, audienceIds: fresh, by: 'story', at, log: [] });
    if (!own) return false;
    records.push(own); taken.add(own.id);
    note(own, at, `Seen as ${seenAs(impact)} by ${fresh.map(nameOf).join(', ')}`, reason);
    return true;
  }
  // Word reaches more groups. They see it as the line says, or as the group it came from. Where groups are of two
  // minds and the line names none of them, nobody is said to think better or worse of you.
  // What criminals think of it is no view of ordinary people, and the other way round: those go by what the public makes of it.
  function tell(record, ids, op, at) {
    const accounts = accountsOf(record), left = ids.filter(id => !accounts.some(item => item.audienceIds.includes(id)));
    if (!left.length) return false;
    const by = words(op.reason).map(stem);
    const pass = (list, gang) => {
      const alike = accounts.filter(item => item.audienceIds.some(id => isGang(id) === gang)), from = alike.find(item => item.audienceIds.some(id => isGang(id) === gang && words(nameOf(id)).some(word => word.length > 3 && by.includes(stem(word)))));
      const impact = impactSaid(record, op) || from?.impact || (!gang && ofPublic(record.public)) || (alike.length && alike.every(item => item.impact === alike[0].impact) ? alike[0].impact : 'neutral');
      const own = [from, record, ...accounts].find(item => item?.impact === impact);
      return own ? spread(own, list, at, op.reason) : apart(record, list, impact, at, op.reason);
    };
    return [false, true].map(gang => [left.filter(id => isGang(id) === gang), gang]).filter(([list]) => list.length).map(([list, gang]) => pass(list, gang)).includes(true);
  }
  // What a settlement calls you, or the whole world: one name each, for something it knows. nicknameDue() says when.
  // leaned: what each group thought before this reply. Where one has turned since, a nickname can still be for what
  // they knew before: the deed its reason speaks of decides which it is.
  function callYou(op, at, leaned) {
    // "“The Hero” of Arlam", "the Hero -> Arlam villagers", "Arlam villagers | the Hero": who calls you so, beside the name.
    const calls = raw => { const group = findGroup(audiences, clip(raw, REPUTATION_LIMITS.name)); return group && namesOf(group).some(name => sameGroup(name, raw)) ? raw : ''; };
    if (!op.groups.length || calls(op.title)) for (const [name, by] of [/^["“”«„](.+?)["”“»]\s*(?:of|in|from|among|by)\s+(.+)$/i, /^(.+?)\s*(?:->|→|=|:|\s[–—-])\s*(.+)$/].flatMap(pattern => { const [, one, two] = pattern.exec(op.title) ?? []; return one ? [[one, two], [two, one]] : []; }).concat([[op.fields?.about ?? op.fields?.impact ?? '', op.title]])) if (name && !calls(name) && calls(by)) { op = { ...op, title: name, groups: [by] }; break; }
    const text = quotes(squash(op.title).replace(/^(?:(?:they|people|everyone)\s+)?(?:now\s+)?(?:called|known as|calls? \S+)\s+(?=\S)/i, '')), fade = fading(records, dateAt(at - 1));
    let all = null;
    const world = () => all ??= worldAt(at);
    if (text.length > NICKNAME_MAX || isPlayerName(text, names) || names.some(name => fold(name) === fold(text))) return false;
    const due = group => nicknameDue(group, records, scoresOf(records, group, fade), isWorld(group) ? world() : null), open = op.groups.length ? [] : audiences.filter(due);
    const everyone = op.groups.some(raw => PUBLIC.test(raw)) && world().open ? reach(['The public'], at, () => true) : [];
    const named = op.groups.length ? [...everyone.map(id => audiences.find(item => item.id === id)), ...op.groups.filter(raw => !PUBLIC.test(raw)).map(raw => findGroup(audiences, clip(raw, REPUTATION_LIMITS.name)))] : open.length === 1 ? open : [];
    let given = false;
    for (const group of new Set(named)) {
      const now = group && due(group), side = now?.good ? 'good' : 'bad';
      if (now && leaned.get(group.id) && leaned.get(group.id) !== side) {
        const why = new Set(words(op.reason).filter(word => word.length > 3).map(stem)), about = kind => Math.max(0, ...records.filter(record => record.kind === 'deed' && (isWorld(group) ? worldSide(record) : record.audienceIds.includes(group.id) && deedSide(record, group)) === kind).map(record => new Set(words(`${record.title} ${record.summary}`).map(stem).filter(word => why.has(word))).size));
        if (about(now.good ? 'infamy' : 'fame') > about(now.good ? 'fame' : 'infamy')) { if (group.nickname && group.nickname.good !== now.good) continue; now.good = !now.good; }
      }
      if (now) { group.nickname = { text, ...now, at, ...(op.reason ? { why: clip(op.reason, 160) } : {}) }; given = true; }
    }
    return given;
  }
  // A new view is that of the groups the line names, and of everyone who knows it when it names none.
  function changeFor(record, op, at) {
    const ids = op.groups.length ? reach(op.groups, at) : [], impact = impactSaid(record, op);
    const done = inEach(record, item => {
      const named = item.audienceIds.filter(id => ids.includes(id));
      if (!impact || impact === item.impact || !ids.length || named.length === item.audienceIds.length) return change(item, op, at);
      const split = named.length > 0 && apart(item, named, impact, at, op.reason);
      if (split) item.audienceIds = item.audienceIds.filter(id => !named.includes(id));
      return change(item, { ...op, fields: { ...op.fields, impact: '' } }, at) || split;
    });
    return tell(records.find(item => item.id === record.id) ?? record, ids, op, at) || done;
  }
  function change(record, op, at) {
    const next = structuredClone(record), said = [];
    const impact = op.fields.impact ? impactOf(op.fields.impact) : '', weight = op.fields.weight ? weightOf(op.fields.weight) : '';
    if (impact && impact !== record.impact) { next.impact = impact; said.push(`Now ${seenAs(impact)} (was ${seenAs(record.impact)})`); }
    if (weight && weight !== record.significance) { next.significance = weight; said.push(`Now ${weight} (was ${record.significance})`); }
    const verdict = isTalk(record) && op.fields.public ? publicOf(op.fields.public) : '';
    if (verdict && verdict !== record.public) { next.public = verdict; said.push(`To the public now a ${verdict} deed`); }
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
  // What each reply did to your name. The one that writes down what people already knew does so only where it says that a line is new.
  view.turns = normalizeTurns(turns);
  let known = namesNow(records, audiences), told = filled === true || (filled === null && (records.length > 0 || audiences.length > 0)), now = null;
  const fresh = new Set();
  // Replies written before 0.6.24 say nothing of the public, sides or nicknames: what they add up to for the whole
  // world is on the page, but brings no new notice under an old reply.
  const isNew = op => ['side', 'nickname'].includes(op?.op) || !!op?.fields?.public || /legendary/i.test(op?.fields?.weight ?? '');
  let sinceNew = records.some(record => record.public) || audiences.some(group => group.side || group.nickname);
  const isHere = audience => {
    if (PUBLIC.test(audience.name)) return true;
    const place = core((typeof placeAt === 'function' && placeAt(now.index)) || '');
    return namesOf(audience).some(name => { const own = core(name.replace(/^people (?:at|in|on|of|from) /i, '')); return own.length > 0 && own.every(word => place.includes(word)); });
  };
  function noteTurn() {
    if (!now) return;
    // Kept words of a reply that was swiped away, or of this one from before, are not what was said last.
    const said = view.turns.filter(turn => turn.key !== now.key && present.has(turn.key));
    const after = namesNow(records, audiences), before = told ? known : namesNow(records.filter(record => !fresh.has(record.id)), audiences), lines = turnLines(before, after, audiences, { now: dateAt(now.index), isHere, admirers, turns: said }).filter(line => line.kind !== 'world' || sinceNew);
    if (lines.length) view.turns = [...view.turns.filter(turn => turn.key !== now.key), { key: now.key, lines }];
    known = after; told = true; now = null;
  }
  for (const reply of list) {
    if (now && now.index !== reply?.index) noteTurn();
    sinceNew ||= Array.isArray(reply?.ops) && reply.ops.some(isNew);
    if (!reply || skip.has(reply.key) || !Array.isArray(reply.ops) || !Number.isSafeInteger(reply.index) || reply.index < 0) continue;
    const at = reply.index + 1;
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) view.dropped += reply.dropped;
    if (reply.index === replacedAt) { if (reply.ops.some(op => op?.op !== 'checked')) event('replaced', at); continue; }
    if (reply.ops.length) now ??= { index: reply.index, key: reply.key };
    takeSides(reply.ops);
    const leaned = new Map(reply.ops.some(op => op?.op === 'nickname') ? audiences.map(group => [group.id, leaning(isWorld(group) ? worldAt(at) : scoresOf(records, group, fading(records, dateAt(at - 1))))]) : []);
    let changed = setSides();
    for (const op of reply.ops) {
      if (!op || typeof op.title !== 'string' || ['checked', 'side', 'nickname'].includes(op.op)) continue;
      const input = { ...op, groups: Array.isArray(op.groups) ? op.groups : [], fields: op.fields && typeof op.fields === 'object' ? op.fields : {} };
      if (['deed', 'rumor', 'news', 'bounty', 'profile'].includes(op.op)) {
        const known = told ? 0 : records.length;
        if (add(input, reply, at)) changed = true;
        if (!told && /^(?:yes|true|now|new|just now|this reply)\b/i.test(squash(input.fields.fresh))) for (const record of records.slice(known)) fresh.add(record.id);
        continue;
      }
      let record = findRecord(records, op.title, op.op === 'closed' ? { kinds: ['bounty'] } : {});
      // "The headline - why" and "the granary bounty", when only one can be meant.
      if (!record) { const cut = /^(.+?)(?:\s[-–—]\s|:\s)(.+)$/.exec(op.title); record = cut && findRecord(records, cut[1], op.op === 'closed' ? { kinds: ['bounty'] } : {}); if (record && !input.reason) input.reason = cut[2]; }
      if (!record && /\bbount(?:y|ies)\b/i.test(op.title)) {
        const open = records.filter(item => item.kind === 'bounty' && item.bounty.status === 'active'), rest = [...marks(op.title)].filter(word => word !== 'bounty'), about = open.filter(item => rest.every(word => marks(`${item.title} ${item.bounty.terms} ${item.bounty.issuer}`).has(word)));
        record = about.length === 1 ? about[0] : null;
      }
      if (!record) { view.dropped++; event('unknown', at, op.title); continue; }
      if (op.op === 'spread' ? !input.groups.every(isPerson) && tell(record, reach(input.groups, at), input, at)
        : ['confirmed', 'disputed', 'debunked'].includes(op.op) ? inEach(record, item => settle(item, input, at))
          : op.op === 'changed' ? changeFor(record, input, at) : change(record, input, at)) changed = true;
    }
    if (setSides()) changed = true;
    // Last, so that a deed of this reply counts for it.
    for (const op of reply.ops) if (op?.op === 'nickname' && typeof op.title === 'string') { if (callYou({ ...op, groups: Array.isArray(op.groups) ? op.groups : [] }, at, leaned)) changed = true; else view.dropped++; }
    if (changed) view.lastUpdate = at;
  }
  noteTurn();
  // A notice names its group as it is called now, and a group that was two once.
  view.turns = renamedTurns(view.turns, audiences);
  view.records = normalizeReputationRecords(records, audiences);
  view.now = clip(today, REPUTATION_LIMITS.storyDate);
  if (view.lastUpdate === null) for (const record of view.records) for (const at of [record.at, ...(record.log ?? []).map(entry => entry.at)]) if (Number.isSafeInteger(at) && at > (view.lastUpdate ?? 0)) view.lastUpdate = at;
  return view;
}
// What is saved back: the groups and records as shown.
export const fameValues = view => ({ 'reputation.audiences': view.audiences.map(item => ({ ...item })), 'reputation.records': structuredClone(view.records), 'reputation.filled': view.started === true, 'reputation.turns': normalizeTurns(view.turns) });
// One group's standing, from a projected view.
const counted = new WeakMap();
export function standingsOf(view) {
  let all = counted.get(view.records);
  if (!all) counted.set(view.records, all = standings(view.audiences, view.records, view.now));
  return all;
}
export const groupView = (view, id) => audienceView(view.audiences, view.audiences.find(item => item.id === id) ?? null, view.records.filter(record => record.audienceIds.includes(id)), standingsOf(view));
// Organizations nothing says which side they are on: as ['Silver Coin'], for their lorebook entries (native-group-lore.js).
// guessed: with those that only their name tells of. An entry can say better.
export function sidesOpen(view, { guessed = false } = {}) {
  const names = [...view.audiences.filter(group => group.kind === 'faction' && !group.side).map(group => group.name), ...view.records.filter(record => record.profile?.organization && !record.profile.side).map(record => record.profile.organization)];
  return names.filter((name, index) => (guessed || !sideByName(name)) && names.findIndex(other => sameGroup(other, name)) === index && !view.audiences.some(group => group.side && sameGroup(group.name, name))).slice(0, 12);
}

// ----------------------------------------------------------------- prompt --
const RANK = { legendary: -.5, major: 0, notable: 1, minor: 2 };
// told: what a group further up has heard too is described there.
function recordLine(record, view, told) {
  const own = `${record.kind}|${record.title}|${record.summary}`, isTold = told.has(own);
  told.add(own);
  const about = clip(record.summary, FAME_LIMITS.about), date = record.storyDate ? `, ${record.storyDate}` : '';
  if (record.kind === 'bounty') return `- Bounty, ${record.bounty.status}${record.certainty === 'confirmed' ? '' : `, ${record.certainty}`}: ${record.title}${isTold ? ' (as above)' : ''}. ${money(record.bounty)} from ${record.bounty.issuer}${view.audiences.some(item => item.name === record.bounty.jurisdiction) ? '' : `, valid in ${record.bounty.jurisdiction}`}. ${clip(record.bounty.terms, FAME_LIMITS.about)}`;
  if (record.kind === 'profile') return `- Known as: ${record.profile.name}${isTold ? ' (as above)' : fold(record.profile.relation) === fold(record.profile.name) ? '' : `. ${record.profile.relation}`}`;
  const verdict = record.public && !isTold ? `, a ${record.public} deed to the public` : '', end = isTold ? ' (as above)' : `${about ? `. ${about}` : ''} (from ${record.source.name}${date})`;
  if (record.kind === 'deed') return `- Deed, ${seenAs(record.impact)}${verdict}, ${record.significance}: ${record.title}${end}`;
  return `- ${record.kind === 'rumor' ? 'Rumor' : 'News'}, ${record.certainty}${record.attribution === 'alleged' ? ', the doer is not known for sure' : ''}${verdict}: ${record.title}${end}`;
}
const titlesOf = (view, joiner = '; ') => [view.fameScore > 0 ? `fame: ${view.fameLabel}` : '', view.infamyScore > 0 ? `infamy: ${view.infamyLabel}` : ''].filter(Boolean).join(joiner);
function groupBlock(view, audience, full, who, told) {
  const here = groupView(view, audience.id), own = here.isOrganization && (here.standingScore || here.likedDeeds + here.dislikedDeeds > 0);
  const standing = [here.recognitionLabel, here.isWorld && !here.fameScore && !here.infamyScore ? '' : here.judges ? titlesOf(here) : '', own ? `standing with them: ${here.standingLabel}` : '', here.nickname ? `call ${who} “${here.nickname}”` : ''].filter(Boolean).join('; ');
  const head = `${audience.name} (${audience.kind}${here.side && here.side !== 'neither' && here.isOrganization ? `, ${here.side}` : ''}): ${standing}`;
  if (!full) return head;
  const open = here.records.filter(record => !(record.kind === 'bounty' && record.bounty.status !== 'active') && record.certainty !== 'debunked');
  const order = record => record.kind === 'bounty' ? -1 : record.kind === 'profile' ? 0.5 : RANK[record.significance] + (record.kind === 'deed' ? 0 : .6);
  const sorted = open.map((record, index) => ({ record, index })).sort((a, b) => order(a.record) - order(b.record) || b.index - a.index).map(item => item.record);
  const shown = sorted.slice(0, FAME_LIMITS.perGroup), more = sorted.length - shown.length;
  return [head, ...shown.map(record => recordLine(record, view, told)), ...(more > 0 ? [`- and ${more} smaller ${more === 1 ? 'thing' : 'things'}`] : [])].join('\n');
}
// bonds, quests, abilities: which of those the chat tracks too, so each thing is reported where it belongs.
// alias: the name the player is publicly known by, when it is not their own. notices: whether
// the story is asked for what only the notices need: the organization of a public tie, how that tie is
// seen, which side posted a bounty, and what of the first writing down is new.
// lore: what the lorebook says of an organization that no side is known of, by its name.
export function famePrompt(view, { user = '', tracking = true, bonds = false, quests = false, abilities = false, alias = '', currencies = [], notices = false, lore = {} } = {}) {
  const who = squash(user) || '{{user}}', groups = view?.audiences ?? [];
  const known = groups.filter(audience => view.records.some(record => record.audienceIds.includes(audience.id))), all = view?.records ? standingsOf(view) : null, world = all?.world.open ? all.world : null;
  // Who may give the player a nickname, or another one, at this point.
  const callers = all && tracking ? groups.filter(audience => nicknameDue(audience, view.records, all.of(audience), all.world)).map(audience => isWorld(audience) ? 'the whole world' : audience.name) : [];
  if (world && tracking && !groups.some(isWorld) && groups.length < REPUTATION_LIMITS.audiences && nicknameDue({ name: 'The public' }, view.records, null, world)) callers.push('the whole world');
  // Asked for with what the lorebook says, and otherwise only where the name does not tell.
  const loreOf = name => clip(lore?.[name] ?? '', FAME_LIMITS.lore), unsaid = view?.records && tracking ? sidesOpen(view, { guessed: true }).filter(name => loreOf(name) || !sideByName(name)).slice(0, FAME_LIMITS.sides) : [];
  const template = [
    `Deed: Short headline | Among: every group that heard | Seen as: admired, condemned or neutral | To the public: good, bad or neither | Weight: minor, notable, major or legendary | Source: who saw or told it | About: one sentence`,
    `Rumor: What is said | Among: every group that heard | Seen as: admired, condemned or neutral | To the public: good, bad or neither | Source: who told it | About: one sentence`,
    `Known as: role or tie | Type: occupation, family or connection${notices ? ` | Organization: one ${who} belongs to or works with, if any` : ''} | Among: every group that heard${notices ? ' | Seen as: admired, condemned or neutral' : ''} | About: one sentence`,
    `Bounty: Short headline | Among: every group that heard | Amount: 100 ${currencies[0] || 'coins'} | Issuer: who posted it${notices ? ' | Side: lawful, or criminals and enemies' : ''} | Terms: what it asks for`,
    `Faction: an organization's name | Side: lawful, criminal or neither`,
    ...(callers.length ? [`Nickname: what they call ${who} | Among: the group | Why: what earned it`] : []),
  ];
  const counts = `A group is a village, a household, a guild, an order, never one person${bonds ? ' (how one person feels belongs in Bonds)' : ''}. Name the lasting group, such as the villagers, not the crowd of the moment, nor the brokers of an underworld apart from it${world ? '' : ', and never the whole world'}. Seen as is the side most of that group takes: people condemn cruelty and what harms them, even if a few admire it. Groups that see it differently get a line each. To the public is how ordinary people would judge the deed itself, whoever wanted it: a killing for a mafia is bad though the mafia admires it, catching a criminal is good though the gang condemns it. Legendary is only for what the whole world would speak of, such as killing or saving a king, or a deed of that weight. Faction tells once, as the lore has it, which side an organization is on.`;
  const never = `A Bounty is a price on ${who}, never one on anybody else. Not for this: chores, small talk, everyday kindness, or anything nobody else saw or was told.`;
  if (!known.length) {
    if (!tracking) return '';
    if (view.started === false) return ['<Player_Reputation>', `Nothing is written down yet about what people have heard of ${who}. In this reply, ${BLOCK_PLACEMENT}, write down what groups already know or say about ${who}, as the persona, the character card, the lore and the story so far give it: a public role or title, known ties, deeds that got around, rumors, bounties. One line each, only the kinds that apply${notices ? ', and with | New: yes at its end when it first happened or got around in this reply' : ''}:`,
      '<!--<Fame_Update>', ...template, '</Fame_Update>-->', `If no group has heard of ${who} yet, write only: Unknown. ${counts} ${never} Later replies report only what is new.`, '</Player_Reputation>'].join('\n');
    return ['<Player_Reputation>', `No group has heard of ${who} yet, so strangers know nothing about ${who}. Only if something ${who} did, or something said about ${who}, gets around to a group in this reply, report it ${BLOCK_PLACEMENT}, with the lines that apply:`,
      '<!--<Fame_Update>', ...template, '</Fame_Update>-->', `${counts} ${never} Otherwise leave the block out.`, '</Player_Reputation>'].join('\n');
  }
  const out = ['<Player_Reputation>', `What groups of people have heard about ${who}, true or not. Strangers judge ${who} by this.${alias ? ` The public knows ${who} as ${alias}.` : ''}`, ''];
  let told = new Set();
  if (world) {
    const everyone = known.find(isWorld), called = groups.find(isWorld)?.nickname?.text, heard = [...world.legends.map(record => record.title), ...all.best].filter((title, index, list) => list.indexOf(title) === index && !(everyone && view.records.some(record => record.title === title && record.audienceIds.includes(everyone.id)))).slice(0, 3);
    out.push(everyone ? groupBlock(view, everyone, true, who, told).replace(/^[^:]*/, 'The whole world') : `The whole world: Known everywhere; ${titlesOf({ fameScore: world.fame, fameLabel: FAME_TITLES[titleRank(world.fame)], infamyScore: world.infamy, infamyLabel: INFAMY_TITLES[titleRank(world.infamy)] })}${called ? `; call ${who} “${called}”` : ''}`);
    if (heard.length) out.push(`- Known for: ${heard.join('; ')}`);
  }
  let used = out.join('\n').length;
  const ranked = known.map(audience => ({ audience, latest: Math.max(...view.records.map((record, index) => record.audienceIds.includes(audience.id) ? index : -1)) })).sort((a, b) => b.latest - a.latest);
  let left = 0;
  for (const { audience } of ranked) {
    if (world && isWorld(audience)) continue;
    const next = new Set(told), full = groupBlock(view, audience, true, who, next), fits = used + full.length < FAME_LIMITS.prompt;
    const text = fits ? full : groupBlock(view, audience, false, who, next);
    if (fits) told = next;
    if (used + text.length > FAME_LIMITS.prompt + 1200) { left++; continue; }
    out.push(text); used += text.length + 1;
  }
  if (left) out.push(`(${left} more ${left === 1 ? 'group has' : 'groups have'} heard of ${who}.)`);
  const unaware = groups.filter(audience => !known.includes(audience) && !isWorld(audience));
  if (unaware.length) out.push(`Have heard nothing yet: ${unaware.map(audience => audience.name).join(', ')}`);
  out.push('', 'Rules:',
    `- A group knows only what is listed under it${world ? ' and what the whole world knows, as everyone does' : ', and someone outside every group has heard nothing'}. Knowing the name is not knowing the face: a stranger connects them only when ${who} is named, described or recognized.`,
    `- Let it show in how members of a group greet, serve, trust, warn or avoid ${who}, more the better known it is, and without reciting it. Some believe a rumor and some doubt it. An active bounty tempts those who want the money.${known.some(isOrganization) ? ` Standing with an organization is how it treats ${who}, apart from what the public thinks.` : ''}`);
  if (world) out.push(`- Rulers and strangers far away have heard of ${who} too. Where it fits, it shows: in reports and talk, in a summons, an honor, a bounty. A group with a view or a nickname of its own goes by that, anyone else by the world's.`);
  if (tracking) out.push(
    `- ${BLOCK_PLACEMENT[0].toUpperCase() + BLOCK_PLACEMENT.slice(1)}, report only what is new in this reply. Leave the block out when nothing got around. Every reply, check: did something ${who} did, or was said to have done, reach a group, spread to another one, turn out true or false, or did a bounty change?`,
    ...(unsaid.length ? [`- Not said yet with Faction: ${unsaid.map(name => `${name}${loreOf(name) ? ` (the lorebook: “${loreOf(name)}”)` : ''}`).join('; ')}. Say it once in this reply.`] : []),
    ...(callers.length ? [`- By now ${callers.join(', ')} would have a nickname for ${who}, each place its own: kind where they admire ${who}, unkind where they condemn ${who}. When one of them speaks to or about ${who}, let them use one that fits what they know, and report it with a Nickname line. No other place takes it over.`] : []),
    '<!--<Fame_Update>', ...template,
    'Spread: the headline as listed -> another group (who carried it)', 'Confirmed: the headline as listed (how)', 'Disputed: the headline as listed (why)', 'Debunked: the headline as listed (why)',
    'Changed: the headline as listed | Seen as: the new view | Why: what changed it', 'Closed: the bounty as listed | Status: paid, withdrawn or expired', '</Fame_Update>-->',
    `- ${counts} Word needs someone to carry it: people who were not there hear of it in a later reply, once somebody reaches them. A Deed is known to be true and known to be ${who}'s; anything less sure is a Rumor. ${never}`,
    `- Report each thing once: use a listed headline and group name exactly as written, a new group name only for people none of them covers, and Spread when another group hears of it.${quests ? ` A finished quest is a Deed only when a group hears of it.` : ''}${abilities ? ` An ability shown to a crowd belongs in Abilities_Update as well.` : ''}`,
  );
  out.push('</Player_Reputation>');
  return out.join('\n');
}
