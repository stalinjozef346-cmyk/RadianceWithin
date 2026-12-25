// Abilities: the player's spells, skills and techniques. The AI is told what
// each does, what it costs, its limits, pros, cons and drawbacks, and who in
// the story knows about it (only the player, unless it is revealed). The story
// may report a reveal, a new ability, a change or a loss in a hidden
// <Abilities_Update> block. Abilities can come from a lorebook entry, carry a
// picture, and the whole system can be switched off per chat.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ABILITY_LIMITS, abilitiesDefaults, abilitiesPrompt, abilitiesReplyEntries, abilityFromText, loreAbilityChoices, normalizeAbilities,
  parseAbilitiesReply, projectAbilities,
} from '../extension/ui/abilities-model.js';
import { attachAbilities, abilitiesOn, abilitiesTracking } from '../extension/native-abilities.js';
import { renderAbilities, handleAbilitiesAction, abilitiesView, setPicture } from '../extension/ui/abilities.js';
import { validateValues, freshChatState, freshState, TAB_IDS } from '../extension/ui/workspace-state.js';
import { withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { reservedBlockTag } from '../extension/ui/story-panels.js';

const block = lines => `You flex your fingers.\n\n<!--\n<Abilities_Update>\n${lines}\n</Abilities_Update>\n-->`;
const entries = (lines, index, date = `d${index}`) => { const mes = block(lines); return abilitiesReplyEntries({ send_date: date, mes }, parseAbilitiesReply(mes), index); };
const STORED = [{ id: 'ab_frost', name: 'Frost Lance', type: 'Spell', does: 'A lance of ice.', cost: '10 Mana', drawbacks: 'Numbs the hand' }];
// A 1×1 WebP picture.
const PICTURE = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';

test('Story reports are read: learned, revealed, changed, lost and regained; template lines change nothing', () => {
  const parsed = parseAbilitiesReply(block([
    'Learned: Ember Ward (Spell) | Does: a shell of warm air | Cost: 5 Mana | Drawbacks: leaves you thirsty',
    'Revealed: Frost Lance -> Mira, Old Tomas (they saw you cast it)',
    'Revealed: Path to Ruin to everyone',
    'Changed: Frost Lance | Cost: 8 Mana | Why: months of practice',
    'Lost: Shadow Step (the seal on your wrist)',
    'Regained: Shadow Step (the seal broke)',
    'Revealed: Ability name -> Character name (how they learned of it)',
    'Learned: New ability | Type: Spell | Does: what it does',
    'Changed: Frost Lance',
    'Just some prose that is not a report.',
  ].join('\n')));
  assert.deepEqual(parsed.ops.map(op => [op.op, op.name]), [['learned', 'Ember Ward'], ['revealed', 'Frost Lance'], ['revealed', 'Path to Ruin'], ['changed', 'Frost Lance'], ['lost', 'Shadow Step'], ['regained', 'Shadow Step']]);
  assert.deepEqual(parsed.ops[0].fields, { does: 'a shell of warm air', cost: '5 Mana', drawbacks: 'leaves you thirsty', type: 'Spell' });
  assert.deepEqual([parsed.ops[1].who, parsed.ops[1].reason], [['Mira', 'Old Tomas'], 'they saw you cast it']);
  assert.deepEqual(parsed.ops[2].who, ['everyone']);
  assert.deepEqual([parsed.ops[3].fields, parsed.ops[3].reason], [{ cost: '8 Mana' }, 'months of practice']);
  assert.equal(parsed.dropped, 4);
  // The reader never sees the block.
  assert.equal(withoutHiddenBlocks(block('Lost: Shadow Step (the seal)')).trim(), 'You flex your fingers.');
  assert.ok(reservedBlockTag('Abilities_Update') && reservedBlockTag('Player_Abilities'));
});

test('Only the player knows an ability until the story reveals it; reveals, changes and losses are kept with their reasons', () => {
  const replies = [
    ...entries('Revealed: Frost Lance -> Mira (she saw the frost on the window)', 3),
    ...entries('Revealed: Frost Lance -> Mira, Kai, you (again)\nLearned: Ember Ward | Type: Spell | Does: a shell of warm air', 5),
    ...entries('Changed: Frost Lance | Cost: 8 Mana | Why: practice\nLost: Ember Ward (the seal)\nRevealed: Moon Step -> Mira', 7),
  ];
  const view = projectAbilities(STORED, replies, { playerNames: ['Kai'] });
  const [frost, ember] = view.items;
  assert.deepEqual(frost.knownBy, ['Mira'], 'the player and repeats are not added');
  assert.equal(frost.cost, '8 Mana');
  assert.deepEqual(frost.history.map(entry => [entry.at, entry.text, entry.reason]), [[4, 'Revealed to Mira', 'she saw the frost on the window'], [8, 'Cost: 8 Mana (was 10 Mana)', 'practice']]);
  assert.deepEqual([ember.name, ember.source, ember.addedAt, ember.lost, ember.knownBy], ['Ember Ward', 'story', 6, true, []]);
  assert.equal(view.dropped, 1, 'Moon Step is not one of the abilities');
  assert.ok(view.events.some(event => event.kind === 'unknown' && event.name === 'Moon Step'));
  // A second Learned for a known ability only fills what is empty.
  const again = projectAbilities(STORED, entries('Learned: Frost Lance | Does: something else | Limits: one a minute', 9));
  assert.deepEqual([again.items[0].does, again.items[0].limits], ['A lance of ice.', 'one a minute']);
  // Revealed to everyone.
  assert.equal(projectAbilities(STORED, entries('Revealed: Frost Lance -> everyone (in the square)', 3)).items[0].everyone, true);
  // A swipe of the last reply already taken in does not count again.
  const first = entries('Revealed: Frost Lance -> Mira (saw it)', 3, 'a'), swiped = entries('Revealed: Frost Lance -> Tomas (saw it)', 3, 'b');
  const kept = projectAbilities(projectAbilities(STORED, first).items, swiped, { absorbed: first.map(entry => entry.key), tail: { index: 3, keys: first.map(entry => entry.key) } });
  assert.deepEqual(kept.items[0].knownBy, ['Mira']);
  assert.ok(kept.events.some(event => event.kind === 'replaced'));
});

test('The AI receives what each ability does, its cost, limits, pros, cons, drawbacks and who knows, with the secrecy rules', () => {
  const view = projectAbilities([...STORED, { id: 'ab_tongue', name: 'Silver Tongue', type: 'Skill', pros: 'Works on strangers\nQuick', knownBy: ['Mira'], lost: true }], []);
  const prompt = abilitiesPrompt(view, { user: 'Kai' });
  assert.match(prompt, /^<Player_Abilities>\nKai's own abilities/);
  assert.match(prompt, /- Frost Lance \(Spell\)\n  What it does: A lance of ice\.\n  Drawbacks: Numbs the hand\n  Cost: 10 Mana\n  Who knows: only Kai/);
  assert.match(prompt, /- Silver Tongue \(Skill\) \[LOST: cannot be used\]\n  Pros: Works on strangers; Quick\n  Who knows: Kai and Mira/);
  assert.match(prompt, /A character who is not listed under "Who knows" does not know the ability exists/);
  assert.match(prompt, /its cost is paid and its drawbacks happen every time Kai uses it/);
  assert.match(prompt, /Kai uses an ability only when the player's message has Kai use it/);
  assert.match(prompt, /<!--<Abilities_Update>\nUsed: Ability name \| Seen by: [^\n]+ \| Why: [^\n]+\nRevealed: Ability name -> Character name, Character name \(/);
  // Without story updates the report rules go; with nothing at all, nothing is sent.
  assert.doesNotMatch(abilitiesPrompt(view, { user: 'Kai', tracking: false }), /Abilities_Update/);
  assert.equal(abilitiesPrompt({ items: [] }, { tracking: false }), '');
  assert.match(abilitiesPrompt({ items: [] }, { user: 'Kai' }), /Kai has no recorded abilities yet\. Only if this reply gives Kai a new ability[\s\S]*Learned: New ability/);
  assert.ok(abilitiesPrompt({ items: [] }, { user: 'Kai' }).length < 1300, 'a chat without abilities receives only a short note');
  // A long list stays within its budget: later abilities are listed by name.
  const many = Array.from({ length: 40 }, (_, n) => ({ id: `ab_${n}`, name: `Ability ${n}`, does: 'x'.repeat(400) }));
  const long = abilitiesPrompt(projectAbilities(many, []), { user: 'Kai' });
  assert.ok(long.length < ABILITY_LIMITS.prompt + 3200);
  assert.match(long, /- Ability \d+\. Known to only Kai\./);
  assert.match(long, /abilities are listed in one line to keep this short/);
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

test('Each story reply receives Abilities while they are on; a swipe does not see its own report; switching off clears the slot', async () => {
  const values = { ...freshChatState().values, 'abilities.items': STORED };
  assert.ok(abilitiesOn(values) && abilitiesTracking(values));
  assert.equal(abilitiesOn({ ...values, 'abilities.enabled': false }), false);
  const f = host(values);
  const abilities = attachAbilities(f.config);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  const [key, text, position, depth, scan] = f.slot.at(-1);
  assert.deepEqual([key, position, depth, scan], ['radiance-within:abilities', 1, 0, false]);
  assert.match(text, /- Frost Lance \(Spell\)[\s\S]*Who knows: only Kai/);
  await f.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'normal' });
  assert.equal(f.slot.at(-1)[1], '');
  f.ctx.chat.push({ is_user: true, mes: 'I cast it at the door.' }, { is_user: false, send_date: 'r1', swipe_id: 0, mes: block('Revealed: Frost Lance -> Mira (she was in the hall)') });
  assert.deepEqual(abilities.read().replies.map(reply => reply.index), [1]);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.match(f.slot.at(-1)[1], /Who knows: Kai and Mira/);
  await f.emit('GENERATION_STARTED', 'swipe', {}, false);
  assert.match(f.slot.at(-1)[1], /Who knows: only Kai/);
  // Quiet generations get nothing.
  const before = f.slot.length;
  await f.emit('GENERATION_STARTED', 'quiet', {}, false);
  assert.ok(f.slot.slice(before).every(args => args[1] === ''));
  // Switched off: nothing is sent, and a slot already set is cleared on save.
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  f.map.set('A', JSON.stringify({ values: { ...values, 'abilities.enabled': false } }));
  abilities.refresh();
  assert.equal(f.slot.at(-1)[1], '');
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.equal(f.slot.at(-1)[1], '');
  abilities.dispose();
});

const ui = (values = {}, replies = null) => {
  const state = { nativeMode: !!replies, host: replies ? { abilities: { replies, user: 'Kai' } } : null, subtabs: {}, values: { ...structuredClone(freshState().values), ...values } };
  const toasts = [], modals = [];
  const api = { state, toast: text => toasts.push(text), modal: options => modals.push(options), closeModal() {}, changed() {}, render() {} };
  return { state, api, toasts, modals };
};
function dialog(fields, marker = {}, checks = []) {
  const root = {
    querySelector(selector) {
      const name = /\[name="([^"]+)"\]/.exec(selector)?.[1];
      if (name) return Object.hasOwn(fields, name) ? { value: String(fields[name]) } : null;
      const data = /\[data-([a-z]+)\]/.exec(selector)?.[1];
      return data && Object.hasOwn(marker, data) ? { dataset: { [data]: marker[data] } } : null;
    },
    querySelectorAll: selector => selector === '[name="ab-lore"]' ? checks : [],
  };
  return { closest: () => root, dataset: {} };
}

test('The Abilities page shows each ability with its parts, who knows it, and the picture on the far side', () => {
  const { state } = ui();
  let html = renderAbilities(state);
  assert.match(html, /Your character’s spells, sword arts and unique powers/);
  assert.match(html, /<article class="ab-card " aria-label="Frost Lance">[\s\S]*<span class="ab-tag">Spell<\/span><span class="ab-tag">Adept<\/span>[\s\S]*Known to The archive keeper/);
  assert.match(html, /<h5>Cost<\/h5><p>10 Mana<\/p>/);
  assert.match(html, /<h5>Pros<\/h5><ul><li>Strong at range<\/li><li>Can pin someone who runs<\/li><\/ul>/);
  assert.match(html, /<h5>Drawbacks<\/h5><ul><li>Weak against fire<\/li><li>Numbs the casting hand for about a minute<\/li><\/ul>/);
  assert.match(html, /aria-label="Veil of Embers">[\s\S]*is-secret[\s\S]*Nobody else knows/);
  // The picture sits after the text in each card, on the far side.
  assert.match(html, /<\/div>\s*<div class="ab-picture is-empty"><button type="button" class="ab-picture-add" data-action="abilities:picture"/);
  state.values['abilities.items'][0].image = PICTURE;
  html = renderAbilities(state);
  assert.match(html, /<figure class="ab-picture"><img src="data:image\/webp;base64,[^"]+" alt="Picture for Frost Lance">/);
});

test('Abilities are added, edited, revealed by hand, given a picture and removed; story reports are taken in once', async () => {
  const story = entries('Revealed: Frost Lance -> Mira (she saw it)\nLearned: Ember Ward | Type: Spell | Does: a shell of warm air', 5);
  const { state, api, toasts, modals } = ui({ 'abilities.items': structuredClone(STORED) }, story);
  assert.deepEqual(abilitiesView(state).items.map(item => item.name), ['Frost Lance', 'Ember Ward']);
  await handleAbilitiesAction('abilities:new', { dataset: {} }, api);
  assert.equal(modals.at(-1).title, 'Add an ability');
  assert.match(modals.at(-1).body, /name="ab-does"[\s\S]*name="ab-pros"[\s\S]*name="ab-drawbacks"[\s\S]*name="ab-cost"[\s\S]*Limitations[\s\S]*name="ab-limits"[\s\S]*name="ab-known"/);
  const form = { 'ab-name': 'Silver Tongue', 'ab-type': 'Skill', 'ab-level': '', 'ab-does': 'Talk past guards.', 'ab-cost': 'None', 'ab-limits': '', 'ab-pros': 'Works on strangers\n\nQuick', 'ab-cons': '', 'ab-drawbacks': 'Lies are remembered', 'ab-known': 'you', 'ab-known-by': '', 'ab-lost': 'no' };
  await handleAbilitiesAction('abilities:save', dialog(form, { ability: '' }), api);
  let items = state.values['abilities.items'];
  assert.deepEqual(items.map(item => item.name), ['Frost Lance', 'Ember Ward', 'Silver Tongue']);
  assert.equal(items[2].pros, 'Works on strangers\nQuick');
  assert.deepEqual(items[0].knownBy, ['Mira'], 'the story reveal was taken in');
  assert.deepEqual(state.values['abilities.absorbed'], story.map(entry => entry.key));
  // A clash and "some people" without names are refused.
  await handleAbilitiesAction('abilities:save', dialog({ ...form, 'ab-name': 'frost lance' }, { ability: '' }), api);
  assert.match(toasts.at(-1), /You already have Frost Lance/);
  await handleAbilitiesAction('abilities:save', dialog({ ...form, 'ab-known': 'some', 'ab-known-by': ' ' }, { ability: items[2].id }), api);
  assert.match(toasts.at(-1), /Name the people who know/);
  // Revealing by hand.
  await handleAbilitiesAction('abilities:save', dialog({ ...form, 'ab-known': 'some', 'ab-known-by': 'Mira, Old Tomas, mira' }, { ability: items[2].id }), api);
  items = state.values['abilities.items'];
  assert.deepEqual(items[2].knownBy, ['Mira', 'Old Tomas']);
  assert.equal(items[2].history.at(-1).text, 'Edited by you');
  // A picture, then the pictures limit, then removal.
  assert.equal(setPicture(api, items[2].id, PICTURE), true);
  assert.equal(state.values['abilities.items'][2].image, PICTURE);
  assert.equal(setPicture(api, items[2].id, 'data:image/png;base64,AAAA'), false);
  await handleAbilitiesAction('abilities:picture-remove', { dataset: { id: items[2].id } }, api);
  assert.equal(state.values['abilities.items'][2].image, '');
  await handleAbilitiesAction('abilities:remove', { dataset: { id: items[1].id } }, api);
  assert.match(modals.at(-1).title, /Remove Ember Ward\?/);
  await handleAbilitiesAction('abilities:remove-confirm', { dataset: { id: items[1].id } }, api);
  assert.deepEqual(state.values['abilities.items'].map(item => item.name), ['Frost Lance', 'Silver Tongue']);
  await handleAbilitiesAction('abilities:prompt', { dataset: {} }, api);
  assert.match(modals.at(-1).body, /&lt;Player_Abilities&gt;/);
});

const LORE = { books: [
  { id: 'world', name: 'World lore', sourceName: 'world.json', origin: 'import', scope: 'global', mode: 'included', entries: [
    { id: '1', title: 'The capital', content: 'A city of bridges.', keys: ['capital'], secondaryKeys: [], strategy: 'keywords', enabled: true, order: 100, selective: false, selectiveLogic: 'and_any', caseSensitive: null, wholeWords: null, position: 0, hostChecks: [] },
    { id: '2', title: 'Blood Pact', content: 'A spell that binds two people.\nCost: a drop of blood from each\nDrawbacks: you feel each other\'s pain\nPros:\n- cannot be broken by force\n- works at any distance', keys: ['pact'], secondaryKeys: [], strategy: 'keywords', enabled: true, order: 100, selective: false, selectiveLogic: 'and_any', caseSensitive: null, wholeWords: null, position: 0, hostChecks: [] }] },
  { id: 'mine', name: 'Kai’s lore', sourceName: 'kai.json', origin: 'import', scope: 'persona', mode: 'included', entries: [
    { id: '7', title: 'Moon Step', content: 'Step from one shadow to another within sight.\nLimits: only at night', keys: ['moon step'], secondaryKeys: [], strategy: 'keywords', enabled: true, order: 100, selective: false, selectiveLogic: 'and_any', caseSensitive: null, wholeWords: null, position: 0, hostChecks: [] }] },
  { id: 'off', name: 'Paused', sourceName: 'p.json', origin: 'import', scope: 'global', mode: 'paused', entries: [
    { id: '9', title: 'Hidden Art', content: 'A technique.', keys: [], secondaryKeys: [], strategy: 'keywords', enabled: true, order: 100, selective: false, selectiveLogic: 'and_any', caseSensitive: null, wholeWords: null, position: 0, hostChecks: [] }] },
], excluded: [], settings: { scene: '', budget: 1200 } };

test('Abilities come from lorebook entries: persona lore and ability-like entries first, labelled lines fill each part', async () => {
  const choices = loreAbilityChoices(LORE, []);
  assert.deepEqual(choices.map(choice => [choice.title, choice.persona, choice.looks]), [['Moon Step', true, false], ['Blood Pact', false, true], ['The capital', false, false]]);
  assert.deepEqual(abilityFromText(LORE.books[0].entries[1].content), { does: 'A spell that binds two people.', cost: 'a drop of blood from each', drawbacks: 'you feel each other\'s pain', pros: 'cannot be broken by force\nworks at any distance' });
  const { state, api, toasts, modals } = ui({ 'abilities.items': [] });
  state.host = { ...state.host, activeLore: LORE };
  await handleAbilitiesAction('abilities:lore', { dataset: {} }, api);
  assert.match(modals.at(-1).body, /Moon Step[\s\S]*Persona lore[\s\S]*Blood Pact[\s\S]*Reads like an ability/);
  assert.doesNotMatch(modals.at(-1).body, /Hidden Art/);
  await handleAbilitiesAction('abilities:lore-add', dialog({}, {}, [{ checked: true, disabled: false, value: 'world:2' }, { checked: true, disabled: false, value: 'mine:7' }, { checked: false, value: 'world:1' }]), api);
  const items = state.values['abilities.items'];
  assert.deepEqual(items.map(item => [item.name, item.source, item.lore.bookId]), [['Blood Pact', 'lore', 'world'], ['Moon Step', 'lore', 'mine']]);
  assert.equal(items[0].cost, 'a drop of blood from each');
  assert.equal(items[1].limits, 'only at night');
  assert.match(toasts.at(-1), /2 abilities added from the lorebook/);
  assert.match(renderAbilities(state), /From the lorebook World lore · Blood Pact[\s\S]*Update from lorebook/);
  assert.match(abilitiesPrompt(abilitiesView(state), { user: 'Kai' }), /Lorebook entry: "Blood Pact"/);
  // Added once; an edited entry can be brought in again.
  assert.equal(loreAbilityChoices(LORE, items).find(choice => choice.title === 'Blood Pact').linked, 'Blood Pact');
  state.host.activeLore = structuredClone(LORE);
  state.host.activeLore.books[0].entries[1].content = 'A spell that binds two people for life.\nCost: a drop of blood';
  await handleAbilitiesAction('abilities:lore-refresh', { dataset: { id: items[0].id } }, api);
  assert.match(modals.at(-1).title, /Update Blood Pact from the lorebook\?/);
  await handleAbilitiesAction('abilities:lore-refresh-confirm', { dataset: { id: items[0].id } }, api);
  assert.deepEqual([state.values['abilities.items'][0].does, state.values['abilities.items'][0].cost], ['A spell that binds two people for life.', 'a drop of blood']);
  // No entries: the picker says where they come from.
  const empty = ui({ 'abilities.items': [] });
  await handleAbilitiesAction('abilities:lore', { dataset: {} }, empty.api);
  assert.match(empty.modals.at(-1).body, /lorebooks active in SillyTavern/);
});

test('Workspaces keep abilities valid: new tab, defaults, a fresh chat starts empty, bad pictures and duplicates are refused', () => {
  assert.ok(TAB_IDS.includes('abilities'));
  assert.equal(freshState().values['abilities.items'].length, 2);
  const fresh = freshChatState().values;
  assert.deepEqual([fresh['abilities.items'], fresh['abilities.enabled'], fresh['abilities.tracking'], fresh['abilities.tailIndex']], [[], true, true, -1]);
  const clean = validateValues({ ...fresh, 'abilities.items': [...STORED, { id: 'ab_two', name: 'frost lance' }], 'abilities.absorbed': ['a0123456789abcdef', 'bad'] }, { strict: false });
  assert.deepEqual(clean['abilities.items'].map(item => item.name), ['Frost Lance']);
  assert.deepEqual(clean['abilities.absorbed'], ['a0123456789abcdef']);
  assert.throws(() => validateValues({ ...fresh, 'abilities.items': [{ id: 'ab_x', name: 'Frost Lance', image: 'data:image/png;base64,AAAA' }] }, { strict: true }), /abilities\.items\.0\.image/);
  assert.throws(() => validateValues({ ...fresh, 'abilities.enabled': 'yes' }, { strict: true }));
  assert.doesNotThrow(() => validateValues({ ...fresh, 'abilities.items': [{ ...STORED[0], image: PICTURE, knownBy: ['Mira'], everyone: false, lost: false, lore: { bookId: 'world', entryId: '2', book: 'World lore', title: 'Blood Pact' }, history: [{ kind: 'revealed', at: 3, text: 'Revealed to Mira' }] }] }, { strict: true }));
  // Too many pictures in all: the later ones are dropped when loading leniently.
  const big = 'data:image/webp;base64,' + 'A'.repeat(100);
  assert.equal(normalizeAbilities([{ id: 'ab_1', name: 'One', image: big }]).at(0).image, '', 'an unreadable picture is dropped');
  // A custom block that used one of the new tags keeps working under a new tag.
  const migrated = validateValues({ 'blockStack.custom': [{ id: 'mine', label: 'Mine', tag: 'Abilities_Update', kind: 'text', content: 'x', visibility: 'open' }], 'blockStack.order': ['cyoa', 'mine'] }, { strict: false });
  assert.equal(migrated['blockStack.custom'][0].tag, 'Abilities_Update_Custom');
  assert.equal(abilitiesDefaults['abilities.enabled'], true);
});

const witnesses = (lines, options = {}) => projectAbilities(STORED, entries(lines, 5), { playerNames: ['Kai'], filled: true, ...options });
test('Everyone who saw an ability used knows of it, however the reply writes them down', () => {
  for (const line of [
    'Used: Frost Lance | Seen by: Mira, Old Tomas | Why: stopped the cart', 'Used: Frost Lance | Witnessed by: Mira and Old Tomas', 'Used: Frost Lance | Witnesses: Kai, Mira; Old Tomas',
    'Used: Frost Lance in front of Mira and Old Tomas', 'Revealed: Frost Lance -> Mira; Old Tomas (saw it)', 'Revealed: Frost Lance -> Mira / Old Tomas', 'Revealed: Frost Lance -> Mira as well as Old Tomas',
    'Revealed: Frost Lance -> both Mira and Old Tomas saw it flare', 'Revealed: Frost Lance -> Mira, Old Tomas – both saw it', 'Revealed: Frost Lance -> Mira (saw it) | Old Tomas (felt the cold)',
    'Revealed: Frost Lance -> Mira, then Old Tomas', 'Revealed: Frost Lance ->\n- Mira\n- Old Tomas', 'Revealed: Frost Lance -> Mira (saw it)\n- Old Tomas (saw it)',
  ]) assert.deepEqual(witnesses(line).items[0].knownBy, ['Mira', 'Old Tomas'], line);
  const [seen] = witnesses('Used: Frost Lance | Seen by: Mira | Why: stopped the cart').items;
  assert.deepEqual([seen.uses, seen.lastUse.why, seen.history.at(-1).text, seen.history.at(-1).reason], [1, 'stopped the cart', 'Revealed to Mira', 'Seen when it was used']);
  for (const nobody of ['nobody', 'none', 'only Kai', 'names, or nobody', 'no one but Kai']) {
    const [ability] = witnesses(`Used: Frost Lance | Seen by: ${nobody}`).items;
    assert.deepEqual([ability.knownBy, ability.everyone, ability.uses], [[], false, 1], nobody);
  }
});
test('Whoever did not notice, and what is only a doubt, is nobody who knows', () => {
  for (const [said, know] of [['Awareness unconfirmed', []], ['Unknown to all', []], ['n/a', []], ['Not yet revealed', []], ['Undisclosed', []], ['possibly Echidna', []], ['Kai so far', []], ['Kai himself', []], ['Kai, unknown to others', []],
    ['Rem, Ram unaware', ['Rem']], ['Rem (saw it), Ram (asleep)', ['Rem']], ['Rem, Ram (did not notice)', ['Rem']], ['Mira, an unknown man', ['Mira', 'an unknown man']], ['the hidden archer', ['the hidden archer']], ['Mira (she did not expect it)', ['Mira']]]) {
    assert.deepEqual(witnesses(`Used: Frost Lance | Seen by: ${said}`).items[0].knownBy, know, said);
    assert.deepEqual(witnesses(`Learned: Ember Ward | Type: Spell | Known to: ${said}`).items[1].knownBy, know, said);
  }
});
test('"Everyone present" is whoever was in the scene, not the whole world', () => {
  const presentAt = index => index === 5 ? ['Mira', 'Old Tomas'] : [];
  for (const line of ['Used: Frost Lance | Seen by: everyone', 'Used: Frost Lance | Seen by: all of them', 'Used: Frost Lance | Seen by: everyone in the room', 'Revealed: Frost Lance -> everyone present (saw it)', 'Revealed: Frost Lance -> both of them', 'Revealed: Frost Lance -> the whole room', 'Revealed: Frost Lance -> Mira and the others']) {
    const [ability] = witnesses(line, { presentAt }).items;
    assert.deepEqual([ability.knownBy, ability.everyone], [['Mira', 'Old Tomas'], false], line);
  }
  assert.deepEqual(witnesses('Used: Frost Lance | Seen by: everyone').items[0].knownBy, ['everyone present'], 'without a World State, as it was said');
  for (const line of ['Revealed: Frost Lance -> everyone', 'Used: Frost Lance | Seen by: the whole town', 'Revealed: Frost Lance -> the crowd']) assert.equal(witnesses(line, { presentAt }).items[0].everyone, true, line);
});
test('An ability learned and used in one reply counts as used, whichever line comes first', () => {
  const view = witnesses('Used: Ember Ward | Seen by: Mira | Why: kept the rain off\nLearned: Ember Ward | Type: Spell | Known to: only Kai'), ember = view.items.find(item => item.name === 'Ember Ward');
  assert.deepEqual([ember.uses, ember.knownBy, view.dropped, view.events.map(event => event.kind)], [1, ['Mira'], 0, ['learned']]);
});
test('When an ability was last used can be set by hand, and what the story reports later counts on', async () => {
  const replies = entries('Used: Frost Lance | Why: stopped the cart', 5), { state, api, modals } = ui({ 'abilities.items': structuredClone(STORED) }, replies);
  state.host.abilities.times = { 5: '14 Emberfall 812 · 09:10' }; state.host.abilities.latest = 8;
  await handleAbilitiesAction('abilities:edit', { dataset: { id: 'ab_frost' } }, api);
  assert.match(modals.at(-1).body, /<span>Last used<\/span><input name="ab-used" value="14 Emberfall 812 · 09:10"/);
  const form = { 'ab-name': 'Frost Lance', 'ab-known': 'you', 'ab-lost': 'no' }, now = () => state.values['abilities.items'][0];
  const save = value => handleAbilitiesAction('abilities:save', dialog({ ...form, 'ab-used': value }, { ability: 'ab_frost' }), api);
  await save(' 13 Emberfall 812 ·  21:00 ');
  assert.deepEqual([now().lastUse, now().uses], [{ at: 0, when: '13 Emberfall 812 · 21:00', why: 'stopped the cart' }, 1]);
  assert.equal(now().history.at(-1).text, 'Edited by you');
  assert.match(renderAbilities(state), /Used on 13 Emberfall 812 · 21:00\. Stopped the cart/);
  assert.match(abilitiesPrompt(abilitiesView(state), { user: 'Kai', latest: 8 }), /\n  Last used: 13 Emberfall 812 · 21:00 \(stopped the cart\)\n/, 'without a number of messages that no longer fits');
  assert.deepEqual(normalizeAbilities(state.values['abilities.items'], { strict: true })[0].lastUse, now().lastUse);
  // The next use counts on.
  state.host.abilities.replies = [...replies, ...entries('Used: Frost Lance', 9)]; state.host.abilities.times[9] = '15 Emberfall 812 · 08:00';
  const next = abilitiesView(state).items[0];
  assert.deepEqual([next.uses, next.lastUse], [2, { at: 10, when: '15 Emberfall 812 · 08:00' }]);
  await save('');
  assert.deepEqual([now().lastUse, now().uses], [undefined, undefined], 'left empty: not used yet');
  assert.doesNotMatch(renderAbilities(state), /ab-used/);
  await save('Message 4');
  assert.deepEqual([now().lastUse, now().uses], [{ at: 4 }, 1]);
  await save('before the festival');
  assert.match(renderAbilities(state), /Used before the festival/);
});
