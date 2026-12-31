// The story clock: a 24-hour time of day and a calendar line, kept apart.
// The World State's clock moves only with the story: a story reply, the
// character's own status block or the author sets it. (liveClock can still run
// a clock in real time, every real minute between messages moving it on a
// minute up to CLOCK_GAP_CAP per gap, but the World State no longer asks it to.)
//
// Pure: no host or DOM access, so the native tracker, the workspace page and
// the live ticker share it.
import { remembered } from './remembered.js';

export const CLOCK_GAP_CAP = 30 * 60000;
const DAY = 1440;

// Parts of the day a story names instead of a time. Each has the time it
// stands for when the clock has none yet, and the hours it covers: a clock
// already inside them is kept ("Evening" at 19:40 stays 19:40).
const PARTS = [
  ['small hours', 3, 1, 5], ['before dawn', 4, 3, 6], ['early morning', 7, 5, 8], ['late morning', 11, 10, 12], ['morning', 9, 5, 12],
  ['dawn', 6, 5, 7], ['sunrise', 6, 5, 7], ['daybreak', 6, 5, 7], ['midday', 12, 11, 14], ['noon', 12, 11, 14],
  ['early afternoon', 13, 12, 15], ['late afternoon', 17, 15, 18], ['afternoon', 15, 12, 18], ['early evening', 18, 17, 20],
  ['late evening', 21, 20, 24], ['evening', 19, 17, 22], ['dusk', 19, 18, 21], ['sunset', 19, 18, 21], ['twilight', 19, 18, 21],
  ['midnight', 0, 23, 1], ['late night', 23, 22, 4], ['nighttime', 22, 20, 5], ['night', 22, 20, 5],
];
const PART_WORDS = new RegExp(`\\b(?:${PARTS.map(([word]) => word.replace(/ /g, '\\s+')).join('|')})\\b`, 'i');
const partOf = word => PARTS.find(([name]) => name === word.toLowerCase().replace(/\s+/g, ' '));

const pad = n => String(n).padStart(2, '0');
export const formatClock = minutes => { const m = ((Math.round(minutes) % DAY) + DAY) % DAY; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };

// "14:35", "2:35 pm", "9pm", "14h35", "noon", "midnight". Null when the text names no time.
const HHMM = /\b([01]?\d|2[0-3])\s*[:h]\s*([0-5]\d)\s*(a\.?\s?m\.?|p\.?\s?m\.?)?(?![\p{L}\p{N}])/iu;
const HOUR_AMPM = /\b(1[0-2]|0?[1-9])\s*(a\.?\s?m\.?|p\.?\s?m\.?)(?![\p{L}])/iu;
function clockMatch(text) {
  const source = String(text ?? '');
  let match = HHMM.exec(source);
  if (match) {
    let hour = Number(match[1]);
    const half = match[3]?.toLowerCase().replace(/[^ap]/g, '');
    if (half && hour > 12) return null;
    if (half === 'p' && hour < 12) hour += 12;
    if (half === 'a' && hour === 12) hour = 0;
    return { index: match.index, length: match[0].length, minutes: hour * 60 + Number(match[2]) };
  }
  match = HOUR_AMPM.exec(source);
  if (match) {
    let hour = Number(match[1]);
    if (/p/i.test(match[2]) && hour < 12) hour += 12;
    if (/a/i.test(match[2]) && hour === 12) hour = 0;
    return { index: match.index, length: match[0].length, minutes: hour * 60 };
  }
  match = PART_WORDS.exec(source);
  if (match) {
    const [, hour, from, to] = partOf(match[0]);
    return { index: match.index, length: match[0].length, minutes: hour * 60, part: [from * 60, to * 60] };
  }
  return null;
}
// A line that gives the time, with that time as HH:MM: the last one of "14:20 → 14:45" or
// "14:20 - 14:45", and what other languages write ("20.30", "20 Uhr", "20h", "午後8時30分").
export const latestOf = text => { const steps = String(text ?? '').split(/\s*(?:→|➔|➜|[-=]+>)\s*/).filter(step => step.trim()); return steps.length > 1 ? steps.at(-1) : String(text ?? ''); };
export function clockLine(text) {
  const said = latestOf(String(text ?? '').replace(/[０-９]/g, digit => String(digit.charCodeAt(0) - 0xff10)).replace(/：/g, ':'))
    .replace(/(午前|午後|上午|下午|早上|晚上|오전|오후)?\s*(\d{1,2})\s*(?:時|时|點|点|시)(?!間|间|간)\s*(?:(\d{1,2})\s*[分분]|(半|반))?/g, (whole, half, hour, minute, thirty) => Number(hour) > 24 ? whole : ` ${pad((Number(hour) % 12 === Number(hour) && /午後|下午|晚上|오후/.test(half ?? '') ? Number(hour) + 12 : /午前|上午|早上|오전/.test(half ?? '') ? Number(hour) % 12 : Number(hour)) % 24)}:${thirty ? '30' : pad(minute ?? 0)} `)
    .replace(/(?<![\d.])([01]?\d|2[0-3])\.([0-5]\d)(?![\d.])/g, '$1:$2').replace(/(?<![\d:])24:([0-5]\d)/g, '00:$1')
    .replace(/^\s*([01]\d|2[0-3])([0-5]\d)\s*(?:h|hrs?|hours?)?\.?\s*$/i, '$1:$2')
    // "in 2h" and "2h later" are not a time of day.
    .replace(/(?<=^\s*|[,;·(]\s*|(?<!\p{L})(?:um|gegen|at|à|às|kl\.?|ca\.?|about|around)\s+)([01]?\d|2[0-3])\s*(?:uhr|h|hrs|ч|час|часа|часов)\.?(?:\s*([0-5]\d))?(?=\s*(?:$|[,;·()–—]))/giu, (_, hour, minute) => `${hour}:${minute ?? '00'}`);
  return said.replace(/(?<![\d:])\d{1,2}:\d{2}\s*(?:[ap]\.?m\.?)?\s*(?:-|–|—|~|〜|to|until|till|bis)\s*(?=\d{1,2}:\d{2})/i, '');
}
// A time told in words: "quarter to ten", "half past nine", "9 in the evening", "nine o'clock".
// either: nothing said which half of the day it is.
const HOURS = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'], HOUR = `(\\d{1,2}|${HOURS.join('|')})`;
const TOLD = new RegExp(`^(?:it is |it's |now |about |around |almost |nearly |roughly |just |~ ?)*(?:(?:(a )?quarter|(half)|(\\d{1,2}|five|ten|twenty|twenty[ -]five)(?: minutes?)?) (past|after|to|before|til+) )?(?:${HOUR}|(noon|midday|midnight))(?: ?o['’]?clock)?(?:,? (?:in the |at )?(early morning|morning|afternoon|evening|night))?\\.?$`, 'i');
const SPOKEN = { five: 5, ten: 10, twenty: 20, 'twenty five': 25, 'twenty-five': 25 };
export function toldClock(text) {
  const match = TOLD.exec(String(text ?? '').replace(/\s+/g, ' ').replace(/[()]/g, '').trim());
  if (!match || !match[4] && !match[7] && !/o['’]?clock/i.test(match[0])) return null;
  if (match[4] && match[6] === undefined && match[5] === undefined) return null;
  const named = match[6]?.toLowerCase(), said = match[5]?.toLowerCase(), hour = named ? named === 'midnight' ? 0 : 12 : HOURS.includes(said) ? HOURS.indexOf(said) : Number(said) === 12 ? 0 : Number(said);
  if (!(hour >= 0 && hour <= 23)) return null;
  const off = !match[4] ? 0 : /quarter/i.test(match[0]) ? 15 : match[2] ? 30 : SPOKEN[match[3].toLowerCase()] ?? Number(match[3]);
  const part = match[7]?.toLowerCase() ?? '', late = part === 'afternoon' || part === 'evening' || part === 'night' && hour >= 5;
  const minutes = (named || hour > 12 ? hour : late ? hour + 12 : hour) * 60 + (/^(?:to|before|til)/i.test(match[4] ?? '') ? -off : off);
  return { clock: formatClock(minutes), either: !named && !part && hour <= 12 };
}
// "+20 minutes", "an hour later", "two and a half hours have passed": how many minutes went by.
const SPANS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, half: 0.5, 'half an': 0.5, 'a half': 0.5 };
const SPAN = new RegExp(`^(\\+ ?)?(?:about |around |roughly |some )?(\\d{1,3}(?:\\.\\d)?|${Object.keys(SPANS).sort((a, b) => b.length - a.length).join('|')}) ?(and a half )?(minutes?|mins?|m|hours?|hrs?|h)(?: and (?:(a half)|(\\d{1,2}|${Object.keys(SPANS).join('|')}) (?:minutes?|mins?)))?( (?:later|on|after|passed?|has passed|have passed|went by|go(?:es)? by))?\\.?$`, 'i');
export function minutesLater(text) {
  const match = SPAN.exec(String(text ?? '').replace(/\s+/g, ' ').trim());
  if (!match || !match[1] && !match[7]) return 0;
  const count = word => word === undefined ? 0 : SPANS[word.toLowerCase()] ?? Number(word), hours = /^h/i.test(match[4]);
  const minutes = (count(match[2]) + (match[3] ? 0.5 : 0)) * (hours ? 60 : 1) + (match[5] ? 30 : count(match[6]));
  return minutes > 0 && minutes <= 2880 ? Math.round(minutes) : 0;
}
export function clockMinutes(text) { const found = clockMatch(text); return found ? found.minutes : null; }
export function clockValue(text) { const found = clockMatch(text); return found ? formatClock(found.minutes) : ''; }
// Whether a time of day already lies in a part of the day ([from, to) in minutes, wrapping at midnight).
export const withinPart = (minutes, part) => Array.isArray(part) && Number.isFinite(minutes) && (part[0] <= part[1] ? minutes >= part[0] && minutes < part[1] : minutes >= part[0] || minutes < part[1]);

// "Day 3, early evening" → { date: 'Day 3', clock: '18:00', part }. A clock
// written in brackets after another ("15:55 (Afternoon)") is one time.
export function splitTime(text) {
  const source = String(text ?? '').replace(/\s+/g, ' ').trim();
  const found = clockMatch(source);
  if (!found) return { date: tidyDate(source), clock: '', part: null };
  let rest = source.slice(0, found.index) + ' ' + source.slice(found.index + found.length);
  if (!found.part) rest = rest.replace(PART_WORDS, ' ').replace(/\(\s*\)/g, ' ');
  return { date: tidyDate(rest), clock: formatClock(found.minutes), part: found.part || null };
}
const tidyDate = text => String(text ?? '').replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ')
  .replace(/^(?:[\s·,;:|/–—-]|\b(?:at|around|about|on|in the)\b)+/i, '').replace(/(?:[\s·,;:|/–—-]|\b(?:at|around|about|in the|on)\b)+$/i, '').trim();

// The days of the week and the months a calendar line can name.
export const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
export const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const same = (word, like) => word[0] === word[0].toUpperCase() ? (word === word.toUpperCase() && word.length > 1 ? like.toUpperCase() : like[0].toUpperCase() + like.slice(1)) : like;
// Month and weekday names as dates write them in other languages ("1 мая", "12 maja", "3 de mayo"),
// from the browser's own language data, read once when a date first needs them. Croatian comes last:
// its October is the Polish November.
const LANGUAGES = ['de', 'fr', 'es', 'pt', 'it', 'nl', 'pl', 'ru', 'uk', 'cs', 'sk', 'sv', 'da', 'nb', 'fi', 'tr', 'ro', 'hu', 'el', 'bg', 'id', 'vi', 'ar', 'he', 'hi', 'th', 'hr'];
const TITLED = MONTHS.map(month => month[0].toUpperCase() + month.slice(1));
const escaped = words => words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|');
let tables = null;
function names() {
  if (tables) return tables;
  const months = new Map(), days = new Map(), weeks = new Map();
  const add = (map, list, dot) => list.forEach((name, at) => { const key = name.toLowerCase(); if (/\p{L}/u.test(name)) (map.get(key) ?? map.set(key, []).get(key)).push({ at, list, dot }); });
  add(months, TITLED.map(month => month.slice(0, 3)), false);
  add(months, TITLED.map(month => month.slice(0, 3).replace('Sep', 'Sept')), false);
  for (const language of LANGUAGES) {
    const parts = (options, count, date) => { const format = new Intl.DateTimeFormat(`${language}-u-ca-gregory-nu-latn`, { ...options, timeZone: 'UTC' }); return Array.from({ length: count }, (_, i) => format.formatToParts(date(i))); };
    const said = (list, type) => list.map(item => (item.find(part => part.type === type)?.value ?? '').replace(/\.$/, ''));
    try {
      for (const month of ['long', 'short']) {
        const dates = parts({ day: 'numeric', month }, 12, i => Date.UTC(2024, i, 15));
        const list = said(dates, 'month');
        weeks.set(list, language);
        add(months, list, dates[0].some((part, i) => part.type === 'literal' && part.value.startsWith('.') && dates[0][i - 1]?.type === 'day'));
      }
      // 1 January 2024 was a Monday.
      const week = said(parts({ weekday: 'long' }, 7, i => Date.UTC(2024, 0, 1 + i)), 'weekday');
      add(days, week, false);
      for (const [list, own] of weeks) if (own === language) weeks.set(list, week);
    } catch { /* a language this browser does not know */ }
  }
  for (const language of ['ja', 'zh', 'ko']) try { const format = new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' }); add(days, Array.from({ length: 7 }, (_, i) => format.format(Date.UTC(2024, 0, 1 + i))), false); } catch { /* as above */ }
  // weeks: the names of the weekdays that go with each list of months.
  return tables = { months, days, weeks, month: escaped([...months.keys()]), day: escaped([...days.keys()]) };
}
// Of the languages that share a word, the one that writes it this way ("31. Mai", "31 mai").
const named = (map, word, dot = false) => { const found = map.get(word.toLowerCase()) ?? []; return [...found].sort((a, b) => (b.list[b.at] === word) + (b.dot === dot) - (a.list[a.at] === word) - (a.dot === dot))[0] ?? null; };
// Which month of the year a name is, from 0, or -1 for a month only this world has.
export function monthIndex(name) {
  const word = String(name ?? '').trim(), at = MONTHS.indexOf(word.toLowerCase());
  if (at >= 0 || !word) return at;
  const numbered = /^(\d{1,2})\s*[月월]$/.exec(word);
  return numbered ? Number(numbered[1]) - 1 : named(names().months, word.replace(/\.$/, ''))?.at ?? -1;
}

// Where a calendar line says which day it is: each part with its place in the line.
const START = '(?<![\\p{L}\\p{N}])', END = '(?![\\p{L}\\p{N}])', ORDER = '(st|nd|rd|th|er|\\.|º)?';
const YEAR_WORDS = 'year|yr\\.?|jahr|an|année|año|ano|anno|rok|roku|год|рік|år|jaar|tahun|năm';
const YEARS = [new RegExp(`${START}(?:${YEAR_WORDS})\\s+(\\d{1,6})${END}`, 'giud'), /\b(\d{1,6}\s*(?:AD|BC|BCE|CE|AC|AE|AF|AR|AS))\b/gid, /(\d{1,6})\s*[年년]/gud];
const COUNTS = [/\bday\s+(\d{1,7})\b(?!\s*(?:st|nd|rd|th)?\s+of\b)/gid, new RegExp(`${START}(?:tag|jour|día|dia|giorno|dag|dzień|день|den|deň|gün|ziua|nap|ngày|hari)\\s+(\\d{1,7})${END}(?!\\s*(?:de|di)\\b|\\.?\\s*\\p{L}+\\s+\\d)`, 'giud'), /(?:第\s*)?(\d{1,7})\s*(?:日目|日間|天|일째)/gud];
// Numbers alone: 2026-12-23, 23.12.2026, 12/23/2026. "05/06/2026" can be read two ways, so it is left alone.
const NUMBERS = /(?<![\p{N}.\/-])(?:(\d{3,6})([-\/.])(\d{1,2})\2(\d{1,2})|(\d{1,2})([-\/.])\s?(\d{1,2})\6\s?(\d{2,6}))(?![\p{N}\/-])/gud;
// "5月1日", "霜の月14日", "5월 1일".
const EASTERN = /(?:(\d{1,2})\s*[月월]|([\p{L}ー]{1,10}?[月월]))\s*(?:の\s*)?(\d{1,2})\s*[日일]/gud;
// "5月1日（土）"
const EASTERN_DAYS = [[...'月火水木金土日'], [...'월화수목금토일']];
const PROPER = "[\\p{Lu}\\p{Lo}][\\p{L}\\p{M}'’-]+";
// "Week 2", "3 Days Later" and "Chapter 4" are not a day of a month.
const NOT_MONTHS = 'days?|years?|weeks?|months?|moons?|nights?|hours?|minutes?|winters?|summers?|chapters?|act|part|arc|book|seasons?|ages?|eras?|cycles?|session|scene|turn|round';
const NOT_MONTH = new RegExp(`(?:^|\\s)(?:a|an|the|am|pm|${NOT_MONTHS})(?:\\s|$)`, 'i');
const COUNTED = new RegExp(`(?:^|\\s)(?!day)(?:${NOT_MONTHS})\\s+$`, 'i');
const readDate = remembered(partsOfDate);
function partsOfDate(line) {
  const found = { weekday: null, count: null, day: null, order: '', month: null, year: null, at: -1, list: null };
  // Each part found is blanked out, so nothing is read twice and every place stays right.
  let rest = line;
  const take = (regex, fn) => {
    regex.lastIndex = 0;
    for (const match of rest.matchAll(regex)) {
      if (fn((group, text = match[group]) => ({ from: match.indices[group][0], to: match.indices[group][1], text }), match) === false) continue;
      rest = rest.slice(0, match.index) + ' '.repeat(match[0].length) + rest.slice(match.index + match[0].length);
      return true;
    }
    return false;
  };
  const known = MONTHS.join('|');
  const takeKnown = (words, look) => {
    const set = (piece, match, d, o, m) => { const month = look(match[m], match[o] === '.'); if (!month) return false; found.day = piece(d); found.order = match[o] || ''; found.month = piece(m); found.at = month.at; found.list = month.list; };
    return take(new RegExp(`${START}(\\d{1,2})${ORDER}\\s*(?:(?:day\\s+)?(?:of|de|di|d['’])\\s*(?:the\\s+)?)?(${words})\\.?${END}`, 'giud'), (piece, match) => set(piece, match, 1, 2, 3))
      || take(new RegExp(`${START}(${words})\\.?\\s+(?:the\\s+)?(\\d{1,2})${ORDER}${END}(?!:\\d)`, 'giud'), (piece, match) => set(piece, match, 2, 3, 1));
  };
  // "Month 3, Day 12" and "Day 12 of Month 3" are a day of a month that has only a number.
  take(/\b((?:month|moon)\s+\d{1,2})\s*,?\s*(?:the\s+)?day\s+(\d{1,2})\b/gid, piece => { found.month = piece(1); found.day = piece(2); })
    || take(/\bday\s+(\d{1,2})\s*(?:,|of|of the)?\s*((?:month|moon)\s+\d{1,2})\b/gid, piece => { found.day = piece(1); found.month = piece(2); });
  COUNTS.some(regex => take(regex, piece => { found.count = piece(1); }));
  YEARS.some(regex => take(regex, piece => { found.year = piece(1); }));
  take(new RegExp(`\\b(${WEEK.join('|')})\\b`, 'gid'), piece => { found.weekday = { ...piece(1), list: WEEK, at: WEEK.indexOf(piece(1).text.toLowerCase()) }; });
  const english = word => ({ at: MONTHS.indexOf(word.toLowerCase()), list: TITLED });
  let dated = !!found.day || takeKnown(known, english)
    || take(NUMBERS, (piece, match) => {
      const [y, m, d] = match[1] ? [1, 3, 4] : Number(match[5]) > 12 ? [8, 7, 5] : Number(match[7]) > 12 ? [8, 5, 7] : match[6] === '.' ? [8, 7, 5] : [];
      if (!y || !(match[m] >= 1 && match[m] <= 12 && match[d] >= 1 && match[d] <= 31)) return false;
      found.year = piece(y); found.month = piece(m); found.day = piece(d); found.at = Number(match[m]) - 1;
    })
    || take(EASTERN, (piece, match) => {
      if (match[1] && !(match[1] >= 1 && match[1] <= 12)) return false;
      found.month = piece(match[1] ? 1 : 2); found.day = piece(3); found.at = match[1] ? Number(match[1]) - 1 : -1;
    });
  // "30. April" is written so in German and its neighbours, and "1. Mai" follows it.
  if (found.order === '.' && found.list === TITLED) found.list = named(names().months, found.month.text, true)?.list ?? TITLED;
  if (!found.weekday) for (const list of EASTERN_DAYS) take(new RegExp(`[（(]([${list.join('')}])[)）]`, 'gud'), (piece, match) => { found.weekday = { ...piece(1), list, at: list.indexOf(match[1]) }; });
  if (!found.weekday && /\p{L}{3}/u.test(rest)) take(new RegExp(`${START}(${names().day})${END}`, 'giud'), piece => { found.weekday = { ...piece(1), ...named(names().days, piece(1).text) }; });
  if (!dated && /\p{L}{2}/u.test(rest)) {
    const { months, month } = names();
    dated = takeKnown(month, (word, dot) => named(months, word, dot))
      // A month only this world has: "3rd of Frostmoon", "14 Emberfall", "Frostmoon 3".
      || take(new RegExp(`\\b(\\d{1,2})(st|nd|rd|th)?\\s+(?:day\\s+)?of\\s+(?:the\\s+)?([A-Z][\\p{L}'’-]+(?:\\s+[A-Z][\\p{L}'’-]+)?)`, 'gud'), (piece, match) => { if (COUNTED.test(rest.slice(0, match.index))) return false; found.day = piece(1); found.order = match[2] || ''; found.month = piece(3); })
      || take(new RegExp(`(?<=^\\s*|[,;·(—–]\\s*|^\\s*\\p{Lu}\\p{L}*day\\s+)(?:the\\s+)?(\\d{1,2})(st|nd|rd|th|\\.)?\\s+(${PROPER}(?:\\s+${PROPER}){0,2})(?=\\s*(?:$|[,;·)—–-]|\\d))`, 'gud'), (piece, match) => { if (NOT_MONTH.test(match[3])) return false; found.day = piece(1); found.order = match[2] || ''; found.month = piece(3); })
      || take(new RegExp(`(?<=^\\s*|[,;·(—–]\\s*)(${PROPER}\\s+${PROPER})\\s+(\\d{1,2})(st|nd|rd|th)?(?=\\s*(?:$|[,;·)—–-]))`, 'gud'), (piece, match) => { if (NOT_MONTH.test(match[1]) || /^(?:early|mid|late|\S+day)\s/i.test(match[1])) return false; found.month = piece(1); found.day = piece(2); found.order = match[3] || ''; })
      || take(/\b([A-Z][\p{L}'’-]+)\s+(\d{1,2})(st|nd|rd|th)?\b/gud, (piece, match) => { if (NOT_MONTH.test(match[1])) return false; found.month = piece(1); found.day = piece(2); found.order = match[3] || ''; })
      || take(new RegExp(`${START}(${known})${END}`, 'giud'), (piece, match) => { found.month = piece(1); Object.assign(found, english(match[1])); })
      || take(new RegExp(`${START}(${month})${END}`, 'giud'), (piece, match) => { if (match[1].length < 4) return false; found.month = piece(1); found.at = named(months, match[1]).at; });
  } else if (!dated) take(new RegExp(`\\b(${known})\\b`, 'gid'), (piece, match) => { found.month = piece(1); Object.assign(found, english(match[1])); });
  // "1 May 417": a number left beside a month is the year.
  if (!found.year && found.month) take(/\b(\d{1,6})\b/gd, piece => { found.year = piece(1); });
  return found;
}
// A calendar line in parts, for the pop-up's Day, Month and Year: "Monday,
// 1 May, Year 417" → { weekday: 'Monday', day: '1', month: 'May', year: '417' }.
// "Day 12" is the story's own day count. Other languages count ("1. Mai, Jahr 417",
// "5月1日"), and so do a story calendar's own months ("14 Emberfall"). Parts it does
// not say are empty.
export function dateParts(date) {
  const text = String(date ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return { weekday: '', day: '', month: '', year: '', count: '', text };
  const found = readDate(text), said = part => part?.text.trim() ?? '';
  const month = !found.month ? '' : MONTHS.includes(said(found.month).toLowerCase()) ? same(said(found.month), MONTHS[found.at]) : !/^\d+$/.test(said(found.month)) ? said(found.month) : /[月월]/.test(text) ? `${said(found.month)}${/월/.test(text) ? '월' : '月'}` : TITLED[found.at];
  const count = said(found.count);
  return { weekday: found.weekday?.list === WEEK ? same(said(found.weekday), WEEK[found.weekday.at]) : said(found.weekday), day: /^0\d$/.test(said(found.day)) ? said(found.day).slice(1) : said(found.day), month, year: said(found.year), count, text };
}

// The weekday of a date: the one the line names, or the one its day, month and year fall on in our
// calendar. '' when nobody can know: a year or a day is missing, or the month is only this world's.
const tidy = date => String(date ?? '').replace(/\s+/g, ' ').trim();
// The day in our calendar a line's day, month and year are, in days since 1970; null when it says too little.
function dayNumber(text, found) {
  const year = found.year?.text.trim() ?? '', day = Number(found.day?.text), at = found.month ? found.at : -1;
  if (at < 0 || !/^\d{1,6}(?:\s*(?:AD|CE))?$/i.test(year) || !(day >= 1) || /[月월]/.test(text) || (/^\d+$/.test(found.month.text) && year.length < 3)) return null;
  const when = new Date(0);
  when.setUTCFullYear(parseInt(year, 10), at, day);
  return when.getUTCMonth() === at && when.getUTCDate() === day ? Math.round(when.getTime() / 86400000) : null;
}
// 1 January 1970 was a Thursday.
const weekAt = number => ((number + 3) % 7 + 7) % 7;
export function weekdayOf(date) {
  const text = tidy(date);
  if (!text) return '';
  const found = readDate(text), capital = word => word.charAt(0).toLocaleUpperCase() + word.slice(1);
  if (found.weekday) return capital(dateParts(text).weekday);
  const own = /^(\p{Lu}[\p{L}'’]*day)\s*,/u.exec(text);
  if (own) return own[1];
  const number = dayNumber(text, found);
  if (number === null) return '';
  const list = found.list && found.list !== TITLED && names().weeks.get(found.list), name = (Array.isArray(list) ? list : WEEK)[weekAt(number)];
  return capital(name);
}
// The date with its weekday in front, as the AI is told it.
export function datedInFull(date) {
  const text = String(date ?? '').trim(), weekday = weekdayOf(text);
  return weekday && !text.toLowerCase().includes(weekday.toLowerCase()) ? `${weekday}, ${text}` : text;
}

// "2 May, Year 417" and "Wednesday, 2 May, Year 417" are one day.
export function sameDate(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const one = dateParts(a), other = dateParts(b);
  return !!(one.day && one.month && one.year) && ['day', 'month', 'year', 'count'].every(part => one[part].toLowerCase() === other[part].toLowerCase());
}
// The story's own week goes on: after "Friday, 2 May, Year 417", "3 May, Year 417" is a Saturday,
// whatever our calendar says about that year.
export function keepWeek(before, date) {
  const was = tidy(before), now = tidy(date);
  if (!was || !now) return date;
  const from = readDate(was), to = readDate(now);
  if (from.weekday?.list !== WEEK || to.weekday || weekdayOf(now) === '') return date;
  const start = dayNumber(was, from), end = dayNumber(now, to);
  if (start === null || end === null || weekAt(start) === from.weekday.at) return date;
  const word = WEEK[((from.weekday.at + end - start) % 7 + 7) % 7];
  return `${word[0].toUpperCase()}${word.slice(1)}, ${now}`;
}

// A calendar line with other parts in it, written the way it was: `day` and `year` are numbers,
// `month` is its place in the year, `weekday` a name. Without one, the week goes on from the old
// weekday where the days between can be counted; otherwise that weekday goes.
function withParts(line, found, { day = Number(found.day?.text), month = found.at, year = null, weekday = '' }) {
  const changes = [], change = (part, value) => changes.push({ ...part, value: String(value) });
  const zero = value => /^0\d$/.test(found.day?.text ?? '') || /^0\d$/.test(found.month?.text ?? '') || (/^\d\d$/.test(found.month?.text ?? '') && found.day?.text.length === 2 && !/[月월]/.test(line)) ? pad(value) : String(value);
  if (found.day && day !== Number(found.day.text)) { const order = /^(?:st|nd|rd|th)$/i.test(found.order); change(order ? { ...found.day, to: found.day.to + found.order.length } : found.day, order ? ordinal(day) : zero(day)); }
  if (month !== found.at) change(found.month, found.list ? same(found.month.text, found.list[month].toLowerCase()) : zero(month + 1));
  if (year !== null && found.year) change(found.year, found.year.text.replace(/\d+/, String(year)));
  if (found.weekday) change(found.weekday, weekday || '\0');
  let text = line;
  for (const { from, to, value } of changes.sort((a, b) => b.from - a.from)) text = text.slice(0, from) + value + text.slice(to);
  if (year !== null && !found.year) text = `${text}, Year ${year}`;
  if (!found.weekday) return weekday ? `${weekday}, ${text}` : text;
  if (weekday) return text;
  const bare = tidy(text.replace(/\0/, '').replace(/\(\s*\)/g, '')).replace(/^[\s,·|-]+|[\s,·|-]+$/g, ''), start = dayNumber(line, found), end = dayNumber(bare, readDate(bare));
  const days = start !== null && end !== null ? end - start : found.year && found.month && month === found.at && (year === null || Number(found.year.text) === year) ? day - Number(found.day?.text) : NaN;
  if (!Number.isFinite(days)) return bare;
  const { list, at, text: word } = found.weekday, next = list[((at + days) % 7 + 7) % 7];
  return text.replace('\0', list === WEEK || list[at] !== word ? same(word, next.toLowerCase()) : next);
}

// "Tuesday" or "15 Emberfall" after "Monday, 14 Emberfall 812" is that day in full, and so is a day
// of another month, in the year it lies nearest in. "Year 420" alone corrects the year. Anything the
// line before cannot answer stays as it was said.
export function carryDate(before, date) {
  const was = tidy(before), now = tidy(date);
  if (!was || !now) return date;
  const from = readDate(was), to = readDate(now);
  if (/^(?:the\s+)?year\s+\d{1,6}$/i.test(now) && (from.day || from.month) && !from.count) return withParts(was, from, { year: Number(to.year.text) });
  if (!from.day || !from.month) return date;
  if (to.weekday && !to.day && !to.month && !to.year && !to.count) {
    if (now.replace(/[.,]$/, '').length !== to.weekday.text.length || from.weekday?.list !== to.weekday.list) return date;
    const days = ((to.weekday.at - from.weekday.at) % 7 + 7) % 7;
    return days ? rollDate(was, days) : was;
  }
  const sameMonth = !!to.month && to.month.text.toLowerCase() === from.month.text.toLowerCase();
  if (!to.day || !to.month || to.year || !from.year || !sameMonth && !(from.at >= 0 && to.at >= 0)) return date;
  const days = Number(to.day.text) - Number(from.day.text), weekday = dateParts(now).weekday;
  if (sameMonth && days >= 0) {
    const full = days ? rollDate(was, days) : was;
    if (!to.weekday || !from.weekday || dateParts(full).weekday.toLowerCase() === weekday.toLowerCase()) return full;
  }
  const months = sameMonth ? 0 : to.at - from.at, years = months > 6 ? -1 : months < -6 ? 1 : 0, year = Number(/\d+/.exec(from.year.text)[0]) + (/\bBCE?\b/i.test(from.year.text) ? -years : years);
  return year < 0 ? date : withParts(was, from, { day: Number(to.day.text), ...(sameMonth ? {} : { month: to.at }), ...(years ? { year } : {}), weekday });
}

// A calendar line some days, months or years later: "1 May, Year 417" and three months is
// "1 August, Year 417". A story that only counts its days counts a month as 30 and a year as 365;
// how a month only this world has goes on nobody knows, so there only the year moves.
export function moveDate(date, { days = 0, months = 0, years = 0 } = {}) {
  const text = tidy(date), found = readDate(text), on = months + years * 12;
  if (!text || !(on > 0)) return rollDate(text, days);
  if (!found.month) return rollDate(text, months * 30 + years * 365 + days);
  if (found.at < 0 && months % 12) return text;
  const at = found.at < 0 ? found.at : (found.at + on) % 12, passed = found.at < 0 ? on / 12 : Math.floor((found.at + on) / 12), year = found.year ? Number(/\d+/.exec(found.year.text)[0]) : null;
  const day = found.day && at >= 0 ? Math.min(Number(found.day.text), MONTH_DAYS[at]) : Number(found.day?.text);
  const next = withParts(text, found, { day, ...(at >= 0 ? { month: at } : {}), ...(year !== null && passed ? { year: /\bBCE?\b/i.test(found.year.text) ? Math.max(1, year - passed) : year + passed } : {}) });
  return days ? rollDate(next, days) : next;
}

// Moves a calendar line on by whole days, where it says which day it is:
// "Day 417" → "Day 418", "Monday" → "Tuesday", "June 21" → "June 22",
// "21st of June" → "22nd of June", "31 December, Year 417" → "1 January, Year 418".
// How long a month of this world's own lasts nobody knows, so its day counts up until
// the story names the next month. Anything else stays as written.
export function rollDate(date, days) {
  const text = String(date ?? ''), n = Math.trunc(Number(days));
  if (!text || !Number.isFinite(n) || n <= 0) return text;
  const found = readDate(text), changes = [];
  const change = (part, value) => changes.push({ ...part, value: String(value) });
  if (found.weekday) { const { list, at, text: word } = found.weekday; change(found.weekday, list === WEEK ? same(word, WEEK[(at + n) % 7]) : list[at] === word ? list[(at + n) % 7] : same(word, list[(at + n) % 7].toLowerCase())); }
  // "Day 3 of the siege" goes on as well, unless that 3 is already the day of a month.
  const counted = found.count ?? (match => match && { from: match.indices[1][0], to: match.indices[1][1], text: match[1] })(/\bDay\s+(\d{1,7})\b/id.exec(text));
  if (counted && counted.from !== found.day?.from) change(counted, Number(counted.text) + n);
  if (found.day && found.month) {
    const { at } = found;
    let month = at, day = Number(found.day.text), years = 0;
    // The year may be unknown: February has 29 days only when the story is already on the 29th.
    let leap = at === 1 && day === 29;
    const length = () => month < 0 ? Infinity : MONTH_DAYS[month] + (month === 1 && leap ? 1 : 0);
    if (day >= 1 && day <= length()) {
      day += n;
      while (day > length()) { day -= length(); month = (month + 1) % 12; leap = false; if (!month) years++; }
      const zero = value => /^0\d$/.test(found.day.text) || /^0\d$/.test(found.month.text) || (/^\d\d$/.test(found.month.text) && found.day.text.length === 2 && !/[月월]/.test(text)) ? pad(value) : String(value);
      const order = found.order, next = /^(?:st|nd|rd|th)$/i.test(order) ? ordinal(day) : /^er$/i.test(order) ? String(day) : null;
      change(next === null ? found.day : { ...found.day, to: found.day.to + order.length }, next ?? zero(day));
      if (month !== at) change(found.month, !found.list ? zero(month + 1) : found.list[at] === found.month.text ? found.list[month] : same(found.month.text, found.list[month].toLowerCase()));
      if (years && found.year) change(found.year, found.year.text.replace(/\d+/, year => String(/\bBCE?\b/i.test(found.year.text) ? Math.max(1, year - years) : Number(year) + years).padStart(year.length, '0')));
    }
  }
  let next = text;
  for (const { from, to, value } of changes.sort((a, b) => b.from - a.from)) next = next.slice(0, from) + value + next.slice(to);
  // Nobody knows what follows an invented weekday, so the old one is left out.
  return changes.length && !found.weekday ? next.replace(/^\s*\p{Lu}[\p{L}'’]*day,\s*(?=\S)/u, '') : next;
}

// Real minutes in play from `start` to `now`: each gap between messages counts
// up to the cap, so time away from the chat does not run the clock.
export function playedMinutes(start, later = [], now = start) {
  if (!Number.isFinite(start)) return 0;
  const marks = later.filter(stamp => Number.isFinite(stamp) && stamp > start).sort((a, b) => a - b);
  if (Number.isFinite(now) && now > (marks.at(-1) ?? start)) marks.push(now);
  let total = 0, last = start;
  for (const mark of marks) { total += Math.min(mark - last, CLOCK_GAP_CAP); last = mark; }
  return Math.floor(total / 60000);
}

// The calendar and clock after some minutes, with the day rolled at midnight.
export function addMinutes(scene, minutes) {
  const base = clockMinutes(scene?.clock);
  if (base === null || !Number.isFinite(minutes) || minutes <= 0) return { date: scene?.date || '', clock: scene?.clock || '' };
  const total = base + Math.floor(minutes);
  return { date: rollDate(scene?.date || '', Math.floor(total / DAY)), clock: formatClock(total) };
}

// The story clock now. `anchor` is when the clock was last set (a message
// stamp, or the author's save) and `later` the stamps of messages since.
// Returns the calendar and clock now, plus what a live display needs to
// keep ticking: the minutes up to the last message and when that was.
export function liveClock(scene, { runs = true, anchor = null, later = [], now = Date.now() } = {}) {
  const clock = clockValue(scene?.clock);
  const result = { date: scene?.date || '', clock, running: false, base: clock, baseDate: scene?.date || '', since: null };
  if (!clock || !runs || !Number.isFinite(anchor) || anchor <= 0) return result;
  const marks = later.filter(stamp => Number.isFinite(stamp) && stamp > anchor && stamp <= now).sort((a, b) => a - b);
  const last = marks.at(-1) ?? anchor;
  // Up to the last message, then the live gap since it.
  const upToLast = addMinutes({ date: result.date, clock }, playedMinutes(anchor, marks, last));
  const live = addMinutes(upToLast, Math.floor(Math.min(Math.max(0, now - last), CLOCK_GAP_CAP) / 60000));
  return { ...live, running: true, base: upToLast.clock, baseDate: upToLast.date, since: last };
}

// The story clock for a projected view (see projectWorld): it runs from the
// message that last set it, or else from the author's last save.
// `stamps` holds each message's time in ms by index (NaN when unknown).
export function storyClock(view, { runs = true, savedStamp = 0, savedAt = -1, stamps = [], now = Date.now() } = {}) {
  // A clock that does not run never needs the message times.
  if (!runs) return liveClock(view?.scene, { runs: false });
  let anchor = null, after = -1;
  if (Number.isSafeInteger(view?.clockIndex) && view.clockIndex >= 0) { anchor = stamps[view.clockIndex]; after = view.clockIndex; }
  else if (Number.isFinite(savedStamp) && savedStamp > 0) { anchor = savedStamp; after = Number.isSafeInteger(savedAt) ? savedAt - 1 : -1; }
  const later = (Array.isArray(stamps) ? stamps : []).filter((stamp, index) => index > after);
  return liveClock(view?.scene, { runs, anchor, later, now });
}
// A message's time in ms: an ISO string once saved, a Date or a number fresh.
export function messageStamp(message) {
  const value = message?.send_date;
  const ms = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ms) && ms > 0 ? ms : NaN;
}

export const sceneTime = scene => [scene?.date, scene?.clock].filter(value => typeof value === 'string' && value.trim()).join(' · ');
