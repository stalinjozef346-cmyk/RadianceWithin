import test from 'node:test';
import assert from 'node:assert/strict';
import { forget, normalizeLastReply, sinceLast, takeBack, takeReplies } from '../extension/ui/last-reply.js';
import { bodyValues, projectBody, storedBody } from '../extension/ui/body-tracking.js';
import { bondsValues, parseBondsReply, projectBonds, storedBonds } from '../extension/ui/bonds-model.js';
import { abilitiesValues, projectAbilities } from '../extension/ui/abilities-model.js';
import { freshChatState, validateValues } from '../extension/ui/workspace-state.js';
import { attachBody } from '../extension/native-body.js';

const at = (index, key, ...ops) => ({ index, key, ops });
const K = (start, letter) => start + letter.charCodeAt(0).toString(16).padStart(16, '0');
const part = (id, severity, conditions = []) => ({ op: 'part', kind: 'regions', id, severity, conditions, note: severity === 'healthy' ? '' : `${id} ${severity}` });
// One tracker as its page and the chat use it.
function tracker(name, project, valuesOf) {
  const values = freshChatState().values, view = replies => project(sinceLast(values, name, replies), replies);
  return { values, view, edit(replies, change) { const now = view(replies); Object.assign(values, takeReplies(values, name, replies, list => valuesOf(view(list)), 20000), valuesOf(now)); change(values); Object.assign(values, structuredClone(validateValues(values, { nativeMode: true }))); } };
}
const body = () => tracker('bodyState', (v, replies) => projectBody(storedBody(v), replies, { absorbed: v['bodyState.absorbed'], tail: { index: v['bodyState.tailIndex'], keys: v['bodyState.tailKeys'] } }), bodyValues);
const hurt = view => view.regions.filter(item => !['healthy', 'unassessed'].includes(item.severity)).map(item => `${item.id} ${item.severity}`);

test('Body: after an edit, a swipe takes the old wound back and the new version counts', () => {
  const b = body(), first = at(1, K('h', 'a'), part('left_arm', 'light')), old = at(3, K('h', 'b'), part('right_leg', 'severe', ['fracture']));
  b.edit([first, old], v => { v['bodyState.armor'] = [{ id: 'vest', name: 'Leather vest', slot: 'torso' }]; });
  assert.deepEqual(hurt(b.view([first, old])), ['left_arm light', 'right_leg severe']);
  const next = at(3, K('h', 'c'), part('head', 'light', ['burn']));
  assert.deepEqual(hurt(b.view([first, next])).sort(), ['head light', 'left_arm light']);
  assert.equal(b.values['bodyState.armor'].length, 1);
  // Swiped back, deleted, and played on after deleting more.
  assert.deepEqual(hurt(b.view([first, old])), ['left_arm light', 'right_leg severe']);
  assert.deepEqual(hurt(b.view([first])), ['left_arm light']);
  assert.equal(hurt(b.view([first, at(3, K('h', 'd'), part('right_arm', 'light')), at(5, K('h', 'e'), part('thorax', 'light'))])).length, 3);
  // Another edit while the new version is on, then back to the first one: it counts again.
  b.edit([first, next], () => {});
  assert.deepEqual(hurt(b.view([first, old])).sort(), ['left_arm light', 'right_leg severe']);
});

test('Bonds: the player’s own number stays, the swiped reply’s change goes, and nothing counts twice', () => {
  const project = (v, replies) => projectBonds(storedBonds(v), replies, { fields: v['blockFields.bonds'], absorbed: v['bonds.absorbed'], tail: { index: v['bonds.tailIndex'], keys: v['bonds.tailKeys'] } });
  // A chat from before 0.5.0, where everybody started at the same values.
  const b = tracker('bonds', project, bondsValues), say = (field, n) => parseBondsReply(`<!--\n<Bonds_Update>\nMira.${field}: ${n > 0 ? '+' : ''}${n} (because of ${field} ${n})\n</Bonds_Update>\n-->`).ops[0];
  b.values['bonds.base'] = { Affection: 20, Trust: 30, Desire: 0, Tension: 10 };
  const one = at(1, K('b', 'a'), say('Trust', 2)), two = at(3, K('b', 'b'), say('Trust', 3), say('Affection', 1));
  const of = replies => { const mira = b.view(replies).people.find(person => person.name === 'Mira'); return [mira.values.Trust, mira.values.Affection, mira.log.length]; };
  const start = of([one, two]);
  b.edit([one, two], v => { v['bonds.people'] = v['bonds.people'].map(person => ({ ...person, values: { ...person.values, Affection: 80 } })); });
  assert.deepEqual(of([one, two]), [start[0], 80, start[2]]);
  const swiped = [one, at(3, K('b', 'c'), say('Trust', -1))];
  assert.equal(start[0], 35);
  assert.deepEqual(of(swiped), [31, 80, 2]);
  assert.deepEqual(of([one, two]), [start[0], 80, start[2]], 'swiped back');
  // Two messages deleted, then a new reply on the same place.
  assert.deepEqual(of([at(1, K('b', 'x'), say('Trust', 1)), at(3, K('b', 'y'), say('Trust', 1))])[1], 80);
});

test('Abilities: one the swiped reply taught goes, one the player changed stays', () => {
  const project = (v, replies) => projectAbilities(v['abilities.items'], replies, { absorbed: v['abilities.absorbed'], tail: { index: v['abilities.tailIndex'], keys: v['abilities.tailKeys'] } });
  const a = tracker('abilities', project, abilitiesValues), learn = name => ({ op: 'learned', name, fields: { description: `${name} text`, type: 'Spell' } });
  const old = at(1, K('a', 'a'), learn('Glass Skin'), learn('Ember Ward'));
  a.edit([old], v => { v['abilities.items'] = v['abilities.items'].map(item => item.name === 'Ember Ward' ? { ...item, does: 'My own words' } : item); });
  assert.deepEqual(a.view([at(1, K('a', 'b'), learn('Mist Step'))]).items.map(item => item.name).sort(), ['Ember Ward', 'Mist Step']);
  assert.deepEqual(a.view([old]).items.map(item => item.name).sort(), ['Ember Ward', 'Glass Skin']);
});

test('A paused tracker takes nothing back, and a saved note survives saving; a broken one is dropped', () => {
  const b = body(), old = at(3, K('h', 'z'), part('right_leg', 'severe'));
  b.edit([old], () => {});
  assert.equal(sinceLast(b.values, 'bodyState', null), b.values);
  assert.equal(normalizeLastReply({ index: 1, keys: ['nope'], values: {} }, 'bodyState', /^body/), null);
  assert.equal(normalizeLastReply('x', 'bodyState', /./), null);
  const fresh = freshChatState().values;
  assert.equal(validateValues({ ...fresh, 'bodyState.before': { index: 'x' } }, { nativeMode: true })['bodyState.before'], null);
});

test('What the player removes leaves the note as well', () => {
  const values = { 'rivalState.data': { proposals: [], established: [] }, 'rivalState.before': { index: 1, keys: ['k'], values: { 'rivalState.data': { had: { proposals: [{ id: 'p1', name: 'Julius' }] }, was: { proposals: [] } } } } };
  assert.doesNotMatch(JSON.stringify(forget(values, 'rivalState')), /Julius/);
  assert.deepEqual(takeBack([{ id: 1, n: 1 }, { id: 2 }], [{ id: 1, n: 0 }], [{ id: 1, n: 1 }, { id: 2 }, { id: 3 }]), [{ id: 1, n: 0 }, { id: 3 }]);
});
