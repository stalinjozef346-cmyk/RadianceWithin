import test from 'node:test';
import assert from 'node:assert/strict';
import { handleStoryAction, renderStory, storyDefaults } from '../extension/ui/story-panels.js';
import { getTokenSummary, renderTokenBreakdown } from '../extension/ui/token-breakdown.js';
import { renderSettings } from '../extension/ui/settings-panel.js';

const state = () => ({ values: structuredClone(storyDefaults), subtabs: {} });

test('release reference and escaped host selection have separate read-only labels', () => {
  const current = state();
  let html = renderStory('preset', current);
  assert.match(html, /<dd>Radiance Within Holo Alpha 1<\/dd>/);
  assert.match(html, /Radiance Within Holo Alpha 1 - Writing Style\.txt/);
  assert.match(html, /href="\.\.\/release\/Radiance%20Within%20Holo%20Alpha%201\.json" download/);
  assert.doesNotMatch(html, /only engine, writing style and reasoning/);
  assert.doesNotMatch(html, /3\.1\.16/);
  assert.match(html, /import and select it in SillyTavern’s Chat Completion preset menu/);
  assert.match(html, /Selected in SillyTavern<\/dt><dd>Selection unavailable/);
  assert.doesNotMatch(html, /<(button|input|textarea|select)\b/i);
  current.host = { presetName: '<img src=a>My host preset' };
  html = renderStory('preset', current);
  assert.match(html, /Selected in SillyTavern<\/dt><dd>&lt;img src=a&gt;My host preset/);
  assert.doesNotMatch(html, /<img\b/);
});

test('the blocks, sounds and settings pages do not use legacy engine or writing choices', () => {
  const current = state();
  const before = [renderStory('blocks', current), renderStory('addons', current)];
  Object.assign(current.values, {
    mode: 'legacy', customModes: [{ id:'legacy', name:'Old engine' }],
    activeStyleId: 'dir_v11_inside', userLanguage: 'French', userPronouns: 'male',
    thinkEffort: '450', model: 'cot-v11-wr-english', 'dev.slot.cot': 'secret',
  });
  assert.deepEqual([renderStory('blocks', current), renderStory('addons', current)], before);
  assert.equal(renderStory('style', current), null);
  for (const action of ['engine','save-engine','style-save','style-pick']) {
    assert.equal(handleStoryAction('story:' + action, { dataset: { id:'legacy' } }, { state: current }), false);
  }
  assert.doesNotMatch(renderStory('addons',current), /userLanguage|userPronouns|Thinking framework/);
  assert.doesNotMatch(renderSettings(current), /settings\.storage|downloads\/radiance-within-ui-source/);
});

test('the blocks page and token status reveal no private Notebook changes', () => {
  const current = state();
  current.values['demo.notebook'] = [];
  const visible = () => [
    renderStory('blocks', current), getTokenSummary(current), renderTokenBreakdown(current),
  ];
  const before = visible();
  current.values['demo.notebook'] = [{
    id: 'T42', truth: 'secret'.repeat(4000), hiddenFrom: 'traveler',
    clueIdeas: 'concealed clue', clues:[{ turn:4, text:'reader must not learn this' }], past:false,
  }];
  current.values['demo.notebookOpened'] = ['T42'];
  assert.deepEqual(visible(), before);
  assert.deepEqual(getTokenSummary(current), {
    total:null, complete:false, label:'—', ariaLabel:'Prompt token count unavailable',
  });
});

test('the standalone Dialogue page keeps a local palette', () => {
  const current = state();
  current.values['addons.color'] = true;
  assert.match(renderStory('addons', current), /Local palette/);
});

test('empty host records stay empty in Notebook, world and color editors', () => {
  const current = { host: {}, values:{}, subtabs:{} };
  assert.doesNotMatch(renderStory('notebook', current), /T01|T02|T03|Show this truth<\/button>/);
  assert.match(renderStory('world', current), /Location<button[^>]*>.*?<\/button><\/span><strong class="is-unset">Not recorded yet/);
  assert.match(renderStory('addons', current), /No character colors yet/);
});
