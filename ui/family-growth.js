// How a reported change meets what a card already says. "10 cm taller" moves the number
// on the card, a new tattoo or skill joins the others, and what you wrote yourself stays
// unless the report is about that very detail.
const squash = text => String(text ?? '').replace(/\s+/g, ' ').trim();
const upper = text => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const MOST = 800;

// ---------------------------------------------------------------- numbers --
const NUMBER = String.raw`\d+(?:[.,]\d+)?`, SIZES = { mm: .1, cm: 1, m: 100, in: 2.54, ft: 30.48 }, WEIGHTS = { kg: 1, lb: .4536, st: 6.35 };
const UNITS = [['mm', 'mm'], ['cm', 'cm|centimet(?:er|re)s?'], ['m', 'm|met(?:er|re)s?'], ['in', 'in|inch(?:es)?|["”″]'], ['ft', "ft|feet|foot|['’′]"], ['kg', 'kg|kilos?|kilogram(?:me)?s?'], ['lb', 'lbs?|pounds?'], ['st', 'stones?']];
const UNIT = UNITS.map(([, words]) => words).join('|'), unitOf = said => UNITS.find(([, words]) => new RegExp(`^(?:${words})$`, 'i').test(said))?.[0] ?? '';
const plain = said => Number(String(said).replace(',', '.'));
const scale = unit => unit in WEIGHTS ? WEIGHTS : SIZES;
// The first size or weight in a text: where it stands, how much it is, and how it is written.
export function measureIn(text, weight = false) {
  const said = String(text ?? '');
  const feet = !weight && /(\d)\s*(?:'|’|′|ft\.?|feet|foot)\s*(\d{1,2})\s*(?:"|”|″|''|in(?:ch(?:es)?)?\b)?/i.exec(said);
  if (feet) return { start: feet.index, end: feet.index + feet[0].length, amount: Number(feet[1]) * 30.48 + Number(feet[2]) * 2.54, unit: 'ftin', word: '' };
  for (const found of said.matchAll(new RegExp(`(${NUMBER})(\\s*)(${UNIT})(?![\\p{L}\\d])`, 'giu'))) {
    const unit = unitOf(found[3]);
    if ((unit in WEIGHTS) === weight) return { start: found.index, end: found.index + found[0].length, amount: plain(found[1]) * scale(unit)[unit], unit, word: found[2] + found[3], fine: /[.,]\d/.test(found[1]) };
  }
  // "160" alone is a height in centimetres, "1.6" one in metres.
  const bare = !weight && /^\D{0,12}(\d{2,3}|\d[.,]\d{1,2})(?![\d.,]*\s*[\p{L}%])/u.exec(said);
  if (!bare) return null;
  const metres = /[.,]/.test(bare[1]), start = bare.index + bare[0].length - bare[1].length;
  // "Y419" is a year, and nobody is 419 cm tall.
  if (/\p{L}/u.test(said.charAt(start - 1)) || plain(bare[1]) * (metres ? 100 : 1) > 300) return null;
  return { start, end: start + bare[1].length, amount: plain(bare[1]) * (metres ? 100 : 1), unit: metres ? 'm' : 'cm', word: '' };
}
const tidyNumber = value => String(Number(value.toFixed(2)));
// rough: the step came in another unit, so "two inches" on 160 cm is 165 cm and not 165.08.
function written(amount, like, rough = false) {
  if (like.unit === 'ftin') { const inches = Math.round(amount / 2.54); return `${Math.floor(inches / 12)}'${inches % 12}"`; }
  const value = amount / scale(like.unit)[like.unit];
  return `${like.unit === 'm' ? value.toFixed(2) : tidyNumber(rough && !like.fine ? Math.round(value) : value)}${like.word}`;
}
// "+10 cm", "10 cm taller", "grew by 10 cm", "lost 3 kg": how much it moved, or null.
const MORE = 'taller|higher|longer|bigger|heavier|more', LESS = 'shorter|smaller|lighter|less|thinner';
const STEPS = [
  new RegExp(`(?:^|\\s)([+−–-])\\s*(${NUMBER})\\s*(${UNIT})(?![\\p{L}\\d])`, 'iu'),
  new RegExp(`()(${NUMBER})\\s*(${UNIT})(?![\\p{L}\\d])\\s*(${MORE}|${LESS})\\b`, 'iu'),
  new RegExp(`\\b(grew|grown|grows|gained|added|up|${MORE}|shrank|shrunk|lost|down|${LESS})\\s+(?:(?:by|another|about|around|roughly|almost|nearly|over|an? extra)\\s+)*(${NUMBER})\\s*(${UNIT})(?![\\p{L}\\d])`, 'iu'),
];
const DOWN = new RegExp(`^(?:[−–-]|shrank|shrunk|lost|down|${LESS})$`, 'i');
// "Two inches taller", "a centimetre taller". And "taller than Marta" is a comparison, not growth.
const COUNTS = ['half an?', 'an?|one', 'two|a couple(?: of)?', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'], COUNTED = new RegExp(`\\b(?:${COUNTS.map(words => `(${words})`).join('|')})(?=\\s+(?:${UNIT})(?![\\p{L}\\d]))`, 'giu');
const inDigits = text => String(text ?? '').replace(COUNTED, (said, ...groups) => String(groups.slice(0, COUNTS.length).findIndex(Boolean) || .5));
const THAN = String.raw`\s*than\s+(?!.*\b(?:ago|before|earlier|last|when|once|was|were|used)\b)`, COMPARED = new RegExp(`${NUMBER}\\s*(?:${UNIT})\\s*(?:${MORE}|${LESS})${THAN}`, 'i');
export function stepIn(said) {
  const text = inDigits(said);
  for (const pattern of STEPS) {
    const found = pattern.exec(text);
    if (!found || new RegExp(`^${THAN}`, 'i').test(text.slice(found.index + found[0].length))) continue;
    const unit = unitOf(found[3]);
    return { amount: plain(found[2]) * scale(unit)[unit] * (DOWN.test(found[1] || found[4] || '') ? -1 : 1), unit, weight: unit in WEIGHTS, rest: `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}` };
  }
  return null;
}
// The value with its new size in it: "about 160 cm, tall for her age" keeps its words.
// Null when only a step is known and there is nothing to take it from.
export function resized(before, told, weight = false) {
  const step = stepIn(told);
  if (!step && COMPARED.test(inDigits(told))) return before || told;
  const now = measureIn(step ? step.rest : told, weight), old = measureIn(before, weight);
  if (step && !now) return old && step.weight === weight ? before.slice(0, old.start) + written(old.amount + step.amount, old, step.unit !== old.unit) + before.slice(old.end) : null;
  if (!now) return old ? withMore(before, told) : told;
  const source = step ? squash(step.rest) : told, at = step ? measureIn(source, weight) : now, bare = !/\p{L}{2}/u.test((source.slice(0, at.start) + source.slice(at.end)).replace(/\b(?:now|about|around|roughly|tall|at|to|is|and)\b/gi, ''));
  if (!bare) return source;
  return old && before.length > old.end - old.start && !/\b(?:birth|born|when|last|then|as an?)\b/i.test(before) ? before.slice(0, old.start) + source.slice(at.start, at.end) + before.slice(old.end) : source.slice(at.start, at.end);
}
// "Grew 10 cm", for the log.
export function sizeNote(before, after, weight = false) {
  const old = measureIn(before, weight), now = measureIn(after, weight), gap = old && now ? now.amount - old.amount : 0;
  if (Math.abs(gap) < .5) return '';
  const amount = `${tidyNumber(Math.round(Math.abs(gap) * 10) / 10)} ${weight ? 'kg' : 'cm'}`;
  return weight ? `${gap > 0 ? 'Gained' : 'Lost'} ${amount}.` : `${gap > 0 ? 'Grew' : 'Shrank'} ${amount}.`;
}

// ------------------------------------------------------------------ words --
const SMALL = new Set('a an the and or of on in at to with his her their its is are has have was were who that this very now also new for from by as he she they it some'.split(' '));
const wordsOf = text => new Set((String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(word => !SMALL.has(word)).map(word => word.length > 4 ? word.replace(/(?:ing|ed|es|s)$/, '') : word));
function joined(before, piece) {
  if (!before) return upper(piece);
  const next = /[.!?]["”’)]?$/.test(before) ? `${before} ${upper(piece)}${/[.!?]$/.test(piece) ? '' : '.'}` : `${before}; ${piece}`;
  return next.length > MOST ? before : next;
}
// Of two long texts only the part that differs, a few words around it included.
export function changedPart(before, after) {
  if (before.length + after.length < 140) return [before, after];
  const a = before.split(' '), b = after.split(' ');
  let from = 0, till = 0;
  while (from < Math.min(a.length, b.length) && a[from] === b[from]) from++;
  while (till < Math.min(a.length, b.length) - from && a.at(-1 - till) === b.at(-1 - till)) till++;
  from = Math.max(0, from - 2); till = Math.max(0, till - 2);
  return [a, b].map(words => `${from ? '… ' : ''}${words.slice(from, words.length - till).join(' ')}${till ? ' …' : ''}`);
}
// No room left for it on the card.
export const isFull = (before, piece) => joined(before, squash(piece).replace(/^\+\s*/, '')) === before;
// A long text for a small place: how it begins and what was added last.
export function bothEnds(text, most) {
  const said = squash(text);
  if (said.length <= most) return said;
  const cut = Math.round(most * .4), last = said.slice(-(most - cut - 3)), start = said.slice(0, cut).replace(/\s+\S*$/, ''), sentence = last.search(/[.;!?]\s+\S/);
  return `${start} … ${sentence >= 0 && sentence < last.length / 2 ? last.slice(sentence + 1).trim() : last.replace(/^\S*\s+/, '')}`;
}
// A new detail beside the others; one that is there already changes nothing.
export function withMore(before, piece) {
  const said = squash(piece).replace(/^\+\s*/, ''), old = wordsOf(before), mine = [...wordsOf(said)];
  return !said || (mine.length && mine.every(word => old.has(word))) ? before : joined(before, said);
}
// What a list of traits or skills says now. was: the part a report says it replaces.
export function retold(before, told, was = '') {
  if (!before) return upper(squash(told).replace(/^\+\s*/, ''));
  if (/^\+/.test(told)) return withMore(before, told);
  const old = wordsOf(before), now = wordsOf(told), kept = [...old].filter(word => now.has(word)).length;
  // The whole written anew takes the old one's place; anything less joins it.
  if (old.size && kept < now.size && kept / old.size >= .5 && now.size >= old.size) return told;
  const place = was ? before.toLowerCase().indexOf(squash(was).toLowerCase()) : -1;
  if (place >= 0) return before.slice(0, place) + told + before.slice(place + squash(was).length);
  return withMore(before, told);
}

// "Married two years ago" is out of date once told anew: "married over three years ago" takes its place there,
// and so does nearly the same sentence written once more.
const AGING = /\b(?:ago|recently|newly|just|(?:last|this) (?:spring|summer|autumn|fall|winter|year|month|week))\b/i, TIMES = /^(?:ago|recent|recently|newly|just|last|year|month|week|day|over|about|almost|nearly|more|than|\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)$/;
export function broughtUpToDate(before, told) {
  const cut = text => String(text).split(/(\s*[;,]\s+|[.!?]\s+|\s+and\s+)/), gist = text => [...wordsOf(text)].filter(word => !TIMES.test(word));
  const old = cut(before), rest = cut(told); let changed = false;
  for (let n = 0; n < rest.length; n += 2) {
    const mine = new Set(gist(rest[n]));
    const at = mine.size > 1 ? old.findIndex((piece, k) => { if (k % 2) return false; const words = gist(piece), both = words.filter(word => mine.has(word)).length; return both >= 2 && both / words.length >= (AGING.test(piece) ? .6 : both > 2 ? .75 : 2); }) : -1;
    // Said before, in a sentence that tells more: nothing to add.
    const known = at < 0 && mine.size > 2 && old.some((piece, k) => k % 2 === 0 && [...mine].every(word => wordsOf(piece).has(word)));
    if (known) { rest.splice(n, 2); n -= 2; changed = true; continue; }
    if (at < 0) continue;
    const said = rest[n].replace(/[.!?]+$/, ''), first = old[at].charAt(0), end = /[.!?]+$/.exec(old[at])?.[0] ?? '';
    old[at] = (first === first.toLocaleUpperCase() ? upper(said) : /^\p{Lu}\p{Ll}/u.test(said) && !/^\p{Lu}/u.test(first) ? said.charAt(0).toLocaleLowerCase() + said.slice(1) : said) + end;
    rest.splice(n, 2); n -= 2; changed = true;
  }
  return changed ? withMore(old.join(''), rest.join('').trim()) : null;
}

// ------------------------------------------------------------------ looks --
// "Tall and lanky, two inches taller than last year": the growth belongs to the height, the rest to the looks.
export function growthInLooks(text) {
  const kept = [], sizes = [];
  for (const piece of squash(text).split(/\s*[;,]\s*/)) {
    const step = /\b(?:hair|curls|locks|beard|nails|horns?|tail|scar|wings?)\b/i.test(piece) ? null : stepIn(piece);
    if (step && (step.weight ? /\b(?:heavier|lighter|gained|lost|kg|weigh)/i : /\b(?:taller|shorter|grew|grown|shrank|shrunk|height)\b/i).test(piece)) sizes.push({ value: piece, weight: step.weight }); else if (piece) kept.push(piece);
  }
  return { sizes, rest: sizes.length ? kept.join(', ') : squash(text) };
}
const PART = /^(?:(?:has|with|and|an?|his|her|their)\s+)*((?:[\p{L}\d'’-]+\s+){1,5})(hair|curls|locks|eyes)$/iu, LABELLED = /^(hair|eyes)\s*:\s*(.+)$/i;
const partOf = piece => { const named = LABELLED.exec(piece), found = named ? null : PART.exec(piece); return named ? { id: named[1].toLowerCase(), value: named[2] } : found ? { id: /^eyes$/i.test(found[2]) ? 'eyes' : 'hair', value: /^(?:hair|eyes)$/i.test(found[2]) ? squash(found[1]) : squash(found[1] + found[2]) } : null; };
// "Long blue hair, grey eyes, a small scar": hair and eyes have places of their own.
export function sortLooks(text) {
  const out = { hair: '', eyes: '', rest: '' }, rest = [];
  const pieces = squash(text).split(/\s*[;,]\s*(?:and\s+)?|\s+and\s+(?=(?:[\p{L}'’-]+\s+){1,3}(?:hair|eyes)\b)/iu);
  for (const piece of pieces) { const part = partOf(piece.replace(/\.$/, '')); if (part && !out[part.id]) out[part.id] = upper(part.value); else if (piece) rest.push(piece); }
  out.rest = out.hair || out.eyes ? upper(rest.join(', ')) : squash(text);
  return out;
}
// Hair or eyes that so far stand among the other looks: taken out of there when they change.
export function takenFromLooks(looks, id) {
  const pieces = String(looks ?? '').split(/(\s*[;,]\s*)/), at = pieces.findIndex((piece, n) => n % 2 === 0 && partOf(squash(piece).replace(/\.$/, ''))?.id === id);
  if (at < 0) return null;
  const value = partOf(squash(pieces[at]).replace(/\.$/, '')).value;
  pieces.splice(at ? at - 1 : 0, 2);
  return { value: upper(value), looks: upper(pieces.join('').trim()) };
}
// A detail that has a name of its own within a longer text: "Weight: 62 kg".
export function namedPiece(text, name) { return String(text ?? '').split(/;\s*/).find(piece => new RegExp(`^${name}:`, 'i').test(piece))?.replace(/^[^:]*:\s*/, '') ?? ''; }
export function withNamed(text, name, value) {
  const pieces = String(text ?? '').split(/;\s*/).filter(Boolean), at = pieces.findIndex(piece => new RegExp(`^${name}:`, 'i').test(piece)), piece = `${upper(name.toLowerCase())}: ${value}`;
  if (at < 0) return joined(text ?? '', piece);
  pieces[at] = piece;
  return pieces.join('; ').slice(0, MOST);
}
