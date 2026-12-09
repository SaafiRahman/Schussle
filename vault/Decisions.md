---
tags: [log]
updated: 2026-12-08
---
# Decisions

Dated log: decision, options considered, why. Newest first.

## 2026-12-08: Skier model = heading + planar velocity with a grip budget
- **Decision:** skis have a heading; velocity is split into along-ski and sideways parts each tick. Grip removes up to `gripAccel` of sideways speed per second and turns it into forward speed (≈ no loss); anything over that is a skid that bleeds speed. Carve = higher turn rate + less grip + brake.
- **Options:** pure "velocity follows heading" (no skid possible) or a full friction model (harder to tune).
- **Why:** gives grippy arcade turning with a natural skid on hard turns at speed, using a handful of tunable numbers.

## 2026-12-08: Timer and finish
- **Decision:** the skier stays frozen at the start until the first input; finish time uses sub-tick interpolation at the line (still deterministic).
- **Why:** brief says the timer starts on first input; sub-tick times avoid lots of ties on the leaderboard.

## 2026-12-08: Run the sim in Node without extra packages
- **Decision:** `node --experimental-strip-types` runs the TS sim directly; no `tsx`/`@types/node`.
- **Why:** no new dependencies; keeps the sim provably free of browser/Three.js code.

## 2026-12-08: Project vault is the source of truth
- **Decision:** All design, progress and tuning notes live in `vault/`. `CLAUDE.md` is only the starting brief and working rules.
- **Why:** one place to keep current; the brief stays as written.

## 2026-12-08: No AI attribution in commits/PRs
- **Decision:** `.claude/settings.json` sets empty commit/PR attribution. Commits use the user's own git identity.
- **Why:** user's rule in the brief.
