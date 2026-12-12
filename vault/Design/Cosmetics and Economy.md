---
tags: [design, later]
updated: 2026-12-11
---
# Cosmetics and Economy

**Now in scope (2026-12-11):** user wants medals, currency, shop, cases, titles and a profile page before deploy. See the list in [[Milestones]]. Everything here is cosmetic and never affects speed.

## Cosmetics
- **Ski trail color/effect**: most valuable, because it shows in the daily TikTok overlay.
- Modular outfit: hat, goggles, jacket, pants, skis, poles, each with color variants.
- Crash effects (funny tumble, snow angel marker), finish celebrations.
- **Colours are free:** every owned item can be worn in any standard swatch. Nearly all trails are recolourable too.
- **Finishes (planned, after the new skins land):** special colours that only drop from globes: Gold, Chrome, Midnight, Frost, Neon. About 1 in 10 pulls rolls one. A finish unlocks as an extra colour on that one item. The same item in a new finish counts as new, not a duplicate. The odds screen shows the finish chance. Needs: owned finishes per item in the DB, a finish roll in `open_case`, and shiny looks for Gold and Chrome in the renderer.

## Coins and cases
- **Shown to players as Snow Globes** (2026-12-11; code and DB still say case).
- **Cases built 2026-12-11:** the shop = cases only (no direct buying yet). Pool = every item except the starter outfit; 150 coins; odds 60/30/9/1 (common/rare/epic/legendary), refunds 30/60/120/300, pity 10. Tune `CASES` in config.ts, then `npm run shop:sql` and paste `supabase/shop.sql`. Needs many more skins.
- **Built 2026-12-11 (server-paid):** first run of the day 50, bronze/silver/gold 20/30/50, streak 10 × days (2–7), podium 200/120/80 (5+ skiers), top 10 % 30 (10+). Tune in `coin_amount()` in `supabase/schema.sql`. Coins need a display name.
- Coins are **earned only, never bought**: biggest chunk for the first run of the day, small amount per run, streak bonuses, top 10% and podium bonuses.
- Cases cost earned coins only. **Real money never buys a spin, coins or anything random.** Real money only buys specific known items (premium outfits, trail packs, supporter bundle). Reason: paid loot boxes are restricted in many places and can force a 16+ rating.
- No cash trading or marketplace.
- Rarity tiers with odds shown in the case UI. Duplicates → coins. Pity counter (guaranteed rare+ every N cases). CS-style reel opening animation.
- Some items never appear in cases: podium and streak rewards are earned only.

See [[Concept]].
