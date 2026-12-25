# Changelog

## 0.6.6 (2026-12-25)

- **Join two entries that are one person or one group.** The AI sometimes keeps "The scarred merchant" and "Kadomon" as two people, or "Mansion household" and "Mansion staff" as two groups. Now you can make them one with "Join with…": on a person in Bonds, on a member of the Family Tree, and in the editor of an audience in Fame & Infamy. You pick the other entry and the name to keep, and you see what comes out before anything changes. Both histories come together, and later replies that use either name find the joined entry. The AI reads one entry where it read two. A join cannot be undone.
- Bonds, when joined: whoever you knew first keeps their numbers, what the other entry gained comes on top, and a number you set by hand stands. Family Tree: the ties and details of both are kept, and of two family ties to the same person the older entry's stands. Fame & Infamy: news that had reached both groups counts once.
- The other name is shown under the entry. In the editor you can untick it, and then it no longer leads there.
- **Writing Check: your own list of tired phrases.** Write down a phrase you are tired of, up to 40 of them. The page shows it whenever it comes back, also in another form, such as "her breath hitched" for "breath hitches". The next reply is told to avoid it only when it stood in one of the last three replies, which costs about 20 tokens then and nothing otherwise.
- **NPC Relationships: "Your character does not know after all".** A couple your character had found out about can be made a secret again, and so can a single moment of their story. What happened between the two stays.

All tests passed on this version. It was also tried in SillyTavern with one real story reply: a person joined from two entries in Bonds kept the number set before, got the rest from the reply, and was not listed twice. The phrase list was tried with the same reply: the AI was told to avoid the phrase, and it did not come back. Joining two audiences was tried in SillyTavern without a later reply about them. Joining in the Family Tree and the couple button were tested with written examples and on the sample pages only.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.5 (2026-12-25)

This version went through every system and tried several hundred ways an AI may word its hidden notes. Where a line was lost or misread, the reading was corrected. The instructions to the AI grew by about 40 tokens in all.

- **Abilities:** a use, a reveal or a change is read however the line is put, such as "Shamak used on the thief", "Ability used: Shamak", "Shamak's level is now Adept" or a row of a table. "Seen by: everyone except Otto" leaves out Otto, and so do "Otto (asleep)", "Otto (only suspects)" and "possibly Otto". Two abilities used at once both count. "Otto now knows of Shamak" is no new ability. A cooldown, a range and a duration are all kept, where only the last one was before.
- **Inventory:** "Rope (2 left)" and "Rope (now 4)" set the count and no longer add to it. What stands behind a count is read as a place or a reason. "Spent 2 silver", "10s 3g" and "all silver" are read.
- **World State:** "same as before" and "unchanged" no longer replace what was known. "Quarter to ten", "20 minutes later" and a date with only the weekday are read. Several threads can open or close on one line.
- **Quests:** many more words for a quest's progress are read, also when the status stands behind the title or in brackets. "Unchanged" changes nothing, and a deadline can be lifted.
- **Body State:** a part keeps its level when a line names only its condition. Mana and stamina are read as "spent 20", "40 of 100" or "depleted". Treatment and protective gear you write by hand now reach the story.
- **Bonds:** a second change on one line is no longer lost, and a line said twice counts once.
- **NPC Relationships:** "Not dating yet" no longer makes a couple. New: you can write since when two people are together.
- **Family Tree:** a rumoured or doubtful tie is no longer stored as certain, an age such as "6 (was 5)" is read as 6, and a haircut no longer wipes the rest of somebody's looks.
- **Rivals:** two names in one line are two people. "Envious" or "Unknown" is no longer proposed as a rival, and a rumour of a death does not kill anyone.
- **Fame & Infamy:** "No one yet" no longer becomes a group. "Five hundred gold" is read as 500, and "+50 silver" adds to a bounty and no longer replaces it.
- **Notebook:** a truth told to "everyone present" stays with the people who were there, and a truth told in part stays open. New: you can correct the clues planted for a truth.
- **Planted Seeds:** somebody who "only suspects" does not know yet, and a postponed event is no longer over.
- **Character thoughts, custom blocks, Dialogue Colors, Building Layout, Writing Check:** two thoughts on one line are told apart, tables and "40 → 30" are read in custom blocks, a second speaker on a line keeps their color, "on the road to the inn" draws no building, and more rewordings of a tired phrase are noticed.
- A very long or broken line in a reply can no longer slow the page down.

All tests passed on this version. It was also tried in SillyTavern with one real story reply (Radiance Within V1.0 Alpha): every line of its notes for abilities, body, bonds, fame, colors, thoughts and World State was read, both people who watched a spell were listed as knowing it, and a gardener asleep nearby was not. The replies of three existing chats were read with this version too, and no line was left out. Most of the unusual wordings above were tested with written examples only, because an AI rarely writes them.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.4 (2026-12-25)

- **Continue in a new chat.** When a chat has become long, open Radiance Within, press ••• at the top and choose "Continue in a new chat". A new chat with the same character opens without its greeting, and your story goes on there. Everything tracked comes along: time and place, people, bonds, quests, items, body, abilities, fame, family, rivals, seeds, notebook and colors. You choose how many of the last replies to take. The old chat stays as it is. It works in chats with one character, not in group chats.
- With the Summaryception extension, its summaries come along into the new chat too, and so does every reply that is in no summary yet.
- **Abilities: everyone who sees an ability used now knows of it.** The AI was asked for one name only, so with two people watching, one could stay unaware. Now it goes through everyone in the scene and names each who noticed. The extension also reads more ways of writing it, such as "Seen by: Mira, Tomas", "Mira; Tomas" or "everyone present". Before, some of these lost a name or everybody.
- Abilities: "Awareness unconfirmed", "not yet revealed" or "Ram (unaware)" no longer count as somebody who knows.
- Abilities: you can edit when an ability was last used. Press Edit on the ability and write the story time under "Last used", or leave it empty if it was not used yet.
- With Summaryception, a switch on the Settings page keeps the tracker notes, such as Notebook secrets, out of the text it summarises. It is on by default and works as a rule in SillyTavern's Regex list. It matters most when Summaryception uses a connection of its own, and it makes each summary cheaper.

All tests passed on this version. "Continue in a new chat" was tried in SillyTavern with a chat of 59 messages and one Summaryception summary: the summary, the 25 replies in no summary and the records arrived, and the AI received them with the next message. In a simulated chat, the AI was told the same in the new chat as in the old one, system by system. The Abilities change was tried with one real story reply, a spell cast in front of three people: all three were listed as knowing it. The new "Seen by" part of a later use, people who were asleep or away, and the editing of "Last used" were tested with written examples only. The Summaryception switch was tried with one real summary: none of the notes were in it.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.3 (2026-12-25)

- A new preset comes with the extension: **Radiant Rays V3.4**. It is a lighter version, aimed at weaker LLMs like GLM, with about 42,500 tokens instead of 53,800. Choose it on the Preset page of Radiance Within with "Use this preset". Radiance Within Holo Alpha 1 is still the preset you start with, and nothing changes until you pick another one.
- If the files of one of the other presets are missing or damaged, only that preset is left out, and Dev mode names it. Before, none of them loaded.
- When SillyTavern's server is not running, the Radiance Within window no longer opens empty with a Close button that does nothing. It says that it could not load, and it closes.

All tests passed on this version. Radiant Rays V3.4 was tried in SillyTavern with one real story reply, the first of a new chat: the AI received the whole preset, and World State, abilities, seeds, a character's thought and the dialogue color were recorded. That reply came from a strong model. The preset has not been tried with GLM or another weaker model here, so reports about it are welcome. The window that could not load was tested with a simulated page only.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.2 (2026-12-25)

- Character State can now stand in the World State window. On the Settings page or the Blocks page of Radiance Within, choose "Under each reply" (as before) or "In the World State window", where it is a tab of its own with the thoughts and bonds of the newest reply. Both cost the same tokens: the bar is drawn by the extension, and the AI writes the thoughts and bonds either way. To save tokens, switch off the parts you do not use, such as Character thoughts or Bonds.
- The date shows the weekday beside the day, such as "Monday - 2". A date without a weekday gets the right one from the calendar, and the AI is told it. In a calendar the story made up, the AI is asked for the weekday when it is not known. Monday to Sunday are then counted on by the extension; names of the story's own, such as "Thornsday", come from the AI each time.
- Character thoughts are private: characters no longer answer each other's thoughts, and each thought is meant to differ from what the character shows. This settles a conflict with the preset.

All tests passed on this version. It was also tried in SillyTavern with one real story reply (Radiance Within V1.0 Alpha): with Character State in the World State window, the tab showed the thought and the bonds of the new reply and no bar stood under the replies; the AI wrote the new date with its weekday, and the window showed "Wednesday - 3". That reply had one thought only, so thoughts of several characters in one scene, and calendars the story made up, were tested with written examples only.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.1 (2026-12-25)

- Bonds no longer fills up with people you only passed by. Somebody met in one or two replies, such as a shopkeeper you never visit again, is set aside after 30 messages without them: they leave the list and the AI is no longer told about them. Nothing is deleted. If you meet them again, they come back with their old numbers. Whoever gave you a quest that is still open, had a turning point with you or was edited by hand always stays. The AI is also told to give first numbers only to somebody who has a part in the story.
- After an edit by hand, a swiped or deleted reply now takes its changes with it in the Notebook, the Family Tree and NPC Relationships as well.
- People first known by a description, such as "the scarred merchant", keep their history once the story tells their name, now also in Rivals, the Family Tree and the Notebook. "Eris" and "Eris Boreas Greyrat" are one person in the World State and in Abilities.
- World State: an edit by hand no longer makes everybody follow you to the next place. "A few minutes later" or "the same day" no longer replaces the date, and "the next day" moves it on by one. Details of a person written in one line are all read.
- Quests: "Status: Completed" now closes a quest. A list that was full (80 entries) took nothing new; now the story's oldest finished entry makes room. The Notebook does the same at 100 truths.
- Planted Seeds: an event that ended is recognized when the AI writes it in words instead of its number, and a seed written again no longer becomes a second one.
- Fame: numbered lists are read, a bounty can be posted again after it was paid, and a price on somebody else no longer counts as one on you.
- Abilities: learning somebody's name no longer keeps the AI from being asked for the abilities you already have.
- The instructions for the AI were read as a whole, and eight rules that worked against each other were settled, for example twelve systems that each asked for a hidden comment of their own while the preset asks for one. They are also a little shorter.
- Building Layout: a shed, hut or boathouse is recognized as a building and drawn as one room with a door to the open, and "inside the tavern, courtyard" is inside. Before, such a place could show as "Outdoors".
- An update is no longer lost when the AI gives it the name of the record it was shown, now for all lists except World State and Body State.

All tests passed on this version. It was also tried with three real story replies in SillyTavern (Radiance Within V1.0 Alpha): a candle seller who was visited twice got no bond at all, a shed keeper who made a deal with the player got first numbers, and the quest, an injury and its treatment, a trade and the change of day were recorded correctly. Setting people aside after 30 messages, full lists and most of the repairs above were tested with written examples only.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.0 (2026-12-25)

- Bonds has a new part, Standing: where you stand with each character all in all, on a slider from -100 (red) to 100 (blue) beside their name in the Character State bar. Every 25 points bring a new title: Nemesis, Hateful, Distrusted, Disliked, Stranger, Familiar, Acquaintance, Trusted, Devoted. The story weighs the trackers, what happened between you, how you treated them and theirs, and how you met.
- Standing moves slowly on purpose. One reply moves it by 3 points at most, and about ten replies together raise it by 8 or lower it by 12 at most. A great deed, such as saving a life, adds up to 25. Serious harm costs 20 to 30 at once, and something that cannot be forgiven, such as killing a loved one, costs two titles. From 50 up, a rise counts for less.
- On the Bonds page you can switch Standing off, give the nine titles names of your own, and set anybody's Standing by hand. In a chat you already have, it says "Not set" until the next reply gives each character a first number.
- Character thoughts, bonds and the people in the World State now have the color of each character's dialogue, fainter in Bonds. Somebody without a color looks as before, and so does everybody while Dialogue Colors is off.
- Bonds shows at most five trackers to a line, and the names of trackers no longer break in the middle.

All tests passed on this version. Colors and Standing were tried with a real story in SillyTavern: after one reply, a man who was given a jacket stood at +3 and a merchant who was insulted at -3. Great deeds, serious harm and what cannot be forgiven were tested with written examples only.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.5.2 (2026-12-24)

- Story language: a new choice, "Neutral (mixed languages)". The narration follows the language you write in, and in dialogue each character speaks the language they really would, in its own script. You can write in English while a Russian character answers in Russian. Characters understand only the languages they know, and nothing is translated unless somebody in the scene does so or you ask for it. Trackers and character thoughts stay in the language of the narration. English is still the setting you start with.
- Family Tree, NPC Relationships and Fame: an update is no longer lost when the AI gives it the name of the record it was shown (seen with Gemini).

All tests passed on this version. The neutral choice was tried with one real story reply in SillyTavern: a Russian fisherman answered in Russian to a message in English, the merchant beside him spoke English and understood nothing, and the trackers were read. The second point was found in that reply and tested with written examples only.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.5.1 (2026-12-24)

- World State, who is in the scene: people no longer follow you from room to room for the rest of the story. Before, only a line saying that they left took them out, so dozens of characters could end up in one bedroom. Now whoever the reply does not speak of stays behind when the story moves to another place, comes back when the story returns there and names them, and is gone when no reply speaks of them for 16 messages.
- Chats begun with Megumin Suite: its list of who is in the scene is read, and so are its older one-line forms. This was most likely the cause of the crowded rooms people reported.
- A position belongs to its place: "seated at the tavern table" no longer stays on record when you are out in the street.
- Building Layout, people: the marker stands where the text says, for example behind the counter, across the table, on the bed beside someone, in the corner or in the kitchen doorway. Somebody who is in another room is drawn there, or listed under "Not in this room". Similar names such as "Tomas" and "Tomas Hale" get clear markers. Room and furniture words are read in about a dozen languages.
- Building Layout, rooms: a closet is small, inn rooms and attic bedrooms have a bed, a new door never stands behind furniture, "burnt kitchen" is the kitchen you know, and the ground floor is called the ground floor.
- World State window: a faint, thin frame around each detail of a person, each thread, each part of an ability and what you wear, so the text no longer runs together.
- World State: names are found in the text in more languages and endings, "remember" is not taken for Rem, a list of threads becomes several threads and "Threads: none" is no thread.

All tests passed on this version, among them whole stories read twice in two ways and plans with 1 to 20 people. One real story reply was tried on it in SillyTavern: two people stayed upstairs, and you and the cook stood on opposite sides of the kitchen table. The Megumin Suite part was tested with written examples of its replies, not with a real old chat. Known smaller problems: somebody who stepped away and is only mentioned stays away until the AI writes a line for them; with 20 people in a very small room some are only listed beside the plan; an unsaved plan may change once with this version (a narrower closet, a bar further from the wall).

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.5.0 (2026-12-24)

- Bonds: the three packs are gone. You add and remove trackers yourself, one at a time, and adding one never removes another. Each has a field, a type and a max.
- Bonds: the AI is told what every tracker measures. About 90 feelings are known by name ("Jealousy", "Grudge", "Loyalty"); for a name of your own that is not clear, you write in one line what it measures. A name that is no feeling, such as "Green", is pointed out.
- Bonds: "Pace" is gone. All trackers move by the same rule and only by what happens in the story.
- Bonds: "Start" is gone. Each character starts at their own numbers, which the AI gives with a reason when they first meet you. Chats begun before this version keep the numbers they have.
- Bonds: the page opens without an active chat, so you can set your trackers first.
- Bonds: renaming a tracker or a person, or changing Max, no longer upsets the numbers when you swipe or delete a reply. "Lena Hale" and "Hale's father" are not taken for "Hale". Tracker names in every script work.
- Character State: changing Bonds by hand no longer changes the bars under older replies, and thoughts keep their owner's name.

All tests passed on this version. One real story reply was tried on it in SillyTavern with two new characters: both got their own first numbers with reasons, and the bar showed them rightly. Known smaller problems: when all chats share their settings, a changed Max does not rescale the numbers in other chats; feelings named in other languages than English need the line that says what they measure; after you delete several replies at once following a change by hand, only the newest one's changes are taken back.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.4.2 (2026-12-24)

- After you change something on a page yourself, swiping, regenerating or deleting the last reply takes back what that reply had changed, and the new reply counts. Your own change stays. This goes for Body State, Abilities, Bonds, Quests, Fame, Rivals and Planted Seeds. Before, old wounds and bond changes stayed and new ones were missed.
- Bonds: "Trust: 2" without a plus is a change, not the new total, and "0 (no change)" changes nothing. More ways to write a change are read, and one line can name several people. "Kadomon" and "Kadomon the fruit vendor" are one person. Changing the pace or renaming a field no longer changes numbers you already have.
- Body State: "no longer bleeding", "light → severe" and "nearly healed" are read correctly, and so are blood, mana and stamina lines with percent signs, units, arrows or remarks.
- Abilities: names with ":" or " - " stay whole, "Known to: no one" stays a secret, a lost ability is only sealed when the story says it is for now, and one learned again can be used again.
- Quests: a goal is no longer done at its first partial count, "(Part 1)" and "(Part 2)" are two quests, an offer made again after you turned it down appears, and "at noon" is 12:00.
- Character State: the open bar no longer pushes the reply's text out of view, and it shows bond changes of people who left the scene.

All tests passed on this version. One real story reply was tried on it in SillyTavern, and every tracker was right. Fame and Infamy, Rivals, NPC Relationships, Family Tree, Notebook and Planted Seeds have not been checked again one by one since 0.4.0. Known smaller problems: after you delete several replies at once, only the newest one's changes are taken back; armour and treatment notes typed on the Body State page are not sent to the AI; a branch made from before your last page edit can miss entries you made yourself.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.4.1 (2026-12-24)

- The docked World State fits themes that stretch the chat across the screen or put the bar at the side. It stands beside the messages, not on the scroll bar, and its header and tabs fit narrow spaces.
- The Close button of the extension has its own colors, so every theme shows it.
- Character State: only the newest bar is open. One you opened while it was the newest closes with the next reply; an older one you open stays open.
- Building Layout: buildings whose name does not say what they are ("Copper Lantern common room") and buildings in a named town or village ("Copper Lantern inn, Royal Capital") get their plan, and so do a tower or stables of a castle, a ship's cabin and the usual rooms of a school. A balcony or trophy room is no longer drawn in the basement.
- The AI is asked to name the room, the floor and the kind of building in the location line.

All tests passed on this version. Two story replies were tried in SillyTavern on the version just before it, not on this one. The problems a later check found are fixed in 0.4.2.

## 0.4.0 (2026-12-24)

- Character State: a bar at the end of every reply shows what the people in it thought and, under that, their bonds with you. A click opens or closes it. The newest is open, older ones are closed. Bonds and Character thoughts left the World State window, so nothing is shown twice.
- World State can stay open beside the chat: "Open in the Background YES/NO" on the World State page, with a size from 60 to 140 percent and a side. It is locked in place in the free space next to the chat, never covers it, and is brought up to date when a reply starts and when it ends. With too little space it becomes a small tab at the edge.
- Replies no longer go out without their tracker instructions when another extension generates something at the same moment.
- Switching off "Use the same settings with every bot and chat" gives each chat its own settings back. Exports contain what the story has tracked. Currencies no longer spread to other bots' chats.
- Long chats are much faster: the first reply in a chat of 2000 messages waits about 0.7 seconds instead of 6.
- Reading replies: scenes with many people, money in languages that change word endings, names in brackets, full-width signs, similar quest titles, bond changes marked major, body resources in any script and ages in every listed language.
- Quest deadlines count down with the story's clock.
- Messages of the extension show above open dialogs, every editor asks before it drops what you typed, and several small layout faults are gone.
- Right-to-left languages are laid out correctly.

All tests passed on this version.

## 0.3.0 (2026-12-24)

- Every system has one switch, "[System name] Toggle ON/OFF", at the top of its page and in a Systems list in Settings. Building Layout can be switched off now. While a system is off, nothing about it is sent to the AI or read from replies, and its tab leaves the World State window.
- Story language and your character's pronouns can be set in Settings. 29 languages are listed and any other can be typed.
- The World State, Inventory and Body State pages look like the World State window and show the same data.
- Story currencies moved from Settings to the Inventory page.
- Dev mode no longer has "What changed", "How a version is read" or the option to follow Megumin Suite. The Preset page has "Writing styles" and less text.
- "Megumin HUD" in the built-in preset is now "Radiance HUD". Nothing else in its text changed.
- World State: swiping or deleting a reply after your own edit takes back its time and items; dates in other languages and invented calendars are understood; several names on one line, a renamed persona and more ways to write money are read; the clock keeps the last time a reply gives.
- Body State: a fully healed injury leaves the history on the page too.

All tests passed on this version. It has not been tried with a live story yet. A re-check found further problems, which are being fixed next: other extensions generating at the same moment can make a reply go out without tracker instructions, switching off "Use the same settings with every bot and chat" does not give every chat its own settings back, and very long chats are slow on the first reply.

## 0.2.0 (2026-12-23)

- The extension opens without a chat. Pages that belong to a story show only their settings until a chat is open.
- Settings has a new switch, "Use the same settings with every bot and chat". It is off by default. What a story has tracked, its character colors and its currencies stay with each chat.
- With the switch off, opening an old chat no longer changes the settings that new chats start with, unless a setting is changed there.
- The Preset page showed the text `${selection}` instead of the preset's name when a fixed preset was selected.
- The notice about a different or edited Radiance Within preset names the current version.

All tests passed on this version, including the new preset from 0.1.0. It has not been tried in a live SillyTavern yet.

## 0.1.0 (2026-12-23)

First version kept on GitHub.

- All systems track the story in the background: World State, Body State, Building Layout, Bonds, Quests, Inventory, Abilities, Fame & Infamy, Rivals, The Notebook, Planted Seeds, Family Tree, NPC Relationships, Blocks, Dialogue Colors and Writing Check.
- The built-in preset is Radiance Within Holo Alpha 1. A second version with a shorter writing style, Radiance Within Holo Alpha 1 Experimental, can be chosen on the Preset page. They replace V 3.2.1.
- The built-in preset is used by default. Following the engine picked in Megumin Suite is now a choice in Dev mode; your pronouns and language from Megumin still reach a Megumin preset.
- Character thoughts are asked for in the preset's own words.
- One person keeps one name across every system once the story names them.
- Branches and checkpoints keep what was set by hand in the chat they came from.
- Lorebook Context, the response preview and the Choices block were removed.

The tests passed before the new preset was built in. They have not been run since.

`NOTICE.md` lists the changes made to the parts that come from Megumin Suite.
