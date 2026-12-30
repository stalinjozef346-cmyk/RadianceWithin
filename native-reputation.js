// Fame & Infamy for story replies. While it is switched on for the chat, each
// story reply receives what groups of people have heard about the player, and
// may report a deed that got around, a rumor, a bounty, a public role, or how
// far something spread, in a hidden <Fame_Update> block. Until it was done once,
// a reply is asked for what people already know. Nothing is written back here:
// the workspace reads the active transcript, so swipes, edits and deleted
// replies count as shown.
import { admirersOf } from './ui/infamy.js';
import { famePrompt, fameReplyEntries, namesIn, parseFameReply, projectFame, sidesOpen } from './ui/reputation-tracking.js';
import { bondsTracked } from './ui/bonds-model.js';
import { rivalNames } from './ui/rivals-tracking.js';
import { questsTracked } from './ui/quest-tracking.js';
import { abilitiesTracking } from './native-abilities.js';
import { storyTime } from './native-story-time.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';
import { attachStorySlot } from './native-story-slot.js';
import { createGroupReader } from './native-group-lore.js';
import { PRONOUNS_KEY, storyPronouns } from './story-language.js';
import { sinceLast } from './ui/last-reply.js';
import { namesOf } from './ui/story-names.js';

const SLOT = 'radiance-within:reputation';

// Every reply version that carries a Fame & Infamy update, oldest first, and
// the characters the replies report on by name.
export function createFameReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [], people = new Set();
    if (!Array.isArray(chat)) return { replies, people: [] };
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = /Fame_Update|Player_Reputation/i.test(message.mes) ? parseFameReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? fameReplyEntries(message, parsed, 0) : [], people: namesIn(message.mes) };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
      for (const name of cached.people) people.add(name);
    }
    return { replies, people: [...people] };
  };
}

// Whether a chat uses Fame & Infamy at all, and whether the story may update it.
export const fameOn = values => !!values && typeof values === 'object' && values['reputation.enabled'] !== false;
export const fameTracking = values => fameOn(values) && values['reputation.tracking'] !== false;
// Which replies have a notice under them: those that made people think worse of the player, and better.
export const nameNotices = values => ({ infamy: fameTracking(values) && values['reputation.infamyNotices'] !== false, fame: fameTracking(values) && values['reputation.fameNotices'] !== false });
export const absorbedTail = values => ({ index: Number.isSafeInteger(values?.['reputation.tailIndex']) ? values['reputation.tailIndex'] : -1, keys: Array.isArray(values?.['reputation.tailKeys']) ? values['reputation.tailKeys'] : [] });
const list = value => Array.isArray(value) ? value : [];
const publicName = values => { const name = typeof values?.['reputation.subjectName'] === 'string' ? values['reputation.subjectName'].trim() : ''; return name && name !== '{user}' ? name.slice(0, 80) : ''; };

export function attachReputation({ getContext, currentScope, storage, isReleaseSelected, importWorldInfo }) {
  const read = createFameReader(), lorebooks = createGroupReader(getContext, importWorldInfo);
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const enabled = scope => fameOn(values(scope));
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  const admirers = v => { const text = getContext().powerUserSettings?.persona_description; return admirersOf(storyPronouns(v?.[PRONOUNS_KEY]), typeof text === 'string' ? text : ''); };
  // Everyone the chat knows by name: a line about one of them is no group.
  const peopleOf = (v, found) => [...new Set([...list(v['world.cast']), ...list(v['bonds.people'])].flatMap(person => person ? namesOf(person) : []).filter(name => typeof name === 'string').concat(rivalNames(v), found))];
  // The stored records with the replies' reports on top.
  function fameOf(values, chat, skip, user) {
    const found = read(chat, { skip }), v = sinceLast(values, 'reputation', fameTracking(values) ? found.replies : null);
    const time = storyTime(v, chat, skip, user);
    return projectFame({ audiences: v['reputation.audiences'], records: v['reputation.records'] }, fameTracking(v) ? found.replies : [], {
      absorbed: v['reputation.absorbed'], tail: absorbedTail(v), playerNames: [user, publicName(v)], people: peopleOf(v, found.people), currencies: list(v['world.currencies']),
      filled: typeof v['reputation.filled'] === 'boolean' ? v['reputation.filled'] : null, now: time.now, timeAt: time.timeAt, placeAt: time.placeAt, admirers: admirers(v), turns: list(v['reputation.turns']) });
  }
  // What each reply did, read anew only once something it is told from is another: not for a message of
  // yours, for the start of a reply, or for one that says nothing about it.
  let kept = { from: [], turns: [] }, lore = { scope: null, found: {} };
  function turnsOf(v, saved, chat, user) {
    const { replies, people } = read(chat), time = storyTime(v, chat, -1, user);
    const from = [saved, user, admirers(v), ...people, ...replies.flatMap(({ key, ops, index, hidden }) => [key, ops, index, hidden, time.timeAt(index), time.placeAt(index)])];
    if (from.length !== kept.from.length || from.some((item, i) => item !== kept.from[i])) kept = { from, turns: fameOf(v, chat, -1, user).turns };
    return kept.turns;
  }
  // What people know as this reply should see it. A swipe or regeneration
  // replaces the last reply, so that reply's own update does not count yet.
  async function promptFor(scope, type) {
    const v = values(scope);
    if (!fameOn(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName();
    const view = fameOf(v, chat, skip, user), names = fameTracking(v) ? sidesOpen(view, { guessed: true }) : [];
    // What an organization is stands in its lorebook entry, read while nothing says which side it is on.
    const found = names.length ? await lorebooks.read(names) : {};
    lore = { scope, found };
    return famePrompt(view, { user, tracking: fameTracking(v), bonds: bondsTracked(v), quests: questsTracked(v), abilities: abilitiesTracking(v), alias: publicName(v), currencies: list(v['world.currencies']), lore: found, notices: Object.values(nameNotices(v)).includes(true) });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: enabled, write: promptFor });
  return {
    // Fame & Infamy updates in the active transcript, for the workspace to show.
    // `times` and `places` hold the story time and place at each reply that reported something.
    read() {
      const chat = getContext().chat, { replies, people } = read(chat), v = values(currentScope()), times = {}, places = {}, time = fameOn(v) ? storyTime(v, chat, -1, userName()) : null;
      if (time) for (const reply of replies) if (!(reply.index in times)) { times[reply.index] = time.timeAt(reply.index); places[reply.index] = time.placeAt(reply.index); }
      return { replies, people, latest: Array.isArray(chat) ? chat.length : 0, user: userName(), admirers: admirers(v), times, places, now: time?.now ?? '', lore: lore.scope === currentScope() ? lore.found : {} };
    },
    // What each reply did to the player's name, by the message's number; null while both notices are off.
    turns() {
      const scope = currentScope(), v = values(scope), on = nameNotices(v);
      if (!on.infamy && !on.fame) return null;
      const chat = getContext().chat, places = new Map(read(chat).replies.map(reply => [reply.key, reply.index + 1])), byReply = new Map();
      if (places.size) for (const turn of turnsOf(v, storage.getItem(scope), chat, userName())) {
        const lines = turn.lines.filter(line => line.good ? on.fame : on.infamy);
        if (lines.length && places.has(turn.key)) byReply.set(places.get(turn.key), { ...turn, lines });
      }
      return byReply;
    },
    refresh: slot.refresh,
    dispose() { slot.dispose(); lorebooks.dispose(); },
  };
}
