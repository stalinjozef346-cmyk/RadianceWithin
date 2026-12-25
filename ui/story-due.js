// When something set for later is due, from story time. Story time is free text:
// "Day 3 · Early evening", "6 May, Year 0 · 14:51", "5th of Frostmoon · Dusk". A
// "when" is as free: "within 3 days", "May 7, 09:00", "by the end of the week". What
// it says is counted only when it plainly gives a day; a time tied to something else
// ("two days after the wedding", "the night of the full moon") is left to the story.
import { MONTHS, MONTH_DAYS, WEEK, clockMinutes, dateParts, monthIndex, splitTime, weekdayOf } from './world-clock.js';

const DAY = 1440;
const squash = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------------------------------------------------------------- points --
export const storyDay = value => { const match = /\bday\s*#?\s*(\d{1,6})\b(?!\s*(?:st|nd|rd|th)?\s+of\b)/i.exec(String(value ?? '')); return match ? Number(match[1]) : null; };
const ordinalOf = (month, day) => { const at = day ? monthIndex(month) : -1; return at >= 0 && day ? MONTH_DAYS.slice(0, at).reduce((sum, length) => sum + length, day) : null; };
const point = ({ count = null, day = 0, month = '', year = null, weekday = -1, minutes = null } = {}) => ({ count, day, month, year, weekday, ofYear: ordinalOf(month, day), minutes });
// The day a story time names (the story's own count, a calendar day, or a day of a
// month only this world has) and the minutes into it.
export function pointOf(value) {
  const { date, clock } = splitTime(value), parts = dateParts(date);
  // "Tag 12" counts the days as "Day 12" does; in "Month 3, Day 12" it is a day of that month.
  return point({ count: parts.count ? Number(parts.count) : parts.day ? null : storyDay(value), day: Number(parts.day) || 0, month: parts.month, year: parts.year === '' ? null : parseInt(parts.year, 10), weekday: WEEK.indexOf(weekdayOf(date).toLowerCase()), minutes: clock ? clockMinutes(clock) : null });
}
const dated = at => at.count !== null || at.ofYear !== null || !!(at.day && at.month);
// Days from one point to another, or null when nothing says so.
export function daysBetween(a, b) {
  if (a.count !== null && b.count !== null) return b.count - a.count;
  if (a.ofYear !== null && b.ofYear !== null) {
    const gap = b.ofYear - a.ofYear;
    if (Number.isFinite(a.year) && Number.isFinite(b.year)) return gap + (b.year - a.year) * 365;
    // Without both years, the nearest such day.
    return gap > 182 ? gap - 365 : gap < -182 ? gap + 365 : gap;
  }
  return a.day && b.day && a.month && a.month.toLowerCase() === b.month.toLowerCase() && !(Number.isFinite(a.year) && Number.isFinite(b.year) && a.year !== b.year) ? b.day - a.day : null;
}
// "Day 6", "8 May", "14 Frostmoon", some days after a point.
export function dayName(from, days) {
  if (from.count !== null) return `Day ${from.count + days}`;
  if (from.ofYear === null) return from.day + days >= 1 && from.day + days <= 28 ? `${from.day + days} ${from.month}` : '';
  let day = ((from.ofYear + days - 1) % 365 + 365) % 365 + 1, month = 0;
  while (day > MONTH_DAYS[month]) day -= MONTH_DAYS[month++];
  return `${day} ${MONTHS[month][0].toUpperCase()}${MONTHS[month].slice(1)}`;
}

// How something due stands now: days left (below zero once that day is over, null when
// nothing says so), minutes left on its last day, and whether its time is up. `night`: due
// in a night that still goes on past midnight.
export function dueStands(due, now) {
  const gap = due && now ? daysBetween(now, due.from) : null, days = gap === null ? null : gap + due.days;
  const night = days === -1 && !!due.late && now.minutes !== null && now.minutes < 300, left = night ? 0 : days;
  const minutes = left === 0 && !night && due.minutes !== null && now.minutes !== null ? due.minutes - now.minutes : null;
  return { left, minutes, night, passed: left !== null && (left < 0 || minutes !== null && minutes < 0) };
}
export const spanText = minutes => minutes < 90 ? `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}` : `about ${Math.round(minutes / 60)} hours`;

// ----------------------------------------------------------------- words --
const ONES = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const COMPOUND = new RegExp(`\\b(${TENS.join('|')})(?:[\\s-]+(${ONES.slice(0, 9).join('|')}))?\\b`, 'gi');
const SMALL = new RegExp(`\\b(${ONES.join('|')})\\b(?=\\s*(?:(?:-|–|to|or)\\s*\\w+\\s+)?(?:more\\s+|full\\s+|whole\\s+)?(?:minute|hour|day|night|week|fortnight|month|year)s?\\b)`, 'gi');
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const ORDINAL = new RegExp(`\\b(${ORDINALS.join('|')})(\\s+(?:day\\s+)?of\\s+(?:(?:this|next|the)\\s+month|${MONTHS.join('|')})\\b)`, 'gi');
const SHORT_MONTH = /\b(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b\.?(?=\s+\d)|(?<=\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?)(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b\.?/gi;
const UNIT_DAYS = { day: 1, night: 1, evening: 1, morning: 1, week: 7, fortnight: 14, month: 30, year: 365 };
const NTH = '(\\d{1,2})(?:st|nd|rd|th)';
const MONTH = MONTHS.join('|');
const YEAR_AFTER = '(?:\\s*,?\\s*(?:of\\s+)?(?:year\\s+\\d{1,6}|[1-9]\\d{2,5}\\b(?!\\s*:)|\\d{1,6}\\s*(?:AD|BC|BCE|CE|AC|AE|AF|AR|AS)\\b))?';

// Written out plainly: numbers as digits, a range as its end, since that is when the time is up.
function plainWhen(value) {
  let text = squash(value).replace(/[’‘]/g, "'").replace(/\b(\d{1,4})\s?(h|hrs?|d|wks?|mins?)\b(?![:'])/gi, (_, count, unit) => `${count} ${{ h: 'hours', d: 'days', w: 'weeks', m: 'minutes' }[unit[0].toLowerCase()]}`);
  text = text.replace(COMPOUND, (_, tens, one) => String((TENS.indexOf(tens.toLowerCase()) + 2) * 10 + (one ? ONES.indexOf(one.toLowerCase()) + 1 : 0)));
  // "one day" and "one night" on their own are some day, not tomorrow.
  text = text.replace(/(?<!\b(?:in|within|after|about|next|least|most)\s)\bone (day|night|evening|morning)\b(?!\s+(?:from now|later|hence))/gi, 'some $1');
  text = text.replace(/\ban? (minute|hour|day|night|week|month|year) or (?:two|so)\b/gi, '2 $1s').replace(/\b(?:the )?(?:next|coming|following) (days|weeks|months)\b/gi, (_, unit) => `${unit.toLowerCase() === 'days' ? 5 : 3} ${unit}`);
  text = text.replace(ORDINAL, (_, word, rest) => `${ORDINALS.indexOf(word.toLowerCase()) + 1}th${rest}`);
  text = text.replace(SHORT_MONTH, word => MONTHS.find(month => month.startsWith(word.toLowerCase().slice(0, 3))));
  text = text.replace(SMALL, word => String(ONES.indexOf(word.toLowerCase()) + 1));
  const units = '(?=\\s+(?:more\\s+|full\\s+|whole\\s+)?(?:minute|hour|day|night|week|fortnight|month|year)s?\\b)';
  text = text.replace(/\b(?:a|the|the next|next)?\s*(?:couple(?: of)?|pair of)(?=\s+(?:more\s+)?(?:minute|hour|day|night|week|month|year)s?\b)/gi, ' 2')
    .replace(new RegExp(`\\b(?:a |the next |the coming |next |the )?(?:few|handful of)${units}`, 'gi'), ' 3').replace(new RegExp(`\\bseveral${units}`, 'gi'), '4');
  const to = '\\s*(?:-|–|—|\\bto\\b|\\band\\b|\\bor\\b|\\bthrough\\b|\\buntil\\b|\\btill\\b)\\s*';
  const clock = '\\d{1,2}(?::\\d{2})(?:\\s*[ap]\\.?m\\.?)?';
  const n = '\\d{1,2}(?:st|nd|rd|th)?', w = '(?:(?:from|between)\\s+)?(?:the\\s+)?';
  text = text.replace(new RegExp(`(?:(?:from|between)\\s+)?\\b${clock}${to}(${clock})`, 'gi'), '$1')
    .replace(new RegExp(`${w}\\bdays?\\s+(\\d{1,6})${to}(?:day\\s+)?(\\d{1,6})\\b(?!\\s*:)`, 'gi'), 'Day $2')
    .replace(new RegExp(`${w}\\b(?:${MONTH})\\s+${n}${to}(?:the\\s+)?((?:${MONTH})\\s+${n})(?![\\w:])`, 'gi'), '$1')
    .replace(new RegExp(`${w}\\b(${MONTH})\\s+${n}${to}(?:the\\s+)?(${n})(?![\\w:])`, 'gi'), '$1 $2')
    .replace(new RegExp(`${w}\\b${n}(?:\\s+(?:of\\s+)?(?:${MONTH}))?${to}(?:the\\s+)?(${n}\\s+(?:of\\s+)?(?:${MONTH}))\\b`, 'gi'), '$1')
    .replace(new RegExp(`${w}\\b\\d{1,2}(?:st|nd|rd|th)${to}(?:the\\s+)?(\\d{1,2}(?:st|nd|rd|th))\\b`, 'gi'), 'the $1')
    .replace(new RegExp(`\\b\\d{1,4}${to}(\\d{1,4})${units}`, 'gi'), '$1');
  return squash(text);
}
// A calendar day written out in the text: where it stands and which day it is. A month
// of this world's own counts when it is the planted one, or stands as "9th of Suncrest".
function findDate(text, planted) {
  const own = planted.month && !MONTHS.includes(planted.month.toLowerCase()) ? `|${escape(planted.month)}` : '';
  const year = found => { const match = /(\d{1,6})\s*(?:AD|BC|BCE|CE|AC|AE|AF|AR|AS)?$/i.exec(found || ''); return match ? Number(match[1]) : null; };
  const count = /\bday\s*#?\s*(\d{1,6})\b(?!\s*(?:st|nd|rd|th)?\s+of\b)/i.exec(text);
  if (count) return { index: count.index, end: count.index + count[0].length, at: point({ count: Number(count[1]) }) };
  let match = new RegExp(`\\b(${MONTH}${own})\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*:)(${YEAR_AFTER})`, 'i').exec(text);
  if (match) return { index: match.index, end: match.index + match[0].length, at: point({ month: match[1], day: Number(match[2]), year: year(match[3]) }) };
  match = new RegExp(`\\b(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:day\\s+)?(?:of\\s+)?(?:the\\s+)?(${MONTH}${own})\\b(${YEAR_AFTER})`, 'i').exec(text);
  if (match) return { index: match.index, end: match.index + match[0].length, at: point({ day: Number(match[1]), month: match[2], year: year(match[3]) }) };
  match = /\b(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\s+(?:day\s+)?of\s+(?:the\s+)?(\p{Lu}[\p{L}'-]+)(?=\s*(?:$|[,.;(·-]|at\b|by\b|around\b|before\b|in the\b|,?\s*year\b))/u.exec(text);
  if (match) return { index: match.index, end: match.index + match[0].length, at: point({ day: Number(match[1]), month: match[2] }) };
  // "the end of May", "mid-June", "in June": the last day it can mean.
  match = new RegExp(`\\b(early|mid|middle of|start of|beginning of|end of|late|in|by|before|during|until|this|next)[\\s-]+(${MONTH})\\b`, 'i').exec(text);
  if (match) {
    const word = match[1].toLowerCase(), at = MONTHS.indexOf(match[2].toLowerCase());
    const day = /^(?:early|start|beginning)/.test(word) ? 10 : /^mid/.test(word) ? 20 : /^(?:by|before|until)$/.test(word) ? 1 : MONTH_DAYS[at];
    return { index: match.index, end: match.index + match[0].length, at: point({ day, month: match[2] }), loose: true };
  }
  return null;
}
// What follows a stretch of time ties it to something that has not come: "two days after the wedding".
const TIED = /^\s*(?:after|before|of|from|following|since|past|prior to|as|that|when|once|until)\b(?!\s+(?:now|today|this|that|then)\b)/i;
const SPAN = new RegExp(`\\b(?:(\\d{1,4})|(?:the |this )?(?:next|coming|following)|an?|the|this)\\s+(?:more\\s+|full\\s+|whole\\s+|next\\s+|coming\\s+)?(${Object.keys(UNIT_DAYS).join('|')})s?\\b(?!'(?!s?\\s+time))`, 'gi');
const HOURS = /\b(?:in|within|after)\s+(?:about\s+|around\s+|under\s+|less than\s+)?(?:the\s+)?(?:next\s+|coming\s+)?(half an|(?:\d{1,4})|an?|the)?\s*(hour|minute)s?(\s+and a half)?\b|\b(half an|\d{1,4}|an?)\s+(hour|minute)s?(\s+and a half)?\s+(?:from now|later)\b|\bwithin\s+the\s+(hour)\b/i;
// Only a time of day, with nothing but small words round it.
const TIME_ONLY = /^(?:at|by|before|around|about|the|in|on|this|until|till|after|from|just|just after|just before|early|late|later|near|towards?|sharp|o'clock|within|an?|\d{1,2}|half|hours?|minutes?|latest|once|and|or|same|very|next|coming|when|it|is|falls|comes|sometime|some|time|·|,|;|\(|\)|\.|-|–|—|\s)*$/i;
// "the Dawn Guard" names somebody, not a time of day.
const NAMED = /\b(?:Dawn|Dusk|Night|Morning|Evening|Midnight|Noon|Twilight|Sunset|Sunrise)(?=\s+\p{Lu}\p{Ll})/gu;
const LATE = /\b(?:tonight|night|midnight)\b/i;
const NIGHTFALL = /\b(?:nightfall|dark|sundown)\b/i;

// When something is due, as days after a named day and the minutes into that day (`exact`
// for a clock time, else the end of that part of the day). Null when it gives no day.
export function seedDue({ when: raw, plantedTime } = {}) {
  const when = plainWhen(raw);
  if (!when) return null;
  const planted = pointOf(plantedTime);
  const timed = splitTime(when.replace(NAMED, 'the'));
  // Noon is a time of the clock, not a part of the day.
  const part = timed.clock === '12:00' && /\b(?:noon|midday)\b/i.test(when) ? null : timed.part, exact = !!timed.clock && !part;
  const minutes = timed.clock ? (!part ? clockMinutes(timed.clock) : part[0] < part[1] ? part[1] : DAY - 1) : NIGHTFALL.test(when) ? 21 * 60 : null;
  const due = (from, days, more = {}) => dated(from) && Number.isFinite(days) ? { from, days, minutes, exact, late: !exact && LATE.test(when), ...more } : null;
  if (/\b(?:every|each)\s+(?:\d+\s+)?(?:day|night|morning|evening|week|month|other)/i.test(when)) return null;
  // A day written out, with "3 days after" or "two days before" it.
  const date = findDate(when, planted);
  if (date) {
    const lead = new RegExp(`\\b(\\d{1,4}|an?|the)\\s+(${Object.keys(UNIT_DAYS).join('|')})s?\\s+(of|from|after|since|following|before|prior to|past)\\s+(?:the\\s+)?$`, 'i').exec(when.slice(0, date.index));
    // "the night of 9 May" is that night.
    const shift = !lead || (/^of$/i.test(lead[3]) && /^(?:day|night|evening|morning)$/i.test(lead[2]) && !/^\d/.test(lead[1])) ? 0 : (/^\d/.test(lead[1]) ? Number(lead[1]) : 1) * UNIT_DAYS[lead[2].toLowerCase()] * (/^(?:before|prior)/i.test(lead[3]) ? -1 : 1);
    // A day without its year is the next such day, or one just past.
    const from = Number.isFinite(date.at.year) && Number.isFinite(planted.year) && Math.abs(date.at.year - planted.year) > 50 ? { ...date.at, year: null } : date.at;
    if (from.ofYear !== null && !Number.isFinite(from.year) && planted.ofYear !== null) {
      const days = from.ofYear - planted.ofYear;
      return due(planted, (days < (date.loose ? 0 : -60) ? days + 365 : days) + shift);
    }
    return due(from, shift);
  }
  const conditional = /^(?:when|once|if|whenever|as soon as|the moment)\b/i.test(when);
  // "the 10th", "by the 2nd", "the 20th of next month": a day of a month, not "the 8th floor".
  const nth = new RegExp(`\\b(?:the|on)\\s+${NTH}(?:\\s+of\\s+(this|next|the)\\s+month)?(?=\\s*(?:$|[,.;(·–—-]|at\\b|by\\b|around\\b|before\\b|in the\\b))`, 'i').exec(when);
  if (nth && planted.day && !conditional) {
    let days = Number(nth[1]) - planted.day;
    if (/^next/i.test(nth[2] || '') || days < 0) { if (planted.ofYear === null) return null; days += MONTH_DAYS[monthIndex(planted.month)]; }
    return due(planted, days);
  }
  const hours = HOURS.exec(when);
  if (hours && !TIED.test(when.slice(hours.index + hours[0].length)) && !/\b(?:tomorrow|days?|weeks?)\b/i.test(when)) {
    if (planted.minutes === null) return null;
    const count = hours[1] || hours[4] || '', unit = /^hour/i.test(hours[2] || hours[5] || hours[7]) ? 60 : 1;
    if (!count && !/\b(?:the|next|coming)\b/i.test(hours[0])) return null;
    const total = planted.minutes + ((/^half/i.test(count) ? 0.5 : /^\d/.test(count) ? Number(count) : 1) + (hours[3] || hours[6] ? 0.5 : 0)) * unit;
    return due(planted, Math.floor(total / DAY), { minutes: Math.round(total % DAY), exact: false });
  }
  if (/\bday after tomorrow\b/i.test(when)) return due(planted, 2);
  if (/\btomorrow\b/i.test(when)) return due(planted, 1);
  if (/\b(?:tonight|today|this (?:very )?(?:morning|evening|night|afternoon)|later (?:that|the same) (?:day|night|evening|afternoon))\b/i.test(when)) return due(planted, 0);
  if (/\bend of (?:the|this) day\b|\bday's end\b/i.test(when)) return due(planted, 0);
  if (/\bwithin the day\b/i.test(when)) return due(planted, 1);
  if (/\b(?:immediately|right away|at once|any (?:moment|minute) now)\b/i.test(when)) return due(planted, 0);
  const lastDay = planted.ofYear !== null ? MONTH_DAYS[monthIndex(planted.month)] - planted.day : 30;
  if (/\bend of (?:the|this) month\b|\bmonth(?:'s end| is out| ends| is over)\b/i.test(when)) return due(planted, Math.max(0, lastDay));
  if (/\bend of (?:the|this) week\b|\bweek(?:'s end| is out| ends| is over)\b/i.test(when)) return due(planted, planted.weekday >= 0 ? 6 - planted.weekday : 7);
  if (/\bweekend\b/i.test(when) && planted.weekday >= 0) return due(planted, Math.max(0, 6 - planted.weekday));
  for (const span of when.matchAll(SPAN)) {
    const rest = when.slice(span.index + span[0].length), unit = span[2].toLowerCase(), count = span[1] ? Number(span[1]) : 1;
    // "the 3 days of the festival", "the night of the ball", "the week after the exam" say no day.
    if (TIED.test(rest)) return null;
    const bare = /^(?:an?|the|this)\s+(?:evening|morning|night|day)/i.test(span[0]) && !(/^an?\s/i.test(span[0]) && /\b(?:in|within|after|about)\s+$/i.test(when.slice(0, span.index)));
    if (bare && !/^(?:the|this)\s+(?:next|coming)/i.test(span[0]) && !/^\s*(?:from now|later)\b/i.test(rest)) continue;
    if (conditional && !/\b(?:pass|passed|gone|over|up|later)\b/i.test(rest)) return null;
    return due(planted, count * UNIT_DAYS[unit]);
  }
  if (/\b(?:the )?same (?:day|night|evening)\b(?!\s+(?:as|that|when))/i.test(when)) return due(planted, 0);
  const weekday = new RegExp(`\\b(${WEEK.join('|')})\\b`, 'i').exec(when);
  if (weekday && !conditional && planted.weekday >= 0) return due(planted, (WEEK.indexOf(weekday[1].toLowerCase()) - planted.weekday + 7) % 7 || 7);
  // Only a time of day: the next time it comes round.
  if (minutes !== null && planted.minutes !== null && TIME_ONLY.test((timed.clock ? timed.date : when).replace(NIGHTFALL, ' '))) return due(planted, minutes > planted.minutes ? 0 : 1);
  return null;
}
// The day of the story's own count it is due on, or null.
export function dueDay(seed) { const due = seedDue(seed); return due && due.from.count !== null ? due.from.count + due.days : null; }
