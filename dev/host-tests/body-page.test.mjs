// The Body State page against the World State window's Body State tab: one body, the same facts on both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachBody } from '../extension/native-body.js';
import { attachWorld } from '../extension/native-world.js';
import { renderWorldCard } from '../extension/host-world-card.js';
import { handleBodyAction, renderBodyState, resetBodySelection, switchBodyTracking } from '../extension/ui/body-state.js';
import { freshChatState } from '../extension/ui/workspace-state.js';

let minute = 0;
const at = () => new Date(Date.parse('2026-12-23T10:00:00Z') + 60000 * minute++).toISOString();
const says = (body, world = '') => ({ is_user: false, mes: `Story.\n<!--${world ? `\n<World_Update>\n${world}\n</World_Update>` : ''}\n<Body_Update>\n${body}\n</Body_Update>\n-->`, send_date: at(), swipe_id: 0 });
const you = () => ({ is_user: true, mes: 'I go on.', send_date: at() });

// A chat with the two services behind the window, and the page's own state on the same store.
function story(...replies) {
  const chat = replies.flatMap(reply => [you(), reply]);
  const state = { nativeMode: true, values: { ...freshChatState().values, 'blockStack.order': ['world', 'body'] } };
  const prompts = {};
  let started;
  const context = { chat, name1: 'Ari', eventTypes: { GENERATION_STARTED: 'start' }, eventSource: { on(type, fn) { started = fn; }, removeListener() {} }, setExtensionPrompt(slot, text) { prompts[slot] = text; } };
  const services = { getContext: () => context, currentScope: () => 'chat', storage: { getItem: () => JSON.stringify({ values: state.values }) }, isReleaseSelected: async () => true };
  const world = attachWorld(services), body = attachBody(services);
  state.host = { get body() { return body.read(); }, get worldState() { return world.read(); }, releaseStatus: { state: 'selected' } };
  return { chat, state, prompt: async () => { await started('normal', {}, false); return prompts['radiance-within:body-state']; },
    page: () => renderBodyState(state),
    window: () => renderWorldCard(world.view(), { tab: 'body', scene: { blocks: [{ id: 'world' }, { id: 'body' }] }, values: { ...state.values, ...body.view() } }) };
}
// What a drawing says, without the words that only tell where an edit happens, and what only the page adds.
const facts = html => html.slice(html.indexOf('<div class="bs-live">')).split(/<footer|<section class="panel/)[0]
  .replace(/<span class="bs-ring-edit"[\s\S]*?<\/svg><\/span>/g, '').replace(/<small class="bs-live-treatment">[\s\S]*?<\/small>/g, '').replace(/<button[^>]*data-action="body:tracker-new"[\s\S]*?<\/button>/g, '').replace(/<span class="bs-live-tools">([\s\S]*?<\/button>)<\/span>/g, '$1')
  .replace(/ (?:title|aria-label|id|aria-labelledby)="[^"]*"/g, '').replace(/body-main|rw-hud-body/g, 'x').replace(/<\/div>\s*$/g, '').replace(/>\s+/g, '>').replace(/\s+</g, '<').replace(/(?:<\/div>)+$/, '');
const same = (place, message) => { assert.ok(facts(place.window()).length > 5000); assert.equal(facts(place.page()), facts(place.window()), message); };
// Saves a part as the page's editor does.
function edit(state, kind, id, severity) {
  const form = { dataset: { kind, id, was: 'none' }, querySelectorAll: () => [], querySelector: query => query === '[name="severity"]' ? { value: severity } : { value: '', defaultValue: '' } };
  handleBodyAction('body:area-save', { closest: () => ({ querySelector: () => form }) }, { state, closeModal() {}, changed() {}, render() {}, toast() {} });
}

test('the Body State page shows what the window shows: through replies, an edit on the page, swipes and a pause', () => {
  resetBodySelection();
  const place = story(says('Left arm: injured | bleeding | a deep cut\nLeft lung: critical | bleeding\nResource+: Mana 41/60\nStamina: 20/100', 'Ari.Outfit: Grey cloak\nAri.Hands: A lantern\nAri.Condition: Out of breath'));
  same(place, 'hurt');
  assert.match(place.page(), /<dt>Wearing<\/dt><dd>Grey cloak<\/dd>[\s\S]*<dt>In hands<\/dt><dd>A lantern<\/dd>[\s\S]*<span>Condition<\/span>Out of breath/);
  place.chat.push(you(), says('Left leg: lost | bandaged | taken below the knee\nLeft arm: light | healing\nBlood: 2900/5000'));
  same(place, 'a lost part and a treated one');
  edit(place.state, 'regions', 'head', 'severe');
  assert.match(place.page(), /<strong>Head<\/strong><span class="bs-sev-chip[^>]*>[^]*?Severely injured/);
  same(place, 'after an edit on the page');
  place.chat.splice(-1, 1, { ...says('Right arm: critical | fracture'), swipe_id: 1 });
  same(place, 'that reply swiped');
  place.chat.push(you(), says('Head: injured | bandaged'));
  same(place, 'the next reply');
  // Parts of the World State that are off or paused say nothing on either side.
  place.state.values['world.off'] = ['outfit'];
  same(place, 'clothes switched off');
  assert.doesNotMatch(place.page(), /Grey cloak/);
  place.state.values['world.tracking'] = false;
  same(place, 'the World State paused');
  assert.doesNotMatch(place.page(), /A lantern|Out of breath/);
  switchBodyTracking(place.state, false);
  same(place, 'the story no longer changes the body');
});

test('a fully healed injury leaves the history with its reports; a later one to that part starts anew', () => {
  resetBodySelection();
  const place = story(says('Left arm: severe | fracture | snapped'), says('Left arm: light | healing | knitting\nHead: light | | a bump'), says('Left arm: healthy | none'));
  for (const html of [place.page(), place.window()]) {
    assert.doesNotMatch(html, /snapped|knitting|bs-(?:live-now|history-item)[^>]*data-id="left_arm"/);
    assert.match(html, /class="bs-live-count">1 report<[\s\S]*bs-history-item[^>]*data-id="head"/);
  }
  // Still treated is not yet healed.
  place.chat.push(you(), says('Head: healthy | bandaged'));
  assert.match(place.page(), /bs-history-item[^>]*data-id="head"[\s\S]*?bs-condition-bandaged is-new"><svg/);
  place.chat.push(you(), says('Head: healthy | none'));
  assert.match(place.page(), /No injuries right now\.[\s\S]*Nothing right now\. When a reply hurts you or treats a wound/);
  assert.doesNotMatch(place.page(), /bs-live-count/);
  place.chat.push(you(), says('Left arm: injured | bleeding | a fresh cut'));
  assert.match(place.page(), /class="bs-live-count">1 report<[\s\S]*bs-history-from">Healthy<[\s\S]*?bs-condition-bleeding is-new"><svg[\s\S]*?a fresh cut/);
  // Healed by the author's own hand on the page.
  edit(place.state, 'regions', 'left_arm', 'healthy');
  assert.doesNotMatch(place.page(), /bs-live-count|bs-(?:live-now|history-item)[ "]/);
  same(place);
  // Hurt again after that: its reports from before stay gone.
  place.chat.push(you(), says('Left arm: light | bruised | a knock'));
  assert.match(place.page(), /class="bs-live-count">1 report<[\s\S]*bs-history-from">Healthy<[\s\S]*?a knock/);
  assert.doesNotMatch(place.page(), /a fresh cut/);
  same(place);
});

test('the Story tracking card: its switch, what the story did last, and the text the AI receives', async () => {
  resetBodySelection();
  const place = story(says('Left arm: injured | bleeding | a deep cut'));
  const page = place.page();
  assert.equal(page.match(/role="switch"/g).length, 1, 'the page has no master switch of its own');
  assert.match(page, /<h2>Story tracking<\/h2>[\s\S]*data-toggle="bodyState\.tracking"[\s\S]*The story last changed your body in message 2\.[\s\S]*data-action="body:prompt"/);
  assert.doesNotMatch(page, /bodyState\.enabled|turned off/);
  let shown = '';
  const api = { state: place.state, modal: ({ body }) => { shown = body; } };
  const text = html => html.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&#039;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  handleBodyAction('body:prompt', { dataset: {} }, api);
  assert.match(text(shown), /Ari's body[\s\S]*Left arm: [^\n]*a deep cut[\s\S]*<Body_Update>/);
  assert.equal(text(shown), await place.prompt(), 'the text shown is the text sent');
  // Paused, the AI is still told the body but not asked to report on it.
  switchBodyTracking(place.state, false);
  assert.match(place.page(), /still told your injuries and resources, but only you change them/);
  handleBodyAction('body:prompt', { dataset: {} }, api);
  assert.equal(text(shown), await place.prompt());
  assert.doesNotMatch(shown, /Body_Update/);
  switchBodyTracking(place.state, true);
  assert.match(place.page(), /Nothing new from the story since your last change\./);
  Object.defineProperty(place.state.host, 'releaseStatus', { value: { state: 'not-selected' } });
  assert.match(place.page(), /preset is not selected in SillyTavern/);
  assert.match(renderBodyState(story().state), /No reply has changed your body yet\./);
});
