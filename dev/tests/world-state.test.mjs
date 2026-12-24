// World State keeps the scene and the people in it; the Inventory keeps only
// the player's belongings and the money they carry. Carrying is limited to
// the hands for everyone, nobody else's belongings are tracked, and each
// other character has a short opinion of the player. While tracking is on,
// each story reply receives both in the original line form and reports
// changes in a hidden <World_Update> / <Inventory_Update> block.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORLD_LIMITS, belongingsParts, castFromPeople, handsParts, handsValue, parseWorldReply, projectWorld, storedWorld, worldPrompt, worldReplyEntries, worldReplyKey, wealthEntries,
} from '../extension/ui/world-model.js';
import { notebookReplyKey, parseNotebookReply, withoutNotebookTail } from '../extension/ui/notebook-model.js';
import { attachWorld, createWorldReader, trackedParts } from '../extension/native-world.js';
import { readEnvelope } from '../extension/story-runtime.js';
import { renderStory, storyDefaults, handleStoryAction } from '../extension/ui/story-panels.js';
import { handleWorldAction } from '../extension/ui/world-panels.js';
import { validateValues, freshChatState, normalizeState } from '../extension/ui/workspace-state.js';

const hidden = (world, inventory = '') => `Mira sets the lantern on the desk. "You found it," she says.\n\n<!--\n<World_Update>\n${world}\n</World_Update>${inventory ? `\n<Inventory_Update>\n${inventory}\n</Inventory_Update>` : ''}\n-->`;
const hud = '<Blocks>\n<World_Update>["' + 'a'.repeat(32) + '",[["location","the desk","Mira sets the lantern on the desk."]]]</World_Update>\n</Blocks>';
const key = n => 'w' + String(n).repeat(16).slice(0, 16);

test('World updates keep carrying to the hands and leave everyone’s belongings out', () => {
  const parsed = parseWorldReply(hidden([
    'Time: Day 3 · Night', 'Loc: The upper gallery', 'Wx: Rain easing', 'Atmosphere: Tense',
    '{{user}}.Hands: the folded letter, a dagger in my belt, rope in the backpack',
    '{{user}}.Inventory: rope, torch, 40 arrows',
    '- **Mira.Mood:** wary', 'Mira.Agenda: keep the cabinet shut',
    'Mira.Hands: a brass key and a lantern, coin pouch on her belt',
    'Mira.Opinion of {{user}}: curious, not yet trusting',
    'Mira.Inventory: three keys, a ledger', 'Mira.Secret: she stole the pages', 'Mira.Gold: 40',
    'Offscreen: Old Tomas = at the north gate', 'Thread+: Find out what the bell means', 'Thread-: find the missing atlas', 'Seed+: something',
  ].join('\n')));
  const sets = parsed.ops.filter(op => op.op === 'set').map(op => [op.who, op.field, op.value]);
  assert.deepEqual(sets, [
    ['{{user}}', 'hands', 'the folded letter'],
    ['Mira', 'mood', 'wary'], ['Mira', 'agenda', 'keep the cabinet shut'],
    ['Mira', 'hands', 'a brass key, a lantern'], ['Mira', 'opinion', 'curious, not yet trusting'],
  ]);
  // Inventory, Secret, Gold and Seed lines are never part of the World State,
  // nor the dagger in the belt, the rope in the backpack or the pouch on the belt.
  assert.equal(parsed.dropped, 8);
  assert.deepEqual(parsed.ops.filter(op => op.op === 'scene').map(op => op.field), ['date', 'clock', 'location', 'weather', 'mood']);
  assert.deepEqual(parsed.ops.find(op => op.op === 'offscreen'), { op: 'offscreen', name: 'Old Tomas', note: 'at the north gate' });
  // At most one thing per hand; anything stowed or worn is not in the hands.
  assert.equal(handsValue('a sword and a shield, a third thing'), 'a sword, a shield');
  assert.equal(handsValue('bread and butter sandwich'), 'bread and butter sandwich');
  assert.equal(handsValue('a pouch on her belt; keys in a pocket'), 'Empty');
  assert.equal(handsValue('nothing'), 'Empty');
  // Which hand holds what: a bag held in the left hand stays, an empty right hand is no item.
  assert.deepEqual(handsParts('Convenience store bag (left), Empty (right)'), { value: 'Convenience store bag (left)', dropped: 0 });
  assert.deepEqual(handsParts('Empty (left), Empty (right)'), { value: 'Empty', dropped: 0 });
  assert.equal(handsValue('Sword (right hand), shield (left)'), 'Sword (right hand), shield (left)');
  assert.equal(handsValue('a pouch (coins, a key)'), 'Empty');
  assert.equal(parseWorldReply(hidden('Mira.View of you: amused')).ops[0].field, 'opinion');
  assert.equal(parseWorldReply(hidden('Mira.Carrying: a candle, a satchel slung over her shoulder')).ops[0].value, 'a candle');
  assert.equal(parseWorldReply(hidden('No changes')), null);
  // A one-turn reader-facing request keeps its JSON World_Update; tracking never takes it.
  assert.equal(parseWorldReply('Mira sets the lantern on the desk.\n' + hud), null);
  const both = hidden('Mira.Mood: calm') + '\n' + hud;
  assert.equal(parseWorldReply(both).ops[0].value, 'calm');
  assert.equal(readEnvelope({ is_user: false, mes: both })?.observations[0].value, 'the desk');
  // The Notebook and World State can share one hidden comment; readers see neither.
  const shared = 'The bell rings.\n<!--\n<Notebook_Update>\nClue T1: the bell rang\n</Notebook_Update>\n<World_Update>\nMira.Mood: startled\n</World_Update>\n-->';
  assert.equal(parseNotebookReply(shared).ops[0].text, 'the bell rang');
  assert.equal(parseWorldReply(shared).ops[0].value, 'startled');
  assert.equal(withoutNotebookTail(shared).trim(), 'The bell rings.');
});

test('Inventory updates track only the player’s items and the money they carry', () => {
  const ops = parseWorldReply(hidden('Time: Night', ['Item+: rope x2 (backpack)', 'Item+: 12 arrows', 'Items+: Rope', 'Item-: bread', 'Item-: arrow x5', 'Item: lantern x1 (hanging from the pack)',
    'Wealth: 12 silvers, 3 gold coins', 'Wealth+: $40', 'Wealth-: 1,250 credits', 'Gold: 5', 'Wealth-: 2 silver', 'Mira.Items: a key'].join('\n'))).ops;
  const stored = storedWorld({ 'inventory.items': [{ name: 'Bread', qty: 2 }, { name: 'Lantern', qty: 1 }], 'inventory.wealth': [{ currency: 'silver', amount: 2 }] });
  const view = projectWorld(stored, [{ key: key(1), index: 4, ops }], { currencies: ['silver', 'gold'] });
  assert.deepEqual(view.items.map(item => [item.name, item.qty, item.note]), [['Bread', 1, ''], ['Lantern', 1, 'hanging from the pack'], ['rope', 3, 'backpack'], ['arrows', 7, '']]);
  // Spending a currency they never had changes nothing; story currencies match singular and plural.
  assert.deepEqual(view.wealth, [{ currency: 'silver', amount: 10 }, { currency: 'gold', amount: 5 }, { currency: 'dollars', amount: 40 }]);
  assert.deepEqual(wealthEntries('1,250 credits, silver 12, €3'), [{ currency: 'credits', amount: 1250 }, { currency: 'silver', amount: 12 }, { currency: 'euros', amount: 3 }]);
  // The inventory keeps up to 60 kinds of items and says when one was left out.
  const full = storedWorld({ 'inventory.items': Array.from({ length: WORLD_LIMITS.items }, (_, i) => ({ name: `Thing ${i}`, qty: 1 })) });
  const over = projectWorld(full, [{ key: key(2), index: 9, ops: parseWorldReply(hidden('Time: Dawn', 'Item+: a new thing')).ops }]);
  assert.equal(over.items.length, WORLD_LIMITS.items);
  assert.deepEqual(over.events, [{ kind: 'items-full', at: 10 }]);
});

test('The scene follows replies in order: names, the player, off screen and back', () => {
  const stored = storedWorld({ 'demo.world.threads': 'Find the missing atlas.\nLearn why the gate is closed.', 'world.cast': [{ name: 'Old Tomas', present: true, mood: 'tired' }] });
  const first = parseWorldReply(hidden(['Kai.Position: by the window', 'Kai.Mood: angry', 'Kai.Opinion: x', 'Tomas.Agenda: sell the map', 'Offscreen: Tomas = at the mill', 'Thread-: Find the missing atlas', 'Thread+: Ask about the bell'].join('\n'))).ops;
  const second = parseWorldReply(hidden(['Tomas.Mood: relieved', 'Offscreen-: Mira', 'Mira.Mood: calm', 'Offscreen-: Mira'].join('\n'))).ops;
  const replies = [{ key: key(3), index: 2, ops: first }, { key: key(4), index: 6, ops: second }];
  const view = projectWorld(stored, replies, { playerNames: ['Kai'] });
  // The persona's own name is the player; only Outfit, Position, Condition and Hands are theirs.
  assert.deepEqual([view.player.position, view.player.updatedAt], ['by the window', 3]);
  assert.equal(view.player.mood, undefined);
  const tomas = view.cast.find(person => person.name === 'Old Tomas');
  assert.deepEqual([tomas.present, tomas.note, tomas.agenda, tomas.mood, tomas.updatedAt], [true, '', 'sell the map', 'relieved', 7]);
  assert.equal(view.cast.some(person => person.name === 'Mira'), false);
  assert.deepEqual(view.threads, ['Learn why the gate is closed.', 'Ask about the bell']);
  assert.equal(view.lastUpdate, 7);
  // Replies the author already took in are not applied again.
  assert.equal(projectWorld(stored, replies, { absorbed: [key(3), key(4)] }).lastUpdate, null);
  // A full cast makes room by forgetting whoever has been off screen longest.
  const crowd = storedWorld({ 'world.cast': Array.from({ length: WORLD_LIMITS.cast }, (_, i) => ({ name: `Person ${i}`, present: i !== 5, updatedAt: 2 })) });
  const joined = projectWorld(crowd, [{ key: key(5), index: 3, ops: parseWorldReply(hidden('Newcomer.Mood: shy')).ops }]);
  assert.equal(joined.cast.length, WORLD_LIMITS.cast);
  assert.ok(joined.cast.some(person => person.name === 'Newcomer') && !joined.cast.some(person => person.name === 'Person 5'));
  assert.deepEqual(castFromPeople('Mira, the smith; Tomas').map(person => person.name), ['Mira, the smith', 'Tomas']);
});

test('The AI receives the scene and the inventory separately, in the original lines, bounded in size', () => {
  const view = projectWorld(storedWorld({ ...storyDefaults }), []);
  const text = worldPrompt(view, { user: 'Kai' });
  const world = /<Current_World_State>([\s\S]*?)<\/Current_World_State>/.exec(text)[1];
  assert.match(world, /^Date: Day 3$/m);
  assert.match(world, /^Clock: 18:10$/m);
  assert.match(world, /^Scene phase: Building$/m);
  assert.match(world, /^Arc: Setup$/m);
  assert.match(world, /^Kai\.Hands: The folded note$/m);
  assert.match(world, /^The archive keeper\.Opinion: Curious about you, not yet trusting$/m);
  assert.match(world, /^Offscreen: The ferryman = Gone to fetch his lantern/m);
  assert.doesNotMatch(world, /Inventory|Items|Wealth|silver|Rope|Bread/);
  assert.match(text, /<Current_Inventory>\nWealth: 14 silver, 2 gold\nItems: Folded map \(Coat pocket\); Lantern \(backpack\); Rope \(Backpack\); Bread x2 \(Satchel\); Archive pass \(Belt pouch\)\n/);
  assert.match(text, /Hands is only what is held in the hands right now/);
  assert.match(text, /Never record what anyone else owns or carries beyond their hands/);
  assert.match(text, /<!--\n<World_Update>[\s\S]*Name\.Opinion: how they see Kai now[\s\S]*<\/World_Update>\n<Inventory_Update>[\s\S]*<\/Inventory_Update>\n-->/);
  // Each part only when its block is in the stack.
  assert.doesNotMatch(worldPrompt(view, { user: 'Kai', inventory: false }), /Inventory/);
  assert.doesNotMatch(worldPrompt(view, { world: false }), /World_Update|Current_World_State/);
  assert.equal(worldPrompt(view, { world: false, inventory: false }), '');
  assert.match(worldPrompt(projectWorld(storedWorld({}), []), {}), /nothing is recorded yet, so this roleplay reply’s hidden block is the first fill, in <World_State>: record the scene, \{\{user\}\}/);
  // The largest world stays well under a few thousand tokens.
  const long = 'x'.repeat(400);
  const big = storedWorld({ 'world.cast': Array.from({ length: 24 }, (_, i) => ({ name: `Person ${i}`, present: i < 12, outfit: long, position: long, mood: long, agenda: long, hands: long, opinion: long, note: long })),
    'inventory.items': Array.from({ length: 60 }, (_, i) => ({ name: `Item ${i} ${long}`, qty: 3, note: long })) });
  assert.ok(worldPrompt(projectWorld(big, []), { user: 'Kai' }).length < 30000);
});

function host(values) {
  const map = new Map(), slot = [], events = new Map();
  const on = (name, fn) => events.set(name, [...(events.get(name) || []), fn]);
  const types = ['GENERATION_STARTED', 'CHAT_COMPLETION_SETTINGS_READY', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED'];
  const ctx = { chat: [], scope: 'A', name1: 'Kai', eventTypes: Object.fromEntries(types.map(name => [name, name])), setExtensionPrompt(...args) { slot.push(args); },
    eventSource: { on, off(name, fn) { events.set(name, events.get(name).filter(item => item !== fn)); } } };
  let release = true;
  const config = { getContext: () => ctx, currentScope: () => ctx.scope, storage: { getItem: name => map.get(name) ?? null }, isReleaseSelected: async () => release };
  map.set('A', JSON.stringify({ values }));
  const emit = async (event, ...args) => { for (const fn of events.get(event) ?? []) await fn(...args); };
  return { ctx, map, slot, events, config, emit, setRelease: value => { release = value; } };
}

test('Tracking gives each story reply the world while its blocks are in the stack, and respects swipes', async () => {
  const values = { ...storyDefaults, 'world.tracking': false, 'inventory.tracking': false };
  const f = host(values);
  const world = attachWorld(f.config);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.equal(f.slot.length, 0);
  f.map.set('A', JSON.stringify({ values: { ...values, 'world.tracking': true, 'inventory.tracking': true } }));
  await f.emit('GENERATION_STARTED', 'normal', {}, true);
  await f.emit('GENERATION_STARTED', 'normal', { quiet_prompt: 'x' }, false);
  f.setRelease(false); await f.emit('GENERATION_STARTED', 'normal', {}, false); f.setRelease(true);
  assert.equal(f.slot.length, 0);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  const [slotKey, text, position, depth, scan] = f.slot.at(-1);
  assert.deepEqual([slotKey, position, depth, scan], ['radiance-within:world-state', 1, 0, false]);
  assert.match(text, /^Kai\.Hands: The folded note$/m);
  assert.match(text, /<Current_Inventory>/);
  assert.equal(await f.slot.at(-1)[6](), true);
  await f.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'normal' });
  assert.equal(f.slot.at(-1)[1], '');
  // A reply changes the scene; the next reply sees it, a swipe of it does not.
  f.ctx.chat.push({ is_user: true, mes: 'I take the key.' }, { is_user: false, send_date: 'd1', swipe_id: 0, mes: hidden('Kai.Hands: the brass key\nThe archive keeper.Opinion: furious with you', 'Item+: brass key') });
  assert.deepEqual(world.read().replies.map(reply => [reply.index, reply.part, reply.ops.length]), [[1, 'world', 2], [1, 'inventory', 1]]);
  assert.equal(world.read().user, 'Kai');
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.match(f.slot.at(-1)[1], /^Kai\.Hands: the brass key$/m);
  assert.match(f.slot.at(-1)[1], /The archive keeper\.Opinion: furious with you/);
  assert.match(f.slot.at(-1)[1], /Items: .*brass key/);
  await f.emit('GENERATION_STARTED', 'swipe', {}, false);
  assert.match(f.slot.at(-1)[1], /^Kai\.Hands: The folded note$/m);
  // Only the parts whose blocks are in the stack.
  f.map.set('A', JSON.stringify({ values: { ...values, 'inventory.tracking': true, 'blockStack.order': ['inventory'] } }));
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.doesNotMatch(f.slot.at(-1)[1], /Current_World_State/);
  assert.deepEqual(trackedParts({ 'world.tracking': true, 'blockStack.order': ['world'], 'inventory.items': [] }), { world: true, inventory: false });
  // A chat saved before the Inventory existed tracks it after World State, as its workspace shows; a chat without a workspace tracks nothing.
  assert.deepEqual(trackedParts({ 'blockStack.order': ['world'] }), { world: true, inventory: true });
  assert.deepEqual(trackedParts(null), { world: false, inventory: false });
  // Turning tracking off clears the slot when the workspace saves.
  f.map.set('A', JSON.stringify({ values }));
  world.refresh();
  assert.equal(f.slot.at(-1)[1], '');
  world.dispose();
  assert.ok([...f.events.values()].every(list => !list.length));
  const read = createWorldReader(), chat = [{ is_user: false, mes: hidden('Mira.Mood: calm') }, { is_user: true, mes: hidden('Mira.Mood: user') }];
  assert.deepEqual(read(chat).map(reply => reply.index), [0]);
  chat[0].mes = 'No update.';
  assert.deepEqual(read(chat), []);
  const started = new Date('2026-12-06T05:23:01Z'), live = { send_date: 'x', gen_started: started };
  assert.equal(worldReplyKey(live, 'r'), worldReplyKey(JSON.parse(JSON.stringify(live)), 'r'));
});

// A dialog stand-in: fields by name, plus the editor's own markers.
function dialog(fields, marker = {}) {
  const entries = Object.entries(fields);
  const root = {
    querySelector(selector) {
      const name = /\[name="([^"]+)"\]/.exec(selector)?.[1];
      if (name) return !Object.hasOwn(fields, name) ? null : fields[name]?.bad ? { value: '', validity: { badInput: true } } : { value: String(fields[name]), validity: { badInput: false } };
      const data = /\[data-([a-z]+)\]/.exec(selector)?.[1];
      return data && Object.hasOwn(marker, data) ? { dataset: { [data]: marker[data] } } : null;
    },
    querySelectorAll(selector) {
      if (selector !== '[data-currency]') return [];
      return entries.filter(([name]) => name.startsWith('wealth-') && !name.startsWith('wealth-new')).map(([, value]) => ({ value: value.bad ? '' : String(value.amount), validity: { badInput: !!value.bad }, dataset: { currency: value.currency } }));
    },
  };
  return { closest: () => root, dataset: {} };
}
const ui = (values, replies) => {
  const state = { nativeMode: !!replies, host: replies ? { worldState: { replies, user: 'Kai' } } : null, subtabs: {}, values: { ...structuredClone(storyDefaults), 'world.currencies': ['silver', 'gold'], ...values } };
  const toasts = [], modals = [];
  const api = { state, toast: text => toasts.push(text), modal: options => modals.push(options), closeModal() {}, changed() {}, render() {} };
  return { state, api, toasts, modals };
};

test('The pages show story changes, and the author’s first change takes them in once', () => {
  const replies = [{ key: key(6), index: 8, ops: parseWorldReply(hidden('The archive keeper.Mood: alarmed\nThe archive keeper.Opinion: thinks you are a thief\nMira.Hands: a torch, a pack on her back', 'Item+: brass key (coat pocket)\nWealth-: 4 silver')).ops, dropped: 1 }];
  const { state, api, toasts, modals } = ui({}, replies);
  let html = renderStory('world', state);
  assert.match(html, /thinks you are a thief/);
  assert.match(html, /Reply 9/);
  assert.match(html, /Tracking this chat: last change in reply 9\./);
  assert.match(html, /1 detail was left out because it listed belongings outside the hands/);
  assert.match(html, /2 characters and you/);
  assert.match(html, /Stepped away<\/span><span class="rp-drawer-count">1 person/);
  assert.doesNotMatch(html, /Rope|Bread|silver/);
  html = renderStory('inventory', state);
  assert.match(html, /brass key/);
  assert.match(html, /<strong title="10 silver">10<\/strong>/);
  assert.match(html, /<span>6 items/);
  // Editing a person takes the reply in; In hands keeps only what is held.
  handleWorldAction('world:person-save', dialog({ 'person-name': 'Mira', 'person-where': 'here', 'person-note': '', 'person-outfit': '', 'person-position': 'At the door', 'person-mood': 'calm', 'person-agenda': '', 'person-hands': 'a torch, a pack on her back', 'person-opinion': 'likes you' }, { person: 'Mira' }), api);
  assert.deepEqual(state.values['world.absorbed'], [key(6)]);
  const mira = state.values['world.cast'].find(person => person.name === 'Mira');
  assert.deepEqual([mira.hands, mira.opinion, mira.position], ['a torch', 'likes you', 'At the door']);
  assert.match(toasts.at(-1), /In hands keeps at most two held things/);
  // The latest reply taken in is remembered, so a new version of it cannot count its items and money twice.
  assert.deepEqual([state.values['world.tailIndex'], state.values['world.tailKeys']], [8, [key(6)]]);
  assert.equal(state.values['world.cast'].find(person => person.name === 'The archive keeper').opinion, 'thinks you are a thief');
  assert.ok(state.values['inventory.items'].some(item => item.name === 'brass key'));
  // Items and money are validated; zero amounts of non-story currencies drop out.
  handleWorldAction('world:item-save', dialog({ 'item-name': 'Rope', 'item-qty': '0', 'item-note': '' }, { item: '' }), api);
  assert.match(toasts.at(-1), /Choose how many, from 1 to 9999/);
  handleWorldAction('world:item-save', dialog({ 'item-name': 'rope', 'item-qty': '2', 'item-note': '' }, { item: '' }), api);
  assert.match(toasts.at(-1), /already in the inventory/);
  handleWorldAction('world:wealth-save', dialog({ 'wealth-0': { currency: 'silver', amount: 3 }, 'wealth-1': { currency: 'gold', amount: 0 }, 'wealth-new-name': 'credits', 'wealth-new-amount': '7' }), api);
  assert.deepEqual(state.values['inventory.wealth'], [{ currency: 'silver', amount: 3 }, { currency: 'credits', amount: 7 }]);
  // Turning tracking off keeps what the story did; the AI view is one click away.
  handleWorldAction('world:tracking', { dataset: {} }, api);
  assert.equal(state.values['world.tracking'], false);
  handleWorldAction('world:prompt', { dataset: {} }, api);
  assert.doesNotMatch(modals.at(-1).body, /&lt;Current_World_State&gt;/);
  assert.match(modals.at(-1).body, /&lt;Current_Inventory&gt;/);
  handleWorldAction('world:reset-confirm', { dataset: {} }, api);
  assert.deepEqual([state.values['world.cast'], state.values['demo.world.location']], [[], '']);
  assert.equal(state.values['inventory.items'].length, 6);
});

test('The Inventory is its own block, and the Character Sheet no longer carries belongings', () => {
  const { state, api } = ui({});
  const blocks = renderStory('blocks', state);
  assert.match(blocks, /<h3>Inventory<\/h3>/);
  assert.match(blocks, /Open Inventory/);
  assert.match(blocks, /Open World State/);
  assert.doesNotMatch(JSON.stringify(storyDefaults['blockFields.sheet']), /Gold|Inventory/);
  // Adding the block back puts it right after World State.
  state.values['blockStack.order'] = ['cyoa', 'world', 'quests'];
  handleStoryAction('story:block-add', { dataset: { id: 'inventory' } }, api);
  assert.deepEqual(state.values['blockStack.order'], ['cyoa', 'world', 'inventory', 'quests']);
  // Adding World State back puts it right before the Inventory.
  state.values['blockStack.order'] = ['cyoa', 'inventory', 'quests'];
  handleStoryAction('story:block-add', { dataset: { id: 'world' } }, api);
  assert.deepEqual(state.values['blockStack.order'], ['cyoa', 'world', 'inventory', 'quests']);
});

test('Older workspaces move to the new World State and Inventory without losing anything', () => {
  const old = {
    'demo.world.people': 'Mira, Tomas', 'blockStack.order': ['cyoa', 'world', 'quests', 'inventory'],
    'blockStack.custom': [{ id: 'inventory', label: 'My bag', tag: 'Inventory', kind: 'text', content: 'x', visibility: 'open' }],
    'blockFields.sheet': [{ label: 'HP', type: 'meter', max: 100, start: '100' }, { label: 'Gold', type: 'number', start: '0' }, { label: 'Inventory', type: 'list', start: 'rope' }, { label: 'Luck', type: 'meter', max: 10, start: 'full' }, { label: 'Fame', type: 'meter', max: 10, start: '500' }],
  };
  const clean = validateValues(structuredClone(old));
  assert.deepEqual(clean['world.cast'].map(person => person.name), ['Mira', 'Tomas']);
  assert.deepEqual(clean['blockStack.custom'].map(block => [block.id, block.tag]), [['custom_inventory', 'Inventory_Custom']]);
  assert.deepEqual(clean['blockStack.order'], ['world', 'inventory', 'quests', 'body', 'custom_inventory']);
  // Starting values are numbers within range; belongings left the sheet.
  assert.deepEqual(clean['blockFields.sheet'], [{ label: 'HP', type: 'meter', max: 100, start: 100 }, { label: 'Luck', type: 'meter', max: 10, start: 10 }, { label: 'Fame', type: 'meter', max: 10, start: 10 }]);
  // Once migrated, a deliberate Gold field is the author's own.
  const later = validateValues({ ...clean, 'blockFields.sheet': [{ label: 'Gold', type: 'number', start: 3 }] });
  assert.deepEqual(later['blockFields.sheet'], [{ label: 'Gold', type: 'number', start: 3 }]);
  assert.throws(() => validateValues({ ...clean, 'inventory.wealth': [{ currency: 'silver', amount: -1 }] }), /amount of at least 0/);
  assert.throws(() => validateValues({ ...clean, 'world.cast': [{ name: 'A' }, { name: 'a' }] }), /name used once/);
  assert.deepEqual(validateValues({ ...clean, 'world.absorbed': ['bad', key(7)] })['world.absorbed'], [key(7)]);
  assert.equal(validateValues({ ...clean, 'world.player': { hands: 'a cup, keys in my pocket' } })['world.player'].hands, 'a cup');
  // A new chat starts empty; a saved state round-trips strictly.
  const fresh = freshChatState().values;
  assert.deepEqual([fresh['world.cast'], fresh['inventory.items'], fresh['inventory.wealth'], fresh['world.player'].hands], [[], [], [], '']);
  const round = normalizeState(JSON.parse(JSON.stringify({ schemaVersion: 3, values: clean })), { strict: true });
  assert.deepEqual(round.values['world.cast'], clean['world.cast']);
});

test('Hands, outfits and template lines follow the carrying rule after the review', () => {
  const hands = text => handsParts(text);
  assert.deepEqual(hands('a dagger at her hip'), { value: 'Empty', dropped: 1 });
  assert.deepEqual(hands('a pack of cards'), { value: 'a pack of cards', dropped: 0 });
  assert.deepEqual(hands('backpack (rope, rations)'), { value: 'Empty', dropped: 1 });
  assert.deepEqual(hands('Her hands are empty'), { value: 'Empty', dropped: 0 });
  assert.deepEqual(hands('a torch and a dagger sheathed at her belt'), { value: 'a torch', dropped: 1 });
  assert.deepEqual(hands('a lantern held out'), { value: 'a lantern held out', dropped: 0 });
  assert.deepEqual(hands('a sword, a shield, and a torch'), { value: 'a sword, a shield', dropped: 1 });
  // Money and bag contents are belongings, so an outfit does not carry them.
  assert.deepEqual(belongingsParts('Leather coat, a purse with 30 gold, boots'), { value: 'Leather coat, boots', dropped: 1 });
  assert.deepEqual(belongingsParts('Grey cloak, backpack (rope, rations)'), { value: 'Grey cloak', dropped: 1 });
  // A block copied from the example, or left as [slots], changes nothing.
  assert.equal(parseWorldReply(hidden('Location: [new location]\nName.Mood: [mood]')), null);
  assert.equal(parseWorldReply(hidden('Location: the new place\nTime: the new time')), null);
  assert.equal(parseWorldReply(hidden('Loc: the new place, from the room out, with what kind of building it is, such as kitchen, ground floor, Red Lion inn, Old Town')), null);
});

test('Item lists, bare items, money names, persona names and threads count the way the story means them', () => {
  const stored = storedWorld({ 'world.player': { hands: 'Empty' }, 'world.cast': [{ name: 'Mira', present: true }], 'inventory.items': [{ name: 'Rope', qty: 3 }], 'inventory.wealth': [{ currency: 'silver', amount: 10 }], 'demo.world.threads': 'Find the missing atlas.\nFind the atlas' });
  const list = parseWorldReply(hidden('Mira.Mood: calm', 'Items: rope x2; lantern; nothing yet'));
  assert.deepEqual(list.ops.filter(op => op.op === 'item').map(op => [op.name, op.qty]), [['rope', 2], ['lantern', null]]);
  const message = { send_date: 'd', mes: hidden('Kai.Hands: a lantern\nThread-: Find the atlas', 'Item: rope\nItem+: lantern\nGold: Mira 30\nWealth+: 2 silver') };
  const replies = worldReplyEntries(message, parseWorldReply(message.mes), 5);
  assert.deepEqual(replies.map(reply => [reply.part, reply.index]), [['world', 5], ['inventory', 5]]);
  const view = projectWorld(stored, replies, { playerNames: ['Kai Tanaka'], currencies: ['silver', 'gold'] });
  // The persona's first name is the player; "Item:" without a number keeps the count.
  assert.equal(view.player.hands, 'a lantern');
  assert.deepEqual(view.items.map(item => [item.name, item.qty]), [['Rope', 3], ['lantern', 1]]);
  // Mira's money is not a currency the player carries.
  assert.deepEqual(view.wealth, [{ currency: 'silver', amount: 12 }]);
  assert.equal(view.droppedInventory, 1);
  // Only the exact open goal closes.
  assert.deepEqual(view.threads, ['Find the missing atlas.']);
  // Continue adds a block to the same reply; the first blocks keep their keys, so they are not counted twice.
  const continued = { ...message, mes: message.mes + '\nMore.\n<!--\n<World_Update>\nMira.Mood: wary\n</World_Update>\n-->' };
  const more = worldReplyEntries(continued, parseWorldReply(continued.mes), 5);
  assert.deepEqual(more.slice(0, 2).map(reply => reply.key), replies.map(reply => reply.key));
  assert.equal(new Set(more.map(reply => reply.key)).size, 3);
  // A new version of the last reply the author took in keeps its scene changes but not its item and money changes.
  const swiped = { send_date: 'd', swipe_id: 1, mes: hidden('Location: the cellar', 'Item+: lantern\nWealth+: 2 silver') };
  const tail = { index: 5, keys: replies.map(reply => reply.key) };
  const after = projectWorld(stored, worldReplyEntries(swiped, parseWorldReply(swiped.mes), 5), { tail });
  assert.equal(after.scene.location, 'the cellar');
  assert.deepEqual([after.items.length, after.wealth[0].amount, after.events.map(event => event.kind)], [1, 10, ['replaced']]);
  // The notebook key does not change when the reply also carries world blocks.
  const notebook = '<!--\n<Notebook_Update>\nClue T1: a wet boot print\n</Notebook_Update>\n-->';
  const plain = { send_date: 'd', mes: 'Text.\n' + notebook }, mixed = { send_date: 'd', mes: hidden('Mira.Mood: calm') + '\n' + notebook };
  assert.equal(notebookReplyKey(plain, parseNotebookReply(plain.mes).raw), notebookReplyKey(mixed, parseNotebookReply(mixed.mes).raw));
});

test('The pages refuse near-duplicate names and unreadable money, and ask before removing', () => {
  const { state, api, toasts, modals } = ui({});
  handleWorldAction('world:person-save', dialog({ 'person-name': 'Archive keeper', 'person-where': 'here', 'person-note': '', 'person-outfit': '', 'person-position': '', 'person-mood': '', 'person-agenda': '', 'person-hands': '', 'person-opinion': '' }, { person: '' }), api);
  assert.match(toasts.at(-1), /The archive keeper is already in the World State/);
  assert.equal(state.values['world.cast'].length, storyDefaults['world.cast'].length);
  handleWorldAction('world:item-save', dialog({ 'item-name': 'archive passes', 'item-qty': '1', 'item-note': '' }, { item: '' }), api);
  assert.match(toasts.at(-1), /Archive pass is already in the inventory/);
  // Wealth: unreadable numbers, a new currency without an amount, or one already listed are refused.
  const before = structuredClone(state.values['inventory.wealth']);
  handleWorldAction('world:wealth-save', dialog({ 'wealth-0': { currency: 'silver', bad: true }, 'wealth-1': { currency: 'gold', amount: 2 } }), api);
  assert.match(toasts.at(-1), /Enter an amount of at least 0 for silver/);
  handleWorldAction('world:wealth-save', dialog({ 'wealth-0': { currency: 'silver', amount: 14 }, 'wealth-new-name': 'credits', 'wealth-new-amount': '' }), api);
  assert.match(toasts.at(-1), /Enter how much credits/);
  handleWorldAction('world:wealth-save', dialog({ 'wealth-0': { currency: 'silver', amount: 14 }, 'wealth-new-name': 'Silver coins', 'wealth-new-amount': '3' }), api);
  assert.match(toasts.at(-1), /silver is already listed/);
  const many = Object.fromEntries(Array.from({ length: 13 }, (_, n) => [`wealth-${n}`, { currency: `coin${n}`, amount: 1 }]));
  handleWorldAction('world:wealth-save', dialog(many), api);
  assert.match(toasts.at(-1), /Up to 12 currencies/);
  assert.deepEqual(state.values['inventory.wealth'], before);
  // Removing asks first.
  handleWorldAction('world:person-remove', { dataset: { name: 'The ferryman' } }, api);
  assert.match(modals.at(-1).title, /Remove The ferryman\?/);
  assert.ok(state.values['world.cast'].some(person => person.name === 'The ferryman'));
  handleWorldAction('world:person-remove-confirm', { dataset: { name: 'The ferryman' } }, api);
  assert.ok(!state.values['world.cast'].some(person => person.name === 'The ferryman'));
  handleWorldAction('world:item-remove', { dataset: { name: 'Archive pass' } }, api);
  assert.match(modals.at(-1).title, /Remove Archive pass\?/);
  handleWorldAction('world:item-remove-confirm', { dataset: { name: 'Archive pass' } }, api);
  assert.ok(!state.values['inventory.items'].some(item => item.name === 'Archive pass'));
  // Editors warn before closing with unsaved changes.
  handleWorldAction('world:person-edit', { dataset: { name: 'The archive keeper' } }, api);
  assert.match(modals.at(-1).body, /data-guard-changes/);
  handleWorldAction('world:wealth-edit', { dataset: {} }, api);
  assert.match(modals.at(-1).body, /data-guard-changes/);
});

test('The final review: stowed after a comma, other people’s money, template slots and per-block swipe protection', () => {
  // A part that only says where the last thing went belongs to it.
  for (const text of ['a sword, sheathed at her hip', 'a pistol, holstered', 'a longsword, strapped across his back', 'dagger, tucked into her boot']) assert.equal(handsParts(text).value, 'Empty', text);
  assert.equal(handsParts('a lantern, in her left hand').value, 'a lantern, in her left hand');
  // Template values made of several slots change nothing.
  assert.equal(parseWorldReply(hidden('Time: [time of day] · [day]\nMira.Mood: [mood], [intensity]')), null);
  assert.deepEqual(parseWorldReply(hidden('Loc: the hall', 'Item+: [item name] x[N] ([where it is kept])')).ops.map(op => op.op), ['scene']);
  // Someone else's money never becomes a currency the player carries.
  const stored = storedWorld({ 'world.cast': [{ name: 'Mira Vance' }, { name: 'Old Tomas' }, { name: 'The Gold Merchant' }], 'inventory.wealth': [{ currency: 'silver', amount: 10 }] });
  const money = { send_date: 'd', mes: hidden('Loc: the hall', 'Gold: Mira 30\nWealth: Mira 30\nSilver: Tomas 12\nWealth: Tomas 9\nWealth: Rook 7\nWealth+: 3 gold\nWealth+: Crowns 4\nWealth: 30 Lumens') };
  const view = projectWorld(stored, worldReplyEntries(money, parseWorldReply(money.mes), 2), { currencies: ['silver', 'gold'] });
  assert.deepEqual(view.wealth, [{ currency: 'silver', amount: 10 }, { currency: 'gold', amount: 3 }, { currency: 'Crowns', amount: 4 }, { currency: 'Lumens', amount: 30 }]);
  assert.equal(view.droppedInventory, 5);
  // Swipe protection is per Inventory block: editing only that block of the last reply does not count it twice,
  // and a reply that had no Inventory block when it was taken in counts its new one.
  const base = storedWorld({ 'inventory.items': [{ name: 'rope', qty: 2 }], 'inventory.wealth': [{ currency: 'silver', amount: 5 }] });
  const first = { send_date: 'd', mes: hidden('Loc: the hall', 'Item+: rope x2\nWealth+: 5 silver') };
  const firstEntries = worldReplyEntries(first, parseWorldReply(first.mes), 4);
  const tail = { index: 4, keys: firstEntries.filter(entry => entry.part === 'inventory').map(entry => entry.key) };
  const edited = { send_date: 'd', mes: hidden('Loc: the hall', 'Item+: rope x3\nWealth+: 6 silver') };
  const editedEntries = worldReplyEntries(edited, parseWorldReply(edited.mes), 4);
  const afterEdit = projectWorld(base, editedEntries, { tail, absorbed: firstEntries.map(entry => entry.key) });
  assert.deepEqual([afterEdit.items[0].qty, afterEdit.wealth[0].amount, afterEdit.events.map(event => event.kind)], [2, 5, ['replaced']]);
  const swipe = { send_date: 'd', swipe_id: 1, mes: hidden('Loc: the cellar', 'Item+: brass key\nWealth+: 5 silver') };
  const fresh = projectWorld(base, worldReplyEntries(swipe, parseWorldReply(swipe.mes), 4), { tail: { index: 4, keys: [] } });
  assert.deepEqual([fresh.items.map(item => item.name), fresh.wealth[0].amount], [['rope', 'brass key'], 10]);
});

test('Open threads carry numbers, so a story reply can close one by its number', () => {
  const goals = Array.from({ length: WORLD_LIMITS.threads }, (_, i) => `Goal ${'abcdefgh'[i]} is still open`), last = goals.at(-1);
  const stored = storedWorld({ 'demo.world.threads': goals.join('\n') });
  const said = (lines, index = 1) => ({ ...worldReplyEntries({ send_date: String(index) }, parseWorldReply(hidden(lines)), index)[0] });
  const after = (...lines) => projectWorld(stored, lines.map((text, i) => said(text, i + 1))).threads.map(text => text.replace(/ is still open$/, '').replace('Goal ', ''));
  const prompt = worldPrompt(projectWorld(stored, []), { user: 'Kai' });
  assert.match(prompt, /^Thread #1: Goal a is still open\nThread #2: Goal b is still open$/m);
  assert.match(prompt, /Thread-: #number of a goal/);
  assert.match(prompt, /All 8 open threads are taken: close the ones that are settled/);
  assert.doesNotMatch(worldPrompt(projectWorld(stored, [said('Thread-: #3')]), { user: 'Kai' }), /open threads are taken/);
  // The numbers are the ones of the list the reply was given, whatever it closes first.
  assert.deepEqual(after('Thread-: #2\nThread-: #3'), ['a', 'd', 'e', 'f', 'g', 'h']);
  for (const line of ['Thread-: #2, #3', 'Thread-: #2 and #3', 'Thread-: Thread #2, Thread #3', 'Thread- #2: settled\nThread #3-: settled', 'Thread-: #2 Goal b is still open\nThread-: #3 (done)', 'Thread−: #2\nThread–: #3'])
    assert.deepEqual(after(line), ['a', 'd', 'e', 'f', 'g', 'h'], line);
  // Words win over a wrong number, and a number that is not there closes nothing.
  assert.deepEqual(after('Thread-: #2 Goal c is still open'), ['a', 'b', 'd', 'e', 'f', 'g', 'h']);
  assert.equal(after('Thread-: #9').length, 8);
  // What is settled makes room for what is new, also when the new one is written first.
  assert.deepEqual(after('Thread+: Meet the abbot\nThread-: #8').at(-1), 'Meet the abbot');
  // A listed thread copied back stays as it is; in other words it says what it is now.
  assert.deepEqual(after(`Thread #8: ${last}`).length, 8);
  assert.deepEqual(after('Thread #8: The abbot waits at dawn').slice(-2), ['g', 'The abbot waits at dawn']);
  // The number alone counts as well, each time the one of the list that reply was given.
  assert.deepEqual(after('Thread-: 6'), ['a', 'b', 'c', 'd', 'e', 'g', 'h']);
  assert.deepEqual(after('Thread-: 6', 'Thread-: #1', 'Thread-: 1'), ['c', 'd', 'e', 'g', 'h']);
  // The instruction itself, copied, changes nothing.
  assert.equal(parseWorldReply(hidden('Thread+: a new open goal\nThread-: #number of a goal that is settled or no longer matters')), null);
});
