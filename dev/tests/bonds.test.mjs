// Bonds: how each other character feels about the player. The story reports
// a change and its reason in a hidden <Bonds_Update> block; the extension
// decides how much of it counts, so feelings grow at a believable pace: a
// per-reply step for each field's pace, a budget over about ten replies,
// smaller rises near the top, larger drops than rises, rare turning points,
// and no change without a reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BONDS_WINDOW, PACES, bondFields, bondsPrompt, bondsReplyEntries, pacedChange, parseBondsReply, projectBonds, storedBonds,
} from '../extension/ui/bonds-model.js';
import { attachBonds, bondsTracked, createBondsReader } from '../extension/native-bonds.js';
import { storyDefaults, renderStory, handleStoryAction } from '../extension/ui/story-panels.js';
import { handleBondsAction, bondsView as bondsNow } from '../extension/ui/bonds-panels.js';
import { validateValues, freshChatState, TAB_IDS } from '../extension/ui/workspace-state.js';
import { withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';

const FIELDS = storyDefaults['blockFields.bonds'];
const block = lines => `Mira smiles at you across the table.\n\n<!--\n<Bonds_Update>\n${lines}\n</Bonds_Update>\n-->`;
// One story reply every other message, as in a chat with the player's turns between.
function replies(lines, count, from = 0) {
  const list = [];
  for (let n = 0; n < count; n++) {
    const message = { send_date: `d${from + n}`, mes: block(lines) };
    list.push(...bondsReplyEntries(message, parseBondsReply(message.mes), (from + n) * 2 + 1));
  }
  return list;
}
const project = (list, stored = { people: [] }, options = {}) => projectBonds(stored, list, { fields: FIELDS, ...options });

test('Bonds updates are read with their reasons, in either line form, and template lines change nothing', () => {
  const parsed = parseBondsReply(block([
    'Mira.Affection: +3 (she laughed at your joke)',
    'Mira: Trust -2 (you lied about the map) | Tension +5 (the argument)',
    'Mira.Affection: 45/100 (+5 you shared a meal)',
    'Mira.Desire: +4 major (you pulled her from the river)',
    'Mira.Trust: +2',
    'Mira.Tension: =',
    'Name.Field: +1 (what in this reply moved them)',
    'Old Tomas.Known: Affection 60, Trust 55 (he raised you after the fire)',
    'Mira.Status: friends (after the duel)',
  ].join('\n')));
  assert.deepEqual(parsed.ops.map(op => [op.op, op.name, op.field ?? '', op.delta ?? op.target ?? op.text ?? '', op.reason, !!op.major]), [
    ['change', 'Mira', 'Affection', 3, 'she laughed at your joke', false],
    ['change', 'Mira', 'Trust', -2, 'you lied about the map', false],
    ['change', 'Mira', 'Tension', 5, 'the argument', false],
    // A change in the brackets wins over a written total.
    ['change', 'Mira', 'Affection', 5, 'you shared a meal', false],
    ['change', 'Mira', 'Desire', 4, 'you pulled her from the river', true],
    ['change', 'Mira', 'Trust', 2, '', false],
    ['known', 'Old Tomas', '', '', 'he raised you after the fire', false],
    ['change', 'Mira', 'Status', 'friends', 'after the duel', false],
  ]);
  // The reader never sees the block, and other trackers leave it alone.
  assert.equal(withoutHiddenBlocks(block('Mira.Trust: +1 (you kept your word)')).trim(), 'Mira smiles at you across the table.');
  assert.equal(parseBondsReply('No update here.'), null);
});

test('A change counts only at its field’s pace: a step per reply, a budget over ten replies, less near the top', () => {
  const field = bondFields(FIELDS).find(item => item.label === 'Affection');
  assert.deepEqual([field.pace, PACES.slow.rise, PACES.slow.riseBudget], ['slow', 2, 6]);
  // The original suite allowed up to 10 in one reply; a slow field moves 2.
  assert.deepEqual(pacedChange({ field, current: 20, requested: 10, log: [], at: 3 }), { applied: 2, limit: 'cap', major: false });
  // The budget over the last ten replies is shared by every reply in it.
  const log = [{ at: 3, kind: 'change', field: 'Affection', applied: 2 }, { at: 5, kind: 'change', field: 'Affection', applied: 2 }, { at: 7, kind: 'change', field: 'Affection', applied: 2 }];
  assert.deepEqual(pacedChange({ field, current: 26, requested: 2, log, at: 9 }), { applied: 0, limit: 'budget', major: false });
  assert.equal(pacedChange({ field, current: 26, requested: 2, log, at: 3 + BONDS_WINDOW }).applied, 2);
  // Rises count for less once a meter is high.
  assert.deepEqual(pacedChange({ field, current: 90, requested: 2, log: [], at: 3 }), { applied: 0.6, limit: 'top', major: false });
  // Drops are larger than rises, and a turning point goes further once in a while.
  assert.equal(pacedChange({ field, current: 50, requested: -30, log: [], at: 3 }).applied, -5);
  const betrayal = pacedChange({ field, current: 50, requested: -30, major: true, log: [], at: 3 });
  assert.deepEqual([betrayal.applied, betrayal.major], [-15, true]);
  const earlier = [{ at: 3, kind: 'change', field: 'Affection', applied: -15, major: true }];
  // Soon after, the drop budget is already spent; later, another turning point counts as an ordinary step.
  assert.deepEqual(pacedChange({ field, current: 35, requested: -30, major: true, log: earlier, at: 9 }), { applied: 0, limit: 'budget', major: false });
  const again = pacedChange({ field, current: 35, requested: -30, major: true, log: earlier, at: 3 + BONDS_WINDOW + 5 });
  assert.deepEqual([again.applied, again.limit], [-5, 'cooldown']);
  // A meter with another maximum scales its pace; a meter never leaves its range.
  const big = bondFields([{ label: 'Favour', type: 'meter', max: 200, start: 0, pace: 'steady' }])[0];
  assert.equal(pacedChange({ field: big, current: 10, requested: 50, log: [], at: 1 }).applied, 6);
  assert.deepEqual(pacedChange({ field, current: 2, requested: -5, log: [], at: 1 }), { applied: -2, limit: 'range', major: false });
});

test('Thirty warm replies in a row no longer turn a stranger into a devoted friend', () => {
  // Every reply asks for +5 Affection and +3 Trust; the original 10-a-reply rule reached 100 within ten replies.
  const warm = replies('Mira.Affection: +5 (a warm conversation)\nMira.Trust: +3 (she relied on you)', 30);
  const view = project(warm);
  const mira = view.people[0];
  assert.ok(mira.values.Affection <= 40 && mira.values.Affection > 20, `Affection ${mira.values.Affection}`);
  assert.ok(mira.values.Trust <= 50, `Trust ${mira.values.Trust}`);
  assert.ok(view.limited > 30);
  // Changes that counted nothing stay out of the history, which keeps its reasons.
  assert.ok(mira.log.every(entry => entry.applied !== 0 && entry.reason));
  assert.equal(view.held.at(-1).limit, 'budget');
  // A slow climb still gets there over a long story, more slowly near the top.
  const long = project(replies('Mira.Affection: +5 (a warm conversation)', 120)).people[0].values.Affection;
  assert.ok(long > 70 && long < 95, `Affection ${long}`);
});

test('Reasons, people, starting numbers, swipes and edits are handled the way the story means them', () => {
  // No reason, no change; the player is never given bonds.
  let view = project(replies('Mira.Affection: +2\nKai.Affection: +2 (you like yourself)\nYou.Trust: +1 (self)', 1), { people: [] }, { playerNames: ['Kai Tanaka'] });
  assert.deepEqual([view.people.length, view.unexplained, view.dropped], [0, 1, 2]);
  // Starting numbers for someone the story already knows, once, before any change.
  view = project([...replies('Old Tomas.Known: Affection 60, Trust 55 (he raised you after the fire)', 1), ...replies('Old Tomas.Known: Affection 95, Trust 95 (he loves you)', 1, 1)]);
  assert.deepEqual(view.people[0].values, { Affection: 60, Trust: 55 });
  assert.deepEqual(view.events.map(event => event.kind), ['known-late']);
  // A first name finds the person; a text field is set as written.
  view = project(replies('Tomas.Status: like family (after the fire)', 1), { people: [{ name: 'Old Tomas', values: { Affection: 60 } }] }, { fields: [...FIELDS, { label: 'Status', type: 'text', start: '' }] });
  assert.equal(view.people[0].values.Status, 'like family');
  // Taken in by the author: not counted again; a new version of the last one taken in is not counted either.
  const first = replies('Mira.Affection: +2 (she liked the gift)', 1);
  view = project(first, { people: [{ name: 'Mira', values: { Affection: 22 }, log: [{ at: 2, kind: 'change', field: 'Affection', applied: 2, reason: 'she liked the gift' }] }] }, { absorbed: first.map(entry => entry.key) });
  assert.equal(view.people[0].values.Affection, 22);
  const swipe = { send_date: 'd0', swipe_id: 1, mes: block('Mira.Affection: +2 (she loved the gift)') };
  view = project(bondsReplyEntries(swipe, parseBondsReply(swipe.mes), 1), { people: [{ name: 'Mira', values: { Affection: 22 } }] }, { tail: { index: 1, keys: first.map(entry => entry.key) } });
  assert.deepEqual([view.people[0].values.Affection, view.events[0].kind], [22, 'replaced']);
});

test('The AI receives everyone’s bonds with recent reasons, people in the scene first, and the pacing rules', () => {
  const view = project(replies('Mira.Affection: +2 (you defended her brother)\nThe ferryman.Trust: -3 (you skipped the fare)', 1), storedBonds({ 'bonds.people': [] }));
  const prompt = bondsPrompt(view, { user: 'Kai', present: ['The ferryman'] });
  assert.match(prompt, /<Current_Bonds>\nThe ferryman: Affection 20\/100, Trust 27\/100, Desire 0\/100, Tension 10\/100\n- Recent: reply 2 Trust −3 \(you skipped the fare\)\nMira: Affection 22\/100/);
  assert.match(prompt, /Fields and pace: Affection \(slow\), Trust \(slow\), Desire \(steady\), Tension \(quick\)\. Someone new starts at Affection 20, Trust 30, Desire 0, Tension 10\./);
  // Someone in the scene with no bond yet is listed at the starting values, once.
  const meeting = bondsPrompt(view, { user: 'Kai', present: ['The ferryman', 'Rem'] });
  assert.match(meeting, /\nRem: Affection 20\/100, Trust 30\/100, Desire 0\/100, Tension 10\/100 \(in the scene, no first impression recorded yet\)\n<\/Current_Bonds>/);
  assert.equal(meeting.match(/^The ferryman:/gm).length, 1);
  assert.match(prompt, /Every reply, check each character who dealt with Kai/);
  assert.match(prompt, /First impression: when someone marked as having none first deals with Kai/);
  assert.match(prompt, /Small talk, a compliment, one favour or a shared meal is worth \+1, at most \+2\./);
  assert.match(prompt, /The extension limits every change as well/);
  assert.match(prompt, /<!--\n<Bonds_Update>\nName\.Field: \+1/);
  assert.equal(bondsPrompt({ ...view, fields: [] }, {}), '');
});

function host(values) {
  const map = new Map(), slot = [], events = new Map();
  const on = (name, fn) => events.set(name, [...(events.get(name) || []), fn]);
  const types = ['GENERATION_STARTED', 'CHAT_COMPLETION_SETTINGS_READY', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED'];
  const ctx = { chat: [], scope: 'A', name1: 'Kai', eventTypes: Object.fromEntries(types.map(name => [name, name])), setExtensionPrompt(...args) { slot.push(args); },
    eventSource: { on, off(name, fn) { events.set(name, events.get(name).filter(item => item !== fn)); } } };
  const config = { getContext: () => ctx, currentScope: () => ctx.scope, storage: { getItem: name => map.get(name) ?? null }, isReleaseSelected: async () => true };
  map.set('A', JSON.stringify({ values }));
  const emit = async (event, ...args) => { for (const fn of events.get(event) ?? []) await fn(...args); };
  return { ctx, map, slot, events, config, emit };
}

test('Each story reply receives Bonds while the block is in the stack with fields, and a swipe does not see its own update', async () => {
  const values = { ...freshChatState().values };
  assert.equal(bondsTracked(values), true);
  assert.equal(bondsTracked({ ...values, 'blockFields.bonds': [] }), false);
  assert.equal(bondsTracked({ ...values, 'bonds.tracking': false }), false);
  assert.equal(bondsTracked({ ...values, 'blockStack.order': ['world'] }), false);
  const f = host(values);
  const bonds = attachBonds(f.config);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  const [key, text, position, depth, scan] = f.slot.at(-1);
  assert.deepEqual([key, position, depth, scan], ['radiance-within:bonds', 1, 0, false]);
  assert.match(text, /how each other character feels about Kai/);
  assert.match(text, /<Current_Bonds>\nNo one yet\.\n<\/Current_Bonds>/);
  await f.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'normal' });
  assert.equal(f.slot.at(-1)[1], '');
  f.ctx.chat.push({ is_user: true, mes: 'I hand her the lantern.' }, { is_user: false, send_date: 'r1', swipe_id: 0, mes: block('Mira.Trust: +2 (you returned her lantern)') });
  assert.deepEqual(bonds.read().replies.map(reply => reply.index), [1]);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.match(f.slot.at(-1)[1], /^Mira: Affection 20\/100, Trust 32\/100/m);
  await f.emit('GENERATION_STARTED', 'swipe', {}, false);
  assert.match(f.slot.at(-1)[1], /No one yet\./);
  bonds.dispose();
  assert.ok([...f.events.values()].every(list => !list.length));
  const read = createBondsReader();
  assert.deepEqual(read([{ is_user: true, mes: block('Mira.Trust: +2 (x)') }]), []);
});

const ui = (values = {}, replies = null) => {
  const state = { nativeMode: !!replies, host: replies ? { bonds: { replies, user: 'Kai' }, worldState: { replies: [], user: 'Kai' } } : null, subtabs: {}, values: { ...structuredClone(storyDefaults), 'world.currencies': [], ...values } };
  const toasts = [], modals = [];
  const api = { state, toast: text => toasts.push(text), modal: options => modals.push(options), closeModal() {}, changed() {}, render() {} };
  return { state, api, toasts, modals };
};
function dialog(fields, marker = {}) {
  const root = {
    querySelector(selector) {
      const name = /\[name="([^"]+)"\]/.exec(selector)?.[1];
      if (name) return Object.hasOwn(fields, name) ? { value: String(fields[name]) } : null;
      const data = /\[data-([a-z]+)\]/.exec(selector)?.[1];
      return data && Object.hasOwn(marker, data) ? { dataset: { [data]: marker[data] } } : null;
    },
    querySelectorAll(selector) {
      if (selector !== '[data-bond-field]') return [];
      return Object.entries(fields).filter(([name]) => name.startsWith('field:')).map(([name, value]) => ({ value: String(value), validity: { badInput: false }, dataset: { bondField: name.slice(6) } }));
    },
  };
  return { closest: () => root, dataset: {} };
}

test('The Bonds page shows each person, their recent reasons and what was held back, and edits take the story in once', () => {
  const story = replies('The archive keeper.Affection: +6 (you found her mentor’s letters)', 1, 10);
  const { state, api, toasts, modals } = ui({}, story);
  let html = renderStory('bonds', state);
  assert.match(html, /How the people in your story feel about you/);
  assert.match(html, /Affection \+2 of \+6 asked/);
  assert.match(html, /Held back: more than one reply can move it\./);
  assert.match(html, /you found her mentor’s letters/);
  assert.match(html, /Built over many scenes: at most \+2 a reply and \+6 over about ten replies; drops up to −5 a reply\./);
  // Pace is chosen per field.
  handleBondsAction('bonds:pace', { dataset: { field: 'Affection', pace: 'quick' } }, api);
  assert.equal(state.values['blockFields.bonds'][0].pace, 'quick');
  // Editing a person takes the story in, keeps the reasons, and records the author's own change.
  handleBondsAction('bonds:person-save', dialog({ 'bond-name': 'The archive keeper', 'field:Affection': 40, 'field:Trust': 34, 'field:Desire': 0, 'field:Tension': 16 }, { person: 'The archive keeper' }), api);
  const keeper = state.values['bonds.people'].find(person => person.name === 'The archive keeper');
  assert.equal(keeper.values.Affection, 40);
  assert.ok(keeper.log.some(entry => entry.reason === 'you found her mentor’s letters'));
  assert.ok(keeper.log.some(entry => entry.kind === 'edit' && entry.to === 40));
  assert.deepEqual([state.values['bonds.absorbed'], state.values['bonds.tailIndex']], [story.map(entry => entry.key), 21]);
  // Bad numbers and near-duplicate names are refused; removing asks first.
  handleBondsAction('bonds:person-save', dialog({ 'bond-name': 'Mira', 'field:Affection': 140 }, { person: '' }), api);
  assert.match(toasts.at(-1), /Enter Affection from 0 to 100/);
  handleBondsAction('bonds:person-save', dialog({ 'bond-name': 'Archive keeper', 'field:Affection': 10 }, { person: '' }), api);
  assert.match(toasts.at(-1), /The archive keeper already has bonds/);
  handleBondsAction('bonds:person-remove', { dataset: { name: 'The ferryman' } }, api);
  assert.match(modals.at(-1).title, /Remove The ferryman\?/);
  handleBondsAction('bonds:person-remove-confirm', { dataset: { name: 'The ferryman' } }, api);
  assert.ok(!state.values['bonds.people'].some(person => person.name === 'The ferryman'));
  handleBondsAction('bonds:prompt', { dataset: {} }, api);
  assert.match(modals.at(-1).body, /&lt;Current_Bonds&gt;/);
  html = renderStory('bonds', { ...state, values: { ...state.values, 'blockFields.bonds': [] } });
  assert.match(html, /Bonds has no fields yet/);
});

test('The Bonds field editor keeps each field’s pace', () => {
  const { state, api } = ui({});
  // The pace column survives a save of the field editor.
  const rows = [['Affection', 'meter', '100', '20', 'slow'], ['Tension', 'meter', '100', '10', 'quick'], ['Status', 'text', '', 'strangers', 'quick']].map(([label, type, max, start, pace]) => ({
    querySelector: selector => ({ value: { 'stat-label': label, 'stat-type': type, 'stat-max': max, 'stat-start': start, 'stat-pace': pace }[/name="([^"]+)"/.exec(selector)[1]] }),
  }));
  const d = { querySelector: selector => selector === '[data-stat-block]' ? { dataset: { statBlock: 'bonds' } } : null, querySelectorAll: () => rows };
  handleStoryAction('story:stat-save', { closest: () => d, dataset: {} }, api);
  assert.deepEqual(state.values['blockFields.bonds'], [
    { label: 'Affection', type: 'meter', max: 100, start: 20, pace: 'slow' },
    { label: 'Tension', type: 'meter', max: 100, start: 10, pace: 'quick' },
    { label: 'Status', type: 'text', start: 'strangers' },
  ]);
});

test('Bonds arrive in older workspaces without taking a custom block’s tag, and a new chat starts with fields but no one', () => {
  const clean = validateValues({ 'blockStack.custom': [{ id: 'mine', label: 'Mine', tag: 'Bonds_Update', kind: 'text', content: 'x', visibility: 'open' }], 'blockStack.order': ['cyoa', 'mine', 'bonds'] }, { strict: false });
  assert.equal(clean['blockStack.custom'][0].tag, 'Bonds_Update_Custom');
  assert.deepEqual(clean['bonds.people'], storyDefaults['bonds.people'].map(person => ({ ...person, log: person.log })));
  assert.throws(() => validateValues({ 'blockFields.bonds': [{ label: 'Affection', type: 'meter', max: 100, start: 20, pace: 'sometimes' }] }, { strict: true }), /pace/);
  const chat = freshChatState().values;
  assert.deepEqual([chat['bonds.people'], chat['bonds.tailIndex'], chat['blockFields.bonds'].map(field => field.pace)], [[], -1, ['slow', 'slow', 'steady', 'quick']]);
  assert.ok(TAB_IDS.includes('bonds'));
});

const tell = (stored, ...told) => project(told.flatMap((lines, n) => replies(lines, 1, n)), { people: stored }, { playerNames: ['Kai Tanaka'] });
const numbers = view => view.people.map(person => `${person.name} ${Object.entries(person.values).map(([label, value]) => `${label} ${value}`).join(', ')}`);

test('A number written without its plus sign is a change, 0 is none, and a new total stays one', () => {
  assert.deepEqual(numbers(tell([], 'Mira.Trust: 2 (you helped her with the crates)', 'Mira.Trust: 1 (you came back)\nMira.Affection: 0 (nothing personal passed)')), ['Mira Trust 33']);
  assert.deepEqual(numbers(tell([], 'Mira.Trust: 0 (no change this scene)\nMira.Affection: +0 (nothing)')), []);
  // Tension starts at 10: 2 is +2 there as well, and 13 is where it stands now.
  assert.deepEqual(numbers(tell([], 'Mira.Tension: 2 (you shouted at her)', 'Mira.Tension: 13 (you slammed the door)')), ['Mira Tension 13']);
  assert.deepEqual(numbers(tell([], 'Mira.Trust: 28 (you lied to her)')), ['Mira Trust 28']);
  assert.deepEqual(numbers(tell([], 'Mira.Trust: 2/100 (you betrayed her)')), ['Mira Trust 25']);
});

test('A change with its reason is read whichever way it is written', () => {
  const read = line => parseBondsReply(block(line)).ops.map(op => [op.name, op.field, op.delta, op.reason]);
  const want = [['Mira', 'Trust', 2, 'you helped her']];
  for (const line of ['Mira.Trust: +2, you helped her', 'Mira.Trust: +2 you helped her', 'Mira.Trust: +2 points (you helped her)', 'Mira.Trust: 30 -> 32 (you helped her)', 'Mira.Trust: 30/100 → 32/100 (you helped her)', 'Mira.Trust: 30 to 32 (you helped her)', '**Mira:**\n- Trust: +2 (you helped her)', 'Mira:\n- Trust +2 (you helped her)']) assert.deepEqual(read(line), want, line);
  assert.deepEqual(read('Mira.Trust: -1 because you lied'), [['Mira', 'Trust', -1, 'because you lied']]);
  assert.deepEqual(read('Mira.Trust: 32 -> 30 (you lied)'), [['Mira', 'Trust', -2, 'you lied']]);
  assert.deepEqual(read('Mira.Trust: +1,5 (you helped her)'), [['Mira', 'Trust', 1.5, 'you helped her']]);
  assert.deepEqual(read('Mira: Trust +2, Affection +1 (you helped her)'), [['Mira', 'Trust', 2, 'you helped her'], ['Mira', 'Affection', 1, 'you helped her']]);
  // Each heading holds until the next person, and a full line stands for itself.
  assert.deepEqual(read('Mira:\n- Trust: +2 (you helped)\n- Affection: +1 (you smiled)\nTomas: Tension +3 (you shoved him)\nRem.Trust: +1 (you waited)'), [['Mira', 'Trust', 2, 'you helped'], ['Mira', 'Affection', 1, 'you smiled'], ['Tomas', 'Tension', 3, 'you shoved him'], ['Rem', 'Trust', 1, 'you waited']]);
  assert.deepEqual(parseBondsReply(block('Mira:\n- Known: Affection 60, Trust 55 (childhood friends)')).ops.map(op => [op.op, op.name, op.values.length]), [['known', 'Mira', 2]]);
  // Without a reason there is still no change, and a text field keeps its words.
  assert.equal(tell([], 'Mira.Trust: +2 points').people.length, 0);
  const view = project(replies('Mira.Wounds: 3 to 5 scars', 1), { people: [] }, { fields: [...FIELDS, { label: 'Wounds', type: 'text', start: '' }] });
  assert.equal(view.people[0].values.Wounds, '3 to 5 scars');
});

test('A line about several people is about each of them, and one about everyone is about nobody', () => {
  const both = ['Mira', 'Tomas'].map(name => ({ name, values: {} }));
  for (const name of ['Mira and Tomas', 'Mira, Tomas', 'Both Mira and Tomas', 'Mira & Tomas', 'Mira und Tomas', 'Mira y Tomas', 'Mira и Tomas', 'Mira、Tomas']) assert.deepEqual(numbers(tell(both, `${name}.Trust: +1 (you cooked for them)`)), ['Mira Trust 31', 'Tomas Trust 31'], name);
  // Before anybody knows them too, with the player among them, or with one new face.
  assert.deepEqual(numbers(tell([], 'Mira and Tomas.Trust: +1 (you cooked for them)')), ['Mira Trust 31', 'Tomas Trust 31']);
  assert.deepEqual(numbers(tell([both[0]], 'Mira, Kai and Lena.Trust: +1 (you all sang)')), ['Mira Trust 31', 'Lena Trust 31']);
  assert.deepEqual(numbers(tell([], 'Aldric, King of Rim.Trust: +1 (you knelt)')), ['Aldric, King of Rim Trust 31']);
  assert.deepEqual(numbers(tell([{ name: 'Aldric', values: {} }], 'Aldric, King of Rim.Trust: +1 (you knelt)')), ['Aldric Trust 31']);
  for (const name of ['Everyone', 'All', 'Both', 'Everyone else', 'Alle', 'Todos', '大家']) {
    const view = tell(both, `${name}.Trust: +1 (you cooked for them)`);
    assert.deepEqual([numbers(view), view.dropped], [['Mira ', 'Tomas '], 1], name);
  }
});

test('One person has one entry, whether a reply says the short name or the long one', () => {
  for (const [short, long] of [['Kadomon', 'Kadomon the fruit vendor'], ['Mira', 'Mira Holt'], ['Doran', 'Harbour master Doran'], ['Hale', 'Captain Hale'], ['Mira', 'Mira (innkeeper)']]) {
    assert.deepEqual(numbers(tell([], `${short}.Trust: +1 (you helped)`, `${long}.Trust: +1 (you helped again)`)), [`${short} Trust 32`], long);
    assert.deepEqual(numbers(tell([], `${long}.Trust: +1 (you helped)`, `${short}.Trust: +1 (you helped again)`)), [`${long} Trust 32`], long);
    const view = tell([], `${short}.Trust: +1 (you helped)`), prompt = bondsPrompt(view, { user: 'Kai', present: [long] });
    assert.doesNotMatch(prompt, /no first impression recorded yet/, long);
  }
  // Somebody else stays somebody else.
  for (const [one, other] of [['Mira', 'Mira’s mother'], ['Mira', 'Mother of Mira'], ['Hale', 'Hale Junior'], ['Hale', 'Lena Hale'], ['Captain Hale', 'Lieutenant Hale']]) {
    assert.equal(tell([], `${one}.Trust: +1 (you helped)`, `${other}.Trust: +1 (you helped too)`).people.length, 2, other);
    assert.match(bondsPrompt(tell([], `${one}.Trust: +1 (you helped)`), { user: 'Kai', present: [other] }), /no first impression recorded yet/, other);
  }
  // "Mira" may be either of two.
  assert.equal(tell([{ name: 'Mira', values: {} }, { name: 'Holt', values: {} }], 'Mira Holt.Trust: +1 (you helped)').people.length, 2);
});

test('A new pace, or a field under a new name, leaves the numbers and their history as they are', () => {
  const story = replies('Mira.Trust: +6 (you kept your word)', 2);
  const now = state => { const person = bondsNow(state).people[0]; return [person.values, person.log.map(entry => entry.field)]; };
  const { state, api } = ui({ 'bonds.people': [] }, story);
  handleBondsAction('bonds:pace', { dataset: { field: 'Trust', pace: 'slow' } }, api);
  assert.equal(state.values['bonds.people'].length, 0, 'the pace it already has changes nothing');
  handleBondsAction('bonds:pace', { dataset: { field: 'Trust', pace: 'quick' } }, api);
  assert.deepEqual(now(state), [{ Trust: 34 }, ['Trust', 'Trust']]);
  // What comes next moves at the new pace.
  state.host.bonds.replies = [...story, ...replies('Mira.Trust: +6 (you came back)', 1, 2)];
  assert.deepEqual(now(state)[0], { Trust: 40 });
  // The field editor: Trust becomes Faith, and Desire goes.
  const rows = state.values['blockFields.bonds'].filter(field => field.label !== 'Desire').map(field => ({ querySelector: selector => {
    const name = /name="([^"]+)"/.exec(selector)[1], value = { 'stat-label': field.label, 'stat-type': field.type, 'stat-max': field.max, 'stat-start': field.start, 'stat-pace': field.pace }[name];
    return { value: String(name === 'stat-label' && value === 'Trust' ? 'Faith' : value), defaultValue: String(value) };
  } }));
  const d = { querySelector: selector => selector === '[data-stat-block]' ? { dataset: { statBlock: 'bonds' } } : null, querySelectorAll: () => rows };
  handleStoryAction('story:stat-save', { closest: () => d, dataset: {} }, api);
  assert.deepEqual(state.values['blockFields.bonds'].map(field => field.label), ['Affection', 'Faith', 'Tension']);
  assert.deepEqual(now(state), [{ Faith: 40 }, ['Faith', 'Faith', 'Faith']]);
  assert.match(renderStory('bonds', state), /you came back/);
});
