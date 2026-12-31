// Which floors a building has: only those the story shows, or that a castle or a mansion has anyway.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFloor, storeysIn } from '../extension/ui/building-floors.js';
import { levelOf, levelsOf } from '../extension/ui/building-model.js';
import { markOwn, refreshSaved, STARTED } from '../extension/ui/building-keep.js';
import { parseRoomReply } from '../extension/ui/rooms-model.js';
import { trackRooms } from '../extension/ui/rooms-track.js';
import { guessedFloors, redrawBuilding, sketchBuilding } from '../extension/ui/building-track.js';

const HOUSE = "Anna's house, Arlam Village";
function plan(lines, room = '') {
  const history = lines.map((value, index) => ({ index, value })), updates = room ? [{ index: 0, rooms: parseRoomReply(`She nods.\n<!--\n<Room_Update>\n${room}\n</Room_Update>\n-->`).rooms }] : [];
  const track = trackRooms({}, { tracking: true, history, location: lines.at(-1), latest: lines.length - 1, cast: [], away: [], user: 'Ari' }, updates), { building } = track.place, { location } = track.plan(building);
  const stairs = location.rooms.filter(item => item.kind === 'hall' && /^stairs/i.test(item.name)).length + location.furniture.filter(item => item.type === 'stairs').length;
  return { track, building, location, stairs, levels: levelsOf(location).sort((a, b) => a - b).join(), on: name => levelOf(location.rooms.find(item => item.name === name)) };
}

test('a house of one floor has no stairs, whatever rooms are in it', () => {
  for (const lines of [[`Kitchen, ${HOUSE}`, `Bedroom, ${HOUSE}`, `Bathroom, ${HOUSE}`], [`Entrance hall, ground floor, ${HOUSE}`, `Bedroom, ground floor, ${HOUSE}`], ['Bedroom, Sea Bungalow'], ['Living room, single-story house, Arlam'], ['Bedroom, Mill Cottage'], ['Sales floor, Corner Shop'], ['Classroom 2-B, Ashford Academy'], ['Common room, Copper Lantern Inn'], ['Cell, Harrow Prison'], ['Chapel, Abbey of Sorrow']]) {
    const { levels, stairs } = plan(lines);
    assert.equal(levels, '1', lines.join(' / '));
    assert.equal(stairs, 0, `no stairs: ${lines.join(' / ')}`);
  }
});

test('another floor is there once the story has it', () => {
  const cases = [
    [[`Kitchen, ${HOUSE}`, `Bedroom, upper floor, ${HOUSE}`], '1,2'], [[`Kitchen, ${HOUSE}`, `Basement, ${HOUSE}`], '-1,1'], [[`Kitchen, ${HOUSE}`, `Wine cellar, ${HOUSE}`], '-1,1'], [[`Kitchen, ${HOUSE}`, `Attic, ${HOUSE}`], '1,2'],
    [[`Kitchen, ${HOUSE}`, `Upper floor, ${HOUSE}`], '1,2'], [[`Kitchen, ${HOUSE}`, `Staircase, ${HOUSE}`], '1,2'], [['Living room, two-story house, Arlam'], '1,2'], [['Common room, Copper Lantern Inn', 'Guest room, Copper Lantern Inn'], '1,2'],
    [['Kitchen, Harrow Mansion'], '1,2'], [['Kitchen, Harrow Mansion', 'Wine cellar, Harrow Mansion'], '-1,1,2'], [['Cell, Castle Harrow'], '-1,1,2,3'], [['Classroom 2-B, third floor, Ashford Academy'], '1,2,3'], [['Room 912, 9th floor, Hotel Astoria'], '1,2,9'],
  ];
  for (const [lines, levels] of cases) { const seen = plan(lines); assert.equal(seen.levels, levels, lines.join(' / ')); assert.ok(seen.stairs > 0, `stairs: ${lines.join(' / ')}`); }
  const house = plan([`Kitchen, ${HOUSE}`, `Bedroom, upper floor, ${HOUSE}`]);
  assert.deepEqual([house.on('Kitchen'), house.on('Bedroom')], [1, 2]);
  const two = plan(['Living room, two-story house, Arlam', 'Bedroom, two-story house, Arlam']);
  assert.deepEqual([two.on('Living room'), two.on('Bedroom')], [1, 2], 'two-story says how many floors, not which one');
});

test('a room tells of another floor by its staircase or its cellar door', () => {
  const at = `Living room, ${HOUSE}`, told = line => plan([at, `Bedroom, ${HOUSE}`], `Room: Living room, Anna's house\nSize: 5 x 4 m\nDoor: near wall, left | the garden\nItem: Table | middle\n${line}`).levels;
  for (const line of ['Item: Oak staircase | right wall | 1 x 3 m', 'Door: far wall, right | stairs up to the bedrooms', 'State: lamplight falls from the upper floor']) assert.equal(told(line), '1,2', line);
  for (const line of ['Door: far wall, right | steps down to the cellar', 'Item: Trapdoor | middle | leads to the basement', 'Door: left wall | cellar stairs']) assert.equal(told(line), '-1,1', line);
  for (const line of ['Door: far wall | leads to the second bedroom', 'Item: Step ladder | right wall | propped up', 'State: boxes piled up by the door, no stairs', 'Item: Loft bed | left wall | ladder to the loft bed']) assert.equal(told(line), '1', line);
  // From a room upstairs, "the upstairs hallway" is the floor it is on, and a way further up is not.
  const above = line => plan([`Living room, ${HOUSE}`, `Bedroom, second floor, ${HOUSE}`], `Room: Bedroom, Anna's house\nSize: 4 x 4 m\n${line}`).levels;
  for (const line of ['Door: near wall, right | leads to upstairs hallway', 'Door: near wall | the door to the upstairs landing', 'Story: A door leads to the upper-floor corridor.']) assert.equal(above(line), '1,2', line);
  for (const line of ['Door: near wall | ladder to the attic', 'Door: near wall | stairs up']) assert.equal(above(line), '1,2,3', line);
  assert.equal(told('Door: left wall | leads to the upstairs hallway'), '1,2');
});

test('a flat on the fourth floor is itself on one floor', () => {
  assert.equal(plan(["Bedroom, Mia's apartment, 4th floor, Birch Street"]).levels, '1');
  assert.equal(plan(["Living room, Mia's apartment", "Upstairs bedroom, Mia's apartment"]).levels, '1,2');
  assert.equal(storeysIn('two-story house'), 2); assert.equal(storeysIn('a single-storey cabin'), 1); assert.equal(storeysIn('second floor'), null); assert.equal(storeysIn('The story of three brothers'), null);
  assert.equal(readFloor('Living room, two-story house'), null); assert.equal(readFloor('Study, floor two, Alder House'), 2);
});

test('a saved plan loses a floor that was only a guess, unless it was changed by hand', () => {
  const old = sketchBuilding({ name: "Anna's house", rooms: [{ name: 'Kitchen', level: 1 }, { name: 'Bedroom', level: 2 }] }, 'house_1'), { building } = plan([`Kitchen, ${HOUSE}`, `Bedroom, ${HOUSE}`]);
  assert.equal(levelsOf(old).length, 2);
  for (const saved of [{ ...old, edited: false }, { ...old, edited: undefined, revision: 1, description: STARTED }]) assert.deepEqual(levelsOf(refreshSaved(saved, building)), [1]);
  const change = structuredClone(old); change.rooms.find(room => room.name === 'Kitchen').width -= 1;
  const edited = markOwn({ ...old, edited: false }, change);
  assert.equal(levelsOf(refreshSaved(edited, building)).length, 2, 'yours stays as you left it');
  assert.deepEqual(guessedFloors(edited, building), [2]);
  assert.deepEqual(levelsOf(redrawBuilding(edited, building.rooms)), [1]);
  const mine = structuredClone(old); mine.rooms.find(room => room.unexplored && levelOf(room) === 2).name = 'Sewing room';
  assert.deepEqual(guessedFloors(markOwn({ ...old, edited: false }, mine), building), [], 'a floor you named a room on is yours');
});
