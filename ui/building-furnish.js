// What a room is for, how big it is, its floor, and the furniture a sketched
// building gets. Pure: reads names and geometry, returns new records.
import { FLOOR_TYPES, WALKABLE_FURNITURE, levelOf, levelsOf } from './building-model.js';
import { PIECES, pieceOf } from './building-pieces.js';
import { groundOf, isObstacle } from './building-ways.js';
import { OPPOSITE, boxInShape, cutsOf } from './building-shapes.js';

const fold = text => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’`´]/g, "'");

// Checked in order: the first match names the room's purpose.
const ROOM_TYPES = [
  ['cell', /\b(?:(?:prison|jail|dungeon|holding) (?:cells?|room)|cells?|dungeon|oubliette)\b/],
  ['class', /\b(?:class ?rooms?|lecture (?:halls?|rooms?)|school ?rooms?)\b/],
  ['smithy', /\b(?:smith(?:y|ies)|forge|blacksmith'?s?)\b/],
  ['shop', /\b(?:shop|sales floor|shop floor|boutique|show ?room|general store)\b/],
  ['hallway', /\b(hallways?|corridors?|passages?|passageways?|galler(y|ies)|cloisters?)\b/],
  ['bath', /\b(bath ?rooms?|bath ?house|baths?|wash ?rooms?|lavator(y|ies)|rest ?rooms?|toilets?|privy|latrines?|powder room|showers?|hot springs?|onsen|sauna)\b/],
  ['kitchen', /\b(kitchens?|galley|scullery|bakery|cookhouse)\b/],
  ['dining', /\b(dining|banquet|mess hall|refectory|feast)\b/],
  ['library', /\b(librar(y|ies)|archives?|reading rooms?|scriptorium)\b/],
  ['throne', /\b(throne|audience (hall|chamber|room))\b/],
  ['ballroom', /\b(ball ?room|great hall|grand hall|main hall|dance hall)\b/],
  ['chapel', /\b(chapel|shrine|sanctuary|altar|nave|prayer room)\b/],
  ['infirmary', /\b(infirmar(y|ies)|clinic|sick ?room|sick bay|ward|medical|surgery|hospital room)\b/],
  ['training', /\b(training|dojo|gym(nasium)?|armou?r(y|ies)|practice|sparring|fencing)\b/],
  ['tavern', /\b(tavern|taproom|bar|pub|common room|saloon|inn|cafe|canteen)\b/],
  ['study', /\b(study|office|studio|workroom|workshop|laborator(y|ies)|lab|atelier|den|war room|meeting room|council)\b/],
  ['storage', /\b(storage|store ?rooms?|pantry|larder|cellars?|basement|attic|warehouse|stock ?room|closets?|vaults?|shed|treasury|wine)\b/],
  ['entrance', /\b(entrance|entry|entryway|foyer|lobby|vestibule|reception|atrium|gatehouse|front hall|mudroom)\b/],
  ['stairs', /\b(stairs?|staircase|stairwell|landing)\b/],
  ['garden', /\b(greenhouse|conservatory|orangery|solarium|garden room|winter garden|sun ?room|balcon(y|ies)|terrace|veranda|porch|patio)\b/],
  ['music', /\b(music|piano)\b/],
  ['living', /\b(living|parlou?rs?|lounge|sitting|drawing|salon|family room|day room|tea room|smoking room|recreation|rec room)\b/],
  ['nursery', /\b(nursery|playroom|children'?s room)\b/],
  ['bedroom', /\b(bed ?rooms?|bed ?chambers?|chambers?|guest rooms?|quarters|suites?|dorm(itor(y|ies))?s?|bunk ?rooms?|sleeping|boudoir|loft)\b|\w's (room|bedroom)\b|\b(?:your|my|our|his|her|their|hotel|motel|rented|spare) rooms?\b/],
  ['great', /\bhalls?\b/],
];
const STAIRS = /\b(stairs?|staircase|stairwell|landing)\b/;
// "Room 12" of an inn is a bedroom; of a school it is not.
const LODGING = /\b(inn|tavern|hotel|motel|hostel|lodge|lodgings|ryokan|pub|saloon|guesthouse|dormitory|dorm)\b/;
export const nameIn = (building, name) => /^(?:the )?rooms?(?: (?:no\.? ?|number |#)?[a-z0-9]{1,4})?$/.test(fold(name)) && LODGING.test(fold(building)) ? `Guest ${name}` : name;
export function roomType(name, kind = '') {
  const text = fold(name);
  // A stair bay is part of the hallway it opens onto.
  if (kind === 'hall') return STAIRS.test(text) ? 'stairs' : 'hallway';
  // An attic bedroom has a bed.
  if (/\b(?:bed ?rooms?|bed ?chambers?)$/.test(text)) return 'bedroom';
  for (const [type, test] of ROOM_TYPES) if (test.test(text)) return type;
  return 'room';
}

// Width along the hallway, depth away from it, in plan units (half a meter).
const SIZES = {
  hallway: [14, 5], bath: [8, 8], kitchen: [13, 11], dining: [16, 11], library: [17, 14], throne: [24, 26],
  ballroom: [26, 20], chapel: [16, 22], infirmary: [18, 12], training: [20, 16], tavern: [20, 15], study: [11, 10],
  storage: [8, 7], entrance: [14, 12], stairs: [7, 9], garden: [16, 12], music: [14, 12], living: [15, 12],
  nursery: [11, 9], bedroom: [11, 10], great: [22, 16], room: [11, 10], cell: [7, 8], class: [17, 16], smithy: [14, 12], shop: [14, 12],
};
const GRAND_ROOM = /\b(master|royal|lord'?s?|lady'?s?|king'?s?|queen'?s?|prince(ss)?'?s?|emperor'?s?|empress'?s?|duke'?s?|duchess'?s?|marquis|count'?s?|countess)\b/;
export function roomSize(name, kind = '') {
  const type = roomType(name, kind), [width, height] = SIZES[type];
  return type === 'bedroom' && GRAND_ROOM.test(fold(name)) ? { type, width: 15, height: 13 } : { type, width, height };
}

// How a room looks while the story has said nothing of it: a size of its own, picked steadily from
// its name, and a plain rectangle, unless its name or its building says otherwise. Rooms that would match in any world do: cells, bunk rooms
// and the numbered rooms of an inn.
const MATCHING = /\b(?:cells?|barracks?|bunk ?rooms?|dorm(?:itor(?:y|ies))?s?|guest rooms? \w{1,4}|rooms? \d{1,4}|cabins? \w{1,3})$/;
const NAMED_SHAPE = [['round', /\b(?:round|circular|rotunda|turret|domed?)\b/], ['corners', /\b(?:octagon(?:al)?|hexagon(?:al)?)\b/], ['triangle', /\btriangular\b/], ['l', /\bl[- ]shaped\b/]];
const ROUND_BUILDING = /\b(?:round ?tower|tower|turret|lighthouse|observatory|windmill|yurt|igloo)\b(?! (?:block|hotel|house|hall|inn))/, BAYS = new Set(['library', 'living', 'music', 'ballroom', 'study']);
function shapeOf(name, building, type, seed) {
  const said = NAMED_SHAPE.find(([, test]) => test.test(fold(name)))?.[0] ?? (ROUND_BUILDING.test(fold(building)) && !['bath', 'storage'].includes(type) ? 'round' : '');
  if (said) return { kind: said, ...(said === 'l' ? { at: 'far right' } : said === 'triangle' ? { at: 'far' } : {}) };
  // A chapel may have an apse, and now and then a grand house has a bay window.
  if (type === 'chapel') return seed >>> 13 & 1 ? { kind: 'alcove', at: 'far' } : null;
  return BAYS.has(type) && GRAND_BUILDING.test(fold(building)) && (seed >>> 13) % 6 === 0 ? { kind: 'bay', at: 'far' } : null;
}
export function roomLook(name, building = '', kind = '') {
  const { type, width, height } = roomSize(name, kind), same = MATCHING.test(fold(name)), seed = hashOf(`${fold(building)}/${same ? type : fold(name)}`);
  if (kind === 'hall' || type === 'stairs' || type === 'hallway') return { type, width, height, seed };
  const vary = bits => .86 + ((seed >>> bits) % 9) * .05, odd = !same && (seed >>> 9) % 5 === 0, w = Math.max(5, Math.round(width * vary(2) * (odd ? 1.2 : 1))), h = Math.max(5, Math.round(height * vary(5) * (odd ? .82 : 1)));
  const shape = same ? null : shapeOf(name, building, type, seed);
  return { type, width: w, height: h, seed, ...(shape ? { shape } : {}) };
}
export const typeSize = type => { const [width, height] = SIZES[type] || SIZES.room; return { type, width, height }; };

const floorIds = new Set(FLOOR_TYPES.map(item => item.id));
const STONE_BUILDING = /\b(castles?|keeps?|forts?|fortress|citadel|dungeons?|prisons?|jails?|temples?|church|cathedral|monaster(y|ies)|abbey|towers?|ruins?|crypts?|caves?|mines?|barracks|guild ?hall|catacombs?|sewers?|lair)\b/;
const GRAND_BUILDING = /\b(mansions?|manors?|palaces?|estates?|villas?|chateaux?|residence|embassy|consulate|hotel|museum|opera|theat(er|re)|academy)\b/;
// A room's chosen floor, or one that suits the room and the building.
export function floorFor(room, buildingName = '') {
  if (floorIds.has(room?.floor)) return room.floor;
  const building = fold(buildingName), stone = STONE_BUILDING.test(building), grand = GRAND_BUILDING.test(building);
  switch (room?.kind === 'hall' ? 'hallway' : roomType(nameIn(buildingName, room?.name))) {
    case 'hallway': case 'entrance': case 'great': return stone ? 'stone' : grand ? 'marble' : 'wood';
    case 'throne': case 'ballroom': return stone ? 'stone' : 'marble';
    case 'bath': case 'kitchen': case 'infirmary': case 'garden': return 'tile';
    case 'storage': case 'chapel': case 'cell': case 'smithy': return 'stone';
    case 'stairs': return stone ? 'stone' : 'wood';
    case 'bedroom': case 'nursery': return stone ? 'wood' : 'carpet';
    default: return 'wood';
  }
}

export function hashOf(text) {
  let hash = 2166136261;
  for (const letter of String(text)) { hash ^= letter.codePointAt(0); hash = Math.imul(hash, 16777619); }
  return hash >>> 0;
}
// Fabric colors for carpets, bedding, rugs and seats, picked steadily from a name.
export const FABRICS = Object.freeze(['#8B3A46', '#35548A', '#2F6A52', '#69458A', '#8A6634', '#2F6676', '#7B3F62']);
export const fabricFor = seed => FABRICS[hashOf(seed) % FABRICS.length];
// The color the story gives a thing: "wine-red carpet", "green sofa", "leather armchair".
const TOLD_COLORS = [['#8B3A46', 'red|crimson|scarlet|wine|burgundy|maroon|ruby|cherry'], ['#35548A', 'blue|navy|azure|sapphire|indigo|cobalt'], ['#2F6A52', 'green|emerald|olive|moss|jade'], ['#69458A', 'purple|violet|lavender|plum|lilac|mauve'], ['#2F6676', 'teal|turquoise|aqua|cyan'], ['#A4577E', 'pink|rose|magenta|fuchsia'], ['#A85A2C', 'orange|rust|copper|terracotta'], ['#B08A34', 'gold|golden|yellow|amber|mustard|ochre'], ['#C9BDA4', 'white|cream|ivory|beige|pale|linen'], ['#6E7480', 'gray|grey|silver|slate'], ['#3A3842', 'black|charcoal'], ['#7A4E31', 'brown|tan|leather|chocolate|chestnut']].map(([color, words]) => [color, new RegExp(`(?:^|[^\\p{L}])(?:${words})(?![\\p{L}])`, 'u')]);
export function colorTold(text) {
  const said = fold(text), found = TOLD_COLORS.map(([color, test]) => [said.search(test), color]).filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0]);
  return found[0]?.[1] ?? '';
}
const CLOTH = new Set(['rug', 'sofa', 'armchair', 'chair', 'stool', 'bench', 'chaise', 'throne', 'bed', 'fourposter', 'bunkbed', 'crib', 'bedroll', 'hammock', 'curtain', 'banner', 'tapestry']);
// By its name, or for what is made of cloth by the first words of its note ("green velvet").
export const toneOf = (item, seed) => colorTold(item.name) || CLOTH.has(item.type) && colorTold((item.note ?? '').split(/[,;]/u)[0]) || fabricFor(seed);

// Doors and windows on a room's four walls, its own and those of the rooms
// beside it, as offsets along that room's walls.
const EPS = 1e-6;
export function openingsAround(location, room) {
  const byId = new Map(location.rooms.map(item => [item.id, item])), result = [];
  for (const opening of location.openings || []) {
    const owner = byId.get(opening.roomId);
    if (!owner || levelOf(owner) !== levelOf(room)) continue;
    if (owner.id === room.id) { result.push({ type: opening.type, wall: opening.wall, offset: opening.offset, width: opening.width, ...(opening.note ? { note: opening.note } : {}) }); continue; }
    const horizontal = opening.wall === 'north' || opening.wall === 'south';
    const line = opening.wall === 'north' ? owner.y : opening.wall === 'south' ? owner.y + owner.height : opening.wall === 'west' ? owner.x : owner.x + owner.width;
    const start = (horizontal ? owner.x : owner.y) + opening.offset, end = start + opening.width;
    const walls = horizontal ? [['north', room.y], ['south', room.y + room.height]] : [['west', room.x], ['east', room.x + room.width]];
    for (const [wall, at] of walls) {
      if (Math.abs(at - line) > EPS) continue;
      const low = horizontal ? room.x : room.y, high = low + (horizontal ? room.width : room.height);
      const from = Math.max(start, low), to = Math.min(end, high);
      if (to - from > EPS) result.push({ type: opening.type, wall, offset: from - low, width: to - from });
    }
  }
  return result;
}

// Where a hallway goes on into another one there is no wall: nothing hangs or stands there.
export function jointsAround(location, room) {
  if (room.kind !== 'hall') return [];
  const low = side => side === 'north' || side === 'south' ? room.x : room.y, joints = [];
  for (const other of location.rooms) {
    if (other.id === room.id || other.kind !== 'hall' || levelOf(other) !== levelOf(room)) continue;
    const across = [Math.max(room.x, other.x), Math.min(room.x + room.width, other.x + other.width)], down = [Math.max(room.y, other.y), Math.min(room.y + room.height, other.y + other.height)];
    for (const [wall, meets, [from, to]] of [['north', other.y + other.height - room.y, across], ['south', room.y + room.height - other.y, across], ['west', other.x + other.width - room.x, down], ['east', room.x + room.width - other.x, down]]) if (Math.abs(meets) < .05 && to - from > .5) joints.push({ type: 'joint', wall, offset: from - low(wall), width: to - from });
  }
  return joints;
}

// Stretches of a room's wall that no other room touches: outside walls, where windows go.
export function outsideStretches(location, room, wall) {
  const horizontal = wall === 'north' || wall === 'south';
  const line = wall === 'north' ? room.y : wall === 'south' ? room.y + room.height : wall === 'west' ? room.x : room.x + room.width;
  const low = horizontal ? room.x : room.y, high = low + (horizontal ? room.width : room.height);
  const covered = [];
  for (const other of location.rooms) {
    if (other.id === room.id || levelOf(other) !== levelOf(room)) continue;
    const edges = horizontal ? [other.y, other.y + other.height] : [other.x, other.x + other.width];
    if (!edges.some(edge => Math.abs(edge - line) < EPS)) continue;
    const from = Math.max(low, horizontal ? other.x : other.y), to = Math.min(high, horizontal ? other.x + other.width : other.y + other.height);
    if (to - from > EPS) covered.push([from, to]);
  }
  covered.sort((a, b) => a[0] - b[0]);
  const free = [];
  let cursor = low;
  for (const [from, to] of covered) { if (from > cursor + EPS) free.push([cursor - low, from - low]); cursor = Math.max(cursor, to); }
  if (high > cursor + EPS) free.push([cursor - low, high - low]);
  return free;
}

// Windows along a room's outside walls, kept clear of its doors.
export function windowsFor(location, room, { hall = false } = {}) {
  const around = openingsAround(location, room), windows = [];
  const walls = hall ? (room.width >= room.height ? ['east', 'west'] : ['north', 'south']) : ['north', 'south', 'east', 'west'];
  for (const wall of walls) {
    const busy = around.filter(item => item.wall === wall);
    for (const [from, to] of outsideStretches(location, room, wall)) {
      const length = to - from;
      if (length < 3) continue;
      const count = hall || wall === 'east' || wall === 'west' ? 1 : Math.max(1, Math.min(3, Math.floor(length / 6))), size = length >= 5 ? 2 : 1.4;
      for (let index = 0; index < count; index++) {
        const middle = from + length * (index + .5) / count, offset = Math.round((middle - size / 2) * 20) / 20;
        if (busy.some(item => offset < item.offset + item.width + .4 && offset + size > item.offset - .4)) continue;
        busy.push({ offset, width: size });
        windows.push({ type: 'window', wall, offset, width: size });
      }
    }
  }
  return windows;
}

// ---- Furniture ---------------------------------------------------------------

// Furniture keeps off the walls. The back (north) wall shows its face over the
// floor, so low pieces start below it; tall ones stand against it, and what hangs
// on a wall is on that face.
const INSET = .4, BACK = 1.4, TALL_BACK = 1, HANG_BACK = .4, HANG_INSET = .3, GAP = .2;
const TALL = { has: type => !!pieceOf(type).tall }, HANGS = { has: type => pieceOf(type).where === 'hang' }, SMALL = { has: type => pieceOf(type).where === 'top' };
// What makes a room what it is: when the first one doesn't fit its own wall,
// any other wall will do.
const ESSENTIAL = new Set(['bed', 'fourposter', 'bunkbed', 'stove', 'sink', 'bath', 'piano', 'desk', 'counter', 'bookshelf']);
const LABELS = Object.fromEntries(PIECES.map(item => [item.id, item.label]));
const TURN = { north: 0, east: 90, south: 180, west: 270 };
export { OPPOSITE };
const SIDE = { north: { left: 'west', right: 'east' }, south: { left: 'east', right: 'west' }, east: { left: 'north', right: 'south' }, west: { left: 'south', right: 'north' } };
const r2 = value => Math.round(value * 100) / 100;
const overlap = (a, b, gap) => a.x < b.x + b.width + gap - EPS && a.x + a.width + gap > b.x + EPS && a.y < b.y + b.height + gap - EPS && a.y + a.height + gap > b.y + EPS;

// The floor a piece is used from: before a cupboard, a hearth or a bath, on both sides of a bed.
const USED = { bath: 1.4, toilet: 1, sink: 1, stove: 1.3, counter: 1, fireplace: 1.6, forge: 1.8, wardrobe: 1.1, cabinet: 1, dresser: 1, bookshelf: 1, displaycase: 1, vanity: 1.2, workbench: 1.1, altar: 1.6, throne: 2, chest: .7, winerack: 1, weaponrack: 1, blackboard: 1.6, whiteboard: 1.4, fridge: 1.1, washer: 1, piano: 1.4, sofa: .8, armchair: .6, bench: .7, chaise: .6, stairs: 1.4 };
const SEAT = new Set(['sofa', 'armchair', 'chair', 'stool', 'bench', 'chaise', 'cushion', 'throne']), BEDS = new Set(['bed', 'fourposter', 'bunkbed']);
export function usedFrom({ type, x, y, width, height, rotation = 0 }) {
  if (BEDS.has(type)) {
    const upright = rotation % 180 === 0, from = 1.6, side = 1;
    return upright ? [{ x: x - side, y: rotation ? y : y + from, width: side, height: height - from }, { x: x + width, y: rotation ? y : y + from, width: side, height: height - from }]
      : [{ x: rotation === 270 ? x + from : x, y: y - side, width: width - from, height: side }, { x: rotation === 270 ? x + from : x, y: y + height, width: width - from, height: side }];
  }
  const deep = USED[type];
  if (!deep) return [];
  return [rotation === 0 ? { x, y: y + height, width, height: deep } : rotation === 180 ? { x, y: y - deep, width, height: deep } : rotation === 90 ? { x: x - deep, y, width: deep, height } : { x: x + width, y, width: deep, height }];
}

// Places furniture in a frame that faces the far wall (opposite the main door):
// u runs left to right along that wall, v away from it toward the door.
const RINGS = Array.from({ length: 17 * 17 }, (_, n) => [n % 17 - 8, Math.floor(n / 17) - 8]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || Math.abs(a[0]) - Math.abs(b[0]));
// fixed: pieces that stand there already, in the room's own coordinates.
export function placer(room, far, around, limit, fixed = [], { flip = false, swap = type => type } = {}) {
  const W = room.width, H = room.height, sideways = far === 'east' || far === 'west';
  const LW = sideways ? H : W, LD = sideways ? W : H;
  const toRoom = (u, v, a, b) => far === 'north' ? { x: u, y: v, width: a, height: b }
    : far === 'south' ? { x: W - u - a, y: H - v - b, width: a, height: b }
    : far === 'east' ? { x: W - v - b, y: u, width: b, height: a }
    : { x: v, y: H - u - a, width: b, height: a };
  const zones = around.map(item => {
    const deep = item.type === 'door' ? item.width + .5 : item.type === 'joint' ? 2.2 : 1.1, from = item.offset - (item.type === 'door' ? .3 : 0), size = item.width + (item.type === 'door' ? .6 : 0);
    const zone = item.wall === 'north' ? { x: from, y: 0, width: size, height: deep } : item.wall === 'south' ? { x: from, y: H - deep, width: size, height: deep }
      : item.wall === 'west' ? { x: 0, y: from, width: deep, height: size } : { x: W - deep, y: from, width: deep, height: size };
    return { ...zone, door: item.type !== 'window' };
  });
  // From the room's own coordinates to the frame's.
  const toFrame = item => far === 'north' ? { u: item.x, v: item.y, a: item.width, b: item.height } : far === 'south' ? { u: W - item.x - item.width, v: H - item.y - item.height, a: item.width, b: item.height }
    : far === 'east' ? { u: item.y, v: W - item.x - item.width, a: item.height, b: item.width } : { u: H - item.y - item.height, v: item.x, a: item.height, b: item.width };
  const items = fixed.map(item => ({ ...item, fixed: true, turn: ((item.rotation || 0) - TURN[far] + 720) % 360, local: toFrame(item) }));
  // The floor people walk on: nothing new may cut a part of it off.
  const ground = groundOf(room, around.filter(item => item.type !== 'window'));
  for (const item of items) if (isObstacle(item.type)) ground.add(item);
  const back = type => HANGS.has(type) ? HANG_BACK : TALL.has(type) || room.kind === 'hall' ? TALL_BACK : BACK;
  const shaped = cutsOf(room).length > 0, slanted = ['round', 'corners', 'bay', 'triangle'].includes(room.shape?.kind);
  // Clearance from the wall on a side of the frame.
  const inset = (type, side) => (side === 'far' ? far : side === 'near' ? OPPOSITE[far] : SIDE[far][side]) === 'north' ? back(type) : HANGS.has(type) ? HANG_INSET : INSET;
  // Rugs lie under everything, pictures hang over what stands below them, and a cup stands on the table (mate).
  const layer = type => HANGS.has(type) ? 'hang' : WALKABLE_FURNITURE.has(type) ? type === 'rug' ? 'rug' : 'flat' : SMALL.has(type) ? 'small' : 'solid';
  // Whether a piece would stand where another one is used from, or have no room before itself.
  const inWay = (rect, type, turned) => {
    if (HANGS.has(type) || pieceOf(type).flat) return false;
    const own = usedFrom({ type, ...rect, rotation: turned }), light = SEAT.has(type) || type === 'table' || type === 'nightstand';
    return items.some(item => item !== api.ignore && !(light && SEAT.has(item.type)) && usedFrom(item).some(zone => overlap(zone, rect, 0)))
      || own.some(zone => items.some(item => item !== api.ignore && layer(item.type) === 'solid' && !SEAT.has(item.type) && !(SEAT.has(type) && item.type === 'table') && overlap(item, zone, 0)));
  };
  const free = (rect, type, mate) => {
    if (!(rect.x >= -EPS && rect.y >= (mate && SMALL.has(type) ? .4 : back(type)) - EPS && rect.x + rect.width <= W + EPS && rect.y + rect.height <= H + EPS) || shaped && !boxInShape(room, rect, HANGS.has(type) ? .1 : .25)) return false;
    const own = layer(type);
    if (own === 'hang') return items.every(item => layer(item.type) !== 'hang' || !overlap(item, rect, .1)) && zones.every(zone => !overlap(zone, rect, 0));
    // Broken things lie on the open floor, never across a sofa.
    if (own === 'rug' || own === 'flat') return items.every(item => layer(item.type) !== own && !((type === 'debris' || type === 'clothes' && !mate) && layer(item.type) === 'solid') || !overlap(item, rect, 0)) && (type === 'rug' || type === 'debris' || zones.every(zone => !zone.door || !overlap(zone, rect, 0)));
    return items.every(item => item === mate || !['solid', 'small'].includes(layer(item.type)) || mate && own === 'small' && layer(item.type) === 'solid' && item !== mate && !overlap(item, rect, 0) || !overlap(item, rect, own === 'small' ? .05 : GAP))
      && zones.every(zone => mate && own === 'small' || !(zone.door || TALL.has(type)) || !overlap(zone, rect, 0));
  };
  // `mate` is the table a chair is pushed up to.
  function at(type, w, d, u, v, turn, name, mate) {
    if (items.length >= limit) return null;
    const side = turn % 180 !== 0, a = side ? d : w, b = side ? w : d;
    // flip: the whole arrangement seen in a mirror.
    if (flip && side) turn = (turn + 180) % 360;
    if (!name) type = swap(type);
    const rect = toRoom(r2(flip ? LW - u - a : u), r2(v), a, b);
    rect.x = r2(rect.x); rect.y = r2(rect.y);
    if (!free(rect, type, mate) || api.clear && !mate && inWay(rect, type, (turn + TURN[far]) % 360)) return null;
    const solid = isObstacle(type);
    if (solid && !mate && type !== 'stairs' && !ground.leavesWay(rect, api.loose)) return null;
    const item = { type, name: name || LABELS[type], ...rect, width: r2(rect.width), height: r2(rect.height), rotation: (turn + TURN[far]) % 360, turn: turn % 360, local: { u, v, a, b } };
    items.push(item);
    if (solid) ground.add(rect);
    return item;
  }
  // Tries the preferred spot, then steps either way along the line.
  function slide(type, w, d, turn, name, fixed, along, preferred, low, high) {
    if (high < low - EPS) return null;
    const start = Math.round(preferred * 4) / 4, steps = type === 'plant' ? 4 : Math.ceil((high - low) / .25) + 1; // a plant that has lost its corner is left out
    for (let step = 0; step <= steps; step++) for (const sign of step ? [1, -1] : [1]) {
      const spot = Math.min(high, Math.max(low, start + sign * step * .25));
      const item = along === 'u' ? at(type, w, d, spot, fixed, turn, name) : at(type, w, d, fixed, spot, turn, name);
      if (item) return item;
    }
    return null;
  }
  const api = {
    // tidy: only right at the walls, never a step into the room.
    // clear: keep the space free that beds, baths, cupboards and hearths are used from. ignore: but not of this one.
    LW, LD, far, items, inset, tidy: false, clear: false, ignore: null,
    // Against a wall, its back to it, centered at `share` of the wall's length.
    wall(type, w, d, where, share = .5, name) {
      const close = (...place) => { api.tidy = true; const item = api.against(...place); api.tidy = false; return item; };
      const item = close(type, w, d, where, share, name);
      if (item || !ESSENTIAL.has(type) || items.some(other => other.type === type)) return item;
      for (const side of ['far', 'left', 'right', 'near']) { const other = side !== where && close(type, w, d, side, .5, name); if (other) return other; }
      if (api.clear) { api.clear = false; const cramped = close(type, w, d, where, share, name); api.clear = true; if (cramped) return cramped; }
      return slanted ? api.against(type, w, d, where, share, name) : null;
    },
    against(type, w, d, where, share, name, away = 0) {
      const [low, high] = where === 'far' || where === 'near' ? [inset(type, 'left'), LW - inset(type, 'right') - w] : [inset(type, 'far'), LD - inset(type, 'near') - w];
      // Before a slanted or rounded wall a piece stands a little further into the room.
      for (const into of away ? [away] : slanted && !HANGS.has(type) ? api.tidy ? [0, .3, .6] : [0, .3, .6, 1.2, 1.8, 2.6] : [0]) {
        const item = where === 'far' ? slide(type, w, d, 0, name, inset(type, 'far') + into, 'u', share * LW - w / 2, low, high)
          : where === 'near' ? slide(type, w, d, 180, name, LD - inset(type, 'near') - d - into, 'u', share * LW - w / 2, low, high)
          : where === 'left' ? slide(type, w, d, 270, name, inset(type, 'left') + into, 'v', share * LD - w / 2, low, high)
          : slide(type, w, d, 90, name, LW - inset(type, 'right') - d - into, 'v', share * LD - w / 2, low, high);
        if (item) return item;
      }
      return null;
    },
    // Free-standing, near the point (cu, cv) given as shares of the room.
    center(type, w, d, cu = .5, cv = .5, turn = 0, name) {
      const side = turn % 180 !== 0, a = side ? d : w, b = side ? w : d;
      const u0 = cu * LW - a / 2, v0 = cv * LD - b / 2, edge = WALKABLE_FURNITURE.has(type) ? .2 : INSET;
      for (const [i, j] of RINGS) {
        const u = u0 + i * .5, v = v0 + j * .5;
        if (u < edge - EPS || v < edge - EPS || u + a > LW - edge + EPS || v + b > LD - edge + EPS) continue;
        const item = at(type, w, d, u, v, turn, name);
        if (item) return item;
      }
      return null;
    },
    // Seats around a table or desk: `sides` from far, near, left, right.
    around(table, sides, count = 1, type = 'chair', size = 1.3) {
      if (!table) return;
      const { u, v, a, b } = table.local, tuck = type === 'chair' ? .2 : -.1;
      for (const side of sides) {
        const along = side === 'far' || side === 'near' ? a : b, n = Math.max(1, Math.min(count, Math.floor(along / (size + .5))));
        for (let index = 0; index < n; index++) {
          const middle = (along * (index + .5)) / n - size / 2;
          if (side === 'far') at(type, size, size, u + middle, v - size + tuck, 0, undefined, table);
          else if (side === 'near') at(type, size, size, u + middle, v + b - tuck, 180, undefined, table);
          else if (side === 'left') at(type, size, size, u - size + tuck, v + middle, 270, undefined, table);
          else at(type, size, size, u + a - tuck, v + middle, 90, undefined, table);
        }
      }
    },
    beside(item, type, w, d, gapSize = .35) {
      if (!item) return;
      const { u, v } = item.local;
      at(type, w, d, u - w - gapSize, v, 0);
      at(type, w, d, u + item.local.a + gapSize, v, 0);
    },
    put: at,
    // Takes a piece away again.
    take(item) { items.splice(items.indexOf(item), 1); ground.clear(); for (const one of items) if (isObstacle(one.type)) ground.add(one); },
  };
  return api;
}

// Furniture layouts by room purpose, most important pieces first so small
// rooms keep the essentials.
const FURNISH = {
  bedroom(p, { grand }) {
    const bed = p.wall('bed', grand && p.LW >= 11 ? 4.6 : p.LW >= 9 ? 4 : p.LW >= 7 ? 3.2 : 2.6, Math.min(5.2, Math.max(3.6, p.LD - 2.7)), 'far', p.LW >= 11 ? .5 : p.LW >= 7 ? .42 : .9);
    if (bed) {
      p.beside(bed, 'nightstand', 1.3, 1.3);
      p.put('rug', Math.min(p.LW - 2, bed.local.a + 2.4), 3, bed.local.u - 1.2, bed.local.v + bed.local.b - 1.4, 0);
    }
    const desk = p.wall('desk', 3.4, 1.8, 'right', .5);
    p.around(desk, ['left'], 1);
    if (!p.wall('wardrobe', 4, 1.6, 'left', .6)) p.wall('wardrobe', 4, 1.6, 'near', .75);
    p.wall('cabinet', 3, 1.3, 'near', .8, 'Dresser');
    p.wall('plant', 1.3, 1.3, 'near', .95);
    if (grand && p.LD >= 10) p.center('armchair', 2, 2, .25, .78, 0);
  },
  nursery(p) {
    p.wall('bed', 2.8, 4.4, 'far', .3);
    p.center('rug', 4, 3, .55, .55);
    p.wall('crate', 2, 1.4, 'right', .4, 'Toy chest');
    p.center('armchair', 2, 2, .75, .7);
    p.wall('plant', 1.2, 1.2, 'far', .97);
  },
  kitchen(p) {
    p.wall('stove', 2.4, 1.8, 'far', .5);
    p.wall('sink', 2.2, 1.8, 'far', .25);
    p.wall('counter', 3, 1.8, 'far', .8);
    p.wall('counter', 3, 1.8, 'far', .08);
    const table = p.center('table', 4.4, 2.6, .5, .6);
    p.around(table, ['far', 'near'], 2);
    p.wall('cabinet', 3.4, 1.4, 'left', .45, 'Pantry shelf');
    p.wall('barrel', 1.5, 1.5, 'right', .2);
    p.wall('crate', 1.6, 1.6, 'right', .5);
  },
  library(p) {
    for (const share of [.2, .5, .8]) p.wall('bookshelf', 4, 1.3, 'left', share);
    for (const share of [.2, .5, .8]) p.wall('bookshelf', 4, 1.3, 'right', share);
    const desk = p.center('desk', 4, 2, .5, .38);
    p.around(desk, ['far'], 1);
    const rug = p.center('rug', 6.6, 3.6, .5, .74);
    if (rug) {
      p.put('armchair', 2, 2, rug.local.u + .2, rug.local.v + .8, 270);
      p.put('armchair', 2, 2, rug.local.u + rug.local.a - 2.2, rug.local.v + .8, 90);
      p.center('table', 1.4, 1.4, (rug.local.u + rug.local.a / 2) / p.LW, (rug.local.v + rug.local.b / 2) / p.LD, 0, 'Side table');
    }
    p.wall('bookshelf', 4, 1.3, 'far', .15);
    p.wall('bookshelf', 4, 1.3, 'far', .85);
    p.wall('plant', 1.3, 1.3, 'near', .95);
  },
  study(p) {
    const desk = p.center('desk', 4, 2, .5, Math.min(.5, 4.4 / p.LD));
    p.around(desk, ['far'], 1, 'armchair', 1.7);
    if (!p.items.some(item => item.type === 'armchair')) p.around(desk, ['far'], 1); // a plain chair where the room is shallow
    p.wall('bookshelf', 4, 1.3, 'left', .35);
    p.wall('bookshelf', 4, 1.3, 'right', .35);
    p.center('rug', 4.6, 3, .5, .72);
    p.center('armchair', 1.9, 1.9, .5, .8, 180);
    p.wall('cabinet', 2.4, 1.3, 'near', .85);
    p.wall('plant', 1.3, 1.3, 'far', .95);
  },
  dining(p) {
    const length = Math.max(4, Math.min(12, p.LW - 6)), table = p.center('table', length, 3, .5, .52, 0, 'Dining table');
    p.around(table, ['far', 'near'], Math.floor(length / 1.9));
    p.around(table, ['left', 'right'], 1);
    p.wall('fireplace', 3.4, 1.4, 'far', .5);
    p.wall('cabinet', 3.4, 1.4, 'left', .5, 'Sideboard');
    p.wall('plant', 1.4, 1.4, 'far', .04);
    p.wall('plant', 1.4, 1.4, 'far', .96);
  },
  living(p, { grand }) {
    p.wall('fireplace', 3.6, 1.4, 'far', .5);
    const rug = p.center('rug', Math.min(6.4, p.LW - 3), Math.min(4.6, p.LD - 4), .5, .56);
    const middle = rug ? (rug.local.u + rug.local.a / 2) / p.LW : .5;
    p.center('sofa', 4.8, 2.1, middle, .8, 180);
    if (rug) {
      p.put('armchair', 2, 2, rug.local.u - .4, rug.local.v + .4, 270);
      p.put('armchair', 2, 2, rug.local.u + rug.local.a - 1.6, rug.local.v + .4, 90);
    }
    p.center('table', 2.4, 1.5, middle, .58, 0, 'Low table');
    p.wall('bookshelf', 4, 1.3, 'left', .5);
    if (grand) p.wall('piano', 3.6, 4, 'right', .3);
    else p.wall('cabinet', 3, 1.3, 'right', .4);
    p.wall('plant', 1.4, 1.4, 'far', .04);
    p.wall('plant', 1.4, 1.4, 'far', .96);
  },
  bath(p) {
    const tub = p.wall('bath', Math.min(4.4, p.LD - 2.4), 2.4, 'left', .4);
    p.wall('sink', 1.8, 1.3, 'far', .78);
    p.wall('toilet', 1.1, 1.5, 'near', .06);
    p.wall('cabinet', 1.8, 1.1, 'right', .7, 'Linen cabinet');
    // The mat lies where one steps out of the tub.
    if (tub) p.put('rug', 1.4, 2.2, tub.local.u < p.LW / 2 ? tub.local.u + tub.local.a + .15 : tub.local.u - 1.55, tub.local.v + tub.local.b / 2 - 1.1, 0, 'Bath mat');
  },
  storage(p) {
    p.wall('cabinet', 3.6, 1.3, 'far', .3, 'Shelves');
    p.wall('cabinet', 3.6, 1.3, 'left', .5, 'Shelves');
    p.wall('barrel', 1.6, 1.6, 'far', .85);
    p.wall('barrel', 1.6, 1.6, 'right', .3);
    p.center('crate', 1.8, 1.8, .45, .55);
    p.center('crate', 1.5, 1.5, .62, .62);
    p.wall('crate', 1.6, 1.6, 'right', .7);
  },
  ballroom(p) {
    p.center('rug', Math.max(4, p.LW - 7), Math.max(3, p.LD - 7), .5, .5);
    p.wall('fireplace', 4, 1.5, 'far', .5);
    for (const share of [.03, .97]) { p.wall('plant', 1.5, 1.5, 'far', share); p.wall('plant', 1.5, 1.5, 'near', share); }
    for (const share of [.3, .7]) { p.wall('bench', 4, 1.2, 'left', share); p.wall('bench', 4, 1.2, 'right', share); }
    p.wall('piano', 3.6, 4, 'far', .15);
  },
  great(p) { FURNISH.ballroom(p); if (p.LW >= 18) for (const cv of [.28, .72]) for (const cu of [.2, .8]) p.center('pillar', 1.4, 1.4, cu, cv); },
  cell(p) {
    p.wall('bed', 2.1, 4.2, 'far', .02, 'Cot');
    p.wall('stool', .9, .9, 'right', .3);
    p.wall('basket', 1, 1, 'far', .97, 'Bucket');
    p.center('debris', 2, 1.5, .62, .62, 0, 'Straw');
  },
  class(p) {
    p.wall('blackboard', 5, .4, 'far', .5, 'Blackboard');
    p.center('desk', 3, 1.5, .3, 3.3 / p.LD, 180, 'Teacher\'s desk');
    const columns = Math.max(2, Math.min(5, Math.floor((p.LW - 2) / 2.9))), rows = Math.max(1, Math.min(4, Math.floor((p.LD - 6.4) / 2.5)));
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) p.around(p.center('desk', 1.7, 1, (column + .5) / columns * .86 + .07, (6 + row * 2.5) / p.LD, 0, 'Desk'), ['near'], 1, 'chair', 1);
    p.wall('cabinet', 3, 1.1, 'near', .85, 'Lockers');
    p.wall('bookshelf', 3, 1, 'left', .95);
  },
  smithy(p) {
    p.wall('forge', 3.6, 2.4, 'far', .5);
    p.center('anvil', 1.6, .9, .5, 5 / p.LD);
    p.wall('workbench', 4, 1.6, 'left', .35);
    p.wall('weaponrack', 3.4, .9, 'right', .35);
    p.wall('barrel', 1.4, 1.4, 'far', .9, 'Quenching barrel');
    p.wall('sacks', 1.8, 1.4, 'far', .1, 'Coal');
    p.wall('crate', 1.6, 1.4, 'left', .85, 'Iron bars crate');
    p.wall('armorstand', 1.3, 1.1, 'right', .8);
  },
  shop(p) {
    p.wall('counter', Math.min(6, p.LW * .5), 1.4, 'left', .4, 'Sales counter');
    for (const share of [.25, .75]) p.wall('cabinet', 3.4, 1.1, 'far', share, 'Goods shelf');
    for (const share of [.3, .75]) p.wall('displaycase', 2.6, 1.1, 'right', share);
    p.center('table', 3, 1.8, .55, .55, 0, 'Display table');
    p.wall('crate', 1.4, 1.2, 'near', .9); p.wall('barrel', 1.3, 1.3, 'near', .1); p.wall('plant', 1.2, 1.2, 'far', .02);
  },
  throne(p) {
    p.center('rug', 2.6, Math.max(3, p.LD - 3), .5, .55, 0, 'Carpet');
    p.wall('throne', 2.4, 2.4, 'far', .5, 'Throne');
    p.wall('plant', 1.5, 1.5, 'far', .36);
    p.wall('plant', 1.5, 1.5, 'far', .64);
    if (p.LW >= 16) for (const cv of [.3, .55, .8]) for (const cu of [.24, .76]) p.center('pillar', 1.4, 1.4, cu, cv);
    for (const share of [.35, .7]) { p.wall('bench', 4, 1.2, 'left', share); p.wall('bench', 4, 1.2, 'right', share); }
  },
  chapel(p) {
    p.wall('table', 4, 1.6, 'far', .5, 'Altar');
    p.center('rug', 2.2, Math.max(3, p.LD - 4), .5, .58, 0, 'Aisle runner');
    const from = p.inset('bench', 'left') + .2, to = p.LW - p.inset('bench', 'right') - .2, pew = Math.max(2.4, Math.min(p.LW / 2 - 1.7 - from, to - p.LW / 2 - 1.7));
    for (let v = 4.4; v + 1.2 < p.LD - 2; v += 2.6) {
      p.put('bench', pew, 1.2, p.LW / 2 - 1.7 - pew, v, 180, 'Pew');
      p.put('bench', pew, 1.2, p.LW / 2 + 1.7, v, 180, 'Pew');
    }
    p.wall('plant', 1.3, 1.3, 'far', .2);
    p.wall('plant', 1.3, 1.3, 'far', .8);
  },
  infirmary(p) {
    for (const share of [.15, .5, .85]) p.wall('bed', 2.8, 5, 'far', share, 'Cot');
    p.wall('cabinet', 3, 1.3, 'left', .7, 'Medicine cabinet');
    p.wall('sink', 2, 1.4, 'right', .7);
    p.center('table', 2.4, 1.6, .5, .78, 0, 'Work table');
  },
  training(p) {
    p.center('rug', Math.max(4, p.LW - 6), Math.max(3, p.LD - 6), .5, .5, 0, 'Training mat');
    p.wall('cabinet', 4, 1.2, 'left', .4, 'Weapon rack');
    p.wall('cabinet', 4, 1.2, 'right', .4, 'Weapon rack');
    p.wall('bench', 4, 1.2, 'far', .5);
    p.wall('barrel', 1.5, 1.5, 'far', .95);
  },
  tavern(p) {
    // Room behind the bar for whoever serves there; against the wall where the room is shallow.
    const long = Math.min(8, p.LW * .5), served = p.LD >= 11 && p.put('counter', long, 1.6, (p.LW - long) / 2, p.far === 'north' ? 3.2 : 2.2, 0, 'Bar counter'), bar = served || p.wall('counter', long, 1.8, 'far', .5, 'Bar counter');
    p.wall('barrel', 1.6, 1.6, 'far', .05);
    p.wall('barrel', 1.6, 1.6, 'far', .95);
    p.wall('fireplace', 3.4, 1.4, 'right', served ? .28 : .45);
    const rows = served ? [[.19, .6], [.5, .6], [.81, .62], [.38, .86], [.7, .86]] : [[.25, .5], [.55, .55], [.8, .5], [.35, .8], [.7, .82]];
    for (const [cu, cv] of rows) {
      const table = p.center('table', 2.4, 2.4, cu, cv, 0);
      p.around(table, served ? ['left', 'right'] : ['far', 'near'], 1);
    }
    if (!bar) p.center('counter', 4, 1.6, .5, .3, 0, 'Bar counter');
  },
  entrance(p, { floors }) {
    // A house of one floor has no staircase.
    if (floors) p.wall('stairs', 6, 3.4, 'left', .45, 'Staircase');
    p.center('rug', 4, 3, .58, .55);
    p.wall('bench', 3, 1.2, 'right', .4);
    p.wall('cabinet', 2.4, 1.2, 'far', .6, 'Console table');
    p.wall('plant', 1.4, 1.4, 'far', .96);
    p.wall('plant', 1.4, 1.4, 'right', .9);
  },
  stairs(p, { bay, doorway }) {
    // A stair bay beside a hallway is all staircase, with a step clear in front, or beside its doorway.
    if (bay) { p.put('stairs', p.LW - (doorway ? 1.5 : .9), p.LD - 2.1, .45, 1.5, 0, 'Staircase'); return; }
    p.wall('stairs', Math.min(3.6, p.LW - 2), Math.max(3, p.LD - 4.6), 'far', .5, 'Staircase'); p.wall('plant', 1.2, 1.2, 'near', .1);
  },
  garden(p) {
    for (const share of [.1, .5, .9]) p.wall('plant', 1.7, 1.7, 'far', share);
    for (const share of [.3, .7]) { p.wall('plant', 1.5, 1.5, 'left', share); p.wall('plant', 1.5, 1.5, 'right', share); }
    const table = p.center('table', 2.4, 2.4, .5, .55);
    p.around(table, ['left', 'right'], 1);
    p.wall('bench', 3.4, 1.2, 'near', .25);
  },
  music(p) {
    p.wall('piano', 3.6, 4, 'far', .3);
    p.center('rug', 4.6, 3.4, .55, .6);
    p.center('armchair', 2, 2, .7, .52, 180);
    p.center('chair', 1.3, 1.3, .4, .62, 180);
    p.wall('bookshelf', 3.6, 1.2, 'right', .45, 'Music shelf');
    p.wall('plant', 1.3, 1.3, 'far', .95);
  },
  hallway(p) {
    p.center('rug', Math.max(2, p.LW - 2.4), 1.4, .5, p.far === 'north' ? .6 : .5, 0, 'Runner');
  },
  room(p) {
    const table = p.center('table', 3.4, 2.4, .5, .55);
    if (table) p.put('rug', table.local.a + 2.4, table.local.b + 2.4, table.local.u - 1.2, table.local.v - 1.2, 0);
    p.around(table, ['far', 'near'], 1);
    p.wall('cabinet', 3, 1.3, 'far', .5);
    p.wall('bookshelf', 3.6, 1.2, 'left', .4);
    p.wall('plant', 1.3, 1.3, 'far', .95);
  },
};

// The wall a room's main door is on; furniture faces away from it.
export function doorWall(around, room) {
  const door = around.find(item => item.type === 'door');
  if (door) return door.wall;
  return room.width >= room.height ? 'south' : 'east';
}

// Furniture for one room: { type, name, x, y, width, height, rotation } records
// in the room's own coordinates, without ids. `limit` caps how many.
export function furnishRoom(location, room, limit = 12) {
  if (limit <= 0 || room.width < 3 || room.height < 3) return [];
  const type = roomType(nameIn(location.name, room.name), room.kind), hall = type === 'hallway', bay = type === 'stairs' && room.kind === 'hall', around = [...openingsAround(location, room), ...bay ? [] : jointsAround(location, room)];
  if (room.unexplored) return [];
  // A hallway's frame runs along its length; other rooms face away from the door.
  const far = bay ? 'north' : hall ? (room.width >= room.height ? 'north' : 'west') : OPPOSITE[doorWall(around, room)];
  const look = roomLook(nameIn(location.name, room.name), location.name, room.kind), seed = look.seed, dorm = /\b(?:barracks?|bunk ?rooms?|dorm(?:itor(?:y|ies))?s?)\b/.test(fold(room.name));
  const SWAPS = { bed: dorm ? ['bunkbed'] : GRAND_ROOM.test(fold(room.name)) ? ['fourposter'] : ['bed'], plant: ['plant', 'plant', 'vase', 'lamp'], chair: type === 'tavern' || type === 'kitchen' ? ['chair', 'stool'] : ['chair'], wardrobe: ['wardrobe', 'wardrobe', 'dresser'], cabinet: ['cabinet', 'dresser', 'displaycase'] };
  const doorway = bay && around.some(item => item.type === 'door' && item.wall === 'east'), p = placer(room, far, doorway ? around.filter(item => item.type !== 'door') : around, limit, [], { flip: !hall && !bay && !!(seed >>> 19 & 1), swap: one => SWAPS[one]?.[(seed >>> 21) % SWAPS[one].length] ?? one });
  p.clear = !bay;
  (FURNISH[type] || FURNISH.room)(p, { bay, doorway, floors: levelsOf(location).length > 1, grand: GRAND_ROOM.test(fold(room.name)) || GRAND_BUILDING.test(fold(location.name)) });
  // Rugs first so they are drawn under everything else.
  return [...p.items.filter(item => WALKABLE_FURNITURE.has(item.type)), ...p.items.filter(item => !WALKABLE_FURNITURE.has(item.type))]
    .map(({ local, turn, ...item }) => item);
}
