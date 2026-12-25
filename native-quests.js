// Quests & Tasks for story replies. While its block is in the chat's block stack
// and it is switched on, each story reply receives the player's open quests
// and may report what was offered, accepted, moved on, finished or given up in a
// hidden <Quests_Update> block. Nothing is written back here: the workspace and
// the pop-up read the active transcript, so swipes, edits and deleted replies
// count as shown.
import { bondsTracked } from './ui/bonds-model.js';
import { openAskers, parseQuestsReply, projectQuests, questsPrompt, questsReplyEntries, questsTracked } from './ui/quest-tracking.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';
import { hasNamed } from './ui/story-names.js';
import { attachStorySlot } from './native-story-slot.js';
import { storyTime } from './native-story-time.js';
import { sinceLast } from './ui/last-reply.js';

const SLOT = 'radiance-within:quests';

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
        const parsed = /Quests_Update|Current_Quests/i.test(message.mes) || hasNamed(message.mes) ? parseQuestsReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? questsReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}

export const absorbedTail = values => ({ index: Number.isSafeInteger(values?.['questState.tailIndex']) ? values['questState.tailIndex'] : -1, keys: Array.isArray(values?.['questState.tailKeys']) ? values['questState.tailKeys'] : [] });
// timeAt: the story time at a message, from which a deadline given there counts.
export const questsOf = (values, replies, user = '', timeAt = null) => {
  const v = sinceLast(values, 'questState', questsTracked(values) ? replies : null);
  return projectQuests(v?.['questState.records'], replies, { absorbed: v?.['questState.absorbed'], tail: absorbedTail(v), playerNames: user ? [user] : [], timeAt });
};

export function attachQuests({ getContext, currentScope, storage, isReleaseSelected }) {
  const read = createQuestsReader();
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  // The journal with the story time now, asked for only while an open quest has a deadline.
  function journal(v, chat, skip, user) {
    let time = null;
    const at = () => time ??= storyTime(v, chat, skip, user), view = questsOf(v, read(chat, { skip }), user, index => at().timeAt(index));
    return { view, now: view.records.some(quest => quest.deadline && ['offered', 'active', 'ready'].includes(quest.status)) ? at().now : '' };
  }
  // The journal as this reply should see it. A swipe or regeneration replaces
  // the last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    if (!questsTracked(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName(), { view, now } = journal(v, chat, skip, user);
    return questsPrompt(view, { user, bonds: bondsTracked(v), now });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: scope => questsTracked(values(scope)), write: promptFor });
  return {
    // Quest updates in the active transcript, for the workspace to show. `times` holds
    // the story time at each reply that gave a deadline.
    read() {
      const chat = getContext().chat, replies = read(chat), user = userName(), times = {}, v = values(currentScope());
      if (questsTracked(v)) for (const { index, ops } of replies) if (!(index in times) && ops.some(op => op.deadline)) times[index] = storyTime(v, chat, -1, user).timeAt(index);
      return { replies, latest: Array.isArray(chat) ? chat.length : 0, user, times };
    },
    // The journal as it stands now, for the World State pop-up.
    view() {
      const scope = currentScope(), v = values(scope);
      if (!questsTracked(v)) return null;
      const { view, now } = journal(v, getContext().chat, -1, userName());
      return { 'questState.records': view.records, questUpdate: view.lastUpdate, questNow: now };
    },
    // Who still waits for something, after the message at `last` or now, for Bonds.
    askers(last = Infinity) {
      const v = values(currentScope());
      return questsTracked(v) ? openAskers(questsOf(v, read(getContext().chat).filter(reply => reply.index <= last), userName()).records) : [];
    },
    refresh: slot.refresh,
    dispose: slot.dispose,
  };
}
