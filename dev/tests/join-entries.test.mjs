// Two entries that are one person or one group, joined by the player: the numbers, ties, reports and
// histories come together under the name they pick, and later replies with either name find it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bondsHistory, bondsPrompt, bondsReplyEntries, joinPeople, normalizeBondPeople, parseBondsReply, setAside, storedBonds, valueOf } from '../extension/ui/bonds-model.js';
import { bondsHere } from '../extension/host-world-card.js';
import { bondsView, handleBondsAction } from '../extension/ui/bonds-panels.js';
import { freshChatState, validateValues } from '../extension/ui/workspace-state.js';
import { renderStory } from '../extension/ui/story-panels.js';
import { handleReputationAction, fameView, invalidateReputationTransientState } from '../extension/ui/reputation.js';
import { fameReplyEntries, famePrompt, joinGroups, parseFameReply } from '../extension/ui/reputation-tracking.js';
import { familyProjection, familyReplyEntries, parseFamilyReply } from '../extension/ui/family-tracking.js';
import { handleFamilyAction, renderFamilyTree } from '../extension/ui/family-tree.js';

const reply = (tag, lines, n) => ({ send_date: `d${n}`, mes: `Text.\n\n<!--\n<${tag}>\n${lines}\n</${tag}>\n-->` });
// A dialog with the fields a handler reads.
function dialog(fields = {}, form = {}) {
  const nodes = Object.entries(fields).map(([name, value]) => ({ name, value: String(value), checked: true, dataset: {} }));
  const root = { dataset: form, querySelector: selector => {
    const named = /\[name="([^"]+)"\]/.exec(selector)?.[1];
    if (named) return nodes.find(node => node.name === named) ?? null;
    return /data-person/.test(selector) ? { dataset: { person: form.person ?? '' } } : null;
  }, querySelectorAll: selector => { const named = /\[name="([^"]+)"\]/.exec(selector)?.[1]; return named ? nodes.filter(node => node.name === named) : []; } };
  return data => ({ dataset: data ?? {}, closest: () => root });
}
function stage(host) {
  const modals = [], toasts = [], state = { nativeMode: true, ...freshChatState(), host };
  const api = { state, modal: options => modals.push(options), closeModal() {}, changed() { state.values = { ...state.values, ...structuredClone(validateValues(state.values)) }; }, render() {}, toast: (text, options) => toasts.push([text, !!options?.error]) };
  return { api, state, modals, toasts };
}

// ----------------------------------------------------------------- Bonds --
const bondsStage = (...texts) => {
  const read = list => list.flatMap((text, n) => { const message = reply('Bonds_Update', text, n); return bondsReplyEntries(message, parseBondsReply(message.mes), n * 2 + 1); });
  const set = stage({ hasChat: true, bonds: { user: 'Subaru', reply: texts.length * 2, replies: read(texts) } });
  return { ...set, tell: (...list) => { set.state.host = { ...set.state.host, bonds: { ...set.state.host.bonds, reply: list.length * 2, replies: read(list) } }; }, person: name => bondsView(set.state).people.find(item => item.name === name), names: () => bondsView(set.state).people.map(item => item.name) };
};
const FIRST = 'The scarred merchant.Start: Affection 10, Trust 12 (he sold you a map)', SECOND = 'Kadomon.Start: Affection 20, Trust 25 (he fed you)';

test('Bonds: two entries of one person become one, and later replies with either name go there', () => {
  const b = bondsStage(FIRST, `${SECOND}\nThe scarred merchant.Trust: +2 (you paid at once)`, 'Kadomon.Trust: +3 (you brought his daughter home)');
  assert.deepEqual(b.names(), ['The scarred merchant', 'Kadomon']);
  handleBondsAction('bonds:join', { dataset: { name: 'Kadomon' } }, b.api);
  assert.match(b.modals.at(-1).title, /Join Kadomon with/);
  assert.match(b.modals.at(-1).body, /data-other="The scarred merchant"[^]*Affection 10 · Trust 14/);
  handleBondsAction('bonds:join-with', { dataset: { name: 'Kadomon', other: 'The scarred merchant' } }, b.api);
  // Known first as the merchant: his numbers, and what Kadomon gained on top.
  assert.match(b.modals.at(-1).body, /<dt>Trust<\/dt><dd>17<\/dd>/);
  assert.equal(b.names().length, 2, 'nothing changes before you say so');
  handleBondsAction('bonds:join-save', dialog({ 'join-name': 'Kadomon' })({ name: 'Kadomon', other: 'The scarred merchant' }), b.api);
  assert.deepEqual(b.names(), ['Kadomon']);
  const one = b.person('Kadomon');
  assert.deepEqual([one.values.Affection, one.values.Trust, one.also], [10, 17, ['The scarred merchant']]);
  assert.deepEqual(one.log.map(entry => entry.kind), ['known', 'change', 'known', 'change', 'edit']);
  // What stood after each earlier reply is still right.
  const past = bondsHistory(storedBonds(b.state.values), b.state.host.bonds.replies, { fields: b.state.values['blockFields.bonds'], absorbed: b.state.values['bonds.absorbed'], tail: { index: b.state.values['bonds.tailIndex'], keys: b.state.values['bonds.tailKeys'] }, last: 5 });
  assert.deepEqual([1, 3, 5].map(index => past.at(index)[0].values.Trust), [12, 14, 17]);
  assert.match(renderStory('bonds', b.state), /Also The scarred merchant/);
  // Either name, and a shorter form of the other one, find him.
  b.tell(FIRST, `${SECOND}\nThe scarred merchant.Trust: +2 (you paid at once)`, 'Kadomon.Trust: +3 (you brought his daughter home)', 'The scarred merchant.Trust: +1 (you waved)', 'Kadomon.Affection: +2 (you ate his fruit)');
  assert.deepEqual(b.names(), ['Kadomon']);
  assert.deepEqual([b.person('Kadomon').values.Affection, b.person('Kadomon').values.Trust], [12, 18]);
  // The story hears of one person.
  const text = bondsPrompt(bondsView(b.state), { user: 'Subaru', present: ['The scarred merchant'] });
  assert.match(text, /\nKadomon: /); assert.doesNotMatch(text, /scarred merchant/);
});

test('Bonds: the last reply swiped away takes only its own part back out of a joined entry', () => {
  const last = 'Kadomon.Trust: +3 (you brought his daughter home)', b = bondsStage(FIRST, SECOND, last);
  handleBondsAction('bonds:join-save', dialog({ 'join-name': 'Kadomon' })({ name: 'The scarred merchant', other: 'Kadomon' }), b.api);
  assert.equal(b.person('Kadomon').values.Trust, 15);
  b.tell(FIRST, SECOND, 'Kadomon.Trust: -2 (you mocked his fruit)');
  assert.deepEqual(b.names(), ['Kadomon']);
  assert.equal(b.person('Kadomon').values.Trust, 10);
  assert.deepEqual(b.person('Kadomon').log.filter(entry => entry.kind === 'change').map(entry => entry.applied), [-2]);
  // The reply that first named him swiped away: the merchant stays, under the name you chose.
  const c = bondsStage(FIRST, SECOND);
  handleBondsAction('bonds:join-save', dialog({ 'join-name': 'Kadomon' })({ name: 'The scarred merchant', other: 'Kadomon' }), c.api);
  c.tell(FIRST, 'Kadomon.Trust: +1 (you waved)');
  assert.deepEqual([c.names(), c.person('Kadomon').values.Trust, c.person('Kadomon').values.Affection], [['Kadomon'], 13, 10]);
});

test('Bonds: numbers set by hand stand, words come from the other entry, and names stay distinct', () => {
  const fields = [{ label: 'Trust', type: 'meter', max: 100 }, { label: 'Bond', type: 'text' }];
  const people = normalizeBondPeople([
    { name: 'Rem', values: { Trust: 20 }, log: [{ at: 2, kind: 'known', text: 'Trust 18', reason: 'x' }, { at: 4, kind: 'change', field: 'Trust', requested: 2, applied: 2, reason: 'x' }, { at: 9, kind: 'change', field: 'Trust', requested: 1, applied: 1, reason: 'x' }] },
    { name: 'The blue maid', values: { Trust: 60, Bond: 'devoted' }, also: ['the Blue Maid', 'Maid in blue'], log: [{ at: 6, kind: 'edit', field: 'Trust', to: 60, reason: 'Set by you' }] },
    { name: 'Ram', values: {}, log: [] },
  ]);
  assert.deepEqual(people[1].also, ['Maid in blue'], 'its own name is no other name');
  const joined = joinPeople(people, 'The blue maid', 'Rem', 'Rem', { fields, at: 11 });
  assert.deepEqual(joined.map(person => person.name), ['Rem', 'Ram']);
  assert.deepEqual([valueOf(joined[0], fields[0]), valueOf(joined[0], fields[1]), joined[0].also], [61, 'devoted', ['The blue maid', 'Maid in blue']]);
  assert.equal(people.length, 3, 'the list it came from is left alone');
  assert.equal(joinPeople(people, 'Rem', 'Rem', 'Rem'), people);
  // Saved, opened again, copied to a new chat.
  assert.deepEqual(normalizeBondPeople(JSON.parse(JSON.stringify(joined))).map(person => person.also), [['The blue maid', 'Maid in blue'], undefined]);
});

test('Bonds: somebody of the scene without a bond can be joined, and is not listed twice after it', () => {
  const b = bondsStage(FIRST), cast = [{ name: 'Kadomon', present: true, mood: 'Gruff' }];
  Object.assign(b.state.values, { 'bonds.people': joinPeople(normalizeBondPeople([{ name: 'The scarred merchant', values: { Trust: 12 }, log: [] }]), 'The scarred merchant', 'Kadomon', 'The scarred merchant') });
  const view = bondsView(b.state), here = bondsHere({ view }, { view: { cast } });
  assert.deepEqual([here.here.map(person => person.name), here.starting, here.moods], [['The scarred merchant'], [], { 'The scarred merchant': 'Gruff' }]);
  assert.deepEqual(setAside(view.people, view.tracked, { at: 500, here: ['Kadomon'] }), []);
});

test('Bonds: a reply that names a joined person adds the name, and the one you chose stays', () => {
  const b = bondsStage(FIRST, SECOND);
  handleBondsAction('bonds:join-save', dialog({ 'join-name': 'Kadomon' })({ name: 'The scarred merchant', other: 'Kadomon' }), b.api);
  b.tell(FIRST, SECOND, 'The scarred merchant.Name: Risch Aldo\nRisch Aldo.Trust: +1 (he told you)');
  assert.deepEqual([b.names(), b.person('Kadomon').also, b.person('Kadomon').values.Trust], [['Kadomon'], ['The scarred merchant', 'Risch Aldo'], 13]);
});

test('Bonds: a name unticked in the editor, or given to somebody else, leads there no more', () => {
  const b = bondsStage(FIRST, SECOND);
  handleBondsAction('bonds:join-save', dialog({ 'join-name': 'Kadomon' })({ name: 'The scarred merchant', other: 'Kadomon' }), b.api);
  handleBondsAction('bonds:person-edit', { dataset: { name: 'Kadomon' } }, b.api);
  assert.match(b.modals.at(-1).body, /name="also-name" value="The scarred merchant" checked/);
  handleBondsAction('bonds:person-save', dialog({ 'bond-name': 'The scarred merchant' }, { person: '' })(), b.api);
  assert.deepEqual([b.names(), b.person('Kadomon').also], [['Kadomon', 'The scarred merchant'], undefined]);
});

// ----------------------------------------------------------- Family Tree --
const familyStage = (...texts) => {
  const read = list => list.flatMap((text, n) => { const message = { ...reply('Family_Update', text, n), send_date: `2026-12-0${n + 1}T10:00:00.000Z` }; return familyReplyEntries(message, parseFamilyReply(message.mes), n * 2 + 1); });
  const host = list => ({ hasChat: true, family: { user: 'Subaru', replies: read(list), aliases: [], times: {} } });
  const set = stage(host(texts)), bot = () => familyProjection(set.state).active;
  const label = () => bot().relations.map(item => { const name = id => bot().members.find(member => member.id === id).name; return `${name(item.from)} ${item.fromLabel} > ${name(item.to)} ${item.toLabel}`; });
  return { ...set, bot, label, tell: (...list) => { set.state.host = host(list); }, who: name => bot().members.find(item => item.name === name), names: () => bot().members.slice(1).map(item => item.name),
    act: (action, data, fields) => handleFamilyAction(`family:${action}`, dialog(fields)({ botId: bot().id, ...data }), set.api) };
};
const NAOKO = 'Family: Naoko | Mother of Subaru | Age: 45, Personality: warm', MARRIED = 'Family: Kenichi | Father of Subaru, husband of Naoko';

test('Family Tree: two members of one person become one, with the ties and details of both', async () => {
  const f = familyStage(`${NAOKO}\n${MARRIED}`, 'Family: Mrs. Hoshino | Sister of Kenichi | Hair: black', 'Family: Yui | Daughter of Mrs. Hoshino');
  // The story called his mother's sister-in-law by her married name; you know better: it is Naoko.
  assert.deepEqual(f.names(), ['Naoko', 'Kenichi', 'Mrs. Hoshino', 'Yui']);
  const [naoko, other] = [f.who('Naoko'), f.who('Mrs. Hoshino')];
  await f.act('member-join', { id: naoko.id });
  assert.match(f.modals.at(-1).body, /data-other="[^"]+"[^]*Mrs\. Hoshino/);
  await f.act('member-join-with', { id: naoko.id, other: other.id });
  assert.match(f.modals.at(-1).body, /Mother of you · Wife of Kenichi · Mother of Yui/);
  assert.match(f.modals.at(-1).body, /Not kept: Sister of Kenichi\./);
  await f.act('member-join-save', { id: naoko.id, other: other.id }, { 'join-name': 'Mrs. Hoshino' });
  assert.deepEqual(f.toasts.at(-1), ['Naoko and Mrs. Hoshino are one family member now: Mrs. Hoshino.', false]);
  assert.deepEqual([f.names(), f.who('Mrs. Hoshino').also, f.who('Mrs. Hoshino').id], [['Mrs. Hoshino', 'Kenichi', 'Yui'], ['Naoko'], naoko.id]);
  // One tie to Kenichi, the one Naoko had.
  assert.deepEqual(f.label().sort(), ['Kenichi Father > You Child', 'Kenichi Husband > Mrs. Hoshino Wife', 'Mrs. Hoshino Mother > You Child', 'Mrs. Hoshino Mother > Yui Daughter']);
  assert.deepEqual(f.who('Mrs. Hoshino').profile.age, '45');
  assert.match(f.who('Mrs. Hoshino').profile.appearance, /black/);
  assert.match(renderFamilyTree(f.state), /Also Naoko/);
  // Later replies with either name mean her.
  f.tell(`${NAOKO}\n${MARRIED}`, 'Family: Mrs. Hoshino | Sister of Kenichi | Hair: black', 'Family: Yui | Daughter of Mrs. Hoshino', 'Changed: Naoko | Age: 46 | Why: her birthday\nFamily: Ren | Son of Naoko', 'Changed: Mrs. Hoshino | Age: 47 | Why: another year');
  assert.deepEqual([f.names(), f.who('Mrs. Hoshino').profile.age], [['Mrs. Hoshino', 'Kenichi', 'Yui', 'Ren'], '47']);
  assert.ok(f.label().includes('Mrs. Hoshino Mother > Ren Son'));
});

test('Family Tree: a swiped reply after a join, "You", pets, and what may not be joined', async () => {
  const f = familyStage(NAOKO, 'Family: Mrs. Hoshino | Aunt of Subaru\nFamily: Pochi | Pet of Subaru | Species: dog');
  await f.act('member-join-save', { id: f.who('Naoko').id, other: f.who('Mrs. Hoshino').id }, { 'join-name': 'Naoko' });
  assert.deepEqual([f.names(), f.label()], [['Naoko', 'Pochi'], ['Naoko Mother > You Child', 'You Caretaker > Pochi Pet']]);
  // The reply with Mrs. Hoshino swiped away: Naoko is still there, once, and the dog is gone.
  f.tell(NAOKO, 'Family: Kenichi | Father of Subaru');
  assert.deepEqual([f.names(), f.who('Naoko').also], [['Naoko', 'Kenichi'], ['Mrs. Hoshino']]);
  // The player under another name.
  const g = familyStage('Family: Barusu | Brother of Rem\nFamily: Rem | Fiancée of Subaru', 'Family: Pochi | Pet of Rem');
  assert.ok(g.who('Barusu'));
  const you = g.bot().rootId;
  await g.act('member-join-save', { id: g.who('Barusu').id, other: you }, { 'join-name': 'You' });
  assert.deepEqual([g.names(), g.bot().members[0].name, g.bot().members[0].id, g.bot().members[0].also, g.label().length], [['Rem', 'Pochi'], 'You', you, ['Barusu'], 2]);
  // A pet is offered nobody but pets.
  await g.act('member-join', { id: g.who('Rem').id });
  assert.doesNotMatch(g.modals.at(-1).body, /Pochi/);
  // Mother and child cannot become one another's parent: the tie between the two goes.
  const h = familyStage('Family: Naoko | Mother of Subaru\nFamily: Chiyo | Mother of Naoko');
  await h.act('member-join-save', { id: h.who('Naoko').id, other: h.who('Chiyo').id }, { 'join-name': 'Naoko' });
  assert.deepEqual([h.names(), h.label()], [['Naoko'], ['Naoko Mother > You Child']]);
});

// ------------------------------------------------------- Fame & Infamy --
const fameStage = (...texts) => {
  const read = list => list.flatMap((text, n) => { const message = reply('Fame_Update', text, n); return fameReplyEntries(message, parseFameReply(message.mes), n * 2 + 1); });
  const host = list => ({ hasChat: true, reputation: { user: 'Subaru', replies: read(list) } });
  const set = stage(host(texts));
  const view = () => fameView(set.state), group = name => view().audiences.find(item => item.name === name);
  return { ...set, view, group, tell: (...list) => { set.state.host = host(list); }, names: () => view().audiences.map(item => item.name), heard: name => view().records.filter(record => record.audienceIds.includes(group(name).id)).map(record => record.title),
    act: (action, data, fields) => handleReputationAction(`reputation:${action}`, dialog(fields)(data), set.api) };
};
const HOUSE = 'Deed: Saved the kitchen maid | Among: Mansion household | Seen as: admired | Weight: notable | Source: Rem saw it | About: He pulled her out of the fire.\nKnown as: Butler | Type: occupation | Among: Mansion household | About: Works at the mansion',
  STAFF = 'Rumor: He talks to spirits | Among: Roswaal estate workers, Arlam villagers | Seen as: divisive | Source: a gardener | About: Heard at night.\nKnown as: Butler | Type: occupation | Among: Roswaal estate workers | About: New butler at the mansion';

test('Fame: two groups become one, with what reached either of them, and either name finds it later', async () => {
  invalidateReputationTransientState();
  const f = fameStage(HOUSE, STAFF);
  assert.deepEqual(f.names(), ['Mansion household', 'Roswaal estate workers', 'Arlam villagers']);
  const [house, staff] = [f.group('Mansion household').id, f.group('Roswaal estate workers').id];
  await f.act('audience-join', { id: staff });
  assert.match(f.modals.at(-1).body, /Mansion household[^]*Place \/ community · 2 reports/);
  await f.act('audience-join-with', { id: staff, other: house });
  assert.match(f.modals.at(-1).body, /<dt>Reports<\/dt><dd>3<\/dd>/);
  assert.match(f.modals.at(-1).body, /One report was known to both, so it counts once\./);
  await f.act('audience-join-save', { id: staff, other: house }, { 'join-name': 'Mansion household' });
  assert.deepEqual(f.toasts.at(-1), ['Roswaal estate workers and Mansion household are one audience now: Mansion household.', false]);
  assert.deepEqual([f.names(), f.group('Mansion household').also, f.heard('Mansion household').sort(), f.heard('Arlam villagers')],
    [['Mansion household', 'Arlam villagers'], ['Roswaal estate workers'], ['Butler', 'He talks to spirits', 'Saved the kitchen maid'], ['He talks to spirits']]);
  assert.equal(f.state.values['reputation.activeAudienceId'], house);
  // The newer account of the same role stands.
  assert.equal(f.view().records.find(record => record.kind === 'profile').profile.relation, 'New butler at the mansion');
  // Later replies with either name, and with a looser form of it.
  f.tell(HOUSE, STAFF, 'News: Hired a cook | Among: Roswaal estate workers | Source: Rem saw it | About: x', 'News: Broke a vase | Among: The household of the mansion | Source: Ram saw it | About: y');
  assert.deepEqual([f.names(), f.heard('Mansion household').length], [['Mansion household', 'Arlam villagers'], 5]);
  const text = famePrompt(f.view(), { user: 'Subaru' });
  assert.match(text, /\nMansion household \(/); assert.doesNotMatch(text, /estate workers/);
});

test('Fame: the reply that brought the second group swiped away, and one deed told apart to both', async () => {
  invalidateReputationTransientState();
  const f = fameStage(HOUSE, STAFF);
  await f.act('audience-join-save', { id: f.group('Roswaal estate workers').id, other: f.group('Mansion household').id }, { 'join-name': 'Roswaal Mansion' });
  assert.deepEqual(f.names(), ['Mansion household', 'Arlam villagers'].map(name => name === 'Mansion household' ? 'Roswaal estate workers' : name), 'a name that is neither of the two is not taken');
  f.tell(HOUSE, 'News: Broke a vase | Among: Mansion household | Source: Ram saw it | About: y');
  assert.deepEqual([f.names(), f.heard('Roswaal estate workers').sort()], [['Roswaal estate workers'], ['Broke a vase', 'Butler', 'Saved the kitchen maid']]);
  // The same event as two deeds, one for each group: a group holds an event once.
  const deed = (id, at, audienceIds) => ({ id, eventId: 'fire', kind: 'deed', title: `Fire ${id}`, summary: '', storyDate: '', audienceIds, reported: true, attribution: 'identified', certainty: 'confirmed', impact: 'positive', significance: 'minor', source: { kind: 'witness', name: 'Rem', detail: 'saw it', channel: 'direct' }, at });
  const next = joinGroups({ audiences: [{ id: 'a', name: 'A', kind: 'place', description: '' }, { id: 'b', name: 'B', kind: 'place', description: 'Workers' }, { id: 'c', name: 'C', kind: 'place', description: '' }], records: [deed('one', 2, ['a', 'c']), deed('two', 6, ['b'])] }, 'a', 'b', 'B', ['A', 'B']);
  assert.deepEqual([next.audiences.map(item => [item.id, item.name, item.description, item.also]), next.records.map(record => [record.id, record.audienceIds])], [[['a', 'B', 'Workers', ['A']], ['c', 'C', '', undefined]], [['one', ['c']], ['two', ['a']]]]);
});
