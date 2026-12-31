import {icon,esc} from './ui.js';
import {draw} from './draw.js';
import {SYSTEMS,systemOf,systemOff,systemOn,systemSwitch} from './systems.js';
import {switchSystem,takeInStory} from './system-switch.js';
import { withApprovedReports } from '../story-runtime-approvals.js';
import {renderStory,handleStoryAction,handleStoryChange,renderStoryReports} from './story-panels.js';
import {renderSettings,handleLanguageInput} from './settings-panel.js';
import {handleDialogueColorAction} from './dialogue-colors.js';
import {renderBodyState,handleBodyAction,handleBodyKeydown,switchBodyTracking} from './body-state.js';
import {renderFamilyTree,handleFamilyAction,handleFamilyKeydown,invalidateFamilyTransientState,mountFamilyTree} from './family-tree.js';
import {renderBuildingLayout,handleBuildingAction,handleBuildingKeydown,invalidateBuildingTransientState,installBuildingInteractions,showCurrentRoom} from './building-layout.js';
import {renderReputation,handleReputationAction,handleReputationKeydown,handleReputationChange,invalidateReputationTransientState} from './reputation.js';
import {handleCurrencyAction,invalidateCurrencySuggestions,renderCurrencyCard} from './world-currency.js';
import {renderQuests,handleQuestAction,invalidateQuestTransientState,installQuestInteractions,measureQuestFolds,releaseQuestOrder} from './quest-state.js';
import {renderRivals,handleRivalAction,handleRivalInput,rivalDiscardCheck,invalidateRivalTransientState,invalidateRivalDialogState} from './rivals.js';
import {renderNPCRelationships,handleNPCRelationshipAction,handleRelationshipChange,handleRelationshipInput,handleRelationshipKeydown,installRelationshipInteractions,mountRelationshipMap,invalidateNPCRelationshipTransientState,invalidateNPCRelationshipDialogState} from './npc-relationships.js';
import {renderDevMode,handleDevAction,handleDevChange,primeDevMode} from './dev-mode.js';
import {getTokenSummary,renderTokenBreakdown} from './token-breakdown.js';
import {createTokenPopover} from './token-popover.js';
import {handleWorldAction} from './world-panels.js';
import {handleBondsAction,handleBondsInput} from './bonds-panels.js';
import {renderAbilities,handleAbilitiesAction} from './abilities.js';
import {handleSeedsAction,renderSeedsSection} from './seeds.js';
import {renderWritingCheck,handleWritingAction} from './writing-check.js';
import {DOCK_SIZE,dockSettings,peopleInWindow,renderDock} from './world-dock.js';
import {shownBlocks,windowTabs} from './reply-panels.js';
import {lastPlace,movedPlaces} from './message-place.js';
import {releaseName} from '../release/contract.js';
import {STORAGE_KEY,LEGACY_STORAGE_KEYS,EXPORT_FORMAT,defaultValues,freshState,normalizeState,freshChatState} from './workspace-state.js';

const UPSTREAM='https://github.com/Arif-salah/Megumin-Suite/tree/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d';
const categories=[
 {id:'preset',title:'Preset & Writing',icon:'sliders',page:'preset',description:'Your preset and its versions, dialogue colors and sounds, and the Writing Check.'},
 {id:'extension',title:'Extension Configuration',icon:'panel',page:'blocks',description:'Choose your reply blocks and customize the tools around your story.'},
 {id:'settings',title:'Settings',icon:'settings',page:'settings',description:'Make this workspace your own and manage your saved settings.'}
];
const tabs=[
 {id:'preset',title:'Preset',icon:'layers',group:'preset',description:'The engine, writing style and reasoning your story replies get, and the SillyTavern preset that carries them.'},
 {id:'addons',title:'Dialogue & Sounds',icon:'language',group:'preset',description:'Manage character colors and sound cues in your replies.'},
 {id:'writing',title:'Writing Check',icon:'feather',group:'preset',description:'A quiet look at recent replies for the habits the Writing Style already warns about, and for phrases you are tired of.'},
 {id:'devmode',title:'Dev mode',icon:'code',group:'preset',description:'Import new versions of your preset, read every section, and choose the one SillyTavern receives.'},
 {id:'blocks',title:'Blocks',icon:'blocks',group:'extension',description:'Choose what the story keeps for you, and what the World State window and the Character State bar show.'},
 {id:'world',title:'World State',icon:'globe',group:'extension',description:'A living record of the scene, the people in it, and what changes.'},
 {id:'inventory',title:'Inventory',icon:'archive',group:'extension',description:'Everything your character carries, and the money on them. Only yours.'},
 {id:'bonds',title:'Bonds',icon:'heart',group:'extension',description:'How each character feels about you, and why.'},
 {id:'abilities',title:'Abilities',icon:'wand',group:'extension',description:'Your spells, sword arts and other unique powers: what each one does, what it costs, and who knows about it.'},
 {id:'quests',title:'Quests & Tasks',icon:'flag',group:'extension',description:'Keep your quests, promises, and progress in one place.'},
 {id:'body',title:'Body State',icon:'activity',group:'extension',description:'See injuries, recovery, resources, and the protection you carry.'},
 {id:'family',title:'Family Tree',icon:'tree',group:'extension',description:'Who is family to you, how you are connected, and how they grow through the story.'},
 {id:'layout',title:'Building Layout',icon:'home',group:'extension',description:'Follows the story into each building: the room you are in, the rooms visited and who is there. Save a plan to shape it.'},
 {id:'reputation',title:'Fame & Infamy',icon:'flag',group:'extension',description:'What groups of people have heard about you, true or not, and what they think of you for it.'},
 {id:'rivals',title:'Rivals',icon:'users',group:'extension',description:'Who measures themselves against you, why, and what has happened between you.'},
 {id:'relationships',title:'NPC Relationships',icon:'heart',group:'extension',description:'Love interests, couples and breakups among the people around you, on stage and off.'},
 {id:'notebook',title:'The Notebook',icon:'book',group:'extension',description:'Hidden truths, carefully placed clues, and reveals worth waiting for.'},
 {id:'settings',title:'Settings',icon:'settings',group:'settings',description:'Your story language and pronouns, saved settings, and workspace information.'}
];
const nativeMode = new URLSearchParams(window.location.search).get('host') === '1';
const initialState = () => nativeMode ? freshChatState() : freshState();
let state = initialState(), storageAvailable = true, dirty = false, saveTimer;
let sidebarOpen = false, closed = false, lastFocus = null, activeLore = null;
let restoreMessage = '', restoreBlocked = false, bridge = null, inputRevision = 0;
// Each browser save gets a revision. A tab that loaded an older revision must
// not overwrite a newer save made in another tab.
const SAVE_REVISION_KEY = `${STORAGE_KEY}:revision`;
const STALE_TAB_MESSAGE = 'This workspace was changed in another tab. Reload this page to see the latest version. Changes made here since then were not saved.';
let savedRevision = null, staleTab = false;
const readRevision = () => { try { return localStorage.getItem(SAVE_REVISION_KEY); } catch { return null; } };

function canonical(input, strict = true) {
  return normalizeState(input, {strict, nativeMode});
}
// The workspace a never-used chat starts from (your carried settings), or the defaults
// when those cannot be read.
function freshWorkspace(options) {
  try { return canonical(bridge.fresh(options)); } catch { return initialState(); }
}

// Every part the story keeps by itself, and where a chat notes the replies it has taken in.
const STORY_PARTS = [['worldState','world'],['bonds','bonds'],['quests','questState'],['body','bodyState'],['abilities','abilities'],['family','familyTree'],['relations','npcRelations'],['reputation','reputation'],['rivals','rivalState'],['notebook','notebook'],['seeds','seeds']];
const replyKeys = part => { try { return (state.host?.[part]?.replies ?? []).map(reply => reply?.key).filter(key => typeof key === 'string'); } catch { return []; } };
// After a reset the replies already in this chat count as read, so what they said does not
// come back by itself. The next reply starts the records again.
function leaveRepliesBehind() {
  if (!nativeMode) return;
  for (const [part, name] of STORY_PARTS) if (Array.isArray(state.values[`${name}.absorbed`])) state.values[`${name}.absorbed`] = [...new Set([...state.values[`${name}.absorbed`], ...replyKeys(part)])].slice(-20000);
}
// A workspace from another chat names that chat's messages. Here such a number would hide a reply that
// happens to stand at the same place, or be a message still to come. So when no reply taken in is one of
// this chat's, all of them count as before its first one, as after "Continue in a new chat".
function forgetOtherChat() {
  if (!nativeMode) return;
  let known = false, shared = false;
  for (const [part, name] of STORY_PARTS) {
    const taken = state.values[`${name}.absorbed`], here = new Set(replyKeys(part));
    known ||= Array.isArray(taken) && taken.length > 0;
    if (Array.isArray(taken) && taken.some(key => here.has(key))) { shared = true; continue; }
    if (Object.hasOwn(state.values, `${name}.tailIndex`)) { state.values[`${name}.tailIndex`] = -1; state.values[`${name}.tailKeys`] = []; }
    if (state.values[`${name}.before`]) state.values[`${name}.before`] = null;
  }
  const last = shared ? 0 : lastPlace(state.values);
  if (last > (known ? 0 : state.host?.worldState?.latest ?? 0)) state.values = movedPlaces(state.values, last, last);
}
// What the replies say, read from the host once for each click or redraw: nothing else runs meanwhile,
// so only a save can change it.
let chatReads = null;
function fromChat(read) {
  if (!chatReads) { chatReads = new Map(); queueMicrotask(() => { chatReads = null; }); }
  if (!chatReads.has(read)) chatReads.set(read, bridge?.[read]?.() ?? null);
  return chatReads.get(read);
}
function bindHost() {
  if (nativeMode) {
    state.nativeMode = true;
    state.host = {
      get hasChat() { return bridge?.hasChat !== false; },
      get sharing() { return bridge?.sharing === true; },
      get dock() { return bridge?.dock ?? null; },
      get summaries() { return bridge?.summaries ?? null; },
      get nextChat() { return bridge?.nextChat ?? null; },
      get presetName() { return bridge?.presetName; },
      get presetMode() { return bridge?.presetMode ?? null; },
      useRelease: options => bridge?.useRelease?.(options),
      presetEdited: () => bridge?.presetEdited?.(),
      get storyUpdates() { return bridge?.readStoryUpdates?.((state.values['storyReports.approvals'] ?? []).map(item=>item.sourceId)) ?? null; },
      get notebook() { return fromChat('readNotebook'); },
      get worldState() { return fromChat('readWorldState'); },
      get worldChanges() { return fromChat('readWorldChanges'); },
      get bonds() { return fromChat('readBonds'); },
      get abilities() { return fromChat('readAbilities'); },
      get reputation() { return fromChat('readReputation'); },
      get rivals() { return fromChat('readRivals'); },
      get family() { return fromChat('readFamily'); },
      get relations() { return fromChat('readRelations'); },
      get blocks() { return fromChat('readBlocks'); },
      get seeds() { return fromChat('readSeeds'); },
      get rooms() { return fromChat('readRooms'); },
      get body() { return fromChat('readBody'); },
      get quests() { return fromChat('readQuests'); },
      get colors() { return fromChat('readColors'); },
      get writing() { return bridge?.readWriting?.(String(state.values['writing.window']), state.values['writing.own']) ?? null; },
      get releaseStatus() { return bridge?.readReleaseStatus?.() ?? null; },
      get publicContextStatus() { return bridge?.publicContextStatus?.() ?? null; },
      currentSpeaker: () => bridge?.currentSpeaker?.() ?? null,
      inspectDialogue: () => bridge?.inspectDialogue?.() ?? [],
      lookupFamilyCards: name => bridge?.lookupFamilyCards?.(name),
      // SillyTavern's lore for this chat, read once when the workspace opens.
      get activeLore() { return activeLore; },
      dev: bridge ? {
        load: () => bridge.devLoad(),
        state: () => bridge.devState(),
        version: id => bridge.devVersion(id),
        check: input => bridge.devCheck(input),
        add: (input, options) => bridge.devAdd(input, options),
        setActive: id => bridge.devSetActive(id),
        setStyle: id => bridge.devSetStyle(id),
        rename: (id, label) => bridge.devRename(id, label),
        remove: id => bridge.devRemove(id),
        exportFiles: id => bridge.devExport(id),
        frameStatus: () => bridge.devFrameStatus(),
        installFrame: options => bridge.devInstallFrame(options),
      } : null,
    };
  }
}

let repairedSave = null;
try {
  if (nativeMode) {
    bridge = window.parent.radianceWorkspaceFor?.(window);
    if (!bridge) throw new Error('Open Radiance from an active SillyTavern chat.');
    const restored = bridge.load();
    if (restored) {
      try { state = canonical(restored); }
      catch (error) {
        // A save that parses but no longer fits is kept for recovery, with a repaired copy to open.
        // Offered only if the repaired copy passes the same check a save must pass.
        try { repairedSave = canonical(canonical(restored, false)); } catch { repairedSave = null; }
        try { bridge.markDamaged?.(); } catch { /* Shown without recovery. */ }
        throw error;
      }
    }
    bindHost();
    Promise.resolve(bridge.readActiveLore?.()).then(result => { activeLore = result && Array.isArray(result.books) ? result : null; if (activeLore?.books.length && !closed) render(); }).catch(() => { activeLore = null; });
  } else {
    // Read first, so Reset and Import still save after an unreadable workspace.
    savedRevision = readRevision();
    for (const key of [STORAGE_KEY, ...LEGACY_STORAGE_KEYS]) {
      const raw = localStorage.getItem(key);
      if (raw === null) continue;
      const data = JSON.parse(raw);
      if (![1, 2, 3].includes(data?.schemaVersion) || !data.values) throw new Error('Unrecognized workspace.');
      state = canonical(data);
      if (key !== STORAGE_KEY) restoreMessage = 'Older display and story records have been imported. The original save is still available.';
      break;
    }
  }
} catch (error) {
  storageAvailable = false;
  restoreBlocked = true;
  restoreMessage = nativeMode ? 'The chat workspace could not be opened. Close and reopen Radiance from this chat.'
    : 'The saved workspace could not be read. Import a valid backup or confirm Reset to start again.';
}

// Quick access in SillyTavern opens the workspace on the page picked there.
const startPage=new URLSearchParams(window.location.search).get('page');
if(nativeMode&&startPage&&tabs.some(tab=>tab.id===startPage))state.activeTab=startPage;
const app=document.getElementById('app'),dialog=document.getElementById('modal');
const tokenPopover=createTokenPopover({renderContent:()=>renderTokenBreakdown(state),canOpen:()=>!dialog.open&&!closed&&(window.innerWidth>960||sidebarOpen)});
function renderTokenButton(){const summary=getTokenSummary(state);return `<button type="button" class="brand-tokens" data-action="prompt-budget" aria-label="${esc(summary.ariaLabel || summary.label)}" aria-describedby="token-breakdown-popover" aria-controls="token-breakdown-popover" aria-expanded="false">${icon('chip')}<span data-token-label>${esc(summary.label)}</span></button>`;}
function updateTokenSummary(){tokenPopover.update();const button=document.querySelector('.brand-tokens');if(!button)return;const summary=getTokenSummary(state);const label=button.querySelector('[data-token-label]');if(label)label.textContent=summary.label;button.setAttribute('aria-label',summary.ariaLabel || summary.label);}
function navItem(tab){const selected=state.activeTab===tab.id;return `<button class="nav-link ${selected?'active':''}" data-nav="${tab.id}" ${selected?'aria-current="page"':''}>${icon(tab.icon)}<span>${esc(tab.title)}</span></button>`;}
function activeCategory(){const tab=tabs.find(item=>item.id===state.activeTab)||tabs[0];return categories.find(category=>category.id===tab.group);}
function railItem(category){const selected=activeCategory().id===category.id;return `<button class="rail-button ${selected?'selected':''}" data-nav="${category.page}" data-category="${category.id}" aria-label="${esc(category.title)}" title="${esc(category.title)}" ${selected?'aria-current="true"':''}>${icon(category.icon)}<span class="rail-tooltip">${esc(category.title)}</span></button>`;}
function renderSidebar(){
 const category=activeCategory();
 return `<div class="navigation-shell ${sidebarOpen?'open':''}" ${sidebarOpen?'role="dialog" aria-modal="true" aria-label="Workspace navigation"':''}>
 <nav class="workspace-rail" aria-label="Workspace categories"><span class="rail-home" role="img" aria-label="Radiance Within">${icon('spark')}</span><span class="rail-divider" aria-hidden="true"></span>${categories.map(railItem).join('')}<div class="rail-spacer"></div></nav>
 <aside class="sidebar" aria-label="Radiance Within navigation"><div class="brand"><div class="brand-heading"><div class="brand-title">Radiance Within</div>${renderTokenButton()}<button class="icon-btn sidebar-close" data-action="close-nav" aria-label="Close navigation">${icon('close')}</button></div><span class="brand-sub">You Make my Day Brighter</span></div><button class="sidebar-search" data-action="search">${icon('search')}<span>Find a setting</span><kbd>${/Mac|iPhone|iPad/.test(navigator.platform||'')?'⌘ K':'Ctrl K'}</kbd></button><nav class="nav-scroll" aria-label="${esc(category.title)}"><div class="nav-category-heading"><h2>${esc(category.title)}</h2><p>${esc(category.description)}</p></div>${tabs.filter(tab=>tab.group===category.id).map(navItem).join('')}<div class="sidebar-cat" aria-hidden="true"><img src="assets/radiance-sidebar-cat-doodle.webp" alt="" width="1254" height="1254" draggable="false"></div></nav><button class="sidebar-note" data-action="getting-started">${icon('help')}<span>Find your way around<br><strong>Workspace guide</strong></span></button><div class="sidebar-bottom"><div class="workspace-profile"><span class="profile-avatar">${icon('cat')}<span class="profile-status online" title="${nativeMode?(noChat()?'No chat open':'Follows this chat'):'Local preview'}"></span></span><div><strong>Your workspace</strong><span>${nativeMode?(noChat()?'No chat open':'Active chat'):'Local preview'}</span></div><button class="icon-btn" data-nav="settings" aria-label="Workspace settings" title="Workspace settings">${icon('settings')}</button></div></div></aside><div id="token-breakdown-popover" class="token-popover" role="tooltip" hidden>${renderTokenBreakdown(state)}</div></div><button class="mobile-overlay ${sidebarOpen?'show':''}" data-action="close-nav" aria-label="Close navigation"></button>`;
}
function renderToolbar(){const tab=tabs.find(item=>item.id===state.activeTab)||tabs[0];return `<header class="topbar"><div class="topbar-left"><button class="icon-btn mobile-toggle" data-action="mobile-nav" aria-label="Open navigation" aria-expanded="${sidebarOpen}">${icon('menu')}</button><span class="channel-symbol">${icon('hash')}</span><span class="channel-name">${esc(tab.title)}</span></div><button class="toolbar-search" data-action="search" aria-label="Search settings, Control or Command K">${icon('search')}<span>Search settings</span><kbd>Ctrl K</kbd></button><div class="topbar-actions"><button class="btn btn-primary save-button" data-action="save" aria-label="Save changes" title="Save changes">${icon('save')}<span>Save changes</span></button><button class="icon-btn more-button" data-action="toolbar-more" aria-label="More workspace actions" title="More workspace actions">${icon('more')}</button></div></header>`;}
function renderScopeButton(){
 if(state.activeTab==='devmode')return `<span class="profile-button profile-label">${icon('layers')}<span>${nativeMode?'Shared by every chat':'Local preview versions'}</span></span>`;
 if(noChat())return `<span class="profile-button profile-label">${icon('sliders')}<span>${state.activeTab==='preset'?'Shared by every chat':state.host.sharing?'Settings for every chat':'Settings for new chats'}</span></span>`;
 if(nativeMode)return `<span class="profile-button profile-label">${icon('user')}<span>Current chat workspace</span></span>`;
 if(state.activeTab==='relationships')return `<span class="profile-button profile-label">${icon('users')}<span>Local preview</span></span>`;
 if(state.activeTab==='rivals')return `<span class="profile-button profile-label">${icon('users')}<span>Rivals & known developments</span></span>`;
 if(state.activeTab==='quests')return `<span class="profile-button profile-label">${icon('flag')}<span>Local quest ledger</span></span>`;
 if(state.activeTab==='reputation')return `<span class="profile-button profile-label">${icon('users')}<span>Public knowledge by audience</span></span>`;
 if(state.activeTab==='layout')return `<span class="profile-button profile-label">${icon('home')}<span>Local scene preview</span></span>`;
 if(state.activeTab==='family')return `<span class="profile-button profile-label">${icon('tree')}<span>${nativeMode?'Your family in this chat':'Separate family for each bot'}</span></span>`;
 return `<span class="profile-button profile-label">${icon(nativeMode?'user':'layers')}<span>${nativeMode?'Current chat workspace':'Local workspace'}</span></span>`;
}
// In a chat, nothing reaches a story reply until a preset Radiance Within runs with is
// selected. An edited copy of the shipped preset still runs; it can be restored here.
let releaseEdited=false;
// Without a chat the workspace shows the settings every new chat starts with. A page that
// keeps a story's records has none to show then, only its switch.
function noChat(){try{return nativeMode&&!!state.host&&state.host.hasChat===false;}catch{return false;}}
// The pages of the story systems. Each begins with its system's own switch, in the same place.
const SYSTEM_PAGES=new Set(['world','inventory','bonds','abilities','quests','body','family','layout','reputation','rivals','relationships','notebook','writing']);
function renderNoChat(tab){
 const here=state.host.sharing?'':' The switch above is for new chats. Chats you have already used keep their own choice.';
 return `<section class="panel"><div class="panel-body"><div class="s-empty">${icon(tab.icon)}<h3>Open a chat to see this page</h3><p>Every chat keeps its own ${esc(tab.title.replace(/^The /,''))}. It fills in as you play.${here}</p></div></div></section>`;
}
// "Open in the Background" under the World State's own switch: where the window stands and how large its text is.
let dockRoom=null;
function hostDock(){try{return nativeMode?state.host?.dock??null:null;}catch{return null;}}
function renderDockRows(){
 const dock=hostDock();if(!dock)return '';
 dockRoom=dock.room;
 const ids=windowTabs(shownBlocks(state.values).map(block=>block.id),{abilities:systemOn(state.values,'abilities'),layout:systemOn(state.values,'layout'),people:peopleInWindow(dock)});
 return renderDock(dock,noChat()?'There is nothing to show in it until you open a chat.':!ids.length?'Everything in the window is off or hidden, so there is nothing to show in it.':systemOn(state.values,'world')?'':'World State is off, so its tab is not in the window.');
}
function setDock(patch){
 let done=false;try{done=bridge?.setDock?.(patch)===true;}catch{done=false;}
 if(!done)toast('This could not be changed. Close the workspace and open it again.',{error:true});
 return done;
}
function toggleSystem(id){
 const system=systemOf(id);if(!system)return;
 const on=!systemOn(state.values,id);
 switchSystem(state,id,on);
 if(id==='family'&&!on)invalidateFamilyTransientState();
 changed();render();toast(`${system.title} is ${on?'on':'off'}.`);
}
function renderReleaseBanner(){
 if(!nativeMode||!state.host)return '';
 // The preset and its versions are shared by every chat, so those two pages keep their usual notes.
 if(noChat()&&!['preset','devmode'].includes(state.activeTab))return `<div class="s-note release-banner" role="status">${icon('info')}<span><b>No chat is open.</b> ${state.host.sharing?'What you set here applies with every bot and chat.':'What you set here is what every new chat starts with. Chats you have already used keep their own settings.'}</span></div>`;
 let status=null,mode=null,name;
 try{status=state.host.releaseStatus?.state;mode=state.host.presetMode;name=state.host.presetName;}catch{status=null;}
 if(releaseEdited&&mode==='release')return `<div class="s-note warm release-banner" role="status">${icon('alert')}<span><b>The “${esc(name||'Radiance Within')}” preset was edited.</b> Radiance Within keeps running with it. If replies look wrong, restore the original prompts; your samplers and connection stay as they are.<span class="release-banner-actions"><button type="button" class="btn btn-sm" data-action="release:restore">${icon('refresh')}Restore the original preset</button></span></span></div>`;
 if(status!=='not-selected')return '';
 return `<div class="s-note warm release-banner" role="status">${icon('alert')}<span><b>Radiance Within is off in this chat.</b> ${name?`The selected preset is “${esc(name)}”, so`:'Its preset is not selected, so'} story replies get none of the tracking here. Using it adds the Radiance Within Holo Alpha 1 preset if needed and selects it; your samplers and connection stay as they are.<span class="release-banner-actions"><button type="button" class="btn btn-sm" data-action="release:use">${icon('check')}Use the Radiance Within preset</button></span></span></div>`;
}
async function checkRelease(){let edited=false;try{edited=await state.host?.presetEdited?.()===true;}catch{edited=false;}const news=edited!==releaseEdited;releaseEdited=edited;return news;}
const RELEASE_RESULT={
 added:'The Radiance Within preset was added and selected.',
 selected:'The Radiance Within preset is selected.',
 'not-chat-completion':'Radiance Within needs a Chat Completion API. Switch the API type in SillyTavern first.',
 'file-missing':'The preset file is missing from the extension’s release folder. Reinstall the extension.',
};
function renderPageHeader(tab){
 const context=`<div class="workspace-context"><div class="breadcrumb"><span>${esc(activeCategory().title)}</span>${icon('chevron')}<span>${esc(tab.title)}</span></div>${renderScopeButton()}</div>`;
 if(tab.id==='preset')return `<section class="preset-hero" aria-labelledby="preset-page-title"><div class="preset-hero-art" aria-hidden="true"></div>${context}<div class="preset-art-space" aria-hidden="true"></div><div class="page-heading page-heading-home preset-hero-heading"><div class="preset-hero-title"><div class="eyebrow">${icon('spark')}A little spark. A whole new story.</div><h1 id="preset-page-title">${esc(tab.title)}</h1></div><p class="preset-hero-description">${esc(tab.description)}</p><button class="welcome-help" data-action="getting-started">${icon('help')}Find your way around</button></div></section>`;
 return `${context}<div class="page-heading ${tab.id==='family'?'page-heading-family':tab.id==='layout'?'page-heading-layout':tab.id==='reputation'?'page-heading-reputation':tab.id==='quests'?'page-heading-quests':tab.id==='rivals'?'page-heading-rivals':tab.id==='relationships'?'page-heading-relationships':''}"><div><h1>${esc(tab.title)}</h1><p>${esc(tab.description)}</p></div></div>`;
}
// Form fields without a data-* key are found again by name and position, so a
// redraw (such as a finished picture upload) keeps the field and caret in use.
const fieldSelector=(tag,name)=>`${tag.toLowerCase()}[name="${String(name).replace(/["\\]/g,'\\$&')}"]`;
function captureControlFocus(container,el=document.activeElement){if(!el||!container.contains?.(el))return null;if(el.dataset?.focusKey)return {attr:'data-focus-key',data:{focusKey:el.dataset.focusKey},tag:el.tagName};const attr=['data-setting','data-toggle','data-choice','data-subtab','data-action','data-nav'].find(name=>el.getAttribute(name)!==null);if(attr)return {attr,data:{...el.dataset},tag:el.tagName,start:el.selectionStart,end:el.selectionEnd};const name=el.getAttribute?.('name');if(!name||!['INPUT','TEXTAREA','SELECT'].includes(el.tagName))return null;return {attr:'name',name,index:Array.from(container.querySelectorAll(fieldSelector(el.tagName,name))).indexOf(el),data:{},tag:el.tagName,start:el.selectionStart,end:el.selectionEnd};}
function restoreControlFocus(container,saved,focus=true){
 if(!saved)return null;
 const usable=node=>!node.disabled&&(!node.getClientRects||node.getClientRects().length>0)&&(!node.checkVisibility||node.checkVisibility({checkVisibilityCSS:true}));
 const matching=saved.attr==='name'?Array.from(container.querySelectorAll(fieldSelector(saved.tag,saved.name))):Array.from(container.querySelectorAll(`[${saved.attr}]`)).filter(node=>node.tagName===saved.tag&&Object.entries(saved.data).every(([key,value])=>node.dataset[key]===value));
 let el=saved.attr==='name'&&matching[saved.index]&&usable(matching[saved.index])?matching[saved.index]:matching.find(usable);
 if(!el&&matching[0]?.disabled){const group=matching[0].closest('.s-block-row');el=Array.from(group?.querySelectorAll('button:not([disabled]),select,input')||[]).find(usable);}
 if(focus)el?.focus({preventScroll:true});
 if(focus&&el&&typeof saved.start==='number'&&el.setSelectionRange)try{el.setSelectionRange(saved.start,saved.end);}catch{}
 return el||null;
}
function render(){
 storyMissed=false;
 tokenPopover.reset();
 const tab=tabs.find(item=>item.id===state.activeTab)||tabs[0],scroll=window.scrollY;
 const focused=captureControlFocus(app),returnFocus=dialog.open?captureControlFocus(app,lastFocus):null,navScroll=document.querySelector('.nav-scroll')?.scrollTop||0,rowScroll=document.querySelector('.rp-across-list')?.scrollLeft||0;
 document.body?.setAttribute('data-view',closed?'closed':tab.id);
 if(closed){app.innerHTML=`<main class="closed-workspace" id="page-content"><div class="closed-card"><div class="brand-mark">${icon('spark')}</div><div class="eyebrow">Radiance Within</div><h1>Your workspace is saved.</h1><p>Your settings are right here when the next story calls.</p><button class="btn btn-primary" data-action="reopen">${icon('layers')}Back to workspace</button><button class="btn" data-action="export">${icon('download')}Export settings</button><p class="rail-note">Saved in this browser</p></div></main>`;document.title='Radiance Within · Saved';return;}
 // What you are still typing stays when a reply or a finished import redraws the page.
 const drafts=[...(app.querySelectorAll?.('[data-keep-draft]')??[])].filter(el=>el.value!==el.defaultValue).map(el=>({name:el.name,was:el.defaultValue,value:el.value}));
 const displayState=['quests','body'].includes(tab.id)?withApprovedReports(state):state;
 const away=noChat();
 const system=SYSTEM_PAGES.has(tab.id),on=!system||systemOn(state.values,tab.id);
 const page=()=>tab.id==='settings'?renderSettings(state):tab.id==='quests'?renderQuests(displayState):tab.id==='body'?renderBodyState(displayState):tab.id==='family'?renderFamilyTree(state):tab.id==='layout'?renderBuildingLayout(state):tab.id==='reputation'?renderReputation(state):tab.id==='rivals'?renderRivals(state):tab.id==='relationships'?renderNPCRelationships(state):tab.id==='abilities'?renderAbilities(state):tab.id==='writing'?renderWritingCheck(state):tab.id==='devmode'?renderDevMode(state,api):renderStory(tab.id,state);
 // Planted Seeds is a system of its own on the World State page, so it stays there when that is off.
 // The story currencies stay on the Inventory page while it is off: quests and bounties use them too.
 const beside=tab.id==='inventory'?renderCurrencyCard(state):'';
 const body=(system?systemSwitch(state,tab.id,tab.id==='world'?renderDockRows():''):'')+(away&&system&&!['writing','bonds'].includes(tab.id)?renderNoChat(tab):on?page():systemOff(state,tab.id)+(tab.id==='world'?renderSeedsSection(state):beside));
 draw(app,`<div class="app-shell">${renderSidebar()}<div class="main-shell" ${sidebarOpen?'inert':''}>${renderToolbar()}<main class="content-wrap" id="page-content" tabindex="-1">${renderPageHeader(tab)}${renderReleaseBanner()}${body}${away||!on?'':renderStoryReports(tab.id,state)}<footer class="content-footer"><span class="save-state ${dirty?'dirty':'saved'}">${icon(dirty?'clock':'check')}<span id="save-caption">${saveCaption()}</span></span><span>Built on Megumin Suite v11.5 · <a href="${UPSTREAM}" target="_blank" rel="noreferrer">Source & credits</a></span></footer></main></div></div>`);
 document.title=`${tab.title} · Radiance Within`;
 const nav=document.querySelector('.nav-scroll');if(nav)nav.scrollTop=navScroll;
 // The groups on the Fame & Infamy page stand in one long row: it stays where you moved it to.
 const row=rowScroll&&document.querySelector('.rp-across-list');if(row)row.scrollLeft=rowScroll;
 for(const draft of drafts){const el=app.querySelector(`[data-keep-draft][name="${draft.name}"]`);if(el&&el.defaultValue===draft.was)el.value=draft.value;}
 window.scrollTo(0,scroll);restoreControlFocus(app,focused);
 if(returnFocus)lastFocus=restoreControlFocus(app,returnFocus,false)||lastFocus;
 if(away)return;
 if(tab.id==='family')mountFamilyTree(app);
 if(tab.id==='relationships')mountRelationshipMap(app);
 if(tab.id==='quests')measureQuestFolds(app);
 if(tab.id==='layout')showCurrentRoom(app);
}
function saveCaption() {
  if (!storageAvailable) return noChat() ? 'Unsaved' : 'Unsaved · export to keep your changes';
  if (dirty) return 'Saving changes…';
  return state.lastSaved ? 'Saved in this browser' : 'Ready';
}
function updateSaveCaption() {
  const el = document.getElementById('save-caption');
  if (!el) return;
  el.textContent = saveCaption();
  el.parentElement.classList.toggle('dirty', dirty);
  el.parentElement.classList.toggle('saved', !dirty && storageAvailable);
}
// Why the last save failed. A message that says something was added is not true then.
let saveProblem = '', unsavedAt = 0;
function saveNow() {
  clearTimeout(saveTimer);
  try {
    if (restoreBlocked) throw new Error(restoreMessage);
    const candidate = canonical(state);
    candidate.lastSaved = new Date().toISOString();
    if (nativeMode) { bridge.save(candidate); chatReads = null; }
    else {
      if (staleTab || readRevision() !== savedRevision) { staleTab = true; throw new Error(STALE_TAB_MESSAGE); }
      const revision = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(candidate));
      localStorage.setItem(SAVE_REVISION_KEY, revision);
      savedRevision = revision;
    }
    state.lastSaved = candidate.lastSaved;
    dirty = false;
    storageAvailable = true;
  } catch (error) {
    const firstFailure = storageAvailable;
    dirty = true;
    storageAvailable = false;
    saveProblem = /quota|storage is full/i.test(`${error?.name} ${error?.message}`) ? 'This browser’s storage is full, so your latest changes are not saved. Export a copy in Settings, then delete chats you no longer need.' : error?.message || 'Your latest changes could not be saved. Export a copy in Settings to keep them.';
    if (firstFailure) { toast(saveProblem, {error: true}); unsavedAt = -1; } else unsavedAt = performance.now();
  }
  updateSaveCaption();
  updateTokenSummary();
  return !dirty;
}
function changed() {
  inputRevision++;
  dirty = true;
  updateSaveCaption();
  updateTokenSummary();
  clearTimeout(saveTimer);
  if (nativeMode) saveNow();
  else saveTimer = setTimeout(saveNow, 500);
}
function toast(message,{error=false}={}){
 if(!error&&!storageAvailable&&unsavedAt){const fresh=unsavedAt>0&&performance.now()-unsavedAt<100,said=unsavedAt===-1;unsavedAt=0;if(said)return;if(fresh){message=`Changed here, but not saved. ${saveProblem}`;error=true;}}
 const node=document.createElement('div');node.className=error?'toast is-error':'toast';node.setAttribute('role',error?'alert':'status');node.innerHTML=`${icon(error?'alert':'check')}<p>${esc(message)}</p>`;const box=document.getElementById('toasts');box.appendChild(node);if(dialog.open||!toastsShown(box))raiseToasts();setTimeout(()=>{node.classList.add('hide');setTimeout(()=>node.remove(),250);},4800);}
// An open dialog covers the whole page and the messages with it, so they are lifted above it:
// whatever is shown last in the browser’s top layer stands on top.
// Lifting takes them down and up again, which draws them all anew, so it is not done without need.
function toastsShown(box){return !!box.showPopover&&box.matches(':popover-open');}
function raiseToasts(){const box=document.getElementById('toasts');if(!box?.children?.length||!box.showPopover)return;box.hidePopover();box.showPopover();}
const UNSAVED_BASELINE='\u0000unsaved';
function modal({title,body,footer='',size='',dirty=false,baseline=null}){tokenPopover.reset();const focused=captureControlFocus(dialog);const same=dialog.open&&dialog.querySelector('#modal-title')?.textContent===title,scroll=same?dialog.scrollTop:0;dialog.className=size==='wide'?'wide':'';if(!dialog.open)lastFocus=document.activeElement;dialog.innerHTML=`<header class="modal-header"><h2 id="modal-title">${esc(title)}</h2><button class="icon-btn" data-action="close-modal" aria-label="Close dialog">${icon('close')}</button></header><div class="modal-body">${body}</div>${footer?`<footer class="modal-footer">${footer}</footer>`:''}`;if(!dialog.open){dialog.showModal();raiseToasts();}dialog.scrollTop=scroll;guardReturn=null;if(!same)guardFocus=null;dialog.setAttribute('aria-labelledby','modal-title');guardBaseline=dialog.querySelector('[data-guard-changes]')?(typeof baseline==='string'?baseline:dirty?UNSAVED_BASELINE:same&&guardBaseline!==null?guardBaseline:guardSnapshot()):null;if(!restoreControlFocus(dialog,focused))dialog.querySelector('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]')?.focus({preventScroll:true});}
// Editors marked data-guard-changes ask before unsaved edits are thrown away.
// The question appears in the same dialog, so the editor and its caret stay as they were.
let guardBaseline=null,guardReturn=null,guardFocus=null;
function guardSnapshot(){const scope=dialog.querySelector('[data-guard-changes]');if(!scope)return null;return JSON.stringify([scope.dataset.guardState||'',...[...scope.querySelectorAll('[name]')].map(control=>[control.closest('[data-guard-key]')?.dataset.guardKey||'',control.name,control.type==='checkbox'||control.type==='radio'?control.checked:control.value])]);}
function askDiscard(){const scope=dialog.querySelector('[data-guard-changes]');const active=document.activeElement;guardReturn={focus:scope?.contains(active)||!guardFocus||!dialog.contains(guardFocus)?active:guardFocus,scroll:dialog.scrollTop,cls:dialog.className};const box=document.createElement('section');box.className='modal-confirm';box.innerHTML=`<header class="modal-header"><h2 id="modal-confirm-title">Discard your changes?</h2><button class="icon-btn" data-action="discard-back" aria-label="Close dialog">${icon('close')}</button></header><div class="modal-body"><p>${esc(scope?.dataset.guardMessage||'Your changes are not saved.')}</p></div><footer class="modal-footer"><button type="button" class="btn" data-action="discard-back">Keep editing</button><button type="button" class="btn btn-danger" data-action="discard-confirm">Discard changes</button></footer>`;dialog.className='is-confirming';dialog.setAttribute('aria-labelledby','modal-confirm-title');dialog.appendChild(box);dialog.scrollTop=0;box.querySelector('.modal-footer [data-action="discard-back"]')?.focus();}
function keepEditing(){const back=guardReturn;guardReturn=null;dialog.querySelector('.modal-confirm')?.remove();dialog.className=back?.cls||'';dialog.setAttribute('aria-labelledby','modal-title');dialog.scrollTop=back?.scroll||0;if(back?.focus&&dialog.contains(back.focus))back.focus.focus({preventScroll:true});}
// Closing by Cancel, the X, Esc or the backdrop first lets an edited draft ask.
function requestClose(){if(rivalDiscardCheck(api))return;if(guardReturn){keepEditing();return;}if(guardBaseline!==null&&guardSnapshot()!==guardBaseline){askDiscard();return;}closeModal();}
function closeModal(){guardBaseline=null;guardReturn=null;guardFocus=null;invalidateRivalDialogState();invalidateNPCRelationshipDialogState();dialog.close();dialog.innerHTML='';lastFocus?.focus?.();}
// menu: a category was chosen in a phone's menu. It stays open, with that category's pages to choose from.
function navigate(page,{menu=false}={}){if(page==='style')page='preset';if(!tabs.some(tab=>tab.id===page))return;releaseQuestOrder();state.activeTab=page;sidebarOpen=menu;changed();render();window.scrollTo({top:0,behavior:'instant'});document.querySelector(menu?'.rail-button.selected':'#page-content')?.focus({preventScroll:true});}
const api={get state(){return state;},render,changed,toast,modal,closeModal,navigate,
 guardDirty: () => guardBaseline!==null&&guardSnapshot()!==guardBaseline,
 guardBaseline: () => guardBaseline,
 lastEditedField: () => guardFocus&&dialog.contains(guardFocus)&&guardFocus.name?{name:guardFocus.name,key:guardFocus.closest('[data-guard-key]')?.dataset.guardKey||''}:null,
 queuePublicContext: selection => bridge?.queuePublicContext?.(selection),
 requestStoryUpdate: kind => bridge?.requestStoryUpdate?.(kind),
};
installBuildingInteractions(api);
installQuestInteractions(api);installRelationshipInteractions();
// What the story tracked by itself is read from the replies of its chat. The copy that is exported holds it
// as records, so another chat can show it; this chat stays as it is.
const withStoryRecords=()=>nativeMode?takeInStory({...state,values:structuredClone(state.values)}):state;
function exportPayload(){
  // Export must succeed even when the in-memory draft no longer passes strict validation
  // (the same condition that makes a save fail). Fall back to a tolerant, importable copy and
  // keep the untouched values beside it so nothing the user typed is lost.
  const base={format:EXPORT_FORMAT,schemaVersion:3,exportedAt:new Date().toISOString()};
  const copy=withStoryRecords();
  try { return {payload:{...base,state:canonical(copy)},repaired:false}; }
  catch (error) {
    const tolerant=canonical(copy,false);
    let original=null;
    try { original=JSON.parse(JSON.stringify(state.values)); } catch {}
    return {payload:{...base,state:tolerant,repairNote:String(error?.message||error),originalValues:original},repaired:true};
  }
}
// Import reads a settings file whole, so Export never writes one larger than this.
const SETTINGS_FILE_BYTES=256*1024*1024,SETTINGS_FILE_LABEL='256 MB';
function exportPreview(){const {payload,repaired}=exportPayload();
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='radiance-within-settings.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast((repaired?'Exported. Some entries exceeded workspace limits; the file keeps a trimmed importable copy plus your original text.':'Your workspace settings have been exported.'));}
const SEARCH_TERMS={preset:'preset release core host portable companion',addons:'dialogue colors palette character assignment tracking cinematic sounds',blocks:'tracker stats bonds character state bar thoughts inner chatter status reorder custom fields',world:'world state scene location time clock calendar date day season seasons time of year spring summer autumn fall winter weather atmosphere arc phase scene phase pace cast people npc mood agenda opinion hands holding carrying threads update manual offscreen off-screen stepped away status block card world state lorebook planted seeds seed future events coming threat assassin attack ambush promise visit appointment canon timeline incident hidden secret off screen days deadline foreshadowing',inventory:'inventory items belongings carry carried backpack bag pockets gear loot equipment wealth money coins purse cash gold silver story currency currencies economy',bonds:'bonds affection trust desire tension feelings opinion relationship romance jealousy fear respect grudge trackers fields meter',abilities:'abilities ability spells spell skills skill techniques magic powers talents cost mana pros cons drawbacks limits cooldown secret revealed known picture image lorebook',quests:'quest quests task tasks objective objectives guild npc reward rewards mission progress assignment journal goblins',body:'body health injury injuries organs bones skeleton blood mana stamina armor armour protection fracture infection bleeding healing treatment damage trackers',family:'family tree relatives relationship mother father parents sister brother siblings children kids daughter son partner spouse guardians pets portrait photos growth age appearance personality template bot',layout:'building layout floor plan map indoor inside rooms doors windows furniture people occupants locations saved import export geometry',reputation:'fame infamy reputation renown recognition deeds feats bounty bounties wanted rumors rumours gossip news sources witnesses evidence public occupation connections family audience faction knowledge',rivals:'rival rivals rivalry competition competitor candidate proposal accept decline customize edit remove declined story tracking approach role condition injured missing dead duel contest character friendly friendship envy envious hostile antagonist villain growth lore grounding known history',relationships:'npc relationships recurring cast offscreen off-screen background bonds friendship partners dating marriage married spouse couple separation breakup conflict argument likes dislikes journal discovery connections',devmode:'dev mode developer preset version versions update import export engine json writing style txt reader read sections headings install frame live core prompt cot think prefill',notebook:'secrets truths hidden clues reveal mystery notebook journal',writing:'writing check ai slop gptisms cliche cliches clichés purple prose repetition repeated phrases repetitive tells smirk shiver anaphora negated contrast not but if openings wait hold on handoff what do you do stock lines echo unrealistic unnatural dialogue prose quality reminder',settings:'systems system toggle switch turn on off import export backup restore reset clear start over workspace saved settings storage chat story character preferences about radiance within source license'};
function searchResults(query=''){
 const words=query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
 // A page named so comes first, and saving or moving the whole workspace is in Settings.
 const rank=tab=>words.length?(words.every(word=>tab.title.toLocaleLowerCase().includes(word))?2:0)+(tab.id==='settings'&&words.some(word=>/^(?:export|import|backup|restore|reset)/.test(word))?1:0):0;
 return tabs.filter(tab=>{const category=categories.find(item=>item.id===tab.group);const haystack=(tab.title+' '+tab.description+' '+category.title+' '+SEARCH_TERMS[tab.id]).toLocaleLowerCase();return words.every(word=>haystack.includes(word));}).sort((a,b)=>rank(b)-rank(a)).map(tab=>`<button class="search-result" data-action="search-go" data-page="${tab.id}">${icon(tab.icon)}<span><strong>${esc(tab.title)}</strong><small class="search-category">${esc(categories.find(item=>item.id===tab.group).title)}</small><small>${esc(tab.description)}</small></span></button>`).join('')||'<div class="empty-state"><p>No matching section. Try "quest", "colors", or "lorebook".</p></div>';
}
// The card shown when a chat's save cannot be read has no pages behind it.
const recoveryOpen=()=>nativeMode&&restoreBlocked;
function openSearch(){modal({title:'Find a setting',body:`<div class="search-field">${icon('search')}<input id="setting-search" type="search" placeholder="Search your workspace…" aria-label="Search settings" autocomplete="off"></div><div class="search-results" id="search-results">${searchResults()}</div>`});document.getElementById('setting-search')?.focus();}
function openConfiguration(){const items=[...SYSTEMS.map(item=>[item.title,systemOn(state.values,item.id)?'On':'Off']),['Active blocks',String(state.values['blockStack.order'].length)]];modal({title:'Your configuration',body:`<p>Your current preferences, all in one place.</p><table class="diff-table"><tbody>${items.map(([label,value])=>`<tr><th scope="row">${esc(label)}</th><td>${esc(value)}</td></tr>`).join('')}</tbody></table>`,footer:'<button class="btn" data-action="export">Export settings</button><button class="btn btn-primary" data-action="close-modal">Done</button>'});}
function openWorkspaceActions(){const item=(name,symbol,title,description,cls='')=>`<button class="workspace-action ${cls}" data-action="${name}">${icon(symbol)}<span><strong>${title}</strong><small>${description}</small></span></button>`;modal({title:'Workspace actions',body:`<div class="action-list">${item('save-close','save','Save & Close','Keep your settings and leave the workspace.')}${item('configuration','sliders','Your configuration','Review the setup you’re working with.')}${noChat()?'':item('export','download','Export settings','Download a copy of your workspace.')}${state.host?.nextChat?item('next-chat','forward','Continue in a new chat','Go on with this story in a fresh chat, with everything it tracked.'):''}<div class="action-divider"></div>${item('prompt-budget','chip','Token breakdown','Check prompt measurement availability.')}${item('getting-started','help','Getting started','A quick guide to finding your way around.')}${noChat()?'':`<div class="action-divider"></div>${item('reset','reset','Reset workspace',nativeMode?'Clear this chat’s workspace and start again. Your carried settings stay.':'Restore the initial settings and sample story.','danger')}`}</div>`});}
// How many of the last replies go along; with Summaryception's summaries, all that are in none yet.
const NEXT_REPLIES=[5,10,20,40];
function openNextChat(){
 const plan=state.host?.nextChat;if(!plan)return;
 const choices=NEXT_REPLIES.filter(count=>count<plan.replies),usual=choices.includes(10)?10:choices.at(-1);
 const many=count=>count===1?'1 reply':`${count} replies`;
 const replies=plan.summaries?`<p>${plan.summaries===1?'The summary Summaryception wrote goes':`The ${plan.summaries} summaries Summaryception wrote go`} along${plan.open?`, and so ${plan.open===1?'does the one reply that is':`do the ${plan.open} replies that are`} in no summary yet`:''}.</p>`
  :choices.length?`<label class="s-modal-field"><span>Replies to take along</span><span class="select-wrap"><select id="next-replies">${choices.map(count=>`<option value="${count}"${count===usual?' selected':''}>The last ${count}</option>`).join('')}<option value="${plan.replies}">All ${plan.replies}</option></select>${icon('down')}</span><small class="ab-field-hint">The AI reads them in the new chat. Of older ones it only knows what is tracked.</small></label>`
  :`<p>The ${many(plan.replies)} of this chat ${plan.replies===1?'goes':'go'} along with it.</p>`;
 modal({title:'Continue in a new chat',body:`<div style="display:grid;gap:17px"><p>A new chat opens and your story goes on there, with everything tracked: time and place, people, bonds, quests, items, body, abilities, fame, family, rivals, seeds, notebook and colors.</p>${replies}<p>This chat stays as it is. You can come back to it at any time.</p></div>`,
  footer:'<button class="btn" data-action="close-modal">Cancel</button><button class="btn btn-primary" data-action="confirm-next-chat">Start the new chat</button>'});
}
async function startNextChat(button){
 if(dirty&&!saveNow()){toast(saveProblem,{error:true});return;}
 const count=Number(document.getElementById('next-replies')?.value)||state.host?.nextChat?.replies||1;
 button.disabled=true;button.textContent='Starting…';
 // The window closes when the new chat opens.
 try{await bridge.continueChat(canonical(withStoryRecords()),count);}
 catch(error){if(closed||!button.isConnected)return;button.disabled=false;button.textContent='Start the new chat';toast(error?.message||'The new chat could not be started.',{error:true});}
}
function openGettingStarted(){modal({title:'Welcome to Radiance Within',body:`<p>Three spaces, one story. Use the buttons on the far left to move between categories.</p><div class="welcome-guide"><button class="guide-link" data-nav="preset">${icon('sliders')}<span><strong>Preset &amp; Writing</strong><small>Your preset and its versions, dialogue colors and sounds, and the Writing Check.</small></span></button><button class="guide-link" data-nav="blocks">${icon('panel')}<span><strong>Extension Configuration</strong><small>Start with Blocks, then look into World State, Inventory, Bonds, Abilities, Quests &amp; Tasks, Body State, Family Tree, Building Layout, Fame &amp; Infamy, Rivals, NPC Relationships, and the Notebook.</small></span></button><button class="guide-link" data-nav="settings">${icon('settings')}<span><strong>Settings</strong><small>Choose workspace preferences, manage your saved setup, and import or export a copy.</small></span></button></div><p class="rail-note" style="margin-top:20px">Changes save automatically in this browser. Ctrl / ⌘ K searches every category. The ••• menu contains Export, Reset, and Save & Close.</p>`,footer:'<button class="btn btn-primary" data-action="close-modal">Make yourself at home</button>'});}
function invalidateEditors() {
  invalidateFamilyTransientState();
  invalidateBuildingTransientState();
  invalidateReputationTransientState();
  invalidateCurrencySuggestions();
  invalidateQuestTransientState();
  invalidateRivalTransientState();
  invalidateNPCRelationshipTransientState();
}
async function validateImportedPictures(candidate) {
  const v = candidate.values;
  const rivals = v['rivalState.data'];
  const pictures = new Set([
    ...v['familyTree.bots'].flatMap(bot => bot.members.map(member => member.portrait)),
    ...rivals.proposals.map(item => item.portrait),
    ...rivals.established.map(item => item.portrait),
    ...(v['abilities.items'] || []).map(item => item.image)
  ].filter(Boolean));
  for (const src of pictures) {
    const picture = new Image();
    picture.src = src;
    await picture.decode();
    if (!picture.naturalWidth || picture.naturalWidth * picture.naturalHeight > 40000000) throw new Error('Portrait exceeds supported dimensions.');
  }
}
async function action(name,el={dataset:{}}){
 switch(name){
  case'release:use':case'release:restore':{const result=await state.host?.useRelease?.({restore:name==='release:restore'});const outcome=result?.state;await checkRelease();if(RELEASE_RESULT[outcome])toast(RELEASE_RESULT[outcome],{error:!['added','selected'].includes(outcome)});else if(outcome==='changed')toast('The Radiance Within preset is selected. It was edited; you can restore it from the note at the top.');else toast('SillyTavern did not select the preset. Pick “'+releaseName+'” in the Chat Completion presets.',{error:true});render();void primeDevMode(api,{force:true}).then(updateTokenSummary);return;}
  case'mobile-nav':sidebarOpen=true;render();document.querySelector('.navigation-shell [data-nav]')?.focus();return;
  case'close-nav':sidebarOpen=false;render();document.querySelector('[data-action="mobile-nav"]')?.focus();return;
  case'toolbar-more':openWorkspaceActions();return;
  case'settings:sharing':{
   const on=!state.host?.sharing;
   if(dirty&&!saveNow()){toast(saveProblem,{error:true});return;}
   let done=false,why='';try{done=bridge?.setSharing?.(on)===true;chatReads=null;}catch(error){why=/quota|storage is full/i.test(`${error?.name} ${error?.message}`)?'':error?.message||'';}
   if(!done){toast(why||'This could not be changed. Your browser’s storage may be full.',{error:true});return;}
   render();toast(on?'Every bot and chat now uses these settings.':'Each chat keeps its own settings again.');return;
  }
  case'settings:summaries':{
   const on=!state.host?.summaries?.on;let done=false;try{done=bridge?.setSummaries?.(on)===true;}catch{done=false;}
   render();toast(done?on?'Tracker notes stay out of the summaries.':'Summaries read the tracker notes again.':'This could not be changed.',{error:!done});return;
  }
  case'system:toggle':toggleSystem(el.dataset.system);return;
  case'dock:toggle':{const on=!dockSettings(hostDock()).on;if(setDock({on})){render();toast(`Open in the Background is ${on?'on':'off'}.`);}return;}
  case'dock:side':if(setDock({side:el.dataset.side}))render();return;
  case'dock:people':{const people=el.dataset.place==='window'?'window':'reply';if(setDock({people})){render();toast(people==='window'?'Character State is a tab of the World State window now.':'Character State is under each reply now.');}return;}
  case'dock:size-reset':if(setDock({size:DOCK_SIZE.usual}))render();return;
  case'next-chat':openNextChat();return;
  case'confirm-next-chat':void startNextChat(el);return;
  case'getting-started':openGettingStarted();return;
  case'search':openSearch();return;
  case'search-go':closeModal();navigate(el.dataset.page);return;
  case'close-modal':requestClose();return;
  case'discard-back':keepEditing();return;
  case'discard-confirm':closeModal();return;
  case'configuration':openConfiguration();return;
  case'export':try{exportPreview();}catch(error){toast(`The workspace could not be exported: ${error?.message||'unknown error'}.`,{error:true});}return;
  case'import':{
   const revision = ++inputRevision;
   const picker = document.createElement('input');
   picker.type='file'; picker.accept='.json,application/json';
   picker.onchange = async () => {
     try {
       const file = picker.files?.[0];
       if (!file) return;
       if (file.size > SETTINGS_FILE_BYTES) throw new Error(`Choose a settings export no larger than ${SETTINGS_FILE_LABEL}.`);
       const payload = JSON.parse(await file.text());
       if (revision !== inputRevision) return;
       const acceptable = !!payload && (payload.format === EXPORT_FORMAT && [2,3].includes(payload.schemaVersion))
         || (payload.format === 'megumin-ui-preview' && payload.schemaVersion === 1);
       if (!acceptable || !payload.state?.values || payload.state.schemaVersion !== payload.schemaVersion) {
         throw new Error('Choose a supported Radiance workspace export.');
       }
       const imported = canonical(payload.state);
       await validateImportedPictures(imported);
       if (revision !== inputRevision) return;
       invalidateEditors();
       state = imported;
       bindHost();
       forgetOtherChat();
       state.activeTab = 'settings';
       if (!nativeMode) restoreBlocked = false;
       inputRevision++;
       const saved = saveNow();
       if (dialog.open) closeModal();
       render();
       toast(saved ? 'Your workspace has been imported.' : 'Imported into this window. Export a copy before closing.');
     } catch (error) {
       if (revision === inputRevision) toast(error.message || 'Could not import that file.', { error: true });
     }
   };
   picker.click(); return;
  }
  case'prompt-budget':{
   if(el.classList?.contains('brand-tokens')){tokenPopover.toggle();return;}
   if(dialog.open)closeModal();
   if(window.innerWidth<=960){sidebarOpen=true;render();}
   document.querySelector('.brand-tokens')?.focus({preventScroll:true});tokenPopover.show();return;
  }
  case'reset':modal(nativeMode?{title:'Reset this chat’s workspace?',body:'<p>This clears what this chat’s workspace tracked, its story currencies and your edits to it. What earlier replies wrote does not come back; the next story reply starts the records again. Export a copy first if you want to keep them.</p><p><strong>Keep my settings</strong> starts again with the settings your chats carry: blocks, fields and switches. <strong>Use the defaults</strong> starts from Radiance Within’s own settings, and new chats carry those from now on.</p>',footer:'<button class="btn" data-action="close-modal">Cancel</button><button class="btn btn-danger" data-action="confirm-reset-defaults">Use the defaults</button><button class="btn btn-danger" data-action="confirm-reset">Keep my settings</button>'}
   :{title:'Reset this workspace?',body:'<p>This clears your edits and restores the starting workspace. Export a copy first if you want to keep your changes.</p>',footer:'<button class="btn" data-action="close-modal">Cancel</button><button class="btn btn-danger" data-action="confirm-reset">Reset workspace</button>'});return;
  case'confirm-reset':case'confirm-reset-defaults':inputRevision++;invalidateEditors();state=nativeMode&&bridge?.fresh&&name==='confirm-reset'?freshWorkspace({alone:true}):initialState();bindHost();leaveRepliesBehind();state.activeTab='settings';if(!nativeMode)restoreBlocked=false;{const saved=saveNow();closeModal();render();if(saved)toast(nativeMode?'This chat’s workspace was reset.':'The workspace was reset.');}return;
  case'save':case'save-close':{
   const told=storageAvailable;
   if(!saveNow()){unsavedAt=0;if(!told)toast(saveProblem,{error:true});return;}
   if(name==='save'){toast('Your changes are saved.');return;}
  }
  if(dialog.open)closeModal();if(nativeMode&&bridge?.close){bridge.close();return;}closed=true;render();window.scrollTo(0,0);return;
  case'reopen':closed=false;render();return;
 }
 if(await handleNPCRelationshipAction(name,el,api))return;
 if(await handleDevAction(name,el,api))return;
 if(await handleRivalAction(name,el,api))return;
 if(await handleQuestAction(name,el,api))return;
 if(await handleReputationAction(name,el,api))return;
 if(handleCurrencyAction(name,el,api))return;
 if(await handleBuildingAction(name,el,api))return;
 if(await handleFamilyAction(name,el,api))return;
 if(handleBodyAction(name,el,api))return;
 if(handleDialogueColorAction(name,el,api))return;
 if(handleWorldAction(name,el,api))return;
 if(handleBondsAction(name,el,api))return;
 if(await handleAbilitiesAction(name,el,api))return;
 if(await handleSeedsAction(name,el,api))return;
 if(handleWritingAction(name,el,api))return;
 if(handleStoryAction(name,el,api))return;
 toast('This action is not available in the workspace.');
}
const FEATURE_SWITCHES=new Set(['bodyState.tracking','bodyState.notices','writing.note']);
function isSetting(key){if(Object.hasOwn(defaultValues,key))return true;const match=/^blockStack\.overrides\.(.+)\.visibility$/.exec(key);return !!match&&['cyoa','world','inventory','quests','body','chatter','bonds','sheet',...state.values['blockStack.custom'].map(block=>block.id)].includes(match[1]);}
document.addEventListener('click',async event=>{
 const target=event.target.closest('button,a,[data-action]');if(!target)return;
 if(target.dataset.nav){event.preventDefault();if(dialog.open)closeModal();navigate(target.dataset.nav,{menu:sidebarOpen&&!!target.dataset.category});return;}
 if(target.dataset.toggle){const key=target.dataset.toggle;if(!FEATURE_SWITCHES.has(key))return;const on=target.getAttribute('aria-checked')!=='true';if(key==='bodyState.tracking')switchBodyTracking(state,on);else state.values[key]=on;changed();render();return;}
 if(target.dataset.choice){const key=target.dataset.choice;if(!isSetting(key))return;state.values[key]=target.dataset.value;changed();render();return;}
 if(target.dataset.subtab){if(target.dataset.subtab!=='notebook'||!['active','past'].includes(target.dataset.value))return;state.subtabs[target.dataset.subtab]=target.dataset.value;changed();render();return;}
 if(target.dataset.action){event.preventDefault();try{await action(target.dataset.action,target);}catch(error){console.error('Workspace action failed',error);toast('That action could not complete. Your other settings are still here.');}}
});
// A number field keeps its value inside its own min and max while typing.
const fieldNumber=el=>{let n=Number(el.value);if(el.min!==''&&n<Number(el.min))n=Number(el.min);if(el.max!==''&&n>Number(el.max))n=Number(el.max);return n;};
document.addEventListener('change',event=>{const el=event.target;if(handleRivalInput(event))return;if(handleLanguageInput(event,api))return;if(handleStoryChange(event,api))return;if(handleReputationChange(event))return;if(handleRelationshipChange(event,api))return;if(el.matches?.('[data-dev-select]')){void handleDevChange(event,api);return;}if(el.matches('[data-setting]')&&isSetting(el.dataset.setting)){state.values[el.dataset.setting]=el.type==='checkbox'?el.checked:(el.type==='number'||el.type==='range')?fieldNumber(el):el.value;changed();if(el.tagName==='SELECT'||el.type==='checkbox'||el.type==='range')render();}});
document.addEventListener('input',event=>{const el=event.target;if(el.id==='dock-size'){if(setDock({size:Number(el.value)})){const {size}=dockSettings(hostDock()),row=el.closest('.dock-choice');el.setAttribute('aria-valuetext',`${size}%`);row.querySelector('output').textContent=`${size}%`;row.querySelector('button').disabled=size===DOCK_SIZE.usual;}return;}if(handleRivalInput(event))return;if(handleBondsInput(event))return;if(handleLanguageInput(event,api))return;if(handleRelationshipInput(event,api))return;if(el.id==='setting-search'){document.getElementById('search-results').innerHTML=searchResults(el.value);return;}if(el.matches('input[data-setting]:not([type=checkbox]),textarea[data-setting]')&&isSetting(el.dataset.setting)){if(el.type==='range'){const labels=el.previousElementSibling;if(labels?.classList.contains('s-range-labels')){const nums=labels.querySelectorAll('b');if(nums.length===2){nums[0].textContent=(100-Number(el.value))+'%';nums[1].textContent=el.value+'%';}}}state.values[el.dataset.setting]=(el.type==='number'||el.type==='range')?fieldNumber(el):el.value;changed();}});
document.addEventListener('keydown',event=>{
 if(tokenPopover.handleKeydown(event))return;
 if(handleRelationshipKeydown(event))return;
 if(!dialog.open&&handleReputationKeydown(event,api))return;
 if(!dialog.open&&event.key==='Enter'&&event.target?.matches?.('.wc-currencies [name="currencyName"]')){event.preventDefault();handleCurrencyAction('currency:add',event.target,api);document.querySelector('.wc-currencies [name="currencyName"]')?.focus();return;}
 if(!dialog.open&&event.key==='Enter'&&!event.isComposing&&event.target?.matches?.('.wk-own [name="ownPhrase"]')){event.preventDefault();handleWritingAction('writing:own-add',event.target,api);document.querySelector('.wk-own [name="ownPhrase"]')?.focus();return;}
 if(!dialog.open&&handleBuildingKeydown(event,api))return;
 if(!dialog.open&&handleFamilyKeydown(event,api))return;
 if(!dialog.open&&handleBodyKeydown(event,api))return;
 if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){event.preventDefault();if(dialog.open)document.getElementById('setting-search')?.focus();else if(!recoveryOpen())openSearch();return;}
 if(dialog.open&&event.target.id==='setting-search'&&(event.key==='ArrowDown'||event.key==='Enter')){const first=dialog.querySelector('.search-result');if(first){event.preventDefault();event.key==='Enter'?first.click():first.focus();}return;}
 if(dialog.open&&event.target.matches('.search-result')&&['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const results=Array.from(dialog.querySelectorAll('.search-result')),i=results.indexOf(event.target),next=event.key==='Home'?0:event.key==='End'?results.length-1:event.key==='ArrowDown'?(i+1)%results.length:(i-1+results.length)%results.length;results[next]?.focus();return;}
 if(sidebarOpen&&!dialog.open){if(event.key==='Escape'){event.preventDefault();sidebarOpen=false;render();document.querySelector('[data-action="mobile-nav"]')?.focus();return;}if(event.key==='Tab'){const nodes=Array.from(document.querySelectorAll('.navigation-shell button:not([disabled]),.navigation-shell a[href]')),first=nodes[0],last=nodes.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}}
});
dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)requestClose();}});
dialog.addEventListener('cancel',event=>{event.preventDefault();requestClose();});
// Chrome may let a repeated Esc close the dialog without a cancel event it can stop.
dialog.addEventListener('keydown',event=>{if(event.key!=='Escape'||event.defaultPrevented||event.isComposing)return;if(tokenPopover.handleKeydown(event))return;event.preventDefault();requestClose();});
dialog.addEventListener('focusin',event=>{if(event.target.closest?.('[data-guard-changes]')&&event.target.matches?.('input,textarea,select'))guardFocus=event.target;});
// One finished reply is told of several times within a moment: the page is drawn again once, with the last.
// An update that comes while a dialog is open or a field is in use is missed until the dialog has closed
// or the field is left. It is drawn then, unless the page was drawn again meanwhile (render).
let storyFrame = 0, storyNews = false, storyMissed = false, pressed = false;
function drawStory() { storyFrame ||= requestAnimationFrame(() => { storyFrame = 0; if (storyNews || storyMissed) storyUpdated(); }); }
const catchUp = () => { if (storyMissed && !pressed) drawStory(); };
window.addEventListener('radiance-story-updated', () => { storyNews = true; drawStory(); });
function storyUpdated() {
  storyNews = storyMissed = false;
  if (!nativeMode || !['blocks','world','inventory','bonds','abilities','relationships','layout','quests','body','family','reputation','rivals','addons','preset','notebook','writing','devmode'].includes(state.activeTab)) return;
  if (dialog.open) { storyMissed = true; return; }
  if (state.activeTab === 'devmode') { void primeDevMode(api, {force: true}); return; }
  if (document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')) { storyMissed = true; return; }
  render();
}
dialog.addEventListener('close', catchUp);
document.addEventListener('focusout', catchUp);
// A button pressed to leave a field stays where it is until its click is done. A list keeps its own press.
document.addEventListener('pointerdown', event => { pressed = event.button === 0 && !event.target.closest?.('select'); }, true);
for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => { pressed = false; catchUp(); }, true);
// SillyTavern's Close button and Esc ask before the workspace goes away. An editor with
// unsaved changes asks first, as its own Cancel does. When saving keeps failing, a
// second Close within a few seconds closes without saving: the toast says so.
let blockedCloseAt = 0;
window.addEventListener('radiance-before-close', event => {
  if (dialog.open && (guardReturn || rivalDiscardCheck(api) || api.guardDirty())) {
    event.preventDefault();
    if (!guardReturn && api.guardDirty()) askDiscard();
    return;
  }
  if (!dirty || saveNow()) return;
  if (Date.now() - blockedCloseAt < 8000) { blockedCloseAt = 0; return; }
  blockedCloseAt = Date.now();
  event.preventDefault();
  toast(`Your latest changes could not be saved. ${noChat() ? 'Press' : 'Export a copy in Settings to keep them, or press'} Close again to close without them.`, {error: true});
});
window.addEventListener('pagehide',()=>{if(dirty)saveNow();});
window.addEventListener('storage',event=>{if(!nativeMode&&(event.key===STORAGE_KEY||event.key===SAVE_REVISION_KEY)&&readRevision()!==savedRevision)staleTab=true;});
// A wider or narrower screen can change whether the World State window fits beside the chat.
window.addEventListener('resize',()=>{if(state.activeTab!=='world'||dialog.open)return;const room=hostDock()?.room;if(room!==dockRoom){dockRoom=room;render();}});
window.addEventListener('resize',()=>{if(sidebarOpen&&window.innerWidth>960){sidebarOpen=false;render();}});
// A chat save that cannot be read is kept as it is. You can download it, or start
// this chat's workspace over (your carried settings stay), then import a backup.
function showRecovery() {
  let damagedText = null;
  try { damagedText = bridge?.damagedText?.() ?? null; } catch { damagedText = null; }
  if (damagedText === null || !bridge?.startOver) { app.textContent = restoreMessage; return false; }
  app.innerHTML = `<main class="recovery-card" role="alert"><h1>This chat’s workspace could not be read</h1><p>Its saved data is still there, unchanged. Download it to keep a copy, then start this chat’s workspace over. Your carried settings stay, and you can import a backup from Settings afterwards.</p>${repairedSave ? '<p>It can also open with the values that no longer fit trimmed or left out.</p>' : ''}<div class="recovery-actions"><button type="button" class="btn" data-recovery="download">${icon('download')}Download the saved data</button>${repairedSave ? '<button type="button" class="btn" data-recovery="repair">Open a repaired copy</button>' : ''}<button type="button" class="btn btn-danger" data-recovery="start">Start this chat’s workspace over</button></div></main>`;
  app.querySelector('[data-recovery="download"]')?.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([damagedText], {type: 'application/json'})), link = document.createElement('a');
    link.href = url; link.download = 'radiance-within-unreadable-save.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const begin = (button, next, done) => {
    if (button.dataset.confirm !== '1') { button.dataset.confirm = '1'; button.textContent = 'Press again to replace the unreadable save'; return; }
    try {
      // The workspace to open is checked before the unreadable save is let go.
      const candidate = next();
      bridge.startOver();
      state = candidate;
      restoreBlocked = false; storageAvailable = true; restoreMessage = '';
      bindHost();
      if (!saveNow()) return;
      render(); void primeDevMode(api).then(updateTokenSummary);
      toast(done);
    } catch (error) { toast(error.message || 'The workspace could not be started over.', {error: true}); }
  };
  const start = app.querySelector('[data-recovery="start"]'), repair = app.querySelector('[data-recovery="repair"]');
  start?.addEventListener('click', () => begin(start, freshWorkspace, 'This chat’s workspace was started over.'));
  repair?.addEventListener('click', () => begin(repair, () => repairedSave, 'The repaired copy is open and saved.'));
  return true;
}
let recoveryShown = false;
if (nativeMode && restoreBlocked) {
  recoveryShown = showRecovery();
} else {
  render();
  void primeDevMode(api).then(updateTokenSummary);
  if (nativeMode) void checkRelease().then(news => { if (news && !closed) render(); });
}
// The recovery card already says what happened.
if(restoreMessage&&!recoveryShown)toast(restoreMessage,{error:true});
