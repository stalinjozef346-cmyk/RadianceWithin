// Rivals in the story: reading reports from replies, the projection over the
// stored rivals, what the AI receives, own edits next to story reports, the
// switches, and the ties to the other systems.
import test from 'node:test';
import assert from 'node:assert/strict';
import { knownOf, parseRivalsReply, projectRivals, rivalNames, rivalsPrompt, rivalsReplyEntries, rivalsView, storyMarks } from '../extension/ui/rivals-tracking.js';
import { RIVAL_LIMITS, acceptRivalProposal, addRivalProposal, applyRivalEvent, exampleRivalProposal, findRivalByName, declineRivalProposal, dismissStoryMarks, normalizeRivalData, removeRival, rivalPlayerPartners } from '../extension/ui/rival-model.js';
import { attachRivals, nearRivals } from '../extension/native-rivals.js';
import { attachReputation } from '../extension/native-reputation.js';
import { handleRivalAction, invalidateRivalTransientState, renderRivals } from '../extension/ui/rivals.js';
import { freshChatState, normalizeState, validateValues } from '../extension/ui/workspace-state.js';
import { withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { carried } from '../extension/preferences.js';
import { TAB_PAGES } from '../extension/host-world-card.js';

const block = lines => `The story goes on.\n\n<!--\n<Rivals_Update>\n${[].concat(lines).join('\n')}\n</Rivals_Update>\n-->`;
const entries = (lines, index = 1, date = `d${index}`) => { const mes = block(lines); return rivalsReplyEntries({ send_date: date, mes }, parseRivalsReply(mes), index); };
const OPTIONS = { playerNames: ['Natsuki Subaru'], timeAt: index => `day ${index}`, placeAt: index => `place ${index}` };
const JULIUS = 'Julius Juukulius.New: envious | Cause: competition | Tie: acquaintance | Said: "I will not lose to a man like you." | Wants: to prove what a knight is worth';
// One list of lines per reply; replies sit at messages 2, 4, 6…
const story = (...replies) => projectRivals(undefined, replies.flatMap((lines, n) => entries(lines, n * 2 + 1)), OPTIONS);
const accepted = () => { const { data } = story([JULIUS]); return acceptRivalProposal(data, data.proposals[0].id); };
const after = (lines, data = accepted(), options = {}) => projectRivals(data, [].concat(...lines.map((item, n) => entries(item, n * 2 + 11))), { ...OPTIONS, ...options });
const only = view => view.data.established[0];

test('Someone who sets out to be a rival waits for your decision, ready to accept; a reply alone makes nobody a rival', () => {
  const view = story([JULIUS]), waiting = view.data.proposals[0];
  assert.equal(view.data.established.length, 0);
  assert.deepEqual([waiting.profile.name, waiting.approach, waiting.origin, waiting.existing.basis, waiting.existing.relationship, waiting.existing.reference], ['Julius Juukulius', 'envious', 'story', 'competition', 'acquaintance', 'Reply 2 of this chat']);
  assert.equal(waiting.existing.moment, '"I will not lose to a man like you."');
  assert.equal(waiting.grounding.motive, 'to prove what a knight is worth');
  assert.deepEqual(rivalsView({}, view).proposals[0].issues, []);
  assert.deepEqual(view.events, [{ kind: 'proposed', at: 2, name: 'Julius Juukulius' }]);
  // The same person again, in full or by first name, is no second proposal.
  assert.equal(story([JULIUS], ['Julius.New: hostile | Said: he glared']).data.proposals.length, 1);
  // Named after the colon, or over several lines, reads the same.
  assert.equal(story(['New: Julius | Approach: envious | Said: He swore to win.']).data.proposals[0].approach, 'envious');
  const spread = story(['Julius.New: hostile', 'Cause: grudge', 'Said: He spat at your feet.', 'Wants: revenge']).data.proposals[0];
  assert.deepEqual([spread.approach, spread.existing.basis, spread.existing.moment, spread.grounding.motive], ['hostile', 'grudge', 'He spat at your feet.', 'revenge']);
});

test('Teasing, a partner, the player, an empty answer and the echoed template propose nobody', () => {
  const template = rivalsPrompt({ established: [], proposals: [] }, { user: 'Subaru' }).match(/<Rivals_Update>\n([\s\S]*?)<\/Rivals_Update>/)[1].trim().split('\n');
  for (const lines of [['None'], ['No new rivals.'], ['Nothing changed'], template, ['Ram.New: friendly | Cause: teasing | Said: "Barusu is slow."'], ['Rem.New: friendly | Tie: girlfriend | Said: "I will outcook you."'],
    ['Subaru.New: hostile | Said: he shouted'], ['Natsuki Subaru.New: friendly | Said: he vowed']]) {
    assert.deepEqual(story(lines).data.proposals, [], lines[0]);
  }
  assert.equal(story(template).dropped, 0);
  assert.equal(story(['Felt.New: envious | Cause: envy']).dropped, 1); // Nothing says what they did.
  const tree = { 'familyTree.bots': [{ members: [{ id: 'me', kind: 'user', name: 'You' }, { id: 'e', kind: 'custom', name: 'Emilia Tivey' }], relations: [{ from: 'me', to: 'e', type: 'partner' }] }] };
  const partner = projectRivals(undefined, entries(['Emilia.New: friendly | Said: She vowed to win the race.']), { ...OPTIONS, partners: rivalPlayerPartners(tree) });
  assert.deepEqual([partner.data.proposals.length, partner.events[0].kind], [0, 'partner']);
});

test('What happens with a rival is written into their history once, with what it changed, when and where', () => {
  const view = after([['Julius.Event: Beat you in the training yard | Kind: contest | About: You lost every exchange but stood up each time.', 'Julius.Approach: friendly (he respects your nerve)', 'Julius.Learned: fights with six spirits']]);
  const [event] = only(view).events, known = knownOf(only(view));
  assert.equal(only(view).events.length, 1);
  assert.deepEqual([event.kind, event.at, event.by, event.storyTime, event.source], ['contest', 12, 'story', 'day 11', 'Reply 12']);
  assert.match(event.summary, /stood up each time\. He respects your nerve\. Learned: fights with six spirits|stood up each time\. He respects your nerve Learned/);
  assert.deepEqual([known.approach, known.skills, known.lastSeen], ['friendly', 'fights with six spirits', 'place 11 · day 11']);
  assert.equal(view.lastUpdate, 12);
  // The same headline in the next reply is the same event; a new skill adds to the old one.
  const again = after([['Julius.Event: Beat you in the training yard | Kind: contest'], ['Julius.Event: Beat you in the training yard'], ['Julius.Learned: weak to fire'], ['Julius.Learned: weak to fire']]);
  assert.deepEqual(only(again).events.map(item => item.title), ['Beat you in the training yard', 'Learned more about them']);
  const both = after([['Julius.Learned: six spirits'], ['Julius.Learned: weak to fire']]);
  assert.equal(knownOf(only(both)).skills, 'six spirits; weak to fire');
  // Hearing about someone is not seeing them.
  assert.equal(knownOf(only(after([['Julius.Learned: he was knighted at fifteen']]))).lastSeen, '');
  assert.equal(knownOf(only(after([['Julius.Seen: the capital gate']]))).lastSeen, 'the capital gate · day 11');
});

test('Approach, role and condition follow the story, each only when it changed', () => {
  const read = line => knownOf(only(after([[line]])));
  for (const [line, key, value] of [['Julius.Role: ally (you saved his brother)', 'role', 'ally'], ['Julius.Role: villain (he joined the cult)', 'role', 'villain'], ['Julius.Condition: injured (a broken arm)', 'condition', 'injured'],
    ['Julius.Condition: dead (the whale)', 'condition', 'deceased'], ['Julius.Condition: presumed dead', 'condition', 'missing'], ['Julius.Condition: over (they shook hands)', 'condition', 'retired'], ['Julius.Approach: friendship (he asked to be friends)', 'approach', 'friendship']]) assert.equal(read(line)[key], value, line);
  const same = after([['Julius.Approach: envious']]);
  assert.equal(only(same).events.length, 0);
  const healed = after([['Julius.Condition: injured (a cut)'], ['Julius.Condition: no longer injured']]);
  assert.deepEqual(only(healed).events.map(item => item.title), ['Injured', 'Back in action']);
  // An ended rivalry can start again; a dead rival stays dead.
  assert.equal(knownOf(only(after([['Julius.Condition: over'], ['Julius.New: hostile | Said: "This time I will not forgive you."']]))).condition, 'active');
  assert.equal(knownOf(only(after([['Julius.Condition: dead'], ['Julius.New: hostile | Said: a ghost']]))).condition, 'deceased');
  // Someone who is no rival here is said, not guessed; an unreadable value is counted.
  const other = after([['Reinhard.Event: Won the duel', 'Julius.Condition: purple']]);
  assert.deepEqual([other.events[0].kind, other.events[0].name, other.dropped], ['unknown', 'Reinhard', 2]);
  // A line without a name belongs to the only rival.
  assert.equal(only(after([['Event: He outran you | Kind: contest']])).events.length, 1);
});

test('Swipes, own edits and a declined person never count twice or come back', () => {
  const first = entries([JULIUS], 1), data = accepted();
  // An own edit took reply 2 in: it does not propose him again, and a swipe of it does not either.
  const taken = projectRivals(data, first, { ...OPTIONS, absorbed: first.map(item => item.key), tail: { index: 1, keys: first.map(item => item.key) } });
  assert.deepEqual([taken.data.proposals.length, taken.data.established.length], [0, 1]);
  const swiped = projectRivals(data, entries(['Julius.Event: Something else'], 1, 'other'), { ...OPTIONS, absorbed: first.map(item => item.key), tail: { index: 1, keys: first.map(item => item.key) } });
  assert.deepEqual([only(swiped).events.length, swiped.events[0].kind], [0, 'replaced']);
  // Declining keeps an opaque mark only: no name, and no later suggestion of the same person under a shorter name.
  const offered = projectRivals(undefined, first, OPTIONS).data, refused = dismissStoryMarks(declineRivalProposal(offered, offered.proposals[0].id), storyMarks('Julius Juukulius'));
  assert.doesNotMatch(JSON.stringify(refused), /julius/i);
  const again = projectRivals(refused, entries(['Julius.New: hostile | Said: again', 'Sir Julius.Event: Won'], 5), OPTIONS);
  assert.deepEqual([again.data.proposals.length, again.dropped, again.events.length], [0, 0, 0]);
  assert.equal(projectRivals(refused, entries(['Reinhard.New: hostile | Said: a vow'], 5), OPTIONS).data.proposals.length, 1);
  // Letting an accepted rival go works the same way.
  const gone = removeRival(data, only({ data }).id, storyMarks('Julius Juukulius'));
  assert.deepEqual([gone.established.length, projectRivals(gone, entries([JULIUS], 7), OPTIONS).data.proposals.length], [0, 0]);
  const many = projectRivals(undefined, Array.from({ length: 10 }, (_, n) => entries([`Knight ${'ABCDEFGHIJ'[n]}ron.New: hostile | Said: a vow`], n * 2 + 1)).flat(), OPTIONS);
  assert.deepEqual([many.data.proposals.length, many.events.at(-1).kind], [RIVAL_LIMITS.proposals, 'full']);
});

test('Names match in full or by the part the story uses, never two people at once', () => {
  const people = ['Julius Juukulius', 'Reinhard van Astrea', 'Felt', 'Heinkel Astrea'].map(name => ({ profile: { name } }));
  assert.equal(findRivalByName(people, 'Julius').profile.name, 'Julius Juukulius');
  assert.equal(findRivalByName(people, 'Master Felt').profile.name, 'Felt');
  assert.equal(findRivalByName(people, 'Astrea'), null);
  assert.equal(findRivalByName(people, 'Al'), null);
});

test('A long history keeps the newest events and everything they changed', () => {
  let data = accepted();
  const id = data.established[0].id;
  for (let n = 0; n < RIVAL_LIMITS.events + 5; n++) data = applyRivalEvent(data, id, { id: `event_${n}`, kind: 'encounter', visibility: 'known', title: `Meeting ${n}`, summary: '', storyTime: '', source: `Reply ${n}`, delta: n === 0 ? { condition: 'injured' } : {}, by: 'story', at: n });
  assert.equal(data.established[0].events.length, RIVAL_LIMITS.events);
  assert.equal(data.established[0].events.at(-1).title, `Meeting ${RIVAL_LIMITS.events + 4}`);
  assert.equal(knownOf(data.established[0]).condition, 'injured');
  assert.deepEqual(normalizeRivalData(structuredClone(data), { strict: true }), data);
  // Anything that is not a story report still has to say why it could happen.
  assert.throws(() => applyRivalEvent(data, id, { id: 'x', kind: 'aid', visibility: 'known', title: 'Help', summary: 'Helped.', storyTime: 'Dawn', source: 'Scene', delta: {} }), /narrative basis/);
  // A hidden event never shows, and never moves what the story reports.
  const secret = structuredClone(data);
  secret.established[0].events = [{ id: 'secret', kind: 'loss', visibility: 'hidden', title: 'Secret death', summary: 'x', storyTime: 'Night', source: 'Narrator', basis: { cause: 'a', opportunity: 'b', capability: 'c', continuity: 'd' }, delta: { condition: 'deceased' } }];
  const plain = structuredClone(data); plain.established[0].events = [];
  const news = entries(['Julius.Event: Waved at you'], 21);
  assert.deepEqual(rivalsView({}, projectRivals(secret, news, OPTIONS)), rivalsView({}, projectRivals(plain, news, OPTIONS)));
});

test('What the AI receives: rivals as they stand now, who is dead or an ally, and where feelings belong', () => {
  const none = rivalsPrompt({ established: [], proposals: [] }, { user: 'Subaru' });
  assert.match(none, /Subaru has no rival, and most scenes need none; never invent one/);
  assert.ok(none.length < 1250, none.length);
  assert.equal(rivalsPrompt({ established: [], proposals: [] }, { user: 'Subaru', tracking: false }), '');
  const view = rivalsView({}, after([['Julius.Event: Beat you in the training yard | Kind: contest', 'Julius.Approach: hostile (you insulted the knights)', 'Julius.Condition: injured (his arm)']]));
  const text = rivalsPrompt(view, { user: 'Subaru', bonds: true, fame: true, quests: true });
  assert.match(text, /- Julius Juukulius \(hostile rival, injured\): Drive: to prove what a knight is worth\. It began: "I will not lose to a man like you\."/);
  assert.match(text, /Last seen: place 11 · day 11\. Lately: Beat you in the training yard/);
  assert.match(text, /How warmly someone feels still goes in Bonds_Update\. A challenge Subaru takes on is also a quest\. What a crowd saw of it is for Fame_Update/);
  assert.doesNotMatch(text, /undefined|null|\.\./);
  assert.ok(text.length < 3700, text.length);
  assert.match(text, /This list is the narrator's\. Subaru and everyone in the story know only what they saw or were told/);
  const quiet = rivalsPrompt(view, { user: 'Subaru', tracking: false });
  assert.doesNotMatch(quiet, /Rivals_Update|Bonds_Update/);
  assert.match(rivalsPrompt(rivalsView({}, after([['Julius.Condition: dead (the whale)']])), { user: 'Subaru' }), /\nDead: Julius Juukulius\./);
  assert.match(rivalsPrompt(rivalsView({}, after([['Julius.Condition: over']])), { user: 'Subaru' }), /The rivalry is over: Julius Juukulius\./);
  assert.match(rivalsPrompt(rivalsView({}, after([['Julius.Role: ally (a truce)']])), { user: 'Subaru' }), /once a rival, now an ally/);
  // Someone who waits for your decision is not asked for again.
  assert.match(rivalsPrompt(rivalsView({}, story([JULIUS])), { user: 'Subaru' }), /Do not report New again: Julius Juukulius\./);
  // An original character has no card or lore of their own, so the story gets their looks and nature.
  const made = acceptRivalProposal(addRivalProposal(normalizeRivalData({}), exampleRivalProposal()), exampleRivalProposal().id);
  assert.match(rivalsPrompt(rivalsView({}, projectRivals(made, [])), { user: 'Subaru' }), /Looks: .*Nature: .*Goals: /);
  // Many rivals: the first five in full, the rest in short.
  let crowd = normalizeRivalData({});
  for (let n = 0; n < 12; n++) crowd = acceptRivalProposal(addRivalProposal(crowd, { ...exampleRivalProposal(), id: `r${n}`, triggerId: `t${n}`, origin: 'manual', profile: { ...exampleRivalProposal().profile, name: `Knight${n}` } }), `r${n}`);
  const long = rivalsPrompt(rivalsView({}, projectRivals(crowd, [])), { user: 'Subaru', near: ['Knight11'] });
  assert.equal((long.match(/^- Knight\d+ /gm) || []).length, 12);
  assert.match(long, /ourselves|People who measure themselves against Subaru:\n- Knight11 /);
  assert.ok(long.length < 13000, long.length);
});

test('A rival who became your partner is no opponent any more', () => {
  const tree = { 'familyTree.bots': [{ members: [{ id: 'me', kind: 'user', name: 'You' }, { id: 'j', kind: 'custom', name: 'Julius' }], relations: [{ from: 'me', to: 'j', type: 'partner' }] }] };
  const view = rivalsView(tree, projectRivals(accepted(), []));
  assert.equal(view.established[0].partner, true);
  assert.match(rivalsPrompt(view, { user: 'Subaru' }), /Once a rival, now Subaru's partner: Julius Juukulius\. Any contest between them is playful\./);
});

test('The hidden block never shows in the prose, and a custom block cannot take its tag', () => {
  assert.equal(withoutHiddenBlocks(block([JULIUS])).trim(), 'The story goes on.');
  assert.equal(withoutHiddenBlocks('Prose.\n<Rivals_Update>\nJulius.Event: x\n</Rivals_Update>').trim(), 'Prose.');
  const old = freshChatState();
  delete old.values['rivalState.absorbed'];
  old.values['blockStack.custom'] = [{ id: 'mine', name: 'Mine', tag: 'Rivals_Update', template: 'x', visibility: 'open' }];
  assert.notEqual(normalizeState(old).values['blockStack.custom'][0]?.tag, 'Rivals_Update');
  // Rivals stays off the World State pop-up.
  assert.ok(!Object.keys(TAB_PAGES).includes('rivals') && !Object.values(TAB_PAGES).includes('rivals'));
});

test('A new chat starts empty and keeps your switches; saved keys are checked', () => {
  const v = freshChatState().values;
  assert.deepEqual([v['rivalState.enabled'], v['rivalState.tracking'], v['rivalState.absorbed'], v['rivalState.tailIndex'], v['rivalState.data'].established], [true, true, [], -1, []]);
  assert.ok(carried('rivalState.enabled') && carried('rivalState.tracking') && !carried('rivalState.data'));
  const state = freshChatState();
  Object.assign(state.values, { 'rivalState.absorbed': ['r0123456789abcdef', 'junk'], 'rivalState.tailKeys': ['x'], 'rivalState.tailIndex': -9 });
  const clean = normalizeState(state).values;
  assert.deepEqual([clean['rivalState.absorbed'], clean['rivalState.tailKeys'], clean['rivalState.tailIndex']], [['r0123456789abcdef'], [], -1]);
  // Rivals saved before the story followed them load unchanged.
  const older = structuredClone(v);
  for (const key of Object.keys(older)) if (key.startsWith('rivalState.') && key !== 'rivalState.data') delete older[key];
  older['rivalState.data'] = accepted();
  older['rivalState.data'].established[0].events = [{ id: 'e1', kind: 'aid', visibility: 'known', title: 'Helped', summary: 'He helped.', storyTime: 'Dawn', source: 'Scene', basis: { cause: 'a', opportunity: 'b', capability: 'c', continuity: 'd' }, delta: { role: 'ally' } }];
  const loaded = normalizeState({ ...freshChatState(), values: older }).values['rivalState.data'].established[0];
  assert.deepEqual([loaded.events[0].basis.cause, knownOf(loaded).role], ['a', 'ally']);
  assert.ok(validateValues);
});

// ---------------------------------------------------------------- the chat --
function host(values, chat = [], attach = attachRivals) {
  const slot = [], events = new Map(), types = Object.fromEntries(['GENERATION_STARTED', 'GENERATION_ENDED', 'CHAT_CHANGED'].map(name => [name, name]));
  const ctx = { chat, name1: 'Natsuki Subaru', eventTypes: types, setExtensionPrompt(...args) { slot.push(args); }, eventSource: { on(name, fn) { events.set(name, [...(events.get(name) || []), fn]); }, off() {} } };
  const system = attach({ getContext: () => ctx, currentScope: () => 'A', storage: { getItem: () => JSON.stringify({ values }) }, isReleaseSelected: async () => true });
  return { system, ctx, slot, emit: async (name, ...args) => { for (const fn of events.get(name) || []) await fn(...args); }, start: async (type = 'normal') => { slot.length = 0; for (const fn of events.get('GENERATION_STARTED')) await fn(type, {}, false); return slot.at(-1)?.[1] ?? ''; } };
}
const reply = (lines, date = 'r1', place = 'Training yard') => ({ is_user: false, send_date: date, swipe_id: 0, mes: `Prose.\n<!--\n<World_Update>\nLocation: ${place}\nClock: 14:20\n</World_Update>\n<Rivals_Update>\n${[].concat(lines).join('\n')}\n</Rivals_Update>\n-->` });

test('In a chat, reports reach the next reply, a swipe does not see its own, hidden replies count, and off means nothing is sent', async () => {
  const values = { ...freshChatState().values, 'rivalState.data': accepted() };
  const f = host(values, [{ is_user: true, mes: 'I train.' }, reply(['Julius.Event: Beat you at swords | Kind: contest'])]);
  assert.match(await f.start(), /Lately: Beat you at swords/);
  assert.match(f.slot.at(-1)[1], /Last seen: Training yard · .*14:20/);
  assert.doesNotMatch(await f.start('swipe'), /Beat you at swords/);
  // Hidden by /hide or a summary: still part of the story. SillyTavern's own notes are not.
  f.ctx.chat[1].is_system = true;
  assert.match(await f.start(), /Beat you at swords/);
  f.ctx.chat[1].extra = { type: 'comment' };
  assert.doesNotMatch(await f.start(), /Beat you at swords/);
  delete f.ctx.chat[1].extra;
  const read = f.system.read();
  assert.deepEqual([read.replies.length, read.places['1'], read.user], [1, 'Training yard', 'Natsuki Subaru']);
  assert.match(read.times['1'], /14:20/);
  await f.start(); await f.emit('CHAT_CHANGED');
  assert.equal(f.slot.at(-1)[1], '');
  // The scene moves on without him: he was last seen where the reply began, not where it ended.
  const walk = [reply([], 'a', 'Mansion road\nJulius Juukulius.Mood: calm'), { is_user: true, mes: 'I go in.' }, reply(['Julius.Event: He bows and rides off | Kind: encounter'], 'b', 'Library\nLeft: Julius Juukulius')];
  const away = host(values, walk);
  assert.match(await away.start(), /Last seen: Mansion road · /);
  const shown = away.system.read();
  assert.deepEqual([shown.places['2'], Object.entries(shown.places).find(([key]) => key.startsWith('2|'))?.[1]], ['Library', 'Mansion road']);
  walk[2] = reply(['Julius.Event: He follows you in | Kind: encounter'], 'b', 'Library\nJulius Juukulius.Mood: curious');
  assert.match(await host(values, walk).start(), /Last seen: Library · /);
  assert.equal(await host({ ...values, 'rivalState.enabled': false }, f.ctx.chat).start(), '');
  const still = await host({ ...values, 'rivalState.tracking': false }, f.ctx.chat).start();
  assert.match(still, /Julius Juukulius/); assert.doesNotMatch(still, /Beat you at swords|Rivals_Update/);
});

test('Fame & Infamy never takes a rival for a group', async () => {
  const values = { ...freshChatState().values, 'rivalState.data': accepted(), 'reputation.filled': true };
  assert.deepEqual(rivalNames(values), ['Julius Juukulius']);
  const chat = [{ is_user: true, mes: 'Hi.' }, { is_user: false, send_date: 'r', swipe_id: 0, mes: 'Prose.\n<!--\n<Fame_Update>\nDeed: Won the duel | Among: Julius | Source: Julius\n</Fame_Update>\n-->' }];
  assert.match(await host(values, chat, attachReputation).start(), /No group has heard of/);
  assert.deepEqual(nearRivals([{ mes: 'Then Julius bowed.' }], ['Julius Juukulius', 'Felt']), ['Julius Juukulius']);
});

// ---------------------------------------------------------------- the page --
function page(values = {}, replies = [], native = true) {
  invalidateRivalTransientState();
  const state = { nativeMode: native, subtabs: {}, values: { ...freshChatState().values, ...values }, host: native ? { rivals: { replies, user: 'Subaru', times: {}, places: {}, latest: 20 } } : null };
  const modals = [], toasts = [];
  const api = { state, modal: options => modals.push(options), closeModal() {}, changed() {}, render() {}, toast: text => toasts.push(text) };
  const act = (name, dataset = {}, form = null) => handleRivalAction(`rival:${name}`, { dataset, closest: () => form && ({ querySelector: selector => selector.startsWith('[data-rival-form') ? form : null, scrollTop: 0 }) }, api);
  // The open dialog's form, with the values a person typed.
  const typed = fields => { const last = modals.at(-1), draft = /data-draft="([^"]+)"/.exec(last.body)[1];
    return { dataset: { draft }, querySelector: selector => { const name = /name="([^"]+)"/.exec(selector)?.[1]; return name in fields ? { value: fields[name] } : null; }, querySelectorAll: () => [], closest: () => null }; };
  return { state, api, modals, toasts, act, typed, stamp: (html, id) => new RegExp(`data-id="${id}" data-stamp="([^"]+)"`).exec(html)[1] };
}
const data = p => p.state.values['rivalState.data'];

test('The page shows a story proposal; accepting it takes the story in once, declining it asks no more', async () => {
  const found = entries([JULIUS], 1), id = story([JULIUS]).data.proposals[0].id;
  const p = page({}, found), html = renderRivals(p.state);
  assert.match(html, /Reply 2 suggested Julius Juukulius as a rival/);
  assert.match(html, /What they said or did[\s\S]*I will not lose to a man like you/);
  assert.equal(data(p).proposals.length, 0); // Looking writes nothing.
  await p.act('accept', { id, stamp: p.stamp(html, id) });
  assert.match(p.modals.at(-1).title, /Accept and lock this character/);
  await p.act('accept-confirm', {}, p.typed({}));
  assert.deepEqual([data(p).established.map(item => item.profile.name), data(p).proposals.length, p.toasts.at(-1)], [['Julius Juukulius'], 0, 'Julius Juukulius is your rival now. The approved reference is locked.']);
  assert.deepEqual(p.state.values['rivalState.absorbed'], found.map(item => item.key));
  assert.match(renderRivals(p.state), /Nothing has happened between you since/);
  const q = page({}, found), waiting = renderRivals(q.state);
  await q.act('decline', { id, stamp: q.stamp(waiting, id) });
  await q.act('decline-confirm', {}, q.typed({}));
  assert.equal(data(q).proposals.length, 0);
  assert.doesNotMatch(JSON.stringify(q.state.values), /Julius/);
  q.state.host.rivals.replies = [...found, ...entries(['Julius.New: hostile | Said: again'], 5)];
  assert.match(renderRivals(q.state), /No suitable rival right now/);
  assert.doesNotMatch(renderRivals(q.state), /Julius/);
});

test('An accepted rival is locked: the page shows what the story adds, and offers no edit, only letting them go', async () => {
  const first = entries(['Julius.Event: Beat you at swords | Kind: contest', 'Julius.Condition: injured (his wrist)', 'Julius.Learned: six spirits'], 11), p = page({ 'rivalState.data': accepted() }, first), id = accepted().established[0].id;
  const html = renderRivals(p.state);
  assert.match(html, /Contest · Reply 12[\s\S]*Beat you at swords/);
  assert.match(html, /<dt>Condition<\/dt><dd>Injured<\/dd>/);
  for (const inspector of ['known', 'history', 'profile']) {
    await p.act('details', { id, inspector });
    const shown = p.modals.at(-1).body + p.modals.at(-1).footer;
    assert.doesNotMatch(shown, /rival:(?:edit|save|portrait-upload|event|reference|known-)/, inspector);
    assert.match(shown, /data-action="rival:remove"/);
  }
  await p.act('details', { id, inspector: 'history' });
  assert.match(p.modals.at(-1).body, /Beat you at swords[\s\S]*His wrist[\s\S]*Learned: six spirits[\s\S]*rv-history-changes"><span>Injured/);
  // A reply that arrives while the question is open costs nothing.
  await p.act('remove', { id });
  const form = p.typed({});
  p.state.host.rivals.replies = [...first, ...entries(['Julius.Event: Sent you a letter'], 13)];
  await p.act('remove-confirm', {}, form);
  assert.deepEqual([data(p).established.length, p.toasts.at(-1)], [0, 'Julius Juukulius is no longer a rival.']);
  p.state.host.rivals.replies.push(...entries([JULIUS], 15));
  assert.match(renderRivals(p.state), /<h3>No established rivals yet<\/h3>/);
  assert.doesNotMatch(renderRivals(p.state), /Julius/);
  // A new draft of your own is still possible.
  assert.equal(addRivalProposal(data(p), { ...story([JULIUS]).data.proposals[0], id: 'mine', triggerId: 'mine', origin: 'manual' }).proposals.length, 1);
});

test('A story suggestion can be customized before you accept it, and pausing keeps what was reported', async () => {
  const found = entries([JULIUS], 1), id = story([JULIUS]).data.proposals[0].id, w = page({}, found);
  await w.act('edit', { id, stamp: w.stamp(renderRivals(w.state), id) });
  assert.match(w.modals.at(-1).title, /Customize rival proposal/);
  await w.act('save', {}, w.typed({ 'profile.name': 'Julius Juukulius', 'existing.source': 'story', 'existing.reference': 'Reply 2', 'existing.relationship': 'friend', 'existing.basis': 'declared', 'existing.moment': 'A vow.', approach: 'friendly', 'grounding.motive': 'Honour' }));
  assert.deepEqual([data(w).proposals.length, data(w).proposals[0].grounding.motive, w.state.values['rivalState.tailIndex']], [1, 'Honour', 1]);
  const p = page({ 'rivalState.data': accepted() }, entries(['Julius.Condition: missing'], 13));
  await p.act('tracking');
  assert.equal(p.state.values['rivalState.tracking'], false);
  assert.equal(knownOf(data(p).established[0]).condition, 'missing');
  // Replies written while paused do not count later.
  p.state.host.rivals.replies = entries(['Julius.Condition: dead'], 15);
  assert.match(renderRivals(p.state), /they stay as they are now/);
  await p.act('tracking');
  assert.doesNotMatch(renderRivals(p.state), />Dead</);
  // What the AI receives matches the page, and off says so.
  await p.act('prompt');
  assert.match(p.modals.at(-1).body, /Current_Rivals[\s\S]*Julius Juukulius/);
});

test('Someone from the World State or Bonds can be picked as a rival, and never doubled as a new name', async () => {
  const p = page({ 'world.cast': [{ name: 'Beatrice', present: true, note: '', outfit: '', position: '', mood: '', agenda: '', hands: '', opinion: '' }], 'bonds.people': [{ name: 'Otto', values: {}, log: [] }] });
  await p.act('new-existing');
  assert.match(p.modals.at(-1).body, /Beatrice · Character from the story so far/);
  assert.match(p.modals.at(-1).body, /Otto · Character from the story so far/);
});

const named = (...names) => names.reduce((data, name, n) => acceptRivalProposal(...(d => [d, d.proposals.at(-1).id])(addRivalProposal(data, { ...story([JULIUS]).data.proposals[0], id: `r${n}`, triggerId: `t${n}`, origin: 'manual', profile: { ...story([JULIUS]).data.proposals[0].profile, name } }))), normalizeRivalData(undefined));
const fed = (data, ...lines) => projectRivals(data, entries(lines, 21), OPTIONS);
const conditions = view => Object.fromEntries(view.data.established.map(rival => [rival.profile.name, knownOf(rival).condition]));

test('A shared title, first name or surname never puts a report on the wrong rival', () => {
  assert.deepEqual(conditions(fed(named('Sir Julius'), 'Sir Al.Condition: dead (duel)')), { 'Sir Julius': 'active' });
  assert.deepEqual(conditions(fed(named('Chen Long'), 'Chen Yu.Condition: dead')), { 'Chen Long': 'active' });
  assert.equal(fed(named('Lady Emilia'), 'Lady Vi.New: hostile | Said: a vow').data.proposals.length, 1);
  assert.equal(projectRivals(undefined, entries(['Lady Vi.New: hostile | Said: a vow'], 3), { ...OPTIONS, partners: new Set(['lady emilia']) }).data.proposals.length, 1);
  // The same person under a shorter or plainer name still counts.
  for (const [full, said] of [['Julius Juukulius', 'Julius'], ['Julius Juukulius', 'Sir Julius'], ['Julius Juukulius', 'Julius J.'], ['Sir Al', 'Al'], ['Émile Roux', 'Emile'], ['The Masked Knight', 'Masked Knight'], ['Captain', 'The Captain'], ['レム', 'レム'], ['Рейнхард', 'рейнхард']])
    assert.deepEqual(conditions(fed(named(full), `${said}.Condition: injured`)), { [full]: 'injured' }, `${said} for ${full}`);
  // Two who fit the same short name: neither is guessed.
  const both = fed(named('Emilia Tivey', 'Emilia Smith'), 'Emilia.Condition: dead');
  assert.deepEqual([conditions(both), both.dropped], [{ 'Emilia Tivey': 'active', 'Emilia Smith': 'active' }, 1]);
});

test('A state is read from what the words say, not from a word that happens to be in them', () => {
  const now = (key, value, first = []) => { const view = fed(named('Julius'), ...first, value); return knownOf(view.data.established[0])[key]; };
  for (const [text, state] of Object.entries({
    'dead (duel)': 'deceased', 'found dead': 'deceased', 'dead, found in the river': 'deceased', 'killed by the Witch': 'deceased', 'missing, presumed dead': 'missing', 'presumed dead': 'missing', 'captured by the cult': 'missing',
    'injured, lost an arm': 'injured', 'lost an arm': 'injured', 'injured, taken to the infirmary': 'injured', 'taken to the hospital': 'injured', 'injured, hurt his back': 'injured', 'not well': 'injured', 'ill, not back yet': 'injured', 'nearly dead': 'injured', 'recovering from the duel': 'injured', 'no longer missing, but injured': 'injured',
    'over (they shook hands)': 'retired', 'settled for good': 'retired', 'rivalry is over': 'retired', injured: 'injured', Dead: 'deceased', retired: 'retired',
  })) assert.equal(now('condition', `Julius.Condition: ${text}`), state, text);
  for (const text of ['active', 'recovered', 'back in action', 'no longer injured', 'injured → active', 'found alive', 'alive and well', 'not dead', 'back', 'back from the dead'])
    assert.equal(now('condition', `Julius.Condition: ${text}`, ['Julius.Condition: injured']), 'active', text);
  for (const [text, state] of Object.entries({ 'friendly (no longer hostile)': 'friendly', 'hostile → friendly (saved by Ren)': 'friendly', 'from envious to hostile': 'hostile', 'was friendly, now hostile': 'hostile', 'hostile, no longer friendly': 'hostile', 'friendly but envious': 'friendly', 'wants to be friends': 'friendship' })) {
    assert.equal(now('approach', `Julius.Approach: ${text}`), state, text);
    assert.equal(now('approach', `Julius.Event: They spoke | Approach: ${text}`), state, `event: ${text}`);
  }
  assert.equal(now('role', 'Julius.Role: antagonist → ally'), 'ally');
  assert.equal(now('role', 'Julius.Event: Truce | Role: ally (no longer an enemy)'), 'ally');
  const ally = fed(named('Julius'), 'Julius.Role: ally').data;
  for (const line of ['Julius.Role: rival | Why: they fell out', 'Julius.Role: rival', 'Julius.Role: no longer an ally', 'Julius.Event: They fell out | Role: rival']) assert.equal(knownOf(projectRivals(ally, entries([line], 31), OPTIONS).data.established[0]).role, 'rival', line);
  assert.equal(now('condition', 'Julius.Event: Fell at the docks | Condition: dead (found at the docks)'), 'deceased');
  // What cannot be read changes nothing and is counted.
  const odd = fed(named('Julius'), 'Julius.Condition: wearing a new coat');
  assert.deepEqual([conditions(odd), odd.dropped], [{ Julius: 'active' }, 1]);
});

test('Lines under someone else’s name stay with that person', () => {
  const only = named('Julius');
  const tarin = fed(only, 'Tarin.New:', 'Approach: hostile', 'Said: He swore to outdo you');
  assert.deepEqual([knownOf(tarin.data.established[0]).approach, tarin.data.proposals.map(item => [item.profile.name, item.approach])], ['envious', [['Tarin', 'hostile']]]);
  assert.deepEqual(conditions(fed(only, '- Tarin:', '  Condition: dead')), { Julius: 'active' });
  assert.deepEqual(conditions(fed(only, '- Julius:', '  Condition: dead')), { Julius: 'deceased' });
  assert.equal(fed(only, 'Event: Tarin stole the relic').data.established[0].events.length, 0);
  assert.equal(fed(only, 'Event: Julius stole the relic').data.established[0].events.length, 1);
  assert.deepEqual(conditions(fed(only, 'Condition: injured')), { Julius: 'injured' });
  const two = fed(only, 'Julius.Condition: injured', 'Approach: hostile').data.established[0];
  assert.deepEqual([knownOf(two).condition, knownOf(two).approach], ['injured', 'hostile']);
});

test('Ways a model writes a line that still count, and headlines that are not “nothing”', () => {
  const events = line => fed(named('Julius', 'Al'), line).data.established.flatMap(rival => rival.events.map(event => `${rival.profile.name}: ${event.title}`));
  for (const line of ['1. Al.Event: Won the race', '2) Al.Event: Won the race', '+ Al.Event: Won the race', '– Al.Event: Won the race', '- **Al.Event:** Won the race', 'Al’s.Event: Won the race', '[Al].Event: Won the race', 'Al: Event: Won the race', 'Al.Event： Won the race', 'al.event: Won the race'])
    assert.deepEqual(events(line), ['Al: Won the race'], line);
  for (const title of ['Nobody won the duel', 'No one could separate them', 'No rival has ever pushed Ren so far']) assert.deepEqual(events(`Al.Event: ${title}`), [`Al: ${title}`]);
  for (const nothing of ['none', 'nothing new', 'N/A', 'no change', 'nobody']) assert.deepEqual(events(`Al.Event: ${nothing}`), [], nothing);
  const proposal = line => projectRivals(undefined, entries([line], 3), OPTIONS).data.proposals.map(item => [item.profile.name, item.approach, item.existing.relationship]);
  assert.deepEqual(proposal('New: Tarin (envious) | Said: a vow'), [['Tarin', 'envious', 'acquaintance']]);
  assert.deepEqual(proposal('Tarin.New: friendly, playful challenge | Tie: fellow student | Said: Race me'), [['Tarin', 'friendly', 'colleague']]);
  assert.deepEqual(proposal('Tarin.New: friendly teasing | Said: Race me'), []);
  // Only the player's own partner is no rival.
  for (const tie of ['sparring partner', 'wife of his late mentor', 'the baron’s wife', 'ex-girlfriend', 'business partner']) assert.equal(proposal(`Tarin.New: hostile | Tie: ${tie} | Said: a vow`).length, 1, tie);
  for (const tie of ['girlfriend', 'wife of Subaru', 'Subaru’s fiancé', 'romantic partner', 'your wife']) assert.equal(proposal(`Tarin.New: hostile | Tie: ${tie} | Said: a vow`).length, 0, tie);
});

test('Declining or letting go of one person never blocks another who shares a word', () => {
  const refused = name => { const data = projectRivals(undefined, entries([`${name}.New: hostile | Said: a vow`], 3), OPTIONS).data; return dismissStoryMarks(declineRivalProposal(data, data.proposals[0].id), storyMarks(name)); };
  const offered = (data, name) => projectRivals(data, entries([`${name}.New: hostile | Said: a vow`], 9), OPTIONS).data.proposals.length;
  const tivey = refused('Emilia Tivey');
  assert.deepEqual(['Emilia Tivey', 'Lady Emilia Tivey', 'Emilia', 'Tivey', 'Emilia Smith'].map(name => offered(tivey, name)), [0, 0, 0, 0, 1]);
  assert.equal(offered(refused('Guildmaster Bram'), 'Guildmaster Rolf'), 1);
  assert.equal(offered(refused('Commander Holt'), 'Commander Yue'), 1);
  assert.equal(offered(refused('Emilia'), 'Emilia Tivey'), 0);
  // Letting one go works while the other waits or is a rival.
  const both = projectRivals(named('Emilia Smith'), entries(['Emilia Tivey.New: hostile | Said: a vow'], 3), OPTIONS).data;
  const gone = removeRival(both, both.established[0].id, storyMarks('Emilia Smith'));
  assert.deepEqual([gone.established.length, gone.proposals.length], [0, 1]);
  assert.doesNotMatch(JSON.stringify([gone.dismissedTriggers, tivey]), /emilia|tivey|smith/i);
});

test('Hidden events never decide how much of the known history is shown', () => {
  const plain = named('Julius'), full = structuredClone(plain);
  const old = n => ({ id: `k${n}`, kind: 'encounter', visibility: 'known', title: `Met ${n}`, summary: '', storyTime: '', source: `Reply ${n}`, delta: {}, by: 'story', at: n });
  const secret = n => ({ id: `h${n}`, kind: 'loss', visibility: 'hidden', title: `Secret ${n}`, summary: 'x', storyTime: 'Night', source: 'Narrator', basis: { cause: 'a', opportunity: 'b', capability: 'c', continuity: 'd' }, delta: {} });
  plain.established[0].events = Array.from({ length: 10 }, (_, n) => old(n + 1));
  full.established[0].events = [...plain.established[0].events, ...Array.from({ length: 70 }, (_, n) => secret(n))];
  const shown = data => rivalsView({}, fed(data, 'Julius.Event: Waved at you')).established[0].history.length;
  assert.deepEqual([shown(full), shown(plain)], [11, 11]);
});

test('Reports under several names, on one line or around prose reach the right person', () => {
  const two = named('Julius', 'Reinhard');
  assert.deepEqual(conditions(fed(two, 'Julius:', 'Event: Won the race', 'Reinhard:', 'Condition: dead')), { Julius: 'active', Reinhard: 'deceased' });
  assert.deepEqual(conditions(fed(two, 'Julius.Event: Won the race', 'Reinhard:', 'Condition: dead')), { Julius: 'active', Reinhard: 'deceased' });
  assert.deepEqual(conditions(fed(two, 'Julius.Event: Won the race | Julius.Condition: injured | Reinhard.Condition: dead')), { Julius: 'injured', Reinhard: 'deceased' });
  assert.equal(fed(two, 'Julius.Event: Won the race | About: He was faster. Condition: dead').data.established[0].events.length, 1);
  const prose = projectRivals(undefined, entries(['Tarin.New: hostile', 'He glared at you.', 'Cause: envy', 'Said: a vow'], 3), OPTIONS);
  assert.deepEqual([prose.data.proposals.map(item => [item.profile.name, item.approach, item.existing.basis, item.existing.moment]), prose.dropped], [[['Tarin', 'hostile', 'envy', 'a vow']], 1]);
});

test('Mixed wording about a condition or a partner is read for what it says', () => {
  const read = text => knownOf(fed(named('Julius'), 'Julius.Condition: missing (first)', `Julius.Condition: ${text}`).data.established[0]).condition;
  for (const [text, state] of Object.entries({ 'left for dead': 'injured', 'lost consciousness': 'injured', 'alive but injured': 'injured', 'returned injured': 'injured', 'was injured, recovered': 'active', 'wounds healed': 'active', 'was missing, found alive': 'active', 'recovered from his wounds': 'active', 'injured, then died': 'deceased', 'dead, never recovered': 'deceased' })) assert.equal(read(text), state, text);
  const waits = tie => projectRivals(undefined, entries([`Tarin.New: hostile | Tie: ${tie} | Said: a vow`], 3), OPTIONS).data.proposals.length;
  for (const tie of ['romantic rival', 'not romantic', 'acquaintance (not a romantic partner)', 'dating Emilia', 'brother of your fiancée', 'Subaru’s wife’s brother', 'wife of a merchant who hates Subaru', 'married to the baron']) assert.equal(waits(tie), 1, tie);
  for (const tie of ['dating', 'dating Subaru', 'married to you', 'engaged to Natsuki Subaru', 'lover', 'partner']) assert.equal(waits(tie), 0, tie);
});

test('A huge or hostile report never freezes the page', () => {
  const started = performance.now();
  for (const junk of ["'", '=', '-', '(', ':', '. ', '| ', '" ', 'a', ' of ', 'wife of ', '’s ']) for (const line of [`Julius.Event: ${junk.repeat(90000 / junk.length)}x`, `Julius.Approach: ${junk.repeat(90000 / junk.length)}x`, `Julius.Condition: ${junk.repeat(90000 / junk.length)}x`, `Tarin.New: hostile | Said: a vow | Tie: ${junk.repeat(90000 / junk.length)}x`, `${junk.repeat(90000 / junk.length)}x`]) {
    const at = performance.now();
    fed(named('Julius'), line);
    assert.ok(performance.now() - at < 1500, `${junk} in ${line.slice(0, 30)}: ${Math.round(performance.now() - at)} ms`);
  }
  assert.ok(performance.now() - started < 20000);
});

test('Off, nothing replies say counts; a renamed or doubly suggested person stays declined', async () => {
  const p = page({ 'rivalState.data': accepted(), 'rivalState.enabled': false }, entries(['Julius.Condition: dead'], 13));
  assert.doesNotMatch(renderRivals(p.state), /Dead/);
  // Renamed, then declined: the story's own name for them stays declined too.
  const found = entries([JULIUS], 1), id = story([JULIUS]).data.proposals[0].id, w = page({}, found);
  await w.act('edit', { id, stamp: w.stamp(renderRivals(w.state), id) });
  await w.act('save', {}, w.typed({ 'profile.name': 'Joshua', 'existing.source': 'story', 'existing.reference': 'Reply 2', 'existing.relationship': 'friend', 'existing.basis': 'declared', 'existing.moment': 'A vow.', approach: 'friendly' }));
  assert.equal(data(w).proposals[0].profile.name, 'Joshua');
  await w.act('decline', { id, stamp: w.stamp(renderRivals(w.state), id) });
  await w.act('decline-confirm', {}, w.typed({}));
  w.state.host.rivals.replies = [...found, ...entries(['Julius.New: hostile | Said: again', JULIUS, 'Joshua.New: hostile | Said: again'], 5)];
  assert.match(renderRivals(w.state), /No suitable rival right now/);
  assert.doesNotMatch(JSON.stringify(w.state.values), /julius|joshua/i);
});

test('A report counts however a model writes the line, for everyone it names, and only names become rivals', () => {
  const two = () => { let { data } = story([JULIUS, 'Rolf.New: hostile | Cause: grudge | Said: He spat at your feet.']); while (data.proposals.length) data = acceptRivalProposal(data, data.proposals[0].id); return data; };
  const told = lines => after([[].concat(lines)], two()).data.established.map(rival => rival.events.map(({ kind, title, summary, delta: { lastSeen, ...delta } }) => [kind, title, summary, delta])), beat = ['contest', 'Beat you in the yard', 'You lost every bout.', {}];
  for (const lines of ['Julius | Event | Beat you in the yard | contest | You lost every bout.', 'Julius.Event | Beat you in the yard | Kind: contest | You lost every bout.', 'Julius - Event: Beat you in the yard | Kind: contest | About: You lost every bout.', 'Julius.Event (contest): Beat you in the yard | About: You lost every bout.',
    'Julius.Event: Beat you in the yard, Kind: contest, About: You lost every bout.', 'Rival: Julius | Event: Beat you in the yard | Kind: contest | About: You lost every bout.', 'Event | Julius | Beat you in the yard | contest | You lost every bout.', 'Event: Julius - Beat you in the yard | Kind: contest | About: You lost every bout.',
    ['**Julius Juukulius**', 'Event: Beat you in the yard', 'Kind: contest', 'About: You lost every bout.'], ['Julius.Event: Beat you in the yard | Kind: contest', 'You lost every bout.']]) assert.deepEqual(told(lines), [[beat], []], String(lines));
  const friendly = ['relationship', 'Now a friendly rival', 'He respects you', { approach: 'friendly' }];
  for (const line of ['Julius.Approach: friendly – he respects you', 'Julius | Approach | envious → friendly (he respects you)', 'Julius Approach: friendly, he respects you', 'Julius’s approach = friendly because he respects you', 'Approach (Julius): friendly (he respects you)', 'Approach: Julius | friendly (he respects you)']) assert.deepEqual(told(line), [[friendly], []], line);
  // Everyone a line names, not only the one whose name is easiest to match.
  const hurt = ['relationship', 'Injured', 'The wall fell', { condition: 'injured' }];
  for (const line of ['Julius and Rolf.Condition: injured (the wall fell)', 'Julius, Rolf.Condition: injured (the wall fell)', 'Both.Condition: injured (the wall fell)']) assert.deepEqual(told(line), [[hurt], [hurt]], line);
  assert.deepEqual(told('Julius.Approach: friendly (he respects you), Rolf.Condition: injured (the wall fell)'), [[friendly], [hurt]]);
  // Nothing new is nothing, and a rumour is no death.
  for (const line of ['Julius.Approach: same as before', 'Julius.Learned: none seen', 'Julius.Approach: hostile (unchanged)', 'Julius: still watches from the stands', 'Julius.Motive: to win the cup']) assert.deepEqual(told(line), [[], []], line);
  assert.equal(told('Julius.Condition: dead (rumoured)')[0][0][3].condition, 'missing');
  const waiting = lines => story([].concat(lines)).data.proposals.map(item => [item.profile.name, item.approach, item.existing.basis, item.existing.moment, item.grounding.motive]);
  const sera = ['Sera Vale', 'envious', 'competition', '"You will hear my name."', 'to win the cup'], said = 'Said: "You will hear my name."';
  for (const lines of [['Name: Sera Vale', 'New: envious', 'Cause: competition', said, 'Wants: to win the cup'], `Sera Vale.New: envious, Cause: competition, Tie: stranger, ${said}, Wants: to win the cup`, 'Sera Vale | New | envious | competition | stranger | "You will hear my name." | to win the cup',
    `Sera Vale, a merchant.New: envious | Cause: competition | ${said} | Wants: to win the cup`]) assert.deepEqual(waiting(lines), [sera], String(lines));
  assert.deepEqual(waiting('Sera Vale & Oren.New: hostile | Said: They swore to win.').map(item => item[0]), ['Sera Vale', 'Oren']);
  assert.deepEqual(waiting('Kai, Lord of Ash.New: hostile | Said: He swore to win.').map(item => item[0]), ['Kai']);
  for (const line of [`Unknown.New: hostile | ${said}`, 'Sera.New: envious | Cause: envy | Said: none | Wants: unknown', `New: envious | ${said}`]) assert.deepEqual(waiting(line), [], line);
});
