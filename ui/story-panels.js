import { icon as sharedIcon, esc, card, field, select, input, toggle, subnav, badge, get } from './ui.js';
import { dialogueColorDefaults, renderDialogueColors } from './dialogue-colors.js';
import { approvedFor,approveReport,foldQuestApprovals,reportCandidate,withdrawReport,withdrawTrackerReports } from '../story-runtime-approvals.js';
import { shareableWorld } from '../story-runtime-context.js';
import { activeVersionSummary, builtinSummaries } from './dev-mode.js';
import { RELEASES, releaseName } from '../release/contract.js';
import { renderWorldPanels, worldParts } from './world-panels.js';
import { renderBondsPanels } from './bonds-panels.js';
import { questsTracked } from './quest-tracking.js';
import { PACES, paceOf } from './bonds-model.js';
import { handleBlockAction, renderBlocks } from './blocks.js';
import { NOTEBOOK_ABSORBED_MAX, NOTEBOOK_LIMITS, nextTruthId, notebookCap, notebookOf, notebookPrompt, resolutionLabel, truthMark, truthNumber } from './notebook-model.js';

const icon = name => name === 'chevron-up' ? sharedIcon('down','s-up-icon') : sharedIcon(({'chevron-down':'down',edit:'pen',x:'close',message:'language',list:'menu',box:'blocks'})[name] || name);

// The tags a custom block cannot take live with the reply readers, so the host and
// the workspace use the same list.
import { RESERVED_BLOCK_TAGS, reservedBlockTag } from './reply-blocks.js';
export { RESERVED_BLOCK_TAGS, reservedBlockTag };
const sampleTruths = [
 {id:'T01',truth:'The archive keeper has been moving the missing pages into a second collection beneath the observatory.',hiddenFrom:'The reader, the traveler',when:'When someone opens the locked cabinet in the observatory.',changes:'The keeper becomes an uneasy ally rather than the suspected thief.',clueIdeas:'A duplicate catalogue number; a dust-free key.',clues:[{turn:8,text:'A gap in the catalogue numbers.'},{turn:14,text:'The keeper checks the eastern window before answering.'}],past:false},
 {id:'T02',truth:'The bell in the old tower rings only when the boundary around the town is weakening.',hiddenFrom:'The traveler',when:'When the bell rings while the tower is visibly empty.',changes:'The journey becomes a race to repair the boundary.',clueIdeas:'Birds leave the square before the bell sounds.',clues:[{turn:11,text:'The square falls silent before the ringing.'}],past:false,origin:'story',addedAt:9},
 {id:'T03',truth:'The ferryman once served as the keeper of the northern gate.',hiddenFrom:'',when:'Revealed in conversation.',changes:'A new route into the city opens.',clueIdeas:'An old insignia on his coat.',clues:[{turn:4,text:'A weathered gate insignia on the ferryman’s coat.'}],past:true,resolved:{how:'player',note:'The traveler recognised the insignia and asked him outright.',at:14}},
 {id:'T04',truth:'The town council sealed the eastern gate after a smuggling scandal.',hiddenFrom:'',when:'When the council speaks in the square.',changes:'The traveler needs another way out of town.',clueIdeas:'Fresh wax on the gate seal.',clues:[{turn:7,text:'Fresh council wax on the eastern gate.'}],past:true,origin:'story',addedAt:6,resolved:{how:'offscreen',note:'The council announced it in the square while the traveler was in the archive.',at:17}}
];
const sampleCast = [
 {name:'The archive keeper',present:true,note:'',outfit:'Ink-stained robe, sleeves rolled',position:'Beside the eastern window',mood:'Guarded',agenda:'Keep the observatory cabinet closed',hands:'Empty',opinion:'Curious about you, not yet trusting'},
 {name:'The ferryman',present:false,note:'Gone to fetch his lantern from the boat, back soon',outfit:'',position:'',mood:'',agenda:'',hands:'',opinion:'Owes you a favour'}
];
// Sample bonds for the standalone workspace: the keeper warms slowly; one ask was held to the pace.
const sampleBonds = [
 {name:'The archive keeper',values:{Affection:24,Trust:33.5,Desire:0,Tension:16},log:[
  {at:4,kind:'change',field:'Tension',requested:6,applied:6,reason:'You were found in the restricted stacks'},
  {at:6,kind:'change',field:'Trust',requested:2,applied:2,reason:'You returned the borrowed ledger on time'},
  {at:8,kind:'change',field:'Affection',requested:6,applied:2,reason:'You asked about her late mentor and listened',limit:'cap'},
  {at:8,kind:'change',field:'Trust',requested:1.5,applied:1.5,reason:'You kept your word about the cabinet'}],updatedAt:9},
 {name:'The ferryman',values:{Affection:31,Trust:41,Desire:0,Tension:4},log:[
  {at:2,kind:'known',field:'',text:'Affection 30, Trust 40',reason:'He has carried you across the river for years'},
  {at:3,kind:'change',field:'Affection',requested:1,applied:1,reason:'You paid him the fare you owed'}],updatedAt:3}
];
const sampleItems = [
 {name:'Folded map',qty:1,note:'Coat pocket'},{name:'Lantern',qty:1,note:'Hanging from the backpack'},{name:'Rope',qty:1,note:'Backpack'},
 {name:'Bread',qty:2,note:'Satchel'},{name:'Archive pass',qty:1,note:'Belt pouch'}
];
export const storyDefaults = {
 ...dialogueColorDefaults,
 'addons.color':false,'onomatopoeia.enabled':false,
 'storyReports.approvals':[],
 'blockStack.order':['world','inventory','quests','body','bonds'],'blockStack.custom':[],'blockStack.oldTags':[],
 'blockFields.bonds':[{label:'Affection',type:'meter',max:100,start:20,pace:'slow'},{label:'Trust',type:'meter',max:100,start:30,pace:'slow'},{label:'Desire',type:'meter',max:100,start:0,pace:'steady'},{label:'Tension',type:'meter',max:100,start:10,pace:'quick'}],
 'bonds.tracking':true,'bonds.people':sampleBonds,'bonds.absorbed':[],'bonds.tailIndex':-1,'bonds.tailKeys':[],
 'blockFields.sheet':[{label:'HP',type:'meter',max:100,start:100},{label:'Stamina',type:'meter',max:100,start:100},{label:'Mana',type:'meter',max:100,start:100}],
 'demo.world.location':'The Lantern Archive, old town','demo.world.date':'Day 3','demo.world.season':'Late autumn','demo.world.clock':'18:10','demo.world.pace':'Building','demo.world.arc':'Setup','demo.world.weather':'Rain against the windows','demo.world.mood':'Quiet anticipation','demo.world.threads':'Find the missing atlas.\nLearn why the eastern gate is closed.',
 'world.tracking':true,'world.absorbed':[],'world.tailIndex':-1,'world.tailKeys':[],
 'world.off':[],'world.card':[],'world.cardTitle':'','world.clockRuns':true,'world.savedAt':-1,'world.savedStamp':0,'world.savedCard':null,
 'world.player':{outfit:'Travel cloak over a grey tunic',position:'At the reading table, standing',condition:'Tired but unhurt',hands:'The folded note'},
 'world.cast':sampleCast,'inventory.items':sampleItems,'inventory.wealth':[{currency:'silver',amount:14},{currency:'gold',amount:2}],'inventory.log':[],'inventory.tracking':true,
 'notebook.maxTruths':3,'notebook.tracking':true,'notebook.absorbed':[],'notebook.nextId':0,'demo.notebook':sampleTruths,'demo.notebookOpened':[]
};


const btn = (label,action,extra='',className='btn') => `<button type="button" class="${esc(className)}" data-action="${esc(action)}" ${extra}>${label}</button>`;
const note = (text,tone='') => `<div class="s-note ${esc(tone)}">${icon('info')}<span>${text}</span></div>`;
const grid = (body,cls='') => `<div class="s-grid ${esc(cls)}">${body}</div>`;
const bar = (body) => `<div class="s-toolbar">${body}</div>`;
export function renderStory(page,state) {
 if(page==='preset') return renderPreset(state);
 if(page==='addons') return renderAddons(state);
 if(page==='blocks') return renderBlocks(state);
 if(page==='world'||page==='inventory') return renderWorldPanels(page,state);
 if(page==='bonds') return renderBondsPanels(page,state);
 if(page==='notebook') return renderNotebook(state);
 return null;
}

function renderPreset(state) {
 const name = state.host?.presetName;
 const selection = typeof name === 'string' && name.trim()
   ? esc(name.trim()) : 'Selection unavailable';
 const delivery = {
   'not-selected':'Radiance Within does not run with this preset. Select your Megumin Suite preset, Radiance Within Live or a fixed Radiance Within preset.',
   'selected-awaiting-request':'Nothing checked yet. The next story reply is checked here.',
   complete:'It carried every part of the preset, once each.',
   incomplete:'Some parts of the preset were missing, repeated or out of order.',
   unverified:'It could not be checked.'
 }[state.host?.releaseStatus?.state];
 // The fixed preset holds its own text and never takes a version from Dev mode.
 const fixed = state.host?.presetMode === 'release', version = fixed ? null : activeVersionSummary();
 // A fixed preset of an earlier version is not among those shipped: its name is all that is known.
 const shipped = RELEASES.find(item => item.name === (fixed ? state.host?.presetName : releaseName));
 const engine = version?.label ?? shipped?.name ?? (fixed ? state.host?.presetName : releaseName);
 const style = version ? (version.styleFile || 'None') : shipped?.styleName ?? 'Its own';
 const choices = fixed ? [] : builtinSummaries();
 const choice = choices.length < 2 ? '' : card('Preset version', 'Both come with the extension. The next story request gets the one you pick.', `<ul class="dm-versions">${choices.map(item => `<li class="dm-version ${item.active ? 'active' : ''}" ${item.active ? 'aria-current="true"' : ''}><div class="dm-version-copy"><span class="dm-version-name">${esc(item.label)}${item.active ? badge('In use', 'success') : ''}</span><span class="dm-version-meta">${esc([item.note, item.stats ? `about ${Number(item.stats.tokens).toLocaleString('en-US')} tokens` : ''].filter(Boolean).join(' · '))}</span></div><div class="dm-version-actions">${item.active ? '' : `<button type="button" class="btn btn-sm btn-primary" data-action="dev:use" data-id="${esc(item.id)}">${icon('check')}Use this version</button>`}</div></li>`).join('')}</ul>`);
 return choice + card('Your preset', version?.megumin ? 'Picked by your Megumin Suite profile' : version && !version.builtin ? 'Imported version' : fixed ? 'A fixed preset' : 'Built-in version', `<dl class="s-host-preset">
   <div><dt>Core engine</dt><dd>${esc(engine)}</dd></div>
   <div><dt>Writing style</dt><dd>${esc(style)}</dd></div>
   </dl><p>Your preset is the story’s only engine, writing style and reasoning. ${state.host?.presetMode === 'megumin' ? `SillyTavern is using your Megumin Suite preset <strong>${selection}</strong>. Radiance Within fills its [[tags]] from the version in use in every story request, the way Megumin Suite does, so keep Megumin Suite switched off.` : fixed ? 'SillyTavern is using the fixed <strong>${selection}</strong> Chat Completion preset, which sends it word for word in every story request.' : 'Radiance Within sends it word for word through the <strong>Radiance Within Live</strong> Chat Completion preset, in every story request.'} Radiance Within adds only the trackers and add-ons you switch on. ${fixed ? 'Versions from Dev mode do not reach it: for those, select Radiance Within Live or your Megumin Suite preset.' : 'Import new versions, read their sections and switch between them in Dev mode; a new version reaches the story through Radiance Within Live or your Megumin Suite preset.'}</p>
   <div class="s-card-actions"><a class="btn primary" href="#devmode" data-nav="devmode">${icon('code')}Open Dev mode</a></div>
   <p class="s-release-fallback">Prefer a fixed preset? Download one, then import and select it in SillyTavern’s Chat Completion preset menu. It always sends its own text; switch on its Dialogue Colors card in Prompt Manager if you want colored dialogue. ${RELEASES.map(item => `<a href="../release/${encodeURIComponent(item.name)}.json" download>${icon('download')}${esc(item.name)}</a>`).join(' ')}</p>`) +
   card('SillyTavern preset', '', `<dl class="s-host-preset"><div><dt>Selected in SillyTavern</dt><dd>${selection}</dd></div>${delivery?`<div><dt>Last story request</dt><dd>${delivery}</dd></div>`:''}</dl><p>Change it in SillyTavern’s own preset menu.</p>`);
}

function renderAddons(state) {
 return renderDialogueColors(state) +
   card('Cinematic Sounds', '', toggle('onomatopoeia.enabled','Cinematic Sounds','Allow a relevant environmental sound in bold during normal roleplay with the Radiance Within preset. A quiet scene can stay quiet.',state,false))
}

export function renderStoryReports(page,state) {
 const kind = {world:'world',quests:'quest',body:'body'}[page];
 if (!state.nativeMode || !kind || (kind === 'body' && !get(state,'bodyState.enabled',true))) return '';
 const journal = state.host?.storyUpdates;
 const rows = kind === 'world' ? journal?.world : journal?.reports?.filter(row => row.kind === kind);
 const display = Array.isArray(rows) && rows.length
   ? `<dl class="s-reply-observations">${rows.map(row => {
     const candidate=kind!=='world'&&reportCandidate(state,row);
     const approved=kind!=='world'&&approvedFor(state,row);
     const attrs=reportAttrs(row);
     const saved=approved?.applied&&(approved.revision===row.revision||!candidate);
     const controls=kind==='world'&&shareableWorld(row) ? btn('Review for next reply','story:review-public-world',attrs,'btn small') : saved||approved?.revision===row.revision&&candidate?.baseline===approved.baseline
       ? btn('Withdraw approval','story:withdraw-report',attrs,'btn small')
       : candidate ? btn('Review proposed change','story:review-report',attrs,'btn small') : '';
     return `<div><dt>${esc(row.field)}</dt><dd>${esc(row.value)} <small>Message ${esc(row.index+1)} · swipe ${esc(row.swipe+1)}</small>${controls}</dd></div>`;
   }).join('')}</dl>`
   : '<p>No supported changes have been reported for this chat.</p>';
 // World State tracking already asks every reply for its own <World_Update>.
 const tracked = (kind === 'world' && worldParts(state).world) || (kind === 'body' && get(state,'bodyState.tracking',true) !== false) || (kind === 'quest' && questsTracked(state.values));
 // Body State and quest tracking report every change themselves; with nothing older to show, there is no card.
 if (kind !== 'world' && tracked && !(Array.isArray(rows) && rows.length) && !(state.values['storyReports.approvals']??[]).some(a=>a.kind===kind)) return '';
 const manage = (state.values['storyReports.approvals']??[]).some(a=>a.kind===kind)?btn('Manage approvals','story:manage-reports',`data-kind="${kind}"`,'btn secondary'):'';
 return card('Reported in replies','Records from requested updates in the active transcript.',display +
   (tracked
     ? `<p>${kind === 'body' ? 'Body State tracking already reports changes in every story reply' : kind === 'quest' ? 'Quest tracking already reports changes in every story reply' : 'World State tracking already reports scene changes in every story reply'}, so a one-turn update is not requested while it is on. Pause tracking to request one.</p>`
     : '<p>With the Radiance Within preset selected, request an update before sending your next story message. The model may report an observable change. Your edits in the workspace stay separate.</p>') +
   (tracked ? (manage ? `<div class="s-card-actions">${manage}</div>` : '') : `<div class="s-card-actions">${btn('Request update on next reply','story:request-report',`data-kind="${kind}"`)}${manage}</div>`)+
   (kind==='world'?contextReceipt(state,'world'):''));
}

function contextReceipt(state,kind) {
 const receipt=state.host?.publicContextStatus;
 if(receipt?.kind!==kind)return '';
 const messages={queued:'One reviewed fact is queued for the next normal reply.',assembled:'The reviewed fact appeared once during final request assembly.',skipped:'The one-turn selection expired.'};
 return messages[receipt.state]?note(messages[receipt.state])+(receipt.state==='queued'?btn('Cancel one-turn context','story:cancel-public-context','','btn small'):''):'';
}
function reportAttrs(row) {
 return `data-source="${esc(row.sourceId)}" data-revision="${esc(row.revision)}" data-field="${esc(row.field)}"`;
}
function findReport(state,el) {
 return state.host?.storyUpdates?.reports?.find(row=>row.sourceId===el.dataset.source&&row.revision===el.dataset.revision&&row.field===el.dataset.field);
}

// The notebook as shown: the stored truths plus, while tracking is on, the
// story's changes in this chat's active replies. The preview has no replies.
function notebookReplies(state){
 if(!state.nativeMode||get(state,'notebook.tracking',false)!==true)return [];
 const replies=state.host?.notebook?.replies;
 return Array.isArray(replies)?replies:[];
}
const notebookUser=state=>typeof state.host?.notebook?.user==='string'?state.host.notebook.user.trim():'';
function notebookView(state,replies=notebookReplies(state)){return notebookOf(state.values,replies,{user:notebookUser(state)});}
// The author's own change takes everything the story has done so far into the
// stored notebook. Those replies then count once, even after a swipe.
function absorbNotebook(api){
 const replies=notebookReplies(api.state),view=notebookView(api.state,replies),v=values(api);
 if(!replies.length)return view;
 v['demo.notebook']=view.truths;v['notebook.nextId']=view.nextId;
 v['notebook.absorbed']=[...new Set([...get(api.state,'notebook.absorbed',[]),...replies.map(reply=>reply.key)])].slice(-NOTEBOOK_ABSORBED_MAX);
 return view;
}
// Looking at a truth changes nothing in the notebook. It is opened by its mark, so
// a new reply that gives its id to another truth does not open that one.
function truthOpen(state,t){
 const opened=get(state,'demo.notebookOpened',[]);
 return opened.includes(truthMark(t))||(opened.includes(t.id)&&get(state,'demo.notebook',[]).some(item=>item.id===t.id));
}
// What was settled off screen has not been on the page, so it stays covered too.
const truthCovered=t=>!t.past||t.resolved?.how==='offscreen';
function openTruth(api,...truths){values(api)['demo.notebookOpened']=[...new Set([...get(api.state,'demo.notebookOpened',[]),...truths.map(truthMark)])];}
function closeTruth(api,id){values(api)['demo.notebookOpened']=get(api.state,'demo.notebookOpened',[]).filter(item=>item!==id&&!item.startsWith(`${id}#`));}
// The truth a button was drawn for, or null with a note once the story has changed it
// (past says whether it has to be filed away, or live, still).
function truthFor(api,el,past=null){
 const found=notebookView(api.state).truths.find(t=>t.id===(el.dataset.id??el.dataset.truthId));
 if(found&&(!el.dataset.mark||el.dataset.mark===truthMark(found))&&(past===null||found.past===past))return found;
 api.closeModal();api.render();api.toast('This truth has changed in the story. Look at the notebook again.');
 return null;
}
function filedLine(t){
 if(!t.past)return '';
 const how=t.resolved?.how,at=Number.isSafeInteger(t.resolved?.at)?` in reply ${t.resolved.at}`:'';
 return `<p class="s-truth-filed"><span>How it was resolved</span>${esc(resolutionLabel(how))}${esc(at)}.${t.resolved?.note?` ${esc(t.resolved.note)}`:''}</p>`;
}
const NOTEBOOK_EVENTS={
 full:(at,cap)=>`Reply ${at} wrote a new truth while ${cap} ${cap===1?'was':'were'} live, so it was left out.`,
 'no-one':at=>`Reply ${at} wrote a truth that is hidden from no one, so it was left out.`,
 'store-full':at=>`Reply ${at} wrote a new truth, but the notebook already holds 100. Delete a filed truth to make room.`,
 copy:at=>`Reply ${at} wrote a truth again that the notebook already has, so it was left out.`,
};
function notebookStatus(state,view,cap,live){
 if(!state.host)return note('In a chat, each story reply receives the live truths and reports clues, reveals and new truths. This page shows the sample notebook.');
 if(get(state,'notebook.tracking',false)!==true)return note('The Notebook is paused for this chat. The story does not receive these truths, and only you change them.');
 if(state.host.releaseStatus?.state==='not-selected')return note('The Notebook is on, but Radiance Within does not run with the preset selected in SillyTavern, so story replies do not receive it yet.');
 const lines=[live?`The story keeps ${live} of ${cap} live${view.lastUpdate!=null?`. The last change was in reply ${view.lastUpdate}`:''}.`:`No truth is live, so the next story reply is asked to write ${cap===1?'one':cap===2?'one or two':cap===3?'two or three':`two to ${cap}`}.`];
 const last=view.events.at(-1);
 // Said while it is news: not once a later reply changed something else.
 if(last&&last.at>=(view.lastUpdate??0))lines.push(NOTEBOOK_EVENTS[last.kind](last.at,cap));
 if(view.dropped)lines.push(`${view.dropped} ${view.dropped===1?'line was':'lines were'} left out: about a truth that is not in the notebook, or unreadable.`);
 return note(esc(lines.join(' ')));
}
function truthCard(state,t){
 const mark=`data-id="${esc(t.id)}" data-mark="${esc(truthMark(t))}"`,covered=truthCovered(t),shown=!covered||truthOpen(state,t),act=(label,action,cls='')=>btn(label,`story:${action}`,mark,`btn small ${cls}`.trim());
 const story=t.origin==='story'?`<span class="s-truth-origin">${icon('spark')}Added by the story${Number.isSafeInteger(t.addedAt)?` · reply ${esc(t.addedAt)}`:''}</span>`:'';
 const fact=(label,text)=>text?`<p><span>${label}</span>${esc(text)}</p>`:'';
 const top=`<div class="s-truth-top"><span class="s-truth-number">${esc(t.id)}</span>${badge(t.past?'Filed away':'Hidden',t.past?'success':'neutral')}${t.past&&!shown?badge('Settled off screen','neutral'):''}${story}<span class="s-clue-count">${t.clues.length} ${t.clues.length===1?'clue':'clues'} planted</span></div>`;
 if(!shown)return `<article class="s-truth-card ${t.past?'is-past':''}">${top}<div class="s-truth-locked"><div class="s-blur-lines" aria-hidden="true"><i></i><i></i><i></i></div>${act(`${icon('eye')} Show this truth`,'truth-show')}</div></article>`;
 return `<article class="s-truth-card ${t.past?'is-past':''}">${top}<h3>${esc(t.truth)}</h3><div class="s-truth-facts">${filedLine(t)}${fact('Hidden from',t.hiddenFrom)}${fact('Comes out when',t.when)}${fact('What it changes',t.changes)}</div>`+
  `<details class="s-clue-details"><summary>Clues planted ${icon('chevron-down')}</summary>${t.clues.length?t.clues.map(c=>`<p><span>Reply ${esc(c.turn)}</span>${esc(c.text)}</p>`).join(''):'<p>No clues planted yet.</p>'}${fact('Clue ideas',t.clueIdeas)}</details>`+
  `<div class="s-card-actions">${act('Edit','truth-edit')}${act(t.past?'Activate again':'File away',t.past?'truth-activate':'truth-reveal')}${covered?act('Hide','truth-hide','secondary'):''}${act('Delete','truth-delete','text-danger')}</div></article>`;
}
function renderNotebook(state){
 const view=notebookView(state),entries=view.truths;
 const page=state.subtabs.notebook||'active',cap=notebookCap(get(state,'notebook.maxTruths',3)),tracking=get(state,'notebook.tracking',false)===true;
 const live=entries.filter(e=>!e.past).length,filed=entries.length-live;
 const at=t=>Number.isSafeInteger(t.resolved?.at)?t.resolved.at:Infinity;
 const list=page==='past'?entries.map((t,i)=>[t,i]).filter(([t])=>t.past).sort((a,b)=>at(b[0])-at(a[0])||b[1]-a[1]).map(([t])=>t):entries.filter(e=>!e.past);
 const trackingRow=`<div class="setting-row"><div class="setting-copy"><span class="setting-label">Let the story keep the notebook</span><p>The story writes its own hidden truths, plants clues for them and reports when somebody finds one out or it comes out. What came out is filed away, and a new truth may take its place.</p></div><button type="button" class="switch ${tracking?'on':''}" role="switch" aria-checked="${tracking}" aria-label="Let the story keep the notebook" data-action="story:notebook-tracking"><span></span></button></div>`;
 const capRow=field('Story secrets kept live',`<span class="select-wrap"><select name="notebookCap" data-notebook-cap aria-label="Story secrets kept live">${Array.from({length:10},(_,i)=>i+1).map(n=>`<option value="${n}" ${n===cap?'selected':''}>${n}</option>`).join('')}</select>${icon('chevron-down')}</span>`,'Default 3. Lowering it keeps existing truths; no new ones are added until fewer are live.');
 const covered=list.some(truthCovered);
 return `<div class="s-notebook-intro"><div class="s-notebook-mark">${icon('book')}</div><div><span class="eyebrow">THE THINGS A STORY KEEPS</span><h3>Every secret needs its moment.</h3><p>Keep hidden truths, follow their clues, and let revelations land when the story is ready.</p></div>${badge(state.host ? 'Chat notebook' : 'Sample notebook')}</div>`+
 card('The author’s notebook','What is true behind the scenes, and who does not know it yet.',trackingRow+capRow+notebookStatus(state,view,cap,live)+`<div class="s-card-actions">${btn(`${icon('eye')} See what the AI receives`,'story:notebook-prompt','','btn secondary')}</div>`)+
 bar(subnav('notebook',[{id:'active',label:`Active · ${live}`},{id:'past',label:`Filed away · ${filed}`}],state,'active')+btn(`${icon('plus')} Add a truth`,'story:truth-new','','btn primary'))+
 (covered?note(page==='past'?'What was settled off screen has not been on the page yet. Choose “Show this truth” to read it anyway.':'Hidden truths contain story spoilers. Choose “Show this truth” when you want to inspect one.'):'')+
 `<div class="s-truths">${list.length?list.map(t=>truthCard(state,t)).join(''):`<div class="s-empty">${icon('book')}<h3>${page==='past'?'Nothing filed away yet':'A blank page'}</h3><p>${page==='past'?'Truths that came out are filed here, with how they were resolved.':tracking&&state.host?filed?'Every truth has come out. The story may write a new one with one of the next replies, and you can add your own.':'The story writes its first truths with the next reply. You can add your own as well.':'Add a truth to begin shaping the mystery.'}</p></div>`}</div>`;
}
// The live-truth limit, chosen from a list so it can never leave 1 to 10.
export function handleStoryChange(event,api){
 const el=event?.target;
 if(!el?.matches?.('[data-notebook-cap]'))return false;
 const cap=notebookCap(el.value);
 // Story additions were judged against the old limit; keep them as they are.
 absorbNotebook(api);
 values(api)['notebook.maxTruths']=cap;changed(api,`Up to ${cap} ${cap===1?'truth':'truths'} kept live.`);
 return true;
}

function values(api){return api.state.values;}
function changed(api,msg){api.changed();api.render();if(msg)api.toast(msg);}
function modalField(name,label,value='',type='text',hint='',max=65536){return `<label class="s-modal-field"><span>${esc(label)}</span>${type==='textarea'?`<textarea name="${esc(name)}" rows="3" maxlength="${max}" placeholder="${esc(hint)}">${esc(value)}</textarea>`:`<input name="${esc(name)}" type="${esc(type)}" value="${esc(value)}" maxlength="${max}" placeholder="${esc(hint)}">`}</label>`;}
function modalSelect(name,label,options,value){return `<label class="s-modal-field"><span>${esc(label)}</span><select name="${esc(name)}">${options.map(o=>{const v=typeof o==='string'?o:o.value;return `<option value="${esc(v)}" ${v===value?'selected':''}>${esc(typeof o==='string'?o:o.label)}</option>`;}).join('')}</select></label>`;}
const dialogOf = el => el.closest('dialog') || document.querySelector('dialog[open]') || el.closest('[role="dialog"]') || document;
// Bounded to the workspace schema limit so an editor can never create state that blocks saving.
const read = (root,name) => (root.querySelector(`[name="${esc(name)}"]`)?.value?.trim() || '').slice(0,65536);
const footer = (label,action,extra='') => btn('Cancel','close-modal','','btn secondary')+btn(label,action,extra,'btn primary');

function canActivateTruth(api) {
 const active = notebookView(api.state).truths.filter(entry => !entry.past).length;
 if(active < notebookCap(get(api.state,'notebook.maxTruths',3)))return true;
 api.toast('The live truth limit is full. Raise the limit or file a truth away.');
 return false;
}

function truthEditor(api,t={}){
 api.modal({title:t.id?'Edit hidden truth':'Add a truth',body:`<div class="s-modal-form" data-truth-id="${esc(t.id||'')}"${t.id?` data-mark="${esc(truthMark(t))}" data-hidden="${esc(t.hiddenFrom)}"`:''}>${modalField('truth','Truth',t.truth||'','textarea','What is true behind the scenes?',NOTEBOOK_LIMITS.truth)}${modalField('hiddenFrom','Hidden from',t.hiddenFrom||'','text','Names separated by commas; include the reader if needed',NOTEBOOK_LIMITS.names)}${modalField('when','Comes out when',t.when||'','textarea','',NOTEBOOK_LIMITS.field)}${modalField('changes','What it changes',t.changes||'','textarea','',NOTEBOOK_LIMITS.field)}${modalField('clueIdeas','Clue ideas',t.clueIdeas||'','textarea','',NOTEBOOK_LIMITS.field)}</div>`,footer:footer('Save truth','story:truth-save')});
}
// A meter or number starts at a number: "75%" is 75, "full" a meter's maximum.
export function startNumber(raw,max=null){const text=String(raw??'').trim();let n=/^(?:full|max(?:imum)?)$/i.test(text)&&max!==null?max:Number.parseFloat(text.replace(/,/g,''));if(!Number.isFinite(n))n=0;return max===null?n:Math.max(0,Math.min(max,n));}
// Bonds rows also choose how fast the field may change (see bonds-model.js).
function statRow(f,id=''){const pace=id==='bonds'?`<select aria-label="Pace" name="stat-pace">${Object.entries(PACES).map(([key,item])=>`<option value="${key}" ${key===paceOf(f)?'selected':''}>${item.label}</option>`).join('')}</select>`:'';return `<div class="s-stat-edit-row ${id==='bonds'?'has-pace':''}"><input aria-label="Field name" name="stat-label" value="${esc(f.label||'')}" placeholder="Field name"><select aria-label="Field type" name="stat-type">${['meter','number','text','list'].map(t=>`<option ${t===(f.type||'meter')?'selected':''}>${t}</option>`).join('')}</select><input aria-label="Maximum" name="stat-max" type="number" value="${esc(f.max??100)}" placeholder="Max"><input aria-label="Starting value" name="stat-start" value="${esc(f.start??0)}" placeholder="Start">${pace}${btn(icon('x'),'story:stat-remove','aria-label="Remove field"','btn icon-btn small')}</div>`;}
function fieldsEditor(api,id){
 const fields=get(api.state,`blockFields.${id}`,[]);
 api.modal({title:id==='bonds'?'Bonds fields':'Character Sheet fields',body:`<div class="s-modal-form" data-stat-block="${esc(id)}"><p>Choose which fields to display and their starting values.</p><div class="s-preset-chips">${(id==='bonds'?['Romance','Competitive bond','Social']:['RPG','Survival']).map(x=>btn(`${x} pack`,'story:stat-pack',`data-pack="${x}"`,'s-chip')).join('')}</div>${id==='bonds'?'<p class="s-pack-note">Bonds are tracked for each character, about you. The Competitive bond pack tracks Respect, Fear and Grudge instead; it is separate from the Rivals page. Pace sets how fast the story may change a meter or number: Slow is built over many scenes, Quick can flare up within one.</p>':''}<div class="s-stat-labels ${id==='bonds'?'has-pace':''}"><span>Field</span><span>Type</span><span>Max</span><span>Start</span>${id==='bonds'?'<span>Pace</span>':''}</div><div class="s-stat-edit-list">${fields.map(f=>statRow(f,id)).join('')}</div>${btn(`${icon('plus')} Add field`,'story:stat-add','','btn secondary')}</div>`,footer:footer('Save fields','story:stat-save')});
}

export function handleStoryAction(action,el,api){
 if(!action.startsWith('story:'))return false;
 if(handleBlockAction(action,el,api))return true;
 const a=action.slice(6),v=values(api),id=el.dataset.id;
 if(a==='request-report'){
   if (!api.state.nativeMode || !api.requestStoryUpdate) return true;
   Promise.resolve(api.requestStoryUpdate(el.dataset.kind)).then(queued => api.toast(queued
     ? 'Update requested for your next story reply.'
     : 'Select the matching Radiance Within preset and try again before starting a reply.'))
     .catch(() => api.toast('This chat is unavailable. Reopen the workspace to try again.'));
 } else if(a==='review-public-world'){
   if(!api.state.nativeMode||!api.queuePublicContext)return true;
   const row=api.state.host?.storyUpdates?.world?.find(r=>r.sourceId===el.dataset.source&&r.field===el.dataset.field&&r.revision===el.dataset.revision);
   if(!shareableWorld(row)){api.toast('This observation is unavailable.');return true;}
   const fact=`${row.field}: ${row.value}`,attrs=reportAttrs(row)+` data-value="${esc(row.value)}" data-kind="world"`;
   api.modal({title:'Review factual context',body:`<p>Confirm that this observation was publicly revealed in the story. Only the reviewed fact goes into the next normal reply with this preset. Each character still needs their own source of knowledge.</p><blockquote>${esc(fact)}</blockquote>`,footer:footer('Use for one reply','story:queue-public-context',attrs)});
 } else if(a==='cancel-public-context'){
   if(!api.state.nativeMode||!api.queuePublicContext)return true;
   Promise.resolve(api.queuePublicContext({kind:'cancel'})).then(canceled=>api.toast(canceled?'One-turn context cancelled.':'The selection has expired.'));
 } else if(a==='queue-public-context'){
   if(!api.state.nativeMode||!api.queuePublicContext)return true;
   const choice={kind:'world',sourceId:el.dataset.source,revision:el.dataset.revision,field:el.dataset.field,value:el.dataset.value};
   api.closeModal();
   Promise.resolve(api.queuePublicContext(choice)).then(queued=>api.toast(queued?'Public observation queued for one reply.':'The source, publication status, or selected preset could not be verified.')).catch(()=>api.toast('Reopen this chat workspace to try again.'));
 } else if(['review-report','approve-report','withdraw-report'].includes(a)){
   if(foldQuestApprovals(api.state))api.changed();
   const row=findReport(api.state,el);
   if(a==='withdraw-report'){
     if(!row||!approvedFor(api.state,row)){api.toast('This approval was already withdrawn.');api.render();return true;}
     const result=withdrawReport(api.state,row);
     changed(api,result==='reverted'?'Approval withdrawn. The quest progress was put back.':result==='kept'?'Approval withdrawn. The quest changed since then, so its progress was kept.':'Approval withdrawn.');
     return true;
   }
   const candidate=row&&reportCandidate(api.state,row);
   if(!row||!candidate){api.toast('The source or manual record has changed. Reopen the report.');return true;}
   if(a==='review-report'){
     api.modal({title:'Review reply evidence',body:`<blockquote>${esc(row.quote)}</blockquote><p>${esc(candidate.label)}</p><p>${candidate.kind==='quest'?'Approving saves this progress into the quest. You can withdraw it later while nothing else has changed on that objective.':'This change appears in the tracker while the approved reply, swipe, and manual baseline still match.'}</p>`,footer:footer('Approve change','story:approve-report',reportAttrs(row)+` data-baseline="${esc(candidate.baseline)}"`)});
   } else if(a==='approve-report'){
     if(candidate.baseline!==el.dataset.baseline||!approveReport(api.state,row)){api.toast('Unable to approve this change. Check the manual record and saved approvals.');return true;}
     api.closeModal();changed(api,candidate.kind==='quest'?'Reply progress saved to the quest.':'Reply change approved.');
   }
 } else if(a==='manage-reports'){
   const kind=el.dataset.kind;
   if(!['quest','body'].includes(kind))return true;
   api.modal({title:'Withdraw saved approvals?',body:kind==='quest'?'<p>This removes the saved approvals for quests, including approvals for inactive replies. Progress they added is put back where nothing else has changed on that objective since.</p>':'<p>This restores the manual view for this tracker and removes its saved approvals, including approvals for inactive sources.</p>',footer:footer('Withdraw tracker approvals','story:clear-reports',`data-kind="${kind}"`)});
 } else if(a==='clear-reports'){
   const kind=el.dataset.kind;
   if(!['quest','body'].includes(kind))return true;
   const {reverted,kept}=withdrawTrackerReports(api.state,kind);
   api.closeModal();changed(api,kind!=='quest'||!reverted&&!kept?'Tracker approvals withdrawn.':`Quest approvals withdrawn. ${reverted?`Progress was put back on ${reverted} objective${reverted===1?'':'s'}.`:''}${reverted&&kept?' ':''}${kept?`${kept} change${kept===1?' was':'s were'} kept because the quest changed since.`:''}`);
 } else if(a==='block-fields')fieldsEditor(api,id);
 else if(a==='stat-add'){const d=dialogOf(el);d.querySelector('.s-stat-edit-list').insertAdjacentHTML('beforeend',statRow({label:'',type:'meter',max:100,start:0},d.querySelector('[data-stat-block]')?.dataset.statBlock));}
 else if(a==='stat-remove')el.closest('.s-stat-edit-row')?.remove();
 else if(a==='stat-pack'){
   const packs={Romance:storyDefaults['blockFields.bonds'],'Competitive bond':[{label:'Respect',type:'meter',max:100,start:20,pace:'slow'},{label:'Fear',type:'meter',max:100,start:0,pace:'steady'},{label:'Grudge',type:'meter',max:100,start:0,pace:'steady'}],Social:[{label:'Reputation',type:'meter',max:100,start:50,pace:'slow'},{label:'Suspicion',type:'meter',max:100,start:0,pace:'steady'}],RPG:storyDefaults['blockFields.sheet'],Survival:[{label:'Hunger',type:'meter',max:100,start:0},{label:'Thirst',type:'meter',max:100,start:0},{label:'Warmth',type:'meter',max:100,start:100},{label:'Injuries',type:'text',start:'none'}]};const d=dialogOf(el),block=d.querySelector('[data-stat-block]')?.dataset.statBlock;d.querySelector('.s-stat-edit-list').innerHTML=(packs[el.dataset.pack]||[]).map(f=>statRow(f,block)).join('');
 } else if(a==='stat-save'){
   const d=dialogOf(el),key=d.querySelector('[data-stat-block]')?.dataset.statBlock;const rows=[...d.querySelectorAll('.s-stat-edit-row')].map(row=>{const type=['meter','number','text','list'].includes(read(row,'stat-type'))?read(row,'stat-type'):'meter',raw=read(row,'stat-start'),max=Math.max(1,Number(read(row,'stat-max'))||100);const pace=key==='bonds'&&Object.hasOwn(PACES,read(row,'stat-pace'))?{pace:read(row,'stat-pace')}:{};if(type==='meter')return {label:read(row,'stat-label'),type,max,start:startNumber(raw,max),...pace};if(type==='number')return {label:read(row,'stat-label'),type,start:startNumber(raw),...pace};return {label:read(row,'stat-label'),type,start:raw};}).filter(f=>f.label);v[`blockFields.${key}`]=rows;api.closeModal();changed(api,'Block fields saved.');
 } else if(a==='truth-new'){if(notebookView(api.state).truths.length>=100){api.toast('The notebook holds up to 100 truths. Delete a filed truth first.');return true;}if(canActivateTruth(api))truthEditor(api);}
 else if(a==='truth-edit'){const t=truthFor(api,el);if(t)truthEditor(api,t);}
 else if(a==='notebook-tracking'){
   const on=get(api.state,'notebook.tracking',false)===true;
   // Turning tracking off keeps what the story has done so far.
   if(on)absorbNotebook(api);
   v['notebook.tracking']=!on;changed(api,on?'The Notebook is paused for this chat. What the story wrote so far is kept.':api.state.host?'The story keeps the notebook in this chat.':'The Notebook is on. It runs in a chat.');
 } else if(a==='notebook-prompt'){
   const view=notebookView(api.state),cap=notebookCap(get(api.state,'notebook.maxTruths',3));
   const status=!api.state.host?'<p>In a chat this is added to each story reply while the Notebook is on.</p>':get(api.state,'notebook.tracking',false)!==true?'<p>The Notebook is paused, so nothing is sent until you turn it on.</p>':api.state.host.releaseStatus?.state==='not-selected'?'<p>Nothing is sent: Radiance Within does not run with the preset selected in SillyTavern.</p>':'<p>This is added to each story reply in this chat.</p>';
   api.modal({title:'What the AI receives',size:'wide',body:`${note('This shows every live truth and what came out lately, so it contains spoilers.')}${status}<pre class="s-notebook-prompt">${esc(notebookPrompt(view.truths,{cap,nextId:view.nextId,user:notebookUser(api.state),latest:api.state.host?.notebook?.latest??null,seeds:get(api.state,'seeds.enabled',true)!==false&&get(api.state,'seeds.planting',true)!==false}))}</pre>`,footer:btn('Close','close-modal','','btn secondary')});
 }
 else if(a==='truth-show'){
   const t=truthFor(api,el);if(!t)return true;
   api.modal({title:'Open this hidden truth?',body:'<p>This reveals a story spoiler. It will stay open until you hide it again.</p>',footer:footer('Show this truth','story:truth-show-confirm',`data-id="${esc(t.id)}" data-mark="${esc(truthMark(t))}"`)});
 } else if(a==='truth-show-confirm'){
   const t=truthFor(api,el);if(!t)return true;
   openTruth(api,t);api.closeModal();changed(api);
 } else if(a==='truth-hide'){
   closeTruth(api,id);changed(api);
 } else if(a==='truth-save'){
   const d=dialogOf(el),root=d.querySelector('[data-truth-id]'),text=read(d,'truth');if(!text){api.toast('Write the truth before saving it.');return true;}
   if(!root)return true;
   const old=root.dataset.truthId?truthFor(api,root):null;
   if(root.dataset.truthId&&!old)return true;
   if(!old&&notebookView(api.state).truths.length>=100){api.toast('The notebook holds up to 100 truths. Delete a filed truth first.');return true;}
   if(!old&&!canActivateTruth(api))return true;
   absorbNotebook(api);
   const entries=get(api.state,'demo.notebook',[]);
   // A new id is never one that was given out before, even to a deleted truth.
   const fresh=old?null:nextTruthId(entries,get(api.state,'notebook.nextId',0));
   if(fresh)v['notebook.nextId']=fresh.number;
   // Somebody the story let in on it while the editor was open stays in on it.
   const typed=read(d,'hiddenFrom'),hiddenFrom=old&&root.dataset.hidden!==undefined&&typed===root.dataset.hidden.trim()?old.hiddenFrom:typed;
   const next={...(old||{}),id:old?.id||fresh.id,truth:text,hiddenFrom,when:read(d,'when'),changes:read(d,'changes'),clueIdeas:read(d,'clueIdeas'),clues:old?.clues||[],past:old?.past||false};
   v['demo.notebook']=old?entries.map(t=>t.id===old.id?next:t):[...entries,next];closeTruth(api,next.id);openTruth(api,next);api.closeModal();changed(api,'Truth saved.');
 } else if(a==='truth-reveal'||a==='truth-activate'){
   const t=truthFor(api,el,a==='truth-activate');if(!t)return true;
   if(a==='truth-activate'&&!canActivateTruth(api))return true;
   absorbNotebook(api);
   const latest=api.state.host?.notebook?.latest,{resolved,...rest}=t;
   const next=a==='truth-reveal'?{...rest,past:true,resolved:{how:'user',note:'',...(Number.isSafeInteger(latest)&&latest>0?{at:latest}:{})}}:{...rest,past:false,hiddenFrom:t.hiddenFrom.trim()||`${notebookUser(api.state)||'{{user}}'}, the reader`};
   v['demo.notebook']=get(api.state,'demo.notebook',[]).map(item=>item.id===t.id?next:item);
   if(a==='truth-activate')openTruth(api,next);
   changed(api,a==='truth-reveal'?'Truth filed away.':'Truth is active again.');
 } else if(a==='truth-delete'){
   const t=truthFor(api,el);if(!t)return true;
   api.modal({title:'Delete this truth?',body:'<p>This removes the truth and its clue history from this notebook.</p>',footer:footer('Delete truth','story:truth-delete-confirm',`data-id="${esc(t.id)}" data-mark="${esc(truthMark(t))}"`)});
 } else if(a==='truth-delete-confirm'){
   const t=truthFor(api,el);if(!t)return true;
   const view=absorbNotebook(api);
   v['notebook.nextId']=Math.max(view.nextId,truthNumber(t.id)||0,get(api.state,'notebook.nextId',0));
   v['demo.notebook']=get(api.state,'demo.notebook',[]).filter(item=>item.id!==t.id);closeTruth(api,t.id);api.closeModal();changed(api,'Truth deleted.');
 } else return false;
 return true;
}
