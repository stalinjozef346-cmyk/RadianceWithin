// Fame & Infamy titles, same-event links, per-audience copies, corrections,
// labelled import errors, and the shared story currency setting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleReputationAction, renderReputation, invalidateReputationTransientState } from '../extension/ui/reputation.js';
import { normalizeReputationRecords, reputationView } from '../extension/ui/reputation-model.js';
import { normalizeState as normalizeWorkspaceState } from '../extension/ui/workspace-state.js';
import { normalizeCurrencies, suggestCurrencies, handleCurrencyAction, renderCurrencyCard, invalidateCurrencySuggestions, currencyHint, getCurrencies } from '../extension/ui/world-currency.js';

const audiences = [{ id: 'watch', name: 'Town Watch', kind: 'faction', description: '' }, { id: 'guild', name: 'Guild', kind: 'faction', description: '' }];
const source = { kind: 'witness', name: 'Iris', detail: 'Saw it happen at the bridge.', channel: 'word_of_mouth' };
const deed = (id, extra = {}) => ({ id, eventId: id, kind: 'deed', title: `Deed ${id}`, summary: '', storyDate: '', audienceIds: ['watch'], reported: true, attribution: 'identified', certainty: 'confirmed', impact: 'positive', significance: 'major', source, ...extra });
const news = (id, extra = {}) => ({ ...deed(id), kind: 'news', impact: 'neutral', significance: 'notable', ...extra });
const bounty = (id, currency, amount, extra = {}) => ({ ...deed(id), kind: 'bounty', impact: 'neutral', significance: 'notable', source: { ...source, kind: 'official', name: 'Magistrate' }, bounty: { amount, currency, issuer: 'Magistrate', jurisdiction: 'Harbor', terms: 'Alive, delivered to the harbor gaol.', status: 'active' }, ...extra });
const stateWith = (records, extra = {}) => ({ nativeMode: false, values: { 'reputation.audiences': structuredClone(audiences), 'reputation.records': normalizeReputationRecords(records, audiences, { strict: true }), 'reputation.activeAudienceId': 'watch', 'reputation.subjectName': '{user}', 'world.currencies': ['gold crowns', 'silver'], ...extra } });

// A small stand-in for the modal: it captures the body and answers form queries.
function harness(state) {
  let body = '', toasts = [], writes = 0;
  const api = { state, modal(args) { body = `${args.body}${args.footer || ''}`; }, closeModal() {}, toast(text) { toasts.push(text); }, changed() { writes++; }, render() {} };
  const formFrom = (values, checked = []) => {
    const draft = body.match(/data-draft="([^"]+)"/)?.[1], kind = body.match(/data-reputation-form="([^"]+)"/)?.[1];
    const form = { dataset: { draft, reputationForm: kind }, querySelector(selector) { const name = selector.match(/name="([^"]+)"/)?.[1]; return name in values ? { value: values[name] } : null; }, querySelectorAll() { return checked.map(value => ({ value })); } };
    return { dataset: {}, closest: selector => selector === 'dialog' ? { querySelector: () => form } : null };
  };
  const act = (name, dataset = {}, el = null) => handleReputationAction(`reputation:${name}`, el || { dataset, closest: () => null }, api);
  return { api, act, formFrom, get body() { return body; }, toasts, get writes() { return writes; } };
}
const editorValues = record => ({ title: record.title, summary: record.summary, storyDate: '', certainty: record.certainty, impact: record.impact, significance: record.significance, sourceKind: record.source.kind, sourceName: record.source.name, sourceDetail: record.source.detail, channel: record.source.channel, attribution: record.attribution, eventId: '' });

test('Fame, Infamy and Recognition render as titles with no /100 meters', async () => {
  invalidateReputationTransientState();
  const state = stateWith([deed('rescue'), deed('fight', { impact: 'mixed', significance: 'notable' })]);
  const view = reputationView(state, 'watch');
  assert.equal(view.fameLabel, 'Respected'); // 25 + half of 12
  assert.equal(view.infamyLabel, 'Questioned'); // 6
  assert.equal(view.fameDeeds, 2); assert.equal(view.infamyDeeds, 1);
  const html = renderReputation(state);
  assert.match(html, /rp-title-card/); assert.match(html, /Respected/); assert.match(html, /Questioned/);
  assert.doesNotMatch(html, /\/\s*100|rp-meter|role="meter"|progressbar/);
  assert.match(html, />You</); // '{user}' reads as "You"
  const h = harness(state);
  await h.act('knowledge');
  assert.match(h.body, /How titles are earned/); assert.match(h.body, /rp-title-ladder/); assert.match(h.body, /Renowned/);
});

test('Linked records count one event for Recognition and are marked as the same event', () => {
  const linked = stateWith([deed('rescue'), news('story', { eventId: 'rescue' })]);
  const unlinked = stateWith([deed('rescue'), news('story')]);
  assert.equal(reputationView(linked, 'watch').recognitionEvents, 1);
  assert.equal(reputationView(unlinked, 'watch').recognitionEvents, 2);
  assert.ok(reputationView(linked, 'watch').recognitionScore < reputationView(unlinked, 'watch').recognitionScore);
  invalidateReputationTransientState();
  assert.match(renderReputation(linked), /Same event as another record/);
  assert.doesNotMatch(renderReputation(unlinked), /Same event as another record/);
});

test('Bounty totals group currencies by name regardless of case or spacing', () => {
  const state = stateWith([bounty('b1', 'Gold  Crowns', 50), bounty('b2', 'gold crowns', 25, { bounty: { amount: 25, currency: 'gold crowns', issuer: 'Duke', jurisdiction: 'Hills', terms: 'Alive.', status: 'active' } })]);
  const view = reputationView(state, 'watch');
  const totals = JSON.stringify(view);
  assert.match(totals, /75/);
});

test('The record editor links a news story to an existing event and can unlink it again', async () => {
  invalidateReputationTransientState();
  const state = stateWith([deed('rescue'), news('story')]);
  const h = harness(state);
  await h.act('record-edit', { id: 'story', audienceId: 'watch' });
  assert.match(h.body, /name="eventId"/); assert.match(h.body, /Deed rescue/);
  const record = state.values['reputation.records'].find(item => item.id === 'story');
  await h.act('record-save', {}, h.formFrom({ ...editorValues(record), eventId: 'rescue' }, ['watch']));
  assert.equal(state.values['reputation.records'].find(item => item.id === 'story').eventId, 'rescue', h.toasts.at(-1));
  await h.act('record-edit', { id: 'story', audienceId: 'watch' });
  await h.act('record-save', {}, h.formFrom({ ...editorValues(record), eventId: '' }, ['watch']));
  assert.equal(state.values['reputation.records'].find(item => item.id === 'story').eventId, 'story');
  // A deed that other records point at keeps them linked when it is unlinked from nothing.
  await h.act('record-edit', { id: 'rescue', audienceId: 'watch' });
  const before = state.values['reputation.records'].length;
  await h.act('record-save', {}, h.formFrom({ ...editorValues(deed('rescue')), eventId: 'missing' }, ['watch']));
  assert.match(h.toasts.at(-1), /^Nothing was changed\. That linked event no longer exists/);
  assert.equal(state.values['reputation.records'].length, before);
});

test('Saving only for this audience makes a separate copy on the same event', async () => {
  invalidateReputationTransientState();
  const shared = deed('rescue', { audienceIds: ['watch', 'guild'] });
  const state = stateWith([shared]);
  const h = harness(state);
  await h.act('record-edit', { id: 'rescue', audienceId: 'watch' });
  assert.match(h.body, /rp-shared-note/); assert.match(h.body, /name="scope"/);
  await h.act('record-save', {}, h.formFrom({ ...editorValues(shared), impact: 'negative', scope: 'only' }, ['watch', 'guild']));
  const records = state.values['reputation.records'];
  assert.equal(records.length, 2, h.toasts.at(-1));
  const original = records.find(item => item.id === 'rescue'), copy = records.find(item => item.id !== 'rescue');
  assert.deepEqual(original.audienceIds, ['guild']); assert.equal(original.impact, 'positive');
  assert.deepEqual(copy.audienceIds, ['watch']); assert.equal(copy.impact, 'negative'); assert.equal(copy.eventId, 'rescue');
  assert.match(h.toasts.at(-1), /separate copy for Town Watch/);
  assert.equal(reputationView(state, 'watch').infamyLabel, 'Distrusted');
  assert.equal(reputationView(state, 'guild').fameLabel, 'Respected');
});

test('A record must name a source type and a channel before it saves', async () => {
  invalidateReputationTransientState();
  const state = stateWith([]);
  const h = harness(state);
  await h.act('record-new', { kind: 'deed', audienceId: 'watch' });
  assert.match(h.body, /<option value="" selected>Choose a source type/);
  assert.doesNotMatch(h.body, /name="reported"/);
  for (const group of ['What happened', 'Who says so', 'Who heard it']) assert.match(h.body, new RegExp(`rp-editor-group"><h3>.*?${group}`));
  await h.act('record-save', {}, h.formFrom({ ...editorValues(deed('x')), sourceKind: '' }, ['watch']));
  assert.match(h.toasts.at(-1), /^Nothing was added\./);
  assert.equal(state.values['reputation.records'].length, 0);
});

test('Disputing a deed moves it to news, keeps its sources and stops adding Fame', async () => {
  invalidateReputationTransientState();
  const state = stateWith([deed('rescue', { summary: 'Pulled a child from the river.' })]);
  const h = harness(state);
  assert.equal(reputationView(state, 'watch').fameLabel, 'Respected');
  await h.act('record-detail', { id: 'rescue', audienceId: 'watch' });
  assert.match(h.body, /Dispute or debunk/);
  await h.act('record-correct', { id: 'rescue', audienceId: 'watch' });
  await h.act('record-correct-confirm', {}, h.formFrom({ certainty: 'debunked', note: 'The rescuer was someone else.' }));
  const record = state.values['reputation.records'][0];
  assert.equal(record.kind, 'news'); assert.equal(record.certainty, 'debunked');
  assert.equal(record.source.name, 'Iris');
  assert.match(record.summary, /Pulled a child from the river\.\n\nDebunked: The rescuer was someone else\./);
  assert.equal(reputationView(state, 'watch').fameLabel, 'No acclaim recorded');
});

test('Imported reputation errors name the record that failed', () => {
  const values = { 'reputation.audiences': audiences, 'reputation.records': [deed('ok'), { ...deed('bad'), title: 'Bridge rescue', source: { ...source, name: '' } }] };
  assert.throws(() => normalizeWorkspaceState({ values }, { strict: true }), /Fame & Infamy update 2 \(Bridge rescue\):/);
});

test('Story currencies are normalized, deduplicated by singular/plural and limited', () => {
  assert.deepEqual(normalizeCurrencies(['  Gold  Crowns ', 'gold crown', 'Pennies', 'penny', 'gas']), ['Gold Crowns', 'Pennies', 'gas']);
  assert.throws(() => normalizeCurrencies(['x'.repeat(41)], { strict: true }), /1 to 40/);
  assert.throws(() => normalizeCurrencies('silver', { strict: true }), /must be a list/);
  assert.equal(normalizeCurrencies(Array.from({ length: 20 }, (_, i) => `coin${i}x`)).length, 12);
  const fresh = normalizeWorkspaceState({ values: {} });
  assert.deepEqual(fresh.values['world.currencies'], ['silver', 'gold']);
  assert.throws(() => normalizeWorkspaceState({ values: { 'world.currencies': [42] } }, { strict: true }), /must be text/);
  assert.equal(currencyHint({ values: { 'world.currencies': [] } }), 'Set this story’s currencies on the Inventory page to see them here.');
});

test('Lorebook suggestions find currency names, skip known ones and never save by themselves', () => {
  const lore = { books: [{ id: 'b', name: 'World', entries: [
    { title: 'Economy', content: 'The currency of the realm is the crown, with pennies for small trade. A meal costs 3 copper pennies.' },
    { title: 'Bounties', content: 'The Watch pays 200 gold crowns for the thief, and 12 credits buy a ticket.' },
    { title: 'Dragons', content: 'Twelve dragons fly over the hills.' },
  ] }] };
  const names = suggestCurrencies(lore, ['silver']).map(item => item.name);
  assert.ok(names.includes('gold crowns'), names.join());
  assert.ok(names.includes('copper pennies'), names.join());
  assert.ok(names.includes('credits'), names.join());
  assert.ok(names.includes('crown'), names.join());
  assert.ok(!names.some(name => /dragon/.test(name)), names.join());
  assert.ok(!suggestCurrencies(lore, ['Gold Crown']).some(item => item.name === 'gold crowns'));
  const evidence = suggestCurrencies(lore, []).find(item => item.name === 'gold crowns');
  assert.deepEqual(evidence.sources, ['Bounties']);
});

test('Settings actions add, accept and remove currencies and reject duplicates', () => {
  invalidateCurrencySuggestions();
  const state = { values: { 'world.currencies': ['silver'] } };
  const toasts = []; let writes = 0;
  const api = { state, changed() { writes++; }, render() {}, toast(text) { toasts.push(text); } };
  const field = { value: 'Gold Crowns' }, wrap = { querySelector: () => field };
  const button = dataset => ({ dataset, closest: () => wrap });
  handleCurrencyAction('currency:add', button({}), api);
  assert.deepEqual(getCurrencies(state), ['silver', 'Gold Crowns']);
  field.value = 'gold crown'; handleCurrencyAction('currency:add', button({}), api);
  assert.match(toasts.at(-1), /already in the list/); assert.equal(writes, 1);
  handleCurrencyAction('currency:accept', button({ name: 'marks' }), api);
  handleCurrencyAction('currency:remove', button({ name: 'silver' }), api);
  assert.deepEqual(getCurrencies(state), ['Gold Crowns', 'marks']);
  handleCurrencyAction('currency:suggest', button({}), api);
  assert.match(renderCurrencyCard(state), /No lorebook entries apply to this chat yet/);
  invalidateCurrencySuggestions();
  assert.doesNotMatch(renderCurrencyCard(state), /No lorebook entries apply to this chat yet/);
});

test('Bounty notices offer the story currencies and default to the first one', async () => {
  invalidateReputationTransientState();
  const state = stateWith([]);
  const h = harness(state);
  await h.act('record-new', { kind: 'bounty', audienceId: 'watch' });
  assert.match(h.body, /list="rp-currency-options"/);
  assert.match(h.body, /<datalist id="rp-currency-options"><option value="gold crowns"><\/option><option value="silver">/);
  assert.match(h.body, /name="currency" value="gold crowns"/);
});

test('Editing a record on its own keeps its event, so a reviewed report cannot be recorded twice', async () => {
  invalidateReputationTransientState();
  const reported = news('report_x', { eventId: 'reported_abc123', kind: 'rumor', certainty: 'unverified', source: { ...source, kind: 'hearsay' } });
  const state = stateWith([reported]);
  const h = harness(state);
  await h.act('record-edit', { id: 'report_x', audienceId: 'watch' });
  await h.act('record-save', {}, h.formFrom({ ...editorValues(reported), title: 'Fixed typo', eventId: '' }, ['watch']));
  const saved = state.values['reputation.records'][0];
  assert.equal(saved.title, 'Fixed typo', h.toasts.at(-1)); assert.equal(saved.eventId, 'reported_abc123');
});

test('A disputed note always fits, even after a full-length summary', async () => {
  invalidateReputationTransientState();
  const state = stateWith([deed('rescue', { summary: 'x'.repeat(1600) })]);
  const h = harness(state);
  await h.act('record-correct', { id: 'rescue', audienceId: 'watch' });
  await h.act('record-correct-confirm', {}, h.formFrom({ certainty: 'disputed', note: 'Second witness disagrees.' }));
  const { summary } = state.values['reputation.records'][0];
  assert.ok(summary.length <= 1600); assert.match(summary, /…\n\nDisputed: Second witness disagrees\.$/);
});

test('Choosing a separate copy locks the recipients and the event link', async () => {
  const { handleReputationChange } = await import('../extension/ui/reputation.js');
  const controls = [{ disabled: false }, { disabled: false }], hint = { hidden: true };
  const form = { querySelectorAll: () => controls, querySelector: () => hint };
  const select = value => ({ value, matches: s => s === 'select[name="scope"]', closest: () => form });
  assert.equal(handleReputationChange({ target: select('only') }), true);
  assert.ok(controls.every(c => c.disabled)); assert.equal(hint.hidden, false);
  handleReputationChange({ target: select('all') });
  assert.ok(controls.every(c => !c.disabled)); assert.equal(hint.hidden, true);
  assert.equal(handleReputationChange({ target: { matches: () => false } }), false);
});

test('Declared currency names read past "is called", "known as" and a colon', () => {
  const book = text => ({ books: [{ id: 'b', name: 'B', mode: 'included', entries: [{ id: '0', title: 'Money', content: text, enabled: true }] }], excluded: [] });
  const names = text => suggestCurrencies(book(text), []).map(item => item.name);
  assert.deepEqual(names('The currency is called the Mark.'), ['mark']);
  assert.deepEqual(names('Their currency is known as the Thaler.'), ['thaler']);
  assert.deepEqual(names('The local currency is named the Oren.'), ['oren']);
  assert.deepEqual(names('Currency: the Florin.'), ['florin']);
});

test('Suggestions skip paused books, disabled and excluded entries, and clear when lorebooks change', () => {
  const lore = { books: [
    { id: 'a', name: 'A', mode: 'paused', entries: [{ id: '0', title: 'Paused', content: '10 gold dragons', enabled: true }] },
    { id: 'b', name: 'B', mode: 'included', entries: [{ id: '0', title: 'Off', content: '5 iron pennies', enabled: false }, { id: '1', title: 'Hidden', content: '7 credits', enabled: true }, { id: '2', title: 'Shown', content: '3 copper bits', enabled: true }] },
  ], excluded: [{ bookId: 'b', entryId: '1' }] };
  assert.deepEqual(suggestCurrencies(lore, []).map(item => item.name), ['copper bits']);
  invalidateCurrencySuggestions();
  const active = { books: [{ id: 'world', name: 'World', mode: 'included', entries: [{ id: '0', title: 'Shown', content: '3 copper bits', enabled: true }, { id: '1', title: 'Also', content: '9 silver stags', enabled: true }] }] };
  const state = { host: { activeLore: active }, values: { 'world.currencies': [] } };
  const api = { state, changed() {}, render() {}, toast() {} };
  handleCurrencyAction('currency:suggest', { dataset: {}, closest: () => null }, api);
  assert.match(renderCurrencyCard(state), /copper bits/);
  assert.match(renderCurrencyCard(state), /silver stags/);
  const next = structuredClone(active); next.books[0].entries.pop(); state.host.activeLore = next;
  assert.doesNotMatch(renderCurrencyCard(state), /copper bits|No lorebooks|No new currency/);
});
