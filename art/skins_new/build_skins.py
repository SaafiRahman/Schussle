"""All the new skins. In Blender: open art/blender/skidle_skins.blend, then run
exec(open(r"C:/Homework/Skidle/art/skins_new/build_skins.py").read(), {"ONLY": ["helmet"]})
ONLY picks slots or slot.item names (leave it out to build everything)."""
import importlib, sys, math
sys.path.insert(0, r"C:\Homework\Skidle\art\skins_new")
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

@item("helmet", "bandana")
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
    def pleat(v):
        a = math.atan2(v.y, v.x); k = 1 + 0.075 * math.cos(7 * a) * min(1, math.hypot(v.x, v.y) / 0.12)
        return (v.x * k, v.y * k, v.z)
    top = lathe([(0, -0.07), (0.11, -0.072), (0.165, -0.045), (0.198, 0.01), (0.185, 0.066), (0.125, 0.1), (0.055, 0.11), (0, 0.108)], 42)
    return [H("helmet", "helmet", WHITE, at(cone(0.15, 0.142, 0.17, 0.02, 20), (0, 0.022, 1.672), (-11, 0, 0))),
            H("helmet_puff", "helmet", WHITE, at(warp(top, pleat), (0, 0.045, 1.815), (-11, 4, 0))),
            H("helmet_trim", "helmet_chef_trim", RED, at(torus(0.15, 0.015, 24, 6, 1.3), (0, 0.014, 1.606), (-13, 0, 0)))]

@item("helmet", "unicorn")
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
    n = 24
    oval = lambda w, h, k: [(w * math.copysign(abs(math.cos(TAU * i / n)) ** k, math.cos(TAU * i / n)), h * math.copysign(abs(math.sin(TAU * i / n)) ** k, math.sin(TAU * i / n))) for i in range(n)]
    path = curve([(0.015, -0.178, 1.452), (0.085, -0.172, 1.428), (0.165, -0.125, 1.43), (0.238, -0.09, 1.49), (0.276, -0.08, 1.6), (0.296, -0.07, 1.72), (0.3, -0.045, 1.83), (0.284, -0.005, 1.885)], 16)
    return [H("goggles_lens", "goggles_lens", "#1E8FFF", face(puff(oval(0.137, 0.062, 0.75), 0.05, 0.0))),
            H("goggles_rim", "goggles_snorkel_rim", "#2B2F3D", face(puff(oval(0.163, 0.084, 0.7), 0.024, 0.012, 0.92))),
            H("goggles_tube", "goggles_lens", "#1E8FFF", tube(path, 0.027, 10, up=(0, 1, 0.2))),
            H("goggles_tip", "goggles_snorkel_tip", "#FF8A1F", tube(path[-3:], 0.036, 10, up=(0, 1, 0.2))), strap()]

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
def cape(top, bottom, w0, w1, y0, bow, folds=4, ripple=0.045, curl=0.10):
    """A cape off the shoulders: bows out, folds deepen towards the hem, and wraps round the shoulders a little."""
    def f(u, v):
        s = 2 * u - 1; w = w0 + (w1 - w0) * v ** 0.8
        return (s * w, y0 + bow * v ** 1.3 - curl * s * s * (1 - 0.45 * v) + ripple * v * math.cos(folds * PI * s), top + (bottom - top) * v - 0.02 * s * s * (1 - v))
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
    string = chest(tube([(0.045, 0, 1.335), (0.05, 0, 1.27), (0.046, 0, 1.2)], 0.011, 6), 0.012)
    return [trunk(c, 0.195, 1.07, 0.83), B("jacket_body_hem", "jacket_hoodie_rib", w, at(torus(0.168, 0.03, 22, 6, 1.25), (0, 0, 0.862), (0, 0, 0), (1.07, 0.83, 1))),
            B("jacket_body_hood", "jacket", c, at(puff([(x * 0.95, z * 0.95) for x, z in hood], 0.04, 0.042), (0, 0.165, 1.255), (2, 0, 0))),
            B("jacket_body_roll", "jacket", c, tube([p[:3] for p in roll], [p[3] for p in roll], 8)),
            B("jacket_body_pocket", "jacket", c, chest(at(puff(pocket, 0.03, 0.02, 0.88), (0, 0, 1.0)), 0.012)),
            B("jacket_body_string_L", "jacket_hoodie_rib", w, string), *sleeves(c, 0.07, 0.063),
            ("sleeve_lower_cuff_L", "elbow_L", "jacket_hoodie_rib", w, arm_at(torus(0.048, 0.02, 14, 6, 1.3), 0.435))]

@item("jacket", "tuxedo")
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
    c = RED; f = cape(1.405, 0.63, 0.17, 0.335, 0.175, 0.14)
    s = [(x, z + 1.185) for x, z in star_outline(0.085, 0.5)]
    return [trunk(c), B("jacket_body_cape", "jacket", c, sheet(f, 22, 5, 0.028)), B("jacket_body_hem", "jacket_hero_gold", GOLD, tube([f(i / 24, 1) for i in range(25)], 0.02, 6)),
            B("jacket_body_collar", "jacket", c, at(torus(0.112, 0.036, 18, 7), (0, 0.018, 1.405), (-10, 0, 0))),
            B("jacket_body_belt", "jacket_hero_gold", GOLD, at(torus(0.178, 0.028, 22, 6, 1.3), (0, 0, 0.905), (0, 0, 0), (1.05, 0.8, 1))),
            B("jacket_body_emblem", "jacket_hero_gold", GOLD, chest(puff(s, 0.024, 0.02, 0.9, centre=(0, 1.185)), 0.002)),
            B("jacket_body_clasp_L", "jacket_hero_gold", GOLD, at(sphere(0.033, 10, 6), (0.105, -0.085, 1.385))), *sleeves(c, 0.068, 0.06)]

@item("jacket", "captain")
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

# ================= PANTS (hips, knees). Left leg centre x 0.095; knee z 0.48, boot top ~0.21. =================
LEG = 0.095
T = lambda piece, mat, col, g: (f"thigh{piece}_L", "hip_L", mat, col, g)
K = lambda piece, mat, col, g: (f"shin{piece}_L", "knee_L", mat, col, g)
def leg(profile, seg=16, sx=1, sy=1, y=-0.003): return at(lathe(profile, seg), (LEG, y, 0), (0, 0, 0), (sx, sy, 1))

@item("pants", "bells")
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
    grip = join(*[at(sphere(0.03, 8, 5), (LEG, 0.52 + 0.038 * i, 0.045), scale=(1, 0.85, 0.9)) for i in range(4)])
    return [A("ski", "ski_L", WHITE, g), A("ski_fuller", "ski_L", WHITE, join(fuller, fuller2)), A("ski_guard", "skis_sword_gold", GOLD, join(guard, at(sphere(0.042, 10, 6), (LEG, 0.69, 0.052)))),
            A("ski_grip", "skis_sword_grip", "#6B4A2B", grip)]

@item("skis", "galleon")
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
    band = lambda y: at(pill(0.016, 0.135, 8, 2), (LEG, y, z(y) - 0.003), (0, 90, 0), (0.6, 1.2, 1))
    return [A("ski", "ski_L", "#7B4FE0", g), A("ski_ice", "skis_starglide_ice", ICE, ice), A("ski_stars", "skis_starglide_ice", ICE, join(lay(0.058, 0.29), lay(0.06, -0.42), lay(0.04, -0.6))),
            A("ski_bands", "skis_starglide_gold", GOLD, join(band(0.42), band(-0.28)))]

# ================= MITTENS (elbows). Wrist 0.49 m down the arm; the pole grip runs through the hand. =================
M = lambda piece, mat, col, g: (f"mitten{piece}_L", "elbow_L", mat, col, g)
HAND = 0.49

@item("mittens", "boxing")
def _():
    glove = at(sphere(0.086, 14, 9), (0, 0, -0.012), (0, 0, 0), (0.95, 1.05, 1.08)); thumb = tube([(0.02, -0.07, 0.035), (0.016, -0.094, -0.005), (0.01, -0.088, -0.04)], [0.028, 0.034, 0.028], 8, up=(1, 0, 0), cap=2)
    return [M("", "mittens", RED, arm_at(join(glove, thumb), HAND)), M("_cuff", "mittens_boxing_cuff", WHITE, arm_at(join(torus(0.052, 0.024, 16, 6, 1.35)), HAND - 0.085))]

@item("mittens", "lobster")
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
    c = RED; b = shoe([(0, 0.07, 0.1, 0.066), (0, -0.02, 0.105, 0.074), (0, -0.14, 0.09, 0.064), (0, -0.24, 0.1, 0.075), (0, -0.33, 0.112, 0.092), (0, -0.385, 0.108, 0.07)], 11)
    frill = warp(at(torus(0.076, 0.03, 24, 6), (LEG, -0.014, 0.19), (0, 0, 0), (1, 1.2, 1)), lambda v: (v.x, v.y, v.z + 0.013 * math.cos(6 * math.atan2(v.y, v.x - LEG))))
    return [A("boot", "boot_L", c, b), A("boot_puff", "boots_clown_puff", WHITE, join(frill, at(sphere(0.042, 10, 6), (LEG, -0.335, 0.218)), at(sphere(0.034, 10, 6), (LEG, 0.135, 0.125))))]

@item("boots", "moonboot")
def _():
    c = "#7B4FE0"; leg_ = at(lathe(bulges([0.034, 0.13, 0.222], [0.098, 0.1], 0.02, 3, 0.8), 16), (LEG, 0.012, 0), (0, 0, 0), (0.95, 1.08, 1)); toe = warp(at(sphere(0.092, 14, 8), (LEG, -0.12, 0.085), (0, 0, 0), (0.95, 1.15, 0.85)), lambda v: (v.x, v.y, max(0.034, v.z)))
    fluff = warp(at(torus(0.08, 0.034, 20, 7), (LEG, -0.022, 0.226), (4, 0, 0), (1, 1.28, 1)), lambda v: (v.x, v.y, v.z + 0.006 * math.cos(7 * math.atan2(v.y, v.x - LEG))))
    return [A("boot", "boot_L", c, join(leg_, toe)), A("boot_fluff", "boots_moonboot_fluff", WHITE, fluff)]

@item("boots", "pixie")
def _():
    c = "#18B25E"; b = shoe([(0, 0.075, 0.1, 0.066), (0, -0.02, 0.11, 0.078), (0, -0.13, 0.088, 0.066), (0, -0.23, 0.076, 0.044), (0, -0.3, 0.105, 0.032), (0, -0.325, 0.175, 0.024), (0, -0.28, 0.225, 0.016)], 14)
    def collar(u, v):
        a = TAU * u; k = abs(((u * 6) % 1) * 2 - 1); r = 0.074 + (0.05 + 0.012 * (1 - k)) * v
        return (LEG + r * math.cos(a), 0.0 + r * math.sin(a), 0.225 - (0.02 + 0.075 * (1 - k)) * v ** 1.2)
    return [A("boot", "boot_L", c, b), A("boot_collar", "boots_pixie_collar", RED, sheet(collar, 24, 2, 0.018, True)), A("boot_bell", "boots_pixie_bell", GOLD, join(at(sphere(0.036, 10, 6), (LEG, -0.262, 0.212)), at(sphere(0.026, 8, 5), (LEG, 0.132, 0.13))))]

# ================= POLES (hands). Straight down from the mitten at x 0.288: grip z 0.89-0.75, tip z -0.19. =================
P = lambda piece, mat, col, g: (f"pole_{piece}_L", "hand_L", mat, col, g)
PX = 0.288
def down(g, z): return at(g, (PX, 0, z))
def shaft(r, top, bottom, seg=8): return down(pill(r, top - bottom, seg, 2), (top + bottom) / 2)
GRIP = down(pill(0.024, 0.14, 8, 2), 0.818)

@item("poles", "bauble")
def _():
    c = RED; return [P("grip", "poles", c, join(GRIP, shaft(0.013, 0.858, -0.19), down(sphere(0.066, 14, 8), -0.095))),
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
    return [P("grip", "poles_broom_wood", "#A0643A", join(GRIP, shaft(0.016, 0.858, 0.1))), P("bristle", "poles", "#7B4FE0", down(sweep, -0.04)), P("twine", "poles_broom_twine", "#E2C27A", join(down(torus(0.036, 0.014, 12, 6), 0.045), down(torus(0.042, 0.013, 12, 6), 0.02)))]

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
    q = curve([(0, 0.16, 1.5, 0.046), (0, 0.24, 1.505, 0.052), (0, 0.32, 1.475, 0.05), (0, 0.38, 1.415, 0.044), (0, 0.41, 1.34, 0.037)], 5)
    beads = [at(sphere(p[3], 10, 6), (0.006 * (-1) ** i, p[1], p[2]), (-40, 0, 0), (1.1, 1, 0.95)) for i, p in enumerate(q)]
    return head(*beads, at(cone(0.034, 0.012, 0.075, 0.01, 8, 1), (0, 0.428, 1.262), (172, 0, 0))) + [H("hair_tie", "hair_braid_tie", "#FF6FB5", at(torus(0.027, 0.013, 12, 6), (0, 0.42, 1.302), (-12, 0, 0)))]

@item("head", "puffs")
def _(): return head(*[at(sphere(0.078, 14, 8), (k * 0.15, 0.075, 1.45)) for k in (1, -1)])

@item("head", "mullet")
def _():
    def fall(u, v):
        a = (u - 0.5) * 2 * math.radians(88); k = abs(((u * 5) % 1) * 2 - 1); r = 0.14 + 0.075 * v ** 1.6
        return (r * math.sin(a), 0.012 + r * math.cos(a), 1.51 - (0.085 + 0.045 * (1 - k)) * v)
    return head(sheet(fall, 20, 4, 0.034))

only = globals().get("ONLY")
for key, fn in ITEMS.items():
    if only and key not in only and key.split(".")[0] not in only: continue
    build(*key.split("."), fn())
