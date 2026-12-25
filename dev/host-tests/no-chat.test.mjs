// The workspace without a chat, and one set of settings for every bot and chat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, EVENT_TYPES } from './st-host.mjs';
import { preferencesKey } from '../extension/preferences.js';
import { systemOn } from '../extension/ui/systems.js';

const PREFS = preferencesKey('default-user');
const values = storage => JSON.parse(storage.data.get(PREFS) ?? '{}');
const chats = storage => [...storage.data.keys()].filter(key => key.startsWith('radiance-within:workspace') || /"character"|"home"/.test(key));
const characters = () => [{ avatar: 'Alice.png', name: 'Alice', chat: 'Alice 1' }, { avatar: 'Bob.png', name: 'Bob', chat: 'Bob 1' }];
const leave = st => { st.characterId = undefined; st.chat = []; };
async function change(h, edit) {
  const { bridge } = await h.open();
  const state = bridge.load(); edit(state.values); bridge.save(state);
  h.close();
}
async function shown(h) { const { bridge } = await h.open(); const state = bridge.load(); h.close(); return state.values; }

test('without a chat the workspace opens on the settings new chats start with', async () => {
  const h = await mount({ characters: characters() }); leave(h.st);
  const { bridge, status } = await h.open();
  assert.ok(bridge, `opened: ${status}`);
  assert.equal(bridge.hasChat, false);
  const state = bridge.load();
  for (const read of ['readWorldState', 'readBonds', 'readQuests', 'readBody', 'readColors', 'readBlocks', 'readNotebook', 'readAbilities', 'readWriting', 'currentSpeaker', 'publicContextStatus']) assert.equal(bridge[read](), null, read);
  assert.deepEqual(await bridge.readActiveLore(), { books: [] });
  state.values['seeds.enabled'] = false; state.values['inventory.tracking'] = false;
  bridge.save(state);
  state.values['notebook.tracking'] = false; bridge.save(state);
  assert.equal(values(h.storage)['seeds.enabled'], false);
  assert.equal(values(h.storage)['notebook.tracking'], false);
  assert.deepEqual(chats(h.storage), [], 'no chat was saved');
  h.close();
  assert.equal((await shown(h))['inventory.tracking'], false, 'it reopens on what was set');
  h.st.characterId = 0;
  assert.equal((await shown(h))['seeds.enabled'], false, 'a new chat starts with it');
});

test('opening a chat closes the window that had none', async () => {
  const h = await mount({ characters: characters() }); leave(h.st);
  const { bridge } = await h.open(); bridge.load();
  h.st.characterId = 0;
  await h.eventSource.emit(EVENT_TYPES.CHAT_CHANGED, 'Alice 1');
  assert.throws(() => bridge.load(), /closed or its chat has changed/);
  const again = await h.open();
  assert.equal(again.bridge.hasChat, true);
});

test('a chat without a persona still asks for one', async () => {
  const h = await mount({ characters: characters(), persona: null });
  const { bridge, status } = await h.open();
  assert.equal(bridge, null);
  assert.match(status ?? h.hostWindow.status ?? 'Open a SillyTavern chat', /Open a SillyTavern chat/);
});

test('looking around in an older chat leaves the settings of new chats alone', async () => {
  const h = await mount({ characters: characters() });
  await change(h, v => { v['seeds.enabled'] = true; v['abilities.enabled'] = false; });
  h.st.characterId = 1;
  await change(h, v => { v['abilities.enabled'] = true; });
  h.st.characterId = 0;
  await change(h, () => {});
  assert.equal(values(h.storage)['abilities.enabled'], true);
});

test('one set of settings reaches every chat, and each gets its own back', async () => {
  const h = await mount({ characters: characters() });
  await change(h, v => { v['seeds.enabled'] = true; v['world.currencies'] = ['royal coin']; v['blockStack.custom'] = []; v['bonds.people'] = []; });
  h.st.characterId = 1;
  await change(h, v => { v['seeds.enabled'] = false; v['world.currencies'] = ['credit']; v['blockStack.overrides.world.visibility'] = 'hidden'; });
  const { bridge } = await h.open(); bridge.load();
  assert.equal(bridge.sharing, false);
  assert.equal(bridge.setSharing(true), true);
  assert.equal(h.st.extensionSettings.radianceWithin.sharedSettings, true);
  const state = bridge.load(); state.values['writing.enabled'] = false; bridge.save(state); h.close();
  h.st.characterId = 0;
  let alice = await shown(h);
  assert.equal(alice['seeds.enabled'], false); assert.equal(alice['writing.enabled'], false);
  assert.equal(alice['blockStack.overrides.world.visibility'], 'hidden');
  assert.deepEqual(alice['world.currencies'], ['royal coin'], 'money stays with its world');
  await change(h, v => { v['abilities.enabled'] = false; delete v['blockStack.overrides.world.visibility']; });
  h.st.characterId = 1;
  let bob = await shown(h);
  assert.equal(bob['abilities.enabled'], false); assert.equal(Object.hasOwn(bob, 'blockStack.overrides.world.visibility'), false);
  assert.deepEqual(bob['world.currencies'], ['credit']);
  leave(h.st);
  await change(h, v => { v['reputation.enabled'] = false; });
  h.st.characterId = 1; h.st.chat = [{ is_user: false, mes: 'Hello.', name: 'Bob', send_date: 1 }];
  const off = await h.open(); assert.equal(off.bridge.load().values['reputation.enabled'], false);
  assert.equal(off.bridge.setSharing(false), true);
  const kept = off.bridge.load(); assert.equal(kept.values['reputation.enabled'], false, 'this chat keeps what it shows');
  off.bridge.save(kept); h.close();
  h.st.characterId = 0; alice = await shown(h);
  assert.notEqual(alice['reputation.enabled'], false, 'the other chat has its own again');
});

test('the Building Layout switch is carried like the others, and is on in a chat saved before it had one', async () => {
  const h = await mount({ characters: characters() });
  await change(h, v => { v['layout.enabled'] = true; });
  const key = [...h.storage.data.keys()].find(name => /Alice/.test(name) && JSON.parse(h.storage.data.get(name))?.values), saved = JSON.parse(h.storage.data.get(key));
  delete saved.values['layout.enabled']; delete saved.values['systems.left'];
  h.storage.data.set(key, JSON.stringify(saved));
  assert.equal(systemOn(await shown(h), 'layout'), true);
  await change(h, v => { v['layout.enabled'] = false; });
  h.st.characterId = 1;
  assert.equal((await shown(h))['layout.enabled'], false, 'a new chat starts with it');
  const { bridge } = await h.open(); bridge.load(); bridge.setSharing(true); const state = bridge.load(); state.values['layout.enabled'] = true; bridge.save(state); h.close();
  h.st.characterId = 0;
  assert.equal((await shown(h))['layout.enabled'], true, 'and one set of settings reaches every chat');
});

test('a block of your own that other chats do not have stays hidden in this one', async () => {
  const h = await mount({ characters: characters() });
  const block = { id: 'custom_mood', title: 'Mood', tag: 'MoodRing', instructions: 'Say the mood.', visibility: 'open' };
  await change(h, v => { v['blockStack.custom'] = [block]; v['blockStack.order'] = [...v['blockStack.order'], block.id]; });
  h.st.characterId = 1;
  const { bridge } = await h.open(); const state = bridge.load();
  state.values['blockStack.custom'] = []; state.values['blockStack.order'] = state.values['blockStack.order'].filter(id => id !== block.id); bridge.save(state);
  bridge.setSharing(true); h.close();
  h.st.characterId = 0;
  const alice = await shown(h);
  assert.deepEqual(alice['blockStack.custom'], []);
  assert.deepEqual(alice['blockStack.oldTags'], ['MoodRing']);
});

test('the old choice to follow another extension is taken out of the settings, the rest stays', async () => {
  for (const followMegumin of [true, false]) {
    const extensionSettings = { radianceWithin: { followMegumin, sharedSettings: true, devMode: { schema: 1, versions: [], activeId: 'x' } }, 'Megumin-Suite': { profiles: { default: { mode: 'v11' } } } };
    const other = structuredClone(extensionSettings['Megumin-Suite']);
    await mount({ characters: characters(), extensionSettings });
    assert.deepEqual(extensionSettings.radianceWithin, { sharedSettings: true, devMode: { schema: 1, versions: [], activeId: 'x' } });
    assert.deepEqual(extensionSettings['Megumin-Suite'], other, 'the other extension keeps its own settings');
  }
});

test('a workspace that could not load (SillyTavern’s server was off) says so and can still be closed', async () => {
  const h = await mount({ characters: characters() });
  const { frame, dialog } = await h.open();
  // The browser shows its own error page in the frame: a page of another origin, where every read throws.
  const blocked = () => { throw new DOMException('Blocked a frame from accessing a cross-origin frame.', 'SecurityError'); };
  frame.contentWindow = new Proxy({}, { get: blocked, has: blocked });
  for (const loaded of frame.listeners.load) loaded();
  assert.match(dialog.children[0].children[0].textContent, /could not load\. Check that SillyTavern is still running/);
  h.close();
  assert.equal(h.document.body.children.some(node => node.id === 'radiance-within-dialog'), false, 'closed');
  const again = await h.open();
  assert.ok(again.bridge, 'and it opens again');
  for (const loaded of again.frame.listeners.load) loaded();
  assert.equal(again.status, 'Radiance Within');
  h.close();
});
