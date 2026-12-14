---
tags: [log]
updated: 2026-12-14
---
# Open Questions

When answered, move to [[Decisions]].

- **Overlay graveyard (raised 2026-12-13):** crash marks only come from the best runs, which rarely have crashes, so it's nearly empty. Filling it means sending where each failed attempt crashed to the database (a new table and a small change to the game). Wanted?
- **Mountains end 2027-01-31:** generate more before then (`npm run gen`), or everyone gets the last one.
- **Fake times:** `npm run check:runs` finds them by hand. An automatic check when a run is posted needs a server function. Wanted before advertising?
- **Launch prep (not decided):** a lawyer's look at the privacy page and under-13 rules (COPPA); moderation tool for names; server-side replay checks of top runs. Raised 2026-12-10.
- **UI redesign:** all screens built 2026-12-10, Customize included (all items free; no coins yet). Run `top_run` from `supabase/schema.sql` in Supabase for Race #1's ghost. Open: self-host the fonts? Send the trail cosmetic with runs (for the overlay video)?
- **Performance before launch (raised 2026-12-10):** the background mountains (`src/render/mountains.ts`) add ~70k triangles on top of the terrain. Fine on desktop; untested on phones. Options: raise `SCENERY.cell` (10 m → 15–20 m) on phones, a lower `SCENERY.reach`, or merge/simplify far cells. Terrain build sped up 2026-12-11 (18 s → ~2 s in Node); still measure on a real phone.
- **Accounts:** "Bubby" is the user's real account: a normal account, never gift it items, finishes or coins. "star" is a friend. "Test Runner 1" is still in the database: delete it too?
