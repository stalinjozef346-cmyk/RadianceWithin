# Radiance Within

A SillyTavern extension that keeps track of a roleplay story in the background: World State, Body State, Building Layout, Bonds, Quests, Inventory, Abilities, Fame & Infamy, Rivals, The Notebook, Planted Seeds, Family Tree, NPC Relationships, Blocks, Dialogue Colors and Writing Check.

It works with any character card or RPG bot. It works on a computer and in the browser of a phone or tablet.

## Install

1. Needs SillyTavern 1.19.0 or newer.
2. Copy this repository's files into `SillyTavern/data/default-user/extensions/RadianceWithin`, so that `RadianceWithin/manifest.json` exists. The `dev` folder is only for development and can be left out.
3. Reload SillyTavern and switch **Radiance Within** on under Extensions. Keep the original Megumin Suite extension switched off while you use it.

## Preset

Three presets come with the extension. Choose one on the workspace's Preset page:

- **Radiance Within Holo Alpha 1**: the default, with the full writing style.
- **Radiant Rays V3.4**: a lighter preset, aimed at weaker LLMs like GLM. About 42,500 tokens instead of 53,800, with an engine, reasoning and writing style of its own.
- **Radiance Within Holo Alpha 1 Experimental**: the default's engine and reasoning with a shorter writing style.

The preset you choose reaches the story through a Chat Completion preset of your own made of [[tags]] (such as Megumin Suite's V11 Universal) or through Radiance Within Live, which you can install from Dev mode. Import your own presets and writing styles in Dev mode; the Preset page then lists them below the built-in ones. A preset brings its own writing style, and you can use another one with it.

## Long chats

When a chat has become long, open Radiance Within, press ••• at the top and choose **Continue in a new chat**. A new chat with the same character opens, with the last replies and everything tracked; the old chat stays as it is. Summaries of the Summaryception extension come along too.

## Update

Replace the files in that folder with the newer ones and reload SillyTavern. Your stories are kept by SillyTavern and the browser, not in this folder. `CHANGELOG.md` lists what changed in each version, and the version number is in `manifest.json`.

## Report a problem

Open an issue with the version, what you did, what you expected, and any red error from the browser console (F12).

## Development

With Node 22 or newer, from the `dev` folder:

```
npm test
```

This copies the extension into `dev/extension` (not tracked by git) and runs every test on that copy. `npm run browser` serves the browser checks and prints the address to open. `dev/docs` describes each system.

## Credit and license

Radiance Within is an independent overhaul based on [Megumin Suite](https://github.com/Arif-salah/Megumin-Suite) by KazumaONIISAN / Arif-salah, whose author has not endorsed it. It is shared under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/): credit is required and commercial use is not allowed. See `NOTICE.md` and `UPSTREAM_LICENSE`. The bundled fonts are under the SIL Open Font License (`ui/fonts/OFL.txt`).
