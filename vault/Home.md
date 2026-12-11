---
tags: [index]
updated: 2026-12-10
---
# Schussle

**Status (2026-12-10, end of session):** Milestones 1–5 done. Game renamed **Schussle** (GitHub `SaafiRahman/Schussle`, remote updated; local folder still `skidle`). Last commit `b2380da` (M4). **Uncommitted, all working and checked (tsc, build, `npm run check`):** rename, M5 leaderboard (Supabase), name rules, weather (generator 12, tracks Dec 7–20 regenerated), `design/current-ui/` screenshots + README + zip. Commit only when the user asks (suggested: keep `design/current-ui/README.md`, leave the PNGs and zip out). **Waiting on:** Claude Design is redesigning the UI + main menu + customization from those screenshots; the user will bring the designs. **Then:** M7 deploy (recommended before M6, so real runs exist), M6 overlay video. Handoff: end of [[2026-12-10]].

A daily downhill ski speedrun game in the browser. One new mountain per day, the same for everyone, with a global leaderboard and a daily TikTok overlay video of the top runs.

## Design
- [[Concept]]: what Schussle is, the TikTok hook, principles
- [[Skiing Feel]]: controls, movement model, target numbers, game feel
- [[Track Generation]]: generator steps, bot validation, weekday difficulty
- [[Determinism]]: fixed timestep, input recording, math rules
- [[Cosmetics and Economy]]: cosmetics, coins, cases, money rules (later)
- [[Tech Stack]]

## Progress
- [[Milestones]]: the 7 milestones and their status
- Devlog: [[2026-12-08]], [[2026-12-10]]

## Logs
- [[Decisions]]: dated decision log
- [[Open Questions]]: undecided things
- [[Tuning]]: config values tried and how they felt
