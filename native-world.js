// World State and Inventory tracking for story replies. While the author
// keeps tracking on for a chat, and the World State or Inventory block is in
// the block stack, each story reply receives the current scene and the
// player's belongings, and reports changes in a hidden <World_Update> and
// <Inventory_Update> block. Nothing is written back here: the workspace reads
// the active transcript, so swipes, edits and deleted replies count as shown.
import { cardSignature, cardValue, heardReply, isPlayerName, normalizeCard, parseWorldReply, partTracked, projectWorld, startingWorld, storedWorld, trackedReplies, worldPrompt, worldReplyEntries, worldReplyKey, worldValues, worldsBefore } from './ui/world-model.js';
import { findStatusBlock, readStatusValues } from './ui/card-status.js';
import { messageStamp, storyClock } from './ui/world-clock.js';
import { visibleScene, withVisibleScene } from './ui/visible-scene.js';
import { latestReply, worldChanges } from './ui/world-changes.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';
import { personaNames } from './native-family.js';
import { systemOn } from './ui/systems.js';
import { attachStorySlot } from './native-story-slot.js';
import { createWorldHistory } from './native-world-history.js';

const SLOT = 'radiance-within:world-state';

// Every reply version that carries a world or inventory update, oldest first.
// Parses are cached by message object and text, once for all readers, so re-reading a long chat is cheap.
const worldReads = new WeakMap();
export function createWorldReader() {
  const cache = worldReads;
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    let heard = [], showed = false;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = /World_Update|World_State|Inventory_Update|Current_Inventory|<Scene>/i.test(message.mes) ? parseWorldReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? worldReplyEntries(message, parsed, 0) : [], shows: visibleScene(parsed?.blocks.find(block => block.prose !== undefined)?.prose ?? message.mes) };
        cache.set(message, cached);
      }
      // The date, the time and the season the reply shows its reader come before its hidden update.
      const told = cached.shows && cached.entries.findLast(entry => entry.part === 'world'), counts = !!cached.shows && (!cached.shows.end || showed);
      showed = !!cached.shows;
      // One that forgot its update, or was cut off before the end of it, still shows them.
      if (counts && !told) replies.push({ ...(cached.shown ??= { key: worldReplyKey(message, 'shown'), part: 'world', ops: withVisibleScene([], cached.shows), dropped: 0, shown: true }), index, ...hiddenMark(message) });
      if (told && cached.counts !== counts) { cached.counts = counts; cached.ops ??= told.ops; told.ops = counts ? withVisibleScene(cached.ops, cached.shows) : cached.ops; }
      const world = cached.entries.find(entry => entry.part === 'world');
      for (const entry of cached.entries) replies.push({ ...entry, index, ...(entry === world && heard.length ? { heard } : {}), ...hiddenMark(message) });
      if (world) heard = []; else heard = [...heard.slice(-15), { at: index + 1, ...(cached.heard ??= heardReply(message)) }];
    }
    return replies;
  };
}

const isReply = message => isStoryReply(message) && typeof message.mes === 'string' && message.mes.length <= 100000;

// What the character's own status block last said for each listed line,
// newest reply first: [{ feeds, value, index, label, path, sig }]. A line the
// character leaves out of the block feeds nothing, so a stale value never
// comes back. Two lines also bring earlier readings (backfill: true), applied
// at their own message: who was present before (so someone the story then
// sends off screen is known), and the last exact time before a block that
// only says "Afternoon" (so the running clock is kept).
const CARD_LOOKBACK = 60;
const HAS_CLOCK = /\b\d{1,2}[:.]\d{2}\b/;
function backfillWanted(item, value) {
  if (!item.feeds || item.show === false) return 0;
  if (item.feeds === 'present') return 2;
  if ((item.feeds === 'time' || item.feeds === 'clock') && !HAS_CLOCK.test(value)) return 1;
  return 0;
}
const cardReads = new WeakMap();
export function createCardReader() {
  const cache = cardReads;
  return function read(chat, items, { skip = -1 } = {}) {
    const listed = normalizeCard(items);
    if (!Array.isArray(chat) || !listed.length) return [];
    const signature = listed.map(item => (item.path ? '→' : '') + item.label).join('\n');
    const wants = listed.map((item, order) => ({ item, order, found: [], more: 0, done: false }));
    for (let index = chat.length - 1, seen = 0; index >= 0 && seen < CARD_LOOKBACK && wants.some(want => !want.done); index--) {
      const message = chat[index];
      if (index === skip || !isReply(message)) continue;
      seen++;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.signature !== signature) {
        cached = { text: message.mes, signature, values: readStatusValues(message.mes, listed) };
        cache.set(message, cached);
      }
      for (const want of wants) {
        if (want.done) continue;
        const reading = cached.values.find(entry => entry.label === want.item.label && entry.path === (want.item.path === true));
        if (!reading) continue;
        if (!want.found.length) {
          want.found.push({ value: reading.value, index });
          want.more = backfillWanted(want.item, reading.value);
        } else {
          const ok = want.item.feeds === 'present' ? reading.value !== want.found.at(-1).value : HAS_CLOCK.test(reading.value);
          if (!ok) continue;
          want.found.push({ value: reading.value, index, backfill: true });
          want.more--;
        }
        if (want.more <= 0) want.done = true;
      }
    }
    // In the order the author listed the lines, so "Day" comes before "Date"; the newest reading first.
    const result = [];
    for (const { item, found } of wants) {
      for (const reading of found) {
        const base = { label: item.label, path: item.path === true, index: reading.index, sig: cardSignature({ label: item.label, path: item.path === true, value: reading.value }), ...(reading.backfill ? { backfill: true } : {}) };
        if (item.feeds && item.show !== false) result.push({ feeds: item.feeds, value: cardValue(item, reading.value), ...base });
        else if (!reading.backfill) result.push({ feeds: '', value: reading.value, ...base });
      }
    }
    return result;
  };
}
// The newest status block in the last few replies, for the author to list.
export function findCardStatus(chat, { lookback = 5 } = {}) {
  if (!Array.isArray(chat)) return null;
  for (let index = chat.length - 1, seen = 0; index >= 0 && seen < lookback; index--) {
    if (!isReply(chat[index])) continue;
    seen++;
    const found = findStatusBlock(chat[index].mes);
    if (found) return { index, ...found };
  }
  return null;
}
// Message times. A Continue gives a reply a new time, as if it were written
// then, which would wind the story clock back: a reply that only grew (same
// swipe, its earlier text still at the start) keeps the time it was first
// seen with. A swipe or a rewrite takes its new time.
const firstSeen = new WeakMap();
export function stableStamp(message) {
  const text = typeof message?.mes === 'string' ? message.mes : '', known = firstSeen.get(message);
  // Nothing about it changed, as for nearly every message of a long chat.
  if (known && known.sent === message.send_date && known.swipe === message.swipe_id && known.text === text) return known.stamp;
  const stamp = messageStamp(message);
  if (!message || typeof message !== 'object' || !Number.isFinite(stamp)) return stamp;
  if (known && known.swipe === message.swipe_id && known.stamp <= stamp && text.startsWith(known.text)) return known.stamp;
  firstSeen.set(message, { swipe: message.swipe_id, text, stamp, sent: message.send_date });
  return stamp;
}
export const messageStamps = (chat, skip = -1) => Array.isArray(chat) ? chat.map((message, index) => index === skip ? NaN : stableStamp(message)) : [];

// The world a reply should see, with the story clock run on to `now`.
export function worldProjection(values, chat, { skip = -1, user = '', readWorld, readCard, now = Date.now() } = {}) {
  const v = values && typeof values === 'object' ? values : {};
  const latest = Array.isArray(chat) ? chat.length : 0;
  const card = readCard ? readCard(chat, v['world.card'], { skip }) : [];
  // The story clock moves only with the story: a reply, the character's status block or the author sets it.
  const running = { runs: false, savedStamp: v['world.savedStamp'], savedAt: v['world.savedAt'], stamps: messageStamps(chat, skip) };
  const replies = readWorld(chat, { skip }), { stored, from } = startingWorld(v, replies);
  const view = projectWorld(stored, trackedReplies(v, replies), { from, absorbed: v['world.absorbed'], playerNames: [user, ...personaNames(chat, user)], currencies: v['world.currencies'], tail: absorbedTail(v),
    latest, off: v['world.off'], card: card.filter(entry => entry.feeds), savedAt: Number.isSafeInteger(v['world.savedAt']) ? v['world.savedAt'] : -1,
    savedCard: Array.isArray(v['world.savedCard']) ? v['world.savedCard'] : null, running });
  const clock = storyClock(view, { ...running, now });
  // The calendar and clock as the story last set them, before the clock runs on.
  view.told = { date: view.scene.date, clock: view.scene.clock };
  view.scene = { ...view.scene, date: clock.date, clock: clock.clock };
  view.clock = clock;
  return view;
}

// The scene and the people after any message, read once for everyone who asks (native-world-history.js).
export const worldPast = createWorldHistory({ readWorld: createWorldReader(), readCard: createCardReader(), stampOf: stableStamp });

// Which parts a chat tracks: the World State and Inventory blocks in its stack.
// Each is tracked unless it is paused. A chat saved before the Inventory existed has
// it right after World State, as the workspace shows once it opens.
export function trackedParts(values) {
  if (!values || typeof values !== 'object') return { world: false, inventory: false };
  const order = Array.isArray(values['blockStack.order']) ? values['blockStack.order'] : [];
  const inventory = order.includes('inventory') || (!Object.hasOwn(values, 'inventory.items') && order.includes('world'));
  return { world: partTracked(values, 'world') && order.includes('world'), inventory: partTracked(values, 'inventory') && inventory };
}
// Whether the author saved the World State after the last story reply.
const savedLast = (values, chat, skip) => { const at = values['world.savedAt'], last = Array.isArray(chat) ? chat.findLastIndex((message, index) => index !== skip && isStoryReply(message)) : -1; return Number.isSafeInteger(at) && at >= 0 && last < at; };
// The last reply the author took in, so a new version of it is not counted twice.
export const absorbedTail = values => ({ index: Number.isSafeInteger(values?.['world.tailIndex']) ? values['world.tailIndex'] : -1, keys: Array.isArray(values?.['world.tailKeys']) ? values['world.tailKeys'] : [] });

export function attachWorld({ getContext, currentScope, storage, isReleaseSelected, known = () => [] }) {
  const read = createWorldReader(), readCard = createCardReader();
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const tracking = scope => { const parts = trackedParts(values(scope)); return parts.world || parts.inventory; };
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  const others = () => { try { return known() ?? []; } catch { return []; } };
  // The world as this reply should see it. A swipe or regeneration replaces
  // the last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    const parts = trackedParts(v);
    if (!parts.world && !parts.inventory) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName();
    const view = worldProjection(v, chat, { skip, user, readWorld: read, readCard });
    return worldPrompt(view, { user, ...parts, off: v['world.off'], card: v['world.card'], cardTitle: v['world.cardTitle'], clockRunning: view.clock.running, clockRuns: false, byHand: savedLast(v, chat, skip), known: others(), body: systemOn(v, 'body'), quests: systemOn(v, 'quests') });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: tracking, write: promptFor });
  return {
    // Story changes in the active transcript, for the workspace to show.
    // Message times run the story clock; the status block lines are what the character's own block last said.
    read() {
      const chat = getContext().chat, v = values(currentScope()) || {};
      return { replies: read(chat), latest: Array.isArray(chat) ? chat.length : 0, user: userName(), aliases: personaNames(chat, userName()), stamps: messageStamps(chat).map(ms => Number.isFinite(ms) ? ms : 0),
        card: readCard(chat, v['world.card']), status: findCardStatus(chat) };
    },
    // The world as it stands now, for the World State pop-up.
    view() {
      const scope = currentScope(), v = values(scope);
      if (!scope || !v) return null;
      const parts = trackedParts(v), chat = getContext().chat, user = userName(), off = Array.isArray(v['world.off']) ? v['world.off'] : [];
      const view = worldProjection(v, chat, { user, readWorld: read, readCard });
      // What the latest story reply changed: the world without it, against the world with it.
      const last = latestReply(chat);
      const changes = last >= 0 ? worldChanges(worldProjection(v, chat, { skip: last, user, readWorld: read, readCard }), view, { at: last + 1, off, world: parts.world, inventory: parts.inventory }) : null;
      return { tracking: parts.world || parts.inventory, parts, off, currencies: Array.isArray(v['world.currencies']) ? v['world.currencies'] : [], user, view, changes };
    },
    // The world as the reply at `index` left it, for the bar under that reply: who was there, their
    // mood and what they thought of you. A saved World State holds later news than an earlier reply,
    // so for one of those the story is read again from its start.
    at(index) {
      const scope = currentScope(), v = values(scope), chat = getContext().chat;
      if (!scope || !v || !Array.isArray(chat)) return null;
      const parts = trackedParts(v), off = Array.isArray(v['world.off']) ? v['world.off'] : [], facts = { tracking: parts.world || parts.inventory, parts, off };
      if (!parts.world) return facts;
      const replies = read(chat), taken = new Set(Array.isArray(v['world.absorbed']) ? v['world.absorbed'] : []), undone = new Set(worldsBefore(v['world.before']).flatMap(level => level.keys));
      const saved = taken.size ? Math.max(-1, ...replies.filter(reply => taken.has(reply.key)).map(reply => reply.index)) : -1;
      // The save keeps the world without its last replies too, which is the one right before each.
      const kept = replies.every(reply => reply.index <= index || reply.index > saved || undone.has(reply.key));
      const start = kept ? v : { ...v, ...worldValues(storedWorld({})), 'world.absorbed': [], 'world.before': null, 'world.tailIndex': -1, 'world.tailKeys': [], 'world.savedAt': -1, 'world.savedCard': null };
      const view = worldPast(start, chat, { user: userName() }).view(index);
      // Nobody told of from the start: the people are the author's own, and where they were is not known.
      return kept || view.cast.length ? { ...facts, view } : { ...facts, off: [...off, 'cast'], view };
    },
    // The place of the first reply that names somebody, 0 when somebody is saved, Infinity for nobody.
    met() {
      const v = values(currentScope());
      if (!trackedParts(v).world || (Array.isArray(v['world.off']) && v['world.off'].includes('cast'))) return Infinity;
      if (storedWorld(v).cast.length || normalizeCard(v['world.card']).some(item => item.feeds === 'present' && item.show !== false)) return 0;
      const chat = getContext().chat, own = [userName(), ...personaNames(chat, userName())];
      return read(chat).find(reply => reply.part === 'world' && reply.ops.some(op => op.op === 'set' && op.who && !isPlayerName(op.who, own)))?.index ?? Infinity;
    },
    refresh: slot.refresh,
    dispose: slot.dispose,
  };
}
