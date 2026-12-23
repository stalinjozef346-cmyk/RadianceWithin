// Notebook tracking for story replies. While the author turns tracking on for
// a chat, each story reply receives the live truths in the original
// <Author_Notebook> form, and the reply reports changes in a hidden
// <Notebook_Update> block; while no truth is live, it is asked to open the
// notebook. Nothing is written back here: the workspace reads the active
// transcript, so swipes, edits and deleted replies count as shown.
import { notebookOf, notebookOn, notebookPrompt, notebookReplyEntries, parseNotebookReply } from './ui/notebook-model.js';
import { seedsPlanting } from './native-seeds.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';

const SLOT = 'radiance-within:author-notebook';
const STORY_TYPES = ['normal', 'swipe', 'regenerate', 'continue'];

// Every reply version that carries a notebook update, oldest first. Parses
// are cached by message object and text, so re-reading a long chat is cheap.
export function createNotebookReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = /Notebook/i.test(message.mes) ? parseNotebookReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? notebookReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}

export function attachNotebook({ getContext, currentScope, storage, isReleaseSelected }) {
  const { eventSource, eventTypes, event_types } = getContext();
  const types = eventTypes ?? event_types;
  const listeners = [];
  const read = createNotebookReader();
  let epoch = 0, slot = false, owner = null, disposed = false;
  const on = (key, fn) => { if (types?.[key]) { listeners.push([types[key], fn]); eventSource.on(types[key], fn); } };
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  // On unless paused, as the workspace shows it.
  const tracking = scope => notebookOn(values(scope));
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  function clear() {
    epoch++;
    owner = null;
    if (slot) { slot = false; getContext().setExtensionPrompt(SLOT, '', -1, 0, false, 0); }
  }
  // The notebook as this reply should see it. A swipe or regeneration replaces
  // the last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    if (!notebookOn(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName(), view = notebookOf(v, read(chat, { skip }), { user });
    return notebookPrompt(view.truths, { cap: v['notebook.maxTruths'], nextId: view.nextId, user, latest: last + 1, seeds: seedsPlanting(v) });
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
    read() { const chat = getContext().chat; return { replies: read(chat), latest: Array.isArray(chat) ? chat.length : 0, user: userName() }; },
    refresh() { if (slot && !tracking(owner)) clear(); },
    dispose() { disposed = true; clear(); for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn); },
  };
}
