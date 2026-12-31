// The Family Tree for story replies. While it is switched on for the chat, each
// story reply receives the family as it stands: who is who to the player, and
// the details of people and pets made up in this story. A reply may report a
// relative, a birth, a birthday, a parting or a death in a hidden
// <Family_Update> block. Nothing is written back here: the workspace reads the
// active transcript, so swipes, edits and deleted replies count as shown.
import { familyOn, familyPrompt, familyReplyEntries, familySince, familyTracking, growingIn, parseFamilyReply, projectFamily } from './ui/family-tracking.js';
import { compareNames } from './ui/family-names.js';
import { daysBetween, pointOf } from './ui/story-due.js';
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

// For whom a story month has passed since the last look at how they grew, and how many months. A look is any
// Changed line, or the answer that nothing did; nobody is looked at before the story first tells of them. Asked in
// the two replies after each full month, so an answer that never comes is not waited for again before the next one.
const MONTH = 30;
export function growthDue(chat, replies, timeAt, now, names, skip = -1) {
  if (!Array.isArray(chat) || !now) return [];
  const told = []; for (let index = chat.length - 1; index >= 0; index--) if (index !== skip && isStoryReply(chat[index])) told.push(index);
  if (told.length < 2) return [];
  const looked = replies.filter(reply => !reply.ops.length || reply.ops.some(op => op.op === 'changed' && op.profile?.length)).at(-1)?.index ?? -1, before = told[2];
  const months = (since, time) => {
    const from = pointOf(timeAt(since) || ''), at = pointOf(time || ''), days = daysBetween(from, at);
    if (days !== null) return Math.floor(days / MONTH);
    // Months only this world has cannot be counted, but another one has begun.
    const years = Number.isFinite(from.year) && Number.isFinite(at.year) ? at.year - from.year : 0;
    return years > 0 ? years * 12 : years === 0 && from.month && at.month && from.month.toLowerCase() !== at.month.toLowerCase() ? 1 : 0;
  };
  const known = new Map();
  return names.flatMap(name => {
    const first = Math.max(looked, replies.find(reply => reply.ops.some(op => [op.name, op.newName].some(other => other && compareNames(other, name).how)))?.index ?? -1), since = first < 0 ? told.at(-1) : first;
    if (!known.has(since)) {
      const due = months(since, now);
      known.set(since, due >= 1 && (before === undefined || before <= since || months(since, timeAt(before)) < due) ? due : 0);
    }
    return known.get(since) ? [{ name, months: known.get(since) }] : [];
  });
}
const clockOf = (v, chat, skip, user) => { let clock = null; return () => clock ??= storyTime(v, chat, skip, user); };
// Who is around, so that their whole card goes along, and whose background changes are asked for this time.
function asksOf(view, { chat, replies, time, tracking, skip = -1 }) {
  const names = view.active?.members.filter(member => member.kind !== 'user').map(member => member.name) ?? [], growing = tracking ? growingIn(view) : [];
  // Named in the last messages, or just reported by one of them.
  const lately = new Set(replies.filter(reply => reply.index >= chat.length - 4).flatMap(reply => reply.ops.flatMap(op => [op.name, op.newName])));
  return { near: [...new Set([...nearRivals(chat, names, skip), ...names.filter(name => lately.has(name))])], growth: growing.length ? growthDue(chat, replies, index => time().timeAt(index), time().now, growing, skip) : [] };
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
    const user = userName(), replies = read(chat, { skip }), tracking = familyTracking(v);
    const time = clockOf(v, chat, skip, user);
    const view = familyOf(v, replies, { user, aliases: personaNames(chat, user), timeAt: index => time().timeAt(index) });
    return familyPrompt(view, { user, tracking, ...asksOf(view, { chat, replies, time, tracking, skip }) });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: enabled, write: promptFor });
  return {
    // Family updates in the active transcript, for the workspace to show, with
    // the story time at each reply that reported something.
    read() {
      const chat = getContext().chat, replies = read(chat), times = {}, v = values(currentScope()), time = clockOf(v, chat, -1, userName());
      for (const { index } of replies) if (!(index in times)) times[index] = time().timeAt(index);
      return { asks: view => asksOf(view, { chat, replies, time, tracking: familyTracking(v) }), replies, latest: Array.isArray(chat) ? chat.length : 0, user: userName(), aliases: personaNames(chat, userName()), times };
    },
    refresh: slot.refresh,
    dispose: slot.dispose,
  };
}
