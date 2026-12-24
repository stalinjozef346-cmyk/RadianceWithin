// Reply panels (Character thoughts, custom blocks; Choices and the Character Sheet are gone),
// the pop-up's block-stack tabs, and settings that carry over to new chats.
// Live findings from the person's SillyTavern, 2026-12-09.
import test from 'node:test';
import assert from 'node:assert/strict';
import { panelBlocks, panelPrompt, readPanels, shownBlocks } from '../extension/native-scene.js';
import { renderWorldCard } from '../extension/host-world-card.js';
import { stripHiddenHistory } from '../extension/history-filter.js';
import { freshChatState } from '../extension/ui/workspace-state.js';
import { PREFERENCES_KEY, preferencesOf, withPreferences } from '../extension/preferences.js';

const values = () => freshChatState().values;
const reply = mes => ({ is_user: false, mes });

test('the default block stack asks story replies for no panels, and a saved stack drops the removed Choices', () => {
  const v = values();
  assert.deepEqual(shownBlocks(v).map(block => block.id), ['world', 'inventory', 'quests', 'body', 'bonds']);
  assert.deepEqual(panelBlocks(v), []);
  assert.equal(panelPrompt(panelBlocks(v), { user: 'Subaru', values: v }), '');
  // A stack saved before Choices was removed asks for no choices.
  v['blockStack.order'] = ['cyoa', 'world', 'chatter'];
  assert.deepEqual(shownBlocks(v).map(block => block.id), ['world', 'chatter']);
  const prompt = panelPrompt(panelBlocks(v), { user: 'Subaru', values: v });
  assert.doesNotMatch(prompt, /CYOA|Short suggestion|could do next/);
  assert.match(prompt, /<NPC_Inner_Chatter>/);
});

test('Character thoughts and a custom block are asked for in block-stack order, with last values carried; the removed Character Sheet is not', () => {
  const v = values();
  v['blockStack.order'] = ['chatter', 'world', 'sheet', 'blk_1'];
  v['blockFields.sheet'] = [{ label: 'HP', type: 'meter', max: 100, start: 100 }];
  v['blockStack.custom'] = [{ id: 'blk_1', label: 'Travel log', tag: 'Travel_Log', kind: 'fields', desc: 'Where the road goes', content: 'Road\nDays travelled', visibility: 'open' }];
  const blocks = panelBlocks(v);
  assert.deepEqual(blocks.map(block => block.id), ['chatter', 'blk_1']);
  const chat = [reply('*Prose.*\n<!--\n<NPC_Inner_Chatter>\nEmilia: He seems lost.\n</NPC_Inner_Chatter>\n<Character_Sheet>\nHP: 92/100 (-8 a scrape)\n</Character_Sheet>\n<Travel_Log>\nRoad: North\nDays travelled: 2\n</Travel_Log>\n-->')];
  const previous = readPanels(chat, blocks);
  assert.deepEqual(previous.chatter, [{ name: 'Emilia', text: 'He seems lost.' }]);
  assert.equal(previous.sheet, undefined);
  assert.deepEqual(previous.custom.blk_1.rows.map(row => row.label), ['Road', 'Days travelled']);
  const prompt = panelPrompt(blocks, { user: 'Subaru', values: v, previous });
  assert.ok(prompt.indexOf('<NPC_Inner_Chatter>') < prompt.indexOf('<Travel_Log>'));
  assert.doesNotMatch(prompt, /Character_Sheet|Current sheet/);
  assert.match(prompt, /never copy or repeat them: Emilia: He seems lost\./);
  assert.match(prompt, /Last values: Road: North; Days travelled: 2\./);
  // An old sheet in a reply stays hidden from the history.
  const history = [reply('A.\n<!--\n<Character_Sheet>\nHP: 1/100\n</Character_Sheet>\n-->')];
  assert.equal(stripHiddenHistory(history, 'normal'), 1);
  assert.equal(history[0].mes, 'A.');
});

test('choices in older replies are no longer read, and leave the history the next reply reads', () => {
  const v = values();
  v['blockStack.order'] = ['cyoa', 'world', 'chatter'];
  const chat = [reply('A.\n<!--\n<CYOA>\n1. Run\n2. Hide\n</CYOA>\n<NPC_Inner_Chatter>\nEmilia: Odd boy.\n</NPC_Inner_Chatter>\n-->')];
  const panels = readPanels(chat, shownBlocks(v));
  assert.equal(panels.choices, undefined);
  assert.deepEqual(panels.chatter, [{ name: 'Emilia', text: 'Odd boy.' }]);
  const history = [reply('A.\n<!--\n<CYOA>\n1. Run\n</CYOA>\n-->')];
  assert.equal(stripHiddenHistory(history, 'normal'), 1);
  assert.equal(history[0].mes, 'A.');
});

test('the pop-up shows a tab for each shown block in order, never Choices, Bonds or Character thoughts, and hides switched-off World State parts', () => {
  const v = values();
  v['blockStack.order'] = ['cyoa', ...v['blockStack.order'], 'chatter'];
  const data = { active: true, tracking: true, parts: { world: true, inventory: true }, off: ['weather', 'arc'], currencies: ['gold'], user: 'Subaru',
    view: { scene: { location: 'Market', weather: 'Rain', arc: 'Setup', pace: 'Building' }, player: {}, cast: [], threads: [], items: [], wealth: [{ currency: 'gold', amount: 3 }] } };
  const scene = { blocks: shownBlocks(v), panels: { choices: ['Ask the guard', 'Leave'] }, sheetFields: [] };
  const world = renderWorldCard(data, { tab: 'world', scene });
  assert.deepEqual([...world.matchAll(/data-rw-tab="([^"]+)"/g)].map(match => match[1]), ['world', 'layout', 'inventory', 'quests', 'body']);
  assert.match(world, /Market/);
  assert.doesNotMatch(world, /Rain/);
  assert.doesNotMatch(world, /Arc phase/);
  assert.match(world, /Scene phase/);
  // An old link to the Choices tab opens the first tab instead.
  const old = renderWorldCard(data, { tab: 'cyoa', scene });
  assert.match(old, /data-rw-panel="world"/);
  assert.doesNotMatch(old, /rp-choice|data-act="choose"/);
  const inventory = renderWorldCard(data, { tab: 'inventory', scene });
  assert.match(inventory, /<div class="rp-scene-box is-coin"><span class="rp-scene-label"><svg[^]*?<\/svg>gold<\/span><strong title="3 gold">3<\/strong>/);
  assert.match(inventory, /Nothing carried right now/);
  const quests = renderWorldCard(data, { tab: 'quests', scene, values: v });
  assert.match(quests, /class="qt-journal qt-hud is-compact"/);
  assert.match(quests, /No ongoing quests/);
  const body = renderWorldCard(data, { tab: 'body', scene, values: v });
  assert.match(body, /class="bs-live"[^]*Not assessed yet[^]*Unassessed/);
  assert.match(renderWorldCard(data, { tab: 'world', scene, megumin: true }), /Megumin Suite is also switched on/);
});

test('a new chat starts from the settings saved last, never from tracked story data', () => {
  const saved = freshChatState();
  saved.values['world.currencies'] = ['Holy coins', 'gold'];
  saved.values['blockStack.order'] = ['world', 'chatter'];
  saved.values['blockStack.overrides.chatter.visibility'] = 'hidden';
  saved.values['inventory.items'] = [{ name: 'Phone', qty: 1, note: '' }];
  const prefs = preferencesOf(JSON.stringify(saved));
  assert.ok(prefs && !prefs.includes('Phone'));
  const fresh = withPreferences(freshChatState(), prefs);
  assert.deepEqual(fresh.values['world.currencies'], [], 'each world has its own money');
  assert.deepEqual(fresh.values['blockStack.order'], ['world', 'chatter']);
  assert.equal(fresh.values['blockStack.overrides.chatter.visibility'], 'hidden');
  assert.deepEqual(fresh.values['inventory.items'], []);
  // A damaged copy changes nothing.
  assert.deepEqual(withPreferences(freshChatState(), '{"blockStack.order":"gold"}').values['blockStack.order'], freshChatState().values['blockStack.order']);
  assert.equal(PREFERENCES_KEY, 'radiance-within:preferences');
});

test('an accepted rival reaches every story reply; a proposal alone does not', async () => {
  const { rivalsOf, rivalsPrompt, rivalsView } = await import('../extension/ui/rivals-tracking.js');
  const { acceptRivalProposal, addRivalProposal, exampleRivalProposal } = await import('../extension/ui/rival-model.js');
  const v = freshChatState().values, name = exampleRivalProposal().profile.name;
  const promptOf = data => { const values = { ...v, 'rivalState.data': data }; return rivalsPrompt(rivalsView(values, rivalsOf(values, [])), { user: 'Subaru' }); };
  const pending = addRivalProposal(v['rivalState.data'], exampleRivalProposal());
  assert.ok(!promptOf(pending).includes(name));
  const prompt = promptOf(acceptRivalProposal(pending, exampleRivalProposal().id));
  assert.match(prompt, /People who measure themselves against Subaru:/);
  assert.ok(prompt.includes(name));
  assert.match(prompt, /only when the scene gives them a real reason, never because they are listed/);
});

test('custom reply blocks leave the history the model reads, like the built-in ones', async () => {
  const { stripHiddenHistory } = await import('../extension/history-filter.js');
  const chat = [
    { is_user: false, mes: 'Story.\n<!--\n<CYOA>\n1. Go\n</CYOA>\n<Travel_Log>\nRoad: North\n</Travel_Log>\n-->' },
    { is_user: false, mes: 'Only custom.\n<!--\n<Travel_Log>\nRoad: South\n</Travel_Log>\n-->' },
    { is_user: true, mes: 'I walk.' },
  ];
  assert.equal(stripHiddenHistory(chat, 'normal', ['Travel_Log', 'bad tag', null]), 2);
  assert.equal(chat[0].mes, 'Story.');
  assert.equal(chat[1].mes, 'Only custom.');
  assert.equal(chat[2].mes, 'I walk.');
  const untouched = [{ is_user: false, mes: 'Story.\n<!--\n<Travel_Log>\nRoad\n</Travel_Log>\n-->' }];
  assert.equal(stripHiddenHistory(untouched, 'normal'), 0);
});
