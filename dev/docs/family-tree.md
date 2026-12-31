# Family Tree

The Family Tree keeps who is family to the player: relatives, spouses and betrothed, guardians and wards, and pets. It belongs to one chat. The story reads it and may add to it, and the player can change everything on the page.

Files: `ui/family-model.js` (records and their rules), `ui/family-names.js` (whether two names mean one person), `ui/family-growth.js` (how a told change meets what a card says), `ui/family-tracking.js` (hidden blocks, projection, prompt), `native-family.js` (chat reader and prompt slot), `ui/family-tree.js` and `ui/family-tree.css` (page), `ui/family-diagram.js` and `.css` (tree drawing), `ui/family-tree-art.js` (tree picture).

## How the story uses it

Each story reply receives `<Current_Family>` in the slot `radiance-within:family` (in chat, depth 0, system). It lists everyone with a tie, closest first. People from a card or the lorebook carry only name and ties, their details stand in the card or lore already. People made up in this story and pets carry their whole card while they are in the scene, which means named in the last six messages or reported on in the last four. Otherwise they carry name, tie, age and species. The dead carry when and how they died. The block stays under about 5,000 characters of people, and nobody is left out.

A reply may end with a hidden block:

```
<Family_Update>
Family: Naoko | Mother of Subaru | Kind: lore
Born: Lina | Daughter of Subaru and Emilia | Kind: story | Appearance: silver hair
Changed: Lina | Age: 6 | Height: +8 cm | Why: her sixth birthday
Changed: Lina | Likes most: Emilia | Why: the summer at the lake
Ended: Rem | Wife of Subaru | Why: they parted
Died: Kenichi | When: 3 May, at dawn | Why: an illness | Last words: Look after her.
</Family_Update>
```

Also read: `Pet`, `Adopted`, `Married`, `Engaged`, `Alive`, `Removed`, a role as the first word (`Mother: Naoko`), two people on one line, remarks in brackets, and labels on lines of their own. A chat with nobody in the tree asks once for the relatives the persona, card or lore already give the player. After that a reply reports only a change, and once a story month what changed in the background (see below).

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

Member kinds: `user`, `existing` (card or lore: no profile here), `custom` (made in this story: a full card and a log of changes) and `pet` (a small card, no log). A member may carry `deceased` with `deceasedNote` (cause) and `deceasedAt`, a custom one also `lastWords`, and `closest` with `closestWhy` for the relative they like most. The page can move a person between `existing` and `custom`. `guess` marks somebody the story named without saying which of the two: the first told detail makes them `custom`. `story` marks what the story wrote and the player has not touched.

Relation types: `parent`, `partner`, `sibling`, `guardian`, `pet`, and `kin` for other relatives (grandparents, aunts, cousins, in-laws) when the people between are not known. The labels hold the exact roles; `former`, `ex` or `divorced` in a label means the tie ended. A former partner no longer blocks a rival, a current one does.

A branch takes its parent's families, open family and absorbed keys along.

| Limit | Value |
|---|---|
| Families | 6 |
| People and pets in one family | 32 |
| Connections in one family | 96 |
| Template fields | 24 |
| Filled profile fields per person | 48 |
| Milestones and story changes in one family | 120, the oldest story changes go first |
| Removal marks | 60 |
| Report lines read per block | 24 |
| All Family Tree data | 2,000,000 characters |

## The card

`FAMILY_SECTIONS` holds the fields every custom character has: name, physical traits (height, build, other), appearance (hair, eyes, other), attire, age, biography, passing (only once dead: when, how, last words), occupation, and whom they like most. Everything in the family's own template (species, personality, skills, interests, voice, scent, needs, the player's own fields) stands under "More details".

## Changes the story makes

`Changed` lines apply to custom characters and pets, never to lore people. How a told value meets the card (`family-growth.js`):

- A size moves the number: "+10 cm" or "10 cm taller" turns `160 cm` into `170 cm`, in the unit and with the words the player wrote.
- Hair, eyes, build, age, occupation and attire take the new value.
- Other looks, skills, interests, personality and biography gain the new piece at the end. Only the same thing said anew replaces its own piece. Nothing unrelated is removed. A biography line that went out of date ("married two years ago") is replaced where it stands, a sentence it has already is not added again, and a full field leaves the news to the log. A long biography goes to the AI with its beginning and its latest lines.
- A tattoo, build or skill told without its field goes where it belongs, and so does growth told among the looks. "10 cm taller than Marta" is a comparison, not growth.

Every change of a custom character is kept as a history entry with an id starting `g_`: story date, what happened, value before and after. The page shows them read-only in the closed section "Background changes". The Growth tab holds only the milestones the player writes. A pet's changes stay on its Growth tab.

**The monthly look.** `growthDue` gives the people a story month (30 days) or more has passed for since the last look, with the number of months. A look is a `Changed` line with details, or `Changed: none`. Nobody is looked at before the story first tells of them. The reply is asked at most twice per full month. Months only this world has count as one when their name changes, years as twelve. Without a story date nothing is asked.

## A death, a divorce

`Died` marks the person: a "Deceased" label on card and tree, no more changes asked for. `Alive` takes it back.

`Ended` with a divorce, or `Changed: … | Status: divorced`, turns the tie into `Divorced wife` and the like. The person moves to the edge of the player's row, with their relatives, over a faint line. In-laws through that marriage are no longer family of the player. Shared children stay connected to both. For a custom character the log keeps the day and the reason (`fieldId: 'tie'`).

## Page

Route `family`, under Extension Configuration. It has no tab in the World State pop-up. The card "Family in this chat" holds both switches, what was last changed and skipped, and "See what the AI receives". Outside SillyTavern (preview) the page works on local families only.

Every editor asks "Discard your changes?" before typed text is lost, and an Add button that meets a limit is off with a note beside it.

Portraits are optional PNG, JPEG or WebP pictures the player picks for any member, the player included. They are resized and stored with the member; no web addresses and no SVG.

## Tests

`tests/family-tracking.test.mjs` (reading, names, projection, prompt, chat, page), `tests/family-growth.test.mjs` (changes on a card, the monthly look, death, divorce, the editor), `tests/` and `story-tests/` for the model and the ties to Rivals, `host-tests/core-fixes.test.mjs` for branches.
