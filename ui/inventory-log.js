// The Inventory's own history: what came in, went out or moved, with the reason
// the story gave. The Inventory page and the pop-up both draw it from here.
import { esc, bdi } from './ui.js';
import { formatAmount } from './world-model.js';
import { placeText } from './message-place.js';

const upper = text => text.charAt(0).toUpperCase() + text.slice(1);
export const itemTitle = name => upper(String(name ?? '').trim());
const signed = n => `${n > 0 ? '+' : '−'}${formatAmount(Math.abs(n))}`;

// "Got 2", "−1, 4 left", "All gone", "Moved to Guest room", "−2, 12 now".
export function inventoryChange(entry) {
  const step = Math.round((entry.to - entry.from) * 100) / 100;
  if (!step) return entry.where ? `Moved: ${upper(entry.where)}` : 'No change';
  if (entry.kind === 'money') return `${signed(step)}, ${formatAmount(entry.to)} now`;
  if (!entry.from) return entry.to > 1 ? `Got ${entry.to}` : 'Got it';
  if (!entry.to) return entry.from > 1 ? `All ${entry.from} gone` : 'Gone';
  return step > 0 ? `+${step}, ${entry.to} now` : `−${-step}, ${entry.to} left`;
}
const row = entry => `<li class="is-${entry.to > entry.from ? 'up' : entry.to < entry.from ? 'down' : 'moved'}"><b>${esc(itemTitle(entry.name))}</b><span>${esc(inventoryChange(entry))}</span><small>${entry.own ? 'Changed by you' : esc(placeText(entry.at, 'Message'))}${entry.why ? ` · ${bdi(itemTitle(entry.why))}` : ''}</small></li>`;
// Newest first. More than `shown` changes fold the older ones away.
export function changeHistory(log, { shown = 10, empty = 'Nothing yet.' } = {}) {
  const entries = (Array.isArray(log) ? log : []).filter(entry => entry && typeof entry.name === 'string').reverse();
  if (!entries.length) return `<p class="w-log-empty">${esc(empty)}</p>`;
  const older = entries.slice(shown);
  return `<ul class="w-log">${entries.slice(0, shown).map(row).join('')}</ul>${older.length ? `<details class="w-log-older"><summary>${older.length} earlier ${older.length === 1 ? 'change' : 'changes'}</summary><ul class="w-log">${older.map(row).join('')}</ul></details>` : ''}`;
}
