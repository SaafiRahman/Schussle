<p align="center">
  <img src="docs/media/banner.png" alt="Schussle" width="720" />
</p>

<p align="center">
  <b>A daily downhill ski racing game in the browser.</b><br />
  A new mountain every day, the same one for everyone, and one leaderboard.<br /><br />
  <a href="https://schussle.com"><b>▶ Play at schussle.com</b></a>
</p>

<p align="center">
  <img src="docs/media/gameplay.gif" alt="Skiing fast through a cliff gully" width="800" />
</p>

## What it is

Every day at midnight (US Eastern) a new mountain appears. Everyone in the world gets the same one. You race it as many times as you like to set your best time and climb the day's leaderboard. When the day ends, that mountain is gone for good.

- **Free, no download, no account.** It runs in the browser on a computer or a phone and is playable within seconds.
- **Instant restart.** One key and you're back at the top.
- **Race ghosts:** your own best run, or the player just ahead of you on the leaderboard.
- **A week with a shape:** Monday is easy, the mountains get harder through the week, and Sunday is chaos day.
- **Fair:** everything you can earn or buy is cosmetic. The physics are the same for everyone.

| | |
|---|---|
| ![The menu with today's mountain](docs/media/menu.jpg) | ![Through a cliff gully at speed](docs/media/gully.jpg) |
| ![Landing a jump for a speed boost](docs/media/jump.jpg) | ![Jumping onto a sheet of ice](docs/media/ice-jump.jpg) |

## Controls

| Keyboard | Phone | Action |
|---|---|---|
| A / D or ← / → | ◀ ▶ | Steer |
| W or ↑ (hold) | Tuck | Tuck: faster, but wider turns |
| S or Space (hold) | Carve | Carve: tight turns that bleed speed |
| R | Restart | Restart from the top |
| Backspace | ⌫ | Back to the last gate |

## How it works

**Mountains are made ahead of time.** A generator (`scripts/generate.ts`) builds each day's mountain from the date: a winding route, terrain shaped around it, gates, jumps, shortcuts, trees, rocks and snow types (groomed, powder, ice). Each one is saved as a JSON file, so old days never change when the generator does. Before a mountain ships, a bot skis it through every gate. If the bot can't finish, or its time is outside the target range, the mountain is thrown out and made again.

**Replays are only button presses.** The simulation runs at a fixed 60 ticks per second, separate from rendering. A run is stored as one small bitmask per tick (left, right, tuck, carve), run-length encoded. Replaying those inputs reproduces the run exactly, to the tick. That is what drives the ghosts, the replays and the leaderboard checks.

**Deterministic on every browser.** For replays to match everywhere, the simulation never uses `Math.sin`, `Math.cos`, `Math.atan2`, `Math.exp` or `Math.random`, whose results can differ slightly between browsers. It has its own versions in `src/sim/math.ts` and a seeded random number generator. The simulation (`src/sim/`) has no Three.js imports, so the same code runs in the browser, in Node and on the server.

**The server re-skis every run.** The game only ever sends the inputs. A Supabase Edge Function (`supabase/functions/run`) packs the same simulation, skis the run again and takes the time from that. A made-up time can't reach the leaderboard.

**The daily recap video.** A private page (`replay/`) loads a day's top runs, skis them all at once on the same mountain and draws their trails. It encodes the video frame by frame with the browser's `VideoEncoder`, so no frames are dropped however slow the computer is.

## Tech

- **Three.js**, **TypeScript** and **Vite**, with toon shading and outlines for the cartoon look
- **Custom movement physics** over a heightmap, with no physics engine
- **Supabase** (Postgres, row-level security, Edge Functions) for the leaderboard and the run checks
- **Vercel** for hosting

## Running it locally

```bash
npm install
npm run dev        # the game at http://localhost:5173
npm run check      # a bot run and its replay must match exactly
npm run gen        # generate upcoming mountains into public/tracks/
npm run build      # type check and production build
```

## Project layout

```
src/sim/        deterministic simulation: skier physics, terrain, replays, math (no Three.js)
src/gen/        the mountain generator and its bot
src/render/     everything drawn with Three.js
src/net/        leaderboard and accounts (Supabase)
src/config.ts   every tunable number, with a comment each
public/tracks/  one generated mountain per day
replay/         the recap video page
supabase/       database schema and Edge Functions
scripts/        generator, checks and deploy scripts
```
