// Saving and SillyTavern hookup fixes from the second scan: deletes and renames
// touch only the right chat, and a save the workspace refuses can be recovered.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState } from '../extension/ui/workspace-state.js';

import { mount, memoryStorage, EVENT_TYPES as T } from './st-host.mjs';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const PREFIX = 'radiance-within:host-manual:v1:';
const parts = storage => [...storage.data.keys()].filter(key => key.startsWith(PREFIX)).map(key => JSON.parse(key.slice(PREFIX.length))).sort();
async function save(h, place, extra = {}) {
  const w = await h.open();
  const state = w.bridge.load() ?? w.bridge.fresh();
  state.values['demo.world.location'] = place;
  Object.assign(state.values, extra);
  w.bridge.save(state);
  h.close();
  await tick();
}
const place = async h => { const w = await h.open(); const value = w.bridge.load()?.values?.['demo.world.location']; h.close(); await tick(); return value; };

test('Deleting a chat clears only that character\'s chat, and a deleted character\'s chats go with it', async () => {
  const characters = [{ avatar: 'Alice.png', name: 'Alice', chat: 'Main' }, { avatar: 'Bob.png', name: 'Bob', chat: 'Main' }];
  const h = await mount({ characters });
  await save(h, 'Alice story');
  h.st.characterId = 1; await h.eventSource.emit(T.CHAT_CHANGED, 'Main');
  await save(h, 'Bob story');
  assert.equal(parts(h.storage).length, 2);
  await h.eventSource.emit(T.CHAT_DELETED, 'Main');
  assert.deepEqual(parts(h.storage).map(p => p[2]), ['Alice.png']);

  // Deleting Alice with her chats: no character is open while ST reports the chats.
  h.st.characterId = undefined;
  await h.eventSource.emit(T.CHAT_DELETED, 'Main');
  assert.equal(parts(h.storage).length, 1, 'kept until the character is named');
  await h.eventSource.emit(T.CHARACTER_DELETED, { id: 0, character: characters[0] });
  assert.equal(parts(h.storage).length, 0);
  h.host.dispose();
});

test('Renames move only this account\'s workspace, under the name the server keeps', async () => {
  const storage = memoryStorage();
  const h = await mount({ storage });
  await save(h, 'Saved before rename');
  const old = h.st.characters[0].chat;
  const other = PREFIX + JSON.stringify(['other-user', 'character', 'Alice.png', old, 'user.png']);
  storage.setItem(other, '{"schemaVersion":3,"values":{}}');
  h.st.characters[0].chat = 'Part 1 Arrival';
  await h.eventSource.emit(T.CHAT_CHANGED, 'Part 1 Arrival');
  await h.eventSource.emit(T.CHAT_RENAMED, { avatarId: 'Alice.png', groupId: undefined, oldFileName: `${old}.jsonl`, newFileName: 'Part 1: Arrival.jsonl' });
  assert.equal(await place(h), 'Saved before rename');
  assert.ok(storage.getItem(other), 'another account keeps its own');

  // A stale workspace under the new name (a deleted chat's) gives way to the renamed one.
  await save(h, 'Current story');
  const stale = PREFIX + JSON.stringify(['default-user', 'character', 'Alice.png', 'Main', 'user.png']);
  storage.setItem(stale, JSON.stringify({ schemaVersion: 3, values: { 'demo.world.location': 'Old deleted chat' } }));
  h.st.characters[0].chat = 'Main';
  await h.eventSource.emit(T.CHAT_CHANGED, 'Main');
  await h.eventSource.emit(T.CHAT_RENAMED, { avatarId: 'Alice.png', groupId: undefined, oldFileName: 'Part 1 Arrival.jsonl', newFileName: 'Main.jsonl' });
  assert.equal(await place(h), 'Current story');
  h.host.dispose();
});

test('A renamed character keeps its dialogue colours', async () => {
  const h = await mount();
  await save(h, 'Inn', { 'dialogueColors.assignments': [{ id: 'c1', name: 'Alice', traits: '', color: '#aa3366', avoid: '', sourceAvatar: 'Alice.png' }] });
  h.st.characters[0] = { ...h.st.characters[0], avatar: 'Alicia.png', name: 'Alicia' };
  await h.eventSource.emit(T.CHARACTER_RENAMED, 'Alice.png', 'Alicia.png');
  const w = await h.open();
  assert.deepEqual(w.bridge.load().values['dialogueColors.assignments'].map(row => row.sourceAvatar), ['Alicia.png']);
  h.close(); h.host.dispose();
});

test('A save the workspace refuses is kept and can be recovered', async () => {
  const h = await mount();
  await save(h, 'Inn');
  const w = await h.open();
  const loaded = w.bridge.load();
  assert.equal(w.bridge.damagedText(), null);
  assert.equal(w.bridge.markDamaged(), true);
  assert.equal(JSON.parse(w.bridge.damagedText()).values['demo.world.location'], loaded.values['demo.world.location']);
  assert.throws(() => w.bridge.save(loaded));
  assert.equal(w.bridge.startOver(), true);
  assert.doesNotThrow(() => w.bridge.save(w.bridge.fresh()));
  h.close(); h.host.dispose();
});

test('A branch of a chat whose save no longer passes the check opens on carried settings that do', async () => {
  const h = await mount();
  const parentKey = PREFIX + JSON.stringify(['default-user', 'character', 'Alice.png', h.st.characters[0].chat, 'user.png']);
  await save(h, 'Parent story');
  const bad = JSON.parse(h.storage.getItem(parentKey));
  bad.values['world.currencies'] = ['', ''];
  h.storage.setItem(parentKey, JSON.stringify(bad));
  h.st.chatMetadata = { main_chat: h.st.characters[0].chat };
  h.st.characters[0].chat = `${h.st.characters[0].chat}_Branch`;
  await h.eventSource.emit(T.CHAT_CHANGED, h.st.characters[0].chat);
  const w = await h.open();
  const fresh = w.bridge.load();
  assert.ok(fresh && Array.isArray(fresh.values['world.currencies']) && fresh.values['world.currencies'].every(name => name.length > 0));
  // What the branch keeps from the start passes the check every save passes.
  const own = JSON.parse(h.storage.getItem(parentKey.replace(JSON.parse(parentKey.slice(PREFIX.length))[3], h.st.characters[0].chat)));
  assert.doesNotThrow(() => normalizeState(own, { strict: true, nativeMode: true }));
  assert.equal(w.bridge.damagedText(), null);
  h.close(); h.host.dispose();
});

test('Renaming near full storage still moves the workspace; leftovers under the new name go for every persona', async () => {
  const storage = memoryStorage(new Map(), { quota: 0 });
  const h = await mount({ storage });
  const old = h.st.characters[0].chat;
  const big = JSON.stringify({ schemaVersion: 3, values: { 'demo.world.location': 'Inn', pad: 'x'.repeat(2000) } });
  const at = (chat, persona = 'user.png') => PREFIX + JSON.stringify(['default-user', 'character', 'Alice.png', chat, persona]);
  storage.data.set(at(old), big);
  storage.data.set(at('Main', 'p2.png'), '{"schemaVersion":3,"values":{"demo.world.location":"Deleted chat, persona 2"}}');
  // Exactly the room the workspace takes now, plus the new name's few extra characters.
  const used = () => [...storage.data].reduce((sum, [k, v]) => sum + k.length + v.length, 0);
  const room = used() - at('Main', 'p2.png').length - storage.data.get(at('Main', 'p2.png')).length + 8;
  const limited = memoryStorage(storage.data, { quota: room });
  h.storage.setItem = limited.setItem;
  h.st.characters[0].chat = 'Main';
  await h.eventSource.emit(T.CHAT_CHANGED, 'Main');
  await h.eventSource.emit(T.CHAT_RENAMED, { avatarId: 'Alice.png', groupId: undefined, oldFileName: `${old}.jsonl`, newFileName: 'Main.jsonl' });
  assert.equal(storage.getItem(at(old)), null);
  assert.equal(JSON.parse(storage.getItem(at('Main'))).values['demo.world.location'], 'Inn');
  assert.equal(storage.getItem(at('Main', 'p2.png')), null, 'the deleted chat\'s other persona is not inherited');
  h.host.dispose();
});

test('Chat deletes wait for their character only while that character is being deleted', async () => {
  const characters = [{ avatar: 'Alice.png', name: 'Alice', chat: 'Shared' }, { avatar: 'Bob.png', name: 'Bob', chat: 'Shared' }];
  const h = await mount({ characters });
  await save(h, 'Alice story');
  h.st.characterId = 1; await h.eventSource.emit(T.CHAT_CHANGED, 'Shared');
  await save(h, 'Bob story');
  // The welcome screen deletes Alice's "Shared"; then Bob is deleted with his chats kept,
  // which closes the open chat first (CHAT_CHANGED).
  h.st.characterId = undefined; await h.eventSource.emit(T.CHAT_CHANGED, undefined);
  await h.eventSource.emit(T.CHAT_DELETED, 'Shared');
  await h.eventSource.emit(T.CHAT_CHANGED, undefined);
  await h.eventSource.emit(T.CHARACTER_DELETED, { id: 1, character: characters[1] });
  assert.deepEqual(parts(h.storage).map(p => p[2]).sort(), ['Alice.png', 'Bob.png']);
  // A long delete loop: the window runs from the last delete.
  const realNow = Date.now; let offset = 0; Date.now = () => realNow() + offset;
  try {
    for (let i = 0; i < 30; i++) { await h.eventSource.emit(T.CHAT_DELETED, i === 29 ? 'Shared' : `Other ${i}`); offset += 1000; }
    await h.eventSource.emit(T.CHARACTER_DELETED, { id: 1, character: characters[1] });
  } finally { Date.now = realNow; }
  assert.deepEqual(parts(h.storage).map(p => p[2]), ['Alice.png']);
  h.host.dispose();
});

test('A workspace that could not move with a rename waits, follows later renames and is never deleted', async () => {
  const at = (chat, persona = 'user.png') => PREFIX + JSON.stringify(['default-user', 'character', 'Alice.png', chat, persona]);
  const big = JSON.stringify({ schemaVersion: 3, values: { 'demo.world.location': 'Inn', pad: 'x'.repeat(4000) } });
  for (const next of ['Main', 'Adventure II', 'still full']) {
    const toasts = []; globalThis.toastr = { warning: message => toasts.push(message) };
    const data = new Map([[at('Main'), big]]);
    const storage = memoryStorage(data), roomy = storage.setItem;
    // No room for the workspace under its new name.
    let full = true;
    storage.setItem = (key, value) => { if (full && key.includes('"Adventure"')) { const error = new Error('quota'); error.name = 'QuotaExceededError'; throw error; } roomy(key, value); };
    const h = await mount({ storage, characters: [{ avatar: 'Alice.png', name: 'Alice', chat: 'Main' }] });
    // SillyTavern reopens the renamed chat, then reports the rename.
    h.st.characters[0].chat = 'Adventure'; await h.eventSource.emit(T.CHAT_CHANGED, 'Adventure');
    await h.eventSource.emit(T.CHAT_RENAMED, { avatarId: 'Alice.png', groupId: null, oldFileName: 'Main.jsonl', newFileName: 'Adventure.jsonl' });
    assert.equal(toasts.length, 1);
    assert.match(toasts[0], /still kept under its old name/);
    assert.equal(data.get(at('Main')), big, 'it waits under its old name');
    // The renamed chat keeps working on it, and saves it where it is.
    assert.equal(await place(h), 'Inn');
    if (next === 'still full') { await save(h, 'Inn, upstairs'); assert.equal(JSON.parse(data.get(at('Main'))).values['demo.world.location'], 'Inn, upstairs'); }
    if (next !== 'still full') full = false;   // the reader frees some space
    const to = next === 'still full' ? 'Main' : next;
    h.st.characters[0].chat = to; await h.eventSource.emit(T.CHAT_CHANGED, to);
    await h.eventSource.emit(T.CHAT_RENAMED, { avatarId: 'Alice.png', groupId: null, oldFileName: 'Adventure.jsonl', newFileName: `${to}.jsonl` });
    assert.equal(await place(h), next === 'still full' ? 'Inn, upstairs' : 'Inn', next);
    assert.deepEqual(parts(h.storage).map(p => p[3]), [to], next);
    h.host.dispose();
  }
  // Another chat given the old name later neither reads the waiting workspace nor saves over it.
  const data = new Map([[at('Main'), big]]);
  const storage = memoryStorage(data);
  const full = memoryStorage(data, { quota: [...data].reduce((sum, [k, v]) => sum + k.length + v.length, 0) + 2 });
  const roomy = storage.setItem;
  storage.setItem = full.setItem;
  const h = await mount({ storage, characters: [{ avatar: 'Alice.png', name: 'Alice', chat: 'Main' }] });
  h.st.characters[0].chat = 'Adventure'; await h.eventSource.emit(T.CHAT_CHANGED, 'Adventure');
  await h.eventSource.emit(T.CHAT_RENAMED, { avatarId: 'Alice.png', groupId: null, oldFileName: 'Main.jsonl', newFileName: 'Adventure.jsonl' });
  storage.setItem = roomy;
  data.set(at('Adventure'), JSON.stringify({ schemaVersion: 3, values: { 'demo.world.location': 'New since' } }));   // saved meanwhile in another tab
  h.st.characters[0].chat = 'Other'; await h.eventSource.emit(T.CHAT_CHANGED, 'Other');
  await save(h, 'Other story');
  await h.eventSource.emit(T.CHAT_RENAMED, { avatarId: 'Alice.png', groupId: null, oldFileName: 'Other.jsonl', newFileName: 'Main.jsonl' });
  h.st.characters[0].chat = 'Main'; await h.eventSource.emit(T.CHAT_CHANGED, 'Main');
  assert.equal(JSON.parse(data.get(at('Main'))).values['demo.world.location'], 'Inn', 'the waiting one is kept');
  h.host.dispose();
  delete globalThis.toastr;
});

test('A branch keeps its parent\'s settings when only a carried Family Tree fails the check', async () => {
  const { normalizeState } = await import('../extension/ui/workspace-state.js');
  const h = await mount({ characters: [{ avatar: 'Alice.png', name: 'Alice', chat: 'Main' }, { avatar: 'Bob.png', name: 'Bob', chat: 'Other' }] });
  await save(h, 'Parent', { 'world.currencies': ['crowns'], 'addons.color': false, 'dialogueColors.assignments': [{ id: 'c1', name: 'Alice', color: '#aa3355', sourceAvatar: 'Alice.png' }] });
  h.st.characterId = 1; await h.eventSource.emit(T.CHAT_CHANGED, 'Other');
  await save(h, 'Bob', { 'world.currencies': ['gold'], 'addons.color': true });
  const parentKey = PREFIX + JSON.stringify(['default-user', 'character', 'Alice.png', 'Main', 'user.png']);
  const raw = JSON.parse(h.storage.getItem(parentKey));
  raw.values['familyTree.bots'] = normalizeState({ schemaVersion: 3, values: { 'familyTree.bots': [{ id: 'bot1', name: 'Rowan', members: [{ id: 'self', name: 'You', kind: 'user' }] }] } }, { nativeMode: true }).values['familyTree.bots'];
  const linked = name => ({ id: name, name, kind: 'existing', sourceRef: 'card:Ann.png', sourceKey: 'card:Ann.png', portrait: '', profile: {} });
  raw.values['familyTree.bots'][0].members.push(linked('Ann'), linked('Ann again'));
  h.storage.setItem(parentKey, JSON.stringify(raw));
  h.st.characterId = 0; h.st.characters[0].chat = 'Main - Branch #1'; h.st.chatMetadata = { main_chat: 'Main' };
  await h.eventSource.emit(T.CHAT_CHANGED, 'Main - Branch #1');
  const w = await h.open(); const branch = w.bridge.load(); h.close();
  assert.deepEqual(branch.values['world.currencies'], ['crowns']);
  assert.equal(branch.values['addons.color'], false);
  assert.equal(branch.values['dialogueColors.assignments'].length, 1);
  assert.equal(branch.values['familyTree.bots'].length, 0);
  h.host.dispose();
});

test('Carried settings stay with their SillyTavern account; an old shared copy goes to the first that reads it', async () => {
  const storage = memoryStorage();
  storage.setItem('radiance-within:preferences', JSON.stringify({ 'world.currencies': ['old-shells'] }));
  let h = await mount({ storage, account: 'anna', characters: [{ avatar: 'Alice.png', name: 'Alice', chat: 'A0' }] });
  let w = await h.open(); assert.deepEqual(w.bridge.load().values['world.currencies'], ['old-shells']); h.close(); await tick();
  assert.equal(storage.getItem('radiance-within:preferences'), null);
  await save(h, 'Anna', { 'world.currencies': ['anna-crowns'], 'writing.window': '20', 'writing.ignore': ['phrase:private phrase'] });
  h.host.dispose();
  h = await mount({ storage, account: 'ben', characters: [{ avatar: 'Alice.png', name: 'Alice', chat: 'B1' }] });
  w = await h.open(); const ben = w.bridge.load(); h.close(); await tick();
  assert.deepEqual(ben.values['world.currencies'], []);
  assert.equal(ben.values['writing.window'], '10');
  await save(h, 'Ben', { 'world.currencies': ['ben-gold'] });
  h.host.dispose();
  h = await mount({ storage, account: 'anna', characters: [{ avatar: 'Alice.png', name: 'Alice', chat: 'A2' }] });
  w = await h.open(); const anna = w.bridge.load(); h.close(); await tick();
  assert.deepEqual(anna.values['world.currencies'], ['anna-crowns']);
  assert.equal(anna.values['writing.window'], '20');
  // A phrasing ignored in one story is no preference: a new chat is read afresh.
  assert.deepEqual(anna.values['writing.ignore'], []);
  h.host.dispose();
});

test('A workspace waiting to move is still the renamed chat\'s after a reload', async () => {
  const at = chat => PREFIX + JSON.stringify(['default-user', 'character', 'Alice.png', chat, 'user.png']);
  const big = JSON.stringify({ schemaVersion: 3, values: { 'demo.world.location': 'Inn', pad: 'x'.repeat(4000) } });
  const data = new Map([[at('Main'), big]]);
  const storage = memoryStorage(data), roomy = storage.setItem;
  let full = true;
  // No room for the new name, nor for any record of the move in browser storage.
  storage.setItem = (key, value) => { if (full && key !== at('Main')) { const error = new Error('quota'); error.name = 'QuotaExceededError'; throw error; } roomy(key, value); };
  const settings = {};   // SillyTavern's own settings file, kept across a reload
  globalThis.toastr = { warning() {} };
  let h = await mount({ storage, extensionSettings: settings, characters: [{ avatar: 'Alice.png', name: 'Alice', chat: 'Main' }] });
  h.st.characters[0].chat = 'Adventure'; await h.eventSource.emit(T.CHAT_CHANGED, 'Adventure');
  await h.eventSource.emit(T.CHAT_RENAMED, { avatarId: 'Alice.png', groupId: null, oldFileName: 'Main.jsonl', newFileName: 'Adventure.jsonl' });
  h.host.dispose();
  h = await mount({ storage, extensionSettings: settings, characters: [{ avatar: 'Alice.png', name: 'Alice', chat: 'Adventure' }] });
  await h.eventSource.emit(T.CHAT_CHANGED, 'Adventure');
  assert.equal(await place(h), 'Inn', 'after the reload');
  full = false;
  await h.eventSource.emit(T.CHAT_CHANGED, 'Adventure');
  assert.deepEqual(parts(h.storage).map(p => p[3]), ['Adventure']);
  assert.equal(settings.radianceWithin?.waitingMoves, undefined, 'the record goes once it moved');
  h.host.dispose();
  delete globalThis.toastr;
});

test('Resetting a branch starts from your settings, not from the chat it came from', async () => {
  const h = await mount();
  await save(h, 'Parent story', { 'dialogueColors.assignments': [{ id: 'c1', name: 'Alice', traits: '', color: '#aa3366', avoid: '', sourceAvatar: 'Alice.png' }] });
  h.st.chatMetadata = { main_chat: h.st.characters[0].chat };
  h.st.characters[0].chat = `${h.st.characters[0].chat} - Branch #1`;
  await h.eventSource.emit(T.CHAT_CHANGED, h.st.characters[0].chat);
  const w = await h.open();
  const colors = state => state.values['dialogueColors.assignments'].length;
  assert.equal(colors(w.bridge.fresh()), 1, 'a new branch opens with its parent’s colours');
  assert.equal(colors(w.bridge.fresh({ alone: true })), 0);
  h.close(); h.host.dispose();
});

test('The workspace can close itself after Save & Close, and asks whether the shipped preset was edited', async () => {
  const h = await mount();
  const w = await h.open();
  assert.equal(await w.bridge.presetEdited(), false, 'another preset is not an edited one');
  assert.ok(h.document.body.children.some(child => child.id === 'radiance-within-dialog'));
  assert.equal(w.bridge.close(), true);
  await tick(); await tick();
  assert.ok(!h.document.body.children.some(child => child.id === 'radiance-within-dialog' && child.open));
  h.host.dispose();
});
