// Original artwork for the floor plan: floor materials and furniture seen from
// above. Everything returns SVG text; nothing here reads or changes a layout.
import { hashOf } from './building-furnish.js';

import { PIECE_LIFT, PIECE_ROUND, PIECE_SIDES, pieceArt } from './building-art-more.js';
import { pieceOf } from './building-pieces.js';
import { hasBack, seatPicture } from './building-seats.js';
const num = value => Number.isFinite(Number(value)) ? Number(Number(value).toFixed(2)) : 0;

// ---- Furniture artwork -------------------------------------------------------
// Each piece is drawn from above in its own frame (w x h pixels, its back at the
// top), then turned into place. Colors are fixed per type; fabrics follow the room.
const WOOD = '#8A5A3B', WOOD_DARK = '#5B3A24', WOOD_LIGHT = '#A9774F', INK = '#1C130C';
const BOOKS = ['#8C3B3B', '#35507F', '#2F6A4F', '#8A7432', '#64407A', '#94603A', '#3B6C7C', '#7A3355'];
export function mix(color, other, amount) {
  const a = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)), b = [1, 3, 5].map(i => parseInt(other.slice(i, i + 2), 16));
  return '#' + a.map((value, i) => Math.round(value + (b[i] - value) * amount).toString(16).padStart(2, '0')).join('');
}
export const light = (color, amount = .28) => mix(color, '#ffffff', amount);
export const dark = (color, amount = .32) => mix(color, '#000000', amount);
const R = (x, y, w, h, fill, extra = '') => `<rect x="${num(x)}" y="${num(y)}" width="${num(Math.max(.5, w))}" height="${num(Math.max(.5, h))}" fill="${fill}" ${extra}/>`;
const line = (d, stroke, width = 1, extra = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;
const edge = (width = .9) => `stroke="${INK}" stroke-width="${width}" stroke-opacity=".75"`;

// Diamonds along a rug's length: one on a square rug, a row on a runner.
function medallions(w, h, border, tone) {
  const long = Math.max(w, h) - 2 * border, across = Math.min(w, h) - 2 * border, count = Math.max(1, Math.floor(long / (across * 2.2)));
  if (across < 10) return '';
  let art = '';
  for (let i = 0; i < count; i++) {
    const at = border + long * (i + .5) / count, x = w >= h ? at : w / 2, y = w >= h ? h / 2 : at, reach = Math.min(long / count * .42, across * .7), half = across * .34;
    const [dx, dy] = w >= h ? [reach, half] : [half, reach];
    art += `<path d="M${num(x)} ${num(y - dy)}L${num(x + dx)} ${num(y)}L${num(x)} ${num(y + dy)}L${num(x - dx)} ${num(y)}Z" fill="${dark(tone, .12)}" stroke="#E7D3A6" stroke-opacity=".45" stroke-width=".8"/>`;
  }
  return art;
}

export function furnitureArt(type, w, h, tone, seed) {
  const m = Math.min(w, h), cx = w / 2, cy = h / 2;
  switch (type) {
    case 'bed': {
      const head = Math.max(3, h * .09), pillows = w >= 58 ? 2 : 1, gap = 3.5, pw = (w - 6 - gap * (pillows + 1)) / pillows;
      let art = R(0, 0, w, h, WOOD_DARK, `rx="3" ${edge()}`) + R(0, 0, w, head, WOOD, `rx="2" ${edge(.6)}`) + R(3, head, w - 6, h - head - 3, '#E7E0D2', 'rx="3"');
      for (let i = 0; i < pillows; i++) art += R(3 + gap + i * (pw + gap), head + 2.5, pw, Math.max(5, h * .13), '#F8F4EC', `rx="3.5" stroke="#B6AD9C" stroke-width=".7"`);
      const top = head + Math.max(9, h * .3);
      art += R(3, top, w - 6, h - top - 3, tone, `rx="3" stroke="${dark(tone, .45)}" stroke-width=".7"`) + R(3, top, w - 6, Math.max(3, h * .07), light(tone, .35), 'rx="2"');
      return art + line(`M${num(7)} ${num(top + (h - top) * .55)}H${num(w - 7)}`, dark(tone, .25), .8, 'stroke-opacity=".6"');
    }
    case 'nightstand':
      return R(0, 0, w, h, WOOD, `rx="2" ${edge()}`) + line(`M2 ${num(h * .62)}H${num(w - 2)}`, WOOD_DARK, .8) + `<circle cx="${num(cx)}" cy="${num(h * .36)}" r="${num(m * .46)}" fill="#FFD98A" fill-opacity=".22"/><circle cx="${num(cx)}" cy="${num(h * .36)}" r="${num(m * .2)}" fill="#F6E2A8" stroke="#9C7B3F" stroke-width=".7"/>`;
    case 'wardrobe': case 'cabinet': {
      const body = type === 'wardrobe' ? WOOD_DARK : WOOD, front = Math.max(2.5, h * .2);
      return R(0, 0, w, h, body, `rx="1.5" ${edge()}`) + R(1.5, 1.5, w - 3, h - front - 2, light(body, .12), 'rx="1"') + R(0, h - front, w, front, dark(body, .25), 'rx="1"')
        + line(`M${num(cx)} ${num(h - front)}V${num(h)}`, INK, .8, 'stroke-opacity=".6"') + `<circle cx="${num(cx - 3)}" cy="${num(h - front / 2)}" r="1.1" fill="#D9B66A"/><circle cx="${num(cx + 3)}" cy="${num(h - front / 2)}" r="1.1" fill="#D9B66A"/>`;
    }
    case 'bookshelf': {
      let art = R(0, 0, w, h, WOOD_DARK, `rx="1.5" ${edge()}`), x = 2.5, i = hashOf(seed) % BOOKS.length;
      while (x < w - 3) {
        const bw = Math.min(w - 2.5 - x, 3 + ((i * 7) % 3)), depth = (h - 4) * (.72 + ((i * 5) % 4) * .07);
        art += R(x, 2, bw - .6, depth, BOOKS[i % BOOKS.length], 'rx=".5"');
        x += bw; i++;
      }
      return art + line(`M1 ${num(h - 1.2)}H${num(w - 1)}`, WOOD_LIGHT, 1.2);
    }
    case 'desk': {
      const front = Math.max(2, h * .12);
      return R(0, 0, w, h, WOOD, `rx="2" ${edge()}`) + R(0, h - front, w, front, WOOD_DARK, 'rx="1"') + line(`M3 ${num(h * .3)}H${num(w - 3)}`, light(WOOD, .1), .6, 'stroke-opacity=".7"')
        + `<rect x="${num(w * .22)}" y="${num(h * .2)}" width="${num(Math.min(16, w * .26))}" height="${num(Math.min(20, h * .5))}" fill="#EFE6D2" transform="rotate(-8 ${num(w * .3)} ${num(h * .45)})"/>`
        + R(w * .58, h * .22, Math.min(13, w * .2), Math.min(9, h * .32), '#6A3434', 'rx="1"') + `<circle cx="${num(w * .86)}" cy="${num(h * .35)}" r="${num(Math.min(5, m * .2))}" fill="#FFD98A" fill-opacity=".3"/><circle cx="${num(w * .86)}" cy="${num(h * .35)}" r="1.8" fill="#F6E2A8"/>`;
    }
    case 'chair':
      return R(1.5, 0, w - 3, h * .26, WOOD_DARK, `rx="2" ${edge(.7)}`) + R(1, h * .2, w - 2, h * .8 - 1, WOOD_LIGHT, `rx="3" ${edge(.7)}`) + R(4, h * .32, w - 8, h * .52, tone, 'rx="2.5"');
    case 'armchair': case 'sofa': {
      const arm = Math.max(3.5, Math.min(w * .17, 9)), back = Math.max(4, h * .26), body = dark(tone, .3);
      let art = R(0, 0, w, h, body, `rx="6" ${edge()}`) + R(0, back * .6, arm, h - back * .6, dark(tone, .42), 'rx="4"') + R(w - arm, back * .6, arm, h - back * .6, dark(tone, .42), 'rx="4"');
      const seats = type === 'sofa' ? Math.max(2, Math.min(3, Math.round((w - 2 * arm) / 26))) : 1, sw = (w - 2 * arm - 2) / seats;
      for (let i = 0; i < seats; i++) art += R(arm + 1 + i * sw + .8, back, sw - 1.6, h - back - 3, light(tone, .1), `rx="4" stroke="${dark(tone, .45)}" stroke-width=".6"`);
      return art;
    }
    case 'table': {
      if (Math.abs(w - h) < 6 && w < 70) {
        return `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(w / 2 - .5)}" ry="${num(h / 2 - .5)}" fill="${WOOD}" ${edge()}/><ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(Math.max(.5, w / 2 - 4))}" ry="${num(Math.max(.5, h / 2 - 4))}" fill="none" stroke="${light(WOOD, .15)}" stroke-width=".8"/><circle cx="${num(cx)}" cy="${num(cy)}" r="${num(Math.min(5, m * .14))}" fill="#E8D9B4" stroke="#8C7550" stroke-width=".6"/>`;
      }
      const long = w >= h, runner = long ? R(4, cy - h * .16, w - 8, h * .32, tone, 'fill-opacity=".85"') : R(cx - w * .16, 4, w * .32, h - 8, tone, 'fill-opacity=".85"');
      const candles = (long ? [w * .3, w * .7].map(x => [x, cy]) : [h * .3, h * .7].map(y => [cx, y])).map(([x, y]) => `<circle cx="${num(x)}" cy="${num(y)}" r="4.5" fill="#FFD98A" fill-opacity=".25"/><circle cx="${num(x)}" cy="${num(y)}" r="1.7" fill="#FBEBC0"/>`).join('');
      return R(0, 0, w, h, WOOD, `rx="3" ${edge()}`) + line(long ? `M3 ${num(h * .25)}H${num(w - 3)}M3 ${num(h * .75)}H${num(w - 3)}` : `M${num(w * .25)} 3V${num(h - 3)}M${num(w * .75)} 3V${num(h - 3)}`, dark(WOOD, .15), .6, 'stroke-opacity=".7"') + (m >= 26 ? runner + candles : '');
    }
    case 'counter': {
      let art = R(0, 0, w, h, '#4E3D30', `rx="1.5" ${edge()}`) + R(1, 1, w - 2, h * .78, '#8C877F', 'rx="1"') + R(1, 1, w - 2, 2.2, '#6F6A63');
      for (let i = 0; i < Math.floor(w / 6); i++) art += `<circle cx="${num(3 + ((i * 37) % Math.max(1, w - 6)))}" cy="${num(4 + ((i * 13) % Math.max(1, h * .6)))}" r=".7" fill="#B3AEA6" fill-opacity=".7"/>`;
      return art;
    }
    case 'stove': {
      const burners = w >= 34 ? [[.28, .4], [.72, .4], [.28, .75], [.72, .75]] : [[.5, .38], [.5, .75]], r = Math.max(2.5, Math.min(w, h) * .15);
      return R(0, 0, w, h, '#2E3134', `rx="2" ${edge()}`) + R(0, 0, w, h * .14, '#1C1E20', 'rx="1.5"') + burners.map(([x, y], i) => `<circle cx="${num(w * x)}" cy="${num(h * y)}" r="${num(r)}" fill="#17191B" stroke="#6E7378" stroke-width=".9"/>${i === 0 ? `<circle cx="${num(w * x)}" cy="${num(h * y)}" r="${num(r * .55)}" fill="#E8742F" fill-opacity=".85"/>` : ''}`).join('');
    }
    case 'sink':
      return R(0, 0, w, h, '#8C877F', `rx="1.5" ${edge()}`) + `<rect x="${num(w * .2)}" y="${num(h * .28)}" width="${num(w * .6)}" height="${num(h * .56)}" rx="${num(Math.min(w, h) * .2)}" fill="#A9BEC7" stroke="#5B6B73" stroke-width=".9"/>` + R(cx - 1.5, 1.5, 3, h * .3, '#C6CCD0', 'rx="1"');
    case 'bath':
      return `<rect x=".5" y=".5" width="${num(w - 1)}" height="${num(h - 1)}" rx="${num(m * .3)}" fill="#ECEAE5" stroke="#8C8880" stroke-width="1"/><rect x="${num(w * .1)}" y="${num(h * .12)}" width="${num(w * .8)}" height="${num(h * .78)}" rx="${num(m * .25)}" fill="#7FBCD1"/><rect x="${num(w * .16)}" y="${num(h * .2)}" width="${num(w * .3)}" height="${num(h * .1)}" rx="2" fill="#B9E1EE" fill-opacity=".7"/><circle cx="${num(cx)}" cy="${num(h * .06 + 1)}" r="1.8" fill="#BFC5C9"/>`;
    case 'fireplace': {
      const box = { x: w * .22, y: 0, w: w * .56, h: h * .62 };
      return R(0, 0, w, h * .8, '#6A625D', `rx="1.5" ${edge()}`) + R(box.x, box.y, box.w, box.h, '#1B1310')
        + `<ellipse cx="${num(cx)}" cy="${num(box.h * .55)}" rx="${num(box.w * .32)}" ry="${num(box.h * .34)}" fill="#E8742F"/><ellipse cx="${num(cx)}" cy="${num(box.h * .6)}" rx="${num(box.w * .16)}" ry="${num(box.h * .2)}" fill="#FFD27A"/>` + R(-1, h * .8, w + 2, h * .2, '#8B837D', `rx="1" ${edge(.6)}`);
    }
    case 'rug': {
      const border = Math.max(3, Math.min(9, m * .14)), field = light(tone, .08);
      const fringe = w >= h ? `M0 ${num(3)}V${num(h - 3)}M${num(w)} 3V${num(h - 3)}` : `M3 0H${num(w - 3)}M3 ${num(h)}H${num(w - 3)}`;
      return line(fringe, '#E6DCC4', 2, 'stroke-dasharray="1 1.6" stroke-opacity=".6"') + R(0, 0, w, h, dark(tone, .25), 'rx="2"') + R(border, border, w - 2 * border, h - 2 * border, field, 'rx="1"')
        + line(`M${num(border + 1.5)} ${num(border + 1.5)}H${num(w - border - 1.5)}V${num(h - border - 1.5)}H${num(border + 1.5)}Z`, '#E7D3A6', .7, 'stroke-opacity=".45"')
        + medallions(w, h, border, tone);
    }
    case 'bench':
      return R(0, 0, w, h * .32, WOOD_DARK, `rx="1.5" ${edge(.7)}`) + R(0, h * .3, w, h * .7, WOOD_LIGHT, `rx="2" ${edge(.7)}`) + line(`M2 ${num(h * .53)}H${num(w - 2)}M2 ${num(h * .76)}H${num(w - 2)}`, dark(WOOD_LIGHT, .25), .6);
    case 'piano': {
      // A grand piano: keyboard at the front, the lid narrowing to one side.
      const keys = Math.max(6, h * .17), top = h - keys;
      let art = `<path d="M3 ${num(h * .3)}C3 ${num(h * .08)} ${num(w * .16)} 1 ${num(w * .3)} 1C${num(w * .58)} 1 ${num(w * .5)} ${num(h * .42)} ${num(w * .74)} ${num(h * .46)}C${num(w * .92)} ${num(h * .5)} ${num(w - 1)} ${num(h * .52)} ${num(w - 1)} ${num(h * .64)}V${num(top)}H3Z" fill="#26211F" stroke="#0A0807" stroke-width="1.2"/>`
        + `<path d="M7 ${num(h * .32)}C7 ${num(h * .13)} ${num(w * .19)} 5 ${num(w * .3)} 5C${num(w * .5)} 5 ${num(w * .46)} ${num(h * .46)} ${num(w * .72)} ${num(h * .51)}C${num(w * .88)} ${num(h * .54)} ${num(w - 5)} ${num(h * .56)} ${num(w - 5)} ${num(h * .66)}V${num(top - 5)}H7Z" fill="#7A4B2A" stroke="#C99A5B" stroke-opacity=".7" stroke-width=".8"/>`;
      for (let i = 1; i <= 6; i++) art += line(`M${num(7 + i * w * .06)} ${num(h * .22 + i * h * .045)}V${num(top - 7)}`, '#E2C48C', .5, 'stroke-opacity=".55"');
      art += R(1, top - 1, w - 2, keys, '#1A1614', edge(.8)) + R(4, top + keys * .22, w - 8, keys * .66, '#F2EDE2');
      for (let x = 6.5, i = 0; x < w - 6; x += 3.6, i++) if (i % 7 !== 2 && i % 7 !== 6) art += R(x, top + keys * .22, 1.8, keys * .4, '#1C1D20');
      return art;
    }
    case 'barrel': {
      const r = m / 2 - .5;
      return `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r)}" fill="${WOOD}" ${edge()}/><circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r * .8)}" fill="none" stroke="${INK}" stroke-opacity=".55" stroke-width="1.2"/><circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r * .55)}" fill="${WOOD_LIGHT}"/><circle cx="${num(cx)}" cy="${num(cy)}" r="1.4" fill="${WOOD_DARK}"/>`;
    }
    case 'crate':
      return R(0, 0, w, h, WOOD_LIGHT, `rx="1" ${edge()}`) + R(2.5, 2.5, w - 5, h - 5, 'none', `stroke="${WOOD_DARK}" stroke-width="1.4"`) + line(`M2.5 2.5L${num(w - 2.5)} ${num(h - 2.5)}M${num(w - 2.5)} 2.5L2.5 ${num(h - 2.5)}`, WOOD_DARK, 1.4);
    case 'plant': {
      const r = m / 2, leaves = 7, greens = ['#3F7D4A', '#4E9A57', '#2F6A3C', '#5BAA62'];
      let art = `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r * .62)}" fill="#9B5B3A" stroke="#4A2A1A" stroke-width=".9"/>`;
      for (let i = 0; i < leaves; i++) {
        const angle = i * 360 / leaves + (hashOf(seed) % 40);
        art += `<ellipse cx="${num(cx)}" cy="${num(cy - r * .45)}" rx="${num(r * .26)}" ry="${num(r * .5)}" fill="${greens[i % greens.length]}" transform="rotate(${num(angle)} ${num(cx)} ${num(cy)})"/>`;
      }
      return art + `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r * .18)}" fill="#6FBF73"/>`;
    }
    case 'stairs': {
      const steps = Math.max(3, Math.floor(h / 7)), step = h / steps;
      let art = R(0, 0, w, h, '#2E2822', edge());
      for (let i = 0; i < steps; i++) art += R(2, i * step + .5, w - 4, step - 1, mix('#A39276', '#3A322A', i / steps), '');
      return art + R(0, 0, 2.5, h, '#3D332A') + R(w - 2.5, 0, 2.5, h, '#3D332A') + line(`M${num(cx)} ${num(h * .8)}V${num(h * .2)}M${num(cx - 4)} ${num(h * .2 + 5)}L${num(cx)} ${num(h * .2)}L${num(cx + 4)} ${num(h * .2 + 5)}`, '#F2E8D6', 1.3, 'stroke-opacity=".75" stroke-linecap="round" stroke-linejoin="round"');
    }
    // Anything the story names that has no drawing of its own: a small wrapped thing, its name beside it.
    case 'prop': { const r = Math.min(w, h) / 2, cx = w / 2, cy = h / 2; return `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r - .4)}" fill="#B08A4E" ${edge()}/><circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r * .66)}" fill="#D9B877" stroke="#7A5A2C" stroke-width=".7"/><path d="M${num(cx)} ${num(cy - r * .42)}L${num(cx + r * .42)} ${num(cy)}L${num(cx)} ${num(cy + r * .42)}L${num(cx - r * .42)} ${num(cy)}Z" fill="#7A5A2C"/>`; }
    default: return pieceArt(type, w, h, tone, seed) || R(0, 0, w, h, WOOD, `rx="3" ${edge()}`);
  }
}

// How far a piece stands up from the floor, in pixels: its near side is drawn
// that much below its top.
const LIFT = { bookshelf: 10, wardrobe: 10, cabinet: 8, fireplace: 7, counter: 7, stove: 7, sink: 7, barrel: 6, crate: 7, desk: 5, table: 5, nightstand: 5, bath: 5, bed: 5, sofa: 5, armchair: 5, bench: 3, chair: 3 };
const SIDES = { bookshelf: '#3A2415', wardrobe: '#3A2415', cabinet: '#5F3C26', fireplace: '#46403C', counter: '#3B2D22', stove: '#191B1D', sink: '#3B2D22', crate: '#74502F', bath: '#A9A59D', bed: '#3A2415', desk: '#4A2F1D', table: '#4A2F1D', nightstand: '#4A2F1D', bench: '#4A2F1D', chair: '#4A2F1D', barrel: '#4A2F1D' };
// What stands upright looks the same from every side: a bust by the near wall is not on its head.
const UPRIGHT = new Set(['plant', 'statue', 'armorstand', 'coatrack', 'barrel', 'basket', 'globe', 'brazier', 'dummy', 'lamp', 'vase', 'candles', 'flowers', 'bottles', 'dishes', 'books', 'papers', 'harp', 'easel', 'cage', 'cauldron', 'sacks', 'fountain', 'pillar', 'luggage', 'prop', 'computer', 'alchemy']);
// The picture of a piece in its place: x, y, width and height are its box in the drawing.
// back: false for a bench without one.
export function furniturePicture(type, x, y, width, height, rotation, tone, seed, back = true, lit = true) {
  const hangs = pieceOf(type).where === 'hang';
  // Nobody lit it: ashes instead of flames.
  if (!lit) return furniturePicture(type, x, y, width, height, rotation, tone, seed, back).replaceAll('#E8742F', '#2B2522').replaceAll('#FFD27A', '#5A524B');
  if (back && hasBack(type)) return `<g transform="translate(${num(x)} ${num(y)})">${seatPicture(type, width, height, rotation, tone)}</g>`;
  if (hangs && !rotation) return `<g transform="translate(${num(x)} ${num(y - (type === 'wallshelf' ? 3 : 5))})">${furnitureArt(type, width, type === 'wallshelf' ? Math.max(height, 12) : Math.max(height, 14.5), tone, seed)}</g>`;
  const turn = UPRIGHT.has(type) ? 0 : rotation, sideways = turn % 180 !== 0, slim = UPRIGHT.has(type) && rotation % 180 !== 0 && height > width ? Math.min(height, width * 1.4) : 0, w = slim || (sideways ? height : width), h = sideways ? width : height;
  return `<g transform="translate(${num(x + width / 2)} ${num(y + height / 2)}) rotate(${turn}) translate(${num(-w / 2)} ${num(-h / 2)})">${hangs && type !== 'wallshelf' ? fromAbove(type, w, tone) : furnitureArt(type, w, h, tone, seed)}</g>`;
}
// On a wall whose face is not seen, a picture is the top of its frame and a lamp the light it throws.
function fromAbove(type, w, tone) {
  if (type === 'sconce') return `<circle cx="${num(w / 2)}" cy="0" r="${num(w * .8)}" fill="#F3C26B" fill-opacity=".22"/>` + R(w * .32, -5, w * .36, 4, '#7A5A24', edge(.5)) + `<circle cx="${num(w / 2)}" cy="1.4" r="2.4" fill="#F6B04E" stroke="${INK}" stroke-width=".5"/>`;
  const [frame, top] = type === 'curtain' || type === 'banner' ? [tone, light(tone, .3)] : type === 'mirror' ? ['#A98238', '#CFE3E8'] : ['trophy', 'arms', 'blackboard', 'noticeboard'].includes(type) ? [WOOD_DARK, WOOD_LIGHT] : type === 'whiteboard' ? ['#9AA3A8', '#D5DADC'] : ['#8A6A2C', '#D9B45C'];
  return R(0, -.6, w, 5.2, frame, `rx=".8" ${edge(.6)}`) + R(1, .3, w - 2, 2, top);
}

export const liftOf = type => LIFT[type] ?? PIECE_LIFT[type] ?? 0;
const OPEN = new Set(['easel', 'harp', 'trophy', 'weapon', 'gun', 'rifle', 'key', 'papers', 'books', 'clothes', 'dishes', 'debris', 'bars', 'screen', 'ladder', 'alchemy', 'computer']);
const roundPiece = (type, w, h) => type === 'barrel' || type === 'prop' || PIECE_ROUND.has(type) || type === 'table' && Math.abs(w - h) < 6 && w < 70;
// The shadow and near side of a piece whose footprint is w x h, already turned.
export function furnitureBody(type, w, h, tone) {
  const lift = liftOf(type);
  const kind = pieceOf(type);
  if (type === 'rug' || kind.flat || kind.where === 'hang' || OPEN.has(type)) return '';
  if (type === 'piano') return `<ellipse cx="${num(w / 2 + 3)}" cy="${num(h / 2 + 7)}" rx="${num(w * .5)}" ry="${num(h * .48)}" fill="#000" fill-opacity=".34"/>`;
  if (type === 'plant') return `<ellipse cx="${num(w / 2 + 3)}" cy="${num(h / 2 + 5)}" rx="${num(Math.min(w, h) * .46)}" ry="${num(Math.min(w, h) * .42)}" fill="#000" fill-opacity=".34"/>`;
  const side = SIDES[type] || PIECE_SIDES[type] || dark(tone, .55);
  if (roundPiece(type, w, h)) {
    const rx = (type === 'barrel' ? Math.min(w, h) : w) / 2 - .5, ry = (type === 'barrel' ? Math.min(w, h) : h) / 2 - .5, small = Math.min(w, h) < 20 ? 1.4 : 3;
    return `<ellipse cx="${num(w / 2 + small)}" cy="${num(h / 2 + lift + small)}" rx="${num(rx + 1)}" ry="${num(ry)}" fill="#000" fill-opacity=".34"/>${lift ? `<ellipse cx="${num(w / 2)}" cy="${num(h / 2 + lift)}" rx="${num(rx)}" ry="${num(ry)}" fill="${side}"/>` : ''}`;
  }
  const rx = type === 'sofa' || type === 'armchair' ? 6 : type === 'bath' ? 9 : 2.5;
  return `<rect x="1.5" y="3" width="${num(w + 4.5)}" height="${num(h + lift + 2.5)}" rx="${rx + 2}" fill="#000" fill-opacity=".18"/><rect x="1" y="2" width="${num(w + 2)}" height="${num(h + lift + 1)}" rx="${rx + 1}" fill="#000" fill-opacity=".26"/>${lift ? `<rect x="0" y="${num(Math.min(6, h / 2))}" width="${num(w)}" height="${num(h - Math.min(6, h / 2) + lift)}" rx="${rx}" fill="${side}"/>` : ''}`;
}

// ---- Floors --------------------------------------------------------------------
// One tile of each material, as an SVG pattern in drawing pixels.
export function floorPattern(id, material, tone = '#8B3A46', upright = false) {
  const wrap = (w, h, body, turn = '') => `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse"${turn}>${body}</pattern>`;
  const block = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
  if (material === 'carpet') {
    const base = mix(dark(tone, .3), '#3A3A44', .28), mark = light(base, .16);
    return wrap(18, 18, block(0, 0, 18, 18, base) + `<path d="M9 4.5L13.5 9L9 13.5L4.5 9Z" fill="none" stroke="${mark}" stroke-opacity=".6" stroke-width=".9"/><circle cx="9" cy="9" r="1" fill="${mark}" fill-opacity=".8"/><circle cx="0" cy="0" r="1.3" fill="${mark}" fill-opacity=".45"/><circle cx="18" cy="0" r="1.3" fill="${mark}" fill-opacity=".45"/><circle cx="0" cy="18" r="1.3" fill="${mark}" fill-opacity=".45"/><circle cx="18" cy="18" r="1.3" fill="${mark}" fill-opacity=".45"/>`);
  }
  if (material === 'tile') return wrap(36, 36, [[0, 0, '#8C9092'], [18, 0, '#74797C'], [0, 18, '#74797C'], [18, 18, '#8C9092']].map(([x, y, fill]) => block(x, y, 18, 18, fill) + `<path d="M${x + 1.5} ${y + 16.5}V${y + 1.5}H${x + 16.5}" fill="none" stroke="#FFFFFF" stroke-opacity=".12"/>`).join('') + '<path d="M0 0H36M0 18H36M0 0V36M18 0V36" stroke="#4B5053" stroke-width="1.2"/>');
  if (material === 'marble') return wrap(72, 72, [[0, 0, '#A39C92'], [36, 0, '#8E877E'], [0, 36, '#8E877E'], [36, 36, '#A39C92']].map(([x, y, fill]) => block(x, y, 36, 36, fill)).join('') + '<path d="M4 30C12 22 14 26 22 14S30 8 35 3M40 66C48 60 52 62 58 50S66 44 71 38M42 8C50 14 56 10 68 26M3 44C10 50 18 48 30 64" fill="none" stroke="#D6CFC4" stroke-opacity=".34" stroke-width=".9"/><path d="M0 0H72M0 36H72M0 0V72M36 0V72" stroke="#6B655D" stroke-width="1"/>');
  if (material === 'stone') {
    const slabs = [[1, 1, 25, 16, '#686B6E'], [28, 1, 20, 16, '#5C5F62'], [50, 1, 21, 25, '#64676A'], [1, 19, 16, 16, '#5A5D60'], [19, 19, 29, 16, '#6D7073'], [50, 28, 21, 25, '#595C5F'], [1, 37, 28, 16, '#63666A'], [31, 37, 17, 16, '#5D6063']];
    return wrap(72, 54, block(0, 0, 72, 54, '#3D4043') + slabs.map(([x, y, w, h, fill]) => block(x, y, w, h, fill, 'rx="2.5"') + `<path d="M${x + 2} ${y + h - 2}V${y + 2}H${x + w - 2}" fill="none" stroke="#FFFFFF" stroke-opacity=".08"/>`).join(''));
  }
  // Wood: four rows of staggered planks.
  const tones = ['#7B5437', '#70492F', '#7F583B', '#6B452C'], joints = [0, 58, 27, 85];
  const rows = tones.map((fill, row) => { const y = row * 9, at = joints[row]; return block(0, y, 108, 9, fill) + `<path d="M0 ${y + .5}H108" stroke="#4A2F1D" stroke-opacity=".75"/><path d="M${at} ${y}V${y + 9}M${(at + 54) % 108} ${y}V${y + 9}" stroke="#4A2F1D" stroke-opacity=".8"/><path d="M${(at + 8) % 100} ${y + 3.6}h34M${(at + 60) % 96} ${y + 6.3}h26" stroke="#A67850" stroke-opacity=".28" stroke-width=".7"/>`; }).join('');
  return wrap(108, 36, rows, upright ? ' patternTransform="rotate(90)"' : '');
}
