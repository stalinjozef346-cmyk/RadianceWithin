// The Inventory in a chat: every way a reply may write what came in, went out
// or moved, the first fill, the history, its own switch, and the author's edits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { conditionOf, normalizeInventoryLog, parseWorldReply, placeLabel, projectWorld, recordChange, storedWorld, worldPrompt, worldValues } from '../extension/ui/world-model.js';
import { attachWorld, trackedParts } from '../extension/native-world.js';
import { renderStory, storyDefaults } from '../extension/ui/story-panels.js';
import { handleWorldAction } from '../extension/ui/world-panels.js';
import { changeHistory, inventoryChange } from '../extension/ui/inventory-log.js';
import { normalizeState, validateValues, freshChatState } from '../extension/ui/workspace-state.js';
import { carried } from '../extension/preferences.js';
import { renderWorldCard } from '../extension/host-world-card.js';

const block = lines => `The story goes on.\n\n<!--\n<Inventory_Update>\n${[].concat(lines).join('\n')}\n</Inventory_Update>\n-->`;
const key = n => `w${String(n).padStart(16, '0')}`;
const reply = (lines, index = 4, n = index) => ({ key: key(n), index, part: 'inventory', ops: parseWorldReply(block(lines))?.ops ?? [] });
const world = (lines, { items = [], wealth = [], ...options } = {}) => projectWorld(storedWorld({ 'inventory.items': items, 'inventory.wealth': wealth }), [reply(lines)], { playerNames: ['Natsuki Subaru'], ...options });
const items = view => view.items.map(item => [item.name, item.qty, item.note]);
const money = view => view.wealth.map(entry => [entry.currency, entry.amount]);

test('An item line keeps its name, how many, where it is and how it was got apart', () => {
  for (const [line, ...expected] of [
    ['Item+: Rope x2 (backpack)', 'Rope', 2, 'backpack'], ['Item+: Rope (x2)', 'Rope', 2, ''], ['Item+: Rope (x2) (backpack)', 'Rope', 2, 'backpack'],
    ['Item+: two apples', 'apples', 2, ''], ['Item+: a brass key', 'brass key', 1, ''], ['Item+: 3 of the apples', 'apples', 3, ''], ['Item+: 100 year old wine', '100 year old wine', 1, ''],
    ['Item+: Rope, in his backpack', 'Rope', 1, 'in his backpack'], ['Item+: Phone in his jacket pocket', 'Phone', 1, 'in his jacket pocket'], ['Item+: Rope - in the guest room', 'Rope', 1, 'in the guest room'],
    ['Item+: Letter from Emilia', 'Letter from Emilia', 1, ''], ['Item+: Letter, sealed', 'Letter, sealed', 1, ''], ['Item+: Painting of a ship at sea', 'Painting of a ship at sea', 1, ''], ['Item+: Silver ring', 'Silver ring', 1, ''],
    ['Item+: Arrow | Qty: 12 | Where: quiver', 'Arrow', 12, 'quiver'], ['Bought: Bread x2', 'Bread', 2, ''], ['**Item+:** Rope x2 (backpack)', 'Rope', 2, 'backpack'], ['Item+: Rope xN (where it is kept)', 'Rope', 1, ''],
  ]) assert.deepEqual(items(world(line)), [expected], line);
  const [tart] = world('- Item+: Apple tart x1 (kitchen table) | Why: a reward from Rem').items;
  assert.deepEqual([tart.name, tart.note, tart.why], ['Apple tart', 'kitchen table', 'a reward from Rem']);
  // The template's own words are never an item.
  assert.deepEqual(items(world('Item+: item name xN (where it is kept) | Why: how they got it')), []);
});

test('One line may hold several things, but a comma inside a name splits nothing', () => {
  assert.deepEqual(items(world('Item+: Carrots x6, potatoes x8')), [['Carrots', 6, ''], ['potatoes', 8, '']]);
  assert.deepEqual(items(world('Item+: 6 carrots, 8 potatoes and 3 onions (sack)')), [['carrots', 6, 'sack'], ['potatoes', 8, 'sack'], ['onions', 3, 'sack']]);
  assert.deepEqual(items(world('Item+: rope; torch x3')), [['rope', 1, ''], ['torch', 3, '']]);
  assert.deepEqual(items(world('Items: Phone (pocket), wallet (pocket), snack x2 (bag)')), [['Phone', 1, 'pocket'], ['wallet', 1, 'pocket'], ['snack', 2, 'bag']]);
});

test('What is lost comes off the right item, one at a time unless the line says otherwise', () => {
  const five = { items: [{ name: 'Apple', qty: 5 }] };
  for (const [line, left] of [['Item-: apple', 4], ['Item-: an apple', 4], ['Item-: Apple x2 | Why: eaten', 3], ['Item-: Apples', 0], ['Item-: Apple (all)', 0], ['Ate: apple', 4]]) assert.equal(world(line, five).items[0]?.qty ?? 0, left, line);
  assert.deepEqual(items(world('Item-: loaf of fresh bread', { items: [{ name: 'Bread', qty: 1 }] })), []);
  assert.deepEqual(items(world('Item-: potato', { items: [{ name: 'Potatoes', qty: 3 }] })), [['Potatoes', 2, '']]);
  // Something gained is a new thing unless it is the same thing.
  assert.deepEqual(items(world('Item+: key', { items: [{ name: 'Brass key', qty: 1 }] })), [['Brass key', 1, ''], ['key', 1, '']]);
  assert.deepEqual(items(world('Item+: berry x2', { items: [{ name: 'Berries', qty: 3 }] })), [['Berries', 5, '']]);
  // Two that fit the same words: neither is guessed at, and the page says so.
  const two = world('Item-: key', { items: [{ name: 'Brass key', qty: 1 }, { name: 'Iron key', qty: 1 }] });
  assert.equal(two.items.length, 2);
  assert.deepEqual(two.events, [{ kind: 'item-unknown', at: 5, name: 'key' }]);
});

test('Money is a total unless it is written as a change, and coins are never an item', () => {
  const purse = { wealth: [{ currency: 'silver', amount: 14 }] };
  for (const line of ['Wealth: -2 silver', 'Wealth: −2 silver', 'Wealth: 14 silver → 12 silver', 'Wealth: 14 → 12 silver', 'Wealth: 12 silver (paid for bread)', 'Wealth-: 2 silver', 'Item-: 2 silver coins', 'Spent: 2 silver on bread', 'Wealth: about 12 silver | Why: rounding']) assert.deepEqual(money(world(line, purse)), [['silver', 12]], line);
  assert.deepEqual(money(world('Item+: 12 silver coins')), [['silver', 12]]);
  assert.deepEqual(money(world('Item+: a gold coin')), [['gold', 1]]);
  assert.deepEqual(items(world('Item+: 12 silver coins')), []);
  assert.deepEqual(money(world('Item+: 5 marks', { currencies: ['marks'] })), [['marks', 5]]);
});

test('Only the player’s own lines count, by their full or first name', () => {
  assert.deepEqual(items(world('Subaru.Item+: Phone (pocket)')), [['Phone', 1, 'pocket']]);
  assert.deepEqual(money(world('Natsuki Subaru.Wealth: 3 gold')), [['gold', 3]]);
  const rem = world('Rem.Item+: Basket');
  assert.deepEqual([rem.items.length, rem.droppedInventory], [0, 1]);
});

test('Places are told apart from what something is like', () => {
  for (const [note, label] of [['in the backpack', 'Backpack'], ['his backpack', 'Backpack'], ['stowed in his satchel', 'Satchel'], ['tied to waistband', 'Waistband'], ['slung over his shoulder', 'Shoulder'], ['on him', ''], ['cracked', ''], ['half empty', ''], ['desk in the guest room', 'Desk in the guest room']]) assert.equal(placeLabel(note), label, note);
  const phone = { items: [{ name: 'Phone', qty: 1, note: 'jacket pocket' }] };
  const cracked = world('Item: Phone (cracked screen)', phone);
  assert.deepEqual([cracked.items[0].note, cracked.log], ['jacket pocket, cracked screen', []]);
  // Both in one bracket, as a story wrote it: one heading for the place, the rest beside the item.
  const [cell] = world('Item+: Cell phone x1 (tracksuit pocket, depleted battery) | Why: Brought from Japan').items;
  assert.deepEqual([placeLabel(cell.note), conditionOf(cell.note)], ['Tracksuit pocket', 'depleted battery']);
  const moved = world('Item: Phone (desk in the guest room) | Why: charging it', phone);
  assert.equal(moved.items[0].note, 'desk in the guest room');
  assert.deepEqual(moved.log, [{ at: 5, kind: 'item', name: 'Phone', from: 1, to: 1, why: 'charging it', where: 'desk in the guest room' }]);
  // The same place in other words is no move.
  assert.deepEqual(world('Item: Phone (in his jacket pocket)', phone).log, []);
});

test('The history keeps what changed and why, once for each thing in a message', () => {
  const view = world(['Item+: Bread x2 | Why: bought at the market', 'Wealth-: 2 silver | Why: bread', 'Item+: apple', 'Item-: apple | Why: eaten'], { wealth: [{ currency: 'silver', amount: 5 }] });
  assert.deepEqual(view.log, [{ at: 5, kind: 'item', name: 'Bread', from: 0, to: 2, why: 'bought at the market' }, { at: 5, kind: 'money', name: 'silver', from: 5, to: 3, why: 'bread' }]);
  assert.deepEqual(view.log.map(inventoryChange), ['Got 2', '−2, 3 now']);
  // It survives saving, and an unreadable entry is refused.
  assert.deepEqual(storedWorld(worldValues(view)).log, view.log);
  assert.throws(() => normalizeInventoryLog([{ at: 1, kind: 'item', name: '', from: 0, to: 1 }], { strict: true }));
  assert.throws(() => validateValues({ ...storyDefaults, 'inventory.log': 'x' }));
  // The author's own change stays apart from the story's in the same message.
  const log = [...view.log];
  recordChange(log, { at: 5, own: true, kind: 'item', name: 'Bread', from: 2, to: 3 });
  assert.deepEqual(log.at(-1), { at: 5, kind: 'item', name: 'Bread', from: 2, to: 3, own: true });
  const html = changeHistory(log, { shown: 2 });
  assert.match(html, /Changed by you/);
  assert.match(html, /1 earlier change</);
  // A story cannot put markup on the page.
  assert.doesNotMatch(changeHistory([{ at: 1, kind: 'item', name: '<img src=x>', from: 0, to: 1, why: '<b>x</b>' }]), /<img|<b>x/);
});

test('The same block twice in one reply counts once', () => {
  const view = projectWorld(storedWorld({}), [reply('Item+: apple x2', 4, 1), reply('Item+: apple x2', 4, 2), reply('Item+: apple x2', 6, 3)]);
  assert.deepEqual(items(view), [['apple', 4, '']]);
});

test('An empty inventory is asked for in full once, then only for changes', () => {
  const ask = view => worldPrompt(view, { user: 'Subaru', world: false });
  const fresh = projectWorld(storedWorld({}), []);
  assert.equal(fresh.inventoryStarted, false);
  assert.match(ask(fresh), /in this reply write everything Subaru already has/);
  for (const line of ['Item+: Phone (pocket)', 'Items: nothing']) {
    const view = projectWorld(storedWorld({}), [reply(line)]);
    assert.equal(view.inventoryStarted, true, line);
    assert.match(ask(view), /Every reply, check: did Subaru pick up, buy, find/);
    assert.doesNotMatch(ask(view), /already has/);
  }
  assert.match(ask(projectWorld(storedWorld({}), [reply('Item+: Phone (in his pocket)')])), /Items: Phone \(pocket\)\n/);
  // Everything used up is an empty inventory, not a new one.
  assert.equal(projectWorld(storedWorld({}), [reply('Item+: apple', 2), reply('Item-: apple', 4)]).inventoryStarted, true);
});

test('World State and Inventory are paused each on its own; an older paused chat keeps both paused', () => {
  const order = { 'blockStack.order': ['world', 'inventory'], 'inventory.items': [] };
  assert.deepEqual(trackedParts({ ...order, 'inventory.tracking': false }), { world: true, inventory: false });
  assert.deepEqual(trackedParts({ ...order, 'world.tracking': false, 'inventory.tracking': true }), { world: false, inventory: true });
  assert.deepEqual(trackedParts({ ...order, 'world.tracking': false }), { world: false, inventory: false });
  const { 'inventory.tracking': unused, ...older } = storyDefaults;
  assert.equal(validateValues({ ...older, 'world.tracking': false })['inventory.tracking'], false);
  assert.equal(validateValues({ ...older })['inventory.tracking'], true);
  assert.equal(carried('inventory.tracking'), true);
  assert.equal(carried('inventory.log'), false);
  assert.deepEqual(freshChatState({ values: { ...storyDefaults, 'inventory.log': [{ at: 1, kind: 'item', name: 'Rope', from: 0, to: 1 }] } }).values['inventory.log'], []);
});

const nativeState = (replies, values = {}) => ({ nativeMode: true, values: { ...storyDefaults, 'inventory.items': [], 'inventory.wealth': [], 'world.currencies': ['silver'], ...values }, host: { worldState: { replies, latest: 9, user: 'Subaru' } } });
const api = state => { const toasts = [], modals = []; return { state, toasts, modals, changed() {}, render() {}, closeModal() {}, toast: text => toasts.push(text), modal: options => modals.push(options) }; };
const dialog = (fields, item = '') => ({ dataset: {}, closest: () => ({ querySelector: selector => selector === '[data-item]' ? { dataset: { item } } : fields[/name="([^"]+)"/.exec(selector)?.[1]] !== undefined ? { value: fields[/name="([^"]+)"/.exec(selector)[1]] } : null, querySelectorAll: () => [] }) });
const named = (name, extra = {}) => ({ dataset: { name, ...extra } });

test('Pausing the Inventory keeps what it holds, leaves the World State on, and skips what was written meanwhile', () => {
  const first = reply('Item+: Phone (pocket)', 3), state = nativeState([first]), tools = api(state);
  handleWorldAction('world:tracking', { dataset: { part: 'inventory' } }, tools);
  assert.deepEqual([state.values['inventory.tracking'], state.values['world.tracking']], [false, true]);
  assert.deepEqual(state.values['inventory.items'].map(item => item.name), ['Phone']);
  assert.match(renderStory('inventory', state), /Tracking is paused for this chat/);
  assert.doesNotMatch(renderStory('world', state), /Tracking is paused for this chat/);
  state.host.worldState.replies = [first, reply('Item+: Torch', 5)];
  assert.doesNotMatch(renderStory('inventory', state), /Torch/);
  handleWorldAction('world:tracking', { dataset: { part: 'inventory' } }, tools);
  assert.equal(state.values['inventory.tracking'], true);
  assert.doesNotMatch(renderStory('inventory', state), /Torch/);
  state.host.worldState.replies.push(reply('Item+: Map', 8));
  assert.match(renderStory('inventory', state), /Map/);
});

test('Your own edits are saved, marked in the history, and never counted twice', () => {
  const state = nativeState([reply(['Item+: apple x2 | Why: from the orchard', 'Wealth: 5 silver'], 3)]), tools = api(state);
  handleWorldAction('world:item-more', named('apple'), tools);
  handleWorldAction('world:item-more', named('apple'), tools);
  assert.deepEqual(state.values['inventory.items'].map(item => [item.name, item.qty, item.why]), [['apple', 4, 'from the orchard']]);
  handleWorldAction('world:item-less', named('apple'), tools);
  assert.deepEqual(state.values['inventory.log'].filter(entry => entry.own), [{ at: 9, kind: 'item', name: 'apple', from: 2, to: 3, own: true }]);
  handleWorldAction('world:item-save', dialog({ 'item-name': 'Rope', 'item-qty': '2', 'item-note': 'in the backpack', 'item-why': 'bought' }), tools);
  handleWorldAction('world:item-save', dialog({ 'item-name': 'Rope', 'item-qty': '2', 'item-note': 'cart', 'item-why': 'bought' }, 'Rope'), tools);
  const rope = state.values['inventory.items'].find(item => item.name === 'Rope');
  assert.deepEqual([rope.qty, rope.note, rope.why], [2, 'cart', 'bought']);
  // The last one asks before it goes.
  handleWorldAction('world:item-save', dialog({ 'item-name': 'Coin purse', 'item-qty': '1', 'item-note': '', 'item-why': '' }), tools);
  handleWorldAction('world:item-less', named('Coin purse'), tools);
  assert.match(tools.modals.at(-1).title, /Remove Coin purse/);
  const page = renderStory('inventory', state);
  assert.match(page, /What happened/);
  assert.match(page, /Changed by you/);
  assert.match(page, /last change in reply 4/);
  // Starting over clears it all and asks the story again.
  handleWorldAction('world:inventory-reset-confirm', { dataset: {} }, tools);
  assert.deepEqual([state.values['inventory.items'], state.values['inventory.wealth'], state.values['inventory.log']], [[], [], []]);
  assert.match(renderStory('inventory', state), /asked to write down everything your character already has/);
  assert.doesNotThrow(() => normalizeState(state));
});

test('The pop-up groups belongings by place, says how each was got, and opens the history in place', () => {
  const view = projectWorld(storedWorld({}), [reply(['Item+: Rope (in the backpack)', 'Item+: Map (backpack) | Why: a gift from Rem', 'Item+: phone'], 3)]);
  const html = renderWorldCard({ active: true, tracking: true, parts: { world: true, inventory: true }, off: [], currencies: ['silver'], user: 'Subaru', view, changes: null }, { tab: 'inventory' });
  assert.equal(html.match(/<h3>Backpack<\/h3>/g).length, 1);
  assert.match(html, /3 items in 2 places/);
  assert.match(html, /<span>Phone/);
  assert.match(html, /A gift from Rem/);
  assert.match(html, /data-rp-fold="inventory-log"/);
  const paused = renderWorldCard({ active: true, tracking: true, parts: { world: true, inventory: false }, off: [], currencies: ['silver'], user: 'Subaru', view, changes: null }, { tab: 'inventory' });
  assert.match(paused, /Inventory tracking is paused/);
  const empty = renderWorldCard({ active: true, tracking: true, parts: { world: true, inventory: true }, off: [], currencies: ['silver'], user: 'Subaru', view: projectWorld(storedWorld({}), []), changes: null }, { tab: 'inventory' });
  assert.match(empty, /The next story reply writes down everything your character already has/);
});

test('A paused Inventory is not sent, and the World State still is', async () => {
  const slot = [], events = new Map();
  const ctx = { chat: [], name1: 'Subaru', eventTypes: { GENERATION_STARTED: 'g' }, setExtensionPrompt(...args) { slot.push(args); }, eventSource: { on: (name, fn) => events.set(name, fn), off() {} } };
  const values = { ...storyDefaults, 'inventory.tracking': false };
  attachWorld({ getContext: () => ctx, currentScope: () => 'A', storage: { getItem: () => JSON.stringify({ values }) }, isReleaseSelected: async () => true });
  await events.get('g')('normal', {}, false);
  assert.match(slot.at(-1)[1], /<Current_World_State>/);
  assert.doesNotMatch(slot.at(-1)[1], /Inventory/);
});
