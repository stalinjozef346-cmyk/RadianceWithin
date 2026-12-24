# Changelog

## 0.4.1 (2026-12-24)

- The docked World State fits themes that stretch the chat across the screen or put the bar at the side. It stands beside the messages, not on the scroll bar, and its header and tabs fit narrow spaces.
- The Close button of the extension has its own colors, so every theme shows it.
- Character State: only the newest bar is open. One you opened while it was the newest closes with the next reply; an older one you open stays open.
- Building Layout: buildings whose name does not say what they are ("Copper Lantern common room") and buildings in a named town or village ("Copper Lantern inn, Royal Capital") get their plan, and so do a tower or stables of a castle, a ship's cabin and the usual rooms of a school. A balcony or trophy room is no longer drawn in the basement.
- The AI is asked to name the room, the floor and the kind of building in the location line.

All tests passed on this version. Two story replies were tried in SillyTavern on the version just before it, not on this one. A re-check is half done and found more problems, which come in a later version: after you edit a page by hand and then swipe or delete the last reply, old injuries, abilities or bond changes can stay and new ones can be missed; some ways of writing bond changes, body values, abilities and quest goals are misread.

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
