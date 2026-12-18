---
tags: [marketing]
updated: 2026-12-14
---
# Posting Kit

Ready-to-paste texts for launch. Always use a tagged link (`?ref=`) so [[Home|Vercel Analytics]] shows where players come from (Pages: `/from/<tag>`). The overlay video of everyone's runs waits until there are more players.

Files: logo and TikTok picture in `C:\Users\saafi\Pictures\Schussle` (tiktok-profile.png, logo-on-blue.png, logo-white.svg).

## Profiles (TikTok, Instagram, YouTube, X)
- **Name:** Schussle (same handle and picture everywhere)
- **Accounts (2026-12-14):** TikTok (@Schussle), Instagram (@PlaySchussle), YouTube (@PlaySchussle, a second channel on the user's own Google account). X skipped for now (user's choice).
- **In the game:** "Be in the daily recap" card on the menu links to all three (addresses in `SOCIALS`, `src/config.ts`). Switch `SOCIALS.live` on when the recap videos start.
- **Bio:** One mountain. 24 hours. Be the fastest. Daily ski speedrun at schussle.com
- **Link** (once allowed; TikTok needs 1,000 followers): `schussle.com/?ref=tiktok`, `?ref=instagram`, `?ref=youtube`, `?ref=x`
- Every clip goes to TikTok, Instagram Reels and YouTube Shorts. X is for the indie game crowd and press (#indiedev, #screenshotsaturday).

## What hooks players (sell the competition, not the clock)
- **Scarcity:** the mountain is gone at midnight and never comes back.
- **Status:** one #1 a day, with your name on it.
- **Dare:** "you can't beat this" beats "try this".
- **No effort:** free, no download, a run is under a minute.
- **Shareable:** the result card after a finish.
- Every clip opens with a hook on screen in the first second: a dare ("Nobody has beaten 31.42 today"), the deadline ("This mountain is gone in 6 hours"), or a crash.

## First three clips (no players needed)
Record on your phone (built-in screen recorder) or the computer, portrait, 10-20 seconds, sound on. Start with the action, no intro.

1. **"A new mountain every day"**: a clean, fast run of today's mountain, tuck the straights, hit a jump, cross the finish with a medal.
   On screen: *Only one person can be #1 on this mountain today.*
   Caption: *New mountain every day, gone at midnight. Think you can take #1? #skiing #speedrun #indiegame #browsergame #dailygame*
2. **"Find the shortcut"**: ski the normal line, then restart and take the shortcut through the trees and show the time difference.
   Caption: *There's a shortcut on today's mountain. Did you find it? ⛷️🌲 #skiing #speedrun #indiegame*
3. **"Crashes"**: three or four funny crashes into trees and rocks, back to back, ending with a clean run.
   Caption: *Day 1 vs day 7 of Schussle #skiing #fail #indiegame #gaming*

Pinned comment on each: *Play free at schussle.com, no download.*

## Video formats to try (shortlisted 2026-12-14)
The user wants to try these two next (the "out partying / SCHUSS" meme edit was dropped: syncing to someone else's audio didn't work).
- **Today's mountain challenge** (daily backbone): one full run of today's mountain, timer on (H clean screen), game sound on (carving, wind). End on the finish time: *"Beat 31.44. New mountain tomorrow."* Repeatable every day, each post is a new mountain and a dare; replies with times are free engagement. Could add a ready-made end card with the day's time to drop on the end.
- **Ski ASMR / calm POV**: one smooth run, no text, only the game's carving and wind sounds; night or blizzard days look best. Big TikTok category, low effort.
- Other ideas kept for later: fail compilation on a trending sound (crash clips exist), "the shortcut nobody found" (two lines with a time gap), "every attempt I made today" overlay (needs the game to save every attempt, not just the best).
- Clips ready to edit (clean, no text, one outfit): `C:\Users\saafi\Videos\Schussle clips\kit\` (party, top of the run, full run, jumps, carve, finish slide, six crashes and falls, animated end card, logos). Made with the dev-only pages in `party/`.
Post around 17:00 US Eastern; the new mountain comes out at midnight Eastern, so evening posts point at a fresh one the next morning.

## Reddit
**Copy rule (user, 2026-12-15):** call it a daily game, plainly. Don't compare it to Wordle or Trackmania in titles or openings (daily games are well known now; outside gaming subs nobody knows Trackmania).
**AI rule check (2026-12-14):** r/WebGames bans AI-assisted games, including AI-written code: never post there. Allowed: r/browser_gaming (user is active there), r/SideProject, r/playmygame (rule 5 only bans AI culture-war comments; also: 1 post per month, describe your part in making it, be truthful, direct link). Check every new sub's rules for "AI" first. Account: u/BolderBehr, 8 years old, verified, ~29 karma: post one sub at a time; warm up on r/playmygame by giving feedback for about a week.
Post on different days, one sub at a time. Read each sub's rules first, reply to every comment, and don't post the same text twice in a day. Link: `schussle.com/?ref=reddit`.

**r/WebGames** (title): *Schussle: a daily downhill ski race. One new mountain a day, the same for everyone*
> I made a small daily ski racing game that runs in the browser, on a computer or a phone. Every day there's one new mountain with gates, jumps and a few hidden shortcuts, and everyone races the same one. You can retry as often as you like; your best time goes on the day's leaderboard, and you race against a ghost of your best run.
> Arrow keys or A/D to steer, W to tuck, S to carve, R to restart. On a phone, hold the left or right side.
> Free, no download, no account needed. Feedback very welcome, especially on how the skiing feels.

**r/SideProject**: posted 2026-12-15 with the 20 s gameplay promo (`C:\Users\saafi\Videos\schussle-promo.mp4`, silent H.264). r/browser_gaming posted 2026-12-14 (634 views, 3 upvotes, 3 comments after 17 h). (Checked 2026-12-15: no rules section, games fine, AI-assisted fine; only the pinned "Not-AI" megathread is off limits). Fits the "I wanted X, so I built Y" style there; lead with how it was built.
Title (posted text): *I made a daily ski racing game. A new mountain every day, the same one for everyone*
Body: what it is in two lines, the "schuss" aside, then bullets: mountains made ahead from the date and checked by a bot; replays store only button presses and re-ski the run (own sine/cosine so every browser agrees); the server re-skis each run before it counts; race your best ghost or the next player's; Three.js + TypeScript, own physics. End: free, browser and phone, `schussle.com/?ref=reddit`, mountain gone at midnight Eastern, ask for feedback on feel and phone controls. Add the clip.

**r/playmygame / r/IndieGaming:** same text, plus one line on what you'd like feedback on (feel, difficulty, phone controls) and a GIF or clip.

**r/dailygames** (if allowed): *Schussle, a daily game where you ski instead of guess. One mountain a day, share your time Wordle-style.*

**r/skiing:** only with a fun clip, framed as "I made a skiing game", never only a link.

## itch.io
Create a page of the kind "HTML / external link" with the logo, 4-5 screenshots and the link `schussle.com/?ref=itch`.
- **Short description:** A new downhill ski race every day. Same mountain for everyone.
- **Tags:** skiing, racing, daily, speedrun, arcade, low-poly, browser, multiplayer (leaderboard)
- **Description:** use the r/WebGames text above.

## Discord / friends
*I made a ski game: one new mountain every day, everyone races the same one. Try to beat my time 👉 schussle.com/?ref=discord*
After a finish, the Share button copies your result with a "race my ghost" link: post that in chats, it works better than a plain link.

## Hacker News (later, a weekday morning US time)
Title: *Show HN: Schussle, a daily ski race in the browser with deterministic replays*
Text: what it is in two lines, then the interesting tech: a fixed 60 Hz simulation with its own sine/cosine so replays and ghosts match to the tick in every browser, tracks generated ahead of time and checked by a bot, the overlay video rendered in the browser. Link `schussle.com/?ref=hn`.

## Directories (from Playlin's promote guide, 2026-12-14)
Submit once each, never resubmit, one polite follow-up after ~2 weeks. Use the plain URL `https://schussle.com` (the referrer shows in Vercel Analytics anyway).
- [x] Playlin (playlin.io/submit), sent 2026-12-14
- [x] The Dles (dles.aukspot.com), sent 2026-12-14. AI question answered Yes: code written with an AI coding assistant; mountains, art and sounds made by normal code
- [x] Listdle (listdle.com), sent 2026-12-14, category Video Games. Approved 2026-12-15: listdle.com/games/schussle. "Rate on Listdle" pill badge (live score) added to the bottom of How to play. To do: claim the game at listdle.com/account/creator.
- [x] DLES.gg (dles.gg), sent 2026-12-14, category Video Games
- [x] DleList (dlelist.com), sent 2026-12-14, free tier
- [x] Goldles (goldles.com), sent 2026-12-14, free tier
- [x] DLEs.io (dles.io/games/schussle): listed and ownership verified 2026-12-17. Optional "Rate Us" badge available, not added
- One of them quoted a 12-month free queue and upsold a paid 24 h review: not paid (user's choice; paying doesn't guarantee a listing).
- Follow up once (politely) on any that haven't listed Schussle by 2026-12-28.

Blurb for "anything else" fields: Schussle is a daily ski race: one new mountain every day, the same for everyone, and you race it as many times as you like to climb the daily leaderboard. Runs take 20–60 seconds, restart is instant, and you race against a ghost of your best run. The mountain changes at midnight US Eastern, with easier days early in the week and harder ones later. It works on desktop and phone, with no account or download. I'm a solo dev and would love feedback.

Reddit warning (same guide): new accounts posting links get filtered, and many subreddits push self-promotion into a weekly thread. Comment and play other games on r/playmygame for a week or two first. r/webdev: lead with how it was built, on Showoff Saturday.
Outreach later: Show HN (plain title, weekday morning US time, stay to answer); pitch one daily-game creator and one newsletter, three sentences plus the link.
