# Radiance Within attribution and change notice

Radiance Within is an independent overhaul of selected interface and feature organization from Megumin Suite by KazumaONIISAN / Arif-salah. The upstream reference is commit `215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d`, manifest version 11.5. [Upstream repository](https://github.com/Arif-salah/Megumin-Suite)

Upstream-derived materials retain the supplied attribution and noncommercial license conditions. See `UPSTREAM_LICENSE` and the [CC BY-NC 4.0 license](https://creativecommons.org/licenses/by-nc/4.0/). The original author has not endorsed this overhaul.

The user supplied the banner and the approved sidebar doodle. The extension uses both pictures from the review pack, saved as WebP at their full size, under `ui/assets/`. The About section retains attribution.

The development version has eighteen destinations under three categories and uses workspace schema 3. The Preset page offers two user-supplied presets, each with an engine, reasoning and Writing Style of its own: Holo Spectrum V1.5 (the default) and Radiant Rays V3.4, a lighter one for weaker models. Their texts are included in `release/sources/` as supplied, except that each engine file's label carries the preset's name here, and they are the only engines, writing styles and reasoning. The derived Chat Completion presets and host adapter are separate files. Megumin's writing-style picker and preset options are not part of this extension.
## Changes made on 2026-12-09 (live testing in SillyTavern 1.19)

- **World State pop-up.** The World State button opens a pop-up drawn by Radiance Within. Since this version it shows the workspace's own reply panels (`ui/live-panels.js`), drawn from the chat's tracked state, in the workspace's own colors (`host.css` and the linked panel stylesheets). Its tabs are the blocks of your block stack, in your order: Choices, World State (with the running story clock), Inventory (with Wealth), Quests & Tasks, Body State, Character thoughts, Bonds and custom blocks. The tabbed card still follows the shape of Megumin Suite's block card (`src/blocks/render.js` at the upstream commit above). The window opens larger, keeps the size you leave it at, and has a button to make it large.
- **Reply panels.** Choices, Character thoughts and custom blocks are asked for in each story reply's hidden block (`native-scene.js`) and shown in the pop-up. The Choices and Character thoughts instructions are adapted from Megumin Suite's `CHOICES_RULES` and `CHATTER_RULES` (`src/prompts/v11Rules.js`) and its block templates (`data/blocks.js`). The Character Sheet block was removed; Body State's trackers (Blood, Mana, Stamina and your own) take its place.
- **Carried settings.** A chat that was never saved starts from the settings saved last in any chat (`preferences.js`): blocks, fields, switches, story currencies and Writing Check options. Tracked story data is never carried.
- **Preset check.** Trackers run while a Radiance Within preset is selected by name; an edited copy gets one warning, and a button to restore it, instead of switching every tracker off.
- **Megumin Suite presets.** With a Megumin Suite Chat Completion preset selected (for example Megumin Suite V11 Universal) and Megumin Suite switched off, Radiance Within fills the preset's [[tags]] from the active engine version, as Megumin Suite's prompt step does (`src/engine/injection.js`, `buildBaseDict.js` and `presetSections.js`), and removes the tags it has nothing for (`megumin-preset.js`). The section headers it adds are Megumin Suite's own (`src/prompts/presetFrame.js`).
- **Body State tracking.** Each story reply receives the player's injuries and resources and reports changes in a hidden `<Body_Update>` block (`native-body.js`, `ui/body-tracking.js`). The pop-up's Body State tab draws the Body State page's own view, with its trackers, body map and conditions (`ui/body-state.js`, `ui/body-diagram.js`).
- **Dialogue Colors palette.** With Dialogue Colors on, each story reply is told every speaker's color: the ones chosen on the Dialogue Colors page, then the ones the story chose and reported in a hidden `<Colors_Update>` block (`native-dialogue.js`). The coloring rule itself is the preset's own Dialogue Colors section.
- **Story clock.** A time a reply gives that is earlier than the running clock on the same day keeps the clock running; one hours earlier is taken as the next day (`ui/world-model.js`).
- **Lore.** Abilities and story currency suggestions also read the SillyTavern lorebook entries that apply to the open chat (`native-active-lore.js`). Accepted rivals reach each story reply, and a reply may report what happens with them (`native-rivals.js`, `ui/rivals-tracking.js`).

## Changes made on 2026-12-16 (core scan)

- **Lorebook Context removed.** The page that kept its own copies of lorebooks is gone. SillyTavern keeps activating your lorebooks itself; Abilities and story currencies read the ones that apply to the open chat (`native-active-lore.js`, `ui/story-lore.js`).
- **Imported engines.** An engine that holds `[[aiprompt]]` or V9's word-count tags gets the writing style and Megumin's default counts there (`release/engine-format.js`), as Megumin Suite fills them.
- **One person, one name.** When somebody the story first described gets a name, a reply says so once and World State, Bonds, Dialogue Colors, Quests, Abilities and NPC Relationships use it from then on (`ui/story-names.js`).
- **Branches and checkpoints** keep what was set by hand in the chat they were made from (`chat-branch.js`).
- **Built-in preset (2026-12-23).** Radiance Within Holo Alpha 1 replaces V 3.2.1. The bundled version is in use until another is picked in Dev mode. An engine's own Inner Chatter text (`npc_inner_chatter`) words the Character thoughts block (`ui/reply-panels.js`).
- **Second built-in preset (2026-12-25).** Radiant Rays V3.4 is made from the user's "Radiance Within V 3.2.11" files. Its texts are unchanged; only the label in the engine file is new.
- **Holo Spectrum V1.5 (2027-01-01).** It replaces Radiance Within Holo Alpha 1 and its Experimental version and is the default. It is made from the user's own files; the texts are unchanged, only the label in the engine file is new.
- **Bundled fonts.** DM Sans and Manrope are included under `ui/fonts/` and are licensed under the SIL Open Font License 1.1 (`ui/fonts/OFL.txt`).
- **Body State notices.** The pictures (`ui/assets/body-*.webp`) came with [pull request 7](https://github.com/stalinjozef346-cmyk/RadianceWithin/pull/7) by Innsaute-glitch. They were painted by a script made for them; nothing in them comes from another picture. The strokes of the Stamina and Mana notices (`ui/assets/stamina-smear.webp`, `mana-smear.webp`) have the outline of its `body-ink.webp`; their lungs and crystal were drawn by a script of their own.
- **Story language.** The language and your character's pronouns are set on the Settings page. `story-language.js` sends them in Megumin Suite's own words (`src/engine/buildBaseDict.js`).

## Changes made on 2026-12-24

- **Megumin Suite's saved settings are no longer read.** Following the engine a Megumin Suite profile picks is gone, and with it the bundled copies of Megumin's engines, chain-of-thought texts and add-on texts. Presets made of Megumin Suite's [[tags]] are still filled from the version in use in Dev mode (`megumin-preset.js`).
- **Dev mode** no longer compares two versions line by line.

Megumin Suite's own writing-style picker, reasoning picker, preset options and launcher remain removed.
