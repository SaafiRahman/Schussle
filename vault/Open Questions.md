---
tags: [log]
updated: 2026-12-13
---
# Open Questions

When answered, move to [[Decisions]].

- **Overlay graveyard (raised 2026-12-13):** crash marks only come from the best runs, which rarely have crashes, so it's nearly empty. Filling it means sending where each failed attempt crashed to the database (a new table and a small change to the game). Wanted?
- **Mountains end 2027-01-31:** generate more before then (`npm run gen`), or everyone gets the last one.
- **Fake times:** `npm run check:runs` finds them by hand. An automatic check when a run is posted needs a server function. Wanted before advertising?
- **Launch prep (not decided):** privacy policy and how to handle under-13 players (COPPA); moderation tool for names; server-side replay checks of top runs. Raised 2026-12-10.
- **UI redesign:** all screens built 2026-12-10, Customize included (all items free; no coins yet). Run `top_run` from `supabase/schema.sql` in Supabase for Race #1's ghost. Open: self-host the fonts? Send the trail cosmetic with runs (for the overlay video)?
- **Performance before launch (raised 2026-12-10):** the background mountains (`src/render/mountains.ts`) add ~70k triangles on top of the terrain. Fine on desktop; untested on phones. Options: raise `SCENERY.cell` (10 m → 15–20 m) on phones, a lower `SCENERY.reach`, or merge/simplify far cells. Terrain build sped up 2026-12-11 (18 s → ~2 s in Node); still measure on a real phone.

- **Before advertising: delete the dev account "Bud" and all its records** (user, 2026-12-12). Bud is the user's localhost test account, so odd data there (e.g. its 2026-12-12 run no longer replays) is expected. Don't delete it until the user says so. "Bubby" is the user's real account on schussle.com: a normal account, never gift it items, finishes or coins; "star" is a friend.
- **Supporter pack (user asked 2026-12-13):** one-time about $5 for a badge, trail and outfit? Needs a way to restore purchases (transfer code), a payment account in the user's name, privacy policy / terms / refunds. See [[Cosmetics and Economy]].
