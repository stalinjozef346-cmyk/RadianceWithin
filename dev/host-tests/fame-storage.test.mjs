// Fame & Infamy in the browser's storage: what an older version of the extension finds there it can open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, tick } from './st-sim.mjs';
import { takenIn } from '../extension/ui/reputation.js';
import { getReputationRecords } from '../extension/ui/reputation-model.js';
import { normalizeState } from '../extension/ui/workspace-state.js';

const reply = (lines, n) => { const mes = `She turns.\n<!--<Fame_Update>\n${lines}\n</Fame_Update>-->`; return { name: 'Mira', is_user: false, mes, send_date: `2026-03-01T09:0${n}:00.000Z`, extra: {}, swipe_id: 0, swipes: [mes] }; };
const DRAGON = 'Deed: Slew the dragon | Among: Arlam villagers | Seen as: admired | To the public: good | Weight: legendary | Source: a shepherd | About: It fell in the river';

test('an extraordinary deed is stored in words the versions before it read, and comes back as what it is', async () => {
  const st = await boot([reply(DRAGON, 1)]), open = async () => { const bridge = await st.bridge(); return { bridge, state: { ...normalizeState(bridge.load() ?? bridge.fresh(), { strict: true, nativeMode: true }), nativeMode: true, host: { reputation: bridge.readReputation() } } }; };
  const { bridge, state } = await open();
  Object.assign(state.values, takenIn(state));
  // Somebody writing about it is not the deed.
  state.values['reputation.records'][0].summary = 'They wrote "significance":"legendary" on the wall.';
  bridge.save({ schemaVersion: 3, values: state.values, subtabs: {}, activeTab: 'reputation' });
  await tick(5);
  const raw = JSON.parse([...st.store].find(([, text]) => text.includes('Slew the dragon'))[1]).values, kept = [...raw['reputation.records'], ...raw['reputation.before'].values['reputation.records'].had];
  assert.deepEqual(kept.map(record => record.significance), ['major', 'major']);
  const again = (await open()).state;
  assert.deepEqual(getReputationRecords(again).map(record => [record.significance, record.summary]), [['legendary', 'They wrote "significance":"legendary" on the wall.']]);
  assert.equal(again.values['reputation.before'].values['reputation.records'].had[0].significance, 'legendary');
  assert.ok(!('extraordinary' in again.values['reputation.records'][0]));
});
