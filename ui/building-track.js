// Where the story is, read from the World State's location line ("Loc:"), and
// the rooms it has been in. Locations come in many shapes:
//   "Lugunica, Mathers Domain, Roswaal Mansion, Guest Room"
//   "Guest Room, Roswaal Mansion, Lugunica"
//   "Roswaal Mansion — Guest Room", "Roswaal Mansion / Guest Room"
//   "the guest room of Roswaal Mansion", "Roswaal Mansion's guest room"
// The reader finds the building and the room in any of these, and a later
// line that names only a room ("Kitchen") stays in the same building.
// Nothing here writes: the page draws what this returns.
import { BUILDING_LIMITS, levelOf, levelsOf, normalizeBuildingLocations } from './building-model.js';
import { colorTold, hashOf, nameIn, outsideStretches, roomLook, roomType, roomSize, typeSize, windowsFor, furnishRoom, openingsAround } from './building-furnish.js';
import { decorate } from './building-decor.js';
import { OUTSIDE, isOutsideName } from './building-grounds.js';
import { boardWalls, farWall, floorTold, fromStreet, furnishAs, isDescribed, openAs, toldStamp } from './building-rooms.js';
import { OPPOSITE, cutsOf, isOnWall, meeting, shapeFacing, wallFacing, wallSpans } from './building-shapes.js';
import { HALL, HALL_NAMES, PER_BAND, STAIRS, hallCount, isUniform, planFloor, planKind } from './building-plans.js';
import { assignFloors, blueprintFor, floorsAgree, floorsOn, SECRET, isFlat, isOneRoom, kindName, moreRooms, readFloor, storeysIn } from './building-floors.js';

const words = list => list.trim().split(/\s*\|\s*/u);
// A building's name ends with one of these.
const BUILDINGS = new Set(words(`house | home | inn | tavern | castle | keep | museum | temple | tower | lodge | palace | manor | mansion
  | estate | villa | residence | manse | chateau | château | hotel | motel | hostel | hospital | clinic | school | academy | university
  | college | shop | store | boutique | bakery | smithy | forge | cottage | hut | shack | warehouse | barn | stable | stables
  | cathedral | church | shrine | monastery | abbey | convent | priory | guildhall | guild | headquarters | hq | fortress | fort
  | citadel | stronghold | bastion | prison | jail | gaol | barracks | bathhouse | apartment | apartments | flat | embassy | mill
  | lighthouse | watchtower | observatory | arena | colosseum | theater | theatre | brothel | pub | saloon | restaurant | cafe | café | teahouse
  | diner | mall | bank | outpost | hideout | lair | safehouse | orphanage | asylum | sanatorium | parsonage | rectory | vicarage
  | homestead | farmhouse | lodgings | bunker | compound | skyscraper | building | mausoleum | pagoda | dojo | ryokan | izakaya
  | longhouse | townhouse | penthouse | dormitory | dorm | manorhouse | chalet | bungalow | hall | library | chapel | gallery
  | infirmary | studio | office | cabin | crypt | pavilion | bar | dungeon | shed | woodshed | toolshed | cowshed | hovel | brewery | winery | distillery | tannery | granary
  | factory | station`));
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
  | laundry | kennel | cloister | refectory | dining | throne | cafeteria | canteen | gym | gymnasium | auditorium | garage | battlements
  | treasury | sunroom | playroom | tearoom | cloakroom | strongroom | showroom | reception | atrium | passage | passageway | patio
  | dungeons | kitchens | undercroft | catacombs | sauna | solarium | orangery | scriptorium | sacristy | oubliette | hayloft
  | backroom | backstage | cockpit | cubicle | cubicles | elevator | genkan | engawa`));
// "Boathouse", "guesthouse" and "bookshop" need no list of their own.
const BUILDING = { has: word => BUILDINGS.has(word) || /^\p{L}{3,}(?:house|shop)$/u.test(word) && !/bishop$/u.test(word) && !ROOM.has(word) };
// These stand in the open by nature, so an open place after them says where: "basket shed, fish
// market". Their entrance is outside, and "inside" says it for every other building.
const DETACHED = new Set(words('shed | woodshed | toolshed | cowshed | hut | shack | hovel | barn | cottage | outhouse | boathouse'));
// These are a room only beside the building they are in: "Moonlit Bathhouse, Hot Spring", "Galley, The
// Black Pearl". On their own they may be a town, a tavern's name or a place in the open.
const INDOORS = /^(?:(?:the|a)\s+)?(?:(?!(?:beside|besides|by|near|nearby|at|around|outside|behind|before|past|beyond|over|under|toward|towards|to|from|of|in|on|and)\s)[\p{L}'-]+\s+){0,2}(?:hot springs?|onsen|pool|showers?|galley|(?:cargo|ship's|lower)\s+hold|(?<!\p{L}\s+)hold|brig|nave|stage|archives?|morgue|booth|salon|snug|lift)$/iu;
// A ship with a room named beside it is the building that room is in; without one it is just a ship.
const SHIP = /^(?:(?:[Tt]he|[Aa])\s+)?(?:(?:\S+\s+){0,4}(?:(?:[Aa]ir|[Ss]tar|[Ss]pace|[Ss]team|[Ff]lag|[Ww]ar)?[Ss]hip|[Gg]alleon|[Ff]rigate|[Ss]chooner|[Yy]acht|[Ff]erry|[Ss]ubmarine)|(?:HMS|USS|RMS|SS|(?:Air|Star|Space|Steam|Flag|War)?[Ss]hip|Galleon|Frigate|Schooner|Yacht)\s+\p{Lu}.*)$/u;
// The open air: no floor plan is drawn for these.
const OUTDOOR = new Set(words(`outside | outdoors | garden | gardens | courtyard | yard | backyard | grounds | lawn | street | streets
  | road | path | trail | forest | woods | wood | field | fields | meadow | plaza | square | market | marketplace | park | rooftop
  | roof | gate | gates | lake | river | beach | shore | bridge | alley | alleyway | orchard | cemetery | graveyard | hill | hills
  | mountain | mountains | cliff | cliffs | cave | caves | wilderness | plains | road | highway | docks | dock | harbor | harbour
  | pier | drive | driveway | forecourt | steps | village | town | city | capital | camp | campsite | clearing | ruins | sea | ocean | desert | swamp`));
// Some of these also say where a building stands: "Red Lion inn, Royal Capital" and "Old Mill,
// Market Street" are in the building, "Alder Inn, courtyard" is not. A town always does, the
// others when they are named or, for the land around, when they come after the building.
const TOWN = new Set(words('village | town | city | capital'));
const LAND = new Set(words(`forest | woods | wood | meadow | lake | river | hill | hills | mountain
  | mountains | cliff | cliffs | wilderness | plains | harbor | harbour | docks | camp | campsite | ruins | sea | ocean | desert | swamp`));
const ROADS = new Set(words('street | streets | road | highway | plaza | square | market | marketplace | park | bridge | alley | pier | dock | beach | shore'));
// Shared with building-people.js, which reads where each person is.
export const isBuildingWord = word => BUILDING.has(word), isRoomWord = word => ROOM.has(word), isOutdoorWord = word => OUTDOOR.has(word);
// Parts of a building that are neither (the east wing, the second floor).
const ZONE = /\b(?:wing|deck|floor|storey|story|level|side|section|area|part)$/iu;

const standsIn = (text, after, building = null) => {
  if (after && building && (building.within || DETACHED.has(lastWord(building.text)))) return true;
  const last = lastWord(text), proper = text.split(/\s+/u).length > 1 && /^(?:\d{1,5}\p{L}?\s+(?=\p{Lu}))?(?:(?:the|of)\s+|\p{Lu}[\p{L}\p{N}'-]*\s*)+$/u.test(text);
  return TOWN.has(last) || LAND.has(last) && after || ROADS.has(last) && proper && after;
};
const quoteFold = text => String(text ?? '').normalize('NFKC').replace(/[’‘`´]/gu, "'").replace(/[“”„‟«»"「」『』]/gu, '');
const squash = text => quoteFold(text).replace(/\s+/gu, ' ').trim();
const article = text => text.replace(/^(?:the|a|an|some)\s+/iu, '');
export const placeKey = text => article(squash(text).toLocaleLowerCase('en-US')).replace(/[.!?]+$/u, '').trim();
const tokens = text => placeKey(text).replace(/'s\b/gu, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const lastWord = text => { const list = tokens(text).filter(word => !/^(?:\d{1,4}[a-z]?|[ivx]{1,4}|[a-z])$/u.test(word)); return list.at(-1) || ''; };
// "Room 12", "Cell B" and "Hall of Mirrors" count as rooms too.
const roomStart = /^(?:(?:shop|sales|dance|factory|gaming|casino|trading)\s+floor|class\s+\d{1,2}(?:[\s-]?[a-z])?|(?:room|chamber|chambers|hall|cell|suite|ward)\s+(?:\d{1,4}[a-z]?|[a-z]|[ivx]{1,4}|of\b.+))$/iu;
const clip = (text, max = 80) => text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
const display = text => { const kept = clip(article(squash(text)).replace(/[.!?]+$/u, '').trim()); return kept.charAt(0).toLocaleUpperCase() + kept.slice(1); };

// "Burnt kitchen" and "candle-lit kitchen" are the kitchen: how a room is just now is no
// part of its name. "Cold storage" and "Dark Tower" stay whole.
const STATE = /^(?:(?:half|badly|still|now|once|newly|partly|dimly|softly|barely|faintly|brightly|blood|smoke|snow|dust|water|candle|fire|moon|sun|torch|lamp|lantern|star)[\s-]*)?(?:burn(?:t|ed|ing)|scorched|charred|smoldering|smouldering|ruined|destroyed|wrecked|ransacked|trashed|damaged|collapsed|crumbling|flooded|lit|stained|soaked|filled|covered|darkened|dark|dim|gloomy|shadowy|quiet|silent|hushed|empty|deserted|abandoned|bloody|smoky|dusty|messy|tidy|cluttered|crowded|bustling|busy|noisy|locked|barricaded|steamy|freezing|frozen|chilly|overgrown|repaired|rebuilt)(?:-(?:out|up))?[\s,]+(?=\S)/iu;
const STATE_AFTER = /\s+(?:(?:now\s+)?(?:in (?:ruins|flames|darkness|disarray|shambles)|on fire|ablaze)|at (?:night|dawn|dusk|midnight|noon|sunset|sunrise))(?=$|\s*[,;(|/>–—-])/giu;
function withoutState(name) {
  let text = name;
  for (let n = 0; n < 3 && STATE.test(text); n++) { const rest = text.replace(STATE, ''); if (!ROOM.has(lastWord(rest)) && !roomStart.test(rest) || /^(?:rooms?|chambers?|places?)$/iu.test(rest)) break; text = rest; }
  return text;
}
const roomKey = name => placeKey(withoutState(squash(name)));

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

// "Castle Harrow", "Hotel Astoria" and "Temple of Ashes" open with what they are. "Castle Town",
// "Church Street" and "Tower Hill" end with a word that says otherwise.
const KIND_OF = /^(\p{L}+)\s+of\s+\S/u, KIND_FIRST = new Set(words(`castle | chateau | château | fort | fortress | citadel | palace | villa | manor | mansion | hotel | motel
  | inn | tavern | temple | tower | abbey | monastery | church | cathedral | shrine | academy | school | university | college | hospital | museum | cafe | café | restaurant | orphanage | prison`));
// "Castle Walls" and "School Festival" are no buildings.
const NO_NAME = new Set(words('wall | walls | rampart | ramparts | step | steps | bus | van | car | lot | campus | post | block | row | top | moat | drawbridge | driveway | pool | pews | altar | guard | guards | staff | ward | festival | fair | council | club | trip | colony'));
const CITIES = /^(?:fort (?:worth|lauderdale|wayne|collins|myers|smith)|castle rock)$/iu;
function opensWithKind(name, last) {
  const plain = article(name), kind = KIND_OF.exec(plain)?.[1].toLowerCase(), first = plain.split(' ')[0].toLowerCase();
  if (kind ? !BUILDINGS.has(kind) || EITHER.has(kind) : !KIND_FIRST.has(first) || !/^\S+\s+\p{Lu}/u.test(plain) || CITIES.test(plain)) return false;
  return ![EITHER, ROOM, OUTDOOR, NO_NAME].some(list => list.has(last)) && !ZONE.test(plain) && !REGION.test(plain);
}
// A hall that is a room for sure, so "Hunter's Cabin, Entrance Hall" is in the cabin.
const HALL_INSIDE = /^(?:the )?(?:entrance|entry|front|back|upstairs|downstairs|upper|lower|dining|mess) hall$/iu;
function classify(text, saved) {
  const name = squash(text), last = lastWord(name);
  const savedBuilding = name ? byName(saved, name) : null;
  const opens = !savedBuilding && !BUILDING.has(last) && opensWithKind(name, last);
  const building = !!savedBuilding || opens || BUILDING.has(last) && !EITHER.has(last);
  const either = !savedBuilding && EITHER.has(last) && !HALL_INSIDE.test(name);
  const room = !building && (ROOM.has(last) || roomStart.test(article(name)));
  const outdoor = !building && !room && !either && (OUTDOOR.has(last) || /^(?:outside|outdoors|out of doors|open air)$/iu.test(name));
  const zone = !building && !room && !either && ZONE.test(name);
  return { text: name, building, either, room: room || either, outdoor, zone, savedBuilding, ...(opens ? { opens } : {}) };
}

const withoutZone = text => text.replace(/\s+(?:on|in|at)\s+(?:the\s+)?(?:[\p{L}\p{N}'-]+\s+){0,2}(?:floor|storey|story|level|wing)$/iu, '');
// "kitchen by the preparation table" is the kitchen, "corridor outside the library" the
// corridor, "table in the kitchen" the kitchen. "Room at the top of the stairs" stays whole.
const SPOT = /^(.+?)\s+(?:by|beside|besides|near|nearby|next to|close to|at|against|along|alongside|under|beneath|above|behind|before|opposite|across from|in front of|outside|just outside|overlooking|facing|toward|towards|leading to|leading into|around|on|beyond|past)\s+(.+)$/iu;
const WITHIN = /^(.+?)\s+(?:in|inside|within|at|of)\s+(?:the\s+)?(.+)$/iu;
// "Copper Lantern common room" and "Copper Lantern second-floor guest room" open with a
// building whose name does not say what it is: two capitalized words or more, then a room
// in small letters, or a floor. Anything that is a place of another kind is no building.
const FLOOR_WORDS = '(?:\\d{1,2}/?F\\b|(?:\\d{1,2}(?:st|nd|rd|th)|ground|main|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|top|upper|lower)[\\s-]+(?:floor|storey|story|level)|upstairs|downstairs)';
const NAME_THEN_FLOOR = new RegExp(`^(.+?)\\s+(?:the\\s+)?${FLOOR_WORDS}(?:\\s+(.+))?$`, 'iu');
const REGION = /\b(?:kingdom|empire|nations?|country|countries|county|province|region|realms?|world|district|quarter|quarters|slums?|islands?|isles?|kingdoms|states|coast|continent|rim|strip|north|south|east|west|upper|lower|inner|outer|front|rear|back|left|right|central|main)$/iu;
const NAMED = /^(?:(?:the|a|an|of|and|&)\s+|[\p{Lu}\d][\p{L}\p{N}'-]*\s*)+$/u;
function isName(text, saved) {
  const name = article(squash(text)), read = classify(name, saved);
  return NAMED.test(name) && (name.match(/(?:^|\s)\p{Lu}/gu) || []).length > 1 && !/'s$/u.test(name) && !REGION.test(name)
    && (!read.building || read.opens) && !read.room && !read.outdoor && !read.zone && !/^(?:kingdom|empire|city|town|village|land|isle|island|realm|duchy|republic)\s+of\s/iu.test(name);
}
function namedBuilding(text, saved) {
  const floor = NAME_THEN_FLOOR.exec(text), whole = value => { const read = classify(value, saved); return { ...read, building: true, guessed: !read.building || !!read.opens }; };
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
const PART_OF = /^(?:the\s+)?(?:(?:north|south|east|west|old|main|round|bell|clock|watch|royal)(?:ern)?[\s-]+)*(?:tower|stables?|barn|barracks|forge|smithy|keep)$|^(?:the\s+)?(?:(?:upstairs|downstairs|upper|lower|back|small|private|attic|basement|garden|rooftop)\s+)?(?:apartment|flat|penthouse)(?:\s+(?:no\.?\s*|#)?\w{1,4})?$/iu;
// "On the road to Roswaal Mansion" is the open road, not a building of that name, and "outside the
// kitchen", "leaving the kitchen" and "between the kitchen and the study" are no rooms of their own:
// somewhere in the building. "Heading to the kitchen" and "at the door to the kitchen" are the kitchen.
const WAY = /^((?:[\p{L}'-]+\s+){0,3}?)(?:(?:on|along|down) (?:the|his|her|their|your|its) (?:road|way|path|trail|route|street|highway|journey)(?: back)?(?: leading)? (?:to|towards?|for|into)|en route(?: back)? (?:to|for)|(?:road|path|trail|way|route|highway|street|lane)(?: leading)? (?:to|towards?)|(?:heading|headed|going|walking|riding|travell?ing|driving|moving|running|hurrying|returning|sailing)(?: back| over| up| down| home)? (?:to|towards?|for|into)|bound for|towards?)\s+(?:the\s+)?(\S.*)$/iu;
const NEARLY = /^(?:just |right |somewhere )?(outside|in front|near|nearby|by|beside|next to|close to|behind|opposite|across from|leaving|exiting|departing|left)\s+(?:of\s+)?(?:the\s+)?(\S.*)$/iu;
const INTO = /^(entering|stepping into|walking into|approaching|arriving at|reaching|nearing|(?:the )?(?:doors?|doorway|threshold)(?: leading)? (?:to|of|into))\s+(?:the\s+)?(\S.*)$/iu;
const BETWEEN = /^(?:somewhere )?between\s+(?:the\s+)?(\S.*?)\s+and\s+(?:the\s+)?(\S.*)$/iu, FROM_TO = /^(?:from\s+)?(?:the\s+)?(\S.*?)\s+(?:to|into)\s+(?:the\s+)?(\S.*)$/iu;
const PASSAGE = /(?:stairs?|staircase|stairway|stairwell|steps|ladder|hall|hallway|corridor|passage|passageway|tunnel|doors?|entrance|way)$/iu;
function inMotion(told, saved, guess) {
  const text = told.replace(/^(?:(?:you|we|they)(?:'re| are)\s+|(?:currently|now|just|still)\s+)+/iu, '');
  if (byName(saved, text)) return null;
  const read = value => splitWithin(value, saved, guess), inside = parts => parts.some(part => part.room) && !parts.some(part => part.building && !part.either || part.outdoor);
  const road = { ...classify('road', []), text: told }, somewhere = { ...classify('', []), text: told, zone: true, beside: true };
  const between = BETWEEN.exec(text);
  if (between) { const ends = [read(between[1]), read(between[2])]; return ends.every(inside) ? [somewhere] : ends.some(parts => parts.some(part => part.building || part.outdoor)) ? [road] : null; }
  const way = WAY.exec(text);
  if (way) {
    // "Corridor toward the library" is the corridor.
    const from = classify(way[1], saved);
    if (from.room || from.outdoor || from.building) return null;
    const to = read(way[2]);
    return inside(to) ? to : [road];
  }
  const into = INTO.exec(text);
  if (into) { const to = read(into[2]); return inside(to) ? to : !to.some(part => part.building) ? null : /^(?:entering|stepping|walking)/iu.test(into[1]) ? to : to.map(part => part.building ? { ...part, outsideOf: true } : part); }
  const near = NEARLY.exec(text);
  if (near) { const to = read(near[2]); return inside(to) ? [somewhere] : /^(?:leaving|exiting|departing|left)$/iu.test(near[1]) && to.some(part => part.building) ? to.map(part => part.building ? { ...part, outsideOf: true } : part) : null; }
  const across = FROM_TO.exec(text);
  return across && !PASSAGE.test(across[1]) && inside(read(across[1])) && inside(read(across[2])) ? read(across[2]) : null;
}
function splitPart(part, saved, guess = true) {
  const moving = inMotion(squash(part), saved, guess);
  if (moving) return moving;
  const told = squash(part), text = told.replace(/^(?:(?:you(?:'re| are)|we(?:'re| are)|currently|now)\s+)?(?:(?:just|deep|still)\s+(?=inside))?(?:(?:the\s+)?interior of|inside|in|at|within|into)\s+/iu, '');
  const parts = splitWithin(text, saved, guess);
  return /^(?:\S+\s+){0,3}(?:inside|within|interior of)\s/iu.test(told.slice(0, told.length - text.length)) ? parts.map(item => item.building ? { ...item, within: true } : item) : parts;
}
function splitWithin(text, saved, guess) {
  // "on the second floor" and "in the east wing" only say where in the building.
  const bare = withoutFloor(withoutZone(text), saved);
  const open = SPOT.exec(bare);
  if (open && classify(open[1], saved).outdoor && classify(open[2], saved).building) return [{ ...classify(open[2], saved), outsideOf: true }];
  const outsideOf = /^(?:just\s+)?(?:outside|out front of|in front of|behind|near|beside|by)\s+(?:of\s+)?(.+)$/iu.exec(bare);
  if (outsideOf && classify(outsideOf[1], saved).building) return [{ ...classify(outsideOf[1], saved), outsideOf: true }];
  // "Kitchen doorway" is at the kitchen.
  const sill = /^(.+?)(?:'s)?\s+(?:doorway|threshold)$/iu.exec(bare);
  if (sill && classify(sill[1], saved).room) return [classify(sill[1], saved)];
  const door = /^(.+?)(?:'s)?\s+(?:entrance|door|doors|doorway|threshold)$/iu.exec(bare);
  if (door && DETACHED.has(lastWord(door[1]))) return [{ ...classify(door[1], saved), outsideOf: true }];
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
    if (BUILDING.has(lastWord(left)) && !EITHER.has(lastWord(left)) && isRoom(right) && !/^rooms?$/iu.test(right)) return [classify(right, saved), { ...classify(left, saved), plain: !/\s\p{Lu}/u.test(left) }];
    if (BUILDING.has(lastWord(left)) && !EITHER.has(lastWord(left)) && classify(right, saved).zone) return [classify(left, saved)];
  }
  return [{ ...classify(withoutSpot(bare, saved), saved), whole: bare }];
}

const ARROW = /\s*(?:->|=>|[→⟶⇒])\s*/u;
const SEPARATORS = /\s*(?:[,;|>»→⟶⇒•·\\]|->|=>|\/|:{1,2}(?=\s)|\s[-–—]\s|[–—])\s*/u;
// Reads one location line. Returns { status, building, room, near, single }:
//   inside    a building, with its room when the line names one
//   room      a room with no building named
//   outside   in the open air (near: the building it is beside, if any)
//   elsewhere a place that is neither (a city, a ship, a region)
//   none      no location at all
// others: with no building named, the names in the line that are no known kind of place.
const BELOW = /^(?:the\s+)?(?:basement|cellars?|underground|dungeons?)(?:\s+(?:floor|level))?$/iu;
export function readPlace(value, saved = []) {
  const line = squash(value).replace(STATE_AFTER, '').replace(/^(?:current\s+)?(?:location|loc|place)\s*:\s*/iu, '').replace(/[.!?]+$/u, '');
  if (!line || /^(?:unknown|none|n\/a|-+)$/iu.test(line)) return { status: 'none', text: line };
  // Parentheses are one more part: "Guest Room (Roswaal Mansion)".
  // "Copper Lantern (inn)" says what the Copper Lantern is.
  const flat = line.replace(/(\p{Lu}[\p{L}'-]*)\s*\((?:an?\s+)?(\p{Ll}+)\)/gu, (whole, name, kind) => BUILDINGS.has(kind) && !EITHER.has(kind) && !BUILDING.has(name.toLowerCase()) ? `${name} ${kind}` : whole).replace(/\s*\(([^()]*)\)/gu, ', $1').replace(/\s*\[([^[\]]*)\]/gu, ', $1');
  // "Guest Room → Kitchen" has gone on to the kitchen, and "Building: Alder Inn | Room: Kitchen" names its parts.
  const legs = flat.replace(/(^|[,;|]\s*)(?:room|building|floor|area|city|town|region|country|district|place|location)\s*:\s*/giu, '$1').replace(/\b(\d)\/F\b/gu, '$1F').split(ARROW).map(leg => leg.split(SEPARATORS));
  const plainRoom = part => { const read = splitPart(part ?? '', saved); return read.length === 1 && read[0].room && !read[0].building; };
  for (let n = 0; n + 1 < legs.length; n++) if (plainRoom(legs[n].at(-1)) && plainRoom(legs[n + 1][0])) legs[n].pop();
  const cuts = legs.flat().map(part => part.trim()).filter(Boolean).slice(0, 12);
  let parts = cuts.flatMap(part => splitPart(part, saved));
  if (parts.some(part => part.building && !part.guessed)) parts = cuts.flatMap(part => splitPart(part, saved, false));
  // "Fort Kael, Red Lion Inn, common room": there the fort is the town.
  if (parts.some(part => part.building && !part.opens && !PART_OF.test(part.text))) parts = parts.map(part => part.opens ? { ...part, building: false } : part);
  // "Empty tavern common room, Red Fox Inn": the tavern is what the inn is.
  if (parts.some(part => part.building && !part.plain)) parts = parts.filter(part => !part.plain || part.savedBuilding);
  // "Bedchamber, east tower, Royal Castle": a plain tower or stable beside a building is a part of it.
  if (parts.some(part => part.building && !PART_OF.test(part.text))) parts = parts.map(part => part.building && !part.savedBuilding && !part.outsideOf && PART_OF.test(part.text) ? { ...part, building: false, zone: true, room: !parts.some(other => other.room) } : part);
  const result = { status: 'elsewhere', text: line, building: '', room: '', near: '', single: parts.length === 1, others: [], savedBuilding: null };
  if (!parts.length) return { ...result, status: 'none' };
  // The building: a saved one first, then a plain building word, then "hall" or
  // "library" when nothing else is the building and a room is named inside it.
  let at = parts.findIndex(part => part.savedBuilding);
  // "Common room, The Copper Lantern, Bree": a name with "The" beside a room is its building.
  const called = () => {
    const places = parts.filter(part => !part.zone), beside = places.findIndex(within), named = part => part && /^the\s/iu.test(part.text) && isName(part.text, saved);
    return beside < 0 ? -1 : parts.indexOf([places[beside + 1], places[beside - 1], places.length === 3 && beside === 2 ? places[0] : null].find(named));
  };
  if (at < 0) at = parts.findIndex(part => part.building && !part.outsideOf);
  const within = part => part.room || INDOORS.test(part.text) && !(/^the\s/iu.test(part.text) && isName(part.text, saved));
  if (at < 0) at = parts.findIndex(part => SHIP.test(part.text) && !part.room && !part.outdoor && parts.some(other => other !== part && within(other)));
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
  // "Behind the shed, Alder Inn": the nearer of the two says where.
  if (at > 0 && outsideOf && parts.indexOf(outsideOf) < at && !parts.some(part => part.room)) return { ...result, status: 'outside', near: display(outsideOf.text) };
  if (at < 0) {
    if (outsideOf) return { ...result, status: 'outside', near: display(outsideOf.text) };
    // Names that may be a building an earlier line told more about.
    if (!parts.some(part => part.outdoor && !standsIn(part.text, true))) result.others = parts.filter(part => !part.room && !part.outdoor && !part.zone).map(part => display(part.text));
    const each = parts.filter(part => part.room), rooms = each.some(part => !BELOW.test(part.text)) ? each.filter(part => !BELOW.test(part.text)) : each;
    // "Town Hall" alone may be a building; the tracker decides from where the story was.
    if (rooms.length) return { ...result, status: 'room', room: display(withoutState(rooms.at(-1).text)), either: rooms.length === 1 && rooms[0].either };
    if (parts.some(part => part.outdoor)) return { ...result, status: 'outside' };
    // "Outside the kitchen": still in the building the story was in.
    if (parts.some(part => part.beside)) return { ...result, status: 'room', others: [] };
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
  const near = parts.map((part, index) => ({ part, index })).filter(({ part, index }) => index !== at && !named.has(part) && (part.room || part.outdoor && !standsIn(part.text, index > at, building) || savedRoom(building.savedBuilding, part.text)))
    .sort((a, b) => Math.abs(a.index - at) - Math.abs(b.index - at) || a.index - b.index);
  if (named.size) result.below = true;
  const inner = near.find(({ part }) => !part.outdoor || part.room)
    ?? (near.length ? undefined : parts.map((part, index) => ({ part, index })).filter(({ part, index }) => index !== at && !part.building && within(part)).sort((a, b) => Math.abs(a.index - at) - Math.abs(b.index - at) || a.index - b.index)[0]);
  const open = near.find(({ part }) => part.outdoor && !part.room);
  if (open && (!inner || Math.abs(open.index - at) < Math.abs(inner.index - at))) return { ...result, status: 'outside', near: result.building, building: '' };
  if (inner) {
    // A room saved under the longer name ("Hallway outside the kitchen") is still found by it.
    const named = building.savedBuilding?.rooms?.filter(room => inner.part.whole && placeKey(room.name) === placeKey(inner.part.whole)) ?? [];
    const match = named.length === 1 ? named[0] : savedRoom(building.savedBuilding, inner.part.text);
    result.room = display(match?.name || withoutState(inner.part.text));
  }
  return { ...result, status: 'inside' };
}
// Rooms the story has not seen yet have no name to be found by. The same name on
// two floors ("Hallway") still names a room.
function savedRoom(location, name) {
  if (!location) return null;
  const rooms = location.rooms.filter(room => !room.unexplored);
  return rooms.find(room => placeKey(room.name) === placeKey(name)) ?? rooms.find(room => roomKey(room.name) === roomKey(name)) ?? byName(rooms, name);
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

// Puts the rooms of a tracked building on their floors. Again once its rooms have their records:
// a staircase told in one room says that there is another floor.
export function setFloors(building) {
  // "Bedroom, Mia's apartment, 4th floor" says where the apartment is, not that it has four floors.
  const floors = building.rooms.map(toldFloor), told = new Set(floors.filter(floor => floor !== null)), up = isFlat(building.name) && told.size < 2 && (Number.isInteger([...told][0] ?? 1) || floors.every(floor => floor !== null));
  if (up) building.told = [];
  const levels = assignFloors(building.name, building.rooms.map((room, index) => ({ name: room.name, floor: up ? null : floors[index], record: room.record })), floorsOn(building.name, [], (building.told ?? []).filter(item => item.storeys)));
  building.rooms.forEach((room, index) => { room.level = levels[index]; });
}
// A line that says the story is where it was.
const STAYS = /^[\s([]*(?:(?:the )?same(?: (?:place|location|room))?(?: as (?:before|above))?|(?:still )?(?:unchanged|here)|no change)[\s)\].]*$/iu;
// Every location line of the chat, oldest first, then where it is now.
// Returns { place, buildings }: buildings lists each building the story has
// been in with its rooms in the order first visited; place is where it is now.
// log says for each line, by the reply it is in, which building and room that was.
// The outside of a building, kept beside its rooms: it has a record of its own like they have.
export const outsideOf = building => building.outside ??= { key: 'outside', name: OUTSIDE, level: 1, outside: true, first: null, last: null };
// "Garden" after a line in the mansion is that mansion's garden; a street or a market is not.
const ITS_OWN = /\b(?:gardens?|courtyard|yard|backyard|grounds|gates?|front steps|steps|porch|terrace|lawn|veranda|patio|driveway|drive|stables?|outside|outdoors)\b/iu;
export function trackPlaces({ history = [], location = '', latest = null } = {}, saved = []) {
  const known = Array.isArray(saved) ? saved : [];
  const lines = (Array.isArray(history) ? history : [])
    .filter(entry => entry && typeof entry.value === 'string' && entry.value.trim() && !STAYS.test(entry.value) && Number.isSafeInteger(entry.index))
    .slice(-600);
  const now = typeof location === 'string' ? location.trim() : '';
  if (now && !STAYS.test(now) && (!lines.length || squash(lines.at(-1).value) !== squash(now))) lines.push({ index: Number.isSafeInteger(latest) ? latest : null, value: now });
  // "Ground floor" and "first floor" for different rooms are two floors, the first one up;
  // for the same room they are one.
  const onFloor = test => new Set(lines.filter(line => !line.at && test.test(line.value)).map(line => line.value)), roomsOn = values => new Set([...values].map(value => placeKey(readPlace(value, known).room)).filter(Boolean));
  const ground = onFloor(/\bground[\s-]+(?:floor|level)\b/iu), first = ground.size ? onFloor(/\b(?:first|1st)[\s-]+(?:floor|storey)\b/iu) : new Set();
  const grounds = first.size ? roomsOn(ground) : null, up = !!grounds && ![...roomsOn(first)].some(room => grounds.has(room));
  const buildings = [], log = [];
  let inside = null, beside = null, place = { status: 'none', text: '', index: null };
  const findBuilding = (name, savedBuilding) => {
    const id = savedBuilding?.id;
    let found = id ? buildings.find(item => item.savedId === id) : null;
    found ??= buildings.find(item => placeKey(item.name) === placeKey(name));
    found ??= byName(buildings.filter(item => !item.savedId || !id), name);
    if (!found) {
      found = { key: id ? `saved:${id}` : `story:${placeKey(name)}`, name, savedId: id || '', rooms: [], told: [], first: null, last: null };
      buildings.push(found);
    } else if (id && !found.savedId) { found.savedId = id; found.key = `saved:${id}`; found.name = savedBuilding.name; }
    return found;
  };
  for (const line of lines) {
    // A room on record from an earlier chat is told by its names, and needs no reading (at).
    const read = line.at ? { status: 'inside', text: line.value, building: line.at.building, room: line.at.room, savedBuilding: byName(known, line.at.building), others: [] } : readPlace(line.value, known), floor = line.at ? line.at.level ?? null : readFloor(line.value, up) ?? (read.below ? -1 : null);
    let building = null, inferred = false;
    // The open air beside a building: that building is named, or the story just left it.
    const own = line.at && isOutsideName(line.at.room), near = own ? line.at.building : read.status === 'outside' ? read.near || (read.single && ITS_OWN.test(read.text) ? (inside ?? beside)?.name ?? '' : '') : '';
    if (near) {
      const known = buildings.length;
      beside = findBuilding(near, null);
      if (buildings.length > known) beside.unseen = true;
      const out = outsideOf(beside);
      out.first ??= line.index; out.last = line.index; settingOf(beside, line.value);
      inside = null; place = { ...read, status: 'outside', room: '', near: beside.name, beside, index: line.index };
      log.push({ index: line.index, building: beside, room: out });
      continue;
    }
    if (read.status === 'inside') building = findBuilding(read.building, read.savedBuilding);
    // "Common room, Copper Lantern" is in the Copper Lantern inn of an earlier line.
    else if (read.others.length) building = read.others.map(name => buildings.find(item => !item.around?.has(placeKey(name)) && [placeKey(item.name), placeKey(item.name).replace(/\s+\S+$/u, '')].includes(placeKey(name)))).find(Boolean) ?? null;
    // A line naming only a room ("Kitchen") is in the building the story was already in.
    else if (read.status === 'room' && read.single && inside) { building = inside; inferred = true; }
    // "Town Hall" or "Royal Library" on its own, with no building before it, is the building.
    else if (read.status === 'room' && read.single && read.either) { building = findBuilding(read.room, null); read.room = ''; }
    if (building && read.status === 'inside') for (const name of read.around ?? []) (building.around ??= new Set()).add(name);
    beside = building;
    if (building) {
      delete building.unseen; settingOf(building, line.value);
      building.first ??= line.index; building.last = line.index;
      // What the line says of the building's floors, also when it names no room there.
      const storeys = line.at ? null : storeysIn(line.value);
      for (const said of [floor, storeys && { storeys }]) if (said && said !== 1 && !building.told.some(item => JSON.stringify(item) === JSON.stringify(said))) building.told.push(said);
      // A shed is its own only room.
      if (!read.room && isOneRoom(building.name)) { const drawn = building.savedId ? known.find(item => item.id === building.savedId)?.rooms : null; if (!drawn) read.room = building.name; else if (drawn.length === 1) read.room = drawn[0].name; }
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
    log.push({ index: line.index, building: place.building || null, room: place.status === 'inside' ? place.room : null });
  }
  for (const building of buildings) setFloors(building);
  // The floor the story is on, when it says so or its room is known.
  if (place.status === 'inside') {
    const highest = Math.max(2, ...place.building.rooms.map(room => room.level));
    place.level = place.room?.level ?? (isFlat(place.building.name) && !place.building.told.length ? 1 : Number.isInteger(place.floor) ? place.floor : { up: 2, top: highest, down: 1 }[place.floor] ?? null);
  }
  return { place, buildings: buildings.slice(-BUILDING_LIMITS.locations), firstIsAbove: up, log };
}

// What else its lines say of where a building is: "Arlam village", "the capital".
function settingOf(building, value) {
  const own = placeKey(building.name);
  for (const part of String(value).split(/[,;|()/]|\s[-–—]\s/u).map(placeKey)) if (part && part !== own && !own.includes(part) && !part.includes(own) && (building.setting?.size ?? 0) < 24 && !building.rooms.some(room => placeKey(room.name) === part)) (building.setting ??= new Set()).add(part);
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
  const named = rooms.filter(item => placeKey(item.name) === key), same = named.length ? named : rooms.filter(item => roomKey(item.name) === roomKey(key)), here = same.find(item => levelOf(item) === room.level);
  if (here) return here;
  const passage = isPassage(room.name) && rooms.find(item => levelOf(item) === room.level && isPassage(item.name));
  if (passage) return passage;
  // Another floor's hallway or bathroom is not this one, once the plan has floors.
  if (Number.isInteger(room.level) && REPEATED.has(roomType(room.name)) && levelsOf(location).length > 1) return null;
  return same[0] ?? byName(rooms, room.name);
}

// ---- Sketching a building the story has not saved -----------------------------
// The whole building from the start: each floor has the rooms its kind of building usually has
// (building-floors.js), where its kind of plan puts them (building-plans.js), and they stay
// unexplored until the story goes in. A room the story visits takes the place meant for it, so the
// plan keeps its shape as you explore. Floors are joined by stairs that stand in the same place on
// each. Rooms the story has seen get windows and furniture. The same story always gives the same plan.
const DOOR = 1.8, round = value => Math.round(value * 20) / 20, r2 = value => Math.round(value * 100) / 100;
const SKETCH_ROOM_LIMIT = BUILDING_LIMITS.rooms - 6;
const UNEXPLORED = 'Unexplored room';

// A room's size and look: what the story said of it (record), or its own guess.
function lookOf(name, building, record, kind = '') {
  const look = roomLook(nameIn(building, name), building, kind);
  if (!record) return look;
  const windows = [...new Set((record.windows ?? []).flatMap(item => /\b(?:left|west)/i.test(item.place) && !/\b(?:far|near|north|south|back)\b/i.test(item.place) ? ['left'] : /\b(?:right|east)/i.test(item.place) && !/\b(?:far|near|north|south|back)\b/i.test(item.place) ? ['right'] : []))];
  return { ...look, ...(record.size ? { width: record.size[0] * 2, height: record.size[1] * 2, told: true, shape: undefined } : {}), ...(record.shape ? { shape: record.shape } : {}), record, ...(windows.length ? { windows } : {}) };
}

const uniqueName = (name, taken) => {
  let label = name, n = 2;
  while (taken.has(placeKey(label))) label = `${name} ${n++}`;
  taken.add(placeKey(label));
  return label;
};

// Pictures, plants, lamps and small things for what the story leaves open.
const DRESSING = 18;
export function dressed(location, room, record, pieces, limit) {
  if (limit <= 0 || room.unexplored || room.kind === 'hall' && roomType(room.name, room.kind) === 'stairs') return [];
  return decorate(location, room, pieces, { record, limit });
}
// Doors, windows and furniture for rooms already placed, within the limits. records: what the
// story said of them, by room id; the rest is a guess, with a few things of each room's own.
export function fitOut(location, roomIds, records = new Map()) {
  const rooms = location.rooms.filter(room => roomIds.has(room.id) && !room.unexplored);
  const nextId = (prefix, list) => { let n = list.length + 1; while (list.some(item => item.id === `${prefix}_${n}`)) n++; return `${prefix}_${n}`; };
  for (const room of rooms) {
    const record = records.get(room.id), told = record && openAs(location, room, record, BUILDING_LIMITS.openings);
    const hidden = SECRET.test(location.openings.find(item => item.roomId === room.id && item.type === 'door')?.note ?? '');
    // Rooms that already have a window keep the ones they have; there are none underground or in a secret room.
    if (told || hidden || levelOf(room) < 0 || location.openings.some(item => item.type === 'window' && item.roomId === room.id)) continue;
    const boards = boardWalls(location, room, record);
    for (const window of windowsFor(location, room, { hall: room.kind === 'hall' })) {
      if (boards.has(window.wall)) continue;
      if (location.openings.length >= BUILDING_LIMITS.openings) break;
      if (isOnWall(room, window)) location.openings.push({ id: nextId('window', location.openings), roomId: room.id, ...window });
    }
  }
  // A shape that is only a guess gives way where another room's door leads into what it cuts off.
  for (const room of rooms) if (room.shape && !records.get(room.id)?.shape && openingsAround(location, room).some(item => item.type === 'door' && !isOnWall(room, item, .01))) delete room.shape;
  rooms.forEach((room, index) => {
    // Busy rooms may take more than an even share; every room keeps some.
    const record = records.get(room.id), spare = BUILDING_LIMITS.furniture - location.furniture.length, share = Math.min(isDescribed(record) ? 60 : 24, spare, Math.max(2, Math.floor(spare / (rooms.length - index) * 1.4)));
    let pieces = [];
    // A record with a size and not one thing in it says nothing of the furniture, unless it says the room is empty.
    if (!isDescribed(record) || !record.items.length && !/\b(?:empty|emptied|bare|unfurnished|nothing|stripped|cleared|vacant|abandoned|void)\b/iu.test(`${record.state ?? ''} ${record.story ?? ''}`)) {
      pieces = furnishRoom(location, room, share);
      // What the story named stands in for the guess of the same kind: no second hearth beside it.
      for (const { type } of record?.items.length ? furnishAs(location, room, record.items, share, []).furniture : []) { const guess = pieces.findIndex(item => item.type === type); if (guess >= 0) pieces.splice(guess, 1); }
    }
    if (record?.items.length) pieces.push(...furnishAs(location, room, record.items, Math.max(0, share - pieces.length), pieces).furniture);
    // Rugs first so they are drawn under everything else.
    for (const item of [...pieces.filter(one => one.type === 'rug'), ...pieces.filter(one => one.type !== 'rug')]) location.furniture.push({ id: nextId('item', location.furniture), roomId: room.id, ...item });
  });
  // Every room has its furniture; what is left of the limit goes to the look of them.
  rooms.forEach((room, index) => {
    const share = Math.min(DRESSING, Math.floor((BUILDING_LIMITS.furniture - location.furniture.length) / (rooms.length - index))), mine = location.furniture.filter(item => item.roomId === room.id);
    const more = dressed(location, room, records.get(room.id), mine, share), first = location.furniture.indexOf(mine[0]);
    for (const item of more) { const piece = { id: nextId('item', location.furniture), roomId: room.id, ...item }; if (item.type === 'rug' && first >= 0) location.furniture.splice(first, 0, piece); else location.furniture.push(piece); }
  });
}
// A door in a room's wall. spans: where that wall meets what the door leads to; the whole wall if not said.
const doorTo = (room, wall, spans = wallSpans(room, wall), most = DOOR) => {
  const [from, to] = spans.reduce((best, span) => span[1] - span[0] > best[1] - best[0] + .01 ? span : best), long = to - from, width = Math.min(most, long - .4), whole = from < .01 && long >= 6 && !cutsOf(room).length;
  return { type: 'door', wall, width: round(width), offset: round(whole ? 1.5 : from + Math.max(.2, (long - width) / 2)) };
};
// Where a room's wall meets any of these rooms. At the corner of two hallways a door is in one of them.
const meetings = (room, others, wall) => {
  const spans = others.flatMap(other => meeting(room, other, wall)), wide = spans.filter(([from, to]) => to - from >= DOOR + .4);
  return wide.length ? wide : spans.length ? [[Math.min(...spans.map(span => span[0])), Math.max(...spans.map(span => span[1]))]] : wallSpans(room, wall);
};
// Stretches of a room's wall with nothing before them for a few steps: where a front door can be.
function openGround(location, room, wall) {
  const flat = wall === 'north' || wall === 'south', base = flat ? room.x : room.y, line = wall === 'north' ? room.y : wall === 'south' ? room.y + room.height : wall === 'west' ? room.x : room.x + room.width;
  const outside = outsideStretches(location, room, wall), step = wall === 'north' || wall === 'west' ? -3 : 0;
  return wallSpans(room, wall).flatMap(([low, high]) => outside.map(([from, to]) => [Math.max(low, from), Math.min(high, to)])).filter(([from, to]) => to - from >= DOOR + .4 && !location.rooms.some(other => {
    if (other.id === room.id || levelOf(other) !== levelOf(room)) return false;
    const [a, long, c, deep] = flat ? [other.x, other.width, other.y, other.height] : [other.y, other.height, other.x, other.width];
    return a < base + to - .01 && a + long > base + from + .01 && c < line + step + 3 - .01 && c + deep > line + step + .01;
  }));
}
// The front door: into the entrance hall or the room everything opens into, else at the end of a
// hallway. halls: that floor's hallways, the first one first.
function frontDoor(location, first, halls) {
  const ends = halls.flatMap(hall => (hall.width >= hall.height ? ['west', 'east', 'south', 'north'] : ['south', 'north', 'west', 'east']).map((wall, at) => ({ room: hall, wall, at: at > 1 ? 1 : 0 }))).sort((a, b) => a.at - b.at);
  const near = first ? [...first.walls, 'south', 'west', 'east', 'north'].map(wall => ({ room: first.room, wall })) : [], others = location.rooms.filter(room => levelOf(room) === 1 && roomType(room.name, room.kind) !== 'stairs').flatMap(room => ['south', 'west', 'east', 'north'].map(wall => ({ room, wall })));
  for (const { room, wall } of [...near, ...ends, ...others]) {
    const [span] = openGround(location, room, wall).sort((a, b) => b[1] - b[0] - a[1] + a[0]);
    if (span) return { id: 'entrance', roomId: room.id, type: 'door', wall, width: DOOR, offset: round((span[0] + span[1] - DOOR) / 2) };
  }
  return null;
}

// The free place that suits a room: one meant for its kind, then a plain one,
// then the nearest in size.
function placeFor(slots, size) {
  // The room behind the front door stays an entrance hall.
  const open = slots.filter(slot => !slot.name && (slot.type !== 'entrance' || size.type === 'entrance')), area = slot => Math.abs(slot.width * slot.height - size.width * size.height);
  return open.find(slot => slot.type === size.type) ?? open.find(slot => slot.type === 'room') ?? open.sort((a, b) => area(a) - area(b))[0] ?? null;
}
// The room a secret one is entered from, or undefined for any other room: the one whose secret door
// leads to it, one that its own secret door leads to, else the one the story was in before.
const isSecret = door => SECRET.test(`${door.place} ${door.note ?? ''}`), toldSecret = room => (room.record?.doors ?? []).filter(isSecret), speaksOf = (door, room) => placeKey(`${door.place} ${door.note ?? ''}`).includes(placeKey(room.name));
const isNear = door => /\bnear\b/iu.test(door.place) || !/\b(?:far|left|right)\b/iu.test(door.place);
// The secret door a room is entered by: the one in its near wall. A room without a near door has it in the wall of the
// room it leads to, if that one was there first or only this one is called hidden.
function wayIn(rooms, room) {
  const doors = room.record?.doors ?? [], secret = toldSecret(room);
  return secret.find(isNear) ?? (doors.some(isNear) ? undefined : secret.find(door => rooms.some(other => other !== room && speaksOf(door, other) && (SECRET.test(room.name) && !SECRET.test(other.name) || doors.every(isSecret) && rooms.indexOf(other) < rooms.indexOf(room)))));
}
export function secretBeside(rooms, room) {
  const near = rooms.filter(other => other !== room && other.level === room.level && roomType(other.name) !== 'stairs'), from = near.find(other => toldSecret(other).some(door => door !== wayIn(rooms, other) && speaksOf(door, room)));
  if (from || !SECRET.test(room.name) && !wayIn(rooms, room)) return from;
  return near.find(other => toldSecret(room).some(door => speaksOf(door, other))) ?? near.filter(other => rooms.indexOf(other) < rooms.indexOf(room)).at(-1);
}
// Each floor of the building: { level, slots, halls, stairs, secret }, where a slot
// with a name is a room the story has seen.
function floorsOf(name, visited, told = []) {
  // What else a floor may hold: nothing in a shed or a hut beyond what the story named.
  const more = (level, room, type) => isOneRoom(name) ? [type] : moreRooms(level, room);
  const sort = kindName(name, visited), floors = new Map(), floor = (level, types) => {
    // Rooms nobody has seen differ a little in size too, except where they are all alike.
    const slot = (type, index) => { const size = typeSize(type), seed = hashOf(`${placeKey(name)}/${level}/${index}`), vary = bits => isUniform(sort, level) ? 1 : .88 + ((seed >>> bits) % 6) * .06; return { ...size, width: Math.round(size.width * vary(3)), height: Math.round(size.height * vary(9)) }; };
    if (!floors.has(level)) { const slots = (types ?? moreRooms(level)).map(slot); floors.set(level, { level, slots, usual: slots.length, halls: [], stairs: '', secret: [] }); }
    return floors.get(level);
  };
  const planOf = (at, hall = at.halls.length > 0) => planKind(sort, at.level, at.usual, { name, hall, shape: at.way?.shape, count: at.slots.length });
  const levels = floorsOn(name, visited, told), usual = blueprintFor(name, visited, levels), attics = new Set(visited.filter(room => room.level > 1 && /\b(?:attic|garret)\b/iu.test(room.name)).map(room => room.level));
  for (const [level, types] of usual) if (levels.includes(level) && !attics.has(level)) floor(level, types);
  floor(1);
  visited.forEach((room, order) => {
    const size = lookOf(room.name, name, room.record), at = floor(room.level, more(room.level, room.name, size.type)), beside = secretBeside(visited, room);
    // A secret room has no place among the others: it is found behind one of them. Two that lead to each other are not both hidden.
    if (beside && !(at.secret.some(item => item.room === beside && item.beside === room))) { at.secret.push({ room, beside, size, order }); return; }
    if (size.type === 'hallway' && at.halls.length < hallCount(planOf(at, true), at.slots.length)) { at.halls.push(room.name); if (room.record && !at.way) { const { size: told, shape } = room.record; at.way = { ...(told ? { deep: Math.min(16, Math.max(3, Math.min(...told) * 2)), long: Math.min(90, Math.max(...told) * 2) } : {}), ...(shape ? { shape: shape.kind } : {}) }; } return; }
    if (size.type === 'stairs' && !at.stairs) { at.stairs = room.name; return; }
    let slot = placeFor(at.slots, size);
    // A chapel does not fit a closet's place, nor a pantry a kitchen's: that takes one more room.
    const fits = slot && (slot.type === size.type || size.told || slot.width * slot.height >= size.width * size.height * .6 && slot.width * slot.height <= size.width * size.height * 2);
    if (slot && !fits && at.slots.length < PER_BAND) at.slots.push(slot = { ...typeSize(size.type), extra: true });
    if (!slot) { at.slots.push(...[size.type, ...more(room.level, room.name, size.type).slice(1)].map(typeSize)); slot = placeFor(at.slots, size); }
    // The place in the building is the slot's; how big it is and how it looks are the room's own.
    Object.assign(slot, size, { type: slot.type, name: room.name, order });
  });
  for (const level of levels) floor(level, isOneRoom(name) ? ['room'] : undefined);
  for (const at of floors.values()) at.kind = planOf(at);
  // A floor above stands on the hallways of the ground floor, also with fewer rooms, unless the story has its own way there.
  const base = floors.get(1)?.kind;
  for (const at of floors.values()) if (at.level > 1 && !['hub', 'straight', undefined].includes(base) && !at.way?.shape && !isUniform(sort, at.level) && at.slots.length <= PER_BAND * 2 && at.halls.length <= hallCount(base, at.slots.length)) at.kind = base;
  return [...floors.values()].sort((a, b) => a.level - b.level);
}

// A room's shape and floor on the plan, once it is known which way it faces.
const looks = ({ shape, record }, far) => { const turned = shapeFacing(shape, far), floor = record?.floor ? floorTold(record.floor) : ''; return { ...(turned ? { shape: turned } : {}), ...(floor ? { floor } : {}), ...(floor === 'carpet' && colorTold(record.floor) ? { tone: colorTold(record.floor) } : {}), ...(toldStamp(record) ? { told: toldStamp(record) } : {}) }; };
// A shed or a hut: one room with its door to the open, and no hallway.
function sketchRoom(building, id) {
  const name = clip(building.rooms[0]?.name || building.name), record = building.rooms[0]?.record, { width, height, shape } = lookOf(name === clip(building.name) ? 'room' : name, building.name, record);
  const room = { id: 'room_1_1', name, x: 0, y: 0, width, height, ...looks({ shape, record }, 'north') };
  const location = { id, name: clip(building.name), description: 'Sketched from the story. Save it to change sizes, doors and furniture.', width, height, revision: 1, rooms: [room], openings: [{ id: 'entrance', roomId: room.id, ...doorTo(room, 'south') }], furniture: [] };
  fitOut(location, new Set([room.id]), new Map(record ? [[room.id, record]] : []));
  try { return normalizeBuildingLocations([location], { strict: true })[0]; }
  catch { return normalizeBuildingLocations([{ ...location, furniture: [] }], { strict: false })[0]; }
}
// Puts the secret rooms the story has found behind the rooms they are entered from, on the side the
// story says, else at the far wall. The other rooms stay as they are.
const SECRET_DOOR = 1.4;
function hideRooms(location, found, records, doors) {
  const room = 40, move = (x, y) => { for (const item of location.rooms) { item.x = r2(item.x + x); item.y = r2(item.y + y); } };
  move(room, room); location.width += room; location.height += room;
  const placed = new Map(), limit = { width: location.width + room, height: location.height + room };
  // One behind another secret room waits for that one.
  for (const { room: own, beside, size, level, order } of [...found].sort((a, b) => Number(found.some(item => item.room === a.beside)) - Number(found.some(item => item.room === b.beside)) || a.order - b.order)) {
    const view = floorOf({ ...location, openings: [...location.openings, ...doors] }, level), host = placed.get(beside) ?? view.rooms.find(item => !item.unexplored && item.name === beside.name);
    const told = toldSecret(beside).find(door => speaksOf(door, own)) ?? toldSecret(own).find(door => !isNear(door) && speaksOf(door, beside)) ?? toldSecret(beside)[0], far = host ? farWall(view, host) : 'north', side = /\b(left|right|far|near)\b/iu.exec(told?.place ?? '')?.[1].toLowerCase();
    const walls = [...new Set([...(side ? [side] : []), 'far', 'left', 'right', 'near'])].map(one => wallFacing(far, one));
    const spot = host && besideRoom(view, size, [host], walls, limit) || besideRoom(view, size, null, undefined, limit);
    if (!spot) continue;
    location.width = view.width; location.height = view.height;
    const wall = ['north', 'east', 'south', 'west'].find(one => meeting(spot.rect, spot.hall, one).length), base = location.rooms.filter(item => /^secret_/u.test(item.id)).length + 1;
    const one = { id: `secret_${base}`, name: own.name, ...spot.rect, ...looks({ shape: size.shape, record: own.record }, OPPOSITE[wall]), ...onLevel(level) };
    if (own.record) records.set(one.id, own.record);
    placed.set(own, one); location.rooms.splice(order, 0, one);
    doors.push({ id: `door_${one.id}`, roomId: one.id, ...doorTo(one, wall, meetings(one, [spot.hall], wall), SECRET_DOOR), note: SECRET.test(told?.note ?? '') ? told.note.slice(0, 120) : 'Secret door' });
  }
  const left = Math.min(...location.rooms.map(item => item.x)), top = Math.min(...location.rooms.map(item => item.y));
  move(-left, -top);
  location.width = r2(Math.max(...location.rooms.map(item => item.x + item.width))); location.height = r2(Math.max(...location.rooms.map(item => item.y + item.height)));
}
export function sketchBuilding(building, id = 'story_sketch') {
  if (isOneRoom(building.name) && building.rooms.length < 2 && !building.rooms.some(room => room.level && room.level !== 1)) return sketchRoom(building, id);
  const given = building.rooms.slice(-SKETCH_ROOM_LIMIT), levels = assignFloors(building.name, given);
  let visited = given.map((room, index) => ({ name: clip(room.name), level: levels[index], ...(room.record ? { record: room.record } : {}) })), floors;
  for (;;) {
    floors = floorsOf(building.name, visited, building.told);
    const total = () => floors.reduce((sum, floor) => sum + floor.slots.length + floor.secret.length + hallCount(floor.kind === 'hub' ? 'turn' : floor.kind, floor.slots.length) + (floors.length > 1 ? 1 : 0), 0);
    // Too many for one plan: unexplored rooms go first, from the floors furthest from the ground.
    while (total() > BUILDING_LIMITS.rooms) {
      const floor = [...floors].sort((a, b) => Math.abs(b.level) - Math.abs(a.level)).find(item => item.slots.some(slot => !slot.name));
      if (!floor) break;
      floor.slots.splice(floor.slots.findLastIndex(slot => !slot.name), 1);
    }
    if (total() <= BUILDING_LIMITS.rooms || !visited.length) break;
    visited = visited.slice(1);
  }
  const many = floors.length > 1, flip = !!(hashOf(`${placeKey(building.name)}/flip`) >>> 5 & 1);
  let plans, width, height, west, north;
  for (let scale = 1; scale >= .4 - 1e-9; scale -= .1) {
    plans = floors.map(floor => ({ floor, ...planFloor(floor.kind, floor.slots, { scale, way: floor.way, flip }) }));
    // Floors above ground of one kind of plan share one frame: their hallways turn at the same places, and their walls stand on each other.
    const alike = plans.filter(plan => plan.floor.level > 0 && plan.frame && plan.kind === plans.find(one => one.floor.level === 1)?.kind && plan.kind === plan.floor.kind);
    if (alike.length > 1) {
      const most = key => Math.max(0, ...alike.map(plan => plan.frame[key] ?? 0)), like = { x: most('x'), y: most('y'), end: most('end'), turned: alike.find(plan => plan.floor.level === 1).frame.turned };
      plans = plans.map(plan => alike.includes(plan) ? { floor: plan.floor, ...planFloor(plan.kind, plan.floor.slots, { scale, way: plan.floor.way, flip, like }) } : plan);
    }
    // Every floor's first hallway, and so the stairs, stand in the same place.
    west = Math.max(many ? STAIRS : 0, ...plans.map(plan => -plan.left)); north = Math.max(...plans.map(plan => -plan.top));
    width = west + Math.max(...plans.map(plan => plan.right)); height = north + Math.max(...plans.map(plan => plan.bottom));
    if (width <= BUILDING_LIMITS.dimension && height <= BUILDING_LIMITS.dimension) break;
  }
  const location = {
    id, name: clip(building.name), description: 'Sketched from the rooms the story has visited. Save it to change sizes, doors and furniture.',
    width: Math.min(BUILDING_LIMITS.dimension, width), height: Math.min(BUILDING_LIMITS.dimension, height), revision: 1, rooms: [], openings: [], furniture: [],
  };
  const seen = [], unseen = [], ways = [], doors = [], behind = new Map(), records = new Map(), front = { first: null, halls: [] };
  for (const plan of plans) {
    const { floor } = plan, level = floor.level === 1 ? {} : { level: floor.level }, tag = floor.level < 0 ? `b${-floor.level}` : floor.level;
    const explored = floor.halls.length > 0 || !!floor.stairs || floor.slots.some(slot => slot.name), taken = new Set([...floor.halls, ...floor.slots.map(slot => slot.name || '')].map(placeKey));
    const place = box => ({ x: r2(box.x + west), y: r2(box.y + north), width: box.width, height: box.height });
    const halls = plan.halls.map((hall, index) => ({ id: `hall_${tag}_${index + 1}`, name: floor.halls[index] || uniqueName(hall.name, taken), kind: 'hall', ...place(hall), ...level, ...(explored ? {} : { unexplored: true }) }));
    const rooms = plan.rooms.map(({ spec, door, hub, ...box }) => {
      const room = { id: `room_${tag}_${floor.slots.indexOf(spec) + 1}`, name: spec.name || UNEXPLORED, ...place(box), ...(spec.name ? looks(spec, OPPOSITE[door]) : {}), ...level, ...(spec.name ? {} : { unexplored: true }) };
      if (spec.record) records.set(room.id, spec.record);
      (spec.name ? seen : unseen).push({ room, order: spec.order });
      return { room, spec, door, hub };
    });
    const hub = rooms.find(item => item.hub)?.room;
    for (const { room, spec, door } of rooms) {
      if (room === hub) continue;
      doors.push({ id: `door_${room.id.slice(5)}`, roomId: room.id, ...doorTo(room, door, meetings(room, hub ? [hub] : halls, door)) });
      behind.set(room.id, door);
      // The front door goes where the story has it, into the entrance hall when the building has one, or into a taproom.
      const rank = floor.level !== 1 ? 0 : fromStreet(spec.record) ? 3 : spec.type === 'entrance' || roomType(spec.name ?? '') === 'entrance' ? 2 : spec.type === 'tavern' ? 1 : 0;
      if (rank > (front.first?.rank ?? 0)) front.first = { room, spec, rank, walls: [OPPOSITE[door]] };
    }
    if (hub && floor.level === 1 && (front.first?.rank ?? 0) < 2) front.first = { room: hub, rank: 1, walls: ['south'] };
    if (floor.level === 1) front.halls = halls;
    floor.halls.forEach((name, index) => { const record = visited.find(room => room.name === name && room.level === floor.level)?.record; if (record && halls[index]) { records.set(halls[index].id, record); const { floor: ground, tone, told } = looks({ record }, 'north'); Object.assign(halls[index], ground ? { floor: ground } : {}, tone ? { tone } : {}, told ? { told } : {}); } });
    ways.push(...halls);
    if (many) {
      const stairs = { id: `stairs_${tag}`, name: floor.stairs || 'Stairs', kind: 'hall', x: west - STAIRS, y: north, width: STAIRS, height: HALL, ...level };
      ways.push(stairs);
      if (hub) doors.push({ id: `door_stairs_${tag}`, roomId: stairs.id, ...doorTo(stairs, 'east', meeting(stairs, hub, 'east')) });
    }
  }
  location.rooms = [...seen.sort((a, b) => a.order - b.order), ...unseen].map(item => item.room).concat(ways);
  const found = floors.flatMap(floor => floor.secret.map(item => ({ ...item, level: floor.level })));
  if (found.length) hideRooms(location, found, records, doors);
  const entrance = frontDoor(location, front.first, front.halls);
  const { first } = front, inner = behind.get(first?.room.id);
  // A room told from its street door faces away from that one, not from the hallway's.
  const turned = first?.rank === 3 && entrance?.roomId === first.room.id && entrance.wall === OPPOSITE[inner];
  if (turned && first.room.shape) {
    first.room.shape = shapeFacing(first.spec.shape, inner);
    const door = doors.find(item => item.roomId === first.room.id), spans = meetings(first.room, front.halls, inner);
    Object.assign(door, doorTo(first.room, inner, spans));
  }
  // A room with several doors faces away from the first.
  location.openings = [...(entrance && first?.room.id === entrance.roomId && (turned || !inner) ? [entrance] : []), ...doors];
  if (entrance && !location.openings.includes(entrance)) location.openings.push(entrance);
  fitOut(location, new Set(location.rooms.map(room => room.id)), records);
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
// Makes the floor longer: a hallway with open ground past its right or lower end grows, and the new
// room goes beside the new length.
function extendHall(location, size) {
  for (const hall of location.rooms.filter(room => room.kind === 'hall' && roomType(room.name, 'hall') === 'hallway')) {
    const flat = hall.width >= hall.height, end = flat ? hall.x + hall.width : hall.y + hall.height, more = size.width;
    const big = flat ? { ...location, width: Math.max(location.width, end + more) } : { ...location, height: Math.max(location.height, end + more) };
    const box = (along, across, long, deep) => flat ? { x: along, y: across, width: long, height: deep } : { x: across, y: along, width: deep, height: long };
    if (big.width > BUILDING_LIMITS.dimension || big.height > BUILDING_LIMITS.dimension || !free(big, box(end, flat ? hall.y : hall.x, more, flat ? hall.height : hall.width))) continue;
    for (const side of [-1, 1]) {
      const deep = sideDepth(location, hall, side, size.height), near = flat ? hall.y : hall.x, rect = box(end, side < 0 ? near - deep : near + (flat ? hall.height : hall.width), more, deep);
      if (!free(big, rect)) continue;
      location.width = big.width; location.height = big.height; if (flat) hall.width += more; else hall.height += more;
      return { rect, hall };
    }
  }
  return null;
}
// Against a wall of another room, the one with the front door first; `walls` says which wall.
function besideRoom(location, size, rooms = null, walls = ['north', 'east', 'south', 'west'], limit = { width: BUILDING_LIMITS.dimension, height: BUILDING_LIMITS.dimension }) {
  const front = room => location.openings.some(item => item.id === 'entrance' && item.roomId === room.id) ? 0 : 1;
  const hosts = rooms ?? location.rooms.filter(room => room.kind !== 'hall' && !room.unexplored).sort((a, b) => front(a) - front(b) || b.width * b.height - a.width * a.height);
  for (const host of hosts) for (const wall of walls) {
    const flat = wall === 'north' || wall === 'south', doors = openingsAround(location, host).filter(item => item.wall === wall && item.type === 'door');
    for (const [from, to] of wallSpans(host, wall)) for (const [w, h] of [[size.width, size.height], [Math.min(size.width, 7), Math.min(size.height, 7)], [5, 5]]) {
      const [long, deep] = flat ? [w, h] : [h, w], room = Math.min(3, to - from);
      // In the middle of that wall first, then to either side.
      const spots = Array.from({ length: Math.max(1, Math.floor((to - from + long - 2 * room) * 2) + 1) }, (_, n) => from + room - long + n / 2).sort((a, b) => Math.abs(a + long / 2 - (from + to) / 2) - Math.abs(b + long / 2 - (from + to) / 2));
      for (const at of spots) {
        const rect = flat ? { x: r2(host.x + at), y: r2(wall === 'north' ? host.y - deep : host.y + host.height), width: long, height: deep } : { x: r2(wall === 'west' ? host.x - deep : host.x + host.width), y: r2(host.y + at), width: deep, height: long };
        const big = { ...location, width: Math.max(location.width, rect.x + rect.width), height: Math.max(location.height, rect.y + rect.height) };
        if (big.width > limit.width || big.height > limit.height || !free(big, rect) || doors.some(item => item.offset < at + long && item.offset + item.width > at)) continue;
        location.width = big.width; location.height = big.height;
        return { rect, hall: host };
      }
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

function addDoor(location, room, meet, note = '') {
  const along = meet.to - meet.from, width = Math.round(Math.min(note ? SECRET_DOOR : DOOR, along - .4) * 20) / 20;
  // Clear of what already stands on either side of the wall, where there is such a place.
  const first = Math.floor((meet.from + Math.min(1.5, (along - width) / 2)) * 20) / 20, level = floorOf(location, levelOf(room)).rooms;
  const pieces = location.furniture.filter(item => item.type !== 'rug' && item.type !== 'stairs').map(item => { const owner = level.find(other => other.id === item.roomId); return owner && { x: owner.x + item.x, y: owner.y + item.y, width: item.width, height: item.height }; }).filter(Boolean);
  const flat = meet.wall === 'north' || meet.wall === 'south', line = meet.wall === 'north' ? room.y : meet.wall === 'south' ? room.y + room.height : meet.wall === 'west' ? room.x : room.x + room.width;
  const clear = at => { const from = (flat ? room.x : room.y) + at; return pieces.every(item => { const [a, long, b, deep] = flat ? [item.x, item.width, item.y, item.height] : [item.y, item.height, item.x, item.width]; return a >= from + width || a + long <= from || b >= line + 1.6 || b + deep <= line - 1.6; }); };
  let offset = first;
  if (!clear(first)) for (let at = meet.from + .2; at + width <= meet.to - .2 + 1e-8; at += .25) if (clear(at)) { offset = Math.round(at * 20) / 20; break; }
  let id = `door_${room.id}`.slice(0, 74), n = 1;
  while (location.openings.some(item => item.id === id)) id = `${`door_${room.id}`.slice(0, 74)}_${++n}`;
  location.openings.push({ id, roomId: room.id, type: 'door', wall: meet.wall, width, offset, ...(note ? { note } : {}) });
}

const PLAIN_HALL = new RegExp(`^(?:${[...HALL_NAMES, 'Main hall', 'Stairs'].join('|')})(?: \\d+)?$`, 'iu');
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
  const slots = (blueprintFor(next.name, next.rooms, [level]).get(level) ?? moreRooms(level)).slice(0, Math.min(spare, PER_BAND)).map(typeSize), sort = planKind(kindName(next.name, next.rooms), level, slots.length, { name: next.name, hall: true });
  let plan = planFloor(['turn', 'branch'].includes(sort) ? sort : 'straight', slots);
  if (plan.left < 0) plan = planFloor('straight', slots);
  // Keep the stairs in place: a floor that reaches further north moves the whole plan down.
  const down = Math.max(0, -plan.top - bay.y), x = bay.x + STAIRS, y = bay.y + down, moved = next.height + down;
  const fits = next.rooms.length + 1 + plan.halls.length + plan.rooms.length <= BUILDING_LIMITS.rooms && x + plan.right <= BUILDING_LIMITS.dimension && Math.max(moved, y + plan.bottom) <= BUILDING_LIMITS.dimension;
  const { rooms, halls, right, bottom } = fits ? plan : { rooms: [], halls: [{ name: 'Hallway', x: 0, y: 0, width: 12, height: HALL }], right: 12, bottom: HALL }, top = fits ? y : bay.y;
  if (x + right > BUILDING_LIMITS.dimension) throw new TypeError(`${next.name} has no space beside its stairs for another floor.`);
  if (fits && down) for (const room of next.rooms) room.y += down;
  next.width = Math.max(next.width, x + right); next.height = Math.max(fits ? moved : next.height, top + bottom);
  const stairs = { id: freshId('stairs', next.rooms), name: 'Stairs', kind: 'hall', x: bay.x, y: top, width: STAIRS, height: HALL, ...onLevel(level) }, ways = [];
  next.rooms.push(stairs);
  for (const { name, ...hall } of halls) { const way = { id: freshId('hall', next.rooms), name, kind: 'hall', x: r2(x + hall.x), y: r2(top + hall.y), width: hall.width, height: hall.height, ...onLevel(level), unexplored: true }; ways.push(way); next.rooms.push(way); }
  for (const { door, x: left, y: up, width, height } of rooms) {
    const room = { id: freshId('room', next.rooms), name: UNEXPLORED, x: r2(x + left), y: r2(top + up), width, height, ...onLevel(level), unexplored: true };
    next.rooms.push(room);
    if (next.openings.length < BUILDING_LIMITS.openings) next.openings.push({ id: freshId('door', next.openings), roomId: room.id, ...doorTo(room, door, meetings(room, ways, door)) });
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
export function addRoomTo(location, name, level = null, from = '') {
  const label = clip(display(name)), size = roomSize(nameIn(location.name, label)), next = structuredClone(location);
  const at = Number.isInteger(level) && level ? level : assignFloors(location.name, [{ name: label }], levelsOf(next))[0];
  if (!levelsOf(next).includes(at)) startFloor(next, at);
  const way = !from && (size.type === 'hallway' || size.type === 'stairs');
  const mine = next.rooms.filter(room => levelOf(room) === at), area = room => Math.abs(room.width * room.height - size.width * size.height);
  // The story has now been on this floor, so its hallways are known too.
  const reveal = new Set(mine.filter(room => room.kind === 'hall' && room.unexplored).map(room => room.id));
  for (const room of mine) if (reveal.has(room.id)) delete room.unexplored;
  // The room behind the front door is kept for an entrance hall.
  const front = room => (size.type === 'entrance') !== next.openings.some(item => item.id === 'entrance' && item.roomId === room.id) ? 1 : 0;
  // A secret room is behind the one it is entered from, never one of those everybody could walk into.
  const host = from && !way ? mine.find(room => !room.unexplored && placeKey(room.name) === placeKey(clip(from))) : null;
  const known = host ? null : way
    ? mine.find(room => room.kind === 'hall' && PLAIN_HALL.test(room.name) && roomType(room.name, 'hall') === size.type)
    : mine.filter(room => room.unexplored && room.kind !== 'hall').sort((a, b) => front(a) - front(b) || area(a) - area(b))[0];
  if (known) {
    known.name = label; delete known.unexplored;
    fitOut(next, new Set([...reveal, ...(way ? [] : [known.id])]));
    next.revision = (location.revision || 1) + 1;
    return next;
  }
  if (next.rooms.length >= BUILDING_LIMITS.rooms) throw new TypeError(`${location.name} already has ${BUILDING_LIMITS.rooms} rooms, the most a plan can hold.`);
  const view = floorOf(next, at), spot = host && besideRoom(view, size, [host]) || besideHall(view, size) || extendHall(view, size) || besideRoom(view, size) || anywhere(view, size);
  if (!spot) throw new TypeError(`${location.name} has no room left on its plan. Make a room smaller in the editor first.`);
  next.width = view.width; next.height = view.height;
  const room = { id: freshId('room', next.rooms), name: label, ...spot.rect, ...(way && size.type === 'hallway' ? { kind: 'hall' } : {}), ...onLevel(at) };
  brickUp(next, room);
  next.rooms.push(room);
  const link = meets(next, room, [...(spot.hall ? [spot.hall] : []), ...hallsFirst(next.rooms)], 2.4);
  if (link && room.kind !== 'hall' && next.openings.length < BUILDING_LIMITS.openings) addDoor(next, room, link.meet, host && spot.hall === host ? 'Secret door' : '');
  fitOut(next, new Set([...reveal, room.id]));
  next.revision = (location.revision || 1) + 1;
  return next;
}

// The floors of a saved plan that were only a guess: the story never told of them, and nobody made
// or named a room there.
export function guessedFloors(location, building) {
  const have = floorsOn(building.name, building.rooms, building.told), elsewhere = room => building.rooms.some(item => placeKey(clip(item.name)) === placeKey(room.name) && item.level !== levelOf(room));
  return levelsOf(location).filter(level => level !== 1 && !have.includes(level) && location.rooms.filter(room => levelOf(room) === level).every(room => !room.own && (room.unexplored || room.kind === 'hall' && PLAIN_HALL.test(room.name) || elsewhere(room))));
}

// A saved plan drawn afresh as a whole building: the rooms it names, then
// `more` ({ name, level }, or names) it lacks. A plan without floors takes them
// from `more`, or from the kind of room; so does a room nobody set by hand.
export function redrawBuilding(location, more = []) {
  const flat = levelsOf(location).length < 2, extra = more.map(room => typeof room === 'string' ? { name: room } : room);
  const same = (a, b) => placeKey(clip(a.name)) === placeKey(clip(b.name));
  const used = new Set(), floorNow = (room, told) => { const now = told && !used.has(told) ? told.level : null; if (told) used.add(told); return flat ? told?.level : room.own ? levelOf(room) : now ?? levelOf(room); };
  const rooms = location.rooms.filter(room => !room.unexplored && (room.kind !== 'hall' || !PLAIN_HALL.test(room.name)))
    .map(room => { const told = extra.find(item => same(item, room) && (flat || item.level == null || item.level === levelOf(room))) ?? extra.find(item => same(item, room)); return { name: room.name, level: floorNow(room, told), ...(told?.record ? { record: told.record } : {}) }; });
  for (const room of extra) if (!rooms.some(item => same(item, room) && (item.level == null || room.level == null || item.level === room.level || !REPEATED.has(roomType(room.name))))) rooms.push({ name: room.name, level: room.level, ...(room.record ? { record: room.record } : {}) });
  if (rooms.length > SKETCH_ROOM_LIMIT) throw new TypeError(`Redrawing leaves space for hallways, so it holds up to ${SKETCH_ROOM_LIMIT} rooms. Remove a few rooms first.`);
  const next = sketchBuilding({ name: location.name, rooms }, location.id);
  return { ...next, description: location.description, revision: (location.revision || 1) + 1, edited: false };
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
