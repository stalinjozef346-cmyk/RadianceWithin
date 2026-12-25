// The story time now and at each earlier message, for what has to remember when
// something happened: a planted seed, or the last time an ability was used. The
// place at a message, too, for where a rival was last seen, and who was there, for what they saw.
import { storyTimeline } from './ui/seeds-model.js';
import { sceneTime } from './ui/world-clock.js';
import { findRivalByName } from './ui/rival-model.js';
import { createWorldReader, trackedParts, worldPast } from './native-world.js';

// From the World State when the chat tracks it: the World State as it stood at
// that message, with the character's status block and the clock run on to it.
// The stored scene is from the author's last save; for a message before that save
// it is too new, so the time there comes from the story alone (its update lines
// and status blocks up to that message).
export function storyTime(v, chat, skip, user) {
  const readWorld = createWorldReader();
  const updates = readWorld(chat, { skip });
  if (!trackedParts(v).world || !Array.isArray(chat)) {
    // While the World State is off nobody keeps the time: only what it said until then still stands.
    // Switched off in this chat, its records hold those replies.
    const taken = v?.['systems.left']?.includes?.('world') ? new Set(v['world.absorbed'] ?? []) : null;
    const kept = taken ? updates.filter(update => taken.has(update.key)) : updates;
    const last = kept.reduce((at, update) => Math.max(at, update.index), -1), timeAt = storyTimeline(kept);
    return { now: '', timeAt: index => index <= last ? timeAt(index) : '', placeAt: () => '', castAt: () => [] };
  }
  const savedAt = Number.isSafeInteger(v?.['world.savedAt']) ? v['world.savedAt'] : -1;
  const past = values => { let made = null; return index => (made ??= worldPast(values(), chat, { skip, user })).scene(index); };
  const story = past(() => ({ ...v, 'world.absorbed': [], 'world.before': null, 'world.tailIndex': -1, 'world.tailKeys': [], 'world.savedAt': -1, 'world.savedCard': null, 'world.savedStamp': 0, 'demo.world.date': '', 'demo.world.clock': '' })), saved = past(() => v);
  let timeline = null;
  const fallback = index => (timeline ??= storyTimeline(updates))(index);
  const read = ({ scene, cast }) => ({ time: sceneTime(scene), place: typeof scene.location === 'string' ? scene.location.trim() : '', cast: cast.filter(person => person.present).map(person => person.name) });
  const at = index => {
    if (!Number.isSafeInteger(index) || index < 0 || index >= chat.length || !chat[index]) return { time: fallback(index), place: '', cast: [] };
    const found = read((index < savedAt ? story : saved)(index));
    return { ...found, time: found.time || fallback(index) };
  };
  // A reply can start in one place and end in another. Whoever stayed behind was where it started.
  const isIn = (scene, name) => scene.cast.some(person => findRivalByName([{ profile: { name } }], person));
  const placeAt = (index, name = '') => {
    const here = at(index), before = name && index > 0 && !isIn(here, name) ? at(index - 1) : null;
    return (before && isIn(before, name) && before.place) || here.place;
  };
  return { get now() { return read(saved(chat.length - 1)).time; }, timeAt: index => at(index).time, placeAt, castAt: index => at(index).cast };
}
