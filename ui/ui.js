export const esc = (value = '') => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// A name or value of the story inside a sentence: text that runs right to left stays within its own place.
export const bdi = value => `<bdi>${esc(value)}</bdi>`;
const paths = {
 tree:'<path d="M12 8v5m-7 4v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 13v4"/><rect x="9" y="2" width="6" height="6" rx="2"/><rect x="2" y="17" width="6" height="5" rx="1.5"/><rect x="9" y="17" width="6" height="5" rx="1.5"/><rect x="16" y="17" width="6" height="5" rx="1.5"/>',
 activity:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',
 hash:'<path d="M5 9h14M4 15h14M11 3 7 21M17 3l-4 18"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
 home:'<path d="m3 10 9-7 9 7v11h-6v-7H9v7H3Z"/>',
 keyboard:'<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M7 16h10"/>',
 bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
 compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5Z"/>',
 spark:'<path d="m12 2 2.7 6.7L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-3.3Z"/>',
 layers:'<path d="m12 3 10 5-10 5L2 8Z"/><path d="m2 12 10 5 10-5M2 16l10 5 10-5"/>',
 pen:'<path d="m16 3 5 5-9 9-7 2 2-7Z"/><path d="m14 5 5 5M3 21l3-3"/>',
 language:'<path d="M3 5h12M9 3v2M5 5c0 5 4 9 8 11M13 5c0 5-4 9-8 11M14 21l4-10 4 10M15.5 17h5"/>',
 blocks:'<path d="m12 2 5 3-5 3-5-3Zm-5 3v6l5 3 5-3V5M12 8v6M7 10l-5 3 5 3 5-3M2 13v6l5 3 5-3v-6M7 16v6M17 10l5 3-5 3-5-3M22 13v6l-5 3-5-3M17 16v6"/>',
 pin:'<path d="m9 3 6 0-1 6 4 4v2H6v-2l4-4ZM12 15v7"/>',
 book:'<path d="M6 3h13v18H6a3 3 0 0 1 0-6h13M6 3a3 3 0 0 0-3 3v12M8 7h7M8 10h5"/>',
 image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m21 15-6-6-7 9-3-4-2 3"/>',
 users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87M16 3a4 4 0 0 1 0 8"/><circle cx="9" cy="7" r="4"/>',
 user:'<circle cx="12" cy="7" r="4"/><path d="M4 22v-3a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v3"/>',
 cat:'<path d="m4 10-1-7 6 3h6l6-3-1 7c3 7-1 11-8 11S1 17 4 10Z"/><path d="M8 12v1m8-1v1m-5 3h2m-8 0H1m18 0h4"/>',
 ban:'<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
 archive:'<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v13h14V8M9 12h6"/>',
 settings:'<path d="m9 3-1 3-3 1-2 3 2 3 0 3 3 2 1 3h5l1-3 3-2 0-3 2-3-2-3-3-1-1-3Z"/><circle cx="11.5" cy="12" r="3"/>',
 chip:'<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 1v4m6-4v4M9 19v4m6-4v4M1 9h4m-4 6h4m14-6h4m-4 6h4M9 9h6v6H9Z"/>',
 film:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18m10-18v18M3 8h4M3 16h4M17 8h4m-4 8h4M7 12h10"/>',
 panel:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18"/>',
 search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
 chevron:'<path d="m9 5 7 7-7 7"/>',
 'chevron-up':'<path d="m5 15 7-7 7 7"/>',
 'chevron-down':'<path d="m5 9 7 7 7-7"/>',
 down:'<path d="m5 9 7 7 7-7"/>',
 check:'<path d="m5 12 4 4L19 6"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',
 power:'<path d="M12 2v10M6 5a9 9 0 1 0 12 0"/>',
 reset:'<path d="M3 10a9 9 0 1 1 1 7M3 3v7h7"/>',
 code:'<path d="m7 6-6 6 6 6m10-12 6 6-6 6M14 3l-4 18"/>',
 save:'<path d="M4 3h13l4 4v14H3V3ZM7 3v6h9V3M7 21v-8h10v8"/>',
 globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
 gem:'<path d="m3 8 4-5h10l4 5-9 13Zm0 0h18M7 3l5 18 5-18M7 8l5-5 5 5"/>',
 feather:'<path d="M20 3c3 8-3 14-11 13l-6 5 5-6C7 7 13 1 20 3ZM8 15l8-8"/>',
 bolt:'<path d="m13 2-9 12h7l-1 8 10-13h-8Z"/>',
 cloud:'<path d="M7 18H5a4 4 0 0 1 0-8 7 7 0 0 1 13-2 5 5 0 0 1 1 10h-2"/><path d="m9 13-3 3 3 3m6-6 3 3-3 3"/>',
 hourglass:'<path d="M5 3h14M5 21h14M7 3v4l10 10v4M17 3v4L7 17v4"/>',
 laptop:'<path d="M5 16V4h14v12M3 16h18l2 4H1Z"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 14v3"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
 alert:'<path d="M10.3 4.2 2.8 17.4A2 2 0 0 0 4.5 20.4h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z"/><path d="M12 9.5v4.5M12 17.2h.01"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9 8a3 3 0 0 1 6 0c0 2-3 2-3 5m0 4h.01"/>',
 eye:'<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12Z"/><circle cx="12" cy="12" r="3"/>',
 message:'<path d="M21 11a8 8 0 0 1-8 8H8l-5 3V11a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z"/><path d="M7 9h10M7 13h7"/>',
 copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
 wand:'<path d="m3 21 12-12 3 3L6 24M13 11l3 3M17 1v4m-2-2h4M7 3v4M5 5h4M20 15v4m-2-2h4"/>',
 sliders:'<path d="M4 3v4m0 4v10M12 3v10m0 4v4M20 3v4m0 4v10M1 7h6v4H1ZM9 13h6v4H9ZM17 7h6v4h-6Z"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 minus:'<path d="M5 12h14"/>',
 forward:'<path d="M20 11V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v13l4-4h4m3 3h7m-3-3 3 3-3 3"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M3 15v6h18v-6"/>',
 upload:'<path d="M12 15V3m-5 5 5-5 5 5M3 15v6h18v-6"/>',
 link:'<path d="M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2"/>',
 external:'<path d="M14 3h7v7M10 14 21 3M10 3H3v18h18v-7"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 heart:'<path d="M12 21 3 12C-2 5 6 0 12 6 18 0 26 5 21 12Z"/>',
 trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M9 10v7m6-7v7"/>',
 grip:'<circle cx="9" cy="5" r=".8"/><circle cx="15" cy="5" r=".8"/><circle cx="9" cy="12" r=".8"/><circle cx="15" cy="12" r=".8"/><circle cx="9" cy="19" r=".8"/><circle cx="15" cy="19" r=".8"/>',
 shield:'<path d="m12 2 9 4v7c0 5-9 9-9 9s-9-4-9-9V6Z"/><path d="m7 12 3 3 6-6"/>',
 moon:'<path d="M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z"/>',
 more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
 play:'<path d="m7 3 14 9-14 9Z"/>',
 refresh:'<path d="M20 8a9 9 0 0 0-15-3L2 8m0-6v6h6M4 16a9 9 0 0 0 15 3l3-3m0 6v-6h-6"/>',
 file:'<path d="M14 2H4v20h16V8Zm0 0v6h6M8 12h8M8 16h6"/>',
 flag:'<path d="M4 22V3c5-4 11 4 16 0v12c-5 4-11-4-16 0"/>'
};
export function icon(name,cls='') { return `<svg class="icon ${esc(cls)}" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.spark}</svg>`; }
// Whether a form field holds something else than when its editor opened. A story reply may
// have changed the record meanwhile, and then only what you edited replaces what it wrote.
export const touched = (root, name) => editedField(root?.querySelector?.(`[name="${esc(name)}"]`));
export function editedField(el) {
  if (!el) return false;
  if (el.options) { const first = [...el.options].find(option => option.defaultSelected) ?? el.options[0]; return el.value !== first?.value; }
  if (el.type === 'checkbox') return el.checked !== el.defaultChecked;
  return el.value !== el.defaultValue;
}
export const get=(state,key,fallback='') => state.values[key] ?? fallback;
export const badge=(text,tone='neutral') => `<span class="badge ${esc(tone)}">${esc(text)}</span>`;
export function card(title,subtitle,body,extra='') {return `<section class="panel ${esc(extra)}"><header class="panel-head"><div><h2>${title}</h2>${subtitle?`<p>${subtitle}</p>`:''}</div></header><div class="panel-body">${body}</div></section>`;}
// Help text is linked to its control. A row of repeated fields (such as
// "Source 2") can give each control a fuller accessible name.
let helpSequence=0;
export function field(label,control,help='',accessibleName='') {
 const name=esc(accessibleName||label),helpId=help?`field-help-${++helpSequence}`:'';
 // The reader-facing label takes precedence over a control's internal state key.
 // Group controls keep their individual button names and receive the field name
 // on the group itself.
 const labelAttrs=attrs=>`${attrs.replace(/\saria-label="[^"]*"/gi,'').replace(/\saria-labelledby="[^"]*"/gi,'')} aria-label="${name}"${helpId&&!/\saria-describedby=/i.test(attrs)?` aria-describedby="${helpId}"`:''}`;
 const labelled=String(control)
  .replace(/<(input|select|textarea)\b([^>]*)>/gi,(_,tag,attrs)=>`<${tag}${labelAttrs(attrs)}>`)
  .replace(/<(div|span)\b([^>]*\brole="(?:group|radiogroup)"[^>]*)>/gi,(_,tag,attrs)=>`<${tag}${labelAttrs(attrs)}>`);
 return `<label class="field"><span class="field-label">${esc(label)}</span>${labelled}${help?`<span class="field-help" id="${helpId}">${esc(help)}</span>`:''}</label>`;
}
export function select(key,options,state,fallback='') {let v=get(state,key,fallback);return `<span class="select-wrap"><select data-setting="${esc(key)}" aria-label="${esc(key.split('.').pop())}">${options.map(o=>{let value=typeof o==='string'?o:o.value;let label=typeof o==='string'?o:o.label;return `<option value="${esc(value)}" ${String(v)===String(value)?'selected':''}>${esc(label)}</option>`;}).join('')}</select>${icon('down')}</span>`;}
export const input=(key,state,fallback='',type='text',placeholder='') => `<input type="${esc(type)}" data-setting="${esc(key)}" value="${esc(get(state,key,fallback))}" placeholder="${esc(placeholder)}" aria-label="${esc(key.split('.').pop())}" ${type==='number'?'min="0"':''}>`;
export const textarea=(key,state,fallback='',placeholder='') => `<textarea data-setting="${esc(key)}" rows="5" placeholder="${esc(placeholder)}" aria-label="${esc(key.split('.').pop())}">${esc(get(state,key,fallback))}</textarea>`;
// A switch that is not a workspace value: its action answers the click.
export const switchRow=({label,desc='',on,action,data=''})=>`<div class="setting-row"><div class="setting-copy"><span class="setting-label">${esc(label)}</span>${desc?`<p>${esc(desc)}</p>`:''}</div><button type="button" class="switch ${on?'on':''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-action="${esc(action)}"${data}><span></span></button></div>`;
export function toggle(key,label,desc,state,fallback=false){const on=!!get(state,key,fallback);return `<div class="setting-row"><div class="setting-copy"><span class="setting-label">${esc(label)}</span>${desc?`<p>${esc(desc)}</p>`:''}</div><button type="button" class="switch ${on?'on':''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-toggle="${esc(key)}"><span></span></button></div>`;}
export function choice(key,options,state,fallback=''){const v=get(state,key,fallback);return `<div class="segmented" role="group" aria-label="${esc(key.split('.').pop())}">${options.map(o=>{const value=typeof o==='string'?o:o.value;const label=typeof o==='string'?o:o.label;return `<button type="button" data-choice="${esc(key)}" data-value="${esc(value)}" class="${String(v)===String(value)?'selected':''}" aria-pressed="${String(v)===String(value)}">${esc(label)}</button>`;}).join('')}</div>`;}
export function subnav(page,options,state,fallback=''){const v=state.subtabs[page]||fallback||options[0]?.id;return `<div class="subnav" role="group" aria-label="${esc(page)} pages">${options.map(o=>`<button type="button" aria-pressed="${v===o.id}" class="${v===o.id?'active':''}" data-subtab="${esc(page)}" data-value="${esc(o.id)}">${esc(o.label)}</button>`).join('')}</div>`;}
// The letter that stands for somebody: "The big one" is B.
export const initialOf = name => (String(name ?? '').replace(/^\s*(?:the|a|an)\s+/i, '').match(/\p{L}|\p{N}/u) || ['?'])[0].toUpperCase();
