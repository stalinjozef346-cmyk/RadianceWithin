import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStoryRequest,createStoryJournal,readEnvelope } from '../extension/story-runtime.js';
import { createStoryRequests } from '../extension/story-runtime-requests.js';
import { renderStoryReports } from '../extension/ui/story-panels.js';
import { attachSounds,SOUND_RULE } from '../extension/native-sounds.js';
import { createPublicContext } from '../extension/story-runtime-context.js';
import { approveReport,normalizeStoryApprovals,reportCandidate,withdrawReport,withApprovedReports } from '../extension/story-runtime-approvals.js';
import { questDefaults } from '../extension/ui/quest-model.js';
import { unassessedBodyRecords } from '../extension/ui/body-state-model.js';

const firstId='a'.repeat(32);
async function waitFor(check) {
  for(let i=0;i<50;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,4));}
  assert.ok(check(),'timed out waiting for source digest');
}
const tags={world:'World_Update',quest:'Quest_Log',body:'Body_State'};
const examples={
  world:['The travelers reach North Gate.', ['location','North Gate','The travelers reach North Gate.']],
  quest:['The porter offers the Lost Key search.', ['Lost Key','offers','The porter offers the Lost Key search.']],
  body:['Your left hand is bruised.', ['left hand','bruised','Your left hand is bruised.']],
};
function reply(kind,id,prose=examples[kind][0],rows=[examples[kind][1]]) {
  const tag=tags[kind];
  return {is_user:false, mes:`${prose}\n<Blocks>\n<${tag}>\n${JSON.stringify([id,rows])}\n</${tag}>\n</Blocks>`,
    send_date:'date-1',gen_started:'start-1',gen_finished:'finish-1',swipe_id:0};
}
function fixture() {
  const map=new Map(), slot=[], events=new Map();
  const available=['GENERATION_STARTED','CHAT_COMPLETION_PROMPT_READY','CHAT_COMPLETION_SETTINGS_READY','MESSAGE_RECEIVED','GENERATION_ENDED','GENERATION_STOPPED','CHAT_CHANGED','CHAT_LOADED','CHAT_DELETED','CHAT_RENAMED','GROUP_CHAT_DELETED','PERSONA_CHANGED','MESSAGE_SWIPED','MESSAGE_EDITED','MESSAGE_DELETED'];
  const on=(key,fn)=>events.set(key,[...(events.get(key)||[]),fn]);
  const ctx={chat:[],eventTypes:Object.fromEntries(available.map(key=>[key,key])),
    setExtensionPrompt(...args){slot.push(args);},eventSource:{
      on,off(key,fn){events.set(key,events.get(key).filter(item=>item!==fn));},
    }};
  const config={ getContext:()=>ctx, currentScope:()=>ctx.scope, storage:{getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)},isReleaseSelected:async()=>true};
  ctx.scope='A';
  const requests=createStoryRequests(config);
  async function emit(event,...args){for(const callback of events.get(event)??[])await callback(...args);}
  async function start(kind, options={}) {
    assert.equal(await requests.queue(kind),true);
    await emit('GENERATION_STARTED','normal',options,false);
    const instruction=slot.at(-1)[1];
    const id=instruction.match(/\["([0-9a-f]{32})"/)[1];
    assert.equal(await slot.at(-1)[6](),true);
    ctx.chat.push({is_user:true,send_date:'user-'+ctx.chat.length,mes:'I look around.'});
    await emit('CHAT_COMPLETION_SETTINGS_READY',{messages:[{role:'system',content:instruction}]});
    assert.equal(slot.at(-1)[1],'');
    return id;
  }
  async function complete(kind='world',stream=false) {
    const id=await start(kind);
    const index=ctx.chat.length;
    const msg=reply(kind,id);
    ctx.chat.push(msg);
    if(stream){ctx.streamingProcessor={isFinished:true,isStopped:false,abortController:new AbortController()};await emit('GENERATION_ENDED');}
    await emit('MESSAGE_RECEIVED',index,'normal');
    await emit('GENERATION_ENDED');
    ctx.streamingProcessor=null;
    return msg;
  }
  return {ctx,map,slot,events,config,requests,start,complete,emit};
}

test('only accepts a single terminal requested envelope, literal narrative evidence, and public fields', () => {
  for (const kind of Object.keys(tags)) {
    assert.equal(readEnvelope(reply(kind,firstId)).kind,kind);
    assert.match(buildStoryRequest(kind,firstId),/OOC and knowledge rules/);
  }
  const valid=reply('world',firstId);
  for (const message of [
    {...valid,is_user:true},{...valid,is_system:true,extra:{type:'comment'}},{...valid,mes:'story',extra:{reasoning:valid.mes}},
    {...valid,mes:'<think>'+valid.mes+'</think>'},{...valid,mes:'~~~\n'+valid.mes},
    {...valid,mes:valid.mes+' afterword'},{...valid,mes:valid.mes+'\n'+valid.mes},
    reply('world',firstId,'Given example',[['location','North Gate','not in the scene']]),
    reply('world',firstId,examples.world[0],[examples.world[1],examples.world[1]]),
    reply('world',firstId,examples.world[0],[['secret','North Gate',examples.world[0]]]),
    {...valid,mes:valid.mes.replaceAll('World_Update','Notebook')},
  ]) assert.equal(readEnvelope(message),null);
  // Hidden with /hide it is still that reply.
  assert.deepEqual(readEnvelope({...valid,is_system:true}),readEnvelope(valid));
});

test('one-turn native requests, final payload and durable receipt support replay after reload, edit, swipe, deletion', async()=>{
  const f=fixture();
  const msg=await f.complete('world');
  const journal=createStoryJournal();
  const projection=()=>journal.read(f.ctx.chat,f.requests.receiptFor);
  assert.equal(projection().world[0].value,'North Gate');
  assert.match(projection().world[0].revision,/^[0-9a-f]{64}$/);
  let signalReload;
  const ready = new Promise(resolve => { signalReload = resolve; });
  const fresh=createStoryRequests({...f.config,onUpdate:signalReload});
  assert.deepEqual(createStoryJournal().read(f.ctx.chat,fresh.receiptFor),{world:[],reports:[]});
  await ready;
  // The two messages are checked one after the other; each asks for a new look when it is done.
  await waitFor(()=>createStoryJournal().read(f.ctx.chat,fresh.receiptFor).world.length);
  assert.deepEqual(createStoryJournal().read(f.ctx.chat,fresh.receiptFor),projection());
  fresh.dispose();
  const saved=msg.mes;
  const user = f.ctx.chat[0];
  const userText = user.mes;
  user.mes='Edited user turn';
  assert.deepEqual(projection().world,[]);
  user.mes=userText;
  // The matching original is revalidated after a revert.
  assert.deepEqual(projection().world,[]);
  await waitFor(()=>projection().world.length);
  msg.mes=saved.replaceAll('North Gate','South Gate');
  await waitFor(()=>projection().world[0]?.value==='South Gate');
  assert.equal(projection().world[0].value,'South Gate');
  msg.mes=msg.mes.slice(0,-2);
  assert.deepEqual(projection().world,[]);
  msg.mes=saved;
  msg.swipe_id=1;
  assert.deepEqual(projection().world,[]);
  msg.swipe_id=0;
  await waitFor(()=>projection().world.length);
  assert.equal(projection().world.length,1);
  f.ctx.scope='B';
  assert.deepEqual(projection().world,[]);
  f.ctx.scope='A';
  const other=await f.complete('quest',true);
  assert.equal(projection().reports[0].kind,'quest');
  const body=await f.complete('body',true);
  assert.equal(projection().reports[1].value,'bruised');
  f.ctx.chat=f.ctx.chat.filter(m=>m!==other && m!==body && m!==msg);
  assert.deepEqual(projection(),{world:[],reports:[]});
  assert.doesNotMatch(JSON.stringify([...f.map]),/North Gate|bruised|Lost Key/);
  f.requests.dispose();
  assert.ok([...f.events.values()].every(handlers=>!handlers.length));
});

test('a requested report stays when its turn is hidden with /hide',async()=>{
  const f=fixture(),journal=createStoryJournal();
  await f.complete('body');
  const read=()=>journal.read(f.ctx.chat,f.requests.receiptFor).reports.map(({kind,field,value,index})=>({kind,field,value,index}));
  await waitFor(()=>read().length);
  const before=read();
  for(const message of f.ctx.chat)message.is_system=true;
  assert.deepEqual(read(),before);
  assert.equal(before[0].value,'bruised');
  f.ctx.chat.at(-1).extra={type:'comment'};
  assert.deepEqual(read(),[]);
  f.requests.dispose();
});

test('dry runs, unrequested results, malformed completions, aborted streams and missing final assignments never commit',async()=>{
  const f=fixture();
  await f.emit('GENERATION_STARTED','normal',{},false);
  assert.equal(f.slot.length,0);
  assert.equal(await f.requests.queue('world'),true);
  await f.emit('GENERATION_STARTED','normal',{},true);
  assert.equal(f.slot.length,0);
  await f.emit('GENERATION_STARTED','quiet',{},false);
  assert.equal(f.slot.length,0);
  const id=await f.start('world');
  f.ctx.chat.push(reply('world',id));
  f.ctx.streamingProcessor={isFinished:true,isStopped:true,abortController:new AbortController()};
  await f.emit('MESSAGE_RECEIVED',1,'normal');
  assert.equal(f.map.size,0);
  f.ctx.streamingProcessor=null;
  const second=await f.start('world');
  await f.emit('CHAT_COMPLETION_SETTINGS_READY',{messages:[]});
  f.ctx.chat.push(reply('world',second));
  await f.emit('MESSAGE_RECEIVED',3,'normal');
  assert.equal(f.map.size,0);
  const third=await f.start('body');
  f.ctx.chat.push(reply('world',third));
  await f.emit('MESSAGE_RECEIVED',5,'normal');
  assert.equal(f.map.size,0);
  const journal=createStoryJournal();
  assert.deepEqual(journal.read(f.ctx.chat,f.requests.receiptFor),{world:[],reports:[]});
  f.requests.dispose();
});

test('observations stay outside the manual editor and are escaped for display',()=>{
  const current={nativeMode:true,values:{'blockStack.order':['world'],'demo.world.location':'My correction'},host:{storyUpdates:{
    world:[{field:'location',value:'<script>hidden markup</script>',kind:'world',index:1,swipe:0}],reports:[],
  }}};
  const html=renderStoryReports('world',current);
  assert.match(html,/&lt;script&gt;/);
  assert.match(html,/Message 2 · swipe 1/);
  assert.equal(current.values['demo.world.location'],'My correction');
  assert.equal(renderStoryReports('notebook',current),'');
  assert.equal(renderStoryReports('world',{...current,nativeMode:false}),'');
});

test('refuses inactive release, late eligibility after a chat switch, and duplicate final-slot text',async()=>{
  const f=fixture();
  const denied=createStoryRequests({...f.config,isReleaseSelected:async()=>false});
  assert.equal(await denied.queue('body'),false);
  denied.dispose();
  let decide;
  const pending=createStoryRequests({...f.config,isReleaseSelected:()=>new Promise(resolve=>{decide=resolve;})});
  const queued=pending.queue('quest');
  f.ctx.scope='B';
  await f.emit('CHAT_CHANGED');
  decide(true);
  assert.equal(await queued,false);
  pending.dispose();
  assert.equal(await f.requests.queue('world'),true);
  await f.emit('GENERATION_STARTED','normal',{},false);
  const instruction=f.slot.at(-1)[1];
  const id=instruction.match(/\["([0-9a-f]{32})"/)[1];
  f.ctx.chat.push({is_user:true,send_date:'user',mes:'A new turn'});
  await f.emit('CHAT_COMPLETION_SETTINGS_READY',{messages:[{role:'system',content:instruction},{role:'system',content:instruction}]});
  f.ctx.chat.push(reply('world',id));
  await f.emit('MESSAGE_RECEIVED',1,'normal');
  assert.equal(f.map.size,0);
  f.requests.dispose();
});

test('Cinematic Sounds uses a scoped, optional native roleplay slot and leaves quiet/OOC instructions intact',async()=>{
  const f=fixture();
  const sounds=attachSounds({...f.config});
  await f.emit('GENERATION_STARTED','normal',{},false);
  assert.equal(f.slot.length,0);
  f.map.set('A',JSON.stringify({values:{'onomatopoeia.enabled':true,'demo.notebook':[{'truth':'hidden secret'}]}}));
  await f.emit('GENERATION_STARTED','normal',{},true);
  await f.emit('GENERATION_STARTED','quiet',{},false);
  assert.equal(f.slot.length,0);
  await f.emit('GENERATION_STARTED','normal',{},false);
  assert.equal(f.slot.at(-1)[1],SOUND_RULE);
  assert.match(SOUND_RULE,/Quiet beats may have none/);
  assert.doesNotMatch(SOUND_RULE,/hidden secret/);
  assert.equal(await f.slot.at(-1)[6](),true);
  f.ctx.scope='B';
  assert.equal(await f.slot.at(-1)[6](),false);
  sounds.refresh();
  assert.equal(f.slot.at(-1)[1],'');
  sounds.dispose();f.requests.dispose();
  assert.ok([...f.events.values()].every(handlers=>!handlers.length));
});

test('approved observations recompute over exact objective/part baselines and cannot award rewards or infer injury severity',()=>{
  const quest=structuredClone(questDefaults['questState.records'][0]);
  const field=quest.objectives[0].text;
  const q={kind:'quest',trackerWitness:true,sourceId:firstId,revision:'0'.repeat(64),field,value:'5/5',quote:field+' now reads 5/5.',index:1,swipe:0};
  const b={kind:'body',trackerWitness:true,sourceId:'b'.repeat(32),revision:'1'.repeat(64),field:'left arm',value:'bleeding',quote:'Your left arm is bleeding.',index:3,swipe:0};
  const current={nativeMode:true,host:{storyUpdates:{reports:[q,b]}},values:{'questState.records':[quest],'bodyState.regions':unassessedBodyRecords('regions'),'storyReports.approvals':[]}};
  assert.equal(reportCandidate(current,{...q,value:'1/6'}),null);
  assert.equal(reportCandidate(current,{...q,value:'some'}),null);
  current.values['questState.records'].push({...quest,id:'another'});
  assert.equal(reportCandidate(current,q),null);
  current.values['questState.records'].pop();
  assert.equal(reportCandidate(current,{...b,field:'forearm'}),null);
  assert.equal(reportCandidate(current,{...b,value:'hurts'}),null);
  assert.equal(approveReport(current,q),true);
  assert.equal(approveReport(current,b),true);
  // A quest change is saved into the quest, so the same reply has nothing left to approve.
  assert.equal(approveReport(current,q),false);
  assert.equal(current.values['storyReports.approvals'].length,2);
  assert.deepEqual(normalizeStoryApprovals(current.values['storyReports.approvals'],{strict:true}),current.values['storyReports.approvals']);
  const saved=current.values['questState.records'][0];
  assert.equal(saved.status,'ready');
  assert.equal(saved.objectives[0].current,5);
  assert.deepEqual(saved.reward,quest.reward);
  let projected=withApprovedReports(current);
  const arm=s=>s.values['bodyState.regions'].find(part=>part.id==='left_arm');
  assert.equal(projected.values['questState.records'][0].status,'ready');
  assert.deepEqual(projected.values['questState.records'][0].reward,quest.reward);
  assert.deepEqual(arm(projected).conditions,['bleeding']);
  assert.equal(arm(projected).severity,'unassessed');
  assert.equal(quest.status,'active');
  assert.deepEqual(arm(current).conditions,[]);
  current.host.storyUpdates.reports=[{...q,revision:'2'.repeat(64)},b];
  arm(current).conditions=['treated'];
  projected=withApprovedReports(current);
  // Saved quest progress stays when the reply changes; body approvals remain a display layer.
  assert.equal(projected.values['questState.records'][0].objectives[0].current,5);
  assert.deepEqual(arm(projected).conditions,['treated']);
  current.host.storyUpdates.reports=[];
  assert.deepEqual(withApprovedReports(current).values,current.values);
  // Withdraw puts the old count back while nothing else changed.
  assert.equal(withdrawReport(current,q),'reverted');
  assert.equal(current.values['questState.records'][0].objectives[0].current,2);
  assert.equal(current.values['questState.records'][0].status,'active');
  assert.equal(current.values['storyReports.approvals'].length,1);
});

test('a cancelled completion digest cannot clear a newer generation’s assignment',async()=>{
  const f=fixture();
  const first=await f.start('world');
  f.ctx.chat.push(reply('world',first));
  const oldCompletion=f.emit('MESSAGE_RECEIVED',1,'normal');
  await f.emit('GENERATION_STOPPED');
  const next=await f.start('quest');
  await oldCompletion;
  f.ctx.chat.push(reply('quest',next));
  await f.emit('MESSAGE_RECEIVED',3,'normal');
  assert.equal(f.map.size,1);
  assert.equal(createStoryJournal().read(f.ctx.chat,f.requests.receiptFor).reports[0].kind,'quest');
  f.requests.dispose();
});

const snow=()=>({sourceId:firstId,revision:'a'.repeat(64),index:1,field:'weather',value:'snowing',quote:'It was snowing.'});

test('one reviewed public fact uses a single real prepared turn, and the Notebook can never be the source of one',async()=>{
  const f=fixture();
  const text='It was snowing.',row=snow();
  const truth={id:'T1',past:true,hiddenFrom:'',truth:'private owner text',when:'private trigger',changes:'private consequence',clues:[{turn:1,text}]};
  f.map.set('A',JSON.stringify({values:{'demo.notebook':[truth]}}));
  f.ctx.chat.push({is_user:true,mes:'I enter the room.'},{is_user:false,gen_started:'start',gen_finished:'completed',mes:text,send_date:'day-1'});
  const runtime=createPublicContext({...f.config,readWorld:()=>[row]});
  const selection={kind:'world',...row};
  assert.equal(await runtime.queue({kind:'clue',truthId:'T1',index:1,text}),false);
  assert.equal(await runtime.queue({...selection,value:'raining'}),false);
  assert.equal(await runtime.queue(selection),true);
  await f.emit('GENERATION_STARTED','normal',{},false);
  const user={is_user:true,mes:'I inspect the table.'};
  f.ctx.chat.push(user);
  const original={role:'user',content:user.mes};
  await f.emit('CHAT_COMPLETION_PROMPT_READY',{chat:[original],dryRun:false});
  const raw={messages:[{...original}]};
  await f.emit('CHAT_COMPLETION_SETTINGS_READY',raw);
  assert.equal(raw.messages.length,1);
  const real={messages:[{role:'system',content:'immutable release'},original]};
  await f.emit('CHAT_COMPLETION_SETTINGS_READY',real);
  await f.emit('CHAT_COMPLETION_SETTINGS_READY',real);
  assert.equal(real.messages.length,3);
  assert.equal(real.messages[0].content,'immutable release');
  assert.ok(real.messages[1].content.includes('snowing'));
  assert.doesNotMatch(JSON.stringify(real),/private owner text|private trigger|private consequence|T1|hiddenFrom/);
  assert.deepEqual(runtime.status(),{state:'assembled',kind:'world'});
  const next={messages:[original]};
  await f.emit('GENERATION_STARTED','normal',{},false);
  await f.emit('CHAT_COMPLETION_PROMPT_READY',{chat:next.messages,dryRun:false});
  await f.emit('CHAT_COMPLETION_SETTINGS_READY',next);
  assert.equal(next.messages.length,1);
  runtime.dispose();f.requests.dispose();
});

test('public world context requires current receipt, source, certainty and author selection, and can be cancelled',async()=>{
  const f=fixture();
  const message={is_user:false,gen_finished:'completed',mes:'It was snowing.',send_date:'day-1'};
  f.ctx.chat.push({is_user:true,mes:'I walk outside.'},message);
  const row={sourceId:firstId,revision:'a'.repeat(64),index:1,field:'weather',value:'snowing',quote:'It was snowing.'};
  const selection={kind:'world',...row};
  const runtime=createPublicContext({...f.config,readWorld:()=>[row]});
  assert.equal(await runtime.queue({...selection,field:'threads',value:'ignored'}),false);
  assert.equal(await runtime.queue(selection),true);
  assert.equal(await runtime.queue({kind:'cancel'}),true);
  assert.equal(runtime.status(),null);
  assert.equal(await runtime.queue(selection),true);
  message.mes='The source was edited.';
  await f.emit('GENERATION_STARTED','normal',{},false);
  assert.equal(runtime.status().state,'skipped');
  f.ctx.scope='B';
  assert.equal(runtime.status(),null);
  f.ctx.scope='A';
  message.mes='It was snowing.';
  assert.equal(await runtime.queue(selection),true);
  f.ctx.scope='B';
  await f.emit('CHAT_CHANGED');
  assert.equal(runtime.status(),null);
  runtime.dispose();f.requests.dispose();
});

test('group publication is pinned to one card avatar and refuses depicted, quoted, OOC or hypothetical facts',async()=>{
  const f=fixture(),text='It was snowing.',row=snow();
  const source={is_user:false,original_avatar:'a.png',mes:text,send_date:'today',gen_started:'start',gen_finished:'end'};
  const parent={is_user:true,mes:'I enter the room.'};
  f.ctx.chat.push(parent,source);
  Object.assign(f.ctx,{groupId:'g',characterId:0,groups:[{id:'g',members:['a.png','b.png']}],characters:[{avatar:'a.png',name:'Sam'},{avatar:'b.png',name:'Sam'}]});
  const runtime=createPublicContext({...f.config,readWorld:()=>[row]});
  const selection={kind:'world',...row};
  for(const original of [`A photograph showed the following scene. ${text}`,`"${text}"`,`Imagine this. ${text}`,`OOC: ${text}`]){
    source.mes=original;assert.equal(await runtime.queue(selection),false);
  }
  source.mes=text;
  parent.extra={media:[{type:'image'}]};
  assert.equal(await runtime.queue(selection),false);
  delete parent.extra;
  parent.mes='Imagine this room.';
  assert.equal(await runtime.queue(selection),false);
  parent.mes='I enter the room.';
  assert.equal(await runtime.queue(selection),true);
  await f.emit('GENERATION_STARTED','normal',{},false);
  const user={role:'user',content:'I look outside.'};
  await f.emit('GENERATION_STARTED','normal',{},false); // actual group member after the wrapper
  f.ctx.chat.push({is_user:true,mes:user.content});
  await f.emit('CHAT_COMPLETION_PROMPT_READY',{chat:[user],dryRun:false});
  f.ctx.characterId=1;
  const final={messages:[user]};
  await f.emit('CHAT_COMPLETION_SETTINGS_READY',final);
  assert.equal(final.messages.length,1);
  await f.emit('GENERATION_ENDED');
  f.ctx.characterId=0;
  assert.equal(await runtime.queue(selection),true);
  await f.emit('GENERATION_STARTED','normal',{},false);
  await f.emit('GENERATION_STARTED','normal',{},false);
  await f.emit('CHAT_COMPLETION_PROMPT_READY',{chat:[user],dryRun:false});
  const intended={messages:[user]};
  await f.emit('CHAT_COMPLETION_SETTINGS_READY',intended);
  assert.equal(intended.messages.length,2);
  source.original_avatar=undefined;
  assert.equal(await runtime.queue(selection),false);
  runtime.dispose();f.requests.dispose();
});

test('body collection stops when disabled and group receipts reject a different card with the same display name',async()=>{
  const f=fixture();
  f.map.set('A',JSON.stringify({values:{'bodyState.enabled':false}}));
  assert.equal(await f.requests.queue('body'),false);
  f.map.delete('A');
  Object.assign(f.ctx,{groupId:'g',characterId:0,groups:[{id:'g',members:['a.png','b.png']}],characters:[{avatar:'a.png',name:'Sam'},{avatar:'b.png',name:'Sam'}]});
  const id=await f.start('world');
  f.ctx.chat.push({...reply('world',id),original_avatar:'b.png',name:'Sam'});
  await f.emit('MESSAGE_RECEIVED',1,'normal');
  assert.equal(createStoryJournal().read(f.ctx.chat,f.requests.receiptFor).world.length,0);
  f.requests.dispose();
});

test('a reviewed fact waits out a quick reply\'s /gen inside the send and goes into that send\'s story prompt',async()=>{
  for(const when of ['inside','before']){
    const f=fixture(),text='It was snowing.',row=snow();
    f.ctx.chat.push({is_user:true,mes:'I enter the room.'},{is_user:false,gen_started:'start',gen_finished:'completed',mes:text,send_date:'day-1'});
    const runtime=createPublicContext({...f.config,readWorld:()=>[row]});
    assert.equal(await runtime.queue({kind:'world',...row}),true);
    const user={is_user:true,mes:'I inspect the table.'},original={role:'user',content:user.mes};
    if(when==='before')await f.emit('GENERATION_STARTED','quiet',{quiet_prompt:'Summarize'},false);
    await f.emit('GENERATION_STARTED','normal',{},false);
    f.ctx.chat.push(user);
    if(when==='inside'){
      // The quick reply's /gen builds its own prompt (with the player's message in it) first.
      await f.emit('GENERATION_STARTED','quiet',{quiet_prompt:'One word.'},false);
      await f.emit('CHAT_COMPLETION_PROMPT_READY',{chat:[original],dryRun:false});
      const quiet={type:'quiet',messages:[{...original}]};
      await f.emit('CHAT_COMPLETION_SETTINGS_READY',quiet);
      assert.equal(quiet.messages.length,1,when);
    }
    await f.emit('GENERATION_ENDED',3);
    await f.emit('CHAT_COMPLETION_PROMPT_READY',{chat:[original],dryRun:false});
    const story={type:'normal',messages:[{role:'system',content:'release'},original]};
    await f.emit('CHAT_COMPLETION_SETTINGS_READY',story);
    assert.equal(story.messages.length,3,when);
    assert.ok(story.messages[1].content.includes('snowing'),when);
    assert.deepEqual(runtime.status(),{state:'assembled',kind:'world'},when);
    runtime.dispose();f.requests.dispose();
  }
});

test('a reviewed fact survives a quiet generation that ends while a group member\'s prompt is built, and a Stop',async()=>{
  for(const when of ['group','stop']){
    const f=fixture(),text='It was snowing.',row=snow();
    f.ctx.chat.push({is_user:true,mes:'I enter the room.'},{is_user:false,gen_started:'start',gen_finished:'completed',mes:text,send_date:'day-1'});
    const runtime=createPublicContext({...f.config,readWorld:()=>[row]});
    assert.equal(await runtime.queue({kind:'world',...row}),true);
    const user={is_user:true,mes:'I inspect the table.'},original={role:'user',content:user.mes};
    if(when==='group'){
      await f.emit('GENERATION_STARTED','quiet',{quiet_prompt:'Summarize'},false);
      await f.emit('GENERATION_STARTED','normal',{},false);
      await f.emit('GENERATION_STARTED','normal',{},false);
      f.ctx.chat.push(user);
      await f.emit('GENERATION_ENDED',3);
    }else{
      await f.emit('GENERATION_STARTED','normal',{},false);
      await f.emit('GENERATION_STOPPED');
      assert.deepEqual(runtime.status(),{state:'queued',kind:'world'});
      await f.emit('GENERATION_STARTED','normal',{},false);
      f.ctx.chat.push(user);
    }
    await f.emit('CHAT_COMPLETION_PROMPT_READY',{chat:[original],dryRun:false});
    const story={type:'normal',messages:[{role:'system',content:'release'},original]};
    await f.emit('CHAT_COMPLETION_SETTINGS_READY',story);
    assert.equal(story.messages.length,3,when);
    assert.deepEqual(runtime.status(),{state:'assembled',kind:'world'},when);
    runtime.dispose();f.requests.dispose();
  }
});
