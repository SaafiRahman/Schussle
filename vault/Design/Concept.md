---
tags: [design]
updated: 2026-12-10
---
# Concept

A **daily downhill ski speedrun** in the browser (desktop + mobile). Each day has one new mountain, the same for every player worldwide. Players race it as often as they like for their best time and climb the daily leaderboard. Think Trackmania / Swervle, but skiing.

Our players are called **Schusslers** (see [[Decisions]], 2026-12-18).

## The hook
Every day we post a **vertical 9:16 TikTok video** of yesterday's top runs replayed at once: hundreds of colorful trails carving down the same slope, winner highlighted, top 3 named, crash markers ("graveyard") where people fell. See [[Milestones]] (M6).

## Art style
Cartoony 3D: toon shading, outlines, chunky low-poly shapes, bright colors, white snow, pine trees.

## Principles
- Loads fast; playable within seconds of tapping a TikTok link. No download, no account.
- **Instant restart** (under 0.5 s).
- Everything earnable or buyable is **cosmetic only**; physics are identical for all. See [[Cosmetics and Economy]]. One exception since 2026-12-20: supporters can also ski mountains older than 7 days ([[Past Mountains]]); it never makes anyone faster.
- Simulation is **deterministic** so replays reproduce runs exactly. See [[Determinism]].
- Feel over features. See [[Skiing Feel]].

## Launch scope (weekend)
In: one daily mountain with gates, trees, jumps, shortcuts; great skiing; timer, splits, mandatory gates; run recording; ghost of your best; global daily leaderboard; replay/overlay page; deploy.

Out (until asked): coins, cases, cosmetics, accounts/login, server-side cheat checks, menus beyond the minimum, automated video pipeline.
