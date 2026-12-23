// The SillyTavern lore the open chat is reading (native-active-lore.js), as the
// lorebook suggestions in Abilities and Story currencies use it. Nothing is saved.
export function storyLore(state) {
  const books = state?.host?.activeLore?.books;
  return { books: Array.isArray(books) ? books : [], excluded: [] };
}
