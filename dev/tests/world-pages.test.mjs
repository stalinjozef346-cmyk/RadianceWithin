// The World State and Inventory pages show what the World State window's tabs show, with every edit button on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { attachWorld } from '../extension/native-world.js';
import { attachBonds } from '../extension/native-bonds.js';
import { renderWorldCard } from '../extension/host-world-card.js';
import { renderWorldPanels, handleWorldAction } from '../extension/ui/world-panels.js';
import { currencyHint, handleCurrencyAction, renderCurrencyCard } from '../extension/ui/world-currency.js';
import { renderSettings } from '../extension/ui/settings-panel.js';
import { freshChatState } from '../extension/ui/workspace-state.js';

const REPLIES = [
  `<World_State>\nDate: Thornsday, 14 Emberfall 812\nSeason: Late autumn\nClock: 18:40\nLoc: Arlen Vale, Lantern Rest Inn\nWeather: Heavy rain\nMood: Warm & watchful\nPace: Slow\nArc: Setup\nThreads: Who burned the north bridge\nAri.Outfit: Travel cloak\nAri.Hands: A wrapped letter\nMira.Mood: Worried\nMira.Agenda: Get the wound cleaned\nMira.Outfit: Green dress\nTomas.Mood: Restless\nTomas.Position: By the hearth\n</World_State>\n<Inventory_Update>\nItem+: Healing salve x2 (in the pack) | Why: Mira's gift\nItem+: Iron lantern (in the pack) | Why: bought\nItem+: Short sword (at the belt)\nWealth: 34 silver | Why: guard pay\n</Inventory_Update>\n<Bonds_Update>\nMira.Known: Affection 38, Trust 52 (three winters)\n</Bonds_Update>`,
  `<World_Update>\nClock: 19:15\nMood: On edge\nPace: Building\nAri.Condition: Bandaged\nMira.Opinion: glad you let her help\nOffscreen: Tomas (checking the yard)\nSela.Mood: Frightened\nThread+: Two men in the yard\n</World_Update>\n<Inventory_Update>\nItem-: Healing salve x1 | Why: used\nWealth: 31 silver | Why: a room\n</Inventory_Update>\n<Bonds_Update>\nMira.Trust: +2 (you let her help)\n</Bonds_Update>`,
];
const cast = (hidden, n) => { const mes = `She waits.\n<!--\n${hidden}\n-->`; return { is_user: false, name: 'Bot', mes, swipe_id: 0, swipes: [mes], send_date: new Date(1.7e12 + n * 6e4).toISOString(), extra: {} }; };
const you = n => ({ is_user: true, name: 'Ari', mes: 'I go on.', send_date: new Date(1.7e12 + n * 6e4).toISOString() });

// One chat, read by the window from the saved values and by the page through the workspace.
function story(values = {}) {
  const chat = [you(0), cast(REPLIES[0], 1), you(2), cast(REPLIES[1], 3)], events = { on() {}, removeListener() {} };
  const state = freshChatState(); state.nativeMode = true; Object.assign(state.values, values);
  let stored = '';
  const save = () => { const { host: _, ...keep } = state; stored = JSON.stringify(keep); };
  save();
  const services = { getContext: () => ({ chat, name1: 'Ari', eventSource: events, eventTypes: {}, setExtensionPrompt() {} }), currentScope: () => 'one', storage: { getItem: () => stored }, isReleaseSelected: async () => true };
  const world = attachWorld(services), bonds = attachBonds(services);
  const copy = value => JSON.parse(JSON.stringify(value ?? null));
  state.host = { hasChat: true, get worldState() { return copy(world.read()); }, get worldChanges() { return copy(world.view()?.changes); }, get bonds() { return copy(bonds.read()); } };
  const toasts = [], api = { get state() { return state; }, changed: save, render() {}, closeModal() {}, modal() {}, toast: text => toasts.push(text) };
  const act = (action, dataset = {}) => handleWorldAction(action, { dataset }, api);
  const window = tab => renderWorldCard(copy(world.view()), { tab, values: JSON.parse(stored).values });
  return { chat, state, toasts, act, window, page: tab => renderWorldPanels(tab, state) };
}
// Everything a panel says and how it is grouped: its tags with their classes, and its text.
// The page's own buttons and the lines beside them are taken out, and what only one side has.
const drop = (html, start, end) => { let out = html; for (let i = out.indexOf(start); i >= 0; i = out.indexOf(start)) out = out.slice(0, i) + out.slice(out.indexOf(end, i) + end.length); return out; };
function panel(html) {
  let out = html;
  if (out.includes('data-rw-panel=')) out = out.slice(out.indexOf('>', out.indexOf('data-rw-panel=')) + 1);
  else out = out.slice(out.indexOf('panel-body w-live">') + 'panel-body w-live">'.length, out.indexOf('</section>', out.indexOf(out.includes('rp-phase-dock') ? 'rp-phase-dock' : 'rp-inv-groups')));
  out = drop(out, '<details class="rp-drawer" data-rp-fold="seeds"', '</details>');
  out = drop(out, '<details class="rp-drawer w-currency-fold"', '</details>');
  out = drop(out, '<footer class="rp-panel-foot">', '</footer>');
  out = out.replace(/<button[^]*?<\/button>/g, '').replace(/<(?:span|small|p) class="w-(?:since|said|hint)">[^<]*<\/(?:span|small|p)>/g, '').replace(/<div class="w-(?:tools|item-tools)">\s*<\/div>/g, '');
  return out.replace(/ is-open(?=")/g, '').replace(/<svg[^]*?<\/svg>/g, '<svg>').replace(/ (?:data-[a-z-]+|aria-[a-z-]+|id|role)="[^"]*"/g, '').replace(/(?:<\/section>|<\/div>)+\s*$/, '').replace(/\s*\n\s*/g, '').trim();
}
const same = (it, when) => { for (const tab of ['world', 'inventory']) assert.equal(panel(it.page(tab)), panel(it.window(tab)), `${tab} ${when}`); };

test('Both pages draw the window’s own panels: the same cards, order, words and numbers', () => {
  const it = story();
  const page = it.page('world');
  for (const text of ['Changed this reply', '19:15', 'Thornsday', 'Late autumn', 'Arlen Vale, Lantern Rest Inn', 'Heavy rain', 'On edge', 'A wrapped letter', 'glad you let her help', 'Sela', 'checking the yard', 'Two men in the yard', 'Building']) assert.match(page, new RegExp(text), text);
  // How feelings moved is in the bar under the reply, on neither of these.
  for (const html of [page, it.window('world')]) assert.doesNotMatch(html, /Bond|Trust/);
  assert.match(it.page('inventory'), /This reply[^]*Healing salve[^]*31[^]*Pack[^]*Belt[^]*What happened/);
  same(it, 'as the replies left it');
  // After your own edits.
  it.act('world:clock-add', { minutes: '60' }); it.act('world:person-away', { name: 'Mira' }); it.act('world:item-more', { name: 'Iron lantern' });
  assert.match(it.page('world'), /20:15/);
  same(it, 'after your edits');
  // Another version of the last reply.
  const last = it.chat.at(-1); last.mes = last.swipes[1] = 'Or else.\n<!--\n<World_Update>\nWeather: Clear\nTomas.Mood: Calm\n</World_Update>\n<Inventory_Update>\nItem+: Rope\n</Inventory_Update>\n-->'; last.swipe_id = 1;
  assert.match(it.page('world'), /<strong>Clear<\/strong>/);
  same(it, 'after a swipe');
  it.chat.push(you(4), cast('<World_Update>\nLeft: Sela\nLoc: The yard\n</World_Update>', 5));
  assert.match(it.page('world'), /The yard/);
  same(it, 'after one more reply');
  // Parts switched off leave both; so does everything when nothing is recorded.
  for (const part of ['season', 'offscreen', 'opinion', 'hands', 'atmosphere', 'threads']) it.act('world:part', { part });
  assert.doesNotMatch(panel(it.page('world')), /Stepped away|Unresolved threads|Atmosphere<|Late autumn/);
  same(it, 'with parts switched off');
});

test('Every edit the pages had is still on them', () => {
  const it = story();
  it.act('world:person-away', { name: 'Tomas' });
  const actions = html => new Set([...html.matchAll(/data-action="([^"]+)"/g)].map(match => match[1]));
  const world = actions(it.page('world')), inventory = actions(it.page('inventory'));
  for (const action of ['scene-edit', 'reset', 'clock-set', 'clock-add', 'prompt', 'player-edit', 'person-new', 'person-edit', 'person-away', 'person-back', 'person-remove', 'card-find', 'card-new', 'part']) assert.ok(world.has(`world:${action}`), action);
  for (const action of ['wealth-edit', 'item-new', 'item-less', 'item-more', 'item-edit', 'item-remove', 'inventory-reset', 'prompt']) assert.ok(inventory.has(`world:${action}`), action);
  assert.match(it.page('world'), /data-nav="inventory"/);
  assert.match(it.page('world'), /Since message 4/);
  // The system's own switch stands above the page (main.js), not in it.
  assert.ok(!world.has('world:tracking') && !inventory.has('world:tracking'));
  assert.doesNotMatch(it.page('world') + it.page('inventory'), /paused|Let the story keep track/i);
  // A page's cards are never cut short.
  assert.match(it.page('world'), /rp-character is-compact is-open/);
  assert.doesNotMatch(it.page('world'), /data-rp-more/);
});

test('With nothing recorded, the page still offers every way to write it', () => {
  const state = { values: { 'blockStack.order': ['world', 'inventory'], 'world.currencies': [] }, subtabs: {} };
  const world = renderWorldPanels('world', state), inventory = renderWorldPanels('inventory', state);
  for (const action of ['world:clock-set', 'world:scene-edit', 'world:player-edit', 'world:person-new']) assert.match(world, new RegExp(`data-action="${action}"`), action);
  assert.match(inventory, /No money is recorded yet\.<\/p><button[^>]*data-action="world:wealth-edit"/);
  assert.match(inventory, /data-action="world:item-new"/);
});

test('Names from the story are shown as text', () => {
  const it = story({ 'world.currencies': ['<i>coin</i>'], 'world.cast': [{ name: '<b>"x"</b>', present: true }] });
  const html = it.page('world') + it.page('inventory');
  assert.doesNotMatch(html, /<b>"x"|<i>coin/);
  assert.match(html, /&lt;b&gt;&quot;x&quot;&lt;\/b&gt;/);
});

test('The story currencies are on the Inventory page, right under the money, and no longer in Settings', () => {
  const it = story({ 'world.currencies': ['silver', 'gold'] });
  const html = it.page('inventory');
  assert.ok(html.indexOf('rp-inv-boxes') < html.indexOf('w-currency-fold') && html.indexOf('w-currency-fold') < html.indexOf('Belongings'));
  for (const action of ['currency:add', 'currency:remove', 'currency:suggest']) assert.match(html, new RegExp(`data-action="${action}"`));
  assert.doesNotMatch(html, /data-nav="settings"/);
  assert.doesNotMatch(renderSettings({ values: it.state.values, host: { hasChat: true } }), /Story currencies|currency:/);
  assert.match(renderCurrencyCard(it.state), /<h2>Story currencies<\/h2>/);
  handleCurrencyAction('currency:remove', { dataset: { name: 'gold' } }, { state: it.state, changed() {}, render() {}, toast() {} });
  assert.deepEqual(it.state.values['world.currencies'], ['silver']);
  // Every text that sends you to them names the Inventory page.
  assert.match(currencyHint({ values: { 'world.currencies': [] } }), /on the Inventory page/);
  const bare = renderWorldCard({ parts: { world: true, inventory: true }, currencies: [], view: { items: [], wealth: [] } }, { tab: 'inventory', values: {} });
  assert.match(bare, /No money is recorded yet\. Your story’s currencies are on the Inventory page of the extension\./);
  // While the Inventory is off, main.js draws the card itself. Without a chat there is no story whose money it is.
  const main = readFileSync(new URL('../extension/ui/main.js', import.meta.url), 'utf8');
  assert.match(main, /const beside=tab\.id==='inventory'\?renderCurrencyCard\(state\):'';/);
  assert.match(main, /\?renderNoChat\(tab\):on\?/);
  assert.match(main, /renderSeedsSection\(state\):beside/);
});
