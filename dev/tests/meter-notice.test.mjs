// The notices of Stamina and Mana: when one comes, which stage it is, and what it says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyAlerts } from '../extension/ui/body-alerts.js';
import { METER_SAYINGS } from '../extension/ui/meter-alerts.js';
import { renderMeterNotices } from '../extension/ui/meter-notice.js';
import { bodyReplyEntries, parseBodyReply, projectBody, storedBody } from '../extension/ui/body-tracking.js';

const reply = (index, ...lines) => bodyReplyEntries({ mes: '', send_date: `d${index}` }, parseBodyReply(`<Body_Update>\n${lines.join('\n')}\n</Body_Update>`), index);
const news = (replies, { stored = storedBody({}), ...rest } = {}) => bodyAlerts(stored, replies.flat(), rest).meters;
const short = map => [...map].map(([at, list]) => [at, ...list.map(({ kind, stage, percent }) => `${kind} ${stage} at ${percent}`)]);
// What a meter told over a row of amounts, one a reply: the amounts that brought a notice, with its stage.
const told = (...amounts) => [...news(amounts.map((amount, n) => reply(n, `Stamina: ${amount}/100`))).values()].flat().map(({ stage, percent }) => `${percent}:${stage}`);

test('A stage begins as the meter falls to 60, 30 or 10, and never on the way there or within it', () => {
  assert.deepEqual(told(99, 98, 73, 61, 53, 52, 54), ['53:1']);
  assert.deepEqual(told(60), ['60:1']); assert.deepEqual(told(59, 58), ['59:1']);
  assert.deepEqual(told(55, 32, 31, 23, 22, 24), ['55:1', '23:2']);
  assert.deepEqual(told(55, 30, 12, 11, 10, 9, 8, 0), ['55:1', '30:2', '10:3']);
  for (const amount of [99, 61, 61.4]) assert.deepEqual(told(amount), [], String(amount));
});

test('A fall through several stages at once tells the gravest, and none of the others afterwards', () => {
  assert.deepEqual(told(5), ['5:3']);
  assert.deepEqual(told(73, 25, 28, 24), ['25:2']);
  assert.deepEqual(told(25, 45, 40, 35), ['25:2'], 'climbing out of a stage tells nothing');
});

test('A stage comes again after the meter was clear of it, and not as it goes up and down around the line', () => {
  assert.deepEqual(told(70, 60, 72, 55), ['60:1', '55:1']);
  assert.deepEqual(told(58, 62, 58, 65, 59), ['58:1']);
  assert.deepEqual(told(55, 29, 33, 28, 40, 29), ['55:1', '29:2', '29:2']);
  assert.deepEqual(told(8, 14, 9, 20, 10), ['8:3', '10:3']);
});

test('It is full at 100 and at nothing less, and only after it had been well below', () => {
  assert.deepEqual(told(50, 99, 99.6, 100), ['50:1', '100:full']);
  assert.deepEqual(told(100, 95, 100, 97, 100), []);
  assert.deepEqual(told(90, 100, 100, 80, 100), ['100:full', '100:full']);
  assert.equal(news([reply(0, 'Mana: 249/250'), reply(1, 'Mana: 20/250'), reply(2, 'Mana: 249.5/250')]).get(3), undefined);
});

test('Both meters are told of in one reply, Stamina first, each by its own most, and a change is reckoned', () => {
  assert.deepEqual(short(news([reply(0, 'Mana: 250/250'), reply(1, 'Mana: 120/250 | three spells in a row', 'Stamina: 28/100'), reply(2, 'Mana: 250/250', 'Stamina: 100/100')])), [[2, 'stamina 2 at 28', 'mana 1 at 48'], [3, 'stamina full at 100', 'mana full at 100']]);
  assert.deepEqual(short(news([reply(0, 'Mana: -45'), reply(1, 'Mana: 20%')])), [[1, 'mana 1 at 55'], [2, 'mana 2 at 20']]);
});

test('A greater most is nothing spent, and a resource that is neither, or none at all, tells nothing', () => {
  assert.deepEqual(short(news([reply(0, 'Mana: 100/250')])), []);
  assert.deepEqual(short(news([reply(0, 'Mana: 100/250'), reply(1, 'Mana: 70/250')])), [[2, 'mana 2 at 28']]);
  const stored = storedBody({ 'bodyState.trackers': [{ id: 'mana', label: 'Chakra', value: 100, max: 100, unit: '', color: '#A99AEF' }, { id: 'sanity', label: 'Sanity', value: 100, max: 100, unit: '', color: '#A99AEF' }], 'bodyState.trackersSet': true });
  assert.deepEqual(short(news([reply(0, 'Chakra: 5/100', 'Sanity: 4/100', 'Stamina: 3/100')], { stored })), []);
  const pool = storedBody({ 'bodyState.trackers': [{ id: 'mana_pool', label: 'Mana pool', value: 40, max: 40, unit: '', color: '#A99AEF' }], 'bodyState.trackersSet': true });
  assert.deepEqual(short(news([reply(0, 'Mana pool: 10/40')], { stored: pool })), [[1, 'mana 2 at 25']]);
});

test('What you set by hand is no news, and the replies before it keep their notices', () => {
  const stored = storedBody({ 'bodyState.trackers': [{ id: 'stamina', label: 'Stamina', value: 40, max: 100, unit: '', color: '#A9D996' }], 'bodyState.trackersSet': true });
  assert.deepEqual(short(news([reply(0, 'Stamina: 38/100'), reply(1, 'Stamina: 12/100')], { stored })), [[2, 'stamina 2 at 12']]);
  const replies = [reply(0, 'Stamina: 50/100'), reply(4, 'Stamina: 25/100')].flat(), before = short(news([replies]));
  assert.deepEqual(before, [[1, 'stamina 1 at 50'], [5, 'stamina 2 at 25']]);
  const taken = { absorbed: replies.map(item => item.key), tail: { index: 4, keys: [replies[1].key] } }, now = projectBody(storedBody({}), replies);
  assert.deepEqual(short(news([replies], { stored: now, ...taken })), before);
});

test('Each stage goes through all of its wordings before one comes again', () => {
  const texts = (stage, low) => [...news(Array.from({ length: 12 }, (_, n) => reply(n, `Mana: ${n % 2 ? 100 : low}/100`))).values()].flat().filter(item => item.stage === stage).map(item => item.text);
  for (const [stage, low] of [[1, 50], [2, 20], [3, 5]]) { const list = METER_SAYINGS.mana[stage], heard = texts(stage, low); assert.deepEqual(heard.slice(0, list.length), [...list]); assert.equal(heard[list.length], list[0]); }
  for (const kinds of Object.values(METER_SAYINGS)) for (const list of Object.values(kinds)) for (const text of list) assert.ok(!/[—"']/.test(text), text);
});

test('The notice names its meter, its stage and what is left, and trusts no text', () => {
  assert.equal(renderMeterNotices(undefined), ''); assert.equal(renderMeterNotices([]), '');
  const html = renderMeterNotices([{ kind: 'stamina', stage: 1, percent: 53, text: '<b>x</b>' }, { kind: 'mana', stage: 'full', percent: 100, text: 'y' }]);
  assert.match(html, /class="radiance-meter-notice is-stamina is-1"/); assert.match(html, /<p>&lt;b&gt;x&lt;\/b&gt;<\/p><small>Stamina State • 53%<\/small>/);
  assert.match(html, /class="radiance-meter-notice is-mana is-full"/); assert.match(html, /<small>Mana State • 100%<\/small>/);
  assert.equal(html.split('radiance-meter-sparks').length, 2, 'only mana has sparks');
});
