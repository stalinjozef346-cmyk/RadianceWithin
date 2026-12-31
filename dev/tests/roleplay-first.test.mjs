import test from 'node:test';
import assert from 'node:assert/strict';
import { attachWorld } from '../extension/native-world.js';
import { freshChatState } from '../extension/ui/workspace-state.js';
import { carryDate, moveDate } from '../extension/ui/world-clock.js';
import { visibleScene, withVisibleScene } from '../extension/ui/visible-scene.js';

const PROSE = '\n\nThe street was loud and the smell of bread hung over it. Mira turned to look at him, and for a while nobody said a thing, until the bell rang.\n\n';
let sent = 0;
const at = () => new Date(Date.UTC(2026, 0, 1, 10, sent++)).toISOString();
const says = text => ({ is_user: true, name: 'Kai', send_date: at(), mes: text });
const reply = (text, ...lines) => ({ is_user: false, name: 'Narrator', send_date: at(), swipe_id: 0, mes: `${text}\n<!--\n<World_Update>\n${lines.join('\n')}\n</World_Update>\n-->` });
function open(chat, values = {}) {
  const slots = {}, handlers = {}, context = { chat, name1: 'Kai', setExtensionPrompt: (name, text) => { slots.text = text; }, eventSource: { on: (name, fn) => { (handlers[name] ??= []).push(fn); }, removeListener() {} }, eventTypes: { GENERATION_STARTED: 'start' } };
  const saved = { ...freshChatState().values, ...values }, world = attachWorld({ getContext: () => context, currentScope: () => 'A', storage: { getItem: () => JSON.stringify({ values: saved }) }, isReleaseSelected: async () => true });
  return { world, async asked() { for (const fn of handlers.start) await fn('normal', {}, false); return slots.text; } };
}
const START = reply('It begins.', 'Date: Monday, 1 May, Year 417', 'Season: Late spring', 'Clock: 14:00', 'Loc: Common room, Gull inn');
const when = (...rest) => { const { scene } = open([says('Hi.'), START, says('Go on.'), ...rest]).world.view().view; return `${scene.date} · ${scene.clock} · ${scene.season}`; };

test('the time a reply gives is the time, also when it is earlier than the one on record', () => {
  assert.equal(when(reply('The noon bell rings.', 'Clock: 12:00')), 'Monday, 1 May, Year 417 · 12:00 · Late spring');
  assert.equal(when(reply('Noon.', 'Date: Monday, 1 May, Year 417', 'Clock: 12:00')), 'Monday, 1 May, Year 417 · 12:00 · Late spring');
  assert.equal(when(reply('Dawn, not noon.', 'Date: Monday, 1 May, Year 417', 'Clock: 06:00')), 'Monday, 1 May, Year 417 · 06:00 · Late spring');
  assert.equal(when(reply('Morning.', 'Clock: 07:00')), 'Tuesday, 2 May, Year 417 · 07:00 · Late spring');
  // Past midnight is the next day, although the old date was written again.
  assert.equal(when(reply('Late.', 'Clock: 23:40'), reply('The bell strikes.', 'Date: Monday, 1 May, Year 417', 'Clock: 00:20')), 'Tuesday, 2 May, Year 417 · 00:20 · Late spring');
});

test('a date is corrected in either direction, and keeps the year and the week it leaves out', () => {
  for (const [line, want] of [['Date: Monday, 24 April, Year 417', 'Monday, 24 April, Year 417'], ['Date: 24 April', 'Monday, 24 April, Year 417'], ['Date: 3 June', 'Saturday, 3 June, Year 417'], ['Date: Friday, 5 May', 'Friday, 5 May, Year 417'],
    ['Date: two weeks later', 'Monday, 15 May, Year 417'], ['Date: three months later', 'Tuesday, 1 August, Year 417'], ['Date: a year later', 'Tuesday, 1 May, Year 418'], ['Date: +3 days', 'Thursday, 4 May, Year 417'], ['Date: the next week', 'Monday, 8 May, Year 417'],
    ['Weekday: Tuesday\nDay: 3\nMonth: June\nYear: 418', 'Tuesday, 3 June, Year 418'], ['Year: 420', 'Friday, 1 May, Year 420'], ['Date: 3 June\nYear: 420', '3 June, Year 420']]) assert.equal(when(reply('Then.', line)).split(' · ')[0], want, line);
  for (const [before, date, want] of [['Friday, 28 December, Year 417', '2 January', 'Wednesday, 2 January, Year 418'], ['Tuesday, 2 January, Year 418', '30 December', 'Saturday, 30 December, Year 417'], ['2026-12-23', 'January 3', '2027-01-03'],
    ['Monday, 14 Emberfall 812', '3 Frostmoon', '3 Frostmoon'], ['June 21st, 1924', 'July 3', 'July 3rd, 1924'], ['21st of June, 1924 (Saturday)', 'May 30', '30th of May, 1924 (Friday)']]) assert.equal(carryDate(before, date), want);
  for (const [date, on, want] of [['31 January, Year 417', { months: 1 }, '28 February, Year 417'], ['Day 12', { months: 2 }, 'Day 72'], ['Monday, 1 November, Year 417', { months: 3 }, 'Tuesday, 1 February, Year 418'],
    ['14 Emberfall 812', { months: 3 }, '14 Emberfall 812'], ['14 Emberfall 812', { years: 1 }, '14 Emberfall 813'], ['', { months: 1 }, '']]) assert.equal(moveDate(date, on), want);
});

test('the date, the time and the season a reply shows its reader win over its hidden update', () => {
  const header = '**Friday, 9 June, Year 417 | 08:30 | Early summer | Harbor**';
  assert.equal(when(reply(header + PROSE, 'Loc: Harbor')), 'Friday, 9 June, Year 417 · 08:30 · Early summer');
  assert.equal(when(reply(header + PROSE, 'Date: Tuesday, 2 May, Year 417', 'Season: Late spring', 'Clock: 15:00')), 'Friday, 9 June, Year 417 · 08:30 · Early summer');
  // The header stands at the start of the story: an update a little later in the day, or the next morning, is its end.
  assert.equal(when(reply(header + PROSE, 'Date: Friday, 9 June, Year 417', 'Season: Early summer', 'Clock: 11:00')), 'Friday, 9 June, Year 417 · 11:00 · Early summer');
  assert.equal(when(reply(header + PROSE, 'Date: Saturday, 10 June, Year 417', 'Clock: 07:00')), 'Saturday, 10 June, Year 417 · 07:00 · Early summer');
  // A status block at the end counts once a second reply has one: a notice on a wall shows a date too.
  const block = (day, time) => `${PROSE}Date: ${day} May, Year 417\nTime: ${time}\nPlace: Harbor`;
  assert.equal(when(reply(block(20, '09:00'), 'Clock: 14:30')), 'Monday, 1 May, Year 417 · 14:30 · Late spring');
  assert.equal(when(reply(block(20, '09:00'), 'Clock: 14:30'), reply(block(20, '09:10'), 'Clock: 14:40')), '20 May, Year 417 · 09:10 · Late spring');
  // A calendar of this world only, under the name it has there.
  const own = day => `### STATUS ###\nOld Reckoning Calendar: R812, Emberfall ${day}, Thornsday | Time: 15:24\nSeason: Summer\nLocation: Harbor${PROSE}`, told = ['Date: Thornsday, 14 Emberfall, Year 812', 'Season: Summer', 'Clock: 15:26'];
  assert.equal(when(reply(own(14), ...told)), 'Thornsday, 14 Emberfall, Year 812 · 15:26 · Summer');
  assert.equal(when(reply(own(21), ...told)), 'Thornsday, 21 Emberfall, Year 812 · 15:24 · Summer');
  // A count of days says nothing against a full date.
  assert.equal(when(reply(`[Day 12 | 16:00]${PROSE}`, 'Loc: Harbor')), 'Monday, 1 May, Year 417 · 16:00 · Late spring');
});

test('a reply without its hidden update, or cut off inside it, still tells the time it shows', () => {
  const bare = (text, name = 'Narrator') => ({ is_user: false, name, send_date: at(), swipe_id: 0, mes: text }), header = '**Friday, 9 June, Year 417 | 08:30 | Early summer | Harbor**';
  assert.equal(when(bare(header + PROSE)), 'Friday, 9 June, Year 417 · 08:30 · Early summer');
  assert.equal(when(bare(`${header}${PROSE}<!--\n<World_Update>\nDate: Friday, 9 June, Year 417\nClock: 08:31\nKai.Out`)), 'Friday, 9 June, Year 417 · 08:30 · Early summer');
  assert.equal(when(bare(`Then.${PROSE}`)), 'Monday, 1 May, Year 417 · 14:00 · Late spring');
  // Who is in the scene stays as it was, and a header from before a save by hand is old news.
  const chat = [says('Hi.'), START, reply('Mira waits.', 'Mira.Mood: calm'), bare(header + PROSE)], { view } = open(chat).world.view();
  assert.deepEqual(view.cast.map(person => [person.name, person.present]), [['Mira', true]]);
  const saved = open(chat, { 'world.savedAt': 4, 'demo.world.date': 'Monday, 3 July, Year 417', 'demo.world.clock': '10:00' }).world;
  assert.equal(saved.read().replies.filter(item => item.shown).length, 1);
  assert.notEqual(saved.view().view.scene.date, 'Friday, 9 June, Year 417');
});

test('only a header or a status block of the scene is read, in any language, and never a notice, a letter or speech', () => {
  for (const [text, want] of [[`🗓️ Monday, 1 May, Year 417 · 🕑 2:00 PM · 🌸 Late spring · 📍 Inn${PROSE}`, ['Monday, 1 May, Year 417', '14:00', 'Late spring']], [`1 мая, 417 год | 14:00 | Весна${PROSE}`, ['1 May, Year 417', '14:00']], [`Montag, 1. Mai, Jahr 417 | 14:00${PROSE}`, ['1 May, Year 417', '14:00']],
    [`Time: Late night | Weather: Rain | Location: Alley${PROSE}`, [undefined, '23:00']]]) { const seen = visibleScene(text); assert.deepEqual([seen.date, seen.clock, ...(want.length > 2 ? [seen.season] : [])], want, text.slice(0, 40)); }
  for (const text of [PROSE, `*The clock struck 9:00 — Monday had come.*${PROSE}`, `Dear Mira,\nMonday, 3 May. I write to you - 14:00 already - in haste.${PROSE}`, `"Meet me on 3 May | 14:00," the note said.${PROSE}`, `${PROSE}Event: Harvest Fair\nDate: 12 June\nTime: 14:00\nPlace: Square`,
    `HP: 10/20 | MP: 5/10${PROSE}`, `Mira: 14:00?\nTom: 3 May.\nMira: Really?${PROSE}`, `${PROSE}<!--\nDate: 3 May\nTime: 14:00\nPlace: Inn\n-->`, `${PROSE}<Blocks>\nDate: 3 May\nTime: 14:00\nPlace: Inn\n</Blocks>`, '']) assert.equal(visibleScene(text), null, text.trim().slice(0, 60));
  assert.equal(withVisibleScene(null, { clock: '10:00' }), null);
});

test('replies are asked for the date, the season and the time every time, with the roleplay deciding', async () => {
  const text = await open([says('Hi.'), START, says('It is winter here.')]).asked();
  assert.match(text, /Date, Season and Clock go into every block, changed or not, as the story stands when this reply ends\. The roleplay decides them, not the record: when the chat, Kai’s newest message or the visible reply says another day, month, year, season or time than the one recorded, write what the roleplay says\./);
  assert.match(text, /where it disagrees with what the chat has shown, the chat is right and this reply’s update corrects the record\./);
  assert.match(text, /When nothing else changed, the World_Update holds only Date, Season and Clock\./);
  assert.doesNotMatch(text, /It was saved after/);
  // What the player set by hand after the last reply is newer than the chat; one reply later it is not.
  const chat = [says('Hi.'), START, says('Go on.')], saved = { 'world.savedAt': 2 };
  assert.match(await open(chat, saved).asked(), /It was saved after the chat’s last reply, so what it says now is right, also against older messages\./);
  assert.doesNotMatch(await open([...chat, reply('On.', 'Clock: 14:10'), says('And?')], saved).asked(), /It was saved after/);
  // Without the clock or the date nothing asks for them.
  assert.match(await open(chat, { 'world.off': ['date', 'clock'] }).asked(), /^(?![\s\S]*(?:^Date:|^Clock:))[\s\S]*Season goes into every block[\s\S]*The roleplay decides it, not the record/m);
});
