// "Continue in a new chat", through the simulated SillyTavern: the new chat tells the AI what the
// old one did, counts nothing twice, and the old chat stays as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, tick } from './st-sim.mjs';
import { nextChatPlan, nextName, startOf } from '../extension/next-chat.js';
import { movedPlaces } from '../extension/ui/message-place.js';
import { normalizeState } from '../extension/ui/workspace-state.js';
import { switchSystem, takeInStory } from '../extension/ui/system-switch.js';
import { worldView } from '../extension/ui/world-panels.js';
import { bondsView } from '../extension/ui/bonds-panels.js';
import { SYSTEMS } from '../extension/ui/systems.js';
import { harness } from '../tests/shell-fixture.mjs';

const settle = () => tick(5);
const hidden = text => `Mira nods and pours the tea.\n<!--\n${text.trim()}\n-->`;
const REPLIES = [
  `<World_Update>\nDate: 14 Emberfall 812\nTime: 09:10\nLoc: Arlen Vale, Lantern Rest Inn, Common Room\nOdric.Role: Peddler\nOdric.Position: By the hearth\n</World_Update>
<Inventory_Update>\nItem+: Sealed letter x1 (pack) | Why: bought\nItem+: Rope x3 (pack) | Why: bought\n</Inventory_Update>
<Quests_Update>\nAccepted: The missing caravan | Type: Quest | From: Warden Hale | Goal: Look around 0/3\n</Quests_Update>
<Abilities_Update>\nLearned: Ember Ward | Type: Spell | Does: A shell of warm air | Known to: only Ari\n</Abilities_Update>
<Body_Update>\nLeft arm: injured | bleeding | cut by a scythe\n</Body_Update>
<Bonds_Update>\nSela.Known: Affection 38, Trust 52 (three winters)\n</Bonds_Update>
<Fame_Update>\nDeed: Held the north bridge | Among: Harrow millers | Seen as: admired | Weight: major | Source: a carter | About: It was seen by many.\n</Fame_Update>
<Rivals_Update>\nJulius.New: envious | Cause: competition | Tie: acquaintance | Said: "I will not lose to you." | Wants: to win\n</Rivals_Update>
<Notebook_Update>\nTruth+: The bridge keeper lit the fire himself.\nHidden from: Ari, Mira\n</Notebook_Update>
<Seeds_Update>\nPlanted: S1 | threat | A tax man comes to the inn | When: within 3 days\n</Seeds_Update>
<Family_Update>\nFamily: Edda | Cousin of Ari | Kind: story | Age: 51\n</Family_Update>
<Relations_Update>\nNew: Mildred (baker) & Edwin (miller) | Love interest, warm | He brings flour every week. | Ari knows: yes\n</Relations_Update>
<Colors_Update>\nOdric = #b7894a\n</Colors_Update>`,
  `<World_Update>\nTime: 11:30\nOdric.Position: At the gate\n</World_Update>\n<Bonds_Update>\nSela.Trust: +4 (kept a promise)\n</Bonds_Update>\n<Quests_Update>\nProgress: The missing caravan | Look around 1/3\n</Quests_Update>`,
  `<World_Update>\nTime: 13:00\n</World_Update>\n<Inventory_Update>\nItem-: Rope x1 | Why: used\n</Inventory_Update>`,
  `<World_Update>\nTime: 15:45\n</World_Update>\n<Bonds_Update>\nSela.Affection: +3 (a shared meal)\n</Bonds_Update>`,
  `<World_Update>\nTime: 18:20\n</World_Update>\n<Inventory_Update>\nItem+: Lantern x1 (belt) | Why: found\n</Inventory_Update>\n<Notebook_Update>\nTruth+: The carter was paid.\nHidden from: Ari\n</Notebook_Update>`,
  `<World_Update>\nTime: 20:05\n</World_Update>\n<Bonds_Update>\nSela.Trust: +2 (told the truth)\n</Bonds_Update>\n<Body_Update>\nLeft arm: injured | bandaged | cut by a scythe\n</Body_Update>`,
];
// SillyTavern's side: its chat files, saving one and opening one.
function files(st, list) {
  const saved = new Map(), calls = [];
  st.hostWindow.fetch = async (url, { body }) => {
    const sent = JSON.parse(body); calls.push({ url, sent });
    if (url === '/api/characters/chats') return { ok: true, json: async () => list.map(name => ({ file_name: `${name}.jsonl` })) };
    if (st.refuse) return { ok: false, status: 500, json: async () => ({}) };
    saved.set(sent.file_name, sent.chat); return { ok: true, json: async () => ({ ok: true }) };
  };
  st.hostWindow.localStorage.removeItem = key => st.store.delete(key);
  st.said = [];
  st.hostWindow.toastr = { success: text => st.said.push(text) };
  Object.assign(st.ctx, { uuidv4: () => 'new-integrity', getRequestHeaders: () => ({ 'X-CSRF-Token': 't' }), chatMetadata: { integrity: 'old-integrity' }, async openCharacterChat(name) {
    const [head, ...chat] = structuredClone(saved.get(name));
    Object.assign(st.ctx, { chat, chatId: name, chatMetadata: head.chat_metadata });
    st.ctx.characters[0].chat = name;
    await st.emit('CHAT_CHANGED', name); await tick(30);
  } });
  st.ctx.characters[0].chat = st.ctx.chatId;
  return { saved, calls };
}
async function story(replies = REPLIES, { off = [], list = ['chat-1'], more = 0 } = {}) {
  const st = await boot([{ name: 'Mira', is_user: false, mes: 'Welcome.', send_date: '2026-03-01T09:00:00Z', extra: {}, swipe_id: 0, swipes: ['Welcome.'] }]), slots = new Map();
  st.document.querySelectorAll = () => [];
  Object.assign(st.ctx, { mainApi: 'openai', chatCompletionSettings: { preset_settings_openai: 'Radiance Within Live' }, getPresetManager: () => ({ getSelectedPresetName: () => 'Radiance Within Live', getAllPresets: () => ['Radiance Within Live'] }), setExtensionPrompt: (key, text) => { slots.set(key.replace('radiance-within:', ''), text); } });
  const disk = files(st, list);
  const open = async () => {
    const bridge = await st.bridge(), state = { ...normalizeState(bridge.load() ?? bridge.fresh(), { strict: false, nativeMode: true }), nativeMode: true, host: {} };
    for (const [name, read] of Object.entries({ worldState: 'readWorldState', bonds: 'readBonds', abilities: 'readAbilities', reputation: 'readReputation', rivals: 'readRivals', family: 'readFamily', relations: 'readRelations', seeds: 'readSeeds', body: 'readBody', quests: 'readQuests', notebook: 'readNotebook', colors: 'readColors', writing: 'readWriting' })) Object.defineProperty(state.host, name, { get: () => bridge[read](), enumerable: true });
    const save = async () => { bridge.save({ schemaVersion: 3, values: state.values, subtabs: {}, activeTab: 'world' }); await settle(); };
    return { bridge, state, save };
  };
  const first = await open();
  for (const { id } of SYSTEMS) switchSystem(first.state, id, !off.includes(id));
  await first.save();
  const says = async text => { await st.userSays('Go on.'); await st.generate('normal', { streaming: false, text: hidden(text) }); await settle(); };
  for (const text of replies) await says(text);
  for (let n = 0; n < more; n++) await says(`<World_Update>\nTime: 21:${10 + n}\n</World_Update>`);
  // What a story reply receives now, by slot, with every message number as a mark.
  const asks = async () => { slots.clear(); await st.userSays('Go on.'); await st.emit('GENERATION_STARTED', 'normal', {}, false); await settle(); const sent = new Map(slots); await st.emit('GENERATION_ENDED', st.chat.length); await settle(); st.chat.pop(); return sent; };
  const go = async (count, view) => {
    const { bridge, state } = view ?? await open();
    return bridge.continueChat({ schemaVersion: 3, values: takeInStory({ ...state, values: structuredClone(state.values) }).values, subtabs: {}, activeTab: 'world' }, count);
  };
  return { st, ...disk, open, says, asks, go };
}
// A chat that goes on from saved records is told that they are newer than its messages.
const SAVED = ' It was saved after the chat’s last reply, so what it says now is right, also against older messages.';
const numbers = text => String(text ?? '').replace(SAVED, '').replace(/\b(Reply|reply|message) \d+( of the chat before)?\b|\bearlier(?= (Trust|Affection) )/g, 'Reply #');
const same = (after, before) => { for (const [slot, text] of before) { const now = numbers(after.get(slot)).split('\n'), then = numbers(text).split('\n'); assert.deepEqual(now.filter(line => !then.includes(line)), then.filter(line => !now.includes(line)), slot); assert.equal(now.length, then.length, slot); } };

test('the new chat tells the AI what the old one did, system by system', async () => {
  const { st, saved, calls, asks, go, open } = await story();
  const before = await asks(), old = structuredClone(st.chat), store = [...st.store];
  await go(2);
  assert.equal(st.ctx.chatId, 'chat-1 - Part 2');
  assert.equal(st.said.length, 1);
  assert.deepEqual(st.chat.map(message => message.is_user), [true, false, true, false], 'the last two replies, with what the player wrote before them');
  assert.deepEqual(JSON.parse(JSON.stringify(old.slice(-4))), JSON.parse(JSON.stringify(st.chat)), 'as they were, letter by letter');
  const [head] = saved.get('chat-1 - Part 2');
  assert.deepEqual(head.chat_metadata, { integrity: 'new-integrity', main_chat: 'chat-1' });
  assert.deepEqual(calls.map(call => call.url), ['/api/characters/chats', '/api/chats/save']);
  assert.equal(calls[1].sent.force, false);
  for (const [key, text] of store) if (key.includes('chat-1')) assert.equal(st.store.get(key), text, 'the old chat’s records stay as they were');
  const after = await asks();
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
  same(after, before);
  const { state } = await open(), sela = bondsView(state).people.find(person => person.name === 'Sela');
  assert.deepEqual(sela.values, { Affection: 41, Trust: 56.5 });
  assert.equal(state.values['dialogueColors.assignments'].find(item => item.name === 'Odric')?.color.toLowerCase(), '#b7894a', 'a color the story gave');
  st.host.dispose();
});

test('the story goes on in the new chat: new replies count once, and a new swipe of a copied one takes its changes back', async () => {
  const { st, says, go, open } = await story();
  await go(2);
  await says('<World_Update>\nTime: 21:00\n</World_Update>\n<Bonds_Update>\nSela.Trust: +1 (a song)\n</Bonds_Update>\n<Inventory_Update>\nItem+: Rope x1 (pack) | Why: found\n</Inventory_Update>');
  let { state } = await open();
  const sela = () => bondsView(state).people.find(person => person.name === 'Sela').values;
  assert.deepEqual(sela(), { Affection: 41, Trust: 57.3 });
  assert.equal(worldView(state).items.find(item => item.name === 'Rope').qty, 3);
  // Back to the last copied reply, then another version of it.
  st.chat.length -= 2; await st.emit('MESSAGE_DELETED', st.chat.length); await settle();
  ({ state } = await open());
  assert.deepEqual(sela(), { Affection: 41, Trust: 56.5 });
  await st.swipeNew({ streaming: false, text: hidden('<Bonds_Update>\nSela.Trust: -5 (a lie)\n</Bonds_Update>') }); await settle();
  ({ state } = await open());
  assert.deepEqual(sela(), { Affection: 41, Trust: 50 }, 'counted from before that reply');
  st.host.dispose();
});

test('a clue the story planted in the old chat stays the story’s, and a truth filed there stays as long ago as it was', async () => {
  const { st, says, go, open } = await story();
  await says('<Notebook_Update>\nClue T01: The keeper smelled of smoke.\nLearned T02: Ari\n</Notebook_Update>');
  await go(1); await go(1);
  const notes = values => values['demo.notebook'].map(truth => [truth.id, truth.addedAt < 0, truth.clues.map(clue => clue.turn < 0), truth.resolved ? truth.resolved.at < 0 : null]);
  await says('<World_Update>\nTime: 22:00\n</World_Update>'); await go(1);
  const { state } = await open();
  assert.deepEqual(notes(state.values), [['T01', true, [true], null], ['T02', true, [], true]]);
  st.host.dispose();
});

test('with Summaryception, its summaries go along and so does every reply in none of them', async () => {
  const { st, saved, go, open } = await story();
  const snippet = (text, layer) => ({ text, turnRange: [0, 4], span: [0, 4], stale: false, fromLayer: layer });
  st.ctx.chatMetadata.summaryception = { layers: [[snippet('They met at the inn.', 0)], [snippet('Winter came.', 1)]], summarizedUpTo: 4, ghostedIndices: [0, 1, 2, 3, 4], archive: { a: snippet('old', 0) }, lineage: 'L1' };
  st.ctx.chatMetadata.timedWorldInfo = { sticky: { a: 1 } }; st.ctx.chatMetadata.note_prompt = 'Keep it calm.';
  for (let n = 0; n < 5; n++) Object.assign(st.chat[n], { is_system: true, extra: { ...st.chat[n].extra, sc_ghosted: true } });
  const view = await open();
  assert.deepEqual(view.bridge.nextChat, { replies: 7, summaries: 2, open: 4 });
  await go(1, view);
  const [{ chat_metadata: meta }, ...chat] = saved.get('chat-1 - Part 2');
  assert.equal(chat.length, 8, 'the count is not used here');
  assert.ok(chat.every(message => !message.is_system && !message.extra?.sc_ghosted));
  assert.deepEqual(meta.summaryception, { lineage: 'L1', layers: [[{ text: 'They met at the inn.', fromLayer: 0, imported: true, span: null }], [{ text: 'Winter came.', fromLayer: 1, imported: true, span: null }]], summarizedUpTo: -1, ghostedIndices: [], archive: { a: { text: 'old', fromLayer: 0, imported: true, span: null } } });
  assert.equal(meta.note_prompt, 'Keep it calm.');
  assert.ok(!('timedWorldInfo' in meta));
  st.host.dispose();
});

test('nothing is made when it cannot be finished, and the chat stays open', async () => {
  const { st, saved, go } = await story(REPLIES.slice(0, 2));
  const keys = [...st.store.keys()];
  st.refuse = true;
  await assert.rejects(go(1), /could not be saved/);
  assert.deepEqual([...st.store.keys()], keys, 'no records are left behind');
  st.refuse = false;
  const set = st.hostWindow.localStorage.setItem;
  st.hostWindow.localStorage.setItem = (key, value) => { if (key.includes('Part 2')) throw new Error('QuotaExceededError'); set(key, value); };
  await assert.rejects(go(1), /storage is full/);
  st.hostWindow.localStorage.setItem = set;
  st.document.body.dataset.generating = 'true';
  await assert.rejects(go(1), /Wait until the reply is finished/);
  delete st.document.body.dataset.generating;
  assert.equal(saved.size, 0);
  assert.equal(st.ctx.chatId, 'chat-1');
  await go(1);
  assert.equal(st.ctx.chatId, 'chat-1 - Part 2');
  st.host.dispose();
});

test('SillyTavern’s own Summarize goes on from its last summary', async () => {
  const { st, go } = await story(REPLIES.slice(0, 4));
  st.chat[4].extra = { ...st.chat[4].extra, memory: 'So far: they met.' };
  await go(1);
  assert.equal(st.chat[0].extra.memory, 'So far: they met.');
  st.host.dispose();
});

test('a third part goes on from the second, with places that stay in order', async () => {
  const { st, asks, go, says } = await story();
  const before = await asks();
  await go(2); await go(1);
  assert.equal(st.ctx.chatId, 'chat-1 - Part 3');
  const after = await asks();
  same(after, before);
  await says(REPLIES[1]);
  assert.deepEqual(st.errors, []);
  st.host.dispose();
});

// Import on the Settings page, with a file as Export writes it.
const exported = async ({ open }) => { const { state } = await open(); return JSON.parse(JSON.stringify({ format: 'radiance-within-preview', schemaVersion: 3, state: normalizeState({ schemaVersion: 3, values: takeInStory(state).values, subtabs: {}, activeTab: 'world' }, { nativeMode: true }) })); };
async function imports({ st }, file) {
  const bridge = await st.bridge(), h = harness({}, { bridge: Object.create(bridge, { dock: { value: null }, summaries: { value: null }, nextChat: { value: null } }) });
  await h.importPayload(file); await h.flushTimers(); bridge.close(); await settle();
}
test('a workspace imported into another chat goes on there: the clock moves with the first reply, and no old message number stands for a new one', async () => {
  const from = await story(), file = await exported(from), before = await from.asks();
  // Back into its own chat everything stays where it was.
  await imports(from, file);
  assert.deepEqual([...await from.asks()].map(([slot, text]) => [slot, text.replace(SAVED, '')]), [...before]);
  assert.ok((await from.open()).state.values['bonds.people'].some(person => person.log.some(item => item.at > 0)));
  from.st.host.dispose();
  const into = await story([]);
  await imports(into, file);
  before.delete('seeds'); // says how many messages ago, and this chat has one of its own
  same(await into.asks(), before);
  await into.says('<World_Update>\nTime: 07:00\n</World_Update>\n<Fame_Update>\nDeed: Burned the mill | Among: Harrow millers | Seen as: condemned | Weight: minor | Source: a boy\n</Fame_Update>');
  const { state } = await into.open(), told = await into.asks();
  assert.equal(worldView(state).scene.date, '15 Emberfall 812', 'the next morning');
  assert.match(told.get('reputation'), /Burned the mill \(from A boy, 15 Emberfall 812 · 07:00\)/);
  assert.ok(state.values['bonds.people'].length && state.values['bonds.people'].every(person => person.log.every(item => item.at < 0)), 'before this chat');
  assert.deepEqual(into.st.errors, []);
  into.st.host.dispose();
});

test('which chats can go on, and where a new one starts', () => {
  const reply = { is_user: false, mes: 'x', extra: {} }, user = { is_user: true, mes: 'y', extra: {} };
  const ctx = { chat: [reply, user, reply], characterId: 0, characters: [{ avatar: 'a.png' }], chatMetadata: {} };
  assert.deepEqual(nextChatPlan(ctx), { replies: 2, summaries: 0, open: 0 });
  assert.equal(nextChatPlan({ ...ctx, groupId: 'g' }), null);
  assert.equal(nextChatPlan({ ...ctx, chat: [] }), null);
  assert.equal(nextChatPlan({ ...ctx, characterId: undefined }), null);
  assert.equal(startOf([reply, user, user, reply], 1), 1);
  assert.equal(startOf([reply, user, reply], 9), 0);
});
test('its name counts on', () => {
  assert.equal(nextName('Mira - 2026-03-01', []), 'Mira - 2026-03-01 - Part 2');
  assert.equal(nextName('Mira - Part 2', ['Mira', 'mira - part 3']), 'Mira - Part 4');
});
test('message numbers move with the replies', () => {
  const moved = movedPlaces({ 'bonds.people': [{ addedAt: 3, updatedAt: 9, note: 'Reply 3 of this chat', by: 'Reply 9' }], 'bonds.before': { index: 2 }, 'seeds.items': [{ plantedAt: -4, at: 1766000000000 }], 'seeds.before': { index: 8, x: 1 }, 'other.at': 5 }, 6, 10);
  assert.deepEqual(moved['bonds.people'], [{ addedAt: -3, updatedAt: 3, note: 'Reply 3 of the chat before', by: 'Reply 3' }]);
  assert.equal(moved['bonds.before'], null);
  assert.deepEqual(moved['seeds.items'], [{ plantedAt: -10, at: 1766000000000 }]);
  assert.deepEqual(moved['seeds.before'], { index: 2, x: 1 });
  assert.equal(moved['other.at'], 5);
});
