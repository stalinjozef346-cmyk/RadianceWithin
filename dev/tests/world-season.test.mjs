// The Season tracker: World State keeps the time of year beside the calendar.
// The story reports it in the hidden block only when it turns, a character's
// status block can feed it, and the page and storage carry it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_FEEDS, SCENE_FIELDS, SEASON_NAMES, WORLD_PARTS, cardFeed, parseWorldReply, projectWorld, storedWorld, worldPrompt, worldValues,
} from '../extension/ui/world-model.js';
import { storyDefaults } from '../extension/ui/story-panels.js';
import { freshChatState, validateValues } from '../extension/ui/workspace-state.js';
import { renderWorldPanels, handleWorldAction } from '../extension/ui/world-panels.js';

const hidden = world => `Mira pulls her collar up against the wind.\n\n<!--\n<World_Update>\n${world}\n</World_Update>\n-->`;
const key = n => 'w' + String(n).repeat(16).slice(0, 16);

test('Season is a scene field and a part that can be switched off', () => {
  assert.deepEqual(SCENE_FIELDS.map(field => field.id).slice(0, 3), ['date', 'season', 'clock']);
  assert.ok(WORLD_PARTS.some(part => part.id === 'season' && part.group === 'scene'));
  assert.ok(CARD_FEEDS.some(feed => feed.id === 'season'));
  assert.ok(SEASON_NAMES.includes('Late autumn') && SEASON_NAMES.includes('Wet season'));
});

test('The story reports a new season in the hidden block, under any common name', () => {
  for (const label of ['Season', 'Current season', 'Time of year']) {
    const ops = parseWorldReply(hidden(`${label}: Early winter`)).ops;
    assert.deepEqual(ops.filter(op => op.op === 'scene'), [{ op: 'scene', field: 'season', value: 'Early winter' }], label);
  }
  // The prompt's own placeholder is never recorded as a season.
  assert.equal(parseWorldReply(hidden('Season: the new season, only when it turns'))?.ops.length ?? 0, 0);
  const stored = storedWorld({ 'demo.world.season': 'Late autumn', 'demo.world.date': 'Day 3' });
  const view = projectWorld(stored, [{ key: key(3), index: 4, ops: parseWorldReply(hidden('Season: Early winter\nDate: Day 40')).ops }]);
  assert.deepEqual([view.scene.season, view.scene.date], ['Early winter', 'Day 40']);
  // Switched off, the story's season line changes nothing.
  assert.equal(projectWorld(stored, [{ key: key(3), index: 4, ops: parseWorldReply(hidden('Season: Early winter')).ops }], { off: ['season'] }).scene.season, 'Late autumn');
  // Saved with the rest of the scene.
  assert.equal(worldValues(view)['demo.world.season'], 'Early winter');
});

test('The prompt asks for the season in every reply, so a wrong one never stays', () => {
  const blank = worldPrompt(projectWorld(storedWorld({ 'demo.world.location': 'The archive' }), []), { user: 'Kai' });
  assert.match(blank, /^Season: the season$/m);
  assert.match(blank, /Date and Season go into every block, changed or not, as the story stands when this reply ends\. The roleplay decides them, not the record/);
  assert.match(blank, /Season is the time of year in the story’s own calendar and turns with its months; one day’s weather never changes it\./);
  assert.doesNotMatch(/<Current_World_State>([\s\S]*?)<\/Current_World_State>/.exec(blank)[1], /Season/);
  const set = worldPrompt(projectWorld(storedWorld({ ...storyDefaults }), []), { user: 'Kai' });
  assert.match(/<Current_World_State>([\s\S]*?)<\/Current_World_State>/.exec(set)[1], /^Season: Late autumn$/m);
  assert.match(set, /^Season: the season$/m);
  // Switched off: neither the line, the rule nor the stored value reaches the story.
  const off = worldPrompt(projectWorld(storedWorld({ ...storyDefaults }), []), { user: 'Kai', off: ['season'] });
  assert.doesNotMatch(off, /Season/);
});

test('A status block line named Season feeds it and is no longer asked for in the hidden block', () => {
  assert.deepEqual(['Season', 'Current Season', 'Time of year'].map(label => cardFeed(label)), ['season', 'season', 'season']);
  const card = [{ label: 'Season', feeds: 'season', show: true }];
  const prompt = worldPrompt(projectWorld(storedWorld({ 'demo.world.location': 'The archive' }), []), { user: 'Kai', card });
  assert.doesNotMatch(prompt, /^Season: the new season/m);
  assert.doesNotMatch(prompt, /Season is the time of year/);
  const view = projectWorld(storedWorld({}), [], { card: [{ feeds: 'season', value: 'High summer', index: 2 }] });
  assert.equal(view.scene.season, 'High summer');
});

test('The page shows, edits and clears the season, and a new chat starts without one', () => {
  assert.equal(freshChatState().values['demo.world.season'], '');
  assert.equal(validateValues({ 'demo.world.season': 'Wet season' })['demo.world.season'], 'Wet season');
  const state = { values: { ...storyDefaults, 'blockStack.order': ['world'] } };
  const page = renderWorldPanels('world', state);
  assert.match(page, /<div class="rp-scene-box is-date"[\s\S]*?Late autumn<\/small>/);
  let modal = null;
  const api = { state, modal(m) { modal = m; }, closeModal() {}, toast() {}, render() {}, persist() {}, save() {} };
  handleWorldAction('world:scene-edit', { dataset: {} }, api);
  assert.match(modal.body, /name="scene-season"[^>]*value="Late autumn"[^>]*list="w-season-choices"|list="w-season-choices"[\s\S]*?value="Late autumn"/);
  assert.match(modal.body, /<datalist id="w-season-choices">[\s\S]*Early spring/);
  handleWorldAction('world:reset', { dataset: {} }, api);
  assert.match(modal.body, /the calendar, the season, the clock/);
  const off = renderWorldPanels('world', { values: { ...state.values, 'world.off': ['season'] } });
  assert.doesNotMatch(off, /Late autumn/);
});

test('An unknown season is no season: the story can still record it later', () => {
  for (const value of ['unknown', 'None', 'not yet established', 'unclear.', '?']) {
    const parsed = parseWorldReply(`*She waits.*\n\n<!--\n<World_State>\nLoc: The archive\nSeason: ${value}\n</World_State>\n-->`);
    assert.equal(parsed.ops.some(op => op.field === 'season'), false, value);
  }
  const view = projectWorld(storedWorld({}), [], { card: [{ feeds: 'season', value: 'Unknown', index: 2 }] });
  assert.equal(view.scene.season, '');
  assert.match(worldPrompt(view, { user: 'Kai' }), /^Season: the season$/m);
});
