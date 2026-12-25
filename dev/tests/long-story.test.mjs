// A story of many hundred replies: a full journal or notebook still takes in what is new.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotebookReader } from '../extension/native-notebook.js';
import { createQuestsReader } from '../extension/native-quests.js';
import { projectNotebook } from '../extension/ui/notebook-model.js';
import { projectQuests } from '../extension/ui/quest-tracking.js';

const chat = (tag, bodies) => bodies.map((body, n) => ({ is_user: false, mes: `She nods.\n<!--\n<${tag}>\n${body}\n</${tag}>\n-->`, send_date: String(n), swipe_id: 0 }));
const word = n => ['amber', 'birch', 'copper', 'dune', 'ember', 'frost', 'grove', 'hollow', 'iron', 'jade'][n % 10] + ['ash', 'bell', 'crow', 'door', 'elm', 'fern', 'gate', 'hill', 'inn', 'key'][Math.floor(n / 10) % 10] + (n >= 100 ? 'b' : '');

test('Quests: finished ones leave a full journal, open ones and the player’s own stay', () => {
  const bodies = ['Accepted: Guard the bridge | Type: Quest | From: Rowan'];
  for (let n = 0; n < 100; n++) bodies.push(`Accepted: Errand of ${word(n)} | Type: Chore | From: Mira`, `Completed: Errand of ${word(n)} (done)`);
  const mine = { id: 'q_mine', kind: 'task', title: 'My own note', giver: { kind: 'other', name: 'Me' }, status: 'completed', objectives: [{ id: 'g1', text: 'Remember it', current: 1, target: 1 }], reward: { mode: 'none', text: '', received: false }, log: [] };
  const view = projectQuests([mine], createQuestsReader()(chat('Quests_Update', bodies)), {}), titles = view.records.map(quest => quest.title);
  assert.equal(titles.length, 80);
  for (const title of ['Guard the bridge', 'My own note', `Errand of ${word(99)}`]) assert.ok(titles.includes(title), title);
  assert.ok(!titles.includes(`Errand of ${word(0)}`));
  assert.ok(!view.events.some(event => event.kind === 'full'));
});

test('Notebook: truths that came out long ago leave a full notebook, and their ids are not given again', () => {
  const bodies = [];
  for (let n = 0; n < 110; n++) bodies.push(`Truth+: T${n + 1} The ${word(n)} keeper buried the ${word(n + 3)} letter\nHidden from: Kei`, `Truth-: T${n + 1} out (Kei saw it)`);
  bodies.push('Truth+: T111 Mira is the lost heir\nHidden from: Kei');
  const view = projectNotebook([], createNotebookReader()(chat('Notebook_Update', bodies)), { playerNames: ['Kei'] });
  assert.equal(view.truths.length, 100);
  assert.deepEqual(view.truths.filter(truth => !truth.past).map(truth => [truth.id, truth.truth]), [['T111', 'Mira is the lost heir']]);
  assert.equal(view.nextId, 111);
});
