"""
Skidle skier — Blender builder (Blender 4.2+).
Builds the modular cosmetic rig from skidle_spec.json:
  - one armature (shared by every cosmetic) with bones at the spec joint pivots
  - every shape as its own object, rigidly parented to its bone
  - one collection per slot variant (helmet.dome, jacket.bell, ...); only the
    Classic default loadout is visible — call equip(slot, variant) to swap
  - toon materials (3 constant steps, EEVEE) + inverted-hull navy outline
Run from the Scripting tab, or from an agent via Blender's Python.
"""
import bpy, bmesh, json, math, os
from mathutils import Matrix, Vector, Euler

SPEC_PATH = ""  # leave empty to look next to this script / the .blend


def find_spec():
    cands = [SPEC_PATH, bpy.path.abspath("//skidle_spec.json")]
    try:
        cands.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "skidle_spec.json"))
    except NameError:
        pass
    for p in cands:
        if p and os.path.isfile(p):
            return p
    raise FileNotFoundError("Set SPEC_PATH to skidle_spec.json")


SPEC = json.load(open(find_spec()))

# ---------------- geometry ----------------
def finish(name, verts, faces, merge=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    bm = bmesh.new(); bm.from_mesh(me)
    if merge:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons:
        p.use_smooth = True
    return me


def lathe(name, profile, seg=40):
    """profile: [(radius, z)] from bottom pole (r=0) to top pole (r=0)."""
    verts, faces = [(0, 0, profile[0][1])], []
    inner = profile[1:-1]
    for r, z in inner:
        for i in range(seg):
            a = 2 * math.pi * i / seg
            verts.append((r * math.cos(a), r * math.sin(a), z))
    top = len(verts); verts.append((0, 0, profile[-1][1]))
    n = len(inner)
    for i in range(seg):
        faces.append((0, 1 + (i + 1) % seg, 1 + i))
    for k in range(n - 1):
        for i in range(seg):
            a = 1 + k * seg + i; b = 1 + k * seg + (i + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    for i in range(seg):
        base = 1 + (n - 1) * seg
        faces.append((top, base + i, base + (i + 1) % seg))
    return finish(name, verts, faces)


def sphere_profile(r, n=18):
    return [(r * math.sin(math.pi * k / n), -r * math.cos(math.pi * k / n)) for k in range(n + 1)]


def pill_profile(r, length, n=10):
    half = max(0.0, length / 2 - r)
    bot = [(r * math.sin(math.pi / 2 * k / n), -half - r * math.cos(math.pi / 2 * k / n)) for k in range(n + 1)]
    top = [(r * math.sin(math.pi / 2 + math.pi / 2 * k / n), half - r * math.cos(math.pi / 2 + math.pi / 2 * k / n)) for k in range(n + 1)]
    return bot + top


def cone_profile(rb, rt, h, b):
    phi = math.atan2(rb - rt, h); c, s = math.cos(phi), math.sin(phi); y0 = -h / 2
    pts = [(0, y0)]
    bcx = max(0.0, rb - b * (1 + s) / c); bcy = y0 + b
    for i in range(9):
        a = -math.pi / 2 + (phi + math.pi / 2) * i / 8
        pts.append((bcx + b * math.cos(a), bcy + b * math.sin(a)))
    tcx = rb - (b + s * (h - b)) / c; tcy = h / 2 - b
    if tcx < 0:
        tcx = 0.0; tcy = (-b + rb * c) / s - h / 2
    for i in range(1, 9):
        a = phi + (math.pi / 2 - phi) * i / 8
        pts.append((tcx + b * math.cos(a), tcy + b * math.sin(a)))
    if tcx > 0:
        pts.append((0, tcy + b))
    else:
        pts[-1] = (0, pts[-1][1])
    return pts


def torus_mesh(name, R, r, M=56, N=20):
    verts, faces = [], []
    for i in range(M):
        u = 2 * math.pi * i / M
        for j in range(N):
            v = 2 * math.pi * j / N
            verts.append(((R + r * math.cos(v)) * math.cos(u), (R + r * math.cos(v)) * math.sin(u), r * math.sin(v)))
    for i in range(M):
        for j in range(N):
            a = i * N + j; b = i * N + (j + 1) % N; c = ((i + 1) % M) * N + (j + 1) % N; d = ((i + 1) % M) * N + j
            faces.append((a, b, c, d))
    return finish(name, verts, faces)


def ski_mesh(name, d):
    L, w, t = d["len"], d["w"], d["t"]
    N, M = 56, 16; verts, faces = [], []
    for i in range(N + 1):
        u = i / N; z = (u - 0.5) * L; e = min(u, 1 - u) * L; cap = w / 2
        f = 1.0 if e >= cap else math.sqrt(max(0.0, 1 - (1 - e / cap) ** 2))
        y = 0.0
        if z > L / 2 - d["tipLen"]:
            y = d["tipRise"] * ((z - (L / 2 - d["tipLen"])) / d["tipLen"]) ** 2
        if z < -L / 2 + d["tailLen"]:
            y = d["tailRise"] * (((-L / 2 + d["tailLen"]) - z) / d["tailLen"]) ** 2
        for j in range(M):
            a = 2 * math.pi * j / M; ca, sa = math.cos(a), math.sin(a)
            sx = math.copysign(abs(ca) ** 0.6, ca); sy = math.copysign(abs(sa) ** 0.6, sa)
            verts.append((sx * w / 2 * f, -z, y + sy * t / 2 * max(f, 0.35)))  # tip toward -Y
    for i in range(N):
        for j in range(M):
            a = i * M + j; b = i * M + (j + 1) % M
            faces.append((a, b, b + M, a + M))
    return finish(name, verts, faces, merge=True)


_mesh_cache = {}
def get_mesh(t, d):
    key = t + json.dumps(d, sort_keys=True)
    if key in _mesh_cache:
        return _mesh_cache[key]
    nm = "geo_" + t
    if t == "sphere": me = lathe(nm, sphere_profile(d["r"]))
    elif t == "pill": me = lathe(nm, pill_profile(d["r"], d["len"]))
    elif t == "cone": me = lathe(nm, cone_profile(d["rb"], d["rt"], d["h"], d["bevel"]))
    elif t == "torus": me = torus_mesh(nm, d["R"], d["r"])
    elif t == "ski": me = ski_mesh(nm, d)
    else: raise ValueError(t)
    _mesh_cache[key] = me
    return me

# ---------------- materials ----------------
def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(srgb_to_lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


def toon_material(name, hexcol):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    n = nt.nodes; l = nt.links
    out = n.new("ShaderNodeOutputMaterial")
    diff = n.new("ShaderNodeBsdfDiffuse")
    s2r = n.new("ShaderNodeShaderToRGB")
    ramp = n.new("ShaderNodeValToRGB"); ramp.color_ramp.interpolation = "CONSTANT"
    lv = SPEC["toon"]["levels"]
    el = ramp.color_ramp.elements
    el[0].position = 0.0; el[0].color = (lv[0], lv[0], lv[0], 1)
    el[1].position = 0.15; el[1].color = (lv[1], lv[1], lv[1], 1)
    e3 = el.new(0.45); e3.color = (lv[2], lv[2], lv[2], 1)
    rgb = n.new("ShaderNodeRGB"); rgb.outputs[0].default_value = (*hex_rgb(hexcol), 1)
    mul = n.new("ShaderNodeVectorMath"); mul.operation = "MULTIPLY"
    emi = n.new("ShaderNodeEmission")
    l.new(diff.outputs[0], s2r.inputs[0]); l.new(s2r.outputs[0], ramp.inputs[0])
    l.new(ramp.outputs[0], mul.inputs[0]); l.new(rgb.outputs[0], mul.inputs[1])
    l.new(mul.outputs[0], emi.inputs[0]); l.new(emi.outputs[0], out.inputs[0])
    m.diffuse_color = (*hex_rgb(hexcol), 1)  # solid-view + export base colour
    return m


def outline_material():
    m = bpy.data.materials.get("outline") or bpy.data.materials.new("outline")
    m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); emi = nt.nodes.new("ShaderNodeEmission")
    emi.inputs[0].default_value = (*hex_rgb(SPEC["outline"]["color"]), 1)
    nt.links.new(emi.outputs[0], out.inputs[0])
    m.use_backface_culling = True
    m.diffuse_color = (*hex_rgb(SPEC["outline"]["color"]), 1)
    return m


OUTLINE = outline_material()
_mats = {}
def part_material(part, hexcol):
    key = part + hexcol
    if key not in _mats:
        _mats[key] = toon_material(part, hexcol)
    return _mats[key]

# ---------------- scene + armature ----------------
root = bpy.data.collections.get("Skidle") or bpy.data.collections.new("Skidle")
if root.name not in bpy.context.scene.collection.children:
    bpy.context.scene.collection.children.link(root)

arm_data = bpy.data.armatures.new("skidle_rig")
arm = bpy.data.objects.new("skidle_rig", arm_data)
root.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
J = {j["name"]: j for j in SPEC["joints"]}
TAIL = {"pelvis": lambda h: J["neck"]["head"], "neck": lambda h: (h[0], h[1], h[2] + 0.25)}
for j in SPEC["joints"]:
    b = arm_data.edit_bones.new(j["name"]); h = j["head"]; b.head = h
    base, side = (j["name"].split("_") + [""])[:2]
    if base in TAIL: b.tail = TAIL[base](h)
    elif base == "shoulder": b.tail = J["elbow_" + side]["head"]
    elif base == "elbow": b.tail = (h[0], h[1], h[2] - 0.25)
    elif base == "hip": b.tail = J["knee_" + side]["head"]
    elif base == "knee": b.tail = J["ankle_" + side]["head"]
    elif base == "ankle": b.tail = (h[0], h[1] - 0.2, h[2])
for j in SPEC["joints"]:
    if j["parent"]:
        arm_data.edit_bones[j["name"]].parent = arm_data.edit_bones[j["parent"]]
bpy.ops.object.mode_set(mode="OBJECT")


def joint_for(name):
    side = name[-1] if name[-2:] in ("_L", "_R") else ""
    if name.startswith(("head", "helmet", "goggles", "ponytail")): return "neck"
    if name.startswith("jacket_body"): return "pelvis"
    if name.startswith("sleeve_upper"): return "shoulder_" + side
    if name.startswith(("sleeve_lower", "sleeve_cuff", "mitten")): return "elbow_" + side
    if name.startswith("thigh"): return "hip_" + side
    if name.startswith("shin"): return "knee_" + side
    if name.startswith(("boot", "ski")): return "ankle_" + side
    raise ValueError(name)


def build_shape(row, coll, objname):
    me = get_mesh(row["type"], row["dims"])
    ob = bpy.data.objects.new(objname, me)
    coll.objects.link(ob)
    # meshes are shared, so colours live on object-linked slots
    while len(me.materials) < 2:
        me.materials.append(OUTLINE)
    ob.material_slots[0].link = "OBJECT"; ob.material_slots[0].material = part_material(row["part"], row["color"])
    ob.material_slots[1].link = "OBJECT"; ob.material_slots[1].material = OUTLINE
    sol = ob.modifiers.new("outline", "SOLIDIFY")
    sol.thickness = 0.012; sol.offset = 1.0; sol.use_flip_normals = True
    sol.use_rim = False; sol.material_offset = 1
    mw = Matrix.LocRotScale(Vector(row["location"]),
                            Euler([math.radians(a) for a in row["rotation_euler_xyz_deg"]], "XYZ"),
                            Vector(row["scale"]))
    bone = arm_data.bones[joint_for(row["name"])]
    ob.parent = arm; ob.parent_type = "BONE"; ob.parent_bone = bone.name
    ob.matrix_parent_inverse = (arm.matrix_world @ bone.matrix_local @ Matrix.Translation((0, bone.length, 0))).inverted()
    ob.matrix_basis = mw
    return ob


DEFAULT = dict(SPEC["defaults"]["classic"]); DEFAULT["head"] = "male"
DEFAULT.setdefault("mittens", "mitts"); DEFAULT.setdefault("boots", "boots")
VARIANT_COLLS = {}
for slot, variants in SPEC["slots"].items():
    sc = bpy.data.collections.new(slot); root.children.link(sc)
    for vname, rows in variants.items():
        vc = bpy.data.collections.new(f"{slot}.{vname}"); sc.children.link(vc)
        VARIANT_COLLS[(slot, vname)] = vc
        for row in rows:
            build_shape(row, vc, f"{slot}.{vname}.{row['name']}")


def equip(slot, variant):
    """Show one variant per slot (viewport + render)."""
    for (s, v), c in VARIANT_COLLS.items():
        if s == slot:
            c.hide_viewport = c.hide_render = (v != variant)


for slot in SPEC["slots"]:
    equip(slot, DEFAULT.get(slot, next(iter(SPEC["slots"][slot]))))

for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
    try:
        bpy.context.scene.render.engine = eng; break
    except TypeError:
        pass
print("Skidle rig built:", sum(len(v) for s in SPEC["slots"].values() for v in s.values()), "shapes across all variants")
