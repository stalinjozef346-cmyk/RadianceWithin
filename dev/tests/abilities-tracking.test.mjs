// Abilities in a chat: the first fill, every way a reply may report a use, a
// reveal or a change, what never counts as the player's ability, the pop-up's
// tab, and the author's own switches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderAbilitiesLive } from '../extension/ui/abilities-live.js';
import { abilitiesPrompt, abilitiesReplyEntries, normalizeAbility, parseAbilitiesReply, projectAbilities, usedText } from '../extension/ui/abilities-model.js';
import { attachAbilities } from '../extension/native-abilities.js';
import { renderAbilities, handleAbilitiesAction, abilitiesView } from '../extension/ui/abilities.js';
import { validateValues, freshChatState, freshState, normalizeState } from '../extension/ui/workspace-state.js';
import { renderWorldCard } from '../extension/host-world-card.js';
import { projectWorld, storedWorld } from '../extension/ui/world-model.js';

const block = lines => `The story goes on.\n\n<!--\n<Abilities_Update>\n${[].concat(lines).join('\n')}\n</Abilities_Update>\n-->`;
const entries = (lines, index = 4, date = `d${index}`) => { const mes = block(lines); return abilitiesReplyEntries({ send_date: date, mes }, parseAbilitiesReply(mes), index); };
const SHAMAK = { id: 'ab_shamak', name: 'Shamak', type: 'Spell', level: 'Novice', does: 'A black cloud.' };
const GREAT = { id: 'ab_great', name: 'Greater Shamak', type: 'Spell' };
const view = (lines, items = [], options = {}) => projectAbilities(items, entries(lines), { playerNames: ['Natsuki Subaru'], ...options });
const names = result => result.items.map(item => item.name);

test('A chat with no abilities asks once for everything the player already has; any answer settles it', () => {
  const empty = projectAbilities([], [], { filled: false });
  assert.equal(empty.started, false);
  const asked = abilitiesPrompt(empty, { user: 'Subaru' });
  assert.match(asked, /write down every ability Subaru already has: each named spell, barrier, aura, blessing, curse, spirit contract, sword art or other combat technique, and each power unique to Subaru, as the persona, the character card, the status block, the lore and the story so far give them/);
  assert.match(asked, /Pros: what makes it strong \| Drawbacks: where it falls short and what it takes from Subaru \| Cost: what it costs \| Limitations: when it cannot be used[\s\S]*Fill in every part in a few words/);
  assert.match(asked, /Never list an everyday skill \(cooking, a language, fitness\), a whole kind of magic \(fire magic\), a magic stat \(gate, mana pool\), another character's ability/);
  assert.match(asked, /a secret power unknown to both Subaru and the status block/);
  assert.ok(asked.length < 1900, asked.length);
  // Without permission to add, nothing is asked.
  assert.equal(abilitiesPrompt(empty, { user: 'Subaru', tracking: false }), '');
  // The template itself, sent back unfilled, answers nothing.
  assert.equal(projectAbilities([], entries('Learned: New ability | Type: Spell | Does: what it does'), { filled: false }).started, false);
  for (const line of ['No abilities', 'No abilities.', 'None', 'Learned: none', 'Learned: Moon Step | Type: Skill']) assert.equal(view(line, [], { filled: false }).started, true, line);
  assert.deepEqual(names(view('No abilities', [], { filled: false })), []);
  assert.deepEqual(names(view(['Learned: None', 'Learned: Nothing'])), []);
  // Afterwards only something new is asked for, in a short note.
  const settled = abilitiesPrompt(view('No abilities', [], { filled: false }), { user: 'Subaru' });
  assert.match(settled, /Only if this reply gives Subaru a new ability/);
  assert.ok(settled.length < 1300, settled.length);
  // Asked again with abilities already listed, a reply adds only what is missing.
  const again = abilitiesPrompt(projectAbilities([SHAMAK], [], { filled: false }), { user: 'Subaru' });
  assert.match(again, /This time, also write one Learned line for each ability above that lacks a part, with the missing parts, and for each ability Subaru already has that is missing above: each named spell/);
  assert.doesNotMatch(abilitiesPrompt(projectAbilities([SHAMAK], []), { user: 'Subaru' }), /This time/);
});

test('A new ability keeps its parts and who already knows it apart, however the line is written', () => {
  const [full] = view('Learned: Shamak | Type: Yin spell | Level: Novice | Does: Bursts into black fog. | Cost: Drains the gate | Limits: N/A | Pros: none | Known to: Rem and Puck | Why: taught by Puck').items;
  assert.deepEqual([full.name, full.type, full.level, full.does, full.cost, full.limits, full.pros, full.knownBy, full.history.at(-1).reason], ['Shamak', 'Yin spell', 'Novice', 'Bursts into black fog.', 'Drains the gate', '', '', ['Rem', 'Puck'], 'taught by Puck']);
  for (const [line, known] of [['Learned: Shamak | Known to: Rem', ['Rem']], ['Learned: Shamak | Does: fog | Who knows: only Subaru', []], ['Learned: Shamak | Known by: nobody', []], ['Learned: Shamak | Known to: only Natsuki Subaru', []]]) assert.deepEqual(view(line).items[0].knownBy, known, line);
  assert.equal(view('Learned: Shamak | Known to: everyone').items[0].everyone, true);
  assert.equal(view('Learned: Moon Step | Type: Skill | Cost: none').items[0].cost, 'None', 'costing nothing is worth knowing');
  // Parts on lines of their own belong to the ability above them.
  const [lines] = view(['Learned: Shamak', '- Type: Spell', '- Does: fog', '- Cost: mana', '- Known to: Rem']).items;
  assert.deepEqual([lines.type, lines.does, lines.cost, lines.knownBy], ['Spell', 'fog', 'mana', ['Rem']]);
  assert.deepEqual(names(view('Learned: Shamak, Murak')), ['Shamak', 'Murak']);
  for (const line of ['New ability: Shamak | Does: fog', 'Ability: Shamak | Does: fog', 'Natsuki Subaru.Learned: Shamak | Does: fog']) assert.deepEqual(names(view(line)), ['Shamak'], line);
});

test('Only the player’s own abilities are kept: never another character’s, never an item', () => {
  for (const line of ['Rem.Learned: Al Huma | Does: ice', 'Learned: Al Huma | Does: ice | Who: Rem', 'Learned: Phone flash | Type: Item | Does: blinds']) assert.deepEqual(names(view(line)), [], line);
  assert.equal(view('Rem.Lost: Shamak', [SHAMAK]).items[0].lost, false);
});

test('Everyday skills, whole kinds of magic and mana stats are no abilities; a named spell, a sword art or a unique power is', () => {
  // As a live reply wrote them (2026-12-22).
  for (const line of ['Learned: Physical conditioning | Type: Physical skill | Does: Provides above-average muscular strength | Limits: No magical reinforcement', 'Learned: Sewing | Type: Craft | Does: Repairs clothing', 'Learned: Cooking | Type: Culinary skill', 'Learned: Astronomy | Type: Knowledge', 'Learned: Deductive reasoning | Type: Analytical skill', 'Learned: Spoken Lugunican | Type: Language | Level: Fluent', 'Learned: Japanese literacy | Type: Language', 'Learned: Silver polishing | Type: Domestic skill', 'Learned: Cooking',
    'Learned: Yin Magic | Type: Magical affinity', 'Learned: Fire magic', 'Learned: Water Magic Affinity', 'Learned: Yin Attribute', 'Learned: Magic', 'Learned: Mana Gate | Type: Magical aptitude', 'Learned: Gate (D-Rank)', 'Learned: Mana Pool | Type: Magical capacity'])
    assert.deepEqual([names(view(line)), view(line).events, view(line).started], [[], [], true], line);
  for (const line of ['Learned: Basic Kendo | Type: Martial technique', 'Learned: Spirit Affinity | Type: Innate affinity | Level: High (A-Rank)', 'Learned: Blood Magic Seal | Type: Spell', 'Learned: Gate of Thorns | Type: Barrier', 'Learned: Language of Spirits | Type: Blessing', 'Learned: Soul Stitching | Type: Craft | Does: Sews wounds shut with mana', 'Learned: Flowing Blade | Type: Sword art', 'Learned: Forbidden Lore | Type: Arcane knowledge', 'Learned: Moon Step | Type: Skill'])
    assert.equal(names(view(line)).length, 1, line);
  // Using one is no news either, and one you added yourself is yours to keep.
  const later = projectAbilities([], [...entries('Learned: Sewing | Type: Craft', 4), ...entries(['Used: Sewing | Why: mended a hem', 'Revealed: Sewing -> Rem (she watched)', 'Used: Cooking', 'Revealed: Mana Gate -> Beatrice (she examined it)', 'Changed: Yin Magic | Limits: none'], 6)]);
  assert.deepEqual([later.items, later.events, later.dropped], [[], [], 0]);
  assert.equal(view('Used: Sewing | Why: a hem', [{ id: 'ab_sew', name: 'Sewing', type: 'Craft' }]).items[0].uses, 1);
});

test('A later answer fills the parts an ability lacks and changes none it has; cons are drawbacks', () => {
  const [gate] = view('Learned: Spirit Affinity | Type: Innate | Does: something else | Pros: Safe to draw on | Cost: Mana', [{ id: 'ab_gate', name: 'Spirit Affinity', does: 'Spirits listen.', drawbacks: 'Strain' }]).items;
  assert.deepEqual([gate.does, gate.pros, gate.cost, gate.drawbacks, gate.history.at(-1).text], ['Spirits listen.', 'Safe to draw on', 'Mana', 'Strain', 'Filled in Type, Pros, Cost']);
  for (const [line, drawbacks] of [['Learned: Murak | Cons: Slow | Drawbacks: Tiring', 'Slow\nTiring'], ['Learned: Murak | Cons: none | Drawbacks: Tiring', 'Tiring'], ['Learned: Murak | Drawbacks: Tiring | Cons: None', 'Tiring'], ['Learned: Murak | Weaknesses: Slow', 'Slow']]) assert.equal(view(line).items[0].drawbacks, drawbacks, line);
});

test('The same ability said another way is not a second one, and a longer name is another ability', () => {
  assert.equal(view('Changed: the Shamak spell | Cost: half', [SHAMAK]).items[0].cost, 'half');
  assert.equal(view('Lost: Shamak spell (sealed)', [SHAMAK, GREAT]).items[0].lost, true);
  assert.deepEqual(names(view('Learned: Shamak spell | Limits: once a day', [SHAMAK])), ['Shamak']);
  assert.deepEqual(names(view('Learned: Shadow Steps | Does: x', [{ id: 'ab_step', name: 'Shadow Step' }])), ['Shadow Step']);
  assert.deepEqual(names(view('Learned: Shamak | Does: fog', [GREAT])), ['Greater Shamak', 'Shamak']);
  // A new name keeps the ability and its past.
  const [renamed] = view('Changed: Shamak | Name: El Shamak | Level: Novice -> Adept | Why: a breakthrough', [SHAMAK]).items;
  assert.deepEqual([renamed.id, renamed.name, renamed.level, renamed.history.at(-1).text], ['ab_shamak', 'El Shamak', 'Adept', 'Renamed from Shamak, Level: Adept (was Novice)']);
});

test('Using an ability is remembered with its story time, so a limit can hold', () => {
  const timeAt = index => ({ 4: '14 May 492 · 17:49', 6: '15 May 492 · 09:00' })[index] || '';
  const twice = projectAbilities([SHAMAK], [...entries(['Used: Shamak | Why: to blind the thief', 'Used: Shamak'], 4), ...entries('Cast: Shamak on the guard', 6)], { timeAt });
  const [used] = twice.items;
  assert.deepEqual([used.uses, used.lastUse], [2, { at: 7, when: '15 May 492 · 09:00', why: 'on the guard' }]);
  assert.equal(usedText(used), 'Used 2 times, last on 15 May 492 · 09:00');
  assert.equal(used.history.length, 0, 'a use is no change');
  assert.equal(twice.lastUpdate, 7);
  const prompt = abilitiesPrompt(twice, { user: 'Subaru', latest: 10 });
  assert.match(prompt, /  Last used: 15 May 492 · 09:00, 3 messages ago \(on the guard\)\. Used 2 times so far\n  Who knows: only Subaru/);
  assert.match(prompt, /its limitations hold; where one counts uses or time, go by when it was last used/);
  // Something that is no recorded ability is left out, and said so.
  const other = view('Used: Murak', [SHAMAK]);
  assert.deepEqual([other.items[0].lastUse, other.events.at(-1)], [undefined, { kind: 'unknown', at: 5, name: 'Murak' }]);
});

test('Improving without a number, and every way of writing a reveal, is kept', () => {
  assert.deepEqual(view('Improved: Shamak (an hour of practice)', [SHAMAK]).items[0].history.at(-1), { kind: 'changed', at: 5, text: 'Improved', reason: 'an hour of practice' });
  assert.equal(view('Level up: Shamak | Level: Adept', [SHAMAK]).items[0].level, 'Adept');
  assert.equal(view('Changed: Shamak', [SHAMAK]).items[0].history.length, 0, 'a change that says nothing is none');
  assert.equal(view('Changed: Shamak | Limits: none', [{ ...SHAMAK, limits: 'once a day' }]).items[0].limits, '');
  for (const line of ['Revealed: Shamak -> Rem (saw it)', 'Revealed: Shamak | Known to: Rem | Why: saw it', 'Revealed: Shamak | Who: Rem', 'Revealed: Shamak - Rem', 'Revealed: Shamak: Rem', 'Revealed: Shamak to Rem', 'Changed: Shamak | Known to: Rem']) assert.deepEqual(view(line, [SHAMAK]).items[0].knownBy, ['Rem'], line);
});

test('Body State is asked to carry what an ability does to the body, only while it is tracked', () => {
  const list = projectAbilities([SHAMAK], []);
  assert.match(abilitiesPrompt(list, { user: 'Subaru', body: true }), /report that in Body_Update as well/);
  assert.doesNotMatch(abilitiesPrompt(list, { user: 'Subaru' }), /Body_Update/);
});

test('Saved chats: a new chat asks for the first fill, an older one with abilities does not, and uses are kept', () => {
  const fresh = freshChatState().values;
  assert.equal(fresh['abilities.filled'], false);
  const { ['abilities.filled']: filled, ...older } = fresh;
  assert.equal(filled, false);
  assert.equal(validateValues(older, { strict: false })['abilities.filled'], false);
  assert.equal(validateValues({ ...older, 'abilities.items': [SHAMAK] }, { strict: false })['abilities.filled'], true);
  const used = { ...SHAMAK, uses: 3, lastUse: { at: 7, when: '14 May · 17:49', why: 'to hide' } };
  const kept = validateValues({ ...fresh, 'abilities.items': [used] }, { strict: true })['abilities.items'][0];
  assert.deepEqual([kept.uses, kept.lastUse], [3, used.lastUse]);
  assert.equal(validateValues({ ...fresh, 'abilities.items': [{ ...used, lastUse: 'yesterday' }] }, { strict: false })['abilities.items'][0].lastUse, undefined);
  assert.ok(normalizeState({ values: { ...fresh, 'abilities.items': [used] } }));
});

const page = (values, replies, host = {}) => {
  const state = { nativeMode: true, host: { abilities: { replies, user: 'Subaru', latest: 8 }, worldState: { replies: [{ index: 4, ops: [{ op: 'scene', field: 'clock', value: '17:49' }] }] }, ...host }, subtabs: {}, values: { ...structuredClone(freshState().values), 'abilities.items': [], 'abilities.filled': false, ...values } };
  const toasts = [], modals = [];
  return { state, toasts, modals, api: { state, toast: text => toasts.push(text), modal: options => modals.push(options), closeModal() {}, changed() {}, render() {} } };
};
const act = (name, api, dataset = {}) => handleAbilitiesAction(`abilities:${name}`, { dataset }, api);

test('The page says what comes next, shows uses and the whole history, and can ask for everything again', async () => {
  const waiting = page({}, []);
  assert.match(renderAbilities(waiting.state), /The next one writes down every power your character already has/);
  assert.doesNotMatch(renderAbilities(waiting.state), /abilities:refill/);
  const story = entries(['Learned: Shamak | Type: Spell | Level: Novice', 'Used: Shamak | Why: to hide', 'Improved: Shamak (practice)'], 4);
  const { state, api, toasts } = page({}, story);
  const html = renderAbilities(state);
  assert.match(html, /<p class="ab-used">[\s\S]*?<span>Used at 17:49\. To hide<\/span>/);
  assert.match(html, /<details class="ab-history"><summary>[\s\S]*Improved: practice[\s\S]*2 changes[\s\S]*Message 5 · Practice/);
  assert.match(html, /the last one in reply 5/);
  await act('refill', api);
  assert.match(toasts.at(-1), /Nothing here is removed/);
  assert.deepEqual([state.values['abilities.filled'], state.values['abilities.tailIndex'], state.values['abilities.items'].length], [false, -1, 1]);
  assert.match(renderAbilities(state), /The next one also adds any power your character already has that is missing here, and fills in the parts left empty/);
  assert.match(renderAbilities(state), /the last one in reply 5/, 'taking the replies in does not lose the last one');
  await act('prompt', api);
  // The next reply's answer counts, and what was already taken in does not count twice.
  state.host.abilities.replies = [...story, ...entries(['Learned: Shamak | Type: Spell', 'Learned: Moon Step | Type: Skill'], 6)];
  const after = abilitiesView(state);
  assert.deepEqual([names(after), after.started, after.items[0].uses], [['Shamak', 'Moon Step'], true, 1]);
});

test('Removing every ability by hand does not make the story write them down again', async () => {
  const { state, api } = page({}, entries('Learned: Shamak | Type: Spell', 4));
  await act('remove-confirm', api, { id: abilitiesView(state).items[0].id });
  assert.deepEqual([state.values['abilities.items'], state.values['abilities.filled'], abilitiesView(state).started], [[], true, true]);
});

test('Replies written while the story could not change abilities count for nothing afterwards', async () => {
  const before = entries('Learned: Shamak | Type: Spell', 4);
  const { state, api } = page({}, before);
  await act('tracking', api);
  state.host.abilities.replies = [...before, ...entries('Learned: Murak | Type: Spell', 6)];
  assert.deepEqual(names(abilitiesView(state)), ['Shamak']);
  await act('tracking', api);
  assert.deepEqual(names(abilitiesView(state)), ['Shamak']);
  state.host.abilities.replies.push(...entries('Learned: Minya | Type: Spell', 8));
  assert.deepEqual(names(abilitiesView(state)), ['Shamak', 'Minya']);
});

function host(values, chat = []) {
  const slot = [], events = new Map();
  const types = Object.fromEntries(['GENERATION_STARTED', 'GENERATION_ENDED', 'CHAT_CHANGED'].map(name => [name, name]));
  const ctx = { chat, name1: 'Natsuki Subaru', eventTypes: types, setExtensionPrompt(...args) { slot.push(args); }, eventSource: { on(name, fn) { events.set(name, [...(events.get(name) || []), fn]); }, off() {} } };
  const abilities = attachAbilities({ getContext: () => ctx, currentScope: () => 'A', storage: { getItem: () => JSON.stringify({ values }) }, isReleaseSelected: async () => true });
  return { abilities, ctx, start: async (type = 'normal') => { for (const fn of events.get('GENERATION_STARTED')) await fn(type, {}, false); return slot.at(-1)[1]; } };
}
const story = (lines, n, clock = '') => ({ is_user: false, send_date: `r${n}`, swipe_id: 0, mes: `${clock ? `<!--\n<World_Update>\nClock: ${clock}\n</World_Update>\n-->\n` : ''}${block(lines)}` });

test('In a chat, the first reply is asked for everything, a swipe of it is asked again, and the pop-up reads the same list', async () => {
  const values = freshChatState().values;
  const f = host(values, [{ is_user: true, mes: 'Hello.' }]);
  assert.match(await f.start(), /No abilities of Natsuki Subaru are recorded yet/);
  assert.equal(f.abilities.view().view.started, false);
  f.ctx.chat.push(story(['Learned: Shamak | Type: Spell | Known to: Puck'], 1, '17:49'));
  assert.match(await f.start('swipe'), /No abilities of Natsuki Subaru are recorded yet/);
  assert.match(await f.start(), /- Shamak \(Spell\)\n  Who knows: Natsuki Subaru and Puck/);
  f.ctx.chat.push({ is_user: true, mes: 'Shamak!' }, story(['Used: Shamak | Why: to slip away'], 2, '18:05'), { is_user: true, mes: 'I run.' });
  const live = f.abilities.view();
  assert.deepEqual([live.latest, live.tracking, live.view.items[0].uses, live.view.items[0].lastUse], [4, true, 1, { at: 4, when: '18:05', why: 'to slip away' }]);
  assert.match(await f.start(), /Last used: 18:05, in the previous reply \(to slip away\)[\s\S]*report that in Body_Update as well/);
  assert.equal(host({ ...values, 'abilities.enabled': false }).abilities.view(), null);
});

test('What only blocks an ability for now seals it, and it comes back', () => {
  const start = ['Learned: Shamak | Type: Spell | Level: Novice', 'Learned: Frost Lance | Type: Spell'];
  const seen = (...replies) => projectAbilities([], [start, ...replies].map((lines, n) => ({ ...parseAbilitiesReply(story(lines).mes), key: `r${n}`, index: n * 2 + 1 })), { playerNames: ['Subaru'] });
  const shamak = view => view.items.find(item => item.name === 'Shamak');
  // As its own line, as a loss that says so, and as a change that says so.
  for (const said of ['Sealed: Shamak (a mage-restraint around the wrist)', 'Suppressed: Shamak | Why: a mage-restraint around the wrist', 'Lost: Shamak (temporarily, by the mage-restraint around the wrist)',
    'Changed: Shamak | Level: Novice | Why: Temporarily suppressed while the mage-restraint around the wrist is worn.', 'Changed: Shamak | Limitations: Temporarily suppressed while the mage-restraint around the wrist is worn']) {
    const view = seen([said]), item = shamak(view);
    assert.deepEqual([item.lost, item.sealed, item.level, view.dropped], [true, true, 'Novice', 0], said);
    assert.match(abilitiesPrompt(view, { user: 'Subaru' }), /- Shamak \(Spell, Novice\) \[SEALED for now: cannot be used/);
    const page = renderAbilitiesLive({ view, tracking: true, latest: 4, user: 'Subaru' });
    assert.match(page, /rp-ability-lost">Sealed</);
    assert.match(page, /1 sealed/);
    assert.match(page, /sealed for now/);
    const back = shamak(seen([said], ['Regained: Shamak (the restraint came off)']));
    assert.deepEqual([back.lost, back.sealed], [false, undefined], said);
  }
  assert.match(abilitiesPrompt(seen(['Sealed: Shamak (a mage-restraint)']), { user: 'Subaru' }), /SEALED for now: cannot be used, a mage-restraint\]/);
  // Gone for good is lost, and a seal can turn into that.
  assert.deepEqual([shamak(seen(['Lost: Shamak (his Gate was destroyed)'])).lost, shamak(seen(['Lost: Shamak (his Gate was destroyed)'])).sealed], [true, undefined]);
  assert.equal(shamak(seen(['Sealed: Shamak (a collar)'], ['Lost: Shamak (his Gate was destroyed)'])).sealed, undefined);
  // A limit of the ability itself is no seal, nor is a change for another reason.
  for (const said of ['Changed: Shamak | Limitations: Becomes unusable for an hour after three casts', 'Changed: Shamak | Level: Adept | Why: practice until midnight', 'Improved: Shamak (he held it until the smoke blocked the door)']) assert.equal(shamak(seen([said])).lost, false, said);
  // Saved and read back, it is still sealed.
  assert.equal(normalizeAbility({ id: 'ab_x', name: 'Shamak', lost: true, sealed: true }).sealed, true);
  assert.equal(normalizeAbility({ id: 'ab_x', name: 'Shamak', lost: false, sealed: true }).sealed, undefined);
});

test('A use keeps the date too when only the status block of the replies says the day', () => {
  const status = clock => `### WORLD STATE ###\nDay: 2 | Date: May 2 | Time: ${clock} (Evening)\n***\n`;
  const values = { ...freshChatState().values, 'world.card': [{ label: 'Date', feeds: 'date', show: true }] };
  const chat = [{ is_user: true, mes: 'Shamak!' }, { ...story(['Learned: Shamak | Type: Spell', 'Used: Shamak'], 1, '18:08') }];
  chat[1].mes = status('18:08') + chat[1].mes;
  const f = host(values, chat), when = f.abilities.view().view.items[0].lastUse.when;
  assert.match(when, /May 2.*18:08/);
  assert.deepEqual(f.abilities.read().times, { 1: when });
});

test('The pop-up has an Abilities tab after Body State, with what the reply changed and each ability folded', () => {
  const data = { active: true, tracking: true, parts: {}, off: [], user: 'Subaru', view: projectWorld(storedWorld({}), []) };
  const scene = { blocks: [{ id: 'world' }, { id: 'inventory' }, { id: 'quests' }, { id: 'body' }, { id: 'bonds' }], panels: {} };
  const tabs = html => [...html.matchAll(/data-rw-tab="([^"]+)"/g)].map(match => match[1]);
  const values = freshState().values;
  assert.ok(!tabs(renderWorldCard(data, { scene, values })).includes('abilities'), 'switched off, there is no tab');
  const items = projectAbilities([{ ...SHAMAK, limits: 'Once a day', cost: 'Mana', drawbacks: 'Leaves you drained', cons: 'Blinds friends too', pros: 'Blinds a group' }, { ...GREAT, lost: true }], [...entries('Revealed: Shamak -> Rem (she saw the smoke)', 4), ...entries(['Used: Shamak | Why: to hide', 'Changed: Shamak | Level: Adept'], 6)], { timeAt: () => '17:49' });
  const abilities = { view: items, tracking: true, latest: 7, user: 'Subaru' };
  const html = renderWorldCard(data, { scene, values, abilities, tab: 'abilities' });
  assert.deepEqual(tabs(html), ['world', 'layout', 'inventory', 'quests', 'body', 'abilities']);
  assert.match(html, /title="Abilities: 1 ability you can use"/);
  assert.match(html, /This reply<\/span><ul><li class="" title="To hide"><span>Shamak<\/span><b>used<\/b><\/li><li class=""><span>Shamak<\/span><b>level: Adept \(was Novice\)<\/b><\/li><\/ul>/);
  assert.match(html, /<h3>Shamak<\/h3><span class="rp-ability-type">Spell · Adept<\/span>[\s\S]*Known to Rem[\s\S]*<dt>Last used<\/dt><dd>Used at 17:49\. To hide<\/dd>/);
  assert.match(html, /<details data-rp-keep="ability:ab_shamak"><summary data-focus-key="ability:ab_shamak"><span>History<\/span>/);
  assert.match(html, /class="rp-ability is-lost"[\s\S]*Greater Shamak[\s\S]*<span class="rp-ability-lost">Lost<\/span>/);
  // Pros, Drawbacks, Cost and Limitations, in that order; what an older save kept as cons is a drawback.
  assert.match(html, /<dt>Pros<\/dt><dd>Blinds a group<\/dd><\/div><div class="is-drawback"><dt>Drawbacks<\/dt><dd>Blinds friends too\nLeaves you drained<\/dd><\/div><div class="is-cost"><dt>Cost<\/dt><dd>Mana<\/dd><\/div><div class="is-limit"><dt>Limitations<\/dt><dd>Once a day<\/dd><\/div><div class="is-used"><dt>Last used/);
  assert.doesNotMatch(html, /data-rp-picture|abilities:picture/, 'an image is set on the Abilities page only');
  assert.match(html, /data-nav="abilities"/);
  // A first fill is one line, and being added is no history worth a fold.
  const filled = renderWorldCard(data, { scene, values, tab: 'abilities', abilities: { view: projectAbilities([], entries(['One', 'Two', 'Three', 'Four', 'Five'].map(name => `Learned: ${name} | Type: Skill`))), tracking: true, latest: 5, user: 'Subaru' } });
  assert.match(filled, /<ul><li class="is-gain"><span>5 abilities<\/span><b>new<\/b><\/li><\/ul>/);
  assert.doesNotMatch(filled, /data-rp-keep/);
  const empty = renderWorldCard(data, { scene, values, tab: 'abilities', abilities: { view: projectAbilities([], [], { filled: false }), tracking: true, latest: null, user: 'Subaru' } });
  assert.match(empty, /The next story reply writes down every power your character already has/);
});

const told = (...replies) => projectAbilities([], replies.map((lines, n) => ({ ...parseAbilitiesReply(block(lines)), key: `r${n}`, index: n * 2 + 1 })), { playerNames: ['Ari Vale'] });
test('A name with a colon or a dash in it is one name: two forms of one art are two abilities', () => {
  const forms = told(['Learned: Water Breathing: First Form | Type: Sword art | Does: a flat, fast cut', 'Learned: Water Breathing: Second Form | Type: Sword art | Does: a vertical wheel', 'Learned: Blade Dance - Third Moon | Type: Sword art | Does: x', 'Learned: Hado #31: Shakkaho | Type: Spell', 'Learned: Bankai: Tensa Zangetsu', 'Learned: 水の呼吸: 壱ノ型 | Type: Sword art | Does: 水平斬り'],
    ['Used: Water Breathing: Second Form | Why: to cut the rope', 'Used: Hado #31: Shakkaho on the thief', 'Lost: Blade Dance - Third Moon (the wrist is ruined)', 'Changed: Water Breathing: First Form | Level: Adept | Why: training', 'Used: Water Breathing: Third Form']);
  assert.deepEqual(names(forms), ['Water Breathing: First Form', 'Water Breathing: Second Form', 'Blade Dance - Third Moon', 'Hado #31: Shakkaho', 'Bankai: Tensa Zangetsu', '水の呼吸: 壱ノ型']);
  const [first, second, dance, hado] = forms.items;
  assert.deepEqual([first.does, first.level, first.uses, first.history.at(-1).reason], ['a flat, fast cut', 'Adept', undefined, 'training']);
  assert.deepEqual([second.does, second.uses, second.lastUse.why, hado.uses, hado.lastUse.why], ['a vertical wheel', 1, 'to cut the rope', 1, 'on the thief']);
  assert.deepEqual([dance.lost, dance.sealed, dance.history.at(-1).reason], [true, undefined, 'the wrist is ruined']);
  assert.equal(forms.dropped, 1, 'a form that is not on record is not another one');
  // A form that is the only one so far does not stand for the next.
  assert.equal(told('Learned: Water Breathing: First Form | Does: x', 'Lost: Water Breathing: Second Form').items[0].lost, false);
  // What stands behind the name can still be what it does, or the reason.
  const [ward, step] = told(['Learned: Ember Ward - a shell of warm air | Type: Barrier', 'Learned: Moon Step: a stride between two shadows | Does: moves the caster'], ['Used: Ember Ward - to hold the door', 'Lost: Moon Step: the seal broke']).items;
  assert.deepEqual([ward.name, ward.does, ward.lastUse.why, step.name, step.does, step.lost], ['Ember Ward', 'a shell of warm air', 'to hold the door', 'Moon Step', 'moves the caster', true]);
});

test('Lost is lost unless the reason says it is only for now', () => {
  const state = (...said) => { const [item] = told('Learned: Hollow Step | Does: x', ...said).items; return item.sealed ? 'sealed' : item.lost ? 'lost' : 'usable'; };
  for (const [said, wanted] of [['Lost: Hollow Step (knee crushed for good while shielding Mira)', 'lost'], ['Lost: Hollow Step (given up forever to seal the rift)', 'lost'], ['Lost: Hollow Step (burned out while shielding Mira)', 'lost'], ['Lost: Hollow Step (she held on until the knee gave out)', 'lost'], ['Lost: Hollow Step (sealed forever by the priest)', 'lost'], ['Sealed: Hollow Step (permanently, by the priest)', 'lost'],
    ['Lost: Hollow Step (temporarily, by the collar)', 'sealed'], ['Lost: Hollow Step (gone for now)', 'sealed'], ['Lost: Hollow Step (until the next full moon)', 'sealed'], ['Lost: Hollow Step - sealed by the priest', 'sealed'], ['Lost: Hollow Step (while the collar is on)', 'sealed'], ['Sealed: Hollow Step (a collar)', 'sealed'],
    ['Changed: Hollow Step | Cost: 5 Mana | Why: it is no longer sealed by the collar', 'usable'], ['Changed: Hollow Step | Cost: 5 Mana | Why: not blocked by the collar', 'usable'], ['Changed: Hollow Step | Why: now sealed by the collar', 'sealed']]) assert.equal(state(said), wanted, said);
  // Learned anew after it was lost, it can be used again; what is only sealed still needs its seal gone.
  const [again] = told('Learned: Hollow Step | Does: x', 'Lost: Hollow Step (the knee is ruined)', 'Learned: Hollow Step | Type: Technique | Does: y | Why: relearned with the new knee').items;
  assert.deepEqual([again.lost, again.type, again.does, again.history.filter(entry => entry.kind === 'regained').map(entry => entry.reason)], [false, 'Technique', 'x', ['relearned with the new knee']]);
  assert.equal(state('Sealed: Hollow Step (a collar)', 'Learned: Hollow Step | Type: Technique'), 'sealed');
});

test('Nobody, the player alone and words in brackets are no people who know', () => {
  const known = (...said) => { const view = told(...said); return [...view.items[0].knownBy, ...(view.dropped ? [`dropped ${view.dropped}`] : [])]; };
  for (const [who, wanted] of [['Ari only', []], ['Ari alone', []], ['only Ari', []], ['no one else', []], ['nobody but Ari', []], ['None besides Ari', []], ['herself', []], ['Ari (nobody else)', []], ['Ari and no one else', []], ['no one but Mira', ['Mira']], ['Mira only', ['Mira']], ['Mira (she saw it, twice), Tomas (told by Mira)', ['Mira', 'Tomas']], ['Mira, Old Tomas and the smith', ['Mira', 'Old Tomas', 'the smith']]]) {
    assert.deepEqual(known(`Learned: Ember Ward | Does: x | Known to: ${who}`), wanted, who);
    assert.deepEqual(known('Learned: Ember Ward | Does: x', `Revealed: Ember Ward -> ${who}`), wanted, `-> ${who}`);
    assert.deepEqual(known('Learned: Ember Ward | Does: x', `Revealed: Ember Ward to ${who}`), wanted, `to ${who}`);
    assert.deepEqual(known('Learned: Ember Ward | Does: x', `Revealed: Ember Ward | Known to: ${who}`), wanted, `| ${who}`);
  }
  assert.deepEqual(known('Learned: Path to Ruin | Does: x', 'Revealed: Path to Ruin to no one', 'Revealed: Path to Ruin | Known to: nobody'), []);
  assert.match(abilitiesPrompt(told('Learned: Ember Ward | Does: x', 'Revealed: Ember Ward -> no one'), { user: 'Ari' }), /Who knows: only Ari/);
});

test('an ability written down in another language is asked for once more, in English', () => {
  const first = 'Learned: Невидимая Рука | Type: Authority | Does: Невидимая рука бьёт или хватает | Pros: Никто не видит удара | Cost: Один раз за бой | Known to: only Ari';
  const lines = [first, 'Learned: Al Shamac | Type: Spell | Does: Sends the target into another dimension | Cost: 10 Mana', 'Learned: Płomienna Lanca | Does: Ciska włócznię, która się nie gasi | Cost: dużo many', 'Learned: Café Trick | Does: Pulls a coin from behind an ear'];
  const asked = view => abilitiesPrompt(view, { user: 'Ari' }).split('\n').filter(line => line.startsWith('- Not in English yet'));
  const before = told(lines);
  assert.equal(asked(before).length, 1);
  assert.match(asked(before)[0], /yet: Невидимая Рука, Płomienna Lanca\. In this reply, also write each of them anew in English, with nothing else about it changed: Changed: Невидимая Рука \| Name: its English name/);
  assert.equal(asked(told([lines[1], lines[3]])).length, 0, 'a foreign name in our letters, or one such word, is no other language');
  assert.equal(abilitiesPrompt(before, { user: 'Ari', tracking: false }).includes('Not in English yet'), false);
  const after = told(lines, ['Changed: Невидимая Рука | Name: Unseen Hand | Does: An unseen hand strikes or grabs | Pros: Nobody sees the blow | Cost: Once per fight', 'Changed: Płomienna Lanca | Name: Flame Lance | Does: Throws a lance that does not go out | Cost: a lot of mana']);
  assert.deepEqual(after.items.map(item => item.name).sort(), ['Al Shamac', 'Café Trick', 'Flame Lance', 'Unseen Hand']);
  assert.equal(asked(after).length, 0);
  // Five of them are not all asked for at once.
  assert.match(asked(told(['Рука', 'Нога', 'Глаз', 'Голос', 'Тень'].map(name => first.replace('Невидимая Рука', name))))[0], /yet: Рука, Нога, Глаз\. /);
});
