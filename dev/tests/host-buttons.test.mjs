// The World State and Quick access buttons beside SillyTavern's own: which
// systems Quick access lists, and how the host wires them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { QUICK_PAGES, attachHostButtons, quickPages } from '../extension/host-buttons.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Quick access lists the extension’s own systems, never the pop-up’s tabs, and only those switched on', () => {
  // The Notebook has no pop-up tab, so Quick access reaches it (live check, 2026-12-09).
  assert.deepEqual(quickPages({}).map(page => page.id), ['abilities', 'family', 'layout', 'reputation', 'rivals', 'relationships', 'notebook']);
  assert.deepEqual(quickPages({ 'familyTree.enabled': false, 'abilities.enabled': false }).map(page => page.id), ['layout', 'reputation', 'rivals', 'relationships', 'notebook']);
  assert.deepEqual(quickPages(null).length, QUICK_PAGES.length);
  for (const id of ['world', 'inventory', 'bonds', 'body', 'quests', 'preview', 'blocks']) assert.ok(!QUICK_PAGES.some(page => page.id === id), id);
  // Every page it names is a workspace page.
  const main = read('../extension/ui/main.js');
  for (const page of QUICK_PAGES) assert.match(main, new RegExp(`\\{id:'${page.id}',title:'${page.title.replace('&', '&')}'`));
});

test('The buttons go beside SillyTavern’s own; without that bar nothing is added', () => {
  const document = { getElementById: () => null, body: {} };
  const handle = attachHostButtons({ document, hostWindow: {}, local: null });
  for (const name of ['chatChanged', 'workspaceOpening', 'dispose']) assert.doesNotThrow(() => handle[name]());
  const index = read('../extension/index.js');
  assert.match(index, /attachHostButtons\(\{document, hostWindow, local: storage,/);
  assert.match(index, /buttons\?\.dispose\(\);/);
  assert.match(index, /buttons\?\.chatChanged\(\);/);
  assert.match(index, /&page=\$\{encodeURIComponent\(page\)\}/);
  assert.match(read('../extension/ui/main.js'), /if\(nativeMode&&startPage&&tabs\.some\(tab=>tab\.id===startPage\)\)state\.activeTab=startPage;/);
  const css = read('../extension/host.css');
  assert.match(css, /body\.radiance-hide-megumin-launcher #prompt-slot-fixed-btn \{ display: none !important; \}/);
  assert.match(css, /body\.radiance-hud-popup #chat \.mes \.meg-blocks \{ display: none !important; \}/);
});
