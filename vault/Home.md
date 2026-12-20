---
tags: [index]
updated: 2026-12-18
---
# Schussle

**Status (2026-12-19):** Dec 18 recap made (final MP4 on the Desktop): another player instead of a replay for a second look, opening says how many played and how many were new, short filler lines in quiet shots, tree-aware cameras, crash montage skips players put back at a checkpoint. Edits now saved to `recaps/DATE.json` and kept on Rebuild (Reset starts over). Not committed; `npm run db` needed for `day_totals` ([[2026-12-19]]). Before that (2026-12-18): Dec 17 recap posted (title first, fight-for-second finish, Kokoro voice merged by `voiceover.py`); all committed and pushed (e1fd658). Title hover card shows what % of players own the title. Players are now "Schusslers" (never "skiers"). Recap: side-camera jumping fixed, counts worded differently each time. Leaderboard report "!" has its own column. All committed and pushed; `npm run db` still needed for "Schussler 1234" names ([[2026-12-18]]). Before that (2026-12-17): Recap video v2 approved (cuts between cameras, analysis of shortcuts and own lines, automatic camera checks); used from tomorrow's video, not committed yet ([[Recap Video v2]]). Players can report names from the leaderboard ("!" on hover); reports are checked by hand with `npm run reports`, and a hidden player is asked to pick a new name. Name filter now catches "niger" ([[2026-12-17]]). Podium rewards and the Champion title fixed and paid for Dec 15 and 16 (live in the database, [[2026-12-17]]). Clearer error screen when a browser can't start 3D graphics, live ([[2026-12-17]]). Before that (2026-12-16): Generator 17: Redwood Forest theme (caves tried and removed). Generator 16: a theme a day, new corners (switchbacks, berms, forks…), changing steepness, rollers, gap jumps, set pieces, repeat check; Dec 17 → Jan 31 regenerated; live 2026-12-16 (run checker, database, push) after the user tried Dec 17–26 and approved ([[2026-12-16]]). Before that (2026-12-14): New logo live. How to play screen and search engine basics live. Phoenix set recolours fully and the Blaze, Storm and Crystal trails have sounds ([[2026-12-14]]). Live: new track generator with lined snow and a weekly schedule, automatic graphics quality. Automatic checks for fake times, security headers and reserved names live ([[2026-12-14]]); next is the user's test pass ([[QA Checklist]]). Supporter pack on sale with real money ([[Payments]], [[2026-12-14]]), confirmed with a real purchase. Phoenix set reworked, finish colours fixed, privacy page extended, visitor counts (Vercel) live. Before that: Optional email sign-in live ([[Accounts]]). Supporter pack look (Phoenix set, Blaze trail, flame badge) and five free effect trails (Crystal, Storm, Bloom, Bubbles, Confetti) and 34 older cosmetics reworked with moving cloth and hair, and a streak popup with rewards (Yeti set, Aurora trail, free globes), all live ([[Skins Integration]], [[Decisions]]). Phone controls are four buttons (◀ ▶, Tuck, Carve) with an adjustable size; the user loves them. Also live: Restart button, sideways layout, auto-pause. Before that: Engagement batch live: share link, streak, harder medals from Dec 14, phone fixes ([[2026-12-13]]). Before that: M6 overlay video page done, private: `npm run video` on the user's PC, not on the site (further back, thin trails, winner close-up, game lettering); not yet tried on TikTok ([[2026-12-13]]). Before that: Milestones 1–5 done. Pre-launch features A–G all built (ghost skins, medals, coins, cases-only shop, 30 titles with mid-run unlocks and coins, profile page; all SQL live in Supabase, pushed by `npm run db`). Fixed cliff-gap resets. Committed and pushed. Skins brief is with the design agent. Server-run replay fixed; tracks through 2027-01-31; SQL pushed by `npm run db`. All committed and pushed. **Next:** new skins are live, 59 prizes in the globe pool ([[Skins Integration]]); globe finishes are done and live in Supabase ([[Cosmetics and Economy]]); **M7 done: live at https://schussle.com**; friends are testing. Added from their feedback: camera settings, title badges, name tags, the next skier's ghost. Live since 2026-12-12 (site and database): bunny hill tutorial with rewards, new crash, daily quests, globe dot, speed lines, jump boost effects, boost and crash sounds ([[2026-12-12]]). Also live: 3D globe prize, greyed-out locked items, folding quests card, hockey stop at the finish, watching anyone's run from the leaderboard (past days too), racing anyone from it, dates instead of day numbers, loading screen, faster loading, screens that slide in and out. Handoff: [[2026-12-11]].

A daily downhill ski speedrun game in the browser. One new mountain per day, the same for everyone, with a global leaderboard and a daily TikTok overlay video of the top runs.

## Design
- [[Concept]]: what Schussle is, the TikTok hook, principles
- [[Skiing Feel]]: controls, movement model, target numbers, game feel
- [[Track Generation]]: generator steps, bot validation, weekday difficulty
- [[Determinism]]: fixed timestep, input recording, math rules
- [[Cosmetics and Economy]]: cosmetics, coins, cases, money rules (later)
- [[Accounts]]: optional email sign-in, and its setup
- [[Payments]]: the supporter pack, Stripe, and how to go live
- [[Tech Stack]]
- [[Recap Video v2]]: the edited daily recap (hook, cameras, replays, script). Test version in /replay/

## Progress
- [[Milestones]]: the 7 milestones and their status
- [[QA Checklist]]: the user's test pass before advertising
- [[Posting Kit]]: bio, captions, Reddit, itch.io and Discord texts for launch
- Devlog: [[2026-12-08]], [[2026-12-10]], [[2026-12-11]], [[2026-12-12]], [[2026-12-13]], [[2026-12-14]], [[2026-12-15]], [[2026-12-16]], [[2026-12-17]], [[2026-12-18]], [[2026-12-19]]

## Logs
- [[Decisions]]: dated decision log
- [[Open Questions]]: undecided things
- [[Tuning]]: config values tried and how they felt
