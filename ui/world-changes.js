// What the latest story reply changed in the World State: the scene, you, who
// came and who stepped away, what the people still here changed, your
// belongings and money, and the threads it opened or closed. `before` is the
// world without that reply and `after` the world with it (both from
// worldProjection, the first with that reply skipped). Parts switched off are
// left out, as the pop-up leaves them out.
import { isStoryReply } from './reply-blocks.js';
import { DETAIL_PART, NPC_FIELDS, PLAYER_FIELDS, SCENE_PART, placeOf } from './world-model.js';
import { sameDate } from './world-clock.js';

const text = value => typeof value === 'string' ? value.trim() : '';
const fold = value => text(value).normalize('NFKC').toLowerCase().replace(/^(?:the|a|an)\s+/, '').replace(/\s+/g, ' ');
const list = value => Array.isArray(value) ? value : [];
// The scene in the order the pop-up shows it.
export const CHANGE_SCENE = Object.freeze([['location', 'Location'], ['clock', 'Time'], ['date', 'Date'], ['season', 'Season'], ['weather', 'Weather'], ['mood', 'Atmosphere'], ['pace', 'Scene phase'], ['arc', 'Arc phase']]);
// The calendar and clock as the story last set them, before the clock runs on.
const told = view => ({ ...(view?.scene ?? {}), ...(view?.told ?? {}) });

export function worldChanges(before, after, { at = 0, off = [], world = true, inventory = true } = {}) {
  const hidden = new Set(off instanceof Set ? [...off] : list(off));
  const on = part => !hidden.has(part);
  const out = { at, scene: [], you: [], arrived: [], left: [], people: [], items: [], moved: [], money: [], opened: [], closed: [], count: 0 };
  if (!before || !after) return out;
  if (world) {
    const a = told(before), b = told(after);
    for (const [id, label] of CHANGE_SCENE) {
      if (!on(SCENE_PART[id])) continue;
      const from = text(a[id]), to = text(b[id]);
      if (to && fold(from) !== fold(to) && !(id === 'date' && sameDate(from, to))) out.scene.push({ id, label, from, to });
    }
    if (on('player')) {
      for (const field of PLAYER_FIELDS) {
        if (!on(DETAIL_PART[field.id])) continue;
        const from = text(before.player?.[field.id]), to = text(after.player?.[field.id]);
        if (to && fold(from) !== fold(to)) out.you.push({ id: field.id, label: field.label, from, to });
      }
    }
    if (on('cast')) {
      const was = list(before.cast).filter(person => text(person?.name));
      const now = list(after.cast).filter(person => text(person?.name));
      const find = (people, name) => people.find(person => fold(person.name) === fold(name));
      for (const person of now) {
        const prior = find(was, person.name);
        if (person.present && !prior?.present) out.arrived.push({ name: person.name, mood: on('feelings') ? text(person.mood) : '', back: !!prior });
        else if (!person.present && prior?.present) { if (on('offscreen')) out.left.push({ name: person.name, note: text(person.note) }); }
        else if (person.present && prior?.present) {
          for (const field of NPC_FIELDS) {
            if (!on(DETAIL_PART[field.id])) continue;
            const from = text(prior[field.id]), to = text(person[field.id]);
            if (to && fold(from) !== fold(to)) out.people.push({ name: person.name, id: field.id, label: field.label, from, to });
          }
        }
      }
      // Gone from the World State altogether: forgotten, or away while Stepped away is off.
      for (const person of was) if (person.present && !find(now, person.name)) out.left.push({ name: person.name, note: '' });
    }
    if (on('threads')) {
      const had = new Set(list(before.threads).map(fold)), has = new Set(list(after.threads).map(fold));
      out.opened = list(after.threads).filter(thread => text(thread) && !had.has(fold(thread)));
      out.closed = list(before.threads).filter(thread => text(thread) && !has.has(fold(thread)));
    }
  }
  if (inventory) {
    const had = list(before.items).filter(item => text(item?.name)), has = list(after.items).filter(item => text(item?.name));
    const qty = item => Number(item?.qty) || 0;
    for (const item of has) {
      const prior = had.find(other => fold(other.name) === fold(item.name));
      if (!prior || qty(prior) !== qty(item)) out.items.push({ name: item.name, from: prior ? qty(prior) : 0, to: qty(item) });
      // The same item, kept somewhere else now.
      else if (placeOf(item.note) && fold(placeOf(item.note)) !== fold(placeOf(prior.note))) out.moved.push({ name: item.name, from: placeOf(prior.note), to: placeOf(item.note) });
    }
    for (const item of had) if (!has.some(other => fold(other.name) === fold(item.name))) out.items.push({ name: item.name, from: qty(item), to: 0 });
    const money = view => list(view.wealth).filter(entry => text(entry?.currency) && Number.isFinite(entry.amount));
    const coins = money(before), purse = money(after);
    for (const entry of purse) {
      const prior = coins.find(other => fold(other.currency) === fold(entry.currency));
      const from = prior ? prior.amount : 0;
      if (from !== entry.amount) out.money.push({ currency: entry.currency, from, to: entry.amount });
    }
    for (const entry of coins) if (entry.amount && !purse.some(other => fold(other.currency) === fold(entry.currency))) out.money.push({ currency: entry.currency, from: entry.amount, to: 0 });
  }
  out.count = out.scene.length + out.you.length + out.arrived.length + out.left.length + out.people.length + out.items.length + out.moved.length + out.money.length + out.opened.length + out.closed.length;
  return out;
}

// The latest story reply in a chat: the last message that is not yours or a
// system note. A picture an image extension posts out of the story's sight is
// hidden like a hidden reply, but shows only its picture. -1 when there is none.
const hiddenPicture = message => !!message.is_system && message.extra?.inline_image === false && list(message.extra.media).length > 0;
export function latestReply(chat, { skip = -1 } = {}) {
  const messages = list(chat);
  for (let index = messages.length - 1; index >= 0; index--) {
    if (index !== skip && isStoryReply(messages[index]) && !hiddenPicture(messages[index])) return index;
  }
  return -1;
}
