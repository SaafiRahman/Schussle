---
tags: [log]
updated: 2026-12-08
---
# Decisions

Dated log: decision, options considered, why. Newest first.

## 2026-12-08: Skiing backwards allowed
- **Decision:** forward speed along the skis may go negative, so facing uphill slides you down backwards. Grip, drag, skid and the slip limit work in both directions. On by default (`allowBackwards`), with a `switchGripMul` knob (1.0 = no penalty).
- **Options:** keep clamping to forwards only (you just stopped when facing uphill).
- **Why:** user request; stopping dead felt wrong, and it costs almost nothing in the model.

## 2026-12-08: Slip-angle limit and carve ramp-in
- **Decision:** the skis can only point up to a max slip angle away from the direction of travel (bigger while carving); steering into a slide fades out near the limit. Carve strength ramps up over 0.3 s.
- **Options:** only lowering carve numbers (didn't stop the spin), reducing turn rate while skidding.
- **Why:** user feedback: carve made turning and stopping too easy. Measurements showed the skis could spin 450°+ while the skier slid, i.e. an instant pivot. The slip limit makes direction change only as fast as grip allows.

## 2026-12-08: Steering by speed-dependent radius
- **Decision:** full-lock turning radius = `radiusMin + radiusGrowth × speed²`; turn rate = speed ÷ radius, clamped. Tuck and carve scale the radius, so they follow the same speed curve.
- **Options:** the earlier turn-rate blend (capped at 26 m/s, flat multipliers for tuck/carve).
- **Why:** user feedback: turning should depend on speed throughout, not feel like three fixed radii. Radius ∝ speed² also keeps lateral grip demand roughly constant at high speed, so skids stay predictable.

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
