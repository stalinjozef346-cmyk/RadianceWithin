// The story systems, each with one switch that looks and reads the same everywhere: at the top of
// the system's own page and in the list on the Settings page. Off, nothing about the system is sent
// to the AI or read from replies, it leaves the World State window or the Character State bar, and its records are kept.
import { icon, esc } from './ui.js';
import { inStack } from './reply-panels.js';

// key: the value that holds the switch. block: the reply block it lives in, for those that are one.
// off: starts switched off. without: what its page says while it is off, where the usual words are not true.
export const SYSTEMS = Object.freeze([
  { id: 'world', title: 'World State', key: 'world.tracking', block: 'world', symbol: 'globe' },
  { id: 'inventory', title: 'Inventory', key: 'inventory.tracking', block: 'inventory', symbol: 'archive' },
  { id: 'bonds', title: 'Bonds', key: 'bonds.tracking', block: 'bonds', symbol: 'heart' },
  { id: 'abilities', title: 'Abilities', key: 'abilities.enabled', symbol: 'wand' },
  { id: 'quests', title: 'Quests & Tasks', key: 'questState.tracking', block: 'quests', symbol: 'flag' },
  { id: 'body', title: 'Body State', key: 'bodyState.enabled', block: 'body', symbol: 'activity' },
  { id: 'family', title: 'Family Tree', key: 'familyTree.enabled', symbol: 'tree' },
  { id: 'layout', title: 'Building Layout', key: 'layout.enabled', symbol: 'home', without: 'No floor plan is drawn, and replies are no longer asked to describe the rooms. Your saved buildings are kept, and are back when you switch it on.' },
  { id: 'reputation', title: 'Fame & Infamy', key: 'reputation.enabled', symbol: 'flag' },
  { id: 'rivals', title: 'Rivals', key: 'rivalState.enabled', symbol: 'users' },
  { id: 'relationships', title: 'NPC Relationships', key: 'npcRelations.enabled', symbol: 'heart' },
  { id: 'notebook', title: 'The Notebook', key: 'notebook.tracking', symbol: 'book' },
  { id: 'seeds', title: 'Planted Seeds', key: 'seeds.enabled', symbol: 'hourglass' },
  { id: 'writing', title: 'Writing Check', key: 'writing.enabled', symbol: 'feather', without: 'Your replies are not checked, and no reminder is sent.' },
  { id: 'colors', title: 'Dialogue Colors', key: 'addons.color', symbol: 'language', off: true },
  { id: 'sounds', title: 'Cinematic Sounds', key: 'onomatopoeia.enabled', symbol: 'play', off: true },
].map(Object.freeze));
export const systemOf = id => SYSTEMS.find(item => item.id === id) ?? null;
// left: the systems switched off in this chat, by hand. Their records hold everything the story said
// until then, so what replies say after it can be left out when they come back.
export const systemDefaults = Object.freeze({ 'layout.enabled': true, 'systems.left': Object.freeze([]) });

// Whether a system runs. Those that are a reply block also need that block in the stack.
export function systemOn(values, id) {
  const system = systemOf(id);
  if (!system || !values || typeof values !== 'object') return false;
  // An older chat has one switch for the World State and the Inventory.
  const key = id === 'inventory' && !Object.hasOwn(values, system.key) ? 'world.tracking' : system.key;
  if (system.off ? values[key] !== true : values[key] === false) return false;
  if (!system.block || inStack(values, system.block)) return true;
  // A chat saved before the Inventory was a block of its own has it with the World State.
  return id === 'inventory' && !Object.hasOwn(values, 'inventory.items') && inStack(values, 'world');
}

// "Bonds Toggle ON/OFF", with the one it is on now lit. desc: what it does, where the page around it does not say.
export function systemRow(state, id, desc = '') {
  const system = systemOf(id), on = systemOn(state.values, id);
  const label = `${system.title} Toggle ON/OFF`;
  return `<div class="setting-row sys-row ${on ? 'is-on' : 'is-off'}"><div class="setting-copy"><span class="setting-label">${icon(system.symbol)}${esc(system.title)} Toggle <span class="sys-state"><b class="${on ? 'is-now' : ''}">ON</b>/<b class="${on ? '' : 'is-now'}">OFF</b></span></span>${desc ? `<p>${esc(desc)}</p>` : ''}</div><button type="button" class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-action="system:toggle" data-system="${esc(id)}" data-focus-key="system:${esc(id)}"><span></span></button></div>`;
}
// The switch as every system's page shows it, first thing under the page's title.
// more: rows of the page's own right under it.
export const systemSwitch = (state, id, more = '') => `<section class="panel sys-switch"><div class="panel-body">${systemRow(state, id)}${more}</div></section>`;
// What a page shows while its system is off.
export const OFF_TEXT = 'Nothing about it is sent to the AI or read from replies. Everything recorded so far is kept, and is back when you switch it on.';
export function systemOff(state, id) {
  const system = systemOf(id);
  return `<section class="panel sys-off"><div class="panel-body"><div class="s-empty">${icon(system.symbol)}<h3>${esc(system.title)} is off</h3><p>${esc(system.without || OFF_TEXT)}</p></div></div></section>`;
}
