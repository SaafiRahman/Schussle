---
tags: [log]
updated: 2026-12-30
---
# Decisions

Dated log: decision, options considered, why. Newest first.

## 2027-01-02: Time Traveler and History Maker without a time limit

- **User:** "Yes remove it and give it". They only counted within 7 days of the mountain's day, so supporters had no head start, but the game never said so and the only player who did it (tugger nuts) got nothing.
- **Cost:** supporters have more past mountains to try it on. It pays a title and coins only.

## 2027-01-02: Replays show speed, boosts and keys

- **User** ("Can we add this"), from clumsy and PistePunk on Discord. Released as 1.5.4, announced on Discord only.
- **Claude's choice, after PistePunk's idea:** other players' keys show only once the day is over, so a winning run can't be copied key by key while it counts; your own always. Speed and boosts always show.
- **Reset time:** the user puts it to a vote on Discord; midnight Eastern until then.

## 2027-01-01: Four more secret titles, without a patch note
- Average Joe (exact middle of a day, 11+ players), Deja Vu (same time twice on a mountain), Jackpot (time ending in .777), Not Again (same skin 5 times from globes); 100 coins each. They count from release on: with past runs 60 players would have got one at once, and the user wants it quiet. Dropped by the user: Sunday Driver, Boomerang. Each has its own dark plate (user: "they all have the same design, they dont need to be").
- No more twinkling dots on legendary and secret titles (uneven since Dec 12; the user: "no dots, they are animated anyways").
- The user wants to see new titles before they're added to the game.

## 2027-01-01: Epic globes, and better weekly quests
- User: "50 is really low, and the reward should be better, maybe a random epic+ snowglobe … just make it way more expensive".
- **Epic globe**: always epic (90%) or legendary (10%), 1,500 coins (`CASES.epicPrice`), no duplicates until you own every one of that rarity. Coins only, as the money rules say.
- **No more guaranteed epic from regular globes** (was: at least one epic or better every 10). User: "Also remove the guaranteed epic+ from regular globes". Odds stay 60/30/9/1, so an epic or better takes 10 globes on average: the same 1,500 coins. Everyone gets one free Epic globe "in case someone loses progress", claimed inside the 1.5 patch note (user: "It should be attached to the patch note"). Closing the note claims it too; once per player (`claim_epic_gift`).
- **Weekly quests**: 50/75/100 coins became 400/600/1,000 (2,000 a week), and all three give an Epic globe instead of a snow globe. User: "Even the 200 we have is too low", then more than 1,500, "but just make the quests harder, and add more types of quests".
- New kinds: no braking, km on ice, km in powder, minutes skied, public live matches played and won (`WEEKLY` in config.ts, `week_stats` in schema.sql). Goals set from the week of Dec 21 (1,117 players with a finished run): easy ones reached by about 90 to 400 players, medium 59 to 198, hard 18 to 83, with 75 runs and 180 minutes instead of 100 and 120 (user agreed) (4 days, 5 mountains and the Live ones not measured for that week).
- Server: `open_case(p_epic)`, `profiles.epic_globes`; older versions of the game still work.

## 2027-01-01 · Small life on the mountain
- **Decision (user):** all the polish ideas at once (reacting trees and gates, crowd and confetti at the finish, snow on the skier, cloud shadows, moving chairlift, birds, animals, blowing snow, a flight over the mountain on the first visit of the day), scaled by the graphics setting.
- **Chosen while building:** animals and crowd can't be hit, they get out of the way; the flight plays behind the menu instead of before it, so nobody waits to play.

## 2027-01-01: Scenery to look at, a different mix each day; the secret shortcut waits
- **User, on the secret behind the halfpipe:** "extremely easy to spot and literally anyone could spot this within 5 attempts". On Claude's next idea (fake trees you can ski through): "thats too hidden". Parked: "we can come back to the hidden shortcut later". Jan 4 is the ordinary mountain again.
- **User:** make the game look nicer "without losing our current aesthetic", waterfalls being one idea; "not every single mountain needs a waterfall. we can mix and match different decor".
- **Claude's choices:** each mountain has one of waterfalls, frozen waterfalls, a castle on a crag or hot air balloons; about six in ten get a second (huts with smoking chimneys, or balloons). Northern lights on every clear night. All out of reach, looks only (`src/render/scenic.ts`, `SCENIC` in config).

## 2027-01-01: New mountain types start Jan 2, with a dawn day
- **User:** push 1.5 today "so tmr onwards has the new maps"; "make tomorrows level one at dawn ... I want to lead with that", and "extra nice in general".
- **Claude's choices:** Terraces instead of the Giant slalom it would have been, with a castle, huts and balloons; February made too, because the mountains ran out on Jan 31.

## 2027-01-01: Weekly quests, mountain first after the bunny hill, and a secret behind a halfpipe (1.5)
- *(The secret was parked the same day, see above.)*
- **Decision (user):** do all three for 1.5; the secret mountain is a new one, made with generator 18 (not the forest one built on `secret-mountain`).
- **Claude's choices, weekly quests:** three a week, Monday to Sunday ET, the same for everyone; 50/75/100 coins and a free snow globe for all three (`WEEKLY` in config). Past mountains count. Progress counts from the Monday, also in the week it goes live. Two tabs on the quest card, because two lists ran under the bottom bar at 1280×800.
- **Claude's choices, bunny hill:** SKI TODAY'S MOUNTAIN is always the big button, on computers too; rewards are the small one and wait on the menu.
- **Claude's choices, secret:** over the wall of the first halfpipe and down a line through the trees behind it ([[Track Generation]]).

## 2026-12-31: More detail in the graphics, same low-poly style
- **User:** keep the low-poly style, "make it more detailed": picked rock walls, snow, and sky and distance from Claude's list. "Make sure this isn't too overboard" (triangles).
- Rock and snow detail is worked out on the graphics card (`src/render/surface.ts`), not with more triangles, so the drawn ground stays the sim's. Only the sky (`src/render/sky.ts`) adds triangles: about 2% of the scene.
- The sun is drawn ahead of you and low so you see it, while the light still comes from behind (shadows don't quite match it). Claude's pick.

## 2026-12-31: Two beams per gate, and gates redesigned
- **User:** one beam on each side "so its easier to fly in between them", since many players fly over everything; "a slight redesign alongside it".
- Beams stand on both posts of the next gate. Gates are now see-through striped slalom posts with a solid slanted board and dark outline, instead of scan-lined holograms. Same size and place: passing is unchanged.

## 2026-12-31: Wind on any day, storms in the recaps
- **User:** "wind doesnt have to be sunday exclusive, just make it more common then". 35% of other days (Claude's number), with fewer stretches than a Sunday. Lightning stays a Sunday thing. The 2026-12-10 rule (weather never changes handling) now only holds for snow, fog, rain and night.
- **User:** "why cant the recaps show rain or thunder?" They do now: rain, wind, and a bolt on everyone who was struck. A strike isn't counted against the tree or edge nearby.

## 2026-12-31: Wind also from the front and from behind
- **User:** "we should allow the wind to push you forward and back too". Along the course it changes your real speed (you see it on the speedometer) instead of carrying you, so tucking or standing up is a choice. Colours are Claude's pick: green, orange, blue.

## 2026-12-30: No Glacier type; lightning punishes flying
- **User, on the Glacier:** "it still doesnt look good, and tbh this level type just is not that fun, I think we should get rid of this". Removed, with crevasses everywhere (Freeride and Sundays had some).
- **User, on lightning:** "if you stay in the air for too long, you get struck, not just random spots of lightning", so people ski the level: "currently the best strat is to find lines that basically let you fly over levels".
- **Claude's picks, not yet approved:** the fixed spots are gone completely; 1.4 s limit; only on thunderstorm Sundays.
- **Decision (user):** "we should use the thunder sparingly, it is not super player friendly but its a fun unique challenge". One Sunday in five (was three in five), never with wind on top.

## 2026-12-30: Sunday storms may push you around (generator 18)
- **Decision (user, from players on Discord):** wind and lightning affect the skier, on Sundays only. "I don't want to make it random, just more chaotic": every gust is in the track file and the same on every attempt. This replaces the 2026-12-10 rule that weather never changes handling; on other days it still holds.
- **Options:** weather hazards on any day (relearning the feel every few days, rejected on 2026-12-10); random gusts (unfair on a leaderboard).
- **Claude's picks, not yet approved by the user:** the new types (Halfpipe, Terraces), the skies, how hard wind and lightning hit. See [[Track Generation]].

## 2026-12-30: Titles for Live knockout
- **User:** "we need to add titles for the multiplayer". Nine: Challenger, Survivor (was Last One Standing: too long), Runner-up, First Out, Party Crasher, Untouchable, Gladiator, Knockout King, Grim Reaper. Goals and coins: `src/titles.ts`.
- **Claude's choices:** only public matches count (friends could take turns winning in private ones); leaving before you're out isn't playing and breaks a win streak; matches already played count.

## 2026-12-30: At least 3 real players, then bots
- **Decision (user):** a public match never starts with fewer than 3 real players; from 3 on, bots fill the rest. Replaces "bots after 45 s alone" below, which had been built the wrong way round.
- **Claude's choices:** filled to 8; if people leave before the start it waits for a third; full prizes, with bots counting as places.

## 2026-12-30: Others shown as of now
- **Problem (user):** the others seemed too slow, even with similar times: they were shown 2.3 s late.
- **Decision:** key presses go straight between the games over Supabase Realtime (part of the plan); asking the database more often would have cost more and stayed about a second late.

## 2026-12-30: Chat in matches, and adding people you raced
- **Decision (user):** a chat during matches, at least on PC, and a quick way to add someone as a friend, like in the list at the end.
- **Claude's choices:** computers only; words, links and phone numbers filtered on the server; 5 messages in 10 s; click a name to mute; on by default with a switch in Settings; messages are deleted with the match (a day at most). Reports work like the ones for names: collected, and the user decides by hand. "Add friend" also shows before the start.

## 2026-12-30: Bots fill public matches nobody joins
- **Decision (user):** 3 real people start a match as before, without bots. Only after about a minute, or a bit less, with nobody new joining do bots fill up. Marked BOT, half the coins. The first two bots use their fastest runs, the others slower ones.
- **Claude's choices:** 45 s, counted from the last person who came; up to 6 in all; people who still come take a bot's place; no globes or pieces unless 3 real people from at least two parties are in it; at most 3 paid bot matches a day, apart from the 5 others.

## 2026-12-30: No phoenix animations
- **Decision (user):** the firebird knockout and the Phoenix Rise emote are bad and not needed. Removed the same day, with the knockout cutscene. The supporter perk of live mode is hosting private matches.

## 2026-12-30: Private live matches are a supporter perk
- **Decision (user):** nothing new to buy. Making a private match takes the supporter pack; friends join free. Bigger lobbies and spectators. Also in the pack: a knockout effect and a victory pose. It also stops bots from flooding the server with private matches.
- **Decision (user):** with 16 players the first rounds knock out two at a time.
- **Claude's choices:** up to 16 play and 8 watch; with more than 8 players two are out per round until 6 are left; the host picks the mountain and how long rounds are; someone else hosts if the supporter leaves the lobby, but a rematch needs a supporter there; a cap on how much runs at once.
- **Turned down:** a second pack or anything else for sale (user); selling Grim pieces or faster progress.

## 2026-12-30: The match set is Grim
- **Decision (user):** Reaper, picked from Reaper, Overtime, Alpha and Stormbringer; Overwatch-inspired without copying. Smoke as part of the trail, and the scythe as poles instead of on the back.
- Named Grim, because Reaper is that character's name.

## 2026-12-30: Kraken goes into the globes
- **Decision (user):** likes the skin, but not as the live match prize: a normal legendary. Tentacles slicked back in a tuck. A more fitting set for the matches is to be picked from ideas first.

## 2026-12-30: Live matches: bigger prizes and the Kraken set
- **Decision (user):** prizes about doubled, for every place; a full skin set you win piece by piece. A win gives a piece, other places build up to one. The user wanted it as dynamic as the Phoenix and left the theme open; Kraken (living tentacles) is Claude's pick, not yet approved.
- **Options considered:** boxing champion, gladiator, ice knight, golden racer (none dynamic enough); pieces for wins only (most players would never get any).

## 2026-12-29: Live matches: rounds with a 3 s last chance, one shared start spot
- **User:** every player visible off the line but not all the names; times reset after every cut with a clear sign; one out at a time; everyone starts from the middle. After trying it without a restart: everyone is reset to the start after each round after all, with 3 s of grace once the clock runs out, to finish a run and as a warning. And the screen should look about twice as cool.
- **Turned down:** two out per round, skiers drawn side by side on the line, cuts in the middle of runs without a restart (tried the same day).
- **Claude's choices:** a run counts by when it crossed the line, not when it was checked; 10 s between rounds. Details: [[Live Mode]].

## 2026-12-29: Live matches: parties
- **User:** wants to queue for a public match with friends, and couldn't tell how to set up a private one.
- **Built:** the menu panel has Public match (Solo, With friends) and Private match (Create), each with its own screen.
- **Turned down (user):** one "Play with friends" party screen offering both: the name implies a private match.
- **Claude's choices:** at most 4 friends in the public queue; a party never gets a prize match on its own. Friends can be invited straight from the friends list (user). Details: [[Live Mode]].

## 2026-12-28: Free camera in replays, computers only (1.4)
- **User:** "the ability to freely move the camera around during a replay on pc only".
- **Claude's choices:** a fourth replay camera instead of dragging in every view; it circles the skier until you press a flying key, so it can't lose them by accident. Details: [[Friends and Replays]].

## 2026-12-28: Minimal mode
- **User**, after a player asked to get rid of the jump boost pop-up (it blocks the path ahead at speed): "maybe make a minimal mode so both that and like player names and titles for other player ghosts are much more minimal".
- **Claude's choices:** one switch, off by default, in Settings → Race. It takes over the Display and Pop-ups rows while it's on: both small, no jump boost message (the speedometer still flashes orange), and other skiers get a small faded name without title or supporter flame. Replays keep the full names. For 1.4. Details: [[2026-12-28]].

## 2026-12-27: All-time records, and a smaller display
- **User:** add luiejan's, PistePunk's and domm's ideas from Discord; "im not sure where or how we would do these tho".
- **Claude's choices:** one Records tab on the leaderboard with six boards (not six screens), plus the place on your profile when you're in the top 25. No prizes, as PistePunk suggested. Speed and jump only from finished runs without a fall. Two settings: Display (Full, Small, Hidden) and Pop-ups (Full, Small, Off). Details: [[2026-12-27]]. **Undone 2026-12-30 (user: "too restrictive"):** speed and jump count in every run, finished or not, except ones where you fell off the map (trees are fine). The old rule lowered top speed for 849 of 1,956 players and the record was still 594 km/h.

## 2026-12-26: A title for players whose feedback made it into the game
- **User:** "a contributor title for people whove left feedback thats been added to the game. Doesnt necessarily have to be contributor".
- **Claude's choices:** named **Contributor** (user, 2026-12-28; was Mastermind), secret tier (announced by the popup, "Only N players own it"), 150 coins like Dead Heat, given by hand (`npm run gift -- contributor NAME --why "…"`) when an idea goes live. Hidden from the list, so it doesn't bring in junk feedback.
- To get it once it's live: PistePunk., Łettuce, domm, Big BERT.


## 2026-12-26: Live mode: the format
- **User's answers:** one mountain per match; everyone keeps retrying to shave down their best time, and the player with the worst best time is knocked out at each cut. About 5 minutes (first cut after about 90 s, then about every 35 s). Up to 8 players, real people only, starts with 3 or more. New mountains made for it, mixed with past ones. Quick match and private lobbies with a link. Bigger prizes: coins plus snow globes for winning.
- Options not taken: one race with cut lines, knockout rounds, plain race; filling places with saved runs or bots; today's mountain; wins only.
- Chosen while building: prizes and daily limits, and past mountains only up to a 33 s gold: see [[Live Mode]].
- Bigger prizes mean the server must decide everything (times re-skied by the server, cuts by its clock, prizes with a daily limit). Built on branch `live`, on top of 1.4 (committed on `revamp`, not pushed).

## 2026-12-26: 1.4 is a look, sound and feel overhaul; live racing comes after
- **User:** "I want a small overhaul … Better Animations, music, sounds, other gameplay tweaks. The core game should stay pretty much the same", plus new skins. Built on the new branch `revamp` (from `next`). The live racing mode moves to the update after it.
- **Music:** builds with speed. Calm in the menu; in a race an upbeat electronic track that adds layers as you go faster and drops out in big jumps. Its own volume slider. Turned down: lo-fi throughout, chiptune, menu only.
- **Physics stay as they are.** Landing boosts multiply speed with no ceiling (about 500 km/h on Dec 25). Turned down: softer boosts at high speed, a hard cap. **Why:** the best players chase it, it makes good videos, and every replay keeps working. So gameplay tweaks here are camera, animation, feedback and sound only.
- **Armour suit** (a TikTok request from gibson: "iron man would be sick"): our own design and name, legendary, in the snow globes; gibson gets the full set as a gift. Turned down: buying it with coins, supporters only.
- **Four more sets:** astronaut, ninja, dragon, hockey player. (The ninja was dropped later the same day, see below.)
- **Skins are our own designs, never a known character.** The armour set was first red and gold, then a ninja and a straw hat sailor leaned on famous anime characters. All were rebuilt as originals; the user then said to remove the ninja and the sailor. **Dynamo** stays: midnight blue and copper, one V of light, an ice crystal core, a turbine on the back. Katana poles and the ink brush trail stay too (Claude's choice: they work alone).
- **Globe opening (user: "more exciting with the buildup and suspense and payoff"):** each crack can light the globe up a rarity (white, blue, purple, gold), a legendary gets a fourth crack just when it seemed done, then silence and a heartbeat, then the burst. **It never teases a rarity you didn't get**: no fake near misses.

## 2026-12-26: Podium switch and a secret title (1.3)
- **Decision (user):** an option to turn off the podium (Settings → Podium ceremony, on by default), and Łettuce's idea, a title for finishing last, as a **secret tier** reward.
- **Claude's choices:** named Scenic Route, 150 coins (as Dead Heat), last on a closed day with 10+ players, past days count. The patch notes only say there's a new secret title.

## 2026-12-25: What goes in 1.3
- **Decision (user):** the Discord button joins 1.3 ("Yea it will go into 1.3"), and nothing else is added ("I think thats enough for this patch"). Needs a never-expiring invite link and a patch-note line. Next focus is marketing: [[Viral Strategy]].

## 2026-12-25: Emotes, bought with coins (next update)
- **Decision (user):** make all of them ("just make all of them"): the eight, plus a free one for everyone. Bought directly with coins, never in globes; play after your own run, not in replays (2026-12-24), and on yesterday's podium.
- **Prices (Claude's proposal, went in with that answer):** Little Hop free; Big Wave, Fist Pump 300; Take a Bow, Louder! 600; Flex, Air Guitar 1,000; Backflip 1,500 (Slope Shuffle taken out before release, user, 2026-12-26). `EMOTE.prices` in `src/config.ts`, then `npm run shop:sql` and `npm run db`.
- **Popular dances (user, after seeing videos of the first nine: "these are good, add some popular dances too, like the floss, the griddy"):** three more, prices proposed by Claude, not confirmed: Six Seven, Robot, Giddy Up (Gangnam-style horse dance) 1,000.
- **Turned down (user):** Aura Farming (the boat kid) and the Dab. The Floss and the Griddy too: made twice, still "so bad". Dances people know by heart need real recorded motion, not formulas.
- **How Fortnite does it (user asked, 2026-12-25):** each emote is an animation clip on a shared skeleton, reported to come from motion capture; ours are formulas. Ways to get real motion, not decided: a filmed dance turned into motion, or Mixamo clips (free for games if built in).
- **Risk to know:** creators of dances have taken Fortnite to court over sold emotes. Ours cost earned coins only, never money. Names and moves are easy to change or drop.
- **How:** an Emote tab in Customize; tapping one shows it on your skier before you buy. Someone who never picked does the Little Hop, on the podium too; "No emote" is a choice. The server sells and checks (`buy_emote`, `set_emote`, tables `emotes` and `owned_emotes`).
- **To release:** `npm run db` before the site (with the flag's steps below), a patch note.
- **Built 2026-12-25, committed on `next`, not live.**

## 2026-12-25: Players can show a country flag (next update)
- **Why:** domm (feedback #9): add countries to the leaderboard.
- **Decision (user):** part of the next update. Players pick an optional flag that shows by their name; blank by default.
- **Turned down:** finding the country from the IP address: wrong for VPNs and travellers, and it publishes a location the player never chose to share.
- **First version:** a country saved with the player (`profiles.country`), a drop-down in the leaderboard's name form (its button is now "Name & flag"), a flag in front of the name on each leaderboard row (user: liked it there; Claude had tried it after the name). Not asked for when picking a first name. Later, maybe: a country filter once there are enough players, flags in the recap video.
- **Flags:** 247, in one picture (`public/flags.webp`, 82 KB, public domain from flagcdn.com), not emoji (Windows shows those as two letters). List in `src/flags.ts`, picture made by `scripts/flags.py`. England, Scotland, Wales and Northern Ireland have their own.
- **To release:** `npm run db` before the site; set the date on the privacy page (its text already mentions the flag); a patch note. When live: 3 snow globes for domm (the usual thank-you for an added idea), then answer and close #9.
- **Leaderboard rows (user: symbols kept dropping to a second line):** the name line never wraps now. PC/phone symbol moved under the time, beside attempts (since 2026-12-27 on phones only; on computers it's beside the name, user); FRIEND is a small green icon; the panel is wider on PC (48% of the window, 540 to 640 px); less spacing and a smaller Race button on phones; GAP hidden in windows under 1200 px; play time there shows whole hours (hover for minutes).
- **Built 2026-12-25, approved by the user, committed on `next`, not live.**

## 2026-12-24: Yesterday's podium is a ceremony on its own stage
- **Decision (user):** it plays once when the game is opened on a new day, can be dismissed, and is set on an F1-style stage away from the mountain, with fans in other players' outfits (not default ones), a broadcast-style big screen with pictures and numbers split by one sliding slanted line (the user's drawing), and yesterday's real peaks behind.
- **Turned down:** a picture on the menu, a podium beside the start, a podium behind the player (today's sign was in view).
- **Later:** better animations and victory poses, with the emotes.

## 2026-12-24: Bigger podium prizes, with snow globes
- **Why:** PistePunk. (feedback #7): 200 coins is little for 6 hours of skiing. A globe costs 150.
- **Decision (user):** the top 3 of a closed day get **5 / 3 / 1 snow globes**, "and some coin rewards too". Coins 200/120/80 → **500/300/150** (confirmed by the user). Still needs 5+ skiers. Top 10% stays at 30 coins.
- **Not live yet.** Days already settled aren't paid again.

## 2026-12-24: Daily videos tell one story, and all open the same way
- **Decision (user):** the story format ([[Recap Stories]]) replaces the tour of the day ("this is really good"). Every video opens with the title from before (mountain, DAY N, date and players, everyone dropping in) and "Welcome to day N of Schussle.", then goes straight into the hook.
- **Also (user):** always watch it in `/replay/` before rendering; attempt counts are not a hook.
- **Options:** opening on the hook with no title (tried first; the big daily recaps do about that). Kept short instead: about 1.6 s, was 9.
- **Changes from before:** captions are in the video file, so TikTok's stay off.

## 2026-12-23: The rest of 1.2, and answering feedback
- **Friends online (user):** friends see whether you have the game open. Friends only, online or not, no "last seen".
- **Attempts and time on the leaderboard (user):** under each run time as small icons, with an off switch in Settings, not on the board (tried there, "it can just go in the settings").
- **Up to 10 skiers in a comparison (user)**, was 6.
- **Patch notes name no players (user)**, and leave out what players needn't know (that we can answer feedback).
- **Answers stay under the bell (user)** after their popup.
- **Thank-you for an idea that gets added: 3 snow globes, no coins (user:** "all coins are good for is globes anyways"**).** PistePunk. got 5 for several ideas and a bug.
- **The daily email comes at 12:30 am ET (user:** right when the day resets**)**, 10 minutes after the day closes, so late runs count.

## 2026-12-23: Friends, and who can watch your runs
- **Why:** first feedback after v1.1. Big BERT: compare runs side by side with a mate. PistePunk.: anyone can pick your ghost and follow a line you spent ages finding.
- **Decision (user):** a friends list; on today's mountain only friends can watch your replay, race your ghost and compare. The next player up is still raced automatically by everyone (their ghost, not their replay). Comparing takes several people, not two. A cinematic camera for replays, like the recap videos.
- **Agreed with the user:** friendship has to be accepted; a setting "Who can watch my runs" (Friends by default, or Everyone); once a day is over all its runs open to everyone.
- **Options turned down:** Claude's first idea (all replays open, ghosts of the next player and those you've beaten only): the user didn't want everyone able to watch a run.
- **Chosen while building:** up to 6 skiers in a comparison (10 since later that day, user); "Race me" links carry a code so only links a player shares themselves open their ghost; the limits are enforced in the database. Design: [[Friends and Replays]].

## 2026-12-23: Skiing backwards earns a title, and eight more titles
- **Asked by** a player (Łettyce, feedback #6) as a secret title; the user: bronze and up, needn't be secret, and add more titles.
- **Wrong Way** (epic): bronze or better, backwards from the first gate to the finish, no crash, fall or going back. Turning round before the first gate is free, and a quarter of a second forwards in all is forgiven (`RunStats.backwards`, checked on the server). **No Look** (legendary): the same with gold.
- Bots get bronze backwards on all 24 mountains tried, about 1 s slower than forwards.
- Also: Walk It Off, Rag Doll, So Close, One More Run, Obsessed, Snowed In, Tourist. Goals set from live numbers (1,624 players): 8 crashes in one run 188 players, 100 tries in a day 191, 500 tries 28, 5 hours 16, 5 past mountains 15.
- These count runs from before the update too, except the backwards ones (that wasn't kept).

## 2026-12-23: Replays are Private, Friends or Public (Public by default)
- **Decision (user, after trying the demo):** each player chooses who can watch their replays: Private, Friends or Public. Public unless they change it. Replaces "friends only by default" in the entry above.
- **Kept from before:** the setting covers today's mountain; every run opens once the day is over. The next player up is still raced automatically and a player's own "Race me" link still shares their ghost, whatever the setting.
- **One setting covers watching and racing (user):** no separate rule for racing ghosts. Turned down: Public runs watchable by anyone but raced only by friends and the next player up. Each player choosing for themselves pleases the most people.

## 2026-12-23: In the air, hitboxes follow what's drawn (from Dec 25)
- **Why:** PistePunk. (feedback #5): you jump over a tree or rock and still crash. True: every tree counted as 6 m tall (many are drawn at 3 to 4 m) and rocks as full blocks.
- **Decision:** each tree's and rock's drawn height is stored in the track file (`obstacle.top`, `npm run hitboxes -- --from DATE`, and `npm run gen` for new ones); rocks are rounded off. Never bigger than before, unchanged on the snow. Only on mountains that haven't started: older ones have no `top` and keep the old rules, so their runs still replay exactly.
- **Options:** changing it everywhere (would break runs already on the boards); drawing every tree 6 m tall (all the same height).
- A crash in the air is now drawn as a fall instead of a jump to the snow (drawing only).

## 2026-12-23: Attempts and time skied are shown
- **Decision (user, from PistePunk.'s feedback #4):** attempts (restarts too) and time on the slope, ever and today, on every profile (public); and for the mountain shown, on every leaderboard row (under the time: the line under the name is the title's; little signs instead of the word on phones) with yours at the top. Counted from `run_stats`, so play from before counts too.

## 2026-12-23: Past mountains need a name, and more is counted
- **Decision (user):** skiing a past mountain needs a leaderboard name ("they should be forced to pick if they try"). Today's mountain can still be skied without one. Offline players aren't blocked.
- **Decision (user):** count skiing by players without a name, calendar opens and picks of locked mountains. **Chosen:** only totals for unnamed players (runs, time, finishes per mountain and day, `unnamed_play`), counted by the game and used only in reports. Design: [[Past Mountains]].

## 2026-12-23: Daily analytics by email
The user wanted automatic daily reports with every number worth having. **Chosen:** an email every morning (12:30 am ET since 2026-12-24, right after the day closes) (Resend), sent from Supabase (pg_cron → Edge Function), so it arrives even with the PC off. **Considered:** a dashboard page (nothing pushed to you), a Discord webhook (no server yet), Task Scheduler on the PC (misses days it's off). Covers players (new, returning, back from yesterday, new-player return after 1 and 7 days, 7/30-day actives), 14-day trend, funnel, sources, devices, the board and medals, play stats, top grinders, past mountains, coins/cases/streaks/titles, revenue, saved accounts, and the day's feedback and name reports in full.

## 2026-12-20: Past mountains: last 7 days free, every day for supporters
- **Decision:** any past day can be skied again from a **calendar** on the menu. Each past mountain has two boards: **That day** (final, never changes) and **All time** (plus runs since, stored apart in `archive_runs`). The last 7 days are free to ski for the board; older days are a **supporter pack perk**. Past mountains pay no coins and don't count for quests, streak or titles; medals still show. Ships with the next patch. Design: [[Past Mountains]].
- **Options:** all free; free first 7 days + supporters (chosen); more mountains per day; endless random mountains.
- **Why:** a 5-star Listdle review: "very fun wish it have more level on each day". Past mountains already exist and keep "one mountain a day" as the main event. The user: "last 7 days for free and every level for supporters is the way to go." Launched gated from the start: taking free access away later would annoy more than never giving it.
- **Note:** this is the first supporter perk that isn't looks: the pack no longer "only changes how you look". It still never makes anyone faster. Terms (supporter pack section) and the pack screen updated to say so.

## 2026-12-20: Feedback and bug form in the game
- **Decision:** Settings → HELP → **Send feedback** opens a form: Bug / Idea / Other, a message (up to 2,000 characters) and an optional reply address or handle. The game also sends device type, browser, screen size, graphics mode, the day and the game version (the newest patch note's id). Stored in the `feedback` table (`send_feedback`, 10 a day per player; nobody can read the table through the API). Read with `npm run feedback`; `--done ID` marks one handled. Privacy page updated. Ships with the next patch.
- **Options:** an email link, a Google Form or Discord (outside the game, lose the device details), vs our own table.
- **Why:** the user asked for a feedback/bug form after the jump to ~300 players. Inside the game, with the details attached automatically, makes bug reports usable without back-and-forth.

## 2026-12-20: Work on the `next` branch, release when ready
- **Decision:** all work happens on the `next` branch from now on; `main` is what's live (Vercel deploys it). A batch is merged into `main` when the user wants to release, with a patch note. No fixed release days. Hotfixes can still go straight to `main`. See [[Release Process]].
- **Options:** fixed days (twice a week after the reset) vs whenever a batch is ready; `next` branch vs working on `main` and only pushing on release day.
- **Why:** the user: "the timings of releases dont really matter. but yea I guess work off of a branch from now on". With ~300 players a day, half-finished work shouldn't reach `main` by accident.

## 2026-12-20: Patch notes in the game, updates in batches
- **Decision:** updates ship in batches, each with an entry in `src/patchNotes.ts`. Returning players see the newest entry once in a popup on the menu; the bell button at the top right of the menu opens all of them (a red badge while unseen); the popup closes with "Got it". New players never get the popup. The first entry is the user's thank-you note for the overnight jump to ~300 players. Process: [[Release Process]].
- **Options:** a separate patch notes page, a popup only, posting on socials only.
- **Why:** the user, after the jump to ~300 players: "we should only release updates in batches, and maybe start creating patch notes too? and a way for players to see them". In the game is where players are; a popup once per release is enough to reach them without nagging.

## 2026-12-20: The leaderboard shows everyone, 100 rows at a time
- **Decision:** the board loads in pages of 100 (`UI.boardPage`); scrolling to the bottom (or "Show more") loads the next page. The `board` SQL function takes `p_offset` and allows up to 200 rows a call. Your row stays pinned under the list until your page loads.
- **Options:** raise the cap and send every row at once vs page it.
- **Why:** 280 Schusslers on 2026-12-20, past the old top-100 cap. All at once is fine at 300 (rows carry no inputs, ~40 KB) but grows with every player and redraws hundreds of rows on each open; most people look at the top and their own spot. Pages keep opening the board as fast at 10,000 players as at 100.

## 2026-12-19: The recap never singles out a player who did badly
- **Decision:** no names on crashes, crash spots or poor runs in the recap (no name tags on those shots, no names in their lines; counts only). Moments are spread round the field instead of all going to the winner.
- **Options:** name the crash-heavy players for laughs (the suggestion "kapi15 and dub crashed 7 times") vs keep crashes anonymous.
- **Why:** the user: "we shouldn't single out individual players that played poorly or crashed a lot." Being shown for something good is the reward; being shown for crashing would put people off.

## 2026-12-18: Players are called "Schusslers"
- **Decision:** our players are **Schusslers** (one player: a Schussler). "Players" is fine too, mixed in; **never "skiers"** for players (user). Applies to everything players see: game, recap video, captions, posts. Likewise (user, 2026-12-22): buttons say **"Schuss it"**, never "Ski it".
- **Why:** the user's call, a name for the community.
- **Done 2026-12-18:** leaderboard ("Schusslers today", column PLAYER), profile ("SCHUSSLER · SINCE …"), sign-in boxes ("your Schussler"), settings ("Next player's ghost"), title hints ("4+ players"), the recap's counts and title cards (mixing Schusslers and players), the name given after reports ("Schussler 1234"). Code names (`sim/skier.ts`, the skier model) and image descriptions of the cartoon skier stay.

## 2026-12-16: Every day gets a theme; new corners, features and a repeat check (generator 16)
- **Decision:** all of: day themes (8, no repeat within 3 days), new corners (switchbacks, tightener, wiggle, berm, fork), steepness that changes along the run, drift across the mountain, rollers, gap jumps, jump/lake finishes, ice arches, chairlift, and a reroll when a day shares 3+ of 5 traits with the last 3 days.
- **Options:** only new corner types (would still average out over ~10 sections); only a repeat check (rerolls the same recipe).
- **Why:** user: yesterday and today "look very similar … way too similar". A theme changes the whole recipe, so days differ even with the same pieces.
- **Physics:** three new rules that only switch on where a track has the feature (berm grip ×1.6 and turn ×1.3, roller hops ≤ 3 m/s with no boost, pit landing keeps 60% speed). User: keep them "as long as it doesn't mess up anything for today" (verified: old tracks and real runs replay identically).
- Regenerated from 2026-12-17; today and earlier unchanged.
- Ice arch → wooden ski bridge (the arch read as a pipe) → removed (user: the bridge didn't look good either). Set pieces are now the chairlift and fork signposts.

## 2026-12-14: The supporter pack goes on sale
- **Decision:** live at $4.99, right after Stripe verified the account. A "Coming soon" button was considered for the wait and dropped.
- **Key:** a restricted Stripe key that can't move money out, instead of full access.

## 2026-12-13: More effect trails, free in the globes
- **Decision:** Crystal and Storm (legendary), Bloom, Bubbles and Confetti (epic) join the globe pool (59 → 64). Blaze stays in the supporter pack.
- **Why:** user, about Blaze: "that's an insane looking trail. We need more trails in the game like that, just for free."

## 2026-12-13: Supporter pack = the Phoenix set
- **Decision:** one payment of about $5: a flame by your name, the Blaze trail (real flames) and the Phoenix outfit (helmet, winged jacket, skis). Never in snow globes, never coins or speed. Look first, payments after the user approves it.
- **Why:** user: "go ahead, make it flashy". Fire stands out most on white snow and nothing from the globes looks like it. The wings fold while skiing so they don't block the view, and open in the air.
- **Status:** on sale since 2026-12-14 ([[Payments]]).

## 2026-12-13: The overlay page is private
- **Decision:** the page that makes the daily video is not part of the live site; it runs locally with `npm run video`.
- **Options:** an unlisted page on the site; a password.
- **Why:** user: not everyone needs to see it. A page that isn't there needs no protection.

## 2026-12-13: Overlay words use the game's own style
- **Decision:** no outlined, gold or all-capitals lettering in the video: everything is styled as in the game's screens.
- **Why:** user: it looked like a different, "AI" font.

## 2026-12-13: Overlay look: further back, thin trails, the winner at the end
- **Decision:** the overlay camera stands further back and trails are thin, both scaling with the number of skiers. The video ends on the winner (outfit, name, title, stats) before the top 3.
- **Why:** user: too zoomed in for a big crowd, hundreds of thick trails would look bad, and the end should show something about who won.

## 2026-12-13: The overlay video is made frame by frame
- **Decision:** encode each frame with the browser's `VideoEncoder` and write the MP4 ourselves.
- **Options:** live recording with `MediaRecorder` (the original plan; lost frames at the start and with big crowds); a muxer library (a new dependency).
- **Why:** no lost frames however slow the computer.

## 2026-12-11: New skins and a Poles slot
- **Decision:** of the 56 delivered items, 45 become globe prizes and 4 hair styles are free; 7 are dropped (the Foam finger after seeing it in game). A new Poles slot joins the outfit. Every item is rebuilt low-poly in Blender. List: [[Skins Integration]].
- **Options:** use the delivered files as they were (far too dense, several clipped or unreadable from behind); leave poles out.
- **Why:** user asked for liberties on weak items and approved the triage, including Poles and the two trail effects.

## 2026-12-10: Mandatory gates, no time penalty
- **Decision:** every gate must be passed, in order. Missing one puts you back just before it (facing it, low speed) while the clock keeps running; there is no time penalty any more. Fewer gates: about one per 5 s of skiing (≈ 8–12 per run). Shortcuts have no gates alongside them, only one gate before the split and one after the rejoin.
- **Options:** on a miss, go back up for it (finish doesn't count until all passed) or end the run; gates every ~2 or ~3 s; shortcuts with their own gates.
- **Why:** user: in the daily TikTok overlay, runs that skipped gates and rushed down would look like winners and the video can't show the penalty. With mandatory gates every finishing run took the same gates, so the fastest trail really is the fastest valid run.

## 2026-12-10: Jump boost carry
- **Decision:** after a boosted landing, drag is reduced for `AIR.boostCarry` 1.5 s (starts at `boostDragMul` 0.4×, fades back to 1), and the boost itself is bigger (+8% + 20%/s of air, max +30%). New sim state field `boostTicks`.
- **Options:** only a bigger instant boost. Measured: even +40% saved only ≈ 0.25 s, because the extra speed sits above top speed where drag is strongest; it also made cliffs nearly worthless.
- **Why:** user: jumps hindered or gave no clear advantage. Measured before: −0.07 to +0.07 s per jump (the kicker ramp climb costs ~8 km/h, no slope push in the air, the boost drained in a second). Now ≈ +0.3–0.4 s for every jump size. Saved best runs from older physics no longer replay; the next finished run replaces them.

## 2026-12-10: Milestone 4 ghost choices
- **Decision:** the ghost of your best run is the same skier, see-through and tinted one colour, no outline. It leaves a faint coloured line (no spray, no grooves). Extras: a live gap readout next to the timer (green ahead, red behind), a ghost on/off switch in settings, and a "watch best run" replay button on the finish screen.
- **Options:** solid coloured skier or a simple marker; no ghost trail; the replay viewer could have waited for the Milestone 6 replay page.
- **Why:** user's picks.

## 2026-12-10: Moguls become separate bumps with lanes (generator 10)
- **Decision:** a new terrain setting `mogulShape: 'bumps'` keeps only the raised half of the old sine grid, squared, so bumps fade into flat snow: crests 7.5 m apart, 0.8 m tall. Old track files have no `mogulShape` and keep the egg-crate. Dec 10–20 regenerated; Dec 7–9 untouched. Mesh cells in mogul fields are split 3×3, with crack-free edges against plain cells, and each bump gets light/dark vertex shading by sun direction (`LOOK.mogulShade`).
- **Options:** only widen the old spacing (still no flat lanes, every spot a bump or dip); random scattered bumps (harder to keep deterministic and readable); a finer mesh everywhere (too many triangles for phones).
- **Why:** user: moguls blend in (look flat until you hit them) and there are too many to swerve between. The 2.5 m mesh also flattened 5.5 m bumps.

## 2026-12-10: Pole shaft recoloured light silver
- **Decision:** the pole shaft is light silver (`SKIER_POSE.poleShaftColor`, set in code over the GLB colour) instead of dark navy.
- **Options:** move the inside pole outward in Tuck_L/R in Blender and re-export; rotate the hand bone in code during tucked turns.
- **Why:** the user saw the yellow basket "always on top" of the body. A depth test showed it wasn't a rendering bug: in Tuck_L/R the inside pole really crosses in front of the leg, and the navy shaft vanished against the navy pants, leaving a floating ring. The user picked the colour fix.

## 2026-12-10: Sounds are generated in code (Web Audio), personal best per track version
- Sounds: filtered noise and oscillators via Web Audio, no sound files and no new dependency (fast load). Options: CC0 sound files (bigger download, can swap in later).
- Camera shake only on real jumps (≥ 0.3 s air): measured mogul hops land as hard as small jumps and would shake constantly.
- Personal best key = date + seed + reroll, so a rerolled track starts a fresh best.

## 2026-12-10: Trees and rocks = designer props kit, picked by scenario in the renderer
- Use the 10 tree + 6 rock types from the props kit (`art/props/`), generated in code (`src/render/props.ts`) rather than loaded as GLBs: smaller download, every seed available, one baked instanced mesh per variant.
- The look is chosen **only in the renderer**, from the obstacle's position and terrain zone. Track files and the sim are unchanged, so old tracks and replays stay valid and the generator version didn't change. Options: add a `variant` field to the track JSON (would need a generator version bump); pick at random per load (not the same for everyone).

## 2026-12-10: Milestone 3 ground rules
- **Countdown:** full 3-2-1 only on the first run; restarts go straight to a quick GO (keeps restart < 0.5 s). Options: fast countdown every time; no countdown.
- **Splits and personal best in M3:** save the personal best and best splits locally now, green/red split colours now. (User: "easy enough to just do them here.") M4 adds replays and ghosts on top.
- **Mobile:** portrait first. Touch: hold left/right half to steer, **drag down to carve, drag up to tuck** (replaces "both halves = tuck" from the brief).
- **Art direction: A · Pop Alpine** (bold primaries, deep blue sky, Mario Kart sunny). Four mocks were built at `/mocks.html`; user: the other three are "completely horrendous… not even real colors". Mock A was washed out (lights far too bright, white snow lost all shape) and the HUD was unreadable on snow: fixed in the real build (lighting levels in `src/render/look.ts`, outlined HUD text).
- **Skier = Claude Design "Classic" pill skier** (2026-12-10): built from the handoff in `art/skier/`, exported to `public/models/skier/`. Modular cosmetics: every part rigidly parented to one of 12 bones; variants are separate GLBs. Jacket arm splay is applied at runtime on the shoulder bones. No ski poles.
- **Skier and trees: made in Blender** (user, later the same day), exported as glTF; no ski poles. Rocks stay code-built for now.
- **Defaults agreed (no objection):** low-poly skier/trees/rocks built in code (no asset downloads, modular skier for future cosmetics); inverted-hull outlines; sounds synthesized with Web Audio; mobile performance caps.

## 2026-12-10 (later): Middle gravity, little mogul hops
- **Decision:** gravity 20 (between the old 16 and 26). Moguls: take-off speed capped at 2.2 m/s and 4× gravity while airborne over them → many short hops, soft landings, no boost. Camera height/look point smoothed (0.12 s).
- **Options:** grip that keeps you on the snow (tried: all-or-nothing, either 0 hops or 1.5–4 m launches).
- **Why:** user: with grip "you don't jump at all… your camera's just shaking"; wants "little hops on the moguls" and airtime between the old and the 26 m/s² version.

## 2026-12-10: Heavier air gravity; moguls keep you on the snow (superseded the same day)
- **Decision:** air gravity 16 → 26 m/s², jump boost rescaled to air time (boostMinAir 0.25 s, +14%/s) so jumps pay the same. Mogul fields add 0.4 m to the stick gap (you ride the bumps). Ordinary bumps soak up 3 m/s of launch speed; kickers keep full launch.
- **Options:** only more gravity (measured: moguls still 86–99% airborne at 90–120 km/h with any gravity up to 28, the bumps curve away faster than any gravity); smaller/longer moguls (lose the mogul feel).
- **Why:** user on Wednesday's moguls: "so much airtime… you don't really even get to bump", and "the gravity of our game is way too floaty overall".

## 2026-12-10: Terrain types (overhaul stage B), plus a ridge type
- **Decision:** stretches of the course (90–180 m) get a terrain type: forest trail (narrower, dense trees up to the edge, walls), mogul field (regular bumps, nothing on the piste, no kickers), open bowl (1.8× wide, sparse obstacles, walls), narrow chute (half width, steep walls, rocks on the walls only), and **ridge** (0.45× width, cliff drops on both sides 1.5 m past the piste, zero obstacles). 1–4 per day, by difficulty; chutes from difficulty 0.4, ridges from 0.25, moguls from 0.2. Ridges, chutes and bowls stay off hairpins and shortcuts.
- **Options:** terrain types as whole-day themes; ridge as a variant of the existing cliffside edges.
- **Why:** user asked for the four types, and added the ridge: "no trees or rocks… cliffs on both sides… the difficulty comes from just not falling off the sides".

## 2026-12-10: Shortcuts are hinted, not signposted; skipped gates are shown
- **Decision:** no big "SHORTCUT" sign or orange entrance poles. The entrance is hinted by faint ski tracks of earlier skiers peeling off into it and one small wooden stake. The 3 skippable gates keep their small orange caps. Taking a shortcut shows "Shortcut! Skipped N gates"; the finish screen says "Skipped N gates (shortcut)".
- **Options:** keep the sign; no hint at all; require gates on the shortcut path.
- **Why:** user took Tuesday's shortcut and thought the game had forgotten missed gates (skipping is legal but nothing said so). User wants the shortcut "more subtle… but there should be some hint".

## 2026-12-10: Track generation overhaul: sections, corners, terrain types
- **Decision:** courses are built from sections (like racing-game track pieces). Corner types: hairpins, S-curves/chicanes, long sweepers, straights. Terrain types: forest trail, mogul field, open bowl, narrow chute (plus the current groomed piste). The route becomes a free 2D path so real hairpins/switchbacks across the slope are possible.
- **Options:** keep the x(z) route and fake hairpins with the tightest swerves (less work, less dramatic).
- **Why:** user: tracks feel like "a straight line down to the bottom, and then there's just obstacles in the way"; wants traditional racing corners and varied terrain.

## 2026-12-10: Planning validation bot + gate repair (generatorVersion 6)
- **Decision:** replace the reactive bot with a planner (racing line through gate windows + speed profile from curvature and grip + backward braking pass). If the bot only misses gates, move those gates towards its line (up to 3 rounds) instead of rerolling. Shortcut rule: save ≥ 0.5 s (no upper limit). Time tolerance tightened to 90–110% of target.
- **Options:** keep patching the reactive bot (more caution levels, more rerolls).
- **Why:** the reactive bot's time varied ±2 s on the same line, so shortcut checks passed by chance and hard days needed 30–50 rerolls. Now 53 of 56 test dates pass first try, none fail; the bot's time is a usable par.

## 2026-12-10: Jump boost grows with air time
- **Decision:** boost = 4% + 8% per second of air beyond 0.35 s, max 20%. Replaces the flat +6%.
- **Why:** user: the longer you're in the air, the bigger the boost should be.
- **Knock-on:** bigger boosts plus the +20% speed made the main-route detour beside shortcuts too sharp for the validation bot; shortcut spans scaled ×1.19 ([130, 200] → [155, 240] m), generatorVersion 5.

## 2026-12-10: Top speed +20%, tracks scaled to match (generatorVersion 4)
- **Decision:** drag 0.02 → 0.014 (normal ≈ 116 km/h, tuck ≈ 151 km/h). The generator's expected speed 21 → 25 m/s and bend spacing ×1.19, so gates and bends keep the same rhythm in seconds.
- **Why:** user: hits max speed too often, "it's just fun to go fast". Without scaling, the faster skier met bends and gates sooner and the bot failed most hard days.
- **Bot:** its safe bend speed now also respects grip (v²/r ≤ 0.85 × gripAccel); above the old top speed a full-lock turn skids. It also steers in the air now that air steering turns your direction (hands off, it drifted off line).

## 2026-12-10: Admin day picker only in dev or with ?admin
- **Decision:** the track picker shows when running `npm run dev` or when the URL has `?admin`; a normal production visit never shows it.
- **Why:** the user wants to try every generated map easily; players should only see today's. No login or real admin auth yet (accounts are out of scope); `?date=` already worked before, so this exposes nothing new.

## 2026-12-10: Jumps = always a small boost, simple air steering
- **Decision:** every jump (≥ 0.35 s of air) gives +6% speed on landing, with no landing losses. In the air you only steer left/right (0.5× the ground turn rate), and steering turns your direction of travel too.
- **Options:** first built a pitch model (W/S tip the skis, landing graded on pitch and slip, boost up to +15%, bad landings cost speed, an in-air gauge). The user tried the idea and found it too complex.
- **Why:** user: "keep it simple… it should always just give you a small speed boost every time you take a jump."

## 2026-12-10: Shortcut taken = nearer its line than the route's
- **Decision:** at the shortcut's decision line you've taken it if you're closer to its centre line than to the route's. The old extra rule (inside its corridor, ±4–6 m) is gone.
- **Why:** drifting out of a narrow gully at the decision line turned every gate along the detour into a penalty: the likely cause of "forced to miss ~4 gates" in playtest 2.

## 2026-12-10: Closer gates, 3 per shortcut (generatorVersion 3)
- **Decision:** gates 1.1 s apart (was 1.3), offset [2, 4.5] m (was [3, 8.5]), no extra push-out beside shortcuts; each shortcut detour gets exactly 3 skippable gates; spacing restarts after a jump landing or shortcut instead of dropping gates. Detour bulge [30, 40] m (was [26, 36]) so shortcuts still save time. Landing zone [40, 50] m by difficulty.
- **Options:** 2 gates per detour (left 100+ m gaps); landing zone 30 m (bot missed the gate after a jump while landing).
- **Why:** playtest 2: gates too far apart and too far off the line, and a shortcut made you skip 5–7 gates.

## 2026-12-08: Missed gate = +1.5 s
- **Decision:** lowered from +2 s to +1.5 s (user's call after the first M2 playtest). Skipping a gate on purpose for a faster line is allowed and part of route-finding.
- **Options:** +5 s (skipping never pays), +3 s, keep +2 s.

## 2026-12-08: Cliffside mountain, mixed by day; fall = respawn at the last gate
- **Decision:** the course is split into sections with a wall or a drop on each side. Easy days are mostly a mountainside with one drop; hard days get ridge sections (drops both sides); some easy sections are plain valleys. Past the drop edge the ground falls ~70 m. Skiing more than 2.5 m past the edge = fall: ~1 s of falling, then respawn just past the last gate reached, at 6 m/s, with the timer still running.
- **Options:** pure cliffside, pure ridge; respawn every ~5 s, only at split lines, or at every gate (chosen: every gate, forgiving).
- **Why:** the user pictured a cliffside with a risk of falling off, not a valley. The bot validation also fails a track if the bot falls.

## 2026-12-08: Harder tracks
- **Decision:** narrower gates (10 → 6 m), gates further off the line, 2–5 jumps (±1 per day, heights vary per jump), denser piste obstacles on hard days (1/900 → 1/260 per m²) with a tighter clear line. The generator then skis every line with the bot and removes only the obstacles it hits, so a clean line always exists. Shoulders before a drop keep only 15% of the off-piste trees so edges stay open.
- **Why:** user found the first tracks far too easy: too few obstacles and jumps.

## 2026-12-08: Shortcuts = main route detours, with skippable gates
- **Decision:** the generator picks shortcut spans first, then swings the main route out into a wide detour there (`bulge`); the shortcut keeps the direct line (straightened). Gates along the detour can be skipped without penalty by whoever takes the shortcut. "Taken" = crossing the shortcut's widest point nearer its centre line than the route's; gates before that wait (pending) until it's decided.
- **Options tried:** shortcuts cutting existing bends (saved ~0 s or lost time: the gentle bends are nearly straight); no gates alongside shortcuts (main route was then *faster*).
- **Why:** the brief wants shortcuts that save 1–3 s if clean. The bot measures each shortcut and the track is rerolled unless every one saves 0.5–3.5 s and is clean.

## 2026-12-08: Cliffs are drop-offs, landing loss by angle
- **Decision:** cliff = the ground falls away at an edge and recovers over 60 m (no run-up ramp), with soft sides. Landing loss depends on how much steeper you fall than the slope you land on (`landTolerance`, `lossPerSlope`), plus a sideways-landing loss. Speed is fully kept in the air (no air drag). Air steering is weak (0.2) so mid-air steering can't easily ruin landings.
- **Why:** first versions made every jump cost 25–50% of speed (speed-based impact, air drag, kicker run-ups that slowed you), contradicting "speed is kept in the air".

## 2026-12-08: Validation bot with caution levels
- **Decision:** the bot aims at the inside of each gate, steers by its velocity, brakes for turns it can't make (radius model), and retries at lower "caution" speeds before declaring a track unskiable.
- **Why:** the bot must prove a track is finishable, not race it; a single fast bot rerolled good tracks.

## 2026-12-08: Track format and world
- **Decision:** `src/track/types.ts` defines the JSON. Route and shortcut lines are sampled `x(z)` paths (monotonic downhill). Terrain = base grade + noise (calmer on piste) + valley rise off-piste + walls, built by `createWorld(track)` in `src/sim/world.ts`, shared by game, bot and Node. Physics constants stay in `src/config.ts`; terrain shape comes from the track file, so old tracks keep their shape when the generator changes.

## 2026-12-08: Skiing backwards allowed
- **Decision:** forward speed along the skis may go negative, so facing uphill slides you down backwards. Grip, drag, skid and the slip limit work in both directions. On by default (`allowBackwards`), with a `switchGripMul` knob (1.0 = no penalty).
- **Options:** keep clamping to forwards only (you just stopped when facing uphill).
- **Why:** user request; stopping dead felt wrong, and it costs almost nothing in the model.

## 2026-12-08: Slip-angle limit and carve ramp-in
- **Decision:** the skis can only point up to a max slip angle away from the direction of travel (bigger while carving); steering into a slide fades out near the limit. Carve strength ramps up over 0.3 s.
- **Options:** only lowering carve numbers (didn't stop the spin), reducing turn rate while skidding.
- **Why:** user feedback: carve made turning and stopping too easy. Measurements showed the skis could spin 450°+ while the skier slid, i.e. an instant pivot. The slip limit makes direction change only as fast as grip allows.

## 2026-12-08: Steering by speed-dependent radius
- **Decision:** full-lock turning radius = `radiusMin + radiusGrowth × speed²`; turn rate = speed ÷ radius, clamped. Tuck and carve scale the radius, so they follow the same speed curve.
- **Options:** the earlier turn-rate blend (capped at 26 m/s, flat multipliers for tuck/carve).
- **Why:** user feedback: turning should depend on speed throughout, not feel like three fixed radii. Radius ∝ speed² also keeps lateral grip demand roughly constant at high speed, so skids stay predictable.

## 2026-12-08: Skier model = heading + planar velocity with a grip budget
- **Decision:** skis have a heading; velocity is split into along-ski and sideways parts each tick. Grip removes up to `gripAccel` of sideways speed per second and turns it into forward speed (≈ no loss); anything over that is a skid that bleeds speed. Carve = higher turn rate + less grip + brake.
- **Options:** pure "velocity follows heading" (no skid possible) or a full friction model (harder to tune).
- **Why:** gives grippy arcade turning with a natural skid on hard turns at speed, using a handful of tunable numbers.

## 2026-12-08: Timer and finish
- **Decision:** the skier stays frozen at the start until the first input; finish time uses sub-tick interpolation at the line (still deterministic).
- **Why:** brief says the timer starts on first input; sub-tick times avoid lots of ties on the leaderboard.

## 2026-12-08: Run the sim in Node without extra packages
- **Decision:** `node --experimental-strip-types` runs the TS sim directly; no `tsx`/`@types/node`.
- **Why:** no new dependencies; keeps the sim provably free of browser/Three.js code.

## 2026-12-08: Project vault is the source of truth
- **Decision:** All design, progress and tuning notes live in `vault/`. `CLAUDE.md` is only the starting brief and working rules.
- **Why:** one place to keep current; the brief stays as written.

## 2026-12-08: No AI attribution in commits/PRs
- **Decision:** `.claude/settings.json` sets empty commit/PR attribution. Commits use the user's own git identity.
- **Why:** user's rule in the brief.

## 2026-12-10: Missed gate voids the run; Backspace = back to last gate
- **Decision:** missing a gate no longer teleports you (user: it felt wrong). The run is marked void with a banner; you can keep skiing, but the finish shows VOID and isn't saved. New control **Backspace** (touch: ⚑ button) puts you just past the last gate passed, any time, clock running; it clears the void. It's a recorded input bit (`INPUT.RESPAWN`) so replays reproduce it. The next gate stands out (1.5× flags, solid line, bobbing yellow arrow, red when void).
- **Options:** auto send-back (previous version, rejected by the user); respawn at split checkpoints (too far apart with 1–3 per run, so gates act as the checkpoints).

## 2026-12-10: Daily reset at midnight Eastern; display names filtered
- **Decision:** the day rolls over at midnight US Eastern time (America/New_York, follows daylight saving: 05:00 UTC in winter, 04:00 UTC in summer). Everyone worldwide plays the same track until then. Display names go through a basic offensive-word filter.
- **Options:** midnight Pacific, midnight UTC (user chose Eastern). Until now the game used the player's local date.

## 2026-12-10: Accounts: anonymous first, optional sign-up later
- **Decision:** no forced sign-up. On first visit the game quietly creates a Supabase **anonymous account**; the player only picks a display name. Runs (and later cosmetics/coins) belong to that account. When the shop arrives, a "Save your progress" button upgrades the same account to email/Google so nothing is lost; real-money purchases will require that upgraded account.
- **Options:** forced sign-up (hurts the tap-from-TikTok-and-play hook); random device ID only (would need a migration once accounts exist, and gives the database no real identity to check). Downside accepted: until upgraded, clearing browser data or switching device loses progress.

## 2026-12-10: Renamed Skidle → Schussle
- **Decision:** the game is now called **Schussle** (from "schuss", skiing straight downhill fast). Changed: page title, package name, CLAUDE.md, vault. Kept on purpose: localStorage keys (`skidle.*`, so saved bests/ghosts/settings survive), model and file names (`skidle_rig.glb`, art scripts), the debug global `window.skidle`, and the local repo folder. The user renamed the GitHub repo to `SaafiRahman/Schussle` the same day; the local remote now points there.

## 2026-12-10: Leaderboard design (Milestone 5)
- **Decision:** players are asked for a name only after their first valid finish (not before playing). Only your best per day is stored (with its inputs, for replays and the overlay video); a best is posted when set and retried later if offline. The board shows the top 100 plus your own row; the finish screen shows "Today: #N of M". Ties go to whoever set the time first. Supabase's library is lazy-loaded so the first run isn't slowed. No server-side replay verification yet (out of weekend scope).

## 2026-12-10: Weather is visual + fresh snow, never handling
- **Decision:** new weather: snowing, blizzard, fog, night, in combinations (e.g. snow + fog, blizzard + night). Weather changes what you see (falling snow, sky, light, view distance; blizzard ~10–115 m) and, on snowy days, the generator adds **powder patches** on one side of the piste (a groomed lane stays open). The skier's handling never changes. Weather comes from the date only (rerolls keep it) and uses its own random stream, so courses are identical to generator 11. Sunday chaos picks one heavy combination.
- **Options:** weather changing handling directly (more slide, slower, wind push): rejected, it makes players relearn the feel every few days. Wind gusts kept as a possible later Sunday twist.

## 2026-12-10: UI direction "Sunny dock"; mountain names; menu first
- **Decision:** UI follows Claude Design 9a–9d (light glass dock, Sofia Sans, no dark panels). The game opens on a menu (9a, not 9b); SKI IT runs a 3-2-1, restarts stay instant. Every day gets a mountain name from the date (`src/track/names.ts`), stored in the track file; "Day N" from `UI.dayOne` (replaced by the date, 2026-12-12). Coins pill left out (no coins yet); Customize shown disabled.
- **Options:** 9b menu with a top-3 card (user chose 9a); names stored only in code (chose the file too, so the replay page and old tracks agree).

## 2026-12-10: Ground can't launch you faster than its slope
- **Decision:** the upward speed you get from the ground (and from landing) is capped by the slope at your speed (`AIR.maxClimbSlope`, `AIR.climbSlack`). Fixes sky-high launches off kicker back faces, drop edges, steep walls and the fence.
- **Options:** crash on hitting a step (more punishing, more code); smoothing the kicker/drop shapes (changes tracks). The cap leaves normal runs identical (bot times unchanged on every track).

## 2026-12-10: Cone tree hitboxes; falls judged by height in the air
- **Decision:** trees collide as cones (narrowing to the top) measured from the tree's base, not 6 m cylinders. In the air you fall off a cliff only once you're 3 m below the nearest piste, so a jump that clears a gap counts.
- **Options:** per-model tree heights (the sim doesn't know the drawn model; would need the generator to pick tree types); a fixed "no fall while airborne" (would let you hover over the void until landing far below).

## 2026-12-10: Scenery beyond reach is render-only
- **Decision:** the background (mountains past the fence, the cliff face below the fall line, the valley and far ranges) is drawn from a render-only height function; wherever the skier can go, the drawn ground is exactly the sim's. Walls in reach keep their shape but are coloured as rock bands.
- **Options:** changing the sim's off-piste terrain (would change tracks and replays); a painted skybox backdrop (flat, doesn't match the course).

## 2026-12-10: Course furniture style
- **Decision:** arches over gates (numbered banner, padded pylons), lit split totems, a named start arch and a dark checkered finish arch with chase lights. Inspired by racing-game checkpoints but in the Pop Alpine palette (gate red/blue, ink navy, sun yellow), with no copied shapes or branding.
- **Why:** the old flags and plain red finish posts didn't read from a distance or feel like a race; banners also show progress (gate number) in the world.

## 2026-12-10: Run lengths raised (generator v13)
- **Decision:** players should take ~25–30 s on the easiest day and ~40–50 s on Saturday. Weekday bot targets raised to 36–56 s (players are ~20–25% faster than the bot). Future days (Dec 11–20) regenerated; past days and today left unchanged so their times and replays stay valid.
- **Why:** the user found the short days under 20 s, too short.

## 2026-12-10: Gates and splits drawn as holograms
- **Decision:** anything you ski through (slalom gates, splits) is a see-through projection from a small solid emitter; things beside the piste (start/finish arches, trees, rocks) stay solid.
- **Why:** gates were never colliders, but solid posts looked like they'd crash you. The see-through look tells players they can go straight through.

## 2026-12-10: Full "Sunny dock" UI built (turns 10–11)
- **Decision:** every screen from the handoff except Customize. Watch replay plays the run you just finished (not your best); the leaderboard gets "Race #1's ghost" via a new `top_run` SQL function; two volume sliders are Ambience (wind, hiss) and Effects, since the game has no music. Touch hints say "drag up = tuck" (the real control), not the mockup's "both = tuck".
- **Why:** the user asked to implement the finished redesign; Customize needs the economy, which the brief keeps out of scope.

## 2026-12-10: Customize screen built, free for now
- **Decision:** cosmetics are wearable now, all free; coins, prices, locks and cases stay out until asked. Trail styles are colour patterns on the existing grooves (no particles).
- **Why:** user asked for the Customize screen from the redesign; the brief keeps the economy out of scope.

## 2026-12-10: Mountains are rock with snow; bobble hat dropped
- **Decision:** everything beyond the skiable snow (scenery and the rising valley walls) is coloured as rock with snow on ledges and tops; the bobble hat is removed from cosmetics.
- **Why:** user feedback: the mountains read as white snow slopes, and the bobble hat looked bald and duplicated the beanie.

## 2026-12-11: Economy and profile come before deploy
- **Decision:** build ghost skins, daily medals, currency, shop, cases, titles and a profile page before M7 deploy.
- **Why:** user wants them at launch (profile and unique ghosts for the TikTok video). Overrides the brief's "out of scope for now".

## 2026-12-11: Medal times, currency name, saving
- **Medals:** set per track from the bot's time (generator writes them into the track file). Option not taken: rank against other players (top x %).
- **Currency:** called "coins" for now (may be renamed). "Gold" was rejected because it clashes with the gold medal.
- **Saving:** coins and items live on the same anonymous Supabase account as the leaderboard; clearing browser data loses them. Accepted for launch; real login later.

## 2026-12-11: Medals from a gentle bot formula
- **Decision:** gold = the bot's time (plus 35% of shortcut savings back on days with shortcuts); silver and bronze are fixed steps above gold. See [[Tuning]].
- **Options considered:** fixed ratios under the bot (too hard on easy days); author times like Trackmania (user skis each day first; built, then dropped by the user); medals from the leaderboard (needs players).
- **Why:** user wants medals reachable by many players, especially on easy days with nothing to cut.

## 2026-12-11: Coins are paid by the server
- **Decision:** the database pays every coin reward (inside `submit_run` and `settle_rewards`), logged once per user/day/reason; the game only shows them. Medal times for rewards come from `day_medals` (uploaded with `npm run medals:sql`), falling back to the first submitter's times.
- **Why:** a balance kept in the browser could be edited; the server can at least enforce one payment per reward. Run times themselves are still trusted (server-side replay checks are an open question).

## 2026-12-11: No launches off natural ground
- **Decision:** the slope push is capped at grade 1.2 (`SKI.maxPushGrade`), and nothing but a kicker can send you up faster than 4 m/s (`AIR.maxNaturalLaunch`), on take-off or landing.
- **Why:** user found cliff edges at an angle gave "super speed" and huge airtime (26.6 s vs a 46 s bot on Dec 20). Both caps sit above anything normal skiing touches, so bot times and replays are unchanged.

## 2026-12-11: The shop is cases only
- **Decision:** skins can't be bought directly (not yet); every skin except the starter outfit comes from cases at 150 coins. Server rolls (`open_case`), duplicates refund coins, pity 10 for epic+. Colours stay free.
- **Options:** direct buying by rarity price (built, then dropped by the user); only rare/epic in the pool; locking colours.
- **Why:** user: "I want the shop to basically only be like the case opening skins… All the skins should be part of the pool." Small pool for now; more skins to come.

## 2026-12-11: Titles are earned, server-checked
- **Decision:** titles come only from achievements (days, streaks, golds, top 10%, podiums, wins, an epic, every skin), computed on the server from real records; never in cases. Cases live inside Customize (user: "shouldn't be its own thing in the main menu").
- **Why:** user picked achievements so a title means something when shown on TikTok.
- **Addendum (same day):** titles also come from run stats (airtime, speed, shortcuts, clean runs, crashes …) and **unlock mid-run with a toast** (user request). The game sends per-run stats (`log_run`); trusted like run times, with caps.

## 2026-12-11: Six difficulty levels on the badge
- **Decision:** the badge has 6 pips, one per level: EASY, MEDIUM, TRICKY, HARD, EXPERT (Mon–Sat, from the day's difficulty split into 5) and CHAOS (always Sunday, all 6). Colour per level, green → red at expert, chaos purple (`UI.difficultyLabels` / `difficultyColours`).
- **Why:** user: chaos showed 4 pips of 5 though there are 6 levels; wanted one pip per level and colour by difficulty.

## 2026-12-11: Cases become Snow Globes
- **Decision:** the loot box is a snow globe you shake (user picked it over gondola, ski locker, gear drop). Names in code/DB stay "case".
- **Why:** user: "a case isn't fitting for a skiing theme."

## 2026-12-11: Every skin is recolourable
- **Decision:** all gear items, at every rarity, keep the player colour swatches, and the main material must cover most of the item. At least 8 of every 10 trails are recolourable; fixed-colour trails are only for ideas that *are* their colours (Rainbow, Aurora).
- **Why:** the user wants colour choice on (almost) every skin, as it is now. Colour × item combinations are what make skiers unique, more than raw item count. Written into `art/skins_brief/README.md`.

## 2026-12-11: Free colours plus rare finishes (not Rocket League painted drops)
- **Options:** Rocket League style painted drops (colour locked to each pull) / free colour choice / both.
- **Decision:** both. The standard palette stays free on every owned item. Globes can also roll rare **finishes** (Gold, Chrome, Midnight, Frost, Neon) that unlock as extra colours on that item. Build it after the new skins are wired in.
- **Why:** locked colours feel bad (right item in the wrong colour) and cut down uniqueness. Finishes give a status symbol to chase and make collecting last longer without taking anything away.

## 2026-12-11: Database updates are pushed by a script
- **Decision:** `npm run db` (`scripts/db-push.ts`) regenerates `shop.sql` and `medals.sql`, then runs every changed SQL file (schema, shop, medals) through the Supabase Management API with a personal access token from `.env.local` (git-ignored). It runs by itself after `npm run gen` (`postgen`). Without a token it does nothing.
- **Options:** keep pasting into the SQL Editor (user: inconvenient); the Supabase CLI with migrations (new tool, more setup); the `pg` package with the database password (new dependency, and a more powerful secret).
- **Why:** no new dependency (plain `fetch`), and every SQL file is safe to run again. Later, a GitHub Action can run the same command on deploy with the token as a secret.

## 2026-12-11: Mountain view in replays
- **Decision:** replays get a Chase / Mountain camera switch. Mountain view looks down from high above and uphill, follows the skier slowly, and draws the run as a bold ribbon in the trail colour with a marker over the skier. It's the planned look of the overlay video (M6), built now for your own replays.
- **Options:** a fixed camera showing the whole course (the skier is too small to follow in a landscape window); the high camera following the skier (chosen).

## 2026-12-12: Finishes go on the trim, not the whole item
- **Options:** a finish repaints the main colour (built first) / a finish only on the secondary parts (chosen).
- **Decision:** the main colour always stays the player's; the finish replaces the trim colours. Colour and finish are picked separately.
- **Why:** user: "It should be like a flare, like a little accent, not replacing the full color of it."

## 2026-12-12: Vercel, at schussle.com
- **Options:** Vercel / Netlify / Cloudflare Pages (no traffic cap).
- **Decision:** Vercel, deploying from GitHub. Domain **schussle.com** bought at Spaceship (cheaper), keeping Spaceship's nameservers with Vercel's A and CNAME records.
- **Watch:** free plan has 100 GB a month (very roughly 150,000 first visits) and may not allow selling things; move to Pro before that.

## 2026-12-12: Titles have rarities, and replays show who it is
- **Decision:** titles use the cosmetics' tiers: 8 common, 9 rare, 8 epic, 5 legendary (Unstoppable, Golden Touch, Champion, Dynasty, Collector). The tier only sets the look. Name and title float over the skier in replays and over #1's ghost.
- **Why:** user: "titles should be cooler, especially the rarer ones"; tiers were set by how hard the title is to earn.

## 2026-12-12: Two ghosts: your best and the next skier up
- **Decision:** every run shows your own best and the skier directly ahead of you on the leaderboard, picked automatically; each can be switched off.
- **Why:** user's idea: there's always a reachable next target, not only yourself or #1.

## 2026-12-12: Tutorial = a hand-made bunny hill
- **Decision:** a short custom course that teaches one control at a time, offered in a popup on the first visit, never forced, with no leaderboard. Finishing it once gives a title (Snow Bunny) and a free snow globe (user's request).
- **Why:** a friend of the user found the game hard at the start. Optional, because people from TikTok should still be able to play within seconds.

## 2026-12-12: Daily quests
- **Decision:** three quests a day, the same for everyone, small coins each and a free snow globe for all three (user's request). Goals come from each day's mountain, so none is impossible.
- Days that have started keep their quests when the list is regenerated.

## 2026-12-12: Slow hits aren't crashes
- **Decision:** below 25 km/h an obstacle nudges you round it. **Why:** players got stuck crashing into the same tree over and over.

## 2026-12-12: Everything slides
- **Decision:** the UI's motion theme is sliding, like the camera gliding between shots (user: "everything slides"). New panels slide in from their own side of the screen and back out; nothing just pops in. Use the "Motion" block in `style.css` for anything new.
- **Exceptions:** the 3-2-1, medals, split times and other pop-ups during a run keep their quick pop. Restarting stays instant.

## 2026-12-13: Four touch buttons on phones
- **Decision:** ◀ ▶ under the left thumb, Tuck and Carve under the right, replacing hold-a-half plus drag up / down.
- **Why:** user: phone controls still really hard after the one-thumb tuck. Considered slide-to-steer (gentle turns); the user pointed out the keyboard has no gentle turn either. The real gap was that tuck and brake were drags and shared a thumb with steering. Physics and replays unchanged.

## 2026-12-13: Optional email sign-in instead of a transfer code
- **Decision:** save progress with an email and a code (no password); Google maybe later. Playing stays account-free. 13+ only, asked neutrally. See [[Accounts]].
- **Why:** a lost transfer code means lost progress, and the supporter pack has to survive a new phone. Google sign-in usually fails inside TikTok's browser, where most players will come from.

## 2026-12-13: Streak rewards
- **Decision:** a streak popup after the first run of the day, a flame with the number at the top of the screen, and rewards: day 3 a free globe, day 7 Yeti helmet, day 10 Yeti jacket, day 14 Aurora trail; plus a free globe every 7th day of any streak. The skins only come from streaks. Coins per day unchanged.
- The listed gifts are once per player, the weekly globe once per week of each streak. **Why:** if day 3 paid again in every new streak, breaking a streak on purpose would earn more globes than keeping it.
- First built with Aurora at day 30; the user found that too long, so the last one is at two weeks. **Why:** user: wants an actual popup, a place on the screen for the streak, and real rewards "like a skin or a globe by day 7".

## 2026-12-13: Stripe with Managed Payments
- **Decision:** sell the supporter pack through Stripe Checkout with Managed Payments, $4.99 once, with a Supabase Edge Function as the server. See [[Payments]].
- **Options:** plain Stripe (cheaper, but sales tax in every country is ours to handle), Paddle or Lemon Squeezy (about 13 cents more per sale).
- **Why:** Stripe becomes the seller for tax, fraud and disputes. The user set up the Stripe account (Canada).

## 2026-12-14: The server skis every run again
- **Decision:** the game sends inputs only; an Edge Function replays them and sets the time and stats itself. `npm run check:runs` stays for looking back.
- **Why:** the user wants fake times closed before advertising. A replay takes a few milliseconds, so every run can be checked, not only the top ones.
- **Consequence:** after any change to `src/sim` or its numbers, `npm run run:deploy` has to run before the site goes out. `npm run build` stops if it was forgotten.

## 2026-12-14: Graphics drop by themselves on weak phones
- **Decision:** Auto by default, with High and Low in Settings. Only things that can change mid-run without a stutter are lowered. **Why:** TikTok will bring players with cheaper phones than the user's.

## 2026-12-14: No more dull days (generatorVersion 14)
- **Why:** the user found today's track too easy, with a shortcut that looked like the main path and a main path that didn't look like one. Both times on the board (23.13 and 23.51) were skied 93-94% in tuck without braking once: no corner forced you out of the tuck.
- **Layout:** easiest day is now difficulty 0.18 (was 0.1). Tighter corners, pistes 25-27 m wide (was 30-34), 30-50% of the course must be real corners, at least 2 ramps and 2 shortcuts a day. Shortcuts leave the piste sideways through trees, never straight ahead, and save 0.5-4 s.
- **Lined snow (corduroy)** is its own snow type on about 1 day in 4-5 (`GEN.corduroyChance`, `track.corduroy`, `SNOW.corduroy`), Dec 14 included: 10% less drag, 15% less grip. Plain white stays the default. **Rule from the user: if snow looks different, it plays different.** So shortcuts are drawn as the snow they ski as, too. (generatorVersion 15)
- **Look (every day, old tracks too):** bluer off-piste, taller and closer edge poles, yellow arrow boards on sharp corners.
- Dec 14 to Jan 31 regenerated. Dec 14's old times needn't be deleted: the board only shows runs on the current version of the day's track.
- **Week (the user's pick):** Mon Easy 0.18, Tue Medium 0.35, Wed Tricky 0.46, Thu Hard 0.68, Fri Tricky 0.55, Sat Expert 0.9, Sun Chaos 0.65. Dec 14 is a one-off Medium Monday the user played and liked: never regenerate it.

## 2026-12-14: Logo: yellow peak on top, slanted letters
- **Why:** the title was just small text in the game's own font. Picked by the user after eight rounds.
- **Turned down:** snowy and glossy 3D letters, mountains inside the letters (too busy, the title was hard to read), flat wordmarks with one trick (look like a company), sharp techno letters, a red sun (doesn't match the game).
- **Rule:** the name must read at a glance; one simple picture; the game's yellow (#ffc21a) and white.

## 2026-12-15: Listdle may show the game inside its page
- **Decision:** the security policy allows framing by listdle.com only (`frame-ancestors 'self' https://listdle.com https://*.listdle.com`; `X-Frame-Options: DENY` removed). Every other site is still refused.
- **Why:** Listdle's "embed" lets people play on the game's Listdle page. No logins with passwords or payments happen in the frame, so the clickjacking risk is small.
- **Inside Listdle:** saved data is kept apart from schussle.com (players sign in once there); the Listdle badge is hidden; buying the supporter pack opens Stripe in a new tab (Stripe can't be framed), and the game watches for the pack meanwhile. That tab says to go back to Listdle.

## 2026-12-15: Ask for a name after every run, gently
- **Decision:** while a player has no name, the name card shows after every finished run (not just the first and new bests), and pressing Ski again with it empty brings up a "Pick a name" popup. "Ski without a name" (Esc) or "Not now" on the card lets them go, for that run only. The old "Stay anonymous" (which hid the card for good) is gone.
- **Why:** new players skipped the small card, skied again, and never showed up on the leaderboard. The user wanted it pushed harder but never forced.

## 2026-12-15: Podium rewards are paid when the day closes, to everyone
- **Decision:** podium (5+ skiers) and top 10% (10+) rewards are paid to every player once a day closes (`settle_closed_days()` in `supabase/schema.sql`, set off by any player opening the game), not only when that player next opens the game, and with no one-week limit. The player is told when they next open the game, however long that takes (`coin_log.seen`); only days they skied can pay, so it's a day or two of news at most. (First built with news for the last week only; changed the same day.) Wins count toward Champion and Dynasty right away.
- **Why:** before, a player who stayed away more than a week lost their podium rewards and wins. The user: give it to them off screen, and tell them when they come back.
- **Unchanged:** the 5-player minimum for a win (it stops easy wins on empty days; the user can lower it to 3 if wanted).

## 2026-12-15: 18 more titles (49 in all)
- **Added:** Upper Half (top 50%, 4+ skiers), Contender (top 25%, 8+), Photo Finish (2nd, under 0.1 s behind), Bridesmaid (2nd three times), Thumbs of Steel (podium on a phone), Runaway (win by over 0.5 s), Back to Back (two wins in a row), Early Bird (ski in a mountain's first hour), Buzzer Beater (best set in the day's last hour), Chaos Tamer (Sunday gold), Expert (Saturday gold), Golden Week (gold Monday to Sunday), Snow Angel (crash in the first 3 s), Rewind (restart 50 times), Ice Skater (2 km on ice), Powder Hound (1 km in powder), First Try (gold on the day's first finished run), Ski Bum (500 runs).
- **User's changes to the proposal:** Runaway margin 0.5 s, not 1 s (gaps shrink as more people play); Buzzer Beater the last hour, not 10 minutes; Rewind counts restarts (unfinished runs), not going back to a gate.
- **Rewind stays at 50 restarts, made common** (user, 2026-12-15): regulars already have hundreds, so it's an easy one; it's live and people have it. Coins stay 50 (one player had already collected them).
- **Tuned:** Powder Hound 1 km (a bot run on the piste skis ~0–40 m of powder; ice ~40–160 m a run, so Ice Skater stays 2 km).
- **How:** leaderboard titles are worked out from closed days' ranks in `title_stats()`; the run checker now also counts early crashes and metres on ice and in powder (`src/sim/runStats.ts`, new `run_stats` columns), and stores each run's time and when it was first sent (First Try, Early Bird). New runs only for those: older runs have no time.

## 2026-12-15: Changeable keys (computer only)
- Settings' Controls card lists Steer left/right, Tuck, Carve, Restart and Last gate with up to 3 keys each; click one, press the new key (Delete removes, Esc cancels). A key used by another action moves over. Saved on the device (`skidle.keys`, `src/keybinds.ts`); Reset to defaults resets them too.
- Kept for the menus, can't be bound: Esc, Enter, Tab, M (mute), H (clean screen), F-keys. Space, L and the rest of the menu keys stay fixed.
- Every key hint (start hint, how to play, pause, restart/last-gate pills, bunny hill coach) shows your keys. Inputs to the sim are the same bitmask, so replays and the run checker are unaffected.

## 2026-12-15: Performance pass (render only)
- **Measured** (1280×720, mid-race): ~2.47 M triangles and ~530 draw calls a frame. Almost all the triangles were trees and rocks: 58 instanced prototypes, 3,823 props (~600 triangles each), every one drawn each frame over the whole 1.3 km mountain, plus their outlines, plus again into the shadow map.
- **Now:** each frame the props are culled tree by tree (view, fog distance) into their instanced meshes, and shadows come from shadow-only copies holding just the trees in the sun's shadow box (layer `PROP_SHADOW_LAYER`, only the sun's shadow camera sees it). Down to ~0.62 M triangles; draw calls the same. Looks the same. The /replay page doesn't cull (draws everything as before).
- In-race buttons (Restart, Last gate, Pause) no longer blur the game behind them (backdrop-filter redraws every frame); a more opaque white instead.
- A 4th graphics level for slow phones: 0.75 sharpness. Auto goes there only if the 3rd is still too slow; Settings' "Low" is now this one.
- **Mountain Cam shadow square fixed:** the sun's shadow box was ±25 m around the skier, and the mountain view sees far past it (its edge showed as a moving square). In that view the box is now ±140 m, centred 90 m uphill (`OVERVIEW.shadowBox`, `shadowUphill`), with a 2048 shadow map; back to ±25 m / 1024 in the chase view.
- **Benchmark (`npm run bench`, scripts/bench.ts):** Edge in the background on this PC's graphics card plays the bot's run of today's mountain as a replay (the same run every time), uncapped, and reports fps, slow frames, the game's CPU work per frame, draw calls and triangles; `--only pc|phone`, `--view mountain`, `--profile`. "phone" = 390×844 at 3×, CPU 4× slower, but still the PC's GPU, so it can't show triangle cost on a real phone GPU.
- **Measured before → after (bench):** PC 541 → 529 fps, CPU 1.35 → 1.40 ms; phone 100 → 98 fps, 7.0 → 7.2 ms; triangles 2,468k → 491k; calls 364 → 329. On the RTX 3070 Ti triangles are nearly free, so the win is for phone GPUs; the culling first cost ~12% more CPU until it stopped re-sending unchanged tree lists.
- **Profile (phone):** time is spread over three.js's per-object work (~300 objects a frame): fewer objects is the next lever (gates 11 meshes each, skier parts). Leads: `getParameters` 3.4% (a material marked changed every frame?), snowfall 3%.
- **GPU timing (bench `gpuMs`):** PC 1.33 → 1.05 ms with the tree culling. The phone profile's GPU time is only valid with `--cpu 1` (a slowed CPU makes the card wait, and that counts). Phone resolution 2× vs 1.5× (44% fewer pixels): same GPU time on the RTX 3070 Ti, so this PC can't show phone GPU costs. **Not shipped:** a 1.5× phone cap (unproven benefit, softer look; auto already drops slow phones to 1.5×). Next: measure on real phones.
- **Not done (next if still laggy):** gates are 11 hologram meshes each (~90 calls); 58 tree variants could be fewer; antialiasing and soft shadows are fixed at start (changing them needs a reload).

## 2026-12-15 Search result icon
- Google showed a grey globe instead of the logo. The SVG favicon was valid, but Google prefers a square PNG/ICO in a multiple of 48 px and is slow on new sites. Added `/favicon.ico` (16/32/48), `icon-48.png` and `icon-192.png` (rendered from `favicon.svg`), linked first in every page. Google picks it up on its next crawl (days to weeks; requesting indexing in Search Console speeds it up).

## 2026-12-15 Step log and save nudge
- **Step log:** to see where new players stop, every visitor's progress is logged anonymously (player number, step, day; source and device on 'open'), once per step a day, from the live site only. Steps: open, bunny_start, bunny_done, race_start, race_finish, race_2, race_5, race_10. Names come from `profiles.created_at`. Read it with SQL on `steps`; players can't read it. Options considered: Vercel custom events (no per-player funnel) vs our own table (chosen). The privacy page says so (the user asked whether it was needed: yes, the page promises updates when collection changes, and data tied to a player number counts as personal under GDPR).
- **Save nudge:** the user wanted a gentle "save your progress" prompt for players with many runs. Done as a note on the finish screen (not a popup, so Enter/Esc keep working): ≥ 15 finished runs or ≥ 300 coins, every 3 days, 4 times at most; the small once-a-day button stays for everyone else.
- **Bench:** blocks `*.supabase.co` (it was making anonymous users in the live database).

## 2026-12-15 Air poses and Customize drag
- **Tuck in the air:** air steering uses the ground turn rate, so tucking in the air steers 2.5× wider (a leftover, not designed). Kept (players already feel it; removing it would change every old replay), but now shown: untucked in the air the arms spread out for balance (`SKIER_POSE.airArmsOut` 28°, `airArmsForward` 20°), tucked the skier stays in the compact tuck (`airTuckKeep` 0.75). Before, both looked the same. Looks only.
- **Customize / Profile drag lag:** menus draw at `UI.calmFps` (30) to save battery; dragging the skier round wasn't an exception, so it always ran at 30 fps on every device. Now every frame while dragging. Bench: `--view customize|menu`, `--noblur`.

## 2026-12-15 Overlay video: day number, camera, no dots
- **Day number:** Day 1 = 2026-12-15 (`OVERLAY.dayOne`), counting up. Opening card: date · skiers, the mountain's name, then a big gold DAY N on its own line (the user: players like seeing which day it is); race eyebrow "Mountain · Day N"; results "Day N · date".
- **Zoom by section:** out on fast straights, in on bends and slow parts, wide enough for the top 3, a little in for jumps and the finish (`OVERLAY.zoom*`). The top-3 gap alone barely varied (they were within 12 m all race).
- **Lower camera:** it turns up to 50° round from straight downhill to look past canyon walls instead of climbing over them, halves its height around jumps so airtime shows, and never looks down steeper than 45° (was ~63°). (`yawMax`, `jumpLow`, `maxSteep`.)
- **No dots, ever** (the user): everyone is a skier; the fastest 30 solid, the rest see-through ghost skiers in their own outfits (`models`, `ghostOpacity`, `ghostTint`).

## 2026-12-15 Socials card on
- The Day 1 recap is posted on TikTok, Instagram and YouTube, so `SOCIALS.live` is on (as planned). Bio links: Instagram and YouTube got clickable `?ref=` links; TikTok needs 1,000 followers.

## 2026-12-16: Caves and a Redwood Forest theme (generator 17)
- **Cave** zone (40% of days, at most one): a rock tunnel 90–140 m long with a roof, icicles and glowing crystals, and stalagmites on the piste. Its walls hold you in (fence 1.5 m past the piste, `CRASH.caveFence`), so no shortcut can cross it. Caves may turn as much as any other stretch, hairpins and switchbacks included. An earlier "fairly straight only" rule was dropped at the user's request; the roof is pulled in where turns would fold it.
- **Redwood Forest** theme: groves of 40 m redwoods (trunk radius 1.5–2.4 m) standing on a wider piste, spaced at least 7 m apart; 35% of off-piste trees on Redwood days are redwoods. In the overlay video, redwoods are drawn shorter and caves have no roof.
- Generator 17 applies from 2026-12-17; tracks for 2026-12-16 and earlier are unchanged.
- Rework after the user's review (same day): the cave is now one mountain. Its rock rises to `caveWall` (24 m) just 1.5 m past the piste and starts as a cliff face (blend 8 m, not 30). The roof's top surface meets that rock on both sides and uses the mountain's own rock and snow colours. The inside is coloured dark, and the light dims while the camera is in a cave, instead of relying on sun shadows (they only cover 25 m around the skier, which lit the floor ahead). Cave meshes don't cast or receive shadows, which removed the rippled pattern. Nothing grows in a cave's mouth. The redwood was remodelled: fluted, bare red trunk with root buttresses, short limbs, clumpy narrow crown.
- Second cave rework (same day): the swept roof folded on turns (shards, holes, floating icicles). The roof is now two grids over the ground (ceiling and mountain top), which can't fold. Icicles take the ceiling's height at their spot, sunk into it. Mouths are framed by a boulder arch with boulder pillars at the sides, more boulders low on the cliff, a 3.5 m roof lip, and a rock brow sloping up into the mountain. Edge decoration is kept off cave walls; it was the pine on a ledge.
- Cave mouths are now a model made in Blender (2026-12-16, at the user's request after the code-built mouths kept looking wrong). It's a rock outcrop of fused lumps (shoulders, an overhanging brow, jambs into the ground), cut with the vault's own arch profile, simplified to about 1,250 faces with snow on the up-facing facets. Source: `art/cave/cave-portal.blend`; game file: `public/models/cave-portal.glb` (about 100 KB, loaded only on cave days with three's GLTFLoader, which ships with three, so no new dependency). It's placed at both mouths, aimed along the route's average direction through the mouth, tilted with the slope, and its width sized to the piste. The generator only puts a cave where both mouths' rock faces stay clear of the rest of the course (`cave.mouthHalf`). The boulder arch is gone.
- Cave mouths, round 4 (2026-12-16, user: "a mountain with a hole through it", and "you can glitch through the rocks"): the mouth model is now a cliff wall about 250 m wide, wider than the valley, and about 45 m high, with buttresses, a snowy ledge band, a ridge on top and the arch at its foot (still `art/cave/cave-portal.blend` → `public/models/cave-portal.glb`, about 690 KB). The terrain's cave rock now starts 9 m inside each mouth (`CAVE_ROCK_INSET`), so the model's face is what you see. Collision: a row of solid pylons (r 1.4 m, every 2 m) along the face's foot from the opening out past the valley fence. Pylons stay solid while you tumble or get up. The cave fence now only acts within `CRASH.caveFenceReach` (5 m) of the tunnel wall: before, stopping beside a mouth snapped you into the tunnel, which was the glitch. Test: 15,120 skiers sent at the face on all 15 caves; 21 end up a few metres into the rock, all after the valley fence pulled them down from high on the valley side on Jan 7. None get through to the tunnel.
- Cave walls (2026-12-16, user: sliding up a cave wall made the skier sink into the rock and the camera spaz): when the cave fence pushes you back you're put back on the snow at the wall's foot (before, you hung in the air a few metres up the rock). The fence is now 1.1 m past the piste (`CRASH.caveFence`), and the chase camera is kept inside the tunnel's width in caves (`CAMERA.caveInset`); before, it climbed over the rock and through the ceiling. Sim change on cave days only; old days' replays unchanged.
- Background mountains try-out (2026-12-16): draw-only cliff bands (`SCENERY.cliffBand/cliffLedge/cliffStrength`) on the scenery past the fence, and flat facets on the steep valley walls and scenery near the course. A small change; it doesn't match the cave model yet. Awaiting the user's call on tiling a Blender cliff piece along the valleys instead.
- Camera against walls (2026-12-16, user: "the camera still points straight up as soon as you touch a wall"): it was aiming at the snow 6 m ahead, which against a wall is up the rock. That aim point now rises at most `CAMERA.lookRiseMax` (1.5 m) above the skier. Tested by running the chase camera against a simulated skier riding into cave walls (Dec 22, Jan 13, Jan 7) and a valley wall (Dec 20): the steepest pitch went from up to 68° up to 3–10° down.
- Blender cliff sections along the valleys (2026-12-16): built (`public/models/cliff-wall.glb`, `src/render/cliffs.ts`) but switched off (`CLIFFS.enabled: false`). On a winding course they only fit in about 18 spots, because the big walls you see are mostly between legs of the course where there's no room, and they read as lumps. Waiting on the user: maybe scrap the idea.
- **Option 1: one rock style for the walls** (2026-12-16, user: the Blender cave entrance next to a "super smooth" mountain looked jarring; trying it on one day first). Options were: draw every mountain in the Blender style, scrap the cliff idea, or (chosen) bring the fence in and draw the rock in the cave face's style.
  - The fence is now per track (`terrain.fence`, new days: valley half-width + 2 m = 67 m; old days keep 80 m via `fenceOf`).
  - Past the fence, valley walls and the cave's mountain are drawn with the cave face's profile (foot, lower cliff, ledge, upper cliff, summit: `SCENERY.face`), faceted. Steep terrain triangles anywhere are faceted too.
  - The smooth slab beside the mouth on Dec 22 was the cave mountain reaching across to another leg of the course 90 m away. New rules: caves only go where no other part of the course comes within 110 m (`cave.neighbourGap`), they get valley walls (no drops) for 70 m either side (`cave.wallsAround`), and the cave's rock falls back to the valley 28–34 m past the tunnel wall (`terrain.caveTaper`).
  - Caves become rarer: about 1 day in 10 instead of 1 in 4 (Dec 22 lost its cave; test day is now Dec 25).
  - Snowfall fades out inside caves.
  - `check:scenery` skips the sealed rock inside a cave's mountain (drawn as a face, not the sim's ground). Checks: replay check passes, scenery check passes on all days, 0 of 13,296 skiers got through Dec 25's cave faces, camera pitch against cave walls -3° (looking down).
  - Only Dec 22 and Dec 25 are regenerated with this (Jan 7 and Jan 13 too, by mistake while looking for a cave day: both lost their caves). The other days wait for the user's OK.

## 2026-12-16: Caves removed
- **Decision (the user):** "just remove caves altogether". After many rounds the entrances and the rock around them still looked bad next to the regular mountains. Redwoods and the other generator 16/17 changes stay.
- Removed: the cave zone and its placement rules, stalagmites, mouth colliders, the cave fence and cave-wall terrain in the sim, the roof, icicles and crystals, the Blender entrance model and its source (`art/cave/`), the cave lighting dim, the snowfall fade, the cliff sections (`src/render/cliffs.ts`, `cliff-wall.glb`), Option 1 (per-track fence, the cave-face profile on the background walls, faceted steep terrain) and the background try-out. Background scenery is back to how it was before caves (`SCENERY.blend` 22, `wallEase` 10).
- Kept: the camera fix against walls (`CAMERA.lookRiseMax`): it also stopped the camera tipping up against ordinary valley walls.
- No live track ever had a cave (Dec 16 and earlier are generator 15). Dec 17 → Jan 31 regenerated without caves (generator 17); replay check and scenery check pass on all 56 days.

## 2026-12-17: Players can report names
- **Decision (the user):** a report button on the leaderboard, as a grey "!" that appears on hover and turns red (not a flag). Options considered: only a stricter word filter (always beaten by new spellings), or a report button. Filter tightened too.
- Reports don't do anything by themselves: the user looks at each reported name and hides it by hand (`npm run reports -- --hide`). Auto-hiding after 3 reports was built first and dropped, because a few players could get any name removed. Revisit if the player count grows.

## 2026-12-17: Recap video v2 replaces the classic recap
- **Decision:** From 2026-12-18 the daily video uses Recap v2 (`/replay/` → Recap v2): course-order cuts between fixed and chase cameras, stats on what players found (shortcuts, own lines, launches, most-hit obstacles), 1–2 normal-speed replays, a long finish shot then the winner's view and slide to a stop, schussle.com always on screen, voiceover script from the editor.
- **Options:** keep the classic overhead video; v2.
- **Why:** the first two classic videos averaged 1 s watched per viewer. v2 follows what works in short-form (and Swervle's recaps) without copying their stat cards. Approved after 7 feedback rounds ([[Tuning]]).

## 2026-12-17: Every recap opens with "Welcome to day X of Schussle."
- **Decision (user):** the voiceover always starts "Welcome to day X of Schussle." over the opening shot. The hook still shows on screen there and is said on the next shot.
- **Why:** a recognisable opening for every video.

## 2026-12-20: Supabase Pro + Micro, and the game asks the database less
- **Problem:** with ~300 players a day the leaderboard stopped loading: board calls hung for minutes. The database was on the free plan at **Nano** compute (0.5 GB RAM, 30 connections) and ran out of room; every request queued behind the others. Not a bug in the board code.
- **Decision (the user):** org upgraded to **Pro**, project to **Micro** compute (1 GB RAM, 60 connections; no extra cost on Pro). After: ~15 connections, everything in milliseconds. A "Disk IO budget" warning still shows: the burst budget above 11 MB/s. Not urgent (the database is 31 MB and fits in RAM); upgrade to Small (paid) only if it slows down again.
- **What was slow:** timed afterwards, no single query was slow (busiest player's titles ~13 ms). The waste was the game asking too often: the streak on every menu visit and finish, quests after every run, titles twice per run (restarts too). Fixed: the streak isn't asked again once today counts; quests aren't asked again once all three are done today; title reloads within 800 ms share one request. Plus a missing index (`case_log_user`: title checks scanned every globe opening). Also fixed `title_shares` (its bare DELETE was refused, so title % had stopped updating).
- **Rule:** don't run the full `npm run db` while lots of people are playing (it deadlocked with live requests once); push single functions instead.
- **Later:** if players grow ~10×, store each player's placing when a day closes instead of ranking every day in `title_stats`.

## 2026-12-21: Finished times to the thousandth
- **Problem (user):** two players looked tied for #1 on Dec 20: martijn 25.645 and Kryck007 25.651 both showed "25.65". Times were always stored exactly (sub-tick) and ranked right; only the display rounded.
- **Decision:** finished times show 3 decimals (`UI.timeDecimals`): board, finish screen, bests, ghosts, share text, calendar, the recap's results. The running clock, pause time and splits stay at 2 (fewer digits flicker less while skiing). Medal targets stay at 2. Board time column widened. Ships with the next patch.

## 2026-12-21: Version numbers
- **Decision (user):** everything until now counts as 1.0; the next batch is 1.1. Batches with patch notes bump the middle number, quiet fixes the last (1.1.1), 2.0 for something that changes the game. Shown on patch notes ("v1.1 · Dec 21"), in Settings and sent with feedback. Options: number every past fix (rejected: inventing history nobody saw), or start at 1.0 now. See [[Release Process]].

## 2026-12-21: Rewards on past mountains
- **Decision (user):** past mountains pay, but carefully. Every past mountain pays half coins for the first finish and each medal, once per day, older (supporter-only) days too: the user, same day: "it's fine if supporters get coins. Literally all you can buy with it are cosmetics anyways." This relaxes the "real money never buys coins" rule for the supporter pack's past mountains (coins still can't be bought directly). Past runs count for titles and today's quests; streaks, podiums and top-10 stay with today. New titles for beating a past day's winning time (Time Traveler, History Maker). Options: nothing at all (too harsh, user), full coins, or half. See [[Past Mountains]].

## 2026-12-22: Recap videos always under 60 s
- **Decision (user):** every recap video stays under 60 seconds. YouTube claimed the Dec 21 post (Dec 20's runs, ~62 s) for running over 60. `RECAP.length` 60 → 57 (what the director plans for, leaving room for edits), new `RECAP.hardMax` 59.5: `/replay/` shows the length in red over it and Make video refuses; `voiceover.py` refuses a longer Voice file and never makes audio longer than the video (warns if the last line gets cut). See [[Recap Video v2]].

## 2026-12-22: One leaderboard for a past mountain, later runs as a toggle
- **Decision (user):** no separate "All time" board. A past mountain's board shows that day's results by default; an "After hours" switch adds runs skied after the day ended, each marked with a clock icon (hover explains). Options: two boards with a switch (built 2026-12-20, felt split), or always mixed. See [[Past Mountains]].

## 2026-12-22: Patch notes in a dropdown
- **Decision (user):** the bell opens a dropdown that slides out with every update, read and unread marked; clicking one opens it in the full panel. The newest still pops up once for returning players. Read state per note on the device (`skidle.newsRead`).

## 2026-12-22: No theme in the day heading
- **Decision (user):** the menu/board heading shows date and weekday only, not the day's theme (e.g. "SWITCHBACKS").

