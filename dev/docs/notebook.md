# The Notebook — hidden truths, story tracking and the original format

The Notebook (`notebook` destination) keeps the story's hidden truths: what is true behind the scenes, who it is hidden from, when it comes out, what it changes, clue ideas and the clues planted so far. Truths and settings belong to one chat (the per-chat workspace); the standalone preview shows a labelled sample notebook and never sends anything.

## Live limit

**Story secrets kept live** chooses how many truths are live at once: 3 by default, from 1 to 10 (`notebook.maxTruths`). It is a list, so it cannot leave that range. Lowering it keeps every existing truth; nothing new is added, by the author or the story, until fewer are live. **Add a truth** checks the limit before the editor opens. The notebook holds at most 100 truths in all, live and filed.

## Story tracking

**Let the story keep track** (`notebook.tracking`, on by default; the switch pauses it for one chat) lets the story model see and update the notebook. While it is on and the Radiance Within release is selected, every story reply (new, swipe, regenerate, continue; never quiet or automatic generations) receives one extension prompt, slot `radiance-within:author-notebook`, in chat at depth 0 with the system role, excluded from World Info scanning, and cleared when the request is assembled, the generation ends or stops, or the chat or persona changes. **See what the AI receives** shows the exact text, with a spoiler warning. When the release is not selected, the page says that nothing is sent yet.

The prompt follows the original Megumin Suite notebook form. Live truths only, never filed ones:

```
<Author_Notebook>
T01
Truth: …
Hidden from: Ari, the reader
Comes out when: …            (only when set)
What it changes: …           (only when set)
Clue ideas: …                (only when set)
Clues planted:               (only when there are clues; the last 8)
- reply 8: …

Live truths: 2 of 3. Next id: T05.
</Author_Notebook>
```

It is followed by the update rules. Only when the notebook changed, the reply carries a block right after the story and before the final `<Blocks>` envelope when the reply has one, since the preset lets nothing follow that envelope, inside an HTML comment so SillyTavern does not show it to the reader (with "Show <tags> in responses" turned on, SillyTavern shows it as text):

```
<!--
<Notebook_Update>
Clue T01: the clue this reply's story showed
Learned T01: who on its Hidden from list found it out
Truth-: T01 player | offscreen | out, then a short note on how it was resolved
Truth+: T05 a new truth, only while fewer than the limit are live
Hidden from: only the names, separated by commas
Comes out when: …
What it changes: …
Clue ideas: details that point to it but could also mean something else
</Notebook_Update>
-->
```

The original `<Notebook>` setup block (entries of `T2` and `Truth:` lines) is read too. An empty notebook asks for up to the limit with Truth+ lines, only when the established story can support them. As in the original, a new truth is written with enough detail that later clues and the reveal can be written from it, and it is about the world and the other characters, not the player character's own past. Teasing, guesses and rumours are not a reveal. Field lengths in the prompt are bounded (about 48,000 characters at most with 10 live truths).

### Reading updates

A block counts when it is inside an HTML comment anywhere in the reply (so a Continue that adds prose after it keeps the update), when it closes the reply bare, before or after the final `<Blocks>` HUD envelope, or when it is a child of that envelope, where the original suite put it. A bare block followed by more prose is an example or a quote and is ignored, and a reply with more than 12 notebook openers is ignored. The HUD reader, relationship, fame and family evidence, rival paragraphs and clue checks all read the reply without its notebook blocks; each removed block becomes a line break, so no quote can join text from both sides. Lines may carry bullets, numbering or bold; ids such as `T4`, `T04`, `#T4` match the same truth.

The workspace re-reads the active transcript, so the notebook always matches the replies as they are: another swipe, an edited reply or a deleted reply changes it with them. A swipe or regeneration is given the notebook as it was before the reply it replaces. Within one reply, clues come first, then Learned, then Truth-, then Truth+, so a truth filed away in a reply frees its place for a new truth in the same reply; a clue for a truth the same reply adds is applied after that addition. Reply numbers count from 1, like the message numbers entered when sharing a clue.

- **Truth-** files the truth away with how it was resolved: *Resolved by your character* (`player`), *Resolved off screen* (`offscreen`) or *Came out in the story* (`out`, the default), the reply number and the note.
- **Learned** removes those names from Hidden from. As in the original, reasons and asides are not names (`Ari, who was away` and `Ari (asleep)` are Ari), and a unique part of a name is enough (`Tomas` for `Old Tomas`, `reader` for `the reader`); an ambiguous part changes nothing. When no one is left, the truth is filed as *Everyone it was hidden from found out*.
- **Clue** adds a clue to a live truth once (same text is ignored; at most 50).
- **Truth+** adds a truth marked *Added by the story · reply N*, only while fewer than the limit are live, only when it is hidden from someone, and never twice with the same text. A taken or older id becomes the next free id. When a new truth is left out, the page says which reply proposed it and why.
- Changes to a filed truth, or to an id that does not exist, are ignored. The model never edits a truth's text.

### The author's changes

The page shows the stored truths with the story's changes on top. The author's first action on the notebook (showing or editing a truth, adding, filing away, activating again, deleting, sharing a clue, changing the limit or pausing tracking) takes everything the story has done so far into the stored notebook and records those replies (`notebook.absorbed`, keys only, at most 20,000), so they are never applied twice, also after the chat is saved and loaded again. A key is built from the reply's send and generation times and its update text, never its swipe position. From then on, swiping one of those replies no longer undoes its change. Taking changes in on Show and Edit means an opened or edited truth can never turn into a different truth after a swipe.

**File away** (by hand) records *You filed it away* and, in a chat, the current reply number. **Activate again** returns a filed truth to the live list if the limit allows. Ids are never reused: `notebook.nextId` remembers the highest number given out, including deleted truths, and only safe whole numbers count, so an imported id such as `TInfinity` cannot steer a new truth onto an existing one. Editing keeps a truth in its place.

## Views

**Active** lists live truths behind a spoiler lock (**Show this truth**). **Filed away** lists resolved truths, newest first (a truth filed without a reply number counts as newest), each with how and when it was resolved. A filed truth without a recorded resolution says *Filed away*. Clue sharing for a public reply is unchanged: only a filed truth hidden from no one, with an exact clue sentence, can be reviewed for one reply.

## Stored fields

`demo.notebook[]`: `id`, `truth`, `hiddenFrom`, `when`, `changes`, `clueIdeas`, `clues[{turn, text}]`, `past`, and optionally `origin: 'story'`, `addedAt` (reply number) and, when filed, `resolved: {how: player|offscreen|out|learned|user, note (≤400), at}`. Settings: `notebook.maxTruths`, `notebook.tracking`, `notebook.absorbed`, `notebook.nextId`. Strict import refuses unknown origins and resolutions.

## Privacy

The Notebook never feeds World State, Fame & Infamy, the Response preview or the token breakdown. The tracking prompt goes only to this chat's story replies while tracking is on; nothing is shared across chats.
