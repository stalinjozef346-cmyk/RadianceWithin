// Body State for story replies. While Body State is switched on and its block is in
// the chat's block stack, each story reply receives the player's injuries and
// resources on record and may report a change in a hidden <Body_Update> block.
// Nothing is written back here: the workspace and the pop-up read the active
// transcript, so swipes, edits and deleted replies count as shown.
import { applyBodyReply, bodyCopy, bodyHistory, bodyPrompt, bodyReplyEntries, bodyReplyKey, parseBodyReply, projectBody, storedBody } from './ui/body-tracking.js';
import { QUIET_MAX, bleedsOpen, replyMinute } from './ui/blood-loss.js';
import { bodyAlerts } from './ui/body-alerts.js';
import { inStack } from './ui/reply-panels.js';
import { hiddenMark, isStoryReply, isWrittenReply } from './ui/reply-blocks.js';
import { attachStorySlot } from './native-story-slot.js';
import { sinceLast } from './ui/last-reply.js';

const SLOT = 'radiance-within:body-state';

const DAY = 1440;
// Every reply version that carries a Body State update, oldest first, with the story minutes since the
// reply before it. While a wound the replies told of is open, so does a reply that says nothing of the
// body (onlyTime): the wound bleeds on.
export function createBodyReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    // What the player is called in this chat, for a line that says whose arm it means.
    const names = [...new Set(chat.filter(message => message?.is_user && typeof message.name === 'string' && message.name.trim()).map(message => message.name.trim()))].slice(-6), who = names.join('|');
    // The wounds as the replies alone tell them, the last time of day said, and the minutes taken for granted since.
    const told = bodyCopy(storedBody({}));
    let open = false, quiet = 0, at = null, guessed = 0;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id || cached.who !== who) {
        const parsed = /Body_Update/i.test(message.mes) ? parseBodyReply(message.mes, { names }) : null;
        cached = { text: message.mes, swipe: message.swipe_id, who, minute: replyMinute(message.mes), entries: parsed ? bodyReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      // Without a time of day a reply counts as one minute, and a time earlier than the last as none.
      let minutes = 1;
      if (cached.minute === null) guessed++;
      else {
        if (at !== null) { const passed = (cached.minute - at + DAY) % DAY; minutes = passed > DAY / 2 ? 0 : Math.max(0, passed - guessed); }
        at = cached.minute; guessed = 0;
      }
      if (!open || quiet >= QUIET_MAX) minutes = 0;
      if (cached.entries.length) {
        const bloodSaid = cached.entries.some(entry => entry.ops.some(op => op.op !== 'part' && /blood/i.test(op.label)));
        cached.entries.forEach((entry, place) => replies.push({ ...entry, index, minutes: place ? 0 : minutes, ...(bloodSaid ? { bloodSaid } : {}), ...hiddenMark(message) }));
        for (const entry of cached.entries) applyBodyReply(told, entry);
        quiet = bloodSaid || cached.entries.some(entry => entry.ops.some(op => op.op === 'part')) ? 0 : quiet + 1;
        open = [...told.regions, ...told.organs].some(bleedsOpen);
      } else if (open && isWrittenReply(message)) {
        if (minutes) replies.push({ key: bodyReplyKey(message, 'time'), index, ops: [], dropped: 0, minutes, onlyTime: true, ...hiddenMark(message) });
        quiet++;
      }
    }
    return replies;
  };
}

// Body State is on for a chat while it is switched on and in the block stack. A hidden block has no tab, but the story still keeps it.
export const bodyOn = values => !!values && typeof values === 'object' && values['bodyState.enabled'] !== false && inStack(values, 'body');
export const bodyTracking = values => bodyOn(values) && values['bodyState.tracking'] !== false;
// Whether a reply that hurt or tired the player has a notice under it.
export const bodyNotices = values => bodyTracking(values) && values['bodyState.notices'] !== false;
export const absorbedTail = values => ({ index: Number.isSafeInteger(values?.['bodyState.tailIndex']) ? values['bodyState.tailIndex'] : -1, keys: Array.isArray(values?.['bodyState.tailKeys']) ? values['bodyState.tailKeys'] : [] });
// Paused, no reply counts and none is taken back either.
const from = (values, replies) => sinceLast(values, 'bodyState', bodyTracking(values) ? replies : null);
export const bodyProjection = (values, replies) => { const v = from(values, replies); return projectBody(storedBody(v), replies, { absorbed: v?.['bodyState.absorbed'], tail: absorbedTail(v) }); };

export function attachBody({ getContext, currentScope, storage, isReleaseSelected }) {
  const read = createBodyReader();
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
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
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: scope => bodyOn(values(scope)), write: promptFor });
  return {
    // Body State updates in the active transcript, for the workspace to show.
    read() { const chat = getContext().chat; return { replies: read(chat), latest: Array.isArray(chat) ? chat.length : 0, user: userName() }; },
    // The body as the pop-up shows it: the stored values with the story's reports
    // applied, and the injury history the replies reported.
    view() {
      const scope = currentScope(), v = values(scope);
      if (!bodyOn(v)) return null;
      const past = read(getContext().chat), replies = bodyTracking(v) ? past : [];
      const body = bodyProjection(v, replies), base = from(v, past);
      return { 'bodyState.enabled': true, 'bodyState.regions': body.regions, 'bodyState.organs': body.organs, 'bodyState.trackers': body.trackers, 'bodyState.armor': body.armor, lastUpdate: body.lastUpdate, bodyHistory: bodyHistory(past, { stored: storedBody(base), absorbed: base['bodyState.absorbed'], tail: absorbedTail(base) }), bodyTracking: bodyTracking(v) };
    },
    // The notices under the replies, by the message's number: wounds that are new or worse, and what became of
    // Stamina and Mana (meters). Null while they are off.
    turns() {
      const v = values(currentScope());
      if (!bodyNotices(v)) return null;
      const chat = getContext().chat, replies = read(chat);
      if (!replies.length) return null;
      const base = from(v, replies);
      return bodyAlerts(storedBody(base), replies, { absorbed: base['bodyState.absorbed'], tail: absorbedTail(base) });
    },
    dispose: slot.dispose,
  };
}
