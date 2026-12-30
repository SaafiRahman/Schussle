"""Schussle skins: geometry helpers + builder + GLB export. Run inside Blender with the skier rig
open (art/blender/skidle_skins.blend, a copy of skidle_skier.blend); see build_skins.py.

Everything is modelled in world coordinates in the rest pose: Z up, the skier faces -Y, +X is the
skier's LEFT. Shapes named *_L are mirrored to *_R automatically. Low-poly on purpose: the whole
starter skier is ~4,700 triangles, so keep an item under ~1,500.
"""
import bpy, bmesh, json, logging, math, os, struct
logging.disable(logging.INFO)  # quiet glTF exporter
from mathutils import Matrix, Vector, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "glb")
PI, TAU = math.pi, math.tau

# ---------- primitives: each returns (verts, faces) around the origin ----------
def lathe(profile, seg=16):
    """profile: [(radius, z)], bottom to top. Ends with radius 0 close to a point."""
    V, F, rows = [], [], []
    for r, z in profile:
        if r < 1e-6:
            rows.append([len(V)]); V.append(Vector((0, 0, z)))
        else:
            rows.append(list(range(len(V), len(V) + seg)))
            V += [Vector((r * math.cos(TAU * i / seg), r * math.sin(TAU * i / seg), z)) for i in range(seg)]
    for a, b in zip(rows, rows[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            q = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            q = [x for k, x in enumerate(q) if x not in q[:k]]
            if len(q) > 2: F.append(q)
    return V, F

def sphere(r, seg=16, rings=9):
    return lathe([(r * math.sin(PI * k / rings), -r * math.cos(PI * k / rings)) for k in range(rings + 1)], seg)

def pill(r, length, seg=14, n=3):
    h = max(0, length / 2 - r)
    bot = [(r * math.sin(PI / 2 * k / n), -h - r * math.cos(PI / 2 * k / n)) for k in range(n + 1)]
    return lathe(bot + [(a, -b) for a, b in reversed(bot)], seg)

def cone(rb, rt, h, bevel, seg=16, n=3):
    """Rounded cone, centred on the origin, rb at -Z."""
    phi = math.atan2(rb - rt, h); c, s = math.cos(phi), math.sin(phi); b = bevel
    pts = [(0, -h / 2)]
    cx = max(0, rb - b * (1 + s) / c)
    for i in range(n + 1):
        a = -PI / 2 + (phi + PI / 2) * i / n
        pts.append((cx + b * math.cos(a), -h / 2 + b + b * math.sin(a)))
    tx = rb - (b + s * (h - b)) / c; tz = h / 2 - b
    if tx < 0: tx, tz = 0, (-b + rb * c) / s - h / 2
    for i in range(n + 1):
        a = phi + (PI / 2 - phi) * i / n
        pts.append((tx + b * math.cos(a), tz + b * math.sin(a)))
    if tx > 0: pts.append((0, tz + b))
    else: pts[-1] = (0, pts[-1][1])
    if cx < 1e-6: pts = pts[1:]; pts[0] = (0, pts[0][1])
    return lathe(pts, seg)

def tube(points, radii, seg=10, flat=(1, 1), up=(0, 0, 1), closed=False, cap=3):
    """Round (or flattened) tube along points. flat = (across, along `up`) multipliers."""
    P = [Vector(p) for p in points]; n = len(P); up = Vector(up)
    if isinstance(radii, (int, float)): radii = [radii] * n
    rings = []
    for i in range(n):
        a, b = (P[i - 1], P[(i + 1) % n]) if closed else (P[max(0, i - 1)], P[min(n - 1, i + 1)])
        t = (b - a).normalized(); side = t.cross(up)
        if side.length < 1e-4: side = t.cross(Vector((1, 0.01, 0)))
        side.normalize(); rings.append((P[i], side, side.cross(t).normalized(), t, radii[i]))
    if not closed:
        p, s, u, t, r = rings[0]; q = rings[-1]
        head = [(p - t * r * math.sin(PI / 2 * k / cap), s, u, t, r * math.cos(PI / 2 * k / cap)) for k in range(cap, 0, -1)]
        tail = [(q[0] + q[3] * q[4] * math.sin(PI / 2 * k / cap), q[1], q[2], q[3], q[4] * math.cos(PI / 2 * k / cap)) for k in range(1, cap + 1)]
        rings = head + rings + tail
    V, F, rows = [], [], []
    for p, s, u, t, r in rings:
        if r < 1e-5: rows.append([len(V)]); V.append(p.copy()); continue
        rows.append(list(range(len(V), len(V) + seg)))
        for j in range(seg):
            a = TAU * j / seg
            V.append(p + s * (r * flat[0] * math.cos(a)) + u * (r * flat[1] * math.sin(a)))
    pairs = list(zip(rows, rows[1:])) + ([(rows[-1], rows[0])] if closed else [])
    for a, b in pairs:
        for j in range(seg):
            k = (j + 1) % seg
            q = [a[j % len(a)], a[k % len(a)], b[k % len(b)], b[j % len(b)]]
            q = [x for m, x in enumerate(q) if x not in q[:m]]
            if len(q) > 2: F.append(q)
    return V, F

def torus(R, r, M=24, N=8, sz=1):
    return tube([(R * math.cos(TAU * i / M), R * math.sin(TAU * i / M), 0) for i in range(M)], r, N, (1, sz), closed=True)

def curve(points, n):
    """Smooth (Catmull-Rom) resample of points to n points. Points may carry extra values (radius)."""
    P = [tuple(p) for p in points]; P = [P[0]] + P + [P[-1]]; out = []
    for i in range(n):
        u = i / (n - 1) * (len(P) - 3); k = min(int(u), len(P) - 4); t = u - k
        a, b, c, d = P[k:k + 4]
        out.append(tuple(0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3)
                         for p, q, r, s in zip(a, b, c, d)))
    return out

def puff(outline, depth, back=None, rim=0.82, centre=(0, 0), soft=0.0):
    """A pillowy plate from a 2D outline (x, z), facing -Y. depth = front bulge, back = rear bulge.
    soft > 0 rounds the inner rings towards an oval, so a notch (a heart) doesn't fold into a crease."""
    back = depth if back is None else back
    levels = [(0.45, back), (rim, back * 0.75), (1, 0), (rim, -depth * 0.75), (0.45, -depth)]
    n = len(outline); V = [Vector((centre[0], back, centre[1]))]; F = []
    rad = sum(math.hypot(x - centre[0], z - centre[1]) for x, z in outline) / n
    for s, y in levels:
        k = soft * (1 - s) / 0.55
        for x, z in outline:
            dx, dz = x - centre[0], z - centre[1]; q = (1 - k) + k * rad / max(1e-6, math.hypot(dx, dz))
            V.append(Vector((centre[0] + dx * s * q, y, centre[1] + dz * s * q)))
    V.append(Vector((centre[0], -depth, centre[1])))
    for i in range(n):
        j = (i + 1) % n
        F.append([0, 1 + i, 1 + j])
        for k in range(len(levels) - 1):
            a, b = 1 + k * n, 1 + (k + 1) * n
            F.append([a + i, a + j, b + j, b + i])
        F.append([len(V) - 1, 1 + (len(levels) - 1) * n + j, 1 + (len(levels) - 1) * n + i])
    return V, F

def sheet(fn, nu, nv, thick, closed_u=False):
    """Thick cloth from fn(u, v) -> point (0..1). closed_u joins the two u ends (a brim, a skirt)."""
    cols = nu if closed_u else nu + 1
    P = [[Vector(fn(i / nu, j / nv)) for i in range(cols)] for j in range(nv + 1)]
    def nrm(i, j):
        a = P[j][(i + 1) % cols] if closed_u else P[j][min(cols - 1, i + 1)]
        b = P[j][(i - 1) % cols] if closed_u else P[j][max(0, i - 1)]
        c, d = P[min(nv, j + 1)][i], P[max(0, j - 1)][i]
        return (a - b).cross(c - d).normalized()
    V, F = [], []
    for side in (0.5, -0.5):
        for j in range(nv + 1):
            for i in range(cols): V.append(P[j][i] + nrm(i, j) * thick * side)
    N = cols * (nv + 1); idx = lambda i, j, s: s * N + j * cols + i % cols
    for j in range(nv):
        for i in range(nu):
            F.append([idx(i, j, 0), idx(i + 1, j, 0), idx(i + 1, j + 1, 0), idx(i, j + 1, 0)])
            F.append([idx(i, j, 1), idx(i, j + 1, 1), idx(i + 1, j + 1, 1), idx(i + 1, j, 1)])
    for i in range(nu):
        for j in (0, nv): F.append([idx(i, j, 0), idx(i, j, 1), idx(i + 1, j, 1), idx(i + 1, j, 0)])
    if not closed_u:
        for j in range(nv):
            for i in (0, nu): F.append([idx(i, j, 0), idx(i, j + 1, 0), idx(i, j + 1, 1), idx(i, j, 1)])
    return V, F

# ---------- placing ----------
def at(g, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    """Scale, then rotate (XYZ degrees), then move, as in the spec."""
    if isinstance(scale, (int, float)): scale = (scale,) * 3
    m = Matrix.LocRotScale(Vector(loc), Euler([math.radians(a) for a in rot]), Vector(scale))
    return [m @ v for v in g[0]], g[1]

def warp(g, fn): return [Vector(fn(v)) for v in g[0]], g[1]

def join(*gs):
    V, F = [], []
    for g in gs:
        n = len(V); V += g[0]; F += [[i + n for i in f] for f in g[1]]
    return V, F

def mirror(g): return ([Vector((-v.x, v.y, v.z)) for v in g[0]], [list(reversed(f)) for f in g[1]], *g[2:])

def pole(d, loc, up=(0, 0, 1)):
    """Matrix taking +Z to direction d at loc (for spikes sticking out of something)."""
    return Matrix.Translation(Vector(loc)) @ Vector(d).to_track_quat("Z", "Y").to_matrix().to_4x4()

def put(g, m): return [m @ v for v in g[0]], g[1]

# ---------- building ----------
def lin(h):
    h = h.lstrip("#"); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

def rig(): return bpy.data.objects["skidle_rig"]

def material(name, hexcol, item):
    key = f"{name}|{item}"
    m = bpy.data.materials.get(key) or bpy.data.materials.new(key)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*lin(hexcol), 1)
    m.diffuse_color = (*lin(hexcol), 1)
    return m

class Chains:
    """Moving parts of an item (cloth, hair, flames, feathers): which vertices belong to which chain of
    joints. The game moves them (src/render/flameRig.ts, where every setting is explained). Points and
    directions are stored the game's way round: y up, z forward."""
    def __init__(self): self.list = []
    def chain(self, g, role, pts, i=0, side=0, on="", **k):
        way = lambda p: [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]
        for n in ("out", "axis", "back"):
            if n in k: k[n] = way(k[n])
        self.list.append({"role": role, "i": i, "side": side, "on": on, "pts": [way(p) for p in pts], **k})
        return g[0], g[1], [len(self.list)] * len(g[0])
    def same(self, g): return g[0], g[1], [len(self.list)] * len(g[0])
    def soft(self, g, pts, **k): return self.chain(g, "soft", pts, **k)
    def cloth(self, f, cols, joints, gs, ring=False, out=None, v0=0.0, **k):
        """Geometry gs lying on the cloth f(u, v) (v 0 = where it's attached), hung on cols chains side by
        side. ring: closed round (the last column is the first again). out: f(u) -> away from the body."""
        first = len(self.list) + 1
        for c in range(cols):
            u = c / (cols - 1); extra = {"out": out(u)} if out else {}
            self.chain(([], []), "soft", cloth=first, ring=ring, pts=[f(u, v0 + (1 - v0) * j / joints) for j in range(joints + 1)], i=0 if ring and c == cols - 1 else c, **extra, **k)
        grid = [(a / 72, Vector(f(a / 72, b / 10))) for a in range(73) for b in range(11)]
        def near(v): return min(grid, key=lambda q: (q[1] - v).length_squared)[0]
        out_ = []
        for V, F, *_ in gs:
            ids = []
            for v in V:
                u = near(v)
                ids.append(first + u * (cols - 1))
            out_.append((V, F, ids))
        return out_
    def flip(self, g, first):
        """The same on the right: g's chains (from number first on) again, mirrored."""
        n = len(self.list); m = [c for c in self.list[first:n]]
        for c in m:
            r = {**c, "side": -c["side"], "pts": [[-p[0], p[1], p[2]] for p in c["pts"]]}
            if "cloth" in c: r["cloth"] = c["cloth"] + n - first
            if "out" in c: r["out"] = [-c["out"][0], *c["out"][1:]]
            if "axis" in c: r["axis"] = [c["axis"][0], -c["axis"][1], -c["axis"][2]]
            self.list.append(r)
        return [(*mirror(x[:2]), [k + n - first for k in x[2]]) for x in g]

def decal(f, u0, v0, radius, lift=0.02, seg=20, rings=4, spin=0.0):
    """A flat shape laid on the sheet f, following its folds. radius(a) = how far out, a = angle."""
    e = 0.01; du = (Vector(f(u0 + e, v0)) - Vector(f(u0 - e, v0))).length / (2 * e); dv = (Vector(f(u0, v0 + e)) - Vector(f(u0, v0 - e))).length / (2 * e)
    def g(s, t):
        a = TAU * s; r = radius(a) * (0.02 + 0.98 * t); u = u0 + r * math.sin(a + spin) / du; v = max(0.01, min(0.99, v0 - r * math.cos(a + spin) / dv))
        p = Vector(f(u, v)); n = (Vector(f(u + e, v)) - Vector(f(u - e, v))).cross(Vector(f(u, v + e)) - Vector(f(u, v - e))).normalized()
        return p + n * (lift if n.dot(Vector((p.x, p.y, 0))) > 0 else -lift)
    return sheet(g, seg, rings, 0.012, True)
def starry(R, k=0.5):
    """radius() for a five-pointed star."""
    def r(a):
        s = PI / 5; t = abs((a + s) % (2 * s) - s); q = k * R
        return R * q * math.sin(s) / (q * math.sin(s - t) + R * math.sin(t))
    return r

def jn(*gs):
    """join, keeping chain numbers (0 = doesn't move)."""
    V, F = join(*[g[:2] for g in gs])
    return V, F, [k for g in gs for k in (g[2] if len(g) > 2 else [0] * len(g[0]))]

def add(coll, objname, joint, mat, g, chains=None):
    me = bpy.data.meshes.new(objname)
    me.from_pydata([tuple(v) for v in g[0]], [], g[1]); me.validate()
    if len(g) > 2: me.attributes.new("_LICK", "FLOAT", "POINT").data.foreach_set("value", [float(k) for k in g[2]])
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.materials.append(mat)
    ob = bpy.data.objects.new(objname, me); coll.objects.link(ob)
    if chains: ob["chains"] = json.dumps(chains.list, separators=(",", ":"))
    arm = rig(); bone = arm.data.bones[joint]
    ob.parent = arm; ob.parent_type = "BONE"; ob.parent_bone = joint
    ob.matrix_parent_inverse = (arm.matrix_world @ bone.matrix_local @ Matrix.Translation((0, bone.length, 0))).inverted()
    return ob, len(me.polygons)

def build(slot, iid, shapes):
    """shapes: [(piece, joint, material, hex, geometry)]. Pieces ending in _L get a mirrored _R."""
    root = bpy.data.collections.get("Skins") or bpy.data.collections.new("Skins")
    sc = bpy.context.scene
    if root.name not in sc.collection.children: sc.collection.children.link(root)
    name = f"new.{slot}.{iid}"
    old = bpy.data.collections.get(name)
    if old:
        for o in list(old.objects): bpy.data.meshes.remove(o.data)
        bpy.data.collections.remove(old)
    coll = bpy.data.collections.new(name); root.children.link(coll)
    tris, obs = 0, []
    R = lambda s: s[:-2] + "_R" if s.endswith("_L") else s
    for piece, joint, mat, hexcol, g, *chains in shapes:
        todo = [(piece, joint, mat, g)]
        if piece.endswith("_L"): todo.append((R(piece), R(joint), R(mat), mirror(g)))
        for p, j, m, gg in todo:
            ob, n = add(coll, f"{slot}.{iid}.{p}", j, material(m, hexcol, iid), gg, *chains)
            obs.append(ob); tris += n
    size = export(slot, iid, obs)
    coll.hide_viewport = coll.hide_render = True
    print(f"{slot}.{iid}: {tris} tris, {size // 1024} KB, {len(obs)} meshes")

def export(slot, iid, obs):
    arm = rig(); arm.data.pose_position = "REST"; bpy.context.view_layer.update()
    for o in bpy.context.view_layer.objects: o.select_set(False)
    for o in [arm, *obs]: o.hide_set(False); o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    path = os.path.join(OUT, f"{slot}.{iid}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=False, export_animations=False,
                              export_skins=False, export_morph=False, export_texcoords=False, export_normals=True, export_yup=True,
                              export_extras=True, export_attributes=True)
    arm.data.pose_position = "POSE"
    # Material names carry the item ("helmet|teapot") so they don't clash in Blender: strip it.
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]
    g = json.loads(b[20:20 + n]); rest = b[20 + n:]
    for m in g["materials"]: m["name"] = m["name"].split("|")[0]
    j = json.dumps(g, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4)
    out = struct.pack("<4sII", b"glTF", 2, 20 + len(j) + len(rest)) + struct.pack("<I4s", len(j), b"JSON") + j + rest
    open(path, "wb").write(out)
    return len(out)

def existing(objname):
    """World-space geometry (rest pose) of a mesh already in the rig file, e.g. the goggles strap."""
    o = bpy.data.objects[objname]; arm = rig(); bone = arm.data.bones[o.parent_bone]
    m = arm.matrix_world @ bone.matrix_local @ Matrix.Translation((0, bone.length, 0)) @ o.matrix_parent_inverse @ o.matrix_basis
    return [m @ v.co for v in o.data.vertices], [list(p.vertices) for p in o.data.polygons]
