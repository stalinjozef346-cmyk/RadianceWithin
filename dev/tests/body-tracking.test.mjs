// Body State tracking from story replies (live finding 2026-12-10: Body State never showed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyHistory, bodyPart, parseBodyReply, bodyReplyEntries, projectBody, storedBody, bodyPrompt, bodyValues } from '../extension/ui/body-tracking.js';
import { bodyOn, bodyTracking, createBodyReader } from '../extension/native-body.js';
import { withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';

const reply = (mes, at = '2026-12-10T00:00:00.000Z') => ({ is_user: false, mes, send_date: at, gen_started: at, swipe_id: 0 });
const body = lines => `Story.\n<!--\n<Body_Update>\n${lines}\n</Body_Update>\n-->`;

test('body parts are read from the words a reply uses', () => {
  assert.deepEqual(bodyPart('Left forearm'), { kind: 'regions', id: 'left_arm' });
  assert.deepEqual(bodyPart('right knee'), { kind: 'regions', id: 'right_leg' });
  assert.deepEqual(bodyPart('Ribs'), { kind: 'regions', id: 'thorax' });
  assert.deepEqual(bodyPart('Face'), { kind: 'regions', id: 'head' });
  assert.deepEqual(bodyPart('Stomach'), { kind: 'organs', id: 'stomach_organ' });
  assert.deepEqual(bodyPart('Abdomen'), { kind: 'regions', id: 'stomach' });
  assert.deepEqual(bodyPart('Left eye'), { kind: 'organs', id: 'left_eye' });
  assert.equal(bodyPart('Hand'), null, 'a limb needs a side');
  assert.equal(bodyPart('Stamina'), null);
});

test('a reply\'s Body_Update reaches the body; swipes, later replies and the author\'s record count as shown', () => {
  const chat = [
    { is_user: true, mes: 'I fight.' },
    reply(body('Left forearm: injured | bleeding | a deep cut\nRibs: light | | bruised from the fall\nMood: grim')),
    { is_user: true, mes: 'I bandage it.' },
    reply(body('Left arm: injured | bleeding, bandaged | a deep cut, wrapped tight'), '2026-12-10T00:05:00.000Z'),
  ];
  const read = createBodyReader();
  const replies = read(chat);
  assert.equal(replies.length, 2);
  assert.equal(replies[0].dropped, 1, 'a line that is not a part or resource is dropped');
  const view = projectBody(storedBody({}), replies);
  const arm = view.regions.find(item => item.id === 'left_arm');
  assert.equal(arm.severity, 'injured');
  assert.deepEqual(arm.conditions, ['bleeding', 'bandaged']);
  assert.equal(arm.note, 'a deep cut, wrapped tight');
  assert.equal(view.regions.find(item => item.id === 'thorax').severity, 'light');
  assert.equal(view.regions.find(item => item.id === 'head').severity, 'unassessed');
  assert.deepEqual(view.lastUpdate, { at: 4, index: 3 });
  // The author's record has absorbed the first reply: it does not apply twice.
  const values = { ...bodyValues(view), 'bodyState.absorbed': replies.map(item => item.key) };
  const again = projectBody(storedBody(values), replies, { absorbed: values['bodyState.absorbed'] });
  assert.deepEqual(again.regions, bodyValues(view)['bodyState.regions']);
  // Healing: a part written as healthy loses its note unless one is given.
  const healed = projectBody(storedBody({}), [...replies, ...bodyReplyEntries(reply(body('Left arm: healthy | none')), parseBodyReply(body('Left arm: healthy | none')), 5)]);
  assert.equal(healed.regions.find(item => item.id === 'left_arm').severity, 'healthy');
  assert.equal(healed.regions.find(item => item.id === 'left_arm').note, '');
  // The block never shows in the story and leaves the history.
  assert.equal(withoutHiddenBlocks(chat[1].mes).trim(), 'Story.');
});

test('resources move only when they are on record; a new one needs Resource+', () => {
  const stored = storedBody({ 'bodyState.trackers': [{ id: 'stamina', label: 'Stamina', value: 100, max: 100, unit: '', color: '#A9D996' }] });
  const parsed = parseBodyReply(body('Stamina: 40/100\nHunger: 30\nResource+: Mana 60/100'));
  const view = projectBody(stored, bodyReplyEntries(reply('x'), parsed, 1));
  assert.equal(view.trackers.find(item => item.id === 'stamina').value, 40);
  assert.equal(view.trackers.find(item => item.label === 'Mana').value, 60);
  assert.ok(!view.trackers.some(item => item.label === 'Hunger'));
  assert.deepEqual(view.events.map(event => event.kind), ['unknown-resource']);
});

test('the prompt shows the body on record and asks for changes only; it is on while Body State is in the block stack', () => {
  const view = projectBody(storedBody({}), []);
  const prompt = bodyPrompt(view, { user: 'Subaru' });
  assert.match(prompt, /No injuries on record: Subaru is unhurt\./);
  assert.match(prompt, /<Body_Update>/);
  assert.match(prompt, /Write no Body_Update when nothing changed/);
  assert.doesNotMatch(bodyPrompt(view, { user: 'Subaru', tracking: false }), /<Body_Update>/);
  const values = { 'blockStack.order': ['world', 'body'], 'bodyState.enabled': true };
  assert.equal(bodyOn(values), true);
  assert.equal(bodyTracking({ ...values, 'bodyState.tracking': false }), false);
  assert.equal(bodyOn({ ...values, 'blockStack.order': ['world'] }), false);
  assert.equal(bodyOn({ ...values, 'bodyState.enabled': false }), false);
});

test('the injury history lists what each reply reported for a part, with what it was before', () => {
  const chat = [
    { is_user: true, mes: 'I fight.' },
    reply(body('Left forearm: injured | bleeding | a deep cut\nHead: healthy\nStamina: 40/100')),
    { is_user: true, mes: 'I wait.' },
    reply(body('Left arm: injured | bleeding | a deep cut'), '2026-12-10T00:03:00.000Z'),
    { is_user: true, mes: 'I bandage it.' },
    reply(body('Left arm: light | bandaged, healing | wrapped tight\nRibs: severe | fracture | the troll\'s club'), '2026-12-10T00:05:00.000Z'),
  ];
  const history = bodyHistory(createBodyReader()(chat));
  assert.deepEqual(history.map(entry => [entry.at, entry.id, entry.from, entry.severity, entry.conditions.join('+'), entry.note]), [
    [2, 'left_arm', null, 'injured', 'bleeding', 'a deep cut'],
    // The same report again adds nothing, and a healthy head at first is no injury; resources are not injuries.
    [6, 'left_arm', 'injured', 'light', 'bandaged+healing', 'wrapped tight'],
    [6, 'thorax', null, 'severe', 'fracture', 'the troll\'s club'],
  ]);
  assert.equal(history[0].label, 'Left arm');
  assert.equal(bodyHistory(createBodyReader()(chat), { limit: 1 }).length, 1);
  assert.deepEqual(bodyHistory(null), []);
});

test('the injury history agrees with the body: the author\'s record, a swiped reply the author took in, and a part said twice', () => {
  const read = createBodyReader();
  // The author recorded a broken arm and a hurt head; a reply heals the arm and eases the head.
  const stored = storedBody({ 'bodyState.regions': [{ id: 'left_arm', severity: 'severe', conditions: ['fracture'], note: '' }, { id: 'head', severity: 'severe', conditions: [], note: '' }] });
  const healing = [{ is_user: true, mes: 'I rest.' }, reply(body('Left arm: healthy | none | fully healed\nHead: injured'))];
  assert.deepEqual(bodyHistory(read(healing), { stored }).map(entry => [entry.id, entry.from, entry.severity]), [['left_arm', 'severe', 'healthy'], ['head', 'severe', 'injured']]);
  // A reply the author took in counts from the reports before it, not from the record it made.
  const taken = read(healing);
  assert.deepEqual(bodyHistory(taken, { stored: storedBody({ 'bodyState.regions': [{ id: 'head', severity: 'injured', conditions: [], note: '' }] }), absorbed: taken.map(item => item.key) }).map(entry => [entry.id, entry.from]), [['head', null]]);
  // Swiped after the author's change: that version is not on the body, so it is not in the history.
  const first = [{ is_user: true, mes: 'I fall.' }, reply(body('Left arm: injured'))];
  const keys = read(first).map(item => item.key);
  const swiped = [{ is_user: true, mes: 'I fall.' }, reply(body('Left arm: critical | fracture | crushed'), '2026-12-10T00:09:00.000Z')];
  const swipedReplies = read(swiped);
  assert.deepEqual(projectBody(storedBody({}), swipedReplies, { absorbed: keys, tail: { index: 1, keys } }).lastUpdate, null);
  assert.deepEqual(bodyHistory(swipedReplies, { absorbed: keys, tail: { index: 1, keys } }), []);
  // The same part twice in one reply: once, as the reply left it.
  const twice = bodyHistory(read([{ is_user: true, mes: 'Ow.' }, reply(body('Left hand: light | | grazed knuckles\nLeft shoulder: severe | fracture | dislocated'))]));
  assert.deepEqual(twice.map(entry => [entry.id, entry.from, entry.severity, entry.note]), [['left_arm', null, 'severe', 'dislocated']]);
});

const told = (lines, stored = {}) => { const mes = body(lines); return projectBody(storedBody(stored), bodyReplyEntries(reply(mes), parseBodyReply(mes), 1)); };
const hurt = view => [...view.regions, ...view.organs].filter(item => !['healthy', 'unassessed'].includes(item.severity)).map(item => `${item.id} ${item.severity} ${item.conditions.join('+')} ${item.note}`.trim());
const resources = view => view.trackers.map(item => `${item.label} ${item.value}/${item.max}`);

test('a wound of both sides is recorded on both', () => {
  for (const [line, ids] of Object.entries({ 'Both legs': ['right_leg', 'left_leg'], Legs: ['right_leg', 'left_leg'], Feet: ['right_leg', 'left_leg'], Hands: ['right_arm', 'left_arm'], 'Both of his arms': ['right_arm', 'left_arm'], 'Left and right arm': ['right_arm', 'left_arm'], Lungs: ['right_lung', 'left_lung'], 'Both eyes': ['right_eye', 'left_eye'], Kidneys: ['right_kidney', 'left_kidney'], 'Left arm and left leg': ['left_arm', 'left_leg'], 'Head and neck': ['head'], Ribs: ['thorax'] }))
    assert.deepEqual(hurt(told(`${line}: injured | burn | singed`)).map(item => item.split(' ')[0]).sort(), [...ids].sort(), line);
  for (const line of ['Hand', 'Fingers', 'Arm and a leg']) assert.deepEqual([hurt(told(`${line}: injured`)), parseBodyReply(body(`${line}: injured`)).blocks[0].dropped], [[], 1], line);
});

test('resources keep their own names in every script', () => {
  const own = (...labels) => ({ 'bodyState.trackersSet': true, 'bodyState.trackers': labels.map((label, n) => ({ id: `r${n}`, label, value: 100, max: 100, unit: '', color: '#9CC5FF' })) });
  assert.deepEqual(resources(told('Выносливость: 48/100\nКонцентрация: 70/100', own('Мана', 'Выносливость', 'Концентрация'))), ['Мана 100/100', 'Выносливость 48/100', 'Концентрация 70/100']);
  assert.deepEqual(resources(told('気力: 40/100', own('マナ', '気力'))), ['マナ 100/100', '気力 40/100']);
  const view = told('Resource+: Мана 60/100\nResource+: Концентрация 40/100 ед\nResource+: السحر 5/10\nResource+: Żar 3/9', own());
  assert.deepEqual(resources(view), ['Мана 60/100', 'Концентрация 40/100', 'السحر 5/10', 'Żar 3/9']);
  assert.equal(new Set(view.trackers.map(item => item.id)).size, 4);
  assert.deepEqual(storedBody({ ...own(), ...bodyValues(view) }).trackers.map(item => item.label), ['Мана', 'Концентрация', 'السحر', 'Żar'], 'they can be saved');
  assert.deepEqual(resources(told('Blood: 4.990/5.000', own('Blood'))), ['Blood 4990/5000']);
});

test('full-width marks and digits are read like plain ones', () => {
  const view = told('Left arm：injured｜bleeding｜刀傷\nResource＋：マナ ６０／１００', { 'bodyState.trackersSet': true, 'bodyState.trackers': [] });
  assert.deepEqual([hurt(view), resources(view), view.dropped], [['left_arm injured bleeding 刀傷'], ['マナ 60/100'], 0]);
});

test('the example the AI is shown is no wound, and copying it changes nothing', () => {
  const stored = { 'bodyState.trackers': [{ id: 'stamina', label: 'Stamina', value: 100, max: 100, unit: '', color: '#A9D996' }] };
  const shown = bodyPrompt(projectBody(storedBody(stored), []), { user: 'Kit' }), example = /<!--[\s\S]*-->/.exec(shown)[0];
  assert.match(example, /\nPart: level \| conditions \| /);
  const mes = `Story.\n${example}`, view = projectBody(storedBody(stored), bodyReplyEntries(reply(mes), parseBodyReply(mes), 1));
  assert.deepEqual([hurt(view), resources(view), view.dropped, view.lastUpdate], [[], ['Stamina 100/100'], 0, null]);
  // The word of the example in front of a real line does no harm.
  assert.deepEqual([hurt(told('Part: Left arm | injured | bleeding | a cut')), resources(told('Resource: Stamina 40/100', stored)), resources(told('Resource name: Stamina: 30/100', stored))], [['left_arm injured bleeding a cut'], ['Stamina 40/100'], ['Stamina 30/100']]);
});

const opsOf = line => parseBodyReply(body(line)).blocks.flatMap(block => block.ops);
const partOf = line => { const [op] = opsOf(line); return op && [op.severity, op.conditions, op.note]; };
test('a condition that is denied or over is none', () => {
  for (const [said, wanted] of [['no longer bleeding, bandaged', ['bandaged']], ['not bleeding', []], ['bleeding stopped, bandaged', ['bandaged']], ['bleeding (stopped)', []], ['Bandaged, bleeding has finally stopped', ['bandaged']],
    ['no bleeding, no fracture', []], ['no bleeding or infection, healing', ['healing']], ['infection cleared, healing', ['healing']], ['bleeding: none', []], ['not infected', []], ['healing without infection', ['healing']], ['stopped bleeding and bandaged', ['bandaged']],
    ['no sign of infection but still bleeding', ['bleeding']], ['not yet treated, bleeding', ['bleeding']], ['bleeding → bandaged', ['bandaged']], ['none', []],
    // Not over yet, or not denied at all.
    ['bleeding not stopped', ['bleeding']], ['bleeding will not stop', ['bleeding']], ['bleeding has not fully stopped, fracture', ['bleeding', 'fracture']], ['fracture not yet healed', ['fracture']], ['deep cut, still bleeding', ['bleeding']], ['bleeding almost stopped', ['bleeding']], ['bleeding, fracture', ['bleeding', 'fracture']], ['bandaged and splinted', ['bandaged']]]) assert.deepEqual(partOf(`Left arm: injured | ${said} | x`), ['injured', wanted, 'x'], said);
});

test('a level that changed is the last one, and nearly healed is not healed', () => {
  for (const [said, wanted] of [['light → severe', 'severe'], ['healthy -> light', 'light'], ['severe => light', 'light'], ['from injured to severe', 'severe'], ['severe (was light)', 'severe'], ['light, was severe', 'light'],
    ['nearly healed', 'light'], ['partially healed', 'light'], ['almost healthy', 'light'], ['not fully healed yet', 'light'], ['healed partly', 'light'], ['80% healed', 'light'], ['injured, almost healed', 'injured'], ['not healed', 'injured'], ['nearly severed', 'critical'],
    ['not injured', 'healthy'], ['no longer severe, injured', 'injured'], ['no longer critical', 'severe'],
    ['healthy', 'healthy'], ['fully healed', 'healthy'], ['100% healed', 'healthy'], ['none', 'healthy'], ['Severely injured', 'severe'], ['lightly injured', 'light'], ['badly injured', 'severe'], ['lost', 'lost'], ['severely injured but stable', 'severe']]) assert.equal(partOf(`Left arm: ${said} | none | x`)?.[0], wanted, said);
});

test('a resource line is read whatever stands around its number', () => {
  const stored = storedBody({ 'bodyState.trackers': [{ id: 'blood', label: 'Blood', value: 4700, max: 5000, unit: 'mL', color: '#ff0000' }, { id: 'stamina', label: 'Stamina', value: 80, max: 100, unit: '', color: '#ff0000' }, { id: 'mana', label: 'Mana', value: 50, max: 200, unit: '', color: '#ff0000' }] });
  const after = lines => { const view = projectBody(stored, bodyReplyEntries(reply('x'), parseBodyReply(body(lines)), 1)); return [...view.trackers.map(item => `${item.value}/${item.max}`), view.dropped]; };
  for (const [lines, blood, stamina, mana] of [
    ['Stamina: 45/100 | winded from the climb', '4700/5000', '45/100', '50/200'], ['Stamina: 45/100 | Why: 3 falls, pulse: 120', '4700/5000', '45/100', '50/200'], ['Mana: 60/200 (cast Ember Ward, twice)', '4700/5000', '80/100', '60/200'], ['Stamina: 45/100, winded', '4700/5000', '45/100', '50/200'], ['Stamina: 45/100 - winded after the climb', '4700/5000', '45/100', '50/200'], ['Stamina: 45/100 after the climb', '4700/5000', '45/100', '50/200'], ['Stamina: 45 | winded', '4700/5000', '45/100', '50/200'],
    ['Blood: 4200 mL/5000 mL', '4200/5000', '80/100', '50/200'], ['Blood: 4,200 / 5,000 mL (from the arm)', '4200/5000', '80/100', '50/200'],
    ['Stamina: 100/100 → 48/100', '4700/5000', '48/100', '50/200'], ['Stamina: 80 -> 48', '4700/5000', '48/100', '50/200'], ['Stamina: 48/100 (80 → 48)', '4700/5000', '48/100', '50/200'],
    ['Stamina: 48/100, Mana: 60/200', '4700/5000', '48/100', '60/200'], ['Resources: Stamina 48/100, Mana 60/200', '4700/5000', '48/100', '60/200'],
    ['Blood: 84%', '4200/5000', '80/100', '50/200'], ['Mana: 30 % | tired', '4700/5000', '80/100', '60/200'], ['Mana: 30%/100%', '4700/5000', '80/100', '60/200'], ['Blood: 4200/5000 mL (84%)', '4200/5000', '80/100', '50/200'],
    ['Stamina: -20', '4700/5000', '60/100', '50/200'], ['Stamina: +15 (a short rest)', '4700/5000', '95/100', '50/200'], ['Stamina: +50', '4700/5000', '100/100', '50/200'], ['Stamina: −20 | sprinting', '4700/5000', '60/100', '50/200'], ['Mana: -10%', '4700/5000', '80/100', '30/200'], ['Blood: -300 mL', '4400/5000', '80/100', '50/200'],
  ]) assert.deepEqual(after(lines), [blood, stamina, mana, 0], lines);
  // A new resource too; and a line without an amount is still left out and counted.
  assert.deepEqual(opsOf('Resource+: Focus 60/100 | Why: the ring wakes'), [{ op: 'resource+', label: 'Focus', value: 60, max: 100, unit: '' }]);
  assert.deepEqual([after('Stamina: exhausted'), after('Stamina: 3/5 of normal'), after('Stamina: 2 hours of rest needed')].map(seen => [seen[1], seen[3]]), [['80/100', 1], ['80/100', 1], ['80/100', 1]]);
});

test('a very long word in a note breaks inside the Selected part box, so its Edit button stays free', () => {
  assert.match(readFileSync(new URL('../extension/ui/body-state.css', import.meta.url), 'utf8'), /\.bs-live-picked p\{[^}]*overflow-wrap:anywhere/);
});
