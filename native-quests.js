// Quests & Tasks for story replies. While its block is in the chat's block stack
// and tracking is not paused, each story reply receives the player's open quests
// and may report what was offered, accepted, moved on, finished or given up in a
// hidden <Quests_Update> block. Nothing is written back here: the workspace and
// the pop-up read the active transcript, so swipes, edits and deleted replies
// count as shown.
import { bondsTracked } from './ui/bonds-model.js';
import { parseQuestsReply, projectQuests, questsPrompt, questsReplyEntries, questsTracked } from './ui/quest-tracking.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';
import { hasNamed } from './ui/story-names.js';

const SLOT = 'radiance-within:quests';
const STORY_TYPES = ['normal', 'swipe', 'regenerate', 'continue'];

// Every reply version that carries a quest update, oldest first.
export function createQuestsReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = /Quests_Update/i.test(message.mes) || hasNamed(message.mes) ? parseQuestsReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? questsReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}

export const absorbedTail = values => ({ index: Number.isSafeInteger(values?.['questState.tailIndex']) ? values['questState.tailIndex'] : -1, keys: Array.isArray(values?.['questState.tailKeys']) ? values['questState.tailKeys'] : [] });
export const questsOf = (values, replies, user = '') => projectQuests(values?.['questState.records'], replies, { absorbed: values?.['questState.absorbed'], tail: absorbedTail(values), playerNames: user ? [user] : [] });

export function attachQuests({ getContext, currentScope, storage, isReleaseSelected }) {
  const { eventSource, eventTypes, event_types } = getContext();
  const types = eventTypes ?? event_types;
  const listeners = [];
  const read = createQuestsReader();
  let epoch = 0, slot = false, disposed = false;
  const on = (key, fn) => { if (types?.[key]) { listeners.push([types[key], fn]); eventSource.on(types[key], fn); } };
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  function clear() {
    epoch++;
    if (slot) { slot = false; getContext().setExtensionPrompt(SLOT, '', -1, 0, false, 0); }
  }
  // The journal as this reply should see it. A swipe or regeneration replaces
  // the last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    if (!questsTracked(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName();
    return questsPrompt(questsOf(v, read(chat, { skip }), user), { user, bonds: bondsTracked(v) });
  }
  async function start(type, options, dryRun) {
    if (dryRun !== false) return;
    clear();
    const kind = type || 'normal';
    if (!STORY_TYPES.includes(kind) || options?.automatic_trigger || options?.quiet_prompt || options?.quietToLoud || options?.signal?.aborted) return;
    const scope = currentScope(), chat = getContext().chat, version = epoch;
    const current = () => !disposed && version === epoch && getContext().chat === chat && questsTracked(values(scope)) && !options?.signal?.aborted;
    if (!current()) return;
    try {
      if (await isReleaseSelected() !== true || !current()) return;
      const prompt = promptFor(scope, kind);
      if (!prompt || !current()) return;
      slot = true;
      // ST 1.19 IN_CHAT, depth zero, system role. Excluded from World Info scanning.
      getContext().setExtensionPrompt(SLOT, prompt, 1, 0, false, 0, async () => current() && await isReleaseSelected() === true && current());
    } catch { if (version === epoch) clear(); }
  }
  on('GENERATION_STARTED', start);
  for (const type of ['CHAT_COMPLETION_SETTINGS_READY', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED']) on(type, clear);
  return {
    // Quest updates in the active transcript, for the workspace to show.
    read() { const chat = getContext().chat; return { replies: read(chat), latest: Array.isArray(chat) ? chat.length : 0, user: userName() }; },
    // The journal as it stands now, for the World State pop-up.
    view() {
      const scope = currentScope(), v = values(scope);
      if (!v) return null;
      const tracking = v['questState.tracking'] !== false, view = questsOf(v, tracking ? read(getContext().chat) : [], userName());
      return { 'questState.records': view.records, questTracking: tracking, questUpdate: view.lastUpdate };
    },
    refresh() { if (slot && !questsTracked(values(currentScope()))) clear(); },
    dispose() { disposed = true; clear(); for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn); },
  };
}
