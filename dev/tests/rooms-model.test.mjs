// Reading the hidden room lines however a model writes them, where a line says a thing stands, and
// rooms that look different when the story says nothing of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRooms, parseRoomReply, readShape, readSize } from '../extension/ui/rooms-model.js';
import { readSpot } from '../extension/ui/building-rooms.js';
import { pieceNamed, PIECES } from '../extension/ui/building-pieces.js';
import { furnitureArt } from '../extension/ui/building-art.js';
import { sketchBuilding, trackPlaces } from '../extension/ui/building-track.js';
import { placePeople } from '../extension/ui/building-people.js';
import { renderBuildingDiagram } from '../extension/ui/building-diagram.js';

const rooms = body => parseRoomReply(`She sits.\n\n<!--\n<Room_Update>\n${body}\n</Room_Update>\n-->`)?.rooms ?? null;
const items = body => rooms(body)[0].items.map(({ name, place, count = 1, by = '', left = false }) => [name, place, count, by + (left ? ' left' : '')]);

test('room lines are read as models write them', () => {
  assert.deepEqual(items('Room: Den\nItem: Oak table | center | 2 x 1 m\nItem: Three stools | around the table'), [['Oak table', 'center', 1, ''], ['Stools', 'around the table', 3, '']]);
  assert.deepEqual(items('**Room:** Den\n**Items:**\n- Oak table (center)\n- Stove - far wall\n- Cloak | on the hook | brought by Tomas'), [['Oak table', 'center', 1, ''], ['Stove', 'far wall', 1, ''], ['Cloak', 'on the hook', 1, 'Tomas']]);
  assert.deepEqual(items('Room: Den\n1. Item: Bed | left wall; Item: Chest | at the foot of the bed'.replace('; Item:', '\n2. Item:')), [['Bed', 'left wall', 1, ''], ['Chest', 'at the foot of the bed', 1, '']]);
  assert.deepEqual(items('Room: Den\nItem: Dining table with six chairs | center'), [['Dining table', 'center', 1, ''], ['Chairs', 'at the dining table', 6, '']]);
  assert.deepEqual(items('Room: Den\nItem: Tea tray | on the table | left by Rem'), [['Tea tray', 'on the table', 1, 'Rem left']]);
  assert.deepEqual(readSize('6 x 4.5 m'), [6, 4.5]);
  assert.deepEqual(readSize('20 x 15 feet').map(Math.round), [6, 5]);
  assert.deepEqual(readShape('L-shaped, far right corner cut away'), { kind: 'l', at: 'far right' });
  assert.equal(readShape('a round tower room').kind, 'round');
  assert.deepEqual(rooms('Room: Den, Fox Inn\nState: dark\nRoom: Hall, Fox Inn\nState: lit').map(room => room.room), ['Den, Fox Inn', 'Hall, Fox Inn']);
  assert.equal(rooms('Nothing changed.'), null);
  assert.deepEqual(normalizeRooms([{ building: 'Inn', room: 'Den', size: [6, 1e9], items: [{ name: '<b>Bed</b>', count: -4 }, null, 7] }, 'no']), [{ building: 'Inn', room: 'Den', items: [{ name: 'bBed/b', place: '' }] }]);
});

test('a place is understood in the ways it is said', () => {
  const spot = text => { const { wall = '', corner = '', how = '', of = '', at = '', center = false, anyWall = false } = readSpot(text); return [wall, String(corner), how && `${how} ${of}`, at, center ? 'center' : '', anyWall ? 'a wall' : ''].filter(Boolean).join('/'); };
  for (const [text, said] of Object.entries({ 'left wall, far end': 'left', 'far left corner': 'far,left', 'beside the bed': 'beside bed', 'on the writing desk': 'on writing desk', 'center of the room': 'center', 'under the window': 'window', 'near the door': 'door', 'along the walls': 'a wall', 'in the right far corner': 'far,right', 'at the foot of the bed': 'foot of bed' })) assert.equal(spot(text), said, text);
  assert.deepEqual(readSpot('along both side walls').walls, ['left', 'right']);
});

test('every piece has its own drawing, and many names find one', () => {
  assert.ok(PIECES.length >= 80);
  const drawn = new Set(PIECES.map(({ id }) => furnitureArt(id, 60, 40, '#8B5A33', 3)));
  assert.equal(drawn.size, PIECES.length);
  for (const art of drawn) { assert.ok(art.length > 40); assert.doesNotMatch(art, /NaN|undefined/); }
  for (const [name, type] of Object.entries({ 'Four-poster bed': 'fourposter', 'Oak wardrobe': 'wardrobe', 'Potted fern': 'plant', 'Leather couch': 'sofa', 'Candle stub': 'candles', 'Bar counter': 'counter' })) assert.equal(pieceNamed(name), type, name);
  assert.equal(pieceNamed('Dragon skull trophy of the seventh king'), pieceNamed('Dragon skull trophy of the seventh king'));
  assert.equal(pieceNamed('Zorbling'), 'prop');
});

const plan = (building, names) => { const story = trackPlaces({ tracking: true, history: names.map((name, index) => ({ index, value: `${building}, ${name}` })), location: `${building}, ${names.at(-1)}`, latest: names.length - 1 }, []); return { story, location: sketchBuilding(story.buildings[0]) }; };

test('rooms the story says nothing of differ from each other, except where they would be alike', () => {
  const { location } = plan('Cedar Manor', ["Ada's bedroom", "Bram's bedroom", "Cleo's bedroom", "Dora's bedroom"]), beds = location.rooms.filter(room => /bedroom/.test(room.name)), look = room => JSON.stringify([room.width, room.height, room.shape ?? '', room.floor, location.furniture.filter(item => item.roomId === room.id).map(item => [item.type, item.x, item.y])]);
  assert.equal(new Set(beds.map(look)).size, 4);
  assert.ok(new Set(beds.map(room => location.furniture.filter(item => item.roomId === room.id).map(item => item.type).sort().join())).size > 1, 'not the same furniture in all');
  assert.deepEqual(plan('Cedar Manor', ["Ada's bedroom", "Bram's bedroom", "Cleo's bedroom", "Dora's bedroom"]).location, location, 'the same plan each time');
});

test('people close together are one shape, others stand apart, all true to size', () => {
  const { location } = plan('Cedar Manor', ['Parlor']), room = location.rooms.find(item => item.name === 'Parlor'), cast = list => Object.entries(list).map(([name, position]) => ({ name, position }));
  const place = list => { const { you, ...rest } = list, placed = placePeople(location, room.id, cast(rest), () => '', { name: 'Ari', position: you, was: [] }); return { ...placed, svg: renderBuildingDiagram(location, placed.scene, { here: true, moveHere: false, focus: room.id }) }; };
  const pair = place({ you: 'On the sofa', Mira: "Sitting on Ari's lap", Tomas: 'By the door' });
  assert.equal(pair.together.length, 1);
  assert.equal(pair.together[0].ids.length, 2);
  assert.match(pair.svg, /bd-together/);
  const three = place({ you: 'Standing in the middle of the room', Mira: 'Hugging Ari', Tomas: 'Hugging Mira' });
  assert.equal(three.together[0].ids.length, 3);
  const apart = place({ you: 'By the door', Mira: 'By the window' });
  assert.equal(apart.together.length, 0);
  assert.doesNotMatch(apart.svg, /bd-together/);
  assert.match(apart.svg, /class="bd-you-ring" r="8\.3"/, 'a person is about half a meter wide');
});
