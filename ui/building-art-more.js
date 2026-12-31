// More original artwork for the floor plan: the furniture and props of building-pieces.js that
// building-art.js does not draw itself. Same rules: seen from above, in a frame of w x h pixels with
// the back at the top, 18 pixels to half a meter. What hangs on a wall shows its top edge and, tilted
// toward the viewer, its face. Everything returns SVG text; nothing here reads or changes a layout.
import { mix, light, dark } from './building-art.js';
import { hashOf } from './building-furnish.js';

const WOOD = '#8A5A3B', WOOD_DARK = '#5B3A24', WOOD_LIGHT = '#A9774F', INK = '#1C130C';
const GOLD = '#C9A24E', GOLD_DARK = '#7E5F2A', IRON = '#34373B', STEEL = '#9AA3A8', STONE = '#8B857C', STONE_LIGHT = '#B9B2A6';
const LINEN = '#E7E0D2', PAPER = '#EFE6D2', LEATHER = '#7A4A2E', ROPE = '#CDB88A', GLOW = '#FFD98A', EMBER = '#E8742F';

// Two decimals at most, written short (.5 for 0.5); what is no number becomes 0.
const num = value => Number.isFinite(Number(value)) ? String(Number(Number(value).toFixed(2))).replace(/^(-?)0\./, '$1.') : '0';
const within = (value, low, high) => Math.min(high, Math.max(low, value));
// Path text with every number in it rounded.
const d = (text, ...values) => text.reduce((sum, part, i) => sum + num(values[i - 1]) + part);
const more = extra => extra ? ` ${extra}` : '';
const R = (x, y, w, h, fill, extra) => `<rect${x ? ` x="${num(x)}"` : ''}${y ? ` y="${num(y)}"` : ''} width="${num(Math.max(.5, w))}" height="${num(Math.max(.5, h))}" fill="${fill}"${more(extra)}/>`;
const C = (x, y, r, fill, extra) => `<circle cx="${num(x)}" cy="${num(y)}" r="${num(Math.max(.3, r))}" fill="${fill}"${more(extra)}/>`;
const E = (x, y, rx, ry, fill, extra) => `<ellipse cx="${num(x)}" cy="${num(y)}" rx="${num(Math.max(.3, rx))}" ry="${num(Math.max(.3, ry))}" fill="${fill}"${more(extra)}/>`;
const P = (path, fill, extra) => `<path d="${path}" fill="${fill}"${more(extra)}/>`;
// A line. Single straight strokes have no inside, so they need no fill="none".
const L = (path, stroke, width = 1, extra) => `<path d="${path}"${/^(?:M[^A-Za-z]+[HVLhv][^A-Za-z]+)+$/.test(path) ? '' : ' fill="none"'} stroke="${stroke}" stroke-width="${num(width)}"${more(extra)}/>`;
const edge = (width = .9) => `stroke="${INK}BF" stroke-width="${num(width)}"`;
const rim = (color, width = .7) => `stroke="${color}" stroke-width="${num(width)}"`;
const soft = opacity => `fill-opacity="${opacity}"`;
const dashes = pattern => `stroke-dasharray="${pattern}"`;
const CAPS = 'stroke-linecap="round"', ROUND_ENDS = `${CAPS} stroke-linejoin="round"`;
// Boxes and dots of one color as a single path. A dot is a line of no length with a round end.
const boxes = (list, fill, extra) => P(list.map(([x, y, w, h]) => d`M${x} ${y}h${w}v${h}h${-w}z`).join(''), fill, extra);
const dots = (points, r, fill, extra) => L(points.map(([x, y]) => d`M${x} ${y}h.01`).join(''), fill, r * 2, `${CAPS}${more(extra)}`);
// A rod, rope or limb: a line with a dark outline.
const rod = (path, color, width, extra = CAPS, outline = 1.1) => L(path, INK, width + outline, extra) + L(path, color, width, extra);
const put = (x, y, size, art, turn = 0) => `<g transform="translate(${num(x)} ${num(y)})${turn ? ` rotate(${num(turn)})` : ''} scale(${num(size)})">${art}</g>`;
// A drawing made for W x H pixels, as large as it fits: in the middle, or with its back to the wall.
const fit = (w, h, W, H, art, back) => { const size = Math.max(.05, Math.min(w / W, h / H)); return put((w - W * size) / 2, back ? 0 : (h - H * size) / 2, size, art); };
// Candle flames with their glow, all of one size.
const flames = (points, size) => dots(points, size * 2.6, GLOW, 'stroke-opacity=".25"') + P(points.map(([x, y]) => d`M${x} ${y - size * 1.7}q${size * 1.7} ${size * 2.6} 0 ${size * 2.7}q${-size * 1.7} ${-size * .1} 0 ${-size * 2.7}z`).join(''), '#F2A245') + dots(points.map(([x, y]) => [x, y + size * .2]), size * .42, '#FBEBC0');

const ART = {
  // ---- Beds and seats ----
  fourposter(w, h, tone) {
    const head = Math.max(4, h * .1), post = within(Math.min(w, h) * .055, 2, 6), top = head + h * .27, fold = h * .36, foot = h * .79, a = post * 2.3, b = post * 1.4, posts = [[post, post], [w - post, post], [post, h - post], [w - post, h - post]];
    const n = Math.max(3, Math.round(w / 15)), step = (w - post * 4) / n, fall = Math.max(2, h * .055), pillow = i => R(post + 3 + i * (w - 2 * post - 3) / 2, head + fall * 1.2, (w - 2 * post - 9) / 2, h * .13, '#F8F4EC', `rx="4" ${rim('#B6AD9C')}`);
    const drapes = [[0, 1], [w, -1]].map(([x, way]) => d`M${x} ${head}h${a * way}Q${x + b * .6 * way} ${h * .24} ${x + b * way} ${fold}H${x}zM${x} ${h}h${a * way}Q${x + b * .6 * way} ${h * .9} ${x + b * way} ${foot}H${x}z`).join('');
    return R(0, 0, w, h, WOOD_DARK, `rx="3" ${edge()}`) + R(post, head, w - 2 * post, h - head - post, LINEN) + pillow(0) + pillow(1) + R(post, top, w - 2 * post, h - top - post, tone) + R(post, top, w - 2 * post, h * .06, light(tone, .35))
      + L(d`M${w * .24} ${top + h * .13}H${w * .76}V${h * .88}H${w * .24}z`, mix(tone, GOLD, .6), .9) + R(0, 0, w, head, WOOD, edge(.6)) + P(`${d`M${post * 2} ${head * .55}H${w - post * 2}V${head + 1}`}${d`q${-step / 2} ${fall} ${-step} 0`.repeat(n)}z`, dark(tone, .3), edge(.6)) + P(drapes, dark(tone, .3), edge(.6))
      + dots(posts, post, WOOD_LIGHT) + dots(posts, post * .4, GOLD);
  },
  bunkbed(w, h, tone) {
    const upper = w * .76, end = h * .95, low = dark(mix(tone, '#4B5A6A', .55), .15), x = upper - 1.5;
    return R(0, 0, w, h, WOOD_DARK, `rx="2" ${edge()}`) + R(upper - 4, 3, w - upper + 2, h - 6, LINEN, 'rx="2"') + R(upper - 4, h * .3, w - upper + 2, h * .7 - 3, low, 'rx="2"')
      + R(upper, 2, 3, h - 4, '#000', soft('.35')) + R(0, 0, upper, end, WOOD, `rx="2" ${edge()}`) + R(3, 4, upper - 6, end - 7, LINEN, 'rx="2"') + R(4.5, 5.5, upper - 9, h * .12, '#F8F4EC', 'rx="3" stroke="#B6AD9C" stroke-width=".7"')
      + R(3, h * .27, upper - 6, end - h * .27 - 3, tone, `rx="2" stroke="${dark(tone, .45)}" stroke-width=".7"`) + R(3, h * .27, upper - 6, h * .06, light(tone, .35), 'rx="1.5"')
      + L(d`M1.6 2V${end - 2}M${upper - 1.6} 2V${h * .56}`, WOOD_LIGHT, 2) + dots([[1.6, 2], [1.6, end / 2], [1.6, end - 2], [upper - 1.6, 2], [upper - 1.6, h * .3], [upper - 1.6, h * .56], [upper - 1.6, end - 2]], 1.6, '#C2925F')
      + L(d`M${x} ${h * .62}H${w + 1}M${x} ${h * .82}H${w + 1}`, INK, 3.2) + L(d`M${x + 2.5} ${h * .62}V${h * .82}M${x + (w - x) * .55} ${h * .62}V${h * .82}M${w - .5} ${h * .62}V${h * .82}`, '#C2925F', 1.7) + L(d`M${x} ${h * .62}H${w + 1}M${x} ${h * .82}H${w + 1}`, WOOD_LIGHT, 2);
  },
  crib(w, h, tone) {
    const top = h * .1, hood = h * .24;
    return R(0, 0, w, h, WOOD, `rx="4" ${edge()}`) + R(4, top, w - 8, h - top - 3.5, LINEN, 'rx="3"') + R(w * .28, h * .26, w * .44, h * .12, '#F8F4EC', `rx="2.4" ${rim('#B6AD9C', .6)}`)
      + R(4, h * .46, w - 8, h * .54 - 3.5, tone, 'rx="2.5"') + R(4, h * .46, w - 8, h * .07, light(tone, .4)) + L(d`M2 ${hood + 2}V${h - 3}M${w - 2} ${hood + 2}V${h - 3}`, '#D2A472', 2, dashes('1.3 1.9')) + P(d`M0 ${hood}V4Q0 0 4 0H${w - 4}Q${w} 0 ${w} 4V${hood}Q${w / 2} ${hood * .62} 0 ${hood}Z`, WOOD_LIGHT, edge(.7))
      + L(d`M${w * .3} 1V${hood * .8}M${w * .5} 1V${hood * .75}M${w * .7} 1V${hood * .8}`, WOOD_DARK, .7) + put(w / 2, h * .7, within(w / 25, .5, 1.6), dots([[-1.9, -2.4], [1.9, -2.4]], 1.2, '#C79A62') + C(0, 0, 2.9, '#C79A62', edge(.5)) + dots([[-1, -.4], [1, -.4], [0, .9]], .45, INK));
  },
  bedroll(w, h, tone) {
    const roll = within(h * .1, 3, 11), fold = h * .3, quilt = [.46, .6, .74].map(y => d`M2 ${h * y}H${w - 2}`).join('');
    return R(0, 0, w, h, dark(tone, .28), `rx="5" ${edge()}`) + R(2, 2, w - 4, h * .5, LINEN, 'rx="4"') + R(w * .14, 3.5, w * .72, h * .13, '#CFC6B2', 'rx="4" stroke="#9A917F" stroke-width=".7"')
      + P(d`M1 ${fold}H${w * .5}L${w - 1} ${h * .46}V${h - roll}H1Z`, tone, edge(.6)) + P(d`M${w * .5} ${fold}L${w - 1} ${h * .46}L${w * .5} ${h * .44}Z`, light(tone, .55), edge(.5)) + L(quilt, dark(tone, .4), .8, dashes('2 1.4'))
      + R(0, h - roll, w, roll, dark(tone, .2), `rx="${num(roll / 2)}" ${edge(.7)}`) + L(d`M2 ${h - roll * .6}H${w - 2}`, light(tone, .2), .8) + L(d`M${w * .25} ${h - roll * 1.6}V${h}M${w * .75} ${h - roll * 1.6}V${h}`, LEATHER, 2) + dots([[w * .25, h - roll * 1.1], [w * .75, h - roll * 1.1]], 1.1, GOLD);
  },
  hammock(w, h, tone) {
    const cx = w / 2, a = h * .17, b = h - a, leaf = (reach, gap) => d`M${cx - gap} ${a}C${cx - reach} ${h * .36} ${cx - reach} ${h * .64} ${cx - gap} ${b}H${cx + gap}C${cx + reach} ${h * .64} ${cx + reach} ${h * .36} ${cx + gap} ${a}Z`;
    const g = w * .2, cords = [-1, -.5, 0, .5, 1].map(i => d`M${cx} 4L${cx + i * g} ${a}M${cx} ${h - 4}L${cx + i * g} ${b}`).join('');
    return L(cords, ROPE, .9) + P(leaf(w * .6, g), tone, edge()) + P(leaf(w * .4, g * .66), LINEN, soft('.8')) + P(leaf(w * .27, g * .44), dark(tone, .15)) + P(leaf(w * .08, g * .14), LINEN, soft('.75'))
      + L(d`M${cx - g - 1} ${a}H${cx + g + 1}M${cx - g - 1} ${b}H${cx + g + 1}`, WOOD_DARK, 2.6, CAPS) + R(cx - w * .24, a + h * .035, w * .48, h * .09, '#F2EBDC', 'rx="4" stroke="#B6AD9C" stroke-width=".7"')
      + dots([[cx, 3], [cx, h - 3]], 2.6, INK) + dots([[cx, 3], [cx, h - 3]], 1.5, STEEL);
  },
  stool: (w, h) => fit(w, h, 14.4, 14.4, dots([[2.6, 2.6], [11.8, 2.6], [2.6, 11.8], [11.8, 11.8]], 1.9, WOOD_DARK) + C(7.2, 7.2, 6, WOOD_LIGHT, edge()) + C(7.2, 7.2, 4.3, '#BC8A5E', rim(WOOD)) + C(7.4, 7, 2.3, 'none', rim(WOOD, .6)) + C(7.5, 6.9, .7, WOOD) + L('M7.6 6.8L11.2 4.4', WOOD, .7)),
  chaise(w, h, tone) {
    const arm = w * .2, head = Math.min(h * .15, w * .4), seat = head * .8, tufts = [];
    for (let y = head + h * .12, row = 0; y < h * .9; y += h * .12, row++) for (const x of row % 2 ? [.6] : [.42, .78]) tufts.push([w * x, y]);
    return P(d`M4 0H${w - 4}Q${w} 0 ${w} 4V${h - w * .3}Q${w} ${h} ${w * .6} ${h}Q0 ${h} 0 ${h - w * .3}V4Q0 0 4 0Z`, dark(tone, .42), edge()) + P(d`M${arm} ${seat}H${w - 2.5}V${h - w * .3}Q${w - 2.5} ${h - 2.5} ${w * .6} ${h - 2.5}Q${arm} ${h - 2.5} ${arm} ${h - w * .3}Z`, light(tone, .1), `stroke="${dark(tone, .5)}" stroke-width=".7"`)
      + dots(tufts, .9, dark(tone, .4)) + P(d`M0 3Q${arm * 1.15} 3 ${arm * 1.1} ${h * .3}T${arm * .5} ${h * .62}Q0 ${h * .6} 0 ${h * .5}Z`, dark(tone, .25), edge(.7)) + L(d`M${arm * .5} ${head}Q${arm * .8} ${h * .35} ${arm * .35} ${h * .56}`, light(tone, .2), .8)
      + R(0, 0, w, head, dark(tone, .18), `rx="${num(head / 2)}" ${edge(.7)}`) + L(d`M4 ${head * .4}H${w - 4}`, light(tone, .3), 1, CAPS) + dots([[head * .35, head / 2], [w - head * .35, head / 2]], head * .22, GOLD) + R(w * .3, head * 1.05, w * .56, h * .09, GOLD, `rx="3.5" stroke="${GOLD_DARK}" stroke-width=".7"`);
  },
  throne(w, h, tone) {
    const x = w * .16, inner = w - 2 * x, back = h * .36, arm = w * .13, cx = w / 2, low = h * .84, across = value => w - value;
    return R(0, 0, w, h, STONE, `rx="1.5" ${edge()}`) + R(2.5, 0, w - 5, h - 3, STONE_LIGHT, rim('#6A645B')) + R(cx - w * .16, h * .7, w * .32, h * .3, dark(tone, .2)) + L(d`M${cx - w * .12} ${low}V${h}M${cx + w * .12} ${low}V${h}`, GOLD, .8)
      + R(x + arm, back, inner - 2 * arm, low - back, tone, `rx="2" ${edge(.7)}`) + R(x + arm + 2, back + 2, inner - 2 * arm - 4, h * .12, light(tone, .22), 'rx="1.5"') + boxes([[x, back, arm, low - back], [w - x - arm, back, arm, low - back]], GOLD, edge(.6)) + dots([[x + arm / 2, h * .82], [w - x - arm / 2, h * .82]], Math.min(arm * .62, h * .09), '#E0C27A')
      + P(d`M${x} ${back}V${h * .1}L${x + inner * .1} ${h * .03}L${x + inner * .24} ${h * .12}L${cx} 0L${across(x + inner * .24)} ${h * .12}L${across(x + inner * .1)} ${h * .03}L${across(x)} ${h * .1}V${back}Z`, GOLD, edge(.8)) + P(d`M${x + arm} ${back - 1.5}V${h * .2}Q${cx} ${h * .06} ${w - x - arm} ${h * .2}V${back - 1.5}Z`, dark(tone, .15), rim(GOLD_DARK))
      + C(cx, h * .07, w * .035, '#A33A44') + dots([[cx - w * .1, h * .25], [cx, h * .22], [cx + w * .1, h * .25], [cx, h * .31]], .8, GOLD);
  },
  cushion: (w, h, tone) => fit(w, h, 18, 18, dots([[1.8, 1.8], [16.2, 1.8], [1.8, 16.2], [16.2, 16.2]], 1.4, GOLD) + P('M2 2Q9 4 16 2Q14 9 16 16Q9 14 2 16Q4 9 2 2Z', tone, edge()) + L('M3.4 3.4Q9 5.2 14.6 3.4Q12.8 9 14.6 14.6Q9 12.8 3.4 14.6Q5.2 9 3.4 3.4Z', GOLD, .7, 'stroke-opacity=".7"')
    + L('M9 9L5.6 5.8M9 9L12.4 5.8M9 9L5.6 12.2M9 9L12.4 12.2', dark(tone, .35), .8, CAPS) + L('M6 4.8Q9 5.8 12 4.8', light(tone, .35), 1, CAPS) + C(9, 9, 1.1, GOLD)),

  // ---- Tables and places to work ----
  vanity(w, h, tone) {
    const cx = w / 2, front = Math.max(3, h * .24), rx = w * .17, s = Math.min(w / 43.2, h / 21.6), wood = '#A4705A', wing = way => d`M${cx - (rx + .5) * way} ${h * .05}L${cx - w * .41 * way} ${h * .16}V${h * .5}L${cx - (rx + .5) * way} ${h * .42}z`;
    return R(0, 0, w, h, wood, `rx="2.5" ${edge()}`) + R(cx - w * .3, h * .4, w * .6, h * .32, light(tone, .55), soft('.75')) + R(0, h - front, w, front, dark(wood, .28), 'rx="1.5"') + L(d`M${w * .33} ${h - front}V${h}M${w * .67} ${h - front}V${h}`, INK, .6) + dots([[w * .17, h - front / 2], [cx, h - front / 2], [w * .83, h - front / 2]], s, GOLD)
      + P(wing(1) + wing(-1), '#8FB0BC', rim(GOLD, 1.3)) + E(cx, h * .27, rx, h * .27, '#A9C6CF', rim(GOLD, 1.7)) + L(d`M${cx - rx * .5} ${h * .36}L${cx + rx * .1} ${h * .1}M${cx - rx * .1} ${h * .42}L${cx + rx * .5} ${h * .14}`, '#E4F0F2')
      + C(w * .11, h * .62, 1.9 * s, '#B25F78', edge(.5)) + C(w * .22, h * .64, 1.5 * s, '#7FA58B', edge(.5)) + C(w * .77, h * .62, 2.5 * s, '#F0E2D4', edge(.5)) + C(w * .77, h * .62, 1.2 * s, '#DDA0A2') + L(d`M${w * .88} ${h * .53}V${h * .72}`, WOOD_DARK, 1.5 * s, CAPS) + L(d`M${w * .88} ${h * .53}V${h * .62}`, LINEN, 2.2 * s);
  },
  workbench(w, h) {
    const front = Math.max(2.5, h * .14), s = Math.min(w / 72, h / 28.8), wood = '#A67B50';
    return R(0, 0, w, h, wood, `rx="1.5" ${edge()}`) + L(d`M1 ${h * .28}H${w - 1}M1 ${h * .56}H${w - 1}`, dark(wood, .35), .8) + R(0, h - front, w, front, WOOD_DARK, 'rx="1"')
      + put(w * .12, h * .72, s, L('M0 3V9.5M-3.5 8.6H3.5', '#C2C8CB', 1.5, CAPS) + boxes([[-6, -5, 12, 3.6], [-6, .2, 12, 3.6]], '#666E74', edge(.6)))
      + put(w * .5, h * .34, s, P('M-13 -3L7 -4.6V3L-13 0Z', STEEL, edge(.6)) + L('M-13 .6L7 3.6', '#5F686D', 1.5, dashes('1.1 .9')) + P('M7 -5.4H13.4Q15.4 0 13 4.4H7ZM9 -2.4V1.8H11.6V-2.4Z', '#7B3F2C', `fill-rule="evenodd" ${edge(.6)}`), -7)
      + put(w * .84, h * .4, s, L('M0 -2V11', WOOD_DARK, 2.4, CAPS) + R(-5, -5.5, 10, 4, '#555C62', `rx="1" ${edge(.6)}`), 24) + R(w * .34, h * .64, w * .25, h * .15, '#D9B581', edge(.5)) + L(d`M${w * .63} ${h * .72}q2 -3 3.4 -.4t2.6 -.6M${w * .3} ${h * .7}q-1.6 2 -3.4 .6`, '#E5C795', 1.1, CAPS);
  },
  lectern(w, h, tone) {
    const cx = w / 2, page = side => P(d`M${cx} ${h * .2}Q${cx + side * w * .18} ${h * .08} ${cx + side * w * .36} ${h * .16}L${cx + side * w * .39} ${h * .7}Q${cx + side * w * .2} ${h * .6} ${cx} ${h * .74}Z`, PAPER, edge(.6));
    return P(d`M${w * .06} 0H${w * .94}L${w} ${h}H0Z`, WOOD, edge()) + R(0, h * .82, w, h * .18, WOOD_DARK, `rx="1" ${edge(.6)}`) + R(cx - w * .41, h * .14, w * .82, h * .6, dark(tone, .3), 'rx="1.2"') + page(-1) + page(1)
      + L([.3, .42, .54].map(y => d`M${w * .17} ${h * y}q${w * .12} ${-h * .05} ${w * .26} ${h * .03}M${w * .83} ${h * y}q${-w * .12} ${-h * .05} ${-w * .26} ${h * .03}`).join(''), '#8A7B66', .7) + L(d`M${cx} ${h * .2}V${h * .74}`, '#A89A80', .9) + L(d`M${cx + w * .06} ${h * .22}Q${cx + w * .1} ${h * .6} ${cx + w * .05} ${h * .92}`, '#A33A44', 1.3);
  },
  altar(w, h, tone) {
    const s = Math.min(w / 72, h / 28.8), cx = w / 2, step = h * .8, lit = [[w * .14, h * .4], [w * .86, h * .4]];
    return R(0, 0, w, h, '#857F76', `rx="1" ${edge()}`) + R(1.5, 1, w - 3, step - 1, '#B4ADA1', 'rx="1"') + L(d`M${w * .03} ${h * .91}H${w * .97}`, '#5F5A52', h * .1, dashes(`${num(w * .09)} ${num(w * .0314)}`)) + R(w * .28, 0, w * .44, h, tone) + L(d`M${w * .28 + 2.5} 0V${h - 3}H${w * .72 - 2.5}V0`, GOLD, 1.1)
      + put(cx, h * .56, s, L('M0 -6V6M-6 0H6M-4.2 -4.2L4.2 4.2M4.2 -4.2L-4.2 4.2', GOLD, 1.1, CAPS) + C(0, 0, 2.9, '#E0C27A', rim(GOLD_DARK))) + E(cx, h * .18, 4.4 * s, 3 * s, '#6B2A33', rim(GOLD, 1.5)) + dots(lit, 4 * s, GOLD_DARK) + dots(lit, 2.6 * s, '#EFE3C6') + flames(lit, 1.8 * s);
  },
  easel: (w, h, tone, seed) => fit(w, h, 28.8, 25.2, L('M14.4 0V4M6.5 16L2 24.4M22.3 16L26.8 24.4', INK, 3.2, CAPS) + L('M14.4 .4V4M6.5 16L2 24.4M22.3 16L26.8 24.4', WOOD_LIGHT, 2, CAPS) + R(3.4, 2, 22, 16, '#EDE5D4', edge()) + R(3.4, 2, 22, 1.8, '#BFB49D')
    + (hashOf(seed) % 2 ? P('M5 5H24V11Q19 7.6 14 11T5 10.6Z', '#8FB1BD') + P('M5 10.6Q10 7.6 14 11T24 11V13.6Q15 12.6 5 16Z', '#6E8B58') + C(19.6, 7.2, 1.6, '#E2B25A') : P('M9 17Q9 12.4 14.4 12.4T19.8 17Z', tone) + E(14.4, 8.8, 3, 3.6, '#D3A17F') + P('M11.2 9.4Q10.6 4.6 14.4 4.8T17.6 9.4Q16.8 6.8 14.4 6.8T11.2 9.4Z', '#4B2F20'))
    + R(1.6, 17.4, 25.6, 2.4, WOOD_DARK, `rx=".8" ${edge(.5)}`) + L('M5 18.4H12', '#D9B581', 1, CAPS) + E(19.4, 21.4, 4.4, 2.9, '#C2925F', edge(.6)) + dots([[17, 21], [19, 19.9], [21.4, 20.3]], .8, '#A33A44') + dots([[18, 22.8], [21.8, 22.2]], .8, '#35507F'), true),
  loom: (w, h, tone) => fit(w, h, 54, 39.6, boxes([[2, 1, 4.4, 38], [47.6, 1, 4.4, 38]], WOOD, edge()) + R(0, 1, 54, 5, WOOD_DARK, `rx="2" ${edge()}`) + R(8, .6, 38, 5.8, '#E3D8BF', `rx="2" ${edge(.5)}`) + L('M8 3.4H46', '#B9AB8B', 5, dashes('.5 1.5'))
    + R(8, 6, 38, 27, '#3A2A1E') + L('M8.4 14H46', '#E9DFC8', 16, dashes('.9 1.12')) + R(8, 21.6, 38, 12, tone) + L('M8 24.4H46M8 31.6H46', light(tone, .5), 1.1) + L(`M8 29.4${'l2.38 -2.8l2.37 2.8'.repeat(8)}`, GOLD, 1.1)
    + boxes([[5, 9.6, 44, 2.4], [5, 14, 44, 2.4], [4, 19, 46, 3]], '#B98A5C', edge(.6)) + P('M27 17.6Q32 15.4 37 17.6Q32 19.8 27 17.6Z', '#D9B581', edge(.6)) + L('M27 17.6Q18 18.6 9 20', '#A33A44', .8)
    + R(0, 33, 54, 5.6, WOOD_DARK, `rx="2.4" ${edge()}`) + R(8, 32.6, 38, 6.2, dark(tone, .18), `rx="2.4" ${edge(.6)}`) + L('M9 34.6H45', light(tone, .3), 1) + dots([[2.6, 35.8], [51.4, 35.8], [2.6, 3.5], [51.4, 3.5]], 1.1, GOLD)),
  forge(w, h) {
    const s = Math.min(w / 61.2, h / 43.2), x = w * .11, y = h * .38, fw = w * .46, fh = h * .42, coals = Array.from({ length: 11 }, (_, i) => [x + fw * (.14 + i % 4 * .23 + i * 7 % 3 * .025), y + fh * (.2 + Math.floor(i / 4) * .28 + i * 5 % 3 * .05)]);
    return R(0, 0, w, h, '#6A625D', `rx="1.5" ${edge()}`) + L([.2, .4, .6, .8].map(at => d`M0 ${h * at}H${w}`).join(''), '#47413D', .9) + L([0, 1, 2, 3, 4].map(row => d`M${w * (row % 2 ? .03 : .13)} ${h * (row * .2 + .1)}H${w - 1}`).join(''), '#47413D', h * .2, dashes(`.9 ${num(w * .21)}`))
      + R(x - 3, y - 3, fw + 6, fh + 6, '#8B837D', `rx="2.5" ${edge(.7)}`) + R(x, y, fw, fh, '#1B1310', 'rx="2"') + E(x + fw / 2, y + fh / 2, fw * .45, fh * .43, EMBER, soft('.85')) + dots(coals, 2.4 * s, '#4A1E10') + dots(coals.filter((_, i) => i * 3 % 5 < 2), 1.5 * s, '#F6B04E')
      + P(d`M${w * .17} 0H${w * .51}L${w * .6} ${h * .33}H${w * .08}Z`, '#3F3A37', edge()) + L(d`M${w * .08} ${h * .33}H${w * .6}`, '#8B837D', 1.8)
      + put(w * .8, h * .42, s, L('M-7 3L-14 5.4', IRON, 2.6) + L('M2 11V15.6', WOOD_LIGHT, 2.8, CAPS) + P('M-7.6 3Q-6 -9 2 -10.5Q10.4 -9 9.4 0T2 11.5Q-6 11 -7.6 3Z', LEATHER, edge()) + L('M-3.6 -4Q-1 1 -3.6 7M.6 -8Q3.4 1 .6 9M5 -6Q7.4 0 5 7', '#3A2215', 1.1)) + put(w * .84, h * .87, s, rod('M-10 -2L7 1.4M-10 1.6L7 -1.6', STEEL, 1.3));
  },
  anvil: (w, h) => fit(w, h, 27, 14.4, E(14.6, 10, 9.4, 4.2, WOOD, edge()) + E(14.6, 10, 7.4, 3, 'none', rim(WOOD_LIGHT, .8)) + P('M3 4.4Q8 7.2 11.4 7.2Q12.4 9 9.8 10.4V12H20.4V10.4Q17.8 9 18.8 7H25.6V3.6Z', '#454C52', edge()) + P('M.6 3Q5 .8 10.4 .8H24.6L26.4 2V5H10.4Q4.4 5.2 .6 3Z', '#8C959B', edge()) + L('M4.6 2.4Q7.4 1.7 10.8 1.7H24', '#C3CACD', .9, CAPS) + L('M10.6 1V4.9', '#4F585E', .8) + R(21.4, 2.4, 1.8, 1.6, '#23262A')),
  cauldron: (w, h) => fit(w, h, 28.8, 28.8, E(2, 14.4, 1.7, 3.6, 'none', `stroke="${INK}" stroke-width="1.6"`) + E(26.8, 14.4, 1.7, 3.6, 'none', `stroke="${INK}" stroke-width="1.6"`) + C(14.4, 14.4, 12.6, '#2B2E32', edge()) + C(14.4, 14.4, 11.3, 'none', rim('#5B6268', 1.4)) + C(14.4, 14.4, 10, '#14160F') + C(14.4, 14.8, 9.2, '#5C7B3C')
    + L('M8 13.4Q11 8.4 16.4 9.4T20.4 15.6Q18.6 19.8 14 19Q10.6 17.8 12.4 15', '#86A65A', 1.3, CAPS) + dots([[9.4, 18], [17.6, 20.4], [19.6, 11]], 1.4, '#A9C479') + dots([[12, 20.4], [16, 12.4], [8.4, 15.4]], .8, '#C6D89B') + L('M15 15.4L25.4 3', INK, 3, CAPS) + L('M15 15.4L25.4 3', WOOD_LIGHT, 1.8, CAPS)),
  alchemy: (w, h) => fit(w, h, 36, 18, L('M13.5 3.2Q20 1.4 21.6 9', '#A9BFC2', 2) + C(7, 12, 5, '#CFDEDC', edge()) + C(13.6, 5, 2.9, '#CFDEDC', edge()) + P('M5.4 2.4H8.6V8H5.4ZM20.2 8.6H23L26 16.6H17.2Z', '#CFDEDC', edge(.7)) + P('M2.7 11.2H11.3Q11.6 16.2 7 16.2T2.7 11.2Z', '#4E8A62') + P('M11.2 5H16Q15.8 7.6 13.6 7.6T11.2 5Z', '#8C4A78') + P('M19 12.4H24.2L25.4 16H17.9Z', '#B5622F')
    + P('M13.6 9.4Q16.2 14 13.6 14.4T13.6 9.4Z', '#F2A245') + boxes([[4.8, 1, 4.4, 1.9], [12, 14.2, 3.2, 2.6]], GOLD_DARK, edge(.5)) + R(27, 5, 8.4, 11.4, WOOD, edge(.7)) + L('M29 3V14M31.3 3V14M33.6 3V14', '#CFDEDC', 1.9, CAPS) + L('M29 8V14', '#A33A44', 1.8, CAPS) + L('M31.3 10V14', '#35507F', 1.8, CAPS) + L('M33.6 7V14', '#C59A3A', 1.8, CAPS) + L('M26.6 9.9H35.8', WOOD_DARK, 1.8)),
  computer: (w, h) => fit(w, h, 25.2, 16.2, R(10, 7.6, 5.2, 2.2, '#26292C', 'rx=".6"') + R(1.6, 0, 22, 8.6, '#17191B', `rx="1" ${edge()}`) + R(1.6, 0, 22, 1.5, '#4A4F54', 'rx=".7"') + R(2.8, 2.1, 19.6, 5.4, '#2F5D74') + R(3.8, 3, 9, 3.6, '#C9DCDF', soft('.85')) + L('M4.6 4.1H11.6M4.6 5.4H9.6', '#4F6E7B', .6) + R(14.2, 3, 7, 1.6, '#7FB0BE') + R(14.2, 5.2, 4.6, 1.4, '#E2B25A') + E(12.6, 9.6, 9, 1.6, '#9FD0DD', soft('.18'))
    + R(3.4, 10.8, 14, 4.8, '#3A3D41', `rx="1" ${edge(.7)}`) + L('M4.4 12.1H16.4M4.4 13.4H16.4', '#A7AEB2', .9, dashes('1 .6')) + L('M7.4 14.6H13.4', '#A7AEB2', .8) + E(20.8, 13.2, 1.7, 2.3, '#3A3D41', edge(.6)) + L('M20.8 11.2V12.8', '#A7AEB2', .6), true),

  // ---- Storage ----
  chest(w, h) {
    const lip = h * .7, band = Math.max(1.6, w * .09), cx = w / 2, bar = x => R(x, 0, band, h, '#4B4A48', edge(.4)) + dots([[x + band / 2, h * .12], [x + band / 2, h * .4], [x + band / 2, h * .85]], .6, STEEL);
    return R(0, 0, w, h, '#7C4B2C', `rx="3" ${edge()}`) + R(1, h * .2, w - 2, h * .26, '#A56C41', 'rx="2"') + L(d`M2 ${h * .3}H${w - 2}`, '#C48C58', 1) + L(d`M1 ${h * .13}H${w - 1}M1 ${h * .54}H${w - 1}`, '#55301A', .7) + R(0, lip, w, h - lip, '#5E371F', 'rx="1.5"') + L(d`M0 ${lip}H${w}`, INK, 1.3)
      + bar(w * .1) + bar(w * .9 - band) + R(cx - w * .1, lip - h * .1, w * .2, h * .34, GOLD, `rx="1" ${edge(.6)}`) + C(cx, lip + h * .04, Math.min(1.3, h * .07), INK) + L(d`M${cx} ${lip + h * .04}v${h * .11}`, INK, 1);
  },
  dresser(w, h, tone) {
    const top = h * .58, cols = Math.max(2, Math.round(w / 16)), cell = w / cols, tall = (h - top) / 2, s = Math.min(w / 46.8, h / 19.8), drawers = [], knobs = [];
    for (let i = 0; i < cols * 2; i++) { const x = i % cols * cell, y = top + Math.floor(i / cols) * tall; drawers.push([x + 1, y + .6, cell - 2, tall - 1.1]); knobs.push([x + cell / 2, y + tall / 2]); }
    return R(0, 0, w, h, WOOD_DARK, `rx="1.5" ${edge()}`) + R(0, 0, w, top, WOOD, edge(.5)) + R(w * .32, 0, w * .36, top, light(tone, .3)) + L(d`M${w * .32} 0V${top}M${w * .68} 0V${top}`, LINEN, 1, dashes('1 1')) + boxes(drawers, '#9C6843') + dots(knobs, .9 * s, '#E0C27A')
      + put(w * .15, h * .28, s, R(-4, -3, 8, 6, '#6B2A33', edge(.6)) + L('M-4 0H4M0 -.8V.8', GOLD, .9)) + put(w / 2, h * .28, s, C(0, 0, 3.4, '#D5CFC0', edge(.6)) + C(0, 0, 2.3, '#5E8757') + dots([[-1, -.6], [1.1, -.2], [0, 1.1]], .9, '#D79AA0')) + R(w * .78, h * .14, w * .14, h * .28, '#8FA9AE', rim(GOLD, 1.3));
  },
  displaycase(w, h, tone) {
    const s = Math.min(w / 43.2, h / 19.8), base = h * .82, y = h * .43;
    return R(0, 0, w, h, WOOD_DARK, `rx="1" ${edge()}`) + R(2, 2, w - 4, base - 2.5, mix(dark(tone, .3), '#6F97A3', .28)) + dots([[w * .19, y], [w * .81, y]], 4.4 * s, dark(tone, .55))
      + put(w * .19, y, s, P('M-3 1.8L-3.6 -2.4L-1.4 -.6L0 -3.2L1.4 -.6L3.6 -2.4L3 1.8Z', GOLD, edge(.5)) + dots([[-1.4, .8], [0, .8], [1.4, .8]], .5, '#A33A44')) + put(w * .5, y, s, L('M-6 0H1', '#D5DBDD', 1.8) + L('M1.6 -2.6V2.6M2 0H6', GOLD, 1.5, CAPS)) + put(w * .81, y, s, P('M0 -3.2L3 -.4L0 3.4L-3 -.4Z', '#5FA08C', edge(.5)) + P('M0 -3.2L1.2 -.4L0 3.4L-1.2 -.4Z', '#A8D3C3'))
      + P(d`M${w * .08} ${base}L${w * .2} 2H${w * .28}L${w * .16} ${base}ZM${w * .58} ${base}L${w * .7} 2H${w * .73}L${w * .61} ${base}Z`, '#E4F0F2', soft('.26')) + L(d`M2 2.4H${w - 2}M${w * .35} 2V${base}M${w * .65} 2V${base}`, WOOD, 1.2) + L(d`M1 ${base}H${w - 1}`, WOOD_LIGHT, 1.4) + C(w / 2, (h + base) / 2, .9 * s, GOLD);
  },
  weaponrack(w, h, tone, seed) {
    // Sword, axe, spear, mace and bow side by side: wood, steel and brass each go into one path.
    const s = h / 14.4, n = within(Math.floor(w / s / 9.6), 1, 12), step = w / s / n, first = hashOf(seed) % 5, wood = [], steel = [], brass = [], strings = [], middle = d`M0 7.6H${w / s}`;
    for (let i = 0; i < n; i++) {
      const x = num((i + .5) * step), kind = (first + i) % 5;
      if (kind === 0) { steel.push(`M${x} 14l-1.2 -2V5h2.4v7z`); brass.push(`M${x} 1v3.6m-2.8 0h5.6`); } else if (kind === 4) { wood.push(`M${num((i + .5) * step - 2)} 1q6 6.2 0 12.4`); strings.push(`M${num((i + .5) * step - 2)} 1v12.4`); } else wood.push(`M${x} 1.6v12`);
      if (kind === 1) steel.push(`M${x} 1.6q4.8 -1.8 4.6 2.4t-4.6 2.2q-4.8 1.8 -4.6 -2.4t4.6 -2.2z`);
      if (kind === 2) steel.push(`M${x} .3l2 3.5l-2 2.4l-2 -2.4z`);
      if (kind === 3) steel.push(`M${x} .3l1 1.3l1.9 .4l-.6 1.6l.6 1.6l-1.9 .4l-1 1.3l-1 -1.3l-1.9 -.4l.6 -1.6l-.6 -1.6l1.9 -.4z`);
    }
    return R(0, 0, w, h, WOOD_DARK, `rx="1.5" ${edge()}`) + R(1, 1, w - 2, h - 2, '#4A3020') + put(0, 0, s, L(strings.join(''), LINEN, .6) + rod(wood.join(''), '#C2925F', 1.5) + P(steel.join(''), '#C3CACD', edge(.6)) + rod(brass.join(''), GOLD, 1.3) + rod(middle, WOOD_LIGHT, 1.3, '')) + R(0, h * .88, w, h * .12, WOOD, 'rx=".8"');
  },
  armorstand: (w, h, tone) => fit(w, h, 23.4, 19.8, R(4.6, 16.2, 14.2, 3, WOOD_DARK, `rx="1" ${edge(.6)}`) + P('M5 7H18.4L16.8 15Q15.6 18.4 11.7 18.4T6.6 15Z', '#7F898F', edge()) + L('M11.7 9.6V18M7 14.6Q11.7 17 16.4 14.6', '#4F585E', .8) + E(4.4, 9, 3.9, 4.8, '#939DA3', edge()) + E(19, 9, 3.9, 4.8, '#939DA3', edge()) + L('M1.8 8Q4.4 5.4 7 7.4M1.6 10.4Q4.4 8 7.2 10M21.6 8Q19 5.4 16.4 7.4M21.8 10.4Q19 8 16.2 10', '#4F585E', .8)
    + C(11.7, 6.4, 4.7, '#A9B2B7', edge()) + rod('M11.7 1.2V6', tone, 1.8) + L('M8.2 8Q11.7 10.2 15.2 8', INK, 1.5) + L('M11.7 8.6V10.8', '#5F686D', .9) + L('M8.4 4.8Q9 3.4 10 2.9M7.4 10.6Q8.4 12.4 10 12', '#DDE3E4', .9, CAPS), true),
  coatrack: (w, h, tone) => fit(w, h, 19.8, 19.8, rod('M10.2 16L6 18.8M10.2 16L14.6 18.8M10.2 1.8V18', WOOD_LIGHT, 1.7) + rod('M10.2 5Q6.4 5.4 5.6 2.4M10.2 5Q14 5.4 15 2.4', GOLD, 1.1) + C(10.2, 1.8, 1.4, GOLD, edge(.5)) + P('M5.6 3.4L8.8 5.4L9.4 15.6Q5.4 17.2 1.4 15.4L2 5.6Z', tone, edge()) + L('M5.6 4.4V16M3.4 7.4L3 13', dark(tone, .4), .9) + L('M4 4.6L5.6 6.6L7.4 4.6', LINEN, 1, CAPS)
    + L('M13.6 5.6V13.6', '#A33A44', 2) + P('M12.4 4.6Q12 .8 15 .8T17.6 4.6Z', '#654A36', edge(.7)) + E(15, 4.8, 4.5, 1.5, '#4A3527', edge(.7)) + L('M12.5 3.6H17.5', '#A33A44', 1)),
  winerack(w, h) {
    const top = h * .24, tall = (h - top) / 2, n = Math.max(2, Math.round(w / Math.max(6, tall * 1.15))), step = w / n, r = Math.min(step, tall) * .36, red = [], green = [], caps = [];
    for (let row = 0; row < 2; row++) for (let i = 0; i < n; i++) { const at = [(i + .5) * step, top + (row + .5) * tall]; if ((i * 3 + row * 5) % 7 === 2) continue; ((i + row) % 3 ? red : green).push(at); caps.push(at); }
    return R(0, 0, w, h, '#2A1A10', `rx="1" ${edge()}`) + R(0, 0, w, top, WOOD, `rx="1" ${edge(.5)}`) + L(d`M2 ${top * .45}H${w - 2}`, WOOD_LIGHT, .8) + dots(red, r, '#5A2230') + dots(green, r, '#2F4A38') + dots(caps, r * .52, '#A8464F') + dots(caps.map(([x, y]) => [x - r * .16, y - r * .16]), r * .18, '#E0B4A4')
      + L(d`M0 ${top + tall}H${w}M0 ${h - .7}H${w}` + Array.from({ length: n + 1 }, (_, i) => d`M${within(i * step, .7, w - .7)} ${top}V${h}`).join(''), WOOD_LIGHT, 1.4);
  },
  sacks: (w, h) => fit(w, h, 32.4, 25.2, P('M11 3.6Q9.4 1.4 12.4 1L15.8 2.6L19.4 .8Q22 1.6 20.2 3.8Q26 6.4 24.4 12.4Q20 16.4 12 15Q5 12.6 7.4 7.4Q8.6 4.8 11 3.6Z', '#A3845A', edge()) + L('M11.6 4.4Q15.6 6 19.8 4.4', '#6A4F2E', 1.3) + L('M12.4 6.4Q10.6 9 11 12M18.8 6.4Q20.8 9 20.4 12', '#7D6340', .8)
    + E(8.8, 17.2, 8, 7.2, '#B99A6A', edge()) + E(8.8, 16, 5.6, 4.4, '#8A6E47') + E(8.8, 16, 4.8, 3.6, '#E0C27A') + dots([[6.4, 15.6], [8.6, 14.4], [10.6, 16], [8, 17.6], [11.4, 14.8]], .55, '#B08A3C')
    + P('M20.8 11.4Q19.6 9.2 22 9L24 10.4L26.2 9Q28.6 9.4 27.4 11.6Q32.6 14.6 31.2 20.4Q28.6 25 22.6 24.4Q16 23.6 16.2 18.4Q16.8 13.8 20.8 11.4Z', '#C4A677', edge()) + L('M21 12Q24 13.4 27.2 12', '#7B3F2C', 1.5) + L('M21.6 14Q19.4 17 20 21M26.8 14Q28.8 17 28 21', '#8F7348', .9)),
  basket: (w, h, tone) => fit(w, h, 18, 18, C(9, 9, 8.2, '#9C6E3C', edge()) + C(9, 9, 7, 'none', `${rim('#D0A068', 1.9)} ${dashes('2.1 1.3')}`) + C(9, 9, 5.5, '#4A3019', rim('#C08F55', .9)) + P('M4.6 9.4Q4.8 5.4 8 6T12.8 5.8Q14.6 9 12.6 12Q9.4 14.6 6 12.8Z', light(tone, .25), edge(.5)) + L('M7.6 12Q9 10.6 11.4 11.4', dark(tone, .3), .8) + rod('M.9 9Q9 4.4 17.1 9', '#C89458', 2, '') + L('M1.2 8.8Q9 4.2 16.8 8.8', '#7A5228', 2, dashes('.6 1.6'))),
  luggage(w, h, tone, seed) {
    const strap = Math.max(1.4, w * .09), low = h * .9, a = w * .16, b = w * .84 - strap, hide = ['#8B5A34', '#6E4030', '#5C5A3E'][hashOf(seed) % 3];
    return rod(d`M${w * .38} ${low}V${h - .8}H${w * .62}V${low}`, '#5A3520', 1.4, ROUND_ENDS, .8) + R(0, 0, w, low, hide, `rx="3" ${edge()}`) + R(1.8, 1.8, w - 3.6, low - 3.6, light(hide, .1), `rx="1.8" ${rim(light(hide, .4), .6)} ${dashes('1.4 1')}`) + P(d`M0 3Q0 0 3 0H${w * .12}L0 ${h * .2}ZM${w} 3Q${w} 0 ${w - 3} 0H${w * .88}L${w} ${h * .2}Z`, GOLD_DARK)
      + boxes([[a, 0, strap, low], [b, 0, strap, low]], '#3F2616') + boxes([[a - .7, h * .56, strap + 1.4, h * .16], [b - .7, h * .56, strap + 1.4, h * .16]], GOLD, edge(.4)) + put(w * .5, h * .4, Math.min(w / 25.2, h / 16.2), R(-3.6, -2.6, 6, 4, tone, edge(.4)) + L('M-2.6 -.6H1.4', PAPER, .9) + C(2.6, 1.4, 2, '#D9C08A', edge(.4)), -8);
  },
  fridge(w, h) {
    const top = h * .26, split = h * .52, s = Math.min(w, h) / 25.2, body = '#C3CBCC';
    return R(0, 0, w, h, body, `rx="2" ${edge()}`) + R(0, 0, w, top, '#8F999D', 'rx="2"') + L(d`M${w * .15} ${top * .4}H${w * .85}M${w * .15} ${top * .65}H${w * .85}`, '#6C767A', .8) + L(d`M0 ${top}H${w}M0 ${split}H${w}`, '#4B555A', 1.2) + R(1.2, top + 1, w * .06, h - top - 2.5, '#DCE2E1')
      + L(d`M${w * .86} ${top + h * .06}V${split - h * .06}M${w * .86} ${split + h * .06}V${h * .8}`, '#4B555A', 2.4 * s, CAPS) + L(d`M${w * .85} ${top + h * .07}V${split - h * .07}M${w * .85} ${split + h * .07}V${h * .78}`, '#E8ECEA', .8 * s, CAPS) + put(w * .34, h * .72, s, R(-4, -3, 6.4, 7, '#EAD98F', edge(.4)) + L('M-2.8 0H1.2M-2.8 1.8H.4', '#8A7432', .7) + C(-.8, -2.6, 1, '#A33A44') + R(4, -1.4, 3.6, 4.4, '#7FA6B5', edge(.4)) + C(5.8, -1, .8, '#2F6A4F'), -4);
  },
  washer(w, h, tone) {
    const bar = h * .24, r = Math.min(w * .36, h * .33), cx = w / 2, cy = bar + (h - bar) / 2;
    return R(0, 0, w, h, '#CDD0CD', `rx="2" ${edge()}`) + R(0, 0, w, bar, '#8F9A9E', 'rx="2"') + L(d`M0 ${bar}H${w}`, '#5F6A6E', .8) + C(w * .18, bar * .5, bar * .28, '#DDE1DE', edge(.5)) + R(w * .4, bar * .28, w * .28, bar * .44, '#1F3A40') + dots([[w * .78, bar * .5], [w * .89, bar * .5]], bar * .13, '#C2574A') + C(cx, cy, r, '#8E989C', edge(.8)) + C(cx, cy, r * .76, '#2C4A56', rim('#DDE3E2', .8))
      + put(cx, cy, r / 8, P('M-5.3 .8Q-1.6 -2.4 .8 .8T5.3 .5Q4 5.6 0 5.6T-5.3 .8Z', light(tone, .2)) + L('M-3.2 2.7Q0 .8 3.2 3.2', LINEN, 1.4, CAPS) + L('M-4 -1.6Q-3.2 -4.4 0 -4.5', '#D3E6EA', 1.1, CAPS) + R(6.2, -1.8, 2.4, 3.6, '#4B555A'));
  },

  // ---- Light and decoration ----
  lamp: (w, h) => fit(w, h, 16.2, 16.2, C(8.1, 7.4, 8.1, GLOW, soft('.3')) + rod('M8.1 9V13', GOLD, 1.4) + E(8.1, 13.8, 3.8, 1.7, GOLD, edge(.7)) + P('M5.2 2.4H11L14.4 9.2Q8.1 11.8 1.8 9.2Z', '#E3BC72', edge(.8)) + P('M6.8 2.4H9.4L10.6 10.3Q8.1 10.8 5.6 10.3Z', '#F6E2A8') + E(8.1, 2.4, 2.9, 1.1, '#FBEBC0', rim('#8C6A35'))),
  candles: (w, h) => fit(w, h, 14.4, 14.4, rod('M2.6 8.6Q2.8 11 7.2 11T11.8 8.6M7.2 7.6V13', GOLD, 1.2) + E(7.2, 13, 3.2, 1.1, GOLD, edge(.6)) + L('M1.2 8.4H4M5.8 7.4H8.6M10.4 8.4H13.2', GOLD_DARK, 1.2, CAPS) + L('M2.6 5V8M7.2 4V7M11.8 5V8', '#EFE3C6', 2) + flames([[2.6, 3.6], [7.2, 2.6], [11.8, 3.6]], 1.15)),
  brazier: (w, h) => fit(w, h, 25.2, 25.2, C(12.6, 12.6, 12.6, EMBER, soft('.18')) + L('M12.6 12.6V1M12.6 12.6L2.8 19M12.6 12.6L22.4 19', INK, 3, CAPS) + C(12.6, 12.6, 9.8, '#3A3836', edge()) + C(12.6, 12.6, 8.8, 'none', rim('#6B6661', 1.2)) + C(12.6, 12.6, 7.4, '#2A130B') + dots([[8.4, 10], [15.8, 8.8], [17.4, 13.6], [13.4, 17.4], [8.6, 15.4]], 1.9, '#A33F1D')
    + P('M7.4 14.6Q6.6 10.4 9.8 8Q9.8 10 11.2 9.8Q11.4 6.8 14.2 5Q13.8 8 16 9.4Q18.8 12 17.4 15.4Q15.6 18.6 12.4 18.4T7.4 14.6Z', EMBER) + P('M9.6 14.6Q9.6 12 11.6 11.4Q12.6 9.8 13.6 9Q13.8 11 15 12Q16 14 15 15.6T12.4 17Q10.2 16.6 9.6 14.6Z', '#F6B04E') + E(12.5, 14.8, 1.5, 1.9, '#FBEBC0')),
  mirror(w, h) {
    const cx = w / 2, rx = Math.min(h * .45, w * .2);
    return P(d`M${cx - w * .16} 1.6Q${cx} ${-h * .12} ${cx + w * .16} 1.6Z`, GOLD, edge(.5)) + R(0, h * .08, w, h * .92, GOLD, `rx="${num(rx)}" ${edge(.8)}`) + R(1, h * .08, w - 2, h * .14, GOLD_DARK, `rx="${num(h * .07)}"`) + R(w * .09, h * .27, w * .82, h * .57, '#9DBFCA', `rx="${num(rx * .6)}" stroke="${GOLD_DARK}" stroke-width=".7"`)
      + P(d`M${w * .2} ${h * .82}L${w * .32} ${h * .3}H${w * .46}L${w * .34} ${h * .82}ZM${w * .56} ${h * .82}L${w * .68} ${h * .3}H${w * .73}L${w * .61} ${h * .82}Z`, '#E4F0F2', soft('.75'));
  },
  screen(w, h, tone) {
    // Panels fold to and fro; at() finds a place on one of them.
    const n = Math.max(3, Math.round(w / 15)), step = w / n, fall = h * .56, y = i => i % 2 ? h * .4 : h * .04, at = (i, u, v) => [(i + u) * step, y(i) + (y(i + 1) - y(i)) * u + fall * v], all = Array.from({ length: n }, (_, i) => i);
    const spots = (i, list) => list.map(([u, v]) => at(i, u, v).map(num).join(' ')), panels = odd => all.filter(i => i % 2 === odd).map(i => `M${spots(i, [[0, 0], [1, 0], [1, 1], [0, 1]]).join('L')}z`).join(''), ridge = all.concat(n).map(i => `${i ? 'L' : 'M'}${num(i * step)} ${num(y(i))}`).join('');
    const blossoms = side => all.flatMap(i => (side ? [[.4, .5], [.82, .28]] : [[.62, .32], [.56, .68]]).map(([u, v]) => at(i, u, v))), size = Math.max(.6, h * .08);
    return P(panels(0), '#DCCDA8', rim(WOOD_DARK, 1.1)) + P(panels(1), '#C4B28A', rim(WOOD_DARK, 1.1)) + L(all.map(i => { const [a, b, c, e] = spots(i, [[.14, .9], [.42, .66], [.46, .42], [.86, .24]]); return `M${a}Q${b} ${c}T${e}`; }).join(''), '#6A4A30', .8) + dots(blossoms(0), size, tone) + dots(blossoms(1), size, light(tone, .25)) + rod(ridge, WOOD, 1.7, ROUND_ENDS);
  },
  curtain(w, h, tone) {
    const half = w * .44, n = Math.max(3, Math.round(half / 4.6)), step = half / n, hem = h * .86, folds = at => [0, w - half].map(x => Array.from({ length: n }, (_, i) => d`M${x + (i + (x ? 1 - at : at)) * step} 2V${hem}`).join('')).join('');
    const cloth = x => `${d`M${x + half} 1.4V${hem}`}${d`q${-step / 2} ${h * .16} ${-step} 0`.repeat(n)}V1.4z`;
    return R(half, 1.6, w - 2 * half, h * .5, INK, soft('.25')) + P(cloth(0) + cloth(w - half), tone, edge(.7)) + L(folds(.3), dark(tone, .38), Math.max(.8, step * .26)) + L(folds(.7), light(tone, .25), Math.max(.5, step * .16)) + L(d`M1 ${h * .62}Q${half * .6} ${h * .78} ${half} ${h * .56}M${w - 1} ${h * .62}Q${w - half * .6} ${h * .78} ${w - half} ${h * .56}`, GOLD, 1.1)
      + rod(d`M1 1.4H${w - 1}`, WOOD_LIGHT, 1.5) + dots([[1.3, 1.4], [w - 1.3, 1.4]], 1.3, GOLD);
  },
  statue(w, h) {
    const m = Math.min(w, h) * .08;
    return R(0, 0, w, h, '#7D776E', `rx="1" ${edge()}`) + R(m, m, w - m * 2, h - m * 2, '#97907F', rim('#5F5A52')) + L(d`M${m} ${h - m}V${m}H${w - m}`, STONE_LIGHT, .8)
      + fit(w, h, 25.2, 25.2, E(13.8, 15.6, 9.4, 6.8, '#000', soft('.28')) + P('M3.4 16.4Q4 11.4 12.6 11.2T21.8 16.4Q19.4 21.4 12.6 21.4T3.4 16.4Z', '#C6C0B3', edge()) + L('M6 13.6Q11 15.4 13.6 21M9 12.4Q15 14.6 18.4 19.4M5 17.4Q7.6 18.4 9 20.6', '#8F887B', 1) + P('M7.6 8.6Q7.4 3 12.6 3T17.6 8.6Q17.2 14.8 12.6 14.8T7.6 8.6Z', '#DAD5C9', edge()) + L('M8 8Q8.4 3.8 12.6 3.8T17.2 8', '#A79F90', 2.4, dashes('1.5 .5')) + L('M9.6 9.6H11.4M13.8 9.6H15.6M12.6 9.6V12M11.4 13.2H13.8', '#7D766A', .8, CAPS));
  },
  sconce(w, h) {
    const cx = w / 2;
    return C(cx, h * .55, w * .62, GLOW, soft('.22')) + C(cx, h * .5, w * .38, GLOW, soft('.3')) + R(cx - w * .2, 0, w * .4, h * .26, GOLD_DARK, `rx="1" ${edge(.7)}`) + L(d`M${cx} ${h * .24}V${h * .86}M${cx - w * .26} ${h * .8}H${cx + w * .26}`, GOLD, 1.6, CAPS) + P(d`M${cx} ${h * .16}Q${cx + w * .2} ${h * .5} ${cx} ${h * .76}Q${cx - w * .2} ${h * .5} ${cx} ${h * .16}Z`, EMBER, edge(.5)) + E(cx, h * .56, w * .06, h * .14, '#FFF1C4');
  },
  wallshelf(w, h) {
    const n = Math.max(2, Math.round(w / 9)), step = w / n, r = Math.min(step * .36, h * .36), at = Array.from({ length: n }, (_, i) => [(i + .5) * step, h * .36 + r]), of = kind => at.filter((_, i) => i % 3 === kind);
    return R(0, 0, w, h * .36, WOOD, `rx="1" ${edge()}`) + L(d`M1.6 ${h * .13}H${w - 1.6}`, WOOD_LIGHT, .8) + dots(at, r + .5, INK) + dots(of(0), r, '#B0703C') + dots(of(1), r * .86, STEEL) + dots(of(2), r, GOLD_DARK) + dots(at, r * .5, INK, 'stroke-opacity=".28"');
  },
  painting(w, h, tone, seed) {
    const x = Math.max(1.4, w * .06), y = h * .3, iw = w - 2 * x, ih = h * .52, at = (a, b) => d`${x + iw * a} ${y + ih * b}`;
    const scenes = [
      () => R(x, y, iw, ih, '#A9C3C6') + P(`M${at(0, .7)}L${at(.22, .2)}L${at(.4, .62)}L${at(.6, .1)}L${at(1, .7)}V${num(y + ih)}H${num(x)}Z`, '#5F7480') + P(`M${at(0, .8)}Q${at(.4, .5)} ${at(1, .8)}V${num(y + ih)}H${num(x)}Z`, '#5E7A4C') + C(x + iw * .82, y + ih * .3, ih * .14, '#E9C46A'),
      () => R(x, y, iw, ih, '#D8B98A') + R(x, y + ih * .55, iw, ih * .45, '#3F6476') + P(`M${at(.42, .72)}H${num(x + iw * .66)}L${at(.62, .9)}H${num(x + iw * .46)}ZM${at(.53, .66)}V${num(y + ih * .08)}L${at(.68, .62)}Z`, '#4A2F1D') + C(x + iw * .2, y + ih * .5, ih * .2, '#E8894A'),
      () => R(x, y, iw, ih, '#3A2C24') + P(`M${at(.34, 1)}Q${at(.36, .62)} ${at(.5, .62)}T${at(.66, 1)}Z`, tone) + E(x + iw * .5, y + ih * .4, ih * .22, ih * .3, '#D3A17F') + R(x + iw * .08, y + ih * .1, iw * .1, ih * .8, '#5C4634') + R(x + iw * .82, y + ih * .1, iw * .1, ih * .8, '#5C4634'),
    ];
    return R(0, 0, w, h, GOLD, `rx=".8" ${edge(.8)}`) + R(0, 0, w, h * .18, GOLD_DARK, 'rx=".6"') + scenes[hashOf(seed) % 3]() + R(x, y, iw, ih, 'none', `stroke="${GOLD_DARK}" stroke-width=".7"`);
  },
  banner(w, h, tone) {
    const cx = w / 2, s = h / 7.2;
    return P(d`M${w * .07} ${h * .16}H${w * .93}V${h * .82}L${w * .82} ${h}L${w * .7} ${h * .78}L${cx} ${h * .94}L${w * .3} ${h * .78}L${w * .18} ${h}L${w * .07} ${h * .82}Z`, tone, edge(.7)) + L(d`M${w * .12} ${h * .2}V${h * .82}M${w * .88} ${h * .2}V${h * .82}`, GOLD, .9) + L(d`M${w * .3} ${h * .3}V${h * .76}M${w * .7} ${h * .3}V${h * .76}`, dark(tone, .3), 1)
      + put(cx, h * .52, s, P('M-2.3 -2H2.3V.2Q2 1.9 0 2.6Q-2 1.9 -2.3 .2Z', GOLD, edge(.4)) + L('M0 -1.8V2M-1.9 -.2H1.9', dark(tone, .3), .7)) + L(d`M1 ${h * .13}H${w - 1}`, INK, h * .28, CAPS) + L(d`M1 ${h * .12}H${w - 1}`, WOOD_LIGHT, h * .15, CAPS) + dots([[1.2, h * .13], [w - 1.2, h * .13]], h * .16, GOLD);
  },
  vase: (w, h) => fit(w, h, 14.4, 14.4, rod('M5 4.4Q1.4 3.4 2.2 7.4M9.4 4.4Q13 3.4 12.2 7.4', '#D8D2C4', 1) + P('M5.4 2.4V4.6Q1.4 6.2 1.8 9Q2.6 13.8 7.2 13.8T12.6 9Q13 6.2 9 4.6V2.4Z', '#D8D2C4', edge()) + L('M2.2 8.2Q7.2 10.4 12.2 8.2', '#3F5F86', 2.4, dashes('1.6 .7')) + L('M3.4 11.4Q7.2 13 11 11.4M3 6.6Q7.2 8.2 11.4 6.6', '#3F5F86', .7) + E(7.2, 2.3, 3, 1.4, '#E6E0D3', edge(.7)) + E(7.2, 2.4, 1.9, .8, '#2A211B') + L('M3.6 7.4Q3.2 9.6 4.4 11.4', '#F4F0E6', 1, CAPS)),
  clock(w, h) {
    const cx = w / 2, r = Math.min(w * .3, h * .36), cy = h * .56, tick = Math.max(.6, r * .16);
    return R(0, 0, w, h, WOOD_DARK, `rx="1" ${edge()}`) + P(d`M0 ${h * .24}V${h * .1}Q${cx * .5} ${h * .16} ${cx} 0Q${cx * 1.5} ${h * .16} ${w} ${h * .1}V${h * .24}Z`, WOOD, edge(.6)) + R(1.4, h * .26, w * .1, h * .7, WOOD) + R(w * .9 - 1.4, h * .26, w * .1, h * .7, WOOD) + C(cx, cy, r + 1, GOLD, edge(.6)) + C(cx, cy, r, '#EFE6D2')
      + C(cx, cy, r * .8, 'none', `stroke="#4A3A2C" stroke-width="${num(tick)}" ${dashes(`.5 ${num(r * .8 * Math.PI / 6 - .5)}`)}`) + L(d`M${cx} ${cy}V${cy - r * .62}M${cx} ${cy}L${cx + r * .42} ${cy + r * .22}`, INK, Math.max(.7, r * .16), CAPS) + dots([[w * .13, h * .13], [w * .87, h * .13], [cx, h * .12]], .9, GOLD);
  },
  globe: (w, h) => fit(w, h, 19.8, 19.8, dots([[3.2, 3.2], [16.6, 3.2], [3.2, 16.6], [16.6, 16.6]], 1.7, WOOD_DARK) + C(9.9, 9.9, 9, WOOD, edge()) + C(9.9, 9.9, 7.6, '#41697F', rim(GOLD, 1.3)) + P('M4.2 6.6Q5.6 3.8 8.8 4Q10.6 5 9 6.8Q9.4 8.8 7.4 9.6Q8.6 12 6.8 13.8Q4.6 11.8 5 9.8Q3.6 8.6 4.2 6.6ZM12 5.4Q14.6 5 15.8 7.8Q16.8 10.4 14.8 11.8Q14 14.2 12.6 13.4Q12.8 10.8 11.2 9.8Q10.6 7 12 5.4ZM8.8 15Q10.4 14 12 15.2Q10.6 16.6 8.8 16Z', '#8D9A5C', rim('#5C6B38', .5))
    + L('M3 9.9Q9.9 12.8 16.8 9.9M9.9 2.9Q7.6 9.9 9.9 16.9M9.9 2.9Q16.4 9.9 9.9 16.9', '#D3DEDC', .4) + dots([[9.9, 1.6], [9.9, 18.2]], 1.3, GOLD) + E(6.8, 5.4, 1.9, 1.1, '#E4F0F2', soft('.5'))),
  trophy: (w, h) => fit(w, h, 21.6, 14.4, P('M5.4 .6H16.2V7Q15.4 11 10.8 12.6Q6.2 11 5.4 7Z', WOOD_LIGHT, edge()) + L('M5.4 1H16.2', WOOD_DARK, 1.4) + rod('M9.4 5Q4 6 1.6 .8M5 4.8Q2 6 .8 4.4M7 5.4Q4.8 3.6 5 1.2M12.2 5Q17.6 6 20 .8M16.6 4.8Q19.6 6 20.8 4.4M14.6 5.4Q16.8 3.6 16.6 1.2', '#D9C49A', 1.2, CAPS, .8) + P('M9.2 6.4L5.8 6.8L8.6 8.6ZM12.4 6.4L15.8 6.8L13 8.6Z', '#6B452C', edge(.4))
    + P('M8.4 5.2Q10.8 3.6 13.2 5.2L12.8 9.6Q12.8 13.8 10.8 13.8T8.8 9.6Z', '#8F6240', edge(.7)) + E(10.8, 12, 1.5, 1.6, '#C7A27C') + E(10.8, 12.9, .9, .6, INK) + dots([[9.4, 8], [12.2, 8]], .55, INK), true),
  television(w, h) {
    const x = Math.max(1.2, w * .03), y = h * .28, iw = w - 2 * x, ih = h * .52;
    return dots([[w * .22, h - .9], [w * .78, h - .9]], 1.1, INK) + R(0, 0, w, h * .92, '#17191B', `rx="1" ${edge()}`) + R(0, 0, w, h * .16, '#4A4F54', 'rx=".7"') + R(x, y, iw, ih, '#3B7186') + P(d`M${x} ${y + ih}V${y + ih * .66}Q${x + iw * .3} ${y + ih * .3} ${x + iw * .52} ${y + ih * .7}T${x + iw} ${y + ih * .54}V${y + ih}Z`, '#27493F') + C(x + iw * .76, y + ih * .28, ih * .17, '#E9C98A') + P(d`M${x + iw * .06} ${y + ih}L${x + iw * .16} ${y}H${x + iw * .24}L${x + iw * .14} ${y + ih}Z`, '#DCEBEE', soft('.35')) + C(w / 2, h * .86, .45, '#C2574A');
  },
  harp: (w, h) => fit(w, h, 32.4, 21.6, L('M9 5.4V18.6M11.8 6V17M14.6 6.6V15.4M17.4 6.6V13.6M20.2 6V11.8M23 5V10', '#F0E4C4', .8) + rod('M5 19.4L28.4 6', '#A8672F', 4, CAPS, 1.4) + L('M6.4 17.6L27 5.8', '#D29A58', .9, CAPS) + rod('M5.4 18.6V3.4Q9 7 14.6 5.4T28 4.6', GOLD, 2.6, ROUND_ENDS, 1.4) + C(5.2, 3, 2.3, '#E0C27A', edge(.7)) + C(5.2, 3, .9, GOLD_DARK) + C(28.6, 5, 2, '#E0C27A', edge(.6)) + P('M2.4 18.4H9.4V20.8H2.4Z', GOLD_DARK, edge(.6)) + dots([[11, 6], [14.6, 5.4], [18.4, 5], [22, 4.8]], .5, GOLD_DARK)),

  // ---- Parts of the room ----
  pillar: (w, h) => R(0, 0, w, h, '#8E887E', `rx="1" ${edge()}`) + R(1.4, 1.4, w - 2.8, h - 2.8, '#A39C90', rim('#6A645B', .6)) + fit(w, h, 21.6, 21.6, C(11.6, 12, 9, '#000', soft('.3')) + C(10.8, 10.8, 8.9, '#C9C3B6', edge()) + C(10.8, 10.8, 7.7, 'none', `${rim('#7F796D', 1.5)} ${dashes('2.2 1.02')}`) + C(10.8, 10.8, 5.6, '#D6D1C5', rim('#9A9387', .6)) + L('M6.6 8.4Q8 6.2 10.8 6', '#EAE6DC', 1.2, CAPS)),
  fountain(w, h) {
    // Eight jets fall from the middle into the wide basin.
    const spray = Array.from({ length: 8 }, (_, i) => i * Math.PI / 4 + .2).map(a => [Math.cos(a), Math.sin(a)]);
    return fit(w, h, 64.8, 64.8, C(32.4, 32.4, 32, STONE, edge()) + C(32.4, 32.4, 29, 'none', rim(STONE_LIGHT, 5)) + C(32.4, 32.4, 29, 'none', `${rim('#6A645B', 5.6)} ${dashes('.8 10.58')}`) + C(32.4, 32.4, 25.8, '#4F8796', rim('#4B463F', 1)) + C(32.4, 32.4, 21.6, '#67A2AF') + C(32.4, 32.4, 23.6, 'none', `${rim('#A9D2D8', .9)} ${dashes('9 7 4 11')}`) + dots([[14, 24], [20, 47], [46, 49], [50, 22]], .9, GOLD)
      + E(34, 34.6, 14, 13.6, '#1C3A42', soft('.3')) + C(32.4, 32.4, 13, '#A39C90', edge()) + C(32.4, 32.4, 10.6, '#7DB4BF', rim('#6A645B')) + C(32.4, 32.4, 5, STONE_LIGHT, edge(.8)) + L(spray.map(([x, y]) => d`M${32.4 + 3 * x} ${32.4 + 3 * y}Q${30.8 + 12 * x} ${29.4 + 12 * y} ${32.4 + 17 * x} ${32.4 + 17 * y}`).join(''), '#D9ECEE', 1.4, CAPS) + dots(spray.map(([x, y]) => [32.4 + 18 * x, 32.4 + 18 * y]), 1.5, '#E4F3F4') + C(32.4, 32.4, 2.6, '#E4F3F4'));
  },
  pool(w, h) {
    const m = Math.min(w, h), kerb = within(m * .075, 2.5, 9), tread = m * .068, deep = i => R(kerb * i, kerb * i, w - 2 * kerb * i, h - 2 * kerb * i, ['', '#5FA3B2', '#4A8FA3', '#3C7D94'][Math.round(i)], `rx="${num(kerb * .5 * i)}"${i === 1 ? ` ${rim('#3B5F68', 1.1)}` : ''}`);
    return R(0, 0, w, h, '#B5AEA2', `rx="${num(kerb)}" ${edge()}`) + R(kerb / 2, kerb / 2, w - kerb, h - kerb, 'none', `rx="${num(kerb / 2)}" ${rim('#7A7469', kerb)} ${dashes(`.8 ${num(kerb * 1.6)}`)}`) + deep(1) + deep(2.1) + deep(3.4) + R(kerb, kerb, w - 2 * kerb, Math.max(1, kerb * .5), '#1F4753', soft('.45'))
      + [3, 2, 1].map(i => R(w - kerb - tread * i, h - kerb - m * .4, tread * i, m * .4, ['#A5CDD3', '#86BAC4', '#6CABB9'][i - 1], rim('#3B5F68', .6))).join('')
      + L([[.1, .26], [.42, .2], [.66, .36], [.22, .5], [.5, .62], [.12, .78], [.38, .86]].map(([x, y]) => d`M${w * x} ${h * y}q${w * .03} ${-m * .035} ${w * .06} 0t${w * .06} 0t${w * .06} 0`).join(''), '#BFE0E4', 1.1, `${CAPS} stroke-opacity=".7"`);
  },
  bars(w, h) {
    // The rods are the dashes of one thick line.
    const n = Math.max(3, Math.round(w / 6)), step = w / n, thick = Math.min(2.2, step * .36), a = Math.round(n * .36) * step, b = Math.round(n * .66) * step, rods = (color, width) => L(d`M${step / 2 - width / 2} ${h / 2}H${w}`, color, h * .72, dashes(`${num(width)} ${num(step - width)}`));
    return rod(d`M0 ${h * .86}H${w}`, '#4B5157', h * .16, '') + rods(INK, thick + .9) + rods('#7B848A', thick) + rods('#B4BCC0', thick * .3) + rod(d`M0 ${h * .14}H${w}`, '#646C72', h * .18, '') + rod(d`M${thick} .4V${h - .4}M${a} .4V${h - .4}M${b} .4V${h - .4}M${w - thick} .4V${h - .4}`, '#565D63', thick + .7, '') + R(b - step * .95, h * .32, step * .9, h * .38, GOLD_DARK, edge(.6)) + C(b - step * .5, h * .48, h * .06, INK);
  },
  ladder(w, h) {
    const wide = Math.min(w, h * 2.4), x = (w - wide) / 2, a = wide * .2, rail = within(wide * .12, 1.2, 4.5), sides = d`M${x + a} .6L${x + rail / 2} ${h - rail / 2}M${x + wide - a} .6L${x + wide - rail / 2} ${h - rail / 2}`;
    const rungs = [.12, .37, .62, .87].map(t => { const inset = a + (rail / 2 - a) * t; return d`M${x + inset} ${h * t}H${x + wide - inset}`; }).join('');
    return rod(rungs, '#C2925F', rail * .5, '') + rod(sides, WOOD_LIGHT, rail) + L(sides, '#C79A6A', rail * .3, CAPS);
  },
  toilet: (w, h) => fit(w, h, 19.8, 27, E(9.9, 16.8, 8.4, 9.6, '#C6C2B8', edge()) + E(9.9, 16.4, 7.4, 8.6, '#E4E1D8', rim('#9A958A')) + E(9.9, 17, 4.9, 6.2, '#8B9599', edge(.6)) + E(9.9, 17.6, 3.7, 4.6, '#A9CCD4') + E(8.8, 15.8, 1.2, .8, '#E4F3F4') + R(1.4, 0, 17, 7.6, '#DAD6CC', `rx="1.8" ${edge()}`) + R(1.4, 5.6, 17, 2, '#B5B0A5', 'rx="1"') + E(9.9, 2.9, 2.2, 1.4, '#AEB6B9', edge(.5)) + dots([[6.4, 8.6], [13.4, 8.6]], .9, '#8E989C'), true),
  cage(w, h) {
    const bars = to => to.map(x => d`M16.2 3.6Q${16.2 + 13 * x} 4.6 ${16.2 + 13 * x} 13V${26.6 + 4.4 * Math.sqrt(1 - x * x)}`).join('');
    return fit(w, h, 32.4, 32.4, E(16.2, 26.8, 14, 5, '#5B4A32', edge()) + E(16.2, 26.2, 12.4, 3.8, '#B89A5C') + L('M8 26l4 1M20 24.6l3 1.4M13 28.4l4 -1M22 28l2 -1', '#8A6E38', .9) + L('M16.2 3.6Q8 5 8 13V22.8M16.2 3.6Q24.4 5 24.4 13V22.8M16.2 4V22.4', '#5F676C') + rod(bars([-1, -.72, -.28, .28, .72, 1]), '#A3ACB0', 1.1, '', .9)
      + E(16.2, 13, 13, 3.4, 'none', rim(INK, 2)) + E(16.2, 13, 13, 3.4, 'none', rim('#A3ACB0', 1.1)) + C(16.2, 2, 1.5, 'none', rim(GOLD, 1.1)) + C(16.2, 4, 1.5, GOLD, edge(.5)));
  },
  dummy: (w, h) => fit(w, h, 21.6, 21.6, rod('M5 20H16.6M10.8 15V20', WOOD_LIGHT, 1.6) + rod('M1 9.4H20.6', WOOD_LIGHT, 2.4) + E(10.8, 12.4, 6.2, 7, '#C6A468', edge()) + L('M6 8.6L15.6 11.4M5 13.4L15.4 17M7 17.4L9 19', '#8C6D3A', .8) + C(10.8, 13, 3.9, '#E7DCC4', edge(.5)) + C(10.8, 13, 2.8, 'none', rim('#A33A44', 1.2)) + C(10.8, 13, 1, '#A33A44') + L('M2 8V11M19.6 8V11M1 7.6L.4 6M1 11L.2 12.8M20.6 7.6L21.2 6M20.6 11L21.4 12.8', '#D9C08A', 1.2)
    + C(10.8, 4.8, 4.2, '#D2B27A', edge()) + L('M7.6 7.4Q10.8 9.6 14 7.4', '#6A4F2E', 1.4) + L('M8.6 3.6l1.4 1.4m0 -1.4l-1.4 1.4M11.6 3.6l1.4 1.4m0 -1.4l-1.4 1.4', INK, .7)),

  // ---- Things people leave about ----
  books(w, h, tone, seed) {
    const colors = ['#8C3B3B', '#35507F', '#2F6A4F', '#8A7432', '#64407A', '#3B6C7C'], at = hashOf(seed) % 6;
    const book = (x, y, bw, bh, pick, turn, mark = '') => { const fill = colors[(at + pick) % 6]; return put(x, y, 1, R(-bw / 2, -bh / 2 + 1.4, bw, bh, '#D8CBAE', edge(.6)) + R(-bw / 2, -bh / 2, bw, bh - .2, fill, edge(.6)) + L(d`M${1 - bw / 2} ${-bh / 2}v${bh - .2}`, dark(fill, .3), 1.7) + mark, turn); };
    return fit(w, h, 16.2, 14.4, book(7.6, 7.4, 12.6, 9.6, 0, -9) + book(8.6, 6.6, 11, 8, 2, 14) + book(8, 5.8, 9.4, 6.8, 5, -4, R(-1.4, -1.8, 4.4, 2.2, GOLD)));
  },
  papers: (w, h) => fit(w, h, 18, 14.4, put(6.2, 7.6, 1, R(-4.6, -5.6, 9.2, 11.2, '#DDD2B8', edge(.5)) + L('M-3 -3.4H3M-3 -1.4H2.4M-3 .6H3M-3 2.6H1', '#8A7B66', .6), -16) + put(10.4, 7.4, 1, R(-4.6, -5.6, 9.2, 11.2, PAPER, edge(.6)) + L('M-3.2 -3.8H1M-3.2 -1.8H3.2M-3.2 0H2.8M-3.2 1.8H3.2', '#6E6150', .6) + C(2.2, 3.8, 1.3, '#A33A44', edge(.3)), 9) + C(15.6, 11.6, 2.1, '#2A2D33', edge(.6)) + C(15.6, 11.6, 1.1, '#0F1220') + P('M15.4 11.4Q13.4 5 16.6 .8Q18.4 5 15.8 11.4Z', '#CFC6B2', edge(.5)) + L('M15.6 11.2Q15.6 5.4 16.6 1.6', '#8A7B66', .5)),
  dishes: (w, h) => fit(w, h, 19.8, 14.4, C(7.6, 7.4, 6.3, '#E3DED1', edge()) + C(7.6, 7.4, 4.4, '#F0ECE1', rim('#7F95A3')) + P('M4.6 7.6Q4.6 4.6 7.8 5T10.4 8.2Q8.4 10.6 6.2 9.8Z', '#B5763F', edge(.4)) + dots([[9.4, 5.4], [10.4, 6.6], [6, 9.8]], .9, '#6F8F4C') + C(16.2, 4.4, 3, '#D8D2C4', edge(.7)) + C(16.2, 4.4, 2, '#8C5326') + L('M18.9 5.6Q20 7 18 7.2', '#D8D2C4', 1) + L('M15.2 9V13.6M17.8 11V13.6', '#C3CACD', 1, CAPS) + L('M17.8 9V11', '#C3CACD', 1.9)),
  bottles(w, h, tone, seed) {
    const glass = ['#3F6B4A', '#8C5326', '#5A2230', '#3B6C7C'], at = hashOf(seed) % 4, bottle = (x, y, size, fill) => put(x, y, size, P('M-1 -5.6H1V-3Q2.6 -2.2 2.6 -.4V4.4Q2.6 5.6 0 5.6T-2.6 4.4V-.4Q-2.6 -2.2 -1 -3Z', fill, edge(.6)) + R(-2.4, .4, 4.8, 2.9, '#E3D6B5') + L('M-1.5 -1.4V-.4', light(fill, .6), .8, CAPS));
    return fit(w, h, 14.4, 12.6, bottle(7.8, 6.6, .88, glass[at]) + bottle(3.2, 7.4, .82, glass[(at + 1) % 4]) + C(11.6, 9.2, 2.5, '#A9C6CF', edge(.6)) + C(11.6, 9.3, 1.7, glass[(at + 2) % 4]) + boxes([[6.8, .8, 2, 1.5], [2.3, 2, 1.8, 1.4], [10.6, 5.2, 2, 2.2]], '#C79A6A', edge(.4)));
  },
  clothes: (w, h, tone) => fit(w, h, 23.4, 18, P('M2 10.4Q6 8 10 11Q15 9.4 21.6 12.6Q22.6 15 20 15.6Q13 14.6 11.4 17Q5 17.6 2.6 14.6Z', '#4A4F5C', edge(.7)) + L('M5 12Q9 13 11.6 16M13 12Q17 12.4 20 14.4', '#2C3038', .8) + P('M7.6 2.4L10 1.2Q11.8 3 13.8 1.4L16.4 2.4L21.4 6.4L18.8 9.6L16.6 8L17 13.8Q12 15.4 7.8 13.4L7.6 8L4.4 10.2L1.4 7.2Z', tone, edge()) + L('M10 1.2Q11.8 4.4 13.8 1.4', LINEN, 1.1) + L('M11.8 3.4L11.6 13.6M8.6 6Q9.6 9 8.8 12.4M15.4 6Q14.2 9.4 15.4 13', dark(tone, .35), .8) + L('M4 7.4L7.2 4.8M10 5Q9.4 7 10 8.6', light(tone, .3), .9, CAPS) + dots([[12.6, 6], [12.6, 8.6], [12.6, 11.2]], .5, GOLD)),
  weapon: (w, h) => fit(w, h, 36, 9, P('M.6 4.5L4 2.9H26V6.1H4Z', '#C3CACD', edge(.8)) + L('M4 4.5H25', '#7C868B', .9) + L('M4 3.5H25', '#E4E9E9', .6) + L('M26.6 .9V8.1', INK, 3, CAPS) + L('M26.6 .9V8.1', GOLD, 1.9, CAPS) + R(27.6, 3.2, 5.4, 2.6, LEATHER, edge(.6)) + L('M28.6 3.2L29.6 5.8M30.6 3.2L31.6 5.8', '#3F2616', .8) + C(34.1, 4.5, 1.7, GOLD, edge(.6))),
  blackboard: (w, h) => R(0, .6, w, h - 2.2, '#7A5230', `rx="1" ${edge()}`) + R(1.8, 2.2, w - 3.6, h - 6, '#2F4A3E') + L(`M${num(w * .1)} 4.6H${num(w * .34)}M${num(w * .1)} 6.6H${num(w * .26)}M${num(w * .5)} 5H${num(w * .74)}M${num(w * .5)} 7.2H${num(w * .66)}`, '#DDE6DC', .8, 'stroke-opacity=".75"') + R(w * .2, h - 3.4, w * .6, 2, '#A87846', edge(.5)) + R(w * .44, h - 4, 5, 1.4, '#E9E4D6'),
  whiteboard: (w, h) => R(0, .6, w, h - 2.2, '#9AA3A8', `rx="1" ${edge()}`) + R(1.4, 2, w - 2.8, h - 5.2, '#F1F4F4') + L(`M${num(w * .1)} 4.6H${num(w * .36)}M${num(w * .1)} 6.8H${num(w * .28)}`, '#3C6E9E', .9) + L(`M${num(w * .56)} 7.4L${num(w * .66)} 4.4L${num(w * .76)} 6L${num(w * .88)} 3.8`, '#B4483F', .9) + R(w * .3, h - 3.2, w * .4, 1.6, '#C9CFD2', edge(.5)),
  noticeboard: (w, h) => R(0, .2, w, h - 1, '#7A5230', `rx="1" ${edge()}`) + R(1.8, 1.8, w - 3.6, h - 4.2, '#C39A63') + boxes([[w * .1, 3, w * .18, 5.6], [w * .33, 2.8, w * .14, 4.2], [w * .74, 3, w * .16, 6]], PAPER, edge(.4)) + boxes([[w * .52, 3.6, w * .17, 5.4]], '#E7C9A0', edge(.4)) + boxes([[w * .33, 7.6, w * .14, 2.4]], '#A9C6CF', edge(.4)) + dots([[w * .19, 3.6], [w * .4, 3.4], [w * .6, 4.2], [w * .82, 3.6]], .7, '#C0392F'),
  arms: (w, h) => fit(w, h, 40, 14, R(3, 1.2, 34, 11.4, '#5B3B22', `rx="2.4" ${edge()}`) + R(4.6, 2.6, 30.8, 8.6, '#734C2C', 'rx="1.6"') + P('M5.6 7L8.6 5.6H28V8.4H8.6Z', '#D5DBDD', edge(.7)) + L('M8.6 7H27.4', '#8B979C', .8) + L('M28.4 3.2V10.8', INK, 2.8, CAPS) + L('M28.4 3.2V10.8', GOLD, 1.7, CAPS) + R(29.2, 5.8, 4.2, 2.4, LEATHER, edge(.5)) + C(34.4, 7, 1.4, GOLD, edge(.5))),
  gun: (w, h) => fit(w, h, 16.2, 10.8, P('M1 1.8H13.4Q15.2 1.8 15.2 3.6V9.4Q15.2 10.2 14.4 10.2H12Q11.2 10.2 11 9.4L10.2 5.6H1Z', '#3B4147', edge(.8)) + P('M10.6 5.8H15V9.2Q15 9.8 14.4 9.8H12.2Q11.5 9.8 11.3 9.2Z', '#7A4B2A') + L('M1.6 2.9H13', '#79848B', .9) + L('M8.4 5.8Q8.4 8 10.6 7.8', INK, .9)),
  rifle: (w, h) => fit(w, h, 39.6, 9, P('M24 3.2L27 2.8L39 4.2V8.4H35.6L29 5.8L24 5.6Z', '#7A4B2A', edge(.8)) + L('M27 4L38 5.6', '#A46F42', .7) + R(1, 2.9, 24.6, 1.9, '#454C52', edge(.7)) + R(9, 4.6, 15, 1.4, '#6B4226', edge(.5)) + L('M25 5.6Q25.4 7.8 27.8 7', INK, .9)),
  key: (w, h) => fit(w, h, 14.4, 7.2, C(3.6, 3.6, 2.7, 'none', `stroke="${INK}" stroke-width="2.6"`) + L('M6.2 3.6H13.4M10.8 3.6V6.2M13 3.6V6', INK, 2.6, CAPS) + C(3.6, 3.6, 2.7, 'none', `stroke="${GOLD}" stroke-width="1.5"`) + L('M6.2 3.6H13.4M10.8 3.6V6.2M13 3.6V6', GOLD, 1.5, CAPS)),
  debris(w, h, tone, seed) {
    const turn = hashOf(seed) % 4 * 90;
    return fit(w, h, 36, 28.8, E(18, 14.6, 16, 12, '#2A211B', soft('.22')) + E(16, 15.4, 11, 8.4, '#2A211B', soft('.2')) + `<g transform="rotate(${turn > 90 ? 180 : 0} 18 14.4)">` + L('M5 21L18.6 9.4', INK, 5.2) + L('M5 21L18.6 9.4', WOOD, 3.8) + L('M6 19.6L18 9.2', '#B98A5C', .7) + P('M17 11.6L21.4 6.2L20.4 9.2L22 9.4L18.8 12.6Z', '#B98A5C') + L('M15 23L30 20.4', INK, 4.2) + L('M15 23L30 20.4', WOOD_DARK, 3) + P('M22 15.6L25 11L29.6 12.4L30.6 16.4L26 18.6Z', '#7B756C', edge(.8)) + P('M25 11L29.6 12.4L26.4 14.4L22 15.6Z', '#A19A8E')
      + P('M10.4 8.6L13.4 5.6L16 8L13 10.6Z', '#6E685F', edge(.7)) + P('M8 13.6L10.4 11.8L11.4 14.4Z', '#8B857C', edge(.6)) + P('M27 6.6L30.6 5L29 9.4ZM20 25.4L22.6 24L23 26.8ZM31 24L33.6 22.8L32.4 25.8Z', '#BFD3D6', edge(.5)) + dots([[4.6, 14], [13.4, 25.6], [24, 7.4], [33, 18], [19, 17], [7, 8.4]], .9, '#97907F') + '</g>');
  },
  flowers(w, h, tone, seed) {
    const [one, two] = [['#C2574A', '#E0A0A0'], ['#D9B25A', '#E8D9B4'], ['#7D62A0', '#C4A6CF'], ['#C97A8E', '#EFE3D4']][hashOf(seed) % 4], first = [[4, 3.9], [7.2, 7], [11.2, 7.8]], second = [[10.4, 3.9], [3.2, 7.8]];
    const petals = list => list.flatMap(([x, y]) => [0, 1, 2, 3, 4].map(i => [x + 1.8 * Math.cos(i * 1.257 - 1.57), y + 1.8 * Math.sin(i * 1.257 - 1.57)]));
    return fit(w, h, 14.4, 14.4, L('M7.2 9L4.6 14M7.2 9V14.2M7.2 9L9.8 14', '#4C7A48', 1.2, CAPS) + P('M7.2 9Q1.4 9.8 .8 6Q4.6 5.4 7.2 9ZM7.2 9Q13 9.8 13.6 6Q9.8 5.4 7.2 9ZM7.2 8Q4.8 3 7.2 .4Q9.6 3 7.2 8Z', '#4E8A57', edge(.4)) + dots(second, 3, dark(two, .45)) + dots(petals(second), 1.35, two) + dots(first, 3, dark(one, .45)) + dots(petals(first), 1.35, one) + dots(first.concat(second), .95, GOLD) + L('M5.4 11.2H9', '#D9C08A', 1.8, CAPS));
  },
};

// SVG text for a piece, or '' for an id this file does not draw.
export function pieceArt(id, w, h, tone, seed) {
  if (!Object.hasOwn(ART, id)) return '';
  const size = value => Math.max(2, Number(value) || 18), cloth = /^#[0-9a-f]{6}$/i.test(tone) ? tone : '#8B3A46';
  return ART[id](size(w), size(h), cloth, String(seed ?? id));
}

// How far a piece stands up from the floor, in pixels. What is 0 lies flat, hangs, or is too open or
// uneven to have a closed near side.
export const PIECE_LIFT = {
  fourposter: 7, bunkbed: 10, crib: 5, bedroll: 1.5, hammock: 0, stool: 4, chaise: 4, throne: 5, cushion: 0,
  vanity: 6, workbench: 6, lectern: 6, altar: 7, easel: 0, loom: 0, forge: 7, anvil: 0, cauldron: 6, alchemy: 0, computer: 0,
  chest: 5, dresser: 7, displaycase: 6, weaponrack: 5, armorstand: 0, coatrack: 0, winerack: 9, sacks: 0, basket: 3, luggage: 3, fridge: 12, washer: 7,
  lamp: 0, candles: 0, brazier: 5, mirror: 0, screen: 0, curtain: 0, statue: 5, painting: 0, banner: 0, wallshelf: 0, sconce: 0, vase: 0, clock: 10, globe: 3, trophy: 0, television: 0, harp: 0,
  pillar: 4, fountain: 5, pool: 0, bars: 0, ladder: 0, toilet: 0, cage: 0, dummy: 0,
  books: 0, papers: 0, dishes: 0, bottles: 0, clothes: 0, weapon: 0, arms: 0, blackboard: 0, whiteboard: 0, noticeboard: 0, gun: 0, rifle: 0, key: 0, debris: 0, flowers: 0,
};
// Color of that near side. Pieces of cloth are left out: theirs is a dark shade of the room's fabric.
export const PIECE_SIDES = {
  fourposter: '#3A2415', bunkbed: '#3A2415', crib: '#4A2F1D', stool: '#4A2F1D', throne: '#5F5A52',
  vanity: '#5E3A2C', workbench: '#4A2F1D', lectern: '#3A2415', altar: '#5F5A52', forge: '#46403C', cauldron: '#17191B',
  chest: '#4A2A16', dresser: '#3A2415', displaycase: '#3A2415', weaponrack: '#3A2415', winerack: '#3A2415', basket: '#6A4823', luggage: '#3F2616', fridge: '#7F898D', washer: '#8B9192',
  brazier: '#1F1D1C', statue: '#58534B', clock: '#3A2415', globe: '#4A2F1D',
  pillar: '#77716A', fountain: '#5F5A52',
};
// Pieces with a round or rounded footprint: their shadow is an ellipse.
export const PIECE_ROUND = new Set(['hammock', 'stool', 'anvil', 'cauldron', 'armorstand', 'coatrack', 'sacks', 'basket', 'lamp', 'candles', 'brazier', 'vase', 'globe', 'fountain', 'toilet', 'cage', 'dummy', 'bottles', 'flowers']);
