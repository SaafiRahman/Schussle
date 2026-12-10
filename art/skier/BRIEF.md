# Skidle skier — Blender build brief (for a Claude agent)

You are building the player character for **Skidle**, a daily downhill ski speedrun game (phones and desktop browsers). The design is final. Your job is to build it faithfully in Blender as a modular, rigged, cosmetics-ready asset.

## Files in this folder
- `skidle_spec.json` is the source of truth. It lists every shape (type, size, location, rotation, scale, colour), the 12 joint pivots, the slot rules and the default loadouts. Units are metres. Axes follow Blender: Z up, the character faces −Y, +X is the character's left, and the origin is on the snow centred under the skis.
- `build_skidle.py` builds the whole thing from the JSON in one run: an armature, every shape parented to its bone, one collection per cosmetic variant, toon materials and an outline.
- `references/*.png` are renders of the approved design. Compare your result against them.

## Step 1: build
1. Use Blender 4.2 or later. Put `build_skidle.py` and `skidle_spec.json` in the same folder, or set `SPEC_PATH` at the top of the script.
2. Run the script, either from the Scripting tab or through Blender's Python if you're driving Blender through an MCP/bridge.
3. Switch to Material Preview or Rendered view in EEVEE, since the toon shader uses Shader-to-RGB, which is EEVEE only.
4. Check the build against the references before changing anything.

## Step 2: verify (acceptance checklist)
- [ ] The Classic default is **20 objects** visible, and the top of the helmet is at **~1.74 m** (skis excluded).
- [ ] `equip("jacket","bell")` swaps to the Bell body. Every helmet, goggle, pants and ski variant sits correctly on both Classic and Bell with no gaps or clipping.
- [ ] Each mesh is bone-parented (rigid, no weights) to the joint named in `attach_map`. Rotating any bone moves only its own chain.
- [ ] Goggle frame and lens rings are pushed forward so their back halves are buried in the head. Only the navy strap ring shows from behind.
- [ ] Skis have an upturned tip, a small tail kick and rounded ends, and the bases rest on Z = 0.
- [ ] The outline (#14203D, inverted hull) shows on every part, and the toon shading has exactly 3 flat steps.

## Step 3: poses (as Actions / Pose Library assets)
Pose with bone rotations only, and keep the skis flat on the snow (counter-rotate the ankles) except in Air and Crash.
- **Rest**: the as-built pose.
- **Ski**: pelvis down 5 cm and back 4 cm, torso pitched 11° forward, knees bent to keep the feet planted, upper arms 23° forward, elbows 34°, head pitched back to level.
- **Tuck**: pelvis down 36 cm and back 20 cm, torso pitched 63° forward, deep knee bend, upper arms ~112° forward with elbows 69° so the mittens sit in front of the face, head up so the goggles face forward.
- **Carve**: whole body rolled 24° into the turn and yawed 17° toward it (the skis go on edge), pelvis down 16 cm, torso 23° forward, inside foot 8 cm higher and 12 cm ahead (inside knee more bent), outside arm raised and out, inside arm low and forward, head rolled 18° back toward level.
- **Air**: root lifted 0.55 m and leaning back 9°, knees tucked (feet 0.45 m below the hips), ski tips up 17°, arms spread wide (~60° extra splay).
- **Crash**: a cartoon tumble with the body rolled ~130° and yawed 40°, legs splayed in opposite directions, one knee bent hard, skis twisted, arms flung.

Each jacket sets the arm splay in Rest and Ski: Classic 10°, Bell 40°, Arrow 11°. See `jacket_arm_splay_deg`.

## Step 4: export for the game
- Export `skidle_rig.glb` containing the armature and the Classic default.
- Export one GLB per cosmetic variant (e.g. `helmet.viking.glb`). Each file holds only that variant's objects, parented to bones with the same names, so the game can attach them at runtime.
- Leave the outline modifier off for export (the game draws its own outline), but keep the materials named by part (`jacket`, `helmet`, `ski_L`…) so they can be recoloured.

## Rules you must not break
- Only spheres, pills (capsules), rounded cones and tori (plus the bent flat pill for skis). No boxes, panels, trims, stripes, zips, logos, faces or extra accessories.
- Don't move joint pivots. Every cosmetic depends on them.
- Respect each slot's shape budget and size limits in `slot_rules`. A default loadout is 20 shapes and the heaviest combination is 23.
- The back silhouette is the priority (the game camera is 8–9 m behind and above). If a change doesn't read at that size, leave it out.
- No ski poles.

## Adding new cosmetics later
Copy an existing variant collection, stay inside the slot's limits in `slot_rules`, keep one material per part (helmets may add one `helmet_accent`), and parent to the same bones. Check it in the Tuck pose and from the gameplay camera before exporting.
