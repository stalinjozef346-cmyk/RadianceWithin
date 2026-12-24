// The story time now and at each earlier message, for what has to remember when
// something happened: a planted seed, or the last time an ability was used. The
// place at a message, too, for where a rival was last seen.
import { storyTimeline } from './ui/seeds-model.js';
import { sceneTime } from './ui/world-clock.js';
import { findRivalByName } from './ui/rival-model.js';
import { createCardReader, createWorldReader, stableStamp, trackedParts, worldProjection } from './native-world.js';

// From the World State when the chat tracks it: the World State as it stood at
// that message, with the character's status block and the clock run on to it.
// The stored scene is from the author's last save; for a message before that save
// it is too new, so the time there comes from the story alone (its update lines
// and status blocks up to that message).
export function createStoryTime() {
  const readWorld = createWorldReader(), readCard = createCardReader();
  // What was worked out for a message stands until it or anything before it changes.
  const known = new WeakMap();
  return function storyTime(v, chat, skip, user) {
    const updates = readWorld(chat, { skip });
    const fallback = storyTimeline(updates);
    if (!trackedParts(v).world || !Array.isArray(chat)) {
      // While the World State is off nobody keeps the time: only what it said until then still stands.
      // Switched off in this chat, its records hold those replies.
      const taken = v?.['systems.left']?.includes?.('world') ? new Set(v['world.absorbed'] ?? []) : null;
      const kept = taken ? updates.filter(update => taken.has(update.key)) : updates;
      const last = kept.reduce((at, update) => Math.max(at, update.index), -1), timeAt = storyTimeline(kept);
      return { now: '', timeAt: index => index <= last ? timeAt(index) : '', placeAt: () => '' };
    }
    const savedAt = Number.isSafeInteger(v?.['world.savedAt']) ? v['world.savedAt'] : -1;
    const story = { ...v, 'world.absorbed': [], 'world.before': null, 'world.tailIndex': -1, 'world.tailKeys': [], 'world.savedAt': -1, 'world.savedCard': null, 'world.savedStamp': 0, 'demo.world.date': '', 'demo.world.clock': '' };
    const project = (values, upto, now) => {
      const { scene, cast } = worldProjection(values, upto, { skip, user, readWorld: () => updates.filter(update => update.index < upto.length), readCard, now });
      const time = sceneTime(scene);
      return { time: typeof time === 'string' ? time : '', place: typeof scene?.location === 'string' ? scene.location.trim() : '', cast: (cast ?? []).filter(person => person.present).map(person => person.name) };
    };
    const settings = JSON.stringify([savedAt, skip, user, ...Object.entries(v).filter(([key]) => /^(?:world\.|demo\.world\.|inventory\.tracking)/.test(key)).map(([, value]) => value)]);
    const at = index => {
      if (!Number.isSafeInteger(index) || index < 0 || index >= chat.length || !chat[index]) return { time: fallback(index), place: '', cast: [] };
      const mark = `${chat.slice(0, index + 1).map(message => `${message?.mes?.length ?? 0}.${message?.swipe_id ?? 0}`).join()}|${settings}`;
      const kept = known.get(chat[index]);
      if (kept?.mark === mark) return kept;
      const stamp = stableStamp(chat[index]);
      const { time, place, cast } = project(index < savedAt ? story : v, chat.slice(0, index + 1), Number.isFinite(stamp) ? stamp : Date.now());
      const found = { mark, time: time || fallback(index), place, cast };
      known.set(chat[index], found);
      return found;
    };
    // A reply can start in one place and end in another. Whoever stayed behind was where it started.
    const isIn = (scene, name) => scene.cast.some(person => findRivalByName([{ profile: { name } }], person));
    const placeAt = (index, name = '') => {
      const here = at(index), before = name && index > 0 && !isIn(here, name) ? at(index - 1) : null;
      return (before && isIn(before, name) && before.place) || here.place;
    };
    return { get now() { return project(v, chat, Date.now()).time; }, timeAt: index => at(index).time, placeAt };
  };
}
