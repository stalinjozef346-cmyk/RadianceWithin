// Planted Seeds for story replies. While Planted Seeds is switched on for the
// chat, each story reply receives the seeds in play (events already set in
// motion, with when they come, what can change them and whether the player
// knows of them) and the rules that keep them off screen. A reply may plant a
// seed, report that the player learned of one inside the story, or end one, in
// a hidden <Seeds_Update> block. Nothing is written back here: the workspace
// reads the active transcript, so swipes, edits and deleted replies count as shown.
import { parseSeedsReply, projectSeeds, seedsPrompt, seedsReplyEntries } from './ui/seeds-model.js';
import { createStoryTime } from './native-story-time.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';

const SLOT = 'radiance-within:seeds';
const STORY_TYPES = ['normal', 'swipe', 'regenerate', 'continue'];

// Every reply version that carries a Planted Seeds update, oldest first.
export function createSeedsReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = /Seeds_Update/i.test(message.mes) ? parseSeedsReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? seedsReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}

// Whether a chat uses Planted Seeds at all, and whether the story may plant new ones.
export const seedsOn = values => !!values && typeof values === 'object' && values['seeds.enabled'] !== false;
export const seedsPlanting = values => seedsOn(values) && values['seeds.planting'] !== false;
export const absorbedTail = values => ({ index: Number.isSafeInteger(values?.['seeds.tailIndex']) ? values['seeds.tailIndex'] : -1, keys: Array.isArray(values?.['seeds.tailKeys']) ? values['seeds.tailKeys'] : [] });
// While planting is paused, only replies already there then may still plant.
export const seedsPauseKeys = values => Array.isArray(values?.['seeds.pauseKeys']) ? values['seeds.pauseKeys'] : [];
export const seedsFloor = values => Number.isSafeInteger(values?.['seeds.floor']) && values['seeds.floor'] > 0 ? values['seeds.floor'] : 1;
export const seedsNext = values => Number.isSafeInteger(values?.['seeds.next']) && values['seeds.next'] > 0 ? values['seeds.next'] : 1;

export function attachSeeds({ getContext, currentScope, storage, isReleaseSelected }) {
  const { eventSource, eventTypes, event_types } = getContext();
  const types = eventTypes ?? event_types;
  const listeners = [];
  const read = createSeedsReader(), storyTime = createStoryTime();
  let epoch = 0, slot = false, owner = null, disposed = false;
  const on = (key, fn) => { if (types?.[key]) { listeners.push([types[key], fn]); eventSource.on(types[key], fn); } };
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const enabled = scope => seedsOn(values(scope));
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  function clear() {
    epoch++;
    owner = null;
    if (slot) { slot = false; getContext().setExtensionPrompt(SLOT, '', -1, 0, false, 0); }
  }
  // The seeds as this reply should see them. A swipe or regeneration replaces
  // the last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    if (!seedsOn(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName();
    const time = storyTime(v, chat, skip, user);
    const view = projectSeeds(v['seeds.items'] ?? [], read(chat, { skip }), { absorbed: v['seeds.absorbed'], tail: absorbedTail(v), next: seedsNext(v), floor: seedsFloor(v), planting: seedsPlanting(v), pauseKeys: seedsPauseKeys(v), timeAt: time.timeAt, swiping: skip });
    const latest = Array.isArray(chat) ? (skip >= 0 ? skip : chat.length) : null;
    return seedsPrompt(view, { user, now: time.now, latest, planting: seedsPlanting(v) });
  }
  async function start(type, options, dryRun) {
    if (dryRun !== false) return;
    clear();
    const kind = type || 'normal';
    if (!STORY_TYPES.includes(kind) || options?.automatic_trigger || options?.quiet_prompt || options?.quietToLoud || options?.signal?.aborted) return;
    const scope = currentScope(), chat = getContext().chat, version = epoch;
    const current = () => !disposed && version === epoch && getContext().chat === chat && enabled(scope) && !options?.signal?.aborted;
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
    // Planted Seeds updates in the active transcript, for the workspace to keep.
    // `times` holds the story time at each reply that changed a seed.
    read() {
      const chat = getContext().chat, replies = read(chat), v = values(currentScope()), times = {};
      if (seedsOn(v)) {
        const timeAt = storyTime(v, chat, -1, userName()).timeAt;
        for (const reply of replies) if (Number.isSafeInteger(reply?.index) && !(reply.index in times)) times[reply.index] = timeAt(reply.index);
      }
      return { replies, latest: Array.isArray(chat) ? chat.length : 0, user: userName(), times };
    },
    refresh() { if (slot && !enabled(owner)) clear(); },
    dispose() { disposed = true; clear(); for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn); },
  };
}
