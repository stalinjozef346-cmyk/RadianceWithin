// Original, schematic anatomy artwork for Radiance Within's fictional body HUD.
// Coordinate contract: 480 × 800, anterior view; the user's right is canvas-left.
// The renderer mirrors the right-arm/right-leg atlases for their left counterparts.
// Every solid bone inherits currentColor. Etch/highlight classes are themeable.

export const REGION_PATHS = {
  head: 'M240 34C220 34 208 48 208 70L208 80C203 78 204 89 209 94C210 109 220 121 230 128Q240 134 250 128C260 121 270 109 271 94C276 89 277 78 272 80L272 70C272 48 260 34 240 34Z',
  thorax: 'M224 131Q240 140 256 131L258 150C273 156 296 157 313 163Q325 166 331 175L319 204C313 222 313 246 310 267Q307 286 300 297C281 305 259 309 240 308C221 309 199 305 180 297Q173 286 170 267C167 246 167 222 161 204L149 175Q155 166 167 163C184 157 207 156 222 150Z',
  stomach: 'M180 301C198 309 220 312 240 311C260 312 282 309 300 301C296 322 298 340 303 356C310 375 309 393 297 410Q290 418 279 422C266 420 258 410 249 409L240 413L231 409C222 410 214 420 201 422Q190 418 183 410C171 393 170 375 177 356C182 340 184 322 180 301Z',
  right_arm: 'M149 168C139 170 135 184 132 199L117 264C113 278 112 292 114 303C109 325 105 348 99 377L94 405Q93 415 91 422L85 429C81 433 78 437 78 442Q77 445 79 446Q81 448 83 445L88 437L85 456Q85 460 88 460Q91 460 92 456L96 439L93 461Q93 464 96 465Q99 465 100 461L103 441L102 458Q102 462 105 462Q108 462 109 458L111 440L114 446Q116 449 119 447Q121 445 119 441L115 428Q113 421 115 412L128 366L139 326C145 310 150 299 150 284L164 222C169 203 172 188 167 178Q162 169 149 168Z',
  right_leg: 'M185 406C194 415 204 422 216 417L232 410C235 435 231 457 227 479C223 501 222 523 223 544C225 554 224 564 222 574C223 590 220 617 216 642C212 668 211 697 214 720L214 737C216 743 219 747 216 753C214 759 207 762 198 764L180 768C173 768 170 763 174 758L185 746Q190 738 191 728L188 699L186 657C183 625 185 604 187 581C183 565 183 554 187 540L186 510C181 481 178 449 180 427Z',
};

const bone = (d, opacity = .68, extra = '') => `<path d="${d}" fill="currentColor" fill-opacity="${opacity}" stroke="currentColor" stroke-width=".65" stroke-opacity=".84" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const etch = d => `<path class="bd-bone-etch" d="${d}" fill="none" stroke-width=".8" stroke-linecap="round" stroke-linejoin="round"/>`;
const highlight = d => `<path class="bd-bone-highlight" d="${d}" fill="none" stroke="currentColor" stroke-opacity=".55" stroke-width=".65" stroke-linecap="round" stroke-linejoin="round"/>`;
const pair = artwork => `${artwork}<g transform="translate(480 0) scale(-1 1)">${artwork}</g>`;

// Small phalanges are capsules with subtly different widths at each end.
// Filled segments and small joint spaces stay legible at compact HUD sizes.
function smallBone(x1, y1, x2, y2, r1 = 1.45, r2 = 1.15, opacity = .65) {
  const dx = x2 - x1, dy = y2 - y1, length = Math.hypot(dx, dy);
  const nx = -dy / length, ny = dx / length;
  const n = value => Number(value.toFixed(2));
  return bone(`M${n(x1 + nx * r1)} ${n(y1 + ny * r1)}L${n(x2 + nx * r2)} ${n(y2 + ny * r2)}Q${n(x2 + dx / length * r2)} ${n(y2 + dy / length * r2)} ${n(x2 - nx * r2)} ${n(y2 - ny * r2)}L${n(x1 - nx * r1)} ${n(y1 - ny * r1)}Q${n(x1 - dx / length * r1)} ${n(y1 - dy / length * r1)} ${n(x1 + nx * r1)} ${n(y1 + ny * r1)}Z`, opacity);
}

function vertebra(y, halfWidth, height, opacity = .5) {
  const w = halfWidth;
  return bone(`M${240 - w + 2} ${y}Q240 ${y - 1.5} ${240 + w - 2} ${y}Q${240 + w} ${y + 1.4} ${240 + w - 1} ${y + 3}L${240 + w + 2.4} ${y + 4}Q${240 + w + 3} ${y + 5.7} ${240 + w} ${y + 6.2}L${240 + w - 1} ${y + height - 1}Q240 ${y + height + 1} ${240 - w + 1} ${y + height - 1}L${240 - w} ${y + 6.2}Q${240 - w - 3} ${y + 5.7} ${240 - w - 2.4} ${y + 4}L${240 - w + 1} ${y + 3}Q${240 - w} ${y + 1.4} ${240 - w + 2} ${y}Z`, opacity)
    + highlight(`M${242 - w} ${y + 1.5}Q240 ${y + .3} ${238 + w} ${y + 1.5}`);
}

const skull =
  // Cranial vault, cheek arches and maxilla. Orbital/nasal spaces are true holes.
  bone('M240 42C224 42 214 53 214 69C214 78 217 84 218 89L216 94Q217 98 223 100L226 105L227 113Q240 117 253 113L254 105L257 100Q263 98 264 94L262 89C263 84 266 78 266 69C266 53 256 42 240 42ZM221 80Q228 78 234 82L233 89Q228 94 222 90Q218 86 221 80ZM246 82Q252 78 259 80Q262 86 258 90Q252 94 247 89ZM239 94Q237 99 237 103Q240 106 243 103Q243 99 241 94Z', .74, 'fill-rule="evenodd"')
  // Separate mandible, softer gonial angles and a short ascending ramus.
  + bone('M218 96Q220 98 223 100L224 111C229 117 234 120 240 120C246 120 251 117 256 111L257 100Q260 98 262 96L261 108C258 117 251 123 240 124C229 123 222 117 219 108Z', .7)
  + etch('M220 74Q227 71 234 75M246 75Q253 71 260 74M220 95l6 2m28 0 6-2M229 108q11 2 22 0M231 109v3m5-3v4m4-4v4m4-4v4m5-4v3')
  + highlight('M221 60C224 51 231 47 239 47M240 45v10l-2 5 2 5M217 74q.5 5 3 8M260 83q3-4 3-10M230 120q10 4 20 0');

const cervicalSpine = Array.from({ length: 7 }, (_, i) => vertebra(130 + i * 4.8, 4.4 + i * .18, 3.3, .51)).join('');
const thoracicSpine = Array.from({ length: 12 }, (_, i) => vertebra(167 + i * 10.2, 5.3 + i * .12, 6.7, .4)).join('');
const lumbarSpine = Array.from({ length: 5 }, (_, i) => vertebra(296 + i * 11.8, 7.1 + i * .45, 8.2, .65)).join('');

const scapula = bone('M180 176C188 174 198 179 204 186L200 201L190 225Q185 222 184 212L174 190Q171 181 180 176Z', .13)
  + highlight('M178 181l19 8-8 26M179 184q-4-2-9 2');
const clavicle = bone('M237 167C225 160 214 160 203 164C193 168 181 173 169 174Q164 173 164 177Q163 181 169 181C183 180 194 174 206 171C217 168 227 170 237 173Z', .79)
  + highlight('M168 176c13 0 24-6 36-10q17-6 31 3');

// Each rib is an open, tapered anatomical arc, not a closed loop or oval coil.
// Varying curvature and lengths form a broad upper cage and narrowing costal arch.
const ribSpecs = [
  [179, 201, 185, 231, 198, 2.8],
  [187, 194, 194, 231, 209, 3.1],
  [197, 188, 204, 231, 221, 3.2],
  [208, 184, 215, 231, 233, 3.2],
  [219, 183, 227, 230, 245, 3.15],
  [230, 184, 239, 229, 255, 3.0],
  [241, 187, 251, 226, 264, 2.8],
  [252, 192, 262, 221, 272, 2.65],
  [262, 198, 272, 217, 280, 2.4],
  [272, 205, 281, 216, 287, 2.1],
];

function rib([sy, ox, oy, ex, ey, width], index) {
  // Show the anterior sweep alone: exposing both front and back contours makes
  // a small diagram read as a stack of oval springs instead of a rib cage.
  const d = `M${ox + 5} ${oy - 7}C${ox - 3} ${oy + 2} ${ox + 6} ${oy + 10} ${ex} ${ey}Q${ex + 1.7} ${ey} ${ex + .8} ${ey - 2.25}C${ox + 10} ${oy + 6.5} ${ox + 1.5} ${oy + .5} ${ox + 5 + width} ${oy - 5.2}Z`;
  return bone(d, .62 - index * .015)
    + highlight(`M${ox + 5} ${oy - 3.5}Q${ox + .5} ${oy + 1} ${ox + 7} ${oy + 6.5}`);
}

const ribs = pair(ribSpecs.map(rib).join('')
  + bone('M234 281Q223 282 215 291Q214 293 217 293Q226 286 234 285Z', .4)
  + bone('M234 289Q228 292 225 298Q226 300 228 297L235 293Z', .35));

const cartilage = pair('<path d="M231 198L236 196M231 209L236 207M231 221L236 219M231 233L237 230M230 245L237 239M229 255L237 248M226 264L235 255M221 272Q228 268 232 261" fill="none" stroke="currentColor" stroke-opacity=".32" stroke-width="2" stroke-linecap="round"/>');
const sternum = bone('M234 176Q240 174 246 176L249 187L245 197L245 232C245 239 243 244 240 248C237 244 235 239 235 232L235 197L231 187Z', .78)
  + bone('M238 247Q240 250 242 247L242 253L240 259L238 253Z', .54)
  + etch('M235 193q5 2 10 0M237 208h6m-6 13h6m-6 12h6')
  + highlight('M236 179q4-1 8 0M238 199v39');

const pelvisWing =
  bone('M231 363C223 354 211 348 199 350C187 351 179 357 177 368C174 379 179 389 190 394C196 397 199 400 199 406C201 416 210 419 219 413C227 407 231 398 234 391L239 377ZM214 391C208 390 204 394 205 400C206 407 213 409 218 403C223 397 221 393 214 391Z', .65, 'fill-rule="evenodd"')
  + etch('M183 365C194 356 209 357 225 366M183 369C185 382 195 387 204 390M192 391q9-7 17 1M206 412q9-1 15-9')
  + highlight('M181 362c7-10 21-12 32-8M180 370q-2 11 8 18M209 415q8-1 12-7');
const sacrum =
  bone('M229 365Q240 360 251 365L253 374L250 382L249 389C247 395 244 400 240 405C236 400 233 395 231 389L230 382L227 374ZM234 371a1.35 1.8 0 1 0 0 .01ZM246 371a1.35 1.8 0 1 0 0 .01ZM235 379a1.2 1.5 0 1 0 0 .01ZM245 379a1.2 1.5 0 1 0 0 .01ZM236 386a1 1.3 0 1 0 0 .01ZM244 386a1 1.3 0 1 0 0 .01Z', .71, 'fill-rule="evenodd"')
  + etch('M232 373q8 3 16 0M233 381q7 3 14 0M235 389q5 2 10 0M237 396h6')
  + bone('M238 405Q240 408 242 405L242 410Q242 415 239 417L238 413Z', .52);

const humerus =
  bone('M157 179C149 178 144 185 145 193C146 199 149 201 152 202L132 279C129 284 125 285 123 290C119 292 120 298 124 301C126 305 131 306 134 302C139 302 141 298 140 294C139 290 136 288 137 284L157 207C160 201 165 199 168 194C173 186 166 179 157 179Z', .73)
  + etch('M148 190q9 6 17-2M153 204l-4 15M124 294q5-4 10 1M129 296v5')
  + highlight('M149 186q4-6 11-4M154 213l-16 65M123 295q0 4 3 5');
const ulna =
  bone('M134 304C138 303 140 307 137 312L131 315C126 341 119 368 111 407Q114 411 112 415Q110 417 107 414L106 410L126 329L127 315C123 314 123 310 125 307Q128 304 134 304Z', .65)
  + etch('M128 308q4-2 7 1M129 318l-3 15')
  + highlight('M130 326l-19 79');
const radius =
  bone('M123 312Q117 313 119 320L116 342C111 370 103 390 99 408Q94 412 97 418L104 420Q109 420 110 415L105 410C108 386 116 362 121 342L128 322Q132 315 127 313Z', .69)
  + etch('M120 316q4 3 8 0M99 413l7 2')
  + highlight('M119 346c-4 20-11 40-15 61');

const carpals = [
  'M99 422q2-2 4 0l1 3-4 1-2-2Z',
  'M105 422q3-1 4 1l-1 3-4-1Z',
  'M94 424q2-3 4-1l1 3-4 2-2-2Z',
  'M109 426q3-1 3 2l-2 3-3-2Z',
].map(d => bone(d, .6)).join('');
const handSegments = [
  [96, 429, 90, 438, 1.8, 1.3], [90, 441, 88, 448, 1.2, 1.05], [88, 451, 87, 456, 1, .8],
  [100, 428, 96, 441, 1.9, 1.4], [96, 444, 94.5, 452, 1.3, 1.05], [94.5, 455, 94, 461, 1.05, .8],
  [104, 428, 103, 440, 1.8, 1.35], [103, 443, 102.5, 450, 1.25, 1.05], [102.5, 453, 102, 458, 1.05, .8],
  [107.5, 430, 109, 439, 1.5, 1.1], [109, 442, 108.5, 448, 1.05, .9], [108.5, 450.5, 108, 454.5, .9, .7],
  [110.5, 430, 114, 435, 1.9, 1.4], [115, 438, 117, 442, 1.35, 1.1],
].map(segment => smallBone(...segment)).join('');

const femur =
  bone('M209 398C202 397 198 403 199 409Q199 413 202 415L198 420L193 417C188 415 184 419 186 424C188 429 191 434 191 443L198 536C198 543 195 547 195 551C194 558 198 561 203 559Q208 562 213 558C218 561 222 557 220 551C218 546 215 542 214 535L207 439C206 430 209 424 214 419C220 416 220 408 217 403Q214 399 209 398Z', .75)
  + etch('M201 405q7-5 13 1M199 421l7 5M190 424l5 9M198 550q5-5 9 0q4-5 10 0M207 551v7')
  + highlight('M201 404q5-6 11-2M196 442l7 92M199 551q-2 4 2 6M212 555q4 4 6 0');
const patella =
  bone('M207 559C202 559 200 562 200 566C201 572 205 576 207 576C210 576 214 571 214 566Q214 560 207 559Z', .81)
  + highlight('M203 563q4-3 7 0M203 566l3 6');
const tibia =
  bone('M198 579Q205 576 214 579C218 581 218 586 214 589L211 594C209 620 207 655 207 689L209 722Q213 725 212 732C211 736 207 736 205 733Q201 736 198 733L198 729C201 724 201 719 201 711L199 636L197 596Q194 591 195 586Q195 581 198 579Z', .72)
  + etch('M198 583q8 3 16-1M202 589l2 7M201 729q5-2 9 1')
  + highlight('M202 599l1 76v39M198 581q8-3 15 0');
const fibula =
  bone('M191 581Q188 581 188 585Q187 590 191 592L191 630L190 673L191 720C189 725 189 731 192 733Q195 736 197 733Q198 730 195 727L194 723L196 673L195 629L194 592Q197 588 195 584Q194 581 191 581Z', .6)
  + highlight('M192 599l1 68-1 51');

const tarsals = [
  'M200 739q5-3 9 0l2 5q-3 3-7 2l-5-3Z',
  'M209 746q5-1 5 3q0 4-4 5l-6-2 1-5Z',
  'M196 743q4-1 5 3l-2 4-6 1-1-3Z',
  'M199 748q3-2 5 0l1 4-4 2-3-2Z',
  'M190 747q3-1 5 2l-2 4-6 1-1-3Z',
].map(d => bone(d, .65)).join('');
const footSegments = [
  [209, 752, 209, 757, 2.4, 2.2], [208.5, 760, 207.5, 762, 2.2, 1.9],
  [204, 753, 201, 759, 1.9, 1.6], [200, 762, 198, 763.5, 1.5, 1.2],
  [198, 754, 193, 760, 1.75, 1.4], [191.5, 762, 189.5, 764, 1.25, 1.05],
  [192, 754, 186, 759, 1.6, 1.25], [184.5, 761, 182, 763, 1.15, .95],
  [186.5, 754, 181, 758, 1.4, 1.1], [179.5, 760, 177.5, 761.5, 1, .8],
].map(segment => smallBone(...segment)).join('');

export const BONE_ART = {
  head: skull,
  thorax: pair(scapula) + cervicalSpine + thoracicSpine + ribs + cartilage + sternum + pair(clavicle),
  stomach: lumbarSpine + pair(pelvisWing) + sacrum,
  right_arm: humerus + ulna + radius + carpals + handSegments,
  right_leg: femur + patella + tibia + fibula + tarsals + footSegments,
};

// Injury cracks are intentionally short and localized; status badges carry meaning.
export const FRACTURE_PATHS = {
  head: 'M241 48l-3 8 5 4-4 7',
  thorax: 'M195 217l3 5-6 2 4 5',
  stomach: 'M190 366l6 3-3 6 6 2',
  right_arm: 'M112 365l7 4-6 4 5 4',
  right_leg: 'M198 647l10 4-8 5 8 4',
};

// Marker points are separate from artwork so the renderer can place badge rows.
export const REGION_MARKERS = {
  head: { x: 315, y: 79, to: [273, 80] },
  thorax: { x: 345, y: 221, to: [309, 226] },
  stomach: { x: 344, y: 353, to: [300, 352] },
  right_arm: { x: 84, y: 303, to: [113, 304] },
  left_arm: { x: 396, y: 303, to: [367, 304] },
  right_leg: { x: 144, y: 563, to: [184, 565] },
  left_leg: { x: 336, y: 563, to: [296, 565] },
};
