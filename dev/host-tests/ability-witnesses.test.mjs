// Who saw an ability used, through the simulated SillyTavern: the story reply, the World State window
// and the workspace page agree, and the next reply is told.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, tick } from './st-sim.mjs';
import { normalizeState } from '../extension/ui/workspace-state.js';
import { abilitiesView } from '../extension/ui/abilities.js';

const settle = () => tick(5);
const hidden = text => `The air shimmers.\n<!--\n${text.trim()}\n-->`;
async function story(texts) {
  const st = await boot([{ name: 'Mira', is_user: false, mes: 'Welcome.', send_date: '2026-03-01T09:00:00Z', extra: {}, swipe_id: 0, swipes: ['Welcome.'] }]), slots = new Map();
  st.document.querySelectorAll = () => [];
  Object.assign(st.ctx, { mainApi: 'openai', chatCompletionSettings: { preset_settings_openai: 'Radiance Within Live' }, getPresetManager: () => ({ getSelectedPresetName: () => 'Radiance Within Live', getAllPresets: () => ['Radiance Within Live'] }), setExtensionPrompt: (key, text) => { slots.set(key.replace('radiance-within:', ''), text); } });
  for (const text of texts) { await st.userSays('I raise the ward.'); await st.generate('normal', { streaming: false, text: hidden(text) }); await settle(); }
  const bridge = await st.bridge(), state = { ...normalizeState(bridge.load() ?? bridge.fresh(), { strict: false, nativeMode: true }), nativeMode: true, host: {} };
  for (const [name, read] of Object.entries({ worldState: 'readWorldState', abilities: 'readAbilities' })) Object.defineProperty(state.host, name, { get: () => bridge[read](), enumerable: true });
  slots.clear(); await st.userSays('Go on.'); await st.emit('GENERATION_STARTED', 'normal', {}, false); await settle();
  const sent = slots.get('abilities'), ward = abilitiesView(state).items.find(item => item.name === 'Ember Ward');
  st.host.dispose();
  return { ward, sent };
}
const SCENE = `<World_Update>\nDate: 14 Emberfall 812\nTime: 09:10\nLoc: Arlen Vale, Lantern Rest Inn, Common Room\nOdric.Position: By the hearth\nSela.Position: At the window\nTomas.Position: Behind the bar\n</World_Update>\n<Abilities_Update>\nLearned: Ember Ward | Type: Spell | Does: A shell of warm air | Known to: only Ari\n</Abilities_Update>`;
const LEFT = '<World_Update>\nTime: 09:30\nLeft: Tomas (to the cellar)\n</World_Update>';

test('two people see it, and both know', async () => {
  const { ward, sent } = await story([SCENE, `${LEFT}\n<Abilities_Update>\nUsed: Ember Ward | Seen by: Odric, Sela | Why: kept the sparks off\n</Abilities_Update>`]);
  assert.deepEqual(ward.knownBy, ['Odric', 'Sela']);
  assert.match(sent, /Who knows: Ari, Odric and Sela/);
  assert.match(sent, /Used: Ability name \| Seen by: names, or nobody \| Why/);
});
test('"everyone" is who was in the scene then, for the page and for the next reply', async () => {
  const { ward, sent } = await story([SCENE, `${LEFT}\n<Abilities_Update>\nUsed: Ember Ward | Seen by: everyone present\n</Abilities_Update>`, '<World_Update>\nTime: 10:00\nBram.Position: At the door\n</World_Update>']);
  assert.deepEqual(ward.knownBy, ['Odric', 'Sela'], 'not Tomas, who had left, nor Bram, who came later');
  assert.match(sent, /Who knows: Ari, Odric and Sela/);
});
