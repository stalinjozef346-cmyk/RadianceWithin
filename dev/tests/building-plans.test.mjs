// The plan of a floor suits its building: where hallways turn, which homes have none, what a room's
// shape is, and what stays off the plan until the story finds it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addRoomTo, sketchBuilding } from '../extension/ui/building-track.js';
import { HALL_NAMES, isPart, planFloor, planKind } from '../extension/ui/building-plans.js';
import { farWall } from '../extension/ui/building-rooms.js';
import { OPPOSITE, SHAPE_KINDS, boxInShape, insideShape, isOnWall, meeting, notchWalls, outlinePath, shapeFacing, wallSpans } from '../extension/ui/building-shapes.js';
import { furnishRoom, openingsAround, roomLook } from '../extension/ui/building-furnish.js';
import { levelOf, levelsOf, normalizeBuildingLocations, settleShapes, slideOpening } from '../extension/ui/building-model.js';
import { renderBuildingDiagram } from '../extension/ui/building-diagram.js';
import { asFound, readShape, roomsPrompt, shapeWords } from '../extension/ui/rooms-model.js';
import { trackRooms } from '../extension/ui/rooms-track.js';

const plan = (name, rooms) => sketchBuilding({ name, rooms: rooms.map(room => typeof room === 'string' ? { name: room, level: 1 } : { level: 1, ...room }) }, 'plan');
const roomOf = (location, name) => location.rooms.find(room => room.name === name), halls = (location, level = 1) => location.rooms.filter(room => room.kind === 'hall' && levelOf(room) === level && !room.id.startsWith('stairs'));
const told = (doors, more = {}) => ({ items: [], doors: doors.map(([place, note]) => ({ place, note })), ...more });
const cross = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > .01 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > .01;
// Every room of every floor can be walked to, no two stand in one place, and the front door leads outside.
function sound(location, what) {
  for (const level of levelsOf(location)) {
    const rooms = location.rooms.filter(room => levelOf(room) === level), view = { ...location, rooms, openings: location.openings.filter(item => item.type === 'door') };
    for (const [at, a] of rooms.entries()) for (const b of rooms.slice(at + 1)) assert.ok(!cross(a, b), `${what}: ${a.name} and ${b.name} stand in one place`);
    const opens = (a, b) => ['north', 'east', 'south', 'west'].some(wall => meeting(a, b, wall).length && (a.kind === 'hall' && b.kind === 'hall' || openingsAround(view, a).some(door => door.wall === wall && meeting(a, b, wall).some(([from, to]) => door.offset < to - .3 && door.offset + door.width > from + .3))));
    const seen = new Set([rooms[0]]), queue = [rooms[0]];
    while (queue.length) { const here = queue.pop(); for (const next of rooms) if (!seen.has(next) && opens(here, next)) { seen.add(next); queue.push(next); } }
    assert.deepEqual(rooms.filter(room => !seen.has(room)).map(room => room.name), [], `${what}: every room on floor ${level} can be reached`);
  }
  const door = location.openings.find(item => item.id === 'entrance'), owner = location.rooms.find(room => room.id === door?.roomId);
  assert.ok(owner, `${what}: a front door`);
  for (const other of location.rooms) if (other !== owner && levelOf(other) === levelOf(owner)) assert.ok(meeting(owner, other, door.wall).every(([from, to]) => door.offset >= to - .01 || door.offset + door.width <= from + .01), `${what}: the front door leads into ${other.name}`);
  for (const item of location.openings) assert.ok(isOnWall(location.rooms.find(room => room.id === item.roomId), item, .05), `${what}: ${item.id} is in a wall`);
}

test('floor plans differ from building to building, and every room can be reached', () => {
  const names = ['Roswaal Mansion', 'Karsten Castle', 'Red Fox Inn', 'Lucky Tavern', 'Rem House', 'Old House', 'Pine Cabin', 'Royal Palace', 'North Barracks', 'Town Hall', 'Dark Tower', 'Sun Temple', 'Oak Shop', 'West Academy', 'Grey Hospital', 'Blue Apartment', 'Copper Lantern', 'Old Monastery', 'Great Citadel', 'Dawn Manor'];
  const shapes = [undefined, 'l', 'u', 't', 'z', 'cross', 'triangle', 'round', 'corners'], KINDS = ['Kitchen', 'Living Room', 'Library', 'Bedroom', 'Office', 'Dining Room', 'Entrance Hall', 'Chapel', 'Hallway', 'Storage', 'Great Hall'];
  const outlines = new Set();
  for (const [at, name] of names.entries()) for (const size of [1, 4, 8, 11]) {
    const rooms = KINDS.map((_, index) => KINDS[(index + at) % KINDS.length]).slice(0, size).map((room, index) => ({ name: room, ...((index + at) % 3 ? {} : { record: told([], { size: [4 + (index * 5 + at) % 7, 4 + (index * 3 + at) % 6], ...(shapes[(index + at) % 9] ? { shape: { kind: shapes[(index + at) % 9], at: 'far right' } } : {}) }) }) }));
    const location = plan(name, rooms);
    sound(location, `${name} with ${size}`);
    if (size === 1) outlines.add(`${halls(location).length}/${halls(location).map(hall => hall.width > hall.height ? '-' : '|').join('')}`);
  }
  assert.ok(outlines.size >= 5, [...outlines].join(' '));
  assert.deepEqual(plan('Dawn Manor', ['Kitchen']), plan('Dawn Manor', ['Kitchen']), 'the same story gives the same plan');
});

test('a building gets the kind of plan that suits it, and the story decides first', () => {
  const kinds = (sort, level = 1, usual = 8, more) => new Set(Array.from({ length: 60 }, (_, at) => planKind(sort, level, usual, { name: `${sort} ${at}`, ...more })));
  for (const [sort, level] of [['barracks', 1], ['prison', -1], ['inn', 2], ['hotel', 3]]) assert.deepEqual([...kinds(sort, level)], ['straight'], sort);
  assert.ok(kinds('castle').has('ring') && !kinds('castle').has('hub') && !kinds('castle').has('straight'));
  assert.ok(kinds('house', 1, 6).has('hub') && !kinds('house', 1, 6).has('ring'));
  // Once the story has walked down a hallway there, the home has one.
  assert.ok(!kinds('house', 1, 6, { hall: true }).has('hub'));
  const kind = shape => halls(plan('Rem House', [{ name: 'Corridor', record: told([], { shape: { kind: shape } }) }, 'Kitchen'])).length;
  assert.deepEqual(['rectangle', 'l', 't', 'z', 'u', 'round'].map(kind), [1, 2, 2, 3, 3, 4]);
  // Past a corner it is still the same hallway, and it keeps the story's name for it.
  const [first, next] = halls(plan('Rem House', [{ name: 'Corridor', record: told([], { shape: { kind: 'l' } }) }]));
  assert.deepEqual([first.name, isPart(first), isPart(next), HALL_NAMES.includes(next.name)], ['Corridor', false, true, true]);
  // No hallway: the living room is the way to everything, with the front door in it.
  const home = plan('Pine Cabin', ['Bedroom', 'Living Room', 'Kitchen']);
  assert.equal(halls(home).length, 0);
  assert.equal(home.openings.find(item => item.id === 'entrance').roomId, roomOf(home, 'Living Room').id);
});

test('rooms keep their places while the story explores', () => {
  const seen = ['Entrance Hall', 'Kitchen', 'Living Room', 'Dining Room', 'Library', 'Bathroom', 'Office', 'Storage'];
  for (const name of ['Roswaal Mansion', 'Karsten Castle', 'Town Hall', 'Dawn Manor', 'West Academy']) {
    let last = null;
    for (let count = 1; count <= seen.length; count++) {
      const location = plan(name, seen.slice(0, count)), now = Object.fromEntries(seen.slice(0, count).map(room => [room, `${roomOf(location, room).id} ${location.openings.find(item => item.roomId === roomOf(location, room).id && item.id.startsWith('door_')).wall}`]));
      for (const room in last ?? {}) assert.equal(now[room], last[room], `${name}: ${room} after ${seen[count - 1]}`);
      last = now;
    }
  }
});

test('hallways need no more room than rooms do: a plan never holds more than it can', () => {
  for (const kind of ['turn', 'branch', 'bend', 'wings', 'ring', 'hub', 'straight']) for (let count = 0; count <= 16; count++) {
    const floor = planFloor(kind, Array.from({ length: count }, () => ({ type: 'room', width: 11, height: 10 })));
    assert.equal(floor.rooms.length, count, `${kind} ${count}`);
    const boxes = [...floor.rooms, ...floor.halls];
    for (const [at, a] of boxes.entries()) for (const b of boxes.slice(at + 1)) assert.ok(!cross(a, b), `${kind} ${count}`);
    assert.ok(boxes.every(box => box.width > 0 && box.height > 0));
  }
});

test('an undescribed room is a plain rectangle, unless its name or building says otherwise', () => {
  const names = ['Bedroom', 'Kitchen', 'Library', 'Living Room', 'Study', 'Dining Room', 'Guest Room', 'Office', 'Storage', 'Music Room'];
  for (const building of ['Old House', 'Red Fox Inn', 'Town Hall', 'Rem House']) for (const name of names) assert.equal(roomLook(name, building).shape, undefined, `${building}: ${name}`);
  const grand = names.flatMap(name => ['Dawn Manor', 'Roswaal Mansion', 'Golden Palace'].map(building => roomLook(name, building).shape?.kind));
  assert.ok(grand.filter(Boolean).length <= grand.length / 5 && grand.every(kind => !kind || kind === 'bay'));
  assert.deepEqual(['Round Chamber', 'Triangular Room', 'Octagonal Study'].map(name => roomLook(name, 'Old House').shape.kind), ['round', 'triangle', 'corners']);
  assert.equal(roomLook('Study', 'Dark Tower').shape.kind, 'round');
});

test('the story says the shape in its own words', () => {
  const read = text => { const { kind, at } = readShape(text); return at ? `${kind} ${at}` : kind; };
  assert.deepEqual(['circular', 'a circle', 'Rectangle, a round table in the middle', 'square', 'U-shaped', 'horseshoe, open to the left', 'T-shaped', 'cruciform', 'plus-shaped', 'zigzag', 'Z-shaped, near left corner', 'triangle', 'wedge-shaped, point at the right wall', 'triangular, far left corner cut away', 'L-shaped (near right corner cut away)', 'rectangle with an alcove (left wall)', 'semicircular far end'].map(read),
    ['round', 'round', 'rectangle', 'rectangle', 'u far', 'u left', 't far', 'cross', 'cross', 'z far right', 'z near left', 'triangle far', 'triangle right', 'triangle far left', 'l near right', 'alcove left', 'bay far']);
  // What the plan writes down for the AI is read back as the same shape.
  for (const kind of SHAPE_KINDS) for (const at of ['l', 'z'].includes(kind) ? ['far left', 'near right'] : ['u', 't', 'triangle', 'alcove', 'bay'].includes(kind) ? ['far', 'left', 'right'] : [undefined]) assert.deepEqual(readShape(shapeWords({ kind, ...(at ? { at } : {}) })), { kind, ...(at ? { at } : {}) }, `${kind} ${at}`);
  const prompt = roomsPrompt({ where: 'Kitchen' });
  assert.match(prompt, /Shape: as the story has it, else rectangle/);
  assert.doesNotMatch(prompt, /size, shape/);
});

test('every shape keeps its walls, doors, furniture and edits inside', () => {
  for (const kind of SHAPE_KINDS) for (const at of ['far', 'left', 'right', 'far left', 'far right', 'near left']) for (const far of ['north', 'south', 'east', 'west']) {
    const shape = shapeFacing({ kind, at }, far), room = { id: 'a', name: 'Study', x: 0, y: 0, width: 16, height: 14, shape }, what = `${kind} ${at} ${far}`;
    assert.match(outlinePath(room, 0, 0, 1), /^M[\d.]+ [\d.]+.*Z$/, what);
    for (const wall of ['north', 'east', 'south', 'west']) for (const [from, to] of wallSpans(room, wall)) assert.ok(from >= 0 && to >= from && to <= (wall === 'north' || wall === 'south' ? 16 : 14), what);
    const location = { id: 'x', name: 'Home', width: 16, height: 14, revision: 1, rooms: [room], openings: [], furniture: [] };
    for (const item of furnishRoom(location, room, 12)) assert.ok(boxInShape(room, item), `${what}: ${item.name}`);
  }
  const room = { id: 'a', name: 'Study', x: 0, y: 0, width: 16, height: 14, shape: { kind: 'u', at: 'north' } };
  assert.deepEqual(wallSpans(room, 'north').length, 2);
  assert.equal(notchWalls(room).length, 3);
  assert.deepEqual([insideShape(room, 8, 2), insideShape(room, 2, 2), insideShape(room, 8, 12)], [false, true, true]);
  // A window slides from one arm of a U to the other, and what the gap takes away steps aside.
  const before = { id: 'x', name: 'Home', description: '', width: 16, height: 14, revision: 1, rooms: [{ ...room, shape: undefined }], openings: [{ id: 'w', roomId: 'a', type: 'window', wall: 'north', offset: 7, width: 2 }], furniture: [{ id: 't', roomId: 'a', type: 'table', name: 'Table', x: 7, y: 2, width: 2, height: 2, rotation: 0 }] };
  const after = settleShapes(before, { ...before, rooms: [room] });
  assert.ok(isOnWall(room, after.openings[0]) && boxInShape(room, after.furniture[0]));
  assert.ok(slideOpening(after, 'w', 0).openings[0].offset < 4 && slideOpening(after, 'w', 15).openings[0].offset > 10);
  assert.ok(normalizeBuildingLocations([after], { strict: true }).length);
});

test('a found secret room is behind the room it is entered from, through a marked door', () => {
  const study = { name: 'Study', record: told([['near wall, middle', 'the hallway'], ['left wall, far end', 'secret, behind the bookcase, leads to the Hidden Vault']]) };
  const before = plan('Roswaal Mansion', [{ name: 'Study' }]), location = plan('Roswaal Mansion', [study, 'Hidden Vault']), vault = roomOf(location, 'Hidden Vault'), door = location.openings.find(item => item.roomId === vault.id);
  sound(location, 'vault');
  assert.equal(location.rooms.length, before.rooms.length + 1, 'it takes no other room’s place');
  assert.ok(meeting(vault, roomOf(location, 'Study'), door.wall).length);
  assert.ok(halls(location).every(hall => !openingsAround({ ...location, rooms: [vault, hall], openings: [door] }, hall).length), 'no door to the hallway');
  assert.match(door.note, /secret, behind the bookcase/);
  assert.equal(location.openings.filter(item => /secret/i.test(item.note ?? '')).length, 1, 'one door, told from both sides');
  assert.ok(!location.openings.some(item => item.roomId === vault.id && item.type === 'window'));
  const scene = { mode: 'inside', locationId: 'plan', roomId: vault.id, occupants: [] }, html = renderBuildingDiagram(location, scene, {});
  assert.match(html, /<title>Secret door · Hidden Vault/); assert.match(html, /Secret door<\/span>/);
  assert.doesNotMatch(renderBuildingDiagram(before, { ...scene, roomId: before.rooms[0].id }, {}), /Secret door/);
  // Told from its own side, or only by its name: behind the room the story was in.
  const inn = plan('Red Fox Inn', ['Common Room', { name: 'Smuggler den', record: told([['near wall', 'secret, behind the wine rack in the Common Room']], { size: [4, 3] }) }]), house = plan('Rem House', ['Kitchen', 'Bedroom', 'Secret Room']);
  for (const [at, room, host] of [[inn, 'Smuggler den', 'Common Room'], [house, 'Secret Room', 'Bedroom']]) { sound(at, room); const own = roomOf(at, room), way = at.openings.find(item => item.roomId === own.id); assert.ok(own.id.startsWith('secret_') && meeting(own, roomOf(at, host), way.wall).length, room); }
  // Told from inside, with the wall of the room it leads out of: the study stays where it is, and the chamber is behind its left wall.
  const chamber = { name: 'Round Chamber', record: told([['left wall, far end', 'secret, behind the bookcase, leads to the Study']], { size: [5, 5], shape: { kind: 'round' } }) };
  const seen = { name: 'Study', record: told([['near wall, middle', 'the hallway']]) }, one = plan('Karsten Castle', [seen]), two = plan('Karsten Castle', [seen, chamber]), round = roomOf(two, 'Round Chamber'), out = two.openings.filter(item => item.roomId === round.id);
  sound(two, 'chamber');
  assert.ok(round.id.startsWith('secret_') && !roomOf(two, 'Study').id.startsWith('secret_'));
  assert.equal(two.rooms.length, one.rooms.length + 1);
  assert.equal(round.shape?.kind, 'round'); assert.equal(out.length, 1, 'one door'); assert.match(out[0].note, /behind the bookcase/);
  assert.equal(OPPOSITE[out[0].wall], { north: 'west', south: 'east', west: 'south', east: 'north' }[farWall(two, roomOf(two, 'Study'))], 'in the left wall of the study');
  // A passage with a room behind it, and a plan changed by hand.
  const deep = plan('Karsten Castle', ['Throne Room', 'Secret Passage', 'Hidden Shrine']);
  sound(deep, 'passage');
  assert.ok(['north', 'east', 'south', 'west'].some(wall => meeting(roomOf(deep, 'Hidden Shrine'), roomOf(deep, 'Secret Passage'), wall).length));
  const added = addRoomTo(before, 'Hidden Vault', 1, 'Study');
  assert.equal(added.openings.find(item => item.roomId === roomOf(added, 'Hidden Vault').id).note, 'Secret door');
});

test('what the player has not found stays off the plan, and stays with the AI', () => {
  const record = { building: 'Old House', room: 'Study', items: [{ name: 'Desk' }, { name: 'Trapdoor', note: 'undiscovered by Subaru' }], doors: [{ place: 'near wall', note: 'the hallway' }, { place: 'left wall', note: 'secret, not yet found, leads to the vault' }], story: 'A quiet study. A hidden door is still unknown to Subaru.' };
  const shown = asFound(record);
  assert.deepEqual([shown.items.map(item => item.name), shown.doors.length, shown.story], [['Desk'], 1, 'A quiet study.']);
  assert.equal(asFound(shown), shown);
  const world = { tracking: true, location: 'Old House, Study', latest: 1, history: [{ index: 1, value: 'Old House, Study' }], cast: [], away: [], user: 'Subaru' };
  const story = trackRooms({ 'buildingLayout.rooms': [{ ...record, size: [5, 4], at: 1 }] }, world), { location } = story.plan(story.place.building);
  assert.ok(!location.furniture.some(item => item.name === 'Trapdoor') && location.furniture.some(item => item.name === 'Desk'));
  assert.ok(!location.openings.some(item => /secret/.test(item.note ?? '')));
  const [kept] = [...story.records.values()];
  assert.match(roomsPrompt({ here: kept }), /Trapdoor[\s\S]*undiscovered/);
  assert.match(roomsPrompt({ here: kept }), /stays out of these lines until the player finds it/);
  // "Hidden" for a guess the story does not call unfound is drawn: it was found.
  assert.equal(asFound({ items: [], doors: [{ place: 'left wall', note: 'secret, behind the bookcase' }] }).doors.length, 1);
});
