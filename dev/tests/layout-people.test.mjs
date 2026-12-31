import test from 'node:test';
import assert from 'node:assert/strict';
import { addRoomTo, savedRoomFor, sketchBuilding, sketchRoomId, trackPlaces } from '../extension/ui/building-track.js';
import { placePeople, whereabouts } from '../extension/ui/building-people.js';
import { openingsAround, outsideStretches } from '../extension/ui/building-furnish.js';
import { farWall } from '../extension/ui/building-rooms.js';
import { wallFacing } from '../extension/ui/building-shapes.js';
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
const pieceIn = (location, room, type) => location.furniture.find(item => item.roomId === roomOf(location, room).id && (item.type === type || type === 'bed' && item.type === 'fourposter'));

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
  const mansion = plan('Roswaal Mansion', ['Hallway', 'Kitchen', 'Living Room']), kitchen = roomOf(mansion, 'Kitchen'), middle = (room, door) => ({ x: room.x + (door.wall === 'west' ? 0 : door.wall === 'east' ? room.width : door.offset + door.width / 2), y: room.y + (door.wall === 'north' ? 0 : door.wall === 'south' ? room.height : door.offset + door.width / 2) });
  const way = middle(kitchen, openingsAround(mansion, kitchen).find(item => item.type === 'door'));
  for (const position of ['In the kitchen doorway', 'By the kitchen door', 'At the door to the kitchen', 'On the threshold of the kitchen']) {
    const rem = scene(mansion, 'Hallway', { Rem: position }).at('Rem');
    // The hallway turns: they stand in the part of it the kitchen is at.
    const hall = mansion.rooms.find(item => item.id === rem.roomId);
    assert.equal(hall.kind, 'hall', position);
    assert.ok(Math.hypot(hall.x + rem.x - way.x, hall.y + rem.y - way.y) < 2.8, `${position}: ${hall.x + rem.x},${hall.y + rem.y}`);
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
  const foot = night.at('Rem');
  assert.ok({ 0: foot.y > bed.y + bed.height, 90: foot.x < bed.x, 180: foot.y < bed.y, 270: foot.x > bed.x + bed.width }[bed.rotation], 'at the foot of the bed');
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
      assert.ok(person.x >= .54 && person.y >= .54 && person.x <= inside.width - .54 && person.y <= inside.height - .54);
      assert.ok(drawn.every(other => other === person || other.roomId !== person.roomId || gap(other, person) >= 1.01));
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

test('a place that is only spoken of, or that something came from, is not where they are', () => {
  const mansion = plan('Roswaal Mansion', ['Kitchen', 'Living Room', 'Hallway', 'Library', 'Bathroom']), kitchen = roomOf(mansion, 'Kitchen');
  for (const position of ['Crouched behind the counter, hiding from the men in the hallway', 'Pacing between the table and the sink, thinking about the fight in the library', 'On a stool by the hearth, mending a coat for the maid in the library',
    'At the table opposite Subaru, telling him what she found in the bathroom', 'Seated on the bench, reading aloud from a book found in the library', 'At the stove; Ram is in the library, so she is cooking alone', 'At the counter, chopping vegetables she brought in from the garden',
    'At the stove, stirring the stew and listening to the voices from the library']) assert.equal(whereabouts(mansion, kitchen, position, 'Rem'), null, position);
  for (const [position, name] of [['On the sofa, reading a book in the living room', 'Living Room'], ['By the window, talking to Ram in the library', 'Library'], ['Fast asleep on the couch, in the living room', 'Living Room'], ['Kneeling, scrubbing the tiles in the bathroom', 'Bathroom']]) assert.equal(whereabouts(mansion, kitchen, position, 'Rem')?.room?.name, name, position);
});

test('a building whose name opens with its kind is that building, not one of its rooms', () => {
  const track = (...lines) => trackPlaces({ history: lines.map((value, index) => ({ value, index })) });
  for (const [line, building, room] of [['Castle Harrow, Great Hall', 'Castle Harrow', 'Great Hall'], ['Library, second floor, Castle Harrow', 'Castle Harrow', 'Library'], ['Room 12, Hotel Astoria, Paris', 'Hotel Astoria', 'Room 12'],
    ['Villa Rosa, Kitchen', 'Villa Rosa', 'Kitchen'], ['Fort Kael, Barracks', 'Fort Kael', 'Barracks'], ['Castle Harrow throne room', 'Castle Harrow', 'Throne room'], ["Castle Harrow's library", 'Castle Harrow', 'Library'],
    ['Common room, Inn of the Prancing Pony, Bree', 'Inn of the Prancing Pony', 'Common room'], ['Tower of Dawn, study', 'Tower of Dawn', 'Study'],
    // A town may be called so too, and then the inn in it is the building.
    ['Fort Kael, Red Lion Inn, common room', 'Red Lion Inn', 'Common room']]) {
    const { place } = track(line);
    assert.deepEqual([place.status, place.building?.name, place.room?.name], ['inside', building, room], line);
  }
  assert.equal(track('Courtyard, Castle Harrow').place.near, 'Castle Harrow');
  for (const line of ['Church Street', 'Castle Town, Market Square', 'Castle Walls', 'School Bus', 'Fort Worth, Texas', 'Temple District']) assert.notEqual(track(line).place.status, 'inside', line);
  const { place, buildings } = track('Castle Harrow, Great Hall', 'Courtyard, Castle Harrow', 'Kitchen, Castle Harrow', 'Library');
  assert.deepEqual([place.building.name, buildings.length, place.building.rooms.map(room => room.name).join()], ['Castle Harrow', 1, 'Great Hall,Kitchen,Library']);
});

// One reply after another in the same place: whoever has gone nowhere stays where they were.
function told(location, room, replies) {
  const was = {}, id = roomOf(location, room).id;
  return replies.map(positions => {
    const of = name => ({ position: positions[name] ?? '', was: (was[name] ??= []).slice(0, 4) }), names = Object.keys(positions).filter(name => name !== 'you'), you = of('you');
    const { drawn } = placePeople(location, id, names.map(name => ({ name, ...of(name) })), () => '', { name: 'Subaru', ...you });
    for (const [name, position] of Object.entries(positions)) if (position) was[name].unshift(position);
    return Object.fromEntries(drawn.map(person => [person.kind === 'user' ? 'you' : person.name, { x: person.x, y: person.y }]));
  });
}
test('two in a bed stay in it, each on their side, however the replies put it', () => {
  const mansion = plan('Roswaal Mansion', ["Subaru's bedroom"]), bed = pieceIn(mansion, "Subaru's bedroom", 'bed');
  const seen = told(mansion, "Subaru's bedroom", [
    { you: 'Lying in bed on his back', Beatrice: 'Asleep in the bed beside Subaru', Emilia: 'Kneeling beside the bed' },
    { you: 'Propped against the pillows with arms wrapped around Beatrice', Beatrice: "Clinging to Subaru's chest from the mattress, face buried in his shirt", Emilia: 'Kneeling beside the mattress, resting her cheek on her forearm while watching them' },
    { you: 'Reclined with one arm around Beatrice', Beatrice: "Nestled in Subaru's arms, head on his chest", Emilia: "Kneeling at the bedside, holding Subaru's hand" },
    { you: "Stroking Beatrice's hair", Beatrice: "Resting her head on Subaru's shoulder", Emilia: 'Beside the bed, smiling at both' },
    { you: 'Half sitting against the headboard with Beatrice in his lap', Beatrice: "Seated in Subaru's lap", Emilia: 'Kneeling beside the bed' },
    { you: 'Smiling at Emilia', Beatrice: 'Under the covers', Emilia: 'Kneeling beside the bed' },
  ]);
  for (const spots of seen) assert.deepEqual(spots, seen[0]);
  assert.ok(within(seen[0].you, bed) && within(seen[0].Beatrice, bed) && !within(seen[0].Emilia, bed));
});
test('whoever gets up, goes elsewhere or joins somebody is moved', () => {
  const mansion = plan('Roswaal Mansion', ["Subaru's bedroom"]), bed = pieceIn(mansion, "Subaru's bedroom", 'bed');
  const after = (first, then) => told(mansion, "Subaru's bedroom", [{ you: 'By the window', Rem: first }, { you: 'By the window', Rem: then }]).map(spots => spots.Rem);
  for (const now of ['Smiling softly', 'Talking to Subaru', 'Tucked under the quilt', 'Holding a cup of tea']) { const [then, spot] = after('Sitting on the bed', now); assert.deepEqual(spot, then, now); }
  for (const now of ['Standing with her arms crossed', 'Getting up from the bed', 'Walks around the room', 'Beside Subaru', 'Standing wrapped in a blanket']) assert.ok(!within(after('Sitting on the bed', now)[1], bed), now);
  // Whoever sits with somebody on a bed sits on it too.
  const joined = scene(mansion, "Subaru's bedroom", { you: 'Sitting on the bed', Rem: 'Sitting beside Subaru', Emilia: 'Standing beside Subaru' });
  assert.deepEqual([within(joined.at('Rem'), bed), within(joined.at('Emilia'), bed)], [true, false]);
  // She crossed the room between the two, so the bed says nothing any more.
  const [, , last] = told(mansion, "Subaru's bedroom", [{ Rem: 'Sitting on the bed' }, { Rem: 'Walks to the middle of the room' }, { Rem: 'Humming a song' }]);
  assert.ok(!within(last.Rem, bed));
  // No bed is meant by these.
  for (const position of ['Sitting quietly, covers her mouth', 'Sitting with sheets of paper']) assert.ok(!within(after('', position)[1], bed), position);
});

// ---- Rooms the story described ---------------------------------------------------
const described = (name, items, more = {}) => ({ name, record: { items: items.map(([thing, place, count]) => ({ name: thing, place, ...(count ? { count } : {}) })), ...more } });
const common = () => sketchBuilding({ name: 'Lantern Rest Inn', rooms: [described('Common Room', [
  ['Bar counter', 'far wall, right'], ['Hearth', 'far wall, left end'], ['Long table', 'center'], ['Dining chairs', 'around the long table', 6], ['Round table', 'near left corner'], ['Stools', 'around the round table', 2],
  ['Blue armchair', 'left wall, middle'], ['Red armchair', 'right wall, middle'],
], { size: [11, 8], doors: [{ place: 'near wall, middle', note: 'the street' }, { place: 'right wall, far end', note: 'the kitchen' }] }), { name: 'Kitchen' }] }, 'plan');

test('of several tables or armchairs somebody is at the one their position names', () => {
  const inn = common(), at = position => scene(inn, 'Common Room', { you: 'By the hearth', Mira: position }).at('Mira'), named = name => inn.furniture.find(item => item.name === name);
  assert.ok(within(at('In the red armchair'), named('Red armchair')));
  assert.ok(within(at('In the blue armchair'), named('Blue armchair')));
  assert.ok(within(at('Sitting at the round table'), named('Round table'), 1.6));
  assert.ok(within(at('Sitting at the long table'), named('Long table'), 1.6));
});

test('the front door is the one to the street, not one to a room beside', () => {
  const inn = common(), room = roomOf(inn, 'Common Room'), Guard = scene(inn, 'Common Room', { you: 'By the hearth', Guard: 'By the front door' }).at('Guard');
  const door = openingsAround(inn, room).find(item => item.note === 'the street');
  assert.ok(Math.abs(Guard.x - door.offset - door.width / 2) < 1.5 && Math.abs(Guard.y - (door.wall === 'south' ? room.height : 0)) < 2.6, `at ${Guard.x}, ${Guard.y}`);
  // It is the way in from outside on the plan too, and the room was told from there.
  assert.deepEqual([inn.openings.find(item => item.id === 'entrance').roomId, inn.openings.find(item => item.id === 'entrance').note], [room.id, 'the street']);
});

test('holding hands or dancing with somebody is right beside them, in a packed cell nobody is one with somebody across it', () => {
  const inn = common();
  for (const position of ['Holding hands with Subaru', 'Dancing with Subaru', 'Sharing a blanket with you', "Whispering in Subaru's ear"]) assert.equal(scene(inn, 'Common Room', { you: 'By the hearth', Mira: position }).scene.groups.length, 1, position);
  const jail = sketchBuilding({ name: 'Old Dungeon', rooms: [described('Cell', [['Straw pallet', 'left wall']], { size: [2, 3] })] }, 'plan'), names = 'Ada Ben Cleo Dora Ewan Fay Gus Hana Ivo Jun Kai Lea'.split(' ');
  const packed = scene(jail, 'Cell', { you: 'Beside Ada', ...Object.fromEntries(names.map((name, n) => [name, n ? `Beside ${names[n - 1]}` : ''])) });
  for (const ids of packed.scene.groups) { const spots = ids.map(id => packed.drawn.find(person => person.id === id)); assert.ok(spots.every(spot => spots.some(other => other !== spot && gap(spot, other) < 1.2))); }
});

test('the names of small things beside each other are not written over one another', () => {
  // A music box is one of them, and no crate.
  const ship = sketchBuilding({ name: 'Alder Inn', rooms: [described('Study', [['Chart table', 'center'], ['Sea charts', 'on the chart table'], ['Sextant', 'on the chart table'], ['Music box', 'on the chart table'], ['Compass', 'on the chart table']], { size: [5, 4] })] }, 'plan');
  const { scene: here } = scene(ship, 'Study', { you: 'By the door' }), markup = renderBuildingDiagram(ship, here, { focus: here.roomId });
  const names = [...markup.matchAll(/class="bd-prop-name" x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)</g)].map(([, x, y, text]) => ({ x: Number(x), y: Number(y), half: text.length * 1.6, text }));
  assert.equal(names.length, 4);
  for (const a of names) for (const b of names) assert.ok(a === b || Math.abs(a.y - b.y) >= 6 || Math.abs(a.x - b.x) >= a.half + b.half, `${a.text} over ${b.text}`);
});

test('the garden end of a table is indoors, a windowsill is at the window, and a cold hearth does not burn', () => {
  const location = sketchBuilding({ name: 'Fenner Family Home', rooms: [described('Living Room', [['Stone fireplace', 'left wall, near end'], ['Low table', 'center'], ['Earthenware flowerpot', 'garden windowsill, left end']], { windows: [{ place: 'far wall, middle', note: 'overlooks the garden' }] })] }, 'plan'), room = roomOf(location, 'Living Room');
  for (const position of ['Standing behind the armchair at the garden end of the table, leaning on its back', 'Standing at the garden window', 'On the garden side of the room']) assert.equal(whereabouts(location, room, position), null, position);
  for (const position of ['In the garden, by the well', 'At the garden side of the house']) assert.ok(whereabouts(location, room, position), position);
  const pot = location.furniture.find(item => item.name === 'Earthenware flowerpot'), window = location.openings.find(item => item.type === 'window' && item.roomId === room.id);
  assert.ok(pot && window);
  const at = window.wall === 'north' ? pot.y : window.wall === 'south' ? room.height - pot.y - pot.height : window.wall === 'west' ? pot.x : room.width - pot.x - pot.width;
  assert.ok(at < 1.5, `the pot stands ${at} from the window's wall`);
  const hearths = location.furniture.filter(item => item.type === 'fireplace');
  assert.deepEqual(hearths.map(item => item.name), ['Stone fireplace'], 'one hearth, the told one');
  const drawn = note => { hearths[0].note = note; return renderBuildingDiagram(location, { mode: 'inside', locationId: location.id, roomId: room.id, occupants: [] }, { here: true, everyone: [], level: 1 }).split('<title>').find(part => part.startsWith('Stone fireplace')); };
  assert.match(drawn('burning low'), /#E8742F/u);
  assert.doesNotMatch(drawn('cold hearth'), /#E8742F/u);
});

test('a kitchen told seen from its door: chairs and people at the sides of the table they were told for, windows to the outside', () => {
  const kitchen = described('Kitchen', [['Kitchen table', 'center, long axis running near to far'], ['Left dining chair', 'left side of kitchen table, middle'], ['Right dining chair', 'right side of kitchen table, middle'], ['Window-end chair', 'far end of kitchen table'], ['Near-end chair', 'near end of kitchen table'], ['Bread counter', 'beneath garden window'], ['Washstand', 'right wall, far end']],
    { size: [6.5, 5.5], doors: [{ place: 'near wall, left', note: 'leads to the living room and garden entrance beyond' }], windows: [{ place: 'far wall, middle', note: 'overlooks the garden' }, { place: 'right wall, near end', note: 'looks onto the side yard' }] });
  kitchen.record.items[0].size = [1.2, 2.2]; kitchen.record.items[5].size = [1.8, .55];
  for (const others of [['Living Room'], ['Living Room', 'Bedroom', 'Study'], ['Living Room', 'Pantry', 'Study', 'Bedroom', 'Bath']]) for (const first of [true, false]) {
    const rooms = others.map(name => ({ name })), location = sketchBuilding({ name: 'Fenner Family Home', rooms: first ? [kitchen, ...rooms] : [...rooms, kitchen] }, 'plan'), room = roomOf(location, 'Kitchen'), far = farWall(location, room);
    const step = side => ({ north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] })[wallFacing(far, side)], along = (at, from, side) => (at.x - from.x) * step(side)[0] + (at.y - from.y) * step(side)[1], mid = item => ({ x: item.x + item.width / 2, y: item.y + item.height / 2 });
    const piece = name => location.furniture.find(item => item.roomId === room.id && item.name === name), table = mid(piece('Kitchen table')), sides = { left: 'Left dining chair', right: 'Right dining chair', far: 'Window-end chair', near: 'Near-end chair' };
    for (const [side, name] of Object.entries(sides)) assert.ok(piece(name) && along(mid(piece(name)), table, side) > 1, `${name} stands ${side} of the table (${far})`);
    for (const window of location.openings.filter(item => item.roomId === room.id && item.type === 'window')) assert.ok(outsideStretches(location, room, window.wall).some(([from, to]) => from <= window.offset + .01 && to >= window.offset + window.width - .01), 'a window looks outside');
    const { at } = scene(location, 'Kitchen', { you: 'Seated in the chair on the left side of the kitchen table facing Paul, hands washed', Paul: 'Seated on the right side of the kitchen table opposite Subaru', Zenith: 'Seated at the garden-window end of the kitchen table facing toward Subaru', Lilia: 'Standing beside the washstand at the far end of the right kitchen wall' });
    for (const [who, name] of [['Paul', 'Right dining chair'], ['Zenith', 'Window-end chair']]) assert.ok(within(at(who), piece(name), .1), `${who} sits on the ${name} (${far})`);
    assert.ok(along(at('Lilia'), { x: room.width / 2, y: room.height / 2 }, 'right') > 1, 'at the right wall');
    const { at: more } = scene(location, 'Kitchen', { you: 'Standing by the door', Mira: 'Standing in the far left corner', Tom: 'Leaning against the right wall' });
    assert.ok(along(more('Mira'), { x: room.width / 2, y: room.height / 2 }, 'left') > 1 && along(more('Mira'), { x: room.width / 2, y: room.height / 2 }, 'far') > .5, `the far left corner (${far})`);
    assert.ok(along(more('Tom'), { x: room.width / 2, y: room.height / 2 }, 'right') > 2, `the right wall (${far})`);
  }
});
