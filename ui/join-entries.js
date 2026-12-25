// Joining two entries that are one person or one group, the same way on the Bonds page, in the Family
// Tree and in Fame & Infamy: pick the other entry, pick the name to keep, and see what comes out.
// What a join does to the entries belongs to each page; the names are in story-names.js.
import { esc, icon } from './ui.js';
import { namesOf } from './story-names.js';

const attrs = data => Object.entries(data).map(([key, value]) => `data-${esc(key)}="${esc(value)}"`).join(' ');
const btn = (label, action, data = {}, className = 'btn') => `<button type="button" class="${esc(className)}" data-action="${esc(action)}" ${attrs(data)}>${label}</button>`;
const cancel = '<button type="button" class="btn secondary" data-action="close-modal">Cancel</button>';
const words = name => new Set(String(name ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 2 && word !== 'the'));

// what: "person" or "group". others: { name, also, about, data }, where data goes with the choice.
export function openJoinPicker(api, { entry, others, what = 'person', action }) {
  const mine = words(namesOf(entry).join(' ')), like = other => [...words(namesOf(other).join(' '))].filter(word => mine.has(word)).length;
  // Whoever shares a word of the name is most likely the one.
  const sorted = others.map((other, index) => ({ other, index, near: like(other) })).sort((a, b) => b.near - a.near || a.index - b.index).map(item => item.other);
  api.modal({
    title: `Join ${entry.name} with…`,
    body: `<p class="j-intro">Pick the other entry of the same ${esc(what)}. You see what comes out before anything changes.</p><div class="j-list">${sorted.map(other => btn(`<span><strong>${esc(other.name)}</strong>${other.about ? `<small>${esc(other.about)}</small>` : ''}</span>${icon('chevron')}`, action, other.data, 'j-choice')).join('')}</div>`,
    footer: cancel,
  });
}
// result: lines of { label, value } about the joined entry.
export function openJoinConfirm(api, { names, what = 'person', result = [], notes = [], action, data }) {
  api.modal({
    title: `Join ${names[0]} and ${names[1]}?`,
    body: `<div class="j-form" data-guard-changes><fieldset class="j-names"><legend>Which name do you keep?</legend>${names.map((name, index) => `<label><input type="radio" name="join-name" value="${esc(name)}" ${index ? '' : 'checked'}><span>${esc(name)}</span></label>`).join('')}</fieldset>
      ${result.length ? `<div class="j-result"><span>Together</span><dl>${result.map(({ label, value }) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></div>` : ''}
      ${notes.map(text => `<p class="j-note">${esc(text)}</p>`).join('')}
      <p class="j-note">Both histories come together in one entry. Later replies that use the other name find this entry too. Joined entries cannot be taken apart again, so make sure that they are the same ${esc(what)}.</p></div>`,
    footer: cancel + btn('Join them', action, data, 'btn primary'),
  });
}
export const keptName = (dialog, names) => { const said = dialog?.querySelector?.('[name="join-name"]:checked')?.value; return names.includes(said) ? said : names[0]; };

// The other names in an editor: one that is unticked no longer leads here.
export function alsoField(entry) {
  const names = namesOf(entry).slice(1);
  return names.length ? `<fieldset class="j-names j-also"><legend>Also found under</legend>${names.map(name => `<label><input type="checkbox" name="also-name" value="${esc(name)}" checked><span>${esc(name)}</span></label>`).join('')}<p class="j-note">Replies that use one of these names mean this entry. Untick a name that belongs to somebody else.</p></fieldset>` : '';
}
export function alsoKept(dialog, entry) {
  const boxes = [...dialog?.querySelectorAll?.('[name="also-name"]') ?? []], off = boxes.filter(box => !box.checked).map(box => box.value);
  return namesOf(entry).slice(1).filter(name => !off.includes(name));
}
