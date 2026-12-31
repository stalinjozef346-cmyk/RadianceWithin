// Seats with a back, drawn the way they stand. Their backrest rises above the seat, so it shows from
// every side: behind the cushions when the seat faces the viewer, its plain rear when it faces away,
// and as a high edge along one side when it is turned. That tells at a glance who faces whom.
// Everything returns SVG text; nothing here reads or changes a layout.
import { dark, light } from './building-art.js';

const WOOD = '#8A5A3B', WOOD_DARK = '#5B3A24', WOOD_LIGHT = '#A9774F', INK = '#1C130C', GOLD = '#C9A24E', GOLD_DARK = '#7E5F2A';
const num = value => Number.isFinite(Number(value)) ? String(Number(Number(value).toFixed(2))).replace(/^(-?)0\./, '$1.') : '0';
const within = (value, low, high) => Math.min(high, Math.max(low, value));
const R = (x, y, w, h, fill, rx = 0, extra = '') => `<rect x="${num(x)}" y="${num(y)}" width="${num(Math.max(.5, w))}" height="${num(Math.max(.5, h))}"${rx ? ` rx="${num(rx)}"` : ''} fill="${fill}"${extra ? ` ${extra}` : ''}/>`;
const edge = (width = .8) => `stroke="${INK}BF" stroke-width="${num(width)}"`;
const L = (path, stroke, width) => `<path d="${path}" fill="none" stroke="${stroke}" stroke-width="${num(width)}"/>`;

// high: how far the back rises above the seat; thick: how deep it is; arm: the share of the width an
// armrest takes; down: what shows of the piece below the seat (LIFT in building-art.js).
const KINDS = {
  sofa: { high: 10, thick: [.24, 5, 8.5], arm: [.1, 4, 8], down: 5 },
  armchair: { high: 10, thick: [.24, 4.5, 8], arm: [.18, 3.5, 7.5], down: 5 },
  chair: { high: 9, thick: [.18, 2.6, 4], down: 3, wood: true },
  bench: { high: 7, thick: [.2, 2.6, 4], down: 3, wood: true },
  throne: { high: 19, thick: [.2, 5, 9], arm: [.15, 4, 9], down: 5, gold: true },
};
export const hasBack = type => type in KINDS;
// A window seat, a stone or garden bench and a bench drawn up to a table have none.
const PLAIN = /\b(?:window[ -]?seats?|stone|marble|rock|log|low|backless|work|weights?|trestle|shower|sauna|dining|long)\b/iu;
export const backed = (item, pieces = []) => hasBack(item.type) && (item.type !== 'bench' || !PLAIN.test(item.name ?? '') && !pieces.some(piece => piece.roomId === item.roomId && ['table', 'desk', 'counter', 'workbench'].includes(piece.type) && piece.x < item.x + item.width + .7 && piece.x + piece.width > item.x - .7 && piece.y < item.y + item.height + .7 && piece.y + piece.height > item.y - .7));

// The seat in a box of w x h pixels. rotation: 0 faces the near wall, 90 the left, 180 the far, 270 the right one.
export function seatPicture(type, w, h, rotation, tone) {
  const kind = KINDS[type], turn = ((Math.round((rotation || 0) / 90) * 90) % 360 + 360) % 360, sideways = turn % 180 !== 0;
  const long = sideways ? h : w, deep = sideways ? w : h, t = within(deep * kind.thick[0], kind.thick[1], kind.thick[2]), z = Math.min(kind.high, deep * .62), arm = kind.arm ? within(long * kind.arm[0], kind.arm[1], kind.arm[2]) : 0, rise = arm ? 4 : 0;
  const cloth = kind.wood ? { body: WOOD_DARK, seat: type === 'chair' ? tone : WOOD_LIGHT, top: WOOD_LIGHT, front: WOOD, rear: dark(WOOD, .22), arm: WOOD }
    : kind.gold ? { body: GOLD_DARK, seat: tone, top: light(GOLD, .3), front: dark(tone, .12), rear: dark(GOLD, .28), arm: GOLD }
      : { body: dark(tone, .36), seat: light(tone, .1), top: light(tone, .3), front: dark(tone, .1), rear: dark(tone, .3), arm: dark(tone, .06) };
  const seats = type === 'sofa' ? within(Math.round((long - 2 * arm) / 26), 2, 3) : 1, share = (long - 2 * arm - 1.6) / seats, seam = `stroke="${dark(cloth.seat, .45)}" stroke-width=".6"`, soft = kind.wood ? 1.5 : 3.5;
  const each = draw => Array.from({ length: seats }, (_, n) => draw(arm + .8 + n * share + .6, share - 1.2)).join('');
  const body = R(0, 0, w, h, cloth.body, kind.wood ? 2 : 5, edge());
  const slats = (x, y, width, height, color) => { const count = Math.max(2, Math.round(width / 6)); return L(Array.from({ length: count - 1 }, (_, n) => `M${num(x + width * (n + 1) / count)} ${num(y)}v${num(height)}`).join(''), color, .8); };
  if (!sideways) {
    // An armrest seen from the front: its top, and the end of it below.
    const arms = (from, to) => arm ? [0, w - arm].map(x => R(x, from - rise, arm, to - from, cloth.arm, 2.5, edge(.6)) + R(x + .4, to - rise - .4, arm - .8, rise, dark(cloth.arm, .35), 1)).join('') : '';
    if (turn === 0) return body + R(.6, t - z, w - 1.2, z + 1, cloth.front, 1.5, edge(.5)) + (kind.wood ? slats(.6, t - z + 1, w - 1.2, z - 1, WOOD_DARK) : each((x, width) => R(x, t - z + .8, width, z + 1, light(cloth.front, .1), 2.5, seam)))
      + R(0, -z, w, t, cloth.top, Math.min(3, t / 2), edge(.7)) + each((x, width) => R(x, t + .4, width, h - t - 2.6, cloth.seat, soft, seam)) + R(arm, t, w - 2 * arm, 2.4, '#000', 0, 'fill-opacity=".24"') + arms(t, h);
    return body + each((x, width) => R(x, 1.6, width, h - t - 1.4, cloth.seat, soft, seam)) + arms(1, h - t)
      + R(0, h - z, w, z + kind.down, cloth.rear, 2, edge(.7)) + (kind.wood ? slats(1, h - z + 2, w - 2, z + kind.down - 4, WOOD_DARK) : L(`M4 ${num(h + kind.down - 2.4)}H${num(w - 4)}`, dark(cloth.rear, .3), 1)) + R(0, h - t - z, w, t, cloth.top, Math.min(3, t / 2), edge(.7));
  }
  // Turned to the right: the back along the left side; to the left, the same in a mirror.
  const rest = y => arm ? R(t - 1, y - rise, w - t + 1, arm, cloth.arm, 2.5, edge(.6)) + R(t - .6, y + arm - rise - .4, w - t + .2, rise, dark(cloth.arm, .35), 1) : '';
  const art = body + rest(0) + each((y, height) => R(t + .4, y, w - t - 2.6, height, cloth.seat, soft, seam)) + R(t, arm, 3, h - 2 * arm, '#000', 0, 'fill-opacity=".28"') + rest(h - arm)
    + R(0, h - z, t, z + (kind.wood ? 1 : 0), cloth.rear, 1, edge(.6)) + R(0, -z, t, h, cloth.top, Math.min(3, t / 2), edge(.7)) + L(`M${num(t - 1.3)} ${num(2 - z)}V${num(h - z - 2)}`, dark(cloth.top, .3), .9);
  return turn === 270 ? art : `<g transform="translate(${num(w)}) scale(-1 1)">${art}</g>`;
}
