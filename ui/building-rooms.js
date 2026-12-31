// Draws a room the way the story describes it (rooms-model.js): its doors, windows, furniture and
// props, each where its line says it is. Pure: reads a record and the room's box on the plan and
// returns new openings and furniture. A line that says nothing usable gets a fitting place.
import { levelOf } from './building-model.js';
import { SECRET } from './building-floors.js';
import { pieceNamed, pieceOf } from './building-pieces.js';
import { OPPOSITE, doorWall, hashOf, jointsAround, openingsAround, outsideStretches, placer, roomType } from './building-furnish.js';
import { meeting, wallFacing, wallSpans } from './building-shapes.js';

const r2 = value => Math.round(value * 100) / 100;
const fold = text => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’`´]/g, "'")
  .replace(/\b(north|south)[- ]?(east|west)(?:ern)?\b/g, (all, a, b) => `${a === 'north' ? 'far' : 'near'} ${b === 'east' ? 'right' : 'left'}`)
  .replace(/\b(?:north(?:ern)?|rear|back)(?= (?:wall|side|end|corner|left|right)\b)/g, 'far').replace(/\b(?:south(?:ern)?|front)(?= (?:wall|side|end|corner|left|right)\b)/g, 'near').replace(/\bwest(?:ern)?(?= (?:wall|side|end|corner)\b)/g, 'left').replace(/\beast(?:ern)?(?= (?:wall|side|end|corner)\b)/g, 'right')
  .replace(/\b(?:door|entrance) wall\b/g, 'near wall').replace(/\bwall (?:opposite|across from|facing) (?:the )?(?:main )?(?:door|entrance)\b/g, 'far wall').replace(/\bcentre\b/g, 'center').replace(/\s+/g, ' ').trim();
// "Near end, left of center" is a part of the room's floor, away from its walls.
const AREA = 'end|half|part|third|quarter|area|section|portion';
const floorPart = text => text.replace(/\b(?:(?:to|on) the )?(left|right)(?:-hand)?(?: side)?(?: of (?:the )?|[- ])(?:room's )?(?:center|middle|midline)\b(?! (?:of|wall))/g, '$1 area').replace(/\b(?:center|middle)(?:,|[- ])\s*(left|right)\b(?! (?:wall|side|end|of|area|corner))/g, '$1 area');
// How far along a wall: 0 is its left end, or its far end on the left and right walls.
function shareOn(wall, text) {
  const across = wall === 'far' || wall === 'near', first = across ? /\bleft\b/ : /\bfar\b/, last = across ? /\bright\b/ : /\b(?:near|door|entrance)\b/;
  const center = /\b(?:middle|center(?:ed|ing)?|centrally|mid|area)\b/.test(text);
  if (first.test(text)) return center ? .33 : .14;
  if (last.test(text)) return center ? .67 : .86;
  return center ? .5 : null;
}
const RELATION = /\b((?:(?:at|by|near|on|to) )?(?:the )?(?:left|right|far|near)(?:-hand)? (?:end|side|edge) of|(?:at |by |near )?(?:the )?(?:foot|head|end|edge) of|(?:to the |on the |at the )?(?:left|right)(?:-hand)?(?: side)? of|(?:on |at )?(?:both|either|each) (?:sides?|ends?) of|on top of|in front of|next to|close to|across from|atop|on|upon|over|above|under(?:neath)?|beneath|below|beside|besides|alongside|by|near|against|around|at|before|facing|towards?|opposite|behind|between|flanking|inside|in|within|into|along)\s+(?:the |a |an |his |her |their |its |your |each |one |that )*/gu;
const WALLS = ['far', 'left', 'right', 'near'];
// "Center, long axis running near to far" says how it lies, not that it is near something.
const LIES = /[,;]?\s*(?:\b(?:with |its |the )*(?:long|short)(?:er|est)? (?:axis|sides?|edges?|ends?) ?)?(?:\b(?:running|runs|aligned|oriented|lying|set|stretching|extending|reaching|spanning) )?(?:\bfrom )?\b(?:the )?(?:far|near|left|right)(?: wall| side| end)? to (?:the )?(?:far|near|left|right)\b(?: wall| side| end)?/gu;
// Where a line says something is: { wall, share, corner, center, at: 'window' | 'door', how, of, and }.
export function readSpot(place) {
  const said = floorPart(fold(place).replace(LIES, '')).replace(/\b(windows?) ?(?:sills?|ledges?)\b/gu, '$1').replace(/^(?:(?!(?:far|near|left|right|by|on|at|in|under|below|beside|above|over|between|next|against|along|in|facing|the|a)\b)[\p{L}-]+ )?windows?\b/u, 'by the $&').replace(/^(?:one|two|three|four|five|six|some|all|both|scattered|spread|strewn) (?:of them )?(?=(?:beneath|under|below|on|beside|by|across|around|near|over|in|at|along|against)\b)/, '').replace(/\b(?:slightly|just|directly|right|immediately|close|neatly|half|partly|standing|hanging|hung|leaning|propped|mounted|placed|set|pushed|built|tucked|stacked|folded|draped|lying)\s+(?=(?:beside|next|by|under|over|above|behind|in front|on|against|at|in|into|before|between)\b)/g, ''), spot = {};
  if (!said) return spot;
  let rest = said;
  const found = [...said.matchAll(RELATION)];
  found.forEach((match, i) => {
    const how = match[1].replace(/^(?:to the |on the |at the |by the |near the |at |the |on )(?=.)/, ''), object = said.slice(match.index + match[0].length, found[i + 1]?.index ?? said.length).replace(/[,;(].*$/u, '').trim(), whole = match[0] + object;
    // "The left wall", "far corner" and "wall" are read below.
    if (!object || /^(?:far|near|left|right)\b.*\b(?:walls?|sides?|ends?|corners?|area|half|part|third|quarter)$|^(?:far|near|left|right|walls?|corners?|floor|ground|ceiling|side|end)$|^(?:both|all|side|long|opposite|two|other|every) (?:of the |other |side |long |opposite )?walls?$|^(?:[\p{L}-]+ ){1,2}walls?$/u.test(object)) return;
    if (/^(?:very )?(?:center|middle|room|rows?|pairs?)\b/.test(object)) { if (!/^r|^p/.test(object)) { spot.center = true; rest = rest.replace(whole, ' '); } return; }
    if (spot.how || spot.at) { rest = rest.replace(whole, ' '); return; }
    const [, first, second] = /^(.+?) and (?:the |a |his |her )?(.+)$/.exec(object) ?? [null, object, ''];
    // "In the center, facing the door" says how it is turned, not that it stands by the door.
    if (how === 'facing' && /\b(?:windows?|doors?|doorway|entrance|entry)\b/.test(first) && /\p{L}/u.test(said.slice(0, match.index))) { rest = rest.replace(whole, ' '); return; }
    if (/\bwindows?\b/.test(first) && how !== 'between') spot.at = 'window';
    else if (/\b(?:doors?|doorway|entrance|entry)\b/.test(first)) spot.at = 'door';
    else if (/\b(?:alcove|niche|nook|recess|bay|apse)$/.test(first) && !/^(?:near|by|before|in front)/.test(how)) spot.at = 'alcove';
    else Object.assign(spot, { how, of: first, ...(second ? { and: second } : {}) });
    const side = /\b(far|near|left|right)\b/.exec(first);
    if (spot.at && /^(?:left|right)\b/.test(how)) spot.beside = how.slice(0, 5).trim();
    // "Far wall, beside the left window" is the one further left there.
    if (spot.at && side) spot.which = side[1];
    rest = rest.replace(whole, ' ');
  });
  // "In rows facing the blackboard": rows in the room, not one thing beside the blackboard.
  if (/\brows?\b/.test(said) && (!spot.how || /^(?:facing|in front of|before)$/.test(spot.how))) return { center: true };
  // "Middle, toward the near wall" stands free in the middle, and nearer to that wall.
  const toward = /\b(?:center|middle|central)\b.*\btowards? (?:the )?(far|near|left|right)\b(?! (?:corner|side of|end of))/.exec(rest);
  if (toward) return { ...spot, part: toward[1] === 'left' || toward[1] === 'right' ? [toward[1], ''] : ['', toward[1]], toward: true };
  const corner = /\b(far|near)?[ -]*(left|right)?(?:-hand)?[ -]*(?:hand )?corners?\b/.exec(rest);
  if (corner) {
    const deep = corner[1] ?? /\b(far|near)\b/.exec(rest)?.[1], side = corner[2] ?? /\b(left|right)\b/.exec(rest)?.[1];
    spot.corner = [deep ?? '', side ?? ''];
  } else {
    const wall = /\b(far|near|left|right)(?:-hand)?(?: hand)? (?:walls?|side)\b/.exec(rest) ?? new RegExp(`^(?:(?:along|against|on|at|by) )?(?:the )?(far|near|left|right)\\b(?! (?:of|${AREA})\\b)`).exec(rest);
    const parts = wall ? [] : [...rest.matchAll(new RegExp(`\\b(far|near|left|right)(?:-hand)? (?:${AREA})\\b`, 'g'))].map(match => match[1]);
    if (parts.length) {
      // Its share of the floor, from the left wall and from the far one.
      const more = rest.replace(new RegExp(`\\b(?:far|near|left|right)(?:-hand)? (?:${AREA})\\b`, 'g'), ' '), across = parts.find(part => part === 'left' || part === 'right') ?? /\b(left|right)\b/.exec(more)?.[1], deep = parts.find(part => part === 'far' || part === 'near') ?? /\b(far|near)\b/.exec(more)?.[1];
      spot.part = [across ?? '', deep ?? ''];
    }
    if (wall) {
      spot.wall = wall[1];
      const other = /\b(far|near|left|right) and (?:the )?(far|near|left|right) walls?\b/.exec(rest) ?? /\bboth (?:side )?walls\b/.exec(rest);
      if (other) { spot.walls = other[1] ? [other[1], other[2]] : ['left', 'right']; }
      const share = shareOn(spot.wall, rest.replace(other?.[0] ?? wall[0], ' '));
      if (share !== null) spot.share = share;
    } else if (/\b(?:both|two|opposite|side|long) (?:side |long |opposite )?walls\b/.test(rest)) { spot.wall = 'left'; spot.walls = ['left', 'right']; }
    else if (/\b(?:walls?)\b/.test(rest) || /\balong the walls?\b/.test(said)) spot.anyWall = true;
    else if (/\b(?:center|middle|central(?:ly)?)\b/.test(rest)) spot.center = true;
    if (spot.wall && spot.center && spot.share === undefined) { spot.share = .5; }
  }
  return spot;
}

// ---- Sizes ---------------------------------------------------------------------------
const UNITS = 2; // plan units to the meter
const BIG = /\b(?:large|big|huge|grand|long|wide|massive|enormous|king(?:'s|-size[d]?)?|giant|great|double|heavy)\b/, LITTLE = /\b(?:small|little|narrow|tiny|low|slim|single|compact|mini)\b/;
export function sizeOf(item, type) {
  const base = pieceOf(type), name = fold(item.name);
  if (item.size) {
    const [w, d] = item.size.map(value => r2(Math.max(.4, value * UNITS)));
    // A bed told as "2.1 x 1.6" still has its head on the short side.
    return ['bed', 'fourposter', 'bunkbed', 'crib', 'bedroll', 'chaise'].includes(type) && w > d * 1.15 && base.w < base.d ? [d, w] : base.where === 'hang' ? [w, Math.min(d, base.d)] : base.where === 'wall' && base.w > base.d && d > w * 1.25 ? [d, w] : [w, d];
  }
  let [w, d] = [base.w, base.d];
  if (type === 'table') [w, d] = /\b(?:dining|banquet|feast|conference|meeting|council|refectory|long|communal)\b/.test(name) ? [6, 2.4] : /\b(?:side|end|occasional|bedside|small)\b/.test(name) ? [1.2, 1.2] : /\b(?:coffee|low|tea|card)\b/.test(name) ? [2.2, 1.2] : /\b(?:round|circular)\b/.test(name) ? [2.4, 2.4] : [w, d];
  // Desks by the dozen are pupils' and clerks' desks, not a lord's.
  else if (type === 'desk' && (item.count ?? 1) > 7) [w, d] = [2.2, 1.1];
  else if (type === 'bed' && /\b(?:single|narrow|simple|small|cot|camp|servant'?s|child'?s|hospital|plain)\b/.test(name)) [w, d] = [2.1, 4.2];
  else { const scale = BIG.test(name) ? 1.3 : LITTLE.test(name) ? .8 : 1; [w, d] = [w * scale, base.where === 'wall' && scale > 1 && !/bed|poster/.test(type) ? d : d * scale]; }
  return [r2(w), r2(d)];
}

// ---- Doors and windows ---------------------------------------------------------------
const COUNT = { two: 2, pair: 2, both: 2, three: 3, four: 4, five: 5, six: 6 };
const countIn = text => { const found = /\b(two|pair|both|three|four|five|six|[2-8])\b(?! ?(?:m|meters?|panes?|panels?|leaves|shutters?|sashes|glass))/.exec(text); return found ? COUNT[found[1]] ?? Number(found[1]) : 1; };
const nextId = (prefix, list) => { let n = list.length + 1; while (list.some(item => item.id === `${prefix}_${n}`)) n++; return `${prefix}_${n}`; };
// Which way the room faces on the plan: the wall opposite its main door.
export const farWall = (location, room) => room.kind === 'hall' ? (room.width >= room.height ? 'north' : 'west') : OPPOSITE[doorWall(openingsAround(location, room), room)];
// What the story says is behind a door that leads out of the building.
export const LEADS_OUT = /\b(?:street|outside|outdoors|open air|road|yard|courtyard|square|gardens?|porch|grounds|front door|main (?:door|entrance)|entrance|exit|way out)\b/u;
// Whether the main door of a room as told, the one in its near wall, is the way in from outside.
// "The living room and the garden door beyond" is a room first.
const INSIDE = /\b(?:[a-z]*room|kitchen|parlou?r|lounge|study|library|pantry|cellar|foyer|lobby|chamber|bath|den|office|scullery|workshop|barn|stable)\b/u;
export const fromStreet = record => { const door = record?.doors?.[0], out = door ? LEADS_OUT.exec(fold(door.note)) : null, room = out && INSIDE.exec(fold(door.note)); return !!out && !(room && room.index < out.index) && !/\b(?:far|left|right)\b/iu.test(door.place.split(',')[0]) && !/\b(?:hall|hallway|corridor|landing|stairs)\b/u.test(fold(door.note)); };
// The room's doors and windows as told. The door the plan already joins it to the hallway with is
// its main one: that only moves along its wall. Returns whether windows were told at all.
export function openAs(location, room, record, most) {
  const far = farWall(location, room), mine = () => location.openings.filter(item => item.roomId === room.id);
  const main = mine().find(item => item.type === 'door' && item.wall === OPPOSITE[far]);
  // What stands behind the room's walls, and the doors of the rooms there: a told door is one of those.
  const level = levelOf(room), beside = location.rooms.filter(other => other !== room && levelOf(other) === level), theirs = beside.flatMap(other => location.openings.filter(item => item.roomId === other.id && item.type === 'door').map(item => ({ other, wall: OPPOSITE[item.wall], item }))).filter(({ other, wall }) => meeting(room, other, wall).length);
  // The main door stays where the hallway or the room it leads to is.
  const behind = main ? beside.flatMap(other => meeting(room, other, main.wall)).filter(([from, to]) => main.offset < to && main.offset + main.width > from) : [];
  const spansOf = (wall, width, only) => (only?.length ? only : wallSpans(room, wall)).filter(([from, to]) => to - from >= width + .3).map(([from, to]) => [from + .15, to - width - .15]);
  const busy = wall => openingsAround(location, room).filter(item => item.wall === wall);
  // The nearest free stretch of a wall to where it was told to be.
  const fit = (wall, width, share, skip = null, only = null) => {
    const spans = spansOf(wall, width, only);
    if (!spans.length) return null;
    const taken = busy(wall).filter(item => !skip || Math.abs(item.offset - skip.offset) > .01 || Math.abs(item.width - skip.width) > .01), low = spans[0][0], high = spans.at(-1)[1], length = wall === 'north' || wall === 'south' ? room.width : room.height, want = Math.min(high, Math.max(low, share * length - width / 2));
    for (let step = 0; step <= (high - low) / .25 + 1; step++) for (const sign of step ? [1, -1] : [1]) {
      const at = r2(want + sign * step * .25);
      if (spans.some(([from, to]) => at >= from - 1e-6 && at <= to + 1e-6) && taken.every(item => at >= item.offset + item.width + .25 || at + width <= item.offset - .25)) return at;
    }
    return null;
  };
  // Along the frame's wall to along the plan's: the frame's left is the plan's right on a room that faces south.
  const along = (side, share) => { const wall = wallFacing(far, side), first = side === 'far' || side === 'near' ? 'left' : 'far', plan = wallFacing(far, first); return { wall, share: plan === 'west' || plan === 'north' ? share : 1 - share }; };
  const add = (type, wall, width, share, said = '', only = null) => {
    if (location.openings.length >= most) return false;
    const offset = fit(wall, width, share, null, only);
    if (offset === null) return false;
    location.openings.push({ id: nextId(type, location.openings), roomId: room.id, type, wall, offset, width, ...(said ? { note: said } : {}) });
    return true;
  };
  const wallOf = (spot, otherwise) => spot.wall ?? (spot.corner ? spot.corner[0] || spot.corner[1] : '') ?? otherwise;
  let first = true;
  // The secret door a hidden room is entered by is its main one, wherever it is in the room it leads out of.
  const doors = record.doors ?? [], way = /^secret_/u.test(room.id) && !doors.some(door => /\bnear\b/iu.test(door.place)) ? doors.find(door => SECRET.test(`${door.place} ${door.note ?? ''}`)) : null;
  for (const door of way ? [way, ...doors.filter(door => door !== way)] : doors) {
    const spot = door === way ? {} : readSpot(door.place), side = wallOf(spot, '') || (first ? 'near' : ''), note = fold(`${door.place} ${door.note ?? ''}`);
    const width = /\b(?:double|wide|grand|great|french|archway|gate|portcullis)\b/.test(note) ? 3.2 : /\b(?:narrow|small|hidden|secret|hatch|trap ?door|low)\b/.test(note) ? 1.4 : 1.8;
    if (/\b(?:trap ?door|ceiling)\b/.test(note)) continue;
    if (first && (side === 'near' || !side)) {
      first = false;
      if (main) { const { wall, share } = along('near', Math.min(.8, Math.max(.2, spot.share ?? .5))), offset = fit(wall, width, share, main, behind); if (offset !== null) Object.assign(main, { offset, width }); if (door.note) main.note = SECRET.test(main.note ?? '') && !SECRET.test(door.note) ? `Secret door, ${door.note}`.slice(0, 120) : door.note; continue; }
    } else first = false;
    const known = theirs.findIndex(({ other }) => !other.unexplored && note.includes(fold(other.name))), other = known >= 0 ? known : theirs.findIndex(item => item.wall === along(side || 'left', .5).wall);
    if (other >= 0) { theirs.splice(other, 1); continue; }
    const { wall, share } = along(side || 'left', spot.share !== undefined ? Math.min(.8, Math.max(.2, spot.share)) : (spot.corner ? spot.corner[1] === 'right' || spot.corner[0] === 'near' ? .85 : .15 : .5));
    add('door', wall, width, share, door.note);
  }
  if (!record.windows) return false;
  for (const window of record.windows) {
    const spot = readSpot(window.place), note = fold(`${window.place} ${window.note ?? ''}`), sides = spot.walls ?? [wallOf(spot, 'far') || 'far'], n = Math.min(8, countIn(note));
    if (/\b(?:skylight|ceiling|roof|overhead)\b/.test(note) && !spot.wall) continue;
    const width = /\b(?:floor[- ]to[- ]ceiling|panoramic|whole wall|glass wall)\b/.test(note) ? 4.6 : /\b(?:tall|wide|large|big|bay|arched|huge|great|picture)\b/.test(note) ? 2.8 : /\b(?:small|narrow|slit|slits|tiny|arrow|porthole|barred|high)\b/.test(note) ? 1.2 : 2;
    for (const side of sides) {
      const each = Math.max(1, Math.round(n / sides.length));
      for (let i = 0; i < each; i++) { const { wall, share } = along(side, each > 1 ? (i + .5) / each : spot.share ?? .5); // A window looks outside: where another room lies behind that wall, it is in the next one that does.
        const inner = /\b(?:into|interior|inner|hall|hallway|corridor|serving|ticket)\b/.test(note), views = inner ? [[wall, null]] : [wall, ...['north', 'south', 'west', 'east'].filter(one => one !== wall && !mine().some(item => item.type === 'window' && item.wall === one))].map(one => [one, outsideStretches(location, room, one)]).filter(([, spans]) => spans.some(([from, to]) => to - from >= 1.5));
        views.some(([one, spans]) => add('window', one, width, one === wall ? share : .5, window.note, spans) || add('window', one, 1.2, one === wall ? share : .5, window.note, spans)); }
    }
  }
  return true;
}

// What a record says of the room itself, as one short word: a plan keeps it to know what it was drawn from.
export const toldStamp = record => record && (record.size || record.shape || record.floor || record.doors?.length || record.windows) ? hashOf(JSON.stringify([record.size ?? 0, record.shape ?? 0, record.floor ?? 0, record.doors ?? 0, record.windows ?? 0])).toString(36) : '';
// The walls a blackboard hangs on: no window is guessed there. A classroom nobody described has one, too.
export function boardWalls(location, room, record) {
  const far = farWall(location, room), boards = (record?.items ?? []).filter(item => /^(?:black|white)board$/.test(pieceNamed(item.name))).map(item => readSpot(item.place).wall ?? 'far');
  if (!record?.items?.length && roomType(room.name) === 'class') boards.push('far');
  return new Set(boards.map(side => side === 'far' ? far : side === 'near' ? OPPOSITE[far] : wallFacing(far, side)));
}
// Whether a room was described as a whole, and not only by a thing or two that changed in it.
// The outside has no size: its ground says that all of it was told.
export const isDescribed = record => !!record && (!!record.size || record.items.length > 2 || record.room === 'Outside' && !!record.floor && record.items.length > 0);
const FLOORS = [['marble', /\bmarble\b/], ['tile', /\b(?:tiles?|tiled|mosaic|ceramic|linoleum|porcelain|terracotta)\b/], ['carpet', /\bcarpet(?:ed|s|ing)?\b/], ['wood', /\b(?:wood(?:en)?|oak|pine|boards?|floorboards?|planks?|parquet|timber|bamboo|tatami|mahogany|walnut|cedar|laminate)\b/], ['stone', /\b(?:stones?|flagstones?|slate|granite|concrete|cement|earth(?:en)?|dirt|brick|rock|cobble(?:stones?|d)?|clay|sand|metal|steel)\b/]];
export const floorTold = text => { const said = fold(text); return FLOORS.map(([id, test]) => ({ id, at: said.search(test) })).filter(item => item.at >= 0).sort((a, b) => a.at - b.at)[0]?.id ?? ''; };

// ---- Furniture -------------------------------------------------------------------------
const SEATS = new Set(['chair', 'armchair', 'stool', 'cushion', 'bench', 'throne']), HOSTS = new Set(['table', 'desk', 'counter', 'nightstand', 'cabinet', 'dresser', 'vanity', 'workbench', 'bookshelf', 'altar', 'crate', 'chest', 'barrel', 'displaycase']);
const ROWS = new Set(['desk', 'table', 'bookshelf', 'cabinet', 'displaycase', 'workbench', 'crate', 'bed', 'bunkbed', 'bedroll', 'winerack', 'barrel', 'pillar']);
const CENTRAL = new Set(['table', 'sofa', 'rug', 'pool', 'fountain', 'anvil', 'cauldron', 'loom', 'bedroll', 'hammock', 'cushion', 'debris', 'bars', 'pillar', 'dummy']);
// What can go on around a room as one long line.
export const LINED = new Set(['bookshelf', 'cabinet', 'counter', 'bench', 'wallshelf', 'winerack', 'weaponrack', 'displaycase', 'workbench', 'wardrobe', 'dresser']);
const words = text => fold(text).split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 1 && !/^(?:the|of|an?|and|with|his|her)$/.test(word)).map(word => word.replace(/([^s])s$/, '$1'));
// The placed piece a line speaks of: by its name, by some of its words, then by what kind of thing it is.
export function pieceSaid(items, said) {
  const own = words(said), type = pieceNamed(said), list = [...items].reverse();
  const score = item => { const has = words(item.name); return own.length && own.every(word => has.includes(word)) ? 3 : has.length && has.every(word => own.includes(word)) ? 2 : type !== 'prop' && item.type === type ? 1 : 0; };
  const best = Math.max(0, ...list.map(score));
  if (best) return list.filter(item => score(item) === best).at(-1);
  const LIKE = { table: ['desk', 'workbench', 'counter', 'altar'], desk: ['table', 'vanity', 'workbench'], bed: ['fourposter', 'bunkbed', 'bedroll', 'crib', 'hammock'], sofa: ['chaise', 'armchair'], chair: ['armchair', 'stool'], armchair: ['chair', 'sofa'], cabinet: ['dresser', 'wardrobe', 'bookshelf'], dresser: ['cabinet', 'vanity'], fireplace: ['stove', 'brazier', 'forge'], stove: ['fireplace', 'forge'], bookshelf: ['cabinet'], wardrobe: ['cabinet', 'dresser'], counter: ['table'], nightstand: ['table', 'cabinet'] };
  return list.find(item => (LIKE[type] ?? []).includes(item.type)) ?? null;
}
// Each of "two armchairs" is an armchair.
const oneOf = item => item.count > 1 ? item.name.replace(/(ch|sh|x|ss)es$/iu, '$1').replace(/([^s])s$/iu, '$1') : item.name;
// The furniture of a room as told, in the room's own coordinates. fixed: pieces that stay where they
// are. Returns { furniture, left }: left are the things there was no floor for.
export function furnishAs(location, room, items, limit = 60, fixed = []) {
  const far = farWall(location, room), around = [...openingsAround(location, room), ...jointsAround(location, room)], p = placer(room, far, around, limit + fixed.length, fixed), left = [];
  const sides = { [far]: 'far', [OPPOSITE[far]]: 'near', [wallFacing(far, 'left')]: 'left', [wallFacing(far, 'right')]: 'right' };
  // Where a door or window is, in the frame: its wall and how far along.
  const openings = around.map(item => {
    const side = sides[item.wall], flat = item.wall === 'north' || item.wall === 'south', length = flat ? room.width : room.height, share = (item.offset + item.width / 2) / length, first = wallFacing(far, side === 'far' || side === 'near' ? 'left' : 'far');
    return { type: item.type, side, share: first === 'west' || first === 'north' ? share : 1 - share, width: item.width / length };
  });
  // "Bread rack | kitchen counter" and "Knife | table, left edge" name what they stand on.
  const spotFor = item => {
    const spot = readSpot(item.place), [first, ...more] = fold(item.place).split(/\s*,\s*/u);
    if (!first || Object.keys(spot).some(name => name !== 'wall' && name !== 'part' && name !== 'share') || /\bwalls?\b/.test(first)) return spot;
    const own = words(first), alike = items.filter(one => one !== item && words(one.name).at(-1) === own.at(-1)), host = own.length && own.length < 5 && (items.find(one => one !== item && (has => own.every(word => has.includes(word)) || has.length && has.every(word => own.includes(word)))(words(one.name))) ?? (alike.length === 1 ? alike[0] : null));
    return host ? { how: pieceOf(pieceNamed(item.name)).where === 'top' || item.size && item.size[0] * item.size[1] < .5 ? 'on' : 'by', of: host.name.toLowerCase(), ...(/\b(left|right|far|near)\b/.test(more.join()) ? { edge: /\b(left|right|far|near)\b/.exec(more.join())[1] } : {}) } : spot;
  };
  const spotOf = new Map(items.map(item => [item, spotFor(item)]));
  // Furniture that stands on its own first, then what is placed by it, then what stands on it. A thing
  // that came later is placed after everything that was there, so nothing else moves for it.
  const rank = item => { const spot = spotOf.get(item), type = pieceNamed(item.name), small = pieceOf(type).where === 'top'; return small ? 3 : type === 'rug' ? spot.how ? 2 : 1 : spot.how ? 2 : LINED.has(type) && item.size?.[0] >= 4 && spot.anyWall ? .5 : 0; };
  const order = items.map((item, at) => ({ item, at, since: item.since ?? 0, rank: rank(item) })).sort((a, b) => a.since - b.since || a.rank - b.rank || a.at - b.at);
  const waiting = [];
  const mid = item => ({ u: item.local.u + item.local.a / 2, v: item.local.v + item.local.b / 2 });
  // Beside a piece: 'front', 'back', 'left' or 'right' as the piece itself faces, `slot` of `of` along that side.
  const DIR = { 0: { front: 'near', back: 'far', left: 'left', right: 'right' }, 90: { front: 'left', back: 'right', left: 'far', right: 'near' }, 180: { front: 'far', back: 'near', left: 'right', right: 'left' }, 270: { front: 'right', back: 'left', left: 'near', right: 'far' } };
  function by(host, side, type, w, d, name, { slot = 0, of = 1, gap = .3, face = false, tuck = 0, mate = null } = {}) {
    const way = DIR[host.turn ?? 0][side], { u, v, a, b } = host.local, flat = way === 'left' || way === 'right';
    // Seats look at the piece; everything else stands the way the piece does.
    const turn = face ? { near: 180, far: 0, left: 270, right: 90 }[way] : flat && side !== 'front' && side !== 'back' ? host.turn ?? 0 : host.turn ?? 0, turned = turn % 180 !== 0, aw = turned ? d : w, ad = turned ? w : d;
    const along = flat ? v + b * (slot + .5) / of - ad / 2 : u + a * (slot + .5) / of - aw / 2, reach = gap - tuck;
    const [x, y] = way === 'left' ? [u - aw - reach, along] : way === 'right' ? [u + a + reach, along] : way === 'far' ? [along, v - ad - reach] : [along, v + b + reach];
    // Pieces beside a bed line up with its head, not with its middle.
    const lined = !face && (side === 'left' || side === 'right') ? (flat ? [[x, host.turn === 180 ? v + b - ad : v], [x, y]] : [[host.turn === 90 ? u + a - aw : u, y], [x, y]]) : [[x, y]];
    for (const [px, py] of lined) for (const shift of [0, .3, -.3, .6, -.6, 1, -1]) { const item = p.put(type, w, d, px + (flat ? 0 : shift), py + (flat ? shift : 0), turn, name, mate); if (item) return item; }
    return null;
  }
  // Small things on top of a piece, side by side.
  function onTop(host, type, w, d, name, edge = '') {
    const { u, v, a, b } = host.local, pad = .12;
    // The fourth thing on a small table is drawn a little smaller, and still on it.
    for (const scale of [1, .75, .55]) for (const row of edge === 'far' ? [.2, .4, .6] : edge === 'near' ? [.8, .6, .4] : [.5, .3, .75]) for (const share of edge === 'left' ? [.12, .25, .4, .55] : edge === 'right' ? [.88, .75, .6, .45] : [.5, .2, .8, .35, .65, .08, .92]) {
      const sw = Math.min(w * scale, a * .8), sd = Math.min(d * scale, b * .8), x = Math.min(u + a - sw - pad, Math.max(u + pad, u + a * share - sw / 2)), y = Math.min(v + b - sd - pad, Math.max(v + pad, v + b * row - sd / 2));
      const item = p.put(type, sw, sd, x, y, 0, name, host);
      if (item) return item;
    }
    return null;
  }
  const chairsAt = (host, type, w, d, name, n, told = '') => {
    const long = Math.max(host.local.a, host.local.b), wide = host.turn % 180 === 0 ? host.local.a >= host.local.b : host.local.b >= host.local.a, main = wide ? ['front', 'back'] : ['left', 'right'], ends = wide ? ['left', 'right'] : ['front', 'back'], most = Math.max(1, Math.floor(long / (w + .25)));
    const plan = [];
    // At a bar, everyone sits on the guests' side.
    if (host.type === 'counter') for (let i = 0; i < n; i++) plan.push(['front', i, Math.min(n, Math.max(1, Math.floor(long / (w + .25))))]);
    // Around a round or a square table: the same at every side.
    else if (n > 2 && host.type === 'table' && Math.abs(host.local.a - host.local.b) < long * .25) { const four = [...main, ...ends]; for (const [at, side] of four.entries()) { const of = Math.min(most, Math.floor((n + 3 - at) / 4)); for (let i = 0; i < of; i++) plan.push([side, i, of]); } for (const side of four) plan.push([side, 0, 2], [side, 1, 2]); }
    else if (n === 1) plan.push(...[...(host.type === 'desk' || host.type === 'vanity' ? ['front', 'back'] : main), ...ends].map(side => [side, 0, 1]));
    else {
      const one = Math.min(most, Math.ceil(n / 2)), two = Math.min(most, n - one), rest = Math.max(0, n - one - two);
      for (let i = 0; i < one; i++) plan.push([main[0], i, one]);
      for (let i = 0; i < two; i++) plan.push([main[1], i, two]);
      for (let i = 0; i < rest; i++) plan.push([ends[i % 2], Math.floor(i / 2), Math.ceil(rest / 2)]);
      plan.push([ends[0], 0, 1], [ends[1], 0, 1]);
    }
    // "At the far end of the table" is that end, pushed in a little more where it is tight.
    const end = told && Object.keys(DIR[0]).find(key => DIR[host.turn ?? 0][key] === told), tuck = type === 'chair' || type === 'stool' ? .25 : 0;
    if (end) plan.unshift(...Array.from({ length: Math.min(n, most) }, (_, i) => [end, i, Math.min(n, most)]));
    const put = [];
    for (const [side, slot, of] of plan) { if (put.length >= n) break; const item = [tuck, ...(side === end ? [.6] : [])].reduce((one, tuck) => one ?? by(host, side, type, w, d, name, { slot, of, face: true, gap: .1, tuck, mate: host }), null); if (item) put.push(item); }
    return put;
  };
  // Against whichever wall has a place for it, the longest first.
  const anyWall = (type, w, d, name, share = .5) => {
    const seed = hashOf(`${room.name}/${name}`), list = p.LW >= p.LD ? ['far', 'left', 'right', 'near'] : ['left', 'right', 'far', 'near'], turned = [...list.slice(seed % 3), ...list.slice(0, seed % 3)];
    // Right at a wall first; in a round room a step into it only where no wall has a place left.
    const was = p.tidy;
    for (const tidy of was ? [true] : [true, false]) { p.tidy = tidy; for (const wall of turned) { const item = p.against(type, w, d, wall, share, name); if (item) { p.tidy = was; return item; } } }
    p.tidy = was;
    return null;
  };
  const freely = (type, w, d, name, i = 0) => {
    const seed = hashOf(`${room.name}/${name}/${i}`), where = pieceOf(type).where;
    if (where === 'wall' || where === 'hang') return anyWall(type, w, d, name, [.5, .2, .8, .35, .65][(seed >>> 4) % 5]) ?? (where === 'wall' ? p.center(type, w, d, .5, .5, 0, name) : null);
    if (where === 'top') { const host = p.items.filter(item => HOSTS.has(item.type)); for (let n = 0; n < host.length; n++) { const item = onTop(host[(seed + n) % host.length], type, w, d, name); if (item) return item; } return p.against(type, w, d, WALLS[seed % 3], ((seed >>> 3) % 7 + 1) / 8, name) ?? p.center(type, w, d, .3, .7, 0, name); }
    // Only what belongs in the middle of a room is put there; the rest goes to a wall.
    if (!CENTRAL.has(type)) { const item = anyWall(type, w, d, name, [.08, .92, .3, .7, .5][(seed >>> 4) % 5]); if (item) return item; }
    return type === 'rug' ? p.center(type, w, d, .5, .55, 0, name) : p.center(type, w, d, .25 + (seed % 50) / 100, .35 + ((seed >>> 6) % 40) / 100, SEATS.has(type) ? [0, 90, 180, 270][seed % 4] : 0, name);
  };
  // One thing, or the nth of several alike.
  // Which way a seat looks, as its line says ("faces the far sofa"), or else into the room.
  const LOOKS = { near: 0, left: 90, far: 180, right: 270 };
  const looksTo = (item, otherwise, at) => {
    const said = /\b(?:fac(?:es|ing)|(?:angled|turned) (?:towards?|to|at)) (?:the |a |an |its )?(.+)$/.exec(fold(`${item.place ?? ''}, ${item.note ?? ''}`))?.[1] ?? '', way = /\b(far|near|left|right)\b/.exec(said)?.[1] ?? openings.find(one => new RegExp(`\\b${one.type}s?\\b`).test(said))?.side, seen = !way && said && at && pieceSaid(p.items, said.replace(/[,;(].*$/u, '')), to = seen && mid(seen);
    if (to) return Math.abs(to.u - at.u) > Math.abs(to.v - at.v) ? to.u < at.u ? 90 : 270 : to.v < at.v ? 180 : 0;
    return LOOKS[way ?? otherwise];
  };
  // The middle of the seats, for what lies under or stands by "the seating group".
  const group = () => { const seats = p.items.filter(one => one.type === 'sofa' || one.type === 'armchair'), list = (seats.length ? seats : p.items.filter(one => SEATS.has(one.type))).map(mid); return list.length ? { u: list.reduce((sum, at) => sum + at.u, 0) / list.length, v: list.reduce((sum, at) => sum + at.v, 0) / list.length } : null; };
  // "Left side, near end of the seating group": beside the sofas on that side, at that end of them.
  function besideGroup(item, type, w, d, spot, n, count, at) {
    const said = `${fold(item.place)} `, side = /\b(left|right)\b/.exec(said)?.[1], deep = /\b(far|near)\b/.exec(said)?.[1], sofas = p.items.filter(one => one.type === 'sofa'), seats = sofas.length ? sofas : p.items.filter(one => one.type === 'armchair');
    if (type === 'rug' || !side && !deep || !seats.length) return p.center(type, w, d, at.u / p.LW, at.v / p.LD, 0, oneOf(item));
    const left = Math.min(...seats.map(one => one.local.u)), right = Math.max(...seats.map(one => one.local.u + one.local.a)), far = Math.min(...seats.map(one => one.local.v)), near = Math.max(...seats.map(one => one.local.v + one.local.b));
    // Far enough out that a way stays between them and the sofas.
    const u = side === 'left' ? left - w / 2 - .5 : side === 'right' ? right + w / 2 + .5 : at.u, spread = count > 1 ? (n + .5) / count : .5, v = !side ? deep === 'far' ? far - d / 2 - .5 : near + d / 2 + .5 : deep === 'far' ? far + d / 2 + .3 : deep === 'near' ? near - d / 2 - .3 : far + (near - far) * spread, spotAt = { u: Math.min(p.LW - w / 2, Math.max(w / 2, u)), v: Math.min(p.LD - d / 2, Math.max(d / 2, v)) };
    return p.center(type, w, d, spotAt.u / p.LW, spotAt.v / p.LD, SEATS.has(type) || type === 'sofa' ? looksTo(item, side === 'left' ? 'right' : side === 'right' ? 'left' : deep === 'far' ? 'near' : 'far', spotAt) : 0, oneOf(item));
  }
  // A table with chairs all around it needs their room at every side.
  const drawnUp = item => HOSTS.has(pieceNamed(item.name)) && items.some(other => other !== item && SEATS.has(pieceNamed(other.name)) && /^around/.test(spotOf.get(other)?.how ?? ''));
  function place(item, type, w, d, spot, n, count) {
    if (spot.of && /\b(?:seating|sitting|conversation|seats)\b/.test(spot.of)) { const at = group(); return at ? besideGroup(item, type, w, d, spot, n, count, at) : undefined; }
    const name = oneOf(item), where = pieceOf(type).where, spread = count > 1 ? (n + .5) / count : null;
    const host = spot.how && spot.of ? pieceSaid(p.items, spot.of) : null, other = host && (spot.and || spot.how === 'between') ? pieceSaid(p.items.filter(one => one !== host), spot.and ?? spot.of) : null;
    // Two sofas "in the center, facing each other": one on each side of the middle, with room for a table.
    if (spot.how === 'facing' && /^(?:each )?other$/.test(spot.of) && count === 2) {
      const [u, v] = spot.part ? [spot.part[0] ? spot.part[0] === 'left' ? .3 : .7 : .5, spot.part[1] ? spot.part[1] === 'far' ? .35 : .65 : .5] : [.5, .5], apart = d + 2.8;
      return p.center(type, w, d, u, v + (n ? 1 : -1) * apart / 2 / p.LD, n ? 180 : 0, name);
    }
    if (spot.how && spot.of && !host) return undefined;
    if (host) {
      const how = spot.how, hosted = !!pieceOf(host.type).flat;
      if (how === 'between' && other) {
        // In the middle of the two, a little smaller where they stand close, before anywhere else.
        const a = mid(host), b = mid(other), turned = (host.turn ?? 0) % 180 !== 0;
        for (const scale of [1, .85, .7]) { const [sw, sd] = [r2(w * scale), r2(d * scale)], [aw, ad] = turned ? [sd, sw] : [sw, sd], got = p.put(type, sw, sd, (a.u + b.u - aw) / 2, (a.v + b.v - ad) / 2, host.turn ?? 0, name); if (got) return got; }
        return p.center(type, w, d, (a.u + b.u) / 2 / p.LW, (a.v + b.v) / 2 / p.LD, host.turn ?? 0, name);
      }
      if (type === 'rug') { const at = mid(host), front = /^(?:foot|front|in front|before)/.test(how) ? DIR[host.turn ?? 0].front : '', reach = front === 'near' ? host.local.b / 2 + d / 2 : front === 'far' ? -host.local.b / 2 - d / 2 : 0; return p.center(type, w, d, at.u / p.LW, (at.v + reach) / p.LD, 0, name); }
      if (hosted && /^(?:on|upon|atop|on top of|over|at|by|in|around)$/.test(how)) { const at = mid(host); return p.center(type, w, d, at.u / p.LW + (count > 1 ? (n - (count - 1) / 2) * (w + .4) / p.LW : 0), at.v / p.LD, 0, name); }
      // A map or a knife on the table is not the one on the wall.
      if (/^(?:on|upon|atop|on top of)$/.test(how) && where === 'hang' && HOSTS.has(host.type)) return onTop(host, 'prop', .8, .8, name);
      const edge = spot.edge ?? (where === 'top' && HOSTS.has(host.type) ? /^(left|right|far|near) (?:side|edge|end) of$/.exec(how)?.[1] : '');
      if ((edge || /^(?:on|upon|atop|on top of|over|inside|in|within|into)$/.test(how)) && where !== 'hang' && (where === 'top' || w * d <= host.width * host.height * .6)) return onTop(host, type, w, d, name, edge);
      // Lamps on the wall "flanking the cabinet": one on each side of it.
      const beside = where === 'hang' && /(?:both|either|each)|flanking/.test(how) ? (n % 2 ? 1 : -1) * ((host.turn ?? 0) % 180 === 0 ? host.local.a / p.LW : host.local.b / p.LD) * .5 : 0;
      if (beside) { const at = mid(host), wall = { 0: 'far', 90: 'right', 180: 'near', 270: 'left' }[host.turn ?? 0], flat = wall === 'far' || wall === 'near', got = p.against(type, w, d, wall, (flat ? at.u / p.LW : at.v / p.LD) + beside + Math.sign(beside) * (w / 2 + .3) / (flat ? p.LW : p.LD), name); if (got) return got; }
      if (/^(?:above|over)$/.test(how) || where === 'hang') { const at = mid(host), wall = host.turn === 90 ? 'right' : host.turn === 270 ? 'left' : host.turn === 180 ? 'near' : 'far'; return p.against(type, w, d, wall, wall === 'far' || wall === 'near' ? at.u / p.LW : at.v / p.LD, name); }
      if (/^(?:under|underneath|beneath|below)$/.test(how)) return p.put(type, w, d, host.local.u + host.local.a / 2 - w / 2, host.local.v + host.local.b - d * .4, 0, name, host) ?? by(host, 'front', type, w, d, name);
      if (/^(?:opposite|across from)$/.test(how)) { const at = mid(host); return p.center(type, w, d, 1 - at.u / p.LW, 1 - at.v / p.LD, ((host.turn ?? 0) + 180) % 360, name); }
      if (/(?:both|either|each)|flanking/.test(how)) return by(host, n % 2 ? 'right' : 'left', type, w, d, name) ?? by(host, n % 2 ? 'left' : 'right', type, w, d, name);
      if (/^(?:foot|end|edge)|^in front of$|^before$|^facing$/.test(how)) return by(host, 'front', type, w, d, name, { slot: n, of: count, face: SEATS.has(type) || type === 'sofa', gap: /^(?:black|white)board$/.test(host.type) && !SEATS.has(type) ? 1.7 : .3 }) ?? by(host, 'left', type, w, d, name) ?? by(host, 'right', type, w, d, name);
      // Shelves behind a bar stand at the wall, with room between for whoever serves there.
      if (how === 'behind' && where === 'wall') { const at = mid(host), wall = DIR[host.turn ?? 0].back, got = p.against(type, w, d, wall, wall === 'far' || wall === 'near' ? at.u / p.LW : at.v / p.LD, name); if (got) return got; }
      if (/^(?:head|behind)/.test(how)) return by(host, 'back', type, w, d, name, { slot: n, of: count, face: SEATS.has(type) }) ?? by(host, 'right', type, w, d, name) ?? by(host, 'left', type, w, d, name);
      // "Left of the bed" is the room's left, as everything in a line is.
      const side = /^(left|right|far|near)\b/.exec(how)?.[1] ?? '', faces = DIR[host.turn ?? 0], own = side && Object.keys(faces).find(key => faces[key] === side), first = own ?? ((hashOf(`${name}/${host.name}`) + n) % 2 ? 'right' : 'left');
      for (const way of [...new Set([first, first === 'left' ? 'right' : 'left', 'front', 'back'])]) { const got = by(host, way, type, w, d, name, { face: SEATS.has(type) && ['table', 'desk', 'counter', 'workbench'].includes(host.type) }); if (got) return got; }
      const at = mid(host);
      return p.center(type, w, d, at.u / p.LW, at.v / p.LD, 0, name);
    }
    if ((spot.at === 'window' || spot.at === 'door') && !spot.corner) {
      // "The left window" is in the left wall, or the one further left in the wall it is in.
      const all = openings.filter(one => one.type === spot.at), own = !spot.wall && spot.which ? all.filter(one => one.side === spot.which) : [], list = own.length ? own : all.filter(one => !spot.wall || one.side === spot.wall);
      if (spot.which && !own.length) { const last = spot.which === 'right' || spot.which === 'near'; list.sort((a, b) => last ? b.share - a.share : a.share - b.share); }
      const at = list[spot.which ? 0 : n % Math.max(1, list.length)] ?? all[0];
      // "Right wall, near the door": the end of that wall which is nearest to the door.
      if (at && spot.wall && at.side !== spot.wall) return p.against(type, w, d, spot.wall, ['far', 'left'].includes(at.side) ? .14 : ['near', 'right'].includes(at.side) ? .86 : .5, name);
      if (at) {
        const long = at.side === 'far' || at.side === 'near' ? p.LW : p.LD, off = spot.at === 'door' || spot.beside ? at.width / 2 + (w / 2 + (spot.at === 'door' ? .5 : .1)) / long : 0;
        for (const share of off ? spot.beside === 'left' ? [at.share - off, at.share + off] : [at.share + off, at.share - off] : [at.share]) { const got = share > 0 && share < 1 && p.against(type, w, d, at.side, share, name); if (got) return got; }
        return null;
      }
    }
    if (spot.at === 'alcove') { const shape = room.shape?.kind === 'alcove' || room.shape?.kind === 'bay' ? sides[room.shape.at] : null; return shape ? p.against(type, w, d, shape, spread ?? .5, name) : undefined; }
    if (spot.corner) {
      const deep = spot.corner[0] || (spot.corner[1] || n < 2 ? 'far' : 'near'), side = spot.corner[1] || (n % 2 ? 'left' : 'right');
      return p.against(type, w, d, deep, side === 'left' ? .02 : .98, name) ?? p.against(type, w, d, side, deep === 'far' ? .02 : .98, name);
    }
    if (spot.wall) {
      const wall = spot.walls ? spot.walls[n % spot.walls.length] : spot.wall, share = spot.walls && count > 1 ? (Math.floor(n / spot.walls.length) + .5) / Math.ceil(count / spot.walls.length) : spread ?? spot.share ?? .5;
      if (count === 1 && !spot.walls && drawnUp(item)) { const flat = wall === 'far' || wall === 'near', off = d / 2 + 1.9; return p.center(type, w, d, flat ? share : wall === 'left' ? (w / 2 + 1.9) / p.LW : 1 - (w / 2 + 1.9) / p.LW, flat ? wall === 'far' ? off / p.LD : 1 - off / p.LD : share, 0, name); }
      // A narrow bed at one end of a side wall lies along it, its head in the corner.
      const lies = w <= 3 && ['bed', 'bunkbed', 'crib', 'bedroll'].includes(type) && (wall === 'left' || wall === 'right') && (share < .25 ? 'far' : share > .75 ? 'near' : ''), laid = lies && p.against(type, w, d, lies, wall === 'left' ? .02 : .98, name);
      if (laid) return laid;
      const served = type === 'counter' && count === 1 && /\b(?:bar|counter|reception|till)\b/i.test(name) && !/kitchen|galley|pantry/i.test(room.name) && (wall === 'far' || wall === 'near' ? p.LD : p.LW) >= 10;
      return served && p.against(type, w, d, wall, share, name, 2.4) || p.against(type, w, d, wall, share, name);
    }
    if (spot.anyWall) return anyWall(type, w, d, name, spread ?? .5);
    if (spot.part) {
      const [side, deep] = spot.part, u = side ? side === 'left' ? .3 : .7 : count > 1 ? (n + 1) / (count + 1) : .5, tall = !spot.toward && pieceOf(type).tall || where === 'hang';
      if (spot.toward && !tall) return p.center(type, w, d, u, deep ? deep === 'far' ? .3 : .7 : .5, SEATS.has(type) || type === 'sofa' ? looksTo(item, { far: 'near', near: 'far', left: 'right', right: 'left' }[side || deep]) : 0, name);
      if (tall) return p.against(type, w, d, deep || side, deep ? u : .5, name);
      // With room for a chair behind it at the far end, and for whoever comes in at the near one.
      const off = Math.min(.36, Math.max(.18, (d / 2 + (deep === 'far' && far === 'north' && HOSTS.has(type) ? 3.2 : 2)) / p.LD));
      const free = drawnUp(item) ? 1.9 : .6;
      return p.center(type, w, d, side && !deep ? Math.min(1 - (w / 2 + free) / p.LW, Math.max((w / 2 + free) / p.LW, u)) : u, deep ? deep === 'far' ? off : 1 - off : .5, SEATS.has(type) || type === 'sofa' ? looksTo(item, deep === 'near' ? 'far' : deep === 'far' ? 'near' : side === 'left' ? 'right' : side === 'right' ? 'left' : 'near') : 0, name);
    }
    if (spot.center) {
      if (count > 1 && (type === 'bench' || SEATS.has(type))) {
        // Rows of pews or chairs that look at the far wall, with a way through the middle.
        const columns = type === 'bench' ? w * 2 + 2 < p.LW ? 2 : 1 : Math.max(1, Math.min(Math.floor((p.LW - 2) / (w + .4)), Math.ceil(Math.sqrt(count * 1.6)))), rows = Math.ceil(count / columns), column = n % columns, row = Math.floor(n / columns);
        return p.center(type, w, d, columns === 1 ? .5 : .5 + (column - (columns - 1) / 2) * (w + (type === 'bench' ? 1.4 : .5)) / p.LW, .5 + (row - (rows - 1) / 2) * Math.max(d + 1, Math.min(2.4, (p.LD - 5) / rows)) / p.LD, 180, name);
      }
      return p.center(type, w, d, count > 1 ? (n + 1) / (count + 1) : .5, type === 'rug' ? .55 : .5, 0, name);
    }
    return null;
  }
  // Many of a kind in the middle of a room stand in rows with aisles between them, all the same way
  // round and a little smaller where the room asks for it; a desk or table keeps room for its chair.
  function inRows(item, type, w, d, count) {
    const seat = type === 'desk' || type === 'table', front = p.items.some(one => one.local.v < 3.4 && one.local.v + one.local.b > 2.2 && one.local.u < p.LW * .7 && one.local.u + one.local.a > p.LW * .3)
      // The teacher's desk has its place before the rows, also when its line comes after theirs.
      || p.LD > 9 && items.some(one => one !== item && /\b(?:teacher|professor|instructor|lecturer|lectern|podium|pulpit|altar|stage)\b/iu.test(one.name)) ? 5 : 2.2;
    for (const scale of [1, .85, .72, .6, .5]) {
      const sw = r2(w * scale), sd = r2(d * scale), across = sw + (seat ? .9 : 1), deep = sd + (seat ? 1.9 : 1.3), wide = p.LW - 1.6, long = p.LD - front - 1.2;
      const most = Math.floor((wide + .9) / across), rows = Math.floor((long + .6) / deep);
      if (most < 1 || rows < 1 || most * rows < count) continue;
      const columns = Math.min(most, Math.max(Math.ceil(count / rows), Math.round(Math.sqrt(count * wide * deep / (long * across))))), lines = Math.ceil(count / columns), stepU = Math.min(across * 1.5, wide / columns), stepV = Math.min(deep * 1.4, long / lines), got = [];
      for (let n = 0; n < count; n++) { const column = n % columns, row = Math.floor(n / columns), one = p.put(type, sw, sd, p.LW / 2 + (column - (columns - 1) / 2) * stepU - sw / 2, front + (row + .5) * stepV - (seat ? .5 : 0) - sd / 2, 0, oneOf(item)); if (one) got.push(one); }
      if (got.length >= count * .7) return got;
      for (const one of got) p.take(one);
    }
    return null;
  }
  const put = ({ item }, last) => {
    const spot = spotOf.get(item), type = armsOn(pieceNamed(item.name), item, spot), [w0, d0] = sizeOf(item, type), single = pieceOf(type).where === 'top' || type === 'rug' && !spot.walls, mark = { key: keyOf(item), ...(item.place ? { place: item.place } : {}), ...(item.by ? { by: item.by } : {}), ...(item.left ? { left: true } : {}), ...(item.note ? { note: item.note } : {}) };
    // Shelves longer than their wall can take, or "along the curved walls", are several that follow the walls.
    const round = room.shape?.kind === 'round', long = round ? Math.max(2.6, Math.min(p.LW, p.LD) * .34) : Math.max(3, (spot.wall === 'left' || spot.wall === 'right' ? p.LD : p.LW) * .72), parts = LINED.has(type) && (item.count ?? 1) === 1 && (round && spot.wall || spot.anyWall) && w0 > long + .4 ? Math.min(6, Math.ceil(w0 / long)) : 0;
    if (parts && !spot.wall) Object.assign(spot, { wall: 'left', walls: ['left', 'right', 'far'] });
    p.tidy = !!parts;
    const count = parts || (single ? 1 : Math.min(24, item.count ?? 1)), w = Math.min(parts ? r2(w0 / parts) : w0, p.LW - .8), d = Math.min(d0, p.LD - 1.2), got = [];
    const host = spot.how && spot.of ? pieceSaid(p.items, spot.of) : null;
    if (count > 3 && spot.center && ROWS.has(type)) { const rows = inRows(item, type, w, d, count); if (rows) { for (const one of rows) Object.assign(one, mark); return true; } }
    // "Twenty chairs | at the desks": a chair or two at each of them.
    const hosts = host?.key && count > 3 && SEATS.has(type) ? p.items.filter(one => one.key === host.key && one.type === host.type) : [];
    if (hosts.length > 3 && !/^(?:on|atop|under)/.test(spot.how)) { hosts.forEach((one, n) => got.push(...chairsAt(one, type, w, d, oneOf(item), Math.floor((count + n) / hosts.length)))); if (got.length >= count * .7) { for (const one of got) Object.assign(one, mark); return true; } }
    if (host && SEATS.has(type) && ['table', 'desk', 'counter', 'vanity', 'workbench', 'altar', 'piano', 'loom'].includes(host.type) && !/^(?:on|atop|upon|on top of|under|behind|opposite|across from)/.test(spot.how)) got.push(...chairsAt(host, type, w, d, oneOf(item), count, spot.edge ?? /^(far|near|left|right)\b/.exec(spot.how)?.[1]));
    for (let n = got.length; n < count; n++) {
      let one;
      // Where it was told to be, and clear of the space other things are used from as far as that goes.
      p.ignore = host;
      for (const [scale, clear] of [[1, true], [.82, true], [1, false], [.82, false]]) { p.clear = clear; one = place(item, type, r2(w * scale), r2(d * scale), spot, n, count); if (one || one === undefined) break; }
      p.clear = false; p.ignore = null;
      if (one === undefined && !last) return false;
      // No room where it was told to be: as near to that piece as there is floor, not across the room.
      if (!one && host && pieceOf(type).where !== 'hang') { const at = mid(host); for (const scale of [1, .7]) one ||= p.center(type, r2(w * scale), r2(d * scale), at.u / p.LW, at.v / p.LD, 0, oneOf(item)); }
      // The next of several shelves goes to any wall that still has a place for it.
      if (!one && parts) { for (const [tidy, scale] of got.length ? [[true, 1], [true, .75]] : [[true, 1], [true, .75], [false, 1], [false, .75]]) { p.tidy = tidy; one ||= anyWall(type, r2(w * scale), d, oneOf(item)); } p.tidy = true; }
      if (!one && parts && got.length) break;
      one ||= [1, .8, .62, .45].reduce((found, scale) => found ?? freely(type, r2(w * scale), r2(d * scale), oneOf(item), n), null);
      // A full room: what the story told of is there all the same, in a corner nobody needs.
      if (!one) { p.loose = true; one = [.8, .6].reduce((found, scale) => found ?? freely(type, r2(w * scale), r2(d * scale), oneOf(item), n), null); p.loose = false; }
      if (!one) { left.push(item); break; }
      got.push(one);
    }
    for (const one of got) Object.assign(one, mark);
    return true;
  };
  for (const entry of order) if (!put(entry, false)) waiting.push(entry);
  // What was told to stand by something that is not there, or comes later in the list.
  for (const entry of waiting) put(entry, true);
  return { furniture: p.items.filter(item => !item.fixed).map(({ local, turn, fixed: kept, ...item }) => item), left };
}
// What names a thing on the plan, so that it is found again after the plan was saved.
// A sword "above the fireplace" hangs on the wall; one on the desk lies there.
function armsOn(type, item, spot) { return ARMS.has(type) && (/^(?:above|over)$/.test(spot.how ?? '') || /\b(?:hang(?:s|ing)?|hung|mounted|on the wall)\b/iu.test(`${item.name} ${item.place ?? ''} ${item.note ?? ''}`)) ? 'arms' : type; }
const ARMS = new Set(['weapon', 'gun', 'rifle']);
export const keyOf = item => fold(item.name).replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
