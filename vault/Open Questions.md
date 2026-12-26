---
tags: [log]
updated: 2026-12-23
---
# Open Questions

When answered, move to [[Decisions]].


- **Overlay graveyard (raised 2026-12-13):** crash marks only come from the best runs, which rarely have crashes, so it's nearly empty. Filling it means sending where each failed attempt crashed to the database (a new table and a small change to the game). Wanted?
- **Mountains end 2027-01-31:** generate more before then (`npm run gen`), or everyone gets the last one.
- **Launch prep (not decided):** a lawyer's look at the privacy page and under-13 rules (COPPA); moderation tool for names (done 2026-12-17: report button and `npm run reports`). Raised 2026-12-10.
- **UI redesign:** all screens built 2026-12-10, Customize included (all items free; no coins yet). Run `top_run` from `supabase/schema.sql` in Supabase for Race #1's ghost. Open: self-host the fonts? Send the trail cosmetic with runs (for the overlay video)?
- **Performance before launch (raised 2026-12-10):** the background mountains (`src/render/mountains.ts`) add ~70k triangles on top of the terrain. Fine on desktop and on a Galaxy S24 Ultra; weaker phones get lower graphics by themselves (2026-12-14), not tried on a real one yet. Options: raise `SCENERY.cell` (10 m → 15–20 m) on phones, a lower `SCENERY.reach`, or merge/simplify far cells. Terrain build sped up 2026-12-11 (18 s → ~2 s in Node); still measure on a real phone.
- **Accounts:** "Bubby" is the user's real account: a normal account, never gift it items, finishes or coins. "star" is a friend. "Test Runner 1" is still in the database: delete it too?
- **Recap video v2 (the user's idea, 2026-12-17, later):** cuts between cameras, POV, the day's shortcuts. Ideas and its own open questions in [[Recap Video v2]].
- **Discord server (user, 2026-12-21; being set up 2026-12-24, players were told the link will be in the game):** wanted eventually, not tied to a patch. To decide: channels (announcements/patch notes, daily mountain talk, bugs/feedback, clips), a bot posting the daily winner and video?, a link from the game (menu or patch notes) and the socials. Invite the players who saved an email first: they're the core ([[Accounts]]).
- **Weekly quests (user, 2026-12-21):** more to work towards than times. To decide: how many (3?), what kind (finish 20 runs, ski 5 different mountains, 3 gold medals, beat a past record), reward (coins + a globe?), reset on Monday ET; past mountains count. See [[Past Mountains]].
- **Friends and replays (2026-12-23, after 1.2; mentioned to the user, not asked for):** a setting to hide that you're online; a "Race me" link that keeps that ghost for the whole day; name tags overlapping when skiers are close (mostly in the Mountain view); compared skiers don't show the fall animation; the bell and streak slightly cover "Past mountains" on sideways phones with many coins.
- **Elimination as a game mode** (user's idea, 2026-12-25): you against 99 real recorded runs, lines shut behind the first 50, 20, 5. User, same day: if we do it, an experimental **live** mode with only 8 players at a time, in **1.4**; 1.3 is released first. Suggested: saved runs fill empty places, lines at 5, 3 and 2. Nothing built.
