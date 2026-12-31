// What the story says of its rooms, for the Building Layout. A reply describes the room its scene
// enters once, in a hidden <Room_Update> block, and later only what changed in it: things brought
// in, moved, taken away or left behind. This reads those blocks and keeps one record per room;
// building-rooms.js draws them. Pure: nothing here writes or reaches the page.
//
// Walls are named as someone sees them who comes in by the main door: that door is in the near
// wall, the far wall is opposite, then left and right.
import { locateHiddenBlocks, plainWidth, replyKey } from './reply-blocks.js';
import { pieceNamed, pieceOf } from './building-pieces.js';
import { isDescribed } from './building-rooms.js';
import { floorsAgree, readFloor } from './building-floors.js';
import { roomType } from './building-furnish.js';
import { outsideOf, placeKey, readPlace } from './building-track.js';
import { OUTSIDE, isOutsideName } from './building-grounds.js';

export const ROOMS_TAG = 'Room_Update';
export const ROOMS_KEY = /^rm[0-9a-f]{16}$/;
export const ROOM_RECORD_LIMITS = Object.freeze({ rooms: 80, items: 60, openings: 12, name: 60, place: 90, note: 120, text: 260, meters: 80 });
const L = ROOM_RECORD_LIMITS;
const clip = (text, max) => text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
const tidy = (text, max = L.text) => clip(String(text ?? '').replace(/[<>]/g, '').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').replace(/^[\s"“”]+|[\s"“”]+$/g, '').trim(), max);
const isRecord = value => !!value && typeof value === 'object' && !Array.isArray(value);
const NOTHING = /^(?:none|no|nothing|n\/a|-+|unknown|unchanged|same(?: as before)?|as before|no changes?|not (?:known|specified|mentioned)|unspecified)?\.?$/i;
const NO_OPENING = /^(?:none|no (?:windows?|doors?|other|visible)|without|windowless|doorless)\b/i;
// A leading article and a count are no part of a thing's name: "the two chairs" are chairs.
const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, eighteen: 18, twenty: 20, thirty: 24, forty: 24, several: 3, few: 3, couple: 2, pair: 2, other: 1, another: 1 };
export const itemKey = name => placeKey(String(name ?? '')).replace(/^(?:(?:his|her|their|your|its|this|that)\s+)+/u, '').replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const single = word => word.replace(/(?:sses|shes|ches|xes)$/u, end => end.slice(0, -2)).replace(/([^s])s$/u, '$1').replace(/ie$/u, 'y');
const words = name => itemKey(name).split(' ').filter(word => word && !/^(?:of|the|a|an|and|with|in|on|for|old|new|small|large|big|little)$/u.test(word)).map(single);

// ---- Reading a block -------------------------------------------------------------
// "Item: …", "**Item:** …", "2. Item: …" and "Item 2: …".
const LINE = /^[\s*_•–>#-]*(?:\d{1,2}[.)][\s*_]*)?(rooms?|sizes?|dimensions?|shapes?|floor(?:ing)?|doors?|windows?|story|state|condition|items?|things?|furniture|add(?:ed)?|moved?|gone|removed?|taken|useful(?: now| here)?|pins?)(?:\s*#?\d{1,2})?[\s*_]*:\s*(.*)$/iu;
// One entry of a list under "Items:" or "Gone:".
const ENTRY = /^\s*(?:[*•–>-]+|\d{1,2}[.)])\s*(\S.*)$/u;
const FIELD = { room: 'room', size: 'size', dimension: 'size', shape: 'shape', floor: 'floor', flooring: 'floor', door: 'door', window: 'window', story: 'story', state: 'state', condition: 'state', item: 'item', thing: 'item', furniture: 'item', add: 'item', added: 'item', move: 'moved', moved: 'moved', gone: 'gone', remove: 'gone', removed: 'gone', taken: 'gone', useful: 'useful', 'useful now': 'useful', 'useful here': 'useful', pin: 'useful' };
const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;
const UNIT = String.raw`(meters?|metres?|cm|ft\b|feet|foot|m(?![a-z])|')?(?:\s*\d{1,2}\s*(?:"|''|in(?:ch(?:es)?)?\b))?`, SIDE = String.raw`(?:\s*\(?(?:wide|width|w|deep|depth|d|long|length|l)\b\)?)?`;
const METERS = new RegExp(`${NUMBER}\\s*${UNIT}${SIDE}\\s*(?:x|×|by|\\*)\\s*${NUMBER}\\s*${UNIT}${SIDE}`, 'i');
// "6 m wide, 4 m deep" and "width 6 m, depth 4 m".
const WIDE_DEEP = new RegExp(`(?:\\b(?:width|wide)\\D{0,4})?${NUMBER}\\s*${UNIT}(?:\\s*(?:wide|across|in width))?[\\s,;]*(?:and\\s+|by\\s+)?(?:about\\s+)?(?:\\b(?:depth|deep|length)\\D{0,4})?${NUMBER}\\s*${UNIT}(?:\\s*(?:deep|long|in depth))?`, 'i');
const ACROSS = new RegExp(`${NUMBER}\\s*${UNIT}\\s*(?:across|in diameter|wide and (?:deep|long)|square)|\\bdiameter\\D{0,4}${NUMBER}\\s*${UNIT}`, 'i');
// "6 x 4.5 m" and "20 x 15 feet", in meters.
export function readSize(text, { least = 1.2, most = L.meters } = {}) {
  const said = String(text ?? ''), sides = /\b(?:width|wide)\b/i.test(said) && /\b(?:depth|deep|length|long)\b/i.test(said), across = ACROSS.exec(said);
  const found = METERS.exec(said) ?? (sides ? WIDE_DEEP.exec(said) : across && [0, across[1] ?? across[3], across[2] ?? across[4], across[1] ?? across[3], across[2] ?? across[4]]);
  if (!found) return null;
  const unit = (found[4] ?? found[2] ?? 'm').toLowerCase(), scale = /^(?:ft|feet|foot|')$/.test(unit) ? .3048 : unit === 'cm' ? .01 : 1;
  const [w, d] = [found[1], found[3]].map(value => Math.round(Number(value.replace(',', '.')) * scale * 100) / 100);
  return [w, d].every(value => Number.isFinite(value) && value > 0) ? [w, d].map(value => Math.min(most, Math.max(least, value))) : null;
}
const FAR = /\b(?:far|north(?:ern)?|back|rear|opposite)\b/, NEAR = /\b(?:near|south(?:ern)?|front|entrance|entry|door)(?=[- ](?:side|wall|left|right|end|corner)\b)|\bsame wall as the (?:main )?door\b/, LEFT = /\b(?:left|west(?:ern)?)\b/, RIGHT = /\b(?:right|east(?:ern)?)\b/;
// north-east and "north east" are the far right corner.
const fold = text => String(text ?? '').toLowerCase().replace(/[’`´]/g, "'").replace(/\b(north|south)[- ]?(east|west)(?:ern)?\b/g, (all, a, b) => `${a === 'north' ? 'far' : 'near'} ${b === 'east' ? 'right' : 'left'}`);
export const SHAPES = Object.freeze(['rectangle', 'l', 'u', 't', 'z', 'cross', 'triangle', 'alcove', 'bay', 'round', 'corners']);
// The first of these that the words fit. A room with a bay and an alcove has the alcove.
const SHAPED = [
  ['triangle', /\btriang(?:le|ular)\b|\bthree[- ]sided\b|\bwedge(?:[- ]?shaped?)?\b/],
  ['l', /\b(?:l|gamma|dog-?leg(?:ged)?)[- ]?shaped?\b/],
  ['u', /\b(?:u[- ]?shaped?|horse-?shoe)\b/], ['t', /\bt[- ]?shaped?\b/], ['z', /\b(?:[zs][- ]?shaped?|zig-?zag(?:ging|s)?|two bends|stepped)\b/],
  ['cross', /\b(?:cross|plus)[- ]?shaped?\b|\bcruciform\b|\b(?:greek|latin) cross\b|^cross$/],
  ['l', /\bcorner (?:is )?(?:cut away|missing|taken out)\b/],
  ['alcove', /\b(?:alcoves?|niches?|recess(?:ed)?|nook|apse)\b/], ['bay', /\b(?:bay|bow)\b|\bsemi-?circular\b|\bhalf[- ](?:round|circle|moon)\b/],
  ['round', /\b(?:round(?:ed)?|circular|oval|elliptical|rotunda|domed?|turret|curved|circle)\b/], ['corners', /\b(?:octagon(?:al)?|hexagon(?:al)?|polygon(?:al)?|(?:cut|angled|clipped|chamfered|bevell?ed|slanted) corners?|trapezoid(?:al)?|irregular)\b/],
];
const PLAIN_SHAPE = /^(?:an? |the )?(?:(?:plain|simple|long|narrow|wide|small|large|near(?:ly)?|roughly|almost|perfect) )*(?:rectang(?:le|ular)|squar(?:e|ish)|oblong|box(?:y|-shaped)?)\b(?!.*\b(?:with|and|plus)\b)/;
// The room's shape, and the corner or wall it is about: { kind, at }.
export function readShape(text) {
  const said = fold(text).trim();
  if (!said || NOTHING.test(said)) return null;
  // "Rectangle, round table in the middle" is a rectangle.
  const kind = PLAIN_SHAPE.test(said) ? 'rectangle' : SHAPED.find(([, test]) => test.test(said))?.[0] ?? 'rectangle';
  if (['rectangle', 'round', 'corners', 'cross'].includes(kind)) return { kind };
  const side = LEFT.test(said) ? 'left' : RIGHT.test(said) ? 'right' : '', deep = NEAR.test(said) || /\bnear\b/.test(said) ? 'near' : FAR.test(said) ? 'far' : '';
  if (kind === 'l' || kind === 'z') return { kind, at: `${deep || 'far'} ${side || 'right'}` };
  // A triangle with one corner cut away is half of its box; else its point is at a wall.
  if (kind === 'triangle' && side && deep && /\bcorner\b/.test(said)) return { kind, at: `${deep} ${side}` };
  const at = side && !(deep === 'far' && /\bfar\b[^,;]*\bwall\b/.test(said)) ? side : deep || 'far';
  // The door is in the near wall, so no point, gap or alcove can be there.
  return { kind, at: at === 'near' && kind !== 't' ? 'far' : at };
}
const HOW = '(?:brought|carried|worn|left|put(?: down)?|placed|set(?: down)?|dropped|forgotten|abandoned|added|hung|gifted|given)(?: (?:in|here|there|along|behind|down|over))? by';
const WHOSE = new RegExp(`^(?:(?:just|recently|freshly|newly) )?(${HOW}) (.+)$`, 'iu'), OWNED = /^(?:belongs to|property of) (.+)$/iu;
// "Rem this morning", "Rem for her guest": whose it is ends with the name.
const nameOnly = text => tidy(text.replace(/\s+(?:(?:this|last|for|from|earlier|just|when|while|after|before|to|at|in|on|as|during|and (?:left|put|set|then))\b|\().*$/iu, ''), L.name).replace(/[.;,]+$/u, '');
// Where a thing is, and nothing else: "center", "far wall, left", "by the window".
const PLACED = /^(?:(?:(?:just|directly|right|hanging|standing|leaning|mounted|lying|sitting|placed|set|tucked|built|pushed|centered)\s+)*(?:on|upon|atop|at|by|near|beside|besides|next to|under|underneath|beneath|below|above|over|against|along|alongside|around|in|inside|into|within|between|behind|before|opposite|across from|in front of|facing|flanking|to the (?:left|right)|left of|right of|close to|throughout)\s+\S|(?:the\s+)?(?:far|near|back|front|left|right|opposite|north|south|east|west|(?:north|south)[- ]?(?:east|west))(?:ern|most)?(?:[- ]hand)?(?:$|,|\s+(?:and\b|end|side|wall|corner|half|part|area|left|right|near|far))|[^,;]+,\s*(?:at |on |by )?(?:the |its )?(?:far|near|left|right|front|back)(?:-hand)? (?:edge|end|side|corner)$|(?:the\s+)?(?:room\s+)?(?:cent(?:er|re)|middle|corner)\b|(?:all\s+)?walls?\b)/iu;
const IN_NAME = /^(.+?)\s+((?:on|upon|atop|at|by|near|beside|next to|under|underneath|beneath|against|along|above|over|around|between|behind|inside|in|opposite|across from|in front of|close to|to the (?:left|right) of)\s+(?:the|an?|his|her|their|its|each|both|either|every|one|(?:far|near|left|right|back) )\s*\S.*)$/iu, BY_IN_NAME = new RegExp(`^(.+?)[,\\s]+(${HOW}\\s+.+)$`, 'iu');
const isThing = text => pieceNamed(text) !== 'prop' && text.split(' ').length < 5;
const isSize = text => METERS.test(text) && text.replace(METERS, '').replace(/\b(?:about|roughly|approx(?:imately)?|size|wide|deep|long|high|tall|each)\b/giu, '').replace(/[^\p{L}]/gu, '').length < 3;
// A line without its pipes, as a list of [name, detail, …]: "Oak table, center, 2 x 1 m", "Stove - far
// wall", "Bed (far wall, brought by Rem)", "Mug on the table", or several things: "table, stove, broom".
function loosely(text) {
  const out = [], cut = part => part.split(/\s*,\s*(?![^()]*\))/u).filter(Boolean);
  // "Far wall, left" is one place.
  const add = (list, part) => { if (PLACED.test(part) && list.length > 1 && PLACED.test(list.at(-1)) && !/^(?:on|by|beside|near|under|in|at|against|next)\b/iu.test(part)) list.push(`${list.pop()}, ${part}`); else list.push(part); return list; };
  const within = /^([^()]+?)\s*\(([^()]*)\)\s*[.,]?$/u.exec(text), dash = /^(.+?)(?:\s+[–—-]+|\s*—|:)\s+(.+)$/u.exec(text);
  if (within && cut(within[2]).some(part => PLACED.test(part) || isSize(part) || WHOSE.test(part))) return [cut(within[2]).reduce(add, [within[1]])];
  if (dash && !/\($/u.test(dash[1])) return [dash[2].split(/\s+[–—-]+\s+/u).flatMap(cut).reduce(add, [dash[1]])];
  for (const part of cut(text)) {
    const now = out.at(-1), plain = part.replace(/^and\s+/iu, '');
    if (now && PLACED.test(part)) add(now, part);
    else {
      const both = /^(.+?)\s+and\s+(.+)$/iu.exec(plain), each = both && both.slice(1).every(isThing) && !/\b(?:set|pair) of\b/iu.test(both[1]) ? both.slice(1) : [plain];
      // Another thing, or one more word on the last one.
      if (now && (now.length > 1 || !each.every(isThing) || isSize(part) || WHOSE.test(part))) now.push(part); else out.push(...each.map(one => [one]));
    }
  }
  return out.map(([name, ...rest]) => { const whose = BY_IN_NAME.exec(name); return whose ? [whose[1], whose[2], ...rest] : [name, ...rest]; });
}
// The entries of one line: [name, detail, …] each. "Bed | far wall; Desk | left wall" are two.
function entriesOf(value, plural = false) {
  const each = value.split(/\s*;\s*(?![^()]*\))/u).filter(Boolean), piped = each.filter(part => part.includes('|')).length;
  const lines = !piped || piped === each.length || plural && piped > 1 ? each : [value];
  return lines.flatMap(line => line.includes('|') ? [parts(line)] : loosely(tidy(line, 1000)));
}
const SEATED = /^((?:.*\s)?(?:tables?|desk|counter|bar))\s+(?:with|and)\s+((?:(?:its|the)\s+)?(?:\w+\s+){0,3}?(?:chairs?|stools?|bench(?:es)?|armchairs?))$/iu;
// One thing from its entry: its name, then where it is, its size, who brought it, a note. exact: how
// many of them were meant is kept even when it is one ("one of the chairs").
function itemOf([name, ...rest], exact = false) {
  // "Mug on the table" says where it is, and "stove (cold)" how it is.
  const spot = rest.some(text => PLACED.test(text.trim())) ? null : IN_NAME.exec(tidy(name, L.note)), aside = /^([^()]+?)\s*\(([^()]*[\p{L}][^()]*)\)$/u.exec(tidy(spot ? spot[1] : name, L.note));
  if (spot) [name, rest] = [spot[1], [spot[2], ...rest]];
  if (aside && !/^(?:[x×\d\s]+|two|three|four|five|six|seven|eight|nine|ten|twelve|pair|dozen|one)$/iu.test(aside[2])) [name, rest] = [aside[1], [...rest, aside[2]]];
  let said = tidy(name, L.name).replace(/^(?:an? |the )?(?:set|row|group|cluster|circle) of (?=(?:\d|two|three|four|five|six|seven|eight|ten|twelve)\b)/iu, ''), count = 0;
  const times = /^(.*?)\s*(?:[x×]\s*(\d{1,2})|\((?:x|×)?\s*(\d{1,2}|[a-z]+)\s*(?:x|×)?\))$/iu.exec(said), front = /^(?:all |a |the )*(\d{1,2}|[a-z]+)(?:\s*[x×])?(?: of)?\s+(.+)$/iu.exec(said), number = text => Number(text) || (Object.hasOwn(NUMBERS, text.toLowerCase()) ? NUMBERS[text.toLowerCase()] : 0);
  if (times?.[1] && number(times[2] ?? times[3])) { said = times[1].trim(); count = number(times[2] ?? times[3]); }
  else if (front && number(front[1])) { count = number(front[1]); said = /^(?:pair|couple)$/iu.test(front[1]) && pieceOf(pieceNamed(front[2])).where === 'top' ? (count = 1, `pair of ${front[2]}`) : front[2]; }
  said = said.replace(/^(?:an?|the|some|both|all)\s+(?=\S)/iu, '').replace(/[.;,]+$/u, '');
  if (!itemKey(said) || NOTHING.test(said) || /^smaller things$/iu.test(said)) return null;
  const item = { name: said.charAt(0).toLocaleUpperCase() + said.slice(1), place: '' };
  if (count > 1 || exact && count) item.count = Math.min(24, count);
  if (/^(?:another|(?:a|the) (?:second|third|fourth)|one more|an? (?:extra|additional|further))\b/iu.test(tidy(name))) item.more = true;
  const notes = [];
  // "Far wall, brought by Rem" and "far wall, 2 x 1 m" say two things in one.
  const details = rest.map(text => tidy(text, L.note)).flatMap(text => { const whose = BY_IN_NAME.exec(text), size = METERS.exec(whose ? whose[1] : text), plain = whose ? whose[1] : text; return size && !isSize(plain) ? [plain.replace(size[0], ' ').replace(/\s+/g, ' ').replace(/^[\s,;]+|[\s,;]+$/g, ''), size[0], ...(whose ? [whose[2]] : [])] : whose ? [plain, whose[2]] : [text]; }).filter(text => text && !NOTHING.test(text));
  const where = details.find(text => PLACED.test(text) && !WHOSE.test(text));
  for (const part of details) {
    const whose = WHOSE.exec(part) ?? OWNED.exec(part), size = !item.size && isSize(part) ? readSize(part, { least: .1, most: 30 }) : null;
    if (size) item.size = size;
    else if (whose && !item.by && nameOnly(whose.at(-1))) { item.by = nameOnly(whose.at(-1)); if (whose.length < 3 || !/^(?:brought|carried|worn)\b/iu.test(whose[1])) item.left = true; }
    else if (!item.place && (!where || part === where)) item.place = clip(part.replace(/^now\s+/iu, ''), L.place);
    else notes.push(part);
  }
  if (notes.length) item.note = clip(notes.join(', '), L.note);
  // "Wooden stools | … | 1.8 x 0.5 m | Three low stools": how many, and the size of them all.
  const [many = '', ...what] = !item.count && /s$/iu.test(said) ? itemKey(item.note ?? '').split(' ') : [], n = what.slice(0, 4).some(word => single(word) === headOf(said)) ? number(many) : 0;
  // "Sconces | flanking the cabinet": one on each side.
  if (!n && !item.count && /[^s]s$/iu.test(said) && /\b(?:flanking|(?:either|each) (?:side|end)|both (?:sides|ends)|(?:far|near|two|opposite) corners|facing each other)\b/iu.test(item.place)) item.count = 2;
  if (n > 1) { item.count = Math.min(24, n); if (item.size && item.size[0] / n >= .25 && item.size[0] > item.size[1] * 1.8) item.size = [Math.round(item.size[0] / n * 100) / 100, item.size[1]]; }
  return item;
}
const itemsOf = (entry, exact) => {
  // "Dining table with six chairs" is a table, and six chairs at it.
  const [, host, seats] = SEATED.exec(tidy(entry[0], L.name)) ?? [], item = host && itemOf([host, ...entry.slice(1)], exact), with_ = item && itemOf([seats.replace(/^(?:its|the) /iu, ''), `at the ${itemKey(host)}`], exact);
  return (item && with_ ? [item, with_] : [itemOf(entry, exact)]).filter(Boolean);
};
// "Chair from the table to the window" is a chair, now by the window.
const TO = /^(.+?)(?:\s+from\s+.+?)?\s*(?:\s(?:moved |pushed |dragged |shifted )?(?:to|onto|into|toward)\s|->|→)\s*(.+)$/iu;
function movesOf(value) {
  const entries = value.includes('|') ? entriesOf(value, true) : value.split(/\s*;\s*/u).flatMap(line => { const to = TO.exec(line); return to ? [[to[1], to[2]]] : entriesOf(line); });
  // "To the window" is by it, "to the left wall" is that wall, and "to the kitchen" may be out of the room.
  return entries.flatMap(([name, place = '', ...rest]) => {
    const to = /^(?:now\s+)?(?:(?:over |back )?(in)?to\s+(.+)|((?:the|his|her|their|\p{Lu}[\p{L}']*'s)\s+.+|window|door))$/iu.exec(place.trim().replace(/^from\s+.+?\s+(?=(?:to|onto|into)\s)/iu, '')), where = to && !/^the (?:left|right) of\b/iu.test(to[2] ?? to[3]) ? to[2] ?? to[3] : '';
    return itemsOf([name, where ? PLACED.test(where) ? where : `${to[1] ? 'in' : 'by'} ${where}` : place, ...rest], true).map(item => where && !PLACED.test(where) ? { ...item, to: where } : item);
  });
}
const parts = text => text.split(/\s*\|\s*/u);
// "near wall, left | to the hallway", "near wall (to the hallway)"
function openingOf([place, ...rest]) {
  place = tidy(place);
  const within = rest.length ? null : /^([^()]+?)\s*\(([^()]+)\)\.?$/u.exec(place), more = within ? within[2] : rest.map(text => tidy(text, L.note)).filter(text => !NOTHING.test(text)).join(', ');
  if (within) place = PLACED.test(more) && !/^(?:in|on)to\b/iu.test(more) ? `${within[1]}, ${more}` : within[1];
  const to = (within && place !== within[1] ? '' : more) || (/\b(?:to|into|leading to|onto) (?!the (?:left|right|far|near)\b)(.+)$/iu.exec(place)?.[1] ?? '');
  return NOTHING.test(place) || NO_OPENING.test(place) ? null : { place: clip(place, L.place), ...(to ? { note: clip(to, L.note) } : {}) };
}
const openingsOf = value => value.split(/\s*;\s*(?![^()]*\))/u).filter(Boolean).map(text => openingOf(parts(text)));

// Lamps, plants, chairs and a row of books are never worth a pin, whoever says so. "Rem's diary" is.
const PLAIN = new Set(['lamp', 'candles', 'sconce', 'plant', 'vase', 'flowers', 'rug', 'curtain', 'cushion', 'chair', 'stool', 'armchair', 'sofa', 'bench', 'chaise', 'bed', 'fourposter', 'bunkbed', 'table', 'nightstand', 'dishes', 'clothes', 'pillar', 'globe', 'coatrack', 'bookshelf', 'fireplace', 'stairs']);
export const isUseful = item => { const type = pieceNamed(item.name); return !PLAIN.has(type) && !/^(?:some |many |old |the )*(?:(?:pile|stack|row|shelf|shelves)s? of )?(?:old )?(?:books?|papers?|bottles?|paintings?|pictures?|portraits?|mirrors?)$/iu.test(item.name.trim()); };
const USEFUL = 4;

// The room changes one reply reports: [{ room, size, shape, floor, story, state, doors, windows,
// items, moved, gone }], or null without a readable block.
export function parseRoomReply(text) {
  const found = locateHiddenBlocks(text)?.found.filter(item => item.name === ROOMS_TAG) ?? [];
  if (!found.length) return null;
  const rooms = [];
  let room = null;
  const open = name => { room = { room: name, items: [], moved: [], gone: [] }; rooms.push(room); };
  for (const block of found) {
    room = null;
    // The label a list stands under: "Items:", with a thing on each line below. bare: also without bullets.
    let under = '', bare = false;
    for (const raw of plainWidth(block.body).split('\n')) {
      const line = LINE.exec(raw), entry = line ? null : ENTRY.exec(raw);
      if (!line && !(entry ? under : under && bare && /[\p{L}\p{N}]/u.test(raw))) continue;
      const word = line?.[1].toLowerCase() ?? '', field = line ? FIELD[word] ?? FIELD[word.replace(/s$/, '')] : under, value = (line ? line[2] : entry ? entry[1] : raw).replace(/^[*_\s]+|[*_\s]+$/g, '');
      if (line) { bare = !value; under = ['item', 'gone', 'moved', 'door', 'window', 'useful'].includes(field) && (bare || word.endsWith('s') || word === 'furniture') ? field : ''; }
      if (!value) continue;
      if (field === 'room') { open(tidy(value.replace(/\s*\|\s*/g, ', '), L.text)); continue; }
      if (!room) open('');
      if (field === 'size') { const size = readSize(value); if (size) room.size = size; const shape = readShape(value.replace(METERS, '')); if (shape && shape.kind !== 'rectangle' && !room.shape) room.shape = shape; }
      else if (field === 'shape') { const shape = readShape(value); if (shape) room.shape = shape; }
      else if (field === 'floor') { if (!NOTHING.test(tidy(value))) room.floor = tidy(value, L.name); }
      else if (field === 'story' || field === 'state') { const said = tidy(value); if (!NOTHING.test(said)) room[field] = said; }
      else if (field === 'door' || field === 'window') for (const opening of openingsOf(value)) { room[`${field}s`] ??= []; if (opening) room[`${field}s`].push(opening); }
      else if (field === 'gone') { for (const each of entriesOf(value, true)) { const all = /^(?:all|both|every)\b/iu.test(tidy(each[0])); for (const { name, place, count } of itemsOf(each, true)) room.gone.push({ name, ...(PLACED.test(place) ? { place } : {}), ...(all ? { all } : count ? { count } : {}) }); } }
      else if (field === 'moved') room.moved.push(...movesOf(value));
      else if (field === 'useful') { room.useful ??= []; if (!NOTHING.test(tidy(value))) room.useful.push(...entriesOf(value, true).flatMap(each => itemsOf(each)).filter(isUseful)); }
      else room.items.push(...entriesOf(value, /s$/i.test(word) || !line).flatMap(each => itemsOf(each)));
    }
  }
  const told = rooms.filter(item => item.size || item.shape || item.floor || item.story || item.state || item.doors || item.windows || item.items.length || item.moved.length || item.gone.length || item.useful);
  for (const item of told) { item.items = item.items.slice(0, L.items); for (const name of ['doors', 'windows']) if (item[name]) item[name] = item[name].slice(0, L.openings); }
  return told.length ? { rooms: told, raw: found.map(item => item.body).join('\n') } : null;
}
export const roomReplyEntries = (message, parsed, index) => [{ key: 'rm' + replyKey('', message, parsed.raw), index, rooms: parsed.rooms }];

// ---- The records ------------------------------------------------------------------
// The word that says what a thing is: the last one before what only describes it. "Desk lamp" is a
// lamp and "map table" a table, so neither is the desk or the map that stands there too.
const headOf = name => single(itemKey(name).replace(/^.*\b(?:pile|stack|heap|set|pair|row|bundle|bunch|collection|number|couple|group|piece)s? of (?=\S)/u, '').replace(/(?<=\S)\s(?:of|with|without|from|for|made|covered|carved|bearing|holding|showing|full|that|which|on|in|at|by|under|beside|near|above|against)\s.*$/u, '').split(' ').at(-1));
const GREAT = /\b(?:large|big|huge|great|grand|long)\b/iu, SMALL = /\b(?:small|little|tiny|low|narrow)\b/iu;
const sizesClash = (a, b) => GREAT.test(a) && SMALL.test(b) || SMALL.test(a) && GREAT.test(b);
// Things are found by name, then by every word of the shorter of two names for the same kind of
// thing, when that fits only one. place: where it is said to be, for two of the same name. alike:
// one of the same kind will do ("the sofa" of a couch), when there is only one.
export function findItem(items, name, { place = '', alike = false } = {}) {
  const key = itemKey(name);
  if (!key) return null;
  const spot = placeKey(place), one = list => list.find(item => spot && placeKey(item.place) === spot) ?? list[0], said = words(name), head = headOf(name);
  const exact = items.filter(item => itemKey(item.name) === key);
  if (exact.length) return one(exact);
  const same = items.filter(item => words(item.name).join(' ') === said.join(' ') && !sizesClash(item.name, name));
  if (same.length) return one(same);
  const close = said.length ? items.filter(item => { const own = words(item.name); return own.length && headOf(item.name) === head && (own.every(word => said.includes(word)) || said.every(word => own.includes(word))) && !sizesClash(item.name, name); }) : [];
  if (close.length) return close.length === 1 || new Set(close.map(item => itemKey(item.name))).size === 1 ? one(close) : close.find(item => spot && placeKey(item.place) === spot) ?? null;
  const type = alike ? pieceNamed(name) : 'prop', kin = type === 'prop' || pieceOf(type).where === 'top' ? [] : items.filter(item => pieceNamed(item.name) === type);
  return kin.length === 1 ? kin[0] : null;
}
const without = (list, item) => list.splice(list.indexOf(item), 1);
const lessOf = (item, count) => { item.count = (item.count ?? 1) - count; if (item.count < 2) delete item.count; };
function applyUpdate(record, update, index) {
  const next = { ...record, items: record.items.map(item => ({ ...item })), at: index }, first = !record.at && record.at !== 0;
  for (const name of ['size', 'shape', 'floor', 'story', 'state']) if (update[name]) next[name] = update[name];
  // One new door does not close the others: only a whole description replaces them.
  const whole = first || !!update.size && !!update.doors;
  for (const name of ['doors', 'windows']) if (update[name]) {
    const known = record[name] ?? [], was = item => known.find(other => placeKey(other.place) === placeKey(item.place)), told = update[name].map(item => ({ ...item, ...(!item.note && was(item)?.note ? { note: was(item).note } : {}) }));
    next[name] = whole ? told : [...known.filter(item => !told.some(other => placeKey(other.place) === placeKey(item.place))), ...told].slice(-L.openings);
  }
  for (const { name, place, count = 0, all } of update.gone) {
    let item = findItem(next.items, name, { place, alike: true }), left = count;
    const key = item && itemKey(item.name);
    while (item) {
      if (left && item.count > left) { lessOf(item, left); break; }
      without(next.items, item); left -= item.count ?? 1;
      if (!all && left < 1) break;
      item = next.items.find(other => itemKey(other.name) === key);
    }
  }
  const put = ({ to, more, ...item }) => { if (next.items.length < L.items) { const thing = { ...item, since: index }; if (thing.count < 2) delete thing.count; next.items.push(thing); return thing; } return null; };
  // Said again without its place, or with who brought it left out, a thing keeps what is known.
  const renew = (known, item) => {
    if (item.place) { if (known.place !== item.place) known.since = index; known.place = item.place; }
    for (const name of ['size', 'note', 'by']) if (item[name]) known[name] = item[name];
    if (item.count > 1) known.count = item.count;
    if (item.by) { if (item.left) known.left = true; else delete known.left; }
  };
  for (const item of update.moved) {
    const known = findItem(next.items, item.name, { alike: true });
    if (!known) put(item);
    // One of several goes elsewhere.
    else if (item.count && known.count > item.count) { lessOf(known, item.count); const rest = { ...known }; delete rest.count; put({ ...rest, ...item, name: known.name.replace(/([^s])s$/u, item.count > 1 ? '$&' : '$1') }); }
    else renew(known, item);
  }
  // Each line of one update is a thing of its own: two shelves on two walls are two, and the same line twice is two of it.
  const lines = [], used = new Set();
  for (const item of update.items) { const twin = lines.find(other => itemKey(other.name) === itemKey(item.name) && placeKey(other.place) === placeKey(item.place)); if (twin) twin.count = Math.min(24, (twin.count ?? 1) + (item.count ?? 1)); else lines.push({ ...item }); }
  // Described as a whole once more, a thing may have got another name.
  const again = !first && !!update.size && lines.length > 4, open = () => next.items.filter(item => !used.has(item)), found = new Map();
  const claim = (line, known) => { if (known) { used.add(known); found.set(line, known); } };
  for (const line of lines) if (!line.more) claim(line, open().find(item => itemKey(item.name) === itemKey(line.name) && placeKey(item.place) === placeKey(line.place)));
  for (const line of lines) if (!line.more && !found.has(line)) {
    const known = findItem(open(), line.name, { place: line.place });
    // "Leather chair, by the window" is not the plain chair at the left wall, when it comes in later.
    if (known && !again && !first && line.place && known.place && placeKey(line.place) !== placeKey(known.place) && words(line.name).length > words(known.name).length) continue;
    claim(line, known);
  }
  if (again) for (const line of lines) if (!line.more && !found.has(line)) { const type = pieceNamed(line.name); if (type !== 'prop') claim(line, open().find(item => pieceNamed(item.name) === type && !item.by)); }
  for (const line of lines) if (found.has(line)) renew(found.get(line), line); else { const thing = put(line); if (thing) used.add(thing); }
  // What the player could use now: told anew as a whole, so what is left out is no longer marked.
  if (update.useful) {
    for (const item of next.items) delete item.use;
    for (const line of update.useful.slice(0, USEFUL)) { const known = findItem(next.items, line.name, { place: line.place }); if (known) { renew(known, { place: known.place ? '' : line.place, note: known.note ? '' : line.note }); known.use = true; } else { const thing = put(line); if (thing) thing.use = true; } }
  }
  return next;
}
const matches = (room, name) => { const a = placeKey(name), b = placeKey(room.name); if (a === b) return true; const said = words(name), own = words(room.name); return said.length > 0 && own.length > 0 && (said.length > 1 || own.length > 1) && (said.every(word => own.includes(word)) || own.every(word => said.includes(word))); };
const roomNamed = (building, name) => { const list = building?.rooms ?? [], exact = list.filter(room => placeKey(room.name) === placeKey(name)); if (exact.length) return exact.sort((a, b) => b.last - a.last)[0]; const close = list.filter(room => matches(room, name)); return close.length === 1 ? close[0] : null; };
// "Private quarters" may be Rem's bedroom; a kitchen is no guest room, and room 12 not room 14.
const couldBe = (a, b) => { const [one, two] = [a, b].map(name => roomType(name)), number = text => /\b\d+\b/.exec(text)?.[0]; return (one === two || one === 'room' || two === 'room') && (!number(a) || !number(b) || number(a) === number(b)); };
export const recordId = (building, room) => `${building.key}|${room.key}`;

// One record per room: { id, building, room, level, size, shape, floor, story, state, doors, windows,
// items }. base: records kept from an earlier chat. replies: every room update of this chat, oldest
// first, of which the base already holds the absorbed ones. tracked: what trackPlaces found, with
// its log of where each location line was.
export function projectRooms(base, replies, { buildings = [], log = [], firstIsAbove: up = false } = {}, saved = [], absorbed = []) {
  const records = new Map(), blank = (building, room) => ({ id: recordId(building, room), building: building.name, room: room.name, items: [] });
  const named = (place, name) => {
    const read = name ? readPlace(name, saved) : null, said = read?.room || (read?.building ? '' : name), floor = name ? readFloor(name, up) : null;
    // "Outside, Alder Inn" is the ground around the inn, and so is its garden.
    if (read?.status === 'outside' || isOutsideName(name.split(',')[0])) {
      const near = read?.near && placeKey(read.near), at = near ? buildings.find(item => placeKey(item.name) === near) ?? buildings.find(item => matches(item, near)) ?? null : place?.building;
      return at ? { building: at, room: outsideOf(at) } : null;
    }
    // The building the line names, when the story knows it, otherwise where the story is.
    const other = read?.building ? buildings.find(item => placeKey(item.name) === placeKey(read.building)) ?? buildings.find(item => matches(item, read.building)) : null, building = other ?? place?.building;
    if (!building) return null;
    const here = place?.room && place.building === building ? place.room : null;
    if (here?.outside && !said) return { building, room: here };
    if (here && !here.outside && (!said || floorsAgree(here.level, floor) && placeKey(here.name) === placeKey(said))) return { building, room: here };
    const exact = said ? building.rooms.filter(room => placeKey(room.name) === placeKey(said)).sort((a, b) => Number(floorsAgree(b.level, floor)) - Number(floorsAgree(a.level, floor)) || b.last - a.last)[0] : null, room = exact ?? (here && !here.outside && matches(here, said) ? here : roomNamed(building, said));
    if (room) return { building, room };
    // A room of another name, told whole while the room the story is in has no record: that one,
    // unless the two names cannot mean the same room.
    return here && !here.outside && !records.has(recordId(building, here)) && couldBe(here.name, said) ? { building, room: here, loose: true } : null;
  };
  for (const item of normalizeRooms(base)) {
    const building = buildings.find(one => placeKey(one.name) === placeKey(item.building)) ?? null, room = building && isOutsideName(item.room) ? outsideOf(building) : building && (building.rooms.find(one => placeKey(one.name) === placeKey(item.room) && (item.level == null || one.level === item.level)) ?? roomNamed(building, item.room));
    if (room && !records.has(recordId(building, room))) records.set(recordId(building, room), { ...item, ...blank(building, room), items: item.items, at: -1 });
  }
  const steps = [...log.map(entry => ({ index: entry.index ?? Infinity, entry })), ...replies.map(reply => ({ index: reply.index, reply }))].sort((a, b) => a.index - b.index || Number(!!a.reply) - Number(!!b.reply));
  const held = new Set(Array.isArray(absorbed) ? absorbed : []), settled = replies.reduce((last, reply) => held.has(reply.key) ? Math.max(last, reply.index) : last, -1);
  let place = null;
  for (const { index, entry, reply } of steps) {
    if (entry) {
      // Whoever leaves takes along what they had with them.
      if (index > settled && place?.room && place.room !== entry.room) { const id = recordId(place.building, place.room), record = records.get(id); if (record?.items.some(item => item.by && !item.left)) records.set(id, { ...record, items: record.items.filter(item => !item.by || item.left) }); }
      place = entry.building ? entry : null;
      continue;
    }
    if (held.has(reply.key)) continue;
    const told = reply.rooms.map(update => ({ update, at: named(place, update.room) }));
    for (const { update, at } of told) {
      if (!at || at.loose && (!(update.size || update.items.length > 2) || told.some(other => other.at?.room === at.room && !other.at.loose))) continue;
      const id = recordId(at.building, at.room);
      records.set(id, applyUpdate(records.get(id) ?? blank(at.building, at.room), update, index));
    }
  }
  return records;
}
// What stands in the room now: things somebody brought along are gone while that person is.
// away: the names of the people the story knows who are not in the scene. here: who is in it.
// "Rem" is Rem Galliou when nobody in the scene is called that.
export function itemsNow(record, away = [], here = []) {
  const called = (names, by) => { const said = placeKey(by).split(' '), own = names.map(name => placeKey(name).split(' ')); return own.some(name => name.join(' ') === said.join(' ')) ? 2 : own.some(name => said.every(word => name.includes(word)) || name.every(word => said.includes(word))) ? 1 : 0; };
  return (record?.items ?? []).filter(item => !item.by || item.left || called(away, item.by) <= called(here, item.by));
}

// Records as the workspace keeps them for a new chat.
export function normalizeRooms(value) {
  if (!Array.isArray(value)) return [];
  const out = [], text = (item, name, max) => { const said = typeof item[name] === 'string' ? tidy(item[name], max) : ''; return said ? { [name]: said } : {}; };
  const pair = value => Array.isArray(value) && value.length === 2 && value.every(number => Number.isFinite(number) && number > 0 && number <= L.meters) ? value : null;
  for (const item of value.slice(0, L.rooms)) {
    if (!isRecord(item) || !tidy(item.building, L.text) || !tidy(item.room, L.text)) continue;
    const size = pair(item.size), openings = list => (Array.isArray(list) ? list : []).filter(isRecord).slice(0, L.openings).map(one => ({ ...text(one, 'place', L.place), ...text(one, 'note', L.note) })).filter(one => one.place);
    const kind = isRecord(item.shape) && SHAPES.includes(item.shape.kind) ? { kind: item.shape.kind, ...(/^(?:(?:far|near) (?:left|right)|far|near|left|right)$/.test(item.shape.at) ? { at: item.shape.at } : {}) } : null;
    out.push({
      building: tidy(item.building, L.text), room: tidy(item.room, L.text), ...(Number.isInteger(item.level) ? { level: item.level } : {}), ...(size ? { size } : {}), ...(kind ? { shape: kind } : {}), ...text(item, 'floor', L.name), ...text(item, 'story', L.text), ...text(item, 'state', L.text),
      ...(Array.isArray(item.doors) ? { doors: openings(item.doors) } : {}), ...(Array.isArray(item.windows) ? { windows: openings(item.windows) } : {}),
      items: (Array.isArray(item.items) ? item.items : []).filter(one => isRecord(one) && itemKey(one.name)).slice(0, L.items).map(one => ({ ...text(one, 'name', L.name), place: tidy(one.place ?? '', L.place), ...(Number.isInteger(one.count) && one.count > 1 && one.count < 25 ? { count: one.count } : {}), ...(pair(one.size) ? { size: pair(one.size) } : {}), ...text(one, 'by', L.name), ...(one.left === true ? { left: true } : {}), ...(one.use === true ? { use: true } : {}), ...text(one, 'note', L.note) })),
    });
  }
  return out;
}
// The records as they go along into a new chat, the room the story was in last at the end.
export const keptRooms = records => normalizeRooms([...records.values()].filter(record => record.items.length || record.size || record.story || record.state).sort((a, b) => (a.last ?? Infinity) - (b.last ?? Infinity)).slice(-L.rooms));

// ---- What a reply is told ----------------------------------------------------------
const SHAPE_WORDS = { l: 'L-shaped', u: 'U-shaped', t: 'T-shaped', z: 'zigzag', cross: 'cross-shaped', triangle: 'triangle', alcove: 'with an alcove', bay: 'with a bay', round: 'round', corners: 'with cut corners' };
const SHAPE_AT = { l: at => `${at} corner cut away`, z: at => `${at} corner cut away`, u: at => `open to the ${at}`, t: at => `stem to the ${at}`, triangle: at => at.includes(' ') ? `${at} corner cut away` : `point at the ${at} wall` };
export const shapeWords = shape => !shape || shape.kind === 'rectangle' ? '' : `${SHAPE_WORDS[shape.kind]}${shape.at ? ` (${SHAPE_AT[shape.kind]?.(shape.at) ?? `${shape.at} wall`})` : ''}`;
// A record without what the player has not found yet: the story keeps it, the plan does not show it.
const UNFOUND = /\b(?:undiscovered|unfound|unnoticed|undetected|unknown to|(?:not|never|nobody has|no one has)(?: \w+){0,2} (?:found|discovered|noticed|seen)|(?:still|remains?|as yet) (?:secret|hidden|unknown|unseen|concealed))\b/iu;
export function asFound(record) {
  if (!record || !UNFOUND.test(JSON.stringify(record))) return record;
  const kept = list => list.filter(item => !UNFOUND.test(`${item.name ?? ''} ${item.place ?? ''} ${item.note ?? ''}`)), said = text => text.split(/(?<=[.;!?])\s+/u).filter(part => !UNFOUND.test(part)).join(' ');
  const { story, state, doors, ...rest } = record, left = { story: story ? said(story) : '', state: state ? said(state) : '' };
  return { ...rest, ...(left.story ? { story: left.story } : {}), ...(left.state ? { state: left.state } : {}), ...(doors ? { doors: kept(doors) } : {}), items: kept(record.items) };
}
export const sizeWords = size => size ? `${size.map(value => String(Math.round(value * 10) / 10)).join(' x ')} m` : '';
const itemWords = item => `${item.count > 1 ? `${item.count} x ` : ''}${item.name}${[item.place, item.by ? `${item.left ? 'left' : 'brought'} by ${item.by}` : '', item.note].filter(Boolean).length ? ` (${[item.place, item.by ? `${item.left ? 'left' : 'brought'} by ${item.by}` : '', item.note].filter(Boolean).join(', ')})` : ''}`;
export function recordLines(record, here = false) {
  const openings = list => list.map(item => item.note ? `${item.place} (${item.note})` : item.place).join('; ');
  const look = [sizeWords(record.size), shapeWords(record.shape), record.floor ? `floor: ${record.floor}` : ''].filter(Boolean).join(', '), { items } = record;
  // A crowded room is told by its first things and its latest ones.
  const shown = items.length > 26 ? [...items.slice(0, 14), ...items.slice(-12)] : items;
  // Pictures and small things past the first dozen by name alone, unless there is news about them.
  const first = Math.min(...items.map(item => item.since ?? 0)), brief = item => shown.indexOf(item) >= 12 && !item.by && (item.since ?? 0) === first && ['hang', 'top'].includes(pieceOf(pieceNamed(item.name)).where) ? itemWords({ name: item.name, count: item.count }) : itemWords(item);
  return [`Room: ${record.room}, ${record.building}`, look ? `Size: ${look}` : '', record.doors?.length ? `Doors: ${openings(record.doors)}` : '', record.windows?.length ? `Windows: ${openings(record.windows)}` : '',
    record.story ? `Story: ${record.story}` : '', record.state ? `State: ${record.state}` : '', items.length ? `Items: ${shown.map(brief).join('; ')}${items.length > shown.length ? `; ${items.length - shown.length} smaller things` : ''}` : '', here && items.some(item => item.use) ? `Useful now: ${items.filter(item => item.use).map(item => item.name).join('; ')}` : ''].filter(Boolean);
}
// here: the record of the room the scene is in. where: that room's name. known: other records of
// the building. named: records of rooms the player's last message speaks of. together: groups of
// people who are close together, each { names, on }.
// outside: the name of the building whose ground outside nobody has described yet.
export function roomsPrompt({ here = null, where = '', known = [], named = [], together = [], outside = '' } = {}) {
  const lines = [], told = isDescribed(here), others = known.filter(record => record !== here && !named.includes(record)).slice(-10).map(record => `${record.room} (${[sizeWords(record.size), shapeWords(record.shape)].filter(Boolean).join(', ') || 'known'})`);
  if (here) lines.push('<Current_Room>', ...recordLines(here, true), '</Current_Room>');
  for (const record of named) lines.push('<Known_Room>', ...recordLines(record), '</Known_Room>');
  if (together.length) lines.push(`Close together now, drawn as (oo): ${together.map(group => group.names.join(' + ') + (group.on ? ` (${group.on})` : '')).join('; ')}.`);
  const changed = 'a thing brought in, moved, broken, taken away or left behind, a new detail, a new state. Nothing changed: no Room_Update.';
  const walls = '- Walls as seen from the main door: it is in the near wall, the far wall is opposite, then left and right. Meters, width x depth. "brought by NAME" leaves with them, "left by NAME" stays.';
  const secret = '- A secret room, door or passage stays out of these lines until the player finds it. Then: Door: left wall, far end | secret, behind the bookcase, leads to ROOM.';
  // Thinking comes before writing: the room first, then where everyone in it is.
  const reason = '- Reason before you write. A room without a record: what it is for and who uses it, then wall by wall what stands and hangs there in sizes that fit, a clear way of 1 m from the door to everything, nothing overlapping or adrift in the middle.';
  const people = '- Everyone, each reply: reason where they are and let their Position say it: a real spot of the room they could walk to, a seat of their own while one is free, space around them, and whom or what they face; never in furniture or walls, never crowded unless the story has them close, and out only by a door.';
  const useful = '- Useful: at most 4 things the player can see here and could use in this very scene (a key, a weapon, a letter, a clue), never furniture or decoration; the plan pins them. List them all again when that changes, or "Useful: nothing".';
  const things = '12 to 20 items: furniture first, then what hangs on walls, stands in corners and lies about (paintings, plants, lamps, rugs, small things) as suits the place, bare only where the story has it so. No people.';
  const head = `[ROOMS: the player sees a floor plan drawn from your <Room_Update>.${here ? ' Keep the story true to the room above; where they differ, the story is right.' : ''}${others.length ? ` On record already: ${others.join(', ')}.` : ''}`, frame = 'In the hidden comment all updates share, after the story, in English, with only the lines that apply:';
  const size = ['Size: 6 x 4.5 m', 'Shape: as the story has it, else rectangle; only where room and building call for it L-shaped (far right corner cut away), U, T, Z, cross, triangle, alcove or bay (left wall), round, cut corners', 'Floor: material', 'Door: near wall, left | leads to', 'Window: far wall, middle | look', 'Story: one line on what makes this room itself'];
  const item = 'Item: thing | left wall, far end (or: beside the bed, on the desk) | 2 x 1 m | note, or brought by NAME', rest = ['Moved: thing | new place', 'Gone: thing | why'], pinned = 'Useful: thing | where it lies';
  const around = outside ? [`- ${outside} has no outside on record: add it once, now, as "Room: ${OUTSIDE}, ${outside}", the 25 m of ground around it. Take what the story, the character card and the lore say of it, then reason the rest out like a site plan for its place, time and people, a purpose for every thing and nothing on top of another: the road it lies on and the way from there to the main door; what bounds it; the working side (stable, sheds, well, woodpile) and the garden side; no house but this one, of a neighbor's at most the part at the edge; trees as a row, grove, orchard or woods, flowers in beds. Floor: the ground. 8 to 16 Item lines by side and distance, front (where the main door is), back, left, right as you face that door, all around, or beside or along another thing: "Iron gate | front, 22 m", "Gravel drive | front, gate to door", "Stables | left, 10 m | 10 x 6 m", "Oaks | along the drive", "Pine forest | back, from 18 m".`] : [];
  // The room is on record, or the scene is in none: the long rule waits until a room needs it.
  if (told || !where) lines.push(head,
    ...(told ? [`- Report only what changed, things by their name above: ${changed}`] : []),
    `- ${told ? 'If' : 'When'} the scene ${told ? 'moves to' : 'enters'} a room without a record, describe that one whole, once: first gather all the story, the character card and the lore say of it, then invent with care only what they leave open. A size and arrangement of its own, ${things}${told ? '' : ` After that only what changed: ${changed}`}`,
    ...(outside ? [] : [`- Outdoors is no room: a yard, garden or street at a building goes in as "Room: ${OUTSIDE}, BUILDING", the ground all around by side and distance ("Road | front, 12 m", "Stable | left, 10 m | 10 x 6 m"), no size or doors.`]),
    ...around, reason, people, useful, walls, secret, frame, '<Room_Update>', 'Room: room, building', 'State: how it is now', item, ...rest, pinned, 'For a room without a record also:', ...size, '</Room_Update>]');
  else lines.push(head,
    `- ${where} has no record yet: describe it in this reply, or the room the scene ends in. A room without a record is described whole, once, when the scene is in it. First go through all the story, the character card and the lore say of it; invent with care only what they leave open, to fit that kind of room, its building and whoever uses it. Give each room a size, arrangement and things of its own; alike only where that world would have it so (hotel rooms, barracks), and not always then. ${things}`,
    ...around, reason, people, useful, walls, secret, frame, '<Room_Update>', 'Room: room, building', ...size, 'State: how it is now', item, pinned, '</Room_Update>]');
  return lines.join('\n');
}
