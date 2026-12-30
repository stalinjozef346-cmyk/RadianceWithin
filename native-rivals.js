// Rivals for story replies. While Rivals is switched on for the chat, each
// story reply receives the accepted rivals as they stand now: what drives them,
// what happened last, who became an ally, went missing or died. A reply may
// report what happened with one of them, or someone who has set out to become a
// rival, in a hidden <Rivals_Update> block. A newcomer waits for your decision
// on the Rivals page or in the notice under that reply. Only your answer is written
// here: the workspace reads the active transcript, so swipes, edits and deleted
// replies count as shown.
import { parseRivalsReply, proposedAt, rivalsOf, rivalsOn, rivalsPrompt, rivalsReplyEntries, rivalsTracking, rivalsView } from './ui/rivals-tracking.js';
import { rivalNameWords } from './ui/rival-model.js';
import { answerProposal } from './ui/rivals-own.js';
import { normalizeState } from './ui/workspace-state.js';
import { bondsTracked } from './ui/bonds-model.js';
import { withFamily } from './native-family.js';
import { questsTracked } from './ui/quest-tracking.js';
import { fameTracking } from './native-reputation.js';
import { storyTime } from './native-story-time.js';
import { hiddenMark, isStoryReply, namedInUpdates } from './ui/reply-blocks.js';
import { hasNamed } from './ui/story-names.js';
import { attachStorySlot } from './native-story-slot.js';

const SLOT = 'radiance-within:rivals';
const RECENT = 6;
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

// Every reply version that carries a Rivals update, oldest first.
export function createRivalsReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000 || (!/Rivals_Update|Current_Rivals/i.test(message.mes) && !hasNamed(message.mes))) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = parseRivalsReply(message.mes);
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? rivalsReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}
// The rivals the last few messages name.
export function nearRivals(chat, names, skip = -1) {
  if (!Array.isArray(chat) || !names.length) return [];
  const words = new Set(chat.filter((message, index) => index !== skip && typeof message?.mes === 'string').slice(-RECENT).flatMap(message => rivalNameWords(message.mes.replace(/<!--[\s\S]*?-->/g, ' ') + namedInUpdates(message.mes))));
  // Japanese and Chinese run words together.
  const joined = [...words].filter(word => UNSPACED.test(word)).join(' ');
  return names.filter(name => rivalNameWords(name).some(word => words.has(word) || (UNSPACED.test(word) && joined.includes(word))));
}

// readFamily(): what the replies say of the Family Tree, for an answer.
export function attachRivals({ getContext, currentScope, storage, isReleaseSelected, readFamily = () => null }) {
  const read = createRivalsReader();
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const enabled = scope => rivalsOn(values(scope));
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  // The rivals as this reply should see them. A swipe or regeneration replaces
  // the last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const saved = values(scope);
    if (!rivalsOn(saved)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    // A partner the story married you to is no rival either.
    const user = userName(), v = withFamily(saved, chat, { skip, user }), time = storyTime(v, chat, skip, user);
    const view = rivalsView(v, rivalsOf(v, read(chat, { skip }), { user, timeAt: time.timeAt, placeAt: time.placeAt }));
    return rivalsPrompt(view, { user, tracking: rivalsTracking(v), bonds: bondsTracked(v), fame: fameTracking(v), quests: questsTracked(v), near: nearRivals(chat, view.established.map(rival => rival.profile.name), skip) });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: enabled, write: promptFor });
  return {
    // Rivals updates in the active transcript, for the workspace to show, with
    // the story time and place at each reply that reported something.
    read() {
      const chat = getContext().chat, replies = read(chat), v = withFamily(values(currentScope()), chat, { user: userName() }), times = {}, places = {};
      const names = rivalsView(v ?? {}, rivalsOf(v, replies, { user: userName() })).established.map(rival => rival.profile.name);
      if (replies.length) {
        const time = storyTime(v, chat, -1, userName());
        for (const { index } of replies) if (!(index in times)) {
          times[index] = time.timeAt(index); places[index] = time.placeAt(index);
          // Someone who stayed behind when the scene moved on was last seen where it began.
          for (const name of names) { const place = time.placeAt(index, name); if (place !== places[index]) places[`${index}|${name}`] = place; }
        }
      }
      return { replies, latest: Array.isArray(chat) ? chat.length : 0, user: userName(), times, places, near: nearRivals(chat, names) };
    },
    // The story's proposals that wait for your answer, by the number of the message that made
    // them; null while Rivals is off.
    waiting() {
      const scope = currentScope(), v = values(scope);
      if (!rivalsOn(v)) return null;
      const chat = getContext().chat, replies = read(chat), user = userName(), waiting = new Map();
      if (!rivalsTracking(v) || !replies.some(reply => reply.ops.some(op => op.op === 'new'))) return waiting;
      const proposals = rivalsOf(withFamily(v, chat, { user }), replies, { user }).data.proposals.filter(item => item.origin === 'story');
      for (const [id, at] of proposedAt(proposals, replies)) waiting.set(at, [...waiting.get(at) ?? [], { id, name: proposals.find(item => item.id === id).profile.name }]);
      return waiting;
    },
    // Your answer to one, saved as the Rivals page saves it. False when that page has to
    // explain why it cannot be, such as a full list.
    answer(id, accepted) {
      const scope = currentScope();
      if (!enabled(scope)) return false;
      try {
        const state = normalizeState(JSON.parse(storage.getItem(scope)), { nativeMode: true });
        answerProposal({ nativeMode: true, values: state.values, host: { rivals: this.read(), family: readFamily() } }, id, accepted);
        storage.setItem(scope, JSON.stringify({ ...state, lastSaved: new Date().toISOString() }));
        return true;
      } catch { return false; }
    },
    refresh: slot.refresh,
    dispose: slot.dispose,
  };
}
