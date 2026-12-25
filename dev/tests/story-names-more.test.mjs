// One person under several names: a description that gets a name, and a full name after a short one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotebookReader } from '../extension/native-notebook.js';
import { createAbilitiesReader } from '../extension/native-abilities.js';
import { createWorldReader } from '../extension/native-world.js';
import { projectNotebook } from '../extension/ui/notebook-model.js';
import { projectAbilities } from '../extension/ui/abilities-model.js';
import { projectWorld } from '../extension/ui/world-model.js';

const say = (...blocks) => ({ is_user: false, mes: `She nods.\n<!--\n${blocks.map(([tag, lines]) => `<${tag}>\n${lines}\n</${tag}>`).join('\n')}\n-->`, send_date: '1', swipe_id: 0 });
const named = ['World_Update', 'The scarred merchant.Name: Kadomon Risch'];
const truth = ['Notebook_Update', 'Truth+: T1 The crate holds the ring of the heir.\nHidden from: The scarred merchant, Kei'];

test('Notebook: a truth hidden from somebody known by a description goes on under their name', () => {
  const view = chat => projectNotebook([], createNotebookReader()(chat), { playerNames: ['Kei'] }).truths[0];
  assert.equal(view([say(truth)]).hiddenFrom, 'The scarred merchant, Kei');
  assert.equal(view([say(truth), say(named)]).hiddenFrom, 'Kadomon Risch, Kei');
  assert.equal(view([say(truth), say(named), say(['Notebook_Update', 'Learned T1: Kadomon'])]).hiddenFrom, 'Kei');
  // The reply that tells the name may still use the old one.
  assert.equal(view([say(truth), say(named, ['Notebook_Update', 'Learned T1: The scarred merchant'])]).hiddenFrom, 'Kei');
});

test('Abilities: the same person is not listed twice as knowing one, and a name alone starts no list', () => {
  const view = (...chat) => projectAbilities([], createAbilitiesReader()(chat), { playerNames: ['Kei'], filled: false });
  const learned = ['Abilities_Update', 'Learned: Hollow Step | Type: Skill | Does: walks in shadow | Known to: only Kei'], shown = who => ['Abilities_Update', `Revealed: Hollow Step -> ${who} (saw it)`];
  assert.deepEqual(view(say(learned), say(shown('The scarred merchant')), say(named, shown('The scarred merchant')), say(shown('Kadomon'))).items[0].knownBy, ['Kadomon Risch']);
  assert.deepEqual(view(say(learned), say(shown('Eris')), say(shown('Eris Boreas Greyrat')), say(shown('Paul Greyrat, Zenith Greyrat'))).items[0].knownBy, ['Eris', 'Paul Greyrat', 'Zenith Greyrat']);
  assert.deepEqual(view(say(learned), say(shown('The guard')), say(shown('The guard captain'))).items[0].knownBy, ['The guard', 'The guard captain']);
  assert.equal(view(say(named)).started, false);
  assert.equal(view(say(learned)).started, true);
});

test('World State: "Eris Boreas Greyrat" is the Eris already here, and other people stay others', () => {
  const cast = (...lines) => projectWorld({}, createWorldReader()(lines.map(line => say(['World_Update', line]))), { playerNames: ['Kei'] }).cast.map(person => [person.name, person.present]);
  assert.deepEqual(cast('Eris.Position: by the door', 'Eris Boreas Greyrat.Outfit: red dress'), [['Eris', true]]);
  assert.deepEqual(cast('Eris.Position: by the door', 'Left: Eris Boreas Greyrat'), []);
  assert.deepEqual(cast('エリス.Outfit: red', 'エリス・グレイラット.Mood: calm'), [['エリス', true]]);
  for (const [one, two] of [['The guard', 'The guard captain'], ['Tomas', 'Tomas’s sister'], ['Greyrat', 'Paul Greyrat'], ['Paul Greyrat', 'Zenith Greyrat']]) assert.equal(cast(`${one}.Mood: calm`, `${two}.Mood: calm`).length, 2, `${one} / ${two}`);
  assert.deepEqual(cast('Eris.Mood: calm', 'Eris and Mira.Mood: glad'), [['Eris', true], ['Mira', true]]);
});
