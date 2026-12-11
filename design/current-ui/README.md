# Schussle: current UI (for the redesign)

Screenshots of every screen as of 2026-12-10, in two sizes:
- `desktop/`: 1280×720, keyboard
- `phone/`: 390×844 portrait (shown at 2×), touch controls

Some states were set up by hand for the screenshots (finish screens, leaderboard names, popups). The player names and times are made-up samples. The game itself is real and running.

## What Schussle is

A daily downhill ski speedrun in the browser. Every day there's one new mountain, the same for everyone. You race it as often as you like, and your best time goes on a global daily leaderboard. Players mostly arrive from TikTok on their phones, so the game must start within seconds, with no sign-up. Every day we post a vertical video of yesterday's top runs replayed on top of each other.

**Art style:** cartoony 3D, toon shading, chunky low-poly shapes, bright colours, white snow, pine trees, dark outlines. The UI currently uses heavy italic Arial Black numbers, semi-transparent navy panels and light-blue buttons.

## Screens

| File | Screen | What it does |
|---|---|---|
| 01-start | Start | The mountain behind, the skier waiting. "Press any control to start" plus the controls. The run starts on your first input. |
| 02-countdown | Countdown | 3-2-1-GO on the very first run. Restarts skip it. |
| 03-skiing | Racing HUD | Timer (top centre), date (top left), gates passed "Gates 0/7" (top right), 🏆 leaderboard and ⚙ settings buttons, speedometer (bottom left: speed, bar with normal and tuck top speed, acceleration, peak). The yellow arrow over the course marks the next gate. Phone also has ⚑ (back to last gate) and ↻ (restart). |
| 04-ghost-gap-and-split | Ahead of your ghost | Your best run plays as a see-through blue ghost. Green "−0.42" next to the timer = the live gap to the ghost. "Split 1 12.31 −0.42" pops up at a checkpoint. "Best 38.84" under the timer. |
| 05-behind-ghost | Behind your ghost | Same, in red. |
| 06-jump-boost-popup | Popups | "Jump boost +9 km/h" after a good landing; "Shortcut!" when you take a shortcut. |
| 07-missed-gate-void | Missed a gate | Every gate is mandatory. Missing one marks the run void (red banner) until you go back to the last gate (Backspace, or ⚑ on phones, which pulses red). |
| 08-settings | Settings | Volume slider, mute, ghost on/off. Opens from ⚙. |
| 09-leaderboard | Leaderboard | Today's top 100: rank (gold/silver/bronze for 1–3), name, time. Your row is highlighted. Player count, countdown to the next mountain, your name with "change". Opens from 🏆 or L. |
| 10-finish-first-run-pick-name | Finish, first run | Time, "Personal best!", gates/shortcuts/splits, then the name entry (no account: you just pick a display name, 3–16 characters). |
| 11-finish-new-best-with-rank | Finish, new best | "New personal best! −1.23", your rank today "#3 of 41", link to the leaderboard, ▶ Watch best run. |
| 12-finish-slower-run | Finish, slower | "+1.86 vs best", plus times you went back to a gate, crashes. |
| 13-finish-void | Finish, void | You crossed the line with a gate missed: red time, "this run doesn't count". |
| 14-watching-replay | Replay | Watching your best run again: "REPLAY · Best run 37.19" badge at the bottom. |

## Known problems with the current UI

- **Phone:** the four round buttons (🏆 ⚙ ⚑ ↻) overlap the timer and the "Best" time. The top bar is crowded.
- The finish panel is a plain stack of text lines, with no hierarchy between the result, the stats and the actions.
- The speedometer is large for what players need. It's a tuning tool that turned into HUD.
- The date reads like a debug label ("Thursday 2026-12-10").
- There is no menu: the game drops you straight onto the slope.
- Restart and "back to last gate" are keyboard-only on desktop (R, Backspace), and nothing on screen tells you this except the start hint.

## What's new in the redesign

1. **Main menu.** Should still get people skiing in one tap (they come from a TikTok link). Ideas: big "Ski today's mountain" button; today's date or mountain name, difficulty (Monday easy → Saturday long and hard, Sunday chaos: fog, ice or night), your best time and rank today, countdown to the next mountain; leaderboard; customize; settings.
2. **Customization.** The skier is modular. Current parts in the 3D model:
   - head: male, female
   - helmet: dome, beanie, cone, viking
   - goggles: wrap, visor, round
   - jacket: classic, bell, arrow
   - pants: slim, baggy
   - skis: classic, twin, powder
   - mittens, boots (one style each for now)
   - each part has colour variants
   - planned: **ski trail colour/effect** (the most visible item: it shows in the daily TikTok video), crash effects, finish celebrations
   
   Later these will be unlocked with coins earned by playing (cases/rarities) and some sold directly, so leave room for a locked/owned state, a rarity colour and a price. Everything is cosmetic only.
3. **Everything above, restyled.** HUD, finish, leaderboard, settings. Must work on a portrait phone with thumbs on the left and right halves of the screen (those are the steering zones), and on desktop.

## Constraints

- Plain HTML/CSS over a Three.js canvas (no UI framework). Keep it light: fast loading matters.
- The HUD must not cover the middle of the screen while skiing (you need to see the course ahead).
- Touch steering: holding the left/right half of the screen steers, dragging up tucks, dragging down carves. Buttons must be away from where thumbs rest.
