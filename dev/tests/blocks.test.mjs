// The Blocks page, custom blocks and Character thoughts, and whose color is whose.
// Live findings from the person's SillyTavern, 2026-12-23.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachScene } from '../extension/native-scene.js';
import { bodyOn, bodyTracking } from '../extension/native-body.js';
import { trackedParts } from '../extension/native-world.js';
import { questsTracked } from '../extension/ui/quest-tracking.js';
import { bondsTracked } from '../extension/ui/bonds-model.js';
import { customBlockTags, fieldsOf, keptBlocks, panelBlocks, panelPrompt, parseChatter, parseRows, readPanels, shownBlocks, tagFromName, windowTabs } from '../extension/ui/reply-panels.js';
import { handleStoryAction, renderStory } from '../extension/ui/story-panels.js';
import { freshChatState, validateValues } from '../extension/ui/workspace-state.js';
import { renderLivePanels } from '../extension/ui/live-panels.js';
import { reservedBlockTag } from '../extension/ui/reply-blocks.js';
import { stripHiddenHistory, withoutSecretBlocks } from '../extension/history-filter.js';
import { createColorsReader, lightPage, paletteFor, palettePrompt, paletteRows, parseColorsReply } from '../extension/native-dialogue.js';
import { colorDistance, findSpeaker, freeColors, sameSpeaker } from '../extension/ui/speaker-colors.js';
import { renderDialogueColors } from '../extension/ui/dialogue-colors.js';

const reply = mes => ({ is_user: false, mes }), user = mes => ({ is_user: true, name: 'Subaru', mes });
const wrote = (tag, body) => reply(`Story.\n<!--\n<${tag}>\n${body}\n</${tag}>\n-->`);
const block = (extra = {}) => ({ id: 'blk_1', label: 'Garden', tag: 'Garden', kind: 'fields', desc: '', content: '', visibility: 'open', ...extra });
const chatWith = (blocks, order = blocks.map(item => item.id)) => { const v = freshChatState().values; v['blockStack.custom'] = blocks; v['blockStack.order'] = order; return v; };
const ask = (v, chat = [], options = {}) => { const blocks = panelBlocks(v); return panelPrompt(blocks, { user: 'Subaru', previous: readPanels(chat, blocks), ...options }); };
const rowsOf = (v, chat) => readPanels(chat, panelBlocks(v)).custom.blk_1?.rows?.map(row => `${row.label}: ${row.value}`);

test('Fields are read from a template: names, starting values, hints and lists on one line', () => {
  assert.deepEqual(fieldsOf('Hedge trimmed: 40/100\nWeeds: [few, some or many]\n- **Road**\nHP: [value]'), [
    { label: 'Hedge trimmed', start: '40/100', hint: '', open: false }, { label: 'Weeds', start: '', hint: '[few, some or many]', open: false }, { label: 'Road', start: '', hint: '', open: false }, { label: 'HP', start: '', hint: '[value]', open: false }]);
  assert.deepEqual(fieldsOf('Fuel, distance, days on the road').map(item => item.label), ['Fuel', 'distance', 'days on the road']);
  assert.deepEqual(fieldsOf('[Name]: [what they owe]').map(item => [item.open, item.hint]), [[true, '[what they owe]']]);
  assert.deepEqual(fieldsOf('Fuel: 1\nfuel: 2\n\n'), [{ label: 'Fuel', start: '1', hint: '', open: false }]);
});

test('A custom block without field names is asked for all the same', () => {
  const v = chatWith([block({ label: 'Travel log', tag: 'Travel_log', desc: 'How far Subaru has walked and where to' })]);
  assert.match(ask(v), /<Travel_log>\n\[Name\]: \[value\]\n<\/Travel_log>/);
  assert.match(ask(v), /Travel log \(<Travel_log>\): How far Subaru has walked and where to\. One line for each thing it keeps, as "Name: value", under the same names every time\./);
  assert.match(ask(chatWith([block()])), /for whatever "Garden" stands for in this story/);
  assert.match(ask(v, [wrote('Travel_log', 'Walked: 12 km\nTo: Arlam')]), /Last values: Walked: 12 km; To: Arlam\./);
});

test('Starting values count until a reply writes the field, and each field keeps its last value', () => {
  const v = chatWith([block({ content: 'Hedge trimmed: 40/100\nWeeds: many\nGate' })]);
  assert.match(ask(v), /Hedge trimmed: \[value\]\nWeeds: \[value\]\nGate: \[value\]/);
  assert.match(ask(v), /Write every field each time\. Carry each value forward and change it only when the story does\. Starting values: Hedge trimmed: 40\/100; Weeds: many\./);
  assert.deepEqual(rowsOf(v, []), ['Hedge trimmed: 40/100', 'Weeds: many']);
  const chat = [wrote('Garden', 'Hedge trimmed: 60/100\nWeeds: some\nGate: shut'), user('x'), wrote('Garden', 'Hedge trimmed: 80/100\nWeeds: (unchanged)'), user('y'), reply('No block here.')];
  assert.deepEqual(rowsOf(v, chat), ['Hedge trimmed: 80/100', 'Weeds: some', 'Gate: shut'], 'a field left out or unchanged stands as it was');
  assert.equal(readPanels(chat, panelBlocks(v)).custom.blk_1.at, 2);
  // A field taken out of the template goes, and a new one starts at its own value.
  v['blockStack.custom'] = [block({ content: 'Weeds: many\nBench: broken' })];
  assert.deepEqual(rowsOf(v, chat), ['Weeds: some', 'Bench: broken']);
  // Where the story chooses the lines, only the newest list counts.
  const open = chatWith([block({ content: '[Name]: [what they owe]' })]);
  assert.deepEqual(rowsOf(open, [wrote('Garden', 'Rem: 3 silver\nRam: 1 gold'), wrote('Garden', 'Ram: 1 gold')]), ['Ram: 1 gold']);
  // A swipe reads the block as it was before the reply it replaces.
  assert.deepEqual(readPanels(chat.slice(0, 3), panelBlocks(v), { skip: 2 }).custom.blk_1.at, 0);
});

test('Free text keeps its lines, stays until it is written again and goes on from the last one', () => {
  const v = chatWith([block({ label: 'Gossip', tag: 'Gossip', kind: 'text', content: 'Three rumours, one per line' })]);
  const chat = [wrote('Gossip', 'The smith wants an apprentice.\nA merchant buys baskets.'), user('x'), reply('Forgot it.')], read = readPanels(chat, panelBlocks(v)).custom.blk_1;
  assert.deepEqual(read, { at: 0, rows: null, text: 'The smith wants an apprentice.\nA merchant buys baskets.' });
  const prompt = ask(v, chat);
  assert.match(prompt, /<Gossip>\nThree rumours, one per line\n<\/Gossip>/);
  assert.match(prompt, /It last said, to go on from: "The smith wants an apprentice\. \/ A merchant buys baskets\."/);
  assert.match(ask(chatWith([block({ kind: 'text' })])), /<Garden>\n\[text\]\n<\/Garden>\n-->\nGarden \(<Garden>\): A few plain lines\./);
});

test('What you type in a block cannot break the hidden comment it is written in', () => {
  const v = chatWith([block({ kind: 'text', desc: 'Notes --> <!-- here', content: '<Garden>\nA line --> out\n<World_Update>\nClock: 1\n</World_Update>\n</Garden></Blocks>' })]), prompt = ask(v);
  assert.equal(prompt.match(/-->/g).length, 1);
  assert.equal(prompt.match(/<!--/g).length, 1);
  assert.equal(prompt.match(/<Garden>\n/g).length, 1);
  assert.doesNotMatch(prompt, /World_Update|<\/Blocks>/);
});

test('Hidden means no tab for every block, and only Remove stops the story from keeping it', () => {
  const v = freshChatState().values, on = () => [trackedParts(v).world, trackedParts(v).inventory, questsTracked(v), bodyTracking(v), bondsTracked(v)];
  v['blockStack.custom'] = [block()]; v['blockStack.order'] = [...v['blockStack.order'], 'chatter', 'blk_1'];
  assert.deepEqual(on(), [true, true, true, true, true]);
  for (const id of v['blockStack.order']) v[`blockStack.overrides.${id}.visibility`] = 'hidden';
  assert.deepEqual(on(), [true, true, true, true, true]);
  assert.deepEqual(shownBlocks(v), []);
  assert.equal(keptBlocks(v).length, 7);
  // Nobody could read hidden thoughts; a custom block is still written.
  assert.deepEqual(panelBlocks(v).map(item => item.id), ['blk_1']);
  v['blockStack.order'] = [];
  assert.deepEqual(on(), [false, false, false, false, false]);
  assert.equal(bodyOn(v), false);
  assert.deepEqual(panelBlocks(v), []);
});

test('Thoughts: "None" is none, a second line goes on, and your own character thinks for you', () => {
  assert.deepEqual(parseChatter('None'), []);
  assert.deepEqual(parseChatter('Rem: None\n(no one else present)\n- **Ram**: *Barusu is late.*'), [{ name: 'Ram', text: 'Barusu is late.' }]);
  assert.deepEqual(parseChatter('[Rem]: "He looks tired.\nand he hides it badly: I can tell."\nThe baker: Good boy.'), [{ name: 'Rem', text: 'He looks tired. and he hides it badly: I can tell.' }, { name: 'The baker', text: 'Good boy.' }]);
  assert.deepEqual(parseChatter('Subaru: What a day.\nNatsuki Subaru: Hm.\nYou: Hm.\nRem: Dear.', ['Subaru', 'Natsuki Subaru']), [{ name: 'Rem', text: 'Dear.' }]);
  assert.deepEqual(parseChatter('She will never tell him.'), [{ name: '', text: 'She will never tell him.' }]);
  // SillyTavern takes the sender's own "Mira:" off every line, and cuts a group's reply at another member's "Tomas:".
  assert.deepEqual(parseChatter('Tomas: Good stew.\nHe stayed.', [], 'Mira'), [{ name: 'Tomas', text: 'Good stew.' }, { name: 'Mira', text: 'He stayed.' }]);
  assert.deepEqual(parseChatter('- Mira: He stayed\nafter all.\n- Tomas: Good stew.', [], 'Mira'), [{ name: 'Mira', text: 'He stayed after all.' }, { name: 'Tomas', text: 'Good stew.' }]);
  assert.deepEqual(parseChatter('None', [], 'Mira'), []);
});

test('A tag is made from any name, and none that means something else in a reply', () => {
  assert.equal(tagFromName('Travel log'), 'Travel_log');
  assert.equal(tagFromName('Dziennik podróży: Łódź!'), 'Dziennik_podrozy_Lodz');
  assert.equal(tagFromName('天気'), 'Block');
  assert.equal(tagFromName('天気', new Set(['block'])), 'Block_2');
  assert.equal(tagFromName('Travel log', new Set(['travel_log', 'travel_log_2'])), 'Travel_log_3');
  assert.equal(tagFromName('Summary'), 'Summary_Custom');
  assert.equal(tagFromName('2nd diary'), 'nd_diary');
  for (const tag of ['details', 'Think', 'font', 'Colors_Update']) assert.ok(reservedBlockTag(tag), tag);
  assert.ok(!reservedBlockTag('Weather'));
});

test('The tabs of the window follow the shown blocks, with the ones that come by themselves', () => {
  // Character thoughts and Bonds are in the bar under each reply, not in the window.
  assert.deepEqual(windowTabs(['world', 'inventory', 'chatter', 'bonds'], { abilities: true }), ['world', 'layout', 'inventory', 'abilities']);
  assert.deepEqual(windowTabs(['chatter', 'bonds']), []);
  assert.deepEqual(windowTabs(['blk_1']), ['blk_1']);
  assert.deepEqual(windowTabs(['blk_1'], { abilities: true }), ['blk_1', 'abilities']);
  // Abilities has its own switch, so its tab stays when everything else is off. The floor plan needs the World State.
  assert.deepEqual(windowTabs([], { abilities: true }), ['abilities']);
  assert.deepEqual(windowTabs(['world', 'inventory'], { abilities: true, layout: false }), ['world', 'inventory', 'abilities']);
  assert.deepEqual(windowTabs([]), []);
  // Character State as a tab: after the World State, and only while there is something of it.
  assert.deepEqual(windowTabs(['world', 'inventory', 'chatter', 'bonds'], { people: true }), ['world', 'people', 'layout', 'inventory']);
  assert.deepEqual(windowTabs(['inventory', 'bonds'], { people: true }), ['people', 'inventory']);
  assert.deepEqual(windowTabs(['world'], { people: true }), ['world', 'layout']);
  const html = renderLivePanels({ nativeMode: true, values: {} }, { blocks: [{ id: 'blk_1', label: 'Garden', desc: 'x', custom: true }], tab: 'blk_1', panels: { custom: { blk_1: { at: -1, rows: [{ label: 'Hedge', value: '40/100' }], text: null } } }, world: { cast: [], items: [] } });
  assert.match(html, /Hedge<\/dt><dd><span class="rp-custom-meter">/);
  assert.match(html, /What it starts at\. The next story reply writes it\./);
});

// ------------------------------------------------------------------ page --
function page(values = freshChatState().values, host = null) {
  const state = { nativeMode: true, values, host, subtabs: {} }, log = [], form = {};
  const api = { state, changed: () => { api.saves = (api.saves || 0) + 1; }, render: () => {}, toast: (text, options) => log.push(options?.error ? `! ${text}` : text), modal: view => { api.view = view; }, closeModal: () => { api.view = null; } };
  const el = (data = {}) => { const dialog = { querySelector: selector => { const name = /\[name="([^"]+)"\]/.exec(selector)?.[1]; return name ? (name in form ? { value: form[name] } : null) : selector === '[data-block-id]' ? { dataset: { blockId: form.id || '' } } : null; } }; return { dataset: data, closest: () => dialog }; };
  const act = (name, data) => handleStoryAction(`story:${name}`, el(data), api);
  const save = fields => { for (const key of Object.keys(form)) delete form[key]; Object.assign(form, { 'block-kind': 'fields', 'block-visibility': 'open', 'block-desc': '', 'block-content': '', 'block-tag': '' }, fields); act('block-save'); };
  return { api, state, log, act, save, html: () => renderStory('blocks', state) };
}
test('The page adds, edits, hides, orders and deletes custom blocks, and what it saves is valid', () => {
  const { state, log, act, save, html, api } = page(), v = state.values;
  save({ 'block-name': '' }); assert.equal(log.at(-1), '! Give the block a name.');
  save({ 'block-name': 'Travel log' }); assert.equal(log.at(-1), 'Block added. The next story reply writes it.');
  save({ 'block-name': 'Garden', 'block-content': 'Hedge: 1/2' });
  const [log1, garden] = v['blockStack.custom'];
  assert.notEqual(log1.id, garden.id, 'two blocks made in the same millisecond');
  assert.deepEqual([log1.tag, garden.tag], ['Travel_log', 'Garden']);
  save({ 'block-name': 'Other', 'block-tag': 'garden' }); assert.equal(log.at(-1), '! Another block already uses the tag garden.');
  save({ 'block-name': 'Other', 'block-tag': 'details' }); assert.match(log.at(-1), /^! details already means something else in a reply/);
  save({ id: log1.id, 'block-name': 'Road', 'block-tag': 'Travel_log', 'block-visibility': 'hidden' }); assert.equal(log.at(-1), 'Block saved.');
  assert.deepEqual(v['blockStack.custom'].map(item => item.label), ['Road', 'Garden'], 'an edited block keeps its place');
  assert.match(html(), /<h3>Road<\/h3><span class="s-block-status">No tab\. Every reply still writes it\./);
  assert.match(html(), /Not shown: Road\./);
  save({ id: log1.id, 'block-name': 'Road', 'block-tag': 'Road_log' }); assert.match(log.at(-1), /starts over/);
  act('block-up', { id: garden.id }); assert.equal(v['blockStack.order'].at(-2), garden.id);
  act('block-remove', { id: garden.id }); assert.ok(!v['blockStack.order'].includes(garden.id) && v['blockStack.custom'].length === 2);
  assert.match(html(), /data-action="story:block-add" data-id="blk_\d+(?:_\d)?"/);
  act('block-edit', { id: garden.id }); assert.match(api.view.footer, /story:block-delete"/);
  act('block-delete', { id: garden.id }); assert.match(api.view.title, /Delete Garden\?/);
  act('block-delete-confirm', { id: garden.id });
  assert.deepEqual(v['blockStack.custom'].map(item => item.label), ['Road']);
  assert.ok(!Object.keys(v).some(key => key.includes(garden.id)));
  save({ id: garden.id, 'block-name': 'Garden' }); assert.match(log.at(-1), /gone/);
  assert.doesNotThrow(() => validateValues(v, { strict: true }));
});
test('Each block says whether the story keeps it, and the page shows what the AI receives', () => {
  const { state, act, html, api, log } = page(undefined, { blocks: { user: 'Subaru', panels: { chatter: [{ name: 'Rem', text: 'Dear.' }], custom: { blk_1: { at: 160, rows: [{ label: 'Hedge', value: '80/100' }], text: null } } } } }), v = state.values;
  v['blockStack.custom'] = [block({ content: 'Hedge: 1/2' })]; v['blockStack.order'] = ['world', 'quests', 'body', 'chatter', 'blk_1'];
  v['questState.tracking'] = false; v['bodyState.enabled'] = false; v['blockStack.overrides.world.visibility'] = 'hidden';
  const status = name => new RegExp(`<h3>${name}</h3><span class="s-block-status">([^<]*)`).exec(html())?.[1];
  assert.deepEqual(['World State', 'Quests &amp; Tasks', 'Body State', 'Character thoughts', 'Garden'].map(status), ['No tab. The story still keeps it.', 'Quests &amp; Tasks is off. Switch it on on its page.', 'Body State is off. Switch it on on its page.', 'Written with every reply.', 'Written with every reply.']);
  assert.match(html(), /<span>Reply 161<\/span>Hedge: 80\/100/);
  act('block-prompt'); assert.match(api.view.body, /Last values: Hedge: 80\/100\./);
  act('block-remove', { id: 'world' }); assert.equal(log.at(-1), 'The story no longer keeps World State. Its records stay as they are.');
  act('block-add', { id: 'world' }); act('block-add', { id: 'inventory' }); assert.deepEqual(v['blockStack.order'].slice(-2), ['world', 'inventory']);
});

test('In a chat the page reads hidden blocks too, and the window only the shown ones', async () => {
  const v = chatWith([block({ visibility: 'hidden' }), block({ id: 'blk_2', label: 'Gossip', tag: 'Gossip', kind: 'text' })]);
  const ctx = { eventSource: { on() {}, removeListener() {} }, eventTypes: {}, name1: 'Subaru', chat: [user('hi'), reply('S.\n<!--\n<Garden>\nHedge: 2\n</Garden>\n<Gossip>\nA\nB\n</Gossip>\n-->')] };
  const scene = attachScene({ getContext: () => ctx, currentScope: () => 'A', storage: { getItem: () => JSON.stringify({ values: v }) }, isReleaseSelected: async () => true });
  assert.deepEqual(Object.keys(scene.view().panels.custom), ['blk_2']);
  assert.deepEqual(scene.read().panels.custom.blk_1.rows, [{ label: 'Hedge', value: '2' }]);
  assert.equal(scene.read().user, 'Subaru');
});

test('Another extension that summarizes the chat does not get the private thoughts', () => {
  assert.equal(withoutSecretBlocks('He smiled.\n<!--\n<NPC_Inner_Chatter>\nRem: I love him.\n</NPC_Inner_Chatter>\n-->').trim(), 'He smiled.');
  assert.equal(withoutSecretBlocks('He smiled.\n<!--\n<NPC_Inner_Chatter>\nRem: I love him.\nThe old baker: Fool.\n\n*They walk on.*'), 'He smiled.\n<!--\n\n*They walk on.*');
});

// ------------------------------------------------------------ how it is written --
const readOne = (item, chat, extra) => readPanels(chat, panelBlocks(chatWith([item])), extra).custom.blk_1;
const said = (item, chat, extra) => Object.fromEntries((readOne(item, chat, extra)?.rows ?? []).map(row => [row.label, row.value]));
test('Japanese colons and commas, markdown, numbers and wrapped lines are all read', () => {
  assert.deepEqual(said(block({ content: '天気：晴れ\n体力：100/100' }), [wrote('Garden', '天気：雨\n体力：80/100')]), { 天気: '雨', 体力: '80/100' });
  assert.deepEqual(fieldsOf('燃料、距離、日数').map(item => item.label), ['燃料', '距離', '日数']);
  assert.deepEqual(parseChatter('レム：スバルくんが心配です。\n1. Ram: Fool.\n_Felt_: Easy mark.'), [{ name: 'レム', text: 'スバルくんが心配です。' }, { name: 'Ram', text: 'Fool.' }, { name: 'Felt', text: 'Easy mark.' }]);
  const five = block({ content: 'Fuel: 1\nWater: 1\nOil: 1\nGas: 1\nSalt: 1' });
  assert.deepEqual(said(five, [wrote('Garden', '```\n1. Fuel: 30\n__Water__: 5\n`Oil`: 2\n[Gas]: 9\n> **Salt:** 4\n```')]), { Fuel: '30', Water: '5', Oil: '2', Gas: '9', Salt: '4' });
  assert.deepEqual(said(block({ content: 'Road\nParty\nGold' }), [wrote('Garden', 'Road: a muddy track\nand down to the river\nParty:\n- Rem\n- Ram\nGold: 3')]), { Road: 'a muddy track and down to the river', Party: 'Rem, Ram', Gold: '3' });
  assert.deepEqual(said(block({}), [wrote('Garden', '18:30: dinner\n20:00 - bath')]), { '18:30': 'dinner', '20:00': 'bath' });
  assert.deepEqual(fieldsOf('Time (HH:MM): 18:30\nFuel: 40/100').map(item => [item.label, item.start]), [['Time (HH:MM)', '18:30'], ['Fuel', '40/100']]);
  assert.deepEqual(fieldsOf('Fuel: 40/100, Distance: 12 km').map(item => [item.label, item.start]), [['Fuel', '40/100'], ['Distance', '12 km']]);
});
test('A field called after you or the character is found again', () => {
  const hunger = block({ content: "{{user}}'s hunger: 40/100\n{{char}}: calm" }), names = { user: 'Subaru', char: 'Emilia' };
  assert.deepEqual(said(hunger, [wrote('Garden', "Subaru's hunger: 70/100\nEmilia: upset")], { names }), { "Subaru's hunger": '70/100', Emilia: 'upset' });
  assert.match(panelPrompt(panelBlocks(chatWith([hunger])), names), /Subaru's hunger: \[value\]\nEmilia: \[value\][\s\S]*Starting values: Subaru's hunger: 40\/100; Emilia: calm/);
});
test('"Unchanged" and an empty block keep what was there', () => {
  const owed = wrote('Garden', 'Rem: 3 silver\nRam: 1 gold');
  assert.deepEqual(said(block({}), [owed, wrote('Garden', '(unchanged)')]), { Rem: '3 silver', Ram: '1 gold' });
  assert.deepEqual(said(block({}), [owed, wrote('Garden', '')]), { Rem: '3 silver', Ram: '1 gold' });
  assert.deepEqual(said(block({}), [owed, wrote('Garden', 'Rem: 5 silver\nRam: unchanged')]), { Rem: '5 silver', Ram: '1 gold' });
  assert.deepEqual(said(block({}), [owed, wrote('Garden', 'Rem: 5 silver\n(others unchanged)')]), { Rem: '5 silver', Ram: '1 gold' });
  assert.deepEqual(readOne(block({}), [owed, wrote('Garden', 'None')]).rows, []);
  const gossip = block({ kind: 'text' });
  for (const later of ['(unchanged)', '']) assert.equal(readOne(gossip, [wrote('Garden', 'The smith is hiring.'), wrote('Garden', later)]).text, 'The smith is hiring.');
  assert.deepEqual(said(block({ content: 'Gold: 50\n[Name]: [what they owe]' }), [wrote('Garden', 'Rem: 4')]), { Gold: '50', Rem: '4' });
  const long = [wrote('Garden', 'Fuel: 90/100\nGold: 7'), ...Array.from({ length: 300 }, () => wrote('Garden', 'Gold: 8'))];
  assert.deepEqual(said(block({ content: 'Fuel: 40/100\nGold: 1' }), long), { Fuel: '90/100', Gold: '8' });
});
test('Thoughts keep to whoever has them, and yours never show', () => {
  assert.deepEqual(parseChatter('**Rem**:\nHe is kind.\n**Ram**:\nFool.'), [{ name: 'Rem', text: 'He is kind.' }, { name: 'Ram', text: 'Fool.' }]);
  assert.deepEqual(parseChatter('Rem: Dear.\nfelt: easy mark.\nstara kobieta: Biedny.\nDr. Voss (to Ram): Hm.').map(item => item.name), ['Rem', 'felt', 'stara kobieta', 'Dr. Voss (to Ram)']);
  assert.deepEqual(parseChatter('Rem: He looks tired.\nBut one thing is sure: he will return.\nIt is 18:30 already.'), [{ name: 'Rem', text: 'He looks tired. But one thing is sure: he will return. It is 18:30 already.' }]);
  assert.deepEqual(parseChatter('Subaru (to himself): What a day.\nNatsuki Subaru: Hm.\nRem: Dear.', ['Subaru']).map(item => item.name), ['Rem']);
});
test('A panel the card draws with the same tag is not mistaken for yours', () => {
  const chat = [reply('S.\n<!--\n<Status>\nPoison: 7/10\n</Status>\n-->\n<status>\nHP: 100\n</status>')], own = block({ tag: 'Status', content: 'Poison: 1/10' });
  assert.deepEqual(said(own, chat), { Poison: '7/10' });
  stripHiddenHistory(chat, 'normal', ['Status']);
  assert.match(chat[0].mes, /HP: 100/); assert.doesNotMatch(chat[0].mes, /Poison/);
});
test('A long description, a long template and many fields all reach the story', () => {
  const ask = item => panelPrompt(panelBlocks(chatWith([item])));
  assert.match(ask(block({ desc: `${'Track the caravan. '.repeat(40)}Never forget the horses.` })), /horses/);
  assert.match(ask(block({ kind: 'text', content: `${'Write it well. '.repeat(600)}LASTRULE` })), /LASTRULE/);
  assert.match(ask(block({ content: Array.from({ length: 40 }, (_, n) => `F${n}`).join('\n') })), /F39: \[value\]/);
});
test('Deleting a block or changing its tag still leaves its old text out of what the AI reads', () => {
  const { state, act } = page(chatWith([block({}), block({ id: 'blk_2', label: 'Gossip', tag: 'Gossip', kind: 'text' })])), v = state.values;
  act('block-delete', { id: 'blk_1' }); act('block-delete-confirm', { id: 'blk_1' });
  assert.deepEqual(v['blockStack.oldTags'], ['Garden']);
  assert.deepEqual(customBlockTags(v).sort(), ['Garden', 'Gossip']);
  validateValues(v, { strict: true });
});
test('No line, however odd, takes long to read', () => {
  const began = performance.now();
  for (const text of ['-'.repeat(40000) + 'x', '* '.repeat(20000), ' '.repeat(40000) + 'x', '_'.repeat(20000) + 'x', '*'.repeat(20000) + ':']) {
    parseChatter(text); parseRows(text); fieldsOf(text); parseColorsReply(`<!--\n<Colors_Update>\n${text}\n</Colors_Update>\n-->`); readOne(block({ kind: 'text' }), [wrote('Garden', text)]);
  }
  assert.ok(performance.now() - began < 1500);
});

// ---------------------------------------------------------------- colors --
test('One person has one color, however much of the name is said', () => {
  assert.ok(sameSpeaker('Julius', 'Julius Juukulius') && sameSpeaker('Lord Roswaal', 'Roswaal') && sameSpeaker('The Baker', 'baker'));
  assert.ok(!sameSpeaker('The old woman', 'The old woman in green') && !sameSpeaker('The baker', "The baker's wife") && !sameSpeaker('The older farmhand', 'The younger farmhand'));
  assert.equal(findSpeaker('Natsuki', [{ name: 'Natsuki Subaru' }, { name: 'Natsuki Naoko' }]), null);
  const color = (name, hex) => wrote('Colors_Update', `${name} = ${hex}`), read = createColorsReader();
  assert.deepEqual(read([color('Julius', '#B5A1FF'), color('Julius Juukulius', '#00FF00'), color('Felt', '#F2D08C')]), [{ name: 'Julius Juukulius', color: '#B5A1FF', index: 0 }, { name: 'Felt', color: '#F2D08C', index: 2 }]);
  // What somebody is does not say who, and two names are nobody's longer name.
  for (const [a, b] of [['Bandit', 'Bandit Leader'], ['Guard', 'Guard Captain'], ['Woman', 'Woman in Green'], ['Stark', 'Arya Stark'], ['Rem', 'Rem and Ram'], ['Rem', 'Rem & Ram']]) assert.ok(!sameSpeaker(a, b), `${a} / ${b}`);
  assert.deepEqual(read([color('Rem', '#75BFFF'), color('Rem and Ram', '#C0C0C0'), color('Ram', '#FF94B8')]).map(row => row.name), ['Rem', 'Rem and Ram', 'Ram']);
  // Yours wins under either name, in the prompt and on the page.
  const mine = { 'addons.color': true, 'dialogueColors.assignments': [{ id: 'x', name: 'Julius', color: '#FFFFFF' }] }, story = read([color('Julius Juukulius', '#B5A1FF')]);
  assert.deepEqual(paletteRows(mine, story).map(row => row.color), ['#FFFFFF']);
  assert.doesNotMatch(renderDialogueColors({ nativeMode: true, values: mine, host: { colors: { story }, inspectDialogue: () => [] } }), /Juukulius/);
  assert.deepEqual(parseColorsReply('<!--<Colors_Update>\nName = #RRGGBB\nName = #112233\n**Rem** = #75BFFF\n[Ram]: #FF94B8\n</Colors_Update>-->'), [{ name: 'Rem', color: '#75BFFF' }, { name: 'Ram', color: '#FF94B8' }]);
  assert.deepEqual(parseColorsReply('<!--<Colors_Update>\nGuard #1 = #AA0000\nレム：#75BFFF\nRem: `#75BFFF`\nOtto = "#112233"\n</Colors_Update>-->').map(row => row.name), ['Guard #1', 'レム', 'Rem', 'Otto']);
});
test('With more speakers than fit, a reply hears of those named lately, yours, and the last to speak', () => {
  const chat = Array.from({ length: 40 }, (_, n) => wrote('Colors_Update', `Person${String.fromCharCode(65 + n % 26)}${n} = #${(0x101010 + n * 5000).toString(16)}`));
  chat.push(reply(`<font color="#101010">"Back again."</font>`));
  const rows = paletteRows({ 'dialogueColors.assignments': [{ id: 'm', name: 'Mine', color: '#ABCDEF' }] }, createColorsReader()(chat));
  assert.equal(rows.length, 41);
  const sent = paletteFor(rows, "I look for PersonC2's house.").map(row => row.name);
  assert.equal(sent.length, 24);
  assert.ok(sent.includes('Mine') && sent.includes('PersonC2') && sent.includes('PersonA0') && sent.includes('PersonN39') && !sent.includes('PersonD3'));
  // Part of a name is enough.
  const many = [{ name: 'Julius Juukulius', color: '#B5A1FF', story: true, index: 0 }, ...rows.slice(1).map((row, n) => ({ ...row, index: n + 1 }))];
  assert.ok(paletteFor(many, 'Julius walks in.').some(row => row.name === 'Julius Juukulius') && !paletteFor(many, 'Somebody walks in.').some(row => row.name === 'Julius Juukulius'));
  assert.equal((palettePrompt({ 'addons.color': true, 'dialogueColors.assignments': [] }, createColorsReader()(chat)).match(/^- /gm) ?? []).length, 24);
});
test('New speakers are offered colors far from those in use, for the page they are read on', () => {
  const used = ['#C4A7FF', '#B5A1FF', '#D9A1FF', '#75BFFF', '#FF94B8'], free = freeColors(used);
  assert.equal(free.length, 4);
  for (const color of free) assert.ok(used.every(other => colorDistance(color, other) > 60), color);
  assert.deepEqual(freeColors([]), []);
  const prompt = palettePrompt({ 'addons.color': true, 'dialogueColors.assignments': [] }, [{ name: 'Rem', color: '#75BFFF', index: 1 }]);
  assert.match(prompt, /keep the one they already have in the replies above/);
  assert.match(prompt, /reads well on a dark background and is easy to tell from everyone else's \(#[\dA-F]{6}, .* are still far from all of them\)/);
});
test('A dark theme with dim text is still a dark page', () => {
  const page = (color, ...layers) => {
    const body = {}, chain = [...layers, 'rgba(0, 0, 0, 0)'].reduce((parent, backgroundColor) => ({ parentElement: parent, style: { color, backgroundColor } }), body);
    return { body, defaultView: { getComputedStyle: el => el.style }, querySelectorAll: () => [chain], querySelector: () => null };
  };
  // Outermost layer first. The first one is the person's own theme.
  assert.equal(lightPage(page('rgb(123, 61, 161)', 'rgba(5, 8, 14, 0.45)', 'rgba(8, 13, 16, 0.93)')), false);
  assert.equal(lightPage(page('rgb(220, 220, 210)', 'rgba(23, 23, 23, 1)')), false);
  assert.equal(lightPage(page('rgb(40, 40, 40)', 'rgba(255, 255, 255, 0.8)')), true);
  assert.equal(lightPage(page('rgb(90, 60, 40)', 'rgba(250, 245, 230, 0.95)')), true);
  assert.equal(lightPage(page('rgb(200, 200, 200)', 'rgba(0, 0, 0, 0)')), false);
  assert.equal(lightPage({}), false);
});

test('People whose name is also an ordinary word keep their thoughts', () => {
  const second = name => parseChatter(`Mira: First thought.\n${name}: Second thought.`);
  for (const name of ['Will', 'Bo', 'Can', 'May', 'Ale', 'Will Byers', 'Dr. Will Graham', 'He Xuan', 'So Yeon', 'That Guard', 'No Face', 'The Will', 'Will of Arden', 'Will (to Bo)', '何玄']) assert.deepEqual(second(name), [{ name: 'Mira', text: 'First thought.' }, { name, text: 'Second thought.' }], name);
  assert.deepEqual(parseChatter('Will: Late again.\nBo: Hm.'), [{ name: 'Will', text: 'Late again.' }, { name: 'Bo', text: 'Hm.' }], 'also the first of all');
  // The rest of a thought that has a colon in it still belongs to the thought above.
  for (const name of ['But Mira', 'So Mira', 'So', 'But', 'Well', 'Then', 'He', 'One thing', 'What I want', 'Maybe Will', 'He is sure of one thing', 'It Is']) assert.deepEqual(second(name), [{ name: 'Mira', text: `First thought. ${name}: Second thought.` }], name);
  assert.deepEqual(parseChatter('Mira: Alone.\nNo One: x'), [{ name: 'Mira', text: 'Alone.' }]);
});

test('A guard called Hans is not the guard, and two people are not one, in the other languages as well', () => {
  const color = (name, hex) => wrote('Colors_Update', `${name} = ${hex}`), read = createColorsReader();
  for (const [a, b] of [['Wache', 'Wache Hans'], ['Wächter', 'Wächter Otto'], ['Soldat', 'Soldat Otto'], ['Guardia', 'Guardia Pablo'], ['Marchand', 'Marchand Paul'], ['Стражник', 'Стражник Иван'], ['Strażniczka', 'Strażniczka Anna'], ['兵士', '兵士 ルカ'], ['경비병', '경비병 민준'],
    ['Emilia', 'Emilia e Luca'], ['Emilia', 'Emilia och Lukas'], ['Emilia', 'Emilia en Lukas'], ['Эмилия', 'Эмилия и Лукаш'], ['Емілія', 'Емілія та Лукаш'], ['إميليا', 'إميليا ولوكاش'], ['אמיליה', 'אמיליה ולוקאש']])
    assert.deepEqual(read([color(a, '#AA0000'), color(b, '#00AA00')]).map(row => [row.name, row.color]), [[a, '#AA0000'], [b, '#00AA00']], `${a} / ${b}`);
  // A fuller name is still the same person.
  for (const [a, b] of [['Emilia', 'Emilia Tivey'], ['Julius Juukulius', 'Ritter Julius Juukulius'], ['Hauptmann Voss', 'Hauptmann Karl Voss'], ['Robert', 'Robert E Lee'], ['Эмилия', 'Эмилия Тиви'], ['خالد', 'خالد وليد']]) assert.ok(sameSpeaker(a, b), `${a} / ${b}`);
});
test('While no speaker has a color, the reply is told how to give one', () => {
  const on = { 'addons.color': true, 'dialogueColors.assignments': [] }, first = palettePrompt(on, []);
  assert.match(first, /No speaker has a color yet\. Wrap every spoken quotation[^\n]*<font color="#RRGGBB">"…"<\/font>/);
  assert.doesNotMatch(palettePrompt(on, [{ name: 'Rem', color: '#75BFFF', index: 0 }]), /#RRGGBB">/);
});

test('Thoughts are asked for in lines that SillyTavern’s trimming of names leaves alone', () => {
  assert.match(panelPrompt([{ id: 'chatter' }], { user: 'Ari' }), /<NPC_Inner_Chatter>\n- \[Name\]: [^]*starts with "- "/);
  assert.match(panelPrompt([{ id: 'chatter' }], { user: 'Ari', chatter: 'Name: thought' }), /<NPC_Inner_Chatter>\nName: thought\n[^]*start every line with "- "/);
});

// ------------------------------------------------ the lines as different AIs really write them --
const thinks = (body, players = ['Ari']) => parseChatter(body, players).map(item => [item.name, item.text]);
test('Everybody whose thoughts a reply writes is read under their own name', () => {
  const both = [['Rem', 'He is late.'], ['Ram', 'Hopeless.']];
  for (const body of ['- Rem — He is late.\n- Ram — Hopeless.', '- Rem → He is late.\n- Ram → Hopeless.', '- Rem | He is late.\n- Ram | Hopeless.', '### Rem\nHe is late.\n### Ram\nHopeless.', '**Rem**\nHe is late.\n\n**Ram**\nHopeless.', '- Name: Rem | Thought: He is late.\n- Name: Ram | Thought: Hopeless.', '- Name: Rem\n  Thought: He is late.\n- Name: Ram\n  Thought: Hopeless.', '- Rem thinks: He is late.\n- Ram’s thoughts: Hopeless.', '- Rem: He is late. | Ram: Hopeless.', '*Rem: He is late.*\n*Ram: Hopeless.*', '- Rem: [He is late.]\n- Ram: "Hopeless."'])
    assert.deepEqual(thinks(body), both, body);
  // A thought with a dash in it names nobody.
  assert.deepEqual(thinks('- Rem: He is late.\n- Idiot — he never listens.'), [['Rem', 'He is late. Idiot — he never listens.']]);
  assert.deepEqual(parseChatter('- Fine — whatever he wants.', ['Ari'], 'Mira'), [{ name: '', text: 'Fine — whatever he wants.' }]);
  assert.deepEqual(thinks('- Rem: I told him; Puck: he knows.'), [['Rem', 'I told him; Puck: he knows.']]);
  // Nobody there, nothing new, and the example written back are no thoughts.
  for (const body of ['(No NPCs present)', 'No other characters in the scene.', '- Rem: same as before', "- Rem: [what they really think, or say behind Ari's back]"]) assert.deepEqual(thinks(body), [], body);
  assert.match(panelPrompt([{ id: 'chatter', tag: 'NPC_Inner_Chatter' }], { user: 'Ari' }), /One line for every one of them, up to 8,/);
});
test('A field of a custom block is found however the reply lays the block out', () => {
  const block = { id: 'ship', tag: 'Ship', label: 'Ship', kind: 'fields', content: 'Fuel: 40/100\nWeather: [sun, rain or fog]\nCrew mood: calm', custom: true };
  const says = (body, own = block) => Object.fromEntries((readPanels(['Fuel: 35/100\nWeather: rain\nCrew mood: calm', body].map(text => ({ is_user: false, name: 'A', mes: `We sail on.\n<!--\n<Ship>\n${text}\n</Ship>\n-->` })), [own]).custom.ship?.rows ?? []).map(row => [row.label, row.value]));
  const now = { Fuel: '30/100', Weather: 'fog', 'Crew mood': 'tense' };
  for (const body of ['Fuel: 30/100 | Weather: fog | Crew mood: tense', 'Fuel: 30/100, Weather: fog, Crew mood: tense', 'Fuel - 30/100\nWeather - fog\nCrew mood - tense', '| Field | Value |\n|---|---|\n| Fuel | 30/100 |\n| Weather | fog |\n| Crew mood | tense |', '"Fuel": "30/100",\n"Weather": "fog",\n"Crew mood": "tense"', '{ "Fuel": "30/100", "Weather": "fog", "Crew mood": "tense" }', 'Fuel level: 30/100\nWeather: fog\nMood: tense', 'Fuel (tank): 40/100 → 30/100\nWeather: fog\nCrew-mood: tense', 'Fuel: 30/100 (was 35)\nWeather: fog\nCrew mood: tense'])
    assert.deepEqual(says(body), now, body);
  // What is said once more in other words, or only copied from the template, changes nothing.
  assert.deepEqual(says('Fuel: 30/100\nWeather: [sun, rain or fog]\nCrew mood: unchanged'), { Fuel: '30/100', Weather: 'rain', 'Crew mood': 'calm' });
  // An arrow between words is what the block says, and a field with lines beside it stays apart from them.
  assert.equal(says('Weather: rain → fog').Weather, 'rain → fog');
  const open = { ...block, content: 'Fuel: 40/100\n[Name]: [value]' };
  assert.deepEqual(says('Fuel: 30/100\nFuel reserve: 12', open), { Fuel: '30/100', 'Fuel reserve': '12' });
  const started = Date.now();
  parseRows(`Fuel ${'- '.repeat(20000)}\n${'| a '.repeat(8000)}\n${'x'.repeat(60000)}`, ['Fuel', 'Weather']);
  parseChatter(`- Rem ${'— '.repeat(20000)}\n- ${'Aa '.repeat(9000)}|\n${'; Rem'.repeat(9000)}`, ['Ari']);
  assert.ok(Date.now() - started < 500);
});
