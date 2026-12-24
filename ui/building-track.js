// Where the story is, read from the World State's location line ("Loc:"), and
// the rooms it has been in. Locations come in many shapes:
//   "Lugunica, Mathers Domain, Roswaal Mansion, Guest Room"
//   "Guest Room, Roswaal Mansion, Lugunica"
//   "Roswaal Mansion — Guest Room", "Roswaal Mansion / Guest Room"
//   "the guest room of Roswaal Mansion", "Roswaal Mansion's guest room"
// The reader finds the building and the room in any of these, and a later
// line that names only a room ("Kitchen") stays in the same building.
// Nothing here writes: the page draws what this returns.
import { BUILDING_LIMITS, WALKABLE_FURNITURE, findFreeSpot, levelOf, levelsOf, normalizeBuildingLocations, normalizeBuildingScene, settleOccupants } from './building-model.js';
import { roomType, roomSize, typeSize, windowsFor, furnishRoom, openingsAround } from './building-furnish.js';
import { assignFloors, blueprintFor, floorsAgree, moreRooms, readFloor } from './building-floors.js';

const words = list => list.trim().split(/\s*\|\s*/u);
// A building's name ends with one of these.
const BUILDING = new Set(words(`house | home | inn | tavern | castle | keep | museum | temple | tower | lodge | palace | manor | mansion
  | estate | villa | residence | manse | chateau | château | hotel | motel | hostel | hospital | clinic | school | academy | university
  | college | shop | store | boutique | bakery | smithy | forge | cottage | hut | shack | warehouse | barn | stable | stables
  | cathedral | church | shrine | monastery | abbey | convent | priory | guildhall | guild | headquarters | hq | fortress | fort
  | citadel | stronghold | bastion | prison | jail | gaol | barracks | bathhouse | apartment | apartments | flat | embassy | mill
  | lighthouse | watchtower | observatory | arena | colosseum | theater | theatre | brothel | pub | saloon | restaurant | cafe | café | teahouse
  | diner | mall | bank | outpost | hideout | lair | safehouse | orphanage | asylum | sanatorium | parsonage | rectory | vicarage
  | homestead | farmhouse | lodgings | bunker | compound | skyscraper | building | mausoleum | pagoda | dojo | ryokan | izakaya
  | longhouse | townhouse | penthouse | dormitory | dorm | manorhouse | chalet | bungalow | hall | library | chapel | gallery
  | infirmary | studio | office | cabin | crypt | pavilion | bar | dungeon`));
// Words that name a building or a room ("Town Hall" or "the entrance hall"):
// they are the building only when nothing else is.
const EITHER = new Set(words('hall | library | chapel | gallery | infirmary | studio | office | cabin | crypt | pavilion | bar | dungeon | dormitory | dorm'));
// A room's name ends with one of these, perhaps with a number ("Room 12").
const ROOM = new Set(words(`room | rooms | bedroom | bedchamber | guestroom | kitchen | hallway | corridor | foyer | lobby | entrance
  | entryway | vestibule | antechamber | study | cellar | attic | workshop | chamber | chambers | quarters | office | bathroom | bath
  | baths | washroom | restroom | toilet | lavatory | basement | parlor | parlour | pantry | lounge | laboratory | lab | nursery
  | closet | wardrobe | storeroom | storage | vault | cell | sanctum | suite | den | loft | landing | stairwell | staircase | stairs
  | balcony | terrace | veranda | porch | conservatory | greenhouse | solar | scullery | larder | buttery | sickroom | classroom
  | taproom | kitchenette | armory | armoury | ballroom | boudoir | cabin | garret | alcove | nook | hall | library | chapel
  | gallery | infirmary | studio | bar | crypt | dungeon | dormitory | dorm | bedside | sitting-room | dining-room | washhouse
  | laundry | kennel | cloister | refectory | dining | throne | cafeteria | canteen | gym | gymnasium | auditorium | garage | battlements`));
// The open air: no floor plan is drawn for these.
const OUTDOOR = new Set(words(`outside | outdoors | garden | gardens | courtyard | yard | backyard | grounds | lawn | street | streets
  | road | path | trail | forest | woods | wood | field | fields | meadow | plaza | square | market | marketplace | park | rooftop
  | roof | gate | gates | lake | river | beach | shore | bridge | alley | alleyway | orchard | cemetery | graveyard | hill | hills
  | mountain | mountains | cliff | cliffs | cave | caves | wilderness | plains | road | highway | docks | dock | harbor | harbour
  | pier | village | town | city | capital | camp | campsite | clearing | ruins | sea | ocean | desert | swamp`));
// Some of these also say where a building stands: "Red Lion inn, Royal Capital" and "Old Mill,
// Market Street" are in the building, "Alder Inn, courtyard" is not. A town always does, the
// others when they are named or, for the land around, when they come after the building.
const TOWN = new Set(words('village | town | city | capital'));
const LAND = new Set(words(`forest | woods | wood | meadow | lake | river | hill | hills | mountain
  | mountains | cliff | cliffs | wilderness | plains | harbor | harbour | docks | camp | campsite | ruins | sea | ocean | desert | swamp`));
const ROADS = new Set(words('street | streets | road | highway | plaza | square | market | marketplace | park | bridge | alley | pier | dock | beach | shore'));
// Parts of a building that are neither (the east wing, the second floor).
const ZONE = /\b(?:wing|deck|floor|storey|story|level|side|section|area|part)$/iu;

const standsIn = (text, after) => {
  const last = lastWord(text), proper = text.split(/\s+/u).length > 1 && /^(?:(?:the|of)\s+|\p{Lu}[\p{L}\p{N}'-]*\s*)+$/u.test(text);
  return TOWN.has(last) || LAND.has(last) && after || ROADS.has(last) && proper && after;
};
const quoteFold = text => String(text ?? '').normalize('NFKC').replace(/[’‘`´]/gu, "'").replace(/[“”„‟«»"「」『』]/gu, '');
const squash = text => quoteFold(text).replace(/\s+/gu, ' ').trim();
const article = text => text.replace(/^(?:the|a|an|some)\s+/iu, '');
export const placeKey = text => article(squash(text).toLocaleLowerCase('en-US')).replace(/[.!?]+$/u, '').trim();
const tokens = text => placeKey(text).replace(/'s\b/gu, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const lastWord = text => { const list = tokens(text).filter(word => !/^(?:\d{1,4}[a-z]?|[ivx]{1,4}|[a-z])$/u.test(word)); return list.at(-1) || ''; };
// "Room 12", "Cell B" and "Hall of Mirrors" count as rooms too.
const roomStart = /^(?:class\s+\d{1,2}(?:[\s-]?[a-z])?|(?:room|chamber|chambers|hall|cell|suite|ward)\s+(?:\d{1,4}[a-z]?|[a-z]|[ivx]{1,4}|of\b.+))$/iu;
const clip = (text, max = 80) => text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
const display = text => { const kept = clip(article(squash(text)).replace(/[.!?]+$/u, '').trim()); return kept.charAt(0).toLocaleUpperCase() + kept.slice(1); };

// Saved buildings and rooms are found by name, or by every word of a longer name.
function byName(list, name, nameOf = item => item.name) {
  const key = placeKey(name), have = new Set(tokens(name));
  const exact = list.filter(item => placeKey(nameOf(item)) === key);
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const close = list.filter(item => {
    const theirs = tokens(nameOf(item));
    if (theirs.length < 2 || have.size < 2) return false;
    return theirs.every(word => have.has(word)) || [...have].every(word => theirs.includes(word));
  });
  return close.length === 1 ? close[0] : null;
}

function classify(text, saved) {
  const name = squash(text), last = lastWord(name);
  const savedBuilding = name ? byName(saved, name) : null;
  const building = !!savedBuilding || BUILDING.has(last) && !EITHER.has(last);
  const either = !savedBuilding && EITHER.has(last);
  const room = !building && (ROOM.has(last) || roomStart.test(article(name)));
  const outdoor = !building && !room && !either && (OUTDOOR.has(last) || /^(?:outside|outdoors|out of doors|open air)$/iu.test(name));
  const zone = !building && !room && !either && ZONE.test(name);
  return { text: name, building, either, room: room || either, outdoor, zone, savedBuilding };
}

const withoutZone = text => text.replace(/\s+(?:on|in|at)\s+(?:the\s+)?(?:[\p{L}\p{N}'-]+\s+){0,2}(?:floor|storey|story|level|wing)$/iu, '');
// "kitchen by the preparation table" is the kitchen, "corridor outside the library" the
// corridor, "table in the kitchen" the kitchen. "Room at the top of the stairs" stays whole.
const SPOT = /^(.+?)\s+(?:by|beside|besides|near|nearby|next to|close to|at|against|along|alongside|under|beneath|above|behind|before|opposite|across from|in front of|outside|just outside|overlooking|facing|toward|towards|leading to|leading into|around|on|beyond|past)\s+(.+)$/iu;
const WITHIN = /^(.+?)\s+(?:in|inside|within|at|of)\s+(?:the\s+)?(.+)$/iu;
// "Copper Lantern common room" and "Copper Lantern second-floor guest room" open with a
// building whose name does not say what it is: two capitalized words or more, then a room
// in small letters, or a floor. Anything that is a place of another kind is no building.
const FLOOR_WORDS = '(?:(?:\\d{1,2}(?:st|nd|rd|th)|ground|main|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|top|upper|lower)[\\s-]+(?:floor|storey|story|level)|upstairs|downstairs)';
const NAME_THEN_FLOOR = new RegExp(`^(.+?)\\s+(?:the\\s+)?${FLOOR_WORDS}(?:\\s+(.+))?$`, 'iu');
const REGION = /\b(?:kingdom|empire|nations?|country|countries|county|province|region|realms?|world|district|quarter|quarters|slums?|islands?|isles?|kingdoms|states|coast|continent|rim|strip|north|south|east|west|upper|lower|inner|outer|front|rear|back|left|right|central|main)$/iu;
const NAMED = /^(?:(?:the|a|an|of|and|&)\s+|[\p{Lu}\d][\p{L}\p{N}'-]*\s*)+$/u;
function isName(text, saved) {
  const name = article(squash(text)), read = classify(name, saved);
  return NAMED.test(name) && (name.match(/(?:^|\s)\p{Lu}/gu) || []).length > 1 && !/'s$/u.test(name) && !REGION.test(name)
    && !read.building && !read.room && !read.outdoor && !read.zone && !/^(?:kingdom|empire|city|town|village|land|isle|island|realm|duchy|republic)\s+of\s/iu.test(name);
}
function namedBuilding(text, saved) {
  const floor = NAME_THEN_FLOOR.exec(text), whole = value => { const read = classify(value, saved); return { ...read, building: true, guessed: !read.building }; };
  if (floor && (isName(floor[1], saved) || classify(floor[1], saved).building)) {
    if (!floor[2]) return [whole(floor[1])];
    const room = classify(withoutSpot(floor[2], saved), saved);
    if (room.room) return [room, whole(floor[1])];
  }
  const list = text.split(/\s+/u), at = list.findIndex((word, index) => index > 1 && /^\p{Ll}/u.test(word) && !/^(?:of|the|and|a|an)$/u.test(word));
  if (at < 2) return null;
  const name = list.slice(0, at).join(' '), rest = withoutSpot(list.slice(at).join(' '), saved), room = classify(rest, saved);
  // "The Drunken Huntsman bar" is one name; "bar" says what it is.
  return room.room && !EITHER.has(rest.toLowerCase()) && !/^(?:rooms?|class ?rooms?)$/iu.test(rest) && !BUILDING.has(rest.split(' ')[0].toLowerCase()) && isName(name, saved) ? [room, whole(name)] : null;
}
const PLAIN_ROOM = /^(?:rooms?|chambers?|cell|spot|place|area)$/iu;
function withoutSpot(text, saved) {
  const beside = SPOT.exec(text), known = value => { const read = classify(value, saved); return read.building || read.room || read.outdoor; };
  if (beside && known(beside[1]) && !PLAIN_ROOM.test(placeKey(beside[1]))) return beside[1];
  const within = WITHIN.exec(text);
  if (within && !beside && !known(within[1]) && !roomStart.test(article(text)) && classify(within[2], saved).room) return within[2];
  return text;
}
// "ground-floor kitchen" is the kitchen; the floor is read from the line on its own.
const ON_FLOOR = new RegExp(`^(?:the\\s+)?${FLOOR_WORDS}\\s+(.+)$`, 'iu');
function withoutFloor(text, saved) {
  const rest = ON_FLOOR.exec(text)?.[1];
  if (!rest) return text;
  const read = classify(withoutSpot(rest, saved), saved);
  return read.room || read.building ? rest : text;
}
// One part of a location line may hold both: "the kitchen of Alder Inn",
// "Alder Inn's kitchen", "Roswaal Mansion Guest Room".
const PART_OF = /^(?:the\s+)?(?:(?:north|south|east|west|old|main|round|bell|clock|watch|royal)(?:ern)?[\s-]+)*(?:tower|stables?|barn|barracks|forge|smithy|keep)$/iu;
function splitPart(part, saved, guess = true) {
  const text = squash(part).replace(/^(?:(?:you(?:'re| are)|we(?:'re| are)|currently|now)\s+)?(?:inside|in|at|within|into)\s+/iu, '');
  // "on the second floor" and "in the east wing" only say where in the building.
  const bare = withoutFloor(withoutZone(text), saved);
  const open = SPOT.exec(bare);
  if (open && classify(open[1], saved).outdoor && classify(open[2], saved).building) return [{ ...classify(open[2], saved), outsideOf: true }];
  const outsideOf = /^(?:just\s+)?(?:outside|out front of|in front of|behind|near|beside|by)\s+(?:of\s+)?(.+)$/iu.exec(bare);
  if (outsideOf && classify(outsideOf[1], saved).building) return [{ ...classify(outsideOf[1], saved), outsideOf: true }];
  const isBuilding = value => { const read = classify(value, saved); return read.building || read.either && tokens(value).length > 1; };
  const isRoom = value => classify(value, saved).room;
  // Inner part first, then the outer: "<room> of <building>".
  const preposition = /\s+(?:of|in|inside|at|within|on)\s+(?:the\s+)?/giu;
  const cuts = [...bare.matchAll(preposition)].reverse();
  for (const cut of cuts) {
    const left = withoutSpot(withoutZone(bare.slice(0, cut.index)), saved), right = bare.slice(cut.index + cut[0].length);
    if (left && right && isBuilding(right) && isRoom(left)) return [classify(left, saved), classify(right, saved)];
  }
  const owned = /^(.+?)'s\s+(.+)$/u.exec(quoteFold(bare));
  const ownedRoom = owned && withoutSpot(owned[2], saved);
  if (owned && isBuilding(owned[1]) && isRoom(ownedRoom)) return [classify(ownedRoom, saved), classify(owned[1], saved)];
  const named = namedBuilding(bare, saved);
  if (named && (guess || !named.some(item => item.guessed))) return named;
  const list = bare.split(/\s+/u);
  for (let i = 2; i < list.length; i++) {
    const left = list.slice(0, i).join(' '), right = list.slice(i).join(' ');
    if (BUILDING.has(lastWord(left)) && !EITHER.has(lastWord(left)) && isRoom(right) && !/^rooms?$/iu.test(right)) return [classify(right, saved), classify(left, saved)];
    if (BUILDING.has(lastWord(left)) && !EITHER.has(lastWord(left)) && classify(right, saved).zone) return [classify(left, saved)];
  }
  return [{ ...classify(withoutSpot(bare, saved), saved), whole: bare }];
}

const SEPARATORS = /\s*(?:[,;|>»→⟶⇒•·]|->|=>|\/|\s[-–—]\s|[–—])\s*/u;
// Reads one location line. Returns { status, building, room, near, single }:
//   inside    a building, with its room when the line names one
//   room      a room with no building named
//   outside   in the open air (near: the building it is beside, if any)
//   elsewhere a place that is neither (a city, a ship, a region)
//   none      no location at all
// others: with no building named, the names in the line that are no known kind of place.
const BELOW = /^(?:the\s+)?(?:basement|cellars?|underground)(?:\s+(?:floor|level))?$/iu;
export function readPlace(value, saved = []) {
  const line = squash(value).replace(/^(?:current\s+)?(?:location|loc|place)\s*:\s*/iu, '').replace(/[.!?]+$/u, '');
  if (!line || /^(?:unknown|none|n\/a|-+)$/iu.test(line)) return { status: 'none', text: line };
  // Parentheses are one more part: "Guest Room (Roswaal Mansion)".
  const flat = line.replace(/\s*\(([^()]*)\)/gu, ', $1').replace(/\s*\[([^[\]]*)\]/gu, ', $1');
  const cuts = flat.split(SEPARATORS).map(part => part.trim()).filter(Boolean).slice(0, 12);
  let parts = cuts.flatMap(part => splitPart(part, saved));
  if (parts.some(part => part.building && !part.guessed)) parts = cuts.flatMap(part => splitPart(part, saved, false));
  // "Bedchamber, east tower, Royal Castle": a plain tower or stable beside a building is a part of it.
  if (parts.some(part => part.building && !PART_OF.test(part.text))) parts = parts.map(part => part.building && !part.savedBuilding && !part.outsideOf && PART_OF.test(part.text) ? { ...part, building: false, zone: true, room: !parts.some(other => other.room) } : part);
  const result = { status: 'elsewhere', text: line, building: '', room: '', near: '', single: parts.length === 1, others: [], savedBuilding: null };
  if (!parts.length) return { ...result, status: 'none' };
  // The building: a saved one first, then a plain building word, then "hall" or
  // "library" when nothing else is the building and a room is named inside it.
  let at = parts.findIndex(part => part.savedBuilding);
  // "Common room, The Copper Lantern, Bree": a name with "The" beside a room is its building.
  const called = () => {
    const places = parts.filter(part => !part.zone), beside = places.findIndex(part => part.room), named = part => part && /^the\s/iu.test(part.text) && isName(part.text, saved);
    return beside < 0 ? -1 : parts.indexOf([places[beside + 1], places[beside - 1], places.length === 3 && beside === 2 ? places[0] : null].find(named));
  };
  if (at < 0) at = parts.findIndex(part => part.building && !part.outsideOf);
  if (at < 0) {
    const either = parts.map((part, index) => part.either ? index : -1).filter(index => index >= 0);
    at = either.find(index => parts.some((part, other) => other !== index && part.room && !part.either)) ?? -1;
    // "Town Hall" alone is a building; "Grand Hall" after a building's room is a room there.
    // "Captain's cabin, The Black Pearl": a cabin of no name of its own is a room there.
    if (at < 0 && either.length === 1 && /'s\s|^\P{Lu}*$/u.test(parts[either[0]].text.replace(/^\p{Lu}/u, ''))) at = called();
    if (at < 0 && either.length === 1 && parts.length > 1 && !parts.some(part => part.room && !part.either)) at = either[0];
  }
  if (at < 0) at = called();
  const outsideOf = parts.find(part => part.outsideOf);
  if (at < 0) {
    if (outsideOf) return { ...result, status: 'outside', near: display(outsideOf.text) };
    // Names that may be a building an earlier line told more about.
    if (!parts.some(part => part.outdoor && !standsIn(part.text, true))) result.others = parts.filter(part => !part.room && !part.outdoor && !part.zone).map(part => display(part.text));
    const each = parts.filter(part => part.room), rooms = each.some(part => !BELOW.test(part.text)) ? each.filter(part => !BELOW.test(part.text)) : each;
    // "Town Hall" alone may be a building; the tracker decides from where the story was.
    if (rooms.length) return { ...result, status: 'room', room: display(rooms.at(-1).text), either: rooms.length === 1 && rooms[0].either };
    if (parts.some(part => part.outdoor)) return { ...result, status: 'outside' };
    return result;
  }
  const building = parts[at];
  result.around = parts.filter((part, index) => index !== at && !part.room && !part.zone).map(part => placeKey(part.text));
  result.building = display(building.savedBuilding?.name || building.text);
  result.savedBuilding = building.savedBuilding || null;
  if (building.outsideOf) return { ...result, status: 'outside', near: result.building, building: '' };
  // "Basement" beside another room ("basement, wine cellar") is the floor, not the room.
  const inside = parts.filter((part, index) => index !== at && part.room), floors = inside.filter(part => BELOW.test(part.text)), named = inside.length > floors.length ? new Set(floors) : new Set();
  // The room is the named room nearest the building; a tie goes to the later part.
  const near = parts.map((part, index) => ({ part, index })).filter(({ part, index }) => index !== at && !named.has(part) && (part.room || part.outdoor && !standsIn(part.text, index > at) || savedRoom(building.savedBuilding, part.text)))
    .sort((a, b) => Math.abs(a.index - at) - Math.abs(b.index - at) || a.index - b.index);
  const inner = near.find(({ part }) => !part.outdoor || part.room);
  const open = near.find(({ part }) => part.outdoor && !part.room);
  if (open && (!inner || Math.abs(open.index - at) < Math.abs(inner.index - at))) return { ...result, status: 'outside', near: result.building, building: '' };
  if (inner) {
    // A room saved under the longer name ("Hallway outside the kitchen") is still found by it.
    const named = building.savedBuilding?.rooms?.filter(room => inner.part.whole && placeKey(room.name) === placeKey(inner.part.whole)) ?? [];
    const match = named.length === 1 ? named[0] : savedRoom(building.savedBuilding, inner.part.text);
    result.room = display(match?.name || inner.part.text);
  }
  return { ...result, status: 'inside' };
}
// Rooms the story has not seen yet have no name to be found by. The same name on
// two floors ("Hallway") still names a room.
function savedRoom(location, name) {
  if (!location) return null;
  const rooms = location.rooms.filter(room => !room.unexplored);
  return rooms.find(room => placeKey(room.name) === placeKey(name)) ?? byName(rooms, name);
}
// A building has several of these, so one on another floor is another room.
const REPEATED = new Set(['hallway', 'stairs', 'bath', 'bedroom', 'storage', 'room']);
// The floor the story puts a room on most often; "upper floor" and "2nd floor" agree.
function toldFloor(room) {
  const votes = [...room.floors].sort((a, b) => b[1] - a[1] || Number(Number.isInteger(b[0])) - Number(Number.isInteger(a[0])));
  if (!votes.length) return null;
  const [first] = votes[0];
  return Number.isInteger(first) ? first : votes.find(([floor]) => Number.isInteger(floor) && floorsAgree(first, floor))?.[0] ?? first;
}
function visitedRoom(building, name, floor) {
  const key = placeKey(name), same = building.rooms.filter(room => placeKey(room.name) === key).sort((a, b) => b.last - a.last);
  const near = same.length ? same : [byName(building.rooms, name)].filter(Boolean);
  const found = near.find(room => floorsAgree(toldFloor(room), floor)) ?? (REPEATED.has(roomType(name)) ? null : near[0]);
  if (found) return found;
  const room = { key: same.length ? `${key} ${same.length + 1}` : key, name, first: null, last: null, visits: 0, floors: new Map(), level: 1 };
  while (building.rooms.some(item => item.key === room.key)) room.key += '+';
  building.rooms.push(room);
  return room;
}

// Every location line of the chat, oldest first, then where it is now.
// Returns { place, buildings }: buildings lists each building the story has
// been in with its rooms in the order first visited; place is where it is now.
export function trackPlaces({ history = [], location = '', latest = null } = {}, saved = []) {
  const known = Array.isArray(saved) ? saved : [];
  const lines = (Array.isArray(history) ? history : [])
    .filter(entry => entry && typeof entry.value === 'string' && entry.value.trim() && Number.isSafeInteger(entry.index))
    .slice(-600);
  const now = typeof location === 'string' ? location.trim() : '';
  if (now && (!lines.length || squash(lines.at(-1).value) !== squash(now))) lines.push({ index: Number.isSafeInteger(latest) ? latest : null, value: now });
  const buildings = [];
  let inside = null, place = { status: 'none', text: '', index: null };
  const findBuilding = (name, savedBuilding) => {
    const id = savedBuilding?.id;
    let found = id ? buildings.find(item => item.savedId === id) : null;
    found ??= buildings.find(item => placeKey(item.name) === placeKey(name));
    found ??= byName(buildings.filter(item => !item.savedId || !id), name);
    if (!found) {
      found = { key: id ? `saved:${id}` : `story:${placeKey(name)}`, name, savedId: id || '', rooms: [], first: null, last: null };
      buildings.push(found);
    } else if (id && !found.savedId) { found.savedId = id; found.key = `saved:${id}`; found.name = savedBuilding.name; }
    return found;
  };
  for (const line of lines) {
    const read = readPlace(line.value, known), floor = readFloor(line.value);
    let building = null, inferred = false;
    if (read.status === 'inside') building = findBuilding(read.building, read.savedBuilding);
    // "Common room, Copper Lantern" is in the Copper Lantern inn of an earlier line.
    else if (read.others.length) building = read.others.map(name => buildings.find(item => !item.around?.has(placeKey(name)) && [placeKey(item.name), placeKey(item.name).replace(/\s+\S+$/u, '')].includes(placeKey(name)))).find(Boolean) ?? null;
    // A line naming only a room ("Kitchen") is in the building the story was already in.
    else if (read.status === 'room' && read.single && inside) { building = inside; inferred = true; }
    // "Town Hall" or "Royal Library" on its own, with no building before it, is the building.
    else if (read.status === 'room' && read.single && read.either) { building = findBuilding(read.room, null); read.room = ''; }
    if (building && read.status === 'inside') for (const name of read.around ?? []) (building.around ??= new Set()).add(name);
    if (building) {
      building.first ??= line.index; building.last = line.index;
      if (read.room) {
        const room = visitedRoom(building, read.room, floor);
        if (!room.visits) room.first = line.index;
        room.visits++; room.last = line.index;
        if (floor != null) room.floors.set(floor, (room.floors.get(floor) || 0) + 1);
        place = { status: 'inside', text: read.text, index: line.index, building, room, floor, inferred };
      } else place = { status: 'inside', text: read.text, index: line.index, building, room: null, floor, inferred };
      inside = building;
    } else {
      inside = read.status === 'room' && read.single ? inside : null;
      place = { ...read, index: line.index };
    }
  }
  for (const building of buildings) {
    const levels = assignFloors(building.name, building.rooms.map(room => ({ name: room.name, floor: toldFloor(room) })));
    building.rooms.forEach((room, index) => { room.level = levels[index]; });
  }
  // The floor the story is on, when it says so or its room is known.
  if (place.status === 'inside') {
    const highest = Math.max(2, ...place.building.rooms.map(room => room.level));
    place.level = place.room?.level ?? (Number.isInteger(place.floor) ? place.floor : { up: 2, top: highest, down: 1 }[place.floor] ?? null);
  }
  return { place, buildings: buildings.slice(-BUILDING_LIMITS.locations) };
}

// The saved building for a tracked one, if it still exists.
export function savedFor(building, saved = []) {
  if (!building) return null;
  const list = Array.isArray(saved) ? saved : [];
  return (building.savedId && list.find(item => item.id === building.savedId)) || byName(list, building.name) || null;
}
// A corridor, a hallway and a passage are the same thing on a plan.
const isPassage = name => /^(?:main\s+)?(?:hallway|corridor|passage(?:way)?)(?:\s+\d+)?$/iu.test(placeKey(name));
export function savedRoomFor(location, room) {
  if (!location || !room) return null;
  const rooms = location.rooms.filter(item => !item.unexplored), key = placeKey(clip(room.name));
  const same = rooms.filter(item => placeKey(item.name) === key), here = same.find(item => levelOf(item) === room.level);
  if (here) return here;
  const passage = isPassage(room.name) && rooms.find(item => levelOf(item) === room.level && isPassage(item.name));
  if (passage) return passage;
  // Another floor's hallway or bathroom is not this one, once the plan has floors.
  if (Number.isInteger(room.level) && REPEATED.has(roomType(room.name)) && levelsOf(location).length > 1) return null;
  return same[0] ?? byName(rooms, room.name);
}

// ---- Sketching a building the story has not saved -----------------------------
// The whole building from the start: each floor has the rooms its kind of
// building usually has (building-floors.js), on both sides of a hallway, and
// they stay unexplored until the story goes in. A room the story visits takes
// the place meant for it, so the plan keeps its shape as you explore. Floors
// are joined by stairs that stand in the same place on each. Rooms the story
// has seen get windows and furniture. The same story always gives the same plan.
const HALL = 5, STAIRS = 4, DOOR = 2, PER_BAND = 8;
const SKETCH_ROOM_LIMIT = BUILDING_LIMITS.rooms - 6;
const UNEXPLORED = 'Unexplored room';

// One floor's rooms around its hallways: { rooms, halls, width, height }. Past
// eight rooms more hallways are stacked and joined by one along the west side.
function bandLayout(specs, scale) {
  const bands = [];
  for (let index = 0; index < specs.length; index += PER_BAND) bands.push(specs.slice(index, index + PER_BAND));
  if (!bands.length) bands.push([]);
  const spine = bands.length > 1 ? HALL : 0, size = spec => ({ w: Math.max(5, Math.round(spec.width * scale)), h: Math.max(5, Math.round(spec.height * scale)) });
  const rooms = [], halls = [];
  let y = 0, width = 0;
  bands.forEach(list => {
    const top = list.filter((_, index) => index % 2 === 0), bottom = list.filter((_, index) => index % 2 === 1);
    const sum = side => side.reduce((total, spec) => total + size(spec).w, 0), depth = side => side.length ? Math.max(...side.map(spec => size(spec).h)) : 0;
    const length = Math.max(12, sum(top), sum(bottom));
    // The shorter side's rooms widen a little; past that the hallway runs on
    // beside open ground, unless only a sliver would be left.
    const place = (side, y0, deep, row) => {
      const total = sum(side), stretch = Math.min(1.3, length / Math.max(1, total));
      let x = spine;
      side.forEach((spec, index) => {
        let w = Math.round(size(spec).w * stretch);
        if (index === side.length - 1 && spine + length - (x + w) < 4) w = spine + length - x;
        rooms.push({ spec, x, y: y0, width: w, height: deep, row });
        x += w;
      });
    };
    place(top, y, depth(top), 'top');
    const hallY = y + depth(top);
    halls.push({ x: spine, y: hallY, width: length, height: HALL });
    place(bottom, hallY + HALL, depth(bottom), 'bottom');
    y = hallY + HALL + depth(bottom);
    width = Math.max(width, spine + length);
  });
  if (spine) halls.push({ x: 0, y: halls[0].y, width: HALL, height: halls.at(-1).y + HALL - halls[0].y, spine: true });
  return { width, height: y, rooms, halls };
}

const uniqueName = (name, taken) => {
  let label = name, n = 2;
  while (taken.has(placeKey(label))) label = `${name} ${n++}`;
  taken.add(placeKey(label));
  return label;
};

// Doors, windows and furniture for rooms already placed, within the limits.
function fitOut(location, roomIds) {
  const rooms = location.rooms.filter(room => roomIds.has(room.id) && !room.unexplored);
  let opening = location.openings.length, piece = location.furniture.length;
  const nextId = (prefix, list) => { let n = list.length + 1; while (list.some(item => item.id === `${prefix}_${n}`)) n++; return `${prefix}_${n}`; };
  for (const room of rooms) {
    // Rooms that already have a window keep the ones they have; there are none underground.
    if (levelOf(room) < 0 || location.openings.some(item => item.type === 'window' && item.roomId === room.id)) continue;
    for (const window of windowsFor(location, room, { hall: room.kind === 'hall' })) {
      if (opening >= BUILDING_LIMITS.openings) break;
      location.openings.push({ id: nextId('window', location.openings), roomId: room.id, ...window }); opening++;
    }
  }
  rooms.forEach((room, index) => {
    // Busy rooms may take more than an even share; every room keeps some.
    const spare = BUILDING_LIMITS.furniture - piece, share = Math.min(18, spare, Math.max(2, Math.floor(spare / (rooms.length - index) * 1.4)));
    for (const item of furnishRoom(location, room, share)) {
      location.furniture.push({ id: nextId('item', location.furniture), roomId: room.id, ...item }); piece++;
    }
  });
}
const doorTo = (room, wall) => {
  const along = wall === 'north' || wall === 'south' ? room.width : room.height, width = Math.min(DOOR, along - 1);
  return { type: 'door', wall, width, offset: along >= 6 ? 1.5 : Math.max(0, (along - width) / 2) };
};

// The free place that suits a room: one meant for its kind, then a plain one,
// then the nearest in size.
function placeFor(slots, size) {
  const open = slots.filter(slot => !slot.name), area = slot => Math.abs(slot.width * slot.height - size.width * size.height);
  return open.find(slot => slot.type === size.type) ?? open.find(slot => slot.type === 'room') ?? open.sort((a, b) => area(a) - area(b))[0] ?? null;
}
// Each floor of the building: { level, slots, halls, stairs }, where a slot
// with a name is a room the story has seen.
function floorsOf(name, visited) {
  const floors = new Map(), floor = (level, types) => {
    if (!floors.has(level)) floors.set(level, { level, slots: (types ?? moreRooms(level)).map(typeSize), halls: [], stairs: '' });
    return floors.get(level);
  };
  for (const [level, types] of blueprintFor(name, visited)) floor(level, types);
  floor(1);
  visited.forEach((room, order) => {
    const at = floor(room.level, moreRooms(room.level, room.name)), size = roomSize(room.name);
    if (size.type === 'hallway' && at.halls.length < hallCount(at.slots)) { at.halls.push(room.name); return; }
    if (size.type === 'stairs' && !at.stairs) { at.stairs = room.name; return; }
    let slot = placeFor(at.slots, size);
    if (!slot) { at.slots.push(...[size.type, ...moreRooms(room.level, room.name).slice(1)].map(typeSize)); slot = placeFor(at.slots, size); }
    Object.assign(slot, { name: room.name, order });
  });
  return [...floors.values()].sort((a, b) => a.level - b.level);
}
const hallCount = slots => { const bands = Math.max(1, Math.ceil(slots.length / PER_BAND)); return bands > 1 ? bands + 1 : 1; };

export function sketchBuilding(building, id = 'story_sketch') {
  const given = building.rooms.slice(-SKETCH_ROOM_LIMIT), levels = assignFloors(building.name, given);
  let visited = given.map((room, index) => ({ name: clip(room.name), level: levels[index] })), floors;
  for (;;) {
    floors = floorsOf(building.name, visited);
    const total = () => floors.reduce((sum, floor) => sum + floor.slots.length + hallCount(floor.slots) + (floors.length > 1 ? 1 : 0), 0);
    // Too many for one plan: unexplored rooms go first, from the floors furthest from the ground.
    while (total() > BUILDING_LIMITS.rooms) {
      const floor = [...floors].sort((a, b) => Math.abs(b.level) - Math.abs(a.level)).find(item => item.slots.some(slot => !slot.name));
      if (!floor) break;
      floor.slots.splice(floor.slots.findLastIndex(slot => !slot.name), 1);
    }
    if (total() <= BUILDING_LIMITS.rooms || !visited.length) break;
    visited = visited.slice(1);
  }
  const many = floors.length > 1, shift = many ? STAIRS : 0;
  let plans, width, height;
  for (let scale = 1; scale >= .4 - 1e-9; scale -= .1) {
    plans = floors.map(floor => ({ floor, ...bandLayout(floor.slots, scale) }));
    // Every floor's first hallway, and so the stairs, stand in the same place.
    const anchor = Math.max(...plans.map(plan => plan.halls[0].y));
    for (const plan of plans) plan.down = anchor - plan.halls[0].y;
    width = shift + Math.max(...plans.map(plan => plan.width)); height = Math.max(...plans.map(plan => plan.down + plan.height));
    if (width <= BUILDING_LIMITS.dimension && height <= BUILDING_LIMITS.dimension) break;
  }
  const location = {
    id, name: clip(building.name), description: 'Sketched from the rooms the story has visited. Save it to change sizes, doors and furniture.',
    width: Math.min(BUILDING_LIMITS.dimension, width), height: Math.min(BUILDING_LIMITS.dimension, height), revision: 1, rooms: [], openings: [], furniture: [],
  };
  const seen = [], unseen = [], ways = [];
  for (const plan of plans) {
    const { floor, down } = plan, level = floor.level === 1 ? {} : { level: floor.level }, tag = floor.level < 0 ? `b${-floor.level}` : floor.level;
    const explored = floor.halls.length > 0 || !!floor.stairs || floor.slots.some(slot => slot.name), taken = new Set([...floor.halls, ...floor.slots.map(slot => slot.name || '')].map(placeKey));
    plan.rooms.forEach(({ spec, row, ...box }, index) => {
      const room = { id: `room_${tag}_${index + 1}`, name: spec.name || UNEXPLORED, x: box.x + shift, y: box.y + down, width: box.width, height: box.height, ...level, ...(spec.name ? {} : { unexplored: true }) };
      (spec.name ? seen : unseen).push({ room, order: spec.order });
      location.openings.push({ id: `door_${tag}_${index + 1}`, roomId: room.id, ...doorTo(room, row === 'top' ? 'south' : 'north') });
      // The front door: into the entrance hall when the building has one on its near side.
      if (floor.level === 1 && spec.type === 'entrance' && row === 'bottom' && !location.openings.some(item => item.id === 'entrance')) location.openings.push({ id: 'entrance', roomId: room.id, type: 'door', wall: 'south', width: DOOR, offset: Math.round((room.width - DOOR)) / 2 });
    });
    plan.halls.forEach((hall, index) => ways.push({ id: `hall_${tag}_${index + 1}`, name: floor.halls[index] || uniqueName(hall.spine ? 'Main hall' : 'Hallway', taken), kind: 'hall', x: hall.x + shift, y: hall.y + down, width: hall.width, height: hall.height, ...level, ...(explored ? {} : { unexplored: true }) }));
    if (many) ways.push({ id: `stairs_${tag}`, name: floor.stairs || 'Stairs', kind: 'hall', x: 0, y: plan.halls[0].y + down, width: STAIRS, height: HALL, ...level });
  }
  location.rooms = [...seen.sort((a, b) => a.order - b.order), ...unseen].map(item => item.room).concat(ways);
  if (!location.openings.some(item => item.id === 'entrance')) {
    const hall = ways.find(room => levelOf(room) === 1 && room.id.startsWith('hall_')), wall = many ? 'east' : 'west';
    location.openings.push({ id: 'entrance', roomId: hall.id, ...doorTo(hall, wall), offset: (HALL - DOOR) / 2 });
  }
  fitOut(location, new Set(location.rooms.map(room => room.id)));
  try { return normalizeBuildingLocations([location], { strict: true })[0]; }
  catch { return normalizeBuildingLocations([{ ...location, furniture: [] }], { strict: false })[0]; }
}
export function sketchRoomId(sketch, room) {
  if (!room) return '';
  const same = sketch.rooms.filter(item => !item.unexplored && placeKey(item.name) === placeKey(clip(room.name)));
  return (same.find(item => levelOf(item) === room.level) ?? same[0])?.id ?? '';
}

const free = (location, rect) => rect.x >= -1e-8 && rect.y >= -1e-8 && rect.x + rect.width <= location.width + 1e-8 && rect.y + rect.height <= location.height + 1e-8
  && !location.rooms.some(room => rect.x < room.x + room.width - 1e-8 && rect.x + rect.width > room.x + 1e-8 && rect.y < room.y + room.height - 1e-8 && rect.y + rect.height > room.y + 1e-8);
// How deep the rooms already on one side of a hallway are, so a new one lines up.
function sideDepth(location, hall, side, fallback) {
  const horizontal = hall.width >= hall.height;
  const depths = location.rooms.filter(room => room.id !== hall.id && (horizontal
    ? (side < 0 ? Math.abs(room.y + room.height - hall.y) : Math.abs(room.y - hall.y - hall.height)) < 1e-8 && room.x < hall.x + hall.width && room.x + room.width > hall.x
    : (side < 0 ? Math.abs(room.x + room.width - hall.x) : Math.abs(room.x - hall.x - hall.width)) < 1e-8 && room.y < hall.y + hall.height && room.y + room.height > hall.y))
    .map(room => horizontal ? room.height : room.width);
  return depths.length ? depths.sort((a, b) => depths.filter(v => v === b).length - depths.filter(v => v === a).length)[0] : fallback;
}
// A free spot beside a hallway, as deep as its neighbours.
function besideHall(location, size) {
  for (const hall of location.rooms.filter(room => room.kind === 'hall' && roomType(room.name, 'hall') === 'hallway')) {
    const horizontal = hall.width >= hall.height, length = horizontal ? hall.width : hall.height;
    for (const side of [-1, 1]) {
      const deep = sideDepth(location, hall, side, size.height);
      for (const along of [size.width, 8, 6, 5]) {
        if (along > length + 1e-8) continue;
        for (let step = 0; step + along <= length + 1e-8; step += .5) {
          const rect = horizontal
            ? { x: hall.x + step, y: side < 0 ? hall.y - deep : hall.y + hall.height, width: along, height: deep }
            : { x: side < 0 ? hall.x - deep : hall.x + hall.width, y: hall.y + step, width: deep, height: along };
          if (free(location, rect)) return { rect, hall };
        }
      }
    }
  }
  return null;
}
// Makes the floor longer: a hallway with open ground at its east end grows, and
// the new room goes beside the new length.
function extendHall(location, size) {
  for (const hall of location.rooms.filter(room => room.kind === 'hall' && room.width >= room.height && roomType(room.name, 'hall') === 'hallway')) {
    const end = hall.x + hall.width, wide = { ...location, width: Math.max(location.width, end + size.width) };
    if (wide.width > BUILDING_LIMITS.dimension || !free(wide, { x: end, y: hall.y, width: size.width, height: hall.height })) continue;
    for (const side of [-1, 1]) {
      const deep = sideDepth(location, hall, side, size.height), rect = { x: end, y: side < 0 ? hall.y - deep : hall.y + hall.height, width: size.width, height: deep };
      if (!free(wide, rect)) continue;
      location.width = wide.width; hall.width += size.width;
      return { rect, hall };
    }
  }
  return null;
}
// Any free floor, or a new row under the plan.
function anywhere(location, size) {
  for (const [w, h] of [[size.width, size.height], [6, 5], [4, 4], [3, 3]]) {
    for (let y = 0; y + h <= location.height; y += .5) for (let x = 0; x + w <= location.width; x += .5) if (free(location, { x, y, width: w, height: h })) return { rect: { x, y, width: w, height: h } };
  }
  const grow = Math.min(size.height, BUILDING_LIMITS.dimension - location.height);
  if (grow < 2) return null;
  const rect = { x: 0, y: location.height, width: Math.min(size.width, location.width), height: grow };
  location.height += grow; location.width = Math.max(location.width, rect.width);
  return { rect };
}
// The wall of `room` that touches `other` along at least `least` units, with where they meet.
function sharedWall(room, other, least) {
  const runs = [
    ['north', Math.abs(room.y - other.y - other.height), room.x, room.width, other.x, other.width],
    ['south', Math.abs(room.y + room.height - other.y), room.x, room.width, other.x, other.width],
    ['west', Math.abs(room.x - other.x - other.width), room.y, room.height, other.y, other.height],
    ['east', Math.abs(room.x + room.width - other.x), room.y, room.height, other.y, other.height],
  ];
  for (const [wall, gap, start, size, otherStart, otherSize] of runs) {
    const from = Math.max(start, otherStart), to = Math.min(start + size, otherStart + otherSize);
    if (gap < 1e-8 && to - from >= least - 1e-8) return { wall, from: from - start, to: to - start };
  }
  return null;
}

function addDoor(location, room, meet) {
  const along = meet.to - meet.from, width = Math.round(Math.min(DOOR, along - .4) * 20) / 20;
  let id = `door_${room.id}`.slice(0, 74), n = 1;
  while (location.openings.some(item => item.id === id)) id = `${`door_${room.id}`.slice(0, 74)}_${++n}`;
  location.openings.push({ id, roomId: room.id, type: 'door', wall: meet.wall, width, offset: Math.floor((meet.from + Math.min(1.5, (along - width) / 2)) * 20) / 20 });
}

const PLAIN_HALL = /^(hallway|main hall|stairs)( \d+)?$/iu;
// The rooms of one floor, with the building's size: what the helpers above see
// when they look for space. They change the size of this copy and its hallways.
const floorOf = (location, level) => ({ ...location, rooms: location.rooms.filter(room => levelOf(room) === level) });
const freshId = (prefix, list) => { let id = `${prefix}_1`, n = 1; while (list.some(item => item.id === id)) id = `${prefix}_${++n}`; return id; };
const onLevel = level => level === 1 ? {} : { level };
function meets(location, room, others, least) {
  return others.filter(other => other.id !== room.id && levelOf(other) === levelOf(room)).map(other => ({ other, meet: sharedWall(room, other, least) })).find(item => item.meet);
}
const hallsFirst = rooms => [...rooms.filter(room => room.kind === 'hall'), ...rooms.filter(room => room.kind !== 'hall')];

// A floor the plan does not have yet: stairs in the same place as on the other
// floors (added where they are missing), a hallway, and rooms not explored yet.
function startFloor(next, level) {
  const isBay = room => room.kind === 'hall' && roomType(room.name, 'hall') === 'stairs';
  let bay = next.rooms.find(isBay);
  if (!bay) {
    const base = levelsOf(next).sort((a, b) => Math.abs(a - level) - Math.abs(b - level))[0], view = floorOf(next, base);
    const spot = besideHall(view, { width: STAIRS, height: HALL }) || anywhere(view, { width: STAIRS, height: HALL });
    if (!spot) throw new TypeError(`${next.name} has no space for stairs on its plan. Make a room smaller in the editor first.`);
    next.width = view.width; next.height = view.height;
    bay = { id: freshId('stairs', next.rooms), name: 'Stairs', kind: 'hall', ...spot.rect, ...onLevel(base) };
    brickUp(next, bay); next.rooms.push(bay);
    const link = spot.hall ? null : meets(next, bay, hallsFirst(next.rooms), 1.6);
    if (link) addDoor(next, bay, link.meet);
    fitOut(next, new Set([bay.id]));
  }
  const spare = BUILDING_LIMITS.rooms - next.rooms.length - 2;
  if (spare < 1) throw new TypeError(`${next.name} already has as many rooms as a plan can hold (${BUILDING_LIMITS.rooms}).`);
  const plan = bandLayout((blueprintFor(next.name, next.rooms).get(level) ?? moreRooms(level)).slice(0, Math.min(spare, PER_BAND)).map(typeSize), 1);
  // Keep the stairs in place: a floor that reaches further north moves the whole plan down.
  const down = Math.max(0, plan.halls[0].y - bay.y), x = bay.x + STAIRS, y = bay.y + down - plan.halls[0].y, moved = next.height + down;
  const fits = x + plan.width <= BUILDING_LIMITS.dimension && Math.max(moved, y + plan.height) <= BUILDING_LIMITS.dimension;
  const rooms = fits ? plan.rooms : [], hall = fits ? { ...plan.halls[0], x, y: plan.halls[0].y + y } : { x, y: bay.y, width: 12, height: HALL };
  if (hall.x + hall.width > BUILDING_LIMITS.dimension) throw new TypeError(`${next.name} has no space beside its stairs for another floor.`);
  if (fits && down) for (const room of next.rooms) room.y += down;
  next.width = Math.max(next.width, hall.x + hall.width, fits ? x + plan.width : 0); next.height = Math.max(fits ? moved : next.height, hall.y + HALL, fits ? y + plan.height : 0);
  const stairs = { id: freshId('stairs', next.rooms), name: 'Stairs', kind: 'hall', x: bay.x, y: hall.y, width: STAIRS, height: HALL, ...onLevel(level) };
  next.rooms.push(stairs);
  next.rooms.push({ id: freshId('hall', next.rooms), name: 'Hallway', kind: 'hall', x: hall.x, y: hall.y, width: hall.width, height: HALL, ...onLevel(level), unexplored: true });
  for (const { row, spec, ...box } of rooms) {
    const room = { id: freshId('room', next.rooms), name: UNEXPLORED, x: x + box.x, y: y + box.y, width: box.width, height: box.height, ...onLevel(level), unexplored: true };
    next.rooms.push(room);
    if (next.openings.length < BUILDING_LIMITS.openings) next.openings.push({ id: freshId('door', next.openings), roomId: room.id, ...doorTo(room, row === 'top' ? 'south' : 'north') });
  }
  fitOut(next, new Set([stairs.id]));
}
// Windows of other rooms on walls a new room now covers are bricked up.
function brickUp(next, room) {
  next.openings = next.openings.filter(opening => {
    if (opening.type !== 'window') return true;
    const owner = next.rooms.find(item => item.id === opening.roomId);
    const meet = owner && levelOf(owner) === levelOf(room) && sharedWall(owner, room, .01);
    return !(meet && meet.wall === opening.wall && opening.offset < meet.to && opening.offset + opening.width > meet.from);
  });
}

// One more room for a building, on the floor the story puts it. It takes the
// place of a room not explored yet, or goes beside a hallway, past the end of
// one, or on any free floor. It gets a door, windows and furniture.
export function addRoomTo(location, name, level = null) {
  const label = clip(display(name)), size = roomSize(label), next = structuredClone(location);
  const at = Number.isInteger(level) && level ? level : assignFloors(location.name, [{ name: label }])[0];
  if (!levelsOf(next).includes(at)) startFloor(next, at);
  const way = size.type === 'hallway' || size.type === 'stairs';
  const mine = next.rooms.filter(room => levelOf(room) === at), area = room => Math.abs(room.width * room.height - size.width * size.height);
  // The story has now been on this floor, so its hallways are known too.
  const reveal = new Set(mine.filter(room => room.kind === 'hall' && room.unexplored).map(room => room.id));
  for (const room of mine) if (reveal.has(room.id)) delete room.unexplored;
  // The room behind the front door is kept for an entrance hall.
  const front = room => (size.type === 'entrance') !== next.openings.some(item => item.id === 'entrance' && item.roomId === room.id) ? 1 : 0;
  const known = way
    ? mine.find(room => room.kind === 'hall' && PLAIN_HALL.test(room.name) && roomType(room.name, 'hall') === size.type)
    : mine.filter(room => room.unexplored && room.kind !== 'hall').sort((a, b) => front(a) - front(b) || area(a) - area(b))[0];
  if (known) {
    known.name = label; delete known.unexplored;
    fitOut(next, new Set([...reveal, ...(way ? [] : [known.id])]));
    next.revision = (location.revision || 1) + 1;
    return next;
  }
  if (next.rooms.length >= BUILDING_LIMITS.rooms) throw new TypeError(`${location.name} already has ${BUILDING_LIMITS.rooms} rooms, the most a plan can hold.`);
  const view = floorOf(next, at), spot = besideHall(view, size) || extendHall(view, size) || anywhere(view, size);
  if (!spot) throw new TypeError(`${location.name} has no room left on its plan. Make a room smaller in the editor first.`);
  next.width = view.width; next.height = view.height;
  const room = { id: freshId('room', next.rooms), name: label, ...spot.rect, ...(size.type === 'hallway' ? { kind: 'hall' } : {}), ...onLevel(at) };
  brickUp(next, room);
  next.rooms.push(room);
  const link = meets(next, room, [...(spot.hall ? [spot.hall] : []), ...hallsFirst(next.rooms)], 2.4);
  if (link && room.kind !== 'hall' && next.openings.length < BUILDING_LIMITS.openings) addDoor(next, room, link.meet);
  fitOut(next, new Set([...reveal, room.id]));
  next.revision = (location.revision || 1) + 1;
  return next;
}

// A saved plan drawn afresh as a whole building: the rooms it names, then
// `more` ({ name, level }, or names) it lacks. A plan without floors takes them
// from `more`, or from the kind of room.
export function redrawBuilding(location, more = []) {
  const flat = levelsOf(location).length < 2, extra = more.map(room => typeof room === 'string' ? { name: room } : room);
  const same = (a, b) => placeKey(clip(a.name)) === placeKey(clip(b.name));
  const rooms = location.rooms.filter(room => !room.unexplored && (room.kind !== 'hall' || !PLAIN_HALL.test(room.name)))
    .map(room => ({ name: room.name, level: flat ? extra.find(item => same(item, room))?.level : levelOf(room) }));
  for (const room of extra) if (!rooms.some(item => same(item, room) && (item.level == null || room.level == null || item.level === room.level || !REPEATED.has(roomType(room.name))))) rooms.push({ name: room.name, level: room.level });
  if (rooms.length > SKETCH_ROOM_LIMIT) throw new TypeError(`Redrawing leaves space for hallways, so it holds up to ${SKETCH_ROOM_LIMIT} rooms. Remove a few rooms first.`);
  const next = sketchBuilding({ name: location.name, rooms }, location.id);
  return { ...next, description: location.description, revision: (location.revision || 1) + 1 };
}
// Furnishes the rooms of a saved plan that have nothing in them, and gives
// doorless ones a door where they touch a hallway or another room.
export function furnishEmptyRooms(location) {
  const next = structuredClone(location), empty = next.rooms.filter(room => !room.unexplored && !next.furniture.some(item => item.roomId === room.id));
  for (const room of empty) {
    if (room.kind === 'hall' || next.openings.length >= BUILDING_LIMITS.openings || openingsAround(next, room).some(item => item.type === 'door')) continue;
    const link = meets(next, room, hallsFirst(next.rooms), 1.6);
    if (link) addDoor(next, room, link.meet);
  }
  fitOut(next, new Set(empty.map(room => room.id)));
  next.revision = (location.revision || 1) + 1;
  return { location: next, rooms: empty.filter(room => next.furniture.some(item => item.roomId === room.id)).length };
}

// You and everyone the World State has in the scene, in the current room.
export const PEOPLE_COLORS = ['#E88187', '#7FC8A9', '#E9B872', '#BB96E8', '#6FC3DF', '#F29E6D', '#D7A1C8', '#A8C97F', '#F2D16B', '#8FD3C1', '#E3A0A0'];
// What a position in the World State can name, and the pieces it may mean.
const THINGS = [
  ['window', /\b(windows?|window ?sill|curtains?)\b/], ['door', /\b(doors?|doorway|threshold|entrance)\b/],
  ['bed', /\b(bed|bedside|mattress|cot|bunk|headboard)\b/], ['sofa', /\b(sofa|couch|settee|divan|chaise)\b/, 'armchair'],
  ['armchair', /\b(arm ?chairs?|throne)\b/, 'chair', 'sofa'], ['chair', /\b(chairs?|seat|stool)\b/, 'armchair', 'sofa', 'bench'],
  ['desk', /\b(desk|writing table)\b/, 'table'], ['table', /\b(tables?|altar)\b/, 'desk'], ['bookshelf', /\b(book ?shel(f|ves)|bookcases?|shel(f|ves)|bookstacks?)\b/, 'cabinet'],
  ['wardrobe', /\b(wardrobe|closet|armoire)\b/, 'cabinet'], ['cabinet', /\b(cabinets?|dresser|cupboards?|sideboard|racks?)\b/, 'wardrobe', 'counter'],
  ['stove', /\b(stove|oven|cooker|hob|range)\b/, 'fireplace'], ['fireplace', /\b(fire ?place|hearth|fire|mantel(piece)?)\b/, 'stove'], ['sink', /\b(sink|wash ?basin|basin)\b/, 'counter'],
  ['counter', /\b(counters?|worktop|bar)\b/, 'table'], ['bath', /\b(bath|bath ?tub|tub)\b/], ['bench', /\b(bench|pews?)\b/, 'chair'], ['piano', /\bpiano\b/],
  ['stairs', /\b(stairs?|staircase|steps)\b/], ['barrel', /\bbarrels?\b/], ['crate', /\b(crates?|chest|trunk)\b/], ['plant', /\bplants?\b/], ['rug', /\b(rug|carpet|mat)\b/],
];
const SEATED = /\b(sit(s|ting)?|sat|seated|lying|lies|lay(ing)?|sleep(s|ing)?|asleep|rest(s|ing)?|reclin\w*|lounging|perched|curled|tucked|propped|slumped|soaking|bathing)\b|\bin (the |his |her |their |a )?([a-z]+ )?(bed|armchair|chair|bath|bathtub)\b/;
const SEATS = new Set(['bed', 'sofa', 'armchair', 'chair', 'bench', 'bath']);
// Where the World State puts someone in a room ("standing by the window",
// "sitting in the armchair near the bookshelves"): { x, y, on } in the room's
// own units, with `on` when they are on the piece itself; null when it does
// not say, or the plan has no such thing.
// near: where the person they are beside is, or null.
export function namedSpot(location, room, position, taken = () => false, near = null) {
  // What someone faces or looks at is not where they are.
  const text = squash(position).toLowerCase().split(/\b(?:facing|towards?|looking|gazing|staring|watching|turned|back to|away from|across from|opposite)\b/u)[0];
  if (!text.trim()) return null;
  const pieces = location.furniture.filter(item => item.roomId === room.id), around = openingsAround(location, room);
  const found = THINGS.map(([type, test, ...others]) => ({ at: text.search(test), types: [type, ...others], beside: /\bbedside\b/.test(text) })).filter(item => item.at >= 0).sort((a, b) => a.at - b.at);
  for (const { types, beside } of found) for (const type of types) {
    if (type === 'window' || type === 'door') {
      const spot = around.filter(item => item.type === type).map(item => {
        const along = item.offset + item.width / 2;
        return item.wall === 'north' ? { x: along, y: 2.4 } : item.wall === 'south' ? { x: along, y: room.height - 1.2 } : item.wall === 'west' ? { x: 1.2, y: along } : { x: room.width - 1.2, y: along };
      }).find(item => !taken(item));
      if (spot) return { ...spot, on: false };
      continue;
    }
    const named = pieces.filter(item => item.type === type).map(item => ({ x: item.x + item.width / 2, y: item.y + item.height / 2 }));
    if (!named.length) continue;
    const seat = !beside && SEATS.has(type) && SEATED.test(text) ? named.find(item => !taken(item)) : null;
    if (seat) return { ...seat, on: true };
    // Seated at a table or desk: on one of the chairs drawn up to it.
    if ((type === 'table' || type === 'desk') && SEATED.test(text)) {
      const tables = pieces.filter(item => item.type === type), to = near || named[0];
      const chairs = pieces.filter(item => SEATS.has(item.type) && item.type !== 'bed' && tables.some(table => item.x < table.x + table.width + .8 && item.x + item.width > table.x - .8 && item.y < table.y + table.height + .8 && item.y + item.height > table.y - .8))
        .map(item => ({ x: item.x + item.width / 2, y: item.y + item.height / 2 })).sort((a, b) => Math.hypot(a.x - to.x, a.y - to.y) - Math.hypot(b.x - to.x, b.y - to.y));
      const chair = chairs.find(item => !taken(item));
      if (chair) return { ...chair, on: true };
    }
    return { ...named[0], on: type === 'rug' };
  }
  return /\b(cent(er|re)|middle)\b/.test(text) ? { x: room.width / 2, y: room.height / 2, on: false } : null;
}
// The explored room, other than theirs, that someone's position says they are
// in ("standing inside the guest room by the door"); null for anyone else.
export function otherRoom(location, room, position) {
  const text = ` ${tokens(position).join(' ')} `, says = item => { const name = tokens(item.name).join(' '); return name && new RegExp(` (?:in|inside|within) (?:(?:the|his|her|their|a|an) )?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `, 'u').test(text); };
  if (!text.trim() || says(room)) return null;
  return location.rooms.find(item => item !== room && !item.unexplored && item.kind !== 'hall' && says(item)) || null;
}
// you: { name, position }, from the World State.
export function placePeople(location, roomId, people = [], colorOf = () => '', you = {}) {
  const room = location.rooms.find(item => item.id === roomId);
  if (!room) return { scene: null, drawn: [], left: [] };
  const list = people.slice(0, BUILDING_LIMITS.occupants - 1);
  const colors = new Set();
  const occupants = [{ id: 'self', name: '{user}', kind: 'user', color: '#6EA8F5', roomId, x: room.width / 2, y: room.height / 2 },
    ...list.map((person, index) => {
      let color = (colorOf(person.name) || '').toUpperCase();
      if (!/^#[0-9A-F]{6}$/u.test(color) || colors.has(color)) color = PEOPLE_COLORS.find(item => !colors.has(item)) || PEOPLE_COLORS[index % PEOPLE_COLORS.length];
      colors.add(color);
      return { id: `person_${index + 1}`, name: clip(person.name), kind: 'known', color, roomId, x: room.width / 2, y: room.height / 2 };
    })];
  const scene = normalizeBuildingScene({ mode: 'inside', locationId: location.id, roomId, occupants }, [location]);
  // Everyone is placed fresh: well clear of furniture where the room allows it,
  // then beside it, then wherever there is floor.
  // The back wall's face counts as taken, so nobody hides the room's name.
  const spaces = new Map(), spaceOf = id => {
    if (!spaces.has(id)) {
      const space = location.rooms.find(item => item.id === id);
      const pieces = [...location.furniture.filter(item => item.roomId === id && !WALKABLE_FURNITURE.has(item.type) && !(space.kind === 'hall' && item.type === 'stairs')), ...(space.height >= 5 ? [{ roomId: id, type: 'wall', x: 0, y: 0, width: space.width, height: 1.4 }] : [])];
      const roomy = { ...location, furniture: pieces.map(item => ({ ...item, x: item.x - .55, y: item.y - .55, width: item.width + 1.1, height: item.height + 1.1 })) };
      spaces.set(id, { plans: [roomy, { ...location, furniture: pieces }], onFloor: spot => pieces.every(item => spot.x < item.x || spot.x > item.x + item.width || spot.y < item.y || spot.y > item.y + item.height) });
    }
    return spaces.get(id);
  };
  const placed = [], away = (spot, id = roomId) => placed.every(other => other.roomId !== id || Math.hypot(other.x - spot.x, other.y - spot.y) >= 1.9);
  const settle = (person, near = person) => {
    const { plans, onFloor } = spaceOf(person.roomId), spots = plans.map(plan => findFreeSpot(plan, person.roomId, near, placed)).filter(Boolean);
    placed.push({ ...person, ...(spots.find(spot => onFloor(spot) && away(spot, person.roomId)) || spots.at(-1)) });
  };
  // People whose place the World State names go there first, then those beside
  // someone already placed, then everyone else.
  const position = person => (person.kind === 'user' ? you.position : list[Number(person.id.slice(7)) - 1]?.position) || '';
  const called = person => person.kind === 'user' ? you.name : person.name;
  const partner = (person, others) => {
    const text = ` ${tokens(position(person)).join(' ')} `;
    return position(person) ? others.find(other => { if (other === person || other.roomId !== person.roomId) return false; const name = tokens(called(other) || ''); return name.length && text.includes(` ${name[0]} `); }) : null;
  };
  const waiting = [];
  for (const each of scene.occupants) {
    // You are always in the current room; the story follows you.
    const place = each.kind !== 'user' && otherRoom(location, room, position(each)) || room, person = place === room ? each : { ...each, roomId: place.id, x: place.width / 2, y: place.height / 2 };
    const spot = position(person) ? namedSpot(location, place, position(person), at => !away(at, place.id), partner(person, placed)) : null;
    if (!spot) waiting.push(person);
    else if (spot.on && away(spot, place.id)) placed.push({ ...person, x: spot.x, y: spot.y });
    else settle(person, spot);
  }
  // Someone named beside a person who is still waiting comes after that person.
  while (waiting.length) {
    const next = waiting.find(person => partner(person, placed)) || waiting.find(person => !partner(person, waiting)) || waiting[0];
    waiting.splice(waiting.indexOf(next), 1);
    settle(next, partner(next, placed) || next);
  }
  placed.sort((a, b) => scene.occupants.findIndex(item => item.id === a.id) - scene.occupants.findIndex(item => item.id === b.id));
  const settled = settleOccupants(location, { ...scene, occupants: placed });
  const left = new Set(settled.unplaced.map(person => person.id));
  const drawn = settled.scene.occupants.filter(person => !left.has(person.id));
  return { scene: { ...settled.scene, occupants: drawn }, drawn, left: settled.unplaced };
}
