# Blocks

The Blocks page chooses what the story keeps in this chat and which tabs the World State window shows. It also holds the player's own blocks. Character thoughts live here too; Dialogue Colors has its own page and is described at the end.

Files: `ui/reply-panels.js` (blocks, tags, reading a reply, the prompt), `ui/blocks.js` (the page and the editor), `native-scene.js` (chat reader and prompt slot), `ui/live-panels.js` (tabs in the window), `ui/reply-blocks.js` (tags that already mean something, where hidden blocks stand), `history-filter.js` (what the AI reads back), `ui/speaker-colors.js` and `native-dialogue.js` (colors).

## The list

`blockStack.order` holds the blocks in use, in the order of the tabs: World State, Inventory, Quests & Tasks, Body State, Bonds, Character thoughts, then custom ones (up to 40). Choices and the Character Sheet are gone by the player's decision.

- **Shown / Hidden** (`blockStack.overrides.<id>.visibility`, and the block's own `visibility` as a fallback) is about the tab only. A hidden block is still kept by the story. Character thoughts are the exception: they exist to be read, so hidden means not asked for.
- **Remove** takes a ready-made block out of the list, and the story stops keeping it. Its records stay.
- **Delete block** removes a custom block for good. Its tag goes into `blockStack.oldTags`, as does the old tag after a change of tag, because earlier replies still carry it and the AI should not read it back.
- Every block has a line that says whether the story keeps it, or why not (paused on its page, switched off, the preset not selected).
- "See what the AI receives" shows the text for Character thoughts and custom blocks, word for word. The other blocks show theirs on their own pages.

## Custom blocks

A block has a name, what it keeps, fields or free text, and a tag. The tag is made from the name (Ćma becomes `Cma`; a name without Latin letters gets `Block_` and a number) and can be changed. A tag that already means something in a reply is refused.

In **fields**, each line is one field:

```
Fuel: 40/100                     starts at 40/100
Weather: [sun, rain or fog]      a hint for the AI
{{user}}'s hunger: 20/100        the name is filled in
[Name]: [what they owe]          as many lines as the story needs
```

With no lines at all the story chooses its own, under the same names each time. In **free text**, the content is the instruction.

A field keeps its value until a reply writes it again, however long ago. "Unchanged", an empty block and a field left out all mean "as before". "None" empties an open list. Before the first reply a field stands at its starting value. Values are read from the replies in the chat, so a swipe, an edit or a deleted reply counts as shown.

The reader accepts what models really write: full-width colons, bullets, numbers, bold or bracketed labels, code fences, values that go on below. A colon inside 18:30 does not cut a line. When a character card draws a visible panel with the same tag, the hidden one is ours and the card's stays.

## Character thoughts

Each reply writes `<NPC_Inner_Chatter>`: one line per person in the scene, what they really think. The player's own character is left out, under any form of their name. Thoughts belong to the latest reply only. The last ones are sent once more for continuity; older ones, and all of them in requests from other extensions, are cut. They may not give away what the Author's Notebook hides.

## Dialogue Colors

While on, each reply is told who already has a color. The player's choices come first, then the ones the story chose, read from `<Colors_Update>` blocks.

- One person has one color under a short or a full name (Julius, Julius Juukulius). What somebody is does not say who (Bandit, Bandit Leader), a family name alone does not either, and "Rem and Ram" is nobody's longer name.
- With more than 24 speakers a reply hears of those the last messages name, the player's own choices, and whoever spoke last. The others keep their color in the chat, and the prompt says to look there.
- A new speaker is offered four colors far from all in use, light or dark to suit the page. The page is judged by the backgrounds behind the message, not by the text color, because many dark themes use dim text.
