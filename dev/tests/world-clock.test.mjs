// World State additions: off screen only for people coming back soon, a
// 24-hour story clock that runs in real time, arc and scene phases, parts the
// author can switch off, the character's own status block, and old hidden
// update blocks kept out of the history replies read (and the lorebook scan).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  OFFSCREEN_LAPSE, OFFSCREEN_LIMIT, cardFeed, cardSignature, cardValue, normalizeCard, parseWorldReply, presentNames, projectWorld, storedWorld, worldPrompt,
} from '../extension/ui/world-model.js';
import { CLOCK_GAP_CAP, addMinutes, dateParts, datedInFull, keepWeek, liveClock, playedMinutes, rollDate, sameDate, splitTime, storyClock, weekdayOf } from '../extension/ui/world-clock.js';
import { findStatusBlock, readStatusValues } from '../extension/ui/card-status.js';
import { attachWorld, createCardReader, createWorldReader, findCardStatus, stableStamp, worldProjection } from '../extension/native-world.js';
import { INTERCEPTOR_KEY, attachHistoryFilter, stripHiddenHistory } from '../extension/history-filter.js';
import { freshChatState, validateValues } from '../extension/ui/workspace-state.js';
import { storyDefaults } from '../extension/ui/story-panels.js';

const hidden = world => `She waits by the door.\n\n<!--\n<World_Update>\n${world}\n</World_Update>\n-->`;
const reply = (index, world) => ({ key: 'w' + String(index).padStart(16, '0'), index, part: 'world', ops: parseWorldReply(hidden(world)).ops });
const person = (name, extra = {}) => ({ name, present: true, note: '', outfit: '', position: '', mood: '', agenda: '', hands: '', opinion: '', ...extra });
const STATUS = `Subaru looks up at the glass roof.

<div style="color:#a070d0"><b>WORLD STATE</b><br>
Day: 417 | Date: June 21 | Time: 15:55 (Afternoon)<br>
◆ World of Od Lagna → Lugunica → Mathers Domain → Roswaal Manor → Greenhouse<br>
Race: Human | Origin: Outworlder<br>
Arc: Arc 6 Divergence: Waking Home<br>
Deaths: 34<br>
[AUTHORITY: Return by Death] · [AUTHORITY: Invisible Providence] · [AUTHORITY: Cor Leonis]<br>
Magic: Yin | Gate: E-Rank (Recovering) | Pool: C-Rank<br>
[SPIRIT CONTRACT: Beatrice | RANK: Great]<br>
Condition: Dragon's Blood Curse, Dread (Moderate)<br>
Present: Beatrice · Petra</div>
<!--
<World_Update>
Offscreen: Ram = fetching tea
</World_Update>
-->`;

test('Old hidden update blocks stay out of the history a reply reads, so off-screen names cannot wake lorebook entries', async () => {
  const manifest = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.generate_interceptor, INTERCEPTOR_KEY);
  const user = { is_user: true, mes: 'Where is Ram? <World_Update>Ram</World_Update>' };
  const old = { is_user: false, name: 'Subaru', mes: STATUS, extra: { a: 1 } };
  const last = { is_user: false, mes: hidden('Offscreen: Rem = in the bathhouse') };
  const chat = [user, old, last];
  assert.equal(stripHiddenHistory(chat, 'normal'), 2);
  assert.equal(chat[0], user, 'the player’s own words are never touched');
  assert.notEqual(chat[1], old, 'a copy, never the saved message');
  assert.ok(old.mes.includes('fetching tea'));
  assert.doesNotMatch(chat[1].mes, /World_Update|fetching tea|<!--/);
  assert.match(chat[1].mes, /Present: Beatrice · Petra<\/div>$/);
  assert.equal(chat[1].extra, old.extra);
  assert.equal(chat[2].mes, 'She waits by the door.');
  // A Continue carries on from the text the reply already has.
  const cont = [user, old, last];
  stripHiddenHistory(cont, 'continue');
  assert.equal(cont[2], last);
  assert.notEqual(cont[1], old);
  // Registered under the manifest's name, and removed again.
  // Only while Radiance Within is the selected preset: another preset keeps its history as it is.
  let active = true;
  const host = {};
  const detach = attachHistoryFilter(host, { isActive: async () => active });
  const run = [{ is_user: false, mes: hidden('Offscreen: Rem = away') }];
  await host[INTERCEPTOR_KEY](run, 8000, () => {}, 'normal');
  assert.equal(run[0].mes, 'She waits by the door.');
  active = false;
  const other = [{ is_user: false, mes: hidden('Offscreen: Rem = away') }];
  await host[INTERCEPTOR_KEY](other, 8000, () => {}, 'normal');
  assert.match(other[0].mes, /World_Update/);
  detach();
  assert.ok(!(INTERCEPTOR_KEY in host));
  const failing = {};
  attachHistoryFilter(failing, { isActive: async () => { throw new Error('no preset'); } });
  const kept = [{ is_user: false, mes: hidden('Offscreen: Rem = away') }];
  await failing[INTERCEPTOR_KEY](kept, 8000, () => {}, 'normal');
  assert.match(kept[0].mes, /World_Update/);
});

test('Off screen is only for people coming back soon: nobody new, Left removes, at most four, and they drop out when they do not return', () => {
  const stored = storedWorld({ 'world.cast': [person('Rem'), person('Ram'), person('Petra'), person('Frederica'), person('Otto'), person('Garfiel')] });
  // An Offscreen line cannot bring in someone who was never recorded.
  let view = projectWorld(stored, [reply(1, 'Offscreen: Roswaal = in his study\nOffscreen: Rem = fetching water, back soon')], { latest: 2 });
  assert.ok(!view.cast.some(p => p.name === 'Roswaal'));
  const rem = view.cast.find(p => p.name === 'Rem');
  assert.deepEqual([rem.present, rem.note, rem.awayAt], [false, 'fetching water, back soon', 2]);
  // Someone leaving for a long time leaves the World State.
  view = projectWorld(stored, [reply(1, 'Left: Otto = a long trade journey\nGone: Garfiel')], { latest: 2 });
  assert.ok(!view.cast.some(p => p.name === 'Otto' || p.name === 'Garfiel'));
  // At most four, the most recent kept.
  const many = [1, 3, 5, 7, 9].map((index, n) => reply(index, `Offscreen: ${['Rem', 'Ram', 'Petra', 'Frederica', 'Otto'][n]} = out for a moment`));
  view = projectWorld(stored, many, { latest: 10 });
  assert.deepEqual(view.cast.filter(p => !p.present).map(p => p.name).sort(), ['Frederica', 'Otto', 'Petra', 'Ram']);
  assert.equal(OFFSCREEN_LIMIT, 4);
  // Not back within OFFSCREEN_LAPSE messages: they drop out.
  view = projectWorld(stored, [reply(1, 'Offscreen: Rem = fetching water')], { latest: 2 + OFFSCREEN_LAPSE });
  assert.ok(!view.cast.some(p => p.name === 'Rem'));
  view = projectWorld(stored, [reply(1, 'Offscreen: Rem = fetching water')], { latest: 1 + OFFSCREEN_LAPSE });
  assert.ok(view.cast.some(p => p.name === 'Rem'));
  // Coming back clears the mark.
  view = projectWorld(stored, [reply(1, 'Offscreen: Rem = fetching water'), reply(3, 'Rem.Mood: relieved')], { latest: 40 });
  assert.deepEqual([view.cast.find(p => p.name === 'Rem').present, view.cast.find(p => p.name === 'Rem').awayAt], [true, undefined]);
  // With Stepped away switched off, stepping out leaves the World State.
  view = projectWorld(stored, [reply(1, 'Offscreen: Rem = fetching water')], { latest: 2, off: ['offscreen'] });
  assert.ok(!view.cast.some(p => p.name === 'Rem'));
  // The prompt explains the rule and lists the most recent first.
  const text = worldPrompt(projectWorld(stored, many, { latest: 10 }), { user: 'Subaru' });
  assert.match(text, /^Offscreen: Otto = out for a moment$/m);
  assert.match(text, /Offscreen is only for someone who steps away for a short while and will be back soon/);
  assert.match(text, /write Left: Name, and they leave the World State/);
  assert.match(text, /^Left: Name$/m);
  assert.match(text, /^Offscreen: Name = where they went, back soon$/m);
  assert.equal(parseWorldReply(hidden('Left: Name\nOffscreen: Name = where they went, back soon')), null, 'the template is not a change');
});

test('The story clock: a 24-hour time apart from the calendar, run in real time with idle gaps capped', () => {
  assert.deepEqual(splitTime('Day 3 · Early evening'), { date: 'Day 3', clock: '18:00', part: [17 * 60, 20 * 60] });
  assert.deepEqual(splitTime('Day 417, June 21, 15:55 (Afternoon)'), { date: 'Day 417, June 21', clock: '15:55', part: null });
  assert.equal(splitTime('2:35 pm').clock, '14:35');
  assert.equal(rollDate('Day 417 · June 30', 1), 'Day 418 · July 1');
  assert.equal(rollDate('Sunday, 31st of December', 1), 'Monday, 1st of January');
  assert.deepEqual(addMinutes({ date: 'Day 9', clock: '23:50' }, 15), { date: 'Day 10', clock: '00:05' });
  const t0 = Date.parse('2026-12-09T10:00:00Z');
  assert.equal(playedMinutes(t0, [t0 + 5 * 60000, t0 + 5 * 3600000], t0 + 5 * 3600000 + 60000), 5 + 30 + 1);
  const live = liveClock({ date: 'Day 1', clock: '10:00' }, { anchor: t0, later: [t0 + 10 * 60000], now: t0 + 10 * 60000 + CLOCK_GAP_CAP * 4 });
  assert.deepEqual([live.clock, live.base, live.running], ['10:40', '10:10', true]);
  assert.equal(liveClock({ clock: '10:00' }, { runs: false, anchor: t0, now: t0 + 3600000 }).clock, '10:00');
  // A Clock line anchors the clock at its reply; "Evening" while it already reads 19:40 changes nothing.
  const parsed = parseWorldReply(hidden('Date: Day 4\nClock: 7:40 pm\nScene phase: Climax\nArc: Crisis'));
  assert.deepEqual(parsed.ops.map(op => [op.field, op.value]), [['date', 'Day 4'], ['clock', '19:40'], ['pace', 'Climax'], ['arc', 'Crisis']]);
  let view = projectWorld(storedWorld({}), [{ key: 'w1', index: 3, part: 'world', ops: parsed.ops }, reply(5, 'Time: Evening')]);
  assert.deepEqual([view.scene.clock, view.clockIndex, view.scene.pace, view.scene.arc], ['19:40', 3, 'Climax', 'Crisis']);
  view = projectWorld(storedWorld({}), [reply(3, 'Clock: 08:00'), reply(5, 'Time: Evening')]);
  assert.deepEqual([view.scene.clock, view.clockIndex], ['19:00', 5]);
  assert.equal(parseWorldReply(hidden('Day: 12')).ops[0].value, 'Day 12');
  const stamps = []; stamps[3] = t0; stamps[4] = t0 + 4 * 60000;
  assert.equal(storyClock({ scene: { clock: '08:00', date: '' }, clockIndex: 3 }, { stamps, now: t0 + 6 * 60000 }).clock, '08:06');
  // Without a reply that set it, the clock runs from the author's last save.
  assert.equal(storyClock({ scene: { clock: '08:00', date: '' }, clockIndex: null }, { savedStamp: t0, savedAt: 4, stamps, now: t0 + 6 * 60000 }).clock, '08:06');
  assert.equal(storyClock({ scene: { clock: '08:00', date: '' }, clockIndex: null }, { stamps, now: t0 + 6 * 60000 }).running, false);
  // The prompt: the clock line, the rule, and a request when it is not running yet.
  const text = worldPrompt(projectWorld(storedWorld({ ...storyDefaults }), []), { user: 'Kai', clockRunning: false });
  assert.match(text, /^Clock: 18:10$/m);
  assert.match(text, /^Clock: the new time as HH:MM on a 24-hour clock$/m);
  assert.match(text, /The clock runs on its own in real time between replies\. Write Clock only when this reply moves time on by more than a few minutes/);
  assert.match(text, /The clock is not running yet, so write Clock in this reply\./);
  assert.match(text, /^Scene phase: Early simmer, Building, Midpoint tension, Climax or Breather$/m);
  assert.match(text, /^Arc: Setup, Escalation, Complication, Crisis or Resolution$/m);
  // An older single Time line splits into the calendar and the clock.
  const legacy = { ...freshChatState().values, 'demo.world.time': 'Day 2 · Noon' };
  delete legacy['demo.world.date']; delete legacy['demo.world.clock'];
  const clean = validateValues(legacy, { strict: false });
  assert.deepEqual([clean['demo.world.date'], clean['demo.world.clock']], ['Day 2', '12:00']);
  assert.deepEqual([storedWorld(legacy).scene.date, storedWorld(legacy).scene.clock], ['Day 2', '12:00']);
});

test('Parts the author switches off leave the prompt and the update block, and story lines for them are ignored', () => {
  const stored = storedWorld({ ...storyDefaults });
  const view = projectWorld(stored, [reply(1, 'Clock: 09:00\nLoc: The roof\nThe archive keeper.Mood: furious\nThe archive keeper.Agenda: Find the thief\nThread+: Climb down')], { off: ['clock', 'feelings', 'threads'] });
  assert.equal(view.scene.clock, '18:10');
  assert.equal(view.scene.location, 'The roof');
  const keeper = view.cast.find(p => p.name === 'The archive keeper');
  assert.deepEqual([keeper.mood, keeper.agenda], ['Guarded', 'Find the thief']);
  assert.equal(view.threads.length, 2);
  const text = worldPrompt(view, { user: 'Kai', off: ['clock', 'feelings', 'threads'] });
  assert.doesNotMatch(text, /^Clock:|Name\.Mood|\.Mood:|^Thread|Thread\+/m);
  assert.deepEqual([...text.matchAll(/^Name\.(\w+): /gm)].map(match => match[1]), ['Outfit', 'Position', 'Condition', 'Agenda', 'Hands', 'Opinion']);
  assert.match(text, /^Loc: The roof$/m);
  const quiet = worldPrompt(view, { user: 'Kai', off: ['cast', 'player'] });
  assert.doesNotMatch(quiet, /Kai\.[A-Z]|archive keeper|Name\.Agenda|Offscreen/);
  assert.deepEqual(validateValues({ ...freshChatState().values, 'world.off': ['clock', 'nonsense', 'clock'] }, { strict: false })['world.off'], ['clock']);
});

test('The character’s own status block: found in a reply, its lines listed, and the parts it feeds taken from it', () => {
  const found = findStatusBlock(STATUS);
  assert.equal(found.title, 'WORLD STATE');
  const byLabel = Object.fromEntries(found.lines.map(line => [line.label, line.value]));
  assert.equal(byLabel.Time, '15:55 (Afternoon)');
  assert.equal(byLabel.AUTHORITY, 'Return by Death · Invisible Providence · Cor Leonis');
  assert.equal(byLabel['SPIRIT CONTRACT'], 'Beatrice');
  assert.equal(byLabel.Present, 'Beatrice · Petra');
  assert.equal(byLabel.Arc, 'Arc 6 Divergence: Waking Home');
  assert.ok(found.lines.some(line => line.path && line.label === 'Location' && /→ Greenhouse$/.test(line.value)));
  assert.ok(!found.lines.some(line => /Offscreen|Ram/.test(line.label)), 'our own hidden block is never read');
  assert.equal(findStatusBlock('Mira: "Hello there."\nKai: "Hi."\nMira: "Where to?"'), null);
  assert.equal(findStatusBlock('Kai: I think we should go back to the inn before it gets dark.\nMira: Fine, but you are paying for dinner tonight, all of it.\nKai: Deal, as long as you stop complaining about the rain.'), null);
  assert.deepEqual(['Day', 'Date', 'Time', 'Arc', 'Condition', 'Present', 'Deaths'].map(label => cardFeed(label)), ['date', 'date', 'clock', 'arc', 'condition', 'present', '']);
  assert.equal(cardFeed('Location', true), 'location');
  // The listed lines feed the World State, newest reply first, in the author's order.
  const card = normalizeCard([{ label: 'Day', feeds: 'date' }, { label: 'Date', feeds: 'date' }, { label: 'Time', feeds: 'clock' }, { label: 'Location', feeds: 'location', path: true },
    { label: 'Condition', feeds: 'condition' }, { label: 'Present', feeds: 'present' }, { label: 'Deaths', show: false }]);
  assert.deepEqual(readStatusValues(STATUS, card).map(entry => entry.label), ['Day', 'Date', 'Time', 'Location', 'Condition', 'Present', 'Deaths']);
  const chat = [{ is_user: true, mes: 'Hi' }, { is_user: false, mes: STATUS, send_date: '2026-12-09T10:00:00.000Z' }, { is_user: true, mes: 'I look around.', send_date: '2026-12-09T10:04:00.000Z' }];
  const values = { ...freshChatState().values, 'blockStack.order': ['world'], 'world.card': card, 'world.cast': [person('Beatrice'), person('Emilia')] };
  const view = worldProjection(values, chat, { user: 'Subaru', readWorld: createWorldReader(), readCard: createCardReader(), now: Date.parse('2026-12-09T10:05:00.000Z') });
  assert.equal(view.scene.date, 'Day 417 · June 21');
  assert.equal(view.scene.clock, '15:55', 'the clock stays at the status block’s time: it moves only with the story');
  assert.equal(view.scene.location, 'World of Od Lagna → Lugunica → Mathers Domain → Roswaal Manor → Greenhouse');
  assert.equal(view.player.condition, 'Dragon\'s Blood Curse, Dread (Moderate)');
  assert.deepEqual(view.cast.filter(p => p.present).map(p => p.name), ['Beatrice', 'Petra'], 'Present says who is here; Emilia left the scene');
  // An edit the author makes after that reply stands until the next reply.
  const edited = worldProjection({ ...values, 'world.savedAt': 3, 'demo.world.location': 'The library' }, chat, { user: 'Subaru', readWorld: createWorldReader(), readCard: createCardReader() });
  assert.equal(edited.scene.location, 'The library');
  // The prompt: what the block shows and leaves out, and no update lines for what it feeds.
  const text = worldPrompt(view, { user: 'Subaru', card, cardTitle: 'WORLD STATE' });
  assert.match(text, /This character has their own status block, “WORLD STATE”, written in the visible reply as the character card asks\. It shows these lines, in this order: Day, Date, Time, Location \(the → line\), Condition and Present\. Leave this line out of it: Deaths\. Never repeat its lines in the hidden update block, and never write a second status block\./);
  assert.doesNotMatch(text, /^Date: the new date|^Clock: the new time|^Loc: the new place/m);
  assert.match(text, /^Wx: the new weather$/m);
  assert.equal(findCardStatus(chat).index, 1);
  assert.throws(() => validateValues({ ...freshChatState().values, 'world.card': [{ label: 'Day' }, { label: 'day' }] }), /world\.card\.1\.label/);
  assert.throws(() => validateValues({ ...freshChatState().values, 'world.card': [{ label: 'Day', feeds: 'weather-ish' }] }), /world\.card\.0\.feeds/);
});

test('Each story reply sees the clock as the story last set it, never run on by real time, and the status block values', async () => {
  const map = new Map(), slot = [];
  const ctx = { chat: [], name1: 'Kai', eventTypes: { GENERATION_STARTED: 'GENERATION_STARTED', GENERATION_ENDED: 'GENERATION_ENDED' }, setExtensionPrompt(...args) { slot.push(args); },
    eventSource: { handlers: {}, on(name, fn) { (this.handlers[name] ||= []).push(fn); }, off() {} } };
  map.set('A', JSON.stringify({ values: { ...storyDefaults, 'world.card': [{ label: 'Weather', feeds: 'weather' }] } }));
  const world = attachWorld({ getContext: () => ctx, currentScope: () => 'A', storage: { getItem: key => map.get(key) ?? null }, isReleaseSelected: async () => true });
  const now = Date.now();
  ctx.chat.push({ is_user: false, send_date: new Date(now - 12 * 60000).toISOString(), mes: `Rain hammers the glass.\nWeather: Heavy rain | Mood: Tense | Time: dusk\n<!--\n<World_Update>\nClock: 21:00\n</World_Update>\n-->` },
    { is_user: true, send_date: new Date(now - 2 * 60000).toISOString(), mes: 'I wait.' });
  for (const fn of ctx.eventSource.handlers.GENERATION_STARTED) await fn('normal', {}, false);
  const text = slot.at(-1)[1];
  assert.match(text, /^Clock: 21:00$/m);
  assert.match(text, /The clock does not run on its own: Clock moves on by the time this reply takes, and after midnight or a night’s sleep Date is the next day\. Date, Season and Clock go into every block, changed or not/);
  assert.doesNotMatch(text, /real time/);
  assert.match(text, /^Wx: Heavy rain$/m);
  const read = world.read();
  assert.equal(read.stamps.length, 2);
  assert.deepEqual(read.card.map(entry => [entry.label, entry.value]), [['Weather', 'Heavy rain']]);
  assert.deepEqual(read.status.lines.map(line => line.label), ['Weather', 'Mood', 'Time']);
  world.dispose();
});

test('After-scan fixes: left-out lines feed nothing, status blocks apply at their own message, and Present reads only names', () => {
  const stored = storedWorld({ 'world.cast': [person('Rem'), person('Ram')], 'demo.world.location': 'Old hall', 'demo.world.clock': '10:00' });
  // A left-out line feeds nothing: the update block asks for that part again.
  const card = [{ label: 'Location', show: false, feeds: 'location' }, { label: 'Time', show: true, feeds: 'time' }];
  const prompt = worldPrompt(projectWorld(stored, []), { card });
  assert.match(prompt, /^Loc: the new place/m);
  assert.doesNotMatch(prompt, /^Clock: the new time/m);
  // A newer story line wins over an older status block value for the same part, and the other way round.
  let view = projectWorld(stored, [reply(3, 'Location: Greenhouse')], { card: [{ feeds: 'location', value: 'Library', index: 2 }] });
  assert.equal(view.scene.location, 'Greenhouse');
  view = projectWorld(stored, [reply(1, 'Location: Greenhouse')], { card: [{ feeds: 'location', value: 'Library', index: 2 }] });
  assert.equal(view.scene.location, 'Library');
  // Someone known only from an earlier Present line can step away, and stays away through a later Present line.
  const blocks = [{ feeds: 'present', value: 'Beatrice', index: 5 }, { feeds: 'present', value: 'Beatrice · Petra', index: 1, backfill: true }];
  view = projectWorld(storedWorld({}), [reply(3, 'Offscreen: Petra = fetching tea, back soon')], { latest: 6, card: blocks });
  assert.deepEqual(view.cast.map(p => [p.name, p.present]), [['Beatrice', true], ['Petra', false]]);
  // The same reply's own story lines come before its block.
  view = projectWorld(storedWorld({}), [reply(5, 'Offscreen: Petra = fetching tea, back soon')], { latest: 6, card: [{ feeds: 'present', value: 'Beatrice', index: 5 }, { feeds: 'present', value: 'Beatrice · Petra', index: 1, backfill: true }] });
  assert.equal(view.cast.find(p => p.name === 'Petra')?.present, false);
  // A mood line about one person does not drop anyone else.
  view = projectWorld(storedWorld({}), [reply(3, 'Beatrice.Mood: cross')], { latest: 4, card: [{ feeds: 'present', value: 'Beatrice · Petra', index: 1 }] });
  assert.deepEqual(view.cast.map(p => p.name).sort(), ['Beatrice', 'Petra']);
  // Present never invents people from "nobody" words, and splits on slashes.
  for (const value of ['N/A', 'None.', '—', 'No one else', 'Just you', 'nobody', 'None besides you', 'No one but you', 'Just the two of you', 'Empty room']) {
    view = projectWorld(storedWorld({}), [], { card: [{ feeds: 'present', value, index: 1 }] });
    assert.deepEqual(view.cast.map(p => p.name), [], value);
  }
  assert.deepEqual(presentNames('Beatrice (reading), Petra.'), ['Beatrice', 'Petra']);
  assert.deepEqual(presentNames('Beatrice/Petra'), ['Beatrice', 'Petra']);
  assert.deepEqual(presentNames('Only Beatrice'), ['Beatrice']);
  assert.deepEqual(presentNames('You and Beatrice'), ['Beatrice']);
  assert.deepEqual(presentNames('Anastasia Hoshin and her knight Julius'), ['Anastasia Hoshin', 'Julius']);
  // The author's save: what the block said then does not undo the edit; a new reading (a swipe) does.
  const seen = cardSignature({ label: 'Location', value: 'Library' });
  view = projectWorld(stored, [], { savedAt: 5, savedCard: [seen], card: [{ feeds: 'location', value: 'Library', index: 4, sig: seen }] });
  assert.equal(view.scene.location, 'Old hall');
  view = projectWorld(stored, [], { savedAt: 5, savedCard: [seen], card: [{ feeds: 'location', value: 'Market', index: 4, sig: cardSignature({ label: 'Location', value: 'Market' }) }] });
  assert.equal(view.scene.location, 'Market');
  view = projectWorld(stored, [], { savedAt: 5, card: [{ feeds: 'location', value: 'Market', index: 4 }] });
  assert.equal(view.scene.location, 'Old hall');
  // "Afternoon" after a block that said 15:55 keeps that time running.
  view = projectWorld(storedWorld({}), [], { card: [{ feeds: 'time', value: 'Afternoon', index: 3 }, { feeds: 'time', value: '15:55 (Afternoon)', index: 1, backfill: true }] });
  assert.deepEqual([view.scene.clock, view.clockIndex], ['15:55', 1]);
  view = projectWorld(storedWorld({ 'demo.world.clock': '15:55' }), [], { card: [{ feeds: 'time', value: 'Afternoon', index: 1 }] });
  assert.equal(view.scene.clock, '15:55');
  // "Day: 418." feeds the calendar as Day 418.
  assert.equal(cardValue({ label: 'Day', feeds: 'date' }, '418.'), 'Day 418');
});

test('After-scan fixes: switched-off parts, away marks, the stopped clock, February and status block look-alikes', () => {
  const away = person('Rem', { present: false, note: 'fetching tea', awayAt: 2 });
  // Stepped away switched off: nobody is dropped, they are only not shown.
  let view = projectWorld(storedWorld({ 'world.cast': [away, person('Ram')] }), [], { latest: 40, off: ['offscreen'] });
  assert.ok(view.cast.some(p => p.name === 'Rem'));
  assert.doesNotMatch(worldPrompt(view, { off: ['offscreen'] }), /Offscreen: Rem/);
  // With people switched off, Offscreen and Left lines change nobody.
  view = projectWorld(storedWorld({ 'world.cast': [person('Rem'), person('Ram')] }), [reply(1, 'Offscreen: Rem = away, back soon\nLeft: Ram')], { latest: 2, off: ['cast'] });
  assert.deepEqual(view.cast.map(p => [p.name, p.present]), [['Rem', true], ['Ram', true]]);
  // Someone recorded away before away times were kept has lapsed in a chat.
  view = projectWorld(storedWorld({ 'world.cast': [person('Otto', { present: false, note: 'out' })] }), [], { latest: 3 });
  assert.deepEqual(view.cast, []);
  // A stopped clock asks for Clock whenever time moves, without "not running yet".
  const stopped = worldPrompt(projectWorld(storedWorld({ 'demo.world.clock': '10:00' }), []), { clockRunning: false, clockRuns: false });
  assert.match(stopped, /does not run on its own/);
  assert.doesNotMatch(stopped, /not running yet/);
  // February 29 rolls to March 1.
  assert.equal(rollDate('February 29', 1), 'March 1');
  assert.equal(rollDate('February 28', 1), 'March 1');
  // A script is not a status block; one stray prose line or a letter header is not one either.
  assert.equal(findStatusBlock('Emilia: Subaru, are you alright?\nSubaru: Yeah, I’m fine.\nEmilia: You don’t look fine.\nSubaru: Really, it’s nothing!'), null);
  assert.equal(findStatusBlock('The kitchen is loud.\n\nSubaru: Morning, Beako.\nBeatrice: Hmph. Betty is not amused.\nPetra: Breakfast is ready!\nRam: Barusu is late again.'), null);
  assert.deepEqual(readStatusValues('She looked out.\n\nMood: grim.\n\nThe rain kept falling over the manor and nobody spoke for a while.', [{ label: 'Mood' }]), []);
  assert.deepEqual(readStatusValues('Petra hands you the letter.\n\nTo: Natsuki Subaru\nFrom: Crusch Karsten\nDate: the fourth of the Frost Moon\n\nIt is short.', [{ label: 'Date' }, { label: 'Time' }]), []);
  assert.equal(readStatusValues('Weather: Rain\nMood: Grim\nPlace: Hall', [{ label: 'Mood' }])[0].value, 'Grim');
  // A closing full stop is not part of a value; "Clear skies." still reads as a status line.
  assert.deepEqual(findStatusBlock('Day: 418.\nWeather: Clear skies.\nMood: Tense.').lines.map(line => line.value), ['418', 'Clear skies', 'Tense']);
});

test('After-scan fixes: the host reader brings earlier readings, keeps a reply’s first time through Continue, and leaves out hidden lines', async () => {
  const stamp = Date.UTC(2026, 0, 1, 12);
  const at = minutes => new Date(stamp + minutes * 60000).toISOString();
  const chat = [{ is_user: true, mes: 'Hi', send_date: at(0) },
    { is_user: false, mes: 'WORLD STATE\nTime: 15:55 (Afternoon)\nLocation: Greenhouse\nPresent: Beatrice · Petra', send_date: at(1) },
    { is_user: true, mes: 'Go on', send_date: at(2) },
    { is_user: false, swipe_id: 0, mes: 'WORLD STATE\nTime: Afternoon\nLocation: Greenhouse\nPresent: Beatrice', send_date: at(3) }];
  const read = createCardReader();
  const items = [{ label: 'Time', feeds: 'time' }, { label: 'Location', show: false, feeds: 'location' }, { label: 'Present', feeds: 'present' }];
  const entries = read(chat, items);
  assert.deepEqual(entries.filter(e => e.label === 'Time').map(e => [e.value, e.index, !!e.backfill]), [['Afternoon', 3, false], ['15:55 (Afternoon)', 1, true]]);
  assert.deepEqual(entries.filter(e => e.label === 'Present').map(e => [e.value, e.index]), [['Beatrice', 3], ['Beatrice · Petra', 1]]);
  assert.deepEqual(entries.filter(e => e.label === 'Location').map(e => [e.feeds, !!e.backfill]), [['', false]]);
  assert.ok(entries.every(e => typeof e.sig === 'string'));
  // The clock stays at the block that set 15:55, through "Afternoon", however much real time passes.
  let view = worldProjection({ 'world.card': items }, chat, { readWorld: () => [], readCard: read, now: stamp + 5 * 60000 });
  assert.equal(view.scene.clock, '15:55');
  assert.equal(view.clock.running, false);
  // An older chat saved with the real-time clock switched on moves only with the story too.
  view = worldProjection({ 'world.card': items, 'world.clockRuns': true }, chat, { readWorld: () => [], readCard: read, now: stamp + 50 * 60000 });
  assert.equal(view.scene.clock, '15:55');
  // Continue: the reply grows and gets a new time; the clock does not wind back.
  const one = [{ is_user: true, mes: 'Hi', send_date: at(0) }, { is_user: false, swipe_id: 0, mes: 'WORLD STATE\nTime: 15:55\nPlace: Hall\nMood: calm', send_date: at(1) }];
  const before = worldProjection({ 'world.card': [{ label: 'Time', feeds: 'time' }] }, one, { readWorld: () => [], readCard: read, now: stamp + 10 * 60000 });
  one[1].mes += '\nShe smiles.'; one[1].send_date = at(9);
  const after = worldProjection({ 'world.card': [{ label: 'Time', feeds: 'time' }] }, one, { readWorld: () => [], readCard: read, now: stamp + 10 * 60000 });
  assert.equal(after.scene.clock, before.scene.clock);
  // A swipe takes its own time: no jump.
  one[1].swipe_id = 1; one[1].mes = 'WORLD STATE\nTime: 15:00\nPlace: Hall\nMood: calm'; one[1].send_date = at(21);
  const swiped = worldProjection({ 'world.card': [{ label: 'Time', feeds: 'time' }] }, one, { readWorld: () => [], readCard: read, now: stamp + 21 * 60000 });
  assert.equal(swiped.scene.clock, '15:00');
  assert.equal(stableStamp({ mes: 'x', send_date: at(4) }), stamp + 4 * 60000);
  // A message before the author's save tells its own story's time: see story-history.test.mjs.
});

test('The story clock never runs backward: a slip keeps the running time, a far earlier time is the next day', () => {
  const T0 = Date.parse('2026-12-09T12:00:00Z'), min = 60000;
  const stamps = [T0 - min, T0, T0 + 5 * min, T0 + 13 * min, T0 + 16 * min, T0 + 20 * min, T0 + 22 * min, T0 + 25 * min, T0 + 27 * min, T0 + 30 * min];
  const stored = storedWorld({ 'demo.world.date': 'May 1' });
  const running = { runs: true, stamps };
  const first = [reply(1, 'Clock: 13:00')];
  // The reply wrote 13:07 while the running clock already showed 13:13.
  const slip = [...first, reply(3, 'Clock: 13:07')];
  const kept = projectWorld(stored, slip, { running });
  assert.equal(kept.scene.clock, '13:13');
  assert.equal(kept.clockIndex, 3);
  assert.equal(storyClock(kept, { stamps, now: stamps[3] }).clock, '13:13');
  // Without what the clock needs to run, every time is taken as written.
  assert.equal(projectWorld(stored, slip).scene.clock, '13:07');
  // A later time is taken.
  const later = projectWorld(stored, [...slip, reply(5, 'Clock: 13:30')], { running });
  assert.equal(later.scene.clock, '13:30');
  assert.equal(later.clockIndex, 5);
  // Hours earlier is the next morning: the calendar moves on a day.
  const morning = projectWorld(stored, [...slip, reply(5, 'Clock: 13:30'), reply(7, 'Clock: 06:00')], { running });
  assert.deepEqual([morning.scene.date, morning.scene.clock], ['May 2', '06:00']);
  // A reply that gives a new date sets the time it gives.
  const dated = projectWorld(stored, [...slip, reply(5, 'Date: May 3\nClock: 09:00')], { running });
  assert.deepEqual([dated.scene.date, dated.scene.clock], ['May 3', '09:00']);
});

test('The date in parts for the pop-up, and replies asked for the full date with its year', () => {
  assert.deepEqual(dateParts('Monday, 1 May, Year 417'), { weekday: 'Monday', day: '1', month: 'May', year: '417', count: '', text: 'Monday, 1 May, Year 417' });
  assert.deepEqual(['May 1', 'Day 417 · June 21', '21st of June, 1452 AD', '3rd of Frostmoon, Year 12', 'Frostmoon 3, 1240', '1 May 417', 'Day 1'].map(date => { const p = dateParts(date); return [p.day, p.month, p.year, p.count]; }),
    [['1', 'May', '', ''], ['21', 'June', '', '417'], ['21', 'June', '1452 AD', ''], ['3', 'Frostmoon', '12', ''], ['3', 'Frostmoon', '1240', ''], ['1', 'May', '417', ''], ['', '', '', '1']]);
  const stored = storedWorld({ 'demo.world.location': 'Market', 'demo.world.date': 'May 1' });
  const text = worldPrompt(projectWorld(stored, []), { user: 'Subaru' });
  assert.match(text, /^Date: the full date with weekday, day, month and year$/m);
  assert.match(text, /Date is the full date in the story’s own calendar: the weekday, the day, the month and the year, such as Monday, 1 May, Year 417\./);
  assert.match(text, /The date recorded now, “May 1”, is missing its year: write Date in full in this reply\./);
  const full = worldPrompt(projectWorld(storedWorld({ 'demo.world.location': 'Market', 'demo.world.date': '1 May, Year 417' }), []), { user: 'Subaru' });
  assert.doesNotMatch(full, /is missing its/);
  assert.match(full, /^Date: the full date with weekday, day, month and year$/m);
  // The example line copied word for word changes nothing.
  assert.equal(parseWorldReply('<!--\n<World_Update>\nDate: the full date with weekday, day, month and year, only when a new day begins\n</World_Update>\n-->'), null);
});

test('The weekday of a date is the one it names or the one it falls on, and nobody guesses it for a calendar of this world only', () => {
  const said = { 'Monday, 1 May, Year 417': 'Monday', '2 May, Year 417': 'Tuesday', '2024-01-01': 'Monday', '29 February 2024': 'Thursday', '2 мая, год 417': 'Вторник', 'Thornsday, 14 Emberfall 812': 'Thornsday', 'Friday, 2 May, Year 417': 'Friday' };
  for (const [date, weekday] of Object.entries(said)) assert.equal(weekdayOf(date), weekday, date);
  for (const date of ['', '14 Emberfall 812', '1 May', 'Day 3', '31 February 417', '23.12.26']) assert.equal(weekdayOf(date), '', date);
  assert.equal(datedInFull('2 May, Year 417'), 'Tuesday, 2 May, Year 417');
  assert.equal(datedInFull('Monday, 1 May, Year 417'), 'Monday, 1 May, Year 417');
  assert.equal(datedInFull('Day 3'), 'Day 3');
  assert.ok(sameDate('2 May, Year 417', 'Tuesday, 2 May, Year 417'));
  assert.ok(!sameDate('2 May, Year 417', '3 May, Year 417'));
  assert.ok(!sameDate('Day 3', 'Day 4'));
  // The story's own week goes on.
  assert.equal(keepWeek('Friday, 2 May, Year 417', '5 May, Year 417'), 'Monday, 5 May, Year 417');
  assert.equal(keepWeek('Tuesday, 2 May, Year 417', '3 May, Year 417'), '3 May, Year 417');
});

test('The AI is told the weekday, writing the same day with it is no new day, and the next day follows', () => {
  const reply = (index, lines) => ({ key: `w${index}`, index, part: 'world', ops: parseWorldReply(`<!--\n<World_Update>\n${lines}\n</World_Update>\n-->`).blocks[0].ops });
  const after = replies => projectWorld(storedWorld({ ...storyDefaults }), replies, { user: 'Kai', latest: 9 });
  const first = [reply(1, 'Date: 2 May, Year 417\nClock: 21:00\nLoc: Inn')];
  assert.match(worldPrompt(after(first), { user: 'Kai' }), /^Date: Tuesday, 2 May, Year 417$/m);
  assert.doesNotMatch(worldPrompt(after(first), { user: 'Kai' }), /is missing its/);
  // The clock of the same evening goes on: 21:30 is not the day after.
  const same = after([...first, reply(3, 'Date: Tuesday, 2 May, Year 417\nClock: 21:30')]);
  assert.equal(same.scene.date, 'Tuesday, 2 May, Year 417'); assert.equal(same.scene.clock, '21:30');
  assert.equal(after([...first, reply(3, 'Date: Friday, 2 May, Year 417'), reply(5, 'Date: 3 May, Year 417')]).scene.date, 'Saturday, 3 May, Year 417');
  // A calendar of this world only: the AI is asked for the weekday.
  assert.match(worldPrompt(after([reply(1, 'Date: 14 Emberfall 812\nLoc: Inn')]), { user: 'Kai' }), /“14 Emberfall 812”, is missing its weekday: write Date in full in this reply\./);
});
