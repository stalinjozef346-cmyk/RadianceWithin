// Where the rooms and hallways of one floor stand. A building gets the kind of plan that suits it:
// one straight hallway (barracks, prisons, the guest floor of an inn), a hallway that turns, branches
// or zigzags, two wings, a walk around a courtyard (castles, monasteries), or no hallway at all: the
// rooms of a small home open into its largest. What the story says of the hallway comes first. The
// kind and every room's place come from the building's name, so a plan keeps its shape as the story
// explores it. Pure geometry, in plan units; the first hallway starts at x 0 (stairs are left of it).
import { hashOf } from './building-furnish.js';
import { OPPOSITE, meeting, shapeFacing, wallSpans } from './building-shapes.js';

export const HALL = 5, STAIRS = 4, PER_BAND = 8;
const LIGHT = 2.5, MEET = 3.4, MOST = 16, EPS = 1e-6;
const fold = text => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const r1 = value => Math.round(value * 10) / 10;

// ---- Which plan --------------------------------------------------------------------
// How many hallways each kind has, and what they are called until the story names them.
const HALLS = { turn: ['Hallway', 'Around the corner'], branch: ['Hallway', 'Side hallway'], bend: ['Hallway', 'Around the corner', 'Far hallway'], wings: ['Hallway', 'Left hallway', 'Right hallway'], ring: ['Hallway', 'Left hallway', 'Right hallway', 'Back hallway'], hub: [] };
export const HALL_NAMES = [...new Set(Object.values(HALLS).flat())];
// A part of a longer hallway: it needs no name of its own on the plan.
export const isPart = room => room.kind === 'hall' && room.name !== 'Hallway' && HALL_NAMES.includes(room.name);
export const calledAs = (location, room) => isPart(room) ? location.rooms.find(other => other.kind === 'hall' && other.id.startsWith('hall_') && (other.level ?? 1) === (room.level ?? 1) && !isPart(other))?.name ?? 'Hallway' : room.name;
// The fewest rooms a floor needs for its hallway to go that way.
const FEWEST = { straight: 0, turn: 3, branch: 4, bend: 5, wings: 6, ring: 7, hub: 2 };
const ROWS = /\b(?:barracks|dorm(?:itory)?|orphanage|prison|jail|gaol|dungeon|motel|hostel|train|ship|submarine|bunker)\b/;
const LODGING = /\b(?:inn|tavern|hotel|lodge|lodgings|ryokan|pub|saloon|brothel|guesthouse|izakaya)\b/;
const COURT = /\b(?:castles?|palaces?|fortress|citadel|stronghold|bastion|keep|cathedral|abbey|monastery|priory|convent|academy|university|college|museum)\b/;
const GRAND = /\b(?:mansion|manor|manse|manorhouse|estate|villa|residence|chateau|embassy|school|hospital|sanatorium|asylum|theat(?:er|re)|opera|library)\b/;
const SMALL = /\b(?:house|home|cottage|cabin|bungalow|flat|apartments?|penthouse|safehouse|hideout|chalet|farmhouse|homestead|longhouse|parsonage|rectory|vicarage|studio|shop|store|boutique|bakery|smithy|forge|cafe|restaurant|teahouse|diner|bar|church|chapel|temple|shrine|dojo|barn|mill|warehouse|arena|tower|lighthouse|observatory)\b/;
const CHOICES = [
  [ROWS, () => ['straight']],
  [LODGING, level => level === 1 ? ['hub', 'turn'] : ['straight']],
  [COURT, level => level < 0 ? ['turn', 'branch'] : ['ring', 'ring', 'wings', 'bend']],
  [GRAND, level => level < 0 ? ['turn', 'branch'] : ['wings', 'branch', 'bend', 'turn']],
  [SMALL, level => level === 1 ? ['hub', 'hub', 'hub', 'turn', 'branch'] : level < 0 ? ['straight'] : ['turn', 'branch', 'straight']],
  [/./, () => ['turn', 'branch', 'bend', 'straight']],
];
// What the story said of the hallway's shape ("L-shaped corridor"), as a kind of plan.
const TOLD = { rectangle: 'straight', l: 'turn', t: 'branch', cross: 'branch', z: 'bend', u: 'wings', round: 'ring' };
// The kind of plan for one floor. sort: what kind of building it is, in a word; usual: how many rooms such a floor has; shape: what the story
// said of its hallway; hall: whether the story has been in a hallway there; count: its rooms now.
export function planKind(sort, level, usual, { name = sort, shape = '', hall = false, count = usual } = {}) {
  const told = TOLD[shape];
  if (told) return told;
  if (count > MOST) return 'straight';
  const wanted = CHOICES.find(([test]) => test.test(fold(sort) || '?'))[1](level).filter(kind => usual >= FEWEST[kind] && !(kind === 'hub' && (hall || count > PER_BAND)));
  return wanted.length ? wanted[hashOf(`${fold(name)}/${level > 0 ? 1 : level}/plan`) % wanted.length] : usual >= FEWEST.turn && !isUniform(sort, level) ? 'turn' : 'straight';
}
export const hallCount = (kind, rooms) => { if (kind !== 'straight') return HALLS[kind].length; const bands = Math.max(1, Math.ceil(rooms / PER_BAND)); return bands > 1 ? bands + 1 : 1; };
// Whether rooms of one kind are meant to be alike there.
export const isUniform = (building, level) => ROWS.test(fold(building)) || LODGING.test(fold(building)) && level !== 1;

// ---- Rooms along a hallway -------------------------------------------------------------
// The wall a room's door is in, for each side of a hallway it can be on.
const DOORS = { above: 'south', below: 'north', left: 'east', right: 'west' };
const hits = (a, b) => a.x < b.x + b.width - EPS && a.x + a.width > b.x + EPS && a.y < b.y + b.height - EPS && a.y + a.height > b.y + EPS;
// Rooms in a row end in one outer wall: a guessed one reaches as deep as the deepest beside it.
const evenDepth = (specs, scale) => { const own = specs.map(spec => depthOf(spec, scale)), most = Math.max(0, ...own); return specs.map((spec, at) => !spec.told && spec.type !== 'garden' && own[at] >= most * .55 && most <= 18 ? most : own[at]); };
const lengthOf = (spec, scale) => spec.told ? r1(spec.width) : Math.max(5, Math.round(spec.width * scale)), depthOf = (spec, scale) => spec.told ? r1(spec.height) : Math.max(5, Math.round(spec.height * scale));
// A room as the story shaped it, for where its walls are.
const shaped = (box, spec, far) => { const shape = spec.name ? shapeFacing(spec.shape, far) : null; return shape ? { ...box, shape } : box; };
// Puts rooms side by side along one side of a hallway, each past what already stands there.
// line: where the hallway's wall is; returns where the last one starts and ends.
function row(plan, specs, side, line, from) {
  const flat = side === 'above' || side === 'below', door = DOORS[side], far = OPPOSITE[door];
  const depths = evenDepth(specs, plan.scale);
  let at = from, start = from;
  for (const [index, spec] of specs.entries()) {
    const long = lengthOf(spec, plan.scale), deep = depths[index], box = flat ? { x: at, y: side === 'above' ? line - deep : line, width: long, height: deep } : { x: side === 'left' ? line - deep : line, y: at, width: deep, height: long };
    // Open ground beside a side window: facing north or east, the left of the room comes first.
    const first = far === 'north' || far === 'east' ? 'left' : 'right', gaps = spec.windows ?? [], axis = flat ? 'x' : 'y';
    if (gaps.includes(first) && at > from) box[axis] += LIGHT;
    for (let hit; (hit = [...plan.rooms, ...plan.kept].find(other => hits(box, other)));) box[axis] = r1(flat ? hit.x + hit.width : hit.y + hit.height);
    plan.rooms.push({ spec, ...box, door });
    // Where its own wall begins: a zigzag or a cross has none at its corners.
    start = Math.ceil((box[axis] + wallSpans(shaped(box, spec, far), door)[0][0]) * 10 - EPS) / 10; at = r1(box[axis] + long + (gaps.includes(first === 'left' ? 'right' : 'left') && spec !== specs.at(-1) ? LIGHT : 0));
  }
  return { start, end: at };
}
// The one room past the end of a hallway that goes down; returns where the hallway ends.
function ending(plan, spec, x, y) {
  if (!spec) return y;
  const width = lengthOf(spec, plan.scale), box = { x: r1(x + (HALL - width) / 2), y, width, height: depthOf(spec, plan.scale) };
  for (let hit; (hit = plan.rooms.find(other => hits(box, other)));) box.y = r1(hit.y + hit.height);
  plan.rooms.push({ spec, ...box, door: 'north' });
  return box.y;
}
// Which side of which hallway each room goes to, in the order the building lists them. The first
// place in `front` is where the front door can be, for the entrance hall.
const PLACES = {
  turn: { front: 'A', order: ['A', 'B', 'C', 'A', 'E', 'D', 'C', 'A', 'B', 'D'] },
  branch: { front: 'A', order: ['A', 'B', 'F', 'C', 'A', 'D', 'E', 'A', 'F', 'C', 'B', 'D'] },
  bend: { front: 'A', order: ['A', 'G', 'B', 'F', 'A', 'G', 'D', 'F', 'G', 'A'] },
  wings: { front: 'A', order: ['A', 'W', 'R', 'A', 'X', 'E', 'A', 'W', 'R', 'A'] },
  ring: { front: 'G', order: ['A', 'G', 'W', 'R', 'A', 'G', 'R', 'W', 'A', 'G'] },
};
function groupsFor(kind, specs) {
  const { front, order } = PLACES[kind], places = specs.map((_, index) => order[index % order.length]), used = new Set();
  // Only one room fits at the end of a hallway.
  places.forEach((place, index) => { if (place === 'E' || place === 'X') { if (used.has(place)) places[index] = 'A'; used.add(place); } });
  const hall = specs.findIndex(spec => spec.type === 'entrance'), here = places.indexOf(front);
  if (hall >= 0 && here >= 0 && places[hall] !== front) [places[hall], places[here]] = [places[here], places[hall]];
  const groups = Object.fromEntries(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'W', 'R', 'X'].map(name => [name, []]));
  specs.forEach((spec, index) => groups[places[index]].push(spec));
  return groups;
}
const hallway = (x, y, width, height) => ({ x: r1(x), y: r1(y), width: r1(width), height: r1(height) });
// Rooms before a hallway that goes down at x stand against it, with the open ground on their other side.
const upTo = (plan, specs, x, end) => { for (const room of plan.rooms) if (specs.includes(room.spec)) room.x = r1(room.x + x - end); };
// A hallway from x 0 with another going down from it: at its end (turn), or before (branch).
function forked(plan, g, { deep, long, like }) {
  const above = row(plan, g.A, 'above', 0, 0), left = row(plan, g.B, 'below', deep, 0);
  const turns = !g.F.length, x = r1(Math.max(6, left.end, turns ? Math.max(above.start + MEET - HALL, long - HALL) : 0, like?.x ?? 0));
  upTo(plan, g.B, x, left.end);
  plan.kept.push({ x, y: deep, width: HALL, height: 1e4 });
  const right = turns ? { end: 0 } : row(plan, g.F, 'below', deep, x + HALL);
  const end = turns ? x + HALL : Math.max(x + HALL + 4, above.start + MEET, right.end, long, like?.end ?? 0);
  const down = ending(plan, g.E[0], x, Math.max(deep + 7, like?.y ?? 0, row(plan, g.C, 'right', x + HALL, turns ? 0 : deep).end, row(plan, g.D, 'left', x, deep).end));
  plan.frame = { x, y: down, end };
  plan.halls.push(hallway(0, 0, end, deep), hallway(x, deep, HALL, down - deep));
}
// A hallway with two bends: along, down, and along again.
function bent(plan, g, { deep, long, like }) {
  const above = row(plan, g.A, 'above', 0, 0), left = row(plan, g.B, 'below', deep, 0), x = r1(Math.max(6, left.end, above.start + MEET - HALL, long - HALL, like?.x ?? 0));
  upTo(plan, g.B, x, left.end);
  plan.kept.push({ x, y: deep, width: HALL, height: 1e4 });
  const beside = row(plan, g.D, 'left', x, deep), y = r1(Math.max(deep + 6, like?.y ?? 0, beside.end - HALL, ...g.F.map(spec => depthOf(spec, plan.scale))));
  plan.kept.pop();
  const over = row(plan, g.F, 'above', y, x + HALL), under = row(plan, g.G, 'below', y + HALL, x);
  const end = Math.max(x + HALL + 6, over.end, under.start + MEET, like?.end ?? 0);
  plan.frame = { x, y, end };
  plan.halls.push(hallway(0, 0, x + HALL, deep), hallway(x, deep, HALL, y - deep), hallway(x, y, end - x, HALL));
}
// Two wings down from the ends of a hallway, with open ground between; closed by a fourth, a ring.
function winged(plan, g, { deep, long, like }, closed) {
  const yard = g.A.concat(g.G, g.W, g.R).find(spec => spec.type === 'garden');
  for (const name of ['A', 'G', 'W', 'R']) g[name] = g[name].filter(spec => spec !== yard);
  // Half of the last room at the back is still at the hallway there.
  const wide = specs => specs.reduce((sum, spec) => sum + lengthOf(spec, plan.scale), 0) - (specs.length ? Math.max(0, lengthOf(specs.at(-1), plan.scale) / 2 - 2) : 0), above = row(plan, g.A, 'above', 0, 0);
  const x = r1(Math.max(HALL + 12, above.start + MEET - HALL, closed ? wide(g.G) - HALL : 0, long - HALL, yard ? HALL + lengthOf(yard, plan.scale) : 0, like?.x ?? 0));
  const left = row(plan, g.W, 'left', 0, deep), right = row(plan, g.R, 'right', x + HALL, 0), least = Math.max(like?.y ?? 0, deep + (yard ? Math.max(8, depthOf(yard, plan.scale)) : 8));
  const ends = closed ? Array(2).fill(Math.max(least, left.end, right.end)) : [Math.max(least, left.end), Math.max(least, right.end)];
  plan.frame = { x, y: Math.max(...ends) };
  if (closed) row(plan, g.G, 'below', ends[0] + HALL, 0);
  else { ends[0] = ending(plan, g.X[0], 0, ends[0]); ends[1] = ending(plan, g.E[0], x, ends[1]); }
  plan.halls.push(hallway(0, 0, x + HALL, deep), hallway(0, deep, HALL, ends[0] - deep), hallway(x, deep, HALL, ends[1] - deep), ...(closed ? [hallway(0, ends[0], x + HALL, HALL)] : []));
  // A garden or a courtyard is the yard itself.
  if (yard) plan.rooms.push({ spec: yard, x: HALL, y: deep, width: yard.told ? lengthOf(yard, plan.scale) : r1(x - HALL), height: yard.told ? depthOf(yard, plan.scale) : r1(Math.min(...ends) - deep), door: 'north' });
}

// ---- One straight hallway -------------------------------------------------------------------
// Rooms on both sides of a hallway. Past eight rooms more hallways are stacked and joined by one
// along the left side.
function stacked(specs, scale, way) {
  const bands = [];
  for (let index = 0; index < specs.length; index += PER_BAND) bands.push(specs.slice(index, index + PER_BAND));
  if (!bands.length) bands.push([]);
  const spine = bands.length > 1 ? HALL : 0, wide = spec => lengthOf(spec, scale), high = spec => depthOf(spec, scale), rooms = [], halls = [];
  let y = 0;
  bands.forEach((band, number) => {
    const list = band.filter(spec => !spec.extra), hall = !number && way?.deep || HALL;
    const sides = [list.filter((_, index) => index % 2 === 0), list.filter((_, index) => index % 2 === 1)], sum = side => side.reduce((total, spec) => total + wide(spec), 0);
    // A room the building was not expected to have goes at the end of a side, so the others stay where they are.
    for (const spec of band.filter(item => item.extra)) sides.reduce((a, b) => sum(b) < sum(a) ? b : a).push(spec);
    const deep = sides.map(side => side.length ? Math.max(...side.map(high)) : 0), length = Math.max(12, ...sides.map(sum), !number && way?.long || 0), hallY = y + deep[0];
    const ends = sides.map((side, row) => {
      // The shorter side's rooms widen a little; past that the hallway runs on beside open ground.
      const free = side.filter(spec => !spec.told), stretch = free.length ? Math.max(1, Math.min(1.25, (length - sum(side) + sum(free)) / sum(free))) : 1;
      const depths = evenDepth(side, scale);
      let x = spine;
      side.forEach((spec, index) => {
        const w = spec.told ? wide(spec) : Math.round(wide(spec) * stretch), h = depths[index];
        // Open ground beside a side window: the frame's left is east on the lower side.
        const gaps = spec.windows ?? [], west = gaps.includes(row ? 'right' : 'left'), east = gaps.includes(row ? 'left' : 'right');
        if (west && index) x += LIGHT;
        rooms.push({ spec, x, y: row ? hallY + hall : hallY - h, width: w, height: h, door: row ? 'north' : 'south' });
        x += w + (east && index < side.length - 1 ? LIGHT : 0);
      });
      return x;
    });
    halls.push({ x: spine, y: hallY, width: Math.max(spine + length, ...ends) - spine, height: hall, name: 'Hallway' });
    y = hallY + hall + deep[1];
  });
  if (spine) halls.push({ x: 0, y: halls[0].y, width: HALL, height: halls.at(-1).y + halls.at(-1).height - halls[0].y, name: 'Main hall' });
  const top = halls[0].y;
  for (const box of [...rooms, ...halls]) box.y -= top;
  return { kind: 'straight', rooms, halls, left: 0, top: -top, right: Math.max(...halls.map(hall => hall.x + hall.width)), bottom: y - top };
}

// ---- Rooms around a room ------------------------------------------------------------------
const CENTER = ['tavern', 'great', 'chapel', 'throne', 'living', 'entrance'];
// The room the others open into: the first of these the building lists, by its usual use.
export const hubOf = specs => { for (const type of CENTER) { const at = specs.findIndex(spec => spec.type === type); if (at >= 0) return at; } return 0; };
// The largest room in the middle, the front door in its near wall, the others on its other sides.
function around(plan, specs) {
  const at = hubOf(specs), spec = specs[at], width = lengthOf(spec, plan.scale), height = Math.max(HALL + 1, depthOf(spec, plan.scale)), down = Math.min(3, height - HALL - .5);
  const hub = shaped({ x: 0, y: -Math.max(0, down), width, height }, spec, 'north');
  plan.rooms.push({ spec, x: hub.x, y: hub.y, width, height, door: 'south', hub: true });
  // Half of the near side stays open for the front door.
  const ends = { above: 0, right: hub.y, below: r1(Math.min(width / 2, width - MEET)) }, sides = ['above', 'right', 'above', 'below', 'right', 'above', 'below'];
  specs.filter(item => item !== spec).forEach((item, index) => {
    const long = lengthOf(item, plan.scale), deep = depthOf(item, plan.scale), order = [sides[index % sides.length], 'above', 'right', 'below'];
    for (const side of [...order, null]) {
      if (!side) throw new RangeError('no wall left');
      const box = side === 'right' ? { x: width, y: ends.right, width: deep, height: long } : { x: ends[side], y: side === 'above' ? r1(hub.y - deep) : r1(hub.y + height), width: long, height: deep };
      if (plan.rooms.some(other => hits(box, other)) || !meeting(shaped(box, item, OPPOSITE[DOORS[side]]), hub, DOORS[side]).some(([from, to]) => to - from >= 2.4)) continue;
      plan.rooms.push({ spec: item, ...box, door: DOORS[side] }); ends[side] = r1(ends[side] + long);
      return;
    }
  });
}

// One floor: { kind, rooms: [{ spec, x, y, width, height, door }], halls, left, top, right, bottom },
// where `door` is the wall a room's door is in. The first hallway runs from (0, 0) to the right.
// way: { deep, long } as the story measured the hallway. like: the frame of the other floors of the building, so that one
// stands on the other: where the hallways of the largest of them turn and end.
export function planFloor(kind, specs, { scale = 1, way = null, flip = false, like = null } = {}) {
  if (kind === 'straight') return stacked(specs, scale, way);
  const plan = { kind, scale, rooms: [], halls: [], kept: [{ x: -STAIRS, y: 0, width: STAIRS, height: way?.deep ?? HALL }] }, size = { deep: way?.deep ?? HALL, long: way?.long ?? 0, like };
  let turned = false;
  if (kind === 'hub') {
    // Where the walls do not reach for every room, the building has a hallway after all.
    try { around(plan, specs); } catch { return planFloor('turn', specs, { scale, way, flip, like }); }
  } else {
    const groups = groupsFor(kind, specs);
    if (kind === 'turn' || kind === 'branch') forked(plan, groups, size); else if (kind === 'bend') bent(plan, groups, size); else winged(plan, groups, size, kind === 'ring');
    // An entrance hall is on the near side; without one, some of the buildings are the other way up.
    turned = kind !== 'ring' && (like ? like.turned : specs.some(spec => spec.type === 'entrance') || flip);
    if (turned) for (const box of [...plan.rooms, ...plan.halls]) { box.y = r1(size.deep - box.y - box.height); if (box.door === 'north' || box.door === 'south') box.door = OPPOSITE[box.door]; }
  }
  const all = [...plan.rooms, ...plan.halls];
  return { kind, frame: { ...plan.frame, turned }, rooms: plan.rooms, halls: plan.halls.map((hall, index) => ({ ...hall, name: HALLS[kind][index] })), left: Math.min(0, ...all.map(box => box.x)), top: Math.min(0, ...all.map(box => box.y)), right: Math.max(...all.map(box => box.x + box.width)), bottom: Math.max(...all.map(box => box.y + box.height)) };
}
