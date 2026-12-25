# Radiance Within Holo Alpha 1 integration

Three presets are bundled: Radiance Within Holo Alpha 1 (the default), Radiant Rays V3.4, a lighter preset for weaker models with an engine and writing style of its own, and Radiance Within Holo Alpha 1 Experimental, with the default's engine and a shorter writing style. Import `extension/release/Radiance Within Holo Alpha 1.json`, or one of the other two files beside it, in the SillyTavern Chat Completion preset menu. SillyTavern 1.19.0 selects the imported preset. This is the host's shared preset selection and can remain selected when switching chats. Switch back to the previous preset to end its use. The extension never edits an existing preset or calls the model to test it.

The five originals (two engines, three writing styles) are preserved in `extension/release/sources/`. The generated file is a native Prompt Manager preset. SillyTavern can use it independently of the extension. It inherits the chosen provider, model, context budget and sampling settings. Keep enough context for the release, response, character, lore and history. The context cost depends on the active tokenizer.

| Source | Use in the generated preset |
| --- | --- |
| `p1`, `p3`, `p4`, `p5`, `p6` | Five system prompts in source order before the host context. `p2` is empty. |
| Writing Style text | One complete system prompt after the core. Its authored examples remain part of the text. No demonstration workspace records are read. |
| `think`, `cot` | The engine's `{Thinking}` insertion point receives exactly one copy of `cot` after host history. This setting supplies the author's planning instructions. The provider controls its own reasoning implementation. |
| `dialogueColor` | An optional system prompt after planning, as Megumin places Dialogue Colors. It starts switched off in the fixed preset; the Live frame sends it only while Dialogue Colors is on in Dialogue & Sounds. |
| `formattingRules`, `banlistBuiltIn`, `finalChecks`, `userControl` | Four system prompts in this order after planning. The fixed prose guidance included in `banlistBuiltIn` requires no Banned Phrases system or editable list. |
| `prefill` | The native assistant prefill is explicitly empty, as supplied. |
| `npc_inner_chatter` | Not part of the fixed preset. The extension words its Character thoughts block with it. |
| `id`, `label`, `isCoreClone`, `isV7`, `customToggles` | Export metadata. The extra toggle list is empty. |
| Native dynamic fields | SillyTavern resolves `{{user}}` and `{{char}}`. Native card, persona, World Info, dialogue example and chat-history markers appear once in the order list. Host utility fields retain format variables for character, scenario and personality. |

The release has twelve nonempty fields. Eleven are enabled for normal, continue, swipe and regenerate, and Dialogue Colors joins them when switched on. Quiet, impersonation and unknown generation types omit them. A regular chat message containing an OOC question is an ordinary user turn. The supplied OOC protocol chooses its response mode. The adapter does not classify an OOC marker inside narrative text as a background request.

The optional inspector compares the full resolved text and order at the host's pre-transport settings event. It requires correlation with the native prompt assembly event and reports the latest observed story request for the active chat. It does not call a prompt builder, read a provider response or veto a send. A provider can still transform the request after this event. A low budget can leave the host's assembled prompt incomplete. Completely empty or uncorrelated requests cannot produce a verified delivery receipt.

## Reproduce the checks

```sh
node release-tests/build-preset.mjs
node --test --test-isolation=none release-tests/release.test.mjs
node release-tests/host-source-check.mjs /path/to/trusted/SillyTavern
```

The builder verifies the original SHA-256 values before producing the native derivatives. Use an installed development checkout of SillyTavern for the third command. It executes the checkout's original `PromptManager`, `ChatCompletion`, prompt population and message classes with a fixture persona, token counter and macro resolver. It checks all four story types, three excluded types, seven native context contributions and budget overflow. The report records the version and hashes of the exact host modules. This fixture exercises host source without a browser or model provider.

The original engine mapping follows the pinned Megumin Suite slot registry and its `{Thinking}` substitution. The new preset uses SillyTavern's native order and generation triggers. [Megumin 11.5 slot registry](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/data/slots.js) · [Megumin carrier replacement](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/engine/buildBaseDict.js) · [SillyTavern Prompt Manager](https://docs.sillytavern.app/usage/prompts/prompt-manager/)
