---
tags: [design, feel]
updated: 2026-12-08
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
| Mobile | Hold left half = left, right half = right, both = tuck. |

## Movement model
- **Slope gives speed:** accel = gravity × steepness × alignment of heading with the fall line. Across the slope = less accel; pointing uphill slows you. Steering is speed control.
- **Skis grip:** you go where the skis point, little sideways slide. Turning too hard at high speed → **skid**: sideways slide, speed loss, spray.
- **Slip limit:** the skis can't point more than ~37° away from where you're travelling (~64° while carving), so you can't pivot on the spot at speed. Carve builds up over ~0.3 s.
- **Backwards (switch):** facing uphill, you slide down backwards; same grip and steering (A/D still curve your travel left/right on screen). Toggle `allowBackwards`, tune `switchGripMul`.
- **Air drag** ∝ speed², giving a natural top speed. Tuck lowers drag (~30% higher top speed).
- **Jumps:** speed kept in the air. Landing aligned with the slope keeps momentum; flat or sideways landing loses a big chunk.
- **Snow types:** groomed = fast, predictable; powder = slower, more grip; ice = fast, less grip. (Not in M1.)

## Target numbers
| Thing | Target |
|---|---|
| Run length | 20–60 s depending on the day |
| Time to full speed | ~3 s |
| 90° turn at cruise | ~0.6 s |
| Tuck top speed | ~30% faster |
| Restart to skiing | < 0.5 s |
| Missed gate | +2 s, keep skiing, time shown red |
| Tree/rock crash | Cartoon tumble, ~1 s lost, pop up facing downhill |

## Game feel
HUD speedometer (speed, acceleration, normal/tuck top-speed marks, peak). Camera pulls back and widens FOV with speed, follows with slight lag; snow spray on carve/skid; small shake on hard landings; wind and carving sounds scale with speed; 3-2-1 countdown; live timer; split checkpoints (1 on short days, 2–3 on long), green if ahead of PB, red if behind.
