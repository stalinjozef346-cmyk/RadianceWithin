// Run only inside the ephemeral, same-origin fixture served by serve.mjs.
const frame = document.querySelector('#workspace');
const variant = document.body.dataset.variant;
const baseline = variant === 'baseline';
// A system's own switch; the baseline had one of its own for each.
const SWITCH = baseline ? { body: '[data-toggle="bodyState.enabled"]', colors: '[data-toggle="addons.color"]' } : { body: '[data-system="body"]', colors: '[data-system="colors"]' };
const checks = [];
const errors = [];
const storageKey = 'radiance-within:workspace:v' + (baseline ? '2' : '3');
const routeGroups = {
  preset: baseline ? ['preset','style','addons','lorebooks'] : ['preset','addons','writing','devmode'],
  extension: baseline ? ['preview','blocks','world','quests','body','family','layout','reputation','rivals','relationships','notebook'] : ['blocks','world','inventory','bonds','abilities','quests','body','family','layout','reputation','rivals','relationships','notebook'],
  settings: ['settings']
};
// The Response preview was removed; the Blocks page shows the reply panels' layout.
const panelsPage = baseline ? 'preview' : 'blocks';
const pause = ms => new Promise(done => setTimeout(done, ms));
const ready = async predicate => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > 5000) throw new Error('Timed out waiting for rendered UI.');
    await pause(25);
  }
};
const page = () => frame.contentDocument;
const win = () => frame.contentWindow;
const all = selector => [...page().querySelectorAll(selector)];
function one(selector) {
  const element = page().querySelector(selector);
  if (!element) throw new Error('Missing ' + selector);
  return element;
}
function expect(value, message) { if (!value) throw new Error(message); }
async function click(selector) {
  const el = one(selector);
  expect(!el.disabled && el.getBoundingClientRect().width > 0, 'Control unavailable: ' + selector);
  if (typeof el.click === 'function') el.click();
  else el.dispatchEvent(new (win().MouseEvent)('click', { bubbles: true }));
  await pause(15);
}
const act = action => click('[data-action="' + action + '"]');
async function check(name, operation) {
  try {
    const evidence = await operation();
    checks.push({name, pass:true, ...(evidence === undefined ? {} : {evidence})});
  } catch (error) {
    checks.push({name, pass:false, error:String(error.message || error)});
  }
  document.querySelector('#status').textContent = checks.length + ' checks recorded. ' + name;
}
async function openDrawer() {
  if (win().innerWidth <= 960 && !page().querySelector('.navigation-shell.open')) await act('mobile-nav');
}
async function nav(group, route) {
  await openDrawer();
  if (!page().querySelector('.nav-link[data-nav="' + route + '"]')) {
    await click('[data-category="' + group + '"]');
    await openDrawer();
  }
  await click('.nav-link[data-nav="' + route + '"]');
}
function setValue(selector, value) {
  const el = one(selector);
  el.value = value;
  el.dispatchEvent(new (win().Event)('input', {bubbles:true}));
  el.dispatchEvent(new (win().Event)('change', {bubbles:true}));
}
async function resize(width, height) {
  frame.style.width = width + 'px';
  frame.style.height = height + 'px';
  await ready(() => win().innerWidth === width);
  await pause(80);
}
async function artwork() {
  const mascot = one('.sidebar-cat img');
  await mascot.decode();
  const hero = one('.preset-hero-art');
  const background = win().getComputedStyle(hero).backgroundImage;
  expect(background.includes('radiance-background-clean.webp'), 'Hero is missing approved image.');
  const asset = new (win().Image)();
  asset.src = new URL('assets/radiance-background-clean.webp', win().location.href);
  await asset.decode();
  const heroBox = hero.getBoundingClientRect(), titleBox = one('.preset-hero-heading').getBoundingClientRect();
  expect(heroBox.width > 0 && heroBox.height > 0 && heroBox.bottom <= titleBox.top + 2, 'Hero overlaps copy.');
  expect(mascot.src.endsWith('radiance-sidebar-cat-doodle.webp') && mascot.naturalWidth > 0, 'Wrong or unreadable mascot.');
  return {background:[asset.naturalWidth, asset.naturalHeight], mascot:[mascot.naturalWidth, mascot.naturalHeight], artBottom:heroBox.bottom, copyTop:titleBox.top};
}
async function routes(width) {
  await resize(width, width === 390 ? 844 : 900);
  for (const [group, routes] of Object.entries(routeGroups)) {
    await check(width + 'px ' + group + ' sidebar order', async () => {
      await openDrawer();
      await click('[data-category="' + group + '"]');
      const ids = all('.nav-link').map(el=>el.dataset.nav);
      expect(JSON.stringify(ids) === JSON.stringify(routes), 'Rendered: ' + ids.join(', '));
      return ids;
    });
    for (const route of routes) {
      await check(width + 'px route ' + route, async () => {
        await nav(group, route);
        expect(page().body.dataset.view === route, 'Landed on ' + page().body.dataset.view);
        const selected = one('.nav-link[aria-current="page"]');
        expect(selected.dataset.nav === route && one('h1').textContent.trim(), 'Missing selected link or heading.');
        expect(page().activeElement === one('#page-content'), 'Route did not focus main content.');
        const overflow = page().documentElement.scrollWidth - page().documentElement.clientWidth;
        expect(overflow <= 2, 'Page overflows horizontally by ' + overflow + 'px.');
        return one('h1').textContent.trim();
      });
    }
  }
}
async function captureExport() {
  // The application constructs its real Blob. Suppress the final OS download click.
  const proto = win().HTMLAnchorElement.prototype;
  const original = proto.click;
  let payload;
  proto.click = function() {
    if (this.download && this.href.startsWith('blob:')) payload = fetch(this.href).then(r=>r.json());
    else original.call(this);
  };
  try {
    const button = page().querySelector('dialog[open] [data-action="export"]') || one('[data-action="export"]');
    button.click();
    await ready(()=>payload);
    return await payload;
  } finally { proto.click = original; }
}
async function pickSettings(file) {
  // The real change handler receives a browser File via DataTransfer. No OS chooser is involved.
  const proto = win().HTMLInputElement.prototype, original = proto.click;
  let dispatched = false;
  proto.click = function() {
    if (this.type !== 'file') return original.call(this);
    const transfer = new (win().DataTransfer)();
    transfer.items.add(file);
    this.files = transfer.files;
    dispatched = true;
    this.dispatchEvent(new (win().Event)('change', {bubbles:true}));
  };
  try { await act('import'); expect(dispatched, 'Picker did not receive fixture.'); }
  finally { proto.click = original; }
}
async function importPayload(payload) {
  const initial = new Set(all('#toasts .toast'));
  const file = new (win().File)([JSON.stringify(payload)], 'workspace.json', {type:'application/json'});
  await pickSettings(file);
  await ready(()=>all('#toasts .toast').some(el=>!initial.has(el) && /imported/i.test(el.textContent)));
}
async function run() {
  // Refuse to overwrite any prior workspace. Restart the server for a new origin on each run.
  if (localStorage.length) throw new Error('This local origin already has data. Restart the fixture server.');
  frame.src = 'ui/index.html';
  await ready(() => page()?.querySelector('.nav-link'));
  win().addEventListener('error', event=>errors.push(event.message));
  win().addEventListener('unhandledrejection', event=>errors.push(String(event.reason)));
  await check('Three category buttons and exact tagline', () => {
    expect(all('[data-category]').length === 3, 'Wrong category count.');
    expect(one('.brand-sub').textContent.trim() === 'You Make my Day Brighter', 'Tagline mismatch.');
  });
  await check('Desktop approved artwork decodes and clears heading', artwork);
  await routes(1440);
  await check('Settings attribution and local download targets', async () => {
    const about = one('.settings-about');
    expect(about.textContent.includes('KazumaONIISAN') && about.textContent.includes('Arif-salah'), 'Missing credit.');
    const downloads = [...about.querySelectorAll('a[download]')];
    for (const a of downloads) {
      const response = await fetch(a.href);
      expect(response.ok, 'Missing ' + a.getAttribute('href') + ' (HTTP ' + response.status + ')');
    }
    return downloads.map(a=>a.getAttribute('href'));
  });
  await check('Search lists current routes and keyboard selects Writing Check', async () => {
    await act('search');
    const expected = Object.values(routeGroups).flat();
    const ids = all('.search-result').map(el=>el.dataset.page);
    expect(ids.length === expected.length && expected.every(id=>ids.includes(id)), 'Search results: ' + ids.join(', '));
    expect(page().activeElement.id === 'setting-search', 'Search input did not receive focus.');
    setValue('#setting-search', baseline ? 'Lorebook Context' : 'Writing Check');
    one('#setting-search').dispatchEvent(new (win().KeyboardEvent)('keydown',{key:'Enter', bubbles:true}));
    expect(!one('dialog').open && page().body.dataset.view === (baseline ? 'lorebooks' : 'writing'), 'Keyboard route failed.');
  });
  await check('Preset route exposes requested pages and controls', async () => {
    await nav('preset','preset');
    const tabs = all('[data-subtab="preset"]').map(el=>el.dataset.value);
    if (baseline) expect(JSON.stringify(tabs) === '["preset","thinking"]', 'Unexpected baseline tabs: ' + tabs);
    else {
      expect(!tabs.includes('thinking'), 'Thinking tab still available.');
      expect(!all('#page-content [data-setting],#page-content [data-choice],#page-content [data-toggle],#page-content textarea,#page-content select,#page-content input').length, 'Preset contains an editable preference.');
      expect(!all('#page-content [data-action]').some(el=>/^(?:style|engine|thinking)(?::|$)/.test(el.dataset.action)), 'Preset editor action is available.');
      const preset = one('#page-content a[download][href*="Holo"]');
      const response = await fetch(preset.href);
      expect(response.ok && (await response.json()).prompts?.length, 'Missing downloadable preset prompts.');
    }
    return {title:one('h1').textContent.trim(), subtabs:tabs};
  });
  if (!baseline) await check('Dev mode lists the built-in version and reads it in send order', async () => {
    await nav('preset','devmode');
    await ready(() => page().querySelector('.dm-version') || page().querySelector('.callout.warning'));
    expect(!page().querySelector('.dm-page .callout.warning'), 'Dev mode reported: ' + page().querySelector('.dm-page .callout.warning')?.textContent);
    expect(all('.dm-version').length === 3 && /Holo Alpha 1/.test(one('.dm-inuse-label').textContent), 'Built-in version missing: ' + one('.dm-inuse-label')?.textContent);
    expect(/12 sections/.test(one('.dm-inuse-meta').textContent), 'Unexpected section count: ' + one('.dm-inuse-meta').textContent);
    await click('[data-action="dev:view"][data-view="reader"]');
    await ready(() => page().querySelector('.dm-document'));
    const labels = all('.dm-document .dm-section strong').map(el => el.textContent);
    expect(JSON.stringify(labels) === JSON.stringify(['Core Engine 1','Core Engine 3','Core Engine 4','Core Engine 5','Core Engine 6','Writing Style','Roleplay Planning','Dialogue Colors','Formatting Rules','Release Prose Rules','Final Checks','Player Agency']), 'Reader order: ' + labels);
    await click('[data-action="dev:toggle-section"][data-key="p1"]');
    expect(one('#dm-text-p1').textContent.includes('Critical Rules'), 'Section text missing.');
    await click('[data-action="dev:view"][data-view="versions"]');
    return {sections: labels.length};
  });
  if (!baseline) await check('Writing Check lists habits with their preset rule, ignores one, and its switches work', async () => {
    await nav('preset','writing');
    await ready(() => page().querySelector('.wk-finding'));
    const titles = all('.wk-finding h3').map(el => el.textContent);
    expect(titles.includes('Stock closing handoff') && titles.includes('The same action tell again'), 'Findings: ' + titles);
    expect(all('.wk-finding footer span').some(el => /Preset rule: Conversation Completion & Ownership/.test(el.textContent)), 'Preset rule missing.');
    expect(all('.wk-finding .badge').some(el => el.textContent === 'In the reminder'), 'Reminder badge missing.');
    await click('.wk-note summary');
    expect(/Writing check for this roleplay reply/.test(one('.wk-note pre').textContent), 'Reminder text missing.');
    const count = titles.length;
    await click('[data-writing-finding="tell:raises an eyebrow"] [data-action="writing:ignore"]');
    expect(all('.wk-finding').length === count - 1 && all('.wk-ignored li').length === 1, 'Ignore did not remove the finding.');
    await click('.wk-ignored [data-action="writing:unignore"]');
    expect(all('.wk-finding').length === count && !page().querySelector('.wk-ignored'), 'Check again did not restore it.');
    const own = one('.wk-own [name="ownPhrase"]');
    own.value = 'lantern light pools';
    await click('.wk-own [data-action="writing:own-add"]');
    expect(all('.wk-own .wc-chip').length === 1 && one('[data-writing-finding="own:lantern light pools"]').textContent.includes('From your own list'), 'Own phrase not listed or found.');
    expect(/Silently avoid this wording[^\n]*“lantern light pools”/.test(one('.wk-note pre').textContent), 'Own phrase not in the reminder.');
    await click('.wk-own [data-action="writing:own-remove"]');
    expect(!page().querySelector('.wk-own .wc-chip') && all('.wk-finding').length === count, 'Own phrase not removed.');
    await click('[data-toggle="writing.note"]');
    expect(!all('.wk-finding .badge').some(el => el.textContent === 'In the reminder') && !page().querySelector('.wk-note'), 'Reminder still shown while off.');
    await click('[data-toggle="writing.note"]');
    await click('[data-choice="writing.window"][data-value="20"]');
    expect(one('[data-choice="writing.window"][data-value="20"]').getAttribute('aria-pressed') === 'true', 'Window choice not kept.');
    await click('[data-choice="writing.window"][data-value="10"]');
    await click('[data-system="writing"]');
    expect(!page().querySelector('.wk-finding') && /Writing Check is off/.test(one('#page-content').innerText), 'Findings shown while off.');
    await click('[data-system="writing"]');
    const overflow = page().documentElement.scrollWidth - page().documentElement.clientWidth;
    expect(overflow <= 2, 'Page overflows horizontally by ' + overflow + 'px.');
    return {findings: count};
  });
  await check('Reply panels page renders without editing story records', async () => {
    const before = await captureFromSettings();
    await nav('extension',panelsPage);
    await nav('settings','settings');
    const after = await captureExport();
    expect(JSON.stringify(before.state.values) === JSON.stringify(after.state.values), 'Opening preview changed settings or records.');
  });
  await check('Body keyboard selection, opt-out and preserved resources', async () => {
    await nav('extension','body');
    await click('[data-action="body:layer"][data-layer="organs"]');
    const target = one('[data-action="body:select"][data-id="heart"]');
    target.focus();
    target.dispatchEvent(new (win().KeyboardEvent)('keydown',{key:'Enter',bubbles:true}));
    expect(one('[data-action="body:select"][data-id="heart"]').getAttribute('aria-pressed') === 'true', 'Heart keyboard selection failed.');
    const before = all('.bs-ring').map(el=>el.getAttribute('aria-label'));
    expect(before.length > 0, 'Missing body trackers.');
    await click('[data-action="system:toggle"][data-system="body"]');
    expect(!all('.bs-workspace').length, 'Body page remained after opt-out.');
    await click('[data-action="system:toggle"][data-system="body"]');
    expect(JSON.stringify(all('.bs-ring').map(el=>el.getAttribute('aria-label'))) === JSON.stringify(before), 'Resource changed on opt-out.');
    return before;
  });
  await check('Family SVG node selection and room inspection', async () => {
    await nav('extension','family');
    const family = all('svg [data-action="family:select"]');
    expect(family.length > 1, 'Missing family nodes.');
    const member = family.find(el=>el.getAttribute('aria-pressed') !== 'true');
    member.dispatchEvent(new (win().KeyboardEvent)('keydown',{key:'Enter',bubbles:true}));
    expect(one('svg [data-action="family:select"][aria-pressed="true"]').dataset.id === member.dataset.id, 'Family keyboard selection failed.');
    await nav('extension','layout');
    const room = one('.bd-room-control:not(.is-current)');
    const current = one('.bd-room-control.is-current').dataset.id;
    room.dispatchEvent(new (win().KeyboardEvent)('keydown',{key:'Enter',bubbles:true}));
    expect(one('.bd-room-control.is-current').dataset.id === current && one('.bd-room-control.is-selected').dataset.id === room.dataset.id, 'Inspection changed location or failed to select room.');
    return {familyNodes:family.length, rooms:all('.bd-room-control').length};
  });
  await check('Modal cancellation keeps settings and restores focus', async () => {
    await nav('settings','settings');
    const opener = one('[data-action="reset"]');
    opener.focus();
    await act('reset');
    expect(one('dialog').open && one('dialog').contains(page().activeElement), 'Focus escaped open dialog.');
    await click('dialog footer [data-action="close-modal"]');
    expect(!one('dialog').open && page().activeElement === opener, 'Focus failed to return to reset button.');
  });
  await check('Workspace JSON export and import migrate removed settings', async () => {
    await nav('settings','settings');
    const payload = await captureExport();
    expect(payload.state?.values && payload.format, 'Malformed export.');
    Object.assign(payload.state.values, {'addons.color':true, modelSetup:true, storySettings:{tone:'old'}});
    if (!baseline) Object.assign(payload.state.values,{activeStyleId:'old-style',thinkEffort:'450',customModeText:'old-engine'});
    payload.state.activeTab = 'style';
    await importPayload(payload);
    const restored = await captureExport();
    expect(restored.state.values['addons.color'] === true, 'Retained display preference was lost.');
    for (const key of baseline ? ['modelSetup','storySettings'] : ['modelSetup','storySettings','activeStyleId','thinkEffort','customModeText']) {
      expect(!(key in restored.state.values), 'Retired key persisted: ' + key);
    }
  });
  await check('Undisclosed Notebook record cannot affect the reply panels page or sidebar count', async () => {
    const payload = await captureFromSettings();
    await nav('extension',panelsPage);
    const navBefore = one('.nav-link[data-nav="notebook"]').outerHTML;
    const previewBefore = one('#page-content').innerText;
    await nav('settings','settings');
    const source = payload.state.values['demo.notebook'].find(row=>!row.past);
    expect(source, 'Missing sample hidden Notebook record.');
    payload.state.values['demo.notebook'].push({...source, id:'T90', truth:'Hidden fixture message 731', clues:[]});
    await importPayload(payload);
    await nav('extension',panelsPage);
    expect(!page().body.innerHTML.includes('Hidden fixture message 731'), 'Private text appeared in preview DOM.');
    expect(one('.nav-link[data-nav="notebook"]').outerHTML === navBefore, 'Private record changed sidebar badge or attributes.');
    const scrub = text => text.replace(/Saving changes…|Saved in this browser/g,'');
    expect(scrub(one('#page-content').innerText) === scrub(previewBefore), 'Private record changed visible response preview.');
  });
  await check('Bad settings file preserves current workspace', async () => {
    await nav('settings','settings');
    const before = await captureExport();
    const file = new (win().File)(['{bad'], 'broken.json', {type:'application/json'});
    await pickSettings(file);
    await pause(50);
    const after = await captureExport();
    expect(JSON.stringify(before.state.values) === JSON.stringify(after.state.values), 'Bad import replaced state.');
  });
  await check('Pending settings import cannot overwrite later reset', async () => {
    await nav('settings','settings');
    const payload = await captureExport();
    payload.state.values['addons.color'] = true;
    const text = JSON.stringify(payload);
    const file = new (win().File)([text], 'delayed.json', {type:'application/json'});
    let release;
    const proto = win().File.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto,'text');
    Object.defineProperty(proto, 'text', {configurable:true, value() {
      if (this.name === 'delayed.json') return new Promise(done=>{release=()=>done(text);});
      return win().Blob.prototype.text.call(this);
    }});
    try {
      await pickSettings(file);
      await ready(()=>release);
      await act('reset');
      await act('confirm-reset');
      release();
      await pause(100);
      const recovered = await captureFromSettings();
      expect(recovered.state.values['addons.color'] === false, 'Late read restored color preference after reset.');
    } finally {
      release?.();
      if (descriptor) Object.defineProperty(proto,'text',descriptor); else delete proto.text;
    }
  });
  await check('Save failure keeps draft exportable and leaves Save & Close open', async () => {
    await nav('settings','settings');
    await act('save');
    const originalState = await captureExport();
    const target = !originalState.state.values['addons.color'];
    // Apply quota failure only to the isolated frame's local test data.
    const proto = win().Storage.prototype, original = proto.setItem;
    proto.setItem = function() { throw new DOMException('Fixture quota reached','QuotaExceededError'); };
    try {
      await nav('preset','addons');
      await click(SWITCH.colors);
      await nav('settings','settings');
      await act('toolbar-more');
      await act('save-close');
      expect(page().body.dataset.view === 'settings' && one('dialog').open, 'Save & Close discarded unsaved editor.');
      const retained = await captureExport();
      expect(retained.state.values['addons.color'] === target, 'Draft unavailable for export.');
      expect(retained.state.lastSaved === originalState.state.lastSaved, 'Failed write advanced lastSaved timestamp.');
    } finally {
      proto.setItem = original;
      if (one('dialog').open) await act('close-modal');
    }
  });
  await check('Saved preference survives full browser frame reload', async () => {
    await nav('preset','addons');
    const target = one(SWITCH.colors).getAttribute('aria-checked') !== 'true';
    await click(SWITCH.colors);
    await act('save');
    expect(JSON.parse(localStorage.getItem(storageKey))?.values['addons.color'] === target, 'Wrong persistence key or value.');
    const oldDoc = page();
    win().location.reload();
    await ready(()=>page() !== oldDoc && page()?.querySelector('.nav-link'));
    const recovered = await captureFromSettings();
    expect(recovered.state.values['addons.color'] === target, 'Saved choice did not survive reload.');
  });
  if (!baseline) await check('Two entries join in Bonds, the Family Tree and Fame & Infamy, under the name picked', async () => {
    const names = () => all('.b-person h4').map(el=>el.textContent);
    await nav('extension','bonds');
    const before = names();
    await click('[data-action="bonds:join"]');
    await click('dialog [data-action="bonds:join-with"]');
    expect(names().length === before.length && all('dialog .j-result dd').length > 1, 'Joined before it was confirmed, or no numbers shown.');
    const [first, second] = all('dialog [name="join-name"]');
    second.click();
    await click('dialog [data-action="bonds:join-save"]');
    expect(names().length === before.length - 1 && names().includes(second.value) && !names().includes(first.value), 'Bonds shows: ' + names().join(', '));
    expect(all('.b-person .j-known').some(el=>el.textContent === 'Also ' + first.value), 'The other name is not shown.');
    await nav('extension','family');
    const members = all('svg [data-action="family:select"]').length;
    await click('[data-action="family:member-join"]');
    await click('dialog [data-action="family:member-join-with"]');
    await click('dialog [data-action="family:member-join-save"]');
    expect(all('svg [data-action="family:select"]').length === members - 1 && one('.ft-member-header .j-known').textContent.startsWith('Also '), 'Family entries did not join.');
    await nav('extension','reputation');
    await click('[data-action="reputation:audiences"]');
    const groups = all('dialog .rp-audience-card').length;
    await click('dialog [data-action="reputation:audience-edit"]');
    await click('dialog [data-action="reputation:audience-join"]');
    await click('dialog [data-action="reputation:audience-join-with"]');
    await click('dialog [data-action="reputation:audience-join-save"]');
    await click('[data-action="reputation:audiences"]');
    expect(all('dialog .rp-audience-card').length === groups - 1 && all('dialog .rp-audience-card .j-known').length === 1, 'Groups did not join.');
    await click('dialog [data-action="close-modal"]');
    return {first:first.value, second:second.value, members, groups};
  });
  await routes(390);
  await check('Bonds trackers have room for their words on a phone', async () => {
    await nav('extension','bonds');
    const share = el => el.getBoundingClientRect().width / el.parentElement.getBoundingClientRect().width;
    const meanings = all('.b-tracker > span').map(share);
    expect(meanings.length && meanings.every(part => part > .8), 'What a tracker measures is squeezed: ' + meanings.join(', '));
    await click('[data-action="bonds:trackers"]');
    const names = all('dialog .b-tracker-row [name="tracker-label"]').map(share);
    expect(names.length && names.every(part => part > .8), 'The name in the editor is squeezed: ' + names.join(', '));
    await click('dialog [data-action="close-modal"]');
    return {meanings:meanings.length, names:names.length};
  });
  // What did not fit on a phone (report 6): every part has to stand inside the screen, and inside its own frame.
  const inside = (el, holder) => { const a = el.getBoundingClientRect(), b = holder.getBoundingClientRect(); return a.left >= b.left - 1 && a.right <= b.right + 1; };
  const onScreen = el => { const box = el.getBoundingClientRect(); return box.left >= 0 && box.right <= win().innerWidth; };
  const linesOf = el => { const range = page().createRange(); range.selectNodeContents(el); return new Set([...range.getClientRects()].map(box => Math.round(box.top))).size; };
  for (const width of [390, 360]) if (!baseline) await check(width + 'px: nothing is cut off, squeezed or split', async () => {
    await resize(width, 844);
    // Opened anew, as on a phone: the Family Tree keeps the place it was left at.
    await act('save');
    const before = page();
    win().location.reload();
    await ready(() => page() !== before && page()?.querySelector('.nav-link'));
    await nav('extension','inventory');
    expect(all('.rp-inv-group').length && all('.rp-inv-group').every(card => inside(card, card.parentElement)), 'An item card sticks out of its panel.');
    await nav('extension','reputation');
    await click('.rp-audience-menu > summary');
    expect(onScreen(one('.rp-menu')), 'The "as seen by" list is cut off.');
    expect(page().documentElement.scrollWidth <= win().innerWidth, 'The open list makes the page slide sideways.');
    await click('.rp-audience-menu > summary');
    const word = one('.rp-title-value'), said = word.textContent; word.textContent = 'Appreciated';
    const fame = linesOf(word); word.textContent = said;
    expect(fame === 1, 'A title of Fame is split in the middle.');
    await nav('extension','bonds');
    expect(all('.b-titles strong').length === 9 && all('.b-titles strong').every(title => linesOf(title) === 1), 'A title of Bonds is split in the middle.');
    await nav('settings','settings');
    expect(all('.sys-list .setting-label').every(label => label.getBoundingClientRect().height < 60), 'The names of the systems are squeezed.');
    // The choices of "Open in the Background" need SillyTavern; their styles do not.
    const rig = page().createElement('div'); rig.className = 'panel sys-switch'; rig.style.width = (width - 34) + 'px';
    rig.innerHTML = '<div class="panel-body"><div class="dock-choices"><div class="dock-choice"><label>Size</label><input type="range"><output>140%</output><button class="btn btn-sm btn-ghost">Back to 100%</button></div></div></div>';
    one('#page-content').append(rig);
    const back = onScreen(rig.querySelector('button')); rig.remove();
    expect(back, '"Back to 100%" is off the screen.');
    await nav('extension','family');
    const tree = one('.fd-scroll-region'), you = one('.fd-node.is-root');
    expect(inside(you, tree), 'You are cut off in the Family Tree.');
    const row = all('.fd-node').filter(node => Math.abs(node.getBoundingClientRect().top - you.getBoundingClientRect().top) < 4).length;
    const seen = all('.fd-node').filter(node => { const a = node.getBoundingClientRect(), b = tree.getBoundingClientRect(); return node !== you && Math.abs(a.top - you.getBoundingClientRect().top) < 4 && a.left + 14 >= b.left && a.right - 14 <= b.right; }).length;
    expect(row < 2 || seen, 'Everyone beside you in the Family Tree starts out cut off.');
    await act('search');
    const place = one('.search-result .search-category');
    expect(place.nextElementSibling.getBoundingClientRect().top >= place.getBoundingClientRect().bottom - 1, 'The category runs into the description.');
    await click('dialog [data-action="close-modal"]');
    return {family:row, beside:seen};
  });
  if (!baseline) await check('320px: every page fits the narrowest phone, and a category keeps the menu open', async () => {
    await resize(320, 640);
    const scrolls = el => { for (let up = el.parentElement; up && up !== page().body; up = up.parentElement) if (/auto|scroll/.test(win().getComputedStyle(up).overflowX) && up.scrollWidth > up.clientWidth) return true; return false; };
    const wrong = [];
    for (const [group, pages] of Object.entries(routeGroups)) for (const route of pages) {
      await nav(group, route);
      const slide = page().documentElement.scrollWidth - win().innerWidth;
      if (slide > 0) wrong.push(route + ' slides ' + slide + 'px');
      const out = all('#page-content *').find(el => { const box = el.getBoundingClientRect(); return box.width > 2 && box.height > 2 && !el.closest('svg svg, svg g') && (box.right > 321 || box.left < -1) && !scrolls(el); });
      if (out) wrong.push(route + ': ' + out.tagName + '.' + out.className + ' is cut off');
    }
    expect(!wrong.length, wrong.join('; '));
    await openDrawer();
    await click('[data-category="extension"]');
    expect(page().querySelector('.navigation-shell.open'), 'Choosing a category closed the menu before a page could be chosen.');
    expect(all('.nav-link').length && all('.nav-link').every(onScreen), 'The pages of the menu are off the screen.');
    await click('.nav-link[data-nav="quests"]');
    expect(!page().querySelector('.navigation-shell.open'), 'Choosing a page left the menu open.');
    return {pages:Object.values(routeGroups).flat().length};
  });
  if (!baseline) await check('The connection map opens on the chosen couple on a phone', async () => {
    await resize(390, 844);
    await nav('extension','relationships');
    await click('[data-action="relationship:example"]');
    const map = one('.nr-map-scroll'), couple = all('.nr-map-person.is-involved');
    expect(couple.length === 2, 'No couple is chosen.');
    const middle = box => (box.left + box.right) / 2, box = map.getBoundingClientRect();
    expect(couple.every(person => { const at = middle(person.getBoundingClientRect()); return at > box.left + 24 && at < box.right - 24; }), 'One of the couple is off the screen.');
    const wider = map.scrollWidth > map.clientWidth + 1;
    expect(getComputedStyle(one('.nr-map-swipe')).display === (wider ? 'inline' : 'none'), 'The word on swiping does not fit the map.');
    return {wider};
  });
  await check('Narrow approved artwork stacks above heading', async () => {
    await nav('preset','preset');
    return artwork();
  });
  await check('Mobile drawer traps focus and Escape restores menu button', async () => {
    await openDrawer();
    expect(one('.main-shell').inert, 'Main workspace is interactive with drawer open.');
    const buttons = all('.navigation-shell button:not([disabled]),.navigation-shell a[href]');
    buttons.at(-1).focus();
    buttons.at(-1).dispatchEvent(new (win().KeyboardEvent)('keydown',{key:'Tab',bubbles:true,cancelable:true}));
    expect(page().activeElement === buttons[0], 'Focus did not wrap.');
    buttons[0].dispatchEvent(new (win().KeyboardEvent)('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    expect(!one('.main-shell').inert && page().activeElement.dataset.action === 'mobile-nav', 'Escape did not restore menu focus.');
  });
  if (!baseline) await check('Empty host-bridge fixture has no standalone sample story records', async () => {
    await resize(1440,900);
    window.radianceWorkspaceFor = source => source === win() ? {load:()=>null,save:()=>{},presetName:'Fixture'} : null;
    const oldDoc = page();
    frame.src = 'ui/index.html?host=1';
    await ready(()=>page() !== oldDoc && page()?.querySelector('.nav-link'));
    const fresh = await captureFromSettings();
    const fields = ['demo.notebook','questState.records','reputation.records','buildingLayout.locations','familyTree.bots','bodyState.armor','bodyState.trackers'];
    for (const field of fields) expect(fresh.state.values[field]?.length === 0, 'Standalone sample entered new host workspace: ' + field);
    await nav('extension',panelsPage);
    expect(!one('#page-content').innerText.includes('The archive keeper has been moving'), 'Standalone Notebook text entered host preview.');
    return fields;
  });
  if (!baseline) await check('A switch leaves the page around it as it is, and the messages stay up', async () => {
    await resize(1440,900);
    await nav('extension','world');
    const toggle = '[data-action="system:toggle"][data-system="world"]';
    const parts = ['.app-shell','.topbar','.page-heading'], toasts = one('#toasts');
    await click(toggle);
    const before = parts.map(one), said = toasts.lastElementChild;
    let taken = 0;
    const count = () => { taken++; };
    toasts.addEventListener('beforetoggle', count);
    await click(toggle);
    await pause(50);
    toasts.removeEventListener('beforetoggle', count);
    const anew = parts.filter((part, index) => one(part) !== before[index]);
    expect(!anew.length, 'Drawn anew: ' + anew.join(', '));
    expect(toasts.lastElementChild !== said && toasts.contains(said), 'The messages are not both there.');
    expect(!taken, 'The messages were taken down.');
  });
  if (!baseline) await check('A message made while a dialog is open comes up above it', async () => {
    await nav('extension','world');
    const toggle = '[data-action="system:toggle"][data-system="world"]', toasts = one('#toasts');
    let raised = 0;
    const count = event => { if (event.newState === 'open') raised++; };
    // One message is up already, so only the dialog is a reason to lift them again.
    await click(toggle);
    await act('search');
    await pause(50);
    toasts.addEventListener('beforetoggle', count);
    await click(toggle);
    await pause(50);
    toasts.removeEventListener('beforetoggle', count);
    const open = page().querySelector('#modal').open;
    page().querySelector('dialog[open] [data-action="close-modal"]').click();
    expect(open && raised === 1, 'Dialog open: ' + open + ', raised ' + raised + ' times.');
  });
  if (!baseline) await check('The menu of a phone leaves the page under it as it is', async () => {
    await resize(390,844);
    const content = one('#page-content');
    await act('mobile-nav');
    expect(one('.main-shell').hasAttribute('inert') && one('#page-content') === content, 'Drawn anew as the menu opened.');
    page().activeElement.dispatchEvent(new (win().KeyboardEvent)('keydown', {key:'Escape',bubbles:true,cancelable:true}));
    await pause(50);
    expect(!one('.main-shell').hasAttribute('inert') && one('#page-content') === content, 'Drawn anew as the menu closed.');
    await resize(1440,900);
  });
  if (!baseline) await check('A page drawn over another is what plain HTML would make of it', async () => {
    const { draw } = await import('./ui/draw.js');
    const pages = [
      '<main><p class="a">One</p><input name="n" value="1"><input type="checkbox" name="c"><select><option>x</option><option selected>y</option></select><textarea>old</textarea></main>',
      '<main><p class="a">Two</p><input name="n" value="1"><input type="checkbox" name="c"><select><option>x</option><option selected>y</option></select><textarea>new</textarea><input type="file"></main>',
      '<main><!-- note --><details open><summary>S</summary>text</details><input type="radio" name="r" checked><input type="radio" name="r"></main><svg viewBox="0 0 1 1"><path d="M0 0"/></svg>',
      '<main inert><details><summary>S</summary>text <b>bold</b></details><input type="radio" name="r"><input type="radio" name="r" checked></main>', ''];
    const fields = root => [...root.querySelectorAll('input, textarea, select')].map(field => field.value + '|' + field.checked).join();
    const root = document.createElement('div'), plain = document.createElement('div'), wrong = [];
    // One at a time in the page, or the radio buttons of both would be one group.
    for (const before of pages) for (const after of pages) {
      const step = pages.indexOf(before) + ' to ' + pages.indexOf(after);
      document.body.append(plain);
      plain.innerHTML = after;
      const wanted = fields(plain);
      plain.remove();
      document.body.append(root);
      draw(root, before);
      // What a reader does to a page, which its HTML does not know of.
      for (const field of root.querySelectorAll('input, textarea, select')) {
        if (field.type === 'checkbox' || field.type === 'radio') field.checked = !field.checked;
        else if (field.type !== 'file') field.value = field.tagName === 'SELECT' ? 'x' : 'typed';
      }
      for (const fold of root.querySelectorAll('details')) fold.open = !fold.open;
      const file = root.querySelector('[type=file]');
      root.querySelector('input')?.focus();
      draw(root, after);
      if (root.innerHTML !== plain.innerHTML) wrong.push(step + ': ' + root.innerHTML);
      if (fields(root) !== wanted) wrong.push(step + ': ' + fields(root) + ' for ' + wanted);
      if (root.contains(document.activeElement)) wrong.push(step + ': the focus stayed');
      if (file?.isConnected) wrong.push(step + ': the file field stayed');
      root.remove();
    }
    expect(!wrong.length, wrong.join('; '));
  });
  if (!baseline) await check('Gold has the colour it takes under the pointer beneath its gradient', async () => {
    await nav('extension','quests');
    const under = selector => win().getComputedStyle(one(selector)).backgroundColor;
    expect(under('.btn-primary') === 'rgb(255, 240, 198)' && under('.rail-home') === 'rgb(255, 242, 207)', under('.btn-primary') + ' and ' + under('.rail-home'));
  });
  if (!baseline) await check('Quick access opens the workspace on the page it names, and ignores an unknown one', async () => {
    window.radianceWorkspaceFor = source => source === win() ? {load:()=>null,save:()=>{},presetName:'Fixture'} : null;
    let oldDoc = page();
    frame.src = 'ui/index.html?host=1&page=rivals';
    await ready(()=>page() !== oldDoc && page()?.querySelector('.nav-link'));
    const opened = one('.channel-name')?.textContent;
    expect(opened === 'Rivals', 'Opened on ' + opened + ' instead of Rivals.');
    oldDoc = page();
    frame.src = 'ui/index.html?host=1&page=nowhere';
    await ready(()=>page() !== oldDoc && page()?.querySelector('.nav-link'));
    const fallback = one('.channel-name')?.textContent;
    expect(fallback && fallback !== 'nowhere', 'Unknown page was opened.');
    return [opened, fallback];
  });
  if (!baseline) await check('Hidden blocks of a reply stay unread while it streams in and when it was cut off', async () => {
    const { attachReplyVeil } = await import('./ui/reply-veil.js');
    const area = document.createElement('div'), messages = [];
    document.body.append(area);
    let hook;
    const stop = attachReplyVeil({ getContext: () => ({ chat: messages }), purifier: { addHook: (name, fn) => { hook = fn; } }, chatArea: area });
    const show = async (mes, html, user = false) => {
      messages[0] = { mes };
      area.innerHTML = '<div class="mes" mesid="0" is_user="' + user + '"><div class="mes_text"></div></div>';
      area.querySelector('.mes_text').innerHTML = html;
      await null;
      return area.querySelector('.mes_text').innerHTML;
    };
    const block = '\n<Notebook_Update>\nTruth+: T1 she did it\n</Notebook_Update>\n<World_Update>\nLoc: the h';
    const shown = '<p><q>Hello.</q></p>\n<p>&lt;!--<br>\nTruth+: T1 she did it<br>\nLoc: the h</p><p>more</p>';
    expect((await show('"Hello."\n\n<!--' + block, shown)).trim() === '<p><q>Hello.</q></p>', 'An open block was shown: ' + area.innerHTML);
    // Faded in word by word, the mark is spread over several elements.
    expect((await show('Hi. <!--' + block, '<p><span>Hi.</span><span>&lt;</span><span>!</span><span>-</span><span>-</span><span>Truth</span></p>')) === '<p><span>Hi.</span></p>', 'A faded-in block was shown: ' + area.innerHTML);
    // Story after an open comment, a code sample and the player's own words stay.
    for (const [mes, html, user] of [['<!--' + block + '\n</World_Update>\nShe smiles.', '<p>&lt;!--She smiles.</p>'], ['`<!--`', '<p><code>&lt;!--</code></p>'], ['<!-- <A>', '<p>&lt;!-- x</p>', true], ['Done.<!--x-->', '<p>Done.</p>']])
      expect((await show(mes, html, user)) === html, 'Shown text was changed: ' + area.innerHTML);
    // Outside a comment, only the update blocks lose their lines.
    const node = (tag, text) => { const item = document.createElement(tag); item.textContent = text; hook(item, { tagName: tag }, { MESSAGE_SANITIZE: true }); return item.textContent; };
    expect(node('notebook_update', 'Truth+: T1 x') === '' && node('em', 'word') === 'word' && node('world_update', '[["a"]]') !== '', 'The wrong element was emptied.');
    stop();
    expect((await show('<!--' + block, shown)) === shown && node('notebook_update', 'x') === 'x', 'It still ran after it was switched off.');
    area.remove();
  });
  await check('Browser did not throw an uncaught app error', () => expect(!errors.length, errors.join('; ')));
}
async function captureFromSettings() { await nav('settings','settings'); return captureExport(); }
try { await run(); } catch (error) { checks.push({name:'Harness completion',pass:false,error:String(error.message || error)}); }
const report = {variant, completedAt:new Date().toISOString(), browser:navigator.userAgent, widths:[1440,390], checks};
const count = checks.filter(result=>result.pass).length;
document.querySelector('#status').textContent = count + ' of ' + checks.length + ' checks passed (' + variant + ').';
document.querySelector('#output').textContent = checks.filter(result=>!result.pass).map(result=>result.name + ' — ' + result.error).join('\n');
const saved = await fetch('result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)});
if (!saved.ok) document.querySelector('#status').textContent += ' Report write failed.';
