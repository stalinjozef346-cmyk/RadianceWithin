// Standing: where the player stands with each character all in all. One more tracker of Bonds with a
// scale of its own, from -100 to 100, a title for every 25 points, and amounts that make a title
// something earned: a point or three a reply, a budget over about ten replies, one title at most for
// a great deed, 20 to 30 points for serious harm, and two titles for what cannot be forgiven.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIMIT_TEXT, bondsHistory, bondsPrompt, bondsReplyEntries, bondsTracked, bondsValues, parseBondsReply, projectBonds, shownFields, storedBonds, valueOf,
} from '../extension/ui/bonds-model.js';
import { STANDING_RULES, STANDING_TITLES, fallTo, normalizeStanding, renderStanding, standingOf, titleOf, titleRange } from '../extension/ui/standing.js';
import { bondsView, changeText, handleBondsAction } from '../extension/ui/bonds-panels.js';
import { renderCharacterState } from '../extension/ui/live-panels.js';
import { nameProblem } from '../extension/ui/bond-trackers.js';
import { renderStory, storyDefaults } from '../extension/ui/story-panels.js';
import { freshChatState, validateValues } from '../extension/ui/workspace-state.js';
import { carried } from '../extension/preferences.js';
import { branchValues } from '../extension/chat-branch.js';

const FIELDS = storyDefaults['blockFields.bonds'];
const block = lines => `Mira looks at you.\n\n<!--\n<Bonds_Update>\n${lines}\n</Bonds_Update>\n-->`;
// Each item is one story reply; the player writes between them.
const told = (list, from = 0) => list.flatMap((lines, n) => {
  if (!lines) return [];
  const message = { send_date: `s${from + n}`, mes: block(lines) };
  return bondsReplyEntries(message, parseBondsReply(message.mes), (from + n) * 2 + 1);
});
const at = Standing => [{ name: 'Mira', values: { Standing }, log: [] }];
const chat = (people = [], setting) => storedBonds({ 'bonds.people': people, 'bonds.standing': setting });
const project = (list, { people = [], setting, fields = FIELDS, ...options } = {}) => projectBonds(chat(people, setting), told(list), { fields, ...options });
const mira = view => view.people.find(person => person.name === 'Mira');
const standing = view => { const person = mira(view); return person ? valueOf(person, { label: 'Standing', type: 'standing', min: -100, max: 100 }) : null; };
// Where one line, or several lines of one reply, leave somebody who stood at `value`.
const after = (value, ...lines) => standing(project([lines.join('\n')], { people: at(value) }));
const last = view => mira(view).log.at(-1);

test('Every 25 points begin a title, and a title is reached only at its full number', () => {
  const expected = [[-100, 'Nemesis'], [-99.9, 'Hateful'], [-75, 'Hateful'], [-74.9, 'Distrusted'], [-50, 'Distrusted'], [-49, 'Disliked'], [-25, 'Disliked'], [-24, 'Stranger'], [-1, 'Stranger'], [0, 'Stranger'],
    [1, 'Stranger'], [24, 'Stranger'], [24.9, 'Stranger'], [25, 'Familiar'], [49, 'Familiar'], [49.9, 'Familiar'], [50, 'Acquaintance'], [74, 'Acquaintance'], [75, 'Trusted'], [99, 'Trusted'], [99.9, 'Trusted'], [100, 'Devoted']];
  for (const [value, title] of expected) assert.equal(titleOf(value), title, String(value));
  assert.equal(titleOf(null), '');
  assert.deepEqual([0, 1, 3, 4, 5, 8].map(titleRange), ['-100', '-99 to -75', '-49 to -25', '-24 to 24', '25 to 49', '100']);
});

test('An ordinary reply moves Standing by three points at most, and only with a reason', () => {
  assert.equal(after(10, 'Mira.Standing: +2 (you mended her roof)'), 12);
  const much = project(['Mira.Standing: +9 (you carried her bags)'], { people: at(10) });
  assert.deepEqual([standing(much), last(much).applied, last(much).requested, last(much).limit], [13, 3, 9, 'cap']);
  assert.equal(after(10, 'Mira.Standing: -12 (you mocked her cooking)'), 7);
  // Several lines of one reply share the three points.
  assert.equal(after(0, 'Mira.Standing: +2 (you helped)', 'Mira.Standing: +2 (you stayed late)'), 3);
  assert.equal(after(0, 'Mira.Standing: -2 (you snapped)', 'Mira.Standing: -2 (you swore)'), -3);
  const without = project(['Mira.Standing: +2'], { people: at(10) });
  assert.deepEqual([standing(without), without.unexplained], [10, 1]);
  // The title says where it stands, not why.
  assert.equal(after(10, 'Mira.Standing: +2 (Familiar)'), 10);
});

test('Standing is read in every form the story may write it', () => {
  assert.equal(after(30, 'Mira.Standing: 32 (you kept her secret)'), 32);
  assert.equal(after(30, 'Mira.Standing: 30 -> 32 (you kept her secret)'), 32);
  assert.equal(after(-30, 'Mira.Standing: -32 (you laughed at her)'), -32);
  assert.equal(after(-30, 'Mira.Standing: -32/100 (you laughed at her)'), -32);
  assert.equal(after(-30, 'Mira.Standing: -30 -> -32 (you laughed at her)'), -32);
  assert.equal(after(-30, 'Mira.Standing: -2 (you laughed at her)'), -32);
  assert.equal(after(30, 'Mira: Trust +1, Standing +2 (you kept her secret)'), 32);
  assert.equal(after(10, 'Mira: Standing -50 | unforgivable | you killed her brother'), -50);
  assert.equal(after(10, 'Mira.Standing: unforgivable (you killed her brother)'), -50);
  assert.equal(after(10, 'Mira.Standing: -50 (unforgivable: you killed her brother)'), -50);
  assert.equal(after(10, 'Mira.Standing (unforgivable): -50 (you killed her brother)'), -50);
  // A title in place of a number says which way, and moves no further than any other line.
  assert.equal(after(23, 'Mira.Standing: Stranger → Familiar (you kept her secret)'), 25);
  assert.equal(after(30, 'Mira.Standing: Familiar (you kept her secret)'), 30);
  assert.equal(after(-10, 'Mira.Standing: -10 → -8 (you kept her secret)'), -8);
  assert.equal(after(30, 'Mira.Standing: +2 → Familiar (you kept her secret)'), 32);
  // The word at the end of a reason is only a word, and a rise is never unforgivable.
  assert.equal(after(10, 'Mira.Standing: -2 (you called her cooking unforgivable)'), 8);
  assert.equal(after(10, 'Mira.Standing: +2 unforgivable (you hid the letter, and she laughed)'), 12);
  assert.equal(after(10, 'Mira.Standing: +30 unforgivable (it makes no sense)'), 13);
});

test('A great deed is worth one title at most, and not twice within about twenty replies', () => {
  assert.equal(after(0, 'Mira.Standing: +25 major (you pulled her from the river)'), 25);
  const more = project(['Mira.Standing: +60 major (you pulled her from the river)'], { people: at(0) });
  assert.deepEqual([standing(more), last(more).major, last(more).limit], [25, true, 'cap']);
  assert.equal(after(0, 'Mira.Standing: +15 major (you paid her debt)'), 15);
  const twice = project(['Mira.Standing: +25 major (you saved her)', 'Mira.Standing: +25 major (you saved her again)'], { people: at(0) });
  assert.deepEqual([standing(twice), last(twice).limit, last(twice).major], [28, 'cooldown', undefined]);
  const later = project(['Mira.Standing: +20 major (you saved her)', ...Array(19).fill(''), 'Mira.Standing: +20 major (you saved her son)'], { people: at(0) });
  assert.equal(standing(later), 40);
});

test('Serious harm costs 20 to 30 points at once, as often as it is done', () => {
  assert.equal(after(30, 'Mira.Standing: -24 major (you sold her out)'), 6);
  const little = project(['Mira.Standing: -5 major (you burned her shop)'], { people: at(30) });
  assert.deepEqual([standing(little), last(little).limit, last(little).major], [10, 'harm', true]);
  assert.equal(changeText(last(little)), 'Standing −20 · turning point');
  assert.equal(after(30, 'Mira.Standing: -80 major (you burned her shop)'), 0);
  // As much without the mark is no slip of the tongue.
  assert.equal(after(30, 'Mira.Standing: -20 (you burned her shop)'), 10);
  assert.equal(after(30, 'Mira.Standing: -19 (you were rude)'), 27);
  const again = project(['Mira.Standing: -20 major (you robbed her)', 'Mira.Standing: -20 major (you beat her son)'], { people: at(30) });
  assert.equal(standing(again), -10);
  // Not more than that in one reply, however many lines say it.
  assert.equal(after(30, 'Mira.Standing: -20 major (you robbed her)', 'Mira.Standing: -20 major (you struck her)'), 0);
});

test('What cannot be forgiven costs two titles, from wherever they stood', () => {
  const line = 'Mira.Standing: -50 unforgivable (you killed her brother)';
  const falls = [[100, 74], [80, 49], [75, 49], [60, 24], [30, -25], [25, -25], [24, -50], [10, -50], [0, -50], [-24, -50], [-25, -75], [-30, -75], [-60, -100], [-80, -100]];
  for (const [from, to] of falls) {
    assert.equal(after(from, line), to, `from ${from}`);
    assert.equal(STANDING_TITLES.indexOf(titleOf(to)), Math.max(0, STANDING_TITLES.indexOf(titleOf(from)) - 2), `titles from ${from}`);
    assert.ok(fallTo(from) < from);
  }
  const view = project([line], { people: at(10) });
  assert.deepEqual([last(view).applied, last(view).unforgivable, last(view).limit, view.limited], [-60, true, 'unforgivable', 0]);
  assert.equal(changeText(last(view)), 'Standing −60 · unforgivable');
  assert.match(LIMIT_TEXT.unforgivable, /two titles/);
  // Once for one reply, and whatever else the reply said of it comes on top of nothing.
  assert.equal(after(10, line, 'Mira.Standing: -20 unforgivable (and burned the house)'), -50);
  assert.equal(after(10, line, 'Mira.Standing: -20 major (and burned the house)'), -50);
  assert.equal(after(10, 'Mira.Standing: -3 (you threatened her)', line), -50);
  // The next one, in a later reply, costs two more.
  assert.equal(standing(project([line, 'Mira.Standing: -50 unforgivable (you killed her sister)'], { people: at(10) })), -100);
  assert.equal(after(-100, line), -100);
  // Other trackers take the mark as the turning point it is, within their own limits.
  assert.equal(mira(project(['Mira.Affection: -40 unforgivable (you killed her brother)'], { people: [{ name: 'Mira', values: { Affection: 60 }, log: [] }] })).values.Affection, 45);
});

test('First numbers say how they met, and never begin at the ends', () => {
  const first = lines => standing(project([lines]));
  assert.equal(first('Mira.Start: Affection 5, Trust 10, Standing 0 (you just met in a cafe)'), 0);
  assert.equal(first('Mira.Start: Affection 25, Trust 30, Standing 20 (you saved her from a bandit)'), 20);
  assert.equal(first('Mira.Start: Affection 0, Trust 0, Standing -20 (you robbed her)'), -20);
  assert.equal(first('Mira.Start: Standing -100 (you burned her village)'), -STANDING_RULES.start);
  assert.equal(first('Mira.Start: Standing 100 (your sister)'), STANDING_RULES.start);
  // Somebody from before Standing existed gets their first number, once.
  const people = [{ name: 'Mira', values: { Affection: 40, Trust: 50 }, log: [] }];
  const view = project(['Mira.Start: Standing 45 (three winters under one roof)', 'Mira.Start: Standing 80 (three winters under one roof)'], { people });
  assert.deepEqual([standing(view), mira(view).values.Affection, mira(view).values.Trust], [45, 40, 50]);
  assert.equal(standing(project([''], { people })), null);
  assert.match(bondsPrompt(project([''], { people }), { user: 'Kai' }), /^Mira: Affection 40\/100, .*Standing not set$/m);
});

// How many replies of the same treatment it takes from one title to the next.
function pace(line, wanted, most = 400) {
  const reached = {}, list = told(Array.from({ length: most }, () => line));
  projectBonds(chat(at(0)), list, { fields: FIELDS, onReply(index, view) {
    const title = titleOf(standing(view));
    if (wanted.includes(title)) reached[title] ??= (index + 1) / 2;
  } });
  return wanted.map(title => reached[title]);
}
test('Titles are earned slowly, lost a little faster, and neither within a scene', () => {
  const up = ['Familiar', 'Acquaintance', 'Trusted', 'Devoted'], down = ['Disliked', 'Distrusted', 'Hateful', 'Nemesis'];
  // As much as counts, and a point a reply: the budget of about ten replies makes them alike.
  const best = pace('Mira.Standing: +3 (you helped her)', up), steady = pace('Mira.Standing: +1 (you were kind)', up);
  const worst = pace('Mira.Standing: -3 (you insulted her)', down), sour = pace('Mira.Standing: -1 (you were curt)', down);
  if (process.env.PACE) console.log(JSON.stringify({ best, steady, worst, sour }));
  assert.ok(best[0] >= 30 && best[0] <= 33, String(best));
  assert.ok(steady[0] >= 30 && steady[0] <= 33, String(steady));
  for (const list of [best, steady, worst, sour]) for (let i = 1; i < 4; i++) assert.ok(list[i] - list[i - 1] >= 20, String(list));
  // Each title up takes at least as long as the one before it, and the last ones longer.
  assert.ok(best[1] - best[0] >= 28 && best[2] - best[1] > best[1] - best[0] && best[3] - best[2] > best[2] - best[1], String(best));
  assert.ok(worst[0] >= 20 && worst[0] < best[0] && worst[3] < best[3], String(worst));
  // Thirty insults in a row: disliked, not hated. Sixty kind replies: familiar, not trusted.
  const thirty = standing(project(Array(30).fill('Mira.Standing: -3 (you insulted her)'), { people: at(0) }));
  assert.equal(thirty, -36);
  const sixty = standing(project(Array(60).fill('Mira.Standing: +3 (you were kind)'), { people: at(0) }));
  assert.equal(sixty, 48);
});

test('Any ten replies together stay within the budget, and a deed or a crime is not held against it', () => {
  const view = project(Array(40).fill('Mira.Standing: +3 (you helped her)'), { people: at(0) }), log = mira(view).log;
  for (let from = 1; from < 80; from += 2) {
    const sum = log.filter(entry => entry.at >= from && entry.at < from + 20).reduce((all, entry) => all + entry.applied, 0);
    assert.ok(sum <= STANDING_RULES.rise + 1e-9, `${from}: ${sum}`);
  }
  assert.ok(view.held.some(item => item.field === 'Standing' && item.limit === 'budget'));
  assert.equal(standing(project([...Array(5).fill('Mira.Standing: +3 (you helped her)'), 'Mira.Standing: +25 major (you saved her)'], { people: at(0) })), 33);
  assert.equal(standing(project([...Array(6).fill('Mira.Standing: -3 (you insulted her)'), 'Mira.Standing: -20 major (you robbed her)'], { people: at(0) })), -32);
});

test('A rise counts for less once somebody already thinks highly of you', () => {
  assert.equal(after(50, 'Mira.Standing: +2 (you helped)'), 51.5);
  assert.equal(after(80, 'Mira.Standing: +2 (you helped)'), 81);
  assert.equal(after(50, 'Mira.Standing: +20 major (you saved her)'), 65);
  assert.equal(after(80, 'Mira.Standing: +25 major (you saved her)'), 92.5);
  assert.equal(after(80, 'Mira.Standing: -2 (you forgot her name)'), 78);
  assert.equal(after(99, 'Mira.Standing: +25 major (you saved her)'), 100);
  assert.equal(after(-99, 'Mira.Standing: -20 major (you robbed her)'), -100);
});

test('Every change is kept with its reply, so a swipe or an earlier reply shows what stood then', () => {
  const list = told(['Mira.Start: Affection 10, Trust 10, Standing 10 (you met on the road)', 'Mira.Standing: +2 (you shared your bread)', 'Mira.Standing: -50 unforgivable (you killed her brother)']);
  const seen = history => [1, 3, 5].map(index => history.at(index)[0].values.Standing);
  assert.deepEqual(seen(bondsHistory(chat(), list, { fields: FIELDS })), [10, 12, -50]);
  // The same once a save took all of it in.
  const saved = bondsValues(projectBonds(chat(), list, { fields: FIELDS }))['bonds.people'];
  const absorbed = list.map(entry => entry.key), tail = { index: 5, keys: absorbed.slice(-1) };
  assert.deepEqual(seen(bondsHistory(chat(saved), list, { fields: FIELDS, absorbed, tail, last: 5 })), [10, 12, -50]);
  assert.equal(standing(projectBonds(chat(saved), list, { fields: FIELDS, absorbed, tail })), -50);
  // A swipe of the last reply takes its fall back.
  assert.equal(standing(projectBonds(chat(), list.slice(0, 2), { fields: FIELDS })), 12);
  // The stored form keeps the marks.
  const kept = validateValues({ ...storyDefaults, 'bonds.people': saved })['bonds.people'][0];
  assert.deepEqual([kept.values.Standing, kept.log.at(-1).unforgivable, kept.log.at(-1).limit], [-50, true, 'unforgivable']);
});

test('The setting is stored with its titles, follows a chat, and an older chat starts with it on', () => {
  const fresh = freshChatState().values;
  assert.deepEqual(fresh['bonds.standing'], { on: true, titles: Array(9).fill('') });
  const old = { ...storyDefaults };
  delete old['bonds.standing'];
  assert.equal(validateValues(old)['bonds.standing'].on, true);
  assert.equal(standingOf({}).on, true);
  const own = { on: false, titles: ['Archenemy', '', '', '', 'Nobody', ' <b>Known  face</b> ', '', '', 'Devoted'] };
  assert.deepEqual(validateValues({ ...storyDefaults, 'bonds.standing': own })['bonds.standing'], { on: false, titles: ['Archenemy', '', '', '', 'Nobody', 'b Known face /b', '', '', ''] });
  assert.throws(() => normalizeStanding({ on: 'yes' }, { strict: true }), /bonds\.standing\.on/);
  assert.throws(() => normalizeStanding({ titles: [1] }, { strict: true }), /bonds\.standing\.titles/);
  assert.deepEqual(normalizeStanding({ on: 'yes', titles: [1, 'Foe'] }).titles.slice(0, 2), ['', 'Foe']);
  assert.ok(carried('bonds.standing'));
  assert.ok(branchValues(fresh, []).flat().includes('bonds.standing'));
});

test('Switched off, Standing is nowhere to be seen, and its numbers wait', () => {
  const off = { on: false, titles: [] }, people = [{ name: 'Mira', values: { Affection: 20, Standing: 40 }, log: [{ at: 2, kind: 'change', field: 'Standing', requested: 2, applied: 2, reason: 'you mended her roof' }] }];
  const view = project(['Mira.Affection: +2 (you smiled)'], { people, setting: off }), text = bondsPrompt(view, { user: 'Kai' });
  assert.doesNotMatch(text, /Standing|mended her roof|unforgivable/);
  assert.match(text, /same way for every tracker:/);
  assert.equal(mira(view).values.Standing, 40);
  assert.ok(!shownFields({ 'blockFields.bonds': FIELDS, 'bonds.standing': off }).some(field => field.type === 'standing'));
  const history = bondsHistory(chat(people, off), told(['Mira.Affection: +2 (you smiled)']), { fields: FIELDS });
  assert.doesNotMatch(JSON.stringify([history.fields, history.at(1)]), /Standing/);
  assert.equal(standing(project([''], { people })), 40);
  // On again, the story gets it back.
  assert.match(bondsPrompt(project([''], { people }), { user: 'Kai' }), /Standing 40 \(Familiar\)/);
});

test('The story reads Standing with its title, the chat’s own titles, and the sizes in a few lines', () => {
  const titles = [...STANDING_TITLES]; titles[5] = 'Known face'; titles[4] = 'Nobody';
  const people = [...at(32.6), { name: 'Tomas', values: { Standing: -3 }, log: [] }];
  const on = bondsPrompt(project([''], { people, setting: { on: true, titles } }), { user: 'Kai' }), off = bondsPrompt(project([''], { people, setting: { on: false } }), { user: 'Kai' });
  assert.match(on, /Standing 32 \(Known face\)/);
  assert.match(on, /Standing -3 \(Nobody\)/);
  assert.match(on, /Known face 25, Acquaintance 50/);
  assert.match(on, /less than 25 either way is Nobody\./);
  assert.match(on, /Name\.Start: .*Standing \[number\] \(why these numbers fit them\)/);
  assert.match(on, /\+25 major/);
  assert.match(on, /-20 to -30 major/);
  assert.match(on, /Name\.Standing: -50 unforgivable \(what happened\)/);
  assert.match(on, /kind words alone do not raise it reply after reply/);
  // About four characters to a token.
  assert.ok((on.length - off.length) / 4.2 <= 235, String(on.length - off.length));
  // Standing alone still works, without the rules of trackers that are not there.
  const alone = bondsPrompt(project([''], { people, fields: [] }), { user: 'Kai' });
  assert.match(alone, /^Mira: Standing 32 \(Familiar\)$/m);
  assert.doesNotMatch(alone, /One reply moves a tracker by 5/);
  assert.equal(bondsTracked({ ...freshChatState().values, 'blockFields.bonds': [] }), true);
});

test('A tracker of the player’s own named Standing stays as it is', () => {
  const fields = [{ label: 'Trust', type: 'meter', max: 100 }, { label: 'standing', type: 'meter', max: 50 }];
  const view = project(['Mira.Standing: +5 (you won the duel)'], { people: [{ name: 'Mira', values: { standing: 10 }, log: [] }], fields });
  assert.deepEqual(view.fields.map(field => field.type), ['meter', 'meter']);
  assert.equal(mira(view).values.standing, 12.5);
  assert.doesNotMatch(bondsPrompt(view, { user: 'Kai' }), /unforgivable|Nemesis/);
  assert.ok(nameProblem('Standing'), 'a new tracker cannot take the name');
  const values = { ...structuredClone(storyDefaults), 'world.currencies': [], 'blockFields.bonds': fields };
  assert.match(renderStory('bonds', { nativeMode: false, host: null, subtabs: {}, values }), /stays away while one of your trackers has that name/);
});

test('The slider keeps its title still and moves only the dot', () => {
  const html = renderStanding(32.6);
  assert.match(html, /role="meter".*aria-valuemin="-100" aria-valuemax="100" aria-valuenow="32" aria-valuetext="Familiar, 32 of 100" title="Familiar, 32 of 100"/);
  assert.match(html, /rw-standing-dot" style="left:66\.3%"/);
  assert.equal(html.match(/rw-standing-tick/g).length, 7);
  assert.match(renderStanding(-100), /left:0%"><\/span><\/span><\/div>$/);
  const unset = renderStanding(null);
  assert.match(unset, /is-unset/);
  assert.match(unset, />Not set</);
  assert.doesNotMatch(unset, /rw-standing-dot|role="meter"/);
  assert.match(renderStanding(5, ['', '', '', '', 'A "friend" & more']), /A &quot;friend&quot; &amp; more/);
});

test('The Bonds page switches Standing, renames its titles, and takes a number by hand', () => {
  const state = { nativeMode: false, host: null, subtabs: {}, values: { ...structuredClone(storyDefaults), 'world.currencies': [] } }, toasts = [], modals = [];
  const api = { state, toast: text => toasts.push(text), modal: options => modals.push(options), closeModal() {}, changed() {}, render() {} };
  assert.match(renderStory('bonds', state), /rw-standing/);
  handleBondsAction('bonds:titles', { dataset: {} }, api);
  assert.equal(modals.at(-1).body.match(/name="standing-title"/g).length, 9);
  const inputs = STANDING_TITLES.map(value => ({ value })), root = { closest: () => ({ querySelectorAll: () => inputs }), dataset: {} };
  inputs[5].value = 'Known face';
  handleBondsAction('bonds:titles-save', root, api);
  assert.deepEqual(state.values['bonds.standing'], { on: true, titles: ['', '', '', '', '', 'Known face', '', '', ''] });
  assert.match(renderStory('bonds', state), /rw-standing-title">Known face</);
  handleBondsAction('bonds:titles-default', root, api);
  assert.equal(inputs[5].value, 'Familiar');
  handleBondsAction('bonds:standing', { dataset: {} }, api);
  assert.equal(state.values['bonds.standing'].on, false);
  assert.doesNotMatch(renderStory('bonds', state), /class="rw-standing/);
  assert.equal(bondsView(state).people[0].values.Standing, 2);
  handleBondsAction('bonds:standing', { dataset: {} }, api);
  // By hand: from -100 to 100, and it counts as written.
  const save = value => handleBondsAction('bonds:person-save', { dataset: {}, closest: () => ({
    querySelector: selector => /bond-name/.test(selector) ? { value: 'The ferryman' } : /data-person/.test(selector) ? { dataset: { person: 'The ferryman' } } : null,
    querySelectorAll: () => [{ value, validity: { badInput: false }, dataset: { bondField: 'Standing' } }] }) }, api);
  save('-140');
  assert.match(toasts.at(-1), /Enter Standing from −100 to 100\./);
  save('-60');
  assert.equal(state.values['bonds.people'].find(person => person.name === 'The ferryman').values.Standing, -60);
});

test('The bar under a reply shows one slider for each person, never a meter for Standing', () => {
  const view = project(['Mira.Start: Affection 20, Trust 30, Standing 10 (you met on the road)', 'Mira.Standing: -50 unforgivable (you killed her brother)\nTomas.Trust: +1 (you paid him)']);
  const html = renderCharacterState({ bonds: { fields: view.fields, people: view.people, here: view.people, starting: [{ name: 'Sela', starting: true, present: true, values: {}, log: [] }], known: true, at: 3 } });
  assert.equal(html.match(/class="rw-standing[ "]/g).length, 3);
  assert.match(html, /rw-standing-title">Distrusted</);
  assert.equal(html.match(/rw-standing-title">Not set</g).length, 2);
  assert.doesNotMatch(html, /<span>Standing<\/span><strong>/);
  assert.match(html, /<strong>Standing −60 · unforgivable<\/strong><span>you killed her brother<\/span>/);
  const off = project([''], { people: at(20), setting: { on: false } });
  assert.doesNotMatch(renderCharacterState({ bonds: { fields: off.fields, people: off.people, here: off.people, at: 1 } }), /rw-standing/);
});
