// Abilities for story replies. While Abilities is switched on for the chat,
// each story reply receives the player's abilities (what each does, its cost,
// pros, cons, drawbacks and limits, and who in the story knows about it) and
// may report a use, a reveal, a new ability, a change or a loss in a hidden
// <Abilities_Update> block. Until it was done once, a reply is asked for
// everything the player already has. Nothing is written back here: the workspace reads
// the active transcript, so swipes, edits and deleted replies count as shown.
import { abilitiesPrompt, abilitiesReplyEntries, parseAbilitiesReply, projectAbilities } from './ui/abilities-model.js';
import { latestReply } from './ui/world-changes.js';
import { bodyTracking } from './native-body.js';
import { storyTime } from './native-story-time.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';
import { hasNamed } from './ui/story-names.js';
import { attachStorySlot } from './native-story-slot.js';
import { sinceLast } from './ui/last-reply.js';

const SLOT = 'radiance-within:abilities';

// Every reply version that carries an Abilities update, oldest first.
export function createAbilitiesReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = /Abilities_Update|Player_Abilities/i.test(message.mes) || hasNamed(message.mes) ? parseAbilitiesReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? abilitiesReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}

// Whether a chat uses Abilities at all, and whether the story may update them.
export const abilitiesOn = values => !!values && typeof values === 'object' && values['abilities.enabled'] !== false;
export const abilitiesTracking = values => abilitiesOn(values) && values['abilities.tracking'] !== false;
export const absorbedTail = values => ({ index: Number.isSafeInteger(values?.['abilities.tailIndex']) ? values['abilities.tailIndex'] : -1, keys: Array.isArray(values?.['abilities.tailKeys']) ? values['abilities.tailKeys'] : [] });

export function attachAbilities({ getContext, currentScope, storage, isReleaseSelected }) {
  const read = createAbilitiesReader();
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const enabled = scope => abilitiesOn(values(scope));
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  // The stored abilities with the replies' reports on top.
  const abilitiesOf = (values, chat, skip, user) => {
    const told = abilitiesTracking(values) ? read(chat, { skip }) : null, v = sinceLast(values, 'abilities', told);
    return projectAbilities(v['abilities.items'] ?? [], told ?? [], {
    absorbed: v['abilities.absorbed'], playerNames: [user], tail: absorbedTail(v), filled: typeof v['abilities.filled'] === 'boolean' ? v['abilities.filled'] : null, timeAt: index => storyTime(v, chat, skip, user).timeAt(index), presentAt: index => storyTime(v, chat, skip, user).castAt(index) });
  };
  // The abilities as this reply should see them. A swipe or regeneration
  // replaces the last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    if (!abilitiesOn(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName();
    return abilitiesPrompt(abilitiesOf(v, chat, skip, user), { user, tracking: abilitiesTracking(v), body: bodyTracking(v), latest: skip < 0 ? last + 1 : last });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: enabled, write: promptFor });
  return {
    // Abilities updates in the active transcript, for the workspace to show.
    // `times` holds the story time at each reply that used one, `present` who was there where a
    // reply says that everyone there saw it.
    read() {
      const chat = getContext().chat, replies = read(chat), v = values(currentScope()), times = {}, present = {};
      if (abilitiesOn(v)) for (const reply of replies) {
        if (!(reply.index in times) && reply.ops.some(op => op.op === 'used')) times[reply.index] = storyTime(v, chat, -1, userName()).timeAt(reply.index);
        if (!(reply.index in present) && reply.ops.some(op => op.there)) present[reply.index] = storyTime(v, chat, -1, userName()).castAt(reply.index);
      }
      return { replies, latest: Array.isArray(chat) ? chat.length : 0, user: userName(), times, present };
    },
    // The abilities as the story left them, for the World State pop-up; latest is the last story reply's number.
    view() {
      const v = values(currentScope()), chat = getContext().chat;
      if (!abilitiesOn(v) || !Array.isArray(chat)) return null;
      const last = latestReply(chat);
      return { view: abilitiesOf(v, chat, -1, userName()), tracking: abilitiesTracking(v), latest: Number.isSafeInteger(last) && last >= 0 ? last + 1 : null, user: userName() };
    },
    refresh: slot.refresh,
    dispose: slot.dispose,
  };
}
