---
tags: [design, marketing, video]
updated: 2026-12-22
---
# Recap Video v2 (approved, first use 2026-12-18)

**A new format is on trial since 2026-12-23: [[Recap Stories]].**

The daily recap video, overhauled (user's idea, 2026-12-17). Before this it was one overhead camera following the pack ([[Milestones|M6]], `npm run video`), and the first two posted videos averaged **1 second watched per viewer**: people swiped away on the still title card. v2 is an *edit*: a cold-open hook, cuts between cameras, slow-motion replays of the day's moments (shortcuts above all), the winner, with a voiceover script written alongside. **Always under 60 s** (user, 2026-12-22: YouTube claimed a 62 s video): `RECAP.hardMax` 59.5 s is enforced by Make video and `voiceover.py`; `RECAP.length` (57 s) is what the director plans for, a ceiling, not a target (user, 2026-12-17): replays fill what the race leaves; on long tracks the tail of the race is cut short and replays are dropped.

## Status (2026-12-17)
Approved by the user after 7 rounds of feedback ([[Tuning]]): "honestly a good place". First posted recap in this format: Dec 17's runs, posted 2026-12-18. In `/replay/` → **Recap v2** (classic still there). Not committed yet. Dec 16 (25 skiers): 57 s, 15 shots. Voiceover: the user records/voices the script from the editor.

## How it works (rebuilt 2026-12-17 after the Swervle breakdown below)
- **In order down the course** (user: "the race is the clock"; no showing the finish early). Shots are placed by course position (`progress`), so a slower skier's moment at the halfway point plays when the video is at the halfway point, at that skier's own time.
- `src/replay/director.ts`:
  1. **Opening** (3.5 s): high camera over the start, all skiers dropping in at once (everyone starts at tick 0), hook words in big letters + hook line.
  2. **Down the course**: moments (from `analysis.ts`) at their spot, and in between, shots of **everyone** (the busiest 3 s past a spot) and **the leaders** in turn, like Swervle. At least `fillMin` of those.
  3. **Finish**: side camera on the winner crossing, on until 2nd is home when it's close. Then the classic winner card and results.
- **No slow motion** (user). Up to 2 **replays at normal speed** from the chase camera, only for something special (`replayScore`).
- **Stats in our own style, not Swervle's black cards** (user: copying their cards looks plagiaristic): the number takes over the header where the clock goes. Small label, big number, note: "FOUND THE DITCH / 8/25 / saves 1.9 s", "NOT A SHORTCUT / −4.13 s / 3 of 25 found it". Editable in the shot list.
- **Counts are worded differently each time** (user, 2026-12-18): "8 of 25 skiers", "32% of skiers", "about a third of the field", "1 in 3 skiers"; the header swaps "8/25" and "32%". In order of the video, a different start each day (`wording` in `director.ts`).
- **Spread round the field, never shaming** (user, 2026-12-19): a crash spot shows no names (no tags, no names in the line); at most 2 moments a player, the winner fewer and no replays of theirs (they have the finish); a second moment of a kind ranks lower; one moment a spot (a shortcut beats a corner cut beside it); shortcuts shown on the quickest non-winner. Times on a stretch are compared at the same pace (each run's median pace over 50 m sections), so "saves X s" isn't just "good players took it"; savings said only from 1 s. A big winning margin (≥ 1 s) is said at the finish. See [[2026-12-19]].
- **No silence** (user, 2026-12-19): the opening says how many played (and how many were new, on a day with many) from `day_totals`; quiet field shots get the day's totals, quiet leader shots the standings at that spot; a moment's second look is another player doing it, with a line. See [[2026-12-19]].
- Clock only on shots that follow one skier (their own time); none on shots of the whole field.
- `analysis.ts` finds: corner cuts off the track that aren't shortcuts (and what they saved), air with no jump where most of the field stayed down, shortcut stats, the tree/rock/edge most hit (shown at that spot with each skier's crash in turn).
- **Cameras** (`stage.ts`, render only): **wide** (high beside a spot, the field pouring through, skiers 1.5× size), **low** (by the snow past a spot, skiers coming at the camera), **side** (a cameraman far off with a long lens, only panning), **chase** (the game's own camera; replays), overview, drone. Fixed cameras never move, they turn partly toward who the shot is about, and rise if the snow blocks the view.
- **Voiceover stays** (Swervle talks through theirs; I'd only seen frames, no audio). A line per shot, editable, with a "time to say it" check; captions in the preview only (the made file has none: TikTok auto-captions, user 2026-12-18); Script/Voice file downloads.
- schussle.com at the top on every frame. Plain words (track, ditch).
- Numbers in `RECAP` in `src/config.ts`.

## Short-form retention (researched 2026-12-17)
Mostly marketing blogs, so rules of thumb, not platform facts:
- Viewers decide in the first 1–3 s; a big share of Reels/TikTok viewers skip within 3 s. Open on the action, not a title. Do the thing first, explain after.
- Change the picture every 2–5 s (cuts, camera changes, text popping in).
- Captions on screen: many watch muted.
- Shorter tends to hold better (many creators find < 30 s best); replays (loops) count as watch time. Watch the retention graph: a cliff at 2 s = bad hook; later = content didn't deliver.
- **Swervle** (a similar daily racing game, the user rates their recaps much higher): their TikTok captions lead with a number or a moment: "Out of 246,768 racers, this was the top 100", "a flying backwards finish", "RECORD ROCK BOUNCE DAY", "a very tight race". Each video has one clear moment and states the player count. (I can't watch TikTok videos, only read their captions.)

## Voice style (user, 2026-12-18; several wordings per line, rotated daily, 2026-12-19)
**Normal sentences** (user, 2026-12-20): keep the stats and numbers, but say them the way a person talks: "pister is down in 24th here, but three seconds later they're in second.", not "pister, 24th here. Second, three seconds later." Lines can span two shots when the story needs it (leave the next shot's line empty). **Commentate the race as it happens** (user, 2026-12-22): say what's going on in the shot (who leads, who's climbing, how close it is); no final places or day stories ("finished ninth", "tried 1,050 times") until the finish shots; quiet shots (the field, crash spots) get general day stats (finishers, crash-free runs, total crashes, changes at #1). Never how many were new. Don't keep naming one player (user, 2026-12-22: too much pister). **Spread the script round the field** (user, 2026-12-20): the winner in 2 lines at most (their comeback or lead, and the win); the rest about other players and what the day showed (a first-timer on the podium, who lost a place late, a gully most people found). Look for stories in "The day" section of `recap:watch` too (when #1 changed hands, who tried hardest, a late first-timer, back-to-back wins). No clock times (user, 2026-12-20: players are in different time zones; say "in under an hour", "12 times", not "at 9 pm"). The ending is only the sign-off (user, 2026-12-20): once the winner is said, no more players (no runner-up near miss, no other player's story); wrap up the day and point to today's mountain. Skip the expected (user, 2026-12-20: "the top ten never crashed" is what you'd expect from the top); say what's surprising.
Natural, not robotic: whole sentences the way a person would say them. The user's own example: "6 players cut this corner, but Pister saved the most time, shaving off 0.96 seconds." Times said as you'd say them ("3 seconds", "0.96"), not "3.00". The default lines in `director.ts` follow this; the user still edits each day's script by hand.

## Opening line
Every video's voiceover starts "Welcome to day X of Schussle." (user, 2026-12-17; see [[Decisions]]), then how many **finished** (the skiers on screen; was everyone who started, which read wrong: 126 said over 96 skiers, 2026-12-20), never how many were new (user, 2026-12-22; removed from the director). The hook stays on screen over it and is said on the next shot.

**Yesterday, not today** (user, 2026-12-20): the video goes out the day after, so the lines say "yesterday" / "yesterday's mountain" (opening, crash spots, biggest air, nothing found), and the sign-off points at today's mountain ("Today's mountain is already up"), not "new mountain tomorrow".

## Editing (2026-12-19)
**Script in 3 steps** (user, 2026-12-20): (1) the director writes a baseline script; (2) Claude rewrites every line in `recaps/YYYY-MM-DD.json` to sound natural and punchier (short, spoken, one idea a line, numbers said once, fits each shot at `wordsPerSecond`; big numbers take longer to say than they look); (3) the user edits the result. Claude "watches" with `npm run recap:watch -- DATE`: it replays every run in the saved edit in Node and says, shot by shot, who leads and by how much, overtakes, crashes near the camera, who's followed and what they do (headless rendering is too slow, [[Lessons]]). Write about what's really on screen: storylines (comebacks, a lead lost at the bottom, a first-timer on the podium), not the director's stats reworded (user, 2026-12-20).

Your changes in /replay/ are kept on the device and, in dev, in `recaps/YYYY-MM-DD.json`; editing that file updates the open page at once (so Claude can change a scene without a Rebuild). Rebuild keeps every field you changed (`Shot.auto` holds the director's first version); Reset starts over.

## Camera safety net
Crash montage: only crashes where the Schussler stays in place for the shot (players put back at a checkpoint vanish mid-shot), each filmed from its own approach.
Every shot's camera is planned over the whole shot before it plays, smoothed, then checked (too fast a turn or zoom, skiers out of view or behind snow, skiers too small). A shot that fails is filmed by another camera automatically, and the editor shows the swap. The settings are in `RECAP` in `src/config.ts` (`smooth*`, `maxTurn`, `maxZoom`, `minSeen`, `minPx`). Fixed cameras must also stand still (`maxMove`, added 2026-12-18 after the side camera hopped about; see [[2026-12-18]]). See [[Tuning]] round 6.

## Open
- Length: under 60 s, hard (59.5 s, [[Decisions]] 2026-12-22). Check the retention graph once v2 is posted (early drop = hook; drop around 25–35 s = try shorter).
- Trees in the way: hiding them looked bad (user, 2026-12-19: reverted). Since 2026-12-19 the camera checks count trees and rocks as blocking (`canopy`, `propKeep`), so fixed cameras pick a clear spot or the shot gets another camera. The chase camera can still end up inside a tree. Crash crosses are not shown in the recap (user).
- Voiceover: the MP4 has no sound. Kept setup (2026-12-18): `C:\Users\saafi\kokoro` (venv, torch pinned to 2.6.0 CPU: torch 2.16 breaks a Kokoro dependency) + `voiceover.py`: `kokoro\Scripts\python.exe kokoro\voiceover.py <Desktop>\schussle-DATE-voice.json` → `-voiceover.wav/.mp3` beside it, and `-final.mp4` (video + voice, picture not re-encoded, via imageio-ffmpeg) if `-recap.mp4` is there too. Voice `am_michael`, speed 1.1, "Shussle" spelling; names in capitals with a vowel are said as words ("FAINTH" → "Fainth", user 2026-12-22), others (GSBR) spelled out; a line that runs over pushes the next one later. Then CapCut on the phone: video + Audio → Local → the MP3, auto captions.
- Music, loop the ending into the start, split screen, shortcut map: not built.

## Swervle's recap, frame by frame (2026-12-17)
The user downloaded one (Dec 16, 44 s, 626,117 races) as the style to aim for. Pulled a frame a second:
- **0–6 s:** one high, still camera on the start. The whole field launches at once, so it's chaos from frame one. Small black label top-left: "EVERY SWERVLE RACE FROM YESTERDAY / 626,117 RACES STARTED".
- **6–17 s:** cameras at fixed spots along the course (bends, crests, low near the road) as the whole swarm pours past. Some low angles with cars flying at the camera.
- **18–25 s:** the top players only, small dark name tags, passing in-world billboards. Data card top-left: "BILLBOARDS TOP 5" with each player's car and time.
- **26–29 s:** back to the swarm on a later section. Card: "MOST ATTEMPTS" top 5 with car pictures and counts.
- **30–40 s:** the battle for 1st (xur vs the.capman), from fixed cameras beside the road that only pan, a new spot every 2–4 s. Almost no chase cam.
- **41–44 s:** wide shot of the finish, everyone flooding into a lake. "TOP 5" card with cars and times, then end card "PLAY TODAY'S MAP AT SWERVLE.COM / PHONE OR PC".
- Always on: small "DEC 16 2026 / SWERVLE.COM" bottom-right.
- **Strictly in order, start to finish.** No slow-mo replays. No subtitles or commentary seen (probably music). Alternates crowd ↔ leaders, following the course. Information comes from small black stat cards, not narration.

## Everyone in the video (2026-12-21)
Every player of the day is in it, not the top 100: `day_runs` in pages of 250 (`src/replay/runs.ts`). The fastest `OVERLAY.fullDetail` (150) skiers have outlines and shadows; the rest are solid but plain, so 750+ skiers stay drawable. The preview may stutter on a big day; the video itself is rendered frame by frame at 60 fps, so it comes out smooth either way.

## More script rules (user, 2026-12-21)
- **Always open with "Welcome to day N of Schussle."**
- **Never point out negative things about players** (finished lower than usual, lost, missed, got overtaken). Say what they did well instead: "made the top ten again", "came within six thousandths of first", "snuck into third".
- **The daily method (user, 2026-12-21):** after the director's draft, Claude runs `npm run recap:watch -- DATE` plus extra queries and gives the user a numbered list of ~15 good stories (positive, real numbers, spread across players: growth, grinders, fastest first run, top speed, longest air, most improved, near-ties, best on a phone …) with a few picks. The user chooses **4–6**. Claude writes them as lines that fit the shots, pointing the camera (`who`) at the player each line names and using `delay` so lines don't talk over each other. **Always** end with the last stretch: who took the lead and how (then the winner, then the sign-off).- **Never "Another one." / "And another."** (user: "the most AI and worst line ever"). The other crashes at a hotspot are shown without a line; the director no longer writes them.
- **Attempts: at most one player**, the one with the most attempts. Don't list several players' attempt counts.- **Line fit:** the page's "s to say" counts numbers digit by digit (2026-12-21). For an exact fit, Claude measures lines with the Kokoro voice and sets shot lengths to line length + 0.35 s.
