// Somebody the story first knew only by a description ("The scarred merchant") often
// turns out to have a name. A reply says so once, as "The scarred merchant.Name: Kadomon
// Risch" in its World State block (or its Bonds block while the World State is not kept),
// and every tracker that keeps people under a name reads it from there, so one person
// never stands in two places under two names. Pure.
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
  const others = list.filter(item => item !== not), exact = others.find(item => same(item.name, to));
  if (exact) return exact;
  const said = words(to), close = others.filter(item => { const have = words(item.name); return have.length && said.length && (have.every(word => said.includes(word)) || said.every(word => have.includes(word))); });
  return close.length === 1 ? close[0] : null;
}
// A name that only describes somebody: "The scarred merchant", "old woman", "Tall Guard".
const ROLE = /(?:^|[\s-])(?:man|woman|boy|girl|child|kid|person|stranger|figure|voice|lady|gentleman|youth|beggar|guards?|guardsman|watchman|soldier|knight|thug|thief|bandit|merchant|trader|shopkeeper|vendor|seller|stallkeeper|innkeeper|barkeep(?:er)?|bartender|barmaid|waiter|waitress|cook|smith|blacksmith|farmer|driver|coachman|servant|maid|butler|messenger|courier|customer|receptionist|clerk|officer|captain|priest|priestess|nun|monk|healer|doctor|nurse|student|teacher|villager|traveller|traveler|elf|dwarf|demi-human|owner|leader|boss)$/iu;
export const isDescribed = name => { const said = String(name ?? '').trim(); return !!said && (/^(?:the|an?|some|one|another)\s/iu.test(said) || !/\p{Lu}|\p{Lo}/u.test(said) || ROLE.test(said)); };
// The rule for a prompt, only while somebody it lists is known by a description.
export function namingRule(names, user) {
  const who = [...new Set(names.filter(isDescribed))].slice(0, 6);
  return who.length ? `Listed by a description so far: ${who.join(', ')}. As soon as the story has told ${user} what one of them is called, write it here once, such as ${who[0]}.Name: their name, and use that name in every block of this reply and from then on.` : '';
}
