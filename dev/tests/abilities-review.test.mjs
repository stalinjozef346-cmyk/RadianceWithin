// Abilities after the review: story-added abilities can be edited at once,
// pausing story updates keeps what was reported, the AI text stays short,
// the ways models really write reports are read correctly, and bold lorebook
// labels come in clean.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ABILITY_LIMITS, abilitiesPrompt, abilitiesReplyEntries, abilityFromText, parseAbilitiesReply, projectAbilities } from '../extension/ui/abilities-model.js';
import { renderAbilities, handleAbilitiesAction, abilitiesView } from '../extension/ui/abilities.js';
import { freshState } from '../extension/ui/workspace-state.js';

const block = lines => `Story.\n\n<!--\n<Abilities_Update>\n${lines}\n</Abilities_Update>\n-->`;
const entries = (lines, index, date = `d${index}`) => { const mes = block(lines); return abilitiesReplyEntries({ send_date: date, mes }, parseAbilitiesReply(mes), index); };
const ui = (values = {}, replies = null) => {
  const state = { nativeMode: !!replies, host: replies ? { abilities: { replies, user: 'Kai Arden' } } : null, subtabs: {}, values: { ...structuredClone(freshState().values), ...values } };
  const toasts = [], modals = [];
  const api = { state, toast: text => toasts.push(text), modal: options => modals.push(options), closeModal() {}, changed() {}, render() {} };
  return { state, api, toasts, modals };
};
const STORED = [{ id: 'ab_frost', name: 'Frost Lance', type: 'Spell', does: 'A lance of ice.' }];

test('An ability the story added keeps its id, so it can be edited, given a picture or removed right away', async () => {
  const story = entries('Learned: Ember Ward | Type: Spell | Does: a shell of warm air', 5);
  const { state, api, modals } = ui({ 'abilities.items': structuredClone(STORED) }, story);
  const first = abilitiesView(state).items[1].id, second = abilitiesView(state).items[1].id;
  assert.equal(first, second);
  assert.match(renderAbilities(state), new RegExp(`data-action="abilities:edit" data-id="${first}"`));
  await handleAbilitiesAction('abilities:edit', { dataset: { id: first } }, api);
  assert.equal(modals.at(-1).title, 'Edit Ember Ward');
  await handleAbilitiesAction('abilities:remove', { dataset: { id: first } }, api);
  assert.equal(modals.at(-1).title, 'Remove Ember Ward?');
  await handleAbilitiesAction('abilities:remove-confirm', { dataset: { id: first } }, api);
  assert.deepEqual(state.values['abilities.items'].map(item => item.name), ['Frost Lance']);
});

test('Pausing story updates keeps everything the story already reported', async () => {
  const story = entries('Revealed: Frost Lance -> Mira (she saw it)\nLearned: Ember Ward | Does: a shell of warm air', 5);
  const { state, api } = ui({ 'abilities.items': structuredClone(STORED) }, story);
  await handleAbilitiesAction('abilities:tracking', { dataset: {} }, api);
  assert.equal(state.values['abilities.tracking'], false);
  assert.deepEqual(abilitiesView(state).items.map(item => [item.name, item.knownBy]), [['Frost Lance', ['Mira']], ['Ember Ward', []]]);
  assert.match(abilitiesPrompt(abilitiesView(state), { user: 'Kai', tracking: false }), /Who knows: Kai and Mira/);
});

test('The AI text stays near its limit however many abilities and people there are', () => {
  const full = Array.from({ length: ABILITY_LIMITS.items }, (_, n) => ({ id: `ab_${n}`, name: `Ability ${n}`, type: 'Spell', level: 'Master', does: 'd'.repeat(1200), cost: 'c'.repeat(600), limits: 'l'.repeat(600), pros: 'p'.repeat(600), cons: 'o'.repeat(600), drawbacks: 'w'.repeat(600), knownBy: Array.from({ length: 24 }, (_, k) => `Person ${k}`) }));
  const prompt = abilitiesPrompt(projectAbilities(full, []), { user: 'Kai' });
  assert.ok(prompt.length < ABILITY_LIMITS.prompt + 4300, prompt.length);
  assert.match(prompt, /Known to Kai and 24 others\./);
  assert.match(prompt, /more abilities are not listed here|listed in one line/);
  // A long list of people is shortened in a full entry.
  const one = abilitiesPrompt(projectAbilities([{ ...full[0], does: 'x', cost: '', limits: '', pros: '', cons: '', drawbacks: '' }], []), { user: 'Kai' });
  assert.match(one, /Who knows: Kai, Person 0, Person 1, Person 2, Person 3, Person 4, Person 5, Person 6, Person 7 and 16 more/);
});

test('Reports written the way models write them are read correctly', () => {
  const read = lines => parseAbilitiesReply(block(lines));
  // Bold, a description after a dash or colon, a reason in brackets.
  let ops = read('**Learned:** **Ember Ward** - a shell of warm air\nLearned: Moon Step: step between shadows\nLearned: Iron Skin (taught by Mira)\nLearned: Flame Whip (Spell)').ops;
  assert.deepEqual(ops.map(op => [op.name, op.fields.does || '', op.fields.type || '', op.reason]), [['Ember Ward', 'a shell of warm air', '', ''], ['Moon Step', 'step between shadows', '', ''], ['Iron Skin', '', '', 'taught by Mira'], ['Flame Whip', '', 'Spell', '']]);
  // Reveals: clauses are not people, several reports on one line, names with "to", a type after the name.
  ops = read('Revealed: Frost Lance -> Mira, who saw it in the hall\nRevealed: Frost Lance -> Tomas; Lost: Shadow Step (the seal)\nRevealed: Path to Ruin to Mira\nRevealed: Frost Lance (Spell) -> Old Tomas').ops;
  assert.deepEqual(ops.map(op => [op.op, op.name, op.who || null]), [['revealed', 'Frost Lance', ['Mira']], ['revealed', 'Frost Lance', ['Tomas']], ['lost', 'Shadow Step', null], ['revealed', 'Path to Ruin', ['Mira']], ['revealed', 'Frost Lance', ['Old Tomas']]]);
  // A loss with its reason after a dash.
  assert.deepEqual(read('Lost: Shadow Step - sealed by the priest').ops.map(op => [op.name, op.reason]), [['Shadow Step', 'sealed by the priest']]);
  // "None" in an empty block is not a dropped line: it says there is nothing to write down.
  assert.deepEqual([read('None').ops, read('None').dropped], [[{ op: 'checked', name: '' }], 0]);
  // A new ability is never merged into one whose name contains it.
  const view = projectAbilities([{ id: 'ab_g', name: 'Greater Heal', does: 'Heals a lot.' }], entries('Learned: Heal | Cost: 2 Mana | Drawbacks: tiring', 3));
  assert.deepEqual(view.items.map(item => [item.name, item.cost]), [['Greater Heal', ''], ['Heal', '2 Mana']]);
  // "to" inside a stored name is respected.
  const path = projectAbilities([{ id: 'ab_p', name: 'Path to Ruin' }], entries('Revealed: Path to Ruin to Mira (she read your notes)', 3));
  assert.deepEqual(path.items[0].knownBy, ['Mira']);
});

test('The player is never listed as knowing their own ability; a group means everyone', () => {
  const view = projectAbilities(STORED, entries('Revealed: Frost Lance -> Kai, Mira, the whole village', 3), { playerNames: ['Kai Arden'] });
  assert.deepEqual([view.items[0].knownBy, view.items[0].everyone], [['Mira'], true]);
});

test('Bold lorebook labels come in clean, and lines under an empty label belong to it', () => {
  const parts = abilityFromText('**Type:** Spell\n**Cost:** 10 mana\n**Pros:**\n- fast\n- strong\n**Drawbacks:**\nYou feel cold for an hour.\nYour lips turn blue.\n\nAn old northern spell.');
  assert.deepEqual(parts, { does: 'An old northern spell.', type: 'Spell', cost: '10 mana', pros: 'fast\nstrong', drawbacks: 'You feel cold for an hour.\nYour lips turn blue.' });
});

test('Choosing Everyone keeps the names already listed; the page suggests lorebook entries that read like abilities', async () => {
  const { state, api } = ui({ 'abilities.items': [{ ...STORED[0], knownBy: ['Mira'] }] });
  const form = { 'ab-name': 'Frost Lance', 'ab-type': 'Spell', 'ab-level': '', 'ab-does': 'A lance of ice.', 'ab-cost': '', 'ab-limits': '', 'ab-pros': '', 'ab-cons': '', 'ab-drawbacks': '', 'ab-known': 'everyone', 'ab-known-by': 'Mira', 'ab-lost': 'no' };
  const root = { querySelector: selector => { const name = /\[name="([^"]+)"\]/.exec(selector)?.[1]; if (name) return { value: form[name] ?? '' }; return selector.includes('data-ability') ? { dataset: { ability: 'ab_frost' } } : null; }, querySelectorAll: () => [] };
  await handleAbilitiesAction('abilities:save', { closest: () => root, dataset: {} }, api);
  assert.deepEqual([state.values['abilities.items'][0].everyone, state.values['abilities.items'][0].knownBy], [true, ['Mira']]);
  state.host = { ...state.host, activeLore: { books: [{ id: 'mine', name: 'Kai’s lore', sourceName: 'k.json', origin: 'import', scope: 'persona', mode: 'included', entries: [{ id: '7', title: 'Moon Step', content: 'Step between shadows.', keys: [], secondaryKeys: [], strategy: 'keywords', enabled: true, order: 100, selective: false, selectiveLogic: 'and_any', caseSensitive: null, wholeWords: null, position: 0, hostChecks: [] }] }], excluded: [] } };
  assert.match(renderAbilities(state), /1 entry in your active lorebooks reads like an ability or comes from your persona’s lorebook/);
});
