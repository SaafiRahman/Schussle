"""Build skins without opening Blender (needs its Python package: pip install bpy).
python make.py helmet jacket.dragon   (slots or slot.item; nothing = everything)
The files land in glb/ and in public/models/skier/, where the game loads them."""
import glob, os, shutil, sys
import bpy
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); OUT = os.path.join(HERE, "glb")
os.makedirs(OUT, exist_ok=True)
for f in glob.glob(os.path.join(OUT, "*.glb")): os.remove(f)
bpy.ops.wm.open_mainfile(filepath=os.path.join(ROOT, "art", "blender", "skidle_skins.blend"))
src = os.path.join(HERE, "build_skins.py")
exec(compile(open(src, encoding="utf8").read(), src, "exec"), {"__file__": src, "ONLY": sys.argv[1:] or None})
for f in glob.glob(os.path.join(OUT, "*.glb")): shutil.copy(f, os.path.join(ROOT, "public", "models", "skier"))
