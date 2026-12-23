// Body State for story replies. While Body State is switched on and its block is in
// the chat's block stack, each story reply receives the player's injuries and
// resources on record and may report a change in a hidden <Body_Update> block.
// Nothing is written back here: the workspace and the pop-up read the active
// transcript, so swipes, edits and deleted replies count as shown.
import { bodyHistory, bodyPrompt, bodyReplyEntries, parseBodyReply, projectBody, storedBody } from './ui/body-tracking.js';
import { inStack } from './ui/reply-panels.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';

const SLOT = 'radiance-within:body-state';
const STORY_TYPES = ['normal', 'swipe', 'regenerate', 'continue'];

// Every reply version that carries a Body State update, oldest first.
export function createBodyReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = /Body_Update/i.test(message.mes) ? parseBodyReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? bodyReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}

// Body State is on for a chat while it is switched on and in the block stack. A hidden block has no tab, but the story still keeps it.
export const bodyOn = values => !!values && typeof values === 'object' && values['bodyState.enabled'] !== false && inStack(values, 'body');
export const bodyTracking = values => bodyOn(values) && values['bodyState.tracking'] !== false;
export const absorbedTail = values => ({ index: Number.isSafeInteger(values?.['bodyState.tailIndex']) ? values['bodyState.tailIndex'] : -1, keys: Array.isArray(values?.['bodyState.tailKeys']) ? values['bodyState.tailKeys'] : [] });
export const bodyProjection = (values, replies) => projectBody(storedBody(values), replies, { absorbed: values?.['bodyState.absorbed'], tail: absorbedTail(values) });

export function attachBody({ getContext, currentScope, storage, isReleaseSelected }) {
  const { eventSource, eventTypes, event_types } = getContext();
  const types = eventTypes ?? event_types;
  const listeners = [];
  const read = createBodyReader();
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
  // The body as this reply should see it. A swipe or regeneration replaces the
  // last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    if (!bodyOn(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const view = bodyProjection(v, bodyTracking(v) ? read(chat, { skip }) : []);
    return bodyPrompt(view, { user: userName(), tracking: bodyTracking(v) });
  }
  async function start(type, options, dryRun) {
    if (dryRun !== false) return;
    clear();
    const kind = type || 'normal';
    if (!STORY_TYPES.includes(kind) || options?.automatic_trigger || options?.quiet_prompt || options?.quietToLoud || options?.signal?.aborted) return;
    const scope = currentScope(), chat = getContext().chat, version = epoch;
    const current = () => !disposed && version === epoch && getContext().chat === chat && bodyOn(values(scope)) && !options?.signal?.aborted;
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
    // Body State updates in the active transcript, for the workspace to show.
    read() { const chat = getContext().chat; return { replies: read(chat), latest: Array.isArray(chat) ? chat.length : 0, user: userName() }; },
    // The body as the pop-up shows it: the stored values with the story's reports
    // applied, and the injury history the replies reported.
    view() {
      const scope = currentScope(), v = values(scope);
      if (!v) return null;
      const past = read(getContext().chat), replies = bodyTracking(v) ? past : [];
      const body = bodyProjection(v, replies);
      return { 'bodyState.enabled': v['bodyState.enabled'] !== false, 'bodyState.regions': body.regions, 'bodyState.organs': body.organs, 'bodyState.trackers': body.trackers, 'bodyState.armor': body.armor, lastUpdate: body.lastUpdate, bodyHistory: bodyHistory(past, { stored: storedBody(v), absorbed: v['bodyState.absorbed'], tail: absorbedTail(v) }), bodyTracking: bodyTracking(v) };
    },
    dispose() { disposed = true; clear(); for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn); },
  };
}
