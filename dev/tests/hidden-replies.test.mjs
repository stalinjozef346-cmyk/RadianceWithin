// SillyTavern's /hide, and extensions that hide the replies they have
// summarized (Summaryception), set is_system on a story reply. Its updates keep
// counting in every tracker; SillyTavern's own notes never do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isStoryReply, takenIn } from '../extension/ui/reply-blocks.js';
import { latestReply } from '../extension/ui/world-changes.js';
import { createQuestsReader } from '../extension/native-quests.js';
import { createCardReader, createWorldReader, findCardStatus, worldProjection } from '../extension/native-world.js';
import { createAbilitiesReader } from '../extension/native-abilities.js';
import { createBodyReader, bodyProjection } from '../extension/native-body.js';
import { createBondsReader } from '../extension/native-bonds.js';
import { createSeedsReader } from '../extension/native-seeds.js';
import { createFameReader } from '../extension/native-reputation.js';
import { createNotebookReader } from '../extension/native-notebook.js';
import { cardSpeaker, createColorsReader } from '../extension/native-dialogue.js';
import { readPanels } from '../extension/native-scene.js';
import { projectQuests } from '../extension/ui/quest-tracking.js';
import { projectAbilities } from '../extension/ui/abilities-model.js';
import { projectBonds } from '../extension/ui/bonds-model.js';
import { projectSeeds } from '../extension/ui/seeds-model.js';
import { projectFame } from '../extension/ui/reputation-tracking.js';
import { projectNotebook } from '../extension/ui/notebook-model.js';
import { BODY_ABSORBED_MAX } from '../extension/ui/body-tracking.js';

const UPDATES = `<!--
<World_Update>
Location: Arlam market
Weather: light rain
Emilia.Mood: worried
</World_Update>
<Inventory_Update>
Item+: Iron lantern x1
</Inventory_Update>
<Quests_Update>
Accepted: Find the lost cat | Type: Task | From: Petra | Goal: Cat found 0/1
</Quests_Update>
<Abilities_Update>
Learned: Ember Ward | Type: Spell | Does: a shell of warm air | Drawbacks: leaves you thirsty
</Abilities_Update>
<Body_Update>
Left forearm: injured | bleeding | a deep cut
</Body_Update>
<Bonds_Update>
Emilia.Trust: +2 (you kept your word)
</Bonds_Update>
<Seeds_Update>
Planted: threat | Wolves gather by the north road
</Seeds_Update>
<Fame_Update>
Deed: Pulled Petra out of the river | Among: Arlam villagers | Seen as: admired | Weight: notable | Source: Petra, who was there | About: He jumped in.
</Fame_Update>
<Notebook_Update>
Truth+: T1 The harbour master forged the tide tables.
Hidden from: Subaru
</Notebook_Update>
<Colors_Update>
Petra = #5FA8FF
</Colors_Update>
-->`;
let sent = 0;
const reply = (mes, extra = {}) => ({ name: 'Emilia', original_avatar: 'emilia.png', is_user: false, is_system: false, mes, swipe_id: 0, send_date: `2026-12-23T07:${String(++sent % 60).padStart(2, '0')}:00.000Z`, extra: { api: 'custom', model: 'm' }, ...extra });
const you = mes => ({ name: 'Subaru', is_user: true, is_system: false, mes, extra: {} });
// What /hide does, and what Summaryception adds first.
const hide = (message, ghosted = false) => ({ ...message, is_system: true, extra: { ...message.extra, ...(ghosted ? { sc_ghosted: true } : {}) } });

const FIELDS = [{ id: 'trust', label: 'Trust', type: 'meter', min: -100, max: 100, enabled: true }];
const fameReplies = () => { const read = createFameReader(); return chat => read(chat).replies; };
const READERS = {
  quests: [createQuestsReader, replies => projectQuests([], replies).records.map(item => [item.title, item.status])],
  world: [createWorldReader, null],
  abilities: [createAbilitiesReader, replies => projectAbilities([], replies).items.map(item => item.name)],
  body: [createBodyReader, replies => bodyProjection({}, replies).regions.filter(item => item.severity === 'injured').map(item => item.id)],
  bonds: [createBondsReader, replies => projectBonds({ people: [] }, replies, { fields: FIELDS }).people.map(item => [item.name, item.values])],
  seeds: [createSeedsReader, replies => projectSeeds([], replies).items.map(item => item.text)],
  fame: [fameReplies, replies => projectFame({}, replies).records.map(item => item.id)],
  notebook: [createNotebookReader, replies => projectNotebook([], replies).truths.map(item => item.truth)],
  colors: [createColorsReader, null],
};

// Every message SillyTavern writes with is_system on its own (system-messages.js, tool-calling.js, slash-commands.js).
const NOTES = {
  help: { name: 'SillyTavern System', force_avatar: 'img/five.png', is_user: false, is_system: true, extra: { type: 'help', swipeable: false } },
  generic: { name: 'SillyTavern System', force_avatar: 'img/five.png', is_user: false, is_system: true, extra: { type: 'generic' } },
  'macro help': { name: 'SillyTavern System', force_avatar: 'img/five.png', is_user: false, is_system: true, extra: { type: 'macros', uses_system_ui: true } },
  'safety notice': { name: 'SillyTavern System', force_avatar: 'img/five.png', is_user: false, is_system: true },
  'tool call': { name: 'SillyTavern System', force_avatar: 'img/five.png', is_user: false, is_system: true, extra: { isSmallSys: true, tool_invocations: [{ name: 'roll' }] } },
  comment: { name: 'Note', force_avatar: 'img/quill.png', is_user: false, is_system: true, extra: { type: 'comment', isSmallSys: false } },
  narrator: { name: 'System', force_avatar: 'img/five.png', is_user: false, is_system: true, extra: { type: 'narrator', bias: null } },
};

test('a hidden story reply keeps its updates in every tracker', () => {
  const visible = [you('Hello.'), reply(UPDATES), you('I look around.'), reply('Nothing new.')];
  for (const ghosted of [false, true]) {
    const hidden = visible.map((message, index) => index < 2 ? hide(message, ghosted) : message);
    for (const [name, [create, project]] of Object.entries(READERS)) {
      const before = create()(visible), after = create()(hidden);
      assert.ok(before.length, `${name}: the sample update is read`);
      assert.deepEqual(after.map(({ hidden: _, ...entry }) => entry), before.map(({ hidden: _, ...entry }) => entry), `${name}: the same updates, with the same keys`);
      if (name !== 'colors') assert.ok(after.every(entry => entry.hidden === true) && before.every(entry => !('hidden' in entry)), name);
      if (project) { assert.ok(project(before).length, name); assert.deepEqual(project(after), project(before), name); }
    }
  }
  // The same reader notices a reply hidden later, whose text did not change.
  const read = createQuestsReader(), message = visible[1];
  assert.equal(read([message])[0].hidden, undefined);
  assert.equal(read([hide(message)])[0].hidden, true);
  message.is_system = true;
  assert.equal(read([message])[0].hidden, true);
});

test('SillyTavern’s own notes, tool calls and comments never count, even when they quote an update', () => {
  for (const [name, note] of Object.entries(NOTES)) {
    const message = { ...note, mes: UPDATES, send_date: 'n1' };
    assert.equal(isStoryReply(message), false, name);
    for (const [tracker, [create]] of Object.entries(READERS)) assert.deepEqual(create()([message]), [], `${tracker}: ${name}`);
    assert.equal(cardSpeaker({ characters: [{ avatar: 'emilia.png', name: 'Emilia' }], characterId: 0 }, message), null, name);
  }
  assert.equal(isStoryReply(hide(you('Hello.'))), false, 'your own hidden message is not a reply');
  for (const value of [null, undefined, 'text', {}, { is_system: true }]) assert.equal(isStoryReply(value), false);
  // A character's line sent small with /sendas is a reply, hidden or not.
  assert.equal(isStoryReply(hide(reply('Hm.', { extra: { isSmallSys: true, gen_id: 1 } }))), true);
  // Its dialogue color stays too: hidden replies are still shown in the chat.
  assert.equal(cardSpeaker({ characters: [{ avatar: 'emilia.png', name: 'Emilia' }], characterId: 0 }, hide(reply('"Hm."')))?.name, 'Emilia');
});

test('the world stands the same after its replies are hidden, status block and latest changes included', () => {
  const status = 'She looks up.\n\nWORLD STATE\nDay: 3 | Season: Late autumn | Time: 18:10 (Evening)\nCondition: Tired but unhurt\nPresent: Emilia';
  const chat = [you('Hello.'), reply(UPDATES), you('I wait.'), reply(status), you('I look around.'), reply('<!--\n<World_Update>\nWeather: clear\n</World_Update>\n-->')];
  const card = [{ label: 'Time', feeds: 'time', show: true }];
  const values = { 'world.card': card };
  const view = messages => { const { scene, player, cast, items, wealth, threads } = worldProjection(values, messages, { user: 'Subaru', readWorld: createWorldReader(), readCard: createCardReader() }); return { scene, player, cast, items, wealth, threads }; };
  const all = chat.map(message => hide(message, true));
  assert.equal(view(chat).scene.weather, 'clear');
  assert.equal(view(chat).items.length, 1);
  assert.deepEqual(view(all), view(chat));
  assert.deepEqual(findCardStatus(all), findCardStatus(chat));
  assert.equal(latestReply(all), 5);
  assert.equal(latestReply(all, { skip: 5 }), 3);
});

test('the latest reply passes over notes and pictures posted out of sight', () => {
  const picture = { name: 'Emilia', is_user: false, is_system: true, mes: 'a girl in the rain', extra: { media: [{ url: 'x.png', type: 'image', source: 'generated' }], media_index: 0, inline_image: false } };
  const chat = [reply('First.'), hide(reply('Second.')), { ...NOTES.comment, mes: 'My note' }, picture, { ...NOTES['tool call'], mes: 'rolled' }, you('Hm.')];
  assert.equal(latestReply(chat), 1);
  const blocks = [{ id: 'chatter' }];
  const thoughts = '<!--\n<NPC_Inner_Chatter>\nEmilia: He seems tired.\n</NPC_Inner_Chatter>\n-->';
  const panels = readPanels([you('Hi.'), hide(reply(`She nods.\n${thoughts}`)), picture], blocks);
  assert.equal(panels.at, 1);
  assert.equal(panels.chatter[0].name, 'Emilia');
});

test('hidden updates count once: taken in by a save they stay taken in, and new ones still arrive', () => {
  const read = createQuestsReader();
  const offer = (title, extra) => reply(`<!--\n<Quests_Update>\nAccepted: ${title} | Type: Task | From: Petra | Goal: ${title} 0/1\n</Quests_Update>\n-->`, extra);
  const done = title => reply(`<!--\n<Quests_Update>\nCompleted: ${title}\n</Quests_Update>\n-->`);
  const chat = [offer('Find the cat'), offer('Mend the fence'), offer('Carry the milk')];
  const saved = projectQuests([], read(chat.slice(0, 2)));
  const absorbed = read(chat.slice(0, 2)).map(entry => entry.key), tail = { index: 1, keys: [absorbed[1]] };
  const titles = (messages, records = saved.records) => projectQuests(records, read(messages), { absorbed, tail }).records.map(item => `${item.title}:${item.status}`);
  const now = titles(chat);
  assert.equal(now.length, 3);
  assert.deepEqual(titles(chat.map(message => hide(message, true))), now, 'the third was not saved yet and still counts');
  // The author cleared the journal by hand after taking both in: neither comes back.
  assert.deepEqual(titles(chat.map(message => hide(message)), []), ['Carry the milk:active']);
  // Later replies go on from there.
  assert.ok(titles([...chat.map(message => hide(message)), done('Carry the milk')]).includes('Carry the milk:completed'));
});

test('a save made while older replies were hidden and not counted is not undone by them', () => {
  const read = createWorldReader();
  const place = where => reply(`<!--\n<World_Update>\nLocation: ${where}\n</World_Update>\n-->`);
  const old = place('Roswaal Mansion'), seen = place('Arlam market'), later = place('Capital gate');
  const absorbed = read([seen]).map(entry => entry.key);
  const values = { 'demo.world.location': 'Arlam market, by the well', 'world.absorbed': absorbed, 'world.savedAt': 4 };
  const where = chat => worldProjection(values, chat, { user: 'Subaru', readWorld: read }).scene.location;
  assert.equal(where([hide(old), you('a'), seen]), 'Arlam market, by the well');
  assert.equal(where([hide(old), you('a'), hide(seen)]), 'Arlam market, by the well');
  assert.equal(where([hide(old), you('a'), hide(seen), you('b'), hide(later)]), 'Capital gate');
  // Nothing taken in yet: everything counts, in order.
  assert.deepEqual([...takenIn([], read([hide(old), hide(seen)]))], []);
  // An older reply still in sight counts as before.
  assert.equal(takenIn(absorbed, read([old, seen])).size, 1);
  assert.equal(takenIn(absorbed, read([hide(old), seen])).size, 2);
  for (const value of [null, undefined, 'x']) assert.equal(takenIn(value, value).size, 0);
});

test('a long hidden history never drops out of what the body record has taken in', () => assert.ok(BODY_ABSORBED_MAX >= 20000));
