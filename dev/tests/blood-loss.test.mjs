import assert from 'node:assert/strict';
import test from 'node:test';
import { createBodyReader, bodyProjection } from '../extension/native-body.js';
import { bodyAlerts } from '../extension/ui/body-alerts.js';
import { bodyPrompt, storedBody } from '../extension/ui/body-tracking.js';
import { BLOOD_AT_ONCE, bloodLost, lossScale, replyMinute } from '../extension/ui/blood-loss.js';

let sent = 0;
const reply = (clock, ...lines) => ({ name: 'Emilia', is_user: false, is_system: false, swipe_id: 0, send_date: `2026-12-28T${String(10 + Math.floor(++sent / 60)).padStart(2, '0')}:${String(sent % 60).padStart(2, '0')}:00.000Z`, extra: {},
  mes: `The story goes on.\n${clock ? `Time: ${clock} (Morning)\n` : ''}${lines.length ? `<!--\n<Body_Update>\n${lines.join('\n')}\n</Body_Update>\n-->` : ''}` });
const trackerOf = (chat, values = {}, id = 'blood') => bodyProjection(values, createBodyReader()(chat)).trackers.find(item => item.id === id);
const blood = (chat, values) => trackerOf(chat, values).value;
const STAB = 'Abdomen: critical | bleeding | a deep stab wound';

test('A wound that bleeds takes its blood when the reply says nothing of it, once as it lands and then by the minute', () => {
  assert.deepEqual(['light', 'injured', 'severe', 'critical'].map(level => blood([reply('09:00', `Left arm: ${level} | bleeding | a cut`)])), [4980, 4900, 4600, 4200]);
  assert.equal(blood([reply('09:00', STAB), reply('09:03')]), 3900, 'three minutes go by without a word of the body');
  assert.equal(blood([reply('09:00', STAB), reply('09:03', 'Stamina: 40/100 | crawling')]), 3900, 'or with a word of something else');
  assert.equal(blood([reply('09:00', STAB), reply('09:01', STAB, 'Left leg: severe | bleeding | a long cut')]), 3700, 'a second wound lands while the first runs');
  assert.equal(blood([reply('09:00', 'Abdomen: injured | bleeding | a cut'), reply('09:01', STAB)]), 4190, 'a wound that gets worse costs the difference');
  assert.equal(trackerOf([reply('09:00', STAB)]).note, 'Estimated, bleeding: Abdomen');
});
test('What the reply says of the blood stands, and a wound that is looked after or does not bleed costs nothing', () => {
  assert.equal(blood([reply('09:00', STAB, 'Blood: 4400/5000 mL | a gush')]), 4400);
  assert.equal(blood([reply('09:00', STAB, 'Blood: 5000/5000 mL | none lost yet')]), 5000);
  assert.equal(blood([reply('09:00', STAB), reply('09:05', 'Abdomen: critical | bleeding, bandaged | pressed hard')]), 4200);
  assert.equal(blood([reply('09:00', 'Left leg: severe | fracture | the shin is broken'), reply('09:05')]), 5000);
  // A dressing that comes loose lets the wound run on; it is no new wound.
  assert.equal(blood([reply('09:00', STAB), reply('09:01', 'Abdomen: critical | bandaged | wrapped'), reply('09:02', STAB), reply('09:03')]), 4100);
  // The wound of an organ and of the part around it is one.
  assert.equal(blood([reply('09:00', STAB, 'Liver: severe | bleeding | nicked')]), 4200);
});
test('Time counts by the story: no time is a minute, a slip back is none, a long gap is ten minutes at most', () => {
  assert.equal(blood([reply('', STAB), reply('')]), 4100);
  assert.equal(blood([reply('09:00', STAB), reply(''), reply('09:03')]), 3900, 'the minute taken for granted is not counted twice');
  assert.equal(blood([reply('09:00', STAB), reply('08:50')]), 4200);
  assert.equal(blood([reply('09:00', STAB), reply('15:00')]), 3200);
  assert.equal(blood([reply('23:58', STAB), reply('00:01')]), 3900, 'past midnight');
  assert.deepEqual(['Time: 09:02 (Morning)', 'Day: 1 | Date: May 1 | Time: 21:05 (Night)\nClock: 21:06', 'Time: Morning', 'It was time: he ran.', ''].map(replyMinute), [542, 1266, null, null, null]);
});
test('A wound nobody speaks of stops after five replies, and the blood never falls below 30% by itself', () => {
  const minute = n => `09:${String(n).padStart(2, '0')}`;
  assert.equal(blood([reply('09:00', STAB), ...Array.from({ length: 9 }, (_, n) => reply(minute(n + 1)))]), 3700);
  const spoken = Array.from({ length: 9 }, (_, n) => reply(minute(9 * n), STAB));
  assert.equal(blood(spoken), 1500);
  assert.equal(blood([...spoken, reply('10:30', 'Blood: 900/5000 mL | pouring'), reply('10:35')]), 900, 'the story may go lower');
});
test('Swiped, taken in and removed: the blood follows the chat, and nothing counts twice', () => {
  const chat = [reply('09:00', STAB), reply('09:02')], read = createBodyReader(), all = read(chat);
  assert.deepEqual(all.map(entry => [entry.index, entry.minutes, entry.onlyTime === true]), [[0, 0, false], [1, 2, true]]);
  assert.equal(blood(chat.slice(0, 1)), 4200);
  assert.equal(bodyProjection({}, read(chat, { skip: 1 })).trackers.find(item => item.id === 'blood').value, 4200);
  const trackers = [{ id: 'blood', label: 'Blood', value: 4500, max: 5000, unit: 'mL', color: '#E5736F' }], regions = [{ id: 'stomach', severity: 'critical', conditions: ['bleeding'], note: '' }];
  const mine = { 'bodyState.trackers': trackers, 'bodyState.regions': regions, 'bodyState.absorbed': all.map(entry => entry.key) };
  assert.equal(blood(chat, mine), 4500, 'what the player set stays');
  assert.equal(blood([...chat, reply('09:03')], mine), 4400, 'and bleeds on from there');
  // A record made before time counted knows only the replies with an update.
  const later = [...chat, reply('09:03', 'Left arm: light | none | a scratch')], old = { ...mine, 'bodyState.absorbed': read(later).filter(entry => !entry.onlyTime).map(entry => entry.key) };
  assert.equal(blood(later, old), 4500);
});
test('Without a Blood tracker nothing is estimated, and any most amount is counted by its share', () => {
  const values = trackers => ({ 'bodyState.trackers': trackers, 'bodyState.trackersSet': true });
  assert.deepEqual(bodyProjection(values([]), createBodyReader()([reply('09:00', STAB)])).trackers, []);
  assert.equal(bodyProjection(values([{ id: 'own', label: 'Blood', value: 100, max: 100, unit: '%', color: '#E5736F' }]), createBodyReader()([reply('09:00', STAB), reply('09:01')])).trackers[0].value, 82);
  assert.deepEqual(bloodLost(new Map(), new Map([['right_eye', { severity: 'severe', conditions: ['bleeding'] }]]), 0, 5000), { amount: 5000 * BLOOD_AT_ONCE.injured, from: ['right_eye'] }, 'an eye holds little blood');
});
test('The story AI is told the scale for the resources there are', () => {
  const view = storedBody({}), said = bodyPrompt(view, { user: 'Kei' });
  assert.match(said, /light 20, injured 100, severe 400, critical 800 mL; then each minute it stays open: injured 10, severe 40, critical 100\./);
  assert.match(said, /Write Stamina and Mana whenever/); assert.match(said, /death is undone/);
  assert.ok(lossScale(view.trackers).join('\n').length < 520, 'a short scale');
  assert.deepEqual(lossScale([]), []); assert.ok(!lossScale(view.trackers.filter(item => item.id === 'mana')).join('').includes('Stamina'));
  assert.ok(!bodyPrompt(view, { user: 'Kei', tracking: false }).includes('as it lands'));
});
test('Blood that runs low by itself brings its notice', () => {
  const chat = [reply('09:00', 'Left arm: severe | bleeding | a long cut'), ...[10, 20, 30, 40].map(minute => reply(`09:${minute}`, 'Left arm: severe | bleeding | still open'))], replies = createBodyReader()(chat);
  assert.equal(blood(chat), 3000);
  const notices = bodyAlerts(storedBody({}), replies).wounds;
  // 4600, 4200, 3800, 3400, 3000: under 85% it is less grave than the wound, under 70% it is as grave.
  assert.deepEqual([...notices].map(([at, { stage }]) => [at, stage]), [[1, 2], [4, 2]]);
  const deadly = [reply('09:00', STAB), ...[10, 20].map(minute => reply(`09:${minute}`))], told = bodyAlerts(storedBody({}), createBodyReader()(deadly)).wounds;
  assert.deepEqual([...told].map(([at, { stage }]) => [at, stage]), [[1, 3], [3, 3]]);
});
