# Changelog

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
