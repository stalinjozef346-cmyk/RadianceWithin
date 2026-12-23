// Quests & Tasks review fixes: reply progress is saved into the quest (no lock),
// Withdraw/Undo put the old count back, repeated bounties, limits, hidden
// characters, block order, reserved tags, ordering, tracking and the page markup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { questDefaults, normalizeQuests, questView, getQuests } from '../extension/ui/quest-model.js';
import {
  approveReport, foldQuestApprovals, normalizeStoryApprovals, parseApplied, questReplyMarks, reportCandidate,
  withApprovedReports, withdrawReport, withdrawTrackerReports,
} from '../extension/story-runtime-approvals.js';
import { renderQuests, renderQuestHUD, handleQuestAction, invalidateQuestTransientState } from '../extension/ui/quest-state.js';
import { validateValues, freshState } from '../extension/ui/workspace-state.js';
import { buildStoryRequest } from '../extension/story-runtime.js';

const goblins = () => structuredClone(questDefaults['questState.records'][0]);
const source = n => n.toString(16).padStart(32, '0');
const rev = n => n.toString(16).padStart(64, '0');
const row = (count, n = 1, field = 'Goblins defeated in Blue Forest') => ({
  kind: 'quest', trackerWitness: true, sourceId: source(n), revision: rev(n), field, value: `${count}/5`,
  quote: `${field} is ${count}/5.`, index: n + 3, swipe: 0,
});
function chat(records = [goblins()], reports = []) {
  return { nativeMode: true, host: { storyUpdates: { reports } }, values: { 'questState.records': records, 'storyReports.approvals': [], 'questState.tracked': '' } };
}
function fakeApi(state) {
  const toasts = [];
  return { state, toasts, changed() {}, render() {}, closeModal() {}, modal() {}, navigate() {}, toast(message, options = {}) { toasts.push({ message, error: !!options.error }); } };
}
const attr = (html, name) => [...html.matchAll(new RegExp(`${name}="([^"]*)"`, 'g'))].map(match => match[1]);

test('an older approval is folded into the quest, so the displayed buttons work instead of failing as changed', () => {
  invalidateQuestTransientState();
  const reply = row(3);
  const state = chat([goblins()], [reply]);
  // An approval saved before progress was stored in the quest (no `applied`).
  state.values['storyReports.approvals'] = [{ sourceId: reply.sourceId, revision: reply.revision, kind: 'quest', field: reply.field, value: reply.value, baseline: reportCandidate(state, reply).baseline }];
  const shown = withApprovedReports(state);
  assert.equal(getQuests(shown)[0].objectives[0].current, 3);
  assert.equal(getQuests(state)[0].objectives[0].current, 2);
  // The page draws its buttons from the displayed record.
  const html = renderQuests(shown);
  const plus = html.match(/<button[^>]*data-focus-key="page:blue_forest_goblins:goblins:plus"[^>]*>/)[0];
  const el = { dataset: { id: 'blue_forest_goblins', stamp: attr(plus, 'data-stamp')[0], view: 'page', objectiveId: 'goblins', value: attr(plus, 'data-value')[0] } };
  const api = fakeApi(state);
  assert.equal(handleQuestAction('quest:progress', el, api), true);
  assert.deepEqual(api.toasts, [{ message: 'Progress updated.', error: false }]);
  assert.equal(getQuests(state)[0].objectives[0].current, 4);
  const applied = parseApplied(state.values['storyReports.approvals'][0].applied);
  assert.deepEqual([applied.from, applied.to, applied.index, applied.swipe], [2, 3, 4, 0]);
  // Folding twice changes nothing.
  assert.equal(foldQuestApprovals(state), false);
});

test('filtering and Details only read: an older approval is not saved until a quest action that changes data', () => {
  invalidateQuestTransientState();
  const reply = row(3);
  const state = chat([goblins()], [reply]);
  state.values['storyReports.approvals'] = [{ sourceId: reply.sourceId, revision: reply.revision, kind: 'quest', field: reply.field, value: reply.value, baseline: reportCandidate(state, reply).baseline }];
  const api = fakeApi(state);
  const html = renderQuests(withApprovedReports(state));
  const details = html.match(/<button[^>]*data-focus-key="page:blue_forest_goblins:details"[^>]*>/)[0];
  handleQuestAction('quest:filter', { dataset: { view: 'page', filter: 'offered' } }, api);
  handleQuestAction('quest:details', { dataset: { id: 'blue_forest_goblins', stamp: attr(details, 'data-stamp')[0], view: 'page' } }, api);
  assert.deepEqual(api.toasts, []);
  assert.equal(getQuests(state)[0].objectives[0].current, 2);
  assert.equal(state.values['storyReports.approvals'][0].applied, undefined);
});

test('approving saves progress into the quest; Withdraw and Undo put it back only while nothing else changed', () => {
  const state = chat([goblins()], [row(3, 1), row(4, 2)]);
  assert.equal(approveReport(state, row(3, 1)), true);
  assert.equal(getQuests(state)[0].objectives[0].current, 3);
  assert.equal(approveReport(state, row(4, 2)), true);
  assert.equal(getQuests(state)[0].objectives[0].current, 4);
  const marks = questReplyMarks(state);
  assert.equal(marks.get('blue_forest_goblins/goblins').to, 4);
  assert.equal(marks.get('blue_forest_goblins/goblins').undo, true);
  // The first approval is no longer the latest change, so withdrawing it keeps 4.
  assert.equal(withdrawReport(state, row(3, 1)), 'kept');
  assert.equal(getQuests(state)[0].objectives[0].current, 4);
  assert.equal(withdrawReport(state, row(4, 2)), 'reverted');
  assert.equal(getQuests(state)[0].objectives[0].current, 3);

  // Withdraw all steps a chain back newest first.
  const chain = chat([goblins()], [row(3, 1), row(4, 2)]);
  approveReport(chain, row(3, 1)); approveReport(chain, row(4, 2));
  // Two approvals on one objective: one objective was put back.
  assert.deepEqual(withdrawTrackerReports(chain, 'quest'), { reverted: 1, kept: 0 });
  assert.equal(getQuests(chain)[0].objectives[0].current, 2);
  assert.deepEqual(chain.values['storyReports.approvals'], []);

  // A hand-in after approval keeps the progress.
  const done = chat([goblins()], [row(5, 1)]);
  approveReport(done, row(5, 1));
  assert.equal(getQuests(done)[0].status, 'ready');
  done.values['questState.records'] = getQuests(done).map(quest => ({ ...quest, status: 'completed' }));
  assert.equal(questReplyMarks(done).get('blue_forest_goblins/goblins').undo, false);
  assert.equal(withdrawReport(done, row(5, 1)), 'kept');
  assert.equal(getQuests(done)[0].objectives[0].current, 5);
});

test('a completed bounty with the same objective no longer blocks reply progress for a repeated one', () => {
  const old = { ...goblins(), id: 'old_bounty', status: 'completed', objectives: [{ id: 'goblins', text: 'Goblins defeated in Blue Forest', current: 5, target: 5 }] };
  const state = chat([old, goblins()], [row(3)]);
  const candidate = reportCandidate(state, row(3));
  assert.equal(candidate.quest, 'blue_forest_goblins');
  // Two quests in progress with the same objective are still ambiguous.
  state.values['questState.records'].push({ ...goblins(), id: 'twin' });
  assert.equal(reportCandidate(state, row(3)), null);
});

test('approvals stop piling up: at the limit the oldest saved approval makes room', () => {
  const state = chat([goblins()], []);
  state.values['storyReports.approvals'] = Array.from({ length: 128 }, (_, i) => ({
    sourceId: source(1000 + i), revision: rev(1000 + i), kind: 'body', field: `part ${i}`, value: 'bruised', baseline: '[]',
  }));
  assert.equal(approveReport(state, row(3, 1)), false);
  state.values['storyReports.approvals'][5] = { ...state.values['storyReports.approvals'][5], kind: 'quest', applied: JSON.stringify(['x', 'y', 0, 1, null, null]) };
  assert.equal(approveReport(state, row(3, 1)), true);
  assert.equal(state.values['storyReports.approvals'].length, 128);
  assert.equal(state.values['storyReports.approvals'].some(item => item.sourceId === source(1005)), false);
});

test('saved approvals keep a valid link and refuse a broken one', () => {
  const base = { sourceId: source(1), revision: rev(1), kind: 'quest', field: 'Goblins', value: '3/5', baseline: '[]' };
  const good = { ...base, applied: JSON.stringify(['q', 'o', 2, 3, 4, 0]) };
  assert.deepEqual(normalizeStoryApprovals([good], { strict: true }), [good]);
  for (const applied of [JSON.stringify(['q', 'o', 3, 2, 4, 0]), JSON.stringify(['__proto__', 'o', 1, 2, null, null]), 'nope']) {
    assert.throws(() => normalizeStoryApprovals([{ ...base, applied }], { strict: true }), /saved reply progress/);
    assert.deepEqual(normalizeStoryApprovals([{ ...base, applied }]), [base]);
  }
  assert.throws(() => normalizeStoryApprovals([{ ...base, kind: 'body', applied: good.applied }], { strict: true }));
});

test('limits count good records only, hidden characters are refused, and numbers read with separators', () => {
  const many = [{ broken: true }, ...Array.from({ length: 81 }, (_, i) => ({ ...goblins(), id: `q${i}` }))];
  assert.equal(normalizeQuests(many).length, 80);
  assert.throws(() => normalizeQuests([{ ...goblins(), title: 'Kill‮ 5' }], { strict: true }), /hidden control or text-direction/);
  assert.throws(() => normalizeQuests([{ ...goblins(), description: 'a\u0007b' }], { strict: true }), /hidden control/);
  assert.equal(normalizeQuests([{ ...goblins(), title: 'Kill‮ 5' }])[0].title, 'Kill 5');
  assert.equal(normalizeQuests([{ ...goblins(), description: 'line one\nline two\tend' }], { strict: true })[0].description, 'line one\nline two\tend');
  const big = goblins(); big.objectives[0].target = 1000001;
  assert.throws(() => normalizeQuests([big], { strict: true }), /from 1 to 1,000,000\./);
});

test('older saves place Body State after Quests, and a custom block with a built-in tag opens under its own', () => {
  const base = freshState().values;
  const older = { ...base, 'blockStack.order': ['cyoa', 'world', 'quests', 'bonds'] };
  delete older['bodyState.enabled'];
  assert.deepEqual(validateValues(older, { strict: false })['blockStack.order'], ['world', 'quests', 'body', 'bonds'], 'Choices was removed, so a saved stack drops it');
  const oldest = { ...base, 'blockStack.order': ['cyoa', 'world', 'bonds'] };
  delete oldest['bodyState.enabled']; delete oldest['questState.records'];
  assert.deepEqual(validateValues(oldest, { strict: false })['blockStack.order'], ['world', 'quests', 'body', 'bonds']);
  const custom = { ...base, 'blockStack.custom': [{ id: 'log', label: 'Log', tag: 'quest_log', kind: 'text', desc: '', content: '', visibility: 'open' }] };
  // Repaired, not refused, so a save made before a tracker took the tag still opens (the editor refuses it).
  assert.equal(validateValues(custom, { strict: true })['blockStack.custom'][0].tag, 'quest_log_Custom');
  assert.equal(validateValues(custom, { strict: false })['blockStack.custom'][0].tag, 'quest_log_Custom');
  const pair = { ...base, 'blockStack.custom': [{ id: 'a', label: 'A', tag: 'Quest_Log', kind: 'text', desc: '', content: '', visibility: 'open' }, { id: 'b', label: 'B', tag: 'Quest_Log_Custom', kind: 'text', desc: '', content: '', visibility: 'open' }] };
  assert.deepEqual(validateValues(pair, { strict: false })['blockStack.custom'].map(block => block.tag), ['Quest_Log_Custom_2', 'Quest_Log_Custom']);
  assert.throws(() => validateValues({ ...base, 'questState.tracked': 'bad id!' }, { strict: true }), /questState\.tracked/);
  assert.equal(validateValues({ ...base, 'questState.tracked': 'blue_forest_goblins' }, { strict: true })['questState.tracked'], 'blue_forest_goblins');
});

test('the journal lists Ready to report first, then the most recently changed quests', () => {
  invalidateQuestTransientState();
  const state = { values: { 'questState.records': structuredClone(questDefaults['questState.records']), 'questState.tracked': '' } };
  assert.deepEqual(questView(state).visible.map(q => q.id), ['mira_satchel', 'blue_forest_goblins']);
  const extra = { ...goblins(), id: 'wolves', title: 'Clear the wolves', objectives: [{ id: 'w', text: 'Wolves cleared', current: 0, target: 3 }] };
  state.values['questState.records'].push(extra);
  assert.deepEqual(questView(state).visible.map(q => q.id), ['mira_satchel', 'blue_forest_goblins', 'wolves']);
  const html = renderQuests(state);
  const plus = html.match(/<button[^>]*data-focus-key="page:wolves:w:plus"[^>]*>/)[0];
  const api = fakeApi(state);
  handleQuestAction('quest:progress', { dataset: { id: 'wolves', stamp: attr(plus, 'data-stamp')[0], view: 'page', objectiveId: 'w', value: '1' } }, api);
  assert.deepEqual(questView(state).visible.map(q => q.id), ['mira_satchel', 'wolves', 'blue_forest_goblins']);
  // The page keeps the cards where they were after a quick change, so a second click hits the same quest.
  const cards = markup => [...markup.matchAll(/data-quest-id="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(cards(renderQuests(state)), ['mira_satchel', 'blue_forest_goblins', 'wolves']);
  handleQuestAction('quest:filter', { dataset: { view: 'page', filter: 'ongoing' } }, api);
  assert.deepEqual(cards(renderQuests(state)), ['mira_satchel', 'wolves', 'blue_forest_goblins']);
});

test('page and reply panel markup: tracking, reply tag, chat wording, Manage quests, search, folding and labels', () => {
  invalidateQuestTransientState();
  const local = { values: { 'questState.records': structuredClone(questDefaults['questState.records']), 'questState.tracked': 'blue_forest_goblins' } };
  assert.match(renderQuests(local), /Editable local preview/);
  const hud = renderQuestHUD(local);
  assert.match(hud, /data-action="quest:manage"/);
  assert.doesNotMatch(hud, /data-nav="quests"/);
  // The tracked quest comes first in the reply panel, ahead of Ready to report.
  assert.ok(hud.indexOf('data-quest-id="blue_forest_goblins"') < hud.indexOf('data-quest-id="mira_satchel"'));
  assert.match(hud, /Tracked quest/);
  const page = renderQuests(local);
  assert.match(page, /aria-pressed="true" aria-label="Track Kill 5 goblins at the top of the reply panel"/);
  assert.match(page, /data-action="quest:fail"/);
  assert.match(page, /data-action="quest:abandon"/);
  assert.match(page, /data-action="quest:progress-edit"/);
  // The done check keeps one name and reports its state with aria-pressed.
  assert.match(page, /aria-label="Done: Recover Mira’s satchel" aria-pressed="true"/);
  assert.doesNotMatch(page, /Mark incomplete/);
  assert.doesNotMatch(page, /qt-search/);

  const reply = row(3);
  const native = chat([goblins()], [reply]);
  approveReport(native, reply);
  const chatPage = renderQuests(native);
  assert.doesNotMatch(chatPage, /Editable local preview/);
  assert.match(chatPage, /From reply/);
  assert.match(chatPage, /Approved from message 5, swipe 1\. It moved this objective from 2 to 3\./);
  assert.match(chatPage, /data-action="quest:reply-undo"/);
  assert.doesNotMatch(renderQuestHUD(native), /quest:reply-undo/);

  const crowd = { values: { 'questState.records': Array.from({ length: 9 }, (_, i) => ({ ...goblins(), id: `q${i}`, title: `Quest ${i}`, description: 'A long description. '.repeat(10) })), 'questState.tracked': '' } };
  const crowded = renderQuests(crowd);
  assert.match(crowded, /name="questSearch"/);
  assert.match(crowded, /class="qt-fold "/);
  assert.match(crowded, /aria-expanded="false"/);
});

test('the reply request for quests asks only for progress written as current/target', () => {
  const request = buildStoryRequest('quest', 'a'.repeat(32));
  assert.match(request, /new progress as current\/target/);
  assert.match(request, /Do not report offers, outcomes or rewards\./);
  assert.doesNotMatch(request, /explicit offer/);
});

test('Fail, Abandon, Remove and hand-in open their confirmation without an error', () => {
  invalidateQuestTransientState();
  const state = { values: { 'questState.records': structuredClone(questDefaults['questState.records']), 'questState.tracked': '' } };
  const html = renderQuests(state);
  for (const [action, id] of [['fail', 'blue_forest_goblins'], ['abandon', 'blue_forest_goblins'], ['remove', 'blue_forest_goblins'], ['complete', 'mira_satchel']]) {
    const tag = html.match(new RegExp(`<button[^>]*data-focus-key="page:${id}:(?:${action}|edit)"[^>]*>`))[0];
    const api = fakeApi(state), shown = [];
    api.modal = options => shown.push(options);
    handleQuestAction(`quest:${action}`, { dataset: { id, stamp: attr(tag, 'data-stamp')[0], view: 'page' } }, api);
    assert.deepEqual(api.toasts, [], action);
    assert.equal(shown.length, 1, action);
    if (action === 'fail' || action === 'abandon') assert.match(shown[0].body, /name="reason"/);
  }
});
