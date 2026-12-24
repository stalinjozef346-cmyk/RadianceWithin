// The World State window beside the chat, while "Open in the Background" is on (ui/world-dock.js):
// where it stands, and what it reads while a reply is being written.
//
// SillyTavern keeps the chat in a column (#sheld) under its top bar, as wide as its chat width
// setting says, and leaves the rest of the screen to its side drawers. A theme can stretch that
// column over the whole screen, with the messages in its middle, or turn the top bar into a rail at
// one side. The window takes the space that is free on one side of the messages and the message box.
// Both are measured as they stand, so a moved or resized column (MovingUI) counts too, and nothing
// of SillyTavern's own is changed.

// Less room than this beside the chat, and the window would be too narrow to read: the panels need
// about 215 px at 100%, and more of the screen the larger they are shown.
export const dockRoom = size => Math.max(180, Math.round(2.15 * size));
const TAB_ROOM = 26, WIDEST = 900, EDGE = 3;

// left, right: the edges of the chat. from, to: where the free space begins and ends at the screen's
// sides. top: where the top bar ends. width, height: the screen. size: in percent.
export function dockSpot({ left, right, top, width, height, from = 0, to = width }, side, size = 100) {
  const free = Math.floor(side === 'left' ? left - from : to - right);
  if (!(free >= TAB_ROOM)) return { room: 'none' };
  const y = Math.max(0, Math.round(top)) + EDGE;
  if (free < dockRoom(size)) return { room: 'tab', top: y, height: Math.round(height) - y - EDGE, edge: Math.round(side === 'left' ? from : width - to) };
  const wide = Math.min(free - 2 * EDGE, WIDEST);
  return { room: 'panel', left: Math.round(side === 'left' ? left - EDGE - wide : right + EDGE), top: y, width: wide, height: Math.round(height) - y - EDGE };
}

// Measures the free space, and says when it may have changed: the screen, the chat's width, a
// moved chat column or a top bar of another height.
export function watchDock({ document, hostWindow, changed }) {
  const column = document.getElementById('sheld'), chat = document.getElementById('chat'), form = document.getElementById('form_sheld'), bar = document.getElementById('top-settings-holder');
  let sizes = null, moves = null;
  hostWindow.addEventListener('resize', changed);
  if (hostWindow.ResizeObserver) { sizes = new hostWindow.ResizeObserver(changed); for (const node of [column, chat, form, bar]) if (node) sizes.observe(node); }
  if (hostWindow.MutationObserver && column) { moves = new hostWindow.MutationObserver(changed); moves.observe(column, { attributes: true, attributeFilter: ['style', 'class'] }); }
  const px = value => Number.parseFloat(value) || 0;
  // The part of the column that holds messages or the message box, and the chat's scroll bar.
  function middle(box) {
    const area = chat?.getBoundingClientRect(), typed = form?.getBoundingClientRect(), style = area && hostWindow.getComputedStyle?.(chat);
    if (!style || !(area.right > area.left) || !(typed?.right > typed.left)) return { left: box.left, right: box.right, bars: null };
    const bars = Math.max(0, (chat.offsetWidth || 0) - (chat.clientWidth || 0) - px(style.borderLeftWidth) - px(style.borderRightWidth));
    const left = Math.min(typed.left, area.left + px(style.borderLeftWidth) + px(style.paddingLeft)), right = Math.max(typed.right, area.right - px(style.borderRightWidth) - bars - px(style.paddingRight));
    // An ordinary column has its messages from edge to edge.
    return { left: left - box.left > TAB_ROOM ? left : box.left, right: box.right - right > TAB_ROOM + bars ? right : box.right, bars, end: area.right };
  }
  return {
    spot(side, size) {
      const width = document.documentElement?.clientWidth || hostWindow.innerWidth || 0, height = hostWindow.innerHeight || 0;
      if (!column?.isConnected || !(width > 0)) return { room: 'none' };
      const box = column.getBoundingClientRect(), top = bar?.getBoundingClientRect(), held = middle(box);
      const rail = !!top && top.bottom - top.top > top.right - top.left, foot = !top ? 0 : rail ? box.top : top.bottom;
      const from = rail && top.right <= held.left ? top.right : 0;
      let to = rail && top.left >= held.right ? top.left : width;
      // The chat's own scroll bar stays in reach.
      if (held.right < box.right && held.bars > 0) to = Math.min(to, held.end - held.bars);
      const spot = dockSpot({ left: held.left, right: held.right, top: foot, width, height, from, to }, side, size);
      // Inside the stretched column the window has to stand above it.
      spot.over = side === 'left' ? held.left > box.left : held.right < box.right;
      return spot;
    },
    stop() { hostWindow.removeEventListener('resize', changed); sizes?.disconnect(); moves?.disconnect(); },
  };
}

// The window's readers, able to hold one moment. hold() reads them all at the start of a story
// reply, as its trackers do for its instructions; until that reply is finished (writing() is
// false again) the window shows what the reply was told, not the half of it that has come in.
export function heldReads(readers, writing) {
  let held = null;
  const reads = {};
  for (const [name, read] of Object.entries(readers)) reads[name] = () => held && writing() ? held[name] : read();
  return {
    reads,
    hold() { held = {}; for (const [name, read] of Object.entries(readers)) try { held[name] = read(); } catch { held[name] = null; } },
    drop() { held = null; },
    get active() { return !!held && writing(); },
  };
}
