# Schussle: new skins design brief

You are designing new cosmetic skins for **Schussle**, a daily downhill ski speedrun game for phones and desktop browsers. This brief assumes you know nothing about the game. Read it all before you start. Everything you need is in this folder.

---

## 1. The game in 30 seconds

- Every day there is one new mountain, the same for every player in the world. Players race it as often as they like to set their best time and climb the daily leaderboard.
- Each day we post a vertical TikTok video of yesterday's top runs replayed on top of each other: hundreds of coloured ski trails carving down the same slope. **Trails are therefore the most valuable cosmetic**, because they are what people see in that video.
- **Art style:** cartoony 3D. Toon shading with exactly 3 flat light steps, a dark navy outline (`#14203D`) on everything, chunky rounded low-poly shapes, bright colours, white snow and pine trees. Think Lonely Mountains: Snow Riders crossed with Fall Guys simplicity.
- **Cosmetics never change gameplay.** They are looks only. Physics are identical for everyone.
- **How players get skins:** they earn coins by playing, then spend 150 coins on a **Snow Globe**. The globe shakes, cracks and bursts open to give one random skin. A duplicate turns back into coins.
- **Rarity odds** (shown to players): common 60, rare 30, epic 9, legendary 1 (relative weights). There is a pity guarantee of an epic or better at least every 10 globes.
- **There are no legendary items yet.** Your legendaries will be the first, so make them special.

See `screenshots/` for the game today: `gameplay.png` (the camera you will be seen from), `customize.png` (the outfit screen), `prize.png` (what winning an item looks like).

---

## 2. The skier: how the body is built

The skier is a **modular rig made only of simple primitives**: spheres, pills (capsules), rounded cones, tori, and a special bent flat pill for skis. There are no textures, no UVs and no sculpted meshes. Every shape hangs rigidly off one of the skeleton's joints (no skin weights). A skin is just a different set of shapes on the same joints.

`skidle_spec.json` is the **source of truth**. It holds every existing shape (type, size, location, rotation, scale, colour), the joints and the slot rules. `references/*.png` are renders of the approved design; `03-cosmetics.png` is the best overview. If you have Blender, `skidle_skier.blend` is the built rig, and `build_skidle.py` rebuilds the whole thing from the JSON. `current_models/` holds the exact GLB files the game loads today (the rig plus one file per existing item); open them in any glTF viewer to see how a finished item is structured.

### Units and axes (Blender)
- Metres. **Z is up**, the skier **faces −Y**, **+X is the skier's LEFT**.
- The origin is on the snow, centred under the skis. All coordinates in the spec are world positions in the **rest pose** (standing upright, arms slightly out).
- Total height is 1.744 m. The helmet top is at about 1.74 m.
- `_L` and `_R` mean the **skier's** left and right. `_L` shapes have +X, `_R` shapes have −X. Left and right shapes must be exact mirrors.

### The 12 joints (do not move them)

| Joint | Parent | Position (x, y, z) | What hangs on it |
|---|---|---|---|
| pelvis | none | 0, 0, 0.84 | jacket body |
| neck | pelvis | 0, 0, 1.44 | head, hair, helmet, goggles |
| shoulder_L / _R | pelvis | ±0.20, 0, 1.31 | upper sleeves |
| elbow_L / _R | shoulder | ±0.243, 0, 1.074 | lower sleeves, mittens |
| hip_L / _R | pelvis | ±0.095, 0, 0.84 | thighs |
| knee_L / _R | hip | ±0.095, −0.005, 0.48 | shins |
| ankle_L / _R | knee | ±0.095, 0, 0.12 | boots, skis |

There are also `hand_L` / `hand_R` joints at the end of the forearm (only the ski poles use them; see the Poles slot).

### Body landmarks (the default "Classic" outfit)

| Part | Shape | Size | Centre (x, y, z) |
|---|---|---|---|
| Head | sphere | r 0.145 | 0, 0, 1.56 |
| Helmet (Dome) | sphere, tilted −24° on X | r 0.164, scale 1 × 1.04 × 0.84 | 0, 0.02, 1.60 |
| Goggles (Wrap) | 3 tori facing forward | frame R 0.116 / r 0.038 | 0, −0.044, 1.548 |
| Jacket body | pill | r 0.19, length 0.62, scale 1.05 × 0.8 × 1 | 0, 0, 1.11 |
| Upper sleeve | pill, tilted 10.3° out | r 0.066, length 0.30 | ±0.218, 0, 1.212 |
| Lower sleeve | pill, tilted 10.3° out | r 0.058, length 0.27 | ±0.261, 0, 0.975 |
| Mitten | sphere | r 0.072 | ±0.288, 0, 0.828 |
| Thigh | pill | r 0.076, length 0.42 | ±0.095, −0.002, 0.68 |
| Shin | pill | r 0.068, length 0.40 | ±0.095, −0.003, 0.31 |
| Boot | pill, lying along Y | r 0.088, length 0.32 | ±0.095, −0.05, 0.12 |
| Ski | bent flat pill | 1.55 long, 0.105 wide, 0.032 thick | ±0.095, −0.03, 0.016 |

### Poses
The game blends between one-frame poses while skiing: Ski, Tuck (deep crouch, hands in front of the face), Tuck_L/R, Carve_L/R (leaning 24° into a turn), Brake, Air (knees up, arms spread) and Crash (a cartoon tumble). Your shapes ride on the joints, so **a skin must still look right in Tuck and Carve**. No gaps should open at the knees, hips or elbows, and nothing should stab through the body. Tuck is the hardest case.

### How the game sees the skier
- **Gameplay:** the camera sits 8–9 m behind and above the skier. The **back silhouette is what matters most**. A detail that doesn't read from behind at that distance is wasted.
- **Menus:** the skier is seen up close from the front (main menu, Customize, profile). Front details count here.
- **Item pictures** are rendered automatically from your model; you don't make icons.

---

## 3. The skin types (slots)

There are 8 gear slots plus trails. Each slot has a **shape budget** and a **size envelope**. Stay inside them so every combination of items fits together.

**Colour rule:** players can recolour each item with a palette of swatches. Only the slot's **main material** gets recoloured. Any other material keeps the colour you give it. So design each item to look good in *any* main colour, and use accent materials for parts that should keep a fixed colour (horns, pompoms, stripes on skis and so on).

**Every gear item must be recolourable, at every rarity, epics and legendaries included.** Colour choice is how players make their skier their own, so it matters as much as the item count:
- The main material must cover **most of the item** (roughly 60 % or more of what you see), so changing the swatch clearly changes the look. An item that is mostly fixed-colour accents, with a small recolourable patch, fails this rule.
- Accents should be neutral or contrasting details (white, black, gold, wood, horn) that suit every swatch.
- Check each item in all of the gear swatches: orange `#e0600a`, red `#e5484d`, yellow `#ffc21a`, green `#18b25e`, blue `#1e8fff`, purple `#7b4fe0`, pink `#ff6fb5`, navy `#14213d` and white `#f2f4f8`. Also check the default colour you give the main material. Goggle lenses use their own palette: amber `#ffa31a`, blue `#1e8fff`, red `#e5484d`, green `#18b25e`, violet `#b04fe0` and smoke `#2b2f3d`. If an accent disappears against one swatch (a white pompom on a white hat), give it an outline-friendly contrasting colour or make it bigger.

**Accent naming (important):** give every fixed-colour accent material a **unique name** in the form `<slot>_<item>_<what>`, e.g. `helmet_viking_horn` or `skis_comet_flame`. Never reuse a generic accent name for two items with different colours.

Already in the game, so don't redesign these (new items must look clearly different):

| Slot | Main material (recolourable) | Existing items (rarity) |
|---|---|---|
| Helmet | `helmet` | Dome (starter), Beanie with pompom (common), Viking horns (epic). A "Cone hat" also exists as a model but isn't in the game. |
| Goggles | `goggles_lens` (frame and strap keep their colours) | Classic/Wrap (starter), Round (common), Visor (rare), Wrap (rare) |
| Jacket | `jacket` | Classic pill body (starter), Arrow (V-shaped body, rare), Bell (flared bell body, rare) |
| Pants | `pants` | Slim (starter), Baggy (common) |
| Skis | `ski_L`, `ski_R` | Classic (starter), Twin tip (common), Powder (fat, rare) |
| Mittens | `mittens` | Mitts (starter) |
| Boots | `boot_L`, `boot_R` | Boots (starter) |
| Trail | (see section 4) | Classic plain groove (starter), Colour (common), Candy stripes (rare), Pulse fade (rare), Rainbow (epic) |
| Head | `skin` (+ `hair`) | Short hair, Ponytail. Heads are free, not prizes (see the optional Heads section). |

### Helmet (joint: neck, 1–3 shapes; legendary up to 5)
- Covers the head from the goggle band upward, and stays within 0.26 m of the head centre (0, 0, 1.56), horns and pompoms included.
- **Never enters the goggle band** at eye height (around z 1.50–1.60 at the front). The goggles must always show.
- From behind it is the most visible thing on the skier, so it's the best slot for personality: animal ears, a crown, a propeller cap, a traffic cone, a knight's crest and so on.
- Main shape: material `helmet`. Extras: accent materials.

### Goggles (joint: neck, 3–4 shapes)
- An eye-height band. The front face sits 0.18–0.21 m in front of the head centre.
- **Must always include the full strap ring** (a torus round the head). That is all the back view shows.
- The frame and lens rings are pushed forward so their back halves are buried in the head.
- Materials: `goggles_lens` (recoloured by the player), `goggles_frame`, `goggles_strap`. If a new design needs differently coloured frames, use unique accent names.
- Ideas: heart lenses, ski mask, star shapes, one big single lens, mirrored aviators.

### Jacket (joints: pelvis for the body, shoulders for upper sleeves, elbows for lower sleeves; exactly 5 shapes; legendary up to 7)
- Shapes: `jacket_body` (pelvis), `sleeve_upper_L/_R` (shoulder), `sleeve_lower_L/_R` (elbow).
- **Sets the body type.** The body must hide the pelvis joint and the base of the neck.
- Sleeve radius at most 0.08 so the elbows bend cleanly.
- **Every jacket has an arm splay angle** (how far the arms hang out from the body in the rest pose): Classic 10.3°, Arrow 11.5°, Bell 40.1°. Sleeves are always modelled on the shared 10.3° arm line; the game rotates the shoulders to your splay. Give each new jacket an `arm_splay_deg`.
- Ideas: puffer (stacked spheres), long parka, tuxedo body, superhero cape (a flattened cone hanging off the back), hoodie with a hood sphere.

### Pants (joints: hips for thighs, knees for shins; 4 shapes; epic and up 5–6)
- `thigh_L/_R` on the hips, `shin_L/_R` on the knees. Optional `shin_flare_L/_R` on the knees.
- Thigh radius at most 0.10. The shin may flare up to 0.15 at the ankle.
- **The hip and knee pivots must stay covered at full tuck.**
- Ideas: bell-bottoms, puffy snow pants, shorts with long socks (accent), striped, cargo.

### Skis (joint: ankles, 2 shapes, one per foot; epic and up 4)
- Use the `ski` primitive: length 1.3–1.7, width up to 0.15, tip rise up to 0.15. The base sits on z = 0, and the binding is 0.03 in front of the ankle.
- Materials `ski_L` and `ski_R` (recolourable). Extras (fins, flames, a shark fin on top) use accent materials.
- Skis are seen a lot from the gameplay camera, so shape and accents show well.
- Ideas: swallowtail (two short tails), surfboard, snowboard-wide, rocket skis with a fin, banana skis.

### Mittens (joint: elbows, 2 shapes, one per hand; epic and up 4)
- A ball at most r 0.08, centred at the wrist point 0.25 below the elbow along the forearm (around ±0.288, 0, 0.828 in the rest pose).
- Material `mittens`; extras use accents.
- In Tuck the mittens are in front of the face, so they're seen often.
- Ideas: lobster claws, paws, boxing gloves, foam fingers, oven mitts.

### Boots (joint: ankles, 2 shapes; epic and up 4)
- The sole sits on the ski top (z = 0.032). Length at most 0.36, radius at most 0.095.
- Materials `boot_L` and `boot_R`; extras use accents.
- Ideas: moon boots, cowboy boots, fluffy après-ski boots, sneakers.

### Poles (optional new slot, joint: hand_L / hand_R)
- The game already gives every skier poles (`poles.classic` in the blend file: grip, shaft and basket per hand). They are not a cosmetic yet. If you have time, design 3–4 pole variants (candy cane, lightsaber-style glowing shaft, hockey stick, flag on top) using the classic poles as the size reference. Keep the grip in the mitten.

### Heads (optional, free, not prizes)
- Heads are the player themselves, so they're always free. We'd welcome 3–4 more hairstyles (afro puff, bun, spiky, long braid) on the `neck` joint, material `hair`, with the head sphere unchanged.
- Hair must sit under every helmet and only show where a helmet doesn't cover it (fringe, back of the neck, a ponytail sticking out). Check it under every helmet.

---

## 4. Trails (the most important slot)

A trail is **not a model**. It is how the two ski grooves left in the snow behind the skier are coloured.

- The groove colour is **multiplied onto white snow**: white means invisible, and colours look slightly pastel (about 80 % strength).
- A trail design is a **colour as a function of distance along the groove** (in metres). Examples already in the game:
  - **Colour** (common): one flat colour.
  - **Candy** (rare): stripes, 1.5 m of colour then 1.5 m of plain groove.
  - **Pulse** (rare): fades from colour to plain and back every 14 m.
  - **Rainbow** (epic): cycles through all hues every 9 m.
- "Recolourable" trails use the player's chosen swatch as their colour. Fixed trails (like Rainbow) set their own colours.
- **Make trails recolourable by default.** At least 8 of your 10 trails must be recolourable, so each pattern comes in every colour. A pattern may also use white or plain groove, or a lighter or darker shade of the chosen colour, as its second tone. Keep fixed-colour trails for the one or two whose idea *is* the colours (a legendary like Aurora, a rainbow-style piece). Trail swatches: orange `#e0600a`, red `#e5484d`, blue `#1e8fff`, cyan `#1fc6e8`, purple `#7b4fe0`, pink `#ff6fb5`, green `#18b25e` and yellow `#ffc21a`.
- In the TikTok overlay video, hundreds of trails are drawn over one slope from far away. **A great trail is bold and recognisable from far off.** Big colour blocks and clear rhythms beat fine detail.

For each trail, give: name, rarity, whether it's recolourable, and the exact rule as a function of distance `d` (colours in hex, lengths in metres). For example: "Flag: 2 m red, 1 m white, 2 m blue, repeating."

**Special effects** (sparkles, a glowing core, little puffs of snow, footprints, hearts left in the snow) need new engine work. You may propose **up to 3** such effect trails (good for epics and legendaries). Describe exactly what you'd see, and mark them `"needs_effect": true`.

---

## 5. What to design (targets)

About 50 new items. The rarity mix matters, because it decides what people pull from globes.

| Slot | Count | Common | Rare | Epic | Legendary |
|---|---|---|---|---|---|
| Trail | 10 | 3 | 4 | 2 | 1 |
| Helmet | 8 | 3 | 3 | 1 | 1 |
| Goggles | 5 | 2 | 2 | 1 | 0 |
| Jacket | 6 | 2 | 2 | 1 | 1 |
| Pants | 5 | 2 | 2 | 1 | 0 |
| Skis | 6 | 2 | 2 | 1 | 1 |
| Mittens | 4 | 2 | 1 | 1 | 0 |
| Boots | 4 | 2 | 1 | 1 | 0 |
| Poles (optional) | 3–4 | 2 | 1 | 1 | 0 |
| Heads (optional, free) | 3–4 | n/a | | | |

How rarity should feel:
(All of these stay recolourable, see the colour rule in section 3.)
- **Common:** a simple, clean variation (a different silhouette or proportion), mostly main colour.
- **Rare:** a clear shape idea plus one accent.
- **Epic:** a fun themed piece people want to show off (animal, food, costume), with accents and extra shapes.
- **Legendary:** the best idea in the slot, instantly recognisable from the gameplay camera. These may use the higher shape budgets above. Ideally the four legendaries (trail, helmet, jacket, skis) can form a themed set, e.g. "Aurora", "Yeti" or "Golden".

---

## 6. Rules you must not break

1. **Only these primitives:** sphere, pill, rounded cone, torus and ski (see `primitive_conventions` in the spec). No boxes, flat panels, text, logos, faces, textures or decals. Non-uniform scale and rotation are fine.
2. **Don't move the joints**, and parent every shape to the right joint for its slot.
3. **Stay inside the slot's shape budget and size envelope.** Every item must fit with every other item.
4. **Mirror left and right exactly.**
5. **Check every item in the Tuck and Carve poses** (no gaps, no clipping) and from the gameplay camera behind.
6. **One main material per slot that covers most of the item and is always recolourable, plus uniquely named accents.** Every colour is a flat hex colour; the game does the toon shading and outline.
7. **Cosmetic only:** nothing may hint at a speed or physics advantage.
8. **Original designs only.** No real brands, logos, sports teams, or characters from other games, films or shows. Generic themes (pirate, robot, dinosaur, astronaut) are fine.
9. **Names:** one or two short words, fun, and ideally a bit wintery. Each item gets an id (lowercase, letters only, e.g. `puffer`), unique within its slot.
10. **Don't change existing items.**

---

## 7. What to send back

Put everything in one folder (or zip).

1. **`new_skins.json`** (required): every new item in the format of `deliverable_template.json`.
   - Each item: slot, id, name, rarity, a one-line description, and its shapes.
   - Each shape: exactly as in `skidle_spec.json` (name, joint, part = material name, colour, type, dims, location, rotation, scale), in rest-pose world coordinates.
   - Jackets also need `arm_splay_deg`. Trails use the trail format instead of shapes.
   - We build the models from this file automatically, so it must be exact.
2. **A design sheet** (required, PNG or PDF): every item drawn or rendered, grouped by slot, with name and rarity. Show helmets, jackets and skis from behind as well as the front.
3. **If you have Blender** (optional but very helpful):
   - Build your items into `skidle_skier.blend` (one collection per item, like the existing ones), check them in Tuck/Carve, and send the .blend.
   - Export one GLB per item named `<slot>.<id>.glb` (e.g. `helmet.crown.glb`). Each GLB holds only that item's meshes, each parented to its joint with the same joint names as the rig.
   - Name the meshes `<slot>.<id>.<piece>` (e.g. `helmet.crown.helmet`, `helmet.crown.jewel_L`), keep the materials named as above, and leave the outline modifier off.
4. **A short notes file:** anything that bends a rule, any trail that needs an effect, and any set or theme.

The game team will wire the items into the game: the snow globe pool, odds, names and recolour swatches.
