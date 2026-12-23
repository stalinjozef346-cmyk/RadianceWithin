// What a reply writes for the trackers is not for the player to read. It stands in
// an HTML comment, but SillyTavern shows a comment as text until its end has come:
// while a reply streams in, a hidden truth could be read, and in a reply that was cut
// off, or that left the comment out, it would stay on the page. This only changes
// what is shown; the reply itself is saved as it was written.
const UPDATE_TAG = /^(?:[a-z]+_update|notebook|author_notebook)$/;
const BLOCK_START = /\s*<([A-Z]\w*)>/y;
// While a reply streams in, SillyTavern closes an odd quote, star or fence at its end.
const UNFINISHED = /^(?:<\/?\w*|-+)?["*`~\s]*$/;

// Whether a reply ends in a comment that has not closed and holds nothing but blocks.
export function endsHidden(source) {
  if (typeof source !== 'string') return false;
  let at = source.lastIndexOf('<!--') + 4;
  if (at < 4 || source.includes('-->', at)) return false;
  for (;;) {
    BLOCK_START.lastIndex = at;
    const block = BLOCK_START.exec(source);
    if (!block) return UNFINISHED.test(source.slice(at).trim());
    const close = `</${block[1]}>`, end = source.indexOf(close, BLOCK_START.lastIndex);
    if (end < 0) return true;
    at = end + close.length;
  }
}

// Takes the open comment, from its "<!--" on, out of a shown reply.
export function coverTail(area, source) {
  if (!area.textContent.includes('<!--') || !endsHidden(source)) return false;
  const doc = area.ownerDocument, walker = doc.createTreeWalker(area, 4), nodes = [];
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement.closest('pre, code')) continue;
    nodes.push([text.length, node]);
    text += node.data;
  }
  const at = text.lastIndexOf('<!--');
  if (at < 0) return false;
  const [start, node] = nodes.findLast(item => item[0] <= at), box = node.parentElement, range = doc.createRange();
  range.setStart(node, at - start);
  range.setEndAfter(area.lastChild);
  range.deleteContents();
  if (box !== area && !box.textContent.trim() && !box.querySelector('img')) box.remove();
  return true;
}

export function attachReplyVeil({ getContext, purifier = globalThis.SillyTavern?.libs?.DOMPurify ?? globalThis.DOMPurify, chatArea = globalThis.document?.getElementById('chat') }) {
  let on = true;
  // An update block outside a comment: SillyTavern drops its tags and would show its lines.
  purifier?.addHook?.('uponSanitizeElement', (node, data, config) => {
    if (on && config?.MESSAGE_SANITIZE && UPDATE_TAG.test(data?.tagName ?? '') && !/^\s*\[/.test(node.textContent)) node.textContent = '';
  });
  const cover = area => {
    const row = area.closest('.mes');
    if (row && row.getAttribute('is_user') !== 'true') coverTail(area, getContext().chat[Number(row.getAttribute('mesid'))]?.mes);
  };
  // Runs before the page is painted, so the lines are never seen.
  const observer = chatArea && new MutationObserver(changes => {
    const areas = new Set();
    for (const { target, addedNodes } of changes) {
      const own = target.closest?.('.mes_text');
      if (own) areas.add(own);
      else for (const node of addedNodes) node.querySelectorAll?.('.mes_text').forEach(area => areas.add(area));
    }
    areas.forEach(cover);
  });
  if (chatArea) {
    chatArea.querySelectorAll('.mes_text').forEach(cover);
    observer.observe(chatArea, { childList: true, subtree: true });
  }
  return () => { on = false; observer?.disconnect(); };
}
