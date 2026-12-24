// World State and Inventory tracking for story replies. While the author
// keeps tracking on for a chat, and the World State or Inventory block is in
// the block stack, each story reply receives the current scene and the
// player's belongings, and reports changes in a hidden <World_Update> and
// <Inventory_Update> block. Nothing is written back here: the workspace reads
// the active transcript, so swipes, edits and deleted replies count as shown.
import { cardSignature, cardValue, normalizeCard, parseWorldReply, partTracked, projectWorld, startingWorld, trackedReplies, worldPrompt, worldReplyEntries } from './ui/world-model.js';
import { findStatusBlock, readStatusValues } from './ui/card-status.js';
import { messageStamp, storyClock } from './ui/world-clock.js';
import { latestReply, worldChanges } from './ui/world-changes.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';
import { personaNames } from './native-family.js';

const SLOT = 'radiance-within:world-state';
const STORY_TYPES = ['normal', 'swipe', 'regenerate', 'continue'];

// Every reply version that carries a world or inventory update, oldest first.
// Parses are cached by message object and text, so re-reading a long chat is cheap.
export function createWorldReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = /World_Update|World_State|Inventory_Update/i.test(message.mes) ? parseWorldReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? worldReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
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
export function createCardReader() {
  const cache = new WeakMap();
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
  const stamp = messageStamp(message);
  if (!message || typeof message !== 'object' || !Number.isFinite(stamp)) return stamp;
  const text = typeof message.mes === 'string' ? message.mes : '';
  const known = firstSeen.get(message);
  if (known && known.swipe === message.swipe_id && known.stamp <= stamp && text.startsWith(known.text)) return known.stamp;
  firstSeen.set(message, { swipe: message.swipe_id, text, stamp });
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

// Which parts a chat tracks: the World State and Inventory blocks in its stack.
// Each is tracked unless it is paused. A chat saved before the Inventory existed has
// it right after World State, as the workspace shows once it opens.
export function trackedParts(values) {
  if (!values || typeof values !== 'object') return { world: false, inventory: false };
  const order = Array.isArray(values['blockStack.order']) ? values['blockStack.order'] : [];
  const inventory = order.includes('inventory') || (!Object.hasOwn(values, 'inventory.items') && order.includes('world'));
  return { world: partTracked(values, 'world') && order.includes('world'), inventory: partTracked(values, 'inventory') && inventory };
}
// The last reply the author took in, so a new version of it is not counted twice.
export const absorbedTail = values => ({ index: Number.isSafeInteger(values?.['world.tailIndex']) ? values['world.tailIndex'] : -1, keys: Array.isArray(values?.['world.tailKeys']) ? values['world.tailKeys'] : [] });

export function attachWorld({ getContext, currentScope, storage, isReleaseSelected, known = () => [] }) {
  const { eventSource, eventTypes, event_types } = getContext();
  const types = eventTypes ?? event_types;
  const listeners = [];
  const read = createWorldReader(), readCard = createCardReader();
  let epoch = 0, slot = false, owner = null, disposed = false;
  const on = (key, fn) => { if (types?.[key]) { listeners.push([types[key], fn]); eventSource.on(types[key], fn); } };
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const tracking = scope => { const parts = trackedParts(values(scope)); return parts.world || parts.inventory; };
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  function clear() {
    epoch++;
    owner = null;
    if (slot) { slot = false; getContext().setExtensionPrompt(SLOT, '', -1, 0, false, 0); }
  }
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
    return worldPrompt(view, { user, ...parts, off: v['world.off'], card: v['world.card'], cardTitle: v['world.cardTitle'], clockRunning: view.clock.running, clockRuns: false, known: others() });
  }
  async function start(type, options, dryRun) {
    if (dryRun !== false) return;
    clear();
    const kind = type || 'normal';
    if (!STORY_TYPES.includes(kind) || options?.automatic_trigger || options?.quiet_prompt || options?.quietToLoud || options?.signal?.aborted) return;
    const scope = currentScope(), chat = getContext().chat, version = epoch;
    const current = () => !disposed && version === epoch && getContext().chat === chat && tracking(scope) && !options?.signal?.aborted;
    if (!current()) return;
    try {
      if (await isReleaseSelected() !== true || !current()) return;
      const prompt = promptFor(scope, kind);
      if (!prompt || !current()) return;
      owner = scope; slot = true;
      // ST 1.19 IN_CHAT, depth zero, system role. Excluded from World Info scanning.
      getContext().setExtensionPrompt(SLOT, prompt, 1, 0, false, 0, async () => current() && await isReleaseSelected() === true && current());
    } catch { if (version === epoch) clear(); }
  }
  on('GENERATION_STARTED', start);
  for (const type of ['CHAT_COMPLETION_SETTINGS_READY', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED']) on(type, clear);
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
    refresh() { if (slot && !tracking(owner)) clear(); },
    dispose() { disposed = true; clear(); for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn); },
  };
}
