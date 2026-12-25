// NPC Relationships in the story: reading reports from replies, truth apart
// from what the player's character knows, what the AI receives, own edits next
// to story reports, the switches, and the ties to the other systems.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bondOf, parseRelationsReply, playerWords, projectRelations, relationsPrompt, relationsReplyEntries, tieOf, toneOf, withoutRelation } from '../extension/ui/relations-tracking.js';
import { RELATIONSHIP_LIMITS, normalizeRelationshipData, relationshipLabel, relationshipView } from '../extension/ui/npc-relationship-model.js';
import { handleNPCRelationshipAction, invalidateNPCRelationshipTransientState, renderNPCRelationships } from '../extension/ui/npc-relationships.js';
import { attachRelations, recurring, silenceAfter } from '../extension/native-relations.js';
import { withoutSecretBlocks } from '../extension/history-filter.js';
import { freshChatState, normalizeState } from '../extension/ui/workspace-state.js';
import { reservedBlockTag, withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { carried } from '../extension/preferences.js';

const block = lines => `The story goes on.\n\n<!--\n<Relations_Update>\n${[].concat(lines).join('\n')}\n</Relations_Update>\n-->`;
const HERO = playerWords('Natsuki Subaru');
const entries = (lines, index = 1, date = `d${index}`) => { const mes = block(lines); return relationsReplyEntries({ send_date: date, mes }, parseRelationsReply(mes, HERO), index); };
const feed = (...replies) => replies.flatMap((lines, n) => entries(lines, n * 2 + 1));
const project = (replies, options = {}) => projectRelations(options.stored, JSON.parse(JSON.stringify(replies)), { user: 'Natsuki Subaru', timeAt: index => `Day ${index}`, ...options });
// One list of lines per reply; replies sit at messages 2, 4, 6…
const story = (...replies) => project(feed(...replies));
const views = view => ['overview', 'known'].map(mode => relationshipView({ values: { 'npcRelations.data': view.data } }, mode));
const tell = view => views(view)[0].connections.map(item => { const name = id => view.data.actors.find(actor => actor.id === id).name; return `${name(item.aId)} & ${name(item.bId)}: ${relationshipLabel(item.current)}, ${item.current.tone}`; });
const known = view => views(view)[1].connections.map(item => `${relationshipLabel(item.current)}, ${item.current.tone}`);
const MAIDS = 'New: Rem (maid) & Ram (head maid) | Childhood sweethearts, warm | They serve the same house. | Subaru knows: yes';

test('The first ties the story names, with roles, the words for them and what the player knows', () => {
  const view = story([MAIDS, 'New: Roswaal & Ram | Love interest, steady | She would die for him. | Subaru knows: no']);
  assert.deepEqual(tell(view), ['Rem & Ram: Childhood sweethearts, warm', 'Roswaal & Ram: Love interest, steady']);
  assert.deepEqual(known(view), ['Childhood sweethearts, warm']);
  assert.deepEqual(view.data.actors.map(actor => [actor.name, actor.role]), [['Rem', 'Maid'], ['Ram', 'Head maid'], ['Roswaal', '']]);
  assert.equal(view.data.connections[0].baseline.state.bond, 'courting');
  assert.equal(view.data.connections[0].baseline.storyTime, 'Day 1');
  assert.deepEqual([view.lastUpdate, view.dropped], [2, 0]);
  // The stored records it makes pass the strict check every save passes.
  assert.deepEqual(normalizeRelationshipData(view.data, { strict: true }), view.data);
});

test('Said again it changes nothing; a new bond, tone or turn is one change', () => {
  const again = story([MAIDS], [MAIDS], ['New: Ram & Rem | Dating | Subaru knows: yes'], ['Changed: Rem & Ram | Childhood sweethearts, warm | They serve the same house.']);
  assert.deepEqual([again.data.connections.length, again.data.connections[0].events.length, again.lastUpdate], [1, 0, 2]);
  const moved = story([MAIDS], ['Changed: Ram & Rem | Dating, strained | Ram slapped her over Subaru. | Why: she fears losing her | Subaru knows: yes'], ['Changed: Rem & Ram | Childhood sweethearts, warm | They made up in the kitchen. | Subaru knows: yes']);
  assert.deepEqual(moved.data.connections[0].events.map(event => [event.kind, event.title, event.why]), [['conflict', 'Trouble between them', 'she fears losing her'], ['repair', 'On better terms', '']]);
  assert.deepEqual(tell(moved), ['Rem & Ram: Childhood sweethearts, warm'], 'the plain word for the bond does not replace the better name');
  const life = story([MAIDS], ['Changed: Rem & Ram | Childhood sweethearts, warm | Rem moved into the capital for a year. | Subaru knows: no']);
  assert.deepEqual(life.data.connections[0].events.map(event => event.kind), ['life_event']);
  const wed = story(['New: Doran & Lissa | Dating, warm | He walks her home.'], ['Changed: Doran & Lissa | Engaged, warm | He asked at the well.']);
  assert.deepEqual([wed.data.connections[0].events[0].kind, wed.data.connections[0].events[0].title], ['commitment', 'Engaged']);
});

test('What the player did not see stays unknown until the story says they found out', () => {
  const quarrel = 'Changed: Rem & Ram | Dating, strained | They quarrelled at night. | Subaru knows: no';
  const secret = story([MAIDS], [quarrel]);
  assert.deepEqual([tell(secret), known(secret)], [['Rem & Ram: Childhood sweethearts, strained'], ['Childhood sweethearts, warm']]);
  // Without a word about it, a change counts as unseen.
  assert.deepEqual(known(story([MAIDS], [quarrel.replace(/ \| Subaru.*/, '')])), ['Childhood sweethearts, warm']);
  for (const line of ['Learned: Rem & Ram | They had a quarrel | How: Rem told him', 'Learned: Ram & Rem | Rem told him about the quarrel', 'Changed: Rem & Ram | Dating, strained | They quarrelled at night. | Subaru knows: yes', 'New: Rem & Ram | Childhood sweethearts, strained | Subaru knows: yes']) {
    const out = story([MAIDS], [quarrel], [line]);
    assert.deepEqual([known(out), out.data.connections[0].events.map(event => event.kind)], [['Childhood sweethearts, strained'], ['conflict', 'discovery']], line);
  }
  // Told twice is told once.
  assert.equal(story([MAIDS], [quarrel], ['Learned: Rem & Ram | They quarrelled'], ['Learned: Rem & Ram | They quarrelled']).data.connections[0].events.length, 2);
  // Learned about two people nobody wrote down: the tie begins as known.
  assert.deepEqual(known(story(['Learned: Doran & Lissa | They are secretly engaged | How: a letter'])), ['Engaged, warm']);
  // Known has nothing private in it: no reason and no hidden change.
  assert.doesNotMatch(JSON.stringify(views(secret)[1]), /quarrelled/);
});

test('The player is never one of the two, and unclear or empty lines add nobody', () => {
  const view = story(['New: Subaru & Rem | Love interest, warm | x', 'New: You & Ram | Love interest | x', 'New: Natsuki Subaru & Emilia | Dating | x', 'New: none']);
  assert.deepEqual([view.data.actors, view.dropped], [[], 3]);
  for (const line of ['New: none', 'None', 'No changes in this reply.', 'New: Name (role) & Name (role) | Their tie, tone | What connects them | Subaru knows: yes or no', 'Changed: [Name] & [Name] | …', 'Rem']) assert.deepEqual(story([line]).data.actors, [], line);
  // Aliases of the persona, and a housemate who shares the family name.
  assert.deepEqual(project(feed(['New: Suba & Rem | Love interest | x']), { aliases: ['Suba'] }).data.actors, []);
  assert.deepEqual(story(['New: Naoko Natsuki & Kenichi Natsuki | Married, warm | x']).data.actors.map(actor => actor.name), ['Naoko Natsuki', 'Kenichi Natsuki']);
  // Two known people fit the name: nobody is guessed.
  const twins = story(['New: Mira Holt & Dorian | Love interest | a', 'New: Mira Vance & Dorian | Love interest | b'], ['Changed: Mira & Dorian | Love interest, strained | They argue.']);
  assert.deepEqual([twins.data.connections.map(item => item.events.length), twins.skipped.at(-1)], [[0, 0], { what: 'unclear', at: 4, name: 'Mira' }]);
});

test('Names lead to the same person, and a fuller name or role fills in', () => {
  const view = story(['New: Rem & Ram | Childhood sweethearts | x'], ['Changed: Lady Rem & Ram (head maid) | Childhood sweethearts, strained | They argue.'], ['New: Otto Suwen (merchant) & Garfiel | Love interest | x'], ['Changed: Otto & Garfiel Tinsel | Love interest, strained | A bet went wrong.']);
  assert.deepEqual(view.data.actors.map(actor => [actor.name, actor.role]), [['Rem', ''], ['Ram', 'Head maid'], ['Otto Suwen', 'Merchant'], ['Garfiel Tinsel', '']]);
  assert.deepEqual(view.data.connections.map(item => item.events.length), [1, 1]);
});

test('The shapes a model writes its lines in', () => {
  const one = 'Rem & Ram: Childhood sweethearts, warm';
  for (const line of ['New: Rem and Ram | Childhood sweethearts, warm | They serve together.', '- **New:** Rem & Ram | Childhood sweethearts, warm | They serve together.', 'Rem & Ram | Childhood sweethearts | warm | They serve together.', 'Rem and Ram: Childhood sweethearts, warm | They serve together.', 'New: Rem ↔ Ram | Tie: childhood sweethearts | Tone: warm | What connects them: They serve together.',
    'New: Rem - Ram | Childhood sweethearts (warm) | They serve together.', 'New: Rem & Ram | childhood sweethearts, warm\nWhat connects them: They serve together.', '1. New: "Rem" & "Ram" | Childhood sweethearts; warm | They serve together.', 'New： Rem & Ram ｜ Childhood sweethearts, warm ｜ They serve together.', 'Relationship: Rem / Ram | Childhood sweethearts, warm | They serve together.']) {
    const view = story([line]);
    assert.deepEqual([tell(view), view.data.connections[0]?.baseline.state.summary], [[one], 'They serve together.'], line);
  }
  // Three people in one line are three pairs.
  assert.deepEqual(tell(story(['New: Rem, Ram and Frederica | Love interest, steady | They run the mansion.'])), ['Rem & Ram: Love interest, steady', 'Rem & Frederica: Love interest, steady', 'Ram & Frederica: Love interest, steady']);
  // A role with a comma or an "and" in it is still one person.
  assert.deepEqual(story(["New: Doran (stall owner's son, 19) & Lissa (baker and singer) | Dating | x"]).data.actors.map(actor => actor.role), ["Stall owner's son, 19", 'Baker and singer']);
  const knows = said => story([`New: Rem & Ram | Childhood sweethearts | They serve together. | ${said}`]).data.connections[0].baseline.visibility;
  for (const said of ['Subaru knows: yes', 'Subaru knows: Yes, he saw it', 'Known: yes', 'Known to Subaru', 'Subaru knows', 'Secret: no', 'Visible to Subaru: yes']) assert.equal(knows(said), 'known', said);
  for (const said of ['Subaru knows: no', 'Subaru knows: not yet', 'Subaru does not know', 'Unknown to Subaru', 'Off-screen', 'Secret: yes', 'Subaru knows: maybe', '']) assert.equal(knows(said), 'offscreen', said);
  const off = story(['Off-screen: Doran & Lissa | Engaged, warm | He asked her at the well.']);
  assert.deepEqual([tell(off), known(off)], [['Doran & Lissa: Engaged, warm'], []]);
});

test('Words for bonds and tones', () => {
  for (const [said, bond] of Object.entries({ 'twin sisters': 'family', 'husband and wife': 'married', 'ex-lovers': 'former_partners', 'former partners': 'former_partners', 'broken up': 'former_partners', divorced: 'former_partners', betrothed: 'engaged', sweethearts: 'courting', 'secret lovers': 'courting', 'business partners': 'colleagues', 'fellow maids': 'colleagues',
    'childhood friends': 'close_friends', 'best friends': 'close_friends', friends: 'friends', 'comrades in arms': 'allies', 'teacher and pupil': 'mentor', 'knight and his liege': 'service', 'employer and maid': 'service', 'sworn enemies': 'enemies', rivals: 'rivals', neighbours: 'acquaintances', 'step-brothers': 'family', 'grandmother and grandson': 'family' })) assert.equal(bondOf(said), bond, said);
  for (const [said, tone] of Object.entries({ affectionate: 'warm', 'in conflict': 'conflict', tense: 'strained', cordial: 'steady', cold: 'distant', 'slowly reconciling': 'reconciling', 'openly hostile': 'conflict' })) assert.equal(toneOf(said), tone, said);
  assert.deepEqual(tieOf('Estranged brothers'), { name: 'Estranged brothers', bond: 'family', tone: 'distant' });
  assert.deepEqual(tieOf('Friends'), { name: 'Friends', bond: 'friends', tone: '' });
  assert.deepEqual(tieOf('Creator and creation, steady'), { name: 'Creator and creation', bond: 'other', tone: 'steady' });
});

test('Limits: a full journal lets go of the oldest story entry, and idle people make room', () => {
  const turns = Array.from({ length: 45 }, (_, i) => [`Changed: Rem & Ram | Dating, ${i % 2 ? 'warm' : 'strained'} | Turn number ${i} of their long story, about ${'abcdefghijklmnopqrstuvwxyz'[i % 26].repeat(4)}${i}. | Subaru knows: no`]);
  const view = story([MAIDS], ...turns);
  assert.equal(view.data.connections[0].events.length, RELATIONSHIP_LIMITS.events);
  assert.match(view.data.connections[0].events.at(-1).summary, /number 44/);
  assert.deepEqual(normalizeRelationshipData(view.data, { strict: true }), view.data);
  const crowd = Array.from({ length: 90 }, (_, i) => `New: Person${i} & Other${i} | Love interest | They met.`);
  const full = project(crowd.flatMap((line, n) => entries([line], n + 1)));
  assert.ok(full.data.actors.length <= RELATIONSHIP_LIMITS.actors && full.data.connections.length <= RELATIONSHIP_LIMITS.connections);
  assert.equal(full.skipped[0].what, 'full');
  assert.ok(relationsPrompt(full, { user: 'Subaru' }).length < 6500);
});

test('With enough couples no rule asks for another one', () => {
  const pair = (a, b) => `New: ${a} & ${b} | Dating, warm | They met at the well. | Subaru knows: no`;
  const few = relationsPrompt(story([pair('Doran', 'Lissa')]), { user: 'Subaru' }), many = relationsPrompt(story([pair('Doran', 'Lissa'), pair('Otto', 'Garfiel'), pair('Rem', 'Ram')]), { user: 'Subaru' });
  assert.match(few, /between two of them, or between somebody who keeps coming back and a new person/);
  assert.match(many, /between two of them:/);
  assert.doesNotMatch(many, /a new person they take an interest in/);
});

test('What the AI receives: truth, what the player believes, people in the scene first, and when to look again', () => {
  const prompt = (view, options) => relationsPrompt(view, { user: 'Subaru', ...options });
  const first = prompt(project([]));
  assert.match(first, /In this reply only.*up to three love interests or couples/s);
  assert.match(first, /New: Name \(who they are\) & Name \(who they are\)/);
  assert.doesNotMatch(first, /Changed:|Rules:/);
  assert.doesNotMatch(prompt(story(['New: none'])), /In this reply only/, 'asked once');
  const view = story([MAIDS], ['Changed: Rem & Ram | Dating, strained | They quarrelled at night. | Subaru knows: no', 'New: Doran & Lissa | Dating, warm | He walks her home. | Subaru knows: no'], ['New: Otto & Garfiel | Love interest, warm | They drink together. | Subaru knows: yes'], ['Changed: Otto & Garfiel | Love interest, warm | They opened a shop in Costuul. | Subaru knows: no']);
  const text = prompt(view, { near: ['Rem'], family: true, notebook: true });
  assert.match(text, /- Rem \(Maid\) and Ram \(Head maid\): Childhood sweethearts, strained\. They quarrelled at night\. Subaru still believes: Childhood sweethearts, warm\. They serve the same house\./);
  assert.match(text, /- Doran and Lissa: Dating, warm\. He walks her home\. Subaru does not know\./);
  assert.match(text, /- Otto and Garfiel: Love interest, warm\. They opened a shop in Costuul\. Subaru does not know this, only: They drink together\./);
  assert.ok(text.indexOf('- Rem') < text.indexOf('- Doran'), 'who is in the scene comes first');
  assert.match(text, /belong in Family_Update/);
  assert.match(text, /kept in the notebook/);
  // Only told: no instructions to report.
  const told = prompt(view, { tracking: false });
  assert.doesNotMatch(told, /Relations_Update|one step at a time/);
  assert.match(told, /Doran and Lissa/);
  assert.equal(prompt(project([]), { tracking: false }), '');
  // A note on somebody reaches the AI.
  const noted = structuredClone(view.data); noted.actors[0].note = 'Loyal to a fault.';
  assert.match(prompt(project([], { stored: noted })), /What they are like:\n- Rem: Loyal to a fault\./);
  // Story days since the last change.
  const dated = projectRelations(undefined, feed([MAIDS]), { user: 'Subaru', timeAt: () => '10 May, Year 0, 19:11' });
  assert.match(prompt(dated, { now: '18 May, Year 0, 08:00' }), /Nothing was written about their love lives for 8 days\./);
  assert.doesNotMatch(prompt(dated, { now: '12 May, Year 0, 08:00' }), /Nothing was written/);
});

function host(values, chat = []) {
  const slot = [], events = new Map(), types = Object.fromEntries(['GENERATION_STARTED', 'GENERATION_ENDED', 'CHAT_CHANGED'].map(name => [name, name]));
  const ctx = { chat, name1: 'Natsuki Subaru', eventTypes: types, setExtensionPrompt(...args) { slot.push(args); }, eventSource: { on(name, fn) { events.set(name, [...(events.get(name) || []), fn]); }, off() {} } };
  const system = attachRelations({ getContext: () => ctx, currentScope: () => 'A', storage: { getItem: () => JSON.stringify({ values }) }, isReleaseSelected: async () => true });
  return { system, ctx, slot, start: async (type = 'normal', dry = false) => { slot.length = 0; for (const fn of events.get('GENERATION_STARTED')) await fn(type, {}, dry); return slot.at(-1)?.[1] ?? null; } };
}
const reply = (lines, date = 'r1') => ({ is_user: false, send_date: date, swipe_id: 0, mes: block(lines) });

test('In a chat, reports reach the next reply, a swipe does not see its own, and off means nothing is sent', async () => {
  const values = freshChatState().values, f = host(values, [{ is_user: true, mes: 'Hello.' }]);
  assert.match(await f.start(), /In this reply only/);
  f.ctx.chat.push(reply([MAIDS]));
  assert.match(await f.start(), /Rem \(Maid\) and Ram/);
  assert.doesNotMatch(await f.start('swipe'), /Childhood sweethearts, warm/);
  f.ctx.chat[1].is_system = true;
  assert.match(await f.start(), /Rem \(Maid\) and Ram/, 'a hidden story reply still counts');
  assert.equal(await f.start('quiet') || '', '');
  assert.equal(await f.start('normal', true) || '', '');
  const read = f.system.read();
  assert.deepEqual([read.replies.length, read.user, read.near], [1, 'Natsuki Subaru', []]);
  values['npcRelations.tracking'] = false;
  assert.equal(await f.start() || '', '', 'nothing stored and nothing to report');
  values['npcRelations.tracking'] = true; values['npcRelations.enabled'] = false;
  assert.equal(await f.start() || '', '');
});

function workspace(values, chat) {
  invalidateNPCRelationshipTransientState();
  const f = host(values, chat), toasts = [];
  let modal = null;
  const api = { state: { values, nativeMode: true, get host() { return { relations: JSON.parse(JSON.stringify(f.system.read())) }; } }, modal(value) { modal = value; }, closeModal() {}, changed() {}, render() {}, toast(message) { toasts.push(message); }, guardDirty: () => false };
  const run = async (action, dataset = {}, typed = null) => {
    let element = { dataset };
    if (typed) { const id = modal.body.match(/data-draft="([^"]+)"/)[1], node = { dataset: { draft: id }, querySelector(selector) { return { value: typed[selector.match(/name="([^"]+)"/)?.[1]] ?? '' }; } }; element = { dataset, closest: () => ({ querySelector: () => node }) }; }
    handleNPCRelationshipAction(`relationship:${action}`, element, api); await Promise.resolve();
  };
  const page = async () => { const html = renderNPCRelationships(api.state); await Promise.resolve(); return html; };
  return { f, api, values, run, page, toasts, get modal() { return modal; } };
}

test('Your own change takes the reports in once, a swipe does not bring them back, and what you remove stays away', async () => {
  const chat = [{ is_user: true, mes: 'Hello.' }, reply([MAIDS, 'New: Doran & Lissa | Dating, warm | He walks her home. | Subaru knows: no'])];
  const w = workspace(freshChatState().values, chat);
  assert.match(await w.page(), /Childhood sweethearts/);
  assert.match(await w.page(), /the last change was in reply 2/);
  assert.deepEqual(w.values['npcRelations.data'].actors, [], 'reading writes nothing');
  const [rem] = projectRelations(undefined, w.f.system.read().replies, {}).data.connections;
  await w.run('event-new', { id: rem.id });
  await w.run('event-save', {}, { bond: 'courting', tone: 'strained', summary: 'They argue over the laundry.', visibility: 'known' });
  assert.equal(w.values['npcRelations.absorbed'].length, 1);
  assert.equal(w.values['npcRelations.data'].connections[0].events.length, 1);
  assert.match(await w.page(), /They argue over the laundry/);
  const lissa = w.values['npcRelations.data'].actors.find(actor => actor.name === 'Lissa');
  await w.run('actor-remove', { id: lissa.id }); await w.run('remove-confirm', {}, {});
  chat.push({ is_user: true, mes: 'I walk on.' }, reply(['Changed: Doran & Lissa | Engaged, warm | He asked at the well. | Subaru knows: yes', 'Changed: Rem & Ram | Childhood sweethearts, warm | They laugh about it. | Subaru knows: yes'], 'r2'));
  await w.run('panel', { panel: 'connections' });
  const html = await w.page();
  assert.doesNotMatch(html, /Lissa/);
  assert.match(html, /They laugh about it/);
  // The workspace saves and loads what the story made.
  await w.run('tracking');
  const saved = normalizeState(JSON.parse(JSON.stringify({ schemaVersion: 3, values: w.values })), { strict: true, nativeMode: true }).values;
  assert.deepEqual(saved['npcRelations.data'], w.values['npcRelations.data']);
  assert.equal(saved['npcRelations.absorbed'].length, 2);
  assert.equal(saved['npcRelations.tracking'], false);
  // Reports made while it was off are not taken in later.
  chat.push({ is_user: true, mes: 'Hm.' }, reply(['New: Otto & Garfiel | Love interest | They drink.'], 'r3'));
  assert.doesNotMatch(await w.page(), /Otto/);
  await w.run('tracking');
  assert.doesNotMatch(await w.page(), /Otto/);
});

test('A tie taken out by hand does not return under another word; a person does not return under a fuller name', () => {
  const view = story([MAIDS]), gone = withoutRelation(view.data, { kind: 'connection', id: view.data.connections[0].id });
  assert.deepEqual(tell(project(feed([MAIDS], ['Changed: Ram & Rem | Dating, strained | They argue.']), { stored: gone })), []);
  const nobody = withoutRelation(view.data, { kind: 'actor', id: view.data.actors[0].id });
  assert.deepEqual(project(feed(['New: Rem Baleheim & Frederica | Love interest | x']), { stored: nobody }).data.actors.map(actor => actor.name), [], 'and who was here only for them goes along');
});

test('The systems beside it: reserved tags, secret text, carried switches, a clean new chat', () => {
  assert.ok(reservedBlockTag('Relations_Update') && reservedBlockTag('current_relations'));
  assert.equal(withoutHiddenBlocks(block([MAIDS])).trim(), 'The story goes on.');
  assert.doesNotMatch(withoutSecretBlocks(block(['New: Doran & Lissa | Dating | x | Subaru knows: no'])), /Doran/);
  assert.match(withoutSecretBlocks('Story.\n<Relations_Update>\nNew: Doran & Lissa | Dating | x\nThe rain stops.'), /^Story\.\s+The rain stops\.$/);
  assert.ok(carried('npcRelations.enabled') && carried('npcRelations.tracking') && !carried('npcRelations.data'));
  const fresh = freshChatState().values;
  assert.deepEqual([fresh['npcRelations.data'], fresh['npcRelations.absorbed'], fresh['npcRelations.tracking']], [{ actors: [], connections: [] }, [], true]);
  const old = { ...fresh, 'blockStack.custom': [{ id: 'c9', label: 'Mine', tag: 'Relations_Update', kind: 'text', content: 'x' }] };
  delete old['npcRelations.absorbed'];
  assert.equal(normalizeState({ schemaVersion: 3, values: old }, { strict: true, nativeMode: true }).values['blockStack.custom'][0].tag, 'Relations_Update_Custom');
});

const summaries = view => views(view)[1].connections.map(item => item.current.summary);
test('Finding out one thing does not give away a newer secret', () => {
  const met = 'New: Doran & Lissa | Dating, warm | They met at the well. | Subaru knows: no', plot = 'Changed: Doran & Lissa | Dating, strained | Doran secretly plans to poison her. | Subaru knows: no';
  for (const line of ['Learned: Doran & Lissa | They are dating | How: Mina mentioned it', 'Learned: Doran & Lissa | Dating, warm | Mina saw them kiss', 'New: Doran & Lissa | Dating | They hold hands at the market. | Subaru knows: yes']) {
    const view = story([met], [plot], [line]);
    assert.deepEqual(known(view), ['Dating, warm'], line);
    assert.doesNotMatch(JSON.stringify(views(view)[1]), /poison/, line);
    assert.match(relationsPrompt(view, { user: 'Subaru' }), /Dating, strained\. Doran secretly plans to poison her\. Subaru still believes: Dating, warm\./, line);
  }
  // In so many words, it is found out.
  const told = story([met], [plot], ['Learned: Doran & Lissa | Doran means to poison her | How: a letter']);
  assert.deepEqual([known(told), summaries(told)], [['Dating, strained'], ['Doran means to poison her']]);
  assert.doesNotMatch(relationsPrompt(told, { user: 'Subaru' }), /still believes|does not know (?:this|:)/);
  // The same news in other words is not told apart from it.
  const chores = story([MAIDS], ['Changed: Rem & Ram | Childhood sweethearts, warm | Ram has begun taking over the breakfast cleanup. | Subaru knows: no'], ['Learned: Rem & Ram | Childhood sweethearts, warm | Ram shares the breakfast cleanup, giving Rem more time | How: Rem told him']);
  assert.match(relationsPrompt(chores, { user: 'Subaru', tracking: false }), /over the breakfast cleanup\.\n/);
  // Something else about them leaves the rest as they knew it.
  const other = story(['New: Otto & Garfiel | Love interest, warm | They drink. | Subaru knows: yes'], ['Learned: Otto & Garfiel | His brother owes money']);
  assert.deepEqual([known(other), tell(other)], [['Love interest, warm'], ['Otto & Garfiel: Love interest, warm']]);
  // Found out before the records had it: then it is so.
  const news = story(['New: Otto & Mina | Dating, warm | x | Subaru knows: yes'], ['Learned: Otto & Mina | They are secretly engaged']);
  assert.deepEqual([tell(news), known(news)], [['Otto & Mina: Engaged, warm'], ['Engaged, warm']]);
});

test('What happens in plain sight does not tell what else is between them', () => {
  const base = 'New: Doran & Lissa | Love interest, warm | They met at the well. | Subaru knows: yes';
  const engaged = story([base], ['Changed: Doran & Lissa | Engaged, warm | He proposed. | Subaru knows: no'], ['Changed: Doran & Lissa | | They bicker at the market. | Subaru knows: yes']);
  assert.deepEqual([tell(engaged), known(engaged), summaries(engaged)], [['Doran & Lissa: Engaged, warm'], ['Love interest, warm'], ['They bicker at the market.']]);
  // An older secret stays with the AI after a newer change.
  const thief = story([base], ['Changed: Doran & Lissa | Love interest, warm | Doran stole from her purse. | Subaru knows: no'], ['Changed: Doran & Lissa | Love interest, strained | They bicker at the market. | Subaru knows: yes']);
  assert.match(relationsPrompt(thief, { user: 'Subaru' }), /They bicker at the market\. Subaru does not know: Doran stole from her purse\./);
  // Neither does a line they do not know of change whom they think they know.
  const role = story([MAIDS.replace(' (maid)', '')], ['Changed: Rem (assassin sent for Subaru) & Ram | Childhood sweethearts, warm | She hid a knife. | Subaru knows: no'], ['New: Elsa (hired blade) & Meili | Partners | They took a job. | Subaru knows: no'], ['New: Elsa Granhiert & Meili | Partners | They took a job. | Subaru knows: no'], ['Learned: Elsa & Meili | They are partners']);
  assert.deepEqual(views(role)[1].actors.map(actor => [actor.name, actor.role]), [['Rem', ''], ['Ram', 'Head maid'], ['Elsa', ''], ['Meili', '']]);
  assert.deepEqual(role.data.actors.map(actor => actor.role), ['Assassin sent for Subaru', 'Head maid', 'Hired blade', '']);
  assert.deepEqual(normalizeRelationshipData(role.data, { strict: true }), role.data);
  const both = story(['New: Elsa (hired blade) & Meili | Partners | a | Subaru knows: no'], ['Learned: Elsa (traveller) & Meili | They are partners']);
  assert.deepEqual([views(both)[1].actors[0].role, both.data.actors[0].role], ['Traveller', 'Hired blade']);
});

test('A pair is read however a model writes the line, and only the names become names', () => {
  const one = line => { const view = story([line]); return [tell(view), view.data.connections[0]?.baseline.state.summary, view.data.actors.map(actor => actor.name), view.dropped]; };
  const want = [['Mira & Tomas: Couple, warm'], 'She likes his hands.', ['Mira', 'Tomas'], 0];
  for (const line of ['New: Mira → Tomas | Couple, warm | She likes his hands.', 'New: Mira ❤️ Tomas | Couple, warm | She likes his hands.', 'New: Mira; Tomas | Couple, warm | She likes his hands.', 'New: Mira & Tomas — couple, warm — She likes his hands.', 'New: Mira & Tomas - couple, warm. She likes his hands.', 'New: Mira & Tomas (couple, warm): She likes his hands.', 'New: Mira & Tomas: couple, warm; She likes his hands.', 'New: Mira & Tomas\nCouple, warm\nShe likes his hands.', 'New:\n- Mira & Tomas | Couple, warm | She likes his hands.', '| New | Mira & Tomas | Couple, warm | She likes his hands. |', 'New couple: Mira & Tomas | warm | She likes his hands.', 'Couple: Mira & Tomas | Couple, warm | She likes his hands.', 'New: [Mira] & [Tomas] | [Couple], [warm] | [She likes his hands.]', 'New: Mira & Tomas | Step 3: couple, warm | She likes his hands.', 'New: Mira & Tomas | Couple (from dating), warm | She likes his hands. | Subaru knows: no'])
    assert.deepEqual([...one(line).slice(0, 1), ...one(line).slice(1).map(item => typeof item === 'string' ? `${item.replace(/\.$/, '')}.` : item)], want, line);
  assert.deepEqual(story(['New: Mira, innkeeper & Tomas, smith | Interest, warm | x y']).data.actors.map(actor => [actor.name, actor.role]), [['Mira', 'Innkeeper'], ['Tomas', 'Smith']]);
  assert.deepEqual(tell(story(['New: Mira & Tomas | Love interest (Mira → Tomas), warm | She likes him.'])), ['Mira & Tomas: Love interest, warm']);
  // What stands beside the names is not part of them.
  for (const line of ['Changed: Rem and Ram’s relationship | Engaged | He asked.', 'Changed: Rem & Ram (now engaged) | He asked.', 'Engaged: Rem & Ram | He asked.', 'Learned: Subaru learned that Rem & Ram are engaged | Ram told him.', 'Subaru learned: Rem & Ram | Engaged | Ram told him.']) {
    const view = story([MAIDS], [line]);
    assert.deepEqual([view.data.actors.map(actor => actor.name), view.data.connections[0].events.at(-1).state.bond], [['Rem', 'Ram'], 'engaged'], line);
  }
  // Nobody yet, no romance yet, and nothing new write nothing down.
  for (const line of ['New: Mira & unknown | Love interest, warm | x', 'New: Mira & someone new | Love interest, warm | x', 'New: Mira & Tomas | Not dating yet, warm | They talk.', 'New: Mira & Tomas | No romance yet, friends | They talk.', 'New: None this reply']) assert.deepEqual(tell(story([line])), [], line);
  for (const line of ['Changed: Rem & Ram | Childhood sweethearts, warm | No change.', 'Changed: Rem & Ram | unchanged | nothing new']) { const view = story([MAIDS], [line]); assert.deepEqual([view.data.connections[0].events.length, view.dropped], [0, 0], line); }
  // Who knows of it, wherever the line says so.
  for (const [end, sees] of [['She likes him. (Subaru knows)', 'known'], ['She likes him. Subaru does not know.', 'offscreen'], ['She likes him. | Subaru: yes', 'known']]) { const { baseline } = story([`New: Mira & Tomas | Dating, warm | ${end}`]).data.connections[0]; assert.deepEqual([baseline.visibility, baseline.state.summary], [sees, 'She likes him.'], end); }
  // A Person line without its word.
  assert.equal(story([MAIDS], ['Persons:\n- Rem | Likes: rain | Dislikes: noise\n- Ram | Wants: sleep']).data.actors.map(actor => actor.note).join(' / '), 'Likes: rain. Dislikes: noise. / Wants: sleep.');
});

test('Who knows: only words about the player’s character count, and a sentence stays a sentence', () => {
  const knows = said => story([`New: Rem & Ram | Love interest, warm | They serve together. | ${said}`]).data.connections[0].baseline.visibility;
  for (const said of ['Only Subaru knows', 'Nobody but Subaru knows', 'Subaru and Emilia know', 'Who knows: Subaru, Emilia', 'Everyone knows', 'Subaru was told', 'Natsuki Subaru knows: yes', 'You know: yes', 'Player knows: yes', 'Known by: Rem, Natsuki Subaru', 'Subaru was present', 'Common knowledge', 'Subaru knows: he was told by Ram', 'Off-screen: no', 'subaru knows: yes', 'Lord Subaru knows']) assert.equal(knows(said), 'known', said);
  for (const said of ['Only Ram knows', 'Rem knows: yes', 'Nobody knows', 'Everyone but Subaru knows', 'Everyone except Subaru knows', 'Subaru knows nothing about it', 'Subaru doesn’t know: yes', 'Subaru knows: it is known only to Ram', "Subaru's sister knows: yes", 'Known only to Ram', 'Known to: Ram', 'Hidden from Subaru', 'Subaru knows: no, only Ram saw', 'Who knows: Naoko Natsuki', 'Naoko Natsuki knows: yes', 'Who knows: everyone but Subaru', 'Known by: all except Subaru', 'Who knows: Rem, without Subaru', 'Subaru cannot know', 'Subaru might know']) assert.equal(knows(said), 'offscreen', said);
  const view = story(['New: Rem & Ram | Love interest, warm | Ram knows Rem stole the ring.', 'New: Otto & Garfiel | Love interest, warm | Subaru knows Otto owes him money.']);
  assert.deepEqual(view.data.connections.map(item => [item.baseline.visibility, item.baseline.state.summary]), [['offscreen', 'Ram knows Rem stole the ring.'], ['known', 'Subaru knows Otto owes him money.']]);
});

test('A tie said again stays what it is, and words for a change are read as one', () => {
  const after = (first, line) => tell(story([first], [line]))[0].replace(/^.*?: /, '');
  const sour = 'New: Otto & Garfiel | Love interest, in conflict | A bet went wrong.', wed = 'New: Otto & Garfiel | Married, warm | They run the shop.';
  for (const [first, said, result] of [
    [sour, 'New: … | Love interest | They drink together.', 'Love interest, conflict'], [sour, 'Changed: … | Love interest | He threatens him again.', 'Love interest, conflict'], [MAIDS, 'New: … | Fellow maids, warm | They run the kitchen.', 'Childhood sweethearts, warm'], [MAIDS, 'Changed: … | Enemies | They fight.', 'Broken up, conflict'],
    [wed, 'Changed: … | Closer | A talk.', 'Married, warm'], [wed, 'Changed: … | Colder | A talk.', 'Married, distant'], [wed, 'Changed: … | same, strained | A talk.', 'Married, strained'], [wed, 'Changed: … | Married, colder | A talk.', 'Married, distant'], [wed, 'Changed: … | Married, not close | A talk.', 'Married, distant'], [wed, 'Changed: … | Oath-bound | A talk.', 'Married, warm'], [wed, 'Changed: … | warm but strained | A talk.', 'Married, strained'],
    [sour, 'Changed: … | No longer in love | A talk.', 'No longer in love, conflict'], [sour, 'Changed: … | Friends → rivals | A talk.', 'Feelings faded, conflict'], [sour, 'Changed: … | from friends to enemies | A talk.', 'Feelings faded, conflict'], [sour, 'Ended: … | Love interest | A talk.', 'Feelings faded, distant'], [wed, 'Ended: … | They broke up.', 'Broken up, distant'], [wed, 'Changed: … | No longer married | A talk.', 'No longer married, distant'],
  ]) assert.equal(after(first, said.replace('…', first === MAIDS ? 'Rem & Ram' : 'Otto & Garfiel')), result, said);
  for (const [said, bond] of Object.entries({ 'ex-colleagues': 'acquaintances', 'ex-friends': 'acquaintances', 'ex-wife': 'former_partners', 'sworn sword': 'service', 'sworn brothers': 'allies', 'romantic rivals': 'rivals', 'brothers in arms': 'allies', 'family friends': 'friends', 'sparring partners': 'colleagues', 'friendly rivals': 'rivals', 'father figure': 'mentor', 'like sisters': 'close_friends', 'separated twins': 'family' })) assert.equal(bondOf(said), bond, said);
  assert.equal(toneOf('distant cousins'), '');
});

test('Different people stay apart, and one person written in another way stays one', () => {
  const people = (...lines) => story(...lines.map(line => [line])).data.actors.map(actor => actor.name);
  assert.deepEqual(people('New: Captain Voss & Mina | Love interest | a', 'New: Dr. Voss & Mina | Dating | b'), ['Captain Voss', 'Mina', 'Dr. Voss']);
  assert.deepEqual(people('New: Prince Aldric & King Aldric | Lovers | a'), ['Prince Aldric', 'King Aldric']);
  assert.deepEqual(people('New: Anna & Tom | Love interest | a', 'New: Anna-Lena & Tom | Dating | b'), ['Anna', 'Tom', 'Anna-Lena']);
  assert.deepEqual(people('New: Lady Emilia & Puck | Dating | a', 'Changed: Miss Emilia & Puck | Dating, strained | b'), ['Lady Emilia', 'Puck']);
  assert.deepEqual(people('New: 太郎 & 花子 | Love interest | a', 'Changed: 太郎さん & 花子 | Love interest, strained | b'), ['太郎', '花子']);
  assert.deepEqual(people('New: 王先生 & Bo | Love interest | a', 'New: 王女士 & Bo | Dating | b'), ['王先生', 'Bo', '王女士']);
  assert.deepEqual(people('New: Rem, the maid & Ram | Childhood sweethearts | a'), ['Rem', 'Ram']);
  assert.deepEqual(people('New: Tom Holt, Jr. & Mina | Love interest | a'), ['Tom Holt Jr.', 'Mina']);
  for (const line of ['[New] Otto & Garfiel | Love interest | a', 'New tie: Otto & Garfiel | Love interest | a', '_New:_ _Otto_ & _Garfiel_ | Love interest | a', 'NEW - Otto & Garfiel | Love interest | a', 'New: Otto und Garfiel | Love interest | a']) assert.deepEqual(people(line), ['Otto', 'Garfiel'], line);
});

test('A tie without a word of its own among the bonds is known like any other', () => {
  const base = 'New: Rem & Tom | Love interest, warm | They cook. | Subaru knows: yes';
  assert.deepEqual(known(story([base], ['Changed: Rem & Tom | Roommates, strained | They share a room. | Subaru knows: yes'])), ['Love interest, strained']);
  assert.deepEqual(known(story(['New: Rem & Tom | Sweethearts since spring | They share a room. | Subaru knows: no'], ['Learned: Rem & Tom | Sweethearts since spring, steady | Mina told him'])), ['Sweethearts since spring, warm']);
  // Somebody named Will is not every "will".
  const seen = (user, said) => { const mes = block([`New: Rem & Ram | Love interest, warm | They cook. | ${said}`]); return projectRelations(undefined, relationsReplyEntries({ mes, send_date: 'd' }, parseRelationsReply(mes, playerWords(user)), 1), { user }).data.connections[0].baseline.visibility; };
  assert.deepEqual([seen('Will', 'Rem will know'), seen('Will', 'Will knows: yes'), seen('太郎', '太郎 knows: yes'), seen('Lena', 'Anna-Lena knows: yes')], ['offscreen', 'known', 'known', 'offscreen']);
});

test('A full journal keeps what the player knows', () => {
  const turns = Array.from({ length: 45 }, (_, i) => [`Changed: Doran & Lissa | Married, ${i % 2 ? 'warm' : 'strained'} | Turn ${i} ${'abcdefghijklmnopqrstuvwxyz'[i % 26].repeat(5)}${i}. | Subaru knows: no`]);
  const view = story(['New: Doran & Lissa | Dating, warm | They met. | Subaru knows: no'], ['Changed: Doran & Lissa | Married, warm | They wed. | Subaru knows: yes'], ...turns);
  assert.deepEqual([view.data.connections[0].events.length, known(view)], [RELATIONSHIP_LIMITS.events, ['Married, warm']]);
});

test('A cut-off block is taken out of another extension’s request, and the story after it stays', () => {
  const cut = 'Story.\n<Relations_Update>\nNew: Rem & Ram | Childhood sweethearts | x\nTie: Dating, warm\nWhy: she is the lost princess\nRem and Tom | Love interest | a pact\nEnded: Otto & Mina\n', prose = 'Kai looks at the board: HP 10 | MP 5.\n[ Day 3 | Mansion | Rain ]\nLearning that, Rem wept.';
  assert.equal(withoutSecretBlocks(cut + prose), `Story.\n\n${prose}`);
  assert.equal(withoutSecretBlocks('Story.\n<Relations Update>\nNew: Rem & Ram | Childhood sweethearts | x\n</Relations Update>\nEnd.'), 'Story.\n\nEnd.');
});

test('Lives of their own: a brother and a girl the player has never met, step by step', () => {
  const steps = ["New: Blake (Subaru's brother) & Fiona (baker in Costuul) | Love interest, warm | They met over a burnt loaf. | Subaru knows: no\nPerson: Blake | Likes: early walks, bad jokes | Dislikes: being late | Wants: a home of his own\nPerson: Fiona | Likes: old songs. | Dislikes: broken promises | Wants: to keep her bakery",
    'Changed: Blake & Fiona | Love interest, warm | He stays until the shop closes. | Why: she sings while she works | Subaru knows: no', 'Changed: Blake & Fiona | Dating, warm | He asked her to the fair. | Subaru knows: no',
    'Changed: Blake & Fiona | Dating, in conflict | He forgot the fair. | Why: she hates broken promises | Subaru knows: no', 'Changed: Blake & Fiona | Broken up, distant | She gave the ring box back. | Subaru knows: no'].map(line => [line]);
  const view = story(...steps), link = view.data.connections[0];
  assert.deepEqual(tell(view), ['Blake & Fiona: Broken up, distant']);
  assert.deepEqual(link.events.map(event => [event.kind, event.title]), [['life_event', 'A turn in their lives'], ['commitment', 'Dating'], ['conflict', 'Trouble between them'], ['separation', 'Broken up']]);
  assert.deepEqual(view.data.actors.map(actor => actor.note), ['Likes: early walks, bad jokes. Dislikes: being late. Wants: a home of his own.', 'Likes: old songs. Dislikes: broken promises. Wants: to keep her bakery.']);
  assert.deepEqual([known(view), views(view)[1].actors], [[], []]);
  assert.deepEqual(normalizeRelationshipData(view.data, { strict: true }), view.data);
  const prompt = relationsPrompt(view, { user: 'Subaru', now: 'Day 9' });
  assert.match(prompt, /- Blake \(Subaru's brother\) and Fiona \(Baker in Costuul\): Broken up, distant, since today\. She gave the ring box back\. Subaru does not know\./);
  assert.match(prompt, /What they are like:\n- Blake: Likes: early walks/);
  // A newer word on somebody replaces that part and keeps the rest.
  assert.equal(story(...steps, ['Person: Fiona | Wants: to leave town']).data.actors[1].note, 'Likes: old songs. Dislikes: broken promises. Wants: to leave town.');
  const mine = structuredClone(view.data); Object.assign(mine.actors[1], { origin: 'manual', note: 'Shy. Wants: to be left alone.' });
  assert.equal(project(entries('Person: Fiona | Likes: tea | Wants: a husband', 9), { stored: mine }).data.actors[1].note, 'Shy. Wants: to be left alone. Likes: tea.', 'what you wrote stays');
  // The labels on lines of their own, and nobody without a pair.
  assert.deepEqual(story([`${steps[0][0].split('\n')[0]}\nPerson: Fiona\nLikes: old songs\nWants: rest\nPerson: Greta | Likes: tea\nPerson: Name | Likes: …`]).data.actors.map(actor => actor.note), ['', 'Likes: old songs. Wants: rest.']);
});

test('Other ties are left out: from replies, and those an earlier version or you wrote down', () => {
  const view = story(['New: Rem & Ram | Twin sisters, warm | x', 'New: Roswaal & Ram | Lord and maid | x', 'New: Emilia & Puck | Spirit and foster daughter | x', 'New: Otto & Garfiel | Colleagues | x', 'New: Rem & Doran | Love interest | x']);
  assert.deepEqual([tell(view), view.data.actors.map(actor => actor.name), view.dropped, view.others], [['Rem & Doran: Love interest, warm'], ['Rem', 'Doran'], 0, 4]);
  const actor = (id, name, origin = 'story') => ({ id, name, role: '', note: '', origin }), tie = (id, aId, bId, bond, origin = 'story') => ({ id, aId, bId, origin, note: '', baseline: { visibility: 'known', storyTime: 'Day 1', source: 'Reply 1', state: { bond, tone: 'steady', summary: 'x' } }, events: [] });
  const stored = { actors: [actor('a1', 'Rem'), actor('a2', 'Ram'), actor('a3', 'Otto'), actor('a4', 'Emilia'), actor('a5', 'Puck', 'manual')], connections: [tie('c1', 'a1', 'a2', 'family'), tie('c2', 'a1', 'a3', 'interest'), tie('c3', 'a4', 'a5', 'family', 'manual')] };
  const old = project([], { stored });
  assert.deepEqual([old.data.connections.map(item => item.id), old.data.actors.map(item => item.name)], [['c2'], ['Rem', 'Otto']]);
});

test('Love is not for children or the player’s own partner', () => {
  const view = story(['New: Mimi (a little girl, 9) & Tom | Love interest, warm | x', 'New: Beth (15 years old) & Lars | Dating | x', 'New: Garek (blacksmith, 41) & Sela | Dating | x']);
  assert.deepEqual([tell(view), view.skipped.map(item => item.what)], [['Garek & Sela: Dating, warm'], ['young', 'young']]);
  const pair = role => story([`New: Tim (${role}) & Lena | Dating | x`]).data.connections.length;
  for (const role of ['teenage girl', 'fifteen-year-old', 'aged fifteen', 'girl, 14', '14', 'Age: 16', '15 years of age', 'boy of 12', 'high school student', 'schoolboy', 'school girl', 'adolescent', 'a boy', 'village kid', '14 y.o.', 'sixth-grader', 'underaged', 'baker, 15 years', 'baker, 16 years old', 'spirit, 400 years old, looks like a little girl', '高校生']) assert.equal(pair(role), 0, role);
  for (const role of ["children's teacher", 'mother of two children', 'minor noble', 'baby-faced guard', 'only child of the baron', 'kid gloves maker', '17 years older than Lena', 'nanny', 'childhood friend', 'aged 170', 'mother of a five-year-old', 'widow with a 7-year-old son', 'high school teacher', 'university student, 21', 'teenage years behind her', 'served 15 years', 'guild clerk', 'orphan as a child']) assert.equal(pair(role), 1, role);
  // Said later, it still counts; what somebody likes or wants says nothing about their age.
  assert.deepEqual(tell(story(['New: Tim & Lena | Dating | x', 'Person: Tim (a child of 12)'])), []);
  assert.deepEqual(tell(story(['New: Tim & Lena (schoolgirl) | Romantically involved | x'])), []);
  assert.deepEqual(tell(story(['New: Blake & Fiona | Couple | x', 'Person: Fiona | Likes: children | Dislikes: being treated like a kid | Wants: children and a bakery'], ['Changed: Blake & Fiona | Married, warm | They wed.'])), ['Blake & Fiona: Married, warm']);
  const taken = project(feed(['New: Emilia & Otto | Love interest, warm | x', 'New: Rem & Otto | Dating | x']), { partners: ['emilia tivey'] });
  assert.deepEqual([tell(taken), taken.skipped.at(-1).what], [['Rem & Otto: Dating, warm'], 'partner']);
});

test('Story time decides when the AI is asked for something new, and who comes back may meet somebody', () => {
  const pair = (now, silence, lines = ['New: Doran & Lissa | Love interest, warm | They met.']) => relationsPrompt(projectRelations(undefined, feed(lines), { user: 'Subaru', timeAt: () => '10 May, Year 0, 19:11' }), { user: 'Subaru', now, silence, regulars: () => ['Rem', 'Otto'] });
  assert.doesNotMatch(pair('10 May, Year 0, 22:00', 60), /Nothing was written/, 'no story time has passed');
  assert.doesNotMatch(pair('12 May, Year 0, 22:00', 4), /Nothing was written/);
  assert.match(pair('11 May, Year 0, 22:00', 16), /Nothing was written about their love lives for 1 day\./);
  assert.match(pair('14 May, Year 0, 08:00', 4), /for 4 days\..*took one step or parted; or one of those who keep coming back \(Rem, Otto\) met a new person/s);
  // Without a date in the story, replies count.
  const blank = (silence, lines) => relationsPrompt(projectRelations(undefined, feed(lines), { user: 'Subaru' }), { user: 'Subaru', silence, regulars: ['Rem'] });
  assert.match(blank(30, ['New: Doran & Lissa | Love interest | x']), /for a while\./);
  assert.match(blank(30, ['New: none']), /since then: one of those who keep coming back \(Rem\) met a new person/);
  assert.match(relationsPrompt(project([]), { user: 'Subaru', regulars: ['Rem'] }), /let one of those who keep coming back \(Rem\) have met a new person/);
  assert.match(relationsPrompt(project([]), { user: 'Subaru' }), /write "New: none"/);
});

test('Somebody who was met once does not keep coming back', () => {
  const says = text => ({ is_user: false, mes: text }), chat = [says('Rem sweeps.'), says('A guard named Holt nods. Rem waits.'), says('Otto laughs.'), says('Rem hums.'), says('Otto counts coins.'), says('Rem naps.'), says('Holt?'), says('Rem and Otto eat.'), says('<!-- Holt --> Otto sleeps.')];
  assert.deepEqual(recurring(chat, ['Holt', 'Otto Suwen', 'Rem', 'Beako']), ['Rem', 'Otto Suwen']);
  const home = [says('Natsuki yawns.'), ...chat, says('Natsuki, says Kenichi.'), says('Natsuki waves.')];
  assert.deepEqual([recurring(home, ['Kenichi Natsuki', 'Rem'], -1, ['Natsuki Subaru']), recurring(home, ['Kenichi Natsuki', 'Naoko Natsuki'])], [['Rem'], []], 'a shared word tells nobody apart');
});

test('Love is read as love, whatever else they are, and nothing else is', () => {
  const bonds = { 'Partners in love': 'partners', 'Partners in life': 'partners', 'Colleagues, dating': 'courting', 'Couple with a child': 'partners', 'Couple, expecting a child': 'partners', "Dating, against her father's wishes": 'courting', 'Lovers from feuding families': 'courting', 'Couple, fellow adventurers': 'partners', 'Boyfriend and girlfriend': 'courting', 'Husband and wife': 'married',
    'Going steady': 'courting', 'In a relationship': 'courting', 'Having an affair': 'courting', Soulmates: 'courting', 'Romantically involved': 'courting', 'On a break': 'separated', 'Secretly in love': 'interest', 'Going out': 'courting', Together: 'courting', 'Living together, colleagues': 'partners', 'Mutual pining': 'interest', 'Friends, growing feelings': 'interest', 'Crush, one-sided': 'interest', 'More than just friends': 'interest', 'Lord and maid, in love': 'courting' };
  for (const [said, bond] of Object.entries(bonds)) assert.equal(tieOf(said).bond, bond, said);
  for (const said of ['Friends', 'Best friends', 'Childhood friends', 'Friends and colleagues', 'Acquaintances', 'Close as sisters', 'Twin sisters', 'Cousins, close friends', 'Business partners', 'Lord and maid', 'Teacher and pupil', 'Rivals', 'Enemies', 'Allies', 'Roommates', 'Spirit and foster daughter', 'Sponsor and candidate', 'Drinking buddies']) {
    const view = story([`New: Rem & Doran | ${said}, warm | They cook together. | Subaru knows: yes`, `Learned: Otto & Mina | ${said} | They cook together`]);
    assert.deepEqual([view.data.actors, view.data.connections, view.dropped], [[], [], 0], said);
  }
  assert.deepEqual(tell(story(['New: Doran & Lissa | Love interest, warm | x'], ["Changed: Doran & Lissa | Couple, against her father's wishes | x"])), ["Doran & Lissa: Couple, against her father's wishes, warm"]);
  // Only friends again: the romance is over, and that they were friends is not kept as one.
  assert.deepEqual(tell(story(['New: Doran & Lissa | Dating, warm | x', 'New: Otto & Mina | Love interest | x'], ['Changed: Doran & Lissa | Friends | They agreed it was better so.', 'Changed: Otto & Mina | Friends | He let it go.'])), ['Doran & Lissa: Broken up, distant', 'Otto & Mina: Feelings faded, distant']);
  // A quarrel does not part them, and what the character learns of a friendship is no news here.
  assert.deepEqual(tell(story(['New: Doran & Lissa | Dating, warm | x | Subaru knows: no'], ['Learned: Doran & Lissa | Good friends | Mina said so'])), ['Doran & Lissa: Dating, warm']);
  assert.deepEqual(known(story(['New: Doran & Lissa | Dating, warm | x | Subaru knows: no'], ['Learned: Doran & Lissa | Good friends | Mina said so'], ['Learned: Doran & Lissa | His brother owes money'], ['Changed: Doran & Lissa | | They bicker at the market. | Subaru knows: yes'])), []);
});

test('What older saves hold is cut down to the love in it', () => {
  const state = (bond, summary = 'x') => ({ bond, tone: 'warm', summary }), event = (sequence, bond, extra = {}) => ({ id: `change_${sequence}`, sequence, asOf: sequence, kind: 'life_event', visibility: 'offscreen', storyTime: `Day ${sequence}`, source: 'Added by you', title: 'x', summary: 'x', why: '', state: state(bond), ...extra });
  const actor = (id, name) => ({ id, name, role: '', note: '', origin: 'manual' }), stored = { actors: [actor('a1', 'Rem'), actor('a2', 'Doran'), actor('a3', 'Otto'), actor('a4', 'Mina')], connections: [
    { id: 'c1', aId: 'a1', bId: 'a2', origin: 'manual', note: '', baseline: { visibility: 'known', storyTime: 'Day 0', source: 'x', state: state('friends') }, events: [event(1, 'close_friends'), event(2, 'courting'), event(3, 'courting', { kind: 'discovery', asOf: 2, visibility: 'known' }), event(4, 'married'), event(5, 'friends')] },
    { id: 'c2', aId: 'a3', bId: 'a4', origin: 'manual', note: '', baseline: { visibility: 'known', storyTime: 'Day 0', source: 'x', state: state('friends') }, events: [] }] };
  const view = project([], { stored });
  assert.deepEqual([view.data.actors.map(item => item.name), tell(view)], [['Rem', 'Doran'], ['Rem & Doran: Broken up, warm']]);
  const [link] = view.data.connections;
  assert.deepEqual([link.baseline.state.bond, link.baseline.storyTime, link.events.map(item => [item.asOf, item.state.bond])], ['courting', 'Day 2', [[0, 'courting'], [4, 'married'], [5, 'former_partners']]]);
  assert.deepEqual(known(view), ['Dating, warm']);
  assert.deepEqual(normalizeRelationshipData(view.data, { strict: true }), view.data);
});

test('The shapes a model writes about a person', () => {
  const note = line => story(['New: Blake & Fiona | Love interest | x', line]).data.actors.map(actor => actor.note).filter(Boolean);
  for (const line of ['Person: Blake | Likes: ale | Dislikes: rain', 'Person: Blake: likes ale, dislikes rain', '- **Person:** Blake, Likes: ale, Dislikes: rain', 'Person: Blake; likes: ale; dislikes: rain', 'Person: Blake - Likes: ale - Dislikes: rain', 'Person: Blake: Likes: ale | Dislikes: rain.', 'Persons: Blake | Likes ale | Hates rain', 'Person: Blake (carter)\nLikes: ale\nDislikes: rain']) assert.deepEqual(note(line), ['Likes: ale. Dislikes: rain.'], line);
  assert.deepEqual(note('Person: Blake | Likes: ale | songs\nTone: warm\nSubaru knows: yes'), ['Likes: ale, songs.']);
  assert.deepEqual(note('Person: Blake & Fiona | Likes: dancing'), ['Likes: dancing.', 'Likes: dancing.']);
  assert.deepEqual(note('Person: Blake | Likes: people who value honesty, old songs | Wants: —'), ['Likes: people who value honesty, old songs.']);
  assert.deepEqual(tell(story(['New: Blake & Fiona | Step: Love interest', 'New: Doran & Lissa\nTie: Love interest, warm\nStep: Dating, warm'])), ['Blake & Fiona: Love interest, warm', 'Doran & Lissa: Love interest, warm']);
  // A long note of your own is never cut or changed.
  const stored = story(['New: Blake & Fiona | Love interest | x']).data; Object.assign(stored.actors[0], { origin: 'manual', note: `Quiet.\nNature: ${'calm '.repeat(70)}end` });
  assert.equal(project(feed(['Person: Blake | Likes: ale, songs, long walks along the river']), { stored }).data.actors[0].note, stored.actors[0].note);
});

test('Who somebody is stays unknown while the pair is, and comes with it when it is plain', () => {
  const shown = view => views(view)[1].actors.map(actor => actor.role), base = 'New: Blake & Fiona | Love interest, warm | They met. | Subaru knows: yes';
  assert.deepEqual(shown(story([base], ['Changed: Blake & Fiona | Married, warm | They wed. | Subaru knows: no', "Person: Fiona (Blake's wife) | Likes: tea"], ['Changed: Blake & Fiona | | They bicker. | Subaru knows: yes'])), ['', '']);
  assert.deepEqual(shown(story(["New: Blake (carter) & Fiona (mother of Blake's unborn child) | Dating | x | Subaru knows: no"], ['Learned: Blake & Fiona | Dating'])), ['Carter', '']);
});

test('An older step found out late does not change where they stand', () => {
  const view = story(['New: Blake & Fiona | Love interest, warm | They met. | Subaru knows: yes'], ['Changed: Blake & Fiona | Dating, warm | He kissed her. | Subaru knows: no'], ['Changed: Blake & Fiona | Married, warm | They wed. | Subaru knows: yes'], ['Learned: Blake & Fiona | Dating | He had kissed her long ago']);
  assert.deepEqual([tell(view), known(view)], [['Blake & Fiona: Married, warm'], ['Married, warm']]);
  invalidateNPCRelationshipTransientState();
});

test('Time since the last word on them counts story replies and holds after your own change', () => {
  const says = mes => [{ is_user: true, mes: 'x' }, { is_user: false, mes }], chat = [...says(block(['New: Doran & Lissa | Love interest | x'])), ...says('a'), ...says('b'), ...says('c')], replies = entries(['New: Doran & Lissa | Love interest | x'], 1);
  assert.deepEqual([silenceAfter(chat, replies), silenceAfter(chat, replies, 7), silenceAfter(chat, [])], [3, 2, 0]);
  const two = [...entries(['New: Doran & Lissa | Love interest | x'], 1), ...entries(['New: Otto & Mina | Love interest | x | Since: 12 March, Year 0'], 5)], options = { user: 'Subaru', timeAt: index => `${index + 10} May, Year 0, 08:00` };
  const fresh = projectRelations(undefined, two, options), later = projectRelations(fresh.data, two, { ...options, absorbed: two.map(item => item.key) });
  assert.deepEqual([fresh.lastTime, later.lastTime, fresh.lastSaid, later.lastSaid], ['15 May, Year 0, 08:00', '15 May, Year 0, 08:00', 6, 6]);
  // "New: none" and a word about a person end the asking too.
  assert.equal(projectRelations(undefined, [...two, ...entries(['New: none'], 9)], options).lastTime, '19 May, Year 0, 08:00');
  // A change you wrote down yourself counts as well.
  const mine = structuredClone(fresh.data); mine.connections[0].events.push({ id: 'change_1', sequence: 1, asOf: 1, kind: 'life_event', visibility: 'known', storyTime: '18 May, Year 0', source: 'Added by you', title: 'x', summary: 'x', why: '', state: { bond: 'interest', tone: 'warm', summary: 'x' } });
  assert.equal(projectRelations(mine, two, { ...options, absorbed: two.map(item => item.key) }).lastTime, '18 May, Year 0');
});

test('"Adult" in front of a trade is an answer to the age rule, not part of who they are', () => {
  const roles = line => story([line]).data.actors.map(actor => actor.role);
  assert.deepEqual(roles('New: Doran (carpenter) & Elske (adult basket maker in Arlam) | Love interest, warm | They compared timber and willow. | Subaru knows: no'), ['Carpenter', 'Basket maker in Arlam']);
  assert.deepEqual(roles('New: Doran (an adult carpenter) & Elske (adult) | Love interest, warm | They met. | Subaru knows: no'), ['Carpenter', 'Adult']);
  assert.deepEqual(roles('New: Doran (carpenter) & Elske (adult schoolgirl) | Love interest, warm | They met. | Subaru knows: no').at(-1), 'Adult schoolgirl', 'without the word it would read as a child');
});
