// Pins on the plan: the few things in the player's room that could be used in the scene at hand,
// as the story's replies name them (rooms-model.js, the "Useful" line). Each pin stands on the
// thing itself, on what it lies on when it is not drawn, or at the wall it is said to be at.
import { pieceNamed } from './building-pieces.js';
import { keyOf, readSpot } from './building-rooms.js';

const fold = text => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’`´]/g, "'");
const middle = item => ({ x: item.x + item.width / 2, y: item.y + item.height / 2 });
// Returns [{ name, place, x, y }], x and y in the plan's units from the room's own corner.
export function pinsOf(location, roomId, record) {
  const room = location?.rooms.find(item => item.id === roomId), useful = (record?.items ?? []).filter(item => item.use);
  if (!room || !useful.length) return [];
  const pieces = location.furniture.filter(item => item.roomId === roomId), pins = [];
  for (const item of useful) {
    const key = keyOf(item), drawn = pieces.filter(piece => (piece.key || keyOf(piece)) === key), spot = readSpot(item.place);
    let at = drawn.length ? middle(drawn.find(piece => (piece.place ?? '') === (item.place ?? '')) ?? drawn[0]) : null;
    if (!at && spot.of) {
      const said = fold(spot.of), type = pieceNamed(said), host = pieces.find(piece => piece.key === said) ?? pieces.find(piece => fold(piece.name).includes(said) || piece.key && said.includes(piece.key)) ?? (type === 'prop' ? null : pieces.find(piece => piece.type === type));
      if (host) at = middle(host);
    }
    if (!at && (spot.wall || spot.corner || spot.center)) {
      const said = `${spot.wall || ''} ${spot.corner || ''}`, side = (low, high, size) => said.includes(low) ? 1 : said.includes(high) ? size - 1 : size / 2;
      at = { x: side('left', 'right', room.width), y: side('far', 'near', room.height) };
    }
    if (at) pins.push({ name: item.name, place: item.place ?? '', ...at });
  }
  return pins;
}
