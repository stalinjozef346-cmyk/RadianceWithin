# Family Tree

The Family Tree keeps who is family to the player: relatives, spouses and betrothed, guardians and wards, and pets. It belongs to one chat. The story reads it and may add to it, and the player can change everything on the page.

Files: `ui/family-model.js` (records and their rules), `ui/family-names.js` (whether two names mean one person), `ui/family-tracking.js` (hidden blocks, projection, prompt), `native-family.js` (chat reader and prompt slot), `ui/family-tree.js` and `ui/family-tree.css` (page), `ui/family-diagram.js` and `.css` (tree drawing), `ui/family-tree-art.js` (tree picture).

## How the story uses it

Each story reply receives `<Current_Family>` in the slot `radiance-within:family` (in chat, depth 0, system). It lists everyone with a tie, closest first. People made up in this story and pets also carry their details; people from a card or the lorebook carry only name and ties. The block stays under about 5,000 characters of people: details shorten first, and nobody is left out.

A reply may end with a hidden block:

```
<Family_Update>
Family: Naoko | Mother of Subaru | Kind: lore
Born: Lina | Daughter of Subaru and Emilia | Kind: story | Appearance: silver hair
Changed: Lina | Age: 6 | Why: her sixth birthday
Ended: Rem | Wife of Subaru | Why: they parted
Died: Kenichi | Why: an illness
</Family_Update>
```

Also read: `Pet`, `Adopted`, `Married`, `Engaged`, `Alive`, `Removed`, a role as the first word (`Mother: Naoko`), two people on one line, remarks in brackets, and labels on lines of their own. A chat with nobody in the tree asks once for the relatives the persona, card or lore already give the player. After that a reply reports only a change.

Nothing is written to the chat's saved values by a reply. The page and the prompt project the reports over the stored families, so swipes, edits and deleted replies count as shown. A change by the player first takes all reports in (`familyTree.absorbed` holds their keys), then applies.

## Who is who

- A tie must name the other person. Nothing is worked out from a surname or closeness.
- The player is the persona's name, a part of it, or a fuller form of it. Names the persona used on earlier messages of the chat count too. Someone the same reply calls a relative of the player is never the player, and `Mrs.` with only the family name is not either.
- Titles, `Jr.`, numbers and `Old`/`Young` tell people apart. For a similar name the tie decides: the same place in the family is the same person; another place, sex or generation is somebody new. When it could be several, nobody changes and the page counts it as unclear.
- Someone unnamed goes by the tie (`Subaru's mother`) and gets the name later.
- One pair keeps one family link. A second, different one is ignored. An "other relatives" link from the story makes room for a closer one.
- The player can join two members who are one person (`joinMembers`): the older entry stays, "You" always does, with the ties and details of both, and `also` keeps the other names, up to 8. A line under any of them finds the entry. Of two family ties to the same person the older entry's stands.
- What the player removed or rewrote stays that way (`removed` on the family: `person:…` and `tie:…` marks, at most 60). Adding the person or tie by hand lifts the mark.

## Records

| Field | Meaning |
|---|---|
| `familyTree.enabled` | The tree is used in this chat. Off: nothing is sent or read, everything is kept |
| `familyTree.tracking` | The story may add to the tree. Follows the player to new chats |
| `familyTree.bots` | The families of the chat |
| `familyTree.activeBotId` | The open family; the story writes in this one |
| `familyTree.absorbed` | Keys of reports already taken in |

Member kinds: `user`, `existing` (card or lore: no profile here), `custom` (made in this story: profile and growth) and `pet`. A member may carry `deceased` with `deceasedNote`. `story` marks what the story wrote and the player has not touched.

Relation types: `parent`, `partner`, `sibling`, `guardian`, `pet`, and `kin` for other relatives (grandparents, aunts, cousins, in-laws) when the people between are not known. The labels hold the exact roles; `former` in a label means the tie ended. A former partner no longer blocks a rival, a current one does.

A branch takes its parent's families, open family and absorbed keys along.

| Limit | Value |
|---|---|
| Families | 6 |
| People and pets in one family | 32 |
| Connections in one family | 96 |
| Template fields | 24 |
| Filled profile fields per person | 48 |
| Growth milestones in one family | 120 |
| Removal marks | 60 |
| Report lines read per block | 24 |
| All Family Tree data | 2,000,000 characters |

## Growth

Age, looks, lasting personality and milestones are recorded with the story date and a reason, from reports or by hand. Clothing on its own is not a milestone. There is no manual birthday review: a birthday is reported by the reply in which it happens.

## Page

Route `family`, under Extension Configuration. It has no tab in the World State pop-up. The card "Family in this chat" holds both switches, what was last changed and skipped, and "See what the AI receives". Outside SillyTavern (preview) the page works on local families only.

Every editor asks "Discard your changes?" before typed text is lost, and an Add button that meets a limit is off with a note beside it.

Portraits are optional PNG, JPEG or WebP pictures the player picks for any member, the player included. They are resized and stored with the member; no web addresses and no SVG.

## Tests

`tests/family-tracking.test.mjs` (reading, names, projection, prompt, chat, page), `tests/` and `story-tests/` for the model and the ties to Rivals, `host-tests/core-fixes.test.mjs` for branches.
