import assert from 'node:assert/strict';
import test from 'node:test';
import {harness} from './shell-fixture.mjs';
import {freshState,STORAGE_KEY,EXPORT_FORMAT} from '../extension/ui/workspace-state.js';

test('Every route renders with its public heading; a retired route returns to the release',()=>{
  const h=harness();
  assert.equal(h.test.tabs.length,18);
  for(const page of h.test.tabs){h.test.navigate(page.id);assert.ok(h.elements.get('app').innerHTML.includes('aria-current="page"'));}
  h.test.navigate('style');assert.equal(h.test.state.activeTab,'preset');
  h.test.navigate('preview');assert.equal(h.test.state.activeTab,'preset');
  h.test.navigate('lorebooks');assert.equal(h.test.state.activeTab,'preset');
  assert.ok(!h.test.searchResults('thinking cap').includes('search-go'));
});
test('Hidden Notebook changes do not change navigation',()=>{
  const h=harness();h.test.navigate('blocks');
  const markup=h.test.renderSidebar();h.test.state.values['demo.notebook']=[];
  assert.equal(h.test.renderSidebar(),markup);
});
test('Quota failure keeps the previous save timestamp and draft, does not close, permits retry',async()=>{
  const h=harness();assert.ok(h.test.saveNow());
  const saved=h.test.state.lastSaved, initial=h.storage.get(STORAGE_KEY);
  h.test.state.values['demo.world.location']='New location';h.test.changed();
  const write=h.context.localStorage.setItem;h.context.localStorage.setItem=()=>{throw Error('Quota');};
  await h.test.action('save-close');assert.equal(h.test.closed,false);assert.equal(h.test.state.lastSaved,saved);
  assert.equal(h.storage.get(STORAGE_KEY),initial);
  await h.test.exportPreview();const blob=[...h.blobs.values()].at(-1);
  assert.equal(JSON.parse(await blob.text()).state.values['demo.world.location'],'New location');
  h.context.localStorage.setItem=write;assert.equal(h.test.saveNow(),true);
  assert.equal(JSON.parse(h.storage.get(STORAGE_KEY)).values['demo.world.location'],'New location');
});
test('An in-flight workspace import cannot undo reset or a newer file selection', async()=>{
  const h=harness(), stale=freshState();
  stale.values['demo.world.location']='older';
  const old={format:EXPORT_FORMAT,schemaVersion:3,state:stale};
  async function delayed(){
    await h.test.action('import');let resolve;
    h.lastInput.files=[{size:50,text:()=>new Promise(r=>{resolve=r;})}];
    const pending=h.lastInput.onchange();
    return async()=>{resolve(JSON.stringify(old));await pending;};
  }
  const first=await delayed();await h.test.action('confirm-reset');await first();
  assert.notEqual(h.test.state.values['demo.world.location'],'older');
  const second=await delayed();const newer=freshState();newer.values['demo.world.location']='Newer';
  await h.importPayload({format:EXPORT_FORMAT,schemaVersion:3,state:newer});
  await second();assert.equal(h.test.state.values['demo.world.location'],'Newer');
});
test('Future and malformed imports leave live state intact; valid legacy content migrates',async()=>{
  const h=harness();const original=h.test.state;
  await h.importPayload({format:EXPORT_FORMAT,schemaVersion:2,state:{schemaVersion:99,values:{}}});assert.equal(h.test.state,original);
  const bad=freshState();bad.values['bodyState.trackers'][0].value=Infinity;
  await h.importPayload({format:EXPORT_FORMAT,schemaVersion:3,state:bad});assert.equal(h.test.state,original);
  const old=freshState();old.schemaVersion=2;old.values['mode']='v11-deepseek';old.values['demo.notebook']=[];
  await h.importPayload({format:EXPORT_FORMAT,schemaVersion:2,state:old});
  assert.ok(!('mode' in h.test.state.values));assert.equal(h.test.state.values['demo.notebook'].length,0);
});
