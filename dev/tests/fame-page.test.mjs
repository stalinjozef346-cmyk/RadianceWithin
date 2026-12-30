// The Fame & Infamy page: the whole world, standing with organizations, nicknames, which side a group is on,
// what the public makes of a deed, and titles that fade.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleReputationAction, handleReputationChange, invalidateReputationTransientState, renderReputation } from '../extension/ui/reputation.js';
import { normalizeReputationRecords, reputationView } from '../extension/ui/reputation-model.js';
import { nicknameDue, standingLabel } from '../extension/ui/renown.js';
import { validateValues } from '../extension/ui/workspace-state.js';
import { harness } from './shell-fixture.mjs';

const TOWNS = ['Arlam villagers', 'Priestella residents', 'Westport residents', 'Ganaks townsfolk', 'Flanders citizens'];
const towns = TOWNS.map((name, index) => ({ id: `t${index + 1}`, name, kind: 'place', description: '' }));
const guild = { id: 'guild', name: 'Silver Guild', kind: 'faction', description: '' }, family = { id: 'family', name: 'Costa family', kind: 'faction', description: '', side: 'criminal' }, everyone = { id: 'all', name: 'The public', kind: 'place', description: '' };
const source = { kind: 'witness', name: 'Iris', detail: 'Saw it happen.', channel: 'word_of_mouth' };
const deed = (id, audienceIds, extra = {}) => ({ id, eventId: id, kind: 'deed', title: `Deed ${id}`, summary: '', storyDate: 'Day 1', audienceIds, reported: true, attribution: 'identified', certainty: 'confirmed', impact: 'positive', significance: 'major', source, ...extra });
const flat = html => html.replace(/<svg[^]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const part = (html, start, end) => flat(html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start))));

function page(audiences, records, active = audiences[0].id, now = '') {
  invalidateReputationTransientState();
  const state = { nativeMode: true, host: { hasChat: true, reputation: { user: 'Ari', replies: [], ...(now ? { now } : {}) } }, values: { 'reputation.audiences': structuredClone(audiences), 'reputation.records': normalizeReputationRecords(records, audiences, { strict: true }), 'reputation.activeAudienceId': active, 'reputation.subjectName': '{user}', 'reputation.filled': true } };
  let modal = null; const toasts = [];
  const api = { state, modal: value => { modal = value; }, closeModal() {}, toast: text => toasts.push(text), changed() { validateValues(state.values); }, render() {} };
  const act = (name, dataset = {}, fields = null, checked = []) => {
    const form = fields && { dataset: { draft: /data-draft="([^"]+)"/.exec(modal.body)[1] }, querySelector: selector => { const field = /name="([^"]+)"/.exec(selector)?.[1]; return field in fields ? { value: fields[field] } : null; }, querySelectorAll: selector => /audienceIds/.test(selector) ? checked.map(value => ({ value })) : [] };
    return handleReputationAction(`reputation:${name}`, { dataset, closest: () => form ? { querySelector: selector => selector.includes(/data-reputation-form="([^"]+)"/.exec(modal.body)[1]) ? form : null, querySelectorAll: form.querySelectorAll } : null }, api);
  };
  return { state, act, toasts, get modal() { return modal; }, html: () => renderReputation(state), group: id => state.values['reputation.audiences'].find(item => item.id === id), record: id => state.values['reputation.records'].find(item => item.id === id),
    world: () => part(renderReputation(state), '<section class="rp-world', '</section>'), row: () => part(renderReputation(state), '<section class="rp-across"', '</section>'), cards: () => part(renderReputation(state), '<div class="rp-summary-grid', '<div class="rp-overview-columns'), header: () => part(renderReputation(state), '<div class="rp-toolbar rp-header', '<div class="rp-recognition') };
}

test('the world card says how far the world is from knowing you, on the side that is further', () => {
  assert.match(page([towns[0]], []).world(), /The whole world does not know you yet It takes 5 settlements/);
  const p = page([...towns, guild], [deed('a', ['t1', 't2', 'guild']), deed('b', ['t3'], { impact: 'negative' })]);
  assert.match(p.world(), /2 of 5 settlements hold you at Respected or higher: Arlam villagers, Priestella residents\./);
  assert.doesNotMatch(p.world(), /Distrusted|nickname/);
  assert.match(page(towns, [deed('b', ['t3'], { impact: 'negative' })]).world(), /1 of 5 settlements holds you at Distrusted or worse: Westport residents\./);
  // No audience, no card.
  assert.doesNotMatch(page([], [], '').html(), /The whole world/);
});

test('once the world knows you, the card says what that rests on', () => {
  const p = page(towns, [deed('a', towns.map(item => item.id))]);
  assert.match(p.world(), /The whole world knows you Fame: Respected 5 settlements hold you at Respected or higher: Arlam villagers/);
  assert.doesNotMatch(p.world(), /Infamy/); assert.match(p.world(), /Give a nickname/);
  const one = page([towns[0]], [deed('d', ['t1'], { significance: 'legendary', title: 'Slew the <dragon>' })]);
  assert.match(one.world(), /Fame: Celebrated From an extraordinary deed: “Slew the &lt;dragon&gt;”\./);
  // A killing the mafia admires is a bad deed to the world.
  const bad = page([family, towns[0]], [deed('k', ['family', 't1'], { significance: 'legendary', public: 'bad', title: 'Shot the mayor' })]);
  assert.match(bad.world(), /Infamy: Notorious From an extraordinary deed: “Shot the mayor”/); assert.doesNotMatch(bad.world(), /Fame:/);
});

test('an audience for the public is the world card, and is not listed twice', () => {
  const p = page([...towns, everyone], [deed('a', ['t1', 'all'])], 'all');
  assert.match(p.html(), /rp-world is-active[^]*?data-audience-id="all" aria-pressed="true"/);
  assert.doesNotMatch(p.row(), /The public/); assert.match(p.row(), /Arlam villagers/);
  assert.match(p.cards(), /1 of 5 settlements holds you at Respected or higher Infamy .*No settlement holds you at Distrusted or worse yet/);
  assert.doesNotMatch(p.cards(), /Standing with them/);
});

test('an organization has a standing beside its titles, criminals only that, a place none', () => {
  const p = page([guild, family, towns[0]], [deed('k', ['guild', 'family', 't1'], { public: 'bad' })]);
  assert.match(p.cards(), /^Fame .*Nothing known here brings you Fame Infamy Title here Distrusted From 1 confirmed deed known here Standing with them Trusted From 1 admired deed known here Bounties/);
  assert.match(p.html(), /rp-summary-grid has-4/);
  assert.match(p.row(), /Silver Guild Known locally Distrusted Standing: Trusted Costa family Known locally Standing: Trusted Arlam villagers/);
  p.state.values['reputation.activeAudienceId'] = 'family';
  assert.match(p.cards(), /^Standing with them Trusted From 1 admired deed known here Bounties/); assert.match(p.html(), /rp-summary-grid has-2/);
  p.state.values['reputation.activeAudienceId'] = 't1';
  assert.doesNotMatch(p.cards(), /Standing/); assert.match(p.html(), /rp-summary-grid"/);
  // Nothing yet, and as much for as against.
  assert.match(page([family, towns[0]], []).row(), /Costa family Unknown here Nothing between you yet/);
  const even = page([guild], [deed('a', ['guild']), deed('b', ['guild'], { impact: 'negative' })]);
  assert.match(even.cards(), /Standing with them Neither for nor against you From 1 admired deed and 1 condemned deed known here/);
});

test('the cards say how many titles time has cost, and only what it really cost', () => {
  const p = page([guild, towns[0]], [deed('a', ['guild', 't1'], { public: 'bad' })], 'guild', 'Day 40');
  assert.match(p.cards(), /Infamy Title here Questioned From 1 confirmed deed known here Nothing notable for 39 days: one title lower\. Standing with them Useful .*39 days: one title lower\./);
  assert.doesNotMatch(p.cards().split('Infamy Title')[0], /Nothing notable/, 'no Fame to lose');
  assert.doesNotMatch(page([towns[0]], [deed('a', ['t1'])], 't1', 'Day 20').cards(), /Nothing notable/);
  assert.doesNotMatch(page([towns[0]], [deed('a', ['t1'])], 't1').cards(), /Nothing notable/);
  // Appreciated can fall once, however long it has been, and an extraordinary deed holds its title up.
  assert.match(page([towns[0]], [deed('a', ['t1'], { significance: 'notable' })], 't1', 'Day 130').cards(), /Nothing notable for 129 days: one title lower\./);
  assert.match(page([towns[0]], [deed('a', ['t1'], { significance: 'legendary' })], 't1', 'Day 130').cards(), /Respected .*129 days: one title lower\./);
  assert.match(page([guild], [deed('a', ['guild'], { impact: 'negative' })], 'guild', 'Day 40').cards(), /Standing with them Doubted .*39 days: one title milder\./);
  // A small deed in between does not hide what had gone before it, nor does a missing date today.
  const small = [deed('a', ['t1']), deed('b', ['t1'], { significance: 'minor', storyDate: 'Day 35' })];
  assert.match(page([towns[0]], small, 't1', 'Day 65').cards(), /Nothing notable for 64 days: two titles lower\./);
  assert.doesNotMatch(page([towns[0]], small, 't1').cards(), /for 0 days/);
});

test('a nickname is given, changed and removed, and shown in quotes', () => {
  const p = page([...towns, guild], [deed('a', ['t1'], { significance: 'major' })]);
  assert.match(p.header(), /Give a nickname/);
  p.act('nickname-edit', { id: 't1' }); assert.match(p.modal.body, /maxlength="40" required/); assert.doesNotMatch(p.modal.footer, /nickname-remove/);
  p.act('nickname-save', {}, { nickname: '  “the  Hero” ', good: 'good' });
  assert.deepEqual(p.group('t1').nickname, { text: 'the Hero', good: true, weight: 25 });
  assert.match(p.header(), /They call you “the Hero”/); assert.match(p.row(), /Respected “the Hero”/);
  assert.equal(nicknameDue(p.group('t1'), p.state.values['reputation.records'], { fame: 25, infamy: 0 }), null, 'the story leaves it alone');
  p.act('nickname-edit', { id: 't1' }); assert.match(p.modal.footer, /nickname-remove/);
  p.act('nickname-save', {}, { nickname: ' ', good: 'good' }); assert.match(p.toasts.at(-1), /choose Remove/); assert.equal(p.group('t1').nickname.text, 'the Hero');
  p.act('nickname-remove', {}, { nickname: 'the Hero', good: 'good' });
  assert.deepEqual(p.group('t1').nickname, { text: '', good: true, weight: 25 });
  assert.match(p.header(), /Give a nickname/); assert.doesNotMatch(p.row(), /“/);
  assert.equal(nicknameDue(p.group('t1'), p.state.values['reputation.records'], { fame: 25, infamy: 0 }), null, 'not back for the same deed');
  // Markup is text, and an organization gets none.
  p.act('nickname-edit', { id: 't2' }); p.act('nickname-save', {}, { nickname: '<b>Boss</b>', good: 'bad' });
  assert.deepEqual(p.group('t2').nickname, { text: '<b>Boss</b>', good: false, weight: 0 }); assert.doesNotMatch(p.html(), /<b>Boss/);
  p.state.values['reputation.activeAudienceId'] = 'guild'; assert.doesNotMatch(p.header(), /nickname/);
});

test('saving a nickname as it is keeps what it was for', () => {
  const had = { text: 'the Hero', good: true, weight: 12, why: 'the wolves', at: 4 }, p = page([{ ...towns[0], nickname: had }], [deed('a', ['t1'])]);
  p.act('nickname-edit', { id: 't1' }); assert.match(p.modal.body, /for: the wolves/);
  p.act('nickname-save', {}, { nickname: 'the Hero', good: 'good' }); assert.deepEqual(p.group('t1').nickname, had);
});

test('the world gets an entry of its own with its first nickname', () => {
  const p = page([towns[0]], [deed('d', ['t1'], { significance: 'legendary' })]);
  p.act('nickname-edit', { id: '' }); assert.match(p.modal.body, /The whole world/);
  p.act('nickname-save', {}, { nickname: 'Dragonslayer', good: 'good' });
  const made = p.state.values['reputation.audiences'].at(-1);
  assert.deepEqual([made.name, made.kind, made.nickname], ['The public', 'place', { text: 'Dragonslayer', good: true, weight: 40 }]);
  assert.equal(p.state.values['reputation.activeAudienceId'], 't1'); assert.match(p.world(), /People everywhere call you “Dragonslayer”/);
  assert.equal(nicknameDue(made, p.state.values['reputation.records'], {}, { fame: 40, infamy: 0 }), null);
});

test('a nickname dialog of a group that changed meanwhile saves nothing', () => {
  const p = page([towns[0]], [deed('a', ['t1'])]);
  p.act('nickname-edit', { id: 't1' });
  p.state.values['reputation.audiences'] = [{ ...towns[0], nickname: { text: 'the Fox', good: true, weight: 25 } }];
  p.act('nickname-save', {}, { nickname: 'the Hero', good: 'good' });
  assert.equal(p.group('t1').nickname.text, 'the Fox'); assert.match(p.toasts.at(-1), /Open it again/);
});

test('the audience editor sets the side, says what the name tells, and keeps the rest', () => {
  const named = { ...towns[0], nickname: { text: 'the Hero', good: true, weight: 25 }, also: ['Arlam Village'] }, told = { ...guild, side: 'lawful' };
  const p = page([named, told, { id: 'gang', name: 'Red Dock Gang', kind: 'faction', description: '' }, everyone], []), form = (id, extra) => ({ name: p.group(id).name, kind: p.group(id).kind, description: '', ...extra });
  p.act('audience-edit', { id: 'gang' }); assert.match(p.modal.body, /Which side are they on\?[^]*The name alone says criminal/);
  p.act('audience-edit', { id: 'all' }); assert.doesNotMatch(p.modal.body, /Which side are they on/);
  p.act('audience-edit', { id: 't1' }); p.act('audience-save', {}, form('t1', { description: 'By the woods', side: '' }));
  assert.deepEqual(p.group('t1'), { ...named, description: 'By the woods' });
  // What the story said stays the story's until you choose something else.
  p.act('audience-edit', { id: 'guild' }); p.act('audience-save', {}, form('guild', { description: 'x', side: 'lawful' })); assert.deepEqual([p.group('guild').side, p.group('guild').sideBy], ['lawful', undefined]);
  p.act('audience-edit', { id: 'guild' }); p.act('audience-save', {}, form('guild', { side: 'criminal' })); assert.deepEqual([p.group('guild').side, p.group('guild').sideBy], ['criminal', 'you']);
  p.act('audience-edit', { id: 'guild' }); p.act('audience-save', {}, form('guild', { description: 'y', side: 'criminal' })); assert.equal(p.group('guild').sideBy, 'you');
  p.act('audience-edit', { id: 'guild' }); p.act('audience-save', {}, form('guild', { side: '' })); assert.deepEqual(['side' in p.group('guild'), 'sideBy' in p.group('guild')], [false, false]);
  // The guess follows the name in the field.
  const hint = {}, side = { closest: () => ({ querySelector: () => hint }) };
  assert.equal(handleReputationChange({ target: { value: 'City Watch', matches: selector => selector.includes('audience'), closest: () => ({ querySelector: () => side }) } }), true);
  assert.match(hint.textContent, /says lawful/);
});

test('the record editor keeps and sets what the public makes of it, and the side of a tie', () => {
  const tie = { ...deed('tie', ['t1']), kind: 'profile', impact: 'neutral', profile: { type: 'occupation', name: 'Runner', relation: 'Runs errands', organization: 'Costa', side: 'criminal' } };
  const p = page([towns[0], guild], [deed('a', ['t1', 'guild'], { public: 'bad' }), { ...deed('r', ['t1']), kind: 'rumor', certainty: 'unverified' }, tie]);
  const form = (record, extra = {}) => ({ title: record.title, summary: '', storyDate: '', attribution: 'identified', certainty: record.certainty, impact: record.impact, significance: record.significance, sourceKind: 'witness', sourceName: 'Iris', sourceDetail: 'Saw it.', channel: 'word_of_mouth', eventId: '', ...extra });
  p.act('record-edit', { id: 'a' }); assert.match(p.modal.body, /value="legendary"[^>]*>Extraordinary/); assert.match(p.modal.body, /What the public makes of it[^]*value="bad" selected/);
  p.act('record-save', {}, form(p.record('a'), { public: 'bad', significance: 'legendary' }), ['t1', 'guild']);
  assert.deepEqual([p.record('a').public, p.record('a').significance], ['bad', 'legendary']);
  p.act('record-edit', { id: 'a' }); p.act('record-save', {}, form(p.record('a'), { public: '' }), ['t1']); assert.equal('public' in p.record('a'), false);
  p.act('record-edit', { id: 'r' }); p.act('record-save', {}, form(p.record('r'), { public: 'good' }), ['t1']); assert.equal(p.record('r').public, 'good');
  const tieForm = organization => ({ ...form(tie), profileType: 'occupation', profileName: 'Runner', relation: 'Runs errands', organization });
  p.act('record-edit', { id: 'tie' }); assert.doesNotMatch(p.modal.body, /What the public makes of it/);
  p.act('record-save', {}, tieForm('Costa'), ['t1']); assert.equal(p.record('tie').profile.side, 'criminal');
  p.act('record-edit', { id: 'tie' }); p.act('record-save', {}, tieForm('City Watch'), ['t1']); assert.equal(p.record('tie').profile.side, undefined);
});

test('a deed says what the public makes of it, on its card and in its details', () => {
  const p = page([guild], [deed('a', ['guild'], { public: 'bad' }), deed('b', ['guild'], { impact: 'negative', public: 'good' }), deed('c', ['guild'])]);
  assert.match(flat(p.html()), /Admired · Major Bad deed/); assert.match(flat(p.html()), /Condemned · Major Good deed/);
  p.act('record-detail', { id: 'a' }); assert.match(flat(p.modal.body), /Admired Bad deed/);
  p.act('record-detail', { id: 'c' }); assert.doesNotMatch(flat(p.modal.body), /(?:Good|Bad) deed/);
});

test('the join confirmation tells the standing of an organization, and no Fame of criminals', () => {
  const p = page([family, { ...family, id: 'two', name: 'Costa' }, guild, { ...guild, id: 'three', name: 'Guild of Silver' }], [deed('a', ['family', 'guild'])]);
  p.act('audience-join-with', { id: 'family', other: 'two' }); assert.match(flat(p.modal.body), /Standing with them Trusted/); assert.doesNotMatch(p.modal.body, /Fame|Infamy/);
  p.act('audience-join-with', { id: 'guild', other: 'three' }); assert.match(flat(p.modal.body), /Fame Respected Infamy No notoriety recorded Standing with them Trusted/);
});

test('the help tells the rules as they are', () => {
  const p = page([guild], []); p.act('knowledge'); const text = flat(p.modal.body);
  for (const said of [/4, 12, 25 or 40 points/, /takes 5 settlements/, /each 30 story days/, /nickname/, /Criminals have only this standing/]) assert.match(text, said);
  for (const score of [1, 15, 40, 70]) for (const sign of [1, -1]) assert.match(text, new RegExp(`${standingLabel(score * sign)}[^)]*\\(${score}\\+\\)`));
});

test('the page counts the same as the model, and fast with everything full', () => {
  const audiences = Array.from({ length: 24 }, (_, index) => ({ id: `g${index}`, name: index % 4 ? `Town${index} residents` : `Order ${index}`, kind: index % 4 ? 'place' : 'faction', description: '' }));
  const records = Array.from({ length: 240 }, (_, index) => deed(`r${index}`, audiences.filter((_, at) => (index + at) % 3 === 0).map(item => item.id), { impact: index % 5 ? 'positive' : 'negative', significance: ['minor', 'notable', 'major'][index % 3], storyDate: `Day ${index * 2 + 1}` }));
  const p = page(audiences, records, 'g1', 'Day 540'), row = p.row();
  for (const item of audiences) { const view = reputationView(p.state, item.id); if (view.fameScore) assert.ok(row.includes(`${item.name} ${view.recognitionLabel} ${view.fameLabel}`), item.name); }
  p.html(); const start = performance.now(); for (let n = 0; n < 5; n++) p.html();
  const each = (performance.now() - start) / 5; assert.ok(each < 400, `${each} ms`); if (process.env.SHOW) console.log(`render ${each.toFixed(1)} ms`);
});

test('what makes the world know you is said beside its name, also where no report names the world itself', () => {
  const recognition = p => part(p.html(), '<div class="rp-recognition', '</div>');
  assert.match(recognition(page([...towns, everyone], [deed('a', TOWNS.map((_, index) => `t${index + 1}`))], 'all')), /Known everywhere From 5 settlements/);
  assert.match(recognition(page([towns[0], everyone], [deed('d', ['t1'], { significance: 'legendary' })], 'all')), /Known everywhere From an extraordinary deed/);
  assert.match(recognition(page([towns[0], everyone], [], 'all')), /Unknown here No confirmed public events/);
});

test('the row of groups stays where you moved it to when you choose one of them', () => {
  const h = harness(), row = h.node('DIV');
  h.selectorNodes.set('.rp-across-list', row);
  h.test.state.activeTab = 'reputation'; h.test.render();
  row.scrollLeft = 900;
  // The drawing leaves every element at its start.
  const app = h.elements.get('app'), own = Object.getOwnPropertyDescriptor(app, 'innerHTML'); let kept = '';
  Object.defineProperty(app, 'innerHTML', { configurable: true, get: () => own?.get ? own.get.call(app) : kept, set(html) { row.scrollLeft = 0; if (own?.set) own.set.call(app, html); else kept = html; } });
  h.test.render();
  assert.equal(row.scrollLeft, 900);
});
