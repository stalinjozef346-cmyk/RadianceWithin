// The Building Layout's rooms from the replies to the plan: what the story says of a room, how it
// changes as the story goes on, what the next reply is told, and what a saved plan keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshState, normalizeState } from '../extension/ui/workspace-state.js';
import { attachRooms, createRoomsReader } from '../extension/native-rooms.js';
import { createCardReader, createWorldReader } from '../extension/native-world.js';
import { worldPlaces } from '../extension/ui/world-panels.js';
import { trackRooms } from '../extension/ui/rooms-track.js';
import { markOwn, STARTED } from '../extension/ui/building-keep.js';
import { insideShape } from '../extension/ui/building-shapes.js';
import { takeInRooms } from '../extension/ui/building-layout.js';
import { farWall } from '../extension/ui/building-rooms.js';
import { renderBuildingDiagram } from '../extension/ui/building-diagram.js';
import { placePeople } from '../extension/ui/building-people.js';

let clock = Date.parse('2026-03-01T09:00:00Z');
const when = () => new Date(clock += 60000).toISOString();
const user = mes => ({ is_user: true, name: 'Ari', mes, send_date: when(), extra: {} });
const ai = (place, room = '', people = '') => ({ is_user: false, name: 'Mira', swipe_id: 0, send_date: when(), extra: {}, mes: `She walks on.\n\n<!--\n<World_State>\nLoc: ${place}\n${people}\n</World_State>\n${room ? `<Room_Update>\n${room}\n</Room_Update>\n` : ''}-->` });
function story(chat, { values = {}, type = 'normal' } = {}) {
  const state = freshState();
  Object.assign(state.values, { 'blockStack.order': [...new Set([...state.values['blockStack.order'], 'world'])] }, values);
  const read = createRoomsReader()(chat);
  state.nativeMode = true;
  state.host = { rooms: { replies: read }, worldState: { replies: createWorldReader()(chat), latest: chat.length, user: 'Ari', aliases: ['Ari'], card: createCardReader()(chat, state.values['world.card']) } };
  const track = trackRooms(state.values, worldPlaces({ nativeMode: true, values: state.values, host: state.host }), read), { place } = track, room = place.room;
  return { state, track, room, record: room?.record, names: () => (room?.record?.items ?? []).map(item => item.name + (item.count > 1 ? ` x${item.count}` : '')).sort(), drawn: () => { const plan = track.plan(place.building), at = plan.location.rooms.find(item => item.id === plan.roomOf(room)); return { plan, room: at, furniture: plan.location.furniture.filter(item => item.roomId === at.id) }; },
    async prompt() {
      const slots = {}, handlers = {}, names = ['GENERATION_STARTED', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'CHAT_COMPLETION_SETTINGS_READY'];
      const ctx = { chat, name1: 'Ari', name2: 'Mira', characterId: 0, characters: [{ avatar: 'mira.png', name: 'Mira' }], mainApi: 'openai', chatCompletionSettings: {}, eventTypes: Object.fromEntries(names.map(name => [name, name])),
        eventSource: { on(name, fn) { (handlers[name] ??= []).push(fn); }, makeFirst(name, fn) { (handlers[name] ??= []).unshift(fn); }, removeListener() {} }, setExtensionPrompt(name, value) { slots[name] = value; } };
      const rooms = attachRooms({ getContext: () => ctx, currentScope: () => 'chat-1', storage: { getItem: () => JSON.stringify({ values: state.values }), setItem() {} }, isReleaseSelected: async () => true });
      for (const fn of handlers.GENERATION_STARTED ?? []) await fn(type, {}, false);
      const said = slots['radiance-within:rooms'] ?? '';
      rooms.dispose();
      return said;
    } };
}
const STUDY = `Room: Study, Cedar Manor
Size: 5 x 4 m
Shape: L-shaped (far right corner cut away)
Floor: dark walnut boards
Door: near wall, left | the hallway
Window: left wall, middle | arched
Story: Where the old lord hid his letters.
State: Dust sheets on half of it.
Item: Writing desk | far wall, left | 1.6 x 0.8 m
Item: Desk lamp | on the desk
Item: Desk chair | at the desk
Item: Two armchairs | in front of the fireplace
Item: Marble fireplace | right wall, near end
Item: Muddy boots | near left corner | brought by Tomas
Item: Globe | center`;
const IN_STUDY = 'Vale, Cedar Manor, Study', WITH = 'Tomas.Position: By the fireplace', ALONE = 'Tomas.Position: In the kitchen';

test('a room is drawn as the reply describes it', () => {
  const s = story([user('In.'), ai(IN_STUDY, STUDY, WITH)]), { room, furniture, plan } = s.drawn(), of = name => furniture.filter(item => item.name === name);
  assert.deepEqual([room.width, room.height].sort((a, b) => b - a), [10, 8], '5 x 4 m is 10 x 8 half meters');
  assert.equal(room.shape.kind, 'l');
  assert.equal(room.floor, 'wood');
  assert.equal(of('Armchair').length, 2);
  assert.ok(of('Marble fireplace').length && of('Muddy boots').length);
  const [desk] = of('Writing desk'), [lamp] = of('Desk lamp');
  assert.ok(lamp.x >= desk.x && lamp.y >= desk.y && lamp.x + lamp.width <= desk.x + desk.width + .01 && lamp.y + lamp.height <= desk.y + desk.height + .01, 'the lamp is on the desk');
  for (const item of furniture) for (const [x, y] of [[item.x, item.y], [item.x + item.width, item.y + item.height]]) assert.ok(insideShape(room, x, y, -.05), `${item.name} is inside the room`);
  assert.ok(plan.location.openings.some(item => item.roomId === room.id && item.type === 'door' && item.note === 'the hallway'));
  assert.match(s.record.story, /hid his letters/);
});

// Where a thing is, seen from the main door: 0 to 1 from the left wall and from the far one.
function seen({ room, furniture, plan }) {
  const far = farWall(plan.location, room), of = name => furniture.filter(item => item.name === name);
  const at = item => { const x = (item.x + (item.width ?? 0) / 2) / room.width, y = (item.y + (item.height ?? 0) / 2) / room.height; return far === 'north' ? [x, y] : far === 'south' ? [1 - x, 1 - y] : far === 'east' ? [y, 1 - x] : [1 - y, x]; };
  return { of, at, on: (small, big) => small.x >= big.x - .01 && small.y >= big.y - .01 && small.x + small.width <= big.x + big.width + .01 && small.y + small.height <= big.y + big.height + .01 };
}
const LIBRARY = `Room: Library, Cedar Manor
Size: 8 x 7 m
Door: near wall, middle | Gallery
Window: far wall, left | tall panes
Window: far wall, right | tall panes
Item: Writing desk | far end, middle | 2.4 x 1.1 m
Item: Desk chair | behind the writing desk | 0.8 x 0.8 m
Item: Tall bookshelves | left wall | 0.5 x 5.8 m
Item: Near green sofa | near end, left of center | 2.6 x 0.9 m | faces the far sofa
Item: Far green sofa | middle, left of center | 2.6 x 0.9 m | faces the near sofa
Item: Low tea table | between sofas | 1.8 x 0.8 m
Item: Wing armchair | right end of low table | 0.9 x 0.9 m
Item: Wool rug | beneath seating group | 4.5 x 3.6 m
Item: Coat stand | far wall, beside the left window`;
const GALLEY = `Room: Kitchen, Cedar Manor
Size: 9 x 7 m
Door: near wall, middle | Gallery
Window: far wall, middle
Item: Oak worktable | middle of room | 3.6 x 1.3 m
Item: Wooden stools | left side of worktable | 1.8 x 0.5 m | Three low stools
Item: Cooking range | right wall, middle | 2.4 x 1 m
Item: Copper pan rack | right wall, above range | 2.5 x 0.25 m
Item: Kitchen counter | far wall, left | 2.5 x 0.7 m
Item: Bread basket | kitchen counter | 0.5 x 0.4 m
Item: Paring knife | worktable, left edge | 0.2 x 0.04 m | Beside the peeled carrots`;
const GUEST = `Room: Guest Room, Cedar Manor
Size: 4 x 5 m
Door: near wall, left | Gallery
Window: far wall, middle
Item: Single bed | left wall, far end | 1.1 x 2.1 m
Item: Round bedside table | far wall, left of window beside headboard | 0.45 x 0.45 m
Item: Brass candlestick | on bedside table`;

test('longer ways to say where a thing stands put it there', () => {
  const library = story([user('In.'), ai('Vale, Cedar Manor, Library', LIBRARY)]).drawn(), { of, at } = seen(library), one = name => { assert.equal(of(name).length, 1, name); return at(of(name)[0]); };
  const desk = one('Writing desk'), chair = one('Desk chair'), shelf = one('Tall bookshelves'), near = one('Near green sofa'), far = one('Far green sofa'), table = one('Low tea table'), wing = one('Wing armchair'), rug = one('Wool rug'), stand = one('Coat stand');
  assert.ok(desk[1] < .35 && chair[1] < desk[1], 'the desk is at the far end, its chair behind it');
  assert.ok(shelf[0] < .1, 'the shelves are along the left wall');
  assert.ok(near[0] < .5 && far[0] < .5 && near[1] > far[1], 'both sofas left of the center');
  assert.ok(table[1] > far[1] && table[1] < near[1], 'the table is between them');
  assert.ok(wing[0] > table[0], 'the armchair is at its right end');
  assert.ok(rug[0] < .55 && rug[1] > .4, 'the rug is under the seats');
  // Another room lies behind a part of that wall: both windows are in the part that looks outside.
  const panes = library.plan.location.openings.filter(item => item.roomId === library.room.id && item.type === 'window').map(item => at({ x: item.offset, width: item.width, y: 0 })[0]).sort((a, b) => a - b);
  assert.ok(panes.length === 2 && Math.abs(stand[0] - panes[0]) < Math.abs(stand[0] - panes[1]) && Math.abs(stand[0] - panes[0]) < .2 && stand[1] < .2, 'the stand is at the left window');
  const [a, b] = [of('Near green sofa')[0], of('Far green sofa')[0]];
  assert.equal(Math.abs(a.rotation - b.rotation), 180, 'the sofas face each other');
  const { room, plan } = library, placed = placePeople(plan.location, room.id, [{ name: 'Mira', position: 'Seated on the near green sofa beside Ari' }, { name: 'Tomas', position: 'Seated on the far green sofa, facing Ari' }], () => '', { name: 'Ari', position: 'Seated on the near green sofa', was: [] });
  const [ari, mira, tomas] = ['Ari', 'Mira', 'Tomas'].map(name => at(placed.scene.occupants.find(person => person.name === name || name === 'Ari' && person.kind === 'user')));
  assert.equal(placed.together.length, 1, 'only the two on one sofa are close together');
  assert.ok(Math.abs(ari[1] - mira[1]) < .02 && ari[1] > tomas[1], 'each on the sofa that was named');
});

test('things stand on or over what their line names, and a narrow bed lies along its wall', () => {
  const kitchen = story([user('In.'), ai('Vale, Cedar Manor, Kitchen', GALLEY)]).drawn(), { of, at, on } = seen(kitchen), [table] = of('Oak worktable'), [counter] = of('Kitchen counter');
  assert.equal(of('Wooden stool').length, 3, 'the note tells how many');
  assert.ok(on(of('Bread basket')[0], counter), 'the basket is on the counter');
  assert.ok(on(of('Paring knife')[0], table) && at(of('Paring knife')[0])[0] < at(table)[0], 'the knife is at the left edge');
  assert.ok(at(of('Copper pan rack')[0])[0] > .9 && of('Copper pan rack')[0].type === 'wallshelf', 'the pans hang on the right wall');
  const placed = placePeople(kitchen.plan.location, kitchen.room.id, [{ name: 'Mira', position: 'Seated on a stool at the worktable' }, { name: 'Tomas', position: 'Standing beside the worktable near Mira' }], () => '', { name: 'Ari', position: 'In the doorway', was: [] }), [mira, tomas] = ['Mira', 'Tomas'].map(name => placed.scene.occupants.find(person => person.name === name));
  assert.ok(Math.hypot(mira.x - tomas.x, mira.y - tomas.y) < 3, 'they are on one side of the table');
  const guest = story([user('In.'), ai('Vale, Cedar Manor, Guest Room', GUEST)]).drawn(), g = seen(guest), [bed] = g.of('Single bed'), [stand] = g.of('Round bedside table');
  assert.ok(g.at(bed)[0] < .25 && g.at(bed)[1] < .45, 'the bed is in the far left corner');
  assert.ok(g.at(stand)[0] > g.at(bed)[0] && g.at(stand)[1] < .2, 'the table is beside its head');
  assert.ok(g.on(g.of('Brass candlestick')[0], stand), 'the candle is on it');
});

test('a bag set on a desk is drawn on top of it', () => {
  const { plan, room, furniture } = story([user('In.'), ai('Vale, Cedar Manor, Library', LIBRARY), user('Down.'), ai('Vale, Cedar Manor, Library', 'Room: Library, Cedar Manor\nItem: Travel bag | on the writing desk | 0.5 x 0.3 m | left by Ari')]).drawn(), [desk, bag] = ['Writing desk', 'Travel bag'].map(name => furniture.find(item => item.name === name));
  assert.ok(seen({ plan, room, furniture }).on(bag, desk));
  const svg = renderBuildingDiagram(plan.location, { mode: 'inside', locationId: plan.location.id, roomId: room.id, occupants: [] }, { focus: room.id }), at = item => svg.indexOf(`<title>${item.name}`);
  assert.ok(at(desk) > 0 && at(bag) > at(desk), 'the bag comes after the desk');
});

test('broken and spilled things lie on the floor by the piece they are told by', () => {
  const later = `Room: Library, Cedar Manor
Item: Tea set | on the low tea table | 0.5 x 0.4 m
Item: Broken teapot pieces | scattered across the rug beside the low tea table | 0.8 x 0.6 m
Item: Cups | three beneath the low tea table`;
  const { of, at, on } = seen(story([user('In.'), ai('Vale, Cedar Manor, Library', LIBRARY), user('Crash.'), ai('Vale, Cedar Manor, Library', later)]).drawn()), [table] = of('Low tea table'), [broken] = of('Broken teapot pieces'), [cups] = of('Cups');
  assert.equal(broken.type, 'debris');
  assert.ok(on(of('Tea set')[0], table), 'the set is on the table');
  for (const item of [broken, cups]) {
    const [x, y] = at(item), [u, v] = at(table);
    assert.ok(Math.hypot((x - u) * 16, (y - v) * 14) < 5, `${item.name} by the table`);
    for (const sofa of [of('Near green sofa')[0], of('Far green sofa')[0], of('Tall bookshelves')[0]]) assert.ok(item.x + item.width <= sofa.x + .01 || item.x >= sofa.x + sofa.width - .01 || item.y + item.height <= sofa.y + .01 || item.y >= sofa.y + sofa.height - .01, `${item.name} not on the ${sofa.name}`);
  }
});

test('things are moved, taken and left as the story goes on', () => {
  const chat = [user('In.'), ai(IN_STUDY, STUDY, WITH), user('Look.'), ai(IN_STUDY, 'Room: Study\nMoved: Desk chair | by the window\nGone: one of the armchairs | burned\nItem: Tea tray | on the desk | left by Rem\nState: Smoke in the air.', WITH)];
  let s = story(chat);
  assert.deepEqual(s.names(), ['Armchairs', 'Desk chair', 'Desk lamp', 'Globe', 'Marble fireplace', 'Muddy boots', 'Tea tray', 'Writing desk']);
  assert.equal(s.record.items.find(item => item.name === 'Desk chair').place, 'by the window');
  assert.equal(s.record.state, 'Smoke in the air.');
  // Nothing else moves for it.
  const before = story(chat.slice(0, 2)).drawn().furniture, after = s.drawn().furniture;
  for (const name of ['Writing desk', 'Marble fireplace', 'Globe', 'Desk lamp']) assert.deepEqual(['x', 'y'].map(key => after.find(item => item.name === name)[key]), ['x', 'y'].map(key => before.find(item => item.name === name)[key]), name);
  // Who leaves takes along what they brought, and nothing of what was left there.
  s = story([...chat, user('Go.'), ai('Vale, Cedar Manor, Kitchen'), user('Back.'), ai(IN_STUDY)]);
  assert.ok(!s.names().includes('Muddy boots') && s.names().includes('Tea tray'));
});

test('the next reply is told the room, and asked for a description only where there is none', async () => {
  const chat = [user('In.'), ai(IN_STUDY, STUDY, WITH), user('On.')];
  const told = await story(chat).prompt();
  assert.match(told, /<Current_Room>\nRoom: Study, Cedar Manor\nSize: 5 x 4 m, L-shaped/);
  assert.match(told, /Muddy boots \(near left corner, brought by Tomas\)/);
  assert.match(told, /in English/);
  assert.doesNotMatch(told, /has no record yet/);
  // The ground outside is asked for once per building, and only when its room is on record.
  assert.match(told, /Cedar Manor has no outside on record/);
  assert.ok(told.length < 4100, `${told.length} characters`);
  const outside = 'Room: Outside, Cedar Manor\nFloor: grass\nItem: Gravel drive | front, from the gate to the door\nItem: Iron gate | front, 22 m', usual = await story([user('In.'), ai(IN_STUDY, `${STUDY}\n${outside}`, WITH), user('On.')]).prompt();
  assert.doesNotMatch(usual, /no outside on record/);
  assert.ok(usual.length < 3400, `${usual.length} characters`);
  // Out in the garden the reply is told the ground, not a room.
  assert.match(await story([user('In.'), ai(IN_STUDY, `${STUDY}\n${outside}`, WITH), user('Out.'), ai('Vale, Cedar Manor, Garden'), user('On.')]).prompt(), /<Current_Room>\nRoom: Outside, Cedar Manor[\s\S]*Iron gate \(front, 22 m\)/);
  const unknown = await story([user('In.'), ai('Vale, Cedar Manor, Library'), user('On.')]).prompt();
  assert.match(unknown, /Library has no record yet/);
  assert.doesNotMatch(unknown, /no outside on record/);
  assert.match(unknown, /First go through all the story, the character card and the lore/);
  assert.doesNotMatch(unknown, /<Current_Room>/);
  // A swipe takes the last reply back, so its room is not known yet.
  assert.doesNotMatch(await story(chat.slice(0, 2), { type: 'swipe' }).prompt(), /<Current_Room>/);
  // A room the player speaks of is told as well.
  assert.match(await story([...chat.slice(0, 2), user('Go.'), ai('Vale, Cedar Manor, Kitchen'), user('What did I leave in the study?')]).prompt(), /<Known_Room>\nRoom: Study/);
  // Without the Building Layout, or the World State's location, nothing is asked for.
  assert.equal(await story(chat, { values: { 'layout.enabled': false } }).prompt(), '');
  assert.equal(await story(chat, { values: { 'world.off': ['location'] } }).prompt(), '');
});

test('a saved plan follows the story until it is edited, and then keeps the edits', () => {
  const chat = [user('In.'), ai(IN_STUDY, STUDY, WITH)], first = story(chat).drawn();
  const saved = { ...first.plan.location, id: 'manor', description: STARTED, edited: false, revision: 1 }, later = [...chat, user('Look.'), ai(IN_STUDY, 'Room: Study\nItem: Birdcage | near right corner\nGone: Globe', WITH)];
  let now = story(later, { values: { 'buildingLayout.locations': [saved] } }).drawn();
  assert.equal(now.plan.saved, true);
  assert.ok(now.furniture.some(item => item.name === 'Birdcage') && !now.furniture.some(item => item.name === 'Globe'));
  // Moved by hand, a thing stays where it was put; a new one of the player's own stays too, and so does what they took out.
  const next = structuredClone(saved), desk = next.furniture.find(item => item.name === 'Writing desk'), roomId = desk.roomId;
  next.furniture = next.furniture.filter(item => item.name !== 'Marble fireplace');
  Object.assign(next.furniture.find(item => item.name === 'Writing desk'), { x: 3, y: 5 });
  next.furniture.push({ id: 'mine', roomId, type: 'statue', name: 'My statue', x: 6.4, y: 6.6, width: .8, height: .8, rotation: 0 });
  const edited = { ...markOwn(saved, next), edited: true, revision: 2 };
  now = story(later, { values: { 'buildingLayout.locations': [edited] } }).drawn();
  const moved = now.furniture.find(item => item.name === 'Writing desk');
  assert.deepEqual([moved.x, moved.y], [3, 5]);
  assert.ok(now.furniture.some(item => item.name === 'My statue') && now.furniture.some(item => item.name === 'Birdcage'));
  assert.ok(!now.furniture.some(item => item.name === 'Marble fireplace') && !now.furniture.some(item => item.name === 'Globe'));
});

test('rooms go along into a new chat, and are not told twice there', () => {
  const chat = [user('In.'), ai(IN_STUDY, STUDY, WITH), user('Look.'), ai(IN_STUDY, 'Room: Study\nGone: one of the armchairs', WITH), user('On.'), ai('Vale, Cedar Manor, Kitchen')];
  const { state } = story(chat);
  takeInRooms(state);
  const values = normalizeState({ ...state, host: undefined }, { nativeMode: true }).values;
  assert.equal(values['buildingLayout.rooms'][0].room, 'Study');
  const next = story(chat.slice(2), { values: Object.fromEntries(['buildingLayout.rooms', 'buildingLayout.absorbed'].map(key => [key, values[key]])) });
  const study = next.track.place.building.rooms.find(room => room.name === 'Study').record;
  assert.deepEqual(study.size, [5, 4]);
  assert.equal(study.items.filter(item => item.name === 'Armchairs').length, 1);
  assert.equal(study.items.find(item => item.name === 'Armchairs').count, undefined, 'one armchair went, not two');
});
