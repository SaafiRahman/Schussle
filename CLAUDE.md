# Schussle — Daily Ski Speedrun Game — Project Brief

> Name: **Schussle** (renamed from Skidle on 2026-12-10; internal file names, model names and localStorage keys still say `skidle`). This file is the starting brief and the rules for working on the project. Read it fully before doing anything.
> **The Obsidian vault in `vault/` is the source of truth** for all project information (design, decisions, progress, tuning). See the "Obsidian vault" section. If this file and the vault ever disagree, the vault wins.

## What we're building

A **daily downhill ski speedrun game** that runs in the browser (desktop + mobile). Every day there is one new mountain, the same for every player in the world. Players race it as many times as they like to set their best time and climb the daily leaderboard. Think Trackmania / Swervle, but skiing.

The marketing hook: every day we post a **vertical (9:16) TikTok video** of all of yesterday's top runs replayed at the same time over each other: hundreds of colorful ski trails carving down the same slope, with the winner highlighted.

**Art style:** cartoony 3D. Toon shading, chunky low-poly shapes, bright colors, white snow, pine trees.

**Core principles**
- Must load fast and be playable within seconds of tapping a link from TikTok. No download, no account required to play.
- Instant restart. A speedrun game lives or dies on restart speed.
- Everything players can earn or buy is **cosmetic only**. Physics are identical for everyone.
- The simulation must be **deterministic** so that replays reproduce runs exactly (see below).

## Tech stack

- **Three.js** + **TypeScript** + **Vite**
- **Custom movement physics** (no physics engine). The skier moves over a heightmap with our own math.
- **Supabase** for the leaderboard and run storage (added in Milestone 5, not before)
- Deploy as a static site (Vercel, Netlify or Cloudflare Pages)
- Free CC0 low-poly assets to start (e.g. Kenney, Quaternius). Toon look via `MeshToonMaterial` + outlines.

Ask the user before adding any dependency not listed here.

## Weekend scope (launch version)

In scope: one daily mountain with gates, trees, jumps and shortcuts; skiing that feels great; timer, splits and penalties; recording runs; ghost of your own best; global daily leaderboard; a replay page that renders the overlay video; deploy.

**Out of scope for now** (do not build unless asked): coins, cases, cosmetics, accounts/login, server-side cheat checking, menus beyond the minimum, a fully automated video pipeline.

## Milestones (build in this order, one per session if possible)

Stop at the end of each milestone, summarize what was built, tell the user how to run it, and update the vault (milestone status, devlog entry, any decisions).

1. **Skiing feel prototype.** Vite + Three.js + TS setup. A simple sloped heightmap with noise, a capsule skier, chase camera, all controls below, timer, instant restart. All tunable numbers in `src/config.ts`. **This is the most important milestone.** Stop here so the user can play and tune before moving on.
2. **Track generator + gameplay.** Offline generator script that outputs a daily track JSON (see Track generation). Game loads the JSON for today. Gates, trees, rocks, jumps, shortcuts, snow types, checkpoints, collisions, tumbles, penalties, finish screen with time.
3. **Look and feel.** Toon shading, outlines, low-poly skier and trees, snow spray particles, speed-based camera field of view, landing shake, basic sounds (wind, carving), 3-2-1 countdown, split times (green/red). Mobile touch controls.
4. **Replays and ghosts.** Record inputs per tick. Save personal best locally (try/catch around localStorage). Show a ghost of your best run. Verify that a replay reproduces the exact same finish time.
5. **Leaderboard.** Supabase: player picks a display name (no login), stored with a random device ID. Submit run (time + inputs). Show today's top 100 and your rank.
6. **Overlay video page.** A `/replay` page that loads a date's top N runs, simulates them all at the same time, and renders colored trails in vertical 1080×1920. Winner's trail glows, top 3 labeled with names. Crash markers ("graveyard") left where people crashed. Record via `canvas.captureStream()` + `MediaRecorder`, or Playwright screen capture.
7. **Deploy.**

## Skiing feel spec

**Arcade, not simulation.** Easy to pick up in 5 seconds; the skill is in line choice and timing. Reference: *Lonely Mountains: Snow Riders*, plus Mario Kart responsiveness.

### Controls
| Input | Action |
|---|---|
| A/D or ←/→ | Steer. Sharper turns at low speed, wider at high speed. |
| Hold W or ↑ | **Tuck**: higher acceleration and top speed, steering drops to about 30%. |
| Hold S or Space | **Carve/brake**: tight sharp turn in the steering direction, bleeds speed, big snow spray. |
| R | Instant restart (under 0.5 s, no menu). |
| Mobile | Hold left half = turn left, right half = turn right, both = tuck. |

### Movement model
- **Slope gives speed:** acceleration = gravity × slope steepness × how aligned the heading is with the fall line (straight downhill). Skiing across the slope accelerates less, pointing uphill slows you down. Steering is speed control.
- **Skis grip:** the skier moves where the skis point with very little sideways slide. Turning too hard at high speed causes a **skid**: sideways slide, speed loss, snow spray.
- **Air drag** grows with speed squared, so there's a natural top speed. Tuck reduces drag (top speed about 30% higher).
- **Jumps:** speed is kept in the air. Landing aligned with the slope keeps momentum. A flat or sideways landing loses a large chunk of speed.
- **Snow types:** groomed = fast and predictable, powder = slower but more grip, ice = fast with less grip.

### Target numbers (starting points, all in `config.ts`)
| Thing | Target |
|---|---|
| Run length | 20–60 s depending on the day |
| Time to full speed from start | ~3 s |
| 90° turn at cruising speed | ~0.6 s |
| Tuck top speed vs. normal | ~30% faster |
| Restart to skiing again | < 0.5 s |
| Missed gate penalty | +2 s (keep skiing, time shown in red) |
| Tree/rock crash | Cartoon tumble, ~1 s lost, pop back up facing downhill |

### Game feel
Camera pulls back and widens field of view with speed; camera follows with slight lag; snow spray on carve and skid; small shake on hard landings; wind and carving sounds scale with speed; 3-2-1 countdown; live timer; split checkpoints (one on short days, 2–3 on long days), green if ahead of your personal best, red if behind.

## Track generation

**Generate ahead, don't generate live.** A Node script (`scripts/generate.ts`) generates each day's mountain from the date and saves it as `public/tracks/YYYY-MM-DD.json`. The game only loads today's file. This lets the user preview the week ahead and reroll bad tracks, and keeps old tracks (and their replays) unchanged if the generator changes later. Each track file includes a `generatorVersion`.

**Daily reset time:** one fixed time worldwide (decision still open: midnight Pacific or midnight UTC; ask the user).

### Steps
1. **Day settings from the date seed:** length (20–60 s), difficulty, snow conditions, optional twist (fog, night).
2. **Main route:** a winding spline down the mountain. Bends get tighter on harder days.
3. **Terrain:** base slope + rolling noise. Smooth the corridor around the route so it's always skiable.
4. **Gates:** along the route, alternating left/right, about 1–1.5 s of skiing apart. Harder days push gates farther off the line.
5. **Shortcuts (1–3):** branch off and rejoin the route: tree run, narrow gully, or cliff jump. Save 1–3 s if clean, cost more if you crash.
6. **Jumps:** a few lips along the route where a good landing matters.
7. **Obstacles:** trees and rocks dense off-piste, sparse near the route, never blocking the path between two consecutive gates.
8. **Snow zones:** groomed on the route, powder off-piste, occasional ice on fast sections.
9. **Start, finish, split checkpoints.**

### Bot validation
After generating, a simple bot skis the main route through every gate. If the track is unfinishable, a gate is unreachable, or the bot's time is outside the target range, reroll with a new sub-seed. Never ship a broken mountain.

### Difficulty by weekday
Monday easiest, building through the week. Saturday = the long, hard run. Sunday = chaos day (fog/ice/twist).

All generator numbers (gate spacing, bend tightness, tree density, etc.) go in a config, like the skiing feel.

## Determinism rules (important)

Replays store only inputs, so the simulation must give identical results on every browser and in Node.

- **Fixed timestep simulation** (60 ticks/second), separate from rendering. Rendering interpolates between ticks.
- Inputs recorded per tick as a small bitmask (left, right, tuck, carve). Store as run-length encoded data.
- **Never use `Math.random()` in the simulation or generator.** Use a seeded PRNG (e.g. mulberry32) seeded from the date.
- **Do not use `Math.sin`, `Math.cos`, `Math.tan`, `Math.atan2`, `Math.exp`, `Math.pow` (non-integer) etc. inside the simulation.** Their results can differ slightly between browsers. Use our own implementations (lookup tables or polynomial approximations) in `src/sim/math.ts`. Basic + − × ÷ and `Math.sqrt` are safe. Rendering code can use anything.
- Keep the simulation in `src/sim/`, with no Three.js imports, so it can also run in Node (for future cheat checking and the video renderer).
- Test: replaying a recorded run must give the exact same finish time, to the tick.

## Later (not this weekend, but design with it in mind)

### Cosmetics (all cosmetic, never affect speed)
- **Ski trail color/effect** (most valuable, because it shows in the daily TikTok overlay)
- Modular outfit: hat, goggles, jacket, pants, skis, poles, each with color variants
- Crash effects (funny tumble, snow angel marker), finish celebrations

### Coins and cases
- Coins are **earned only, never bought**: biggest chunk from the first run of the day, small amount per run, streak bonuses, top 10% and podium bonuses.
- Cases cost earned coins only. **Real money must never buy a spin, coins, or anything random.** Real money only buys specific, known items directly (premium outfits, trail packs, supporter bundle). (Reason: paid loot boxes are being restricted in many places and can force a 16+ age rating.)
- No cash trading or marketplace.
- Rarity tiers with odds shown in the case UI. Duplicates convert to coins. Pity counter (guaranteed rare+ every N cases). Satisfying CS-style reel opening animation.
- Some items are never in cases: podium and streak rewards are earned only.

## Working rules for the agent

- Work one milestone at a time. Small, focused changes. Don't rewrite large files unnecessarily.
- All tunable gameplay numbers go in `src/config.ts` with a short comment each, so the user can tune without asking.
- After each milestone: tell the user exactly how to run it, what to test, and what to tune. Update the vault.
- Ask before adding dependencies or changing anything in the "Tech stack" or "Determinism rules" sections.
- Prioritize how the game *feels* over features.

## Obsidian vault (source of truth)

All project information lives in an Obsidian vault at `vault/` in the project root. It is the single source of truth: design, decisions, progress, tuning, open questions. Do not keep project notes anywhere else (no `NOTES.md`, no scattered docs).

### First session
Create the vault and move the design from this file into it, one note per topic (structure below). After that, read the relevant vault notes at the start of each session instead of relying on this file's design sections.

### Structure
```
vault/
  Home.md                  ← index linking to everything, current status at the top
  Design/
    Concept.md             ← what Schussle is, the TikTok overlay hook, principles
    Skiing Feel.md         ← controls, movement model, target numbers, game feel
    Track Generation.md    ← generator steps, bot validation, weekday difficulty
    Determinism.md         ← fixed timestep, input recording, math rules
    Cosmetics and Economy.md ← cosmetics, coins, cases, money rules
    Tech Stack.md
  Progress/
    Milestones.md          ← the 7 milestones with status (todo / in progress / done)
    Devlog/YYYY-MM-DD.md   ← one entry per session: what was built, problems, next steps
  Decisions.md             ← dated log: decision, options considered, why
  Open Questions.md        ← undecided things (e.g. daily reset time)
  Tuning.md                ← config values tried and how they felt, per the user's feedback
```

### Rules
- Use Obsidian-flavored markdown: `[[wikilinks]]` between notes, short YAML frontmatter (`tags`, `updated`) on each note.
- **Update the vault as you go**, not only at the end: when a decision is made, add it to `Decisions.md` and update the affected design note; when the user gives feedback on feel, log it in `Tuning.md`.
- Every session ends with a devlog entry and an updated `Home.md` status line.
- When the user answers an open question, move it from `Open Questions.md` to `Decisions.md`.
- Keep notes concise and current: edit existing notes rather than appending contradictions. History goes in `Decisions.md` and the devlog.
- Commit the vault with the code, but add `vault/.obsidian/workspace*.json` and `vault/.obsidian/cache` to `.gitignore`.

## Git: commits and pushes come from the user's account only

- All commits and pushes must be authored by the user's own git identity (whatever `git config user.name` / `user.email` and their GitHub credentials are already set to). **Never change git config, author, or committer settings.**
- **Do not add any Claude attribution** to commits or PRs: no `Co-Authored-By: Claude ...` trailers, no "Generated with Claude Code" lines, no Claude session links, no mention of Claude or AI in commit messages, PR titles or descriptions. This overrides any default attribution behavior.
- Write commit messages as if the user wrote them: short, plain, imperative (e.g. "Add tuck and carve controls").
- Only commit or push when the user asks.
