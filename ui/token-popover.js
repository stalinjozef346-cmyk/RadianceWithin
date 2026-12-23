// A small, nonmodal token tooltip. Click/tap pins it; hover and focus need no click.
export function createTokenPopover({renderContent,canOpen=()=>true}){
 let pinned=false,overTrigger=false,overPanel=false,focused=false,dismissed=false,closeTimer;
 const trigger=()=>document.querySelector('.brand-tokens');
 const panel=()=>document.getElementById('token-breakdown-popover');
 const visible=()=>{const node=panel();return !!node&&!node.hidden;};
 const clearClose=()=>{clearTimeout(closeTimer);closeTimer=undefined;};
 function part(node){
  if(node?.closest?.('.brand-tokens'))return 'trigger';
  if(node?.closest?.('#token-breakdown-popover'))return 'panel';
  return '';
 }
 function position(){
  const button=trigger(),popup=panel();if(!button||!popup||popup.hidden)return;
  const anchor=button.getBoundingClientRect(),box=popup.getBoundingClientRect();
  const width=document.documentElement.clientWidth||window.innerWidth,height=window.innerHeight;
  const left=Math.max(12,Math.min(anchor.right-box.width,width-box.width-12));
  const below=anchor.bottom+8,above=anchor.top-box.height-8;
  const top=Math.max(12,Math.min(below+box.height<=height-12?below:above,height-box.height-12));
  popup.style.left=`${Math.round(left)}px`;
  popup.style.top=`${Math.round(top)}px`;
 }
 function hide(suppress=false){
  clearClose();pinned=false;dismissed=suppress;
  const popup=panel();if(popup)popup.hidden=true;
  trigger()?.setAttribute('aria-expanded','false');
 }
 function reveal(){
  clearClose();if(dismissed||!canOpen())return;
  const popup=panel(),button=trigger();if(!popup||!button)return;
  popup.innerHTML=renderContent();popup.hidden=false;
  button.setAttribute('aria-expanded','true');position();
 }
 function closeWhenOutside(){
  clearClose();
  if(pinned||overTrigger||overPanel||focused)return;
  closeTimer=setTimeout(()=>{if(!pinned&&!overTrigger&&!overPanel&&!focused)hide();},180);
 }
 function reset(){hide();overTrigger=false;overPanel=false;focused=false;}
 function show(){dismissed=false;pinned=true;reveal();}
 function toggle(){if(pinned)hide(true);else show();}
 function update(){const popup=panel();if(!popup)return;popup.innerHTML=renderContent();if(!popup.hidden){if(canOpen())position();else reset();}}
 function handleKeydown(event){
  if(event.key!=='Escape'||!visible())return false;
  event.preventDefault();hide(true);return true;
 }
 document.addEventListener('pointerover',event=>{
  if(event.pointerType==='touch')return;
  const next=part(event.target),previous=part(event.relatedTarget);if(!next||next===previous)return;
  if(next==='trigger'){overTrigger=true;dismissed=false;}else overPanel=true;
  reveal();
 });
 document.addEventListener('pointerout',event=>{
  if(event.pointerType==='touch')return;
  const previous=part(event.target),next=part(event.relatedTarget);if(!previous||previous===next)return;
  if(previous==='trigger')overTrigger=false;else overPanel=false;
  if(next==='trigger')overTrigger=true;if(next==='panel')overPanel=true;
  closeWhenOutside();
 });
 document.addEventListener('focusin',event=>{
  if(part(event.target)==='trigger'){focused=true;dismissed=false;reveal();}
  else if(!part(event.target)){focused=false;if(pinned)hide(true);else closeWhenOutside();}
 });
 document.addEventListener('focusout',event=>{
  if(part(event.target)!=='trigger'||part(event.relatedTarget)==='trigger')return;
  focused=false;pinned=false;closeWhenOutside();
 });
 document.addEventListener('pointerdown',event=>{if(!part(event.target)&&visible())hide(true);},true);
 window.addEventListener('resize',()=>{if(visible()){if(canOpen())position();else reset();}});
 window.addEventListener('scroll',()=>{if(visible())position();},true);
 return {toggle,show,update,reset,handleKeydown};
}
