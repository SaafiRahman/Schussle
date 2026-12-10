# Skidle — new poses update (Tuck L/R, Carve L/R)

This adds four poses to the existing `skidle_rig`. Don't rebuild the rig or touch the existing poses.

1. Put `add_new_poses.py` and `skidle_new_poses.json` next to the .blend, or set `JSON_PATH`.
2. Open the .blend that contains the `skidle_rig` armature and run `add_new_poses.py`.
3. It creates the Actions **Tuck_L, Tuck_R, Carve_L, Carve_R** (frame 1, fake user) and marks them as Pose Library assets where supported.

The JSON holds exact armature-space joint matrices (Blender axes), so the script works whatever bone roll your agent used.

**What they should look like** (L/R = skier's left/right):
- **Carve L/R**: the whole body leans 24° into the turn and yaws 17° toward it, so the skis go on edge. The pelvis drops 16 cm and the torso pitches 23° forward. The inside foot sits 8 cm higher and 12 cm ahead, the outside arm is raised and out, the inside arm is low and forward, and the head rolls back toward level.
- **Tuck L/R**: the normal tuck with a gentle 15° lean and 10° of yaw into the turn. The inside foot sits 4 cm higher and 10 cm ahead, and the head rolls 11° back toward level.

Check: the skis stay flat to the snow surface they're carving on (no floating or sinking), and L is an exact mirror of R.
