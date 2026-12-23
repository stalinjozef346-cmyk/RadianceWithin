import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {attachDialogue,cardSpeaker,soleSpeech} from '../extension/native-dialogue.js';
import {freshChatState,normalizeState} from '../extension/ui/workspace-state.js';

test('Migrates legacy choices out of the workspace, without seeding a native conversation',()=>{
  const state = freshChatState();
  Object.assign(state.values,{customModes:[{id:'legacy'}],customStyles:[],userLanguage:'X',thinkingCap:true,'dev.engine.prompt':'leak'});
  const result = normalizeState({...state,activeTab:'style',subtabs:{preset:'thinking'}},{strict:true,nativeMode:true});
  assert.equal(result.activeTab,'preset');
  for(const key of ['customModes','customStyles','userLanguage','thinkingCap','dev.engine.prompt']) assert.ok(!(key in result.values));
  assert.deepEqual(result.subtabs,{});
  assert.throws(()=>normalizeState({...state,schemaVersion:100},{strict:true}));
  for(const key of ['demo.notebook','questState.records','familyTree.bots','buildingLayout.locations','reputation.records']) assert.deepEqual(result.values[key],[]);
  assert.ok(result.values['bodyState.regions'].every(r=>r.severity==='unassessed'));
});
test('Rendered speech is colored only for its bound card; clearing removes the override',()=>{
  const chat=[{is_user:false,mes:'"Barely."'}];
  const ctx={chat,characters:[{name:'A',avatar:'a.png'},{name:'A',avatar:'b.png'}],characterId:0};
  assert.equal(cardSpeaker({...ctx,groupId:'group'},chat[0]),null);
  assert.equal(soleSpeech('"I see." She points. "There."'),null);
  const classes=new Set(),styles=new Map();
  const quote={textContent:'"Barely."',classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},style:{setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)}};
  const document={defaultView:{getComputedStyle:()=>({color:'rgb(0, 0, 0)'})},querySelectorAll:()=>[{getAttribute:()=>'0',querySelectorAll:()=>[quote]}]};
  const palette={values:{'addons.color':true,'dialogueColors.assignments':[{id:'one',sourceAvatar:'a.png',color:'#FFF0AA'}]}};
  const consumer=attachDialogue({getContext:()=>ctx,currentScope:()=>'chat',storage:{getItem:()=>JSON.stringify(palette)},document,enabledForContext:()=>true});
  consumer.refresh();assert.equal(consumer.inspect()[0].before,'#000000');assert.equal(styles.get('--radiance-card-color'),'#FFF0AA');
  chat[0].mes='He smiled.';consumer.refresh();assert.deepEqual(consumer.inspect(),[]);assert.equal(classes.size,0);
});
