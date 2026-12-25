// Bonds: how each other character feels about the player. The story reports
// a change and its reason in a hidden <Bonds_Update> block; every character
// starts at numbers of their own, and every tracker moves by the same rule: a
// step per reply, a budget over about ten replies, smaller rises near the top,
// rare turning points, and no change without a reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BONDS_WINDOW, STEPS, bondFields, bondsHistory, bondsPrompt, bondsReplyEntries, countedChange, parseBondsReply, projectBonds, storedBonds,
} from '../extension/ui/bonds-model.js';
import { attachBonds, bondsTracked, createBondsReader } from '../extension/native-bonds.js';
import { storyDefaults, renderStory, handleStoryAction } from '../extension/ui/story-panels.js';
import { handleBondsAction, bondsView as bondsNow } from '../extension/ui/bonds-panels.js';
import { validateValues, freshChatState, TAB_IDS } from '../extension/ui/workspace-state.js';
import { withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { meaningFor, meaningOf, nameProblem } from '../extension/ui/bond-trackers.js';

const FIELDS = storyDefaults['blockFields.bonds'];
// A chat from before 0.5.0 keeps the values everybody started at.
const BASE = { Affection: 20, Trust: 30, Desire: 0, Tension: 10 };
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
const project = (list, stored = { people: [] }, options = {}) => projectBonds({ base: BASE, ...stored }, list, { fields: FIELDS, ...options });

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

test('Every tracker moves by the same rule: a step per reply, a budget over ten replies, less near the top', () => {
  const [field] = bondFields(FIELDS), log = [{ at: 3, kind: 'change', field: 'Affection', applied: 5 }, { at: 5, kind: 'change', field: 'Affection', applied: 5 }, { at: 7, kind: 'change', field: 'Affection', applied: 2 }];
  assert.deepEqual([STEPS.reply, STEPS.budget, STEPS.major], [5, 12, 15]);
  for (const label of ['Affection', 'Tension', 'Jealousy', 'Courage']) for (const sign of [1, -1]) {
    assert.deepEqual(countedChange({ field: { ...field, label }, current: 40, requested: sign * 10, log: [], at: 3 }), { applied: sign * 5, limit: 'cap', major: false }, label);
  }
  // The budget over the last ten replies is shared by every reply in it.
  assert.deepEqual(countedChange({ field, current: 26, requested: 2, log, at: 9 }), { applied: 0, limit: 'budget', major: false });
  assert.equal(countedChange({ field, current: 26, requested: 2, log, at: 7 + BONDS_WINDOW }).applied, 2);
  // Rises count for less once a meter is high.
  assert.deepEqual(countedChange({ field, current: 90, requested: 2, log: [], at: 3 }), { applied: 0.6, limit: 'top', major: false });
  // A turning point goes further once in a while.
  const betrayal = countedChange({ field, current: 50, requested: -30, major: true, log: [], at: 3 });
  assert.deepEqual([betrayal.applied, betrayal.major], [-15, true]);
  const earlier = [{ at: 3, kind: 'change', field: 'Affection', applied: -15, major: true }];
  // Soon after, the budget is already spent; later, another turning point counts as an ordinary step.
  assert.deepEqual(countedChange({ field, current: 35, requested: -30, major: true, log: earlier, at: 9 }), { applied: 0, limit: 'budget', major: false });
  const again = countedChange({ field, current: 35, requested: -30, major: true, log: earlier, at: 3 + BONDS_WINDOW + 5 });
  assert.deepEqual([again.applied, again.limit], [-5, 'cooldown']);
  // A meter with another maximum scales the rule; a meter never leaves its range.
  const [big] = bondFields([{ label: 'Favour', type: 'meter', max: 200 }]);
  assert.equal(countedChange({ field: big, current: 10, requested: 50, log: [], at: 1 }).applied, 10);
  assert.deepEqual(countedChange({ field, current: 2, requested: -5, log: [], at: 1 }), { applied: -2, limit: 'range', major: false });
});

test('Thirty warm replies in a row do not turn a stranger into a devoted friend', () => {
  // Every reply asks for +5 Affection and +3 Trust; the original 10-a-reply rule reached 100 within ten replies.
  const warm = replies('Mira.Affection: +5 (a warm conversation)\nMira.Trust: +3 (she relied on you)', 30);
  const view = project(warm);
  const mira = view.people[0];
  assert.ok(mira.values.Affection <= 60 && mira.values.Affection > 40, `Affection ${mira.values.Affection}`);
  assert.ok(mira.values.Trust <= 70, `Trust ${mira.values.Trust}`);
  assert.ok(view.limited > 30);
  // Changes that counted nothing stay out of the history, which keeps its reasons.
  assert.ok(mira.log.every(entry => entry.applied !== 0 && entry.reason));
  assert.equal(view.held.at(-1).limit, 'budget');
});

test('Each character starts at numbers of their own, which the story gives them once', () => {
  const none = (...told) => projectBonds({ people: [] }, told.flatMap((lines, n) => replies(lines, 1, n)), { fields: [...FIELDS, { label: 'Jealousy', type: 'meter', max: 10 }] });
  const guard = 'The guard.Start: Affection 4, Trust 2, Desire 0, Tension 35, Jealousy 0 (a tired sentry who takes every stranger for a thief)', child = 'Pim.Start: Affection 30, Trust 25, Desire 0, Tension 0, Jealousy 1 (a curious child who has never met an adventurer)';
  let view = none(`${guard}\n${child}`);
  assert.deepEqual(view.people.map(person => person.values), [{ Affection: 4, Trust: 2, Desire: 0, Tension: 35, Jealousy: 0 }, { Affection: 30, Trust: 25, Desire: 0, Tension: 0, Jealousy: 1 }]);
  assert.deepEqual(view.people[0].log.map(entry => [entry.kind, entry.text, entry.reason]), [['known', 'Affection 4, Trust 2, Desire 0, Tension 35, Jealousy 0', 'a tired sentry who takes every stranger for a thief']]);
  // What the same reply changed counts from there, wherever it wrote the Start line.
  view = none(`Pim.Trust: +2 (you shared your bread)\n${child}`);
  assert.equal(view.people[0].values.Trust, 27);
  // Once: a second Start line changes nothing. A tracker without a number still gets its first one.
  view = none('Pim.Start: Affection 30, Trust 25 (a curious child)', 'Pim.Start: Affection 90, Jealousy 3 (your other friend is here)', 'Pim.Start: Affection 70 (he loves you)');
  assert.deepEqual([view.people[0].values, view.events.map(event => event.at)], [{ Affection: 30, Trust: 25, Jealousy: 3 }, [6]]);
  // The first total for a tracker is where it starts, a change without one counts from nothing, and 0 alone says nothing.
  view = none('Pim.Trust: 18 (you look honest to him)\nPim.Affection: +2 (you smiled at him)\nPim.Tension: 0 (nothing happened)');
  assert.deepEqual(view.people[0].values, { Trust: 18, Affection: 2 });
  // The AI sees what is still missing, and nobody new is given a number that is not theirs.
  const prompt = bondsPrompt(view, { user: 'Kai', present: ['Pim', 'The guard'] });
  assert.match(prompt, /\nPim: Affection 2\/100 \(first number not set\), Trust 18\/100, Desire not set, Tension not set, Jealousy not set\n/);
  assert.match(prompt, /\nThe guard: in the scene, no numbers yet\n/);
  // A chat from before 0.5.0 counts on from the values everybody started at then.
  const old = { 'blockFields.bonds': FIELDS.map((field, n) => ({ ...field, start: [20, 30, 0, 10][n], pace: 'slow' })), 'bonds.people': [] };
  assert.deepEqual(projectBonds(storedBonds(old), replies('Mira.Trust: +2 (you helped)', 1), { fields: old['blockFields.bonds'] }).people[0].values, { Trust: 32 });
  const clean = validateValues(old, { strict: true });
  assert.deepEqual([clean['bonds.base'], clean['blockFields.bonds']], [BASE, FIELDS]);
  assert.deepEqual([storedBonds(clean).base, freshChatState().values['bonds.base']], [BASE, {}]);
});

test('The AI is told what each tracker measures, and a name that says nothing needs its meaning', () => {
  const said = field => /^- [^\n]*$/m.exec(bondsPrompt(projectBonds({ people: [] }, [], { fields: [{ type: 'meter', max: 100, ...field }] }), { user: 'Kai' }))[0];
  assert.equal(said({ label: 'Jealousy' }), '- Jealousy: how jealous they are of whoever has Kai’s attention');
  assert.equal(said({ label: 'Secret grudge' }), '- Secret grudge: how strong their secret grudge toward Kai is');
  assert.equal(said({ label: 'Green', about: 'how envious of my luck you make them, {{user}}.' }), '- Green: how envious of Kai’s luck Kai make them, Kai');
  assert.equal(said({ label: 'Green' }), '- Green: how strong their “Green” toward Kai is');
  assert.deepEqual([meaningOf('Green'), !!meaningOf('Reputation'), !!meaningOf('Fear'), !!meaningOf('romantic interest')], ['', true, true, true]);
  assert.deepEqual(['Jealousy', 'Zazdrość', 'Self-worth', '好感度'].map(nameProblem), ['', '', '', '']);
  for (const label of ['Trust.', 'Love/Hate', 'Start', 'HP: 1', '7th']) assert.ok(nameProblem(label), label);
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
  view = project(replies('Tomas.Status: like family (after the fire)', 1), { people: [{ name: 'Old Tomas', values: { Affection: 60 } }] }, { fields: [...FIELDS, { label: 'Status', type: 'text' }] });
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
  const view = project(replies('Mira.Affection: +2 (you defended her brother)\nThe ferryman.Trust: -3 (you skipped the fare)', 1), { people: [] });
  const prompt = bondsPrompt(view, { user: 'Kai', present: ['The ferryman'] });
  assert.match(prompt, /<Current_Bonds>\nThe ferryman: Affection 20\/100, Trust 27\/100, Desire 0\/100, Tension 10\/100\n- Recent: reply 2 Trust −3 \(you skipped the fare\)\nMira: Affection 22\/100/);
  assert.match(prompt, /What each tracker measures[^\n]*\n- Affection: how fond they are of Kai\n- Trust: how far they rely on Kai and take Kai’s word\n- Desire: [^\n]+\n- Tension: how strained things are between them and Kai\n/);
  // Someone in the scene with no bond yet is listed without numbers, once.
  const meeting = bondsPrompt(view, { user: 'Kai', present: ['The ferryman', 'Rem'] });
  assert.match(meeting, /\nRem: in the scene, no numbers yet\n<\/Current_Bonds>/);
  assert.equal(meeting.match(/^The ferryman:/gm).length, 1);
  assert.match(prompt, /the same way for every tracker/);
  assert.match(prompt, /No two characters start alike/);
  assert.match(prompt, /Every reply, check each character who dealt with Kai/);
  assert.match(prompt, /Small talk, a compliment, one favour or a shared meal is worth 1, at most 2\./);
  assert.doesNotMatch(prompt, /pace|out of 100/i);
  // The example lines change nothing when a reply only copies them.
  assert.equal(projectBonds({ people: [] }, bondsReplyEntries({ mes: prompt }, parseBondsReply(prompt.slice(prompt.indexOf('<!--'))) ?? { blocks: [] }, 1), { fields: FIELDS }).people.length, 0);
  assert.match(prompt, /<!--\n<Bonds_Update>\nName\.Start: Affection \[number\], Trust \[number\], Desire \[number\], Tension \[number\] \([^\n]+\nName\.Field: \+1/);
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
  // Standing alone is enough to track.
  assert.equal(bondsTracked({ ...values, 'blockFields.bonds': [] }), true);
  assert.equal(bondsTracked({ ...values, 'blockFields.bonds': [], 'bonds.standing': { on: false } }), false);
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
  assert.match(f.slot.at(-1)[1], /^Mira: Affection not set, Trust 2\/100/m);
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
  const story = replies('The archive keeper.Affection: +9 (you found her mentor’s letters)', 1, 20);
  const { state, api, toasts, modals } = ui({}, story);
  let html = renderStory('bonds', state);
  assert.match(html, /How the people in your story feel about you/);
  assert.match(html, /Affection \+5 of \+9 asked/);
  assert.match(html, /Held back: more than one reply can move it\./);
  assert.match(html, /you found her mentor’s letters/);
  assert.match(html, /<strong>Trust<\/strong><small>0 to 100<\/small><span>how far they rely on you and take your word<\/span>/);
  // Editing a person takes the story in, keeps the reasons, and records the author's own change.
  handleBondsAction('bonds:person-save', dialog({ 'bond-name': 'The archive keeper', 'field:Affection': 40, 'field:Trust': 34, 'field:Desire': 0, 'field:Tension': 16 }, { person: 'The archive keeper' }), api);
  const keeper = state.values['bonds.people'].find(person => person.name === 'The archive keeper');
  assert.equal(keeper.values.Affection, 40);
  assert.ok(keeper.log.some(entry => entry.reason === 'you found her mentor’s letters'));
  assert.ok(keeper.log.some(entry => entry.kind === 'edit' && entry.to === 40));
  assert.deepEqual([state.values['bonds.absorbed'], state.values['bonds.tailIndex']], [story.map(entry => entry.key), 41]);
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
  html = renderStory('bonds', { ...state, values: { ...state.values, 'blockFields.bonds': [], 'bonds.standing': { on: false } } });
  assert.match(html, /Bonds has no trackers yet/);
});

// The tracker editor's rows: [name as it was, name now, type, maximum, meaning].
function trackers(rows) {
  const list = rows.map(([was, label, type = 'meter', max = 100, about = '']) => ({ querySelector: selector => ({ value: String({ 'tracker-label': label, 'tracker-type': type, 'tracker-max': max, 'tracker-about': about }[/name="([^"]+)"/.exec(selector)[1]]), defaultValue: was }) }));
  return { closest: () => ({ querySelectorAll: () => list }), dataset: {} };
}

test('A new tracker is saved beside the others, and one nobody could track is asked about', () => {
  const { state, api, toasts, modals } = ui({}), now = () => state.values['blockFields.bonds'], old = FIELDS.map(field => [field.label, field.label]);
  handleBondsAction('bonds:trackers', { dataset: {} }, api);
  assert.match(modals.at(-1).body, /placeholder="how fond they are of you"/);
  assert.doesNotMatch(modals.at(-1).body, /pack|Pace|Start/);
  handleBondsAction('bonds:trackers-save', trackers([...old, ['', 'Jealousy'], ['', 'Fear', 'meter', 10]]), api);
  assert.deepEqual(now(), [...FIELDS, { label: 'Jealousy', type: 'meter', max: 100 }, { label: 'Fear', type: 'meter', max: 10 }]);
  assert.match(toasts.at(-1), /first number for Jealousy and Fear/);
  const saved = now();
  for (const [row, why] of [[['', 'Green'], /Say what Green measures/], [['', 'trust'], /trust is there twice/], [['', 'Love/Hate'], /letters only/], [['', 'Known'], /already means something else/], [['', 'Respect', 'meter', 0], /maximum of 1 or more/], [['', '', 'meter', 100, 'how proud they are'], /a name/]]) {
    handleBondsAction('bonds:trackers-save', trackers([...old, row]), api);
    assert.match(toasts.at(-1), why);
    assert.equal(now(), saved, 'nothing was saved');
  }
  handleBondsAction('bonds:trackers-save', trackers([...old, ['', 'Green', 'meter', 100, 'how envious of you they are'], ['', 'Nickname', 'text', 100, 'what they call me'], ['', '']]), api);
  assert.deepEqual(now().slice(4), [{ label: 'Green', type: 'meter', max: 100, about: 'how envious of you they are' }, { label: 'Nickname', type: 'text', about: 'what they call me' }]);
  assert.doesNotThrow(() => validateValues(state.values, { strict: true }));
  assert.match(bondsPrompt(bondsNow(state), { user: 'Kai' }), /\n- Green: how envious of Kai they are\n- Nickname \(a few words\): what they call Kai\n/);
});

test('Without a chat the Bonds page sets up the trackers', () => {
  const { state, api } = ui({ 'bonds.people': [] }, []);
  Object.assign(state.host, { hasChat: false, sharing: true });
  const html = renderStory('bonds', state);
  assert.match(html, /These trackers are used with every bot and chat/);
  assert.match(html, /data-action="bonds:trackers"/);
  assert.doesNotMatch(html, /Add a person|People ·/);
  handleBondsAction('bonds:trackers-save', trackers([['Trust', 'Trust'], ['', 'Respect']]), api);
  assert.deepEqual(state.values['blockFields.bonds'].map(field => field.label), ['Trust', 'Respect']);
});

test('Bonds arrive in older workspaces without taking a custom block’s tag, and a new chat starts with fields but no one', () => {
  const clean = validateValues({ 'blockStack.custom': [{ id: 'mine', label: 'Mine', tag: 'Bonds_Update', kind: 'text', content: 'x', visibility: 'open' }], 'blockStack.order': ['cyoa', 'mine', 'bonds'] }, { strict: false });
  assert.equal(clean['blockStack.custom'][0].tag, 'Bonds_Update_Custom');
  assert.deepEqual(clean['bonds.people'], storyDefaults['bonds.people'].map(person => ({ ...person, log: person.log })));
  const chat = freshChatState().values;
  assert.deepEqual([chat['bonds.people'], chat['bonds.tailIndex'], chat['blockFields.bonds']], [[], -1, FIELDS]);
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
  const view = project(replies('Mira.Wounds: 3 to 5 scars', 1), { people: [] }, { fields: [...FIELDS, { label: 'Wounds', type: 'text' }] });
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
    assert.doesNotMatch(prompt, /in the scene, no numbers yet/, long);
  }
  // Somebody else stays somebody else.
  for (const [one, other] of [['Mira', 'Mira’s mother'], ['Mira', 'Mother of Mira'], ['Hale', 'Hale Junior'], ['Hale', 'Lena Hale'], ['Captain Hale', 'Lieutenant Hale']]) {
    assert.equal(tell([], `${one}.Trust: +1 (you helped)`, `${other}.Trust: +1 (you helped too)`).people.length, 2, other);
    assert.match(bondsPrompt(tell([], `${one}.Trust: +1 (you helped)`), { user: 'Kai', present: [other] }), /in the scene, no numbers yet/, other);
  }
  // "Mira" may be either of two.
  assert.equal(tell([{ name: 'Mira', values: {} }, { name: 'Holt', values: {} }], 'Mira Holt.Trust: +1 (you helped)').people.length, 2);
});

test('A tracker under a new name, or with a new maximum, keeps everybody’s numbers and history', () => {
  const story = replies('Mira.Start: Trust 30, Tension 12 (a neighbour)\nMira.Trust: +3 (you kept your word)', 1);
  const now = state => { const person = bondsNow(state).people[0]; return [person.values, person.log.map(entry => entry.text ?? `${entry.field} ${entry.applied}`)]; };
  const { state, api } = ui({ 'bonds.people': [] }, story);
  assert.deepEqual(now(state), [{ Trust: 33, Tension: 12 }, ['Trust 30, Tension 12', 'Trust 3']]);
  // Trust becomes Faith out of 10, and Desire goes.
  handleBondsAction('bonds:trackers-save', trackers([['Affection', 'Affection'], ['Trust', 'Faith', 'meter', 10], ['Tension', 'Tension']]), api);
  assert.deepEqual(state.values['blockFields.bonds'].map(field => field.label), ['Affection', 'Faith', 'Tension']);
  // Another chat with these settings still tells of it under the old name, until that is a tracker of its own.
  assert.deepEqual(state.values['blockFields.bonds'][1].was, ['Trust']);
  assert.deepEqual(projectBonds({ people: [] }, story, { fields: [{ ...state.values['blockFields.bonds'][1], max: 100 }] }).people[0].values, { Faith: 33 });
  assert.deepEqual(now(state), [{ Faith: 3.3, Tension: 12 }, ['Faith 3, Tension 12', 'Faith 0.3']]);
  assert.match(renderStory('bonds', state), /you kept your word/);
});

test('First numbers are read whichever way they are written, for a tracker with any name', () => {
  const first = (lines, labels = ['Affection', 'Trust']) => { const view = projectBonds({ people: [] }, replies(lines, 1), { fields: labels.map(label => ({ label, type: 'meter', max: 100 })) }); return view.people.map(person => [person.name, Object.values(person.values), person.log[0].reason]); };
  const both = [['Mira', [12, 6], 'a wary guard']];
  for (const line of ['Affection 12, Trust 6 (a wary guard)', 'Affection +12, Trust +6 (a wary guard)', 'Affection [12], Trust [6] (a wary guard)', 'Affection: 12/100 | Trust: 6/100 (a wary guard)', 'Affection 12 and Trust 6 (a wary guard)', 'Affection 12, Trust 6 — a wary guard', 'Affection 12 (a wary guard), Trust 6'])
    assert.deepEqual(first(`Mira.Start: ${line}`), both, line);
  // On lines of their own, below "Mira.Start:" or "Start:"; a change there stays a change.
  assert.deepEqual(first('Mira.Start:\n- Affection: 12 (a wary guard)\n- Trust: 6'), both);
  assert.deepEqual(first('Mira.Start:\nAffection 12, Trust 6 (a wary guard)\nTomas.Trust: +2 (you helped him)'), [...both, ['Tomas', [2], 'you helped him']]);
  assert.deepEqual(first('Mira:\nStart:\nAffection: 12 (a wary guard)\nTrust: 6\nAffection: +2 (he smiled)'), [['Mira', [14, 6], 'a wary guard']]);
  assert.deepEqual(first('Mira.Start: Affection 12 (a wary guard)\nMira.Start: Trust 6 (new here)'), [['Mira', [12, 6], 'a wary guard; new here']]);
  for (const label of ['विश्वास', 'ความไว้ใจ', '信頼', 'Trust/Faith', 'Phase 2', 'Trust (romantic)']) assert.deepEqual(first(`Mira.Start: ${label} 20 (a wary guard)\nMira.${label}: +2 (he smiled)`, [label]), [['Mira', [22], 'a wary guard']], label);
  // Two dozen trackers with long names keep their whole first impression.
  const many = Array.from({ length: 24 }, (_, n) => `Long tracker name ${String.fromCharCode(97 + n)}`), view = projectBonds({ people: [] }, replies(`Mira.Start: ${many.map((label, n) => `${label} ${n + 10}`).join(', ')} (a wary guard)`, 1), { fields: many.map(label => ({ label, type: 'meter', max: 100 })) });
  assert.match(validateValues({ 'bonds.people': view.people }, { strict: true })['bonds.people'][0].log[0].text, /name x 33$/);
});

test('A first number that comes after a change counts under it, and a second one never does', () => {
  const tell = (...told) => projectBonds({ people: [] }, told.flatMap((lines, n) => replies(lines, 1, n)), { fields: FIELDS });
  let view = tell('Mira.Affection: +2 (you smiled)', 'Mira.Start: Affection 20, Trust 6 (a wary guard)', 'Mira.Start: Affection 60 (a wary guard)');
  assert.deepEqual([view.people[0].values, view.events.map(event => event.at), view.dropped], [{ Affection: 22, Trust: 6 }, [6], 0]);
  assert.match(bondsPrompt(view, { user: 'Kai' }), /Mira: Affection 22\/100, Trust 6\/100, Desire not set/);
  // The bar under each reply says the same once a page change has taken them in.
  const at = (stored, told) => { const history = bondsHistory(stored, told, { fields: FIELDS, last: 5 }); return [1, 3].map(index => history.at(index)[0].values); };
  const told = ['Mira.Affection: +2 (you smiled)', 'Mira.Start: Affection 20 (a wary guard)'].flatMap((lines, n) => replies(lines, 1, n)), counted = projectBonds({ people: [] }, told, { fields: FIELDS });
  assert.deepEqual(at({ people: [] }, told), [{ Affection: 2 }, { Affection: 22 }]);
  assert.deepEqual(bondsHistory(counted, told, { fields: FIELDS, last: 5, absorbed: told.map(reply => reply.key) }).at(1)[0].values, { Affection: 2 });
  // A number of the author's own is no change of the story, so it stays.
  view = projectBonds({ people: [{ name: 'Mira', values: { Affection: 40 }, log: [] }] }, replies('Mira.Affection: +2 (you smiled)\nMira.Start: Affection 20 (a wary guard)', 1), { fields: FIELDS });
  assert.equal(view.people[0].values.Affection, 42);
});

test('Relatives and namesakes of somebody known get first numbers of their own', () => {
  for (const who of ['Lena Hale', 'Hale’s father', 'the mother of Hale', 'Hale Junior']) {
    const view = projectBonds({ people: [] }, [...replies('Hale.Start: Affection 5, Trust 5 (a cold sergeant)', 1), ...replies(`${who}.Start: Affection 40, Trust 10 (met at last)\n${who}.Trust: +2 (you helped)`, 1, 1)], { fields: FIELDS });
    assert.deepEqual(view.people.map(person => [person.name, person.values]), [['Hale', { Affection: 5, Trust: 5 }], [who, { Affection: 40, Trust: 12 }]]);
  }
  // Under a first name of their own later, the numbers they had stay, also in a chat with starting values.
  const view = project([...replies('The stranger.Affection: +3 (you helped)', 1), ...replies('Mira.Start: Affection 40 (new here)', 1, 1), ...replies('The stranger.Name: Mira', 1, 2)]);
  assert.deepEqual(view.people.map(person => [person.name, person.values]), [['Mira', { Affection: 23 }]]);
});

test('The AI is asked for numbers only where a tracker has some, and told of no tracker that is gone', () => {
  const words = { label: 'Status', type: 'text', about: 'what they are to me' }, fields = [FIELDS[0], words];
  const told = replies('Mira.Start: Affection 20 (a neighbour)\nMira.Trust: +2 (you helped)', 1);
  const prompt = bondsPrompt(projectBonds({ people: [] }, told, { fields }), { user: 'Kai', present: ['Mira', 'Tomas'] });
  assert.match(prompt, /\nMira: Affection 20\/100, Status no words yet\n/);
  assert.match(prompt, /What each tracker measures\. A number goes from 0/);
  assert.match(prompt, /\n- A tracker kept in words is written once the story shows it, and again only when it changes/);
  const gone = bondsPrompt(projectBonds({ people: [{ name: 'Mira', values: { Affection: 20, Trust: 32 }, log: [{ at: 4, kind: 'change', field: 'Trust', requested: 2, applied: 2, reason: 'you helped' }] }] }, [], { fields }), { user: 'Kai' });
  assert.doesNotMatch(gone, /Trust/);
  const only = bondsPrompt(projectBonds({ people: [] }, [], { fields: [words] }), { user: 'Kai', present: ['Tomas'] });
  assert.doesNotMatch(only, /number|maximum|Start/);
  // "me" is the player in English, and a word of its own elsewhere.
  for (const [about, said] of [['what they are to me', 'what they are to Kai'], ['fear of my power', 'fear of Kai’s power'], ['hates me', 'hates Kai'], ['cuánto me odia', 'cuánto me odia'], ['la même colère', 'la même colère']]) assert.equal(meaningFor({ label: 'Green', about }, 'Kai'), said);
});

test('After a tracker or a person is renamed or rescaled, a swipe takes the newest reply back out', () => {
  const chat = (last, n = 1) => [...replies('Mira.Start: Trust 30, Tension 12 (a neighbour)', 1), ...replies(last, 1, n)], old = FIELDS.map(field => [field.label, field.label]);
  const first = chat('Mira.Trust: +3 (you kept your word)');
  const cases = [
    [trackers([old[0], ['Trust', 'Faith'], ...old.slice(2)]), 'bonds:trackers-save', 'Mira.Faith: +1 (you smiled)', { Faith: 31, Tension: 12 }],
    [trackers([old[0], ['Trust', 'Trust', 'meter', 10], ...old.slice(2)]), 'bonds:trackers-save', 'Mira.Trust: +0.1 (you smiled)', { Trust: 3.1, Tension: 12 }],
    [dialog({ 'bond-name': 'Miriam' }, { person: 'Mira' }), 'bonds:person-save', 'Miriam.Trust: +1 (you smiled)', { Trust: 31, Tension: 12 }],
  ];
  for (const [el, action, swiped, values] of cases) {
    const { state, api } = ui({ 'bonds.people': [] }, first);
    handleBondsAction(action, el, api);
    state.host.bonds.replies = chat(swiped, 9);
    const people = bondsNow(state).people;
    assert.deepEqual(people.map(person => person.values), [values]);
    assert.equal(people[0].log.length, 2, 'the replaced change left the history');
  }
});

test('A tracker takes no number from one that was removed under its name', () => {
  const story = replies('Mira.Start: Affection 20, Trust 30, Tension 12 (a neighbour)', 1), keep = label => [label, label];
  let { state, api, toasts } = ui({ 'bonds.people': [] }, story);
  handleBondsAction('bonds:trackers-save', trackers([['Affection', 'Trust'], keep('Tension')]), api);
  assert.deepEqual(bondsNow(state).people[0].values, { Trust: 20, Tension: 12 });
  // Added again it has its numbers back, but not those of a longer meter; only what is missing is asked for.
  ({ state, api, toasts } = ui({ 'bonds.people': [] }, story));
  handleBondsAction('bonds:trackers-save', trackers([keep('Affection')]), api);
  handleBondsAction('bonds:trackers-save', trackers([keep('Affection'), ['', 'Trust'], ['', 'Tension', 'meter', 10], ['', 'Nickname', 'text', 100, 'what they call me']]), api);
  assert.deepEqual(bondsNow(state).people[0].values, { Affection: 20, Trust: 30 });
  assert.match(toasts.at(-1), /a first number for Tension with/);
});

test('A number the author leaves empty is the story’s to give, also in a chat with starting values', () => {
  const { state, api } = ui({ 'bonds.people': [], 'bonds.base': BASE }, replies('Pim.Trust: +2 (you helped)', 1));
  handleBondsAction('bonds:person-save', dialog({ 'bond-name': 'Mira', 'field:Affection': 40, 'field:Trust': '' }, { person: '' }), api);
  assert.doesNotThrow(() => validateValues(state.values, { strict: true }));
  assert.match(bondsPrompt(bondsNow(state), { user: 'Kai' }), /\nMira: Affection 40\/100, Trust not set, Desire 0\/100/);
  state.host.bonds.replies = [...state.host.bonds.replies, ...replies('Mira.Start: Trust 12 (a wary guard)', 1, 1)];
  assert.deepEqual(bondsNow(state).people.map(person => [person.name, person.values]), [['Pim', { Trust: 32 }], ['Mira', { Affection: 40, Trust: 12 }]]);
});
