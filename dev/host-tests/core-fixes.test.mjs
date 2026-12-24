// Core fixes from the December core scan: the SillyTavern hookup keeps a chat's
// workspace through renames and deletes it with the chat, story evidence survives
// the Prompt Manager's dry run and Regenerate, Continue keeps block names, and a
// branch starts from the chat it came from.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, memoryStorage, EVENT_TYPES as T } from './st-host.mjs';
import { createWorldReader } from '../extension/native-world.js';
import { createBondsReader } from '../extension/native-bonds.js';
import { withoutHiddenBlocks, locateHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { validateValues, freshState } from '../extension/ui/workspace-state.js';
import { shownBlocks } from '../extension/native-scene.js';
import { createFamilyBot } from '../extension/ui/family-model.js';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const keys = storage => [...storage.data.keys()].filter(key => key.startsWith('radiance-within:host-manual:v1:'));
async function saveLocation(h, place) {
  const w = await h.open();
  const state = w.bridge.load() ?? w.bridge.fresh();
  state.values['demo.world.location'] = place;
  w.bridge.save(state);
  h.close();
  await tick();
}
const location = async h => { const w = await h.open(); const value = w.bridge.load()?.values?.['demo.world.location']; h.close(); await tick(); return value; };

test('Renaming a chat or its character keeps the workspace; deleting the chat removes it', async () => {
  const h = await mount();
  await saveLocation(h, 'The Lantern Archive');
  const old = h.st.characters[0].chat;
  h.st.characters[0].chat = 'My adventure';
  await h.eventSource.emit(T.CHAT_CHANGED, 'My adventure');
  await h.eventSource.emit(T.CHAT_RENAMED, { avatarId: 'Alice.png', groupId: null, oldFileName: `${old}.jsonl`, newFileName: 'My adventure.jsonl' });
  assert.equal(await location(h), 'The Lantern Archive');
  assert.equal(keys(h.storage).length, 1);

  h.st.characters[0] = { ...h.st.characters[0], avatar: 'Alicia.png', name: 'Alicia' };
  await h.eventSource.emit(T.CHARACTER_RENAMED, 'Alice.png', 'Alicia.png');
  await h.eventSource.emit(T.CHAT_CHANGED, 'My adventure');
  assert.equal(await location(h), 'The Lantern Archive');
  assert.match(keys(h.storage)[0], /Alicia\.png/);

  await h.eventSource.emit(T.CHAT_DELETED, 'Some other chat');
  assert.equal(keys(h.storage).length, 1, 'another chat being deleted leaves this one');
  await h.eventSource.emit(T.CHAT_DELETED, 'My adventure');
  assert.equal(keys(h.storage).length, 0);
});

test('A group chat rename moves only that group chat', async () => {
  const groups = [{ id: '17', chat_id: 'Group chat 1', chats: ['Group chat 1'] }];
  const h = await mount({ groups });
  h.st.groupId = '17';
  await h.eventSource.emit(T.CHAT_CHANGED, 'Group chat 1');
  await saveLocation(h, 'Guild hall');
  groups[0].chat_id = 'Guild nights';
  await h.eventSource.emit(T.CHAT_CHANGED, 'Guild nights');
  await h.eventSource.emit(T.CHAT_RENAMED, { avatarId: undefined, groupId: '17', oldFileName: 'Group chat 1.jsonl', newFileName: 'Guild nights.jsonl' });
  assert.equal(await location(h), 'Guild hall');
  await h.eventSource.emit(T.GROUP_CHAT_DELETED, 'Guild nights');
  await tick();
  assert.equal(keys(h.storage).length, 0);
});

test('A group chat SillyTavern failed to delete keeps its workspace', async () => {
  // deleteGroup() announces every chat of the group before it looks at the server's answer.
  const groups = [{ id: '17', chat_id: 'Guild nights', chats: ['Guild nights', 'Harvest fair'] }], server = { files: ['Guild nights', 'Harvest fair'] };
  const h = await mount({ groups, server });
  h.st.groupId = '17';
  for (const chat of ['Harvest fair', 'Guild nights']) {
    groups[0].chat_id = chat;
    await h.eventSource.emit(T.CHAT_CHANGED, chat);
    await saveLocation(h, `${chat} hall`);
  }
  assert.equal(keys(h.storage).length, 2);
  const deleteGroup = async () => { for (const chat of groups[0].chats) await h.eventSource.emit(T.GROUP_CHAT_DELETED, chat); await tick(); };
  await deleteGroup();
  assert.equal(keys(h.storage).length, 2, 'the server still has both chats');
  assert.equal(await location(h), 'Guild nights hall');
  assert.deepEqual(h.requests[0].slice(0, 2), ['/api/chats/group/info', { id: 'Guild nights' }]);
  assert.equal(h.requests[0][2]['X-CSRF-Token'], 'token');

  // No clear answer: an error, a refusal, or no server at all.
  server.files = [];
  for (const state of [{ status: 500 }, { status: 403 }, { down: true }]) {
    Object.assign(server, { status: 0, down: false }, state);
    await deleteGroup();
    assert.equal(keys(h.storage).length, 2);
  }
  // Only the chat that is really gone loses its workspace, also when the group has closed meanwhile.
  Object.assign(server, { status: 0, down: false, files: ['Harvest fair'] });
  const deleting = deleteGroup();
  h.st.groupId = null;
  await deleting;
  assert.equal(keys(h.storage).length, 1);
  assert.match(keys(h.storage)[0], /Harvest%20fair|Harvest fair/);
  server.files = [];
  await h.eventSource.emit(T.GROUP_CHAT_DELETED, 'Harvest fair.jsonl');
  await tick();
  assert.equal(keys(h.storage).length, 0);
});

test('Reset starts from your carried settings, and another tab saving never makes a new chat look changed', async () => {
  const storage = memoryStorage();
  const h = await mount({ storage });
  let w = await h.open();
  const state = w.bridge.load();
  state.values['notebook.maxTruths'] = 2; state.values['world.currencies'] = ['crowns', 'marks'];
  w.bridge.save(state);
  // Reset reads the same starting state a new chat gets, so the carried settings stay.
  assert.equal(w.bridge.fresh().values['notebook.maxTruths'], 2);
  assert.deepEqual(w.bridge.fresh().values['world.currencies'], [], 'the currencies belong to the story that is cleared');
  h.close(); await tick();

  h.st.characters[0].chat = 'Never saved';
  await h.eventSource.emit(T.CHAT_CHANGED, 'Never saved');
  w = await h.open();
  const fresh = w.bridge.load();
  // Another tab saves a different chat and changes the carried settings meanwhile.
  storage.setItem('radiance-within:preferences', JSON.stringify({ 'notebook.maxTruths': 5 }));
  fresh.values['demo.world.location'] = 'Harbour';
  assert.doesNotThrow(() => w.bridge.save(fresh));
});

test('A branch starts with the dialogue colours and Family Tree of the chat it came from', async () => {
  const h = await mount();
  let w = await h.open();
  const parent = w.bridge.load();
  parent.values['dialogueColors.assignments'] = [{ id: 'c1', name: 'Mira', color: '#ff8899' }];
  parent.values['familyTree.bots'] = [createFamilyBot('Your family', 'story'), createFamilyBot('Another life', 'second')];
  parent.values['familyTree.activeBotId'] = 'second';
  parent.values['demo.world.location'] = 'Tavern';
  w.bridge.save(parent);
  h.close(); await tick();
  const main = h.st.characters[0].chat;
  h.st.characters[0].chat = 'Branch #1';
  h.st.chatMetadata = { main_chat: main };
  await h.eventSource.emit(T.CHAT_CHANGED, 'Branch #1');
  w = await h.open();
  const branch = w.bridge.load();
  assert.equal(branch.values['dialogueColors.assignments'].length, 1);
  assert.deepEqual([branch.values['familyTree.bots'].length, branch.values['familyTree.activeBotId']], [2, 'second'], 'the family that was open stays open');
  assert.equal(branch.values['demo.world.location'], 'Tavern', 'and so does the scene set by hand');
});

test('A branch keeps what was set by hand; made before later replies were taken in, it is rebuilt from its own', async () => {
  const h = await mount();
  const reply = (n, lines) => ({ is_user: false, is_system: false, name: 'Alice', swipe_id: 0, send_date: `2026-12-23T10:0${n}:00.000Z`, gen_started: `2026-12-23T10:0${n}:00.000Z`, extra: {}, mes: `Story ${n}.\n<!--\n${lines}\n-->` });
  const chat = [{ is_user: true, mes: 'I sit.', send_date: 'x' }, reply(1, '<Bonds_Update>\nMira.Trust: +2 (He listened)\n</Bonds_Update>\n<World_Update>\nLoc: Tavern\n</World_Update>'),
    { is_user: true, mes: 'I drink.', send_date: 'y' }, reply(2, '<Bonds_Update>\nMira.Trust: +1 (He stayed)\n</Bonds_Update>')];
  h.st.chat.splice(0, h.st.chat.length, ...chat);
  let w = await h.open();
  const parent = w.bridge.load(), keysOf = messages => createBondsReader()(messages).map(entry => entry.key);
  // Edited by hand after both replies: they are taken in, and the edit stands beside them.
  Object.assign(parent.values, { 'bonds.people': [{ name: 'Mira', values: { trust: 60 }, log: [] }], 'bonds.absorbed': keysOf(chat), 'bonds.tailIndex': 3, 'bonds.tailKeys': keysOf([chat[3]]) });
  w.bridge.save(parent);
  const saved = JSON.parse(h.storage.getItem(keys(h.storage).find(key => key.includes('host-manual')))).values['bonds.people'];
  h.close(); await tick();
  const main = h.st.characters[0].chat;
  const branchOf = async (name, messages) => {
    h.st.characters[0].chat = name;
    h.st.chatMetadata = { main_chat: main };
    h.st.chat.splice(0, h.st.chat.length, ...structuredClone(messages));
    await h.eventSource.emit(T.CHAT_CHANGED, name);
    const window = await h.open(), values = window.bridge.load().values;
    h.close(); await tick();
    return values;
  };
  assert.equal(saved.length, 1);
  const end = await branchOf('Branch at the end', chat);
  assert.deepEqual(end['bonds.people'], saved);
  assert.equal(end['bonds.tailIndex'], 3);
  assert.deepEqual((await branchOf('Branch after a new version', [...chat.slice(0, 3), reply(4, 'nothing')]))['bonds.people'], saved, 'the last reply was written anew');
  const swiped = { ...reply(5, 'nothing'), swipe_id: 1, swipes: [chat[3].mes, 'Another.'], swipe_info: [{ send_date: chat[3].send_date, gen_started: chat[3].gen_started }, { send_date: 'z', gen_started: 'z' }] };
  assert.deepEqual((await branchOf('Branch after a swipe', [...chat.slice(0, 3), swiped]))['bonds.people'], saved);
  const early = await branchOf('Branch from the start', chat.slice(0, 2));
  assert.deepEqual([early['bonds.people'], early['bonds.absorbed'], early['bonds.tailIndex']], [[], [], -1]);
  // It is kept at once, whatever the other chat does later.
  assert.ok(keys(h.storage).some(key => key.includes('Branch at the end')));
});

test('An unreadable chat save can be downloaded and started over', async () => {
  const h = await mount();
  let w = await h.open();
  w.bridge.save(w.bridge.load());
  h.close(); await tick();
  const key = keys(h.storage)[0];
  h.storage.setItem(key, '{"schemaVersion":3,"values":');
  w = await h.open();
  assert.throws(() => w.bridge.load(), /Unable to restore/);
  assert.equal(w.bridge.damagedText(), '{"schemaVersion":3,"values":');
  assert.equal(w.bridge.startOver(), true);
  w.bridge.save(w.bridge.fresh());
  assert.doesNotThrow(() => JSON.parse(h.storage.getItem(key)));
});

test('Continue keeps the names of the blocks already in a reply, after a reload too; a new swipe gets its own', async () => {
  const h = await mount();
  const t0 = new Date('2026-03-01T10:00:00Z'), t1 = new Date('2026-03-01T10:00:05Z');
  const reply = { is_user: false, is_system: false, name: 'Alice', swipe_id: 0, send_date: 'March 1, 2026 10:00am', gen_started: t0, gen_finished: t1, extra: {},
    mes: 'Mira glares.\n\n<!--\n<World_Update>\nLoc: Tavern\nMira.Mood: furious\n</World_Update>\n-->' };
  reply.swipes = [reply.mes]; reply.swipe_info = [{ send_date: reply.send_date, gen_started: t0, gen_finished: t1, extra: {} }];
  h.st.chat.splice(0, h.st.chat.length, { is_user: true, mes: 'I sit.', send_date: 'x' }, reply);
  const read = () => createWorldReader()(h.st.chat).map(r => r.key);
  const before = read();
  for (const when of [Date.parse('2026-03-01T10:02:00Z'), Date.parse('2026-03-01T10:05:00Z')]) {
    await h.eventSource.emit(T.GENERATION_STARTED, 'continue', {}, false);
    Object.assign(reply, { gen_started: new Date(when - 5000), gen_finished: new Date(when), send_date: new Date(when).toString(), mes: reply.mes + ' More.' });
    reply.swipes[0] = reply.mes;
    reply.swipe_info[0] = { send_date: reply.send_date, gen_started: reply.gen_started, gen_finished: reply.gen_finished, extra: structuredClone(reply.extra) };
    await h.eventSource.emit(T.MESSAGE_RECEIVED, 1, 'continue');
    await h.eventSource.emit(T.GENERATION_ENDED, 2);
    assert.deepEqual(read(), before);
  }
  const reloaded = JSON.parse(JSON.stringify(h.st.chat));
  assert.deepEqual(createWorldReader()(reloaded).map(r => r.key), before);
  const swipe = structuredClone(reloaded[1]);
  Object.assign(swipe, { swipe_id: 1, send_date: 'March 1, 2026 10:09am', gen_started: '2026-03-01T10:09:00.000Z' });
  swipe.swipe_info[1] = { send_date: swipe.send_date, gen_started: swipe.gen_started, extra: structuredClone(swipe.extra) };
  assert.notDeepEqual(createWorldReader()([reloaded[0], swipe]).map(r => r.key), before);
});

test('Custom blocks leave the prose readers see; envelope blocks still count after a Continue', () => {
  const reply = 'Mira and Tomas got married.\n\n<!--\n<World_Update>\nLoc: Chapel\n</World_Update>\n<Party_Mood>\nMira: glad\n</Party_Mood>\n-->';
  assert.equal(withoutHiddenBlocks(reply).trim(), 'Mira and Tomas got married.');
  assert.equal(withoutHiddenBlocks('A note <!-- not a block --> stays.'), 'A note <!-- not a block --> stays.');
  const continued = 'The bells ring.\n<Blocks>\n<World_Update>\nLoc: Chapel\n</World_Update>\n</Blocks>\nAnd the crowd cheers.';
  assert.deepEqual(locateHiddenBlocks(continued)?.found.map(item => item.name), ['World_Update']);
  assert.doesNotMatch(withoutHiddenBlocks(continued), /World_Update/);
});

test('Custom block tags the story cannot use are given ones it can, and the editor and runtime agree', () => {
  const label = 'Relationship status with everyone in the party';
  const custom = [{ id: 'c1', label, tag: label.replace(/\s+/g, '_'), kind: 'fields', content: 'Mira: [value]' }, { id: 'c2', label: 'Secret', tag: '_Secret', kind: 'text', content: '[text]' }];
  const values = validateValues({ ...freshState().values, 'blockStack.order': ['world', 'c1', 'c2'], 'blockStack.custom': custom }, { strict: true, nativeMode: true });
  const tags = values['blockStack.custom'].map(block => block.tag);
  assert.ok(tags.every(tag => /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(tag)), tags.join(', '));
  assert.deepEqual(shownBlocks(values).filter(block => block.custom).map(block => block.label), [label, 'Secret']);
});
