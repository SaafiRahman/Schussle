---
tags: [design]
updated: 2026-12-23
---
# Friends and Replays

**Status (2026-12-23):** **live** in v1.2 (6c573af, ~23:05 ET). Decided in [[Decisions]] (2026-12-23).

## Who can see what
Setting "Who can watch my replays" (Friends popup), for today's mountain only:

| Setting | Who can watch, race and compare your run today |
|---|---|
| Public (default) | everyone |
| Friends | your friends |
| Private | only you |

- Whatever the setting: the player just behind you races your ghost, and so can anyone with your own "Race me" link that day.
- Once the day is over every run opens to everyone, private ones too.
- Locked runs show a lock on the board, and say whether they're private or for friends. (`profiles.replays`: private, friends, everyone.)
- Enforced in `supabase/schema.sql`: `can_watch` guards `watch_run`, `top_run`, `board` (its `watch` flag); `day_runs` only hands over finished days (the recap video is made then). `next_run` never goes past the one ahead of your own posted time, and gives players without a posted time nobody from the top 10 (they could claim any time).
- A day counts as over 20 minutes after midnight ET (`closed_day`).

## Friends (`src/friends.ts`)
- A side panel like the leaderboard (user, 2026-12-23: not a popup in the middle), from the menu (Friends button, top right, or F; on phones under your picture), the leaderboard dock and Settings; Add friend on a profile; red dot for requests. Both sides must agree. A declined request looks like "waiting" to the asker and can't be sent again.
- Leaderboard tabs Everyone / Friends (`friends_board`), with Compare replays on the Friends tab. A name is needed.
- **Online** (`here()`, table `presence`): an open game in view checks in once a minute (`FRIENDS.hereEvery`); friends see a green dot in the panel (online first) and a count on the Friends button. Online or not, never "last seen"; not shown to pending requests. Off about 2.5 minutes after leaving. No setting to hide it yet.

## Comparing (`src/replayCrew.ts`)
- In any replay: Compare → pick from friends and everyone whose run you may watch. Up to `COMPARE.max` (10), each in their own colour. Phones list 4 and "+6 more" (`COMPARE.phoneRows`), always with the one you watch. All set off together; list at the left with who leads and gaps (worked out by distance down the course; final times once home). Click a name to watch from them.

## Cinematic view (`src/render/cinema.ts`)
- V or the Cinematic button. Picks cameras by itself (front, drone, side, low, wide, chase, finish), a jump gets its own shot, never the same camera twice in a row if another works, and only cameras that keep the skier in sight with no gate pole filling the picture. Numbers in `CINEMA`. Separate from the recap video's cameras, which are unchanged.

## Free camera (`src/render/freeCam.ts`, for 1.4, computers only)
- The fourth camera, **Free** (V or the button), shown only with a mouse. Drag looks round the skier, scroll zooms. WASD, Q and E let go of them and fly anywhere (Shift: faster), also while paused; F or "Back to the skier" follows them again. A line of help sits over the replay bar. Never under the snow. Not remembered: the next replay starts with your last other camera. Numbers in `FREE_CAM`.

## Answers to feedback
- `npm run feedback -- --reply ID "text"`: the player gets it in a popup once, on the menu (after the patch note, if that is new too); then it stays under the bell, the last 20. Needs no email.
- Add `--globes N` (or `--coins N`) for a thank-you: they get it when they press CLAIM, once. An idea that gets added: 3 globes.
- An answer can be changed (text and gift) by sending it again, until they have read it. The daily email now shows whole messages (it cut them at 600 characters).
