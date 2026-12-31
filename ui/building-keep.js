// Saved plans and the story. A plan nobody changed by hand follows the story like a sketch does. In
// one that was changed, everything set by hand stays as it was left (`own`), and only what the
// story put there is brought up to date: things added, moved, taken away, a room now described.
// Pure: returns new plans, writes nothing.
import { colorTold } from './building-furnish.js';
import { BUILDING_LIMITS, normalizeBuildingLocations } from './building-model.js';
import { pieceNamed } from './building-pieces.js';
import { LINED, farWall, floorTold, furnishAs, isDescribed, keyOf, openAs, toldStamp } from './building-rooms.js';
import { shapeFacing } from './building-shapes.js';
import { dressed, redrawBuilding, savedRoomFor } from './building-track.js';

export const STARTED = 'Started from the rooms the story visited.';
export const isUntouched = location => location.edited === false || location.edited === undefined && location.revision === 1 && String(location.description ?? '').startsWith(STARTED);
// Changed before plans knew what was changed: all of it counts as set by hand.
const isOlder = location => location.edited === undefined && !isUntouched(location);
const allOwn = location => { for (const item of [...location.rooms, ...location.furniture]) item.own = true; return location; };

// Marks what a change by hand did to a plan. before and next are the plan around that change.
export function markOwn(before, next) {
  const result = structuredClone(next);
  if (isOlder(before)) allOwn(result);
  result.edited = true;
  const pieceOf = new Map(before.furniture.map(item => [item.id, item])), PIECE = ['type', 'name', 'x', 'y', 'width', 'height', 'rotation', 'roomId'], ROOM = ['name', 'kind', 'x', 'y', 'width', 'height', 'floor', 'level'];
  for (const item of result.furniture) { const was = pieceOf.get(item.id); if (!was || PIECE.some(name => (was[name] ?? '') !== (item[name] ?? ''))) item.own = true; }
  const left = new Set(result.furniture.map(item => item.id)), doors = (location, id) => JSON.stringify(location.openings.filter(item => item.roomId === id).map(item => [item.id, item.type, item.wall, item.offset, item.width]).sort());
  for (const room of result.rooms) {
    const was = before.rooms.find(item => item.id === room.id), gone = before.furniture.filter(item => item.roomId === room.id && item.key && !left.has(item.id)).map(item => item.key);
    if (gone.length) room.gone = [...new Set([...room.gone ?? [], ...gone])].slice(-60);
    if (!was || ROOM.some(name => (was[name] ?? '') !== (room[name] ?? '')) || JSON.stringify(was.shape ?? null) !== JSON.stringify(room.shape ?? null) || doors(before, room.id) !== doors(result, room.id)) room.own = true;
  }
  return result;
}

const EPS = 1e-6, r2 = value => Math.round(value * 100) / 100;
// Gives a room the size the story told, from the wall its door is in, where nothing is in the way.
function resize(location, room, far, [w, h]) {
  const width = r2(w * 2), height = r2(h * 2), fixed = { north: 'south', south: 'north', east: 'west', west: 'east' }[far], turned = far === 'east' || far === 'west', [tw, th] = turned ? [height, width] : [width, height];
  const y = fixed === 'south' ? room.y + room.height - th : room.y, x = fixed === 'east' ? room.x + room.width - tw : room.x;
  const box = { x: r2(x), y: r2(y), width: tw, height: th };
  if (box.x < 0 || box.y < 0 || box.x + box.width > BUILDING_LIMITS.dimension || box.y + box.height > BUILDING_LIMITS.dimension) return false;
  if (location.rooms.some(other => other !== room && (other.level ?? 1) === (room.level ?? 1) && box.x < other.x + other.width - EPS && other.x < box.x + box.width - EPS && box.y < other.y + other.height - EPS && other.y < box.y + box.height - EPS)) return false;
  // Its doors keep their place in the building.
  for (const item of location.openings.filter(one => one.roomId === room.id)) {
    const flat = item.wall === 'north' || item.wall === 'south', long = flat ? tw : th, at = item.offset + (flat ? room.x - box.x : room.y - box.y);
    if (at < 0 || at + item.width > long) return false;
    item.offset = r2(at);
  }
  Object.assign(room, box);
  location.width = Math.max(location.width, box.x + box.width); location.height = Math.max(location.height, box.y + box.height);
  return true;
}
const freshId = (prefix, list) => { let n = list.length + 1; while (list.some(item => item.id === `${prefix}_${n}`)) n++; return `${prefix}_${n}`; };
function refreshRoom(location, room, record, older) {
  const byHand = older || room.own, stamp = toldStamp(record), whole = isDescribed(record);
  let moved = false;
  if (!byHand && stamp && room.told !== stamp) {
    const far = farWall(location, room), main = location.openings.find(item => item.roomId === room.id && item.type === 'door' && item.wall !== far);
    const kept = structuredClone(location);
    // Windows and further doors are told anew; the way in stays.
    location.openings = location.openings.filter(item => item.roomId !== room.id || item === main);
    if (record.size) resize(location, room, far, record.size);
    const shape = shapeFacing(record.shape, far), floor = record.floor ? floorTold(record.floor) : '';
    if (shape) room.shape = shape; else if (record.shape || record.size) delete room.shape;
    if (floor) { room.floor = floor; delete room.tone; if (floor === 'carpet' && colorTold(record.floor)) room.tone = colorTold(record.floor); }
    if (!openAs(location, room, record, BUILDING_LIMITS.openings)) for (const item of kept.openings.filter(one => one.roomId === room.id && one.type === 'window')) {
      const long = item.wall === 'north' || item.wall === 'south' ? room.width : room.height;
      if (item.offset + item.width <= long && !location.openings.some(one => one.roomId === room.id && one.wall === item.wall && one.offset < item.offset + item.width && item.offset < one.offset + one.width)) location.openings.push(item);
    }
    room.told = stamp; moved = true;
  }
  const gone = new Set(room.gone ?? []), mine = location.furniture.filter(item => item.roomId === room.id), rest = location.furniture.filter(item => item.roomId !== room.id), kept = [], // Shelves that go on around the room are several pieces of one name.
    several = item => !moved && LINED.has(pieceNamed(item.name)) && !(item.count > 1) ? mine.filter(piece => piece.key === keyOf(item) && (piece.place ?? '') === (item.place ?? '')).length : 0, open = record.items.map(item => ({ item, key: keyOf(item), need: Math.max(Math.min(16, item.count ?? 1), several(item)) })).filter(entry => !gone.has(entry.key));
  // What was set by hand comes first, and stands for the story's own thing of that name or kind.
  for (const piece of mine.filter(item => older || item.own)) {
    kept.push(moved ? { ...piece, x: r2(Math.min(piece.x, Math.max(0, room.width - piece.width))), y: r2(Math.min(piece.y, Math.max(0, room.height - piece.height))) } : piece);
    const entry = open.find(one => one.need && (piece.key ? one.key === piece.key : one.key === keyOf(piece))) ?? (piece.key ? null : open.find(one => one.need && pieceNamed(one.item.name) === piece.type && piece.type !== 'prop'));
    if (entry) entry.need--;
  }
  for (const piece of mine.filter(item => !older && !item.own)) {
    if (!piece.key) { if (!whole || piece.decor && !moved) kept.push(piece); continue; }
    const entry = open.find(one => one.need && one.key === piece.key);
    if (!entry || moved || (piece.place ?? '') !== (entry.item.place ?? '')) continue;
    entry.need--;
    const plain = { ...piece }, { item } = entry;
    for (const name of ['by', 'left', 'note']) delete plain[name];
    kept.push({ ...plain, ...(item.by ? { by: item.by } : {}), ...(item.left ? { left: true } : {}), ...(item.note ? { note: item.note } : {}) });
  }
  const missing = open.filter(entry => entry.need > 0).map(({ item, need }) => ({ ...item, count: need }));
  location.furniture = [...rest, ...kept];
  const add = list => { for (const piece of list) location.furniture.push({ id: freshId('item', location.furniture), roomId: room.id, ...piece }); }, spare = () => Math.max(0, BUILDING_LIMITS.furniture - location.furniture.length);
  if (missing.length) add(furnishAs(location, room, missing, Math.min(60, spare()), kept).furniture);
  // A room told anew has new walls to hang things on.
  if (moved && !byHand) add(dressed(location, room, record, location.furniture.filter(item => item.roomId === room.id), Math.min(18, spare())));
}
// The saved plan as the story has it now. building: the tracked one, whose rooms may have a record.
export function refreshSaved(location, building) {
  const told = building.rooms.filter(room => room.record);
  try {
    if (isUntouched(location)) return { ...redrawBuilding(location, building.rooms), revision: location.revision, edited: false };
    if (!told.length) return location;
    const next = structuredClone(location), older = isOlder(location);
    for (const item of told) { const room = savedRoomFor(next, item); if (room) refreshRoom(next, room, item.record, older); }
    return normalizeBuildingLocations([next], { strict: true })[0];
  } catch { return location; }
}
