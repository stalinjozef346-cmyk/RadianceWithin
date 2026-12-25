// NPC Relationships for story replies. While they are switched on for the chat,
// each story reply receives how the people around the player stand with each
// other. A reply may report a new tie, a change on stage or off, or what the
// player's character found out, in a hidden <Relations_Update> block. Nothing is
// written back here: the workspace reads the active transcript, so swipes, edits
// and deleted replies count as shown.
import { playerWords, projectRelations, parseRelationsReply, relationsOn, relationsPrompt, relationsReplyEntries, relationsSince, relationsTracking, namesOnly, youngPeople } from './ui/relations-tracking.js';
import { familyOn } from './ui/family-tracking.js';
import { personaNames, withFamily } from './native-family.js';
import { nearRivals } from './native-rivals.js';
import { createBondsReader } from './native-bonds.js';
import { absorbedTail as worldTail, createWorldReader, trackedParts as worldParts } from './native-world.js';
import { isPlayerName, projectWorld, storedWorld } from './ui/world-model.js';
import { projectBonds, storedBonds } from './ui/bonds-model.js';
import { sinceLast } from './ui/last-reply.js';
import { systemOn } from './ui/systems.js';
import { isRivalPartner, rivalNameWords, rivalPlayerPartners } from './ui/rival-model.js';
import { storyTime } from './native-story-time.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';
import { hasNamed } from './ui/story-names.js';
import { attachStorySlot } from './native-story-slot.js';

const SLOT = 'radiance-within:relations';

// Every reply version that carries a Relations update, oldest first.
export function createRelationsReader() {
  const cache = new WeakMap();
  // names: what the player's character is called, to tell what they know.
  return function read(chat, { skip = -1, names = [] } = {}) {
    const replies = [], called = names.join('|');
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000 || !/Relations_Update|Current_Relations/i.test(message.mes) && !hasNamed(message.mes)) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id || cached.called !== called) {
        const parsed = parseRelationsReply(message.mes, names);
        cached = { called, text: message.mes, swipe: message.swipe_id, entries: parsed ? relationsReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}
// The records of a chat's saved values with the replies' reports on top.
export const relationsOf = (values, replies, { user = '', aliases = [], partners = [], young = [], timeAt = null } = {}) => { const v = relationsSince(values, replies); return projectRelations(v?.['npcRelations.data'], relationsTracking(v) ? replies : [], { absorbed: v?.['npcRelations.absorbed'], user, aliases, partners, young, timeAt }); };

// Who keeps coming back: named in several replies, over some time. Somebody met
// once is not.
const RECENT = 240, UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
// A word two of them share, or the player's own, says nothing about who is meant.
export function recurring(chat, names, skip = -1, players = []) {
  const wordsOf = name => [...new Set(rivalNameWords(name).filter(word => word.length > 2 || UNSPACED.test(word)))], count = new Map(), own = new Set(players.flatMap(wordsOf));
  for (const name of names) for (const word of wordsOf(name)) count.set(word, (count.get(word) || 0) + 1);
  const seen = names.map(name => { const words = wordsOf(name), telling = words.filter(word => !own.has(word) && count.get(word) === 1); return { name, words: telling.length ? telling : words, all: !telling.length, at: [] }; }).filter(item => item.words.length);
  if (!seen.length) return [];
  for (let index = Math.max(0, chat.length - RECENT); index < chat.length; index++) {
    if (index === skip || !isStoryReply(chat[index]) || typeof chat[index].mes !== 'string') continue;
    const text = chat[index].mes.slice(0, 100000).replace(/<!--[\s\S]*?-->/g, ' '), words = new Set(rivalNameWords(text));
    // Japanese and Chinese run words together.
    const said = word => words.has(word) || (UNSPACED.test(word) && text.includes(word));
    for (const item of seen) if (item.all ? item.words.every(said) : item.words.some(said)) item.at.push(index);
  }
  return seen.filter(({ at }) => at.length >= 3 && at.at(-1) - at[0] >= 6).sort((a, b) => b.at.length - a.at.length).map(item => item.name);
}

// Story replies since the last one that wrote something about them.
export function silenceAfter(chat, replies, skip = -1) {
  const last = replies.findLast(reply => !namesOnly(reply));
  if (!Array.isArray(chat) || !last) return 0;
  let count = 0;
  for (let index = last.index + 1; index < chat.length; index++) if (index !== skip && isStoryReply(chat[index])) count++;
  return count;
}

export function attachRelations({ getContext, currentScope, storage, isReleaseSelected }) {
  const read = createRelationsReader(), readWorld = createWorldReader(), readBonds = createBondsReader();
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const enabled = scope => relationsOn(values(scope));
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  const partnersOf = (v, chat, skip, user) => { try { return [...rivalPlayerPartners(withFamily(v, chat, { skip, user }))]; } catch { return []; } };
  const castOf = (v, chat, skip, user) => { try { return worldParts(v).world ? projectWorld(storedWorld(v), readWorld(chat, { skip }), { absorbed: v['world.absorbed'], playerNames: [user], currencies: v['world.currencies'], tail: worldTail(v) }).cast : []; } catch { return []; } };
  // Whom the family records and the World State know to be under 18.
  const youngOf = (v, chat, skip, user) => { try { return youngPeople(withFamily(v, chat, { skip, user }), castOf(v, chat, skip, user)); } catch { return []; } };
  // Everyone the World State and Bonds of this chat know, without the player's partners. One that is off names nobody.
  function people(v, chat, skip, user, partners) {
    const names = new Set();
    for (const person of castOf(v, chat, skip, user)) names.add(person.name);
    if (systemOn(v, 'bonds')) try { { const told = readBonds(chat, { skip }), from = sinceLast(v, 'bonds', told); for (const person of projectBonds(storedBonds(from), told, { fields: from['blockFields.bonds'], absorbed: from['bonds.absorbed'], playerNames: [user] }).people) names.add(person.name); } } catch { /* no Bonds */ }
    // "The old woman in green" has no name yet.
    return [...names].filter(name => typeof name === 'string' && name.trim() && !/^(?:[Tt]he|[Aa]n?|[Ss]ome)\s+\p{Ll}/u.test(name.trim()) && !isPlayerName(name, [user]) && !(partners.length && isRivalPartner(name, new Set(partners))));
  }
  // The ties as this reply should see them. A swipe or regeneration replaces
  // the last reply, so that reply's own update does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    if (!relationsOn(v)) return null;
    const chat = getContext().chat;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const user = userName(), aliases = personaNames(chat, user), replies = read(chat, { skip, names: playerWords(user, aliases) }), time = storyTime(v, chat, skip, user);
    const partners = partnersOf(v, chat, skip, user), view = relationsOf(v, replies, { user, aliases, partners, young: () => youngOf(v, chat, skip, user), timeAt: time.timeAt });
    const names = view.data.actors.map(actor => actor.name);
    return relationsPrompt(view, { user, tracking: relationsTracking(v), family: familyOn(v), notebook: v['notebook.tracking'] !== false, near: nearRivals(chat, names, skip), now: time.now, silence: silenceAfter(chat, replies, skip), regulars: () => recurring(chat, people(v, chat, skip, user, partners), skip, [user, ...aliases]) });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: enabled, write: promptFor });
  return {
    // Relations updates in the active transcript, for the workspace to show, with
    // the story time at each reply that reported something.
    read() {
      const chat = getContext().chat, user = userName(), aliases = personaNames(chat, user), v = values(currentScope()), replies = read(chat, { names: playerWords(user, aliases) }), times = {}, on = relationsOn(v);
      const time = on ? storyTime(v, chat, -1, user) : null;
      if (time) for (const { index } of replies) if (!(index in times)) times[index] = time.timeAt(index);
      const partners = on ? partnersOf(v, chat, -1, user) : [];
      const young = on && replies.length ? youngOf(v, chat, -1, user) : [];
      const names = on ? relationsOf(v, replies, { user, aliases, partners, young }).data.actors.map(actor => actor.name) : [];
      return { replies, latest: Array.isArray(chat) ? chat.length : 0, user, aliases, times, now: time?.now || '', near: names.length ? nearRivals(chat, names) : [], partners, young, silence: silenceAfter(chat, replies), regulars: () => on && Array.isArray(chat) ? recurring(chat, people(v, chat, -1, user, partners), -1, [user, ...aliases]) : [] };
    },
    refresh: slot.refresh,
    dispose: slot.dispose,
  };
}
