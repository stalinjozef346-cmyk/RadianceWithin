// Standing: where the player stands with each other character, all things together. One more
// tracker of Bonds, from -100 to 100, with a title for every 25 points: bonds-model.js keeps its
// numbers and their history beside the other trackers, and this file holds what is its own:
// - the nine titles, which a chat may rename;
// - how much a change counts: an ordinary reply a point or three, about ten replies together a
//   budget, a great deed at most one title, serious harm at once, the unforgivable two titles;
// - the slider the Bonds page and the bar under a reply show.
// Pure: no DOM, no host.
import { esc } from './ui.js';

export const STANDING = 'Standing';
export const STANDING_TITLES = Object.freeze(['Nemesis', 'Hateful', 'Distrusted', 'Disliked', 'Stranger', 'Familiar', 'Acquaintance', 'Trusted', 'Devoted']);
export const TITLE_MAX = 40;
// All in points. reply: an ordinary reply, up or down. rise, fall: ordinary changes of about ten
// replies together. deed: one great good deed. harm: serious harm, at least and at most.
// unforgivable: titles lost at once. slower: from this number on, a rise counts for this share.
// start: how far from 0 a first number can lie.
export const STANDING_RULES = Object.freeze({ max: 100, tier: 25, start: 80, reply: 3, rise: 8, fall: 12, deed: 25, harm: Object.freeze([20, 30]), unforgivable: 2, slower: Object.freeze([Object.freeze([75, 0.5]), Object.freeze([50, 0.75])]) });
const RULES = STANDING_RULES, NEUTRAL = 4;

const finite = value => typeof value === 'number' && Number.isFinite(value);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const round1 = number => Math.round(number * 10) / 10;
const cleanTitle = text => String(text ?? '').replace(/[\x00-\x1f\x7f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX).trim();
const plain = text => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

// -------------------------------------------------------------- titles --
// 24 and -24 are still a stranger, 49 is still the first title up: a title begins at its full 25.
export const titleIndex = value => Math.max(0, Math.min(STANDING_TITLES.length - 1, NEUTRAL + Math.trunc(value / RULES.tier)));
export const titleOf = (value, titles = STANDING_TITLES) => finite(value) ? titles?.[titleIndex(value)] || STANDING_TITLES[titleIndex(value)] : '';
// The number as it is written: 24.6 has not reached 25 yet.
export const standingShown = value => String(Math.trunc(value) || 0);
// The points of each title, as the page shows them: "-99 to -75", "-24 to 24", "100".
export const titleRange = index => {
  const from = (index - NEUTRAL) * RULES.tier, last = RULES.tier - 1;
  return index === NEUTRAL ? `-${last} to ${last}` : Math.abs(from) === RULES.max ? String(from) : from < 0 ? `${from - last} to ${from}` : `${from} to ${from + last}`;
};

// -------------------------------------------------------------- setting --
// The setting as it is stored: on or off, and nine titles, where an empty one is the usual word.
export function normalizeStanding(value, { strict = false } = {}) {
  const wrong = (path, expected) => { if (strict) throw new Error(`Invalid workspace value at bonds.standing${path}: expected ${expected}.`); };
  if (!isRecord(value)) { if (value !== undefined) wrong('', 'an object'); value = {}; }
  if (value.on !== undefined && typeof value.on !== 'boolean') wrong('.on', 'true or false');
  if (value.titles !== undefined && !Array.isArray(value.titles)) wrong('.titles', 'a list');
  const said = Array.isArray(value.titles) ? value.titles : [];
  if (said.length > STANDING_TITLES.length || said.some(title => title !== null && typeof title !== 'string')) wrong('.titles', `up to ${STANDING_TITLES.length} titles`);
  return { on: value.on !== false, titles: STANDING_TITLES.map((usual, i) => { const title = typeof said[i] === 'string' ? cleanTitle(said[i]) : ''; return title === usual ? '' : title; }) };
}
// The setting of a chat, with its nine titles in words.
export function standingOf(values) {
  const { on, titles } = normalizeStanding(isRecord(values) ? values['bonds.standing'] : undefined);
  return { on, titles: titles.map((title, i) => title || STANDING_TITLES[i]) };
}
export const standingField = standing => ({ label: STANDING, type: 'standing', min: -RULES.max, max: RULES.max, titles: standing.titles });
export const clampStanding = (value, limit = RULES.max) => Math.max(-limit, Math.min(limit, value));
// "Familiar" says where somebody stands, not why it moved.
export const isTitle = (text, titles) => [...STANDING_TITLES, ...(titles || [])].some(title => plain(title) === plain(text).replace(/[.!]+$/, ''));
// The number a title stands for: the one nearest to where they are, or null for any other words.
export function titleNumber(text, titles, current) {
  const word = plain(text).replace(/^[\s"'“‘(]+|[\s"'”’).!]+$/g, ''), index = STANDING_TITLES.findIndex((usual, i) => plain(titles?.[i] || usual) === word || plain(usual) === word);
  if (index < 0) return null;
  const from = (index - NEUTRAL) * RULES.tier, last = RULES.tier - 1;
  const [low, high] = index === NEUTRAL ? [-last, last] : from < 0 ? [from - last, from] : [from, from + last];
  return clampStanding(Math.max(low, Math.min(high, current)));
}

// -------------------------------------------------------------- changes --
// Two titles down, at the number of that title nearest to where they were.
export function fallTo(value) {
  const index = Math.max(0, titleIndex(value) - RULES.unforgivable), from = (index - NEUTRAL) * RULES.tier;
  return Math.min(value, index < NEUTRAL ? from : from + RULES.tier - 1);
}
// What a line asks for. A bare number as small as a step is a step, any other a new total. A total
// below zero looks like a change: it is one unless it says otherwise, or is a great number that
// lies where they already stand.
export function askedStanding({ delta, target, total, bare, major }, current) {
  if (finite(total)) return round1(total - current);
  if (finite(delta)) return !major && delta <= -RULES.harm[0] && Math.abs(delta - current) <= RULES.reply ? round1(delta - current) : delta;
  if (!finite(target)) return 0;
  return bare && target <= RULES.reply ? target : round1(target - current);
}
// How much of a requested change counts, and why less, or more. log: the earlier changes of this
// tracker, this reply's own among them; window and cooldown: how far back about ten replies and
// the last great deed reach.
export function standingChange({ current, requested, major = false, unforgivable = false, log = [], at, window, cooldown }) {
  const up = requested > 0, asked = Math.abs(requested);
  const same = log.filter(entry => finite(entry.applied) && (entry.applied > 0) === up);
  const sum = entries => entries.reduce((all, entry) => all + Math.abs(entry.applied), 0);
  const now = same.filter(entry => entry.at === at), inReply = sum(now);
  const counted = (amount, limit, marks) => {
    const next = current + (up ? 1 : -1) * round1(Math.max(0, amount)), kept = clampStanding(next);
    return { applied: round1(kept - current), limit: kept !== next || current === (up ? RULES.max : -RULES.max) ? 'range' : limit, major: false, ...marks };
  };
  if (!up && now.some(entry => entry.unforgivable)) return counted(0, 'cap');
  // The same two titles whatever else the reply counted before it.
  if (!up && unforgivable) return counted(current - fallTo(Math.min(RULES.max, current + inReply)), 'unforgivable', { major: true, unforgivable: true });
  if (!up && (major || asked >= RULES.harm[0])) {
    const [least, most] = RULES.harm, amount = Math.min(Math.max(least, Math.min(most, asked)), most - inReply);
    return counted(amount, amount < asked ? 'cap' : amount > asked ? 'harm' : '', { major: true });
  }
  const deed = up && major && !log.some(entry => entry.major && entry.applied > 0 && entry.at > at - cooldown);
  const share = up ? RULES.slower.find(([from]) => current >= from)?.[1] ?? 1 : 1, step = deed ? RULES.deed : RULES.reply;
  let limit = up && major && !deed ? 'cooldown' : '', amount = Math.min(asked, step) * share;
  if (asked > step) limit ||= 'cap';
  if (share < 1) limit ||= 'top';
  if (amount > step * share - inReply) { amount = step * share - inReply; limit ||= 'cap'; }
  if (!deed) {
    const left = up ? RULES.rise * share : RULES.fall, free = left - sum(same.filter(entry => !entry.major && entry.at > at - window));
    if (amount > free) { amount = free; limit = 'budget'; }
  }
  return counted(amount, limit, { major: deed });
}

// --------------------------------------------------------------- slider --
const TICKS = [-75, -50, -25, 0, 25, 50, 75];
const place = value => (value + RULES.max) / (RULES.max * 2) * 100;
// The title stands still above the bar; only the dot moves, and the stretch from the middle to it is
// bright. The lines are where the titles begin.
export function renderStanding(value, titles = STANDING_TITLES, { reason = '' } = {}) {
  const known = finite(value), at = known ? clampStanding(value) : null, title = known ? titleOf(at, titles) : 'Not set', said = known ? `${title}, ${standingShown(at)} of ${RULES.max}` : 'Not set';
  const dot = known ? round1(place(at)) : 50, percent = number => `${round1(number)}%`;
  return `<div class="rw-standing${known ? '' : ' is-unset'}" ${known ? `role="meter" aria-label="${STANDING}" aria-valuemin="${-RULES.max}" aria-valuemax="${RULES.max}" aria-valuenow="${standingShown(at)}" aria-valuetext="${esc(said)}"` : `role="img" aria-label="${STANDING}: not set"`} title="${esc(reason ? `${said}. ${reason}` : said)}"><span class="rw-standing-title">${esc(title)}</span><span class="rw-standing-track">${known ? `<span class="rw-standing-fill" style="clip-path:inset(0 ${percent(100 - Math.max(50, dot))} 0 ${percent(Math.min(50, dot))})"></span>` : ''}${TICKS.map(tick => `<span class="rw-standing-tick${tick ? '' : ' is-middle'}" style="left:${place(tick)}%"></span>`).join('')}${known ? `<span class="rw-standing-dot" style="left:${percent(dot)}"></span>` : ''}</span></div>`;
}
