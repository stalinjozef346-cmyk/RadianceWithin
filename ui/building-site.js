// The site plan: where everything around a building stands, and why it stands there. Laid out the way
// real places are. The front is for arriving: road, gate, a straight way to the door, lawns left and
// right of it. One side works: stables, sheds and carts around a yard, reached by a lane. The other
// side and the back are for living: gardens on the axis of the house, a kitchen garden near the
// working side, a pond or an orchard farther out. Buildings stand in line with the house and with each
// other, each on a path. Trees stand in avenues, orchards, a belt along the boundary or groves, flowers
// in beds; nothing is strewn about. The map is of one building: the houses of others are cut off by its
// edge, in line with this one. What the story tells comes first, on the side and at the distance it says; the rest is
// what such a place usually has. Pure: the same lines give the same ground.
import { hashOf } from './building-furnish.js';
import { isDescribed, readSpot } from './building-rooms.js';
import { massOf } from './building-mass.js';
import { farOff, DOOR, HOUSE, METER, MODERN, NUMBER, PLAIN_KIND, REACH_OUT, SIDE_OF, fold, frontOf, groundPiece, groundTold, hit, mid, readGround, siteOf, treeKind, usualGrounds } from './building-grounds.js';

const r1 = value => Math.round(value * 10) / 10;
const inBoxOf = (rect, box, slack = .01) => rect.x >= box.x - slack && rect.y >= box.y - slack && rect.x + rect.width <= box.x + box.width + slack && rect.y + rect.height <= box.y + box.height + slack;
const grown = (rect, by) => ({ x: rect.x - by, y: rect.y - by, width: rect.width + by * 2, height: rect.height + by * 2 });
const boxAt = (u, v, w, d) => ({ x: u - w / 2, y: v - d / 2, width: w, height: d });
// What belongs to the working side of a place, and what to its garden side.
const WORKING = new Set(['stable', 'shed', 'cart', 'hay', 'logs', 'car']), RESTFUL = new Set(['gazebo', 'water', 'graves', 'chapel', 'orchard']);
const STEPS = /\b(?:steps|stairs|stairway|porch|veranda|stoop|door ?steps?|door ?stones?|threshold|flag ?stones?)\b/u, CROPS = /\b(?:wheat|corn|barley|rice|crops?|fields|paddy|paddies|plough\w*|farm ?land|meadows?)\b/u, KITCHEN = /\b(?:kitchen|vegetable|herb|crop|allotments?|beans?|peas?|cabbages?|onions?|carrots?|turnips?|potato(?:es)?|leeks?|pumpkins?|tomato(?:es)?)\b/u, DRILL = /\b(?:training|drill|practice|parade|exercise|stable|farm|loading|service|work|parking|car park|bare)\b/u;
const NEIGHBOR = /\b(?:neighbou?r\w*|houses|townhouses|shops|buildings|warehouses|cottages|dwellings|tenements?|roof ?tops)\b/u, OWN_HOUSE = /\b(?:guest\w*|servants?|guard\w*|gate ?\w*|staff|keepers?|caretakers?|work ?\w*|smith\w*|forges?|mills?|store ?(?:house|room)s?|outbuildings?|quarters|barracks|dormitor\w*|gym\w*|annex\w*|lodges?|boat ?houses?|bath ?houses?|kitchens?|laundry|brew\w*|smoke\w*|family|private|ruin\w*|shrines?|crypts?|mausoleums?)\b/u, IN_ROWS = /\b(?:rows?|terraces?|terraced|townhouses|town houses|blocks?|lined)\b/u;
const GREAT = /\b(?:mountain\w*|cliffs?|hills?|hillsides?|ridges?|slopes?|ravines?|chasms?|gorges?|crags?|rock faces?)\b/u, OPEN_WATER = /\b(?:sea|ocean|coast\w*|beach\w*|shore\w*|harbou?rs?|bay|lake|river)\b/u;
// How far from the house wall something usually stands: "edge" is along the boundary.
const USUAL = { stable: 'edge', shed: 'edge', house: 'edge', orchard: 'edge', field: 'edge', tower: 'edge', greenhouse: 'edge', garden: 6, court: 5, water: 20, gazebo: 24, chapel: 14, graves: 7, rocks: 'edge', lawn: 2 };

// A yard told like a room, with walls and an entrance, is a square of ground before the house or behind
// it. Its far end is at the house when one comes in from the road.
const TO_ROAD = /\b(?:roads?|streets?|lanes?|gates?|village|town|square)\b/u, BY_SIDE = /^(?:in )?(?:front|back|rear|(?:left|right)\b.*\d ?m\b|all around|around|beyond)/u;
function yardTold(record) {
  if (!record?.size || !record.doors?.length || Math.max(...record.size) > 40) return null;
  // Sides and distances from the house: all of the ground, whatever else it says.
  if ((record.items ?? []).filter(item => BY_SIDE.test(fold(item.place))).length * 2 > (record.items ?? []).length) return null;
  const near = record.doors.find(door => /\bnear\b/u.test(fold(door.place)) || !/\b(?:far|left|right)\b/u.test(fold(door.place))), front = near ? TO_ROAD.test(fold(near.note)) : true;
  return { side: front ? 'front' : 'back', w: record.size[0] * METER, d: record.size[1] * METER };
}

export function layGrounds(location, { record = null, around = '', sky = '' } = {}) {
  // ---- The frame ------------------------------------------------------------------------
  // The main door looks down the page: u runs left to right as one faces it, v toward one.
  const { main, others } = frontOf(location), mass = massOf(location, main), all = mass.solid, left = Math.min(...all.map(part => part.x)), top = Math.min(...all.map(part => part.y)), box = { x: left, y: top, width: Math.max(...all.map(part => part.x + part.width)) - left, height: Math.max(...all.map(part => part.y + part.height)) - top };
  const sideways = main.wall === 'east' || main.wall === 'west', W = sideways ? box.height : box.width, D = sideways ? box.width : box.height, M = REACH_OUT, LW = W + 2 * M, LD = D + 2 * M;
  const out = (u, v) => { const a = u - M, b = v - M; return main.wall === 'south' ? [box.x + a, box.y + b] : main.wall === 'north' ? [box.x + box.width - a, box.y + box.height - b] : main.wall === 'west' ? [box.x + box.width - b, box.y + a] : [box.x + b, box.y + box.height - a]; };
  const into = (x, y) => main.wall === 'south' ? [x - box.x + M, y - box.y + M] : main.wall === 'north' ? [box.x + box.width - x + M, box.y + box.height - y + M] : main.wall === 'west' ? [y - box.y + M, box.x + box.width - x + M] : [box.y + box.height - y + M, x - box.x + M];
  const outBox = rect => { const [x1, y1] = out(rect.x, rect.y), [x2, y2] = out(rect.x + rect.width, rect.y + rect.height); return { x: r1(Math.min(x1, x2)), y: r1(Math.min(y1, y2)), width: r1(Math.abs(x2 - x1)), height: r1(Math.abs(y2 - y1)) }; };
  const inBox = rect => { const [x1, y1] = into(rect.x, rect.y), [x2, y2] = into(rect.x + rect.width, rect.y + rect.height); return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) }; };
  // The house with its eaves, and a little more where its wall looks toward the viewer.
  const house = all.map(part => inBox({ x: part.x - .6, y: part.y - .6, width: part.width + 1.2, height: part.height + 2 })), front = M + D, axis = M + W / 2, [du, dv] = into(main.x, main.y);
  // Which way is down on the picture, in the frame: doors of small buildings look there.
  const down = { south: [0, 1], north: [0, -1], west: [1, 0], east: [-1, 0] }[main.wall];
  const seed = hashOf(`${location.name}/outside`), chance = n => hashOf(`${seed}/${n}`) % 1000 / 1000, yard = yardTold(record), told = isDescribed(record) && !yard, site = siteOf(location.name, fold(around));

  // ---- What stands there --------------------------------------------------------------------
  // A thing or two told of the outside stand in what is usual, until all of it is told.
  const some = record?.items ?? [], lines = told ? some : [...some, ...usualGrounds(site, seed).filter(item => !some.some(one => fold(one.name) === fold(item.name) || yard && groundPiece(one.name).id === groundPiece(item.name).id && groundPiece(item.name).kind !== 'way'))
    // The road lies beyond the yard.
    .map(item => yard?.side === 'front' && groundPiece(item.name).kind === 'way' ? { ...item, place: item.place.replace(/^front, (\d+) m/u, (all, far) => `front, ${Math.max(Number(far), Math.ceil(yard.d / METER) + 1)} m`) } : item)];
  // "Fenner house | center" is this very house, and no neighbor.
  const called = new Set(fold(location.name).split(/[^\p{L}\p{N}']+/u)), itself = ({ type, said, spot, item }) => { if (type.kind !== 'house') return false; const rest = said.split(/[^\p{L}\p{N}']+/u).filter(word => word && !/^(?:the|main|own|house|home|building|family|residence|manor|mansion|cottage|castle|inn|itself)$/u.test(word)); return /^\W*(?:center|central|middle|in the (?:center|middle))\b/u.test(fold(item.place)) || HOUSE.test(said.replace(/^the /u, '')) && !spot.side || rest.length > 0 && rest.length < 3 && rest.every(word => called.has(word)) && /\b(?:house|home|building|manor|mansion|cottage|castle|inn|residence|keep)$/u.test(said) && spot.from == null; };
  const roadAt = Math.min(99, ...lines.filter(item => groundPiece(item.name).id === 'road').map(item => readGround(item.place)).filter(spot => (spot.side || 'front') === 'front' && spot.from).map(spot => spot.from));
  const specs = lines.flatMap((item, index) => {
    const type = groundPiece(item.name), said = fold(item.name);
    // What is hundreds of meters off is not on the map, and the door of the house is on its wall already.
    if (farOff(item.place) || /^(?:\p{L}+ )*(?:doors?|doorway|(?:front|main|house) entrance)$/u.test(said) && !/\bgates?\b/u.test(said) && !/\b(?:[4-9]|\d\d+) ?m\b/u.test(fold(item.place))) return [];
    const number = NUMBER[/^(\w+)\b/u.exec(said)?.[1]], plural = /s$/u.test(said.split(' ').at(-1)) && !/(?:ss|stables|barracks|headquarters|gardens|woods|grounds|steps|stairs|grass|flowers|ruins|crops)$/u.test(said);
    const count = item.count > 1 ? item.count : number > 1 ? number : /^(?:a |the )?(?:rows?|lines?|terrace|block|cluster|group)s? of\b/u.test(said) && type.kind !== 'area' ? 5 : plural && ['thing', 'house'].includes(type.kind) && !['prop', 'piece', 'hives'].includes(type.id) ? type.kind === 'house' ? 3 : ['tree', 'bush', 'lamp'].includes(type.id) ? 6 : 3 : 1;
    const made = { item, index, type, name: item.name, said, spot: readGround(item.place), count, size: item.size ? item.size.map(value => value * METER) : null };
    if (yard && !item.guess && !BY_SIDE.test(fold(item.place))) Object.assign(made, { yard: readSpot(item.place.replace(/\b(?:boundary|edge|fence)\b/giu, 'wall')), spot: {}, ...(type.kind === 'ring' || type.kind === 'way' ? { type: PLAIN_KIND.get('rail') } : {}) });
    // Three stools told as one line stand around their table, one by one.
    if (plural && ['stool', 'chair'].includes(type.art) && made.size && Math.max(...made.size) > 2.4) { made.count = Math.min(6, count > 1 ? count : 3); made.size = null; if (made.spot.beside) { made.spot.around = made.spot.beside; delete made.spot.beside; } }
    // What is farther out than the road in front stands on its other side.
    if (made.spot.side === 'front' && made.spot.from > roadAt + 2 && type.kind !== 'way' && type.kind !== 'ring' && !made.spot.beyond) made.spot.beyond = 'road';
    // "Fence and gate" is both of them.
    const both = type.kind === 'gate' && /\b(fence|hedge|wall|palisade|railing)s?\b/u.exec(said)?.[1];
    return itself(made) ? [] : both ? [{ ...made, type: groundPiece(both), count: 1, size: null, spot: { ...made.spot } }, { ...made, size: null }] : [made];
  });
  const flank = spec => ['left', 'right'].includes(spec.spot.side) ? spec.spot.side : spec.spot.lateral, other = side => side === 'left' ? 'right' : 'left', flanks = test => specs.filter(spec => test(spec) && flank(spec)).map(flank)[0];
  const restful = spec => RESTFUL.has(spec.type.id) || spec.type.id === 'garden' && !KITCHEN.test(spec.said), working = flanks(spec => WORKING.has(spec.type.id)) ?? (flanks(restful) ? other(flanks(restful)) : seed % 2 ? 'left' : 'right'), resting = other(working);
  const ways = [], rings = [], pieces = [], later = [], taken = [...house];
  // Nothing is put before the door of a stable or a shed.
  const DOORED = new Set(['house', 'stable', 'shed', 'chapel', 'greenhouse']), aprons = [], apron = (type, rect) => { if (DOORED.has(type)) { const c = mid(rect); aprons.push(boxAt(c.x + down[0] * (rect.width / 2 + 2.4), c.y + down[1] * (rect.height / 2 + 2.4), 4.6, 4.6)); } };
  const openDoor = (type, rect) => { if (!DOORED.has(type)) return true; const c = mid(rect), zone = boxAt(c.x + down[0] * (rect.width / 2 + 2.2), c.y + down[1] * (rect.height / 2 + 2.2), 4, 4); return inBoxOf(zone, I) && taken.every(one => !hit(zone, one, .2)); };
  const add = (spec, rect, more = {}) => { const made = { type: spec.type.id, name: spec.name, ...(spec.type.art ? { art: spec.type.art } : {}), key: spec.index, ...rect, ...more }; pieces.push(made); if (!more.under) taken.push(rect); apron(made.type, rect); return made; };
  const plant = (type, rect, more = {}) => { const made = { type, name: '', key: -1, fill: true, ...rect, ...more }; pieces.push(made); if (!more.under) taken.push(rect); return made; };
  const frame = { x: 0, y: 0, width: LW, height: LD }, wayHit = (rect, gap) => ways.some(way => way.legs.some(leg => hit(rect, leg, gap)));
  const clear = (rect, gap = 1, { roads = true, fences = true } = {}) => inBoxOf(rect, frame) && taken.every(one => !hit(rect, one, gap)) && aprons.every(one => !hit(rect, one)) && (!roads || !wayHit(rect, gap)) && (!fences || rings.every(ring => ring.sides.every(side => !hit(rect, side, .4))));

  // ---- Walls, fences, hedges, moats: where the grounds end ------------------------------------
  const isRoad = spec => spec.type.id === 'road' && !spec.spot.to, passing = specs.filter(spec => spec.type.kind === 'way' && (isRoad(spec) || spec.type.id === 'river' && !spec.spot.to || spec.spot.all)), sideOf = spec => spec.spot.side || (spec.type.id === 'river' ? 'back' : 'front');
  const widthOf = spec => spec.size ? Math.min(30, Math.max(3, Math.min(...spec.size))) : /\b(?:alley|lane|alleyway|brook|creek|stream|track)\b/u.test(spec.said) ? 6 : spec.type.d;
  const ringOf = specs.filter(spec => spec.type.kind === 'ring' && !spec.spot.around && !spec.spot.beside && !spec.spot.in), whole = spec => spec.spot.all || !spec.spot.side || !!spec.spot.sides;
  // Outside the wall a road, or the edge of the woods, still wants its room on the picture.
  const rimOf = side => { const road = passing.filter(spec => sideOf(spec) === side).map(widthOf); return M - Math.max(6, road.length ? Math.max(...road) + 5 : 0, specs.some(spec => spec.type.id === 'forest' && (spec.spot.all || (spec.spot.sides ?? [spec.spot.side || 'back', spec.spot.lateral]).includes(side)) && (spec.spot.from ?? 60) >= 24) ? 13 : 0); };
  let bounds = null;
  const SIDES = ['back', 'front', 'left', 'right'];
  for (const spec of ringOf.filter(whole).sort((a, b) => Number(b.type.water ?? 0) - Number(a.type.water ?? 0) || (b.spot.from ?? 60) - (a.spot.from ?? 60))) {
    const t = spec.type.d, far = Object.fromEntries(SIDES.map(side => [side, Math.max(5, Math.min(rimOf(side), spec.spot.from ?? 60, bounds ? bounds.far[side] - bounds.t - 1.2 : 60))]));
    const r = { x: M - far.left, y: M - far.back, width: W + far.left + far.right, height: D + far.back + far.front };
    const edges = { back: { x: r.x, y: r.y, width: r.width, height: t }, front: { x: r.x, y: r.y + r.height - t, width: r.width, height: t }, left: { x: r.x, y: r.y, width: t, height: r.height }, right: { x: r.x + r.width - t, y: r.y, width: t, height: r.height } };
    rings.push({ type: spec.type.id, name: spec.name, key: spec.index, box: r, sides: SIDES.filter(side => !spec.spot.sides || spec.spot.all || spec.spot.sides.includes(side)).map(side => ({ ...edges[side], side })), gaps: [] });
    bounds = { ...r, far, t };
  }
  // A fence told farther out than the picture reaches is drawn nearer, and all inside it with it.
  const outer = Math.max(0, ...ringOf.filter(whole).map(spec => spec.spot.from ?? 0));
  if (bounds) for (const { spot, type } of specs) { const far = bounds.far[spot.side || 'front']; if (outer > far && spot.from <= outer && type.kind !== 'ring' && !(type.id === 'forest')) { spot.from *= far / outer; if (typeof spot.to === 'number') spot.to *= far / outer; } }
  // The room inside the fence, or up to the road where there is none.
  const I = bounds ? grown(bounds, -bounds.t - 1) : { x: 2, y: 2, width: LW - 4, height: LD - 4 };
  // A clearing in the woods ends where the trees begin.
  if (!bounds) for (const spec of specs) if (spec.type.id === 'forest' && !spec.size && spec.spot.from) for (const side of spec.spot.all ? SIDES : spec.spot.sides ?? [spec.spot.side || 'back']) { const cut = M - Math.max(14, spec.spot.from + 4) - 2; if (cut <= 0) continue; if (side === 'back') { I.y += cut; I.height -= cut; } else if (side === 'front') I.height -= cut; else if (side === 'left') { I.x += cut; I.width -= cut; } else I.width -= cut; }
  const ringSide = side => rings.filter(ring => ring.box && ring.type !== 'moat' || ring.sides[0].side === side).at(-1)?.sides.find(item => item.side === side);

  // ---- Roads and rivers that pass by ------------------------------------------------------------
  const legOf = (x1, y1, x2, y2, width) => ({ x: Math.min(x1, x2) - (Math.abs(x1 - x2) < .01 ? width / 2 : 0), y: Math.min(y1, y2) - (Math.abs(y1 - y2) < .01 ? width / 2 : 0), width: Math.abs(x2 - x1) || width, height: Math.abs(y2 - y1) || width });
  const lay = (type, name, key, points, width, more = {}) => { const way = { type, name, key, width, points, legs: points.slice(1).map((point, at) => legOf(...points[at], ...point, width)), ...more }; ways.push(way); return way; };
  for (const spec of passing) {
    const { spot, type } = spec, side = sideOf(spec), width = widthOf(spec);
    let far = Math.max(spot.from ?? (type.id === 'river' ? 34 : /\b(?:back|rear)\b/u.test(side) ? 30 : 14), 2);
    if (bounds && far < bounds.far[side] + 2 && type.id === 'road') far = bounds.far[side] + 2;
    while (ways.some(way => way.side === side && Math.abs(way.far - far) < (way.width + width) / 2 + 3) && far < M - 6) far += 6;
    // What is told beyond the road wants its strip of the picture.
    const past = specs.some(one => one !== spec && one.spot.beyond && one.type.kind !== 'way' && (one.spot.sides ?? [one.spot.side || side]).includes(side));
    far = Math.min(far, M - width - (past && type.id === 'road' ? 12 : 1));
    const at = far + width / 2, line = side === 'front' ? front + at : side === 'back' || side === 'left' ? M - at : M + W + at, across = side === 'front' || side === 'back', bend = type.id === 'river' ? 4 : 0;
    ways.push({ type: type.id, name: spec.name, key: spec.index, width, side, far, points: across ? [[0, line + bend], [LW, line - bend]] : [[line + bend, 0], [line - bend, LD]], legs: [across ? { x: 0, y: line - width / 2 - bend, width: LW, height: width + bend * 2 } : { x: line - width / 2 - bend, y: 0, width: width + bend * 2, height: LD }] });
    // Without a fence the road is where the plot ends.
    if (!bounds) { const near = far - 1.5; if (side === 'front') I.height = Math.min(I.height, front + near - I.y); else if (side === 'back') { const y = M - near; I.height -= Math.max(0, y - I.y); I.y = Math.max(I.y, y); } else if (side === 'left') { const x = M - near; I.width -= Math.max(0, x - I.x); I.x = Math.max(I.x, x); } else I.width = Math.min(I.width, M + W + near - I.x); }
  }
  const street = ways.filter(way => way.side === 'front' && way.type === 'road').sort((a, b) => a.far - b.far)[0], lane = ways.filter(way => way.side === 'back' && way.type === 'road').sort((a, b) => a.far - b.far)[0];
  // A wall along one side only ends the plot there as well.
  for (const spec of ringOf.filter(one => !whole(one) && one.spot.from >= 8 && one.spot.from < M - 6)) {
    const { side } = spec.spot, room = side === 'front' ? I.y + I.height - front : side === 'back' ? M - I.y : side === 'left' ? M - I.x : I.x + I.width - M - W, far = Math.min(spec.spot.from, room - spec.type.d - 1);
    if (bounds || far < 8 || specs.some(one => one !== spec && one.spot.side === side && one.spot.from > spec.spot.from + 1 && !one.spot.beyond && one.type.kind !== 'way')) continue;
    spec.far = far;
    const cut = M - far + 1;
    if (side === 'front') I.height = front + far - 1 - I.y; else if (side === 'back') { I.height -= cut - I.y; I.y = cut; } else if (side === 'left') { I.width -= cut - I.x; I.x = cut; } else I.width = M + W + far - 1 - I.x;
  }
  // An alley ends at the street.
  if (street) for (const way of ways) if (['left', 'right'].includes(way.side) && way.type === 'road' && /\b(?:alley\w*|lane|passage)\b/u.test(fold(way.name))) { const to = street.points[0][1]; way.points = [way.points[0], [way.points[1][0], to]]; way.legs[0].height = to; }
  // House by house along the street, or a few that stand apart.
  // One building is on this map. Somebody else's house shows only the part that reaches over its edge.
  const strange = spec => ['house', 'chapel'].includes(spec.type.id) && (NEIGHBOR.test(spec.said) && (!bounds || /\bneighb/u.test(spec.said)) || !!spec.spot.beyond || !bounds && !OWN_HOUSE.test(spec.said));
  const rows = specs.filter(strange), town = !!street && !bounds && (site.city || rows.some(spec => IN_ROWS.test(spec.said))), hamlet = !!street && !town && !bounds && (!told || rows.length > 0) && (site.village || site.modern && site.kind === 'home' || rows.length > 0);
  // Every house has a plot of its own, and the next one begins at the edge.
  const EDGE = town ? 12 : 8, ALLEY = { left: M - EDGE - 2, right: M - EDGE - 2 };
  for (const side of ['left', 'right']) { const by = ways.find(way => way.side === side); if (by) ALLEY[side] = by.far + by.width + 1.5; }
  if (town || hamlet) { const from = Math.max(I.x, M - ALLEY.left + 2), to = Math.min(I.x + I.width, M + W + ALLEY.right - 2); I.x = from; I.width = to - from; }

  const isAcrossSide = side => side === 'front' || side === 'back';
  // ---- The way to the door --------------------------------------------------------------------
  const gates = specs.filter(spec => spec.type.kind === 'gate'), leads = spec => spec.spot.to && !DOOR.test(spec.spot.to) && !HOUSE.test(spec.spot.to) && !/\b(?:gates?|road|street|edge|avenue|drive)\b/u.test(spec.spot.to);
  const approach = specs.find(spec => spec.type.kind === 'way' && !passing.includes(spec) && !STEPS.test(spec.said) && (!spec.spot.side || spec.spot.side === 'front') && !spec.spot.lateral && !spec.spot.beside && !leads(spec));
  const wayOut = approach ?? { type: PLAIN_KIND.get(site.kind === 'estate' || site.kind === 'castle' ? 'drive' : 'path'), name: '', index: -1, spot: {} }, wide = wayOut.size ? Math.min(12, Math.max(2.4, Math.min(...wayOut.size))) : wayOut.type.d;
  const end = street ? street.points[0][1] - street.width / 2 + .4 : LD, doorV = Math.max(dv, ...house.filter(part => du > part.x && du < part.x + part.width).map(part => part.y + part.height));
  const drive = lay(wayOut.type.id, wayOut.name, wayOut.index, [[du, doorV], [du, end]], wide, { main: true });
  // Steps or a porch lie right before the door, wider than the way that leads up to it.
  for (const spec of specs) if (spec !== approach && spec.type.id === 'path' && !passing.includes(spec) && STEPS.test(spec.said) && (!spec.spot.side || spec.spot.side === 'front') && !spec.spot.lateral) { const broad = Math.min(16, Math.max(wide + 2.4, spec.size?.[0] ?? 0)); lay('path', spec.name, spec.index, [[du, doorV - .4], [du, doorV + Math.min(5, Math.max(2.2, spec.size?.[1] ?? 2.8))]], broad, { steps: true }); spec.done = true; }
  for (const ring of rings) if (ring.box && ring.sides.some(side => side.side === 'front')) ring.gaps.push({ side: 'front', at: du, width: Math.max(wide + 1.6, 6) });
  // A second gate, "front right", waits for the track that leads through it.
  const second = spec => isAcrossSide(spec.spot.side) && !!spec.spot.lateral && specs.some(one => one !== spec && one.type.kind === 'gate' && !one.spot.lateral && (one.spot.side || 'front') === spec.spot.side);
  for (const spec of gates.filter(one => !second(one))) {
    const side = spec.spot.side || 'front', line = ringSide(side), across = side === 'front' || side === 'back', w = Math.max(spec.size ? Math.max(...spec.size) : 0, side === 'front' ? wide + 1.6 : 6), at = side === 'front' ? du : across ? axis : M + D / 2, keep = /house/u.test(spec.said);
    const far = Math.min(M - 6, spec.spot.from ?? M - 6), u = side === 'left' ? M - far : side === 'right' ? M + W + far : at, v = side === 'front' ? Math.min(front + far, end - 3) : side === 'back' ? M - far : at;
    const own = line ? across ? { x: at - w / 2 - 1, y: line.y + line.height / 2 - 1.5, width: w + 2, height: 3 } : { x: line.x + line.width / 2 - 1.5, y: at - w / 2 - 1, width: 3, height: w + 2 } : { x: across ? u - w / 2 - 1 : u - 1.5, y: across ? v - 1.5 : v - w / 2 - 1, width: across ? w + 2 : 3, height: across ? 3 : w + 2 };
    if (line) for (const ring of rings.filter(ring => ring.box && ring.sides.some(item => item.side === side))) if (!ring.gaps.some(gap => gap.side === side && Math.abs(gap.at - at) < 6)) ring.gaps.push({ side, at, width: w });
    if (pieces.some(item => item.type === 'gate' && hit(item, own, 4))) continue;
    pieces.push({ type: 'gate', name: spec.name, key: spec.index, side, house: keep, ...own });
    if (keep) taken.push(grown(own, 3));
  }
  const gateV = pieces.find(item => item.type === 'gate' && item.side === 'front')?.y ?? (bounds ? bounds.y + bounds.height : end);

  // ---- Finding a place ----------------------------------------------------------------------
  const region = side => side === 'front' ? { x: I.x, y: front, width: I.width, height: I.y + I.height - front } : side === 'back' ? { x: I.x, y: I.y, width: I.width, height: M - I.y } : side === 'left' ? { x: I.x, y: I.y, width: M - I.x, height: I.height } : { x: M + W, y: I.y, width: I.x + I.width - M - W, height: I.height };
  const isAcross = side => side === 'front' || side === 'back';
  const alongOn = (side, { lateral = '', end = '' }) => isAcross(side) ? lateral === 'left' ? M : lateral === 'right' ? M + W : axis : M + D * (end === 'front' ? .88 : end === 'back' ? .12 : .5);
  // A piece w by d on a side: t from the wall of the house, c along that side.
  const rectOn = (side, t, c, w, d) => side === 'front' ? { x: c - w / 2, y: front + t, width: w, height: d } : side === 'back' ? { x: c - w / 2, y: M - t - d, width: w, height: d } : side === 'left' ? { x: M - t - w, y: c - d / 2, width: w, height: d } : { x: M + W + t, y: c - d / 2, width: w, height: d };
  // The best place in line with the house, the drive or what stands there already.
  const inLine = (side, lateral, w, d, { want = 'edge', gap = 2.6, type = '', close = false } = {}) => {
    const r = region(side), across = isAcross(side), long = across ? w : d, deep = across ? d : w, room = across ? r.height : r.width, spine = side === 'front' ? du : axis, half = side === 'front' ? wide / 2 : 0, from = across ? r.x : r.y, to = from + (across ? r.width : r.height);
    if (room < deep + 1 || to - from < long) return null;
    const lines = [], line = (c, cost) => lines.push([c, cost]), here = pieces.filter(item => !item.fill && !item.under && item.type !== 'gate' && inBoxOf(item, r, 1));
    if (across) {
      const low = [(from + spine - half) / 2, M + w / 2, (from + M) / 2, from + w / 2 + 1], high = [(spine + half + to) / 2, M + W - w / 2, (M + W + to) / 2, to - w / 2 - 1], mine = lateral === 'left' ? [low] : lateral === 'right' ? [high] : side === 'back' ? [[axis], resting === 'left' ? low : high, resting === 'left' ? high : low] : [resting === 'left' ? low : high, resting === 'left' ? high : low];
      if (close && lateral && side === 'front') line(lateral === 'left' ? Math.max(M + w / 2, Math.min(du - half - w / 2 - 1, (M + spine - half) / 2)) : Math.min(M + W - w / 2, Math.max(du + half + w / 2 + 1, (M + W + spine + half) / 2)), -1.5), line(lateral === 'left' ? M - w / 2 : M + W + w / 2, -.5);
      mine.forEach((set, at) => set.forEach((c, n) => line(c, at * 3 + n * 1.4)));
    } else (lateral === 'front' ? [front - d / 2, front + 2, M + D * .75, to - d / 2 - 1] : lateral === 'back' ? [M + d / 2, M - 2, M + D * .25, from + d / 2 + 1] : [M + D / 2, M + d / 2, front - d / 2, from + d / 2 + 1, to - d / 2 - 1]).forEach((c, n) => line(c, n * 1.4));
    for (const one of here) { const [a, b] = across ? [one.x, one.x + one.width] : [one.y, one.y + one.height]; line(a - gap - long / 2, 2.5); line(b + gap + long / 2, 2.5); if (one.type === type && across) line(2 * spine - (a + b) / 2, -4); line((a + b) / 2, 3); }
    const most = room - deep - .4, near = value => Math.min(most, Math.max(1, value)), goal = want === 'edge' ? most : near(want), steps = new Set([goal, most, near(4), near(8)]);
    for (const one of here) steps.add(near(side === 'front' ? one.y - front : side === 'back' ? M - one.y - one.height : side === 'left' ? M - one.x - one.width : one.x - M - W));
    for (let t = 1.5; t < most; t += 2.5) steps.add(t);
    let best = null;
    for (const t of steps) for (const [c, cost] of lines) {
      const price = cost + Math.abs(t - goal) * .55;
      if (best && price >= best.price || lateral && across && (lateral === 'left' ? c > axis : c < axis)) continue;
      const rect = rectOn(side, t, c, w, d);
      if (inBoxOf(rect, r) && clear(rect, gap) && openDoor(type, rect)) best = { rect, price };
    }
    return best?.rect ?? null;
  };
  // Close by another piece: on one of its four sides, middle to middle or edge to edge.
  const beside = (host, w, d, gap = 1.6, limit = I) => {
    const c = mid(host), spots = [];
    for (const [k, line] of [[0, c.y], [1, host.y + d / 2], [1, host.y + host.height - d / 2]]) spots.push([host.x - gap - w / 2, line, k], [host.x + host.width + gap + w / 2, line, k]);
    for (const [k, line] of [[0, c.x], [1, host.x + w / 2], [1, host.x + host.width - w / 2]]) spots.push([line, host.y + host.height + gap + d / 2, k], [line, host.y - gap - d / 2, k + .5]);
    // Of two sides that would do, the one toward the house.
    const far = ([u, v]) => Math.hypot(u - M - W / 2, v - M - D / 2) / 90;
    return spots.sort((a, b) => a[2] + far(a) - b[2] - far(b)).map(([u, v]) => boxAt(u, v, w, d)).find(rect => inBoxOf(rect, limit) && clear(rect, Math.min(gap, .8))) ?? null;
  };
  // The nearest free place to a spot, for what has no line to stand in.
  const settle = (w, d, u, v, { gap = 1, reach = 40, step = 2, roads = true, limit = frame } = {}) => {
    let best = null;
    for (let ring = 0; ring <= reach && !(best && best.cost <= ring); ring += step) {
      const spots = ring ? [] : [[0, 0]];
      if (ring) for (let k = -ring; k < ring; k += step) spots.push([k, -ring], [ring, k], [-k, ring], [-ring, -k]);
      for (const [a, b] of spots) { const rect = boxAt(u + a, v + b, w, d), cost = Math.hypot(a, b); if ((!best || cost < best.cost) && inBoxOf(rect, limit) && clear(rect, gap, { roads })) best = { rect, cost }; }
    }
    return best?.rect ?? null;
  };
  // What "the gate" or "the rose garden" of another line is: something already laid out.
  const named = text => {
    const said = fold(text).replace(/^the /, ''), type = groundPiece(said), last = said.split(' ').at(-1).replace(/s$/u, ''), own = pieces.filter(one => one.name);
    if (DOOR.test(said) && !/\bgates?\b/u.test(said)) { if (!/\bback\b/u.test(said)) return { rect: { x: du - 2, y: doorV, width: 4, height: 2 }, door: true }; const rear = doors.find(door => door.side === 'back'); return rear ? { rect: boxAt(rear.u, rear.v - 1, 4, 2) } : { rect: boxAt(axis, M - 1, 4, 2) }; }
    const piece = own.find(one => fold(one.name) === said) ?? own.find(one => fold(one.name).includes(said)) ?? own.find(one => fold(one.name).includes(last)) ?? (type.id === 'prop' ? null : own.find(one => one.type === type.id));
    if (piece) return { rect: piece, piece };
    const way = ways.find(one => one.name && fold(one.name).includes(last)) ?? ways.find(one => one.type === type.id) ?? (type.kind === 'way' ? drive : null);
    if (way) return { way, rect: way.legs[0] };
    const ring = rings.find(one => fold(one.name).includes(last) || one.type === type.id);
    return ring ? { ring, rect: ring.box ?? ring.sides[0] } : null;
  };
  const doors = others.map(door => { const [u, v] = into(door.x, door.y), wall = Object.keys(DOWN).find(side => { const [a, b] = into(door.x + DOWN_PLAN[door.wall][0], door.y + DOWN_PLAN[door.wall][1]); return Math.sign(Math.round(a - u)) === DOWN[side][0] && Math.sign(Math.round(b - v)) === DOWN[side][1]; }); return { u, v, side: wall }; });

  // ---- Woods, the sea, mountains: to the edge of the picture -------------------------------------
  const isWide = spec => !spec.size && (spec.type.id === 'forest' || spec.type.id === 'rocks' && GREAT.test(spec.said) || spec.type.id === 'water' && OPEN_WATER.test(spec.said));
  for (const spec of specs.filter(isWide)) {
    const { spot, type } = spec, sides = spot.all || !spot.side ? type.id === 'forest' ? ['back', 'left', 'right', 'front'] : ['back'] : spot.sides ?? (spot.lateral ? [spot.side, spot.lateral] : [spot.side]);
    for (const side of sides) {
      const edge = bounds ? bounds.far[side] + 2 : 6, road = ways.filter(way => way.side === side).map(way => way.far + way.width + 1), far = Math.min(Math.max(spot.from ?? (bounds ? edge : 40), type.id === 'forest' && !bounds ? 6 : edge, ...(spot.from == null ? road : [])), M - (type.id === 'forest' ? 10 : 9));
      const rect = side === 'front' ? { x: 0, y: front + far, width: LW, height: M - far } : side === 'back' ? { x: 0, y: 0, width: LW, height: M - far } : side === 'left' ? { x: 0, y: 0, width: M - far, height: LD } : { x: M + W + far, y: 0, width: M - far, height: LD };
      later.push({ spec, side, rect });
      if (type.id !== 'forest') taken.push(rect);
    }
  }

  // Fields beyond the road or the fence go on to the edge of the picture.
  for (const spec of specs) if (spec.type.id === 'field' && (spec.spot.beyond || spec.spot.sides)) for (const side of spec.spot.sides ?? [spec.spot.side || (street && /\b(?:road|street)\b/u.test(spec.spot.beyond ?? '') ? 'front' : 'back')]) {
    const way = ways.filter(one => one.side === side && one.type !== 'river').sort((a, b) => b.far - a.far)[0], from = way ? way.far + way.width + 1.2 : bounds ? bounds.far[side] + 2.4 : Math.max(spec.spot.from ?? 0, 30), deep = M - from - .6;
    if (deep < 5) continue;
    const across = isAcross(side), rect = across ? { x: .6, y: side === 'front' ? front + from : .6, width: LW - 1.2, height: deep } : { x: side === 'left' ? .6 : M + W + from, y: .6, width: deep, height: LD - 1.2 };
    if (taken.some(one => hit(rect, one))) continue;
    add(spec, rect, pieces.some(item => item.key === spec.index) ? { again: true } : {}); spec.done = true;
  }

  // ---- The large pieces: buildings, gardens, yards ----------------------------------------------
  if (yard) {
    const w = Math.min(yard.w, LW - 8), d = Math.min(yard.d, M - 16), rect = { x: Math.min(LW - w - 2, Math.max(2, (yard.side === 'front' ? du : axis) - w / 2)), y: yard.side === 'front' ? front + .4 : M - .4 - d, width: w, height: d }, mine = specs.filter(spec => spec.yard);
    plant('court', rect, { under: true, name: groundTold(record.floor) === 'stone' ? 'Paved yard' : 'Yard' });
    const words = text => fold(text).split(/[^\p{L}]+/u).filter(word => word.length > 2), hostOf = text => { const all = words(text), fit = item => words(item.name).filter(word => all.includes(word)).length; return pieces.filter(item => mine.some(spec => spec.index === item.key) && words(item.name).includes(all.at(-1))).sort((a, b) => fit(b) - fit(a))[0]; };
    for (const spec of mine.sort((a, b) => Number(!!a.yard.how) - Number(!!b.yard.how) || a.index - b.index)) {
      const at = spec.yard, size = spec.size ?? [spec.type.w, spec.type.d], roof = spec.type.id === 'awning';
      spec.done = true;
      if (spec.size && Math.max(...spec.size) < 1.4 && !spec.item.use) continue;
      const host = at.how ? hostOf(at.of) : null, side = at.wall ?? at.corner?.find(Boolean) ?? '', turn = (side === 'left' || side === 'right') && size[0] > size[1] * 1.3 && !['shed', 'house', 'stable'].includes(spec.type.id), a = Math.min(w * .7, Math.max(1.6, turn ? size[1] : size[0])), b = Math.min(d * .6, Math.max(1.6, turn ? size[0] : size[1]));
      const share = at.share ?? .5, [fu, fv] = at.corner ? [at.corner[1] === 'right' ? 1 : 0, at.corner[0] === 'near' ? 1 : 0] : at.wall === 'far' ? [share, 0] : at.wall === 'near' ? [share, 1] : at.wall === 'left' ? [0, share] : at.wall === 'right' ? [1, share] : at.part ? [at.part[0] ? at.part[0] === 'left' ? .15 : .85 : .5, at.part[1] ? at.part[1] === 'far' ? .15 : .85 : .5] : [.5, .5];
      const u = rect.x + a / 2 + .6 + fu * (w - a - 1.2), v = rect.y + b / 2 + .6 + fv * (d - b - 1.2);
      const spot = roof ? { x: Math.min(LW - a - 1, Math.max(1, u - a / 2)), y: v - b / 2, width: a, height: b } : host?.type === 'awning' ? settle(a, b, mid(host).x + (hashOf(spec.name) % 5 - 2) * host.width / 6, mid(host).y, { gap: .3, limit: rect, step: 1 }) : host ? beside(host, a, b, .8, rect) : settle(a, b, u, v, { gap: .5, limit: rect, step: 1 });
      if (spot) add(spec, spot, roof ? { under: true } : {});
    }
  }
  const rest = specs.filter(spec => !spec.done && !ringOf.includes(spec) && !passing.includes(spec) && spec !== approach && spec.type.kind !== 'gate' && !isWide(spec));
  const leaning = spec => ['beside', 'in', 'around', 'between', 'along', 'beyond'].some(key => spec.spot[key]), onDrive = spec => /\b(?:drives?|drive ?ways?|avenue|approach|fore ?court|court ?yard|circle|square|plaza|path)\b/u.test(spec.spot.in ?? '');
  // On the axis of the drive, and the drive goes around it.
  const central = spec => spec.count === 1 && ['fountain', 'statue', 'well', 'flag', 'tree'].includes(spec.type.id) && onDrive(spec) || ['fountain', 'statue'].includes(spec.type.id) && spec.count === 1 && !leaning(spec) && !spec.spot.lateral && (!spec.spot.side || spec.spot.side === 'front');
  for (const spec of rest.filter(central)) {
    if (drive.round) continue;
    const base = spec.size ?? [spec.type.w, spec.type.d], w = Math.min(14, Math.max(2, base[0])), d = Math.min(14, Math.max(2, base[1])), round = Math.max(w, d) / 2 + Math.max(3.4, wide * .8), last = gateV - round - 5, middle = Math.min(doorV + Math.max(spec.spot.from ?? 0, round + 6), Math.max(doorV + round + 2, last)), rect = boxAt(du, middle, w, d);
    if (middle + round > gateV - 1 || !clear(rect, 1, { roads: false })) continue;
    drive.round = { x: du, y: middle, r: round }; drive.legs.push(boxAt(du, middle, round * 2, round * 2)); add(spec, rect); spec.done = true;
  }
  // Grass lies under everything, over the whole side it is told on.
  for (const spec of rest.filter(one => one.type.id === 'lawn' && !leaning(one))) {
    const side = spec.spot.side || 'front', r = region(side); if (!isAcross(side)) { r.y = Math.max(r.y, M - 8); r.height = front - r.y; }
    const from = spec.spot.from ?? 2, deep = Math.min((isAcross(side) ? r.height : r.width) - from - 1, spec.spot.to > from ? spec.spot.to - from : spec.size ? spec.size[isAcross(side) ? 1 : 0] : 99), wideAs = spec.size && !spec.spot.to ? Math.min(spec.size[isAcross(side) ? 0 : 1], isAcross(side) ? r.width - 2 : r.height - 2) : (isAcross(side) ? r.width : r.height) - 3;
    if (deep < 4) continue;
    const c = isAcross(side) ? r.x + r.width / 2 : r.y + r.height / 2, rect = isAcross(side) ? rectOn(side, from, c, wideAs, deep) : rectOn(side, from, c, deep, wideAs);
    if (inBoxOf(rect, frame)) { add(spec, rect, { under: true }); spec.done = true; }
  }
  // A terrace lies before the back door, or along the wall there.
  for (const spec of rest.filter(one => /\b(?:terraces?|patios?|decks?|verandas?)\b/u.test(one.said) && one.type.id === 'court' && one.spot.side !== 'front' && !one.done)) {
    const side = spec.spot.side || 'back', door = doors.find(one => one.side === side), w = Math.min(24, spec.size?.[0] ?? 12), d = Math.min(14, spec.size?.[1] ?? 7), c = door ? isAcross(side) ? door.u : door.v : isAcross(side) ? axis : M + D / 2, wall = !door ? 0 : side === 'back' ? M - door.v : side === 'left' ? M - door.u : side === 'right' ? door.u - M - W : 0;
    for (const [a, b] of isAcross(side) ? [[w, d], [w * .7, d]] : [[d, w], [d, w * .7]]) { const rect = rectOn(side, .8 + wall, c, a, b); if (!spec.done && inBoxOf(rect, frame) && taken.every(one => !hit(rect, one))) { add(spec, rect, { onWay: true }); spec.done = true; } }
  }
  // A paved court before the door lies under the drive and is as wide as the house front allows.
  for (const spec of rest.filter(one => one.type.id === 'court' && !one.done && (!one.spot.side || one.spot.side === 'front') && !one.spot.lateral && !leaning(one) && !DRILL.test(one.said))) {
    const w = Math.min(spec.size?.[0] ?? Math.min(34, W), I.width - 4), d = Math.min(spec.size?.[1] ?? 16, I.y + I.height - doorV - 4), rect = { x: Math.max(I.x + 1, Math.min(I.x + I.width - w - 1, du - w / 2)), y: Math.max(doorV + .8, front + (spec.spot.from ?? 1)), width: w, height: d };
    if (d > 5 && taken.every(one => !hit(rect, one, .5) || pieces.some(item => item.x === one.x && item.y === one.y && drive.round))) { add(spec, rect, { under: true, onWay: true }); spec.done = true; }
  }
  const early = { stable: 0, house: 1, chapel: 1, tower: 1, greenhouse: 3, gazebo: 4, shed: 4, court: 2, field: 5, garden: 2, orchard: 3, graves: 2, water: 3, rocks: 5, lawn: 6 }, large = spec => ['house', 'area'].includes(spec.type.kind);
  const zoneOf = spec => {
    const { spot, type } = spec, kitchen = type.id === 'garden' && KITCHEN.test(spec.said);
    if (spot.side) return [spot.side, spot.lateral || spot.end || ''];
    if (WORKING.has(type.id) || type.id === 'house') return [working, ''];
    if (type.id === 'court') return DRILL.test(spec.said) ? [working, ''] : ['front', ''];
    if (kitchen || type.id === 'greenhouse') return ['back', working];
    if (type.id === 'garden') return ['back', ''];
    if (type.id === 'graves' || type.id === 'chapel') return [resting, ''];
    return ['back', resting];
  };
  const wallAt = bounds && rings.some(ring => ring.type === 'wall' && ring.box);
  const cornersOf = spec => { const b = rings.find(ring => ring.type === 'wall' && ring.box)?.box ?? bounds, s = spec.size?.[0] ?? 8; [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].slice(0, spec.count > 1 ? spec.count : 4).forEach(([u, v], n) => add(spec, { x: Math.min(LW - s, Math.max(0, u - s / 2 + (u < axis ? 1 : -1))), y: Math.min(LD - s, Math.max(0, v - s / 2 + (v < M ? 1 : -1))), width: s, height: s }, n ? { again: true } : {})); };
  // The houses of others, on one side: next door in line with this one, across the road in a row.
  const atEdge = (spec, side, count) => {
    const across = isAcross(side), way = ways.filter(one => one.side === side).sort((a, b) => b.far - a.far)[0], show = Math.min(EDGE, M - (way ? way.far + way.width + 2.4 : 14)), close = town || !!spec && IN_ROWS.test(spec.said);
    if (show < 4) return 0;
    const w = across ? Math.min(20, Math.max(12, spec?.size?.[0] ?? 14 + chance(`${side}w`) * 4)) : Math.max(show * 2.4, spec?.size?.[0] ?? 0), d = across ? Math.max(show * 2.2, spec?.size?.[1] ?? 0) : Math.min(22, Math.max(12, spec?.size?.[1] ?? 13 + chance(`${side}d`) * 5)), long = across ? w : d, gap = close ? 1.8 : 9 + chance(`${side}g`) * 5;
    const spots = across ? [axis, ...[1, 2, 3, 4].flatMap(n => [axis - n * (long + gap), axis + n * (long + gap)])].map(at => at + (spec?.spot.lateral === 'left' ? -W : spec?.spot.lateral === 'right' ? W : close ? 0 : (long + gap) / 2)) : [0, 1, 2, 3].map(n => front - long / 2 - 1 - n * (long + gap));
    let made = 0;
    for (const at of spots) {
      if (made >= count) break;
      const whole = across ? { x: at - w / 2, y: side === 'front' ? LD - show : show - d, width: w, height: d } : { x: side === 'left' ? show - w : LW - show, y: at - d / 2, width: w, height: d }, x = Math.max(0, whole.x), y = Math.max(0, whole.y), rect = { x, y, width: Math.min(LW, whole.x + w) - x, height: Math.min(LD, whole.y + d) - y };
      if (rect.width < 4 || rect.height < 4 || !clear(rect, .6)) continue;
      spec ? add(spec, rect, { whole, ...(made ? { again: true } : {}) }) : plant('house', rect, { whole }); made++;
    }
    return made;
  };
  for (const spec of rest.filter(one => large(one) && !one.done).sort((a, b) => Number(strange(a)) - Number(strange(b)) || Number(leaning(a)) - Number(leaning(b)) || (early[a.type.id] ?? 3) - (early[b.type.id] ?? 3) || a.index - b.index)) {
    const { spot, type } = spec;
    if (type.id === 'tower' && bounds && (spot.corner || /\bcorners?\b/u.test(fold(spec.item.place)))) { cornersOf(spec); continue; }
    const host = spot.beyond || spot.along ? named(spot.beyond || spot.along) : null;
    if (strange(spec)) { const sides = host?.way?.side ? [host.way.side] : spot.side ? [spot.side] : spot.all ? ['left', 'right', 'front', 'back'] : ['left', 'right']; for (const side of sides) atEdge(spec, side, Math.max(1, Math.ceil(spec.count / sides.length))); continue; }
    const [side, lateral] = zoneOf(spec), base = spec.size ?? (type.id === 'rocks' ? [13, 8] : [type.w, type.d]), deep = !spec.size && spot.to > (spot.from ?? 0) + 3 && type.kind === 'area' ? Math.min(spot.to - (spot.from ?? 0), M - 16) : 0;
    const near = spot.beside || spot.around || spot.in ? named(spot.beside || spot.around || spot.in) : null;
    let made = 0;
    if (near?.way === drive || host?.way === drive) {
      const both = spec.count > 1 || /s$/u.test(spec.said.split(' ').at(-1)) || !!spec.spot.along, narrow = Math.min(base[0], base[1], 9), least = doorV + (drive.round && !spot.from ? 3 : 4), most = Math.min(gateV - 4, drive.round ? drive.round.y - drive.round.r - 1 : LD), long = Math.min(Math.max(base[0], base[1], 12), 26, most - least);
      if (long >= 6) for (const part of [1, .7]) { if (made) break; for (const dir of both ? [-1, 1] : lateral === 'right' ? [1, -1] : lateral === 'left' ? [-1, 1] : resting === 'left' ? [-1, 1] : [1, -1]) { const w = narrow * part, rect = { x: du + dir * (wide / 2 + 1.4 + w / 2) - w / 2, y: Math.max(least, Math.min(most - long, doorV + (spot.from ?? 4))), width: w, height: long }; if ((both || !made) && clear(rect, .6)) add(spec, rect, made++ ? { again: true } : {}); } }
      if (made) continue;
    }
    for (let n = 0; n < Math.min(spec.count, 8); n++) {
      let rect = null;
      for (const part of [1, .85, .7, .55]) {
        const on = spot.side || spec.count < 2 ? side : [working, 'back', resting][n % 3], turned = !spec.size && !isAcross(on) && base[0] > base[1], [a, b] = turned ? [base[1], base[0]] : base, w = (deep && !isAcross(on) ? deep : a) * part, d = (deep && isAcross(on) ? deep : b) * part;
        const want = spot.from ?? (wallAt && type.kind === 'house' ? 'edge' : USUAL[type.id] ?? 8);
        rect = near && !near.way && !near.door ? beside(near.rect, w, d, 3) : null;
        rect ??= inLine(on, on === side ? lateral : '', w, d, { want, type: type.id, gap: type.kind === 'house' ? 3 : 2.4 });
        // The side it was told on is full: beside that corner of the house, then anywhere on that side.
        rect ??= spot.lateral ? inLine(spot.lateral, '', w, d, { want, type: type.id, gap: 1.4 }) : null;
        if (rect) break;
      }
      if (!rect && !spec.item.guess) { const at = rectOn(side, Math.min(spot.from ?? 10, 30), alongOn(side, { lateral, end: spec.spot.end }), base[0] * .6, base[1] * .6), c = mid(at); rect = settle(at.width, at.height, c.x, c.y, { gap: .8, limit: I }) ?? settle(at.width, at.height, c.x, c.y, { gap: .8 }); }
      if (rect) add(spec, rect, made++ ? { again: true } : {});
    }
  }
  if (town || hamlet) for (const side of ['left', 'right', ...(town ? ['front', ...(lane ? ['back'] : [])] : [])]) if (!pieces.some(item => item.whole && (isAcross(side) ? side === 'front' ? item.y > front : item.y < M / 2 : (side === 'left' ? item.x < M / 2 : item.x > M + W) && item.y > M / 2 && item.y < front))) atEdge(null, side, isAcross(side) ? 9 : town ? 3 : 1);

  // ---- Paths: everything can be walked to -------------------------------------------------------
  const STEP = 2, nx = Math.ceil(LW / STEP), ny = Math.ceil(LD / STEP), told_ways = rest.filter(spec => spec.type.kind === 'way');
  // From a door or the side of a garden to the nearest way, straight, with as few turns as it takes.
  const route = (starts, width, { goals = null, fence = 14, roads = true, own = false } = {}) => {
    const cost = new Float32Array(nx * ny).fill(1), closed = town || hamlet, edgeWay = { left: ways.some(way => way.side === 'left'), right: ways.some(way => way.side === 'right') }, goal = new Uint8Array(nx * ny), walled = !goals && width < 4 && rings.some(ring => ring.tight);
    const mark = (rect, apply) => { for (let j = Math.max(0, Math.floor(rect.y / STEP)); j < Math.min(ny, Math.ceil((rect.y + rect.height) / STEP)); j++) for (let i = Math.max(0, Math.floor(rect.x / STEP)); i < Math.min(nx, Math.ceil((rect.x + rect.width) / STEP)); i++) { const u = (i + .5) * STEP, v = (j + .5) * STEP; if (u >= rect.x && u <= rect.x + rect.width && v >= rect.y && v <= rect.y + rect.height) apply(j * nx + i); } };
    for (const ring of rings) for (const side of ring.sides) { const flat = isAcross(side.side); mark(grown(side, width / 2 + .4), at => { const along = flat ? (at % nx + .5) * STEP : (Math.floor(at / nx) + .5) * STEP; cost[at] = ring.gaps.some(gap => gap.side === side.side && Math.abs(gap.at - along) < gap.width / 2 - width / 2 + .8) ? 1 : ring.box && !ring.small || ring.tight && width < 4 ? -1 : fence; }); }
    // It keeps off the windows, where the flower beds are.
    for (const one of house) mark(grown(one, width / 2 + 4.6), at => { if (cost[at] > 0) cost[at] = Math.max(cost[at], 2.5); });
    for (const one of taken) mark(grown(one, width / 2 + (house.includes(one) ? 1 : .5)), at => { if (cost[at] > 0) cost[at] = 0; });
    // Nobody's path runs over the plot next door.
    if (closed) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const u = (i + .5) * STEP; if (u < I.x + (edgeWay.left ? -4 : 1) || u > I.x + I.width + (edgeWay.right ? 4 : -1)) cost[j * nx + i] = 0; }
    for (const way of ways) for (const leg of way.legs) mark(leg, at => { if (way.type === 'river' || walled && way.type === 'road') cost[at] = 0; else if (cost[at] >= 0) { cost[at] = 1; if (!goals && (own ? way.type === 'road' : roads || way.type !== 'road')) goal[at] = 1; } });
    for (const [u, v] of goals ?? []) goal[Math.min(ny - 1, Math.max(0, Math.floor(v / STEP))) * nx + Math.min(nx - 1, Math.max(0, Math.floor(u / STEP)))] = 1;
    const size = nx * ny * 4, best = new Float64Array(size).fill(Infinity), came = new Int32Array(size).fill(-1), heap = [], MOVES = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    const push = (state, value) => { heap.push([value, state]); let i = heap.length - 1; while (i) { const up = (i - 1) >> 1; if (heap[up][0] <= heap[i][0]) break; [heap[up], heap[i]] = [heap[i], heap[up]]; i = up; } };
    const pop = () => { const first = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let k = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[k][0]) k = c; if (k === i) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return first; };
    const origin = new Map();
    for (const start of starts) { const [u, v, a, b] = start; let i = Math.floor(u / STEP), j = Math.floor(v / STEP); for (let n = 0; n < 4 && i >= 0 && j >= 0 && i < nx && j < ny && cost[j * nx + i] === 0; n++) { i += a; j += b; } if (i < 0 || j < 0 || i >= nx || j >= ny || cost[j * nx + i] <= 0) continue; const way = MOVES.findIndex(([x, y]) => x === a && y === b), state = (j * nx + i) * 4 + way; if (best[state] > 0) { best[state] = 0; origin.set(state, start); push(state, 0); } }
    while (heap.length) {
      const [value, state] = pop();
      if (value > best[state]) continue;
      const cell = state >> 2, way = state & 3, i = cell % nx, j = Math.floor(cell / nx);
      if (goal[cell]) {
        const cells = [];
        let at = state;
        while (at >= 0) { cells.push([at >> 2, at & 3]); if (came[at] < 0) break; at = came[at]; }
        cells.reverse();
        const start = origin.get(at), points = [[start[0], start[1]]];
        for (let n = 1; n < cells.length; n++) if (cells[n][1] !== cells[n - 1][1]) { const c = cells[n - 1][0]; points.push([(c % nx + .5) * STEP, (Math.floor(c / nx) + .5) * STEP]); }
        const last = cells.at(-1), into = [(last[0] % nx + .5) * STEP, (Math.floor(last[0] / nx) + .5) * STEP];
        points.push(into);
        // Whole legs move onto the line of the door they start at.
        const flat = start[2] !== 0;
        if (points.length > 1) points[1][flat ? 1 : 0] = start[flat ? 1 : 0];
        return { points, last: last[1], cell: into, sum: value };
      }
      MOVES.forEach(([a, b], turn) => {
        if (turn === (way + 2) % 4) return;
        const x = i + a, y = j + b;
        if (x < 0 || y < 0 || x >= nx || y >= ny) return;
        const next = y * nx + x, price = cost[next];
        if (price <= 0) return;
        const sum = value + price + (turn === way ? 0 : 7), to = next * 4 + turn;
        if (sum < best[to] - 1e-4) { best[to] = sum; came[to] = state; push(to, sum); }
      });
    }
    return null;
  };
  const connect = (starts, width, { type = 'path', name = '', key = -1, goals = null, most = Infinity } = {}) => {
    // A lane for carts may lead straight to the road, a footpath rather joins the way to the house.
    // Carts have an entrance of their own, where one is told.
    const any = (!goals && width >= 4 && gates.some(second) && route(starts, width, { own: true })) || route(starts, width, goals ? { goals } : { roads: width >= 4 || !rings.some(ring => ring.tight) }), foot = goals || width >= 4 || !any ? null : route(starts, width, { roads: false }), found = foot && foot.sum < any.sum + 14 ? foot : any;
    if (!found) return null;
    const { points, cell } = found;
    if (!goals) {
      // It runs up to the middle of a path, and to the edge of a road.
      const on = ways.find(way => way.legs.some(leg => hit(boxAt(cell[0], cell[1], .5, .5), leg))), leg = on?.legs.find(one => hit(boxAt(cell[0], cell[1], .5, .5), one)), flat = found.last % 2 === 0, tip = points.at(-1);
      if (leg && !on.round) { const c = mid(leg), long = leg.width > leg.height; if (on.type === 'road') tip[flat ? 0 : 1] = flat ? (found.last === 0 ? leg.x + .3 : leg.x + leg.width - .3) : (found.last === 1 ? leg.y + .3 : leg.y + leg.height - .3); else if (flat && !long) tip[0] = c.x; else if (!flat && long) tip[1] = c.y; }
      else if (on === drive && flat) { const r = drive.round.r, off = Math.abs(tip[1] - drive.round.y); tip[0] = off < r - .5 ? du + (tip[0] < du ? -1 : 1) * (Math.sqrt(r * r - off * off) - .6) : du; }
    }
    const tidy = points.filter((point, at) => !at || Math.hypot(point[0] - points[at - 1][0], point[1] - points[at - 1][1]) > .3);
    // Nobody lays a path all around the house to a bed on the lawn.
    if (tidy.length < 2 || tidy.reduce((sum, [u, v], at) => at ? sum + Math.abs(u - tidy[at - 1][0]) + Math.abs(v - tidy[at - 1][1]) : 0, 0) > most) return null;
    const way = lay(type, name, key, tidy.map(point => point.map(r1)), width);
    for (const ring of rings) for (const line of ring.sides) for (const leg of way.legs) if (hit(leg, line)) { const flat = isAcross(line.side); if (flat ? leg.height > leg.width : leg.width > leg.height) { const at = flat ? leg.x + leg.width / 2 : leg.y + leg.height / 2; if (!ring.gaps.some(gap => gap.side === line.side && Math.abs(gap.at - at) < gap.width / 2)) ring.gaps.push({ side: line.side, at, width: width + 1.4 }); } }
    return way;
  };
  // Hedges and fences along one side only: from one side of the plot to the other, open on the way through.
  for (const spec of ringOf.filter(one => !whole(one))) {
    const { spot, type } = spec, side = spot.side, across = isAcross(side), r = region(side), t = type.d, far = spec.far ?? Math.min((across ? r.height : r.width) - t - 1, Math.max(4, spot.from ?? 24)), from = (across ? r.x : r.y) + 1, to = (across ? r.x + r.width : r.y + r.height) - 1, line = side === 'front' ? front + far : side === 'back' ? M - far - t : side === 'left' ? M - far - t : M + W + far;
    // It ends before what stands in its line.
    const strip = across ? { x: from, y: line, width: to - from, height: t } : { x: line, y: from, width: t, height: to - from }, stops = taken.filter(one => hit(strip, one, .8)).map(one => across ? [one.x - 1, one.x + one.width + 1] : [one.y - 1, one.y + one.height + 1]);
    // "Back, returns toward the house on the right": it turns the corner there and comes back to the house.
    const turned = across && spot.lateral && side === 'back' ? (() => { const right = spot.lateral === 'right', most = right ? I.x + I.width - t - 1 : I.x + 1; for (let off = 7; off < 46; off += 3) { const u = right ? Math.min(M + W + off, most) : Math.max(M - off - t, most), leg = { x: u, y: line, width: t, height: M + 1 - line }; if (leg.height < 8) return null; if (taken.some(one => hit(leg, one, .6))) { if (u === most) return null; continue; } if (right) strip.width = u + t - strip.x; else { strip.width = strip.x + strip.width - u; strip.x = u; } return { side: spot.lateral, ...leg }; } return null; })() : null;
    const ring = { type: type.id, name: spec.name, key: spec.index, box: null, tight: type.id === 'wall' && spec.far > 0, sides: [{ side, ...strip }, ...(turned ? [turned] : [])], gaps: stops.map(([a, b]) => ({ side, at: (a + b) / 2, width: b - a })) };
    if (side === 'front') ring.gaps.push({ side, at: du, width: wide + 2 }); else if (side === 'back') ring.gaps.push({ side, at: axis, width: 5 });
    for (const gate of gates.filter(second)) if (gate.spot.side === side) ring.gaps.push({ side, at: gate.spot.lateral === 'right' ? Math.min(LW - 10, M + W + 5) : Math.max(10, M - 5), width: 9.4 });
    rings.push(ring);
  }
  // Two of a kind stand left and right of the door.
  const atDoor = spec => { const w = Math.max(1.6, spec.size?.[0] ?? spec.type.w), d = Math.max(1.6, spec.size?.[1] ?? spec.type.d); for (const [u, v] of [[wide / 2 + w / 2 + .6, d / 2 + .9], [wide / 2 + w / 2 + 2.6, d / 2 + .9], [wide / 2 + w / 2 + .6, d / 2 + 3]]) { const pair = [-1, 1].map(side => boxAt(du + side * u, doorV + v, w, d)); if (pair.every(rect => clear(rect, .2, { roads: false }))) { pair.forEach((rect, n) => add(spec, rect, n ? { again: true } : {})); return true; } } return false; };
  for (const spec of rest) if (spec.count === 2 && !spec.done && !large(spec) && spec.type.kind === 'thing' && spec.spot.along && named(spec.spot.along)?.door && atDoor(spec)) spec.done = true;
  // The door of a small building is in the wall that looks toward the viewer; a garden is entered from any side.
  const doorOf = one => { const c = mid(one), half = down[0] ? one.width / 2 : one.height / 2; return [[c.x + down[0] * (half + .6), c.y + down[1] * (half + .6), down[0], down[1]]]; };
  const around4 = one => { const c = mid(one); return [[c.x, one.y - .6, 0, -1], [c.x, one.y + one.height + .6, 0, 1], [one.x - .6, c.y, -1, 0], [one.x + one.width + .6, c.y, 1, 0]]; };
  const inGrounds = one => !one.fill && !one.wide && !one.under && !one.again && inBoxOf(one, I, 2), laneFor = side => { const at = told_ways.findIndex(spec => !spec.done && (!spec.spot.side || !side || spec.spot.side === side || spec.spot.lateral === side)); if (at < 0) return null; told_ways[at].done = true; return told_ways[at]; };
  const sideAt = one => { const c = mid(one); return c.x < M ? 'left' : c.x > M + W ? 'right' : c.y < M ? 'back' : 'front'; };
  // A door at the back or the side opens onto a path of its own.
  if (!town || lane) for (const door of doors.filter(one => one.side === 'back').slice(0, 1)) { const step = lane && !bounds ? connect([[door.u, door.v - 1.6, 0, -1]], 2.4) : null; if (!step) lay('path', '', -1, [[door.u, door.v], [door.u, door.v - 5]], 2.4); }
  const served = [['stable'], ['house', 'chapel', 'shed', 'greenhouse', 'gazebo', 'tower', 'garden', 'graves', 'court', 'orchard'], ['well', 'tent', 'statue', 'fountain']];
  const serve = types => {
    // The nearest to the way in comes first, so that the ones behind join its path.
    const near = one => { const c = mid(one); return Math.hypot(c.x - du, c.y - doorV); };
    for (const one of pieces.filter(item => (types.includes(item.type) || types.includes('court') && item.type === 'field' && !CROPS.test(fold(item.name))) && inGrounds(item) && !item.onWay).sort((a, b) => near(a) - near(b))) {
      const [starts, broad] = DOORED.has(one.type) ? [doorOf(one), one.type === 'stable' ? 4.6 : 2.8] : [around4(one), one.type === 'court' ? 3.4 : 2.4];
      if (wayHit(grown(one, .8), 0)) continue;
      const told_way = one.type === 'well' ? null : laneFor(sideAt(one)), width = told_way?.size ? Math.min(8, Math.max(1.6, Math.min(...told_way.size))) : broad;
      if (!connect(starts, width, told_way ? { type: told_way.type.id, name: told_way.name, key: told_way.index } : DOORED.has(one.type) ? {} : { most: near(one) * 2.2 + 10 }) && told_way) told_way.done = false;
    }
  };
  // What stands right at the wall of the house keeps its place there, and the paths go round it.
  for (const spec of rest) if (!spec.done && spec.type.kind === 'thing' && spec.count === 1 && spec.type.id !== 'tree' && spec.spot.side === 'front' && spec.spot.from <= 3 && !leaning(spec)) { const [w, d] = (spec.size ?? [spec.type.w, spec.type.d]).map(value => Math.min(24, Math.max(1.6, value))), rect = inLine('front', spec.spot.lateral, w, d, { want: 1, gap: .6, type: spec.type.id, close: true }); if (rect && rect.y < front + 4) { add(spec, rect); spec.done = true; } }
  serve(served[0]); serve(served[1]);
  for (const spec of gates.filter(second)) {
    const { side, lateral } = spec.spot, right = lateral === 'right', ring = rings.find(one => one.sides.some(item => item.side === side) && !one.small), line = ring?.sides.find(item => item.side === side), w = Math.min(12, Math.max(4, spec.size ? Math.max(...spec.size) : 6));
    const ownGap = gap => gap.side === side && (right ? gap.at > du + 6 : gap.at < du - 6), v = line ? line.y + line.height / 2 : side === 'front' ? front + (spec.spot.from ?? 20) : M - (spec.spot.from ?? 20), cross = ways.filter(way => !way.side && way !== drive).flatMap(way => way.legs).find(leg => leg.height > leg.width && leg.y < v && leg.y + leg.height > v && (right ? mid(leg).x > du + 6 : mid(leg).x < du - 6)), at = cross ? mid(cross).x : ring?.gaps.find(gap => ownGap(gap) && gap.width < 10)?.at ?? (right ? Math.min(LW - 10, M + W + 5) : Math.max(10, M - 5)), own = { x: at - w / 2 - 1, y: v - 1.5, width: w + 2, height: 3 };
    if (ring) { ring.gaps = ring.gaps.filter(gap => !(gap.side === side && (gap.width === 9.4 || Math.abs(gap.at - at) < (gap.width + w) / 2 && gap.width < w + 3))); ring.gaps.push({ side, at, width: w }); }
    if (!pieces.some(item => item.type === 'gate' && hit(item, own, 1))) pieces.push({ type: 'gate', name: spec.name, key: spec.index, side, ...own });
  }
  const alongWay = (spec, way, count, w, d, part = 1) => {
    const passes = !!way.side, points = passes ? way.points : way === drive ? [[du, doorV + (drive.round ? 3 : 5)], [du, Math.min(gateV - 3, LD - 4)]] : way.points.slice(0, 2), [[x1, y1], [x2, y2]] = points, length = Math.hypot(x2 - x1, y2 - y1), across = Math.abs(x2 - x1) > Math.abs(y2 - y1), off = (way.width + (across ? d : w)) / 2 + (spec.type.id === 'tree' ? 1.4 : .8), both = !passes || spec.type.id === 'lamp', sides = both ? [-1, 1] : [way.side === 'front' || way.side === 'right' ? -1 : 1], long = across ? w : d, tries = Math.max(1, Math.floor(length / (long + 1.4))), slots = [];
    if (length < 8) return 0;
    for (let n = 0; n < tries; n++) { const t = (n + .5) / tries, u = x1 + (x2 - x1) * t, v = y1 + (y2 - y1) * t, rects = sides.map(side => across ? boxAt(u, v + side * off, w, d) : boxAt(u + side * off, v, w, d)).filter(rect => clear(rect, .3)); if (rects.length) slots.push(rects); }
    // Whole pairs first, at even steps.
    const full = slots.filter(slot => slot.length === sides.length), pool = spec.type.id === 'tree' && full.length >= Math.ceil(count / sides.length) ? full : slots, wanted = Math.min(pool.length, Math.ceil(count / sides.length)), left = [...pool], at = slot => across ? slot[0].x : slot[0].y;
    // Trees are smaller where the way is short or the ground beside it narrow.
    if (spec.type.id === 'tree' && part > .6 && full.length < Math.ceil(count / sides.length)) { const less = alongWay(spec, way, count, w * .8, d * .8, part - .2); if (less || !full.length) return less; }
    let made = 0;
    for (let n = 0; n < wanted; n++) {
      const [from, to] = across ? [x1, x2] : [y1, y2], aim = from + (to - from) * (n + .5) / wanted, best = left.sort((a, b) => Math.abs(at(a) - aim) - (a.length - b.length) * 3 - Math.abs(at(b) - aim)).shift();
      for (const rect of best) if (made < count) add(spec, rect, made++ ? { again: true } : {});
    }
    return made;
  };
  // Rows of trees along a way come before what stands between them.
  for (const spec of rest) if (!spec.done && spec.type.id === 'tree' && spec.count > 1 && spec.spot.along) { const way = named(spec.spot.along)?.way; if (way && alongWay(spec, way, Math.min(spec.count, 24), spec.type.w, spec.type.d)) spec.done = true; }
  // ---- Smaller things that want a path ----
  const onWall = (spec, w, d, side) => { const r = isAcross(side) ? null : side; for (const c of r ? [M + D * .7, M + D * .3, M + D / 2] : [working === 'left' ? M + W * .25 : M + W * .75, axis, working === 'left' ? M + W * .75 : M + W * .25]) { for (let t = .9; t < 12; t += 1) { const rect = rectOn(side, t - .6, c, w, d); if (clear(rect, .3)) return rect; } } return null; };
  const wells = rest.filter(spec => !spec.done && ['well', 'fire', 'tent', 'statue', 'fountain', 'logs', 'stump', 'cart', 'car', 'hay'].includes(spec.type.id));
  const order = { well: 0, statue: 0, fountain: 0, logs: 1, fire: 1, tent: 1, cart: 2, car: 2, hay: 2, stump: 3 };
  const stable = () => pieces.find(item => item.type === 'stable'), limited = town || hamlet ? I : frame;
  for (const spec of wells.sort((a, b) => order[a.type.id] - order[b.type.id] || Number(leaning(a)) - Number(leaning(b)) || a.index - b.index)) {
    const { spot, type } = spec, base = spec.size ?? [type.w, type.d], turn = !spec.size && ['cart', 'car'].includes(type.id) && spot.side && isAcross(spot.side) === false, w = Math.min(24, Math.max(1.6, turn ? base[1] : base[0])), d = Math.min(24, Math.max(1.6, turn ? base[0] : base[1])), text = spot.in || spot.beside || spot.around || spot.along, host = text ? named(text) : null, [side, lateral] = spot.side ? [spot.side, spot.lateral || spot.end || ''] : [type.id === 'fire' || type.id === 'tent' ? 'front' : type.id === 'logs' ? working : 'back', type.id === 'fire' ? resting : working];
    if (host?.piece && spot.in) continue;
    let made = 0, last = null;
    for (let n = 0; n < Math.min(spec.count, 12); n++) {
      const wallSide = /\bwall\b/u.test(fold(spec.item.place)) || type.id === 'logs' && !host && (spot.from ?? 0) < 6;
      let rect = last && ['hay', 'logs'].includes(type.id) ? beside(last, w, d, .4, limited) : null;
      rect ??= host && !host.way && !host.door ? beside(host.rect, w, d, 1.2, limited) ?? settle(w, d, mid(host.rect).x, mid(host.rect).y, { gap: .6, reach: 24 }) : null;
      if (!rect && host?.door) rect = settle(w, d, du + (n % 2 ? 1 : -1) * (wide / 2 + w / 2 + 1.6), doorV + d / 2 + 1, { gap: .5, reach: 12 });
      if (!rect && host?.way) break;
      if (!rect && wallSide) rect = onWall(spec, w, d, side);
      if (!rect && ['cart', 'hay'].includes(type.id) && !spot.side && stable()) rect = beside(stable(), w, d, 1.4, limited);
      rect ??= inLine(side, lateral, w, d, { want: spot.from ?? (type.id === 'statue' || type.id === 'fountain' ? 16 : 9), gap: 1.6, type: type.id });
      if (!rect && !spec.item.guess) { const c = mid(rectOn(side, Math.min(spot.from ?? 8, 34), alongOn(side, { lateral, end: spec.spot.end }), w, d)); rect = settle(w, d, c.x, c.y, { gap: .5 }); }
      if (rect) { last = rect; add(spec, rect, made++ ? { again: true } : {}); }
    }
    if (made) spec.done = true;
  }
  serve(served[2]);
  // A path the story tells of that leads to nothing named: out on that side, as far as it says.
  for (const spec of told_ways.filter(one => !one.done)) {
    const side = spec.spot.side || 'front', lateral = spec.spot.lateral, goal = spec.spot.to && typeof spec.spot.to === 'string' ? named(spec.spot.to) : null, width = spec.size ? Math.min(8, Math.max(1.6, Math.min(...spec.size))) : 2.8, r = region(side), most = (isAcross(side) ? r.height : r.width) - 2, base = { type: spec.type.id, name: spec.name, key: spec.index };
    if (goal && !goal.way && !goal.door && connect(around4(goal.rect), width, base)) { spec.done = true; continue; }
    for (const part of [1, .75, .5]) { const t = Math.max(6, Math.min(most, typeof spec.spot.to === 'number' ? spec.spot.to : most)) * part, c = mid(rectOn(side, t, alongOn(side, { lateral, end: spec.spot.end }), 1, 1)); if (connect([[c.x, c.y, side === 'left' ? 1 : side === 'right' ? -1 : 0, side === 'back' ? 1 : side === 'front' ? -1 : 0]], width, base)) { spec.done = true; break; } }
  }

  // ---- What stands along the ways and by the other things ------------------------------------------
  const thingAt = spec => {
    const { spot, type } = spec, base = spec.size ?? [type.w, type.d], count = Math.min(spec.count, 24), w = Math.min(24, Math.max(1.6, base[0])), d = Math.min(24, Math.max(1.6, base[1]));
    if (type.near === 'water') { const water = pieces.find(item => item.type === 'water') ?? later.find(item => item.spec.type.id === 'water'), stream = ways.find(way => way.type === 'river'); if (water || stream) { const r = water?.rect ?? water ?? stream.legs[0], c = mid(r), edge = r.y + r.height, at = later.includes(water) ? { x: type.id === 'pier' ? axis : axis + 9, y: edge } : c; pieces.push({ type: type.id, name: spec.name, key: spec.index, over: true, x: Math.min(LW - w - 1, Math.max(1, at.x - w / 2)), y: Math.min(LD - d - 1, Math.max(1, type.id === 'pier' ? edge - d * .7 : c.y - d / 2)), width: w, height: d }); return true; } }
    if (type.id === 'bridge') { const stream = ways.find(way => way.type === 'river') ?? rings.find(ring => ring.type === 'moat'), over = stream && ways.find(way => way !== stream && way.legs.some(leg => (stream.legs ?? stream.sides).some(one => hit(leg, one)))), r = over && (stream.legs ?? stream.sides).find(one => over.legs.some(leg => hit(leg, one))); if (r) { const up = r.width > r.height; pieces.push({ type: 'bridge', name: spec.name, key: spec.index, over: true, turn: up ? 0 : 90, x: up ? du - over.width / 2 - .8 : r.x - 1, y: up ? r.y - 1 : over.legs[0].y - .8, width: up ? over.width + 1.6 : r.width + 2, height: up ? r.height + 2 : over.width + 1.6 }); return true; } }
    const along = spot.along ? named(spot.along) : null;
    if (along?.way && count > 1 && alongWay(spec, along.way, count, w, d)) return true;
    const inside = spot.in ? named(spot.in) : null;
    // In a yard or a garden: in even rows over it, a single one in its middle.
    if (inside?.piece && !['tree', 'bush'].includes(inside.piece.type)) {
      const r = inside.rect, there = pieces.filter(item => item.on), free = rect => inBoxOf(rect, r) && there.every(item => !hit(rect, item, .8)) && (!inside.piece.onWay || !wayHit(rect, .5) || r.width < wide + w * 2 + 4) && taken.every(one => one === r || inside.piece.under !== true || !hit(rect, one, .4));
      if (r.width >= w && r.height >= d) { let made = 0; const cols = Math.max(1, Math.ceil(Math.sqrt(count * r.width / r.height))), lines = Math.ceil(count / cols); for (let n = 0; n < count; n++) { const at = boxAt(r.x + r.width * (n % cols + .5) / cols, r.y + r.height * (Math.floor(n / cols) + .5) / lines, w, d); let best = null; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const rect = { x: r.x + (r.width - w) * i / 8, y: r.y + (r.height - d) * j / 8, width: w, height: d }, cost = Math.hypot(rect.x - at.x, rect.y - at.y); if ((!best || cost < best.cost) && free(rect)) best = { rect, cost }; } const rect = free(at) ? at : best?.rect; if (rect) { there.push(add(spec, rect, { on: true, ...(made++ ? { again: true } : {}) })); } } if (made) return true; }
    }
    const text = spot.beside || spot.beyond || spot.around || spot.between?.[0] || spot.along || spot.in, anchor = text ? named(text) : null, second = spot.between?.[1] ? named(spot.between[1]) : null;
    let made = 0, last = null;
    const together = count > 1 && ['piece', 'prop', 'hay', 'logs'].includes(type.id) && !spot.all && !spot.around;
    for (let n = 0; n < count; n++) {
      let rect = together && last ? beside(last, w, d, .35, frame) : null;
      const from = Math.min(spot.from ?? 10, 44);
      if (!rect && !anchor && /\bwall\b/u.test(fold(spec.item.place))) rect = onWall(spec, w, d, spot.side || 'back');
      if (rect) { last = rect; add(spec, rect, made++ ? { again: true } : {}); continue; }
      if (anchor?.door) rect = settle(w, d, du + (n % 2 ? 1 : -1) * (wide / 2 + w / 2 + 1.2), doorV + d / 2 + .8 + Math.floor(n / 2) * (d + 1), { gap: .4, reach: 14 });
      else if (anchor?.way) {
        const line = anchor.way, [[x1, y1], [x2, y2]] = line.points, flat = Math.abs(x2 - x1) > Math.abs(y2 - y1), t = line === drive ? (Math.min(gateV - 3, Math.max(doorV + 4, doorV + (spot.from ?? 8 + n * 6))) - y1) / (y2 - y1 || 1) : line.side ? line.side === 'front' && count === 1 ? (du + (resting === 'left' ? -1 : 1) * (wide / 2 + w / 2 + 2)) / LW : (n + .5) / count : .5, dir = (spot.beyond ? 1 : -1) * (line.side === 'front' || line.side === 'right' ? 1 : -1) * (line.side ? 1 : n % 2 ? -1 : 1), o = dir * (line.width / 2 + (flat ? d : w) / 2 + .7);
        rect = settle(w, d, x1 + (x2 - x1) * t + (flat ? 0 : o), y1 + (y2 - y1) * t + (flat ? o : 0), { gap: .3, reach: 24 });
      } else if (anchor && spot.around && count > 1) { const c = mid(anchor.rect), angle = Math.PI * 2 * n / count; rect = settle(w, d, c.x + Math.cos(angle) * (anchor.rect.width + w + 2) / 2, c.y + Math.sin(angle) * (anchor.rect.height + d + 2) / 2, { gap: .3, reach: 10 }); }
      // A ladder or a rack hangs on the wall of the shed, not before its door.
      else if (DOORED.has(anchor?.piece?.type) && !spot.beyond && Math.max(...base) > Math.min(...base) * 4) {
        const at = anchor.rect, c = mid(at), walls = [[at.x - .8, c.y, 0], [at.x + at.width + .8, c.y, 0], [c.x, at.y - .8, 1], [c.x, at.y + at.height + .8, 1]].filter(([u, v]) => (u - c.x) * down[0] + (v - c.y) * down[1] <= .1).sort((a, b) => Math.hypot(a[0] - axis, a[1] - M - D / 2) - Math.hypot(b[0] - axis, b[1] - M - D / 2));
        rect = walls.map(([u, v, flat]) => { const long = Math.min(Math.max(w, d), (flat ? at.width : at.height) - 1); return boxAt(u, v, flat ? long : 1.2, flat ? 1.2 : long); }).find(one => inBoxOf(one, frame) && !wayHit(one, 0) && taken.every(other => !hit(one, other))) ?? null;
      }
      else if (anchor && second) { const a = mid(anchor.rect), b = mid(second.rect); rect = settle(w, d, (a.x + b.x) / 2, (a.y + b.y) / 2, { gap: .6 }); }
      else if (anchor) { rect = beside(anchor.rect, w, d, .9, frame) ?? (count > 1 || w * d > 5 ? settle(w, d, mid(anchor.rect).x, mid(anchor.rect).y, { gap: .3, reach: 14 }) : null) ?? settle(w, d, mid(anchor.rect).x, mid(anchor.rect).y, { gap: .3, reach: 30, roads: w * d > 5 }); }
      else {
        const side = spot.side || (spot.all || count > 2 ? ['back', resting, working, 'front'][n % 4] : 'front'), lateral = spot.lateral || spot.end || '', spread = isAcross(side) ? lateral === 'left' ? [I.x, axis - 4] : lateral === 'right' ? [axis + 4, I.x + I.width] : count > 1 || side === 'back' ? [M, M + W] : [du + (n % 2 ? 4 : -9), du + (n % 2 ? 9 : -4)] : spot.end === 'front' ? [M + D * .6, front] : spot.end === 'back' ? [M, M + D * .4] : [M, front], c = spread[0] + (spread[1] - spread[0]) * (n + .5) / count, at = mid(rectOn(side, from, c, w, d));
        rect = (count === 1 && w * d > 5 ? inLine(side, lateral, w, d, { want: from, gap: 1.2, type: type.id, close: true }) : null) ?? settle(w, d, at.x, at.y, { gap: type.id === 'tree' ? .8 : .6, reach: 34 });
      }
      if (rect) { last = rect; add(spec, rect, made++ ? { again: true } : {}); }
    }
    return made > 0;
  };
  const small = rest.filter(spec => !spec.done && !large(spec) && spec.type.kind !== 'way' && spec.type.kind !== 'ring');
  for (const spec of small.sort((a, b) => Number(leaning(a)) - Number(leaning(b)) || Number(a.type.id === 'tree') - Number(b.type.id === 'tree') || a.index - b.index)) if (!spec.done) thingAt(spec);
  // A fence or a hedge around one thing.
  for (const spec of rest.concat(specs.filter(one => one.type.kind === 'ring' && !ringOf.includes(one))).filter((one, at, list) => one.type.kind === 'ring' && list.indexOf(one) === at)) {
    const host = named(spec.spot.around || spec.spot.beside || spec.spot.in);
    if (!host || host.way || host.door || host.ring) continue;
    const r = host.rect, t = Math.min(1.6, spec.type.d), b = grown(r, t + .8), way = ways.flatMap(one => one.legs).find(leg => hit(leg, b)), c = way ? mid(way) : null, gap = !way ? { side: 'front', at: mid(b).x } : c.x < b.x ? { side: 'left', at: c.y } : c.x > b.x + b.width ? { side: 'right', at: c.y } : { side: c.y < mid(b).y ? 'back' : 'front', at: c.x };
    rings.push({ type: spec.type.id, name: spec.name, key: spec.index, box: b, sides: [{ side: 'back', x: b.x, y: b.y, width: b.width, height: t }, { side: 'front', x: b.x, y: b.y + b.height - t, width: b.width, height: t }, { side: 'left', x: b.x, y: b.y, width: t, height: b.height }, { side: 'right', x: b.x + b.width - t, y: b.y, width: t, height: b.height }], gaps: [{ ...gap, width: 5 }], small: true });
  }

  // ---- Woods ----------------------------------------------------------------------------------
  const inFrame = rect => inBoxOf(rect, frame), trees = [], woods = later.filter(item => item.spec.type.id === 'forest');
  for (const { spec, rect } of later.filter(item => item.spec.type.id !== 'forest')) if (inFrame(rect)) pieces.push({ type: spec.type.id, name: spec.name, key: spec.index, wide: true, ...rect, ...(pieces.some(item => item.key === spec.index) ? { again: true } : {}) });
  const wet = pieces.filter(item => item.wide), sum = woods.reduce((total, { rect }) => total + rect.width * rect.height, 0), step = Math.min(15, Math.max(8.6, Math.sqrt(sum / 230 / .86)));
  woods.forEach(({ spec, rect }, at) => {
    const kind = treeKind(spec.name);
    for (let row = 0; row * step * .86 < rect.height; row++) for (let col = 0; col * step < rect.width + step; col++) {
      const c = `${at}/${row}/${col}`, size = step * (1.08 + chance(`${c}s`) * .5), x = rect.x + (col + (row % 2) / 2) * step + (chance(`${c}x`) - .5) * step * .45, y = rect.y + (row + .5) * step * .86 + (chance(`${c}y`) - .5) * step * .45;
      if (x < 1 || y < 1 || x > LW - 1 || y > LD - 1 || trees.length > 260) continue;
      const core = boxAt(x, y, size * .7, size * .7);
      if (taken.some(one => hit(core, one, 1)) || wayHit(core, .6) || rings.some(ring => ring.sides.some(side => hit(boxAt(x, y, size * .84, size * .84), side, .2))) || wet.some(one => hit(core, one)) || trees.some(one => Math.hypot(one.cx - x, one.cy - y) < step * .74)) continue;
      trees.push({ ...boxAt(x, y, size, size), cx: x, cy: y, kind });
    }
    if (trees.length && !pieces.some(item => item.key === spec.index)) pieces.push({ type: 'woods', name: spec.name, key: spec.index, label: true, ...rect });
  });
  const roofed = fold(`${location.name} ${around} ${record?.story ?? ''} ${record?.state ?? ''}`), surroundings = fold(`${location.name} ${around}`), base = (groundTold(record?.state) === 'snow' ? 'snow' : '') || (yard ? '' : groundTold(record?.floor)) || groundTold(record?.state) || (/\bsnow\w*|blizzard\b/u.test(fold(sky)) ? 'snow' : '') || (site.sand ? 'sand' : site.high && !told ? 'rock' : '') || (town && !(site.modern && site.kind === 'home') ? 'stone' : 'grass'), green = base === 'grass' || base === 'snow';

  // ---- Planting: after the plan, not over it --------------------------------------------------------
  const dense = woods.length && trees.length > 60, free = (rect, gap) => clear(rect, gap) && !trees.some(one => hit(rect, one, -1)) && !pieces.some(item => (item.type === 'court' || item.wide) && hit(rect, item, .4));
  const tree = (u, v, size, gap = .8) => { const rect = boxAt(u, v, size, size); return free(rect, gap) ? plant('tree', rect) : null; };
  // Beds along the walls that look to the front and to the garden, with room at every door.
  if (!dense && site.kind !== 'castle' && site.kind !== 'dock' && (green || base === 'earth' || base === 'stone')) {
    const sides = town ? [] : ['front', ...(pieces.some(item => item.type === 'garden' && sideAt(item) === 'back') ? ['back'] : [])];
    for (const side of sides) for (const part of house) {
      const v = side === 'front' ? part.y + part.height + .5 : part.y - 3.1;
      if (house.some(one => one !== part && one.x < part.x + part.width - 1 && one.x + one.width > part.x + 1 && (side === 'front' ? one.y > part.y : one.y < part.y) && !(side === 'front' ? one.y > part.y + part.height + 4 : one.y + one.height < part.y - 4))) continue;
      let from = null;
      for (let u = part.x + 1; u <= part.x + part.width; u += 1) {
        const fits = u < part.x + part.width - 1 && free({ x: u, y: v, width: 1, height: 2.6 }, .5) && Math.abs(u - du) > wide / 2 + 1.4 && !doors.some(door => door.side === side && Math.abs(door.u - u) < 2.6);
        if (fits && from === null) from = u;
        if (!fits && from !== null) { if (u - from >= 4) plant('border', { x: from, y: v, width: u - from, height: 2.6 }); from = null; }
      }
    }
  }
  if (town || hamlet) plots();
  // A town house has its garden beside it, in a paved town on the side where nobody works.
  const plot = { ...I };
  if (town) {
    plot.y = lane ? lane.points[0][1] + lane.width / 2 + 2 : 2; plot.height = front - 3 - plot.y;
    if (!green && ['stone', 'earth'].includes(base)) { const from = resting === 'right' ? M + W + 2 : plot.x, rect = { ...plot, x: from, width: (resting === 'right' ? plot.x + plot.width : M - 2) - from }; if (rect.width > 8 && rect.height > 8 && !pieces.some(item => !item.whole && !item.under && ['court', 'stable', 'hay', 'cart'].includes(item.type) && hit(item, rect)) && !ways.some(way => way.side && way.legs.some(leg => hit(leg, rect)))) Object.assign(plot, plant('lawn', rect, { under: true })); }
  }
  const approachLong = gateV - doorV, stately = ['estate', 'school', 'church', 'hall'].includes(site.kind);
  if (green && !dense && !town) {
    if (stately && approachLong > 24 && !pieces.some(item => item.type === 'tree' && Math.abs(mid(item).x - du) < wide / 2 + 9)) {
      // An avenue: pairs of trees, the same on both sides.
      const size = 8.4, off = wide / 2 + size / 2 + 1.6, first = drive.round ? drive.round.y : doorV + 9, pairs = [];
      for (let v = doorV + 9; v < gateV - 5; v += 10.5) { const a = boxAt(du - off, v, size, size), b = boxAt(du + off, v, size, size); if (first && drive.round && Math.abs(v - drive.round.y) < drive.round.r + size / 2 + 1) continue; if (free(a, .8) && free(b, .8)) pairs.push(a, b); }
      for (const rect of pairs) plant('tree', rect);
    } else if (!stately && approachLong > 7) {
      // A garden path between two narrow beds.
      const to = Math.min(gateV - 1.6, doorV + 26), h = to - doorV - 3; if (h > 4) for (const side of [-1, 1]) { const rect = { x: du + side * (wide / 2 + 1.5) - 1.1, y: doorV + 2.4, width: 2.2, height: h }; if (site.kind === 'home' && free(rect, .3)) plant('border', rect); }
    }
    // Two trees frame the front of the house, off its corners.
    if (site.kind !== 'castle') { const v = front + 9, a = M - 8, b = M + W + 8; if (free(boxAt(a, v, 10, 10), 1) && free(boxAt(b, v, 10, 10), 1)) for (const u of [a, b]) tree(u, v, 10, 1); }
  }
  if ((green || town && ['stone', 'earth'].includes(base)) && !dense) {
    // A belt of trees along the inside of the boundary, at even steps, thicker at the corners.
    const edge = town ? plot : bounds ? I : { x: 1, y: I.y, width: LW - 2, height: I.height }, wooded = side => woods.some(item => item.side === side) || later.some(item => item.side === side && item.spec.type.id !== 'forest');
    if (edge && site.kind !== 'castle') for (const side of ['back', 'left', 'right']) {
      if (wooded(side) && !bounds || town && side === working) continue;
      const across = side === 'back', length = across ? edge.width : edge.height, count = Math.floor(length / 11.5);
      for (let n = 0; n < count; n++) { const at = length * (n + .5) / count, size = 8 + (hashOf(`${seed}/${side}/${n}`) % 3) * 1.4, inset = size / 2 + .6; const off = bounds || town ? 0 : (chance(`j${side}${n}`) - .5) * 4, deep = bounds || town ? 0 : chance(`k${side}${n}`) * 4; if (bounds || chance(`m${side}${n}`) < (town ? .6 : .85)) tree(across ? edge.x + at + off : side === 'left' ? edge.x + inset + deep : edge.x + edge.width - inset - deep, across ? edge.y + inset + deep : edge.y + at + off, size, .9); }
    }
    // Over the road, and outside the fence, the country goes on: a loose line of trees.
    const beyond = street && !town ? street.points[0][1] + street.width / 2 : null;
    if (beyond && LD - beyond > 9 && !wooded('front')) for (let n = 0, count = Math.floor(LW / 13); n < count; n++) tree(LW * (n + .5) / count, beyond + 6 + chance(`o${n}`) * Math.max(0, LD - beyond - 12), 8.5 + chance(`q${n}`) * 2.5, 1);
    // What is still wide open gets a grove: one large tree, two smaller, and bushes at their feet.
    const open = () => {
      let best = null;
      for (let u = plot.x + 7; u < plot.x + plot.width - 7; u += 3) for (let v = plot.y + 7; v < plot.y + plot.height - 7; v += 3) {
        if (Math.abs(u - du) < wide / 2 + 8 && v > front) continue;
        let r = Math.min(u - plot.x, plot.x + plot.width - u, v - plot.y, plot.y + plot.height - v, 16);
        for (const one of taken) { const dx = Math.max(one.x - u, 0, u - one.x - one.width), dy = Math.max(one.y - v, 0, v - one.y - one.height); r = Math.min(r, Math.hypot(dx, dy)); if (best && r <= best.r) break; }
        if (best && r <= best.r) continue;
        for (const way of ways) for (const leg of way.legs) { const dx = Math.max(leg.x - u, 0, u - leg.x - leg.width), dy = Math.max(leg.y - v, 0, v - leg.y - leg.height); r = Math.min(r, Math.hypot(dx, dy)); }
        if (!best || r > best.r) best = { u, v, r };
      }
      return best;
    };
    for (let n = 0; n < 7; n++) {
      const at = open();
      if (!at || at.r < 8.5) break;
      const turn = chance(`g${n}`) * Math.PI * 2, spot = (angle, far) => [at.u + Math.cos(turn + angle) * far, at.v + Math.sin(turn + angle) * far];
      if (at.r > 11) { for (const [angle, size] of [[0, 9.6], [2.2, 7.6], [4.2, 7]]) tree(...spot(angle, 5), size, .2); for (const angle of [1.1, 3.2]) { const rect = boxAt(...spot(angle, 6.4), 2.6, 2.6); if (free(rect, .1)) plant('bush', rect); } } else tree(at.u, at.v, 9.4, .4);
      taken.push(boxAt(at.u, at.v, 12, 12));
    }
  }
  // A fence to the plot next door.
  function plots() {
    const backTo = lane ? lane.points[0][1] + lane.width / 2 + 1.5 : 2;
    for (const [side, u] of [['left', M - ALLEY.left + 1], ['right', M + W + ALLEY.right - 1]]) {
      if (!pieces.some(item => item.whole && (side === 'left' ? item.x < M / 2 : item.x > M + W))) continue;
      const strip = { x: u - .5, y: backTo, width: 1, height: front - (town ? 4 : 0) - backTo };
      for (let n = 0; n < 12 && strip.height > 6 && !clear(strip, .2); n++) strip.height -= 3;
      if (u > 1 && u < LW - 1 && strip.height >= 6 && clear(strip, .2)) rings.push({ type: 'fence', name: '', key: -1, box: null, sides: [{ side: 'left', ...strip }], gaps: [], small: true });
    }
  }

  // ---- Turned to the building's own way ----
  const turnSide = SIDE_OF[main.wall];
  const point = ([u, v]) => out(u, v).map(r1), edge = outBox(frame);
  const upright = new Set(['tree', 'bush', 'lamp', 'sign', 'statue', 'fountain', 'well', 'flag', 'fire', 'stump', 'tent', 'tower', 'gazebo']);
  const place = item => { const rect = outBox(item); if (!sideways || !upright.has(item.type) && item.type !== 'piece' && item.type !== 'prop') return rect; const c = mid(rect); return { x: r1(c.x - item.width / 2), y: r1(c.y - item.height / 2), width: r1(item.width), height: r1(item.height) }; };
  return {
    ...edge, built: house.map(outBox), mass: { rings: mass.rings, yards: mass.yards }, ground: base, season: base === 'snow' || /\bsnow\w*\b/u.test(fold(sky)) ? 'snow' : /\b(?:autumn|fall|october|november|(?:fallen|red|golden|orange|dead|dry) leaves)\b/u.test(fold(`${sky} ${record?.floor ?? ''} ${record?.state ?? ''}`)) ? 'autumn' : '', told, seed,
    modern: MODERN.test(surroundings) || specs.some(spec => /\b(?:cars?|asphalt|highway|parking|street ?lights?)\b/u.test(spec.said)),
    roof: /\bthatch\w*\b/u.test(roofed) ? 'thatch' : /\b(?:(?:red|clay|terracotta|orange)[- ](?:tiles?|tiled|roof\w*)|tiled roof|roof tiles)\b/u.test(roofed) ? 'tiles' : /\b(?:shingles?|shingled|wooden roof|plank roof)\b/u.test(roofed) ? 'shingles' : '',
    front: main.wall, door: { x: r1(main.x), y: r1(main.y), wall: main.wall }, doors: others.map(({ x, y, wall }) => ({ x: r1(x), y: r1(y), wall })),
    ways: ways.map(({ type, name, width, points, round, main: own, side }) => ({ type, name, width: r1(width), points: points.map(point), ...(round ? { round: { ...Object.fromEntries(['x', 'y'].map((key, at) => [key, point([round.x, round.y])[at]])), r: r1(round.r) } } : {}), ...(own ? { main: true } : {}), ...(side ? { side: turnSide[side] } : {}) })),
    rings: rings.map(ring => ({ type: ring.type, name: ring.name, sides: ring.sides.map(side => ({ side: turnSide[side.side], ...outBox(side), gaps: ring.gaps.filter(gap => gap.side === side.side).map(gap => { const across = isAcross(side.side), a = across ? out(gap.at, side.y) : out(side.x, gap.at); return { at: r1(turnSide[side.side] === 'north' || turnSide[side.side] === 'south' ? a[0] : a[1]), width: r1(gap.width) }; }) })) })),
    pieces: pieces.map(({ key, x, y, width, height, side, whole, ...item }) => ({ ...item, ...(whole ? { whole: outBox(whole) } : {}), ...(side ? { side: turnSide[side] } : {}), ...(item.type === 'tree' ? { kind: treeKind(item.name) } : {}), ...(lines[key]?.note ? { note: lines[key].note } : {}), ...(lines[key]?.use ? { use: true } : {}), ...(key >= 0 ? { line: key } : {}), ...place({ ...item, x, y, width, height }) })),
    trees: trees.map(({ kind, cx, cy, ...item }) => ({ kind, ...outBox(item) })),
  };
}
const DOWN = { front: [0, 1], back: [0, -1], left: [-1, 0], right: [1, 0] }, DOWN_PLAN = { south: [0, 1], north: [0, -1], west: [-1, 0], east: [1, 0] };
