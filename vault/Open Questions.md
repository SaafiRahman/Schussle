---
tags: [log]
updated: 2026-12-20
---
# Open Questions

When answered, move to [[Decisions]].

- **Past mountains (raised 2026-12-18, the user's idea, not decided):** let people ski past days, competitively, with two boards per mountain: **That day** (frozen final standings) and **All time** (best ever, including later runs; stored apart from `runs` so a late run never overwrites the day's result). Leaning: first 7 days free, the full archive for supporters, launched that way from the start (worry: charging for old days annoys people; taking free access away later would be worse). Rewards on past mountains: medals yes; coins, quests, streak, titles stay on today. Also more supporter perks (trail effects in the video: done 2026-12-18; end-card thanks; gold mark on boards; a monthly skin). Never pay-to-get-faster things (more ghosts, run analysis).

- **Overlay graveyard (raised 2026-12-13):** crash marks only come from the best runs, which rarely have crashes, so it's nearly empty. Filling it means sending where each failed attempt crashed to the database (a new table and a small change to the game). Wanted?
- **Mountains end 2027-01-31:** generate more before then (`npm run gen`), or everyone gets the last one.
- **Launch prep (not decided):** a lawyer's look at the privacy page and under-13 rules (COPPA); moderation tool for names (done 2026-12-17: report button and `npm run reports`). Raised 2026-12-10.
- **UI redesign:** all screens built 2026-12-10, Customize included (all items free; no coins yet). Run `top_run` from `supabase/schema.sql` in Supabase for Race #1's ghost. Open: self-host the fonts? Send the trail cosmetic with runs (for the overlay video)?
- **Performance before launch (raised 2026-12-10):** the background mountains (`src/render/mountains.ts`) add ~70k triangles on top of the terrain. Fine on desktop and on a Galaxy S24 Ultra; weaker phones get lower graphics by themselves (2026-12-14), not tried on a real one yet. Options: raise `SCENERY.cell` (10 m → 15–20 m) on phones, a lower `SCENERY.reach`, or merge/simplify far cells. Terrain build sped up 2026-12-11 (18 s → ~2 s in Node); still measure on a real phone.
- **Accounts:** "Bubby" is the user's real account: a normal account, never gift it items, finishes or coins. "star" is a friend. "Test Runner 1" is still in the database: delete it too?
- **Recap video v2 (the user's idea, 2026-12-17, later):** cuts between cameras, POV, the day's shortcuts. Ideas and its own open questions in [[Recap Video v2]].
