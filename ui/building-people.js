// Where each person is on the floor plan, read from the positions the World
// State gives ("sitting at the table with Halden", "in the kitchen doorway",
// "waiting in the cellar"). A position is free text, so this only acts on what
// it clearly says; anyone else stands in the middle of the room. Nothing here
// writes: the page draws what this returns.
import { BUILDING_LIMITS, WALKABLE_FURNITURE, findFreeSpot, levelOf, normalizeBuildingScene, settleOccupants } from './building-model.js';
import { openingsAround, roomType } from './building-furnish.js';
import { buildingKind } from './building-floors.js';
import { placeKey, isBuildingWord, isOutdoorWord, isRoomWord } from './building-track.js';
import { inEnglish } from './building-words.js';

export const PEOPLE_COLORS = ['#E88187', '#7FC8A9', '#E9B872', '#BB96E8', '#6FC3DF', '#F29E6D', '#D7A1C8', '#A8C97F', '#F2D16B', '#8FD3C1', '#E3A0A0'];
const clip = (text, max = 80) => text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
const plain = text => String(text ?? '').normalize('NFKC').replace(/[’‘`´]/gu, "'").replace(/[“”„‟«»"「」『』*_]/gu, '').replace(/\s+/gu, ' ').trim();
const wordsOf = text => plain(text).toLowerCase().replace(/'s\b/gu, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const nameWords = name => wordsOf(placeKey(name));

// ---- What a position says ------------------------------------------------------
// What someone looks at or is on the way to is not where they are.
const GAZE = /(?<!-)\b(?:facing|looking|gazing|glancing|peering|staring|watching|eyeing|glaring|listening|pointing|gesturing|smiling|waving|turned (?:to|toward|towards|away)|back (?:turned )?to|away from|towards?|(?:heading|headed|going|walking|moving|hurrying|on (?:his|her|their|the|your) way|about to go|ready to go) (?:back |over |out |down |up )?(?:for|to|into|toward|towards|upstairs|downstairs|outside)|(?:waiting|searching|looking) for)\b[^,;.]*?(?=\s(?:from|while|as|with)\s|\sand\s\p{L}+ing\b|[,;.]|$)/gu;
// Kept for a while: each position is read several times while a plan is drawn.
const spoken = new Map();
const says = position => {
  if (spoken.size > 200) spoken.clear();
  if (!spoken.has(position)) spoken.set(position, readPosition(position));
  return spoken.get(position);
};
// "Living room → kitchen" has gone on to the kitchen; "Kitchen - by the stove" is a room and a spot in it.
const lastLeg = text => {
  const legs = text.split(/\s*(?:-+>|=+>|[→⟶⇒➜])\s*/u).filter(Boolean);
  const places = leg => placesIn(leg.toLowerCase(), []);
  return legs.length > 1 && !places(legs.at(-1)).length && places(legs.at(-2)).some(place => place.how === 'in') ? legs.slice(-2).join(', ') : legs.at(-1) ?? '';
};
const readPosition = position => lastLeg(plain(inEnglish(plain(position)))).replace(/\s-{1,2}\s/gu, ', ').toLowerCase().replace(/\b(mr|mrs|ms|dr|st|sr|jr)\./gu, '$1')
  .replace(/\b(?:looking|gazing|staring|peering|glancing) out(?: of)?(?: (?:the|a|an|his|her|their))? window\b/gu, 'at the window')
  .replace(/\bback (?:pressed |flat |resting )?(?:to|against) (?=(?:the|a) (?:\p{L}+ )?wall)/gu, 'against ')
  .replace(GAZE, ' ').replace(/\s+/gu, ' ').trim();

// What a position can name, and the pieces of furniture it may mean.
const THINGS = [
  ['window', /\b(windows?|window ?sill|curtains?)\b/], ['door', /\b(doors?|doorways?|door ?frame|threshold|entrance(?! hall)|exit)\b/],
  ['nightstand', /\b(night ?stand|bedside table)\b/, 'bed'], ['bed', /\b(bed|bedside|mattress|cot|bunk|headboard|bedpost)\b/], ['sofa', /\b(sofa|couch|settee|divan|chaise|loveseat)\b/, 'armchair'],
  ['armchair', /\b(arm ?chairs?|recliner|throne)\b/, 'chair', 'sofa'], ['chair', /\b(chairs?|seat|stool)\b/, 'armchair', 'sofa', 'bench'],
  ['desk', /\b(desk|writing table)\b/, 'table'], ['table', /\b(tables?|altar)\b/, 'desk'], ['bookshelf', /\b(book ?shel(f|ves)|bookcases?|shel(f|ves)|bookstacks?)\b/, 'cabinet'],
  ['wardrobe', /\b(wardrobe|closet|armoire)\b/, 'cabinet'], ['cabinet', /\b(cabinets?|dresser|cupboards?|sideboard|racks?)\b/, 'wardrobe', 'counter'],
  ['stove', /\b(stove|oven|cooker|hob)\b/, 'fireplace'], ['fireplace', /\b(fire ?place|hearth|fire|mantel(piece)?)\b/, 'stove'], ['sink', /\b(sink|wash ?basin|basin)\b/, 'counter'],
  ['counter', /\b(counters?|worktop|bar|island)\b/, 'table'], ['bath', /\b(bath|bath ?tub|tub)\b/], ['bench', /\b(bench|pews?)\b/, 'chair'], ['piano', /\bpiano\b/],
  ['stairs', /\b(stairs?|staircase|(?:the|top|bottom|foot) (?:of the )?steps)\b/], ['barrel', /\bbarrels?\b/], ['crate', /\b(crates?|(?<!(?:his|her|their|your|'s) )chest|trunk)\b/], ['plant', /\bplants?\b/], ['rug', /\b(rug|carpet|mat)\b/],
];
const SEATED = /\b(sit(s|ting)?|sat|seated|lying|lies|lay(ing)?|sleep(s|ing)?|asleep|rest(s|ing)?|reclin\w*|lounging|perched|curled|tucked|propped|slumped|sprawled|soaking|bathing|straddling)\b|\bin (the |his |her |their |a |your )?([a-z]+ )?(bed|armchair|chair|bath|bathtub|seat)\b/;
const UPRIGHT = /\b(stand(s|ing)?|stood|leaning|leans|kneel(s|ing)?|crouch\w*|waiting|hovering|pacing|serving|pouring|setting|clearing|walking|circling)\b/;
const SEATS = new Set(['bed', 'sofa', 'armchair', 'chair', 'bench', 'bath']);
const ON_IT = /\b(on|onto|in|into|inside|within|under|underneath|beneath|atop|across)(?: top of| the (?:edge|side|arm|end|corner|middle) of| one end of)? (?:(?:the|a|an|his|her|their|your|its|one of the)\s)?(?:[\p{L}-]+\s){0,2}$/u;
const TOUCHED = /\b(?:hands?|elbows?|feet|foot|palms?|fingers?|arms?|heads?|chin|legs?|weight|leaning|leans|leant|knuckles|paws?|tray|book|glass|cup)\s(?:\p{L}+\s){0,2}$/u;
const CROSS = /\b(?:across from|opposite(?: (?:to|from))?|on the (?:other|opposite|far) side (?:of|from)|across the \p{L}+ from)\b/u;

// ---- Rooms in a position -------------------------------------------------------
const GENERIC = new Set(['room', 'rooms', 'chamber', 'chambers', 'place', 'quarters', 'suite', 'building', 'area']);
const NOT_A_PLACE = new Set(['bedside', 'dining', 'throne', 'rooms', 'alcove', 'nook', 'solar']); // on their own
const ELSE = /^(?:next|adjacent|adjoining|other|another|neighbou?ring|separate|different|nearby|back|side|spare)$/u;
const DOORS = /^(?:doors?|doorways?|doorframe|threshold|entrance|entry|entryway|archway|exit)$/u;
const FURNISHED = /^(?:tables?|counters?|floor|island|sink|stove|oven|fire|fireplace|hearth|windows?|wall|corner|chairs?|sofa|couch|bench|benches|bed|desk|shelf|shelves|steps|rug|cupboards?|bookshelf|bookshelves|armchair)$/u;
const BELONGS = /^(?:staff|uniform|maids?|servants?|clothes|dress|attire|outfit|gown|robes?|party|knife|apron|boots|hands?|guards?|boy|girl|cook|master|keeper)$/u;
const DET = /^(?:the|a|an|his|her|their|your|my|our|its|this|that)$/u, OWN = /^(?:his|her|their|your|my|our)$/u;
const INSIDE = /\b(?:in|inside|within|into|around|throughout|cleaning|searching|exploring|guarding|sweeping|tidying|patrolling|pacing|roaming|wandering|entering|entered)$/u;
const ON_PLACE = /^(?:balcony|terrace|veranda|porch|stairs|staircase|stairwell|landing|street|streets|road|roof|rooftop|grounds|lawn|field|fields|beach|bridge|dock|docks|path|trail|pier|shore|hill|cliff|battlements|highway|square|plaza|gallery|loft)$/u;
const WENT = /\b(?:gone|went|goes|moved|retreated|retired|withdrew|withdrawn|returned|escaped|fled|slipped|ran|hurried|sent|taken|carried|brought|disappeared|vanished|off)(?: back| over| off| out| away| down| up)? (?:to|into)$/u;
const WENT_FROM = /\b(?:gone|went|goes|moved|moves|walked|crossed|came|come|returned|retreated|slipped|ran|hurried|followed)\b[^,;:.()]{0,24} from [^,;:.()]{1,40} (?:to|into)$/u;
const PART = /\b(?:middle|cent(?:er|re)|corner|back|front|end|side|floor|edge|heart|depths|rear|half|part|top|bottom|foot)$/u;
const RIDES = /^(?:carriage|coach|wagon|cart|car|van|truck|boat|ship|train|taxi|cab|bus)$/u;
const OPEN_AIR = /^(?:outside|outdoors)$/u;
const TOWN_HALL = /^(?:town|city|guild|village) hall$/u;
// "In the stuffy room" is this one; "in the trophy room" is not.
const ROOM_FOR = /^(?:trophy|games?|control|engine|interrogation|briefing|map|mirror|boiler|locker|server|staff|teachers?|waiting|changing|dressing|fitting|treatment|examination|operating|tea|spare|private|vip|hotel|class)$/u;
const HALL_OF = /^(?:great|grand|mess|dining|banquet|feast|throne|audience|dance|lecture|prayer|training|assembly|entrance|front|main|meeting)$/u;
const HOME = /^(?:house|home|building|compound|headquarters|hq|residence|hall|office)$/u;
// Two names of one room: every word of one in the other ("the library", "Forbidden
// Library"), or the same kind of room when only one of them says which.
const KIND_WORDS = new Set('room rooms bedroom bed bedchamber chamber chambers sleeping kitchen dining banquet library reading living sitting drawing parlor parlour lounge salon bathroom bath washroom restroom toilet lavatory powder hall hallway corridor passage passageway entrance entry entryway foyer lobby vestibule common taproom tap bar tavern pub saloon throne chapel infirmary sickroom sick nursery stairs staircase stairwell study office'.split(' '));
const LOOSE_KIND = new Set(['hallway', 'bath', 'kitchen', 'dining', 'library', 'throne', 'tavern', 'entrance', 'stairs', 'living', 'bedroom', 'chapel', 'infirmary', 'nursery', 'study']);
const typeOf = (name, kind = '') => /\bhall$/u.test(name) && /^(?:the )?hall$/u.test(name) ? 'hallway' : roomType(name, kind);
function sameRoom(said, room) {
  const a = said.filter(word => !DET.test(word)), b = nameWords(room.name);
  if (!a.length || !b.length) return false;
  const covers = (list, other) => list.every(word => other.includes(word));
  // The kitchen garden is not the kitchen.
  if (a.length > 1 && isOutdoorWord(a.at(-1)) && !isRoomWord(a.at(-1)) && !b.includes(a.at(-1))) return false;
  if (covers(a, b) || covers(b, a) && !(b.length === 1 && GENERIC.has(b[0]))) return true;
  const type = typeOf(a.join(' ')), theirs = typeOf(b.join(' '), room.kind);
  if (type !== theirs || !LOOSE_KIND.has(type)) return false;
  return a.every(word => KIND_WORDS.has(word)) || b.every(word => KIND_WORDS.has(word) || /^\d+$/u.test(word));
}
// Every place a position names: { how, words, own, next }. how: in (they are there), door (at its
// door), outside (just outside it), none (only named).
function placesIn(text, rooms) {
  const list = text.replace(/'s\b/gu, '').match(/[\p{L}\p{N}]+|[,;:.()–—-]/gu) || [], found = [];
  const isPlace = word => (isRoomWord(word) || isOutdoorWord(word) || isBuildingWord(word) || RIDES.test(word)) && !NOT_A_PLACE.has(word) && !OPEN_AIR.test(word);
  const names = rooms.filter(room => !room.unexplored).map(room => nameWords(room.name)).filter(name => name.length && !name.every(word => GENERIC.has(word) || DOORS.test(word)));
  for (let i = 0; i < list.length; i++) {
    const named = names.filter(name => name.every((word, n) => list[i + n] === word)).sort((a, b) => b.length - a.length)[0];
    let end = named ? i + named.length : i;
    // "Dining room", "garden shed": the last word of the run says what it is.
    if (!named) { if (!isPlace(list[i]) && !(NOT_A_PLACE.has(list[i]) && isPlace(list[i + 1] ?? ''))) continue; end = i + 1; }
    while (end < list.length && isPlace(list[end]) && !DOORS.test(list[end])) end++;
    let start = i;
    while (start > 0 && i - start < 3 && /^\p{L}+$/u.test(list[start - 1]) && !DET.test(list[start - 1]) && !/^(?:in|inside|within|into|at|on|onto|to|from|of|by|near|beside|behind|outside|under|with|and|or|toward|towards|between|through|past|around|before|against|over|just|is|upstairs|downstairs)$/u.test(list[start - 1]) && !INSIDE.test(list[start - 1])) start--;
    const det = start > 0 && DET.test(list[start - 1]) ? list[start - 1] : '', from = det ? start - 1 : start;
    let lead = list.slice(Math.max(0, from - 5), from).join(' ').replace(/^.*[,;:.()–—-]\s*/u, ''), words = list.slice(start, end), next = list[end] ?? '';
    // No small word before it: only a position that opens with the place ("Kitchen, by the stove").
    const alone = !lead && (from === 0 || /[,;:.()–—-]/u.test(list[from - 1])) && !list.slice(start, i).some(word => /(?:ing|ed)$/u.test(word) && !KIND_WORDS.has(word));
    if (!lead && !alone || /^(?:entrance|entry)$/u.test(words.join(' ')) && !named) { i = end - 1; continue; }
    const head = list[end - 1], of = / of$/u.test(' ' + lead) ? (' ' + lead).replace(/ of$/u, '').trim() : null;
    let how = 'none';
    if (/\b(?:not (?:\p{L}+ )?(?:in|inside)|half (?:in|inside|into|out in))$/u.test(lead)) how = 'none';
    // "The capital's finest dress", "a bath of moonlight": no place at all.
    else if (!isPlace(next) && !FURNISHED.test(next) && !DOORS.test(next) && next && text.includes(`${head}'s ${next}`) || next === 'of' && /^(?:bath|path|field|sea|ocean|forest|hill|mountain|cave|river|lake|desert)$/u.test(head) || head === 'path' && OWN.test(det) || next === '-' && /^\p{L}/u.test(list[end + 1] ?? '')) how = 'none';
    else if (DOORS.test(next) && /\boutside(?: of)?$/u.test(lead)) how = 'outside';
    else if (DOORS.test(next) || DOORS.test(head) && words.length > 1 && !named) how = 'door';
    else if (/\b(?:doors?|doorways?|threshold|entrance|archway|opening|way)(?: that)? (?:leading |leads |opening |out |in )*(?:to|of|into|between)$/u.test(lead)) how = 'door';
    else if (/\boutside(?: of)?$/u.test(lead)) how = 'outside';
    else if (BELONGS.test(next)) how = 'none';
    else if (FURNISHED.test(next) && /\b(?:in|on|at|by|near|beside|against|behind|under|along|before|of|across|around)$/u.test(lead) && !/ from$/u.test(lead)) how = 'in';
    else if (of !== null) how = PART.test(of) || INSIDE.test(of) || FURNISHED.test(of.split(' ').at(-1)) ? 'in' : 'none';
    else if (alone || INSIDE.test(lead) || WENT.test(lead) || / from .* to$/u.test(` ${lead}`) && WENT_FROM.test(list.slice(0, from).join(' '))) how = /\b(?:door|leading|leads|opening|leaning|calling|shouting)\b/u.test(lead) ? 'none' : 'in';
    else if (/\b(?:down|along|up)$/u.test(lead) && /^(?:hall|hallway|corridor|passage|passageway)$/u.test(head)) how = 'in';
    else if (/\bon$/u.test(lead)) how = ON_PLACE.test(head) ? 'in' : 'none';
    else if (/\bat$/u.test(lead)) how = isOutdoorWord(head) || TOWN_HALL.test(words.join(' ')) || isBuildingWord(head) && !isRoomWord(head) ? 'in' : 'none';
    found.push({ how, words, head, own: OWN.test(det) ? det : '', owner: words.length > 1 && !named && text.includes(`${words.at(-2)}'s ${head}`) ? words.at(-2) : '', next, late: list.slice(0, i).some(word => /^[,;]$/u.test(word)) });
    i = end - 1;
  }
  return found;
}

const isHall = room => typeOf(placeKey(room.name), room.kind) === 'hallway';
// A room's doors: { wall, offset, width, to }, where `to` is the room behind it, or null for the open air.
function doorsOf(location, room) {
  return openingsAround(location, room).filter(item => item.type === 'door').map(item => {
    const along = item.offset + item.width / 2, out = .3;
    const at = item.wall === 'north' ? { x: along, y: -out } : item.wall === 'south' ? { x: along, y: room.height + out } : item.wall === 'west' ? { x: -out, y: along } : { x: room.width + out, y: along };
    const x = room.x + at.x, y = room.y + at.y;
    return { ...item, to: location.rooms.find(other => other !== room && levelOf(other) === levelOf(room) && x > other.x && x < other.x + other.width && y > other.y && y < other.y + other.height) || null };
  });
}
// The hallway outside a room, once the story has seen one.
function hallBy(location, room, level = levelOf(room)) {
  const halls = location.rooms.filter(item => item !== room && !item.unexplored && isHall(item) && levelOf(item) === level), beside = level === levelOf(room) ? doorsOf(location, room).map(door => door.to) : [];
  return halls.find(hall => beside.includes(hall)) || halls[0] || null;
}
// Where a position puts someone: null in the current room, { room, doorOf } in another room of
// the plan (at the door of `doorOf`, when it says so), or { room: null, note } off the plan.
// Someone at your side is where you are, whatever else is said.
const WITH_YOU = /\b(?:beside|next to|alongside|holding|hugging|embracing|close to|against|behind|in front of|in the arms of)\s*(?:the |lady |lord |sir )*$/u, OF_YOURS = /^(?:your|[^\s,.]+(?: [^\s,.]+)?'s) (?:\p{L}+ )?(?:arms?|embrace|lap|side|left|right|shoulders?|feet|back|chest|knees?|hand)\b/u;
export function whereabouts(location, room, position, person = '') {
  const text = says(position);
  if (!text) return null;
  const seen = location.rooms.filter(item => item !== room && !item.unexplored), here = levelOf(room);
  const later = location.rooms.some(item => item.unexplored) ? 'not explored yet' : 'not on the plan';
  const up = /(?<!(?:leading|leads|heading|headed|going|coming|came|back) )\bupstairs\b/u.test(text), down = /(?<!(?:leading|leads|heading|headed|going|coming|came|back) )\bdownstairs\b/u.test(text);
  // "Upstairs" said in a story that is upstairs itself is this floor.
  const other = up && here <= 1 ? level => level > here : down && here > 1 ? level => level < here : null;
  const near = list => [...list].sort((a, b) => Math.abs(levelOf(a) - here) - Math.abs(levelOf(b) - here));
  const pieces = new Set(location.furniture.filter(item => item.roomId === room.id).map(item => item.type));
  // "Left the room" has gone; where to may follow.
  const gone = /\b(?:left|exited|stepped out of|no longer in|not in|out of) the (?:room|chamber|building|house|scene)\b|\bstepped out(?! of)\b|^(?:currently |now )?(?:gone(?= (?:for|out|home)\b|$|[,;.(])|(?:absent|away|elsewhere|missing|off-? ?(?:screen|scene|stage)|not (?:present|here|there|in scene)|no longer (?:present|here|there))(?=$|[,;.(]| (?:in|at|from|on)\b))/u.test(text);
  // On a journey, or nobody knows: not in this room, wherever they were seen last.
  if (/^(?:currently |now |still )?(?:en route|travell?ing|sailing|riding|driving)(?: back| home)? (?:to|for|toward|towards) |^unknown[^\p{L}]+\p{L}|\blast (?:seen|known)\b/u.test(text)) return { room: null, note: '' };
  const clause = text.search(/[,;]/u) < 0 ? text : text.slice(0, text.search(/[,;]/u));
  for (const place of placesIn(text, location.rooms)) {
    const { how, words, head, own, owner } = place, said = words.join(' ');
    if (how === 'none') continue;
    // "In the open doorway, close to the hallway" is still at this room's door.
    if (place.late && /\b(?:doorway|door|threshold)\b/u.test(clause)) return null;
    // "Outside the kitchen", "outside the door": in the hallway there.
    if (how === 'outside') {
      if (isBuildingWord(head) && !isRoomWord(head) || isOutdoorWord(head)) return { room: null, note: '' };
      const target = sameRoom(words, room) || GENERIC.has(said) ? room : seen.find(item => sameRoom(words, item)) || null, hall = isHall(room) && target !== room ? room : hallBy(location, room);
      return hall === room ? null : hall ? { room: hall, doorOf: target || room } : { room: null, note: '' };
    }
    if (how === 'door') { if (!other) return null; continue; }
    // A closet, a bath or a bar the current room has is a piece in it.
    const piece = { wardrobe: 'wardrobe', closet: 'wardrobe', bath: 'bath', bar: 'counter', stairs: 'stairs', staircase: 'stairs' }[said];
    if (piece && pieces.has(piece) && !other || piece === 'wardrobe' && !seen.some(item => sameRoom(words, item))) return null;
    const generic = GENERIC.has(head) && words.slice(0, -1).every(word => GENERIC.has(word) || ELSE.test(word) || own && word === 'own' || !ROOM_FOR.test(word) && !KIND_WORDS.has(word) && roomType(said) === 'room' && !seen.some(item => sameRoom(words, item)));
    if (generic && !own && !owner) { if (words.some(word => ELSE.test(word)) && !sameRoom(words, room)) return { room: null, note: '' }; if (!other) return null; continue; }
    // "In her room": the room that carries her name, else a bedroom that is not on the plan yet.
    if (owner && (generic || /^(?:bedroom|study|office)$/u.test(head)) || own && (generic || /^(?:own )?(?:bedroom|study|office)$/u.test(said) || /^own /u.test(said))) {
      const whose = owner || (own === 'your' || own === 'my' ? '' : nameWords(person)[0] || ''), named = whose && [room, ...seen].find(item => nameWords(item.name).includes(whose));
      if (named) return named === room ? null : { room: named };
      const type = typeOf((owner ? head : said).replace(/^own /u, '').replace(/^(?:room|rooms|chambers?|quarters|suite)$/u, 'bedroom'));
      if (roomType(room.name, room.kind) === type || !/^own/u.test(said) && roomType(room.name, room.kind) === 'room') return null;
      return { room: null, note: later };
    }
    const isBuilding = isBuildingWord(head) && !isRoomWord(head) || TOWN_HALL.test(said);
    const match = near(seen.filter(item => !isBuilding || nameWords(item.name).at(-1) === head).filter(item => sameRoom(words, item) && (!other || other(levelOf(item)))));
    const exact = item => nameWords(item.name).join(' ') === words.filter(word => !DET.test(word)).join(' ');
    if (!other && !isBuilding && sameRoom(words, room) && !(match[0] && exact(match[0]) && !exact(room))) return null;
    // "In the hall" of a great hall or an entrance hall is here.
    if (!other && said === 'hall' && ['great', 'ballroom', 'entrance', 'throne', 'dining', 'hallway'].includes(roomType(room.name, room.kind))) return null;
    if (!isBuilding && /^(?:hall|hallway|corridor|passage|passageway)$/u.test(head) && !(head === 'hall' && words.some(word => HALL_OF.test(word)))) {
      const door = match.find(exact) || (other ? location.rooms.filter(item => !item.unexplored && isHall(item) && other(levelOf(item)))[0] : hallBy(location, room)) || match[0];
      return door ? { room: door } : { room: null, note: later };
    }
    if (match.length) return { room: match.find(exact) || match[0] };
    if (isBuilding) {
      // The building itself, or another one of an unknown kind, says nothing new.
      const kind = buildingKind(said);
      if (HOME.test(head) && !TOWN_HALL.test(said) || kind < 0 || buildingKind(location.name) < 0 || kind === buildingKind(location.name) || nameWords(location.name).includes(head)) continue;
      return { room: null, note: '' };
    }
    if (isOutdoorWord(head) && !isRoomWord(head) || RIDES.test(head)) {
      // "The finest cook in the city", after they are already placed, is only talk.
      if (!clause.includes(head) && THINGS.some(([, test]) => test.test(clause))) continue;
      return { room: null, note: '' };
    }
    return { room: null, note: ON_PLACE.test(head) && !/stair|landing|gallery|loft/u.test(head) ? '' : later };
  }
  if (other || gone) return { room: null, note: '' };
  if (/(?:^|[,;] ?|\b(?:just|is|waiting|standing|left|out|gone|stepped|went|sitting|right) )outside(?=$|[,;.]| (?:in|on|at|by|near|with|for|the (?:building|window|gates?|walls?)|smoking|waiting))|\boutdoors\b/u.test(text)) return { room: null, note: '' };
  // "Outside the door", "just outside your room": in the hallway, at that door.
  if (/\boutside (?:(?:the|his|her|their|your|this) )?(?:closed |open )?(?:door|doorway)\b/u.test(text) && !isHall(room)) { const hall = hallBy(location, room); return hall ? { room: hall, doorOf: room } : { room: null, note: '' }; }
  return null;
}
// The explored room, other than theirs, that a position puts someone in; null for anyone else.
export const otherRoom = (location, room, position) => whereabouts(location, room, position)?.room || null;

// ---- People in a position ------------------------------------------------------
const TITLES = new Set('the a an of lady lord sir king queen prince princess miss mister mr mrs ms dr master captain old young'.split(' '));
const JOINED = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u;
// The people a position names, in the order it names them, each with the words before.
function peopleIn(position, all, self) {
  const text = plain(position), words = [...text.matchAll(/[\p{L}\p{N}]+/gu)].map(match => ({ word: match[0], at: match.index })), found = [];
  const owners = word => all.filter(person => nameWords(person.called).includes(word)).length;
  for (const person of all) {
    if (person === self || !person.called) continue;
    const name = nameWords(person.called);
    if (!name.length) continue;
    const fits = (said, own) => { const low = said.toLowerCase(); return low === own || /[\u0400-\u04ff]/u.test(own) && own.length > 2 && low.length <= own.length + 3 && low.startsWith(own); };
    const capital = word => !/\p{Ll}/u.test(word.slice(0, 1));
    let hit = null;
    if (JOINED.test(person.called)) { const at = text.indexOf(plain(person.called)); if (at >= 0) hit = { at, length: name.length + 1 }; }
    for (let i = 0; i < words.length && !hit; i++) {
      const whole = name.every((own, n) => words[i + n] && fits(words[i + n].word, own));
      if (whole && (name.length > 1 || capital(words[i].word) || /\bthe$/iu.test(text.slice(0, words[i].at).trim()))) hit = { at: words[i].at, length: name.length + 1 };
      else if (capital(words[i].word)) { const own = name.find(item => item.length > 1 && !TITLES.has(item) && !/^\d+$/u.test(item) && fits(words[i].word, item) && owners(item) === 1); if (own) hit = { at: words[i].at, length: 1 }; }
    }
    if (hit) found.push({ person, ...hit });
  }
  const user = all.find(person => person.kind === 'user');
  if (user && user !== self && !found.some(item => item.person === user)) { const at = text.search(/\b(?:you|your|yours)\b|\{\{user\}\}/iu); if (at >= 0) found.push({ person: user, at, length: 1 }); }
  // "Beside Tomas Hale" is Tomas Hale, not Tomas.
  return found.filter(item => !found.some(other => other !== item && other.at === item.at && other.length > item.length)).sort((a, b) => a.at - b.at)
    .map(item => ({ ...item, before: inEnglish(text.slice(0, item.at)).toLowerCase(), after: text.slice(item.at).toLowerCase() }));
}
const TOGETHER = /\b(?:beside|besides|next to|with|alongside|by|near|close to|behind|against|holding|hugging|in|on|at)\s*(?:the |lady |lord |sir )*$/u;

// ---- Spots -----------------------------------------------------------------------
const middle = item => ({ x: item.x + item.width / 2, y: item.y + item.height / 2 });
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const FRONT = { 0: { x: 0, y: 1 }, 90: { x: -1, y: 0 }, 180: { x: 0, y: -1 }, 270: { x: 1, y: 0 } };
const frontOf = piece => FRONT[((Math.round((piece.rotation || 0) / 90) * 90) % 360 + 360) % 360];
const beyond = (piece, way, by) => ({ x: middle(piece).x + way.x * (piece.width / 2 + by), y: middle(piece).y + way.y * (piece.height / 2 + by) });
// The places to sit or lie on a piece: two on a wide one, side by side.
function seatsOn(piece) {
  const wide = piece.type === 'bed' ? (frontOf(piece).x ? 'height' : 'width') : piece.width >= piece.height ? 'width' : 'height', center = middle(piece);
  if (piece[wide] < 3.8 || piece.type === 'bath') return [center];
  const off = Math.max(.95, piece[wide] / 4);
  return [-off, off].map(by => wide === 'width' ? { x: center.x + by, y: center.y } : { x: center.x, y: center.y + by });
}
const doorSpot = (room, item) => {
  const along = item.offset + item.width / 2;
  return item.wall === 'north' ? { x: along, y: 2.4 } : item.wall === 'south' ? { x: along, y: room.height - 1.2 } : item.wall === 'west' ? { x: 1.2, y: along } : { x: room.width - 1.2, y: along };
};
// Where a position puts someone in a room: { spots, on, rug }, the best spot first, with
// `on` when they are on a piece itself; null when it does not say, or the plan has no
// such thing. partner: where the person they are beside is. taken: whether a spot is.
export function namedSpot(location, room, position, { taken = () => false, partner = null, used = () => false, doorOf = null, hallFrom = null } = {}) {
  const text = says(position);
  if (doorOf) { const door = doorsOf(location, room).find(item => item.to === doorOf); if (door) return { spots: [doorSpot(room, door)], on: false }; }
  if (!text) return null;
  const pieces = location.furniture.filter(item => item.roomId === room.id), center = { x: room.width / 2, y: room.height / 2 };
  // "The throne room" and "the dining room" are no throne and no table.
  const bare = text.replace(/\b(?:throne|dining|bed|bath|bar|fire|stair|sitting|living) (?:room|hall|chamber)s?\b/gu, match => ' '.repeat(match.length));
  const found = THINGS.map(([type, test, ...others]) => { const match = test.exec(bare); return match && { at: match.index, length: match[0].length, word: match[0], types: [type, ...others] }; }).filter(Boolean).sort((a, b) => a.at - b.at || b.length - a.length);
  const nextTo = found.filter((item, index) => !index || item.at >= found[0].at + found[0].length);
  const named = (item, near) => {
    for (const type of item.types) {
      const list = pieces.filter(piece => piece.type === type);
      if (list.length) return list.sort((a, b) => Number(plain(b.name).toLowerCase().includes(item.word)) - Number(plain(a.name).toLowerCase().includes(item.word)) || (near ? gap(middle(a), near) - gap(middle(b), near) : 0));
    }
    return [];
  };
  const places = placesIn(text, location.rooms);
  const openings = (item, near) => {
    let list = openingsAround(location, room).filter(opening => opening.type === item.types[0]);
    if (item.types[0] === 'door') {
      const doors = doorsOf(location, room), said = places.find(place => place.how === 'door' && !sameRoom(place.words, room));
      const target = said && location.rooms.find(other => other !== room && !other.unexplored && sameRoom(said.words, other));
      const inner = doors.filter(door => door.to), outer = doors.filter(door => !door.to), front = !said && /\b(?:front|main|outer) doors?\b|\bentrance\b|\bexit\b/u.test(text);
      list = target && doors.some(door => door.to === target) ? doors.filter(door => door.to === target) : front && outer.length ? outer : inner.length ? inner : outer;
    }
    return list.map(opening => doorSpot(room, opening)).sort((a, b) => near ? gap(a, near) - gap(b, near) : 0);
  };
  const across = CROSS.test(text), mirror = spot => ({ x: room.width - spot.x, y: room.height - spot.y });
  const lead = item => bare.slice(0, item.at).replace(/^.*[,;.]/u, '');
  for (const [index, item] of nextTo.entries()) {
    const before = lead(item), type = item.types[0];
    if (type === 'window' || type === 'door') {
      const spots = openings(item, partner);
      if (!spots.length) continue;
      if (CROSS.test(before.slice(-28))) return { spots: [mirror(spots[0])], on: false };
      const second = /\bbetween\b/u.test(before) && nextTo[index + 1];
      const other = second && (named(second)[0] && middle(named(second)[0]) || openings(second)[0]);
      if (other) return { spots: [{ x: (spots[0].x + other.x) / 2, y: (spots[0].y + other.y) / 2 }], on: false };
      return { spots: [...spots.filter(spot => !taken(spot)), spots[0]].slice(0, 1), on: false };
    }
    const after = nextTo[index + 1], beside = after && (named(after)[0] ? middle(named(after)[0]) : openings(after)[0]);
    const list = named(item, partner || (/\b(?:by|near|beside|next to|closest to|at)\b/u.test(bare.slice(item.at + item.length)) ? beside : null));
    if (!list.length) continue;
    const piece = list[0], way = frontOf(piece), kind = piece.type;
    if (/\bbetween\b/u.test(before) && beside) return { spots: [{ x: (middle(piece).x + beside.x) / 2, y: (middle(piece).y + beside.y) / 2 }], on: false };
    if (/\bbehind (?:the |a |his |her |their |your )?(?:\p{L}+ ){0,3}$/u.test(before)) return { spots: [kind === 'desk' && pieces.some(other => SEATS.has(other.type)) || kind === 'table' ? beyond(piece, { x: -way.x, y: -way.y }, 1) : beyond(piece, { x: -way.x, y: -way.y }, .9)], on: false };
    if (/\b(?:in front of|before|at the (?:foot|end) of) (?:the |a |his |her |their |your )?(?:\p{L}+ )?$/u.test(before) && !(kind === 'table' && /\bend of\b/u.test(before))) return { spots: [beyond(piece, way, 1)], on: false };
    const flank = /\b(left|right)(?:-?hand)?(?: side)? of (?:the |a |his |her |their |your )?(?:\p{L}+ )?$/u.exec(before)?.[1];
    if (flank) return { spots: [{ x: middle(piece).x + (flank === 'left' ? -1 : 1) * (piece.width / 2 + 1), y: middle(piece).y }], on: false };
    const table = kind === 'table' || kind === 'desk', facing = across && partner;
    if (!table && CROSS.test(before.slice(-28))) return { spots: [mirror(middle(piece))], on: false };
    const onIt = ON_IT.test(before) && !TOUCHED.test(before.replace(/\b(?:on|onto|in|into|inside|within|under|underneath|beneath|atop|across)(?: top of| the \p{L}+ of| one end of)?(?: (?:the|a|an|his|her|their|your|its|one of the))?(?: [\p{L}-]+){0,2} ?$/u, ''));
    // Seated at a table or desk: on one of the chairs drawn up to it.
    if (table && !onIt && (SEATED.test(text) || !UPRIGHT.test(text) && /\bat (?:the |a |an |his |her |their |your |another )?(?:\p{L}+ ){0,2}$|\bat the (?:head|end|far end|foot|other end) of (?:the |a )?(?:\p{L}+ )?$/u.test(before))) {
      const seatsAt = one => pieces.filter(other => SEATS.has(other.type) && other.type !== 'bed' && other.x < one.x + one.width + .8 && other.x + other.width > one.x - .8 && other.y < one.y + one.height + .8 && other.y + other.height > one.y - .8);
      const tables = list.filter(one => one.type === kind), withSeats = tables.filter(one => seatsAt(one).length);
      const busy = one => seatsAt(one).filter(seat => used(middle(seat))).length;
      // "The table" is the one the others sit at; "a table" is one of their own.
      const own = /\b(?:a|another|own|corner)\b[^,;]*$/u.test(before.slice(-14)), pick = partner ? withSeats[0] : [...withSeats].sort((a, b) => own ? busy(a) - busy(b) : busy(b) - busy(a))[0];
      if (pick) {
        const mid = middle(pick), long = pick.width >= pick.height, head = /\b(?:head|end|foot) of\b/u.test(before);
        const ends = seat => long ? seat.x < pick.x || seat.x > pick.x + pick.width : seat.y < pick.y || seat.y > pick.y + pick.height;
        const target = facing ? (partner.x > pick.x && partner.x < pick.x + pick.width ? { x: partner.x, y: 2 * mid.y - partner.y } : { x: 2 * mid.x - partner.x, y: partner.y }) : partner;
        const chairs = seatsAt(pick).map(middle).filter(seat => !taken(seat)).sort((a, b) => head ? Number(ends(b)) - Number(ends(a)) : target ? gap(a, target) - gap(b, target) : 0);
        if (chairs.length) return { spots: chairs, on: true };
        return { spots: [target || mid], on: false };
      }
    }
    // On, in or under it: the piece itself. Two people share a wide one.
    const atSide = /\bbedside\b/u.test(item.word) || /\b(?:beside|by|near|next to|against|at)(?: the edge of| the side of)? (?:the |a |an |his |her |their |your )?(?:\p{L}+ )?$/u.test(before);
    if (!atSide && (onIt || SEATS.has(kind) && SEATED.test(text)) && !['bookshelf', 'fireplace', 'stove', 'plant', 'rug', 'sink'].includes(kind)) {
      const seats = list.filter(one => one.type === kind && (SEATS.has(kind) || one === piece && kind === type)).flatMap(seatsOn), open = seats.filter(seat => !taken(seat));
      if (open.length) return { spots: partner ? open.sort((a, b) => gap(a, partner) - gap(b, partner)) : open, on: true };
    }
    if (kind === 'rug') {
      const points = [];
      for (let x = piece.x + .8; x <= piece.x + piece.width - .8 + 1e-6; x += .5) for (let y = piece.y + .8; y <= piece.y + piece.height - .8 + 1e-6; y += .5) points.push({ x, y });
      const to = partner || middle(piece), dry = points.filter(point => !taken(point) && pieces.every(other => WALKABLE_FURNITURE.has(other.type) || point.x < other.x - .3 || point.x > other.x + other.width + .3 || point.y < other.y - .3 || point.y > other.y + other.height + .3));
      if (dry.length) return { spots: dry.sort((a, b) => gap(a, to) - gap(b, to)).slice(0, 1), on: true };
    }
    // At a bar or a counter: on the guests' side of it.
    return { spots: [kind === 'counter' ? beyond(piece, way, 1) : middle(piece)], on: false };
  }
  // "Down the hall", "at the end of the corridor": away from the door you would come through.
  if (/\b(?:end of|down) (?:the |a )?(?:\p{L}+ )?(?:hall|hallway|corridor|passage(?:way)?)\b/u.test(text) && isHall(room) && !/\bhalfway\b/u.test(text)) {
    const wide = room.width >= room.height, ends = wide ? [{ x: 1.5, y: center.y }, { x: room.width - 1.5, y: center.y }] : [{ x: center.x, y: 1.5 }, { x: center.x, y: room.height - 1.5 }], from = hallFrom || center;
    return { spots: ends.sort((a, b) => gap(b, from) - gap(a, from)), on: false };
  }
  // Corners and walls.
  const main = doorsOf(location, room).map(door => doorSpot(room, door))[0] || { x: center.x, y: room.height }, far = /\b(?:far|opposite|back|other|farthest|furthest)\b/u.test(text);
  if (/\bcorners?\b/u.test(text)) {
    const corners = [1.1, room.width - 1.1].flatMap(x => [2.4, room.height - 1.1].map(y => ({ x, y })));
    return { spots: corners.sort((a, b) => gap(b, main) - gap(a, main)), on: false, any: !far };
  }
  if (/\bwalls?\b/u.test(text) && !/\bwall of\b/u.test(text)) {
    const said = /\b(north|south|east|west|left|right)(?:ern)?(?:-?hand)? wall\b/u.exec(text)?.[1], side = { left: 'west', right: 'east' }[said] || said;
    const edges = { north: () => walk('x', room.width, 2.4), south: () => walk('x', room.width, room.height - 1.1), west: () => walk('y', room.height, 1.1), east: () => walk('y', room.height, room.width - 1.1) };
    const walk = (axis, length, fixed) => Array.from({ length: Math.max(1, Math.floor(length - 2)) }, (_, n) => axis === 'x' ? { x: 1.5 + n, y: fixed } : { x: fixed, y: 1.5 + n });
    const clear = point => !taken(point) && pieces.every(other => WALKABLE_FURNITURE.has(other.type) || point.x < other.x - .55 || point.x > other.x + other.width + .55 || point.y < other.y - .55 || point.y > other.y + other.height + .55)
      && openingsAround(location, room).every(opening => opening.type !== 'door' || gap(doorSpot(room, opening), point) > 1.2);
    const all = (side ? [side] : Object.keys(edges)).flatMap(key => edges[key]()).filter(clear), bareWall = all.filter(point => openingsAround(location, room).every(opening => gap(doorSpot(room, opening), point) > 1.2)), points = bareWall.length ? bareWall : all, to = far ? mirror(main) : partner || center;
    if (points.length) return { spots: points.sort((a, b) => gap(a, to) - gap(b, to)).slice(0, 1), on: false };
  }
  return /\b(?:cent(?:er|re)|middle)\b/u.test(text) && !/\bmiddle of (?:a|an|his|her|their)\b/u.test(text) ? { spots: [center], on: false } : null;
}
// Someone's place beside another person, from the words around that person's name.
function besideSpot(room, names, spotOf, free) {
  const [first, second] = names, at = spotOf(first.person), before = first.before.replace(/^.*[,;.]/u, ''), after = first.after;
  if (/\bbetween\b/u.test(before) && second && spotOf(second.person)) { const other = spotOf(second.person); return { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 }; }
  if (/\bacross the (?:room|hall|chamber) from\b/u.test(before)) return { x: room.width - at.x, y: room.height - at.y };
  // Across from them: toward the larger part of the room.
  if (CROSS.test(before)) { const dx = room.width / 2 - at.x, dy = room.height / 2 - at.y, far = Math.hypot(dx, dy); const way = far > .5 ? { x: dx / far, y: dy / far } : { x: 0, y: 1 }, spots = [3.6, 5, 6.5].map(by => free({ x: at.x + way.x * by, y: at.y + way.y * by })); return spots.find(spot => gap(spot, at) >= 3) || spots[0]; }
  const side = /\b(left|right)(?: of| side of)?(?: the)? *$/u.exec(before)?.[1] || /^[\p{L}\p{N}' {}]{1,40}?\s(left|right)\b/u.exec(after)?.[1];
  // On that side of them, unless something stands there.
  const close = spot => gap(free(spot), at) <= 3 ? spot : at;
  if (side) return close({ x: at.x + (side === 'left' ? -2 : 2), y: at.y });
  if (/\bbehind\b[^,]*$/u.test(before)) return close({ x: at.x, y: at.y - 2 });
  if (/\b(?:in front of|before)\b[^,]*$/u.test(before)) return close({ x: at.x, y: at.y + 2 });
  return at;
}

// You and everyone the World State has in the scene. you: { name, position }.
// Returns { scene, drawn, left, away }: drawn are on the plan, left are in the room
// but it is too full to draw them, away are somewhere the plan does not show:
// each with `where`, what their position says, and `note` ("not explored yet").
export function placePeople(location, roomId, people = [], colorOf = () => '', you = {}) {
  const room = location.rooms.find(item => item.id === roomId);
  if (!room) return { scene: null, drawn: [], left: [], away: [] };
  const colors = new Set(), cast = [{ id: 'self', name: '{user}', kind: 'user', color: '#6EA8F5', called: you.name || '', position: you.position || '' }, ...people.map((person, index) => {
    let color = (colorOf(person.name) || '').toUpperCase();
    if (!/^#[0-9A-F]{6}$/u.test(color) || colors.has(color)) color = PEOPLE_COLORS.find(item => !colors.has(item)) || PEOPLE_COLORS[index % PEOPLE_COLORS.length];
    colors.add(color);
    return { id: `person_${index + 1}`, name: clip(person.name), kind: 'known', color, called: person.name, position: person.position || '' };
  })];
  for (const person of cast) person.names = person.position ? peopleIn(person.position, cast, person) : [];
  // Who is somewhere else, then who is with them. You are always in the current room; the story follows you.
  const withYou = person => person.names.some(item => item.person.kind === 'user' && (WITH_YOU.test(item.before) || /\b(?:in|on|at|by|to)\s*$/u.test(item.before) && OF_YOURS.test(item.after)));
  const where = new Map(cast.map(person => [person, person.kind === 'user' || withYou(person) ? null : whereabouts(location, room, person.position, person.called)]));
  for (let changed = true; changed;) {
    changed = false;
    for (const person of cast) {
      const first = person.names[0];
      if (person.kind === 'user' || where.get(person) || !first || !where.get(first.person) || !TOGETHER.test(first.before) || placesIn(says(person.position), location.rooms).some(place => place.how === 'in')) continue;
      where.set(person, where.get(first.person)); changed = true;
    }
  }
  const record = ({ id, name, kind, color }) => ({ id, name, kind, color });
  const away = cast.filter(person => where.get(person) && !where.get(person).room).map(person => ({ ...record(person), where: person.position, note: where.get(person).note }));
  const present = cast.filter(person => !where.get(person) || where.get(person).room), list = present.slice(0, BUILDING_LIMITS.occupants);
  for (const person of present) person.room = where.get(person)?.room || room;
  // Everyone is placed fresh: well clear of furniture where the room allows it,
  // then beside it, then wherever there is floor.
  // The back wall's face counts as taken, so nobody hides the room's name.
  const spaces = new Map(), spaceOf = space => {
    if (!spaces.has(space.id)) {
      const pieces = [...location.furniture.filter(item => item.roomId === space.id && !WALKABLE_FURNITURE.has(item.type) && !(space.kind === 'hall' && item.type === 'stairs')), ...(space.height >= 5 ? [{ roomId: space.id, type: 'wall', x: 0, y: 0, width: space.width, height: 1.4 }] : [])];
      const roomy = { ...location, furniture: pieces.map(item => ({ ...item, x: item.x - .55, y: item.y - .55, width: item.width + 1.1, height: item.height + 1.1 })) };
      spaces.set(space.id, { plans: [roomy, { ...location, furniture: pieces }], onFloor: spot => pieces.every(item => spot.x < item.x || spot.x > item.x + item.width || spot.y < item.y || spot.y > item.y + item.height) });
    }
    return spaces.get(space.id);
  };
  const placed = [], spotOf = person => placed.find(item => item.id === person.id);
  const clear = (spot, id) => placed.every(other => other.roomId !== id || Math.hypot(other.x - spot.x, other.y - spot.y) >= 1.9);
  const freeSpot = (space, near) => {
    const { plans, onFloor } = spaceOf(space), spots = plans.map(plan => findFreeSpot(plan, space.id, near, placed)).filter(Boolean);
    // A step nearer beats a little more room around them.
    const open = spots.filter(spot => onFloor(spot) && clear(spot, space.id));
    return (open[1] && gap(open[1], near) < gap(open[0], near) - 1 ? open[1] : open[0]) || spots.at(-1) || { x: space.width / 2, y: space.height / 2 };
  };
  // People whose place the World State names go there first, those beside someone after
  // that person, then everyone else.
  const partnerOf = person => person.names.find(item => item.person.room === person.room)?.person;
  const spotFor = person => {
    const partner = partnerOf(person), near = partner && spotOf(partner) || null;
    const found = person.position || where.get(person)?.doorOf ? namedSpot(location, person.room, person.position, { taken: at => !clear(at, person.room.id), partner: near, used: at => !clear(at, person.room.id), doorOf: where.get(person)?.doorOf, hallFrom: doorHere(person.room) }) : null;
    return { found, near, waits: !!partner && !near };
  };
  // Someone in the hallway outside is at your door unless their position says more.
  const doorHere = space => { const door = space !== room && isHall(space) && doorsOf(location, space).find(item => item.to === room); return door ? doorSpot(space, door) : null; };
  const waiting = [...list];
  while (waiting.length) {
    let next = null, spot = null;
    const reads = [];
    for (const person of waiting) { reads.push({ person, ...spotFor(person) }); if (reads.at(-1).found && !reads.at(-1).waits) break; }
    const pick = reads.find(item => item.found && !item.waits) || reads.find(item => item.near) || reads.find(item => item.found) || reads.find(item => !item.waits) || reads[0];
    next = pick.person;
    const space = next.room, middleOf = { x: space.width / 2, y: space.height / 2 };
    if (pick.found) {
      const free = pick.found.spots.find(at => clear(at, space.id));
      if (pick.found.on && free) spot = free;
      else if (pick.found.any) spot = pick.found.spots.map(at => ({ at, free: freeSpot(space, at) })).sort((a, b) => gap(a.at, a.free) - gap(b.at, b.free))[0].free;
      else spot = freeSpot(space, free || pick.found.spots[0]);
    } else if (pick.near) spot = freeSpot(space, besideSpot(space, next.names.filter(item => item.person.room === space), spotOf, at => freeSpot(space, at)));
    else spot = freeSpot(space, doorHere(space) || middleOf);
    waiting.splice(waiting.indexOf(next), 1);
    placed.push({ ...record(next), roomId: space.id, x: spot.x, y: spot.y });
  }
  placed.sort((a, b) => cast.findIndex(item => item.id === a.id) - cast.findIndex(item => item.id === b.id));
  const settled = settleOccupants(location, normalizeBuildingScene({ mode: 'inside', locationId: location.id, roomId, occupants: placed }, [location]));
  const stuck = new Set(settled.unplaced.map(person => person.id)), drawn = settled.scene.occupants.filter(person => !stuck.has(person.id));
  return { scene: { ...settled.scene, occupants: drawn }, drawn, left: [...settled.unplaced, ...present.slice(BUILDING_LIMITS.occupants).map(person => ({ ...record(person), roomId: person.room.id, x: 0, y: 0 }))], away };
}
