// Pins: only what the player could use in the scene at hand, told anew by the replies, stands on
// the plan with its name above the needle. Lamps, plants and books never do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isUseful, normalizeRooms, parseRoomReply, roomsPrompt } from '../extension/ui/rooms-model.js';
import { trackRooms } from '../extension/ui/rooms-track.js';
import { placePeople } from '../extension/ui/building-people.js';
import { pinsOf } from '../extension/ui/building-pins.js';
import { renderBuildingDiagram } from '../extension/ui/building-diagram.js';

const STUDY = `Room: Study, Alder House
Size: 7 x 6 m
Door: near wall, left | the hallway
Item: Writing desk | center, facing the door | 2 x 1 m
Item: Fireplace | right wall, middle
Item: Ceremonial sword | above the fireplace
Item: Sealed letter | on the desk
Item: Oil lamp | on the desk`;
const at = index => ({ index, value: 'Study, Alder House' });
function told(...bodies) {
  const updates = bodies.map((body, index) => ({ index, rooms: parseRoomReply(`<!--\n<Room_Update>\n${body}\n</Room_Update>\n-->`).rooms }));
  const story = trackRooms({}, { tracking: true, requested: true, location: 'Study, Alder House', latest: bodies.length - 1, history: bodies.map((_, index) => at(index)), cast: [], away: [], user: 'Ari' }, updates);
  const room = story.place.room, plan = story.plan(story.place.building), roomId = plan.roomOf(room);
  return { record: room.record, location: plan.location, roomId, pins: pinsOf(plan.location, roomId, room.record) };
}
const names = result => result.pins.map(pin => pin.name).sort();

test('useful things get a pin on the thing itself; decoration never does', () => {
  const first = told(`${STUDY}\nUseful: Sealed letter | on the desk\nUseful: Ceremonial sword | above the fireplace\nUseful: Oil lamp | on the desk\nUseful: potted fern\nUseful: a pile of old books`);
  assert.deepEqual(names(first), ['Ceremonial sword', 'Sealed letter']);
  const letter = first.location.furniture.find(item => item.key === 'sealed letter'), pin = first.pins.find(item => item.name === 'Sealed letter');
  assert.ok(Math.abs(letter.x + letter.width / 2 - pin.x) < .01 && Math.abs(letter.y + letter.height / 2 - pin.y) < .01);
  assert.equal(first.location.furniture.find(item => item.key === 'ceremonial sword').type, 'arms');
  for (const name of ['Brass key', 'Loaded pistol', 'Letter from Roswaal', "Rem's diary", 'Potion', 'Iron strongbox', 'Dagger', 'Map of the sewers', 'Black grimoire']) assert.equal(isUseful({ name }), true, name);
  for (const name of ['Lamp', 'Potted plant', 'Books', 'Stack of books', 'Vase of roses', 'Leather sofa', 'Persian rug', 'Candles', 'Bookshelf', 'Old paintings', 'Dining table']) assert.equal(isUseful({ name }), false, name);
});

test('marks are told anew as a whole, and leave with the thing', () => {
  const start = `${STUDY}\nUseful: Sealed letter | on the desk`;
  assert.deepEqual(names(told(start, 'Room: Study, Alder House\nState: quiet')), ['Sealed letter']);
  const next = told(start, 'Room: Study, Alder House\nUseful: Brass key | on the desk, beside the letter\nUseful: the sword');
  assert.deepEqual(names(next), ['Brass key', 'Ceremonial sword']);
  assert.ok(next.location.furniture.some(item => item.key === 'brass key' && item.type === 'key'));
  assert.deepEqual(names(told(start, 'Room: Study, Alder House\nUseful: nothing')), []);
  assert.deepEqual(names(told(start, 'Room: Study, Alder House\nGone: Sealed letter | Ari put it in a pocket')), []);
  assert.equal(told(`${STUDY}\n${['Key', 'Knife', 'Map', 'Potion', 'Coin purse', 'Rope'].map(name => `Useful: ${name} | on the desk`).join('\n')}`).pins.length, 4);
  // Kept with the room for the next chat.
  assert.deepEqual(normalizeRooms([told(start).record])[0].items.filter(item => item.use).map(item => item.name), ['Sealed letter']);
});

test('the AI reads which marks stand, and lists them in a line of their own', () => {
  const prompt = roomsPrompt({ here: told(`${STUDY}\nUseful: Sealed letter | on the desk`).record, where: 'Study' });
  assert.match(prompt, /^Useful now: Sealed letter$/m);
  assert.match(prompt, /^Useful: thing \| where it lies$/m);
  assert.match(prompt, /never furniture or decoration/);
});

test('names stand above their needles, clear of one another and of people', () => {
  const { location, roomId, pins } = told(`${STUDY}\nUseful: Sealed letter | on the desk\nUseful: Brass key | on the desk\nUseful: Loaded pistol | on the desk\nUseful: Ceremonial sword | above the fireplace`);
  assert.equal(pins.length, 4);
  const { scene } = placePeople(location, roomId, [{ name: 'Rem', position: 'beside the desk' }], () => '', { name: 'Ari', position: 'by the door' });
  for (const focus of [roomId, '']) {
    const svg = renderBuildingDiagram(location, scene, { selectedRoomId: roomId, focus, pins });
    const marks = [...svg.matchAll(/<g class="bd-pin".*?<circle cx="([\d.-]+)" cy="([\d.-]+)".*?<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)"/g)].map(match => match.slice(1).map(Number));
    assert.equal(marks.length, 4);
    for (const [headX, headY, x, y, width, height] of marks) assert.ok(y + height < headY && headX >= x && headX <= x + width);
    for (const [i, a] of marks.entries()) for (const b of marks.slice(i + 1)) assert.ok(a[2] + a[4] <= b[2] + .02 || b[2] + b[4] <= a[2] + .02 || a[3] + a[5] <= b[3] + .02 || b[3] + b[5] <= a[3] + .02, `names overlap: ${a} / ${b}`);
    assert.match(svg, /Useful now<\/span>/);
  }
  assert.doesNotMatch(renderBuildingDiagram(location, scene, { focus: roomId }), /bd-pin|Useful now/);
});
