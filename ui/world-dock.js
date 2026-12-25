// "Open in the Background" on the World State page: the World State window stands open beside the
// chat, in every chat of the account. These are its choices and the rows that set them; host-dock.js
// finds its place and host-buttons.js draws it.
import { esc, icon } from './ui.js';

// The size of what the window shows, in percent.
export const DOCK_SIZE = Object.freeze({ least: 60, most: 140, step: 5, usual: 100 });
const size = value => Number.isFinite(value) ? Math.min(DOCK_SIZE.most, Math.max(DOCK_SIZE.least, Math.round(value / DOCK_SIZE.step) * DOCK_SIZE.step)) : DOCK_SIZE.usual;
// Whatever was saved, as choices that hold. people: where Character State shows, under each reply
// or as a tab of the window.
export function dockSettings(saved) {
  const given = saved && typeof saved === 'object' ? saved : {};
  return { on: given.on === true, size: size(given.size), side: given.side === 'left' ? 'left' : 'right', people: given.people === 'window' ? 'window' : 'reply' };
}

// What the page says when the window cannot be seen as asked for, in one line each.
const ROOM_TEXT = Object.freeze({
  tab: 'There is too little room beside your chat now, so a small tab at the edge of the screen opens the window. A smaller size here or a narrower chat in SillyTavern’s settings makes room.',
  none: 'There is no room beside your chat now, so only the World State button at the message box opens the window. A narrower chat in SillyTavern’s settings makes room.',
  covered: 'SillyTavern’s side panel is open on this side and covers it.',
});
// dock: the choices, with room: what the window found beside the chat. empty: why it shows nothing, or ''.
export function renderDock(dock, empty = '') {
  if (!dock) return '';
  const { on, side, size: now } = dockSettings(dock);
  const part = (value, text) => `<b class="${value === on ? 'is-now' : ''}">${text}</b>`;
  const row = `<div class="setting-row sys-row dock-row ${on ? 'is-on' : 'is-off'}"><div class="setting-copy"><span class="setting-label">${icon('panel')}Open in the Background <span class="sys-state">${part(true, 'YES')}/${part(false, 'NO')}</span></span><p>Keeps the World State window open beside the chat, in every chat.</p></div><button type="button" class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="Open in the Background" data-action="dock:toggle"><span></span></button></div>`;
  if (!on) return row;
  const choice = (id, label) => `<button type="button" class="${id === side ? 'selected' : ''}" data-action="dock:side" data-side="${id}" aria-pressed="${id === side}">${label}</button>`;
  const notes = [ROOM_TEXT[dock.room], empty].filter(Boolean).map(text => `<p class="dock-note" role="status">${esc(text)}</p>`).join('');
  return `${row}<div class="dock-choices">
    <div class="dock-choice"><label for="dock-size">Size</label><input type="range" id="dock-size" min="${DOCK_SIZE.least}" max="${DOCK_SIZE.most}" step="${DOCK_SIZE.step}" value="${now}" aria-valuetext="${now}%"><output for="dock-size">${now}%</output><button type="button" class="btn btn-sm btn-subtle" data-action="dock:size-reset"${now === DOCK_SIZE.usual ? ' disabled' : ''}>Back to ${DOCK_SIZE.usual}%</button></div>
    <div class="dock-choice"><span id="dock-side-label">Side</span><div class="segmented" role="group" aria-labelledby="dock-side-label">${choice('left', 'Left of the chat')}${choice('right', 'Right of the chat')}</div></div>${notes}</div>`;
}
// Where Character State shows. The same choice stands on the Blocks page and in Settings.
export const peopleInWindow = dock => dockSettings(dock).people === 'window';
export function renderPeoplePlace(dock) {
  if (!dock) return '';
  const now = dockSettings(dock).people, choice = (id, label) => `<button type="button" class="${id === now ? 'selected' : ''}" data-action="dock:people" data-place="${id}" aria-pressed="${id === now}">${label}</button>`;
  return `<div class="segmented" role="group" aria-label="Where Character State shows">${choice('reply', 'Under each reply')}${choice('window', 'In the World State window')}</div><p class="settings-note">${now === 'window'
    ? 'Character thoughts and Bonds are a tab of the World State window, from the latest reply. The replies themselves stay free of it.'
    : 'A bar with Character thoughts and Bonds stands under each reply.'} The extension draws it from what the reply reported, so either way costs the same tokens.</p>`;
}
