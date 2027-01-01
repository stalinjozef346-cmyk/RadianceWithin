# Writing Check

The Writing Check reads this chat's latest story replies for prose habits the Writing Style already names, shows them on its page, and tells the next reply about the ones that keep coming back. It runs in the extension's own code: no model call, nothing sent anywhere, no reply changed.

Files: `ui/story-prose.js` (tells narration, speech and everything else apart), `ui/writing-check-model.js` (the habits and the reminder), `ui/own-phrases.js` and `ui/phrase-forms.js` (find a phrase of the player's list), `ui/writing-check.js` (the page), `native-writing.js` (chat reader and prompt slot).

## When it reads

Nothing runs while the chat sits idle. The replies are read again each time a story reply is asked for (normal, swipe, regenerate, continue, every member of a group) and each time the page is drawn, so edits, deleted replies and swipes need no bookkeeping. Quiet prompts and impersonation get nothing.

## What it reads

The last 6, 10 or 20 story replies, also those a summary extension hid from the AI. The window chosen on the page is used at once, before it is saved.

Left out: hidden blocks (a reply cut off inside them ends there), a model's own thinking, custom blocks, status lines, scene headings, lists, choices, cards, code, dice, OOC replies and replies to a message that is wholly out of character. A note such as `((OOC: …))` beside story text does not hide the reply. Pictures from image extensions and `/sys` lines are not replies. A plain reply under 40 words is read only for the phrases on the player's list.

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
| A phrase from your list (`writing.own`) | narration and speech | it stands in one reply, in any form of its words |

Up to 40 phrases of 80 characters (`ui/own-phrases.js`). A phrase of three words or more is also found with up to two words between, never across the end of a sentence.

In a story that is not surely English, and for a phrase in another script, `ui/phrase-forms.js` looks as well: words match by their stem (endings for Russian and Ukrainian with their sound changes, shared beginnings for languages in Latin letters, Korean, Arabic and Hebrew), in any order close together, and one word of four or more may differ. Japanese, Chinese and Thai are searched by characters, Vietnamese by exact words.

Names never count. The word lists for clichés, action tells, contrasts and openings are English and only read English. Repeated phrasing, repeated openings and the retold message work in every language, by characters in Japanese and Chinese.

## The reminder

One hidden note for normal replies, swipes, regenerations and continues, at most six lines, each naming the rule of the preset it belongs to. After them comes one more line with every phrase on the player's list that is not ignored. That line goes with every story reply while the phrases are on the list, also when no habit returns: about 50 tokens, and about 6 for each phrase. An entry counts for its meaning, in whatever language it was typed: “smirk” also keeps “ухмылка” out of a Russian story. The page itself has no dictionary, so it only finds an entry in the language it was typed in. No note when nothing returns and the list is empty, for OOC messages, quiet prompts and impersonation, or when the check or the reminder is off. Quotes from replies lose brackets and braces, so no macro gets into the prompt.

"Ignore this" leaves a finding out for this chat only. An ignored phrasing stays ignored when it grows by a few words. The switches and the window carry over to new chats, the ignore list does not.
