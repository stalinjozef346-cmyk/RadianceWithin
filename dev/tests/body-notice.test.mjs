// The notices of Body State: which wound is which stage, when a notice comes, and what it says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BODY_SAYINGS, bodyAlerts, woundStage } from '../extension/ui/body-alerts.js';
import { renderBodyNotice } from '../extension/ui/body-notice.js';
import { bodyPrompt, bodyReplyEntries, parseBodyReply, projectBody, storedBody } from '../extension/ui/body-tracking.js';

const reply = (index, ...lines) => bodyReplyEntries({ mes: '', send_date: `d${index}` }, parseBodyReply(`<Body_Update>\n${lines.join('\n')}\n</Body_Update>`), index);
const every = (count, step = 1) => Array.from({ length: count }, (_, i) => i * step);
const alerts = (replies, { stored = storedBody({}), ...rest } = {}) => bodyAlerts(stored, replies.flat(), rest);
const stages = map => [...map].map(([at, { stage }]) => [at, stage]);
const told = (...replies) => stages(alerts(replies));
const stage = line => { const [[, , ...part]] = [[0, 0, ...parseBodyReply(`<Body_Update>\n${line}\n</Body_Update>`).blocks[0].ops]]; return Math.max(...part.map(woundStage)); };

test('Each wound has its stage, and small ones have none', () => {
  for (const line of ['Left arm: light | none | a shallow cut', 'Left arm: light | bleeding | a cut across the palm', 'Head: light | none | bruised cheek', 'Left arm: healthy', 'Left arm: injured | bandaged, treated | clean dressing', 'Right leg: severe | fracture, treated | splinted', 'Left eye: lost | healing | whitened out pupil', 'Left arm: severe | none | healed over, the hand is stiff', 'Left arm: severe | healed | an old scar, long since healed']) assert.equal(stage(line), 0, line);
  for (const line of ['Left arm: injured | bleeding | a cut to the muscle', 'Right arm: injured | none | dislocated shoulder', 'Head: injured | none | jaw knocked loose', 'Left lung: light | none | short of breath', 'Brain: light | none | concussion', 'Left arm: injured | bandaged, bleeding | soaking through', 'Left eye: lost', 'Left eye: lost | not bleeding | whitened out pupil', 'Left eye: critical | none | blind', 'Left eye: injured | none | swollen shut', 'Right leg: lost | none | cut off below the knee', 'Left arm: lost | fracture | hangs dead']) assert.equal(stage(line), 1, line);
  for (const line of ['Left arm: severe | bleeding | open to the bone', 'Thorax: light | fracture | one cracked rib', 'Liver: injured | none | bruised badly', 'Abdomen: injured | bleeding | bleeding internally', 'Stomach: injured | poisoned | nightshade', 'Left arm: severe | none | not healed yet', 'Left arm: severe | none | it hasn’t healed', 'Left arm: severe | infection | healed badly', 'Left arm: light | infection | red and hot', 'Left eye: lost | infection | swollen', 'Right leg: lost | infection | a foul stump', 'Left eye: severe | bleeding | cut', 'Left arm: severe | bleeding, treated, healing | slowed']) assert.equal(stage(line), 2, line);
  for (const line of ['Thorax: critical | bleeding | run through', 'Abdomen: critical | treated | stitched, still failing', 'Right leg: lost | bleeding | severed at the thigh', 'Heart: lost']) assert.equal(stage(line), 3, line);
});

test('Poison is a condition of its own, read in the words a reply may use', () => {
  const conditions = line => parseBodyReply(`<Body_Update>\n${line}\n</Body_Update>`).blocks[0].ops[0].conditions;
  for (const word of ['poisoned', 'Poison', 'poisoning', 'envenomed', 'venom in the wound']) assert.deepEqual(conditions(`Left arm: injured | ${word} | swollen`), ['poisoned'], word);
  for (const word of ['poison neutralized', 'no longer poisoned', 'poison purged', 'none']) assert.deepEqual(conditions(`Left arm: injured | ${word} | swollen`), [], word);
  const view = projectBody(storedBody({}), [reply(0, 'Left arm: injured | bleeding, poisoned | bite'), reply(1, 'Left arm: injured | bandaged | poison cleared')].flat());
  assert.deepEqual(view.regions.find(item => item.id === 'left_arm').conditions, ['bandaged']);
  assert.match(bodyPrompt(view), /any of: bleeding, fracture, infection, poisoned, burn,/);
});

test('It comes with a wound that is new or worse, and not with care, healing or the same again', () => {
  assert.deepEqual(stages(alerts([reply(0, 'Left arm: injured | bleeding | teeth'), reply(1, 'Left arm: injured | bleeding | still running'), reply(2, 'Left arm: injured | bandaged, treated | dressed'), reply(3, 'Left arm: injured | none | dressing off'), reply(4, 'Left arm: light | healing | scabs')])), [[1, 1]]);
  // The dressing is torn off and it bleeds anew; then it gets infected.
  assert.deepEqual(stages(alerts([reply(0, 'Left arm: injured | bleeding'), reply(1, 'Left arm: injured | bandaged'), reply(2, 'Left arm: injured | bleeding'), reply(3, 'Left arm: injured | bandaged, bleeding, infection')])), [[1, 1], [3, 1], [4, 2]]);
  assert.deepEqual(stages(alerts([reply(0, 'Left arm: light | bleeding'), reply(1, 'Left arm: healthy')])), []);
  // What the author wrote down by hand is known already.
  const stored = storedBody({ 'bodyState.regions': [{ id: 'left_arm', severity: 'severe', conditions: ['bleeding'], note: '', treatment: '' }] });
  assert.deepEqual(stages(alerts([reply(3, 'Left arm: severe | bleeding | no change')], { stored })), []);
  assert.deepEqual(stages(alerts([reply(3, 'Left arm: critical | bleeding | grey')], { stored })), [[4, 3]]);
});

test('No wound is told twice: untreated, however grave and however often the replies speak of it', () => {
  for (const [line, stage] of [['Left arm: injured | bleeding', 1], ['Left arm: severe | bleeding | open', 2], ['Thorax: critical | bleeding | run through', 3], ['Thorax: critical | treated', 3], ['Stomach: injured | poisoned', 2], ['Right leg: lost | bleeding', 3]]) {
    assert.deepEqual(told(reply(0, line)), [[1, stage]], line);
    assert.deepEqual(told(...every(20).map(n => reply(n, line))), [[1, stage]], line);
  }
  // It leaves the bleeding or the poison out in one reply and names it in the next.
  for (const id of ['bleeding', 'poisoned', 'infection', 'fracture', 'burn']) assert.deepEqual(told(...every(8).map(n => reply(n, `Left arm: injured | ${n % 2 ? 'none' : id} | deep`))).length, 1, id);
  // It is over, and then there again.
  assert.deepEqual(told(reply(0, 'Left arm: injured | poisoned'), reply(1, 'Left arm: injured | poison cleared'), reply(2, 'Left arm: injured | poisoned')), [[1, 2], [3, 2]]);
  assert.deepEqual(told(reply(0, 'Left arm: injured | bleeding'), reply(1, 'Left arm: injured | bleeding stopped'), reply(2, 'Left arm: injured | bleeding')), [[1, 1], [3, 1]]);
  // It gets graver, and something new goes wrong with it.
  assert.deepEqual(told(reply(0, 'Left arm: injured | bleeding'), reply(3, 'Left arm: severe | bleeding'), reply(6, 'Left arm: severe | bleeding, infection'), reply(9, 'Left arm: critical | bleeding, infection'), reply(12, 'Left arm: severe | bleeding, infection')), [[1, 1], [4, 2], [7, 2], [10, 3]]);
});

test('An eye that is lost and does not bleed is told once, whatever the next replies call it, and never as dying', () => {
  const said = [reply(0, 'Left eye: lost | none | whitened out pupil')], once = alerts(said);
  assert.deepEqual(stages(once), [[1, 1]]);
  assert.equal(once.get(1).text, 'You can feel your left eye trying to refuse your commands.');
  assert.deepEqual(stages(alerts([reply(0, 'Left eye: lost | bleeding | torn'), reply(1, 'Left eye: lost | not bleeding | an empty socket')])), [[1, 2]], 'an eye alone is never dying');
  // Told again and again, and by other levels in between.
  assert.deepEqual(stages(alerts(every(12).map(n => reply(n, `Left eye: ${['lost | none', 'severe | none', 'critical | healing'][n % 3]} | whitened out pupil`)))), [[1, 1]]);
  // It opens up again, or it is a new eye that is lost.
  assert.deepEqual(stages(alerts([reply(0, 'Left eye: lost'), reply(3, 'Left eye: lost | infection | hot')])), [[1, 1], [4, 2]]);
  assert.deepEqual(stages(alerts([reply(0, 'Left eye: lost'), reply(3, 'Left eye: healthy'), reply(4, 'Left eye: lost')])), [[1, 1], [5, 1]]);
});

test('A wound that somebody has seen to, in whatever words, is not brought up again', () => {
  for (const care of ['sutured | clean', 'dressed | clean', 'cauterized | sealed by fire', 'in a cast | set', 'bleeding controlled, bandaged | clean', 'clotted | dark', 'none | stitched up by Rem', 'none | healed over, stiff', 'splint | straight']) assert.deepEqual(told(reply(0, 'Left arm: severe | bleeding'), reply(1, `Left arm: severe | ${care}`)), [[1, 2]], care);
  for (const open of ['none | needs to be stitched', 'untreated | open', 'needs bandaging | open', 'bleeding not controlled | open', 'bleeding uncontrolled | open']) assert.equal(told(reply(0, 'Left arm: severe | bleeding'), reply(1, `Left arm: severe | ${open}`)).length, 1, open);
  // Well again, in words that are no level.
  for (const well of ['recovered', 'restored | none | regrown', 'back to normal', 'good as new', 'intact', 'okay', 'no injury', 'fully mended']) assert.deepEqual(told(reply(0, 'Left arm: severe | bleeding'), reply(1, `Left arm: ${well}`)), [[1, 2]], well);
  // Critical, seen to, and then written without its tags; and a treatment you wrote down by hand.
  assert.deepEqual(told(reply(0, 'Thorax: critical | bleeding'), reply(1, 'Thorax: critical | treated'), reply(2, 'Thorax: critical | none | weak')), [[1, 3]]);
  const one = reply(0, 'Left arm: severe | none | deep cut'), body = projectBody(storedBody({}), one), stored = { ...body, regions: body.regions.map(item => item.id === 'left_arm' ? { ...item, treatment: 'Cleaned by Rem' } : item) };
  assert.deepEqual(stages(alerts([one], { stored, absorbed: one.map(item => item.key), tail: { index: 0, keys: [one[0].key] } })), [[1, 2]]);
  // A new wound on an arm that had healed is told, also when its line says nothing of its look.
  assert.deepEqual(told(reply(0, 'Left arm: light | healing | scarred over'), reply(2, 'Left arm: severe | none')).at(0), [3, 2]);
});

test('A death undone closes the wound of a lost limb, and gives back no limb that is gone', () => {
  const replies = [reply(0, 'Right leg: lost | bleeding | cut off'), reply(2, 'Whole body: healthy | none | unhurt')];
  assert.deepEqual(told(...replies), [[1, 3]]);
  const leg = projectBody(storedBody({}), replies.flat()).regions.find(item => item.id === 'right_leg');
  assert.deepEqual([leg.severity, leg.conditions], ['lost', []]);
});

test('What only sounds grave is no wound of the whole part', () => {
  const none = line => assert.deepEqual(told(reply(0, line)), [], line), once = line => assert.deepEqual(told(reply(0, line)), [[1, 1]], line);
  ['Head: severe headache | none | pounding', 'Left leg: severe cramps | none | from running', 'Head: lost consciousness | none | fainted', 'Right arm: lost feeling | none | slept on it', 'Tooth: lost', 'Left arm: light | broken skin | a scrape', 'Head: light | fever broken | tired', 'Left arm: light | old fracture | aches', 'Left arm: light | healed fracture | aches', 'Left arm: light | risk of infection | dirty', 'Left arm: gone numb', 'Left arm: pain gone', 'Both eyes: light | none | tired'].forEach(none);
  ['Head: lost an eye | none | an empty socket', 'Head: lost | none | left eye gouged out', 'Left ear: lost | bleeding | bitten off', 'Nose: broken | bleeding | punched', 'Left index finger: lost | bleeding | cut off', 'Left index finger: light | fracture | swollen', 'Abdomen: injured | none | no internal bleeding', 'Abdomen: injured | none | internal bleeding stopped', 'Heart: light | broken | he left'].forEach(once);
  // And what is as grave as it sounds.
  for (const line of ['Head: lost | bleeding | cut off', 'Left hand: lost | bleeding | cut off at the wrist', 'Thorax: critical | none']) assert.equal(stage(line), 3, line);
  for (const line of ['Left arm: severe, aching | none | deep cut', 'Right arm: severed tendon | none | limp', 'Throat: lost | bleeding | slit', 'Abdomen: injured | none | internal bleeding has not stopped', 'Left arm: light | fracture | swollen', 'Left arm: injured | was poisoned | sweating']) assert.equal(stage(line), 2, line);
});

test('A break or a burn that a reply leaves out is no new one, and blood around the same amount no new loss', () => {
  assert.deepEqual(stages(alerts([reply(0, 'Left arm: severe | fracture'), reply(1, 'Left arm: severe | none'), reply(2, 'Left arm: severe | fracture')])), [[1, 2]]);
  assert.deepEqual(stages(alerts([reply(0, 'Left arm: severe | fracture'), reply(1, 'Left arm: healthy'), reply(2, 'Left arm: severe | fracture')])), [[1, 2], [3, 2]]);
  assert.deepEqual(told(reply(0, 'Blood: 2900/5000'), reply(1, 'Blood: 3100/5000'), reply(2, 'Blood: 2950/5000 | the stairs')), [[1, 3]]);
  assert.deepEqual(told(reply(0, 'Blood: 2900/5000'), reply(1, 'Blood: 5000/5000'), reply(2, 'Blood: 2950/5000')), [[1, 3], [3, 3]]);
});

test('Blood is read in litres, in percent and as what was lost, by the most there is on record', () => {
  const left = line => projectBody(storedBody({}), reply(0, 'Blood: 4800/5000').concat(reply(1, line))).trackers.find(item => item.id === 'blood').value;
  for (const [line, value] of [['Blood: 4.2 L | pale', 4200], ['Blood: 4,2 L', 4200], ['Blood: 4.2 L/5 L', 4200], ['Blood: 4 720/5 000 mL', 4720], ['Blood: 95 | fine', 4750], ['Blood: 300 mL | lost from the cut', 4500], ['Blood (lost): 300 mL', 4500], ['Blood: 4500 | lost 300 from the cut', 4500], ['Blood: 1200', 1200]]) assert.equal(left(line), value, line);
  const replies = [reply(0, 'Blood: 80 | a cut'), reply(1, 'Blood: 95')].flat(), stored = storedBody({ 'bodyState.trackers': [{ id: 'blood', label: 'Blood', value: 95, max: 100, unit: 'mL', color: '#ff0000' }], 'bodyState.trackersSet': true });
  assert.deepEqual(stages(alerts([replies], { stored, absorbed: replies.map(item => item.key), tail: { index: 1, keys: [replies[1].key] } })), [[1, 1]]);
});

test('Somebody else’s wound is not the player’s', () => {
  const read = text => parseBodyReply(`<Body_Update>\n${text}\n</Body_Update>`, { names: ['Kei'] })?.blocks[0].ops.length ?? 0;
  for (const text of ['Left arm (Rem): severe | bleeding', "Left arm (Emilia's): severe | bleeding", 'Character: Emilia\nLeft arm: severe | bleeding', 'Name: Rem\nHead: lost']) assert.equal(read(text), 0, text);
  for (const text of ['Left arm (Kei): severe | bleeding', 'Left arm (Dominant): severe | bleeding', 'Left arm (forearm): severe | bleeding', 'Character: Kei\nLeft arm: severe', 'Name: Rem\nHead: light\nCharacter: Kei\nLeft arm: severe']) assert.equal(read(text), 1, text);
});

test('A reply has one notice, for the worst of what is new in it', () => {
  const both = alerts([reply(0, 'Left arm: injured | bleeding', 'Right leg: severe | fracture | snapped')]);
  assert.deepEqual(stages(both), [[1, 2]]);
  assert.equal(both.get(1).text, 'You can feel your right leg starting to fail you.');
  // A small wound added to a fatal one is told for what it is.
  assert.deepEqual(stages(alerts([reply(0, 'Thorax: critical | bleeding'), reply(1, 'Left arm: injured | bleeding')])), [[1, 3], [2, 1]]);
});

test('Losing blood counts by itself, each level once, and getting it back is no news', () => {
  const blood = (index, amount, ...more) => reply(index, `Blood: ${amount}/5000`, ...more);
  assert.deepEqual(stages(alerts([blood(0, 4300), blood(1, 4200), blood(2, 4100), blood(3, 3400), blood(4, 2900), blood(5, 3300), blood(6, 5000)])), [[2, 1], [4, 2], [5, 3]]);
  assert.deepEqual(stages(alerts([blood(0, 2900, 'Left arm: injured | bleeding'), blood(1, 2700), blood(2, 2500, 'Left arm: injured | bleeding')])), [[1, 3]]);
  assert.equal(alerts([blood(0, 2900)]).get(1).text, 'Your heart stumbles, and every beat comes later than the last.');
  assert.deepEqual(stages(alerts([reply(0, 'Mana: 5/100', 'Stamina: 0/100')])), []);
});

test('The replies before a change of your own keep their notices', () => {
  const replies = [reply(0, 'Left arm: severe | bleeding | open'), reply(8, 'Right arm: injured | bleeding')].flat(), before = alerts([replies]);
  assert.deepEqual(stages(before), [[1, 2], [9, 1]]);
  const taken = { absorbed: replies.map(item => item.key), tail: { index: 8, keys: [replies[1].key] } }, now = projectBody(storedBody({}), replies);
  assert.deepEqual([...alerts([replies], { stored: now, ...taken })], [...before]);
});

test('The line fits the wound, names the part, and none comes twice in a row', () => {
  // The same wound, new again each time it had healed.
  const said = (line, count = 30) => [...alerts(every(count).map(n => reply(n, n % 2 ? `${line.split(':')[0]}: healthy` : line, 'Blood: 5000/5000'))).values()].map(item => item.text);
  const arm = said('Left arm: severe | bleeding | open');
  assert.deepEqual(arm.slice(0, 2), ['You can feel blood streaming out of your body.', 'You can feel your left arm starting to fail you.']);
  assert.ok(!arm.some(text => /poison|foul|breath|Bone/.test(text)), arm.join('\n'));
  assert.ok(said('Right leg: severe | fracture | snapped').includes('Bone grinds against bone every time you move your right leg.'));
  assert.ok(said('Thorax: severe | fracture | broken ribs').includes('Bone grinds against bone every time you breathe.'));
  assert.ok(said('Stomach: injured | poisoned | nightshade').includes('Something foul is spreading through your veins.'));
  assert.ok(!said('Left arm: critical | bleeding').some(text => /poison/.test(text)));
  assert.equal(alerts([reply(0, 'Right arm: injured | none | dislocated shoulder'), reply(1, 'Right arm: injured | bleeding | dislocated shoulder')]).get(1).text, 'You can feel your right arm trying to refuse your commands.');
  const all = [...alerts(every(8).map(n => reply(n, `Right arm: injured | ${n % 2 ? 'treated' : 'none'} | dislocated shoulder`, `Left lung: ${n % 2 ? 'healthy' : 'light'} | none | winded`))).values()].map(item => item.text);
  assert.ok(all.includes('Something in your shoulder isn’t sitting where it should.') || all.includes('Every breath comes a little shorter than the last.'), all.join('\n'));
  for (const line of ['Left arm: severe | bleeding', 'Thorax: critical | none', 'Head: critical | bleeding', 'Stomach: critical | poisoned']) { const texts = said(line); assert.ok(texts.length > 5 && texts.every((text, i) => text !== texts[i + 1]), line); }
  for (const list of Object.values(BODY_SAYINGS)) for (const [text] of list) assert.ok(!/[—"']/.test(text), text);
});

test('The notice names its stage, opens the Body State page and trusts no text', () => {
  assert.equal(renderBodyNotice(undefined), '');
  const html = renderBodyNotice({ stage: 2, text: '<b>x</b>' });
  assert.match(html, /class="radiance-body-notice is-2"/); assert.match(html, /data-nav="body">Check Body State\. You’re at risk of dying\./); assert.ok(!html.includes('<b>'));
// The slices that part when the signal slips are drawn from a copy of the line, which is trusted no more than the line.
  assert.match(html, /<p data-said="&lt;b&gt;x&lt;\/b&gt;">&lt;b&gt;x&lt;\/b&gt;<\/p>/);
  for (const stage of [1, 2, 3]) for (const part of ['screen', 'heart', 'head', 'wave']) assert.ok(renderBodyNotice({ stage, text: 'x' }).includes(`class="radiance-body-${part}"`), `${part} at ${stage}`);
});

test('The newest notice goes on beating while the body is in as bad a way as it says', () => {
  const beats = (...lines) => alerts(lines.map((line, index) => reply(index, ...[line].flat()))).beats, CUT = 'Left arm: severe | bleeding | open to the bone';
  assert.equal(alerts([]).beats, 0);
  assert.equal(beats(CUT), 1);
  assert.equal(beats(CUT, 'Right leg: light | none | bruised'), 1, 'a reply that says nothing of it');
  assert.equal(beats(CUT, 'Left arm: severe | bandaged, treated | stitched'), 0, 'looked after');
  assert.equal(beats(CUT, 'Left arm: injured | none | closing'), 0, 'not as grave any more');
  assert.equal(beats(CUT, 'Thorax: critical | bleeding | run through'), 2, 'only the newest');
  assert.equal(beats(CUT, 'Thorax: critical | bleeding | run through', 'Thorax: healthy'), 0, 'no older one starts again');
  assert.equal(beats('Thorax: critical | bleeding | run through', 'Thorax: critical | bandaged, treated | packed'), 1, 'it can still kill');
  // Lost blood counts by itself, until it is back.
  assert.equal(beats('Blood: 3300/5000'), 1);
  assert.equal(beats('Blood: 3300/5000', 'Blood: 5000/5000'), 0);
  // The loss of a part never heals: told once, its heart goes on only for what is wrong with it.
  for (const line of ['Left arm: lost | none | gone at the elbow', 'Left eye: lost | none | blind']) assert.equal(beats(line), 0, line);
  assert.equal(beats('Left arm: lost | bleeding | gone at the elbow'), 1);
  assert.equal(beats('Left arm: lost | bleeding | gone at the elbow', 'Left arm: lost | bandaged | the stump is bound'), 0);
  // What was wrong before the story is none of its business, and a wound healed by hand is healed.
  const stored = storedBody({ 'bodyState.regions': [{ id: 'right_leg', severity: 'critical', conditions: ['bleeding'], note: '', treatment: '' }] });
  assert.equal(alerts([reply(0, CUT), reply(1, 'Left arm: healthy')], { stored }).beats, 0);
});
