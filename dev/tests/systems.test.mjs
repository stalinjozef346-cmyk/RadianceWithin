// The switch of each story system: one row that reads the same on its page and in Settings, the
// value behind it, and the reply block it lives in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './shell-fixture.mjs';
import { SYSTEMS, systemOn, systemRow } from '../extension/ui/systems.js';
import { leaveSystem, switchSystem, withBlock } from '../extension/ui/system-switch.js';
import { normalizeState, freshChatState, freshState } from '../extension/ui/workspace-state.js';
import { renderSettings } from '../extension/ui/settings-panel.js';
import { handleBlockAction } from '../extension/ui/blocks.js';
import { keptBlocks, windowTabs } from '../extension/ui/reply-panels.js';
import { carried } from '../extension/preferences.js';

const opened = values => normalizeState({ schemaVersion: 3, values }, { strict: false, nativeMode: true }).values;
const chat = (values = {}, host = {}) => ({ nativeMode: true, subtabs: {}, host, values: { ...freshChatState().values, ...values } });
const text = html => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const switches = html => Object.fromEntries([...html.matchAll(/aria-checked="(true|false)" aria-label="[^"]*" data-action="system:toggle" data-system="([^"]+)"/g)].map(match => [match[2], match[1] === 'true']));

test('The switch reads "Bonds Toggle ON/OFF" with the one it is on now marked', () => {
  const state = chat(), on = systemRow(state, 'bonds');
  assert.equal(text(on), 'Bonds Toggle ON/OFF');
  assert.match(on, /<b class="is-now">ON<\/b>\/<b class="">OFF<\/b>/);
  assert.match(on, /role="switch" aria-checked="true" aria-label="Bonds Toggle ON\/OFF"/);
  state.values['bonds.tracking'] = false;
  assert.match(systemRow(state, 'bonds'), /<b class="">ON<\/b>\/<b class="is-now">OFF<\/b>[\s\S]*aria-checked="false"/);
});

test('Settings lists all sixteen, also without a chat, and the page of each has the same switch', async () => {
  const away = renderSettings({ ...chat(), host: { hasChat: false } });
  assert.deepEqual(Object.keys(switches(away)), SYSTEMS.map(system => system.id));
  const h = harness(), app = () => h.elements.get('app').innerHTML;
  const pages = { world: 'world', inventory: 'inventory', bonds: 'bonds', abilities: 'abilities', quests: 'quests', body: 'body', family: 'family', layout: 'layout', reputation: 'reputation', rivals: 'rivals', relationships: 'relationships', notebook: 'notebook', seeds: 'world', writing: 'writing', colors: 'addons', sounds: 'addons' };
  for (const { id, title } of SYSTEMS) {
    h.test.navigate('settings');
    const before = switches(app())[id];
    await h.click({ action: 'system:toggle', system: id });
    assert.equal(switches(app())[id], !before, title);
    h.test.navigate(pages[id]);
    assert.equal(switches(app())[id], !before, `${title} on its page`);
    assert.equal(Object.keys(switches(app())).filter(other => other === id).length, 1);
    const named = `<h3>${title.replace('&', '&amp;')} is off</h3>`;
    if (!['seeds', 'colors', 'sounds'].includes(id)) assert.equal(app().includes(named), before, `${title}: its page says so while it is off`);
    // Back from its page, Settings agrees.
    await h.click({ action: 'system:toggle', system: id });
    h.test.navigate('settings');
    assert.equal(switches(app())[id], before);
  }
});

test('Pages, search and Settings say on and off for a system, never paused', () => {
  const h = harness(), app = () => h.elements.get('app').innerHTML;
  for (const off of [false, true]) {
    if (off) for (const { id } of SYSTEMS) switchSystem(h.test.state, id, false);
    for (const { id } of h.test.tabs) { h.test.navigate(id); assert.doesNotMatch(text(app()), /\bpaused?\b|tracking is off|turned off/i, `${id}, ${off ? 'off' : 'on'}`); }
  }
});

test('A chat saved before the Building Layout had a switch has it on; new chats and shared settings carry it', () => {
  const old = structuredClone(freshState().values); delete old['layout.enabled']; delete old['systems.left'];
  assert.equal(systemOn(old, 'layout'), true, 'also before the workspace saves it again');
  const values = opened(old);
  assert.equal(values['layout.enabled'], true); assert.deepEqual(values['systems.left'], []);
  assert.equal(opened({ ...old, 'layout.enabled': false })['layout.enabled'], false);
  assert.throws(() => normalizeState({ schemaVersion: 3, values: { ...old, 'layout.enabled': 'no' } }, { strict: true, nativeMode: true }));
  for (const { key } of SYSTEMS) assert.ok(carried(key), key);
  assert.ok(!carried('systems.left'), 'which records were brought up to date is this chat’s own');
});

test('An older chat has one switch for the World State and the Inventory', () => {
  const old = { 'blockStack.order': ['world'], 'world.tracking': false };
  assert.deepEqual(['world', 'inventory'].map(id => systemOn(old, id)), [false, false]);
  assert.deepEqual(['world', 'inventory'].map(id => systemOn({ 'blockStack.order': ['world'] }, id)), [true, true]);
});

test('A system in a reply block is off without its block, and switching it on puts the block back in its place', () => {
  const state = chat({ 'blockStack.order': ['world', 'bonds'] });
  assert.equal(systemOn(state.values, 'quests'), false);
  switchSystem(state, 'quests', true); switchSystem(state, 'inventory', true);
  assert.deepEqual(state.values['blockStack.order'], ['world', 'inventory', 'quests', 'bonds']);
  switchSystem(state, 'inventory', false);
  assert.deepEqual(keptBlocks(state.values).map(block => block.id), ['world', 'quests', 'bonds'], 'off, it keeps its place in the stack and nothing else');
  assert.deepEqual(state.values['blockStack.order'], ['world', 'inventory', 'quests', 'bonds']);
  assert.deepEqual(withBlock(['inventory'], 'world'), ['world', 'inventory']);
  // The floor plan comes with the World State, so it has no tab without it.
  assert.deepEqual(windowTabs(['quests'], { layout: true }), ['quests']);
});

test('Removing a block and adding it again is the same switch: its records stay, and what was said meanwhile is left out', () => {
  const said = (name, index, key) => ({ index, key, ops: [{ op: 'known', name, values: {}, why: 'met' }] });
  const replies = [said('Mira', 1, `b${'1'.repeat(16)}`)], state = chat({ 'bonds.people': [] }, { bonds: { get replies() { return replies; }, latest: 9, user: 'Ari' } });
  const api = { state, changed() {}, render() {}, toast() {} }, act = (name, id) => handleBlockAction(`story:${name}`, { dataset: { id } }, api);
  act('block-remove', 'bonds');
  assert.equal(systemOn(state.values, 'bonds'), false);
  assert.deepEqual([state.values['systems.left'], state.values['bonds.absorbed']], [['bonds'], [replies[0].key]]);
  replies.push(said('Tomas', 3, `b${'2'.repeat(16)}`));
  act('block-add', 'bonds');
  assert.equal(systemOn(state.values, 'bonds'), true);
  assert.deepEqual([state.values['systems.left'], state.values['bonds.absorbed']], [[], replies.map(reply => reply.key)]);
});

test('Which systems were switched off here is kept only for those that are off, and nothing is noted without a chat', () => {
  const values = { ...freshChatState().values, 'bonds.tracking': false, 'systems.left': ['bonds', 'seeds', 'bonds', 'nonsense'] };
  assert.deepEqual(opened(values)['systems.left'], ['bonds']);
  const away = chat({}, { hasChat: false });
  leaveSystem(away, 'bonds'); switchSystem(away, 'seeds', false);
  assert.deepEqual([away.values['systems.left'], away.values['seeds.enabled']], [[], false]);
});
