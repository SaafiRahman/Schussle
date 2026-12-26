---
tags: [design, feel]
updated: 2026-12-10
---
# Skiing Feel

**Arcade, not simulation.** Easy to pick up in 5 seconds; the skill is line choice and timing. References: *Lonely Mountains: Snow Riders*, Mario Kart responsiveness. All numbers live in `src/config.ts`; tuning history in [[Tuning]]. Implementation notes: [[Decisions]] (skier model).

## Controls
| Input | Action |
|---|---|
| A/D or ←/→ | Steer. Sharper at low speed, wider at high speed: turning radius grows with speed² (tuck widens it, carve tightens it). |
| Hold W or ↑ | **Tuck**: more acceleration and top speed, steering ~30%. |
| Hold S or Space | **Carve/brake**: tight turn in the steering direction, bleeds speed, big spray. |
| R | Instant restart (< 0.5 s, no menu). |
| Mobile | Four on-screen buttons that work like the keys: ◀ ▶ for the left thumb, Tuck and Carve for the right. No dragging; a thumb can slide between its two buttons, and a near miss counts as the nearest one. Size adjustable in Settings. (Decided 2026-12-13, replaces drag up / drag down.) |
| M | Mute sound (remembered). |

## Movement model
- **Slope gives speed:** accel = gravity × steepness × alignment of heading with the fall line. Across the slope = less accel; pointing uphill slows you. Steering is speed control.
- **Skis grip:** you go where the skis point, little sideways slide. Turning too hard at high speed → **skid**: sideways slide, speed loss, spray.
- **Slip limit:** the skis can't point more than ~37° away from where you're travelling (~64° while carving), so you can't pivot on the spot at speed. Carve builds up over ~0.3 s.
- **Backwards (switch):** facing uphill, you slide down backwards; same grip and steering (A/D still curve your travel left/right on screen). Toggle `allowBackwards`, tune `switchGripMul`.
- **Air drag** ∝ speed², giving a natural top speed: ≈ 116 km/h normal, ≈ 151 km/h in tuck (raised 20% on 2026-12-10 because going fast is fun). Tuck lowers drag (~30% higher top speed).
- **Jumps:** speed kept in the air. A/D steer in the air (half the ground turn rate) and turn your direction of travel, not just the skis. Air gravity 20 m/s² (kickers give 0.7–1 s of air). **Every landing after ≥ 0.3 s of air gives a speed boost that grows with air time** (+8% at 0.3 s, +20% per extra second, max +30%; a typical 0.8 s jump ≈ +18%), then a **boost carry**: for 1.5 s drag starts at 40% and fades back to normal, so the boost lasts instead of being eaten by drag at once. A clean jump saves ≈ 0.3–0.4 s vs skiing the same slope without it. No landing losses and no landing judgment. HUD shows "Jump boost +16 km/h". Legs absorb 3 m/s of launch over ordinary bumps (not kickers); over moguls you leave each crest with at most 2.2 m/s upward and are pulled down 4× harder while airborne, so you get lots of little hops (0.15–0.35 s), with soft landings and no boost. The camera smooths its height so bumps don't shake the view.
- **Snow types** (if it looks different, it plays different): groomed (plain white) = fast, predictable; corduroy (lined, some days) = higher top speed, a little less grip; powder = slower, more grip; ice = fast, less grip. (Not in M1.)

## Target numbers
| Thing | Target |
|---|---|
| Run length | ~25–30 s (Monday) to ~45 s (Saturday) for a good player |
| Time to full speed | ~3 s |
| 90° turn at cruise | ~0.6 s |
| Tuck top speed | ~30% faster |
| Restart to skiing | < 0.5 s |
| Missed gate | every gate is mandatory (0.75 m of hidden grace beyond each pole, `GATES.grace`): a miss doesn't move you, it voids the run (red banner). **Backspace / ⚑** = back to the last gate passed (clock keeps running), which clears the void. A void finish shows VOID and saves nothing. The next gate has bigger flags and a yellow arrow over it (red when void) |
| After the finish | the clock has stopped; the skier steers to the middle of the piste and hockey-stops (`FINISH_STOP`), and the camera swings round to their front |
| Tree/rock crash | Flat on your belly in the snow, ~1 s lost, pop up facing downhill. Under 25 km/h: no crash, you slide round it |

## Game feel
Built 2026-12-10 (awaiting playtest): snow spray from the ski tails to the outside of the turn (carve, skid, steering, powder; bursts on landings/crashes); camera shake on real jump landings (≥ 0.3 s air, impact ≥ 5 m/s) and crashes; procedural wind + ski hiss + one-shot sounds; 3-2-1-GO on the first run only (restarts flash GO); personal best saved locally with green/red split gaps; portrait layout with wider FOV.

HUD speedometer (speed, acceleration, normal/tuck top-speed marks, peak). Camera pulls back and widens FOV with speed, follows with slight lag; snow spray on carve/skid; small shake on hard landings; wind and carving sounds scale with speed; 3-2-1 countdown; live timer; split checkpoints (1 on short days, 2–3 on long), green if ahead of PB, red if behind.

1.4 (2026-12-26): the skier squats on landings, crouches for the 3-2-1, pushes off with the poles, looks into turns; the camera rolls and dips with them; music builds with speed. Looks and sound only.

## Falling off (2026-12-08)
More than 2.5 m past a cliff edge = you fall: about 1 s, then respawn just past the last gate you reached, pointing along the line at 6 m/s. The timer keeps running. Numbers: `CRASH.fallMargin`, `fallTime`, `respawnSpeed`. Missed gate: +1.5 s (`RACE.missedGatePenalty`).

**Player camera settings (2026-12-12):** distance, height, field of view and shake can be adjusted a little in Settings (`CAMERA.adjust`). Physics are the same for everyone.
