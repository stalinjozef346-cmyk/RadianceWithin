// Notebook tracking for story replies. While the author turns tracking on for
// a chat, each story reply receives the live truths in the original
// <Author_Notebook> form, and the reply reports changes in a hidden
// <Notebook_Update> block; while no truth is live, it is asked to open the
// notebook. Nothing is written back here: the workspace reads the active
// transcript, so swipes, edits and deleted replies count as shown.
import { notebookOf, notebookOn, notebookPrompt, notebookReplyEntries, parseNotebookReply } from './ui/notebook-model.js';
import { seedsPlanting } from './native-seeds.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';
import { hasNamed } from './ui/story-names.js';
import { attachStorySlot } from './native-story-slot.js';
import { storyTime } from './native-story-time.js';

const SLOT = 'radiance-within:author-notebook';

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
        const parsed = /Notebook/i.test(message.mes) || hasNamed(message.mes) ? parseNotebookReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? notebookReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}

export function attachNotebook({ getContext, currentScope, storage, isReleaseSelected }) {
  const read = createNotebookReader();
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  // On unless paused, as the workspace shows it.
  const tracking = scope => notebookOn(values(scope));
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  // The notebook as this reply should see it. A swipe or regeneration replaces
  // the last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    if (!notebookOn(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName(), view = notebookOf(v, read(chat, { skip }), { user, presentAt: index => storyTime(v, chat, skip, user).castAt(index) });
    return notebookPrompt(view.truths, { cap: v['notebook.maxTruths'], nextId: view.nextId, user, latest: last + 1, seeds: seedsPlanting(v) });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: tracking, write: promptFor });
  return {
    // Story changes in the active transcript, for the workspace to show. `present` holds who was
    // there where a reply says that everyone there found out.
    read() {
      const chat = getContext().chat, replies = read(chat), v = values(currentScope()), present = {};
      if (notebookOn(v)) for (const reply of replies) if (!(reply.index in present) && reply.ops.some(op => op.there)) present[reply.index] = storyTime(v, chat, -1, userName()).castAt(reply.index);
      return { replies, latest: Array.isArray(chat) ? chat.length : 0, user: userName(), present };
    },
    refresh: slot.refresh,
    dispose: slot.dispose,
  };
}
