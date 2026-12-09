---
tags: [design, generator]
updated: 2026-12-08
---
# Track Generation

**Generate ahead, not live.** `scripts/generate.ts` (Node) builds each day's mountain from the date and saves `public/tracks/YYYY-MM-DD.json`. The game loads only today's file. Lets us preview the week, reroll bad tracks, and keep old tracks (and their replays) unchanged when the generator changes. Each file stores a `generatorVersion`.

Daily reset time: undecided, see [[Open Questions]].

## Steps
1. **Day settings** from the date seed: length (20–60 s), difficulty, snow conditions, optional twist (fog, night).
2. **Main route:** winding spline down the mountain; tighter bends on harder days.
3. **Terrain:** base slope + rolling noise; smooth a corridor around the route so it's always skiable.
4. **Gates:** alternating left/right, ~1–1.5 s of skiing apart; harder days push them farther off the line.
5. **Shortcuts (1–3):** tree run, narrow gully or cliff jump that rejoin the route; save 1–3 s if clean, cost more on a crash.
6. **Jumps:** a few lips where a good landing matters.
7. **Obstacles:** trees/rocks dense off-piste, sparse near the route, never blocking the path between consecutive gates.
8. **Snow zones:** groomed on route, powder off-piste, occasional ice on fast sections.
9. **Start, finish, split checkpoints.**

## Bot validation
A bot skis the main route through every gate. If unfinishable, a gate is unreachable, or the bot's time is out of range → reroll with a new sub-seed. Never ship a broken mountain.

## Difficulty by weekday
Monday easiest, building through the week. Saturday = long, hard run. Sunday = chaos (fog/ice/twist).

All generator numbers (gate spacing, bend tightness, tree density…) go in a config. Must follow [[Determinism]] (seeded PRNG).
