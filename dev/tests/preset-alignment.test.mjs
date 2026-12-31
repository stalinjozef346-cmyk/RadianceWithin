// The extension fits the Radiance Within preset instead of overriding it:
// the preset orders a reply as dice, panel, story, then one final <Blocks>
// envelope with nothing after it; a <World_Update> holds only changes, with the
// body exactly No changes when nothing changed; a first fill may come as
// <World_State>; sound words sit inside the narration's asterisks; and a
// scheduled plan is never a guaranteed outcome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK_PLACEMENT, locateHiddenBlocks, withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { stripHiddenHistory } from '../extension/history-filter.js';
import { parseWorldReply, projectWorld, storedWorld, worldPrompt } from '../extension/ui/world-model.js';
import { notebookPrompt } from '../extension/ui/notebook-model.js';
import { bondsPrompt, parseBondsReply } from '../extension/ui/bonds-model.js';
import { abilitiesPrompt, parseAbilitiesReply } from '../extension/ui/abilities-model.js';
import { parseSeedsReply, seedsPrompt } from '../extension/ui/seeds-model.js';
import { SOUND_RULE } from '../extension/native-sounds.js';
import { buildStoryRequest, readEnvelope } from '../extension/story-runtime.js';
import { createStoryRequests } from '../extension/story-runtime-requests.js';
import { renderStoryReports } from '../extension/ui/story-panels.js';

const OLD_PLACEMENT = /very end|after everything else/i;

test('every tracker asks for its hidden block after the story and before the final Blocks envelope', () => {
  assert.match(BLOCK_PLACEMENT, /before the final <Blocks> envelope/);
  // The preset wants every hidden update in one comment, so no system may ask for one of its own.
  assert.match(BLOCK_PLACEMENT, /in the one HTML comment all updates share$/);
  const world = worldPrompt(projectWorld(storedWorld({}), []), { user: 'Kai' });
  const inventoryOnly = worldPrompt(projectWorld(storedWorld({}), []), { user: 'Kai', world: false });
  const notebook = notebookPrompt([], { cap: 3 });
  const bonds = bondsPrompt({ people: [], fields: [{ id: 'trust', label: 'Trust', type: 'number', min: 0, max: 100, start: 50 }] }, { user: 'Kai' });
  const abilitiesEmpty = abilitiesPrompt({ items: [] }, { user: 'Kai' });
  const abilities = abilitiesPrompt({ items: [{ id: 'a1', name: 'Ember Ward', type: 'Spell', does: 'A ward of embers.', cost: 'Breath', drawbacks: '', limits: '', pros: [], cons: [], knownBy: [], status: 'active', level: '' }] }, { user: 'Kai' });
  const seedsEmpty = seedsPrompt({ items: [] }, { user: 'Kai' });
  const seeds = seedsPrompt({ items: [{ id: 'S1', kind: 'threat', what: 'The smugglers strike the archive.', when: 'within 3 days', status: 'open', known: false, change: '', plantedAt: 1 }] }, { user: 'Kai' });
  for (const [name, text] of Object.entries({ world, inventoryOnly, notebook, bonds, abilitiesEmpty, abilities, seedsEmpty, seeds })) {
    assert.ok(text.toLowerCase().includes(BLOCK_PLACEMENT.toLowerCase()), name);
    assert.doesNotMatch(text, OLD_PLACEMENT, name);
  }
});

test('World State follows the preset: a <World_State> first fill, then a <World_Update> every roleplay reply with the date and the season, or No changes where the story keeps neither', () => {
  const empty = worldPrompt(projectWorld(storedWorld({}), []), { user: 'Kai' });
  assert.match(empty, /this roleplay reply’s hidden block is the first fill, in <World_State>: record the scene, Kai and everyone present with what the story has shown/);
  assert.match(empty, /<!--\n<World_State>\n[\s\S]*<\/World_State>\n<Inventory_Update>/);
  assert.doesNotMatch(empty, /<World_Update>\n|<\/World_Update>/);
  assert.match(empty, /Later replies report only changes, in <World_Update>\. An OOC reply has no block/);
  const view = projectWorld(storedWorld({ 'inventory.items': [{ name: 'Rope', qty: 1 }] }), []);
  view.scene.location = 'The harbor';
  const started = worldPrompt(view, { user: 'Kai' });
  assert.match(started, /write this hidden block in every roleplay reply/);
  assert.match(started, /When nothing else changed, the World_Update holds only Date and Season\. An OOC reply has no block/);
  assert.match(worldPrompt(view, { user: 'Kai', off: ['date', 'season', 'clock'] }), /its entire body is exactly No changes\. An OOC reply has no block/);
  assert.match(started, /Leave out <Inventory_Update> when the inventory did not change/);
  assert.match(started, /<!--\n<World_Update>\n/);
  assert.doesNotMatch(started, /<World_State>|leave the block out when nothing changed/i);
  // The record is continuity data under the preset's Source-of-Truth, never above what the chat has shown.
  for (const text of [empty, started]) {
    assert.doesNotMatch(text, /current truth/);
    assert.match(text, /where it disagrees with what the chat has shown, the chat is right and this reply’s update corrects the record/);
  }
  // An inventory with nothing recorded is asked for once, in full; after that, only changes.
  assert.match(empty, /Nothing is recorded in it yet, so in this reply write everything Kai already has/);
  assert.doesNotMatch(empty, /Leave out <Inventory_Update> when/);
  const inventoryOnly = worldPrompt(projectWorld(storedWorld({ 'inventory.items': [{ name: 'Rope', qty: 1 }] }), []), { user: 'Kai', world: false });
  assert.match(inventoryOnly, /^Updates: only when the inventory changed in this roleplay reply/m);
  assert.doesNotMatch(inventoryOnly, /No changes|World_Update|World_State>/);
});

test('No changes, with or without quotes, changes nothing and counts nothing as unreadable', () => {
  for (const body of ['No changes', "'No changes'", '"No changes."', '“No changes”']) {
    assert.equal(parseWorldReply(`Mira nods.\n<!--\n<World_Update>\n${body}\n</World_Update>\n-->`), null, body);
    assert.equal(parseBondsReply(`Mira nods.\n<!--\n<Bonds_Update>\n${body}\n</Bonds_Update>\n-->`), null, body);
    assert.equal(parseAbilitiesReply(`Mira nods.\n<!--<Abilities_Update>\n${body}\n</Abilities_Update>-->`), null, body);
    assert.equal(parseSeedsReply(`Mira nods.\n<!--<Seeds_Update>\n${body}\n</Seeds_Update>-->`), null, body);
  }
});

test('a <World_State> first fill is read in a hidden comment or the final Blocks envelope, but never bare', () => {
  const hidden = parseWorldReply('*The harbor is loud.*\n<!--\n<World_State>\nLoc: The harbor\nMira.Mood: Calm\n</World_State>\n-->');
  assert.equal(hidden.blocks.length, 1);
  assert.equal(hidden.blocks[0].part, 'world');
  assert.deepEqual(hidden.ops.map(op => op.op), ['scene', 'set', 'whole']);
  // Megumin Suite is replaced, so the preset's own envelope carries a first fill too (live finding, 2026-12-09).
  const enveloped = parseWorldReply('*The harbor is loud.*\n<Blocks>\n<World_State>\nLoc: The harbor\n</World_State>\n</Blocks>');
  assert.equal(enveloped.blocks.length, 1);
  assert.equal(enveloped.blocks[0].part, 'world');
  assert.equal(withoutHiddenBlocks('*The harbor is loud.*\n<Blocks>\n<World_State>\nLoc: The harbor\n</World_State>\n</Blocks>').trim(), '*The harbor is loud.*');
  assert.equal(parseWorldReply('*The harbor is loud.*\n<World_State>\nLoc: The harbor\n</World_State>'), null);
  // JSON belongs to a one-turn reader-facing request in either form.
  assert.equal(parseWorldReply('Text.\n<!--<World_State>["' + 'a'.repeat(32) + '", []]</World_State>-->'), null);
  // The history the next reply reads drops it like every other hidden block.
  const chat = [{ is_user: false, mes: '*The harbor is loud.*\n<!--\n<World_State>\nLoc: The harbor\n</World_State>\n-->' }];
  assert.equal(stripHiddenHistory(chat, 'normal'), 1);
  assert.equal(chat[0].mes, '*The harbor is loud.*');
});

test('an envelope left empty by its hidden blocks goes with them, and the story report still reads the prose before it', () => {
  assert.equal(withoutHiddenBlocks('Prose.\n<Blocks>\n<Notebook_Update>\nClue T1: dust\n</Notebook_Update>\n</Blocks>').trim(), 'Prose.');
  const chat = [{ is_user: false, mes: 'Prose.\n<Blocks>\n<Seeds_Update>\nAware: S1 | told\n</Seeds_Update>\n</Blocks>' }];
  stripHiddenHistory(chat, 'normal');
  assert.equal(chat[0].mes, 'Prose.');
  // Hidden blocks placed before the final envelope, as the trackers now ask.
  const id = 'b'.repeat(32);
  const message = { is_user: false, mes: `The travelers reach North Gate.\n<!--\n<World_Update>\nNo changes\n</World_Update>\n-->\n<Blocks>\n<Quest_Log>\n${JSON.stringify([id, [['Lost Key', '1/3', 'The travelers reach North Gate with the Lost Key 1/3.']]])}\n</Quest_Log>\n</Blocks>` };
  assert.equal(readEnvelope(message), null); // the quote is not in the prose: rejected for that reason only
  const good = { is_user: false, mes: `The porter offers the Lost Key search.\n<!--\n<Bonds_Update>\nMira.Trust: +1 (kept her word)\n</Bonds_Update>\n-->\n<Blocks>\n<Quest_Log>\n${JSON.stringify([id, [['Lost Key', 'offers', 'The porter offers the Lost Key search.']]])}\n</Quest_Log>\n</Blocks>` };
  assert.equal(readEnvelope(good)?.observations.length, 1);
  assert.ok(locateHiddenBlocks(good.mes).found.some(item => item.name === 'Bonds_Update'));
});

test('Cinematic Sounds puts the bold cue inside the narration’s asterisks, and spoken sounds stay in quotes', () => {
  assert.match(SOUND_RULE, /inside the narration’s single asterisks, keeping the outer pair: \*The latch gives a \*\*click\*\*\.\*/);
  assert.match(SOUND_RULE, /A spoken sound stays inside its quotation marks/);
});

test('a seed’s time coming starts its event without promising how it turns out', () => {
  const text = seedsPrompt({ items: [{ id: 'S1', kind: 'threat', what: 'The smugglers strike the archive.', when: 'within 3 days', status: 'open', known: false, change: '', plantedAt: 1 }] }, { user: 'Kai' });
  assert.doesNotMatch(text, /it happens, whatever/);
  assert.match(text, /Events already set in motion, kept off screen/);
  assert.match(text, /How it turns out still follows its causes and what Kai does: it may fail, and Kai keeps a real chance to act/);
});

test('the one-turn report names the preset’s rules, and is offered only for a Body State that you alone change', async () => {
  assert.match(buildStoryRequest('world', 'c'.repeat(32)), /Follow the preset's OOC and knowledge rules\./);
  assert.doesNotMatch(buildStoryRequest('quest', 'c'.repeat(32)), /release's/);
  const map = new Map(), events = new Map();
  const types = ['GENERATION_STARTED', 'CHAT_COMPLETION_SETTINGS_READY', 'MESSAGE_RECEIVED', 'GENERATION_STOPPED', 'GENERATION_ENDED', 'CHAT_CHANGED'];
  const ctx = { chat: [], scope: 'A', eventTypes: Object.fromEntries(types.map(key => [key, key])), setExtensionPrompt() {},
    eventSource: { on: (key, fn) => events.set(key, [...(events.get(key) || []), fn]), off() {} } };
  const requests = createStoryRequests({ getContext: () => ctx, currentScope: () => ctx.scope, storage: { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }, isReleaseSelected: async () => true });
  const saved = values => map.set('A', JSON.stringify({ values }));
  const order = ['world', 'inventory', 'quests', 'body'], asks = async () => { const out = []; for (const kind of ['world', 'quest', 'body']) out.push(await requests.queue(kind)); return out; };
  // On, each of them reports in every reply already; off, nothing is asked about it.
  saved({ 'blockStack.order': order });
  assert.deepEqual(await asks(), [false, false, false]);
  saved({ 'blockStack.order': order, 'world.tracking': false, 'questState.tracking': false, 'bodyState.enabled': false, 'bodyState.tracking': false });
  assert.deepEqual(await asks(), [false, false, false]);
  saved({ 'blockStack.order': order, 'bodyState.tracking': false });
  assert.deepEqual(await asks(), [false, false, true]);
  requests.dispose();
  // The page has the request button only there.
  const base = { nativeMode: true, host: { storyUpdates: { world: [], reports: [] } } };
  const shown = (page, values = {}) => renderStoryReports(page, { ...base, values: { 'blockStack.order': order, 'storyReports.approvals': [], ...values } });
  assert.deepEqual(['world', 'quests', 'body'].map(page => shown(page)), ['', '', '']);
  const row = { kind: 'world', field: 'Weather', value: 'Rain', index: 1, swipe: 0, sourceId: 'a', revision: 'b' };
  const older = renderStoryReports('world', { ...base, host: { storyUpdates: { world: [row], reports: [] } }, values: { 'blockStack.order': order, 'storyReports.approvals': [] } });
  assert.match(older, /<dt>Weather<\/dt>/);
  assert.doesNotMatch(older, /story:request-report/);
  assert.match(shown('body', { 'bodyState.tracking': false }), /story:request-report/);
  assert.equal(shown('body', { 'bodyState.tracking': false, 'bodyState.enabled': false }), '');
});

test('the follow-ups: preset authority over seeds, available answers, older frames, and the built-in export', async () => {
  const { presetProse } = await import('../extension/story-runtime.js');
  const { buildFramePreset, matchesFrame, matchesOlderFrame } = await import('../extension/release/frame.js');
  const { createVersionStore, loadBuiltinSources } = await import('../extension/release/version-store.js');
  const { notebookPrompt } = await import('../extension/ui/notebook-model.js');
  const { renderDialogueColors } = await import('../extension/ui/dialogue-colors.js');
  const { readFile } = await import('node:fs/promises');
  // Seeds: the author's explicit OOC canon correction still ranks first, as in the preset.
  const seeds = seedsPrompt({ items: [{ id: 'S1', kind: 'threat', what: 'The smugglers strike the archive.', when: 'within 3 days', status: 'open', known: false, change: '', plantedAt: 1 }] }, { user: 'Kai' });
  assert.match(seeds, /an explicit out-of-character canon correction from the author still does/);
  // Notebook: secrecy never hides an answer the scene actually makes available.
  assert.match(notebookPrompt([], { user: 'Kai' }), /Kai finds it\. A truth is safe through where it is and who guards it, never by refusing an answer the scene gives/);
  // The preset's dice block opens the reply; it is not prose, and a report after it is still read.
  assert.equal(presetProse('<Dice>d20: 14</Dice>\n\nThe gate opens.'), 'The gate opens.');
  const id = 'd'.repeat(32);
  assert.equal(readEnvelope({ is_user: false, mes: `<Dice>d20: 14</Dice>\n> Mira will remember that.\n\nThe porter offers the Lost Key search.\n<Blocks>\n<Quest_Log>\n${JSON.stringify([id, [['Lost Key', 'offers', 'The porter offers the Lost Key search.']]])}\n</Quest_Log>\n</Blocks>` })?.observations.length, 1);
  // A Live frame from the build before the Dialogue Colors slot asks for one reinstall, instead of looking edited.
  const older = buildFramePreset({ without: ['dialogueColor'] });
  assert.equal(matchesFrame(older), false);
  assert.equal(matchesOlderFrame(older), true);
  assert.equal(matchesOlderFrame(buildFramePreset()), false);
  const edited = structuredClone(older); edited.prompts[0].content = 'changed';
  assert.equal(matchesOlderFrame(edited), false);
  const devSource = await readFile(new URL('../extension/ui/dev-mode.js', import.meta.url), 'utf8');
  assert.match(devSource, /installed by an earlier Radiance Within, before the Dialogue Colors slot was added/);
  // The Dialogue Colors switch says what it does under each preset.
  const colors = renderDialogueColors({ nativeMode: true, values: { 'addons.color': true, 'dialogueColors.assignments': [] } });
  assert.match(colors, /The story picks a color for every new speaker by itself, and it is saved below/);
  assert.match(colors, /With a fixed Radiance Within preset, also switch on its Dialogue Colors card in Prompt Manager/);
  // Exporting the built-in gives back the original files byte for byte.
  const dir = new URL('../extension/release/sources/', import.meta.url);
  const fetcher = async url => { const bytes = await readFile(url); return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }; };
  let saved = null;
  const store = createVersionStore({ read: () => saved, write: value => { saved = value; }, loadBuiltin: () => loadBuiltinSources(dir, fetcher) });
  assert.equal(await store.ensureLoaded(), true);
  const files = store.exportFiles('builtin-holo-alpha-1');
  assert.equal(files.engineName, 'Radiance Within Holo Alpha 1 - Core Engine and CoT.json');
  assert.equal(files.engineText, await readFile(new URL(files.engineName, dir), 'utf8'));
  assert.equal(files.styleName, 'Radiance Within Holo Alpha 1 - Writing Style.txt');
  assert.equal(files.styleText, await readFile(new URL(files.styleName, dir), 'utf8'));
  // No old preset name is left in the workspace.
  for (const file of ['ui/main.js', 'ui/dev-mode.js']) assert.doesNotMatch(await readFile(new URL('../extension/' + file, import.meta.url), 'utf8'), /R\. Prompt|3\.1\.1[67]/, file);
});
