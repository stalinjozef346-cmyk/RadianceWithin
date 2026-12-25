// The Family Tree for story replies. While it is switched on for the chat, each
// story reply receives the family as it stands: who is who to the player, and
// the details of people and pets made up in this story. A reply may report a
// relative, a birth, a birthday, a parting or a death in a hidden
// <Family_Update> block. Nothing is written back here: the workspace reads the
// active transcript, so swipes, edits and deleted replies count as shown.
import { familyOn, familyPrompt, familyReplyEntries, familySince, familyTracking, parseFamilyReply, projectFamily } from './ui/family-tracking.js';
import { nearRivals } from './native-rivals.js';
import { storyTime } from './native-story-time.js';
import { hasNamed } from './ui/story-names.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';
import { attachStorySlot } from './native-story-slot.js';

const SLOT = 'radiance-within:family';

// Every reply version that carries a Family update, oldest first.
const familyReads = new WeakMap();
export function createFamilyReader() {
  const cache = familyReads;
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000 || (!/Family_Update|Current_Family/i.test(message.mes) && !hasNamed(message.mes))) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = parseFamilyReply(message.mes);
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? familyReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}
// Names the persona had on earlier messages of this chat: ties written then still mean the player.
export function personaNames(chat, user = '') {
  const names = new Set();
  if (Array.isArray(chat)) for (let index = chat.length - 1; index >= 0 && names.size < 8; index--) {
    const message = chat[index];
    if (message?.is_user === true && typeof message.name === 'string' && message.name.trim() && message.name.trim() !== user) names.add(message.name.trim().slice(0, 80));
  }
  return [...names];
}
// The families of a chat's saved values with the replies' reports on top.
export const familyOf = (values, replies, { user = '', aliases = [], timeAt = null } = {}) => { const v = familySince(values, replies); return projectFamily(v?.['familyTree.bots'], v?.['familyTree.activeBotId'], familyTracking(v) ? replies : [], { absorbed: v?.['familyTree.absorbed'], user, aliases, timeAt }); };
// The same values with those families in place, for what has to know who is the player's partner.
const readForOthers = createFamilyReader();
export function withFamily(values, chat, { skip = -1, user = '' } = {}) {
  if (!familyTracking(values)) return values;
  const replies = readForOthers(chat, { skip });
  return replies.length || values['familyTree.before'] ? { ...values, 'familyTree.bots': familyOf(values, replies, { user, aliases: personaNames(chat, user) }).bots } : values;
}

export function attachFamily({ getContext, currentScope, storage, isReleaseSelected }) {
  const read = createFamilyReader();
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const enabled = scope => familyOn(values(scope));
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  // The family as this reply should see it. A swipe or regeneration replaces
  // the last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    if (!familyOn(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName(), replies = read(chat, { skip }), time = replies.length ? storyTime(v, chat, skip, user) : null;
    const view = familyOf(v, replies, { user, aliases: personaNames(chat, user), timeAt: time?.timeAt });
    const names = view.active?.members.filter(member => member.kind !== 'user').map(member => member.name) ?? [];
    return familyPrompt(view, { user, tracking: familyTracking(v), near: nearRivals(chat, names, skip) });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: enabled, write: promptFor });
  return {
    // Family updates in the active transcript, for the workspace to show, with
    // the story time at each reply that reported something.
    read() {
      const chat = getContext().chat, replies = read(chat), times = {};
      if (replies.length) {
        const time = storyTime(values(currentScope()), chat, -1, userName());
        for (const { index } of replies) if (!(index in times)) times[index] = time.timeAt(index);
      }
      return { replies, latest: Array.isArray(chat) ? chat.length : 0, user: userName(), aliases: personaNames(chat, userName()), times };
    },
    refresh: slot.refresh,
    dispose: slot.dispose,
  };
}
