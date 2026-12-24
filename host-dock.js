// The World State window beside the chat, while "Open in the Background" is on (ui/world-dock.js):
// where it stands, and what it reads while a reply is being written.
//
// SillyTavern keeps the chat in a column (#sheld) under its top bar, as wide as its chat width
// setting says, and leaves the rest of the screen to its side drawers. The window takes that free
// space on one side. The column is measured as it stands, so a moved or resized one (MovingUI)
// counts too, and nothing of SillyTavern's own is changed.

// Less room than this beside the chat, and the window would be too narrow to read.
export const DOCK_ROOM = 300;
const TAB_ROOM = 26, WIDEST = 900, EDGE = 3;

// chat: the column's left and right edge. top: where the top bar ends. width, height: the screen.
export function dockSpot({ left, right, top, width, height }, side) {
  const free = Math.floor(side === 'left' ? left : width - right);
  if (!(free >= TAB_ROOM)) return { room: 'none' };
  const y = Math.max(0, Math.round(top)) + EDGE;
  if (free < DOCK_ROOM) return { room: 'tab', top: y, height: Math.round(height) - y - EDGE };
  const wide = Math.min(free - 2 * EDGE, WIDEST);
  return { room: 'panel', left: Math.round(side === 'left' ? left - EDGE - wide : right + EDGE), top: y, width: wide, height: Math.round(height) - y - EDGE };
}

// Measures the free space, and says when it may have changed: the screen, the chat's width, a
// moved chat column or a top bar of another height.
export function watchDock({ document, hostWindow, changed }) {
  const chat = document.getElementById('sheld'), bar = document.getElementById('top-settings-holder');
  let sizes = null, moves = null;
  hostWindow.addEventListener('resize', changed);
  if (hostWindow.ResizeObserver) { sizes = new hostWindow.ResizeObserver(changed); for (const node of [chat, bar]) if (node) sizes.observe(node); }
  if (hostWindow.MutationObserver && chat) { moves = new hostWindow.MutationObserver(changed); moves.observe(chat, { attributes: true, attributeFilter: ['style', 'class'] }); }
  return {
    spot(side) {
      const width = document.documentElement?.clientWidth || hostWindow.innerWidth || 0, height = hostWindow.innerHeight || 0;
      if (!chat?.isConnected || !(width > 0)) return { room: 'none' };
      const box = chat.getBoundingClientRect(), foot = bar?.getBoundingClientRect().bottom ?? 0;
      return dockSpot({ left: box.left, right: box.right, top: foot, width, height }, side);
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
