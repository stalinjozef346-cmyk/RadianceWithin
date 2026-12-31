// Which way everybody faces, and seats that show it: a raised back you can tell from every side.
import test from 'node:test';
import assert from 'node:assert/strict';
import { angleApart, facings, facingInside, facingOutside } from '../extension/ui/building-facing.js';
import { backed, hasBack, seatPicture } from '../extension/ui/building-seats.js';
import { furniturePicture } from '../extension/ui/building-art.js';
import { PIECES } from '../extension/ui/building-pieces.js';
import { placePeople } from '../extension/ui/building-people.js';
import { renderBuildingDiagram } from '../extension/ui/building-diagram.js';
import { parseRoomReply } from '../extension/ui/rooms-model.js';
import { trackRooms } from '../extension/ui/rooms-track.js';

const RIGHT = 0, NEAR = 90, LEFT = 180, FAR = 270;
const pieces = [
  { type: 'sofa', name: 'Green sofa', x: 8, y: 9, width: 5, height: 1.8, rotation: 180 }, { type: 'armchair', name: 'Armchair', x: 14, y: 5, width: 1.8, height: 1.8, rotation: 90 },
  { type: 'fireplace', name: 'Hearth', x: 0, y: 6, width: 1.2, height: 3, rotation: 270 }, { type: 'bookshelf', name: 'Bookcase', x: 8, y: 0, width: 4, height: 1, rotation: 0 }, { type: 'stool', name: 'Stool', x: 4, y: 12, width: .8, height: .8, rotation: 0 }, { type: 'table', name: 'Card table', x: 5.2, y: 11.6, width: 1.6, height: 1.6, rotation: 0 },
];
const openings = [{ type: 'door', wall: 'south', x: 16, y: 14 }, { type: 'window', wall: 'east', x: 20, y: 4 }];
const at = (list, more = {}) => facings({ people: list.map(([id, x, y]) => ({ id, name: id, kind: id === 'self' ? 'user' : 'known', x, y })), positions: new Map(list.map(([id, , , position]) => [id, position])), pieces, openings, center: { x: 10, y: 7 }, user: 'Ari', ...more });
const near = (faces, id, way, within = 30) => assert.ok(faces.get(id) !== null && angleApart(faces.get(id), way) <= within, `${id} faces ${faces.get(id)}, not ${way}`);

test('people face what their Position says: a person, a thing, a window, or away from it', () => {
  near(at([['Mira', 10, 7, 'Standing in the middle, facing the hearth']]), 'Mira', LEFT);
  near(at([['Mira', 10, 7, 'Standing, looking out of the window'], ['self', 4, 7, '']]), 'Mira', RIGHT, 40);
  near(at([['Mira', 10, 7, 'Speaking to Tomas'], ['Tomas', 10, 12, ''], ['Sela', 2, 7, '']]), 'Mira', NEAR);
  near(at([['Mira', 10, 7, 'Watching you closely'], ['self', 10, 2, ''], ['Sela', 2, 7, '']]), 'Mira', FAR);
  near(at([['Mira', 10, 7, 'Facing Ari'], ['self', 10, 2, ''], ['Sela', 2, 7, '']]), 'Mira', FAR);
  near(at([['Mira', 2.4, 7.5, 'Standing with her back to the hearth'], ['self', 2.4, 13, '']]), 'Mira', RIGHT);
  near(at([['Mira', 10, 7, 'Turned away from Tomas'], ['Tomas', 10, 12, '']]), 'Mira', FAR);
  near(at([['Mira', 10, 2, 'At the bookcase, picking a book'], ['self', 10, 12, '']]), 'Mira', FAR);
});

test('whoever sits looks where the seat does, and turns the head no further than a person can', () => {
  near(at([['Mira', 9, 9.9, 'Sitting on the sofa']]), 'Mira', FAR, 1);
  near(at([['Mira', 14.9, 5.9, 'In the armchair']]), 'Mira', LEFT, 1);
  // Someone behind the sofa is spoken to over the shoulder, not with the body turned around.
  const faces = at([['Mira', 9, 9.9, 'On the sofa, speaking to Tomas'], ['Tomas', 10, 13, '']]);
  assert.ok(angleApart(faces.get('Mira'), FAR) <= 71 && angleApart(faces.get('Mira'), FAR) > 30, `${faces.get('Mira')}`);
  // A stool has no front: they sit to the table.
  near(at([['Mira', 4.4, 12.4, 'On the stool']]), 'Mira', RIGHT);
});

test('nobody says anything: they look at each other, or into the room; whoever sleeps has no arrow', () => {
  const pair = at([['self', 6, 7, ''], ['Mira', 12, 7, '']]);
  near(pair, 'self', RIGHT, 1); near(pair, 'Mira', LEFT, 1);
  near(at([['self', 1, 7, '']]), 'self', RIGHT, 1);
  near(at([['Mira', 16, 12.8, 'Standing in the doorway']]), 'Mira', FAR, 1);
  assert.equal(at([['Mira', 9, 9.9, 'Asleep on the sofa'], ['self', 6, 7, '']]).get('Mira'), null);
  for (const position of ['', undefined, '???', 'back to', 'facing', 'looking at', '在窗边', 'Facing ' + 'x'.repeat(400)]) { const face = at([['Mira', 10, 7, position]]).get('Mira'); assert.ok(face === null || face >= 0 && face <= 360, `${position}: ${face}`); }
  // Two people on the very same spot.
  const same = at([['self', 6, 7, ''], ['Mira', 6, 7, '']]);
  for (const face of same.values()) assert.ok(face === null || Number.isFinite(face));
});

function tale(place, body) {
  const track = trackRooms({}, { tracking: true, requested: true, location: place, latest: 0, history: [{ index: 0, value: place }], cast: [], away: [], user: 'Ari' }, [{ key: 'm0', index: 0, rooms: parseRoomReply(`<!--\n<Room_Update>\n${body}\n</Room_Update>\n-->`).rooms }]);
  const building = track.place.building, plan = track.plan(building);
  return { track, location: plan.location, roomId: plan.roomOf(track.place.room) };
}
const TAVERN = `Room: Common Room, Red Fox Inn
Size: 10 x 8 m
Door: near wall, middle | the street
Item: Bar counter | far wall, right | 4 x 0.7 m
Item: Four bar stools | in front of the bar counter
Item: Round table | left, middle | 1.4 x 1.4 m
Item: Four chairs | around the round table
Item: Hearth | right wall, middle | 2 x 0.6 m
Item: Sideboard | far wall, middle
Item: Cabinet | near wall, left
Item: Window seat | far wall, left | 2 x 0.6 m`;

test('bar stools stand on the guests’ side, and a table has room for a chair at each side', () => {
  const { location, roomId } = tale('Red Fox Inn, Common Room', TAVERN), here = location.furniture.filter(item => item.roomId === roomId);
  const bar = here.find(item => item.type === 'counter'), stools = here.filter(item => item.type === 'stool'), table = here.find(item => item.name === 'Round table'), chairs = here.filter(item => item.type === 'chair');
  assert.equal(stools.length, 4);
  assert.ok(new Set(stools.map(item => item.rotation)).size === 1 && stools.every(item => item.rotation === (bar.rotation + 180) % 360), 'all look at the bar from one side');
  assert.equal(chairs.length, 4);
  assert.equal(new Set(chairs.map(item => item.rotation)).size, 4, 'one at each side of the table');
  assert.ok(table);
});

test('people stand at the piece that was named, and an arrow is drawn for each who is awake', () => {
  const { location, roomId } = tale('Red Fox Inn, Common Room', TAVERN), here = name => location.furniture.find(item => item.roomId === roomId && item.name === name);
  const people = [['Barkeep', 'Behind the bar counter'], ['Sela', 'Standing beside the sideboard'], ['Kira', 'Leaning against the wall beside the hearth'], ['Rem', 'Standing with her back to the cabinet, watching Ari'], ['Bea', 'Asleep on the window seat']].map(([name, position]) => ({ name, position })), you = { name: 'Ari', position: 'On a bar stool, talking to the barkeep' };
  const { scene, drawn } = placePeople(location, roomId, people, () => '', you), who = name => drawn.find(person => person.name === name), away = (person, piece) => Math.hypot(Math.max(piece.x - person.x, 0, person.x - piece.x - piece.width), Math.max(piece.y - person.y, 0, person.y - piece.y - piece.height));
  assert.ok(location.furniture.some(item => item.type === 'stool' && away(who('{user}'), item) === 0), 'on a stool');
  assert.ok(away(who('Sela'), here('Sideboard')) < 1.6 && away(who('Sela'), here('Sideboard')) < away(who('Sela'), here('Cabinet')), 'by the sideboard, not the cabinet');
  assert.ok(away(who('Rem'), here('Cabinet')) < 1.6, 'by the cabinet');
  assert.equal(away(who('Bea'), here('Window seat')), 0);
  const room = location.rooms.find(item => item.id === roomId), kira = who('Kira'), hearth = here('Hearth');
  assert.ok(Math.min(kira.x, room.width - kira.x) < 1.6 && away(kira, hearth) < 1.6, 'at the wall, next to the hearth');
  const faces = facingInside(location, scene.occupants, new Map([['self', you.position], ...people.map((person, index) => [`person_${index + 1}`, person.position])]), 'Ari');
  assert.equal(faces.size, 6);
  const svg = renderBuildingDiagram(location, scene, { focus: roomId, faces });
  assert.equal(svg.match(/class="bd-facing"/g).length, 5, 'everyone but the one asleep');
  assert.doesNotMatch(svg, /NaN|undefined/);
  assert.doesNotMatch(renderBuildingDiagram(location, scene, { editing: true, faces }), /bd-facing/);
});

test('outside they face the house, the way or each other', () => {
  const grounds = { built: [{ x: 0, y: 0, width: 20, height: 12 }], door: { x: 10, y: 12, wall: 'south' }, doors: [], pieces: [{ type: 'fountain', name: 'Marble fountain', x: 8, y: 30, width: 4, height: 4 }] };
  const out = list => facingOutside(grounds, list.map(([id, x, y]) => ({ id, name: id, kind: 'known', x, y })), new Map(list.map(([id, , , position]) => [id, position])));
  near(out([['Mira', 10, 24, 'Outside, looking up at the mansion']]), 'Mira', FAR, 5);
  near(out([['Mira', 10, 24, 'Outside, watching the fountain'], ['Tomas', 16, 24, '']]), 'Mira', NEAR, 5);
  near(out([['Mira', 10, 24, 'Standing outside'], ['Tomas', 16, 24, '']]), 'Mira', RIGHT, 5);
});

test('every seat with a back shows it from all four sides; every piece draws cleanly however it is turned', () => {
  assert.deepEqual(PIECES.map(piece => piece.id).filter(hasBack).sort(), ['armchair', 'bench', 'chair', 'sofa', 'throne']);
  for (const type of ['sofa', 'armchair', 'chair', 'bench', 'throne']) {
    const four = [0, 90, 180, 270].map(rotation => seatPicture(type, 40, 36, rotation, '#4F7A5E'));
    assert.equal(new Set(four).size, 4, type);
    // The back rises above the box of the seat, except seen from behind, where it hides part of it.
    assert.match(four[0], /y="-\d/, type); assert.match(four[1], /y="-\d/, type);
  }
  for (const { id, w, d } of PIECES) for (const rotation of [0, 90, 180, 270]) for (const scale of [18, 4]) assert.doesNotMatch(furniturePicture(id, 0, 0, (rotation % 180 ? d : w) * scale, (rotation % 180 ? w : d) * scale, rotation, '#4F7A5E', 'x'), /NaN|undefined|="-\d[^"]*" height="-|width="-/, `${id} ${rotation}`);
});

test('a window seat, a stone bench and a bench at a table have no back', () => {
  const bench = { type: 'bench', name: 'Bench', roomId: 'r', x: 2, y: 2, width: 3, height: 1 };
  assert.equal(backed(bench, []), true);
  assert.equal(backed({ ...bench, name: 'Cushioned window seat' }, []), false);
  assert.equal(backed({ ...bench, name: 'Stone bench' }, []), false);
  assert.equal(backed(bench, [{ type: 'table', roomId: 'r', x: 2, y: 3.2, width: 3, height: 1 }]), false);
  assert.equal(backed(bench, [{ type: 'table', roomId: 'other', x: 2, y: 3.2, width: 3, height: 1 }]), true);
});

test('"the near leather armchair" is an armchair, not the near sofa, and the one nearer to the door', () => {
  const { location, roomId } = tale('Alder Manor, Parlor', `Room: Parlor, Alder Manor
Size: 8 x 7 m
Door: near wall, middle | the corridor
Item: Near green sofa | middle, toward near wall | 2.5 x 0.9 m | faces the far sofa
Item: Far green sofa | middle, toward far wall | 2.5 x 0.9 m | faces the near sofa
Item: Oval tea table | center, between sofas | 1.7 x 0.8 m
Item: Leather armchair | left side, near end of seating group | 0.9 x 0.9 m
Item: Second leather armchair | left side, far end of seating group | 0.9 x 0.9 m`);
  const { drawn } = placePeople(location, roomId, [{ name: 'Rem', position: 'Seated at the end of the near green sofa' }, { name: 'Tomas', position: 'Seated in the near leather armchair, leaning toward the tea table' }, { name: 'Ram', position: 'Seated in the far leather armchair' }], () => '', { name: 'Ari', position: '' });
  const on = name => { const who = drawn.find(person => person.name === name); return location.furniture.find(item => item.roomId === roomId && item.type !== 'rug' && who.x > item.x && who.x < item.x + item.width && who.y > item.y && who.y < item.y + item.height)?.name; };
  assert.deepEqual(['Rem', 'Tomas', 'Ram'].map(on), ['Near green sofa', 'Leather armchair', 'Second leather armchair']);
});
