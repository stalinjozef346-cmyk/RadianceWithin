// Somebody the story first knew only by a description ("The scarred merchant") often
// turns out to have a name. A reply says so once, as "The scarred merchant.Name: Kadomon
// Risch" in its World State block (or its Bonds block while the World State is not kept),
// and every tracker that keeps people under a name reads it from there, so one person
// never stands in two places under two names. Pure.
import { compareNames } from './family-names.js';
import { locateHiddenBlocks } from './reply-blocks.js';

const CARRIERS = new Set(['World_Update', 'World_State', 'Bonds_Update']);
const FIELD = '(?:(?:real|full|true|new|proper)\\s+)?name';
const LINE = new RegExp(`^[\\s>*•–-]*(.{1,120}?)\\s*\\.\\s*${FIELD}\\s*:\\s*(.+)$`, 'iu');
const HINT = new RegExp(`\\.\\s*${FIELD}\\s*:`, 'iu');
export const hasNamed = text => typeof text === 'string' && HINT.test(text);
const bare = text => String(text ?? '').replace(/\s+/g, ' ').replace(/^[\s*_"'“”‘’[]+|[\s*_"'“”‘’\].;,]+$/gu, '').trim();
const same = (a, b) => bare(a).toLowerCase().replace(/^(?:the|an?)\s+/, '') === bare(b).toLowerCase().replace(/^(?:the|an?)\s+/, '');
const NOBODY = /^(?:name|old name|new name|description|unknown|none|unnamed|nameless|not (?:said|given|known|yet)|no name|same|unchanged|no changes?|n\/a|\?+|-+|(?:their|his|her|its|the) (?:new |real |full )?name|<.*>|\[.*\]|\{.*\})$/iu;

// "The scarred merchant.Name: Kadomon Risch (he introduced himself)" as { name, to }.
export function nameLine(line) {
  const match = LINE.exec(String(line ?? ''));
  if (!match) return null;
  const name = bare(match[1]), to = bare(match[2].replace(/\s*[|(].*$/u, '').replace(/^(?:now\s+)?(?:known|called)\s+(?:as\s+)?/iu, ''));
  if (!name || !to || name.length > 80 || to.length > 80 || !/\p{L}/u.test(to) || /[:=]/u.test(to) || NOBODY.test(name) || NOBODY.test(to) || same(name, to)) return null;
  return { name, to };
}
// Every name a reply gives, once each.
export function namedIn(text) {
  if (!hasNamed(text)) return [];
  const found = (locateHiddenBlocks(text)?.found ?? []).filter(item => CARRIERS.has(item.name)), given = [];
  for (const block of found) for (const line of String(block.body).split('\n')) {
    const said = nameLine(line);
    if (said && given.length < 12 && !given.some(item => same(item.name, said.name))) given.push(said);
  }
  return given;
}
// Names told before the records were last saved by hand are not news to them: a save from an
// older version did not know them, and "The guard" of then may be another guard now.
export function oldNames(replies, taken) {
  let last = -1;
  for (const reply of replies) if (taken.has(reply?.key) && reply.index > last) last = reply.index;
  return reply => reply.index < last && reply.ops.length > 0 && reply.ops.every(op => op?.op === 'named');
}
// The names as one more block of a tracker's reply, before its own lines, or [].
export function namedBlocks(text) {
  const ops = namedIn(text).map(({ name, to }) => ({ op: 'named', name, to }));
  return ops.length ? [{ ops, dropped: 0, raw: `named ${JSON.stringify(ops)}` }] : [];
}
// The old names of the reply being read. They hold for that reply only: a later "The
// guard" may be another guard.
export function nameBook() {
  let at = null, book = new Map();
  const key = name => bare(name).toLowerCase().replace(/^(?:the|an?)\s+/, '');
  return {
    open(index) { if (index !== at) { at = index; book = new Map(); } },
    add(name, to) { book.set(key(name), to); },
    of(name) { return book.get(key(name)) ?? name; },
  };
}
const words = name => bare(name).toLowerCase().replace(/^(?:the|an?)\s+/, '').split(/[^\p{L}\p{N}'-]+/u).filter(Boolean);
// Whoever already stands under the new name: the same words, or the only one with a shorter or longer form of it.
export function underName(list, to, not = null) {
  const others = list.filter(item => item !== not), exact = others.find(item => same(item.name, to)) ?? others.find(item => isAlso(item, to));
  if (exact) return exact;
  const said = words(to), close = others.filter(item => { const have = words(item.name); return have.length && said.length && (have.every(word => said.includes(word)) || said.every(word => have.includes(word))); });
  return close.length === 1 ? close[0] : null;
}
// ------------------------------------------------- one entry under two names --
// The player can join two entries that are one person or group. The joined entry keeps the names it
// does not show in `also`, so a later line under any of them finds it.
export const ALSO_MAX = 8;
export const namesOf = item => [item.name, ...(Array.isArray(item.also) ? item.also : [])];
export const isAlso = (item, name) => namesOf(item).slice(1).some(own => same(own, name));
export function alsoOf(names, shown, length = 80) {
  const result = [];
  for (const raw of Array.isArray(names) ? names : []) {
    const name = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, length).trim() : '';
    if (name && !same(name, shown) && !result.some(other => same(other, name))) result.push(name);
  }
  return result.slice(-ALSO_MAX);
}
// The same entry with those other names, and without the list when there are none.
export function withAlso({ also, ...item }, names, length) { const kept = alsoOf(names, item.name, length); return kept.length ? { ...item, also: kept } : item; }

// A name that only describes somebody: "The scarred merchant", "old woman", "Tall Guard".
const ROLE = /(?:^|[\s-])(?:man|woman|boy|girl|child|kid|person|stranger|figure|voice|lady|gentleman|youth|beggar|guards?|guardsman|watchman|soldier|knight|thug|thief|bandit|merchant|trader|shopkeeper|vendor|seller|stallkeeper|innkeeper|barkeep(?:er)?|bartender|barmaid|waiter|waitress|cook|smith|blacksmith|farmer|driver|coachman|servant|maid|butler|messenger|courier|customer|receptionist|clerk|officer|captain|priest|priestess|nun|monk|healer|doctor|nurse|student|teacher|villager|traveller|traveler|elf|dwarf|demi-human|owner|leader|boss)$/iu;
export const isDescribed = name => { const said = String(name ?? '').trim(); return !!said && (/^(?:the|an?|some|one|another)\s/iu.test(said) || !/\p{Lu}|\p{Lo}/u.test(said) || ROLE.test(said)); };
// "Kadomon" is "Kadomon the fruit vendor", "Mira" is "Mira Holt", "Doran" is "Harbour master Doran"
// and "the archive keeper" is "Archive Keeper". "Emilia's father", "the mother of Emilia" and
// "Emilia and Rem" are not Emilia, "Hale Junior" is not Hale, and "Lena Hale" may be another Hale.
export const JOINED = /&|\s(?:[Aa]nd|und|et|y|e|и|і|i|й|та|och|og|oraz|en|és|ve|și|şi|dan|và|και|κι|और|และ)\s/u;
const KIN_WORDS = new Set('of to von vom van de del di da do du af av'.split(' ')), LATER = new Set('jr sr junior senior ii iii iv'.split(' '));
const nameWords = name => { const list = String(name ?? '').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean); return list.length > 1 && /^(?:the|an?)$/i.test(list[0]) ? list.slice(1) : list; };
const NICKNAME = /(?<=[\p{L}\p{N}.]) *["“„«][^"“”„«»]{1,40}["”“»] *(?=[\p{L}\p{N}])/gu;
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
  // "Mira “Red” Holt" is Mira Holt.
  const [one, two] = [a, b].map(name => String(name ?? '').replace(NICKNAME, ' '));
  return (one !== String(a ?? '') || two !== String(b ?? '')) && sameOne(one, two);
}
// The single one on record by a shorter name ("Eris") when a line gives the longer one ("Eris Boreas
// Greyrat"). "The guard" is not "The guard captain", and a name with more words around it is a sentence.
export function byShorterName(people, said, nameOf = person => person.name) {
  if (/[,;、，；/+]/u.test(said) || !bare(said).split(/\s+/).every(word => /^[^\p{Ll}]/u.test(word) || KIN_WORDS.has(word)) || isDescribed(said)) return null;
  const found = people.filter(person => !isDescribed(nameOf(person)) && nameWords(nameOf(person)).length < nameWords(said).length && sameOne(nameOf(person), said));
  return found.length === 1 ? found[0] : null;
}
// Words in another alphabet, from before the trackers were in English only: "Лиана", "桜".
export const otherAlphabet = text => typeof text === 'string' && /[^\0-\u02ff\u1e00-\u218f]/.test(text) && /(?=\p{L})\P{Script=Latin}/u.test(text);
// The rule for a prompt, only while somebody it lists is known by a description, or by a name in
// another alphabet.
export function namingRule(names, user) {
  const all = [...new Set(names)], foreign = all.filter(otherAlphabet).slice(0, 6), who = all.filter(name => isDescribed(name) && !otherAlphabet(name)).slice(0, 6);
  return [
    who.length ? `Listed by a description so far: ${who.join(', ')}. As soon as the story has told ${user} what one of them is called, write it here once, such as ${who[0]}.Name: their name, and use that name in every block of this reply and from then on.` : '',
    foreign.length ? `Listed in another alphabet: ${foreign.join(', ')}. In this reply, write each of them once as ${foreign[0]}.Name: their name in its usual English spelling, and use that one in every block of this reply and from then on.` : '',
  ].filter(Boolean).join(' ');
}
// "Everyone present", "all who were in the room", "the whole room": whoever was in the scene, not
// the whole world. A tracker asks who that was then (see castAt in native-story-time.js).
export const ALL_THERE = /^(?:(?:every(?:one|body)|all)(?: else)? (?:of those\b|(?:who|that|present|there|here|around|nearby|close|within|watching|gathered|aboard)\b|(?:in|inside|at|on) (?:the|this|that) ).*|those (?:present|there|nearby|around)\b.*|(?:the )?(?:people|characters|others) (?:present|there)\b.*|the (?:whole |entire )?(?:room|party|table|group))$/iu;
// What a note says of somebody who does not know: "(asleep)", "(only suspects)", "(did not notice)".
export const MISSED_NOTE = /\b(?:unaware|oblivious|clueless|asleep|unconscious|absent|unconvinced|unsure|uncertain|unconfirmed|suspects?|suspected|suspicious|guess(?:es|ed)?|wonders?|almost|nearly|might|may|maybe|perhaps|possibly|partly|partially|doubts?|not (?:yet|aware|sure|certain|present|there|told|fully|in on)|still (?:not|in the dark|hidden)|(?:saw|noticed|knows?|heard) nothing)\b|(?:\bnot|n['’]t|\bnever|\bcannot)(?: \p{L}+)? (?:see|saw|notic|feel|felt|hear|know|knew|learn|find|found|understand|realis|realiz|work|catch|caught)/iu;
// The people a line names, without the notes behind them and without whoever a note says does not
// know: "Mira (saw it) and Old Tomas (asleep), Lena" is "Mira, Lena".
export const withoutMissed = text => String(text ?? '').replace(/([^,，、;；|()]{0,120})\(([^()]{0,300})\)/g, (whole, before, note) => {
  if (!MISSED_NOTE.test(note)) return `${before} `;
  const at = Math.max(before.lastIndexOf(' and '), before.lastIndexOf(' & '));
  return at < 0 ? ' ' : `${before.slice(0, at)}, `;
});
