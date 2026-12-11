"""The v2 hats made of cloth: beanie, cap, Santa hat. Built from nothing.

Run from the repo root (Blender 4.2 or newer; made with 5.3):

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/wear/hats_soft.py -- [options]

    (no options)         build all three, write slashed/assets/wear/v2/hat-<id>.glb and v2/thumb/hat-<id>.webp,
                         then read each GLB back and print it against the v2 contract
    --only beanie,cap    only these
    --check              also render each written GLB into --tmp as check-<id>.png: seated on a stand-in card's
                         top-right corner (front, three-quarter, behind, and with the card 150 px wide), and alone
                         from the side and from below, into the opening. Any face seen from its wrong side shows
                         pink there and is counted.
    --blend              keep a .blend of each hat in exports/wear/v2/ (not tracked)
    --tmp <dir>          where pictures in progress and check pictures go (default: the system temp folder)

The v2 contract is written out at the top of hats_hard.py. In short: a unit is the card's height; +Y up the hat's
axis, +Z its front (here in Blender: up +Z, front -Y); the origin is the middle of the opening, the rim on y = 0 and
nothing below y = -0.01; the opening's inner radius 0.20 exactly; hollow, a real wall, a rolled lip, and inside clear
of the cone from radius 0.215 at y = 0 to a point at y = 0.23 (the card's corner); within 0.30 of the axis and 0.55
high (the Santa hat's tip may hang 0.45 out); a float per point, _flex (in the file _FLEX), 0 at the rim up to 1 where
floppiest. Here: the beanie's knit 0 to 0.25 and its pom 0.8; the cap 0 and its brim 0.08; the Santa hat's body 0 to
0.3, its tip on up to 1 and its pom 1. The Santa hat's tip falls to +X. `ink…` materials are near-white and take
the wearer's colour on the page. About 300 KB a file at most.

These three are cloth, so unlike the hard hats they carry pictures: each cloth is one small tile that repeats (a
knit, a twill, a fur, a felt), drawn here with numpy as a height, then written as colour, relief (a normal map,
green up) and occlusion/roughness/metal, all JPEG. The big shapes (the ribs of the knit, the seams of the cap, the
lumps of the fur) are in the mesh, because on a phone a hat is under a hundred pixels wide.
"""
import bpy, sys, os, json, struct, argparse, tempfile
import numpy as np
from math import pi, sin, cos, tan, radians
from mathutils import Matrix, Vector, noise

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(REPO, 'slashed', 'assets', 'wear', 'v2')
CARD = os.path.join(REPO, 'slashed', 'assets', 'card')
CARD_W, CARD_T = 1.5858, 0.0142
OPEN = 0.200                                               # the opening's inner radius
CONE_R, CONE_H = 0.215, 0.23                               # where the card's corner goes: keep the inside clear of it
MAX_R, MAX_Y, MIN_Y, MAX_KB = 0.30, 0.55, -0.01, 300
TIP_R = 0.45                                               # how far out the Santa hat's tip may hang
LIP_TOP = 0.05                                             # up to here is the lip; above it the inside must clear the cone
TEST_INK = (0.181, 0.434, 1.0)                             # (118, 176, 255) / 255 in linear: the check pictures' wearer
INK = 0.9                                                  # an ink material's base colour before the page tints it

ap = argparse.ArgumentParser()
ap.add_argument('--only', default='beanie,cap,santa')
ap.add_argument('--check', action='store_true')
ap.add_argument('--blend', action='store_true')
ap.add_argument('--tmp', default=os.path.join(tempfile.gettempdir(), 'hats-soft'))
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
TMP = os.path.abspath(args.tmp)
os.makedirs(TMP, exist_ok=True)
os.makedirs(os.path.join(OUT, 'thumb'), exist_ok=True)


def smooth(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def roll(rl, a0, a1, k, r_in=OPEN, foot=0.0):
    """The rolled lip, as profile points (radius, height): an arc of the circle whose innermost point is at `r_in`
    and whose lowest is at `foot`, from angle a0 to a1 in degrees (180 innermost, 270 the foot, 360 outermost)."""
    rc, zc = r_in + rl, foot + rl
    angs = list(np.linspace(a0, a1, k))
    if a0 < 180 < a1 and min(abs(a - 180) for a in angs) > 1e-9:   # the innermost point is always one of them
        angs = sorted(angs + [180.0])
    return [(rc + rl * cos(radians(a)), zc + rl * sin(radians(a)), a) for a in angs]


# ───────────────────────────────────────────────────────────────── pictures (rows run bottom to top, as Blender keeps them)

def tile_noise(n, seed, lo, hi, sx=1.0, sy=1.0):
    """Noise that repeats: random, keeping only between `lo` and `hi` waves across the tile. 0..1."""
    rng = np.random.default_rng(seed)
    f = np.fft.fft2(rng.standard_normal((n, n)))
    k = np.fft.fftfreq(n) * n
    kx, ky = np.meshgrid(k, k)
    r = np.hypot(kx * sx, ky * sy)
    a = np.fft.ifft2(f * np.exp(-(r / hi) ** 2) * (1 - np.exp(-(r / lo) ** 2))).real
    return (a - a.min()) / (a.max() - a.min())


def relief(h, k, wrap=True):
    """A height (in texels times `k`) as a tangent-space normal map, green up."""
    if wrap:
        dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
        dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    else:
        dy, dx = np.gradient(h)
    nx, ny = -dx * k, -dy * k
    l = np.sqrt(nx * nx + ny * ny + 1)
    return np.dstack([nx / l, ny / l, 1 / l]) * 0.5 + 0.5


def picture(name, a, kind):
    """Write one map as a JPEG and load it back as a file, so the exporter passes it on as it is.
    kind: 'colour' (sRGB) or 'data' (a normal map, or occlusion/roughness/metal)."""
    if a.ndim == 2:
        a = np.dstack([a, a, a])
    h, w = a.shape[:2]
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(a, 0, 1)
    im = bpy.data.images.new(name, w, h, alpha=False, is_data=kind != 'colour')
    im.pixels.foreach_set(px.ravel())
    path = os.path.join(TMP, name + '.jpg')
    im.file_format = 'JPEG'
    im.save(filepath=path, quality=88)
    bpy.data.images.remove(im)
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = 'sRGB' if kind == 'colour' else 'Non-Color'
    return im


def occlusion_socket():
    g = bpy.data.node_groups.get('glTF Material Output')
    if not g:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return g


def mat(name, rgb=(1, 1, 1), rough=0.85, metal=0.0, colour=None, normal=None, orm=None, bump=1.0):
    """Principled only. `orm`: R occlusion, G roughness, B metal, one picture for all three."""
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    m.use_backface_culling = True                          # every part is closed: one side is enough
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal

    def tex(im):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = im
        return t
    if colour:
        nt.links.new(tex(colour).outputs['Color'], b.inputs['Base Color'])
    if normal:
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = bump
        nt.links.new(tex(normal).outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if orm:
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(tex(orm).outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
        g = nt.nodes.new('ShaderNodeGroup')
        g.node_tree = occlusion_socket()
        nt.links.new(sep.outputs['Red'], g.inputs['Occlusion'])
    return m


def inside_mat(grey=0.02):
    return mat('inside', (grey, grey, grey * 1.05), rough=1.0)   # the inside of the hat, in its own shadow


# ───────────────────────────────────────────────────────────────── mesh

class Build:
    """Faces by hand. A lattice's rows run up (or along), its columns anticlockwise seen from above: that faces out.
    Rows that run down the inside, out round the lip and up the outside therefore face out of the cloth everywhere.
    Every point carries its _flex."""

    def __init__(self):
        self.v, self.fx, self.f, self.uv, self.m, self.sm = [], [], [], [], [], []

    def add(self, pts, flex=0.0):
        pts = np.asarray(pts, float).reshape(-1, 3)
        base = len(self.v)
        self.v.extend(tuple(p) for p in pts)
        self.fx.extend(np.broadcast_to(np.asarray(flex, float), pts.shape[:1]).ravel().tolist()
                       if np.ndim(flex) == 0 else np.asarray(flex, float).ravel().tolist())
        assert len(self.fx) == len(self.v)
        return base

    def face(self, q, t, mi, smooth_, flip):
        q, t = [int(k) for k in q], [(float(x[0]), float(x[1])) for x in t]
        if flip:
            q.reverse(); t.reverse()
        self.f.append(q); self.uv.append(t); self.m.append(mi); self.sm.append(smooth_)

    def grid(self, P, UV, mi=0, wrap=True, wrap_rows=False, flip=False, smooth_=True, row_mi=None, flex=0.0):
        """P: rows x columns x 3. UV: one more column when `wrap`, one more row when `wrap_rows`.
        flex: one number, or one per point (rows x columns)."""
        P = np.asarray(P, float)
        R, C = P.shape[:2]
        idx = self.add(P.reshape(-1, 3), flex) + np.arange(R * C).reshape(R, C)
        for i in range(R if wrap_rows else R - 1):
            i2 = (i + 1) % R
            for j in range(C if wrap else C - 1):
                j2 = (j + 1) % C
                self.face([idx[i, j], idx[i, j2], idx[i2, j2], idx[i2, j]],
                          [UV[i][j], UV[i][j + 1], UV[i + 1][j + 1], UV[i + 1][j]],
                          mi if row_mi is None else row_mi[i], smooth_, flip)
        return idx

    def fan(self, ring, centre, uv_ring, uv_c, mi=0, flip=False, flex=0.0):
        """Close a ring of a lattice onto one point. Faces up when the ring runs anticlockwise."""
        c = self.add([centre], flex)
        n = len(ring)
        for j in range(n):
            self.face([ring[j], ring[(j + 1) % n], c], [uv_ring[j], uv_ring[j + 1], uv_c], mi, True, flip)

    def poly(self, pts, mi=0, uv=None, flex=0.0):
        base = self.add(pts, flex)
        self.face(range(base, base + len(pts)), uv or [(0.5, 0.5)] * len(pts), mi, False, False)

    def prism(self, outline, origin, right, up, out, lo, hi, chamfer, mi, flex=0.0):
        """A flat badge: `outline` (anticlockwise, in right/up) raised from `lo` to `hi` along `out`, top edge chamfered."""
        o, r, u, n = (np.asarray(x, float) for x in (origin, right, up, out))
        pt = lambda p, d: o + r * p[0] + u * p[1] + n * d
        k = len(outline)
        top = inset(outline, chamfer)
        for i in range(k):
            a, b = outline[i], outline[(i + 1) % k]
            ta, tb = top[i], top[(i + 1) % k]
            self.poly([pt(a, lo), pt(b, lo), pt(b, hi - chamfer), pt(a, hi - chamfer)], mi, flex=flex)
            self.poly([pt(a, hi - chamfer), pt(b, hi - chamfer), pt(tb, hi), pt(ta, hi)], mi, flex=flex)
        self.poly([pt(p, hi) for p in top], mi, flex=flex)

    def object(self, name, mats):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', [c for q in self.uv for t in q for c in t])
        me.polygons.foreach_set('material_index', self.m)
        me.polygons.foreach_set('use_smooth', self.sm)
        for m in mats:
            me.materials.append(m)
        me.update()
        n = len(me.polygons)
        me.validate()
        assert len(me.polygons) == n, 'a face was thrown out of %s' % name
        assert len(me.vertices) == len(self.fx)
        me.attributes.new('_flex', 'FLOAT', 'POINT').data.foreach_set('value', np.clip(np.array(self.fx, np.float32), 0, 1))
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def inset(poly, d):
    """A convex anticlockwise outline moved in by d on every side."""
    k, out = len(poly), []
    for i in range(k):
        p0, p1, p2 = (np.asarray(poly[(i + j) % k], float) for j in (-1, 0, 1))
        rows, rhs = [], []
        for a, b in ((p0, p1), (p1, p2)):
            e = (b - a) / np.linalg.norm(b - a)
            nrm = np.array([-e[1], e[0]])
            rows.append(nrm); rhs.append(nrm @ a + d)
        out.append(np.linalg.solve(np.array(rows), np.array(rhs)))
    return out


def uvgrid(us, vs):
    return np.stack(np.meshgrid(np.asarray(us, float), np.asarray(vs, float)), -1)


def arclen(pts):
    pts = np.asarray(pts, float)
    return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])


def lumps(p, f, seed=0.0):
    """Soft 3D noise at a point, about -1..1."""
    v = Vector((float(p[0]), float(p[1]), float(p[2])))
    o = Vector((seed, seed * 1.7, seed * 0.3))
    return 0.65 * noise.noise(v * f + o) + 0.35 * noise.noise(v * (f * 2.6) + o * 3.1)


def ball(B, centre, R, amp, f, seed, mi, flex, rows=11, cols=22, uvs=2.0):
    """A lumpy ball (a pom): latitude rows, closed top and bottom."""
    lat, lon = np.radians(np.linspace(-78, 78, rows)), np.linspace(0, 2 * pi, cols, endpoint=False)
    c = np.asarray(centre, float)
    P = np.zeros((rows, cols, 3))
    for i, la in enumerate(lat):
        for j, lo in enumerate(lon):
            d = np.array([cos(la) * cos(lo), cos(la) * sin(lo), sin(la)])
            P[i, j] = c + d * (R + amp * lumps(c + d * R, f, seed))
    UV = uvgrid(np.arange(cols + 1) / cols * uvs, np.linspace(0, 1, rows) * uvs / 2)
    idx = B.grid(P, UV, mi, flex=flex)
    B.fan(idx[-1], c + (0, 0, R + amp * lumps(c + (0, 0, R), f, seed)), UV[-1], (uvs / 2, uvs / 2 + 0.05), mi, flex=flex)
    B.fan(idx[0], c - (0, 0, R + amp * lumps(c - (0, 0, R), f, seed)), UV[0], (uvs / 2, -0.05), mi, flip=True, flex=flex)


# ───────────────────────────────────────────────────────────────── beanie
# A ribbed knit pulled down over the corner: a deep folded cuff whose fold is the rolled lip, a round crown with its
# ribs running up to meet under a fat yarn pom, a woven label on the cuff's front. The pom takes the wearer's colour.

def knit_maps():
    """One tile: two ribs across, four stitches up. Each rib is a column of V stitches, as a knit rib shows."""
    n = 256
    v, u = np.mgrid[0:n, 0:n] / n
    d = np.abs((u * 2) % 1.0 - 0.5) * 2                    # 0 down the middle of a rib, 1 in the groove beside it
    leg = (v * 4 - 0.85 * d) % 1.0                         # the two legs of a stitch climb away from the middle
    strand = np.sin(pi * leg) ** 0.8
    env = np.clip(1 - d ** 3, 0, 1)                        # the rib rounds off into the groove
    meet = 0.62 + 0.38 * np.clip(d / 0.13, 0, 1)           # the dip where the legs meet
    twist = 0.5 + 0.5 * np.sin(2 * pi * (leg * 3 + d * 2.5))   # the ply of the yarn
    fuzz = tile_noise(n, 11, 18, 70)
    h = (strand * (0.86 + 0.14 * twist)) * env * meet
    hh = 0.86 * h + 0.14 * fuzz
    heather = tile_noise(n, 12, 30, 110)
    col = 0.40 * (0.36 + 0.64 * h) * (0.86 + 0.28 * heather)
    orm = np.dstack([0.45 + 0.55 * smooth(h * 1.3), np.full((n, n), 0.93) - 0.06 * h, np.zeros((n, n))])
    return picture('knit-c', col, 'colour'), picture('knit-n', relief(hh, 7.0), 'data'), picture('knit-orm', orm, 'data')


def yarn_map():
    """The pom: loose cut yarn, fine strands in every direction."""
    n = 128
    h = 0.6 * tile_noise(n, 51, 12, 40) + 0.4 * (1 - np.abs(2 * tile_noise(n, 52, 6, 22) - 1))
    return picture('yarn-n', relief(h, 9.0), 'data')


def patch_maps():
    """The woven label: a plain weave, an overlocked edge, the slash stitched in dark thread."""
    W, H = 256, 128
    y, x = np.mgrid[0:H, 0:W].astype(float) + 0.5
    edge = np.minimum(np.minimum(x, W - x), np.minimum(y, H - y))
    rim = np.where(edge < 14, np.sin(pi * np.clip(edge / 14, 0, 1)) ** 0.6, 0.0)
    thread = 0.5 + 0.5 * np.sin(2 * pi * (x + y) / 4.5)
    weave = 0.5 + 0.5 * np.sin(2 * pi * x / 5.4) * np.sin(2 * pi * y / 5.4)
    hh, sw, lean_ = 37.0, 13.5, 16.0
    xs = (x - W / 2) - (y - H / 2) / hh * lean_
    sd = np.maximum(np.abs(xs) - sw, np.abs(y - H / 2) - hh)
    glyph = np.clip(0.5 - sd / 1.6, 0, 1)
    satin = 0.5 + 0.5 * np.sin(2 * pi * y / 3.2)
    h = 0.22 * weave * (edge >= 14) + 0.95 * rim * (0.78 + 0.22 * thread)
    h = h * (1 - glyph) + glyph * (0.75 + 0.12 * satin)
    col = (0.97 - 0.07 * (1 - weave)) * (edge >= 14) + (0.84 + 0.12 * thread) * (edge < 14)
    col = col * (1 - glyph) + glyph * (0.07 + 0.04 * satin)
    return picture('patch-c', col, 'colour'), picture('patch-n', relief(h, 5.0, wrap=False), 'data')


def build_beanie():
    kc, kn, korm = knit_maps()
    yn = yarn_map()
    pc, pn = patch_maps()
    WOOL, PATCH, POM, INSIDE = range(4)
    mats = [mat('wool', colour=kc, normal=kn, orm=korm, bump=1.0),
            mat('ink_patch', colour=pc, normal=pn, rough=0.8, bump=1.0),
            mat('ink_pom', (INK, INK, INK), rough=0.95, normal=yn, bump=1.0), inside_mat(0.03)]
    B = Build()
    N, SEG = 18, 5                                         # ribs, and lattice columns to a rib
    C = N * SEG
    th = 2 * pi * np.arange(C) / C
    ct, st = np.cos(th), np.sin(th)
    rib = (0.5 - 0.5 * np.cos(2 * pi * np.arange(C) / SEG)) ** 0.65   # 0 in a groove, 1 on the middle of a rib
    us = np.arange(C + 1) / SEG / 2                        # the knit tile is two ribs wide
    TOP = 0.405
    flex = lambda z: 0.25 * np.clip((np.asarray(z) - 0.02) / (TOP - 0.02), 0, 1) ** 1.5

    # one profile, (radius, height, how deep the ribs, material of the band above): down the inside, round the fold
    # of the cuff (the rolled lip), up the cuff, over its top edge, into the groove under it, and over the crown
    RL, sq = 0.0215, 2.35
    prof = []
    ZI, HI = 0.12, 0.262                                  # the inside: a dome, then straight down inside the cuff
    for p in np.radians(np.linspace(86, 0, 7)):
        prof.append((OPEN * cos(p) ** (2 / sq), ZI + HI * sin(p) ** (2 / sq), 0.0, INSIDE))
    for z in np.linspace(ZI, RL, 5)[1:-1]:
        prof.append((OPEN, z, 0.0, WOOL))
    for r, z, a in roll(RL, 180, 360, 7):
        prof.append((r, z, 0.013 * max(0.0, cos(radians(a))) ** 2, WOOL))
    for r, z, k in ((0.244, 0.045, 1.0), (0.245, 0.070, 1.0), (0.2445, 0.092, 1.0), (0.2415, 0.106, 0.8),
                    (0.2355, 0.1135, 0.55), (0.2285, 0.1155, 0.3), (0.2235, 0.1115, 0.15), (0.2245, 0.1215, 0.3)):
        prof.append((r, z, 0.013 * k, WOOL))
    ZB, HB, AB = 0.118, TOP - 0.118, 0.229                 # the crown: a slightly square dome
    for p in np.radians(4 + 84.7 * (np.arange(14) / 13) ** 0.9):
        k = cos(p) ** (2 / sq)
        prof.append((AB * k, ZB + HB * sin(p) ** (2 / sq), 0.012 * k ** 0.6, WOOL))
    prof[6] = (OPEN, ZI, 0.0, WOOL)                      # knit from here down: it shows at the opening
    P = np.array([np.stack([(r + a * rib) * ct, (r + a * rib) * st, np.full(C, z)], 1) for r, z, a, _ in prof])
    v = arclen([(r, 0, z) for r, z, _, _ in prof]) / (4 * pi * 0.245 / N) + 0.37
    UV = uvgrid(us, v)
    idx = B.grid(P, UV, row_mi=[m for _, _, _, m in prof], flex=flex(P[..., 2]))
    B.fan(idx[0], (0, 0, ZI + HI + 0.001), UV[0], (us[C // 2], v[0] - 0.05), INSIDE, flip=True, flex=float(flex(ZI + HI)))
    B.fan(idx[-1], (0, 0, TOP + 0.002), UV[-1], (us[C // 2], v[-1] + 0.05), WOOL, flex=float(flex(TOP)))

    # the pom: a fat ball of cut yarn, sunk a little into the top
    ball(B, (0, 0, TOP + 0.047), 0.066, 0.011, 11.0, 3.0, POM, 0.8, rows=13, cols=26, uvs=3.0)

    # the label on the front of the cuff, a little to the wearer's left
    w, h0, h1 = 0.13, 0.034, 0.086
    a0, top, skirt = 0.5 * pi * 3 + 0.16, 0.2445 + 0.013 + 0.004, 0.2445 - 0.002
    ss = np.concatenate([[-w / 2 - 0.003], np.linspace(-w / 2, w / 2, 9), [w / 2 + 0.003]])
    zs = np.concatenate([[h0 - 0.003], np.linspace(h0, h1, 5), [h1 + 0.003]])
    Pp = np.zeros((len(zs), len(ss), 3))
    for i, z in enumerate(zs):
        for j, s in enumerate(ss):
            t = a0 + s / 0.245
            d = skirt if i in (0, len(zs) - 1) or j in (0, len(ss) - 1) else top
            Pp[i, j] = (d * cos(t), d * sin(t), z)
    B.grid(Pp, uvgrid(np.clip(ss / w + 0.5, 0, 1), np.clip((zs - h0) / (h1 - h0), 0, 1)), PATCH, wrap=False, flex=flex(Pp[..., 2]))
    return B.object('hat-beanie', mats)


# ───────────────────────────────────────────────────────────────── cap
# A six-panel cap, upright: stitched seams in grooves, a button on top, a stiff short peak at the front (as long as
# 0.30 from the axis allows), black on top and in the wearer's colour underneath, the slash in the card's metal on
# the front panel, a strap across the back. Its sweatband rolls under to make the lip.

def twill_maps():
    """Cotton twill: fine ribs on the diagonal."""
    n, W = 256, 20
    v, u = np.mgrid[0:n, 0:n] / n
    wale = np.sin(pi * ((u * W + v * W) % 1.0)) ** 1.3
    floats = 0.5 + 0.5 * np.sin(2 * pi * (u - v) * W * 2.5)
    fuzz = tile_noise(n, 21, 25, 90)
    h = 0.85 * wale * (0.75 + 0.25 * floats) + 0.15 * fuzz
    col = (0.125 + 0.10 * h) * (0.9 + 0.2 * tile_noise(n, 22, 3, 12))
    orm = np.dstack([0.6 + 0.4 * wale, np.full((n, n), 0.9) - 0.08 * wale, np.zeros((n, n))])
    return picture('twill-c', col, 'colour'), picture('twill-n', relief(h, 2.6), 'data'), picture('twill-orm', orm, 'data')


def brim_map():
    """The brim's cloth: the same twill with one row of stitching across each tile."""
    n = 128
    v, u = np.mgrid[0:n, 0:n] / n
    wale = np.sin(pi * ((u * 10 + v * 5) % 1.0)) ** 1.3
    row = np.exp(-((v - 0.5) * n / 3.2) ** 2)
    stitch = (np.sin(2 * pi * u * 6) > -0.3).astype(float)
    h = 0.55 * wale * (1 - row) - 0.9 * row + 0.8 * row * stitch * np.exp(-((v - 0.5) * n / 1.8) ** 2)
    return picture('brim-n', relief(h, 3.2), 'data')


def build_cap():
    tc, tn, torm = twill_maps()
    bn = brim_map()
    TWILL, BRIM, INKM, METAL, INSIDE = range(5)
    mats = [mat('twill', colour=tc, normal=tn, orm=torm, bump=1.0),
            mat('brim', (0.022, 0.022, 0.024), rough=0.86, normal=bn),
            mat('ink', (INK, INK, INK), rough=0.8, normal=bn),
            mat('metal', (0.755, 0.765, 0.78), rough=0.45, metal=1.0),
            inside_mat(0.025)]
    B = Build()
    RL = 0.014                                              # the sweatband's roll
    lip = roll(RL, 180, 360, 10)
    R0, ZR = lip[-1][0], lip[-1][1]                         # the crown rises from the roll's outermost line
    HC, BACK_SHIFT = 0.262, 0.02                            # the crown's height over that; its top sits a little back
    ZI = 0.05                                               # inside, the wall stands straight up to here before it domes over
    FRONT = 1.5 * pi                                        # the front is -Y

    def crown(th, ph, inner=False):
        """A point on the crown: `th` round it, `ph` from the rim (0) over to the top (90 degrees)."""
        th, ph = np.asarray(th, float), np.asarray(ph, float)
        c, s = np.cos(th), np.sin(th)
        sq = 2.25 + 1.0 * (1 - s) / 2                       # the front stands up squarer than the back
        k, hf = np.cos(ph) ** (2 / sq), np.sin(ph) ** (2 / sq)
        if inner:                                           # smooth, and inside the outside everywhere: 0.014 k and more
            rad, H, z0 = OPEN * k, HC - 0.016 - (ZI - ZR), ZI
        else:
            seam = np.abs(np.sin(3 * th))                   # 0 on a seam, 1 in the middle of a panel
            off = np.degrees(np.arcsin(np.clip(seam, 0, 1))) / 3
            puff = 1 - 0.03 * (1 - seam ** 0.55) * smooth(hf / 0.45)
            rad = R0 * k * puff - 0.007 * np.exp(-(off / 1.8) ** 2) * k * smooth(hf / 0.06)
            H, z0 = HC, ZR
        return np.stack([rad * c, rad * s + BACK_SHIFT * hf ** 2, z0 + H * hf], -1)

    beside = [0, 1.2, 2.8, 6, 11, 17, 23.5, 30, 36.5, 43, 49, 54, 57.2, 58.8]   # drawn close beside each seam
    th = np.radians([k * 60 + o for k in range(6) for o in beside])
    C = len(th)
    us = np.concatenate([th, [2 * pi]]) / (2 * pi) * 12
    ct, st = np.cos(th), np.sin(th)
    phs = np.radians([0, 4, 9, 15, 22, 30, 38, 46, 54, 62, 69, 75, 80, 84, 87, 89])
    inn = np.radians([89, 84, 75, 62, 46, 30, 15, 5, 0])
    rows = [crown(th, p, True) for p in inn]                          # down the inside
    rows += [np.stack([r * ct, r * st, np.full(C, z)], 1) for r, z, _ in lip]   # round the sweatband
    rows += [crown(th, p) for p in phs[1:]]                           # and up over the crown
    mis = [INSIDE] * len(inn) + [TWILL] * (len(lip) - 1) + [TWILL] * (len(phs) - 1)
    vs = arclen([np.r_[R[0, 0], R[0, 1], R[0, 2]] for R in rows]) * 9
    UV = uvgrid(us, vs)
    idx = B.grid(rows, UV, row_mi=mis)
    B.fan(idx[0], crown(0.0, radians(90), True) + (0, 0, 0.001), UV[0], (6, vs[0] - 0.05), INSIDE, flip=True)
    apex = crown(0.0, radians(90))
    B.fan(idx[-1], apex + (0, 0, 0.001), UV[-1], (6, vs[-1] + 0.05), TWILL)

    # the button on top
    bt = np.linspace(0, 2 * pi, 20, endpoint=False)
    brows = [np.stack([0.032 * cos(q) * np.cos(bt), 0.032 * cos(q) * np.sin(bt), np.full(20, 0.019 * sin(q))], 1) + apex - (0, 0, 0.004)
             for q in np.radians([-20, 10, 35, 60, 80])]
    bi = B.grid(brows, np.full((5, 21, 2), 0.5), INKM)
    B.fan(bi[-1], apex + (0, 0, 0.0155), np.full((21, 2), 0.5), (0.5, 0.5), INKM)

    # the peak: flat, tipped up a little, its root sunk into the crown's wall over the sweatband; black on top, ink
    # underneath and round its edge. It reaches 0.30 from the axis and no further.
    PHI, NB, T = radians(62), 34, 0.014
    pb = PHI * np.sin(np.linspace(-pi / 2, pi / 2, NB))    # drawn closer at its two ends, where the outline turns in
    RIN, BULGE = 0.208, 0.005
    DEEP = MAX_R - 0.002 - RIN - BULGE
    wide = DEEP * np.clip(1 - np.abs(pb / (PHI * 1.0001)) ** 3.0, 0, 1) ** (1 / 3.0)
    zb, tilt = 0.026, tan(radians(10))

    def peak(rr, dz, bulge=0.0):
        rho = RIN + wide * rr + bulge
        x = rho * np.sin(pb)
        return np.stack([x, -rho * np.cos(pb), zb + tilt * wide * rr - 0.04 * x * x * (0.3 + 0.7 * rr) + dz], 1)
    top = [0, 0.3, 0.55, 0.8, 0.95, 1.0]
    prows = [peak(r, 0) for r in top] + [peak(1.0, -T / 2, BULGE)] + [peak(r, -T) for r in reversed(top)]
    pvs = [r * 3 + 0.5 for r in top] + [3.6] + [r * 3 + 0.5 for r in reversed(top)]
    B.grid(prows, uvgrid(pb / PHI * 2.3, pvs), wrap=False, flip=True, row_mi=[BRIM] * 5 + [INKM] * 7, flex=0.08)

    # the slash, in the card's own metal, on the front panel
    p0, e = radians(24.0), 1e-3
    o = crown(FRONT, p0)
    up = crown(FRONT, p0 + e) - crown(FRONT, p0 - e); up /= np.linalg.norm(up)
    right = np.array([1.0, 0, 0])
    out = np.cross(right, up)
    hh, sw, ln = 0.044, 0.0145, 0.0175
    B.prism([(-ln - sw, -hh), (-ln + sw, -hh), (ln + sw, hh), (ln - sw, hh)], o, right, up, out, -0.012, 0.008, 0.0035, METAL)

    # the back: the arch a snapback leaves, and the strap across it, in ink (both lie just off the crown, edges sunk in)
    BACK = 0.5 * pi
    dl = np.radians(np.linspace(-17, 17, 15))
    rim = (np.abs(dl) < radians(16.9)).astype(float)
    arch = [crown(BACK + dl, radians(2.5) + radians(15) * k * np.sqrt(np.clip(1 - (dl / radians(17.6)) ** 2, 0, 1)))
            + (0.0025 * rim * (0 < k < 1) - 0.003 * (1 - rim * (0 < k < 1)))[:, None] * np.stack([np.cos(BACK + dl), np.sin(BACK + dl), 0 * dl], 1)
            for k in np.linspace(0, 1, 8)]
    B.grid(arch, np.zeros((8, 15, 2)), INSIDE, wrap=False)
    dl = np.radians(np.linspace(-21, 21, 15))
    rim = (np.abs(dl) < radians(20.9)).astype(float)
    nrm = np.stack([np.cos(BACK + dl), np.sin(BACK + dl), 0 * dl], 1)
    strap = [crown(BACK + dl, radians(p)) + ((d * rim - 0.003 * (1 - rim))[:, None] * nrm) for p, d in ((4.0, -0.003), (4.6, 0.006), (9.5, 0.006), (10.1, -0.003))]
    B.grid(strap, uvgrid(np.linspace(0, 3, 15), [0.25, 0.3, 0.7, 0.75]), INKM, wrap=False)
    return B.object('hat-cap', mats)


# ───────────────────────────────────────────────────────────────── santa
# A long felt cone in the wearer's colour that rises from a fat ring of white fur, tips over and hangs down to +X,
# with a fur pom on the end. The fur ring is the rolled lip. Inside, the felt is hollow up past the card's corner.

def fur_maps():
    n = 256
    clump = tile_noise(n, 31, 3, 9)
    lock = 1 - np.abs(2 * tile_noise(n, 32, 9, 34, sx=1.0, sy=0.4) - 1)
    fine = tile_noise(n, 33, 30, 100)
    h = 0.45 * clump + 0.40 * lock + 0.15 * fine
    h = (h - h.min()) / (h.max() - h.min())
    col = 0.80 + 0.19 * smooth(h * 1.2)
    orm = np.dstack([0.55 + 0.45 * smooth(h * 1.3), np.full((n, n), 0.96), np.zeros((n, n))])
    return picture('fur-c', col, 'colour'), picture('fur-n', relief(h, 16.0), 'data'), picture('fur-orm', orm, 'data')


def felt_maps():
    n = 256
    nap = tile_noise(n, 41, 10, 44)
    fine = tile_noise(n, 42, 40, 120)
    fold = tile_noise(n, 43, 1.5, 4)
    h = 0.5 * nap + 0.3 * fine + 0.6 * fold
    col = 0.90 + 0.10 * smooth(0.6 * nap + 0.4 * fine)
    return picture('felt-c', col, 'colour'), picture('felt-n', relief(h, 5.0), 'data')


def build_santa():
    fc, fn, form = fur_maps()
    lc, ln = felt_maps()
    FUR, INKM, INSIDE = range(3)
    mats = [mat('fur', colour=fc, normal=fn, orm=form, bump=1.0),
            mat('ink_felt', colour=lc, normal=ln, rough=0.88, bump=1.0), inside_mat(0.02)]
    B = Build()

    # the spine: up, over, and down to +X
    K = np.array([(0, 0, 0.05), (-0.03, 0, 0.345), (0.215, 0, 0.545), (0.355, 0, 0.215)])
    bez = lambda q: ((1 - q) ** 3)[:, None] * K[0] + (3 * (1 - q) ** 2 * q)[:, None] * K[1] + (3 * (1 - q) * q ** 2)[:, None] * K[2] + (q ** 3)[:, None] * K[3]
    qs = np.linspace(0, 1, 800)
    along = arclen(bez(qs))
    L = along[-1]
    at = lambda s: bez(np.interp(np.asarray(s) * L, along, qs))
    rad = lambda s: 0.214 * (1 - np.asarray(s)) ** 1.3 + 0.018
    crest = float(qs[np.argmax(bez(qs)[:, 2])])
    SB = float(np.interp(crest, qs, along) / L)             # where the spine is highest: the body ends, the tip begins

    def flex(s):
        s = np.asarray(s, float)
        return np.where(s < SB, 0.3 * (s / SB) ** 1.3, 0.3 + 0.7 * smooth((s - SB) / (1 - SB)))

    def frame(s):
        s = np.asarray(s, float)
        c = at(s)
        t = at(np.clip(s + 1e-3, 0, 1)) - at(np.clip(s - 1e-3, 0, 1))
        t /= np.linalg.norm(t, axis=1)[:, None]
        side = np.array([0, 1.0, 0])[None, :] - (t @ np.array([0, 1.0, 0]))[:, None] * t
        side /= np.linalg.norm(side, axis=1)[:, None]
        return c, t, np.cross(side, t), side

    C = 32
    ang = np.linspace(0, 2 * pi, C, endpoint=False)

    def tube(s, r):
        c, t, fwd, side = frame(s)
        return c[:, None, :] + (r[:, None] * np.cos(ang)[None, :])[..., None] * fwd[:, None, :] \
            + (r[:, None] * np.sin(ang)[None, :])[..., None] * side[:, None, :], c, t

    # outside: soft cloth is never quite smooth, and creases on the inside of the fold
    so = np.linspace(0, 1, 46)
    Po, ctr, tan_ = tube(so, rad(so))
    bend = np.gradient(tan_, so * L, axis=0)
    hard = np.linalg.norm(bend, axis=1)
    for i in range(len(so)):
        for j in range(C):
            nrm = Po[i, j] - ctr[i]
            nrm /= np.linalg.norm(nrm)
            inner = max(0.0, float(nrm @ bend[i]) / (hard[i] + 1e-9))
            crease = -0.010 * hard[i] / hard.max() * inner ** 2 * (0.5 - 0.5 * cos(2 * pi * so[i] * L / 0.08))
            Po[i, j] += nrm * (0.008 * lumps(Po[i, j], 6.5, 2.0) * smooth(so[i] / 0.15) * min(1.0, rad(so[i]) / 0.1) + crease)

    # inside: hollow from the bottom up to where the spine stands 0.30 high, then closed
    SC = float(np.interp(0.30, at(np.linspace(0, SB, 200))[:, 2], np.linspace(0, SB, 200)))
    si = np.linspace(SC, 0, 12)
    Pi, ci, _ = tube(si, rad(si) - 0.013)
    rows = np.concatenate([Pi, Po])
    sall = np.concatenate([si, so])
    UV = uvgrid(np.arange(C + 1) / C * 5, np.concatenate([-si, so]) * L / 0.17)
    idx = B.grid(rows, UV, row_mi=[INSIDE] * len(si) + [INKM] * (len(so) - 1), flex=np.repeat(flex(sall)[:, None], C, 1))
    B.fan(idx[0], ci[0] + tan_[0] * 0.0, UV[0], (2.5, UV[0][0][1] - 0.1), INSIDE, flip=True, flex=float(flex(SC)))
    B.fan(idx[-1], ctr[-1] + tan_[-1] * 0.015, UV[-1], (2.5, UV[-1][0][1] + 0.1), INKM, flex=1.0)

    # the fur ring: a fat roll round the opening, its innermost line exactly on the opening, lumpy outside and on top
    RC, ZC, RH, RV = OPEN + 0.040, 0.046, 0.040, 0.046
    NA, NT = 72, 14
    t = np.linspace(0, 2 * pi, NA, endpoint=False)
    q = np.linspace(0, 2 * pi, NT, endpoint=False)
    P = np.zeros((NA, NT, 3))
    for i in range(NA):
        n2 = np.array([cos(t[i]), sin(t[i]), 0])
        for j in range(NT):
            out = n2 * cos(q[j]) * RV / RH + np.array([0, 0, sin(q[j])])
            out /= np.linalg.norm(out)
            p = np.array([RC * cos(t[i]), RC * sin(t[i]), ZC]) + n2 * RH * cos(q[j]) + np.array([0, 0, RV * sin(q[j])])
            w = float(smooth((cos(q[j]) + 0.35) / 0.7) * smooth((sin(q[j]) + 0.75) / 0.6))
            p = p + out * w * (0.011 * lumps(p, 9.0, 5.0) + 0.003)
            r = np.hypot(p[0], p[1])
            if r > MAX_R - 0.004:
                p[:2] *= (MAX_R - 0.004) / r
            p[2] = max(p[2], 0.0)
            P[i, j] = p
    B.grid(P, uvgrid(np.arange(NT + 1) / NT * 2, np.arange(NA + 1) / NA * 8), FUR, wrap_rows=True, flip=True)

    # the pom on the end
    ball(B, ctr[-1] + tan_[-1] * 0.040, 0.056, 0.010, 13.0, 9.0, FUR, 1.0)
    print('   santa: spine crest at s %.2f (z %.3f); inside closed at z %.3f; tip end at x %.3f z %.3f' % (
        SB, at([SB])[0, 2], at([SC])[0, 2], ctr[-1][0], ctr[-1][2]))
    return B.object('hat-santa', mats)


BUILD = dict(beanie=build_beanie, cap=build_cap, santa=build_santa)


# ───────────────────────────────────────────────────────────────── the file

def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def glb_read(path):
    d = open(path, 'rb').read()
    n = struct.unpack_from('<I', d, 12)[0]
    js = json.loads(d[20:20 + n])
    m = struct.unpack_from('<I', d, 20 + n)[0]
    return js, d[28 + n:28 + n + m]


def glb_write(path, js, blob):
    j = json.dumps(js, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    blob += b'\0' * (-len(blob) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(blob)))
        f.write(struct.pack('<I4s', len(j), b'JSON') + j)
        f.write(struct.pack('<I4s', len(blob), b'BIN\0') + blob)


def accessor(js, blob, i):
    a = js['accessors'][i]
    v = js['bufferViews'][a['bufferView']]
    k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a['componentType']]
    assert v.get('byteStride', dt().itemsize * k) == dt().itemsize * k, 'interleaved'
    return np.frombuffer(blob, dt, a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)


def export(ob, path):
    for o in bpy.context.scene.objects:
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    want = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                export_cameras=False, export_lights=False, export_animations=False, export_skins=False,
                export_morph=False, export_extras=False, export_materials='EXPORT', export_normals=True,
                export_tangents=False, export_texcoords=True, export_draco_mesh_compression_enable=False,
                export_vertex_color='NONE', export_attributes=True, export_image_format='AUTO', export_jpeg_quality=88)
    have = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    bpy.ops.export_scene.gltf(**{k: v for k, v in want.items() if k in have})
    # the page tints `ink` by multiplying its base colour: say that colour in the file, and keep the file plain
    js, blob = glb_read(path)
    for m in js.get('materials', []):
        m.pop('extensions', None)
        pbr = m.setdefault('pbrMetallicRoughness', {})
        if m['name'].startswith('ink'):
            pbr['baseColorFactor'] = [INK, INK, INK, 1]
        if m['name'] != 'metal':                            # cloth is never metal, whatever JPEG does to its map's blue
            pbr['metallicFactor'] = 0.0
    js.pop('extensionsUsed', None); js.pop('extensionsRequired', None)
    glb_write(path, js, blob)


def picture_size(b):
    if b[:8] == b'\x89PNG\r\n\x1a\n':
        return struct.unpack('>II', b[16:24])
    i = 2
    while i < len(b):
        mark, n = b[i + 1], struct.unpack('>H', b[i + 2:i + 4])[0]
        if 0xC0 <= mark <= 0xCF and mark not in (0xC4, 0xC8, 0xCC):
            h, w = struct.unpack('>HH', b[i + 5:i + 9])
            return w, h
        i += 2 + n
    return 0, 0


def verify(hid, path):
    """Read the written file back as bytes and hold it against the v2 contract. True when it passes."""
    js, blob = glb_read(path)
    size = os.path.getsize(path)
    bad = []
    P, F, tris, parts = [], [], 0, []
    for mesh in js['meshes']:
        for p in mesh['primitives']:
            at = p['attributes']
            tris += js['accessors'][p['indices']]['count'] // 3
            if '_FLEX' not in at:
                bad.append('a part has no _FLEX')
                continue
            P.append(accessor(js, blob, at['POSITION'])); F.append(accessor(js, blob, at['_FLEX'])[:, 0])
            parts.append((js['materials'][p['material']]['name'], F[-1].min(), F[-1].max()))
    P, F = np.concatenate(P), np.concatenate(F)
    r, y = np.hypot(P[:, 0], P[:, 2]), P[:, 1]
    print('\n== v2/hat-%s.glb  %.0f KB  %d triangles  %d points  %d node(s)' % (hid, size / 1024, tris, len(P), len(js['nodes'])))
    print('   x %+.3f .. %+.3f   y %+.3f .. %+.3f   z %+.3f .. %+.3f   furthest from the axis %.3f'
          % (P[:, 0].min(), P[:, 0].max(), y.min(), y.max(), P[:, 2].min(), P[:, 2].max(), r.max()))
    if y.min() < MIN_Y: bad.append('below y %.2f' % MIN_Y)
    if y.max() > MAX_Y: bad.append('taller than %.2f' % MAX_Y)
    tip = F > 0.3 if hid == 'santa' else np.zeros(len(F), bool)
    if r[~tip].max() > MAX_R: bad.append('reaches %.3f from the axis' % r[~tip].max())
    if tip.any():
        print('   the tip (flex over 0.3) hangs out to %.3f, x up to %+.3f' % (r[tip].max(), P[tip, 0].max()))
        if r[tip].max() > TIP_R: bad.append('the tip hangs out %.3f' % r[tip].max())
    o = r[y < LIP_TOP].min()
    print('   opening: inner radius %.4f (lowest point y %+.4f)' % (o, y.min()))
    if abs(o - OPEN) > 5e-4: bad.append('opening is %.4f, not %.3f' % (o, OPEN))
    clear = r - CONE_R * (1 - y / CONE_H)
    inn = (y >= 0) & (y < CONE_H)
    above = inn & (y > LIP_TOP)
    print('   the card corner\'s cone: inside clears it by %.4f above the lip; the lip overlaps it by %.4f (what rests on the card)'
          % (clear[above].min(), max(0.0, -clear[inn & ~above].min())))
    if clear[above].min() < 0: bad.append('the inside cuts into the card corner\'s cone')
    rim = y < 0.01
    print('   _FLEX %.2f .. %.2f; at the rim (y < 0.01) at most %.3f' % (F.min(), F.max(), F[rim].max()))
    for name, a, b in parts:
        print('      %-12s flex %.3f .. %.3f' % (name, a, b))
    if F.min() < 0 or F.max() > 1: bad.append('_FLEX outside 0..1')
    if F[rim].max() > 0.01: bad.append('the rim is not still')
    if size > MAX_KB * 1024: bad.append('over %d KB' % MAX_KB)
    for k in ('animations', 'cameras', 'skins', 'extensionsUsed', 'extensionsRequired'):
        if js.get(k): bad.append('has ' + k)
    for n in js['nodes']:
        if any(k in n for k in ('translation', 'rotation', 'scale', 'matrix')): bad.append('node %s is transformed' % n.get('name'))
    for m in js['materials']:
        p = m.get('pbrMetallicRoughness', {})
        maps = [k for k in ('baseColorTexture', 'metallicRoughnessTexture') if k in p] + [k for k in ('normalTexture', 'occlusionTexture') if k in m]
        print('   material %-10s colour %s metal %.2f rough %.2f %s%s' % (
            m['name'], ['%.2f' % c for c in p.get('baseColorFactor', [1, 1, 1, 1])[:3]], p.get('metallicFactor', 1),
            p.get('roughnessFactor', 1), ' '.join(maps), ' DOUBLE-SIDED' if m.get('doubleSided') else ''))
        if any(k in m for k in ('extensions', 'emissiveTexture')): bad.append('material %s has extras' % m['name'])
    for im in js.get('images', []):
        v = js['bufferViews'][im['bufferView']]
        w, h = picture_size(blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
        print('   picture  %-10s %s %dx%d %.0f KB' % (im.get('name'), im['mimeType'], w, h, v['byteLength'] / 1024))
        if max(w, h) > 1024: bad.append('picture %s over 1024' % im.get('name'))
        if im['mimeType'] not in ('image/png', 'image/jpeg'): bad.append('picture %s is %s' % (im.get('name'), im['mimeType']))
    print('   ' + ('MISSES THE CONTRACT: ' + '; '.join(bad) if bad else 'meets the v2 contract'))
    return not bad


# ───────────────────────────────────────────────────────────────── looking at it

def load_px(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1].copy()


def save_px(a, path, fmt='PNG'):
    h, w = a.shape[:2]
    im = bpy.data.images.new('out', w, h, alpha=True)
    im.pixels.foreach_set(np.ascontiguousarray(a[::-1], np.float32).ravel())
    im.file_format = fmt
    im.save(filepath=path, quality=90)
    bpy.data.images.remove(im)


def cycles(sc, w, h, samples, clear):
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.render.film_transparent = clear
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'


def room(sc, grey):
    w = bpy.data.worlds.new('room')
    if w.node_tree is None:
        w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (grey, grey, grey, 1)
    sc.world = w


def lamp(sc, kind, frm, power, size=1.0, angle=1.0, at=(0, 0, 0.2)):
    d = bpy.data.lights.new('lamp', kind)
    d.energy = power
    if kind == 'AREA':
        d.size = size
    else:
        d.angle = radians(angle)
    o = bpy.data.objects.new('lamp', d)
    o.location = frm
    o.rotation_euler = (Vector(at) - Vector(frm)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(o)


def toward(az, el):
    """The way from the hat to a camera `az` degrees to the right of straight-on and `el` above."""
    a, e = radians(az), radians(el)
    return Vector((sin(a) * cos(e), -cos(a) * cos(e), sin(e)))


def ortho(sc, d, at, scale):
    c = sc.camera
    if c is None:
        cd = bpy.data.cameras.new('cam')
        cd.type, cd.clip_start, cd.clip_end = 'ORTHO', 0.05, 100
        c = bpy.data.objects.new('cam', cd)
        sc.collection.objects.link(c)
        sc.camera = c
    q = d.to_track_quat('Z', 'Y')
    c.data.ortho_scale = scale
    c.location, c.rotation_euler = Vector(at) + d * 8, q.to_euler()
    return q


def dress(ink, backs=False):
    """Tint the ink materials as the page would; with `backs`, light up any face seen from behind in pink."""
    for m in bpy.data.materials:
        if not m.node_tree:
            continue
        nt = m.node_tree
        b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not b:
            continue
        if m.name.startswith('ink'):
            s = b.inputs['Base Color']
            if s.is_linked:
                mx = nt.nodes.new('ShaderNodeMix')
                mx.data_type, mx.blend_type = 'RGBA', 'MULTIPLY'
                mx.inputs[0].default_value = 1.0
                mx.inputs[7].default_value = (*ink, 1)
                nt.links.new(s.links[0].from_socket, mx.inputs[6])
                nt.links.new(mx.outputs[2], s)
            else:
                c = s.default_value
                s.default_value = (c[0] * ink[0], c[1] * ink[1], c[2] * ink[2], 1)
        if backs:
            out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
            geo, em, mx = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeEmission'), nt.nodes.new('ShaderNodeMixShader')
            eye, both = nt.nodes.new('ShaderNodeLightPath'), nt.nodes.new('ShaderNodeMath')
            both.operation = 'MULTIPLY'
            em.inputs[0].default_value, em.inputs[1].default_value = (1, 0, 0.5, 1), 4.0
            nt.links.new(geo.outputs['Backfacing'], both.inputs[0])
            nt.links.new(eye.outputs['Is Camera Ray'], both.inputs[1])
            nt.links.new(both.outputs[0], mx.inputs[0])
            nt.links.new(b.outputs[0], mx.inputs[1])
            nt.links.new(em.outputs[0], mx.inputs[2])
            nt.links.new(mx.outputs[0], out.inputs['Surface'])


def bring_in(path):
    sc = fresh()
    bpy.ops.import_scene.gltf(filepath=path)
    return sc, [o for o in sc.objects if o.type == 'MESH']


def thumb(hid, path, out):
    """The menu picture: the hat alone on nothing, 256 x 256, from 25 degrees right and 15 above."""
    sc, obs = bring_in(path)
    cycles(sc, 256, 256, 160, True)
    room(sc, 0.05)
    dress((0.36, 0.36, 0.375))                             # ink as a neutral light grey
    d = toward(25, 15)
    q = d.to_track_quat('Z', 'Y')
    right, up = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0))
    pts = [o.matrix_world @ v.co for o in obs for v in o.data.vertices]
    us, vs = [p.dot(right) for p in pts], [p.dot(up) for p in pts]
    ortho(sc, d, right * (max(us) + min(us)) / 2 + up * (max(vs) + min(vs)) / 2, max(max(us) - min(us), max(vs) - min(vs)) / 0.8)
    lamp(sc, 'AREA', (-3.2, -3.4, 4.2), 900, size=4.0)     # a soft key from the upper left front
    lamp(sc, 'AREA', (2.6, 3.6, 1.6), 160, size=1.5)       # a faint rim from behind
    tmp = os.path.join(TMP, 'thumb-%s.png' % hid)
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    save_px(load_px(tmp), out, 'WEBP')


def stand_in_card(sc):
    """The card as the page draws it: a slab with the baked maps, front of the card in the top half of each."""
    w, t = CARD_W / 2, CARD_T / 2
    B = Build()
    B.poly([(-w, -t, -1), (w, -t, -1), (w, -t, 0), (-w, -t, 0)], 0, [(0, 0.5), (1, 0.5), (1, 1), (0, 1)])
    B.poly([(w, t, -1), (-w, t, -1), (-w, t, 0), (w, t, 0)], 0, [(0, 0), (1, 0), (1, 0.5), (0, 0.5)])
    B.poly([(-w, -t, 0), (w, -t, 0), (w, t, 0), (-w, t, 0)], 1)
    B.poly([(-w, t, -1), (w, t, -1), (w, -t, -1), (-w, -t, -1)], 1)
    B.poly([(w, -t, -1), (w, t, -1), (w, t, 0), (w, -t, 0)], 1)
    B.poly([(-w, t, -1), (-w, -t, -1), (-w, -t, 0), (-w, t, 0)], 1)
    m = bpy.data.materials.new('card')
    if m.node_tree is None:
        m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')

    def tex(name, data):
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(os.path.join(CARD, name))
        if data:
            n.image.colorspace_settings.name = 'Non-Color'
        return n
    nt.links.new(tex('color.png', False).outputs['Color'], b.inputs['Base Color'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tex('normal.png', True).outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex('orm.png', True).outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    edge = mat('card-edge', (0.755, 0.765, 0.78), rough=0.45, metal=1.0)
    return B.object('card', [m, edge])


def seat():
    """Where the page will roughly put a hat: its axis along the top-right corner's bisector, the corner's point
    0.215 up the axis, so the card's two edges cross the opening at the lip. (The page decides this; it is only
    here to look at.)"""
    corner = Vector((CARD_W / 2, 0, 0))
    axis = Vector((1, 0, 1)).normalized()
    return Matrix.Translation(corner - axis * CONE_R) @ Matrix.Rotation(radians(45), 4, 'Y')


def check(hid, path):
    """The written file: alone, from the side and from below into the opening; then seated on a stand-in card's
    corner, from the front, three-quarter and behind, large and phone-sized. A dark room, one hard light from above."""
    sc, obs = bring_in(path)
    dress(TEST_INK, backs=True)
    room(sc, 0.035)
    lamp(sc, 'SUN', (-3, -8, 13), 5.0, angle=1.5)
    lamp(sc, 'AREA', (0, -0.6, -1.4), 30, size=1.0)        # a lamp under it, for the views into the opening
    tiles, pink = {}, 0

    def shot(name, W, H, at, scale, az, el, samples=40):
        nonlocal pink
        cycles(sc, W, H, samples, False)
        ortho(sc, toward(az, el), at, scale)
        p = os.path.join(TMP, 'check-%s-%s.png' % (hid, name))
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        t = tiles[name] = load_px(p)
        pink += int(((t[..., 0] > 0.8) & (t[..., 1] < 0.25) & (t[..., 2] > 0.3) & (t[..., 2] < 0.75)).sum())

    shot('side', 448, 448, (0.05 if hid == 'santa' else 0, 0, 0.26), 0.9 if hid == 'santa' else 0.82, 0, 6)
    shot('below', 448, 448, (0, 0, 0.18), 0.82, 20, -58)
    shot('under', 448, 448, (0, 0, 0.18), 0.9, 0, -89.5)
    for o in obs:
        o.matrix_world = seat() @ o.matrix_world
    stand_in_card(sc)
    c = Vector((CARD_W / 2 - 0.1, 0, 0.08))
    shot('front', 448, 448, c, 1.05, 0, 3)
    shot('three', 448, 448, c, 1.05, 40, 8)
    shot('behind', 448, 448, c, 1.05, 180, 3)
    shot('phone', 224, 224, Vector((CARD_W / 2 - 0.55, 0, -0.25)), 2.3, 0, 3, 64)
    sheet = np.zeros((896, 1344 + 224, 4), np.float32)
    sheet[..., 3] = 1
    for i, n in enumerate(('front', 'three', 'behind')):
        sheet[:448, i * 448:(i + 1) * 448] = tiles[n]
    for i, n in enumerate(('side', 'below', 'under')):
        sheet[448:, i * 448:(i + 1) * 448] = tiles[n]
    sheet[:224, 1344:] = tiles['phone']
    tp = os.path.join(OUT, 'thumb', 'hat-%s.webp' % hid)
    if os.path.exists(tp):                                 # and the menu picture, on dark and on light
        t = load_px(tp)[::2, ::2]
        for i, g in enumerate((0.07, 0.6)):
            y = 224 + i * 128
            sheet[y:y + 128, 1344:1344 + 128, :3] = t[..., :3] * t[..., 3:] + g * (1 - t[..., 3:])
    out = os.path.join(TMP, 'check-%s.png' % hid)
    save_px(sheet, out)
    print('   check picture: %s   (faces seen from behind: %s)' % (out, '%d px, LOOK FOR PINK' % pink if pink else 'none'))


ok = True
for hid in [h.strip() for h in args.only.split(',') if h.strip()]:
    fresh()
    ob = BUILD[hid]()
    path = os.path.join(OUT, 'hat-%s.glb' % hid)
    export(ob, path)
    if args.blend:
        os.makedirs(os.path.join(REPO, 'exports', 'wear', 'v2'), exist_ok=True)
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(REPO, 'exports', 'wear', 'v2', 'hat-%s.blend' % hid))
    ok = verify(hid, path) and ok
    thumb(hid, path, os.path.join(OUT, 'thumb', 'hat-%s.webp' % hid))
    if args.check:
        check(hid, path)
print('\nall meet the v2 contract' if ok else '\nSOMETHING MISSES THE V2 CONTRACT')
