// Bonds tracking for story replies. While the Bonds block is in the chat's
// block stack, it has fields, and it is switched on, each story reply
// receives how every tracked character feels about the player, with their
// recent changes and the pacing rules, and reports changes in a hidden
// <Bonds_Update> block. How much of a change counts is decided by
// ui/bonds-model.js, not by the story. Nothing is written back here: the
// workspace reads the active transcript, so swipes, edits and deleted replies
// count as shown.
import { bondsHistory, bondsPrompt, bondsReplyEntries, bondsTracked, parseBondsReply, projectBonds, storedBonds } from './ui/bonds-model.js';
export { bondsTracked };
import { hiddenMark, isStoryReply, isWrittenReply } from './ui/reply-blocks.js';
import { trackedParts as worldParts, worldPast } from './native-world.js';
import { hasNamed } from './ui/story-names.js';
import { keepsCast } from './ui/world-model.js';
import { attachStorySlot } from './native-story-slot.js';
import { sinceLast } from './ui/last-reply.js';

const SLOT = 'radiance-within:bonds';

// Every reply version that carries a Bonds update, oldest first.
const bondsReads = new WeakMap();
export function createBondsReader() {
  const cache = bondsReads;
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = /Bonds_Update|Current_Bonds/i.test(message.mes) || hasNamed(message.mes) ? parseBondsReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? bondsReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}

// The place of the newest reply, whose bar shows the bonds as they stand now.
const lastReply = chat => Array.isArray(chat) ? chat.findLastIndex(isWrittenReply) : -1;

export const absorbedTail = values => ({ index: Number.isSafeInteger(values?.['bonds.tailIndex']) ? values['bonds.tailIndex'] : -1, keys: Array.isArray(values?.['bonds.tailKeys']) ? values['bonds.tailKeys'] : [] });

// askers(last): who gave a quest that is open after a message of the chat (native-quests.js).
export function attachBonds({ getContext, currentScope, storage, isReleaseSelected, askers = () => [] }) {
  const read = createBondsReader();
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const tracking = scope => bondsTracked(values(scope));
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  // Who is in the scene, from the World State; nobody while that is off.
  function presentNames(v, chat, skip, user) {
    if (!worldParts(v).world || !keepsCast(v)) return [];
    return worldPast(v, Array.isArray(chat) ? chat : [], { skip, user }).scene((chat?.length ?? 0) - 1).cast.filter(person => person.present).map(person => person.name);
  }
  // Bonds as this reply should see them. A swipe or regeneration replaces the
  // last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    let v = values(scope);
    if (!bondsTracked(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName(), told = read(chat, { skip });
    v = sinceLast(v, 'bonds', told);
    const view = projectBonds(storedBonds(v), told, { fields: v['blockFields.bonds'], absorbed: v['bonds.absorbed'], playerNames: [user], tail: absorbedTail(v) });
    return bondsPrompt(view, { user, present: presentNames(v, chat, skip, user), naming: !worldParts(v).world || !keepsCast(v),
      at: lastReply(skip < 0 ? chat : chat.slice(0, skip)) + 1, askers: () => askers(skip < 0 ? Infinity : skip - 1) });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: tracking, write: promptFor });
  return {
    // Bonds changes in the active transcript, for the workspace to show.
    read() { const chat = getContext().chat; return { replies: read(chat), latest: Array.isArray(chat) ? chat.length : 0, reply: lastReply(chat) + 1, user: userName() }; },
    // Bonds as each reply left them, for the bar under the replies; null while there are none to show.
    history() {
      let v = values(currentScope());
      if (!bondsTracked(v)) return null;
      const chat = getContext().chat, told = read(chat);
      v = sinceLast(v, 'bonds', told);
      const { fields, at } = bondsHistory(storedBonds(v), told, { fields: v['blockFields.bonds'], absorbed: v['bonds.absorbed'], playerNames: [userName()], tail: absorbedTail(v), last: lastReply(chat) });
      return { fields, at, askers };
    },
    // Everyone Bonds keeps, whoever changed last first.
    names() {
      const told = read(getContext().chat), v = sinceLast(values(currentScope()), 'bonds', told);
      if (!bondsTracked(v)) return [];
      const view = projectBonds(storedBonds(v), told, { fields: v['blockFields.bonds'], absorbed: v['bonds.absorbed'], playerNames: [userName()], tail: absorbedTail(v) });
      return [...view.people].sort((a, b) => (b.updatedAt || b.addedAt || 0) - (a.updatedAt || a.addedAt || 0)).map(person => person.name);
    },
    refresh: slot.refresh,
    dispose: slot.dispose,
  };
}
