// A page small enough to read, for tests that need the World State window itself and not only its
// HTML: elements with attributes, classes and events that bubble, HTML text turned into elements,
// the selectors host-buttons.js uses, a MutationObserver for attributes and children, and boxes a
// test sets by hand. Nothing here lays anything out; browser-tests/ and a real browser do that.
const VOID = new Set(['area', 'br', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const decode = text => text.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, found => ENTITIES[found]);
const dashed = name => `data-${name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`;

// One selector without spaces: a tag, #id, .class, [attribute], and :not() of the same.
function meets(node, simple) {
  const not = /:not\(([^()]*)\)/g, rest = simple.replace(not, '');
  if ([...simple.matchAll(not)].some(found => found[1].split(',').some(part => meets(node, part.trim())))) return false;
  for (const found of rest.matchAll(/^([a-z][\w-]*|\*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:([\^*$]?=)"?([^\]"]*)"?)?\]/gi)) {
    const [, tag, id, name, attr, how, value] = found;
    if (tag && tag !== '*' && node.tagName !== tag.toUpperCase()) return false;
    if (id && node.id !== id) return false;
    if (name && !node.classList.contains(name)) return false;
    if (attr) {
      const has = node.getAttribute(attr);
      if (has === null || (how === '=' && has !== value) || (how === '^=' && !has.startsWith(value))) return false;
    }
  }
  return true;
}
function matches(node, selector) {
  return selector.split(/,(?![^(\[]*[)\]])/).some(one => {
    const parts = one.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/);
    const fits = (at, k) => {
      if (!at?.tagName || !meets(at, parts[k])) return false;
      if (k === 0) return true;
      if (parts[k - 1] === '>') return fits(at.parentElement, k - 2);
      for (let up = at.parentElement; up; up = up.parentElement) if (fits(up, k - 1)) return true;
      return false;
    };
    return fits(node, parts.length - 1);
  });
}

export function miniPage({ width = 1920, height = 1080 } = {}) {
  const observers = new Set();
  const told = (target, type, name) => { for (const one of observers) one.see(target, type, name); };
  class MutationObserver {
    constructor(callback) { this.callback = callback; this.watching = []; this.queued = false; }
    observe(node, options) { this.watching.push([node, options]); observers.add(this); }
    disconnect() { this.watching = []; observers.delete(this); }
    see(target, type, name) {
      if (!this.watching.some(([node, how]) => (node === target || (how.subtree && node.contains(target))) && (type === 'childList' ? how.childList : (how.attributes || how.attributeFilter) && (!how.attributeFilter || how.attributeFilter.includes(name))))) return;
      if (this.queued) return;
      this.queued = true;
      queueMicrotask(() => { this.queued = false; if (observers.has(this)) this.callback([], this); });
    }
  }
  const sizes = new Set();
  class ResizeObserver { constructor(callback) { this.callback = callback; this.nodes = new Set(); sizes.add(this); } observe(node) { this.nodes.add(node); } unobserve(node) { this.nodes.delete(node); } disconnect() { sizes.delete(this); } }

  class Target {
    #listeners = [];
    addEventListener(type, fn, options) { this.#listeners.push({ type, fn, capture: options === true || options?.capture === true }); }
    removeEventListener(type, fn) { this.#listeners = this.#listeners.filter(one => one.type !== type || one.fn !== fn); }
    hear(event, capture) { for (const one of [...this.#listeners]) if (one.type === event.type && (capture === null || one.capture === capture)) (one.fn.handleEvent ?? one.fn).call(this, event); }
  }
  class Text { constructor(data) { this.data = data; this.parentElement = null; } get textContent() { return this.data; } get isConnected() { return !!this.parentElement?.isConnected; } remove() { this.parentElement?.drop(this); } }
  class Element extends Target {
    constructor(tag) {
      super();
      const node = this, attributes = new Map();
      Object.assign(this, { tagName: tag.toUpperCase(), attributes, childNodes: [], parentElement: null, scrollTop: 0, box: null, value: '' });
      this.style = { setProperty(name, value) { this[name] = value; }, removeProperty(name) { delete this[name]; } };
      Object.defineProperty(this.style, 'cssText', { enumerable: false, set() { for (const key of Object.keys(node.style)) if (typeof node.style[key] !== 'function') delete node.style[key]; } });
      this.dataset = new Proxy({}, {
        get: (all, name) => typeof name === 'string' ? attributes.get(dashed(name)) : undefined,
        has: (all, name) => attributes.has(dashed(name)),
        set: (all, name, value) => { node.setAttribute(dashed(name), value); return true; },
        deleteProperty: (all, name) => { node.removeAttribute(dashed(name)); return true; },
      });
      const names = () => (attributes.get('class') ?? '').split(/\s+/).filter(Boolean);
      const put = list => node.setAttribute('class', [...new Set(list)].join(' '));
      this.classList = {
        contains: name => names().includes(name), add: (...more) => put([...names(), ...more]), remove: (...gone) => put(names().filter(name => !gone.includes(name))),
        toggle: (name, on = !names().includes(name)) => { put(on ? [...names(), name] : names().filter(item => item !== name)); return on; },
      };
      if (tag === 'iframe') this.contentWindow = { JSON, Event: class { constructor(type) { this.type = type; } }, dispatchEvent: () => true, addEventListener() {} };
    }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    hasAttribute(name) { return this.attributes.has(name); }
    setAttribute(name, value) { this.attributes.set(name, String(value)); told(this, 'attributes', name); }
    removeAttribute(name) { if (this.attributes.delete(name)) told(this, 'attributes', name); }
    toggleAttribute(name, on = !this.hasAttribute(name)) { if (on) this.setAttribute(name, ''); else this.removeAttribute(name); return on; }
    get id() { return this.getAttribute('id') ?? ''; } set id(value) { this.setAttribute('id', value); }
    get className() { return this.getAttribute('class') ?? ''; } set className(value) { this.setAttribute('class', value); }
    get children() { return this.childNodes.filter(node => node.tagName); }
    get firstElementChild() { return this.children[0] ?? null; }
    get nextSibling() { const all = this.parentElement?.childNodes ?? []; return all[all.indexOf(this) + 1] ?? null; }
    get nextElementSibling() { const all = this.parentElement?.children ?? []; return all[all.indexOf(this) + 1] ?? null; }
    get isConnected() { return this === document.body || this === document.head || !!this.parentElement?.isConnected; }
    get textContent() { return this.childNodes.map(node => node.textContent).join(''); }
    set textContent(value) { this.replaceChildren(...(value === '' ? [] : [String(value)])); }
    set innerHTML(html) { this.replaceChildren(...parse(String(html))); }
    drop(node) { this.childNodes = this.childNodes.filter(item => item !== node); node.parentElement = null; told(this, 'childList'); }
    put(nodes, at) {
      const list = nodes.map(node => typeof node === 'string' ? new Text(node) : node);
      for (const node of list) node.parentElement?.drop(node);
      const where = at ? this.childNodes.indexOf(at) : this.childNodes.length;
      this.childNodes.splice(where, 0, ...list);
      for (const node of list) node.parentElement = this;
      told(this, 'childList');
    }
    append(...nodes) { this.put(nodes); }
    appendChild(node) { this.put([node]); return node; }
    prepend(...nodes) { this.put(nodes, this.childNodes[0]); }
    insertBefore(node, at) { this.put([node], at); return node; }
    before(...nodes) { this.parentElement.put(nodes, this); }
    after(...nodes) { this.parentElement.put(nodes, this.nextSibling); }
    replaceChildren(...nodes) { for (const node of this.childNodes) node.parentElement = null; this.childNodes = []; this.put(nodes); }
    remove() { this.parentElement?.drop(this); }
    contains(node) { for (let at = node; at; at = at.parentElement) if (at === this) return true; return false; }
    matches(selector) { return matches(this, selector); }
    closest(selector) { for (let at = this; at; at = at.parentElement) if (matches(at, selector)) return at; return null; }
    querySelectorAll(selector) { return this.children.flatMap(node => [...(matches(node, selector) ? [node] : []), ...node.querySelectorAll(selector)]); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    get open() { return this.hasAttribute('open'); } set open(on) { this.toggleAttribute('open', !!on); }
    showModal() { this.open = true; } close() { this.open = false; }
    focus() { document.activeElement = this; } blur() { document.activeElement = document.body; } scrollIntoView() {} setPointerCapture() {}
    getBoundingClientRect() { const [left, top, right, bottom] = this.box ?? [0, 0, 0, 0]; return { left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top }; }
    dispatchEvent(event) {
      event.target ??= this;
      const path = []; for (let at = this; at; at = at.parentElement) path.push(at); path.push(document);
      for (const node of [...path].reverse()) { if (event.stopped) return !event.defaultPrevented; if (node !== this) node.hear(event, true); }
      if (!event.stopped) this.hear(event, null);
      for (const node of path.slice(1)) if (!event.stopped && event.bubbles) node.hear(event, false);
      return !event.defaultPrevented;
    }
    send(type, detail = {}) { return this.dispatchEvent({ type, bubbles: type !== 'toggle' && type !== 'focus', defaultPrevented: false, stopped: false, button: 0, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; }, ...detail }); }
    click() { this.send('click'); }
  }
  function parse(html) {
    const root = { childNodes: [] }, stack = [root], top = () => stack.at(-1);
    const add = node => { top().childNodes.push(node); if (top() !== root) node.parentElement = top(); };
    for (const found of html.matchAll(/<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/g)) {
      const [, closing, opening, attributes, alone, text] = found;
      if (text !== undefined) add(new Text(decode(text)));
      else if (closing) { const at = stack.findLastIndex((node, k) => k > 0 && node.tagName === closing.toUpperCase()); if (at > 0) stack.length = at; }
      else if (opening) {
        const node = new Element(opening);
        for (const [, name, a, b, c] of attributes.matchAll(/([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g)) node.setAttribute(name, decode(a ?? b ?? c ?? ''));
        add(node);
        if (!alone && !VOID.has(opening.toLowerCase())) stack.push(node);
      }
    }
    for (const node of root.childNodes) node.parentElement = null;
    return root.childNodes;
  }

  const document = Object.assign(new Target(), {
    createElement: tag => new Element(tag), createElementNS: (space, tag) => new Element(tag), createTextNode: text => new Text(text), createComment: () => new Text(''),
    querySelectorAll: selector => [document.head, document.body].flatMap(node => [...(matches(node, selector) ? [node] : []), ...node.querySelectorAll(selector)]),
    querySelector: selector => document.querySelectorAll(selector)[0] ?? null,
    getElementById: id => document.querySelectorAll('[id]').find(node => node.id === id) ?? null,
  });
  document.head = new Element('head');
  document.body = document.activeElement = new Element('body');
  document.documentElement = new Element('html');
  Object.defineProperty(document.documentElement, 'clientWidth', { get: () => hostWindow.innerWidth });
  const store = new Map();
  const hostWindow = Object.assign(new Target(), {
    document, innerWidth: width, innerHeight: height, navigator: {}, MutationObserver, ResizeObserver,
    setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval,
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key), key: at => [...store.keys()][at] ?? null, get length() { return store.size; } },
    dispatchEvent: event => { hostWindow.hear(event, null); return true; },
  });
  // The screen or the chat column changed its size.
  const resized = () => { hostWindow.hear({ type: 'resize' }, null); for (const one of [...sizes]) one.callback([], one); };
  return { document, hostWindow, store, resized, html: text => { const holder = new Element('div'); holder.innerHTML = text; return holder.children; } };
}
