// Fame & Infamy in a chat: what a reply may report, who counts as a group,
// what the AI receives, own edits next to story reports, and the switches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fameReplyEntries, famePrompt, fameValues, groupView, namesIn, parseFameReply, projectFame, sameGroup } from '../extension/ui/reputation-tracking.js';
import { attachReputation } from '../extension/native-reputation.js';
import { fameView, handleReputationAction, invalidateReputationTransientState, renderReputation } from '../extension/ui/reputation.js';
import { freshChatState, normalizeState, validateValues } from '../extension/ui/workspace-state.js';
import { withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { TAB_PAGES, renderWorldCard } from '../extension/host-world-card.js';
import { projectWorld, storedWorld } from '../extension/ui/world-model.js';

const block = lines => `The story goes on.\n\n<!--\n<Fame_Update>\n${[].concat(lines).join('\n')}\n</Fame_Update>\n-->`;
const entries = (lines, index = 1, date = `d${index}`) => { const mes = block(lines); return fameReplyEntries({ send_date: date, mes }, parseFameReply(mes), index); };
const OPTIONS = { playerNames: ['Natsuki Subaru'], people: ['Rem', 'Ram', 'Petra Leyte'], currencies: ['silver'], filled: false };
// One list of lines per reply; replies sit at messages 2, 4, 6…
const story = (...replies) => projectFame({}, replies.flatMap((lines, n) => entries(lines, n * 2 + 1)), OPTIONS);
const groups = view => view.audiences.map(item => item.name);
const record = (view, title) => view.records.find(item => item.title === title);
const reach = (view, item) => item.audienceIds.map(id => view.audiences.find(audience => audience.id === id).name);
const standing = (view, name) => groupView(view, view.audiences.find(item => item.name === name).id);
const RIVER = 'Deed: Pulled Petra out of the river | Among: Arlam villagers | Seen as: admired | Weight: notable | Source: Petra, who was there | About: He jumped in without thinking.';

test('A new chat asks once what people already know; any answer settles it, the empty template does not', () => {
  const empty = projectFame({}, [], OPTIONS), asked = famePrompt(empty, { user: 'Subaru', bonds: true });
  assert.equal(empty.started, false);
  assert.match(asked, /write down what groups already know or say about Subaru/);
  assert.match(asked, /never one person \(how one person feels belongs in Bonds\)/);
  assert.match(asked, /A Bounty is a price on Subaru, never one on anybody else/);
  assert.ok(asked.length < 1700, asked.length);
  assert.equal(famePrompt(empty, { user: 'Subaru', tracking: false }), '');
  for (const line of ['Unknown', 'Unknown.', 'None', 'Deed: none', 'No one has heard of him yet']) assert.equal(story([line]).started, true, line);
  const template = asked.match(/<Fame_Update>\n([\s\S]*?)<\/Fame_Update>/)[1].trim().split('\n');
  assert.deepEqual([story(template).started, story(template).records], [false, []]);
  const settled = famePrompt(story(['Unknown']), { user: 'Subaru' });
  assert.match(settled, /No group has heard of Subaru yet, so strangers know nothing/);
  assert.ok(settled.length < 1700, settled.length);
});

test('A deed reaches the group that heard it, and only that group; another hears it when someone carries it there', () => {
  const one = story([RIVER]);
  assert.deepEqual(groups(one), ['Arlam villagers']);
  assert.deepEqual([one.records[0].kind, one.records[0].impact, one.records[0].source.name, one.records[0].at], ['deed', 'positive', 'Petra', 2]);
  assert.equal(standing(one, 'Arlam villagers').fameLabel, 'Appreciated');
  const told = story(['Rumor: He is a runaway noble | Among: Arlam villagers | Source: Two elderly women gossiping beside the well, overheard by shoppers', 'News: The bridge holds | Among: Arlam villagers | Source: Villagers witnessed the repair.']);
  assert.deepEqual(told.records.map(item => item.source.name), ['Two elderly women', 'Villagers']);
  assert.equal(story(['Rumor: He broke a wheel | Among: Arlam villagers | Source: A guild courier posted the accusation and villagers read it aloud.']).records[0].source.name, 'A guild courier');
  assert.match(told.records[0].source.detail, /overheard by shoppers/);
  const two = story([RIVER], ['Spread: Pulled Petra out of the river -> Mansion staff (Ram heard it at the market)']);
  assert.deepEqual(reach(two, two.records[0]), ['Arlam villagers', 'Mansion staff']);
  assert.deepEqual(two.records[0].log, [{ at: 4, text: 'Reached Mansion staff', reason: 'Ram heard it at the market' }]);
  // Said again in other words, or among the same people under another name, it is not a second deed.
  const again = story([RIVER], ['Deed: Pulled Petra from the river | Among: the people of Arlam Village | Seen as: admired | Source: Petra']);
  assert.deepEqual([again.records.length, groups(again)], [1, ['Arlam villagers']]);
  for (const other of ['residents of Arlam', 'Arlam Village market crowd', 'Witnesses in Arlam']) assert.ok(sameGroup('Arlam villagers', other), other);
  assert.deepEqual(groups(story(['Known as: Butler | Among: Roswaal Mansion household, Royal Capital knights'], ['News: He overslept | Among: the mansion servants | Source: Ram', 'News: He is in town | Among: citizens of the Royal Capital | Source: a herald'])),
    ['Roswaal Mansion household', 'Royal Capital knights', 'Citizens of the Royal Capital']);
  assert.ok(!sameGroup('Royal Capital knights', 'Royal Capital nobles'));
});

test('What one group knows about a role does not leak to another that learned less', () => {
  const guest = 'Known as: Guest of House Mathers | Type: connection | Among: Mansion household | About: He got a wage advance, though his employment is unsettled.';
  const view = story([guest], ['Known as: Guest of House Mathers | Type: connection | Among: Arlam villagers | About: Rem said so in the square.']);
  assert.deepEqual([view.records.length, new Set(view.records.map(item => item.eventId)).size], [2, 1]);
  assert.match(famePrompt(view, { user: 'Subaru' }), /Arlam villagers \(place\): Known to a few\n- Known as: Guest of House Mathers\. Rem said so in the square\.\n/);
  const same = story([guest], ['Known as: Guest of House Mathers | Among: Arlam villagers']);
  assert.deepEqual([same.records.length, reach(same, same.records[0])], [1, ['Mansion household', 'Arlam villagers']]);
});

test('One person is no group: that is what Bonds keeps', () => {
  const view = story(['Deed: Folded the towels | Among: Rem | Seen as: admired', 'Rumor: He snores | Among: Petra | Source: Ram', 'Deed: Won the duel | Among: Natsuki Subaru',
    'Deed: Caught the thief | Among: Rem, Arlam villagers | Source: a witness']);
  assert.deepEqual([groups(view), view.records.map(item => item.title)], [['Arlam villagers'], ['Caught the thief']]);
  assert.deepEqual(namesIn('Rem.Mood: calm\nPuck.Trust: +1\nArlam villagers. Mood swings.'), ['Rem', 'Puck']);
});

test('Hearsay, own claims and an unknown doer never count as a deed', () => {
  const view = story(['Deed: Slew the white whale | Among: Tavern crowd | Seen as: admired | Weight: major | Source: Subaru', 'Deed: Burned the archive | Among: City guard | Seen as: condemned | Source: gossip',
    'Deed: Freed the prisoners | Among: City guard | Seen as: condemned | Source: a guard | Doer: unknown']);
  assert.deepEqual(view.records.map(item => [item.kind, item.certainty]), [['rumor', 'unverified'], ['rumor', 'unverified'], ['rumor', 'unverified']]);
  assert.deepEqual([standing(view, 'Tavern crowd').fameScore, standing(view, 'City guard').infamyScore], [0, 0]);
  assert.equal(standing(view, 'Tavern crowd').recognitionLabel, 'Only unconfirmed reports');
});

test('A rumor is confirmed, disputed or debunked later, and only a confirmed one moves fame', () => {
  const rumor = 'Rumor: He drove the mabeasts away alone | Among: Arlam villagers | Seen as: admired | Source: the youths';
  const proven = story([rumor], ['Confirmed: He drove the mabeasts away alone (the elder saw the bodies)']);
  assert.deepEqual([proven.records[0].kind, proven.records[0].certainty, proven.records[0].log.at(-1).text], ['deed', 'confirmed', 'Confirmed']);
  assert.ok(standing(proven, 'Arlam villagers').fameScore > 0);
  const gone = story([rumor], ['Debunked: He drove the mabeasts away alone (Ram did it)']);
  assert.equal(gone.records[0].certainty, 'debunked');
  assert.doesNotMatch(famePrompt(gone, { user: 'Subaru' }), /- Rumor, debunked/);
  const doubted = story([RIVER], ['Disputed: Pulled Petra out of the river (a fisherman says it was Rem)']);
  assert.deepEqual([doubted.records[0].certainty, standing(doubted, 'Arlam villagers').fameScore], ['disputed', 0]);
});

test('A bounty is posted, raised and closed; without a currency it takes the story’s own', () => {
  const posted = 'Bounty: Wanted for the broken ward | Among: Royal Capital knights | Amount: 250 | Issuer: Captain Marcos | Terms: Brought in alive';
  const view = story([posted], ['Changed: Wanted for the broken ward | Amount: 500 silver | Why: a second ward broke'], [posted]);
  assert.deepEqual([view.records.length, view.records[0].bounty.amount, view.records[0].bounty.currency], [1, 250, 'silver']);
  const raised = story([posted], ['Changed: Wanted for the broken ward | Amount: 500 silver']);
  assert.match(famePrompt(raised, { user: 'Subaru' }), /- Bounty, active: Wanted for the broken ward\. 500 silver from Captain Marcos\. Brought in alive/);
  assert.equal(story([posted.replace('250', '15 Silver coins')]).records[0].bounty.currency, 'silver');
  assert.equal(story([posted.replace('250', '15 gold')]).records[0].bounty.currency, 'gold');
  const closed = story([posted], ['Closed: Wanted for the broken ward | Status: withdrawn']);
  assert.equal(closed.records[0].bounty.status, 'withdrawn');
  assert.doesNotMatch(famePrompt(closed, { user: 'Subaru' }), /- Bounty, withdrawn/);
  assert.deepEqual(standing(raised, 'Royal Capital knights').bountyTotals, [{ currency: 'silver', amount: 500 }]);
});

test('A bounty posted again after it was paid stands again, for the page and the story', () => {
  const posted = 'Bounty: Wanted for arson | Among: Roa citizens | Amount: 50 silver | Issuer: The magistrate | Terms: Alive';
  const view = story([posted], ['Closed: Wanted for arson | Status: paid'], [posted.replace('50', '80')]);
  assert.deepEqual([view.records.length, view.records[0].bounty.status, view.records[0].bounty.amount], [1, 'active', 80]);
  assert.match(famePrompt(view, { user: 'Subaru' }), /- Bounty, active: Wanted for arson\. 80 silver/);
  assert.deepEqual(story([posted], [posted, 'Closed: Wanted for arson | Status: paid']).records[0].bounty.status, 'paid');
});

test('A price on somebody else is no bounty on the player', () => {
  const post = title => projectFame({}, fameReplyEntries({ send_date: 'p' }, parseFameReply(`<!--<Fame_Update>\nBounty: ${title} | Among: Roa citizens | Amount: 50 silver | Issuer: The magistrate | Terms: Alive\n</Fame_Update>-->`), 1), { playerNames: ['Natsuki Subaru'], people: ['Rudeus Greyrat', 'Eris'] }).records.length;
  for (const title of ['Wanted: Rudeus', 'Bounty on Rudeus Greyrat', 'Wanted, dead or alive: Eris']) assert.equal(post(title), 0, title);
  for (const title of ['Wanted for the murder of Rudeus', 'Wanted: Subaru', 'Wanted: Natsuki Subaru', 'Bounty on the masked thief', 'Wanted: the man who took Eris']) assert.equal(post(title), 1, title);
});

test('Other ways of writing it are read too: points, several lines, list marks', () => {
  const view = story(['Arlam villagers.Fame: +3 (he carried the elder home)', '- **News:** The new butler buys radishes', '  Among: Arlam villagers', '  Source: the grocer', 'Known as: Butler | Type: occupation | Among: Arlam villagers']);
  assert.deepEqual(view.records.map(item => item.kind), ['deed', 'news', 'profile']);
  assert.equal(view.records[2].source.name, 'Common knowledge');
  const numbered = story(['1. **Deed:** Killed the wolf | Among: Arlam villagers | Source: hunters', '2) Rumor: He is a prince', '   - Among: Arlam villagers', '+ Known as: Butler | Type: occupation | Among: Arlam villagers']);
  assert.deepEqual([numbered.records.map(item => item.kind), numbered.dropped], [['deed', 'rumor', 'profile'], 0]);
  assert.equal(view.dropped, 0);
  assert.equal(story([RIVER], ['Debunked: The moon is made of cheese']).events.at(-1).kind, 'unknown');
});

test('The AI receives each group with what it heard, and how to report the rest', () => {
  const text = famePrompt(story([RIVER, 'Known as: Butler at Roswaal Mansion | Among: Mansion staff | About: Hired this week']), { user: 'Subaru', quests: true, abilities: true, alias: 'the Butler' });
  assert.match(text, /The public knows Subaru as the Butler/);
  assert.match(text, /Arlam villagers \(place\): Known to a few; fame: Appreciated/);
  assert.match(text, /- Deed, admired, notable: Pulled Petra out of the river/);
  assert.match(text, /A finished quest is a Deed only when a group hears of it/);
  assert.ok(text.length < 4600, text.length);
  const quiet = famePrompt(story([RIVER]), { user: 'Subaru', tracking: false });
  assert.doesNotMatch(quiet, /Fame_Update/);
});

test('The block never shows in a reply, and Fame & Infamy has no tab in the World State', () => {
  assert.doesNotMatch(withoutHiddenBlocks(block([RIVER])), /Fame_Update|Pulled Petra/);
  const values = { ...freshChatState().values, ...fameValues(story([RIVER])) };
  const card = renderWorldCard({ active: true, tracking: true, parts: { world: true, inventory: true }, off: [], user: 'Subaru', view: projectWorld(storedWorld(values), []) }, { values });
  assert.match(card, /World State/); assert.doesNotMatch(card, /Fame|Pulled Petra/);
  assert.ok(!Object.values(TAB_PAGES).includes('reputation'));
});

test('Saved chats: a new one asks for the first fill, an older one with records does not', () => {
  const fresh = freshChatState().values;
  assert.deepEqual([fresh['reputation.filled'], fresh['reputation.absorbed'], fresh['reputation.tailIndex']], [false, [], -1]);
  const values = { ...fresh, ...fameValues(story([RIVER])) };
  const back = normalizeState(JSON.parse(JSON.stringify({ ...freshChatState(), values }))).values;
  assert.deepEqual(back['reputation.records'], values['reputation.records']);
  const old = { ...values }; delete old['reputation.filled'];
  assert.equal(validateValues(old)['reputation.filled'], true);
  // A group opened on the page before it is stored stays chosen; anything else falls back.
  assert.equal(validateValues({ ...fresh, 'reputation.activeAudienceId': 'group_1abc' })['reputation.activeAudienceId'], 'group_1abc');
  assert.equal(validateValues({ ...values, 'reputation.activeAudienceId': 'gone' })['reputation.activeAudienceId'], values['reputation.audiences'][0].id);
});

// ---------------------------------------------------------------- the page --
function page(replies = [], values = {}) {
  invalidateReputationTransientState();
  const toasts = [], state = { nativeMode: true, host: { reputation: { replies, people: ['Rem'], latest: 9, user: 'Natsuki Subaru', times: { 1: '3 May · 17:49' } }, releaseStatus: {} }, values: { ...freshChatState().values, ...values } };
  let modal = null, saves = 0;
  const api = { state, modal(args) { modal = args; }, closeModal() {}, toast(text) { toasts.push(text); }, changed() { saves++; }, render() {} };
  const act = (name, dataset = {}) => handleReputationAction(`reputation:${name}`, { dataset, closest: () => null }, api);
  const submit = (name, fields, checked = [], dataset = {}) => {
    const draft = modal.body.match(/data-draft="([^"]+)"/)[1];
    const form = { dataset: { draft }, querySelector: selector => { const key = selector.match(/name="([^"]+)"/)?.[1]; return key in fields ? { value: fields[key] } : null; }, querySelectorAll: () => checked.map(value => ({ value })) };
    return handleReputationAction(`reputation:${name}`, { dataset, closest: () => ({ querySelector: () => form }) }, api);
  };
  return { state, act, submit, toasts, get modal() { return modal; }, get saves() { return saves; } };
}

test('The page shows what the story reported, with where it came from and what the AI receives', async () => {
  const p = page([...entries(RIVER, 1), ...entries('Spread: Pulled Petra out of the river -> Mansion staff (Ram told them)', 3)]);
  const html = renderReputation(p.state);
  assert.match(html, /Arlam villagers/); assert.match(html, /Mansion staff/);
  assert.match(html, /3 May · 17:49/);
  assert.match(html, /From the story, reply 2 · 1 change/);
  assert.match(html, /may report changes: the last one in reply 4/);
  assert.doesNotMatch(html, /Replies don’t update|Review latest report/);
  const view = fameView(p.state), audience = view.audiences[0].id;
  await p.act('record-detail', { id: view.records[0].id, audienceId: audience });
  assert.match(p.modal.body, /What changed[\s\S]*Reached Mansion staff[\s\S]*Reply 4 · Ram told them/);
  await p.act('prompt');
  assert.match(p.modal.body, /&lt;Player_Reputation&gt;[\s\S]*Pulled Petra out of the river/);
  // Looking writes nothing.
  assert.deepEqual([p.saves, p.state.values['reputation.records']], [0, []]);
});

test('An own edit takes in what the story reported, and that counts once, even after a swipe', async () => {
  const p = page([...entries(RIVER, 1), ...entries('Deed: Broke the shrine stone | Among: Arlam villagers | Seen as: condemned | Source: the elder', 3)]);
  const view = fameView(p.state), shrine = record(view, 'Broke the shrine stone'), audienceId = view.audiences[0].id;
  await p.act('record-edit', { id: shrine.id, audienceId });
  // Another reply arrives while the editor is open: what was typed is still saved.
  p.state.host.reputation.replies.push(...entries('News: Market day is moved | Among: Arlam villagers | Source: the elder', 5));
  await p.submit('record-save', { title: 'Cracked the shrine stone', summary: 'By accident.', storyDate: '', attribution: 'identified', certainty: 'confirmed', impact: 'mixed', significance: 'minor', sourceKind: 'witness', sourceName: 'The elder', sourceDetail: 'Saw it.', channel: 'word_of_mouth', scope: 'all', eventId: '' }, [audienceId], { audienceId });
  assert.deepEqual(p.toasts, ['Public record saved.']);
  const kept = record(fameView(p.state), 'Cracked the shrine stone');
  assert.deepEqual([kept.by, kept.at, kept.impact, kept.log.at(-1).text], ['story', 4, 'mixed', 'Edited by you']);
  assert.equal(fameView(p.state).records.length, 3);
  assert.equal(p.state.values['reputation.absorbed'].length, 3);
  // The last reply is swiped: what it said goes, what its new version says counts.
  p.state.host.reputation.replies = [...p.state.host.reputation.replies.slice(0, 2), ...entries('News: Market day is moved again | Among: Arlam villagers | Source: the elder', 5, 'swiped')];
  assert.deepEqual(fameView(p.state).records.map(item => item.title).filter(title => /Market/.test(title)), ['Market day is moved again']);
  assert.equal(fameView(p.state).records.length, 3);
  // Later replies count as usual.
  p.state.host.reputation.replies.push(...entries('Deed: Mended the shrine stone | Among: Arlam villagers | Seen as: admired | Source: the elder', 7));
  assert.equal(fameView(p.state).records.length, 4);
});

test('Removing and correcting keep the rest of what the story said', async () => {
  const p = page([...entries([RIVER, 'Rumor: He is a spy | Among: Mansion staff | Source: whispers'], 1)]);
  const view = fameView(p.state), river = view.records[0], audienceId = view.audiences[0].id;
  await p.act('record-correct', { id: river.id, audienceId });
  await p.submit('record-correct-confirm', { certainty: 'disputed', note: 'It was Rem.' }, [], { audienceId });
  let now = fameView(p.state).records.find(item => item.id === river.id);
  assert.deepEqual([now.kind, now.certainty, now.log.at(-1)], ['news', 'disputed', { text: 'Disputed', reason: 'It was Rem.' }]);
  await p.act('record-remove', { id: river.id, audienceId });
  await p.submit('record-remove-confirm', {}, [], { audienceId });
  assert.deepEqual(fameView(p.state).records.map(item => item.title), ['He is a spy']);
  await p.act('audience-remove', { id: audienceId });
  await p.submit('audience-remove-confirm', {});
  assert.deepEqual(groups(fameView(p.state)), ['Mansion staff']);
  assert.equal(p.toasts.filter(text => /changed while/.test(text)).length, 0);
});

test('The switches: paused, nothing the story says counts, and off, nothing it reported is taken in', async () => {
  const p = page([...entries(RIVER, 1)]);
  await p.act('tracking');
  p.state.host.reputation.replies = [...entries(RIVER, 1), ...entries('Rumor: He is a spy | Among: Mansion staff | Source: whispers', 3)];
  assert.deepEqual(fameView(p.state).records.map(item => item.title), ['Pulled Petra out of the river']);
  await p.act('tracking');
  assert.equal(fameView(p.state).records.length, 1);
  p.state.host.reputation.replies.push(...entries('Rumor: He sings at night | Among: Mansion staff | Source: Ram', 5));
  assert.equal(fameView(p.state).records.length, 2);
  await p.act('refill');
  assert.deepEqual([p.state.values['reputation.filled'], fameView(p.state).started, fameView(p.state).records.length], [false, false, 2]);
  p.state.values['reputation.enabled'] = false;
  assert.doesNotMatch(renderReputation(p.state), /He sings at night/);
  assert.match(renderReputation(page().state), /The next story reply writes down what people already know about you/);
});

// ---------------------------------------------------------------- the chat --
function host(values, chat = []) {
  const slot = [], events = new Map(), types = Object.fromEntries(['GENERATION_STARTED', 'GENERATION_ENDED', 'CHAT_CHANGED'].map(name => [name, name]));
  const ctx = { chat, name1: 'Natsuki Subaru', eventTypes: types, setExtensionPrompt(...args) { slot.push(args); }, eventSource: { on(name, fn) { events.set(name, [...(events.get(name) || []), fn]); }, off() {} } };
  const fame = attachReputation({ getContext: () => ctx, currentScope: () => 'A', storage: { getItem: () => JSON.stringify({ values }) }, isReleaseSelected: async () => true });
  return { fame, ctx, slot, start: async (type = 'normal') => { slot.length = 0; for (const fn of events.get('GENERATION_STARTED')) await fn(type, {}, false); return slot.at(-1)?.[1] ?? ''; } };
}
test('In a chat, the first reply is asked, a swipe of it is asked again, and the story date is kept', async () => {
  const values = freshChatState().values, f = host(values, [{ is_user: true, mes: 'Hello.' }]);
  assert.match(await f.start(), /Nothing is written down yet about what people have heard of Natsuki Subaru/);
  f.ctx.chat.push({ is_user: false, send_date: 'r1', swipe_id: 0, mes: `<!--\n<World_Update>\nClock: 17:49\n</World_Update>\n-->\n${block([RIVER, 'Deed: Swept the hall | Among: Emilia'])}\nEmilia.Mood: glad` });
  assert.match(await f.start('swipe'), /Nothing is written down yet/);
  const next = await f.start();
  assert.match(next, /Arlam villagers \(place\)[\s\S]*Pulled Petra out of the river[\s\S]*17:49/);
  assert.doesNotMatch(next, /Swept the hall/);
  const read = f.fame.read();
  assert.deepEqual([read.replies.length, read.people, read.user, Object.keys(read.times)], [1, ['Emilia'], 'Natsuki Subaru', ['1']]);
  assert.equal(await host({ ...values, 'reputation.enabled': false }, f.ctx.chat).start(), '');
});

test('A line counts however a model writes it, for every group it names, and only groups become groups', () => {
  const BRIDGE = ['deed', 'Mended the bridge', 'positive', 'minor', ['Arlam villagers', 'City guard']];
  const told = (lines, options = OPTIONS) => { const view = projectFame({}, entries(lines), options); return view.records.map(item => [item.kind, item.title, item.impact, item.significance, reach(view, item)]); };
  for (const lines of ['Deed | Mended the bridge | Among: Arlam villagers, City guard | Seen as: admired', 'Deed - Mended the bridge | Among: Arlam villagers + City guard', 'New deed: Mended the bridge | Heard by: Arlam villagers and City guard | Reputation: admired', 'Deed (admired, minor): Mended the bridge | Among: Arlam villagers / City guard',
    'Deed: Mended the bridge, Among: Arlam villagers and the City guard, Seen as: admired, Weight: minor', 'Deed: Mended the bridge | Among: Arlam villagers → City guard | Seen as: admired', 'Among: Arlam villagers, City guard | Deed: Mended the bridge | Seen as: admired',
    ['### Deed', 'Mended the bridge', '- Among: Arlam villagers', '- Among: City guard'], ['| Type | Headline | Among | Seen as |', '|---|---|---|---|', '| Deed | Mended the bridge | Among: Arlam villagers, City guard | admired |'], 'Deed: Mended the bridge | Among: Arlam villagers (they cheered), who saw it, City guard and soon the nobles']) assert.deepEqual(told(lines), [BRIDGE], String(lines));
  assert.deepEqual(told('1. Deed: Mended the bridge | Among: Arlam villagers, City guard 2. Rumor: He sleeps in the mill | Among: Arlam villagers')[1], ['rumor', 'He sleeps in the mill', 'neutral', 'minor', ['Arlam villagers']]);
  // No group, whoever was there, and one group whose name holds an "and".
  for (const name of ['no one yet', 'nobody else', 'same as before', 'not yet known', 'every group that heard']) assert.deepEqual(told(`Deed: Mended the bridge | Among: ${name}`), [], name);
  const crowd = placeAt => told('Deed: Mended the bridge | Among: everyone present', { ...OPTIONS, placeAt })[0][4];
  assert.deepEqual([crowd(() => 'the docks'), crowd(null)], [['People at the docks'], ['People who were there']]);
  assert.deepEqual(story([RIVER], ['Deed: Mended the bridge | Among: all who were there']).audiences.length, 2);
  assert.deepEqual(projectFame({}, [...entries([RIVER]), ...entries(['Deed: Mended the bridge | Among: everyone present'], 3)], { ...OPTIONS, placeAt: () => 'Arlam Village, the bridge' }).audiences.map(item => item.name), ['Arlam villagers']);
  assert.deepEqual(told('Deed: Mended the bridge | Among: House of Ash and Ember')[0][4], ['House of Ash and Ember']);
  // What it is now, not what it was; both is both; and what nobody could tell is not admired.
  for (const [said, impact] of [['condemned → admired', 'positive'], ['admired → condemned', 'negative'], ['from condemned to admired', 'positive'], ['respected but feared', 'mixed'], ['unknown', 'neutral'], ['condemned (was admired)', 'negative']]) assert.equal(told(`Deed: Mended the bridge | Among: Arlam villagers | Seen as: ${said}`)[0][2], impact, said);
  assert.equal(told('Fame: -3 | Among: Arlam villagers | Why: he hit a guard')[0][2], 'negative');
  assert.equal(story(['Deed: Mended the bridge | Among: Arlam villagers | Source: Subaru himself']).records[0].kind, 'rumor');
});

test('A listed bounty or rumor is found without its group, and a sum in words, a range or a step is read', () => {
  const POSTED = 'Bounty: Wanted for the granary fire | Among: City guard | Amount: 100 silver | Issuer: Captain Dorn', RUMOR = 'Rumor: He is a runaway noble | Among: City guard';
  const after = line => { const view = story([POSTED, RUMOR], [line]), { bounty } = view.records[0]; return [bounty.amount, bounty.currency, bounty.status, view.records[1].certainty, view.records.length]; };
  for (const [line, amount] of [['Bounty: Wanted for the granary fire | Amount: 100 → 250 silver', 250], ['Changed: Wanted for the granary fire | Amount: +50 silver', 150], ['Changed: Wanted for the granary fire | Amount: raised by fifty silver', 150], ['Changed: the bounty | Amount: raised to 250 silver', 250]]) assert.deepEqual(after(line), [amount, 'silver', 'active', 'unverified', 2], line);
  assert.deepEqual(after('Closed: the granary bounty | Status: paid'), [100, 'silver', 'paid', 'unverified', 2]);
  assert.deepEqual(after('Bounty: Wanted for the granary fire | Status: withdrawn'), [100, 'silver', 'withdrawn', 'unverified', 2]);
  assert.deepEqual(after('Debunked: He is a runaway noble - Ram laughed it off'), [100, 'silver', 'active', 'debunked', 2]);
  assert.deepEqual(after('Rumor: He is a runaway noble (debunked)'), [100, 'silver', 'active', 'debunked', 2]);
  const sum = amount => { const { bounty } = story([`Bounty: Wanted for arson | Among: City guard | Amount: ${amount} | Issuer: Dorn`]).records[0]; return [bounty.amount, bounty.currency]; };
  assert.deepEqual([sum('five hundred gold'), sum('500–600 gold'), sum('two thousand five hundred silver')], [[500, 'gold'], [500, 'gold'], [2500, 'silver']]);
  // Words that are no sum are told as they are.
  const ransom = story(['Bounty: Wanted for arson | Among: City guard | Amount: a king’s ransom | Issuer: Dorn']);
  assert.match(famePrompt(ransom, { user: 'Subaru' }), /no sum named from Dorn\. Wanted for arson\. Reward: a king’s ransom/);
});
