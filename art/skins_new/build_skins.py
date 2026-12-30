"""All the new skins. Build them with make.py (python make.py helmet jacket.dragon), or in Blender: open
art/blender/skidle_skins.blend, then run exec(open(PATH).read(), {"ONLY": ["helmet"], "__file__": PATH}).
ONLY picks slots or slot.item names (leave it out to build everything)."""
import importlib, os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import skinlib; importlib.reload(skinlib)
from skinlib import *
ITEMS = {}
def item(slot, iid):
    def deco(fn): ITEMS[f"{slot}.{iid}"] = fn; return fn
    return deco

GOLD, ICE, WHITE, NAVY, RED = "#F2B705", "#CFF6FF", "#F2F4F8", "#14203D", "#E5484D"

# ================= HELMETS (neck). The head is a 0.145 ball at (0, 0, 1.56). =================
H = lambda piece, mat, col, g: (piece, "neck", mat, col, g)
TILT = -24.1
def dome(r=0.164, seg=20, rings=10): return at(sphere(r, seg, rings), (0, 0.02, 1.6), (TILT, 0, 0), (1, 1.04, 0.84))
def on_dome(lat, lon, lift=0):
    """Point and outward normal on the dome. lat 90 = top; lon 0 = back, 90 = left, 180 = front."""
    a, o = math.radians(lat), math.radians(lon); k = 0.164
    d = Vector((math.cos(a) * math.sin(o), math.cos(a) * math.cos(o), math.sin(a)))
    R = Euler((math.radians(TILT), 0, 0)).to_matrix(); s = Vector((1, 1.04, 0.84))
    p = Vector((0, 0.02, 1.6)) + R @ Vector([k * x * y for x, y in zip(d, s)])
    n = (R @ Vector([x / y for x, y in zip(d, s)])).normalized()
    return p + n * lift, n

def star_outline(r, inner=0.5, pts=5):
    q = [(r if i % 2 == 0 else r * inner, PI / 2 + PI * i / pts) for i in range(pts * 2)]
    return [(k * math.cos(a), k * math.sin(a)) for k, a in q]
def star(r, inner=0.5, pts=5, depth=0.03): return puff(star_outline(r, inner, pts), depth, rim=0.88)

def mv(t, C): return (*t, C)  # a piece with moving parts
def strand(pts, n=9, seg=8, flat=(1, 1), up=(0, 0, 1), cap=2):
    """Tube through (x, y, z, radius) points."""
    q = curve(pts, n); return tube([p[:3] for p in q], [p[3] for p in q], seg, flat, up, cap=cap)
def joints(pts, k):
    """k joints (k + 1 points) evenly along the same points."""
    return [p[:3] for p in curve(pts, k + 1)]

@item("helmet", "bandana")
def _():
    C = Chains(); dots = []
    for lat, lon in [(78, 0), (42, 0), (48, 62), (48, -62), (20, 34), (20, -34), (46, 125), (46, -125), (12, 88), (12, -88)]:
        p, n = on_dome(lat, lon, 0.001); dots.append(put(at(sphere(0.026, 10, 5), scale=(1, 1, 0.3)), pole(n, p)))
    tails = []
    for i, (k, L) in enumerate(((1, 1.0), (-1, 0.82))):
        P = [(0.01 * k, 0.215, 1.615, 0.02), (0.05 * k, 0.27, 1.58, 0.042), (0.075 * k, 0.33, 1.5, 0.052), (0.09 * k, 0.38, 1.4, 0.05), (0.1 * k, 0.42, 1.3, 0.012)]
        P = [(x, 0.215 + (y - 0.215) * L, 1.615 + (z - 1.615) * L, r) for x, y, z, r in P]
        tails.append(C.soft(strand(P, 11, 8, (1, 0.26), (0.25 * k, 1, 0.5)), joints(P, 4), i=i, side=k, stiff=3.5, drag=3, wind=1.1, heavy=0.8, out=(0, 1, 0.15), over=0.1))
    return [H("helmet", "helmet", RED, dome()), H("helmet_dots", "helmet_bandana_dot", WHITE, join(*dots)),
            H("helmet_knot", "helmet", RED, at(sphere(0.046, 12, 7), (0, 0.205, 1.622), (0, 0, 0), (1.25, 0.8, 0.95))), mv(H("helmet_tails", "helmet", RED, jn(*tails)), C)]

def _():
    dots = []
    for lat, lon in [(78, 0), (42, 0), (48, 62), (48, -62), (20, 34), (20, -34), (46, 125), (46, -125), (12, 88), (12, -88)]:
        p, n = on_dome(lat, lon, 0.001); dots.append(put(at(sphere(0.026, 10, 5), scale=(1, 1, 0.3)), pole(n, p)))
    tail = curve([(0.012, 0.205, 1.615, 0.022), (0.05, 0.235, 1.585, 0.034), (0.085, 0.262, 1.525, 0.043), (0.112, 0.31, 1.475, 0.046), (0.14, 0.35, 1.46, 0.03)], 9)
    return [H("helmet", "helmet", RED, dome()), H("helmet_dots", "helmet_bandana_dot", WHITE, join(*dots)),
            H("helmet_knot", "helmet", RED, at(sphere(0.046, 12, 7), (0, 0.205, 1.622), (0, 0, 0), (1.25, 0.8, 0.95))),
            H("helmet_tail_L", "helmet", RED, tube([p[:3] for p in tail], [p[3] for p in tail], 8, (1, 0.28), up=(0.25, 1, 0.5)))]

@item("helmet", "bucket")
def _():
    def brim(u, v):
        a = TAU * u; r = 0.138 + 0.116 * v; front = max(0, -math.sin(a))
        z = -0.058 * v ** 1.3 + 0.046 * v * front ** 2 + 0.013 * v * math.sin(3 * a + 0.6)
        return (r * math.cos(a), r * math.sin(a), z)
    T = dict(loc=(0, 0.018, 1.642), rot=(-9, 0, 0))
    return [H("helmet", "helmet", "#18B25E", at(cone(0.158, 0.118, 0.17, 0.05, 20), (0, 0.03, 1.704), (-9, 0, 0))),
            H("helmet_brim", "helmet", "#18B25E", at(sheet(brim, 28, 3, 0.02, True), **T)),
            H("helmet_band", "helmet_bucket_band", WHITE, at(torus(0.147, 0.016, 24, 6, 1.5), (0, 0.022, 1.672), (-9, 0, 0)))]

@item("helmet", "mohawk")
def _():
    C = Chains(); hair, tips = [], []
    for i, (lat, lon, h, r) in enumerate([(40, 180, 0.15, 0.045), (60, 180, 0.23, 0.055), (80, 180, 0.3, 0.062), (78, 0, 0.34, 0.066), (58, 0, 0.34, 0.066), (38, 0, 0.29, 0.06), (18, 0, 0.21, 0.05)]):
        p, n = on_dome(lat, lon, -0.03); d = (n + Vector((0, 0.3, 0.1))).normalized(); w = (0.85, 1, 0.96, 0.82, 0.6, 0.34, 0.05); bend = (0, 0.16, 0)
        path = lick_path(p, d, h, bend)
        hair.append(C.soft(lick(p, d, h, r, bend, (1, 0, 0), 0.5, w=w), [path[0], path[3], path[6]], i=i, stiff=25, drag=2.6, wind=0.8, heavy=0.3, limit=24))
        tips.append(C.same(tube(path[3:], [r * k * 1.13 for k in w[3:]], 6, (1, 0.6), (1, 0, 0), cap=1)))
    ridge = [on_dome(*q, 0.004)[0] for q in [(40, 180), (62, 180), (85, 180), (68, 0), (44, 0), (22, 0), (8, 0)]]
    studs = [put(at(cone(0.02, 0, 0.04, 0.004, 6, 1), (0, 0, 0.012)), pole(on_dome(lat, lon)[1], on_dome(lat, lon)[0])) for lon in (62, 100, 138, -62, -100, -138) for lat in (30,)]
    return [H("helmet", "helmet", "#7B4FE0", dome()), H("helmet_strip", "helmet_mohawk_strip", "#B8C4D2", join(tube(ridge, 0.05, 8, (1, 0.35), up=(0, 0.35, 1)), *studs)),
            mv(H("helmet_spikes", "helmet", "#7B4FE0", jn(*hair)), C), mv(H("helmet_tips", "helmet_mohawk_tip", "#FF6FB5", jn(*tips)), C)]

def _():
    spikes = []
    for lat, lon, h, r in [(54, 180, 0.13, 0.048), (80, 180, 0.2, 0.058), (70, 0, 0.215, 0.062), (43, 0, 0.18, 0.058), (18, 0, 0.13, 0.05)]:
        p, n = on_dome(lat, lon, -0.02)
        d = (n + Vector((0, 0.28, 0))).normalized()
        spikes.append(put(at(cone(r, 0, h, 0.014, 10), (0, 0, h / 2)), pole(d, p)))
    ridge = [on_dome(*q, 0.004)[0] for q in [(40, 180), (62, 180), (85, 180), (68, 0), (44, 0), (22, 0), (8, 0)]]
    return [H("helmet", "helmet", "#7B4FE0", dome()), H("helmet_strip", "helmet_mohawk_strip", "#B8C4D2", tube(ridge, 0.062, 8, (1, 0.35), up=(0, 0.35, 1))),
            H("helmet_spikes", "helmet", "#7B4FE0", join(*spikes))]

@item("helmet", "tricorn")
def _():
    A0 = -PI / 2; C = Chains()
    def edge(a):
        c = (1 + math.cos(3 * (a - A0))) / 2
        return c, 0.19 + 0.12 * c ** 1.6, 0.012 + 0.13 * (1 - c) ** 1.1
    def brim(u, v):
        a = TAU * u; c, R, Z = edge(a); r = 0.14 + (R - 0.14) * v
        return (r * math.cos(a), r * math.sin(a), Z * v ** 1.25)
    T = dict(loc=(0, 0.02, 1.618), rot=(-11, 0, 0))
    rim = [(edge(TAU * i / 36)[1] * math.cos(TAU * i / 36), edge(TAU * i / 36)[1] * math.sin(TAU * i / 36), edge(TAU * i / 36)[2]) for i in range(36)]
    # A big plume from the side of the hat, over the back.
    P = [(-0.15, -0.02, 1.71, 0.018), (-0.185, 0.04, 1.84, 0.05), (-0.18, 0.15, 1.93, 0.074), (-0.15, 0.28, 1.93, 0.078), (-0.12, 0.39, 1.85, 0.066), (-0.1, 0.45, 1.74, 0.02)]
    q = curve(P, 15); q = [(*p[:3], p[3] * (1.14 if i % 2 else 0.86)) for i, p in enumerate(q)]
    plume = tube([p[:3] for p in q], [p[3] for p in q], 8, (1, 0.34), (1, 0, 0.2), cap=2); quill = tube([p[:3] for p in curve(P, 9)], 0.011, 5, up=(1, 0, 0), cap=1)
    quill = at(quill, (-0.026, 0, 0)); J = joints(P, 4); soft = dict(stiff=12, drag=2.6, wind=0.8, heavy=0.4, limit=26)
    rose = join(at(sphere(0.034, 10, 6), (-0.172, -0.03, 1.69)))
    return [H("helmet", "helmet", "#14213D", at(sphere(0.164, 18, 9), (0, 0.022, 1.622), (-14, 0, 0), (1, 1.02, 0.84))),
            H("helmet_brim", "helmet", "#14213D", at(sheet(brim, 36, 3, 0.022, True), **T)),
            H("helmet_trim", "helmet_tricorn_trim", GOLD, join(at(tube(rim, 0.018, 6, closed=True), **T), rose)),
            mv(H("helmet_plume", "helmet_tricorn_plume", RED, C.soft(plume, J, **soft)), C), mv(H("helmet_quill", "helmet_tricorn_quill", WHITE, C.same(quill)), C)]

def _():
    A0 = -PI / 2
    def edge(a):
        c = (1 + math.cos(3 * (a - A0))) / 2
        return c, 0.176 + 0.1 * c ** 1.6, 0.012 + 0.112 * (1 - c) ** 1.1
    def brim(u, v):
        a = TAU * u; c, R, Z = edge(a); r = 0.14 + (R - 0.14) * v
        return (r * math.cos(a), r * math.sin(a), Z * v ** 1.25)
    T = dict(loc=(0, 0.02, 1.618), rot=(-11, 0, 0))
    rim = [(edge(TAU * i / 36)[1] * math.cos(TAU * i / 36), edge(TAU * i / 36)[1] * math.sin(TAU * i / 36), edge(TAU * i / 36)[2]) for i in range(36)]
    return [H("helmet", "helmet", "#14213D", at(sphere(0.164, 18, 9), (0, 0.022, 1.622), (-14, 0, 0), (1, 1.02, 0.84))),
            H("helmet_brim", "helmet", "#14213D", at(sheet(brim, 36, 3, 0.022, True), **T)),
            H("helmet_trim", "helmet_tricorn_trim", GOLD, at(tube(rim, 0.016, 6, closed=True), **T))]

@item("helmet", "chef")
def _():
    C = Chains()
    def pleat(v):
        a = math.atan2(v.y, v.x); k = 1 + 0.085 * math.cos(7 * a) * min(1, math.hypot(v.x, v.y) / 0.12)
        return (v.x * k, v.y * k, v.z)
    top = lathe([(0, -0.2), (0.1, -0.2), (0.128, -0.18), (0.135, -0.11), (0.165, -0.055), (0.205, 0.0), (0.222, 0.06), (0.195, 0.12), (0.13, 0.155), (0.055, 0.165), (0, 0.162)], 42)
    return [H("helmet", "helmet", WHITE, at(cone(0.15, 0.142, 0.15, 0.02, 20), (0, 0.022, 1.662), (-11, 0, 0))),
            mv(H("helmet_puff", "helmet", WHITE, C.soft(at(warp(top, pleat), (0, 0.06, 1.9), (-11, 4, 0)), [(0, 0.03, 1.73), (0, 0.048, 1.82), (0, 0.065, 1.93)], stiff=19, drag=1.9, wind=0.9, heavy=1, limit=15)), C),
            H("helmet_trim", "helmet_chef_trim", RED, at(torus(0.15, 0.018, 24, 6, 1.5), (0, 0.014, 1.612), (-13, 0, 0)))]

def _():
    def pleat(v):
        a = math.atan2(v.y, v.x); k = 1 + 0.075 * math.cos(7 * a) * min(1, math.hypot(v.x, v.y) / 0.12)
        return (v.x * k, v.y * k, v.z)
    top = lathe([(0, -0.07), (0.11, -0.072), (0.165, -0.045), (0.198, 0.01), (0.185, 0.066), (0.125, 0.1), (0.055, 0.11), (0, 0.108)], 42)
    return [H("helmet", "helmet", WHITE, at(cone(0.15, 0.142, 0.17, 0.02, 20), (0, 0.022, 1.672), (-11, 0, 0))),
            H("helmet_puff", "helmet", WHITE, at(warp(top, pleat), (0, 0.045, 1.815), (-11, 4, 0))),
            H("helmet_trim", "helmet_chef_trim", RED, at(torus(0.15, 0.015, 24, 6, 1.3), (0, 0.014, 1.606), (-13, 0, 0)))]

@item("helmet", "unicorn")
def _():
    C = Chains(); prof = [(0, 0)]
    for k in range(7): r = 0.054 * (1 - k / 7.6); prof += [(r, 0.04 * k + 0.004), (r * 1.04, 0.04 * k + 0.02), (r * 0.82, 0.04 * k + 0.036)]
    horn = lathe(prof + [(0, 0.315)], 12); p, n = on_dome(62, 180, -0.014)
    cols = {0: [], 1: [], 2: []}
    for i, (lat, lon, L, side, r) in enumerate([(88, 0, 0.36, 0.10, 0.05), (72, 0, 0.42, -0.09, 0.056), (56, 0, 0.44, 0.07, 0.058), (40, 0, 0.42, -0.06, 0.056), (24, 0, 0.36, 0.05, 0.05), (8, 0, 0.3, -0.03, 0.044)]):
        b, m = on_dome(lat, lon, -0.02); x = side
        P = [(*b, r * 0.8), (b.x + x * 0.55, b.y + L * 0.28, b.z + 0.055 * (1 - i / 7), r * 1.1), (b.x + x * 0.95, b.y + L * 0.5, b.z - L * 0.16, r), (b.x + x * 0.8, b.y + L * 0.62, b.z - L * 0.48, r * 0.8), (b.x + x * 1.2, b.y + L * 0.78, b.z - L * 0.75, r * 0.1)]
        cols[i % 3].append(C.soft(strand(P, 10, 8, (1, 0.62), (1, 0, 0.1)), joints(P, 3), i=i, side=1 if x > 0 else -1, stiff=5, drag=2.6, wind=0.85, heavy=0.7, out=(0, 1, 0.2), over=0.1))
    fl, fn = on_dome(80, 180, -0.01); P = [(*fl, 0.034), (0.05, fl.y - 0.06, fl.z + 0.03, 0.042), (0.1, fl.y - 0.09, fl.z - 0.02, 0.032), (0.13, fl.y - 0.08, fl.z - 0.07, 0.006)]
    cols[1].append(C.soft(strand(P, 8, 7, (1, 0.6), (0, 1, 0.4)), joints(P, 2), i=7, stiff=9, drag=2.4, wind=0.4, heavy=0.4, limit=40))
    ear = at(cone(0.05, 0, 0.15, 0.012, 10), (0.1, 0.035, 1.765), (6, 22, 0), (1, 0.55, 1)); inner = at(cone(0.03, 0, 0.1, 0.008, 8), (0.1, 0.017, 1.757), (6, 22, 0), (1, 0.5, 1))
    return [H("helmet", "helmet", WHITE, dome()), H("helmet_horn", "helmet_unicorn_horn", GOLD, put(horn, pole((0, -0.5, 1), p))),
            H("helmet_ear_L", "helmet", WHITE, ear), H("helmet_earpink_L", "helmet_unicorn_mane2", "#FF8FC7", inner),
            *[mv(H(f"helmet_mane{k}", f"helmet_unicorn_mane{'' if k == 0 else k + 1}", h, jn(*cols[k])), C) for k, h in ((0, "#B79BFF"), (1, "#FF8FC7"), (2, "#6FDDE8"))]]

def _():
    horn = lathe([(0, 0), (0.046, 0), (0.048, 0.022), (0.037, 0.04), (0.041, 0.062), (0.03, 0.082), (0.034, 0.104), (0.022, 0.126), (0.025, 0.146), (0.012, 0.172), (0, 0.212)], 10)
    p, n = on_dome(62, 180, -0.012)
    mane = [(84, 180, 0.015, 0.036, 0), (80, 0, 0.04, 0.056, 0.012), (58, 0, 0.026, 0.05, -0.014), (38, 0, 0.044, 0.066, 0.016), (17, 0, 0.034, 0.056, -0.014), (3, 0, 0.056, 0.052, 0.012)]
    mane = [(on_dome(la, lo, li)[0] + Vector((x, 0, 0)), r) for la, lo, li, r, x in mane] + [(Vector((0.004, 0.285, 1.515)), 0.03)]
    mane = curve([(*p, r) for p, r in mane], 16)
    ear = at(cone(0.042, 0, 0.115, 0.012, 10), (0.098, 0.035, 1.75), (6, 20, 0), (1, 0.55, 1))
    return [H("helmet", "helmet", WHITE, dome()), H("helmet_horn", "helmet_unicorn_horn", GOLD, put(horn, pole((0, -0.42, 1), p))),
            H("helmet_ear_L", "helmet", WHITE, ear),
            H("helmet_mane", "helmet_unicorn_mane", "#B79BFF", tube([q[:3] for q in mane], [q[3] for q in mane], 10, up=(1, 0, 0)))]

@item("helmet", "teapot")
def _():
    T = (-8, 0, 0); C = Chains()
    spout = curve([(0.13, 0.03, 1.635, 0.06), (0.225, 0.03, 1.665, 0.046), (0.275, 0.03, 1.745, 0.034), (0.335, 0.03, 1.805, 0.036)], 9)
    handle = [(-0.15 - 0.115 * math.sin(a), 0.03, 1.69 + 0.085 * math.cos(a)) for a in [PI * k / 9 for k in range(10)]]
    lid = C.chain(at(sphere(0.1, 18, 7), (0, 0.04, 1.8), T, (1, 1, 0.42)), "bob", [(0, 0.04, 1.79), (0, 0.04, 1.86)]); knob = C.same(at(sphere(0.036, 12, 7), (0, 0.048, 1.862)))
    P = [(0.335, 0.03, 1.825), (0.36, 0.04, 1.9), (0.335, 0.06, 1.975), (0.365, 0.08, 2.05), (0.34, 0.1, 2.12)]
    puffs = [at(sphere(r, 9, 6), p) for p, r in (((0.34, 0.032, 1.85), 0.024), ((0.358, 0.045, 1.905), 0.034), ((0.34, 0.06, 1.97), 0.041), ((0.36, 0.08, 2.04), 0.036), ((0.342, 0.1, 2.105), 0.024))]
    steam = C.soft(join(*puffs), P, i=3, stiff=3.2, drag=3, wind=0.5, heavy=-0.8)
    dots = [put(at(sphere(0.024, 9, 5), scale=(1, 1, 0.35)), pole(Vector((math.cos(a), math.sin(a), 0.16)), (0.181 * math.cos(a), 0.025 + 0.181 * math.sin(a), 1.69))) for a in [TAU * (k + 0.5) / 10 for k in range(10)] if abs(math.cos(a)) < 0.9]
    return [H("helmet", "helmet", "#1E8FFF", at(sphere(0.18, 22, 10), (0, 0.025, 1.668), T, (1, 1, 0.8))), mv(H("helmet_lid", "helmet", "#1E8FFF", lid), C),
            H("helmet_spout", "helmet", "#1E8FFF", tube([p[:3] for p in spout], [p[3] for p in spout], 10, up=(0, 1, 0))), H("helmet_handle", "helmet_teapot_gold", GOLD, tube(handle, 0.027, 8, up=(0, 1, 0))),
            H("helmet_rim", "helmet_teapot_gold", GOLD, at(torus(0.103, 0.016, 22, 6), (0, 0.038, 1.793), T)), mv(H("helmet_knob", "helmet_teapot_gold", GOLD, knob), C),
            H("helmet_dots", "helmet_teapot_steam", WHITE, join(*dots)), mv(H("helmet_steam", "helmet_teapot_steam", WHITE, steam), C)]

def _():
    T = (-8, 0, 0)
    spout = curve([(0.13, 0.03, 1.635, 0.056), (0.215, 0.03, 1.665, 0.043), (0.262, 0.03, 1.735, 0.033), (0.315, 0.03, 1.79, 0.034)], 8)
    handle = [(-0.15 - 0.102 * math.sin(a), 0.03, 1.69 + 0.075 * math.cos(a)) for a in [PI * k / 9 for k in range(10)]]
    return [H("helmet", "helmet", "#1E8FFF", at(sphere(0.18, 22, 10), (0, 0.025, 1.668), T, (1, 1, 0.8))),
            H("helmet_lid", "helmet", "#1E8FFF", at(sphere(0.1, 18, 7), (0, 0.04, 1.8), T, (1, 1, 0.42))),
            H("helmet_spout", "helmet", "#1E8FFF", tube([p[:3] for p in spout], [p[3] for p in spout], 10, up=(0, 1, 0))),
            H("helmet_handle", "helmet", "#1E8FFF", tube(handle, 0.027, 8, up=(0, 1, 0))),
            H("helmet_rim", "helmet_teapot_gold", GOLD, at(torus(0.103, 0.016, 22, 6), (0, 0.038, 1.793), T)),
            H("helmet_knob", "helmet_teapot_gold", GOLD, at(sphere(0.036, 12, 7), (0, 0.048, 1.862)))]

@item("helmet", "archmage")
def _():
    ch = Chains()
    P = [(0, 0.0, 1.612, 0.168), (0, 0.012, 1.645, 0.163), (0, 0.032, 1.73, 0.135), (0, 0.05, 1.84, 0.104), (0, 0.085, 1.95, 0.08), (0, 0.15, 2.03, 0.058), (0, 0.24, 2.05, 0.04), (0, 0.31, 2.0, 0.018)]
    hat = curve(P, 16)
    def brim(u, v):
        a = TAU * u; r = 0.13 + 0.15 * v
        return (r * math.cos(a), r * math.sin(a), -0.04 * v * v + 0.022 * v * math.sin(2 * a + 1) + 0.035 * v * max(0, -math.sin(a)))
    s1 = at(star(0.056, 0.48, 5, 0.018), (0.012, 0.17, 1.8), (-16, 0, 180)); s2 = at(star(0.038, 0.48, 5, 0.015), (-0.05, 0.134, 1.9), (-20, 0, 155))
    C = Vector((0, 0.06, 1.87)); R = Euler([math.radians(a) for a in (14, -14, 0)]).to_matrix(); axis = R @ Vector((0, 0, 1))
    orbs = [at(sphere(r, 10, 6), C + R @ Vector((0.235 * math.cos(a), 0.235 * math.sin(a), 0))) for a, r in [(0.6, 0.042), (2.5, 0.03), (4.6, 0.036)]]
    cone_ = warp(tube([p[:3] for p in hat], [p[3] for p in hat], 16, up=(1, 0, 0), cap=2), lambda v: (v.x, v.y, max(v.z, 1.6 + 0.12 * v.y)))
    J = [(0, 0.032, 1.73), (0, 0.06, 1.87), (0, 0.11, 1.985), (0, 0.2, 2.05), (0, 0.31, 2.0)]; soft = dict(stiff=15, drag=2, wind=0.7, heavy=0.6, limit=19)
    felt = ch.soft(cone_, J, **soft); tip = ch.same(at(star(0.085, 0.5, 5, 0.03), (0, 0.325, 1.955))); deco = ch.same(join(s1, s2))
    spin = ch.chain(join(at(torus(0.235, 0.012, 28, 6), C, (14, -14, 0)), *orbs), "spin", [C, C + axis * 0.1], axis=axis, rate=0.35)
    return [mv(H("helmet", "helmet", "#7B4FE0", felt), ch), H("helmet_brim", "helmet", "#7B4FE0", at(sheet(brim, 28, 3, 0.022, True), (0, 0.02, 1.662), (-9, 0, 0))),
            H("helmet_band", "helmet_archmage_gold", GOLD, at(torus(0.146, 0.023, 24, 6, 1.4), (0, 0.027, 1.69), (-9, 0, 0))),
            mv(H("helmet_stars", "helmet_archmage_ice", ICE, jn(tip, deco)), ch), mv(H("helmet_orbit", "helmet_archmage_ice", ICE, spin), ch)]

def _():
    hat = curve([(0, 0.0, 1.612, 0.168), (0, 0.012, 1.645, 0.163), (0, 0.032, 1.72, 0.132), (0, 0.052, 1.81, 0.1), (0, 0.092, 1.9, 0.075), (0, 0.155, 1.962, 0.054), (0, 0.228, 1.965, 0.036), (0, 0.282, 1.918, 0.018)], 14)
    def brim(u, v):
        a = TAU * u; r = 0.13 + 0.12 * v
        return (r * math.cos(a), r * math.sin(a), -0.04 * v * v + 0.016 * v * math.sin(2 * a + 1) + 0.03 * v * max(0, -math.sin(a)))
    s1 = at(star(0.05, 0.48, 5, 0.018), (0.012, 0.168, 1.785), (-16, 0, 180)); s2 = at(star(0.034, 0.48, 5, 0.015), (-0.052, 0.126, 1.86), (-25, 0, 155))
    orbit = (14, -14, 0); C = Vector((0, 0.06, 1.83)); R = Euler([math.radians(a) for a in orbit]).to_matrix()
    orbs = [at(sphere(r, 10, 6), C + R @ Vector((0.212 * math.cos(a), 0.212 * math.sin(a), 0))) for a, r in [(0.6, 0.036), (2.5, 0.028), (4.6, 0.032)]]
    return [H("helmet", "helmet", "#7B4FE0", warp(tube([p[:3] for p in hat], [p[3] for p in hat], 16, up=(1, 0, 0), cap=2), lambda v: (v.x, v.y, max(v.z, 1.6 + 0.12 * v.y)))),
            H("helmet_brim", "helmet", "#7B4FE0", at(sheet(brim, 28, 3, 0.022, True), (0, 0.02, 1.662), (-9, 0, 0))),
            H("helmet_band", "helmet_archmage_gold", GOLD, at(torus(0.145, 0.021, 24, 6, 1.4), (0, 0.027, 1.69), (-9, 0, 0))),
            H("helmet_tipstar", "helmet_archmage_ice", ICE, at(star(0.078, 0.5, 5, 0.03), (0, 0.292, 1.872))),
            H("helmet_stars", "helmet_archmage_ice", ICE, join(s1, s2)),
            H("helmet_orbit", "helmet_archmage_ice", ICE, join(at(torus(0.212, 0.012, 28, 6), C, orbit), *orbs))]

@item("helmet", "beanie")
def _():
    C = Chains(); c = "#FFC21A"
    def rib(v): a = math.atan2(v.y - 0.02, v.x); k = 1 + 0.028 * math.cos(16 * a) * (1 - max(0, (v.z - 1.72) / 0.08)) * min(1, max(0, (v.z - 1.635) / 0.02)); return (v.x * k, 0.02 + (v.y - 0.02) * k, v.z)
    cap = warp(at(sphere(0.164, 32, 10), (0, 0.02, 1.605), (TILT, 0, 0), (1, 1.04, 0.95)), rib)
    roll = warp(at(torus(0.153, 0.03, 32, 8, 1.5), (0, 0.016, 1.655), (-12, 0, 0)), rib)
    fluff = lambda v: v * (1 + 0.1 * math.sin(9 * v.x / 0.08 + 1) * math.cos(8 * v.y / 0.08) + 0.06 * math.sin(11 * v.z / 0.08))
    pom = at(warp(sphere(0.085, 16, 10), fluff), (0, 0.085, 1.845))
    return [H("helmet", "helmet", c, cap), H("helmet_roll", "helmet_beanie_roll", WHITE, roll),
            mv(H("helmet_pompom", "helmet_beanie_pompom", WHITE, C.soft(pom, [(0, 0.06, 1.74), (0, 0.085, 1.85)], stiff=13, drag=2.2, wind=0.8, heavy=1.6, limit=48)), C)]

@item("helmet", "viking")
def _():
    C = Chains(); IVORY = "#F3EBDD"
    horn = strand([(0.13, 0.03, 1.69, 0.062), (0.225, 0.025, 1.7, 0.06), (0.3, 0.015, 1.775, 0.05), (0.325, -0.005, 1.885, 0.034), (0.285, -0.03, 1.985, 0.006)], 11, 10, up=(0, 1, 0))
    cuff = put(torus(0.06, 0.02, 14, 6, 1.3), pole((1, 0, 0.1), (0.175, 0.028, 1.694)))
    ridge = tube([on_dome(*q, 0.006)[0] for q in [(16, 180), (38, 180), (62, 180), (88, 180), (66, 0), (46, 0), (32, 0)]], 0.03, 8, (1, 0.5), up=(0, 0.35, 1))
    fur = warp(at(torus(0.156, 0.034, 30, 8, 1.15), (0, 0.016, 1.648), (-13, 0, 0)), lambda v: (v.x * (1 + 0.045 * math.cos(11 * math.atan2(v.y, v.x))), v.y * (1 + 0.045 * math.cos(11 * math.atan2(v.y, v.x))), v.z + 0.01 * math.sin(13 * math.atan2(v.y, v.x))))
    P = [(0.146, -0.03, 1.53, 0.036), (0.166, -0.085, 1.45, 0.04), (0.176, -0.14, 1.36, 0.038), (0.176, -0.17, 1.27, 0.034), (0.172, -0.18, 1.19, 0.026)]
    q = curve(P, 7); J = joints(P, 4)
    beads = join(*[at(sphere(r * 1.06, 9, 6), (x + 0.008 * (-1) ** i, y, z), (14, 0, 0), (1.12, 1, 0.96)) for i, (x, y, z, r) in enumerate(q)]); tuft = at(cone(0.036, 0.01, 0.08, 0.008, 8, 1), (0.171, -0.184, 1.115), (180, 0, 0))
    ring_ = at(torus(0.027, 0.014, 12, 6, 1.4), (0.171, -0.182, 1.16)); first = len(C.list)
    plait = C.soft(join(beads, tuft), J, side=1, stiff=4.5, drag=2.4, wind=0.6, heavy=1.1, out=(1, -0.6, 0)); band = C.same(ring_); R = C.flip([plait, band], first)
    studs = join(*[at(sphere(0.017, 8, 5), on_dome(lat, lon, 0.004)[0]) for lat, lon in ((48, 120), (48, -120))])
    return [H("helmet", "helmet", "#B8C4D2", dome()), H("helmet_horn_L", "helmet_viking_horn", IVORY, horn), H("helmet_metal", "helmet_viking_gold", GOLD, join(ridge, studs, cuff, mirror(cuff))), H("helmet_fur", "helmet_viking_fur", "#8A5A3B", fur),
            mv(H("helmet_plaits", "helmet_viking_plait", "#F08A2C", jn(plait, R[0])), C), mv(H("helmet_rings", "helmet_viking_gold", GOLD, jn(band, R[1])), C)]

# ================= GOGGLES (neck). Eye height z 1.555; every one keeps the classic strap. =================
def strap(): return H("goggles_strap", "goggles_strap", "#14203D", existing("goggles.ski.goggles_strap"))
def face(g, R=0.15, squash=1.0):
    """Wrap a plate modelled flat (x, depth y, z around 0) round the front of the face at eye height."""
    def f(v):
        a = v.x / R; r = R - v.y
        return (r * math.sin(a), -r * math.cos(a) * squash, 1.555 + v.z)
    return warp(g, f)

@item("goggles", "bugeye")
def _():
    c = Vector((0.076, -0.125, 1.56)); d = Vector((0.42, -1, 0.06)).normalized()
    M = pole(d, c)
    return [H("goggles_lens_L", "goggles_lens", "#18B25E", put(at(sphere(0.08, 16, 9), scale=(1, 1, 0.92)), M)),
            H("goggles_rim_L", "goggles_bugeye_rim", NAVY, put(torus(0.077, 0.015, 20, 6), M)),
            H("goggles_glint_L", "goggles_bugeye_glint", WHITE, at(sphere(0.02, 8, 5), c + Vector((0.004, -0.06, 0.048)), (35, 0, 0), (1, 0.45, 1))), strap()]

def heart(w, n=22):
    o = []
    for i in range(n):
        t = TAU * i / n
        o.append((16 * math.sin(t) ** 3, 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)))
    return [(x * w / 32, (z + 2) * w / 32) for x, z in o]

@item("goggles", "hearts")
def _():
    big, small = heart(0.142), heart(0.112)
    sh = lambda o, dx, dz: [(x + dx, z + dz) for x, z in o]
    c = (0.076, -0.004)
    return [H("goggles_lens_L", "goggles_lens", RED, face(puff(sh(small, *c), 0.046, 0.0, centre=c, soft=0.8), 0.166)),
            H("goggles_rim_L", "goggles_hearts_rim", WHITE, face(puff(sh(big, *c), 0.024, 0.02, 0.9, centre=c), 0.166)),
            H("goggles_bridge", "goggles_hearts_rim", WHITE, face(at(pill(0.012, 0.06, 8, 2), (0, -0.01, 0.012), (0, 90, 0)))), strap()]

@item("goggles", "cateye")
def _():
    out = [(0.016, 0.006), (0.03, 0.026), (0.062, 0.036), (0.098, 0.04), (0.128, 0.052), (0.168, 0.088), (0.158, 0.04), (0.14, 0.0), (0.112, -0.034), (0.074, -0.046), (0.038, -0.036), (0.02, -0.016)]
    P = [p[:2] for p in curve([(x, z) for x, z in out] + [out[0]], 25)][:-1]
    c = (0.08, 0.0); inn = [(c[0] + (x - c[0]) * 0.83, c[1] + (z - c[1]) * 0.78) for x, z in P]
    return [H("goggles_lens_L", "goggles_lens", "#B04FE0", face(puff(inn, 0.042, 0.0, centre=c), 0.168)),
            H("goggles_rim_L", "goggles_cateye_rim", "#FF6FB5", face(puff(P, 0.024, 0.02, 0.92, centre=c), 0.168)),
            H("goggles_bridge", "goggles_cateye_rim", "#FF6FB5", face(at(pill(0.014, 0.06, 8, 2), (0, -0.01, 0.008), (0, 90, 0)))), strap()]

@item("goggles", "snorkel")
def _():
    n = 24; C = Chains()
    oval = lambda w, h, k: [(w * math.copysign(abs(math.cos(TAU * i / n)) ** k, math.cos(TAU * i / n)), h * math.copysign(abs(math.sin(TAU * i / n)) ** k, math.sin(TAU * i / n))) for i in range(n)]
    path = curve([(0.015, -0.178, 1.452), (0.085, -0.172, 1.428), (0.165, -0.125, 1.43), (0.238, -0.09, 1.49), (0.276, -0.08, 1.6), (0.296, -0.07, 1.72), (0.3, -0.045, 1.83), (0.284, -0.005, 1.885)], 16)
    return [H("goggles_lens", "goggles_lens", "#1E8FFF", face(puff(oval(0.137, 0.062, 0.75), 0.05, 0.0))),
            H("goggles_rim", "goggles_snorkel_rim", "#2B2F3D", face(puff(oval(0.163, 0.084, 0.7), 0.024, 0.012, 0.92))),
            mv(H("goggles_tube", "goggles_lens", "#1E8FFF", C.soft(tube(path, 0.027, 10, up=(0, 1, 0.2)), [(0.262, -0.083, 1.55), (0.29, -0.073, 1.69), (0.29, -0.02, 1.87)], side=1, stiff=19, drag=1.5, wind=0.7, limit=16)), C),
            mv(H("goggles_tip", "goggles_snorkel_tip", "#FF8A1F", C.same(tube(path[-3:], 0.036, 10, up=(0, 1, 0.2)))), C), strap()]

# The three older goggles, rebuilt: their first models were whole rings pushed through each other.
CYAN = "#12A9DC"
def ring(outline, k=20):
    P = [p[:2] for p in curve(list(outline) + [outline[0]], k + 1)][:-1]
    return P
def grow(P, d):
    """Offset a smooth closed outline outwards by d metres (inwards if negative)."""
    n = len(P); area = sum(P[i][0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * P[i][1] for i in range(n)); sg = 1 if area > 0 else -1; out = []
    for i in range(n):
        (ax, az), (bx, bz) = P[i - 1], P[(i + 1) % n]; tx, tz = bx - ax, bz - az; L = math.hypot(tx, tz) or 1
        out.append((P[i][0] + sg * tz / L * d, P[i][1] - sg * tx / L * d))
    return out

@item("goggles", "round")
def _():
    c = (0.076, 0.0); circ = lambda r: [(c[0] + r * math.cos(TAU * i / 20), c[1] + r * math.sin(TAU * i / 20)) for i in range(20)]
    return [H("goggles_lens_L", "goggles_lens", "#14203D", face(puff(circ(0.05), 0.046, 0.0, centre=c), 0.16)),
            H("goggles_rim_L", "goggles_round_rim", CYAN, face(puff(circ(0.07), 0.028, 0.02, 0.9, centre=c), 0.16)),
            H("goggles_bridge", "goggles_round_rim", CYAN, face(at(pill(0.015, 0.05, 8, 2), (0, -0.012, 0.012), (0, 90, 0)), 0.16)), strap()]

@item("goggles", "visor")
def _():
    P = ring([(0.0, 0.05), (0.08, 0.049), (0.14, 0.04), (0.156, 0.008), (0.142, -0.03), (0.098, -0.072), (0.045, -0.092), (0.0, -0.095), (-0.045, -0.092), (-0.098, -0.072), (-0.142, -0.03), (-0.156, 0.008), (-0.14, 0.04), (-0.08, 0.049)], 28)
    return [H("goggles_lens", "goggles_lens", CYAN, face(puff(P, 0.046, 0.0, centre=(0, -0.01)))),
            H("goggles_rim", "goggles_visor_rim", "#14203D", face(puff(grow(P, 0.016), 0.024, 0.014, 0.92, centre=(0, -0.01)))), strap()]

@item("goggles", "wrap")
def _():
    P = ring([(0.0, 0.02), (0.07, 0.028), (0.13, 0.036), (0.172, 0.04), (0.168, 0.014), (0.135, -0.024), (0.085, -0.046), (0.038, -0.038), (0.0, -0.018), (-0.038, -0.038), (-0.085, -0.046), (-0.135, -0.024), (-0.168, 0.014), (-0.172, 0.04), (-0.13, 0.036), (-0.07, 0.028)], 32)
    return [H("goggles_lens", "goggles_lens", "#14203D", face(puff(P, 0.04, 0.0), 0.164)),
            H("goggles_rim", "goggles_wrap_rim", CYAN, face(puff(grow(P, 0.018), 0.026, 0.022, 0.9), 0.164)), strap()]

# ================= JACKETS (pelvis, shoulders, elbows). =================
B = lambda piece, mat, col, g: (piece, "pelvis", mat, col, g)
def arm_at(g, d, rot=0):
    """Place g (axis +Z) on the left arm line, d metres below the shoulder (0.24 = elbow, 0.49 = wrist)."""
    a = math.radians(10.3); return at(g, (0.2 + d * math.sin(a), 0, 1.31 - d * math.cos(a)), (0, -10.3, rot))
def sleeves(col, r1=0.066, r2=0.058):
    return [("sleeve_upper_L", "shoulder_L", "jacket", col, arm_at(pill(r1, 0.3, 14, 3), 0.1)),
            ("sleeve_lower_L", "elbow_L", "jacket", col, arm_at(pill(r2, 0.27, 14, 3), 0.34))]
def bulges(zs, rs, dip, n=4, end=0.5):
    """Lathe profile of stacked puffs: zs = seam heights (n+1), rs = puff radii (n)."""
    pr = [(0, zs[0]), (rs[0] * end, zs[0] + 0.004)]
    for k, r in enumerate(rs):
        a, b = zs[k], zs[k + 1]
        for i in range(1 if k == 0 else 0, n + 1 if k == len(rs) - 1 else n):
            t = i / n; pr.append((r - dip + dip * math.sin(PI * t) ** 0.7 if 0 < t < 1 else r - dip, a + (b - a) * t))
    return pr + [(rs[-1] * end, zs[-1] + 0.002), (0, zs[-1] + 0.004)]
def trunk(col, r=0.19, sx=1.05, sy=0.8): return B("jacket_body", "jacket", col, at(pill(r, 0.62, 20, 5), (0, 0, 1.11), (0, 0, 0), (sx, sy, 1)))
def chest(g, lift=0.0, r=0.19, sx=1.05, sy=0.8):
    """Wrap a plate (x, depth, z in world height) onto the front of the classic body."""
    def f(v):
        dz = max(0, abs(v.z - 1.11) - 0.12); rr = math.sqrt(max(1e-4, r * r - dz * dz))
        return (v.x, -sy * math.sqrt(max(1e-4, rr * rr - min(rr * 0.98, abs(v.x) / sx) ** 2)) - lift + v.y, v.z)
    return warp(g, f)
def skirt(z0, z1, r0, r1, span, ripple=0.012, waves=5, hem=None, sy=0.84):
    """Coat tails round the back, open at the front so the thighs can come up. span = degrees each side."""
    def f(u, v):
        a = (u - 0.5) * 2 * math.radians(span); r = r0 + (r1 - r0) * v + ripple * v * math.cos(waves * a)
        return (r * math.sin(a), sy * r * math.cos(a), z0 + (z1 - z0) * v + (hem(u) * v if hem else 0))
    return f
def edge(f, n=24, up=0.0, m=4):
    """Path along a sheet's bottom edge, climbing both front edges up to v = up."""
    L = [f(0, up + (1 - up) * i / m) for i in range(m)]; R = [f(1, 1 - (1 - up) * (i + 1) / m) for i in range(m)]
    return L + [f(i / n, 1) for i in range(n + 1)] + R
def cape(top, bottom, w0, w1, y0, bow, folds=4, ripple=0.045, curl=0.10, deep=1):
    """A cape off the shoulders: bows out, folds deepen towards the hem, and wraps round the shoulders a little."""
    def f(u, v):
        s = 2 * u - 1; w = w0 + (w1 - w0) * v ** 0.8
        return (s * w, y0 + bow * v ** 1.3 - curl * s * s * (1 - 0.45 * v) + ripple * v ** deep * math.cos(folds * PI * s), top + (bottom - top) * v - 0.02 * s * s * (1 - v))
    return f

@item("jacket", "quilt")
def _():
    g = "#18B25E"; body = at(lathe(bulges([0.8, 0.965, 1.125, 1.28, 1.42], [0.218, 0.234, 0.228, 0.19], 0.052), 20), scale=(1.04, 0.86, 1))
    up = lathe(bulges([-0.15, -0.045, 0.06, 0.15], [0.078, 0.082, 0.078], 0.015, 3), 12); lo = lathe(bulges([-0.125, -0.035, 0.05, 0.135], [0.07, 0.074, 0.07], 0.014, 3), 12)
    return [B("jacket_body", "jacket", g, body), B("jacket_body_collar", "jacket", g, at(torus(0.085, 0.042, 18, 7), (0, 0.006, 1.415), (-6, 0, 0))),
            ("sleeve_upper_L", "shoulder_L", "jacket", g, arm_at(up, 0.1)), ("sleeve_lower_L", "elbow_L", "jacket", g, arm_at(lo, 0.34))]

@item("jacket", "hoodie")
def _():
    c, w = "#E0600A", WHITE
    hood = [(-0.115, -0.03), (-0.15, 0.035), (-0.12, 0.09), (0, 0.105), (0.12, 0.09), (0.15, 0.035), (0.115, -0.03), (0.06, -0.1), (0, -0.14), (-0.06, -0.1)]
    hood = [p[:2] for p in curve(hood + [hood[0]], 23)][:-1]
    roll = curve([(0.07, -0.135, 1.36, 0.03), (0.135, -0.05, 1.39, 0.042), (0.135, 0.07, 1.37, 0.044), (0, 0.132, 1.345, 0.042), (-0.135, 0.07, 1.37, 0.044), (-0.135, -0.05, 1.39, 0.042), (-0.07, -0.135, 1.36, 0.03)], 15)
    pocket = [(-0.075, 0.06), (0.075, 0.06), (0.115, -0.02), (0.115, -0.06), (-0.115, -0.06), (-0.115, -0.02)]
    C = Chains(); S = [(0.045, -0.172, 1.335), (0.052, -0.186, 1.26), (0.05, -0.19, 1.185), (0.048, -0.19, 1.11)]
    one = C.soft(join(tube(S, 0.011, 6), at(sphere(0.02, 8, 5), S[-1], (0, 0, 0), (1, 1, 1.4))), S, side=1, stiff=5, drag=2, wind=0.7, heavy=1.2, out=(0, -1, 0)); two = C.flip([one], 0)[0]
    return [trunk(c, 0.195, 1.07, 0.83), B("jacket_body_hem", "jacket_hoodie_rib", w, at(torus(0.168, 0.03, 22, 6, 1.25), (0, 0, 0.862), (0, 0, 0), (1.07, 0.83, 1))),
            B("jacket_body_hood", "jacket", c, at(puff([(x * 0.95, z * 0.95) for x, z in hood], 0.04, 0.042), (0, 0.165, 1.255), (2, 0, 0))),
            B("jacket_body_roll", "jacket", c, tube([p[:3] for p in roll], [p[3] for p in roll], 8)),
            B("jacket_body_pocket", "jacket", c, chest(at(puff(pocket, 0.03, 0.02, 0.88), (0, 0, 1.0)), 0.012)),
            mv(B("jacket_body_strings", "jacket_hoodie_rib", w, jn(one, two)), C), *sleeves(c, 0.07, 0.063),
            ("sleeve_lower_cuff_L", "elbow_L", "jacket_hoodie_rib", w, arm_at(torus(0.048, 0.02, 14, 6, 1.3), 0.435))]

@item("jacket", "tuxedo")
def _():
    c = "#14213D"; C = Chains()
    v = [(0.0, 1.02), (0.035, 1.12), (0.062, 1.24), (0.07, 1.34), (0.045, 1.385), (0, 1.392)]; shirt = v + [(-x, z) for x, z in reversed(v[1:-1])]
    def tail(u, t):
        w = 0.165 * (1 - t) + 0.075 * t
        return (0.006 + 0.03 * t + u * w, 0.146 + 0.1 * t ** 1.3 - 0.05 * u * u * (1 - t) - 0.012 * t * (2 * u - 1) ** 2, 0.98 - 0.6 * t - 0.05 * t * u)
    left = C.cloth(tail, 3, 4, [sheet(tail, 5, 9, 0.026)], out=lambda u: (0.15, 1, 0), stiff=3.4, drag=2.6, wind=1, heavy=0.9, side=1); right = C.flip(left, 0)
    lining = lambda u, t: (tail(u * 0.86 + 0.07, t * 0.95)[0], tail(u * 0.86 + 0.07, t * 0.95)[1] - 0.016, tail(u * 0.86 + 0.07, t * 0.95)[2])
    nl = len(C.list); L2 = C.cloth(tail, 3, 4, [sheet(lining, 4, 8, 0.012)], out=lambda u: (0.15, 1, 0), stiff=3.4, drag=2.6, wind=1, heavy=0.9, side=1); R2 = C.flip(L2, nl)
    bow = at(cone(0.062, 0.014, 0.1, 0.014, 10), (0.054, -0.155, 1.365), (14, -90, 0), (1, 0.6, 1))
    lapel = chest(tube([(0.02, 0, 1.04), (0.07, 0, 1.18), (0.098, 0, 1.3), (0.075, 0, 1.385)], [0.012, 0.028, 0.032, 0.02], 6, (1, 0.5), (0, 1, 0), cap=1), 0.016)
    flower = join(*[chest(at(sphere(0.017, 7, 5), (0.112 + 0.022 * math.cos(a), 0, 1.27 + 0.022 * math.sin(a))), 0.04) for a in [TAU * k / 5 for k in range(5)]])
    return [trunk(c), B("jacket_body_shirt", "jacket_tuxedo_shirt", WHITE, chest(puff(shirt, 0.022, 0.02, 0.9, centre=(0, 1.23)), 0.002)), B("jacket_body_lapel_L", "jacket", c, lapel),
            B("jacket_body_bow_L", "jacket_tuxedo_bow", RED, bow), B("jacket_body_knot", "jacket_tuxedo_bow", RED, join(at(sphere(0.026, 8, 6), (0, -0.16, 1.365)), flower)),
            B("jacket_body_studs", "jacket_tuxedo_stud", NAVY, join(*[chest(at(sphere(0.011, 8, 5), (0, 0, z)), 0.022) for z in (1.29, 1.22, 1.15)])),
            mv(B("jacket_body_tails", "jacket", c, jn(*left, *right)), C), mv(B("jacket_body_lining", "jacket_tuxedo_bow", RED, jn(*L2, *R2)), C),
            B("jacket_body_button_L", "jacket_tuxedo_button", GOLD, at(sphere(0.024, 10, 6), (0.058, 0.162, 0.975), (0, 0, 0), (1, 0.6, 1))),
            ("sleeve_lower_cuff_L", "elbow_L", "jacket_tuxedo_shirt", WHITE, arm_at(torus(0.046, 0.018, 14, 6, 1.4), 0.445)), *sleeves(c)]

def _():
    c = "#14213D"
    v = [(0.0, 1.02), (0.035, 1.12), (0.062, 1.24), (0.07, 1.34), (0.045, 1.385), (0, 1.392)]; shirt = v + [(-x, z) for x, z in reversed(v[1:-1])]
    def tail(u, t):
        w = 0.155 * (1 - t) + 0.05 * t
        return (0.006 + 0.018 * t + u * w, 0.146 + 0.075 * t ** 1.4 - 0.05 * u * u * (1 - t) - 0.012 * t * (2 * u - 1) ** 2, 0.97 - 0.49 * t - 0.03 * t * u)
    bow = at(cone(0.048, 0.012, 0.075, 0.012, 10), (0.042, -0.15, 1.365), (14, -90, 0), (1, 0.6, 1))
    return [trunk(c), B("jacket_body_shirt", "jacket_tuxedo_shirt", WHITE, chest(puff(shirt, 0.022, 0.02, 0.9, centre=(0, 1.23)), 0.002)),
            B("jacket_body_bow_L", "jacket_tuxedo_bow", RED, bow), B("jacket_body_knot", "jacket_tuxedo_bow", RED, at(sphere(0.022, 8, 6), (0, -0.155, 1.365))),
            B("jacket_body_studs", "jacket_tuxedo_stud", NAVY, join(*[chest(at(sphere(0.011, 8, 5), (0, 0, z)), 0.022) for z in (1.29, 1.22, 1.15)])),
            B("jacket_body_tail_L", "jacket", c, sheet(tail, 5, 7, 0.026)),
            B("jacket_body_button_L", "jacket_tuxedo_button", GOLD, at(sphere(0.024, 10, 6), (0.058, 0.162, 0.955), (0, 0, 0), (1, 0.6, 1))),
            ("sleeve_lower_cuff_L", "elbow_L", "jacket_tuxedo_shirt", WHITE, arm_at(torus(0.046, 0.016, 14, 6, 1.2), 0.445)), *sleeves(c)]

@item("jacket", "hero")
def _():
    c = RED; C = Chains(); f = cape(1.405, 0.46, 0.165, 0.4, 0.175, 0.2, folds=5, ripple=0.06, deep=4)
    s = [(x, z + 1.185) for x, z in star_outline(0.085, 0.5)]
    big = decal(f, 0.5, 0.42, starry(0.15), 0.034, 20, 4); disc = decal(f, 0.5, 0.42, lambda a: 0.185, 0.022, 24, 4)
    parts = C.cloth(f, 9, 5, [sheet(f, 28, 10, 0.026), tube([f(i / 28, 1) for i in range(29)], 0.02, 6), big, disc], out=lambda u: (0, 1, 0.05), stiff=2.6, drag=2.6, wind=0.55, heavy=0.85, limit=75)
    return [trunk(c), mv(B("jacket_body_cape", "jacket", c, parts[0]), C), mv(B("jacket_body_hem", "jacket_hero_gold", GOLD, jn(parts[1], parts[2])), C), mv(B("jacket_body_disc", "jacket_hero_white", WHITE, parts[3]), C),
            B("jacket_body_collar", "jacket", c, at(torus(0.112, 0.04, 18, 7), (0, 0.018, 1.405), (-10, 0, 0))),
            B("jacket_body_belt", "jacket_hero_gold", GOLD, at(torus(0.178, 0.03, 22, 6, 1.4), (0, 0, 0.905), (0, 0, 0), (1.05, 0.8, 1))),
            B("jacket_body_emblem", "jacket_hero_gold", GOLD, chest(puff(s, 0.024, 0.02, 0.9, centre=(0, 1.185)), 0.002)),
            B("jacket_body_clasp_L", "jacket_hero_gold", GOLD, at(sphere(0.036, 10, 6), (0.105, -0.085, 1.385))), *sleeves(c, 0.07, 0.06),
            ("sleeve_lower_cuff_L", "elbow_L", "jacket_hero_gold", GOLD, arm_at(cone(0.074, 0.058, 0.09, 0.014, 14, 2), 0.41))]

def _():
    c = RED; f = cape(1.405, 0.63, 0.17, 0.335, 0.175, 0.14)
    s = [(x, z + 1.185) for x, z in star_outline(0.085, 0.5)]
    return [trunk(c), B("jacket_body_cape", "jacket", c, sheet(f, 22, 5, 0.028)), B("jacket_body_hem", "jacket_hero_gold", GOLD, tube([f(i / 24, 1) for i in range(25)], 0.02, 6)),
            B("jacket_body_collar", "jacket", c, at(torus(0.112, 0.036, 18, 7), (0, 0.018, 1.405), (-10, 0, 0))),
            B("jacket_body_belt", "jacket_hero_gold", GOLD, at(torus(0.178, 0.028, 22, 6, 1.3), (0, 0, 0.905), (0, 0, 0), (1.05, 0.8, 1))),
            B("jacket_body_emblem", "jacket_hero_gold", GOLD, chest(puff(s, 0.024, 0.02, 0.9, centre=(0, 1.185)), 0.002)),
            B("jacket_body_clasp_L", "jacket_hero_gold", GOLD, at(sphere(0.033, 10, 6), (0.105, -0.085, 1.385))), *sleeves(c, 0.068, 0.06)]

@item("jacket", "captain")
def _():
    c = RED; C = Chains(); f = skirt(0.95, 0.43, 0.19, 0.36, 128, 0.024, 7)
    coat = at(lathe([(0, 0.8), (0.12, 0.802), (0.185, 0.835), (0.196, 0.93), (0.205, 1.1), (0.212, 1.25), (0.19, 1.35), (0.13, 1.41), (0, 1.43)], 20), scale=(1.02, 0.82, 1))
    parts = C.cloth(f, 13, 4, [sheet(f, 32, 6, 0.026), tube(edge(f, 30, 0.12, 4), 0.019, 5)], out=radial(128), stiff=3.6, drag=2.8, wind=0.95, heavy=0.9, limit=70)
    pad = at(sphere(0.085, 14, 7), (0.212, 0, 1.375), (0, 10, 0), (1.2, 1.1, 0.42)); fringe = []
    E = Chains()
    fr = E.soft(join(*[at(cone(0.016, 0.02, 0.08, 0.005, 5, 1), (0.212 + 0.096 * math.cos(a), 0.088 * math.sin(a), 1.325 - 0.012 * math.cos(a))) for a in [math.radians(d) for d in range(-110, 111, 22)]]), [(0.212, 0, 1.36), (0.225, 0, 1.28)], stiff=14, drag=2.5, wind=0.5, limit=30, side=1)
    sash = chest(tube([(-0.15, 0, 1.36), (-0.06, 0, 1.22), (0.05, 0, 1.07), (0.13, 0, 0.96)], 0.036, 6, (1, 0.4), (0, 1, 0), cap=1), 0.012)
    return [B("jacket_body", "jacket", c, coat), mv(B("jacket_body_skirt", "jacket", c, parts[0]), C), mv(B("jacket_body_trim", "jacket_captain_gold", GOLD, parts[1]), C),
            B("jacket_body_belt", "jacket_captain_belt", "#2B2F3D", join(sash, at(torus(0.196, 0.028, 24, 6, 1.6), (0, 0, 0.935), (0, 0, 0), (1.02, 0.82, 1)))),
            B("jacket_body_buckle", "jacket_captain_gold", GOLD, at(torus(0.04, 0.014, 12, 6), (0, -0.19, 0.935), (90, 0, 0), (1.15, 1, 1))),
            B("jacket_body_collar", "jacket", c, at(torus(0.1, 0.042, 18, 7, 1.4), (0, 0.012, 1.41), (-8, 0, 0))), B("jacket_body_backstripe", "jacket_captain_gold", GOLD, join(*[at(sphere(0.02, 8, 5), (k * 0.06, 0.82 * 0.2, 1.0)) for k in (1, -1)])),
            B("jacket_body_buttons_L", "jacket_captain_gold", GOLD, join(*[at(sphere(0.019, 8, 5), (0.075, -0.82 * math.sqrt(r * r - 0.0056), z), (0, 0, 0), (1, 0.7, 1)) for z, r in ((1.3, 0.208), (1.2, 0.21), (1.1, 0.206))])),
            ("sleeve_upper_epaulette_L", "shoulder_L", "jacket_captain_gold", GOLD, pad), mv(("sleeve_upper_fringe_L", "shoulder_L", "jacket_captain_gold", GOLD, fr), E), *sleeves(c, 0.07, 0.06),
            ("sleeve_lower_cuff_L", "elbow_L", "jacket_captain_gold", GOLD, arm_at(cone(0.088, 0.068, 0.1, 0.016, 14, 2), 0.41))]

def _():
    c = RED; f = skirt(0.93, 0.565, 0.195, 0.3, 128, 0.014, 6); n = []
    coat = at(lathe([(0, 0.8), (0.12, 0.802), (0.185, 0.835), (0.196, 0.93), (0.205, 1.1), (0.212, 1.25), (0.19, 1.35), (0.13, 1.41), (0, 1.43)], 20), scale=(1.02, 0.82, 1))
    ep = join(at(sphere(0.078, 14, 7), (0.212, 0, 1.372), (0, 10, 0), (1.15, 1.05, 0.42)), *[at(cone(0.023, 0.021, 0.055, 0.006, 5, 1), (0.212 + 0.083 * math.cos(a), 0.076 * math.sin(a), 1.335 - 0.012 * math.cos(a)), (0, 0, 0)) for a in [math.radians(d) for d in range(-100, 101, 40)]])
    return [B("jacket_body", "jacket", c, coat), B("jacket_body_skirt", "jacket", c, sheet(f, 20, 3, 0.026)), B("jacket_body_trim", "jacket_captain_gold", GOLD, tube(edge(f, 22, 0.12, 3), 0.017, 5)),
            B("jacket_body_belt", "jacket_captain_belt", "#2B2F3D", at(torus(0.196, 0.026, 24, 6, 1.5), (0, 0, 0.935), (0, 0, 0), (1.02, 0.82, 1))),
            B("jacket_body_buckle", "jacket_captain_gold", GOLD, at(torus(0.034, 0.012, 12, 6), (0, -0.185, 0.935), (90, 0, 0), (1.15, 1, 1))),
            B("jacket_body_collar", "jacket", c, at(torus(0.1, 0.038, 18, 7, 1.2), (0, 0.012, 1.405), (-8, 0, 0))),
            B("jacket_body_buttons_L", "jacket_captain_gold", GOLD, join(*[at(sphere(0.018, 8, 5), (0.065, -0.82 * math.sqrt(r * r - 0.0041), z), (0, 0, 0), (1, 0.7, 1)) for z, r in ((1.28, 0.21), (1.18, 0.21), (1.08, 0.206))])),
            ("sleeve_upper_epaulette_L", "shoulder_L", "jacket_captain_gold", GOLD, ep), *sleeves(c, 0.07, 0.06),
            ("sleeve_lower_cuff_L", "elbow_L", "jacket_captain_gold", GOLD, arm_at(cone(0.08, 0.066, 0.085, 0.016, 14, 2), 0.415))]

@item("jacket", "archmage")
def _():
    c = "#7B4FE0"; C = Chains(); f = skirt(0.96, 0.36, 0.188, 0.4, 126, 0.03, 8)
    pts = 5; zig = lambda u: 0.085 * abs(((u * pts) % 1) * 2 - 1)
    def mantle(u, v):
        a = (u - 0.5) * 2 * math.radians(112); r = 0.12 + (0.272 - 0.12) * v ** 0.75
        return (1.02 * r * math.sin(a), 0.03 + 0.8 * r * math.cos(a) + 0.015 * v, 1.418 - 0.27 * v ** 1.15 + zig(u) * v)
    def collar(u, v):
        a = (u - 0.5) * 2 * math.radians(118); r = 0.112 + 0.095 * v
        return (r * math.sin(a), 0.015 + r * math.cos(a), 1.385 + (0.04 + 0.115 * math.cos(a / 1.5)) * v)
    robe = at(lathe([(0, 0.8), (0.12, 0.802), (0.186, 0.835), (0.195, 0.95), (0.2, 1.1), (0.198, 1.25), (0.175, 1.35), (0.12, 1.41), (0, 1.425)], 20), scale=(1.04, 0.82, 1))
    bell = lathe([(0, 0.13), (0.045, 0.128), (0.06, 0.09), (0.062, 0.02), (0.085, -0.05), (0.122, -0.11), (0.118, -0.124), (0.06, -0.085), (0, -0.08)], 16)
    stars = []
    for u, t, r in ((0.5, 0.62, 0.075), (0.34, 0.78, 0.05), (0.66, 0.8, 0.055), (0.42, 0.36, 0.036), (0.6, 0.4, 0.04), (0.2, 0.55, 0.045), (0.8, 0.52, 0.04)):
        stars.append(decal(f, u, t, starry(r, 0.48), 0.024, 10, 3))
    parts = C.cloth(f, 13, 4, [sheet(f, 34, 7, 0.026), tube(edge(f, 32, 0.1, 4), 0.02, 5), join(*stars)], out=radial(126), stiff=3.2, drag=2.6, wind=0.95, heavy=0.85, limit=75)
    return [B("jacket_body", "jacket", c, robe), mv(B("jacket_body_skirt", "jacket", c, parts[0]), C), mv(B("jacket_body_hem", "jacket_archmage_gold", GOLD, parts[1]), C), mv(B("jacket_body_stars", "jacket_archmage_ice", ICE, parts[2]), C),
            B("jacket_body_mantle", "jacket", c, sheet(mantle, 30, 2, 0.024)), B("jacket_body_mantletrim", "jacket_archmage_gold", GOLD, tube([mantle(i / 30, 1) for i in range(31)], 0.015, 5)),
            B("jacket_body_collar", "jacket", c, sheet(collar, 14, 2, 0.024)), B("jacket_body_collartrim", "jacket_archmage_gold", GOLD, tube([collar(i / 16, 1) for i in range(17)], 0.013, 5)),
            B("jacket_body_star", "jacket_archmage_ice", ICE, at(star(0.1, 0.48, 5, 0.03), (0, 0.205, 1.1), (0, 0, 0))),
            B("jacket_body_sash", "jacket_archmage_gold", GOLD, at(torus(0.19, 0.026, 22, 6, 1.5), (0, 0, 0.945), (0, 0, 0), (1.04, 0.82, 1))),
            B("jacket_body_gem", "jacket_archmage_ice", ICE, at(sphere(0.04, 8, 6), (0, -0.15, 1.375), (0, 0, 0), (1, 0.7, 1.25))),
            ("sleeve_upper_L", "shoulder_L", "jacket", c, arm_at(pill(0.07, 0.3, 14, 3), 0.1)), ("sleeve_lower_L", "elbow_L", "jacket", c, arm_at(bell, 0.335)),
            ("sleeve_lower_trim_L", "elbow_L", "jacket_archmage_gold", GOLD, arm_at(torus(0.12, 0.015, 18, 6), 0.449))]

def _():
    c = "#7B4FE0"; f = skirt(0.95, 0.5, 0.19, 0.335, 125, 0.02, 7)
    pts = 5; zig = lambda u: 0.085 * abs(((u * pts) % 1) * 2 - 1)
    def mantle(u, v):
        a = (u - 0.5) * 2 * math.radians(112); r = 0.12 + (0.262 - 0.12) * v ** 0.75
        return (1.02 * r * math.sin(a), 0.03 + 0.8 * r * math.cos(a) + 0.015 * v, 1.418 - 0.25 * v ** 1.15 + zig(u) * v)
    def collar(u, v):
        a = (u - 0.5) * 2 * math.radians(118); r = 0.112 + 0.075 * v
        return (r * math.sin(a), 0.015 + r * math.cos(a), 1.385 + (0.04 + 0.085 * math.cos(a / 1.5)) * v)
    robe = at(lathe([(0, 0.8), (0.12, 0.802), (0.186, 0.835), (0.195, 0.95), (0.2, 1.1), (0.198, 1.25), (0.175, 1.35), (0.12, 1.41), (0, 1.425)], 20), scale=(1.04, 0.82, 1))
    bell = lathe([(0, 0.13), (0.045, 0.128), (0.06, 0.09), (0.062, 0.02), (0.08, -0.05), (0.108, -0.1), (0.104, -0.112), (0.06, -0.085), (0, -0.08)], 16)
    return [B("jacket_body", "jacket", c, robe), B("jacket_body_skirt", "jacket", c, sheet(f, 22, 3, 0.026)), B("jacket_body_hem", "jacket_archmage_gold", GOLD, tube(edge(f, 24, 0.1, 3), 0.018, 5)),
            B("jacket_body_mantle", "jacket", c, sheet(mantle, 30, 2, 0.024)), B("jacket_body_mantletrim", "jacket_archmage_gold", GOLD, tube([mantle(i / 30, 1) for i in range(31)], 0.014, 5)),
            B("jacket_body_collar", "jacket", c, sheet(collar, 14, 2, 0.024)),
            B("jacket_body_star", "jacket_archmage_ice", ICE, at(star(0.105, 0.48, 5, 0.03), (0, 0.205, 1.06), (0, 0, 0))),
            B("jacket_body_sash", "jacket_archmage_gold", GOLD, at(torus(0.19, 0.024, 22, 6, 1.4), (0, 0, 0.945), (0, 0, 0), (1.04, 0.82, 1))),
            B("jacket_body_gem", "jacket_archmage_ice", ICE, at(sphere(0.036, 8, 6), (0, -0.15, 1.375), (0, 0, 0), (1, 0.7, 1.25))),
            ("sleeve_upper_L", "shoulder_L", "jacket", c, arm_at(pill(0.07, 0.3, 14, 3), 0.1)), ("sleeve_lower_L", "elbow_L", "jacket", c, arm_at(bell, 0.335)),
            ("sleeve_lower_trim_L", "elbow_L", "jacket_archmage_gold", GOLD, arm_at(torus(0.106, 0.014, 18, 6), 0.437))]

def radial(span): return lambda u: (math.sin((u - 0.5) * 2 * math.radians(span)), math.cos((u - 0.5) * 2 * math.radians(span)), 0)

@item("jacket", "arrow")
def _():
    C = Chains(); c = "#1E8FFF"; prof = [(0, 0.82), (0.1, 0.824), (0.142, 0.85), (0.152, 0.92), (0.178, 1.08), (0.222, 1.25), (0.212, 1.35), (0.14, 1.42), (0, 1.435)]
    body = at(lathe(prof, 20), scale=(1.02, 0.8, 1))
    def rad_(z):
        for (r0, z0), (r1, z1) in zip(prof[1:], prof[2:]):
            if z <= z1: return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
        return 0.1
    def vee(z, back, w, span=62):  # a chevron wrapped round the chest
        P = []
        for k in range(13):
            t = k / 6 - 1; a = math.radians(span * t); q = z + 0.15 * abs(t); r = rad_(q) + 0.003
            P.append((1.02 * r * math.sin(a), (1 if back else -1) * 0.8 * r * math.cos(a), q))
        return tube(P, w, 6, (1, 0.45), (0, 1 if back else -1, 0), cap=1)
    wrap = at(torus(0.098, 0.05, 18, 8, 0.95), (0, 0.004, 1.41), (-8, 0, 0)); tails, ends = [], []
    for i, (k, L) in enumerate(((1, 0.74), (-1, 0.58))):
        def f(u, v, k=k, L=L): return (0.06 * k + (u - 0.5) * (0.085 + 0.03 * v) + 0.05 * k * v, 0.135 + 0.05 * v + 0.012 * math.sin(5 * v), 1.405 - L * v)
        first = C.cloth(f, 2, 5, [sheet(lambda u, v: f(u, v * 0.84), 4, 10, 0.026), sheet(lambda u, v: f(u, 0.84 + 0.16 * v), 4, 3, 0.032)], out=lambda u: (0, 1, 0), stiff=2.5, drag=2.4, wind=1.15, heavy=0.9, side=k)
        tails.append(first[0]); ends.append(first[1])
    return [B("jacket_body", "jacket", c, body), B("jacket_body_stripes", "jacket_arrow_stripe", WHITE, join(vee(1.16, True, 0.03), vee(1.05, True, 0.022, 50), vee(1.16, False, 0.03), vee(1.05, False, 0.022, 50))),
            B("jacket_body_wrap", "jacket_arrow_scarf", RED, join(wrap, at(sphere(0.05, 10, 7), (0, 0.135, 1.4), (0, 0, 0), (1.3, 0.8, 1)))),
            mv(B("jacket_body_scarf", "jacket_arrow_scarf", RED, jn(*tails)), C), mv(B("jacket_body_ends", "jacket_arrow_stripe", WHITE, jn(*ends)), C),
            *sleeves(c, 0.07, 0.058), ("sleeve_lower_cuff_L", "elbow_L", "jacket_arrow_stripe", WHITE, arm_at(torus(0.05, 0.016, 14, 6, 1.3), 0.43))]

@item("jacket", "bell")
def _():
    C = Chains(); c = "#E0600A"
    def f(u, v, lift=0.0):
        a = TAU * u; r = 0.105 + 0.265 * v ** 0.72 + lift; pt = 0.07 * v * (abs(math.cos(a)) ** 3)  # longer front and back
        return (1.06 * r * math.sin(a), 0.004 + 0.92 * r * math.cos(a), 1.418 - 0.4 * v ** 1.35 - pt)
    zig = lambda v0, amp, n, w: tube([f(k / (n * 2), v0 + amp * (k % 2), 0.008) for k in range(n * 2)], w, 5, (1, 0.6), closed=True)
    band = lambda v0, w: tube([f(k / 40, v0, 0.007) for k in range(40)], w, 5, (1, 1), closed=True)
    fringe = []
    for k in range(26):
        p = Vector(f(k / 26, 1)); fringe.append(at(cone(0.011, 0.017, 0.075, 0.004, 5, 1), p - Vector((0, 0, 0.035))))
    parts = C.cloth(f, 17, 3, [sheet(f, 48, 8, 0.024, True), join(zig(0.5, 0.17, 12, 0.014), band(0.97, 0.016)), join(band(0.38, 0.015), band(0.8, 0.015), *fringe)],
                    ring=True, out=lambda u: (math.sin(TAU * u), math.cos(TAU * u), 0), v0=0.3, stiff=12, drag=2.6, wind=0.85, heavy=0.9, limit=40)
    return [mv(B("jacket_body", "jacket", c, parts[0]), C), mv(B("jacket_body_zig", "jacket_bell_light", "#FFE9C4", parts[1]), C), mv(B("jacket_body_band", "jacket_bell_dark", "#14807A", parts[2]), C),
            B("jacket_body_neck", "jacket_bell_dark", "#14807A", at(torus(0.1, 0.036, 18, 7), (0, 0.006, 1.415), (-8, 0, 0))),
            B("jacket_body_shirt", "jacket_bell_shirt", NAVY, at(pill(0.178, 0.6, 18, 4), (0, 0, 1.1), (0, 0, 0), (1.04, 0.79, 1))),
            *[(p, j, "jacket_bell_shirt", NAVY, g) for p, j, _m, _c, g in sleeves(c, 0.062, 0.056)]]

# ================= PANTS (hips, knees). Left leg centre x 0.095; knee z 0.48, boot top ~0.21. =================
LEG = 0.095
T = lambda piece, mat, col, g: (f"thigh{piece}_L", "hip_L", mat, col, g)
K = lambda piece, mat, col, g: (f"shin{piece}_L", "knee_L", mat, col, g)
def leg(profile, seg=16, sx=1, sy=1, y=-0.003): return at(lathe(profile, seg), (LEG, y, 0), (0, 0, 0), (sx, sy, 1))

@item("pants", "bells")
def _():
    c = "#FF6FB5"; C = Chains()
    def f(u, v, o=0.0):
        a = TAU * u; r = 0.072 + 0.092 * v ** 1.5 + 0.012 * v * math.cos(6 * a) + o; z = 0.4 - 0.3 * v + 0.3 * max(0, math.cos(a)) * r * v ** 2  # hem higher at the heel
        return (LEG + 0.94 * r * math.sin(a), -0.003 + r * math.cos(a), z)
    band = lambda v, w, o=0.006: tube([f(k / 30, v, o) for k in range(30)], w, 5, closed=True)
    flare = C.cloth(f, 9, 3, [sheet(f, 30, 7, 0.02, True), join(band(0.99, 0.016), band(0.72, 0.012))], ring=True, out=lambda u: (math.sin(TAU * u), math.cos(TAU * u), 0), stiff=9, drag=2.2, wind=0.8, heavy=0.8, limit=38)
    flower = lambda z, y, x: join(*[at(sphere(0.018, 7, 5), (x, y + 0.026 * math.cos(a), z + 0.026 * math.sin(a)), (0, 0, 0), (0.6, 1, 1)) for a in [TAU * k / 5 for k in range(5)]])
    return [T("", "pants", c, at(pill(0.074, 0.44), (LEG, -0.002, 0.68))), K("", "pants", c, at(pill(0.07, 0.26), (LEG, -0.002, 0.43))),
            mv(K("_flare", "pants", c, flare[0]), C), mv(K("_band", "pants_bells_band", WHITE, flare[1]), C), T("_flower", "pants_bells_band", WHITE, join(flower(0.74, 0.0, LEG + 0.068), flower(0.63, -0.028, LEG + 0.062)))]

def _():
    c = "#FF6FB5"; lift = lambda v: (v.x, v.y, v.z + 0.4 * max(0, v.y) * max(0, min(1, (0.36 - v.z) / 0.2)))  # hem higher at the heel
    shin = leg([(0, 0.15), (0.09, 0.13), (0.143, 0.1), (0.15, 0.112), (0.138, 0.165), (0.112, 0.25), (0.087, 0.35), (0.074, 0.44), (0.062, 0.51), (0.035, 0.54), (0, 0.548)], 18)
    band = at(torus(0.14, 0.016, 22, 6, 1.6), (LEG, -0.003, 0.128))
    return [T("", "pants", c, at(pill(0.074, 0.44), (LEG, -0.002, 0.68))), K("", "pants", c, warp(shin, lift)), K("_band", "pants_bells_band", WHITE, warp(band, lift))]

@item("pants", "knickers")
def _():
    puffy = leg([(0, 0.42), (0.05, 0.425), (0.085, 0.45), (0.108, 0.51), (0.114, 0.58), (0.108, 0.67), (0.094, 0.77), (0.08, 0.85), (0.045, 0.895), (0, 0.905)], 16, 0.96, 1.0)
    return [T("", "pants", "#E0600A", puffy), K("", "pants_knickers_sock", "#F3EBDD", at(pill(0.06, 0.42), (LEG, -0.003, 0.31))),
            K("_stripes", "pants_knickers_stripe", RED, join(*[at(torus(0.053, 0.014, 16, 6, 1.2), (LEG, -0.003, z)) for z in (0.325, 0.265)])),
            K("_garter", "pants", "#E0600A", at(torus(0.06, 0.024, 16, 6, 1.2), (LEG, -0.004, 0.425)))]

@item("pants", "genie")
def _():
    c = "#7B4FE0"; C = Chains(); pl = lambda v: (LEG + (v.x - LEG) * (1 + 0.07 * math.cos(8 * math.atan2(v.y, v.x - LEG))), v.y * (1 + 0.07 * math.cos(8 * math.atan2(v.y, v.x - LEG))), v.z)
    balloon = warp(leg([(0, 0.235), (0.06, 0.24), (0.12, 0.262), (0.158, 0.31), (0.165, 0.375), (0.148, 0.45), (0.115, 0.52), (0.07, 0.565), (0, 0.58)], 32, 0.88, 1.0, 0), pl)
    ribs = []
    P = [(LEG + 0.085, 0.07, 0.85, 0.022), (LEG + 0.115, 0.13, 0.74, 0.04), (LEG + 0.12, 0.165, 0.6, 0.046), (LEG + 0.115, 0.185, 0.45, 0.044), (LEG + 0.11, 0.195, 0.34, 0.012)]
    ribs = C.soft(strand(P, 12, 6, (1, 0.28), (0.6, 1, 0)), joints(P, 4), side=1, stiff=2.4, drag=2.2, wind=1.2, heavy=0.8, out=(0.4, 1, 0))
    coins = join(*[at(sphere(0.02, 8, 5), (LEG + 0.072 * math.sin(a), 0.076 * math.cos(a) - 0.003, 0.228 - 0.012)) for a in [TAU * k / 8 for k in range(8)]])
    return [T("", "pants", c, at(pill(0.092, 0.44), (LEG, -0.002, 0.68))), K("", "pants", c, balloon),
            K("_ankle", "pants", c, at(pill(0.052, 0.2, 12, 2), (LEG, 0, 0.2))), K("_cuff", "pants_genie_cuff", GOLD, join(at(torus(0.064, 0.026, 18, 7, 1.15), (LEG, 0, 0.24)), coins)),
            mv(T("_sash", "pants_genie_sash", "#FF6FB5", ribs), C), T("_knot", "pants_genie_cuff", GOLD, at(sphere(0.032, 10, 6), (LEG + 0.085, 0.065, 0.85)))]

def _():
    c = "#7B4FE0"; pl = lambda v: (LEG + (v.x - LEG) * (1 + 0.05 * math.cos(6 * math.atan2(v.y, v.x - LEG))), v.y * (1 + 0.05 * math.cos(6 * math.atan2(v.y, v.x - LEG))), v.z)
    balloon = leg([(0, 0.235), (0.06, 0.24), (0.105, 0.262), (0.135, 0.31), (0.14, 0.365), (0.122, 0.43), (0.095, 0.49), (0.06, 0.535), (0, 0.55)], 24, 0.9, 1.0, 0)
    return [T("", "pants", c, at(pill(0.088, 0.44), (LEG, -0.002, 0.68))), K("", "pants", c, warp(balloon, pl)),
            K("_ankle", "pants", c, at(pill(0.052, 0.2, 12, 2), (LEG, 0, 0.2))), K("_cuff", "pants_genie_cuff", GOLD, at(torus(0.062, 0.026, 18, 7, 1.15), (LEG, 0, 0.237)))]

@item("pants", "greaves")
def _():
    c = "#B8C4D2"
    plate = [(-0.062, 0.1), (0, 0.112), (0.062, 0.1), (0.075, 0.02), (0.05, -0.07), (0, -0.11), (-0.05, -0.07), (-0.075, 0.02)]; plate = [p[:2] for p in curve(plate + [plate[0]], 19)][:-1]
    back = lambda o, d, y, z: at(puff(o, d, d), (LEG, y, z))
    big = [(x * 1.2, z * 1.14) for x, z in plate]
    calf = [(x * 0.92, z * 0.95) for x, z in plate]; calfb = [(x * 1.2, z * 1.14) for x, z in calf]
    knee = join(at(sphere(0.092, 14, 8), (LEG, -0.018, 0.478), (0, 0, 0), (1, 1.02, 0.8)), at(cone(0.034, 0, 0.09, 0.008, 8, 1), (LEG, -0.135, 0.485), (82, 0, 0)))
    return [T("", "pants", c, leg([(0, 0.48), (0.07, 0.49), (0.086, 0.54), (0.092, 0.66), (0.096, 0.78), (0.08, 0.86), (0.04, 0.9), (0, 0.905)])),
            K("", "pants", c, leg([(0, 0.13), (0.085, 0.135), (0.1, 0.16), (0.088, 0.25), (0.084, 0.35), (0.076, 0.44), (0.05, 0.5), (0, 0.515)])),
            K("_knee", "pants_greaves_gold", GOLD, knee), K("_cuff", "pants_greaves_gold", GOLD, at(torus(0.094, 0.018, 18, 6, 1.1), (LEG, -0.003, 0.17))),
            T("_platerim", "pants_greaves_gold", GOLD, back([(x, z * 0.8) for x, z in big], 0.018, 0.082, 0.69)), T("_plate", "pants", c, back([(x * 1.04, z * 0.82) for x, z in plate], 0.03, 0.088, 0.69)),
            K("_calfrim", "pants_greaves_gold", GOLD, back(calfb, 0.016, 0.07, 0.3)), K("_calf", "pants", c, back(calf, 0.026, 0.076, 0.3))]

@item("pants", "baggy")
def _():
    c = "#14213D"; C = Chains(); ORANGE = "#F08A2C"
    wrinkle = lambda z0: lambda v: (LEG + (v.x - LEG) * (1 + 0.05 * math.sin((v.z - z0) * 48 + 1.4 * math.sin(math.atan2(v.y, v.x - LEG)))), v.y * (1 + 0.05 * math.sin((v.z - z0) * 48 + 1.4 * math.sin(math.atan2(v.y, v.x - LEG)))), v.z)
    thigh = warp(leg([(0, 0.44), (0.06, 0.443), (0.1, 0.47), (0.106, 0.56), (0.1, 0.68), (0.096, 0.8), (0.07, 0.88), (0, 0.9)], 16), wrinkle(0))
    shin = warp(leg([(0, 0.13), (0.07, 0.13), (0.104, 0.145), (0.118, 0.19), (0.112, 0.25), (0.102, 0.34), (0.098, 0.44), (0.07, 0.52), (0, 0.54)], 16), wrinkle(0.1))
    pocket = at(pill(0.052, 0.15, 10, 3), (LEG + 0.088, 0.012, 0.635), (0, 0, 0), (0.62, 1.15, 1)); flap = at(pill(0.03, 0.135, 8, 2), (LEG + 0.1, 0.012, 0.7), (90, 0, 0), (0.9, 1, 1))
    P = [(LEG + 0.09, 0.085, 0.8, 0.02), (LEG + 0.108, 0.115, 0.7, 0.022), (LEG + 0.112, 0.125, 0.58, 0.022), (LEG + 0.11, 0.125, 0.47, 0.018)]
    strap = C.soft(strand(P, 9, 6, (1, 0.35), (1, 0, 0)), joints(P, 3), side=1, stiff=3, drag=2.4, wind=1.1, heavy=0.9, out=(0.5, 1, 0))
    return [T("", "pants", c, thigh), T("_pocket", "pants", c, pocket), T("_flap", "pants_baggy_trim", ORANGE, flap), mv(T("_strap", "pants_baggy_trim", ORANGE, strap), C),
            K("", "pants", c, shin), K("_cuff", "pants_baggy_trim", ORANGE, at(torus(0.092, 0.02, 18, 6, 1.2), (LEG, -0.003, 0.142))), K("_knee", "pants", c, at(sphere(0.07, 12, 7), (LEG, -0.062, 0.47), (0, 0, 0), (1, 0.75, 1.15)))]

# ================= SKIS (ankles). Left ski centre x 0.095, base on z 0, boots from y -0.21 to 0.11. =================
A = lambda piece, mat, col, g: (f"{piece}_L", "ankle_L", mat, col, g)
def ski(L, w, t, tip, rise, tail, trise, wf=None, yc=-0.03, N=16, M=8):
    """Bent flat board, tip towards -Y, base on z 0. wf(u) scales the width (u 0 = tail, 1 = tip).
    Returns (geometry, zf): zf(y) is the height of its top surface at world y."""
    def lift(d):
        z = 0
        if d > L / 2 - tip: z = rise * ((d - (L / 2 - tip)) / tip) ** 2
        if d < -L / 2 + tail: z = trise * (((-L / 2 + tail) - d) / tail) ** 2
        return z
    us = sorted({0, 0.012, 0.035, 0.965, 0.988, 1, *[i / N for i in range(1, N)]}); rows, F = [], []; V = []
    for u in us:
        d = (u - 0.5) * L; e = min(u, 1 - u) * L; cap = w / 2
        f = 1 if e >= cap else math.sqrt(max(0.0, 1 - (1 - e / cap) ** 2)); f *= wf(u) if wf else 1
        row = []
        for j in range(M):
            a = TAU * (j + 0.5) / M; ca, sa = math.cos(a), math.sin(a)
            row.append(len(V)); V.append(Vector((LEG + math.copysign(abs(ca) ** 0.5, ca) * w / 2 * max(f, 0.02), yc - d, t / 2 + lift(d) + math.copysign(abs(sa) ** 0.5, sa) * t / 2 * max(f, 0.35))))
        rows.append(row)
    for a, b in zip(rows, rows[1:]): F += [[a[j], a[(j + 1) % M], b[(j + 1) % M], b[j]] for j in range(M)]
    F += [rows[0][::-1], rows[-1]]
    return (V, F), lambda y: t + lift(yc - y)

def coat(g, pick, d=0.005):
    """A layer of paint over the part of g where pick(v): its faces again, d further out."""
    V, F = g[0], [f for f in g[1] if all(pick(g[0][i]) for i in f)]; N = [Vector((0, 0, 0)) for _ in V]
    for f in F:
        n = (V[f[1]] - V[f[0]]).cross(V[f[2]] - V[f[0]])
        for i in f: N[i] += n
    use = sorted({i for f in F for i in f}); at_ = {i: k for k, i in enumerate(use)}; mid = sum((V[i] for i in use), Vector()) / len(use)
    sign = 1 if sum(N[i].dot(Vector((V[i].x - LEG, 0, 0))) for i in use) > 0 else -1
    return [V[i] + N[i].normalized() * d * sign for i in use], [[at_[i] for i in f] for f in F]

@item("skis", "swallow")
def _():
    c = "#18B25E"; body, _z = ski(1.1, 0.12, 0.034, 0.36, 0.12, 0.05, 0, yc=-0.26)
    prong = lambda dx, rot, L, yc: at(at(ski(L, 0.046, 0.034, 0.05, 0, 0.24, 0.07, yc=0)[0], (-LEG, 0, 0)), (LEG + dx, yc, 0), (0, 0, rot))
    P = [(0.042, -2.6, 0.54, 0.45), (-0.042, 2.6, 0.54, 0.45)]
    tips = [at(sphere(0.027, 10, 5), (LEG + k * 0.053, 0.69, 0.075), (24, 0, 0), (0.95, 1.9, 0.8)) for k in (1, -1)]
    return [A("ski", "ski_L", c, join(body, *[prong(*p) for p in P])), A("ski_tip", "skis_swallow_tip", WHITE, join(*tips))]

@item("skis", "stubby")
def _():
    g, z = ski(1.16, 0.15, 0.044, 0.24, 0.12, 0.2, 0.09)
    bar = lambda y: at(pill(0.018, 0.142, 8, 2), (LEG, y, z(y) - 0.002), (0, 90, 0), (0.5, 1.5, 1))
    return [A("ski", "ski_L", "#1E8FFF", g), A("ski_bars", "skis_stubby_bar", WHITE, join(bar(0.3), bar(0.36), bar(-0.37), bar(-0.43)))]

@item("skis", "banana")
def _():
    g, z = ski(1.5, 0.13, 0.055, 0.6, 0.2, 0.52, 0.2, wf=lambda u: 0.45 + 0.55 * math.sin(PI * min(1, max(0, u))) ** 0.45)
    ridge = [(LEG, y, z(y) + 0.002) for y in [0.66 - 1.38 * i / 16 for i in range(17)]]
    stem = tube([(LEG, -0.745, 0.205), (LEG, -0.79, 0.25), (LEG, -0.805, 0.3)], [0.032, 0.024, 0.026], 8, up=(1, 0, 0), cap=1)
    nub = at(sphere(0.038, 8, 5), (LEG, 0.715, 0.222), (40, 0, 0), (1, 1.1, 0.8))
    return [A("ski", "ski_L", "#FFC21A", g), A("ski_ridge", "ski_L", "#FFC21A", tube(ridge, 0.016, 6, up=(1, 0, 0), cap=1)), A("ski_ends", "skis_banana_stem", "#6B4A2B", join(stem, nub))]

@item("skis", "sword")
def _():
    g, z = ski(1.36, 0.112, 0.034, 0.2, 0.05, 0.04, 0, yc=-0.2, wf=lambda u: 1 if u < 0.8 else max(0.04, 1 - ((u - 0.8) / 0.2) ** 1.4))
    fuller = tube([(LEG, y, 0.032) for y in (0.36, 0.24, 0.12)], 0.016, 6, (1, 0.6)); fuller2 = tube([(LEG, y, z(y) - 0.002) for y in (-0.22, -0.4, -0.58, -0.7)], 0.016, 6, (1, 0.6))
    guard = tube([(LEG - 0.066, 0.515, 0.075), (LEG - 0.038, 0.475, 0.058), (LEG, 0.465, 0.052), (LEG + 0.038, 0.475, 0.058), (LEG + 0.066, 0.515, 0.075)], [0.02, 0.023, 0.027, 0.023, 0.02], 8)
    grip = join(*[at(sphere(0.03, 8, 5), (LEG, 0.52 + 0.038 * i, 0.045), scale=(1, 0.85, 0.9)) for i in range(4)]); C = Chains()
    rib = []
    for i, (k, L) in enumerate(((1, 1.0), (-1, 0.78))):
        P = [(LEG, 0.715, 0.055, 0.012), (LEG + 0.02 * k, 0.715 + 0.13 * L, 0.06, 0.04), (LEG + 0.035 * k, 0.715 + 0.28 * L, 0.06, 0.048), (LEG + 0.045 * k, 0.715 + 0.42 * L, 0.06, 0.045)]
        rib.append(C.soft(strand(P, 9, 6, (1, 0.28)), joints(P, 3), i=i, side=k, stiff=3.5, drag=2.2, wind=0.7, heavy=0.4, out=(0, 0.2, 1)))
    return [A("ski", "ski_L", WHITE, g), A("ski_fuller", "ski_L", WHITE, join(fuller, fuller2)), A("ski_guard", "skis_sword_gold", GOLD, join(guard, at(sphere(0.042, 10, 6), (LEG, 0.69, 0.052)))),
            A("ski_grip", "skis_sword_grip", "#6B4A2B", grip), mv(A("ski_tassel", "skis_sword_tassel", RED, jn(*rib)), C)]

@item("skis", "galleon")
def _():
    c = RED; C = Chains(); g, z = ski(1.5, 0.15, 0.06, 0.34, 0.2, 0.22, 0.15); MY = 0.5
    def sail(u, v):
        s = 2 * u - 1; w = 0.072 + 0.016 * v
        return (LEG + s * w, MY + 0.018 + 0.075 * math.sin(PI * v * 0.9) * (1 - 0.5 * s * s), 0.5 - 0.35 * v + 0.02 * s * s * v)
    stripe = lambda a, b: sheet(lambda u, v: (lambda p: (LEG + (p[0] - LEG) * 1.03, p[1] + 0.001, p[2]))(sail(u, a + (b - a) * v)), 6, 3, 0.03)
    k = dict(stiff=7, drag=2, wind=0.55, heavy=0.8, limit=30, side=1); f1 = C.cloth(sail, 4, 3, [sheet(sail, 6, 8, 0.018), join(stripe(0.2, 0.38), stripe(0.6, 0.78))], out=lambda u: (0, 1, 0), **k)
    flag = lambda u, v: (LEG + 0.012 * math.sin(7 * v), MY + 0.01 + 0.2 * v, 0.64 + (u - 0.5) * 0.085 * (1 - 0.35 * v))
    fl = C.cloth(flag, 2, 4, [sheet(flag, 2, 9, 0.012)], stiff=3, drag=2, wind=1.1, heavy=0.4, side=1)
    skull = join(at(sphere(0.022, 8, 6), (LEG, MY, 0.69)))
    rail = lambda x: tube([(x, y, z(y) - 0.004) for y in (0.62, 0.48, 0.32, 0.17)], 0.013, 5, cap=1)
    figure = join(tube([(LEG, -0.7, z(-0.7)), (LEG, -0.8, z(-0.76) + 0.035), (LEG, -0.86, z(-0.76) + 0.1)], [0.034, 0.028, 0.012], 8, up=(1, 0, 0), cap=2), skull)
    return [A("ski", "ski_L", c, g), mv(A("ski_sail", "skis_galleon_stripe", WHITE, f1[0]), C), mv(A("ski_stripe", "ski_L", c, f1[1]), C),
            A("ski_mast", "skis_galleon_wood", "#8A5A3B", join(tube([(LEG, MY, 0.04), (LEG, MY, 0.69)], 0.014, 6, cap=1), at(pill(0.014, 0.19, 6, 1), (LEG, MY, 0.505), (0, 90, 0)), rail(LEG - 0.06), rail(LEG + 0.06))),
            A("ski_figurehead", "skis_galleon_gold", GOLD, figure), mv(A("ski_flag", "skis_galleon_flag", "#2B2F3D", fl[0]), C)]

def _():
    c = RED; g, z = ski(1.46, 0.15, 0.06, 0.34, 0.17, 0.22, 0.13)
    def sail(u, v):
        s = 2 * u - 1; w = 0.07 + 0.014 * v
        return (LEG + s * w, 0.475 + 0.055 * math.sin(PI * v) * (1 - 0.5 * s * s), 0.365 - 0.235 * v + 0.016 * s * s * v)
    stripe = lambda a, b: sheet(lambda u, v: (lambda p: (LEG + (p[0] - LEG) * 1.03, p[1] + 0.001, p[2]))(sail(u, a + (b - a) * v)), 6, 2, 0.03)
    flag = sheet(lambda u, v: (LEG + 0.004 + 0.07 * u, 0.465 + 0.012 * math.sin(5 * u), 0.455 - 0.045 * v * (1 - u) - 0.022 * u), 5, 2, 0.012)
    rail = lambda x: tube([(x, y, z(y) - 0.004) for y in (0.6, 0.45, 0.3, 0.17)], 0.012, 5, cap=1)
    return [A("ski", "ski_L", c, g), A("ski_sail", "ski_L", c, sheet(sail, 6, 6, 0.02)), A("ski_stripe", "skis_galleon_stripe", WHITE, stripe(0.4, 0.66)),
            A("ski_mast", "skis_galleon_wood", "#8A5A3B", join(tube([(LEG, 0.465, 0.04), (LEG, 0.465, 0.46)], 0.013, 6, cap=1), at(pill(0.012, 0.17, 6, 1), (LEG, 0.465, 0.37), (0, 90, 0)), rail(LEG - 0.058), rail(LEG + 0.058))),
            A("ski_flag", "skis_galleon_flag", "#2B2F3D", flag)]

def crystal(r, h, seg=6): return lathe([(0, 0), (r * 0.72, 0), (r, h * 0.55), (0, h)], seg)

@item("skis", "starglide")
def _():
    g, z = ski(1.68, 0.14, 0.036, 0.5, 0.17, 0.22, 0.07); lay = lambda r, y: at(star(r, 0.5, 5, 0.012), (LEG, y, z(y) + 0.004), (90, 0, 180))
    ice = join(*[put(crystal(r, h), pole(d, (LEG + x, y, z(y) - 0.02))) for x, y, r, h, d in [(0, 0.55, 0.044, 0.2, (0, 0.45, 1)), (0.03, 0.64, 0.034, 0.15, (0.35, 0.75, 1)), (-0.032, 0.63, 0.03, 0.125, (-0.4, 0.6, 1)), (0.002, 0.71, 0.03, 0.12, (0, 1.3, 1))]])
    band = lambda y: at(pill(0.016, 0.135, 8, 2), (LEG, y, z(y) - 0.003), (0, 90, 0), (0.6, 1.2, 1)); C = Chains()
    P = [(LEG, 0.79, 0.12), (LEG, 0.93, 0.15), (LEG, 1.09, 0.17), (LEG, 1.23, 0.18), (LEG, 1.36, 0.18)]
    tail = join(*[at(star(r, 0.5, 5, 0.022), (LEG + x, y, zz), (28, 0, 180 + t)) for x, y, zz, r, t in ((0, 0.98, 0.17, 0.1, 0), (0.0, 1.2, 0.19, 0.068, 14))])
    k = dict(side=1, stiff=5, drag=2, wind=0.4, heavy=0, out=(0, 0.2, 1), limit=40); stars = C.soft(tail, P, **k)
    return [A("ski", "ski_L", "#7B4FE0", g), A("ski_ice", "skis_starglide_ice", ICE, ice), A("ski_stars", "skis_starglide_ice", ICE, join(lay(0.058, 0.29), lay(0.06, -0.42), lay(0.04, -0.6))), mv(A("ski_tail", "skis_starglide_ice", ICE, stars), C),
            A("ski_bands", "skis_starglide_gold", GOLD, join(band(0.42), band(-0.28)))]

@item("skis", "twin")
def _():
    g, z = ski(1.5, 0.14, 0.036, 0.36, 0.23, 0.36, 0.23, N=24); c = "#FFC21A"
    part = lambda a, b, w, r, o=0.002: tube([(LEG + w(i / 8), a + (b - a) * i / 8, z(a + (b - a) * i / 8) + o) for i in range(9)], r, 6, (1, 0.35), up=(0, 0, 1), cap=2)
    bolt = lambda y, k: tube([(LEG + 0.03 * k, y + 0.11, z(y + 0.11) + 0.001), (LEG - 0.026 * k, y + 0.02, z(y + 0.02) + 0.001), (LEG + 0.026 * k, y - 0.005, z(y - 0.005) + 0.001), (LEG - 0.03 * k, y - 0.1, z(y - 0.1) + 0.001)], [0.006, 0.02, 0.02, 0.005], 6, (1, 0.4), cap=1)
    bar = lambda y, r=0.017: at(pill(r, 0.142, 8, 2), (LEG, y, z(y) - 0.002), (0, 90, 0), (0.5, 1.6, 1))
    return [A("ski", "ski_L", c, g), A("ski_bolts", "skis_twin_dark", "#2B2F3D", join(bolt(0.37, 1), bolt(-0.5, 1), bar(0.24, 0.012), bar(-0.33, 0.012))),
            A("ski_tips", "skis_twin_tip", "#FF6FB5", join(coat(g, lambda v: v.y > 0.5), coat(g, lambda v: v.y < -0.56)))]

@item("skis", "powder")
def _():
    g, z = ski(1.72, 0.18, 0.04, 0.62, 0.27, 0.34, 0.1, yc=-0.08, wf=lambda u: 0.72 + 0.28 * min(1, abs(u - 0.4) / 0.4) ** 1.5); c = "#1E8FFF"; C = Chains()
    def cap(a, b, k):  # white snow dripping back over the nose / tail
        L = []
        for x, d in ((-0.052, 0.02), (-0.018, 0.1), (0.018, 0.045), (0.052, 0.085)):
            n = 7; L.append(tube([(LEG + x * (1 if i else 0.6), a + (b + k * d - a) * i / n, z(a + (b + k * d - a) * i / n) + 0.001) for i in range(n + 1)], [0.014, 0.021, 0.022, 0.021, 0.02, 0.019, 0.018, 0.016], 6, (1, 0.4), cap=2))
        return join(*L)
    P = [(LEG, 0.74, 0.13, 0.012), (LEG, 0.9, 0.13, 0.026), (LEG, 1.05, 0.115, 0.03), (LEG, 1.2, 0.12, 0.028), (LEG, 1.34, 0.11, 0.008)]
    cord = C.soft(strand(P, 14, 6, (1, 0.25)), joints(P, 4), side=1, stiff=3.5, drag=2.4, wind=0.8, heavy=0.35, out=(0, 0.2, 1)); ring_ = at(sphere(0.024, 8, 5), (LEG, 0.745, 0.135))
    return [A("ski", "ski_L", c, g), A("ski_snow", "skis_powder_snow", WHITE, join(cap(-0.9, -0.5, 1), cap(0.74, 0.46, -1))), A("ski_ring", "skis_powder_cord", "#FF8A1F", ring_), mv(A("ski_cord", "skis_powder_cord", "#FF8A1F", cord), C)]

# ================= MITTENS (elbows). Wrist 0.49 m down the arm; the pole grip runs through the hand. =================
M = lambda piece, mat, col, g: (f"mitten{piece}_L", "elbow_L", mat, col, g)
HAND = 0.49

@item("mittens", "boxing")
def _():
    glove = at(sphere(0.086, 14, 9), (0, 0, -0.012), (0, 0, 0), (0.95, 1.05, 1.08)); thumb = tube([(0.02, -0.07, 0.035), (0.016, -0.094, -0.005), (0.01, -0.088, -0.04)], [0.028, 0.034, 0.028], 8, up=(1, 0, 0), cap=2)
    return [M("", "mittens", RED, arm_at(join(glove, thumb), HAND)), M("_cuff", "mittens_boxing_cuff", WHITE, arm_at(join(torus(0.052, 0.024, 16, 6, 1.35)), HAND - 0.085))]

@item("mittens", "lobster")
def _():
    big = [(-0.02, 0, 0.0, 0.05), (-0.058, 0, -0.05, 0.053), (-0.07, 0, -0.105, 0.045), (-0.046, 0, -0.16, 0.028), (-0.008, 0, -0.19, 0.01)]
    small = [(0.025, 0, 0.0, 0.04), (0.064, 0, -0.042, 0.037), (0.076, 0, -0.092, 0.03), (0.056, 0, -0.135, 0.019), (0.028, 0, -0.154, 0.008)]
    tb = lambda p: tube([tuple(1.3 * c for c in q[:3]) for q in curve(p, 7)], [1.25 * q[3] for q in curve(p, 7)], 8, (1, 1), up=(0, 1, 0), cap=2)
    C = Chains(); spot = lambda *q: arm_at(([Vector(p) for p in q], []), HAND)[0]
    ax = (0, 1, 0); one = C.chain(arm_at(tb(big), HAND), "snap", spot((-0.02, 0, 0.0), (-0.07, 0, -0.14)), i=0, side=1, axis=ax, rate=20); two = C.chain(arm_at(tb(small), HAND), "snap", spot((0.025, 0, 0.0), (0.09, 0, -0.12)), i=0, side=1, axis=(0, -1, 0), rate=30)
    teeth = C.same(arm_at(join(*[at(sphere(0.013, 6, 4), (x, 0, z)) for x, z in ((0.052, -0.075), (0.05, -0.115), (0.044, -0.15))]), HAND))
    bumps = arm_at(join(*[at(sphere(0.017, 7, 5), (x, 0.052, z)) for x, z in ((-0.03, 0.02), (0.0, 0.035), (0.03, 0.02))]), HAND)
    return [M("", "mittens", RED, arm_at(at(sphere(0.068, 12, 7), (0, 0, 0.015)), HAND)), mv(M("_claw", "mittens", RED, jn(one, two)), C),
            mv(M("_teeth", "mittens_lobster_cuff", "#F3EBDD", teeth), C), M("_cuff", "mittens_lobster_cuff", "#F3EBDD", join(bumps, arm_at(join(torus(0.05, 0.02, 14, 6, 1.2), at(torus(0.05, 0.018, 14, 6, 1.2), (0, 0, 0.034))), HAND - 0.085)))]

def _():
    big = [(-0.02, 0, 0.0, 0.05), (-0.058, 0, -0.05, 0.05), (-0.068, 0, -0.105, 0.04), (-0.042, 0, -0.155, 0.025), (-0.008, 0, -0.182, 0.01)]
    small = [(0.025, 0, 0.0, 0.04), (0.062, 0, -0.042, 0.034), (0.072, 0, -0.088, 0.027), (0.052, 0, -0.128, 0.017), (0.028, 0, -0.146, 0.008)]
    tb = lambda p: tube([tuple(1.25 * c for c in q[:3]) for q in curve(p, 7)], [1.2 * q[3] for q in curve(p, 7)], 8, (1, 1), up=(0, 1, 0), cap=2)
    return [M("", "mittens", RED, arm_at(join(at(sphere(0.064, 12, 7), (0, 0, 0.015)), tb(big), tb(small)), HAND)),
            M("_cuff", "mittens_lobster_cuff", "#F3EBDD", arm_at(join(torus(0.05, 0.02, 14, 6, 1.2), at(torus(0.05, 0.018, 14, 6, 1.2), (0, 0, 0.034))), HAND - 0.085))]

# ================= BOOTS (ankles). Sole on the ski top (z 0.032). =================
def shoe(p, n=9, seg=12, flat=(1, 1)):
    q = curve(p, n); return warp(tube([a[:3] for a in q], [a[3] for a in q], seg, flat, up=(0, 0, 1)), lambda v: (v.x + LEG, v.y, max(0.034, v.z)))

@item("boots", "sneaker")
def _():
    c = "#1E8FFF"; b = shoe([(0, 0.07, 0.105, 0.068), (0, 0.0, 0.112, 0.076), (0, -0.09, 0.098, 0.078), (0, -0.165, 0.085, 0.07)])
    sole = warp(tube([(0, 0.09, 0.052), (0, 0.0, 0.052), (0, -0.1, 0.052), (0, -0.185, 0.054)], [0.07, 0.08, 0.084, 0.076], 10, (1.05, 0.3), cap=3), lambda v: (v.x + LEG, v.y, v.z))
    toe = at(sphere(0.066, 12, 6), (LEG, -0.2, 0.078), (-12, 0, 0), (1.08, 0.78, 0.62)); tab = at(sphere(0.034, 8, 5), (LEG, 0.135, 0.135), (0, 0, 0), (1, 0.55, 1.2))
    return [A("boot", "boot_L", c, join(b, at(torus(0.062, 0.026, 16, 6, 1.2), (LEG, 0.02, 0.178), (6, 0, 0)))), A("boot_sole", "boots_sneaker_white", WHITE, join(sole, toe, tab))]

@item("boots", "clown")
def _():
    C = Chains(); c = RED; b = shoe([(0, 0.07, 0.1, 0.066), (0, -0.02, 0.105, 0.074), (0, -0.14, 0.09, 0.064), (0, -0.24, 0.1, 0.075), (0, -0.33, 0.112, 0.092), (0, -0.385, 0.108, 0.07)], 11)
    frill = warp(at(torus(0.076, 0.03, 24, 6), (LEG, -0.014, 0.19), (0, 0, 0), (1, 1.2, 1)), lambda v: (v.x, v.y, v.z + 0.013 * math.cos(6 * math.atan2(v.y, v.x - LEG))))
    return [A("boot", "boot_L", c, b), A("boot_puff", "boots_clown_puff", WHITE, join(frill, at(sphere(0.034, 10, 6), (LEG, 0.135, 0.125)))), mv(A("boot_pompom", "boots_clown_puff", WHITE, C.soft(at(sphere(0.056, 12, 7), (LEG, -0.335, 0.262)), [(LEG, -0.335, 0.18), (LEG, -0.335, 0.265)], side=1, stiff=15, drag=1.6, wind=0.5, heavy=1.2, limit=42)), C)]

@item("boots", "moonboot")
def _():
    c = "#7B4FE0"; leg_ = at(lathe(bulges([0.034, 0.13, 0.222], [0.098, 0.1], 0.02, 3, 0.8), 16), (LEG, 0.012, 0), (0, 0, 0), (0.95, 1.08, 1)); toe = warp(at(sphere(0.092, 14, 8), (LEG, -0.12, 0.085), (0, 0, 0), (0.95, 1.15, 0.85)), lambda v: (v.x, v.y, max(0.034, v.z)))
    fluff = warp(at(torus(0.08, 0.034, 20, 7), (LEG, -0.022, 0.226), (4, 0, 0), (1, 1.28, 1)), lambda v: (v.x, v.y, v.z + 0.006 * math.cos(7 * math.atan2(v.y, v.x - LEG))))
    return [A("boot", "boot_L", c, join(leg_, toe)), A("boot_fluff", "boots_moonboot_fluff", WHITE, fluff)]

@item("boots", "pixie")
def _():
    C = Chains(); c = "#18B25E"; b = shoe([(0, 0.075, 0.1, 0.066), (0, -0.02, 0.11, 0.078), (0, -0.13, 0.088, 0.066), (0, -0.23, 0.076, 0.044), (0, -0.3, 0.105, 0.032), (0, -0.325, 0.175, 0.024), (0, -0.28, 0.225, 0.016)], 14)
    bell = C.soft(join(tube([(LEG, -0.28, 0.23), (LEG, -0.265, 0.2)], 0.009, 5), at(sphere(0.038, 10, 6), (LEG, -0.258, 0.178))), [(LEG, -0.282, 0.232), (LEG, -0.258, 0.165)], side=1, stiff=8, drag=1.2, wind=0.5, heavy=1.2, limit=55)
    def collar(u, v):
        a = TAU * u; k = abs(((u * 6) % 1) * 2 - 1); r = 0.074 + (0.05 + 0.012 * (1 - k)) * v
        return (LEG + r * math.cos(a), 0.0 + r * math.sin(a), 0.225 - (0.02 + 0.075 * (1 - k)) * v ** 1.2)
    return [A("boot", "boot_L", c, b), A("boot_collar", "boots_pixie_collar", RED, sheet(collar, 24, 2, 0.018, True)), A("boot_heel", "boots_pixie_bell", GOLD, at(sphere(0.026, 8, 5), (LEG, 0.132, 0.13))), mv(A("boot_bell", "boots_pixie_bell", GOLD, bell), C)]

# ================= POLES (hands). Straight down from the mitten at x 0.288: grip z 0.89-0.75, tip z -0.19. =================
P = lambda piece, mat, col, g: (f"pole_{piece}_L", "hand_L", mat, col, g)
PX = 0.288
def down(g, z): return at(g, (PX, 0, z))
def shaft(r, top, bottom, seg=8): return down(pill(r, top - bottom, seg, 2), (top + bottom) / 2)
GRIP = down(pill(0.024, 0.14, 8, 2), 0.818)

@item("poles", "bauble")
def _():
    c = RED; C = Chains(); rib = []
    for i, (k, L) in enumerate(((1, 1.0), (-1, 0.8))):
        R = [(PX + 0.008 * k, 0.016, 0.66, 0.012), (PX + 0.03 * k, 0.05, 0.62, 0.026), (PX + 0.045 * k, 0.08, 0.66 - 0.14 * L, 0.028), (PX + 0.05 * k, 0.1, 0.66 - 0.25 * L, 0.024)]
        rib.append(C.soft(strand(R, 8, 6, (1, 0.28), (0, 1, 0)), joints(R, 3), i=i, side=k, stiff=3, drag=2.2, wind=0.9, heavy=0.7))
    bow = join(*[at(sphere(0.034, 9, 6), (PX + 0.036 * k, 0.02, 0.672), (0, -24 * k, 0), (1.25, 0.6, 0.8)) for k in (1, -1)], at(sphere(0.02, 8, 5), (PX, 0.022, 0.666)))
    return [mv(P("ribbon", "poles_bauble_bow", "#18B25E", jn(*rib)), C), P("bow", "poles_bauble_bow", "#18B25E", bow), P("grip", "poles", c, join(GRIP, shaft(0.013, 0.858, -0.19), down(sphere(0.066, 14, 8), -0.095))),
                     P("ring", "poles_bauble_band", WHITE, join(*[down(torus(q, 0.014, 14, 6, 1.1), z) for q, z in ((0.06, -0.095), (0.013, 0.2), (0.013, 0.32), (0.013, 0.44))]))]

@item("poles", "trident")
def _():
    c = "#1E8FFF"; side = [(PX + 0.0, 0, -0.005), (PX + 0.05, 0, -0.012), (PX + 0.078, 0, -0.06), (PX + 0.07, 0, -0.15)]
    q = curve([(*p, w) for p, w in zip(side, (0.017, 0.018, 0.018, 0.012))], 7); arm = tube([p[:3] for p in q], [p[3] for p in q], 7, up=(0, 1, 0), cap=2)
    other = ([Vector((2 * PX - v.x, v.y, v.z)) for v in arm[0]], [f[::-1] for f in arm[1]])
    barb = lambda x, z: put(cone(0.03, 0, 0.065, 0.005, 7, 1), Matrix.Translation((x, 0, z)) @ Euler((PI, 0, 0)).to_matrix().to_4x4())
    return [P("grip", "poles", c, join(GRIP, shaft(0.014, 0.858, 0.0))), P("prongs", "poles_trident_gold", GOLD, join(shaft(0.017, 0.02, -0.17, 7), arm, other, barb(PX, -0.17), barb(PX + 0.068, -0.155), barb(PX - 0.068, -0.155), down(sphere(0.032, 10, 6), 0.012)))]

@item("poles", "broom")
def _():
    sweep = lathe([(0, 0.13), (0.028, 0.125), (0.036, 0.08), (0.075, 0.0), (0.108, -0.09), (0.112, -0.135), (0.09, -0.15), (0, -0.135)], 16)
    sweep = warp(sweep, lambda v: (v.x * (1 + 0.07 * math.cos(8 * math.atan2(v.y, v.x))), v.y * (1 + 0.07 * math.cos(8 * math.atan2(v.y, v.x))) * 0.8, v.z))
    C = Chains(); brush = C.soft(down(sweep, -0.04), [(PX, 0, 0.05), (PX, 0, -0.06), (PX, 0, -0.19)], side=1, stiff=13, drag=2.2, wind=0.9, heavy=0.4, limit=20)
    return [P("grip", "poles_broom_wood", "#A0643A", join(GRIP, shaft(0.016, 0.858, 0.1))), mv(P("bristle", "poles", "#7B4FE0", brush), C), P("twine", "poles_broom_twine", "#E2C27A", join(down(torus(0.036, 0.014, 12, 6), 0.045), down(torus(0.042, 0.013, 12, 6), 0.02)))]

# ================= HAIR (neck). The bare head plus hair that stays under every helmet. =================
def head(*hair):
    def tuck(v):  # under the hats (above the strap) keep it as slim as the head
        t = max(0, min(1, (v.z - 1.54) / 0.035)); r = math.hypot(v.x, v.y - 0.01) or 1; k = 1 - t * (1 - min(1, 0.14 / r))
        return (v.x * k, 0.01 + (v.y - 0.01) * k, v.z - 0.012 * t)
    cap = warp(at(sphere(0.15, 18, 12), (0, 0.03, 1.568)), tuck)  # set well back, so it meets the face in one clean line
    return [H("head", "skin", "#F2B98F", at(sphere(0.145, 14, 8), (0, 0, 1.56))), H("hair", "hair", "#7A3E22", join(cap, *hair))]

@item("head", "bun")
def _(): return head(at(sphere(0.064, 12, 8), (0, 0.212, 1.49)))

@item("head", "braid")
def _():
    P = [(0, 0.16, 1.5, 0.046), (0, 0.235, 1.5, 0.054), (0, 0.3, 1.45, 0.054), (0, 0.335, 1.37, 0.05), (0, 0.35, 1.28, 0.045), (0, 0.355, 1.2, 0.038)]; C = Chains()
    beads = [at(sphere(p[3], 10, 6), (0.009 * (-1) ** i, p[1], p[2]), (-30, 0, 0), (1.12, 1, 0.95)) for i, p in enumerate(curve(P, 8))]
    k = dict(stiff=3.5, drag=2.2, wind=0.75, heavy=1, out=(0, 1, 0), over=0.12); plait = C.soft(join(*beads, at(cone(0.036, 0.012, 0.085, 0.01, 8, 1), (0, 0.357, 1.1), (180, 0, 0))), joints(P, 4), **k)
    tie = C.same(at(torus(0.028, 0.015, 12, 6, 1.3), (0, 0.356, 1.155)))
    return head() + [mv(H("hair_braid", "hair", "#7A3E22", plait), C), mv(H("hair_tie", "hair_braid_tie", "#FF6FB5", tie), C)]

def _():
    q = curve([(0, 0.16, 1.5, 0.046), (0, 0.24, 1.505, 0.052), (0, 0.32, 1.475, 0.05), (0, 0.38, 1.415, 0.044), (0, 0.41, 1.34, 0.037)], 5)
    beads = [at(sphere(p[3], 10, 6), (0.006 * (-1) ** i, p[1], p[2]), (-40, 0, 0), (1.1, 1, 0.95)) for i, p in enumerate(q)]
    return head(*beads, at(cone(0.034, 0.012, 0.075, 0.01, 8, 1), (0, 0.428, 1.262), (172, 0, 0))) + [H("hair_tie", "hair_braid_tie", "#FF6FB5", at(torus(0.027, 0.013, 12, 6), (0, 0.42, 1.302), (-12, 0, 0)))]

@item("head", "puffs")
def _():
    C = Chains(); first = C.soft(at(sphere(0.088, 14, 8), (0.168, 0.075, 1.455)), [(0.09, 0.065, 1.48), (0.18, 0.076, 1.45)], side=1, stiff=15, drag=1.7, wind=0.6, heavy=1.1, limit=32, out=(1, 0, 0))
    return head() + [mv(H("hair_puffs", "hair", "#7A3E22", jn(first, *C.flip([first], 0))), C), H("hair_ties_L", "hair_puffs_tie", "#FFC21A", at(torus(0.04, 0.016, 12, 6, 1.2), (0.108, 0.068, 1.474), (0, 70, 0)))]

def _(): return head(*[at(sphere(0.078, 14, 8), (k * 0.15, 0.075, 1.45)) for k in (1, -1)])

@item("head", "mullet")
def _():
    C = Chains()
    def fall(u, v):
        a = (u - 0.5) * 2 * math.radians(80); k = abs(((u * 5) % 1) * 2 - 1); r = 0.14 + 0.085 * v ** 1.6
        return (r * math.sin(a), 0.012 + r * math.cos(a), 1.51 - (0.13 + 0.06 * (1 - k)) * v)
    g = C.cloth(fall, 7, 3, [sheet(fall, 20, 6, 0.034)], out=lambda u: (math.sin((u - 0.5) * 2.8), math.cos((u - 0.5) * 2.8), 0), stiff=8, drag=2.2, wind=0.9, heavy=0.7, limit=60, over=0.2)
    return head() + [mv(H("hair_fall", "hair", "#7A3E22", g[0]), C)]

def _():
    def fall(u, v):
        a = (u - 0.5) * 2 * math.radians(88); k = abs(((u * 5) % 1) * 2 - 1); r = 0.14 + 0.075 * v ** 1.6
        return (r * math.sin(a), 0.012 + r * math.cos(a), 1.51 - (0.085 + 0.045 * (1 - k)) * v)
    return head(sheet(fall, 20, 4, 0.034))

@item("head", "female")
def _():
    P = [(0, 0.15, 1.52, 0.032), (0, 0.22, 1.53, 0.056), (0, 0.285, 1.48, 0.07), (0, 0.32, 1.39, 0.066), (0, 0.33, 1.29, 0.048), (0, 0.345, 1.2, 0.01)]; C = Chains()
    tail = C.soft(strand(P, 11, 9, (1, 0.8), (1, 0, 0)), joints(P, 4), stiff=4, drag=2.2, wind=0.8, heavy=0.8, out=(0, 1, 0), over=0.1)
    return head() + [mv(H("hair_tail", "hair", "#7A3E22", tail), C), H("hair_tie", "hair_female_tie", "#FF6FB5", at(torus(0.036, 0.016, 14, 6, 1.2), (0, 0.178, 1.524), (82, 0, 0)))]

# ================= YETI (streak rewards: never in globes). =================
FUR = "#79C8F2"
def tuft(p, d, L, r, droop=0.35, seg=5):
    """A pointed lock of fur from p, in direction d, its tip hanging."""
    p = Vector(p); d = Vector(d).normalized(); q = p + d * L * 0.5 + Vector((0, 0, -droop * L * 0.2)); t = p + d * L * 0.85 + Vector((0, 0, -droop * L * 0.75))
    return strand([(*(p - d * 0.02), r * 0.8), (*q, r), (*t, r * 0.08)], 5, seg, (1, 0.6), (d.y, -d.x, 0.01), cap=1), [tuple(p), tuple(q), tuple(t)]

@item("helmet", "yeti")
def _():
    C = Chains(); still, loose = [], []
    for k, (lat, n, L, r, off) in enumerate([(62, 7, 0.1, 0.05, 0), (38, 11, 0.115, 0.05, 0.5), (16, 13, 0.13, 0.05, 0)]):
        for i in range(n):
            lon = -118 + 236 * (i + off) / (n - 1 + 2 * off) if lat < 60 else 360 * i / n
            p, m = on_dome(lat, lon, -0.012); g, J = tuft(p, m + Vector((0, 0.25, -0.75)), L * (1 + 0.16 * math.sin(i * 2.4 + k)), r)
            if lat == 16: loose.append(C.soft(g, [J[0], J[2]], i=i, side=0, stiff=12, drag=2.4, wind=0.8, heavy=0.7, limit=40, out=(m.x, m.y, 0)))
            else: still.append(g)
    quiff = []
    for i, (x, y, L, r) in enumerate([(0, -0.02, 0.2, 0.05), (0.045, 0.0, 0.16, 0.042), (-0.045, 0.01, 0.17, 0.042), (0.0, 0.05, 0.16, 0.046)]):
        P = [(x, y - 0.02, 1.745, r), (x * 1.5, y + 0.0, 1.745 + L * 0.62, r * 0.92), (x * 2.1, y + 0.09, 1.745 + L, r * 0.1)]
        quiff.append(C.soft(strand(P, 7, 6), [P[0][:3], P[1][:3], P[2][:3]], i=i, stiff=11, drag=1.9, wind=0.8, heavy=0.8, limit=42))
    horn = strand([(0.085, -0.03, 1.715, 0.044), (0.15, -0.045, 1.775, 0.04), (0.185, -0.055, 1.85, 0.029), (0.165, -0.065, 1.925, 0.006)], 9, 9, up=(0, 1, 0))
    bands = [put(torus(r, 0.008, 12, 5), pole(d, p)) for p, d, r in (((0.135, -0.043, 1.76), (0.75, 0, 0.66), 0.042), ((0.17, -0.05, 1.81), (0.45, 0, 0.9), 0.035))]
    brow = tube([(-0.14, -0.085, 1.672), (-0.085, -0.142, 1.695), (0, -0.158, 1.682), (0.085, -0.142, 1.695), (0.14, -0.085, 1.672)], [0.03, 0.04, 0.034, 0.04, 0.03], 8, cap=2)
    eye = lambda k: at(sphere(0.044, 12, 8), (0.052 * k, -0.118, 1.752), (0, 0, 0), (1, 0.8, 1.12)); pupil = lambda k: at(sphere(0.02, 9, 6), (0.047 * k, -0.15, 1.748), (0, 0, 0), (1, 0.6, 1.2))
    fang = lambda k: at(cone(0.017, 0.002, 0.05, 0.004, 7, 1), (0.085 * k, -0.152, 1.642), (186, 0, 0))
    return [H("helmet", "helmet", FUR, dome()), H("helmet_fur", "helmet", FUR, join(*still, brow)), mv(H("helmet_locks", "helmet", FUR, jn(*loose, *quiff)), C),
            H("helmet_horn_L", "helmet_yeti_horn", "#4B5670", horn), H("helmet_rings_L", "helmet_yeti_horn2", "#8A97B5", join(*bands)),
            H("helmet_eyes", "helmet_yeti_white", WHITE, join(eye(1), eye(-1), fang(1), fang(-1))), H("helmet_pupils", "helmet_yeti_pupil", NAVY, join(pupil(1), pupil(-1)))]

@item("jacket", "yeti")
def _():
    C = Chains(); prof = [(0, 0.8), (0.12, 0.802), (0.196, 0.84), (0.212, 0.95), (0.214, 1.1), (0.212, 1.24), (0.19, 1.34), (0.13, 1.41), (0, 1.43)]
    def rad_(z):
        for (r0, z0), (r1, z1) in zip(prof[1:], prof[2:]):
            if z <= z1: return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
        return 0.13
    still, loose = [], []
    for k, (z, n, L, r) in enumerate([(1.33, 9, 0.14, 0.055), (1.2, 10, 0.15, 0.058), (1.07, 11, 0.16, 0.058), (0.94, 12, 0.19, 0.056)]):
        for i in range(n):
            a = math.radians(-128 + 256 * (i + 0.5 * (k % 2)) / (n - 0.5)); m = Vector((math.sin(a), math.cos(a), 0)); p = Vector((1.02 * rad_(z) * m.x, 0.83 * rad_(z) * m.y, z)) - m * 0.01
            g, J = tuft(p, m * 0.62 + Vector((0, 0, -1)), L * (1 + 0.15 * math.sin(i * 2.1 + k * 1.7)), r, 0.2)
            if k >= 2: loose.append(C.soft(g, [J[0], J[2]], i=i, side=0, stiff=11 if k == 2 else 8, drag=2.4, wind=0.75, heavy=0.7, limit=45, out=(m.x, m.y, 0)))
            else: still.append(g)
    body = at(lathe(prof, 20), scale=(1.02, 0.83, 1)); belly = chest(puff([(0.135 * math.cos(TAU * k / 20), 0.2 * math.sin(TAU * k / 20) + 1.1) for k in range(20)], 0.03, 0.02, 0.85, centre=(0, 1.1)), 0.004)
    cuffs = arm_at(join(*[tuft((0.052 * math.cos(a), 0.052 * math.sin(a), 0.05), (0.75 * math.cos(a), 0.75 * math.sin(a), -1), 0.11, 0.032, 0.1)[0] for a in [TAU * k / 8 for k in range(8)]]), 0.4)
    shoulder = arm_at(join(*[tuft((0.064 * math.cos(a), 0.064 * math.sin(a), 0.04), (0.7 * math.cos(a), 0.7 * math.sin(a), -1), 0.13, 0.036, 0.1)[0] for a in [TAU * k / 8 for k in range(8)]]), 0.08)
    collar = warp(at(torus(0.118, 0.05, 26, 8, 0.95), (0, 0.012, 1.405), (-8, 0, 0)), lambda v: (v.x * (1 + 0.07 * math.cos(9 * math.atan2(v.y, v.x))), v.y * (1 + 0.07 * math.cos(9 * math.atan2(v.y, v.x))), v.z + 0.012 * math.sin(9 * math.atan2(v.y, v.x))))
    tail = C.soft(join(at(sphere(0.062, 10, 7), (0, 0.235, 0.9)), tuft((0, 0.25, 0.9), (0, 1, 0.1), 0.12, 0.05)[0]), [(0, 0.17, 0.92), (0, 0.26, 0.9)], stiff=14, drag=1.7, wind=0.5, limit=35)
    return [B("jacket_body", "jacket", FUR, body), B("jacket_body_fur", "jacket", FUR, join(*still)), mv(B("jacket_body_locks", "jacket", FUR, jn(*loose)), C), mv(B("jacket_body_tail", "jacket_yeti_white", WHITE, tail), C),
            B("jacket_body_belly", "jacket_yeti_white", WHITE, belly), B("jacket_body_collar", "jacket_yeti_white", WHITE, collar),
            *sleeves(FUR, 0.07, 0.062), ("sleeve_upper_fur_L", "shoulder_L", "jacket", FUR, shoulder), ("sleeve_lower_fur_L", "elbow_L", "jacket_yeti_white", WHITE, cuffs)]

# ================= PHOENIX (the supporter pack). Materials ending _fire / _core burn in the game (render/finishes.ts). =================
PLUM, FIRE, CORE = "#4A1038", "#FF5A14", "#FFD23A"
def lick_path(base, d, L, bend, n=7):
    b, d, k = Vector(base), Vector(d).normalized(), Vector(bend)
    return [b + d * L * t + k * L * (t ** 2.2 - 0.25 * math.sin(PI * t)) for t in [i / (n - 1) for i in range(n)]]
def lick(base, d, L, r, bend=(0, 0, 0.18), up=(0, 1, 0), flat=0.42, seg=6, w=(0.72, 1, 0.97, 0.84, 0.62, 0.36, 0.05)):
    """One flame: a flat blade from base towards d (length L), fattest low down, its tip curling by bend."""
    return tube(lick_path(base, d, L, bend), [r * k for k in w], seg, (1, flat), up, cap=1)
FEATHER = (0.55, 0.85, 1, 1, 0.9, 0.62, 0.08)
def burn(C, role, base, d, L, r, bend=(0, 0, 0.18), up=(0, 1, 0), flat=0.42, i=0, side=0, on="", inner=0.6, out=(0, 0, 0), w=None):
    """A flame that moves: (outer, hot inner), both on one chain of joints."""
    k = {"w": w} if w else {}; path = lick_path(base, d, L, bend)
    o = C.chain(lick(base, d, L, r, bend, up, flat, **k), role, [path[0], path[2], path[4], path[6]], i, side, on)
    b = Vector(base) + Vector(out)
    return o, C.same(lick(b, d, L * inner, r * 0.6, Vector(bend) * 0.8, up, flat if Vector(out).length else flat * 2.4, **k))
def flames(u, n, seed=0):
    """Height 0..1 of a band of n flame tips at u (0..1 round): leaning, uneven points."""
    k = (u * n) % 1; i = int(u * n) % n
    t = k / 0.62 if k < 0.62 else (1 - k) / 0.38
    return t ** 1.5 * (1 if (i + seed) % 2 else 0.62)

CRIMSON = "#B3202C"
def plume(p, d, L, r, n, droop=0.0, seg=5, bow=0.25):
    """A flat pointed feather lying on something: from p towards d, its face along n, the tip lifting off by bow."""
    p, d, n = Vector(p), Vector(d).normalized(), Vector(n).normalized()
    P = [p + d * L * t + n * L * bow * (t * t - 0.35 * t) + Vector((0, 0, -droop * L * t * t)) for t in (0, 0.2, 0.45, 0.7, 0.88, 1)]
    return tube(P, [r * k for k in (0.6, 0.92, 1, 0.82, 0.5, 0.05)], seg, (1, 0.3), n, cap=1)
def on_body(deg, z, lift=0.0, r=0.19, sx=1.05, sy=0.8):
    """Point and outward normal on the classic body. deg 0 = front, 90 = left."""
    a = math.radians(deg); dz = max(0, abs(z - 1.11) - 0.12); rr = math.sqrt(max(1e-4, r * r - dz * dz))
    n = Vector((math.sin(a) / sx, -math.cos(a) / sy, (z - 1.11) / r * 0.8 if dz else 0)).normalized()
    return Vector((sx * rr * math.sin(a), -sy * rr * math.cos(a), z)) + n * lift, n

@item("jacket", "phoenix")
def _():
    C = Chains(); fire, core = [], []
    def collar(u, v):
        a = (u - 0.5) * 2 * math.radians(125); r = 0.112 + 0.075 * v
        return (r * math.sin(a), 0.015 + r * math.cos(a), 1.385 + (0.05 + 0.1 * abs(((u * 7) % 1) * 2 - 1) + 0.035 * math.cos(a / 1.5)) * v)
    fire += [sheet(collar, 28, 2, 0.024)]
    # The wings, spread: upper arm S-E, forearm E-W, long feathers on the hand, shorter ones back along the arm.
    S, E, W, T = Vector((0.045, 0.165, 1.22)), Vector((0.23, 0.2, 1.4)), Vector((0.5, 0.215, 1.45)), Vector((0.62, 0.22, 1.5))
    wf, wc = [], []
    arm = [p for p in curve([tuple(S), tuple(E), tuple(W), tuple(T)], 10)]
    wf.append(C.chain(tube(arm, [0.05, 0.056, 0.06, 0.062, 0.06, 0.058, 0.056, 0.052, 0.046, 0.03], 7, (1, 0.8), (0, 1, 0), cap=1), "arm", [S, E, W], 0, 1))
    rows = [("hand", W.lerp(T, 0.9), 66, 0.5), ("hand", W.lerp(T, 0.75), 48, 0.6), ("hand", W.lerp(T, 0.5), 30, 0.64), ("hand", W.lerp(T, 0.25), 12, 0.62), ("hand", W, -6, 0.57),
            ("fore", E.lerp(W, 0.78), -24, 0.5), ("fore", E.lerp(W, 0.5), -41, 0.45), ("fore", E.lerp(W, 0.2), -57, 0.41),
            ("upper", S.lerp(E, 0.85), -72, 0.37), ("upper", S.lerp(E, 0.45), -86, 0.32)]
    for i, (on, b, deg, L) in enumerate(rows):
        a = math.radians(deg); d = (math.cos(a), 0.04, math.sin(a)); lean = Vector((-math.sin(a), 0, math.cos(a))) * 0.13
        o, h = burn(C, "feather", b + Vector((0, 0.012 * (i % 2), 0)), d, L, 0.068, lean, flat=0.3, i=i, side=1, on=on, inner=0.58, out=(0, 0.03, 0), w=FEATHER)
        wf.append(o); wc.append(h)
    nf = len(wf); R = C.flip(wf + wc, 0); fire += wf + R[:nf]; core += wc + R[nf:]
    for i, (k, L) in enumerate(((1, 0.44), (-1, 0.44), (0, 0.58))):
        o, h = burn(C, "tail", (k * 0.05, 0.15, 0.95), (k * 0.4, 0.62, -0.8), L, 0.052, (0, 0.3, 0.16), (0, 0.8, 0.6), i=i, side=k, inner=0.55, out=(0, 0.022, 0.015))
        fire.append(o); core.append(h)
    # The armour: a mantle of feathers round the shoulders, a gold phoenix on the chest, a belt with feathers.
    dark, gold = [], []
    for z, n, span, L, r in ((1.25, 10, 112, 0.17, 0.056), (1.325, 8, 108, 0.12, 0.05)):
        for i in range(n):
            deg = -span + 2 * span * i / (n - 1); p, m = on_body(deg, z, 0.004)
            if z < 1.3 and abs(deg) < 40: continue  # room for the emblem
            (dark if z < 1.3 else gold).append(plume(p, Vector((0.35 * m.x, 0.2 * m.y, -1)), L * (1 - 0.18 * abs(deg) / span), r, m, bow=0.16))
    for i in range(13):
        deg = -150 + 300 * i / 12; p, m = on_body(deg, 0.955, 0.012); front = max(0, math.cos(math.radians(deg)))
        (fire if i % 2 else dark).append(plume(p, m * 0.55 + Vector((0, 0, -1)), 0.2 - 0.09 * front, 0.05, m, bow=0.12))
    belt = lambda z, r, k: [(1.05 * k * math.sin(TAU * i / 28), -0.8 * k * math.cos(TAU * i / 28), z - 0.018 * max(0, math.cos(TAU * i / 28)) ** 6) for i in range(28)]
    gold.append(tube(belt(0.972, 0, 0.202), 0.019, 6, (0.7, 1.35), closed=True))
    emblem = [chest(tube([(x, 0, z) for x, z in curve(P, 6)], R, 6, (1, 0.5), (0, 1, 0), cap=1), 0.026) for P, R in (
        ([(0.012, 1.1), (0.07, 1.115), (0.12, 1.165), (0.128, 1.235)], [0.02, 0.027, 0.029, 0.026, 0.018, 0.003]),
        ([(0.01, 1.06), (0.05, 1.062), (0.092, 1.085), (0.12, 1.13)], [0.016, 0.022, 0.024, 0.02, 0.013, 0.003]))]
    gold += emblem + [mirror(g) for g in emblem]
    gold.append(chest(tube([(0, 0, 1.2), (0, 0, 1.16), (0, 0, 1.1), (0, 0, 1.015)], [0.014, 0.03, 0.03, 0.004], 6, (1, 0.6), (0, 1, 0), cap=1), 0.032))
    gem = lambda z, r: chest(puff([(0, z - 1.3 * r), (r * 0.8, z), (0, z + 1.3 * r), (-r * 0.8, z)], 0.02, 0.01, 0.7, centre=(0, z)), 0.046)
    core += [gem(1.128, 0.03), at(gem(0.965, 0.032), (0, -0.012, 0))]
    # Shoulders: three feathers laid over each other down the arm. Forearms: a gold cuff with fins swept back.
    out = Vector((math.cos(math.radians(10.3)), 0, math.sin(math.radians(10.3))))
    def pad(d, L, r, lift, spread):
        g = [plume((0.062 * math.sin(math.radians(q)) + 0, 0.062 * math.cos(math.radians(q)), -d), (0.3 * math.sin(math.radians(q)), 0.3 * math.cos(math.radians(q)), -1), L, r, (math.sin(math.radians(q)), math.cos(math.radians(q)), 0.1), bow=lift) for q in spread]
        return arm_at(join(*g), 0.0)
    shoulder_dark = pad(0.03, 0.17, 0.05, 0.2, (20, 62, 104, 146)); shoulder_gold = join(pad(-0.025, 0.13, 0.05, 0.16, (35, 90, 145)), arm_at(at(sphere(0.07, 12, 7), scale=(1, 1, 0.75)), 0.005))
    fins = arm_at(join(*[plume((0.056 * math.cos(q), 0.056 * math.sin(q), -0.05 + 0.02 * k), (0.62 * math.cos(q), 0.62 * math.sin(q), 1), 0.2 - 0.025 * k, 0.034, (math.cos(q), math.sin(q), 0), bow=0.1) for k, q in ((0, 0.0), (1, 0.75), (1, -0.75), (2, 1.5), (2, -1.5))]), 0.37)
    cuffs = join(arm_at(torus(0.058, 0.015, 14, 6, 1.5), 0.425), arm_at(torus(0.061, 0.011, 14, 6, 1.3), 0.3))
    return [trunk(PLUM), (*B("jacket_body_fire", "jacket_phoenix_fire", FIRE, jn(*fire)), C), (*B("jacket_body_core", "jacket_phoenix_core", CORE, jn(*core)), C),
            B("jacket_body_plumes", "jacket_phoenix_plume", CRIMSON, join(*dark)), B("jacket_body_gold", "jacket_phoenix_gold", GOLD, join(*gold)),
            *sleeves(PLUM, 0.068, 0.06), ("sleeve_upper_plumes_L", "shoulder_L", "jacket_phoenix_plume", CRIMSON, shoulder_dark), ("sleeve_upper_gold_L", "shoulder_L", "jacket_phoenix_gold", GOLD, shoulder_gold),
            ("sleeve_lower_fire_L", "elbow_L", "jacket_phoenix_fire", FIRE, fins), ("sleeve_lower_gold_L", "elbow_L", "jacket_phoenix_gold", GOLD, cuffs)]

@item("helmet", "phoenix")
def _():
    # A raptor's war helmet: gold brows running into a short hooked beak, narrow burning eyes, a swept-back crest.
    C = Chains(); fire, core = [], []
    for i, (lat, lon, L, r, up) in enumerate([(66, 180, 0.3, 0.05, 0.62), (88, 0, 0.42, 0.06, 0.5), (64, 0, 0.47, 0.062, 0.3), (40, 0, 0.42, 0.058, 0.06), (16, 0, 0.32, 0.05, -0.2)]):
        p, n = on_dome(lat, lon, -0.03); o, h = burn(C, "crest", p, (0, 1, up), L, r, (0, 0.04, 0.26), (1, 0, 0), 0.55, i=i, inner=0.6); fire.append(o); core.append(h)
    first = len(C.list); side = []
    for i, (lat, lon, z, L, r) in enumerate(((52, 62, 0.42, 0.33, 0.044), (30, 66, 0.16, 0.3, 0.042))):
        b = on_dome(lat, lon, -0.016)[0]; d = (0.3, 1, z); bend = (0.06, 0, 0.26); path = lick_path(b, d, L, bend)
        side.append(C.chain(lick(b, d, L, r, bend, (1, 0, 0), 0.6), "crest", [path[0], path[2], path[4], path[6]], i + 5, 1))
    fire += side + C.flip(side, first)
    # Gold: the brow ridge (from the beak up and back over the eye), the keel up the middle, three blades at the temple.
    def along_dome(P, lift=0.0): return [(*on_dome(lat, lon, lift)[0], r) for lat, lon, r in P]
    brow = strand(along_dome([(17, 178, 0.026), (22, 163, 0.03), (33, 145, 0.029), (43, 122, 0.022), (48, 96, 0.006)], 0.008), 10, 7, (1, 0.75), cap=1)
    blades = []
    for lat, L, up in ((34, 0.25, 0.36), (19, 0.23, 0.14), (4, 0.18, -0.08)):
        p, n = on_dome(lat, 112, 0.006); blades.append(plume(p, (0.2, 1, up), L, 0.036, n, bow=0.22))
    keel = strand(along_dome([(20, 180, 0.03), (40, 180, 0.027), (62, 180, 0.021), (82, 180, 0.006)], 0.004), 8, 7, (1, 0.8), (0, 1, 1), cap=1)
    bx, by, bz = on_dome(15, 180, -0.02)[0]
    beak = strand([(0, by + 0.01, bz + 0.014, 0.046), (0, by - 0.04, bz + 0.006, 0.037), (0, by - 0.07, bz - 0.014, 0.022), (0, by - 0.078, bz - 0.044, 0.003)], 8, 8, (1, 0.8), (0, 0, 1), cap=2)
    def eye(u, v):
        lat = -1 + 20 * u; h = 13 * math.sin(PI * min(1, u * 0.96 + 0.04)) ** 0.7
        return on_dome(lat + h * (v - 0.35), 165 - 42 * u, 0.008)[0]
    socket = lambda u, v: on_dome(-1 + 21 * u + 24 * (v - 0.4), 170 - 52 * u, 0.002)[0]
    return [H("helmet", "helmet", PLUM, dome()), (*H("helmet_crest", "helmet_phoenix_fire", FIRE, jn(*fire)), C), (*H("helmet_crestcore", "helmet_phoenix_core", CORE, jn(*core)), C),
            H("helmet_gold", "helmet_phoenix_gold", GOLD, join(keel, beak)), H("helmet_brow_L", "helmet_phoenix_gold", GOLD, join(brow, *blades)),
            H("helmet_socket_L", "helmet_phoenix_socket", "#1B0514", sheet(socket, 8, 2, 0.008)), H("helmet_eye_L", "helmet_phoenix_core", CORE, sheet(eye, 9, 2, 0.012))]

@item("skis", "phoenix")
def _():
    g, z = ski(1.66, 0.135, 0.038, 0.46, 0.17, 0.2, 0.06); C = Chains(); fire, core = [], []
    for i, (x, y, h, L, r) in enumerate(((0, 0.62, 0.62, 0.42, 0.055), (0.036, 0.52, 0.5, 0.31, 0.042), (-0.036, 0.52, 0.5, 0.31, 0.042))):
        o, q = burn(C, "ski", (LEG + x, y, z(y) - 0.012), (x * 3, 0.85, h), L, r, (0, 0, 0.3), (0, -0.6, 0.8), 0.5, i=i, inner=0.6, out=(0, -0.02, 0.014)); fire.append(o); core.append(q)
    for i, (y, L) in enumerate(((-0.76, 0.17), (-0.66, 0.14), (-0.55, 0.1))):
        o, q = burn(C, "ski", (LEG, y, z(y) - 0.012), (0, 0.8, 1), L, 0.034, (0, 0.2, 0.2), (1, 0, 0), 0.6, i=i + 3); fire.append(o); core.append(q)
    lay = lambda x, y, L, r: tube([(LEG + x * (1 + 0.5 * t), y + L * t, z(y + L * t) + 0.001) for t in (0, 0.25, 0.5, 0.75, 1)], [r * k for k in (0.7, 1, 0.85, 0.5, 0.06)], 6, (1, 0.4), cap=1)
    fire += [lay(0, -0.74, 0.5, 0.04), lay(0.036, -0.66, 0.36, 0.026), lay(-0.036, -0.66, 0.36, 0.026)]; core.append(lay(0, -0.71, 0.26, 0.02))
    # Gold along both edges meeting at the tip, and feathers laid down the board in front of the boot.
    e = lambda y: 0.052 * math.sqrt(max(0.0, 1 - max(0, (-0.76 - y) / 0.095) ** 2))
    side = lambda k: [(LEG + k * e(y), y, z(y) + 0.002) for y in [-0.852 + 1.55 * (i / 22) ** 1.4 for i in range(23)]]
    gold = [tube(side(k), [0.011] * 20 + [0.009, 0.007, 0.003], 5, (1, 0.8), cap=1) for k in (1, -1)]
    dark = []
    for i in range(5):
        y = -0.2 - 0.1 * i
        for k in (1, -1): (dark if i % 2 else gold).append(plume((LEG + 0.006 * k, y, z(y) + 0.003), (0.3 * k, 1, (z(y + 0.1) - z(y)) / 0.1), 0.13, 0.021, (0, 0, 1), bow=0.03))
    for k in (1, -1): dark.append(plume((LEG + 0.02 * k, 0.5, z(0.5)), (0.12 * k, -1, (z(0.4) - z(0.5)) / 0.1), 0.3, 0.02, (0, 0, 1), bow=0.02))
    return [A("ski", "ski_L", PLUM, g), A("ski_gold", "skis_phoenix_gold", GOLD, join(*gold)), A("ski_plumes", "skis_phoenix_plume", CRIMSON, join(*dark)), (*A("ski_fire", "skis_phoenix_fire", FIRE, jn(*fire)), C), (*A("ski_core", "skis_phoenix_core", CORE, jn(*core)), C)]

# ================= THE 1.4 SETS: Dynamo (armour), Astronaut, Katana, Dragon, Hockey. =================
# Materials ending _glow are lit from inside, _jet burn blue, _astro_visor shines (render/finishes.ts).
GLOW, STEEL, DARK, IVORY = "#8FF3FF", "#AEBBCB", "#2B3044", "#F3EBDD"
def around(prof, a0, a1, sy=1.0, y=0.0):
    """Surface f(u, v) round the z axis from angle a0 to a1 (0 = front, 90 = left) along prof [(r, z)], v 0 = first."""
    P = curve(prof, 25)
    def f(u, v):
        a = math.radians(a0 + (a1 - a0) * u); k = v * 24; i = min(23, int(k)); t = k - i
        r = P[i][0] + (P[i + 1][0] - P[i][0]) * t; z = P[i][1] + (P[i + 1][1] - P[i][1]) * t
        return (r * math.sin(a), y - sy * r * math.cos(a), z)
    return f
def rrect(w, h, n=5.0, k=28):
    """Rounded rectangle outline, w by h (n: how square)."""
    s = lambda c: math.copysign(abs(c) ** (2 / n), c)
    return [(w / 2 * s(math.cos(TAU * i / k)), h / 2 * s(math.sin(TAU * i / k))) for i in range(k)]
def shift(o, dx, dz): return [(x + dx, z + dz) for x, z in o]
def hexagon(r): return [(r * math.cos(TAU * i / 6), r * math.sin(TAU * i / 6)) for i in range(6)]
def behind(g): return warp(g, lambda v: (-v.x, -v.y, v.z))  # a plate made for the chest, on the back
def flameout(C, p, d, L, r, i=0, side=0):
    """A jet of light out of a nozzle: p, direction, length, radius."""
    p, d = Vector(p), Vector(d).normalized(); at_ = lambda t: tuple(p + d * L * t)
    return C.soft(tube([at_(t) for t in (-0.08, 0.2, 0.45, 0.72, 1)], [r * 0.8, r, r * 0.8, r * 0.45, r * 0.05], 8, up=(1, 0.02, 0.01), cap=1),
                  [at_(0), at_(0.5), at_(1)], i=i, side=side, stiff=16, drag=1.5, wind=1.0, heavy=-0.3, limit=24)

def rad(prof, z):
    """Radius of a profile [(r, z)] at height z."""
    P = sorted(curve(prof, 40), key=lambda q: q[1])
    if z <= P[0][1]: return P[0][0]
    for (r0, z0), (r1, z1) in zip(P, P[1:]):
        if z <= z1: return r0 + (r1 - r0) * (z - z0) / max(1e-6, z1 - z0)
    return P[-1][0]
def plate(prof, z0, z1, a0=-180, a1=180, lift=0.01, sy=0.8, thick=0.014, n=26, m=5, y=0.0):
    """A shaped plate lying on a body: from angle a0 to a1 (0 = front, 90 = left), between heights z0 and z1.
    z0, z1 and lift may be functions of the angle, so its edges can be any shape."""
    g = lambda q, a: q(a) if callable(q) else q
    def f(u, v):
        d = a0 + (a1 - a0) * u; a = math.radians(d); z = g(z0, d) + (g(z1, d) - g(z0, d)) * v; r = rad(prof, z) + g(lift, d)
        return (r * math.sin(a), y - sy * r * math.cos(a), z)
    return sheet(f, n, m, thick, a1 - a0 >= 359.9)
def solid(prof, sy=0.8, seg=24): return at(lathe([(0, prof[-1][1] - 0.004), *reversed(prof), (0, prof[0][1] + 0.004)], seg), scale=(1, sy, 1))
def under(r, z, sx, sy): # the dark inside of a hem, seen from behind in a tuck
    return at(lathe([(0, z - 0.012), (r, z - 0.012), (r, z + 0.012), (0, z + 0.012)], 24), scale=(sx, sy, 1))
def flake(r, w, at_, tilt=0): # a snow crystal facing the front
    arms = [at(join(at(pill(w, 2 * r, 6, 1)), *[at(pill(w * 0.8, r * 0.5, 5, 1), (k * r * 0.17, 0, e * r * 0.62), (0, k * e * 48, 0)) for k in (1, -1) for e in (1, -1)]), (0, 0, 0), (0, a, 0)) for a in (0, 60, 120)]
    return at(join(*arms), at_, (tilt, 0, 0))

DYN, COPPER = "#3763C4", "#EE8B3A"
HEADP = [(0.05, 1.775), (0.115, 1.75), (0.16, 1.7), (0.182, 1.63), (0.186, 1.56), (0.176, 1.49), (0.145, 1.42)]
@item("helmet", "dynamo")
def _():
    # One V of light under a heavy brow, a jutting jaw, a crest and fins swept back.
    q = lambda a, w: min(1, abs(a) / w); pl = lambda *a, **k: plate(HEADP, *a, sy=1.05, **k)
    lo, hi = (lambda a: 1.528 + 0.075 * q(a, 80)), (lambda a: 1.582 + 0.05 * q(a, 80))
    socket = pl(lambda a: lo(a) - 0.02, lambda a: hi(a) + 0.02, -88, 88, lift=0.004); visor = pl(lo, hi, -78, 78, lift=0.013, m=3)
    brow = pl(lambda a: hi(a) + 0.012, lambda a: 1.735 - 0.055 * q(a, 100), -100, 100, lift=lambda a: 0.032 - 0.02 * q(a, 100), thick=0.02)
    trim = pl(lambda a: hi(a) + 0.004, lambda a: hi(a) + 0.028 + 0.022 * (1 - q(a, 26)), -92, 92, lift=lambda a: 0.047 - 0.024 * q(a, 92), m=2, thick=0.016)
    jaw = pl(lambda a: 1.405 + 0.03 * q(a, 80), lambda a: lo(a) - 0.016, -80, 80, lift=lambda a: 0.04 - 0.026 * q(a, 80), thick=0.022)
    chin = pl(lambda a: 1.4 + 0.02 * q(a, 24), lambda a: 1.492 - 0.03 * q(a, 24), -24, 24, lift=lambda a: 0.06 - 0.012 * q(a, 24), n=10, m=3, thick=0.018)
    slots = join(*[at(pill(0.0065, 0.05 - 0.007 * abs(k), 6, 1), (0.024 * k, -0.247 + 0.004 * abs(k), 1.443), (-14, 0, 0)) for k in (-1, 0, 1)])
    crest = strand([(0, -0.185, 1.7, 0.018), (0, -0.13, 1.775, 0.032), (0, 0.0, 1.81, 0.04), (0, 0.13, 1.775, 0.04), (0, 0.215, 1.68, 0.03), (0, 0.24, 1.58, 0.01)], 14, 8, (0.42, 1))
    fin = strand([(0.186, 0.0, 1.575, 0.045), (0.206, 0.075, 1.625, 0.042), (0.222, 0.16, 1.7, 0.026), (0.232, 0.235, 1.785, 0.004)], 9, 8, (0.3, 1), (0, 0, 1)); hub = lambda r, d: at(puff(hexagon(r), d, 0.01, 0.86), (0.194, 0, 1.565), (0, 0, 90))
    # All of it a size smaller, round the middle of the head.
    k = 0.87; Hs = lambda n, m, c, g: H(n, m, c, at(at(g, (0, 0, -1.56)), (0, 0, 1.56), scale=(k, k, k)))
    return [Hs("helmet", "helmet", DYN, join(solid(HEADP, 1.05, 26), brow, jaw)), Hs("helmet_socket", "helmet_dynamo_dark", DARK, join(socket, slots)), Hs("helmet_visor", "helmet_dynamo_glow", GLOW, visor),
            Hs("helmet_trim", "helmet_dynamo_copper", COPPER, join(trim, chin, crest)), Hs("helmet_fin_L", "helmet_dynamo_copper", COPPER, fin), Hs("helmet_hub_L", "helmet_dynamo_dark", DARK, hub(0.052, 0.024)), Hs("helmet_hublight_L", "helmet_dynamo_glow", GLOW, hub(0.026, 0.034))]

ARMOUR = [(0.1, 1.425), (0.168, 1.375), (0.205, 1.28), (0.206, 1.16), (0.184, 1.02), (0.172, 0.92), (0.178, 0.85), (0.13, 0.8)]
@item("jacket", "dynamo")
def _():
    C = Chains(); q = lambda a, w: min(1, abs(a) / w); pl = lambda *a, **k: plate(ARMOUR, *a, **k)
    low = lambda a: 1.085 + 0.075 * q(a, 86); chest_ = pl(low, lambda a: 1.375 - 0.035 * q(a, 86), -86, 86, lift=lambda a: 0.034 - 0.012 * q(a, 86), thick=0.022)
    rim = pl(lambda a: low(a) - 0.012, lambda a: low(a) + 0.018, -87, 87, lift=lambda a: 0.044 - 0.012 * q(a, 86), m=2, thick=0.018); collar = pl(lambda a: 1.375 + 0.012 * q(a, 180), lambda a: 1.425 + 0.03 * q(a, 180), lift=0.03, thick=0.024, m=3)
    lames = [pl(lambda a, z=z: z + 0.028 * q(a, 74), lambda a, z=z: z + 0.052 + 0.028 * q(a, 74), -74, 74, lift=0.014, m=2, thick=0.018) for z in (1.012, 0.946, 0.88)]
    hips = join(pl(0.79, lambda a: 0.86, lift=0.016, m=2, thick=0.02), under(0.176, 0.796, 1, 0.8)); buckle = at(puff(hexagon(0.045), 0.024, 0.01, 0.86), (0, -0.165, 0.828))
    hexp = lambda r, d, y: at(puff(hexagon(r), d, 0.02, 0.88), (0, y, 1.25)); core = flake(0.05, 0.0085, (0, -0.234, 1.25), 4)
    lights = join(*[pl(lambda a, k=k: 1.19 + 0.0011 * (abs(a) - 30), lambda a: 1.204 + 0.0011 * (abs(a) - 30), *((34, 62) if k > 0 else (-62, -34)), lift=0.044, n=6, m=1, thick=0.012) for k in (1, -1)])
    pack = at(puff(rrect(0.27, 0.3, 4.5, 28), 0.07, 0.055, 0.9), (0, 0.215, 1.215)); ring_ = at(torus(0.084, 0.018, 24, 7), (0, 0.272, 1.25), (90, 0, 0)); well = at(lathe([(0, -0.02), (0.08, -0.02), (0.08, 0), (0, 0)], 20), (0, 0.268, 1.25), (-90, 0, 0))
    blades = join(*[at(pill(0.011, 0.06, 6, 1), (0.042 * math.sin(TAU * i / 7), 0.277, 1.25 + 0.042 * math.cos(TAU * i / 7)), (0, math.degrees(TAU * i / 7) + 28, 0), (1.25, 0.8, 1)) for i in range(7)]); boss = at(sphere(0.02, 10, 6), (0, 0.282, 1.25))
    noz = at(cone(0.05, 0.034, 0.1, 0.01, 14, 2), (0.09, 0.245, 1.05), (22, 0, 0)); jet = flameout(C, (0.09, 0.265, 1.0), (0, 0.45, -1), 0.24, 0.036, side=1); jets = [jet, *C.flip([jet], 0)]
    cap_ = at(sphere(0.112, 18, 9), (0.226, 0, 1.352), (0, 24, 0), (1.05, 1.08, 0.68)); cap2 = at(sphere(0.1, 18, 8), (0.25, 0, 1.285), (0, 30, 0), (0.86, 1.05, 0.62)); edge1 = at(torus(0.11, 0.013, 24, 6), (0.229, 0, 1.343), (0, 24, 0), (1.06, 1.09, 1)); spike = strand([(0.2, 0.0, 1.42, 0.03), (0.25, 0.02, 1.44, 0.028), (0.31, 0.045, 1.475, 0.003)], 7, 7, (0.6, 1), (0, 1, 0))
    brace = arm_at(lathe([(0, -0.1), (0.054, -0.098), (0.062, -0.05), (0.072, 0.02), (0.088, 0.085), (0.082, 0.105), (0.05, 0.1), (0, 0.1)], 14), 0.355)
    return [B("jacket_body", "jacket", DYN, join(solid(ARMOUR), chest_, collar)), B("jacket_body_lames", "jacket", DYN, join(*lames)), B("jacket_body_rim", "jacket_dynamo_copper", COPPER, join(rim, buckle, ring_, boss)), B("jacket_body_hips", "jacket_dynamo_dark", DARK, join(hips, well)),
            B("jacket_body_hex", "jacket_dynamo_copper", COPPER, hexp(0.082, 0.03, -0.19)), B("jacket_body_hexin", "jacket_dynamo_dark", DARK, hexp(0.066, 0.034, -0.196)), B("jacket_body_core", "jacket_dynamo_glow", GLOW, join(core, lights)),
            B("jacket_body_pack", "jacket", DYN, pack), B("jacket_body_blades", "jacket_dynamo_glow", GLOW, blades), B("jacket_body_nozzle_L", "jacket_dynamo_copper", COPPER, noz), mv(B("jacket_body_jets", "jacket_dynamo_jet", GLOW, jn(*jets)), C),
            ("sleeve_upper_L", "shoulder_L", "jacket_dynamo_dark", DARK, arm_at(pill(0.064, 0.3, 14, 3), 0.1)), ("sleeve_lower_L", "elbow_L", "jacket_dynamo_dark", DARK, arm_at(pill(0.056, 0.27, 14, 3), 0.34)),
            ("sleeve_upper_cap_L", "shoulder_L", "jacket", DYN, join(cap_, cap2)), ("sleeve_upper_edge_L", "shoulder_L", "jacket_dynamo_copper", COPPER, join(edge1, spike)), ("sleeve_lower_brace_L", "elbow_L", "jacket", DYN, brace),
            ("sleeve_lower_rings_L", "elbow_L", "jacket_dynamo_copper", COPPER, join(arm_at(torus(0.084, 0.012, 18, 6), 0.265), arm_at(torus(0.056, 0.013, 18, 6), 0.45))), ("sleeve_lower_light_L", "elbow_L", "jacket_dynamo_glow", GLOW, arm_at(at(pill(0.012, 0.1, 7, 2), (0.071, 0, 0.0), (0, 11, 0)), 0.355))]

@item("pants", "dynamo")
def _():
    cuisse = [(0.06, 0.86), (0.092, 0.8), (0.1, 0.7), (0.094, 0.6), (0.088, 0.56)]; greave = [(0.06, 0.43), (0.086, 0.4), (0.096, 0.33), (0.098, 0.25), (0.108, 0.17), (0.1, 0.13)]; move = lambda g: at(g, (LEG, -0.003, 0)); q = lambda a, w: min(1, abs(a) / w)
    thigh = move(plate(cuisse, lambda a: 0.565 + 0.03 * q(a, 105), lambda a: 0.79 - 0.03 * q(a, 105), -70, 140, lift=0.012, sy=1, n=18, thick=0.02)); tasset = at(puff(ring([(-0.05, 0.86), (0.055, 0.86), (0.062, 0.76), (0.0, 0.69), (-0.055, 0.76)], 18), 0.022, 0.016, 0.88, centre=(0, 0.79)), (LEG + 0.1, 0.0, 0), (0, -6, 90))
    knee = at(puff(hexagon(0.066), 0.045, 0.02, 0.84), (LEG, -0.075, 0.485), (0, 30, 0)); chev = move(plate(greave, lambda a: 0.29 + 0.05 * q(a, 42), lambda a: 0.308 + 0.05 * q(a, 42), -42, 42, lift=0.014, sy=1, n=8, m=1)); chev2 = at(chev, (0, 0.0, -0.045))
    return [T("", "pants_dynamo_dark", DARK, leg([(0, 0.46), (0.06, 0.462), (0.08, 0.5), (0.088, 0.6), (0.09, 0.72), (0.082, 0.83), (0.05, 0.89), (0, 0.9)], 16)), T("_plate", "pants", DYN, thigh), T("_tasset", "pants", DYN, tasset),
            K("", "pants", DYN, at(solid(greave, 1, 18), (LEG, -0.003, 0))), K("_joint", "pants_dynamo_dark", DARK, at(sphere(0.076, 14, 8), (LEG, -0.003, 0.47))), K("_knee", "pants_dynamo_copper", COPPER, knee), K("_cuff", "pants_dynamo_copper", COPPER, at(torus(0.106, 0.013, 20, 6, 1.2), (LEG, -0.003, 0.155))), K("_light", "pants_dynamo_glow", GLOW, join(chev, chev2))]

@item("mittens", "dynamo")
def _():
    fist = at(sphere(0.072, 14, 8), (0, 0, -0.01), scale=(0.9, 1.05, 1.05)); thumb = tube([(0.01, -0.05, 0.03), (0.008, -0.078, -0.008), (0.002, -0.07, -0.04)], [0.025, 0.028, 0.02], 8, up=(1, 0, 0), cap=2)
    hx = lambda r, d: at(puff(hexagon(r), d, 0.012, 0.86), (0.058, 0, 0.0), (0, 0, 90))
    return [M("", "mittens", DYN, arm_at(join(fist, thumb), HAND)), M("_plate", "mittens_dynamo_copper", COPPER, arm_at(join(hx(0.05, 0.016), at(torus(0.052, 0.017, 16, 6, 1.3), (0, 0, 0.08))), HAND)), M("_light", "mittens_dynamo_glow", GLOW, arm_at(hx(0.028, 0.026), HAND))]

@item("boots", "dynamo")
def _():
    c = DYN; C = Chains(); b = shoe([(0, 0.075, 0.105, 0.07), (0, 0.0, 0.112, 0.077), (0, -0.1, 0.094, 0.074), (0, -0.185, 0.075, 0.056)])
    sole = warp(tube([(0, 0.1, 0.054), (0, 0.0, 0.054), (0, -0.1, 0.054), (0, -0.2, 0.056)], [0.068, 0.08, 0.082, 0.066], 10, (1.06, 0.3), cap=3), lambda v: (v.x + LEG, v.y, v.z))
    toe = at(sphere(0.062, 12, 7), (LEG, -0.205, 0.08), (-14, 0, 0), (1.02, 0.85, 0.66)); noz = [at(cone(0.036, 0.025, 0.055, 0.007, 12, 2), (LEG + k * 0.036, 0.145, 0.125), (62, 0, 0)) for k in (1, -1)]
    jets = [flameout(C, (LEG + k * 0.036, 0.168, 0.112), (0, 1, -0.12), 0.21, 0.026, i=i, side=1) for i, k in enumerate((1, -1))]
    return [A("boot", "boot_L", c, join(b, at(torus(0.066, 0.026, 16, 6, 1.3), (LEG, 0.01, 0.182), (4, 0, 0)))), A("boot_gold", "boots_dynamo_copper", COPPER, join(toe, *noz)), A("boot_sole", "boots_dynamo_dark", DARK, sole), mv(A("boot_jet", "boots_dynamo_jet", GLOW, jn(*jets)), C)]

@item("skis", "dynamo")
def _():
    c = DYN; C = Chains(); g, z = ski(1.58, 0.13, 0.04, 0.36, 0.15, 0.1, 0.02, wf=lambda u: 1 - 0.16 * math.sin(PI * u) + (0.05 if u > 0.8 else 0))
    strip = tube([(LEG, y, z(y) - 0.001) for y in [-0.24 - 0.46 * i / 10 for i in range(11)]], [0.016] * 9 + [0.012, 0.004], 6, (1, 0.6), cap=1); strip2 = tube([(LEG, y, z(y) - 0.001) for y in (0.2, 0.32, 0.44)], 0.016, 6, (1, 0.6), cap=1)
    chev = lambda y, w=0.045: tube([(LEG - w, y + 0.05, z(y + 0.05) + 0.002), (LEG, y, z(y) + 0.004), (LEG + w, y + 0.05, z(y + 0.05) + 0.002)], 0.013, 6, (1, 0.7), cap=1)
    noz = join(at(cone(0.05, 0.036, 0.09, 0.01, 12, 2), (LEG, 0.7, 0.085), (90, 0, 0)), at(pill(0.03, 0.2, 8, 2), (LEG, 0.6, 0.07), (90, 0, 0)))
    return [A("ski", "ski_L", c, g), A("ski_gold", "skis_dynamo_copper", COPPER, join(chev(-0.74, 0.038), chev(-0.66), chev(0.5))), A("ski_engine", "skis_dynamo_dark", DARK, noz), A("ski_light", "skis_dynamo_glow", GLOW, join(strip, strip2)),
            mv(A("ski_jet", "skis_dynamo_jet", GLOW, flameout(C, (LEG, 0.735, 0.085), (0, 1, 0.03), 0.3, 0.036, side=1)), C)]

# ---------- Astronaut ----------
SUIT, GREY, ORANGE = "#F2F4F8", "#9AA7BA", "#FF6B2C"
BUB = Vector((0, 0.008, 1.582))
def bubble(lat, lon, r):
    a, o = math.radians(lat), math.radians(lon); return BUB + Vector((r * math.cos(a) * math.sin(o), -r * math.cos(a) * math.cos(o), r * math.sin(a)))
@item("helmet", "astro")
def _():
    C = Chains(); R = 0.212; s = lambda q: math.copysign(abs(q) ** 0.72, q)
    def visor(u, v): y = 0.98 * (2 * v - 1); x = (2 * u - 1) * (1 - abs(y) ** 2.78) ** (1 / 2.78); return bubble(-3 + 37 * y, 66 * x, R + 0.012 * (1 - max(abs(x), abs(y)) ** 3)) # rows, not rings: no knot in the middle
    rim = tube([bubble(-3 + 38 * s(math.sin(TAU * i / 40)), 68 * s(math.cos(TAU * i / 40)), R + 0.002) for i in range(40)], 0.019, 7, closed=True, up=(0, 1, 0.01))
    def glint(u, v): return bubble(14 + 13 * v, -44 + 26 * u + 6 * v, R + 0.0165)
    stripe = tube([bubble(lat, lon, R - 0.002) for lat, lon in ((44, 0), (60, 0), (78, 0), (84, 180), (66, 180), (46, 180), (26, 180), (6, 180))], 0.028, 7, (1, 0.35), (0, 0.4, 1), cap=1)
    pod = join(at(lathe([(0, -0.02), (0.056, -0.02), (0.06, 0), (0.048, 0.02), (0, 0.022)], 14), (0.215, 0.02, 1.58), (0, 90, 0)))
    aerial = C.soft(join(tube([(0.225, 0.03, 1.6), (0.235, 0.045, 1.72), (0.238, 0.055, 1.82)], 0.008, 5, cap=1), at(sphere(0.026, 10, 6), (0.238, 0.057, 1.835))), [(0.225, 0.03, 1.61), (0.238, 0.057, 1.835)], stiff=16, drag=1.3, wind=0.5, heavy=0.4, limit=35, side=1)
    return [H("helmet", "helmet", SUIT, at(sphere(R, 26, 14), BUB)), H("helmet_visor", "helmet_astro_visor", GOLD, sheet(visor, 24, 14, 0.012)), H("helmet_rim", "helmet_astro_grey", GREY, join(rim, at(torus(0.142, 0.03, 24, 7, 1.0), (0, 0.006, 1.412)))),
            H("helmet_glint", "helmet_astro_white", WHITE, sheet(glint, 6, 2, 0.006)), H("helmet_stripe", "helmet_astro_orange", ORANGE, stripe), H("helmet_pod_L", "helmet_astro_grey", GREY, pod), mv(H("helmet_aerial", "helmet_astro_orange", ORANGE, aerial), C)]

@item("jacket", "astro")
def _():
    C = Chains(); body = at(lathe(bulges([0.8, 0.95, 1.1, 1.26, 1.42], [0.2, 0.208, 0.21, 0.186], 0.014, 5, 0.62), 22), scale=(1.03, 0.84, 1))
    box = lambda w, h, z, d, lift=0.02, dx=0: chest(puff(shift(rrect(w, h, 6, 24), dx, z), d, 0.03, 0.92, centre=(dx, z)), lift)
    btn = lambda dx, z, r=0.013: at(sphere(r, 8, 5), (dx, -0.225, z), scale=(1, 0.7, 1))
    # The backpack, with two little thrusters under it.
    pk = lambda g, y=0.262, z=1.13: at(g, (0, y, z)); pack = pk(puff(rrect(0.3, 0.42, 5, 30), 0.085, 0.085, 0.9)); lid = pk(puff(rrect(0.2, 0.13, 5, 24), 0.03, 0.022, 0.9), 0.345, 1.235)
    straps = [tube([(k * 0.095, 0.2, 1.36), (k * 0.1, 0.1, 1.435), (k * 0.1, -0.04, 1.425), (k * 0.105, -0.125, 1.345), (k * 0.115, -0.165, 1.25), (k * 0.12, -0.172, 1.12)], 0.02, 6, (1.3, 0.6), (0, 0, 1), cap=1) for k in (1, -1)]
    hose = tube([p[:3] for p in curve([(0.13, 0.25, 1.0), (0.215, 0.14, 0.94), (0.215, -0.06, 0.965), (0.14, -0.172, 1.05), (0.07, -0.2, 1.09)], 14)], 0.017, 7, cap=1)
    noz = at(cone(0.05, 0.03, 0.075, 0.008, 12, 2), (0.085, 0.275, 0.895)); jet = flameout(C, (0.085, 0.278, 0.865), (0, 0.3, -1), 0.17, 0.034, side=1); jets = [jet, *C.flip([jet], 0)]
    seg = arm_at(join(at(torus(0.066, 0.02, 16, 6, 1.6), (0, 0, 0.03)), at(torus(0.066, 0.02, 16, 6, 1.6), (0, 0, -0.03))), 0.12)
    return [B("jacket_body", "jacket", SUIT, body), B("jacket_body_pack", "jacket", SUIT, pack), B("jacket_body_lid", "jacket_astro_orange", ORANGE, lid), B("jacket_body_noz_L", "jacket_astro_grey", GREY, noz),
            mv(B("jacket_body_jets", "jacket_astro_jet", GLOW, jn(*jets)), C), B("jacket_body_straps", "jacket_astro_grey", GREY, join(*straps, hose, box(0.17, 0.115, 1.12, 0.035))),
            B("jacket_body_lights", "jacket_astro_orange", ORANGE, join(btn(-0.045, 1.14), btn(-0.045, 1.1))), B("jacket_body_screen", "jacket_astro_glow", GLOW, at(puff(rrect(0.07, 0.05, 6, 16), 0.012, 0.02), (0.022, -0.217, 1.12))),
            B("jacket_body_belt", "jacket_astro_grey", GREY, at(torus(0.192, 0.022, 24, 6, 1.4), (0, 0, 0.862), scale=(1.03, 0.84, 1))),
            *sleeves(SUIT, 0.076, 0.068), ("sleeve_upper_seg_L", "shoulder_L", "jacket", SUIT, seg), ("sleeve_upper_band_L", "shoulder_L", "jacket_astro_orange", ORANGE, arm_at(torus(0.073, 0.013, 18, 6, 1.8), 0.19)),
            ("sleeve_lower_cuff_L", "elbow_L", "jacket_astro_grey", GREY, arm_at(torus(0.058, 0.02, 16, 6, 1.3), 0.44))]

@item("pants", "astro")
def _():
    puffs = lambda zs, rs, d: leg(bulges(zs, rs, d, 4, 0.7), 16)
    return [T("", "pants", SUIT, puffs([0.44, 0.55, 0.67, 0.79, 0.9], [0.088, 0.094, 0.097, 0.09], 0.016)), K("", "pants", SUIT, puffs([0.13, 0.24, 0.35, 0.47], [0.1, 0.097, 0.092], 0.016)),
            K("_knee", "pants_astro_grey", GREY, at(puff(rrect(0.11, 0.1, 4, 18), 0.03, 0.03), (LEG, -0.085, 0.475))), T("_band", "pants_astro_orange", ORANGE, at(torus(0.092, 0.014, 18, 6, 1.6), (LEG, -0.003, 0.61))), K("_cuff", "pants_astro_grey", GREY, at(torus(0.09, 0.02, 18, 6, 1.2), (LEG, -0.003, 0.14)))]

# ---------- Katana poles ----------
INK, SCARF = "#232A40", "#E5344A"
def ribbon(C, P, i, side, r_flat=0.2, up=(0, 0, 1), k=5, **s):
    return C.soft(strand(P, 4 * k - 3, 6, (1, r_flat), up, cap=1), joints(P, k), i=i, side=side, **{"stiff": 1.5, "drag": 1.9, "wind": 1.25, "heavy": 0.75, "over": 0.12, **s})
@item("poles", "katana")
def _():
    zs = [0.7, 0.55, 0.35, 0.15, -0.03, -0.13, -0.19]; bow = lambda z: 0.035 * ((0.72 - z) / 0.9) ** 2
    blade = tube([(PX, bow(z), z) for z in zs], [0.026, 0.026, 0.026, 0.025, 0.023, 0.016, 0.002], 6, (0.32, 1), (0, 1, 0), cap=1); edge_ = tube([(PX, bow(z) - 0.021, z) for z in zs[:-1]], [0.009] * 5 + [0.005], 5, (0.9, 1), (0, 1, 0), cap=1)
    hilt = down(pill(0.025, 0.23, 8, 2), 0.83); wrap = join(*[at(torus(0.026, 0.008, 10, 5, 1.1), (PX, 0, 0.75 + 0.03 * i), (24 * (-1) ** i, 0, 0)) for i in range(6)])
    guard = down(lathe([(0, -0.012), (0.058, -0.012), (0.064, 0), (0.058, 0.012), (0, 0.012)], 12), 0.712)
    return [P("grip", "poles", SCARF, hilt), P("wrap", "poles_katana_wrap", INK, wrap), P("blade", "poles_katana_blade", "#C9D5E3", blade), P("edge", "poles_katana_edge", WHITE, edge_), P("guard", "poles_katana_gold", GOLD, join(guard, down(sphere(0.028, 9, 5), 0.945), down(cone(0.028, 0.03, 0.04, 0.006, 10, 1), 0.685)))]

# ---------- Dragon ----------
SCALE, BELLY = "#1FA866", "#F4DE9A"
@item("helmet", "dragon")
def _():
    C = Chains(); horn = strand([(0.085, 0.05, 1.7, 0.046), (0.125, 0.12, 1.775, 0.044), (0.155, 0.225, 1.82, 0.036), (0.165, 0.33, 1.9, 0.024), (0.15, 0.39, 1.985, 0.005)], 12, 9, up=(1, 0, 0))
    rings = [put(torus(r, 0.008, 12, 5), pole(d, p)) for p, d, r in (((0.12, 0.112, 1.77), (0.3, 0.7, 0.6), 0.043), ((0.143, 0.17, 1.802), (0.2, 1, 0.35), 0.04))]
    # The upper jaw: a snout over the goggles, nostrils up front, teeth along its lip.
    def jaw(u, v):
        a = (u - 0.5) * PI; L = 0.115 + 0.165 * v; w = 0.15 - 0.055 * v ** 1.4
        return (w * math.sin(a), -L - 0.035 * math.cos(a) * (1 - 0.3 * v), 1.672 + 0.052 * math.cos(a) * (1 - 0.35 * v) + 0.03 * v * v - 0.012 * v)
    muzzle = at(sphere(0.092, 16, 9), (0, -0.215, 1.678), scale=(1.12, 1.15, 0.5)); base_ = at(sphere(0.13, 16, 9), (0, -0.09, 1.69), scale=(1.16, 1.05, 0.5))
    nose = lambda k: at(sphere(0.026, 9, 6), (0.045 * k, -0.292, 1.712), scale=(1, 1, 0.8)); hole = lambda k: at(sphere(0.012, 7, 5), (0.05 * k, -0.314, 1.718))
    tooth = [at(cone(0.013, 0.002, L, 0.003, 6, 1), (x, y, 1.642 - L * 0.3), (180, 0, 0)) for x, y, L in ((0.03, -0.302, 0.045), (0.07, -0.272, 0.06), (0.093, -0.22, 0.042), (0.105, -0.165, 0.042))]
    eye = at(sphere(0.042, 12, 8), (0.075, -0.125, 1.765), (0, 0, -20), (0.8, 0.9, 1)); slit = at(sphere(0.02, 8, 6), (0.083, -0.156, 1.766), (0, 0, -20), (0.42, 0.55, 1.35))
    lid = strand([(0.03, -0.15, 1.782, 0.012), (0.07, -0.168, 1.806, 0.024), (0.118, -0.12, 1.808, 0.02), (0.13, -0.06, 1.79, 0.006)], 8, 6, (1, 0.8), cap=1)
    def ear(u, v): # a webbed fin behind the jaw
        a = math.radians(-38 + 84 * u); r = 0.04 + (0.15 + 0.03 * abs(((u * 3) % 1) * 2 - 1)) * v; return (0.15 + 0.07 * v, 0.03 + r * math.cos(a), 1.575 + r * math.sin(a))
    spikes = []
    for i, (lat, lon, h) in enumerate(((66, 180, 0.07), (88, 0, 0.09), (62, 0, 0.1), (36, 0, 0.09), (12, 0, 0.075))):
        p, n = on_dome(lat, lon, -0.012); spikes.append(tube([p, p + n * h * 0.55 + Vector((0, 0.02, 0)), p + n * h + Vector((0, 0.055, 0))], [0.034, 0.024, 0.003], 6, (0.45, 1.1), (0, 1, 0.4), cap=1))
    return [H("helmet", "helmet", SCALE, join(dome(), base_, muzzle, nose(1), nose(-1))), H("helmet_lid_L", "helmet", SCALE, lid), H("helmet_horn_L", "helmet_dragon_horn", IVORY, join(horn, *rings)), H("helmet_teeth_L", "helmet_dragon_teeth", WHITE, join(*tooth)),
            H("helmet_eye_L", "helmet_dragon_eye", "#FFC21A", eye), H("helmet_slit", "helmet_dragon_dark", NAVY, join(slit, mirror(slit), hole(1), hole(-1))), H("helmet_ear_L", "helmet_dragon_fin", ORANGE, sheet(ear, 12, 3, 0.012)), H("helmet_spikes", "helmet_dragon_fin", ORANGE, join(*spikes))]

@item("jacket", "dragon")
def _():
    C = Chains(); scales = []
    for k, z in enumerate((1.31, 1.215, 1.12, 1.025, 0.93)):
        n = 8 - (k == 0)
        for i in range(n):
            deg = 62 + 236 * (i + 0.5 * (k % 2)) / (n - 0.5)
            if abs(deg - 180) < 9: continue
            p, m = on_body(deg, z, -0.004); scales.append(put(at(sphere(0.047, 7, 4), scale=(1, 1.15, 0.36)), pole(m + Vector((0, 0, 0.22)), p)))
    bellies = join(*[chest(puff(shift(rrect(w, 0.082, 3.2, 18), 0, z), 0.022, 0.02, 0.86, centre=(0, z)), 0.006 + 0.002 * (i % 2)) for i, (z, w) in enumerate(((1.335, 0.15), (1.262, 0.19), (1.186, 0.21), (1.11, 0.21), (1.034, 0.2), (0.958, 0.18)))])
    spine = join(*[tube([(0, 0.13 + 0.0 * i, z), (0, 0.13 + h * 0.6, z + 0.012), (0, 0.13 + h, z - 0.02)], [0.04, 0.03, 0.003], 6, (0.42, 1.1), (0, 0, 1), cap=1) for i, (z, h) in enumerate(((1.34, 0.12), (1.23, 0.14), (1.12, 0.14), (1.01, 0.13)))])
    # The tail: one long chain; its fins, belly and the spade at the end ride on it.
    TP = [(0, 0.1, 0.93, 0.1), (0, 0.24, 0.86, 0.088), (0, 0.4, 0.74, 0.072), (0, 0.57, 0.64, 0.056), (0, 0.75, 0.6, 0.04), (0, 0.93, 0.63, 0.026), (0, 1.05, 0.69, 0.016)]
    tail = C.soft(strand(TP, 20, 10, (1, 1), (0, 0, 1)), joints(TP, 6), stiff=11, drag=8, wind=0.16, heavy=0.4, limit=42, out=(0, 1, 0.1), alive=1); q = curve(TP, 40)
    fins = join(*[tube([(0, y, z + r * 0.7), (0, y + 0.03, z + r + 0.035 + r * 0.3), (0, y + 0.075, z + r + 0.05 + r * 0.3)], [0.034 * (0.5 + r * 6), 0.022, 0.003], 6, (0.4, 1), (0, 1, 0.3), cap=1) for y, z, r in [(p[1], p[2], p[3]) for p in (q[8], q[13], q[18], q[23], q[28], q[33])]])
    spade = at(puff([(0, -0.085), (0.075, -0.03), (0.05, 0.03), (0, 0.12), (-0.05, 0.03), (-0.075, -0.03)], 0.02, 0.02, 0.8), (0, 1.1, 0.715), (-62, 0, 0))
    under = tube([(0, y, z - r * 0.34) for _, y, z, r in q[5:34:4]], [r * 0.8 for _, y, z, r in q[5:34:4]], 8, (0.8, 1), (0, 0, 1), cap=2)
    pads = arm_at(join(*[at(sphere(0.05, 8, 5), (0.045, y, 0.07 - 0.06 * i), (0, 60, 0), (1.1, 1, 0.45)) for i, ys in enumerate(((0.0,), (-0.035, 0.035), (0.0,))) for y in ys]), 0.07); spur = arm_at(tube([(0.04, 0.02, 0.0), (0.075, 0.05, 0.03), (0.095, 0.09, 0.075)], [0.028, 0.02, 0.002], 7, cap=1), 0.28)
    return [trunk(SCALE), B("jacket_body_scales", "jacket", SCALE, join(*scales)), B("jacket_body_belly", "jacket_dragon_belly", BELLY, bellies), B("jacket_body_spine", "jacket_dragon_fin", ORANGE, spine), B("jacket_body_collar", "jacket", SCALE, at(torus(0.115, 0.038, 20, 7), (0, 0.012, 1.405), (-8, 0, 0))),
            mv(B("jacket_body_tail", "jacket", SCALE, tail), C), mv(B("jacket_body_tailfin", "jacket_dragon_fin", ORANGE, C.same(join(fins, spade))), C), mv(B("jacket_body_tailbelly", "jacket_dragon_belly", BELLY, C.same(under)), C),
            *sleeves(SCALE, 0.067, 0.058), ("sleeve_upper_scales_L", "shoulder_L", "jacket", SCALE, pads), ("sleeve_lower_spur_L", "elbow_L", "jacket_dragon_horn", IVORY, spur), ("sleeve_lower_cuff_L", "elbow_L", "jacket_dragon_belly", BELLY, arm_at(torus(0.055, 0.018, 16, 6, 1.4), 0.43))]

@item("mittens", "dragon")
def _():
    paw = at(sphere(0.074, 14, 8), (0, 0, 0.005), scale=(0.95, 1.06, 0.98)); toes, claws = [], []
    for y in (-0.045, 0.0, 0.045):
        toes.append(at(sphere(0.031, 9, 6), (0.018, y, -0.058))); claws.append(tube([(0.024, y * 1.05, -0.07), (0.036, y * 1.2, -0.108), (0.022, y * 1.25, -0.148)], [0.021, 0.016, 0.002], 7, up=(0, 1, 0), cap=1))
    claws.append(tube([(0.0, -0.075, 0.0), (0.004, -0.105, -0.025), (-0.004, -0.112, -0.062)], [0.02, 0.015, 0.002], 7, up=(1, 0, 0), cap=1))
    sc = [at(sphere(0.026, 7, 4), (0.062, y, z), scale=(0.45, 1, 1.1)) for y, z in ((0, 0.035), (-0.032, 0.008), (0.032, 0.008))]
    return [M("", "mittens", SCALE, arm_at(join(paw, *toes, *sc), HAND)), M("_claws", "mittens_dragon_claw", IVORY, arm_at(join(*claws), HAND)), M("_cuff", "mittens_dragon_fin", ORANGE, arm_at(at(torus(0.053, 0.021, 16, 6, 1.3), (0, 0, 0.082)), HAND))]

# ---------- Hockey ----------
ICEBLUE = "#1E5BD8"
@item("helmet", "hockey")
def _():
    shell = dome(0.172)
    ear = at(puff(rrect(0.12, 0.13, 3, 20), 0.022, 0.024), (0.158, 0.02, 1.55), (0, 0, 90)); R = 0.222
    wire = lambda P, r=0.0085: tube([p[:3] for p in curve(P, 13)], r, 6, cap=1); cg = lambda a, z, r=R: (r * math.sin(math.radians(a)), -r * math.cos(math.radians(a)) * 1.02, z)
    bar = lambda z, r, w=68: wire([cg(a, z, r) for a in (-w, -w / 2, 0, w / 2, w)])
    cage = [bar(1.665, 0.2, 70), bar(1.615, R), bar(1.562, R + 0.004), bar(1.508, R), bar(1.455, 0.2, 60), *[wire([cg(a, 1.672, 0.2), cg(a, 1.615, R + 0.002), cg(a, 1.54, R + 0.005), cg(a * 0.94, 1.45, 0.195)]) for a in (-46, -23, 0, 23, 46)]]
    frame = wire([cg(-72, 1.675, 0.186), cg(-74, 1.56, 0.196), cg(-60, 1.45, 0.196), cg(-28, 1.412, 0.186), cg(0, 1.402, 0.183), cg(28, 1.412, 0.186), cg(60, 1.45, 0.196), cg(74, 1.56, 0.196), cg(72, 1.675, 0.186)], 0.014)
    vent = [put(at(pill(0.012, 0.062, 7, 2), scale=(1, 0.5, 1)), Matrix.Translation(on_dome(lat, lon, 0.008)[0]) @ on_dome(lat, lon)[1].to_track_quat("Y", "Z").to_matrix().to_4x4()) for lat, lon in ((48, 52), (48, -52), (34, 24), (34, -24), (46, 128), (46, -128))]
    return [H("helmet", "helmet", ICEBLUE, shell), H("helmet_ear_L", "helmet_hockey_white", WHITE, ear), H("helmet_cage", "helmet_hockey_steel", "#D5DEE9", join(*cage, frame)), H("helmet_vents", "helmet_hockey_dark", DARK, join(*vent)),
            H("helmet_stripe", "helmet_hockey_white", WHITE, tube([on_dome(lat, lon, 0.008)[0] for lat, lon in ((52, 0), (34, 0), (16, 0), (0, 0))], 0.03, 7, (1, 0.35), (0, 1, 0.3), cap=1)), H("helmet_chin", "helmet_hockey_dark", DARK, at(sphere(0.05, 12, 7), (0, -0.165, 1.425), scale=(1.25, 0.7, 0.62)))]

@item("jacket", "hockey")
def _():
    c = ICEBLUE; prof = [(0.0, 0.735), (0.17, 0.737), (0.232, 0.752), (0.228, 0.85), (0.218, 0.98), (0.216, 1.12), (0.222, 1.26), (0.205, 1.35), (0.14, 1.415), (0, 1.43)]
    def rz(z):
        for (r0, z0), (r1, z1) in zip(prof[1:], prof[2:]):
            if z <= z1: return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
        return 0.14
    sx, sy = 1.04, 0.86; body = at(lathe(prof, 24), scale=(sx, sy, 1))
    def hoop(z, h): return at(lathe([(rz(z - h / 2) - 0.02, z - h / 2 - 0.002), (rz(z - h / 2) + 0.009, z - h / 2), (rz(z + h / 2) + 0.009, z + h / 2), (rz(z + h / 2) - 0.02, z + h / 2 + 0.002)], 24), scale=(sx, sy, 1))
    def on(g, s): # flat letters (x, depth, z in world height) laid on the front (s -1) or back (s 1)
        def f(v): r = rz(v.z); return (v.x * -s, s * (sy * math.sqrt(max(1e-4, r * r - (v.x / sx) ** 2)) + 0.004 - v.y), v.z)
        return warp(g, f)
    bars = lambda S, r: join(*[tube([(x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t) for t in (0, 0.33, 0.67, 1)], r, 6, (1, 0.5), (0, 1, 0), cap=1) for x0, z0, x1, z1 in S])
    def digit(d, cx, cz, w, h): # like a scoreboard
        a, b, m = cx - w, cx + w, cz; t, u = cz + h, cz - h
        seg = {"t": (a, t, b, t), "m": (a, m, b, m), "b": (a, u, b, u), "tl": (a, t, a, m), "tr": (b, t, b, m), "bl": (a, m, a, u), "br": (b, m, b, u)}
        return [seg[k] for k in d.split()]
    num = lambda r: on(bars(digit("t tr m bl b", -0.066, 1.14, 0.04, 0.085) + digit("t tl m bl br b", 0.066, 1.14, 0.04, 0.085), r), 1)
    S = [(0.05, 1.255, -0.03, 1.26), (-0.03, 1.26, -0.052, 1.215), (-0.052, 1.215, 0.045, 1.16), (0.045, 1.16, 0.028, 1.11), (0.028, 1.11, -0.055, 1.115)]
    pads = at(sphere(0.12, 16, 8), (0.225, 0, 1.335), (0, 16, 0), (1.05, 1.08, 0.72)); yoke = at(lathe([(0.2, 1.33), (0.212, 1.345), (0.165, 1.402), (0.13, 1.43), (0.1, 1.42)], 24), scale=(sx * 1.02, sy * 1.03, 1))
    sl = lambda g: arm_at(g, 0.35); fore = sl(lathe([(0, 0.13), (0.05, 0.125), (0.074, 0.08), (0.08, 0.0), (0.084, -0.07), (0.07, -0.092), (0, -0.09)], 16)); collar = at(torus(0.112, 0.03, 20, 7, 1.2), (0, 0.012, 1.415), (-8, 0, 0))
    lace = join(*[at(pill(0.007, 0.05, 6, 1), (0, -0.172, 1.35 - 0.022 * i), (0, 90 + 30 * (-1) ** i, 0)) for i in range(3)])
    return [B("jacket_body", "jacket", c, body), B("jacket_body_under", "jacket_hockey_dark", "#14203D", under(0.2, 0.734, sx, sy)), B("jacket_body_white", "jacket_hockey_white", WHITE, join(hoop(0.83, 0.075), yoke, num(0.021), on(bars(S, 0.024), -1), lace)), B("jacket_body_gold", "jacket_hockey_gold", GOLD, join(hoop(0.888, 0.022), hoop(0.772, 0.022), collar)),
            ("sleeve_upper_L", "shoulder_L", "jacket", c, arm_at(pill(0.08, 0.31, 14, 3), 0.11)), ("sleeve_upper_pad_L", "shoulder_L", "jacket", c, pads), ("sleeve_lower_L", "elbow_L", "jacket", c, fore),
            ("sleeve_lower_white_L", "elbow_L", "jacket_hockey_white", WHITE, sl(lathe([(0.06, 0.04), (0.086, 0.035), (0.09, -0.02), (0.06, -0.025)], 16))), ("sleeve_lower_gold_L", "elbow_L", "jacket_hockey_gold", GOLD, sl(join(at(torus(0.078, 0.012, 16, 5, 1.2), (0, 0, 0.052)), at(torus(0.081, 0.012, 16, 5, 1.2), (0, 0, -0.038)))))]

@item("poles", "hockey")
def _():
    c = ICEBLUE; WOOD = "#E9C48A"
    stick = tube([(PX, 0, z) for z in (0.93, 0.7, 0.4, 0.1, -0.08)], 0.021, 4, (1, 1.25), (0, 1, 0), cap=1)
    path = [(PX, 0.012, -0.05, 0.022), (PX, -0.018, -0.13, 0.034), (PX, -0.1, -0.158, 0.04), (PX + 0.008, -0.19, -0.158, 0.042), (PX + 0.028, -0.275, -0.15, 0.036)]
    blade = strand(path, 9, 6, (0.32, 1), (0, 0.2, 1), cap=2); q = curve(path, 13)
    tape = join(*[tube([Vector(q[i][:3]), Vector(q[i][:3]).lerp(Vector(q[i + 1][:3]), 0.55)], q[i][3] + 0.006, 6, (0.42, 1), (0, 0.2, 1), cap=1) for i in (5, 6, 7, 8, 9, 10)])
    butt = join(*[down(torus(0.022, 0.009, 10, 5, 1.2), z) for z in (0.93, 0.905, 0.88)], down(sphere(0.03, 9, 6), 0.95))
    return [P("grip", "poles", c, stick), P("blade", "poles_hockey_wood", WOOD, blade), P("tape", "poles_hockey_tape", DARK, join(tape, butt, down(torus(0.021, 0.008, 10, 5, 3.0), 0.72))), P("band", "poles_hockey_white", WHITE, join(*[down(torus(0.021, 0.008, 10, 5, 2.2), z) for z in (0.46,)]))]

# ================= KRAKEN. _kraken_light materials flash (render/finishes.ts); "tent" chains are alive (flameRig.ts). =================
ABYSS, CORAL, SUCKER, LIGHT, INKY = "#5A2FC2", "#FF6F9F", "#FFD3DF", "#6DFFC4", "#1C1140"
def tentacle(C, base, fan, L, r, i=0, side=0, back=(0, 1, -0.35), wild=1.0, n=7, spots=5, cups=9, seg=8):
    """A living tentacle: (skin, underside, suckers, lights), all on one chain. fan: where it reaches, seen from behind (0 = up, 90 = its side)."""
    b, k = Vector(base), Vector(back).normalized(); f = math.radians(fan); o = Vector((math.sin(f) * (side or 1), 0, math.cos(f))); o = (o - k * o.dot(k)).normalized()
    d = (k * math.cos(0.87) + o * math.sin(0.87)).normalized(); under = (k * math.sin(0.87) - o * math.cos(0.87)).normalized(); across = d.cross(under).normalized()
    W = lambda t: r * (1 - 0.9 * t ** 1.35); at_ = lambda t: b + d * L * t
    ts = [q / 13 for q in range(14)]
    skin = C.chain(tube([at_(t) for t in ts], [W(t) for t in ts], seg, (1, 0.92), under, cap=2), "tent", [at_(q / n) for q in range(n + 1)], i, side, fan=fan, back=back, wild=wild)
    belly = C.same(tube([at_(t) + under * W(t) * 0.42 for t in ts[:-1]], [W(t) * 0.74 for t in ts[:-1]], 7, (1, 0.85), under, cap=1))
    cup = []
    for q in range(cups):
        t = 0.08 + 0.8 * (q / (cups - 1)) ** 0.92; w = W(t)
        cup.append(put(lathe([(0.5 * w, 0.0), (0.48 * w, 0.22 * w), (0.28 * w, 0.24 * w), (0, 0.08 * w)], 8), pole(under, at_(t) + under * W(t) * 0.98 + across * w * (0.16 if q % 2 else -0.16))))
    lit = []
    for q in range(spots):
        t = 0.1 + 0.72 * q / max(1, spots - 1); w = W(t)
        for s in (1, -1): lit.append(put(at(sphere(0.3 * w, 6, 4), scale=(1, 1.5, 0.5)), pole((across * s - under * 0.45), at_(t) + (across * s - under * 0.45).normalized() * w * 0.93)))
    lit.append(tube([at_(t) for t in (0.9, 0.95, 1.0)], [W(0.9) * 1.12, W(0.95) * 1.15, W(1) * 0.9], 7, (1, 1), under, cap=2))
    return skin, belly, C.same(join(*cup)), C.same(join(*lit))
def spots_on(P, r): return join(*[put(at(sphere(r * k, 8, 5), scale=(1, 1, 0.45)), pole(n, p)) for p, n, k in P])

@item("jacket", "kraken")
def _():
    C = Chains(); left = []
    for i, (fan, x, z, L, r) in enumerate(((30, 0.05, 1.3, 0.94, 0.066), (77, 0.085, 1.21, 1.06, 0.074), (122, 0.07, 1.1, 0.9, 0.066))):
        left += tentacle(C, (x, 0.12, z), fan, L, r, i, 1)
    right = C.flip(left, 0); al = left + right; pick = lambda k: jn(*al[k::4])
    # A ribbed coral belly between two lapels, a scalloped mantle round the shoulders, a tentacle for a belt.
    ribs = join(*[chest(puff(shift(rrect(w, 0.066, 3, 18), 0, z), 0.02, 0.02, 0.86, centre=(0, z)), 0.006 + 0.002 * (i % 2)) for i, (z, w) in enumerate(((1.325, 0.13), (1.266, 0.17), (1.206, 0.19), (1.146, 0.19), (1.086, 0.18)))])
    def mantle(u, v):
        a = TAU * u; k = abs(math.sin(a * 4.5 + PI / 2)); front = max(0, -math.cos(a)) ** 3
        r = 0.105 + (0.135 - 0.05 * front) * v; return (1.1 * r * math.sin(a), 0.012 + 0.86 * r * math.cos(a), 1.425 - 0.05 * v - (0.1 + 0.065 * k - 0.07 * front) * v * v)
    hem = lambda u: Vector(mantle(u, 1.0)); drops = join(*[at(sphere(0.015, 8, 5), tuple(hem((q + 0.5) / 9 + 1 / 18 - 1 / 18))) for q in range(9)])
    belt = lambda q: (1.05 * 0.2 * math.sin(q), -0.8 * 0.2 * math.cos(q), 0.975 + 0.03 * math.sin(q))
    wrap = strand([(*belt(-0.35 + (TAU + 0.55) * k / 16)[:2], belt(-0.35 + (TAU + 0.55) * k / 16)[2] - 0.045 * k / 16, 0.034 - 0.024 * k / 16) for k in range(17)] + [(0.09, -0.2, 0.86, 0.008)], 34, 8, (0.8, 1))
    eye = at(sphere(0.036, 12, 7), (-0.05, -0.172, 0.968), scale=(1, 0.6, 1)); slit = at(pill(0.008, 0.05, 6, 2), (-0.05, -0.194, 0.968), (0, 90, 0), (1, 0.6, 1))
    lights = spots_on([(*on_body(s * a, z, 0.0), k) for s in (1, -1) for a, z, k in ((52, 1.17, 1), (62, 1.1, 0.75), (70, 1.04, 0.55))], 0.021)
    shoulder = arm_at(join(at(sphere(0.088, 14, 8), (0.006, 0, 0), scale=(1.0, 1.08, 0.8)), at(sphere(0.076, 14, 7), (0.012, 0, -0.055), scale=(0.95, 1.05, 0.7))), 0.02)
    curl = arm_at(strand([(0.03 + 0.03 * math.cos(a) * k, 0.075 * math.sin(a) * k, 0.06 + 0.012 * a, 0.03 * k) for a, k in [(q * 0.75, 1 - q * 0.085) for q in range(9)]], 18, 7), 0.03)
    cups = arm_at(join(*[put(lathe([(0, 0), (0.021 * k, 0), (0.021 * k, 0.009), (0.012 * k, 0.011), (0.008 * k, 0.005), (0, 0.004)], 9), pole((1, 0, 0.1), (0.054, 0, z))) for z, k in ((0.085, 1.1), (0.04, 1), (-0.003, 0.88), (-0.042, 0.75))]), 0.35)
    fin = arm_at(sheet(lambda u, v: (0.02 * v, 0.045 + (0.1 * math.sin(PI * min(1, 0.12 + u * 0.95)) ** 0.8 + 0.015 * abs(((u * 4) % 1) * 2 - 1)) * v, -0.09 + 0.2 * u + 0.05 * v), 12, 2, 0.012), 0.35)
    ring_ = arm_at(torus(0.056, 0.02, 16, 7, 1.3), 0.44)
    return [trunk(ABYSS), B("jacket_body_ribs", "jacket_kraken_coral", CORAL, ribs), B("jacket_body_mantle", "jacket", ABYSS, sheet(mantle, 45, 4, 0.018, True)), B("jacket_body_belt", "jacket_kraken_coral", CORAL, wrap),
            B("jacket_body_eye", "jacket_kraken_light", LIGHT, join(eye, lights, drops)), B("jacket_body_slit", "jacket_kraken_ink", INKY, slit),
            mv(B("jacket_body_arms", "jacket", ABYSS, pick(0)), C), mv(B("jacket_body_unders", "jacket_kraken_coral", CORAL, pick(1)), C), mv(B("jacket_body_cups", "jacket_kraken_cup", SUCKER, pick(2)), C), mv(B("jacket_body_lights", "jacket_kraken_light", LIGHT, pick(3)), C),
            *sleeves(ABYSS, 0.067, 0.058), ("sleeve_upper_pad_L", "shoulder_L", "jacket", ABYSS, shoulder), ("sleeve_upper_curl_L", "shoulder_L", "jacket_kraken_coral", CORAL, curl),
            ("sleeve_lower_cups_L", "elbow_L", "jacket_kraken_cup", SUCKER, cups), ("sleeve_lower_fin_L", "elbow_L", "jacket_kraken_coral", CORAL, join(fin, ring_))]

@item("helmet", "kraken")
def _():
    # The beast's own head: a big soft mantle that wobbles behind you, glaring eyes, fins that flare, arms at the neck.
    C = Chains(); MP = [(0, -0.075, 1.67, 0.1), (0, 0.0, 1.725, 0.15), (0, 0.1, 1.79, 0.18), (0, 0.22, 1.845, 0.178), (0, 0.33, 1.875, 0.135), (0, 0.42, 1.87, 0.06)]
    hold = dict(stiff=13, drag=2.0, wind=0.12, heavy=0.25, limit=17); jt = [(0, 0.03, 1.72), (0, 0.17, 1.81), (0, 0.3, 1.865), (0, 0.45, 1.87)]
    bulb = C.soft(warp(strand(MP, 15, 18, (1.04, 0.94), (0, 0, 1), cap=4), lambda v: (v.x * (1 + 0.035 * math.cos(5 * math.atan2(v.x, v.z - 1.8))), v.y, v.z)), jt, **hold)
    P = curve(MP, 40); warts = []
    for t, a, k in ((0.32, 34, 1.0), (0.32, -34, 1.0), (0.5, 0, 1.15), (0.55, 58, 0.9), (0.55, -58, 0.9), (0.7, 28, 0.95), (0.7, -28, 0.95), (0.8, 82, 0.75), (0.8, -82, 0.75), (0.88, 0, 0.75), (0.45, 86, 0.7), (0.45, -86, 0.7)):
        q = int(t * 39); p, h = Vector(P[q][:3]), Vector(P[min(39, q + 1)][:3]) - Vector(P[q - 1][:3]); up = Vector((1, 0, 0)).cross(h).normalized(); up = up if up.z > 0 else -up
        n = up * math.cos(math.radians(a)) + Vector((1, 0, 0)) * math.sin(math.radians(a)); warts.append((p + n * P[q][3] * 0.96, n, k))
    spot = C.same(spots_on(warts, 0.03))
    ex = (0.106, -0.108, 1.66); eye = at(sphere(0.056, 14, 9), ex, (0, 0, 32), (0.85, 0.8, 1)); slit = at(pill(0.0125, 0.078, 7, 2), (0.133, -0.146, 1.66), (0, 82, 40), (1, 0.7, 1))
    lid = strand([(0.028, -0.165, 1.676, 0.014), (0.07, -0.178, 1.7, 0.028), (0.13, -0.142, 1.727, 0.032), (0.17, -0.07, 1.725, 0.022), (0.17, 0.0, 1.7, 0.008)], 11, 8, (1, 0.8)); bag = strand([(0.045, -0.166, 1.625, 0.01), (0.1, -0.158, 1.606, 0.017), (0.155, -0.095, 1.615, 0.012), (0.17, -0.04, 1.64, 0.004)], 8, 6)
    first = len(C.list)
    ear = C.chain(sheet(lambda u, v: (0.135 + (0.11 + 0.03 * abs(((u * 4) % 1) * 2 - 1)) * v * math.cos(math.radians(-50 + 112 * u)) + 0.02 * v, 0.045 + 0.1 * v, 1.63 + (0.16 + 0.04 * abs(((u * 4) % 1) * 2 - 1)) * v * math.sin(math.radians(-50 + 112 * u))), 16, 3, 0.012), "snap", [(0.135, 0.045, 1.63), (0.25, 0.14, 1.66)], 0, 1, axis=(0, 0, 1), rate=30)
    ears = [ear, *C.flip([ear], first)]
    first = len(C.list); arms = []
    for i, (fan, x, y, z, L) in enumerate(((100, 0.13, 0.075, 1.53, 0.3), (150, 0.07, 0.135, 1.505, 0.33))): arms += tentacle(C, (x, y, z), fan, L, 0.036, i + 4, 1, (0, 1, -0.75), 0.75, 5, 3, 6, 7)
    arms += C.flip(arms, first); pick = lambda k: arms[k::4]
    return [H("helmet", "helmet", ABYSS, dome()), mv(H("helmet_mantle", "helmet", ABYSS, jn(bulb, *pick(0))), C), H("helmet_lid_L", "helmet", ABYSS, join(lid, bag)), mv(H("helmet_fins", "helmet_kraken_coral", CORAL, jn(*ears, *pick(1))), C),
            mv(H("helmet_cups", "helmet_kraken_cup", SUCKER, jn(*pick(2))), C), mv(H("helmet_spots", "helmet_kraken_light", LIGHT, jn(spot, *pick(3))), C), H("helmet_eye_L", "helmet_kraken_light", LIGHT, eye), H("helmet_slit_L", "helmet_kraken_ink", INKY, slit)]

def tendril(C, P, i=0, side=1, n=11, k=4, seg=6, **s):
    """A loose thin arm (x, y, z, r): (skin, lit tip), hanging and streaming like cloth."""
    q = curve(P, n); g = C.soft(tube([p[:3] for p in q], [p[3] for p in q], seg, cap=1), joints(P, k), i=i, side=side, **{"stiff": 3.4, "drag": 2.0, "wind": 0.9, "heavy": 0.7, **s})
    return g, C.same(tube([p[:3] for p in q[-3:]], [p[3] * 1.5 + 0.003 for p in q[-3:]], seg, cap=1))
def coil(z0, z1, r0, r1, turns, w0, w1, a0=0.0, n=40, x=None):
    """An arm wound round a leg."""
    x = LEG if x is None else x; return [(x + (r0 + (r1 - r0) * t) * math.sin(a0 + TAU * turns * t), -0.003 - (r0 + (r1 - r0) * t) * math.cos(a0 + TAU * turns * t), z0 + (z1 - z0) * t, w0 + (w1 - w0) * t) for t in [q / (n - 1) for q in range(n)]]

@item("pants", "kraken")
def _():
    C = Chains(); q = coil(0.17, 0.43, 0.084, 0.078, 1.9, 0.031, 0.017, 0.4); wound = tube([p[:3] for p in q], [p[3] for p in q], 8, cap=2)
    cups = join(*[put(lathe([(0.6 * r, 0), (0.6 * r, 0.3 * r), (0.32 * r, 0.36 * r), (0, 0.1 * r)], 8), pole((x - LEG, y, 0), Vector((x, y, z)) + Vector((x - LEG, y, 0)).normalized() * r * 0.93)) for x, y, z, r in q[2::3]])
    side_ = [((LEG + 0.077 * math.sin(a), -0.077 * math.cos(a), z), (math.sin(a), -math.cos(a), 0), k) for a, z, k in ((1.75, 0.8, 1.0), (1.6, 0.735, 0.85), (1.75, 0.675, 0.72), (1.6, 0.62, 0.6))]
    P = [(LEG + 0.065, 0.04, 0.86, 0.034), (LEG + 0.115, 0.1, 0.78, 0.034), (LEG + 0.13, 0.155, 0.66, 0.027), (LEG + 0.125, 0.2, 0.54, 0.018), (LEG + 0.12, 0.225, 0.44, 0.007)]
    arm, tip = tendril(C, P, 0, 1, 12, 5, 7, out=(0.5, 1, 0)); knee = at(puff([(0, -0.062), (0.05, -0.03), (0.056, 0.02), (0.03, 0.055), (0, 0.07), (-0.03, 0.055), (-0.056, 0.02), (-0.05, -0.03)], 0.034, 0.02, 0.8), (LEG, -0.062, 0.485))
    return [T("", "pants", ABYSS, at(pill(0.079, 0.44), (LEG, -0.002, 0.68))), K("", "pants_kraken_ink", INKY, at(pill(0.066, 0.42), (LEG, -0.003, 0.31))), K("_arm", "pants", ABYSS, wound), K("_cups", "pants_kraken_cup", SUCKER, cups), K("_knee", "pants_kraken_coral", CORAL, knee),
            T("_spots", "pants_kraken_light", LIGHT, spots_on(side_, 0.024)), mv(T("_tendril", "pants_kraken_coral", CORAL, arm), C), mv(T("_tip", "pants_kraken_light", LIGHT, tip), C)]

@item("mittens", "kraken")
def _():
    C = Chains(); fist = at(sphere(0.071, 14, 8), (0, 0, -0.008), scale=(0.92, 1.05, 1.02)); fingers = []
    for y in (-0.046, 0.0, 0.046): fingers.append(strand([(0.03, y, -0.03, 0.028), (0.046, y * 1.1, -0.075, 0.023), (0.03, y * 1.15, -0.112, 0.016), (0.0, y * 1.1, -0.115, 0.011), (-0.006, y, -0.092, 0.006)], 8, 7, up=(0, 1, 0), cap=1))
    thumb = strand([(0.005, -0.055, 0.02, 0.025), (0.006, -0.088, -0.01, 0.021), (0.0, -0.09, -0.05, 0.013), (-0.004, -0.07, -0.064, 0.006)], 7, 7, up=(1, 0, 0), cap=1)
    frill = sheet(lambda u, v: ((0.05 + (0.034 + 0.014 * math.cos(TAU * u * 6)) * v) * math.cos(TAU * u), (0.05 + (0.034 + 0.014 * math.cos(TAU * u * 6)) * v) * math.sin(TAU * u), 0.07 + 0.045 * v), 30, 2, 0.012, True)
    here = lambda P: [(*arm_at(([Vector(p[:3])], []), HAND)[0][0], p[3]) for p in P]; loose = []
    for i, y in enumerate((0.03, -0.012)): loose += tendril(C, here([(0.052, y, 0.075, 0.017), (0.075, y + 0.045, 0.06, 0.017), (0.085, y + 0.11, 0.02, 0.012), (0.085, y + 0.17, -0.03, 0.005)]), i, 1, 9, 4, 6, stiff=4, heavy=0.5)
    light = arm_at(join(at(sphere(0.026, 10, 6), (0.061, 0, 0.012), scale=(0.5, 1, 1)), *[at(sphere(0.012, 7, 4), (0.061, y, 0.032), scale=(0.6, 1, 1)) for y in (-0.034, 0.034)]), HAND)
    return [M("", "mittens", ABYSS, arm_at(join(fist, thumb, *fingers), HAND)), M("_frill", "mittens_kraken_coral", CORAL, arm_at(join(frill, at(torus(0.05, 0.018, 16, 6, 1.2), (0, 0, 0.078))), HAND)), M("_light", "mittens_kraken_light", LIGHT, light),
            mv(M("_loose", "mittens_kraken_coral", CORAL, jn(*loose[0::2])), C), mv(M("_tips", "mittens_kraken_light", LIGHT, jn(*loose[1::2])), C)]

@item("boots", "kraken")
def _():
    C = Chains(); b = shoe([(0, 0.075, 0.105, 0.07), (0, 0.0, 0.112, 0.078), (0, -0.1, 0.094, 0.073), (0, -0.18, 0.082, 0.055), (0, -0.25, 0.1, 0.037), (0, -0.285, 0.155, 0.026), (0, -0.255, 0.195, 0.017), (0, -0.215, 0.18, 0.009)], 17)
    cup = lambda y, w: put(lathe([(0, 0), (w, 0), (w, 0.008), (w * 0.55, 0.01), (w * 0.35, 0.004), (0, 0.003)], 9), pole((1, 0, 0.12), (LEG + 0.074 - 0.1 * max(0, -y - 0.06), y, 0.082))); cu = join(*[g for y, w in ((0.035, 0.02), (-0.015, 0.022), (-0.068, 0.02), (-0.115, 0.016)) for g in (cup(y, w), warp(cup(y, w), lambda v: (2 * LEG - v.x, v.y, v.z)))])
    frill = sheet(lambda u, v: (LEG + (0.066 + (0.032 + 0.012 * math.cos(TAU * u * 6)) * v) * math.cos(TAU * u), 0.008 + (0.066 + (0.032 + 0.012 * math.cos(TAU * u * 6)) * v) * math.sin(TAU * u), 0.19 + 0.045 * v), 30, 2, 0.012, True)
    loose = []
    for i, k in enumerate((1, -1)): loose += tendril(C, [(LEG + 0.028 * k, 0.125, 0.115, 0.024), (LEG + 0.045 * k, 0.185, 0.12, 0.021), (LEG + 0.055 * k, 0.25, 0.115, 0.014), (LEG + 0.055 * k, 0.32, 0.105, 0.005)], i, k, 9, 4, 6, stiff=6, heavy=0.15, out=(0, 0.2, 1))
    return [A("boot", "boot_L", ABYSS, b), A("boot_cups", "boots_kraken_cup", SUCKER, cu), A("boot_frill", "boots_kraken_coral", CORAL, join(frill, at(torus(0.066, 0.022, 16, 6, 1.2), (LEG, 0.008, 0.185)))), A("boot_light", "boots_kraken_light", LIGHT, at(sphere(0.027, 10, 6), (LEG, -0.085, 0.163), scale=(1.1, 1.4, 0.6))),
            mv(A("boot_loose", "boots_kraken_coral", CORAL, jn(*loose[0::2])), C), mv(A("boot_tips", "boots_kraken_light", LIGHT, jn(*loose[1::2])), C)]

@item("skis", "kraken")
def _():
    C = Chains(); g, z = ski(1.6, 0.132, 0.038, 0.42, 0.13, 0.16, 0.04, wf=lambda u: 1 - 0.1 * math.sin(PI * u)); e = lambda y: 0.054
    # An arm winding down the board under the boot, off its nose, where the tip curls up and gropes about.
    ys = [0.62 - 1.36 * q / 40 for q in range(41)]; path = [(LEG + 0.024 * math.sin(y * 15), y, z(y) + 0.004, 0.024 + 0.006 * math.sin(PI * (0.62 - y) / 1.36)) for y in ys]
    lie = tube([p[:3] for p in path], [p[3] for p in path], 7, (1, 0.7), cap=1)
    cups = join(*[put(lathe([(0.014 * k, 0), (0.014 * k, 0.007), (0.008 * k, 0.009), (0, 0.003)], 8), pole((0, 0, 1), (x, y, h + r * 0.62))) for (x, y, h, r), k in [(path[q], 1.05 - 0.012 * q) for q in range(18, 40, 2)]])
    n0 = path[-1]; T_ = [(LEG, -0.72, z(-0.72) + 0.006, 0.03), (LEG, -0.83, z(-0.8) + 0.05, 0.031), (LEG, -0.9, z(-0.8) + 0.15, 0.026), (LEG, -0.87, z(-0.8) + 0.25, 0.021), (LEG, -0.78, z(-0.8) + 0.275, 0.016), (LEG, -0.73, z(-0.8) + 0.21, 0.012), (LEG, -0.77, z(-0.8) + 0.165, 0.007)]
    nose, tip = tendril(C, T_, 0, 1, 20, 6, 7, stiff=8.5, drag=1.4, wind=0.35, heavy=0.2, limit=26)
    tail = []
    for i, fan in enumerate((0, 78, -78)): tail += tentacle(C, (LEG + 0.03 * (i == 1) - 0.03 * (i == 2), 0.66, z(0.66) - 0.004), fan, 0.36 if i else 0.42, 0.03, i + 7, 0, (0, 1, 0.32), 1.15, 5, 3, 5, 6)
    rim = join(*[tube([(LEG + k * (0.062 - 0.05 * max(0, (abs(y + 0.03) - 0.72) / 0.08) ** 2), y, z(y) - 0.008) for y in [-0.8 + 1.5 * q / 20 for q in range(21)]], 0.009, 5, cap=1) for k in (1, -1)])
    dots = join(*[at(sphere(0.0125, 7, 4), (LEG + k * 0.042, y, z(y) + 0.002), scale=(1, 1.4, 0.6)) for q, y in enumerate((-0.28, -0.38, -0.48, -0.58, -0.68)) for k in [1 if math.sin(y * 15) < 0 else -1]])
    return [A("ski", "ski_L", ABYSS, g), A("ski_arm", "skis_kraken_coral", CORAL, lie), A("ski_rim", "skis_kraken_ink", INKY, rim), A("ski_cups", "skis_kraken_cup", SUCKER, cups), A("ski_dots", "skis_kraken_light", LIGHT, dots),
            mv(A("ski_nose", "skis_kraken_coral", CORAL, jn(nose, *tail[1::4])), C), mv(A("ski_tail", "ski_L", ABYSS, jn(*tail[0::4])), C), mv(A("ski_tailcups", "skis_kraken_cup", SUCKER, jn(*tail[2::4])), C), mv(A("ski_tips", "skis_kraken_light", LIGHT, jn(tip, *tail[3::4])), C)]

# ================= GRIM (only from live matches): a hooded beast skull, a cloak that burns away, scythes for poles, circling souls. =================
# _grim_soul materials are soulfire (render/finishes.ts); "soul" chains are the little ghosts that circle you (flameRig.ts).
SHADE, PITCH, BONE, SOUL, IRON = "#33374A", "#14161F", "#F3E8D0", "#A6F53A", "#6B7590"
def jag(u, n, lo, hi, seed=0):
    """A torn edge: n teeth of uneven length between lo and hi."""
    k = u * n; i = min(n - 1, int(k)); t = k - i; d = lambda j: 0.5 + 0.5 * math.sin(j * 2.4 + seed); tip = 0.55
    s = t / tip if t < tip else (1 - t) / (1 - tip)
    return lo + (hi - lo) * s * (0.45 + 0.55 * d(i))

@item("jacket", "grim")
def _():
    C = Chains(); f0 = cape(1.415, 0.36, 0.15, 0.39, 0.12, 0.2, 3, 0.04, 0.12)
    L = lambda u: jag(u, 7, 0.66, 1.0, 0.7)
    cloak = sheet(lambda u, v: f0(u, v * (L(u) - 0.03)), 42, 9, 0.022)
    def under(u, v): p = Vector(f0(u, min(1.06, L(u) - 0.17 + 0.2 * v))); return p + Vector((0, 0.006, 0))
    hem = sheet(under, 42, 3, 0.034)
    lining = C.cloth(lambda u, v: f0(u, v), 6, 5, [cloak, hem], out=lambda u: ((u - 0.5) * 0.7, 1, 0), v0=0.08, stiff=2.4, drag=2.2, wind=1.0, heavy=0.95)
    # A torn mantle over the shoulders, and the hood's collar.
    def mantle(u, v):
        a = TAU * u; front = max(0, -math.cos(a)) ** 3; r = 0.1 + (0.165 - 0.05 * front) * v; long_ = 0.7 + 0.45 * jag((u + 0.04) % 1, 9, 0.2, 1.0, 2)
        return (1.12 * r * math.sin(a), 0.012 + 0.84 * r * math.cos(a), 1.44 - 0.04 * v - (0.17 - 0.08 * front) * long_ * v * v)
    # Ribs round a burning heart.
    ribs = []
    for i, (z, w, dz) in enumerate(((1.285, 0.018, 0.02), (1.222, 0.02, 0.03), (1.158, 0.0195, 0.036), (1.097, 0.0165, 0.03))):
        P = []
        for k in range(8):
            t = k / 7; p, n = on_body(9 + (86 - 8 * i) * t, z + dz * math.sin(PI * t * 0.9) - 0.012 * t, 0.014 + 0.012 * math.sin(PI * t)); P.append((*p, w * (1.05 - 0.75 * t ** 2.5)))
        ribs.append(strand(P, 13, 7))
    ribs = join(*ribs); ribs = join(ribs, mirror(ribs))
    stern = join(*[at(sphere(0.026 - 0.002 * i, 10, 6), tuple(on_body(0, 1.29 - 0.064 * i, 0.014)[0]), scale=(0.9, 0.7, 1.25)) for i in range(4)])
    heart = at(sphere(0.105, 14, 8), (0, -0.092, 1.19), scale=(1.1, 0.62, 1.05))
    belt = at(torus(0.19, 0.022, 26, 7, 1.4), (0, 0, 0.955), (0, 0, 0), (1.03, 0.8, 1)); buckle = at(puff([(0, -0.06), (0.03, -0.02), (0.052, 0.03), (0.03, 0.05), (0, 0.036), (-0.03, 0.05), (-0.052, 0.03), (-0.03, -0.02)], 0.022, 0.01, 0.8), (0, -0.168, 0.957))
    # Shoulders: a dark plate with a bone tusk curling up off it.
    cap_ = arm_at(join(at(sphere(0.096, 14, 8), (0.012, 0, 0.012), scale=(1.05, 1.1, 0.72)), at(sphere(0.085, 14, 7), (0.02, 0, -0.045), scale=(1.0, 1.08, 0.62))), 0.02)
    tusks = arm_at(join(strand([(0.05, -0.035, 0.05, 0.036), (0.105, -0.045, 0.075, 0.031), (0.15, -0.04, 0.13, 0.021), (0.16, -0.025, 0.2, 0.004)], 10, 8), strand([(0.055, 0.045, 0.035, 0.029), (0.105, 0.06, 0.05, 0.025), (0.145, 0.068, 0.092, 0.016), (0.155, 0.07, 0.145, 0.003)], 9, 7)), 0.02)
    lit = arm_at(at(torus(0.062, 0.012, 16, 6, 1.2), (0.012, 0, 0)), 0.115)
    brace = arm_at(join(*[at(sphere(0.066, 12, 6), (0.012, 0, 0.05 - 0.052 * i), scale=(1.02 - 0.06 * i, 1.05 - 0.06 * i, 0.5)) for i in range(3)]), 0.36)
    spike = arm_at(strand([(0.05, 0.03, 0.06, 0.024), (0.085, 0.055, 0.09, 0.018), (0.105, 0.075, 0.15, 0.003)], 7, 7), 0.33)
    # Little ghosts. Modelled at the middle of their circle; the game sends them round it.
    souls, eyes, o = [], [], Vector((0, 0, 1.2))
    for i in range(7):
        P = [(0, 0, -0.062, 0.032), (0, 0, -0.015, 0.07), (0, 0, 0.035, 0.062), (0, 0, 0.09, 0.038), (0, 0, 0.145, 0.019), (0, 0, 0.2, 0.003)]
        souls.append(C.chain(at(strand(P, 9, 8), o), "soul", [tuple(o + Vector(p)) for p in ((0, 0, -0.06), (0, 0, 0.035), (0, 0, 0.115), (0, 0, 0.2))], i=i))
        eyes.append(C.same(at(join(*[at(sphere(0.0165, 7, 5), (k * 0.028, -0.063, 0.012), scale=(1, 0.6, 1.45)) for k in (1, -1)], at(sphere(0.014, 7, 4), (0, -0.065, -0.026), scale=(1, 0.5, 1.2))), o)))
    return [trunk(SHADE), mv(B("jacket_body_cloak", "jacket", SHADE, lining[0]), C), mv(B("jacket_body_hem", "jacket_grim_soul", SOUL, lining[1]), C), B("jacket_body_mantle", "jacket_grim_pitch", PITCH, sheet(mantle, 54, 5, 0.02, True)),
            B("jacket_body_ribs", "jacket_grim_bone", BONE, join(ribs, stern, buckle)), B("jacket_body_heart", "jacket_grim_soul", SOUL, heart), B("jacket_body_belt", "jacket_grim_pitch", PITCH, belt),
            mv(B("jacket_body_souls", "jacket_grim_soul", SOUL, jn(*souls)), C), mv(B("jacket_body_faces", "jacket_grim_pitch", PITCH, jn(*eyes)), C),
            *sleeves(SHADE, 0.066, 0.056), ("sleeve_upper_cap_L", "shoulder_L", "jacket_grim_pitch", PITCH, cap_), ("sleeve_upper_tusks_L", "shoulder_L", "jacket_grim_bone", BONE, tusks), ("sleeve_upper_lit_L", "shoulder_L", "jacket_grim_soul", SOUL, lit),
            ("sleeve_lower_brace_L", "elbow_L", "jacket_grim_pitch", PITCH, brace), ("sleeve_lower_spike_L", "elbow_L", "jacket_grim_bone", BONE, spike)]

@item("helmet", "grim")
def _():
    C = Chains()
    # The hood: rings from the face opening to a drooping point behind. (y, centre z, half width, half height, peak)
    R_ = [(-0.265, 1.545, 0.142, 0.17, 0.05), (-0.19, 1.565, 0.172, 0.195, 0.065), (-0.09, 1.585, 0.2, 0.22, 0.06), (0.01, 1.59, 0.212, 0.228, 0.04), (0.11, 1.605, 0.196, 0.212, 0.03), (0.2, 1.65, 0.148, 0.165, 0.02), (0.29, 1.69, 0.095, 0.105, 0.01), (0.38, 1.695, 0.052, 0.055, 0), (0.46, 1.655, 0.02, 0.02, 0)]
    def hood(u, v):
        a = TAU * u; y, z, w, h, pk = curve(R_, 41)[min(40, round(v * 40))]; c = math.cos(a); top = max(0, c)
        return (w * math.sin(a) * (1 - 0.16 * max(0, -c)), y - (0.055 * top ** 2 - 0.04 * max(0, -c)) * max(0, 1 - v * 4), z + h * c + pk * top ** 8)
    shell = C.soft(sheet(hood, 32, 20, 0.024, True), [(0, 0.12, 1.66), (0, 0.24, 1.69), (0, 0.35, 1.7), (0, 0.47, 1.65)], stiff=11, drag=2.0, wind=0.3, heavy=0.4, limit=26)
    rim = tube([Vector(hood(k / 40, 0)) for k in range(40)], 0.021, 7, closed=True)
    # The mask: one smooth face of bone, deep in the hood: a hard brow, burning eyes, and nothing else.
    prof = [(0.098, 1.375), (0.118, 1.43), (0.146, 1.5), (0.164, 1.57), (0.168, 1.63), (0.15, 1.69), (0.12, 1.73)]
    def on(a, z, l=0.0): r = rad(prof, z) + l; q = math.radians(a); return Vector((r * math.sin(q), -1.06 * r * math.cos(q), z))
    low = lambda a: 1.378 + 0.13 * (abs(a) / 60) ** 2.2; high = lambda a: 1.7 - 0.02 * (abs(a) / 60) ** 2
    face_ = plate(prof, low, high, -60, 60, lambda a: 0.012 + 0.016 * math.exp(-(a / 13) ** 2), 1.06, 0.022, 26, 10)
    line = lambda P, l, n=9, seg=7, flat=(1, 0.6): (lambda q: tube([on(p[0], p[1], l) for p in q], [p[2] for p in q], seg, flat, (0, -1, 0), cap=1))(curve(P, n))
    sock = line([(6, 1.535, 0.012), (16, 1.56, 0.041), (30, 1.578, 0.05), (45, 1.604, 0.034), (55, 1.632, 0.007)], 0.018, 12, 9, (1, 0.5)); eye = line([(15, 1.556, 0.004), (25, 1.569, 0.0165), (36, 1.587, 0.0155), (47, 1.613, 0.002)], 0.043, 9, 7, (1, 0.5))
    brow = line([(2, 1.588, 0.014), (15, 1.61, 0.026), (32, 1.645, 0.027), (48, 1.672, 0.014), (57, 1.68, 0.004)], 0.028, 11, 8, (1, 0.9))
    # One long horn, one broken off.
    HP = [(0.13, -0.06, 1.7, 0.045), (0.2, -0.03, 1.775, 0.043), (0.255, 0.05, 1.85, 0.035), (0.262, 0.15, 1.925, 0.026), (0.225, 0.22, 2.005, 0.015), (0.18, 0.24, 2.07, 0.003)]
    horn = strand(HP, 16, 9); q = curve(HP, 40); rings = lambda ks, s: join(*[put(torus(q[k][3] * 1.02, 0.007, 12, 5, 1.2), pole(Vector(q[k + 1][:3]) - Vector(q[k - 1][:3]), q[k][:3])) for k in ks])
    stump = mirror(strand([p for p in HP[:2]] + [(0.24, 0.022, 1.825, 0.038)], 8, 9, cap=1)); br = Vector((-0.243, 0.028, 1.829))
    glow = put(at(sphere(0.03, 9, 5), scale=(1, 1, 0.45)), pole((-0.55, 0.75, 0.7), br))
    return [H("helmet", "helmet_grim_pitch", PITCH, at(sphere(0.158, 18, 10), (0, 0.01, 1.57))), mv(H("helmet_hood", "helmet", SHADE, shell), C), H("helmet_rim", "helmet_grim_pitch", PITCH, rim),
            H("helmet_skull", "helmet_grim_bone", BONE, join(face_, brow, mirror(brow), horn, stump)), H("helmet_holes", "helmet_grim_pitch", PITCH, join(sock, mirror(sock), rings((9, 14, 19, 24), 1), mirror(rings((9,), 1)))),
            H("helmet_eyes", "helmet_grim_soul", SOUL, join(eye, mirror(eye), glow))]

@item("pants", "grim")
def _():
    C = Chains(); thigh = at(pill(0.078, 0.44), (LEG, -0.002, 0.68)); shin = at(pill(0.066, 0.42), (LEG, -0.003, 0.31))
    # Knee: a small fanged skull. Shin: a bone blade.
    knee = at(puff([(0, -0.068), (0.022, -0.05), (0.03, -0.02), (0.056, 0.0), (0.06, 0.04), (0.036, 0.07), (0, 0.078), (-0.036, 0.07), (-0.06, 0.04), (-0.056, 0.0), (-0.03, -0.02), (-0.022, -0.05)], 0.04, 0.02, 0.8), (LEG, -0.064, 0.49))
    kh = join(*[at(sphere(0.0165, 8, 5), (LEG + k * 0.026, -0.098, 0.51), (0, k * 25, 0), (1.15, 0.6, 0.8)) for k in (1, -1)])
    guard = at(puff([(0, -0.1), (0.028, -0.04), (0.042, 0.05), (0.024, 0.1), (0, 0.085), (-0.024, 0.1), (-0.042, 0.05), (-0.028, -0.04)], 0.026, 0.012, 0.82), (LEG, -0.06, 0.335))
    seam = tube([(LEG + 0.079 * math.sin(a), -0.079 * math.cos(a), z) for a, z in ((1.9, 0.86), (1.55, 0.79), (1.85, 0.72), (1.5, 0.65), (1.75, 0.58))], [0.004, 0.011, 0.012, 0.011, 0.004], 6, cap=1)
    straps = join(*[at(torus(0.079, 0.013, 16, 6, 1.5), (LEG, -0.002, z), (0, k, 0)) for z, k in ((0.6, 8), (0.76, -9))])
    # Torn strips off the belt.
    def strip(a, w, L, k):
        def f(u, v): q = a + (u - 0.5) * w * (1 - 0.35 * v); r = 0.105 + 0.035 * v; return (LEG * 0.75 + r * math.sin(q), -r * 0.95 * math.cos(q), 0.92 - (L * (0.82 + 0.18 * jag(u, 2, 0, 1, k))) * v)
        return f
    cl, tips = [], []
    for k, (a, w, L) in enumerate(((0.95, 0.75, 0.36), (1.75, 0.8, 0.46), (2.5, 0.75, 0.4))):
        f = strip(a, w, L, k); g = C.cloth(f, 2, 4, [sheet(lambda u, v: f(u, 0.9 * v), 6, 7, 0.02), sheet(lambda u, v: f(u, 0.84 + 0.16 * v), 6, 2, 0.03)], out=lambda u, a=a: (math.sin(a), -math.cos(a), 0), v0=0.05, stiff=3, drag=2.4, wind=1.0, heavy=0.9, side=1); cl.append(g[0]); tips.append(g[1])
    return [T("", "pants", SHADE, thigh), K("", "pants", SHADE, shin), T("_straps", "pants_grim_pitch", PITCH, straps), K("_bone", "pants_grim_bone", BONE, join(knee, guard)), K("_holes", "pants_grim_pitch", PITCH, kh),
            T("_seam", "pants_grim_soul", SOUL, seam), mv(T("_strips", "pants_grim_pitch", PITCH, jn(*cl)), C), mv(T("_tips", "pants_grim_soul", SOUL, jn(*tips)), C)]

@item("mittens", "grim")
def _():
    fist = at(sphere(0.069, 14, 8), (0, 0, -0.006), scale=(0.92, 1.05, 1.0)); fingers, claws = [], []
    for y in (-0.046, 0.0, 0.046):
        fingers.append(strand([(0.03, y, -0.03, 0.027), (0.047, y * 1.1, -0.068, 0.023), (0.042, y * 1.12, -0.094, 0.019)], 6, 7, up=(0, 1, 0), cap=1))
        claws.append(strand([(0.046, y * 1.1, -0.082, 0.021), (0.034, y * 1.15, -0.118, 0.017), (0.004, y * 1.15, -0.146, 0.01), (-0.028, y * 1.1, -0.15, 0.002)], 8, 7, up=(0, 1, 0), cap=1))
    thumb = strand([(0.005, -0.055, 0.02, 0.025), (0.006, -0.086, -0.005, 0.021), (0.0, -0.09, -0.03, 0.016)], 6, 7, up=(1, 0, 0), cap=1); claws.append(strand([(0.002, -0.09, -0.024, 0.017), (-0.004, -0.088, -0.062, 0.012), (-0.012, -0.066, -0.09, 0.002)], 7, 7, up=(1, 0, 0), cap=1))
    back = join(*[at(sphere(0.021, 9, 6), (0.06, y, -0.018), scale=(0.7, 1, 1.25)) for y in (-0.044, 0, 0.044)]); cuff = join(torus(0.058, 0.018, 16, 6, 1.6), at(torus(0.052, 0.016, 16, 6, 1.3), (0, 0, -0.03)))
    rune = at(puff([(0, -0.03), (0.02, 0), (0, 0.034), (-0.02, 0)], 0.012, 0.006, 0.8), (0.062, 0, 0.026), (0, 0, 90))
    return [M("", "mittens", SHADE, arm_at(join(fist, thumb, *fingers), HAND)), M("_bone", "mittens_grim_bone", BONE, arm_at(join(*claws, back), HAND)), M("_cuff", "mittens_grim_pitch", PITCH, arm_at(cuff, HAND - 0.085)), M("_rune", "mittens_grim_soul", SOUL, arm_at(join(rune, at(torus(0.055, 0.009, 16, 5, 1.1), (0, 0, 0.069))), HAND))]

@item("boots", "grim")
def _():
    b = shoe([(0, 0.08, 0.105, 0.068), (0, 0.0, 0.112, 0.076), (0, -0.1, 0.092, 0.07), (0, -0.18, 0.074, 0.05), (0, -0.26, 0.058, 0.026), (0, -0.31, 0.052, 0.006)], 15)
    plates = join(*[at(sphere(0.077 - 0.006 * i, 14, 7), (LEG, 0.0 - 0.062 * i, 0.128 - 0.018 * i), (22, 0, 0), (1.03, 0.62, 0.72)) for i in range(4)])
    shaft = at(lathe([(0, 0.13), (0.076, 0.135), (0.074, 0.19), (0.084, 0.232), (0.076, 0.24), (0, 0.24)], 18), (LEG, 0.006, 0)); toe = strand([(LEG, -0.235, 0.075, 0.034), (LEG, -0.29, 0.085, 0.026), (LEG, -0.335, 0.115, 0.014), (LEG, -0.345, 0.155, 0.002)], 9, 8)
    spur = strand([(LEG, 0.075, 0.15, 0.026), (LEG, 0.13, 0.165, 0.02), (LEG, 0.165, 0.205, 0.003)], 7, 7); fang = join(*[strand([(LEG + k * 0.07, 0.0, 0.215, 0.018), (LEG + k * 0.09, 0.005, 0.25, 0.013), (LEG + k * 0.095, 0.01, 0.295, 0.002)], 6, 6) for k in (1, -1)])
    line = join(*[tube([(LEG + k * (0.076 - 0.2 * max(0, -y - 0.12)), y, 0.066) for y in (0.05, 0.0, -0.06, -0.12, -0.18, -0.23)], [0.005, 0.01, 0.011, 0.011, 0.009, 0.004], 6, cap=1) for k in (1, -1)])
    return [A("boot", "boot_L", SHADE, join(b, shaft)), A("boot_plates", "boots_grim_pitch", PITCH, plates), A("boot_bone", "boots_grim_bone", BONE, join(toe, spur, fang)), A("boot_line", "boots_grim_soul", SOUL, join(line, at(torus(0.079, 0.01, 18, 5), (LEG, 0.006, 0.2))))]

@item("skis", "grim")
def _():
    C = Chains(); g, z = ski(1.58, 0.128, 0.036, 0.34, 0.09, 0.16, 0.03, wf=lambda u: 1 - 0.14 * math.sin(PI * u))
    # The nose is a scythe: it sweeps up and back over itself.
    BP = [(LEG, -0.58, z(-0.58) - 0.004, 0.06), (LEG, -0.74, z(-0.74) + 0.01, 0.066), (LEG, -0.89, z(-0.8) + 0.075, 0.056), (LEG, -0.955, z(-0.8) + 0.2, 0.042), (LEG, -0.9, z(-0.8) + 0.315, 0.025), (LEG, -0.79, z(-0.8) + 0.36, 0.004)]
    q = curve(BP, 20); steel = tube([p[:3] for p in q], [p[3] for p in q], 8, (0.3, 1), (0, 1, 0.4), cap=1)
    def off(k, w): 
        out = []
        for i in range(2, 20):
            t = (Vector(q[min(19, i + 1)][:3]) - Vector(q[i - 1][:3])).normalized(); n = Vector((1, 0, 0)).cross(t).normalized(); out.append((*(Vector(q[i][:3]) + n * q[i][3] * k), max(0.004, q[i][3] * w)))
        return tube([p[:3] for p in out], [p[3] for p in out], 6, cap=1)
    lit = off(0.9, 0.24)
    # A spine down the board: a knuckle of bone and a small thorn each.
    ys = [-0.5 + 0.075 * k for k in range(4)] + [0.2 + 0.075 * k for k in range(6)]
    spine = join(*[join(at(sphere(0.026, 9, 5), (LEG, y, z(y) + 0.006), scale=(1.25, 0.95, 0.75)), strand([(LEG, y, z(y) + 0.02, 0.013), (LEG, y + 0.012, z(y) + 0.042, 0.009), (LEG, y + 0.034, z(y) + 0.06, 0.002)], 5, 6)) for y in ys])
    rails = join(*[tube([(LEG + k * (0.061 - 0.007 * math.sin(PI * (y + 0.8) / 1.5)), y, z(y) - 0.006) for y in [-0.6 + 1.28 * i / 16 for i in range(17)]], 0.0095, 5, cap=1) for k in (1, -1)])
    fl = [C.soft(strand([(LEG + x, 0.66, z(0.66) + 0.002, r * 0.7), (LEG + x * 1.3, 0.74, z(0.7) + 0.03, r), (LEG + x * 1.7, 0.84, z(0.7) + 0.075, r * 0.62), (LEG + x * 1.9, 0.84 + L, z(0.7) + 0.14, 0.003)], 8, 7), [(LEG + x, 0.68, z(0.66)), (LEG + x * 1.4, 0.77, z(0.7) + 0.045), (LEG + x * 1.9, 0.84 + L, z(0.7) + 0.14)], i=i, side=1, stiff=9, drag=1.4, wind=0.5, heavy=-0.4, limit=28) for i, (x, r, L) in enumerate(((0, 0.036, 0.13), (0.036, 0.026, 0.05), (-0.036, 0.026, 0.05)))]
    return [A("ski", "ski_L", SHADE, g), A("ski_blade", "skis_grim_iron", IRON, steel), A("ski_edge", "skis_grim_soul", SOUL, join(lit, rails)), A("ski_spine", "skis_grim_bone", BONE, spine), mv(A("ski_fire", "skis_grim_soul", SOUL, jn(*fl)), C)]

@item("poles", "grim")
def _():
    # Scythes, blades down: they reach out and back, so in a tuck they trail behind you, points up.
    d = Vector((0.8, 0.6, 0)); n = Vector((0.6, -0.8, 0)); at_ = lambda s, z: Vector((PX, 0, z)) + d * s
    q = curve([(-0.03, -0.03, 0.034), (0.07, -0.062, 0.056), (0.2, -0.066, 0.064), (0.34, -0.012, 0.052), (0.45, 0.095, 0.032), (0.49, 0.215, 0.004)], 20)
    steel = tube([at_(s, z) for s, z, w in q], [w for s, z, w in q], 8, (1, 0.2), tuple(n), cap=1); lit = []
    for i in range(2, 20):  # the glowing edge, on the inside of the curve
        (s0, z0, _w), (s1, z1, _v) = q[i - 1], q[min(19, i + 1)]; L = math.hypot(s1 - s0, z1 - z0); s, z, w = q[i]; lit.append((*at_(s - (z1 - z0) / L * w * 0.86, z + (s1 - s0) / L * w * 0.86), max(0.004, w * 0.24)))
    lit = tube([p[:3] for p in lit], [p[3] for p in lit], 6, (1, 1.1), tuple(n), cap=1)
    wraps = join(*[down(torus(0.0165, 0.0085, 10, 5, 1.5), z) for z in (0.62, 0.58, 0.54, 0.2, 0.16)])
    bone = join(down(sphere(0.036, 10, 7), 0.022), strand([(*at_(-0.02, 0.02), 0.026), (*at_(-0.075, 0.035), 0.019), (*at_(-0.115, 0.085), 0.003)], 7, 7), down(sphere(0.031, 10, 6), 0.9), down(cone(0.018, 0.001, 0.07, 0.002, 7, 1), 0.955))
    tip = put(cone(0.02, 0.001, 0.13, 0.002, 7, 1), Matrix.Translation((PX, 0, -0.125)) @ Euler((PI, 0, 0)).to_matrix().to_4x4())
    return [P("grip", "poles", SHADE, join(GRIP, shaft(0.0155, 0.88, -0.05))), P("blade", "poles_grim_iron", IRON, join(steel, tip)), P("edge", "poles_grim_soul", SOUL, lit), P("bone", "poles_grim_bone", BONE, bone), P("wraps", "poles_grim_pitch", PITCH, wraps)]

only = globals().get("ONLY")
for key, fn in ITEMS.items():
    if only and key not in only and key.split(".")[0] not in only: continue
    build(*key.split("."), fn())
