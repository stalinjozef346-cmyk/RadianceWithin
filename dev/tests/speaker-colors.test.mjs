// Everybody wears their dialogue color in the Character State bar and the World State.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contrast, CARD_GROUND, readableOn, speakerColors } from '../extension/ui/speaker-colors.js';
import { renderCharacterState, renderLiveWorld } from '../extension/ui/live-panels.js';
import { renderWorldCard } from '../extension/host-world-card.js';
import { renderWorldPanels } from '../extension/ui/world-panels.js';
import { invalidateBuildingTransientState, renderBuildingPanel } from '../extension/ui/building-layout.js';
import { freshChatState } from '../extension/ui/workspace-state.js';

const mine = (...rows) => ({ 'addons.color': true, 'dialogueColors.assignments': rows.map(([name, color], n) => ({ id: `c${n}`, name, color })) });
const pick = (name, color, was) => ({ name, color, index: 1, ...(was ? { was } : {}) });

test('Everyone’s dialogue color: your choice, then the story’s, for any name that means only them', () => {
  const of = speakerColors(mine(['Emilia', '#c8b5f1']), [pick('Emilia Tan', '#111111'), pick('Left Gate Guard', '#5FA8FF')]);
  assert.equal(of('Emilia'), '#C8B5F1');
  assert.equal(of('Emilia  Tan'), '#C8B5F1', 'the story’s own color for her does not count');
  assert.equal(of('the Left Gate Guard'), '#5FA8FF');
  assert.deepEqual(['Rem', 'Guard', '', undefined].map(of), ['', '', '', '']);
  // A name two speakers could go by is nobody’s, also when you colored one and the story the other.
  const two = speakerColors(mine(['Natsuki Subaru', '#FF0000']), [pick('Natsuki Rei', '#00FF00')]);
  assert.deepEqual(['Natsuki', 'Natsuki Subaru', 'Natsuki Rei'].map(two), ['', '#FF0000', '#00FF00']);
  // Off, or with nothing that is a color.
  assert.equal(speakerColors({ ...mine(['Emilia', '#C8B5F1']), 'addons.color': false }, [])('Emilia'), '');
  assert.equal(speakerColors({ 'dialogueColors.assignments': [{ name: 'Emilia', color: '#C8B5F1' }] })('Emilia'), '', 'it starts switched off');
  assert.equal(speakerColors(null, null)('Emilia'), '');
  const odd = speakerColors(mine(['Emilia', 'red;}']), [pick('Rem', '#12345'), null, { color: '#FFFFFF' }]);
  assert.deepEqual([odd('Emilia'), odd('Rem')], ['', '']);
});

test('Somebody whose name comes out keeps their color, under both names', () => {
  const story = [pick('Kadomon Risch', '#AA5500', ['The scarred merchant'])];
  assert.deepEqual(['Kadomon', 'the scarred merchant', 'merchant'].map(speakerColors(mine(), story)), ['#AA5500', '#AA5500', '']);
  // The color you gave him under his old name.
  assert.deepEqual(['Kadomon Risch', 'The scarred merchant'].map(speakerColors(mine(['The scarred merchant', '#112233']), story)), ['#112233', '#112233']);
  // Two were called the guard, and neither is meant for certain.
  const guards = speakerColors(mine(), [pick('Hans', '#AA0000', ['The guard']), pick('Otto', '#00AA00', ['The guard'])]);
  assert.deepEqual(['The guard', 'Hans', 'Otto'].map(guards), ['', '#AA0000', '#00AA00']);
});

test('A name keeps its color where that reads well on a card, and is lightened only as far as it must', () => {
  for (const color of ['#C8B5F1', '#F2D08C', '#FFFFFF']) assert.equal(readableOn(color), color);
  for (const color of ['#C0392B', '#1A0A2E', '#000000', '#0000FF']) {
    const name = readableOn(color), reads = contrast(name, CARD_GROUND);
    assert.ok(reads >= 5 && reads < 5.6, `${color} ${name} ${reads}`);
  }
  const [r, g, b] = [1, 3, 5].map(at => parseInt(readableOn('#C0392B').slice(at, at + 2), 16));
  assert.ok(r > g && r > b, 'red stays red');
  assert.equal(readableOn('#808080', '#808080'), '#FFFFFF', 'never further than white');
});

const RED = /class="([^"]*) has-color" style="--who:#C0392B;--who-name:#[\dA-F]{6}"/;
const colorOf = speakerColors(mine(['Mira Vale', '#C0392B']), []);
const tag = (html, start) => html.slice(html.indexOf(start)).match(/^<[^>]*>/)?.[0];
test('Thoughts and bonds wear the person’s color; without one they are drawn as before', () => {
  const people = [{ name: 'Mira', values: {}, log: [] }, { name: 'Tomas', values: {}, log: [] }];
  const live = { thoughts: [{ name: 'Mira', text: 'Hm.' }, { name: 'Tomas', text: 'So.' }], bonds: { fields: [], people, here: people, known: true, at: 1 } };
  const html = renderCharacterState({ ...live, colorOf }), plain = renderCharacterState(live);
  assert.equal(tag(html, '<article').match(RED)?.[1], 'rp-thought');
  assert.equal(tag(html, '<article class="rp-bond-row').match(RED)?.[1], 'rp-bond-row');
  assert.equal((html.match(/has-color/g) ?? []).length, 2, 'Tomas has none');
  assert.equal(html.replace(/ has-color" style="[^"]*"/g, '"'), plain, 'nothing but the color differs');
  assert.equal(renderCharacterState({ ...live, colorOf: speakerColors({ ...mine(['Mira', '#C0392B']), 'addons.color': false }) }), plain);
  assert.doesNotMatch(renderCharacterState({ ...live, colorOf: () => 'red"><script>' }), /has-color|script/);
});

test('The World State wears them on its cards, on whoever stepped away and in what changed, on the window and the page', () => {
  const cast = [{ name: 'Mira', present: true, mood: 'Wary' }, { name: 'Ari', present: true }, { name: 'Mira Vale', present: false, note: 'in the yard' }];
  const changes = { at: 3, scene: [{ id: 'mood', label: 'Mood', from: '', to: 'Quiet' }], arrived: [{ name: 'Mira' }], left: [{ name: 'Mira' }, { name: 'Tomas' }], people: [{ name: 'Mira', id: 'mood', label: 'Mood', from: '', to: 'Wary' }], you: [{ id: 'mood', label: 'Mood', from: '', to: 'Calm' }], items: [{ name: 'Mira', from: 0, to: 1 }] };
  const data = { view: { scene: {}, player: { outfit: 'A cloak' }, cast, threads: [], items: [] }, user: 'Mira', changes };
  const html = renderWorldCard(data, { colorOf, values: {} }), plain = renderWorldCard(data, { values: {} });
  assert.equal(html.replace(/ class="has-color" style="[^"]*"| has-color" style="[^"]*"/g, all => all.startsWith(' class') ? '' : '"'), plain, 'nothing but the color differs');
  assert.equal(tag(html, '<article class="rp-character is-compact has-color').match(RED)?.[1], 'rp-character is-compact');
  // Your own card stays gold, whatever your name is.
  assert.doesNotMatch(tag(html, '<article class="rp-character rp-you'), /has-color/);
  assert.match(html, /<ul class="rp-away"><li class="has-color" style="--who:#C0392B;[^"]*"><strong>Mira Vale</);
  const lines = [...html.match(/<ul class="rp-reply-changes">(.*?)<\/ul>/s)[1].matchAll(/<li([^>]*)><b>(.*?)<\/b>/g)].map(([, attrs, text]) => [text.replace(/<[^>]*>/g, ''), /has-color/.test(attrs), /is-(?:up|down)/.test(attrs)]);
  assert.deepEqual(lines, [['Mood', false, false], ['Mira', true, true], ['Mira', true, true], ['Tomas', false, true], ['You · Mood', false, false], ['Mira · Mood', true, false], ['Mira', false, true]], 'an item of that name is no person');
  assert.doesNotMatch(renderLiveWorld({ values: {} }, { world: data.view, people: cast.slice(0, 1) }, {}), /has-color/);
});

test('The World State page and the floor plan have the same colors as the window', () => {
  const ops = [{ op: 'scene', field: 'location', value: 'Common Room, Lantern Rest Inn' }, { op: 'set', who: 'Mira', field: 'position', value: 'By the window' }, { op: 'set', who: 'Natsuki', field: 'position', value: 'By the door' }];
  const story = [pick('Mira Vale', '#C0392B'), pick('Natsuki Rei', '#00AA00'), pick('Natsuki Subaru', '#0000AA')];
  const state = colors => { invalidateBuildingTransientState(); return { nativeMode: true, values: { ...freshChatState().values, ...mine(), 'addons.color': colors }, host: { colors: { story }, worldState: { user: 'Ari', latest: 3, replies: [{ key: 'w'.padEnd(17, '0'), index: 2, part: 'world', ops }] } } }; };
  const cards = html => [...html.matchAll(/<article class="rp-character is-compact[^"]*"(?: style="--who:(#[^;]*);[^"]*")? data-rp-person="([^"]*)"/g)].map(([, color = '', name]) => [name, color]);
  assert.deepEqual(cards(renderWorldPanels('world', state(true))), [['Mira', '#C0392B'], ['Natsuki', '']]);
  assert.deepEqual(cards(renderWorldPanels('world', state(false))), [['Mira', ''], ['Natsuki', '']]);
  assert.match(renderBuildingPanel(state(true)), /--person-color:#C0392B/);
  assert.doesNotMatch(renderBuildingPanel(state(true)), /--person-color:#0{2}(?:AA00|00AA)/);
  assert.doesNotMatch(renderBuildingPanel(state(false)), /--person-color:#C0392B/);
});
