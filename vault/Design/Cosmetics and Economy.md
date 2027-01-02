---
tags: [design, later]
updated: 2026-12-12
---
# Cosmetics and Economy

**Now in scope (2026-12-11):** user wants medals, currency, shop, cases, titles and a profile page before deploy. See the list in [[Milestones]]. Everything here is cosmetic and never affects speed.

## Cosmetics
- **Ski trail color/effect**: most valuable, because it shows in the daily TikTok overlay.
- Modular outfit: hat, goggles, jacket, pants, skis, poles, each with color variants.
- Crash effects (funny tumble, snow angel marker), finish celebrations.
- **Colours are free:** every owned item can be worn in any standard swatch. Nearly all trails are recolourable too.
- **Finishes (built 2026-12-12):** Gold, Chrome, Midnight, Frost, Neon. Only from globes: 1 in 10 (`CASES.finishChance`), all five equally likely. A finish goes on the item's **trim only** (horns, brims, cuffs, rims, fur …); the main colour stays the player's choice, so any colour mixes with any finish. It unlocks on that one item; a new finish on an item you have counts as new, not a duplicate (an owned finish is a duplicate, normal refund). Works on every globe item except the Rainbow and Sunset trails (fixed colours); starters and heads can't have one.
  - Looks: `src/render/finishes.ts` (changes to the toon shader, hard-edged bands), colours in `LOOK.finishes`. Trim = every material of the item that the swatches don't paint (not the goggle strap). The six one-colour items (Puffer, Arrow, Bell, Baggy, Twin tip, Powder) get a painted band instead (`BANDS`). Trails keep their colour and get a short glint every few metres (`COSMETICS.finishGlint`).
  - Server: `owned_finishes`, `finishes`, `finish_chance()`, the roll in `open_case`; `submit_run` strips finishes you don't own.
  - Customize: a Finish row under Colour; locked ones are only shown (no trying on, 2026-12-12). Globe screen: odds row, dots on tiles you have finishes for, cracks and rays in the finish's colour.

1.4 (built 2026-12-26, not live): Dynamo (legendary), Astronaut, Dragon, Hockey, katana poles, Starry and Ink brush trails. Skins are our own designs, never a known character ([[Decisions]]).

## Emotes (built 2026-12-25, not live)
Bought directly with coins, 300 to 1,500; the Little Hop is free. Prices and rules in [[Decisions]].

## The Kraken set (built 2026-12-30, not live)
Six legendary pieces in the snow globes, with finishes like the rest (user: "just some legendary skin"). First meant as the prize for live matches.

## Coins and cases
- **Shown to players as Snow Globes** (2026-12-11; code and DB still say case).
- **Cases built 2026-12-11:** the shop = cases only (no direct buying yet). Pool = every item except the starter outfit; 150 coins; odds 60/30/9/1 (common/rare/epic/legendary), refunds 30/60/120/300 (pity of 10 until 2027-01-01; now none, but there are Epic globes, see [[Decisions]]). Tune `CASES` in config.ts, then `npm run shop:sql` and paste `supabase/shop.sql`. Needs many more skins.
- **Built 2026-12-11 (server-paid):** first run of the day 50, bronze/silver/gold 20/30/50, streak 10 × days (2–7), podium 200/120/80 (5+ skiers; 500/300/150 plus 5/3/1 snow globes built 2026-12-24, not live yet: `coin_amount()` and `podium_globes()`), top 10% 30 (10+). Podium and top 10% are paid to everyone when the day closes (see [[Decisions]] 2026-12-15); the popup tells them when they next play. Tune in `coin_amount()` in `supabase/schema.sql`. Coins need a display name.
- **Daily quests (2026-12-12):** 10 / 20 / 30 coins, all three = a free snow globe. The bunny hill gives one free globe, once. Free globes are earned only.
- Coins are **earned only, never bought**: biggest chunk for the first run of the day, small amount per run, streak bonuses, top 10% and podium bonuses.
- Cases cost earned coins only. **Real money never buys a spin, coins or anything random.** Real money only buys specific known items (premium outfits, trail packs, supporter bundle). Reason: paid loot boxes are restricted in many places and can force a 16+ rating. Exception (user, 2026-12-21): supporters can earn coins on the older past mountains the pack opens (half pay, by skiing; see [[Past Mountains]]). Coins are still never sold.
- No cash trading or marketplace.
- Rarity tiers with odds shown in the case UI. Duplicates → coins. No pity counter (removed 2027-01-01). CS-style reel opening animation.
- Some items never appear in cases: podium and streak rewards are earned only. **Streak rewards (live 2026-12-13):** the list is `STREAK` in `src/config.ts`; `npm run shop:sql` writes it to the server's list, `claim_streak()` gives each once. Streak skins take no finishes and don't count for Collector.

See [[Concept]].

## Hand-given titles (2026-12-21)
Secret titles for one-off moments (user: "hand out other cool titles when people do weird and interesting stuff"). Their own tier, **secret**, above legendary (user, 2026-12-21): dark plate with a rainbow sheen; the hover card says "Only N players own it" instead of a %; a popup announces it the next time the player opens the game (`src/secretTitle.ts`; preview on localhost with `?secret=<id>`). First: **Dead Heat** (secret, 150 coins) for martijn and Kryck007, shown tied for #1 on Dec 20 at 25.65. Second: **Silver Lining** (secret, 150 coins, goes out with 1.4) for squirtle and Big BERT, tied for 2nd on Dec 28 at 18.338. A secret title is listed only for players who have it and isn't in anyone else's count. To add one: an entry in `TITLES` (`src/titles.ts`) with `secret: true` and a stat named after its id (plus its `STAT_UNIT` and `STAT_ICON`), `npm run shop:sql` and push the titles row; ship the game version; then `npm run gift -- <id> <names> --why "..."` (`npm run gift` lists who has what, `--remove` takes it back). Stored in `title_gifts`; `title_stats` turns each gift into a stat of 1, so coins, showing and % work as for any title.
