// The story clock: a 24-hour time of day and a calendar line, kept apart.
// The World State's clock moves only with the story: a story reply, the
// character's own status block or the author sets it. (liveClock can still run
// a clock in real time, every real minute between messages moving it on a
// minute up to CLOCK_GAP_CAP per gap, but the World State no longer asks it to.)
//
// Pure: no host or DOM access, so the native tracker, the workspace page and
// the live ticker share it.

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

// Moves a calendar line on by whole days, where it says which day it is:
// "Day 417" → "Day 418", "Monday" → "Tuesday", "June 21" → "June 22",
// "21st of June" → "22nd of June". Anything else stays as written.
export const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
export const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const same = (word, like) => word[0] === word[0].toUpperCase() ? (word === word.toUpperCase() && word.length > 1 ? like.toUpperCase() : like[0].toUpperCase() + like.slice(1)) : like;
// A calendar line in parts, for the pop-up's Day, Month and Year: "Monday,
// 1 May, Year 417" → { weekday: 'Monday', day: '1', month: 'May', year: '417' }.
// "Day 12" is the story's own day count. A story calendar's own month names
// count when written as "3rd of Frostmoon" or "Frostmoon 3". Parts it does not
// say are empty.
const YEAR = /\b(?:year|yr\.?)\s+(\d{1,6})\b|\b(\d{1,6})\s*(?:AD|BC|BCE|CE|AC|AE|AF|AR|AS)\b/i;
export function dateParts(date) {
  const text = String(date ?? '').replace(/\s+/g, ' ').trim();
  const parts = { weekday: '', day: '', month: '', year: '', count: '', text };
  if (!text) return parts;
  let rest = text;
  const take = (regex, fn) => { const found = regex.exec(rest); if (found) { fn(found); rest = (rest.slice(0, found.index) + ' ' + rest.slice(found.index + found[0].length)).trim(); } return !!found; };
  take(/\bday\s+(\d{1,7})\b(?!\s*(?:st|nd|rd|th)?\s+of\b)/i, found => { parts.count = found[1]; });
  take(YEAR, found => { parts.year = found[1] || found[0].trim(); });
  take(new RegExp(`\\b(${WEEK.join('|')})\\b`, 'i'), found => { parts.weekday = same(found[1], WEEK[WEEK.indexOf(found[1].toLowerCase())]); });
  const known = MONTHS.join('|');
  if (!take(new RegExp(`\\b(${known})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'), found => { parts.month = same(found[1], MONTHS[MONTHS.indexOf(found[1].toLowerCase())]); parts.day = found[2]; })
    && !take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${known})\\b`, 'i'), found => { parts.day = found[1]; parts.month = same(found[2], MONTHS[MONTHS.indexOf(found[2].toLowerCase())]); })
    && !take(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:day\s+)?of\s+(?:the\s+)?([A-Z][\p{L}'’-]+(?:\s+[A-Z][\p{L}'’-]+)?)/u, found => { parts.day = found[1]; parts.month = found[2]; })
    && !take(/\b([A-Z][\p{L}'’-]+)\s+(\d{1,2})(?:st|nd|rd|th)?\b/u, found => { if (/^(?:day|year)$/i.test(found[1])) return; parts.month = found[1]; parts.day = found[2]; })) {
    take(new RegExp(`\\b(${known})\\b`, 'i'), found => { parts.month = same(found[1], MONTHS[MONTHS.indexOf(found[1].toLowerCase())]); });
  }
  // "1 May 417": a number left beside a month is the year.
  if (!parts.year && parts.month) take(/\b(\d{1,6})\b/, found => { parts.year = found[1]; });
  return parts;
}

export function rollDate(date, days) {
  let text = String(date ?? '');
  const n = Math.trunc(Number(days));
  if (!text || !Number.isFinite(n) || n <= 0) return text;
  text = text.replace(/\b(Day)\s+(\d{1,7})\b/i, (_, word, num) => `${word} ${Number(num) + n}`);
  text = text.replace(new RegExp(`\\b(${WEEK.join('|')})\\b`, 'i'), word => same(word, WEEK[(WEEK.indexOf(word.toLowerCase()) + n) % 7]));
  // A month and a day of it, either way round; the year is left alone.
  const monthDay = new RegExp(`\\b(${MONTHS.join('|')})\\s+(\\d{1,2})(st|nd|rd|th)?\\b|\\b(\\d{1,2})(st|nd|rd|th)?(\\s+(?:of\\s+)?)(${MONTHS.join('|')})\\b`, 'i');
  text = text.replace(monthDay, (whole, m1, d1, s1, d2, s2, gap, m2) => {
    let month = MONTHS.indexOf((m1 || m2).toLowerCase()), day = Number(d1 || d2);
    if (day < 1 || day > MONTH_DAYS[month] + (month === 1 ? 1 : 0)) return whole;
    // The year is unknown: February has 29 days only when the story is already on the 29th.
    let leap = month === 1 && day === 29;
    const length = () => MONTH_DAYS[month] + (month === 1 && leap ? 1 : 0);
    day += n;
    while (day > length()) { day -= length(); month = (month + 1) % 12; leap = false; }
    const name = same(m1 || m2, MONTHS[month]);
    return m1 ? `${name} ${s1 ? ordinal(day) : day}` : `${s2 ? ordinal(day) : day}${gap}${name}`;
  });
  return text;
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
