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

## Triage (2026-12-11, approved by the user, incl. the Poles slot and the two trail effects)
Every delivered GLB was loaded into the game's own `SkierView` with the real poses. Contact sheets: `art/skins_new/triage/`. 56 items (38 gear, 4 poles, 4 hair, 10 trails): 18 keep, 21 fix, 11 redesign, 6 drop.

| Slot | Keep | Fix | Redesign | Drop |
|---|---|---|---|---|
| Helmet | teapot | bucket, mohawk, chef, archmage | bandana, tricorn, unicorn | |
| Goggles | bugeye | hearts, snorkel | cateye | jewel |
| Jacket | quilt | hoodie, tuxedo, hero, captain | archmage | |
| Pants | bells, knickers | genie | greaves | cargo |
| Skis | stubby | banana, sword | noodle (→ Swallowtail), galleon, starglide | |
| Mittens | boxing | foamfinger | lobster | oven |
| Boots | sneaker, clown | moonboot, pixie | | |
| Poles | bauble, trident, broom | | | twig |
| Hair | | bun, braid, puffs, mullet | | |
| Trail | duotone, morse, wake, toonstep, sunset, glitter | frostbreath (→ recolourable) | frost (→ Ombre) | heartbeat, echo |

Found while checking:
- The delivered meshes are far too dense (1,840–21,376 triangles an item; the Dome is 196, the whole rig 4,696). Rebuild all of them low-poly, "keep" ones too.
- The hair files have no head sphere, so wearing one would remove the head. Each needs the `skin` sphere added.
- The skier ignores an item's own default colour: `SkierView` keeps the starter's colour per material name, while the card picture uses the item's. Fix when wiring in.
- `arm_splay_deg` from the brief isn't implemented in the game (the poses set the arms).
- Poles need a new category, with Classic as the starter.

## Build progress
- **How:** `art/skins_new/build_skins.py` (item shapes) + `skinlib.py` (helpers, export), run in Blender with `art/blender/skidle_skins.blend` open (a copy of `skidle_skier.blend`, which stays untouched). Writes `art/skins_new/glb/`. Preview pages (real `SkierView`, real poses; and the real game with the new items patched in) are in `art/skins_new/preview/`; they have scratch-folder paths to change.
- **Batch 1, helmets and goggles (2026-12-11): built and approved by the user.** 12 items, 1,056–2,152 triangles, 24–45 KB each. Screenshots in `art/skins_new/batch1/`. Checked in Tuck, Carve, the hardest swatches and several helmet + goggles combinations. Not in `CATEGORIES` yet.
- `SkierView` now uses an item's own modelled colours for the "original" swatch, matching the card picture. This also changes Round, Visor and Wrap goggles (navy lens, cyan frame, as modelled).
- **Batch 2, jackets and pants (2026-12-11): built; user said continue.** 10 items, 1,512–3,834 triangles. Coats have an open-front skirt so bent thighs never poke through. Screenshots: `art/skins_new/batch2/`.
- **Batch 3, skis, mittens, boots, poles, hair (2026-12-11): built; user said continue.** 20 items, 620–2,312 triangles. Screenshots: `art/skins_new/batch3/`. Known small flaws: the Braid mostly sinks under the Hoodie's hood in Tuck; white accents (Bauble bands, hoodie trim) vanish on the white swatch.
- **Poles slot added to the source** (`poles` category; the Classic swatch paints the shaft, the basket stays yellow). Old saved outfits without `poles` fall back to Classic. Customize cards now show hair from behind, one mitten, and the tip end of one pole.
- **Batch 4, trails (2026-12-12): built.** Duotone, Morse, Ombre, Wake, Toon steps, Sunset, Glitter, Frostbreath: paints in `trailPaint`, lengths in `COSMETICS`. Patterns are shorter than the designs (only ~10 m of trail is on screen). Dark shades multiply the ink twice, since plain darkening looked brown. Effects (user hasn't commented on them at full speed yet): `src/render/trailFx.ts`, numbers in `TRAIL_FX`; own trail only, not ghosts. Screenshots: `art/skins_new/batch4/`.
- **Wired in (2026-12-12):** 41 models in `public/models/skier/`, all items in `CATEGORIES` sorted by rarity. Pool = 60 (22 common, 22 rare, 12 epic, 4 legendary). Type check, build and determinism check pass; old saved outfits load.
- **Clipping fixes (2026-12-12, user spotted the goggles):** Round, Visor and Wrap rebuilt (their old models were whole rings and squashed balls pushed through each other; the outline traced every crossing). Same cause in two new items, also fixed: the Archmage hat's base and the hair caps of the four new heads sat almost exactly on the head. **Rule: never let two surfaces nearly coincide; overlap clearly or leave 2 cm.**
- All 60 pool items were given to the user's own account (48 rows with `how = 'gift'`, removable).
- **User's changes (2026-12-12):** Foam finger mitten dropped ("really bad"); Lobster is now epic, Boxing rare. Pool = 59 (21 common, 22 rare, 12 epic, 4 legendary).
- **Live (2026-12-12):** pool of 59 pushed with `npm run db`, committed. Review screenshots stay out of git (local only). Next: globe finishes.

## Batch 5: the supporter pack (on sale since 2026-12-14)
- **Phoenix** helmet, jacket, skis (`phoenix` in `build_skins.py`; 1,960 / 7,260 / 3,160 triangles, over the usual budget because of the feathers; moving and drawing it measured about 0.1 ms more per frame on the user's PC) and the **Blaze** trail. Screenshots: `art/skins_new/batch5_supporter/`.
- **Reworked 2026-12-14** (all but the wings): new helmet, armour and skis; 2,868 / 10,332 / 5,520 triangles. Materials ending `_phoenix_gold` shine like the Gold finish. Not measured on a phone.
- **See it:** local version with `?supporter` in the address (you own the pack for that visit).
- Pack items have `supporter: true` in `CATEGORIES`: kept out of `CASE_POOL`, finishes and `shop.sql` (still 59 items).
- Materials ending `_phoenix_fire` / `_phoenix_core` burn (`finishes.ts`). The body is recolourable, the fire isn't. The trail's fire takes the trail colours.
- **Motion (second version, after the user asked for more dynamic wings):** `Chains` in `skinlib.py` marks which vertices belong to which feather or flame; `src/render/flameRig.ts` gives each chain three joints and moves them with springs. Wings have an upper arm, forearm and ten feathers each. Poses (stand, ski, tuck, brake, air, crash) and flapping are in `WINGS` (config.ts). Flaps in the air, slicks back in a tuck, opens as air brakes in a carve, outside wing opens in a turn, flares on landing, sparks off the tips.
- Flames are on your own trail only, like the other trail effects. Ghosts and the overlay video show the burning colours without flames.
- Badge: `supporterMark` in `titleTag.ts`, shown on the leaderboard when a row has `supporter`. The server doesn't send that yet.
- `?supporter` also lets you try everything from the globes for that visit.
- **Still to do after approval:** payments and the server side, badge on profile and name tags, terms and refunds, privacy page.

## Batch 6: free effect trails (live 2026-12-13)
- Crystal, Storm, Bloom, Bubbles, Confetti. Shapes in `src/trailShapes.ts` (shared by the race, globe prizes and cards), behaviour in `trailFx.ts`, numbers in `TRAIL_FX.kinds`. All recolourable except Confetti. Screenshots: `art/skins_new/batch6_trails/`.
- Cards for trails with an effect now show the effect, not only a colour bar.
- **When publishing:** the site first, then `npm run db`, so nobody wins a trail their game doesn't know. `npm run gen` pushes the database by itself, so don't run it before the site is out.
- The Collector title goes from 59 to 64 items, so anyone who has it (the user's account was given all 59) loses it until they get the five new trails.

## Batch 7: older items reworked, with motion (live 2026-12-13)
- User: the Phoenix wings are great, make the older cosmetics dynamic like that; many "don't look great". Same ids, names, rarities and recolourable parts, so nobody's outfit changes and the database doesn't need this batch.
- **Redesigned:** Viking (big horns, fur, plaits), Beanie, Mohawk, Arrow (chevrons, scarf), Bell (a real poncho), Baggy (cargo), Genie, Twin tip, Powder, Galleon (sails, flag), Tuxedo tails.
- **Gained motion:** Bandana, Tricorn (plume), Chef, Unicorn (mane), Teapot (lid, steam), Archmage hat and coat, Hoodie strings, Hero cape, Captain coat and epaulettes, Bell-bottoms, Sword ribbons, Starglide stars, Lobster claws (snap), Clown and Pixie boots, Bauble ribbon, Broom, Snorkel, Braid, Ponytail, Puffs, Mullet.
- **How:** `soft` chains are simulated (gravity, wind of your own speed, inertia) in `src/render/flameRig.ts`; general numbers in `CLOTH` (config.ts), each item's stiffness, weight and wind in `build_skins.py`. `C.cloth(...)` hangs a whole sheet on side-by-side strips that are tied together (`weave`), otherwise it crumples. `over` keeps hair on top of the back in a tuck. Other roles: `spin`, `snap`, `bob`. `decal()` lays a shape on folded cloth.
- Not touched: Bucket, Puffer, Knickers, Greaves, Stubby, Swallowtail, Banana, Trident, Boxing, Moon boots, Sneakers, Bun, the goggles except Snorkel, and the starter items.
- Cost on the user's PC (hidden Chrome): the heaviest outfit 0.37 ms per frame against 0.07 for the starter. Not measured on a phone.
- Screenshots: `art/skins_new/batch7_motion/`.
