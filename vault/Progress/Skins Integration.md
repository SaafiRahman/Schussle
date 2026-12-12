---
tags: [progress, cosmetics]
updated: 2026-12-11
---
# Skins integration (handoff)

The outside design agent's skins arrived on 2026-12-11: `C:\Users\saafi\OneDrive\Desktop\Schussle cosmetic skins design.zip` (folder `schussle_new_skins/`: `new_skins.json`, `glb/<slot>.<id>.glb` for ~50 items incl. poles and heads, `source/` with a design sheet HTML and the JS that made them). The brief it worked from is `art/skins_brief/README.md` (the user doubled the shape budgets in the copy they sent; ask for the new numbers or read them from the items).

## What the user wants
- **Quality is questionable.** Rebuild them in Blender (Blender MCP is available) and **take creative liberties**: fix or redesign weak items, drop ones that can't be saved. Keep the slot, rarity and idea where it's good.
- Look must match the game: few bold shapes that read from behind at gameplay size, toon shading + navy outline (the game adds both), flat colours.

## Rules to keep (from the brief and the code)
- Primitives on the rig's joints only; mirror L/R; stay inside each slot's envelope; check every item in **Tuck** and **Carve** and with the other slots (no clipping).
- **Every gear item is recolourable**: the slot's main material (`helmet`, `goggles_lens`, `jacket`, `pants`, `ski_L`/`ski_R`, `mittens`, `boot_L`/`boot_R`) covers most of the item. Accents keep their colour and need **unique material names** `<slot>_<item>_<what>` (the skier caches original colours by material name).
- At least 8 of 10 new trails recolourable ([[Decisions]] "Every skin is recolourable").
- Part files are `public/models/...` `<cat>.<item>.glb`, meshes parented to bones by name (see `src/render/skierView.ts` part loading).

## Steps
1. Unzip to its own folder (untrusted data), read `new_skins.json` and the sheet; triage each item: keep / fix / redesign / drop. Show the user the triage.
2. Build in Blender from the spec format (`art/skier/build_skidle.py`, `art/blender/skidle_skier.blend`), export GLBs.
3. Render each in-game (headless screenshots: Customize preview + gameplay camera, Tuck/Carve) for the user to approve.
4. Add to `CATEGORIES` in `src/cosmetics.ts` (rarity, name; poles may need a new category; heads are free). New trail paints in `trailPaint`/`trailCss`; `needs_effect` trails need engine work.
5. `npm run db` (regenerates `shop.sql` from the pool and pushes it). Legendaries switch on the 1 % tier.
6. Then: globe **finishes** (Gold, Chrome, Midnight, Frost, Neon), see [[Cosmetics and Economy]].
