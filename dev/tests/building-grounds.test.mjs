// The outside: 25 meters of ground around a building, as the story tells it, or a guess by the
// kind of building until it does. Nothing stands in the house, on the way to its door or on
// something else, whichever way the main door looks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRoomReply, roomsPrompt } from '../extension/ui/rooms-model.js';
import { trackRooms } from '../extension/ui/rooms-track.js';
import { trackPlaces } from '../extension/ui/building-track.js';
import { groundPiece, groundSpot, hasOutside, placeOutside, readGround, REACH_OUT } from '../extension/ui/building-grounds.js';
import { massOf } from '../extension/ui/building-mass.js';
import { renderBuildingDiagram } from '../extension/ui/building-diagram.js';

const MANOR = `Room: Outside, Alder Manor
Floor: trimmed grass
Item: Iron gate | front, 30 m | 5 x 1 m
Item: Estate wall | all around, 30 m
Item: Gravel drive | front, from the gate to the door
Item: Marble fountain | middle of the drive, 14 m | 4 x 4 m
Item: Rose garden | right, 6 m | 12 x 9 m
Item: Stables | left, 12 m | 12 x 6 m
Item: Old oaks | along the drive
Item: Stone bench | beside the rose garden
Item: Two lanterns | flanking the front door
Item: Pine forest | back, from 31 m
Useful: Dropped brass key | beside the fountain`;
function tale(places, rooms = [], more = {}) {
  const history = places.map((value, index) => ({ index, value })), updates = rooms.map(([index, body]) => ({ key: `m${index}`, index, rooms: parseRoomReply(`<!--\n<Room_Update>\n${body}\n</Room_Update>\n-->`).rooms }));
  const track = trackRooms({}, { tracking: true, requested: true, location: places.at(-1), latest: places.length - 1, history, cast: [], away: [], user: 'Ari', ...more }, updates), at = track.place.building || track.place.beside;
  return { track, at, grounds: at && track.grounds(at), location: at && track.plan(at).location };
}
const middle = box => [box.x + box.width / 2, box.y + box.height / 2];
const hit = (a, b, gap = 0) => a.x < b.x + b.width - gap && b.x < a.x + a.width - gap && a.y < b.y + b.height - gap && b.y < a.y + a.height - gap;
const STEP = { south: [0, 1], north: [0, -1], west: [-1, 0], east: [1, 0] };
// How far a thing is out of the front door, and to the right of it as one faces the door.
function seen(grounds, box) { const [x, y] = middle(box), [sx, sy] = STEP[grounds.door.wall], dx = x - grounds.door.x, dy = y - grounds.door.y; return { out: dx * sx + dy * sy, right: dx * sy - dy * sx }; }
const FLAT = new Set(['court', 'garden', 'lawn', 'field', 'graves', 'orchard', 'gate', 'bridge', 'pier', 'water', 'rocks', 'woods', 'forest']);
function sound({ grounds, location }, name) {
  assert.ok(grounds.pieces.length > 3, `${name}: something stands there`);
  assert.doesNotMatch(JSON.stringify(grounds), /NaN|null,null|Infinity/, name);
  const house = grounds.built;
  assert.ok(house.length && location.rooms.length, name);
  for (const item of grounds.pieces) {
    assert.ok(house.every(room => !hit(item, room, .5)), `${name}: ${item.name || item.type} stands in the house`);
    assert.ok(item.x >= grounds.x - 1 && item.y >= grounds.y - 1 && item.x + item.width <= grounds.x + grounds.width + 1 && item.y + item.height <= grounds.y + grounds.height + 1, `${name}: ${item.name || item.type} is on the picture`);
  }
  const solid = grounds.pieces.filter(item => !FLAT.has(item.type) && !item.on && !item.over && !item.wide);
  solid.forEach((a, i) => solid.slice(i + 1).forEach(b => assert.ok(!hit(a, b, .4), `${name}: ${a.name || a.type} and ${b.name || b.type} overlap`)));
  // One can always walk up to the door.
  const [sx, sy] = STEP[grounds.door.wall];
  for (const step of [1.5, 3]) { const at = { x: grounds.door.x + sx * step - .4, y: grounds.door.y + sy * step - .4, width: .8, height: .8 }; assert.ok(solid.every(item => !hit(at, item)), `${name}: the door is free`); }
}

test('a line of the outside is read: side, distance, and what it is told by', () => {
  assert.deepEqual((({ side, lateral, from }) => ({ side, lateral, from }))(readGround('back left, 10 m')), { side: 'back', lateral: 'left', from: 20 });
  assert.equal(readGround('north').side, 'back');
  assert.equal(readGround('all around, 20 m').all, true);
  assert.deepEqual((({ from, to }) => ({ from, to }))(readGround('front, 5 to 8 m')), { from: 10, to: 16 });
  assert.equal(readGround('beside the rose garden').beside, 'rose garden');
  assert.equal(readGround('flanking the front door').along, 'front door');
  assert.equal(readGround('beyond the back lane').beyond, 'back lane');
  assert.equal(readGround('against the left wall').beside, undefined, 'the wall of the house itself');
  const kinds = { 'Iron gate': 'gate', 'Rose garden': 'garden', 'Stables': 'stable', 'Marble fountain': 'fountain', 'Row of townhouses': 'house', 'Pine forest': 'forest', 'Market street': 'road', 'Small stream': 'river', 'Moat': 'moat' };
  for (const [name, type] of Object.entries(kinds)) assert.equal(groundPiece(name).id, type, name);
});

test('what the story tells is laid where it says, seen from the main door', () => {
  const told = tale(['Alder Manor, Entrance Hall', 'Alder Manor, Study'], [[1, MANOR]]), { grounds } = told, one = name => grounds.pieces.find(item => item.name === name);
  sound(told, 'Alder Manor');
  assert.equal(grounds.told, true);
  assert.equal(grounds.ground, 'grass');
  assert.equal(REACH_OUT, 50, '25 m on every side');
  const gate = seen(grounds, one('Iron gate')), fountain = seen(grounds, one('Marble fountain')), garden = seen(grounds, one('Rose garden')), stables = seen(grounds, one('Stables'));
  assert.ok(gate.out > 30 && Math.abs(gate.right) < 3, 'the gate is ahead of the door');
  assert.ok(fountain.out > 8 && fountain.out < gate.out && Math.abs(fountain.right) < 2, 'the fountain is in the drive');
  assert.ok(garden.right > 8 && stables.right < -8, 'right and left as one faces the door');
  const lanterns = grounds.pieces.filter(item => item.type === 'lamp').map(item => seen(grounds, item));
  assert.equal(lanterns.length, 2);
  assert.ok(lanterns.every(item => item.out < 6) && lanterns[0].right * lanterns[1].right < 0, 'one lantern on each side of the door');
  const key = one('Dropped brass key'), apart = Math.hypot(...middle(key).map((value, i) => value - middle(one('Marble fountain'))[i]));
  assert.ok(key.use && apart < 10, 'the key is by the fountain, and pinned');
  assert.ok(grounds.trees.length > 10 && grounds.trees.every(tree => seen(grounds, tree).out < 0), 'the forest is behind the house');
});

test('until then the outside is a guess by the kind of building, the same each time', () => {
  const NAMES = ['Harrow Keep', 'Alder Manor', 'Red Fox Inn', 'Saint Mary Church', 'Kestrel Academy', 'Hunter Cabin', 'Old Mill Farm', 'City Hospital', 'Seabreeze Lighthouse', "Kaori's House", 'Corner Bakery', 'Harbor Warehouse', 'Blackgate Prison'];
  for (const name of NAMES) for (const town of ['', 'Royal Capital, ', 'Mistwood village, ', 'modern Tokyo, ', 'snowy mountains, ']) {
    const made = tale([`${town}${name}, Entrance Hall`]);
    if (!made.at) continue;
    sound(made, `${town}${name}`);
    assert.equal(made.grounds.told, false);
    assert.deepEqual(tale([`${town}${name}, Entrance Hall`]).grounds, made.grounds);
  }
});

test('no side of a building lies bare, and what fills it stands in nobody\'s way', () => {
  for (const line of ['Alder Manor, Entrance Hall', 'Royal Capital, Red Fox Inn, Common Room', 'Hunter Cabin, Main Room', 'Mistwood village, Saint Mary Church, Nave', 'snowy mountains, Harrow Keep, Great Hall']) {
    const made = tale([line]), { grounds } = made, all = [...grounds.pieces, ...grounds.trees];
    sound(made, line);
    // The ring of ground cut into a 4 by 4 board: every field but the middle has something on it.
    const w = grounds.width / 4, h = grounds.height / 4;
    for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
      const field = { x: grounds.x + col * w, y: grounds.y + row * h, width: w, height: h }, on = one => one.x < field.x + w && field.x < one.x + one.width && one.y < field.y + h && field.y < one.y + one.height;
      assert.ok([...all, ...grounds.built].some(on) || grounds.ways.flatMap(legsOf).some(on), `${line}: field ${row}/${col}`);
    }
    for (const item of grounds.pieces.filter(one => one.fill)) assert.ok(grounds.built.every(room => item.x + item.width <= room.x || room.x + room.width <= item.x || item.y + item.height <= room.y || room.y + room.height <= item.y), `${line}: ${item.type} in the house`);
  }
});

test('it follows the main door in every direction', () => {
  const walls = new Set();
  for (const name of ['Alder Manor', 'Birch Manor', 'Cedar Manor', 'Dorn Manor', 'Elder Manor', 'Fern Manor', 'Gray Manor', 'Holt Manor', 'Iris Manor', 'Juniper Manor', 'Kestrel Manor', 'Linden Manor', 'Hunter Cottage', 'Fisher Cottage', 'Miller House', 'Baker House']) {
    const made = tale([`${name}, Entrance Hall`], [[0, MANOR.replace('Alder Manor', name)]]), { grounds } = made;
    sound(made, name); walls.add(grounds.door.wall);
    assert.ok(seen(grounds, grounds.pieces.find(item => item.name === 'Iron gate')).out > 30, `${name}: the gate is at the front`);
  }
  assert.ok(walls.size >= 2, [...walls].join());
});

test('a flat, a ship or a dungeon has no outside', () => {
  for (const name of ['Alder Manor', 'Red Fox Inn', "Kaori's House"]) assert.ok(hasOutside({ name, rooms: [] }, null), name);
  for (const name of ["Kaori's Apartment", 'Sea Witch Ship', 'Sunken Dungeon', 'Orbital Station Nine']) assert.ok(!hasOutside({ name, rooms: [] }, null), name);
});

test('the garden of a building is beside it, another open place is not', () => {
  const at = (...lines) => trackPlaces({ history: lines.map((value, index) => ({ index, value })), location: lines.at(-1), latest: lines.length - 1 }, []).place;
  for (const line of ['Rose Garden, Alder Manor', 'Alder Manor, Courtyard', 'Garden', 'Front drive, Alder Manor']) assert.equal(at('Alder Manor, Study', line).beside?.name, 'Alder Manor', line);
  assert.equal(at('Alder Manor, Study', 'Market Square, Royal Capital').beside ?? null, null);
  assert.equal(at('Alder Manor, Study', 'Garden', 'Alder Manor, Study').building.name, 'Alder Manor');
});

test('the outside stays on record, and later lines change it', () => {
  const later = 'Room: Outside, Alder Manor\nState: Snow has fallen.\nItem: Overturned cart | front, on the drive, 8 m\nGone: Stone bench | carried off';
  const { grounds, at } = tale(['Alder Manor, Study', 'Alder Manor, Garden', 'Alder Manor, Garden'], [[0, MANOR], [2, later]]), names = grounds.pieces.map(item => item.name);
  assert.ok(names.includes('Overturned cart') && names.includes('Rose garden') && !names.includes('Stone bench'));
  assert.equal(at.outside.record.state, 'Snow has fallen.');
  assert.equal(grounds.season, 'snow');
});

test('a thing or two told of the outside stand in the guess until all of it is told', () => {
  const some = tale(['Alder Manor, Garden'], [[0, 'Room: Outside, Alder Manor\nUseful: Bloody knife | beside the front door']]), names = some.grounds.pieces.map(item => item.name);
  sound(some, 'Alder Manor');
  assert.equal(some.grounds.told, false);
  assert.ok(names.includes('Bloody knife') && names.includes('Iron gate') && names.length > 8);
  assert.equal(tale(['Alder Manor, Garden'], [[0, 'Room: Outside, Alder Manor\nFloor: bare rock\nItem: Cliffs | all around, 12 m']]).grounds.told, true);
});

test('people out there stand where they are told, not in a tree, a wall or each other', () => {
  const { grounds, location } = tale(['Alder Manor, Garden'], [[0, MANOR]]), cast = [{ id: 'self', name: 'Ari', kind: 'user', position: 'In the rose garden' }, { id: 'a', name: 'Mira', kind: 'known', position: 'Beside Ari' }, { id: 'b', name: 'Tomas', kind: 'known', position: 'By the fountain' }, { id: 'c', name: 'Vale', kind: 'known', position: 'On the front steps' }, { id: 'd', name: 'Una', kind: 'known', position: '' }];
  const [ari, mira, tomas, vale] = placeOutside(grounds, cast, 'Garden'), all = placeOutside(grounds, cast, 'Garden'), garden = grounds.pieces.find(item => item.name === 'Rose garden'), fountain = grounds.pieces.find(item => item.name === 'Marble fountain');
  const inside = (at, box) => at.x > box.x && at.x < box.x + box.width && at.y > box.y && at.y < box.y + box.height, away = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  assert.ok(inside(ari, garden) && away(ari, mira) < 5);
  assert.ok(away(tomas, { x: middle(fountain)[0], y: middle(fountain)[1] }) < 8 && !inside(tomas, fountain));
  assert.ok(away(vale, grounds.door) < 7);
  all.forEach((one, i) => { assert.ok(grounds.built.every(room => !inside(one, room)), one.name); all.slice(i + 1).forEach(other => assert.ok(away(one, other) >= 2.3, `${one.name}/${other.name}`)); });
  assert.equal(groundSpot(grounds, 'by the house wall'), null, '"the house" is not a neighbor');
  const svg = renderBuildingDiagram(location, { mode: 'inside', locationId: location.id, roomId: '', occupants: [] }, { here: false, grounds, outdoors: all, everyone: all, level: 1 });
  assert.match(svg, /is-grounds/);
  assert.match(svg, /Dropped brass key/);
  assert.doesNotMatch(svg, /NaN|undefined/);
});

test('names from a story are shown as text only', () => {
  const { grounds, location } = tale(['Alder Manor, Garden'], [[0, 'Room: Outside, Alder Manor\nItem: Well <img src=x onerror=alert(1)> | front, 10 m\nItem: "Old" tower & co | left, 9 m']]);
  assert.doesNotMatch(renderBuildingDiagram(location, { mode: 'inside', locationId: location.id, roomId: '', occupants: [] }, { grounds, outdoors: [], everyone: [], level: 1 }), /<img/);
});

test('the outside is asked for by name, once', () => {
  assert.match(roomsPrompt({ where: 'Study, Alder Manor', outside: 'Alder Manor' }), /"Room: Outside, Alder Manor"/);
  assert.doesNotMatch(roomsPrompt({ where: 'Study, Alder Manor' }), /Room: Outside/);
});

test('a told distance says how deep a lawn is, a fence stands only on the sides named, a path ends inside it', () => {
  const { grounds } = tale(['Alder Manor, Hall', 'Alder Manor, Front steps'], [[0, `Room: Outside, Alder Manor
Floor: trimmed grass
Item: Gravel drive | front, gate to door
Item: Iron gate | front, 30 m
Item: Front lawn | front, 6\u201322 m | clipped grass
Item: Estate fence | front and sides, 30 m
Item: Service path | left, 2\u201324 m
Item: Clipped hedges | back, 12 m
Item: Stables | left, 15 m | 10 x 6 m
Item: Garden paths | back, 3\u201324 m`]]);
  const lawn = grounds.pieces.find(item => item.type === 'lawn'), fence = grounds.rings.find(ring => ring.name === 'Estate fence');
  // The fence is told at 30 m and the picture ends at 25: what lies inside it comes nearer with it.
  assert.ok(Math.min(lawn.width, lawn.height) >= 22, `${lawn.width}x${lawn.height}`);
  assert.deepEqual(fence.sides.map(side => side.side).sort(), ['east', 'south', 'west'], 'none at the back');
  const service = grounds.ways.find(way => way.name === 'Service path');
  assert.ok(service, 'a shorter path where the stables are in the way');
  const [west, east] = ['west', 'east'].map(name => fence.sides.find(side => side.side === name).x);
  for (const way of grounds.ways.filter(way => !way.main)) for (const [x] of way.points) assert.ok(x > west && x < east, `${way.name} at ${x}`);
  // From the steps you watch the gate; you are not at it.
  const door = grounds.door, steps = groundSpot(grounds, 'On the front steps, watching the gate'), gate = groundSpot(grounds, 'At the gate');
  assert.ok(Math.hypot(steps.x - door.x, steps.y - door.y) < 5 && Math.hypot(gate.x - door.x, gate.y - door.y) > 40);
  assert.ok(groundSpot(grounds, 'In the garden, walking toward the hedges').y < door.y, 'the garden is behind the house');
});

// The ground is a site plan: everything on it has a reason to be where it is.
const legsOf = way => way.points.slice(1).map((to, n) => { const from = way.points[n], half = way.width / 2, up = Math.abs(from[0] - to[0]) < .2; return { x: Math.min(from[0], to[0]) - (up ? half : 0), y: Math.min(from[1], to[1]) - (up ? 0 : half), width: Math.abs(from[0] - to[0]) || way.width, height: Math.abs(from[1] - to[1]) || way.width }; });
const grow = (box, by) => ({ x: box.x - by, y: box.y - by, width: box.width + by * 2, height: box.height + by * 2 });

test('outbuildings and gardens stand on a path, and nothing stands on a path, a wall or a fence', () => {
  for (const line of ['Alder Manor, Entrance Hall', 'Harrow Keep, Great Hall', 'Mistwood village, Red Fox Inn, Common Room', 'Mistwood village, Saint Mary Church, Nave', 'Kestrel Academy, Entrance Hall', "Mistwood village, Miller House, Entrance Hall", 'Hunter Cabin, Main Room']) {
    const made = tale([line]), { grounds } = made, lots = grounds.pieces.filter(item => ['stable', 'shed', 'house', 'chapel', 'greenhouse', 'garden', 'graves', 'field'].includes(item.type) && item.name && !item.again && !/wheat|neighbor|houses/iu.test(item.name));
    sound(made, line);
    assert.ok(lots.length, line);
    const legs = grounds.ways.flatMap(legsOf), alone = lots.filter(item => !legs.some(leg => hit(grow(item, 3.4), leg)));
    assert.deepEqual(alone.map(item => item.name), [], `${line}: no path leads there`);
    for (const item of grounds.pieces.filter(one => !one.over && !one.on && !one.wide && !one.under && !one.onWay && !['gate', 'woods', 'sign'].includes(one.type))) {
      assert.ok(item.type === 'fountain' || !legs.some(leg => hit(item, leg, .7)), `${line}: ${item.name || item.type} on a path`);
      if (item.type !== 'tower') for (const ring of grounds.rings) for (const side of ring.sides) assert.ok(!hit(item, side, .3) || side.gaps.length, `${line}: ${item.name || item.type} in the ${ring.name || ring.type}`);
    }
  }
});

test('only one building stands on the map: of the houses of others the edge leaves a part, planting comes in rows, beds and groves', () => {
  const inside = (grounds, item) => item.x >= grounds.x - .1 && item.y >= grounds.y - .1 && item.x + item.width <= grounds.x + grounds.width + .1 && item.y + item.height <= grounds.y + grounds.height + .1;
  const alone = (grounds, line) => { const others = grounds.pieces.filter(item => item.type === 'house' && item.whole); for (const item of others) { assert.ok(inside(grounds, item) && !inside(grounds, item.whole), `${line}: cut off by the edge`); assert.ok(item.width * item.height < item.whole.width * item.whole.height * .6, `${line}: ${item.width} x ${item.height} of ${item.whole.width} x ${item.whole.height}`); } return others; };
  for (const line of ['Royal Capital, Red Fox Inn, Common Room', 'Red Fox Inn, Common Room, Ashby Village', "Kaori's House, Living Room, Tokyo", 'Fenner House, Living Room, Ashby Village', 'City Hospital, Lobby']) {
    const { grounds } = tale([line]), others = alone(grounds, line);
    assert.ok(others.length >= 2, `${line}: ${others.length} next door`);
    assert.ok(!grounds.pieces.some(item => item.type === 'house' && !item.whole), `${line}: no second house`);
  }
  // The same when the story tells of them, and what belongs to the place stays whole.
  const told = tale(['Red Fox Inn, Common Room, Ashby Village', 'Yard, Red Fox Inn, Ashby Village'], [[1, `Room: Outside, Red Fox Inn
Floor: packed earth
Item: Village road | front, 9 m
Item: Stable | left, 8 m | 10 x 6 m
Item: Servants' quarters | back, 9 m | 8 x 5 m
Item: Neighbor's cottage | right, 8 m | 9 x 7 m
Item: Row of houses | across the road
Item: Village church | back right, 15 m | 8 x 14 m`]]).grounds, others = alone(told, 'told');
  for (const name of ["Neighbor's cottage", 'Row of houses']) assert.ok(others.some(item => item.name === name), name);
  assert.ok(told.pieces.find(item => item.name === 'Village church')?.whole, 'the church of the village');
  for (const name of ['Stable', "Servants' quarters"]) assert.ok(told.pieces.find(item => item.name === name && !item.whole), name);
  const manor = tale(['Alder Manor, Entrance Hall']).grounds;
  assert.ok(manor.pieces.some(item => item.type === 'border'), 'flowers in beds along the front');
  assert.ok(!manor.pieces.some(item => item.type === 'flowers' || item.type === 'stones'), 'nothing strewn about');
  const drive = manor.ways.find(way => way.main);
  assert.ok(manor.pieces.filter(item => item.type === 'tree').every(item => !legsOf(drive).some(leg => hit(grow(leg, .5), item))), 'the drive is free');
});

test('a building is one body: no slits in its outline, and its floors stand on each other', () => {
  for (const line of ['Alder Manor, Entrance Hall', 'Harrow Keep, Great Hall', 'Kestrel Academy, Entrance Hall', 'Red Fox Inn, Common Room']) {
    const { location, grounds } = tale([line, line.replace(/, [^,]*$/u, ', 2nd Floor, Bedroom')]), mass = massOf(location, grounds.door), upper = location.rooms.filter(room => (room.level ?? 1) === 2);
    assert.ok(mass.rings.length >= 1 && mass.solid.length, line);
    for (const ring of mass.rings) ring.forEach((point, n) => { const to = ring[(n + 1) % ring.length]; assert.ok(point[0] === to[0] || point[1] === to[1], `${line}: straight walls`); });
    for (const room of upper) { const [x, y] = middle(room); assert.ok(mass.solid.some(part => x >= part.x && x <= part.x + part.width && y >= part.y && y <= part.y + part.height), `${line}: ${room.name} hangs in the air`); }
  }
});

test('a farmstead told in many words: the house is not drawn twice, sides and ends hold, fields go on beyond the roads', () => {
  const HOME = 'Fenner Family Home', told = `Room: Outside, ${HOME}
Size: 34 x 36 m
Floor: short grass, packed earth paths
Door: front, middle | main door leads to entrance hall
Door: back, right | garden door leads to living room
Item: Fenner house | center | 12 x 10 m | two storeys
Item: Front cart road | front, 20 m | 62 x 4 m
Item: Front fence and gate | front, 16 m | 40 x 0.2 m
Item: Front path | front, gate to main door | 2 x 16 m
Item: Stable | left, 10 m toward front | 6 x 5 m
Item: Supply shed | left, 9 m toward back | 5 x 4 m
Item: Practice ground | right, 3 m | 10 x 9 m
Item: Garden tree | back, 12 m and left of center | 7 x 7 m
Item: Vegetable beds | back, 4 m and right of center | 8 x 9 m | onions, cabbages and herbs
Item: Garden fence | back, 17 m, returns toward house on right | 24 x 17 m
Item: Rear country lane | back, 20 m | 62 x 3 m
Item: Wheat fields | front and back, beyond roads`;
  const made = tale([`${HOME}, Living Room, Ashby Village`, `Rear garden, ${HOME}, Ashby Village`], [[1, told]]), { grounds } = made, one = name => grounds.pieces.find(item => item.name === name), at = name => seen(grounds, one(name));
  sound(made, HOME);
  assert.ok(!grounds.pieces.some(item => /Fenner/u.test(item.name)), 'the house itself is no neighbor');
  assert.ok(at('Stable').right < -8 && at('Supply shed').right < -8 && at('Practice ground').right > 8, 'left and right as told');
  assert.ok(at('Stable').out > at('Supply shed').out, 'toward the front, toward the back');
  assert.ok(at('Garden tree').right < at('Vegetable beds').right && at('Garden tree').out < -20);
  assert.ok(one('Front fence and gate')?.type === 'gate' && grounds.rings.some(ring => ring.name === 'Front fence and gate'), 'the fence and its gate');
  assert.equal(grounds.rings.find(ring => ring.name === 'Garden fence').sides.length, 2, 'it turns the corner');
  assert.ok(grounds.ground === 'grass' && !one('Yard') && !grounds.ways.some(way => way.name === 'Village road'), 'all of the ground was told, with a size and doors as well');
  const fields = grounds.pieces.filter(item => item.name === 'Wheat fields').map(item => seen(grounds, item).out);
  assert.ok(fields.length === 2 && fields.some(out => out > 38) && fields.some(out => out < -50), fields.join());
  // At a post of the fence, not on the lane behind it.
  const post = groundSpot(grounds, 'Standing on the garden side of the fourth post at the rear right corner'), spot = { x: post.x, y: post.y, width: 0, height: 0 }, lane = grounds.ways.find(way => way.name === 'Rear country lane');
  assert.ok(seen(grounds, spot).out < -30 && seen(grounds, spot).right > 5 && !legsOf(lane).some(leg => hit({ x: post.x - .5, y: post.y - .5, width: 1, height: 1 }, leg)));
  assert.ok(Math.hypot(...middle(one('Vegetable beds')).map((value, i) => value - [groundSpot(grounds, 'Beside the cabbages').x, groundSpot(grounds, 'Beside the cabbages').y][i])) < 12);
});

test('a yard told like a room, with walls and an entrance, lies before the house with everything in its place', () => {
  const YARD = 'Front yard, Ashby Smithy, Ashby Village', { grounds, location: building } = tale([YARD], [[0, `Room: Front yard, Ashby Smithy
Size: 18 x 14 m
Floor: hard-packed earth
Door: near wall, middle | open entrance to the village road
Door: far wall, middle | broad open entrance into the workshop
Item: Main awning | far wall, middle | 12 x 3 m
Item: Left oak pillar | left front corner of main awning | 0.35 x 0.35 m
Item: Hardware rack | beneath main awning, left of workshop entrance | 2 x 0.4 m
Item: Dismantled wagon | left side, middle | 3.8 x 2 m
Item: Hitching rail | right boundary, middle | 4 x 0.25 m
Item: Water trough | beside hitching rail toward entrance | 2 x 0.7 m
Item: Handcart | right side, near end | 2.5 x 1.3 m`]]), one = name => grounds.pieces.find(item => item.name === name), at = name => seen(grounds, one(name));
  assert.ok(building);
  const yard = one('Yard'), road = grounds.ways.find(way => way.type === 'road');
  assert.ok(yard && seen(grounds, yard).out > 0, 'the yard is in front');
  for (const name of ['Main awning', 'Dismantled wagon', 'Hitching rail', 'Water trough', 'Handcart']) { const item = one(name); assert.ok(item && item.x >= yard.x - .5 && item.y >= yard.y - .5 && item.x + item.width <= yard.x + yard.width + .5 && item.y + item.height <= yard.y + yard.height + .5, `${name} is in the yard`); }
  assert.ok(at('Main awning').out < at('Dismantled wagon').out && at('Dismantled wagon').out < at('Handcart').out, 'from the house to the road');
  assert.ok(at('Dismantled wagon').right < 0 && at('Hitching rail').right > 0 && at('Handcart').right > 0);
  assert.ok(Math.hypot(...middle(one('Water trough')).map((value, i) => value - middle(one('Hitching rail'))[i])) < 8);
  assert.ok(road && !legsOf(road).some(leg => hit(leg, yard)), 'the road lies beyond it');
  assert.ok(!grounds.pieces.some(item => item.type === 'tree' && /pillar/iu.test(item.name)), 'an oak pillar is no oak');
  assert.ok(grounds.pieces.filter(item => item.type === 'tree').length > 5, 'and what the story left open is not bare');
  const people = [['Paul', 'Standing beside Ari in the central smithy yard, facing Aldous'], ['Aldous', 'Standing beneath the front awning beside the hardware rack, facing Paul and Ari']].map(([name, position]) => ({ id: name, kind: 'known', name, position }));
  const out = placeOutside(grounds, [{ id: 'self', kind: 'user', name: 'Ari', position: 'Standing in the smithy yard, a few paces inside the road entrance, beside Paul' }, ...people], YARD), [me, paul, smith] = ['Ari', 'Paul', 'Aldous'].map(name => out.find(person => person.name === name));
  assert.ok(Math.hypot(me.x - paul.x, me.y - paul.y) < 4, 'Paul stands beside you');
  assert.ok(seen(grounds, { ...me, width: 0, height: 0 }).out > seen(grounds, { ...smith, width: 0, height: 0 }).out + 10, 'you at the road, the smith at his awning');
});

test('a village garden behind a wall: what lies across the road, far away or in the wall is where it belongs', () => {
  const HOUSE = "Old Miller's House", { grounds } = tale([`Front garden, ${HOUSE}, single-storey thatched farmhouse, Ashby Village`], [[0, `Room: Outside, ${HOUSE}
Story: An old thatched farmhouse with a garden for growing food.
Item: Village road | front, 11 m | 4 x 35 m
Item: Boundary wall | front, 10 m | 22 x 0.4 m | low stone wall
Item: Wooden wicket | front, 10 m | 1.2 x 0.1 m
Item: Garden path | front, 5 m | 1.4 x 9 m
Item: Doorstep | front, 0.5 m | 3 x 1.5 m | broad worn flagstone
Item: Front door | front, center | 1.2 x 0.1 m
Item: Garden bench | front left, 1 m | 2.2 x 0.55 m
Item: Bean beds | front left, 5 m | 4 x 5 m
Item: Garden table | front right, 5 m | 1.5 x 0.9 m
Item: Garden stools | beside garden table | 2.5 x 2 m | three mismatched stools around the table
Item: Carriage entrance | front right, 10 m | 3 x 0.4 m | opening in the wall
Item: Cart track | right, 9 m | 3 x 22 m | wheel ruts leading to the barn
Item: Barn | rear right, 14 m | 9 x 6 m
Item: Beehives | left, 6 m | 4 x 1 m | six wicker hives
Item: Sheep pasture | front, 16 m | fenced grazing field across the road
Item: Forest watchtower | front beyond pasture, several hundred metres | square timber tower`]]), all = name => grounds.pieces.filter(item => item.name === name), one = name => all(name)[0], at = name => seen(grounds, one(name)), road = grounds.ways.find(way => way.type === 'road'), line = grounds.rings.find(ring => ring.name === 'Boundary wall').sides[0], out = box => seen(grounds, box).out;
  assert.equal(all('Forest watchtower').length + all('Front door').length, 0, 'hundreds of meters off is not on the map, and the door is on the house');
  assert.ok(out(one('Sheep pasture')) > out(legsOf(road)[0]), 'across the road');
  for (const name of ['Bean beds', 'Garden bench', 'Garden table', 'Garden stools', 'Barn', 'Beehives']) assert.ok(all(name).length && all(name).every(item => out(item) < out(line)), `${name} inside the wall`);
  assert.equal(one('Carriage entrance').type, 'gate');
  assert.equal(one('Wooden wicket').type, 'gate');
  assert.ok(at('Carriage entrance').right > 8 && Math.abs(at('Wooden wicket').right) < 2);
  assert.ok(legsOf(grounds.ways.find(way => way.name === 'Cart track')).some(leg => hit(leg, one('Carriage entrance'))), 'the track leads through its opening');
  assert.equal(one('Garden table').art, 'table');
  assert.equal(all('Garden stools').length, 3);
  assert.ok(all('Garden stools').every(item => Math.max(item.width, item.height) < 2 && Math.hypot(...middle(item).map((value, i) => value - middle(one('Garden table'))[i])) < 6), 'stools around their table');
  assert.equal(one('Bean beds').type, 'garden');
  assert.ok(grounds.ways.some(way => way.name === 'Doorstep') && Math.abs(at('Garden bench').out) < 6);
  assert.equal(line.gaps.length, 2, 'no footpath breaks through the wall');
  assert.equal(grounds.roof, 'thatch');
  const people = [['Paul', 'Standing on the front flagstone beside Ari, facing Oswin at the open doorway'], ['Oswin', 'Standing on the front flagstone immediately outside the open doorway, facing Paul and Ari']].map(([name, position]) => ({ id: name, kind: 'known', name, position }));
  const spots = placeOutside(grounds, [{ id: 'self', kind: 'user', name: 'Ari', position: 'Standing on the front flagstone beside Paul, facing the open house entrance with a view across the garden' }, ...people], `Front garden, ${HOUSE}`).map(person => out({ ...person, width: 0, height: 0 }));
  assert.ok(spots.every(value => value > 1 && value < 9), `all three at the door: ${spots}`);
  assert.equal(Math.min(...spots), spots[2], 'and the host nearest to it');
});
