---
tags: [marketing, strategy]
updated: 2026-12-25
---
# Viral Strategy (approved 2026-12-25)

Asked for by the user: "we are still bleeding players. And reddit posts are not cutting it." See also [[Posting Kit]] and [[Recap Stories]].

## Where we are (live totals, Dec 15 to 25; Dec 25 not over)
- 84% of first-timers came from Listdle. New people a day: 2,872 (Dec 20), 589, 479, 439, 309. Returning people hold up better: 255, 283, 275, 245 (Dec 21 to 24).
- Reddit brought 39 first-timers in all, shared links 29. Instagram is small but rising: 20, 11, 32 (Dec 23 to 25). TikTok can't be seen (no clickable link under 1,000 followers).
- Back the next day (first-timers Dec 19 to 24): Google 21%, Listdle link 12%, Listdle embed 2%.
- 10+ runs on the first day: 29% back the next day. Finished but under 5 runs: 7%. Never raced: 2%. (Keen players do both; it doesn't prove more runs cause it.)
- Phones, without the embed: 72% start the race, **41% finish one**. PC: 79% and 59%.
- 24,000 to 39,000 runs started a day since Dec 20, by 300 to 960 people.

## What Swervle did (all 278 of its public TikToks, read 2026-12-25)
- 3.97M views in five months. Median 4,989. 14 of 278 passed 50,000. The ten biggest hold 53% of all views.
- First videos: 3,770 (Jul 26), then 68,400 (Jul 31, "over 8,000 races"). Ours: 9 videos, 122 to 511.
- About 14 videos a week since September.
- "150K races" on Aug 15 was **1,600 players**. An unofficial fan site showed 1,511 ranked on Dec 25; we had 190 at about the same time.
- **Races follow the hits.** Rock bounce (751,600 views, Nov 24): 126k → 298k → 489k → 731k racers a day (Thanksgiving week helped). Secret tunnel (559,600, Dec 15): 214k → 389k → 478k → 586k. Both fade within about two weeks.
- The biggest are one thing you can see: rock bounce, secret tunnel, barrel roll, deer, water jump, snow. "Top 100" videos mostly get 600 to 6,000.
- Early push: r/ClaudeAI post about the everyone-at-once replay (210 upvotes, about Jul 24), then small creators from Aug 11 to 19. Races went 10k → 35k → 90k → 155k in the videos of Aug 11 to 14, with its own 62,500-view video on Aug 10; which one did it can't be told apart.

## The plan
**Approved by the user 2026-12-25** ("that sounds like a good plan, we should do that"). **The daily recap stays**: planned mountains give it a story once or twice a week, it opens on what happened on the mountain, and "Welcome to day N" is tried after the hook. The short extra clip is dropped first if two posts a day is too much.
1. **Build the mountain for the video.** One or two days a week, one odd visible thing planned ahead. First: a hidden shortcut, filmed as "how long until someone finds it", with a % counter (`run_stats.shortcuts` already counts them).
2. **Hook = the thing on the mountain, not a name or a time.** Strangers don't know the players.
3. **Two videos a day**: the story, plus a 10 to 20 s clip of one moment (crash, huge jump, shortcut), little text, no voice (built 2026-12-25: [[Short Clips]]). Same files on TikTok, Reels and Shorts.
4. **Fix the first phone run before pushing hard**: find out where the 28% who never start and the further 31 points who never finish go.
5. **Small creators**: 50 personal messages, starting with people who covered Swervle. Expect 2 to 6 videos (postmortems: 3 from about 100 emails; 12% coverage).
6. **Everyone-at-once replay story for builders** (r/ClaudeAI, Show HN): only if the user is happy to talk openly about building with AI.
7. **Winter dates**: New Year's Day; Hahnenkamm downhill on Sat Jan 23, 2027. Our own mountain, not their name or logo.

## Checkpoints
- After 14 videos of the new kind: median over 1,000 = keep going; one over 10,000 = make three more like it; all under 500 = the format is wrong, move the effort to creators.
- Ads only behind a video that already did well by itself.

## Not now
Gaming subreddits, Poki (web-exclusive, about five years), Discord Activity, ads on ordinary videos. CrazyGames later: our embed players almost never came back.

## Weak spots in the evidence
Views to players was never measured for Swervle, only seen moving together. Its race counts are its own. Dates come from the TikTok video numbers. Clip advice from blogs is rules of thumb.

## Where new phone players quit (Dec 19 to 24, first day, without the Listdle embed: 855 people)
- 57 (7%) open the game and start nothing. 49 (6%) start the bunny hill and don't finish it.
- **131 (15%) finish the bunny hill and never start the mountain.** Its finish screen's big button is GET MY REWARDS (pick a name), then the globe, then the race. Of everyone who finished it: with a name 93% went on to race, without one 67% (keen people also pick names, so the name step isn't proven to be the cause). PC: 227 of 2,111 (11%).
- **269 (31%) start the mountain and never finish it that day**; 163 of them start only one run. Why isn't known: only 8 have a skied time saved (about 27 s, the middle one).
- Proposed, not built: after the bunny hill, SKI TODAY'S MOUNTAIN as the big button and the rewards second; and record how far down the first run gets, to see where they stop (database and privacy page change: ask first).

## First planned mountain: Jan 4, 2027 (Nebelwand)
- Built on branch `secret-mountain`, in `C:\Homework\schussle-secret` (not committed, not live). `scripts/secret.ts` hides a line through the trees at the first big bend, 165 to 325 m; saves the bot 2.9 s. The gate beside it is taken away (7 gates left), medals unchanged.
- Not counted on the menu; "SECRET FOUND!" on the screen, "Secret found" on the finish card. `run_stats.shortcuts` bit 2 (value 4) says who took it.
- Must be live before Jan 4 starts (midnight Eastern), with `npm run db`. The track file can be read by anyone, so somebody could find it there early.
- `node_modules` in that folder is a link to the main project's: remove the link first (`cmd /c rmdir`), before deleting the folder.
