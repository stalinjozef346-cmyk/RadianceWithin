import test from 'node:test';
import assert from 'node:assert/strict';
import { TAKE_BACK_MAX, forget, normalizeLastReply, remade, renoted, sinceLast, takeBack, takeReplies } from '../extension/ui/last-reply.js';
import { movedPlaces } from '../extension/ui/message-place.js';
import { bodyValues, projectBody, storedBody } from '../extension/ui/body-tracking.js';
import { bondsValues, parseBondsReply, projectBonds, storedBonds } from '../extension/ui/bonds-model.js';
import { abilitiesValues, projectAbilities } from '../extension/ui/abilities-model.js';
import { freshChatState, validateValues } from '../extension/ui/workspace-state.js';
import { createFamilyReader, familyOf, withFamily } from '../extension/native-family.js';
import { createRelationsReader, relationsOf } from '../extension/native-relations.js';
import { familyProjection, familyTakeIn } from '../extension/ui/family-tracking.js';
import { relationsProjection, relationsTakeIn } from '../extension/ui/relations-tracking.js';
import { attachBody } from '../extension/native-body.js';
import { createNotebookReader } from '../extension/native-notebook.js';
import { notebookOf, notebookTakeIn } from '../extension/ui/notebook-model.js';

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

test('Going back several replies after an edit takes back what each of them did, as far as is noted', () => {
  const places = ['left_arm', 'right_arm', 'left_leg', 'right_leg', 'thorax', 'head'], replies = places.map((id, i) => at(1 + i * 2, K('h', 'abcdef'[i]), part(id, 'light')));
  const all = n => places.slice(0, n).map(id => `${id} light`).sort(), of = (b, list) => hurt(b.view(list)).sort();
  // Everything taken in with one edit, or some with an earlier one.
  for (const first of [0, 2, 4, 5]) {
    const b = body();
    if (first) b.edit(replies.slice(0, first), () => {});
    b.edit(replies, v => { v['bodyState.armor'] = [{ id: 'vest', name: 'Leather vest', slot: 'torso' }]; });
    for (let n = places.length; n >= places.length - TAKE_BACK_MAX; n--) assert.deepEqual(of(b, replies.slice(0, n)), all(n), `saved at ${first}, back to ${n}`);
    // Further back nothing is noted any more, so the oldest stay.
    assert.deepEqual(of(b, replies.slice(0, 1)), all(places.length - TAKE_BACK_MAX));
    // Two deleted and another written instead; then the deleted ones come back with an undo of the chat.
    assert.deepEqual(of(b, [...replies.slice(0, 4), at(9, K('h', 'x'), part('stomach', 'severe'))]), [...all(4), 'stomach severe'].sort());
    assert.deepEqual(of(b, replies), all(6));
    // An edit made after going back holds, and knows the older ones still.
    b.edit(replies.slice(0, 4), v => { v['bodyState.armor'] = []; });
    assert.deepEqual([of(b, replies.slice(0, 4)), of(b, replies.slice(0, 3)), b.view(replies.slice(0, 3)).armor.length], [all(4), all(3), 0]);
    // One from the middle deleted while newer ones stay: it was counted, and nothing else changes.
    assert.deepEqual(of(b, replies.slice(0, 4).filter((_, i) => i !== 2)), all(4));
  }
});
test('The notes on several replies follow a joined or renamed entry, what the player removed, and a new chat', () => {
  const list = (...names) => ({ 'bonds.people': names.map(name => ({ name, n: 1 })) }), told = ['Rem', 'Ram', 'Ann'].map((name, i) => ({ index: i, key: `k${i}` }));
  const values = { 'bonds.people': [], 'bonds.absorbed': [], 'bonds.before': null };
  Object.assign(values, takeReplies(values, 'bonds', told, some => list(...['Rem', 'Ram', 'Ann'].slice(0, some.length))), list('Rem', 'Ram', 'Ann'));
  const names = (v, n) => sinceLast(v, 'bonds', told.slice(0, n))['bonds.people'].map(person => person.name).join();
  assert.deepEqual([3, 2, 1, 0].map(n => names(values, n)), ['Rem,Ram,Ann', 'Rem,Ram', 'Rem', '']);
  const rename = people => people.map(person => person.name === 'Ram' ? { ...person, name: 'Ramona' } : person), renamed = { ...values, 'bonds.people': rename(values['bonds.people']), ...renoted(values, 'bonds', 'bonds.people', rename) };
  assert.deepEqual([3, 2, 1, 0].map(n => names(renamed, n)), ['Rem,Ramona,Ann', 'Rem,Ramona', 'Rem', '']);
  // Ann and Ram were one person all along.
  const joined = { ...values, ...remade(values, 'bonds', v => ({ 'bonds.people': v['bonds.people'].filter(person => person.name !== 'Ann' || !v['bonds.people'].some(other => other.name === 'Ram')) })) };
  assert.deepEqual([3, 2, 1, 0].map(n => names(joined, n)), ['Rem,Ram', 'Rem,Ram', 'Rem', '']);
  const removed = { ...values, 'bonds.people': values['bonds.people'].filter(person => person.name !== 'Ram') };
  Object.assign(removed, forget(removed, 'bonds'));
  assert.doesNotMatch(JSON.stringify(removed), /Ram/);
  assert.deepEqual([3, 2, 1, 0].map(n => names(removed, n)), ['Rem,Ann', 'Rem', 'Rem', '']);
  // Only the replies that go along can be taken back in a new chat.
  const moved = movedPlaces({ ...values, 'bonds.tailIndex': 2, 'bonds.tailKeys': ['k2'] }, 1, 3)['bonds.before'];
  assert.deepEqual([moved.index, moved.earlier.index, moved.earlier.earlier], [1, 0, undefined]);
  // A note that goes on for ever, or backwards, is cut off.
  const loop = { index: 3, keys: ['k'], values: {} }; loop.earlier = loop;
  assert.equal(normalizeLastReply(loop, 'bonds', /./).earlier, undefined);
  const deep = Array.from({ length: 9 }).reduce((earlier, _, i) => ({ index: i, keys: ['k'], values: {}, ...(earlier ? { earlier } : {}) }), null);
  let count = 0; for (let note = normalizeLastReply(deep, 'bonds', /./); note; note = note.earlier) count++;
  assert.equal(count, TAKE_BACK_MAX);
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

// The two that know the last reply by its note alone, through their own pages and the host.
const told = (body, date) => ({ is_user: false, send_date: date, swipe_id: 0, mes: `S\n<!--${body}-->` });
const page = (values, chat) => ({ values, nativeMode: true, subtabs: {}, host: { family: { replies: createFamilyReader()(chat), user: 'Kei', aliases: [], times: {} }, relations: { replies: createRelationsReader()(chat, { names: ['kei'] }), user: 'Kei', aliases: [], times: {}, partners: [], young: [] } } });
const save = (state, change = () => {}) => { Object.assign(state.values, familyTakeIn(state), relationsTakeIn(state)); change(state.values); state.values = structuredClone(validateValues(state.values, { nativeMode: true })); return state.values; };
const kin = bots => bots[0].members.filter(m => m.kind !== 'user').map(m => `${m.name}${m.deceased ? ' (dead)' : ''}`).sort();
test('Family Tree: a death and a birth in a reply that is swiped away go with it, also after an edit by hand', () => {
  const first = told('<Family_Update>\nFamily: Eris | Wife of Kei | Kind: story\nFamily: Kenichi | Father of Kei\n</Family_Update>', 'r1');
  const old = told('<Family_Update>\nBorn: Lina | Daughter of Kei and Eris\nDied: Kenichi (illness)\n</Family_Update>', 'r2'), next = told('<Family_Update>\nBorn: Mia | Daughter of Kei and Eris\n</Family_Update>', 'r2b');
  const values = save(page(freshChatState().values, [first, old]), v => { v['familyTree.bots'][0].members.find(m => m.name === 'Eris').profile.age = '24'; });
  assert.ok(!Object.hasOwn(values, 'familyTree.tailIndex'));
  const of = chat => { const { bots } = familyProjection(page(values, chat)); assert.deepEqual(familyOf(values, createFamilyReader()(chat), { user: 'Kei' }).bots, bots); return bots; };
  assert.deepEqual(kin(of([first, old])), ['Eris', 'Kenichi (dead)', 'Lina']);
  assert.deepEqual(kin(of([first, next])), ['Eris', 'Kenichi', 'Mia']);
  assert.deepEqual(kin(of([first])), ['Eris', 'Kenichi']);
  assert.equal(of([first, next])[0].members.find(m => m.name === 'Eris').profile.age, '24', 'the own change stays');
  // With both replies gone Eris stays, whose age was changed by hand.
  assert.deepEqual(kin(withFamily(values, [], { user: 'Kei' })['familyTree.bots']), ['Eris']);
  // A chat that could not be read takes nothing back.
  const unread = page(values, []); unread.host.family = null;
  assert.deepEqual(kin(familyProjection(unread).bots), ['Eris', 'Kenichi (dead)', 'Lina']);
});
test('NPC Relationships: a break-up and a couple of a swiped reply go with it, also after an edit by hand', () => {
  const first = told('<Relations_Update>\nNew: Rudeus & Sylphie | Dating, warm | They met. | Kei knows: yes\n</Relations_Update>', 'r1');
  const old = told('<Relations_Update>\nChanged: Rudeus & Sylphie | Broken up, distant | A quarrel. | Kei knows: yes\nNew: Paul & Zenith | Married, warm | For years. | Kei knows: yes\n</Relations_Update>', 'r2');
  const next = told('<Relations_Update>\nChanged: Rudeus & Sylphie | Engaged, warm | A ring. | Kei knows: yes\n</Relations_Update>', 'r2b');
  const values = save(page(freshChatState().values, [first, old])), pairs = data => data.connections.map(c => `${data.actors.find(a => a.id === c.aId).name}: ${[c.baseline, ...c.events].map(e => e.state.bond).join(' ')}`);
  const of = chat => { const { data } = relationsProjection(page(values, chat)); assert.deepEqual(relationsOf(values, createRelationsReader()(chat, { names: ['kei'] }), { user: 'Kei' }).data, data); return pairs(data); };
  assert.deepEqual(of([first, old]), ['Rudeus: courting former_partners', 'Paul: married']);
  assert.deepEqual(of([first, next]), ['Rudeus: courting engaged']);
  assert.deepEqual(of([first]), ['Rudeus: courting']);
});
test('The note on a list keeps only what changed inside it, and nothing the player removed', () => {
  const family = (...members) => [{ id: 'b', portrait: 'P'.repeat(50), members }], me = { id: 'm', portrait: 'Q'.repeat(50), name: 'Me' };
  const values = { 'familyTree.bots': [], 'familyTree.absorbed': [], 'familyTree.before': null };
  const note = takeReplies(values, 'familyTree', [{ index: 1, key: 'k' }], list => ({ 'familyTree.bots': list.length ? family(me, { id: 'l', name: 'Lina' }, { id: 'd', name: 'Dad', dead: true }) : family(me, { id: 'd', name: 'Dad' }) }))['familyTree.before'];
  assert.doesNotMatch(JSON.stringify(note), /PP|QQ/);
  const back = now => sinceLast({ ...values, 'familyTree.bots': now, 'familyTree.before': note }, 'familyTree', [])['familyTree.bots'][0].members.map(m => m.name + (m.dead ? '!' : ''));
  assert.deepEqual(back(family(me, { id: 'l', name: 'Lina' }, { id: 'd', name: 'Dad', dead: true }, { id: 'x', name: 'Own' })), ['Me', 'Dad', 'Own']);
  const removed = { 'familyTree.bots': family(me, { id: 'd', name: 'Dad', dead: true }), 'familyTree.before': note };
  assert.doesNotMatch(JSON.stringify(forget(removed, 'familyTree')), /Lina/);
});

test('Notebook: a truth the swiped reply filed away or wrote goes back, the player’s own stays', () => {
  const values = freshChatState().values, say = (id, lines) => ({ is_user: false, mes: `Mira nods.\n<!--\n<Notebook_Update>\n${lines}\n</Notebook_Update>\n-->`, send_date: id, swipe_id: 0 }), read = createNotebookReader();
  const first = say('a', 'Truth+: T1 The ferryman killed the clerk.\nHidden from: Kei, Mira'), old = say('b', 'Truth-: T1 player (Kei read the ledger)\nTruth+: T2 The well is poisoned.\nHidden from: Kei');
  const user = 'Kei', view = chat => notebookOf(values, read(chat), { user }), shown = chat => view(chat).truths.map(item => `${item.truth}${item.past ? ' (filed)' : ''}`);
  assert.deepEqual(shown([first, old]), ['The ferryman killed the clerk. (filed)', 'The well is poisoned.']);
  const now = view([first, old]);
  Object.assign(values, notebookTakeIn(values, read([first, old]), now, { user }));
  values['demo.notebook'] = [...values['demo.notebook'], { ...now.truths[1], id: 'T03', truth: 'Doran is the heir.' }];
  Object.assign(values, structuredClone(validateValues(values)));
  assert.deepEqual(shown([first, old]), ['The ferryman killed the clerk. (filed)', 'The well is poisoned.', 'Doran is the heir.']);
  // Swiped to a version without any of it, or deleted: the truth is live again and the other was never written.
  assert.deepEqual(shown([first, say('c', 'Clue T1: a wet boot print')]), ['The ferryman killed the clerk.', 'Doran is the heir.']);
  assert.deepEqual(view([first, say('c', 'Clue T1: a wet boot print')]).truths[0].clues.map(clue => clue.text), ['a wet boot print']);
  assert.deepEqual(shown([first]), ['The ferryman killed the clerk.', 'Doran is the heir.']);
  assert.deepEqual(shown([first, old]), ['The ferryman killed the clerk. (filed)', 'The well is poisoned.', 'Doran is the heir.']);
  // Paused, nothing is taken back.
  assert.equal(notebookOf({ ...values, 'notebook.tracking': false }, read([first]), { user }).truths[0].past, true);
});

test('Fame & Infamy: a nickname the player wrote stays as they meant it when the reply before it is taken back', () => {
  const group = nickname => [{ id: 'g', name: 'Arlam villagers', kind: 'place', description: '', ...(nickname ? { nickname } : {}) }], hero = { text: 'the Hero', good: true, weight: 25, at: 2 }, butcher = { text: 'the Butcher', good: false, weight: 40, at: 4 };
  const back = (had, was, now) => takeBack(had, was, now)[0].nickname;
  // They call it bad, and the reply that made them bad goes: the word was meant badly all the same.
  assert.deepEqual(back(group(butcher), group(hero), group({ text: 'the Mill Burner', good: false, weight: 40 })), { text: 'the Mill Burner', good: false, weight: 40 });
  assert.deepEqual(back(group(butcher), group(hero), group(butcher)), hero);
  assert.equal(back(group(hero), group(null), group(hero)), undefined);
  // The same through a note as it is written when the player saves.
  const values = { ...freshChatState().values, 'reputation.audiences': group(hero) }, replies = [at(1, K('f', 'a')), at(3, K('f', 'b'))];
  const patch = takeReplies(values, 'reputation', replies, list => ({ 'reputation.audiences': group(list.length > 1 ? butcher : hero), 'reputation.records': [] }));
  assert.deepEqual(patch['reputation.before'].values, { 'reputation.audiences': { had: [{ id: 'g', nickname: butcher }], was: [{ id: 'g', nickname: hero }] } });
  const saved = { ...values, ...patch, 'reputation.audiences': group(butcher) };
  assert.deepEqual(sinceLast(saved, 'reputation', replies.slice(0, 1))['reputation.audiences'][0].nickname, hero);
});
