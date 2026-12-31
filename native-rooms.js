// Rooms for story replies. While the Building Layout is on and the World State follows the story's
// location, each story reply is shown what is known of the room the scene is in, and describes a
// room the scene enters once, in a hidden <Room_Update> block; later it reports only what changed
// there. Nothing is written back here: the workspace reads the active transcript, so swipes, edits
// and deleted replies count as shown.
import { parseRoomReply, roomReplyEntries, roomsPrompt } from './ui/rooms-model.js';
import { hiddenMark, isStoryReply } from './ui/reply-blocks.js';
import { placePeople } from './ui/building-people.js';
import { placeKey } from './ui/building-track.js';
import { isDescribed, keyOf } from './ui/building-rooms.js';
import { hasOutside } from './ui/building-grounds.js';
import { trackRooms } from './ui/rooms-track.js';
import { systemOn } from './ui/systems.js';
import { worldPlaces } from './ui/world-panels.js';
import { attachStorySlot } from './native-story-slot.js';
import { createCardReader, createWorldReader, trackedParts } from './native-world.js';
import { personaNames } from './native-family.js';

const SLOT = 'radiance-within:rooms';

// Every reply version that carries a room update, oldest first.
export function createRoomsReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const replies = [];
    if (!Array.isArray(chat)) return replies;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        const parsed = /Room_Update|Current_Room/i.test(message.mes) ? parseRoomReply(message.mes) : null;
        cached = { text: message.mes, swipe: message.swipe_id, entries: parsed ? roomReplyEntries(message, parsed, 0) : [] };
        cache.set(message, cached);
      }
      for (const entry of cached.entries) replies.push({ ...entry, index, ...hiddenMark(message) });
    }
    return replies;
  };
}
// The plan needs to know where the story is, so without the World State's location nothing is asked for.
export const roomsOn = values => systemOn(values, 'layout') && trackedParts(values).world && !(Array.isArray(values['world.off']) && values['world.off'].includes('location'));

// Rooms on record that the player's last message speaks of, other than the one they are in.
function roomsNamed(text, building, here) {
  const said = ` ${placeKey(String(text ?? '').slice(0, 4000)).replace(/[^\p{L}\p{N}' ]+/gu, ' ')} `;
  return building ? building.rooms.filter(room => room !== here && room.record && said.includes(` ${placeKey(room.name)} `)).slice(-2).map(room => room.record) : [];
}
// The current room's record with what the player changed on the saved plan by hand.
function withEdits(record, plan, room) {
  const drawn = plan?.saved && plan.location.rooms.find(item => item.id === plan.roomOf(room));
  if (!drawn) return record;
  const gone = new Set(drawn.gone ?? []), known = new Set(record.items.map(keyOf)), items = record.items.filter(item => !gone.has(keyOf(item)));
  for (const piece of plan.location.furniture) if (piece.roomId === drawn.id && piece.own && !piece.key && !known.has(keyOf(piece)) && items.length < 60) { known.add(keyOf(piece)); items.push({ name: piece.name, place: '' }); }
  return { ...record, items };
}

export function attachRooms({ getContext, currentScope, storage, isReleaseSelected }) {
  const read = createRoomsReader(), readWorld = createWorldReader(), readCard = createCardReader();
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  // A swipe or regeneration replaces the last reply, so what that one said does not count yet.
  function promptFor(scope, type) {
    const v = values(scope);
    if (!v || !roomsOn(v)) return null;
    const chat = getContext().chat, list = Array.isArray(chat) ? chat : [], last = list.length - 1;
    const skip = ['swipe', 'regenerate'].includes(type) && list[last]?.is_user === false ? last : -1, user = userName();
    const world = worldPlaces({ nativeMode: true, values: v, host: { worldState: { replies: readWorld(list, { skip }), latest: skip >= 0 ? skip : list.length, user, aliases: personaNames(list, user), card: readCard(list, v['world.card'], { skip }) } } });
    const story = trackRooms(v, world, read(list, { skip })), { place } = story, inside = place.status === 'inside';
    const at = inside ? place.building : place.beside, known = at?.outside?.record, bare = !!at && !isDescribed(known) && hasOutside(at, null);
    // Outdoors beside a building: what is known of the ground there, or the call for it.
    if (!inside) return roomsPrompt({ here: isDescribed(known) ? at.outside.record : null, outside: bare ? at.name : '' });
    const room = place.room, plan = story.plan(place.building), here = room?.record ? withEdits(room.record, plan, room) : null, roomId = room ? plan.roomOf(room) : '';
    let together = [];
    if (roomId) {
      const placed = placePeople(plan.location, roomId, world.cast, () => '', { name: world.user, position: world.userPosition, was: world.userWas }), names = new Map(placed.drawn.map(person => [person.id, person.kind === 'user' ? world.user || 'the player' : person.name]));
      together = placed.together.map(group => ({ names: group.ids.map(id => names.get(id)).filter(Boolean), on: group.on })).filter(group => group.names.length > 1);
    }
    const said = [...list.slice(-2)].reverse().find((message, at) => message?.is_user && list.length - 1 - at !== skip)?.mes ?? '';
    return roomsPrompt({ here, where: room?.name ?? '', together, named: roomsNamed(said, place.building, room), known: place.building.rooms.filter(item => item !== room && item.record).map(item => item.record), outside: bare && isDescribed(here) ? at.name : '' });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: scope => roomsOn(values(scope)), write: promptFor });
  return {
    // Room updates in the active transcript, for the workspace and the pop-up.
    read: () => ({ replies: read(getContext().chat) }),
    refresh: slot.refresh,
    dispose: slot.dispose,
  };
}
