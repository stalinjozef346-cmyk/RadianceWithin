// The Body State notice under real replies: its place among the others, when it goes, its switch and the line that opens the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState } from '../extension/ui/workspace-state.js';
import { getBodyRecords } from '../extension/ui/body-state-model.js';
import { handleBodyAction, switchBodyTracking } from '../extension/ui/body-state.js';
import { switchSystem } from '../extension/ui/system-switch.js';
import { boot, tick } from './st-sim.mjs';
import { chatPage } from './st-page.mjs';

const block = (name, lines) => `<${name}>\n${lines.join('\n')}\n</${name}>`, body = (...lines) => block('Body_Update', lines);
const tells = (...blocks) => `She looks up.\n<!--\n${blocks.join('\n')}\n-->`, PLAIN = 'She waits.';
const CUT = tells(body('Left arm: injured | bleeding | a cut to the muscle')), DEEP = tells(body('Left arm: severe | bleeding | open to the bone')), RUN = tells(body('Thorax: critical | bleeding | run through')), CARE = tells(body('Left arm: severe | bandaged, treated | stitched'));
const at = n => new Date(Date.parse('2026-03-01T09:00:00Z') + n * 60000).toISOString();
const said = (mes, n) => ({ name: 'Mira', is_user: false, is_system: false, mes, swipe_id: 0, swipes: [mes], swipe_info: [{ send_date: at(n), extra: {} }], send_date: at(n), extra: {} });
const talk = (...replies) => replies.flatMap((mes, n) => [{ name: 'Ari', is_user: true, is_system: false, mes: 'Go on.', send_date: at(n * 2), extra: {} }, said(mes, n * 2 + 1)]);
const settle = () => tick(25);

async function open(chat, values = {}) {
  const page = chatPage(), st = await boot(chat, { page });
  const visit = async change => {
    const bridge = await st.bridge(), state = { ...normalizeState(bridge.load() ?? bridge.fresh(), { strict: false, nativeMode: true }), nativeMode: true, host: {} };
    Object.defineProperty(state.host, 'body', { get: () => bridge.readBody() });
    await change(state);
    bridge.save({ schemaVersion: 3, values: state.values, subtabs: {}, activeTab: 'body' });
    bridge.close(); await settle();
  };
  await visit(state => Object.assign(state.values, { 'blockStack.order': ['world', 'inventory', 'quests', 'body', 'bonds', 'chatter'], ...values }));
  const html = index => page.row(index).querySelector('.radiance-notices')?.innerHTML ?? '';
  const notice = index => { const [, stage, text] = /radiance-body-notice is-(\d)".*?<p[^>]*>([^<]*)<\/p>/.exec(html(index)) ?? []; return stage ? `${stage}: ${text}` : ''; };
  const all = () => Object.fromEntries(page.chat.children.map(row => row.getAttribute('mesid')).filter(notice).map(index => [index, Number(notice(index)[0])]));
  const done = () => { assert.deepEqual(st.errors, []); st.host.dispose(); };
  return { st, page, visit, html, notice, all, done, says: async text => { await st.userSays('Go on.'); await st.generate('normal', { text }); await settle(); } };
}

test('It stands right below a rival and above everything else', async () => {
  const everything = tells(body('Thorax: critical | bleeding | run through'), block('Fame_Update', ['Deed: Robbed the granary | Among: Arlam villagers | Seen as: condemned | Weight: major | Source: the miller']), block('Quests_Update', ['Accepted: Wolf hunt | Type: Quest | From: Holt | Goal: Wolves slain 0/3']), block('Rivals_Update', ['Julius Juukulius.New: envious | Cause: declared | Tie: acquaintance | Said: "Next time."']));
  const { html, all, done } = await open(talk(tells(block('Fame_Update', ['Deed: Carried the elder home | Among: Arlam villagers | Seen as: admired | Weight: minor | Source: the elder'])), everything, PLAIN));
  assert.deepEqual(all(), { 3: 3 });
  const places = ['radiance-rival-notice', 'radiance-body-notice', 'radiance-infamy-notice', 'radiance-quest-notice'].map(name => html(3).indexOf(name));
  assert.ok(places[0] >= 0 && places.every((place, i) => !i || place > places[i - 1]), String(places));
  assert.equal(html(3).split('radiance-body-notice').length, 2);
  done();
});

test('A new reply brings it, a swipe takes it along, a deleted reply takes it away, and no wound comes back by itself', async () => {
  const { st, all, notice, says, done } = await open(talk(PLAIN, CUT));
  assert.deepEqual(all(), { 3: 1 });
  assert.equal(notice(3), '1: You can feel your left arm trying to refuse your commands.');
  await says(DEEP);
  assert.deepEqual(all(), { 3: 1, 5: 2 });
  await st.generate('swipe', { text: PLAIN }); await settle();
  assert.deepEqual(all(), { 3: 1 });
  await st.generate('swipe', { text: RUN }); await settle();
  await says(PLAIN); await says(RUN);
  assert.deepEqual(all(), { 3: 1, 5: 3 });
  await says(tells(body('Thorax: critical | bandaged, treated | packed')));
  for (let n = 0; n < 3; n++) await says(PLAIN);
  assert.deepEqual(all(), { 3: 1, 5: 3 });
  st.chat.length = 5; await st.emit('MESSAGE_DELETED', 5); await settle();
  assert.deepEqual(all(), { 3: 1 });
  done();
});

test('Its switch, the tracking, the block and Body State itself turn it off, and it comes back with them', async () => {
  const { all, visit, done } = await open(talk(PLAIN, DEEP, CARE));
  assert.deepEqual(all(), { 3: 2 });
  for (const [off, on] of [[v => { v['bodyState.notices'] = false; }, v => { v['bodyState.notices'] = true; }], [v => { v['blockStack.overrides.body.visibility'] = 'hidden'; }, v => { delete v['blockStack.overrides.body.visibility']; }]]) {
    await visit(state => off(state.values)); assert.deepEqual(all(), {});
    await visit(state => on(state.values)); assert.deepEqual(all(), { 3: 2 });
  }
  await visit(state => { switchSystem(state, 'body', false); }); assert.deepEqual(all(), {});
  await visit(state => { switchSystem(state, 'body', true); }); assert.deepEqual(all(), { 3: 2 });
  await visit(state => { switchBodyTracking(state, false); }); assert.deepEqual(all(), {});
  done();
});

test('A change of your own on the page takes no notice away, and quiets the wound you healed there', async () => {
  const { all, notice, visit, says, done } = await open(talk(DEEP, PLAIN));
  const before = notice(1);
  await visit(async state => {
    assert.equal(getBodyRecords(state, 'regions').find(item => item.id === 'left_arm').severity, 'severe');
    // The part's editor, saved with its level set to healthy and nothing else pressed.
    const fields = { severity: 'healthy', note: '', treatment: '' }, form = { dataset: { kind: 'regions', id: 'left_arm', was: 'severe' }, querySelectorAll: () => [], querySelector: at => ({ value: fields[/name="(\w+)"/.exec(at)[1]], defaultValue: 'was', type: 'textarea' }) };
    handleBodyAction('body:area-save', { closest: () => ({ querySelector: () => form }) }, { state, closeModal() {}, changed() {}, render() {}, toast() {} });
    assert.equal(getBodyRecords(state, 'regions').find(item => item.id === 'left_arm').severity, 'healthy');
  });
  assert.deepEqual(all(), { 1: 2 });
  assert.equal(notice(1), before);
  for (let n = 0; n < 6; n++) await says(PLAIN);
  assert.deepEqual(all(), { 1: 2 });
  await says(DEEP);
  assert.deepEqual(all(), { 1: 2, 17: 2 });
  done();
});

test('Without Bonds and thoughts it still stands under the reply, and its line opens the Body State page', async () => {
  const { page, all, html, done } = await open(talk(CUT), { 'blockStack.order': ['world', 'body'] });
  assert.deepEqual(all(), { 1: 1 });
  assert.match(html(1), /<button type="button" data-nav="body">Check Body State for more details\.<\/button>/);
  assert.ok(page.row(1).querySelector('.radiance-notices').querySelector('[data-nav="body"]'));
  done();
});

test('Stamina and Mana have their notices right below the wound, under the reply that brought them, and off with the same switch', async () => {
  const everything = tells(body('Thorax: critical | bleeding | run through', 'Stamina: 28/100 | staggering', 'Mana: 8/100 | one spell too many'), block('Quests_Update', ['Accepted: Wolf hunt | Type: Quest | From: Holt | Goal: Wolves slain 0/3']));
  const { st, html, says, visit, done } = await open(talk(PLAIN, everything, PLAIN));
  const places = ['radiance-body-notice', 'is-stamina is-2', 'is-mana is-3', 'radiance-quest-notice'].map(name => html(3).indexOf(name));
  assert.ok(places[0] >= 0 && places.every((place, i) => !i || place > places[i - 1]), String(places));
  assert.match(html(3), /Stamina State • 28%/); assert.match(html(3), /Mana State • 8%/);
  assert.ok(!html(5).includes('radiance-meter-notice'));
  await says(tells(body('Mana: 100/100 | a night of rest')));
  assert.match(html(7), /is-mana is-full.*Your arcane fuel is back at full capacity\..*Mana State • 100%/);
  await st.generate('swipe', { text: tells(body('Mana: 99/100 | nearly')) }); await settle();
  assert.ok(!html(7).includes('radiance-meter-notice'));
  await visit(state => { state.values['bodyState.notices'] = false; });
  assert.ok(!html(3).includes('radiance-meter-notice') && html(3).includes('radiance-quest-notice'));
  await visit(state => { state.values['bodyState.notices'] = true; });
  assert.ok(html(3).includes('radiance-meter-notice'));
  done();
});
