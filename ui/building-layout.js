import { badge, esc, bdi, field, icon } from './ui.js';
import { BUILDING_LIMITS, FURNITURE_TYPES, FLOOR_TYPES, ROOM_KINDS, normalizeBuildingLocations, normalizeBuildingScene, getBuildingLocations, getBuildingScene, getActiveBuilding, nameFloors, createBuildingLocation, makeLocationPack, readLocationPack, mergeLocationPack, levelName, levelOf, levelsOf, LEVEL_RANGE, settleOccupants, settleShapes, findFreeSpot, checkNewOpeningConflicts, PERSON_SPACING, placeFurniture, resizeFurniture, turnFurniture, slideOpening } from './building-model.js';
import { renderBuildingDiagram, markerLabels, markerInk, zoomLimit, ZOOM_OUT_FLOOR, FIT_ZOOM_FLOOR } from './building-diagram.js';
import { savedFor, savedRoomFor, sketchBuilding, addRoomTo, secretBeside, redrawBuilding, furnishEmptyRooms, guessedFloors, placeKey } from './building-track.js';
import { trackRooms } from './rooms-track.js';
import { STARTED, markOwn } from './building-keep.js';
import { asFound, keptRooms, shapeWords, sizeWords } from './rooms-model.js';
import { SHAPE_LABELS } from './building-shapes.js';
import { calledAs, isPart } from './building-plans.js';
import { peopleColors, placePeople } from './building-people.js';
import { facingInside, facingOutside } from './building-facing.js';
import { pinsOf } from './building-pins.js';
import { OUT_THERE, REACH_OUT, placeOutside } from './building-grounds.js';
import { roomType } from './building-furnish.js';
import { worldPlaces } from './world-panels.js';
import { speakerColors } from './speaker-colors.js';

// Local layout editing and scene previews; story interpretation belongs to the host adapter.
// On the plan that follows the story: your room large (the default), or the whole building.
// What the plan shows: the room ('room') or the whole building in its ground ('whole').
let indoorView = 'room', openView = 'whole';
const selectedRooms = new Map(), zooms = new Map(), floors = new Map(), editing = new Set();
let epoch = 0, contextVersion = 0, importRequest = 0;
let savedLayoutEditor = false, drag = null, suppressClickUntil = 0;
export function invalidateBuildingTransientState() {
  epoch++; contextVersion++; importRequest++;
  savedLayoutEditor = false; indoorView = 'room'; openView = 'whole'; browsing = ''; picks.clear();
  selectedRooms.clear(); zooms.clear(); floors.clear(); editing.clear(); panel = null; nameFloors(false);
}
const clone = value => structuredClone(value);
const outside = () => ({ mode: 'outside', locationId: '', roomId: '', occupants: [] });
const button = (text, action, attrs = '', cls = 'btn btn-sm') => `<button type="button" class="${esc(cls)}" data-action="layout:${esc(action)}" ${attrs}>${text}</button>`;
const input = (name, value = '', attrs = '') => `<input name="${esc(name)}" value="${esc(value)}" ${attrs}>`;
const numberInput = (name, value, min = 0, max = BUILDING_LIMITS.dimension) => input(name, value, `type="number" min="${min}" max="${max}" step="0.1" inputmode="decimal" required`);
const select = (name, options, value = '') => `<span class="select-wrap"><select name="${esc(name)}">${options.map(item => `<option value="${esc(item.id)}" ${item.id === value ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select>${icon('down')}</span>`;
const cancel = '<button type="button" class="btn" data-action="close-modal">Cancel</button>';
const data = (location, record = null) => `data-location-id="${esc(location.id)}"${record ? ` data-id="${esc(record.id)}"` : ''}`;
const read = (form, name) => String(form?.querySelector(`[name="${name}"]`)?.value ?? '').trim();
const numeric = (form, name) => { const text = read(form, name), value = Number(text); if (!text || !Number.isFinite(value)) throw new TypeError('Enter a number for every position and size.'); return value; };
const formFor = (el, type) => el.closest('dialog')?.querySelector(`[data-layout-form="${type}"]`);
const unique = (prefix, list) => { const base = prefix + '_' + Date.now().toString(36); let id = base, n = 1; while (list.some(item => item.id === id)) id = base + '_' + n++; return id; };
const marker = (person, text) => `<span class="bl-person-marker ${person.kind === 'user' ? 'is-user' : ''} ${text.length > 1 ? 'is-pair' : ''}" style="--person-color:${esc(/^#[0-9a-f]{6}$/i.test(person.color) ? person.color : '#85a7be')};--marker-ink:${markerInk(person.color)}" aria-hidden="true">${esc(text)}</span>`;
// New people get the next unused color, so two markers rarely look alike.
const PERSON_COLORS = ['#E88187', '#7FC8A9', '#E9B872', '#BB96E8', '#6FC3DF', '#F29E6D', '#D7A1C8', '#A8C97F', '#F2D16B', '#8FD3C1', '#E3A0A0'];
const nextColor = scene => PERSON_COLORS.find(color => !scene.occupants.some(person => person.color.toUpperCase() === color)) || PERSON_COLORS[scene.occupants.length % PERSON_COLORS.length];
const displayName = person => person.kind === 'user' && person.name === '{user}' ? 'you' : person.name;
const listNames = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const capital = text => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const movedNote = moved => { if (!moved?.length) return ''; const names = moved.map(displayName); return ` ${capital(listNames(names))} ${names.length === 1 && names[0] !== 'you' ? 'was' : 'were'} moved to a free spot so no one is hidden.`; };
const focusLater = selector => globalThis.document?.querySelector?.(selector)?.focus?.({ preventScroll: true });
const round2 = value => Math.round(value * 100) / 100;
function fullRoom(location, people) {
  const room = roomFor(location, people[0].roomId), names = listNames(people.filter(person => person.roomId === room.id).map(displayName));
  return `${room.name} is full: there is no free spot for ${names}. Move someone to another room, or give ${room.name} more space.`;
}
const roomOptions = location => { const many = levelsOf(location).length > 1; return location.rooms.map(room => ({ id: room.id, label: many ? `${room.name} (${levelName(levelOf(room))})` : room.name })); };
const roomFor = (location, id) => location?.rooms.find(room => room.id === id);
const selectedRoom = (location, scene) => roomFor(location, selectedRooms.get(location.id)) || roomFor(location, scene.roomId) || location.rooms[0];
const wallOptions = [{ id: 'north', label: 'Top wall' }, { id: 'east', label: 'Right wall' }, { id: 'south', label: 'Bottom wall' }, { id: 'west', label: 'Left wall' }];
const wallLabel = wall => wallOptions.find(item => item.id === wall)?.label || wall;
function roomCount(location) {
  // The stairs' own corner of a hallway is neither a room nor a hallway, and past a corner it is the same hallway.
  const halls = location.rooms.filter(room => room.kind === 'hall' && !isPart(room) && roomType(room.name, 'hall') === 'hallway').length, places = location.rooms.filter(room => room.kind !== 'hall');
  const rooms = places.length, seen = places.filter(room => !room.unexplored).length, levels = levelsOf(location).length;
  const count = seen < rooms ? `${seen} of ${rooms} rooms explored` : rooms || !halls ? `${rooms} ${rooms === 1 ? 'room' : 'rooms'}` : '';
  return [count, halls && seen === rooms ? `${halls} ${halls === 1 ? 'hallway' : 'hallways'}` : '', levels > 1 ? `${levels} floors` : ''].filter(Boolean).join(', ');
}
// Which floor a plan shows: the one you picked (until the story moves on, when
// `at` says where it is), or the one given.
function shownLevel(location, otherwise, at = '') {
  const pick = floors.get(location.id), levels = levelsOf(location);
  if (pick && pick.at === at && levels.includes(pick.level)) return pick.level;
  return levels.includes(otherwise) ? otherwise : levels.includes(1) ? 1 : levels[0];
}
function floorPicker(location, shown, current = null) {
  const levels = levelsOf(location);
  if (levels.length < 2) return '';
  return `<div class="bl-floors" role="group" aria-label="Floors of ${esc(location.name)}">${levels.map(level => {
    const rooms = location.rooms.filter(room => levelOf(room) === level && room.kind !== 'hall'), seen = rooms.filter(room => !room.unexplored).length;
    return button(`${level === current ? icon('pin') : ''}<span>${esc(levelName(level))}</span>${seen < rooms.length ? `<small aria-label="${seen} of ${rooms.length} rooms explored">${seen}/${rooms.length}</small>` : ''}`, 'floor', `${data(location)} data-level="${level}" aria-pressed="${level === shown}" ${level === current ? 'title="You are on this floor"' : ''}`, `bl-floor ${level === shown ? 'is-shown' : ''}`);
  }).join('')}</div>`;
}
const furnitureLabel = type => FURNITURE_TYPES.find(item => item.id === type)?.label || type;
const previewNote = `<p class="bl-preview-note">${icon('info')}<span>Local example. In SillyTavern this page follows the rooms your World State names.</span></p>`;
const sceneBadge = state => badge(state.nativeMode ? 'This chat' : 'Local preview');

function renderKeepingPosition(api, ratio = 1) {
  const old = globalThis.document?.querySelector?.('.bl-workspace .bd-scroll-region');
  const view = old ? { left: old.scrollLeft || 0, top: old.scrollTop || 0, width: old.clientWidth || 0, height: old.clientHeight || 0 } : null;
  api.render();
  const next = globalThis.document?.querySelector?.('.bl-workspace .bd-scroll-region');
  if (view && next) { next.scrollLeft = (view.left + view.width / 2) * ratio - view.width / 2; next.scrollTop = (view.top + view.height / 2) * ratio - view.height / 2; }
}
// After each render: a plan taller than its panel opens on the room you are in.
// The same room again keeps the place you scrolled to.
// In a window of quite another width (beside the chat, then large) that place means nothing.
let scrolledTo = { key: '', left: 0, top: 0, width: 0 }, watching = null;
const otherWidth = region => Math.abs(region.clientWidth / (scrolledTo.width || region.clientWidth || 1) - 1) > .3;
// Why a place has no floor plan although the story is not in the open air.
const NOT_PLACED = {
  room: 'The location names a room but not its building, so it can’t be placed on a plan yet.',
  elsewhere: 'No building is recognized in this location, so there is no floor plan to show.',
};
export function showCurrentRoom(root) {
  const region = root?.querySelector?.(':is(.bl-workspace, .bl-panel) .bd-scroll-region'), wide = !!region?.closest('.is-grounds');
  // The building in its ground opens with the building in the middle, unless you are out of sight then.
  const you = region?.querySelector('.bd-person.is-user'), room = region && (region.querySelector('.bd-room-control.is-current') ?? (wide ? you : null)), house = wide ? [...region.querySelectorAll('.bd-room-control')] : [];
  if (!region) return;
  const key = JSON.stringify([region.getAttribute('aria-label'), room?.dataset.roomId || '', wide]);
  const show = (items, always) => {
    if (!items.length) return;
    const frame = region.getBoundingClientRect(), boxes = items.map(item => item.getBoundingClientRect()), left = Math.min(...boxes.map(box => box.left)), top = Math.min(...boxes.map(box => box.top)), right = Math.max(...boxes.map(box => box.right)), bottom = Math.max(...boxes.map(box => box.bottom));
    if (always || bottom > frame.bottom || top < frame.top) region.scrollTop += (top + bottom) / 2 - frame.top - region.clientHeight / 2;
    if (always || right > frame.right || left < frame.left) region.scrollLeft += (left + right) / 2 - frame.left - region.clientWidth / 2;
  };
  const center = () => { show(house, true); show([wide && you || room].filter(Boolean)); }, keep = () => { scrolledTo = { key, left: region.scrollLeft, top: region.scrollTop, width: region.clientWidth }; };
  if (scrolledTo.key === key && !otherWidth(region)) { region.scrollLeft = scrolledTo.left; region.scrollTop = scrolledTo.top; }
  else center();
  keep();
  watching?.disconnect(); watching = null;
  const Watch = region.ownerDocument?.defaultView?.ResizeObserver;
  if (Watch) { watching = new Watch(() => { if (region.isConnected && region.clientWidth && scrolledTo.key === key && otherWidth(region)) { center(); keep(); } }); watching.observe(region); }
  region.addEventListener('scroll', () => { if (scrolledTo.key === key && region.isConnected && !otherWidth(region)) keep(); }, { passive: true });
}
function finish(api, message = '', close = true) {
  if (close) api.closeModal();
  api.changed(); renderKeepingPosition(api); if (message) api.toast(message);
}
function activeLocation(api, id = '') {
  const location = getActiveBuilding(api.state);
  if (!location || id && location.id !== id) { api.toast('This building is no longer active. Enter it again to make changes.', { error: true }); return null; }
  return location;
}
function stamp(location = null) {
  return `data-epoch="${epoch}" data-context="${contextVersion}" data-location-id="${esc(location?.id || '')}" data-revision="${location?.revision ?? ''}"`;
}
function checkedForm(api, el, type, needsLocation = true) {
  const form = formFor(el, type);
  if (!form || Number(form.dataset.epoch) !== epoch || Number(form.dataset.context) !== contextVersion) throw new TypeError('The scene changed while this editor was open. Open it again.');
  if (!needsLocation) return { form };
  const location = activeLocation(api, form.dataset.locationId);
  if (!location) return {};
  if (Number(form.dataset.revision) !== location.revision) throw new TypeError('This layout changed while the editor was open. Open it again to keep the latest changes.');
  return { form, location };
}
// Returns the people who had to move (an empty list when nobody did), or false.
function commitLocation(api, location, next) {
  if (!activeLocation(api, location.id)) return false;
  // What was changed by hand stays as it is when the story refreshes the plan.
  next = markOwn(location, settleShapes(location, next));
  next.revision = location.revision + 1;
  const locations = normalizeBuildingLocations(getBuildingLocations(api.state).map(item => item.id === location.id ? next : item), { strict: true });
  const saved = locations.find(item => item.id === location.id);
  checkNewOpeningConflicts(location, saved);
  const before = getBuildingScene(api.state), normalized = normalizeBuildingScene(before, locations), user = normalized.occupants.find(person => person.kind === 'user');
  // When your room is removed you move to the next room like any room change.
  const movers = user && normalized.roomId !== before.roomId ? { [user.id]: { avoidFurniture: true } } : {};
  const { scene, moved, unplaced } = settleOccupants(saved, normalized, movers);
  const crowdedBefore = new Set(settleOccupants(location, before).unplaced.map(person => person.id)), stuck = unplaced.filter(person => !crowdedBefore.has(person.id));
  if (stuck.length) throw new TypeError(fullRoom(saved, stuck));
  api.state.values['buildingLayout.locations'] = locations;
  api.state.values['buildingLayout.scene'] = normalizeBuildingScene(scene, locations, { strict: true });
  return moved;
}
// `movers` (id -> { avoidFurniture }) take the nearest free spot; returns who else moved.
function commitScene(api, scene, movers = {}) {
  const locations = getBuildingLocations(api.state), checked = normalizeBuildingScene(scene, locations, { strict: true });
  const location = locations.find(item => item.id === checked.locationId), settled = settleOccupants(location, checked, movers);
  const stuck = settled.unplaced.filter(person => Object.hasOwn(movers, person.id));
  if (stuck.length) throw new TypeError(fullRoom(location, stuck));
  api.state.values['buildingLayout.scene'] = normalizeBuildingScene(settled.scene, locations, { strict: true });
  return settled.moved;
}
function enterLocation(api, location) {
  const room = location.rooms[0], previous = getBuildingScene(api.state).occupants.find(person => person.kind === 'user');
  const user = { id: 'user', name: previous?.name || '{user}', kind: 'user', color: previous?.color || '#63A9F2', roomId: room?.id || '', x: (room?.width || 0) / 2, y: (room?.height || 0) / 2 };
  const scene = normalizeBuildingScene({ mode: 'inside', locationId: location.id, roomId: room?.id || '', occupants: room ? [user] : [] }, getBuildingLocations(api.state));
  api.state.values['buildingLayout.scene'] = settleOccupants(location, scene, { [user.id]: { avoidFurniture: true } }).scene;
  contextVersion++; selectedRooms.set(location.id, room?.id || '');
  finish(api, `Entered ${location.name}. Your saved layout is unchanged.`);
}

function renderPeople(location, scene) {
  const current = roomFor(location, scene.roomId);
  const people = [...scene.occupants].sort((a, b) => Number(b.roomId === scene.roomId) - Number(a.roomId === scene.roomId) || Number(b.kind === 'user') - Number(a.kind === 'user'));
  const texts = markerLabels(scene.occupants.filter(person => roomFor(location, person.roomId)));
  return `<section class="bl-inspector-section bl-people"><header class="bl-section-heading"><div><span class="bl-eyebrow">People inside</span><h2>${scene.occupants.length} ${scene.occupants.length === 1 ? 'person' : 'people'}</h2></div>${button(icon('plus'), 'person-new', data(location) + ' aria-label="Add a person" title="Add a person"', 'bl-square-button')}</header><p class="bl-section-help">Colors and letters match the plan. Point at a name to find them.</p>
    <ul class="bl-person-list">${people.map(person => `<li>${button(`${marker(person, texts.get(person.id) || '?')}<span class="bl-person-copy"><strong>${esc(person.kind === 'user' && person.name === '{user}' ? 'You' : person.name)}</strong><small>${esc(roomFor(location, person.roomId)?.name || 'Room not set')}${person.kind === 'user' ? ' · You' : person.kind === 'unknown' ? ' · Unidentified' : ''}</small></span>${icon('pen')}`, 'person-edit', `${data(location, person)} data-person-id="${esc(person.id)}"`, 'bl-person-row')}</li>`).join('') || '<li class="bl-empty-copy">No people are placed yet.</li>'}</ul>
    ${current ? `<p class="bl-current-hint"><span class="bl-current-dot" aria-hidden="true"></span>You are in <strong>${esc(current.name)}</strong></p>` : ''}
  </section>`;
}
function renderRoomDetails(location, room, scene, editMode) {
  if (!room) return `<section class="bl-inspector-section"><h2>Start with a room</h2><p class="bl-section-help">Add a room to place doors, furniture and people.</p>${button(icon('plus') + ' Add room', 'room-new', data(location), 'btn btn-sm btn-primary')}</section>`;
  const furniture = location.furniture.filter(item => item.roomId === room.id), openings = location.openings.filter(item => item.roomId === room.id), isCurrent = scene.roomId === room.id;
  const people = scene.occupants.filter(person => person.roomId === room.id).length;
  const attrs = `${data(location)} data-room-id="${esc(room.id)}"`;
  return `<section class="bl-inspector-section bl-room-details"><header class="bl-section-heading"><div><span class="bl-eyebrow">${isCurrent ? 'Your current room' : 'Selected room'}</span><h2>${esc(room.name)}</h2></div>${editMode ? button(icon('pen'), 'room-edit', `${attrs} data-id="${esc(room.id)}" aria-label="Edit ${esc(room.name)}"`, 'bl-square-button') : ''}</header>
    <div class="bl-room-stats"><span>${meters(room.width)} × ${meters(room.height)}<small>meters</small></span><span>${furniture.length}<small>furnishings</small></span><span>${openings.length}<small>openings</small></span><span>${people}<small>${people === 1 ? 'person' : 'people'}</small></span></div>
    ${!isCurrent ? button(icon('pin') + ' Move me here', 'room-current', attrs, 'btn btn-sm bl-current-action') : `<div class="bl-here-label">${icon('pin')}You are here</div>`}
    ${editMode ? `<div class="bl-room-tools">${button(icon('plus') + ' Furniture', 'furniture-new', attrs)}${button(icon('plus') + ' Door / window', 'opening-new', attrs)}</div><details class="bl-room-contents" open><summary>In this room <span>${furniture.length + openings.length}</span></summary><div class="bl-item-list">${furniture.map(item => button(`<span>${esc(item.name || furnitureLabel(item.type))}<small>${esc(furnitureLabel(item.type))}</small></span>${icon('pen')}`, 'furniture-edit', data(location, item), 'bl-item-row')).join('')}${openings.map(item => button(`<span>${item.type === 'door' ? 'Door' : 'Window'}<small>${esc(wallLabel(item.wall))}</small></span>${icon('pen')}`, 'opening-edit', data(location, item), 'bl-item-row')).join('') || '<p class="bl-empty-copy">Add furniture, doors or windows to shape this room.</p>'}</div></details>` : '<p class="bl-room-instruction">Select a room on the plan to explore it. Use Edit layout to make changes.</p>'}
  </section>`;
}
function renderManualBuildingLayout(state) {
  const note = state.nativeMode ? '' : previewNote;
  const locations = getBuildingLocations(state), scene = getBuildingScene(state), location = getActiveBuilding(state);
  const commonActions = `${button(icon('archive') + ' Saved locations', 'library', '', 'btn btn-sm btn-subtle')}${button(icon('upload'), 'import', 'aria-label="Import saved locations" title="Import locations"', 'bl-square-button')}${button(icon('download'), 'export-all', `aria-label="Export all saved locations" title="Export locations" ${locations.length ? '' : 'disabled'}`, 'bl-square-button')}`;
  if (scene.mode !== 'inside' || !location) return `<div class="bl-workspace"><div class="bl-toolbar"><div class="bl-location-heading"><span class="bl-location-symbol">${icon('home')}</span><div><span class="bl-eyebrow">Current scene</span><strong>Outside a building</strong></div>${sceneBadge(state)}</div><div class="bl-toolbar-actions">${commonActions}</div></div><section class="bl-outside"><div class="bl-outside-art" aria-hidden="true">${icon('home')}<span>${icon('sun')}</span></div><span class="bl-eyebrow">A sense of place</span><h2>Your next room is waiting</h2><p>The floor plan appears when you enter a building.<br>Your saved locations stay exactly as you left them.</p>${button(icon('home') + ' Enter a building', 'library', '', 'btn btn-primary')}<span class="bl-outside-count">${locations.length} saved ${locations.length === 1 ? 'location' : 'locations'}</span></section>${note}</div>`;
  const room = selectedRoom(location, scene), currentRoom = roomFor(location, scene.roomId), editMode = editing.has(location.id), zoom = zooms.get(location.id) || 1, level = shownLevel(location, levelOf(room));
  return `<div class="bl-workspace"><div class="bl-toolbar"><div class="bl-location-heading"><span class="bl-location-symbol">${icon('home')}</span><div><span class="bl-eyebrow">Inside a building</span>${button(esc(location.name) + icon('down'), 'library', 'aria-label="Choose a saved building"', 'bl-location-picker')}</div>${sceneBadge(state)}</div><div class="bl-toolbar-actions">${commonActions}${button('Leave building', 'leave', data(location), 'btn btn-sm')}</div></div>
    <div class="bl-workbench"><section class="bl-plan-panel" aria-label="Building floor plan"><header class="bl-plan-toolbar"><div><span class="bl-eyebrow">Floor plan</span><h2>${esc(currentRoom?.name || 'Add your first room')} ${currentRoom ? '<span>· You are here</span>' : ''}</h2></div><div class="bl-plan-actions"><div class="bl-zoom" role="group" aria-label="Floor plan zoom">${button(icon('minus'), 'zoom-out', `${data(location)} aria-label="Zoom out" ${zoom <= ZOOM_OUT_FLOOR ? 'disabled' : ''}`, 'bl-square-button')}${button(Math.round(zoom * 100) + '%', 'zoom-reset', `${data(location)} aria-label="Reset plan zoom"`, 'bl-zoom-value')}${button(icon('plus'), 'zoom-in', `${data(location)} aria-label="Zoom in" ${zoom >= zoomLimit(location) ? 'disabled' : ''}`, 'bl-square-button')}${button('Fit', 'zoom-fit', `${data(location)} aria-label="Fit the whole plan in view" title="Fit the whole plan in view"`, 'bl-zoom-value bl-zoom-fit')}</div>${button(icon(editMode ? 'check' : 'pen') + (editMode ? 'Done editing' : 'Edit layout'), 'edit-mode', `${data(location)} aria-pressed="${editMode}"`, `btn btn-sm ${editMode ? 'btn-primary' : ''}`)}</div></header>
    ${editMode ? `<div class="bl-edit-toolbar"><span>${icon('pen')}Select a room or object to edit</span><div>${button(icon('plus') + ' Room', 'room-new', data(location), 'btn btn-sm btn-subtle')}${button(icon('home') + ' Furnish empty rooms', 'furnish-empty', data(location), 'btn btn-sm btn-subtle')}${button(icon('sliders') + ' Building', 'location-edit', data(location), 'btn btn-sm btn-subtle')}</div></div>` : ''}
    ${floorPicker(location, level, currentRoom ? levelOf(currentRoom) : null)}${renderBuildingDiagram(location, scene, { selectedRoomId: room?.id || '', editing: editMode, zoom, idPrefix: 'building-' + location.id, level })}
    <footer class="bl-plan-caption"><span>${roomCount(location)} · ${meters(location.width)} × ${meters(location.height)} m</span><span>${icon('save')}Saved layout</span></footer></section><aside class="bl-inspector" aria-label="People and selected room">${renderPeople(location, scene)}${renderRoomDetails(location, room, scene, editMode)}</aside></div>
    <footer class="bl-footer">${note}<span>${icon('archive')}Layouts stay with your saved locations</span></footer></div>`;
}
// ---------------------------------------------------------------- story --
// In a chat the page follows the World State's location line: the building and
// room the story is in, the rooms it has visited there, and who is present.
// It draws a saved floor plan when you have one for that building, and
// otherwise a sketch of the rooms visited. Nothing is written until you act.
function colorLookup(state) {
  let story = [];
  try { story = state.host?.colors?.story ?? []; } catch { story = []; }
  return speakerColors(state.values, story);
}
function trackStory(state) {
  let world, told = null;
  try { world = worldPlaces(state); } catch { world = null; }
  try { told = state.host?.rooms?.replies ?? null; } catch { told = null; }
  const story = trackRooms(state.values, world, told), { place, buildings, saved } = story;
  nameFloors(story.firstIsAbove);
  const stamp = JSON.stringify([place.text || '', place.index ?? null, buildings.map(item => [item.key, item.rooms.map(room => `${room.level}/${room.record?.at ?? ''}`).join()]), saved.map(item => [item.id, item.revision])]);
  return { ...story, stamp };
}
// What the replies said of each room, written into the records of a copy that leaves this chat.
export function takeInRooms(state) {
  try {
    const rooms = keptRooms(trackStory(state).records);
    if (!rooms.length) return;
    // The replies that go along too are not told once more on top of it.
    const told = (state.host?.rooms?.replies ?? []).map(reply => reply.key);
    state.values['buildingLayout.rooms'] = rooms;
    state.values['buildingLayout.absorbed'] = [...new Set([...state.values['buildingLayout.absorbed'] ?? [], ...told])].slice(-20000);
  } catch { /* the rooms on record go along as they are */ }
}
let browsing = '';
const picks = new Map();
const placeStamp = story => JSON.stringify([story.place.text || '', story.place.index ?? null]);
const trackButton = (text, action, story, attrs = '', cls = 'btn btn-sm') => button(text, action, `data-story="${esc(story.stamp)}" ${attrs}`, cls);
// The room view has a zoom of its own.
// kind: 'room', 'grounds' for the building in its ground, or nothing for a plan without any.
const ROOM_ZOOM = 2, zoomKey = (location, kind) => kind ? `${location.id}/${kind}` : location.id, mostZoom = (location, kind) => kind === 'room' ? ROOM_ZOOM : kind === 'grounds' ? zoomLimit({ width: location.width + REACH_OUT * 2 }) : zoomLimit(location);
function zoomControls(location, kind = '', small = false) {
  const zoom = zooms.get(zoomKey(location, kind)) || 1;
  return `<div class="bl-zoom" role="group" aria-label="Floor plan zoom">${button(icon('minus'), 'zoom-out', `${data(location)} aria-label="Zoom out" ${zoom <= ZOOM_OUT_FLOOR ? 'disabled' : ''}`, 'bl-square-button')}${button(Math.round(zoom * 100) + '%', 'zoom-reset', `${data(location)} aria-label="Reset plan zoom"`, 'bl-zoom-value')}${button(icon('plus'), 'zoom-in', `${data(location)} aria-label="Zoom in" ${zoom >= mostZoom(location, kind) ? 'disabled' : ''}`, 'bl-square-button')}${small ? '' : button('Fit', 'zoom-fit', `${data(location)} aria-label="Fit the whole plan in view" title="Fit the whole plan in view"`, 'bl-zoom-value bl-zoom-fit')}</div>`;
}
const replyLabel = index => index < 0 ? 'an earlier chat' : Number.isSafeInteger(index) ? `reply ${index + 1}` : 'the World State';
// in: { drawn, left, away } from placePeople, and the plan with your room on it. People who
// are not in your room are listed on their own, with where they are.
function peopleSection(world, { drawn = [], left = [], away = [] } = {}, location = null, roomId = '') {
  const people = drawn.length ? drawn : [{ id: 'self', name: '{user}', kind: 'user', color: '#6EA8F5' }, ...world.cast.map((person, index) => ({ id: `person_${index + 1}`, name: person.name, kind: 'known', color: '#85A7BE' }))];
  const everyone = [...people, ...left, ...away], texts = markerLabels(everyone), notes = new Map(world.cast.map(person => [placeKey(person.name), person.position]));
  const elsewhere = person => !!location && person.roomId !== roomId, here = [...people, ...left].filter(person => !elsewhere(person)), others = [...people, ...left].filter(elsewhere);
  const row = (person, note = '') => {
    const you = person.kind === 'user', where = you ? world.userPosition || world.user || '' : notes.get(placeKey(person.name)) || '';
    return `<li class="bl-track-person">${marker(person, texts.get(person.id) || '?')}<span class="bl-person-copy"><strong>${esc(you ? 'You' : person.name)}</strong>${where || note ? `<small>${esc([where.replace(/[\s.,;]+$/u, note ? '' : '$&'), note].filter(Boolean).join(', '))}</small>` : ''}</span></li>`;
  };
  // A position that does not name the room as the plan does is followed by the plan's name for it.
  const roomNote = person => { const room = roomFor(location, person.roomId), where = notes.get(placeKey(person.name)) || ''; return !room || placeKey(where).includes(placeKey(room.name)) ? '' : levelOf(room) !== levelOf(roomFor(location, roomId)) ? `${calledAs(location, room)}, ${levelName(levelOf(room))}` : calledAs(location, room); };
  const crowded = left.length ? `<p class="bl-section-help">${esc(listNames(left.map(person => person.name)))} ${left.length === 1 ? 'is' : 'are'} here too; the room is too small on the plan to draw ${left.length === 1 ? 'them' : 'everyone'}.</p>` : '';
  const apart = others.length + away.length ? `<div class="bl-people-away"><span class="bl-eyebrow">Not in this room</span><ul class="bl-person-list">${others.map(person => row(person, roomNote(person))).join('')}${away.map(person => row(person, person.note)).join('')}</ul></div>` : '';
  return `<section class="bl-inspector-section bl-people"><header class="bl-section-heading"><div><span class="bl-eyebrow">In the scene</span><h2>${here.length} ${here.length === 1 ? 'person' : 'people'}${apart ? ' here' : ''}</h2></div></header><p class="bl-section-help">From the World State: you and everyone it lists as present.</p><ul class="bl-person-list">${here.map(person => row(person)).join('')}</ul>${crowded}${apart}</section>`;
}
function roomsSection(story, building, plan, currentId, selectedId, compact = false) {
  const rows = building.rooms.slice().sort((a, b) => b.last - a.last).map(room => {
    const id = plan.roomOf(room), here = id && id === currentId, onPlan = !!id;
    const floor = levelsOf(plan.location).length > 1 ? `${levelName(room.level)} · ` : '';
    const meta = compact ? `${floor}${replyLabel(room.last)}` : `${floor}${room.visits === 1 ? 'Once' : `${room.visits} times`} · last in ${replyLabel(room.last)}`;
    const action = onPlan
      ? button(`<span>${esc(room.name)}<small>${esc(meta)}</small></span>${here ? `<em class="bl-track-here">${icon('pin')}Here</em>` : ''}`, 'room-select', `${data(plan.location)} data-room-id="${esc(id)}" aria-pressed="${id === selectedId}"`, `bl-item-row ${here ? 'is-here' : ''}`)
      : `<div class="bl-item-row is-missing"><span>${esc(room.name)}<small>Not on your saved plan · ${esc(meta)}</small></span>${compact ? '' : trackButton(icon('plus') + 'Add', 'track-add-room', story, `data-building="${esc(building.key)}" data-room="${esc(room.key)}" aria-label="Add ${esc(room.name)} to the plan"`, 'btn btn-sm btn-subtle')}</div>`;
    return action;
  });
  return `<section class="bl-inspector-section"><header class="bl-section-heading"><div><span class="bl-eyebrow">Rooms the story visited</span><h2>${building.rooms.length} in ${bdi(building.name)}</h2></div></header>${rows.length ? `<div class="bl-item-list">${rows.join('')}</div>` : '<p class="bl-empty-copy">No room has been named here yet.</p>'}</section>`;
}
function otherBuildings(story, except = '') {
  const others = story.buildings.filter(item => item.key !== except && !item.unseen).reverse();
  if (!others.length) return '';
  return `<section class="bl-inspector-section"><header class="bl-section-heading"><div><span class="bl-eyebrow">Other buildings in this story</span><h2>${others.length}</h2></div></header><div class="bl-item-list">${others.map(item => trackButton(`<span>${esc(item.name)}<small>${item.rooms.length} ${item.rooms.length === 1 ? 'room' : 'rooms'} · last in ${esc(replyLabel(item.last))}${story.plan(item).saved ? ' · saved plan' : ''}</small></span>${icon('chevron')}`, 'track-view', story, `data-building="${esc(item.key)}"`, 'bl-item-row')).join('')}</div></section>`;
}
// The plan's own unit is half a meter.
const meters = units => Math.round(units * 5) / 10;
const viewToggle = (location, shown) => `<div class="bl-view" role="group" aria-label="What the plan shows">${[['room', 'This room'], ['whole', 'Whole building']].map(([view, label]) => button(label, `view-${view}`, `${data(location)} aria-pressed="${view === shown}"`, 'bl-view-option')).join('')}</div>`;
// What makes a room itself: its story and its state as the replies tell them, its size, and what stands in it.
function roomAbout(location, room, told, compact) {
  const record = asFound(told);
  const pieces = location.furniture.filter(item => item.roomId === room.id), groups = new Map();
  for (const item of pieces) {
    const name = item.name || furnitureLabel(item.type), whose = item.by ? `${item.left ? 'left' : 'brought'} by ${item.by}` : '', key = `${name}/${whose}`;
    groups.set(key, { name, whose, count: (groups.get(key)?.count ?? 0) + 1 });
  }
  const list = [...groups.values()].map(({ name, whose, count }) => `<li>${esc(count > 1 ? `${name} ×${count}` : name)}${whose ? `<small>${esc(whose)}</small>` : ''}</li>`).join('');
  const size = [record?.size ? sizeWords(record.size).replace(' x ', ' × ') : `${meters(room.width)} × ${meters(room.height)} m`, SHAPE_WORDS(room, record), record?.floor ? record.floor : ''].filter(Boolean).join(' · ');
  const said = ['story', 'state'].filter(name => record?.[name]).map(name => `<p class="bl-room-${name}"><span>${name === 'story' ? 'Its story' : 'Now'}</span>${esc(record[name])}</p>`).join('');
  const things = list ? compact ? `<details class="bl-room-things"><summary>${pieces.length} ${pieces.length === 1 ? 'thing' : 'things'} here</summary><ul>${list}</ul></details>` : `<ul class="bl-room-things">${list}</ul>` : '';
  if (compact) return `<div class="bl-room-about">${said}<p class="bl-room-size">${esc(size)}</p>${things}</div>`;
  return `<section class="bl-inspector-section bl-room-about"><header class="bl-section-heading"><div><span class="bl-eyebrow">About this room</span><h2>${esc(room.name)}</h2></div></header>${said}<p class="bl-room-size">${esc(size)}</p>${things}${record ? '' : `<p class="bl-section-help">The story has not described this room yet, so its size and furniture are a guess.</p>`}</section>`;
}
// What the story says of the ground outside, and what is there.
function groundAbout(building, ground, compact) {
  const record = asFound(building.outside?.record), names = [...new Set([...ground.ways, ...ground.rings, ...ground.pieces].map(item => item.name).filter(Boolean))];
  const said = ['story', 'state'].filter(name => record?.[name]).map(name => `<p class="bl-room-${name}"><span>${name === 'story' ? 'Its story' : 'Now'}</span>${esc(record[name])}</p>`).join(''), list = names.map(name => `<li>${esc(name)}</li>`).join(''), size = `About 25 m around ${building.name}`;
  if (compact) return `<div class="bl-room-about">${said}<p class="bl-room-size">${esc(size)}</p><details class="bl-room-things"><summary>${names.length} ${names.length === 1 ? 'thing' : 'things'} here</summary><ul>${list}</ul></details></div>`;
  return `<section class="bl-inspector-section bl-room-about"><header class="bl-section-heading"><div><span class="bl-eyebrow">Outside</span><h2>${esc(building.name)}</h2></div></header>${said}<p class="bl-room-size">${esc(size)}</p><ul class="bl-room-things">${list}</ul>${ground.told ? '' : '<p class="bl-section-help">The story has not described the outside yet, so this is a guess.</p>'}</section>`;
}
// "Rose garden, Roswaal Mansion" is the rose garden.
const outdoorName = place => { const near = placeKey(place.near), part = String(place.text ?? '').split(/[,;|()]/u).map(item => item.trim()).find(item => item && !placeKey(item).includes(near) && !/^\d|\bfloor$/iu.test(item)); return part ?? `Outside ${place.near}`; };
// You and whoever is out there, each where their position says. among: only these people.
function outdoorPeople(view, ground, among = null) {
  const world = view.world, colors = peopleColors(world.cast, colorLookup(view.state)), cast = world.cast.map((person, index) => ({ id: `person_${index + 1}`, name: person.name, kind: 'known', color: colors[index], position: person.position })).filter(person => !among || among.has(placeKey(person.name)) && OUT_THERE.test(person.position));
  return placeOutside(ground, among ? cast : [{ id: 'self', name: world.user || '{user}', kind: 'user', color: '#6EA8F5', position: world.userPosition }, ...cast], among ? '' : view.story.place.text);
}
// The building outside of which the story is, when its ground can be shown.
const openAt = story => story.place.status === 'outside' && story.place.beside && story.grounds(story.place.beside) ? story.place.beside : null;
function pickView(view, story, plan) {
  if (!browsing && openAt(story)) openView = view; else indoorView = view;
  if (view !== 'room' || !plan) return;
  // "This room" is one you can look into, on its own floor: a room nobody has seen gives way to yours.
  const { location } = plan, at = placeStamp(story), pick = picks.get(location.id), chosen = pick?.at === at ? roomFor(location, pick.roomId) : null;
  if (chosen?.unexplored) picks.delete(location.id);
  const room = chosen && !chosen.unexplored ? chosen : browsing || openAt(story) ? null : roomFor(location, plan.roomOf(story.place.room));
  if (room) floors.set(location.id, { level: levelOf(room), at });
}
const SHAPE_WORDS = (room, record) => room.shape ? record?.shape ? shapeWords(record.shape) : SHAPE_LABELS.find(item => item.id === room.shape.kind)?.label ?? '' : '';
// compact: the World State pop-up's version, with nothing to save or edit.
function planPanel(view, building, room, { here = true, compact = false, open = false } = {}) {
  const plan = view.story.plan(building), location = plan.location, currentId = here && !open ? plan.roomOf(room) : '', ground = view.story.grounds(building);
  // A room you picked stays picked until the story moves on.
  const pick = picks.get(location.id), selected = pick?.at === placeStamp(view.story) ? pick.roomId : '', selectedId = roomFor(location, selected) ? selected : currentId;
  let scene = { mode: 'inside', locationId: location.id, roomId: currentId || location.rooms[0].id, occupants: [] }, placed = {};
  if (currentId) placed = placePeople(location, currentId, view.world.cast, colorLookup(view.state), { name: view.world.user, position: view.world.userPosition, was: view.world.userWas });
  if (placed.scene) scene = placed.scene;
  // Out of doors nobody is in a room; indoors, whoever is outside is drawn there.
  const outdoors = !ground || !here ? [] : open ? outdoorPeople(view, ground) : (placed.away ?? []).length ? outdoorPeople(view, ground, new Set(placed.away.map(person => placeKey(person.name)))) : [];
  // Which way they look, from the same words. Only drawn, never saved.
  const positions = new Map([['self', view.world.userPosition], ...view.world.cast.map((person, index) => [`person_${index + 1}`, person.position])]);
  const faces = new Map([...facingInside(location, scene.occupants, positions, view.world.user), ...outdoors.length ? facingOutside(ground, outdoors, positions, view.world.user) : []]);
  const currentLevel = open ? 1 : currentId ? levelOf(roomFor(location, currentId)) : here ? view.story.place.level ?? null : null, level = shownLevel(location, currentLevel ?? 1, placeStamp(view.story));
  // Close up: the room you picked, or the one you are in.
  const target = roomFor(location, selectedId), mode = (open ? openView : indoorView) === 'room' && !!target && !target.unexplored && levelOf(target) === level ? 'room' : 'whole', close = mode === 'room';
  // The whole building stands in 25 meters of its ground; a cellar has none.
  const wide = !close && !!ground && level > 0, kind = close ? 'room' : wide ? 'grounds' : '';
  const diagram = renderBuildingDiagram(location, scene, { selectedRoomId: selectedId, focus: close ? selectedId : '', zoom: zooms.get(zoomKey(location, kind)) || 1, idPrefix: 'story-' + location.id, moveHere: false, here: !!currentId, level, everyone: open ? outdoors : [...placed.drawn ?? [], ...placed.left ?? [], ...placed.away ?? []], pins: currentId ? pinsOf(location, currentId, room?.record) : [], faces, ...(wide ? { grounds: ground, outdoors } : {}) });
  const missing = here && !open && room && !currentId, picker = floorPicker(location, level, open ? null : currentLevel);
  const about = open && !close ? groundAbout(building, ground, compact) : target && !target.unexplored ? roomAbout(location, target, building.rooms.find(item => plan.roomOf(item) === target.id)?.record, compact) : '', toggle = currentId || target && !target.unexplored ? viewToggle(location, mode) : '';
  const people = here ? open ? peopleSection(view.world, { drawn: outdoors }) : peopleSection(view.world, placed, currentId ? location : null, currentId) : '';
  if (compact) return { zoom: wide ? zoomControls(location, kind, true) : '', location, level, currentLevel, diagram, missing, about, toggle, picker, people, rooms: roomsSection(view.story, building, plan, currentId, selectedId, true), selected: selectedId && selectedId !== currentId ? roomFor(location, selectedId) : null, saved: plan.saved };
  const unsaved = plan.saved ? building.rooms.filter(item => !plan.roomOf(item)) : [];
  const callout = missing ? `<div class="bl-track-callout">${icon('info')}<span><strong>${esc(room.name)}</strong> is where the story is, but it isn’t on your saved plan of ${esc(location.name)} yet.</span>${trackButton(icon('plus') + `Add ${esc(room.name)}`, 'track-add-room', view.story, `data-building="${esc(building.key)}" data-room="${esc(room.key)}"`, 'btn btn-sm btn-primary')}${unsaved.length > 1 ? trackButton(`Add all ${unsaved.length} missing rooms`, 'track-add-all', view.story, `data-building="${esc(building.key)}"`, 'btn btn-sm') : ''}</div>` : '';
  const bare = plan.saved && !missing && !location.furniture.length && !location.openings.length && !location.rooms.some(item => item.kind === 'hall');
  const flat = plan.saved && !missing && levelsOf(location).length < 2 && building.rooms.some(item => item.level !== 1);
  const guessed = plan.saved && !missing && !bare && !flat && guessedFloors(location, building).length > 0;
  const plain = bare || flat || guessed ? `<div class="bl-track-callout">${icon('info')}<span>${bare ? 'This saved plan has no hallways, doors or furniture yet.' : guessed ? 'This saved plan has a floor the story never mentioned. Redrawn, it goes without it.' : 'This saved plan has one floor, but the story has been on more.'}</span>${trackButton('Redraw it', 'track-redraw', view.story, `data-building="${esc(building.key)}"`, 'btn btn-sm btn-primary')}</div>` : '';
  const title = open ? `${esc(outdoorName(view.story.place))} <span>· You are here</span>` : here && currentLevel !== null && level !== currentLevel ? `${levelName(level)} <span>· You are ${currentLevel < 0 ? 'in the basement' : `on the ${levelName(currentLevel).toLowerCase()}`}</span>` : here ? (room ? `${esc(room.name)} <span>· You are here</span>` : `${esc(location.name)} <span>· Room not named</span>`) : esc(location.name);
  const eyebrow = open ? (ground.told ? 'As the story tells it' : 'Sketch from the story') : plan.saved ? 'Your saved floor plan' : 'Sketch from the story';
  const kindNote = open ? `${icon('info')}${ground.told ? 'The ground around the building, as the replies describe it.' : 'A guess from the kind of place, until a reply describes it.'}` : plan.saved ? `${icon('save')}Saved layout` : `${icon('info')}A sketch: rooms appear as the story visits them. The rest of the building is a guess until you save and edit it.`;
  const selectedRoom = selectedId && selectedId !== currentId ? roomFor(location, selectedId) : null;
  const visit = selectedRoom ? building.rooms.find(item => plan.roomOf(item) === selectedRoom.id) : null;
  const inspect = selectedRoom ? `<section class="bl-inspector-section"><span class="bl-eyebrow">Selected room</span><h2>${esc(selectedRoom.unexplored ? 'Not explored yet' : selectedRoom.name)}</h2><p class="bl-section-help">${selectedRoom.unexplored ? 'The story has not been in here. It appears once it does.' : visit ? `The story was here ${visit.visits === 1 ? 'once' : `${visit.visits} times`}, last in ${esc(replyLabel(visit.last))}.` : selectedRoom.kind === 'hall' ? 'It joins the rooms on this floor.' : 'The story has not been here yet.'}</p></section>` : '';
  return `<div class="bl-workbench"><section class="bl-plan-panel" aria-label="Floor plan of ${esc(location.name)}"><header class="bl-plan-toolbar"><div><span class="bl-eyebrow">${eyebrow}</span><h2>${title}</h2></div><div class="bl-plan-actions">${toggle}${zoomControls(location, kind)}</div></header>${callout}${plain}${picker}${diagram}<footer class="bl-plan-caption"><span>${wide ? `${meters(ground.width)} × ${meters(ground.height)} m` : `${roomCount(location)} · ${meters(location.width)} × ${meters(location.height)} m`}</span><span>${kindNote}</span></footer></section><aside class="bl-inspector" aria-label="People and rooms">${people}${inspect}${about}${roomsSection(view.story, building, plan, currentId, selectedId)}${here ? otherBuildings(view.story, building.key) : ''}</aside></div>`;
}
function storyMessage(art, eyebrow, title, text, extra = '') {
  return `<section class="bl-outside bl-track-empty"><div class="bl-outside-art" aria-hidden="true">${icon(art)}</div><span class="bl-eyebrow">${esc(eyebrow)}</span><h2>${esc(title)}</h2><p>${text}</p>${extra}</section>`;
}
function trackedBuildingView(state) {
  const story = trackStory(state), { world, place } = story;
  const view = { story, world, state };
  const editor = button(icon('pen') + ' Edit saved layouts', 'open-saved-editor', '', 'btn btn-sm btn-subtle');
  let heading, actions = '', body;
  const browsed = browsing ? story.buildings.find(item => item.key === browsing) : null;
  if (browsing && !browsed) browsing = '';
  const source = place.text ? `<small class="bl-track-source">World State location, ${esc(replyLabel(place.index))}: “${esc(place.text)}”${place.inferred ? ' (same building as before)' : ''}</small>` : '';
  const saveOrEdit = building => story.plan(building).saved
    ? trackButton(icon('pen') + ' Edit this layout', 'track-edit', story, `data-building="${esc(building.key)}"`, 'btn btn-sm')
    : trackButton(icon('save') + ' Save as a layout', 'track-save', story, `data-building="${esc(building.key)}"`, 'btn btn-sm btn-primary');
  if (browsed) {
    heading = `<span class="bl-eyebrow">Building in this story</span><strong>${esc(browsed.name)}</strong><small class="bl-track-source">The story is not here now.</small>`;
    actions = saveOrEdit(browsed) + trackButton('Back to where the story is', 'track-back', story, '', 'btn btn-sm');
    body = planPanel(view, browsed, null, { here: false });
  } else if (!world.tracking || !world.requested || world.locationOff) {
    heading = `<span class="bl-eyebrow">Where the story is now</span><strong>Not followed</strong>`;
    const why = world.tracking && world.requested ? 'World State’s Location is switched off, so replies don’t report where the story is. Switch it on in World State.'
      : 'World State is off, so the Building Layout can’t see where the story is. Switch World State on to see the floor plan. Your saved layouts can still be edited.';
    body = storyMessage('compass', 'Building Layout', 'The story’s location isn’t tracked', esc(why), `<button type="button" class="btn" data-nav="world">${icon('globe')}Open World State</button>`);
  } else if (place.status === 'inside') {
    heading = `<span class="bl-eyebrow">Where the story is now</span><strong>${place.room ? `${bdi(place.room.name)} · ` : ''}${bdi(place.building.name)}</strong>${source}`;
    actions = saveOrEdit(place.building);
    body = planPanel(view, place.building, place.room);
  } else if (openAt(story)) {
    heading = `<span class="bl-eyebrow">Where the story is now</span><strong>${bdi(outdoorName(place))} · ${bdi(place.beside.name)}</strong>${source}`;
    actions = place.beside.rooms.length ? saveOrEdit(place.beside) : '';
    body = planPanel(view, place.beside, null, { open: true });
  } else {
    const titles = { none: 'No location yet', outside: place.near ? `Outside ${place.near}` : 'Outdoors', room: place.room || 'A room', elsewhere: place.text || 'Somewhere else' };
    heading = `<span class="bl-eyebrow">Where the story is now</span><strong>${esc(titles[place.status] || place.text)}</strong>${source}`;
    const texts = { ...NOT_PLACED,
      none: 'The Building Layout follows the World State’s location. It shows a floor plan once a reply says which building and room the story is in.',
      outside: 'The story is in the open air, so there is no floor plan to show. It appears again when the story goes inside a building.',
    };
    body = `<div class="bl-workbench bl-track-away">${storyMessage(place.status === 'outside' ? 'sun' : 'compass', 'Building Layout', titles[place.status] || place.text, esc(texts[place.status] || texts.elsewhere))}<aside class="bl-inspector" aria-label="People and buildings">${peopleSection(world)}${otherBuildings(story)}</aside></div>`;
  }
  return `<div class="bl-workspace bl-tracked" data-story="${esc(story.stamp)}"><div class="bl-toolbar"><div class="bl-location-heading"><span class="bl-location-symbol">${icon('home')}</span><div>${heading}</div></div><div class="bl-toolbar-actions">${actions}${editor}</div></div>${body}</div>`;
}

// ---- The World State pop-up's tab ----------------------------------------------
// The floor plan of the building the story is in, to look at: the floors, the
// rooms seen so far and who is where. Kept until something it shows changes, so
// a pop-up redrawn for another reason costs nothing.
let panel = null;
export function renderBuildingPanel(state) {
  const story = trackStory(state), { world, place } = story, foot = '<button type="button" class="btn btn-sm btn-subtle" data-nav="layout">' + icon('home') + 'Open Building Layout</button>';
  const note = (title, text) => `<div class="bl-panel is-away"><div class="bl-panel-note"><span aria-hidden="true">${icon(place.status === 'outside' ? 'sun' : 'compass')}</span><h3>${esc(title)}</h3><p>${esc(text)}</p></div><footer class="rp-panel-foot"><span></span>${foot}</footer></div>`;
  if (!world.tracking || !world.requested || world.locationOff) return note('The story’s location isn’t tracked', 'Turn on the World State and its Location to see the floor plan here.');
  const open = openAt(story), building = open ?? place.building;
  if (place.status !== 'inside' && !open) return note(place.status === 'outside' ? (place.near ? `Outside ${place.near}` : 'Outdoors') : place.status === 'none' ? 'No location yet' : place.room || place.text || 'Somewhere else', place.status === 'none' ? 'A floor plan appears once a reply says which building the story is in.' : NOT_PLACED[place.status] || 'A floor plan appears when the story goes inside a building.');
  const colors = colorLookup(state), at = placeStamp(story);
  const key = JSON.stringify([story.stamp, at, world.cast, world.cast.map(person => colors(person.name)), world.user, world.userPosition, world.userWas, building.rooms.map(room => [room.name, room.visits, room.last]), [...picks], [...floors], [...zooms], indoorView, openView, building.rooms.map(room => room.record ?? 0), building.outside?.record ?? 0, [...building.setting ?? []], world.sky ?? '', story.saved.map(item => [item.id, item.revision])]);
  if (panel?.key === key) return panel.html;
  const plan = planPanel({ story, world, state }, building, open ? null : place.room, { compact: true, open: !!open }), { location, currentLevel, selected } = plan;
  const where = open ? outdoorName(place) : place.room ? place.room.name : building.name, floor = !open && levelsOf(location).length > 1 && currentLevel !== null ? levelName(currentLevel) : '';
  const about = selected ? `<p class="bl-panel-picked"><strong>${esc(selected.unexplored ? 'Not explored yet.' : selected.name + '.')}</strong> ${selected.unexplored ? 'It appears once the story goes in.' : ''}</p>` : '';
  const missing = plan.missing ? `<p class="bl-panel-picked">${esc(place.room.name)} isn’t on your saved plan yet. Add it on the Building Layout page.</p>` : '';
  const html = `<div class="bl-panel"><section class="bl-panel-plan" aria-label="Floor plan of ${esc(location.name)}"><header><div><h3>${esc(where)}</h3><p>${[open || place.room ? bdi(building.name) : '', esc(floor)].filter(Boolean).join(' · ')}</p></div><div class="bl-panel-tools">${plan.toggle}${plan.picker}${plan.zoom}</div></header>${plan.diagram}${about}${missing}${plan.about}</section><aside class="bl-panel-side" aria-label="People and rooms">${plan.people}${plan.rooms}</aside><footer class="rp-panel-foot"><span>${esc(roomCount(location))}. ${plan.saved ? 'Your saved plan.' : 'Rooms appear as the story visits them; the rest is a guess.'}</span>${foot}</footer></div>`;
  panel = { key, html };
  return html;
}
// A click in that tab: picks a room or a floor and returns true, or false when
// it is something for the Building Layout page.
export function handleBuildingPanel(name, el, state) {
  const action = name.slice(7);
  const view = action.startsWith('view-') ? action.slice(5) : '';
  if (!view && action !== 'room-select' && action !== 'floor' && !ZOOMS.includes(action)) return false;
  const story = trackStory(state), plan = story.place.status === 'inside' ? story.plan(story.place.building) : openAt(story) ? story.plan(story.place.beside) : null;
  if (!plan || plan.location.id !== el.dataset.locationId) return true;
  if (view) { pickView(view, story, plan); return true; }
  if (ZOOMS.includes(action)) {
    const key = zoomKey(plan.location, 'grounds'), before = zooms.get(key) || 1, after = nextZoom(action, before, mostZoom(plan.location, 'grounds')), region = el.closest?.('.bl-panel')?.querySelector('.bd-scroll-region');
    zooms.set(key, after);
    // The middle of what you see stays in the middle.
    if (region) for (const [side, size] of [['left', region.clientWidth], ['top', region.clientHeight]]) scrolledTo[side] = (scrolledTo[side] + size / 2) * after / before - size / 2;
    return true;
  }
  const at = placeStamp(story), room = roomFor(plan.location, el.dataset.roomId || el.dataset.id), level = action === 'floor' ? Number(el.dataset.level) : room && levelOf(room);
  if (action === 'room-select' && room) { const was = picks.get(plan.location.id); picks.set(plan.location.id, { roomId: was?.at === at && was.roomId === room.id ? '' : room.id, at }); }
  if (levelsOf(plan.location).includes(level)) floors.set(plan.location.id, { level, at });
  return true;
}

export function renderBuildingLayout(state) {
  if (!state.nativeMode) return renderManualBuildingLayout(state);
  if (!savedLayoutEditor) return trackedBuildingView(state);
  return `<section class="bl-toolbar bl-editor-banner"><div><span class="bl-eyebrow">Saved layout editor</span><strong>Shape your saved buildings</strong><p class="bl-section-help">Rooms, doors and furniture you change here are kept with this chat. Where the story is still comes from the World State.</p></div>${button('Back to where the story is', 'close-saved-editor', '', 'btn btn-sm btn-primary')}</section>${renderManualBuildingLayout(state)}`;
}

function openLibrary(api) {
  const locations = getBuildingLocations(api.state), active = getActiveBuilding(api.state);
  api.modal({ title: 'Saved locations', body: `<p class="bl-modal-intro">Return to the same floor plan, or take your locations into a new chat.</p><div class="bl-location-list" data-layout-library>${locations.map(location => `<article class="bl-location-card"><span class="bl-location-card-icon">${icon('home')}</span><div><h3>${esc(location.name)}${active?.id === location.id ? badge('Inside') : ''}</h3><p>${roomCount(location)} · ${meters(location.width)} × ${meters(location.height)} m</p>${location.description ? `<small>${esc(location.description)}</small>` : ''}<div class="bl-library-actions">${button(active?.id === location.id ? 'Return to plan' : 'Enter building', 'enter', data(location), 'btn btn-sm btn-primary')}${button(icon('download') + ' Export', 'export-one', data(location), 'btn btn-sm btn-subtle')}${button(icon('trash'), 'location-remove', `${data(location)} aria-label="Remove ${esc(location.name)}"`, 'bl-square-button bl-danger')}</div></div></article>`).join('') || `<div class="bl-library-empty">${icon('home')}<h3>No saved locations yet</h3><p>Create a building when you enter it, or import a location from an earlier chat.</p></div>`}</div><p class="bl-library-note">Location files keep the rooms and furniture. Current people are not carried into another chat.</p>`, footer: `${button(icon('upload') + ' Import locations', 'import', '', 'btn bl-modal-secondary')}${button(icon('plus') + ' New building', 'location-new', '', 'btn btn-primary')}<button class="btn" data-action="close-modal">Done</button>` });
}
function openLocationEditor(api, location = null) {
  api.modal({ title: location ? 'Edit building' : 'Enter a new building', body: `<div class="bl-editor" data-layout-form="location" data-guard-changes ${stamp(location)}>${field('Building name', input('name', location?.name || '', 'maxlength="80" required placeholder="e.g. Willow House"'))}${field('Description (optional)', `<textarea name="description" rows="2" maxlength="800" placeholder="A short note to recognize this place">${esc(location?.description || '')}</textarea>`)}<div class="form-grid">${field('Plan width', numberInput('width', location?.width || 24, 2))}${field('Plan height', numberInput('height', location?.height || 18, 2))}</div><p class="bl-editor-help">Sizes are in half meters: 10 is 5 m. Rooms must fit inside these bounds. ${location ? 'Your rooms and furnishings stay in place.' : 'Start with one room, then shape the layout with the editor.'}</p></div>`, footer: cancel + button(location ? 'Save building' : 'Create & enter', 'location-save', '', 'btn btn-primary') });
}
function freeRoomSpace(location, level) {
  const fits = (x, y, width, height) => !location.rooms.some(room => levelOf(room) === level && x < room.x + room.width && x + width > room.x && y < room.y + room.height && y + height > room.y);
  for (const [w, h] of [[6, 5], [4, 4], [3, 3], [2, 2], [1, 1]]) {
    const width = Math.min(w, location.width), height = Math.min(h, location.height);
    for (let y = 0; y <= location.height - height; y += .5) for (let x = 0; x <= location.width - width; x += .5) if (fits(x, y, width, height)) return { x, y, width, height };
  }
  return null;
}
const SIDE_WORDS = { nw: 'top left corner', ne: 'top right corner', sw: 'bottom left corner', se: 'bottom right corner', north: 'top wall', east: 'right wall', south: 'bottom wall', west: 'left wall' };
const CORNERS = ['ne', 'nw', 'se', 'sw'], SIDES = ['north', 'east', 'south', 'west'];
const SHAPE_AT = { l: at => `${at} cut away`, u: at => `open to the ${at}`, t: at => `stem to the ${at}`, z: at => `${at} and the one across cut away`, triangle: (at, corner) => corner ? `${at} cut away` : `point at the ${at}` };
const SHAPE_CHOICES = SHAPE_LABELS.flatMap(({ id, label }) => ({ l: CORNERS, z: ['ne', 'nw'], u: SIDES, t: SIDES, alcove: SIDES, bay: SIDES, triangle: [...SIDES, ...CORNERS] }[id] ?? ['']).map(at => ({ id: at ? `${id}/${at}` : id, label: at ? `${label}, ${SHAPE_AT[id]?.(SIDE_WORDS[at], CORNERS.includes(at)) ?? SIDE_WORDS[at]}` : label })));
const shapeChoice = shape => shape ? shape.at && SHAPE_CHOICES.some(item => item.id === `${shape.kind}/${shape.at}`) ? `${shape.kind}/${shape.at}` : SHAPE_CHOICES.find(item => item.id === shape.kind || item.id.startsWith(`${shape.kind}/`))?.id ?? 'rectangle' : 'rectangle';
function openRoomEditor(api, location, room = null) {
  const at = room ? levelOf(room) : shownLevel(location, levelOf(selectedRoom(location, getBuildingScene(api.state)))), space = room ? null : freeRoomSpace(location, at);
  // Every floor the plan has, and one more either way.
  const levels = levelsOf(location), step = (level, by) => level + by === 0 ? by : level + by;
  const levelChoices = [...new Set([step(levels[0], -1), ...levels, step(levels.at(-1), 1), at])].filter(level => level >= LEVEL_RANGE.lowest && level <= LEVEL_RANGE.highest).sort((a, b) => a - b).map(level => ({ id: String(level), label: levelName(level) }));
  if (!room && !space) { api.toast('There is no free space for another room on this floor. Make the building larger under Building, or make a room smaller.', { error: true }); return; }
  const source = room || { id: '', name: '', ...space };
  api.modal({ title: room ? `Edit ${room.name}` : 'Add a room', body: `<div class="bl-editor" data-layout-form="room" data-guard-changes ${stamp(location)} data-id="${esc(source.id)}">${field('Room name', input('name', source.name, 'maxlength="80" required placeholder="e.g. Living room"'))}<div class="bl-coordinate-guide">${icon('compass')}Positions start at the top-left of the building.</div><div class="form-grid">${field('Left position (X)', numberInput('x', source.x, 0, location.width))}${field('Top position (Y)', numberInput('y', source.y, 0, location.height))}${field('Room width', numberInput('width', source.width, 1, location.width))}${field('Room height', numberInput('height', source.height, 1, location.height))}${field('Kind', select('kind', ROOM_KINDS, source.kind || 'room'))}${field('Floor', select('level', levelChoices, String(at)))}${field('Shape', select('shape', SHAPE_CHOICES, shapeChoice(source.shape)))}${field('Flooring', select('floor', [{ id: 'auto', label: 'Suits the room' }, ...FLOOR_TYPES], source.floor || 'auto'))}${field('Seen in the story', select('explored', [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'Not yet' }], source.unexplored ? 'no' : 'yes'))}</div><p class="bl-editor-help">Sizes are in half meters: 10 is 5 m. Hallways open into each other with no wall between. Rooms on one floor may share walls but cannot overlap. A room not seen yet is drawn under mist with a question mark. Move or resize furniture and openings first if they would no longer fit.${room && location.rooms.length === 1 ? ' Keep at least one room; rename or resize this room to reshape the building.' : ''}</p></div>`, footer: `${room && location.rooms.length > 1 ? button('Remove room', 'room-remove', data(location, room), 'btn btn-danger bl-modal-secondary') : ''}${cancel}${button(room ? 'Save room' : 'Add room', 'room-save', '', 'btn btn-primary')}` });
}
const TYPE_CHOICES = [...FURNITURE_TYPES].sort((a, b) => a.label.localeCompare(b.label, 'en'));
function openFurnitureEditor(api, location, item = null, roomId = '') {
  const room = roomFor(location, item?.roomId || roomId) || selectedRoom(location, getBuildingScene(api.state));
  if (!room) { api.toast('Add a room before placing furniture.'); return; }
  const source = item || { id: '', name: '', type: 'table', roomId: room.id, x: 1, y: 1, width: Math.min(2, room.width), height: Math.min(2, room.height), rotation: 0 };
  if (!item) { source.x = Math.max(0, (room.width - source.width) / 2); source.y = Math.max(0, (room.height - source.height) / 2); }
  api.modal({ title: item ? 'Edit furnishing' : 'Add furniture', body: `<div class="bl-editor" data-layout-form="furniture" data-guard-changes ${stamp(location)} data-id="${esc(source.id)}"><div class="form-grid">${field('Furniture type', select('type', TYPE_CHOICES, source.type))}${field('Room', select('roomId', roomOptions(location), source.roomId))}</div>${field('Label (optional)', input('name', source.name, 'maxlength="80" placeholder="e.g. Reading chair"'))}<div class="bl-coordinate-guide">${icon('compass')}Positions are measured from this room’s top-left.</div><div class="form-grid">${field('Left position (X)', numberInput('x', source.x))}${field('Top position (Y)', numberInput('y', source.y))}${field('Width', numberInput('width', source.width, .2))}${field('Depth', numberInput('height', source.height, .2))}${field('Facing', select('rotation', [0, 90, 180, 270].map(angle => ({ id: String(angle), label: `${angle}°` })), String(source.rotation)))}</div><p class="bl-editor-help">Sizes are in half meters: 2 is 1 m. Furniture must fit inside its room. Facing rotates the symbol within the chosen footprint.</p></div>`, footer: `${item ? button('Remove furnishing', 'furniture-remove', data(location, item), 'btn btn-danger bl-modal-secondary') : ''}${cancel}${button(item ? 'Save furnishing' : 'Add furnishing', 'furniture-save', '', 'btn btn-primary')}` });
}
function openOpeningEditor(api, location, item = null, roomId = '') {
  const room = roomFor(location, item?.roomId || roomId) || selectedRoom(location, getBuildingScene(api.state));
  if (!room) { api.toast('Add a room before placing a door or window.'); return; }
  const source = item || { id: '', roomId: room.id, type: 'door', wall: 'north', width: Math.min(1.5, room.width), offset: Math.max(0, (room.width - Math.min(1.5, room.width)) / 2) };
  api.modal({ title: item ? 'Edit door or window' : 'Add a door or window', body: `<div class="bl-editor" data-layout-form="opening" data-guard-changes ${stamp(location)} data-id="${esc(source.id)}"><div class="form-grid">${field('Opening', select('type', [{ id: 'door', label: 'Door' }, { id: 'window', label: 'Window' }], source.type))}${field('Room', select('roomId', roomOptions(location), source.roomId))}${field('Wall', select('wall', wallOptions, source.wall))}${field('Offset along wall', numberInput('offset', source.offset))}${field('Opening width', numberInput('width', source.width, .2))}</div><p class="bl-editor-help">Sizes are in half meters: 2 is 1 m. Offsets start at the left of top/bottom walls, or the top of left/right walls. Add a shared opening once; it cuts through the adjoining wall.</p></div>`, footer: `${item ? button('Remove opening', 'opening-remove', data(location, item), 'btn btn-danger bl-modal-secondary') : ''}${cancel}${button(item ? 'Save opening' : 'Add opening', 'opening-save', '', 'btn btn-primary')}` });
}
function openPersonEditor(api, location, person = null) {
  const scene = getBuildingScene(api.state), room = roomFor(location, person?.roomId || scene.roomId) || location.rooms[0];
  if (!room) { api.toast('Add a room before placing people.'); return; }
  const spot = person ? null : findFreeSpot(location, room.id, { x: room.width / 2, y: room.height / 2 }, scene.occupants);
  const source = person || { id: '', name: '', kind: 'known', color: nextColor(scene), roomId: room.id, ...(spot || { x: room.width / 2, y: room.height / 2 }) };
  api.modal({ title: person ? `Edit ${person.kind === 'user' && person.name === '{user}' ? 'yourself' : person.name}` : 'Add a person', body: `<div class="bl-editor" data-layout-form="person" data-guard-changes ${stamp(location)} data-id="${esc(source.id)}" data-user="${source.kind === 'user'}"><div class="form-grid">${field('Name', input('name', source.name, 'maxlength="80" placeholder="A name, or Unknown"'))}${source.kind === 'user' ? `<div class="bl-person-kind">${badge('Your character')}<p>Moving this marker also changes your current room.</p></div>` : field('Identity', select('kind', [{ id: 'known', label: 'Known character' }, { id: 'unknown', label: 'Unknown person' }], source.kind))}${field('Marker color', input('color', source.color, 'type="color"'))}${field('Room', select('roomId', roomOptions(location), source.roomId))}${field('Left position (X)', numberInput('x', source.x))}${field('Top position (Y)', numberInput('y', source.y))}</div><p class="bl-editor-help">Positions start at the room’s top-left. People keep a little space from the walls and from each other: if a spot is taken, they go to the nearest free one. The map shows the first letter of a name (two when names share one); unknown people use a question mark.</p></div>`, footer: `${person && person.kind !== 'user' ? button('Remove person', 'person-remove', data(location, person), 'btn btn-danger bl-modal-secondary') : ''}${cancel}${button(person ? 'Save person' : 'Add person', 'person-save', '', 'btn btn-primary')}` });
}
function confirmRemoval(api, title, body, action, attrs) {
  api.modal({ title, body: `<p>${body}</p>`, footer: cancel + button('Remove', action, `${attrs} data-epoch="${epoch}" data-context="${contextVersion}"`, 'btn btn-danger') });
}
function removalIsCurrent(el) {
  if (Number(el.dataset.epoch) !== epoch || Number(el.dataset.context) !== contextVersion) throw new TypeError('The scene changed. Open the removal action again.');
}
function exportLocations(api, locations) {
  if (!locations.length) { api.toast('There are no saved locations to export yet.'); return; }
  const payload = makeLocationPack(locations), blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), url = URL.createObjectURL(blob);
  const anchor = document.createElement('a'); anchor.href = url;
  anchor.download = locations.length === 1 ? `radiance-location-${locations[0].name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'building'}.json` : 'radiance-saved-locations.json';
  anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  api.toast('Location layout exported. Current people are not included.');
}
function importLocations(api) {
  const capturedEpoch = epoch, request = ++importRequest, picker = document.createElement('input');
  const openedLibrary = globalThis.document?.querySelector?.('[data-layout-library]');
  picker.type = 'file'; picker.accept = '.json,application/json';
  picker.onchange = async () => {
    try {
      const file = picker.files?.[0]; if (!file) return;
      if (file.size > 8000000) throw new TypeError('Choose a location file smaller than 8 MB.');
      const text = await file.text();
      if (epoch !== capturedEpoch || request !== importRequest) return;
      const incoming = readLocationPack(JSON.parse(text));
      const merged = mergeLocationPack(getBuildingLocations(api.state), incoming);
      const renamed = merged.renamed?.length ? ` ${merged.renamed.length === 1 ? `It was saved as “${merged.renamed[0].to}”` : `${merged.renamed.length} were saved with “(copy)” in their names`} so ${merged.renamed.length === 1 ? 'it' : 'they'} can be told apart from the ${merged.renamed.length === 1 ? 'one' : 'ones'} you have.` : '';
      if (epoch !== capturedEpoch || request !== importRequest) return;
      api.state.values['buildingLayout.locations'] = merged.locations;
      api.state.values['buildingLayout.scene'] = normalizeBuildingScene(getBuildingScene(api.state), merged.locations);
      const message = merged.added ? `${merged.added} ${merged.added === 1 ? 'location' : 'locations'} imported. Existing layouts were kept.${renamed}${merged.skipped ? ` ${merged.skipped} already saved.` : ''}` : 'These locations are already saved.';
      const sameLibrary = openedLibrary && globalThis.document?.querySelector?.('[data-layout-library]') === openedLibrary && openedLibrary.closest?.('dialog')?.open;
      api.changed(); renderKeepingPosition(api); api.toast(message);
      if (sameLibrary) openLibrary(api);
    } catch (error) { if (epoch === capturedEpoch && request === importRequest) api.toast(error.message || 'Could not import that location file.', { error: true }); }
  };
  picker.click();
}
function pickFloor(api, location, el, at = '') {
  const level = Number(el.dataset.level);
  if (levelsOf(location).includes(level)) floors.set(location.id, { level, at });
  renderKeepingPosition(api);
  focusLater(`.bl-floors [data-level="${level}"]`);
}
const ZOOMS = ['zoom-in', 'zoom-out', 'zoom-reset', 'zoom-fit'];
// 15% steps up to 150%; bigger buildings that can zoom further step by a quarter.
function nextZoom(action, before, limit) {
  const after = action === 'zoom-reset' ? 1 : action === 'zoom-in' ? (before < 1.5 ? before + .15 : before * 1.25) : (before > 1.5 ? Math.max(1.5, before / 1.25) : before - .15);
  return Math.round(Math.max(action === 'zoom-out' ? Math.min(ZOOM_OUT_FLOOR, before) : FIT_ZOOM_FLOOR, Math.min(limit, after)) * 100) / 100;
}
function zoomPlan(api, action, location, kind = '') {
  const key = zoomKey(location, kind), before = zooms.get(key) || 1;
  let after = nextZoom(action, before, mostZoom(location, kind));
  if (action === 'zoom-fit') {
    const region = globalThis.document?.querySelector?.('.bl-workspace .bd-scroll-region'), view = region?.querySelector('svg')?.getAttribute('viewBox')?.split(' ').map(Number);
    const space = region ? parseFloat(getComputedStyle(region).maxHeight) || globalThis.innerHeight * .72 : 0;
    after = region && view?.[2] ? Math.max(FIT_ZOOM_FLOOR, Math.min(1, Math.floor(space / (region.clientWidth * view[3] / view[2]) * 100) / 100)) : 1;
  }
  zooms.set(key, after); renderKeepingPosition(api, after / before);
  if (globalThis.document?.querySelector?.(`.bl-zoom [data-action="layout:${action}"]`)?.disabled) focusLater(`.bl-zoom [data-action="layout:${action === 'zoom-in' ? 'zoom-out' : 'zoom-in'}"]`);
}
// What the page offers while it follows the story. A button drawn for an
// earlier location does nothing once the story has moved on.
function storyAction(action, el, api) {
  const story = trackStory(api.state);
  const shown = (() => {
    const browsed = browsing && story.buildings.find(item => item.key === browsing);
    return browsed || (story.place.status === 'inside' ? story.place.building : openAt(story));
  })();
  if (action.startsWith('view-')) { pickView(action.slice(5), story, shown && story.plan(shown)); renderKeepingPosition(api); focusLater(`.bl-view [data-action="layout:${action}"]`); return true; }
  if (ZOOMS.includes(action) || action === 'room-select' || action === 'floor') {
    const plan = story.plan(shown);
    if (!plan || plan.location.id !== el.dataset.locationId) { api.render(); return true; }
    if (action === 'room-select') {
      const room = roomFor(plan.location, el.dataset.roomId || el.dataset.id);
      if (room) {
        const at = placeStamp(story), was = picks.get(plan.location.id);
        picks.set(plan.location.id, { roomId: was?.at === at && was.roomId === room.id ? '' : room.id, at });
        floors.set(plan.location.id, { level: levelOf(room), at });
        renderKeepingPosition(api);
      }
    } else if (action === 'floor') pickFloor(api, plan.location, el, placeStamp(story));
    else zoomPlan(api, action, plan.location, ['room', 'grounds'].find(kind => globalThis.document?.querySelector?.(`.bl-workspace .bd-building-diagram.is-${kind}`)) ?? '');
    return true;
  }
  if (!action.startsWith('track-')) return true;
  if (el.dataset.story !== story.stamp) { api.render(); api.toast('The story moved on while this page was open. Here is where it is now.'); return true; }
  if (action === 'track-back') { browsing = ''; api.render(); return true; }
  const building = story.buildings.find(item => item.key === el.dataset.building);
  if (!building) { api.render(); return true; }
  if (action === 'track-view') { browsing = building.key === story.place.building?.key && story.place.status === 'inside' ? '' : building.key; api.render(); return true; }
  const saved = getBuildingLocations(api.state), stored = savedFor(building, saved);
  // What the page shows: the saved plan with what the story said since.
  const existing = stored && (story.plan(building)?.location ?? stored);
  const keep = (locations, message) => {
    api.state.values['buildingLayout.locations'] = normalizeBuildingLocations(locations, { strict: true });
    api.state.values['buildingLayout.scene'] = normalizeBuildingScene(getBuildingScene(api.state), api.state.values['buildingLayout.locations']);
    contextVersion++; api.changed(); renderKeepingPosition(api); api.toast(message);
  };
  if (action === 'track-save') {
    if (existing) { api.render(); return true; }
    if (saved.length >= BUILDING_LIMITS.locations) throw new TypeError(`You can keep up to ${BUILDING_LIMITS.locations} saved buildings. Remove one under Edit saved layouts first.`);
    const sketch = { ...sketchBuilding(building, unique('building', saved)), edited: false };
    sketch.description = `${STARTED} Edit it to match the building.`;
    keep([...saved, sketch], `${sketch.name} is saved. Use Edit this layout to move and resize its rooms.`);
    return true;
  }
  if (!existing) { api.render(); return true; }
  if (action === 'track-redraw' || action === 'track-redraw-confirm') {
    if (action === 'track-redraw') {
      api.modal({ title: `Redraw ${existing.name}?`, body: `<p>This draws <strong>${esc(existing.name)}</strong> again with hallways, doors, windows and furniture. Its rooms stay; their sizes and positions change, and anything you placed is replaced.</p>`, footer: cancel + trackButton('Redraw', 'track-redraw-confirm', story, `data-building="${esc(building.key)}"`, 'btn btn-primary') });
      return true;
    }
    const next = redrawBuilding(existing, building.rooms);
    api.closeModal();
    keep(saved.map(item => item.id === existing.id ? next : item), `${existing.name} is redrawn.`);
    return true;
  }
  if (action === 'track-edit') {
    const room = story.place.status === 'inside' && story.place.building === building ? savedRoomFor(existing, story.place.room) : null;
    const start = room || existing.rooms[0];
    const user = { id: 'self', name: '{user}', kind: 'user', color: '#6EA8F5', roomId: start.id, x: start.width / 2, y: start.height / 2 };
    if (JSON.stringify(existing) !== JSON.stringify(stored)) { saved.splice(saved.indexOf(stored), 1, structuredClone(existing)); api.state.values['buildingLayout.locations'] = normalizeBuildingLocations(saved, { strict: true }); }
    const scene = normalizeBuildingScene({ mode: 'inside', locationId: existing.id, roomId: start.id, occupants: [user] }, saved);
    api.state.values['buildingLayout.scene'] = settleOccupants(existing, scene, { [user.id]: { avoidFurniture: true } }).scene;
    savedLayoutEditor = true; editing.add(existing.id); selectedRooms.set(existing.id, start.id); contextVersion++; importRequest++;
    api.changed(); api.render(); return true;
  }
  if (action === 'track-add-room' || action === 'track-add-all') {
    const rooms = action === 'track-add-all' ? building.rooms.filter(room => !savedRoomFor(existing, room)) : building.rooms.filter(room => room.key === el.dataset.room && !savedRoomFor(existing, room));
    if (!rooms.length) { api.render(); return true; }
    if (existing.rooms.length + rooms.length > BUILDING_LIMITS.rooms) throw new TypeError(`A saved building can hold ${BUILDING_LIMITS.rooms} rooms. Remove a room from ${existing.name} first.`);
    let next = existing;
    for (const room of rooms) next = addRoomTo(next, room.name, room.level, secretBeside(building.rooms, room)?.name);
    keep(saved.map(item => item.id === existing.id ? next : item), rooms.length === 1 ? `${rooms[0].name} added to ${existing.name}. Move or resize it under Edit this layout.` : `${rooms.length} rooms added to ${existing.name}. Move or resize them under Edit this layout.`);
    return true;
  }
  return true;
}
export async function handleBuildingAction(name, el, api) {
  if (!name.startsWith('layout:')) return false;
  const action = name.slice(7);
  try {
    if (api.state.nativeMode) {
      if (action === 'open-saved-editor' || action === 'close-saved-editor') {
        savedLayoutEditor = action === 'open-saved-editor';
        contextVersion++; importRequest++;
        api.render(); return true;
      }
      if (!savedLayoutEditor) return storyAction(action, el, api);
      if (action.startsWith('track-')) return true;
    } else if (action.startsWith('track-') || ['open-saved-editor','close-saved-editor'].includes(action)) return true;
    if (action === 'library') { openLibrary(api); return true; }
    if (action === 'import') { importLocations(api); return true; }
    if (action === 'export-all') { exportLocations(api, getBuildingLocations(api.state)); return true; }
    if (action === 'export-one') { const location = getBuildingLocations(api.state).find(item => item.id === el.dataset.locationId); if (location) exportLocations(api, [location]); return true; }
    if (action === 'location-new') { openLocationEditor(api); return true; }
    if (action === 'enter') {
      const location = getBuildingLocations(api.state).find(item => item.id === el.dataset.locationId);
      if (!location) { api.toast('That saved building is no longer available.'); return true; }
      if (getActiveBuilding(api.state)?.id === location.id) { api.closeModal(); api.render(); }
      else enterLocation(api, location);
      return true;
    }
    if (action === 'location-remove') {
      const location = getBuildingLocations(api.state).find(item => item.id === el.dataset.locationId);
      if (location) confirmRemoval(api, 'Remove saved location?', `Remove <strong>${esc(location.name)}</strong> and its saved floor plan? Export it first if you want to keep a copy.`, 'location-remove-confirm', data(location));
      return true;
    }
    if (action === 'location-remove-confirm') {
      removalIsCurrent(el);
      const id = el.dataset.locationId, locations = getBuildingLocations(api.state).filter(item => item.id !== id);
      api.state.values['buildingLayout.locations'] = locations;
      api.state.values['buildingLayout.scene'] = normalizeBuildingScene(getBuildingScene(api.state), locations);
      selectedRooms.delete(id); editing.delete(id); zooms.delete(id); floors.delete(id); contextVersion++;
      finish(api, 'Saved location removed.'); return true;
    }
    if (action === 'location-save') {
      const { form } = checkedForm(api, el, 'location', false); if (!form) return true;
      const name = read(form, 'name'), width = numeric(form, 'width'), height = numeric(form, 'height'), description = read(form, 'description');
      if (!name) throw new TypeError('Give the building a name.');
      if (form.dataset.locationId) {
        const location = activeLocation(api, form.dataset.locationId); if (!location) return true;
        if (Number(form.dataset.revision) !== location.revision) throw new TypeError('The layout changed. Reopen this editor.');
        const moved = commitLocation(api, location, { ...clone(location), name, description, width, height }); if (moved) finish(api, 'Building updated.' + movedNote(moved));
      } else {
        const locations = getBuildingLocations(api.state), location = createBuildingLocation(name, unique('building', locations));
        Object.assign(location, { description, width, height });
        location.rooms = location.rooms.map(room => ({ ...room, x: 0, y: 0, width: Math.min(room.width, width), height: Math.min(room.height, height) }));
        const next = normalizeBuildingLocations([...locations, location], { strict: true });
        api.state.values['buildingLayout.locations'] = next;
        editing.add(location.id); enterLocation(api, next.find(item => item.id === location.id));
      }
      return true;
    }
    const location = activeLocation(api, el.dataset.locationId); if (!location) return true;
    const scene = getBuildingScene(api.state);
    if (action === 'leave') {
      api.state.values['buildingLayout.scene'] = outside(); contextVersion++; editing.delete(location.id);
      finish(api, 'You are outside. The saved floor plan is kept.', false);
    } else if (action === 'edit-mode') {
      if (editing.has(location.id)) editing.delete(location.id); else editing.add(location.id);
      renderKeepingPosition(api);
    } else if (ZOOMS.includes(action)) zoomPlan(api, action, location);
    else if (action === 'floor') {
      const rooms = location.rooms.filter(room => levelOf(room) === Number(el.dataset.level)), mine = rooms.find(room => room.id === scene.roomId) || rooms.find(room => !room.unexplored && room.kind !== 'hall') || rooms[0];
      if (mine) selectedRooms.set(location.id, mine.id);
      pickFloor(api, location, el);
    }
    else if (action === 'room-select') {
      const room = roomFor(location, el.dataset.roomId || el.dataset.id); if (room) { selectedRooms.set(location.id, room.id); floors.delete(location.id); renderKeepingPosition(api); }
    } else if (action === 'room-current') {
      const room = roomFor(location, el.dataset.roomId || el.dataset.id); if (!room) return true;
      const next = clone(scene), user = next.occupants.find(person => person.kind === 'user'); next.roomId = room.id; next.occupants = next.occupants.map(person => person.kind === 'user' ? { ...person, roomId: room.id, x: room.width / 2, y: room.height / 2 } : person);
      const moved = commitScene(api, next, user ? { [user.id]: { avoidFurniture: true } } : {}); contextVersion++; selectedRooms.set(location.id, room.id); floors.delete(location.id); finish(api, `Current room: ${room.name}.${movedNote(moved)}`, false);
      focusLater(`.bl-workspace .bd-room-control[data-room-id="${CSS.escape(room.id)}"]`);
    } else if (action === 'location-edit') openLocationEditor(api, location);
    else if (action === 'room-new') openRoomEditor(api, location);
    else if (action === 'room-edit') { const room = roomFor(location, el.dataset.id || el.dataset.roomId); if (room) openRoomEditor(api, location, room); }
    else if (action === 'furnish-empty') {
      const done = furnishEmptyRooms(location);
      if (!done.rooms) { api.toast(location.furniture.length >= BUILDING_LIMITS.furniture ? 'This building holds all the furniture it can.' : 'Every room already has furniture.'); return true; }
      const moved = commitLocation(api, location, done.location); if (moved) { api.toast(`${done.rooms} ${done.rooms === 1 ? 'room' : 'rooms'} furnished.` + movedNote(moved)); renderKeepingPosition(api); }
    }
    else if (action === 'room-save') {
      const checked = checkedForm(api, el, 'room'); if (!checked.location) return true;
      const form = checked.form, next = clone(checked.location), id = form.dataset.id || unique('room', next.rooms);
      const was = next.rooms.find(item => item.id === id), [kind, at] = (read(form, 'shape') || 'rectangle').split('/');
      const kept = Object.fromEntries(Object.entries(was ?? {}).filter(([name]) => ['own', 'told', 'gone', 'tone'].includes(name)));
      const record = { ...kept, ...(kind === 'rectangle' ? {} : { shape: { kind, ...(at ? { at } : {}) } }), id, name: read(form, 'name'), x: numeric(form, 'x'), y: numeric(form, 'y'), width: numeric(form, 'width'), height: numeric(form, 'height'), kind: read(form, 'kind') || 'room', floor: read(form, 'floor') || 'auto', level: Number(read(form, 'level')) || 1, ...(read(form, 'explored') === 'no' ? { unexplored: true } : {}) };
      if (form.dataset.id && !next.rooms.some(item => item.id === id)) throw new TypeError('That room was removed.');
      next.rooms = form.dataset.id ? next.rooms.map(item => item.id === id ? record : item) : [...next.rooms, record];
      const moved = commitLocation(api, checked.location, next); if (moved) { selectedRooms.set(location.id, id); floors.delete(location.id); finish(api, 'Room saved.' + movedNote(moved)); }
    } else if (action === 'room-remove') {
      if (location.rooms.length <= 1) throw new TypeError('Keep at least one room. Rename or resize it to reshape the building.');
      const room = roomFor(location, el.dataset.id);
      if (room) {
        const leaving = scene.occupants.filter(person => person.roomId === room.id && person.kind !== 'user').map(person => esc(person.name)), next = location.rooms.find(item => item.id !== room.id);
        const people = `${leaving.length ? ` ${listNames(leaving)} ${leaving.length === 1 ? 'is' : 'are'} in this room and will leave the scene.` : ''}${scene.roomId === room.id ? ` You will move to ${esc(next.name)}.` : ''}`;
        confirmRemoval(api, 'Remove this room?', `Remove <strong>${esc(room.name)}</strong>, its furniture and openings?${people}`, 'room-remove-confirm', data(location, room));
      }
    } else if (action === 'room-remove-confirm') {
      removalIsCurrent(el);
      if (location.rooms.length <= 1) throw new TypeError('Keep at least one room. Rename or resize it to reshape the building.');
      const next = clone(location), id = el.dataset.id;
      next.rooms = next.rooms.filter(item => item.id !== id); next.furniture = next.furniture.filter(item => item.roomId !== id); next.openings = next.openings.filter(item => item.roomId !== id);
      const moved = commitLocation(api, location, next); if (moved) { contextVersion++; selectedRooms.delete(location.id); finish(api, 'Room removed.' + movedNote(moved)); }
    } else if (action === 'furniture-new') openFurnitureEditor(api, location, null, el.dataset.roomId);
    else if (action === 'furniture-edit') { if (Date.now() < suppressClickUntil) return true; const item = location.furniture.find(item => item.id === el.dataset.id); if (item) openFurnitureEditor(api, location, item); }
    else if (action === 'furniture-rotate') { const item = location.furniture.find(entry => entry.id === el.dataset.id); if (item) commitEdit(api, location, turnFurniture(location, item.id), `${item.name} turned.`); }
    else if (action === 'furniture-save') {
      const checked = checkedForm(api, el, 'furniture'); if (!checked.location) return true;
      const { form } = checked, next = clone(checked.location), id = form.dataset.id || unique('furniture', next.furniture);
      if (form.dataset.id && !next.furniture.some(item => item.id === id)) throw new TypeError('That furnishing was removed.');
      const record = { id, name: read(form, 'name') || furnitureLabel(read(form, 'type')), roomId: read(form, 'roomId'), type: read(form, 'type'), x: numeric(form, 'x'), y: numeric(form, 'y'), width: numeric(form, 'width'), height: numeric(form, 'height'), rotation: numeric(form, 'rotation') };
      next.furniture = form.dataset.id ? next.furniture.map(item => item.id === id ? { ...item, ...record } : item) : [...next.furniture, record];
      const moved = commitLocation(api, checked.location, next); if (moved) { selectedRooms.set(location.id, record.roomId); finish(api, 'Furniture saved.' + movedNote(moved)); }
    } else if (action === 'opening-new') openOpeningEditor(api, location, null, el.dataset.roomId);
    else if (action === 'opening-edit') { if (Date.now() < suppressClickUntil) return true; const item = location.openings.find(item => item.id === el.dataset.id); if (item) openOpeningEditor(api, location, item); }
    else if (action === 'opening-save') {
      const checked = checkedForm(api, el, 'opening'); if (!checked.location) return true;
      const { form } = checked, next = clone(checked.location), id = form.dataset.id || unique('opening', next.openings);
      if (form.dataset.id && !next.openings.some(item => item.id === id)) throw new TypeError('That opening was removed.');
      const record = { id, roomId: read(form, 'roomId'), type: read(form, 'type'), wall: read(form, 'wall'), offset: numeric(form, 'offset'), width: numeric(form, 'width') }, was = next.openings.find(item => item.id === id);
      if (was?.note && was.type === record.type) record.note = was.note;
      next.openings = form.dataset.id ? next.openings.map(item => item.id === id ? record : item) : [...next.openings, record];
      const moved = commitLocation(api, checked.location, next); if (moved) { selectedRooms.set(location.id, record.roomId); finish(api, 'Opening saved.' + movedNote(moved)); }
    } else if (action === 'person-new') openPersonEditor(api, location);
    else if (action === 'person-edit') { if (Date.now() < suppressClickUntil) return true; const person = scene.occupants.find(item => item.id === el.dataset.id); if (person) openPersonEditor(api, location, person); }
    else if (action === 'person-save') {
      const checked = checkedForm(api, el, 'person'); if (!checked.location) return true;
      const { form } = checked, next = clone(getBuildingScene(api.state)), existing = next.occupants.find(item => item.id === form.dataset.id);
      if (form.dataset.id && !existing) throw new TypeError('That person is no longer in the building.');
      const kind = existing?.kind === 'user' ? 'user' : read(form, 'kind');
      const person = { id: form.dataset.id || unique('person', next.occupants), name: read(form, 'name') || (kind === 'unknown' ? 'Unknown' : ''), kind, color: read(form, 'color'), roomId: read(form, 'roomId'), x: numeric(form, 'x'), y: numeric(form, 'y') };
      next.occupants = existing ? next.occupants.map(item => item.id === person.id ? person : item) : [...next.occupants, person];
      if (kind === 'user') next.roomId = person.roomId;
      const moved = commitScene(api, next, { [person.id]: { avoidFurniture: false } }); if (kind === 'user' && next.roomId !== scene.roomId) contextVersion++;
      const placed = getBuildingScene(api.state).occupants.find(item => item.id === person.id);
      finish(api, (placed && Math.hypot(placed.x - person.x, placed.y - person.y) > .01 ? 'Person saved at the nearest free spot, so no one is hidden.' : 'Person saved.') + movedNote(moved));
    } else if (['furniture-remove', 'opening-remove', 'person-remove'].includes(action)) {
      const category = action.split('-')[0], source = category === 'person' ? scene.occupants : category === 'furniture' ? location.furniture : location.openings, record = source.find(item => item.id === el.dataset.id);
      if (record && !(category === 'person' && record.kind === 'user')) confirmRemoval(api, `Remove ${category === 'furniture' ? 'furnishing' : category}?`, `Remove <strong>${esc(record.name || (record.type === 'door' ? 'this door' : record.type === 'window' ? 'this window' : furnitureLabel(record.type)))}</strong> from the ${category === 'person' ? 'current scene' : 'saved layout'}?`, category + '-remove-confirm', data(location, record));
    } else if (['furniture-remove-confirm', 'opening-remove-confirm', 'person-remove-confirm'].includes(action)) {
      removalIsCurrent(el); const category = action.split('-')[0];
      if (category === 'person') { const next = clone(scene); next.occupants = next.occupants.filter(item => item.id !== el.dataset.id || item.kind === 'user'); commitScene(api, next); finish(api, 'Person removed from the scene.'); }
      else { const next = clone(location), key = category === 'furniture' ? 'furniture' : 'openings'; next[key] = next[key].filter(item => item.id !== el.dataset.id); const moved = commitLocation(api, location, next); if (moved) finish(api, (category === 'furniture' ? 'Furnishing removed.' : 'Opening removed.') + movedNote(moved)); }
    } else return false;
  } catch (error) { api.toast(error.message || 'That layout change could not be saved.', { error: true }); }
  return true;
}
// Moving a person by dragging or with the arrow keys (edit mode). Dropping in another
// room moves them there; moving yourself changes your current room.
function movePerson(api, location, id, room, x, y, announce) {
  const scene = getBuildingScene(api.state), person = scene.occupants.find(item => item.id === id);
  if (!person || !room) { renderKeepingPosition(api); return; }
  const next = clone(scene), spot = { x: round2(Math.max(0, Math.min(room.width, x))), y: round2(Math.max(0, Math.min(room.height, y))) };
  next.occupants = next.occupants.map(item => item.id === id ? { ...item, roomId: room.id, ...spot } : item);
  if (person.kind === 'user') next.roomId = room.id;
  const moved = commitScene(api, next, { [id]: { avoidFurniture: false } });
  if (person.kind === 'user' && room.id !== scene.roomId) { contextVersion++; selectedRooms.set(location.id, room.id); }
  api.changed(); renderKeepingPosition(api);
  const placed = getBuildingScene(api.state).occupants.find(item => item.id === id), name = capital(displayName(person));
  const taken = placed && Math.hypot(placed.x - spot.x, placed.y - spot.y) > .01 && scene.occupants.some(other => other.id !== id && other.roomId === room.id && Math.hypot(other.x - spot.x, other.y - spot.y) < PERSON_SPACING);
  const message = `${announce && room.id !== person.roomId ? `${name} ${name === 'You' ? 'are' : 'is'} now in ${room.name}.` : ''}${announce && taken ? ` That spot was taken, so ${name === 'You' ? 'you are' : name + ' is'} at the nearest free one.` : ''}${movedNote(moved)}`.trim();
  if (message) api.toast(message);
}
// Saves a drag or keyboard edit to the plan; people who had to step aside are named.
function commitEdit(api, location, next, message = '') {
  const moved = commitLocation(api, location, next);
  if (moved === false) return;
  api.changed(); renderKeepingPosition(api);
  const note = `${message}${movedNote(moved)}`.trim();
  if (note) api.toast(note);
}
const snapped = (value, fine) => fine ? Math.round(value * 10) / 10 : Math.round(value * 2) / 2;
function dropFurniture(api, location, id, dx, dy, fine) {
  const item = location.furniture.find(entry => entry.id === id), room = item && roomFor(location, item.roomId);
  if (!room) throw new TypeError('That furnishing is no longer in this building.');
  const middle = { x: room.x + item.x + item.width / 2 + dx, y: room.y + item.y + item.height / 2 + dy };
  const target = location.rooms.find(entry => levelOf(entry) === levelOf(room) && middle.x >= entry.x && middle.x <= entry.x + entry.width && middle.y >= entry.y && middle.y <= entry.y + entry.height);
  if (!target) throw new TypeError('Drop furniture inside a room.');
  const next = placeFurniture(location, id, target.id, snapped(room.x + item.x + dx - target.x, fine), snapped(room.y + item.y + dy - target.y, fine));
  commitEdit(api, location, next, target.id !== room.id ? `${item.name} moved to ${target.name}.` : '');
}
function svgPoint(svg, clientX, clientY) {
  const matrix = svg.getScreenCTM?.(); if (!matrix) return null;
  const point = svg.createSVGPoint(); point.x = clientX; point.y = clientY;
  return point.matrixTransform(matrix.inverse());
}
// Installed once by the shell: dragging people, and matching a name in the list with its marker.
export function installBuildingInteractions(api) {
  const doc = globalThis.document;
  if (!doc) return;
  const draggable = '.bl-workspace .bd-person[data-draggable="true"], .bl-workspace .bd-furniture[data-draggable="true"], .bl-workspace .bd-opening[data-draggable="true"], .bl-workspace .bd-resize-handle';
  doc.addEventListener('pointerdown', event => {
    const node = event.button === 0 ? event.target.closest?.(draggable) : null;
    if (!node) return;
    const kind = node.classList.contains('bd-person') ? 'person' : node.classList.contains('bd-furniture') ? 'furniture' : node.classList.contains('bd-opening') ? 'opening' : 'resize';
    const svg = node.ownerSVGElement, start = svgPoint(svg, event.clientX, event.clientY);
    if (!start) return;
    drag = { kind, node, svg, start, id: node.dataset.id, locationId: node.dataset.locationId, wall: node.dataset.wall, x: event.clientX, y: event.clientY, pointer: event.pointerId, moved: false };
    if (kind === 'resize') {
      const outline = svg.querySelector(`.bd-furniture[data-id="${CSS.escape(node.dataset.id)}"] .bd-item-focus`);
      drag.box = outline ? ['x', 'y', 'width', 'height'].map(name => Number(outline.getAttribute(name))) : null;
      drag.box = drag.box && [drag.box[0] + 4, drag.box[1] + 4, drag.box[2] - 8, drag.box[3] - 8];
    }
    if (kind === 'resize') event.preventDefault();
  });
  doc.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
    if (!drag.moved) {
      drag.moved = true; drag.node.classList.add('is-dragging'); drag.svg.classList.add('is-dragging'); drag.node.setPointerCapture?.(event.pointerId);
      if (drag.kind === 'resize' && drag.box) {
        drag.preview = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
        drag.preview.setAttribute('class', 'bd-drag-preview'); drag.preview.setAttribute('rx', '3'); drag.svg.appendChild(drag.preview);
      }
    }
    const point = svgPoint(drag.svg, event.clientX, event.clientY);
    if (point) {
      const dx = point.x - drag.start.x, dy = point.y - drag.start.y, horizontal = ['north', 'south'].includes(drag.wall);
      if (drag.kind === 'person') drag.node.setAttribute('transform', `translate(${point.x.toFixed(1)} ${point.y.toFixed(1)})`);
      else if (drag.kind === 'furniture') drag.node.setAttribute('transform', `translate(${dx.toFixed(1)} ${dy.toFixed(1)})`);
      else if (drag.kind === 'opening') drag.node.setAttribute('transform', `translate(${horizontal ? dx.toFixed(1) : 0} ${horizontal ? 0 : dy.toFixed(1)})`);
      else if (drag.preview) {
        const least = Number(drag.svg.dataset.unit) * .2, [x, y, width, height] = drag.box;
        for (const [name, value] of [['x', x], ['y', y], ['width', Math.max(least, width + dx)], ['height', Math.max(least, height + dy)]]) drag.preview.setAttribute(name, value.toFixed(1));
      }
    }
    event.preventDefault();
  });
  const end = event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const current = drag; drag = null;
    current.svg.classList.remove('is-dragging'); current.preview?.remove();
    if (!current.moved) return;
    suppressClickUntil = Date.now() + 400;
    const location = activeLocation(api, current.locationId), point = event.type === 'pointerup' ? svgPoint(current.svg, event.clientX, event.clientY) : null;
    if (!location || !point) { renderKeepingPosition(api); return; }
    const unit = Number(current.svg.dataset.unit), fine = event.shiftKey;
    const dx = (point.x - current.start.x) / unit, dy = (point.y - current.start.y) / unit;
    try {
      if (current.kind === 'person') {
        const gx = (point.x - Number(current.svg.dataset.offsetX)) / unit, gy = (point.y - Number(current.svg.dataset.offsetY)) / unit;
        // Only the floor on show can be dropped on: the one the person is on.
        const from = getBuildingScene(api.state).occupants.find(item => item.id === current.id), level = levelOf(roomFor(location, from?.roomId));
        const room = location.rooms.find(item => levelOf(item) === level && gx >= item.x && gx <= item.x + item.width && gy >= item.y && gy <= item.y + item.height);
        if (!room) throw new TypeError('Drop people inside a room.');
        movePerson(api, location, current.id, room, snapped(gx - room.x, fine), snapped(gy - room.y, fine), true);
      } else if (current.kind === 'furniture') dropFurniture(api, location, current.id, dx, dy, fine);
      else if (current.kind === 'resize') {
        const item = location.furniture.find(entry => entry.id === current.id);
        if (!item) throw new TypeError('That furnishing is no longer in this building.');
        commitEdit(api, location, resizeFurniture(location, item.id, snapped(item.width + dx, fine), snapped(item.height + dy, fine)));
      } else {
        const opening = location.openings.find(entry => entry.id === current.id);
        if (!opening) throw new TypeError('That door or window is no longer in this building.');
        commitEdit(api, location, slideOpening(location, opening.id, snapped(opening.offset + (['north', 'south'].includes(opening.wall) ? dx : dy), fine)));
      }
    } catch (error) { renderKeepingPosition(api); api.toast(error.message || 'That change could not be saved.', { error: true }); }
  };
  doc.addEventListener('pointerup', end); doc.addEventListener('pointercancel', end);
  const highlight = (event, on) => {
    const source = event.target.closest?.('.bl-workspace [data-person-id]');
    if (!source) return;
    for (const node of doc.querySelectorAll(`.bl-workspace [data-person-id="${CSS.escape(source.dataset.personId)}"]`)) node.classList.toggle('is-highlighted', on);
  };
  doc.addEventListener('pointerover', event => highlight(event, true)); doc.addEventListener('pointerout', event => highlight(event, false));
  doc.addEventListener('focusin', event => highlight(event, true)); doc.addEventListener('focusout', event => highlight(event, false));
}
export function handleBuildingKeydown(event, api) {
  const piece = event.target.closest?.('.bl-workspace .bd-furniture[data-draggable="true"], .bl-workspace .bd-opening[data-draggable="true"]');
  const arrow = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key), furniture = piece?.classList.contains('bd-furniture');
  const turn = furniture && event.key.toLowerCase() === 'r' && !event.altKey && !event.shiftKey;
  if (piece && (arrow || turn) && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    try {
      const location = activeLocation(api, piece.dataset.locationId);
      if (!location) return true;
      const step = event.shiftKey ? .1 : .5, dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0, dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      if (furniture) {
        const item = location.furniture.find(entry => entry.id === piece.dataset.id);
        if (!item) throw new TypeError('That furnishing is no longer in this building.');
        const next = turn ? turnFurniture(location, item.id) : event.altKey ? resizeFurniture(location, item.id, item.width + dx, item.height + dy) : placeFurniture(location, item.id, item.roomId, item.x + dx, item.y + dy);
        commitEdit(api, location, next, turn ? `${item.name} turned.` : '');
      } else {
        const opening = location.openings.find(entry => entry.id === piece.dataset.id);
        if (!opening) throw new TypeError('That door or window is no longer in this building.');
        commitEdit(api, location, slideOpening(location, opening.id, opening.offset + dx + dy));
      }
      focusLater(`.bl-workspace .${furniture ? 'bd-furniture' : 'bd-opening'}[data-id="${CSS.escape(piece.dataset.id)}"]`);
    } catch (error) { api.toast(error.message || 'That change could not be saved.', { error: true }); }
    return true;
  }
  const person = event.target.closest?.('.bl-workspace .bd-person[data-draggable="true"]');
  if (person && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    try {
      const location = activeLocation(api, person.dataset.locationId), record = location && getBuildingScene(api.state).occupants.find(item => item.id === person.dataset.id);
      const room = record && roomFor(location, record.roomId), step = event.shiftKey ? .1 : .5;
      if (room) movePerson(api, location, record.id, room, record.x + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0), record.y + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0), false);
      focusLater(`.bl-workspace .bd-person[data-person-id="${CSS.escape(person.dataset.personId)}"]`);
    } catch (error) { api.toast(error.message || 'That person could not be moved.', { error: true }); }
    return true;
  }
  const target = event.target.closest?.('[data-action^="layout:"][role="button"]');
  if (!target || !['Enter', ' '].includes(event.key)) return false;
  event.preventDefault(); void handleBuildingAction(target.dataset.action, target, api); return true;
}
