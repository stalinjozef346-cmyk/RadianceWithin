// The Character State bar at the very end of each story reply: what the people in that reply
// thought (Character thoughts), and under it how they felt about you once it ended (Bonds). One
// bar with both at once, drawn like the World State window (ui/live-panels.js). The newest is
// open and older ones are closed, and a closed one is drawn when it is opened.
// The player may have it as a tab of the World State window instead (ui/world-dock.js): then no
// reply has a bar, and panel() gives that tab what the newest reply's bar would show.
// Above the bar, and without one too, a reply has its notices, in this order: somebody wants to be your
// rival, until you answered (ui/rival-notice.js), your body needs looking after (ui/body-notice.js), people
// think worse of you, or better (ui/infamy-notice.js, ui/fame-notice.js), a quest was taken on or ended
// (ui/quest-notice.js), a title of Standing changed (ui/standing-notice.js). Each is there while its system is on and shown.
//
// All of it is only a display: it stands beside the message's text and never in it, so nothing that
// SillyTavern copies, edits, exports, translates, reads out or sends has it.

import { bondsHere, senderOf, thinkerMoods } from './host-world-card.js';
import { PLACE_KEY } from './host-buttons.js';
import { renderBodyNotice } from './ui/body-notice.js';
import { renderFameNotice } from './ui/fame-notice.js';
import { renderInfamyNotice } from './ui/infamy-notice.js';
import { renderCharacterState } from './ui/live-panels.js';
import { renderQuestNotices } from './ui/quest-notice.js';
import { isWrittenReply } from './ui/reply-blocks.js';
import { renderRivalNotices } from './ui/rival-notice.js';
import { renderStandingNotices, titleChanges } from './ui/standing-notice.js';
import { icon } from './ui/ui.js';

export const BAR_CLASS = 'radiance-cstate';
export const NOTICES_CLASS = 'radiance-notices';
// How long the first bars wait for their styles.
const STYLES_WAIT = 3000;
// This near to its end, the chat counts as being at the bottom: SillyTavern's line of swipes comes
// back under a finished reply without the chat following it.
const NEAR_BOTTOM = 40;
// After the newest bar is drawn, SillyTavern still takes the chat to its end: in a later frame, and
// again when a picture has loaded. For this long that end is the one that leaves the reply in view.
const SETTLE = 1200;

// readState(): the open chat's workspace as saved, with whose it is; null without a chat.
// scene, bonds, quests, rivals, fame, body, world: what the replies say (native-scene.js, native-bonds.js, …).
// answerRival(id, accepted): saves the answer to a proposal; false sends you to the Rivals page.
// palette: everyone's dialogue color as it is now, in older bars too (native-dialogue.js).
export function attachCharacterState({ document, hostWindow, local, getContext, readState, openWorkspace = () => {}, scene, bonds, quests = null, rivals = null, fame = null, body = null, answerRival = () => false, world, palette = null, inWindow = () => false }) {
  const root = document.getElementById('chat');
  if (!root) return { refresh() {}, arrived() {}, dispose() {} };
  const saved = () => { try { const value = JSON.parse(local?.getItem(PLACE_KEY)); return value && typeof value === 'object' ? value : {}; } catch { return {}; } };
  // Kept where the World State window keeps its size.
  const remember = patch => { try { local?.setItem(PLACE_KEY, JSON.stringify({ ...saved(), ...patch })); } catch { /* Kept for this visit only. */ } };
  let ready = false, frame = 0, disposed = false, source = null, newest = null, newestAt = -1, beating = null, count = 0;
  // By message: whether the player opened or closed its bar, and whether it stood in the chat finished.
  const byHand = new WeakMap(), finished = new WeakSet(), marks = new WeakMap(), nothing = new WeakMap();
  // By message: what its notices of Standing say, and what all of them said when they last came in.
  // fresh: written just now, while the chat was open; an opened chat and a hand edit bring none.
  const notices = new WeakMap(), greeted = new WeakMap(), fresh = new WeakSet();
  // By bar: its message, its place in the chat, and what it was drawn from. By notices: their markup.
  const drawn = new WeakMap(), said = new WeakMap();

  // ------------------------------------------------------- what replies say --
  // A number for each message that stays the same while it and everything before it do.
  function markAll(chat) {
    let before = 0;
    return chat.map(message => {
      if (!message || typeof message !== 'object') return before;
      const known = marks.get(message), hidden = !!message.is_system;
      if (known?.before === before && known.text === message.mes && known.swipe === message.swipe_id && known.hidden === hidden) return before = known.mark;
      marks.set(message, { before, text: message.mes, swipe: message.swipe_id, hidden, mark: ++count });
      return before = count;
    });
  }
  // The replies' thoughts and bonds, read once for each change of the chat or the workspace.
  function read(context, chat) {
    const state = readState(), at = markAll(chat), last = at.at(-1) ?? 0;
    if (source && source.state === state && source.last === last && source.user === context?.name1 && source.size === chat.length) return source;
    const bar = state === null ? null : scene.bar(), history = bar?.bonds ? bonds.history() : null, turns = bar?.quests ? quests?.turns() ?? null : null, asking = state === null ? null : rivals?.waiting() ?? null, named = state === null ? null : fame?.turns() ?? null, hurt = bar?.body ? body?.turns() ?? null : null;
    const same = source?.state === state && source.user === context?.name1;
    return source = { state, last, user: context?.name1, size: chat.length, at, version: same ? source.version : ++count,
      on: !!(bar?.thoughts || history), colorOf: bar?.thoughts || history ? palette?.speakers() ?? null : null, thoughts: bar?.thoughts ?? (() => []), history, turns, asking, named, hurt, met: history ? world.met() : Infinity };
  }
  // What a bar shows; '' when there is nothing.
  function contents(message, index, bondsAll = saved().bondsAll === true) {
    const people = source.history?.at(index) ?? [], facts = world.at(index), thoughts = source.thoughts(message, senderOf(message, facts, people));
    const split = source.history ? bondsHere({ view: { people, fields: source.history.fields } }, facts, { at: index + 1, askers: () => source.history.askers(index) }) : null;
    return renderCharacterState({ thoughts, moods: thinkerMoods(thoughts.map(item => item.name), facts), bondsAll, colorOf: source.colorOf,
      bonds: split && (split.people.length || split.starting.length) ? { ...split, fields: source.history.fields, at: index + 1 } : null });
  }

  // The notices of a reply; '' when it has none. key: what those of Standing are read from; a quest's title can also change with a later reply.
  function noticesOf(message, index, key) {
    let known = notices.get(message);
    if (known?.key !== key) notices.set(message, known = { key, html: source.history ? renderStandingNotices(titleChanges({ people: source.history.at(index), fields: source.history.fields }, index + 1)) : '' });
    return renderRivalNotices(source.asking?.get(index + 1)) + renderBodyNotice(source.hurt?.get(index + 1)) + renderInfamyNotice(source.named?.get(index + 1)) + renderFameNotice(source.named?.get(index + 1)) + renderQuestNotices(source.turns?.get(index + 1)) + known.html;
  }

  // ------------------------------------------------------------ the replies --
  // While a reply is being written, or goes on, it has no bar, so its text stands at the end of the chat.
  function writing(context, chat, index) {
    const message = chat[index], now = context?.streamingProcessor;
    // A new swipe that is not written yet.
    if (Array.isArray(message.swipes) && message.swipes.length && message.swipe_id >= message.swipes.length) return true;
    if (!now || now.isFinished || now.isStopped || now.abortController?.signal?.aborted || now.type === 'impersonate' || now.type === 'quiet') return false;
    if (Number.isSafeInteger(now.messageId) && now.messageId >= 0) return now.messageId === index;
    return index === chat.length - 1 && (!finished.has(message) || now.type === 'swipe');
  }
  const isOpen = message => byHand.get(message) ?? (message === newest && saved().stateOpen !== false);
  const partOf = (row, name) => { const block = row.querySelector('.mes_block'); return block ? [...block.children].find(node => node.classList.contains(name)) ?? null : null; };
  const barOf = row => partOf(row, BAR_CLASS);
  // Accept or Deny in a rival's notice, which goes away with the answer, and the line that opens a page.
  function answered(event) {
    const page = event.target?.closest?.('[data-nav]');
    if (page) { openWorkspace(page.dataset.nav, page); return; }
    const button = event.target?.closest?.('[data-rival]');
    // A double click is one answer: by then the next rival's button stands in the same place.
    if (button && event.detail > 1) return;
    if (button && !answerRival(button.dataset.rival, button.dataset.answer === 'accept')) openWorkspace('rivals', button);
  }
  // The notices stand between the reply and its bar.
  function announce(row, message, html, isNew) {
    const block = row.querySelector('.mes_block'), known = partOf(row, NOTICES_CLASS);
    if (!html || !block) { known?.remove(); return null; }
    const node = known ?? document.createElement('div');
    // They come in once, under the reply that was just written.
    const met = !!greeted.get(message)?.includes(html);
    node.className = `${NOTICES_CLASS} rw-ext${message === newest && isNew && !met ? ' is-new' : ''}`;
    if (!met) greeted.set(message, html);
    node.innerHTML = html;
    said.set(node, html);
    if (known) return node;
    node.addEventListener('click', answered);
    return block.insertBefore(node, barOf(row));
  }

  // stay: the bar the player just used, which keeps its place on the screen.
  function sync(stay = null) {
    if (disposed || !ready) return;
    const context = getContext(), chat = Array.isArray(context?.chat) ? context.chat : [], rows = [...root.children].filter(node => node.classList.contains('mes'));
    const told = read(context, chat), { at, version } = told, on = told.on && !inWindow(), last = chat.findLastIndex(isWrittenReply), changes = [];
    let opened = null;
    // The message whose heart goes on. A reply that is being written, or written anew, says nothing yet, so no other heart starts meanwhile.
    if (!(chat.length && writing(context, chat, chat.length - 1)) && !(last < newestAt && document.body.dataset?.generating === 'true')) beating = chat[(told.hurt?.beats ?? 0) - 1] ?? null;
    // A reply taken away to be written again does not open the one before it meanwhile.
    if (!(last < newestAt && document.body.dataset?.generating === 'true' && !chat.includes(newest))) {
      // What the player did with the newest is how the newest is shown, so with the next reply it closes.
      if (newest && newest !== chat[last]) byHand.delete(newest);
      newest = chat[last] ?? null; newestAt = last;
    }
    for (const row of rows) {
      const index = Number(row.getAttribute('mesid')), message = chat[index], bar = barOf(row), written = (told.on || told.turns || told.asking || told.named || told.hurt) && isWrittenReply(message), now = written && writing(context, chat, index), reply = on && written;
      if (written && !now) finished.add(message);
      if (now) fresh.add(message);
      // The newest one also shows what you set by hand since, when the replies after it were deleted.
      const key = `${at[index]}|${version}|${index === last}`;
      const isNew = !now && fresh.delete(message), news = written && !now ? noticesOf(message, index, key) : '', shown = partOf(row, NOTICES_CLASS);
      if (news !== (shown ? said.get(shown) : '')) changes.push(() => { const node = announce(row, message, news, isNew); if (isNew && message === newest) opened = node; });
      if (!reply || now || nothing.get(message) === key || !(index >= source.met || source.thoughts(message).length || source.history?.at(index).length)) { if (bar) changes.push(() => bar.remove()); continue; }
      const open = isOpen(message), known = bar && drawn.get(bar), full = `${key}|${open}|${open && saved().bondsAll === true}`;
      if (known?.key === full && known.message === message && (!open || known.colorOf === source.colorOf)) { known.index = index; continue; }
      const html = open ? contents(message, index) : '';
      // Known for certain only once it is read: nobody was there after all.
      if (open && !html && !byHand.has(message)) { nothing.set(message, key); if (bar) changes.push(() => bar.remove()); continue; }
      changes.push(() => {
        const node = bar ?? build();
        drawn.set(node, { key: full, message, index, colorOf: source.colorOf, swipe: message.swipe_id, html: bar ? known?.html : undefined });
        draw(node, open, html);
        if (!bar) row.querySelector('.mes_block')?.append(node);
        // Also when the player swiped to another version of the reply.
        if (open && message === newest && (!bar || known?.swipe !== message.swipe_id)) opened = node;
      });
    }
    if (changes.length) keepView(context, stay, () => { for (const change of changes) change(); return opened; });
    for (const row of rows) partOf(row, NOTICES_CLASS)?.classList.toggle('is-beating', !!beating && chat[Number(row.getAttribute('mesid'))] === beating);
  }

  // ---------------------------------------------------------------- the bar --
  function build() {
    const bar = document.createElement('div');
    bar.className = `${BAR_CLASS} rw-ext`;
    bar.innerHTML = `<button type="button" class="radiance-cstate-head" aria-expanded="false"><span>Character State</span>${icon('down')}</button><div class="radiance-cstate-body" hidden></div>`;
    bar.addEventListener('click', event => {
      if (event.target.closest?.('.radiance-cstate-head')) { toggle(bar); return; }
      const who = event.target.closest?.('[data-rp-bonds]')?.dataset.rpBonds;
      if (who) { remember({ bondsAll: who === 'all' }); sync(bar); return; }
      const page = event.target.closest?.('[data-nav]');
      if (page) openWorkspace(page.dataset.nav, page);
    });
    // A button presses itself on these; SillyTavern has shortcuts of its own on them.
    bar.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation(); });
    return bar;
  }
  function draw(bar, open, html) {
    const known = drawn.get(bar), body = bar.querySelector('.radiance-cstate-body');
    bar.classList.toggle('is-open', open);
    bar.querySelector('.radiance-cstate-head').setAttribute('aria-expanded', String(open));
    body.hidden = !open;
    const next = open ? html || '<div class="rp-panel-empty">Nobody else is in this scene.</div>' : '';
    if (known.html === next) return;
    known.html = next;
    // The button in use keeps the focus when the bar is drawn again.
    const held = body.contains(document.activeElement) ? document.activeElement.dataset : null;
    body.innerHTML = next;
    if (held) (held.rpBonds ? body.querySelector(`[data-rp-bonds="${held.rpBonds === 'all' ? 'all' : 'here'}"]`) : body.querySelector('[data-nav]'))?.focus({ preventScroll: true });
  }
  function toggle(bar) {
    const { message } = drawn.get(bar) ?? {};
    if (!message) return;
    const open = !bar.classList.contains('is-open');
    byHand.set(message, open);
    // The next replies come the way the newest was left.
    if (message === newest) remember({ stateOpen: open });
    sync(bar);
    if (open) reveal(bar);
  }

  // ---------------------------------------------------------------- scrolling --
  // Bars come and go without moving what is being read: at the bottom the chat stays there, as
  // SillyTavern keeps it, and anywhere else the text in view stays where it was. The open bar of
  // the newest reply takes the lower half of the view at most, and its notices with it three quarters, so
  // the reply's last lines stay in it.
  function keepView(context, stay, change) {
    const follow = context?.powerUserSettings?.auto_scroll_chat_to_bottom !== false && !context?.powerUserSettings?.waifuMode;
    if (!root.getBoundingClientRect || !root.clientHeight) { change(); return; }
    const bottom = follow && !stay && root.scrollHeight - root.scrollTop - root.clientHeight <= NEAR_BOTTOM;
    const top = root.getBoundingClientRect().top, first = stay ?? [...root.querySelectorAll('.mes_text')].find(node => node.getBoundingClientRect().bottom > top + root.clientHeight / 4), was = first?.getBoundingClientRect().top;
    const opened = change();
    if (opened && follow && !stay) settling = { node: opened, until: Date.now() + SETTLE };
    if (bottom) {
      root.scrollTop = Math.max(0, Math.min(root.scrollHeight, opened ? restAt(opened) : Infinity));
      return;
    }
    const moved = first?.isConnected ? first.getBoundingClientRect().top - was : 0;
    if (moved) root.scrollTop += moved;
  }
  // Where the chat stands with a bar in the lower half of the view, and the notices above it in the lower three quarters.
  const restAt = node => {
    const at = (part, share) => part ? root.scrollTop + part.getBoundingClientRect().top - root.getBoundingClientRect().top - root.clientHeight * share : Infinity;
    return Math.min(at(node.classList.contains(BAR_CLASS) ? node : null, 1 / 2), at(partOf(node.closest('.mes'), NOTICES_CLASS), 1 / 4));
  };
  // SillyTavern took the chat to its end. The player's own scrolling is left alone.
  let settling = null;
  const settle = () => {
    if (!settling) return;
    const { node, until } = settling;
    if (Date.now() > until || !node.isConnected || (node.classList.contains(BAR_CLASS) && !node.classList.contains('is-open'))) { settling = null; return; }
    if (root.scrollHeight - root.scrollTop - root.clientHeight > NEAR_BOTTOM) return;
    const rest = restAt(node);
    if (rest < root.scrollTop) root.scrollTop = Math.max(0, rest);
  };
  const byPlayer = () => { settling = null; };
  const HANDS = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  root.addEventListener?.('scroll', settle, { passive: true });
  for (const type of HANDS) document.addEventListener?.(type, byPlayer, { capture: true, passive: true });
  // A bar opened at the lower edge comes into view, its line first.
  function reveal(bar) {
    if (!bar.getBoundingClientRect) return;
    const box = bar.getBoundingClientRect(), view = root.getBoundingClientRect(), below = Math.min(box.bottom - view.bottom + 8, box.top - view.top - 8);
    if (below > 0) root.scrollTop += below;
  }

  // ------------------------------------------------------------ in step with --
  // All changes of one frame are drawn at once, before the frame is shown.
  const later = hostWindow.requestAnimationFrame ? run => hostWindow.requestAnimationFrame(run) : run => setTimeout(run, 0);
  function refresh() {
    if (frame || disposed || !ready) return;
    frame = 1;
    later(() => { frame = 0; sync(); });
  }
  // SillyTavern also draws, moves and hides messages without an event of its own.
  const observers = !hostWindow.MutationObserver ? [] : [{ childList: true }, { attributes: true, subtree: true, attributeFilter: ['mesid', 'is_system'] }].map(what => {
    const observer = new hostWindow.MutationObserver(refresh);
    observer.observe(root, what);
    return observer;
  });
  let sheet = null;
  try {
    sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = new URL('./host-character-state.css', import.meta.url).href;
    sheet.dataset.radianceWithin = 'character-state';
    (document.head ?? document.body).append(sheet);
  } catch { /* The bar keeps the plain look. */ }
  const styled = link => link.sheet !== null || new Promise(done => { for (const type of ['load', 'error']) link.addEventListener(type, done, { once: true }); });
  const links = [...(document.querySelectorAll?.('link[data-radiance-within]') ?? [])];
  void Promise.race([Promise.all(links.map(styled)), new Promise(done => setTimeout(done, STYLES_WAIT))]).then(() => { ready = true; refresh(); });

  // ------------------------------------------------------- in the window --
  // What the newest reply's bar would show, for the World State window's tab; null while the bars
  // stand under the replies or there is nothing to keep. here: with the bonds of the people in the
  // scene; all: with everyone's.
  let panelled = null;
  function panel() {
    if (disposed || !inWindow()) return null;
    const context = getContext(), chat = Array.isArray(context?.chat) ? context.chat : [], { on, at, version, colorOf } = read(context, chat);
    if (!on) return null;
    const index = chat.findLastIndex((message, index) => isWrittenReply(message) && !writing(context, chat, index));
    if (index < 0) return { here: '', all: '' };
    const key = `${at[index]}|${version}`;
    if (panelled?.key !== key || panelled.colorOf !== colorOf) panelled = { key, colorOf, here: contents(chat[index], index, false), all: contents(chat[index], index, true) };
    return panelled;
  }

  return {
    // The chat, the workspace or the persona changed.
    refresh,
    // SillyTavern has the whole reply: one that came at once was never seen being written.
    arrived(index) { const message = getContext()?.chat?.[index]; if (message && typeof message === 'object') fresh.add(message); },
    panel,
    dispose() {
      disposed = true;
      for (const observer of observers) observer.disconnect();
      root.removeEventListener?.('scroll', settle);
      for (const type of HANDS) document.removeEventListener?.(type, byPlayer, { capture: true });
      for (const row of root.children) for (const name of [BAR_CLASS, NOTICES_CLASS]) partOf(row, name)?.remove();
      sheet?.remove();
    },
  };
}
