// Rivals for story replies. While Rivals is switched on for the chat, each
// story reply receives the accepted rivals as they stand now: what drives them,
// what happened last, who became an ally, went missing or died. A reply may
// report what happened with one of them, or someone who has set out to become a
// rival, in a hidden <Rivals_Update> block. A newcomer waits for your decision
// on the Rivals page. Nothing is written back here: the workspace reads the
// active transcript, so swipes, edits and deleted replies count as shown.
import { parseRivalsReply, rivalsOf, rivalsOn, rivalsPrompt, rivalsReplyEntries, rivalsTracking, rivalsView } from './ui/rivals-tracking.js';
import { rivalNameWords } from './ui/rival-model.js';
import { bondsTracked } from './ui/bonds-model.js';
import { withFamily } from './native-family.js';
import { questsTracked } from './ui/quest-tracking.js';
import { fameTracking } from './native-reputation.js';
import { createStoryTime } from './native-story-time.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';

const SLOT = 'radiance-within:rivals';
const STORY_TYPES = ['normal', 'swipe', 'regenerate', 'continue'];
const RECENT = 6;
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

// Every reply version that carries a Rivals update, oldest first.
export function createRivalsReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000 || !/Rivals_Update/i.test(message.mes)) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = parseRivalsReply(message.mes);
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? rivalsReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}
// The rivals the last few messages name.
export function nearRivals(chat, names, skip = -1) {
  if (!Array.isArray(chat) || !names.length) return [];
  const words = new Set(chat.filter((message, index) => index !== skip && typeof message?.mes === 'string').slice(-RECENT).flatMap(message => rivalNameWords(message.mes.replace(/<!--[\s\S]*?-->/g, ' '))));
  // Japanese and Chinese run words together.
  const joined = [...words].filter(word => UNSPACED.test(word)).join(' ');
  return names.filter(name => rivalNameWords(name).some(word => words.has(word) || (UNSPACED.test(word) && joined.includes(word))));
}

export function attachRivals({ getContext, currentScope, storage, isReleaseSelected }) {
  const { eventSource, eventTypes, event_types } = getContext();
  const types = eventTypes ?? event_types;
  const listeners = [];
  const read = createRivalsReader(), storyTime = createStoryTime();
  let epoch = 0, slot = false, owner = null, disposed = false;
  const on = (key, fn) => { if (types?.[key]) { listeners.push([types[key], fn]); eventSource.on(types[key], fn); } };
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const enabled = scope => rivalsOn(values(scope));
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  function clear() {
    epoch++;
    owner = null;
    if (slot) { slot = false; getContext().setExtensionPrompt(SLOT, '', -1, 0, false, 0); }
  }
  // The rivals as this reply should see them. A swipe or regeneration replaces
  // the last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const saved = values(scope);
    if (!rivalsOn(saved)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    // A partner the story married you to is no rival either.
    const user = userName(), v = withFamily(saved, chat, { skip, user }), time = storyTime(v, chat, skip, user);
    const view = rivalsView(v, rivalsOf(v, read(chat, { skip }), { user, timeAt: time.timeAt, placeAt: time.placeAt }));
    return rivalsPrompt(view, { user, tracking: rivalsTracking(v), bonds: bondsTracked(v), fame: fameTracking(v), quests: questsTracked(v), near: nearRivals(chat, view.established.map(rival => rival.profile.name), skip) });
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
    // Rivals updates in the active transcript, for the workspace to show, with
    // the story time and place at each reply that reported something.
    read() {
      const chat = getContext().chat, replies = read(chat), v = withFamily(values(currentScope()), chat, { user: userName() }), times = {}, places = {};
      const names = rivalsView(v ?? {}, rivalsOf(v, replies, { user: userName() })).established.map(rival => rival.profile.name);
      if (replies.length) {
        const time = storyTime(v, chat, -1, userName());
        for (const { index } of replies) if (!(index in times)) {
          times[index] = time.timeAt(index); places[index] = time.placeAt(index);
          // Someone who stayed behind when the scene moved on was last seen where it began.
          for (const name of names) { const place = time.placeAt(index, name); if (place !== places[index]) places[`${index}|${name}`] = place; }
        }
      }
      return { replies, latest: Array.isArray(chat) ? chat.length : 0, user: userName(), times, places, near: nearRivals(chat, names) };
    },
    refresh() { if (slot && !enabled(owner)) clear(); },
    dispose() { disposed = true; clear(); for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn); },
  };
}
