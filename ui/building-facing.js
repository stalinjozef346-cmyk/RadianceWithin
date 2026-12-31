// Which way everybody on the plan faces, for the small arrow in front of their marker: what their
// Position says ("facing the hearth", "speaking to Rem", "back to the door"), else the seat they are
// on, the thing they stand at, or the people they are with. An angle in degrees: 0 is to the right,
// 90 toward the viewer. null when nothing tells, as for somebody asleep. Pure.
import { openingsAround } from './building-furnish.js';
import { pieceNamed, pieceOf } from './building-pieces.js';
import { backed, hasBack } from './building-seats.js';

const fold = text => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’`´]/g, "'").replace(/\s+/g, ' ').trim();
const FRONT = { 0: 90, 90: 180, 180: 270, 270: 0 }, WALL = { north: 270, south: 90, west: 180, east: 0 };
const LYING = /\b(?:asleep|sleeping|sleeps|lying|lies|laid|unconscious|passed out|knocked out|sprawled|dead|corpse|curled up|napping|dozing)\b/u;
// Words that lead to what somebody looks at. "Facing away from" and "back to" turn them around.
const AWAY = /\b(?:(?:facing|turn(?:ed|ing)|looking|walking|stepping) away from|(?:her|his|their|your|the)? ?backs? (?:turned )?(?:to|toward|towards|against)|leaning (?:back )?(?:against|on)|leans (?:back )?(?:against|on)|propped against)\s+/u;
const TOWARD = /\b(?:facing|faces|look(?:ing|s) (?:at|into|over at|toward|towards|out of|out through|out|down at|up at|across at)|watch(?:ing|es)|star(?:ing|es) (?:at|into|out of)|gaz(?:ing|es) (?:at|into|out of)|glar(?:ing|es) at|glanc(?:ing|es) at|eyes on|turn(?:ed|s|ing)? (?:to|toward|towards)|speak(?:ing|s) (?:to|with)|talk(?:ing|s) (?:to|with)|chatting with|addressing|listening to|point(?:ing|s) (?:at|to|toward|towards)|aim(?:ing|s) at|bow(?:ing|s) to|reach(?:ing|es) (?:for|toward|towards)|lean(?:ing|s|ed)? (?:toward|towards|over|forward to)|walk(?:ing|s) (?:to|toward|towards)|approaching|head(?:ing|s|ed) (?:to|toward|towards|for)|pour(?:ing|s) (?:tea |wine )?for|serving|tending(?: to)?|bending over|bent over|opposite|across from|in front of|before|toward|towards)\s+/u;
const AT = /\b(?:at|by|before|in front of|beside|near|next to|over)\s+(?:the |a |an |his |her |their |your )?/u;
// Things somebody stands at to use or look at, not merely beside.
const WORKED = new Set(['stove', 'sink', 'counter', 'desk', 'workbench', 'bookshelf', 'cabinet', 'wardrobe', 'dresser', 'fireplace', 'forge', 'anvil', 'altar', 'piano', 'easel', 'mirror', 'vanity', 'blackboard', 'whiteboard', 'noticeboard', 'displaycase', 'weaponrack', 'cauldron', 'table', 'chest', 'fridge', 'computer', 'globe', 'winerack', 'statue', 'painting', 'loom', 'lectern', 'washer', 'bath', 'bed', 'fourposter', 'crib', 'brazier']);
const angle = (from, to) => { const dx = to.x - from.x, dy = to.y - from.y; return Math.hypot(dx, dy) < .15 ? null : (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360; };
const middle = piece => ({ x: piece.x + piece.width / 2, y: piece.y + piece.height / 2 });
const apart = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
// Somebody on a sofa turns their head, not the sofa: no further than this from where it faces.
const HEAD = 70;
const turned = (seat, to) => { if (to === null || seat === null) return to ?? seat; const off = ((to - seat) % 360 + 540) % 360 - 180; return (seat + Math.max(-HEAD, Math.min(HEAD, off)) + 360) % 360; };

// pieces: [{ type, name, x, y, width, height, rotation }]. openings: [{ type, x, y, out }] with out the
// way through them. people: [{ id, name, kind, x, y }], all in one space. Returns a Map of id to angle.
export function facings({ people, positions, pieces = [], openings = [], center = null, house = null, user = '' }) {
  const faces = new Map();
  // Of something long, like a hedge or a counter, they face the part before them.
  const aim = (piece, from) => Math.max(piece.width, piece.height) > 6 && !(from.x > piece.x && from.x < piece.x + piece.width && from.y > piece.y && from.y < piece.y + piece.height) ? { x: Math.min(piece.x + piece.width, Math.max(piece.x, from.x)), y: Math.min(piece.y + piece.height, Math.max(piece.y, from.y)) } : middle(piece);
  const nearest = (list, from) => [...list].sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0];
  // The person, thing, door or window that stands first in these words.
  const target = (text, self) => {
    const said = text.replace(/^(?:the|a|an|his|her|their|your)\s+/u, '').slice(0, 60), found = [];
    for (const person of people) if (person !== self) {
      const names = person.kind === 'user' ? ['you', '{user}', 'the player', user] : [person.name];
      for (const name of names.map(fold).filter(Boolean)) for (const one of new Set([name, name.split(' ')[0]])) if (one.length > 2 || one === name) { const at = new RegExp(`(?<![\\p{L}\\p{N}{])${one.replace(/[^\p{L}\p{N}' {}-]/gu, '').replace(/[{}]/g, '\\$&')}(?![\\p{L}\\p{N}}])`, 'u').exec(said)?.index; if (at !== undefined) found.push({ at, spot: person }); }
    }
    const opening = /\b(windows?|balcony|doorway|doors?|exit|entrance)\b/u.exec(said);
    if (opening) { const type = /window|balcony/.test(opening[1]) ? 'window' : 'door', one = nearest(openings.filter(item => item.type === type), self); if (one) found.push({ at: opening.index, spot: one }); }
    for (const match of said.matchAll(/[\p{L}'-]+/gu)) { const type = pieceNamed(match[0]), own = type === 'prop' ? null : nearest(pieces.filter(piece => piece.type === type).map(piece => ({ ...aim(piece, self), piece })), self); if (own) { found.push({ at: match.index, spot: own }); break; } }
    const words = said.split(/[^\p{L}\p{N}']+/u).slice(0, 6), called = pieces.filter(piece => { const last = fold(piece.name).split(' ').at(-1); return last.length > 3 && words.includes(last); });
    if (called.length) { const one = nearest(called.map(piece => aim(piece, self)), self); found.push({ at: said.indexOf(fold(called[0].name).split(' ').at(-1)), spot: one }); }
    const first = found.sort((a, b) => a.at - b.at)[0];
    return first ? first.spot : house && /\b(?:house|mansion|manor|building|castle|palace|inn|tavern|cabin|cottage|church|temple|shop|school|academy|estate|home|villa|tower)\b/u.test(said) ? house : /\b(?:fire|flames|hearth)\b/u.test(said) ? nearest(pieces.filter(piece => ['fireplace', 'brazier', 'forge', 'stove'].includes(piece.type)).map(middle), self) ?? null : /\b(?:room|others?|everyone|everybody|group|guests|crowd|company|party)\b/u.test(said) ? group(self) ?? center : null;
  };
  const group = self => { const others = people.filter(person => person !== self && Math.hypot(person.x - self.x, person.y - self.y) < 14).sort((a, b) => Math.hypot(a.x - self.x, a.y - self.y) - Math.hypot(b.x - self.x, b.y - self.y)).slice(0, 4); return others.length ? { x: others.reduce((sum, one) => sum + one.x, 0) / others.length, y: others.reduce((sum, one) => sum + one.y, 0) / others.length } : null; };
  for (const self of people) {
    const text = fold(positions.get(self.id));
    if (LYING.test(text)) { faces.set(self.id, null); continue; }
    const on = pieces.find(piece => (hasBack(piece.type) || ['chaise', 'stool', 'cushion'].includes(piece.type)) && self.x > piece.x - .05 && self.x < piece.x + piece.width + .05 && self.y > piece.y - .05 && self.y < piece.y + piece.height + .05);
    // A stool has no front of its own: whoever is on one looks at the table or bar beside it.
    const firm = on && backed(on, pieces), board = on && !firm ? nearest(pieces.filter(piece => ['table', 'desk', 'counter', 'workbench', 'piano', 'vanity', 'altar'].includes(piece.type)).map(middle), self) : null;
    const seat = !on ? null : firm ? FRONT[((Math.round((on.rotation || 0) / 90) * 90) % 360 + 360) % 360] : board && Math.hypot(board.x - self.x, board.y - self.y) < 4 ? angle(self, board) : on.type === 'bench' || on.type === 'chaise' ? FRONT[((Math.round((on.rotation || 0) / 90) * 90) % 360 + 360) % 360] : null;
    const away = AWAY.exec(text), toward = TOWARD.exec(text);
    let face = null;
    if (toward && !(away && away.index <= toward.index)) { const to = target(text.slice(toward.index + toward[0].length), self); if (to) face = angle(self, to); }
    if (face === null && away) {
      const words = text.slice(away.index + away[0].length), wall = /^(?:the |a )?(?:\p{L}+ )?wall\b/u.test(words), to = wall ? null : target(words, self);
      if (to) { const at = angle(self, to); face = at === null ? null : (at + 180) % 360; } else if (wall && center) face = angle(self, center);
    }
    if (face === null && seat === null && !away) {
      const at = AT.exec(text), words = at && text.slice(at.index + at[0].length), to = words ? target(words, self) : null;
      // In a doorway they look into the room; at a window out of it; at a stove or a shelf at that.
      if (/\b(?:doorway|threshold|door ?frame)\b/u.test(text) || to?.type === 'door' && !/\b(?:knock|open|leav|lock|listen|clos)\p{L}*\b/u.test(text)) { const door = to?.type === 'door' ? to : nearest(openings.filter(item => item.type === 'door'), self); if (door) face = (WALL[door.wall] + 180) % 360; }
      else if (to?.type === 'window') face = WALL[to.wall] ?? angle(self, to);
      else if (to && !to.id && (!to.piece || WORKED.has(to.piece.type)) && Math.hypot(to.x - self.x, to.y - self.y) < 5 && !/\b(?:speak|talk|chat|smil|listen|laugh|greet|answer)\p{L}*\b/u.test(text)) face = angle(self, to);
    }
    if (seat !== null) face = turned(seat, face);
    // Whoever says nothing of it looks at the people around them, and alone into the room.
    if (face === null) { const others = group(self); face = others ? angle(self, others) ?? angle(self, people.find(person => person !== self)) : center ? angle(self, center) ?? 90 : 90; }
    faces.set(self.id, face === null ? null : Math.round(face));
  }
  return faces;
}
export { apart as angleApart };

// The same for the people placePeople() put into the rooms of a plan.
export function facingInside(location, drawn, positions, user = '') {
  const faces = new Map();
  for (const id of new Set(drawn.map(person => person.roomId))) {
    const room = location.rooms.find(item => item.id === id);
    if (!room) continue;
    const openings = openingsAround(location, room).map(item => { const along = item.offset + item.width / 2; return { type: item.type, wall: item.wall, ...(item.wall === 'north' ? { x: along, y: 0 } : item.wall === 'south' ? { x: along, y: room.height } : item.wall === 'west' ? { x: 0, y: along } : { x: room.width, y: along }) }; });
    for (const [person, face] of facings({ people: drawn.filter(item => item.roomId === id), positions, pieces: location.furniture.filter(item => item.roomId === id && !pieceOf(item.type).flat && item.type !== 'rug'), openings, center: { x: room.width / 2, y: room.height / 2 }, user })) faces.set(person, face);
  }
  return faces;
}

// And for people out in the open, around the building.
export function facingOutside(grounds, people, positions, user = '') {
  const [house] = [...grounds.built ?? []].sort((a, b) => b.width * b.height - a.width * a.height);
  return facings({ people, positions, pieces: [...grounds.pieces.filter(item => !item.wide), ...(grounds.rings ?? []).flatMap(ring => ring.sides.map(side => ({ ...side, type: 'ring', name: ring.name })))], openings: [grounds.door, ...grounds.doors ?? []].filter(Boolean).map(door => ({ type: 'door', ...door })), house: house ? middle(house) : null, user });
}
