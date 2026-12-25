// The Character State bar at the end of each reply: Character thoughts, then Bonds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, tick } from './st-sim.mjs';
import { chatPage } from './st-page.mjs';
import { bondsHere, thinkerMoods, renderWorldCard } from '../extension/host-world-card.js';
import { PLACE_KEY } from '../extension/host-buttons.js';
import { renderCharacterState } from '../extension/ui/live-panels.js';
import { normalizeState } from '../extension/ui/workspace-state.js';
import { handleBondsAction } from '../extension/ui/bonds-panels.js';
import { replyThoughts } from '../extension/ui/reply-panels.js';
import { switchSystem } from '../extension/ui/system-switch.js';
import { bondsHistory, parseBondsReply, projectBonds } from '../extension/ui/bonds-model.js';

// ---------------------------------------------------------- what it shows --
const FIELDS = [{ id: 'affection', label: 'Affection', type: 'meter', max: 100 }, { id: 'trust', label: 'Trust', type: 'meter', max: 100 }, { id: 'stance', label: 'Stance', type: 'text' }];
const show = (data, view, { bondsAll = false, thoughts = [], at = 3 } = {}) => {
  const split = view && bondsHere({ view }, data);
  return renderCharacterState({ thoughts, moods: thinkerMoods(thoughts.map(item => item.name), data), bonds: split && { ...split, ...view, at }, bondsAll });
};

test('Bonds shows who is in the reply’s scene with their mood and meters, and everyone on request', () => {
  const view = { fields: FIELDS, people: [{ name: 'Kadomon', values: { affection: 20, trust: 27 }, log: [] }, { name: 'Emilia', values: { affection: 40, trust: 30, stance: 'Warming up' }, log: [{ at: 3, kind: 'change', field: 'Affection', applied: 1, reason: 'He got hurt saving the fruit' }] }] };
  const data = { view: { cast: [{ name: 'Emilia the half-elf', present: true, mood: 'Concerned' }, { name: 'Left Gate Guard', present: true }, { name: 'Kadomon', present: false, mood: 'Gruff' }] } };
  const html = show(data, view);
  assert.match(html, /<h3><svg[^]*?<\/svg>Bonds<\/h3><div class="rp-bonds-tools">[^]*?<button type="button" class="selected" data-rp-bonds="here"[^>]*aria-pressed="true">In this scene <b>2<\/b><\/button><button type="button" class="" data-rp-bonds="all"[^>]*>All characters <b>3<\/b><\/button>[^]*?data-nav="bonds">[^]*?Edit<\/button>/);
  // One row per person here: the mood from the scene and the text fields on the left, the meters in a grid.
  assert.match(html, /<article class="rp-bond-row"><div class="rp-bond-side">[^]*?<h4>Emilia<\/h4><\/header><dl class="rp-bond-words"><div><dt>Mood<\/dt><dd>Concerned<\/dd><\/div><div><dt>Stance<\/dt><dd>Warming up<\/dd><\/div><\/dl><\/div>/);
  assert.match(html, /<div class="rp-bond-grid"><div class="rp-bond-meter"><span>Affection<\/span><strong>40<small>\/100<\/small><\/strong>/);
  assert.match(html, /<p class="rp-bond-last is-up"><strong>Affection \+1<\/strong><span>He got hurt saving the fruit<\/span>/);
  assert.doesNotMatch(html, /<h4>Kadomon<\/h4>/);
  // Someone here with no bond yet has no numbers either.
  assert.match(html, /<h4>Left Gate Guard<\/h4><\/header><\/div>\s*<div class="rp-bond-main"><p class="rp-bond-last is-quiet"><span>No first impression of you yet\./);
  // A change from an earlier reply says which one, and is quiet.
  assert.match(show(data, view, { at: 7 }), /<p class="rp-bond-last is-quiet"><strong>Message 3 · Affection \+1</);
  // Someone who left is kept in the full list once they have an opinion of you, which is shown.
  const met = { view: { cast: [{ name: 'Emilia', present: true, opinion: 'A kind stranger' }, { name: 'Ram', present: false, opinion: 'A late riser' }, { name: 'Passer-by', present: false }] } };
  const metHtml = show(met, view, { bondsAll: true });
  assert.match(metHtml, /<h4>Emilia<\/h4>[^]*?<dt>Sees you as<\/dt><dd>A kind stranger<\/dd>/);
  assert.match(metHtml, /<h4>Ram<\/h4><\/header><span class="rp-character-tag is-away">Not here<\/span>/);
  assert.doesNotMatch(metHtml, /Passer-by/);
  assert.doesNotMatch(show({ ...met, off: ['opinion'] }, view, { bondsAll: true }), /Sees you as/);
  // Everyone: the people here first, the rest marked not here, with their mood from where they went.
  const all = show(data, view, { bondsAll: true });
  assert.match(all, /<h4>Emilia<\/h4><\/header><span class="rp-character-tag">In the scene<\/span>[^]*?<h4>Kadomon<\/h4><\/header><span class="rp-character-tag is-away">Not here<\/span><dl class="rp-bond-words"><div><dt>Mood<\/dt><dd>Gruff<\/dd>/);
  // A field with no usable maximum is read out of 100.
  const odd = show(data, { fields: [{ id: 'affection', label: 'Affection', type: 'meter', max: 0 }], people: [{ name: 'Emilia', values: { affection: 40 }, log: [{ at: 3, kind: 'change', field: 'Affection', applied: -2 }] }] });
  assert.match(odd, /<small>\/100<\/small><\/strong>[^]*?width:\d+%/);
  assert.doesNotMatch(odd, /NaN|Infinity|undefined/);
  assert.match(odd, /<p class="rp-bond-last is-down"><strong>Affection −2<\/strong><\/p>/);
  // Moods switched off are not shown.
  assert.doesNotMatch(show({ ...data, off: ['feelings'] }, view), /<dt>Mood<\/dt>/);
  // Nobody else here, and nobody the reply changed.
  const empty = show({ view: { cast: [] } }, view, { at: 7 });
  assert.match(empty, /In this scene <b>0<\/b>[^]*All characters <b>2<\/b>[^]*Nobody else is in this scene\./);
  // Everything a reply says is text.
  assert.doesNotMatch(show({ view: { cast: [{ name: '<b>x</b>', present: true, mood: '<i>' }] } }, { fields: FIELDS, people: [] }, { thoughts: [{ name: '<b>x</b>', text: '<script>' }] }), /<b>x|<i>|<script/);
});

test('Whoever a reply changed is in its bar, also when they left in it', () => {
  const log = (at, applied) => [{ at, kind: 'change', field: 'Trust', applied, reason: 'you lied to her' }];
  const view = { fields: FIELDS, people: [{ name: 'Mira', values: { Trust: 26 }, log: log(3, -4) }, { name: 'Tomas', values: {}, log: log(1, 1) }, { name: 'Rem', values: {}, log: [] }] };
  const data = { view: { cast: [{ name: 'Mira', present: false }, { name: 'Tomas', present: false }, { name: 'Rem', present: true }] } };
  const html = show(data, view);
  assert.match(html, /In this scene <b>2<\/b>[^]*?All characters <b>3<\/b>[^]*?<h4>Rem<\/h4><\/header><\/div>[^]*?<h4>Mira<\/h4><\/header><span class="rp-character-tag is-away">Not here<\/span>[^]*?Trust −4/);
  assert.doesNotMatch(html, /<h4>Tomas<\/h4>/);
  assert.doesNotMatch(show(data, view, { at: 5 }), /<h4>Mira<\/h4>/);
});

test('Bonds are honest about who is here, and with the scene switched off nobody is placed', () => {
  const people = ['Emilia', 'Felt', 'Kadomon', 'Archive Keeper'].map(name => ({ name, values: {}, log: [] })), view = { fields: [FIELDS[1]], people };
  const cast = [{ name: "Emilia's father", present: true }, { name: "Felt's grandfather Rom", present: true }, { name: 'Kadomon the fruit vendor', present: true }, { name: 'the archive keeper', present: true }];
  const split = bondsHere({ view }, { view: { cast } });
  assert.deepEqual(split.here.map(person => person.name), ['Kadomon', 'Archive Keeper']);
  // The others have no bond yet: they stand at the starting values.
  assert.deepEqual(split.starting.map(person => person.name), ["Emilia's father", "Felt's grandfather Rom"]);
  // With the people in the scene switched off, nobody is placed and nobody is marked here.
  assert.equal(bondsHere({ view }, { off: ['cast'], view: { cast } }).known, false);
  const html = show({ off: ['cast'], view: { cast } }, view);
  assert.doesNotMatch(html, /In the scene|Not here|In this scene|data-rp-bonds/);
  assert.equal((html.match(/class="rp-bond-row"/g) || []).length, 4);
});

test('Character thoughts stand above Bonds in the same view, each thinker with their mood in that reply', () => {
  const view = { cast: [{ name: 'Emilia', present: true, mood: 'Worried' }] }, thoughts = [{ name: 'Emilia', text: 'He is hiding something.' }, { name: 'Puck', text: 'Interesting boy.' }];
  const html = show({ view }, { fields: FIELDS, people: [] }, { thoughts });
  assert.deepEqual([...html.matchAll(/<h3><svg[^]*?<\/svg>([^<]+)<\/h3>/g)].map(match => match[1]), ['Character thoughts', 'Bonds']);
  assert.doesNotMatch(html, /role="tab| hidden[ >]/, 'both are there at once, with nothing to click through');
  assert.match(html, /<h4>Emilia<\/h4><span class="rp-thought-mood">Worried<\/span><\/div><\/header><blockquote>He is hiding something\.<\/blockquote>/);
  assert.match(html, /<h4>Puck<\/h4><\/div>/);
  const only = [{ name: 'Emilia', text: 'Hm.' }], alone = data => show(data, null, { thoughts: only });
  assert.doesNotMatch(alone({ view, off: ['feelings'] }), /Worried|Bonds/);
  // Matched as Bonds matches names: "Emilia" is "Emilia the half-elf".
  const longer = { cast: [{ name: 'Emilia the half-elf', present: true, mood: 'Curious' }] };
  assert.match(alone({ view: longer }), /<h4>Emilia<\/h4><span class="rp-thought-mood">Curious</);
  assert.doesNotMatch(alone({ view: longer, parts: { world: false } }), /Curious/);
});

test('The World State window has no Bonds or Character thoughts tab, and no bond among what changed', () => {
  const data = { view: { scene: { location: 'Inn' }, cast: [{ name: 'Mira', present: true }], items: [] }, changes: { at: 3, world: [{ label: 'Place', from: 'Road', to: 'Inn' }] } };
  const blocks = ['world', 'inventory', 'quests', 'body', 'chatter', 'bonds'].map(id => ({ id }));
  for (const tab of ['bonds', 'chatter', 'world']) {
    const html = renderWorldCard(data, { tab, scene: { blocks, panels: { chatter: [{ name: 'Mira', text: 'Hm.' }] } }, values: {} });
    assert.match(html, /data-rw-panel="world"/, 'an old link opens the first tab');
    assert.doesNotMatch(html, /Bond|Character thoughts|Hm\.|data-rw-tab="(?:bonds|chatter)"/);
  }
});

// ------------------------------------------------- bonds as each reply left them --
const entries = lines => lines.map(([index, line]) => ({ index, key: `k${index}:${line}`, ops: parseBondsReply(`<!--\n<Bonds_Update>\n${line}\n</Bonds_Update>\n-->`).blocks[0].ops, dropped: 0 }));
const plain = people => people.map(person => ({ name: person.name, values: person.values }));
test('Bonds as each reply left them are what the story kept up to that reply, from one pass', () => {
  const list = entries([[1, 'Mira.Known: Affection 38, Trust 52 (old friends)'], [3, 'Mira.Trust: +1 (you listened)'], [5, 'Tomas.Trust: +1 (you paid)\nMira.Trust: -2 (you lied)'], [9, 'Mira.Affection: +1 (you came back)']]);
  const options = { fields: FIELDS }, history = bondsHistory(null, list, { ...options, last: 9 });
  for (let index = 0; index < 11; index++) assert.deepEqual(plain(history.at(index)), plain(projectBonds(null, list.filter(reply => reply.index <= index), options).people), `after ${index}`);
  // Only the changes of the last reply that moved anything come along.
  assert.deepEqual(history.at(3)[0].log.map(entry => entry.at), [4]);
  assert.deepEqual(history.at(7).find(person => person.name === 'Mira').log.map(entry => entry.reason), ['you lied']);
});

test('Bonds of replies a save took in are read back from each person’s own history', () => {
  const list = entries([[1, 'Mira.Known: Affection 38, Trust 52 (old friends)'], [3, 'Mira.Trust: +1 (you listened)'], [5, 'Tomas.Trust: +1 (you paid)\nMira.Trust: -2 (you lied)'], [9, 'Mira.Affection: +1 (you came back)']]);
  const options = { fields: FIELDS }, before = bondsHistory(null, list, { ...options, last: 9 }), upTo = projectBonds(null, list.slice(0, 3), options);
  // Saved on the Bonds page after the third update, with Affection set by hand.
  const mira = upTo.people.find(person => person.name === 'Mira');
  const stored = { people: upTo.people.map(person => person !== mira ? person : { ...person, values: { ...person.values, Affection: 70 }, log: [...person.log, { at: 7, kind: 'edit', field: 'Affection', from: mira.values.Affection, to: 70, text: 'Affection set to 70 by you' }] }) };
  const after = bondsHistory(stored, list, { ...options, last: 9, absorbed: list.slice(0, 3).map(reply => reply.key), tail: { index: 6, keys: ['k'] } });
  for (const index of [0, 1, 3, 5]) assert.deepEqual(plain(after.at(index)).sort((a, b) => a.name.localeCompare(b.name)), plain(before.at(index)).sort((a, b) => a.name.localeCompare(b.name)), `after ${index}`);
  assert.equal(after.at(6).find(person => person.name === 'Mira').values.Affection, 70);
  assert.ok(after.at(9).find(person => person.name === 'Mira').values.Affection > 70);
});

test('A tracker nobody had a number on stays "Not set" in the bars before its first change, also after a save', () => {
  const list = entries([[1, 'Mira.Known: Affection 38 (old friends)'], [3, 'Mira.Affection: +1 (you listened)'], [5, 'Mira.Trust: +3 (you kept your word)']]);
  const options = { fields: FIELDS }, live = bondsHistory(null, list, { ...options, last: 5 }), stored = { people: projectBonds(null, list, options).people };
  const saved = bondsHistory(stored, list, { ...options, last: 5, absorbed: list.map(reply => reply.key), tail: { index: 5, keys: [list[2].key] } });
  assert.deepEqual(plain(live.at(3)), [{ name: 'Mira', values: { Affection: 39 } }]);
  for (const index of [0, 1, 3, 5]) assert.deepEqual(plain(saved.at(index)), plain(live.at(index)), `after ${index}`);
});

test('A number set by hand on a reply that was swiped since leaves the older bars at what they said', () => {
  const list = entries([[1, 'Mira.Known: Trust 52 (old friends)'], [3, 'Mira.Trust: +4 (you listened)'], [3, 'Mira.Trust: -1 (you lied)']]), options = { fields: FIELDS };
  // The +4 was swiped away after Trust was set from 56 to 80: its line has left the history, the edit still says "from 56".
  const stored = { people: [{ name: 'Mira', values: { Trust: 80 }, log: [{ at: 2, kind: 'known', field: '', text: 'Trust 52', reason: 'old friends' }, { at: 4, kind: 'edit', field: 'Trust', from: 56, to: 80 }] }] };
  const history = bondsHistory(stored, [list[0], list[2]], { ...options, last: 3, absorbed: [list[0].key] });
  assert.equal(history.at(1)[0].values.Trust, 52);
  assert.equal(history.at(3)[0].values.Trust, 79);
});

test('In a long story a save does not put people into the bars from before they were met', () => {
  const list = entries([[1, 'Mira.Known: Affection 38, Trust 52 (old friends)'], ...Array.from({ length: 120 }, (_, i) => [3 + 2 * i, i === 5 ? 'Tomas.Known: Affection 20 (a trader)' : `${i > 5 && i % 2 ? 'Tomas' : 'Mira'}.Affection: ${i % 4 < 2 ? '+' : '-'}1 (reason ${i})`])]);
  const options = { fields: FIELDS }, last = list.at(-1).index, stored = { people: projectBonds(null, list, options).people };
  const saved = bondsHistory(stored, list, { ...options, last, absorbed: list.map(reply => reply.key), tail: { index: last, keys: [list.at(-1).key] } });
  assert.deepEqual(saved.at(0), []);
  assert.deepEqual(saved.at(9).map(person => person.name), ['Mira']);
  assert.deepEqual(saved.at(13).map(person => person.name).sort(), ['Mira', 'Tomas']);
});

// -------------------------------------------------------- in SillyTavern --
const hidden = (...blocks) => `\n<!--\n${blocks.join('\n')}\n-->`;
const world = (...lines) => `<World_Update>\n${lines.join('\n')}\n</World_Update>`, bond = (...lines) => `<Bonds_Update>\n${lines.join('\n')}\n</Bonds_Update>`, thinks = (...lines) => `<NPC_Inner_Chatter>\n${lines.join('\n')}\n</NPC_Inner_Chatter>`;
const FIRST = `She looks up.${hidden(world('Mira.Mood: Wary', 'Tomas.Mood: Calm'), bond('Mira.Known: Affection 38, Trust 52 (old friends)', 'Tomas.Known: Affection 12, Trust 31 (from the road)'), thinks('Mira: He is late again.', 'Tomas: Here we go.'))}`;
const SECOND = `She pours.${hidden(world('Mira.Mood: Pleased', 'Offscreen: Tomas (in the yard)'), bond('Mira.Trust: +1 (you said sorry)'), thinks('Mira: He said sorry.'))}`;
const next = n => `She waits.${hidden(world(`Mira.Mood: Mood ${n}`), bond(`Mira.Trust: -1 (reason ${n})`), thinks(`Mira: Thought ${n}.`))}`;
const said = (mes, n) => ({ name: 'Mira', is_user: false, is_system: false, mes, swipe_id: 0, swipes: [mes], swipe_info: [{ send_date: at(n), extra: {} }], send_date: at(n), extra: {} });
const at = n => new Date(Date.parse('2026-03-01T09:00:00Z') + n * 60000).toISOString();
const you = (mes, n) => ({ name: 'Ari', is_user: true, is_system: false, mes, send_date: at(n), extra: {} });
const settle = () => tick(25);

async function open(chat = [you('Hello.', 0), said(FIRST, 1), you('Sorry.', 2), said(SECOND, 3)], values = {}) {
  const page = chatPage(), st = await boot(chat, { page }), bridge = await st.bridge();
  const state = { ...normalizeState(bridge.load() ?? bridge.fresh(), { strict: false, nativeMode: true }), nativeMode: true, host: {} };
  const save = async patch => { Object.assign(state.values, patch); bridge.save({ schemaVersion: 3, values: state.values, subtabs: {}, activeTab: 'world' }); await settle(); };
  await save({ 'blockStack.order': ['world', 'inventory', 'quests', 'body', 'bonds', 'chatter'], ...values });
  return { st, page, bridge, state, save, says: async (text, options = {}) => { await st.userSays('Go on.'); await st.generate('normal', { text, ...options }); await settle(); } };
}
const click = async node => { node.click(); await settle(); };

test('Every story reply has its own bar at its very end, with what was so at that reply; the newest is open', async () => {
  const system = { name: 'System', is_user: false, is_system: true, mes: 'A note.', extra: { type: 'comment' }, send_date: at(4) };
  const { st, page } = await open([you('Hello.', 0), said(FIRST, 1), you('Sorry.', 2), said(SECOND, 3), system]);
  assert.equal(page.bars(), '-c-O-', 'none under your own messages or a note');
  assert.equal(page.row(3).querySelector('.mes_block').children.at(-1), page.bar(3));
  assert.match(page.head(3).textContent, /^Character State/);
  assert.equal(page.head(3).tagName, 'BUTTON');
  assert.deepEqual([1, 3].map(index => page.head(index).getAttribute('aria-expanded')), ['false', 'true']);
  // A closed bar is empty until it is opened.
  assert.equal(page.bar(1).querySelector('.radiance-cstate-body').innerHTML, '');
  assert.match(page.text(3), /^Character thoughts M Mira Pleased He said sorry\. Bonds/);
  assert.match(page.text(3), /Trust \+0\.8 you said sorry/);
  assert.doesNotMatch(page.text(3), /Here we go|T Tomas/, 'Tomas has left the scene');
  await click(page.head(1));
  assert.equal(page.bars(), '-O-O-');
  assert.match(page.text(1), /Mira Wary He is late again\. T Tomas Calm Here we go\. Bonds/);
  assert.match(page.text(1), /Trust 52\/100/);
  assert.doesNotMatch(page.text(1), /sorry|Pleased/);
  // Hidden from the AI, a story reply is still part of the story.
  st.chat[1].is_system = true; page.draw(); await settle();
  assert.equal(page.bars(), '-O-O-');
  st.host.dispose();
  assert.equal(page.bars(), '-----');
});

test('A bar comes with the finished reply, never while it is written, and the one before it closes', async () => {
  const { st, page } = await open(), seen = [], save = st.saveReply;
  st.saveReply = async function (...args) { const result = await save.apply(this, args); page.draw(); await settle(); seen.push(page.bars()); return result; };
  await st.userSays('Go on.'); await settle();
  assert.equal(page.bars(), '-c-O-');
  await st.generate('normal', { text: next(1) }); await settle();
  assert.deepEqual(seen.splice(0), ['-c-c--']);
  assert.equal(page.bars(), '-c-c-O');
  assert.match(page.text(5), /Thought 1\.[^]*Trust −1 reason 1/);
  // Not streamed.
  await st.userSays('Go on.'); await st.generate('normal', { text: next(2), streaming: false }); await settle();
  assert.equal(page.bars(), '-c-c-c-O');
  // A new swipe has none until it is written; another one read again has its own.
  seen.length = 0;
  await st.swipeNew({ text: next(3) }); await settle();
  assert.deepEqual(seen, ['-c-c-c--']);
  assert.match(page.text(7), /Thought 3\.[^]*reason 3/); assert.doesNotMatch(page.text(7), /reason 2/);
  await st.swipeTo(0); await settle();
  assert.match(page.text(7), /Thought 2\.[^]*reason 2/);
  // Regenerated.
  await st.generate('regenerate', { text: next(4) }); await settle();
  assert.match(page.text(7), /Thought 4\./);
  // Stopped halfway: what was written is what counts.
  await st.userSays('Go on.'); await st.generate('normal', { text: `${next(5)}${' '.repeat(400)}`, stop: 'mid' }); await settle();
  assert.match(page.text(9), /Thought 5\./);
  assert.equal(page.bars(), '-c-c-c-c-O');
  // Continued: the bar stays, once.
  await st.generate('continue', { text: ' And more.' }); await settle();
  assert.equal(page.bars(), '-c-c-c-c-O');
  assert.deepEqual(st.errors, []);
  st.host.dispose();
});

test('Editing or deleting a reply, and another chat, leave each bar with its own story', async () => {
  const { st, page } = await open();
  await click(page.head(1));
  st.chat[1].mes = FIRST.replace('Trust 52', 'Trust 40').replace('He is late again.', 'He came.');
  await st.emit('MESSAGE_EDITED', 1); await st.emit('MESSAGE_UPDATED', 1); await settle();
  assert.match(page.text(1), /He came\.[^]*Trust 40\/100/);
  assert.match(page.text(3), /Trust 41\/100/, 'what came after follows');
  // An edit that takes its updates away takes its thoughts; the bonds from before it are none.
  st.chat[1].mes = 'She looks up.'; await st.emit('MESSAGE_UPDATED', 1); await settle();
  assert.equal(page.bars(), '---O');
  st.chat.length = 3; await st.emit('MESSAGE_DELETED', 3); await settle();
  assert.equal(page.bars(), '---');
  st.ctx.chatId = 'chat-2'; st.ctx.chat.splice(0, 3, said(FIRST, 1)); await st.emit('CHAT_CHANGED', 'chat-2'); await settle();
  assert.equal(page.bars(), 'O');
  st.host.dispose();
});

test('More messages above get their bars, closed, and the others stay as they are', async () => {
  const page = chatPage(); page.from = 2;
  const st = await boot([you('Hello.', 0), said(FIRST, 1), you('Sorry.', 2), said(SECOND, 3)], { page }); await settle();
  assert.equal(page.bars(), '-O');
  const newest = page.bar(3);
  page.from = 0; page.draw(); await settle();
  assert.equal(page.bars(), '-c-O'); assert.equal(page.bar(3), newest);
  st.host.dispose();
});

test('Closing the newest keeps the next ones closed, opening it opens them, and an older bar set by hand stays so', async () => {
  const { st, page, says } = await open();
  await click(page.head(3));
  assert.equal(page.bars(), '-c-c');
  await says(next(1));
  assert.equal(page.bars(), '-c-c-c');
  // Kept for the account where the World State window keeps its size.
  assert.equal(JSON.parse(st.store.get(PLACE_KEY)).stateOpen, false);
  await click(page.head(5));
  await says(next(2));
  assert.equal(page.bars(), '-c-c-c-O', 'only the newest is open, also when it was opened by hand');
  await click(page.head(1)); await says(next(3));
  assert.equal(page.bars(), '-O-c-c-c-O', 'an older one opened by hand stays open');
  assert.equal(JSON.parse(st.store.get(PLACE_KEY)).stateOpen, true);
  st.host.dispose();
});

test('The newest reply stays in view above its open bar when SillyTavern takes the chat to its end', async () => {
  const { st, page, says } = await open(), chat = page.chat, VIEW = 600, TEXT = 300, BODY = 900;
  // A page of its own: 300 px of text in each row and 900 px for an open bar.
  const tall = row => TEXT + (row.querySelector('.radiance-cstate.is-open') ? BODY : 0), full = () => chat.children.reduce((sum, row) => sum + tall(row), 0);
  let top = 0;
  const El = chat.constructor, end = () => { chat.scrollTop = 1e6; for (const run of chat.listeners.scroll ?? []) run(); };
  Object.defineProperty(chat, 'scrollTop', { get: () => top, set: value => { top = Math.max(0, Math.min(value, full() - VIEW)); } });
  Object.defineProperties(chat, { clientHeight: { value: VIEW }, scrollHeight: { get: full } });
  El.prototype.getBoundingClientRect = function () {
    if (this === chat) return { top: 0, bottom: VIEW };
    const row = chat.children.find(node => node.contains(this)), from = chat.children.slice(0, chat.children.indexOf(row)).reduce((sum, node) => sum + tall(node), 0) - top;
    return this.classes.includes('radiance-cstate') ? { top: from + TEXT, bottom: from + tall(row) } : { top: from, bottom: from + TEXT };
  };
  try {
    const textAt = () => { const row = chat.children.at(-1), box = row.querySelector('.mes_text').getBoundingClientRect(); return [row.getAttribute('mesid'), box.top, box.bottom]; };
    // A whole reply: SillyTavern goes to the end once more after the bar is there.
    end(); await says(next(1)); end();
    assert.deepEqual(textAt(), ['5', 0, 300]);
    // Another version of it, and back to the first one, from the end of the chat.
    await st.swipeNew({ text: next(2) }); await settle(); end();
    assert.deepEqual(textAt(), ['5', 0, 300]);
    chat.scrollTop = 1e6; await st.swipeTo(0); await settle(); end();
    assert.deepEqual(textAt(), ['5', 0, 300]);
    // A moment later the end is the end.
    const now = Date.now;
    try { Date.now = () => now() + 5000; end(); } finally { Date.now = now; }
    assert.deepEqual(textAt(), ['5', -600, -300]);
  } finally { delete El.prototype.getBoundingClientRect; }
  st.host.dispose();
});

test('Everyone can be shown instead of the scene, in every bar', async () => {
  const { st, page } = await open();
  await click(page.bar(3).querySelector('[data-rp-bonds="all"]'));
  assert.match(page.text(3), /Mira In the scene[^]*Tomas Not here/);
  assert.equal(st.document.activeElement, undefined, 'the focus is only moved for a button that had it');
  await click(page.bar(3).querySelector('[data-rp-bonds="here"]'));
  assert.doesNotMatch(page.text(3), /Tomas/);
  st.host.dispose();
});

test('In the World State window instead, no reply has a bar until it is under the replies again', async () => {
  const { st, page, bridge, says } = await open();
  assert.equal(bridge.setDock({ people: 'window' }), true); await settle();
  assert.equal(page.bars(), '----');
  await says(next(1));
  assert.equal(page.bars(), '------');
  bridge.setDock({ people: 'reply' }); await settle();
  assert.equal(page.bars(), '-c-c-O');
  assert.match(page.text(5), /Thought 1\.[^]*reason 1/);
  assert.deepEqual(st.errors, []);
  st.host.dispose();
});

test('Whoever was met in passing leaves the full list after a while, unless they wait for a quest, and older bars keep them', async () => {
  const start = `She points at the stall.${hidden(world('Mira.Mood: Wary'), bond('Mira.Known: Affection 38, Trust 52 (old friends)', 'Otto.Start: Trust 12 (a tobacconist)', 'Runa.Start: Trust 15 (a herbalist)'), '<Quests_Update>\nOffered: Moonleaf for Runa | Type: Task | From: Runa | Reward: 20 silver | Goals: Bring five moonleaves\n</Quests_Update>')}`;
  const chat = Array.from({ length: 32 }, (_, n) => n % 2 ? said(n === 1 ? start : next(n), n) : you('I walk on.', n));
  const { page, says } = await open(chat), listed = index => ['Mira', 'Otto', 'Runa'].filter(name => new RegExp(`${name} (?:In the scene|Not here)`).test(page.text(index)));
  await click(page.bar(31).querySelector('[data-rp-bonds="all"]'));
  assert.deepEqual(listed(31), ['Mira', 'Runa']);
  assert.match(page.text(31), /All characters2/);
  await click(page.head(29));
  assert.deepEqual(listed(29), ['Mira', 'Otto', 'Runa']);
  // The reply that comes back to them has them with their numbers.
  await says(`He waves.${hidden(bond('Otto.Trust: +1 (you came back)'))}`);
  assert.deepEqual(listed(33), ['Mira', 'Otto', 'Runa']);
  assert.match(page.text(33), /Trust 13\/100/);
});

test('Switched off or hidden, each part leaves the bar, and without both there are no bars', async () => {
  const { st, page, state, save } = await open();
  const titles = () => page.bar(3)?.querySelectorAll('h3').map(node => node.textContent.trim()) ?? [];
  assert.deepEqual(titles(), ['Character thoughts', 'Bonds']);
  switchSystem(state, 'bonds', false); await save();
  assert.deepEqual(titles(), ['Character thoughts']);
  switchSystem(state, 'bonds', true); await save({ 'blockStack.overrides.chatter.visibility': 'hidden' });
  assert.deepEqual(titles(), ['Bonds']);
  await save({ 'blockStack.overrides.bonds.visibility': 'hidden' });
  assert.equal(page.bars(), '----');
  await save({ 'blockStack.overrides.bonds.visibility': 'open', 'blockStack.overrides.chatter.visibility': 'open', 'blockStack.order': ['world', 'chatter'] });
  assert.deepEqual(titles(), ['Character thoughts'], 'a block taken out is not shown');
  st.host.dispose();
});

test('Without a story update there is no bar, and your own thoughts are never listed', async () => {
  const { st, page, says } = await open([said('A plain greeting.', 0)]);
  assert.equal(page.bars(), '-');
  await says(`Hm.${hidden(thinks('Ari: I am hungry.', 'Mira: So is he.'))}`);
  assert.match(page.text(2), /Mira So is he\./); assert.doesNotMatch(page.text(2), /hungry/);
  // Another persona's: whoever is played is left out.
  assert.deepEqual(replyThoughts(st.chat[2], ['Mira']), [{ name: 'Ari', text: 'I am hungry.' }]);
  st.host.dispose();
});

test('A thought that lost its name to SillyTavern’s trimming is the sender’s, unless a narrator’s card sent it', async () => {
  const mes = `She waits.${hidden(world('Mira.Mood: Warm', 'Tomas.Mood: Dry'), thinks('Tomas: Good stew.', 'He stayed.'))}`;
  const { st, page } = await open([you('Hello.', 0), said(mes, 1), you('Hm.', 2), { ...said(mes, 3), name: 'Lantern Rest' }]);
  await click(page.head(1));
  assert.match(page.text(1), /Tomas ?Dry ?Good stew\. ?M ?Mira ?Warm ?He stayed\./);
  assert.match(page.text(3), /Tomas ?Dry ?Good stew\. He stayed\./);
  st.host.dispose();
});

test('A change saved on the Bonds page shows in the newest bar, and older bars stay as they were', async () => {
  const { st, page, state, bridge, save } = await open();
  await click(page.head(1));
  const older = page.text(1);
  // The page's own editor: Affection set from 38 to 80.
  Object.defineProperty(state.host, 'bonds', { get: () => bridge.readBonds() });
  const dialog = { querySelector: selector => selector === '[data-person]' ? { dataset: { person: 'Mira' } } : /bond-name/.test(selector) ? { value: 'Mira' } : null, querySelectorAll: () => [{ dataset: { bondField: 'Affection', was: '38' }, value: '80' }] };
  handleBondsAction('bonds:person-save', { dataset: {}, closest: () => dialog }, { state, changed() {}, render() {}, closeModal() {}, toast() {} });
  await save();
  assert.match(page.text(3), /Affection 80\/100[^]*Affection set to 80 by you/);
  assert.equal(page.text(1), older);
  st.host.dispose();
});

test('Open bars wear the dialogue colors as they are now, and are drawn again only when one changes', async () => {
  const picked = (mes, ...lines) => mes.replace('\n-->', `\n<Colors_Update>\n${lines.join('\n')}\n</Colors_Update>\n-->`);
  const { st, page, save, says } = await open([you('Hello.', 0), said(picked(FIRST, 'Mira = #C0392B'), 1), you('Sorry.', 2), said(SECOND, 3)]);
  const body = index => page.bar(index).querySelector('.radiance-cstate-body').innerHTML;
  const worn = index => [...body(index).matchAll(/<article class="(rp-[a-z-]+)[^"]*"(?: style="--who:(#[^;]*);[^"]*")?>[^]*?<h4>([^<]*)</g)].map(([, card, color = '', name]) => `${card} ${name} ${color}`.trim());
  await click(page.head(1));
  assert.deepEqual(worn(1), ['rp-thought Mira', 'rp-thought Tomas', 'rp-bond-row Mira', 'rp-bond-row Tomas'], 'Dialogue Colors starts switched off');
  await save({ 'addons.color': true, 'dialogueColors.assignments': [] });
  assert.deepEqual(worn(1), ['rp-thought Mira #C0392B', 'rp-thought Tomas', 'rp-bond-row Mira #C0392B', 'rp-bond-row Tomas']);
  assert.deepEqual(worn(3), ['rp-thought Mira #C0392B', 'rp-bond-row Mira #C0392B']);
  // Your own choice, set on the Dialogue Colors page.
  await save({ 'dialogueColors.assignments': [{ id: 'm', name: 'Mira', color: '#5FA8FF' }] });
  assert.deepEqual([worn(1)[0], worn(3)[0]], ['rp-thought Mira #5FA8FF', 'rp-thought Mira #5FA8FF']);
  // A color the story gives later counts in the older bars too; a reply without one leaves them alone.
  const kept = page.bar(1).querySelector('.rp-thought');
  await says(next(1));
  assert.equal(page.bar(1).querySelector('.rp-thought'), kept);
  await says(picked(next(2), 'Tomas = #3FA34D'));
  assert.deepEqual(worn(1), ['rp-thought Mira #5FA8FF', 'rp-thought Tomas #3FA34D', 'rp-bond-row Mira #5FA8FF', 'rp-bond-row Tomas #3FA34D']);
  // And goes with the reply that gave it.
  st.chat.length = 7; await st.emit('MESSAGE_DELETED', 7); await settle();
  assert.equal(worn(1)[1], 'rp-thought Tomas');
  st.host.dispose();
});

test('Whatever is set by hand counts from the reply it was set at: a first number, words, a number taken away', async () => {
  const plainReply = `She nods.${hidden(world('Mira.Mood: Calm'))}`;
  const { st, page, state, bridge, save } = await open([you('Hello.', 0), said(`She looks up.${hidden(world('Mira.Mood: Wary'), bond('Mira.Start: Affection 38 (old friends)'))}`, 1), you('Sorry.', 2), said(plainReply, 3), you('And now?', 4)],
    { 'blockFields.bonds': [{ label: 'Affection', type: 'meter', max: 100 }, { label: 'Trust', type: 'meter', max: 100 }, { label: 'Stance', type: 'text' }] });
  await click(page.head(1));
  const older = page.text(1);
  assert.match(older, /Affection 38\/100[^]*Trust Not set/);
  Object.defineProperty(state.host, 'bonds', { get: () => bridge.readBonds() });
  const set = async (field, was, value) => {
    const dialog = { querySelector: selector => selector === '[data-person]' ? { dataset: { person: 'Mira' } } : /bond-name/.test(selector) ? { value: 'Mira' } : null, querySelectorAll: () => [{ dataset: { bondField: field, was }, value }] };
    handleBondsAction('bonds:person-save', { dataset: {}, closest: () => dialog }, { state, changed() {}, render() {}, closeModal() {}, toast() {} });
    await save();
  };
  await set('Affection', '38', '60'); await set('Trust', '', '50'); await set('Stance', '', 'Curious');
  assert.match(page.text(3), /Curious[^]*Affection 60\/100[^]*Trust 50\/100[^]*Trust set to 50 by you[^]*Stance set to Curious by you/);
  assert.equal(page.text(1), older);
  await set('Trust', '50', '');
  assert.match(page.text(3), /Trust Not set[^]*Trust cleared by you/);
  assert.equal(page.text(1), older);
  // With the reply it was set at gone, it is still what you set, and no message is named that is not there.
  st.chat.length = 2; await st.emit('MESSAGE_DELETED', 2); await settle();
  assert.match(page.text(1), /Affection 60\/100[^]*Affection set to 60 by you/);
  assert.doesNotMatch(page.text(1), /Message 4/);
  st.host.dispose();
});

test('The bar is only a display: the messages and what the AI receives have nothing of it', async () => {
  const { st, page, save } = await open(), before = JSON.stringify(st.chat);
  assert.equal(page.row(3).querySelector('.mes_text').textContent.trim(), 'She pours.');
  await click(page.head(1)); await click(page.head(3));
  assert.equal(JSON.stringify(st.chat), before);
  // Open or closed, a reply is asked for the same.
  const asked = async () => { const sent = new Map(); st.ctx.setExtensionPrompt = (key, text) => { sent.set(key, text); }; await st.emit('GENERATION_STARTED', 'normal', {}, false); await settle(); await st.emit('GENERATION_ENDED', st.chat.length); return JSON.stringify([...sent]); };
  const closed = await asked(); await click(page.head(3)); assert.equal(await asked(), closed);
  assert.doesNotMatch(closed, /Character State|radiance-cstate/);
  await save();
  st.host.dispose();
});
