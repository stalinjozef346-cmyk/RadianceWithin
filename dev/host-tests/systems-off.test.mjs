// Off means off: for every system, through the simulated SillyTavern. While one is off its
// instruction is not in the request, what replies say about it is not recorded, no other system
// passes it on, its tab leaves the World State window, and what it had is back once it is on again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, tick } from './st-sim.mjs';
import { SYSTEMS, systemOn } from '../extension/ui/systems.js';
import { switchSystem, takeInStory } from '../extension/ui/system-switch.js';
import { normalizeState } from '../extension/ui/workspace-state.js';
import { keptBlocks } from '../extension/ui/reply-panels.js';
import { renderWorldCard } from '../extension/host-world-card.js';
import { quickPages } from '../extension/host-buttons.js';
import { worldView } from '../extension/ui/world-panels.js';
import { bondsView } from '../extension/ui/bonds-panels.js';
import { abilitiesView } from '../extension/ui/abilities.js';
import { getQuests } from '../extension/ui/quest-model.js';
import '../extension/ui/body-state.js';
import { getBodyRecords } from '../extension/ui/body-state-model.js';
import { familyProjection } from '../extension/ui/family-tracking.js';
import { fameView } from '../extension/ui/reputation.js';
import { renderRivals } from '../extension/ui/rivals.js';
import { renderNPCRelationships } from '../extension/ui/npc-relationships.js';
import { absorbNotebook } from '../extension/ui/story-panels.js';
import { seedsView } from '../extension/ui/seeds.js';
import { renderDialogueColors } from '../extension/ui/dialogue-colors.js';
import { renderBuildingLayout } from '../extension/ui/building-layout.js';

const hidden = text => `Mira raises an eyebrow. "You are late," she says, and turns back to the kettle.\n<!--\n${text.trim()}\n-->`;
// Each system has names nobody else mentions, so a leak shows. One reply before the switch, one while it is off, one after.
const reply = ({ date, place, person, item, quest, ability, limb, wound, bond, deed, rival, truth, seed, relative, couple, speaker, color }) => hidden(`
<World_Update>
Date: ${date}
Loc: Arlen Vale, ${place}
${person}.Role: Peddler
${person}.Position: By the hearth
</World_Update>
<Inventory_Update>
Item+: ${item} x1 (pack) | Why: bought
</Inventory_Update>
<Quests_Update>
Accepted: ${quest} | Type: Quest | From: Warden Hale | Goal: Look around 0/1
</Quests_Update>
<Abilities_Update>
Learned: ${ability} | Type: Spell | Does: A shell of warm air | Known to: only Ari
</Abilities_Update>
<Body_Update>
${limb}: injured | bleeding | ${wound}
</Body_Update>
<Bonds_Update>
${bond}.Known: Affection 38, Trust 52 (three winters)
</Bonds_Update>
<Fame_Update>
Deed: ${deed} | Among: Harrow millers | Seen as: admired | Weight: major | Source: a carter | About: It was seen by many.
</Fame_Update>
<Rivals_Update>
${rival}.New: envious | Cause: competition | Tie: acquaintance | Said: "I will not lose to you." | Wants: to win
</Rivals_Update>
<Notebook_Update>
Truth+: ${truth}
Hidden from: Ari, Mira
</Notebook_Update>
<Seeds_Update>
Planted: S1 | threat | ${seed} | When: within 3 days
</Seeds_Update>
<Family_Update>
Family: ${relative} | Cousin of Ari | Kind: story | Age: 51
</Family_Update>
<Relations_Update>
New: ${couple} (baker) & Edwin (miller) | Love interest, warm | He brings flour every week. | Ari knows: yes
</Relations_Update>
<Colors_Update>
${speaker} = ${color}
</Colors_Update>`);
const BEFORE = { date: '14 Emberfall 812', place: 'Lantern Rest Inn, Common Room', person: 'Odric', item: 'Sealed letter', quest: 'The missing caravan', ability: 'Ember Ward', limb: 'Left arm', wound: 'cut by a scythe', bond: 'Sela', deed: 'Held the north bridge', rival: 'Julius', truth: 'The bridge keeper lit the fire himself.', seed: 'The raiders strike the inn', relative: 'Elsbeth', couple: 'Petra', speaker: 'Yorick', color: '#7CC4A4' };
const WHILE = { date: '15 Emberfall 812', place: 'Harrow Gate, Guard Room', person: 'Vesna', item: 'Brass key', quest: 'Firewood for the Rest', ability: 'Hollow Step', limb: 'Right leg', wound: 'bitten by a hound', bond: 'Tomas', deed: 'Broke the mill wheel', rival: 'Lucan', truth: 'The warden sold the maps.', seed: 'Wolves come down from the pass', relative: 'Corin', couple: 'Anselma', speaker: 'Quill', color: '#D99A5B' };
const AFTER = { date: '16 Emberfall 812', place: 'Old Chapel, Crypt', person: 'Bram', item: 'Silver bell', quest: 'A lamp for the chapel', ability: 'Quiet Lantern', limb: 'Right arm', wound: 'burned on a kettle', bond: 'Ysolde', deed: 'Rang the drowned bell', rival: 'Casimir', truth: 'The abbot is long dead.', seed: 'The flood reaches the crypt', relative: 'Dorothea', couple: 'Mathilda', speaker: 'Roswitha', color: '#C8B5F1' };

// What each system has to show for a reply, and where its instruction goes. word: how its names are known there.
const READ = {
  world: { slot: 'world-state', tag: '<Current_World_State>', has: (state, at) => JSON.stringify(worldView(state).cast).includes(at.person) && worldView(state).scene.location.includes(at.place.split(',')[0]), word: at => [at.person, at.place.split(',')[0], at.date.slice(0, 11)] },
  inventory: { slot: 'world-state', tag: '<Current_Inventory>', has: (state, at) => worldView(state).items.some(item => item.name === at.item), word: at => [at.item] },
  bonds: { slot: 'bonds', has: (state, at) => bondsView(state).people.some(person => person.name === at.bond), word: at => [at.bond] },
  abilities: { slot: 'abilities', has: (state, at) => abilitiesView(state).items.some(item => item.name === at.ability), word: at => [at.ability] },
  quests: { slot: 'quests', has: (state, at) => getQuests(state).some(quest => quest.title === at.quest), word: at => [at.quest] },
  // Off, its page is not drawn, and nothing else reads the body then.
  body: { slot: 'body-state', has: (state, at) => systemOn(state.values, 'body') && JSON.stringify(getBodyRecords(state, 'regions')).includes(at.wound), word: at => [at.wound] },
  family: { slot: 'family', has: (state, at) => JSON.stringify(familyProjection(state).bots).includes(at.relative), word: at => [at.relative] },
  reputation: { slot: 'reputation', has: (state, at) => fameView(state).records.some(record => record.title === at.deed), word: at => [at.deed] },
  rivals: { slot: 'rivals', has: (state, at) => renderRivals(state).includes(at.rival), word: () => [] },
  relationships: { slot: 'relations', has: (state, at) => renderNPCRelationships(state).includes(at.couple), word: at => [at.couple] },
  notebook: { slot: 'author-notebook', has: (state, at) => absorbNotebook({ state: { ...state, values: structuredClone(state.values) } }).truths.some(truth => truth.truth === at.truth), word: at => [at.truth] },
  seeds: { slot: 'seeds', has: (state, at) => seedsView(state).items.some(seed => seed.what === at.seed), word: at => [at.seed] },
  // The palette is read off the replies themselves, which keep their colors either way.
  colors: { slot: 'dialogue-colors', has: (state, at) => renderDialogueColors(state).includes(at.speaker), word: at => [at.speaker], live: true },
  sounds: { slot: 'cinematic-sounds' },
  writing: { slot: 'writing-check' },
  layout: {},
};
const HABIT = 'Mira raises an eyebrow. "You are late," she says, and turns back to the kettle.';
const settle = () => tick(5);

async function story(texts = [BEFORE]) {
  // Five earlier replies share a habit, so the Writing Check has something to remind of.
  const at = n => new Date(Date.parse('2026-03-01T09:00:00Z') + n * 60000).toISOString();
  const chat = Array.from({ length: 10 }, (_, n) => ({ name: n % 2 ? 'Mira' : 'Ari', is_user: n % 2 === 0, mes: n % 2 ? HABIT : 'I wait.', send_date: at(n), extra: {}, ...(n % 2 ? { swipe_id: 0, swipes: [HABIT] } : {}) }));
  const st = await boot(chat), slots = new Map();
  st.document.querySelectorAll = () => [];
  Object.assign(st.ctx, { mainApi: 'openai', chatCompletionSettings: { preset_settings_openai: 'Radiance Within Live' }, getPresetManager: () => ({ getSelectedPresetName: () => 'Radiance Within Live', getAllPresets: () => ['Radiance Within Live'] }), setExtensionPrompt: (key, text) => { slots.set(key.replace('radiance-within:', ''), text); } });
  const bridge = await st.bridge(), saved = bridge.load() ?? bridge.fresh();
  const state = { ...normalizeState(saved, { strict: false, nativeMode: true }), nativeMode: true, host: {} };
  for (const [name, read] of Object.entries({ worldState: 'readWorldState', bonds: 'readBonds', abilities: 'readAbilities', reputation: 'readReputation', rivals: 'readRivals', family: 'readFamily', relations: 'readRelations', seeds: 'readSeeds', body: 'readBody', quests: 'readQuests', notebook: 'readNotebook', colors: 'readColors', writing: 'readWriting' })) Object.defineProperty(state.host, name, { get: () => bridge[read](), enumerable: true });
  // Saved and opened again, as the workspace does.
  const save = async () => { bridge.save({ schemaVersion: 3, values: state.values, subtabs: {}, activeTab: 'world' }); state.values = normalizeState(bridge.load(), { strict: true, nativeMode: true }).values; await settle(); };
  const flip = async (id, on) => { switchSystem(state, id, on); await save(); };
  const says = async text => { await st.userSays('Go on.'); await st.generate('normal', { streaming: false, text: reply(text) }); await settle(); };
  // What a story reply receives now, by slot.
  const asks = async () => { slots.clear(); await st.userSays('Go on.'); await st.emit('GENERATION_STARTED', 'normal', {}, false); await settle(); const sent = new Map(slots); await st.emit('GENERATION_ENDED', st.chat.length); await settle(); st.chat.pop(); return sent; };
  for (const id of ['colors', 'sounds']) switchSystem(state, id, true);
  await save();
  for (const text of texts) await says(text);
  return { st, state, flip, says, asks, save };
}
const window = values => {
  const data = { user: 'Ari', tracking: true, parts: { world: systemOn(values, 'world'), inventory: systemOn(values, 'inventory') }, view: { scene: {}, cast: [], items: [] } };
  return tab => { const html = renderWorldCard(data, { tab, scene: { blocks: keptBlocks(values).filter(block => !block.hidden) }, values, abilities: systemOn(values, 'abilities') ? { view: { items: [] } } : null }); return { html, tabs: [...html.matchAll(/data-rw-tab="([^"]+)"/g)].map(match => match[1]), open: /data-rw-panel="([^"]+)"/.exec(html)?.[1] }; };
};
// Bonds has no tab: it is in the bar under each reply (character-state.test.mjs).
const WINDOW = ['world', 'layout', 'inventory', 'quests', 'body', 'abilities'];

test('There are sixteen systems, each covered here', () => {
  assert.equal(SYSTEMS.length, 16);
  assert.deepEqual(SYSTEMS.map(system => system.id).filter(id => !READ[id]), []);
});

for (const { id, title } of SYSTEMS) test(`${title}: off, nothing is sent, recorded or passed on; on again, its records are back`, async () => {
  const { st, state, flip, says, asks } = await story(), { slot, tag = '', has, word = () => [], live } = READ[id];
  const inSlot = sent => !!sent.get(slot) && sent.get(slot).includes(tag);
  let sent = await asks();
  if (slot) assert.ok(inSlot(sent), 'on, a reply receives it');
  if (has) assert.ok(has(state, BEFORE), 'on, a reply is recorded');
  for (const text of word(BEFORE)) assert.match([...sent.values()].join('\n'), new RegExp(text), 'on, the AI is told');
  assert.equal(window(state.values)('world').tabs.includes(id), WINDOW.includes(id));

  await flip(id, false);
  assert.equal(systemOn(state.values, id), false);
  sent = await asks();
  if (slot) assert.ok(!inSlot(sent), 'off, a reply receives nothing of it');
  for (const text of word(BEFORE)) assert.doesNotMatch([...sent.values()].join('\n').replace(/\(planted [^)]*\)|\(from [^)]*\)/g, ''), new RegExp(text), 'and no other system passes it on');
  const away = window(state.values)(id);
  assert.deepEqual([...away.tabs].sort(), WINDOW.filter(tab => tab !== id && (tab !== 'layout' || id !== 'world')).sort(), 'its tab is gone, with the first of the rest open');
  if (WINDOW.includes(id)) assert.equal(away.open, away.tabs[0]);
  await says(WHILE);
  // The body page asks the chat at most twice a second.
  if (id === 'body') await tick(510);
  if (has) assert.ok(!has(state, WHILE), 'off, a reply is not recorded');
  // Every other system went on.
  for (const other of Object.keys(READ)) if (other !== id && READ[other].has) assert.ok(READ[other].has(state, WHILE), `${other} goes on`);

  await flip(id, true);
  if (has) {
    if (id !== 'world') assert.ok(has(state, BEFORE), 'on again, its records are back');
    else { assert.match(worldView(state).scene.location, /Lantern Rest Inn/); assert.ok(worldView(state).cast.some(person => person.name === 'Odric')); }
    if (!live) assert.ok(!has(state, WHILE), 'what was said while it was off stays out');
    await says(AFTER);
    if (id === 'body') await tick(510);
    assert.ok(has(state, AFTER), 'and the next reply counts again');
    if (!live) assert.ok(!has(state, WHILE));
  }
  sent = await asks();
  if (slot) assert.ok(inSlot(sent));
  st.host.dispose();
});

test('Everything off: a reply receives nothing at all, and the window says so in one line', async () => {
  const { st, state, flip, asks } = await story();
  for (const { id } of SYSTEMS) await flip(id, false);
  const sent = await asks();
  assert.deepEqual([...sent].filter(([, text]) => text), []);
  const { html, tabs } = window(state.values)('bonds');
  assert.deepEqual(tabs, []);
  assert.match(html, /<p>Everything in this window is off or hidden\.<\/p>/);
  assert.deepEqual(quickPages(state.values), []);
  st.host.dispose();
});

test('World State off with Building Layout and Planted Seeds on: the page says what is missing, and seeds go on without the clock', async () => {
  const { st, state, flip, says, asks } = await story();
  assert.match(renderBuildingLayout(state), /Lantern Rest Inn/);
  assert.match((await asks()).get('seeds'), /Story time now: 14 Emberfall 812/);
  await flip('world', false);
  assert.match(renderBuildingLayout(state), /World State is off, so the Building Layout can’t see where the story is/);
  assert.doesNotMatch(renderBuildingLayout(state), /Lantern Rest Inn/);
  await says({ ...WHILE, seed: 'The well runs dry' });
  const seeds = (await asks()).get('seeds');
  assert.match(seeds, /The raiders strike the inn/); assert.match(seeds, /The well runs dry/);
  assert.doesNotMatch(seeds, /Story time now|15 Emberfall/);
  assert.match(seeds, /The story time now is not given: judge from the story itself how much time has passed/);
  // A seed planted meanwhile has no date, and one from before keeps its own.
  const times = Object.fromEntries(seedsView(state).items.map(seed => [seed.what, seed.plantedTime]));
  assert.match(times['The raiders strike the inn'], /14 Emberfall/); assert.ok(!times['The well runs dry']);
  st.host.dispose();
});

test('Switched off from another chat, a system comes back with everything this chat said before', async () => {
  // With the same settings everywhere, only the choice arrives here: this chat’s records were not brought up to it.
  const { st, state, save } = await story();
  state.values['bonds.tracking'] = false; await save();
  assert.deepEqual(state.values['systems.left'], []);
  switchSystem(state, 'bonds', true); await save();
  assert.ok(READ.bonds.has(state, BEFORE));
  st.host.dispose();
});

test('A copy to export holds all the story tracked, and shows it in a chat without those replies', async () => {
  const { st, state, flip, says, save } = await story();
  await flip('quests', false);
  await says(WHILE);
  // One more is off by a choice made in another chat, so its records were not brought up to it.
  state.values['bonds.tracking'] = false; await save();
  const before = JSON.stringify(state.values), copy = takeInStory({ ...state, values: structuredClone(state.values) });
  assert.equal(JSON.stringify(state.values), before, 'the chat stays as it is');
  for (const { key } of SYSTEMS) assert.equal(copy.values[key], state.values[key], key);
  assert.deepEqual(copy.values['blockStack.order'], state.values['blockStack.order']);
  const file = JSON.parse(JSON.stringify(normalizeState(copy, { strict: true, nativeMode: true })));
  const other = { ...normalizeState(file, { strict: true, nativeMode: true }), nativeMode: true, host: {} };
  for (const id of ['bonds', 'quests']) switchSystem(other, id, true);
  for (const [id, { has, live }] of Object.entries(READ)) if (has && !live) {
    if (id !== 'world') assert.ok(has(other, BEFORE), `${id}: from the first reply`);
    assert.equal(has(other, WHILE), id !== 'quests', `${id}: from the second`);
  }
  // Taken in, they do not count a second time where the replies are.
  const again = { ...state, values: structuredClone(copy.values) };
  assert.equal(JSON.stringify(takeInStory({ ...again, values: structuredClone(again.values) }).values['inventory.items']), JSON.stringify(copy.values['inventory.items']));
  st.host.dispose();
});

test('A chat no reply has written in yet is exported as it is', async () => {
  const { st, state } = await story([]);
  const before = JSON.stringify(state.values);
  assert.equal(JSON.stringify(takeInStory({ ...state, values: structuredClone(state.values) }).values), before);
  st.host.dispose();
});

test('A system whose records cannot be brought up to now is exported as it was saved', async () => {
  const { st, state } = await story();
  const host = new Proxy(state.host, { get: (from, name) => { if (name === 'abilities') return { tracking: true, replies: [{ key: 'x', index: 1, get ops() { throw new Error('unreadable'); } }] }; return from[name]; } });
  const copy = takeInStory({ ...state, host, values: structuredClone(state.values) });
  assert.deepEqual(copy.values['abilities.items'], state.values['abilities.items']);
  assert.ok(copy.values['bonds.people'].some(person => person.name === BEFORE.bond));
  st.host.dispose();
});
