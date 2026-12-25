// The Notebook keeps the story's hidden truths. While tracking is on, each
// story reply receives the live truths in the original <Author_Notebook> form
// and reports changes in a hidden <Notebook_Update> block. Resolved truths are
// filed away with how they were resolved, and a new one may take their place,
// never beyond the live limit (3 by default, 1 to 10).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hiddenNames, nextTruthId, notebookCap, notebookPrompt, notebookReplyKey, parseNotebookReply, projectNotebook, withoutNotebookTail,
} from '../extension/ui/notebook-model.js';
import { endsHidden } from '../extension/ui/reply-veil.js';
import { attachNotebook, createNotebookReader } from '../extension/native-notebook.js';
import { readEnvelope } from '../extension/story-runtime.js';
import { renderStory, handleStoryAction, handleStoryChange, storyDefaults } from '../extension/ui/story-panels.js';
import { validateValues } from '../extension/ui/workspace-state.js';
import { attachSecretFilter, withoutSecretBlocks } from '../extension/history-filter.js';
import { panelPrompt } from '../extension/native-scene.js';
import { switchSystem } from '../extension/ui/system-switch.js';

const truth = (id, text, extra = {}) => ({ id, truth: text, hiddenFrom: 'Ari, the reader', when: '', changes: '', clueIdeas: '', clues: [], past: false, ...extra });
const stored = () => [truth('T01', 'The ferryman killed the clerk.'), truth('T02', 'Mira is the clerk’s sister.', { hiddenFrom: 'Mira, the reader' }), truth('T03', 'The lighthouse is empty.')];
const update = lines => `Mira slams the ledger shut at North Gate. "Fine. The ferryman did it."\n\n<!--\n<Notebook_Update>\n${lines}\n</Notebook_Update>\n-->`;
const hud = '<Blocks>\n<World_Update>["' + 'a'.repeat(32) + '",[["location","North Gate","Mira slams the ledger shut at North Gate."]]]</World_Update>\n</Blocks>';

test('Update lines follow the original notebook form, hidden in a comment, with or without the HUD', () => {
  const text = update('- Clue T1: a wet boot print by the ledger\n**Learned T2: Mira and the reader**\nTruth-: T1 player Ari confronted the ferryman\nTruth+: T4 The harbour master forged the tide tables.\nHidden from: Ari, the reader\nComes out when: someone checks the almanac\nWhat it changes: the route is exposed\nClue ideas: a smudged seal');
  const parsed = parseNotebookReply(text);
  assert.deepEqual(parsed.ops.map(op => op.op), ['clue', 'learned', 'resolve', 'add']);
  assert.deepEqual(parsed.ops[1].names, ['Mira', 'the reader']);
  assert.deepEqual(parsed.ops[2], { op: 'resolve', id: 'T1', how: 'player', note: 'Ari confronted the ferryman' });
  assert.equal(parsed.ops[3].when, 'someone checks the almanac');
  assert.equal(parseNotebookReply(update('Truth-: T3 offscreen The keeper confessed to the council.')).ops[0].how, 'offscreen');
  assert.equal(parseNotebookReply(update('Truth-: T3 it came out in the square')).ops[0].how, 'out');
  // The original setup block opens a notebook with entries.
  const setup = parseNotebookReply('Story.\n<!--<Notebook>\nT1\nTruth: A sealed letter names the heir.\nHidden from: Ari\n\nTruth: The well is poisoned.\nHidden from: the village\n</Notebook>-->');
  assert.deepEqual(setup.ops.map(op => [op.op, op.id, op.truth]), [['add', 'T1', 'A sealed letter names the heir.'], ['add', null, 'The well is poisoned.']]);
  // An update quoted mid-reply is an example, not this reply's change.
  assert.equal(parseNotebookReply('<Notebook_Update>\nClue T1: x marks it\n</Notebook_Update>\nAnd the story went on.'), null);
  assert.equal(parseNotebookReply(update('No changes')), null);
  // The HUD reader still finds its envelope whether the notebook comes before or after it.
  for (const mes of [update('Clue T1: a wet boot print') + '\n' + hud, 'Mira slams the ledger shut at North Gate. "Fine."\n' + hud + '\n<!--\n<Notebook_Update>\nClue T1: a wet boot print\n</Notebook_Update>\n-->']) {
    assert.equal(parseNotebookReply(mes).ops[0].text, 'a wet boot print');
    assert.doesNotMatch(withoutNotebookTail(mes), /Notebook/);
    assert.equal(readEnvelope({ is_user: false, mes })?.observations[0].value, 'North Gate');
  }
});

test('A resolved truth is filed away with how, and a new one takes its place within the limit', () => {
  const ops = parseNotebookReply(update('Truth+: T4 The harbour master forged the tide tables.\nHidden from: Ari\nTruth-: T1 player Ari confronted the ferryman')).ops;
  const view = projectNotebook(stored(), [{ key: 'n' + '1'.repeat(16), index: 12, ops }], { cap: 3 });
  const filed = view.truths.find(item => item.id === 'T01');
  assert.equal(filed.past, true);
  assert.deepEqual(filed.resolved, { how: 'player', note: 'Ari confronted the ferryman', at: 13 });
  const added = view.truths.find(item => item.id === 'T04');
  assert.equal(added.origin, 'story');
  assert.equal(added.addedAt, 13);
  assert.equal(view.truths.filter(item => !item.past).length, 3);
  assert.equal(view.lastUpdate, 13);
  // Without a free place the new truth is left out and the page can say why.
  const full = projectNotebook(stored(), [{ key: 'n' + '2'.repeat(16), index: 5, ops: [ops[0]] }], { cap: 3 });
  assert.equal(full.truths.length, 3);
  assert.deepEqual(full.events, [{ kind: 'full', at: 6 }]);
  // The limit can be changed; one is the smallest and ten the largest.
  assert.deepEqual([notebookCap(0), notebookCap(3), notebookCap(50), notebookCap('x')], [1, 3, 10, 3]);
  const roomier = projectNotebook(stored(), [{ key: 'n' + '2'.repeat(16), index: 5, ops: [ops[0]] }], { cap: 4 });
  assert.equal(roomier.truths.length, 4);
  // A truth hidden from no one is not a secret.
  const open = projectNotebook([], [{ key: 'n' + '3'.repeat(16), index: 2, ops: [{ ...ops.find(op => op.op === 'add'), hiddenFrom: 'no one' }] }], { cap: 3 });
  assert.deepEqual([open.truths.length, open.events[0].kind], [0, 'no-one']);
});

test('Learned, clues, duplicates and ids follow the original rules', () => {
  const replies = [
    { key: 'n' + 'a'.repeat(16), index: 3, ops: parseNotebookReply(update('Clue T02: a shared locket\nLearned T2: Mira')).ops },
    { key: 'n' + 'b'.repeat(16), index: 4, ops: parseNotebookReply(update('Clue T2: a shared locket\nLearned T2: the reader\nClue T2: the locket opens')).ops },
    { key: 'n' + 'c'.repeat(16), index: 5, ops: parseNotebookReply(update('Clue T2: after it was filed\nTruth+: T2 The ferryman killed the clerk.\nHidden from: Ari\nTruth+: T9 A new heir arrives.\nHidden from: Ari')).ops },
  ];
  const view = projectNotebook(stored(), replies, { cap: 3, nextId: 6 });
  const sister = view.truths.find(item => item.id === 'T02');
  // Clues in the reply that reveals a truth still count; later ones do not.
  assert.deepEqual(sister.clues, [{ turn: 4, text: 'a shared locket' }, { turn: 5, text: 'the locket opens' }]);
  assert.equal(sister.past, true);
  assert.equal(sister.resolved.how, 'learned');
  // The same truth twice is ignored; a taken or reused id becomes the next free one, never below a deleted id.
  assert.deepEqual(view.truths.map(item => item.id), ['T01', 'T02', 'T03', 'T09']);
  assert.equal(projectNotebook(stored(), [{ ...replies[2], ops: [{ ...replies[2].ops[2], id: 'T3' }] }], { cap: 4, nextId: 6 }).truths.at(-1).id, 'T07');
  assert.equal(nextTruthId([truth('TInfinity', 'x'), truth('T9007199254740993', 'y'), truth('T01', 'z')]).id, 'T02');
  assert.equal(nextTruthId([truth('T01', 'z')], 4).id, 'T05');
  // A reply the author already took in is not applied twice.
  assert.equal(projectNotebook(stored(), replies, { cap: 3, absorbed: replies.map(r => r.key) }).truths.find(item => item.id === 'T02').past, false);
  assert.deepEqual(hiddenNames('Mira, Old Tomas and the reader; no one'), ['Mira', 'Old Tomas', 'the reader']);
  // Reasons and asides are not names, and a unique part of a name is enough, as in the original.
  assert.deepEqual(hiddenNames('Ari, who was away, and the reader'), ['Ari', 'the reader']);
  assert.deepEqual(hiddenNames('Ari (asleep), Tomas - because he left'), ['Ari', 'Tomas']);
  const named = projectNotebook([truth('T01', 'A', { hiddenFrom: 'Old Tomas, Ari, the reader' })], [{ key: 'n' + '9'.repeat(16), index: 0, ops: parseNotebookReply(update('Learned T1: Tomas, Ari (she read the letter), reader')).ops }], { cap: 3 });
  assert.equal(named.truths[0].past, true);
  const ambiguous = projectNotebook([truth('T01', 'A', { hiddenFrom: 'Old Tomas, Young Tomas' })], [{ key: 'n' + '8'.repeat(16), index: 0, ops: parseNotebookReply(update('Learned T1: Tomas')).ops }], { cap: 3 });
  assert.equal(ambiguous.truths[0].hiddenFrom, 'Old Tomas, Young Tomas');
  // A clue for a truth added in the same reply belongs to that new truth.
  const fresh = projectNotebook([], [{ key: 'n' + '7'.repeat(16), index: 2, ops: parseNotebookReply(update('Clue T2: a print in the mud\nTruth+: T02 The well is poisoned.\nHidden from: the village')).ops }], { cap: 3 });
  assert.deepEqual(fresh.truths.map(t => [t.id, t.clues.map(c => c.text)]), [['T02', ['a print in the mud']]]);
});

test('The AI receives live truths only, in the original Author_Notebook form, bounded in size', () => {
  const list = [...stored(), truth('T04', 'Filed one.', { past: true, resolved: { how: 'user', note: '', at: 3 } }), truth('T05', 'x'.repeat(5000), { clues: Array.from({ length: 12 }, (_, i) => ({ turn: i, text: 'clue ' + i })) })];
  const prompt = notebookPrompt(list, { cap: 5, nextId: 6 });
  assert.match(prompt, /^<Author_Notebook>\n[\s\S]*\nT01\nTruth: The ferryman killed the clerk\.\nHidden from: Ari, the reader\n\nT02/);
  assert.match(prompt, /Live truths: 4 of 5\. Next id: T07\.\n[\s\S]*\n<\/Author_Notebook>$/);
  assert.match(prompt, /<!--<Notebook_Update>\nClue T01: /);
  assert.match(prompt, /Truth-: T01 player, offscreen or out/);
  assert.match(prompt, /\nTruth\+: T07 what is actually true[\s\S]*only while fewer than 5 are live/);
  assert.doesNotMatch(prompt, /Filed one|clue 3\b/);
  assert.match(prompt, /- reply 11: clue 11/);
  assert.ok(prompt.length < 9000);
  assert.match(notebookPrompt(stored(), { cap: 3 }), /No Truth\+ now: 3 are live and the limit is 3\./);
  assert.match(notebookPrompt(stored(), { cap: 1 }), /3 are live and the limit is 1\./);
  assert.doesNotMatch(notebookPrompt(stored(), { cap: 3 }), /\nTruth\+:/);
});

function host(values) {
  const map = new Map(), slot = [], events = new Map();
  const on = (key, fn) => events.set(key, [...(events.get(key) || []), fn]);
  const types = ['GENERATION_STARTED', 'CHAT_COMPLETION_SETTINGS_READY', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED'];
  const ctx = { chat: [], scope: 'A', eventTypes: Object.fromEntries(types.map(key => [key, key])), setExtensionPrompt(...args) { slot.push(args); },
    eventSource: { on, off(key, fn) { events.set(key, events.get(key).filter(item => item !== fn)); } } };
  let release = true;
  const config = { getContext: () => ctx, currentScope: () => ctx.scope, storage: { getItem: key => map.get(key) ?? null }, isReleaseSelected: async () => release };
  map.set('A', JSON.stringify({ values }));
  const emit = async (event, ...args) => { for (const fn of events.get(event) ?? []) await fn(...args); };
  return { ctx, map, slot, events, config, emit, setRelease: value => { release = value; } };
}

test('Tracking gives each story reply the notebook, respects swipes, and stays off until turned on', async () => {
  const values = { 'notebook.tracking': false, 'notebook.maxTruths': 3, 'demo.notebook': stored(), 'notebook.absorbed': [], 'notebook.nextId': 0 };
  const f = host(values);
  const notebook = attachNotebook(f.config);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.equal(f.slot.length, 0);
  f.map.set('A', JSON.stringify({ values: { ...values, 'notebook.tracking': true } }));
  await f.emit('GENERATION_STARTED', 'normal', {}, true);
  await f.emit('GENERATION_STARTED', 'quiet', {}, false);
  await f.emit('GENERATION_STARTED', 'normal', { quiet_prompt: 'x' }, false);
  f.setRelease(false); await f.emit('GENERATION_STARTED', 'normal', {}, false); f.setRelease(true);
  assert.equal(f.slot.length, 0);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  let [key, text, position, depth, scan] = f.slot.at(-1);
  assert.deepEqual([key, position, depth, scan], ['radiance-within:author-notebook', 1, 0, false]);
  assert.match(text, /<Author_Notebook>[\s\S]*Live truths: 3 of 3/);
  assert.equal(await f.slot.at(-1)[6](), true);
  await f.emit('CHAT_COMPLETION_SETTINGS_READY', { messages: [] });
  assert.equal(f.slot.at(-1)[1], '');
  // A reply files T1 and adds T4; the next reply sees it.
  f.ctx.chat.push({ is_user: true, mes: 'I show Mira the ledger.' }, { is_user: false, send_date: 'd1', swipe_id: 0, mes: update('Truth-: T1 player Ari confronted him\nTruth+: T4 The harbour master forged the tide tables.\nHidden from: Ari') });
  assert.deepEqual(notebook.read().replies.map(r => [r.index, r.ops.length]), [[1, 2]]);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  text = f.slot.at(-1)[1];
  assert.match(text, /T04\nTruth: The harbour master forged the tide tables\./);
  // What came out is named once more as out, so the story plays it on and never hides it again.
  assert.match(text, /Out already[^\n]*\n- T01, reply 2, worked out by \{\{user\}\}: The ferryman killed the clerk\. \(Ari confronted him\)/);
  assert.doesNotMatch(text, /T01\nTruth/);
  // A swipe replaces that reply, so the notebook it gets is the one before it.
  await f.emit('GENERATION_STARTED', 'swipe', {}, false);
  text = f.slot.at(-1)[1];
  assert.match(text, /T01\nTruth: The ferryman killed the clerk/);
  assert.doesNotMatch(text, /harbour master/);
  // Another swipe version gives another key; an edit of the update counts as written.
  const first = notebook.read().replies[0].key;
  f.ctx.chat[1] = { ...f.ctx.chat[1], swipe_id: 1, send_date: 'd2' };
  assert.notEqual(notebook.read().replies[0].key, first);
  assert.equal(notebookReplyKey(f.ctx.chat[1], 'x'), notebookReplyKey({ ...f.ctx.chat[1] }, 'x'));
  // Turning tracking off clears the slot when the workspace saves.
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  f.map.set('A', JSON.stringify({ values }));
  notebook.refresh();
  assert.equal(f.slot.at(-1)[1], '');
  notebook.dispose();
  assert.ok([...f.events.values()].every(list => !list.length));
  // The reader caches by message and text.
  const read = createNotebookReader(), chat = [{ is_user: false, mes: update('Clue T1: a coin') }, { is_user: true, mes: update('Clue T1: from the user') }, { is_user: false, is_system: true, extra: { type: 'comment' }, mes: update('Clue T1: system') }];
  assert.deepEqual(read(chat).map(r => r.index), [0]);
  chat[0].mes = 'No update now.';
  assert.deepEqual(read(chat), []);
});

const ui = (values, replies) => {
  const state = { nativeMode: !!replies, host: replies ? { notebook: { replies } } : null, subtabs: {}, values: { ...storyDefaults, 'demo.notebook': stored(), ...values } };
  const toasts = [], modals = [];
  const api = { state, toast: text => toasts.push(text), modal: options => modals.push(options), closeModal() {}, changed() {}, render() {} };
  return { state, api, toasts, modals };
};

test('The page shows story changes, and the author’s first change takes them in once', async () => {
  const replies = [{ key: 'n' + 'd'.repeat(16), index: 8, ops: parseNotebookReply(update('Truth-: T3 offscreen The keeper left the island\nTruth+: The tide tables are forged.\nHidden from: Ari')).ops }];
  const { state, api, toasts, modals } = ui({ 'notebook.tracking': true }, replies);
  let html = renderStory('notebook', state);
  assert.match(html, /Added by the story · reply 9/);
  assert.match(html, /Filed away · 1/);
  assert.match(html, /The story keeps 3 of 3 live\. The last change was in reply 9\./);
  state.subtabs.notebook = 'past';
  // What was settled off screen was never on the page, so it stays covered until you ask for it.
  html = renderStory('notebook', state);
  assert.match(html, /Settled off screen/);
  assert.doesNotMatch(html, /keeper left the island|lighthouse is empty/);
  const button = /data-action="story:truth-show" data-id="(T03)" data-mark="([^"]+)"/.exec(html);
  handleStoryAction('story:truth-show-confirm', { dataset: { id: button[1], mark: button[2] } }, api);
  assert.match(renderStory('notebook', state), /Resolved off screen in reply 9\. The keeper left the island/);
  // Looking at a truth takes nothing in.
  assert.deepEqual([state.values['notebook.absorbed'], state.values['demo.notebook'].length], [[], 3]);
  // Filing T01 by hand takes in the reply, so it is not applied again.
  handleStoryAction('story:truth-reveal', { dataset: { id: 'T01' } }, api);
  assert.deepEqual(state.values['notebook.absorbed'], [replies[0].key]);
  assert.deepEqual(state.values['demo.notebook'].map(t => [t.id, t.past, t.resolved?.how ?? null]), [['T01', true, 'user'], ['T02', false, null], ['T03', true, 'offscreen'], ['T04', false, null]]);
  assert.equal(state.values['notebook.nextId'], 4);
  html = renderStory('notebook', state);
  assert.match(html, /Filed away · 2/);
  // Switching it off keeps what the story did; the limit select clamps and keeps truths.
  switchSystem(state, 'notebook', false);
  assert.equal(state.values['notebook.tracking'], false);
  assert.equal(state.values['demo.notebook'].length, 4);
  handleStoryChange({ target: { matches: selector => selector === '[data-notebook-cap]', value: '1' } }, api);
  assert.equal(state.values['notebook.maxTruths'], 1);
  handleStoryAction('story:truth-new', { dataset: {} }, api);
  assert.match(toasts.at(-1), /live truth limit is full/);
  assert.equal(modals.length, 0);
  handleStoryAction('story:notebook-prompt', { dataset: {} }, api);
  assert.match(modals.at(-1).body, /&lt;Author_Notebook&gt;/);
});

test('Stored notebook fields are validated, and imported ids cannot overwrite a truth', () => {
  const good = validateValues({ ...storyDefaults, 'demo.notebook': [truth('T01', 'A', { past: true, origin: 'story', addedAt: 4, resolved: { how: 'offscreen', note: 'Told in the square.', at: 9 } })], 'notebook.absorbed': ['n' + 'e'.repeat(16)], 'notebook.nextId': 7, 'notebook.tracking': true });
  assert.deepEqual(good['demo.notebook'][0].resolved, { how: 'offscreen', note: 'Told in the square.', at: 9 });
  assert.equal(good['notebook.nextId'], 7);
  assert.equal(good['notebook.tracking'], true);
  assert.throws(() => validateValues({ ...storyDefaults, 'demo.notebook': [truth('T01', 'A', { origin: 'model' })] }), /origin/);
  assert.throws(() => validateValues({ ...storyDefaults, 'demo.notebook': [truth('T01', 'A', { past: true, resolved: { how: 'magic' } })] }), /resolved/);
  assert.throws(() => validateValues({ ...storyDefaults, 'notebook.nextId': -1 }), /nextId/);
  const loose = validateValues({ ...storyDefaults, 'notebook.absorbed': ['bad', 'n' + 'f'.repeat(16)], 'notebook.nextId': 1.5 }, { strict: false });
  assert.deepEqual([loose['notebook.absorbed'], loose['notebook.nextId']], [['n' + 'f'.repeat(16)], 0]);
  // An imported odd id never steers a new truth onto an existing one, and an edit keeps its place.
  const { state, api } = ui({ 'demo.notebook': [truth('TInfinity', 'Imported'), truth('T01', 'First')], 'notebook.maxTruths': 5 });
  const form = { querySelector: selector => selector === '[data-truth-id]' ? { dataset: { truthId: '' } } : { value: 'A brand new truth' } };
  handleStoryAction('story:truth-save', { closest: () => form, dataset: {} }, api);
  assert.deepEqual(state.values['demo.notebook'].map(t => t.id), ['TInfinity', 'T01', 'T02']);
  const edit = { querySelector: selector => selector === '[data-truth-id]' ? { dataset: { truthId: 'TInfinity' } } : { value: 'Edited' } };
  handleStoryAction('story:truth-save', { closest: () => edit, dataset: {} }, api);
  assert.deepEqual(state.values['demo.notebook'].map(t => [t.id, t.truth]), [['TInfinity', 'Edited'], ['T01', 'First'], ['T02', 'A brand new truth']]);
});

test('Reply keys survive a reload, Continue keeps its update, and odd placements or huge replies stay safe', () => {
  // A fresh reply holds Date objects; the saved chat holds ISO strings. Deleting another swipe shifts swipe_id.
  const started = new Date('2026-12-06T05:23:01Z');
  const live = { is_user: false, send_date: 'December 6, 2026 6:23am', swipe_id: 2, swipe_info: [{}, {}, { send_date: 'December 6, 2026 6:23am', gen_started: started }], gen_started: started };
  const saved = JSON.parse(JSON.stringify(live));
  assert.equal(notebookReplyKey(live, 'x'), notebookReplyKey(saved, 'x'));
  assert.equal(notebookReplyKey({ ...saved, swipe_id: 1, swipe_info: [{}, saved.swipe_info[2]] }, 'x'), notebookReplyKey(saved, 'x'));
  assert.notEqual(notebookReplyKey(saved, 'x'), notebookReplyKey(saved, 'y'));
  // Continue writes more prose after the hidden block; the update still counts and the prose stays readable.
  const continued = update('Truth-: T1 player Ari confronted him') + ' She turns to the window and waits.';
  assert.equal(parseNotebookReply(continued).ops[0].how, 'player');
  assert.equal(withoutNotebookTail(continued).replace(/\s+/g, ' '), 'Mira slams the ledger shut at North Gate. "Fine. The ferryman did it." She turns to the window and waits.');
  // The original suite's place, inside the final HUD envelope, is read too, and the HUD row still counts.
  const inside = 'Mira slams the ledger shut at North Gate.\n<Blocks>\n<Notebook_Update>\nClue T1: a torn page\n</Notebook_Update>\n<World_Update>["' + 'a'.repeat(32) + '",[["location","North Gate","Mira slams the ledger shut at North Gate."]]]</World_Update>\n</Blocks>';
  assert.equal(parseNotebookReply(inside).ops[0].text, 'a torn page');
  assert.equal(readEnvelope({ is_user: false, mes: inside })?.observations[0].value, 'North Gate');
  // A removed block leaves a line break, so no HUD quote can join text across it.
  const split = 'The travelers reach <!--<Notebook_Update>\nClue T1: x marks it\n</Notebook_Update>-->North Gate.\n<Blocks>\n<World_Update>["' + 'b'.repeat(32) + '",[["location","North Gate","The travelers reach North Gate."]]]</World_Update>\n</Blocks>';
  assert.equal(readEnvelope({ is_user: false, mes: split }), null);
  // Large or hostile text returns quickly.
  for (const text of ['Story' + ' '.repeat(99000) + 'x\n<Notebook_Update>\nClue T1: abc\n</Notebook_Update>', '<Notebook_Update>'.repeat(5000) + '</Notebook_Update>', ('<!--<Notebook>' + 'x'.repeat(10)).repeat(5000) + '</Notebook>']) {
    const begin = performance.now();
    parseNotebookReply(text); withoutNotebookTail(text);
    assert.ok(performance.now() - begin < 250, 'slow parse');
  }
});

const one = (lines, index = 0, key = '1') => { const parsed = parseNotebookReply(update(lines)); return { key: 'n' + key.repeat(16), index, ops: parsed?.ops ?? [], dropped: parsed?.dropped ?? 0 }; };

test('While nothing is live the story is asked to open the notebook, and a running one is asked what changed', () => {
  const setup = notebookPrompt([], { cap: 3, user: 'Subaru', seeds: true });
  assert.match(setup, /It is empty, so write two or three truths in this reply, built from the setting, the characters and their lore/);
  assert.match(setup, /from T01 on, one below the other/);
  assert.match(setup, /<!--<Notebook_Update>\nTruth\+: T01 what is actually true/);
  assert.doesNotMatch(setup, /Clue T|Learned T|Truth-|most replies need none|\{\{user\}\}/);
  assert.match(setup, /Something still to come belongs in Seeds_Update, not here\./);
  assert.match(notebookPrompt([], { cap: 1 }), /write one truth in this reply/);
  assert.match(notebookPrompt([], { cap: 10 }), /write two to 10 truths in this reply/);
  assert.match(notebookPrompt([], { cap: 3 }), /Something still to come is not one\./);
  // Once everything came out, new ones are asked for, and the old ones are named as out.
  const out = notebookPrompt([truth('T01', 'The keeper forged the seal.', { past: true, resolved: { how: 'out', note: 'She confessed', at: 40 } }), truth('T02', 'A private one.', { past: true, resolved: { how: 'user', note: '', at: 41 } })], { cap: 2, nextId: 2, latest: 50 });
  assert.match(out, /No truth is live now, so write one or two truths in this reply/);
  assert.match(out, /- T01, reply 40, came out in the story: The keeper forged the seal\. \(She confessed\)/);
  assert.doesNotMatch(out, /A private one/);
  assert.doesNotMatch(notebookPrompt([truth('T01', 'The keeper forged the seal.', { past: true, resolved: { how: 'out', note: '', at: 40 } })], { cap: 2, latest: 400 }), /keeper forged/);
  const running = notebookPrompt(stored(), { cap: 4, user: 'Subaru' });
  assert.match(running, /Every reply, check: did the story show a clue/);
  assert.doesNotMatch(running, /It is empty|write two or three/);
  // The player reads the thoughts and World State, so a hidden truth stays out of them.
  assert.match(running, /none of them gives it away/);
  // Ten long truths stay within bounds: the later ones are told in short.
  const long = Array.from({ length: 10 }, (_, i) => truth('T0' + (i + 1), 'w'.repeat(1200) + i, { when: 'x'.repeat(600), changes: 'y'.repeat(600), clueIdeas: 'z'.repeat(600), clues: Array.from({ length: 9 }, (_, n) => ({ turn: n, text: 'c'.repeat(290) + n })) }));
  const big = notebookPrompt(long, { cap: 10 });
  assert.ok(big.length < 19000, String(big.length));
  for (const item of long) assert.ok(big.includes(`\n${item.id}\nTruth: `), item.id);
});

test('The story may write its lines in the ways replies really do', () => {
  const read = lines => parseNotebookReply(update(lines));
  // Everything of a new truth on one line, as the other blocks are written.
  assert.deepEqual(read('Truth+: T4 The seal is forged. | Hidden from: Ari, the reader | Comes out when: the almanac is checked | What it changes: the route | Clue ideas: a smudge').ops,
    [{ op: 'add', id: 'T4', truth: 'The seal is forged.', hiddenFrom: 'Ari, the reader', when: 'the almanac is checked', changes: 'the route', clueIdeas: 'a smudge' }]);
  // The id first, other dashes, full-width marks, markdown, numbers and wrapped lines.
  assert.deepEqual(read('T1.Clue: a wet print').ops, [{ op: 'clue', id: 'T1', text: 'a wet print' }]);
  assert.deepEqual(read('**Clue: T01** a wet print\n2. Learned [T2]: Mira (she read it)\nTruth–: T3 | offscreen | The keeper told the council').ops,
    [{ op: 'clue', id: 'T1', text: 'a wet print' }, { op: 'learned', id: 'T2', names: ['Mira'] }, { op: 'resolve', id: 'T3', how: 'offscreen', note: 'The keeper told the council' }]);
  assert.deepEqual(read('Clue T1：a wet print').ops, [{ op: 'clue', id: 'T1', text: 'a wet print' }]);
  assert.deepEqual(read('Truth- T1: out (She confessed in the square)').ops, [{ op: 'resolve', id: 'T1', how: 'out', note: 'She confessed in the square' }]);
  assert.deepEqual(read('Clue T1:\na wet print').ops, [{ op: 'clue', id: 'T1', text: 'a wet print' }]);
  const wrapped = read('Truth+: T4\nTruth: The seal is forged\nby the harbour master.\nHidden from: Ari\nClue ideas:\n- a smudge\n- a missing stamp\nWhat it changes: the route').ops[0];
  assert.deepEqual([wrapped.truth, wrapped.clueIdeas, wrapped.changes], ['The seal is forged by the harbour master.', 'a smudge; a missing stamp', 'the route']);
  // Several new truths, and the notebook's own lines copied back, which are not the story's to write.
  assert.deepEqual(read('Truth+: T1 One is so.\nHidden from: Ari\nClues planted:\n- reply 3: a coin\nTruth+: T2 Two is so.\nHidden from: Ari\n\nLive truths: 2 of 3. Next id: T3.').ops.map(op => [op.id, op.truth, op.clueIdeas]), [['T1', 'One is so.', ''], ['T2', 'Two is so.', '']]);
  // Nothing to say, and the example copied, change nothing and are no mistake.
  for (const none of ['No changes', 'None.', '[change lines]', 'No new clues this reply.', 'Clue T1: none', 'Clue T1: the small thing this reply showed', 'Learned T1: no one', 'Truth-: T1 player, offscreen or out (how it came out)'])
    assert.equal(read(none), null, none);
  // What cannot be read is counted: a line without a truth, an edit of one, loose words.
  assert.deepEqual([read('Clue: a wet print'), read('T1\nHidden from: Mira'), read('T1: the ferryman trembles'), read('Mira looks nervous')].map(item => [item.ops.length, item.dropped]), [[0, 1], [0, 1], [0, 1], [0, 1]]);
  // A setup block may put the id and the truth on one line.
  assert.deepEqual(parseNotebookReply('Story.\n<!--<Notebook>\nT1: The well is poisoned.\nHidden from: the village\n</Notebook>-->').ops.map(op => [op.id, op.truth, op.hiddenFrom]), [['T1', 'The well is poisoned.', 'the village']]);
});

test('Who found out is matched by name, your character’s finds are the reader’s too, and copies are no new truths', () => {
  const learned = (hiddenFrom, lines, user = 'Subaru') => projectNotebook([truth('T01', 'A', { hiddenFrom })], [one(lines)], { cap: 3, playerNames: [user] }).truths[0];
  assert.equal(learned('Subaru, Rem, the reader', 'Learned T1: Subaru').hiddenFrom, 'Rem');
  assert.equal(learned('Natsuki Subaru, the reader', 'Learned T1: Subaru').resolved.how, 'learned');
  assert.equal(learned('Subaru, the reader', 'Learned T1: the player').past, true);
  assert.equal(learned('Rem, Ram, the reader', 'Learned T1: Rem found the letter in the drawer').hiddenFrom, 'Ram, the reader');
  assert.equal(learned('Lady Crusch Karsten, the reader', 'Learned T1: Crusch').hiddenFrom, 'the reader');
  assert.equal(learned('Mira, the reader', 'Learned T1: Mira’s sister').hiddenFrom, 'Mira, the reader');
  assert.equal(learned('Mira’s sister, the reader', 'Learned T1: Mira').hiddenFrom, 'Mira’s sister, the reader');
  assert.equal(learned('Mira, Ari, the reader', 'Learned T1: everyone').past, true);
  // A truth without a Hidden from line is hidden from your character and the reader.
  assert.equal(projectNotebook([], [one('Truth+: T1 The well is poisoned by the miller.')], { cap: 3, playerNames: ['Subaru'] }).truths[0].hiddenFrom, 'Subaru, the reader');
  assert.equal(projectNotebook(stored(), [one('Truth-: T1 Ari worked it out from the ledger')], { cap: 3, playerNames: ['Ari'] }).truths[0].resolved.how, 'player');
  // The notebook copied back, cut short or in other words adds nothing; a new truth under a used id gets its own.
  const long = 'The harbour master has forged the tide tables for years to hide the smugglers’ night landings from the crown.';
  const copies = projectNotebook([truth('T01', long)], [one(`Truth+: T1 ${long.slice(0, 60)}…\nHidden from: Ari\nTruth+: T2 For years the harbour master has forged tide tables to hide the smugglers’ night landings from the crown.\nHidden from: Ari\nTruth+: T1 The lighthouse keeper is the missing heir to the old throne.\nHidden from: Ari`)], { cap: 5 });
  assert.deepEqual(copies.truths.map(item => item.id), ['T01', 'T02']);
  assert.match(copies.truths[1].truth, /missing heir/);
  // Lines about a truth that is not there are counted, and a huge id does not run the numbers away.
  const odd = projectNotebook(stored(), [one('Clue T9: a coin\nTruth+: T999999 The mayor is in debt to the guild.\nHidden from: Ari')], { cap: 5 });
  assert.deepEqual([odd.dropped, odd.truths.at(-1).id], [1, 'T04']);
});

test('A swipe after an own edit counts as the story now stands, and opened truths never open another', () => {
  const first = { ...one('Truth+: T1 The well is poisoned by the miller.\nHidden from: Subaru, the reader', 4, 'a') };
  const host = { user: 'Subaru', replies: [first], latest: 5 };
  const state = { nativeMode: true, host: { notebook: host }, subtabs: {}, values: { ...storyDefaults, 'demo.notebook': [], 'demo.notebookOpened': [] } };
  const toasts = [], api = { state, toast: text => toasts.push(text), modal() {}, closeModal() {}, changed() {}, render() {} };
  const button = (action, html) => { const match = new RegExp(`data-action="story:${action}" data-id="([^"]+)" data-mark="([^"]+)"`).exec(html); return { dataset: { id: match[1], mark: match[2] } }; };
  let html = renderStory('notebook', state);
  assert.doesNotMatch(html, /miller/);
  const covered = button('truth-show', html);
  handleStoryAction('story:truth-show-confirm', covered, api);
  assert.match(renderStory('notebook', state), /poisoned by the miller/);
  assert.deepEqual(state.values['demo.notebook'], []);
  // The reply is swiped: its first truth is now another one, and that stays covered.
  host.replies = [{ ...one('Truth+: T1 The priest is the miller’s brother.\nHidden from: Subaru, the reader', 4, 'b') }];
  html = renderStory('notebook', state);
  assert.doesNotMatch(html, /priest/);
  handleStoryAction('story:truth-delete-confirm', covered, api);
  assert.match(toasts.at(-1), /has changed in the story/);
  assert.equal(state.values['demo.notebook'].length, 0);
  // An own edit takes the reply in. What its next version reports still counts, once.
  handleStoryAction('story:truth-show-confirm', button('truth-show', html), api);
  handleStoryAction('story:truth-reveal', button('truth-reveal', renderStory('notebook', state)), api);
  assert.deepEqual(state.values['notebook.absorbed'], ['n' + 'b'.repeat(16)]);
  host.replies = [];
  assert.match(renderStory('notebook', state), /No truth is live, so the next story reply is asked to write two or three\./);
  host.replies = [{ ...one('Truth+: T2 The bell was never cast.\nHidden from: Subaru, the reader', 4, 'c') }];
  assert.match(renderStory('notebook', state), /Active · 1/);
  // A card drawn before the story filed its truth away does not undo how it came out.
  handleStoryAction('story:truth-show-confirm', button('truth-show', renderStory('notebook', state)), api);
  const stale = button('truth-reveal', renderStory('notebook', state));
  host.replies.push({ ...one('Truth-: T2 player (Subaru climbed the tower)', 6, 'd') });
  handleStoryAction('story:truth-reveal', stale, api);
  assert.match(toasts.at(-1), /has changed in the story/);
  assert.equal(projectNotebook(state.values['demo.notebook'], host.replies, { absorbed: state.values['notebook.absorbed'] }).truths.at(-1).resolved.how, 'player');
  // One everybody learned is hidden again when you make it live again.
  host.replies = [{ ...one('Learned T1: everyone', 8, 'e') }];
  state.values['demo.notebook'] = [truth('T01', 'The well is dry.', { hiddenFrom: 'Rem' })];
  state.subtabs.notebook = 'past';
  handleStoryAction('story:truth-activate', button('truth-activate', renderStory('notebook', state)), api);
  assert.equal(state.values['demo.notebook'][0].hiddenFrom, 'Subaru, the reader');
  // Whoever the story let in on it while the editor was open stays in on it.
  state.values['demo.notebook'] = [truth('T01', 'The well is dry.', { hiddenFrom: 'Subaru, Rem, the reader' })];
  host.replies = [{ ...one('Learned T1: Rem', 10, 'f') }];
  const form = typed => ({ querySelector: selector => selector === '[data-truth-id]' ? { dataset: { truthId: 'T01', hidden: 'Subaru, Rem, the reader' } } : { value: /hiddenFrom/.test(selector) ? typed : 'The well is dry.' } });
  handleStoryAction('story:truth-save', { closest: () => form('Subaru, Rem, the reader'), dataset: {} }, api);
  assert.equal(state.values['demo.notebook'][0].hiddenFrom, 'Subaru, the reader');
  handleStoryAction('story:truth-save', { closest: () => form('Beatrice'), dataset: {} }, api);
  assert.equal(state.values['demo.notebook'][0].hiddenFrom, 'Beatrice');
  // Saved and read back: marks survive, anything else is cleaned.
  const clean = validateValues({ ...state.values, 'demo.notebookOpened': [...state.values['demo.notebookOpened'], 'nonsense'], 'notebook.absorbed': ['x', 'n' + 'b'.repeat(16)] }, { strict: false });
  assert.deepEqual([clean['notebook.absorbed'], clean['demo.notebookOpened'].includes('nonsense')], [['n' + 'b'.repeat(16)], false]);
  assert.ok(clean['demo.notebookOpened'].length >= 1);
});

test('A line that says a truth is still hidden never files it, and nobody learns by a guess', () => {
  const after = (hiddenFrom, lines, user = 'Subaru') => projectNotebook([truth('T01', 'A', { hiddenFrom }), truth('T02', 'B')], [one(lines)], { cap: 3, playerNames: [user] }).truths[0];
  for (const line of ['Truth-: T1 none', 'Truth-: T1 no', 'Truth-: T1 not yet', 'Truth-: T1 n/a', 'Truth-: T1 (none)', 'Truth-: T1 still hidden, nobody asked', 'Truth-: none', 'Truth-: T1 player, offscreen or out', 'Truth-: T1 player, offscreen, or out', 'Truth-: T1 (how it came out)', 'Learned T1: Subaru suspects', 'Learned T1: Subaru did not learn it', 'Learned T1: none yet', 'Clue T1: none yet', 'Learned T1: everyone except the reader’s friend'])
    assert.deepEqual([after('Subaru, the reader', line).past, after('Subaru, the reader', line).hiddenFrom, after('Subaru, the reader', line).clues.length], [false, 'Subaru, the reader', 0], line);
  assert.equal(after('Subaru, the reader', 'Truth-: T1 No one could deny it: she confessed').past, true);
  assert.equal(after('Mira, Ari, the reader', 'Learned T1: everyone except Mira').hiddenFrom, 'Mira');
  assert.equal(after('Mira, Ari, the reader', 'Learned T1: all but the reader').hiddenFrom, 'the reader');
  // Lists of names in other languages, in quotes, or one below the other are told apart.
  assert.deepEqual(hiddenNames('米拉、读者'), ['米拉', '读者']);
  assert.deepEqual(hiddenNames('Mira und der Leser'), ['Mira', 'der Leser']);
  assert.deepEqual(hiddenNames('"Ari", “the reader”'), ['Ari', 'the reader']);
  assert.deepEqual(hiddenNames('{{user}}, the reader'), ['{{user}}', 'the reader']);
  assert.match(notebookPrompt([truth('T01', 'A', { hiddenFrom: '{{user}}, the reader' })], { user: 'Kai' }), /Hidden from: Kai, the reader/);
  assert.equal(parseNotebookReply(update('Truth+: T1 The seal is forged.\nHidden from:\n- Mira\n- Old Tomas\n- the reader\nKnown by: Rem\nComes out when: he reads it')).ops[0].hiddenFrom, 'Mira, Old Tomas, the reader');
  assert.equal(after('Mira the reader Old Tomas', 'Learned T1: Mira').past, false);
  // How it came out says more than that everyone on the list knows now.
  assert.deepEqual(after('Subaru, the reader', 'Learned T1: Subaru, the reader\nTruth-: T1 player (Subaru read the letter)').resolved, { how: 'player', note: 'Subaru read the letter', at: 1 });
  // A name that starts the note is not yet your character's doing.
  assert.equal(after('Hope, the reader', 'Truth-: T1 Hope faded when the guards found the body', 'Hope').resolved.how, 'out');
  // Quoted, slanted and headed lines, other hyphens, both ids at once, and a clue over two lines.
  assert.deepEqual(parseNotebookReply(update('> _Clue T1: a coin_\n### Truth+: T4 The seal is forged.\n#### Hidden from: Ari\n*What it changes: the route*')).ops, [{ op: 'clue', id: 'T1', text: 'a coin' }, { op: 'add', id: 'T4', truth: 'The seal is forged.', hiddenFrom: 'Ari', when: '', changes: 'the route', clueIdeas: '' }]);
  assert.equal(parseNotebookReply(update('Truth‑: T1 out')).ops[0].op, 'resolve');
  assert.deepEqual(parseNotebookReply(update('Clue T1, T2: a coin with\nthe old crest\nTruth T3: The mayor owes the guild.\nHidden from: Ari')).ops.map(op => [op.op, op.id, op.text ?? op.truth]), [['clue', 'T1', 'a coin with'], ['clue', 'T2', 'a coin with the old crest'], ['add', 'T3', 'The mayor owes the guild.']]);
  assert.match(parseNotebookReply(update('Truth+: T1 The seal is forged.\nClues were left by her mother.\nHidden from: Ari')).ops[0].truth, /Clues were left by her mother/);
  // Two truths that only read alike are both kept.
  const spy = name => `${name} is secretly working for the Crown and reports to Captain Rask every single week.`;
  assert.equal(projectNotebook([truth('T01', spy('Mira'))], [one(`Truth+: T2 ${spy('Tomas')}\nHidden from: Ari`)], { cap: 3 }).truths.length, 2);
  assert.equal(projectNotebook([truth('T01', 'The old king was poisoned at the winter feast by his cook.')], [one('Truth+: T2 The old king was never poisoned at the winter feast by his cook.\nHidden from: Ari')], { cap: 3 }).truths.length, 2);
  // Many replies in a full notebook stay quick.
  const many = Array.from({ length: 2000 }, (_, i) => ({ ...one(`Truth+: T${i + 9} Secret ${i} ${'about the harbour master and his forged tide tables '.repeat(3)}\nHidden from: Ari`, i), key: 'n' + String(i).padStart(16, '0') }));
  const begin = performance.now();
  projectNotebook(stored(), many, { cap: 3 });
  assert.ok(performance.now() - begin < 1000, 'slow notebook');
});

test('A Continue after an own edit adds what it reports, and older replies stay as they were read then', () => {
  const message = { is_user: false, send_date: 'd1', gen_started: 's1', swipe_id: 0, mes: update('Clue T1: a wet print') };
  const read = createNotebookReader(), taken = read([message]);
  assert.equal(taken.length, 1);
  const longer = { ...message, mes: message.mes + '\nShe goes on.\n<!--<Notebook_Update>\nTruth-: T2 player (Ari asked her)\n</Notebook_Update>-->' };
  const now = read([longer]);
  assert.deepEqual(now.map(reply => reply.key === taken[0].key), [true, false]);
  const view = projectNotebook(stored(), now, { cap: 3, absorbed: [taken[0].key] });
  assert.deepEqual([view.truths[0].clues.length, view.truths[1].past], [0, true]);
  // One key for both blocks, as an earlier version stored it, still counts as taken in.
  assert.ok(now.every(reply => reply.whole === now[0].whole && reply.whole !== reply.key));
  assert.equal(projectNotebook(stored(), now, { cap: 3, absorbed: [now[0].whole] }).truths[1].past, false);
  // A reply before the last one taken in was there at that edit, even if its lines could not be read then.
  const old = [one('Truth-: T1 out', 3, '3'), one('Clue T2: a coin', 5, '5'), one('Clue T3: a feather', 7, '7')];
  const later = projectNotebook(stored(), old, { cap: 3, absorbed: [old[1].key] });
  assert.deepEqual(later.truths.map(item => [item.past, item.clues.length]), [[false, 0], [false, 0], [false, 1]]);
});

test('Hidden truths stay out of the thoughts and out of what a summary extension sends', async () => {
  const blocks = [{ id: 'chatter', tag: 'NPC_Inner_Chatter', custom: false }];
  assert.match(panelPrompt(blocks, { user: 'Subaru', notebook: true }), /never let one tell a truth the Author's Notebook still hides/);
  assert.doesNotMatch(panelPrompt(blocks, { user: 'Subaru' }), /Notebook/);
  const events = new Map(), types = { CHAT_COMPLETION_PROMPT_READY: 'ready', GENERATE_AFTER_COMBINE_PROMPTS: 'combined', GENERATION_STARTED: 'started', GENERATION_ENDED: 'ended' };
  let active = true;
  const dispose = attachSecretFilter({ getContext: () => ({ eventTypes: types, eventSource: { on: (key, fn) => events.set(key, fn), off: key => events.delete(key) } }), isActive: async () => active });
  const reply = 'Rem smiles.\n<!--\n<Notebook_Update>\nTruth+: T1 Rem suspects him.\nHidden from: Subaru\n</Notebook_Update>\n<Seeds_Update>\nPlanted: S1 | threat | an ambush\n</Seeds_Update>\n<Bonds_Update>\nRem.Trust: +1 (tea)\n</Bonds_Update>\n-->';
  const summary = { chat: [{ role: 'system', content: 'Summarize.' }, { role: 'user', content: `Subaru: Hello.\nRem: ${reply}\nSubaru: Bye.` }], dryRun: false };
  await events.get('ready')(summary);
  assert.doesNotMatch(summary.chat[1].content, /suspects|ambush|Notebook|Seeds/);
  assert.match(summary.chat[1].content, /Rem smiles\.[\s\S]*Rem\.Trust: \+1[\s\S]*Subaru: Bye\./);
  // Our own story prompt explains the blocks and stays as it is.
  const story = { chat: [{ role: 'system', content: notebookPrompt(stored(), { cap: 4 }) }, { role: 'assistant', content: reply }], dryRun: false }, before = JSON.stringify(story);
  await events.get('ready')(story);
  assert.equal(JSON.stringify(story), before);
  const text = { prompt: `Summarize: ${reply}`, dryRun: false };
  await events.get('combined')(text);
  assert.doesNotMatch(text.prompt, /suspects|ambush/);
  // The story prompt of another preset keeps its own blocks; a summary made meanwhile does not.
  active = false;
  events.get('started')('normal', {}, false);
  const other = { chat: [{ role: 'user', content: reply }], dryRun: false }, was = JSON.stringify(other);
  await events.get('ready')(other);
  assert.equal(JSON.stringify(other), was);
  events.get('ended')();
  await events.get('ready')(other);
  assert.doesNotMatch(JSON.stringify(other), /suspects/);
  // A reply that was cut off loses its block and nothing of the story after it; Turkish text shifts nothing.
  const cut = withoutSecretBlocks(`Rem: She smiles.\n<!--<Notebook_Update>\nTruth+: T1 Rem suspects him.\nHidden from: Sub\nSubaru: Hello there.\nRem: Tea?\n${reply}\nSubaru: Bye.`);
  assert.doesNotMatch(cut, /suspects|ambush/);
  assert.match(cut, /She smiles\.[\s\S]*Subaru: Hello there\.\nRem: Tea\?[\s\S]*Rem smiles\.[\s\S]*Subaru: Bye\./);
  for (const odd of ['<Notebook_Update turn="3">\nClue T1: x\n</Notebook_Update>', '<!--<Notebook_Update>\nClue T1: x\n-->', '<Author_Notebook>\nT1\nTruth: x\n</Author_Notebook>', '<Notebook_Update>\nClue T1: x\n</Notebook>'])
    assert.equal(withoutSecretBlocks(`Before.\n${odd}\nAfter.`).replace(/\s+/g, ' '), 'Before. After.', odd);
  const turkish = `${'İ'.repeat(30)}\n<Notebook_Update>\nClue T1: a coin\n</Notebook_Update>`;
  assert.equal(withoutSecretBlocks(`${turkish}\nAri: Merhaba, bugün nasılsın`).replace(/\s+/g, ' '), `${'İ'.repeat(30)} Ari: Merhaba, bugün nasılsın`);
  assert.equal(parseNotebookReply(turkish).ops[0].text, 'a coin');
  for (const hostile of ['<Notebook>'.repeat(50000) + '</Seeds_Update>', '<Notebook_Update>'.repeat(50000), '<!--<Notebook_Update>\nClue T1: x\n'.repeat(20000), 'plain words']) {
    const begin = performance.now();
    withoutSecretBlocks(hostile);
    assert.ok(performance.now() - begin < 250, 'slow filter');
  }
  dispose();
  assert.equal(events.size, 0);
});

test('Only a comment that is still open and holds nothing but blocks is kept off the page', () => {
  const open = 'She nods.\n\n<!--\n<Notebook_Update>\nTruth-: T2 out (she said so)';
  for (let end = open.indexOf('<!--') + 4; end <= open.length; end++) assert.equal(endsHidden(open.slice(0, end)), true, open.slice(-20));
  for (const more of ['\n</Notebook_Upd', '\n</Notebook_Update>', '\n</Notebook_Update>\n', '\n</Notebook_Update>\n<World_Update>\nLoc: x', '\n</Notebook_Update>\n--', '\n</Notebook_Update>"', '\n</Notebook_Update>*"\n```', '\n</Notebook_Update>\n<Bon*']) assert.equal(endsHidden(open + more), true, more);
  assert.equal(endsHidden(`${open}\n</Notebook_Update>\n-->`), false);
  assert.equal(endsHidden(`${open}\n</Notebook_Update>\nShe walks on.`), false);
  assert.equal(endsHidden('Nothing hidden.'), false);
  assert.equal(endsHidden(null), false);
  const begin = performance.now();
  endsHidden('<!--' + '<A></A>'.repeat(20000) + '<B>'.repeat(20000));
  assert.ok(performance.now() - begin < 300, 'slow');
});

// ------------------------------------------- everyone who found out, as replies really say it --
const kept = (line, { from = 'Ari, Mira, Old Tomas, the reader', present = ['Mira'], cap = 5 } = {}) => {
  const parsed = parseNotebookReply(update(line));
  return projectNotebook([truth('T01', 'The ferryman killed the clerk.', { hiddenFrom: from })], parsed ? [{ key: 'n' + 'e'.repeat(16), index: 8, ops: parsed.ops, dropped: parsed.dropped }] : [], { cap, playerNames: ['Ari'], presentAt: index => index === 8 ? present : [] });
};
test('Everyone a reply says found a truth out is taken off its list, however it writes them', () => {
  for (const line of ['Learned T01:\n- Mira\n- Old Tomas', 'Learned T01:\nMira (saw the ledger)\nOld Tomas: Mira told him', 'Learned T01: Mira | Old Tomas', 'Learned: T01 -> Mira; Tomas', 'T01 learned by: Mira and Tomas', 'Found out T01: Mira / Tomas', 'Known to T01: Mira, Tomas', 'Revealed T01 to Mira and Tomas', 'Learned: Mira, Old Tomas (T01)'])
    assert.equal(kept(line).truths[0].hiddenFrom, 'Ari, the reader', line);
  // Whoever slept through it, or only suspects, has not found out.
  for (const line of ['Learned T01: Mira, Old Tomas (asleep)', 'Learned T01: Mira and Old Tomas (did not notice)', 'Learned T01: Mira, Old Tomas (only suspects)', 'Learned T01: Mira, unconfirmed'])
    assert.equal(kept(line).truths[0].hiddenFrom, 'Ari, Old Tomas, the reader', line);
  for (const line of ['Learned T01: unknown', 'Learned T01: names', 'Learned T01: nobody yet', 'Learned T01: unchanged']) assert.equal(kept(line).truths[0].hiddenFrom, 'Ari, Mira, Old Tomas, the reader', line);
});
test('"Everyone present" is who was in the scene, and a truth is not filed for it', () => {
  for (const line of ['Learned T01: everyone present', 'Learned T01: everyone in the room', 'Learned T01: all who were there', 'Learned T01: the whole room']) {
    const [item] = kept(line).truths;
    assert.deepEqual([item.hiddenFrom, item.past], ['Old Tomas', false], line);
  }
  assert.equal(kept('Learned T01: everyone present except Mira').truths[0].hiddenFrom, 'Mira, Old Tomas');
  // Nobody knows who was there: only your character surely was.
  assert.equal(kept('Learned T01: everyone present', { present: [] }).truths[0].hiddenFrom, 'Mira, Old Tomas');
  assert.equal(kept('Learned T01: everyone').truths[0].past, true);
});
test('A truth hidden from everyone but some keeps who knows, and who finds out joins them', () => {
  assert.deepEqual(hiddenNames('everyone except Tomas and Mira'), ['everyone except Tomas and Mira']);
  assert.deepEqual(hiddenNames('Ari, everyone (except Mira), the reader'), ['Ari', 'the reader', 'everyone except Mira']);
  assert.deepEqual(hiddenNames('Everyone but the mayor, the reader'), ['the reader', 'Everyone except the mayor']);
  for (const text of ['everyone except Tomas, Lena and the reader', 'the reader, everyone except Mira', 'all but Mira']) assert.deepEqual(hiddenNames(hiddenNames(text).join(', ')), hiddenNames(text), text);
  const find = (from, line) => kept(line, { from }).truths[0].hiddenFrom;
  assert.equal(find('everyone', 'Learned T01: Mira'), 'everyone except Mira');
  assert.equal(find('everyone except Tomas', 'Learned T01: Mira and Lena (asleep)'), 'everyone except Tomas and Mira');
  assert.equal(find('everyone', 'Learned T01: Ari'), 'everyone except Ari and the reader');
  assert.equal(find('everyone except Mira', 'Learned T01: Mira'), 'everyone except Mira');
  assert.equal(find('everyone', 'Learned T01: Unconfirmed'), 'everyone');
  assert.match(notebookPrompt([truth('T01', 'The well is dry.', { hiddenFrom: 'everyone except Tomas and Mira' })], { cap: 3 }), /Hidden from: everyone except Tomas and Mira\n/);
  // Named later, the one who knows is still the one who knows.
  const parsed = parseNotebookReply(update('Clue T01: a dry bucket')).ops;
  assert.equal(projectNotebook([truth('T01', 'The well is dry.', { hiddenFrom: 'everyone except the scarred merchant' })], [{ key: 'n' + 'f'.repeat(16), index: 1, ops: [{ op: 'named', name: 'The scarred merchant', to: 'Kadomon' }, ...parsed] }]).truths[0].hiddenFrom, 'everyone except Kadomon');
});
test('A truth that came out in part stays hidden, and other words for its lines are read', () => {
  for (const line of ['Truth-: T01 partially revealed', 'Truth-: T01 partly (Mira knows)', 'Truth-: T01 only hinted at']) assert.equal(kept(line).truths[0].past, false, line);
  for (const line of ['Resolved T01: out (Mira shouted it)', 'T01 resolved: out (Mira shouted it)', 'Truth-: T01 -> out (Mira shouted it)']) assert.deepEqual(kept(line).truths[0].resolved, { how: 'out', note: 'Mira shouted it', at: 9 }, line);
  for (const line of ['Clue T01 planted: a wet boot', 'Clue planted: T01 - a wet boot', 'New clue T01: a wet boot', 'Clue T01 -> a wet boot', 'Clue: a wet boot (T01)']) assert.deepEqual(kept(line).truths[0].clues, [{ turn: 9, text: 'a wet boot' }], line);
  const added = kept('Truth+: T02 The mayor is a ghost.\nHidden: Ari\nReveal when: dusk\nConsequences: panic\nPossible clues: cold hands\nKnown to: Tomas').truths[1];
  assert.deepEqual([added.truth, added.hiddenFrom, added.when, added.changes, added.clueIdeas], ['The mayor is a ghost.', 'Ari', 'dusk', 'panic', 'cold hands']);
  const started = Date.now();
  parseNotebookReply(update(`Learned T01: ${'Aa'.repeat(1900)}\nLearned T01: Mira | ${'Ab '.repeat(1200)}a\nLearned T01: ${'a('.repeat(1900)}\nLearned: ${'('.repeat(3900)}`));
  assert.ok(Date.now() - started < 200);
});
test('The AI is asked for everyone who found out and everyone who does not know, each by name', () => {
  const prompt = notebookPrompt([truth('T01', 'The ferryman killed the clerk.')], { cap: 3, user: 'Ari' });
  assert.match(prompt, /Learned T01: everyone on its Hidden from list who found it out, each by name/);
  assert.match(prompt, /Hidden from: everyone in the story who does not know it, each by name/);
  assert.equal(parseNotebookReply(update('Learned T01: everyone on its Hidden from list who found it out, each by name')), null, 'the copied example says nothing');
});
test('Planted clues can be put right by hand, and stay so through a swipe and the next reply', () => {
  const reply = (key, index, line) => ({ key: 'n' + key.repeat(16), index, ops: parseNotebookReply(update(line)).ops });
  const old = reply('a', 4, 'Clue T01: a wet boot'), newest = reply('b', 6, 'Clue T01: a missing oar\nLearned T01: Ari');
  const { state, api, modals } = ui({ 'notebook.tracking': true }, [old, newest]), button = { dataset: { id: 'T01' } };
  handleStoryAction('story:truth-edit', button, api);
  assert.match(modals.at(-1).body, /name="clues"[^>]*>a wet boot\na missing oar</);
  const typed = { truth: 'The ferryman killed the clerk.', hiddenFrom: 'Ari, the reader', when: '', changes: '', clueIdeas: '', clues: 'a wet boot by the ledger\na missing oar\n' };
  const form = { querySelector: selector => selector === '[data-truth-id]' ? { dataset: { truthId: 'T01', hidden: '', clues: '2' } } : (name => name && Object.hasOwn(typed, name) ? { value: typed[name] } : null)(/\[name="([^"]+)"\]/.exec(selector)?.[1]) };
  // The story plants one more while the window is open.
  state.host.notebook.replies = [old, newest, reply('c', 8, 'Clue T01: rope burns')];
  handleStoryAction('story:truth-save', { closest: () => form, dataset: {} }, api);
  const now = () => { const html = renderStory('notebook', state); return ['a wet boot by the ledger', 'a wet boot<', 'a missing oar', 'rope burns', 'soot', 'Ari, the reader'].filter(text => html.includes(text)); };
  assert.deepEqual(state.values['demo.notebook'][0].clues, [{ turn: 5, text: 'a wet boot by the ledger' }, { turn: 7, text: 'a missing oar' }, { turn: 9, text: 'rope burns' }]);
  state.host.notebook.replies = [old, newest, reply('d', 8, 'Clue T01: soot')];
  assert.deepEqual(now(), ['a wet boot by the ledger', 'a missing oar', 'soot', 'Ari, the reader']);
  state.host.notebook.replies = [...state.host.notebook.replies, reply('e', 10, 'Clue T02: a torn page')];
  assert.deepEqual(now(), ['a wet boot by the ledger', 'a missing oar', 'soot', 'Ari, the reader']);
});
