// "Open in the Background": the World State window beside the chat. The real extension runs on
// SillyTavern's order of events (st-sim.mjs) with a small page (mini-dom.mjs), so what the window
// shows is compared with what the AI is told at that moment, word for word.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { miniPage } from './mini-dom.mjs';
import { Sim, makeContext, tick } from './st-sim.mjs';
import { mountHost } from '../extension/index.js';
import { dockRoom, dockSpot, heldReads, watchDock } from '../extension/host-dock.js';
import { normalizeState } from '../extension/ui/workspace-state.js';
import { DOCK_SIZE, dockSettings, renderDock } from '../extension/ui/world-dock.js';

const hidden = text => `Mira looks up. "There you are," she says.\n<!--\n${text.trim()}\n-->`;
const OPENING = hidden(`
<World_State>
Date: Thornsday, 14 Emberfall 812
Clock: 18:40
Loc: Arlen Vale, Lantern Rest Inn, Common Room
Wx: Heavy rain
Atmosphere: Warm and watchful
Ari.Position: At the counter
Ari.Hands: A wrapped letter
Mira.Outfit: Green wool dress
Mira.Position: Behind the counter
Mira.Mood: Worried
Юлия.Position: У окна
Юлия.Mood: Молчит
</World_State>
<Inventory_Update>
Item+: Iron lantern x1 (pack) | Why: bought
Item+: Healing salve x2 (pack) | Why: a gift
Wealth: 34 silver | Why: guard pay
</Inventory_Update>
<Quests_Update>
Accepted: The missing caravan | Type: Quest | From: Warden Hale | Goal: Find the wagon tracks 1/4
</Quests_Update>
<Body_Update>
Stamina: 62/100
</Body_Update>`);
// A reply that moves everything on.
const next = (clock, mood, salves, tracks, stamina) => hidden(`
<World_Update>
Clock: ${clock}
Mira.Mood: ${mood}
</World_Update>
<Inventory_Update>
Item-: Healing salve x1 | Why: used, ${salves} left
</Inventory_Update>
<Quests_Update>
Progress: The missing caravan | Goal: Find the wagon tracks ${tracks}/4 | Why: found one
</Quests_Update>
<Body_Update>
Stamina: ${stamina}/100
</Body_Update>`);

const CHAT = [480, 35, 1440, 1078];
async function open({ dock = { on: true }, chat = null, box = CHAT, away = false } = {}) {
  const page = miniPage(), { document, hostWindow } = page, find = id => document.getElementById(id);
  document.body.append(...page.html('<div id="top-settings-holder"><div id="left-nav-panel"></div><div id="right-nav-panel"></div></div><div id="sheld"><div id="chat"></div><div id="leftSendForm"></div><textarea id="send_textarea"></textarea></div><div id="extensions_settings"></div>'));
  find('top-settings-holder').box = [480, 0, 1440, 35];
  find('sheld').box = box;
  const said = chat ?? [{ name: 'Ari', is_user: true, mes: 'I step in.', send_date: '2026-03-01T08:59:00Z', extra: {} }, { name: 'Mira', is_user: false, mes: OPENING, send_date: '2026-03-01T09:00:00Z', swipe_id: 0, swipes: [OPENING], swipe_info: [{ send_date: '2026-03-01T09:00:00Z', extra: {} }], extra: {} }];
  const ctx = makeContext(away ? [] : said), prompts = new Map(), told = [];
  const map = new Map();
  ctx.eventSource = { on(t, f) { (map.get(t) ?? map.set(t, []).get(t)).push(f); }, makeFirst(t, f) { (map.get(t) ?? map.set(t, []).get(t)).unshift(f); }, removeListener(t, f) { map.set(t, (map.get(t) ?? []).filter(one => one !== f)); }, async emit(t, ...a) { for (const f of [...(map.get(t) ?? [])]) await f(...a); } };
  Object.assign(ctx, { mainApi: 'openai', chatCompletionSettings: { preset_settings_openai: 'Radiance Within Live' }, getPresetManager: () => ({ getSelectedPresetName: () => 'Radiance Within Live', getAllPresets: () => ['Radiance Within Live'] }), setExtensionPrompt: (key, text) => prompts.set(key.replace('radiance-within:', ''), text), extensionSettings: dock ? { radianceWithin: { dock } } : {} });
  if (away) Object.assign(ctx, { characterId: undefined, chatId: undefined });
  const host = mountHost({ hostWindow, document, getContext: () => ctx, identityLoader: async () => () => ({ account: 'acct', persona: 'ari.png' }), attachRuntime: async () => () => {}, versionStore: { ensureLoaded: async () => {}, list: () => [], get: () => null } });
  await tick(10);
  const st = new Sim(ctx, hostWindow, document, page.store, host);
  const win = () => find('radiance-hud-window'), body = () => win().querySelector('.radiance-hud-body');
  // The moment SillyTavern has sent the request and the first words come in.
  const save = st.saveReply.bind(st);
  st.saveReply = async (...args) => { await tick(3); told.push({ ai: toldTo(prompts), player: win() && shownTo(win()), sign: win()?.querySelector('.radiance-hud-where').textContent }); return save(...args); };
  const bridge = async () => { find('radiance-within-entry').click(); await tick(5); return hostWindow.radianceWorkspaceFor(document.querySelector('iframe').contentWindow); };
  return { ...page, ctx, st, host, prompts, told, find, win, body, bridge, settle: () => tick(60), clock: () => win().querySelector('.rp-scene-box.is-time strong').textContent, draws: () => { const seen = { count: 0 }; new hostWindow.MutationObserver(() => { seen.count += 1; }).observe(body(), { childList: true }); return seen; } };
}

const between = (text, tag) => new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`).exec(text ?? '')?.[1] ?? '';
const flat = text => text.replace(/\s+/g, ' ').trim();
// What the instructions of a request say the state is.
function toldTo(prompts) {
  const world = between(prompts.get('world-state'), 'Current_World_State').split('\n').filter(line => !/^(Season|Scene phase|Arc|Thread)/.test(line));
  const bag = between(prompts.get('world-state'), 'Current_Inventory');
  return {
    world: world.map(line => line.replace(/^Date: (?:[^,]*, )?(\d+) (\S+) (\d+)$/, 'Date: $1 $2 $3')).sort(),
    items: (/^Items: (.*)$/m.exec(bag)?.[1] ?? '').split('; ').filter(Boolean).map(item => item.replace(/ \([^)]*\)$/, '').replace(/ x(\d+)$/, ' ×$1')).sort(),
    silver: /Wealth: (\d+) silver/.exec(bag)?.[1],
    quests: [...between(prompts.get('quests'), 'Current_Quests').matchAll(/Goals: (.*?) (\d+)\/(\d+)$/gm)].map(([, goal, done, of]) => `${goal} ${done}/${of}`),
    stamina: /Stamina (\d+)\/100/.exec(between(prompts.get('body-state'), 'Current_Body'))?.[1],
  };
}
// The same, read off the window itself, each tab opened as a player would.
const LABELS = { Outfit: 'Outfit', Position: 'Position', 'In hands': 'Hands', Condition: 'Condition', Agenda: 'Agenda' };
function shownTo(win) {
  const text = (root, selector) => { const node = root.querySelector(selector); return node ? flat(node.textContent) : ''; };
  const tab = id => { win.querySelector(`[data-rw-tab="${id}"]`).click(); return win.querySelector(`[data-rw-panel="${id}"]`); };
  const was = win.querySelector('.rp-tab.active').dataset.rwTab, world = tab('world'), lines = [];
  lines.push(`Clock: ${text(world, '.is-time strong')}`, `Loc: ${text(world, '.is-place strong')}`, `Wx: ${text(world, '.is-weather strong')}`, `Atmosphere: ${text(world, '.rp-scene-mood p')}`);
  lines.push(`Date: ${world.querySelectorAll('.rp-date-parts strong').map(node => flat(node.textContent).replace(/^\S+ - (?=\d)/, '')).join(' ')}`);
  for (const card of world.querySelectorAll('.rp-character')) {
    const name = text(card, 'h4') || text(card, 'h3') || text(card, 'strong');
    const mood = text(card, '.rp-character-mood');
    if (mood && mood !== 'You') lines.push(`${name}.Mood: ${mood}`);
    for (const row of card.querySelectorAll('dl > div')) lines.push(`${name}.${LABELS[text(row, 'dt')]}: ${text(row, 'dd')}`);
  }
  const bag = win.querySelector('[data-rw-tab="inventory"]') && tab('inventory');
  const items = (bag?.querySelectorAll('.rp-inv-group li') ?? []).map(node => { const label = node.querySelector('span'); return flat(`${label.childNodes[0].textContent} ${node.querySelector('b')?.textContent ?? ''}`); }).sort();
  const silver = bag?.querySelectorAll('.rp-scene-box').find(box => /silver/i.test(box.textContent)).querySelector('strong').textContent;
  const quests = [...flat(tab('quests').textContent).matchAll(/(Find the wagon tracks) ?(\d+) ?\/ ?(\d+)/g)].slice(0, 1).map(([, goal, done, of]) => `${goal} ${done}/${of}`);
  const stamina = /(\d+)% ?Stamina/.exec(flat(tab('body').textContent))?.[1];
  tab(was);
  return { world: lines.sort(), items, silver, quests, stamina };
}

test('While a reply is written, the window shows exactly what that reply is told: after a send, an edit, a swipe, a regeneration, a stop, a delete and a quick second send', async () => {
  const h = await open(), { st, told } = h, last = () => told.at(-1);
  const same = (what, clock, stamina) => {
    const { ai, player, sign } = last();
    assert.ok(ai.world.length > 8 && ai.items.length && ai.quests.length, `${what}: the AI is told a state`);
    assert.deepEqual(player, ai, what);
    assert.ok(player.world.includes(`Clock: ${clock}`), `${what}: ${player.world.find(line => line.startsWith('Clock'))}`);
    assert.equal(player.stamina, stamina, what);
    assert.equal(sign, 'Reply in progress', what);
  };
  await st.generate('normal', { user: 'I sit down.', text: next('19:15', 'Calmer', 1, 2, 48) });
  same('a send', '18:40', '62');
  await st.generate('normal', { user: 'And then?', text: next('19:50', 'Awake', 0, 3, 40) });
  same('the next send', '19:15', '48');
  // An edit of the newest reply, and a send right after it.
  const reply = st.chat.at(-1);
  reply.mes = reply.swipes[reply.swipe_id] = reply.mes.replace('19:50', '20:20').replace('Stamina: 40', 'Stamina: 33');
  await st.emit('MESSAGE_EDITED', st.chat.length - 1); await st.emit('MESSAGE_UPDATED', st.chat.length - 1);
  await st.generate('normal', { user: 'Go on.', text: next('21:00', 'Laughing', 0, 4, 20) });
  same('after an edit', '20:20', '33');
  // A swipe and a regeneration are told the story without the reply they replace.
  await st.swipeNew({ text: next('21:30', 'Silent', 0, 4, 21) });
  same('a swipe', '20:20', '33');
  await st.generate('regenerate', { text: next('22:00', 'Angry', 0, 4, 22) });
  same('a regeneration', '20:20', '33');
  // Back to an older swipe, and on from there.
  await st.swipeNew({ text: next('22:45', 'Asleep', 0, 4, 23) });
  await st.swipeTo(0);
  await st.generate('normal', { user: 'I leave.', text: next('23:10', 'Sad', 0, 4, 10) });
  same('after going back a swipe', '22:00', '22');
  // Stopped before its record was written: nothing of it counts.
  await st.generate('normal', { user: 'Wait.', text: next('23:59', 'Gone', 0, 4, 1), stop: 'mid' });
  await st.generate('normal', { user: 'Again.', text: next('23:20', 'Back', 0, 4, 9) });
  same('after a stop', '23:10', '10');
  // Deleted: the state is the one before it.
  st.chat.length -= 2; await st.emit('MESSAGE_DELETED', st.chat.length);
  await st.generate('normal', { user: 'Hello?', text: next('23:30', 'Back', 0, 4, 8) });
  same('after a delete', '23:10', '10');
  // A second send in the same moment the reply is finished, before the window had time to draw.
  const before = told.length;
  await st.generate('normal', { user: 'One.', text: next('23:40', 'Quick', 0, 4, 7) });
  await st.generate('normal', { user: 'Two.', streaming: false, text: next('23:50', 'Quicker', 0, 4, 6) });
  assert.equal(told.length, before + 2);
  same('a quick second send', '23:40', '7');
  await h.settle();
  assert.equal(h.clock(), '23:50', 'and what the last one wrote is there when it is done');
  assert.equal(h.win().querySelector('.radiance-hud-where').textContent, 'Live');
  h.host.dispose();
});

test('A continued reply is told what the window shows, and a change made in the extension is in both', async () => {
  const h = await open(), { st, told } = h;
  await st.generate('normal', { user: 'I sit down.', text: next('19:15', 'Calmer', 1, 2, 48) });
  await st.generate('continue', { text: '\nShe pours the tea.' });
  assert.deepEqual(told.at(-1).player, told.at(-1).ai);
  const bridge = await h.bridge(), saved = bridge.load() ?? bridge.fresh();
  saved.values['inventory.tracking'] = false;
  bridge.save(saved);
  await h.settle();
  assert.equal(h.win().querySelector('[data-rw-tab="inventory"]'), null, 'a system switched off leaves the window at once');
  await st.generate('normal', { user: 'Go on.', text: next('19:40', 'Calm', 1, 2, 40) });
  assert.deepEqual(told.at(-1).ai.items, []);
  assert.deepEqual(told.at(-1).player, told.at(-1).ai);
  h.host.dispose();
});

test('A dialogue color set in the extension is on the person’s card at once, and off with Dialogue Colors', async () => {
  const h = await open(), bridge = await h.bridge(), saved = bridge.load() ?? bridge.fresh();
  const worn = () => [...h.win().querySelectorAll('.rp-character')].filter(card => !card.classList.contains('rp-you')).map(card => `${card.dataset.rpPerson} ${/--who:(#\w+)/.exec(card.getAttribute('style') ?? '')?.[1] ?? ''}`.trim());
  const save = async values => { Object.assign(saved.values, values); bridge.save(saved); await h.settle(); return worn(); };
  assert.deepEqual(worn(), ['Mira', 'Юлия']);
  assert.deepEqual(await save({ 'addons.color': true, 'dialogueColors.assignments': [{ id: 'y', name: 'Юлия', color: '#3FA34D' }] }), ['Mira', 'Юлия #3FA34D']);
  await h.st.generate('normal', { user: 'Hm.', text: hidden('<Colors_Update>\nMira = #C0392B\n</Colors_Update>') }); await h.settle();
  assert.deepEqual(worn(), ['Mira #C0392B', 'Юлия #3FA34D'], 'the story’s own pick');
  assert.deepEqual(await save({ 'addons.color': false }), ['Mira', 'Юлия']);
  h.host.dispose();
});

test('A reply being written shows a quiet sign, costs no drawing, and is there once when it ends', async () => {
  const h = await open(), { st } = h, seen = h.draws(), { document } = h;
  const typing = h.find('send_textarea'); typing.focus();
  await st.emit('GENERATION_STARTED', 'normal', {}, false);
  st.deactivate(); await tick(3);
  assert.equal(h.win().querySelector('.radiance-hud-where').textContent, 'Reply in progress');
  assert.ok(h.win().classList.contains('is-writing'));
  const before = seen.count, reply = { name: 'Mira', is_user: false, mes: '', send_date: st.stampNow(), swipe_id: 0, swipes: [''], extra: {} };
  st.chat.push(reply);
  const text = next('19:15', 'Calmer', 1, 2, 48);
  for (let at = 0; at < text.length; at += 9) { reply.mes = text.slice(0, at); h.find('chat').append(document.createElement('p')); if (at % 90 === 0) await tick(); }
  reply.mes = reply.swipes[0] = text;
  await tick(60);
  assert.equal(seen.count, before, 'nothing is drawn while the words come in');
  assert.equal(h.clock(), '18:40');
  await st.activate(); await st.emit('MESSAGE_RECEIVED', st.chat.length - 1, 'normal'); await st.emit('CHARACTER_MESSAGE_RENDERED', st.chat.length - 1, 'normal');
  await h.settle();
  assert.equal(seen.count, before + 1, 'one drawing at the end');
  assert.equal(h.clock(), '19:15');
  assert.equal(h.win().classList.contains('is-writing'), false);
  assert.equal(document.activeElement, typing, 'you go on typing');
  // Events that change nothing it shows draw nothing.
  for (const event of ['MESSAGE_UPDATED', 'MESSAGE_EDITED', 'GENERATION_ENDED', 'OAI_PRESET_CHANGED_AFTER']) { await st.emit(event, 0); await h.settle(); }
  assert.equal(seen.count, before + 1);
  // Something else asked of the AI is no reply: no sign, and nothing held.
  await st.emit('GENERATION_STARTED', 'quiet', { quiet_prompt: 'Summarize' }, false); st.deactivate(); await tick(3);
  assert.equal(h.win().querySelector('.radiance-hud-where').textContent, 'Live');
  await st.activate(); await tick(3);
  // A reply that fails or is stopped takes its sign with it.
  await st.generate('normal', { error: 'before', stop: true }); await h.settle();
  assert.equal(h.win().querySelector('.radiance-hud-where').textContent, 'Live');
  h.host.dispose();
});

test('NO, the way it comes: nothing of it is on the page; YES and NO again take effect at once', async () => {
  const h = await open({ dock: null }), { document } = h;
  const none = () => { assert.equal(h.win(), null); assert.equal(h.find('radiance-dock-tab'), null); };
  none();
  const bridge = await h.bridge();
  assert.deepEqual(bridge.dock, { on: false, size: 100, side: 'right', people: 'reply', room: 'panel' });
  assert.equal(bridge.setDock({ on: true }), true);
  assert.ok(h.win().classList.contains('is-docked'), 'behind the open workspace');
  assert.deepEqual(h.ctx.extensionSettings.radianceWithin.dock, { on: true, size: 100, side: 'right', people: 'reply' });
  bridge.setDock({ size: 120, side: 'left' });
  assert.equal(h.win().style['--dock-size'], '1.2');
  assert.equal(h.win().dataset.side, 'left');
  bridge.setDock({ on: false });
  none();
  assert.deepEqual(h.ctx.extensionSettings.radianceWithin.dock, { on: false, size: 120, side: 'left', people: 'reply' }, 'size and side are kept for the next time');
  // The window opens and closes as it always did.
  h.find('radiance-within-hud-button').click();
  assert.equal(h.win().classList.contains('is-docked'), false);
  assert.ok(h.win().contains(document.activeElement));
  h.win().send('keydown', { key: 'Escape' });
  none();
  h.host.dispose();
});

test('It stands in the free space beside the chat, never over it, and follows the chat and the screen', async () => {
  const h = await open(), chat = h.find('sheld'), at = () => { const { left, top, width, height } = h.win().style; return [left, top, width, height].map(parseFloat); };
  let [left, top, width, height] = at();
  assert.ok(left >= 1440 && left + width <= 1920 && top >= 35 && top + height <= 1080 && width > 460, String(at()));
  // A wider chat (its own setting, or moved by hand): at once.
  chat.box = [300, 35, 1500, 1078]; h.resized();
  [left, , width] = at();
  assert.ok(left >= 1500 && left + width <= 1920, String(at()));
  (await h.bridge()).setDock({ side: 'left' });
  assert.equal(h.win().classList.contains('is-docked'), true, 'exactly enough room on the left');
  [left, , width] = at();
  assert.ok(left >= 0 && left + width <= 300);
  // Too little room: a small tab that opens the large window, and is there again after it.
  chat.box = [200, 35, 1720, 1078]; h.resized();
  assert.equal(h.win(), null);
  const edge = h.find('radiance-dock-tab');
  assert.equal(edge.textContent, 'World State');
  edge.click();
  assert.equal(h.win().classList.contains('is-docked'), false);
  assert.equal(h.find('radiance-dock-tab'), null);
  h.win().querySelector('.radiance-hud-close').click();
  assert.equal(h.win(), null);
  assert.ok(h.find('radiance-dock-tab'));
  // No room at all: nothing in the way.
  chat.box = [0, 35, 1920, 1078]; h.resized();
  assert.equal(h.find('radiance-dock-tab'), null);
  chat.box = CHAT; h.resized();
  assert.ok(h.win().classList.contains('is-docked'));
  h.host.dispose();
  assert.equal(h.win(), null);
});

test('The free space is measured, not guessed', () => {
  const chat = { left: 480, right: 1440, top: 35, width: 1920, height: 1080 };
  assert.deepEqual(dockSpot(chat, 'right'), { room: 'panel', left: 1443, top: 38, width: 474, height: 1039 });
  assert.deepEqual(dockSpot(chat, 'left'), { room: 'panel', left: 3, top: 38, width: 474, height: 1039 });
  assert.equal(dockSpot({ ...chat, right: 1920 - dockRoom(100) }, 'right').room, 'panel');
  assert.equal(dockSpot({ ...chat, right: 1921 - dockRoom(100) }, 'right').room, 'tab');
  assert.equal(dockSpot({ ...chat, right: 1920 }, 'right').room, 'none');
  assert.equal(dockSpot({ ...chat, left: -40 }, 'left').room, 'none');
  // A very wide screen: a readable width, still next to the chat.
  const wide = dockSpot({ left: 1200, right: 2400, top: 35, width: 5120, height: 1440 }, 'right');
  assert.deepEqual([wide.left, wide.width], [2403, 900]);
  assert.equal(dockSpot({ left: 1200, right: 2400, top: 35, width: 5120, height: 1440 }, 'left').left + 900, 1197);
  // Shown larger, the panels need more room; smaller, less, down to what is still readable.
  assert.equal(dockSpot({ ...chat, right: 1640 }, 'right', 100).room, 'panel');
  assert.equal(dockSpot({ ...chat, right: 1640 }, 'right', 140).room, 'tab');
  assert.equal(dockSpot({ ...chat, right: 1720 }, 'right', 80).room, 'panel');
  assert.equal(dockSpot({ ...chat, right: 1760 }, 'right', 60).room, 'tab');
});

test('A theme that stretches the chat over the screen and makes the top bar a rail at the side still has its free space found', () => {
  const box = (left, top, right, bottom) => ({ left, top, right, bottom });
  const node = (rect, more = {}) => ({ isConnected: true, getBoundingClientRect: () => rect, ...more });
  const look = (nodes, padding) => watchDock({ document: { documentElement: { clientWidth: 1920 }, getElementById: id => nodes[id] ?? null }, hostWindow: { innerHeight: 950, addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ paddingLeft: padding, paddingRight: padding, borderLeftWidth: '0px', borderRightWidth: '0px' }) }, changed() {} });
  const stretched = look({ sheld: node(box(60, 0, 1920, 950)), chat: node(box(60, 0, 1920, 893), { offsetWidth: 1860, clientWidth: 1852 }), form_sheld: node(box(481, 893, 1499, 940)), 'top-settings-holder': node(box(0, 0, 60, 950)) }, '421px');
  // Beside the messages, clear of the chat's scroll bar and of the rail, above the stretched column.
  assert.deepEqual(stretched.spot('right', 100), { room: 'panel', left: 1502, top: 3, width: 407, height: 944, over: true });
  assert.deepEqual(stretched.spot('left', 100), { room: 'panel', left: 63, top: 3, width: 415, height: 944, over: true });
  // The ordinary column is taken as it stands.
  const usual = look({ sheld: node(box(480, 35, 1440, 950)), chat: node(box(480, 35, 1440, 900), { offsetWidth: 960, clientWidth: 950 }), form_sheld: node(box(480, 900, 1440, 950)), 'top-settings-holder': node(box(480, 0, 1440, 35)) }, '5px');
  assert.deepEqual(usual.spot('right', 100), { room: 'panel', left: 1443, top: 38, width: 474, height: 909, over: false });
  // Too narrow for the window: the tab stands beside the rail and the scroll bar, not on them.
  const tight = look({ sheld: node(box(60, 0, 1920, 950)), chat: node(box(60, 0, 1920, 893), { offsetWidth: 1860, clientWidth: 1852 }), form_sheld: node(box(200, 893, 1780, 940)), 'top-settings-holder': node(box(0, 0, 60, 950)) }, '140px');
  assert.deepEqual([tight.spot('right', 100), tight.spot('left', 100)].map(({ room, edge }) => [room, edge]), [['tab', 8], ['tab', 60]]);
});

test('It is locked in its place: no dragging, no Escape, no click away; one button makes it large and closing that puts it back as it was', async () => {
  const h = await open(), { document } = h, KEY = 'radiance-within:hud-window';
  const place = () => JSON.stringify([h.win().style.left, h.win().style.top, h.win().style.width, h.win().style.height]), was = place(), kept = h.store.get(KEY) ?? null;
  const head = h.win().querySelector('.radiance-hud-head');
  head.send('pointerdown', { clientX: 1500, clientY: 50, pointerId: 1 });
  head.send('pointermove', { clientX: 700, clientY: 400, pointerId: 1 });
  head.send('pointerup', { clientX: 700, clientY: 400, pointerId: 1 });
  h.win().send('keydown', { key: 'Escape' });
  document.body.send('pointerdown'); document.body.click();
  assert.equal(place(), was);
  assert.equal(h.store.get(KEY) ?? null, kept, 'the large window’s own place is not touched');
  // An arrow key on its tabs moves the tabs and does not swipe the last reply in SillyTavern.
  const keys = []; document.addEventListener('keydown', event => keys.push(event.key));
  h.win().querySelector('[data-rw-tab="world"]').send('keydown', { key: 'ArrowRight' });
  assert.deepEqual(keys, []);
  const shown = h.win().querySelector('.rp-tab.active').dataset.rwTab;
  assert.notEqual(shown, 'world');
  h.win().querySelector('.radiance-hud-size').click();
  assert.equal(h.win().classList.contains('is-docked'), false);
  assert.equal(h.win().getAttribute('role'), 'dialog');
  assert.equal(h.win().style.width, '1120px', 'its usual size');
  h.win().querySelector('.radiance-hud-close').click();
  assert.equal(place(), was);
  assert.equal(h.win().querySelector('.rp-tab.active').dataset.rwTab, shown, 'the open tab is kept');
  // The button at the message box opens and closes it too.
  const button = h.find('radiance-within-hud-button');
  button.click(); assert.equal(h.win().classList.contains('is-docked'), false);
  button.click(); assert.equal(place(), was);
  h.host.dispose();
});

test('“Use the Radiance Within preset” in the window leaves the focus in it, so Escape still closes it; from Quick access it goes to that button', async () => {
  const fetch = globalThis.fetch, hosts = [];
  globalThis.fetch = async url => new Response(readFileSync(url));
  try {
    const h = await open({ dock: { on: false } }); hosts.push(h.host);
    const { document, ctx } = h, asked = [], BUTTON = '[data-act="use-release"]', NAME = 'Holo Spectrum V1.5';
    const settings = ctx.chatCompletionSettings; let works = true;
    ctx.getPresetManager = () => ({ findPreset: () => 7, savePreset: async () => {}, selectPreset: async value => { asked.push(value); if (works) settings.preset_settings_openai = NAME; } });
    // Where a key goes: to what has the focus, or to the page when that is gone.
    const press = key => (document.activeElement?.isConnected ? document.activeElement : document.body).send('keydown', { key });
    const button = h.find('radiance-within-hud-button'), quick = h.find('radiance-within-quick-button');
    settings.preset_settings_openai = 'Default';
    button.click();
    h.win().querySelector(BUTTON).focus(); h.win().querySelector(BUTTON).click();
    // The preset is read from its file first, which takes longer on a busy computer.
    for (let n = 0; n < 40 && h.win().querySelector(BUTTON); n++) await h.settle();
    assert.deepEqual(asked, [7]);
    assert.equal(h.win().querySelector(BUTTON), null, 'the note is gone');
    assert.ok(h.win().contains(document.activeElement), 'the focus is in the window');
    press('Escape');
    assert.equal(h.win(), null);
    assert.equal(document.activeElement, button);
    // It could not be selected: the button is still there, with the focus.
    works = false; settings.preset_settings_openai = 'Default'; ctx.getPresetManager = () => ({});
    button.click();
    h.win().querySelector(BUTTON).focus(); h.win().querySelector(BUTTON).click(); await h.settle();
    assert.equal(document.activeElement, h.win().querySelector(BUTTON));
    press('Escape');
    assert.equal(h.win(), null);
    // From the Quick access menu, which closes, the focus goes back to its button.
    quick.click();
    const use = h.find('radiance-quick-menu').querySelector('[data-action="use-release"]');
    use.focus(); use.click(); await h.settle();
    assert.equal(h.find('radiance-quick-menu'), null);
    assert.equal(document.activeElement, quick);
    // Beside the chat you go on typing where you were.
    const side = await open(), typing = side.find('send_textarea'); hosts.push(side.host);
    side.ctx.chatCompletionSettings.preset_settings_openai = 'Default'; await side.st.emit('OAI_PRESET_CHANGED_AFTER'); await side.settle();
    typing.focus(); side.win().querySelector(BUTTON).send('mousedown'); side.win().querySelector(BUTTON).click(); await side.settle();
    assert.equal(side.document.activeElement, typing);
  } finally { globalThis.fetch = fetch; for (const host of hosts) host.dispose(); }
});

test('Each tab starts at its top, and keeps its place when a reply draws it again', async () => {
  const h = await open(), { st } = h, go = id => h.win().querySelector(`[data-rw-tab="${id}"]`).click();
  h.body().scrollTop = 600;
  const reply = st.chat.at(-1);
  reply.mes = reply.swipes[0] = reply.mes.replace('18:40', '18:55');
  await st.emit('MESSAGE_EDITED', st.chat.length - 1); await h.settle();
  assert.equal(h.clock(), '18:55');
  assert.equal(h.body().scrollTop, 600, 'what the story changes leaves you where you read');
  go('world'); assert.equal(h.body().scrollTop, 600, 'so does the open tab’s own button');
  go('inventory'); assert.equal(h.body().scrollTop, 0);
  // Read on in the large window and change the tab there: beside the chat that tab starts at its top as well.
  h.body().scrollTop = 300;
  h.win().querySelector('.radiance-hud-size').click(); h.win().querySelector('.radiance-hud-close').click();
  assert.equal(h.body().scrollTop, 300, 'the same tab is where it was left');
  h.win().querySelector('.radiance-hud-size').click(); go('quests'); h.win().querySelector('.radiance-hud-close').click();
  assert.equal(h.body().scrollTop, 0);
  h.host.dispose();
});

test('It is the same in every chat of the account, shows the open one, and says so when there is none', async () => {
  const h = await open(), { st, ctx } = h;
  await st.generate('normal', { user: 'Hi.', text: next('19:15', 'Calmer', 1, 2, 48) }); await h.settle();
  h.win().querySelector('[data-rw-tab="quests"]').click();
  // Another chat opens while a reply was asked for in the first.
  await st.emit('GENERATION_STARTED', 'normal', {}, false); st.deactivate();
  ctx.chatId = 'chat-2'; st.chat.length = 0; st.chat.push({ name: 'Mira', is_user: false, mes: OPENING.replace('18:40', '07:05'), send_date: '2026-03-02T09:00:00Z', extra: {} });
  await st.emit('CHAT_CHANGED', 'chat-2'); await st.activate(); await h.settle();
  h.win().querySelector('[data-rw-tab="world"]').click();
  assert.equal(h.clock(), '07:05');
  Object.assign(ctx, { chatId: undefined, characterId: undefined }); st.chat.length = 0;
  await st.emit('CHAT_CHANGED', undefined); await h.settle();
  assert.match(h.body().textContent, /Open a chat/);
  assert.equal(h.win().querySelector('.rp-tab'), null, 'nothing of the last chat is left in it');
  h.host.dispose();
  const away = await open({ away: true });
  assert.ok(away.win().classList.contains('is-docked'), 'from the moment SillyTavern has loaded');
  const bridge = await away.bridge();
  assert.equal(bridge.hasChat, false);
  assert.equal(bridge.setDock({ on: false }), true, 'and it can be set without a chat');
  assert.equal(away.win(), null);
  away.host.dispose();
});

test('What was saved is always choices that hold, and the page says them in plain words', () => {
  assert.deepEqual(dockSettings(null), { on: false, size: 100, side: 'right', people: 'reply' });
  assert.deepEqual(dockSettings({ on: 'yes', size: 'big', side: 'top', people: 'both' }), { on: false, size: 100, side: 'right', people: 'reply' });
  assert.deepEqual(dockSettings({ on: true, size: 500, side: 'left' }), { on: true, size: DOCK_SIZE.most, side: 'left', people: 'reply' });
  assert.equal(dockSettings({ size: 1 }).size, DOCK_SIZE.least);
  const off = renderDock({ on: false });
  assert.match(off, /Open in the Background <span class="sys-state"><b class="">YES<\/b>\/<b class="is-now">NO<\/b>/);
  assert.match(off, /role="switch" aria-checked="false"/);
  assert.doesNotMatch(off, /dock-size|Side/, 'Size and Side come with YES');
  const on = renderDock({ on: true, size: 120, side: 'left', room: 'panel' });
  assert.match(on, /<b class="is-now">YES<\/b>/);
  assert.match(on, /id="dock-size" min="60" max="140"[^>]*value="120"/);
  assert.match(on, /<output for="dock-size">120%<\/output><button[^>]*data-action="dock:size-reset">Back to 100%/);
  assert.match(on, /class="selected" data-action="dock:side" data-side="left"/);
  assert.doesNotMatch(on, /dock-note/);
  for (const [room, says] of [['tab', /small tab at the edge/], ['none', /no room beside your chat/], ['covered', /side panel is open/]]) assert.match(renderDock({ on: true, room }), says);
  assert.match(renderDock({ on: true, room: 'panel' }, 'World State is off.'), /<p class="dock-note" role="status">World State is off\.<\/p>/);
  for (const text of [on, renderDock({ on: true, room: 'tab' }), renderDock({ on: true, room: 'none' })]) assert.doesNotMatch(text, /—|Megumin/);
  assert.equal(renderDock(null), '', 'nothing to set where there is no SillyTavern around it');
});

test('Character State as a tab of the window shows what the bar under the newest reply would', async () => {
  const more = (thought, change) => `She pours.\n<!--\n<World_Update>\nMira.Mood: Pleased\nOffscreen: Юлия (in the yard)\n</World_Update>\n<Bonds_Update>\n${change}\n</Bonds_Update>\n<NPC_Inner_Chatter>\n- Mira: ${thought}\n</NPC_Inner_Chatter>\n-->`;
  const h = await open(), bridge = await h.bridge(), state = { ...normalizeState(bridge.load() ?? bridge.fresh(), { strict: false, nativeMode: true }), nativeMode: true };
  Object.assign(state.values, { 'blockStack.order': ['world', 'inventory', 'quests', 'body', 'bonds', 'chatter'] });
  bridge.save({ schemaVersion: 3, values: state.values, subtabs: {}, activeTab: 'world' }); await h.settle();
  const tab = () => h.win().querySelector('[data-rw-tab="people"]'), text = () => h.win().querySelector('[data-rw-panel="people"]').textContent.replace(/\s+/g, ' ').trim(), click = async node => { node.click(); await h.settle(); };
  assert.equal(tab(), null);
  bridge.setDock({ people: 'window' }); await h.settle();
  assert.ok(tab(), 'beside the others at once');
  await click(tab());
  await h.st.userSays('I say sorry.'); await h.st.generate('normal', { text: more('He said sorry.', 'Mira.Start: Affection 20, Trust 30 (a guest)\nЮлия.Start: Affection 5, Trust 9 (a stranger)') }); await h.settle();
  assert.match(text(), /Character thoughts[^]*Mira[^]*He said sorry\.[^]*Bonds[^]*Mira/);
  await h.st.userSays('Go on.'); await h.st.generate('normal', { text: more('He stays.', 'Mira.Trust: +1 (you stayed)') }); await h.settle();
  assert.match(text(), /He stays\.[^]*you stayed/);
  assert.doesNotMatch(text(), /He said sorry|Юлия/);
  await click(h.win().querySelector('[data-rp-bonds="all"]'));
  assert.match(text(), /Юлия/);
  await click(h.win().querySelector('[data-rp-bonds="here"]'));
  assert.doesNotMatch(text(), /Юлия/);
  bridge.setDock({ people: 'reply' }); await h.settle();
  assert.equal(tab(), null);
  h.host.dispose();
});

test('While a reply is written again, the Character State tab is without the reply it replaces, as the other tabs are', async () => {
  const says = (thought, change) => `She pours.\n<!--\n<World_Update>\nMira.Mood: Pleased\n</World_Update>\n<Bonds_Update>\n${change}\n</Bonds_Update>\n<NPC_Inner_Chatter>\nMira: ${thought}\n</NPC_Inner_Chatter>\n-->`;
  const h = await open({ dock: { on: true, people: 'window' } }), bridge = await h.bridge(), state = { ...normalizeState(bridge.load() ?? bridge.fresh(), { strict: false, nativeMode: true }), nativeMode: true };
  Object.assign(state.values, { 'blockStack.order': ['world', 'inventory', 'quests', 'body', 'bonds', 'chatter'] });
  bridge.save({ schemaVersion: 3, values: state.values, subtabs: {}, activeTab: 'world' }); await h.settle();
  const text = () => flat(h.win().querySelector('[data-rw-panel="people"]').textContent), shown = [], { saveReply } = Object.getPrototypeOf(h.st);
  h.st.saveReply = async (...args) => { await tick(60); shown.push(text()); return saveReply.apply(h.st, args); };
  const write = async (type, thought, change, more) => { if (type === 'normal') await h.st.userSays('Go on.'); await (type === 'swipe' ? h.st.swipeNew({ text: says(thought, change) }) : h.st.generate(type, { text: says(thought, change), ...more })); await h.settle(); return shown.at(-1); };
  h.win().querySelector('[data-rw-tab="people"]').click(); await h.settle();
  await write('normal', 'First thought.', 'Mira.Known: Affection 20, Trust 30 (a guest)');
  assert.match(await write('normal', 'Second thought.', 'Mira.Trust: +1 (you stayed)'), /First thought\./, 'a send is told all of it');
  assert.match(text(), /Second thought\.[^]*you stayed/);
  for (const [type, more] of [['regenerate'], ['swipe'], ['regenerate', { streaming: false }]]) {
    const during = await write(type, `Another thought after a ${type}.`, 'Mira.Trust: -1 (you lied)', more);
    assert.match(during, /First thought\.[^]*Trust ?30/, type);
    assert.doesNotMatch(during, /Second thought|Another thought|you stayed|you lied/, type);
    assert.match(text(), new RegExp(`Another thought after a ${type}\\.[^]*you lied`), 'the new one is there when it is done');
  }
  // The only reply of the chat written again: nothing of it is left meanwhile.
  h.st.chat.splice(0, h.st.chat.length, { name: 'Mira', is_user: false, mes: says('Only thought.', 'Mira.Known: Affection 9, Trust 9 (new)'), send_date: '2026-03-01T09:00:00Z', extra: {} });
  await h.st.emit('MESSAGE_DELETED', 1); await h.settle();
  assert.match(text(), /Only thought\./);
  assert.doesNotMatch(await write('regenerate', 'Its next version.', 'Mira.Known: Affection 8, Trust 8 (new)'), /Only thought|Trust/);
  assert.match(text(), /Its next version\./);
  h.host.dispose();
});

test('A moment is held only while a reply is written', () => {
  let writing = false, now = 'before';
  const held = heldReads({ readWorld: () => now, broken: () => { throw new Error('no'); } }, () => writing);
  held.hold(); now = 'after';
  assert.equal(held.reads.readWorld(), 'after');
  writing = true;
  assert.equal(held.reads.readWorld(), 'before');
  assert.equal(held.reads.broken(), null);
  assert.equal(held.active, true);
  held.drop();
  assert.equal(held.reads.readWorld(), 'after');
});

test('The narrow layout is the window’s beside the chat alone, so the large window keeps its look', () => {
  const css = readFileSync(new URL('../extension/host-dock.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].map(found => found[1].trim()).filter(text => text && !text.startsWith('@'));
  assert.ok(selectors.length > 40);
  const outer = text => { while (/\([^()]*\)/.test(text)) text = text.replace(/\([^()]*\)/g, ''); return text; };
  for (const list of selectors) for (const one of outer(list).split(',')) assert.match(one.trim(), /^#radiance-hud-window\.is-(docked|writing)\b/, list);
});

test('A phone’s keyboard that goes away leaves the Quick access menu open; turning the phone closes it', async () => {
  const h = await open({ dock: { on: false } }), quick = h.find('radiance-within-quick-button'), menu = () => h.find('radiance-quick-menu');
  try {
    quick.click(); assert.ok(menu());
    h.hostWindow.innerHeight += 280; h.resized();
    assert.ok(menu(), 'only the height changed');
    h.hostWindow.innerWidth += 300; h.resized();
    assert.equal(menu(), null);
  } finally { h.host.dispose(); }
});
