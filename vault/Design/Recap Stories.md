---
tags: [design, marketing, video]
updated: 2026-12-23
---
# Recap Stories (approved 2026-12-24, first made for Dec 22's runs)

The next format of the daily video, after the user said views and retention were still low (2026-12-23). **One story a video, told without a pause**, instead of a tour of the day. Built next to [[Recap Video v2]], which still works. Status: approved by the user, not committed yet.

## What the research found (2026-12-23)
Public numbers of 60 Swervle TikToks (Nov 25 to Dec 23), ten downloaded and measured, against ours. Swervle has a far bigger audience, so compare the *shape* of the videos, not the views.

| | Swervle | Schussle day 7 |
|---|---|---|
| Views (TikTok) | story recaps: median 14,900; "top 100" overlays: median 3,728 | 7 videos: 116 to 506 |
| Likes per view | 3.5% story, 2.2% overlay | about 3% |
| Words a second while talking | 3.3 to 4.1, nearly no gaps | 1.5, with gaps |
| Loudness | about -14 LUFS (newest four) | **-29 LUFS** (sounds far quieter in the feed) |
| Shot length | 3.6 to 4.2 s | 3.8 s (so cutting faster is not the fix) |
| Length | 37 to 61 s | 57 s |
| Opening | hundreds of cars burst out in the first second | a title card over a small, far-off pack for 9 s |
| End | the call to play over moving action | 8 s of still cards |

- **Their biggest videos are about one thing.** 748k: one rock everyone bounced off. 549k: "I hid a SECRET TUNNEL in my daily racing game to see how long it would take", a question in the first line, a counter (5% → 67%) and records falling, answered at the end. Their plain "top 100" videos do a quarter of the views.
- They explain the game in a sentence for strangers and end on "race today and you'll be in tomorrow's video".
- They had 60k+ views on some videos with only 8,000 races a day, so size isn't everything.
- Blog numbers on hooks and length contradict each other: rules of thumb only. AI against human voice: no good study for short videos; quality matters more. Our best TikTok (day 1, 506 views, 17 likes) has the looser, more personal script; one video proves nothing, but worth testing the user's own voice.
- Not known: our own retention graphs (only the user can see them), and whether Swervle's music is what makes theirs work (measured, not heard).

## What makes a hook (user, 2026-12-23)
- **Not attempt counts**: "1,210 tries, 10 finishes" was the first hook; the user: it's normal to keep restarting when you're off record pace. Same for anything speedrunners do every day.
- **A question the viewer can guess at**, answered only at the end: "One of these three finished 197th on Monday. One day later, they beat everyone. Can you guess who?" All of them on screen with names, from the first frame. The answer's shot is `"secret": true`: tagged "?" until the voice says the name.

## The format
1. **Every video opens the same way** (user, 2026-12-24, after a trial without it): the mountain's name, DAY N, date and players over everyone dropping in, "Welcome to day N of Schussle." Only that line (about 2 s, was 9), added by `recap:story` by itself.
2. **Then straight into the story**: headline, the skiers, their names, already moving.
3. One line for strangers: what the game is.
4. The fight, with **the times that were #1** dropping in as cards (our white and gold, not Swervle's black).
5. The turn, the finish, no rank on name tags (it would give the end away).
6. "Today's mountain is live. Finish it, and you'll be in tomorrow's video", over the race, then it loops.
- **Shots are cut to the voice**: each line is spoken first, measured, and the shot made that long.
- Captions are in the picture, a few words at a time, timed to the voice (changes "no captions in the file", 2026-12-18): turn off TikTok's.
- Music, whooshes on cuts, a chime when a record falls, crash sounds; levelled to -14 LUFS.
- The runs shown are each player's **best** run (all we keep), also while an earlier record is on the board.

## Changed from Dec 24's video on (approved in [[Viral Strategy]], on trial)
- **Opens on what happened on the mountain**, not a name or a time: Dec 24 is "240 out of 281 people crossed this finish line in mid-air".
- **"Welcome to day N" comes second**, after the hook (`recap:story` puts it there). To go back: put the `open` shot first in the story file.
- `"close": true` on a shot of the field: a low camera right by the spot (`RECAP.storyClose`), so you can see what people do there.

## Making one
1. Find the story (`recap:watch`, plus queries on `run_stats`: attempts, finishes, records in order). Look for a number that sounds wrong ("1,210 tries, 10 finishes").
2. Write `recaps/DATE.story.json` (one line per shot; `who`, `cam`, `at` 0 to 1 down the course, `board`, `caption`).
3. `npm run recap:story -- DATE`: speaks the lines, cuts the shots, writes `recaps/DATE.json`. 
4. **Watch it in `/replay/?date=DATE` with sound before rendering** (user, 2026-12-23: view it first, always). Changed a line, headline or camera there? **Update voice** says it again, recuts the shots and remixes (about 35 s).
5. Only then **Make video** (about 3.5 min): the sound goes in by itself, `schussle-DATE-final.mp4` lands on the Desktop.
- Own voice: `recaps/audio/DATE/voice.wav`, read over the video. Music: a file in `recaps/music/` (`DATE.mp3` or `default.mp3`), else a plain beat made by the script.
- Numbers: `story*` and `cap*` in `RECAP` (`src/config.ts`). Voice, speed and levels: top of `scripts/recap_audio.py`.

## Ideas not built
- **Every attempt, not just best runs** (Swervle's swarm): needs every run's inputs stored from now on; a database and privacy page change. Ask first.
- **Planned experiments** like the hidden tunnel: hide something on a mountain on purpose and film how the day finds it.
- Today's mountain behind the closing line.

## Who's in a close shot
- **Keep the skiers near them in the picture** (user, 2026-12-24: "a lot of these shots have people cut out … but you can see so many trails on the ground"). Only skiers covering who the shot is about are left out, and only while they do; they shrink away and back instead of blinking. Numbers: `RECAP.storyClear`, `storyFace`, `storyStay`, `storyPop` in `src/config.ts`.
- **Don't use the same hook two days in a row** (user, 2026-12-24: "can you guess who?" was too close to the day before) and avoid generic-sounding ones. Dec 23 opens on an exact number instead: "One hour, fifty-two minutes."
