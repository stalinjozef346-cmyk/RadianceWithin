// The floor plans drawn for buildings the story visits: hallways, doors,
// windows and furniture, and the drawing itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sketchBuilding, addRoomTo, redrawBuilding, furnishEmptyRooms, sketchRoomId } from '../extension/ui/building-track.js';
import { placePeople, otherRoom } from '../extension/ui/building-people.js';
import { roomType, floorFor, openingsAround, furnishRoom } from '../extension/ui/building-furnish.js';
import { pieceOf } from '../extension/ui/building-pieces.js';
import { FURNITURE_TYPES, FLOOR_TYPES, normalizeBuildingLocations, levelOf, levelsOf, levelName } from '../extension/ui/building-model.js';
import { readFloor, assignFloors, blueprintFor } from '../extension/ui/building-floors.js';
import { isPart } from '../extension/ui/building-plans.js';
import { furnitureArt, furnitureBody, floorPattern } from '../extension/ui/building-art.js';
import { renderBuildingDiagram } from '../extension/ui/building-diagram.js';

const plan = (name, rooms) => sketchBuilding({ name, rooms: rooms.map(room => typeof room === 'string' ? { name: room } : room) }, 'plan');
const seen = location => location.rooms.filter(room => !room.unexplored && room.kind !== 'hall');
const roomOf = (location, name) => location.rooms.find(room => room.name === name && !room.unexplored);
const KINDS = ['Guest Room', 'Kitchen', 'Forbidden Library', 'Dining Room', 'Bathhouse', "Roswaal's Office", 'Throne Room', 'Grand Ballroom', 'Chapel', 'Infirmary', 'Training Hall', 'Taproom', 'Wine Cellar', 'Entrance Hall', 'Landing', 'Greenhouse', 'Music Room', 'Parlor', 'Nursery', "Rem's room", 'Great Hall', 'Back Room'];
const rect = (location, item) => { const room = location.rooms.find(entry => entry.id === item.roomId); return { x: room.x + item.x, y: room.y + item.y, right: room.x + item.x + item.width, bottom: room.y + item.y + item.height }; };
const meet = (a, b, slack = 0) => a.x < b.right - slack && a.right > b.x + slack && a.y < b.bottom - slack && a.bottom > b.y + slack;

function checkPlan(location) {
  assert.deepEqual(normalizeBuildingLocations([location], { strict: true })[0], location, 'valid saved geometry');
  const solid = location.furniture.filter(item => !pieceOf(item.type).flat && !['hang', 'top'].includes(pieceOf(item.type).where));
  for (const [index, a] of solid.entries()) for (const b of solid.slice(index + 1)) {
    if (a.roomId !== b.roomId) continue;
    const pair = [a.type, b.type], tucked = (pair.includes('chair') || pair.includes('stool')) && (pair.includes('table') || pair.includes('desk'));
    assert.ok(!meet(rect(location, a), rect(location, b), tucked ? .25 : 0), `${a.name} and ${b.name} overlap in ${location.rooms.find(room => room.id === a.roomId).name}`);
  }
  for (const room of location.rooms) {
    const doors = openingsAround(location, room).filter(item => item.type === 'door');
    if (room.kind !== 'hall') assert.ok(doors.length, `${room.name} has a door`);
    for (const door of doors) {
      const deep = 1, way = door.wall === 'north' ? [door.offset, 0, door.width, deep] : door.wall === 'south' ? [door.offset, room.height - deep, door.width, deep] : door.wall === 'west' ? [0, door.offset, deep, door.width] : [room.width - deep, door.offset, deep, door.width];
      const zone = { x: room.x + way[0], y: room.y + way[1], right: room.x + way[0] + way[2], bottom: room.y + way[1] + way[3] };
      for (const item of solid.filter(entry => entry.roomId === room.id)) assert.ok(!meet(rect(location, item), zone), `${item.name} blocks a door of ${room.name}`);
    }
  }
}
// Rooms you can walk to from the front door through doors, open hallways and
// the stairs, which stand at the same place on every floor.
function reachable(location) {
  const total = new Set(), bays = location.rooms.filter(room => room.kind === 'hall' && roomType(room.name, 'hall') === 'stairs');
  for (const level of levelsOf(location)) {
    const on = { ...location, rooms: location.rooms.filter(room => levelOf(room) === level) }, ids = new Set(on.rooms.map(room => room.id));
    on.openings = location.openings.filter(item => ids.has(item.roomId));
    const bay = bays.find(room => levelOf(room) === level), door = on.openings.find(item => item.id === 'entrance');
    if (levelsOf(location).length > 1) { assert.ok(bay, `${levelName(level)} has stairs`); assert.deepEqual([bay.x, bay.y, bay.width, bay.height], [bays[0].x, bays[0].y, bays[0].width, bays[0].height], 'the stairs line up'); }
    if (level === 1) assert.ok(door, 'the front door is on the 1st floor'); else assert.ok(!door);
    for (const id of walk(on, bay?.id || door.roomId)) total.add(id);
  }
  return total;
}
function walk(location, from) {
  const touch = (a, b) => (Math.abs(a.x + a.width - b.x) < 1e-6 || Math.abs(b.x + b.width - a.x) < 1e-6) && a.y < b.y + b.height && b.y < a.y + a.height
    || (Math.abs(a.y + a.height - b.y) < 1e-6 || Math.abs(b.y + b.height - a.y) < 1e-6) && a.x < b.x + b.width && b.x < a.x + a.width;
  const linked = (a, b) => touch(a, b) && (a.kind === 'hall' && b.kind === 'hall' || openingsAround({ ...location, rooms: [a, b], openings: location.openings.filter(item => item.type === 'door' && [a.id, b.id].includes(item.roomId)) }, a).some(door => openingsAround({ ...location, rooms: [a, b], openings: location.openings.filter(item => item.type === 'door' && [a.id, b.id].includes(item.roomId)) }, b).length && door));
  const seen = new Set([from]), queue = [...seen];
  while (queue.length) { const next = queue.pop(), room = location.rooms.find(item => item.id === next); for (const other of location.rooms) if (!seen.has(other.id) && linked(room, other)) { seen.add(other.id); queue.push(other.id); } }
  return seen;
}

test('every kind of room gets a door to the hallway and furniture that fits, clear of doors and each other', () => {
  for (const name of ['Roswaal Mansion', 'Karsten Castle', 'Red Fox Inn']) for (let size = 1; size <= KINDS.length; size += 3) {
    const location = plan(name, KINDS.slice(KINDS.length - size).concat(size % 2 ? [] : ['Kitchen Annex']));
    checkPlan(location);
    assert.equal(reachable(location).size, location.rooms.length, `every room of ${name} can be reached`);
    for (const room of location.rooms) assert.equal(location.furniture.some(item => item.roomId === room.id), !room.unexplored, `${room.name} is ${room.unexplored ? 'left under mist' : 'furnished'}`);
    assert.deepEqual(new Set(seen(location).map(room => room.name)).size, seen(location).length);
  }
  checkPlan(plan('Hotel', Array.from({ length: 45 }, (_, index) => `Room ${index + 1}`)));
});

test('rooms look like what they are named', () => {
  const location = plan('Roswaal Mansion', KINDS), has = (name, ...types) => { const room = location.rooms.find(item => item.name === name), found = location.furniture.filter(item => item.roomId === room.id).map(item => item.type); for (const type of types) assert.ok(found.includes(type), `${name} has a ${type} (${found})`); };
  has('Guest Room', 'bed', 'nightstand'); has('Kitchen', 'stove', 'sink', 'table', 'chair'); has('Forbidden Library', 'bookshelf', 'desk'); has('Dining Room', 'table', 'chair');
  has('Bathhouse', 'bath'); has('Chapel', 'bench', 'table'); has('Infirmary', 'bed'); has('Taproom', 'counter', 'barrel'); has('Entrance Hall', 'stairs'); has('Music Room', 'piano'); has("Rem's room", 'bed');
  assert.equal(roomType('Beatrice’s Forbidden Library'), 'library');
  assert.equal(roomType('Servants’ Quarters'), 'bedroom');
  assert.equal(floorFor({ name: 'Kitchen' }), 'tile');
  assert.equal(floorFor({ name: 'Kitchen', floor: 'marble' }), 'marble');
  assert.equal(floorFor({ name: 'Hallway', kind: 'hall' }, 'Karsten Castle'), 'stone');
});

test('a hallway the story names is the hallway drawn, and the same story draws the same plan', () => {
  const location = plan('Roswaal Mansion', ['Guest Room', 'East Corridor', 'Kitchen']);
  const hall = roomOf(location, 'East Corridor');
  assert.equal(hall.kind, 'hall');
  assert.equal(location.rooms.filter(room => room.kind === 'hall' && levelOf(room) === levelOf(hall) && roomType(room.name, 'hall') !== 'stairs' && !isPart(room)).length, 1);
  assert.equal(sketchRoomId(location, { name: 'East Corridor' }), hall.id);
  assert.deepEqual(location, plan('Roswaal Mansion', ['Guest Room', 'East Corridor', 'Kitchen']));
  checkPlan(plan('Roswaal Mansion', ['Hallway']));
});

test('rooms added later line up with the hallway, get a door and furniture, and brick up covered windows', () => {
  let location = plan('Roswaal Mansion', ['Guest Room']);
  for (const name of ['Kitchen', 'Library', 'Chapel', 'Ballroom', "Ram's room", 'Study', 'Cellar', 'Parlor']) {
    location = addRoomTo(location, name);
    checkPlan(normalizeBuildingLocations([location], { strict: true })[0]);
    const added = roomOf(location, name);
    assert.ok(added, name);
    assert.ok(location.furniture.some(item => item.roomId === added.id));
  }
  assert.equal(reachable(location).size, location.rooms.length);
  const outside = new Set();
  for (const opening of location.openings.filter(item => item.type === 'window')) {
    const room = location.rooms.find(item => item.id === opening.roomId), others = location.rooms.filter(item => item !== room && levelOf(item) === levelOf(room));
    for (const other of others) assert.ok(!openingsAround({ ...location, rooms: [room, other], openings: [opening] }, other).length, `a window of ${room.name} opens into ${other.name}`);
    outside.add(room.id);
  }
  assert.ok(outside.size > 2);
});

test('an old saved plan can be furnished or redrawn, keeping its rooms', () => {
  const old = normalizeBuildingLocations([{ id: 'house', name: 'Old House', description: 'Mine', width: 24, height: 7, revision: 4, openings: [], furniture: [], rooms: [{ id: 'a', name: 'Bedroom', x: 0, y: 0, width: 12, height: 7 }, { id: 'b', name: 'Kitchen', x: 12, y: 0, width: 12, height: 7 }] }], { strict: true })[0];
  const furnished = furnishEmptyRooms(old);
  assert.equal(furnished.rooms, 2);
  assert.deepEqual(furnished.location.rooms, old.rooms);
  normalizeBuildingLocations([furnished.location], { strict: true });
  assert.equal(furnishEmptyRooms(furnished.location).rooms, 0);
  const redrawn = redrawBuilding(old, ['Kitchen', 'Attic']);
  assert.deepEqual([redrawn.id, redrawn.description, redrawn.revision], ['house', 'Mine', 5]);
  assert.deepEqual(seen(redrawn).map(room => room.name).sort(), ['Attic', 'Bedroom', 'Kitchen']);
  checkPlan(redrawn);
  assert.equal(redrawBuilding(redrawn).rooms.length, redrawn.rooms.length, 'plain hallways, stairs and unexplored rooms do not pile up');
});

test('hallway and floor choices are kept; unknown ones are refused', () => {
  const base = { id: 'x', name: 'X', width: 20, height: 10, rooms: [{ id: 'a', name: 'A', x: 0, y: 0, width: 10, height: 10, kind: 'hall', floor: 'stone' }, { id: 'b', name: 'B', x: 10, y: 0, width: 10, height: 10, kind: 'room', floor: 'auto' }], openings: [], furniture: [] };
  const [clean] = normalizeBuildingLocations([base], { strict: true });
  assert.deepEqual([clean.rooms[0].kind, clean.rooms[0].floor, clean.rooms[1].kind, clean.rooms[1].floor], ['hall', 'stone', undefined, undefined]);
  assert.throws(() => normalizeBuildingLocations([{ ...base, rooms: [{ ...base.rooms[0], floor: 'lava' }] }], { strict: true }), /supported floor/);
  assert.throws(() => normalizeBuildingLocations([{ ...base, rooms: [{ ...base.rooms[0], kind: 'moat' }] }], { strict: true }), /room or a hallway/);
});

test('people stand on the floor, not on furniture or against the back wall', () => {
  for (const name of KINDS) {
    const location = plan('Roswaal Mansion', [name]), roomId = sketchRoomId(location, { name });
    assert.ok(roomId, name);
    const { drawn, left } = placePeople(location, roomId, [{ name: 'Rem' }, { name: 'Ram' }]);
    assert.equal(left.length, 0);
    for (const person of drawn) {
      if (name !== 'Landing') assert.ok(person.y >= 1.4, `${person.name} is clear of the wall in ${name}`);
      for (const item of location.furniture.filter(entry => entry.roomId === roomId && !['rug', 'debris'].includes(entry.type) && !(name === 'Landing' && entry.type === 'stairs'))) assert.ok(person.x < item.x || person.x > item.x + item.width || person.y < item.y || person.y > item.y + item.height, `${person.name} stands on the ${item.name} in ${name}`);
    }
  }
});

test('the drawing is well formed for every piece of furniture, floor and room', () => {
  for (const { id } of FURNITURE_TYPES) for (const [w, h] of [[4, 4], [36, 24], [24, 90], [200, 30]]) {
    const art = furnitureArt(id, w, h, '#35548A', 'seed') + furnitureBody(id, w, h, '#35548A');
    assert.doesNotMatch(art, /NaN|undefined|="-?Infinity|(?:width|height|r|rx|ry)="-/, `${id} at ${w} x ${h}`);
  }
  for (const { id } of FLOOR_TYPES) assert.match(floorPattern('p', id, '#35548A'), /^<pattern id="p"/);
  const location = plan('Roswaal "Grand" <Mansion>', KINDS), { scene } = placePeople(location, roomOf(location, 'Kitchen').id, [{ name: 'Rem' }]);
  assert.ok(levelsOf(location).length > 1);
  for (const options of [{}, { editing: true }, { selectedRoomId: location.rooms[3].id }, { here: false }, ...levelsOf(location).map(level => ({ level }))]) {
    const svg = renderBuildingDiagram(location, scene, options);
    assert.doesNotMatch(svg, /NaN|undefined|<Mansion>/);
    const ids = new Set([...svg.matchAll(/ id="([^"]+)"/g)].map(match => match[1]));
    for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.has(id), `${id} is defined`);
  }
});

test('two hallways that meet have no wall between them', () => {
  const rooms = [{ id: 'a', name: 'North hall', kind: 'hall', x: 0, y: 0, width: 10, height: 5 }, { id: 'b', name: 'South hall', kind: 'hall', x: 0, y: 5, width: 10, height: 5 }];
  const walls = list => /<g class="bd-walls">(.*?)<\/g>/s.exec(renderBuildingDiagram({ id: 'x', name: 'X', width: 10, height: 10, rooms: list, openings: [], furniture: [] }, { mode: 'inside', locationId: 'x', roomId: '', occupants: [] }, { here: false }))[1];
  const inner = markup => (markup.match(/stroke-width="8"/g) || []).length;
  assert.equal(inner(walls(rooms)), 0);
  assert.equal(inner(walls([rooms[0], { ...rooms[1], kind: undefined }])), 1);
});

test('a room too small for furniture is left empty rather than broken', () => {
  const room = { id: 'a', name: 'Closet', x: 0, y: 0, width: 2, height: 2 };
  assert.deepEqual(furnishRoom({ name: 'X', rooms: [room], openings: [] }, room), []);
});

test('floors are read from the ways a story names them', () => {
  const cases = { 'upper floor': 'up', 'ground floor': 1, 'first floor': 1, '2nd floor': 2, 'second storey': 2, 'third floor': 3, 'Floor 4': 4, 'basement': -1, 'Roswaal Mansion, basement, wine cellar': -1, 'Roswaal Mansion, cellar': -1, 'downstairs': 'down', 'upstairs': 'up', 'top floor': 'top', 'Guest Room': null, 'Forbidden Library': null, 'Room 12': null };
  for (const [text, level] of Object.entries(cases)) assert.equal(readFloor(text), level, text);
  assert.deepEqual([levelName(1), levelName(2), levelName(3), levelName(11), levelName(21), levelName(-1)].map(name => name.replace(/ floor$/, '')), ['Ground', '2nd', '3rd', '11th', '21st', 'Basement']);
});

test('a mansion is a whole building: kitchen downstairs, bedrooms upstairs, the rest unexplored', () => {
  const location = plan('Roswaal Mansion', ['Guest Room', 'Kitchen', 'Wine Cellar']);
  assert.deepEqual([levelOf(roomOf(location, 'Guest Room')), levelOf(roomOf(location, 'Kitchen')), levelOf(roomOf(location, 'Wine Cellar'))], [2, 1, -1]);
  assert.deepEqual(levelsOf(location), [-1, 1, 2]);
  const hidden = location.rooms.filter(room => room.unexplored);
  assert.ok(hidden.length >= 8);
  for (const room of hidden) assert.ok(!location.furniture.some(item => item.roomId === room.id));
  assert.equal(reachable(location).size, location.rooms.length);
  // Nothing underground has a window, and a small floor is centered in the frame.
  const below = new Set(location.rooms.filter(room => levelOf(room) < 0).map(room => room.id));
  assert.ok(!location.openings.some(item => item.type === 'window' && below.has(item.roomId)));
  // What the story says outranks the guess.
  const told = plan('Roswaal Mansion', [{ name: 'Kitchen', level: 2 }, { name: 'Library', level: 3 }]);
  assert.equal(levelOf(roomOf(told, 'Kitchen')), 2);
  assert.ok(levelsOf(told).includes(3));
  // A hut has no upstairs.
  assert.deepEqual(levelsOf(plan('Fishing Hut', ['Main Room'])), [1]);
});

test('visiting a room clears its mist and leaves the other rooms where they were', () => {
  const before = plan('Roswaal Mansion', ['Guest Room']), after = addRoomTo(before, 'Kitchen', 1);
  const kitchen = roomOf(after, 'Kitchen'), was = before.rooms.find(room => room.id === kitchen.id);
  assert.ok(was?.unexplored, 'an unexplored room became the kitchen');
  assert.deepEqual([kitchen.x, kitchen.y, kitchen.width, kitchen.height], [was.x, was.y, was.width, was.height]);
  assert.equal(after.rooms.length, before.rooms.length);
  assert.ok(after.furniture.some(item => item.roomId === kitchen.id && item.type === 'stove'));
  assert.deepEqual(roomOf(after, 'Guest Room'), roomOf(before, 'Guest Room'));
  // A floor the plan doesn't have yet is started above the rest, with stairs.
  const higher = addRoomTo(after, 'Observatory', 4);
  checkPlan(normalizeBuildingLocations([higher], { strict: true })[0]);
  assert.equal(levelOf(roomOf(higher, 'Observatory')), 4);
  assert.ok(higher.rooms.some(room => levelOf(room) === 4 && roomType(room.name, 'hall') === 'stairs'));
});

test('one floor is drawn at a time, with a question mark on each room not seen yet', () => {
  const location = plan('Roswaal Mansion', ['Guest Room', 'Kitchen']), { scene } = placePeople(location, roomOf(location, 'Kitchen').id, [{ name: 'Rem' }]);
  const upstairs = renderBuildingDiagram(location, scene, { level: 2 }), downstairs = renderBuildingDiagram(location, scene, { level: 1 });
  assert.match(upstairs, /You are on another floor, in Kitchen/);
  const drawing = html => html.replace(/<desc[\s\S]*?<\/desc>/, '');
  assert.match(upstairs, /Guest Room/); assert.doesNotMatch(drawing(upstairs), /Kitchen/);
  assert.match(downstairs, /Kitchen/); assert.doesNotMatch(downstairs, /Guest Room/);
  const marks = (html, level) => assert.equal((html.match(/class="bd-unexplored"/g) || []).length, location.rooms.filter(room => room.unexplored && levelOf(room) === level).length);
  marks(upstairs, 2); marks(downstairs, 1);
  assert.match(downstairs, /Not explored yet/);
  assert.match(renderBuildingDiagram(location, scene, {}), /Kitchen/, 'without a floor, the story’s floor');
});

test('people stand where the World State puts them', () => {
  const location = plan('Roswaal Mansion', ['Guest Room', 'Forbidden Library']), room = roomOf(location, 'Guest Room');
  const at = (name, people, position) => { const { drawn } = placePeople(location, room.id, people, () => '', { name: 'Subaru', position }); return drawn.find(person => person.name === name || person.kind === 'user' && name === 'you'); };
  const bed = location.furniture.find(item => item.roomId === room.id && item.type === 'bed');
  const you = at('you', [], 'Sitting upright in the guest bed');
  assert.ok(you.x > bed.x && you.x < bed.x + bed.width && you.y > bed.y && you.y < bed.y + bed.height, 'in the bed');
  const door = openingsAround(location, room).find(item => item.type === 'door'), rem = at('Rem', [{ name: 'Rem', position: 'Standing by the door, facing the bed' }], '');
  assert.ok(Math.hypot(rem.x - (door.offset + door.width / 2), rem.y - (door.wall === 'north' ? 0 : room.height)) < 3, 'by the door');
  // Someone the World State says is in another room is drawn there; you never are.
  const ram = at('Ram', [{ name: 'Ram', position: 'Reading in the Forbidden Library' }], 'Thinking of the Forbidden Library');
  assert.equal(ram.roomId, roomOf(location, 'Forbidden Library').id);
  assert.equal(at('you', [], 'Waiting in the Forbidden Library').roomId, room.id);
  assert.equal(otherRoom(location, room, 'Standing in the guest room, back from the Forbidden Library'), null);
  assert.equal(otherRoom(location, room, ''), null);
  // Two people beside each other end up together, whoever is listed first.
  const pair = placePeople(location, room.id, [{ name: 'Rem', position: 'Standing beside Subaru' }], () => '', { name: 'Subaru', position: 'Standing beside Rem' }).drawn;
  assert.ok(Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y) < 3.5);
  // Guests sit on the chairs, the ones beside each other next to each other.
  const home = plan('Roswaal Mansion', ['Dining Room']), dining = roomOf(home, 'Dining Room'), chairs = home.furniture.filter(item => item.roomId === dining.id && item.type === 'chair');
  const seated = placePeople(home, dining.id, [{ name: 'Emilia', position: 'Seated beside Subaru halfway down the dining table' }, { name: 'Rem', position: 'Standing by the dining table' }], () => '', { name: 'Subaru', position: 'Seated beside Emilia at the long dining table' }).drawn;
  const onChair = person => chairs.some(item => Math.abs(item.x + item.width / 2 - person.x) < .7 && Math.abs(item.y + item.height / 2 - person.y) < .7);
  assert.deepEqual(seated.map(onChair), [true, true, false]);
  assert.ok(Math.hypot(seated[0].x - seated[1].x, seated[0].y - seated[1].y) < 3.5);
});

test('every building type has a blueprint whose rooms fit its floors', () => {
  for (const name of ['Roswaal Mansion', 'Karsten Castle', 'Red Fox Inn', 'Old House', 'Fishing Hut', 'City Hospital', 'Royal Library', 'Dark Tower', 'Village Church', 'Magic Academy', 'Iron Forge', 'Something Else']) {
    const floors = blueprintFor(name);
    assert.ok(floors.has(1), name);
    const location = plan(name, ['Hall', 'Kitchen']);
    checkPlan(location);
    assert.equal(reachable(location).size, location.rooms.length, name);
    assert.ok(location.rooms.length <= 40);
  }
});
