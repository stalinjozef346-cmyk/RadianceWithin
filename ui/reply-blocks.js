// Hidden tracking blocks a story reply may carry: the Notebook's
// <Notebook_Update> (or an opening <Notebook>), and World State tracking's
// <World_Update> and <Inventory_Update>, Bonds tracking's <Bonds_Update>,
// Abilities tracking's <Abilities_Update>, Planted Seeds' <Seeds_Update>, and
// quest tracking's <Quests_Update>, Fame & Infamy's <Fame_Update>, Rivals'
// <Rivals_Update>, and the Building Layout's <Room_Update>.
// One locator serves all of them, so a
// reply that puts several blocks in one HTML comment is read the same way by
// every tracker, and every evidence reader can drop them all from the prose.
//
// Where a block may sit:
// - anywhere inside an HTML comment (<!-- … -->), which the reader never sees;
//   a Continue can add prose after it;
// - bare at the very end of the reply, before or after the final <Blocks> HUD;
// - as a child of that final <Blocks> envelope, where the original suite put it.
// A bare block followed by more prose is an example or a quote, not an update.
// A <World_Update> whose body is JSON belongs to a one-turn reader-facing
// request (story-runtime.js), never to tracking, so it is left in place.
//
// The preset's own first-fill form, <World_State>, is read too, inside an
// HTML comment or the final <Blocks> envelope (the preset's own place for its
// HUD), but never bare: a bare one is a character card's panel or a quote.

// The reply panels (Character thoughts, custom blocks) ride in the same hidden
// comment, and so did Choices and the Character Sheet in older replies; the World State window and the Character State bar read them from there.
export const HIDDEN_BLOCK_TAGS = Object.freeze(['Notebook_Update', 'Notebook', 'World_Update', 'Inventory_Update', 'Bonds_Update', 'Abilities_Update', 'Seeds_Update', 'Body_Update', 'Quests_Update', 'Fame_Update', 'Rivals_Update', 'Family_Update', 'Relations_Update', 'Room_Update', 'Colors_Update', 'CYOA', 'NPC_Inner_Chatter', 'Character_Sheet']);
export const COMMENT_ONLY_TAGS = Object.freeze(['World_State']);
export const ALL_HIDDEN_TAGS = Object.freeze([...HIDDEN_BLOCK_TAGS, ...COMMENT_ONLY_TAGS]);
// Tags used by built-in blocks, reply updates and the context the trackers send.
// A custom block cannot take one, because a reply would then mix the two.
// Compared without letter case.
export const RESERVED_BLOCK_TAGS = Object.freeze([...new Set(['Blocks', 'CYOA', 'World_State', 'World_Update', 'Quest_Log', 'Body_State', 'NPC_Inner_Chatter', 'Bonds', 'Character_Sheet', 'Notebook', 'Notebook_Update', 'Author_Notebook', 'Inventory', 'Inventory_Update', 'Current_World_State', 'Current_Inventory', 'Bonds_Update', 'Current_Bonds', 'Abilities_Update', 'Player_Abilities', 'Seeds_Update', 'Planted_Seeds', 'Current_Body', 'Current_Quests', 'Player_Reputation', 'Current_Rivals', 'Current_Family', 'Current_Relations', 'Current_Room', 'Known_Room', 'Dialogue_Colors', 'Colors_Update', ...ALL_HIDDEN_TAGS,
  // Markup a character card writes in the open, and a model's reasoning.
  ...'a b i u s q p br hr em strong span div font img table thead tbody tr td th ul ol li dl dt dd h1 h2 h3 h4 h5 h6 pre code blockquote center small big sub sup mark style script details summary think thinking thought thoughts reasoning analysis'.split(' ')])]);
export const reservedBlockTag = tag => RESERVED_BLOCK_TAGS.some(item => item.toLowerCase() === String(tag).toLowerCase());
// The tag a custom block is asked for and read with: it begins with a letter, has up
// to 40 characters and is not reserved. An older block outside that gets a tag that
// fits; taken holds the lower-case tags already in use and gains the new one. Null
// when the tag cannot be read at all. The workspace and the host both use this, so a
// chat saved before the rule reads the same in both.
export function fittingBlockTag(tag, taken) {
  if (typeof tag !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(tag)) return null;
  let own = tag;
  if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(own)) {
    const base = (/^[A-Za-z]/.test(tag) ? tag : `Block${tag}`).slice(0, 40);
    own = base;
    for (let n = 2; taken.has(own.toLowerCase()); n++) own = `${base.slice(0, 40 - String(n).length - 1)}_${n}`;
    taken.add(own.toLowerCase());
  }
  if (reservedBlockTag(own)) {
    const base = own.slice(0, 30);
    own = `${base}_Custom`;
    for (let n = 2; taken.has(own.toLowerCase()); n++) own = `${base}_Custom_${n}`;
    taken.add(own.toLowerCase());
  }
  return own;
}
// Where every tracker asks for its hidden block, all in one comment as the preset has it. The preset orders a reply as
// dice, the character's panel, the story, then one final <Blocks> envelope
// with nothing after it, so the blocks go between the story and that envelope.
export const BLOCK_PLACEMENT = 'right after the story, before the final <Blocks> envelope if any, in the one HTML comment all updates share';
const MAX_TEXT = 100000;
const MAX_OPENERS = 32;
const ALT = HIDDEN_BLOCK_TAGS.join('|');
// A model sometimes gives an update the name of the record it was shown. In a comment that can
// only be the update, or an echo of the record, which holds nothing new. Current_World_State and
// Current_Body are left out: an echo of those moves dates and shortens what was written.
const MISNAMED = Object.freeze({ Current_Room: 'Room_Update', Current_Family: 'Family_Update', Current_Relations: 'Relations_Update', Player_Reputation: 'Fame_Update', Current_Rivals: 'Rivals_Update', Current_Inventory: 'Inventory_Update', Current_Bonds: 'Bonds_Update', Current_Quests: 'Quests_Update', Player_Abilities: 'Abilities_Update', Planted_Seeds: 'Seeds_Update', Author_Notebook: 'Notebook_Update', Dialogue_Colors: 'Colors_Update' });
export const RECORD_TAGS = Object.freeze(Object.keys(MISNAMED));
const ANY = [...ALL_HIDDEN_TAGS, ...RECORD_TAGS].join('|');
const OPENER = new RegExp(`<(?:${ANY})>`, 'gi');
const CLOSER = new RegExp(`</(?:${ANY})>`, 'i');
const NESTED = new RegExp(`</?(?:${ANY})>`, 'i');
const BLOCK = new RegExp(`<(${ALT})>([\\s\\S]*?)</\\1>`, 'gi');
const BLOCK_IN_COMMENT = new RegExp(`<(${ANY})>([\\s\\S]*?)</\\1>`, 'gi');
const CLOSE_AT_END = new RegExp(`</(${ALT})>$`, 'i');
const TAG_NAMES = new Map([...ALL_HIDDEN_TAGS.map(tag => [tag, tag]), ...Object.entries(MISNAMED)].map(([tag, name]) => [tag.toLowerCase(), name]));
const canonical = name => TAG_NAMES.get(String(name).toLowerCase()) || name;
const accepts = (name, body) => !(['World_Update', 'World_State'].includes(canonical(name)) && /^\s*\[/.test(body));

// Every hidden block in a reply, in reading order, as { start, end, name, body }
// over the reply with its line endings normalised, or null when there is none.
export function locateHiddenBlocks(text) {
  if (typeof text !== 'string' || text.length > MAX_TEXT || !CLOSER.test(text)) return null;
  const source = text.replace(/\r\n?/g, '\n');
  // Each opener bounds one scan, so a reply full of openers cannot stall the host.
  if ((source.match(OPENER) || []).length > MAX_OPENERS) return null;
  const found = [];
  const overlaps = (start, end) => found.some(item => start < item.end && end > item.start);
  // A block may hold whole blocks of other kinds (a model that nests them):
  // each inner block is read on its own, and the outer one without them.
  // Anything else inside, such as the same kind again or a stray tag, makes
  // the block unreadable.
  const add = (start, end, name, body, inComment = false) => {
    if (overlaps(start, end) || !accepts(name, body) || (!inComment && COMMENT_ONLY_TAGS.includes(canonical(name)))) return false;
    if (!NESTED.test(body)) { found.push({ start, end, name: canonical(name), body, ...(canonical(name).toLowerCase() === name.toLowerCase() ? {} : { record: name }) }); return true; }
    const offset = start + name.length + 2, inner = [];
    // Around the update itself, the record's name says nothing.
    if (canonical(name).toLowerCase() !== name.toLowerCase()) {
      for (const match of body.matchAll(BLOCK_IN_COMMENT)) add(offset + match.index, offset + match.index + match[0].length, match[1], match[2], true);
      return true;
    }
    let rest = '', last = 0;
    for (const match of body.matchAll(new RegExp((inComment ? BLOCK_IN_COMMENT : BLOCK).source, 'gi'))) {
      if (canonical(match[1]) === canonical(name) || NESTED.test(match[2]) || !accepts(match[1], match[2])) return false;
      inner.push({ start: offset + match.index, end: offset + match.index + match[0].length, name: canonical(match[1]), body: match[2], inner: true });
      rest += body.slice(last, match.index) + '\n';
      last = match.index + match[0].length;
    }
    rest += body.slice(last);
    if (!inner.length || NESTED.test(rest)) return false;
    found.push({ start, end, name: canonical(name), body: rest }, ...inner);
    return true;
  };
  // Blocks inside an HTML comment, wherever the comment sits.
  for (const match of source.matchAll(BLOCK_IN_COMMENT)) {
    const start = match.index, end = start + match[0].length;
    const open = source.lastIndexOf('<!--', start);
    if (open >= 0 && open > source.lastIndexOf('-->', start) && source.indexOf('-->', end) >= 0) add(start, end, match[1], match[2], true);
  }
  // Only plain letters are lowered: a Turkish İ would grow and shift every place after it.
  const lower = source.replace(/[A-Z]+/g, letters => letters.toLowerCase());
  let end = source.length;
  const back = () => {
    for (;;) {
      while (end > 0 && /\s/.test(source[end - 1])) end--;
      if (source.endsWith('-->', end)) end -= 3;
      else if (source.endsWith('<!--', end)) end -= 4;
      else break;
    }
  };
  back();
  if (source.endsWith('</Blocks>', end)) {
    const at = source.lastIndexOf('<Blocks>', end);
    if (at >= 0) {
      // Megumin Suite is replaced, so a first fill the story writes in this envelope is ours too.
      for (const match of source.slice(at, end).matchAll(BLOCK_IN_COMMENT)) add(at + match.index, at + match.index + match[0].length, match[1], match[2], true);
      end = at; back();
    }
  } else {
    // A Continue can add prose after the final envelope. Its blocks still count,
    // but the envelope no longer ends the reply, so nothing before it is read bare.
    const close = source.lastIndexOf('</Blocks>', end), at = close < 0 ? -1 : source.lastIndexOf('<Blocks>', close);
    if (at >= 0 && source.indexOf('<Blocks>', close) < 0) {
      for (const match of source.slice(at, close + 9).matchAll(BLOCK_IN_COMMENT)) add(at + match.index, at + match.index + match[0].length, match[1], match[2], true);
    }
  }
  for (;;) {
    const covered = found.find(item => item.end >= end && item.start < end);
    if (covered) { end = covered.start; back(); continue; }
    const close = CLOSE_AT_END.exec(source.slice(Math.max(0, end - 24), end));
    if (!close) break;
    const name = close[1], closeAt = end - close[0].length;
    const openAt = lower.lastIndexOf('<' + name.toLowerCase() + '>', closeAt);
    if (openAt < 0) break;
    const body = source.slice(openAt + name.length + 2, closeAt);
    if (!add(openAt, end, name, body)) break;
    end = openAt; back();
  }
  if (!found.length) return null;
  // Beside the update itself, the record is an echo, and would put the old values back.
  for (const item of found) if (item.record && found.some(other => !other.record && other.name === item.name)) item.name = item.record;
  found.sort((a, b) => a.start - b.start);
  return { source, found };
}

// The marks and digits a Chinese or Japanese reply types full width, as the readers know them.
const WIDE_MARKS = { '：': ': ', '｜': ' | ', '；': '; ', '（': ' (', '）': ') ', '＋': '+', '－': '-', '／': '/', '．': '.' };
export const plainWidth = text => String(text ?? '').replace(/[：｜；（）＋－／．]/g, mark => WIDE_MARKS[mark]).replace(/[０-９]/g, digit => String(digit.charCodeAt(0) - 0xff10));

// Where a reply holds one tag's block, in reading order: { start, end, body, hidden }.
// Hidden means inside a comment or the final <Blocks>. ownTagPlaces leaves the bare ones
// out when there is a hidden one: a character card may draw its own panel with that tag.
export function tagPlaces(text, tag) {
  if (typeof text !== 'string' || text.length > MAX_TEXT || !/^[A-Za-z][\w-]{0,60}$/.test(tag)) return [];
  const found = [], close = text.lastIndexOf('</Blocks>'), envelope = close < 0 ? -1 : text.lastIndexOf('<Blocks>', close);
  const opener = new RegExp(`<${tag}>`, 'gi'), closer = new RegExp(`</${tag}>`, 'gi');
  for (let from = 0, tries = 0; tries < 200; tries++) {
    opener.lastIndex = from;
    const start = opener.exec(text);
    if (!start) break;
    closer.lastIndex = opener.lastIndex;
    const end = closer.exec(text);
    if (!end) break;
    // The nearest opening before an end is the one it closes.
    const inner = text.slice(start.index, end.index), last = Math.max(0, inner.toLowerCase().lastIndexOf(`<${tag.toLowerCase()}>`)), at = start.index + last;
    const comment = text.lastIndexOf('<!--', at);
    found.push({ start: at, end: closer.lastIndex, body: text.slice(at + tag.length + 2, end.index), hidden: (comment >= 0 && comment > text.lastIndexOf('-->', at)) || (envelope >= 0 && at > envelope && at < close) });
    from = closer.lastIndex;
  }
  return found;
}
export const ownTagPlaces = (text, tag) => { const all = tagPlaces(text, tag), hidden = all.filter(item => item.hidden); return hidden.length ? hidden : all; };

// The reply without its hidden blocks. Each block becomes a line break, so no
// sentence or quote can join text from both sides of a hidden block; the final
// HUD envelope stays where it was.
// A hidden comment can also carry the chat's own custom blocks (any tag name).
// A comment that holds nothing but tag blocks is never prose the reader sees, so
// for the readers it goes too. The history a reply reads keeps it (tagComments
// false): a character card can keep its own state in such a comment.
const TAG_OPEN = /\s*<([A-Za-z][\w-]{0,60})>/y;
// One pass, each closing tag found with indexOf, so no text can make it backtrack.
function tagsOnly(inner) {
  let at = 0, blocks = 0;
  for (;;) {
    TAG_OPEN.lastIndex = at;
    const open = TAG_OPEN.exec(inner);
    if (!open) break;
    const close = `</${open[1]}>`, end = inner.indexOf(close, TAG_OPEN.lastIndex);
    if (end < 0) return false;
    at = end + close.length;
    blocks++;
  }
  return blocks > 0 && !inner.slice(at).trim();
}
// Past the last --> no comment closes, so thousands of open ones there cost nothing.
function withoutTagComments(text) {
  const end = typeof text === 'string' && text.includes('<!--') ? text.lastIndexOf('-->') : -1;
  return end < 0 ? text : text.slice(0, end + 3).replace(/<!--([\s\S]*?)-->/g, (all, inner) => tagsOnly(inner) ? '\n' : all) + text.slice(end + 3);
}
export function withoutHiddenBlocks(text, { tagComments = true } = {}) {
  const located = locateHiddenBlocks(text);
  const tidy = tagComments ? withoutTagComments : value => value;
  if (!located) return tidy(text);
  let result = located.source;
  // Blocks read from inside another block go with it.
  for (const item of [...located.found].filter(entry => !entry.inner).reverse()) result = result.slice(0, item.start) + '\n' + result.slice(item.end);
  // A comment that held only hidden blocks goes with them, and so does a
  // <Blocks> envelope that held nothing else.
  return tidy(result.replace(/<!--\s*-->/g, '\n')).replace(/<Blocks>\s*<\/Blocks>/g, '\n');
}

// The trackers are in English, whatever language the story is in (story-language.js), so a Russian
// reply says "Медея" and "старый сторож" of whom its records call Medea and Old gatekeeper. Whoever
// such a reply gives a line in its World State or a thought is in the scene, and named by that.
// An English reply names people itself. The names stand one on a line, after a line break.
const PERSON_LINE = /^[\s*•–-]*([^:：|]{1,60}?)\.\p{Lu}[\p{L} ]{2,24}[:：]/u, SCENE_LINES = { World_Update: PERSON_LINE, World_State: PERSON_LINE, NPC_Inner_Chatter: /^[\s*•–-]*\[?([^:：[\]*|]{1,60}?)\]?\**\s*[:：]/u };
const LITTLE_WORDS = /\b(?:the|and|you|your|with|that|this|from|his)\b/gi;
export function namedInUpdates(text) {
  const names = new Set();
  for (const [tag, line] of Object.entries(SCENE_LINES)) {
    const end = text.lastIndexOf(`</${tag}>`), start = end < 0 ? -1 : text.lastIndexOf(`<${tag}>`, end);
    if (start >= 0) for (const row of text.slice(start + tag.length + 2, end).split('\n')) { const name = line.exec(row)?.[1].trim(); if (name) names.add(name); }
  }
  if (!names.size) return '';
  const story = text.replace(/<!--[\s\S]*?-->|<(think|thinking)>[\s\S]*?<\/\1>/g, ' ');
  return (story.match(LITTLE_WORDS)?.length ?? 0) * 40 >= (story.match(/\p{L}+/gu)?.length ?? 0) ? '' : [...names].map(name => `\n${name}`).join('');
}

// SillyTavern hides a message by setting is_system, the flag its own notes
// carry too: /hide does it, and so does an extension that hides the replies it
// has summarized (Summaryception). A hidden reply is still part of the story,
// so its updates keep counting. SillyTavern's own notes (help, comments,
// narrator lines, tool calls) say what they are and never count.
const SYSTEM_NAME = 'SillyTavern System';
export function isStoryReply(message) {
  if (!message || typeof message !== 'object' || message.is_user !== false) return false;
  if (!message.is_system) return true;
  const extra = message.extra;
  return message.name !== SYSTEM_NAME && !extra?.type && !extra?.uses_system_ui && !Array.isArray(extra?.tool_invocations);
}
// A reply that was written: not a narrator's or a note's line, and not a picture an image extension posted.
export const isWrittenReply = message => isStoryReply(message) && typeof message.mes === 'string' && !message.extra?.type
  && !(message.extra?.inline_image === false && message.extra.media?.length > 0);
// What a reader adds to the entries of a hidden reply.
export const hiddenMark = message => message.is_system ? { hidden: true } : {};

// The updates the author's saved record already holds, by key: the ones it took
// in, and hidden ones from before the last of those. Every save takes in hidden
// replies too, but one made before they were counted did not know them, and
// applied now they would put old news on top of a newer record.
export function takenIn(absorbed, replies) {
  const keys = new Set(Array.isArray(absorbed) ? absorbed : []);
  if (!keys.size || !Array.isArray(replies)) return keys;
  let last = -1;
  for (const reply of replies) if (reply && keys.has(reply.key) && reply.index > last) last = reply.index;
  for (const reply of replies) if (reply?.hidden === true && reply.index < last) keys.add(reply.key);
  return keys;
}

// A short, stable key for one reply version: when it was sent and generated,
// and its update text. A timestamp is a Date in a fresh reply and an ISO
// string once the chat is saved and loaded again; both give the same key. The
// swipe position is left out because deleting another swipe shifts it.
export const stamp = value => value instanceof Date ? (Number.isNaN(value.getTime()) ? '' : value.toISOString()) : typeof value === 'string' || typeof value === 'number' ? String(value) : '';
// SillyTavern rewrites both dates when a reply is continued. The host then keeps
// the dates the reply had before (extra.radiance_origin), together with the send
// date that Continue left (after); they count only while the reply still has it,
// so a new swipe or another version never borrows them.
export function replyStamps(message) {
  const swipe = Number.isSafeInteger(message?.swipe_id) ? message.swipe_id : 0;
  const info = Array.isArray(message?.swipe_info) ? message.swipe_info[swipe] : null;
  const send = stamp(info?.send_date ?? message?.send_date), started = stamp(info?.gen_started ?? message?.gen_started);
  const origin = message?.extra?.radiance_origin;
  if (send && origin && typeof origin === 'object' && origin.after === send && typeof origin.send_date === 'string' && typeof origin.gen_started === 'string') return [origin.send_date, origin.gen_started];
  return [send, started];
}
export function replyKey(prefix, message, raw) {
  const text = JSON.stringify([...replyStamps(message), String(raw ?? '')]);
  const hash = seed => { let h = seed >>> 0; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0'); };
  return prefix + hash(2166136261) + hash(0x9747b28c);
}
