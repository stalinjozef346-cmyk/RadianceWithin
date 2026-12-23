// Original decorative tree artwork. This is scenery, not a relationship map.
// Saved family connections are drawn separately above this non-interactive layer.
const n = value => Math.round(value * 100) / 100;

function leaf(x, y, length, angle, tone = 0) {
  const colors = ['#9FA77B', '#B4A56C', '#7F9E88', '#D4BD7B'];
  return `<path d="M0 0C${n(length * -.42)} ${n(-length * .35)} ${n(-length * .29)} ${n(-length * .88)} 0 ${n(-length)}C${n(length * .3)} ${n(-length * .76)} ${n(length * .39)} ${n(-length * .28)} 0 0Z" transform="translate(${n(x)} ${n(y)}) rotate(${angle})" fill="${colors[tone % colors.length]}" fill-opacity="${tone === 3 ? '.58' : '.43'}"/><path d="M${n(x)} ${n(y)}l${n(Math.sin(angle * Math.PI / 180) * length * .72)} ${n(-Math.cos(angle * Math.PI / 180) * length * .72)}" stroke="#CFBE86" stroke-opacity=".14" stroke-width="1"/>`;
}

function foliage() {
  // The crown uses several irregular clusters rather than a repeating icon pattern.
  const clusters = [
    [190,240,112,87,13], [282,143,125,90,17], [417,98,130,79,19],
    [568,104,130,91,19], [713,159,125,94,17], [805,254,107,92,15],
    [121,338,83,89,11], [269,289,122,105,17], [418,237,127,112,17],
    [593,260,133,104,19], [743,337,130,106,17], [854,369,75,86,11],
    [211,427,105,78,13], [385,397,120,82,15], [612,428,122,78,13], [789,453,77,61,9],
  ];
  return clusters.map(([cx,cy,rx,ry,count], cluster) => {
    let result = '';
    for (let i = 0; i < count; i++) {
      const a = i * 2.399963 + cluster * .7;
      const r = Math.sqrt((i + .45) / count);
      const x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r;
      const length = 18 + ((i * 7 + cluster * 11) % 20);
      const angle = Math.round(Math.cos(a) * 78 + (cluster % 2 ? 22 : -18));
      result += leaf(x, y, length, angle, (i + cluster) % 4);
    }
    return result;
  }).join('');
}

export function renderFamilyTreeArt({ width, height }, idPrefix = 'family-tree') {
  const prefix = String(idPrefix).replace(/[^A-Za-z0-9_-]/g, '') || 'family-tree';
  const artHeight = Math.max(280, height - 24);
  const artWidth = Math.min(width - 44, artHeight * 1.34);
  const x = (width - artWidth) / 2, y = height - artHeight - 8;
  return `<g class="fd-tree-art" aria-hidden="true" pointer-events="none" transform="translate(${n(x)} ${n(y)}) scale(${n(artWidth/1000)} ${n(artHeight/900)})">
    <defs>
      <linearGradient id="${prefix}-bark" x1="0" y1="1" x2=".7" y2="0"><stop offset="0" stop-color="#726247"/><stop offset=".55" stop-color="#8F7C51"/><stop offset="1" stop-color="#64745B"/></linearGradient>
      <radialGradient id="${prefix}-leaf-haze"><stop offset="0" stop-color="#87956C" stop-opacity=".13"/><stop offset="1" stop-color="#87956C" stop-opacity="0"/></radialGradient>
      <linearGradient id="${prefix}-roots-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B8A16A" stop-opacity=".42"/><stop offset="1" stop-color="#B8A16A" stop-opacity=".06"/></linearGradient>
    </defs>
    <ellipse cx="500" cy="315" rx="470" ry="278" fill="url(#${prefix}-leaf-haze)"/>
    <ellipse cx="492" cy="859" rx="245" ry="22" fill="#C4AE71" fill-opacity=".035"/>
    <g class="fd-tree-roots" fill="none" stroke="url(#${prefix}-roots-fade)" stroke-linecap="round">
      <path d="M475 790C451 835 409 830 360 847C324 860 288 849 249 868" stroke-width="12"/>
      <path d="M503 791C529 824 570 828 618 845C657 859 699 850 737 867" stroke-width="10"/>
      <path d="M480 804C462 842 449 854 412 882M501 806C515 847 535 862 575 884" stroke-width="7"/>
      <path d="M392 840C373 855 350 870 319 876M589 835C608 858 625 866 652 877M487 820C489 850 481 864 489 887" stroke-width="4"/>
    </g>
    <path class="fd-tree-trunk" d="M422 848C465 812 466 777 465 739C463 687 454 644 469 594C483 544 479 515 460 486C430 446 390 431 356 395C331 370 314 335 282 313C240 284 213 290 181 261C224 278 251 270 286 290C323 310 343 342 375 358C412 376 446 398 473 429C454 373 437 334 408 302C377 269 354 255 346 217C367 252 391 263 418 286C451 314 475 350 490 384C494 339 508 299 501 260C495 226 485 207 490 168C499 202 518 225 521 260C526 301 510 343 519 380C544 344 572 320 602 302C636 282 662 264 684 227C676 271 646 297 616 322C580 352 559 388 544 425C582 392 618 379 651 365C695 347 724 321 738 286C742 329 711 364 672 389C631 416 580 435 555 477C527 523 530 560 522 607C514 657 525 699 520 743C518 785 528 817 558 848C533 840 520 839 503 842C480 835 454 842 422 848Z" fill="url(#${prefix}-bark)" fill-opacity=".64" stroke="#C2AC75" stroke-opacity=".23" stroke-width="1.5"/>
    <g class="fd-tree-boughs" fill="none" stroke="#8C865D" stroke-opacity=".59" stroke-linecap="round" stroke-linejoin="round">
      <path d="M464 566C417 526 379 499 325 486C273 474 235 463 201 431C164 399 144 365 124 336" stroke-width="14"/>
      <path d="M527 570C575 524 617 509 666 489C718 469 766 447 790 410C811 380 825 353 845 329" stroke-width="14"/>
      <path d="M357 396C316 388 280 377 249 355C224 337 207 315 184 298M650 367C693 358 733 340 759 316C785 292 795 269 803 242" stroke-width="9"/>
      <path d="M407 304C383 255 361 224 324 204C296 188 273 166 260 136M600 304C625 257 651 228 686 211C717 195 741 168 747 146" stroke-width="8"/>
      <path d="M492 219C472 182 451 154 420 130C399 114 390 96 386 76M515 267C541 223 558 196 589 174C613 157 630 133 632 112" stroke-width="7"/>
      <path d="M326 486C315 445 303 426 274 411M668 489C692 465 700 442 704 415M247 354C217 360 189 353 163 338M759 315C756 288 750 272 734 253M325 204C318 178 320 158 329 138M420 130C432 107 436 85 433 64M589 174C585 146 575 125 560 107" stroke-width="4.5"/>
    </g>
    <g class="fd-tree-twigs" fill="none" stroke="#A8A477" stroke-opacity=".28" stroke-width="2.3" stroke-linecap="round">
      <path d="M201 431L175 405M201 431L221 392M124 336L114 297M124 336L94 323M181 261L166 221M181 261L141 245M260 136L249 103M260 136L225 133M386 76L365 52M386 76L407 54M490 168L471 138M490 168L511 124M632 112L650 81M632 112L605 89M747 146L775 119M747 146L731 111M803 242L835 218M803 242L795 209M845 329L870 300M845 329L881 335M790 410L821 395M790 410L802 450"/>
    </g>
    <g class="fd-tree-leaves">${foliage()}</g>
    <g class="fd-tree-bark-detail" fill="none" stroke="#D0B77B" stroke-opacity=".19" stroke-width="2" stroke-linecap="round">
      <path d="M480 824C489 782 479 738 485 698C490 658 487 626 495 591M501 810C497 771 505 746 500 712M489 542C492 504 475 473 450 446M511 506C517 473 537 448 560 429"/>
      <path d="M484 743C471 724 477 706 485 700C498 710 497 731 484 743Z"/>
    </g>
  </g>`;
}
