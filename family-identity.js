const fold = value => typeof value === 'string' ? value.normalize('NFC').trim().toLowerCase() : '';

// Read only the name and stable avatar filename of matching installed cards.
// Card text, lore entry contents and private profile fields never leave here.
export function lookupFamilyCards(context, name) {
  const target = fold(name), cards = context?.characters;
  if (!target || !Array.isArray(cards) || cards.length > 20000) return { complete:false, matches:[] };
  const matches = [];
  for (const card of cards) {
    if (fold(card?.name) !== target) continue;
    if (typeof card.avatar !== 'string' || !card.avatar || card.avatar.length > 275) return { complete:false, matches };
    matches.push({ref:'card:' + card.avatar, label:'Character card · ' + card.name + ' · ' + card.avatar});
  }
  return {complete:true, matches};
}
