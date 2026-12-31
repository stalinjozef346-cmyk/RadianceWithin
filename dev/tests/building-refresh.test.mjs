// Building Layout review fixes: people never cover each other (room switches, new
// people, resized rooms), marker letters, shared-wall openings, import copy naming,
// readable messages, and the plan drawing (fan-out, Move me here, zoom, counts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildingDefaults, normalizeBuildingLocations, normalizeBuildingScene, findFreeSpot, settleOccupants,
  PERSON_SPACING, MIN_PERSON_SPACING, openingConflicts, checkNewOpeningConflicts, mergeLocationPack,
  placeFurniture, resizeFurniture, turnFurniture, slideOpening, settleShapes,
} from '../extension/ui/building-model.js';
import { boxInShape, wallSpan } from '../extension/ui/building-shapes.js';
import { renderBuildingDiagram, markerLabels, markerInk, zoomLimit } from '../extension/ui/building-diagram.js';

const willow = () => structuredClone(buildingDefaults['buildingLayout.locations'][0]);
const startScene = location => normalizeBuildingScene(structuredClone(buildingDefaults['buildingLayout.scene']), [location]);
const roomOf = (location, id) => location.rooms.find(room => room.id === id);
function closest(location, people) {
  let least = Infinity;
  for (const a of people) for (const b of people) {
    if (a === b) continue;
    const ra = roomOf(location, a.roomId), rb = roomOf(location, b.roomId);
    least = Math.min(least, Math.hypot(ra.x + a.x - rb.x - b.x, ra.y + a.y - rb.y - b.y));
  }
  return least;
}
// What the page does for "Move me here": send yourself to the room centre, then settle.
function moveMe(location, scene, roomId) {
  const room = roomOf(location, roomId);
  const next = { ...scene, roomId, occupants: scene.occupants.map(person => person.kind === 'user' ? { ...person, roomId, x: room.width / 2, y: room.height / 2 } : person) };
  return settleOccupants(location, next, { self: { avoidFurniture: true } }).scene;
}

test('switching rooms back and forth never puts two people on the same spot', () => {
  const location = willow();
  let scene = startScene(location);
  for (const roomId of ['kitchen', 'lounge', 'study', 'lounge', 'bathroom', 'lounge', 'kitchen', 'lounge']) {
    scene = moveMe(location, scene, roomId);
    assert.ok(closest(location, scene.occupants) >= PERSON_SPACING - 1e-6, `too close after moving to ${roomId}`);
  }
  // Adam and the unknown person were never moved by your room changes.
  const original = startScene(location);
  for (const id of ['adam', 'unknown_1']) assert.deepEqual(scene.occupants.find(p => p.id === id), original.occupants.find(p => p.id === id));
});

test('returning to a room puts you next to the others, not on top of them', () => {
  const location = willow();
  const scene = moveMe(location, moveMe(location, startScene(location), 'kitchen'), 'lounge');
  const you = scene.occupants.find(p => p.kind === 'user');
  for (const other of scene.occupants.filter(p => p.kind !== 'user')) assert.ok(Math.hypot(you.x - other.x, you.y - other.y) >= PERSON_SPACING - 1e-6);
});

test('several new people added at the same default spot each get their own place', () => {
  const location = willow();
  let scene = startScene(location);
  for (const name of ['Bella', 'Ben', 'Cara', 'Dov', 'Eli']) {
    const id = name.toLowerCase();
    const spot = findFreeSpot(location, 'lounge', { x: 6, y: 4.5 }, scene.occupants);
    scene = settleOccupants(location, { ...scene, occupants: [...scene.occupants, { id, name, kind: 'known', color: '#7FC8A9', roomId: 'lounge', ...spot }] }, { [id]: { avoidFurniture: false } }).scene;
  }
  assert.equal(scene.occupants.length, 8);
  assert.ok(closest(location, scene.occupants) >= PERSON_SPACING - 1e-6);
});

test('people keep clear of the walls and, when placed for you, of furniture', () => {
  const location = willow();
  const spot = findFreeSpot(location, 'kitchen', { x: 0, y: 0 }, []);
  assert.ok(spot.x >= .75 && spot.y >= .75);
  const onTable = findFreeSpot(location, 'kitchen', { x: 5, y: 4.5 }, []);
  const table = location.furniture.find(item => item.id === 'kitchen_table');
  assert.ok(onTable.x <= table.x - .3 || onTable.x >= table.x + table.width + .3 || onTable.y <= table.y - .3 || onTable.y >= table.y + table.height + .3);
  // Placing someone yourself may sit them at a table.
  const seated = findFreeSpot(location, 'kitchen', { x: 5, y: 4.5 }, [], { avoidFurniture: false });
  assert.deepEqual(seated, { x: 5, y: 4.5 });
});

test('shrinking a room settles its people and names who moved', () => {
  const location = willow();
  let scene = startScene(location);
  scene = { ...scene, occupants: [...scene.occupants, { id: 'cara', name: 'Cara', kind: 'known', color: '#E9B872', roomId: 'lounge', x: 11.5, y: 8.5 }] };
  const smaller = structuredClone(location);
  smaller.rooms[0] = { ...smaller.rooms[0], height: 8 };
  const [checked] = normalizeBuildingLocations([smaller], { strict: true });
  const clamped = normalizeBuildingScene(scene, [checked]);
  const { scene: settled, moved } = settleOccupants(checked, clamped);
  assert.ok(closest(checked, settled.occupants) >= PERSON_SPACING - 1e-6);
  assert.deepEqual(moved.map(person => person.name), ['Cara']);
  const tooSmall = structuredClone(location); tooSmall.rooms[0] = { ...tooSmall.rooms[0], width: 10 }; tooSmall.openings = tooSmall.openings.filter(item => item.id !== 'lounge_hall');
  assert.throws(() => normalizeBuildingLocations([tooSmall], { strict: true }), /Willow House, furnishing \d+ \(Armchair\) must fit inside Lounge\. Move or resize it first\./);
});

test('a crowded room packs people closer, then reports that it is full', () => {
  const location = willow();
  location.rooms[5] = { ...location.rooms[5], width: 2.2, height: 2.2 };
  location.openings = location.openings.filter(item => item.roomId !== 'bathroom');
  location.furniture = location.furniture.filter(item => item.roomId !== 'bathroom');
  const [small] = normalizeBuildingLocations([location], { strict: true });
  // Add people one at a time at the middle of the room, as the person editor does.
  let scene = { mode: 'inside', locationId: small.id, roomId: 'lounge', occupants: [{ id: 'self', name: '{user}', kind: 'user', color: '#6EA8F5', roomId: 'lounge', x: 6, y: 4.5 }] };
  const names = [];
  for (let index = 0; index < 6; index++) {
    const id = 'p' + index;
    const result = settleOccupants(small, { ...scene, occupants: [...scene.occupants, { id, name: 'P' + index, kind: 'known', color: '#E88187', roomId: 'bathroom', x: 1.1, y: 1.1 }] }, { [id]: { avoidFurniture: false } });
    if (result.unplaced.length) { assert.deepEqual(result.unplaced.map(person => person.id), [id]); break; }
    scene = result.scene; names.push(id);
    if (index === 1) assert.deepEqual(result.moved.map(person => person.id), ['p0'], 'the first person steps aside and is named');
  }
  assert.equal(names.length, 4, 'a closet of 1.1 by 1.1 m holds four people');
  const inRoom = scene.occupants.filter(person => person.roomId === 'bathroom');
  assert.ok(closest(small, inRoom) >= MIN_PERSON_SPACING - 1e-6);
  for (const person of inRoom) assert.ok(person.x >= .55 - 1e-6 && person.x <= 1.65 + 1e-6 && person.y >= .55 - 1e-6 && person.y <= 1.65 + 1e-6);
});

test('finding spots stays quick at the limits', () => {
  const big = normalizeBuildingLocations([{ id: 'hall', name: 'Great Hall', description: '', width: 100, height: 100, revision: 1, rooms: [{ id: 'main', name: 'Main', x: 0, y: 0, width: 100, height: 100 }], openings: [], furniture: [] }], { strict: true })[0];
  const occupants = Array.from({ length: 60 }, (_, index) => ({ id: 'p' + index, name: 'P' + index, kind: index ? 'known' : 'user', color: '#E88187', roomId: 'main', x: 50, y: 50 }));
  const started = performance.now();
  const { scene, unplaced } = settleOccupants(big, { mode: 'inside', locationId: 'hall', roomId: 'main', occupants });
  assert.ok(performance.now() - started < 400, `took ${Math.round(performance.now() - started)} ms`);
  assert.equal(unplaced.length, 0);
  assert.ok(closest(big, scene.occupants) >= PERSON_SPACING - 1e-6);
});

test('marker letters: one letter normally, two when first letters clash', () => {
  const labels = markerLabels([
    { id: 'self', name: '{user}', kind: 'user' }, { id: 'a', name: 'Adam', kind: 'known' }, { id: 'q', name: 'Unknown', kind: 'unknown' },
    { id: 'b1', name: 'Bella', kind: 'known' }, { id: 'b2', name: 'Ben', kind: 'known' }, { id: 'u', name: 'Uma', kind: 'known' },
  ]);
  assert.equal(labels.get('a'), 'A');
  assert.equal(labels.get('q'), '?');
  assert.equal(labels.get('b1'), 'Ba');
  assert.equal(labels.get('b2'), 'Bn');
  assert.equal(labels.get('u'), 'U');
  const twins = markerLabels([{ id: 'x', name: 'Anna', kind: 'known' }, { id: 'y', name: 'Anna', kind: 'known' }]);
  assert.notEqual(twins.get('x'), twins.get('y'));
  assert.equal(markerInk('#F2D16B'), '#132331');
  assert.equal(markerInk('#3B2A6E'), '#FFFFFF');
});

test('a door added twice on a shared wall is caught when you add it, not in older saves', () => {
  const location = willow();
  assert.deepEqual(openingConflicts(location), []);
  const doubled = structuredClone(location);
  doubled.openings.push({ id: 'kitchen_lounge', roomId: 'kitchen', type: 'door', wall: 'west', offset: 5, width: 1.8 });
  const [checked] = normalizeBuildingLocations([doubled], { strict: true });
  assert.equal(openingConflicts(checked).length, 1);
  assert.match(openingConflicts(checked)[0].message, /overlaps the door in Lounge|overlaps the door in Kitchen/);
  assert.throws(() => checkNewOpeningConflicts(location, checked), /shared wall/);
  // Saving something else in a building that already had the overlap is not blocked.
  const renamed = structuredClone(checked); renamed.name = 'Willow Cottage';
  assert.doesNotThrow(() => checkNewOpeningConflicts(checked, renamed));
});

test('importing a changed building with the same name keeps both, as a named copy, once', () => {
  const location = willow();
  const changed = structuredClone(location); changed.rooms[0].name = 'Sitting room';
  const first = mergeLocationPack([location], [changed]);
  assert.equal(first.added, 1);
  assert.deepEqual(first.renamed, [{ from: 'Willow House', to: 'Willow House (copy)' }]);
  assert.equal(first.locations[1].rooms[0].id, 'lounge');
  assert.notEqual(first.locations[1].id, 'willow_house');
  const again = mergeLocationPack(first.locations, [changed]);
  assert.equal(again.added, 0);
  assert.equal(again.skipped, 1);
  const other = structuredClone(changed); other.rooms[0].name = 'Den';
  assert.equal(mergeLocationPack(first.locations, [other]).renamed[0].to, 'Willow House (copy 2)');
  // Long names are cut to make room for "(copy)"; importing again is still skipped.
  const long = structuredClone(changed); long.name = 'The Very Long Name Of A Grand Old Lakeside Boarding House And Its Annex';
  const original = structuredClone(location); original.name = long.name;
  const once = mergeLocationPack([original], [long]);
  assert.equal(once.added, 1);
  assert.equal(mergeLocationPack(once.locations, [long]).added, 0);
});

test('mistakes are explained with the building, room and field names', () => {
  const location = willow();
  const badRoom = structuredClone(location); badRoom.rooms[0].x = 'left';
  assert.throws(() => normalizeBuildingLocations([badRoom], { strict: true }), /Willow House, room 1 \(Lounge\): the left position \(X\)/);
  const scene = startScene(location);
  scene.occupants.push({ id: 'lena', name: 'Lena', kind: 'known', color: '#AA0000', roomId: 'lounge', x: 40, y: 1 });
  assert.throws(() => normalizeBuildingScene(scene, [location], { strict: true }), /person 4 \(Lena\): the left position \(X\) must fit inside Lounge/);
  const wide = structuredClone(location); wide.rooms[0].width = 14;
  assert.throws(() => normalizeBuildingLocations([wide], { strict: true }), /Kitchen and Lounge overlap\. Rooms may share a wall but cannot overlap/);
  const badId = structuredClone(location); badId.rooms[0].id = 'bad id!';
  assert.throws(() => normalizeBuildingLocations([badId], { strict: true }), /the ID must be up to 80 letters, numbers, - or _\./);
});

test('the plan fans out markers that would overlap and marks you with a gold ring', () => {
  const location = willow();
  const scene = startScene(location);
  scene.occupants = scene.occupants.map(person => ({ ...person, roomId: 'lounge', x: 6, y: 4.5 }));
  const svg = renderBuildingDiagram(location, scene);
  const spots = [...svg.matchAll(/class="bd-person[^"]*" transform="translate\(([\d.-]+) ([\d.-]+)\)"/g)].map(m => [Number(m[1]), Number(m[2])]);
  assert.equal(spots.length, 3);
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) assert.ok(Math.hypot(spots[i][0] - spots[j][0], spots[i][1] - spots[j][1]) >= 18);
  assert.match(svg, /bd-you-ring[^>]*stroke="#F0C98E"/);
});

test('the plan offers Move me here on a selected room, counts people and scales with zoom', () => {
  const location = willow();
  const scene = startScene(location);
  const plain = renderBuildingDiagram(location, scene, { selectedRoomId: 'lounge' });
  assert.doesNotMatch(plain, /bd-move-here/);
  const other = renderBuildingDiagram(location, scene, { selectedRoomId: 'kitchen' });
  assert.match(other, /class="bd-move-here"[^>]*data-action="layout:room-current"[^>]*data-room-id="kitchen"/);
  assert.match(other, /aria-label="Lounge[^"]*3 people/);
  assert.match(renderBuildingDiagram(location, scene, { zoom: .8 }), /width:80%/);
  assert.match(renderBuildingDiagram(location, scene, { zoom: 1.3 }), /width:130%/);
  assert.doesNotMatch(renderBuildingDiagram(location, scene, { selectedRoomId: 'kitchen', moveHere: false }), /bd-move-here/);
  assert.equal(zoomLimit(location), 1.5);
  assert.ok(zoomLimit({ ...location, width: 100 }) > 3);
  const editing = renderBuildingDiagram(location, scene, { editing: true });
  assert.match(editing, /data-draggable="true"/);
  assert.match(editing, /data-unit="\d+"/);
});

test('the Move me here button never covers people, and tiny rooms still separate markers', () => {
  const location = willow();
  const scene = startScene(location);
  scene.occupants.push(...[1.5, 4.5, 7.5].flatMap((y, row) => [1.5, 4, 6.5].map((x, column) => ({ id: `k${row}${column}`, name: `K${row}${column}`, kind: 'known', color: '#7FC8A9', roomId: 'kitchen', x, y }))));
  const svg = renderBuildingDiagram(location, scene, { selectedRoomId: 'kitchen' });
  const pill = /class="bd-move-here"[^>]*>(?:<title>[^<]*<\/title>)?<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg);
  if (pill) {
    const [x, y, w, h] = pill.slice(1).map(Number);
    for (const m of svg.matchAll(/class="bd-person[^"]*" transform="translate\(([\d.-]+) ([\d.-]+)\)"/g)) {
      const px = Number(m[1]), py = Number(m[2]);
      assert.ok(px + 11 < x || px - 11 > x + w || py + 11 < y || py - 11 > y + h, 'pill covers a marker');
    }
  }
  // Older data with three people stacked in a 2 x 2 closet is fanned out on the plan.
  const closet = structuredClone(location);
  closet.rooms[5] = { ...closet.rooms[5], width: 2, height: 2 };
  closet.openings = closet.openings.filter(item => item.roomId !== 'bathroom');
  closet.furniture = closet.furniture.filter(item => item.roomId !== 'bathroom');
  const stacked = startScene(closet);
  stacked.occupants.push(...['Ann', 'Bob', 'Cat'].map(name => ({ id: name, name, kind: 'known', color: '#E88187', roomId: 'bathroom', x: 1, y: 1 })));
  const spots = [...renderBuildingDiagram(closet, stacked).matchAll(/class="bd-person[^"]*" transform="translate\(([\d.-]+) ([\d.-]+)\)"/g)].map(m => [Number(m[1]), Number(m[2])]);
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) assert.ok(Math.hypot(spots[i][0] - spots[j][0], spots[i][1] - spots[j][1]) >= 18);
});

test('furniture can be moved, moved into another room, resized and turned, always inside its room', () => {
  const location = willow();
  const valid = value => normalizeBuildingLocations([value], { strict: true })[0];
  // Moving within the Lounge, pushed back inside when dragged past a wall.
  let next = valid(placeFurniture(location, 'lounge_sofa', 'lounge', 30, -4));
  let sofa = next.furniture.find(item => item.id === 'lounge_sofa');
  assert.deepEqual([sofa.roomId, sofa.x, sofa.y], ['lounge', 12 - 4.2, 0]);
  // Into the Kitchen.
  next = valid(placeFurniture(location, 'lounge_sofa', 'kitchen', 1, 6));
  sofa = next.furniture.find(item => item.id === 'lounge_sofa');
  assert.deepEqual([sofa.roomId, sofa.x, sofa.y], ['kitchen', 1, 6]);
  // Too big for the room it is dropped in.
  const big = structuredClone(location); big.furniture.find(item => item.id === 'lounge_sofa').width = 10;
  assert.throws(() => placeFurniture(valid(big), 'lounge_sofa', 'kitchen', 0, 0), /Sofa is too big for Kitchen/);
  // Resizing stays inside the room and above the smallest size.
  next = valid(resizeFurniture(location, 'lounge_sofa', 40, .01));
  sofa = next.furniture.find(item => item.id === 'lounge_sofa');
  assert.deepEqual([sofa.width, sofa.height], [11, .2]);
  // Turning swaps the footprint around its middle and adds a quarter turn.
  next = valid(turnFurniture(location, 'lounge_sofa'));
  sofa = next.furniture.find(item => item.id === 'lounge_sofa');
  assert.deepEqual([sofa.width, sofa.height, sofa.rotation, sofa.x, sofa.y], [1.8, 4.2, 90, 2.2, .8]);
  const four = [0, 1, 2, 3].reduce(current => valid(turnFurniture(current, 'lounge_sofa')), location).furniture.find(item => item.id === 'lounge_sofa');
  assert.deepEqual([four.width, four.height, four.rotation], [4.2, 1.8, 0]);
  const tight = structuredClone(location); tight.furniture.find(item => item.id === 'lounge_sofa').width = 9.5;
  assert.throws(() => turnFurniture(valid(tight), 'lounge_sofa'), /no space to turn Sofa in Lounge/);
});

test('doors and windows slide along their own wall and stay on it', () => {
  const location = willow();
  const moved = normalizeBuildingLocations([slideOpening(location, 'lounge_window', 7.25)], { strict: true })[0].openings.find(item => item.id === 'lounge_window');
  assert.deepEqual([moved.wall, moved.offset], ['north', 7.25]);
  const end = slideOpening(location, 'lounge_window', 50).openings.find(item => item.id === 'lounge_window');
  assert.equal(end.offset, 12 - 4);
  const start = slideOpening(location, 'lounge_west_window', -3).openings.find(item => item.id === 'lounge_west_window');
  assert.equal(start.offset, 0);
  assert.throws(() => slideOpening(location, 'missing', 1), /no longer in this building/);
});

test('the plan offers drag handles for furniture and openings only in edit mode', () => {
  const location = willow();
  const scene = startScene(location);
  const view = renderBuildingDiagram(location, scene);
  assert.doesNotMatch(view, /bd-handles|bd-furniture[^"]*"[^>]*data-draggable/);
  const editing = renderBuildingDiagram(location, scene, { editing: true });
  assert.equal((editing.match(/class="bd-handles"/g) || []).length, location.furniture.length);
  assert.match(editing, /class="bd-furniture[^"]*"[^>]*data-draggable="true"/);
  assert.match(editing, /class="bd-opening[^"]*"[^>]*data-draggable="true" data-wall="north"/);
  assert.match(editing, /data-action="layout:furniture-rotate"/);
  assert.doesNotMatch(editing, /<g class="bd-furniture[^>]*>(?:(?!<\/g><g class="bd-handles").)*bd-turn-handle/s, 'handles are not nested in the furniture button');
});

test('what a shape cuts off a room holds no furniture, doors or windows after an edit by hand', () => {
  const room = (more = {}) => ({ id: 'den', name: 'Den', x: 0, y: 0, width: 12, height: 10, ...more }), piece = (id, type, x, y, width, height) => ({ id, roomId: 'den', type, name: id, x, y, width, height, rotation: 0 });
  const plain = normalizeBuildingLocations([{ id: 'house', name: 'House', width: 12, height: 10, rooms: [room()], openings: [{ id: 'door', roomId: 'den', type: 'door', wall: 'north', offset: 9, width: 1.8 }, { id: 'pane', roomId: 'den', type: 'window', wall: 'east', offset: 1, width: 2 }], furniture: [piece('Bed', 'bed', 8, 1, 3.4, 4), piece('Chest', 'chest', 1, 7, 2, 1), piece('Rug', 'rug', 1, 1, 10, 8)] }], { strict: true })[0];
  // The top right corner is cut away: 5.04 x 4.2 of it.
  const shaped = settleShapes(plain, { ...plain, rooms: [room({ shape: { kind: 'l', at: 'ne' } })] });
  const inside = (location, item) => boxInShape(location.rooms[0], item);
  assert.ok(shaped.furniture.every(item => inside(shaped, item)), JSON.stringify(shaped.furniture));
  assert.deepEqual(shaped.furniture.find(item => item.id === 'Chest'), plain.furniture.find(item => item.id === 'Chest'), 'what stands in the room stays where it is');
  for (const opening of shaped.openings) { const [from, to] = wallSpan(shaped.rooms[0], opening.wall); assert.ok(opening.offset >= from && opening.offset + opening.width <= to, opening.id); }
  normalizeBuildingLocations([shaped], { strict: true });
  // Dragged, resized or turned into the corner that is not there, a piece stays in the room.
  const dragged = settleShapes(shaped, placeFurniture(shaped, 'Chest', 'den', 10, 0)), chest = dragged.furniture.find(item => item.id === 'Chest');
  assert.ok(inside(dragged, chest) && (chest.x > 1 || chest.y < 7), `${chest.x}, ${chest.y}`);
  const wide = resizeFurniture({ ...shaped, furniture: [piece('Table', 'table', 4, 1, 2, 2)] }, 'Table', 7, 5).furniture[0];
  assert.ok(boxInShape(shaped.rooms[0], wide) && wide.width * wide.height > 4, `${wide.width} x ${wide.height}`);
});
