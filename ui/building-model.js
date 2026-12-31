// Saved schematic geometry and independent scene records. Reading the location
// from the World State lives in building-track.js, which also sketches unsaved buildings.

import { PIECES } from './building-pieces.js';
import { groundOf, isObstacle } from './building-ways.js';
import { SHAPE_KINDS, SHAPE_PLACES, boxInShape, cutsOf, insideShape, isOnWall, wallSpans } from './building-shapes.js';

const metadata = entries => Object.freeze(entries.map(entry => Object.freeze(entry)));
export const FURNITURE_TYPES = metadata(PIECES.map(({ id, label }) => ({ id, label })));
// People can stand on what lies flat and under what hangs on a wall; everything else is kept
// clear when people are placed.
export const WALKABLE_FURNITURE = Object.freeze(new Set(PIECES.filter(item => item.flat || item.where === 'hang').map(item => item.id)));
export const ROOM_KINDS = metadata([{ id: 'room', label: 'Room' }, { id: 'hall', label: 'Hallway' }]);
export const FLOOR_TYPES = metadata([
  { id: 'wood', label: 'Wood' }, { id: 'carpet', label: 'Carpet' }, { id: 'tile', label: 'Tile' },
  { id: 'stone', label: 'Stone' }, { id: 'marble', label: 'Marble' },
]);
// Floors of a building: 1 is the ground floor, 2 the floor above it, -1 the
// basement. There is no floor 0. A room without a floor is on the 1st.
export const LEVEL_RANGE = Object.freeze({ lowest: -5, highest: 60 });
export const levelOf = room => Number.isInteger(room?.level) && room.level !== 0 ? room.level : 1;
export const levelsOf = location => [...new Set((location?.rooms || []).map(levelOf))].sort((a, b) => a - b);
// "Ground floor" is what the World State's location line calls the first one. A story that
// has a first floor above it (trackPlaces finds out) counts the others from there.
let countedFromAbove = false;
export const nameFloors = fromAbove => { countedFromAbove = !!fromAbove; };
export function levelName(floor) {
  if (floor === 1) return 'Ground floor';
  const level = countedFromAbove && floor > 1 ? floor - 1 : floor;
  if (level < 0) return level === -1 ? 'Basement' : `Basement ${-level}`;
  const tens = level % 100, ending = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][level % 10] || 'th';
  return `${level}${ending} floor`;
}
export const BUILDING_LIMITS = Object.freeze({
  locations: 24, rooms: 40, openings: 160, furniture: 640, occupants: 60,
  dimension: 240, minBuildingDimension: 2, minRoomDimension: 1,
  minObjectDimension: 0.2, totalChars: 2000000,
});
export const LOCATION_PACK_FORMAT = 'radiance-building-layouts';

const clone = value => structuredClone(value);
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const reserved = new Set(['__proto__', 'prototype', 'constructor']);
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value) && !reserved.has(value);
const furnitureTypes = new Set(FURNITURE_TYPES.map(item => item.id));
const floorTypes = new Set(FLOOR_TYPES.map(item => item.id));
const walls = new Set(['north', 'east', 'south', 'west']);
const rotations = new Set([0, 90, 180, 270]);
const personKinds = new Set(['user', 'known', 'unknown']);
const EPSILON = 1e-8;
const outside = () => ({ mode: 'outside', locationId: '', roomId: '', occupants: [] });

function invalid(message, strict) { if (strict) throw new TypeError(message); }
// Messages name the building, the record and the field, never internal paths.
const FIELD_NAMES = Object.freeze({ x: 'left position (X)', y: 'top position (Y)', width: 'width', height: 'height', offset: 'offset along the wall', revision: 'revision', name: 'name', description: 'description', roomId: 'room ID', id: 'ID' });
const WALL_NAMES = Object.freeze({ north: 'top wall', east: 'right wall', south: 'bottom wall', west: 'left wall' });
const the = (at, key) => `${at}: the ${FIELD_NAMES[key] || key}`;
const shortName = value => { const text = typeof value === 'string' ? value.trim() : ''; return text.length > 40 ? text.slice(0, 39) + '…' : text; };
function string(value, fallback, label, strict, max = 80) {
  if (typeof value !== 'string') { invalid(`${label} must be text.`, strict); return fallback; }
  if (value.length > max) invalid(`${label} is limited to ${max} characters.`, strict);
  return value.slice(0, max).trim();
}
function textField(record, key, fallback, at, strict, max = 80) {
  return own(record, key) ? string(record[key], fallback, the(at, key), strict, max) : fallback;
}
function requiredName(record, at, strict) {
  const result = textField(record, 'name', '', at, strict);
  if (!result) invalid(`${at}: the name is empty.`, strict);
  return result;
}
function identifier(value, label, strict) {
  if (!safeId(value)) { invalid(`${label} must be up to 80 letters, numbers, - or _.`, strict); return ''; }
  return value;
}
function number(value, min, max, label, strict) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    invalid(`${label} must be a number from ${min} to ${max}.`, strict);
    return NaN;
  }
  return value;
}
function records(value, maximum, label, noun, plural, strict, clean, nameOf = item => item.name) {
  if (!Array.isArray(value)) { invalid(`${label}: the ${plural} can't be read.`, strict); return []; }
  if (value.length > maximum) invalid(`${label} can hold at most ${maximum} ${plural}.`, strict);
  const result = [], ids = new Set();
  value.slice(0, maximum).forEach((item, index) => {
    const name = isRecord(item) ? shortName(nameOf(item)) : '';
    const at = `${label}, ${noun} ${index + 1}${name ? ` (${name})` : ''}`;
    if (!isRecord(item)) { invalid(`${at}: this entry can't be read.`, strict); return; }
    const id = identifier(item.id, the(at, 'id'), strict);
    if (!id) return;
    if (ids.has(id)) { invalid(`${at}: its ID is used twice.`, strict); return; }
    const entry = clean(item, at, result);
    if (entry) { ids.add(id); result.push(entry); }
  });
  return result;
}
function finite(...values) { return values.every(Number.isFinite); }
function contained(x, y, width, height, parent) {
  return x >= 0 && y >= 0 && x + width <= parent.width + EPSILON && y + height <= parent.height + EPSILON;
}
function intersects(a, b) {
  return a.x < b.x + b.width - EPSILON && a.x + a.width > b.x + EPSILON
    && a.y < b.y + b.height - EPSILON && a.y + a.height > b.y + EPSILON;
}
function intervalOverlap(a, b) {
  return a.offset < b.offset + b.width - EPSILON && a.offset + a.width > b.offset + EPSILON;
}

function normalizeLocation(item, at, strict) {
  const id = item.id, name = requiredName(item, at, strict), place = name || at;
  const width = number(item.width, BUILDING_LIMITS.minBuildingDimension, BUILDING_LIMITS.dimension, the(at, 'width'), strict);
  const height = number(item.height, BUILDING_LIMITS.minBuildingDimension, BUILDING_LIMITS.dimension, the(at, 'height'), strict);
  let revision = own(item, 'revision') ? number(item.revision, 1, 1000000, the(at, 'revision'), strict) : 1;
  if (!Number.isInteger(revision)) { invalid(`${the(at, 'revision')} must be a whole number.`, strict); revision = 1; }
  if (!name || !finite(width, height)) return null;
  const rooms = records(item.rooms, BUILDING_LIMITS.rooms, place, 'room', 'rooms', strict, (room, roomAt, accepted) => {
    const roomName = requiredName(room, roomAt, strict);
    const result = {
      id: room.id, name: roomName,
      x: number(room.x, 0, width, the(roomAt, 'x'), strict),
      y: number(room.y, 0, height, the(roomAt, 'y'), strict),
      width: number(room.width, BUILDING_LIMITS.minRoomDimension, width, the(roomAt, 'width'), strict),
      height: number(room.height, BUILDING_LIMITS.minRoomDimension, height, the(roomAt, 'height'), strict),
    };
    if (!roomName || !finite(result.x, result.y, result.width, result.height)) return null;
    // Optional: a hallway (open to other hallways) and a chosen floor. Absent means a room with an automatic floor.
    if (own(room, 'kind') && room.kind !== 'room') {
      if (room.kind === 'hall') result.kind = 'hall';
      else invalid(`${roomAt}: choose a room or a hallway.`, strict);
    }
    if (own(room, 'floor') && room.floor !== '' && room.floor !== 'auto') {
      if (floorTypes.has(room.floor)) result.floor = room.floor;
      else invalid(`${roomAt}: choose a supported floor.`, strict);
    }
    // Optional: the color of its carpet, as the story gives it.
    if (own(room, 'tone') && /^#[0-9A-F]{6}$/u.test(room.tone)) result.tone = room.tone;
    // Optional: which floor of the building the room is on, and whether the story has yet to see it.
    if (own(room, 'level') && room.level !== 1 && room.level !== null) {
      if (Number.isInteger(room.level) && room.level !== 0 && room.level >= LEVEL_RANGE.lowest && room.level <= LEVEL_RANGE.highest) result.level = room.level;
      else invalid(`${roomAt}: choose a floor from ${levelName(LEVEL_RANGE.lowest)} to the ${levelName(LEVEL_RANGE.highest)}.`, strict);
    }
    if (own(room, 'unexplored') && room.unexplored !== false) {
      if (room.unexplored === true) result.unexplored = true;
      else invalid(`${roomAt}: a room is either explored or not.`, strict);
    }
    // Optional: a shape other than a rectangle, and the corner or wall it is about.
    if (own(room, 'shape') && room.shape !== null && room.shape?.kind !== 'rectangle') {
      if (isRecord(room.shape) && SHAPE_KINDS.includes(room.shape.kind) && (room.shape.at === undefined || SHAPE_PLACES.includes(room.shape.at))) result.shape = { kind: room.shape.kind, ...(room.shape.at ? { at: room.shape.at } : {}) };
      else invalid(`${roomAt}: choose a supported room shape.`, strict);
    }
    // Set by hand (own), and the things of the story somebody took off the plan by hand.
    if (room.own === true) result.own = true;
    if (typeof room.told === 'string' && /^[0-9a-z]{1,12}$/.test(room.told)) result.told = room.told;
    if (Array.isArray(room.gone)) { const gone = room.gone.filter(key => typeof key === 'string' && key).map(key => key.slice(0, 80)).slice(0, 60); if (gone.length) result.gone = gone; }
    if (!contained(result.x, result.y, result.width, result.height, { width, height })) {
      invalid(`${roomAt} must fit inside the building.`, strict); return null;
    }
    const blocking = accepted.find(other => levelOf(other) === levelOf(result) && intersects(result, other));
    if (blocking) {
      invalid(`${roomName} and ${blocking.name} overlap. Rooms may share a wall but cannot overlap: move or resize one of them.`, strict); return null;
    }
    return result;
  });
  // A repaired copy leaves such a building out: it could not be saved again.
  if (!rooms.length) { invalid('Keep at least one room in a saved building. Resize or rename its final room instead.', strict); return null; }
  const byId = new Map(rooms.map(room => [room.id, room]));
  const openingName = opening => `${opening.type === 'window' ? 'window' : 'door'}${byId.has(opening.roomId) ? ' in ' + byId.get(opening.roomId).name : ''}`;
  const openings = records(item.openings, BUILDING_LIMITS.openings, place, 'door or window', 'doors and windows', strict, (opening, openingAt, accepted) => {
    const roomId = identifier(opening.roomId, the(openingAt, 'roomId'), strict), room = byId.get(roomId);
    if (!room) { invalid(`${openingAt}: its room is not in this building.`, strict); return null; }
    if (!['door', 'window'].includes(opening.type) || !walls.has(opening.wall)) {
      invalid(`${openingAt}: choose a door or a window, and one of the four walls.`, strict); return null;
    }
    const wallSize = ['north', 'south'].includes(opening.wall) ? room.width : room.height;
    const result = {
      id: opening.id, roomId, type: opening.type, wall: opening.wall,
      offset: number(opening.offset, 0, wallSize, the(openingAt, 'offset'), strict),
      width: number(opening.width, BUILDING_LIMITS.minObjectDimension, wallSize, the(openingAt, 'width'), strict),
    };
    // What the story said of it: where a door leads, how a window looks.
    if (typeof opening.note === 'string' && opening.note.trim()) result.note = opening.note.trim().slice(0, 120);
    if (!finite(result.offset, result.width)) return null;
    if (result.offset + result.width > wallSize + EPSILON) {
      invalid(`${openingAt}: the ${opening.type} must fit along the ${WALL_NAMES[opening.wall]} of ${room.name}.`, strict); return null;
    }
    if (accepted.some(other => other.roomId === roomId && other.wall === result.wall && intervalOverlap(result, other))) {
      invalid(`${openingAt}: it overlaps another door or window on the same wall.`, strict); return null;
    }
    return result;
  }, openingName);
  const furniture = records(item.furniture, BUILDING_LIMITS.furniture, place, 'furnishing', 'furnishings', strict, (entry, entryAt) => {
    const roomId = identifier(entry.roomId, the(entryAt, 'roomId'), strict), room = byId.get(roomId);
    if (!room) { invalid(`${entryAt}: its room is not in this building.`, strict); return null; }
    if (!furnitureTypes.has(entry.type)) { invalid(`${entryAt}: choose a supported furniture type.`, strict); return null; }
    const entryName = requiredName(entry, entryAt, strict), rotation = own(entry, 'rotation') ? entry.rotation : 0;
    if (!rotations.has(rotation)) { invalid(`${entryAt}: the facing must be 0, 90, 180 or 270 degrees.`, strict); return null; }
    const result = {
      id: entry.id, roomId, type: entry.type, name: entryName,
      x: number(entry.x, 0, room.width, the(entryAt, 'x'), strict),
      y: number(entry.y, 0, room.height, the(entryAt, 'y'), strict),
      width: number(entry.width, BUILDING_LIMITS.minObjectDimension, room.width, the(entryAt, 'width'), strict),
      height: number(entry.height, BUILDING_LIMITS.minObjectDimension, room.height, `${entryAt}: the depth`, strict), rotation,
    };
    // Which thing of the story it is, where that said it stands, whose it is, and whether it was set by hand.
    for (const [name, max] of [['key', 80], ['place', 120], ['by', 80], ['note', 120]]) if (typeof entry[name] === 'string' && entry[name].trim()) result[name] = entry[name].trim().slice(0, max);
    if (entry.left === true) result.left = true;
    if (entry.own === true) result.own = true;
    if (entry.decor === true) result.decor = true;
    if (!entryName || !finite(result.x, result.y, result.width, result.height)) return null;
    if (!contained(result.x, result.y, result.width, result.height, room)) {
      invalid(`${entryAt} must fit inside ${room.name}. Move or resize it first.`, strict); return null;
    }
    return result;
  });
  return { id, name, description: textField(item, 'description', '', at, strict, 800), width, height, revision, ...(typeof item.edited === 'boolean' ? { edited: item.edited } : {}), rooms, openings, furniture };
}

export function normalizeBuildingLocations(value, { strict = false } = {}) {
  const result = records(value, BUILDING_LIMITS.locations, 'Building Layout', 'saved location', 'saved locations', strict,
    (location, at) => normalizeLocation(location, at, strict));
  if (JSON.stringify(result).length > BUILDING_LIMITS.totalChars) {
    invalid('The saved location collection is too large. Export a smaller collection.', strict);
    return [];
  }
  return result;
}

// Doors and windows on one physical wall are checked across rooms when an edit
// adds them. Older saves that already hold such a pair still open.
function wallSegment(location, opening) {
  const room = location?.rooms.find(item => item.id === opening.roomId);
  if (!room) return null;
  const horizontal = opening.wall === 'north' || opening.wall === 'south';
  const fixed = opening.wall === 'north' ? room.y : opening.wall === 'south' ? room.y + room.height : opening.wall === 'west' ? room.x : room.x + room.width;
  const start = (horizontal ? room.x : room.y) + opening.offset;
  return { opening, room, horizontal, fixed, start, end: start + opening.width };
}
export function openingConflicts(location) {
  const segments = (location?.openings || []).map(opening => wallSegment(location, opening)).filter(Boolean), result = [];
  for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
    const a = segments[i], b = segments[j];
    if (a.room.id === b.room.id || levelOf(a.room) !== levelOf(b.room) || a.horizontal !== b.horizontal || Math.abs(a.fixed - b.fixed) > EPSILON) continue;
    if (a.start < b.end - EPSILON && b.start < a.end - EPSILON) result.push({ key: [a.opening.id, b.opening.id].sort().join(' '), message: `The ${a.opening.type} in ${a.room.name} overlaps the ${b.opening.type} in ${b.room.name} on their shared wall. Add a shared door or window once, to either room.` });
  }
  return result;
}
export function checkNewOpeningConflicts(before, after) {
  const known = new Set(openingConflicts(before).map(item => item.key));
  const added = openingConflicts(after).find(item => !known.has(item.key));
  if (added) throw new TypeError(added.message);
}

function userAt(room, ids = new Set()) {
  let id = 'self', suffix = 2;
  while (ids.has(id)) id = `self_${suffix++}`;
  return { id, name: '{user}', kind: 'user', color: '#6EA8F5', roomId: room.id, x: room.width / 2, y: room.height / 2 };
}
function coordinate(value, maximum, label, roomName, strict, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    invalid(`${label} must be a number.`, strict); return fallback;
  }
  if (value < 0 || value > maximum) invalid(`${label} must fit inside ${roomName}.`, strict);
  return Math.max(0, Math.min(maximum, value));
}
export function normalizeBuildingScene(value, locations, { strict = false } = {}) {
  if (!isRecord(value)) { invalid('The building scene can\'t be read.', strict); return outside(); }
  if (!['inside', 'outside'].includes(value.mode)) { invalid('The building scene must be inside or outside.', strict); return outside(); }
  // A scene can never carry active positions into the outside state.
  if (value.mode === 'outside') return outside();
  const locationId = identifier(value.locationId, 'The building scene: the building', strict);
  const location = Array.isArray(locations) ? locations.find(item => item.id === locationId) : null;
  if (!location) { invalid('The indoor scene must refer to a saved building.', strict); return outside(); }
  if (!location.rooms.length) { invalid('Add a room before entering this building.', strict); return outside(); }
  let current = location.rooms.find(room => room.id === value.roomId);
  if (!current) { invalid('The indoor scene must refer to a room in this building.', strict); current = location.rooms[0]; }
  const byId = new Map(location.rooms.map(room => [room.id, room]));
  let hasUser = false;
  const occupants = records(value.occupants ?? [], BUILDING_LIMITS.occupants, 'People in the building', 'person', 'people', strict, (person, at) => {
    if (!personKinds.has(person.kind)) { invalid(`${at}: the identity must be you, a known character or an unknown person.`, strict); return null; }
    let name = textField(person, 'name', person.kind === 'unknown' ? 'Unknown' : '', at, strict);
    if (!name) { if (person.kind === 'unknown') name = 'Unknown'; else { invalid(`${at}: the name is empty.`, strict); return null; } }
    const color = typeof person.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(person.color) ? person.color.toUpperCase() : '';
    if (!color) { invalid(`${at}: the marker color must be a six-digit hex color, such as #D97878.`, strict); return null; }
    const isUser = person.kind === 'user';
    if (isUser && hasUser) { invalid('Only one person can be your own marker.', strict); return null; }
    let room = byId.get(person.roomId), recenter = false;
    if (isUser && person.roomId !== current.id) {
      invalid('Your marker must be in the current room.', strict); room = current; recenter = true;
    }
    if (!room) { invalid(`${at}: its room is not in this building.`, strict); return null; }
    if (isUser) hasUser = true;
    return {
      id: person.id, name, kind: person.kind, color, roomId: room.id,
      x: recenter ? room.width / 2 : coordinate(person.x, room.width, the(at, 'x'), room.name, strict, room.width / 2),
      y: recenter ? room.height / 2 : coordinate(person.y, room.height, the(at, 'y'), room.name, strict, room.height / 2),
    };
  }, person => person.kind === 'user' && person.name === '{user}' ? 'you' : person.name);
  if (!hasUser) {
    if (occupants.length >= BUILDING_LIMITS.occupants) {
      invalid(`Keep one of the ${BUILDING_LIMITS.occupants} places in the scene for your own marker.`, strict);
      occupants.pop();
    }
    occupants.unshift(userAt(current, new Set(occupants.map(person => person.id))));
  }
  return { mode: 'inside', locationId: location.id, roomId: current.id, occupants };
}

// People are drawn true to size, one grid unit (half a meter) across. New spots keep their
// centres PERSON_SPACING apart and some way in from the walls. A crowded room may
// pack people down to MIN_PERSON_SPACING, where markers still do not cover each
// other; past that the room is full. This holds across shared walls too.
export const PERSON_SPACING = 1.3;
export const MIN_PERSON_SPACING = 1.02;
const WALL_CLEARANCE = .75, MIN_WALL_CLEARANCE = .55, FURNITURE_MARGIN = .4, SEARCH_STEP = .5, FINE_STEP = .25;
const round2 = value => Math.round(value * 100) / 100;
const inset = (size, comfortable = true) => Math.min(comfortable ? WALL_CLEARANCE : MIN_WALL_CLEARANCE, size / 2);
function absolute(location, person) {
  const room = location.rooms.find(item => item.id === person.roomId);
  return room ? { x: room.x + person.x, y: room.y + person.y, level: levelOf(room) } : null;
}
// People on different floors are never in each other's way.
const apart = (a, b) => a.level !== b.level ? Infinity : Math.hypot(a.x - b.x, a.y - b.y);
// Remembered per furniture list, so placing many people in a furnished room checks
// each floor spot against the furniture only once.
const furnitureMemo = new WeakMap();
function furnitureCheck(location, roomId) {
  let rooms = furnitureMemo.get(location.furniture);
  if (!rooms) furnitureMemo.set(location.furniture, rooms = new Map());
  if (!rooms.has(roomId)) {
    const pieces = location.furniture.filter(item => item.roomId === roomId && !WALKABLE_FURNITURE.has(item.type)), seen = new Map(), room = location.rooms.find(item => item.id === roomId), ground = room && pieces.length ? groundOf(room) : null;
    // Nobody stands where nobody can walk to.
    for (const item of ground ? pieces : []) if (isObstacle(item.type)) ground.add(item.real ?? item);
    rooms.set(roomId, point => {
      const key = Math.round(point.x * 100) * 1e6 + Math.round(point.y * 100);
      if (!seen.has(key)) seen.set(key, pieces.every(item => point.x < item.x - FURNITURE_MARGIN || point.x > item.x + item.width + FURNITURE_MARGIN || point.y < item.y - FURNITURE_MARGIN || point.y > item.y + item.height + FURNITURE_MARGIN) && (!ground || ground.canReach(point.x, point.y)));
      return seen.get(key);
    });
  }
  return rooms.get(roomId);
}
// Whether any spot in the room is clear of furniture at all; if not, skip looking.
const floorMemo = new WeakMap();
function hasOpenFloor(location, room) {
  let rooms = floorMemo.get(location.furniture);
  if (!rooms) floorMemo.set(location.furniture, rooms = new Map());
  if (!rooms.has(room.id)) rooms.set(room.id, !!nearestSpot(room, { x: room.width / 2, y: room.height / 2 }, furnitureCheck(location, room.id), WALL_CLEARANCE, SEARCH_STEP));
  return rooms.get(room.id);
}
const clearOfFurniture = (location, roomId, point) => furnitureCheck(location, roomId)(point);
// The grid point nearest `start` that `accept`s, searched in square rings outward
// so a free spot close by is found without scanning the whole room.
function nearestSpot(room, start, fits, clearance, step) {
  const accept = room.shape ? point => insideShape(room, point.x, point.y, clearance) && fits(point) : fits;
  const lowX = Math.min(clearance, room.width / 2), lowY = Math.min(clearance, room.height / 2);
  const highX = room.width - lowX, highY = room.height - lowY;
  const from = { x: Math.min(highX, Math.max(lowX, start.x)), y: Math.min(highY, Math.max(lowY, start.y)) };
  if (accept(from)) return from;
  const columns = Math.floor((highX - lowX) / step + EPSILON), rows = Math.floor((highY - lowY) / step + EPSILON);
  const gx = Math.round((from.x - lowX) / step), gy = Math.round((from.y - lowY) / step);
  let best = null, bestDistance = Infinity;
  const consider = (i, j) => {
    if (i < 0 || j < 0 || i > columns || j > rows) return;
    const point = { x: lowX + i * step, y: lowY + j * step }, distance = Math.hypot(point.x - from.x, point.y - from.y);
    if (distance < bestDistance - EPSILON && accept(point)) { best = point; bestDistance = distance; }
  };
  const last = Math.max(gx, columns - gx, gy, rows - gy);
  for (let ring = 0; ring <= last && (ring - .5) * step <= bestDistance; ring++) {
    if (!ring) { consider(gx, gy); continue; }
    for (let i = gx - ring; i <= gx + ring; i++) { consider(i, gy - ring); consider(i, gy + ring); }
    for (let j = gy - ring + 1; j < gy + ring; j++) { consider(gx - ring, j); consider(gx + ring, j); }
  }
  return best;
}
// The nearest spot to `target` in a room that is clear of `others`, the walls
// and (unless asked otherwise) furniture. A crowded room packs people closer;
// null means the room is full.
export function findFreeSpot(location, roomId, target, others = [], { avoidFurniture = true } = {}) {
  const room = location?.rooms.find(item => item.id === roomId);
  if (!room) return null;
  const start = { x: Number.isFinite(target?.x) ? target.x : room.width / 2, y: Number.isFinite(target?.y) ? target.y : room.height / 2 };
  const placed = others.map(person => absolute(location, person)).filter(point => point?.level === levelOf(room)).map(point => ({ x: point.x - room.x, y: point.y - room.y }));
  const spaced = gap => point => placed.every(other => Math.hypot(other.x - point.x, other.y - point.y) >= gap - EPSILON);
  const roomy = spaced(PERSON_SPACING), clear = furnitureCheck(location, room.id);
  const pick = (avoidFurniture && hasOpenFloor(location, room) && nearestSpot(room, start, point => clear(point) && roomy(point), WALL_CLEARANCE, SEARCH_STEP))
    || (avoidFurniture && nearestSpot(room, start, point => clear(point) && spaced(MIN_PERSON_SPACING)(point), MIN_WALL_CLEARANCE, FINE_STEP))
    || nearestSpot(room, start, roomy, WALL_CLEARANCE, SEARCH_STEP)
    || nearestSpot(room, start, spaced(MIN_PERSON_SPACING), MIN_WALL_CLEARANCE, FINE_STEP);
  return pick ? { x: round2(pick.x), y: round2(pick.y) } : null;
}
// Evenly spaced spots filling a room, for when people no longer fit one at a time
// (the first person may be standing in the middle). Null when even these are too few.
function packedSpots(room, count) {
  for (const [clearance, gap] of [[WALL_CLEARANCE, PERSON_SPACING], [MIN_WALL_CLEARANCE, MIN_PERSON_SPACING]]) {
    const axis = size => {
      const low = Math.min(clearance, size / 2), usable = size - 2 * low, slots = Math.floor(usable / gap + EPSILON) + 1;
      return Array.from({ length: slots }, (_, index) => slots === 1 ? size / 2 : low + index * usable / (slots - 1));
    };
    const xs = axis(room.width), ys = axis(room.height);
    const spots = ys.flatMap(y => xs.map(x => ({ x: round2(x), y: round2(y) }))).filter(spot => insideShape(room, spot.x, spot.y, MIN_WALL_CLEARANCE));
    if (spots.length >= count) return spots;
  }
  return null;
}
// Spreads people who would cover each other or stand on a wall. Everyone else
// keeps their spot; `movers` (id -> { avoidFurniture }) are placed last, at the
// nearest free spot to where they were sent. Returns the scene, who else moved,
// and anyone who could not be given a spot because their room is full.
export function settleOccupants(location, scene, movers = {}) {
  if (!location || scene?.mode !== 'inside') return { scene, moved: [], unplaced: [] };
  const moving = person => own(movers, person.id);
  const order = [...scene.occupants.filter(person => !moving(person)), ...scene.occupants.filter(moving)];
  const settled = [], moved = [], unplaced = [], byId = new Map();
  for (const person of order) {
    const room = location.rooms.find(item => item.id === person.roomId);
    if (!room) { byId.set(person.id, person); continue; }
    const avoidFurniture = moving(person) ? movers[person.id]?.avoidFurniture !== false : true;
    const comfortable = moving(person), mx = inset(room.width, comfortable), my = inset(room.height, comfortable), here = absolute(location, person);
    const gap = comfortable ? PERSON_SPACING : MIN_PERSON_SPACING;
    const free = person.x >= mx - EPSILON && person.x <= room.width - mx + EPSILON && person.y >= my - EPSILON && person.y <= room.height - my + EPSILON && insideShape(room, person.x, person.y, .3)
      && settled.every(other => { return apart(absolute(location, other), here) >= gap - EPSILON; })
      && (!moving(person) || !avoidFurniture || clearOfFurniture(location, room.id, person));
    let next = person;
    if (!free) {
      const spot = findFreeSpot(location, room.id, person, settled, { avoidFurniture });
      const roommates = spot ? [] : settled.filter(other => other.roomId === room.id), slots = spot ? null : packedSpots(room, roommates.length + 1);
      if (spot) next = { ...person, ...spot };
      else if (!slots) unplaced.push(person);
      else {
        // Re-space everyone in the room on an even grid, each taking the slot nearest them.
        const take = who => { let best = 0; slots.forEach((slot, index) => { if (Math.hypot(slot.x - who.x, slot.y - who.y) < Math.hypot(slots[best].x - who.x, slots[best].y - who.y)) best = index; }); return slots.splice(best, 1)[0]; };
        for (const mate of roommates) {
          const placedMate = { ...mate, ...take(mate) }, original = scene.occupants.find(item => item.id === mate.id);
          settled[settled.indexOf(mate)] = placedMate; byId.set(mate.id, placedMate);
          if (!moving(mate) && Math.hypot(placedMate.x - original.x, placedMate.y - original.y) > .01 && !moved.includes(original)) moved.push(original);
        }
        next = { ...person, ...take(person) };
      }
      if (next !== person && !moving(person) && Math.hypot(next.x - person.x, next.y - person.y) > .01) moved.push(person);
    }
    settled.push(next); byId.set(person.id, next);
  }
  return { scene: { ...scene, occupants: scene.occupants.map(person => byId.get(person.id) || person) }, moved, unplaced };
}

// Edits made by dragging or with the keyboard in edit mode. Each returns a new
// location (validate it as usual) or throws a message saying why it cannot fit.
const within = (value, low, high) => Math.min(high, Math.max(low, value));
function furnishingAt(location, id) {
  const item = location?.furniture.find(entry => entry.id === id);
  if (!item) throw new TypeError('That furnishing is no longer in this building.');
  return { item, room: location.rooms.find(entry => entry.id === item.roomId) };
}
function withFurnishing(location, id, change) {
  const next = clone(location);
  next.furniture = next.furniture.map(entry => entry.id === id ? { ...entry, ...change } : entry);
  return next;
}
// Moves a furnishing to (x, y) in `roomId`, kept inside that room.
export function placeFurniture(location, id, roomId, x, y) {
  const { item } = furnishingAt(location, id), room = location.rooms.find(entry => entry.id === roomId);
  if (!room) throw new TypeError('Drop furniture inside a room.');
  if (item.width > room.width + EPSILON || item.height > room.height + EPSILON) throw new TypeError(`${item.name} is too big for ${room.name}. Make it smaller first.`);
  return withFurnishing(location, id, { roomId, x: round2(within(x, 0, room.width - item.width)), y: round2(within(y, 0, room.height - item.height)) });
}
// Resizes from the top-left corner, kept inside the room.
export function resizeFurniture(location, id, width, height) {
  const { item, room } = furnishingAt(location, id), least = BUILDING_LIMITS.minObjectDimension;
  const w = round2(within(width, least, room.width - item.x)), h = round2(within(height, least, room.height - item.y));
  // Up to the walls its shape adds, one way or both.
  const [size] = [[w, h], [w, Math.min(h, item.height)], [Math.min(w, item.width), h], [Math.min(w, item.width), Math.min(h, item.height)]].filter(([a, b]) => boxInShape(room, { ...item, width: a, height: b }));
  return withFurnishing(location, id, { width: size?.[0] ?? w, height: size?.[1] ?? h });
}
// Turns a quarter clockwise around its middle: the footprint turns with it.
export function turnFurniture(location, id) {
  const { item, room } = furnishingAt(location, id), width = item.height, height = item.width;
  if (width > room.width + EPSILON || height > room.height + EPSILON) throw new TypeError(`There is no space to turn ${item.name} in ${room.name}. Make it smaller first.`);
  const middle = { x: item.x + item.width / 2, y: item.y + item.height / 2 };
  return withFurnishing(location, id, {
    width, height, rotation: (item.rotation + 90) % 360,
    x: round2(within(middle.x - width / 2, 0, room.width - width)), y: round2(within(middle.y - height / 2, 0, room.height - height)),
  });
}
// What a room's shape cuts off is not in the room. After an edit by hand, furniture that would stand
// there steps to the nearest place inside, and doors and windows slide onto what is left of their
// wall. before: the plan as it was; what the edit did not touch stays as it is.
export function settleShapes(before, after) {
  const next = clone(after), same = (a, b, names) => !!a && names.every(name => JSON.stringify(a[name] ?? null) === JSON.stringify(b[name] ?? null));
  for (const room of next.rooms) {
    if (!cutsOf(room).length) continue;
    const kept = same(before?.rooms.find(item => item.id === room.id), room, ['width', 'height', 'shape', 'kind']), mine = next.furniture.filter(item => item.roomId === room.id);
    const untouched = (list, item, names) => kept && same(list?.find(other => other.id === item.id), item, names);
    // The largest first: the small ones find a place beside them.
    for (const item of [...mine].sort((a, b) => b.width * b.height - a.width * a.height)) {
      if (boxInShape(room, item) || untouched(before?.furniture, item, ['roomId', 'x', 'y', 'width', 'height'])) continue;
      const solid = !WALKABLE_FURNITURE.has(item.type), blocked = spot => solid && mine.some(other => other !== item && !WALKABLE_FURNITURE.has(other.type) && intersects({ ...item, ...spot }, other));
      const fits = (width, height) => {
        const spots = [], steps = size => Array.from({ length: Math.floor(size / .25 + EPSILON) + 1 }, (_, n) => n * .25);
        for (const x of steps(room.width - width)) for (const y of steps(room.height - height)) if (boxInShape(room, { x, y, width, height })) spots.push({ x, y, far: Math.hypot(x - item.x, y - item.y) });
        spots.sort((a, b) => a.far - b.far);
        return spots.find(spot => !blocked(spot)) ?? spots[0];
      };
      // A rug is laid smaller where the shape leaves it less floor.
      const scale = [1, ...(solid ? [] : [.85, .7, .55, .4])].find(value => fits(item.width * value, item.height * value));
      if (!scale) throw new TypeError(`${item.name} does not fit into ${room.name} as it is shaped. Make it smaller, or move it to another room first.`);
      const spot = fits(item.width * scale, item.height * scale);
      Object.assign(item, { x: spot.x, y: spot.y, width: round2(item.width * scale), height: round2(item.height * scale) });
    }
    const openings = next.openings.filter(item => item.roomId === room.id).sort((a, b) => Number(b.type === 'door') - Number(a.type === 'door'));
    for (const opening of openings) {
      if (isOnWall(room, opening) || untouched(before?.openings, opening, ['roomId', 'wall', 'offset', 'width'])) continue;
      const others = openings.filter(item => item !== opening && item.wall === opening.wall && next.openings.includes(item));
      let spot = null;
      const spans = wallSpans(room, opening.wall), longest = Math.max(...spans.map(([from, to]) => to - from));
      for (const width of [opening.width, 1.2].map(size => round2(Math.min(size, opening.width, longest)))) {
        const spots = spans.filter(([from, to]) => to - from >= width - EPSILON).flatMap(([from, to]) => Array.from({ length: Math.floor((to - width - from) / .1 + EPSILON) + 1 }, (_, n) => round2(from + n * .1)).concat(round2(to - width))).sort((a, b) => Math.abs(a - opening.offset) - Math.abs(b - opening.offset));
        const offset = spots.find(at => !others.some(item => intervalOverlap(item, { offset: at, width })));
        if (offset !== undefined) { spot = { width, offset }; break; }
      }
      if (spot) Object.assign(opening, spot);
      // No wall is left for it: a window goes with its wall, a door has to be moved first.
      else if (opening.type === 'window') next.openings = next.openings.filter(item => item !== opening);
      else throw new TypeError(`A door of ${room.name} has no wall left with this shape. Move it to another wall first.`);
    }
  }
  return next;
}
// Slides a door or window along its own wall.
export function slideOpening(location, id, offset) {
  const opening = location?.openings.find(entry => entry.id === id), room = opening && location.rooms.find(entry => entry.id === opening.roomId);
  if (!opening || !room) throw new TypeError('That door or window is no longer in this building.');
  const next = clone(location), spots = wallSpans(room, opening.wall).map(([from, to]) => within(offset, from, Math.max(from, to - opening.width)));
  next.openings = next.openings.map(entry => entry.id === id ? { ...entry, offset: round2(spots.reduce((best, at) => Math.abs(at - offset) < Math.abs(best - offset) ? at : best)) } : entry);
  return next;
}

const room = (id, name, x, y, width, height) => ({ id, name, x, y, width, height });
const opening = (id, roomId, type, wall, offset, width) => ({ id, roomId, type, wall, offset, width });
const furnishing = (id, roomId, type, name, x, y, width, height, rotation = 0) => ({ id, roomId, type, name, x, y, width, height, rotation });
const sampleLocation = {
  id: 'willow_house', name: 'Willow House', description: 'An editable local example. The saved plan stays in place when you leave and return.', width: 28, height: 18, revision: 1,
  rooms: [
    room('lounge', 'Lounge', 0, 0, 12, 9), room('kitchen', 'Kitchen', 12, 0, 8, 9), room('study', 'Study', 20, 0, 8, 9),
    room('bedroom', 'Bedroom', 0, 9, 10, 9), room('hall', 'Hallway', 10, 9, 10, 9), room('bathroom', 'Bathroom', 20, 9, 8, 9),
  ],
  openings: [
    opening('lounge_window', 'lounge', 'window', 'north', 2, 4), opening('lounge_west_window', 'lounge', 'window', 'west', 3, 3),
    opening('lounge_kitchen', 'lounge', 'door', 'east', 5.5, 1.8), opening('lounge_hall', 'lounge', 'door', 'south', 10, 1.8),
    opening('kitchen_window', 'kitchen', 'window', 'north', 2.5, 3), opening('kitchen_hall', 'kitchen', 'door', 'south', 3, 1.8),
    opening('study_window', 'study', 'window', 'east', 2.5, 3), opening('study_kitchen', 'study', 'door', 'west', 5.5, 1.8),
    opening('bedroom_window', 'bedroom', 'window', 'south', 2, 4), opening('bedroom_hall', 'bedroom', 'door', 'east', 2.5, 1.8),
    opening('entry_door', 'hall', 'door', 'south', 4, 2), opening('bathroom_hall', 'bathroom', 'door', 'west', 2.5, 1.8),
    opening('bathroom_window', 'bathroom', 'window', 'east', 3, 2),
  ],
  furniture: [
    furnishing('lounge_sofa', 'lounge', 'sofa', 'Sofa', 1, 2, 4.2, 1.8),
    furnishing('lounge_rug', 'lounge', 'rug', 'Rug', 1, 3.6, 5.2, 4),
    furnishing('lounge_table', 'lounge', 'table', 'Coffee table', 2.2, 5, 2.6, 1.5),
    furnishing('lounge_chair', 'lounge', 'armchair', 'Armchair', 8.8, 2, 1.8, 1.8, 90),
    furnishing('lounge_plant', 'lounge', 'plant', 'Potted plant', 6.4, 2.1, 1, 1),
    furnishing('kitchen_counter', 'kitchen', 'counter', 'Kitchen counter', 0.7, 1.5, 1.2, 4, 90),
    furnishing('kitchen_table', 'kitchen', 'table', 'Dining table', 3.5, 3.5, 3, 2),
    furnishing('kitchen_chair_a', 'kitchen', 'chair', 'Dining chair', 4.4, 2.3, 1.1, 1),
    furnishing('kitchen_chair_b', 'kitchen', 'chair', 'Dining chair', 4.4, 5.7, 1.1, 1, 180),
    furnishing('study_desk', 'study', 'desk', 'Writing desk', 1.1, 2.5, 3.5, 1.7),
    furnishing('study_chair', 'study', 'chair', 'Desk chair', 2.3, 4.4, 1.3, 1.3, 180),
    furnishing('study_shelf', 'study', 'bookshelf', 'Bookshelf', 6.3, 5.1, 1.2, 3.4, 90),
    furnishing('bed', 'bedroom', 'bed', 'Bed', 2, 2, 4, 4.8),
    furnishing('bedside', 'bedroom', 'nightstand', 'Bedside cabinet', 6.4, 2.4, 1.2, 1.2),
    furnishing('wardrobe', 'bedroom', 'wardrobe', 'Wardrobe', 0.5, 1.8, 1.2, 4, 270),
    furnishing('hall_stairs', 'hall', 'stairs', 'Staircase', 1, 1.3, 2.8, 5.4, 90),
    furnishing('hall_console', 'hall', 'cabinet', 'Hall cabinet', 6.5, 5.8, 2.3, 1),
    furnishing('bath_counter', 'bathroom', 'counter', 'Washbasin counter', 1.1, 1.5, 4.6, 1.3),
    furnishing('bath_cabinet', 'bathroom', 'cabinet', 'Linen cabinet', 5.3, 5.8, 1.5, 1.5),
  ],
};
export const buildingDefaults = {
  // What the story said of its rooms, as it came along from an earlier chat (rooms-model.js).
  'buildingLayout.rooms': [],
  // The replies those records already hold, by key.
  'buildingLayout.absorbed': [],
  'buildingLayout.locations': normalizeBuildingLocations([sampleLocation], { strict: true }),
  'buildingLayout.scene': {
    mode: 'inside', locationId: 'willow_house', roomId: 'lounge',
    occupants: [
      { id: 'adam', name: 'Adam', kind: 'known', color: '#E88187', roomId: 'lounge', x: 6.1, y: 4.5 },
      { id: 'self', name: '{user}', kind: 'user', color: '#6EA8F5', roomId: 'lounge', x: 7.8, y: 6.7 },
      { id: 'unknown_1', name: 'Unknown', kind: 'unknown', color: '#BB96E8', roomId: 'lounge', x: 9.2, y: 4.5 },
    ],
  },
};

export function getBuildingLocations(state) {
  return normalizeBuildingLocations(state?.values && own(state.values, 'buildingLayout.locations')
    ? state.values['buildingLayout.locations'] : buildingDefaults['buildingLayout.locations']);
}
export function getBuildingScene(state) {
  const locations = getBuildingLocations(state);
  return normalizeBuildingScene(state?.values && own(state.values, 'buildingLayout.scene')
    ? state.values['buildingLayout.scene'] : buildingDefaults['buildingLayout.scene'], locations);
}
export function getActiveBuilding(state) {
  const scene = getBuildingScene(state);
  return scene.mode === 'inside' ? getBuildingLocations(state).find(location => location.id === scene.locationId) || null : null;
}
let sequence = 0;
export function createBuildingLocation(name, id = '') {
  return normalizeBuildingLocations([{
    id: id || `building_${Date.now().toString(36)}_${(++sequence).toString(36)}`,
    name, description: '', width: 24, height: 18, revision: 1,
    rooms: [room('main', 'Main room', 0, 0, 12, 9)], openings: [], furniture: [],
  }], { strict: true })[0];
}

export function makeLocationPack(locations) {
  return { format: LOCATION_PACK_FORMAT, schemaVersion: 1, locations: normalizeBuildingLocations(locations, { strict: true }) };
}
export function readLocationPack(payload) {
  if (!isRecord(payload) || payload.format !== LOCATION_PACK_FORMAT || payload.schemaVersion !== 1) {
    throw new TypeError('Choose a Radiance Within location pack (version 1).');
  }
  return normalizeBuildingLocations(payload.locations, { strict: true });
}
// An imported copy is named "Willow House (copy)"; the suffix is ignored when
// deciding whether an import is already saved, so re-importing stays a no-op.
const COPY_SUFFIX = /\s\(copy(?: \d+)?\)$/;
function fingerprint(location) {
  const sort = entries => entries.slice().sort((a, b) => a.id.localeCompare(b.id));
  // Copy names are cut to fit the name limit, so compare names at that length.
  return JSON.stringify({ name: location.name.replace(COPY_SUFFIX, '').slice(0, 66), description: location.description, width: location.width, height: location.height,
    rooms: sort(location.rooms), openings: sort(location.openings), furniture: sort(location.furniture) });
}
export function mergeLocationPack(existing, incoming) {
  const locations = normalizeBuildingLocations(existing, { strict: true });
  const imported = normalizeBuildingLocations(incoming, { strict: true });
  const ids = new Set(locations.map(location => location.id)), fingerprints = new Set(locations.map(fingerprint));
  const names = new Set(locations.map(location => location.name.toLocaleLowerCase()));
  let added = 0, skipped = 0;
  const renamed = [];
  for (const source of imported) {
    const signature = fingerprint(source);
    if (fingerprints.has(signature)) { skipped++; continue; }
    if (locations.length >= BUILDING_LIMITS.locations) throw new TypeError(`Keep at most ${BUILDING_LIMITS.locations} saved locations. Export or remove some before importing more.`);
    const location = clone(source);
    if (ids.has(location.id)) {
      const stem = location.id.slice(0, 65); let suffix = 2;
      do { location.id = `${stem}_copy_${suffix++}`; } while (ids.has(location.id));
    }
    // Two saved places with one name could not be told apart in a chat.
    if (names.has(location.name.toLocaleLowerCase())) {
      const base = location.name.replace(COPY_SUFFIX, '').slice(0, 66); let count = 1, name;
      do { name = `${base} (copy${count > 1 ? ' ' + count : ''})`; count++; } while (names.has(name.toLocaleLowerCase()));
      renamed.push({ from: location.name, to: name }); location.name = name;
    }
    locations.push(location); ids.add(location.id); names.add(location.name.toLocaleLowerCase()); fingerprints.add(signature); added++;
  }
  return { locations: normalizeBuildingLocations(locations, { strict: true }), added, skipped, renamed };
}
