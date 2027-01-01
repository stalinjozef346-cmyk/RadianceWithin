// Two buttons beside SillyTavern's own at the left of the message box.
//
// World State opens the panels Megumin Suite draws under a reply (World
// State, Bonds, NPC Inner Chatter, Notebook…) in a pop-up window, instead of
// under every reply. The panels are only a display: Megumin reads its blocks
// from the reply text, so taking the drawn card out of the reply and back
// changes nothing it tracks. The card itself is moved, not copied, so its
// tabs and buttons (Revert, Edit, Read again, choices) keep working.
//
// Quick access lists the workspace's own systems that are not reply panels
// (Family Tree, Rivals, Fame & Infamy, Building Layout…), only those switched
// on, and opens the workspace on the one picked.
//
// With these two in place, Megumin's floating wand is hidden. Its window
// holds Megumin's own writing styles, reasoning modules and preset options,
// which the Radiance Within preset replaces, so nothing here opens it.

import { renderWorldCard, TAB_PAGES } from './host-world-card.js';
import { handleBodyAction, resetBodySelection } from './ui/body-state.js';
import { handleQuestAction } from './ui/quest-state.js';
import { handleBuildingPanel, showCurrentRoom } from './ui/building-layout.js';
import { systemOn } from './ui/systems.js';
import { tickLiveClocks } from './ui/live-panels.js';
import { dockSettings } from './ui/world-dock.js';
import { heldReads, watchDock } from './host-dock.js';
import { releaseName } from './release/contract.js';

// Megumin draws an empty card it keeps hidden when a reply has no blocks.
const HUD_CARD = '.meg-blocks:not(.meg-blocks-empty)';
const MEGUMIN_LAUNCHER = 'prompt-slot-fixed-btn';
const INLINE_KEY = 'radiance-within:hud-inline';
export const PLACE_KEY = 'radiance-within:hud-window';
// A phone, upright or on its side: the same sizes as in host.css.
export const FULL_SCREEN = '(max-width: 700px), (max-width: 1000px) and (max-height: 500px)';
const WITHDRAWN_AFTER = 400;
export const HUD_BUTTON_ID = 'radiance-within-hud-button';
export const QUICK_BUTTON_ID = 'radiance-within-quick-button';
export const HUD_WINDOW_ID = 'radiance-hud-window';
export const QUICK_MENU_ID = 'radiance-quick-menu';
export const DOCK_TAB_ID = 'radiance-dock-tab';
export const POPUP_CLASS = 'radiance-hud-popup';
export const LAUNCHER_HIDDEN_CLASS = 'radiance-hide-megumin-launcher';
// The workspace stylesheets the pop-up's panels use, in the order the workspace loads them.
export const PANEL_SHEETS = Object.freeze([
  ['world-state', './ui/world-state.css'], ['bonds', './ui/bonds.css'], ['quest-state', './ui/quest-state.css'],
  ['body-map', './ui/body-diagram.css'], ['body-state', './ui/body-state.css'], ['building-diagram', './ui/building-diagram.css'], ['building-layout', './ui/building-layout.css'],
  ['live-panels', './ui/live-panels.css'], ['world-live', './ui/world-live.css'],
  ['host-dock', './host-dock.css'],
]);
// The window opens this size until you resize it; the size you leave it at is kept.
const DEFAULT_SIZE = Object.freeze({width: 1120, height: 820});
// The pop-up's HTML without the running clock's minutes, to tell a real change from the clock moving on.
const clockless = html => String(html).replace(/(<strong data-rp-clock[^>]*>)[^<]*/g, '$1').replace(/(<strong data-rp-date>)[^<]*/g, '$1');

// The workspace systems reached from Quick access, in the workspace's order.
// World State and the blocks of your block stack (Inventory, Quests
// & Tasks, Body State) are tabs of the World State pop-up; the Notebook, which
// no tab shows, is here. Bonds are in Character State, with their Edit button.
export const QUICK_PAGES = Object.freeze([
  {id: 'abilities', title: 'Abilities', icon: 'fa-wand-sparkles'},
  {id: 'family', title: 'Family Tree', icon: 'fa-sitemap'},
  {id: 'layout', title: 'Building Layout', icon: 'fa-house'},
  {id: 'reputation', title: 'Fame & Infamy', icon: 'fa-bullhorn'},
  {id: 'rivals', title: 'Rivals', icon: 'fa-chess-knight'},
  {id: 'relationships', title: 'NPC Relationships', icon: 'fa-people-arrows'},
  {id: 'notebook', title: 'The Notebook', icon: 'fa-book'},
]);
export function quickPages(values) {
  const v = values && typeof values === 'object' ? values : {};
  return QUICK_PAGES.filter(page => systemOn(v, page.id));
}

// What each answer of useRelease means, for the toast Quick access shows.
export const RELEASE_MESSAGES = Object.freeze({
  added: 'Radiance Within is on: its preset was added and selected.',
  selected: 'Radiance Within is on: its preset is selected.',
  changed: 'The selected Radiance Within preset was edited. Radiance Within still runs with it; restore the original from the workspace’s Preset page if replies look wrong.',
  'not-chat-completion': 'Radiance Within needs a Chat Completion API. Switch the API type in the connection panel first.',
  'file-missing': 'The preset file is missing from the extension’s release folder. Reinstall the extension.',
  'not-selected': `SillyTavern did not select the preset. Pick “${releaseName}” in the Chat Completion presets.`,
  unavailable: `SillyTavern did not select the preset. Pick “${releaseName}” in the Chat Completion presets.`,
});

export function attachHostButtons({document, hostWindow, local, readValues = () => ({}), openWorkspace = () => {},
  releaseActive = () => true, useRelease = async () => ({state: 'unavailable'}), readWorld = () => null, readScene = () => null, readBody = () => null, readQuests = () => null, readLayout = () => null, readAbilities = () => null, readColors = () => null, readPeople = () => null, presetName = () => undefined,
  readDock = () => null, chatKey = () => null}) {
  const form = document.getElementById('leftSendForm');
  if (!form) return {chatChanged() {}, workspaceOpening() {}, dispose() {}};
  const body = document.body;
  // While a reply is being written the window beside the chat reads what that reply was told.
  const held = heldReads({readWorld, readScene, readBody, readQuests, readLayout, readAbilities, readColors, readPeople}, () => body.dataset?.generating === 'true');
  ({readWorld, readScene, readBody, readQuests, readLayout, readAbilities, readColors, readPeople} = held.reads);
  const read = key => { try { return local?.getItem(key) ?? null; } catch { return null; } };
  const write = (key, value) => { try { local?.setItem(key, value); } catch { /* Kept for this visit only. */ } };
  const cleanups = [];
  const listen = (target, type, fn, options) => { target.addEventListener(type, fn, options); cleanups.push(() => target.removeEventListener(type, fn, options)); };

  // ------------------------------------------------------------ buttons --
  function iconButton(id, icon, label, controls) {
    const button = document.createElement('div');
    button.id = id;
    button.className = `fa-solid ${icon} interactable radiance-send-button`;
    button.setAttribute('role', 'button');
    button.tabIndex = 0;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-controls', controls);
    button.setAttribute('aria-expanded', 'false');
    return button;
  }
  const hudButton = iconButton(HUD_BUTTON_ID, 'fa-earth-europe', 'World State', HUD_WINDOW_ID);
  const quickButton = iconButton(QUICK_BUTTON_ID, 'fa-compass', 'Quick access: Radiance Within systems', QUICK_MENU_ID);
  quickButton.setAttribute('aria-haspopup', 'menu');
  form.append(hudButton, quickButton);
  const activate = (button, fn) => {
    // The click still reaches SillyTavern, so its own ☰ and extensions menus close.
    listen(button, 'click', event => { event.preventDefault(); fn(); });
    // SillyTavern clicks an interactable on Enter itself; stopping here keeps it to one press.
    listen(button, 'keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); fn(); } });
  };
  activate(hudButton, () => (hud.open ? closeHud() : openHud()));
  activate(quickButton, () => (menu ? closeMenu() : openMenu()));

  // The pop-up draws the workspace's own reply panels, so it takes their
  // stylesheets. Every rule in them is under the extension's own class names.
  const sheets = [];
  for (const [name, file] of PANEL_SHEETS) {
    try {
      const sheet = document.createElement('link');
      sheet.rel = 'stylesheet';
      sheet.href = new URL(file, import.meta.url).href;
      sheet.dataset.radianceWithin = name;
      (document.head ?? body).append(sheet);
      sheets.push(sheet);
    } catch { /* That panel keeps the pop-up's own styles. */ }
  }

  body.classList.add(LAUNCHER_HIDDEN_CLASS);
  const inline = () => read(INLINE_KEY) === '1';
  body.classList.toggle(POPUP_CLASS, !inline());

  // ----------------------------------------------------- World State window --
  const hud = {open: false, docked: false, el: null, content: null, where: null, prev: null, next: null, shown: null, following: true, observer: null, timer: 0, native: false, tick: 0, clockTick: 0, drawn: '', tab: 'world', bodyValues: null, resizer: null, sizeTimer: 0, applied: null, openCards: new Set(), folds: null, back: null};
  // Where the window was left, its size, and whether it was made large.
  const saved = () => { try { const value = JSON.parse(read(PLACE_KEY)); return value && typeof value === 'object' ? value : {}; } catch { return {}; } };
  const remember = patch => write(PLACE_KEY, JSON.stringify({...saved(), ...patch}));
  // On a phone the window fills the screen (host.css): it is not moved, and its size there is not kept.
  const fullScreen = () => !!hostWindow.matchMedia?.(FULL_SCREEN)?.matches;
  const chat = () => document.getElementById('chat');
  const replies = () => [...(chat()?.querySelectorAll('.mes') ?? [])].filter(mes => mes.querySelector(HUD_CARD) || mes === hud.shown?.mes);
  // Megumin's power switch marks its launcher ps-suite-off while the suite is off.
  const meguminPresent = () => { const launcher = document.getElementById(MEGUMIN_LAUNCHER); return (!!launcher && !launcher.classList.contains('ps-suite-off')) || !!chat()?.querySelector(HUD_CARD); };

  function buildWindow() {
    const el = document.createElement('div');
    el.id = HUD_WINDOW_ID;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'false');
    el.setAttribute('aria-labelledby', 'radiance-hud-title');
    el.tabIndex = -1;
    el.innerHTML = `<header class="radiance-hud-head">
        <span class="radiance-hud-grip" aria-hidden="true"><i class="fa-solid fa-grip-vertical"></i></span>
        <i class="fa-solid fa-earth-europe radiance-hud-icon" aria-hidden="true"></i><strong id="radiance-hud-title">World State</strong><span class="radiance-hud-where" aria-live="polite"></span>
        <span class="radiance-hud-tools">
          <button type="button" class="menu_button radiance-hud-page" aria-label="Open this tab's page in the workspace" title="Open this tab's page in the workspace"><i class="fa-solid fa-pen-to-square"></i><span>Edit</span></button>
          <button type="button" class="menu_button radiance-hud-size" aria-pressed="false" aria-label="Make the window large" title="Make the window large"><i class="fa-solid fa-expand"></i></button>
          <button type="button" class="menu_button radiance-hud-prev" aria-label="Earlier reply" title="Earlier reply"><i class="fa-solid fa-chevron-left"></i></button>
          <button type="button" class="menu_button radiance-hud-next" aria-label="Later reply" title="Later reply"><i class="fa-solid fa-chevron-right"></i></button>
          <label class="radiance-hud-inline" title="Also show these panels under each reply"><input type="checkbox"> Under replies too</label>
          <button type="button" class="menu_button radiance-hud-close" aria-label="Close World State" title="Close"><i class="fa-solid fa-xmark"></i></button>
        </span>
      </header>
      <div class="radiance-hud-body"></div>`;
    hud.content = el.querySelector('.radiance-hud-body');
    hud.where = el.querySelector('.radiance-hud-where');
    hud.prev = el.querySelector('.radiance-hud-prev');
    hud.next = el.querySelector('.radiance-hud-next');
    const box = el.querySelector('.radiance-hud-inline input');
    box.checked = inline();
    box.addEventListener('change', () => { write(INLINE_KEY, box.checked ? '1' : '0'); body.classList.toggle(POPUP_CLASS, !box.checked); });
    hud.prev.addEventListener('click', () => step(-1));
    hud.next.addEventListener('click', () => step(1));
    el.querySelector('.radiance-hud-close').addEventListener('click', () => closeHud());
    el.querySelector('.radiance-hud-page').addEventListener('click', () => { closeHud({focus: false}); openWorkspace(TAB_PAGES[hud.tab] ?? 'blocks', hudButton); });
    const sizeButton = el.querySelector('.radiance-hud-size');
    sizeButton.addEventListener('click', () => { if (hud.docked) { openHud(); return; } const big = !el.classList.contains('is-big'); if (big) keepSize(); setBig(el, big); remember({big}); if (!big) keepOnScreen(); });
    // The size you resize it to is kept for next time.
    if (hostWindow.ResizeObserver) {
      hud.resizer = new hostWindow.ResizeObserver(() => { hostWindow.clearTimeout(hud.sizeTimer); hud.sizeTimer = hostWindow.setTimeout(() => { keepSize(); markCut(hud.content); }, 300); });
      hud.resizer.observe(el);
    }
    applySize(el);
    // The Body State tab: choosing a part or a layer stays here; editing opens the Body State page.
    const bodyClick = node => {
      const control = node?.closest?.('[data-action^="body:"]');
      if (!control) return false;
      const name = control.dataset.action;
      if (name === 'body:layer' || name === 'body:select') {
        const fromList = name === 'body:select' && !control.closest('.bd-diagram');
        handleBodyAction(name, control, {state: {nativeMode: true, values: hud.bodyValues ?? {}}, render: () => { hud.drawn = ''; drawNative(); }});
        // A part chosen from the injury lists while the body is scrolled out of sight: bring the body back into view.
        const card = fromList ? hud.content.querySelector('.bs-live-body') : null;
        if (card) {
          const box = card.getBoundingClientRect(), view = hud.content.getBoundingClientRect();
          if (box.bottom < view.top + 60 || box.top > view.bottom - 60) hud.content.scrollTo?.({top: Math.max(0, hud.content.scrollTop + box.top - view.top - 8), behavior: 'smooth'});
        }
      } else { closeHud({focus: false}); openWorkspace('body', hudButton); }
      return true;
    };
    // The Quests & Tasks tab: its filters and each card's details open here; Manage quests opens the Quests & Tasks page.
    const questClick = node => {
      const control = node?.closest?.('[data-action^="quest:"]');
      if (!control) return false;
      const name = control.dataset.action, key = control.dataset.focusKey;
      if (name === 'quest:filter' || name === 'quest:more') {
        const render = () => { hud.drawn = ''; drawNative(); };
        try { handleQuestAction(name, control, {state: {nativeMode: true, values: hud.bodyValues ?? {}}, render, changed() {}, navigate() {}, toast() {}}); } catch { render(); }
        if (key) [...hud.content.querySelectorAll('[data-focus-key]')].find(item => item.dataset.focusKey === key)?.focus({preventScroll: true});
      } else { closeHud({focus: false}); openWorkspace('quests', hudButton); }
      return true;
    };
    // The Building Layout tab: its floors and rooms are picked here; anything else opens its page.
    const layoutClick = node => {
      const control = node?.closest?.('[data-action^="layout:"]');
      if (!control) return false;
      const {action, level, roomId} = control.dataset, onPlan = !!control.closest('svg');
      let done = false;
      try { done = handleBuildingPanel(action, control, {nativeMode: true, values: hud.bodyValues ?? {}, host: readLayout() ?? {}}); } catch { done = true; }
      if (!done) { closeHud({focus: false}); openWorkspace('layout', hudButton); return true; }
      hud.drawn = '';
      drawNative();
      [...hud.content.querySelectorAll(`[data-action="${action}"]`)].find(item => action === 'layout:floor' ? item.dataset.level === level : item.dataset.roomId === roomId && !!item.closest('svg') === onPlan)?.focus({preventScroll: true});
      return true;
    };
    hud.content.addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target?.matches?.('[data-action^="layout:"]') && event.target.tagName !== 'BUTTON') { event.preventDefault(); layoutClick(event.target); return; }
      if ((event.key === 'Enter' || event.key === ' ') && event.target?.matches?.('[data-action^="body:"]') && event.target.tagName !== 'BUTTON') { event.preventDefault(); bodyClick(event.target); return; }
      // Arrow keys move between the tabs.
      const tab = event.target?.closest?.('[data-rw-tab]');
      if (!tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const tabs = [...hud.content.querySelectorAll('[data-rw-tab]')], at = tabs.indexOf(tab);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (at + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      // SillyTavern would swipe the last reply on an arrow key.
      event.preventDefault();
      event.stopPropagation();
      showTab(tabs[next].dataset.rwTab);
    });
    // A fold opened or closed is remembered (toggle does not bubble).
    hud.content.addEventListener('toggle', event => {
      const node = event.target;
      if (node?.matches?.('[data-rp-fold]')) setFold(node);
      // An ability opened in place stays open across redraws while the window is open, as a person's card does.
      else if (node?.matches?.('[data-rp-keep]') && node.isConnected) { if (node.open) hud.openCards.add(node.dataset.rpKeep); else hud.openCards.delete(node.dataset.rpKeep); }
    }, true);
    // The buttons on Radiance Within's own card.
    hud.content.addEventListener('click', event => {
      const tab = event.target.closest?.('[data-rw-tab]')?.dataset.rwTab;
      if (tab) { showTab(tab); return; }
      const more = event.target.closest?.('[data-rp-more]');
      if (more) { openCard(more); return; }
      const whose = event.target.closest?.('[data-rp-bonds]')?.dataset.rpBonds;
      if (whose) { remember({bondsAll: whose === 'all'}); drawNative(); return; }
      if (bodyClick(event.target) || questClick(event.target) || layoutClick(event.target)) return;
      // A panel's own button names the workspace page it opens.
      const nav = event.target.closest?.('[data-nav]');
      if (nav) { closeHud({focus: false}); openWorkspace(nav.dataset.nav || 'world', hudButton); return; }
      const target = event.target.closest?.('[data-act]'), act = target?.dataset.act;
      if (!target) {
        // Any other control edits something: that happens on the tab's page.
        if (event.target.closest?.('[data-action]')) { closeHud({focus: false}); openWorkspace(TAB_PAGES[hud.tab] ?? 'blocks', hudButton); }
        return;
      }
      if (act === 'open-world') { closeHud({focus: false}); openWorkspace(target.dataset.page || 'world', hudButton); }

      else if (act === 'use-release') void turnOn().then(() => { hud.drawn = ''; later(); });
    });
    el.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !hud.docked) { event.stopPropagation(); closeHud(); }
      // A button presses itself on Enter; SillyTavern would press a menu_button a second time.
      else if (event.key === 'Enter') event.stopPropagation();
    });
    dragBy(el, el.querySelector('.radiance-hud-head'));
    keepTyping(el);
    return el;
  }
  function showTab(id) {
    // The place kept for the window beside the chat belongs to the tab it was left on.
    if (id !== hud.tab) dockScroll = 0;
    hud.tab = id;
    hud.drawn = '';
    drawNative();
    const tab = [...hud.content.querySelectorAll('[data-rw-tab]')].find(item => item.dataset.rwTab === id);
    tab?.focus({preventScroll: true});
    tab?.scrollIntoView?.({block: 'nearest', inline: 'nearest'});
  }
  // The size you left it at, or the default; large fills most of the screen.
  function applySize(el) {
    const keep = saved();
    const width = Number.isFinite(keep.width) && keep.width >= 340 ? keep.width : DEFAULT_SIZE.width;
    const height = Number.isFinite(keep.height) && keep.height >= 200 ? keep.height : DEFAULT_SIZE.height;
    el.style.width = `${Math.round(width)}px`;
    el.style.height = `${Math.round(height)}px`;
    hud.applied = {width: Math.round(width), height: Math.round(height)};
    setBig(el, keep.big === true);
  }
  function setBig(el, big) {
    el.classList.toggle('is-big', big);
    const button = el.querySelector('.radiance-hud-size');
    if (!button) return;
    button.setAttribute('aria-pressed', String(big));
    const text = big ? 'Back to the size you set' : 'Make the window large';
    button.setAttribute('aria-label', text);
    button.title = text;
    button.querySelector('i').className = `fa-solid ${big ? 'fa-compress' : 'fa-expand'}`;
  }
  function keepSize() {
    const el = hud.el;
    if (!el?.isConnected || hud.docked || el.classList.contains('is-big') || fullScreen()) return;
    const width = Math.round(parseFloat(el.style.width)), height = Math.round(parseFloat(el.style.height));
    if (!Number.isFinite(width) || !Number.isFinite(height)) return;
    if (hud.applied && width === hud.applied.width && height === hud.applied.height) return;
    hud.applied = {width, height};
    remember({width, height});
  }
  // The window can be moved by its header; where it was left is kept.
  function dragBy(el, handle) {
    const keep = saved();
    if (Number.isFinite(keep.left) && Number.isFinite(keep.top)) place(el, keep.left, keep.top);
    let start = null;
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.target.closest('button, input, label') || hud.docked || el.classList.contains('is-big') || fullScreen()) return;
      const box = el.getBoundingClientRect();
      start = {x: event.clientX, y: event.clientY, left: box.left, top: box.top, id: event.pointerId};
      handle.setPointerCapture?.(event.pointerId);
    });
    handle.addEventListener('pointermove', event => {
      if (!start || event.pointerId !== start.id) return;
      place(el, start.left + event.clientX - start.x, start.top + event.clientY - start.y);
    });
    const end = event => {
      if (!start || event.pointerId !== start.id) return;
      start = null;
      const box = el.getBoundingClientRect();
      remember({left: Math.round(box.left), top: Math.round(box.top)});
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }
  function place(el, left, top) {
    const width = hostWindow.innerWidth || 1280, height = hostWindow.innerHeight || 800;
    const w = Math.min(el.offsetWidth || 160, width), h = Math.min(el.offsetHeight || 60, height);
    el.style.left = `${Math.round(Math.min(Math.max(0, left), Math.max(0, width - w)))}px`;
    el.style.top = `${Math.round(Math.min(Math.max(0, top), Math.max(0, height - h)))}px`;
    el.style.right = 'auto';
    el.style.transform = 'none';
  }

  // Takes a reply's card into the window. An empty card of Megumin's own kind
  // keeps its place in the reply: Megumin then sees the reply as already drawn
  // and leaves the card alone (so the open tab stays open), and when it does
  // draw the reply again, it removes the stand-in with its own cards.
  function standIn() {
    const el = document.createElement('div');
    el.className = 'meg-blocks meg-blocks-empty';
    el.hidden = true;
    el.setAttribute('data-radiance-stand-in', '');
    return el;
  }
  function borrow(mes) {
    const card = mes.querySelector(HUD_CARD);
    if (!card) return false;
    const marker = standIn();
    card.before(marker);
    hud.content.replaceChildren(card);
    mes.setAttribute('data-radiance-hud', 'shown');
    hud.shown = {mes, card, marker, missing: 0};
    return true;
  }
  // Puts it back where it was. If Megumin has drawn the reply again or taken
  // its panels away since (the stand-in is gone), the card is not put back.
  function giveBack() {
    const shown = hud.shown;
    hud.shown = null;
    if (!shown) return;
    shown.mes.removeAttribute('data-radiance-hud');
    if (shown.marker.isConnected && !shown.mes.querySelector(HUD_CARD)) shown.marker.replaceWith(shown.card);
    else { shown.card.remove(); shown.marker.remove(); }
  }
  function label() {
    const list = replies(), at = hud.shown ? list.indexOf(hud.shown.mes) : -1;
    // Megumin shows Chomusuke at work on the last reply's card only.
    hud.el.toggleAttribute('data-last-reply', !!hud.shown?.mes.classList.contains('last_mes'));
    if (hud.shown) {
      const id = hud.shown.mes.getAttribute('mesid');
      hud.where.textContent = `${id !== null ? `Reply #${id}` : 'Reply'}${at === list.length - 1 ? ' · newest' : ''}`;
    } else hud.where.textContent = '';
    hud.prev.disabled = !hud.shown || at <= 0;
    hud.next.disabled = !hud.shown || at < 0 || at >= list.length - 1;
  }
  function empty() {
    const note = document.createElement('div');
    note.className = 'radiance-hud-empty';
    note.innerHTML = `<p>No reply in this chat has World State panels yet. They appear here once a reply writes them.</p>`;
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'menu_button';
    open.textContent = 'Open the World State page';
    open.addEventListener('click', () => { closeHud(); openWorkspace('world', hudButton); });
    note.append(open);
    hud.content.replaceChildren(note);
  }
  // Keeps the window in step with the chat: a redrawn card, a new reply
  // (followed while the newest is shown), a deleted reply or another chat.
  const panelShown = () => hud.content.querySelector('[data-rw-panel]')?.dataset.rwPanel;
  // Without Megumin's panels the window shows Radiance Within's own World State.
  function drawNative() {
    let data = null, scene = null, values = null, abilities = null, colorOf = null, people = null, active = true, name;
    try { data = readWorld(); } catch { data = null; }
    try { scene = readScene(); } catch { scene = null; }
    try { abilities = readAbilities(); } catch { abilities = null; }
    try { colorOf = readColors(); } catch { colorOf = null; }
    try { people = readPeople(); } catch { people = null; }
    try { values = readValues(); } catch { values = null; }
    // Body State and the quest journal as the story left them: the stored values with the replies' reports applied.
    for (const projection of [readBody, readQuests]) try { const projected = projection(); if (projected && values) values = {...values, ...projected}; } catch { /* The stored values stand. */ }
    try { active = releaseActive() !== false; } catch { active = true; }
    try { name = presetName(); } catch { name = undefined; }
    const html = renderWorldCard(data ? {...data, active, presetName: name} : null, {tab: hud.tab, scene, values, megumin: meguminPresent(), folds: folds(), layout: hud.tab === 'layout' && systemOn(values, 'layout') ? readLayout() : null, abilities, colorOf, people: people && {html: people[saved().bondsAll === true ? 'all' : 'here']}});
    hud.bodyValues = values;
    // The running clock's minutes move on their own (tickLiveClocks), so they alone are no reason to redraw.
    const same = clockless(html);
    if (same === hud.drawn) return;
    const scroll = hud.content.scrollTop, before = panelShown();
    const focus = focusKey(hud.content);
    hud.content.innerHTML = html;
    // A tab drawn again stays where it was read; another tab starts at its top.
    const shown = panelShown();
    hud.content.scrollTop = shown === before ? scroll : 0;
    if (hud.tab === 'layout') showCurrentRoom(hud.content);
    hud.drawn = same;
    tickLiveClocks(hud.content);
    for (const card of hud.content.querySelectorAll('[data-rp-person]')) if (hud.openCards.has(card.dataset.rpPerson)) setCard(card, true);
    for (const part of hud.content.querySelectorAll('[data-rp-keep]')) if (hud.openCards.has(part.dataset.rpKeep)) part.open = true;
    markCut(hud.content);
    // A tab no longer in the block stack: the panel shown is the one Edit opens.
    if (shown) hud.tab = shown;
    // Focus stays on the same control after a redraw, or on the window, so Escape still closes it.
    if (focus) (findFocus(hud.content, focus) ?? hud.el)?.focus({preventScroll: true});
  }
  // The World State tab's folds stay as you leave them, here and next time.
  function folds() {
    if (!hud.folds) { const kept = saved().folds; hud.folds = kept && typeof kept === 'object' && !Array.isArray(kept) ? {...kept} : {}; }
    return hud.folds;
  }
  function setFold(node) {
    const id = node?.dataset?.rpFold;
    if (!id || !/^[a-z-]{1,20}$/.test(id)) return;
    const now = folds();
    if (!!now[id] === node.open) return;
    now[id] = node.open;
    remember({folds: now});
  }
  // A person's card in the scene opens in place to show every detail, and stays
  // open across redraws while the window is open.
  function openCard(button) {
    const card = button.closest('[data-rp-person]');
    if (!card) return;
    const open = !card.classList.contains('is-open');
    setCard(card, open);
    if (open) hud.openCards.add(card.dataset.rpPerson); else hud.openCards.delete(card.dataset.rpPerson);
    markCut(hud.content);
  }
  function setCard(card, open) {
    card.classList.toggle('is-open', open);
    const button = card.querySelector('[data-rp-more]');
    if (!button) return;
    button.setAttribute('aria-expanded', String(open));
    button.title = open ? 'Show less' : 'Show everything';
    button.setAttribute('aria-label', `${open ? 'Show less about' : 'Show everything about'} ${card.dataset.rpPerson}`);
  }
  // More shows only on a card with a detail or the mood cut short, or one already open.
  function markCut(root) {
    for (const card of root?.querySelectorAll('[data-rp-person]') ?? []) {
      const button = card.querySelector('[data-rp-more]');
      if (!button) continue;
      const mood = card.querySelector('.rp-character-mood');
      const cut = card.classList.contains('is-open') || (mood && mood.scrollWidth > mood.clientWidth + 1) || [...card.querySelectorAll('dl > div')].some(row => row.scrollHeight > row.clientHeight + 1);
      if (button.hidden === cut) button.hidden = !cut;
    }
  }
  // What names a control across a redraw: its tab, focus key, choice or page.
  function focusKey(root) {
    const active = document.activeElement;
    if (!active || !root.contains(active)) return null;
    for (const name of ['rwTab', 'focusKey', 'text', 'rpBonds', 'nav', 'act']) if (active.dataset?.[name]) return {name, value: active.dataset[name]};
    return {name: '', value: ''};
  }
  function findFocus(root, key) {
    if (!key.name) return null;
    const attr = `data-${key.name.replace(/[A-Z]/g, ch => `-${ch.toLowerCase()}`)}`;
    return [...root.querySelectorAll(`[${attr}]`)].find(node => node.getAttribute(attr) === key.value) ?? null;
  }
  function sync() {
    if (!hud.open && !hud.docked) return;
    if (hud.native) { drawNative(); return; }
    const shown = hud.shown;
    if (shown && !shown.mes.isConnected) { shown.card.remove(); shown.marker.remove(); hud.shown = null; }
    else if (shown) {
      const fresh = shown.mes.querySelector(HUD_CARD);
      if (fresh && fresh !== shown.card) {
        // Megumin drew the reply again: the new card replaces the old one here.
        shown.card.remove();
        shown.marker.remove();
        shown.marker = standIn();
        fresh.before(shown.marker);
        hud.content.replaceChildren(fresh);
        shown.card = fresh;
        shown.missing = 0;
      } else if (!shown.marker.isConnected) {
        // The stand-in is gone and no new card came: Megumin took the panels
        // away (a swipe to a version without them, a block switched off), or
        // is about to draw them again. Give it a moment, then let them go.
        const now = Date.now();
        if (!shown.missing) shown.missing = now;
        if (now - shown.missing >= WITHDRAWN_AFTER) { shown.card.remove(); shown.mes.removeAttribute('data-radiance-hud'); hud.shown = null; }
        else hostWindow.setTimeout(later, WITHDRAWN_AFTER);
      }
    }
    const list = replies();
    if (!hud.shown || hud.following) {
      const target = list.at(-1);
      if (target && target !== hud.shown?.mes) { giveBack(); borrow(target); }
    }
    if (!hud.shown && !hud.content.querySelector('.radiance-hud-empty')) empty();
    label();
  }
  // While a reply streams, the chat changes many times a second; the end of the
  // generation redraws the window once (index.js refreshes it then).
  const later = () => {
    if (hud.timer || (!hud.docked && hostWindow.document?.body?.dataset?.generating === 'true')) return;
    hud.timer = hostWindow.setTimeout(() => { hud.timer = 0; sync(); }, 40);
  };
  function step(by) {
    const list = replies(), at = hud.shown ? list.indexOf(hud.shown.mes) : -1;
    const target = list[at + by];
    if (!target) return;
    giveBack();
    borrow(target);
    hud.following = list.indexOf(target) === list.length - 1;
    label();
  }
  function openHud() {
    closeMenu();
    if (hud.docked) undock();
    showEdge(null);
    if (!hud.el) hud.el = buildWindow();
    // Radiance Within's own card, always: with Megumin Suite also switched on, the card says so.
    hud.native = true;
    hud.el.toggleAttribute('data-native', hud.native);
    hud.drawn = '';
    if (hud.native) { hud.content.replaceChildren(); sayLive(); }
    body.append(hud.el);
    keepOnScreen();
    hud.open = true;
    hud.following = true;
    hudButton.setAttribute('aria-expanded', 'true');
    hudButton.classList.add('is-open');
    sync();
    const root = chat();
    if (root && hostWindow.MutationObserver) {
      hud.observer = new hostWindow.MutationObserver(later);
      hud.observer.observe(root, hud.native ? {childList: true, subtree: true, characterData: true} : {childList: true, subtree: true});
    }
    // The story clock moves only with the roleplay, so nothing redraws on a timer.
    // A clock shown as running (none today) still moves on each minute.
    if (hud.native) hud.clockTick = hostWindow.setInterval(() => tickLiveClocks(hud.content), 1000);
    hud.el.focus({preventScroll: true});
    // There a phone's back gesture closes it, where the browser can tell us, instead of leaving SillyTavern.
    if (fullScreen() && hostWindow.CloseWatcher) try { hud.back = new hostWindow.CloseWatcher(); hud.back.onclose = () => { hud.back = null; closeHud(); }; } catch { hud.back = null; }
  }
  // A place saved on a wider screen is brought back into view.
  function keepOnScreen() {
    if (!hud.el?.isConnected || hud.el.classList.contains('is-big') || fullScreen()) return;
    const box = hud.el.getBoundingClientRect();
    if (!hud.el.style.left) {
      // Never moved: it opens where the styles put it, or centred when that does not fit.
      const width = hostWindow.innerWidth || 1280, height = hostWindow.innerHeight || 800;
      if (box.bottom > height || box.left < 0) place(hud.el, (width - box.width) / 2, Math.max(8, (height - box.height) / 2));
      return;
    }
    place(hud.el, box.left, box.top);
  }
  function closeHud({focus = true} = {}) {
    if (!hud.open) return;
    keepSize();
    hud.open = false;
    hud.back?.destroy();
    hud.back = null;
    hud.observer?.disconnect();
    hud.observer = null;
    if (hud.timer) { hostWindow.clearTimeout(hud.timer); hud.timer = 0; }
    if (hud.tick) { hostWindow.clearInterval(hud.tick); hud.tick = 0; }
    if (hud.clockTick) { hostWindow.clearInterval(hud.clockTick); hud.clockTick = 0; }
    hud.drawn = '';
    // It goes back to its place beside the chat, with what you had open in it.
    if (!dock.on) { hud.openCards.clear(); resetBodySelection(); }
    giveBack();
    hud.content?.replaceChildren();
    hud.el?.remove();
    hudButton.setAttribute('aria-expanded', 'false');
    hudButton.classList.remove('is-open');
    if (focus) hudButton.focus({preventScroll: true});
    placeDock();
  }

  // ---------------------------------------------- the window beside the chat --
  // "Open in the Background" on the World State page: while the window is not open as the large
  // one it stands beside the chat, locked in its place, from the moment SillyTavern has loaded.
  let dock = dockSettings(null), watch = null, edge = null, dockScroll = 0, chatShown = null, marks = null;
  // Puts it where there is room now: beside the chat, or a small tab at the edge that opens the large window.
  function placeDock() {
    if (!dock.on || hud.open) { if (hud.docked) undock(); showEdge(null); return; }
    const spot = watch.spot(dock.side, dock.size);
    showEdge(spot.room === 'tab' ? spot : null);
    if (spot.room !== 'panel') { if (hud.docked) undock(); return; }
    const back = !hud.docked;
    if (back) standBeside();
    for (const key of ['left', 'top', 'width', 'height']) { const value = `${spot[key]}px`; if (hud.el.style[key] !== value) hud.el.style[key] = value; }
    hud.el.style.setProperty('--dock-size', String(dock.size / 100));
    hud.el.dataset.side = dock.side;
    hud.el.toggleAttribute('data-over', spot.over);
    if (back) hud.content.scrollTop = dockScroll;
    markCut(hud.content);
  }
  function standBeside() {
    if (!hud.el) hud.el = buildWindow();
    const el = hud.el, enlarge = el.querySelector('.radiance-hud-size');
    setBig(el, false);
    hud.docked = true;
    hud.native = true;
    el.style.cssText = '';
    el.classList.add('is-docked');
    el.toggleAttribute('data-native', true);
    el.setAttribute('role', 'complementary');
    enlarge.title = 'Open the large window';
    enlarge.setAttribute('aria-label', enlarge.title);
    enlarge.removeAttribute('aria-pressed');
    hud.drawn = '';
    sayLive();
    body.append(el);
    drawNative();
  }
  // Out of its place: taken off the page, ready to open as the large window it was before.
  function undock() {
    const el = hud.el, keep = saved();
    dockScroll = hud.content.scrollTop;
    hud.docked = false;
    if (hud.timer) { hostWindow.clearTimeout(hud.timer); hud.timer = 0; }
    hud.drawn = '';
    hud.content.replaceChildren();
    el.remove();
    el.classList.remove('is-docked');
    delete el.dataset.side;
    el.setAttribute('role', 'dialog');
    el.style.cssText = '';
    applySize(el);
    if (Number.isFinite(keep.left) && Number.isFinite(keep.top)) place(el, keep.left, keep.top);
  }
  function showEdge(spot) {
    if (!spot) { edge?.remove(); edge = null; return; }
    if (!edge) {
      edge = document.createElement('button');
      edge.type = 'button';
      edge.id = DOCK_TAB_ID;
      edge.title = 'Open World State';
      edge.innerHTML = '<i class="fa-solid fa-earth-europe" aria-hidden="true"></i><span>World State</span>';
      edge.addEventListener('click', () => openHud());
      body.append(edge);
    }
    edge.dataset.side = dock.side;
    edge.toggleAttribute('data-over', spot.over);
    edge.style[dock.side] = `${spot.edge}px`;
    edge.style[dock.side === 'left' ? 'right' : 'left'] = '';
  }
  // A click in the window beside the chat leaves you typing where you were.
  function keepTyping(el) {
    let typing = null;
    el.addEventListener('mousedown', event => {
      typing = hud.docked && document.activeElement?.id === 'send_textarea' ? document.activeElement : null;
      if (typing && event.target.closest?.('button, summary, a, [role="button"]')) event.preventDefault();
    }, true);
    el.addEventListener('click', () => { if (typing && hud.docked) typing.focus({preventScroll: true}); typing = null; });
  }
  // "Live", or that a reply is being written: until it is finished, the window shows what it was told.
  function sayLive() {
    if (!hud.el) return;
    const writing = held.active, text = writing ? 'Reply in progress' : 'Live';
    hud.el.classList.toggle('is-writing', writing);
    if (hud.where.textContent !== text) hud.where.textContent = text;
  }
  // SillyTavern marks its page while a reply is being written, and that mark goes whatever way it ends.
  function replyMark() {
    if (!held.active) held.drop();
    if (!hud.docked && !hud.open) return;
    sayLive();
    if (held.active) sync(); else later();
  }
  // The choices as they are now: applied at once, also behind the open workspace.
  function setDock() {
    let given = null;
    try { given = readDock(); } catch { given = null; }
    dock = dockSettings(given);
    if (dock.on && !watch) {
      watch = watchDock({document, hostWindow, changed: () => { if (dock.on && !hud.open) placeDock(); }});
      if (hostWindow.MutationObserver) { marks = new hostWindow.MutationObserver(replyMark); marks.observe(body, {attributes: true, attributeFilter: ['data-generating']}); }
    } else if (!dock.on && watch) {
      watch.stop(); watch = null;
      marks?.disconnect(); marks = null;
      held.drop();
      hud.openCards.clear();
      sayLive();
    }
    placeDock();
  }

  // --------------------------------------------------------- Quick access --
  let menu = null, menuWidth = 0;
  function openMenu() {
    if (menu) return;
    let values = {};
    try { values = readValues() || {}; } catch { values = {}; }
    menu = document.createElement('div');
    menu.id = QUICK_MENU_ID;
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Radiance Within systems');
    const item = (page, icon, text) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'menuitem');
      button.className = 'radiance-quick-item';
      button.dataset.page = page;
      button.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i><span></span>`;
      button.querySelector('span').textContent = text;
      return button;
    };
    const heading = document.createElement('div');
    heading.className = 'radiance-quick-heading';
    heading.textContent = 'Radiance Within';
    menu.append(heading);
    let active = true;
    try { active = releaseActive() !== false; } catch { active = true; }
    if (!active) {
      // Nothing reaches a story reply until the Radiance Within preset is the selected one.
      const off = document.createElement('p');
      off.className = 'radiance-quick-off';
      off.textContent = 'Off: the Radiance Within preset is not selected.';
      const use = item('', 'fa-power-off', 'Use the Radiance Within preset');
      use.dataset.action = 'use-release';
      use.classList.add('radiance-quick-use');
      menu.append(off, use);
    }
    menu.append(...quickPages(values).map(page => item(page.id, page.icon, page.title)));
    const rule = document.createElement('hr');
    rule.setAttribute('role', 'separator');
    menu.append(rule, item('', 'fa-up-right-from-square', 'Open the whole workspace'));
    menu.addEventListener('click', event => {
      const button = event.target.closest('.radiance-quick-item');
      if (!button) return;
      const use = button.dataset.action === 'use-release';
      closeMenu({focus: use});
      if (use) { void turnOn(); return; }
      openWorkspace(button.dataset.page || null, quickButton);
    });
    menu.addEventListener('keydown', event => {
      const items = [...menu.querySelectorAll('.radiance-quick-item')], at = items.indexOf(document.activeElement);
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(); }
      else if (event.key === 'ArrowDown') { event.preventDefault(); items[(at + 1) % items.length]?.focus(); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); items[(at - 1 + items.length) % items.length]?.focus(); }
      else if (event.key === 'Home') { event.preventDefault(); items[0]?.focus(); }
      else if (event.key === 'End') { event.preventDefault(); items.at(-1)?.focus(); }
      else if (event.key === 'Tab') closeMenu({focus: false});
    });
    body.append(menu);
    menuWidth = hostWindow.innerWidth;
    placeMenu();
    quickButton.setAttribute('aria-expanded', 'true');
    quickButton.classList.add('is-open');
    menu.querySelector('.radiance-quick-item')?.focus({preventScroll: true});
  }
  function placeMenu() {
    // Measured from the top: SillyTavern's page has no height of its own on a phone, so a place counted from the
    // bottom ends up above the screen. Where the menu is taller than the room above the button, it scrolls.
    const box = quickButton.getBoundingClientRect(), room = Math.max(120, Math.round(box.top) - 10);
    menu.style.maxHeight = `${room}px`;
    const width = menu.offsetWidth || 0, height = Math.min(menu.offsetHeight || 0, room);
    menu.style.left = `${Math.max(4, Math.min(Math.round(box.left), (hostWindow.innerWidth || 1280) - width - 4))}px`;
    menu.style.top = `${Math.max(4, Math.round(box.top) - 6 - height)}px`;
  }
  // Leaves the focus where it is: the World State window has this button too, and hears Escape
  // only while the focus is in it.
  async function turnOn() {
    let state = 'unavailable';
    try { state = (await useRelease())?.state ?? 'unavailable'; } catch { state = 'unavailable'; }
    const message = RELEASE_MESSAGES[state] ?? RELEASE_MESSAGES.unavailable;
    const toast = hostWindow.toastr;
    if (toast) (['added', 'selected'].includes(state) ? toast.success : toast.warning).call(toast, message, 'Radiance Within');
  }
  function closeMenu({focus = true} = {}) {
    if (!menu) return;
    menu.remove();
    menu = null;
    quickButton.setAttribute('aria-expanded', 'false');
    quickButton.classList.remove('is-open');
    if (focus) quickButton.focus({preventScroll: true});
  }
  listen(document, 'pointerdown', event => { if (menu && !menu.contains(event.target) && !quickButton.contains(event.target)) closeMenu({focus: false}); }, true);
  // A phone's keyboard goes away as the menu opens: only the height changes, and the menu moves with its button.
  listen(hostWindow, 'resize', () => { if (menu && hostWindow.innerWidth === menuWidth) placeMenu(); else closeMenu({focus: false}); if (hud.open) keepOnScreen(); });
  setDock();

  return {
    // Something the World State card shows changed outside the chat (the preset, a saved workspace).
    refresh() { if (hud.open) { hud.drawn = ''; later(); } else if (hud.docked) later(); },
    // A reply is about to be written (story), or something else is asked of the AI.
    replyStarting(story) {
      if (!dock.on) return;
      if (story) held.hold(); else if (!held.active) held.drop();
      if (held.active) replyMark();
    },
    // The choices of "Open in the Background" changed.
    dockChanged() { setDock(); },
    // What it finds beside the chat: 'panel', 'tab', 'none', or 'covered' by SillyTavern's side panel.
    dockRoom() {
      if (!dock.on) return 'panel';
      const room = watch.spot(dock.side, dock.size).room;
      return room === 'panel' && document.querySelector(`#${dock.side}-nav-panel.openDrawer`) ? 'covered' : room;
    },
    // Another chat: the window and the menu close; the card stays with its reply.
    chatChanged() {
      closeMenu({focus: false});
      closeHud({focus: false});
      if (!dock.on) return;
      // Beside the chat it stays, and shows the chat that is open now.
      const key = chatKey();
      if (key !== chatShown) { chatShown = key; held.drop(); hud.openCards.clear(); resetBodySelection(); dockScroll = 0; if (hud.docked) hud.content.scrollTop = 0; }
      if (hud.docked) later();
    },
    // The workspace is opening: give the card back so the chat is whole.
    workspaceOpening() { closeMenu({focus: false}); closeHud({focus: false}); },
    dispose() {
      dock = dockSettings(null);
      watch?.stop();
      marks?.disconnect();
      closeMenu({focus: false});
      closeHud({focus: false});
      placeDock();
      for (const undo of cleanups.splice(0)) undo();
      hudButton.remove();
      quickButton.remove();
      for (const sheet of sheets.splice(0)) sheet.remove();
      hud.resizer?.disconnect();
      hostWindow.clearTimeout(hud.sizeTimer);
      body.classList.remove(POPUP_CLASS, LAUNCHER_HIDDEN_CLASS);
    },
  };
}
