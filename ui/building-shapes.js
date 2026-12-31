// Room shapes on the floor plan. A room keeps its box (x, y, width, height); its shape takes
// something off the corners of that box (a square notch, a slanted cut or a rounded arc), or, for a
// U, a gap out of the middle of one side. Every reader of the plan asks here what is left. Pure
// geometry, in plan units.
export const SHAPE_KINDS = Object.freeze(['l', 'u', 't', 'z', 'cross', 'triangle', 'alcove', 'bay', 'round', 'corners']);
export const SHAPE_PLACES = Object.freeze(['nw', 'ne', 'sw', 'se', 'north', 'east', 'south', 'west']);
export const SHAPE_LABELS = Object.freeze([{ id: 'rectangle', label: 'Rectangle' }, { id: 'l', label: 'L-shaped' }, { id: 'u', label: 'U-shaped' }, { id: 't', label: 'T-shaped' }, { id: 'z', label: 'Zigzag' }, { id: 'cross', label: 'Cross-shaped' }, { id: 'triangle', label: 'Triangle' }, { id: 'alcove', label: 'With an alcove' }, { id: 'bay', label: 'With a bay' }, { id: 'round', label: 'Round' }, { id: 'corners', label: 'Cut corners' }]);
const EPS = 1e-6, r2 = value => Math.round(value * 100) / 100;
const NONE = Object.freeze([]);
const known = new WeakMap();

// What the shape takes off: [{ corner, kind: 'notch' | 'cut' | 'arc', w, h }], and for a U
// [{ side, kind: 'gap', from, w, h }]: w along that side, h into the room. A room too small
// for its shape stays a rectangle, and so does a hallway.
export function cutsOf(room) {
  const shape = room?.shape;
  if (!shape || room.kind === 'hall' || !(Math.min(room.width, room.height) >= 5)) return NONE;
  const memo = known.get(shape), size = `${room.width}/${room.height}`;
  if (memo?.size === size) return memo.cuts;
  const cuts = makeCuts(shape, room.width, room.height);
  known.set(shape, { size, cuts });
  return cuts;
}
function makeCuts({ kind, at = '' }, width, height) {
  const pair = side => ({ north: ['nw', 'ne'], south: ['sw', 'se'], west: ['nw', 'sw'], east: ['ne', 'se'] })[side] ?? ['nw', 'ne'];
  const sideOf = value => ['north', 'east', 'south', 'west'].includes(value) ? value : 'north', isFlat = side => side === 'north' || side === 'south', cornerOf = value => ['nw', 'ne', 'sw', 'se'].includes(value) ? value : 'ne';
  // One bend is an L; two make a zigzag: a corner and the one across from it.
  if (kind === 'z') { const corner = cornerOf(at), across = { nw: 'se', se: 'nw', ne: 'sw', sw: 'ne' }[corner]; return [corner, across].map(one => ({ corner: one, kind: 'notch', w: r2(width * .42), h: r2(height * .36) })); }
  if (kind === 'cross') return ['nw', 'ne', 'sw', 'se'].map(corner => ({ corner, kind: 'notch', w: r2(width * .3), h: r2(height * .3) }));
  if (kind === 'u') { const side = sideOf(at), along = isFlat(side) ? width : height, deep = isFlat(side) ? height : width; return [{ side, kind: 'gap', from: r2(along * .3), w: r2(along * .4), h: r2(deep * .55) }]; }
  if (kind === 't') { const side = sideOf(at), flat = isFlat(side); return pair(side).map(corner => ({ corner, kind: 'notch', w: r2(width * (flat ? .32 : .5)), h: r2(height * (flat ? .5 : .32)) })); }
  // The point of a triangle is at a side, or it is half of its box, one corner cut away.
  if (kind === 'triangle') {
    if (['nw', 'ne', 'sw', 'se'].includes(at)) return [{ corner: at, kind: 'cut', w: r2(width * .93), h: r2(height * .93) }];
    const side = sideOf(at), flat = isFlat(side);
    return pair(side).map(corner => ({ corner, kind: 'cut', w: r2(width * (flat ? .46 : .94)), h: r2(height * (flat ? .94 : .46)) }));
  }
  if (kind === 'l') return [{ corner: ['nw', 'ne', 'sw', 'se'].includes(at) ? at : 'ne', kind: 'notch', w: r2(width * .42), h: r2(height * .42) }];
  if (kind === 'alcove' || kind === 'bay') {
    const side = ['north', 'east', 'south', 'west'].includes(at) ? at : 'north', flat = side === 'north' || side === 'south', along = flat ? width : height, deep = flat ? height : width;
    const a = r2(along * (kind === 'bay' ? .2 : .29)), d = r2(kind === 'bay' ? Math.min(2.6, deep * .26) : Math.min(5, deep * .3));
    return pair(side).map(corner => ({ corner, kind: kind === 'bay' ? 'cut' : 'notch', w: flat ? a : d, h: flat ? d : a }));
  }
  const all = ['nw', 'ne', 'sw', 'se'];
  // One circle (an oval in a longer box) around the middle of the room, flat only where a door fits.
  if (kind === 'round') { const flat = Math.min(.6, Math.max(2.2 / Math.min(width, height), .17)), out = Math.hypot(1, flat) / 2; return all.map(corner => ({ corner, kind: 'arc', w: r2(width / 2 * (1 - flat)), h: r2(height / 2 * (1 - flat)), rx: width * out, ry: height * out })); }
  const c = r2(Math.min(width, height) * .24);
  return all.map(corner => ({ corner, kind: 'cut', w: c, h: c }));
}
// A point as seen from the side a gap is in: how far along that side, and how far from it.
const gapAt = ({ side }, room, x, y) => side === 'north' ? [x, y] : side === 'south' ? [x, room.height - y] : side === 'west' ? [y, x] : [y, room.width - x];
// How far (x, y) is inside the edge of one cut, seen from its corner; negative is outside.
function depthPast(cut, room, x, y) {
  if (cut.kind === 'gap') { const [along, deep] = gapAt(cut, room, x, y); return Math.max(cut.from - along, along - cut.from - cut.w, deep - cut.h); }
  const u = cut.corner.endsWith('w') ? x : room.width - x, v = cut.corner.startsWith('n') ? y : room.height - y;
  if (u >= cut.w && v >= cut.h) return Infinity;
  if (cut.kind === 'notch') return Math.max(u - cut.w, v - cut.h);
  if (cut.kind === 'cut') return (u / cut.w + v / cut.h - 1) * (cut.w * cut.h) / Math.hypot(cut.w, cut.h);
  if (u >= cut.w || v >= cut.h) return Infinity;
  return (1 - Math.hypot((room.width / 2 - u) / cut.rx, (room.height / 2 - v) / cut.ry)) * Math.min(cut.rx, cut.ry);
}
// Whether a point is in the room, `margin` clear of the walls its shape adds.
export const insideShape = (room, x, y, margin = 0) => cutsOf(room).every(cut => depthPast(cut, room, x, y) >= margin - EPS);
// Whether a box in the room's own coordinates is clear of what the shape takes off.
export function boxInShape(room, { x, y, width, height }, margin = 0) {
  return cutsOf(room).every(cut => {
    if (cut.kind === 'gap') {
      const [a, d] = gapAt(cut, room, x, y), [b, e] = gapAt(cut, room, x + width, y + height);
      return Math.max(cut.from - Math.max(a, b), Math.min(a, b) - cut.from - cut.w, Math.min(d, e) - cut.h) >= margin - EPS;
    }
    const u = cut.corner.endsWith('w') ? x : x + width, v = cut.corner.startsWith('n') ? y : y + height;
    return depthPast(cut, room, u, v) >= margin - EPS;
  });
}
// The straight parts of one of the room's four walls, as [[from, to], …] along it: one, or two
// where a gap is in between.
export function wallSpans(room, wall) {
  const flat = wall === 'north' || wall === 'south';
  let from = 0, to = flat ? room.width : room.height, gap = null;
  for (const cut of cutsOf(room)) {
    if (cut.kind === 'gap') { if (cut.side === wall) gap = cut; continue; }
    const on = flat ? cut.corner.startsWith(wall === 'north' ? 'n' : 's') : cut.corner.endsWith(wall === 'west' ? 'w' : 'e');
    if (!on) continue;
    const size = flat ? cut.w : cut.h, first = flat ? cut.corner.endsWith('w') : cut.corner.startsWith('n');
    if (first) from = Math.max(from, size); else to = Math.min(to, (flat ? room.width : room.height) - size);
  }
  return (gap ? [[from, gap.from], [gap.from + gap.w, to]] : [[from, to]]).map(([a, b]) => [r2(a), r2(Math.max(a, b))]);
}
// The longest of them.
export const wallSpan = (room, wall) => wallSpans(room, wall).reduce((best, span) => span[1] - span[0] > best[1] - best[0] + EPS ? span : best);
export const OPPOSITE = Object.freeze({ north: 'south', south: 'north', east: 'west', west: 'east' });
// Where two rooms that stand side by side can have a door in `wall` of the first: [[from, to], …]
// along that wall, longest first.
export function meeting(a, b, wall) {
  const flat = wall === 'north' || wall === 'south', base = room => flat ? room.x : room.y, spans = [];
  const gap = wall === 'north' ? a.y - b.y - b.height : wall === 'south' ? a.y + a.height - b.y : wall === 'west' ? a.x - b.x - b.width : a.x + a.width - b.x;
  if (Math.abs(gap) > EPS) return spans;
  for (const [from, to] of wallSpans(a, wall)) for (const [low, high] of wallSpans(b, OPPOSITE[wall])) {
    const start = Math.max(base(a) + from, base(b) + low), end = Math.min(base(a) + to, base(b) + high);
    if (end - start > EPS) spans.push([r2(start - base(a)), r2(end - base(a))]);
  }
  return spans.sort((x, y) => y[1] - y[0] - x[1] + x[0]);
}
// Whether a door or window fits there.
export const isOnWall = (room, { wall, offset, width }, slack = EPS) => wallSpans(room, wall).some(([from, to]) => offset >= from - slack && offset + width <= to + slack);
// The walls a notch adds: { horizontal, at, from, to, side } in the room's own coordinates; side is
// where the room lies ('after' is below or right of the wall, 'before' above or left of it).
export function notchWalls(room) {
  return cutsOf(room).filter(cut => cut.kind === 'notch' || cut.kind === 'gap').flatMap(({ corner, side, kind, from, w, h }) => {
    if (kind === 'gap') {
      const flat = side === 'north' || side === 'south', first = side === 'north' || side === 'west', long = flat ? room.height : room.width, ends = first ? [0, h] : [long - h, long];
      return [
        { horizontal: flat, at: r2(first ? h : long - h), from, to: r2(from + w), side: first ? 'after' : 'before' },
        { horizontal: !flat, at: from, from: r2(ends[0]), to: r2(ends[1]), side: 'before' },
        { horizontal: !flat, at: r2(from + w), from: r2(ends[0]), to: r2(ends[1]), side: 'after' },
      ];
    }
    const north = corner.startsWith('n'), west = corner.endsWith('w');
    return [
      { horizontal: true, at: r2(north ? h : room.height - h), from: r2(west ? 0 : room.width - w), to: r2(west ? w : room.width), side: north ? 'after' : 'before' },
      { horizontal: false, at: r2(west ? w : room.width - w), from: r2(north ? 0 : room.height - h), to: r2(north ? h : room.height), side: west ? 'after' : 'before' },
    ];
  });
}
// The slanted and curved walls, as [[x1, y1], [x2, y2], bend] from left to right in the room's own
// coordinates; bend is [rx, ry, sweep] for a curve. north: the wall is on the room's far side.
export function slantWalls(room) {
  return cutsOf(room).filter(cut => cut.kind === 'cut' || cut.kind === 'arc').map(({ corner, kind, w, h, rx, ry }) => {
    const north = corner.startsWith('n'), west = corner.endsWith('w'), W = room.width, H = room.height;
    const points = north ? west ? [[0, h], [w, 0]] : [[W - w, 0], [W, h]] : west ? [[0, H - h], [w, H]] : [[W - w, H], [W, H - h]];
    return { points, north, bend: kind === 'arc' ? [rx, ry, north ? 1 : 0] : null };
  });
}
// The room's outline as an SVG path, `scale` pixels to the unit, from the point (x, y).
export function outlinePath(room, x, y, scale = 1) {
  const W = room.width, H = room.height, at = Object.fromEntries(cutsOf(room).map(cut => [cut.corner ?? cut.side, cut])), p = (u, v) => `${r2(x + u * scale)} ${r2(y + v * scale)}`;
  if (!cutsOf(room).length) return `M${p(0, 0)}L${p(W, 0)}L${p(W, H)}L${p(0, H)}Z`;
  // Clockwise from the top left: into each corner along one wall, out along the next.
  const turn = (corner, enter, inner, leave, sharp) => { const cut = at[corner]; return !cut ? `L${p(...sharp)}` : `L${p(...enter(cut))}${cut.kind === 'notch' ? `L${p(...inner(cut))}` : ''}${cut.kind === 'arc' ? `A${r2(cut.rx * scale)} ${r2(cut.ry * scale)} 0 0 1 ${p(...leave(cut))}` : `L${p(...leave(cut))}`}`; };
  // Into the gap of a U and out again: a and b are its ends in the order they are passed.
  const dip = (side, place) => { const cut = at[side]; if (!cut) return ''; const [a, b] = side === 'north' || side === 'east' ? [cut.from, cut.from + cut.w] : [cut.from + cut.w, cut.from]; return [[a, 0], [a, cut.h], [b, cut.h], [b, 0]].map(([along, deep]) => `L${p(...place(along, deep))}`).join(''); };
  const path = turn('nw', c => [0, c.h], c => [c.w, c.h], c => [c.w, 0], [0, 0]) + dip('north', (a, d) => [a, d]) + turn('ne', c => [W - c.w, 0], c => [W - c.w, c.h], c => [W, c.h], [W, 0]) + dip('east', (a, d) => [W - d, a])
    + turn('se', c => [W, H - c.h], c => [W - c.w, H - c.h], c => [W - c.w, H], [W, H]) + dip('south', (a, d) => [a, H - d]) + turn('sw', c => [c.w, H], c => [c.w, H - c.h], c => [0, H - c.h], [0, H]) + dip('west', (a, d) => [d, a]);
  return `M${path.slice(1)}Z`;
}
// Turns a shape said as seen from the door ("far right") into the plan's own directions.
// far: the plan wall opposite the main door.
const FACING = { north: { far: 'north', near: 'south', left: 'west', right: 'east' }, south: { far: 'south', near: 'north', left: 'east', right: 'west' }, east: { far: 'east', near: 'west', left: 'north', right: 'south' }, west: { far: 'west', near: 'east', left: 'south', right: 'north' } };
export const wallFacing = (far, side) => FACING[far][side];
export function shapeFacing(shape, far) {
  if (!shape || !SHAPE_KINDS.includes(shape.kind)) return null;
  const sides = String(shape.at ?? '').split(' ').map(side => FACING[far][side]).filter(Boolean);
  if (shape.kind === 'l' || shape.kind === 'z' || shape.kind === 'triangle' && sides.length > 1) { const up = sides.find(side => side === 'north' || side === 'south') ?? 'north', across = sides.find(side => side === 'east' || side === 'west') ?? 'east'; return { kind: shape.kind, at: up[0] + across[0] }; }
  if (['alcove', 'bay', 'u', 't', 'triangle'].includes(shape.kind)) return { kind: shape.kind, at: sides[0] ?? FACING[far].far };
  return { kind: shape.kind };
}
