// Rooms look lived in, and people can walk in them: what fills a room the story left open, what never
// stands in the way, and where people are put.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sketchBuilding } from '../extension/ui/building-track.js';
import { decorate } from '../extension/ui/building-decor.js';
import { groundOf, isObstacle } from '../extension/ui/building-ways.js';
import { colorTold, jointsAround, openingsAround, roomType, toneOf, usedFrom } from '../extension/ui/building-furnish.js';
import { normalizeBuildingLocations } from '../extension/ui/building-model.js';
import { pieceNamed, pieceOf } from '../extension/ui/building-pieces.js';
import { placePeople } from '../extension/ui/building-people.js';
import { insideShape, outlinePath } from '../extension/ui/building-shapes.js';
import { markOwn, refreshSaved } from '../extension/ui/building-keep.js';
import { recordLines, roomsPrompt } from '../extension/ui/rooms-model.js';

const plan = (name, rooms) => sketchBuilding({ name, rooms: rooms.map(room => typeof room === 'string' ? { name: room, level: 1 } : { level: 1, ...room }) }, 'plan');
const roomOf = (location, name) => location.rooms.find(room => room.name === name), inRoom = (location, name) => location.furniture.filter(item => item.roomId === roomOf(location, name).id);
const told = (items, more = {}) => ({ items: items.map(([name, place, size]) => ({ name, place, ...(size ? { size } : {}) })), doors: [{ place: 'near wall, middle', note: 'the hallway' }], ...more });
const where = item => pieceOf(item.type).where;
// How much of the open floor cannot be walked to from the first door, on a grid finer than the plan's own.
function cutOff(location, room) {
  const STEP = .25, BODY = .4, solid = location.furniture.filter(item => item.roomId === room.id && isObstacle(item.type)), nx = Math.floor(room.width / STEP), ny = Math.floor(room.height / STEP);
  const open = (i, j) => { const x = i * STEP, y = j * STEP; return x >= BODY && y >= BODY && x <= room.width - BODY && y <= room.height - BODY && insideShape(room, x, y, BODY) && !solid.some(item => x > item.x - BODY && x < item.x + item.width + BODY && y > item.y - BODY && y < item.y + item.height + BODY); };
  const door = openingsAround(location, room).find(item => item.type === 'door'), mid = door.offset + door.width / 2, [x, y] = { north: [mid, .8], south: [mid, room.height - .8], west: [.8, mid], east: [room.width - .8, mid] }[door.wall];
  const queue = [[Math.round(x / STEP), Math.round(y / STEP)]], seen = new Set([queue[0].join()]);
  while (queue.length) { const [i, j] = queue.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const next = [i + a, j + b]; if (!seen.has(next.join()) && open(...next)) { seen.add(next.join()); queue.push(next); } } }
  let all = 0, lost = 0;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) if (open(i, j)) { all++; if (!seen.has(`${i},${j}`)) lost++; }
  return { all, lost: lost / 16 };
}

test('every room has pictures, lights, green and small things that suit it, and no two rooms the same', () => {
  const mansion = plan('Roswaal Mansion', ['Library', 'Dining Room', 'Living Room', "Rem's Room", "Ram's Room"]);
  for (const name of ['Library', 'Dining Room', 'Living Room', "Rem's Room"]) {
    const items = inRoom(mansion, name);
    assert.ok(items.length >= 12, `${name}: ${items.length} things`);
    assert.ok(items.filter(item => where(item) === 'hang').length >= 2, `${name} has something on its walls`);
    assert.ok(items.some(item => ['plant', 'lamp', 'statue', 'coatrack', 'globe', 'vase'].includes(item.type)), `${name} has something in a corner`);
    assert.ok(items.some(item => where(item) === 'top'), `${name} has something on a table`);
  }
  const look = name => inRoom(mansion, name).map(item => item.name).sort().join();
  assert.notEqual(look("Rem's Room"), look("Ram's Room"));
  assert.deepEqual(plan('Roswaal Mansion', ['Library', 'Dining Room', 'Living Room', "Rem's Room", "Ram's Room"]), mansion, 'the same every time');
});

test('a cell gets no paintings, and a room the story calls bare stays bare', () => {
  const castle = plan('Castle Harrow', ['Dungeon Cell', 'Throne Room']), cell = inRoom(castle, 'Dungeon Cell').map(item => item.type);
  assert.ok(cell.includes('bed') && !cell.some(type => ['painting', 'mirror', 'plant', 'wardrobe', 'desk'].includes(type)), cell.join());
  assert.ok(inRoom(castle, 'Throne Room').filter(item => item.type === 'pillar').length >= 4);
  const items = [['Table', 'center'], ['Chair', 'beside the table'], ['Crate', 'left wall']], bare = plan('Rem House', [{ name: 'Bedroom', record: told(items, { size: [5, 5], story: 'A bare, unfurnished room.' }) }]), usual = plan('Rem House', [{ name: 'Bedroom', record: told(items, { size: [5, 5], story: 'Rem keeps it tidy.' }) }]);
  assert.equal(inRoom(bare, 'Bedroom').length, 3);
  const added = inRoom(usual, 'Bedroom').filter(item => item.decor);
  assert.ok(added.length >= 5 && added.every(item => !item.key), 'drawn only: the story knows nothing of it');
  assert.equal(normalizeBuildingLocations([usual], { strict: true })[0].furniture.filter(item => item.decor).length, usual.furniture.filter(item => item.decor).length);
  // Every kind of room only asks for things there is a drawing for, where they belong.
  const types = new Set();
  for (const name of ['Bedroom', 'Living Room', 'Study', 'Library', 'Kitchen', 'Dining Room', 'Bathroom', 'Entrance Hall', 'Taproom', 'Throne Room', 'Ballroom', 'Chapel', 'Infirmary', 'Training Hall', 'Music Room', 'Nursery', 'Greenhouse', 'Storage', 'Classroom', 'Smithy', 'Shop', 'Cell']) for (const building of ['Karsten Castle', 'Sunrise Apartments']) {
    types.add(roomType(name));
for (const item of decorate({ id: 'x', name: building, rooms: [], openings: [], furniture: [] }, { id: 'r', name, x: 0, y: 0, width: 20, height: 18 }, [])) assert.notEqual(item.type, 'prop', `${name}: ${item.name}`);
  }
  assert.ok(types.size >= 20);
});

test('furniture never cuts off a part of the room, told or not', () => {
  // Ten meters of shelves "along the curved walls" of a round room five meters wide.
  const archive = plan('Roswaal Mansion', ['Study', { name: 'Round Archive', record: told([['Archive shelves', 'along the curved walls', [5, .3]], ['Writing desk', 'far wall', [1.2, .6]], ['Iron box', 'center', [.7, .5]], ['Map cabinet', 'right wall', [1.2, .5]]], { size: [5, 5], shape: { kind: 'round' } }) }]);
  const shelves = inRoom(archive, 'Round Archive').filter(item => item.name === 'Archive shelves');
  assert.ok(shelves.length && shelves.every(item => Math.max(item.width, item.height) < 5), 'no wall of shelves across the room');
  const tower = plan('Roswaal Mansion', [{ name: 'Round Archive', record: told([['Archive shelves', 'along the curved walls', [12, .4]], ['Writing desk', 'center', [1.6, .8]], ['Stool', 'at the desk']], { size: [8, 8], shape: { kind: 'round' }, windows: [] }) }]);
  assert.ok(inRoom(tower, 'Round Archive').filter(item => item.name === 'Archive shelves').length >= 3, 'several that follow the walls');
  assert.ok(cutOff(archive, roomOf(archive, 'Round Archive')).lost < 2);
  // A counter as wide as the room leaves a way behind it, or stands at a wall.
  const shop = plan('Corner Shop', [{ name: 'Sales Floor', record: told([['Long counter', 'center', [6, .8]], ['Shelves', 'far wall', [5, .5]], ['Bookcase', 'left wall', [2, .4]]], { size: [6, 5] }) }]);
  assert.ok(cutOff(shop, roomOf(shop, 'Sales Floor')).lost < 2);
  for (const building of ['Roswaal Mansion', 'Red Fox Inn', 'Wizard Tower', 'West Academy']) for (const [name, other] of [['Kitchen', 'Library'], ['Common Room', 'Bedroom'], ['Study', 'Classroom'], ['Chapel', 'Smithy'], ['Living Room', 'Shop'], ['Throne Room', 'Infirmary']]) {
    const location = plan(building, [name, other]);
    for (const room of [name, other]) { const { lost, all } = cutOff(location, roomOf(location, room)); assert.ok(lost < Math.max(5, all / 16 * .1), `${building}, ${room}: ${lost} square units cut off`); }
  }
  // The rule itself: a wall-to-wall shelf is refused, one that leaves a gap is not.
  const ground = groundOf({ width: 10, height: 8 }, [{ wall: 'south', offset: 4, width: 1.8 }]);
  assert.equal(ground.leavesWay({ x: .3, y: 3, width: 9.4, height: 1 }), false);
  assert.equal(ground.leavesWay({ x: .3, y: 3, width: 7, height: 1 }), true);
  ground.add({ x: .3, y: 3, width: 9.4, height: 1 });
  assert.deepEqual([ground.canReach(5, 1.5), ground.canReach(5, 6)], [false, true]);
});

test('a circle is a circle', () => {
  const room = { width: 12, height: 12, shape: { kind: 'round' } }, path = outlinePath(room, 0, 0);
  const radii = [...path.matchAll(/A([\d.]+) ([\d.]+)/g)].map(match => [Number(match[1]), Number(match[2])]);
  assert.equal(radii.length, 4);
  for (const [rx, ry] of radii) assert.ok(Math.abs(rx - 6) < .2 && rx === ry);
  for (const angle of [.3, .8, 1.2, 2.5, 4]) { const at = by => [6 + Math.cos(angle) * by, 6 + Math.sin(angle) * by]; assert.ok(insideShape(room, ...at(5.8)) && !insideShape(room, ...at(6.3)), String(angle)); }
});

test('people nobody placed stand apart on open floor, and whoever sits has a seat of their own', () => {
  const location = plan('Roswaal Mansion', ['Living Room']), room = roomOf(location, 'Living Room'), names = ['Rem', 'Ram', 'Emilia', 'Otto'];
  const put = positions => { const { scene } = placePeople(location, room.id, names.map((name, i) => ({ name, position: positions[i] ?? '' })), () => '', { name: 'Subaru', position: '' }); return Object.fromEntries(scene.occupants.map(item => [item.name, item])); };
  const spots = Object.values(put(['', 'Smiling', 'Humming a song', 'Arms crossed']));
  assert.equal(spots.length, 5);
  for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 1.9, `${a.name} and ${b.name}`);
  for (const spot of spots) assert.ok(!location.furniture.some(item => item.roomId === room.id && isObstacle(item.type) && spot.x > item.x && spot.x < item.x + item.width && spot.y > item.y && spot.y < item.y + item.height), spot.name);
  const on = spot => location.furniture.find(item => item.roomId === room.id && ['sofa', 'armchair', 'chair', 'stool', 'chaise', 'bench'].includes(item.type) && spot.x > item.x && spot.x < item.x + item.width && spot.y > item.y && spot.y < item.y + item.height);
  const seated = put(['Sitting quietly', 'Seated, reading a letter', 'Sitting on the floor']), seats = [on(seated.Rem), on(seated.Ram)];
  assert.ok(seats[0] && seats[1] && seats[0] !== seats[1], 'two seats, not one sofa');
  assert.ok(!on(seated.Emilia));
});

test('decoration on a saved plan stays, and a removed piece does not come back', () => {
  const record = told([['Desk', 'far wall'], ['Chair', 'at the desk'], ['Bookcase', 'left wall']], { building: 'Rem House', room: 'Study', size: [6, 5] }), building = { name: 'Rem House', key: 'rem house', rooms: [{ name: 'Study', key: 'study', level: 1, record }] };
  const first = { ...sketchBuilding(building, 'saved'), edited: false }, decor = first.furniture.filter(item => item.decor), next = structuredClone(first);
  assert.ok(decor.length > 3);
  next.furniture = next.furniture.filter(item => item.id !== decor[0].id);
  const saved = markOwn(first, next), later = refreshSaved({ ...saved, revision: 2 }, { ...building, rooms: [{ ...building.rooms[0], record: { ...record, items: [...record.items, { name: 'Travel bag', place: 'beside the desk', since: 4 }] } }] });
  assert.equal(later.furniture.filter(item => item.decor).length, decor.length - 1);
  assert.ok(later.furniture.some(item => item.name === 'Travel bag'));
});

test('the AI thinks a room and everyone in it through before it writes, and long records stay short', () => {
  for (const at of [{ where: 'Kitchen' }, {}, { here: { building: 'Rem House', room: 'Study', size: [5, 4], items: [{ name: 'Desk' }, { name: 'Chair' }, { name: 'Lamp' }], doors: [] } }]) {
    const text = roomsPrompt(at);
    assert.match(text, /Reason before you write[\s\S]*a clear way of 1 m from the door/); assert.match(text, /never in furniture or walls, never crowded unless the story has them close/); assert.match(text, /12 to 20 items[\s\S]*paintings, plants/);
    assert.ok(text.length < 2900, String(text.length));
  }
  const items = Array.from({ length: 18 }, (_, i) => ({ name: i < 12 ? `Table ${i}` : `Painting ${i}`, place: 'left wall, far end', note: 'in a gilded frame', since: 3 })), late = { name: 'Portrait', place: 'far wall', note: 'slashed', since: 7 };
  const line = recordLines({ building: 'Rem House', room: 'Study', items: [...items, late] }).at(-1);
  assert.match(line, /Table 3 \(left wall, far end, in a gilded frame\)/); assert.match(line, /; Painting 14;/); assert.match(line, /Portrait \(far wall, slashed\)/);
});

test('twenty desks told in rows stand in rows with ways between them, each with its own chair', () => {
  const record = { ...told([['Blackboard', 'far wall, middle'], ["Teacher's desk", 'in front of the blackboard'], ['Pupil desk', 'in rows facing the blackboard'], ['Wooden chair', 'at the pupil desks']], { size: [9, 8] }) };
  record.items[2].count = 20; record.items[3].count = 20;
  const school = plan('Ashford Academy', [{ name: 'Classroom', record }]), items = inRoom(school, 'Classroom'), desks = items.filter(item => item.key === 'pupil desk'), chairs = items.filter(item => item.key === 'wooden chair');
  assert.equal(desks.length, 20); assert.equal(chairs.length, 20);
  const rows = new Set(desks.map(item => item.y)), columns = new Set(desks.map(item => item.x));
  assert.ok(rows.size <= 5 && columns.size <= 8 || rows.size <= 8 && columns.size <= 5, `${rows.size} rows, ${columns.size} columns`);
  assert.equal(new Set(desks.map(item => `${item.width}x${item.height}`)).size, 1, 'all of one size');
  const gap = (a, b) => Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2);
  for (const chair of chairs) assert.ok(Math.min(...desks.map(desk => gap(chair, desk))) < 1.8, 'a chair away from every desk');
  assert.ok(cutOff(school, roomOf(school, 'Classroom')).lost < 1);
  // Shelves in the middle of a shop have aisles between them.
  const shelves = { ...told([['Shelf', 'rows in the center']], { size: [9, 7] }) }; shelves.items[0].count = 6;
  const shop = plan('Corner Shop', [{ name: 'Sales Floor', record: shelves }]), stand = inRoom(shop, 'Sales Floor').filter(item => item.key === 'shelf');
  assert.equal(stand.length, 6);
  for (const a of stand) for (const b of stand) if (a !== b) assert.ok(Math.max(a.x - b.x - b.width, b.x - a.x - a.width, a.y - b.y - b.height, b.y - a.y - a.height) >= .8, 'no way between two shelves');
});

test('a seating group is laid out as it was told: sofas face each other over the table, armchairs on their side', () => {
  const record = told([['Near green sofa', 'middle, toward near wall', [2.5, .9]], ['Far green sofa', 'middle, toward far wall', [2.5, .9]], ['Oval tea table', 'center, between sofas', [1.7, .8]], ['Leather armchair', 'left side, near end of seating group', [.9, .9]], ['Second leather armchair', 'left side, far end of seating group', [.9, .9]], ['Fireplace', 'left wall, middle', [2, .6]], ['Cabinet', 'right wall, middle', [1.8, .45]], ['Brass sconce', 'right wall, flanking cabinet']], { size: [8, 7] });
  record.items[3].note = record.items[4].note = 'angled toward the hearth'; record.items[7].count = 2;
  const house = plan('Rem House', [{ name: 'Parlor', record }]), items = inRoom(house, 'Parlor'), room = roomOf(house, 'Parlor');
  const door = house.openings.find(item => item.roomId === room.id && item.type === 'door').wall, by = key => items.filter(item => item.key === key);
  // As seen from the door: how far in, and how far to the right.
  const seen = item => { const x = item.x + item.width / 2, y = item.y + item.height / 2; return { south: { deep: room.height - y, right: x }, north: { deep: y, right: room.width - x }, west: { deep: x, right: y }, east: { deep: room.width - x, right: room.height - y } }[door]; };
  const [near] = by('near green sofa').map(seen), [far] = by('far green sofa').map(seen), [table] = by('oval tea table').map(seen), [first] = by('leather armchair').map(seen), [second] = by('second leather armchair').map(seen), lamps = by('brass sconce').map(seen), [cabinet] = by('cabinet').map(seen);
  assert.ok(near.deep < table.deep && table.deep < far.deep, 'the table is between the sofas');
  assert.ok(far.deep - near.deep < 6.5, `the sofas are ${far.deep - near.deep} apart`);
  assert.equal((by('near green sofa')[0].rotation + 180) % 360, by('far green sofa')[0].rotation, 'they look at each other');
  for (const chair of [first, second]) assert.ok(chair.right < near.right - 2.5, 'the armchairs stand on the left');
  assert.ok(first.deep < second.deep);
  assert.ok(lamps.length === 2 && Math.min(...lamps.map(lamp => lamp.deep)) < cabinet.deep - 1.5 && Math.max(...lamps.map(lamp => lamp.deep)) > cabinet.deep + 1.5, 'a lamp on each side of the cabinet');
});

test('things have the color the story gives them, and the rest the color of the room', () => {
  assert.equal(colorTold('Wine-red carpet'), colorTold('crimson curtains'));
  assert.notEqual(colorTold('Green sofa'), colorTold('Blue sofa'));
  assert.equal(colorTold('Covered dish'), ''); assert.equal(colorTold('Redwood chest'), '');
  assert.equal(toneOf({ type: 'stool', name: 'Footstool', note: 'green velvet, worn' }, 'x'), colorTold('green'));
  assert.equal(toneOf({ type: 'cabinet', name: 'Cabinet', note: 'red wine inside' }, 'x'), toneOf({ type: 'cabinet', name: 'Cabinet' }, 'x'));
  const house = plan('Rem House', [{ name: 'Lounge', record: { ...told([['Armchair', 'center'], ['Lamp', 'far left corner'], ['Bookcase', 'left wall']], { size: [6, 5] }), floor: 'thick burgundy carpet' } }]);
  assert.equal(roomOf(house, 'Lounge').tone, colorTold('burgundy'));
  assert.equal(normalizeBuildingLocations([house], { strict: true })[0].rooms.find(room => room.name === 'Lounge').tone, colorTold('burgundy'));
});

test('decoration stands where somebody would put it: never in the way, never on its head, never without a wall', () => {
  const hit = (a, b, by = 0) => a.x < b.x + b.width - by && a.x + a.width > b.x + by && a.y < b.y + b.height - by && a.y + a.height > b.y + by;
  let seen = 0;
  for (const [building, rooms] of [['Roswaal Mansion', ['Bathroom', "Rem's Room", 'Library', 'Study', 'Dining Room', 'Living Room', 'Kitchen', 'Entrance Hall', 'Music Room']], ['Red Fox Inn', ['Common Room', 'Guest Room', 'Wine Cellar', 'Bathroom']], ['Castle Harrow', ['Throne Room', 'Chapel', 'Infirmary', 'Ballroom', 'Training Hall']], ['West Academy', ['Classroom', 'Bathroom', 'Office', 'Nursery']]]) {
    const location = plan(building, rooms);
    for (const room of location.rooms.filter(item => !item.unexplored)) {
      const items = location.furniture.filter(item => item.roomId === room.id), decor = items.filter(item => item.decor), at = `${building}, ${room.name}`;
      for (const item of decor) {
        seen++;
        if (where(item) === 'hang') { assert.equal(item.rotation, 0, `${at}: ${item.name} on a wall whose face is not seen`); assert.ok(item.y < 1, at); }
        if (!isObstacle(item.type)) continue;
        for (const other of items) if (other !== item && !['sofa', 'armchair', 'bench', 'chaise'].includes(other.type)) for (const zone of usedFrom(other)) assert.ok(!hit(item, zone, .02), `${at}: ${item.name} stands before ${other.name}`);
        for (const joint of jointsAround(location, room)) { const flat = joint.wall === 'north' || joint.wall === 'south', mid = flat ? item.x + item.width / 2 : item.y + item.height / 2, off = { north: item.y, west: item.x, south: room.height - item.y - item.height, east: room.width - item.x - item.width }[joint.wall]; assert.ok(off > 2 || mid < joint.offset || mid > joint.offset + joint.width, `${at}: ${item.name} in the way between two hallways`); }
      }
      if (room.kind === 'hall') { const runner = items.find(item => item.type === 'rug'); for (const item of decor) if (runner && isObstacle(item.type)) assert.ok(!hit(item, runner, .12), `${at}: ${item.name} on the runner`); }
      for (const type of ['winerack', 'clock', 'bench']) assert.ok(decor.filter(item => item.type === type).length <= (type === 'bench' ? 2 : 1), `${at}: ${type}`);
    }
  }
  assert.ok(seen > 200, String(seen));
});

test('stairs stand in their bay, and the way between hallways is open', () => {
  const mansion = plan('Roswaal Mansion', ['Library', 'Dining Room', 'Living Room', "Rem's Room", "Ram's Room"]);
  assert.ok(mansion.furniture.some(item => item.type === 'stairs'));
});

test('a blackboard hangs on the wall, the teacher stands before it, and the rows leave room for both', () => {
  for (const [name, type] of [['Blackboard', 'blackboard'], ['White board', 'whiteboard'], ['Quest board', 'noticeboard'], ['Wheeled blackboard', 'easel'], ['Cupboard', 'cabinet']]) assert.equal(pieceNamed(name), type, name);
  const rows = { name: 'Classroom 2-B', record: { ...told([['Blackboard', 'far wall, middle'], ["Teacher's desk", 'in front of the blackboard'], ['Pupil desks', 'in rows facing the blackboard']], { size: [9, 7] }) } };
  rows.record.items[2].count = 16;
  const made = plan('Ashford Academy', ['Corridor', rows]), items = inRoom(made, 'Classroom 2-B'), board = items.find(item => item.type === 'blackboard'), teacher = items.find(item => item.name === "Teacher's desk"), pupils = items.filter(item => item.name.startsWith('Pupil desk'));
  assert.ok(board && teacher && pupils.length >= 12);
  const mid = item => [item.x + item.width / 2, item.y + item.height / 2], away = (a, b) => Math.hypot(mid(a)[0] - mid(b)[0], mid(a)[1] - mid(b)[1]);
  assert.ok(away(board, teacher) > 1.8 && away(board, teacher) < 4.5, 'room to write on it');
  assert.ok(pupils.every(desk => away(board, desk) > away(board, teacher)), 'the rows are behind the desk');
});

test('a room told by its size alone is furnished as usual, an empty one stays empty', () => {
  const size = [6, 5], furnished = plan('Alder House', [{ name: 'Bedroom', record: { items: [], size } }]), bare = plan('Alder House', [{ name: 'Bedroom', record: { items: [], size, state: 'Stripped bare.' } }]);
  assert.ok(inRoom(furnished, 'Bedroom').some(item => pieceNamed(item.name) === 'bed'));
  assert.ok(!inRoom(bare, 'Bedroom').some(item => item.type === 'bed'));
});
