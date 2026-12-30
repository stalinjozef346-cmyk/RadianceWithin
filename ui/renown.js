// What people think of the player, worked out from the reports each group has heard: Fame and Infamy with
// ordinary people, the standing with an organization, what the whole world thinks, and the nicknames.
// - A deed is good or bad to the public whoever asked for it (record.public). An organization's own view of it
//   (record.impact) is its standing with you: a killing for a mafia pleases the mafia and is still a bad deed.
// - The world as a whole knows you once enough settlements do, or by a deed of world weight.
// - While you do nothing notable, every title falls by one after each FADE_DAYS of story time. Nothing is written
//   down for that: the scores are counted anew from the deeds and their dates.
// Pure: no DOM, no host.
import { remembered } from './remembered.js';
import { daysBetween, pointOf } from './story-due.js';

export const WEIGHTS = Object.freeze({ minor: 4, notable: 12, major: 25, legendary: 40 });
export const FADE_DAYS = 30, WORLD_AFTER = 5, NICKNAME_MAX = 40;
// Fame, Infamy and standing have a title for each step of their score.
export const FAME_TITLES = Object.freeze(['No acclaim recorded', 'Appreciated', 'Respected', 'Celebrated', 'Renowned']);
export const INFAMY_TITLES = Object.freeze(['No notoriety recorded', 'Questioned', 'Distrusted', 'Notorious', 'Widely condemned']);
const LIKED = ['Nothing between you yet', 'Useful', 'Trusted', 'Valued', 'Honored'], DISLIKED = [LIKED[0], 'Doubted', 'Unwelcome', 'Despised', 'Hated'];
const STEPS = [0, 1, 15, 40, 70];
export const titleRank = score => STEPS.findLastIndex(step => score >= step);
// divided: some of what they know speaks for the player and as much against. past: they knew something, and it has faded.
export const FORGOTTEN = 'Hardly remembered';
export const standingLabel = (score, divided = false, past = false) => !score && divided ? 'Neither for nor against you' : !score && past ? FORGOTTEN : (score < 0 ? DISLIKED : LIKED)[titleRank(Math.abs(score))];

// ----------------------------------------------------------------- groups --
export const SIDES = Object.freeze(['lawful', 'criminal', 'neither']);
const CRIME = /\b(?:crim(?:e|es|inals?)|outlaws?|bandits?|brigands?|robbers?|gang(?:s|sters?)?|cult(?:s|ists?)?|syndicate|thie(?:f|ves)|smugglers?|assassins?|slavers?|traffickers?|pirates?|underworld|black ?market|cartel|mafia|mafiosi|yakuza|mob|triads?|cosa nostra|camorra|ndrangheta|bratva|gumi|mobsters?|hitmen|terrorists?)\b/i;
// The same in other languages, for the names of a story told in one of them.
const CRIME_ABROAD = /(?<!\p{L})(?:dieb(?!esf)|räuber|banditen|verbrecher|schmuggler|piraten|złodzie|bandyc|bandyt|przestępc|przemytni|ladr(?:on|ões|i(?!\p{L}))|bandidos|bandit[ios](?!\p{L})|criminales|contraband|piratas|voleurs|criminels|contrebandiers|воров|бандит|преступ|разбойни|мафи|пират)|盗賊|ヤクザ|暴力団|マフィア|山賊|海賊|犯罪|闇ギルド|裏社会|盗贼|強盗|强盗|黑帮|土匪|山贼/iu;
const LAW = /\b(?:law(?:ful\w*|men)?|police|[a-z]{1,3}pd|fbi|cia|dea|interpol|europol|carabinieri|detectives?|watch|guards?|knights?|magistrates?|(?:supreme|high|royal|imperial|king['’]s|queen['’]s|crown|district|county|city|state|federal|local) courts?|courts?(?= of (?:law|justice|appeals?)\b)|(?<=^(?:the )?)court(?=$)|sheriff\w*|marshals?|constab\w+|army|military|garrison|navy|government|council|senate|parliament|ministry|fire (?:brigade|department))\b/i;
// They hunt criminals and are none: the Thieves' Bane Guild, the Crime Investigation Office.
const HUNTERS = /\b(?:bane|slayers?|hunters?|takers?|catchers?|against|anti|stop|victims?|investigat\w*|prevention|units?|division|office|ministry)\b/i;
// Ordinary people of a place, whatever it is called: the Pirate Cove residents are no pirates.
const headOf = name => name.split(/\s+(?:of|at|in|on|from|near|around)\s/i)[0];
const FOLK = /\b(?:residents|villagers|townsfolk|townspeople|townsmen|citizens|inhabitants|locals|commoners|populace|population|islanders|settlers|colonists)$/i, HIDDEN = /\b(?:underworld|black ?market|camp|hideout|den|lair)\b/i;
const FOLK_ABROAD = /(?<!\p{L})(?:(?:dorf|stadt|an)?bewohner|einwohner|bürger|dorfleute|mieszka(?:ńcy|ńców)|wieśniacy|obywatele|aldeanos|habitantes|residentes|vecinos|ciudadanos|moradores|aldeões|cidadãos|villageois|habitants|citoyens|abitanti|cittadini|жители|горожане|селяне)(?!\p{L})|村人|村民|住民|住人|市民|町民|居民|镇民|주민/iu;
export const isFolkAbroad = name => FOLK_ABROAD.test(name);
export const isFolk = name => FOLK.test(headOf(name)) || isFolkAbroad(name);
export const sideByName = remembered(name => isFolk(name) && !HIDDEN.test(name) ? '' : (CRIME.test(name) || CRIME_ABROAD.test(name)) && !LAW.test(name) && !HUNTERS.test(name) ? 'criminal' : LAW.test(name) && !CRIME.test(name) ? 'lawful' : '');
// Lawful, criminal or neither: as the player or the story said, else as the name says. '' while nothing tells.
export const sideOf = group => group.side || sideByName(group.name);
const isCriminal = group => sideOf(group) === 'criminal';
export const isWorld = group => /^the public$/i.test(group.name);
// Whoever happened to be there.
const isCrowd = name => /^people (?:at|in|on|aboard|who)\b/i.test(name);
// People of one roof, or of one part of a town.
const HOUSE = /\b(?:households?|mansion|manor|castle|palace|estate|inn|tavern|camp|ship|dungeon|tower|temple|church|school|academy|hospital|prison|guild ?hall|shop|store|warehouse|loot house|house)\b(?! (?:town|city|village)\b)|(?<!\p{L})(?:anwesen|herrenhaus|schloss|burg|dwór|dworu|zamek|zamku|mansión|castillo|palacio|manoir|château)(?!\p{L})|屋敷|邸|館|王宮/iu;
const QUARTER = /\b(?:markets?|districts?|streets?|slums?|quarters?|docks?|harbou?r|square|alleys?|neighbou?rhood|ward|block|road)\b(?! (?:town|city|village)\b)/i;
// Some of a place's people are not the place: the village elders, the children of Arlam.
const SOME = /\b(?:elders?|leaders?|officials|children|kids|women|girls|boys|men|youths?|beggars|orphans|refugees|workers|farmers|fishermen|vendors|shopkeepers|traders|merchants|students|guests|patrons|soldiers|hunters|priests)$/i;
// Few enough to keep it to themselves: a crew, a camp.
const FEW = /\b(?:households?|mansion|manor|camp|crew|party|family|squad|team)\b/i;
// Ordinary people of a place have only their own view; every other group also has a standing with you.
const isHouse = remembered(name => HOUSE.test(name)), isSome = remembered(name => QUARTER.test(name) || SOME.test(headOf(name)));
export const isOrganization = group => group.kind !== 'place' ? !isCrowd(group.name) : isHouse(group.name);
export const isSettlement = group => group.kind === 'place' && !isOrganization(group) && !isWorld(group) && !isCriminal(group) && !isSome(group.name);

// ------------------------------------------------------------------ deeds --
const isKnown = record => record.kind === 'deed';
// Whether a report speaks for or against the player at one group: 'fame', 'infamy' or ''. Ordinary people judge
// for themselves. An organization knows what the public makes of it, and criminals are no judge of either.
export function speaksOf(record, group) {
  // What divides a group speaks for neither side.
  if (isCriminal(group) || record.impact === 'mixed') return '';
  if (record.public && isOrganization(group)) return record.public === 'bad' ? 'infamy' : record.impact === 'negative' ? '' : 'fame';
  return record.impact === 'positive' ? 'fame' : record.impact === 'negative' ? 'infamy' : '';
}
// Only what is known for sure adds to a title.
export const deedSide = (record, group) => isKnown(record) ? speaksOf(record, group) : '';
// The same for the whole world, which hears of it from more than one side.
export const worldSide = record => record.public ? { good: 'fame', bad: 'infamy' }[record.public] : { positive: 'fame', negative: 'infamy' }[record.impact] ?? '';

const pointAt = remembered(text => pointOf(text)), apart = (from, to) => from && to ? daysBetween(pointAt(from), pointAt(to)) : null;
// How many titles every score has lost before each report, and since the last one, for want of anything notable.
// One clock for all: whoever makes a name in one place is not forgotten in the others meanwhile.
export function fading(records, now = '') {
  let last = '', gone = 0, quiet = 0;
  const steps = date => { quiet = Math.max(0, apart(last, date) ?? 0); const due = Math.floor(quiet / FADE_DAYS), more = Math.max(0, due - gone); gone += more; return more; };
  const before = records.map(record => {
    const lost = steps(record.storyDate);
    // A deed added later for an earlier day does not turn the clock back.
    if (isKnown(record) && WEIGHTS[record.significance] >= WEIGHTS.notable && record.storyDate && (apart(last, record.storyDate) ?? 0) >= 0) { last = record.storyDate; gone = 0; }
    return lost;
  });
  const after = steps(now);
  // For the page: only what has faded by now.
  return { before, after, quiet, gone: quiet >= FADE_DAYS ? gone : 0 };
}
// adds(record): the names of the scores it counts for, and with how much: [[name, weight]]. A title falls to the first
// score of the one below it. What a deed of world weight brought never falls below the second title.
// How many titles are lost up to each report, all together.
const lostUpTo = new WeakMap();
function sumsOf(before) {
  let sums = lostUpTo.get(before);
  if (!sums) { sums = [0]; for (const lost of before) sums.push(sums.at(-1) + lost); lostUpTo.set(before, sums); }
  return sums;
}
// among: the places of the records to count, where the others are known to add nothing.
function counted(records, fade, adds, least = 0, among = records.keys()) {
  const scores = {}, legends = new Set();
  const fall = steps => { for (; steps > 0; steps--) for (const name of Object.keys(scores)) { const rank = titleRank(scores[name]); if (rank > (legends.has(name) ? 2 : least)) scores[name] = STEPS[rank - 1]; } };
  const sums = sumsOf(fade.before);
  let next = 0;
  const fallTo = end => { fall(sums[end] - sums[next]); next = end; };
  for (const index of among) {
    fallTo(index + 1);
    for (const [name, weight] of adds(records[index])) { scores[name] = Math.min(100, (scores[name] ?? 0) + weight); if (weight >= WEIGHTS.legendary) legends.add(name); }
  }
  fallTo(records.length);
  fall(fade.after);
  return scores;
}
// Everything one group's reports add up to. fade: see fading(), of the same records.
export function scoresOf(records, group, fade = fading(records)) {
  // Several reports of one event are one event, as big as the biggest of them.
  const events = new Map(), here = [];
  for (let index = 0; index < records.length; index++) if (records[index].audienceIds.includes(group.id)) here.push(index);
  for (const record of here.map(index => records[index])) if (record.certainty === 'confirmed' && record.attribution === 'identified' && !(WEIGHTS[events.get(record.eventId)?.significance] >= WEIGHTS[record.significance])) events.set(record.eventId, record);
  const { fame = 0, infamy = 0, liked = 0, disliked = 0 } = counted(records, fade, record => {
    if (!isKnown(record)) return [];
    const side = deedSide(record, group), view = { positive: 'liked', negative: 'disliked' }[record.impact], weight = WEIGHTS[record.significance];
    return [side, view].filter(Boolean).map(name => [name, weight]);
  }, 0, here);
  const { known = 0 } = counted(records, fade, record => events.get(record.eventId) === record ? [['known', WEIGHTS[record.significance]]] : [], 1, here);
  return { fame, infamy, standing: liked - disliked, divided: liked > 0, recognition: known, events: events.size };
}

// ------------------------------------------------------------------ world --
// What the whole world thinks: the title that WORLD_AFTER settlements agree on, or what a deed of world weight
// brought once people in general know that it was you. places: the settlements that count, for each side.
export function worldStanding(audiences, records, fade = fading(records)) {
  const groups = new Map(audiences.map(group => [group.id, group])), own = audiences.filter(isSettlement).map(group => ({ group, scores: scoresOf(records, group, fade) }));
  // People of one roof, a circle of a few, and an organization that wanted a bad deed done can keep it to themselves.
  const isOut = (id, record) => { const group = groups.get(id); return !!group && !isCriminal(group) && !(isOrganization(group) && record.impact === 'positive' && worldSide(record) === 'infamy') && group.kind !== 'circle' && !(group.kind === 'place' ? isOrganization(group) : FEW.test(group.name)); }, legends = new Map();
  for (const record of records) if (isKnown(record) && record.significance === 'legendary' && worldSide(record) && record.audienceIds.some(id => isOut(id, record)) && !legends.has(record.eventId)) legends.set(record.eventId, record);
  const { fame = 0, infamy = 0 } = counted(records, fade, record => legends.get(record.eventId) === record ? [[worldSide(record), WEIGHTS.legendary]] : []), scores = { fame, infamy }, places = {};
  for (const side of ['fame', 'infamy']) {
    const ranked = own.filter(item => titleRank(item.scores[side]) >= 2).sort((a, b) => b.scores[side] - a.scores[side]);
    places[side] = ranked.map(item => item.group);
    scores[side] = Math.max(scores[side], ranked[WORLD_AFTER - 1]?.scores[side] ?? 0);
  }
  return { ...scores, open: scores.fame > 0 || scores.infamy > 0, places, legends: [...legends.values()] };
}

// -------------------------------------------------------------- nicknames --
// Which side a nickname would speak for now: the higher title, from the second one on. '' while there is none.
export const leaning = ({ fame, infamy }) => titleRank(Math.max(fame, infamy)) < 2 || fame === infamy ? '' : fame > infamy ? 'good' : 'bad';
// Whether a group may give the player a nickname, or another one: it has none and thinks something of them, it has
// heard of a greater deed than the one it was for, or it has turned on them. { good, weight } or null.
export function nicknameDue(group, records, scores, world = null) {
  if (!(isSettlement(group) || isWorld(group))) return null;
  const now = isWorld(group) ? world : scores, side = now && leaning(now);
  if (!side) return null;
  const good = side === 'good', wanted = good ? 'fame' : 'infamy', heard = isWorld(group) ? records.filter(record => worldSide(record) === wanted) : records.filter(record => record.audienceIds.includes(group.id) && deedSide(record, group) === wanted);
  const weight = Math.max(0, ...heard.filter(isKnown).map(record => WEIGHTS[record.significance])), has = group.nickname;
  return !has || (has.for ?? (has.good ? 'good' : 'bad')) !== side || weight > has.weight ? { good, weight } : null;
}
export function normalizeNickname(value) {
  if (!value || typeof value !== 'object' || typeof value.text !== 'string' || typeof value.good !== 'boolean') return null;
  // An empty one was taken away by the player: it does not come back for the same deed. for: what the group thought of
  // the player when the player wrote it, where the nickname says the opposite.
  return { text: value.text.replace(/\s+/g, ' ').trim().slice(0, NICKNAME_MAX), good: value.good, weight: Object.values(WEIGHTS).includes(value.weight) ? value.weight : 0, ...(['good', 'bad'].includes(value.for) && (value.for === 'good') !== value.good ? { for: value.for } : {}),
    ...(typeof value.why === 'string' && value.why.trim() ? { why: value.why.replace(/\s+/g, ' ').trim().slice(0, 160) } : {}), ...(Number.isSafeInteger(value.at) && value.at !== 0 ? { at: value.at } : {}) };
}
