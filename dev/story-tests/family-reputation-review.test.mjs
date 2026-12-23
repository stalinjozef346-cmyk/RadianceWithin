import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupFamilyCards } from '../extension/family-identity.js';
import { createFamilyBot, familySourceChoices, normalizeFamilyBots } from '../extension/ui/family-model.js';
import { handleFamilyAction } from '../extension/ui/family-tree.js';

test('Family source resolution uses identity metadata and never shows card text', () => {
  const bot=createFamilyBot('Fixture','family');
  const cards=lookupFamilyCards({characters:[{name:'Mira',avatar:'Mira.png',description:'PRIVATE_CARD'},{name:'Mira',avatar:'other.png'},{name:'Miran',avatar:'Miran.png'}]},'mira');
  const result=familySourceChoices(cards,bot,'Mira');
  assert.deepEqual(result.matches.map(x=>x.ref),['card:Mira.png','card:other.png']);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_|Miran/);
  assert.equal(lookupFamilyCards({},'Mira').complete,false);
});
test('A source-linked child keeps their relation and has no duplicate generated profile; a stale choice cannot bind a different source', async()=>{
  const bot=createFamilyBot('Fixture','family'), cards=[{name:'Mira',avatar:'Mira.png'},{name:'Mira',avatar:'other.png'}];
  const state={nativeMode:true,host:{lookupFamilyCards:name=>lookupFamilyCards({characters:cards},name)},values:{'familyTree.bots':[bot],'familyTree.activeBotId':bot.id,'familyTree.enabled':true}};
  let writes=0;const toasts=[];
  const api={state,changed(){writes++;},render(){},closeModal(){},toast(value){toasts.push(value);}};
  const slot={innerHTML:'',querySelector:()=>null};
  const values={name:'Mira',anchor:'self',role:'child',sourceChoice:'','profile-age':'7 years'};
  const form={dataset:{id:'',botId:bot.id,kind:'custom'},querySelector(selector){
    if(selector==='[data-family-source-choice]')return slot;
    return {value:values[selector.match(/name="([^"]+)"/)?.[1]]??''};
  }};
  const element={dataset:{},closest:()=>({querySelector:()=>form})};
  const save=()=>handleFamilyAction('family:member-save',element,api);
  await save();assert.equal(writes,0);assert.match(slot.innerHTML,/card:other.png/);
  values.sourceChoice='card:Mira.png';cards[0].avatar='changed.png';
  await save();assert.equal(writes,0);assert.match(slot.innerHTML,/card:changed.png/);
  values.sourceChoice='card:other.png';
  await save();assert.equal(writes,1);
  const family=state.values['familyTree.bots'][0],linked=family.members.find(item=>item.name==='Mira');
  assert.equal(linked.kind,'existing');assert.equal(linked.sourceRef,'card:other.png');assert.deepEqual(linked.profile,{});
  assert.ok(family.relations.some(rel=>rel.from==='self'&&rel.to===linked.id&&rel.type==='parent'));
  await save();await save();assert.equal(writes,1);assert.match(toasts.at(-1),/already tracked/);
  const clone=structuredClone(family);clone.members.push({...linked,id:'duplicate'});assert.throws(()=>normalizeFamilyBots([clone],{strict:true}));
  const legacy=structuredClone(bot);legacy.members.push({id:'local',name:'Another person',kind:'custom',sourceRef:'card: original free-form note',portrait:'',profile:{age:'6 years'}});
  assert.deepEqual(normalizeFamilyBots([legacy],{strict:true})[0].members[1],legacy.members[1]);
});
