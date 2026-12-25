import test from 'node:test';
import assert from 'node:assert/strict';
import { addRoomTo, savedRoomFor, sketchBuilding, sketchRoomId, trackPlaces } from '../extension/ui/building-track.js';
import { placePeople, whereabouts } from '../extension/ui/building-people.js';
import { openingsAround } from '../extension/ui/building-furnish.js';
import { freshChatState } from '../extension/ui/workspace-state.js';
import { renderBuildingPanel, invalidateBuildingTransientState } from '../extension/ui/building-layout.js';
import { levelName, levelOf } from '../extension/ui/building-model.js';
import { markerLabels, renderBuildingDiagram } from '../extension/ui/building-diagram.js';

const plan = (name, rooms) => sketchBuilding({ name, rooms: rooms.map(room => ({ name: room })) }, 'plan');
const roomOf = (location, name) => location.rooms.find(room => room.id === sketchRoomId(location, { name }));
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// people: { Name: position }, 'you' being the user, Subaru.
function scene(location, room, { you = '', ...people }) {
  const result = placePeople(location, roomOf(location, room).id, Object.entries(people).map(([name, position]) => ({ name, position })), () => '', { name: 'Subaru', position: you });
  const at = name => result.drawn.find(person => name === 'you' ? person.kind === 'user' : person.name === name), roomName = name => { const id = at(name)?.roomId; return location.rooms.find(room => room.id === id)?.name; };
  return { ...result, at, roomName };
}
const within = (spot, piece, by = 0) => spot.x >= piece.x - by && spot.x <= piece.x + piece.width + by && spot.y >= piece.y - by && spot.y <= piece.y + piece.height + by;
const pieceIn = (location, room, type) => location.furniture.find(item => item.roomId === roomOf(location, room).id && item.type === type);

test('someone in another part of the building or outside it is not in your room', () => {
  const mansion = plan('Roswaal Mansion', ['Living Room', 'Kitchen', "Rem's Room"]);
  const seen = scene(mansion, 'Living Room', {
    you: 'Sitting on the sofa', Rem: 'Out in the hallway', Ram: 'In the kitchen', Emilia: 'Waiting in the cellar', Otto: 'Outside on the street', Petra: 'On the balcony',
    Puck: 'In the library, reading', Garfiel: 'Outside the door', Felt: 'By the window', Julius: 'In the next room', Reinhard: 'Gone to the kitchen for water', Mimi: 'Upstairs in the hallway',
  });
  assert.deepEqual(['Rem', 'Ram', 'Garfiel', 'Felt', 'Reinhard'].map(seen.roomName), ['Hallway', 'Kitchen', 'Hallway', 'Living Room', 'Kitchen']);
  assert.deepEqual(Object.fromEntries(seen.away.map(person => [person.name, person.note])), { Emilia: 'not explored yet', Otto: '', Petra: '', Puck: 'not explored yet', Julius: '' });
  // Rem's room is upstairs, so the hallway there has been seen.
  assert.ok(levelOf(mansion.rooms.find(room => room.id === seen.at('Mimi').roomId)) > 1);
  assert.equal(seen.drawn.length + seen.left.length + seen.away.length, 12);
  // Whoever is with them is there too, and nobody else.
  const pair = scene(mansion, 'Living Room', { Rem: 'In the kitchen', Ram: 'Beside Rem', Otto: 'Beside Subaru' });
  assert.deepEqual(['Ram', 'Otto', 'you'].map(pair.roomName), ['Kitchen', 'Living Room', 'Living Room']);
});

test('naming a room without being in it keeps someone where they are', () => {
  const mansion = plan('Roswaal Mansion', ['Master Bedroom', 'Kitchen', "Rem's Room"]), room = roomOf(mansion, 'Master Bedroom');
  for (const position of ['In the room, near the door', 'In the bedroom doorway', 'Blocking the hallway door', 'Peering into the hallway from the doorway', 'Dressed in her kitchen apron, standing by the bed', 'Holding a kitchen knife',
    'Has just returned from the garden, standing by the window', 'In the open doorway, half in the hallway', 'At the bathroom door', 'Close by, in the mansion', 'In the same stuffy room', 'By the window overlooking the courtyard',
    'Watching the street from the window', 'Beside Ms. Hall', 'Standing in the path of the door', 'In the street-facing window seat', "In the capital's finest dress, by the bed", 'Walking toward the kitchen', 'At home', 'Inside the wardrobe', 'In the crowd', '', 'Near you']) assert.equal(whereabouts(mansion, room, position, 'Ram'), null, position);
  // The user stands beside them, so they are here.
  assert.equal(scene(mansion, 'Master Bedroom', { Rem: 'On the bed beside you, in the guest quarters' }).roomName('Rem'), 'Master Bedroom');
  const inn = plan('Red Fox Inn', ['Common Room', 'Guest Room']);
  assert.equal(whereabouts(inn, roomOf(inn, 'Common Room'), 'In the inn, by the fire'), null);
  assert.equal(whereabouts(inn, roomOf(inn, 'Common Room'), 'At the Town Hall').room, null);
});

test('"in the kitchen doorway" is the door to that room', () => {
  const mansion = plan('Roswaal Mansion', ['Hallway', 'Kitchen', 'Living Room']), hall = roomOf(mansion, 'Hallway'), kitchen = roomOf(mansion, 'Kitchen');
  for (const position of ['In the kitchen doorway', 'By the kitchen door', 'At the door to the kitchen', 'On the threshold of the kitchen']) {
    const rem = scene(mansion, 'Hallway', { Rem: position }).at('Rem');
    assert.equal(rem.roomId, hall.id, position);
    const x = hall.x + rem.x, y = hall.y + rem.y, wall = kitchen.y < hall.y ? kitchen.y + kitchen.height : kitchen.y;
    assert.ok(x > kitchen.x && x < kitchen.x + kitchen.width && Math.abs(y - wall) < 2.6, `${position}: ${x},${y}`);
  }
  // From a room with a hallway between, the door that leads out of it.
  const living = roomOf(mansion, 'Living Room'), door = openingsAround(mansion, living).find(item => item.type === 'door'), rem = scene(mansion, 'Living Room', { Rem: 'In the kitchen doorway' }).at('Rem');
  assert.equal(rem.roomId, living.id);
  assert.ok(Math.abs(rem.x - door.offset - door.width / 2) < 1.5 && Math.min(rem.y, living.height - rem.y) < 2.6);
});

test('people stand, sit and lie where their position says', () => {
  const mansion = plan('Roswaal Mansion', ['Dining Room', 'Master Bedroom', 'Living Room']), table = pieceIn(mansion, 'Dining Room', 'table');
  const dinner = scene(mansion, 'Dining Room', { you: 'Sitting at the head of the table', Emilia: 'Sitting beside Subaru at the table', Roswaal: 'Sitting across from Emilia at the table', Puck: 'On the table', Otto: 'Leaning against the wall', Petra: 'In the corner' });
  const long = table.width >= table.height, you = dinner.at('you');
  assert.ok(long ? you.x < table.x || you.x > table.x + table.width : you.y < table.y || you.y > table.y + table.height, 'at an end of the table');
  assert.ok(gap(dinner.at('Emilia'), you) < 3.5);
  assert.ok(dinner.at('Emilia').y > table.y + table.height !== dinner.at('Roswaal').y > table.y + table.height, 'on the two sides of the table');
  assert.ok(within(dinner.at('Puck'), table));
  const dining = roomOf(mansion, 'Dining Room'), edge = spot => Math.min(spot.x, spot.y - 1.4, dining.width - spot.x, dining.height - spot.y);
  assert.ok(edge(dinner.at('Otto')) < 1.6);
  assert.ok(Math.min(dinner.at('Petra').x, dining.width - dinner.at('Petra').x) < 3 && Math.min(dinner.at('Petra').y, dining.height - dinner.at('Petra').y) < 3);
  // Two people share the bed.
  const bed = pieceIn(mansion, 'Master Bedroom', 'bed'), night = scene(mansion, 'Master Bedroom', { you: 'Lying in bed', Emilia: 'In bed beside Subaru', Rem: 'At the foot of the bed' });
  assert.ok(within(night.at('you'), bed) && within(night.at('Emilia'), bed) && !within(night.at('Rem'), bed));
  assert.ok(night.at('Rem').y > bed.y + bed.height);
  // Beside the user, whoever is listed first and however the reply calls them.
  const window = scene(mansion, 'Living Room', { you: 'Standing by the window', Rem: 'At your side', Ram: "On Subaru's left", Felt: 'Across the room from Subaru' });
  assert.ok(gap(window.at('Rem'), window.at('you')) < 3.2 && gap(window.at('Ram'), window.at('you')) < 3.2);
  assert.ok(gap(window.at('Felt'), window.at('you')) > 5);
});

test('a longer name is not taken for a shorter one', () => {
  const inn = plan('Red Fox Inn', ['Common Room']);
  const { at } = scene(inn, 'Common Room', { Tomas: 'By the door', 'Tomas Hale': 'By the fire', 'Thug 1': 'By the door', 'Thug 2': 'By the fire', Mira: 'Beside Tomas Hale', Cook: 'Behind Thug 2' });
  assert.ok(gap(at('Mira'), at('Tomas Hale')) < gap(at('Mira'), at('Tomas')));
  assert.ok(gap(at('Cook'), at('Thug 2')) < gap(at('Cook'), at('Thug 1')));
});

test('there is room behind the bar for whoever serves there', () => {
  for (const [building, room] of [['Copper Lantern Inn', 'Common Room'], ['Old Harbor Pub', 'Bar']]) {
    const inn = plan(building, [room]), bar = pieceIn(inn, room, 'counter'), { at } = scene(inn, room, { Mira: 'Behind the bar', Tomas: 'At the bar' });
    assert.ok(at('Mira').y < bar.y && at('Tomas').y > bar.y + bar.height, building);
    const named = scene(inn, room, { Mira: `Behind the ${room.toLowerCase()} counter, reaching over its edge` }).at('Mira');
    assert.ok(named.y < bar.y, building);
  }
});

test('positions in other languages put people in the right room and place', () => {
  const mansion = plan('Roswaal Mansion', ['Living Room', 'Kitchen']), sofa = pieceIn(mansion, 'Living Room', 'sofa');
  for (const position of ['In der Küche', 'Dans la cuisine', 'En la cocina', 'In cucina', 'Na cozinha', 'W kuchni', 'На кухне', 'Mutfakta', '在厨房里', '台所にいる', '부엌에 있다']) assert.equal(scene(mansion, 'Living Room', { Rem: position }).roomName('Rem'), 'Kitchen', position);
  for (const position of ['Kommt aus der Küche', 'An der Küchentür', 'Sort de la cuisine', 'Cerca de la puerta de la cocina', 'Рядом с дверью кухни', '厨房门口', '台所に向かっている', 'Steht am Fenster']) assert.equal(scene(mansion, 'Living Room', { Rem: position }).roomName('Rem'), 'Living Room', position);
  for (const position of ['Sitzt auf dem Sofa', 'Сидит на диване', 'ソファに座っている', 'Assise sur le canapé', 'Sentada en el sofá']) assert.ok(within(scene(mansion, 'Living Room', { Rem: position }).at('Rem'), sofa), position);
});

test('nobody is missing, on another person or in a wall, however many there are', () => {
  const castle = plan('Karsten Castle', ['Great Hall', 'Closet', 'Throne Room']), positions = ['Beside Subaru', 'By the door', 'Leaning against the wall', 'In the corner', 'In the library', '', 'Sitting on the bench', 'By the window'];
  for (const room of ['Great Hall', 'Closet', 'Throne Room']) for (const count of [1, 4, 10, 20, 70]) {
    const people = Array.from({ length: count }, (_, n) => ({ name: `Guest ${n + 1}`, position: positions[n % positions.length] }));
    const { drawn, left, away } = placePeople(castle, roomOf(castle, room).id, people, () => '', { name: 'Subaru', position: '' });
    assert.equal(drawn.length + left.length + away.length, count + 1);
    for (const person of drawn) {
      const inside = castle.rooms.find(item => item.id === person.roomId);
      assert.ok(person.x >= .85 && person.y >= .85 && person.x <= inside.width - .85 && person.y <= inside.height - .85);
      assert.ok(drawn.every(other => other === person || other.roomId !== person.roomId || gap(other, person) >= 1.74));
    }
  }
});

test('marker letters agree with the names', () => {
  const letters = names => { const people = names.map((name, n) => ({ id: `p${n}`, name, kind: 'known' })), labels = markerLabels(people); return people.map(person => labels.get(person.id)); };
  assert.deepEqual(letters(['Thug 1', 'Thug 2', 'Thug 11']), ['T1', 'T2', 'T11']);
  assert.deepEqual(letters(['Lady Emilia', 'Lady Beatrice']), ['Le', 'Lb']);
  assert.deepEqual(letters(['The King', 'The Queen']), ['K', 'Q']);
  const mixed = letters(['Tomas', 'Tomas Hale', 'T…', 'Guard 3', 'Guard 3', 'Guard', 'Tan man', 'Tall man', 'Thin man']);
  assert.equal(new Set(mixed).size, mixed.length);
  // The plan uses the same letters as the list beside it, which also names people who are elsewhere.
  const inn = plan('Red Fox Inn', ['Common Room']), { scene: placed, drawn, away } = placePeople(inn, inn.rooms[0].id, [{ name: 'Tomas', position: '' }, { name: 'Tomas Hale', position: 'In the cellar' }]);
  assert.match(renderBuildingDiagram(inn, placed, { everyone: [...drawn, ...away] }), />To<\/text>|>Ts<\/text>/);
});

test('the list beside the plan counts your room and names where the others are', () => {
  invalidateBuildingTransientState();
  const values = freshChatState().values, person = (who, value) => ({ op: 'set', who, field: 'position', value });
  const state = { nativeMode: true, values, host: { worldState: { user: 'Subaru', latest: 3, replies: [{ key: 'w'.padEnd(17, '0'), index: 2, part: 'world', ops: [{ op: 'scene', field: 'location', value: 'Living room, ground floor, Roswaal Mansion' }, person('Rem', 'By the window'), person('Ram', 'In the kitchen'), person('Otto', 'Out in the hallway')] }] } } };
  const html = renderBuildingPanel(state), text = html.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(text, /In the scene 2 people here/);
  assert.match(text, /Not in this room/);
  assert.match(text, /Ram In the kitchen, not explored yet/);
  assert.match(text, /Otto Out in the hallway/);
  assert.match(html, /aria-label="Living room\. Your current room\. 2 people\. Select room\."/);
  assert.doesNotMatch(html, /data-person-id="person_2"/, 'Ram is on no room of the plan');
});

test('how a room is just now changes neither which room it is nor its kind', () => {
  const track = lines => trackPlaces({ history: lines.map((value, index) => ({ index, value })) });
  const { place, buildings } = track(['Kitchen, Roswaal Mansion', 'Burnt kitchen, Roswaal Mansion', 'Candle-lit kitchen, Roswaal Mansion', 'Roswaal Mansion, kitchen in ruins', 'Smoke-filled kitchen']);
  assert.deepEqual([buildings.length, buildings[0].rooms.length, place.room.name, place.room.visits], [1, 1, 'Kitchen', 5]);
  for (const [line, building, room] of [['Dark cellar, Dark Tower', 'Dark Tower', 'Cellar'], ['Empty tavern common room, Red Fox Inn', 'Red Fox Inn', 'Common room'], ['Cold storage, Maple Bakery', 'Maple Bakery', 'Cold storage'], ['Barred cell, Karsten Castle dungeon', 'Karsten Castle', 'Barred cell'],
    ['Shop floor, Maple Bakery', 'Maple Bakery', 'Shop floor'], ['Abandoned Mill, attic', 'Abandoned Mill', 'Attic']]) { const { place } = track([line]); assert.deepEqual([place.building?.name, place.room?.name], [building, room], line); }
  assert.ok(track(['Barred cell, Karsten Castle dungeon']).place.level < 0);
  assert.equal(track(['Cell, second basement level, County Prison']).place.level, -2);
  // A plan saved under the longer name still finds its room.
  const saved = plan('Roswaal Mansion', ['Burnt kitchen']);
  assert.equal(savedRoomFor(saved, { name: 'Kitchen', level: 1 })?.name, 'Burnt kitchen');
  // Rooms to sleep in have a bed.
  for (const [building, room] of [['Red Fox Inn', 'Room 12'], ['Red Fox Inn', 'Your room'], ['Old House', 'Attic bedroom']]) assert.ok(pieceIn(plan(building, [room]), room, 'bed'), room);
  assert.ok(!pieceIn(plan('Westbrook High School', ['Room 12']), 'Room 12', 'bed'));
});

test('a closet is smaller than a hall, and a room gets a place of its own size', () => {
  const area = room => room.width * room.height;
  for (const building of ['Karsten Castle', 'Roswaal Mansion', 'Old House', 'Red Fox Inn', 'Dark Tower']) {
    const location = plan(building, ['Great Hall', 'Closet', 'Bathroom', 'Living Room']);
    for (const small of ['Closet', 'Bathroom']) assert.ok(area(roomOf(location, small)) <= area(roomOf(location, 'Living Room')) * .8 && area(roomOf(location, small)) < area(roomOf(location, 'Great Hall')) / 2, `${building}: ${small}`);
  }
  assert.ok(pieceIn(plan('Dark Tower', ['Burnt Kitchen', 'Chapel']), 'Chapel', 'bench'));
  // The front door does not open into a kitchen.
  const tower = plan('Dark Tower', ['Kitchen']);
  assert.notEqual(tower.openings.find(item => item.id === 'entrance').roomId, roomOf(tower, 'Kitchen').id);
});

test('a door added to a plan stays clear of what stands along the wall', () => {
  for (const building of ['City Hospital', 'Adventurers Guild', 'Roswaal Mansion']) {
    let location = plan(building, ['Bathroom']);
    for (const name of ['Toilet', 'Pantry', 'Nursery', 'Greenhouse', 'Music Room', 'Armory', 'Ballroom', 'Infirmary']) location = addRoomTo(location, name);
    for (const room of location.rooms.filter(item => !item.unexplored)) for (const door of openingsAround(location, room).filter(item => item.type === 'door')) {
      const zone = door.wall === 'north' ? { x: door.offset, y: 0, width: door.width, height: 1.4 } : door.wall === 'south' ? { x: door.offset, y: room.height - 1.4, width: door.width, height: 1.4 } : door.wall === 'west' ? { x: 0, y: door.offset, width: 1.4, height: door.width } : { x: room.width - 1.4, y: door.offset, width: 1.4, height: door.width };
      for (const item of location.furniture.filter(item => item.roomId === room.id && !['rug', 'stairs'].includes(item.type))) assert.ok(item.x >= zone.x + zone.width || item.x + item.width <= zone.x || item.y >= zone.y + zone.height || item.y + item.height <= zone.y, `${building}, ${room.name}: ${item.name}`);
    }
  }
});

test('the floor tabs use the words of the location line', () => {
  const levels = lines => Object.fromEntries(trackPlaces({ history: lines.map((value, index) => ({ index, value })) }).buildings[0].rooms.map(room => [room.name, room.level]));
  assert.equal(levelName(1), 'Ground floor');
  // Beside a ground floor, the first floor is the one above it.
  assert.deepEqual(levels(['Kitchen, ground floor, Roswaal Mansion', 'Guest room, first floor, Roswaal Mansion', 'Study, 2nd floor, Roswaal Mansion']), { Kitchen: 1, 'Guest room': 2, Study: 3 });
  assert.deepEqual(levels(['Kitchen, first floor, Roswaal Mansion', 'Study, second floor, Roswaal Mansion']), { Kitchen: 1, Study: 2 });
  assert.deepEqual(levels(['Kitchen, ground floor, Roswaal Mansion', 'Kitchen, first floor, Roswaal Mansion']), { Kitchen: 1 });
  assert.deepEqual(levels(['Common room, Maple Bakery', 'Upstairs apartment, Maple Bakery']), { 'Common room': 1, Apartment: 2 });
  const tabs = lines => { invalidateBuildingTransientState(); return renderBuildingPanel({ nativeMode: true, values: freshChatState().values, host: { worldState: { user: '', latest: 9, replies: lines.map((value, n) => ({ key: `w${String(n).padStart(16, '0')}`, index: n * 2, part: 'world', ops: [{ op: 'scene', field: 'location', value }] })) } } }); };
  assert.match(tabs(['Kitchen, ground floor, Roswaal Mansion', 'Guest room, first floor, Roswaal Mansion']), /<p>Roswaal Mansion · 1st floor<\/p>|· 1st floor</);
  assert.match(tabs(['Kitchen, ground floor, Roswaal Mansion', 'Guest room, second floor, Roswaal Mansion']), /· 2nd floor</);
});

test('a position in other words puts someone in the room it names, or in none', () => {
  const mansion = plan('Roswaal Mansion', ['Living Room', 'Kitchen', "Rem's Room"]), room = roomOf(mansion, 'Living Room'), where = position => { const at = whereabouts(mansion, room, position, 'Ram'); return at ? at.room?.name ?? 'away' : 'here'; };
  for (const position of ['Kitchen - by the stove', 'Kitchen: by the stove', 'Roswaal Mansion, Kitchen', 'Roswaal Mansion - kitchen, stirring soup', 'Living room → kitchen', 'Kitchen → by the stove', 'Moved from the living room to the kitchen', 'Went back from the garden to the kitchen', 'Offscreen, in the kitchen']) assert.equal(where(position), 'Kitchen', position);
  for (const position of ['Not present', 'Absent', 'Off-scene', 'elsewhere', 'Gone', 'Gone for water', 'Out of the room', 'No longer present', 'Unknown (last seen in the kitchen)', 'En route to the capital', 'Travelling to the capital', 'The kitchen garden']) assert.equal(where(position), 'away', position);
  for (const position of ['Kitchen → Living Room', 'Moved from the kitchen to the living room', 'Gone quiet by the window', 'Gone to sleep on the sofa', 'Missing a shoe, on the sofa', 'Not here to fight, by the door', 'Travelling with you', 'Heading to the kitchen', 'Kitchen doorway → sofa', 'unknown', 'same as before']) assert.equal(where(position), 'here', position);
  for (const position of ['→ '.repeat(80), 'moved from '.repeat(16), 'x - '.repeat(40)]) { const from = performance.now(); where(position); assert.ok(performance.now() - from < 400); }
});
