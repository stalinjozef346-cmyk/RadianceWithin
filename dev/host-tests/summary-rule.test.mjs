// The Regex rule that keeps our tracker notes out of the summaries Summaryception writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachSummaryRule, rulePattern, RULE_ID, RULE_NAME } from '../extension/summary-rule.js';
import { ALL_HIDDEN_TAGS, RECORD_TAGS, withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { renderSummaries } from '../extension/ui/settings-panel.js';
import { mount, EVENT_TYPES } from './st-host.mjs';

// SillyTavern 1.19: utils.js regexFromString, and engine.js getRegexedString for one message.
function regexFromString(input) {
  const m = input.match(/(\/?)(.+)\1([a-z]*)/i);
  if (m[3] && !/^(?!.*?(.).*?\1)[gmixXsuUAJ]+$/.test(m[3])) return RegExp(input);
  return new RegExp(m[2], m[3]);
}
function regexed(rules, text, placement, { isPrompt = false, isMarkdown = false, depth } = {}) {
  for (const rule of rules) {
    if (!((rule.markdownOnly && isMarkdown) || (rule.promptOnly && isPrompt) || (!rule.markdownOnly && !rule.promptOnly && !isMarkdown && !isPrompt))) continue;
    if (typeof depth === 'number' && rule.minDepth !== null && rule.minDepth >= -1 && depth < rule.minDepth) continue;
    if (rule.disabled || !rule.placement.includes(placement)) continue;
    text = text.replace(regexFromString(rule.findRegex), () => rule.replaceString);
  }
  return text;
}
const strip = (text, tags = []) => text.replace(regexFromString(rulePattern(tags)), '');
const flat = text => text.replace(/\s+/g, ' ').trim();
const STORY = 'Emilia waited by the gate. "You came back," she said.\n\nThe rain went on.';
const block = (tag, body = 'x: 1\ny: 2') => `<${tag}>\n${body}\n</${tag}>`;

test('every hidden block leaves, wherever a reply puts it, and the story stays', () => {
  for (const tag of [...ALL_HIDDEN_TAGS, ...RECORD_TAGS]) {
    const kept = strip(`${STORY}\n\n<!--\n${block(tag)}\n${block('Quests_Update')}\n-->`);
    assert.equal(kept, STORY, tag);
  }
  const all = `<!--\n${ALL_HIDDEN_TAGS.map(tag => block(tag)).join('\n')}\n-->`;
  const panel = '<Blocks>\n<details><summary>Status</summary>HP 40</details>\n</Blocks>';
  const notes = '<!-- card note: <mood>calm</mood> -->';
  for (const [name, reply, left] of [
    ['one comment', `${STORY}\n\n${all}`, STORY],
    ['before the card’s panel', `${STORY}\n\n${all}\n\n${panel}`, `${STORY} ${panel}`],
    ['a comment for each', `${STORY}\n<!--${block('Notebook_Update')}-->\n<!--${block('Seeds_Update')}-->`, STORY],
    ['bare, at the end', `${STORY}\n\n${block('World_Update')}\n${block('Notebook_Update')}`, STORY],
    ['bare, before the card’s panel', `${STORY}\n\n${block('World_Update')}\n${panel}`, `${STORY} ${panel}`],
    ['inside the last <Blocks>', `${STORY}\n\n<Blocks>\n${block('World_State')}\nHP 40\n</Blocks>`, `${STORY} <Blocks> HP 40 </Blocks>`],
    ['beside a note of the card, in one comment', `${STORY}\n<!--\n<mood>calm</mood>\n${block('Bonds_Update')}\n-->`, `${STORY} <!-- <mood>calm</mood> -->`],
    ['a card’s own comment', `${STORY}\n${notes}\n${all}`, `${STORY} ${notes}`],
    ['nested', `${STORY}\n<!--<World_Update>\nDay: 2\n${block('Inventory_Update')}\n</World_Update>-->`, STORY],
    ['small letters', `${STORY}\n<!--<notebook_update>x</notebook_update>-->`, STORY],
    ['Windows line ends', `${STORY}\n\n${all}`.replace(/\n/g, '\r\n'), STORY],
  ]) {
    assert.equal(flat(strip(reply)), flat(left), name);
    assert.equal(flat(strip(reply)), flat(withoutHiddenBlocks(reply, { tagComments: false })), `${name}: the same as in the history of a story reply`);
  }
});

test('what a character card or the player writes in the open stays', () => {
  for (const reply of [
    STORY, `${block('World_State', 'Panel of the card')}\n${STORY}`, `${STORY}\n${block('World_State', 'Panel of the card')}`,
    `${block('Character_Sheet', 'Panel of the card')}\n\n${STORY}`, `${STORY}\n<!-- plain note -->`, `He wrote <World_Update> on the wall.\n${STORY}`,
    `${STORY}\n${block('Weather', 'rain')}`, `${STORY}\n<!--<Notebook_Update>\ncut off`,
  ]) assert.equal(strip(reply), reply);
});

test('custom blocks of the chat go too, in the hidden comment only', () => {
  const hidden = `${STORY}\n<!--\n${block('World_Update')}\n${block('Weather', 'rain')}\n-->`;
  assert.match(strip(hidden), /<Weather>/);
  assert.equal(strip(hidden, ['Weather']), STORY);
  assert.equal(strip(`${STORY}\n${block('Weather', 'panel')}`, ['Weather']), `${STORY}\n${block('Weather', 'panel')}`);
  assert.equal(rulePattern(['a|b', 'x)', 7, null, 'notebook']), rulePattern(), 'a tag that is none, or ours, changes nothing');
});

test('no reply can stall it', () => {
  const many = (text, n) => Array(n).fill(text).join('');
  for (const reply of [many('<!--', 20000), many('<!-- <Notebook>x</Notebook> ', 1500), many('<Notebook>x</Notebook>', 3000) + 'y', many('<Notebook>', 3000), many('<Notebook>x</Notebook>\n', 3000) + '<!--', ' '.repeat(20000) + 'x', `<!--${block('World_Update', 'line\n'.repeat(30000))}-->`]) {
    const start = performance.now();
    strip(reply);
    const took = performance.now() - start;
    assert.ok(took < 1500, `${reply.slice(0, 30)}… took ${Math.round(took)} ms`);
  }
});

function setup({ regex = [], loaded = true, ours = true, tags = [], own, ...rest } = {}) {
  const world = { loaded, ours, tags, saves: 0, settings: { summaryception: { enabled: true, applyRegexToPassage: true }, disabledExtensions: [], regex, ...(own ? { radianceWithin: own } : {}), ...rest } };
  world.rule = attachSummaryRule({ getContext: () => ({ extensionSettings: world.settings, saveSettingsDebounced: () => { world.saves++; } }), isActive: () => world.ours, extraTags: () => world.tags, isLoaded: () => world.loaded });
  world.entry = () => world.settings.regex.find(rule => rule.id === RULE_ID);
  return world;
}
const REPLY = `${STORY}\n\n<!--\n${block('Notebook_Update', 'Truth: Roswaal knows')}\n${block('World_Update')}\n-->`;

test('it is on from the start, changes only what is sent, and leaves a reply being continued alone', () => {
  const other = { id: 'a', scriptName: 'Mine', findRegex: '/zzz/g', replaceString: '', placement: [2] };
  const w = setup({ regex: [other] });
  w.rule.refresh();
  assert.deepEqual(w.rule.read(), { on: true, why: '' });
  assert.equal(w.settings.regex[0], other);
  assert.equal(w.entry().scriptName, RULE_NAME);
  const { regex } = w.settings;
  assert.equal(regexed(regex.slice(1), REPLY, 2, { isPrompt: true, depth: 30 }), STORY, 'a summary');
  assert.equal(regexed(regex.slice(1), REPLY, 2, { isPrompt: true, depth: 0 }), STORY, 'the newest reply');
  assert.equal(regexed(regex.slice(1), REPLY, 2, { isPrompt: true, depth: -1 }), REPLY, 'the reply a Continue goes on from');
  assert.equal(regexed(regex.slice(1), REPLY, 2, {}), REPLY, 'the saved chat');
  assert.equal(regexed(regex.slice(1), REPLY, 2, { isMarkdown: true, depth: 3 }), REPLY, 'the chat on the screen');
  assert.equal(regexed(regex.slice(1), REPLY, 1, { isPrompt: true, depth: 3 }), REPLY, 'what the player wrote');
  const { saves } = w;
  w.rule.refresh(); w.rule.refresh();
  assert.equal(w.saves, saves, 'nothing new, nothing saved');
  assert.equal(w.settings.regex.length, 2);
  w.tags = ['Weather']; w.rule.refresh();
  assert.match(w.entry().findRegex, /Weather/);
});

test('off and on, from the workspace or in the Regex list', () => {
  const w = setup(); w.rule.refresh();
  assert.equal(w.rule.set(false), true);
  assert.equal(w.entry().disabled, true);
  w.rule.refresh();
  assert.equal(w.rule.read().on, false, 'it stays off');
  w.entry().disabled = false; w.rule.refresh();
  assert.equal(w.rule.read().on, true, 'switched on in the list');
  assert.equal(w.settings.radianceWithin?.summaries, undefined);
  w.entry().disabled = true; w.rule.refresh();
  assert.equal(w.rule.read().on, false, 'switched off in the list');
  w.rule.set(true);
  assert.equal(w.entry().disabled, false);
});

test('a rule thrown out of the list stays out until the switch brings it back', () => {
  const w = setup(), rows = new Set();
  globalThis.document = { getElementById: id => rows.has(id) ? {} : null };
  try {
    w.rule.refresh(); w.settings.regex = [];
    w.rule.refresh();
    assert.ok(w.entry(), 'lost before the list ever showed it: it comes back');
    rows.add(RULE_ID); w.rule.refresh();
    w.settings.regex = []; rows.clear();
    assert.equal(w.rule.read().on, false);
    w.rule.refresh(); w.rule.refresh();
    assert.equal(w.entry(), undefined);
    w.rule.set(true);
    assert.equal(w.entry().disabled, false);
  } finally { delete globalThis.document; }
});

test('it rests with another preset, without Summaryception, and when the extension is switched off', () => {
  const w = setup(); w.rule.refresh();
  w.ours = false; w.rule.refresh();
  assert.equal(w.entry().disabled, true);
  assert.deepEqual(w.rule.read(), { on: true, why: 'preset' });
  w.ours = true; w.rule.refresh();
  assert.equal(w.entry().disabled, false);
  w.rule.set(false); w.ours = false; w.rule.refresh(); w.ours = true; w.rule.refresh();
  assert.equal(w.entry().disabled, true, 'a rule that was off stays off');
  w.rule.set(true); w.loaded = false; w.rule.refresh();
  assert.equal(w.rule.read(), null);
  assert.equal(w.entry().disabled, true);
  w.loaded = true; w.rule.refresh();
  assert.equal(w.entry().disabled, false);
  w.rule.leave();
  assert.equal(w.entry().disabled, true);
  w.rule.refresh();
  assert.equal(w.entry().disabled, false, 'and it is back with the extension');
  const without = setup({ loaded: false, ours: true }); without.rule.refresh();
  assert.equal(without.entry(), undefined); assert.equal(without.saves, 0); assert.equal(without.settings.radianceWithin, undefined);
});

test('the Settings page has the switch only with Summaryception, and says when it has no effect', () => {
  assert.equal(renderSummaries(null), '');
  const w = setup(); w.rule.refresh();
  const page = renderSummaries(w.rule.read());
  assert.match(page, /role="switch" aria-checked="true"[^>]*data-action="settings:summaries"/);
  assert.doesNotMatch(page, /role="status"/);
  for (const [change, text] of [[s => { s.disabledExtensions = ['regex']; }, /Regex extension is off/], [s => { s.summaryception.applyRegexToPassage = false; }, /is off in Summaryception/], [s => { delete s.summaryception.applyRegexToPassage; }, /Update it/]]) {
    const v = setup(); v.rule.refresh(); change(v.settings);
    assert.match(renderSummaries(v.rule.read()), text);
    v.rule.set(false);
    assert.doesNotMatch(renderSummaries(v.rule.read()), /role="status"/);
  }
});

test('the workspace switches it, and the extension keeps it up to date', async () => {
  const extensionSettings = { summaryception: { applyRegexToPassage: true }, regex: [] };
  const h = await mount({ extensionSettings });
  assert.deepEqual(extensionSettings.regex, [], 'no Summaryception on the page');
  h.document.getElementById = (find => id => id === 'sc_enabled' ? {} : find(id))(h.document.getElementById);
  Object.assign(h.st, { mainApi: 'openai', chatCompletionSettings: { preset_settings_openai: 'Radiance Within Holo Alpha 1' } });
  await h.eventSource.emit(EVENT_TYPES.CHAT_CHANGED, 'x');
  assert.equal(extensionSettings.regex.length, 1);
  const { bridge } = await h.open();
  assert.deepEqual(JSON.parse(JSON.stringify(bridge.summaries)), { on: true, why: '' });
  assert.equal(bridge.setSummaries(false), true);
  assert.equal(extensionSettings.regex[0].disabled, true);
  assert.equal(bridge.summaries.on, false);
  bridge.setSummaries(true);
  h.st.chatCompletionSettings.preset_settings_openai = 'Another preset';
  await h.eventSource.emit(EVENT_TYPES.OAI_PRESET_CHANGED_AFTER);
  assert.equal(extensionSettings.regex[0].disabled, true);
  h.close();
});
