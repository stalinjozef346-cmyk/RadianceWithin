# Writing Check

The Writing Check reads this chat's latest story replies for prose habits the Writing Style already names, shows them on its page, and tells the next reply about the ones that keep coming back. It runs in the extension's own code: no model call, nothing sent anywhere, no reply changed.

Files: `ui/story-prose.js` (tells narration, speech and everything else apart), `ui/writing-check-model.js` (the habits and the reminder), `ui/writing-check.js` (the page), `native-writing.js` (chat reader and prompt slot).

## What it reads

The last 6, 10 or 20 story replies, also those a summary extension hid from the AI. The window chosen on the page is used at once, before it is saved.

Left out: hidden blocks (a reply cut off inside them ends there), a model's own thinking, custom blocks, status lines, scene headings, lists, choices, cards, code, dice, OOC replies and replies to an OOC message.

Speech is recognised by its marks in the usual styles: `"…"`, `“…”`, `„…”`, `»…«`, `«…»`, `”…”`, `‘…’`, `「…」`, dashes at the start of a line, and unmarked speech between narration in asterisks.

## What it finds

| Habit | Read in | Counts when |
| --- | --- | --- |
| Repeated phrasing | narration | the same five or more words stand in three replies; at most 12 are listed, each a real run of words |
| Same modifier | narration | one -ly word stands in four replies and in 40% of them |
| Same opening | narration | three replies begin with the same three words |
| Clichés, action tells | narration | they return |
| Negated contrast, repeated sentence openings, "If" openings, negative description | narration | they return; a plain denial is not a contrast |
| The player's message retold | narration | twelve words in a row |
| "Wait," openings, stock lines, stacked questions | speech | they return |
| Stock handoff ("So, what will you do?") | the ending | listed once, in the reminder from the second time |
| A phrase from your list (`writing.own`) | narration and speech | it stands in one reply, in any form of its words; it goes in the reminder while one of the last three replies has it |

Up to 40 phrases of 80 characters (`ui/own-phrases.js`). A phrase of three words or more is also found with up to two words between, never across the end of a sentence.

Names never count. The word lists are English and only read English. Repeated phrasing, repeated openings and the retold message work in every language, by characters in Japanese and Chinese.

## The reminder

One hidden note for normal replies, swipes, regenerations and continues, at most six lines, each naming the rule of the preset it belongs to. No note when nothing returns, for OOC messages, quiet prompts and impersonation, or when the check or the reminder is off. Quotes from replies lose brackets and braces, so no macro gets into the prompt.

"Ignore this" leaves a finding out for this chat only. An ignored phrasing stays ignored when it grows by a few words. The switches and the window carry over to new chats, the ignore list does not.
