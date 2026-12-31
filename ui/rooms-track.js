// Where the story has been, with what it said of each room: the World State's location lines
// (building-track.js) and the room lines of the replies (rooms-model.js) put together, and the plan
// of each building drawn from both. The page, the pop-up and the story's own instructions all read
// it here. Pure apart from a small cache of drawn sketches.
import { normalizeBuildingLocations } from './building-model.js';
import { refreshSaved } from './building-keep.js';
import { savedFor, savedRoomFor, setFloors, sketchBuilding, sketchRoomId, trackPlaces } from './building-track.js';
import { hasOutside } from './building-grounds.js';
import { layGrounds } from './building-site.js';
import { asFound, itemsNow, normalizeRooms, projectRooms, recordId } from './rooms-model.js';

const NOWHERE = Object.freeze({ tracking: false, requested: false, locationOff: false, location: '', latest: null, history: [], cast: [], away: [], user: '' });
const idFor = key => 'sketch_' + [...key].reduce((hash, char) => (Math.imul(hash, 31) + char.codePointAt(0)) >>> 0, 7).toString(36);
// The last drawn sketches, by everything they are drawn from.
const drawn = new Map();
function keep(key, make) {
  if (drawn.has(key)) { const found = drawn.get(key); drawn.delete(key); drawn.set(key, found); return found; }
  const made = make();
  drawn.set(key, made);
  if (drawn.size > 24) drawn.delete(drawn.keys().next().value);
  return made;
}
const looks = building => JSON.stringify([building.key, building.name, building.told ?? [], building.rooms.map(room => [room.name, room.level, room.record ? { ...room.record, at: 0 } : 0])]);

// world: what worldPlaces() gives. updates: the room lines of this chat's replies, oldest first.
// Returns trackPlaces()'s result with saved, records (one per room, by recordId), a `record` on
// every room that has one, and plan(building).
export function trackRooms(values, world, updates = []) {
  if (!world?.tracking) world = { ...NOWHERE, ...world, location: '', latest: null, history: [], cast: [] };
  const saved = normalizeBuildingLocations(values?.['buildingLayout.locations'] ?? []), base = normalizeRooms(values?.['buildingLayout.rooms']);
  // Rooms brought along from an earlier chat were there before this chat's first line.
  const earlier = world.history.length || world.location ? base.map(item => ({ index: -1, value: `${item.room}, ${item.building}`, at: { building: item.building, room: item.room, level: item.level } })) : [];
  const tracked = trackPlaces({ ...world, history: [...earlier, ...world.history] }, saved), list = Array.isArray(updates) ? updates : [], records = projectRooms(base, list, tracked, saved, values?.['buildingLayout.absorbed']);
  for (const building of tracked.buildings) if (building.outside) {
    const id = recordId(building, building.outside), record = records.get(id);
    if (record) { records.set(id, { ...record, last: building.outside.last }); building.outside.record = building === tracked.place.beside ? { ...record, items: itemsNow(record, world.away, world.cast.map(person => person.name)) } : record; }
  }
  for (const building of tracked.buildings) for (const room of building.rooms) {
    const id = recordId(building, room), record = records.get(id);
    if (!record) continue;
    // The floor goes along into a new chat, where two hallways are still two.
    records.set(id, { ...record, level: room.level, last: room.last });
    room.record = { ...record, level: room.level, items: room === tracked.place.room ? itemsNow(record, world.away, world.cast.map(person => person.name)) : record.items };
  }
  // A staircase or a cellar door in a room's lines tells of a floor the location lines never named.
  for (const building of tracked.buildings) {
    if (!building.rooms.some(room => room.record)) continue;
    const before = building.rooms.map(room => room.level);
    setFloors(building);
    for (const [at, room] of building.rooms.entries()) if (room.level !== before[at] && room.record) { room.record.level = room.level; const id = recordId(building, room), record = records.get(id); if (record) records.set(id, { ...record, level: room.level }); }
  }
  if (tracked.place.room) tracked.place.level = tracked.place.room.level;
  const plan = building => {
    if (!building) return null;
    const shown = { ...building, rooms: building.rooms.map(room => room.record ? { ...room, record: asFound(room.record) } : room) };
    const existing = savedFor(building, saved);
    if (existing) {
      const location = keep(looks(building) + JSON.stringify([existing.id, existing.revision, existing.edited, existing.name]) + existing.furniture.length + JSON.stringify(existing.rooms), () => refreshSaved(existing, shown));
      return { location, saved: true, roomOf: room => savedRoomFor(location, room)?.id || '' };
    }
    const sketch = keep(looks(building), () => sketchBuilding(shown, idFor(building.key)));
    return { location: sketch, saved: false, roomOf: room => sketchRoomId(sketch, room) };
  };
  // The ground around a building, as the story tells it or as such a place would have it.
  const grounds = building => {
    const record = asFound(building?.outside?.record) ?? null;
    if (!building || !hasOutside(building, record)) return null;
    const { location } = plan(building), around = [...building.setting ?? []].sort().join(', '), sky = /\b(?:snow\w*|blizzard)\b/iu.test(world.sky ?? '') ? 'snow' : /\b(?:autumn|fall)\b/iu.test(world.sky ?? '') ? 'autumn' : '';
    return keep(`outside/${JSON.stringify([building.key, location.name, location.rooms.map(room => [room.name, room.kind, room.level, room.x, room.y, room.width, room.height]), location.openings.map(item => [item.type, item.roomId, item.wall, item.offset, item.note]), around, sky, record && { ...record, at: 0, last: 0 }])}`, () => layGrounds(location, { record, around, sky }));
  };
  return { ...tracked, world, saved, records, plan, grounds };
}
