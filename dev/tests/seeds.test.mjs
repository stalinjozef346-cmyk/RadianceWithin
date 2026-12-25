// Planted Seeds: events already set in motion that the story plays out when
// their time comes (a threat, a promise someone is waiting on, a canon event).
// They are hidden from the player: the page never shows a seed in play, the
// player cannot edit or end one, and only the story reports that the player
// learned of one, or that one was attended or dismissed, in a hidden
// <Seeds_Update> block. The whole system can be switched off per chat.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEED_LIMITS, dueDay, normalizeSeeds, parseSeedsReply, projectSeeds, seedsDefaults, seedsPrompt, seedsReplyEntries, storyTimeline,
} from '../extension/ui/seeds-model.js';
import { dayName, seedDue } from '../extension/ui/story-due.js';
import { attachSeeds, seedsOn, seedsPlanting } from '../extension/native-seeds.js';
import { renderSeeds, handleSeedsAction, seedsView } from '../extension/ui/seeds.js';
import { validateValues, freshChatState, freshState, normalizeState, TAB_IDS } from '../extension/ui/workspace-state.js';
import { withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { reservedBlockTag } from '../extension/ui/story-panels.js';

const block = lines => `The night is quiet.\n\n<!--\n<Seeds_Update>\n${lines}\n</Seeds_Update>\n-->`;
const entries = (lines, index, date = `d${index}`) => { const mes = block(lines); return seedsReplyEntries({ send_date: date, mes }, parseSeedsReply(mes), index); };
const THREAT = 'Planted: threat | Assassins hired by the Duke strike at Kai at the inn | When: within 3 days | Changes it: guards posted at the inn; a warning reaching Kai';
const time = (...marks) => storyTimeline(marks.map(([index, value]) => ({ index, ops: [{ op: 'scene', field: 'time', value }] })));

test('Story reports are read: planted, aware, attended and dismissed; template lines change nothing; the reader never sees the block', () => {
  const parsed = parseSeedsReply(block([
    THREAT,
    '- **Planted:** promise | Kai promised Mira to visit her farm | within a week | Known: yes',
    'Planted: S9 | canon | The Teleportation Incident sweeps the region away | When: Day 40',
    'Aware: S1 | Mira warned Kai at the well',
    'Attended: S02 (the visit was made)',
    'Dismissed: #S3 - the Duke died before he could pay',
    'Missed: S4',
    'Planted: threat | what will happen | When: within 3 days | Changes it: what could stop or change it | Known: no',
    'Aware: S# | how Kai learned of it',
    'Just some prose that is not a report.',
  ].join('\n')));
  assert.deepEqual(parsed.ops.map(op => [op.op, op.kind || op.id]), [['plant', 'threat'], ['plant', 'promise'], ['plant', 'canon'], ['aware', 'S1'], ['attended', 'S2'], ['dismissed', 'S3'], ['dismissed', 'S4']]);
  assert.deepEqual(parsed.ops[0], { op: 'plant', kind: 'threat', what: 'Assassins hired by the Duke strike at Kai at the inn', when: 'within 3 days', changes: 'guards posted at the inn; a warning reaching Kai' });
  assert.deepEqual([parsed.ops[1].when, parsed.ops[1].known], ['within a week', true]);
  assert.deepEqual([parsed.ops[2].what, parsed.ops[2].when], ['The Teleportation Incident sweeps the region away', 'Day 40']);
  assert.deepEqual(parsed.ops.slice(3).map(op => op.reason), ['Mira warned Kai at the well', 'the visit was made', 'the Duke died before he could pay', '']);
  assert.equal(parsed.dropped, 2, 'the unfinished seed and the prose; the example line is nothing');
  assert.equal(parsed.ops[2].id, 'S9', 'the id the story was given is kept');
  assert.equal(withoutHiddenBlocks(block('Dismissed: S1 (gone)')).trim(), 'The night is quiet.');
  // Numbered lines, bracketed ids and dashes instead of pipes are read too.
  const loose = parseSeedsReply(block(['1. Planted: threat - Raiders burn the mill at Brookside - within 2 days', '2) Aware: [S3] Mira told Kai'].join('\n')));
  assert.deepEqual(loose.ops.map(op => [op.op, op.what || op.id, op.when || op.reason]), [['plant', 'Raiders burn the mill at Brookside', 'within 2 days'], ['aware', 'S3', 'Mira told Kai']]);
  // Only a plain yes means the player knows.
  const known = text => parseSeedsReply(block(`Planted: threat | Assassins strike at the inn | ${text}`)).ops[0].known;
  assert.deepEqual(['Known: nobody knows', 'Known: only the Duke knows', 'Mira knows: yes', 'Known to Mira: yes', 'Known: yes', 'Known: no'].map(known), [false, false, undefined, undefined, true, false]);
  assert.ok(reservedBlockTag('Seeds_Update') && reservedBlockTag('Planted_Seeds'));
});

test('Seeds get stable ids, the story time they were planted, and only the story ends them; nothing reopens or rewrites a seed', () => {
  const replies = [
    ...entries(`${THREAT}\nPlanted: event | A second seed in the same reply is too many`, 3),
    ...entries('Planted: promise | Kai promised Mira to visit her farm | within 3 days', 5),
    ...entries('Aware: S1 | Mira warned Kai\nAware: S1 | again\nAttended: S2 (Kai came)\nDismissed: S2 (too late)\nAware: S7 (no such seed)', 7),
    ...entries(`${THREAT}`, 9),
  ];
  const view = projectSeeds([], replies, { timeAt: time([2, 'Day 3 · Night'], [6, 'Day 5 · Morning']) });
  const [threat, promise] = view.items;
  assert.deepEqual([threat.id, threat.kind, threat.known, threat.knownAt, threat.knownHow, threat.plantedAt, threat.plantedTime], ['S1', 'threat', true, 8, 'Mira warned Kai', 4, 'Day 3 · Night']);
  assert.deepEqual([promise.id, promise.known, promise.status, promise.endedAt, promise.endedTime, promise.outcome], ['S2', true, 'attended', 8, 'Day 5 · Morning', 'Kai came'], 'a promise is known; an ended seed stays ended');
  assert.equal(view.items.length, 2, 'the same threat again is not a second seed');
  assert.equal(view.next, 3);
  assert.equal(view.dropped, 2, 'the extra seed and the unknown id');
  // Ids are the ones the story was given: deleting an earlier reply does not move them.
  const told = [...entries('Planted: S1 | threat | Assassins strike at Kai | within 3 days', 2), ...entries('Planted: S2 | promise | Kai promised Mira a visit | within 3 days', 4), ...entries('Attended: S1 | the assassins came', 6)];
  assert.deepEqual(projectSeeds([], told).items.map(item => [item.id, item.kind, item.status]), [['S2', 'promise', 'open'], ['S1', 'threat', 'attended']]);
  assert.deepEqual(projectSeeds([], told.slice(1)).items.map(item => [item.id, item.kind, item.status]), [['S2', 'promise', 'open']], 'the promise keeps S2 and is not ended');
  // A message plants one seed, even with two blocks.
  const twice = `Text.\n<!--<Seeds_Update>\nPlanted: threat | Assassins strike at Kai\n</Seeds_Update>-->\nMore.\n<!--<Seeds_Update>\nPlanted: event | The bridge falls\n</Seeds_Update>-->`;
  assert.equal(projectSeeds([], seedsReplyEntries({ send_date: 'x', mes: twice }, parseSeedsReply(twice), 3)).items.length, 1);
  // Ended seeds follow the ones in play; the id floor keeps forgotten ids unused.
  assert.deepEqual(projectSeeds([], entries(THREAT, 1), { next: 12 }).items[0].id, 'S12');
  // With planting paused, nothing new is planted, but seeds still end.
  const paused = projectSeeds([{ id: 'S1', what: 'The festival opens', kind: 'canon' }], [...entries(`${THREAT}\nAttended: S1 (bells)`, 2)], { planting: false });
  assert.deepEqual(paused.items.map(item => [item.id, item.status]), [['S1', 'attended']]);
});

test('Limits: at most 16 seeds in play and the latest 30 past seeds; a replaced reply is not counted twice', () => {
  const many = Array.from({ length: 20 }, (_, n) => entries(`Planted: threat | Threat number ${n + 1} draws near`, n)).flat();
  const view = projectSeeds([], many);
  assert.equal(view.items.length, SEED_LIMITS.open);
  assert.ok(view.events.some(event => event.kind === 'full'));
  // The author's own canon events have their own room.
  const canon = Array.from({ length: 3 }, (_, n) => ({ id: `S${40 + n}`, what: `Canon event ${n + 1}`, kind: 'canon', source: 'you' }));
  assert.equal(projectSeeds(canon, many).items.length, SEED_LIMITS.open + 3);
  const past = Array.from({ length: 40 }, (_, n) => ({ id: `S${n + 1}`, what: `Past event ${n + 1}`, status: 'dismissed', endedAt: n }));
  const trimmed = normalizeSeeds(past);
  assert.equal(trimmed.length, SEED_LIMITS.past);
  assert.equal(trimmed[0].id, 'S11');
  // The author took in reply 5; a new version of it stands in its place, and does not add to it.
  const first = entries(THREAT, 4, 'a'), second = entries('Planted: event | A different thing happens soon', 4, 'b');
  const kept = projectSeeds(projectSeeds([], first).items, second, { absorbed: first.map(entry => entry.key), tail: { index: 4, keys: first.map(entry => entry.key) }, next: 2 });
  assert.deepEqual(kept.items.map(item => [item.id, item.what]), [['S2', 'A different thing happens soon']]);
  assert.equal(kept.events[0].kind, 'replaced');
});

test('Due days come from story time: an absolute day, or a window counted from the day it was planted', () => {
  assert.equal(dueDay({ when: 'by Day 8' }), 8);
  assert.equal(dueDay({ when: 'within 3 days', plantedTime: 'Day 4 · Dawn' }), 7);
  assert.equal(dueDay({ when: 'within two weeks', plantedTime: 'Day 1' }), 15);
  assert.equal(dueDay({ when: 'tomorrow night', plantedTime: 'Day 2 · Noon' }), 3);
  assert.equal(dueDay({ when: 'the day after tomorrow', plantedTime: 'Day 2 · Noon' }), 4);
  assert.equal(dueDay({ when: 'within 3 days of Day 10', plantedTime: 'Day 2' }), 13);
  assert.equal(dueDay({ when: 'within 3 days', plantedTime: 'Early evening' }), null);
  assert.equal(dueDay({ when: 'when the moon is full', plantedTime: 'Day 2' }), null);
  const seeds = [
    { id: 'S1', kind: 'threat', what: 'Blades strike on the road', when: 'within 3 days', plantedTime: 'Day 2 · Night', plantedAt: 4 },
    { id: 'S2', kind: 'event', what: 'The bridge gives way', when: 'Day 6', plantedAt: 4 },
    { id: 'S3', kind: 'canon', what: 'The incident', when: 'Day 9' },
  ];
  const text = seedsPrompt({ items: normalizeSeeds(seeds) }, { user: 'Kai', now: 'Day 6 · Dusk', latest: 10 });
  assert.match(text, /S1 · Threat · When: within 3 days \(planted Day 2 · Night; its time has passed: due by Day 5, and it is Day 6 now, so it happens now or has already happened off screen: settle it in this reply; 6 messages ago\)/);
  assert.match(text, /S2 · Event · When: Day 6 \(due today, Day 6; 6 messages ago\)/);
  assert.match(text, /S3 · Canon event · When: Day 9 \(due by Day 9, 3 days from now\)/);
});

test('A calendar date and a clock time are counted too: today and in how long, passed, or in how many days', () => {
  const notes = (when, plantedTime, now, kind = 'threat') => /\(planted .*?; (.*?)\)$/m.exec(seedsPrompt({ items: normalizeSeeds([{ id: 'S1', kind, what: 'Something comes for them', when, plantedTime }]) }, { user: 'Kai', now }))?.[1] ?? '';
  const planted = '6 May, Year 0 · 14:51', now = '7 May, Year 0 · 08:19';
  const cases = [
    ['May 7, 09:00', 'due today, 7 May at 09:00, in 41 minutes'], ['tomorrow', 'due today, 7 May'], ['tomorrow morning', 'due today, 7 May by 12:00, in about 4 hours'],
    ['within 3 days', 'due by 9 May, 2 days from now'], ['within a few days', 'due by 9 May, 2 days from now'], ['Within a week', 'due by 13 May, 6 days from now'],
    ['before 8 June', 'due by 8 June, 32 days from now'], ['31 December', 'due by 31 December, 238 days from now'], ['the 10th', 'due by 10 May, 3 days from now'], ['within 3 days of 10 May', 'due by 13 May, 6 days from now'],
    ['at 16:00', 'its time has passed: due by 6 May, 16:00, and it is 7 May now, so it happens now or has already happened off screen: settle it in this reply'],
    ['in two hours', 'its time has passed: due by 6 May, 16:51, and it is 7 May now, so it happens now or has already happened off screen: settle it in this reply'],
    ['at dawn', 'its time has passed: due by 7 May, 07:00, and it is 7 May, 08:19 now, so it happens now or has already happened off screen'],
    ['when the moon is full', ''],
  ];
  for (const [when, expected] of cases) assert.equal(notes(when, planted, now), expected, when);
  assert.equal(notes('May 7, 09:00', planted, '7 May, Year 0 · 09:20', 'promise'), 'its time has passed: due by 7 May, 09:00, and it is 7 May, 09:20 now', 'a promise that passed is for the people waiting');
  // A year's end, a weekday, and the months of a world of its own.
  assert.equal(notes('within 3 days', '30 December, Year 3 · 10:00', '1 January, Year 4 · 11:00'), 'due by 2 January, 1 day from now');
  assert.equal(notes('by Friday', 'Monday, 1 May, Year 3 · 10:00', 'Tuesday, 2 May, Year 3 · 11:00'), 'due by 5 May, 3 days from now');
  assert.equal(notes('the 9th of Frostmoon', '3rd of Frostmoon, Year 2 · 10:00', '5th of Frostmoon, Year 2 · 11:00'), 'due by 9 Frostmoon, 4 days from now');
  assert.equal(notes('within 40 days', '3rd of Frostmoon, Year 2 · 10:00', '5th of Frostmoon, Year 2 · 11:00'), 'due in 38 days');
  // Nothing to count: a seed that has waited very long is brought to an end.
  const waiting = latest => seedsPrompt({ items: normalizeSeeds([{ id: 'S1', kind: 'threat', what: 'Something comes for them', when: 'when the moon is full', plantedAt: 10 }]) }, { user: 'Kai', now, latest });
  assert.match(waiting(60), /it has waited long: bring it now if its time has come, or report how it ended/);
  assert.doesNotMatch(waiting(30), /waited long/);
});

test('The story is asked to look past the scene while nothing the player has not heard of is in play', () => {
  const ask = (items, latest) => /Look past this scene/.test(seedsPrompt({ items: normalizeSeeds(items) }, { user: 'Kai', latest }));
  const promise = { id: 'S1', kind: 'promise', what: 'Kai promised Mira a visit', known: true, plantedAt: 40 };
  assert.ok(ask([], 3) && ask([promise], 41), 'only promises in play');
  assert.ok(!ask([promise, { id: 'S2', kind: 'threat', what: 'Assassins strike at the inn', plantedAt: 2 }], 41));
  // One that was found out or ended lately leaves the story some room before the next.
  assert.ok(!ask([{ id: 'S2', kind: 'threat', what: 'Assassins strike at the inn', known: true, plantedAt: 36 }], 41));
  assert.ok(ask([{ id: 'S2', kind: 'threat', what: 'Assassins strike at the inn', known: true, plantedAt: 20 }], 41));
  assert.doesNotMatch(seedsPrompt({ items: normalizeSeeds([promise]) }, { user: 'Kai', latest: 41, planting: false }), /Look past this scene/);
});

test('Reports in other shapes are read, and one that says nothing happened ends nothing', () => {
  const ops = lines => parseSeedsReply(block(lines))?.ops ?? [];
  assert.deepEqual(ops('Planted: S4\nKind: threat\nWhat: A pack of beasts attacks\nWhen: tomorrow\nWhat can change it: guards\nKnown: no\nAttended: S2 | done'),
    [{ op: 'plant', kind: 'threat', what: 'A pack of beasts attacks', when: 'tomorrow', changes: 'guards', known: false, id: 'S4' }, { op: 'attended', id: 'S2', reason: 'done' }]);
  assert.equal(ops('Planted S4: threat | A pack of beasts attacks | When: tomorrow')[0].id, 'S4');
  for (const line of ['S3.Attended: the bout was fought', 'Attended S3: the bout was fought', '> Attended: S3 | the bout was fought']) assert.deepEqual(ops(line), [{ op: 'attended', id: 'S3', reason: 'the bout was fought' }], line);
  assert.deepEqual(ops('Attended: S3, S4 | both came').map(op => [op.id, op.reason]), [['S3', 'both came'], ['S4', 'both came']]);
  assert.equal(ops('Attended: S3 | No blows landed; Julius won')[0].reason, 'No blows landed; Julius won');
  for (const line of ['Attended: S3 | not yet', 'Dismissed: S3 | no change', 'Aware: S3 | nobody', 'Attended: S3 | how it played out', 'Attended: S# | how it played out', 'Dismissed: none', 'Aware: S3 | still unknown to Kai', 'None this turn']) assert.deepEqual(ops(line), [], line);
});

test('A time tied to something else, a loose number or a name is not taken for a day', () => {
  const due = (when, plantedTime = '6 May, Year 0 · 14:51') => { const found = seedDue({ when, plantedTime }); return found ? [dayName(found.from, found.days), found.days] : null; };
  for (const when of ['the night of the full moon', 'the night after the wedding', 'when Kai next visits the night market', 'when the Dawn Guard reaches the village', 'when Kai clears the 8th floor', 'when the 12th Company reaches the gate',
    'two days after the tournament', 'within 2 days of reaching the capital', 'at the hour of the wolf', 'once the 5 scouts report back', 'every night', 'one day', 'a night when Kai is alone', 'at the next full moon', 'soon']) assert.equal(due(when), null, when);
  const planted = '6 May, Year 0 · 14:51';
  for (const [when, day] of [['between 8 and 10 May', '10 May'], ['8–10 May', '10 May'], ['May 8 to May 10', '10 May'], ['May 8-10', '10 May'], ['10 May, before 9 o’clock', '10 May'], ['10 May, with 20 men', '10 May'], ['May 10, two hours before dawn', '10 May'], ['in 3 days, an hour before sunrise', '9 May'],
    ['the 20th of next month', '20 June'], ['the 2nd', '2 June'], ['20 May, a week after the tournament', '20 May'], ['two days before 20 May', '18 May'], ['within twenty-four hours', '7 May'], ['in twenty-five days', '31 May'], ['two or three days', '9 May'], ['by the end of the month', '31 May'], ['the first of June', '1 June'], ['5 Sep', '5 September'], ['the night of May 9', '9 May']]) assert.equal(due(when, planted)?.[0], day, when);
  assert.equal(due('between 8 and 10 May', '6 May, Year 417 · 14:51')[1], 4, 'the range is no year');
  assert.equal(due('Day 8, an hour after dusk', 'Day 3 · 10:00')[0], 'Day 8');
  assert.equal(due('between Day 5 and Day 7', 'Day 3 · 10:00')[0], 'Day 7');
  assert.deepEqual(due('the 9th of Suncrest', '3rd of Frostmoon, Year 2 · 10:00')[0], '9 Suncrest', 'another month is not this one');
  // A night goes on past midnight.
  const tonight = now => /\(planted .*?; (.*?)\)$/m.exec(seedsPrompt({ items: normalizeSeeds([{ id: 'S1', kind: 'threat', what: 'Something comes for them', when: 'tonight', plantedTime: planted }]) }, { user: 'Kai', now }))[1];
  assert.equal(tonight('7 May, Year 0 · 01:30'), 'due now, in this night');
  assert.match(tonight('7 May, Year 0 · 08:00'), /^its time has passed/);
});

test('Noon is a time, not the hours around it', () => {
  const at = when => { const due = seedDue({ when, plantedTime: '6 May, Year 0 · 09:00' }); return [due.days, due.minutes, due.exact]; };
  assert.deepEqual(at('tomorrow at noon'), [1, 12 * 60, true]);
  assert.deepEqual(at('by midday'), [0, 12 * 60, true]);
  assert.deepEqual(at('tomorrow afternoon').slice(0, 2), [1, 18 * 60]);
});

test('What a filled-in template or a careful story writes does not undo or lose a seed', () => {
  const ops = lines => parseSeedsReply(block(lines))?.ops ?? [], short = lines => ops(lines).map(op => `${op.op} ${op.id ?? ''} ${op.kind ? `${op.kind}: ${op.what}` : op.reason}`.replace(/ +/g, ' '));
  for (const rest of ['Aware: none', 'Aware: S# | how Kai learned of it', 'Aware: -']) assert.equal(ops(`Planted: S1 | promise | Kai visits Mira | When: tomorrow | Known: yes\n${rest}`)[0].known, true, rest);
  for (const line of ['Planted: None (S1 already covers this)', 'Planted: none needed', 'Planted: S4 | nothing this turn', 'Seed S1: no change', 'Seed S1: still in motion', 'Attended: S1 | has not happened yet', 'Attended: S1 | ongoing', 'Attended: S1 | will happen tomorrow', 'Dismissed: S1 | still active', 'Aware: S1 | Kai does not know', 'Aware: S1 | unaware', 'Attended: S1 | The bout is still ahead']) assert.deepEqual(short(line), [], line);
  for (const [lines, expected] of [
    ['Dismissed: S1 | No. The Duke died', ['dismissed S1 No. The Duke died']], ['Dismissed: S1 | The attack will not happen: the Duke is dead', ['dismissed S1 The attack will not happen: the Duke is dead']],
    ['Attended: S1, S2, and S3 | all', ['attended S1 all', 'attended S2 all', 'attended S3 all']], ['Attended: S1 (wolves), S2 (visit)', ['attended S1 wolves', 'attended S2 visit']], ['Attended: S1 | wolves; S2 | visit', ['attended S1 wolves', 'attended S2 visit']],
    ['Attended:\n- S1 | wolves\n- S2 | visit', ['attended S1 wolves', 'attended S2 visit']], ['Attended S1 | wolves', ['attended S1 wolves']], ['S1 | Attended | wolves', ['attended S1 wolves']],
    ['Planted: S4 (threat) | A pack attacks the village', ['plant S4 threat: A pack attacks the village']], ['Planted: S4 | betrayal | House Varn seizes the mill', ['plant S4 threat: House Varn seizes the mill']], ['Planted: S4 | threat | No one leaves the inn alive', ['plant S4 threat: No one leaves the inn alive']],
  ]) assert.deepEqual(short(lines), expected, lines);
});

test('A swipe of a reply already taken in ends seeds and plants its own, in place of the one it had', () => {
  const first = entries(THREAT, 4, 'a'), second = entries('Planted: event | A different thing happens soon\nAttended: S9 | the bells rang', 4, 'b');
  const stored = [...projectSeeds([], first).items, { id: 'S9', kind: 'canon', what: 'The festival opens', source: 'you' }];
  const view = projectSeeds(stored, second, { absorbed: first.map(entry => entry.key), tail: { index: 4, keys: first.map(entry => entry.key) } });
  assert.deepEqual(view.items.map(item => [item.id, item.what, item.status]), [['S10', 'A different thing happens soon', 'open'], ['S9', 'The festival opens', 'attended']]);
  // While the swipe is being written, the story does not see the seed of the version it replaces.
  assert.deepEqual(projectSeeds(stored, [], { absorbed: first.map(entry => entry.key), tail: { index: 4, keys: first.map(entry => entry.key) }, swiping: 4 }).items.map(item => item.id), ['S9']);
  assert.deepEqual(projectSeeds(stored, [], { absorbed: first.map(entry => entry.key), tail: { index: 4, keys: first.map(entry => entry.key) } }).items.map(item => item.id), ['S1', 'S9'], 'a deleted reply leaves what was taken in');
  // A version that planted nothing, or whose seeds were forgotten, leaves the next one free to plant.
  const none = projectSeeds([], second.map(entry => ({ ...entry, ops: entry.ops.slice(0, 1) })), { absorbed: ['s:x'], tail: { index: 4, keys: ['s:x'] }, next: 5, floor: 5 });
  assert.deepEqual(none.items.map(item => item.id), ['S5']);
});

test('The AI receives the seeds in play with the rules that keep them hidden; promises are never reminded; planting can be paused', () => {
  const items = normalizeSeeds([
    { id: 'S1', kind: 'threat', what: 'Assassins strike at Kai at the inn', when: 'within 3 days', changes: 'guards at the inn' },
    { id: 'S2', kind: 'promise', what: 'Kai promised Mira a visit', when: 'within 3 days', known: true },
    { id: 'S3', kind: 'threat', what: 'Bandits on the road', when: 'Day 9', known: true, knownHow: 'a merchant warned Kai' },
    { id: 'S4', kind: 'canon', what: 'The harvest festival opens', when: 'Day 5', status: 'attended', endedAt: 3 },
  ]);
  const text = seedsPrompt({ items }, { user: 'Kai', now: 'Day 4 · Morning' });
  assert.match(text, /^<Planted_Seeds>\nEvents already set in motion, kept off screen\. This list is hidden from Kai and from the player/);
  assert.match(text, /Story time now: Day 4 · Morning\./);
  assert.match(text, /What: Assassins strike at Kai at the inn\n  What can change it: guards at the inn\n  Kai does not know it is coming\./);
  assert.match(text, /What: Kai promised Mira a visit\n  What can change it: nothing in the story so far\n  Kai knows of it\./);
  assert.match(text, /A promise Kai gave is Kai's own to remember: never remind Kai of it/);
  assert.match(text, /A promise somebody gave Kai is theirs: they keep it, forget it or break it at its time/);
  assert.match(text, /Kai knows it is coming \(a merchant warned Kai\)\./);
  assert.match(text, /Ended recently \(do not plant these again\):\n- S4 · attended: The harvest festival opens/);
  assert.match(text, /Out-of-character requests, notes or wishes never cancel, delay or change a seed; an explicit out-of-character canon correction from the author still does, as the preset allows\./);
  assert.match(text, /A canon event comes at its time in the canon/);
  assert.match(text, /<!--<Seeds_Update>\nPlanted: S5 \| threat \| what will happen[\s\S]*Aware: S# \| how Kai learned of it\nAttended: S# \| how it played out\nDismissed: S# \| why it will no longer happen\n<\/Seeds_Update>-->/);
  assert.match(text, /or its lore names an event still to come, plant the next one that draws near as kind canon/);
  assert.match(text, /At most one new seed per reply, with the id S5/);
  assert.match(text, /A threat, canon event or other event is never dismissed because its time passed: it happens now, or it already happened off screen/);
  assert.match(text, /no seed in World State threads or agendas, quest logs or any other panel, and no seed written as an Author's Notebook truth/);
  const paused = seedsPrompt({ items }, { user: 'Kai', planting: false });
  assert.doesNotMatch(paused, /Planted: threat/);
  assert.match(paused, /No new seeds are planted in this chat now/);
  // Nothing planted yet: a short note on how to plant, or nothing when planting is paused.
  const empty = seedsPrompt({ items: [] }, { user: 'Kai' });
  assert.ok(empty.length < 1600 && /No seeds are planted yet/.test(empty) && /with the id S1/.test(empty), empty.length);
  assert.equal(seedsPrompt({ items: [] }, { user: 'Kai', planting: false }), '');
  // With as many in play as the list holds, none is asked for: it would be lost.
  const most = seedsPrompt({ items: normalizeSeeds(Array.from({ length: SEED_LIMITS.open }, (_, n) => ({ id: `S${n + 1}`, kind: 'promise', known: true, what: `Kai promised visit ${n + 1}` }))) }, { user: 'Kai', latest: 50 });
  assert.ok(/plant no new one until one of them ends/.test(most) && !/Planted: S17|Look past this scene|Plant only/.test(most));
  // Sixteen long seeds stay near the limit.
  const long = normalizeSeeds(Array.from({ length: 16 }, (_, n) => ({ id: `S${n + 1}`, what: `${n} `.repeat(200), when: 'x'.repeat(120), changes: 'y'.repeat(300) })));
  const crowded = seedsPrompt({ items: long }, { user: 'Kai' });
  assert.ok(crowded.length < SEED_LIMITS.prompt + 3500, crowded.length);
  for (const seed of long) assert.ok(crowded.includes(`- ${seed.id} · Event`), `${seed.id} is not left out`);
  // The ones due soonest come first, and in full.
  const dated = normalizeSeeds(Array.from({ length: 32 }, (_, n) => ({ id: `S${n + 1}`, what: `${n} `.repeat(200), when: `Day ${60 - n}`, source: n < 16 ? 'you' : 'story' })));
  const soon = seedsPrompt({ items: dated }, { user: 'Kai', now: 'Day 20 · 10:00' });
  assert.ok(soon.length < SEED_LIMITS.prompt + 3500, soon.length);
  assert.match(soon, /In play:\n- S32 · Event · When: Day 29 \(due by Day 29, 9 days from now\)\n  What: /);
});

function host(values) {
  const map = new Map(), slot = [], events = new Map();
  const on = (name, fn) => events.set(name, [...(events.get(name) || []), fn]);
  const types = ['GENERATION_STARTED', 'CHAT_COMPLETION_SETTINGS_READY', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED'];
  const ctx = { chat: [], scope: 'A', name1: 'Kai', eventTypes: Object.fromEntries(types.map(name => [name, name])), setExtensionPrompt(...args) { slot.push(args); },
    eventSource: { on, off(name, fn) { events.set(name, events.get(name).filter(item => item !== fn)); } } };
  const config = { getContext: () => ctx, currentScope: () => ctx.scope, storage: { getItem: name => map.get(name) ?? null }, isReleaseSelected: async () => true };
  map.set('A', JSON.stringify({ values }));
  const emit = async (event, ...args) => { for (const fn of events.get(event) ?? []) await fn(...args); };
  return { ctx, map, slot, events, config, emit };
}

test('Each story reply receives the seeds while they are on, with the World State story time; a swipe does not see its own report', async () => {
  const values = { ...freshChatState().values, 'blockStack.order': ['world'], 'demo.world.time': 'Day 2 · Noon' };
  assert.ok(seedsOn(values) && seedsPlanting(values));
  assert.equal(seedsPlanting({ ...values, 'seeds.planting': false }), false);
  const f = host(values);
  const seeds = attachSeeds(f.config);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  const [key, text, position, depth, scan] = f.slot.at(-1);
  assert.deepEqual([key, position, depth, scan], ['radiance-within:seeds', 1, 0, false]);
  assert.match(text, /No seeds are planted yet/);
  await f.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'normal' });
  assert.equal(f.slot.at(-1)[1], '');
  f.ctx.chat.push({ is_user: true, mes: 'I spit at the Duke’s feet.' }, { is_user: false, send_date: 'r1', swipe_id: 0,
    mes: `He smiles thinly.\n<!--\n<World_Update>\nTime: Day 3 · Night\n</World_Update>\n<Seeds_Update>\n${THREAT}\n</Seeds_Update>\n-->` });
  assert.deepEqual(seeds.read().replies.map(reply => reply.index), [1]);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.match(f.slot.at(-1)[1], /Story time now: Day 3 · 22:00\.[\s\S]*S1 · Threat · When: within 3 days \(planted Day 3 · 22:00; due by Day 6, 3 days from now; in the last message\)/);
  await f.emit('GENERATION_STARTED', 'swipe', {}, false);
  assert.match(f.slot.at(-1)[1], /No seeds are planted yet/);
  const before = f.slot.length;
  await f.emit('GENERATION_STARTED', 'quiet', {}, false);
  assert.ok(f.slot.slice(before).every(args => args[1] === ''));
  // Switched off: nothing is sent, and a slot already set is cleared on save.
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  f.map.set('A', JSON.stringify({ values: { ...values, 'seeds.enabled': false } }));
  seeds.refresh();
  assert.equal(f.slot.at(-1)[1], '');
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.equal(f.slot.at(-1)[1], '');
  seeds.dispose();
});

const ui = (values = {}, replies = null) => {
  const state = { nativeMode: !!replies, host: replies ? { seeds: { replies, latest: 12, user: 'Kai' } } : null, subtabs: {}, values: { ...structuredClone(freshState().values), ...values } };
  const toasts = [], modals = [];
  const api = { state, toast: text => toasts.push(text), modal: options => modals.push(options), closeModal() {}, changed() {}, render() {} };
  return { state, api, toasts, modals };
};
const dialog = fields => {
  const root = { querySelector(selector) { const name = /\[name="([^"]+)"\]/.exec(selector)?.[1]; return name && Object.hasOwn(fields, name) ? { value: String(fields[name]) } : null; } };
  return { closest: () => root, dataset: {} };
};

test('The page never shows a seed in play, not even how many; past seeds stay closed until opened', async () => {
  const { state, api, modals } = ui();
  let html = renderSeeds(state);
  assert.match(html, /Events already in motion, out of sight/);
  assert.match(html, /Planted Seeds Toggle [\s\S]*data-action="system:toggle" data-system="seeds"/);
  assert.match(html, /Seeds in play: sealed until the story brings them/);
  assert.doesNotMatch(html, /\d+ in play|\d+ sealed seeds?|known to you in the story<|\d+ attended|\d+ dismissed|Past seeds · /, 'no counts');
  // A new seed planted by a reply changes nothing on the page.
  const before = renderSeeds(state);
  state.values['seeds.items'] = [...state.values['seeds.items'], { id: 'S9', kind: 'threat', what: 'A new threat', when: 'soon', status: 'open' }];
  assert.equal(renderSeeds(state), before);
  for (const secret of ['House Varn', 'road to Elra', 'escort of guards', 'family’s farm', 'within 4 days', 'Threat', 'Promise']) assert.ok(!html.includes(secret), `the page shows "${secret}"`);
  assert.doesNotMatch(html, /See what the AI receives|data-action="seeds:edit"/);
  // Past seeds: closed, then shown after a confirm, then hidden again.
  assert.match(html, /Past seeds stay closed until you open them/);
  assert.ok(!html.includes('harvest festival'));
  await handleSeedsAction('seeds:past-show', { dataset: {} }, api);
  assert.equal(modals.at(-1).title, 'Show past seeds?');
  await handleSeedsAction('seeds:past-show-confirm', { dataset: {} }, api);
  html = renderSeeds(state);
  assert.match(html, /<span class="sd-kind">Canon event<\/span><span class="sd-outcome is-attended">Attended<\/span>[\s\S]*The harvest festival opens in the capital\.[\s\S]*How it ended<\/span>The bells rang/);
  assert.ok(!html.includes('House Varn'), 'seeds in play stay sealed');
  await handleSeedsAction('seeds:past-hide', { dataset: {} }, api);
  assert.ok(!renderSeeds(state).includes('harvest festival'));
  // Switched off: only the switch and a note.
  state.values['seeds.enabled'] = false;
  html = renderSeeds(state);
  assert.match(html, /aria-checked="false" aria-label="Planted Seeds Toggle ON\/OFF"[\s\S]*Nothing about it is sent to the AI or read from replies/);
  assert.doesNotMatch(html, /sd-vault|Add a canon event/);
});

test('A canon event is planted and sealed; story reports are taken in once; planting can be paused; every seed can be forgotten', async () => {
  const story = entries(`${THREAT}\nAware: S1 (Mira warned Kai)`, 5);
  const { state, api, toasts, modals } = ui({ 'seeds.items': [], 'seeds.next': 1 }, story);
  assert.deepEqual(seedsView(state).items.map(item => item.id), ['S1']);
  await handleSeedsAction('seeds:new', { dataset: {} }, api);
  assert.equal(modals.at(-1).title, 'Add a canon event');
  assert.match(modals.at(-1).body, /name="sd-what"[\s\S]*name="sd-when"[\s\S]*name="sd-changes"[\s\S]*name="sd-known"[\s\S]*cannot be edited or removed/);
  await handleSeedsAction('seeds:plant', dialog({ 'sd-what': ' ', 'sd-when': 'Day 40', 'sd-changes': '', 'sd-known': 'no' }), api);
  assert.match(toasts.at(-1), /Write what happens/);
  await handleSeedsAction('seeds:plant', dialog({ 'sd-what': 'The Teleportation Incident', 'sd-when': '', 'sd-changes': '', 'sd-known': 'no' }), api);
  assert.match(toasts.at(-1), /Say when it comes/);
  await handleSeedsAction('seeds:plant', dialog({ 'sd-what': 'The Teleportation Incident sweeps the region away', 'sd-when': 'Day 40', 'sd-changes': '', 'sd-known': 'no' }), api);
  assert.equal(toasts.at(-1), 'The canon event is planted and sealed.');
  const items = state.values['seeds.items'];
  assert.deepEqual(items.map(item => [item.id, item.kind, item.source, item.known, item.plantedAt]), [['S1', 'threat', 'story', true, 6], ['S2', 'canon', 'you', false, 12]]);
  assert.equal(state.values['seeds.next'], 3);
  assert.deepEqual(state.values['seeds.absorbed'], story.map(entry => entry.key));
  const html = renderSeeds(state);
  assert.ok(!html.includes('Teleportation'), 'the canon event is sealed');
  assert.doesNotMatch(html, /canon events? you planted/);
  // Pausing planting keeps what was planted, and leaves out plants from replies written after it.
  await handleSeedsAction('seeds:planting', { dataset: {} }, api);
  assert.deepEqual([state.values['seeds.planting'], state.values['seeds.pauseKeys']], [false, []]);
  assert.equal(seedsView(state).items.length, 2);
  assert.equal(seedsView(state, [...story, ...entries('Planted: S3 | event | The bridge falls soon', 12)]).items.length, 2);
  await handleSeedsAction('seeds:planting', { dataset: {} }, api);
  assert.deepEqual([state.values['seeds.planting'], state.values['seeds.pauseKeys']], [true, []]);
  // Forgetting empties the chat but never reuses an id.
  await handleSeedsAction('seeds:forget', { dataset: {} }, api);
  assert.equal(modals.at(-1).title, 'Forget every seed?');
  await handleSeedsAction('seeds:forget-confirm', { dataset: {} }, api);
  assert.deepEqual([state.values['seeds.items'], state.values['seeds.next'], state.values['seeds.floor']], [[], 3, 3]);
  // A later reply that names an old id gets a new one.
  assert.deepEqual(seedsView(state, [...story, ...entries('Planted: S2 | event | The bridge falls soon', 14)]).items.map(item => item.id), ['S3']);
  assert.equal(seedsView(state).items.length, 0, 'replies already written are not read again');
});

test('The newest reply is not taken in by an author change, so swiping it still replaces its seed', async () => {
  const older = entries('Planted: S1 | threat | Assassins strike at Kai | within 3 days', 5), newest = entries('Planted: S2 | event | The bridge falls | Day 9', 11, 'first');
  const { state, api } = ui({ 'seeds.items': [], 'seeds.next': 1 }, [...older, ...newest]);
  await handleSeedsAction('seeds:plant', dialog({ 'sd-what': 'The Teleportation Incident sweeps the region away', 'sd-when': 'Day 40', 'sd-changes': '', 'sd-known': 'no' }), api);
  assert.deepEqual(state.values['seeds.items'].map(item => item.id), ['S1', 'S3'], 'the canon event takes an id after the newest reply\'s seed');
  assert.deepEqual(state.values['seeds.absorbed'], older.map(entry => entry.key));
  assert.deepEqual(seedsView(state).items.map(item => item.id), ['S1', 'S3', 'S2']);
  // The newest reply is swiped to a version that ends S1 instead.
  state.host.seeds.replies = [...older, ...entries('Attended: S1 | they came at dawn', 11, 'second')];
  assert.deepEqual(seedsView(state).items.map(item => [item.id, item.status]), [['S3', 'open'], ['S1', 'attended']]);
});

test('A paused chat keeps the seeds its replies already planted; a reply written or swiped after the pause plants nothing', async () => {
  const kept = entries('Planted: S1 | threat | Assassins strike at Kai | within 3 days', 9, 'first');
  const { state, api } = ui({ 'seeds.items': [], 'seeds.next': 1 }, kept);
  await handleSeedsAction('seeds:planting', { dataset: {} }, api);
  assert.deepEqual(state.values['seeds.pauseKeys'], kept.map(entry => entry.key));
  assert.deepEqual(seedsView(state).items.map(item => item.id), ['S1']);
  // The same reply regenerated after the pause, and a new reply, plant nothing.
  state.host.seeds.replies = [...entries('Planted: S1 | event | The bridge falls | Day 9', 9, 'second'), ...entries('Planted: S2 | event | A storm floods the valley', 11)];
  assert.deepEqual(seedsView(state).items, []);
  // Planting again takes everything in, so nothing written while paused plants later.
  await handleSeedsAction('seeds:planting', { dataset: {} }, api);
  assert.deepEqual(seedsView(state).items, []);
  assert.equal(state.values['seeds.absorbed'].length, 2);
});

test('Workspaces keep seeds valid: part of World State, defaults, a fresh chat starts empty, bad seeds are refused, ids are never reused', () => {
  // Planted Seeds is a section of World State: a workspace left on its old tab opens World State.
  assert.ok(!TAB_IDS.includes('seeds'));
  assert.equal(normalizeState({ version: 3, values: freshChatState().values, activeTab: 'seeds' }, { strict: false }).activeTab, 'world');
  assert.equal(seedsDefaults['seeds.enabled'], true);
  const fresh = freshChatState().values;
  assert.deepEqual([fresh['seeds.items'], fresh['seeds.next'], fresh['seeds.absorbed'], fresh['seeds.tailIndex'], fresh['seeds.pastShown'], fresh['seeds.floor'], fresh['seeds.pauseKeys']], [[], 1, [], -1, false, 1, []]);
  assert.throws(() => validateValues({ ...fresh, 'seeds.items': [{ id: 'S1', what: '' }] }), /seeds\.items\.0\.what/);
  assert.throws(() => validateValues({ ...fresh, 'seeds.items': [{ id: 'X1', what: 'Something comes' }] }), /seeds\.items\.0\.id/);
  assert.throws(() => validateValues({ ...fresh, 'seeds.items': [{ id: 'S1', what: 'Something comes', status: 'paused' }] }), /seeds\.items\.0\.status/);
  assert.throws(() => validateValues({ ...fresh, 'seeds.next': 0 }), /seeds\.next/);
  assert.throws(() => validateValues({ ...fresh, 'seeds.floor': 0 }), /seeds\.floor/);
  assert.equal(validateValues({ ...fresh, 'seeds.floor': 7, 'seeds.next': 2 })['seeds.next'], 7, 'the next id is never below a retired one');
  const clean = validateValues({ ...fresh, 'seeds.items': [{ id: 'S7', what: 'Something comes' }, { id: 'S7', what: 'Another thing' }], 'seeds.next': 2, 'seeds.absorbed': ['s0123456789abcdef', 'bad'] }, { strict: false });
  assert.deepEqual(clean['seeds.items'].map(item => item.id), ['S7', 'S8']);
  assert.equal(clean['seeds.next'], 9);
  assert.deepEqual(clean['seeds.absorbed'], ['s0123456789abcdef']);
  // A custom block that used a Planted Seeds tag is renamed once.
  const older = { ...fresh, 'blockStack.custom': [{ id: 'c1', label: 'Seeds', tag: 'Planted_Seeds', kind: 'text', content: '', visibility: 'expanded' }] };
  delete older['seeds.items'];
  assert.equal(validateValues(older, { strict: false })['blockStack.custom'][0].tag, 'Planted_Seeds_Custom');
});

// ----------------------------------------------- the lines as different AIs really write them --
const inPlay = () => [
  { id: 'S1', what: 'The Duke sends an assassin after Kai', kind: 'threat', when: 'within 3 days', changes: 'the Duke dies', known: false, status: 'open', source: 'story', plantedAt: 3, plantedTime: 'Day 2 · 10:00' },
  { id: 'S2', what: 'Mira waits for a visit at the mill', kind: 'threat', when: 'Day 5', changes: '', known: false, status: 'open', source: 'story', plantedAt: 4, plantedTime: 'Day 2 · 10:00' }];
const after = lines => { const parsed = parseSeedsReply(`The rain goes on.\n<!--<Seeds_Update>\n${lines}\n</Seeds_Update>-->`); return projectSeeds(inPlay(), parsed ? [{ key: 's' + '7'.repeat(16), index: 8, ops: parsed.ops, dropped: parsed.dropped }] : [], { next: 3 }); };
test('A seed written with other signs, or a part on each line, is one whole seed', () => {
  const mill = { id: 'S3', kind: 'threat', what: 'The guild plans to burn the mill', when: 'within 2 days', changes: 'guards at the gate', known: false };
  for (const lines of ['Planted: S3 → threat → The guild plans to burn the mill → within 2 days → guards at the gate → no', 'Planted: S3; threat; The guild plans to burn the mill; When: within 2 days; Changes it: guards at the gate; Known: no', 'Planted: S3, threat, The guild plans to burn the mill, When: within 2 days, Changes it: guards at the gate',
    'Planted: S3 (threat): The guild plans to burn the mill | When: within 2 days | Changes it: guards at the gate', 'Planted:\nS3 | threat | The guild plans to burn the mill\nWhen: within 2 days\nChanges it: guards at the gate\nKnown: no', 'Planted:\n- ID: S3\n- Kind: threat\n- What: The guild plans to burn the mill\n- When: within 2 days\n- What can change it: guards at the gate\n- Known: no', 'Planted: S3\nThreat: The guild plans to burn the mill\nWhen: within 2 days\nCan be changed by: guards at the gate']) {
    const seed = after(lines).items.find(item => item.id === 'S3') ?? {};
    assert.deepEqual(Object.fromEntries(Object.keys(mill).map(key => [key, seed[key]])), mill, lines);
  }
  const vague = after('Planted: S3 | promise | Lena expects Kai at dawn | When: unknown | Changes it: unknown | Known: Kai gave it himself').items.find(item => item.id === 'S3');
  assert.deepEqual([vague.when, vague.changes, vague.known], ['', '', true], 'Kai knows his own promise');
});
test('What only is suspected, unconfirmed, put off or unchanged neither tells nor ends a seed', () => {
  for (const line of ['Aware: S1 | unconfirmed', 'Aware: S1 | Kai only suspects it', 'Aware: S1 | same as before', 'Aware: S1 | partially', 'Known: S1 | no', 'Dismissed: S1 | nothing changed', 'Dismissed: S1 | not dismissed', 'Dismissed: S1 | postponed to next week']) {
    const [seed] = after(line).items;
    assert.deepEqual([seed.known, seed.status], [false, 'open'], line);
  }
});
test('Everybody and every seed a line names counts, whatever stands between them', () => {
  for (const line of ['Aware: S1/S2 | Mira told him', 'Aware: S1 and S2 -> Mira told him', 'S1 → Aware: Mira told him\nS2: Aware - Mira told him', 'Aware S1 → Mira told him\nS2 aware (Mira told him)', 'Aware: Seed S1 | How: Mira told him\nAware (S2): Mira told him'])
    assert.deepEqual(after(line).items.map(seed => [seed.known, seed.knownHow]), [[true, 'Mira told him'], [true, 'Mira told him']], line);
  const how = line => { const seed = after(line).items.find(item => item.id === 'S1'); return [seed.status, seed.outcome]; };
  for (const line of ['Ended: S1 | he struck and failed', 'S1 | Status: attended | he struck and failed', 'Update: S1 | Attended | he struck and failed', 'S1: Attended (he struck and failed)']) assert.deepEqual(how(line), ['attended', 'he struck and failed'], line);
  assert.deepEqual(how('Resolved: S1 | the Duke died before he could send anyone'), ['dismissed', 'the Duke died before he could send anyone']);
  assert.equal(dueDay({ when: "in a week's time", plantedTime: 'Day 2 · 10:00' }), 9);
  assert.equal(dueDay({ when: 'within 72h', plantedTime: 'Day 2 · 10:00' }), 5);
  const started = Date.now();
  parseSeedsReply(`x\n<!--<Seeds_Update>\nPlanted: S3 ${'→ a '.repeat(6000)}\nPlanted: S3, ${'a, '.repeat(6000)}\nAware: ${'S1, '.repeat(5000)}\n</Seeds_Update>-->`);
  assert.ok(Date.now() - started < 400);
});
