// Bonds tracking for story replies. While the Bonds block is in the chat's
// block stack, it has fields, and it is switched on, each story reply
// receives how every tracked character feels about the player, with their
// recent changes and the pacing rules, and reports changes in a hidden
// <Bonds_Update> block. How much of a change counts is decided by
// ui/bonds-model.js, not by the story. Nothing is written back here: the
// workspace reads the active transcript, so swipes, edits and deleted replies
// count as shown.
import { bondsPrompt, bondsReplyEntries, bondsTracked, parseBondsReply, projectBonds, storedBonds } from './ui/bonds-model.js';
export { bondsTracked };
import { projectWorld, storedWorld } from './ui/world-model.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';
import { absorbedTail as worldTail, createWorldReader, trackedParts as worldParts } from './native-world.js';
import { hasNamed } from './ui/story-names.js';
import { keepsCast } from './ui/world-model.js';
import { systemOn } from './ui/systems.js';

const SLOT = 'radiance-within:bonds';
const STORY_TYPES = ['normal', 'swipe', 'regenerate', 'continue'];

// Every reply version that carries a Bonds update, oldest first.
export function createBondsReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = /Bonds_Update/i.test(message.mes) || hasNamed(message.mes) ? parseBondsReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? bondsReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}

export const absorbedTail = values => ({ index: Number.isSafeInteger(values?.['bonds.tailIndex']) ? values['bonds.tailIndex'] : -1, keys: Array.isArray(values?.['bonds.tailKeys']) ? values['bonds.tailKeys'] : [] });

export function attachBonds({ getContext, currentScope, storage, isReleaseSelected }) {
  const { eventSource, eventTypes, event_types } = getContext();
  const types = eventTypes ?? event_types;
  const listeners = [];
  const read = createBondsReader(), readWorld = createWorldReader();
  let epoch = 0, slot = false, owner = null, disposed = false;
  const on = (key, fn) => { if (types?.[key]) { listeners.push([types[key], fn]); eventSource.on(types[key], fn); } };
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const tracking = scope => bondsTracked(values(scope));
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  function clear() {
    epoch++;
    owner = null;
    if (slot) { slot = false; getContext().setExtensionPrompt(SLOT, '', -1, 0, false, 0); }
  }
  // Who is in the scene, from the World State; nobody while that is off.
  function presentNames(v, chat, skip, user) {
    if (!worldParts(v).world) return [];
    const view = projectWorld(storedWorld(v), readWorld(chat, { skip }), { absorbed: v['world.absorbed'], playerNames: [user], currencies: v['world.currencies'], tail: worldTail(v) });
    return view.cast.filter(person => person.present).map(person => person.name);
  }
  // Bonds as this reply should see them. A swipe or regeneration replaces the
  // last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    if (!bondsTracked(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName();
    const view = projectBonds(storedBonds(v), read(chat, { skip }), { fields: v['blockFields.bonds'], absorbed: v['bonds.absorbed'], playerNames: [user], tail: absorbedTail(v) });
    return bondsPrompt(view, { user, present: presentNames(v, chat, skip, user), naming: !worldParts(v).world || !keepsCast(v) });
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
    // Bonds changes in the active transcript, for the workspace to show.
    read() { const chat = getContext().chat; return { replies: read(chat), latest: Array.isArray(chat) ? chat.length : 0, user: userName() }; },
    // Bonds as they stand now, for the World State pop-up.
    view() {
      const scope = currentScope(), v = values(scope);
      if (!scope || !v || !systemOn(v, 'bonds')) return null;
      const chat = getContext().chat, user = userName();
      return { tracking: bondsTracked(v), view: projectBonds(storedBonds(v), read(chat), { fields: v['blockFields.bonds'], absorbed: v['bonds.absorbed'], playerNames: [user], tail: absorbedTail(v) }) };
    },
    // Everyone Bonds keeps, whoever changed last first.
    names() {
      const v = values(currentScope());
      if (!bondsTracked(v)) return [];
      const view = projectBonds(storedBonds(v), read(getContext().chat), { fields: v['blockFields.bonds'], absorbed: v['bonds.absorbed'], playerNames: [userName()], tail: absorbedTail(v) });
      return [...view.people].sort((a, b) => (b.updatedAt || b.addedAt || 0) - (a.updatedAt || a.addedAt || 0)).map(person => person.name);
    },
    refresh() { if (slot && !tracking(owner)) clear(); },
    dispose() { disposed = true; clear(); for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn); },
  };
}
