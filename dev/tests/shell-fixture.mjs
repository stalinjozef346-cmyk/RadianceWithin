import fs from 'node:fs/promises';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import * as ui from '../extension/ui/ui.js';
import * as story from '../extension/ui/story-panels.js';
import * as settings from '../extension/ui/settings-panel.js';
import * as workspace from '../extension/ui/workspace-state.js';
import { withApprovedReports } from '../extension/story-runtime-approvals.js';

import * as token from '../extension/ui/token-breakdown.js';
import * as colors from '../extension/ui/dialogue-colors.js';
import * as body from '../extension/ui/body-state.js';
import * as bodyModel from '../extension/ui/body-state-model.js';
import * as bodyDiagram from '../extension/ui/body-diagram.js';
import * as family from '../extension/ui/family-tree.js';
import * as familyModel from '../extension/ui/family-model.js';
import * as familyDiagram from '../extension/ui/family-diagram.js';
import * as building from '../extension/ui/building-layout.js';
import * as buildingModel from '../extension/ui/building-model.js';
import * as buildingDiagram from '../extension/ui/building-diagram.js';
import * as reputation from '../extension/ui/reputation.js';
import * as reputationModel from '../extension/ui/reputation-model.js';
import * as quests from '../extension/ui/quest-state.js';
import * as questModel from '../extension/ui/quest-model.js';
import * as rivals from '../extension/ui/rivals.js';
import * as rivalModel from '../extension/ui/rival-model.js';
import * as npcRelationships from '../extension/ui/npc-relationships.js';
import * as npcRelationshipModel from '../extension/ui/npc-relationship-model.js';
import * as devMode from '../extension/ui/dev-mode.js';
import * as worldCurrency from '../extension/ui/world-currency.js';
import * as abilities from '../extension/ui/abilities.js';
import * as seeds from '../extension/ui/seeds.js';
import * as writingCheck from '../extension/ui/writing-check.js';
import * as systems from '../extension/ui/systems.js';
import * as systemSwitch from '../extension/ui/system-switch.js';
import { releaseName } from '../extension/release/contract.js';

// The preserved pack's controlled DOM fixture, adapted to the development shell.
const sourcePath=new URL('../extension/ui/main.js',import.meta.url);
const source=(await fs.readFile(sourcePath,'utf8')).replace(/^import .*;\r?\n/gm,'');
const controllerSource=(await fs.readFile(new URL('../extension/ui/token-popover.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
const results=[];
const check=async(name,fn)=>{try{await fn();results.push({name,passed:true});}catch(e){results.push({name,passed:false,error:e.message,stack:e.stack?.split('\n').slice(0,4).join('\n')});}};
export function harness(initialStore={}){
 const docListeners=new Map(),winListeners=new Map(),nodeListeners=new Map(),selectorNodes=new Map(),elements=new Map(),storage=new Map(Object.entries(initialStore)),timers=new Map(),blobs=new Map();
 let lastInput,lastAnchor,timerID=0,urlID=0;
 const classList={toggle(){},add(){},remove(){},contains(){return false;}};
 const node=(tag='DIV')=>{
  const n={tagName:tag,innerHTML:'',textContent:'',dataset:{},className:'',attributes:{},parentElement:null,children:[],open:false,hidden:false,style:{setProperty(key,value){this[key]=value;},removeProperty(key){delete this[key];}},offsetWidth:320,offsetHeight:360,
   setAttribute(name,value){this.attributes[name]=String(value);if(name==='class')this.className=String(value);else if(name==='id')this.id=String(value);else this[name]=String(value);},
   removeAttribute(name){delete this.attributes[name];delete this[name];},
   getAttribute(name){if(Object.hasOwn(this.attributes,name))return this.attributes[name];if(name==='class')return this.className;if(name.startsWith('data-')){const key=name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase());return this.dataset[key]??null;}return this[name]??null;},
   appendChild(child){this.children.push(child);child.parentElement=this;},remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(child=>child!==this);this.parentElement=null;},focus(){document.activeElement=this;},
   contains(child){let current=child;while(current){if(current===this)return true;current=current.parentElement;}return false;},
   matches(selector){return selector.split(',').some(part=>{part=part.trim();if(!part)return false;if(part===':focus-visible')return !!this.focusVisible;if(part===':hover')return !!this.hovered;if(part.includes(':not([disabled])')&&this.disabled)return false;part=part.replace(':not([disabled])','');const tag=/^([a-z]+)/i.exec(part);if(tag&&this.tagName!==tag[1].toUpperCase())return false;const id=/#([\w-]+)/.exec(part);if(id&&this.id!==id[1])return false;const classes=[...part.matchAll(/\.([\w-]+)/g)].map(m=>m[1]);if(classes.some(c=>!(this.className||'').split(/\s+/).includes(c)))return false;for(const match of part.matchAll(/\[([^\]=]+)(?:=["']?([^\]"']*)["']?)?\]/g)){const attr=this.getAttribute(match[1]);if(attr===null||match[2]!==undefined&&String(attr)!==match[2])return false;}return !!(tag||id||classes.length||part.includes('['));});},
   closest(selector){let current=this;while(current){if(current.matches?.(selector))return current;current=current.parentElement;}return null;},
   querySelector(selector){return this.querySelectorAll(selector)[0]||null;},querySelectorAll(selector){const out=[];const walk=parent=>{for(const child of parent.children||[]){if(child.matches?.(selector))out.push(child);walk(child);}};walk(this);return out;},
   showModal(){this.open=true;},close(){this.open=false;},addEventListener(type,fn){if(!nodeListeners.has(this))nodeListeners.set(this,new Map());const events=nodeListeners.get(this);const list=events.get(type)||[];list.push(fn);events.set(type,list);},
   removeEventListener(){},click(){},getBoundingClientRect(){return this.rect||{left:220,right:270,top:20,bottom:51,width:50,height:31};},getClientRects(){return this.hidden?[]:[this.getBoundingClientRect()];},checkVisibility(){return !this.hidden;},
  };
  n.classList={contains:c=>(n.className||'').split(/\s+/).includes(c),add(...classes){n.className=[...new Set([...(n.className||'').split(/\s+/).filter(Boolean),...classes])].join(' ');},remove(...classes){n.className=(n.className||'').split(/\s+/).filter(c=>!classes.includes(c)).join(' ');},toggle(c,force){const add=force===undefined?!this.contains(c):force;add?this.add(c):this.remove(c);return add;}};
  n.parentElement={classList};
  return n;
 };
 for(const id of ['app','modal','toasts','save-caption','page-content','setting-search','search-results','token-breakdown-popover'])elements.set(id,node());
 const document={title:'',body:node('BODY'),documentElement:{clientWidth:1280,clientHeight:900},activeElement:node(),getElementById:id=>elements.get(id)||null,
  addEventListener(type,fn){const list=docListeners.get(type)||[];list.push(fn);docListeners.set(type,list);},
  createElement(tag){const n=node(tag.toUpperCase());if(tag==='input')lastInput=n;if(tag==='a')lastAnchor=n;return n;},
  querySelector(selector){if(selector==='dialog[open]')return elements.get('modal').open?elements.get('modal'):null;return selectorNodes.get(selector)||null;},querySelectorAll(selector){const matches=selectorNodes.get(selector);return matches?Array.isArray(matches)?matches:[matches]:[];}
 };
 const tokenTrigger=node('BUTTON');tokenTrigger.className='brand-tokens';tokenTrigger.dataset={action:'prompt-budget'};tokenTrigger.setAttribute('aria-expanded','false');tokenTrigger.setAttribute('aria-controls','token-breakdown-popover');tokenTrigger.setAttribute('aria-describedby','token-breakdown-popover');
 const tokenLabel=node('SPAN');tokenLabel.dataset={tokenLabel:''};tokenTrigger.appendChild(tokenLabel);
 const tokenPanel=elements.get('token-breakdown-popover');tokenPanel.id='token-breakdown-popover';tokenPanel.className='token-popover';tokenPanel.hidden=true;tokenPanel.rect={left:34,right:270,top:59,bottom:267,width:236,height:208};
 const tokenShell=node('DIV');tokenShell.className='navigation-shell';tokenShell.appendChild(tokenTrigger);tokenShell.appendChild(tokenPanel);elements.get('app').appendChild(tokenShell);
 selectorNodes.set('.brand-tokens',tokenTrigger);selectorNodes.set('.token-popover',tokenPanel);selectorNodes.set('.navigation-shell',tokenShell);
 globalThis.document=document;
 const context=vm.createContext({withApprovedReports,...ui,...story,...settings,...workspace,...token,...colors,...body,...family,...building,...reputation,...quests,...rivals,...npcRelationships,...devMode,...worldCurrency,...abilities,...seeds,...writingCheck,...systems,...systemSwitch,releaseName,document,navigator:{clipboard:{writeText:async(text)=>{context.copiedText=text;}}},window:{location:{search:''},innerWidth:1280,innerHeight:900,scrollY:0,scrollTo(){},addEventListener(type,fn){const list=winListeners.get(type)||[];list.push(fn);winListeners.set(type,list);},removeEventListener(){}},
  localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  JSON,structuredClone,Blob,URLSearchParams,URL:{createObjectURL(blob){const url=`blob:smoke-${++urlID}`;blobs.set(url,blob);return url;},revokeObjectURL(){}},
  setTimeout(fn,delay=0){const id=++timerID;timers.set(id,{fn,delay});return id;},clearTimeout:id=>timers.delete(id),console,
 });
 vm.runInContext(`"use strict";\n${controllerSource}\n${source}\n globalThis.test={get state(){return state;},get closed(){return closed;},get storageAvailable(){return storageAvailable;},tabs,freshState,renderSidebar,changed,saveNow,render,renderToolbar,searchResults,renderScopeButton,action,navigate,exportPreview,api};`,context,{filename:'main.js'});
 const emit=async(type,target,extra={})=>{const event={target,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},key:'',metaKey:false,ctrlKey:false,...extra};for(const fn of docListeners.get(type)||[])await fn(event);return event;};
 const emitWindow=async(type,extra={})=>{for(const fn of winListeners.get(type)||[])await fn({type,...extra});};
 const flushTimers=async(maxDelay=250)=>{for(const [id,timer] of [...timers])if(timer.delay<=maxDelay){timers.delete(id);await timer.fn();}};
 const emitNode=async(node,type,extra={})=>{const event={target:node,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...extra};for(const fn of nodeListeners.get(node)?.get(type)||[])await fn(event);return event;};
 const click=async(dataset,attrs={})=>{const el={...node('BUTTON'),dataset,...attrs};el.closest=selector=>el.matches(selector)?el:null;await emit('click',el);return el;};
 const change=async(key,value,type='text')=>{const el={...node(type==='select'?'SELECT':'INPUT'),type,value:String(value),dataset:{setting:key}};el.matches=selector=>selector==='[data-setting]';await emit('change',el);return el;};
 const importPayload=async(payload)=>{await context.test.action('import',{});lastInput.files=[{size:JSON.stringify(payload).length,text:async()=>JSON.stringify(payload)}];await lastInput.onchange();};
 return {context,test:context.test,tokenTrigger,tokenLabel,tokenPanel,emit,emitNode,emitWindow,flushTimers,click,change,node,elements,selectorNodes,storage,docListeners,importPayload,get lastInput(){return lastInput;},get lastAnchor(){return lastAnchor;},blobs};
}


