---
tags: [log]
updated: 2026-12-11
---
# Open Questions

When answered, move to [[Decisions]].

- **Hosting:** Vercel, Netlify or Cloudflare Pages? (Milestone 7)
- **Launch prep (not decided):** privacy policy and how to handle under-13 players (COPPA); moderation tool for names; server-side replay checks of top runs. Raised 2026-12-10.
- **UI redesign:** all screens built 2026-12-10, Customize included (all items free; no coins yet). Run `top_run` from `supabase/schema.sql` in Supabase for Race #1's ghost. Open: self-host the fonts? Send the trail cosmetic with runs (for the overlay video)?
- **Performance before launch (raised 2026-12-10):** the background mountains (`src/render/mountains.ts`) add ~70k triangles on top of the terrain. Fine on desktop; untested on phones. Options: raise `SCENERY.cell` (10 m → 15–20 m) on phones, a lower `SCENERY.reach`, or merge/simplify far cells. Terrain build sped up 2026-12-11 (18 s → ~2 s in Node); still measure on a real phone.
