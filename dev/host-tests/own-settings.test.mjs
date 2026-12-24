// Whose settings a chat goes by: its own, the ones new chats start with, or one set for all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mount, EVENT_TYPES } from './st-host.mjs';
import { preferencesKey } from '../extension/preferences.js';
import { normalizeState } from '../extension/ui/workspace-state.js';

const PREFS = preferencesKey('default-user');
const characters = () => [{ avatar: 'Alice.png', name: 'Alice', chat: 'Alice 1' }, { avatar: 'Bob.png', name: 'Bob', chat: 'Bob 1' }, { avatar: 'Cara.png', name: 'Cara', chat: 'Cara 1' }];
const RADIANCE = { mainApi: 'openai', chatCompletionSettings: { preset_settings_openai: 'Radiance Within Live' } };
const leave = st => { st.characterId = undefined; st.chat = []; };
const stored = (h, name) => { const key = [...h.storage.data.keys()].find(item => item.includes(`"${name}.png"`)); return key ? JSON.parse(h.storage.data.get(key)).values : null; };
// The workspace as its page runs it: what it loads and what it saves are both checked.
async function page(h) {
  const { bridge, status } = await h.open();
  assert.ok(bridge, `opened: ${status}`);
  const state = normalizeState(bridge.load(), { strict: true, nativeMode: true });
  return { bridge, v: state.values, save(edit = () => {}) { edit(state.values); bridge.save(normalizeState(state, { strict: true, nativeMode: true })); } };
}
async function visit(h, at, edit) { if (at !== undefined) h.st.characterId = at; const p = await page(h); p.save(edit); p.save(); h.close(); return p.v; }
async function look(h, at) { if (at !== undefined) h.st.characterId = at; const p = await page(h); h.close(); return p.v; }
async function share(h, at, on) { h.st.characterId = at; const p = await page(h); assert.equal(p.bridge.setSharing(on), true); h.close(); }
async function reply(h, at, type = 'normal', mes = 'The door opens.') {
  h.st.characterId = at;
  h.st.chat = [{ is_user: false, mes: 'Hello.', name: 'X', send_date: 1 }, { is_user: true, mes: 'I go in.', name: 'User', send_date: 2 }, { is_user: false, mes, name: 'X', send_date: 3, gen_started: 3, swipe_id: 0 }];
  await h.eventSource.emit(EVENT_TYPES.MESSAGE_RECEIVED, 2, type);
}

test('one set of settings gives every chat its own back, also one opened, edited and played while it was on', async () => {
  const h = await mount({ characters: characters() }); Object.assign(h.st, RADIANCE);
  const mood = { id: 'custom_mood', label: 'Mood', tag: 'MoodRing', instructions: 'Say the mood.', visibility: 'open' };
  const own = v => { v['story.language'] = 'German'; v['abilities.enabled'] = false; v['blockStack.custom'] = [mood]; v['blockStack.order'] = [...v['blockStack.order'], mood.id]; v['blockStack.overrides.world.visibility'] = 'hidden'; };
  await visit(h, 0, own);
  const alice = stored(h, 'Alice');
  await visit(h, 1, v => { v['story.language'] = 'English'; v['abilities.enabled'] = true; v['blockStack.custom'] = [{ ...mood, id: 'custom_sky', tag: 'SkyNote' }]; v['blockStack.order'] = v['blockStack.order'].map(id => id === mood.id ? 'custom_sky' : id); delete v['blockStack.overrides.world.visibility']; });
  await share(h, 1, true);
  // Alice is opened, looked at, played and edited: her records by hand, and settings that are everyone's now.
  const seen = await visit(h, 0);
  assert.equal(seen['story.language'], 'English'); assert.equal(seen['abilities.enabled'], true); assert.equal(seen['blockStack.custom'][0].tag, 'SkyNote');
  await reply(h, 0);
  await visit(h, 0, v => { v['seeds.enabled'] = false; v['demo.world.location'] = 'Lantern Rest'; });
  assert.equal(JSON.parse(h.storage.data.get(PREFS))['seeds.enabled'], false, 'a change belongs to the shared settings');
  assert.equal((await look(h, 1))['seeds.enabled'], false, 'and reaches the others');
  assert.equal((await look(h, 0))['seeds.enabled'], false);
  await share(h, 1, false);
  const back = await visit(h, 0);
  for (const key of ['story.language', 'abilities.enabled', 'seeds.enabled', 'blockStack.custom', 'blockStack.order', 'blockStack.overrides.world.visibility']) assert.deepEqual(back[key], alice[key], key);
  assert.equal(back['demo.world.location'], 'Lantern Rest', 'what was recorded in between is kept');
  assert.ok(back['blockStack.oldTags'].includes('SkyNote'), 'the shared block stays hidden in the replies it was in');
  const bob = await look(h, 1);
  assert.equal(bob['seeds.enabled'], false, 'the chat it was switched off in keeps what it shows');
});

test('the open workspace keeps saving while one set of settings is used', async () => {
  const h = await mount({ characters: characters() });
  await visit(h, 0, v => { v['story.language'] = 'German'; });
  await visit(h, 1, v => { v['story.language'] = 'English'; });
  await share(h, 1, true);
  h.st.characterId = 0;
  const p = await page(h);
  for (const language of ['French', 'Spanish']) { p.save(v => { v['story.language'] = language; }); assert.equal(stored(h, 'Alice')['story.language'], 'German'); }
  p.save(v => { v['blockStack.overrides.world.visibility'] = 'hidden'; });
  p.save(v => { delete v['blockStack.overrides.world.visibility']; });
  assert.equal(p.bridge.setSharing(false), true);
  p.save();
  assert.equal(stored(h, 'Alice')['story.language'], 'Spanish', 'this chat keeps what it shows');
  p.save(v => { v['story.language'] = 'Italian'; });
  h.close();
  assert.equal((await look(h, 1))['story.language'], 'English');
});

test('a chat that is played keeps its settings, also when its workspace was never opened', async () => {
  const h = await mount({ characters: characters() }); Object.assign(h.st, RADIANCE);
  await visit(h, 2, v => { v['notebook.maxTruths'] = 2; });
  h.st.characterId = 0; h.st.chat = [{ is_user: false, mes: 'Hello.', name: 'Alice', send_date: 1 }];
  for (const type of ['first_message', 'command', 'extension']) await h.eventSource.emit(EVENT_TYPES.MESSAGE_RECEIVED, 0, type);
  assert.equal(stored(h, 'Alice'), null, 'a greeting is no play yet');
  await reply(h, 0);
  await visit(h, 1, v => { v['story.language'] = 'German'; v['bonds.tracking'] = false; v['notebook.maxTruths'] = 5; });
  const alice = await look(h, 0);
  assert.equal(alice['story.language'], 'English'); assert.equal(alice['bonds.tracking'], true); assert.equal(alice['notebook.maxTruths'], 2);
  h.st.characters.push({ avatar: 'Dora.png', name: 'Dora', chat: 'Dora 1' });
  assert.equal((await look(h, 3))['story.language'], 'German', 'a new chat starts with the latest');
});

test('nothing is kept for a chat played with another preset, and full storage does not stop a reply', async () => {
  const h = await mount({ characters: characters() });
  await reply(h, 0); assert.equal(stored(h, 'Alice'), null);
  Object.assign(h.st, RADIANCE);
  const { setItem } = h.storage; h.storage.setItem = () => { throw new Error('full'); };
  await reply(h, 0); assert.equal(stored(h, 'Alice'), null);
  h.storage.setItem = setItem; await reply(h, 0, 'swipe'); assert.ok(stored(h, 'Alice'));
});

test('a reply that arrives while the workspace of a new chat is open does not stop it saving', async () => {
  for (const sharedSettings of [false, true]) {
    const h = await mount({ characters: characters(), extensionSettings: { radianceWithin: { sharedSettings } } }); Object.assign(h.st, RADIANCE);
    await visit(h, 1, v => { v['story.language'] = 'German'; });
    h.st.characterId = 0; const p = await page(h);
    await reply(h, 0);
    p.save(v => { v['seeds.enabled'] = false; }); p.save();
    assert.equal(JSON.parse(h.storage.data.get(PREFS))['seeds.enabled'], false);
  }
});

test('looking at a chat an older version saved leaves what new chats start with', async () => {
  const h = await mount({ characters: characters() });
  await visit(h, 0, v => { v['abilities.enabled'] = false; });
  const key = [...h.storage.data.keys()].find(name => /Alice/.test(name)), old = JSON.parse(h.storage.data.get(key));
  for (const name of ['layout.enabled', 'story.language', 'story.pronouns', 'systems.left', 'bodyState.tracking', 'npcRelations.tracking']) delete old.values[name];
  old.values = Object.fromEntries(Object.entries(old.values).reverse());
  h.storage.data.set(key, JSON.stringify(old));
  leave(h.st);
  await visit(h, undefined, v => { v['story.language'] = 'German'; v['seeds.enabled'] = false; v['abilities.enabled'] = true; });
  await visit(h, 0);
  const next = await look(h, 2);
  assert.equal(next['story.language'], 'German'); assert.equal(next['seeds.enabled'], false); assert.equal(next['abilities.enabled'], true);
  await visit(h, 0, v => { v['bonds.tracking'] = false; });
  assert.equal(JSON.parse(h.storage.data.get(PREFS))['bonds.tracking'], false, 'a real change still reaches them');
});

test('a window without a chat does not undo what another tab changed', async () => {
  const h = await mount({ characters: characters() }); leave(h.st);
  await visit(h, undefined, v => { v['story.language'] = 'English'; });
  const other = await mount({ characters: characters(), storage: h.storage });
  for (const step of ['save', 'setSharing']) {
    const p = await page(h), language = step === 'save' ? 'German' : 'French';
    await visit(other, 1, v => { v['story.language'] = language; });
    assert.throws(() => step === 'save' ? p.save() : p.bridge.setSharing(true), /changed in another tab/);
    assert.equal(JSON.parse(h.storage.data.get(PREFS))['story.language'], language);
    h.close();
    assert.equal((await look(h))['story.language'], language, 'opened again, it shows them');
  }
  const p = await page(h); p.save(v => { v['story.language'] = 'Italian'; }); p.save(); h.close();
  assert.equal((await look(other, 2))['story.language'], 'Italian');
});

test('story currencies stay with their chat', async () => {
  const h = await mount({ characters: characters() });
  await visit(h, 0, v => { v['world.currencies'] = ['royal coin']; v['seeds.enabled'] = false; });
  const next = await look(h, 1);
  assert.equal(next['seeds.enabled'], false); assert.deepEqual(next['world.currencies'], []);
  // A copy an earlier version carried is left behind too.
  const prefs = JSON.parse(h.storage.data.get(PREFS)); assert.equal(Object.hasOwn(prefs, 'world.currencies'), false);
  h.storage.data.set(PREFS, JSON.stringify({ ...prefs, 'world.currencies': ['royal coin'] }));
  assert.deepEqual((await look(h, 2))['world.currencies'], []);
  leave(h.st); assert.deepEqual((await look(h))['world.currencies'], []);
  // A branch is the same story.
  h.st.characterId = 0; h.st.characters[0].chat = 'Alice 1 - Branch'; h.st.chatMetadata = { main_chat: 'Alice 1' };
  assert.deepEqual((await look(h, 0))['world.currencies'], ['royal coin']);
});

test('Quick access without a chat goes by the settings of new chats', () => {
  const host = readFileSync(new URL('../extension/index.js', import.meta.url), 'utf8');
  assert.match(host, /readValues: \(\) => \{ const scope = workspaceScope\(\);/);
});
