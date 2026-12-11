# Schussle UI redesign — handoff

**Chosen direction: "Sunny dock"** in `Schussle Redesign.dc.html` — turn 11 (phone, 11a–11l), turn 10 (desktop, 10a–10k), turn 9 (desktop, 9a–9d) at the top of the canvas. Open that file in a browser; everything else on the canvas (turns 1–8) is earlier exploration — ignore except as reference.

Game context: `uploads/schussle-current-ui/README.md` (what the game is, all screens, constraints). Real screenshots: `uploads/game_shots-*.png` (first 14 = desktop 1280×720, rest = phone).

## Target
Plain HTML/CSS over the Three.js canvas, no framework, fast-loading. Desktop first (user's priority), then phone (390×844 portrait, thumbs on left/right halves = steering zones → no buttons at the bottom corners; HUD must not cover screen centre).

## Design system (from 9a–9d)
- **Fonts (Google):** `Sofia Sans Extra Condensed` 800/900 italic for display + all numbers (mountain name, timer, times, CTA). `Sofia Sans` 600–800 for labels/body. Use `font-variant-numeric: tabular-nums` on timers.
- **Colours:** ink `#14213d`; muted label `#55607a`; CTA yellow `#ffc21a`; ahead/new-best green `#18b25e`; difficulty/tuck orange `#e0600a`; behind/void red (use `#e5484d`); white text on scene.
- **Glass surface:** `background: rgba(255,255,255,.62); backdrop-filter: blur(22px) saturate(1.4); border: 1px solid rgba(255,255,255,.95); box-shadow: 0 18px 44px rgba(15,45,110,.22)`. Radius 28 dock / 20 cards / 999 pills.
- **Scene legibility:** no dark panels. Left-side blue fade `linear-gradient(100deg, rgba(18,70,200,.45), rgba(18,70,200,.12) 38%, transparent 55%)` behind big white type; top fade `rgba(18,70,200,.28)→0` on HUD. White text gets `text-shadow: 0 3px 18px rgba(10,40,120,.45)`.
- **CTA:** yellow, radius 22, height 72, label 32px Extra Condensed 900 italic uppercase + small "Space" key chip `rgba(20,33,61,.12)`.
- **Dock pattern:** one centred glass bar at the bottom: [stats] [yellow CTA] [text actions separated by 1px dividers] [⚙]. Reuse on menu, finish, and (suggested) leaderboard/pause.
- **Key hints:** pill with dark ink key chip + label (desktop only). Phone replaces with 44px round glass buttons at the TOP.
- **Gate progress:** 7 short rounded dashes, done = yellow, pending = white 55%.
- **Rules:** light UI, minimal, no outlines/hard shadows (user found turn-1 toon too childish/busy). Max ~3 HUD clusters.

## Done (desktop, 1280×720)
- 9a Main menu · 9b Menu variant with top-3 card + ghost hint (user may merge into 9a) · 9c Racing HUD (ahead of ghost, split toast) · 9d Finish – new best.

- 10a–10k (desktop): countdown, HUD behind ghost + jump boost/shortcut popups, HUD void, finish first run + name, finish slower, finish void, replay, leaderboard, pause, settings, customize.
- 11a–11l (phone 390×844): menu, countdown (steer-zone hint), HUD ahead, HUD void, finish new best / first run / slower / void, leaderboard, pause, settings, customize. Phone replay = 10g with full-width scrubber.

## Previously listed to-dos (now covered by 10–11)
Desktop: countdown 3-2-1-GO; HUD behind ghost (red) + jump boost / shortcut popups; missed-gate void (red banner, "⌫ back to gate" pulses); finish first run + name entry (3–16 chars, no account); finish slower run (+time, back-to-gate count, crashes); finish void; replay badge; leaderboard (top 100, medals, your row highlighted, player count, countdown, change name); pause/settings (volume, mute, ghost on/off, speedometer off/compact/detailed, controls list); customize (modular skier parts: head, helmet, goggles, jacket, pants, skis, mittens, boots, colour variants, **ski trail effect** most important; leave room for locked/owned/equipped, rarity colour, coin price).
Then phone versions of everything.

## Files
- `Schussle Redesign.dc.html` – all mockups (Design Component; inline styles; data arrays in the logic class at the bottom).
- `SlopeScene.dc.html` – CSS stand-in scene used by early turns.
- `assets/plate-skiing.png` – real game screenshot with old HUD painted out; `assets/plate-menu-blur.png` – blurred copy for menu/finish backdrops.
- `support.js` – runtime needed to open the .dc.html files.
