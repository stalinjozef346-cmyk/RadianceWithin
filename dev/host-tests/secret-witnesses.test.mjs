// "Learned T1: everyone present" through the simulated SillyTavern: who was in the scene then, for the
// page and for the next reply alike.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, tick } from './st-sim.mjs';

const settle = () => tick(5), hidden = text => `The air shimmers.\n<!--\n${text.trim()}\n-->`;
test('a secret told before everyone present stays hidden from whoever had left', async () => {
  const st = await boot([{ name: 'Mira', is_user: false, mes: 'Welcome.', send_date: '2026-03-01T09:00:00Z', extra: {}, swipe_id: 0, swipes: ['Welcome.'] }]), slots = new Map();
  st.document.querySelectorAll = () => [];
  Object.assign(st.ctx, { mainApi: 'openai', chatCompletionSettings: { preset_settings_openai: 'Radiance Within Live' }, getPresetManager: () => ({ getSelectedPresetName: () => 'Radiance Within Live', getAllPresets: () => ['Radiance Within Live'] }), setExtensionPrompt: (key, text) => { slots.set(key.replace('radiance-within:', ''), text); } });
  for (const text of ['<World_Update>\nDate: 14 Emberfall 812\nTime: 09:10\nLoc: Arlen Vale, Lantern Rest Inn, Common Room\nOdric.Position: By the hearth\nSela.Position: At the window\nTomas.Position: Behind the bar\n</World_Update>\n<Notebook_Update>\nTruth+: T01 The well is poisoned.\nHidden from: Odric, Sela, Tomas, the reader\n</Notebook_Update>',
    '<World_Update>\nTime: 09:30\nLeft: Tomas (to the cellar)\n</World_Update>\n<Notebook_Update>\nLearned T01: everyone present\n</Notebook_Update>', '<World_Update>\nTime: 10:00\nBram.Position: At the door\n</World_Update>']) {
    await st.userSays('I ask about the well.'); await st.generate('normal', { streaming: false, text: hidden(text) }); await settle();
  }
  const bridge = await st.bridge(), read = bridge.readNotebook();
  assert.deepEqual([...(read.present[4] ?? [])].sort(), ['Odric', 'Sela']);
  slots.clear(); await st.userSays('Go on.'); await st.emit('GENERATION_STARTED', 'normal', {}, false); await settle();
  assert.match(slots.get('author-notebook'), /Truth: The well is poisoned\.\nHidden from: Tomas(?:, the reader)?\n/);
  st.host.dispose();
});
