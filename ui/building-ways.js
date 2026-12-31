// Where people can walk in a room. The floor is a grid of half units; a piece of furniture takes the
// cells a person could not stand on beside it. A piece may stand where every other spot can still be
// walked to from the door, and people are only placed where somebody can walk.
import { insideShape } from './building-shapes.js';
import { pieceOf } from './building-pieces.js';

const STEP = .5, BODY = .42, REACH = .95; // a step beyond a body's width on this grid
// Corners too small to matter: two cells by three.
const POCKET = 6;
// What stands in the way: no rugs, pictures or small things, and no chairs, which people move.
const LIGHT = new Set(['chair', 'stool', 'cushion', 'bars']);
export const isObstacle = type => { const piece = pieceOf(type); return !piece.flat && piece.where !== 'hang' && piece.where !== 'top' && !LIGHT.has(type); };

export function groundOf(room, doors = []) {
  const nx = Math.max(1, Math.floor(room.width / STEP)), ny = Math.max(1, Math.floor(room.height / STEP)), open = new Uint8Array(nx * ny), at = i => (i + .5) * STEP, stack = new Int32Array(nx * ny), pieces = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = at(i), y = at(j); if (x >= BODY && y >= BODY && x <= room.width - BODY && y <= room.height - BODY && insideShape(room, x, y, BODY)) open[j * nx + i] = 1; }
  const each = ({ x, y, width, height }, by, visit) => {
    const i0 = Math.max(0, Math.ceil((x - by) / STEP - .5 + 1e-6)), i1 = Math.min(nx - 1, Math.floor((x + width + by) / STEP - .5 - 1e-6)), j0 = Math.max(0, Math.ceil((y - by) / STEP - .5 + 1e-6)), j1 = Math.min(ny - 1, Math.floor((y + height + by) / STEP - .5 - 1e-6));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (visit(j * nx + i)) return true;
    return false;
  };
  function spread(from, seen, mark = 1) {
    let top = 0, count = 0;
    if (!open[from] || seen[from]) return 0;
    stack[top++] = from; seen[from] = mark;
    while (top) {
      const cell = stack[--top], i = cell % nx; count++;
      for (const next of [i ? cell - 1 : -1, i < nx - 1 ? cell + 1 : -1, cell - nx, cell + nx]) if (next >= 0 && next < open.length && open[next] && !seen[next]) { seen[next] = mark; stack[top++] = next; }
    }
    return count;
  }
  // The open cell in front of each door.
  const nearest = (x, y, within) => { let best = -1, far = within; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (open[j * nx + i]) { const away = Math.hypot(at(i) - x, at(j) - y); if (away < far) { far = away; best = j * nx + i; } } return best; };
  const entries = doors.map(({ wall, offset, width }) => { const mid = offset + width / 2; return wall === 'north' ? nearest(mid, .8, 2) : wall === 'south' ? nearest(mid, room.height - .8, 2) : wall === 'west' ? nearest(.8, mid, 2) : nearest(room.width - .8, mid, 2); }).filter(cell => cell >= 0);
  // Every part of the floor somebody can come to: from a door, or without one the largest.
  function walk() {
    const seen = new Uint8Array(open.length);
    let count = 0;
    if (entries.length) { count = spread(entries[0], seen); if (count) return { seen, count }; }
    let best = null;
    const all = new Uint8Array(open.length);
    for (let cell = 0; cell < open.length; cell++) if (open[cell] && !all[cell]) { const own = new Uint8Array(open.length), size = spread(cell, own); own.forEach((value, i) => { if (value) all[i] = 1; }); if (!best || size > best.count) best = { seen: own, count: size }; }
    return best ?? { seen, count: 0 };
  }
  let now = null;
  const bare = open.slice();
  const walked = () => now ??= walk();
  return {
    // Whether a piece can stand there and leave a way to everything else, and to itself. loose: a corner of
    // the floor may be lost for it, but never a way between doors.
    leavesWay(rect, loose = false) {
      const before = walked(), taken = [];
      if (!before.count) return true;
      each(rect, BODY, cell => { if (open[cell]) { taken.push(cell); open[cell] = 0; } return false; });
      if (!taken.length) return true;
      const after = walk(), lost = before.count - taken.filter(cell => before.seen[cell]).length - after.count;
      const fine = after.count > 0 && lost <= (loose ? POCKET * 4 : POCKET) && entries.every(cell => !before.seen[cell] || after.seen[cell]) && each(rect, REACH, cell => !!after.seen[cell])
        && (loose || pieces.every(piece => !each(piece, REACH, cell => !!before.seen[cell]) || each(piece, REACH, cell => !!after.seen[cell])));
      for (const cell of taken) open[cell] = 1;
      return fine;
    },
    add(rect) { each(rect, BODY, cell => { open[cell] = 0; return false; }); pieces.push(rect); now = null; },
    clear() { open.set(bare); pieces.length = 0; now = null; },
    // Whether somebody can come to the point: a cell beside it can be walked to.
    canReach(x, y) { const { seen, count } = walked(); return !count || each({ x, y, width: 0, height: 0 }, STEP * .75, cell => !!seen[cell]); },
  };
}
