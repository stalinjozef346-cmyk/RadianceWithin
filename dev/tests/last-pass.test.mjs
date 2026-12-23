// The last pass over the extension itself: the removed Lorebook Context page, the
// Preset and Dev mode fixes, repaired copies, reset, and editors that save only what
// was edited.
import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './shell-fixture.mjs';
import { editedField, touched } from '../extension/ui/ui.js';
import { normalizeState, freshChatState, freshState, TAB_IDS, defaultValues } from '../extension/ui/workspace-state.js';
import { storyLore } from '../extension/ui/story-lore.js';
import { loreAbilityChoices } from '../extension/ui/abilities-model.js';
import { versionSections, checkVersion } from '../extension/release/engine-format.js';
import { createVersionStore } from '../extension/release/version-store.js';
import { followingStore } from '../extension/megumin-source.js';
import { attachReleaseRuntime, getReleaseStatus, radianceActive } from '../extension/release-runtime.js';
import { renderStory, storyDefaults } from '../extension/ui/story-panels.js';
import { primeDevMode, renderDevMode } from '../extension/ui/dev-mode.js';

const chat = (values, extra = {}) => ({ ...freshChatState(), ...extra, values: { ...freshChatState().values, ...values } });
const strict = state => normalizeState(state, { strict: true, nativeMode: true });

test('Lorebook Context is gone: old saves and exports open without its data, and its page falls back to Preset', () => {
  assert.ok(!TAB_IDS.includes('lorebooks'));
  assert.ok(!Object.hasOwn(defaultValues, 'loreContext.data'));
  const old = chat({ 'loreContext.data': { books: [{ id: 'w', name: 'World', sourceName: 'w.json', origin: 'import', scope: 'global', mode: 'included', entries: [] }], excluded: [], settings: { scene: 'x', budget: 1200 } }, 'demo.world.location': 'Inn' }, { activeTab: 'lorebooks' });
  const opened = strict(old);
  assert.equal(opened.activeTab, 'preset');
  assert.equal(opened.values['demo.world.location'], 'Inn');
  assert.ok(!Object.hasOwn(opened.values, 'loreContext.data'));
  const h = harness();
  assert.doesNotMatch(h.elements.get('app').innerHTML, /Lorebook Context|data-nav="lorebooks"/);
  assert.doesNotMatch(h.test.searchResults('lorebook'), /data-page="lorebooks"/);
});

test('Abilities and currencies read the lorebooks active in SillyTavern, with or without any', () => {
  assert.deepEqual(storyLore({}), { books: [], excluded: [] });
  const active = { books: [{ id: 'st-persona-me', name: 'Me (SillyTavern, persona)', scope: 'persona', mode: 'included', entries: [{ id: 'uid-1', title: 'Moon Step', keys: [], content: 'Step between shadows.', enabled: true }] }] };
  assert.deepEqual(loreAbilityChoices(storyLore({ host: { activeLore: active } })).map(choice => choice.title), ['Moon Step']);
});

test('An imported workspace from before keeps working when it carries lorebook entries', async () => {
  const h = harness(), state = freshState();
  state.values['demo.world.location'] = 'Castle';
  state.values['loreContext.data'] = { books: [], excluded: [], settings: { scene: '', budget: 1200 } };
  await h.importPayload({ format: 'radiance-within-preview', schemaVersion: 3, state, loreLibrary: [{ digest: 'a'.repeat(64), name: 'World', entries: [] }] });
  assert.equal(h.test.state.values['demo.world.location'], 'Castle');
  assert.ok(!Object.hasOwn(h.test.state.values, 'loreContext.data'));
});

test('A reset says so and stays on Settings', async () => {
  const h = harness();
  h.test.navigate('settings');
  await h.test.action('reset', {}); await h.test.action('confirm-reset', {});
  assert.equal(h.test.state.activeTab, 'settings');
  assert.match(h.elements.get('toasts').children.map(item => item.innerHTML + item.textContent).join(' '), /was reset/);
});

test('A field counts as edited only when it differs from what the editor opened with', () => {
  assert.equal(editedField({ value: 'Inn', defaultValue: 'Inn' }), false);
  assert.equal(editedField({ value: 'Castle', defaultValue: 'Inn' }), true);
  assert.equal(editedField({ type: 'checkbox', checked: true, defaultChecked: true, value: 'on', defaultValue: 'on' }), false);
  assert.equal(editedField({ type: 'checkbox', checked: false, defaultChecked: true, value: 'on', defaultValue: 'on' }), true);
  assert.equal(typeof touched, 'function');
});

test('A repaired copy can be saved again: a building without rooms goes, a milestone without a date stays', () => {
  const sample = structuredClone(defaultValues), growing = sample['familyTree.bots'].find(bot => bot.history.length);
  growing.history[0].createdAt = 'yesterday';
  sample['buildingLayout.locations'][0].rooms = [];
  const broken = { ...freshState(), values: sample };
  assert.throws(() => normalizeState(broken, { strict: true }));
  const repaired = normalizeState(broken, { strict: false });
  const again = normalizeState(repaired, { strict: true });
  assert.equal(again.values['familyTree.bots'].find(bot => bot.id === growing.id).history.length, growing.history.length);
  assert.ok(again.values['buildingLayout.locations'].every(place => place.rooms.length));
});

const section = (version, key) => versionSections(version).find(item => item.key === key).text;
test('An imported V8 to V11 engine gets its writing style where Megumin puts it, once, and V9 its word counts', () => {
  const engine = { label: 'V11 copy', p1: 'Rules.\n<style>\n[[aiprompt]]\n</style>', p2: 'Lean [[v9_lean_min]]-[[v9_lean_max]], full [[v9_full_min]]-[[v9_full_max]].', cot: 'Think.' };
  const result = checkVersion({ engineText: JSON.stringify(engine), styleText: 'Write plainly.' });
  assert.ok(result.ok, result.errors.join(' '));
  assert.equal(section(result.version, 'p1'), 'Rules.\n<style>\nWrite plainly.\n</style>');
  assert.equal(section(result.version, 'p2'), 'Lean 300-400, full 700-1200.');
  assert.equal(section(result.version, 'writing'), '');
  assert.doesNotMatch(result.warnings.join(' '), /aiprompt|v9_/);
  assert.doesNotMatch(result.notes.find(note => note.startsWith('Empty')) ?? '', /Writing Style/);
  // Without the tag the style keeps its own place; without a style the tag goes with its line.
  assert.equal(section({ engine: { p1: 'Rules.' }, style: 'Write plainly.' }, 'writing'), 'Write plainly.');
  assert.equal(section({ engine: { p1: 'Rules.\n[[aiprompt]]\nEnd.' }, style: '' }, 'p1'), 'Rules.\nEnd.');
});

test('Exporting Megumin’s pick does not repeat a style the engine already holds', () => {
  const store = createVersionStore({ read: () => null, write() {}, loadBuiltin: async () => ({ engine: {}, style: '' }) });
  const pick = { id: 'megumin:v11', engineId: 'v11', label: 'Voice', engine: { p1: 'Rules. Write plainly.' }, style: '', pickedStyle: 'Write plainly.' };
  const files = followingStore(store, { followed: () => pick, available: () => pick, following: () => true, setFollow() {} }).exportFiles('megumin:v11');
  assert.equal(files.styleText, ''); assert.equal(files.styleInside, true);
  const again = checkVersion({ engineText: files.engineText, styleText: files.styleText });
  assert.equal(versionSections(again.version).map(item => item.text).join('').split('Write plainly.').length - 1, 1);
  const older = { ...pick, style: 'Write plainly.', engine: { p1: 'Rules.' } };
  assert.equal(followingStore(store, { followed: () => older, available: () => older, following: () => true, setFollow() {} }).exportFiles('megumin:v11').styleText, 'Write plainly.');
});

test('An engine that starts at p2 is not reported as missing', async () => {
  const listeners = new Map();
  const source = { on: (type, fn) => listeners.set(type, [...(listeners.get(type) ?? []), fn]), removeListener() {} };
  const emit = async (type, data) => { for (const fn of listeners.get(type) ?? []) await fn(data); };
  const settings = { preset_settings_openai: 'My V11', prompts: [{ content: '[[prompt1]]\n[[prompt2]]' }] };
  const context = { mainApi: 'openai', chatCompletionSettings: settings, chatId: 'c', chat: [], name1: 'Ari', name2: 'Mira', characterId: 0, groupId: null, eventSource: source,
    eventTypes: { GENERATION_STARTED: 'start', CHAT_COMPLETION_PROMPT_READY: 'prompt', CHAT_COMPLETION_SETTINGS_READY: 'settings' } };
  const warnings = [], before = globalThis.toastr;
  globalThis.toastr = { warning: text => warnings.push(text) };
  const live = { prepare: async () => {}, fillMegumin: async messages => { messages[0].content = 'Second part.'; return new Map([['[[prompt2]]', 'Second part.']]); } };
  const detach = attachReleaseRuntime(context, { live, meguminRunning: () => false });
  try {
    const messages = [{ role: 'system', content: '[[prompt1]]\n[[prompt2]]' }];
    await emit('prompt', { chat: messages, dryRun: false });
    await emit('settings', { type: 'normal', messages, user_name: 'Ari', char_name: 'Mira' });
    assert.equal(getReleaseStatus(context).state, 'complete');
    assert.deepEqual(warnings, []);
  } finally { detach(); globalThis.toastr = before; }
});

test('The warning about an edited preset points to a place that can repair it', async () => {
  const said = [];
  const edited = name => ({ mainApi: 'openai', chatCompletionSettings: { preset_settings_openai: name, prompts: [], prompt_order: [] } });
  const before = globalThis.fetch; globalThis.fetch = async () => { throw new Error('offline'); };
  try {
    assert.equal(await radianceActive(edited('Radiance Within Holo Alpha 1'), { warn: text => said.push(text) }), true);
    assert.equal(await radianceActive(edited('Radiance Within Live'), { warn: text => said.push(text) }), true);
  } finally { globalThis.fetch = before; }
  assert.match(said[0], /restore it from the banner in the workspace/);
  assert.match(said[1], /reinstall it in Dev mode/);
});

test('The Preset page says what is really sent for each kind of preset', () => {
  const page = host => renderStory('preset', { values: structuredClone(storyDefaults), subtabs: {}, host });
  const megumin = page({ presetName: 'Megumin Suite V11 Universal', presetMode: 'megumin', releaseStatus: { state: 'complete' } });
  assert.match(megumin, /fills its \[\[tags\]\]/);
  assert.match(megumin, /Last story request<\/dt><dd>It carried every part/);
  const fixed = page({ presetName: 'Radiance Within Holo Alpha 1', presetMode: 'release', releaseStatus: { state: 'selected-awaiting-request' } });
  assert.match(fixed, /using the fixed <strong>Radiance Within Holo Alpha 1<\/strong>/);
  assert.doesNotMatch(megumin + fixed, /\$\{/);
  assert.match(fixed, /Versions from Dev mode do not reach it/);
  assert.doesNotMatch(megumin + fixed, /attributable|Reported host|Request inspection|observed/);
});

test('Dev mode says that a selected Megumin preset needs no frame, and what the frame leaves out', async () => {
  const pick = { id: 'megumin:v11', label: 'Voice', active: true, megumin: true, engineFile: 'From Megumin Suite', styleFile: 'From the Megumin profile', stats: { sections: 1, chars: 6, tokens: 2 }, modules: [] };
  const frame = { name: 'Radiance Within Live', api: 'chat-completion', installed: true, selected: true, intact: true };
  const dev = { load: async () => ({ activeId: pick.id, versions: [pick], limit: 12, megumin: { following: true, available: true, label: 'Voice' } }), frameStatus: () => frame, version: () => ({ id: pick.id, engine: { p1: 'Rules.' }, style: '' }) };
  const state = { activeTab: 'preset', host: { dev, presetName: 'Megumin Suite V11 Universal', presetMode: 'megumin' } };
  await primeDevMode({ state, render() {} }, { force: true });
  const withMegumin = renderDevMode(state);
  assert.match(withMegumin, /Megumin Suite V11 Universal<\/strong> is selected/);
  assert.match(withMegumin, /You do not need/);
  assert.doesNotMatch(withMegumin, /data-action="dev:install"/);
  state.host.presetMode = 'frame'; state.host.presetName = 'Radiance Within Live';
  assert.match(renderDevMode(state), /what your Megumin profile adds around them \(language, pronouns/);
});

test('no page still sends anyone to the removed Lorebook Context page', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const folder = new URL('../extension/ui/', import.meta.url);
  for (const name of readdirSync(folder)) if (/\.(js|html)$/.test(name)) assert.doesNotMatch(readFileSync(new URL(name, folder), 'utf8'), /Lorebook Context/, name);
});

test('a location that names a spot in a room is read as that room', async () => {
  const { readPlace, savedRoomFor } = await import('../extension/ui/building-track.js');
  const read = line => { const place = readPlace(line); return [place.status, place.building, place.room || place.near]; };
  assert.deepEqual(read("Roswaal's Mansion, kitchen by the preparation table"), ['inside', "Roswaal's Mansion", 'Kitchen']);
  assert.deepEqual(read('Alder Inn, corridor toward the Upper Library'), ['inside', 'Alder Inn', 'Corridor']);
  assert.deepEqual(read("Alder Inn's kitchen beside the hearth"), ['inside', 'Alder Inn', 'Kitchen']);
  assert.deepEqual(read('Kitchen by the window at Alder Inn'), ['inside', 'Alder Inn', 'Kitchen']);
  assert.deepEqual(read('Alder Inn, table in the taproom'), ['inside', 'Alder Inn', 'Taproom']);
  assert.deepEqual(read('Alder Inn, gardens beside the western flower beds'), ['outside', '', 'Alder Inn']);
  assert.deepEqual(read('Garden behind Alder Inn'), ['outside', '', 'Alder Inn']);
  assert.deepEqual(read("Roswaal's Mansion, ground-floor kitchen beside the preparation counter"), ['inside', "Roswaal's Mansion", 'Kitchen']);
  assert.deepEqual(read('Upstairs hallway of Alder Inn'), ['inside', 'Alder Inn', 'Hallway']);
  assert.deepEqual(read('Alder Inn, garden yard on the level practice ground beyond the hedges'), ['outside', '', 'Alder Inn']);
  // Names that only look alike stay whole.
  assert.deepEqual(read('Alder Inn, room at the top of the stairs'), ['inside', 'Alder Inn', 'Room at the top of the stairs']);
  assert.deepEqual(read('Alder Inn, Hall of Mirrors'), ['inside', 'Alder Inn', 'Hall of Mirrors']);
  assert.deepEqual(read('outside Alder Inn'), ['outside', '', 'Alder Inn']);
  // A room saved under the longer name keeps its people.
  const saved = [{ id: 'b', name: 'Alder Inn', rooms: [{ id: 'r1', name: 'Hallway', x: 0, y: 0, width: 4, height: 4 }, { id: 'r2', name: 'Hallway outside the kitchen', x: 4, y: 0, width: 4, height: 4 }] }];
  assert.equal(readPlace('Alder Inn, hallway outside the kitchen', saved).room, 'Hallway outside the kitchen');
  assert.equal(readPlace('Alder Inn, hallway by the coats', saved).room, 'Hallway');
  // A corridor upstairs is the hallway drawn on that floor.
  const plan = { rooms: [{ id: 'h1', name: 'Hallway', kind: 'hall' }, { id: 'h2', name: 'Hallway 2', kind: 'hall', level: 2 }] };
  assert.equal(savedRoomFor(plan, { name: 'Corridor', level: 2 }).id, 'h2');
  assert.equal(savedRoomFor(plan, { name: 'Corridor', level: 1 }).id, 'h1');
  assert.equal(savedRoomFor(plan, { name: 'West corridor', level: 1 }), null);
});
