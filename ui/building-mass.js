// The building from outside: one body under one roof. The rooms of all floors above ground are laid
// over each other; where the outer wall would step in and out by a little, it runs straight, a small
// nook is built over, and only real wings, courtyards and corners stay. Pure geometry, in plan units.
import { levelOf } from './building-model.js';
import { roomType } from './building-furnish.js';

// Steps smaller than this are evened out, nooks narrower than this are closed, and no wall moves
// farther than REACH for it. A yard inside smaller than YARD is under the roof as well.
const STEP = 6, NOOK = 9, REACH = 9, YARD = 7, PORCH = 3;
const r1 = value => Math.round(value * 10) / 10;

// location: a plan; door: { x, y, wall } of the main door, whose way out stays free.
// { rects, solid, rings }: the roof as rectangles, those with the rooms that keep a shape of their
// own (a round tower), and the outline of the roof as closed rings of corners.
export function massOf(location, door = null) {
  const above = location.rooms.filter(room => levelOf(room) >= 1), rooms = above.length ? above : location.rooms;
  const open = room => roomType(room.name) === 'garden' && !room.unexplored;
  const X = Math.floor(Math.min(...rooms.map(room => room.x))) - 1, Y = Math.floor(Math.min(...rooms.map(room => room.y))) - 1;
  const W = Math.ceil(Math.max(...rooms.map(room => room.x + room.width))) + 1 - X, H = Math.ceil(Math.max(...rooms.map(room => room.y + room.height))) + 1 - Y;
  // 0: open ground, 1: under the roof, 2: a room that stands for itself.
  const cells = new Uint8Array(W * H), at = (x, y) => x < 0 || y < 0 || x >= W || y >= H ? 0 : cells[y * W + x];
  const paint = (room, value) => { for (let y = Math.round(room.y - Y); y < Math.round(room.y + room.height - Y); y++) for (let x = Math.round(room.x - X); x < Math.round(room.x + room.width - X); x++) if (value === 1 || cells[y * W + x] !== 1) cells[y * W + x] = value; };
  const plain = rooms.filter(room => !room.shape && !open(room));
  for (const room of plain) paint(room, 1);
  // A room with a shape of its own at the edge shows it; deep inside, the roof covers it.
  const own = rooms.filter(room => !plain.includes(room)).filter(room => {
    const x0 = Math.round(room.x - X), y0 = Math.round(room.y - Y), x1 = Math.round(room.x + room.width - X), y1 = Math.round(room.y + room.height - Y);
    const sides = [Array.from({ length: x1 - x0 }, (_, i) => at(x0 + i, y0 - 1)), Array.from({ length: x1 - x0 }, (_, i) => at(x0 + i, y1)), Array.from({ length: y1 - y0 }, (_, i) => at(x0 - 1, y0 + i)), Array.from({ length: y1 - y0 }, (_, i) => at(x1, y0 + i))];
    const edge = open(room) || sides.some(side => side.filter(value => !value).length > side.length * .6);
    paint(room, edge ? 2 : 1);
    return edge;
  });
  // ---- Straight outer walls ----
  // One side at a time: for every step along it, how far out the building reaches there.
  const side = (along, deep, get, set, keep) => {
    const reach = Array.from({ length: along }, (_, i) => { for (let j = deep - 1; j >= 0; j--) if (get(i, j)) return j; return -1; }), first = [...reach];
    const free = (i, to) => { if (keep(i)) return false; for (let j = reach[i] + 1; j <= to; j++) if (get(i, j) === 2) return false; return get(i, reach[i]) !== 2; };
    for (let turn = 0; turn < 80; turn++) {
      const runs = [];
      reach.forEach((value, i) => { const last = runs.at(-1); if (last && last.value === value) last.to = i; else runs.push({ value, from: i, to: i }); });
      let best = null;
      runs.forEach((run, n) => {
        if (run.value < 0) return;
        const beside = [runs[n - 1], runs[n + 1]].filter(other => other && other.value > run.value), size = run.to - run.from + 1;
        const nook = beside.length === 2 && size < NOOK, to = Math.min(...beside.map(other => other.value));
        if (!beside.length || !nook && to - run.value >= STEP) return;
        const list = Array.from({ length: size }, (_, i) => run.from + i).filter(i => to - first[i] <= REACH * (nook ? 3 : 1) && free(i, to));
        if (list.length && (!best || to - run.value < best.gain)) best = { list, to, gain: to - run.value };
      });
      if (!best) break;
      for (const i of best.list) { for (let j = reach[i] + 1; j <= best.to; j++) set(i, j); reach[i] = best.to; }
    }
  };
  const doorX = door ? Math.floor(door.x - X) : -99, doorY = door ? Math.floor(door.y - Y) : -99;
  const near = (wall, i) => door?.wall === wall && Math.abs(i - (wall === 'north' || wall === 'south' ? doorX : doorY)) <= PORCH;
  for (let round = 0; round < 2; round++) {
    side(W, H, (i, j) => at(i, j), (i, j) => { cells[j * W + i] = 1; }, i => near('south', i));
    side(W, H, (i, j) => at(i, H - 1 - j), (i, j) => { cells[(H - 1 - j) * W + i] = 1; }, i => near('north', i));
    side(H, W, (i, j) => at(j, i), (i, j) => { cells[i * W + j] = 1; }, i => near('east', i));
    side(H, W, (i, j) => at(W - 1 - j, i), (i, j) => { cells[i * W + W - 1 - j] = 1; }, i => near('west', i));
  }
  // ---- Yards inside ----
  const seen = new Uint8Array(W * H);
  const flood = (x, y) => { const stack = [[x, y]], found = []; seen[y * W + x] = 1; while (stack.length) { const [a, b] = stack.pop(); found.push([a, b]); for (const [c, d] of [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]]) if (c >= 0 && d >= 0 && c < W && d < H && !seen[d * W + c] && !cells[d * W + c]) { seen[d * W + c] = 1; stack.push([c, d]); } } return found; };
  flood(0, 0);
  const yards = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!cells[y * W + x] && !seen[y * W + x]) {
    const found = flood(x, y), xs = found.map(cell => cell[0]), ys = found.map(cell => cell[1]), box = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs) + 1, height: Math.max(...ys) - Math.min(...ys) + 1 };
    if (Math.min(box.width, box.height) < YARD) for (const [a, b] of found) cells[b * W + a] = 1;
    else yards.push({ ...box, x: box.x + X, y: box.y + Y });
  }
  // ---- What it is made of ----
  const rects = [];
  let running = new Map();
  for (let y = 0; y <= H; y++) {
    const now = new Map();
    for (let x = 0; x < W && y < H; x++) if (cells[y * W + x] === 1) { const from = x; while (x < W && cells[y * W + x] === 1) x++; const key = `${from}/${x}`; now.set(key, running.get(key) ?? { from, to: x, top: y }); }
    for (const [key, run] of running) if (!now.has(key)) rects.push({ x: run.from + X, y: run.top + Y, width: run.to - run.from, height: y - run.top });
    running = now;
  }
  // The edges of the roof, each with the roof on its right hand, joined into rings.
  const next = new Map(), edge = (a, b, c, d) => { const key = `${a}/${b}`; if (!next.has(key)) next.set(key, []); next.get(key).push([c, d]); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (cells[y * W + x] === 1) {
    if (at(x, y - 1) !== 1) edge(x, y, x + 1, y);
    if (at(x + 1, y) !== 1) edge(x + 1, y, x + 1, y + 1);
    if (at(x, y + 1) !== 1) edge(x + 1, y + 1, x, y + 1);
    if (at(x - 1, y) !== 1) edge(x, y + 1, x, y);
  }
  const rings = [];
  for (const [start, ends] of next) while (ends.length) {
    const ring = [start.split('/').map(Number)];
    let to = ends.pop();
    while (to.join('/') !== start) {
      const [a, b] = ring.at(-1), options = next.get(to.join('/'));
      // At a corner two roofs only touch by, it turns right and stays with its own.
      const pick = options.length > 1 ? options.findIndex(([c, d]) => (to[0] - a) * (d - to[1]) - (to[1] - b) * (c - to[0]) > 0) : 0;
      ring.push(to); to = options.splice(Math.max(0, pick), 1)[0];
    }
    rings.push(ring.filter(([x, y], i) => { const [a, b] = ring[(i || ring.length) - 1], [c, d] = ring[(i + 1) % ring.length]; return !(a === x && x === c || b === y && y === d); }).map(([x, y]) => [x + X, y + Y]));
  }
  return { rects, solid: [...rects, ...own.map(room => ({ x: r1(room.x), y: r1(room.y), width: r1(room.width), height: r1(room.height), own: room.id }))], rings, yards };
}
