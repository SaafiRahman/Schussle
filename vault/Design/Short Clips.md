---
tags: [design, marketing, video]
updated: 2026-12-25
---
# Short Clips

The second video of the day ([[Viral Strategy]]): **one moment, about 10 to 20 seconds, no voice, one headline and one moving number.** The daily story ([[Recap Stories]]) stays the main video. If two a day is too much, this one is dropped first.

## Making one
1. `npm run video`, pick the day, press **Short clip**.
2. Pick a moment from the list; it plays with its sound. Change the words on screen if you like.
3. **Make video**: `schussle-DATE-clip.mp4` lands on the Desktop with sound.
- A day shows up only once it's over. "No sound: making it failed" on an old server: close it and start it again.

## The three kinds (`src/replay/clip.ts`, numbers in `CLIP`, `src/config.ts`)
- **Pile-up**: everyone who hit the same tree or rock, with a count. The crashes are real, but **retimed**: they arrive one after another instead of spread over minutes. No names (never single out who crashed). The strongest kind: Swervle's biggest video (752k) was one rock everyone bounced off.
- **Longest jumps**: third, second, then the longest in slow motion, seconds counting, names shown.
- **The winner**: the last 13 s from right behind them, with the clock.

## Keep it true
- Only each player's **best run** is stored. So the pile-up counts are "at least", and the jump clip says "on the leaderboard", never "of the day" (Dec 24: 3.78 s on the board, but 4.70 s in a run that wasn't finished).
- Jumps that carry over the finish line count.

## Varying it
Not the same kind two days running. Best pile-ups so far: Dec 20 (140 people, one tree), Dec 22 (41, one rock), Dec 21 (35, one tree).

## Elimination race (rough, 2026-12-25)
- User: the pile-up clip is "really boring", and a clip about the day's winner is spoiled by that day's recap. So: 100 people from the middle of the board start together, lines shut behind the first 50, 20 and 5, everyone else bursts into snow, and the last 5 race to a photo finish.
- Real runs, all from the same start. The top 25 are always left out. It picks the stretch of the board with the closest finish. Needs 125+ runs in a day.
- First in the Short clip list; numbers are `CLIP.race…` in `src/config.ts`. First one: Dec 23, places 41 to 140, won by 0.002 s.
- User, 2026-12-25: "really boring as a video, but this would be a very fun gamemode". Not a clip to post; see [[Open Questions]]. Idea not built: a beat that speeds up as the number drops.
