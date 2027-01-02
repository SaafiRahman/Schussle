---
tags: [design]
updated: 2026-12-30
---
# Live Mode (Knockout)

**Status:** built on branch `live` (on top of 1.4), not committed, **not online**: the database and the checker need pushing first (below). Format decided by the user, see [[Decisions]] (2026-12-26).

## The match
- 3 to 8 real people on one mountain, in rounds. In a round everyone retries as often as they like; at its end the one with the worst best time is out, **all times are wiped and everyone starts again together** (user, 2026-12-29). Last one left wins.
- **The end of a round:** the clock hits 0, then 3 s of "Last chance": a run finished in them still counts (user). Then a sweep over the screen, everyone is back at the start, "Who's out?" while the last times are checked (2 s), the name with an OUT stamp and "All times reset", and 3-2-1. 10 s from 0:00 to the next start (`live_rule`: grace, check, rest).
- First round 75 s, the others 42 to 60 s: aimed at 5 minutes, but never less than 1.7 x the mountain's gold time (`live_round`). 8 players on a normal mountain: about 6:30, on the longest about 8:00; 3 players: 2:30.
- **The start:** everyone from exactly the same spot, off together (user: no advantage for anyone). The others are nearly see-through while they're on your spot, and no names for the first 4 s. Names only show within about 28 m of you, gone at 42 m (user, 2026-12-29). At a round's GO you push off by yourself in a tuck, for up to 0.6 s or until you press something (the others left while you were still reacting, which felt like lag). Drawn as of right now at first (their last key is guessed until the next check-in), then slowly slipping to the usual delay.
- **Dropped out** (user, 2027-01-01): a Reconnect button in the match and on the menu for 60 s, as long as the server keeps your place. After that you're out. Leave gives the place up at once.
- **After a run** (user, 2026-12-29): 2.6 s at the finish with a card (faster or slower than your last run, against your best this round, the splits, your place), then back at the start by itself. R skips it.
- **Look** (user: "2x cooler", the old one was boring): slanted plates like a race on TV, in the game's own colours (white, ink, yellow; navy was turned down as too different), the player's colour behind their place, rows that slide and light up, a dashed line above whoever would be out, a clock with a draining bar and a mark per round, cards with a pale, gold (won) or red (out) top.
- No time yet is worse than any time; between those, fewest gates goes first. The same time: whoever set it later. Not heard from for 60 s: out (20 s in a lobby or watching).
- You ski through each other. Out: play on for fun, or look for a new match.
- **Getting in:** menu → Live knockout, public or private first (user, 2026-12-29: "play with friends" sounds private, so no public queue from there). **Public match, Solo:** you can go on skiing the day's mountain while it looks; starts 25 s after a third person turns up. **Public match, With friends:** a party of 2 to 4 with a code and a link (`/?live=CODE`); its host presses Find a match and they all land in the same one; afterwards you can go back to your party. **Private match:** a lobby with a code and a link, 3 to 8 people, no prizes; it starts 12 s after the host presses START (was 6), so everyone can load the mountain. A name is needed.
- **Lobbies live on the menu** (user, 2026-12-29: don't teleport people away before they can invite friends): in the same panel, no page load. Closed (Keep skiing, Esc) it's a pill at the bottom and you ski on. It survives going to another mountain in the same tab. The only page load is into the match itself.
- **Invites** (user, 2026-12-29): a lobby lists your online friends with an Invite button (anyone in it can invite their own friends). They get a pop-up with Join or Not now, held back during a run. It lasts 2 minutes and goes if the lobby fills or starts, or the sender leaves; someone who said no can be invited again after 30 s (user: no lasting block). Games with friends look for one every 8 s (`live_invited`): a little more load for the load test.
- A public match is never one party alone: at least one other person or party, or friends could take turns winning prizes (`live_match`).
- **Mountains:** half new short ones (`public/live/`, 21 of them, gold 22 to 27 s), half past daily ones with a gold of 33 s or less (longer ones leave no time for a try between cuts). More: `npm run live:tracks -- --from 41 --to 60`.
- **Prizes** (public matches only; doubled 2026-12-30, user): 1st 500 coins and 3 free globes, 2nd 300 and 2 (1 with fewer than 5 players), 3rd 200 and 1 (5 or more), everyone else 75. No daily limits (user, 2026-12-31; it was 5 paid matches and 9 globes a day). Needs a finished run in the match, and at least 3 people in it who have skied on an earlier day, so fresh accounts can't farm it.
- **A skin set, won piece by piece** (user, 2026-12-30; as dynamic as the Phoenix). The set is **Grim** (2026-12-30), a reaper in the spirit of hero games but our own design: horned, cracked beast skull in a hood, bone ribs, a cloak burning away in green soulfire, scythes for poles (user), a smoke trail (user). Not to be copied from Overwatch's Reaper: no owl mask, black-and-red coat, guns, logos or the name. 8 pieces, only from public matches, in this order: boots, mittens, pants, poles, skis, trail, helmet, jacket (`LIVE_SET` in `src/config.ts`, then `scripts/shop-sql.ts`). A win gives the next one at once; otherwise points (2nd 30, 3rd 20 with 5 or more, others 15) and a piece at 100, so about every 5 or 6 matches (user picked "win, or build up to it"). Only matches that pay count. After the sixth: money only. Numbers: `live_points`, `live_rule('piece')`; list: `LIVE_SET` in `src/config.ts`. Row of pieces in the Live panel and on the results card (`src/live/set.ts`). **Set `LIVE_SET.on` to false for a release without live mode** (it's on now for testing). One ghost circles the Grim jacket for everyone who's out of the match (`setSouls`), two outside matches. Settings: `GRIM` and `TRAIL_FX.smoke…`; smoke: `src/render/smoke.ts`.
- **How Kraken moves:** chains with the role `tent` in `src/render/flameRig.ts` (poses in `TENTACLES`, config.ts): fanned out while skiing, slicked back in a tuck (user), thrown open when braking or landing, swimming strokes in the air. Lights flash from the body to the tips (`_kraken_light`). Models: end of `art/skins_new/build_skins.py`. Drawing one on the menu: 4.4 ms a frame against 2.9 for Dynamo and 1.9 for the starter (user's PC, hidden Chrome). Not measured on a phone or with 8 in a match.

## How it works
- `supabase/live.sql` decides everything (rules in `live_rule`, prizes in `live_coins` and `live_globes`). Every game checks in once a second (`live_sync`); that also moves the match on, nothing runs in the background.
- Each game sends what its player pressed; the others ski it again with the same simulation, about 2.3 s late (`src/live/skiers.ts`). They play a little slower when keys only just arrive in time and a little faster when there are plenty, instead of stopping dead (user, 2026-12-29: "a bit laggy"). A finished or restarted try fades out until the next one comes. No new service, no extra cost per message.
- Finishes go to `supabase/functions/live`, which skis them again. Refused: copied runs, more skiing than the match has had time for.
- In a match nothing goes on the leaderboard, saved bests or stats.
- Screens: `src/live/menu.ts` (button, panel, waiting), `src/live/lobby.ts` (party and private lobbies), `src/live/match.ts` (from the match being set: who's in, list, clock, results). Numbers: `LIVE` in `src/config.ts`.

## The quick line (2026-12-30)
- User: the others "always fall behind even if the finishing times is similar". They were shown 2.3 s late on purpose. Now every key press also goes straight to the others over Supabase Realtime (`src/live/wire.ts`, channel `match:CODE`), about 0.05 s; between two keys the last one goes on, so they're shown as of now. Bots too (their keys come 1.5 s ahead).
- Only for what you see: the server never reads it, and what comes in is checked. No line, or it breaks: shown late from the check-ins, as before. Watching stays 2.7 s late.
- Measured with real browsers: 2.19 s late before, 0 after; 12.8 m off before, 0.4 m after; no jumps over 0.7 m.
- Use: about 3 messages a second per skier, times everyone in the match (Supabase counts each receiver). About 4,000 for 3 people, so roughly 1,200 such matches a month in the 5 million the Pro plan includes; $2.50 per million after that.

## To put it online (needs the user's go-ahead)
1. `npm run live:deploy` (the checker; `npm run build` refuses until it's done), 2. `npm run db` (also pushes 1.4's new items), 3. the site.
- The new mountains must be on the site before anyone plays: the checker reads them from there.

## Known limits
- Someone could let a program find a fast run on a mountain (same as the daily leaderboard).
- Few players online at quiet hours: finding 3 can take a while. The button shows how many are waiting.

## How many matches at once (estimate, 2026-12-29)
- Not load tested. Database looks like Supabase's Micro size (settings: 256 MB shared buffers, 60 connections); the plan itself couldn't be read with our key.
- An 8-player match: about 11 check-ins a second, 5 to 8 MB of traffic in all. Database power is the limit, not storage (158 MB used; rooms go after a day) or traffic.
- Guess: 15 to 20 full matches at once at half load; start with a cap of 10 (not built yet).
- `my_titles()` took 400 ms a call, 88% of all database time since Dec 20. Fixed live on 2026-12-29 (stats counted once, not once per title): about 23 ms on the first 8 real calls.

## Private matches and what supporters get (2026-12-30)
- **Making one takes the supporter pack** (`live_create` checks `is_supporter`); joining is free. Public matches and parties stay free for everyone.
- **Up to 16 play, 8 watch.** Joining a match that has started or is full means watching it; in the lobby anyone can switch (`live_role`). The host can watch too. Not in the players' table: `live_watchers`.
- **The host picks** the mountain (any made for matches, or a past day; `live_maps`, `live_set`) and short, normal or long rounds. The lobby says about how long that takes.
- **More than 8 players:** two out per round until 6 are left, then one (`live_outs`, `live_rounds`). 16 players: 10 rounds, 9 to 14 minutes.
- The supporter who made it is the host whenever they're there (`live_rooms.owner`); otherwise the next one in the lobby can start it. A rematch needs the owner still there, or another supporter.
- **Cap:** `live_load` counts players x (players + watching) per running match; 640 at once is 10 full public matches, a full 16 counts as 4. Over it, private matches can't start and the public queue waits ("All matches are full"). One empty lobby per host.
- **Watching** (`src/live/watch.ts`): the camera follows someone, arrows or A/D switch. Also for anyone who's out ("Watch the rest").
- **Results:** the winner stands beside them doing their emote.
- With many players only the nearest 7 are drawn (`LIVE.drawn`).
- In a release without live mode, `LIVE_SET.on` = false also hides the private match perk on the pack's page.
- When live mode goes online: add hosting private matches to `public/terms.html` (what the pack contains).
- **Smooth watching** (user, 2026-12-30: other players looked laggy): whoever only watches sees everyone 2.7 s late (`LIVE.watchBehind`), at their real speed and never guessed; their 3-2-1 is that much later too. Everyone else is moved by the frame's own time, not the moment the code gets to it (that alone made each step about 5% uneven). Racing is still "as of now" at the start, with guesses.

## Bots (2026-12-30)
- When (user, 2026-12-30, corrected): never only one real person in a public match. **3 or more start at once; 2 go once the first of them has waited 45 s** (`pair`, `alone`; user, 2026-12-31: too many gave up, was at least 3). Bots take the empty places up to 8 (`fill`), and people who come before the start take a bot's place. One party of 2 to 4 on its own waits 45 s for others (`alone`), then goes with bots only. If people leave before the start and fewer than 2 real ones are left, the start is put off (`hold`, `live_need`) and the card says "Waiting for 1 more player"; whoever queues next joins it. Private matches never get bots.
- They're rows in `live_players` with `bot` set and no profile. `live_drive` moves them from ready-made runs (`live_lines`) as people check in, so nothing runs for them. Their keys are sent 1.5 s ahead: no guessing on screen.
- Runs come from `npm run live:bots` (about 40 s, writes `supabase/live-bots.sql`; pushed by `npm run db`). **Run it again after new match mountains or any change to the simulation.** Only mountains where the fastest bot is within 10% of gold get any: 25 of 36.
- `live_pick`: the first two bots left take one of their 5 fastest runs, each one after that 4 places further down the list of 20.
- Once no real person is left in, the match ends and the best bot wins.
- Prizes: full ones, with bots counting as places, if 3 real people from at least two parties finished a run and have skied on an earlier day. Otherwise (with bots or without; user, 2026-12-31) half the coins and half the points towards a Grim piece (a win: 50 of 100), no globes (`live_pay`, reason `livebots`), no daily limit (user, 2026-12-31). The results say why.

## Joining a running match (2026-12-31, user)
- With fewer than 3 waiting, the queue first looks for a public match that's running (`live_late`): **no more than half its rounds over**, a bot still in it whose place they take, and time left in the round for a run (1.4 x gold + 8 s). Three or more waiting get a new match. Never one they've been in; never private ones.
- Prizes are **the share of rounds played** (`live_share`): joining after 2 of 7 and winning gives 5/7 (357 coins, 2 globes). Instead of a whole set piece, a late win gives that share of the 100 points. The results say so. A late win counts as a win for titles (not decided by the user).
- Tracked in `live_log_players.filled` (the round they joined in) and `played`, `live_waits.filled`; in the daily email: fills, by round, won, out in their first round, left, wait against a new match, and matches that started with 2 people.

## Chat and friends (2026-12-30)
- Chat in matches on computers (`src/live/chat.ts`): Enter to type. The server cleans messages (`chat_clean`), limits them (`live_rule('chat')` in 10 s) and deletes them with the match, a day later at most. Mute by clicking a name; off in Settings.
- Reporting: the "!" on the results of people who wrote something, or Report after clicking a name in the chat (`live_report`). It keeps a copy of their messages of that match, as typed. Nothing happens by itself: `npm run reports` lists them, `-- --chat-ban "name" DAYS` or `-- --chat-ok "name"` deals with them and deletes the copies. The daily email counts them as "name (chat)".
- "Add friend" on the lists before and after a match, on phones too.

## Numbers (2026-12-30)
Kept per match: when, map, people, bots, rounds, length, how many chat messages; per person: place, tries, finishes, best, prizes, left or lost connection. Per wait: how long, and whether it ended in a match. Shown in the daily email ("Live knockout"). Failing to count never stops a match.
