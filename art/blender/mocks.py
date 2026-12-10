# Cartoony skier and tree style mocks, built and rendered headless in Blender.
# Run: blender -b --factory-startup -P art/blender/mocks.py -- <output folder>
# Writes skiers_back.png, skiers_front.png, trees.png and mocks.blend to the output folder.
import bpy
import math
import os
import sys

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else os.path.abspath("art/mocks")
os.makedirs(OUT, exist_ok=True)

# Pop Alpine palette (same as src/render/look.ts).
PAL = {
    "jacket": 0xFF2B3A, "pants": 0x1B2A5C, "helmet": 0xFFD21F, "goggles": 0x1FD1FF,
    "skis": 0xFFD21F, "boots": 0x22263A, "skin": 0xFFD3B0, "mitten": 0x1B2A5C,
    "leafA": 0x18C060, "leafB": 0x0E924C, "trunk": 0x8A4B22, "snow": 0xFFFFFF,
    "ground": 0xEEF4FF, "sky": 0x5FB4FF, "outline": 0x14203D, "lens": 0x14203D,
}


def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb(hexv):
    return (lin(((hexv >> 16) & 255) / 255), lin(((hexv >> 8) & 255) / 255), lin((hexv & 255) / 255))


def mat(name):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        m.diffuse_color = (*rgb(PAL[name]), 1.0)
    return m


def outline_mat():
    m = bpy.data.materials.get("outline_hull")
    if m is None:
        m = bpy.data.materials.new("outline_hull")
        m.diffuse_color = (*rgb(PAL["outline"]), 1.0)
        m.use_backface_culling = True
    return m


def finish(o, m, smooth=True, outline=0.03):
    o.data.materials.append(mat(m))
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    if outline > 0:
        # Inverted hull outline, like the game: a pushed-out shell with flipped normals.
        o.data.materials.append(outline_mat())
        so = o.modifiers.new("outline", "SOLIDIFY")
        so.thickness = outline
        so.offset = 1.0
        so.use_flip_normals = True
        so.use_rim = False
        so.material_offset = 1
    return o


def apply_scale(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def sphere(loc, scale, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    return finish(o, m)


def rbox(loc, size, m, bevel=0.3, rot=(0, 0, 0), smooth=True):
    """Rounded box: size = full dimensions, bevel = share of the smallest side."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = size
    apply_scale(o)
    b = o.modifiers.new("bevel", "BEVEL")
    b.width = min(size) * bevel
    b.segments = 4
    b.limit_method = "NONE"
    finish(o, m, smooth)
    o.modifiers.move(o.modifiers.find("outline"), len(o.modifiers) - 1)
    return o


def cone(loc, r1, r2, depth, m, verts=16, smooth=True, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    return finish(bpy.context.active_object, m, smooth)


def cyl(loc, r, depth, m, verts=16, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    return finish(bpy.context.active_object, m)


# Skiers face -Y (forward). Origin at the feet. dx shifts each variant along X.
def skis(dx):
    for s in (-1, 1):
        rbox((dx + s * 0.16, -0.15, 0.03), (0.14, 1.8, 0.05), "skis", bevel=0.45)
        # Tips curl up a little.
        rbox((dx + s * 0.16, -1.02, 0.09), (0.14, 0.2, 0.05), "skis", bevel=0.45, rot=(-0.6, 0, 0))


def skier_bean(dx):
    """A: round bean body, medium head, stubby legs, mittens."""
    skis(dx)
    for s in (-1, 1):
        rbox((dx + s * 0.16, -0.02, 0.14), (0.2, 0.32, 0.18), "boots", bevel=0.4)
        rbox((dx + s * 0.15, 0.02, 0.38), (0.21, 0.22, 0.36), "pants", bevel=0.5)
        sphere((dx + s * 0.38, -0.06, 0.82), (0.1, 0.1, 0.2), "jacket", rot=(0.4, s * -0.35, 0))
        sphere((dx + s * 0.44, -0.16, 0.64), (0.1, 0.1, 0.1), "mitten")
    sphere((dx, 0.0, 0.86), (0.36, 0.32, 0.4), "jacket")
    sphere((dx, -0.02, 1.36), (0.25, 0.25, 0.25), "skin")
    sphere((dx, 0.0, 1.44), (0.275, 0.275, 0.22), "helmet")
    rbox((dx, -0.21, 1.36), (0.4, 0.12, 0.13), "goggles", bevel=0.45)


def skier_chibi(dx):
    """B: chibi, huge round helmet head, tiny puffy body."""
    skis(dx)
    for s in (-1, 1):
        rbox((dx + s * 0.15, -0.02, 0.13), (0.2, 0.3, 0.16), "boots", bevel=0.4)
        rbox((dx + s * 0.13, 0.0, 0.32), (0.18, 0.18, 0.24), "pants", bevel=0.5)
        sphere((dx + s * 0.3, -0.08, 0.62), (0.11, 0.11, 0.11), "mitten")
    sphere((dx, 0.0, 0.66), (0.3, 0.27, 0.3), "jacket")
    sphere((dx, -0.03, 1.22), (0.38, 0.36, 0.36), "skin")
    sphere((dx, 0.0, 1.32), (0.41, 0.39, 0.33), "helmet")
    rbox((dx, -0.33, 1.2), (0.6, 0.16, 0.2), "goggles", bevel=0.45)
    rbox((dx, -0.4, 1.2), (0.42, 0.04, 0.12), "lens", bevel=0.45)


def skier_block(dx):
    """C: rounded-block toy figure."""
    skis(dx)
    for s in (-1, 1):
        rbox((dx + s * 0.16, -0.02, 0.14), (0.22, 0.32, 0.2), "boots", bevel=0.25)
        rbox((dx + s * 0.15, 0.0, 0.42), (0.24, 0.26, 0.4), "pants", bevel=0.25)
        rbox((dx + s * 0.38, -0.04, 0.84), (0.16, 0.18, 0.4), "jacket", bevel=0.35, rot=(0.35, 0, 0))
        rbox((dx + s * 0.4, -0.13, 0.62), (0.17, 0.17, 0.16), "mitten", bevel=0.35)
    rbox((dx, 0.0, 0.9), (0.6, 0.42, 0.56), "jacket", bevel=0.25)
    rbox((dx, -0.02, 1.4), (0.44, 0.42, 0.42), "skin", bevel=0.3)
    rbox((dx, 0.0, 1.54), (0.48, 0.46, 0.22), "helmet", bevel=0.4)
    rbox((dx, -0.22, 1.42), (0.46, 0.06, 0.13), "goggles", bevel=0.4)


def tree_soft(dx):
    """A: smooth rounded-edge tiers with a snowy tip."""
    cyl((dx, 0, 0.5), 0.2, 1.0, "trunk", verts=10)
    for i, (r, z, d) in enumerate([(1.5, 1.5, 1.8), (1.15, 2.6, 1.6), (0.8, 3.6, 1.4)]):
        c = cone((dx, 0, z), r, 0.15, d, "leafA" if i % 2 == 0 else "leafB", verts=24)
        b = c.modifiers.new("bevel", "BEVEL")
        b.width = 0.12
        b.segments = 3
        c.modifiers.move(c.modifiers.find("bevel"), 0)
    cone((dx, 0, 4.42), 0.42, 0.0, 0.5, "snow", verts=24)


def tree_gumdrop(dx):
    """B: puffy cloud tiers (squashed balls), snow dollop on top."""
    cyl((dx, 0, 0.45), 0.22, 0.9, "trunk", verts=12)
    for i, (r, z, h) in enumerate([(1.45, 1.4, 0.75), (1.1, 2.35, 0.65), (0.75, 3.15, 0.55)]):
        sphere((dx, 0, z), (r, r, h), "leafA" if i % 2 == 0 else "leafB")
    sphere((dx, 0, 3.6), (0.42, 0.42, 0.3), "snow")


def tree_lowpoly(dx):
    """C: chunky faceted tiers with snow tips (closest to the current game)."""
    cyl((dx, 0, 0.5), 0.22, 1.0, "trunk", verts=6)
    for i, (r, z, d) in enumerate([(1.6, 1.6, 2.0), (1.25, 2.75, 1.8), (0.9, 3.8, 1.6)]):
        cone((dx, 0, z), r, 0.0, d, "leafA" if i % 2 == 0 else "leafB", verts=7, smooth=False)
        cone((dx, 0, z + d * 0.33), r * 0.42, 0.0, d * 0.34, "snow", verts=7, smooth=False)


def setup(cam_loc, target, lens=50, res=(1800, 900)):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sh = sc.display.shading
    sh.light = "STUDIO"
    sh.color_type = "MATERIAL"
    sh.show_object_outline = True
    sh.object_outline_color = rgb(PAL["outline"])
    sh.show_shadows = True
    sh.shadow_intensity = 0.35
    sc.display.light_direction = (-0.4, -0.45, 0.8)
    world = bpy.data.worlds.new("sky")
    world.color = rgb(PAL["sky"])
    sc.world = world
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard"
    sh.show_backface_culling = True  # hides the outline shells' near side: only the rim shows
    sh.studio_light = "outdoor.sl"
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
    finish(bpy.context.active_object, "ground", outline=0)
    sh.show_object_outline = False
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = lens
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location = cam_loc
    tgt = bpy.data.objects.new("target", None)
    tgt.location = target
    sc.collection.objects.link(tgt)
    tc = cam.constraints.new("TRACK_TO")
    tc.target = tgt
    tc.track_axis = "TRACK_NEGATIVE_Z"
    tc.up_axis = "UP_Y"
    return cam


def render(name):
    sc = bpy.context.scene
    sc.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)


# --- Skiers.
bpy.ops.wm.read_factory_settings(use_empty=True)
for fn, dx in ((skier_bean, -1.6), (skier_chibi, 0.0), (skier_block, 1.6)):
    fn(dx)
cam = setup((2.2, 5.5, 2.6), (0, 0, 0.8), lens=45)  # behind (+Y) and to the side: the in-game view
render("skiers_back.png")
cam.location = (2.6, -5.8, 2.0)  # front three-quarter
render("skiers_front.png")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "skiers.blend"))

# --- Trees.
bpy.ops.wm.read_factory_settings(use_empty=True)
for fn, dx in ((tree_soft, -4.0), (tree_gumdrop, 0.0), (tree_lowpoly, 4.0)):
    fn(dx)
setup((0, -15, 5.5), (0, 0, 2.2), lens=45)
render("trees.png")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "trees.blend"))
print("MOCKS DONE", OUT)
