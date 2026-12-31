// What makes a room look lived in, set out the way somebody would furnish it: a cupboard in the middle
// of a free stretch of wall, a picture above it and something on it, a pair of plants in the corners, a
// table by the armchair. Nothing stands where a bed, a bath, a hearth or a door is used from, and nothing
// hangs on a wall whose face is not seen. It only fills what the story leaves open, in the style of that
// kind of room, and never a room the story calls bare. It is drawn, not told: the AI hears nothing of it
// and it costs no tokens.
import { hashOf, jointsAround, nameIn, openingsAround, placer, roomType } from './building-furnish.js';
import { pieceNamed, pieceOf } from './building-pieces.js';
import { isObstacle } from './building-ways.js';

const fold = text => String(text ?? '').toLowerCase(), r2 = value => Math.round(value * 100) / 100;
// walls: pictures and the like. lights: what hangs in pairs. corners: pairs and single things for them.
// floor: what stands at a free wall, the most fitting first; '+' is a small group side by side.
// tops: what lies on it. rug: whether that kind of room has one.
const STYLES = {
  bedroom: { walls: ['Painting', 'Tapestry', 'Small painting', 'Mirror'], lights: 'Wall lamp', corners: ['Potted plant', 'Coat rack', 'Tall fern'], tops: ['Vase of flowers', 'Books', 'Water jug', 'Letters'], floor: ['Dresser', 'Bookcase', 'Chest', 'Dresser'], rug: 'Rug' },
  living: { walls: ['Landscape painting', 'Portrait', 'Mirror', 'Tapestry'], lights: 'Wall lamp', corners: ['Potted plant', 'Tall fern', 'Bust'], tops: ['Vase of flowers', 'Books', 'Tea set', 'Candles'], floor: ['Bookcase', 'Sideboard', 'Grandfather clock', 'Display case'], rug: 'Rug' },
  study: { walls: ['Portrait', 'Wall map', 'Painting'], lights: 'Wall lamp', corners: ['Potted plant', 'Globe', 'Bust'], tops: ['Papers', 'Books', 'Bottles'], floor: ['Bookcase', 'Filing cabinet', 'Display case', 'Grandfather clock'], rug: 'Rug' },
  library: { walls: ['Portrait', 'Wall map', 'Tapestry'], lights: 'Wall lamp', corners: ['Potted plant', 'Globe', 'Bust'], tops: ['Books', 'Scrolls', 'Candles'], floor: ['Bookcase', 'Bookcase', 'Display case', 'Bench'], rug: 'Rug' },
  kitchen: { walls: ['Pot rack', 'Spice rack', 'Hanging herbs'], lights: 'Wall lamp', corners: ['Potted herbs', 'Barrel'], tops: ['Bread', 'Bottles', 'Fruit bowl', 'Plates'], floor: ['Pantry shelf', 'Barrel+Sacks', 'Crate+Basket', 'Butcher\'s block'] },
  dining: { walls: ['Landscape painting', 'Portrait', 'Mirror', 'Tapestry'], lights: 'Wall lamp', corners: ['Potted plant', 'Tall fern', 'Bust'], tops: ['Candles', 'Vase of flowers', 'Fruit bowl', 'Bottles'], floor: ['Sideboard', 'Display case', 'Grandfather clock', 'Wine rack'], rug: 'Rug' },
  bath: { walls: ['Mirror', 'Towel hooks'], lights: 'Wall lamp', corners: ['Potted plant', 'Laundry basket'], tops: ['Towels', 'Bottles'], floor: ['Linen cabinet', 'Bench'], rug: 'Bath mat' },
  entrance: { walls: ['Mirror', 'Portrait', 'Tapestry', 'Landscape painting'], lights: 'Wall lamp', corners: ['Potted plant', 'Coat rack', 'Suit of armor'], tops: ['Vase of flowers', 'Letters', 'Candles'], floor: ['Console table', 'Bench', 'Console table'], rug: 'Rug' },
  hallway: { walls: ['Painting', 'Portrait', 'Tapestry', 'Mirror', 'Landscape painting'], lights: 'Wall lamp', corners: ['Potted plant', 'Tall fern', 'Bust'], tops: ['Vase of flowers', 'Candles', 'Vase'], floor: ['Console table', 'Bench', 'Bust', 'Potted plant'], rug: 'Runner' },
  tavern: { walls: ['Notice board', 'Mounted antlers', 'Painting', 'Trophy'], lights: 'Wall lamp', corners: ['Coat rack', 'Barrel', 'Potted plant'], tops: ['Mugs', 'Candles', 'Bread', 'Bottles'], floor: ['Barrel+Barrel', 'Wine rack', 'Bench', 'Crate+Sacks'] },
  throne: { walls: ['Banner', 'Tapestry', 'Banner'], lights: 'Wall torch', corners: ['Brazier', 'Suit of armor'], tops: ['Candles', 'Vase of flowers'], floor: ['Suit of armor', 'Statue', 'Bench', 'Statue'], rug: 'Carpet' },
  ballroom: { walls: ['Mirror', 'Tapestry', 'Portrait', 'Mirror'], lights: 'Wall lamp', corners: ['Tall fern', 'Statue'], tops: ['Vase of flowers', 'Goblets', 'Candles'], floor: ['Side table', 'Statue', 'Bench', 'Console table'], rug: 'Carpet' },
  chapel: { walls: ['Tapestry', 'Icon painting', 'Banner'], lights: 'Wall torch', corners: ['Statue', 'Potted plant'], tops: ['Holy book', 'Candles', 'Vase of flowers'], floor: ['Statue', 'Candle stand'], rug: 'Carpet' },
  infirmary: { walls: ['Notice board', 'Mirror', 'Medicine shelf'], lights: 'Wall lamp', corners: ['Potted herbs', 'Laundry basket'], tops: ['Bottles', 'Towels', 'Papers', 'Water jug'], floor: ['Medicine cabinet', 'Linen cabinet', 'Bench'] },
  training: { walls: ['Banner', 'Mounted trophy', 'Notice board'], lights: 'Wall torch', corners: ['Training dummy', 'Suit of armor'], tops: ['Towels', 'Water jug'], floor: ['Weapon rack', 'Bench', 'Chest', 'Barrel+Barrel'] },
  music: { walls: ['Portrait', 'Tapestry', 'Mirror'], lights: 'Wall lamp', corners: ['Potted plant', 'Bust'], tops: ['Sheet music', 'Vase of flowers', 'Candles'], floor: ['Music shelf', 'Settee', 'Sideboard'], rug: 'Rug' },
  nursery: { walls: ['Small painting', 'Tapestry', 'Small painting'], lights: 'Wall lamp', corners: ['Potted plant', 'Toy basket'], tops: ['Books', 'Flowers'], floor: ['Dresser', 'Bookcase', 'Toy chest'], rug: 'Rug' },
  garden: { walls: ['Hanging herbs', 'Wall shelf'], lights: 'Wall lamp', corners: ['Tall fern', 'Potted palm'], tops: ['Flowers', 'Tea set'], floor: ['Potted palm+Flower pots', 'Bench', 'Potted plant', 'Statue', 'Shrub+Shrub'] },
  storage: { walls: ['Tool rack', 'Wall hooks'], lights: 'Wall lamp', corners: ['Barrel', 'Sacks'], tops: ['Jars', 'Bottles'], floor: ['Crate+Crate', 'Shelves', 'Barrel+Barrel', 'Sacks+Crate', 'Chest'] },
  class: { walls: ['Wall map', 'Notice board', 'Framed certificate'], lights: 'Wall lamp', corners: ['Potted plant', 'Globe'], tops: ['Books', 'Papers'], floor: ['Bookcase', 'Lockers'] },
  smithy: { walls: ['Tool rack', 'Wall hooks'], lights: 'Wall torch', corners: ['Barrel', 'Firewood'], tops: ['Daggers', 'Jug'], floor: ['Weapon rack', 'Crate+Barrel', 'Chest', 'Sacks+Crate'] },
  shop: { walls: ['Notice board', 'Wall shelf', 'Painting'], lights: 'Wall lamp', corners: ['Potted plant', 'Barrel'], tops: ['Jars', 'Bottles', 'Ledger', 'Vase'], floor: ['Goods shelf', 'Display case', 'Barrel+Crate', 'Goods shelf'] },
  rough: { walls: ['Wall hooks'], lights: 'Wall torch', corners: ['Barrel', 'Bucket'], tops: ['Candles', 'Jug'], floor: ['Crate+Barrel', 'Sacks'] },
  room: { walls: ['Painting', 'Mirror', 'Tapestry'], lights: 'Wall lamp', corners: ['Potted plant', 'Tall fern'], tops: ['Vase of flowers', 'Books', 'Candles'], floor: ['Bookcase', 'Cabinet', 'Chest'], rug: 'Rug' },
};
STYLES.great = STYLES.throne; STYLES.cell = STYLES.rough;
const ROUGH = /\b(?:cells?|dungeons?|prisons?|jails?|gaols?|torture|oubliette|caves?|caverns?|sewers?|barns?|stables?|sheds?|crypts?|tombs?|catacombs?|mines?|tunnels?|ruins?|shacks?)\b/;
// A room the story keeps empty stays so; one that has seen better days gets the little that is left.
const EMPTY = /\b(?:(?:almost |nearly |completely |entirely )?(?:bare|empty|unfurnished|emptied|stripped|cleared out|spartan|austere|spare(?:ly)?|sparse(?:ly)?)|nothing (?:but|else|in it))\b(?! (?:bottles?|jars?|cups?|glass\w*|hooks?|wood\w*|stone|walls?|floor\w*|feet|hands?))/, WORN = /\b(?:abandoned|derelict|ruined|burn(?:t|ed)[- ]?out|looted|ransacked|long unused|decay\w*|dilapidated|crumbling)\b/;
// Later times have other lamps and pictures.
const MODERN = /\b(?:apartments?|flats?|school|academy|hospital|clinic|office|mall|stations?|hotel|motel|condo\w*|penthouse|garage|gym|campus|dormitor\w+|diner|cafe|loft|studio|supermarket|airport|precinct|laborator\w+|lab)\b/;
const NOW = new Map(Object.entries({ 'Tapestry': 'Poster', 'Wall torch': 'Wall lamp', 'Candles': 'Table lamp', 'Inkwell and quill': 'Laptop', 'Trophy': 'Framed certificate', 'Mounted antlers': 'Poster', 'Suit of armor': 'Tall fern', 'Portrait': 'Framed photograph', 'Hanging herbs': 'Poster', 'Banner': 'Poster', 'Firewood': 'Waste bin', 'Goblets': 'Glasses', 'Water jug': 'Glasses', 'Grandfather clock': 'Television' }));

// What hangs above a piece at the wall, where that says something; and what may lie on one.
const ABOVE = { sink: 'Mirror', vanity: 'Mirror', dresser: 'Mirror', stove: '', bookshelf: '', wardrobe: '', cabinet: '', clock: '', winerack: '', weaponrack: '', easel: '', stairs: '' };
const LAID = new Set(['table', 'nightstand', 'counter', 'dresser', 'cabinet', 'workbench', 'altar']);
const SIDES = ['north', 'south', 'west', 'east'];
const UPRIGHT = new Set(['plant', 'statue', 'armorstand', 'coatrack', 'barrel', 'basket', 'globe', 'brazier', 'dummy', 'lamp', 'vase', 'candles']);
const without = (runs, from, to) => runs.flatMap(([low, high]) => to <= low || from >= high ? [[low, high]] : [[low, from], [to, high]].filter(([a, b]) => b - a > .3));

// What to add to a room that has these pieces already: furniture records in the room's own coordinates.
export function decorate(location, room, pieces, { record = null, limit = 18 } = {}) {
  const name = nameIn(location.name, room.name), type = roomType(name, room.kind), said = fold([record?.story, record?.state].filter(Boolean).join('. ')), all = fold(`${name} ${location.name}`);
  if (limit <= 0 || type === 'stairs' || EMPTY.test(said)) return [];
  const rough = ROUGH.test(fold(name)) || ROUGH.test(all) && !/\bstud(?:y|io)\b/.test(all), worn = WORN.test(said) || WORN.test(all), sparse = rough || worn, style = STYLES[sparse ? 'rough' : type] ?? STYLES.room, modern = MODERN.test(all) && !rough;
  const seed = hashOf(`${fold(location.name)}/${fold(name)}/decor`), W = room.width, H = room.height, area = W * H, hall = room.kind === 'hall', openings = [...openingsAround(location, room), ...jointsAround(location, room)];
  // A room the story has furnished to the last picture needs no more than a few touches.
  const told = pieces.filter(item => item.key).length, most = Math.min(limit, told ? Math.max(5, 16 - told) : limit), spare = told < 12;
  const p = placer(room, 'north', openings, pieces.length + most, pieces), added = [];
  p.clear = true; p.tidy = true;
  const now = one => modern ? NOW.get(one) ?? one : one, has = (...types) => p.items.some(item => types.includes(item.type)), taken = new Set(pieces.map(item => fold(item.name)));
  const steps = new Map();
  // The next thing of a list; every list starts somewhere else in every room.
  const next = (list, from = 0) => {
    for (let tries = 0; tries < list.length; tries++) { const step = steps.get(list) ?? from; steps.set(list, step + 1); const one = now(list[step % list.length]); if (!taken.has(fold(one)) || step >= list.length) { taken.add(fold(one)); return one; } }
    return now(list[0]);
  };
  const put = (one, x, y, turn = 0, { w, d, mate, scale = 1 } = {}) => {
    const kind = pieceNamed(one), base = pieceOf(kind), item = p.put(kind, r2((w ?? base.w) * scale), r2((d ?? base.d) * scale), r2(x), r2(y), turn, one, mate);
    if (item) added.push(item);
    return item;
  };
  const take = item => { p.take(item); added.splice(added.indexOf(item), 1); };
  const sizeOf = one => { const base = pieceOf(pieceNamed(one)); return [base.w, base.d]; };
  const long = side => side === 'north' || side === 'south' ? W : H;
  // Where along a wall nothing stands within reach of it, and no door or passage opens.
  const runs = (side, deep, ways = .5) => {
    let list = [[side === 'west' || side === 'east' ? 1.4 : .4, long(side) - .4]];
    const flat = side === 'north' || side === 'south', strip = side === 'north' ? { x: 0, y: 0, width: W, height: 1 + deep } : side === 'south' ? { x: 0, y: H - .4 - deep, width: W, height: deep + .4 } : side === 'west' ? { x: 0, y: 0, width: .4 + deep, height: H } : { x: W - .4 - deep, y: 0, width: deep + .4, height: H };
    for (const item of openings) if (item.wall === side && item.type !== 'window') list = without(list, item.offset - ways, item.offset + item.width + ways);
    for (const item of p.items) if (isObstacle(item.type) && item.x < strip.x + strip.width && item.x + item.width > strip.x && item.y < strip.y + strip.height && item.y + item.height > strip.y) list = without(list, (flat ? item.x : item.y) - .3, (flat ? item.x + item.width : item.y + item.height) + .3);
    return list;
  };
  // Beside the runner of a hallway: how deep a thing may be and still leave the carpet free.
  const runner = p.items.find(item => item.type === 'rug'), strips = { north: runner && W > H ? runner.y - 1 : 1.2, south: runner && W > H ? H - .4 - runner.y - runner.height : 1.2, side: runner && H >= W ? Math.min(runner.x, W - runner.x - runner.width) - .4 : 1.2 };
  // A room has only so many of a kind.
  const MOST = { winerack: 1, clock: 1, globe: 1, chest: 1, displaycase: 2, bench: 2, dresser: 2, weaponrack: 2, cabinet: 3, bookshelf: type === 'library' ? 9 : 2, statue: 2, armorstand: 2, plant: hall ? 6 : 5, sofa: 1 };
  const enough = one => { const kind = pieceNamed(now(one.split('+')[0])); return p.items.filter(item => item.type === kind).length >= (MOST[kind] ?? 4); };
  // At a wall, its middle at `at` along it.
  const atWall = (one, side, at, scale = 1) => {
    const kind = pieceNamed(one), tall = pieceOf(kind).tall || hall;
    // In a hallway it is as slim as the strip beside the runner.
    if (hall) { const slim = (side === 'north' ? strips.north : side === 'south' ? strips.south : strips.side) / sizeOf(one)[1]; if (slim < .68) return null; scale = Math.min(1, slim); }
    const [w, d] = sizeOf(one).map(value => value * scale);
    return side === 'north' ? put(one, at - w / 2, tall ? 1 : 1.4, 0, { scale }) : side === 'south' ? put(one, at - w / 2, H - .4 - d, 180, { scale }) : side === 'west' ? put(one, .4, at - w / 2, 270, { scale }) : put(one, W - .4 - d, at - w / 2, 90, { scale });
  };

  // A rug under the seats, or beside the bed: whole, and not half under a cupboard.
  if (style.rug && !has('rug') && !hall && area >= 36 && spare) {
    const group = ['sofa', 'table', 'bed', 'fourposter', 'desk', 'bath'].map(kind => p.items.find(item => item.type === kind)).find(Boolean), beds = group && /bed|fourposter/.test(group.type), tub = group?.type === 'bath';
    const seats = group && !beds && !tub ? p.items.filter(item => ['sofa', 'table', 'armchair'].includes(item.type) && Math.hypot(item.x + item.width / 2 - group.x - group.width / 2, item.y + item.height / 2 - group.y - group.height / 2) < 5) : [];
    const box = tub ? null : beds ? { x: group.x - 1.2, y: group.y - (group.rotation % 180 ? 1.2 : 0), width: group.width + 2.4, height: group.height + (group.rotation % 180 ? 2.4 : 1.2) } : seats.length ? { x: Math.min(...seats.map(item => item.x)) - .8, y: Math.min(...seats.map(item => item.y)) - .8, width: 0, height: 0 } : { x: W * .25, y: H * .3, width: W * .5, height: H * .45 };
    if (box) {
      if (seats.length) { box.width = Math.max(...seats.map(item => item.x + item.width)) + .8 - box.x; box.height = Math.max(...seats.map(item => item.y + item.height)) + .8 - box.y; }
      for (const by of [0, .4, .8]) {
        const x = Math.max(.6, box.x + by), y = Math.max(1.5, box.y + by), w = Math.min(W - .6, box.x + box.width - by) - x, d = Math.min(H - .6, box.y + box.height - by) - y, own = new Set([group, ...seats]);
        if (w < 2 || d < 1.6 || p.items.some(item => !own.has(item) && isObstacle(item.type) && item.x < x + w && item.x + item.width > x && item.y < y + d && item.y + item.height > y)) continue;
        if (put(now(style.rug), x, y, 0, { w, d })) break;
      }
    } else if (tub) { const { x, y, width, height, rotation } = group, [w, d] = rotation % 180 ? [1.4, 2.2] : [2.2, 1.4]; put(now(style.rug), rotation === 270 ? x + width + .15 : rotation === 90 ? x - w - .15 : x + width / 2 - w / 2, rotation === 0 ? y + height + .15 : rotation === 180 ? y - d - .15 : y + height / 2 - d / 2, 0, { w, d }); }
  }
  // A small table with a lamp at the free end of a sofa, or beside an armchair that has none in reach.
  const near = (item, kinds, by) => p.items.some(one => kinds.includes(one.type) && one.x < item.x + item.width + by && one.x + one.width > item.x - by && one.y < item.y + item.height + by && one.y + one.height > item.y - by);
  if (spare && !sparse && !hall) for (const seat of p.items.filter(item => item.type === 'sofa' || item.type === 'armchair').slice(0, 3)) {
    if (near(seat, ['table', 'nightstand', 'desk', 'lamp'], seat.type === 'sofa' ? .6 : 1.6) && seat.type !== 'sofa' || added.filter(item => item.name === 'Side table').length > 1) continue;
    const flat = seat.rotation % 180 === 0, back = { 0: [0, 0], 180: [0, 1], 90: [1, 0], 270: [0, 0] }[seat.rotation ?? 0], spots = flat ? [[seat.x + seat.width + .25, seat.y + back[1] * (seat.height - 1.1)], [seat.x - 1.35, seat.y + back[1] * (seat.height - 1.1)]] : [[seat.x + back[0] * (seat.width - 1.1), seat.y - 1.35], [seat.x + back[0] * (seat.width - 1.1), seat.y + seat.height + .25]];
    p.ignore = seat;
    for (const [x, y] of spots) { const table = put('Side table', x, y, 0, { w: 1.1, d: 1.1 }); if (table) { put('Table lamp', x + .13, y + .13, 0, { w: .84, d: .84, mate: table }); break; } }
    p.ignore = null;
  }
  // The free walls: the longest stretch first, each thing in the middle of its own. What is left on both
  // sides of it gets two of a kind, so a wall looks the same from either end.
  const covered = () => p.items.reduce((sum, item) => sum + (isObstacle(item.type) ? item.width * item.height : 0), 0), goal = (sparse ? .14 : hall ? .16 : type === 'storage' ? .34 : .27) * area, pieceMost = spare ? sparse ? 2 : hall ? Math.min(6, Math.round(Math.max(W, H) / 4.5)) : 7 : 2;
  const groupOf = one => one.split('+'), widthOf = one => groupOf(one).reduce((sum, part) => sum + sizeOf(now(part))[0] + .15, -.15);
  const stand = (one, side, at) => {
    const parts = groupOf(one).map(now); let from = at - widthOf(one) / 2; const done = [];
    for (const part of parts) { const w = sizeOf(part)[0], item = atWall(part, side, from + w / 2); if (!item) { done.forEach(take); return null; } done.push(item); from += w + .15; }
    return done;
  };
  const refused = new Set();
  let stood = 0;
  while (stood < pieceMost && covered() < goal && added.length < most) {
    const open = SIDES.flatMap(side => runs(side, 2.1).filter(([from, to]) => to - from >= 2.2).map(([from, to]) => ({ side, from, to, size: to - from }))).filter(run => !refused.has(`${run.side}${r2(run.from)}`)).sort((a, b) => b.size - a.size || SIDES.indexOf(a.side) - SIDES.indexOf(b.side));
    const run = open[0];
    if (!run) break;
    const twin = open.find(other => other !== run && other.side === run.side && Math.abs(other.size - run.size) < .8), room_ = run.size - (hall ? 1.4 : .8), list = style.floor.filter(one => widthOf(one) <= room_);
    let done = false;
    for (let tries = 0; tries < list.length && !done; tries++) {
      const one = list[((steps.get('floor') ?? seed % 2) + tries) % list.length], middle = (run.from + run.to) / 2;
      if (enough(one)) continue;
      const first = stand(one, run.side, middle);
      if (!first) continue;
      if (twin && stood + 2 <= pieceMost && !enough(one)) { if (stand(one, twin.side, (twin.from + twin.to) / 2)) stood++; }
      steps.set('floor', (steps.get('floor') ?? seed % 2) + tries + 1); stood++; done = true;
    }
    if (!done) refused.add(`${run.side}${r2(run.from)}`);
  }
  // Corners: two of a kind where both ends of a wall are free, one thing otherwise.
  const corner = (one, side, end) => { const scale = hall ? Math.min(1, (W > H ? strips[side] : strips.side) / sizeOf(one)[1]) : 1, [w, d] = sizeOf(one).map(value => value * scale), tall = pieceOf(pieceNamed(one)).tall || hall; return scale < .68 ? null : put(one, end ? W - .4 - w : .4, side === 'north' ? tall ? 1 : 1.4 : H - .4 - d, 0, { scale }); };
  const away = (x, y) => openings.every(item => item.type !== 'joint' || Math.abs({ north: y, south: H - y, west: x, east: W - x }[item.wall]) > 2.4 || (item.wall === 'north' || item.wall === 'south' ? x < item.offset - .3 || x > item.offset + item.width + .3 : y < item.offset - .3 || y > item.offset + item.width + .3));
  let filled = p.items.filter(item => UPRIGHT.has(item.type) && (item.x < 1.6 || item.x + item.width > W - 1.6) && (item.y < 2.4 || item.y + item.height > H - 1.6)).length;
  const cornerMost = spare ? Math.min(sparse ? 1 : hall ? 2 : 4, Math.max(1, Math.round(area / 38))) : 1;
  for (const side of seed & 1 ? ['north', 'south'] : ['south', 'north']) {
    if (filled >= cornerMost || added.length >= most) break;
    const one = next(style.corners, has('plant') ? 1 : 0), y = side === 'north' ? 1.5 : H - 1;
    const pair = [0, 1].map(end => filled < cornerMost && away(end ? W - 1 : 1, y) ? corner(one, side, end) : null).filter(Boolean);
    filled += pair.length;
  }
  // Pictures and lamps, on the wall whose face is seen: over what stands there, then in the middle of what
  // is left of it, with lamps on both sides of a hearth, a door or a window.
  const HUNG = { has: type => pieceOf(type).where === 'hang' };
  const wall = () => { let list = [[.3, W - .3]]; for (const item of openings) if (item.wall === 'north') list = without(list, item.offset - .25, item.offset + item.width + .25); for (const item of p.items) if (HUNG.has(item.type) && item.y < 1.2) list = without(list, item.x - .3, item.x + item.width + .3); return list; };
  const hang = (one, middle) => { const [w] = sizeOf(one); return wall().some(([from, to]) => middle - w / 2 >= from - .01 && middle + w / 2 <= to + .01) && added.length < most ? put(one, middle - w / 2, .4) : null; };
  const pictures = p.items.filter(item => HUNG.has(item.type) && item.type !== 'sconce' && item.type !== 'curtain').length, pictureMost = Math.max(0, (sparse ? 1 : Math.min(hall ? 5 : 4, Math.max(1, Math.round(W / 4.5)))) - pictures);
  let hung = 0;
  const below = p.items.filter(item => item.rotation === 0 && item.y < 2.6 && (isObstacle(item.type) || item.type === 'fireplace') && !UPRIGHT.has(item.type)).sort((a, b) => Number(b.type === 'fireplace') - Number(a.type === 'fireplace') || b.width - a.width);
  for (const item of below) if (hung < pictureMost && ABOVE[item.type] !== '') { const one = ABOVE[item.type] && !has('mirror') ? 'Mirror' : next(style.walls, seed % style.walls.length); if (hang(one, item.x + item.width / 2)) hung++; }
  if (!has('sconce') && (spare || !pictures)) {
    const light = now(style.lights), [w] = sizeOf(light), hearth = p.items.find(item => item.type === 'fireplace' && item.y < 2), at = [...hearth ? [[hearth.x, hearth.x + hearth.width]] : [], ...openings.filter(item => item.wall === 'north' && item.type !== 'joint').sort((a, b) => Number(b.type === 'door') - Number(a.type === 'door')).map(item => [item.offset, item.offset + item.width])];
    let pairs = 0;
    for (const [from, to] of at) { if (pairs >= (W > 16 ? 2 : 1)) break; const left = hang(light, from - .35 - w / 2), right = left && hang(light, to + .35 + w / 2); if (left && !right) take(left); else if (right) pairs++; }
    if (!pairs && !at.length && W >= 7) { const middle = W / 2, left = hang(light, middle - W * .2), right = left && hang(light, middle + W * .2); if (left && !right) take(left); }
  }
  for (let tries = 0; tries < 6 && hung < pictureMost; tries++) {
    const [from, to] = wall().sort((a, b) => b[1] - b[0] - a[1] + a[0])[0] ?? [0, 0], one = to - from >= 2.6 && next(style.walls, seed % style.walls.length);
    if (!one || !hang(one, (from + to) / 2)) break;
    hung++;
  }
  // Something on the tables and cupboards with nothing on them: in the middle, three on a long table.
  let laid = 0;
  for (const host of p.items.filter(item => LAID.has(item.type) && !/shel(?:f|ves)|locker|filing/i.test(item.name))) {
    if (laid >= (sparse ? 1 : 6) || added.length >= most) break;
    if (p.items.some(item => pieceOf(item.type).where === 'top' && item.x + item.width / 2 > host.x && item.x + item.width / 2 < host.x + host.width && item.y + item.height / 2 > host.y && item.y + item.height / 2 < host.y + host.height)) continue;
    const flat = host.width >= host.height, size = Math.max(host.width, host.height), shares = host.type === 'table' && size >= 7 ? [.5, .2, .8] : [.5], first = next(style.tops, seed % style.tops.length), second = shares.length > 1 ? now(first === 'Candles' ? 'Vase of flowers' : 'Candles') : '';
    for (const [n, share] of shares.entries()) {
      const one = n ? second : first, [w, d] = sizeOf(one), scale = Math.min(1, (flat ? host.height : host.width) * .85 / Math.max(w, d));
      put(one, host.x + (flat ? host.width * share : host.width / 2) - w * scale / 2, host.y + (flat ? host.height / 2 : host.height * share) - d * scale / 2, 0, { mate: host, scale });
    }
    laid++;
  }
  return added.map(({ local, turn, fixed, ...item }) => ({ ...item, decor: true }));
}
