// A small model of SillyTavern's chat page for st-sim: #chat with one .mes row per message, drawn
// the way public/script.js draws them (addOneMessage, updateMessageElement, deleteMessage), in just
// enough of a DOM for what the extension puts under a reply.
const VOID = /^(?:input|br|img|link|path|circle|rect|line|polyline|hr)$/i;
const camel = name => name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());
const unescape = text => text.replace(/&(lt|gt|quot|#39|amp);/g, (_, name) => ({ lt: '<', gt: '>', quot: '"', '#39': "'", amp: '&' })[name]);

export class El {
  constructor(tag, page) { Object.assign(this, { tagName: tag.toUpperCase(), page, children: [], parentNode: null, attributes: {}, dataset: {}, style: { setProperty() {} }, listeners: {}, own: '', html: '' }); }
  get classes() { return (this.attributes.class ?? '').split(/\s+/).filter(Boolean); }
  get className() { return this.attributes.class ?? ''; }
  set className(value) { this.attributes.class = value; }
  get classList() {
    const set = list => { this.attributes.class = list.join(' '); };
    return { contains: name => this.classes.includes(name), add: name => { if (!this.classes.includes(name)) set([...this.classes, name]); }, remove: name => set(this.classes.filter(item => item !== name)),
      toggle: (name, on = !this.classes.includes(name)) => { this.classList[on ? 'add' : 'remove'](name); return on; } };
  }
  get hidden() { return 'hidden' in this.attributes; }
  set hidden(on) { if (on) this.attributes.hidden = ''; else delete this.attributes.hidden; }
  get isConnected() { return this === this.page.body || !!this.parentNode?.isConnected; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; }
  setAttribute(name, value) { this.attributes[name] = String(value); if (name.startsWith('data-')) this.dataset[camel(name.slice(5))] = String(value); this.page.changed(this, 'attributes', name); }
  append(...nodes) { for (const node of nodes) { node.remove?.(); node.parentNode = this; this.children.push(node); } this.page.changed(this, 'childList'); }
  replaceChildren(...nodes) { for (const node of this.children) node.parentNode = null; this.children = []; this.append(...nodes); }
  remove() { const parent = this.parentNode; if (!parent) return; parent.children.splice(parent.children.indexOf(this), 1); this.parentNode = null; this.page.changed(parent, 'childList'); }
  contains(node) { for (let at = node; at; at = at.parentNode) if (at === this) return true; return false; }
  get textContent() { return this.own + this.children.map(node => node.textContent).join(' '); }
  set textContent(value) { this.children = []; this.own = String(value); this.html = ''; }
  get innerHTML() { return this.html; }
  set innerHTML(value) {
    this.children = []; this.own = ''; this.html = value;
    let at = this;
    for (const [, close, tag, attributes, text] of value.matchAll(/<(\/?)([a-z][\w-]*)((?:[^>"]|"[^"]*")*)>|([^<]+)/gi)) {
      if (text !== undefined) { at.own += unescape(text).trim(); continue; }
      if (close) { at = at.parentNode; continue; }
      const node = new El(tag, this.page);
      for (const [, name, said = ''] of attributes.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) node.setAttribute(name, unescape(said));
      node.parentNode = at; at.children.push(node);
      if (!VOID.test(tag) && !/\/$/.test(attributes)) at = node;
    }
    if (at !== this) throw new Error(`The markup is not closed: ${at.tagName}`);
  }
  matches(selector) { return selector.split(',').some(one => { const [, tag, rest] = /^(\w*)(.*)$/.exec(one.trim()); return (!tag || this.tagName === tag.toUpperCase()) && [...rest.matchAll(/\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g)].every(([, name, key, value]) => name ? this.classes.includes(name) : key in this.attributes && (value === undefined || this.attributes[key] === value)); }); }
  *all() { for (const node of this.children) { yield node; yield* node.all(); } }
  querySelectorAll(selector) { return [...this.all()].filter(node => node.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  closest(selector) { for (let at = this; at; at = at.parentNode) if (at.matches?.(selector)) return at; return null; }
  addEventListener(type, run) { (this.listeners[type] ??= []).push(run); }
  removeEventListener() {}
  focus() { this.page.document.activeElement = this; }
  click() { for (let at = this; at; at = at.parentNode) for (const run of at.listeners?.click ?? []) run({ target: this, preventDefault() {}, stopPropagation() {} }); }
}

// For boot(chat, { page }): puts #chat on the page. The rows follow the chat as SillyTavern draws them.
export function chatPage() {
  const page = { observers: new Set(), document: null, body: null,
    changed(node, kind, name) {
      for (const { target, what, run } of page.observers) if (what[kind] && (node === target || (what.subtree && target.contains(node))) && (kind !== 'attributes' || what.attributeFilter.includes(name))) queueMicrotask(run);
    },
    install({ ctx, hostWindow, document }) {
      Object.assign(page, { ctx, document });
      page.body = new El('body', page); page.chat = new El('div', page); page.body.append(page.chat);
      const { createElement, getElementById } = document;
      document.getElementById = id => id === 'chat' ? page.chat : getElementById(id);
      document.createElement = tag => tag === 'div' ? new El(tag, page) : createElement(tag);
      hostWindow.requestAnimationFrame = run => setTimeout(run, 0);
      hostWindow.MutationObserver = class { constructor(run) { this.run = run; } observe(target, what) { page.observers.add(this.entry = { target, what, run: this.run }); } disconnect() { page.observers.delete(this.entry); } };
      const T = ctx.eventTypes;
      for (const type of ['CHAT_CHANGED', 'MESSAGE_SENT', 'MESSAGE_RECEIVED', 'MESSAGE_DELETED', 'MESSAGE_SWIPED', 'MESSAGE_UPDATED']) ctx.eventSource.on(T[type], () => page.draw());
      page.draw();
    },
    // One row for each message from `from` on; what else stands in a row stays there.
    from: 0,
    draw() {
      const rows = page.ctx.chat.slice(page.from).map((message, i) => {
        const index = page.from + i;
        let row = page.chat.children.find(node => node.message === message);
        if (!row) { row = new El('div', page); row.className = 'mes'; row.message = message; row.innerHTML = '<div class="mesAvatarWrapper"></div><div class="mes_block"><div class="ch_name"></div><div class="mes_text"></div><div class="mes_media_wrapper"></div></div>'; }
        if (row.getAttribute('mesid') !== String(index)) row.setAttribute('mesid', index);
        if (row.getAttribute('is_system') !== String(!!message.is_system)) row.setAttribute('is_system', !!message.is_system);
        row.querySelector('.mes_text').textContent = message.mes.replace(/<!--[^]*?(?:-->|$)/g, '');
        return row;
      });
      if (rows.length !== page.chat.children.length || rows.some((row, i) => row !== page.chat.children[i])) page.chat.replaceChildren(...rows);
    },
    row: index => page.chat.children.find(node => node.getAttribute('mesid') === String(index)),
    bar: index => { const bars = page.row(index)?.querySelectorAll('.radiance-cstate') ?? []; if (bars.length > 1) throw new Error(`Message ${index} has ${bars.length} bars.`); return bars[0] ?? null; },
    // The chat at a glance: O an open bar, c a closed one, - none.
    bars: () => page.chat.children.map(row => { const bar = page.bar(row.getAttribute('mesid')); return !bar ? '-' : bar.classes.includes('is-open') ? 'O' : 'c'; }).join(''),
    head: index => page.bar(index).querySelector('.radiance-cstate-head'),
    text: index => page.bar(index)?.querySelector('.radiance-cstate-body').textContent.replace(/\s+/g, ' ').trim() ?? '',
  };
  return page;
}
