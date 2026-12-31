// Going back after a change saved by hand: whatever was taken into the records of any system, a chat
// cut to fewer replies tells the AI what it would without that save, and the pages show the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, tick } from './st-sim.mjs';
import { TAKE_BACK_MAX } from '../extension/ui/last-reply.js';
import { SYSTEMS } from '../extension/ui/systems.js';
import { switchSystem, takeInStory } from '../extension/ui/system-switch.js';
import { normalizeState } from '../extension/ui/workspace-state.js';

const settle = () => tick(5);
// The first reply fills every system; each one after it changes most of them.
const REPLIES = [
  `<World_Update>\nDate: Monday, 14 Emberfall 812\nClock: 09:10\nSeason: Autumn\nLoc: Arlen Vale, Lantern Rest Inn, Common Room\nWx: Rain\nAtmosphere: Calm\nScene phase: Setup\nArc: Setup\nAri.Outfit: A grey travel cloak over a linen shirt\nAri.Position: At the long table by the window\nAri.Condition: Rested\nAri.Hands: Empty\nThread+: Who lit the fire\n</World_Update>
<Inventory_Update>\nItem+: Rope x3 (pack) | About: Ten arms of hemp | Why: bought\nWealth: 12 silver\n</Inventory_Update>
<Quests_Update>\nAccepted: The missing caravan | Type: Quest | From: Warden Hale | Goal: Look around 0/5\n</Quests_Update>
<Abilities_Update>\nLearned: Ember Ward | Type: Spell | Does: A shell of warm air | Known to: only Ari\n</Abilities_Update>
<Body_Update>\nLeft arm: injured | bleeding | cut by a scythe\n</Body_Update>
<Bonds_Update>\nSela.Start: Affection 38, Trust 52, Desire 0, Tension 4, Standing 20 (three winters)\n</Bonds_Update>
<Fame_Update>\nDeed: Held the north bridge | Among: Harrow millers | Seen as: admired | Weight: major | Source: a carter | About: It was seen by many.\n</Fame_Update>
<Notebook_Update>\nTruth+: T01 The bridge keeper lit the fire himself.\nHidden from: Ari, Sela\n</Notebook_Update>
<Family_Update>\nFamily: Edda | Cousin of Ari | Kind: story | Age: 51\n</Family_Update>
<Relations_Update>\nNew: Mildred (baker) & Edwin (miller) | Love interest, warm | He brings flour every week. | Ari knows: yes\n</Relations_Update>`,
  `<World_Update>\nClock: 11:30\nWx: Clear\nThread+: Where the keeper went\n</World_Update>\n<Inventory_Update>\nItem-: Rope x1 | Why: used\n</Inventory_Update>\n<Bonds_Update>\nSela.Trust: +4 (kept a promise)\n</Bonds_Update>\n<Quests_Update>\nProgress: The missing caravan | Look around 1/5\n</Quests_Update>\n<Body_Update>\nRight leg: lightly injured | bruised | a fall\n</Body_Update>`,
  `<World_Update>\nClock: 13:00\nLoc: Arlen Vale, market square\nAri.Position: By the well\nThread-: #1\n</World_Update>\n<Bonds_Update>\nSela.Affection: +3 (a shared meal)\n</Bonds_Update>\n<Fame_Update>\nDeed: Found the lost mule | Among: Arlen market folk | Seen as: admired | Weight: notable | Source: a stall keeper | About: The mule was back by noon.\n</Fame_Update>\n<Quests_Update>\nProgress: The missing caravan | Look around 2/5\n</Quests_Update>\n<Relations_Update>\nChanged: Mildred & Edwin | Dating, warm | They danced. | Why: the fair | Ari knows: yes\n</Relations_Update>`,
  `<World_Update>\nDate: Tuesday, 15 Emberfall 812\nClock: 08:20\nAtmosphere: Tense\n</World_Update>\n<Inventory_Update>\nItem+: Brass lamp x1 (belt) | About: Dented, with oil | Why: found\nWealth: 9 silver\n</Inventory_Update>\n<Body_Update>\nLeft arm: injured | bandaged | cut by a scythe\n</Body_Update>\n<Abilities_Update>\nImproved: Ember Ward | Pros: Holds for an hour (practice)\n</Abilities_Update>\n<Family_Update>\nFamily: Corin | Brother of Ari | Kind: story | Age: 17\n</Family_Update>`,
  `<World_Update>\nClock: 20:05\nLoc: Arlen Vale, Lantern Rest Inn, Common Room\nAri.Position: On the stairs\n</World_Update>\n<Bonds_Update>\nSela.Trust: -5 (a lie)\n</Bonds_Update>\n<Quests_Update>\nProgress: The missing caravan | Look around 4/5\n</Quests_Update>\n<Notebook_Update>\nClue T01: The keeper smelled of smoke.\n</Notebook_Update>`,
];
const at = n => new Date(Date.parse('2026-03-01T09:00:00Z') + n * 60000).toISOString();
const message = (mes, n, own = false) => ({ name: own ? 'Ari' : 'Mira', is_user: own, mes, send_date: at(n), extra: {}, ...(own ? {} : { swipe_id: 0, swipes: [mes], swipe_info: [{ send_date: at(n), extra: {} }] }) });
const CHAT = [message('Welcome.', 0), ...REPLIES.flatMap((text, i) => [message('Go on.', i * 2 + 1, true), message(`Sela nods and pours the tea.\n<!--\n${text}\n-->`, i * 2 + 2)])];
const upTo = replies => CHAT.slice(0, 1 + replies * 2);

async function table() {
  const st = await boot(structuredClone(upTo(0))), slots = new Map();
  st.document.querySelectorAll = () => [];
  Object.assign(st.ctx, { mainApi: 'openai', chatCompletionSettings: { preset_settings_openai: 'Radiance Within Live' }, getPresetManager: () => ({ getSelectedPresetName: () => 'Radiance Within Live', getAllPresets: () => ['Radiance Within Live'] }),
    setExtensionPrompt: (name, text) => { if (text) slots.set(name, typeof text === 'string' ? text : text.value ?? String(text)); else slots.delete(name); } });
  const open = async () => {
    const bridge = await st.bridge(), state = { ...normalizeState(bridge.load() ?? bridge.fresh(), { strict: false, nativeMode: true }), nativeMode: true, host: {} };
    for (const [name, read] of Object.entries({ worldState: 'readWorldState', bonds: 'readBonds', abilities: 'readAbilities', reputation: 'readReputation', rivals: 'readRivals', family: 'readFamily', relations: 'readRelations', seeds: 'readSeeds', body: 'readBody', quests: 'readQuests', notebook: 'readNotebook' })) Object.defineProperty(state.host, name, { get: () => bridge[read]?.() ?? null });
    return { bridge, state };
  };
  const change = async make => { const { bridge, state } = await open(); make(state); bridge.save({ schemaVersion: 3, values: state.values, subtabs: {}, activeTab: 'world' }); await settle(); };
  const chat = async list => { st.ctx.chat.length = 0; st.ctx.chat.push(...structuredClone(list)); await st.emit('CHAT_CHANGED', st.ctx.chatId); await settle(); };
  const asks = async () => { slots.clear(); await st.emit('GENERATION_STARTED', 'normal', {}, false); await settle(); const sent = Object.fromEntries(slots); await st.emit('GENERATION_ENDED', st.ctx.chat.length); await settle(); return sent; };
  await change(state => { for (const { id } of SYSTEMS) switchSystem(state, id, true); });
  return { st, change, chat, asks, store: [...st.store], reset() { st.store.clear(); for (const [key, text] of this.store) st.store.set(key, text); } };
}

const plain = sent => Object.fromEntries(Object.entries(sent).map(([slot, text]) => [slot, String(text).replace(SAVED, '')]));
const SAVED = ' It was saved after the chat’s last reply, so what it says now is right, also against older messages.';
test('after a save by hand, going back any number of replies tells the AI what it would without the save, in every system', async () => {
  const { st, change, chat, asks, ...rest } = await table(), never = [];
  for (let n = 1; n <= REPLIES.length; n++) { await chat(upTo(n)); never[n] = await asks(); }
  // The replies do change every one of these from one to the next, so the check says something.
  for (const slot of ['world-state', 'bonds', 'quests', 'body-state', 'abilities', 'reputation', 'family', 'relations']) assert.ok(new Set(never.slice(1).map(sent => sent[`radiance-within:${slot}`])).size > 1, slot);
  for (const saves of [[5], [2, 5], [3, 4, 5]]) {
    rest.reset();
    for (const n of saves) { await chat(upTo(n)); await change(takeInStory); }
    for (let n = REPLIES.length; n >= REPLIES.length - TAKE_BACK_MAX; n--) {
      await chat(upTo(n));
      // Right after a save the AI is told that the record is the newest word.
      assert.deepEqual(plain(await asks()), plain(never[n]), `saved at ${saves}, back to ${n}`);
    }
    // All of them again, as if nothing was ever deleted.
    await chat(upTo(5));
    assert.deepEqual(plain(await asks()), plain(never[5]));
  }
  st.host.dispose();
});
