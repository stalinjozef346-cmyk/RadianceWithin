import { esc } from './ui.js';
import { furnitureArt, furnitureBody, floorPattern } from './building-art.js';
import { floorFor, fabricFor, hashOf } from './building-furnish.js';
import { FURNITURE_TYPES, WALKABLE_FURNITURE, levelName, levelOf, levelsOf } from './building-model.js';

// The floor plan, seen from above and slightly in front: walls have a top and a
// near face, furniture stands up from the floor, and your room is the lit one.
// The geometry comes from layout records; drawing never changes them.
const UNIT = 18;
const PAD = 44;
const COLORS = Object.freeze({ background: '#0D1922', text: '#E3E9EA', muted: '#A9BAC4', gold: '#F0BE87', glass: '#A8DCEA' });
// Wall thickness, and how tall the visible face of a wall is.
const OUTER = 12, INNER = 8, FACE = 21;
const FURNITURE_LABELS = Object.fromEntries(FURNITURE_TYPES.map(item => [item.id, item.label]));
let instance = 0;
const num = value => Number.isFinite(Number(value)) ? Number(Number(value).toFixed(2)) : 0;
const bounded = (value, min, max, fallback) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;
const safeColor = color => /^#[0-9a-f]{6}$/i.test(String(color)) ? color : '#9B8BC7';
const attrs = (location, roomId = '', id = '') => `data-location-id="${esc(location.id)}"${roomId ? ` data-room-id="${esc(roomId)}"` : ''}${id ? ` data-id="${esc(id)}"` : ''}`;
// "The King" is a K.
const letters = person => Array.from(String(person.name || '').replace(/^the\s+(?=\S)/iu, '')).filter(letter => /[\p{L}\p{N}]/u.test(letter));
const firstLetter = person => person.kind === 'unknown' ? '?' : (letters(person)[0] || '?').toLocaleUpperCase();
// Marker text: one letter, or two when names share a first letter (Bella "Ba", Ben "Bn").
// The plan and the people list use the same labels.
export function markerLabels(people) {
  const named = people.filter(person => person.kind !== 'unknown' && !(person.kind === 'user' && person.name === '{user}'));
  const result = new Map();
  // "Guard 12" keeps its number, "Lady Beatrice" is told from "Lady Emilia" by the second
  // name; then the second letter, and the last one.
  const choices = person => {
    const all = letters(person), first = firstLetter(person), number = /(?:^|\D)0*(\d{1,2})\D*$/u.exec(String(person.name))?.[1];
    if (number && !/^\p{N}$/u.test(first)) return [first + number];
    const parts = String(person.name).split(/[^\p{L}\p{N}']+/u).filter(Boolean), last = parts.length > 1 ? Array.from(parts.at(-1))[0] : '';
    return [...new Set([last, all[1], all.at(-1)].filter(Boolean).map(letter => first + letter.toLocaleLowerCase()))].filter(text => Array.from(text).length > 1);
  };
  const clashes = new Map();
  for (const person of named) { const first = firstLetter(person); clashes.set(first, [...clashes.get(first) ?? [], person]); }
  for (const person of people) {
    const first = firstLetter(person), clash = clashes.get(first) ?? [];
    if (person.kind === 'unknown' || !named.includes(person) || clash.length < 2) { result.set(person.id, first); continue; }
    const label = choices(person).find(text => clash.filter(other => choices(other).includes(text)).length === 1);
    if (label) result.set(person.id, label);
  }
  // Still alike: any other letter of the name, then the first free number.
  const used = new Set(result.values());
  for (const person of named) {
    if (result.has(person.id)) continue;
    const first = firstLetter(person), own = [...choices(person), ...letters(person).slice(1).map(letter => first + letter.toLocaleLowerCase())];
    let label = own.find(text => !used.has(text));
    for (let number = 1; !label; number++) if (!used.has(first + number)) label = first + number;
    used.add(label); result.set(person.id, label);
  }
  return result;
}
// Shared with the people list so a marker's letters read the same in both places.
export function markerInk(color) {
  const safe = /^#[0-9a-f]{6}$/i.test(String(color)) ? color : '#9B8BC7';
  const channels = [1, 3, 5].map(index => parseInt(safe.slice(index, index + 2), 16) / 255).map(value => value <= .04045 ? value / 12.92 : Math.pow((value + .055) / 1.055, 2.4));
  return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722 > .32 ? '#132331' : '#FFFFFF';
}
// How wide a sign's text is, as SillyTavern's own font (Noto Sans) draws it: the widest of the usual ones.
const textWidth = (text, font = 14) => Array.from(String(text)).reduce((sum, letter) => sum + (/[iljI.,:' ]/.test(letter) ? .3 : /[frt()·-]/.test(letter) ? .42 : /[mwMW@%]/.test(letter) ? .93 : /[^\u0000-\u00ff]/.test(letter) ? .95 : /[A-Z&]/.test(letter) ? .7 : .6) * font, 0);
function fittedText(value, width, font = 14) {
  const letters = Array.from(String(value || 'Room'));
  if (textWidth(letters.join(''), font) <= width) return letters.join('');
  while (letters.length > 1 && textWidth(letters.join('') + '…', font) > width) letters.pop();
  return letters.join('') + '…';
}
const validRoom = room => room && [room.x, room.y, room.width, room.height].every(Number.isFinite) && room.width > 0 && room.height > 0;
const box = (room, offsetX, offsetY) => ({ x: offsetX + room.x * UNIT, y: offsetY + room.y * UNIT, width: room.width * UNIT, height: room.height * UNIT });
const overlaps = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

function openingGeometry(opening, room, offsetX, offsetY) {
  const r = box(room, offsetX, offsetY), length = opening.width * UNIT, distance = opening.offset * UNIT;
  if (opening.wall === 'north') return { x: r.x + distance, y: r.y, dx: length, dy: 0, nx: 0, ny: 1, horizontal: true, fixed: r.y, start: r.x + distance, end: r.x + distance + length };
  if (opening.wall === 'south') return { x: r.x + distance, y: r.y + r.height, dx: length, dy: 0, nx: 0, ny: -1, horizontal: true, fixed: r.y + r.height, start: r.x + distance, end: r.x + distance + length };
  if (opening.wall === 'east') return { x: r.x + r.width, y: r.y + distance, dx: 0, dy: length, nx: -1, ny: 0, horizontal: false, fixed: r.x + r.width, start: r.y + distance, end: r.y + distance + length };
  return { x: r.x, y: r.y + distance, dx: 0, dy: length, nx: 1, ny: 0, horizontal: false, fixed: r.x, start: r.y + distance, end: r.y + distance + length };
}


// ---- Walls ---------------------------------------------------------------------
// Every stretch of wall once, in pixels: { horizontal, fixed, start, end, outer,
// above, below }. `above`/`below` are the rooms on a horizontal wall's two sides.
// Two hallways that meet have no wall between them.
function wallRuns(rooms, offsetX, offsetY) {
  const runs = [], near = (a, b) => Math.abs(a - b) < 1e-6;
  for (const room of rooms) for (const side of ['north', 'south', 'west', 'east']) {
    const horizontal = side === 'north' || side === 'south';
    const fixed = side === 'north' ? room.y : side === 'south' ? room.y + room.height : side === 'west' ? room.x : room.x + room.width;
    const start = horizontal ? room.x : room.y, end = start + (horizontal ? room.width : room.height), first = side === 'south' || side === 'east';
    const pixel = (from, to, outer, other) => runs.push({
      horizontal, outer, fixed: (horizontal ? offsetY : offsetX) + fixed * UNIT, start: (horizontal ? offsetX : offsetY) + from * UNIT, end: (horizontal ? offsetX : offsetY) + to * UNIT,
      above: side === 'south' ? room : side === 'north' ? other : null, below: side === 'north' ? room : side === 'south' ? other : null,
    });
    const touching = rooms.filter(other => other !== room && near(side === 'north' ? other.y + other.height : side === 'south' ? other.y : side === 'west' ? other.x + other.width : other.x, fixed))
      .map(other => ({ other, from: Math.max(start, horizontal ? other.x : other.y), to: Math.min(end, horizontal ? other.x + other.width : other.y + other.height) }))
      .filter(item => item.to - item.from > 1e-6).sort((a, b) => a.from - b.from);
    let cursor = start;
    for (const { other, from, to } of touching) {
      if (from > cursor + 1e-6) pixel(cursor, from, true, null);
      // A shared wall belongs to the room above or left of it, so it is drawn once.
      if (first && !(room.kind === 'hall' && other.kind === 'hall')) pixel(from, to, false, other);
      cursor = Math.max(cursor, to);
    }
    if (cursor < end - 1e-6) pixel(cursor, end, true, null);
  }
  return runs;
}
// A wall's stretches between the openings that pass through it, whichever room owns them.
function cutRun(run, openings, through = () => true) {
  const cuts = openings.filter(item => through(item) && item.geometry.horizontal === run.horizontal && Math.abs(item.geometry.fixed - run.fixed) < .05)
    .map(item => [Math.max(run.start, item.geometry.start), Math.min(run.end, item.geometry.end)]).filter(([start, end]) => end > start).sort((a, b) => a[0] - b[0]);
  const parts = [];
  let cursor = run.start;
  for (const [start, end] of cuts) { if (start > cursor) parts.push([cursor, start]); cursor = Math.max(cursor, end); }
  if (cursor < run.end) parts.push([cursor, run.end]);
  return parts;
}
const isDoor = item => item.opening.type === 'door';
const runPath = (run, [start, end]) => run.horizontal ? `M${num(start)} ${num(run.fixed)}H${num(end)}` : `M${num(run.fixed)} ${num(start)}V${num(end)}`;
// Wall tops: dark edges around a lighter cap, outer walls thicker.
function wallTops(runs, openings) {
  const path = outer => runs.filter(run => run.outer === outer).flatMap(run => cutRun(run, openings).map(part => runPath(run, part))).join('');
  const outer = path(true), inner = path(false), stroke = (d, color, width) => d ? `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="square"/>` : '';
  return `<g class="bd-walls">${stroke(inner, '#15110E', INNER)}${stroke(outer, '#15110E', OUTER)}${stroke(inner, '#7D6B5A', INNER - 3)}${stroke(outer, '#8D7A67', OUTER - 3.5)}${stroke(outer, '#A8947E', 2)}</g>`;
}
// The near face of each horizontal wall, below its top: plaster and a skirting
// board indoors, brick outside. Doors leave a gap; windows show as panes.
function wallFaces(runs, openings, prefix, inside) {
  return runs.filter(run => run.horizontal && !!run.below === inside).map(run => {
    const y = run.fixed + (run.outer ? OUTER : INNER) / 2 - .5, ends = run.outer ? OUTER / 2 : 0;
    const faces = cutRun(run, openings, isDoor).map(([start, end]) => {
      const x = inside ? start : start === run.start ? start - ends : start, right = inside ? end : end === run.end ? end + ends : end;
      return `<rect x="${num(x)}" y="${num(y)}" width="${num(right - x)}" height="${FACE}" fill="url(#${prefix}-${inside ? 'plaster' : 'brick'})"/>${inside ? `<rect x="${num(x)}" y="${num(y + FACE - 4)}" width="${num(right - x)}" height="4" fill="#4A3324"/><path d="M${num(x)} ${num(y + FACE - 4)}H${num(right)}" stroke="#9C7A58" stroke-width=".8"/>` : ''}<rect x="${num(x)}" y="${num(y)}" width="${num(right - x)}" height="5" fill="#000" fill-opacity=".26"/>`;
    }).join('');
    const panes = openings.filter(item => !isDoor(item) && item.geometry.horizontal && Math.abs(item.geometry.fixed - run.fixed) < .05 && item.geometry.start >= run.start - .5 && item.geometry.end <= run.end + .5).map(({ geometry: g }) => {
      const x = g.start + 1, w = g.end - g.start - 2, top = y + 2.5, h = FACE - 9;
      return `<rect x="${num(x)}" y="${num(top)}" width="${num(w)}" height="${num(h)}" fill="url(#${prefix}-pane)" stroke="#3B2A1D" stroke-width="1.6"/><path d="M${num(x + w / 2)} ${num(top)}V${num(top + h)}M${num(x)} ${num(top + h / 2)}H${num(x + w)}" stroke="#3B2A1D" stroke-width="1"/>`;
    }).join('');
    // A front step in the gap an outside door leaves in the brick.
    const steps = inside ? '' : openings.filter(item => isDoor(item) && item.geometry.horizontal && Math.abs(item.geometry.fixed - run.fixed) < .05 && item.geometry.start >= run.start - .5 && item.geometry.end <= run.end + .5)
      .map(({ geometry: g }) => [[0, '#8B857D'], [7, '#77716A'], [14, '#645F59']].map(([down, fill]) => `<rect x="${num(g.start - 2)}" y="${num(y + down)}" width="${num(g.end - g.start + 4)}" height="8" fill="${fill}" stroke="#2C2723" stroke-width=".8"/>`).join('')).join('');
    return faces + panes + steps;
  }).join('');
}
// Soft shade where the floor meets the walls.
function wallShade(runs, openings, prefix) {
  const d = runs.flatMap(run => cutRun(run, openings, isDoor).map(part => runPath(run, part))).join('');
  return `<path d="${d}" transform="translate(3 ${FACE * .45})" fill="none" stroke="#000" stroke-opacity=".62" stroke-width="15" filter="url(#${prefix}-soft)"/>`;
}
// Daylight on the floor in front of a window.
function windowLight({ opening, geometry: g }, prefix) {
  const reach = 50, spread = 12, along = g.end - g.start, base = opening.wall === 'north' ? FACE : 0;
  const a = [g.x, g.y + base], b = [g.x + g.dx, g.y + g.dy + base], out = ([x, y], way) => [x + g.nx * reach + (g.horizontal ? way * spread : 0), y + g.ny * reach + (g.horizontal ? 0 : way * spread)];
  return along > 0 ? `<path d="M${[a, b, out(b, 1), out(a, -1)].map(point => point.map(num).join(' ')).join('L')}Z" fill="url(#${prefix}-day-${opening.wall})"/>` : '';
}

function roomFloor(room, offsetX, offsetY, prefix, index) {
  const r = box(room, offsetX, offsetY);
  return `<rect class="bd-room-floor" x="${num(r.x)}" y="${num(r.y)}" width="${num(r.width)}" height="${num(r.height)}" fill="url(#${prefix}-floor-${index})"/>`;
}
function roomControl(room, location, scene, selectedRoomId, offsetX, offsetY, prefix, editing, count) {
  const r = box(room, offsetX, offsetY), current = room.id === scene.roomId, selected = room.id === selectedRoomId, top = FACE + 7;
  return `<g class="bd-room-control ${current ? 'is-current' : ''} ${selected ? 'is-selected' : ''}" role="button" tabindex="0" aria-pressed="${selected}" aria-label="${esc(room.unexplored ? 'Unexplored room' : room.name)}${current ? '. Your current room' : '. Not your current room'}${count ? `. ${count} ${count === 1 ? 'person' : 'people'}` : ''}. Select room." data-action="layout:room-select" ${attrs(location, room.id, room.id)}><title>${esc(room.unexplored ? 'Not explored yet' : room.name)}${current ? ' · You are here' : ''}</title><rect x="${num(r.x)}" y="${num(r.y)}" width="${num(r.width)}" height="${num(r.height)}" fill="${editing ? `url(#${prefix}-room-grid)` : '#000'}" ${editing ? '' : 'fill-opacity="0"'}/><rect class="bd-room-focus" x="${num(r.x + 8)}" y="${num(r.y + top)}" width="${num(Math.max(1, r.width - 16))}" height="${num(Math.max(1, r.height - top - 8))}" rx="2" fill="none" stroke="#BFE4F1" stroke-width="1.8" stroke-dasharray="6 4" stroke-opacity="${selected && !current ? '.95' : '0'}" pointer-events="none"/></g>`;
}
// Rooms you are not in are in shadow; yours is lit. A picked room is easier to see.
function roomMood(room, scene, selectedRoomId, offsetX, offsetY, prefix) {
  const r = box(room, offsetX, offsetY), at = `x="${num(r.x)}" y="${num(r.y)}" width="${num(r.width)}" height="${num(r.height)}"`;
  if (room.id === scene.roomId) return `<rect ${at} fill="url(#${prefix}-lamp)"/>`;
  return `<rect ${at} fill="#07111A" fill-opacity="${room.id === selectedRoomId ? '.06' : '.27'}"/>`;
}
function currentOutline(room, offsetX, offsetY) {
  const r = box(room, offsetX, offsetY);
  return `<rect class="bd-here" x="${num(r.x)}" y="${num(r.y)}" width="${num(r.width)}" height="${num(r.height)}" fill="none" stroke="${COLORS.gold}" stroke-width="2.6"/>`;
}

// A room's name is a sign on its back wall when there is space beside the doors,
// windows and people there; otherwise it goes where it covers the least.
function labelPosition(room, furniture, people, openings, offsetX, offsetY, current, spots) {
  const r = box(room, offsetX, offsetY), available = Math.max(16, r.width - 20), hall = room.kind === 'hall', font = hall ? 12 : 14;
  const count = people.filter(item => item.roomId === room.id).length;
  let countText = count ? ` · ${count}` : '', pin = current ? 15 : 0, label = fittedText(room.name, available - 16 - pin - textWidth(countText, font), font);
  // In a narrow room the name matters more than the pin and the count.
  if (label.endsWith('…') && (pin || countText)) { countText = ''; pin = 0; label = fittedText(room.name, available - 10, font); }
  // A short name ("Stairs") is written whole, a little over the edge if need be.
  if (label.endsWith('…') && textWidth(room.name, font) + 12 <= r.width) label = room.name;
  const width = Math.min(label === room.name ? r.width - 4 : available, Math.max(textWidth(label + countText, font) + 20 + pin, 42)), height = hall ? 21 : 25;
  const sign = r.y + 1, top = r.y + FACE + 10, bottom = Math.max(top, r.y + r.height - height - 10), middle = r.y + (r.height - height) / 2;
  const center = r.x + (r.width - width) / 2, left = r.x + 10, right = r.x + r.width - width - 10;
  const columns = [center, left, right, left + (right - left) / 4, left + (right - left) * 3 / 4];
  const candidates = [sign, top, bottom, middle].flatMap(y => columns.map(x => ({ x, y, width, height })));
  const obstructions = furniture.filter(item => item.roomId === room.id && !WALKABLE_FURNITURE.has(item.type)).map(item => ({ x: r.x + item.x * UNIT - 3, y: Math.max(r.y + FACE + 6, r.y + item.y * UNIT), width: item.width * UNIT + 6, height: item.height * UNIT + 8, weight: 1 }));
  for (const person of people.filter(item => item.roomId === room.id)) { const spot = spots.get(person.id); obstructions.push({ x: spot.x - 22, y: spot.y - 22, width: 44, height: 44 }); }
  for (const { opening, geometry: g } of openings) {
    const length = opening.type === 'door' ? opening.width * UNIT : 0, face = g.horizontal ? FACE + 6 : 0;
    const x = Math.min(g.x, g.x + g.dx, g.x + g.nx * length) - 5, y = Math.min(g.y, g.y + g.dy, g.y + g.ny * length) - 5;
    obstructions.push({ x, y, width: Math.abs(g.dx) + Math.abs(g.nx * length) + 10, height: Math.max(face, Math.abs(g.dy) + Math.abs(g.ny * length)) + 10, weight: opening.type === 'window' ? .1 : 1.5 });
  }
  const ranked = candidates.map((candidate, index) => ({ ...candidate, score: obstructions.reduce((score, obstruction) => score + overlaps(candidate, obstruction) * (obstruction.weight ?? 3), 0) + (candidate.y === sign ? 0 : 150) + index * .01 }));
  return { ...ranked.sort((a, b) => a.score - b.score)[0], label, countText, font, pin };
}
// A room the story has not seen: mist over a plain floor, and a question mark.
function unexploredRoom(room, offsetX, offsetY, prefix) {
  const r = box(room, offsetX, offsetY), seed = hashOf(room.id), cx = r.x + r.width / 2, cy = r.y + (r.height + FACE) / 2, size = Math.min(38, r.height * .5, r.width * .5);
  const puffs = Array.from({ length: 5 }, (_, index) => {
    const at = (seed >>> index * 5) % 32 / 32, rx = r.width * (.26 + at * .16), ry = r.height * (.24 + (1 - at) * .14);
    return `<ellipse cx="${num(r.x + r.width * (.14 + index * .18))}" cy="${num(r.y + r.height * (.3 + at * .5))}" rx="${num(rx)}" ry="${num(ry)}" fill="url(#${prefix}-mist)"/>`;
  }).join('');
  return `<svg class="bd-unexplored" x="${num(r.x)}" y="${num(r.y)}" width="${num(r.width)}" height="${num(r.height)}" viewBox="${num(r.x)} ${num(r.y)} ${num(r.width)} ${num(r.height)}"><rect x="${num(r.x)}" y="${num(r.y)}" width="${num(r.width)}" height="${num(r.height)}" fill="#16232D" fill-opacity=".93"/>${puffs}<text x="${num(cx)}" y="${num(cy + size * .35)}" text-anchor="middle" font-size="${num(size)}" font-weight="700" fill="#C6D6DF" fill-opacity=".8" stroke="#0B151D" stroke-width="4" stroke-opacity=".55" paint-order="stroke">?</text></svg>`;
}
function roomLabel(room, furniture, people, openings, offsetX, offsetY, current, spots) {
  const p = labelPosition(room, furniture, people, openings, offsetX, offsetY, current, spots), hall = room.kind === 'hall';
  const baseline = p.y + p.height / 2 + p.font * .35, middle = p.x + (p.width + p.pin) / 2;
  const pin = p.pin ? `<path d="M${num(p.x + 14)} ${num(p.y + p.height / 2 + 6.5)}c-3.2-3.8-4.8-6-4.8-8.2a4.8 4.8 0 0 1 9.6 0c0 2.2-1.6 4.4-4.8 8.2z" fill="${COLORS.gold}"/><circle cx="${num(p.x + 14)}" cy="${num(p.y + p.height / 2 - 1.8)}" r="1.8" fill="#4A3121"/>` : '';
  return `<g class="bd-room-label" aria-hidden="true" pointer-events="none"><rect x="${num(p.x + 1.5)}" y="${num(p.y + 2.5)}" width="${num(p.width)}" height="${p.height}" rx="4" fill="#000" fill-opacity=".35"/><rect x="${num(p.x)}" y="${num(p.y)}" width="${num(p.width)}" height="${p.height}" rx="4" fill="${current ? '#4A3121' : hall ? '#1C262E' : '#18242D'}" fill-opacity=".95" stroke="${current ? COLORS.gold : '#8E7B66'}" stroke-width="${current ? 1.4 : 1}" stroke-opacity="${current ? 1 : .75}"/>${pin}<text x="${num(middle)}" y="${num(baseline)}" text-anchor="middle" fill="${current ? '#FFE3BC' : hall ? COLORS.muted : COLORS.text}" font-size="${p.font}" font-weight="600">${esc(p.label)}${p.countText ? `<tspan fill="${current ? '#EFCB9D' : COLORS.muted}" font-weight="500">${esc(p.countText)}</tspan>` : ''}</text></g>`;
}

function furnitureItem(item, room, location, offsetX, offsetY, editing, current) {
  const r = box(room, offsetX, offsetY), x = r.x + item.x * UNIT, y = r.y + item.y * UNIT, width = item.width * UNIT, height = item.height * UNIT;
  const rotation = [0, 90, 180, 270].includes(item.rotation) ? item.rotation : 0;
  const sideways = rotation === 90 || rotation === 270, w = sideways ? height : width, h = sideways ? width : height;
  const name = item.name || FURNITURE_LABELS[item.type] || 'Furniture', tone = fabricFor(`${location.name}/${room.name}${item.type === 'rug' ? '/rug' : ''}`);
  const a = editing ? `role="button" tabindex="0" aria-label="${esc(`Edit ${name} in ${room.name}. Drag, or use the arrow keys, to move. Alt with the arrow keys resizes; R turns it.`)}" data-action="layout:furniture-edit" data-draggable="true" ${attrs(location, room.id, item.id)}` : 'aria-hidden="true" pointer-events="none"';
  return `<g class="bd-furniture ${editing ? 'is-editable' : ''} ${current ? 'in-current-room' : ''}" ${a}><title>${esc(name)}</title><g class="bd-furniture-art" pointer-events="none"><g transform="translate(${num(x)} ${num(y)})">${furnitureBody(item.type, width, height, tone)}</g><g transform="translate(${num(x + width / 2)} ${num(y + height / 2)}) rotate(${rotation}) translate(${num(-w / 2)} ${num(-h / 2)})">${furnitureArt(item.type, w, h, tone, `${item.id}${room.name}`)}</g></g><rect class="bd-item-focus" x="${num(x - 4)}" y="${num(y - 4)}" width="${num(width + 8)}" height="${num(height + 8)}" rx="4" fill="#FFFFFF" fill-opacity="0" stroke="#D5F0F9" stroke-width="1.6" stroke-dasharray="4 3" stroke-opacity="0"/></g>`;
}

// Pointer-only handles beside a furnishing in edit mode (the keyboard uses Alt+arrows and R).
// They follow the furnishing in the drawing and show while it is pointed at or focused.
function furnitureHandles(item, room, location, offsetX, offsetY) {
  const r = box(room, offsetX, offsetY), right = r.x + (item.x + item.width) * UNIT, top = r.y + item.y * UNIT, bottom = r.y + (item.y + item.height) * UNIT;
  const data = attrs(location, room.id, item.id);
  return `<g class="bd-handles" aria-hidden="true"><g class="bd-handle bd-turn-handle" data-action="layout:furniture-rotate" ${data}><title>Turn a quarter</title><circle cx="${num(right)}" cy="${num(top)}" r="9" fill="#F0C98E" stroke="#102331" stroke-width="1.5"/><path d="M${num(right - 4)} ${num(top + 1.5)}a4.2 4.2 0 1 1 1.6 3.1" fill="none" stroke="#2A1C10" stroke-width="1.6" stroke-linecap="round"/><path d="M${num(right - 5.8)} ${num(top + 4.6)}l1.2-3.2 2.9 1.6" fill="none" stroke="#2A1C10" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></g><g class="bd-handle bd-resize-handle" data-drag="resize" ${data}><title>Drag to resize</title><rect x="${num(right - 6)}" y="${num(bottom - 6)}" width="12" height="12" rx="2.5" fill="#F0C98E" stroke="#102331" stroke-width="1.5"/><path d="M${num(right - 2.5)} ${num(bottom + 2.5)}l5-5M${num(right + 1)} ${num(bottom + 2.5)}l1.5-1.5" stroke="#2A1C10" stroke-width="1.3" stroke-linecap="round"/></g></g>`;
}

function openingItem(record, location, editing, current, outer) {
  const { opening, room, geometry: g } = record, length = opening.width * UNIT, thick = outer ? OUTER : INNER;
  const title = `${opening.type === 'window' ? 'Window' : 'Door'} · ${room.name} · ${opening.wall} wall`;
  const across = size => g.horizontal ? { x: g.start, y: g.fixed - size / 2, width: g.end - g.start, height: size } : { x: g.fixed - size / 2, y: g.start, width: size, height: g.end - g.start };
  const slab = (size, fill, extra = '') => { const s = across(size); return `<rect x="${num(s.x)}" y="${num(s.y)}" width="${num(s.width)}" height="${num(s.height)}" fill="${fill}" ${extra}/>`; };
  const post = at => g.horizontal ? `<rect x="${num(at - 2)}" y="${num(g.fixed - thick / 2 - 1)}" width="4" height="${thick + 2}" rx="1" fill="#C09566" stroke="#2A1A0F" stroke-width=".8"/>` : `<rect x="${num(g.fixed - thick / 2 - 1)}" y="${num(at - 2)}" width="${thick + 2}" height="4" rx="1" fill="#C09566" stroke="#2A1A0F" stroke-width=".8"/>`;
  let art;
  if (opening.type === 'window') {
    art = slab(thick, '#2B1D13') + `<g class="bd-window-pane">${slab(Math.max(3, thick - 5), COLORS.glass, 'stroke="#E9F8FC" stroke-width=".8"')}</g>` + post(g.start) + post((g.start + g.end) / 2) + post(g.end);
  } else if (room.unexplored) {
    // Nobody has opened this one yet.
    art = slab(thick, '#5F412B') + slab(4, '#8A5F3C', 'stroke="#2A1A0F" stroke-width=".8"') + post(g.start) + post(g.end);
  } else {
    // The leaf stands open into the room it belongs to.
    const tipX = g.x + g.nx * length, tipY = g.y + g.ny * length, sweep = opening.wall === 'north' || opening.wall === 'east' ? 1 : 0;
    const leaf = `M${num(g.x)} ${num(g.y)}L${num(tipX)} ${num(tipY)}`;
    art = slab(thick, '#5F412B') + `<path class="bd-door-swing" d="M${num(g.x + g.dx)} ${num(g.y + g.dy)}A${num(length)} ${num(length)} 0 0 ${sweep} ${num(tipX)} ${num(tipY)}" fill="none" stroke="#FFE9CB" stroke-width="1" stroke-dasharray="2.5 3.5" stroke-opacity="${current ? '.5' : '.26'}"/><path d="${leaf}" transform="translate(2 4)" stroke="#000" stroke-opacity=".35" stroke-width="5"/><path d="${leaf}" stroke="#2A1A0F" stroke-width="6"/><path d="${leaf}" stroke="${current ? '#C28A57' : '#9A6C45'}" stroke-width="4"/><circle cx="${num(g.x + g.nx * length * .85 + (g.horizontal ? 2.6 : 0))}" cy="${num(g.y + g.ny * length * .85 + (g.horizontal ? 0 : 2.6))}" r="1.5" fill="#F1CF82"/>` + post(g.start) + post(g.end);
  }
  const swing = opening.type === 'door' ? length : 0;
  const minX = Math.min(g.x, g.x + g.dx, g.x + g.nx * swing) - 7, minY = Math.min(g.y, g.y + g.dy, g.y + g.ny * swing) - 7;
  const width = Math.max(14, Math.abs(g.dx) + Math.abs(g.nx * swing) + 14), height = Math.max(14, Math.abs(g.dy) + Math.abs(g.ny * swing) + 14);
  const a = editing ? `role="button" tabindex="0" aria-label="${esc(`Edit ${title}. Drag along the wall, or use the arrow keys, to move.`)}" data-action="layout:opening-edit" data-draggable="true" data-wall="${esc(opening.wall)}" ${attrs(location, room.id, opening.id)}` : 'aria-hidden="true" pointer-events="none"';
  return `<g class="bd-opening ${editing ? 'is-editable' : ''}" ${a}><title>${esc(title)}</title><rect class="bd-item-focus" x="${num(minX)}" y="${num(minY)}" width="${num(width)}" height="${num(height)}" rx="3" fill="#FFFFFF" fill-opacity="0" stroke="#D5F0F9" stroke-width="1.6" stroke-dasharray="4 3" stroke-opacity="0"/><g pointer-events="none">${art}</g></g>`;
}

// Saved spots are normally kept apart when people are placed. Older or in-chat
// data can still stack; the drawing then fans markers out without changing data,
// inside the room when it can and past its walls when the room is too small.
function spreadMarkers(people, roomsById, offsetX, offsetY) {
  const GAP = 1.75 * UNIT, placed = [], spots = new Map();
  for (const person of [...people.filter(item => item.kind === 'user'), ...people.filter(item => item.kind !== 'user')]) {
    const r = box(roomsById.get(person.roomId), offsetX, offsetY), base = { x: r.x + person.x * UNIT, y: r.y + person.y * UNIT };
    const clear = point => placed.every(other => Math.hypot(other.x - point.x, other.y - point.y) >= GAP - .5);
    const inside = point => point.x >= r.x + 8 && point.x <= r.x + r.width - 8 && point.y >= r.y + 8 && point.y <= r.y + r.height - 8;
    let spot = base;
    if (!clear(base)) {
      search: for (const confined of [true, false]) for (let ring = 1; ring <= 5; ring++) for (let step = 0; step < 8 * ring; step++) {
        const angle = -Math.PI / 2 + step * 2 * Math.PI / (8 * ring), point = { x: base.x + Math.cos(angle) * GAP * ring, y: base.y + Math.sin(angle) * GAP * ring };
        if ((!confined || inside(point)) && clear(point)) { spot = point; break search; }
      }
    }
    placed.push(spot); spots.set(person.id, spot);
  }
  return spots;
}
function personMarker(person, room, location, spot, text, editing) {
  const radius = 14, user = person.kind === 'user';
  const x = spot.x, y = spot.y, color = safeColor(person.color);
  const title = user && person.name === '{user}' ? `You · ${room.name}` : `${person.name || (person.kind === 'unknown' ? 'Unknown' : 'Person')} · ${room.name}${user ? ' · You' : ''}`;
  const a = editing ? `role="button" tabindex="0" aria-label="${esc('Edit ' + title + '. Drag, or use the arrow keys, to move.')}" data-action="layout:person-edit" data-draggable="true" ${attrs(location, room.id, person.id)}` : `role="img" aria-label="${esc(title)}"`;
  return `<g class="bd-person ${editing ? 'is-editable' : ''} ${user ? 'is-user' : ''}" transform="translate(${num(x)} ${num(y)})" data-person-id="${esc(person.id)}" ${a}><title>${esc(title)}</title><ellipse cx="2" cy="5" rx="${user ? 20 : 16}" ry="${user ? 18 : 14}" fill="#000000" fill-opacity=".38"/><circle class="bd-person-focus" r="${user ? 23 : 20}" fill="#FFFFFF" fill-opacity="0" stroke="#DBEFF5" stroke-width="1.5" stroke-dasharray="3 3" stroke-opacity="0"/>${user ? '<circle class="bd-you-ring" r="19.5" fill="#0C1C29" stroke="#F0C98E" stroke-width="2.4"/>' : ''}<circle r="${radius + 1.5}" fill="#0C1C29"/><circle r="${radius}" fill="${color}" stroke="#E6EFF3" stroke-opacity=".28" stroke-width="1.1"/><text y="${text.length > 1 ? 4.5 : 5}" text-anchor="middle" fill="${markerInk(color)}" font-size="${text.length > 2 ? 10.5 : text.length > 1 ? 12 : 14}" font-weight="700" pointer-events="none">${esc(text)}</text></g>`;
}
// "Move me here" sits on the selected room when it isn't yours, clear of its label
// and of the people in it. A room with no clear space shows it only in the details.
function moveHereControl(room, location, label, people, spots, offsetX, offsetY) {
  const r = box(room, offsetX, offsetY), width = Math.min(112, r.width - 12), height = 26;
  if (width < 60 || r.height < height + 16) return '';
  const blockers = [label, ...people.filter(person => person.roomId === room.id).map(person => { const spot = spots.get(person.id); return { x: spot.x - 21, y: spot.y - 21, width: 42, height: 42 }; })];
  const top = r.y + 8, bottom = r.y + r.height - height - 8, middle = r.y + (r.height - height) / 2;
  const rows = label.y < r.y + r.height / 2 - 14 ? [bottom, top, middle] : [top, bottom, middle];
  const spot = rows.flatMap(y => [r.x + (r.width - width) / 2, r.x + 6, r.x + r.width - width - 6].map(x => ({ x, y, width, height })))
    .find(candidate => blockers.every(blocker => !overlaps(candidate, blocker)));
  if (!spot) return '';
  const { x, y } = spot;
  return `<g class="bd-move-here" role="button" tabindex="0" aria-label="${esc(`Move me to ${room.name}`)}" data-action="layout:room-current" ${attrs(location, room.id)}><title>Move me to ${esc(room.name)}</title><rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${height}" rx="13" fill="#F0C98E" stroke="#102331" stroke-width="1.5"/><text x="${num(x + width / 2)}" y="${num(y + 17.5)}" text-anchor="middle" fill="#2A1C10" font-size="12.5" font-weight="700">${esc(fittedText('Move me here', width - 14, 12.5))}</text></g>`;
}

function coordinateLabels(width, height, offsetX, offsetY) {
  const step = Math.max(2, Math.ceil(Math.max(width, height) / 8 / 2) * 2), labels = [];
  for (let x = 0; x <= width; x += step) labels.push(`<text x="${num(offsetX + x * UNIT)}" y="${num(offsetY - 13)}" text-anchor="middle">${x}</text>`);
  for (let y = 0; y <= height; y += step) labels.push(`<text x="${num(offsetX - 13)}" y="${num(offsetY + y * UNIT + 4)}" text-anchor="end">${y}</text>`);
  return `<g class="bd-coordinates" fill="#7893A4" font-size="12" aria-hidden="true" pointer-events="none">${labels.join('')}</g>`;
}

// 100% fits the plan to the panel's width. Big buildings may zoom in further so
// people and labels can still be read at their normal size or larger.
export const ZOOM_OUT_FLOOR = .65, FIT_ZOOM_FLOOR = .2;
export function zoomLimit(location) {
  const width = Math.max(560, bounded(location?.width, 1, 100, 28) * UNIT + PAD * 2);
  return Math.max(1.5, Math.round(1.5 * width / 760 * 20) / 20);
}
// here: false draws a plan with no current room (a building seen from outside).
// level: the floor to draw; the current room's floor when it is left out.
// everyone: who the list beside the plan names, so both give them the same letters.
export function renderBuildingDiagram(location, scene, { selectedRoomId = '', editing = false, zoom = 1, idPrefix = 'building-plan', moveHere: offerMove = true, here = true, level = null, everyone = null } = {}) {
  if (!location || scene?.mode !== 'inside' || scene.locationId !== location.id) return '';
  const everyRoom = (Array.isArray(location.rooms) ? location.rooms : []).filter(validRoom), userRoom = everyRoom.find(room => room.id === scene.roomId);
  if (!here) scene = { ...scene, roomId: '', occupants: [] };
  else if (!userRoom) return '';
  const levels = levelsOf({ rooms: everyRoom }), floor = levels.includes(level) ? level : here ? levelOf(userRoom) : levels.includes(1) ? 1 : levels[0];
  const rooms = everyRoom.filter(room => levelOf(room) === floor), roomsById = new Map(rooms.map(room => [room.id, room]));
  // The floor's name is worth saying only when there is more than one.
  const floorText = levels.length > 1 ? `, ${levelName(floor)}` : '';
  const buildingWidth = bounded(location.width, 1, 100, 28), buildingHeight = bounded(location.height, 1, 100, 18);
  const width = Math.max(560, buildingWidth * UNIT + PAD * 2), height = Math.max(360, buildingHeight * UNIT + PAD * 2);
  const offsetX = (width - buildingWidth * UNIT) / 2, offsetY = (height - buildingHeight * UNIT) / 2;
  // A floor much smaller than the building (a cellar) is centered in the frame.
  const middle = (at, size, full, offset, frame) => {
    const from = Math.min(...rooms.map(room => room[at])), to = Math.max(...rooms.map(room => room[at] + room[size]));
    return editing || to - from > full * .75 ? 0 : num(offset + (from + to) / 2 * UNIT - frame / 2);
  };
  const viewX = middle('x', 'width', buildingWidth, offsetX, width), viewY = middle('y', 'height', buildingHeight, offsetY, height);
  const scale = bounded(zoom, FIT_ZOOM_FLOOR, zoomLimit(location), 1), prefix = (String(idPrefix).replace(/[^A-Za-z0-9_-]/g, '') || 'building-plan') + '-' + (++instance);
  // Rugs lie under everything; the rest is drawn back to front so nearer pieces overlap.
  const furniture = (Array.isArray(location.furniture) ? location.furniture : []).filter(item => roomsById.has(item.roomId));
  const standing = item => WALKABLE_FURNITURE.has(item.type) ? -1000 + item.y / 100 : roomsById.get(item.roomId).y + item.y + item.height;
  const people = (Array.isArray(scene.occupants) ? scene.occupants : []).filter(item => roomsById.has(item.roomId));
  const openings = (Array.isArray(location.openings) ? location.openings : []).filter(item => roomsById.has(item.roomId)).map(opening => ({ opening, room: roomsById.get(opening.roomId), geometry: openingGeometry(opening, roomsById.get(opening.roomId), offsetX, offsetY) }));
  const currentRoom = roomsById.get(scene.roomId);
  const counts = new Map(rooms.map(room => [room.id, people.filter(person => person.roomId === room.id).length]));
  const runs = wallRuns(rooms, offsetX, offsetY);
  const outer = ({ geometry: g }) => runs.some(run => run.outer && run.horizontal === g.horizontal && Math.abs(run.fixed - g.fixed) < .05 && run.start < g.end && run.end > g.start);
  // Rooms with the same flooring share one pattern.
  const flooring = [], patternOf = rooms.map(room => {
    const look = floorPattern('#', floorFor(room, location.name), fabricFor(`${location.name}/${room.name}/floor`), room.height > room.width * 1.5), at = flooring.indexOf(look);
    return at < 0 ? flooring.push(look) - 1 : at;
  });
  const patterns = flooring.map((look, index) => look.replace('id="#"', `id="${prefix}-floor-${index}"`)).join('');
  const floors = rooms.map((room, index) => roomFloor(room, offsetX, offsetY, prefix, patternOf[index])).join('');
  const ground = rooms.map(room => { const r = box(room, offsetX, offsetY); return `<rect x="${num(r.x - 6)}" y="${num(r.y - 6)}" width="${num(r.width + 12)}" height="${num(r.height + 12 + FACE)}"/>`; }).join('');
  const roomLayer = rooms.map(room => roomControl(room, location, scene, selectedRoomId, offsetX, offsetY, prefix, editing, counts.get(room.id))).join('');
  const furnitureLayer = [...furniture].sort((a, b) => standing(a) - standing(b)).map(item => furnitureItem(item, roomsById.get(item.roomId), location, offsetX, offsetY, editing, item.roomId === scene.roomId) + (editing ? furnitureHandles(item, roomsById.get(item.roomId), location, offsetX, offsetY) : '')).join('');
  const fires = furniture.filter(item => item.type === 'fireplace').map(item => { const r = box(roomsById.get(item.roomId), offsetX, offsetY); return `<svg x="${num(r.x)}" y="${num(r.y)}" width="${num(r.width)}" height="${num(r.height)}"><circle cx="${num((item.x + item.width / 2) * UNIT)}" cy="${num((item.y + item.height / 2) * UNIT)}" r="${UNIT * 3.4}" fill="url(#${prefix}-fire)"/></svg>`; }).join('');
  const mood = editing || !currentRoom ? '' : rooms.filter(room => !room.unexplored).map(room => roomMood(room, scene, selectedRoomId, offsetX, offsetY, prefix)).join('');
  const openingLayer = openings.map(record => openingItem(record, location, editing, record.room.id === scene.roomId, outer(record))).join('');
  const mist = rooms.filter(room => room.unexplored).map(room => unexploredRoom(room, offsetX, offsetY, prefix)).join('');
  const spots = spreadMarkers(people, roomsById, offsetX, offsetY), texts = markerLabels(everyone?.length ? everyone : scene.occupants.filter(person => location.rooms.some(room => room.id === person.roomId)));
  const labelLayer = rooms.filter(room => !room.unexplored).map(room => roomLabel(room, furniture, people, openings, offsetX, offsetY, room.id === scene.roomId, spots)).join('');
  const peopleLayer = [...people.filter(person => person.kind !== 'user'), ...people.filter(person => person.kind === 'user')].map(person => personMarker(person, roomsById.get(person.roomId), location, spots.get(person.id), texts.get(person.id), editing)).join('');
  const target = roomsById.get(selectedRoomId);
  const moveHere = offerMove && target && target.id !== scene.roomId ? moveHereControl(target, location, labelPosition(target, furniture, people, openings, offsetX, offsetY, false, spots), people, spots, offsetX, offsetY) : '';
  const day = [['north', 0, 0, 0, 1], ['south', 0, 1, 0, 0], ['west', 0, 0, 1, 0], ['east', 1, 0, 0, 0]].map(([wall, x1, y1, x2, y2]) => `<linearGradient id="${prefix}-day-${wall}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="#DDF3FA" stop-opacity=".34"/><stop offset="1" stop-color="#DDF3FA" stop-opacity="0"/></linearGradient>`).join('');
  const defs = `<defs>${patterns}${day}<radialGradient id="${prefix}-lamp" cx=".5" cy=".55" r=".75"><stop offset="0" stop-color="#FFD79A" stop-opacity=".2"/><stop offset="1" stop-color="#FF9F45" stop-opacity=".05"/></radialGradient><radialGradient id="${prefix}-mist"><stop offset="0" stop-color="#8FA8B6" stop-opacity=".3"/><stop offset=".55" stop-color="#6F8997" stop-opacity=".14"/><stop offset="1" stop-color="#6F8997" stop-opacity="0"/></radialGradient><radialGradient id="${prefix}-fire"><stop offset="0" stop-color="#FFB45C" stop-opacity=".5"/><stop offset="1" stop-color="#FF8A2E" stop-opacity="0"/></radialGradient><linearGradient id="${prefix}-plaster" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B7A288"/><stop offset="1" stop-color="#94806A"/></linearGradient><linearGradient id="${prefix}-pane" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E4F6FB"/><stop offset=".5" stop-color="#9CD3E4"/><stop offset="1" stop-color="#6FB3CB"/></linearGradient><pattern id="${prefix}-brick" width="18" height="10" patternUnits="userSpaceOnUse"><rect width="18" height="10" fill="#5B473B"/><path d="M0 .5H18M0 5.5H18M4 0V5M13 5V10" stroke="#392B23" stroke-width="1"/></pattern><pattern id="${prefix}-room-grid" width="${UNIT}" height="${UNIT}" patternUnits="userSpaceOnUse" x="${num(offsetX)}" y="${num(offsetY)}"><path d="M${UNIT} 0H0V${UNIT}" fill="none" stroke="#FFFFFF" stroke-opacity=".16" stroke-width=".7"/></pattern><pattern id="${prefix}-ground" width="54" height="54" patternUnits="userSpaceOnUse"><circle cx="12" cy="10" r="1.1" fill="#6E9A8A" fill-opacity=".16"/><circle cx="38" cy="24" r=".8" fill="#9DB7C5" fill-opacity=".13"/><circle cx="20" cy="42" r=".9" fill="#6E9A8A" fill-opacity=".13"/></pattern><filter id="${prefix}-soft" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="5"/></filter><filter id="${prefix}-cast" x="-10%" y="-10%" width="120%" height="125%"><feGaussianBlur stdDeviation="11"/></filter><clipPath id="${prefix}-indoors">${rooms.map(room => { const r = box(room, offsetX, offsetY); return `<rect x="${num(r.x)}" y="${num(r.y)}" width="${num(r.width)}" height="${num(r.height)}"/>`; }).join('')}</clipPath></defs>`;
  const picture = markup => markup ? `<g aria-hidden="true" pointer-events="none">${markup}</g>` : '';
  return `<div class="bd-building-diagram ${editing ? 'is-editing' : ''}"><div class="bd-scroll-region" role="region" tabindex="0" aria-label="Scrollable floor plan of ${esc(location.name)}${esc(floorText)}"><div class="bd-canvas-size" style="width:${num(scale * 100)}%"><svg class="bd-floorplan" width="${width}" height="${height}" data-unit="${UNIT}" data-offset-x="${num(offsetX)}" data-offset-y="${num(offsetY)}" viewBox="${viewX} ${viewY} ${width} ${height}" role="group" aria-labelledby="${prefix}-title" aria-describedby="${prefix}-description" xmlns="http://www.w3.org/2000/svg"><title id="${prefix}-title">${esc(location.name)}${esc(floorText)} floor plan</title><desc id="${prefix}-description">${currentRoom ? `${esc(currentRoom.name)} is your current room, lit and outlined in gold. Other rooms are in shadow.` : userRoom && here ? `You are on another floor, in ${esc(userRoom.name)}.` : 'No room is current: the story is not in this building now.'}${mist ? ' Rooms under mist with a question mark are not explored yet.' : ''} Open door leaves show entrances; pale blue panes show windows.${people.length ? ' Colored circles identify people; your own marker has a gold ring. Room labels show how many people are inside.' : ''} Select a room to view its details.${editing ? ' Editing is active. Select furniture, a door, window or person to edit it. Drag people and furniture, or use the arrow keys on them, to move them; doors and windows slide along their wall.' : ''}</desc>${defs}${picture(`<rect x="${viewX}" y="${viewY}" width="${width}" height="${height}" fill="${COLORS.background}"/><rect x="${viewX}" y="${viewY}" width="${width}" height="${height}" fill="url(#${prefix}-ground)"/><g fill="#000" fill-opacity=".6" transform="translate(9 13)" filter="url(#${prefix}-cast)">${ground}</g>${wallFaces(runs, openings, prefix, false)}${floors}<g clip-path="url(#${prefix}-indoors)">${openings.filter(item => !isDoor(item) && outer(item)).map(item => windowLight(item, prefix)).join('')}${wallShade(runs, openings, prefix)}</g>${wallFaces(runs, openings, prefix, true)}`)}${roomLayer}${furnitureLayer}${picture(`${fires}${mood}${mist}${wallTops(runs, openings)}${currentRoom ? currentOutline(currentRoom, offsetX, offsetY) : ''}`)}${openingLayer}${labelLayer}${peopleLayer}${moveHere}${editing ? coordinateLabels(buildingWidth, buildingHeight, offsetX, offsetY) : ''}</svg></div></div><div class="bd-plan-key" aria-label="Floor plan key">${currentRoom ? '<span><i class="bd-key-current" aria-hidden="true"></i>Your current room</span>' : ''}<span><i class="bd-key-other" aria-hidden="true"></i>${mist ? 'Explored rooms' : 'Other rooms'}</span>${mist ? '<span><i class="bd-key-unexplored" aria-hidden="true">?</i>Not explored yet</span>' : ''}<span><i class="bd-key-door" aria-hidden="true"></i>Door</span><span><i class="bd-key-window" aria-hidden="true"></i>Window</span></div><p class="bd-plan-help">${editing ? 'Select anything to edit it. Drag people, furniture, doors and windows to move them; use the corner handles to resize or turn furniture. Grid units are schematic.' : people.length ? 'Select a room to see its details. Your marker has a gold ring.' : 'Select a room to see its details.'}</p></div>`;
}
