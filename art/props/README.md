# Skidle — trees & rocks kit

10 tree types and 6 rock types in Skidle's "Pop Alpine" toon style. They're low poly with flat facets and use colour materials only, with no textures.

## Contents
- `glb/tree_*.glb`, `glb/rock_*.glb`: one file per type. Each holds 5 seeded variants (seeds 1–5) in a row along X, spaced 3.2 m apart. Every variant is its own node (`tree_pine_3`, `rock_boulder_2`…), so you can split them out.
- `skidle_props_kit.glb`: every type in one file, one row per type.
- `skidle_props_kit.obj` + `.mtl`: the same kit as OBJ, for tools that prefer it.
- `source/props.js`: the three.js generator (`buildTree(kind, seed)`, `buildRock(kind, seed)`) and the weighted scatter mix (`MIX`). Use it to make unlimited variants at runtime. It needs `source/skier.js` for the toon material and outline.
- `references/props_page.png`: what everything should look like in-game.

## Conventions
- Metres, Y-up (glTF). Blender converts to Z-up on import. The origin is at the base, on the ground.
- Materials are shared by name: `needles`, `snow`, `trunk`, `deadwood`, `rock`. Colours vary per variant (4 greens, 2 larch golds, 4 rock blue-greys), so materials with the same name can have different colours. Snow is always #F4F8FC.
- Normals are flat (faceted). For the in-game look, use 3-step toon shading plus your navy (#14203D) inverted-hull outline on every mesh, as in the reference.
- Tris: plain trees ~150–300, frosted trees ~600, boulders 80, clusters ~240.

## Types and scatter weights (% of placements)
- Trees: pine 24, spruce 16, frosted pine 12, snowy pine 10, sapling 10, frosted spruce 8, buried pine 8, golden larch 5, leaning pine 4, dead snag 3.
- Rocks: boulder 35, slab 20, snowy boulder 20, cluster 10, scree 10, crag 5.

## Placement tips
- Seed each placed prop from its map position, so the daily mountain is deterministic.
- Add random Y rotation and ±10% scale on top of the variants.
- Keep scree and saplings near the run edges, and larch and snags rare (they're accents).
- Suggested collision: a trunk capsule of radius 0.3 m for trees, a sphere or capsule for boulders, slabs and crags, and none for scree.
