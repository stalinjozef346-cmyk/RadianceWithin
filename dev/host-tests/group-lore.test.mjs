// An organization's lorebook entry goes to the story only while nothing says which side it is on, and is read once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshState } from '../extension/ui/workspace-state.js';
import { attachReputation } from '../extension/native-reputation.js';

const deed = more => ({ is_user: false, swipe_id: 0, send_date: '2026-03-01T09:00:05.000Z', extra: {}, mes: `Done.\n<!--<Fame_Update>\nDeed: Killed the witness | Among: Silver Coin guild | Seen as: admired | To the public: bad | Weight: major | Source: a lookout | About: It is done${more}\n</Fame_Update>-->` });
function open({ chat = [deed('')], fail = false } = {}) {
  const map = new Map(), slots = {}, read = [], list = type => map.get(type) ?? map.set(type, []).get(type), scope = { id: 'chat-1' };
  const eventSource = { on: (type, fn) => list(type).push(fn), makeFirst: (type, fn) => list(type).unshift(fn), removeListener: (type, fn) => { const all = list(type), at = all.indexOf(fn); if (at >= 0) all.splice(at, 1); }, async emit(type, ...args) { for (const fn of [...list(type)]) await fn(...args); } };
  const names = ['GENERATION_STARTED', 'GENERATION_STOPPED', 'GENERATION_ENDED', 'CHAT_COMPLETION_SETTINGS_READY', 'CHAT_CHANGED', 'WORLDINFO_UPDATED', 'WORLDINFO_SETTINGS_UPDATED'];
  const books = { Town: { entries: { 0: { uid: 0, comment: 'Silver Coin', key: ['silver coin'], content: 'A crime ring of Port Vell that lives on forged seals.' } } } };
  const ctx = { chat, name1: 'Mira', characterId: 0, characters: [{ avatar: 'a.png', name: 'Ann', data: { extensions: { world: 'Town' } } }], mainApi: 'openai', eventSource, eventTypes: Object.fromEntries(names.map(name => [name, name])), setExtensionPrompt(name, value) { slots[name] = value; },
    async loadWorldInfo(name) { read.push(name); if (fail) throw new Error('no book'); return books[name]; } };
  const state = freshState();
  Object.assign(state.values, { 'reputation.audiences': [], 'reputation.records': [] });
  const host = attachReputation({ getContext: () => ctx, currentScope: () => scope.id, storage: { getItem: () => JSON.stringify(state) }, isReleaseSelected: async () => true, importWorldInfo: async () => ({ selected_world_info: [], world_info: {} }) });
  const send = async () => { await eventSource.emit('GENERATION_STARTED', 'normal', {}, false); const told = slots['radiance-within:reputation']; await eventSource.emit('GENERATION_ENDED', ctx.chat.length); return told ?? ''; };
  return { ctx, host, send, read, books, scope, emit: eventSource.emit, listeners: () => [...map.values()].flat().length };
}
test('the entry is told while the side is open, read once, and again after the book was changed', async () => {
  const st = open();
  assert.match(await st.send(), /Not said yet with Faction: Silver Coin guild \(the lorebook: “A crime ring of Port Vell that lives on forged seals\.”\)/);
  await st.send();
  assert.equal(st.read.length, 1);
  assert.deepEqual(st.host.read().lore, { 'Silver Coin guild': 'A crime ring of Port Vell that lives on forged seals.' });
  st.books.Town.entries[0].content = 'An honest guild of moneychangers.';
  await st.emit('WORLDINFO_UPDATED', 'Town');
  assert.match(await st.send(), /An honest guild of moneychangers/);
  st.scope.id = 'chat-2';
  assert.deepEqual(st.host.read().lore, {});
});
test('once the story has said it, nothing is looked up, and a book that cannot be read stops nothing', async () => {
  const told = open({ chat: [deed('\nFaction: Silver Coin guild | Side: criminal')] }), text = await told.send();
  assert.match(text, /Silver Coin guild \(faction, criminal\)/);
  assert.doesNotMatch(text, /Not said yet/);
  assert.equal(told.read.length, 0);
  assert.match(await open({ fail: true }).send(), /Not said yet with Faction: Silver Coin guild\. Say it once/);
});
test('switched off, it hears nothing any more', () => {
  const st = open();
  st.host.dispose();
  assert.equal(st.listeners(), 0);
});
test('a lorebook linked while playing is read, and one chat never tells what another chat’s books say', async () => {
  const st = open();
  st.ctx.characters[0].data.extensions.world = '';
  assert.match(await st.send(), /Not said yet with Faction: Silver Coin guild\. Say it once/);
  // Linked to the character: SillyTavern sends no event for it.
  st.ctx.characters[0].data.extensions.world = 'Town';
  assert.match(await st.send(), /A crime ring of Port Vell/);
  // A reply is being prepared, and its book is still on the way, when another chat with other books is opened.
  const late = open(), load = late.ctx.loadWorldInfo; let arrive;
  late.books.Coast = { entries: { 0: { comment: 'Silver Coin', key: [], content: 'Honest moneychangers of the coast.' } } };
  late.ctx.loadWorldInfo = name => name === 'Town' ? new Promise(done => { arrive = () => done(load(name)); }) : load(name);
  const first = late.send();
  while (!arrive) await new Promise(done => setTimeout(done));
  late.ctx.characters[0].data.extensions.world = 'Coast'; late.scope.id = 'chat-2';
  await late.emit('CHAT_CHANGED');
  arrive(); await first;
  assert.match(await late.send(), /Honest moneychangers of the coast/);
});
