import { esc } from './ui.js';
import { REGION_PATHS, BONE_ART, FRACTURE_PATHS, REGION_MARKERS } from './body-skeleton-art.js';
import { ORGAN_ART } from './body-organ-art.js';
import { BODY_REGIONS, BODY_ORGANS, INJURY_LEVELS, UNASSESSED, BODY_CONDITIONS, getBodyRecords } from './body-state-model.js';

// Original, stylized SVG artwork for a fictional roleplay UI. No medical inference.
const CONDITION_ART = {
 bleeding:'<path d="M12 3s-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11Z"/><path d="M9 14c0 2 1 3 3 3"/>',
 fracture:'<path d="m4 4 5 4 1 4-4-1-4-5M20 20l-5-4-1-4 4 1 4 5M14 3l-3 5 5 2-5 6"/>',
 infection:'<circle cx="12" cy="12" r="5"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3M10 11h.01M14 13h.01M13 9h.01"/>',
 bandaged:'<path d="m4 9 5-5a3 3 0 0 1 4 0l7 7a3 3 0 0 1 0 4l-5 5a3 3 0 0 1-4 0L4 13a3 3 0 0 1 0-4Z"/><path d="m8 7 9 9m-10-5 6 6M11 7l6 6"/>',
 healing:'<path d="m12 2 2.5 6.5L21 11l-6.5 2.5L12 20l-2.5-6.5L3 11l6.5-2.5Z"/><path d="M20 17v5m-2.5-2.5h5"/>',
 burn:'<path d="M13 2c2 7-5 7-3 12 2-1 3-3 3-5 5 4 7 6 5 10-2 4-10 4-12-1-2-5 1-9 7-16Z"/>',
 treated:'<path d="M7 3h10v5h5v8h-5v5H7v-5H2V8h5Z"/><path d="m8 12 3 3 5-6"/>',
 lost:'<path d="m6 6 12 12M6 18 18 6"/><circle cx="12" cy="12" r="10"/>',
};
// Badge glyph tints: injuries keep warm/alert tones, care conditions stay calm.
const CONDITION_TINT = { bleeding:'#FF8E97', infection:'#D8BEFF', burn:'#FFB27A', fracture:'#F3DDB0', bandaged:'#C5E9F1', treated:'#C5E9F1', healing:'#C5EAAF' };
const conditionLabel = id => BODY_CONDITIONS.find(item => item.id === id)?.label || (id === 'lost' ? 'Lost / unresponsive' : 'Condition');
export const injuryLevel = id => INJURY_LEVELS.find(item => item.id === id) || UNASSESSED;
export function conditionIcon(id, cls = '') {
 return `<svg class="icon bd-condition-icon ${esc(cls)}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CONDITION_ART[id] || CONDITION_ART.treated}</svg>`;
}

const mirrorPath = id => id === 'left_arm' ? 'right_arm' : id === 'left_leg' ? 'right_leg' : id;
const mirror = id => id.startsWith('left_') ? ' transform="translate(480 0) scale(-1 1)"' : '';
const n1 = value => Math.round(value * 10) / 10;
// Posterior organs render first; the heart and stomach remain in front.
const ORGAN_ORDER = ['brain','right_eye','left_eye','right_kidney','left_kidney','right_lung','left_lung','intestines','liver','stomach_organ','heart'];
// Natural, slightly muted tissue tones. Severity is shown by the outline and glow, not the fill.
const TISSUE = { brain:'#D8B2AA', right_eye:'#E7E3D8', left_eye:'#E7E3D8', right_lung:'#D7949C', left_lung:'#D7949C', heart:'#C0545D', liver:'#A65A4E', stomach_organ:'#D69E8B', intestines:'#D9AC92', right_kidney:'#B1625A', left_kidney:'#B1625A' };
// Organs are drawn a little smaller than their outlines so the body silhouette stays readable.
// The brain also sits higher, inside the cranial vault, leaving the orbits to the eyes.
const ORGAN_CENTER = { brain:[240,70], right_eye:[225,85.5], left_eye:[255,85.5], right_lung:[210.3,237], left_lung:[270.9,234.2], heart:[251.9,240.6], liver:[213.8,308.6], stomach_organ:[261.6,325.5], intestines:[238.2,358.6], right_kidney:[192.8,350.6], left_kidney:[284.9,343.6] };
const ORGAN_FIT = { brain:{ scale:.78, dy:-9 }, right_eye:{ scale:1 }, left_eye:{ scale:1 } };
function organFit(id) {
 const fit = ORGAN_FIT[id] || { scale:.88 }, [cx, cy] = ORGAN_CENTER[id] || [240, 400], s = fit.scale, dy = fit.dy || 0;
 return { s, tx: n1(cx * (1 - s)), ty: n1(cy * (1 - s) + dy), point: ([x, y]) => [n1(cx + (x - cx) * s), n1(cy + (y - cy) * s + dy)] };
}
// Centre of each body region, used for the "lost" cross drawn on the part itself.
const REGION_CENTER = { head:[240,81], thorax:[240,224], stomach:[240,363], right_arm:[127.5,305.7], right_leg:[203,568] };
const regionCenter = id => { const [x, y] = REGION_CENTER[mirrorPath(id)] || [240, 400]; return id.startsWith('left_') ? [480 - x, y] : [x, y]; };
// Outer edge of the front-view silhouette on the drawing's left, every 10 units from y=40 to y=760.
// Derived from REGION_PATHS; the right edge is its mirror. Badges sit just outside this edge.
const EDGE = [221,212,209,208,206,206,210,214,221,234,223,222,177,144,137,134,132,129,127,125,123,120,118,115,114,113,114,112,110,108,106,104,102,100,98,97,95,93,92,84,78,86,93,181,182,183,184,186,186,187,187,185,184,185,187,186,185,185,185,185,185,185,186,187,187,188,188,189,190,191,188,181,173];
function edgeNear(y, half = 12) {
 let edge = 240;
 for (let i = Math.max(0, Math.floor((y - half - 40) / 10)); i <= Math.min(EDGE.length - 1, Math.ceil((y + half - 40) / 10)); i++) edge = Math.min(edge, EDGE[i]);
 return edge;
}
// Parts on the body's midline take whichever side is less crowded at their height.
const MIDLINE = new Set(['head','thorax','stomach','brain','intestines']);

function mixColor(first, second, weight) {
 const a=first.slice(1).match(/../g),b=second.slice(1).match(/../g);
 return '#'+a.map((value,i)=>Math.round(parseInt(value,16)*(1-weight)+parseInt(b[i],16)*weight).toString(16).padStart(2,'0')).join('');
}
const isInjury = level => !['healthy', UNASSESSED.id, 'lost'].includes(level.id);
function atlasDefinitions(prefix) {
 const tissue = Object.entries(TISSUE).map(([id, base]) => `<linearGradient id="${prefix}-tissue-${id}" x1="0" y1="0" x2=".9" y2="1"><stop offset="0" stop-color="${mixColor(base,'#FFF3EA',.28)}"/><stop offset=".5" stop-color="${base}"/><stop offset="1" stop-color="${mixColor(base,'#24131A',.42)}"/></linearGradient>`).join('');
 return `${tissue}<filter id="${prefix}-soft-glow" filterUnits="userSpaceOnUse" x="-20" y="-20" width="520" height="840"><feGaussianBlur stdDeviation="4"/></filter>`;
}

const CHIP = 20, STEP = 23, LOST_W = 34, MORE_W = 22, ROW_GAP = 25;
// One badge row per flagged part, placed beside the body on the side nearest the part.
function markerLayout(regions, organRecords=[]) {
 const entries=[];
 for(const record of regions){
  const meta=BODY_REGIONS.find(item=>item.id===record.id),point=REGION_MARKERS[record.id];
  if(meta&&point&&(record.severity==='lost'||record.conditions?.length))entries.push({record,name:meta.label,anchor:[...point.to],center:regionCenter(record.id),organ:false});
 }
 for(const record of organRecords){
  const meta=BODY_ORGANS.find(item=>item.id===record.id),art=ORGAN_ART[record.id];
  if(!meta||!art||!(record.severity==='lost'||record.conditions?.length))continue;
  const fit=organFit(record.id);
  entries.push({record,name:meta.label,anchor:fit.point(art.marker.slice(2)),center:fit.point(ORGAN_CENTER[record.id]||[240,400]),organ:true});
 }
 const sideOf=entry=>entry.anchor[0]<240?'left':'right';
 for(const entry of entries)if(!MIDLINE.has(entry.record.id))entry.side=sideOf(entry);
 for(const entry of entries.filter(item=>!item.side).sort((a,b)=>a.anchor[1]-b.anchor[1])){
  const near=side=>entries.filter(other=>other.side===side&&Math.abs(other.anchor[1]-entry.anchor[1])<44).length;
  entry.side=near('left')<near('right')?'left':'right';
  if(sideOf(entry)!==entry.side)entry.anchor=[n1(480-entry.anchor[0]),entry.anchor[1]];
 }
 for(const side of ['left','right']){
  const column=entries.filter(entry=>entry.side===side).sort((a,b)=>a.anchor[1]-b.anchor[1]);
  let previous=null;
  for(const entry of column){ entry.y=Math.max(16,entry.anchor[1],previous?previous.y+ROW_GAP:0); previous=entry; }
  if(column.length&&column.at(-1).y>784){
   column.at(-1).y=784;
   for(let i=column.length-2;i>=0;i--)column[i].y=Math.min(column[i].y,column[i+1].y-ROW_GAP);
  }
  for(const entry of column){ const edge=edgeNear(entry.y); entry.lane=side==='left'?edge-6:480-edge+6; }
 }
 const marks=entries.filter(entry=>entry.record.severity==='lost').map(entry=>lostMark(entry.center,entry.organ?5.5:9)).join('');
 return marks+entries.map(conditionRow).join('');
}

function lostMark([x, y], r) {
 const d = n1(r * .45);
 return `<g class="bd-lost-mark" aria-hidden="true"><circle cx="${x}" cy="${y}" r="${r}" fill="#0B1620" fill-opacity=".88" stroke="#DCE6EF" stroke-opacity=".85" stroke-width="1.1"/><path d="M${n1(x-d)} ${n1(y-d)}L${n1(x+d)} ${n1(y+d)}M${n1(x-d)} ${n1(y+d)}L${n1(x+d)} ${n1(y-d)}" stroke="#EEF4F8" stroke-width="${r > 6 ? 1.7 : 1.3}" stroke-linecap="round"/></g>`;
}

function rowItems(record, room) {
 const lost=record.severity==='lost';
 const conditions=(record.conditions||[]).filter(id=>CONDITION_ART[id]);
 const items=lost?[{id:'lost',w:LOST_W}]:[];
 const base=lost?LOST_W+(STEP-CHIP):0;
 let shown=Math.min(conditions.length,4);
 const width=count=>base+count*STEP-(STEP-CHIP)+(count<conditions.length?MORE_W+(STEP-CHIP):0);
 while(shown>1&&width(shown)>room)shown--;
 for(const id of conditions.slice(0,shown))items.push({id,w:CHIP});
 if(shown<conditions.length)items.push({id:'more',w:MORE_W,hidden:conditions.slice(shown)});
 return items;
}

function conditionRow(entry) {
 const { record, name, anchor, side, lane, y } = entry;
 const items=rowItems(record, side==='left'?lane-3:477-lane);
 if(!items.length)return '';
 const lost=record.severity==='lost';
 const color=lost?'#D6E1EB':injuryLevel(record.severity).color;
 const total=items.reduce((sum,item)=>sum+item.w,0)+(items.length-1)*(STEP-CHIP);
 let x=side==='left'?lane-total:lane;
 const top=n1(y-CHIP/2), bend=n1((anchor[0]+lane)/2);
 const chips=items.map(item=>{
  const at=x; x+=item.w+(STEP-CHIP);
  if(item.id==='lost')return `<g class="bd-badge bd-badge-lost" transform="translate(${n1(at)} ${top})"><title>${esc(`${name} · ${conditionLabel('lost')}`)}</title><rect width="${item.w}" height="${CHIP}" rx="6" fill="#0C1722" stroke="#DDE7F0" stroke-opacity=".7" stroke-width=".9"/><text x="${item.w/2}" y="13.6" text-anchor="middle" class="bd-lost-tag">LOST</text></g>`;
  if(item.id==='more')return `<g class="bd-badge bd-badge-more" transform="translate(${n1(at)} ${top})"><title>${esc(`${name} · also ${item.hidden.map(conditionLabel).join(', ')}`)}</title><rect width="${item.w}" height="${CHIP}" rx="6" fill="#102132" stroke="${color}" stroke-opacity=".45" stroke-width=".8"/><text x="${item.w/2}" y="13.6" text-anchor="middle" class="bd-more-tag">+${item.hidden.length}</text></g>`;
  return `<g class="bd-badge" transform="translate(${n1(at)} ${top})"><title>${esc(`${name} · ${conditionLabel(item.id)}`)}</title><rect width="${CHIP}" height="${CHIP}" rx="6" fill="#102132" stroke="${color}" stroke-opacity=".55" stroke-width=".8"/><g transform="translate(4 4) scale(.5)" fill="none" stroke="${CONDITION_TINT[item.id]||color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${CONDITION_ART[item.id]}</g></g>`;
 }).join('');
 return `<g class="bd-markers ${entry.organ?'bd-organ-markers':''}" aria-hidden="true"><path class="bd-marker-lead" d="M${anchor[0]} ${anchor[1]}C${bend} ${anchor[1]} ${bend} ${y} ${lane} ${y}" stroke="${color}"/><circle cx="${anchor[0]}" cy="${anchor[1]}" r="1.8" fill="${color}" fill-opacity=".8"/>${chips}</g>`;
}

function selectionAttributes(kind, record, label, selected) {
 const level=injuryLevel(record.severity);
 const conditions=(record.conditions||[]).map(conditionLabel).join(', ');
 const description=`${label}: ${level.label}${conditions?`; ${conditions}`:''}`;
 return `role="button" tabindex="0" aria-label="${esc(description)}" aria-pressed="${selected}" data-action="body:select" data-kind="${kind}" data-id="${esc(record.id)}" data-focus-key="part:${kind}:${esc(record.id)}"`;
}
// Healthy parts keep a quiet outline; injuries add a soft glow in the severity colour.
function severityPaint(level, lost) {
 if(lost)return { stroke:'#A6B8C8', strokeOpacity:.75, fill:'#111820', fillOpacity:.94 };
 if(level.id===UNASSESSED.id)return { stroke:'#9AAAB8', strokeOpacity:.38, fill:'#9AAAB8', fillOpacity:.035, dashed:true };
 if(level.id==='healthy')return { stroke:mixColor(level.color,'#A9C2D0',.6), strokeOpacity:.42, fill:'#A9C2D0', fillOpacity:.04 };
 return { stroke:level.color, strokeOpacity:.8, fill:level.color, fillOpacity:.09, glow:true };
}
function renderRegion(record, prefix, selectedKind, selectedId) {
 const meta=BODY_REGIONS.find(item=>item.id===record.id);if(!meta)return '';
 const sourceId=mirrorPath(record.id),path=REGION_PATHS[sourceId],level=injuryLevel(record.severity),lost=record.severity==='lost';
 const selected=selectedKind==='regions'&&record.id===selectedId,paint=severityPaint(level,lost);
 const crack=record.conditions?.includes('fracture')&&FRACTURE_PATHS[sourceId]?`<path class="bd-fracture-crack" d="${FRACTURE_PATHS[sourceId]}" fill="none"/>`:'';
 const glow=paint.glow?`<path class="bd-severity-glow" d="${path}" fill="none" stroke="${level.color}" stroke-width="6" stroke-opacity=".42" filter="url(#${prefix}-soft-glow)"/>`:'';
 return `<g class="bd-region sev-${esc(level.id)} ${lost?'is-lost':''} ${selected?'is-selected':''}" ${selectionAttributes('regions',record,meta.label,selected)} style="--region-color:${paint.stroke}"><title>${esc(`${meta.label} · ${level.label}`)}</title><g${mirror(record.id)}>${glow}<path class="bd-region-surface" d="${path}" fill="${paint.fill}" fill-opacity="${paint.fillOpacity}" stroke="${paint.stroke}" stroke-width="${paint.glow?1.3:1.1}" stroke-opacity="${paint.strokeOpacity}"${paint.dashed||lost?' stroke-dasharray="5 3"':''}/>${lost?`<path d="${path}" fill="url(#${prefix}-lost-hatch)" class="bd-loss-hatch"/>`:''}<g class="bd-bone-detail" color="${lost?'#8294A3':'#ECE7D6'}" fill="currentColor" stroke="currentColor" stroke-width=".7" stroke-linecap="round" stroke-linejoin="round">${BONE_ART[sourceId]||''}${crack}</g></g></g>`;
}
function renderOrgan(record, prefix, selectedKind, selectedId) {
 const meta=BODY_ORGANS.find(item=>item.id===record.id),geometry=ORGAN_ART[record.id];if(!meta||!geometry)return '';
 const level=injuryLevel(record.severity),lost=record.severity==='lost',selected=selectedKind==='organs'&&record.id===selectedId;
 const base=TISSUE[record.id]||'#C99A8E',paint=severityPaint(level,lost),fit=organFit(record.id);
 const stroke=lost?'#C3D0DB':paint.glow?level.color:level.id==='healthy'?mixColor(base,'#F4EEE6',.35):'#9AAAB8';
 const ink=lost?'#748895':mixColor(base,'#1E0F14',.55);
 const glow=paint.glow?`<path class="bd-severity-glow" d="${geometry.path}" fill="none" stroke="${level.color}" stroke-width="5" stroke-opacity=".55" filter="url(#${prefix}-soft-glow)"/>`:'';
 return `<g class="bd-organ sev-${esc(level.id)} ${lost?'is-lost':''} ${selected?'is-selected':''}" ${selectionAttributes('organs',record,meta.label,selected)} style="--region-color:${stroke}"><title>${esc(`${meta.label} · ${level.label}`)}</title><g class="bd-organ-art" transform="matrix(${fit.s} 0 0 ${fit.s} ${fit.tx} ${fit.ty})">${glow}<path class="bd-organ-surface" d="${geometry.path}" fill="${lost?'#1A232D':`url(#${prefix}-tissue-${record.id})`}" fill-opacity="${lost?1:.94}" stroke="${stroke}" stroke-width="${paint.glow?1.5:1}" stroke-opacity="${paint.glow?.95:.7}"${level.id===UNASSESSED.id?' stroke-dasharray="3 2"':''}/>${lost?`<path d="${geometry.path}" fill="url(#${prefix}-lost-hatch)" class="bd-loss-hatch"/>`:''}<path class="bd-organ-detail" d="${geometry.detail}" fill="none" stroke="${ink}" stroke-width="1.05" stroke-opacity=".7" stroke-linecap="round" stroke-linejoin="round"/>${!lost&&geometry.highlight?`<path class="bd-organ-highlight" d="${geometry.highlight}" fill="none" stroke="#FFF6F0" stroke-width=".8" stroke-opacity=".4" stroke-linecap="round"/>`:''}</g></g>`;
}

export function renderBodyDiagram(state, { layer='bones', selectedKind='regions', selectedId='left_arm', idPrefix='body-main', compact=false }={}) {
 const prefix=String(idPrefix).replace(/[^a-zA-Z0-9_-]/g,'')||'body-main';
 const regions=getBodyRecords(state,'regions'),organRecords=getBodyRecords(state,'organs');
 const orderedOrgans=ORGAN_ORDER.map(id=>organRecords.find(record=>record.id===id)).filter(Boolean);
 const mode=layer==='organs'?'organs':'bones';
 return `<div class="bd-diagram ${compact?'is-compact':''}" data-layer="${mode}">
  <svg class="bd-anatomy" viewBox="0 0 480 800" role="group" aria-label="Interactive body condition map. Front view. Your right is on the left of this drawing." xmlns="http://www.w3.org/2000/svg">
   <defs><radialGradient id="${prefix}-glow"><stop offset="0" stop-color="#95BDCF" stop-opacity=".06"/><stop offset="1" stop-color="#95BDCF" stop-opacity="0"/></radialGradient><pattern id="${prefix}-lost-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0 0V8" stroke="#A9BDCD" stroke-width="1" stroke-opacity=".2"/></pattern>${atlasDefinitions(prefix)}</defs>
   <g class="bd-technical-frame" aria-hidden="true"><ellipse cx="240" cy="396" rx="185" ry="370" fill="url(#${prefix}-glow)"/><path d="M240 22V775M126 163H354M150 297H330M154 416H326M165 565H315M162 736H318" stroke="#B5CBDF" stroke-opacity=".045" stroke-dasharray="2 7"/><text x="36" y="40" class="bd-orientation">R</text><text x="444" y="40" text-anchor="end" class="bd-orientation">L</text></g>
   <g class="bd-body-hover">
    <g class="bd-regions">${regions.map(record=>renderRegion(record,prefix,selectedKind,selectedId)).join('')}</g>
    <g class="bd-region-annotations">${markerLayout(regions)}</g>
    <g class="bd-organ-layer">
     <g class="bd-airway" fill="none" stroke="#C9D6D8" stroke-width="2" stroke-opacity=".3" stroke-linecap="round"><path d="M237 139V185C237 195 229 198 225 204M243 139V185C243 195 251 198 255 204"/><path d="M237 149H243M237 157H243M237 165H243M237 173H243M237 181H243" stroke-width="1.2"/></g>
     ${orderedOrgans.map(record=>renderOrgan(record,prefix,selectedKind,selectedId)).join('')}
     <g class="bd-organ-annotations">${markerLayout(regions,organRecords)}</g>
    </g>
   </g>
  </svg>
 </div>`;
}
