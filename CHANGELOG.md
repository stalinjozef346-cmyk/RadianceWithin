# Changelog

## 0.9.3 (2027-01-01)

A new default preset: **Holo Spectrum V1.5**, with an engine, reasoning and writing style of its own. It is about 3,900 tokens smaller than the one before it.

- **Two presets come with the extension now:** Holo Spectrum V1.5 and Radiant Rays V3.4. Radiance Within Holo Alpha 1 and its Experimental version are gone.
- **If you used one of those two,** you get Holo Spectrum V1.5 without doing anything. The same goes for their writing styles. Presets and styles you imported yourself stay as they are.
- **If you imported one of them as a fixed preset** in SillyTavern's own menu, it stays there and the trackers keep running with it. To change, choose Holo Spectrum V1.5 on the Preset page and use Radiance Within Live, or import its file.
- **Thoughts inside the story** are written in the story's language. The line that keeps all trackers in English could be read as if it meant them too. The Character thoughts panel stays in English like every other tracker.

Five old files can be deleted from the extension's folder if you copy new versions over it: every file in `release` and `release/sources` whose name begins with "Radiance Within Holo Alpha 1". Leaving them does no harm.

Checked with 1,422 automated tests and 76 checks in a browser. In a running SillyTavern, one reply in English and one in Russian were written with Holo Spectrum V1.5. Each part of the preset was in the request once, and the hidden updates came back complete, in English and in one block.

## 0.9.2 (2027-01-01)

Writing Check: type a tired phrase once, and it is banned in every language.

- **Banned by meaning.** The AI is now told to leave out each phrase on your list, its other forms and its translations. “smirk” on the list also keeps “ухмылка” out of a Russian story, so an English list is enough. The line costs about 50 tokens plus about 6 for each phrase.
- **What the page shows:** it has no dictionary, so it points out a phrase that slipped through only in the language you typed it in.

Checked with 1,422 automated tests and 76 checks in a browser. In a running SillyTavern with English phrases on the list, a Russian reply used the translations of five of them without the list, and two Russian replies with the list used none. In Polish it was five without the list and none with it, in one reply each. Other languages were not tried with a live model.

## 0.9.1 (2027-01-01)

Writing Check: the phrases you are tired of stay away, in every language.

- **Your list goes with every reply.** A phrase used to be named to the AI only for three replies after it came back, and then it was free again. Now every story reply is told to leave out all phrases on your list, in every form and language, in narration and in dialogue. That costs about 45 tokens plus about 6 for each phrase; the page shows the number. An empty list costs nothing.
- **Other languages.** The page looked for the exact words, so a changed ending hid a phrase in most languages. It now knows word forms, a different word order and a word in between, in Russian, Ukrainian, Polish, German, French, Spanish and many more, and it searches Japanese, Chinese and Thai without spaces.
- **Nothing skipped.** The first story message after an out-of-character exchange now gets its reminder. Replies to a message with an OOC note beside story text are read. Short replies are read for your own phrases. Generated pictures and system lines no longer count as replies. Russian dialogue with a dash inside it is told apart from narration.
- **The page:** "In the reminder" stands only on what the AI is really told, and a note says when your list does not reach other chats because settings are not shared.

**English only, as before:** the built-in lists of clichés, gestures and sentence openings. In other languages the check finds your own phrases, repeated phrasings, repeated openings and your message told back to you.

Checked with 1,422 automated tests, 18 of them new, and 76 checks in a browser. On 1,323 test lines in 26 languages, 579 of 664 changed forms of a phrase were found (91 before), in Russian 107 of 107, with 11 false alarms in 659 lines. The word rules were tuned on the same lines, so other texts may do a little worse. In a running SillyTavern, two replies in English and two in Russian were written with five phrases on the list each: none of them came back. Other languages were not tried with a live model.

## 0.9.0 (2026-12-31)

Radiance Within works on phones and tablets. Nothing is left out there, and on a computer it looks and works as before.

- **World State pop-up:** it fills the screen of a phone, upright and on its side. It used to be wider than a small phone, with its right side cut off. The tabs slide sideways under a finger, and the phone's back gesture closes it where the browser supports that.
- **Beside the message box:** the Quick access menu opened above the edge of a phone's screen, where nobody could see it. It now opens above its button and scrolls when the phone lies on its side. The four buttons there leave more room to write.
- **Pages and pop-ups:** all 18 pages and all dialogs fit screens down to 320 pixels wide. Inventory names, the Arc and Scene phases, Atmosphere, Dev mode, Writing Check, Rivals and Fame & Infamy no longer squeeze their text into thin columns.
- **Menu:** choosing a category keeps the menu open, so a page can be chosen from it. It used to close first.
- **Building Layout:** people and furniture can be moved with a finger. Their size and rotation are set in the fields of the piece.
- **Notices:** Fame, Infamy, Rival and Standing notices use the width of the phone and are much shorter. Their ornaments moved to the corners.
- **Character State bar:** "In this scene" and "All characters" stand in one line.
- **Fingers:** small buttons take taps from a little around them. Short messages of the workspace appear at the top and no longer cover the buttons of a dialog.

**Not on a phone:** "Open in the Background" needs room beside the chat, so it shows only on wider screens.

Checked with 1,404 automated tests, four of them new, and 76 checks in a browser, one of them new, which goes through every page at 320 pixels. Every page, dialog, pop-up tab and notice was looked at in Chrome set to the size and touch of a phone, at 320, 360, 390 and 412 pixels upright and on its side, and on a tablet. In a running SillyTavern set to a phone's size, all pages, the pop-up, the menu and one fresh reply were tried. Not tested on a real phone, nor in Safari on an iPhone.

## 0.8.1 (2026-12-31)

The roleplay comes first. Players reported that the date, the time and the season in the World State did not match their story.

- **Date, season and time in every reply.** The AI was asked for a date only when a new day began and for a season only when it turned, so a wrong one stayed. Now every reply says all three as the story stands, and where your message or the story names another day, month, year, season or time than the record, the story's counts.
- **What you see counts.** Many characters write the date, the time or the season at the top or the end of their reply. Where that disagrees with the hidden update of the same reply, the visible one is taken, without setting anything up. It also counts when a reply forgot its hidden update or was cut off before the end of it. Notices, letters and dialogue are left alone.
- **One rule for every system.** Bonds, Quests, Family Tree, Abilities, Rooms, Notebook and all others are now sent as a memory of the chat: where one disagrees with what the chat has shown, the chat is right and the record is corrected. Only World State and Body State said so before, and the Family Tree, Abilities, Rooms and Notebook told the AI to hold on to the record.
- **What you set by hand holds.** After you change the World State yourself, the next reply is told that it is newer than the chat.

Also repaired:

- An earlier time was ignored: with 14:00 on record, a reply that said noon left it at 14:00.
- "Two weeks later", "three months later" and "a year later" were stored as the date itself, and "+3 days" was lost.
- "24 April" after "1 May, Year 417" lost its weekday and its year, and so did a date in another month.
- Day, month and year on lines of their own became "Day 3", and "Year: 420" alone was lost.
- A reply that went past midnight but repeated the old date stayed on that day.

**Tokens:** about 170 more go out with each reply, and the reply writes two or three short lines more.

Checked with 1,400 automated tests, 6 of them new, 75 checks of the pages in a browser, five long chats that read the same as before wherever their dates were right, and four fresh replies by GPT 6.3 Astra in a running SillyTavern: nine in the morning where the record said 15:26, three months from summer to the first frost, another day, year and time named by the player, and a night's sleep with an item the story had given away long ago. All four ended with the right date, time and season, and the item left the Inventory. Other models and group chats were not tried live.

## 0.8.0 (2026-12-31)

The Family Tree follows how its people change, and handles death and divorce properly.

- **Cards in sections.** A character made in your story has Name, Physical traits, Appearance, Attire, Age, Biography, Occupation and Alignment in the family, each with fields of its own such as height, build, hair and eyes. Species, scent, voice, skills and the fields you added yourself are under "More details". Characters from a card or the lorebook have no card here, as before, and pets keep their small one.
- **Background changes.** Growing taller, a new tattoo, a learned skill, new work: the reply reports what lasts, also when it happened off screen. The card is updated right away, "160 cm" becomes "170 cm", and a new tattoo or skill joins what is there without removing anything you wrote. Every change is kept in a closed, read-only list on the card with its story date, the value before and after. Characters from a card or the lorebook are never tracked.
- **Once a story month** the next reply is asked what changed for the characters made in your story, and told how long it has been. If the date in the story does not move, nothing is asked.
- **Whom they like the most.** Pick a relative and a short reason. The story may change it, and the list shows when.
- **Death.** The tree and the card say "Deceased", and nothing more is tracked for them. When, how and the last words are filled in by the story, and you can edit them.
- **Divorce.** A divorced spouse is marked as such and moves to the edge of the tree together with their relatives, who are no longer your in-laws. Shared children stay connected to both of you, and the log keeps the day and the reason.
- **From the lorebook or made in this story.** You can switch a character between the two in the editor. Before the details of a card are lost, it asks.
- **Tokens.** Full cards go along only for people who are in the scene. For everyone else it is the name, the tie, the age and the species.

Also repaired:

- "10 cm taller" replaced a height of 160 cm, and "+10 cm" was ignored.
- A new tattoo or skill replaced everything that was written there before, or was lost when the reply named it in a field of its own.
- A child born in the story could end up as a character from the lorebook, without any details.
- "Killed" was not read as a death, and a dead person had only a faint sign beside the name.
- A divorced wife stayed beside you as "Former wife" with all of her relatives as your in-laws, and "Status: divorced" was lost.
- A half-sister was shown as "Sibling".
- Growth told among the looks ("tall, two inches taller than last year") now reaches the height. "10 cm taller than Marta" is a comparison and changes nothing.
- A biography no longer repeats what it says already, and a line such as "married two years ago" is brought up to date where it stands.

Checked with 1,394 automated tests, 23 of them new, 75 checks of the pages in a browser, and eight fresh replies by GPT 6.3 Astra in a running SillyTavern, one story over several years: a wife, a daughter and in-laws, fourteen months in which the AI noted birthdays, growth and new skills by itself, a tattoo, a learned craft, a death with its last words, a divorce, an adoption by characters from the lorebook, a height typed in by hand that grew by 10 cm, and the monthly question. Other models, pets, moving a character between "from the lorebook" and "made in this story", and group chats were not tried live this time.

## 0.7.1 (2026-12-31)

Stamina and Mana have notices of their own, the second half of the Body State notices.

- **Three stages.** A notice comes under the reply in which Stamina or Mana falls to 60%, 30% or 10%, and one more when it is full again at 100%. Each says in one line how it feels, and how much is left. Nothing comes on the way there, or as the meter moves about within a stage.
- **No repeats over nothing.** A meter that wavers around one of these lines, such as 58%, 62%, 58%, tells you once. After it was clear of the line by 10 points or more, falling below it again is told again. A fall through several stages at once tells the gravest.
- **Stamina breathes.** A light runs along your breaths, and a pair of lungs fills and empties with it: heavy breaths first, then hurried ones, and short gasps at the end.
- **Mana drains.** Strands of light run out of a crystal and fade away, slower and thinner with each stage. The crystal cracks, and in the last stage it is about to shatter. At 100% the light flows back into it.
- **Dimmer with each stage**, and brightest at 100%.
- They stand below the notice about a wound and above all others. The switch "Body State notices" turns them off as well, and so does switching off Body State or its tracking.
- **Tokens.** None. The notices are read from the amounts that replies report anyway. A resource you renamed to something else, such as Chakra, has no notices.

Also repaired: in a room upstairs, "a door to the upstairs hallway" gave the building one more floor on the plan.

Checked with 1,446 automated tests, 10 of them new, and three fresh replies by GPT 6.3 Astra in a running SillyTavern: a morning of sprints brought Stamina to 45%, casting to exhaustion brought both meters down to 5% and 3% in one reply, and a night of sleep filled them again. Each had the notices it should have. Stage 2 and narrow windows were only looked at outside SillyTavern. Other models and group chats were not tried live.

## 0.7.0 (2026-12-31)

The Building Layout is overhauled. Every room gets its own size, shape, furniture and story, taken from the roleplay, and keeps up with it.

- **The AI describes each room once, inside its reply.** When the scene enters a room that is not on record, the reply carries a few hidden lines: size in meters, shape, floor, doors, windows, furniture and props with their places, one line on what makes the room itself, and its state now. It goes through the story, the character card and the lore first, and invents only what they leave open. No extra requests are made.
- **The plan follows the story.** A chair is moved, a vase is broken, somebody leaves a cloak on the bed: the reply says so in a line, and the plan changes. What an NPC brought along leaves with them, unless they leave it behind.
- **The AI knows the room.** Each reply is shown the room the scene is in, so the story keeps to it. Rooms you speak of in your message are shown too.
- **Floor plans that suit the building.** Not every building is one straight hallway with rooms on both sides. Hallways turn a corner, branch or zigzag, mansions have wings, castles and monasteries can go around a courtyard, and in a small home the rooms open into each other. Barracks, prisons and the guest floors of an inn stay straight. When the story describes the hallway ("an L-shaped corridor"), that comes first. A building keeps its plan while you explore it.
- **No more stairs in one-floor houses.** Every house used to get a second floor, and a bedroom was put up there. Now a building has the floors the story gives it: a room upstairs, a staircase, "a two-story house". Only castles, mansions, towers, hotels and townhouses start with upper floors, and an inn once the story is in a guest room. A basement is never guessed.
- **Room shapes.** L, U, T, cross, zigzag, triangle, round, with an alcove, a bay or cut corners. The story decides: a room it calls circular is a circle. Everything else is a plain rectangle, unless the room's name or its building says otherwise, such as the rooms of a tower. You can pick the shape in the room editor as well.
- **Secret rooms.** Nothing on the plan gives one away. When your character finds it, it appears behind the room it is entered from, through a door marked as secret.
- **Rooms that look lived in.** Pictures, tapestries and lamps hang on the walls, plants and shelves stand in corners, small things lie on tables, and all of it suits the kind of room. Every piece keeps a clear way of about a meter to the door and to whatever is used there: nothing blocks a bath, a bed or a bookcase, and nothing stands about in the middle.
- **People have room.** Everybody sits on a seat of their own while one is free, at the side of the table the story names, sofas and armchairs have a backrest, and a small arrow shows which way each person faces. Nobody stands in furniture or in a wall.
- **The ground around the building.** "Whole building" shows about 25 meters of ground on every side, laid out the way real places are: the road and the way to the door in front, a side for work with stable, sheds and carts, a side for gardens, every outbuilding on a path and in line with the house, trees as avenues, orchards, groves or woods, flowers in beds. Only this building stands there whole, with what belongs to it: of the houses next door you see at most the part at the edge of the map. The AI describes it once per building, from the story and the lore. Until then it is a guess from the kind of building. A scene in a yard or a garden is shown there. What lies farther off than the map reaches is left out.
- **The building from outside** is one body under one roof, with straight walls, open courtyards, and floors that stand on each other. A roof the story calls thatched, tiled or shingled looks like it.
- **Pins for what matters.** Up to four things you can see and could use in this very scene, such as a key, a letter or a sword, get a needle with their name on the plan. Lamps and flower pots do not.
- **The AI thinks before it draws.** It is told to reason out a new room, everyone's position and the ground outside before it writes the lines. A model that does not reason, or has it switched off, still gets the rules.
- **87 pieces of furniture and props** instead of 22, from wardrobes, fireplaces and four-poster beds to cauldrons, pianos and birdcages. Anything else is a small marker with its name.
- **True sizes.** Rooms are measured in meters and no longer cramped. A person's circle is about half a meter wide.
- **People close together** are drawn as one shape: two as (oo), three or more as (ooo). The AI is told who they are.
- **Your room first.** The plan opens on the room you are in, large. "Whole building" shows the rest. This works in the World State window too, with the room's story and its state below the plan.
- **Rooms nobody has described yet** no longer look alike. Each gets a size and furniture of its own that stay the same, until the story tells more.
- **Your saved plans.** Older plans get the new detail when the story is in a room again. Furniture, rooms and doors you changed or removed by hand stay as you left them. A plan you changed that still has a floor the story never mentioned offers to be redrawn without it.
- **Continue in a new chat** takes the rooms along.
- **Tokens.** About 600 tokens for the instruction, plus the current room: 200 for a plain one, up to 400 for one full of things. Describing a new room takes a reply 300 to 500 tokens more, once, and a later change 20 to 150. The ground outside is asked for once per building: about 220 tokens in that instruction and 300 to 500 in that reply. The Building Layout asks for nothing while it is switched off, or while the World State or its Location is off.
- Also repaired: a door that leads to the street is the front door on the plan too, somebody at the kitchen door stands at that door wherever the hallway turns, a hot spring, a galley or a scriptorium counts as a room of its building, "by the front door" means the way out, and people sit in the chair their position names.

Checked with 1,436 automated tests, 82 of them new, 504 random buildings in which every room can be reached, 480 random grounds in which no building, garden or road lies on another, and 15 fresh replies by GPT 6.3 Astra in a running SillyTavern. In one story they led through a mansion: a study, a kitchen and a guest room, then back to the study, where a guest left with her sword, a tea service was knocked over and carried out, and a bag was left on the desk. In the other they led through a village: a living room, the garden behind the house, a kitchen, the yard of a smithy and the front garden of an old farmhouse. The model wrote the lines as asked. What the plan first got wrong with them, such as chairs at the wrong side of a table, is repaired and was looked at again. Other models were not tried live, and neither were group chats. A model that leaves the lines out still gets a plan, guessed from the kind of room and building.

## 0.6.25 (2026-12-30)

The story language is for the roleplay only. Every tracker is written in English, whatever language you play in.

- **All trackers in English.** World State, Inventory, Bonds, Abilities, Quests, Body State, Family Tree, Fame & Infamy, Rivals, NPC Relationships, the Notebook, Planted Seeds, Character thoughts and your own blocks. Until now a story in Russian, for example, also filled the trackers with Russian text. Narration, dialogue and the lines inside the story keep the language you chose.
  - This also holds with "Neutral (mixed languages)", and when the setting is English and you write in another language yourself.
  - New names get their usual English spelling, such as Medea.
- **Older chats turn English as you play on.** What was saved in another alphabet is asked for once more, in English: names of people, abilities, season, weather, places, outfits and open threads. An ability in a language with our letters, such as Polish or Spanish, is recognized too. Everything else is written in English the next time it changes. Names of things you already carry, buildings already drawn and your own character's name stay as they are.
- **People are still found in the story.** When a reply says "Медея", her line or her thought in the same reply tells that Medea is there, so nobody drops out of the scene because the story spells names differently.
- The instruction about the language is a little shorter than before. An English story gets one short line more with presets that have no language tag of their own, and nothing more with the others.

If you wrote your own preset and it asks for panels or hidden updates in the story's language, that sentence is now overruled. You can take it out.

Checked with 1,354 automated tests, and with five fresh replies by GPT 6.3 Astra in a running SillyTavern: a chat whose trackers were in Russian, a new Russian story, and a mixed one with a German merchant. The story came in the chosen language and the trackers in English. Only names saved in Russian before were still used, until the reply that gave them their English spelling. Other models were not tried.

## 0.6.24 (2026-12-30)

Fame & Infamy knows good deeds from bad ones, whoever asked for them. The whole world can come to know you, places give you nicknames, and a name fades when you do nothing.

- **What an organization thinks of you is no longer Fame.** Every organization has its own "Standing with them", from Hated to Honored. Fame and Infamy are what ordinary people make of a deed.
  - A police officer who catches a criminal gains Fame. Whoever kills for a mafia gains standing with that mafia, and no Fame. While nobody else knows, a red notice says so once: "You did something terrible. Nobody outside the Moretti mafia knows yet." Infamy comes as word spreads, and the mafia thinks no less of you for it.
  - Whether an organization is lawful or criminal comes from its lorebook entry first, then from the story. You can set it on the page.
- **The whole world.** Once five villages, towns or cities see you as Respected or Distrusted at least, everybody has heard of you, and new places start from that. An extraordinary deed, such as killing or saving a king, does it alone as soon as people know that it was you. Until then a line about "the public" means the people around you; before, one small deed could make the whole world know you.
- **A name fades.** Every 30 story days without a notable deed cost each title one step. An extraordinary deed stays at Respected or Distrusted, bounties stay, the deeds stay listed, and there is no notice. A story without dates does not fade.
- **Nicknames.** A settlement that thinks something of you can call you by a name of its own, good or bad, and the red or green notice tells you. No other place takes it over. It changes only for a greater deed, or when they turn on you. The whole world can have one too, once it knows you. You can write, change or remove each of them.
- **Older chats** keep everything. Fame that came from criminals is now standing with them. Old replies get no notice about the whole world.
- This adds about 150 to 200 tokens to a reply's instructions. To make room, a deed that several groups heard of is described once and only named after that.
- **Titles in a notice:** with more than three groups at once, the others are counted ("and 2 other groups") instead of left out.

Checked with 1,350 automated tests, 57 of them new, the page in a browser at several widths, and thousands of random stories. In a running SillyTavern an older chat showed the same notices as before, and organizations were found in a large lorebook. Seven fresh replies were written with GPT 6.3 Astra: a killing for a mafia, word of it getting out, a village saved, six quiet weeks, and an attack on an emperor. The model wrote the new lines as asked, and the titles, notices, nicknames and fading came out right. Other models were not tried, and neither was a long story that makes five settlements know you.

## 0.6.23 (2026-12-29)

Body State notices come only when something new happened to you, and Planted Seeds follows the arc entries of your lorebook.

- **Body State notices: no more reminders.** A notice comes when a wound is new, gets graver, or something new goes wrong with it: it bleeds, breaks, burns, gets infected or poisoned. Nobody treating it is no reason for another one.
  - A wound added to a graver one is shown as what it is, not as the graver one again.
  - Blood is told of below 85%, 70% and 60%, once each until it is back up.
- **Around 20 wordings no longer warn wrongly.** Among them: "severe headache", "lost consciousness" and "missing a finger" were read as the whole head or hand; "sutured", "in a splint" or "bleeding controlled" were not read as care, and "recovered" not as healed; "risk of infection" and "no internal bleeding" counted as the real thing; somebody else's wound counted as yours; a death undone left its wounds open; "4.2 L" of blood was read as 4.2 mL.
- **Planted Seeds plants canon events from your lorebook.** When the story is in an arc that has an entry with its events and their days, the story AI is given the next few of them, in order, and plants the first as a seed. Until now it had only its own memory of the canon, because SillyTavern may leave a long arc entry out of a reply.
  - The arc comes from the status line of the story ("Arc: Arc 2: …"), or from the entry's keys. Events that are over by the story's date, already planted or ended are left out. Once an arc is over, the one that opens next follows.
  - This costs about 400 tokens, only in replies where fewer than two canon events are on their way. When an event is a day away or less, its seed also carries what the entry says of it, up to about 175 tokens.
  - It works with entries that list their events with a time, such as "3. **The Market (Day 5, 10:00):** …" or "Day 5: …".
- **Seeds in play can be opened and edited.** They stay sealed until you press "Open and edit them" on the World State page. Then you can change one, mark it as happened, remove it, or plant one of any kind.
- **Ended seeds leave the request.** They are named for 12 more messages, so they are not planted again, and then not at all.

Checked with 1,293 automated tests, 15 of them new. The Body State rules were also run on 14,000 random stories, and three older chats show the same notices as before. In a running SillyTavern the arc events were read from a large lorebook, with a real chat, up to the text the story AI would receive. No fresh reply was written with it yet, so how well a model follows the list is not tested.

## 0.6.22 (2026-12-29)

Your own presets and writing styles can be chosen on the Preset page, and a lost eye no longer warns of death.

- **Your own presets are in the list.** A preset imported in Dev mode was put in use, but the Preset page listed only the built-in ones. Now the built-in ones come first, then a line, then your own. Dev mode's list has the same line.
- **Writing styles have a list of their own**, laid out the same way. A preset brings its own style, and you can use another one with it after. Choosing another preset brings that one's own style again.
  - A preset imported without a style file keeps the style in use at that moment, so it adds none to the list.
  - The token sizes, the Reader and "In use" show the preset with the style that is really sent.
- **Body State notices:** a lost eye or limb was brought up every five replies until it was treated, with lines such as "You feel like you could die at any moment", even when it did not bleed. Now it is told once, as a light notice. The same goes for any wound of an eye.
  - When it bleeds, gets infected or is poisoned, it warns as before.
  - A wound whose note says it has healed or scarred over is not brought up any more.

Checked with 1,278 automated tests, five of them new, and on computer and phone widths. In a running SillyTavern the lists, switching to another writing style and back were tried with an imported preset, and the assembled story request held the chosen style and none of the other. The notices were checked by the automated tests and by replaying three older chats, not with fresh replies.

## 0.6.21 (2026-12-28)

Blood, Stamina and Mana now follow what happens to you.

- **The story AI gets a scale.** Until now it was asked for the new amounts and never told what a wound costs, so a knife in the belly took 140 mL. Now, out of 5000 mL:

  | Wound | At once | Each story minute left open |
  |---|---|---|
  | Light | 20 mL | 0 mL |
  | Injured | 100 mL | 10 mL |
  | Severe | 400 mL | 40 mL |
  | Critical | 800 mL | 100 mL |

  With another maximum, the same shares of it are counted. Stamina has a scale for a short and a hard effort, and Stamina and Mana are written whenever effort, a spell or rest changes them. When a death is undone, the resources go back too. It costs about 120 tokens a reply, less without some of the three trackers.
- **Forgotten blood is taken off anyway.** When a reply says nothing about the blood while a wound bleeds, the extension takes it off by the same scale. The note under the trackers then says "Estimated". What a reply does say about the blood always stands.
  - A wound that is bandaged, treated or healing costs nothing. A wound no reply speaks of for five replies counts as closed.
  - One reply counts ten minutes at most, and the estimate alone never goes below 30% of your blood.
  - It counts in replies you already have too, so the blood in a running story can be lower than before.
- **Body State notices:** blood that runs low brings a notice of its own only when it is as grave as the wounds you were already told of.

Checked with 1,273 automated tests, eight of them new, and with six fresh replies in a running SillyTavern with one AI model: waiting while a wound bleeds, a new wound, a healer, a night's rest, a death undone and a spell. The model wrote the blood itself every time a wound was open, so the extension's own estimate is checked by the automated tests and by replaying the wounds of an older chat.

## 0.6.20 (2026-12-28)

A new look for the Body State notices, made by [Innsaute-glitch](https://github.com/Innsaute-glitch) ([pull request 7](https://github.com/stalinjozef346-cmyk/RadianceWithin/pull/7)), thank you.

- **Body State notices.** One smear of black ink with a heartbeat running over it and a heart at its end, in place of the panes of glass. The graver the wound, the more red is in the ink and the wilder the heart beats: calm at stage 1, racing at stage 2, stumbling with a stop in it at stage 3.
  - It moves under the newest reply only. At stages 2 and 3 the signal slips for a moment now and then. Your browser draws all of it, so it costs no tokens, and it stands still if your system is set to reduce motion.
  - The lines, the links, the rules for when a notice comes and its place below a rival's notice are as before.
- **Body State, fixed:** a wound the story told in one phrase, such as "deep stab wound bleeding between your fingers", kept its bleeding but lost the phrase. A new wound also kept the old note of the healthy part, such as "back at the save point". The page and the story AI now get the right note.

If you copy the files by hand: `body-pane-1` to `3` and `body-title-1` to `3` in `ui/assets` are no longer used and can be deleted.

Checked with 1,265 automated tests, one of them new, and with all 24 lines at 13 widths and four letter sizes in Chrome. Seen in a running SillyTavern on a computer at all three stages, in replies written before; a notice coming in under a fresh reply was only seen in a model of the page. Not tested on a real phone.

## 0.6.19 (2026-12-27)

Repairs for phone screens. Everything here was found by [Innsaute-glitch](https://github.com/Innsaute-glitch), thank you. On a computer the pages look as before.

- **Bonds** ([pull request 5](https://github.com/stalinjozef346-cmyk/RadianceWithin/pull/5) by Innsaute-glitch): what a tracker measures no longer stands one letter to a line, and "Edit trackers" has room for the names. The nine titles of Standing stand in a list, so no word is split.
- **World State:** "Back to 100%" is in reach at every size of "Open in the Background". "Changed this reply" leaves out its preview where there is no room for it.
- **Fame & Infamy:** the "as seen by" list stays on the screen, and long titles such as Appreciated stay whole.
- **Inventory:** the item cards stay inside their panel. The buttons of an item are larger and stand apart on a touch screen.
- **NPC Relationships:** two people fit on the connection map side by side. A larger map opens on the chosen couple and says that you can swipe it.
- **Family Tree:** it opens a little smaller, and so that as many of your relatives as possible are whole beside you.
- **Quick access** stays open when the phone's keyboard goes away.
- **Settings:** the systems stand in one column.
- **Search:** the category has a line of its own, on a computer too.

Checked with 1,264 automated tests, four of them new and one from the pull request, and at 390 and 360 pixels in Chrome on a model of SillyTavern's page. All 18 pages were compared with 0.6.18 at two computer sizes. Not tested on a real phone, nor yet in a running SillyTavern.

## 0.6.18 (2026-12-27)

Body State now tells you under the reply when your body needs you.

- **Body State notices.** A pane of glass under the reply that hurt you, with one line of how it feels and a line that opens your Body State page. The graver the wound, the more broken the glass and the letters are.
  - **Stage 1, blue glass:** a wound worth knowing of, such as a light bleed, a dislocated shoulder or trouble breathing. Small cuts, bruises and sore spots bring none.
  - **Stage 2, glass running into red:** a broken bone, a damaged organ, poison, an infection, bleeding inside, heavy blood loss.
  - **Stage 3, red splinters:** a wound that can kill you within days or hours.
  - Under the newest reply the title of stage 2 lets a drop of blood fall now and then, and stage 3 pulses red like a heartbeat. Your browser draws both, so they cost no tokens. They stay still if your system is set to reduce motion.
  - It comes when a wound is new or gets worse. While you leave it untreated, stage 2 returns every 5 replies and stage 3 every 2. A treated wound that no longer bleeds is silent, unless it is critical.
  - There is one pane for a reply, for the worst wound, and the line fits that wound. It stands above every other notice; only a rival's stays on top.
  - "Body State notices" in the Story tracking card of the Body State page switches them off. With Body State off they are off as well.
- **Poisoned** is a new condition on the Body State page, with its own mark on the body. The story can report it, and you can set it yourself.
- The instructions sent to the story AI are about 5 tokens longer.

Checked with 1,259 automated tests, with 1,500 random stories in a model of SillyTavern, and with real story replies in SillyTavern: a dislocated shoulder, a poisoned stab wound with a broken shin, the reminder, a healer's treatment, a broken wrist, a knife in the belly and a death with a return to the save point each brought the right pane or none. The look was checked at three widths of the message column. Not tested: group chats and phones.

## 0.6.17 (2026-12-27)

Two reports about Fame & Infamy, both repaired. Thank you for the screenshots.

- **One group under one name.** "Land of Rivers underworld" and "Land of Rivers underworld brokers" stood on the page as two groups. A group and its own people, such as its brokers, clerks or elders, are one group now, whichever the story names first, and so are names that differ only in their words, such as the City Watch and the city guards. Groups the story doubled earlier are joined when you open the chat, with everything both had heard. Two groups you added yourself stay as they are, and a village's leaders stay apart from its villagers.
  - A name does not always tell. "Adventurers' Guild" followed by "Highmere Adventurers' Guild" stays two groups, because a wrong join cannot be taken back. If you see two that are one, use "Join with…" on the page.
- **An evil deed no longer brings fame.** Under one reply stood both notices: the red one said that a group sees you as Notorious, the green one that it recognizes you as Celebrated. The story had called the deed divisive, and that counted half for each side.
  - A divisive deed counts for neither side now, and the story is asked to say which side a group takes. Titles that came only from divisive deeds go away, and the deeds stay listed. If one of them was plainly evil or good, edit it and choose Condemned or Admired.
  - In one reply a group is told of on one side only.
  - More of what the story says about a deed is understood: "far from heroic" or "he lost their trust" counted as admired.
  - When groups see one deed in different ways, each keeps its own view. Before, the first view counted for all of them.
- The instructions sent to the story AI are about 45 tokens longer in chats that use Fame & Infamy.

All tests passed on this version. In SillyTavern it was tried with two real story replies: a threat to burn a granary and a swindle in the underworld brought only the red notice, and "the underworld and its brokers" stood on the page as one group. Doubled groups from older chats, deeds told as divisive and the names of other stories were tested with written examples only.

## 0.6.16 (2026-12-26)

One more look through every system. Two mistakes were found and repaired; nothing else changed.

- **Going back several replies after a change of your own.** After you saved a change on a page, only the newest reply could be taken back. If you then deleted two or more replies, what the older ones had said stayed in the World State, Inventory, Bonds, Quests, Body State, Abilities, Fame, Relationships, Family Tree, Rivals, Notebook and Planted Seeds, although the replies were gone. Now the last four replies before your change can be taken back one by one, and your own change stays. This also helps in group chats, where Regenerate removes a whole round of replies. A branch from a few replies back keeps your own changes as well.
- **Bonds with more than ten people.** After a save on the Bonds page the story AI was told of the ten people you met first. It is told of the ten whose bonds changed last again, after everybody in the scene.

All tests passed on this version. Every system was also played at random, more than 800 steps, and compared with a freshly opened chat, and about 30 kinds of changes by hand were saved and opened again. In SillyTavern the first repair was tried with real story replies: after a change in the World State and one in Bonds, two replies were deleted, and the story AI was sent the same text as before those replies, with the two changes in it. The repair in Bonds was tested without a real reply. Group chats were not tried.

## 0.6.15 (2026-12-26)

Another look for mistakes in every system, and a faster, lighter extension. No system or feature was taken out, and the story AI is sent the same text as before.

- **Building Layout**
  - People who did not move stay where they are. Two people in one bed changed places when a reply only described them in other words, such as "propped against the pillows" after "lying on his back". The marker now moves only when the story says so, and two in a bed keep their sides.
  - After a change of place, people of the last place no longer stand in the new room because a reply says "the three of you" or names "the village" of "the village headwoman".
  - A building whose name begins with its kind, such as Castle Harrow or the Temple of Ashes, is read as that building.
- **Dialogue Colors:** a color you chose for somebody without a name stays theirs once the story names them.
- **Bonds:** notices of Standing stay under their own reply when messages are deleted after a save on the Bonds page.
- **Blocks:** a new block of your own no longer begins with the text of a deleted block of the same name.
- **Branches, imports and new chats**
  - A branch knows which systems were switched off in the chat it comes from.
  - A workspace imported into another chat moves its story date on again.
  - After "Continue in a new chat", a clue the story planted stays the story's, and a revealed truth keeps how long ago it came out.
- **Workspace** ([pull request 4](https://github.com/stalinjozef346-cmyk/RadianceWithin/pull/4) by [Innsaute-glitch](https://github.com/Innsaute-glitch), thank you): a switch no longer blanks the page for a moment, and gold buttons no longer flash dark under the pointer.
- **Faster:** in a chat of 1,000 messages the work before each reply took about 290 ms and now takes about 150. In one of 200 it went from about 80 ms to 50.
- **Lighter:** the two large pictures are 0.6 MB instead of 3.6 MB and look the same. Code and styles nothing used are gone.

All tests passed on this version. The text sent to the story AI, the tabs of the World State window and every page of the workspace were compared before and after the work on speed, in chats of 60 and 180 messages, and nothing differed. In SillyTavern it was tried with real story replies: you, Beatrice and Emilia stayed in place through four replies in a bedroom, and every page of the workspace opened. The two people from the last place were found there and are gone after the fix. The other repairs were tested with written examples only. Group chats were not tried.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.14 (2026-12-26)

- **A deed nobody is said to admire or condemn brings no fame.** Before, a deed without an opinion counted as admired, so a robbery could make you Respected. It is kept as neutral until the story says how people see it. This also goes for such deeds from older replies, so a fame title can drop a step after the update. If you changed something on that page by hand, everything recorded before that stays as it was.
- **Who dies or makes peace no longer asks to be your rival.** The notice goes away and so does the proposal on the Rivals page. The same person may ask again another day. This costs about 20 tokens, only while somebody waits for your answer.
- **Notices follow SillyTavern's Font Scale**, like the text of the chat.
- **Somebody's rival is no associate of their group.** When a knight declared himself your rival, the notice said that people recognize you as an associate of the Royal Knights. The same went for a prisoner, an enemy or a former member. They bring no such notice now.

All tests passed on this version. It was also tried in SillyTavern with three real story replies: a surrender seen as neutral brought no fame, a knight asked to be your rival, and the notice went away when he made peace. The third reply showed the mistake with the associate, which was then fixed and looked at again in the same chat. That a rival's death takes the notice away was tested without a real reply.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.13 (2026-12-26)

The notices of Standing, quests, rivals, Infamy and Fame were checked again, one by one and all together under one reply. Fixed:

- **Fame and Infamy**
  - "Admired (he saved them from danger)" counted as an opinion that divides people, and "loved", "furious" or "disgusted" as none at all. Both are read right now, for the titles too.
  - A bounty by "bandits" or "the underworld" was red, and one by the "Thieves' Bane Guild" green. When the law and criminals posted the same headline, the second bounty was lost.
  - A price on another person counted as yours when only Bonds knew them.
  - The line with the men could show for a girl under 18 when her age was written in an unusual way.
  - "Knight in training" was read as a tie to an organization called "training".
  - Groups and organizations read right in more sentences, such as "the people of the Order of the Silver Rose".
  - Bad rumors no longer repeat the same line where people are around you, and no line comes twice after a swipe that follows a change by hand.
- **Quests:** "You've accepted" stays under its reply when a long quest is changed by hand.
- **Rivals:** a double click on Accept or Deny answers one rival, not the next one as well.
- **On the page**
  - Notices move in and shine only under a reply that was just written, no longer when you open a chat, swipe back or edit.
  - Under a reply with tall notices the chat keeps its last lines in view.
  - Light themes no longer blur or dim the words of two notices.
  - Long chats are faster: with 100 replies that report something, a message of yours took 77 ms and now takes about 20.

All tests passed on this version. It was also tried in SillyTavern with one real story reply that brought a red and a green notice at once, "Widely condemned" by the villagers and "Distrusted" by the Royal Knights in one pane and "Celebrated" in the other: they came in once, in the right order, with the end of the reply in view, and nothing moved when the chat was opened. The other fixes were tested with written examples and on a model of SillyTavern's page only. Group chats and the export and import of a chat with notices were not tried.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.12 (2026-12-26)

- **A notice when people think better of you.** The counterpart of the infamy notice: a pane of polished green glass with a shield on its edge, sparkles at the sides and one streak of light that runs over it when it comes in. It has everything that reply did in one pane:
  - a new title: "Due to your recent goodwill, the people of Arlam Village recognize you as Celebrated. Resume your actions, and people will look up to you even more." It starts at Respected, and Renowned has an ending of its own;
  - good deeds that got around and pleasant rumors, such as "Good news about you spreads like wildfire.";
  - public ties, such as being known as an associate of the Royal Knights. An ordinary tie is only named, an admired one has people exchange good words about you.
- **A bounty is green or red by who posted it.** Criminals and enemies put it in the green pane, the law in the red one. It is still only hinted at. The story says which it is, for about 10 tokens per reply.
- Smiles, admirers, children and an invitation for tea are said only where you are among the people of a place that knows you. Who admires you follows the pronouns on the Settings page, or your persona when none are set there. When neither tells, that line is left out.
- **No line comes twice in a row**, also in the infamy notice, unless it is the only one that fits. Rumors that go around somewhere else now say among whom.
- When one reply did both, the green pane stands under the red one. The Fame & Infamy page has a switch of its own for each: "Fame notices" and "Infamy notices".
- Fixed: infamy notices under older replies vanished after you changed something on a page of the extension by hand.

All tests passed on this version. It was also tried in SillyTavern with three real story replies. In the first your character gave stolen money back and saved children in front of a village: the pane named the title Respected and the good deeds. In the second a gang of bandits put a price on you and a flattering rumor went around: both stood in one green pane, only hinted at. In the third, after more rumors, the villagers offered smiles and waves. The last line opened the Fame & Infamy page, and the switch there took the green panes away and brought them back, while the red ones stayed. Public ties, admirers, a bounty of the law, word that spreads far away, swipes, deleted replies and the order of all notices were tested on a model of SillyTavern's page only.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.11 (2026-12-26)

- **A notice when people think worse of you.** Under the reply in which it happened stands a pane of cracked glass in bright red, with a skull where it was hit and a bone at each side. It has everything that reply did in one pane:
  - a new title: "Due to your recent choices, the people of Arlam Village see you as Notorious. Resume your actions, and you may reach a point beyond return." It starts at Distrusted, and Widely condemned has an ending of its own;
  - deeds that got around, bad rumors and a bounty, each only hinted at, such as "You feel like you're being watched.";
  - a public tie that people condemn, such as being seen as a member of a cult.
- Infamy is kept for each group of people, so a place where nobody has heard of you brings no notice. Lines about people staring or whispering around you are said only where they know of it. Word that spreads far away uses general words.
- The last line of the pane opens the Fame & Infamy page, where the details are.
- It stands below a rival's notice and above those of quests and Standing. What people already know when a story starts, what they admire, and what divides them bring none.
- The page has a new switch, "Infamy notices", on from the start.
- A public tie can name its organization, and the story says how people see that tie. This is asked for only while the notices are on, for about 20 tokens per reply.

All tests passed on this version. It was also tried in SillyTavern with two real story replies. In the first your character robbed a miller in front of a village: the pane named the new title and hinted at the deed. In the second a rumor, a bounty and a higher title came at once and stood in one pane, above the red Standing notice. The last line opened the Fame & Infamy page, and the switch there took the panes away and brought them back. Condemned ties, word that spreads far away, swipes, deleted replies and the order below a rival's notice were tested on a model of SillyTavern's page only.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.10 (2026-12-26)

- **A notice when somebody wants to become your rival.** Under the reply in which it happened, above all other notices, a black frame with two swords asks "Julius Juukulius would like to become your rival. Will you accept their proposal?". You can press Accept or Deny right there. It does the same as on the Rivals page, where you can read more about them first.
- It stays under its reply until you answer. The story still never makes anybody your rival without your yes, and somebody you deny is not suggested again.
- It costs no tokens, because it is read from what Rivals keeps anyway. Switch Rivals off and it is off too.

All tests passed on this version. It was also tried in SillyTavern with a real story reply in which two people challenged the player: each had a notice, and Accept made the first one a rival, saved like an answer on the Rivals page. Deny, swipes, deleted replies, a full list of rivals and the order above quest and Standing notices were tested on a model of SillyTavern's page only.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.9 (2026-12-26)

- **A notice when you accept, complete or fail a quest.** Under the reply in which it happened stands a small sheet of parchment: "You've accepted Bring the Hostage Home". The sheet is fresh when you accept, used and slightly crumpled when you complete, and torn with faded letters when you fail. If your Standing with somebody changed in the same reply, the quest comes first, then Standing, then Character State.
- Quests and tasks have one, chores do not. Offers, progress, quests you give up or turn down and what you change by hand on the Quests page bring none.
- Each reply keeps its own notice, and a swipe or an edit changes it along with the reply. They cost no tokens, because they are read from the journal Quests keeps anyway. Switch Quests off or hide its block and they are off too.
- **Quests reads more ways of saying the same thing**, such as "Succeeded", "Timed out", "[Quest Accepted: X]", a table row, or "Completed:" with a list under it.
- **Quests no longer takes these for changes:** "not accepted yet" as accepted, "Accepted: none yet" as a new quest, "completed the first sweep" as the end of the whole quest, and "Goblin Hunting" as a second quest beside "Goblin hunt". Progress reported in the same reply as the offer no longer accepts it for you.

All tests passed on this version. It was also tried in SillyTavern with three real story replies. In the first your character promised to find a hostage and to carry some linen to the laundry: the promise got its parchment, the laundry, a chore, did not. In the second the hostage was home, so one parchment said completed and another that a new errand was accepted. In the third the errand failed, and its torn parchment stood above the red Standing notice of the person who had asked for it. Swipes, edits, deleted replies, switching Quests off and the light and narrow layouts were tested on a model of SillyTavern's page only. Status words in other languages than English are not read yet, quest titles are.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.8 (2026-12-26)

- **World State: nobody without an outfit any more.** After the first reply the AI was no longer asked for outfits, for other people's positions or for your own condition, so whoever came into the scene later never got them. Now every reply has a line for each detail, with a clear description of what belongs in it, and whatever is still missing in the scene, for you or for somebody present is asked for by name.
- **Other people have a condition too**, such as "Bruised left cheek, tired". Before, only yours was kept.
- **Items say what they are**: what they look like, what they do and what state they are in. You see it under the item and can edit it there. The AI is asked to describe items you already carry, a few at a time.
- **Mana, stamina, blood and your own trackers say why they changed and how that shows**, such as "Spent on Shamak, dizzy". You see it under the trackers on Body State.
- Long outfits, positions, conditions and opinions are no longer cut off after 160 letters.
- **Reading:** "same as before, but soaked" adds to an outfit and no longer replaces it. A coat with gold buttons, or with a purse in it, stays a coat. Tied hands no longer count as empty. A place somebody only talks about no longer moves them there on the Building Layout.
- **Character thoughts follow the preset you selected.** With Radiant Rays V3.4 they were asked for in the wording of Holo Alpha 1 (#1).
- **Character State tab:** while a reply is regenerated it no longer shows the reply being replaced. **The extension window** catches up on an update that came while a dialog was open or a field was in use (#2).
- **Escape** closes the World State window again after "Use the Radiance Within preset" (#3).

The new instructions cost about 280 tokens more in each reply, and the fuller descriptions a little on top.

All tests passed on this version. It was also tried in SillyTavern with two real story replies in a chat that had been missing these details. The first reply gave the outfits, agendas and opinions that two people had lacked for several replies, and somebody who had just arrived came in with every line. The second described an item the player had carried since the start, and said why blood, mana and stamina had fallen. The three reported errors were tested on a model of SillyTavern's page only, not in SillyTavern itself. Outfits of animals, groups named on one line and the many other wordings were tested with written examples.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

## 0.6.7 (2026-12-25)

- **A notice when your Standing with somebody gets a new title.** Under the reply that changed it, above Character State, a small panel says "Your standing with Emilia has changed to Familiar". It is a faint green with pluses at both sides when you rose, and a faint red with minuses when you fell. Points alone never bring one up, only a new title does. Point at it to see the title before and why it changed.
- Each reply keeps its own notice, and a swipe or an edit changes it along with the reply. People who come to the same title in the same reply share one.
- The notices cost no tokens, because they are read from what Bonds keeps anyway. Switch Standing off on the Bonds page and they are off too.
- **Bonds:** after you set a number by hand and then deleted the last reply, or when somebody had been moved before they had a first number, the bars under older replies could show wrong numbers. They are right now.

All tests passed on this version. It was also tried in SillyTavern with two real story replies. In the first your character took a knife for Emilia: a green notice named her new title, and two people who only gained points brought none. In the second your character admitted to betraying her: a red notice named the title she fell back to, and two people who lost 25 and 28 points without a new title brought none. Swipes, edits, deleted replies, switching Standing off, several people in one notice and the World State window's own Character State tab were tested on a model of SillyTavern's page only.

If you find a mistake, please open an issue and say what the reply contained and what the extension showed.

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
