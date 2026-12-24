import { card, esc, icon } from './ui.js';
import { storyLore } from './story-lore.js';

// The currencies used in this story. Bounty notices and quest rewards offer
// them; nothing is converted or summed across currencies.
export const CURRENCY_LIMITS = Object.freeze({ items: 12, name: 40, suggestions: 8 });
export const CURRENCY_KEY = 'world.currencies';
export const currencyDefaults = Object.freeze({ [CURRENCY_KEY]: Object.freeze(['silver', 'gold']) });

const fold = value => value.trim().toLowerCase().replace(/\s+/g, ' ');
// "crowns" and "crown" are one currency for duplicate checks.
const stem = value => fold(value).replace(/(?:ies)$/, 'y').replace(/(?<=[a-z]{3})s$/, '');

export function normalizeCurrencies(value, { strict = false } = {}) {
  const fail = message => { if (strict) throw new TypeError(message); };
  if (!Array.isArray(value)) { fail('Story currencies must be a list.'); return []; }
  if (value.length > CURRENCY_LIMITS.items) fail(`Story currencies are limited to ${CURRENCY_LIMITS.items}.`);
  const result = [], seen = new Set();
  for (const item of value.slice(0, CURRENCY_LIMITS.items)) {
    if (typeof item !== 'string') { fail('Each story currency must be text.'); continue; }
    const name = item.trim().replace(/\s+/g, ' ');
    if (!name || name.length > CURRENCY_LIMITS.name) { fail(`Each story currency needs 1 to ${CURRENCY_LIMITS.name} characters.`); continue; }
    if (seen.has(stem(name))) continue;
    seen.add(stem(name)); result.push(name);
  }
  return result;
}
export function getCurrencies(state) {
  return normalizeCurrencies(state?.values?.[CURRENCY_KEY] ?? []);
}

// Lorebook suggestions are a plain text scan, never a model call: each one
// quotes where it was found, and nothing is saved until the person adds it.
const METALS = 'gold|golden|silver|copper|bronze|brass|iron|platinum|electrum|steel';
const NOUNS = 'coins?|crowns?|marks?|pieces?|pennies|penny|pence|shillings?|sovereigns?|ducats?|florins?|guilders?|thalers?|talers?|drachmae?|drachmas|denarii|denarius|dinars?|dirhams?|dollars?|credits?|yen|gil|zeni|rupees?|euros?|ryo|stags?|dragons?|nobles?|royals?|bits?|chips?|scrip|caps|bottlecaps?';
const SAFE_NOUNS = 'coins?|crowns?|pennies|penny|pence|shillings?|sovereigns?|ducats?|florins?|guilders?|thalers?|talers?|drachmae?|drachmas|denarii|denarius|dinars?|dirhams?|dollars?|credits?|yen|gil|zeni|rupees?|euros?|ryo|scrip|bottlecaps?';
const patterns = [
  // "12 gold crowns", "250 silver", "30 credits"
  new RegExp(`\\b\\d[\\d,.]*\\s+((?:${METALS})(?:\\s+(?:${NOUNS}))?|(?:${SAFE_NOUNS}))\\b`, 'giu'),
  // "silver stags", "copper pennies"
  new RegExp(`\\b((?:${METALS})\\s+(?:${NOUNS}))\\b`, 'giu'),
];
// Longer verb phrases come first so "is called the Mark" yields "Mark".
const declared = /\bcurrenc(?:y|ies)\b[^.!?\n:]{0,40}?(?:\b(?:is|are)\s+(?:called|known\s+as|named)\b|\b(?:called|known\s+as|named|includes?|consists?\s+of|is|are)\b|:)\s*:?\s*([^.!?\n;]{2,120})/giu;
const article = /^(?:the|a|an|its|their)\s+/iu;
// "Information is the real currency here": a figure of speech, not money.
const FIGURATIVE = /^(?:not|no|never)\b|^(?:command|reputation|power|trust|information|influence|respect|favou?rs?|time|blood|life|lives|faith|hono(?:u)?r|knowledge|secrets?|fear|loyalty|status|souls?|mana|magic|attention|currency)$/iu;

function declaredNames(text) {
  const names = [];
  for (const match of text.matchAll(declared)) {
    for (const part of match[1].split(/,|\band\b|\bor\b/iu)) {
      const name = part.trim().replace(article, '').replace(/\s*\(.*$/u, '');
      if (/^[\p{L}][\p{L}' -]{1,38}$/u.test(name) && name.split(/\s+/).length <= 3 && !FIGURATIVE.test(name)) names.push(name);
    }
  }
  return names;
}

export function suggestCurrencies(loreData, existing = []) {
  const known = new Set(existing.map(stem)), found = new Map();
  const add = (raw, where) => {
    const name = fold(raw);
    if (!name || name.length > CURRENCY_LIMITS.name || known.has(stem(name))) return;
    const key = stem(name), entry = found.get(key) || { name, count: 0, sources: [] };
    entry.count++;
    if (name.endsWith('s') && !entry.name.endsWith('s')) entry.name = name;
    if (where && !entry.sources.includes(where) && entry.sources.length < 3) entry.sources.push(where);
    found.set(key, entry);
  };
  // Paused books, disabled entries and excluded entries are skipped.
  const excluded = new Set((loreData?.excluded ?? []).map(item => `${item.bookId}\u0000${item.entryId}`));
  for (const book of loreData?.books ?? []) {
    if (book.mode === 'paused') continue;
    for (const entry of book.entries ?? []) {
      if (entry.enabled === false || excluded.has(`${book.id}\u0000${entry.id}`)) continue;
      const text = `${entry.title || ''}\n${entry.content || ''}`, where = entry.title || book.name || '';
      // Both patterns can match the same words ("3 copper bits"); count each spot once.
      const spots = new Set();
      for (const pattern of patterns) {
        for (const match of text.matchAll(pattern)) {
          const start = match.index + match[0].lastIndexOf(match[1]);
          if (spots.has(start)) continue;
          spots.add(start); add(match[1], where);
        }
      }
      for (const name of declaredNames(text)) add(name, where);
    }
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, CURRENCY_LIMITS.suggestions);
}

// Shown beside fields that take an amount, such as bounty notices and quest rewards.
export function currencyHint(state) {
  const currencies = getCurrencies(state);
  return currencies.length ? `Currencies in this story: ${currencies.join(', ')}.` : 'Set this story’s currencies on the Inventory page to see them here.';
}
export function currencyList(state, id) {
  return `<datalist id="${esc(id)}">${getCurrencies(state).map(name => `<option value="${esc(name)}"></option>`).join('')}</datalist>`;
}

// Suggestions belong to the lorebooks they were read from; any change to
// those lorebooks clears them.
let suggestions = null, suggestedFrom = '';
const loreStamp = data => JSON.stringify([data.excluded.length, data.books.map(book => [book.id, book.mode, book.entries.length, book.entries.reduce((sum, entry) => sum + (entry.enabled === false ? 0 : 1) + (entry.content || '').length, 0)])]);
export function invalidateCurrencySuggestions() { suggestions = null; suggestedFrom = ''; }
// The list itself, for the fold under the money on the Inventory page.
export function renderCurrencies(state) {
  const currencies = getCurrencies(state);
  if (suggestions !== null && suggestedFrom !== loreStamp(storyLore(state))) invalidateCurrencySuggestions();
  const chips = currencies.length ? currencies.map(name => `<span class="wc-chip">${esc(name)}<button type="button" class="wc-remove" data-action="currency:remove" data-name="${esc(name)}" aria-label="Remove ${esc(name)}">${icon('close')}</button></span>`).join('') : '<p class="wc-empty">No currencies yet. Bounty notices and quest rewards accept any text until you add some.</p>';
  const found = suggestions === null ? '' : suggestions.length
    ? `<div class="wc-suggestions"><p>Found in your lorebooks. Add the ones this story uses:</p>${suggestions.map(item => `<div class="wc-suggestion"><div><strong>${esc(item.name)}</strong><small>${esc(`${item.count} mention${item.count === 1 ? '' : 's'}${item.sources.length ? ` · ${item.sources.join(', ')}` : ''}`)}</small></div><button type="button" class="btn btn-sm" data-action="currency:accept" data-name="${esc(item.name)}">${icon('plus')}Add</button></div>`).join('')}</div>`
    : storyLore(state).books.length ? '<p class="wc-empty">No new currency names found in your lorebooks. Add them by hand above.</p>'
      : '<p class="wc-empty">No lorebook entries apply to this chat yet. They come from SillyTavern’s active lorebooks once the story names something in them. You can also add currencies by hand above.</p>';
  return `<div class="wc-currencies"><div class="wc-chips">${chips}</div><div class="wc-add"><input class="input" name="currencyName" data-keep-draft maxlength="${CURRENCY_LIMITS.name}" placeholder="e.g. gold crowns" aria-label="Currency name"><button type="button" class="btn" data-action="currency:add">${icon('plus')}Add currency</button><button type="button" class="btn btn-subtle" data-action="currency:suggest">${icon('book')}Suggest from lorebooks</button></div>${found}<p class="wc-note">Suggestions come from a text search of SillyTavern’s lorebook entries that apply to this chat. Nothing is added until you choose it, and amounts in different currencies are never added together.</p></div>`;
}
// As a card of its own, where the Inventory page has no money to show: without a chat, or switched off.
export const renderCurrencyCard = state => card('Story currencies', 'The money people use in this story. Bounty notices and quest rewards offer these names.', renderCurrencies(state));

function save(api, next, message) {
  api.state.values[CURRENCY_KEY] = normalizeCurrencies(next, { strict: true });
  if (suggestions) suggestions = suggestions.filter(item => !api.state.values[CURRENCY_KEY].some(name => stem(name) === stem(item.name)));
  api.changed(); api.render(); if (message) api.toast(message);
}
export function handleCurrencyAction(name, el, api) {
  if (!name.startsWith('currency:')) return false;
  const action = name.slice(9), current = getCurrencies(api.state);
  try {
    if (action === 'add') {
      const control = el.closest('.wc-currencies')?.querySelector('[name="currencyName"]');
      const value = String(control?.value ?? '').trim().replace(/\s+/g, ' ');
      if (!value) throw new TypeError('Type a currency name first, such as “gold crowns”.');
      if (value.length > CURRENCY_LIMITS.name) throw new TypeError(`Use up to ${CURRENCY_LIMITS.name} characters.`);
      if (current.some(item => stem(item) === stem(value))) throw new TypeError(`${value} is already in the list.`);
      if (current.length >= CURRENCY_LIMITS.items) throw new TypeError(`A story can list up to ${CURRENCY_LIMITS.items} currencies.`);
      control.value = '';
      save(api, [...current, value], `Added ${value}.`);
    } else if (action === 'remove') {
      save(api, current.filter(item => item !== el.dataset.name), `Removed ${el.dataset.name}. Existing notices and rewards keep their text.`);
    } else if (action === 'suggest') {
      const lore = storyLore(api.state);
      suggestions = suggestCurrencies(lore, current); suggestedFrom = loreStamp(lore);
      api.render();
    } else if (action === 'accept') {
      const value = String(el.dataset.name ?? '');
      if (current.length >= CURRENCY_LIMITS.items) throw new TypeError(`A story can list up to ${CURRENCY_LIMITS.items} currencies.`);
      save(api, [...current, value], `Added ${value}.`);
    } else return false;
  } catch (error) { api.toast(error.message || 'The currency could not be saved.'); }
  return true;
}
