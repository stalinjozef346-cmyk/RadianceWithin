// Fame & Infamy for story replies. While it is switched on for the chat, each
// story reply receives what groups of people have heard about the player, and
// may report a deed that got around, a rumor, a bounty, a public role, or how
// far something spread, in a hidden <Fame_Update> block. Until it was done once,
// a reply is asked for what people already know. Nothing is written back here:
// the workspace reads the active transcript, so swipes, edits and deleted
// replies count as shown.
import { famePrompt, fameReplyEntries, namesIn, parseFameReply, projectFame } from './ui/reputation-tracking.js';
import { bondsTracked } from './ui/bonds-model.js';
import { rivalNames } from './ui/rivals-tracking.js';
import { questsTracked } from './ui/quest-tracking.js';
import { abilitiesTracking } from './native-abilities.js';
import { createStoryTime } from './native-story-time.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';

const SLOT = 'radiance-within:reputation';
const STORY_TYPES = ['normal', 'swipe', 'regenerate', 'continue'];

// Every reply version that carries a Fame & Infamy update, oldest first, and
// the characters the replies report on by name.
export function createFameReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [], people = new Set();
    if (!Array.isArray(chat)) return { replies, people: [] };
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = /Fame_Update/i.test(message.mes) ? parseFameReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? fameReplyEntries(message, parsed, 0) : [], people: namesIn(message.mes) };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
      for (const name of cached.people) people.add(name);
    }
    return { replies, people: [...people] };
  };
}

// Whether a chat uses Fame & Infamy at all, and whether the story may update it.
export const fameOn = values => !!values && typeof values === 'object' && values['reputation.enabled'] !== false;
export const fameTracking = values => fameOn(values) && values['reputation.tracking'] !== false;
export const absorbedTail = values => ({ index: Number.isSafeInteger(values?.['reputation.tailIndex']) ? values['reputation.tailIndex'] : -1, keys: Array.isArray(values?.['reputation.tailKeys']) ? values['reputation.tailKeys'] : [] });
const list = value => Array.isArray(value) ? value : [];
const publicName = values => { const name = typeof values?.['reputation.subjectName'] === 'string' ? values['reputation.subjectName'].trim() : ''; return name && name !== '{user}' ? name.slice(0, 80) : ''; };

export function attachReputation({ getContext, currentScope, storage, isReleaseSelected }) {
  const { eventSource, eventTypes, event_types } = getContext();
  const types = eventTypes ?? event_types;
  const listeners = [];
  const read = createFameReader(), storyTime = createStoryTime();
  let epoch = 0, slot = false, owner = null, disposed = false;
  const on = (key, fn) => { if (types?.[key]) { listeners.push([types[key], fn]); eventSource.on(types[key], fn); } };
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const enabled = scope => fameOn(values(scope));
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  function clear() {
    epoch++;
    owner = null;
    if (slot) { slot = false; getContext().setExtensionPrompt(SLOT, '', -1, 0, false, 0); }
  }
  // Everyone the chat knows by name: a line about one of them is no group.
  const peopleOf = (v, found) => [...new Set([...list(v['world.cast']), ...list(v['bonds.people'])].map(person => person?.name).filter(name => typeof name === 'string').concat(rivalNames(v), found))];
  // The stored records with the replies' reports on top.
  function fameOf(v, chat, skip, user) {
    const found = read(chat, { skip });
    return projectFame({ audiences: v['reputation.audiences'], records: v['reputation.records'] }, fameTracking(v) ? found.replies : [], {
      absorbed: v['reputation.absorbed'], tail: absorbedTail(v), playerNames: [user, publicName(v)], people: peopleOf(v, found.people), currencies: list(v['world.currencies']),
      filled: typeof v['reputation.filled'] === 'boolean' ? v['reputation.filled'] : null, timeAt: index => storyTime(v, chat, skip, user).timeAt(index) });
  }
  // What people know as this reply should see it. A swipe or regeneration
  // replaces the last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    if (!fameOn(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName();
    return famePrompt(fameOf(v, chat, skip, user), { user, tracking: fameTracking(v), bonds: bondsTracked(v), quests: questsTracked(v), abilities: abilitiesTracking(v), alias: publicName(v), currencies: list(v['world.currencies']) });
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
    // Fame & Infamy updates in the active transcript, for the workspace to show.
    // `times` holds the story time at each reply that reported something.
    read() {
      const chat = getContext().chat, { replies, people } = read(chat), v = values(currentScope()), times = {};
      if (fameOn(v)) for (const reply of replies) if (!(reply.index in times)) times[reply.index] = storyTime(v, chat, -1, userName()).timeAt(reply.index);
      return { replies, people, latest: Array.isArray(chat) ? chat.length : 0, user: userName(), times };
    },
    refresh() { if (slot && !enabled(owner)) clear(); },
    dispose() { disposed = true; clear(); for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn); },
  };
}
