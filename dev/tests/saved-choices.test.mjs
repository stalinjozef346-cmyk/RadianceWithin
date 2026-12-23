// Choices that must be saved and shown again: every switch a page draws, a
// custom block's visibility, and the size of the World State window.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { handleStoryAction, storyDefaults } from '../extension/ui/story-panels.js';

const file = path => readFileSync(new URL(`../extension/${path}`, import.meta.url), 'utf8');

test('Every switch a page draws is one the workspace saves', () => {
  const saved = new Set([...file('ui/main.js').match(/FEATURE_SWITCHES=new Set\(\[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map(match => match[1]));
  const pages = readdirSync(new URL('../extension/ui/', import.meta.url)).filter(name => name.endsWith('.js'));
  const drawn = new Set(pages.flatMap(name => [...file(`ui/${name}`).matchAll(/\btoggle\('([a-zA-Z]+\.[a-zA-Z]+)'/g)].map(match => match[1])));
  assert.ok(drawn.has('bodyState.tracking'));
  assert.deepEqual([...drawn].filter(key => !saved.has(key)), []);
});

test('The custom block editor shows the visibility chosen last, wherever it was chosen', () => {
  const open = (own, chosen) => {
    let body = '';
    const block = { id: 'blk_1', label: 'Travel log', tag: 'Travel_Log', kind: 'text', desc: '', content: '', ...(own ? { visibility: own } : {}) };
    const values = { ...structuredClone(storyDefaults), 'blockStack.custom': [block], ...(chosen ? { 'blockStack.overrides.blk_1.visibility': chosen } : {}) };
    handleStoryAction('story:block-edit', { dataset: { id: 'blk_1' }, closest: () => null }, { state: { values, subtabs: {} }, modal(args) { body = args.body; }, toast() {}, changed() {}, render() {}, closeModal() {} });
    return body.match(/name="block-visibility"[\s\S]*?value="(\w+)" selected/)?.[1];
  };
  assert.deepEqual([open('open', 'hidden'), open('hidden', 'open'), open('hidden'), open()], ['hidden', 'open', 'hidden', 'open']);
});
