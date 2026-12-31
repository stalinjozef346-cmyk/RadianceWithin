// Where each person is on the floor plan, read from the positions the World
// State gives ("sitting at the table with Halden", "in the kitchen doorway",
// "waiting in the cellar"). A position is free text, so this only acts on what
// it clearly says; anyone else stands in the middle of the room. Nothing here
// writes: the page draws what this returns.
import { BUILDING_LIMITS, MIN_PERSON_SPACING, PERSON_SPACING, WALKABLE_FURNITURE, findFreeSpot, levelOf, normalizeBuildingScene, settleOccupants } from './building-model.js';
import { openingsAround, roomType } from './building-furnish.js';
import { buildingKind } from './building-floors.js';
import { placeKey, isBuildingWord, isOutdoorWord, isRoomWord } from './building-track.js';
import { inEnglish } from './building-words.js';
import { pieceOf } from './building-pieces.js';
import { insideShape, wallFacing } from './building-shapes.js';
import { LEADS_OUT, farWall } from './building-rooms.js';

export const PEOPLE_COLORS = ['#E88187', '#7FC8A9', '#E9B872', '#BB96E8', '#6FC3DF', '#F29E6D', '#D7A1C8', '#A8C97F', '#F2D16B', '#8FD3C1', '#E3A0A0'];
const clip = (text, max = 80) => text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
const plain = text => String(text ?? '').normalize('NFKC').replace(/[’‘`´]/gu, "'").replace(/[“”„‟«»"「」『』*_]/gu, '').replace(/\s+/gu, ' ').trim();
const wordsOf = text => plain(text).toLowerCase().replace(/'s\b/gu, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const nameWords = name => wordsOf(placeKey(name));

// ---- What a position says ------------------------------------------------------
// What someone looks at or is on the way to is not where they are.
const GAZE = /(?<!-)\b(?:facing|looking|gazing|glancing|peering|staring|watching|eyeing|glaring|listening|pointing|gesturing|smiling|waving|turned (?:to|toward|towards|away)|back (?:turned )?to|away from|towards?|views? (?:of|over|across|into|onto|toward)|(?:heading|headed|going|walking|moving|hurrying|on (?:his|her|their|the|your) way|about to go|ready to go) (?:back |over |out |down |up )?(?:for|to|into|toward|towards|upstairs|downstairs|outside)|(?:waiting|searching|looking) for)\b[^,;.]*?(?=\s(?:from|while|as|with)\s|\sand\s\p{L}+ing\b|[,;.]|$)/gu;
export const withoutGaze = text => String(text ?? '').replace(GAZE, ' ').replace(/\s+/gu, ' ').trim();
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
  // Her back to the cabinet: she stands by it, when nothing else says where.
  .replace(/^(.*?)\bback (?:turned )?to (the|a|an) ([^,;.]+)(.*)$/u, (all, start, article, thing, rest) => THINGS.some(([, test]) => test.test(thing)) ? `${start}${rest}, by ${article} ${thing}` : all)
  .replace(GAZE, ' ').replace(/\s+/gu, ' ').trim();

// What a position can name, and the pieces of furniture it may mean.
const THINGS = [
  ['window', /\b(windows?|window ?sill|curtains?)\b/], ['door', /\b(doors?|doorways?|door ?frame|threshold|entrance(?! hall)|exit)\b/],
  ['nightstand', /\b(night ?stand|bedside table)\b/, 'bed'], ['bed', /\b(bed|bedside|mattress|cot|bunk|four-?poster|headboard|bedpost|bedroll|futon|hammock|cradle|crib)\b/, 'fourposter', 'bunkbed', 'bedroll', 'hammock', 'crib'], ['sofa', /\b(sofa|couch|settee|divan|chaise|loveseat)\b/, 'chaise', 'armchair', 'bench'],
  ['throne', /\bthrone\b/, 'armchair', 'chair'], ['armchair', /\b(arm ?chairs?|recliner|rocking chair)\b/, 'chair', 'sofa', 'throne'], ['stool', /\b(?:bar ?)?stools?\b/, 'chair', 'armchair', 'bench'], ['chair', /\b(chairs?|seat)\b/, 'armchair', 'sofa', 'stool', 'bench', 'throne'],
  ['cushion', /\b(?:floor )?cushions?\b/, 'sofa', 'armchair'], ['vanity', /\b(vanity|dressing table)\b/, 'dresser', 'table'], ['workbench', /\bwork ?bench\b/, 'table', 'desk'], ['altar', /\baltar\b/, 'table', 'desk'],
  ['desk', /\b(desk|writing table)\b/, 'table'], ['table', /\btables?\b/, 'desk', 'workbench'], ['bookshelf', /\b(book ?shel(f|ves)|bookcases?|shel(f|ves)|bookstacks?)\b/, 'cabinet'],
  ['wardrobe', /\b(wardrobe|closet|armoire)\b/, 'cabinet'], ['dresser', /\b(dresser|chest of drawers|drawers)\b/, 'cabinet', 'wardrobe', 'vanity'], ['weaponrack', /\b(?:weapons?|sword|spear|tool)s? racks?\b/, 'cabinet'], ['cabinet', /\b(cabinets?|cupboards?|sideboard|racks?)\b/, 'dresser', 'wardrobe', 'counter', 'displaycase'],
  ['stove', /\b(stove|oven|cooker|hob)\b/, 'fireplace'], ['fireplace', /\b(fire ?place|hearth|fire|mantel(piece)?)\b/, 'stove', 'brazier', 'forge'], ['sink', /\b(sink|wash ?basin|basin)\b/, 'counter'],
  ['counter', /\b(counters?|worktop|bar|island)\b/, 'table'], ['bath', /\b(bath|bath ?tub|tub)\b/], ['bench', /\b(bench|pews?|settles?|window seats?)\b/, 'chair'], ['piano', /\bpiano\b/],
  ['stairs', /\b(stairs?|staircase|(?:the|top|bottom|foot) (?:of the )?steps)\b/], ['barrel', /\bbarrels?\b/], ['crate', /\bcrates?\b/, 'chest'], ['chest', /\b((?<!(?:his|her|their|your|'s) )chest(?! of drawers)|trunk|coffer)\b/, 'crate'], ['plant', /\bplants?\b/], ['rug', /\b(rug|carpet|mat)\b/],
  ['pool', /\b(pool|hot spring)\b/, 'bath'], ['mirror', /\bmirror\b/, 'vanity'], ['screen', /\b(?:folding|privacy|changing) screen\b/], ['pillar', /\b(pillars?|columns?)\b/], ['statue', /\bstatues?\b/], ['lectern', /\b(lectern|podium|pulpit)\b/], ['ladder', /\bladder\b/],
];
const SEATED = /\b(sit(s|ting)?|sat|seated|lying|lies|lay(ing)?|sleep(s|ing)?|asleep|rest(s|ing)?|reclin\w*|lounging|perched|curled|tucked|propped|slumped|sprawled|soaking|bathing|straddling)\b|\bin (the |his |her |their |a |your )?([a-z]+ )?(bed|armchair|chair|bath|bathtub|seat)\b/;
const UPRIGHT = /\b(stand(s|ing)?|stood|leaning|leans|kneel(s|ing)?|crouch\w*|waiting|hovering|pacing|serving|pouring|setting|clearing|walking|circling)\b/;
// Pillows and blankets are the bed's when nothing else is named and the room has one.
const BEDDING = /\b(?:pillows?|blankets?|quilts?|duvet|comforter|bed ?covers|(?<=\bthe )covers|bed ?sheets|sheets(?! of\b)|bedding)\b/u, IN_BEDDING = /\b(?:in|into|under|underneath|beneath|against|among|between|on|onto)\b[^,;.]*$/u;
// "Watching from the bed" is on it; "getting up from the bed" and "a step from the bed" are not.
// Left, right, far and near are seen from the room's main door, for people as for the furniture.
const FRAME = { left: 'left', west: 'left', right: 'right', east: 'right', far: 'far', back: 'far', north: 'far', rear: 'far', near: 'near', front: 'near', south: 'near' }, STEP = { north: { x: 0, y: -1 }, south: { x: 0, y: 1 }, west: { x: -1, y: 0 }, east: { x: 1, y: 0 } };
const planWall = (location, room, side) => FRAME[side] ? wallFacing(farWall(location, room), FRAME[side]) : '', stepTo = (location, room, side) => STEP[planWall(location, room, side)];
const FROM_IT = /\bfrom (?:(?:the|a|an|his|her|their|your)\s)?(?:[\p{L}-]+\s){0,2}$/u, OFF_IT = /\b(?:get(?:s|ting)?|got|climb\w*|ris(?:es|ing|en)|rose|slip\w*|slid\w*|roll\w*|jump\w*|leap\w*|steps?|stepp\w+|mov\w+|walk\w*|stand\w*|stood|fall\w*|fell|feet|foot|far|paces?|met(?:er|re)s?|yards?|inches|distance|across|opposite)\b[^,;.]*$/u;
const STANDS = /\b(?:stand(?:s|ing)?|stood|kneel\w*|knelt|crouch\w*|ris(?:es|ing|en)|rose|(?:get(?:s|ting)?|got) up)\b/u;
// Whoever does this may be anywhere in the room by now.
const MOVES = /\b(?:walk(?:s|ing|ed)?|step(?:s|ping|ped)|cross(?:es|ing|ed)? (?:the|to|over)|mov(?:es|ing|ed)|pac(?:es|ing|ed)|wander\w*|stroll\w*|rush\w*|hurr(?:y|ies|ied|ying)|running|runs|ran|danc(?:es|ing|ed)|approach\w*|enter(?:s|ing|ed)|arriv\w+|return(?:s|ing|ed)|retreat\w*|circling|patrolling)\b/u;
const BEDS = new Set(['bed', 'fourposter', 'bunkbed', 'bedroll', 'hammock', 'crib']), SEATS = new Set([...BEDS, 'sofa', 'chaise', 'armchair', 'throne', 'chair', 'stool', 'cushion', 'bench', 'bath', 'pool']);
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
// "Thinking about the fight in the library", "with a book found in the library": a place somebody only
// speaks of, thinks of, hides from or has something from.
const TOLD_OF = /\b(?:about|(?:hiding|hidden|sheltering|recovering|recovered) from|for (?:the|a|an|his|her|their)|what|whatever|who|whom|which|that|is|are|was|were|found|used|left|seen|saw|heard|happened|bought|taken|took|stolen|fetched|brought|carried)\b[^,;:]*\s(?:in|inside|from|at)$/u;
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
    const clauseLead = list.slice(0, from).join(' ').replace(/^.*[,;:.()–—-]\s*/u, '');
    let lead = list.slice(Math.max(0, from - 5), from).join(' ').replace(/^.*[,;:.()–—-]\s*/u, ''), words = list.slice(start, end), next = list[end] ?? '';
    // No small word before it: only a position that opens with the place ("Kitchen, by the stove").
    const alone = !lead && (from === 0 || /[,;:.()–—-]/u.test(list[from - 1])) && !list.slice(start, i).some(word => /(?:ing|ed)$/u.test(word) && !KIND_WORDS.has(word));
    if (!lead && !alone || /^(?:entrance|entry)$/u.test(words.join(' ')) && !named) { i = end - 1; continue; }
    const head = list[end - 1], of = / of$/u.test(' ' + lead) ? (' ' + lead).replace(/ of$/u, '').trim() : null;
    let how = 'none';
    const late = list.slice(0, i).some(word => /^[,;]$/u.test(word));
    if (late && TOLD_OF.test(clauseLead)) how = 'none';
    else if (/\b(?:not (?:\p{L}+ )?(?:in|inside)|half (?:in|inside|into|out in))$/u.test(lead)) how = 'none';
    // "The capital's finest dress", "a bath of moonlight": no place at all.
    else if (!isPlace(next) && !FURNISHED.test(next) && !DOORS.test(next) && next && text.includes(`${head}'s ${next}`) || next === 'of' && /^(?:bath|path|field|sea|ocean|forest|hill|mountain|cave|river|lake|desert)$/u.test(head) || head === 'path' && OWN.test(det) || next === '-' && /^\p{L}/u.test(list[end + 1] ?? '')) how = 'none';
    // "The garden end of the table", "at the garden window": the side of this room that looks there.
    else if (/^(?:end|side|half|edge|corner)$/u.test(next) && (list[end + 1] !== 'of' || !list.slice(end + 2, end + 5).some(word => isOutdoorWord(word) || isBuildingWord(word))) || /^(?:windows?|window ?sills?|sills?)$/u.test(next) && isOutdoorWord(head) && !isRoomWord(head)) how = 'none';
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
    found.push({ how, words, head, own: OWN.test(det) ? det : '', owner: words.length > 1 && !named && text.includes(`${words.at(-2)}'s ${head}`) ? words.at(-2) : '', next, late });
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
// What is outside a room's door: a hallway, or in a home without one the room it opens into.
const outBy = (location, room) => { const beside = doorsOf(location, room).map(door => door.to).filter(item => item && !item.unexplored); return beside.find(isHall) || beside[0] || hallBy(location, room); };
// The part of the hallway a room's door is in, for someone who is in another part of it.
const hallAt = (location, hall, room) => { const parts = doorsOf(location, room).map(door => door.to).filter(item => item && !item.unexplored && isHall(item)); return parts.includes(hall) ? hall : parts[0] || hall; };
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
      const target = sameRoom(words, room) || GENERIC.has(said) ? room : seen.find(item => sameRoom(words, item)) || null, hall = isHall(room) && target && target !== room ? hallAt(location, room, target) : isHall(room) && !target ? room : outBy(location, room);
      return hall === room ? null : hall ? { room: hall, doorOf: target || room } : { room: null, note: '' };
    }
    if (how === 'door') {
      const target = !other && isHall(room) && seen.find(item => sameRoom(words, item)), hall = target ? hallAt(location, room, target) : room;
      if (hall !== room) return { room: hall, doorOf: target };
      if (!other) return null;
      continue;
    }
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
  if (/\boutside (?:(?:the|his|her|their|your|this) )?(?:closed |open )?(?:door|doorway)\b/u.test(text) && !isHall(room)) { const hall = outBy(location, room); return hall ? { room: hall, doorOf: room } : { room: null, note: '' }; }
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
const NEAR_ONE = /\b(?:near|beside|next to|close to|alongside|by|with)\s*(?:the |lady |lord |sir )*$/u;
const TOGETHER = /\b(?:beside|besides|next to|with|alongside|by|near|close to|behind|against|holding|hugging|in|on|at)\s*(?:the |lady |lord |sir )*$/u;

// Close enough to share a seat: "arms around Beatrice", "in Subaru's lap".
const HOLDS = /\b(?:arms? (?:\p{L}+ ){0,2}(?:around|about)|holding|holds|hugging|hugs|embrac\w+|spooning|(?:cuddl\w+|snuggl\w+|curled|nestled|pressed|tucked|leaning|slumped|asleep|sleeping|resting)(?: up| close)? (?:against|into|on|around|to|with)|cling\w+ to|clutching|on top of|straddling|stroking|cradling)\s*(?:the |lady |lord |sir )*$/u;
const HELD = /^(?:your|[^\s,.]+(?: [^\s,.]+)?'s) (?:\p{L}+ )?(?:arms?|embrace|lap|chest|shoulder|side|neck|hair|sleeve|shirt|back|stomach|hands?)\b/u;
const SIDE = /\b(?:in front of|between|before|to the (?:left|right) of|on the (?:left|right)(?: side)? of|ahead of)\s*(?:the |lady |lord |sir )*$/u;
// Who they only look at or speak with, wherever that person is.
const LOOKS = /\b(?:smil|look|glanc|laugh|nodd|wav|star|gaz|shout|point|glar|grinn|scowl|talk|speak|chatt|argu|jok|listen|watch|fac|answer|call|bow)(?:s|es|ing|ed|ning|ting)?(?: (?:up|down|back|over|out))?(?: (?:at|to|with|toward|towards))?\s*(?:the |lady |lord |sir )*$/u;

// ---- Spots -----------------------------------------------------------------------
const middle = item => ({ x: item.x + item.width / 2, y: item.y + item.height / 2 });
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const FRONT = { 0: { x: 0, y: 1 }, 90: { x: -1, y: 0 }, 180: { x: 0, y: -1 }, 270: { x: 1, y: 0 } };
const frontOf = piece => FRONT[((Math.round((piece.rotation || 0) / 90) * 90) % 360 + 360) % 360];
const beyond = (piece, way, by) => ({ x: middle(piece).x + way.x * (piece.width / 2 + by), y: middle(piece).y + way.y * (piece.height / 2 + by) });
// The places to sit or lie on a piece: two on a wide one, side by side, more on a long one.
// The seat itself, clear of the raised back: see building-seats.js.
const onSeat = piece => { const at = middle(piece), way = frontOf(piece), by = ['sofa', 'armchair', 'throne'].includes(piece.type) ? way.y < 0 ? .4 : .2 : piece.type === 'chair' ? way.y < 0 ? .25 : .1 : 0; return { x: at.x + way.x * by, y: at.y + way.y * by }; };
function seatsOn(piece) {
  const wide = BEDS.has(piece.type) ? (frontOf(piece).x ? 'height' : 'width') : piece.width >= piece.height ? 'width' : 'height', center = onSeat(piece), long = piece[wide];
  if (long < 2.6 || piece.type === 'bath' && long < 5) return [center];
  const count = BEDS.has(piece.type) || long < 5.4 ? 2 : Math.min(6, Math.floor(long / 1.8));
  return Array.from({ length: count }, (_, n) => (n - (count - 1) / 2) * long / count).map(by => wide === 'width' ? { x: center.x + by, y: center.y } : { x: center.x, y: center.y + by });
}
const doorSpot = (room, item) => {
  const along = item.offset + item.width / 2;
  return item.wall === 'north' ? { x: along, y: 2.4 } : item.wall === 'south' ? { x: along, y: room.height - 1.2 } : item.wall === 'west' ? { x: 1.2, y: along } : { x: room.width - 1.2, y: along };
};
// Where a position puts someone in a room: { spots, on, rug }, the best spot first, with
// `on` when they are on a piece itself; null when it does not say, or the plan has no
// such thing. partner: where the person they are beside is. taken: whether a spot is.
export function namedSpot(location, room, position, { taken = () => false, partner = null, used = () => false, doorOf = null, hallFrom = null } = {}) {
  // "The near sofa" is a sofa to sit on, not a place near one.
  const text = says(position).replace(/\b(the|an?|his|her|their|your|its) near (?=\p{L})/gu, '$1 nearer ');
  if (doorOf) { const door = doorsOf(location, room).find(item => item.to === doorOf); if (door) return { spots: [doorSpot(room, door)], on: false }; }
  if (!text) return null;
  const pieces = location.furniture.filter(item => item.roomId === room.id), center = { x: room.width / 2, y: room.height / 2 };
  // "The throne room" and "the dining room" are no throne and no table.
  const bare = text.replace(/\b(?:throne|dining|bed|bath|bar|fire|stair|sitting|living) (?:room|hall|chamber)s?\b/gu, match => ' '.repeat(match.length));
  const found = THINGS.map(([type, test, ...others]) => { const match = test.exec(bare); return match && { at: match.index, length: match[0].length, word: match[0], types: [type, ...others] }; }).filter(Boolean);
  // Whatever else the story put in this room, by its own name ("by the music box").
  for (const piece of pieces) {
    const word = wordsOf(piece.name).at(-1), match = word?.length > 2 && !GENERIC.has(word) && new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, 'u').exec(bare);
    if (match && !found.some(item => match.index < item.at + item.length && item.at < match.index + word.length)) found.push({ at: match.index, length: word.length, word, types: [piece.type], piece });
  }
  // A window seat the room does not have is the window.
  for (let n = found.length; n--;) if (found[n].word.startsWith('window seat') && !pieces.some(piece => piece.type === 'bench')) found.splice(n, 1);
  found.sort((a, b) => a.at - b.at || b.length - a.length);
  if (!found.length && pieces.some(piece => BEDS.has(piece.type)) && !STANDS.test(text)) {
    const match = BEDDING.exec(bare);
    if (match && (SEATED.test(text) || IN_BEDDING.test(bare.slice(0, match.index)))) {
      const seats = pieces.filter(piece => BEDS.has(piece.type)).flatMap(seatsOn), open = seats.filter(seat => !taken(seat));
      return { spots: open.length ? open.sort((a, b) => partner ? gap(a, partner) - gap(b, partner) : 0) : seats, on: open.length > 0 };
    }
  }
  const nextTo = found.filter((item, index) => !index || item.at >= found[0].at + found[0].length);
  const named = (item, near) => {
    // "The red armchair" is the one of that name, when the room has more than one.
    const said = wordsOf(bare.slice(0, item.at)).slice(-3).map(word => word === 'nearer' ? 'near' : word).filter(word => word.length > 2 && !DET.test(word)), called = piece => { const own = wordsOf(piece.name); return said.filter(word => own.includes(word)).length; };
    const exact = pieces.filter(piece => wordsOf(piece.name).at(-1) === item.word), alike = item.piece ? exact : [...pieces.filter(piece => item.types.includes(piece.type)), ...exact.filter(piece => !item.types.includes(piece.type))], most = Math.max(0, ...alike.map(called));
    if (most) {
      // "The near leather armchair" is an armchair, not the near sofa; and of two, the one nearer to the door.
      const own = [exact, pieces.filter(piece => piece.type === item.types[0])].map(list => list.filter(piece => called(piece))).find(list => list.length) ?? alike, top = Math.max(...own.map(called)), list = own.filter(piece => called(piece) === top), end = list.length > 1 && said.find(word => word === 'near' || word === 'far' || word === 'left' || word === 'right');
      if ((end === 'left' || end === 'right') && list.every(piece => !wordsOf(piece.name).includes(end))) { const way = stepTo(location, room, end), along = piece => { const at = middle(piece); return at.x * way.x + at.y * way.y; }; return list.sort((a, b) => along(b) - along(a)); }
      if (end && list.every(piece => !wordsOf(piece.name).includes(end))) { const door = doorsOf(location, room).map(one => doorSpot(room, one))[0]; if (door) return list.sort((a, b) => (gap(middle(a), door) - gap(middle(b), door)) * (end === 'far' ? -1 : 1)); }
      return list.sort((a, b) => near ? gap(middle(a), near) - gap(middle(b), near) : 0);
    }
    if (item.piece) return alike;
    // A sideboard by that name comes before a cabinet that could be meant.
    if (exact.length) { const rank = piece => (item.types.indexOf(piece.type) + 99) % 99; return exact.sort((a, b) => rank(a) - rank(b) || (near ? gap(middle(a), near) - gap(middle(b), near) : 0)); }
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
      // The front door is the one the story has lead outside, not one to a room the plan does not show.
      const out = front ? doors.filter(door => door.note && LEADS_OUT.test(placeKey(door.note))) : [], open = out.length ? out : outer.filter(door => !door.note);
      const noted = said ? doors.filter(door => door.note && said.words.every(word => placeKey(door.note).split(' ').includes(word))) : [];
      list = noted.length ? noted : target && doors.some(door => door.to === target) ? doors.filter(door => door.to === target) : front && open.length ? open : inner.length ? inner : outer;
    }
    return list.map(opening => doorSpot(room, opening)).sort((a, b) => near ? gap(a, near) - gap(b, near) : 0);
  };
  const across = CROSS.test(text), mirror = spot => ({ x: room.width - spot.x, y: room.height - spot.y });
  const lead = item => bare.slice(0, item.at).replace(/^.*[,;.]/u, '');
  // "The window end", "the hearth side": where that is in the room.
  const sideMark = word => /^(?:windows?|garden|street|yard)$/u.test(word) ? openingsAround(location, room).filter(one => one.type === 'window').sort((a, b) => Number((b.note ?? '').includes(word)) - Number((a.note ?? '').includes(word))).map(one => doorSpot(room, one))[0] ?? null
    : /^(?:doors?|entrance)$/u.test(word) ? doorsOf(location, room).map(one => doorSpot(room, one))[0] ?? null
      : (piece => piece ? middle(piece) : null)(pieces.find(one => wordsOf(one.name).includes(word) || one.type === word || ['hearth', 'fire'].includes(word) && one.type === 'fireplace'));
  for (const [index, item] of nextTo.entries()) {
    const before = lead(item), type = item.types[0];
    // "At the window end of the table" is at the table.
    if (nextTo[index + 1] && /^[ -](?:side|end) of /u.test(bare.slice(item.at + item.length))) continue;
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
    // Leaning on the wall beside the hearth: at that wall, on one side of the hearth or the other.
    const wallSide = () => {
      const piece = list[0], way = frontOf(piece), flat = !!way.y, half = (flat ? piece.width : piece.height) / 2 + .8, at = middle(piece), depth = flat ? way.y > 0 ? 2.4 : room.height - 1.1 : way.x > 0 ? 1.1 : room.width - 1.1;
      const spots = [-half, half].map(by => flat ? { x: at.x + by, y: depth } : { x: depth, y: at.y + by }).filter(spot => insideShape(room, spot.x, spot.y, .6) && !taken(spot) && pieces.every(other => WALKABLE_FURNITURE.has(other.type) || other.type !== 'rug' && ['hang', 'top'].includes(pieceOf(other.type).where) || spot.x < other.x - .4 || spot.x > other.x + other.width + .4 || spot.y < other.y - .4 || spot.y > other.y + other.height + .4));
      return spots.length ? { spots: partner ? spots.sort((a, b) => gap(a, partner) - gap(b, partner)) : spots, on: false } : null;
    };
    const list = named(item, partner || (/\b(?:by|near|beside|next to|closest to|at)\b/u.test(bare.slice(item.at + item.length)) ? beside : null));
    if (!list.length) continue;
    const piece = list[0], way = frontOf(piece), kind = piece.type;
    if (/\bagainst the (?:\p{L}+ )?wall\b/u.test(before) && pieceOf(kind).where === 'wall') { const spot = wallSide(); if (spot) return spot; }
    if (/\bbetween\b/u.test(before) && beside) return { spots: [{ x: (middle(piece).x + beside.x) / 2, y: (middle(piece).y + beside.y) / 2 }], on: false };
    if (/\bbehind (?:the |a |his |her |their |your )?(?:\p{L}+ ){0,3}$/u.test(before)) return { spots: [kind === 'desk' && pieces.some(other => SEATS.has(other.type)) || kind === 'table' ? beyond(piece, { x: -way.x, y: -way.y }, 1) : beyond(piece, { x: -way.x, y: -way.y }, .9)], on: false };
    if (/\b(?:in front of|before|at the (?:foot|end) of) (?:the |a |his |her |their |your )?(?:\p{L}+ )?$/u.test(before) && !(kind === 'table' && /\bend of\b/u.test(before))) return { spots: [beyond(piece, way, 1)], on: false };
    // "On the right side of the table", "at the window end of it": that side, and for whoever sits, a chair there.
    const flank = /\b(left|right)(?:-?hand)?(?: side)? of (?:the |a |his |her |their |your )?(?:\p{L}+ )?$/u.exec(before)?.[1], end = flank ? null : /\b((?:[\p{L}-]+ )?[\p{L}]+)(?:-?hand)?[ -](?:side|end) of (?:the |a |his |her |their |your )?(?:\p{L}+ )?$/u.exec(before)?.[1]?.replace(/-/gu, ' ').split(' ').at(-1), step = stepTo(location, room, flank ?? end), sat = SEATED.test(text) && !STANDS.test(text) && ['table', 'desk', 'counter', 'workbench'].includes(kind);
    const toward = step ? { x: middle(piece).x + step.x * (piece.width / 2 + .6), y: middle(piece).y + step.y * (piece.height / 2 + .6) } : end && sat ? sideMark(end) : null;
    if (flank && !sat) return { spots: [{ x: middle(piece).x + step.x * (piece.width / 2 + 1), y: middle(piece).y + step.y * (piece.height / 2 + 1) }], on: false };
    const table = ['table', 'desk', 'vanity', 'workbench'].includes(kind) || kind === 'counter' && SEATED.test(text), facing = across && partner && !toward;
    if (!table && CROSS.test(before.slice(-28))) return { spots: [mirror(middle(piece))], on: false };
    const onIt = ON_IT.test(before) && !TOUCHED.test(before.replace(/\b(?:on|onto|in|into|inside|within|under|underneath|beneath|atop|across)(?: top of| the \p{L}+ of| one end of)?(?: (?:the|a|an|his|her|their|your|its|one of the))?(?: [\p{L}-]+){0,2} ?$/u, ''))
      || SEATS.has(kind) && FROM_IT.test(before) && !OFF_IT.test(before);
    // Seated at a table or desk: on one of the chairs drawn up to it.
    if (table && !onIt && (SEATED.test(text) || !UPRIGHT.test(text) && /\bat (?:the |a |an |his |her |their |your |another )?(?:\p{L}+ ){0,2}$|\bat the (?:head|end|far end|foot|other end) of (?:the |a )?(?:\p{L}+ )?$/u.test(before))) {
      const seatsAt = one => pieces.filter(other => SEATS.has(other.type) && !BEDS.has(other.type) && other.x < one.x + one.width + .8 && other.x + other.width > one.x - .8 && other.y < one.y + one.height + .8 && other.y + other.height > one.y - .8);
      const tables = list.filter(one => one.type === kind), withSeats = tables.filter(one => seatsAt(one).length);
      const busy = one => seatsAt(one).filter(seat => used(onSeat(seat))).length;
      // "The table" is the one the others sit at; "a table" is one of their own.
      const own = /\b(?:a|another|own|corner)\b[^,;]*$/u.test(before.slice(-14)), pick = partner ? withSeats[0] : [...withSeats].sort((a, b) => own ? busy(a) - busy(b) : busy(b) - busy(a))[0];
      if (pick) {
        const mid = middle(pick), long = pick.width >= pick.height, head = /\b(?:head|end|foot) of\b/u.test(before);
        const ends = seat => long ? seat.x < pick.x || seat.x > pick.x + pick.width : seat.y < pick.y || seat.y > pick.y + pick.height;
        const target = facing ? (partner.x > pick.x && partner.x < pick.x + pick.width ? { x: partner.x, y: 2 * mid.y - partner.y } : { x: 2 * mid.x - partner.x, y: partner.y }) : toward || partner;
        const chairs = seatsAt(pick).map(onSeat).filter(seat => !taken(seat)).sort((a, b) => toward ? gap(a, toward) - gap(b, toward) : head ? Number(ends(b)) - Number(ends(a)) : target ? gap(a, target) - gap(b, target) : 0);
        if (chairs.length) return { spots: chairs, on: true };
        return { spots: [target || mid], on: false };
      }
    }
    // On, in or under it: the piece itself. Two people share a wide one.
    const propped = item.word === 'headboard' && SEATED.test(text) && !STANDS.test(text), atSide = !propped && (/\bbedside\b/u.test(item.word) || /\b(?:beside|by|near|next to|against|at)(?: the edge of| the side of)? (?:the |a |an |his |her |their |your )?(?:\p{L}+ )?$/u.test(before));
    if (!atSide && (onIt || SEATS.has(kind) && SEATED.test(text)) && !['bookshelf', 'fireplace', 'stove', 'plant', 'rug', 'sink', 'forge', 'brazier', 'mirror', 'screen', 'pillar', 'statue', 'ladder', 'lectern'].includes(kind) && !['hang', 'top'].includes(pieceOf(kind).where)) {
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
    // "The far left corner" is one of them, seen from the door.
    const ways = [...(/\b((?:(?:far|near|back|front|rear|left|right|north|south)(?:-?(?:hand|east|west))?[ -]){1,2})(?:[\p{L}-]+ )?corners?\b/u.exec(text)?.[1] ?? '').matchAll(/far|near|back|front|rear|left|right|north|south|east|west/gu)].map(([word]) => stepTo(location, room, word)), reach = at => ways.reduce((sum, way) => sum + way.x * (at.x - center.x) + way.y * (at.y - center.y), 0);
    return { spots: (corners.filter(at => insideShape(room, at.x, at.y, .6)).length ? corners.filter(at => insideShape(room, at.x, at.y, .6)) : corners).sort((a, b) => (Math.abs(reach(b) - reach(a)) > .01 ? reach(b) - reach(a) : 0) || gap(b, main) - gap(a, main)), on: false, any: !far && !ways.length };
  }
  if (/\bwalls?\b/u.test(text) && !/\bwall of\b/u.test(text)) {
    const said = /\b(north|south|east|west|left|right|far|near|back|front|rear)(?:ern)?(?:-?hand)?(?: \p{L}+)? wall\b/u.exec(text)?.[1], side = said ? planWall(location, room, said) : '';
    const edges = { north: () => walk('x', room.width, 2.4), south: () => walk('x', room.width, room.height - 1.1), west: () => walk('y', room.height, 1.1), east: () => walk('y', room.height, room.width - 1.1) };
    const walk = (axis, length, fixed) => Array.from({ length: Math.max(1, Math.floor(length - 2)) }, (_, n) => axis === 'x' ? { x: 1.5 + n, y: fixed } : { x: fixed, y: 1.5 + n });
    const clear = point => !taken(point) && insideShape(room, point.x, point.y, .7) && pieces.every(other => WALKABLE_FURNITURE.has(other.type) || point.x < other.x - .55 || point.x > other.x + other.width + .55 || point.y < other.y - .55 || point.y > other.y + other.height + .55)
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
  const close = spot => gap(free(spot), at) <= 2.2 ? spot : at;
  if (side) return close({ x: at.x + (side === 'left' ? -1.4 : 1.4), y: at.y });
  if (/\bbehind\b[^,]*$/u.test(before)) return close({ x: at.x, y: at.y - 1.4 });
  if (/\b(?:in front of|before)\b[^,]*$/u.test(before)) return close({ x: at.x, y: at.y + 1.4 });
  return at;
}

// Who is right beside somebody: held, on the same bed or bench, or told to be next to them. They
// are put side by side, closer than anyone else, and the plan draws them as one (oo) or (ooo).
const BESIDE = /\b(?:beside|next to|alongside|side by side with|(?:shoulder to shoulder|arm in arm|hand in hand|cheek to cheek|back to back|face to face|nose to nose) with|against|close to|on top of|under|underneath|beneath|atop|between|huddled (?:with|against)|(?:squeezed|crammed|packed|wedged) (?:in )?(?:with|beside|between|against)|leaning (?:on|into|against)|clinging to|kissing|carrying|supporting|(?:holding|clasping|joining|linking) (?:hands|arms) with|(?:dancing|waltzing) with|wrapped (?:up )?around|(?:carried|held|hugged|embraced) by|sharing (?:a|an|the|one) (?:\p{L}+ )?(?:blanket|cloak|pillow|seat|chair|bed) with|piggyback(?:ing)? on|on the lap of|in the (?:arms|lap|embrace) of|at the side of|glued to|(?:right|directly|just|close|pressed|curled|nestled) (?:by|behind|beside|against|into|to))\s*(?:the |lady |lord |sir |and )*$/u;
const IN_REACH = /^(?:your|[^\s,.]+(?: [^\s,.]+)?'s) (?:\p{L}+ ){0,2}(?:arms?|embrace|lap|chest|shoulders?|side|neck|hair|ears?|back|knees?|hands?)\b/u, ON_THEM = /\b(?:in|on|at|by|into|onto|against|around|holding|under|over)\s*$/u, FARTHER = /\b(?:other|opposite|far|across) (?:end|side)\b/u;
const CHAIN = MIN_PERSON_SPACING + .02;
function joinClose(location, list, placed, pairAt) {
  const spotOf = person => placed.find(item => item.id === person.id), links = new Map(list.map(person => [person, person])), rootOf = person => { while (links.get(person) !== person) person = links.get(person); return person; }, join = (a, b) => links.set(rootOf(b), rootOf(a));
  const holds = (piece, spot) => spot.x > piece.x && spot.x < piece.x + piece.width && spot.y > piece.y && spot.y < piece.y + piece.height;
  const seats = location.furniture.filter(item => SEATS.has(item.type)), onSeat = spot => seats.some(piece => piece.roomId === spot.roomId && holds(piece, spot));
  for (const person of list) for (const mention of person.names) {
    const other = mention.person;
    if (other.room !== person.room || !links.has(other)) continue;
    const before = mention.before.replace(/^.*[,;.]/u, '');
    if (CROSS.test(before) || FARTHER.test(says(person.position)) || LOOKS.test(before)) continue;
    // Whoever kneels or stands beside the bed stays off it, with a hand on somebody in it.
    if (onSeat(spotOf(person)) !== onSeat(spotOf(other)) && [person, other].some(one => !onSeat(spotOf(one)) && STANDS.test(says(one.position)))) continue;
    // "Beside Ram and Rem" is beside both.
    const and = /\b(?:and|&)\s*(?:the |lady |lord |sir )*$/u.test(before) && links.size && rootOf(person) !== person;
    if (HOLDS.test(before) || HELD.test(mention.after) && ON_THEM.test(before) || BESIDE.test(before) || IN_REACH.test(mention.after) && ON_THEM.test(before) || and && BESIDE.test(before.replace(/\S+\s+(?:and|&)\s*(?:the |lady |lord |sir )*$/u, ''))) join(other, person);
  }
  // On one bed, sofa or bench, next to each other.
  for (const a of list) for (const b of list) {
    if (a === b || a.room !== b.room || rootOf(a) === rootOf(b)) continue;
    const one = spotOf(a), two = spotOf(b), places = pairAt(a.room, one);
    if (!places || FARTHER.test(says(a.position)) || FARTHER.test(says(b.position))) continue;
    const at = places.findIndex(seat => gap(seat, one) < .01), next = places.findIndex(seat => gap(seat, two) < .01);
    if (next >= 0 && Math.abs(at - next) === 1 && gap(one, two) < 2.6) join(a, b);
  }
  const groups = [];
  for (const root of list.filter(person => rootOf(person) === person)) {
    const members = list.filter(person => rootOf(person) === root);
    if (members.length < 2) continue;
    const room = root.room, spots = members.map(spotOf), pieces = location.furniture.filter(item => item.roomId === room.id && !WALKABLE_FURNITURE.has(item.type) && pieceOf(item.type).where !== 'top');
    // Whoever is on a seat stays there, the others come to them; otherwise all meet where the first one is.
    const seat = pieces.find(piece => SEATS.has(piece.type) && spots.some(spot => holds(piece, spot))), chairs = pieces.filter(piece => SEATS.has(piece.type) && spots.some(spot => holds(piece, spot)));
    // Each on a chair of their own, around the corner of a table: they stay on them.
    const own = chairs.length === spots.length && spots.length > 1, apart = own && spots.every(spot => spots.some(other => other !== spot && gap(other, spot) < 2)), seated = apart ? spots : seat ? spots.filter(spot => holds(seat, spot)) : [spotOf(root)];
    // Side by side, or one above the other where their seats stand like that.
    const span = axis => Math.max(...seated.map(spot => spot[axis])) - Math.min(...seated.map(spot => spot[axis])), upright = seated.length > 1 && span('y') > span('x') && (apart || seat.width < seated.length * CHAIN + .1);
    const center = { x: seated.reduce((sum, spot) => sum + spot.x, 0) / seated.length, y: seated.reduce((sum, spot) => sum + spot.y, 0) / seated.length };
    // The same order in every reply, unless somebody is told to be on the left or right of another.
    const sided = members.some(person => /\b(?:left|right)\b/u.test(says(person.position))) || apart, along = upright ? 'y' : 'x', order = sided ? [...members].sort((a, b) => spotOf(a)[along] - spotOf(b)[along]) : [...members].sort((a, b) => Number(b.kind === 'user') - Number(a.kind === 'user') || (a.name < b.name ? -1 : 1)), rows = Math.ceil(order.length / 5), others = placed.filter(item => item.roomId === room.id && !spots.includes(item));
    const chain = at => order.map((_, n) => { const row = Math.floor(n / 5), inRow = Math.min(5, order.length - row * 5); const u = (n % 5 - (inRow - 1) / 2) * CHAIN, v = (row - (rows - 1) / 2) * CHAIN; return upright ? { x: at.x + v, y: at.y + u } : { x: at.x + u, y: at.y + v }; });
    const fits = (at, strict) => chain(at).every(spot => spot.x >= .6 && spot.y >= .6 && spot.x <= room.width - .6 && spot.y <= room.height - .6 && insideShape(room, spot.x, spot.y, .55) && others.every(item => gap(item, spot) >= MIN_PERSON_SPACING + .1) && (!strict || spot.y >= 1.8 && pieces.every(piece => chairs.includes(piece) || spot.x < piece.x - .4 || spot.x > piece.x + piece.width + .4 || spot.y < piece.y - .4 || spot.y > piece.y + piece.height + .4)));
    let found = null;
    if (!own || apart) for (const strict of [true, false]) for (let ring = 0; ring <= (strict ? 14 : 6) && !found; ring++) for (let step = 0; step < Math.max(1, ring * 8) && !found; step++) {
      const angle = step * 2 * Math.PI / Math.max(1, ring * 8), at = { x: center.x + Math.cos(angle) * ring * .25, y: center.y + Math.sin(angle) * ring * .25 };
      if (fits(at, strict)) found = at;
    }
    if (found) chain(found).forEach((spot, n) => Object.assign(spotOf(order[n]), { x: Math.round(spot.x * 100) / 100, y: Math.round(spot.y * 100) / 100 }));
    groups.push({ people: order.map(person => person.id), joined: !!found, on: seat ? seat.name || pieceOf(seat.type).label : '' });
  }
  return groups;
}

// One color for each of them, their own from the story where they have one.
export function peopleColors(people, colorOf = () => '') {
  const colors = new Set();
  return people.map((person, index) => {
    let color = (colorOf(person.name) || '').toUpperCase();
    if (!/^#[0-9A-F]{6}$/u.test(color) || colors.has(color)) color = PEOPLE_COLORS.find(item => !colors.has(item)) || PEOPLE_COLORS[index % PEOPLE_COLORS.length];
    colors.add(color);
    return color;
  });
}
// You and everyone the World State has in the scene. you: { name, position }.
// Returns { scene, drawn, left, away }: drawn are on the plan, left are in the room
// but it is too full to draw them, away are somewhere the plan does not show:
// each with `where`, what their position says, and `note` ("not explored yet").
// was, on each person and on you: what the position said before, newest first. Who
// has gone nowhere since stays where that put them ("lying in bed", then "smiling").
export function placePeople(location, roomId, people = [], colorOf = () => '', you = {}) {
  const room = location.rooms.find(item => item.id === roomId);
  if (!room) return { scene: null, drawn: [], left: [], away: [] };
  const colors = peopleColors(people, colorOf), cast = [{ id: 'self', name: '{user}', kind: 'user', color: '#6EA8F5', called: you.name || '', position: you.position || '', was: you.was ?? [] }, ...people.map((person, index) => {
    const color = colors[index];
    return { id: `person_${index + 1}`, name: clip(person.name), kind: 'known', color, called: person.name, position: person.position || '', was: person.was ?? [] };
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
      const roomy = { ...location, furniture: pieces.map(item => ({ ...item, real: item, x: item.x - .55, y: item.y - .55, width: item.width + 1.1, height: item.height + 1.1 })) };
      spaces.set(space.id, { plans: [roomy, { ...location, furniture: pieces }], onFloor: spot => pieces.every(item => spot.x < item.x || spot.x > item.x + item.width || spot.y < item.y || spot.y > item.y + item.height) });
    }
    return spaces.get(space.id);
  };
  const placed = [], spotOf = person => placed.find(item => item.id === person.id);
  const clear = (spot, id) => placed.every(other => other.roomId !== id || Math.hypot(other.x - spot.x, other.y - spot.y) >= PERSON_SPACING - .01);
  const freeSpot = (space, near) => {
    const { plans, onFloor } = spaceOf(space), spots = plans.map(plan => findFreeSpot(plan, space.id, near, placed)).filter(Boolean);
    // A step nearer beats a little more room around them.
    const open = spots.filter(spot => onFloor(spot) && clear(spot, space.id));
    return (open[1] && gap(open[1], near) < gap(open[0], near) - 1 ? open[1] : open[0]) || spots.at(-1) || { x: space.width / 2, y: space.height / 2 };
  };
  // People whose place the World State names go there first, those beside someone after
  // that person, then everyone else.
  const partnerOf = person => person.names.find(item => item.person.room === person.room);
  const read = (person, position, near) => namedSpot(location, person.room, position, { taken: at => !clear(at, person.room.id), partner: near, used: at => !clear(at, person.room.id), doorOf: where.get(person)?.doorOf, hallFrom: doorHere(person.room) });
  // Beds, sofas and benches for two, and who is on them.
  const wide = space => location.furniture.filter(item => item.roomId === space.id && [...BEDS, 'sofa', 'chaise', 'bench'].includes(item.type)).map(seatsOn).filter(seats => seats.length > 1);
  const pairAt = (space, spot) => wide(space).find(seats => seats.some(seat => gap(seat, spot) < .01));
  const earlier = (person, near, partner) => {
    if (person.room !== room || MOVES.test(says(person.position))) return null;
    for (const position of person.was) {
      // Whom they speak to now says nothing of where on the bed they sat down before.
      const found = read(person, position, partner && peopleIn(position, cast, person).some(item => item.person === partner) ? near : null);
      if (found) return { ...found, stays: true, on: found.on && !STANDS.test(says(person.position)) };
      if (MOVES.test(says(position))) return null;
    }
    return null;
  };
  const spotFor = person => {
    const mention = partnerOf(person), partner = mention?.person, near = partner && spotOf(partner) || null;
    let found = person.position || where.get(person)?.doorOf ? read(person, person.position, near) : null;
    if (!found) {
      const now = says(person.position), clings = !!mention && (HOLDS.test(mention.before) || HELD.test(mention.after)), joins = !!mention && !LOOKS.test(mention.before) && (TOGETHER.test(mention.before) || SIDE.test(mention.before) || CROSS.test(mention.before));
      // On the same bed or bench as whoever they hold or sit with.
      const seats = near && !STANDS.test(now) && (clings || joins && SEATED.test(now)) && pairAt(person.room, near)?.filter(seat => clear(seat, person.room.id));
      const kept = seats?.length ? { spots: seats, on: true } : earlier(person, near, partner);
      // Beside somebody else, they have gone there. A hand held over the edge of the bed moves nobody.
      if (kept && (!near || seats?.length || !(clings || joins) || clings && gap(kept.spots[0], near) <= 4.5)) found = kept;
    }
    return { found, near, waits: !!partner && !near };
  };
  // Someone in the hallway outside is at your door unless their position says more.
  const doorHere = space => { const door = space !== room && isHall(space) && doorsOf(location, space).find(item => item.to === room); return door ? doorSpot(space, door) : null; };
  // Two people share a bed the same way round in every reply, whoever is read first: you on the first side.
  const seatFor = (person, spot, near) => {
    const seats = pairAt(person.room, spot);
    if (seats?.length !== 2) return spot;
    const other = placed.find(item => item.roomId === person.room.id && seats.some(seat => gap(seat, item) < .01));
    if (!other) { const own = person.kind === 'user' ? seats[0] : near && gap(near, spot) < 3 ? spot : seats[1]; return clear(own, person.room.id) ? own : spot; }
    const first = person.kind === 'user' || other.kind !== 'user' && person.name < other.name, [mine, theirs] = first ? seats : [seats[1], seats[0]];
    if (gap(other, theirs) >= .01 && placed.every(item => item === other || item.roomId !== other.roomId || gap(item, theirs) >= PERSON_SPACING - .01 && gap(item, mine) >= PERSON_SPACING - .01)) Object.assign(other, { x: theirs.x, y: theirs.y });
    return gap(other, theirs) < .01 ? mine : spot;
  };
  // "Sitting quietly" names no seat: one that nobody else is on, near the others.
  const seatOfOwn = person => {
    const now = says(person.position);
    if (!SEATED.test(now) || STANDS.test(now) || /\b(?:floor|ground|cross-legged|grass|steps?|stairs?|ledge|windowsill|sill|lap|horse|saddle)\b/u.test(now)) return null;
    const mates = placed.filter(item => item.roomId === person.room.id), to = mates[0] ?? { x: person.room.width / 2, y: person.room.height / 2 };
    const seats = location.furniture.filter(item => item.roomId === person.room.id && ['armchair', 'chair', 'stool', 'sofa', 'chaise', 'bench'].includes(item.type)).filter(item => mates.every(mate => mate.x < item.x || mate.x > item.x + item.width || mate.y < item.y || mate.y > item.y + item.height)).flatMap(seatsOn);
    return seats.filter(seat => clear(seat, person.room.id)).sort((a, b) => gap(a, to) - gap(b, to))[0] ?? null;
  };
  // Nobody told where they are: on open floor, well apart from everyone else and not far from the middle.
  const ROOMY = 3;
  const apartFrom = (space, center) => {
    const mates = placed.filter(item => item.roomId === space.id);
    if (!mates.length) return center;
    let best = center, most = -Infinity;
    for (let ring = 1; ring <= 4; ring++) for (let step = 0; step < 8; step++) {
      const angle = (step + ring % 2 / 2) * Math.PI / 4, aim = { x: center.x + Math.cos(angle) * space.width * ring * .11, y: center.y + Math.sin(angle) * space.height * ring * .11 };
      if (aim.x < 1 || aim.y < 1.9 || aim.x > space.width - 1 || aim.y > space.height - 1) continue;
      const spot = freeSpot(space, aim), score = Math.min(ROOMY, ...mates.map(mate => gap(mate, spot))) - gap(spot, center) * .08 - gap(spot, aim) * .1;
      if (score > most + .01) { most = score; best = spot; }
    }
    return best;
  };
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
      if (pick.found.on && free) spot = seatFor(next, free, pick.found.stays ? null : pick.near);
      else if (pick.found.any) spot = pick.found.spots.map(at => ({ at, free: freeSpot(space, at) })).sort((a, b) => gap(a.at, a.free) - gap(b.at, b.free))[0].free;
      else {
        const aim = free || pick.found.spots[0];
        spot = freeSpot(space, aim);
        // "Beside the table near Ram": on Ram's side of it.
        if (pick.near && gap(spot, pick.near) > 2.5 && NEAR_ONE.test(partnerOf(next).before)) {
          const by = freeSpot(space, besideSpot(space, next.names.filter(item => item.person.room === space), spotOf, at => freeSpot(space, at)));
          if (gap(by, pick.near) < gap(spot, pick.near) && gap(by, aim) <= gap(spot, aim) + 1.5) spot = by;
        }
      }
    } else if (pick.near) spot = freeSpot(space, besideSpot(space, next.names.filter(item => item.person.room === space), spotOf, at => freeSpot(space, at)));
    else spot = seatOfOwn(next) || freeSpot(space, doorHere(space) || (next.kind === 'user' ? middleOf : apartFrom(space, middleOf)));
    waiting.splice(waiting.indexOf(next), 1);
    placed.push({ ...record(next), roomId: space.id, x: spot.x, y: spot.y });
  }
  placed.sort((a, b) => cast.findIndex(item => item.id === a.id) - cast.findIndex(item => item.id === b.id));
  const groups = joinClose(location, list, placed, pairAt);
  const settled = settleOccupants(location, normalizeBuildingScene({ mode: 'inside', locationId: location.id, roomId, occupants: placed }, [location]));
  const stuck = new Set(settled.unplaced.map(person => person.id)), drawn = settled.scene.occupants.filter(person => !stuck.has(person.id));
  const together = groups.map(group => ({ ...group, people: group.people.filter(id => !stuck.has(id)) })).filter(group => group.people.length > 1);
  // In a packed room everybody is spread out evenly, and nobody is drawn as one with somebody across it.
  const met = ids => { const spots = ids.map(id => drawn.find(person => person.id === id)); return spots.every(spot => spots.some(other => other !== spot && gap(other, spot) < CHAIN + .05)); };
  return { scene: { ...settled.scene, occupants: drawn, groups: together.filter(group => group.joined && met(group.people)).map(group => group.people) }, drawn, together: together.map(({ people: ids, on }) => ({ ids, on })), left: [...settled.unplaced, ...present.slice(BUILDING_LIMITS.occupants).map(person => ({ ...record(person), roomId: person.room.id, x: 0, y: 0 }))], away };
}
