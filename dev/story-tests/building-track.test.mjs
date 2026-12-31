import test from 'node:test';
import assert from 'node:assert/strict';
import { freshChatState } from '../extension/ui/workspace-state.js';
import { buildingDefaults } from '../extension/ui/building-model.js';
import { readPlace, trackPlaces, sketchBuilding, addRoomTo } from '../extension/ui/building-track.js';
import { placePeople } from '../extension/ui/building-people.js';
import { renderBuildingDiagram } from '../extension/ui/building-diagram.js';
import { handleBuildingAction, handleBuildingPanel, invalidateBuildingTransientState, renderBuildingLayout, renderBuildingPanel } from '../extension/ui/building-layout.js';
import { renderWorldCard } from '../extension/host-world-card.js';

const pick = ({ status, building, room, near }) => ({ status, building, room, near });
const text = html => html.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ');
const unescape = value => value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function chat(lines = [], extra = {}) {
  invalidateBuildingTransientState();
  const values = freshChatState().values;
  const state = { nativeMode: true, values, host: { worldState: { replies: [], latest: 0, user: 'Subaru' } } };
  let index = 0;
  const say = (location, ops = []) => {
    index += 2;
    state.host.worldState.replies.push({ key: 'w' + index.toString(16).padStart(16, '0'), index, part: 'world', ops: [...(location ? [{ op: 'scene', field: 'location', value: location }] : []), ...ops] });
    state.host.worldState.latest = index + 1;
  };
  for (const line of lines) say(line, extra[line] || []);
  let writes = 0;
  const toasts = [];
  const api = { state, changed() { writes++; }, render() {}, toast(message) { toasts.push(message); }, closeModal() {} };
  const button = (html, action) => {
    const tag = new RegExp(`<button[^>]*data-action="layout:${action}"[^>]*>`).exec(html)?.[0];
    assert.ok(tag, `no ${action} button`);
    const dataset = {};
    for (const [, name, value] of tag.matchAll(/data-([a-z-]+)="([^"]*)"/g)) if (name !== 'action') dataset[name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = unescape(value);
    return { dataset, closest: () => null };
  };
  return { state, api, say, button, toasts, get writes() { return writes; } };
}

test('every common shape of a location line gives its building and room', () => {
  const cases = {
    'Lugunica, Mathers Domain, Roswaal Mansion, Guest Room': ['inside', 'Roswaal Mansion', 'Guest Room'],
    'Guest Room, Roswaal Mansion, Lugunica': ['inside', 'Roswaal Mansion', 'Guest Room'],
    'Roswaal Mansion — Guest Room': ['inside', 'Roswaal Mansion', 'Guest Room'],
    'Roswaal Mansion / Guest Room': ['inside', 'Roswaal Mansion', 'Guest Room'],
    'Loc: Roswaal Mansion > Dining Room.': ['inside', 'Roswaal Mansion', 'Dining Room'],
    'Roswaal Mansion → Kitchen': ['inside', 'Roswaal Mansion', 'Kitchen'],
    'the guest room of Roswaal Mansion': ['inside', 'Roswaal Mansion', 'Guest room'],
    "Roswaal Mansion's guest room": ['inside', 'Roswaal Mansion', 'Guest room'],
    'Roswaal Mansion Guest Room': ['inside', 'Roswaal Mansion', 'Guest Room'],
    'Guest Room on the second floor of Roswaal Mansion': ['inside', 'Roswaal Mansion', 'Guest Room'],
    "Roswaal Mansion, East Wing, Guest Room (Subaru's quarters)": ['inside', 'Roswaal Mansion', 'Guest Room'],
    'Guest Room (Roswaal Mansion)': ['inside', 'Roswaal Mansion', 'Guest Room'],
    'Roswaal Mansion, Entrance Hall': ['inside', 'Roswaal Mansion', 'Entrance Hall'],
    "Roswaal Mansion, Beatrice's Forbidden Library": ['inside', 'Roswaal Mansion', "Beatrice's Forbidden Library"],
    'Hall of Mirrors, Lugunica Royal Palace': ['inside', 'Lugunica Royal Palace', 'Hall of Mirrors'],
    "Crusch's Estate, Study": ['inside', "Crusch's Estate", 'Study'],
    'Room 12, Alder Inn': ['inside', 'Alder Inn', 'Room 12'],
    'You are in the kitchen of Willow House.': ['inside', 'Willow House', 'Kitchen'],
    'Inside Cedar Manor, in the study': ['inside', 'Cedar Manor', 'Study'],
    'Roswaal Mansion, basement, wine cellar': ['inside', 'Roswaal Mansion', 'Wine cellar'],
    'Wine Cellar, Basement, Roswaal Mansion': ['inside', 'Roswaal Mansion', 'Wine Cellar'],
    'Roswaal Mansion, basement': ['inside', 'Roswaal Mansion', 'Basement'],
    'Roswaal Mansion': ['inside', 'Roswaal Mansion', ''],
    'Lugunica, Royal Library': ['inside', 'Royal Library', ''],
  };
  for (const [line, [status, building, room]] of Object.entries(cases)) assert.deepEqual(pick(readPlace(line)), { status, building, room, near: '' }, line);
  assert.deepEqual(pick(readPlace('Roswaal Mansion, Front Garden')), { status: 'outside', building: '', room: '', near: 'Roswaal Mansion' });
  assert.deepEqual(pick(readPlace('Outside Roswaal Mansion')), { status: 'outside', building: '', room: '', near: 'Roswaal Mansion' });
  assert.equal(readPlace('Lugunica, Capital, Market Square').status, 'outside');
  assert.equal(readPlace('Kitchen').status, 'room');
  assert.equal(readPlace('Somewhere unknown').status, 'elsewhere');
  assert.equal(readPlace('').status, 'none');
  // A saved building is found by its name, or every word of a longer one.
  const saved = [{ id: 'rm', name: 'Roswaal L. Mathers Mansion', rooms: [{ id: 'g', name: 'Guest Room' }] }];
  assert.equal(readPlace('Roswaal Mathers Mansion, Guest room', saved).savedBuilding.id, 'rm');
  assert.equal(readPlace('Mathers estate grounds, Arlam', saved).status, 'outside');
});

test('a building whose name does not say what it is, and one in a town, are read as buildings', () => {
  const cases = {
    'Copper Lantern common room, Royal Capital, Lugunica': ['inside', 'Copper Lantern', 'Common room'],
    'Copper Lantern second-floor guest room, Royal Capital, Lugunica': ['inside', 'Copper Lantern', 'Guest room'],
    'Copper Lantern Second Floor Guest Room': ['inside', 'Copper Lantern', 'Guest Room'],
    'Copper Lantern second floor, Royal Capital': ['inside', 'Copper Lantern', ''],
    'Common room, The Copper Lantern, Bree': ['inside', 'Copper Lantern', 'Common room'],
    'Roswaal Mansion second-floor guest room': ['inside', 'Roswaal Mansion', 'Guest room'],
    'Roswaal Mansion second floor, Arlam Village': ['inside', 'Roswaal Mansion', ''],
    'Copper Lantern inn, Royal Capital, Lugunica': ['inside', 'Copper Lantern inn', ''],
    'Kitchen, ground floor, Red Lion inn, Old Town': ['inside', 'Red Lion inn', 'Kitchen'],
    'Arlam Village, Roswaal Mansion': ['inside', 'Roswaal Mansion', ''],
    'Red Lion inn, Market Street, Bree': ['inside', 'Red Lion inn', ''],
    'Old Mill, forest': ['inside', 'Old Mill', ''],
  };
  for (const [line, [status, building, room]] of Object.entries(cases)) assert.deepEqual(pick(readPlace(line)), { status, building, room, near: '' }, line);
  // The grounds and the street beside a building are outside it, and other names are no buildings.
  for (const line of ['Red Lion inn, courtyard', 'Village square, Red Lion inn', 'Garden, Red Lion inn']) assert.deepEqual(pick(readPlace(line)), { status: 'outside', building: '', room: '', near: 'Red Lion inn' }, line);
  for (const line of ['Royal Capital guest room', 'East Wing guest room', 'Crimson Throne Room', 'Second Floor guest room']) assert.equal(readPlace(line).status, 'room', line);
  assert.equal(readPlace('Black Forest edge').status, 'elsewhere');
  const parts = {
    'Bedchamber, east tower, Royal Castle': ['Royal Castle', 'Bedchamber'], 'Stables, Roswaal Mansion': ['Roswaal Mansion', 'Stables'], "Study, Wizard's Tower, Royal Castle": ["Wizard's Tower", 'Study'],
    "Captain's cabin, The Black Pearl": ['Black Pearl', "Captain's cabin"], 'Crew quarters, lower deck, The Black Pearl': ['Black Pearl', 'Crew quarters'], 'The Bannered Mare, Whiterun, common room': ['Bannered Mare', 'Common room'],
    'Cafeteria, Westbrook High School': ['Westbrook High School', 'Cafeteria'], 'Class 2-B, Cedar Falls High School, Cedar Falls': ['Cedar Falls High School', 'Class 2-B'], 'Town Hall, Royal Capital': ['Town Hall', ''],
  };
  for (const [line, [building, room]] of Object.entries(parts)) assert.deepEqual(pick(readPlace(line)), { status: 'inside', building, room, near: '' }, line);
  assert.deepEqual(pick(readPlace('Student Council room, third floor, Westbrook High School')), { status: 'inside', building: 'Westbrook High School', room: 'Student Council room', near: '' });
  for (const line of ['Football Field, Westbrook High School', 'Grand Hotel, beach', 'Forbidden Forest, Hogwarts Castle']) assert.equal(readPlace(line).status, 'outside', line);
  assert.deepEqual(pick(readPlace("Throne room, Red Keep, King's Landing")), { status: 'inside', building: 'Red Keep', room: 'Throne room', near: '' });
  // The name alone is found again once a line told more about it, and the common room makes it an inn.
  const at = (index, value) => ({ index, value }), track = (...lines) => trackPlaces({ history: lines.map((value, index) => at(index, value)) });
  const { place, buildings } = track('Copper Lantern common room, Royal Capital, Lugunica', 'Copper Lantern second-floor guest room, Royal Capital, Lugunica', 'Kitchen, ground floor, Copper Lantern inn, Royal Capital', 'Cellar, Copper Lantern, Royal Capital', 'Courtyard, Copper Lantern');
  assert.deepEqual(buildings.map(item => [item.name, item.rooms.map(room => `${room.name} ${room.level}`)]), [['Copper Lantern', ['Common room 1', 'Guest room 2', 'Kitchen 1', 'Cellar -1']]]);
  assert.equal(place.status, 'outside');
  assert.ok(sketchBuilding({ name: 'Copper Lantern', rooms: buildings[0].rooms }).rooms.length > 10, 'an inn, not one floor with four rooms');
});

test('the story’s rooms are tracked per building, in the order visited, and a bare room stays in the same building', () => {
  const history = ['Lugunica, Mathers Domain, Roswaal Mansion, Guest Room', 'Roswaal Mansion, Dining Room', 'Kitchen', 'the guest room of Roswaal Mansion', "Roswaal Mansion, Subaru's guest room", 'Arlam Village, Lugunica', 'Kitchen', 'Alder Inn / Taproom']
    .map((value, i) => ({ index: i * 2 + 1, value }));
  const { place, buildings } = trackPlaces({ history });
  assert.deepEqual(buildings.map(item => [item.name, item.rooms.map(room => `${room.name}:${room.visits}`)]), [
    ['Roswaal Mansion', ['Guest Room:3', 'Dining Room:1', 'Kitchen:1']],
    ['Alder Inn', ['Taproom:1']],
  ]);
  assert.equal(place.status, 'inside');
  assert.equal(place.room.name, 'Taproom');
  // After the village, "Kitchen" had no building to belong to.
  const away = trackPlaces({ history: history.slice(0, 7) });
  assert.equal(away.place.status, 'room');
  // "Kitchen" right after the mansion was inferred to be in it.
  const inferred = trackPlaces({ history: history.slice(0, 3) });
  assert.equal(inferred.place.building.name, 'Roswaal Mansion');
  assert.equal(inferred.place.inferred, true);
  // A hall or library on its own is the building; after a building's room, a room in it.
  assert.equal(trackPlaces({ history: [{ index: 1, value: 'Town Hall' }] }).place.building.name, 'Town Hall');
  assert.equal(trackPlaces({ history: [{ index: 1, value: 'Roswaal Mansion, Guest Room' }, { index: 3, value: 'Grand Hall' }] }).place.room.name, 'Grand Hall');
  // The location shown now counts even when the author set it.
  const now = trackPlaces({ history: history.slice(0, 1), location: 'Roswaal Mansion, Library', latest: 9 });
  assert.equal(now.place.room.name, 'Library');
  assert.equal(now.place.index, 9);
});

const named = plan => plan.rooms.filter(room => room.kind !== 'hall' && !room.unexplored).map(room => room.name);

test('your chat: the Building Layout shows the guest room the World State names, with everyone present, and writes nothing', () => {
  const f = chat(['Lugunica, Mathers Domain, Roswaal Mansion, Guest Room'], {
    'Lugunica, Mathers Domain, Roswaal Mansion, Guest Room': [{ op: 'set', who: 'Rem', field: 'position', value: 'by the bed' }, { op: 'set', who: 'Ram', field: 'position', value: 'at the door' }],
  });
  const before = JSON.stringify(f.state.values);
  const html = renderBuildingLayout(f.state), shown = text(html);
  assert.match(shown, /Where the story is now Guest Room · Roswaal Mansion/);
  assert.match(shown, /Sketch from the story Guest Room · You are here/);
  assert.match(shown, /Rem by the bed/);
  assert.match(shown, /Ram at the door/);
  assert.match(html, /bd-room-control is-current[^>]*aria-label="Guest Room\. Your current room\. 3 people/);
  assert.equal((html.match(/class="bd-person /g) || []).length, 3);
  assert.doesNotMatch(shown, /No current source-checked room|Local scene preview/);
  assert.equal(JSON.stringify(f.state.values), before);
  assert.equal(f.writes, 0);
});

test('the page moves with the story, and a sketch you save becomes the plan rooms are added to', async () => {
  const f = chat(['Roswaal Mansion, Guest Room', 'Roswaal Mansion, Dining Room']);
  let html = renderBuildingLayout(f.state);
  assert.match(text(html), /Dining Room · You are here/);
  assert.match(text(html), /2 in Roswaal Mansion/);
  await handleBuildingAction('layout:track-save', f.button(html, 'track-save'), f.api);
  const [saved] = f.state.values['buildingLayout.locations'];
  assert.deepEqual(named(saved).sort(), ['Dining Room', 'Guest Room']);
  assert.ok(saved.rooms.some(room => room.kind === 'hall') && saved.furniture.length > 10);
  assert.equal(f.writes, 1);
  html = renderBuildingLayout(f.state);
  assert.match(text(html), /Your saved floor plan Dining Room · You are here/);
  assert.match(html, /data-action="layout:track-edit"/);
  // Until you change it, the saved plan follows the story by itself.
  f.say('Roswaal Mansion, Study');
  assert.match(text(renderBuildingLayout(f.state)), /Your saved floor plan Study · You are here/);
  assert.deepEqual(named(f.state.values['buildingLayout.locations'][0]).sort(), ['Dining Room', 'Guest Room'], 'looking at it saves nothing');
  f.state.host.worldState.replies.pop();
  html = renderBuildingLayout(f.state);
  f.state.values['buildingLayout.locations'][0].edited = true;
  // A new room a plan you changed doesn't have yet.
  f.say('Roswaal Mansion, Kitchen');
  const old = f.button(html, 'track-edit');
  html = renderBuildingLayout(f.state);
  assert.match(text(html), /Kitchen is where the story is, but it isn’t on your saved plan/);
  // A button drawn before the story moved does nothing.
  await handleBuildingAction('layout:track-edit', old, f.api);
  assert.match(f.toasts.at(-1), /The story moved on/);
  assert.equal(f.writes, 1);
  await handleBuildingAction('layout:track-add-room', f.button(html, 'track-add-room'), f.api);
  const plan = f.state.values['buildingLayout.locations'][0];
  assert.deepEqual(named(plan).sort(), ['Dining Room', 'Guest Room', 'Kitchen']);
  assert.equal(plan.revision, 2);
  assert.equal(f.writes, 2);
  assert.match(text(renderBuildingLayout(f.state)), /Kitchen · You are here/);
  // Editing opens the saved editor on the story's room; Back returns.
  html = renderBuildingLayout(f.state);
  await handleBuildingAction('layout:track-edit', f.button(html, 'track-edit'), f.api);
  html = renderBuildingLayout(f.state);
  assert.match(text(html), /Saved layout editor/);
  assert.match(text(html), /Done editing/);
  assert.equal(f.state.values['buildingLayout.scene'].roomId, plan.rooms.find(room => room.name === 'Kitchen').id);
  await handleBuildingAction('layout:close-saved-editor', { dataset: {} }, f.api);
  assert.match(text(renderBuildingLayout(f.state)), /Where the story is now Kitchen · Roswaal Mansion/);
});

test('outdoors, elsewhere and untracked chats say why there is no plan; other buildings stay one click away', async () => {
  const f = chat([]);
  assert.match(text(renderBuildingLayout(f.state)), /No location yet/);
  f.say('Roswaal Mansion, Guest Room');
  f.say('Arlam Village, Lugunica');
  let html = renderBuildingLayout(f.state);
  assert.match(text(html), /Outdoors .* no floor plan to show/);
  assert.match(text(html), /Other buildings in this story 1 Roswaal Mansion 1 room/);
  await handleBuildingAction('layout:track-view', f.button(html, 'track-view'), f.api);
  html = renderBuildingLayout(f.state);
  assert.match(text(html), /Building in this story Roswaal Mansion The story is not here now/);
  assert.doesNotMatch(html, /is-current/);
  await handleBuildingAction('layout:track-back', f.button(html, 'track-back'), f.api);
  assert.match(text(renderBuildingLayout(f.state)), /Where the story is now Outdoors/);
  f.say('Somewhere in the Elior Forest');
  assert.match(text(renderBuildingLayout(f.state)), /Outdoors/);
  f.state.values['world.off'] = ['location'];
  assert.match(text(renderBuildingLayout(f.state)), /Location is switched off/);
  f.state.values['world.off'] = [];
  f.state.values['blockStack.order'] = ['inventory'];
  assert.match(text(renderBuildingLayout(f.state)), /World State is off, so the Building Layout can’t see where the story is/);
  f.state.values['blockStack.order'] = ['world']; f.state.values['world.tracking'] = false;
  assert.match(text(renderBuildingLayout(f.state)), /World State is off[^]*Open World State/);
  assert.equal(f.writes, 0);
});

test('sketches, added rooms and crowded rooms stay valid saved geometry', () => {
  const rooms = Array.from({ length: 45 }, (_, i) => ({ key: `r${i}`, name: `Room ${i + 1}`, visits: 1 }));
  const sketch = sketchBuilding({ name: 'Grand Hotel', rooms });
  assert.equal(sketch.rooms.length, 40);
  assert.ok(sketch.width <= 100 && sketch.height <= 100);
  let plan = sketchBuilding({ name: 'Inn', rooms: rooms.slice(0, 1) });
  for (let i = 0; i < 4; i++) plan = addRoomTo(plan, `Extra ${i}`);
  assert.equal(named(plan).length, 5);
  assert.equal(new Set(plan.rooms.map(room => room.id)).size, plan.rooms.length);
  const crowd = Array.from({ length: 30 }, (_, i) => ({ name: `Guest ${i}` }));
  const { drawn, left } = placePeople(plan, plan.rooms[0].id, crowd);
  assert.equal(drawn.length + left.length, 31);
  assert.ok(drawn.length > 4);
  const diagram = renderBuildingDiagram(plan, { mode: 'inside', locationId: plan.id, roomId: '', occupants: [] }, { here: false });
  assert.match(diagram, /No room is current/);
  assert.doesNotMatch(diagram, /Your current room/);
});

test('floors come from the story, and the page switches between them until the story moves', async () => {
  const f = chat(['Roswaal Mansion, upper floor, guest room', 'Roswaal Mansion, ground floor, kitchen']);
  let html = renderBuildingLayout(f.state);
  const shown = () => /class="bl-floor is-shown"[^>]*data-level="(-?\d+)"/.exec(html)?.[1] ?? /data-level="(-?\d+)"[^>]*class="bl-floor is-shown"/.exec(html)?.[1];
  assert.equal(shown(), '1');
  assert.match(text(html), /2 of \d+ rooms explored/);
  assert.match(text(html), /Guest room 2nd floor/);
  const plan = html.match(/<svg class="bd-floorplan[\s\S]*<\/svg>/)[0];
  assert.match(plan, /Kitchen/); assert.doesNotMatch(plan, /Guest room/);
  const upstairs = [...html.matchAll(/<button[^>]*data-action="layout:floor"[^>]*>/g)].map(match => match[0]).find(tag => /data-level="2"/.test(tag));
  await handleBuildingAction('layout:floor', { dataset: { level: '2', locationId: /data-location-id="([^"]+)"/.exec(upstairs)[1] }, closest: () => null }, f.api);
  html = renderBuildingLayout(f.state);
  assert.equal(shown(), '2');
  // The story moves on: the plan goes with it.
  f.say('Roswaal Mansion, ground floor, dining room');
  html = renderBuildingLayout(f.state);
  assert.equal(shown(), '1');
  // Saving keeps the floors and the rooms still to explore.
  await handleBuildingAction('layout:track-save', f.button(html, 'track-save'), f.api);
  const [saved] = f.state.values['buildingLayout.locations'];
  assert.equal(saved.rooms.find(room => room.name === 'Guest room').level, 2);
  assert.ok(saved.rooms.some(room => room.unexplored));
  const count = saved.rooms.length;
  saved.edited = true;
  f.say('Roswaal Mansion, upper floor, study');
  html = renderBuildingLayout(f.state);
  await handleBuildingAction('layout:track-add-room', f.button(html, 'track-add-room'), f.api);
  const [grown] = f.state.values['buildingLayout.locations'], study = grown.rooms.find(room => /study/i.test(room.name));
  assert.equal(study.level, 2);
  assert.ok(!study.unexplored);
  assert.equal(grown.rooms.length, count, 'an unexplored room became the study');
});

test('the World State pop-up has a Building Layout tab with the same plan', () => {
  const f = chat(['Roswaal Mansion, upper floor, guest room', 'Roswaal Mansion, ground floor, kitchen']);
  f.say('', [{ op: 'set', who: 'Rem', field: 'position', value: 'by the stove' }]);
  const card = (tab, layout = { worldState: f.state.host.worldState }) => renderWorldCard({ active: true, tracking: true, parts: { world: true }, off: [], user: 'Subaru', view: { scene: { location: 'Kitchen' }, player: {}, cast: [], threads: [], items: [], wealth: [] } }, { tab, values: f.state.values, layout, scene: { blocks: [{ id: 'world' }, { id: 'chatter' }], panels: {} } });
  const html = card('layout');
  assert.deepEqual([...html.matchAll(/data-rw-tab="([^"]+)"/g)].map(match => match[1]), ['world', 'layout']);
  assert.match(html, /<svg class="bd-floorplan/);
  assert.match(text(html), /Kitchen Roswaal Mansion · Ground floor/);
  assert.match(text(html), /Rem by the stove/);
  assert.match(html, /data-nav="layout"/);
  assert.doesNotMatch(html, /track-save|track-edit|undefined|NaN/);
  assert.equal(card('layout'), html, 'nothing changed, so nothing is redrawn');
  assert.doesNotMatch(card('world', null), /bd-floorplan/, 'other tabs draw no plan');
  const tag = [...html.matchAll(/<button[^>]*data-action="layout:floor"[^>]*>/g)].map(match => match[0]).find(item => /data-level="2"/.test(item)), locationId = /data-location-id="([^"]+)"/.exec(tag)[1];
  assert.equal(handleBuildingPanel('layout:floor', { dataset: { level: '2', locationId } }, f.state), true);
  const upstairs = card('layout');
  assert.match(upstairs, /Guest room/);
  const room = /class="bd-room-control[^>]*data-room-id="([^"]+)"/.exec(upstairs)?.[1] ?? /data-room-id="([^"]+)"/.exec(upstairs)[1];
  assert.equal(handleBuildingPanel('layout:room-select', { dataset: { roomId: room, locationId } }, f.state), true);
  assert.match(card('layout'), /bl-panel-picked/);
  // A room nobody has seen, picked on another floor, leaves the way back to your own room open.
  const at = html => /aria-pressed="true"[^>]*data-action="layout:view-(\w+)"|data-action="layout:view-(\w+)"[^>]*aria-pressed="true"/.exec(html)?.slice(1).find(Boolean), press = (action, more = {}) => handleBuildingPanel(`layout:${action}`, { dataset: { locationId, ...more } }, f.state);
  press('view-whole'); press('floor', { level: '2' });
  const unseen = /data-room-id="([^"]+)"/.exec([...card('layout').matchAll(/<g class="bd-room-control[^>]*>/g)].map(match => match[0]).find(item => /Unexplored room/.test(item)) ?? '')?.[1];
  assert.ok(unseen, 'a room not seen yet is upstairs');
  press('room-select', { roomId: unseen });
  assert.equal(at(card('layout')), 'whole');
  press('view-room');
  assert.equal(at(card('layout')), 'room');
  assert.match(card('layout'), /is-room/);
  assert.equal(handleBuildingPanel('layout:track-save', { dataset: {} }, f.state), false);
  // Going back to a room puts it first in the list again.
  f.say('Roswaal Mansion, upper floor, guest room');
  assert.match(text(card('layout')), /2 in Roswaal Mansion Guest room[^]*Kitchen/);
  // Outdoors, and with tracking off, the tab says why there is no plan.
  f.say('Royal Capital, market street');
  assert.match(text(card('layout')), /appears when the story goes inside a building/);
  f.state.values['world.tracking'] = false;
  assert.match(text(card('layout')), /isn’t tracked/);
});

test('the standalone preview keeps its local editor', () => {
  invalidateBuildingTransientState();
  const html = renderBuildingLayout({ values: structuredClone(buildingDefaults) });
  assert.match(html, /Willow House/);
  assert.doesNotMatch(html, /Where the story is now/);
});

test('sheds, huts and boathouses are buildings, and an open place after them says where they stand', () => {
  const inside = (building, room = '') => ({ status: 'inside', building, room, near: '' }), outside = near => ({ status: 'outside', building: '', room: '', near });
  // The first line is from a real story: it was read as "Outdoors".
  assert.deepEqual(pick(readPlace('inside the basket shed, canal-side fish market, Commercial District, Royal Capital')), inside('Basket shed'));
  assert.deepEqual(pick(readPlace('basket shed entrance, canal-side fish market, Royal Capital')), outside('Basket shed'));
  assert.deepEqual(pick(readPlace("fisherman's hut, beach")), inside("Fisherman's hut"));
  assert.deepEqual(pick(readPlace('Old Boathouse, lake shore')), inside('Old Boathouse'));
  assert.deepEqual(pick(readPlace('bookshop, Market Street')), inside('Bookshop'));
  assert.deepEqual(pick(readPlace('behind the shed, Alder Inn')), outside('Shed'));
  // "Inside" says it for every building; without it the open place is where the story is.
  assert.deepEqual(pick(readPlace('inside the tavern, courtyard')), inside('Tavern'));
  assert.deepEqual(pick(readPlace('Alder Inn, courtyard')), outside('Alder Inn'));
  assert.deepEqual(pick(readPlace('washhouse, Alder Inn')), inside('Alder Inn', 'Washhouse'));
});

test('a shed is one room with a door to the open, and gets more rooms only when the story names them', () => {
  const at = (...lines) => { const history = lines.map((value, i) => ({ index: i * 2 + 2, value })); return trackPlaces({ history, location: lines.at(-1), latest: lines.length * 2 }); };
  const shed = at('market square, Royal Capital', 'inside the basket shed, canal-side fish market, Royal Capital');
  assert.equal(shed.place.building.name, 'Basket shed');
  assert.equal(shed.place.room.name, 'Basket shed');
  const plan = sketchBuilding(shed.place.building);
  assert.deepEqual(plan.rooms.map(room => [room.name, !!room.unexplored, room.kind ?? 'room']), [['Basket shed', false, 'room']]);
  assert.deepEqual(plan.openings.filter(item => item.type === 'door').map(item => item.roomId), [plan.rooms[0].id]);
  assert.ok(plan.furniture.length);
  const hut = at("fisherman's hut, beach", "kitchen, fisherman's hut, beach"), rooms = sketchBuilding(hut.place.building).rooms;
  assert.equal(hut.place.room.name, 'Kitchen');
  assert.ok(!rooms.some(room => room.unexplored));
  assert.deepEqual(rooms.filter(room => room.kind !== 'hall').map(room => room.name), ["Fisherman's hut", 'Kitchen']);
  // A plan of one room drawn by hand is the room the story is in.
  const saved = [{ ...plan, id: 'shed_1', name: 'Basket shed', rooms: [{ ...plan.rooms[0], name: 'Net room' }] }];
  const known = trackPlaces({ history: [{ index: 2, value: 'inside the basket shed, fish market' }], location: 'inside the basket shed, fish market', latest: 2 }, saved);
  assert.equal(known.place.room.name, 'Net room');
});

test('a location line in other words names no building or room that is not there', () => {
  const read = line => { const place = pick(readPlace(line)); return [place.status, place.building, place.room]; };
  // On the way, or beside a room: neither a building called "On the road to …" nor a room "Outside the kitchen".
  for (const line of ['On the road to Roswaal Mansion', 'Heading to the Alder Inn', 'En route to the Capital', 'Path to the Alder Inn', 'Approaching the Alder Inn', 'Leaving Roswaal Mansion', 'Between the Alder Inn and the market']) assert.deepEqual(read(line), ['outside', '', ''], line);
  for (const line of ['Roswaal Mansion, outside the guest room', 'Roswaal Mansion, just left the kitchen', 'Roswaal Mansion, between the kitchen and the study', 'Outside the kitchen, Roswaal Mansion']) assert.deepEqual(read(line), ['inside', 'Roswaal Mansion', ''], line);
  for (const line of ['Roswaal Mansion, entering the kitchen', 'Roswaal Mansion, door to the kitchen', 'Roswaal Mansion, kitchen doorway', 'Roswaal Mansion, heading to the kitchen', 'Roswaal Mansion, Guest Room → Kitchen', 'Roswaal Mansion: Kitchen', 'Roswaal Mansion :: Kitchen', 'Roswaal Mansion, dining room to kitchen', 'Building: Roswaal Mansion | Floor: 1 | Room: Kitchen', 'Kitchen (Roswaal Mansion)']) {
    assert.deepEqual(read(line).map(part => part.toLowerCase()), ['inside', 'roswaal mansion', 'kitchen'], line);
  }
  assert.deepEqual(read('Copper Lantern (inn), common room'), ['inside', 'Copper Lantern inn', 'Common room']);
  assert.deepEqual(read('Apartment 4B, 12 Main Street, kitchen'), ['inside', 'Apartment 4B', 'Kitchen']);
  assert.deepEqual(read('Alder Inn, corridor toward the Upper Library'), ['inside', 'Alder Inn', 'Corridor']);
  // A story keeps its one building and its real rooms.
  const track = lines => trackPlaces({ history: lines.map((value, index) => ({ index, value })), location: lines.at(-1) });
  const story = track(['Alder Inn, kitchen', 'Same as before', 'Outside the kitchen', '(unchanged)', 'Alder Inn, 2F Guest Room', 'Alder Inn, Guest Room (2/F)', 'still here']);
  assert.deepEqual(story.buildings.map(building => [building.name, building.rooms.map(room => [room.name, room.level])]), [['Alder Inn', [['Kitchen', 1], ['Guest Room', 2]]]]);
  assert.equal(story.place.room.name, 'Guest Room');
  // A long line does not hold the page up.
  for (const line of ['on the road to '.repeat(60), 'between the kitchen and '.repeat(60), 'from the hall to '.repeat(60), 'Kitchen → '.repeat(200), 'outside the '.repeat(100), 'A'.repeat(4000), 'Room: '.repeat(300)]) {
    const from = performance.now(); readPlace(line); assert.ok(performance.now() - from < 400, line.slice(0, 20));
  }
});

test('a hot spring, a galley or a scriptorium is a room of the building named with it, and a ship with a room is one', () => {
  const read = value => { const { status, building, room } = readPlace(value); return [status, building, room]; };
  assert.deepEqual(read('Moonlit Bathhouse, Hot Spring'), ['inside', 'Moonlit Bathhouse', 'Hot Spring']);
  assert.deepEqual(read('Castle Harrow, Scriptorium'), ['inside', 'Castle Harrow', 'Scriptorium']);
  assert.deepEqual(read('Ashford Academy, Swimming Pool'), ['inside', 'Ashford Academy', 'Swimming Pool']);
  assert.deepEqual(read('Galley, The Black Pearl, open sea'), ['inside', 'Black Pearl', 'Galley']);
  assert.deepEqual(read("Black Pearl Ship, Captain's Cabin"), ['inside', 'Black Pearl Ship', "Captain's Cabin"]);
  assert.deepEqual(read('Airship Meridian, Crew Quarters'), ['inside', 'Airship Meridian', 'Crew Quarters']);
  // On their own, or as a name, they are what they were.
  for (const value of ['Hot Springs, Arkansas', 'Frost Hold, Skyrim', 'Black Pearl Ship', 'The airship, somewhere over Lugunica']) assert.equal(readPlace(value).status, 'elsewhere', value);
  assert.deepEqual(read('Common Room, The Rusty Galley'), ['inside', 'Rusty Galley', 'Common Room']);
  assert.deepEqual(read('Alder Inn, The Laughing Stage'), ['inside', 'Alder Inn', '']);
  assert.deepEqual(read('Beside the pool, Willow Mansion'), ['inside', 'Willow Mansion', '']);
});
