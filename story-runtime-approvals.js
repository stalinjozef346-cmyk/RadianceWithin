import { getQuests,setQuests,withQuestProgress } from './ui/quest-model.js';
import { BODY_CONDITIONS,BODY_ORGANS,BODY_REGIONS,getBodyRecords } from './ui/body-state-model.js';

const key='storyReports.approvals';
const limit=128;
const id=value=>typeof value==='string'&&/^[0-9a-f]{32}$/.test(value);
const revision=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const recordId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(value)&&!['__proto__','prototype','constructor'].includes(value);
const amount=value=>Number.isSafeInteger(value)&&value>=0&&value<=1000000;
const position=value=>value===null||(Number.isSafeInteger(value)&&value>=0);
const same=(a,b)=>a.sourceId===b.sourceId&&a.field===b.field;
const word=value=>String(value).trim().toLowerCase();
const properties=['sourceId','revision','kind','field','value','baseline'];
const ongoing=new Set(['active','ready']);
const place=value=>Number.isSafeInteger(value)&&value>=0?value:null;

// An approved quest change is saved into the quest. `applied` keeps the link
// that lets Withdraw or Undo put the old count back while nothing else changed:
// JSON [questId, objectiveId, from, to, message index or null, swipe or null].
export function parseApplied(text) {
  if(typeof text!=='string'||text.length>1000)return null;
  let data;
  try { data=JSON.parse(text); } catch { return null; }
  if(!Array.isArray(data)||data.length!==6||!recordId(data[0])||!recordId(data[1])||!amount(data[2])||!amount(data[3])||data[2]>data[3]||!position(data[4])||!position(data[5]))return null;
  return {quest:data[0],objective:data[1],from:data[2],to:data[3],index:data[4],swipe:data[5]};
}
const appliedText=(quest,objective,from,to,row)=>JSON.stringify([quest,objective,from,to,place(row?.index),place(row?.swipe)]);

export function normalizeStoryApprovals(value,{strict=false}={}) {
  if (!Array.isArray(value)||value.length>limit) {
    if(strict)throw new TypeError('Invalid number of approved reply changes.');
    return [];
  }
  const result=[];
  for (const item of value) {
    if (!id(item?.sourceId)||!revision(item.revision)||!['quest','body'].includes(item.kind)
      || !['field','value','baseline'].every(name=>typeof item[name]==='string'&&item[name].length>0&&item[name].length<=1000)) {
      if(strict)throw new TypeError('Invalid approved reply change.');
      continue;
    }
    if(result.some(a=>same(a,item)))continue;
    const approval=Object.fromEntries(properties.map(name=>[name,item[name]]));
    if(Object.prototype.hasOwnProperty.call(item,'applied')) {
      if(item.kind==='quest'&&parseApplied(item.applied))approval.applied=item.applied;
      else if(strict)throw new TypeError('Invalid saved reply progress.');
    }
    result.push(approval);
  }
  return result;
}

// A candidate can be applied only to one unambiguous, existing manual record.
// An objective count is absolute. Conditions never determine injury severity.
// Only quests in progress are matched, so an old completed bounty with the same
// objective text cannot block a repeated one.
export function reportCandidate(state,row) {
  if(!state.nativeMode||row?.trackerWitness!==true||!id(row.sourceId)||!revision(row.revision))return null;
  if(row.kind==='quest') {
    const fraction=/^(0|[1-9]\d{0,6})\s*\/\s*([1-9]\d{0,6})$/.exec(row.value);
    if(!fraction)return null;
    if(![' is ',' now reads ',' stands at ',' now stands at ',': '].some(link=>word(row.quote)===word(row.field+link+row.value+'.')))return null;
    const matches=[];
    for(const quest of getQuests(state)) {
      if(quest.status!=='active')continue;
      for(const objective of quest.objectives) {
        if(word(objective.text)===word(row.field))matches.push({quest,objective});
      }
    }
    if(matches.length!==1)return null;
    const {quest,objective}=matches[0], count=Number(fraction[1]);
    if(objective.target!==Number(fraction[2])||count<=objective.current||count>objective.target)return null;
    return {kind:'quest',quest:quest.id,objective:objective.id,count,
      label:`Set ${quest.title} · ${objective.text} to ${count}/${objective.target}`,
      baseline:JSON.stringify([quest.id,objective.id,quest.status,objective.current,objective.target])};
  }
  if(row.kind!=='body'||state.values['bodyState.enabled']===false)return null;
  const condition=BODY_CONDITIONS.find(item=>word(item.label)===word(row.value));
  if(!condition)return null;
  if(![' is ',' remains ',' has a ',' has an '].some(link=>word(row.quote)===word('Your '+row.field+link+row.value+'.')))return null;
  const matches=[];
  for(const [collection,parts] of [['regions',BODY_REGIONS],['organs',BODY_ORGANS]]) {
    for(const part of parts)if(word(part.label)===word(row.field))matches.push({part,collection});
  }
  if(matches.length!==1)return null;
  const {part,collection}=matches[0];
  const record=getBodyRecords(state,collection).find(item=>item.id===part.id);
  if(!record||record.conditions.includes(condition.id))return null;
  return {kind:'body',collection,part:part.id,condition:condition.id,label:`Add ${condition.label} to ${part.label}`,
    baseline:JSON.stringify([part.id,collection,record.severity,[...record.conditions].sort()])};
}

export function approvedFor(state,row) {
  return (state.values[key]??[]).find(a=>same(a,row));
}
const liveRow=(rows,approval)=>rows.find(row=>same(row,approval)&&row.revision===approval.revision&&row.kind===approval.kind&&row.value===approval.value);
// The updated quest moves to the front, so the journal can list the most recently changed first.
const putFirst=(records,record)=>[record,...records.filter(item=>item.id!==record.id)];

// Approvals saved before progress was stored in the quest are folded in once,
// with the same rules the display layer used: the reply and swipe must still be
// active and the quest must still match the approved baseline.
export function foldQuestApprovals(state) {
  const approvals=state?.values?.[key];
  if(!state?.nativeMode||!Array.isArray(approvals)||!approvals.some(a=>a.kind==='quest'&&!a.applied))return false;
  const rows=state.host?.storyUpdates?.reports??[];
  let records=getQuests(state), folded=false;
  const next=approvals.map(approval=>{
    if(approval.kind!=='quest'||approval.applied)return approval;
    const row=liveRow(rows,approval), candidate=row&&reportCandidate(state,row);
    if(!candidate||candidate.kind!=='quest'||candidate.baseline!==approval.baseline)return approval;
    const quest=records.find(item=>item.id===candidate.quest), objective=quest?.objectives.find(item=>item.id===candidate.objective);
    if(!objective)return approval;
    const from=objective.current, to=Math.max(from,candidate.count);
    try { if(to!==from)records=records.map(item=>item.id===quest.id?withQuestProgress(item,objective.id,to):item); }
    catch { return approval; }
    folded=true;
    return {...approval,applied:appliedText(quest.id,objective.id,from,to,row)};
  });
  if(!folded)return false;
  setQuests(state,records);
  state.values[key]=next;
  return true;
}

export function approveReport(state,row) {
  const candidate=reportCandidate(state,row);
  if(!candidate)return false;
  let existing=(state.values[key]??[]).filter(a=>!same(a,row));
  if(existing.length>=limit) {
    // Applied approvals are already part of the quest; the oldest one only loses its Undo link.
    const oldest=existing.findIndex(a=>a.applied);
    if(oldest<0)return false;
    existing=existing.filter((_,index)=>index!==oldest);
  }
  const {sourceId,revision,kind,field,value}=row;
  const approval={sourceId,revision,kind,field,value,baseline:candidate.baseline};
  if(candidate.kind==='quest') {
    const records=getQuests(state), quest=records.find(item=>item.id===candidate.quest);
    const from=quest.objectives.find(item=>item.id===candidate.objective).current;
    setQuests(state,putFirst(records,withQuestProgress(quest,candidate.objective,candidate.count)));
    approval.applied=appliedText(quest.id,candidate.objective,from,candidate.count,row);
  }
  state.values[key]=[...existing,approval];
  return true;
}

// Puts the count from before the approval back, but only while the quest is
// still in progress and the objective still shows the approved count.
function revertApplied(state,approval) {
  const applied=parseApplied(approval.applied);
  if(!applied)return 'kept';
  let baseline=null;
  try { baseline=JSON.parse(approval.baseline); } catch {}
  const records=getQuests(state), quest=records.find(item=>item.id===applied.quest), objective=quest?.objectives.find(item=>item.id===applied.objective);
  if(!objective||!ongoing.has(quest.status)||objective.current!==applied.to||(Array.isArray(baseline)&&baseline[4]!==objective.target))return 'kept';
  if(applied.from===applied.to)return 'none';
  try { setQuests(state,putFirst(records,withQuestProgress(quest,objective.id,applied.from))); return 'reverted'; }
  catch { return 'kept'; }
}
export function canUndoApplied(state,approval) {
  const applied=parseApplied(approval?.applied);
  if(!applied||applied.from===applied.to)return false;
  let baseline=null;
  try { baseline=JSON.parse(approval.baseline); } catch {}
  const quest=getQuests(state).find(item=>item.id===applied.quest), objective=quest?.objectives.find(item=>item.id===applied.objective);
  return !!objective&&ongoing.has(quest.status)&&objective.current===applied.to&&(!Array.isArray(baseline)||baseline[4]===objective.target);
}

// Returns 'reverted', 'kept' (the quest changed since, so its progress stays),
// 'none' (nothing to put back) or null (not a saved quest change).
export function withdrawReport(state,row) {
  const approvals=state.values[key]??[];
  const approval=approvals.find(a=>same(a,row));
  state.values[key]=approvals.filter(a=>!same(a,row));
  return approval?.applied?revertApplied(state,approval):null;
}
export function withdrawTrackerReports(state,kind) {
  const approvals=state.values[key]??[];
  const reverted=new Set();
  let kept=0;
  // Newest first, so a chain such as 2→3→4 steps back to 2.
  for(const approval of [...approvals].reverse()) {
    if(approval.kind!==kind||!approval.applied)continue;
    const result=revertApplied(state,approval), applied=parseApplied(approval.applied);
    if(result==='reverted'&&applied)reverted.add(`${applied.quest}/${applied.objective}`);
    else if(result==='kept')kept++;
  }
  state.values[key]=approvals.filter(a=>a.kind!==kind);
  // reverted counts objectives; kept counts approvals whose progress stayed.
  return {reverted:reverted.size,kept};
}

// Reply progress that is still the objective's latest change, keyed "quest/objective".
export function questReplyMarks(state) {
  const marks=new Map();
  if(!state?.nativeMode)return marks;
  for(const approval of state.values?.[key]??[]) {
    if(approval.kind!=='quest')continue;
    const applied=parseApplied(approval.applied);
    if(!applied||applied.from===applied.to)continue;
    marks.set(`${applied.quest}/${applied.objective}`,{...applied,sourceId:approval.sourceId,field:approval.field,undo:canUndoApplied(state,approval)});
  }
  return marks;
}

export function withApprovedReports(state) {
  if(!state.nativeMode||!state.values[key]?.length)return state;
  const rows=state.host?.storyUpdates?.reports??[];
  const values={...state.values};
  const result={...state,values};
  for(const row of rows) {
    const approval=approvedFor(state,row);
    // An applied approval is already saved in the quest.
    if(!approval||approval.applied||approval.revision!==row.revision||approval.kind!==row.kind||approval.value!==row.value)continue;
    const candidate=reportCandidate(state,row);
    if(!candidate||candidate.baseline!==approval.baseline)continue;
    if(candidate.kind==='quest') {
      setQuests(result,getQuests(result).map(q=>{
        if(q.id!==candidate.quest||q.objectives.find(o=>o.id===candidate.objective)?.current>=candidate.count)return q;
        return withQuestProgress(q,candidate.objective,candidate.count);
      }));
    } else {
      values['bodyState.'+candidate.collection]=getBodyRecords(result,candidate.collection).map(part=>
        part.id===candidate.part&&!part.conditions.includes(candidate.condition)?{...part,conditions:[...part.conditions,candidate.condition]}:part);
    }
  }
  return result;
}
