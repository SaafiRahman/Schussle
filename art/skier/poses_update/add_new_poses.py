"""
Skidle — adds 4 new poses to the existing rig: Tuck_L, Tuck_R, Carve_L, Carve_R.
Run in the .blend that already contains the 'skidle_rig' armature (built by build_skidle.py).
Each pose becomes an Action (fake user, frame 1) and, if available, a Pose Library asset.
"""
import bpy, json, os
from mathutils import Matrix

ARMATURE = "skidle_rig"
JSON_PATH = ""  # leave empty to look next to this script / the .blend
ORDER = ["pelvis", "neck", "shoulder_L", "elbow_L", "shoulder_R", "elbow_R",
         "hip_L", "knee_L", "ankle_L", "hip_R", "knee_R", "ankle_R"]
NAMES = {"tuckL": "Tuck_L", "tuckR": "Tuck_R", "carveL": "Carve_L", "carveR": "Carve_R"}


def find_json():
    c = [JSON_PATH, bpy.path.abspath("//skidle_new_poses.json")]
    try:
        c.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "skidle_new_poses.json"))
    except NameError:
        pass
    for p in c:
        if p and os.path.isfile(p):
            return p
    raise FileNotFoundError("Set JSON_PATH to skidle_new_poses.json")


data = json.load(open(find_json()))
arm = bpy.data.objects[ARMATURE]
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="POSE")
rest = {k: Matrix(v) for k, v in data["rest"].items()}
if arm.animation_data is None:
    arm.animation_data_create()

for key, mats in data["poses"].items():
    name = NAMES[key]
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    for bone in ORDER:
        pb = arm.pose.bones[bone]
        delta = Matrix(mats[bone]) @ rest[bone].inverted()
        pb.matrix = delta @ pb.bone.matrix_local
        bpy.context.view_layer.update()  # parents before children
    act = bpy.data.actions.get(name) or bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    for bone in ORDER:
        pb = arm.pose.bones[bone]
        pb.rotation_mode = "QUATERNION"
        pb.keyframe_insert("location", frame=1, group=bone)
        pb.keyframe_insert("rotation_quaternion", frame=1, group=bone)
    try:
        act.asset_mark()
    except Exception:
        pass
    print("Added pose", name)

arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.matrix_basis = Matrix.Identity(4)
bpy.ops.object.mode_set(mode="OBJECT")
