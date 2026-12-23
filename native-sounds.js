const SLOT = 'radiance-within:cinematic-sounds';
export const SOUND_RULE = 'Cinematic Sounds is enabled for this roleplay reply. When an action already causes a relevant, audible environmental sound, you may render its short phonetic cue in Markdown bold inside the narration’s single asterisks, keeping the outer pair: *The latch gives a **click**.* A spoken sound stays inside its quotation marks. Quiet beats may have none. Preserve the user’s actions, spoken dialogue and HUD fields. Do not add a sound, movement or line of dialogue solely to use this styling. In OOC discussion omit this feature.';

export function attachSounds({getContext,currentScope,storage,isReleaseSelected}) {
  const {eventSource,eventTypes,event_types}=getContext();
  const types=eventTypes??event_types;
  const listeners=[];
  let epoch=0, slot=false, owner=null, disposed=false;
  const on=(key,fn)=>{ if(types?.[key]){listeners.push([types[key],fn]);eventSource.on(types[key],fn);} };
  function enabled(scope) {
    if (!scope || currentScope()!==scope) return false;
    try { return JSON.parse(storage.getItem(scope))?.values?.['onomatopoeia.enabled'] === true; } catch { return false; }
  }
  function clear() {
    epoch++;
    owner=null;
    if(slot){slot=false;getContext().setExtensionPrompt(SLOT,'',-1,0,false,0);}
  }
  async function start(type,options,dryRun) {
    if(dryRun!==false)return;
    clear();
    // Every story reply (new, swipe, regenerate, continue) gets the same optional styling rule.
    if(!['normal','swipe','regenerate','continue'].includes(type||'normal')||options?.automatic_trigger||options?.quiet_prompt||options?.quietToLoud||options?.signal?.aborted)return;
    const scope=currentScope(),chat=getContext().chat,version=epoch;
    const current=()=>!disposed&&version===epoch&&getContext().chat===chat&&enabled(scope)&&!options?.signal?.aborted;
    if(!current())return;
    try {
      if(await isReleaseSelected()!==true||!current())return;
      owner=scope;slot=true;
      getContext().setExtensionPrompt(SLOT,SOUND_RULE,1,0,false,0,async()=>current()&&await isReleaseSelected()===true&&current());
    } catch { if(version===epoch)clear(); }
  }
  on('GENERATION_STARTED',start);
  for (const type of ['CHAT_COMPLETION_SETTINGS_READY','GENERATION_ENDED','GENERATION_STOPPED','CHAT_CHANGED','CHAT_LOADED','CHAT_DELETED','GROUP_CHAT_DELETED','CHAT_RENAMED','PERSONA_CHANGED']) on(type,clear);
  return {
    refresh(){if(slot&&!enabled(owner))clear();},
    dispose(){disposed=true;clear();for(const [type,fn] of listeners)(eventSource.removeListener??eventSource.off).call(eventSource,type,fn);},
  };
}
