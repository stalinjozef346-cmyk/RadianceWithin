// Bonds after the review: the pace holds however a reply is written, the
// history the pace reads survives long chats, starting numbers need a history,
// a reason must say something, and the player is never one of their own bonds.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BONDS_LIMITS, BONDS_WINDOW, KNOWN_CEILING, valueOf, MAJOR_COOLDOWN, PACES, bondFields, bondsPrompt, bondsReplyEntries, pacedChange, paceOf,
  parseBondsReply, projectBonds,
} from '../extension/ui/bonds-model.js';
import { parseWorldReply } from '../extension/ui/world-model.js';
import { storyDefaults } from '../extension/ui/story-panels.js';
import { handleBondsAction } from '../extension/ui/bonds-panels.js';
import { renderStory } from '../extension/ui/story-panels.js';
import { validateValues } from '../extension/ui/workspace-state.js';
import { withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';

const FIELDS = storyDefaults['blockFields.bonds'];
const reply = (index, mes) => bondsReplyEntries({ send_date: `d${index}`, mes }, parseBondsReply(mes), index);
const wrap = lines => `Story.\n\n<!--\n<Bonds_Update>\n${lines}\n</Bonds_Update>\n-->`;
const run = (list, options = {}) => projectBonds({ people: [] }, list, { fields: FIELDS, playerNames: ['Kai Tanaka'], ...options });
const value = (view, name, field) => view.people.find(person => person.name === name)?.values[field];

test('A reply moves a field by one step however many lines or blocks repeat the change', () => {
  const lines = ['Mira.Affection: +1 (she laughed at your joke)', 'Mira.Affection: +1 (you remembered her name)', 'Mira: Affection +2 (you stayed late)'].join('\n');
  const twice = `${wrap(lines)}\n\n<!--\n<Bonds_Update>\nMira.Affection: +2 (you walked her home)\n</Bonds_Update>\n-->`;
  const view = run(reply(1, twice));
  assert.equal(value(view, 'Mira', 'Affection'), 22, 'one slow step of +2, not +8');
  const mira = view.people.find(person => person.name === 'Mira');
  const changes = mira.log.filter(entry => entry.kind === 'change' && entry.field === 'Affection');
  assert.equal(changes.length, 1, 'one line per field and direction for the reply');
  assert.equal(changes[0].reason, 'she laughed at your joke; you remembered her name');
  // What went past the step is kept for the status line, not the history.
  assert.deepEqual(view.held.map(item => [item.reason, item.limit]), [['you stayed late', 'cap'], ['you walked her home', 'cap']]);
  // A drop and a rise in one reply are separate directions, each within its own step.
  const mixed = run(reply(1, wrap('Mira.Trust: +9 (you kept the secret)\nMira.Trust: -9 (you lied about the map)')));
  assert.equal(value(mixed, 'Mira', 'Trust'), 27, '+2 then −5 from 30');
  // Two turning points in one reply count once.
  const majors = run(reply(1, wrap('Mira.Affection: +9 major (you saved her life)\nMira.Affection: +9 major (you saved her again)')));
  assert.equal(value(majors, 'Mira', 'Affection'), 24, 'one turning point: +4');
});

test('The pace sees the same history with one field or many, and the log stays bounded in long chats', () => {
  const one = [], four = [];
  for (let n = 0; n < 80; n++) {
    one.push(...reply(n * 2 + 1, wrap('Mira.Affection: +5 (another kind evening)')));
    four.push(...reply(n * 2 + 1, wrap('Mira.Affection: +5 (another kind evening)\nMira.Trust: +5 (another kind evening)\nMira.Desire: +5 (another kind evening)\nMira.Tension: -5 (another kind evening)')));
  }
  const a = run(one), b = run(four);
  assert.equal(value(a, 'Mira', 'Affection'), value(b, 'Mira', 'Affection'));
  const log = b.people[0].log;
  assert.ok(log.length <= BONDS_LIMITS.log);
  const newest = Math.max(...log.map(entry => entry.at));
  // Everything the budget and turning-point cooldown read is still there, more than the old 40 entries.
  const recent = (view, field) => view.people[0].log.filter(entry => entry.field === field && entry.at > newest - MAJOR_COOLDOWN).map(entry => [entry.at, entry.applied]);
  assert.deepEqual(recent(b, 'Affection'), recent(a, 'Affection'));
  assert.ok(log.filter(entry => entry.at > newest - MAJOR_COOLDOWN).length > 40);
  // A stored history longer than the old 40 entries loads.
  assert.doesNotThrow(() => validateValues({ 'bonds.people': [{ name: 'Mira', values: { Affection: 40 }, log: log.slice(0, 120) }] }, { strict: true }));
});

test('Starting numbers need a real history, start below the top, and never rename someone tracked', () => {
  let view = run(reply(1, wrap('Mira.Known: Affection 70, Trust 60')));
  assert.equal(view.people.length, 0, 'no reason: no head start');
  assert.equal(view.unexplained, 1);
  view = run(reply(1, wrap('Mira.Known: Affection 100, Trust 95 (childhood friends who grew up next door)')));
  assert.equal(value(view, 'Mira', 'Affection'), 100 * KNOWN_CEILING);
  assert.equal(value(view, 'Mira', 'Trust'), 100 * KNOWN_CEILING);
  view = run([...reply(1, wrap('Mira.Affection: +2 (she laughed at your joke)')), ...reply(3, wrap('Mira Vale.Known: Affection 70 (sisters in arms for years)'))]);
  assert.deepEqual(view.people.map(person => person.name), ['Mira']);
  assert.ok(view.events.some(event => event.kind === 'known-late'));
  // A number field takes only a sane amount.
  const fields = [...FIELDS, { label: 'Favours owed', type: 'number', start: 0 }];
  view = run(reply(1, wrap('Old Bram.Known: Favours owed 50000000 (he owes your family for the farm)')), { fields });
  assert.equal(value(view, 'Old Bram', 'Favours owed'), 1e6);
});

test('A reason must say something', () => {
  for (const reason of ['none', 'n/a', 'No reason', '...', '?', 'x', '-', 'TBD', '[reason]']) {
    const view = run(reply(1, wrap(`Mira.Affection: +2 (${reason})`)));
    assert.equal(view.people.length, 0, reason);
    assert.equal(view.unexplained, 1, reason);
  }
  assert.equal(value(run(reply(1, wrap('Mira.Affection: +2 (ok, she smiled)'))), 'Mira', 'Affection'), 22);
});

test('The player is never one of their own bonds, however a reply names them; a relative with a title is a person', () => {
  const view = run(reply(1, wrap([
    'Tanaka Kai.Affection: +2 (reflected in the mirror)',
    'Kai (you).Trust: +2 (trusting yourself)',
    'Mr. Kai Tanaka.Affection: +2 (formal address)',
    'Kai.Affection: +2 (self regard)',
    'The stranger (you).Affection: +2 (the reply named you)',
    'Mrs. Tanaka.Affection: +2 (her son came home)',
  ].join('\n'))));
  assert.deepEqual(view.people.map(person => person.name), ['Mrs. Tanaka']);
  assert.equal(view.dropped, 5);
});

test('Odd pace names fall back safely, and a tiny meter still moves a little at a time', () => {
  for (const pace of ['constructor', '__proto__', 'toString', 'fast']) {
    assert.equal(paceOf({ label: 'Affection', pace }), 'slow');
    assert.equal(paceOf({ label: 'Courage', pace }), 'steady');
  }
  const odd = bondFields([{ label: 'Affection', type: 'meter', max: 100, start: 20, pace: 'constructor' }]);
  assert.equal(odd[0].pace, 'slow');
  assert.doesNotThrow(() => pacedChange({ field: { label: 'Affection', type: 'meter', max: 100, pace: 'constructor' }, current: 20, requested: 3, at: 1 }));
  assert.match(bondsPrompt({ fields: odd, people: [] }, { user: 'Kai' }), /Affection \(slow\)/);
  assert.ok(Object.hasOwn(PACES, 'slow') && !Object.hasOwn(PACES, 'constructor'));
  const small = { label: 'Favour', type: 'meter', max: 3, start: 0, pace: 'slow' };
  const step = pacedChange({ field: small, current: 0, requested: 1, at: 1 });
  assert.equal(step.applied, 0.1);
  assert.equal(step.limit, 'cap');
});

test('A model that nests one hidden block in another still has both read and neither shown', () => {
  const text = 'Story.\n\n<!--\n<World_Update>\nLoc: The archive\n<Bonds_Update>\nMira.Affection: +2 (you found the letters)\n</Bonds_Update>\n</World_Update>\n-->';
  assert.equal(parseBondsReply(text).ops.length, 1);
  assert.ok(parseWorldReply(text)?.ops?.length >= 1);
  assert.equal(withoutHiddenBlocks(text).trim(), 'Story.');
  // The same kind inside itself is not read.
  assert.equal(parseBondsReply('Story.\n<!--\n<Bonds_Update>\n<Bonds_Update>\nMira.Affection: +2 (a smile)\n</Bonds_Update>\n</Bonds_Update>\n-->'), null);
});

test('Long chats keep every reply already taken in, so none is counted twice', () => {
  const keys = Array.from({ length: 5000 }, (_, n) => `b${n.toString(16).padStart(16, '0')}`);
  const clean = validateValues({ 'bonds.absorbed': [...keys, keys[0]] }, { strict: false });
  assert.equal(clean['bonds.absorbed'].length, 5000);
  assert.doesNotThrow(() => validateValues({ 'bonds.absorbed': keys, 'world.absorbed': keys.map(key => `w${key.slice(1)}`) }, { strict: true }));
});

test('The person editor shows one decimal, and saving changes only what was edited', () => {
  const state = { nativeMode: false, host: null, subtabs: {}, values: { ...structuredClone(storyDefaults), 'world.currencies': [], 'bonds.people': [{ name: 'Mira', values: { Affection: 38.4, Trust: 30 }, log: [{ at: 3, kind: 'change', field: 'Affection', requested: 2, applied: 2, reason: 'she laughed' }] }] } };
  const modals = [], toasts = [];
  const api = { state, toast: text => toasts.push(text), modal: options => modals.push(options), closeModal() {}, changed() {}, render() {} };
  handleBondsAction('bonds:person-edit', { dataset: { name: 'Mira' } }, api);
  assert.match(modals.at(-1).body, /data-bond-field="Affection" data-was="38.4"[^>]*step="0.1"[^>]*value="38.4"/);
  const inputs = { Affection: '38.4', Trust: '35', Desire: '0', Tension: '10' };
  const root = {
    querySelector(selector) {
      if (selector.includes('name="bond-name"')) return { value: 'Mira' };
      if (selector.includes('data-person')) return { dataset: { person: 'Mira' } };
      return null;
    },
    querySelectorAll: () => Object.entries(inputs).map(([label, value]) => ({ value, validity: { badInput: false }, dataset: { bondField: label, was: label === 'Trust' ? '30' : value } })),
  };
  handleBondsAction('bonds:person-save', { closest: () => root, dataset: {} }, api);
  const mira = state.values['bonds.people'].find(person => person.name === 'Mira');
  assert.equal(mira.values.Affection, 38.4);
  assert.equal(mira.values.Trust, 35);
  assert.deepEqual(mira.log.filter(entry => entry.kind === 'edit').map(entry => [entry.field, entry.from, entry.to]), [['Trust', 30, 35]]);
});

// ---------------------------------------------------------- second review --
test('A turning point is remembered for its whole cooldown even when every field moves every reply', () => {
  const fields = [{ label: 'Affection', type: 'meter', max: 100, start: 20, pace: 'slow' }, ...Array.from({ length: 23 }, (_, n) => ({ label: `Field ${n + 1}`, type: 'meter', max: 100, start: 10 }))];
  const others = fields.slice(1).map(field => `Mira.${field.label}: +5 (another long evening together)`).join('\n');
  const list = [];
  for (let n = 0; n < 19; n++) {
    const major = n === 0 || n === 18 ? '\nMira.Affection: +20 major (you pulled her from the river)' : '';
    list.push(...reply(n * 2 + 1, wrap(others + major)));
  }
  const view = run(list, { fields });
  const mira = view.people[0];
  assert.ok(mira.log.length <= BONDS_LIMITS.log);
  const affection = mira.log.filter(entry => entry.field === 'Affection');
  assert.deepEqual(affection.map(entry => [entry.at, entry.applied, !!entry.major]), [[2, 4, true], [38, 2, false]]);
  assert.equal(affection[1].limit, 'cooldown');
  assert.equal(mira.values.Affection, 26);
  // The budget reads the same history as when Field 1 is tracked alone.
  const alone = run(list, { fields: [fields[1]] }).people[0];
  const newest = Math.max(...mira.log.map(entry => entry.at));
  const recent = person => person.log.filter(entry => entry.at > newest - BONDS_WINDOW && entry.field === 'Field 1').map(entry => [entry.at, entry.applied]);
  assert.deepEqual(recent(mira), recent(alone));
  assert.equal(mira.values['Field 1'], alone.values['Field 1']);
});

test('A tiny meter keeps moving a tenth at a time near the top, and the page says its real pace', () => {
  const fields = [{ label: 'Favour', type: 'meter', max: 3, start: 0, pace: 'slow' }];
  const list = [];
  for (let n = 0; n < 150; n++) list.push(...reply(n * 2 + 1, wrap('Mira.Favour: +1 (you did her another kindness)')));
  const view = run(list, { fields });
  assert.equal(view.people[0].values.Favour, 3);
  assert.ok(!view.people[0].log.some(entry => entry.applied === 0));
  const state = { nativeMode: false, host: null, subtabs: {}, values: { ...structuredClone(storyDefaults), 'world.currencies': [], 'blockFields.bonds': fields } };
  assert.match(renderStory('bonds', state), /at most \+0\.1 a reply and \+0\.3 over about ten replies; drops up to −0\.2 a reply/);
});

test('An edited page cannot store a pace that is not one of the three', () => {
  const state = { nativeMode: false, host: null, subtabs: {}, values: { ...structuredClone(storyDefaults), 'world.currencies': [] } };
  const api = { state, toast() {}, modal() {}, closeModal() {}, changed() {}, render() {} };
  for (const pace of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.doesNotThrow(() => handleBondsAction('bonds:pace', { dataset: { field: 'Affection', pace } }, api));
    assert.equal(state.values['blockFields.bonds'][0].pace, 'slow');
  }
  assert.doesNotThrow(() => validateValues(state.values, { strict: true }));
});

test('After the author lowers a maximum, a meter reads as full and a rise is never recorded as a drop', () => {
  const fields = [{ label: 'Affection', type: 'meter', max: 10, start: 2, pace: 'slow' }];
  const stored = { people: [{ name: 'Mira', values: { Affection: 60 }, log: [] }] };
  assert.equal(valueOf(stored.people[0], fields[0]), 10);
  let view = projectBonds(stored, reply(1, wrap('Mira.Affection: +1 (she smiled at you)')), { fields });
  assert.ok(!view.people[0].log.some(entry => entry.applied < 0));
  assert.equal(view.held.length, 1);
  view = projectBonds(stored, [...reply(1, wrap('Mira.Affection: +1 (she smiled at you)')), ...reply(3, wrap('Mira.Affection: -3 (you mocked her family)'))], { fields });
  assert.equal(view.people[0].values.Affection, 9.5);
});

test('A bracket that only says major, or a reason that says nothing, does not count', () => {
  for (const line of ['Mira.Affection: +2 (major)', 'Mira.Affection: +2 (Major!)', 'Mira.Affection: +2 (no reason given)', 'Mira.Affection: +2 (n.a.)', 'Mira.Affection: +2 (xx)', 'Mira.Affection: +2 (ok)', 'Mira.Affection: +2 (aaaa)']) {
    const view = run(reply(1, wrap(line)));
    assert.equal(view.people.length, 0, line);
    assert.equal(view.unexplained, 1, line);
  }
  assert.equal(value(run(reply(1, wrap('Mira.Affection: +2 (a hug)'))), 'Mira', 'Affection'), 22);
  assert.equal(value(run(reply(1, wrap('Mira.Affection: +9 (major: you saved her life)'))), 'Mira', 'Affection'), 24);
});

test('Honorific and possessive forms of the player’s name are the player too', () => {
  const view = run(reply(1, wrap(['Kai-kun.Affection: +2 (he blushed at the nickname)', 'Kai’s.Trust: +2 (kept the promise)', "Kai's.Trust: +2 (kept the promise)", 'Tanaka-san.Trust: +2 (polite greeting)', 'Hana-chan.Affection: +2 (shared her lunch)'].join('\n'))));
  assert.deepEqual(view.people.map(person => person.name), ['Hana-chan']);
  assert.equal(view.dropped, 4);
});
