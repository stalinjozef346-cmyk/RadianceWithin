// The date, the time and the season a reply shows its reader: a header line at its top, such as
//   Friday, 9 June, Year 417 | 08:30 | Early summer | Red Lion inn
// or a status block at its top or its end ("Date: … | Time: … | Season: …"). The hidden update of
// the same reply says them too; where the two differ, the story the reader sees is right. A block
// at the end counts from the second reply in a row that has one: a notice on a wall has a date too.
//
// Pure: no host access.
import { statusRuns, visibleLines } from './card-status.js';
import { carryDate, clockLine, clockMinutes, dateParts, formatClock, latestOf, monthIndex, splitTime, weekdayOf, withinPart, MONTHS } from './world-clock.js';
import { daysBetween, pointOf } from './story-due.js';

const EDGE = 1500, NEAR = 3, WIDTH = 220;
const LABELS = [['both', /^(?:date (?:&|and|\/) time|time (?:&|and|\/) date|datetime|date\/time|time\/date)$/], ['date', /^(?:current |in[- ]game |story |world )?(?:date|day)$|\bcalendar$/], ['clock', /^(?:current |local )?(?:time|clock|hour|time of day)$/], ['season', /^(?:current )?season$|^time of year$/], ['', /^(?:current )?(?:location|loc|place|where|weather|wx|temperature|year|month|weekday)$/]];
// A notice, a letter or a quest inside the story has dates of its own.
const NOTICE = /^(?:event|deadline|due|reward|rewards|to|from|subject|re|sent|received|deliver\w*|departure|arrival|departs|arrives|born|died|dob|birth\w*|quest|objective|task|bounty|issued|expires|price|cost|duration)$/;
const SEASON = /^(?:(?:the )?(?:early|mid|middle of|late|deep|high|end of|start of|beginning of|height of)[ -]?(?:the )?)?(?:spring|summer|autumn|fall|winter|(?:the )?(?:dry|wet|rainy|monsoon|harvest|snow|flood|planting) season)(?: season)?$/i;
const kindOf = label => LABELS.find(([, test]) => test.test(label.toLowerCase().trim()))?.[0];

// A date in English words, whatever language the header is in; '' when that cannot be said.
function english(date) {
  const parts = dateParts(date), at = parts.month ? monthIndex(parts.month) : -1;
  if (!parts.day && !parts.count && !parts.weekday) return '';
  if (/^[\x20-\x7e’–—]+$/.test(date) && (at < 0 || MONTHS.includes(parts.month.toLowerCase()) || MONTHS.some(month => month.startsWith(parts.month.toLowerCase().replace(/^sept$/, 'sep'))) || !parts.day)) return date;
  if (at < 0) return parts.count && !parts.month ? `Day ${parts.count}` : '';
  const month = `${MONTHS[at][0].toUpperCase()}${MONTHS[at].slice(1)}`;
  return [`${parts.day} ${month}`.trim(), parts.year && `Year ${parts.year}`].filter(Boolean).join(', ');
}
function take(found, kind, value) {
  if (kind === 'season') { const said = latestOf(value).replace(/\s*\([^)]*\)$/, '').trim(); if (SEASON.test(said)) found.season ??= said; return; }
  const split = splitTime(kind === 'date' ? latestOf(value) : clockLine(value));
  if (kind !== 'clock' && split.date) { const date = english(/^\d{1,7}$/.test(split.date) ? `Day ${split.date}` : split.date); if (date) found.date = found.date ? `${found.date} · ${date}` : date; }
  if (split.clock && !found.clock) { found.clock = split.clock; if (split.part) found.part = split.part; }
}
// "Monday, 1 May | 14:00 | Late spring": at least two of its parts say when it is, and nothing else.
function headerOf(line) {
  if (line.length > WIDTH) return null;
  const parts = line.split(/\s*[|│•]\s*|\s+[·–—]\s+|\s+-\s+/).map(part => part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.)]+$/gu, '').replace(/^\[|\]$/g, '')).filter(Boolean);
  if (parts.length < 2 || parts.length > 9) return null;
  const found = {};
  let said = 0;
  for (const part of parts) {
    if (SEASON.test(part)) { take(found, 'season', part); said++; continue; }
    const split = splitTime(clockLine(part)), when = dateParts(split.date), rest = split.date.replace(/\p{L}+/gu, word => when.weekday === word || when.month.includes(word) || /^(?:year|day|the|of|st|nd|rd|th|ad|ce|bc|bce|jahr|année|año|anno|rok|roku|год|jaar|tahun)$/iu.test(word) ? '' : word);
    const dated = split.date && (when.day && when.month || when.count) && !/\p{L}{3}/u.test(rest);
    if (dated && !found.date) { take(found, split.clock ? 'both' : 'date', part); said++; } else if (split.clock && !split.date && !found.clock) { take(found, 'clock', part); said++; }
  }
  return said >= 2 && (found.date || found.clock) ? found : null;
}

// { date, clock, part, season, end } of what a reply says besides its hidden blocks, or null.
// end: it stands after the story.
export function visibleScene(text) {
  if (typeof text !== 'string' || !/\d|\b(?:time|season)\s*[:：]/i.test(text)) return null;
  const shown = text.replace(/<!--[\s\S]*?(?:-->|$)|<Blocks>[\s\S]*?(?:<\/Blocks>|$)/g, '\n').trim();
  for (const end of [false, true]) {
    const piece = shown.length <= EDGE * 2 ? shown : end ? shown.slice(-EDGE) : shown.slice(0, EDGE), lines = visibleLines(piece), full = lines.flatMap((line, index) => line ? [index] : []);
    if (!full.length) continue;
    const first = full.slice(0, NEAR), last = full.slice(-NEAR), atTop = item => first.includes(item.start) && !full.some(index => index < item.start && lines[index].length > 60);
    const run = statusRuns(lines).find(item => !item.script && (end ? last.includes(item.end) && !atTop(item) : atTop(item)));
    if (run && !run.pairs.some(pair => NOTICE.test(pair.label.toLowerCase().trim())) && run.pairs.filter(pair => kindOf(pair.label) !== undefined).length >= 2) {
      const found = {};
      for (const pair of run.pairs) { const kind = kindOf(pair.label); if (kind) take(found, kind, pair.value); }
      if (found.date || found.clock || found.season) return { ...found, end };
    }
    if (!end) for (const index of full.slice(0, 2)) { const found = headerOf(lines[index]); if (found) return { ...found, end }; }
  }
  return null;
}

const opOf = (ops, field) => ops.findLast(op => op?.op === 'scene' && op.field === field);
// Whether two dates name another day, by what both of them say.
function apart(one, two) {
  const a = dateParts(one), b = dateParts(two), month = parts => { const at = monthIndex(parts.month); return at >= 0 ? at : parts.month.toLowerCase(); };
  return a.day && b.day && a.day !== b.day || a.month && b.month && month(a) !== month(b) || a.year && b.year && parseInt(a.year, 10) !== parseInt(b.year, 10) || a.count && b.count && a.count !== b.count;
}
// Nobody but the story knows which weekday of its own a new day falls on.
const withOwnWeekday = (date, shown) => { const own = /\b\p{Lu}[\p{L}'’]*day\b/u.exec(shown)?.[0]; return own && !weekdayOf(date) ? `${own}, ${date}` : date; };
const seasonWord = text => /spring|summer|autumn|fall|winter|dry|wet|rain|monsoon|harvest|snow|flood|plant/i.exec(text)?.[0].toLowerCase().replace('fall', 'autumn');
// The hidden update of a reply, set right by what the same reply shows. A header stands at the
// start of the story and the update at its end, so an update up to two days later stays.
export function withVisibleScene(ops, seen) {
  if (!seen || !Array.isArray(ops)) return ops;
  let next = ops;
  const set = (field, value, more = {}) => { next = [...next.filter(op => !(op?.op === 'scene' && op.field === field) && !(field === 'date' && op?.op === 'days') && !(field === 'clock' && op?.op === 'minutes')), { op: 'scene', field, value, seen: true, ...more }]; };
  const date = opOf(ops, 'date')?.value, clock = opOf(ops, 'clock')?.value, moved = ops.some(op => op?.op === 'days'), ran = ops.some(op => op?.op === 'minutes');
  const differs = !!seen.date && !!date && !!apart(date, seen.date), later = differs && !seen.end ? daysBetween(pointOf(seen.date), pointOf(date)) : null, passed = later !== null && later > 0 && later <= 2;
  if (seen.date && !passed && (differs || !date && !(moved && !seen.end))) set('date', date ? withOwnWeekday(carryDate(date, seen.date), seen.date) : seen.date);
  if (seen.clock && !passed && !(ran && !seen.end)) {
    const at = clock ? clockMinutes(clock) : null, shown = clockMinutes(seen.clock);
    const holds = at !== null && !differs && (seen.part ? withinPart(at, seen.part) || !seen.end && at >= shown : seen.end ? at === shown : at >= shown);
    if (!holds) set('clock', formatClock(shown), seen.part ? { part: seen.part } : {});
  }
  const season = opOf(ops, 'season')?.value;
  if (seen.season && (!season || seasonWord(season) !== seasonWord(seen.season))) set('season', seen.season);
  return next;
}
