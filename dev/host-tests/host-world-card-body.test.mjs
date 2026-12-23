// The World State pop-up's Body State tab, laid out as the author sketched it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderWorldCard } from '../extension/host-world-card.js';
import { handleBodyAction } from '../extension/ui/body-state.js';

test('The pop-up Body State tab: armour and gear, the body map with its status and key, trackers as rings and the injury history', () => {
  const values = { 'bodyState.enabled': true, 'bodyState.regions': [{ id: 'right_arm', severity: 'light', conditions: ['bleeding'], note: 'scraped palm', treatment: 'Wrapped in a cloth' }], 'bodyState.organs': [],
    'bodyState.trackers': [{ id: 'blood', label: 'Blood', value: 4000, max: 5000, unit: 'mL', color: '#E77D87' }, { id: 'mana', label: 'Mana', value: 25, max: 100, unit: '', color: '#A99AEF' }, { id: 'focus', label: 'Focus', value: 0, max: 10, unit: '', color: '#9CC5FF' }],
    'bodyState.armor': [{ id: 'a1', name: 'Leather bracer', slot: 'left_arm', condition: 50, max: 100, notes: '' }],
    lastUpdate: { at: 7, index: 6 }, bodyTracking: true,
    bodyHistory: [{ at: 3, kind: 'regions', id: 'right_arm', from: null, severity: 'injured', conditions: ['bleeding'], note: 'Cut on the palm' }, { at: 7, kind: 'regions', id: 'right_arm', from: 'injured', severity: 'light', conditions: ['bleeding'], note: 'scraped palm' }, { at: 7, kind: 'regions', id: 'nose', from: null, severity: 'light', conditions: [] }] };
  const scene = { blocks: [{ id: 'world' }, { id: 'body' }] };
  const view = { scene: {}, cast: [], items: [], player: { outfit: 'Grey track suit', hands: 'A bag', condition: 'Tired, scraped palm', position: 'At the gate' } };
  const html = renderWorldCard({ view }, { tab: 'body', scene, values });
  assert.match(html, /class="rw-body-hud rw-body-live"><div class="bs-live">/);
  // The columns in the sketch's order: gear, then the body with its status, then the rings over the history.
  const order = ['bs-live-gear', 'bs-live-body', 'bs-live-status', 'bs-live-rings', 'bs-live-history'].map(name => html.indexOf(`bs-live-card ${name}`));
  assert.ok(order.every(at => at > 0) && order.every((at, i) => !i || at > order[i - 1]), String(order));
  // Armour by body area, and what the World State says you wear and hold.
  assert.match(html, /Leather bracer/);
  assert.match(html, /data-equipment-zone="head"[^>]*><h4>Head<\/h4><p class="bs-live-none">None<\/p>/);
  assert.match(html, /<dt>Wearing<\/dt><dd>Grey track suit<\/dd>/);
  assert.match(html, /<dt>In hands<\/dt><dd>A bag<\/dd>/);
  assert.doesNotMatch(html, /At the gate/);
  // The body map, its status, the part shown and the colour key with how many parts are at each level.
  assert.match(html, /<svg class="bd-anatomy"/);
  assert.match(html, /data-focus-key="part:regions:right_arm"/);
  assert.match(html, /bs-overall-status has-injuries">1 part hurt</);
  assert.match(html, /<span>Condition<\/span>Tired, scraped palm/);
  assert.match(html, /Selected part[\s\S]*?<strong>Right arm<\/strong>/);
  assert.match(html, /Wrapped in a cloth/);
  // The Key, as on the Body State page: the colour scale and every condition icon, under the status.
  assert.match(html, /<\/section><section class="bs-key" aria-label="Map key">/);
  assert.match(html, /bs-scale-labels[^>]*><span>Healthy<\/span>/);
  for (const name of ['Bleeding', 'Fracture', 'Infection', 'Bandaged', 'Healing', 'Burn', 'Treated']) assert.match(html, new RegExp(`bs-icon-key[\\s\\S]*?<\\/svg>${name}<`));
  // The parts hurt now name their conditions.
  assert.match(html, /class="bs-live-now"[\s\S]*?bs-condition-tag bs-condition-bleeding"><svg[\s\S]*?<\/svg>Bleeding</);
  // The trackers as rings, with their share filled and the amount under the name.
  assert.match(html, /class="bs-ring" style="--resource-color:#E77D87"[\s\S]*?80<small>%<\/small>[\s\S]*?<span>Blood<\/span><\/span><small class="bs-ring-amount">4,000 \/ 5,000 mL<\/small>/);
  assert.match(html, /25<small>%<\/small>[\s\S]*?<span>Mana<\/span><\/span>\s*<\/button>/);
  assert.match(html, /class="bs-ring is-empty"[^>]*data-id="focus"/);
  // The injury history: what hurts now, then what the story reported, newest first; an unknown part is left out.
  assert.match(html, /Injury history<\/span><\/h3><span class="bs-live-count">2 reports</);
  assert.match(html, /class="bs-live-now"[^>]*data-id="right_arm"/);
  const newest = html.indexOf('Message 7'), oldest = html.indexOf('Message 3');
  assert.ok(newest > 0 && oldest > newest);
  assert.match(html, /bs-history-item is-better"[^>]*data-focus-key="past:7:regions:right_arm"[\s\S]*?bs-history-from">Injured</);
  // Each report says which conditions began, ended and stayed.
  const cared = renderWorldCard({ view }, { tab: 'body', scene, values: { ...values, bodyHistory: [{ at: 4, kind: 'regions', id: 'right_arm', from: 'injured', was: ['bleeding', 'fracture'], severity: 'injured', conditions: ['fracture', 'bandaged'], note: '' }] } });
  assert.match(cared, /bs-history-item is-better"[\s\S]*?is-new"><svg[\s\S]*?<span>Bandaged<\/span><em>new<\/em>[\s\S]*?is-ended"><svg[\s\S]*?<span>Bleeding stopped<\/span>[\s\S]*?is-kept"><svg[\s\S]*?<span>Fracture<\/span>/);
  assert.doesNotMatch(cared, /bs-history-from">Injured</, 'the level did not change, so no arrow');
  assert.doesNotMatch(html, /nose/i);
  assert.match(html, /the last change was in message 7/);
  // The tab counts the parts that are hurt.
  assert.match(html, /<span>Body State<\/span><span class="rp-tab-count" aria-label="1 part hurt">1<\/span>/);
  // Choosing the organs layer, or a part, redraws in place.
  assert.match(html, /data-action="body:layer" data-layer="organs" data-focus-key="layer:organs"/);
  handleBodyAction('body:layer', { dataset: { layer: 'organs' } }, { state: { nativeMode: true, values }, render() {} });
  const organs = renderWorldCard({ view }, { tab: 'body', scene, values });
  assert.match(organs, /class="bd-diagram is-compact" data-layer="organs"/);
  assert.match(organs, /Select an organ to see its state/);
  handleBodyAction('body:layer', { dataset: { layer: 'bones' } }, { state: { nativeMode: true, values }, render() {} });
  // With the World State's player switched off, nothing of it is shown.
  const hidden = renderWorldCard({ view, off: ['player'] }, { tab: 'body', scene, values });
  assert.doesNotMatch(hidden, /Grey track suit|Tired, scraped palm/);
  assert.match(hidden, /Only gear that protects you is listed/);
  // Nothing reported yet, and the story not tracking the body.
  const quiet = renderWorldCard({ view }, { tab: 'body', scene, values: { ...values, bodyHistory: [], bodyTracking: false, lastUpdate: null } });
  assert.match(quiet, /The story is not keeping track of your body in this chat/);
  assert.match(quiet, /From this chat’s story so far\. Edit anything/);
  // While the World State is paused, it says nothing about you here.
  const paused = renderWorldCard({ view, tracking: true, parts: { world: false } }, { tab: 'body', scene, values });
  assert.doesNotMatch(paused, /Grey track suit|Tired, scraped palm/);
  // Nothing hurt now: the part the story reported on last is the one shown.
  const healed = renderWorldCard({ view }, { tab: 'body', scene, values: { ...values, 'bodyState.regions': [{ id: 'right_arm', severity: 'healthy', conditions: [], note: '' }], bodyHistory: [{ at: 3, kind: 'regions', id: 'right_arm', from: null, severity: 'injured', conditions: [], note: '' }, { at: 5, kind: 'regions', id: 'thorax', from: 'light', severity: 'healthy', conditions: [], note: '' }] } });
  assert.match(healed, /Selected part[\s\S]*?<strong>Thorax<\/strong>/);
  // Part of the body assessed and none of it hurt: partly assessed, not healthy.
  const partly = renderWorldCard({ view }, { tab: 'body', scene, values: { ...values, 'bodyState.regions': [{ id: 'head', severity: 'healthy', conditions: [], note: '' }] } });
  assert.match(partly, /bs-overall-status ">Partly assessed</);
  // Switched off, there is no map.
  assert.doesNotMatch(renderWorldCard({ view: {} }, { tab: 'body', scene, values: { 'bodyState.enabled': false } }), /bd-anatomy/);
});

test('The pop-up Bonds tab shows who is in the scene with their mood and meters, and everyone on request', () => {
  const fields = [{ id: 'affection', label: 'Affection', type: 'meter', max: 100 }, { id: 'trust', label: 'Trust', type: 'meter', max: 100 }, { id: 'stance', label: 'Stance', type: 'text' }];
  const bonds = { tracking: true, view: { fields, people: [{ name: 'Kadomon', values: { affection: 20, trust: 27 } }, { name: 'Emilia', values: { affection: 40, trust: 30, stance: 'Warming up' }, log: [{ at: 3, kind: 'change', field: 'Affection', applied: 1, reason: 'He got hurt saving the fruit' }] }] } };
  const data = { view: { scene: {}, items: [], cast: [{ name: 'Emilia the half-elf', present: true, mood: 'Concerned' }, { name: 'Left Gate Guard', present: true }, { name: 'Kadomon', present: false, mood: 'Gruff' }] } };
  const scene = { blocks: [{ id: 'world' }, { id: 'bonds' }] };
  const html = renderWorldCard(data, { tab: 'bonds', scene, bonds });
  // A bar with who is shown and Edit, as in Megumin's bond tracker.
  assert.match(html, /<div class="rp-bonds-bar">[^]*?<button type="button" class="selected" data-rp-bonds="here"[^>]*aria-pressed="true">In this scene <b>2<\/b><\/button><button type="button" class="" data-rp-bonds="all"[^>]*>All characters <b>3<\/b><\/button>[^]*?data-nav="bonds">[^]*?Edit<\/button>/);
  // One row per person here: the mood from the scene and the text fields on the left, the meters in a grid.
  assert.match(html, /<article class="rp-bond-row"><div class="rp-bond-side">[^]*?<h3>Emilia<\/h3><\/header><dl class="rp-bond-words"><div><dt>Mood<\/dt><dd>Concerned<\/dd><\/div><div><dt>Stance<\/dt><dd>Warming up<\/dd><\/div><\/dl><\/div>/);
  assert.match(html, /<div class="rp-bond-grid"><div class="rp-bond-meter"><span>Affection<\/span><strong>40<small>\/100<\/small><\/strong>/);
  assert.match(html, /Message 3 · Affection \+1[^]*?He got hurt saving the fruit/);
  assert.doesNotMatch(html, /<h3>Kadomon<\/h3>/);
  assert.match(html, /1 more person is not in this scene\. <button type="button" class="rp-link" data-rp-bonds="all"/);
  // Someone here with no bond yet stands at the starting values.
  assert.match(html, /<h3>Left Gate Guard<\/h3>[^]*?<strong>0<small>\/100[^]*?Starting values\. Nothing has changed how they feel about you yet\./);
  assert.match(html, /Bonds<\/span><span class="rp-tab-count" aria-label="2 people here, and how they feel about you">2</);
  // Someone who left is kept in the full list once they have an opinion of you, which is shown.
  const met = { view: { scene: {}, items: [], cast: [{ name: 'Emilia', present: true, opinion: 'A kind stranger' }, { name: 'Ram', present: false, opinion: 'A late riser' }, { name: 'Passer-by', present: false }] } };
  const metHtml = renderWorldCard(met, { tab: 'bonds', scene, bonds, bondsAll: true });
  assert.match(metHtml, /<h3>Emilia<\/h3>[^]*?<dt>Sees you as<\/dt><dd>A kind stranger<\/dd>/);
  assert.match(metHtml, /<h3>Ram<\/h3><\/header><span class="rp-character-tag is-away">Not here<\/span>/);
  assert.doesNotMatch(metHtml, /Passer-by/);
  assert.doesNotMatch(renderWorldCard({ ...met, off: ['opinion'] }, { tab: 'bonds', scene, bonds, bondsAll: true }), /Sees you as/);
  // Everyone: the people here first, the rest marked not here, with their mood from where they went.
  const all = renderWorldCard(data, { tab: 'bonds', scene, bonds, bondsAll: true });
  assert.match(all, /<h3>Emilia<\/h3><\/header><span class="rp-character-tag">In the scene<\/span>[^]*?<h3>Kadomon<\/h3><\/header><span class="rp-character-tag is-away">Not here<\/span><dl class="rp-bond-words"><div><dt>Mood<\/dt><dd>Gruff<\/dd>/);
  assert.doesNotMatch(all, /more person is not in this scene/);
  // A field with no usable maximum is read out of 100; a change with no message number leaves it out.
  const odd = { tracking: true, view: { fields: [{ id: 'affection', label: 'Affection', type: 'meter', max: 0 }], people: [{ name: 'Emilia', values: { affection: 40 }, log: [{ kind: 'change', field: 'Affection', applied: 2 }] }] } };
  const oddHtml = renderWorldCard(data, { tab: 'bonds', scene, bonds: odd });
  assert.match(oddHtml, /<small>\/100<\/small><\/strong>[^]*?width:\d+%/);
  assert.doesNotMatch(oddHtml, /NaN|Infinity|undefined/);
  assert.match(oddHtml, /<p class="rp-bond-last"><strong>Affection \+2<\/strong>/);
  // Moods switched off are not shown.
  assert.doesNotMatch(renderWorldCard({ ...data, off: ['feelings'] }, { tab: 'bonds', scene, bonds }), /<dt>Mood<\/dt>/);
  // Nobody else here.
  const empty = renderWorldCard({ view: { ...data.view, cast: [] } }, { tab: 'bonds', scene, bonds });
  assert.match(empty, /Nobody else is in this scene/);
  assert.match(empty, /2 more people are not in this scene/);
  assert.doesNotMatch(empty, /Bonds<\/span><span class="rp-tab-count/);
});

test('The pop-up World State tab is the workspace reply panel, with the place, a running clock and the scene', async () => {
  const { tickLiveClocks } = await import('../extension/ui/live-panels.js');
  const since = Date.UTC(2026, 11, 10, 12, 0);
  const data = { user: 'Subaru', off: ['weather'], view: {
    scene: { location: 'Noble District', date: 'Day 2', clock: '14:05', weather: 'Rain', season: 'Late autumn', mood: 'Hushed', arc: 'setup', pace: 'building' },
    clock: { running: true, clock: '14:05', date: 'Day 2', base: '14:00', baseDate: 'Day 2', since },
    player: { outfit: 'Track suit', hands: 'Phone' }, threads: ['Find the insignia'], items: [],
    cast: [{ name: 'Emilia', present: true, mood: 'Wary', agenda: 'Find the thief' }, { name: 'Kadomon', present: false, note: 'At his stall', opinion: 'Grumpy' }] } };
  const html = renderWorldCard(data, { tab: 'world', scene: { blocks: [{ id: 'world' }, { id: 'inventory' }] }, values: {} });
  assert.match(html, /class="rp-master is-open rp-live"/);
  // The scene in a row of boxes: the time large and running, the date with its season, the place.
  assert.match(html, /<div class="rp-scene-box is-time is-live"><span class="rp-scene-label">[^]*?Time<span class="rp-live-dot"[^>]*><\/span><\/span><strong data-rp-clock data-base="14:00" data-date="Day 2" data-since="\d+">14:05<\/strong><\/div>/);
  assert.match(html, /<div class="rp-scene-box is-date" title="Day 2">[^]*?<strong>Day 2<\/strong><small>[^]*?Late autumn<\/small><\/div>/, 'a day count alone is shown as written');
  // A full date in Day, Month and Year, and a missing year marked.
  const dated = date => renderWorldCard({ ...data, view: { ...data.view, scene: { ...data.view.scene, date } } }, { tab: 'world', scene: { blocks: [{ id: 'world' }] }, values: {} });
  assert.match(dated('Monday, 1 May, Year 417'), /<div class="rp-date-parts"><div><small>Day<\/small><strong>1<\/strong><\/div><div><small>Month<\/small><strong>May<\/strong><\/div><div><small>Year<\/small><strong>417<\/strong><\/div><\/div><small>Monday<\/small>/);
  assert.match(dated('May 1'), /<small>Year<\/small><strong class="is-unset">—<\/strong>/);
  // The atmosphere is labelled.
  assert.match(html, /<div class="rp-scene-mood"><span class="rp-scene-label">[^]*?Atmosphere<\/span><p>Hushed<\/p><\/div>/);
  assert.match(html, /<div class="rp-scene-box is-place">[^]*?<strong>Noble District<\/strong><\/div>/);
  assert.doesNotMatch(html, /Rain|is-weather/, 'a part switched off is not shown');
  // You first, then the people here, three to a row: the mood under the name, More hidden until a detail is cut.
  assert.match(html, /<div class="rp-character-grid is-compact"><article class="rp-character rp-you is-compact" data-rp-person="you:Subaru">[^]*?<h3>Subaru<\/h3><span class="rp-character-mood">You<\/span>[^]*?<dt>Outfit<\/dt><dd>Track suit<\/dd>[^]*?<\/article><article class="rp-character is-compact" data-rp-person="Emilia">/);
  assert.match(html, /<h3>Emilia<\/h3><span class="rp-character-mood" title="Wary">Wary<\/span><\/div><button type="button" class="rp-character-more" data-rp-more [^>]*aria-expanded="false"[^>]*hidden>/);
  assert.match(html, /1 character and you/);
  // Off screen, the open threads and the sealed seeds fold away, closed until opened.
  assert.match(html, /<details class="rp-drawer" data-rp-fold="away"><summary data-focus-key="fold:away">[^]*?Off screen<\/span><span class="rp-drawer-count">1 person<\/span>[^]*?<li><strong>Kadomon<\/strong><span>At his stall<\/span><small>Opinion of you: Grumpy<\/small><\/li>/);
  assert.match(html, /data-rp-fold="threads">[^]*?Unresolved threads<\/span><span class="rp-drawer-count">1 thread<\/span>[^]*?<li>Find the insignia<\/li>/);
  assert.match(html, /data-rp-fold="seeds">[^]*?Planted seeds<\/span><span class="rp-drawer-count">Sealed<\/span>/);
  assert.doesNotMatch(html, /data-rp-fold="[a-z]+" open/);
  // The arc and scene phases along the bottom, after everything else.
  assert.match(html, /<div class="rp-phase-dock"><div class="w-phases">[^]*?Arc phase[^]*?Scene phase[^]*?<\/div><\/div><\/div><\/section>/);
  assert.match(html, /World State<\/span><span class="rp-tab-count" aria-label="1 person in the scene">1</);
  // A fold you opened stays open on the next draw.
  assert.match(renderWorldCard(data, { tab: 'world', scene: { blocks: [{ id: 'world' }] }, values: {}, folds: { threads: true } }), /data-rp-fold="threads" open>/);
  // Seeds switched off: no seeds fold.
  assert.doesNotMatch(renderWorldCard(data, { tab: 'world', scene: { blocks: [{ id: 'world' }] }, values: { 'seeds.enabled': false } }), /data-rp-fold="seeds"/);
  // Between redraws the clock moves on with real time.
  const nodes = { clock: { dataset: { since: String(since), base: '14:00', date: 'Day 2' }, textContent: '14:05' }, date: { textContent: 'Day 2' } };
  const root = { querySelector: selector => selector === '[data-rp-clock]' ? nodes.clock : selector === '[data-rp-date]' ? nodes.date : null };
  tickLiveClocks(root, since + 9 * 60000 + 30000);
  assert.equal(nodes.clock.textContent, '14:09');
  // Paused tracking says so instead of showing an old scene.
  assert.match(renderWorldCard({ ...data, tracking: false }, { tab: 'world', values: {} }), /World State tracking is paused/);
});

test('The pop-up keeps bonds honest about who is here, and waits quietly for an empty scene', async () => {
  const { bondsHere } = await import('../extension/host-world-card.js');
  const people = [{ name: 'Emilia', values: {} }, { name: 'Felt', values: {} }, { name: 'Kadomon', values: {} }, { name: 'Archive Keeper', values: {} }];
  const bonds = { tracking: true, view: { fields: [{ id: 'trust', label: 'Trust', type: 'meter', max: 100 }], people } };
  const cast = [{ name: "Emilia's father", present: true }, { name: "Felt's grandfather Rom", present: true }, { name: 'Kadomon the fruit vendor', present: true }, { name: 'the archive keeper', present: true }];
  const split = bondsHere(bonds, { view: { cast } });
  assert.deepEqual(split.here.map(person => person.name), ['Kadomon', 'Archive Keeper']);
  // The others have no bond yet: they stand at the starting values.
  assert.deepEqual(split.starting.map(person => person.name), ["Emilia's father", "Felt's grandfather Rom"]);
  // With the people in the scene switched off, nobody is placed and nobody is marked here.
  const off = bondsHere(bonds, { off: ['cast'], view: { cast } });
  assert.equal(off.known, false);
  const html = renderWorldCard({ off: ['cast'], view: { cast } }, { tab: 'bonds', scene: { blocks: [{ id: 'bonds' }] }, bonds });
  assert.doesNotMatch(html, /In the scene|Not here|not in this scene|Also here|data-rp-bonds/);
  assert.equal((html.match(/class="rp-bond-row"/g) || []).length, 4);
  // A fresh chat says nothing is recorded yet, instead of empty phase bars.
  const fresh = renderWorldCard({ view: {} }, { tab: 'world', scene: { blocks: [{ id: 'world' }] }, values: {} });
  assert.match(fresh, /Nothing is recorded yet/);
  assert.doesNotMatch(fresh, /Arc phase/);
  // An empty custom text block waits like a missing one.
  const diary = renderWorldCard({ view: {} }, { tab: 'diary', scene: { blocks: [{ id: 'diary', custom: true, label: 'Diary', tag: 'Diary', kind: 'text' }], panels: { custom: { diary: { at: 3, rows: null, text: '  ' } } } } });
  assert.match(diary, /The last story reply has no Diary yet/);
});

test('The pop-up Inventory tab: the latest reply\'s changes, hands and money in boxes, belongings by where they are kept', () => {
  const scene = { blocks: [{ id: 'world' }, { id: 'inventory' }, { id: 'chatter' }] };
  const view = { scene: {}, cast: [{ name: 'Emilia', present: true, mood: 'Worried' }], player: { hands: 'A torch' },
    items: [{ name: 'Smartphone', qty: 1, note: 'Track suit pocket' }, { name: 'Cup noodles', qty: 3, note: 'Convenience store bag' }, { name: 'Corn potage', qty: 1, note: 'convenience store bag' }, { name: 'Apple <b>', qty: 2, note: '' }],
    wealth: [{ currency: 'copper', amount: 12 }] };
  const changes = { at: 6, items: [{ name: 'Corn potage', from: 0, to: 1 }, { name: 'Cup noodles', from: 4, to: 3 }, { name: 'Bread', from: 1, to: 0 }], money: [{ currency: 'copper', from: 13, to: 12 }] };
  const html = renderWorldCard({ view, currencies: ['silver', 'copper'], changes }, { tab: 'inventory', scene });
  assert.match(html, /rp-inv-changes[\s\S]*?<li class="is-gain"><span>Corn potage<\/span><b>new<\/b>[\s\S]*?<li class="is-loss"><span>Cup noodles<\/span><b>−1<\/b>[\s\S]*?<span>Bread<\/span><b>gone<\/b>[\s\S]*?<span>Copper<\/span><b>−1<\/b>/);
  assert.match(html, /is-hands"><span class="rp-scene-label">[\s\S]*?In your hands<\/span><strong>A torch<\/strong>/);
  assert.match(html, /rp-scene-box is-coin is-empty"><span class="rp-scene-label">[\s\S]*?silver<\/span><strong title="0 silver">0<\/strong>/);
  // One card per place, the bag's items together whatever their case, and loose items last.
  const titles = [...html.matchAll(/rp-inv-group"><header>[\s\S]*?<h3>([^<]+)<\/h3>/g)].map(match => match[1]);
  assert.deepEqual(titles, ['Track suit pocket', 'Convenience store bag', 'Carried']);
  assert.match(html, /<li class="is-loss"><span>Cup noodles<\/span><b>×3<\/b><em[^>]*>−1<\/em><\/li><li class="is-gain"><span>Corn potage<\/span><em[^>]*>new<\/em><\/li>/);
  assert.match(html, /Apple &lt;b&gt;/);
  // The count matches the tab's: kinds of items, not the stacks added up.
  assert.match(html, /4 items in 3 places/);
  assert.match(html, /style="--rp-boxes: 4"/);
  // Hands switched off, or the World State paused: no hands box.
  assert.doesNotMatch(renderWorldCard({ view, off: ['hands'] }, { tab: 'inventory', scene }), /In your hands/);
  assert.doesNotMatch(renderWorldCard({ view, parts: { world: false, inventory: true } }, { tab: 'inventory', scene }), /In your hands/);
  // Character thoughts: each thinker with their mood, three to a row.
  const thoughts = renderWorldCard({ view }, { tab: 'chatter', scene: { ...scene, panels: { chatter: [{ name: 'Emilia', text: 'He is hiding something.' }, { name: 'Puck', text: 'Interesting boy.' }] } } });
  assert.match(thoughts, /rp-thought-grid is-live[\s\S]*?<h3>Emilia<\/h3><span class="rp-thought-mood">Worried<\/span><\/div><\/header><blockquote>He is hiding something\.<\/blockquote>/);
  assert.match(thoughts, /<h3>Puck<\/h3><\/div>/);
  assert.doesNotMatch(renderWorldCard({ view, off: ['feelings'] }, { tab: 'chatter', scene: { ...scene, panels: { chatter: [{ name: 'Emilia', text: 'Hm.' }] } } }), /Worried/);
  // Matched as Bonds matches names: "Emilia" is "Emilia the half-elf".
  const longer = { ...view, cast: [{ name: 'Emilia the half-elf', present: true, mood: 'Curious' }] };
  assert.match(renderWorldCard({ view: longer }, { tab: 'chatter', scene: { ...scene, panels: { chatter: [{ name: 'Emilia', text: 'Hm.' }] } } }), /<h3>Emilia<\/h3><span class="rp-thought-mood">Curious</);
  assert.doesNotMatch(renderWorldCard({ view: longer, parts: { world: false } }, { tab: 'chatter', scene: { ...scene, panels: { chatter: [{ name: 'Emilia', text: 'Hm.' }] } } }), /Curious/);
});

test('The pop-up World State tab: the date in parts, a free-worded phase with no bar, and no head count with the cast switched off', () => {
  const scene = { blocks: [{ id: 'world' }] };
  const view = { scene: { date: 'Monday, 3rd of Frostmoon, Year 417', clock: '18:45', arc: 'Crisis', pace: 'a slow burn' }, items: [], player: { outfit: 'Grey tracksuit' }, cast: [{ name: 'Emilia', present: true, mood: 'Calm, attentive and quietly amused by the whole commotion' }] };
  const html = renderWorldCard({ view, user: 'Subaru' }, { tab: 'world', scene });
  assert.match(html, /<div class="rp-date-parts"><div><small>Day<\/small><strong>3<\/strong><\/div><div><small>Month<\/small><strong>Frostmoon<\/strong><\/div><div><small>Year<\/small><strong>417<\/strong><\/div><\/div><small>Monday<\/small>/);
  // A phase from the list lights its step; one in the story's own words shows no bar.
  assert.match(html, /Arc phase<\/span><strong>Crisis<\/strong><div class="w-phase-bar" role="img" aria-label="Arc phase: step 4 of 5, Crisis">/);
  assert.match(html, /Scene phase<\/span><strong>a slow burn<\/strong><\/div>/);
  // A mood can be cut short, so the card carries its More button for the window to show.
  assert.match(html, /<span class="rp-character-mood" title="Calm, attentive[^"]*">[^<]*<\/span><\/div><button type="button" class="rp-character-more" data-rp-more/);
  assert.match(html, /1 character and you/);
  assert.match(html, /title="World State: 1 person in the scene"/);
  const castOff = renderWorldCard({ view, user: 'Subaru', off: ['cast'] }, { tab: 'world', scene });
  assert.doesNotMatch(castOff, /characters? and you|0 characters/);
  assert.match(castOff, /<h3>Subaru<\/h3>/);
});
