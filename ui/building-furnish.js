// What a room is for, how big it is, its floor, and the furniture a sketched
// building gets. Pure: reads names and geometry, returns new records.
import { FLOOR_TYPES, WALKABLE_FURNITURE, levelOf } from './building-model.js';

const fold = text => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’`´]/g, "'");

// Checked in order: the first match names the room's purpose.
const ROOM_TYPES = [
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
  ['bedroom', /\b(bed ?rooms?|bed ?chambers?|chambers?|guest rooms?|quarters|suites?|dorm(itor(y|ies))?s?|bunk ?rooms?|cells?|sleeping|boudoir|loft)\b|\w's (room|bedroom)\b|\b(?:your|my|our|his|her|their|hotel|motel|rented|spare) rooms?\b/],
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

// Width along the hallway, depth away from it, in plan units (about half a metre).
const SIZES = {
  hallway: [12, 5], bath: [7, 8], kitchen: [12, 10], dining: [14, 10], library: [14, 12], throne: [16, 14],
  ballroom: [18, 14], chapel: [12, 14], infirmary: [13, 10], training: [14, 12], tavern: [16, 12], study: [10, 9],
  storage: [8, 7], entrance: [10, 10], stairs: [7, 9], garden: [12, 10], music: [12, 10], living: [13, 10],
  nursery: [9, 8], bedroom: [10, 9], great: [16, 12], room: [10, 9],
};
const GRAND_ROOM = /\b(master|royal|lord'?s?|lady'?s?|king'?s?|queen'?s?|prince(ss)?'?s?|emperor'?s?|empress'?s?|duke'?s?|duchess'?s?|marquis|count'?s?|countess)\b/;
export function roomSize(name, kind = '') {
  const type = roomType(name, kind), [width, height] = SIZES[type];
  return type === 'bedroom' && GRAND_ROOM.test(fold(name)) ? { type, width: 12, height: 10 } : { type, width, height };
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
    case 'storage': case 'chapel': return 'stone';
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

// Doors and windows on a room's four walls, its own and those of the rooms
// beside it, as offsets along that room's walls.
const EPS = 1e-6;
export function openingsAround(location, room) {
  const byId = new Map(location.rooms.map(item => [item.id, item])), result = [];
  for (const opening of location.openings || []) {
    const owner = byId.get(opening.roomId);
    if (!owner || levelOf(owner) !== levelOf(room)) continue;
    if (owner.id === room.id) { result.push({ type: opening.type, wall: opening.wall, offset: opening.offset, width: opening.width }); continue; }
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
// floor, so low pieces start below it; tall ones stand against it.
const INSET = .45, BACK = 1.5, TALL_BACK = 1, GAP = .3;
const TALL = new Set(['bookshelf', 'wardrobe', 'cabinet', 'fireplace', 'stove']);
// What makes a room what it is: when the first one doesn't fit its own wall,
// any other wall will do.
const ESSENTIAL = new Set(['bed', 'stove', 'sink', 'bath', 'piano', 'desk', 'counter', 'bookshelf']);
const LABELS = { sofa: 'Sofa', bed: 'Bed', table: 'Table', chair: 'Chair', cabinet: 'Cabinet', desk: 'Desk', counter: 'Counter', plant: 'Plant', stairs: 'Stairs', armchair: 'Armchair', bookshelf: 'Bookshelf', wardrobe: 'Wardrobe', nightstand: 'Nightstand', stove: 'Stove', sink: 'Sink', bath: 'Bath', fireplace: 'Fireplace', rug: 'Rug', bench: 'Bench', piano: 'Piano', barrel: 'Barrel', crate: 'Crate' };
const TURN = { north: 0, east: 90, south: 180, west: 270 };
const OPPOSITE = { north: 'south', south: 'north', east: 'west', west: 'east' };
const SIDE = { north: { left: 'west', right: 'east' }, south: { left: 'east', right: 'west' }, east: { left: 'north', right: 'south' }, west: { left: 'south', right: 'north' } };
const r2 = value => Math.round(value * 100) / 100;
const overlap = (a, b, gap) => a.x < b.x + b.width + gap - EPS && a.x + a.width + gap > b.x + EPS && a.y < b.y + b.height + gap - EPS && a.y + a.height + gap > b.y + EPS;

// Places furniture in a frame that faces the far wall (opposite the main door):
// u runs left to right along that wall, v away from it toward the door.
const RINGS = Array.from({ length: 17 * 17 }, (_, n) => [n % 17 - 8, Math.floor(n / 17) - 8]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || Math.abs(a[0]) - Math.abs(b[0]));
function placer(room, far, around, limit) {
  const W = room.width, H = room.height, sideways = far === 'east' || far === 'west';
  const LW = sideways ? H : W, LD = sideways ? W : H;
  const toRoom = (u, v, a, b) => far === 'north' ? { x: u, y: v, width: a, height: b }
    : far === 'south' ? { x: W - u - a, y: H - v - b, width: a, height: b }
    : far === 'east' ? { x: W - v - b, y: u, width: b, height: a }
    : { x: v, y: H - u - a, width: b, height: a };
  const zones = around.map(item => {
    const deep = item.type === 'door' ? item.width + .5 : 1.1, from = item.offset - (item.type === 'door' ? .3 : 0), size = item.width + (item.type === 'door' ? .6 : 0);
    const zone = item.wall === 'north' ? { x: from, y: 0, width: size, height: deep } : item.wall === 'south' ? { x: from, y: H - deep, width: size, height: deep }
      : item.wall === 'west' ? { x: 0, y: from, width: deep, height: size } : { x: W - deep, y: from, width: deep, height: size };
    return { ...zone, door: item.type === 'door' };
  });
  const items = [];
  const back = type => TALL.has(type) ? TALL_BACK : BACK;
  // Clearance from the wall on a side of the frame.
  const inset = (type, side) => (side === 'far' ? far : side === 'near' ? OPPOSITE[far] : SIDE[far][side]) === 'north' ? back(type) : INSET;
  const free = (rect, type, mate) => rect.x >= -EPS && rect.y >= back(type) - EPS && rect.x + rect.width <= W + EPS && rect.y + rect.height <= H + EPS
    && (WALKABLE_FURNITURE.has(type)
      ? items.every(item => !WALKABLE_FURNITURE.has(item.type) || !overlap(item, rect, 0))
      : items.every(item => item === mate || WALKABLE_FURNITURE.has(item.type) || !overlap(item, rect, GAP))
        && zones.every(zone => !(zone.door || TALL.has(type)) || !overlap(zone, rect, 0)));
  // `mate` is the table a chair is pushed up to.
  function at(type, w, d, u, v, turn, name, mate) {
    if (items.length >= limit) return null;
    const side = turn % 180 !== 0, a = side ? d : w, b = side ? w : d;
    const rect = toRoom(r2(u), r2(v), a, b);
    rect.x = r2(rect.x); rect.y = r2(rect.y);
    if (!free(rect, type, mate)) return null;
    const item = { type, name: name || LABELS[type], ...rect, width: r2(rect.width), height: r2(rect.height), rotation: (turn + TURN[far]) % 360, local: { u, v, a, b } };
    items.push(item);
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
    LW, LD, far, items,
    // Against a wall, its back to it, centered at `share` of the wall's length.
    wall(type, w, d, where, share = .5, name) {
      const item = api.against(type, w, d, where, share, name);
      if (item || !ESSENTIAL.has(type) || items.some(other => other.type === type)) return item;
      for (const side of ['far', 'left', 'right', 'near']) { const other = side !== where && api.against(type, w, d, side, .5, name); if (other) return other; }
      return null;
    },
    against(type, w, d, where, share, name) {
      const [low, high] = where === 'far' || where === 'near' ? [inset(type, 'left'), LW - inset(type, 'right') - w] : [inset(type, 'far'), LD - inset(type, 'near') - w];
      if (where === 'far') return slide(type, w, d, 0, name, inset(type, 'far'), 'u', share * LW - w / 2, low, high);
      if (where === 'near') return slide(type, w, d, 180, name, LD - inset(type, 'near') - d, 'u', share * LW - w / 2, low, high);
      if (where === 'left') return slide(type, w, d, 270, name, inset(type, 'left'), 'v', share * LD - w / 2, low, high);
      return slide(type, w, d, 90, name, LW - inset(type, 'right') - d, 'v', share * LD - w / 2, low, high);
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
    p.wall('bath', 5, 2.6, 'left', .35);
    p.wall('sink', 2, 1.4, 'far', .75);
    p.wall('cabinet', 1.6, 1.3, 'right', .6, 'Linen cabinet');
    p.center('rug', 2.4, 1.6, .6, .6, 0, 'Bath mat');
    p.wall('plant', 1.1, 1.1, 'near', .95);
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
  great(p) { FURNISH.ballroom(p); },
  throne(p) {
    p.center('rug', 2.6, Math.max(3, p.LD - 3), .5, .55, 0, 'Carpet');
    p.wall('armchair', 2.4, 2.4, 'far', .5, 'Throne');
    p.wall('plant', 1.5, 1.5, 'far', .36);
    p.wall('plant', 1.5, 1.5, 'far', .64);
    for (const share of [.35, .7]) { p.wall('bench', 4, 1.2, 'left', share); p.wall('bench', 4, 1.2, 'right', share); }
  },
  chapel(p) {
    p.wall('table', 4, 1.6, 'far', .5, 'Altar');
    p.center('rug', 2.2, Math.max(3, p.LD - 4), .5, .58, 0, 'Aisle runner');
    const pew = Math.max(2.4, (p.LW - 2 * INSET - 3.4) / 2 - .4);
    for (let v = 4; v + 1.2 < p.LD - 2; v += 2.4) {
      p.put('bench', pew, 1.2, INSET + .2, v, 180, 'Pew');
      p.put('bench', pew, 1.2, p.LW - INSET - .2 - pew, v, 180, 'Pew');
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
  entrance(p) {
    p.wall('stairs', 6, 3.4, 'left', .45, 'Staircase');
    p.center('rug', 4, 3, .58, .55);
    p.wall('bench', 3, 1.2, 'right', .4);
    p.wall('cabinet', 2.4, 1.2, 'far', .6, 'Console table');
    p.wall('plant', 1.4, 1.4, 'far', .96);
    p.wall('plant', 1.4, 1.4, 'right', .9);
  },
  stairs(p, { bay }) {
    // A stair bay beside a hallway is all staircase, with a step clear in front.
    if (bay) { p.put('stairs', p.LW - .9, p.LD - 2.1, .45, 1.5, 0, 'Staircase'); return; }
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
    p.center('rug', Math.max(2, p.LW - 2.4), 1.4, .5, p.far === 'north' ? .58 : .5, 0, 'Runner');
    p.wall('plant', 1.2, 1.2, 'right', .9);
    if (p.LW >= 14) { p.wall('cabinet', 2.4, .9, 'far', .55, 'Console table'); p.wall('bench', 2.6, .9, 'near', .35); }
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
function doorWall(around, room) {
  const door = around.find(item => item.type === 'door');
  if (door) return door.wall;
  return room.width >= room.height ? 'south' : 'east';
}

// Furniture for one room: { type, name, x, y, width, height, rotation } records
// in the room's own coordinates, without ids. `limit` caps how many.
export function furnishRoom(location, room, limit = 12) {
  if (limit <= 0 || room.width < 3 || room.height < 3) return [];
  const around = openingsAround(location, room), type = roomType(nameIn(location.name, room.name), room.kind);
  const hall = type === 'hallway', bay = type === 'stairs' && room.kind === 'hall';
  if (room.unexplored) return [];
  // A hallway's frame runs along its length; other rooms face away from the door.
  const far = bay ? 'north' : hall ? (room.width >= room.height ? 'north' : 'west') : OPPOSITE[doorWall(around, room)];
  const p = placer(room, far, around, limit);
  (FURNISH[type] || FURNISH.room)(p, { bay, grand: GRAND_ROOM.test(fold(room.name)) || GRAND_BUILDING.test(fold(location.name)) });
  // Rugs first so they are drawn under everything else.
  return [...p.items.filter(item => WALKABLE_FURNITURE.has(item.type)), ...p.items.filter(item => !WALKABLE_FURNITURE.has(item.type))]
    .map(({ local, ...item }) => item);
}
