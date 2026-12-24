// What Bonds, Quests & Tasks, Abilities, Player Reputation and Planted Seeds must not lose:
// a second quest much like the first, a deadline that runs out, major bond changes however
// they are marked, full-width marks, sums written the local way and short texts in Chinese,
// Japanese and Korean.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachQuests, createQuestsReader } from '../extension/native-quests.js';
import { handleQuestAction, renderQuestHUD, renderQuests } from '../extension/ui/quest-state.js';
import { normalizeQuests } from '../extension/ui/quest-model.js';
import { dueShown, parseQuestsReply, projectQuests, questsPrompt } from '../extension/ui/quest-tracking.js';
import { bondsPrompt, bondsReplyEntries, parseBondsReply, projectBonds } from '../extension/ui/bonds-model.js';
import { parseAbilitiesReply } from '../extension/ui/abilities-model.js';
import { fameReplyEntries, parseFameReply, projectFame } from '../extension/ui/reputation-tracking.js';
import { parseSeedsReply } from '../extension/ui/seeds-model.js';
import { storyDefaults } from '../extension/ui/story-panels.js';
import { freshChatState } from '../extension/ui/workspace-state.js';

const hidden = (tag, body) => `She nods.\n<!--\n<${tag}>\n${body}\n</${tag}>\n-->`;
const me = () => ({ is_user: true, mes: '…' });
const reply = (n, ...blocks) => ({ is_user: false, send_date: `d${n}`, swipe_id: 0, mes: blocks.join('\n') });
const quests = (...bodies) => projectQuests([], createQuestsReader()(bodies.flatMap((body, n) => [me(), reply(n, hidden('Quests_Update', body))])), { playerNames: ['Ari'] }).records;
const titles = list => list.map(quest => quest.title).sort();

test('a second quest much like an open one gets its own place, and the same one said again does not', () => {
  for (const [one, two] of [['Deliver the sealed letter to Harrow', 'Deliver the sealed crate to Harrow'], ['Clear the wolves from the north pass', 'Clear the bandits from the north pass'],
    ['Trial of the Flame: Part 1', 'Trial of the Flame: Part 2'], ['Trial of the Flame', 'Trial of the Flame: Part 2'], ['Trial of the Flame I', 'Trial of the Flame II'], ['The Trial', 'The second Trial'],
    ['Принести воды из колодца', 'Принести верёвку из колодца'], ['Przynieś wodę ze studni', 'Przynieś linę ze studni']]) {
    for (const verb of ['Accepted', 'Offered']) {
      const list = quests(`${verb}: ${one} | Type: Quest | From: Mira | Goal: Do the first thing 0/1`, `${verb}: ${two} | Type: Quest | From: Mira | Goal: Do the second thing 0/1`);
      assert.deepEqual(titles(list), [one, two].sort(), `${verb} ${two}`);
      assert.equal(list[0].objectives[0].text, 'Do the second thing');
    }
    // Taken on without its fields, while the first is under way.
    if (!two.startsWith(one)) assert.deepEqual(titles(quests(`Accepted: ${one} | From: Mira | Goal: Do the first thing 0/1`, `Accepted: ${two} (Ari agreed)`)), [one, two].sort(), `bare ${two}`);
  }
  // One title inside the other, but about something else.
  assert.equal(quests('Accepted: Find the cat | From: Mira | Goal: Cat found 0/1', "Accepted: Find the cat's owner | From: Mira | Goal: Ask at the market 0/3").length, 2);
  // The same request in fuller or shorter words is still one.
  assert.equal(quests('Offered: Deliver the letter | From: Mira | Goal: Letter delivered to Harrow 0/1', 'Accepted: Deliver the sealed letter to Harrow | From: Mira | Goal: Deliver the letter 0/1').length, 1);
  const [cat] = quests('Offered: Find the lost cat of Mira | From: Mira | Goal: Cat found 0/1', "Accepted: Find Mira's lost cat (Ari said yes)");
  assert.deepEqual([cat.title, cat.status], ['Find the lost cat of Mira', 'active']);
  // Progress of Part 2 never counts for Part 1.
  assert.deepEqual(quests('Accepted: The Flame, Part 1 | From: Mira | Goal: Torch lit 0/1', 'Completed: The Flame, Part 2 | Why: done').map(quest => quest.status), ['active']);
});

test('a quest title keeps the quotation marks inside it and loses only a pair round all of it', () => {
  for (const [raw, title] of [['The "Old Gate"', 'The "Old Gate"'], ['"Old Gate" and "New Gate"', '"Old Gate" and "New Gate"'], ['"Find the cat"', 'Find the cat'], ['"The "Old Gate""', 'The "Old Gate"'],
    ['“Find the cat”', 'Find the cat'], ['„Zaginiona karawana”', 'Zaginiona karawana'], ['Die „verschwundene Karawane“', 'Die „verschwundene Karawane“'], ['„Die Mühle“', 'Die Mühle'], ['»Die Karawane«', 'Die Karawane'],
    ['Дело «Ромашка»', 'Дело «Ромашка»'], ['「消えた隊商」', '消えた隊商'], ['「消えた隊商」の謎', '「消えた隊商」の謎'], ['Find the cat"', 'Find the cat'], ['‚Der Turm‘', 'Der Turm']])
    assert.equal(parseQuestsReply(hidden('Quests_Update', `Accepted: ${raw} | Goal: a 0/1`)).ops[0].title, title);
  // With or without its marks it is the same quest.
  assert.deepEqual(quests('Accepted: The "Old Gate" | From: Mira | Goal: Gate opened 0/1', 'Progress: The Old Gate | Goal: Gate opened 1/1').map(quest => quest.status), ['ready']);
});

const PARCEL = due => hidden('Quests_Update', `Accepted: Bring the parcel back | Type: Quest | From: Orr | Goal: Parcel found 0/1 | Due: ${due}`);
const world = (date, clock) => hidden('World_Update', `Date: ${date}\nClock: ${clock}`);
function host(chat) {
  const slot = [], events = new Map(), types = ['GENERATION_STARTED', 'CHAT_COMPLETION_SETTINGS_READY', 'GENERATION_STOPPED', 'CHAT_CHANGED'];
  const ctx = { chat, name1: 'Ari', eventTypes: Object.fromEntries(types.map(name => [name, name])), setExtensionPrompt: (...args) => slot.push(args),
    eventSource: { on: (name, fn) => events.set(name, [...(events.get(name) || []), fn]), off() {} } };
  const values = { ...storyDefaults, ...freshChatState().values, 'questState.records': [], 'world.runClock': false };
  const quest = attachQuests({ getContext: () => ctx, currentScope: () => 'A', storage: { getItem: () => JSON.stringify({ values }) }, isReleaseSelected: async () => true });
  const sent = async (type = 'normal') => { for (const fn of events.get('GENERATION_STARTED')) await fn(type, {}, false); return /Due: .*/.exec(slot.at(-1)[1])?.[0]; };
  return { quest, sent, values };
}

test('a deadline counts down from the day it was given, for the story, the page and the window', async () => {
  const chat = [me(), reply(1, PARCEL('within 5 days'), world('1 May, Year 417', '21:05')), me(), reply(2, world('3 May, Year 417', '08:00')), me()];
  const { quest, sent, values } = host(chat);
  assert.equal(await sent(), 'Due: within 5 days (said on 1 May, Year 417 · 21:05; due by 6 May, 3 days left)');
  const window = () => renderQuestHUD({ nativeMode: true, values: { ...values, ...quest.view() } });
  assert.match(window(), /<span title="within 5 days">.*?Due 6 May · 3 days left<\/span>/);
  chat.push(reply(3, world('6 May, Year 417', '08:00')), me());
  assert.equal(await sent(), 'Due: within 5 days (said on 1 May, Year 417 · 21:05; due today)');
  assert.match(window(), />Due today</);
  // Said again with the same terms, it does not start over; new terms do.
  chat.push(reply(4, hidden('Quests_Update', 'Updated: Bring the parcel back | Due: Within 5 days (said on 1 May, Year 417 · 21:05; due today) | Why: Orr asked again'), world('20 May, Year 417', '08:00')), me());
  assert.equal(await sent(), 'Due: within 5 days (said on 1 May, Year 417 · 21:05; its time has passed: it was due by 6 May, 14 days ago)');
  assert.match(window(), /class="is-late" title="within 5 days">.*?Overdue since 6 May</);
  chat.push(reply(5, hidden('Quests_Update', 'Updated: Bring the parcel back | Due: tomorrow at 14:00 | Why: Orr gave more time'), world('20 May, Year 417', '09:00')), me());
  assert.equal(await sent(), 'Due: tomorrow at 14:00 (said on 20 May, Year 417 · 09:00; due by 21 May, 14:00, 1 day left)');
  // A swipe of that reply does not know its new terms.
  chat.pop();
  assert.match(await sent('swipe'), /^Due: within 5 days/);
  quest.dispose();
});

test('a deadline nobody can count stays as it was said, and a closed quest has none running', () => {
  const [record] = normalizeQuests([{ ...quests('Accepted: Fix the roof | From: Mira | Goal: Roof fixed 0/1 | Due: before the wedding')[0], dueFrom: '1 May, Year 417' }], { strict: true });
  const now = '9 May, Year 417 · 10:00', shown = quest => dueShown(quest, now).text;
  assert.equal(shown(record), 'before the wedding');
  assert.match(questsPrompt({ records: [record] }, { now }), /Due: before the wedding \(said on 1 May, Year 417\)/);
  assert.equal(shown({ ...record, deadline: 'by 12 May', dueFrom: '' }), 'Due 12 May · 3 days left');
  assert.equal(shown({ ...record, deadline: 'within 3 days', dueFrom: '' }), 'within 3 days');
  assert.equal(shown({ ...record, deadline: 'within 3 days', status: 'completed' }), 'within 3 days');
  assert.equal(dueShown({ ...record, deadline: 'within 3 days' }, '').text, 'within 3 days');
  assert.equal(dueShown({ ...record, deadline: 'within 3 days', dueFrom: 'Day 4' }, 'Day 6 · 10:00').text, 'Due Day 7 · 1 day left');
  assert.equal(dueShown({ ...record, deadline: 'tonight', dueFrom: '1 May · 20:00' }, '2 May · 01:00').text, 'Due tonight');
  // Without a deadline no start is kept.
  assert.equal('dueFrom' in normalizeQuests([{ ...record, deadline: '' }], { strict: true })[0], false);
});

test('the page counts too, and a deadline kept by the author goes on from when it was given', async () => {
  const chat = [me(), reply(1, PARCEL('within 5 days'), world('1 May, Year 417', '21:05')), me(), reply(2, world('3 May, Year 417', '08:00'))];
  const { quest, values } = host(chat), { createWorldReader } = await import('../extension/native-world.js');
  const worldState = { replies: createWorldReader()(chat), latest: chat.length, user: 'Ari' };
  const state = { nativeMode: true, values: { ...values }, host: { storyUpdates: { reports: [] }, releaseStatus: { state: 'ready' }, worldState, get quests() { return JSON.parse(JSON.stringify(quest.read())); } } };
  assert.match(renderQuests(state), /Due 6 May · 3 days left/);
  await null;
  const html = renderQuests(state), tag = html.match(/<button[^>]*data-action="quest:progress"[^>]*>/)[0];
  const dataset = Object.fromEntries([...tag.matchAll(/data-([a-z-]+)="([^"]*)"/g)].map(match => [match[1].replace(/-(\w)/g, (_, c) => c.toUpperCase()), match[2]]));
  handleQuestAction(dataset.action, { dataset }, { state, changed() {}, render() {}, closeModal() {}, modal() {}, navigate() {}, toast() {} });
  assert.equal(state.values['questState.records'][0].dueFrom, '1 May, Year 417 · 21:05');
  await null;
  assert.match(renderQuests(state), /Due 6 May · 3 days left/);
  quest.dispose();
});

const FIELDS = [{ label: 'Affection', type: 'meter', max: 100, start: 20 }, { label: 'Trust', type: 'meter', max: 100, start: 30 }];
const bonds = body => { const message = reply(1, hidden('Bonds_Update', body)); return projectBonds({ people: [], base: { Affection: 20, Trust: 30 } }, bondsReplyEntries(message, parseBondsReply(message.mes), 1), { fields: FIELDS, playerNames: ['Ari'] }); };
const change = body => { const entry = bonds(body).people[0]?.log[0]; return entry ? [entry.applied, entry.reason, !!entry.major] : null; };

test('a major bond change counts wherever the word stands, and the instruction shows where', () => {
  for (const value of ['+8 major (you pulled her out)', '+8 (major: you pulled her out)', '+8 (you pulled her out) major', '+8 (you pulled her out). Major.', '+8 (you pulled her out; major)', '+8 (you pulled her out, a major turning point)',
    'major +8 (you pulled her out)', '(major): +8 (you pulled her out)', '+8 | major | you pulled her out', '+8 | you pulled her out | major', '+8 (major) (you pulled her out)', '+8, major (you pulled her out)', '+8 [major] (you pulled her out)',
    '+8 major - you pulled her out', '+8 major you pulled her out', '+8 (major turning point: you pulled her out)', '30/100 (+8 major: you pulled her out)', 'major (+8 you pulled her out)'])
    assert.deepEqual(change(`Juno.Trust: ${value}`), [8, 'you pulled her out', true], value);
  assert.deepEqual(change('Juno.Trust (major): +8 (you pulled her out)'), [8, 'you pulled her out', true]);
  assert.deepEqual(change('Juno: Trust +8 | major | you pulled her out'), [8, 'you pulled her out', true]);
  assert.deepEqual(change('Juno.Trust: (major) -12 (you lied)'), [-12, 'you lied', true]);
  // The word in a sentence is only a word.
  assert.deepEqual(change('Juno.Trust: +1 (he was promoted to major)'), [1, 'he was promoted to major', false]);
  assert.match(bondsPrompt({ fields: projectBonds({}, [], { fields: FIELDS }).fields, people: [] }, { user: 'Ari' }), /Name\.Field: \+8 major \(what happened\)/);
});

test('a reason may have brackets inside it, come in two brackets or never be closed', () => {
  for (const [value, reason] of [['+2 (he smiled (a little))', 'he smiled (a little)'], ['+2 (he smiled) (a little)', 'he smiled; a little'], ['+2 (he smiled (a little)', 'he smiled (a little)'], ['+2 (he smiled) because he was glad', 'he smiled; because he was glad'], ['+2 — he smiled (a little)', 'he smiled; a little']])
    assert.deepEqual(change(`Juno.Trust: ${value}`), [2, reason, false], value);
  assert.deepEqual(change('Juno: Trust +2 (he smiled; a little) | Affection +1 (warm)'), [2, 'he smiled; a little', false]);
  const known = bonds('Kai.Known: Affection 10, Trust 5 (met once (briefly))').people[0];
  assert.deepEqual([known.values, known.log[0].reason], [{ Affection: 10, Trust: 5 }, 'met once (briefly)']);
  // Text fields keep what they say.
  assert.deepEqual(parseBondsReply(hidden('Bonds_Update', 'Juno.Status: a major ally (she said so (twice))\nJuno.Wounds: 3 major wounds (she fell)')).ops.map(op => [op.text, op.reason]), [['a major ally', 'she said so (twice)'], ['3 major wounds', 'she fell']]);
});

test('one or two Chinese, Japanese or Korean words are a whole reason and a whole seed', () => {
  for (const reason of ['感謝', '道歉', '笑', '谢谢', '고마움', 'お礼']) assert.deepEqual(change(`Emilia.Trust: +2 (${reason})`), [2, reason, false], reason);
  for (const reason of ['なし', '无', '없음', 'ok', 'xx']) assert.equal(change(`Emilia.Trust: +2 (${reason})`), null, reason);
  const seed = line => { const read = parseSeedsReply(hidden('Seeds_Update', line)); return [read.ops.map(op => [op.kind, op.what, op.when]), read.dropped]; };
  for (const what of ['山贼来袭', '습격', '使者が来る']) assert.deepEqual(seed(`Planted: S1 | threat | ${what} | When: within 3 days`), [[['threat', what, 'within 3 days']], 0]);
  assert.deepEqual(seed('Planted: S1 | 威胁 | 山贼来袭 | When: tomorrow'), [[['threat', '山贼来袭', 'tomorrow']], 0]);
  assert.deepEqual(seed('Planted: S1 | threat | Raid | When: tomorrow'), [[], 1]);
});

test('full-width marks and digits read as plain ones', () => {
  const wide = text => text.replace(/: /g, '：').replace(/ \| /g, '｜').replace(/; /g, '；').replace(/ \(/g, '（').replace(/\)/g, '）').replace(/\+/g, '＋').replace(/(\d)\/(\d)/g, '$1／$2').replace(/\d/g, digit => String.fromCharCode(digit.charCodeAt(0) + 0xfee0));
  for (const [tag, read, body] of [
    ['Bonds_Update', parseBondsReply, 'エミリア.Trust: +2 (約束を守った)\nエミリア.Known: Affection 40, Trust 45 (幼なじみ)'],
    ['Quests_Update', parseQuestsReply, 'Accepted: 消えた隊商 | Type: Quest | From: エミリア | Goal: 足跡を見つける 0/3; 宿屋に戻る | Reward: 銀貨50枚 | Due: within 3 days\nProgress: 消えた隊商 | Goal: 足跡を見つける 2/3\nCompleted: 消えた隊商 (見つけた)'],
    ['Abilities_Update', parseAbilitiesReply, 'Learned: 炎の槍 | Type: Spell | Does: 炎の槍を放つ\nRevealed: 炎の槍 -> ミラ (見た)\nUsed: 炎の槍 (盗賊)'],
    ['Fame_Update', parseFameReply, 'Deed: 商人を救った | Among: 村人たち | Seen as: admired | Weight: major | Source: 目撃者\nBounty: 生け捕り | Among: 衛兵 | Amount: 200 銀貨'],
  ]) {
    const plain = read(hidden(tag, body)), full = read(hidden(tag, wide(body)));
    assert.ok(plain.ops.length > 1 && !plain.dropped, tag);
    assert.deepEqual([full?.ops, full?.dropped], [plain.ops, 0], tag);
  }
  // A person keeps the name the World State lists.
  assert.equal(parseBondsReply(hidden('Bonds_Update', 'エミリア（幼少）.Trust：+2（笑った）')).ops[0].name, 'エミリア（幼少）');
  assert.deepEqual(parseFameReply(hidden('Fame_Update', 'Deed: 商人を救った | Among: 村人たち、衛兵隊')).ops[0].groups, ['村人たち', '衛兵隊']);
});

test('a bounty is read as Wealth reads money', () => {
  const bounty = (amount, currencies = []) => { const message = reply(1, hidden('Fame_Update', `Bounty: Dead or alive | Among: Guard | Amount: ${amount} | Issuer: Captain`)); const { bounty: item } = projectFame({ audiences: [], records: [] }, fameReplyEntries(message, parseFameReply(message.mes), 1), { playerNames: ['Ari'], people: [], currencies }).records[0]; return [item.amount, item.currency]; };
  for (const [said, amount, currency] of [['100 silver', 100, 'silver'], ['1.250 Silber', 1250, 'Silber'], ['12,5 srebra', 12.5, 'srebra'], ['1 250 srebra', 1250, 'srebra'], ['銀貨200枚', 200, '銀貨'], ['200枚の銀貨', 200, '銀貨'], ['２００ 銀貨', 200, '銀貨'], ['٢٠٠ فضة', 200, 'فضة'],
    ['1,250.75 credits', 1250.75, 'credits'], ['2 million credits', 2000000, 'credits'], ['10 gold and a horse', 10, 'gold'], ['500 gold for his head', 500, 'gold for his head'], ['1.250', 1250, 'coins'], ['not stated', 0, 'coins']])
    assert.deepEqual(bounty(said), [amount, currency], said);
  assert.deepEqual(bounty('15 silver', ['silver coins']), [15, 'silver coins']);
});
