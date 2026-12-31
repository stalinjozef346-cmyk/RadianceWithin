// The buttons beside the message box and the World State window on a phone: the window fills the screen and keeps
// nothing for the computer, the back gesture closes it, and the menu is placed from the top of the screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { miniPage } from './mini-dom.mjs';
import { attachHostButtons, FULL_SCREEN, PLACE_KEY } from '../extension/host-buttons.js';

const read = path => readFileSync(new URL(`../extension/${path}`, import.meta.url), 'utf8');
function mount({ phone = true, width = 360, height = 640, closeWatcher = true } = {}) {
  const page = miniPage(), { document, hostWindow, store } = page, watchers = [];
  Object.assign(hostWindow, { innerWidth: width, innerHeight: height, matchMedia: query => ({ matches: query === FULL_SCREEN && phone }) });
  if (closeWatcher) hostWindow.CloseWatcher = class { constructor() { watchers.push(this); this.live = true; } destroy() { this.live = false; } };
  document.body.append(...page.html('<div id="sheld"><div id="chat"></div><div id="leftSendForm"></div></div>'));
  const local = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) };
  const buttons = attachHostButtons({ document, hostWindow, local, openWorkspace: () => {} });
  const find = id => document.getElementById(id);
  return { ...page, buttons, watchers, find, win: () => find('radiance-hud-window'), toggle: () => find('radiance-within-hud-button').click(), menu: () => find('radiance-quick-menu') };
}

test('On a phone the window keeps no place and no size; on a computer it does', () => {
  for (const phone of [true, false]) {
    const h = mount({ phone, ...(phone ? {} : { width: 1920, height: 1080 }) });
    const kept = JSON.stringify({ left: 700, top: 90, width: 900, height: 700 });
    h.store.set(PLACE_KEY, kept);
    h.toggle();
    assert.ok(h.win(), 'it opens');
    h.win().style.width = '500px'; h.win().style.height = '400px';
    h.toggle();
    assert.equal(h.win(), null, 'it closes');
    const after = JSON.parse(h.store.get(PLACE_KEY));
    if (phone) assert.equal(h.store.get(PLACE_KEY), kept, 'what was left on the computer stays');
    else assert.deepEqual([after.width, after.height], [500, 400]);
    h.buttons.dispose();
  }
});

test('The back gesture of a phone closes the window once, and is given back when the window is closed another way', () => {
  const h = mount();
  h.toggle();
  assert.equal(h.watchers.length, 1);
  h.watchers[0].onclose();
  assert.equal(h.win(), null);
  h.toggle(); h.toggle();
  assert.equal(h.watchers.length, 2);
  assert.equal(h.watchers[1].live, false, 'nothing is left that would swallow the next back');
  h.buttons.dispose();
  // Where the browser has none, and on a computer, everything else is the same.
  for (const other of [mount({ closeWatcher: false }), mount({ phone: false })]) {
    other.toggle();
    assert.ok(other.win()); assert.equal(other.watchers.length, 0);
    other.toggle();
    assert.equal(other.win(), null);
    other.buttons.dispose();
  }
});

test('The quick menu is placed from the top, stays inside the screen and scrolls where it is taller than the room', () => {
  for (const [size, button, menuSize] of [[[360, 640], [300, 600], [248, 412]], [[750, 342], [40, 306], [248, 412]], [[1920, 1080], [500, 1040], [248, 412]]]) {
    const h = mount({ width: size[0], height: size[1] }), quick = h.find('radiance-within-quick-button'), make = h.document.createElement;
    h.document.createElement = tag => Object.defineProperties(make(tag), { offsetWidth: { get: () => menuSize[0] }, offsetHeight: { get: () => menuSize[1] } });
    quick.box = [button[0], button[1], button[0] + 36, button[1] + 36];
    quick.click();
    const { left, top, maxHeight, bottom } = h.menu().style;
    assert.equal(bottom, undefined, 'SillyTavern’s page has no height on a phone, so nothing is counted from the bottom');
    const [x, y, room] = [left, top, maxHeight].map(parseFloat), tall = Math.min(menuSize[1], room);
    assert.ok(x >= 4 && x + menuSize[0] <= size[0] - 4, `inside the sides: ${left}`);
    assert.ok(y >= 4 && y + tall <= button[1], `above the button: ${top}, ${maxHeight}`);
    h.buttons.dispose();
  }
  assert.match(read('host.css'), /#radiance-quick-menu \{[^}]*overflow-y: auto/);
});

test('The styles and the script agree on what a phone is, and the phone styles come last', () => {
  const host = read('host.css');
  assert.equal(host.replaceAll(': ', ':').split(`@media ${FULL_SCREEN.replaceAll(': ', ':')} {`).length, 3, 'host.css fills the screen at the sizes host-buttons.js knows: the workspace, and the World State window');
  const index = read('ui/index.html'), sheets = [...index.matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map(found => found[1]);
  assert.match(sheets.at(-1), /phone\.css$/);
  assert.match(index, /<meta name="viewport" content="[^"]*width=device-width/);
});
