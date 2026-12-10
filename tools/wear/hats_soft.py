"""Three of the hats a card can wear in the party lobby: beanie, cap, Santa hat. Built from nothing.

Run from the repo root (Blender 4.2 or newer; made with 5.2 LTS):

    /opt/homebrew/bin/blender -b --factory-startup --python tools/wear/hats_soft.py -- [options]

    (no options)         build all three, write slashed/assets/wear/hat-<id>.glb and thumb/hat-<id>.webp,
                         then read each GLB back and print it against the contract
    --only beanie,cap    only these
    --check              also render each written GLB sitting on a stand-in card (front, three-quarter, behind and
                         from below; large, and with the card 150 px wide) into --tmp, as check-<id>.png and
                         check-<id>-small.png. Any face seen from its wrong side shows up pink.
    --blend              keep a .blend of each hat in exports/wear/ (not tracked)
    --tmp <dir>          where pictures in progress and check pictures go (default: the system temp folder)

The contract is the header of slashed/src/wearlist.js. In short: a unit is the card's height; the origin is the
middle of the card's top edge; in the file +Y is up, +Z is the card's front and the edge runs along X (here in
Blender that is: up +Z, front -Y). Everything within |x| <= 0.62, |z| <= 0.40, -0.05 <= y <= 0.62. Materials named
`ink…` are near-white and take the wearer's colour on the page.

These three are cloth, so unlike the hard hats they carry pictures: each cloth is one small tile that repeats (a
knit, a twill, a fur, a felt), drawn here with numpy as a height, then written as colour (JPEG), relief (PNG normal
map, green up) and occlusion/roughness/metal (JPEG). The big shapes (the ribs of the knit, the seams of the cap,
the lumps of the fur) are in the mesh, because on a phone a hat is under a hundred pixels wide.
"""
import bpy, sys, os, json, struct, argparse, tempfile
import numpy as np
from math import pi, sin, cos, tan, radians
from mathutils import Vector, noise

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(REPO, 'slashed', 'assets', 'wear')
CARD = os.path.join(REPO, 'slashed', 'assets', 'card')
CARD_W, CARD_T = 1.5858, 0.0142
BOUNDS = dict(x=0.62, z=0.40, y0=-0.05, y1=0.62)          # glTF axes
FLOOR = -0.045                                             # how low a hat reaches (the contract stops at -0.05)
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
    """Write one map and load it back as a file, so the exporter passes it on as it is.
    kind: 'colour' (JPEG, sRGB), 'orm' (JPEG, data), 'normal' (PNG, data)."""
    if a.ndim == 2:
        a = np.dstack([a, a, a])
    h, w = a.shape[:2]
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(a, 0, 1)
    im = bpy.data.images.new(name, w, h, alpha=False, is_data=kind != 'colour')
    im.pixels.foreach_set(px.ravel())
    path = os.path.join(TMP, name + ('.png' if kind == 'normal' else '.jpg'))
    im.file_format = 'PNG' if kind == 'normal' else 'JPEG'
    im.save(filepath=path, quality=86)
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


def inside_mat():
    return mat('inside', (0.012, 0.012, 0.013), rough=1.0)  # where the card goes in: nothing to see


# ───────────────────────────────────────────────────────────────── mesh

class Build:
    """Faces by hand. A lattice's rows run up (or along), its columns anticlockwise seen from above: that faces out."""

    def __init__(self):
        self.v, self.f, self.uv, self.m, self.sm = [], [], [], [], []

    def add(self, pts):
        base = len(self.v)
        self.v.extend((float(p[0]), float(p[1]), float(p[2])) for p in pts)
        return base

    def face(self, q, t, mi, smooth_, flip):
        q, t = [int(k) for k in q], [(float(x[0]), float(x[1])) for x in t]
        if flip:
            q.reverse(); t.reverse()
        self.f.append(q); self.uv.append(t); self.m.append(mi); self.sm.append(smooth_)

    def grid(self, P, UV, mi=0, wrap=True, wrap_rows=False, flip=False, smooth_=True, row_mi=None):
        """P: rows x columns x 3. UV: one more column when `wrap`, one more row when `wrap_rows`."""
        P = np.asarray(P, float)
        R, C = P.shape[:2]
        idx = self.add(P.reshape(-1, 3)) + np.arange(R * C).reshape(R, C)
        for i in range(R if wrap_rows else R - 1):
            i2 = (i + 1) % R
            for j in range(C if wrap else C - 1):
                j2 = (j + 1) % C
                self.face([idx[i, j], idx[i, j2], idx[i2, j2], idx[i2, j]],
                          [UV[i][j], UV[i][j + 1], UV[i + 1][j + 1], UV[i + 1][j]],
                          mi if row_mi is None else row_mi[i], smooth_, flip)
        return idx

    def fan(self, ring, centre, uv_ring, uv_c, mi=0, flip=False):
        """Close a ring of a lattice onto one point. Faces up when the ring runs anticlockwise."""
        c = self.add([centre])
        n = len(ring)
        for j in range(n):
            self.face([ring[j], ring[(j + 1) % n], c], [uv_ring[j], uv_ring[j + 1], uv_c], mi, True, flip)

    def poly(self, pts, mi=0, uv=None):
        base = self.add(pts)
        self.face(range(base, base + len(pts)), uv or [(0.5, 0.5)] * len(pts), mi, False, False)

    def prism(self, outline, origin, right, up, out, lo, hi, chamfer, mi):
        """A flat badge: `outline` (anticlockwise, in right/up) raised from `lo` to `hi` along `out`, top edge chamfered."""
        o, r, u, n = (np.asarray(x, float) for x in (origin, right, up, out))
        pt = lambda p, d: o + r * p[0] + u * p[1] + n * d
        k = len(outline)
        top = inset(outline, chamfer)
        for i in range(k):
            a, b = outline[i], outline[(i + 1) % k]
            ta, tb = top[i], top[(i + 1) % k]
            self.poly([pt(a, lo), pt(b, lo), pt(b, hi - chamfer), pt(a, hi - chamfer)], mi)
            self.poly([pt(a, hi - chamfer), pt(b, hi - chamfer), pt(tb, hi), pt(ta, hi)], mi)
        self.poly([pt(p, hi) for p in top], mi)

    def move(self, fn, start=0):
        self.v[start:] = [tuple(fn(np.array(p))) for p in self.v[start:]]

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


def ellipse_by_arc(a, b):
    """The angle on an ellipse at a distance along it, so points and ribs can be spaced evenly; and its length."""
    t = np.linspace(0, 2 * pi, 4097)
    s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(a * np.cos(t)), np.diff(b * np.sin(t))))])
    return (lambda q: np.interp(np.mod(q, s[-1]), s, t)), s[-1]


def lumps(p, f, seed=0.0):
    """Soft 3D noise at a point, about -1..1."""
    v = Vector((float(p[0]), float(p[1]), float(p[2])))
    o = Vector((seed, seed * 1.7, seed * 0.3))
    return 0.65 * noise.noise(v * f + o) + 0.35 * noise.noise(v * (f * 2.6) + o * 3.1)


# ───────────────────────────────────────────────────────────────── beanie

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
    return picture('knit-c', col, 'colour'), picture('knit-n', relief(hh, 7.0), 'normal'), picture('knit-orm', orm, 'orm')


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
    return picture('patch-c', col, 'colour'), picture('patch-n', relief(h, 5.0, wrap=False), 'normal')


def build_beanie():
    kc, kn, korm = knit_maps()
    pc, pn = patch_maps()
    WOOL, PATCH, INSIDE = 0, 1, 2
    mats = [mat('wool', colour=kc, normal=kn, orm=korm, bump=1.0),
            mat('ink_patch', colour=pc, normal=pn, rough=0.8, bump=1.0), inside_mat()]
    B = Build()
    N, SEG = 18, 8                                         # ribs, and lattice columns to a rib
    C = N * SEG
    a, b = 0.300, 0.215                                    # what it is pulled over: half its width, half its depth
    at, per = ellipse_by_arc(a, b)
    t = at(np.arange(C) / C * per)
    ct, st = np.cos(t), np.sin(t)
    nx, ny = b * ct, a * st
    l = np.hypot(nx, ny); nx, ny = nx / l, ny / l
    rib = (0.5 - 0.5 * np.cos(2 * pi * np.arange(C) / SEG)) ** 0.65   # 0 in a groove, 1 on the middle of a rib
    us = np.arange(C + 1) / SEG / 2                        # the knit tile is two ribs wide
    TILE = 2 * per / N

    def ring(scale, z, out=0.0, amp=0.0):
        o = out + amp * rib
        return np.stack([a * scale * ct + nx * o, b * scale * st + ny * o, np.full(C, z)], 1)

    def lean(P, zb=0.08, top=0.48, deg=12.0):
        """The crown rolls over to one side; the cuff stays level on the card's edge."""
        P = np.array(P, float)
        x, dz = P[..., 0].copy(), P[..., 2] - zb
        ang = radians(deg) * smooth(dz / (top - zb))
        P[..., 0] = x * np.cos(ang) + dz * np.sin(ang)
        P[..., 2] = zb - x * np.sin(ang) + dz * np.cos(ang)
        return P

    # the crown: a slightly square dome, its ribs running up to meet at the top
    RB, sq, z0, Hb = 20, 2.35, 0.03, 0.455
    ph = radians(88.7) * (np.arange(RB + 1) / RB) ** 0.9
    sc, zz = np.cos(ph) ** (2 / sq), z0 + Hb * np.sin(ph) ** (2 / sq)
    arc = np.concatenate([[0], np.cumsum(np.hypot(np.diff(a * sc), np.diff(zz)))])
    UV = uvgrid(us, arc / TILE)
    idx = B.grid(lean([ring(s, z, 0.0, 0.017 * s ** 0.6) for s, z in zip(sc, zz)]), UV, WOOL)
    B.fan(idx[-1], lean([[0, 0, z0 + Hb + 0.002]])[0], UV[-1], (us[C // 2], arc[-1] / TILE + 0.05), WOOL)

    # the cuff: the same knit folded back on itself, so thicker, with a rolled edge top and bottom
    prof = [(-0.012, -0.030, 0.3), (0.006, FLOOR, 0.8), (0.024, -0.040, 1.0), (0.033, -0.022, 1.0), (0.036, 0.010, 1.0),
            (0.036, 0.050, 1.0), (0.034, 0.084, 1.0), (0.027, 0.104, 1.0), (0.011, 0.114, 0.7), (-0.006, 0.108, 0.3)]
    carc = np.concatenate([[0], np.cumsum([np.hypot(q[0] - p[0], q[1] - p[1]) for p, q in zip(prof, prof[1:])])])
    B.grid([ring(1.0, z, d, 0.019 * k) for d, z, k in prof], uvgrid(us, carc / TILE + 0.37), WOOL)

    # underneath: closed and dark
    lid = B.grid([ring(1.0, -0.031, 0.0), ring(1.0, -0.030, -0.004)], np.zeros((2, C + 1, 2)), INSIDE, flip=True)
    B.fan(lid[1], (0, 0, -0.030), np.zeros((C + 1, 2)), (0, 0), INSIDE, flip=True)

    # the label on the front of the cuff, a little to the wearer's left
    w, h0, h1, top, skirt = 0.19, 0.008, 0.092, 0.058, 0.049
    s0 = 0.75 * per + 0.075
    ss = np.concatenate([[-w / 2 - 0.003], np.linspace(-w / 2, w / 2, 10), [w / 2 + 0.003]])
    zs = np.concatenate([[h0 - 0.003], np.linspace(h0, h1, 5), [h1 + 0.003]])
    P = np.zeros((len(zs), len(ss), 3))
    for i, z in enumerate(zs):
        for j, s in enumerate(ss):
            tt = at(s0 + s)
            n2 = np.array([b * cos(tt), a * sin(tt)]); n2 /= np.linalg.norm(n2)
            d = skirt if i in (0, len(zs) - 1) or j in (0, len(ss) - 1) else top
            P[i, j] = (a * cos(tt) + n2[0] * d, b * sin(tt) + n2[1] * d, z)
    B.grid(P, uvgrid(np.clip(ss / w + 0.5, 0, 1), np.clip((zs - h0) / (h1 - h0), 0, 1)), PATCH, wrap=False)
    return B.object('hat-beanie', mats)


# ───────────────────────────────────────────────────────────────── cap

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
    return picture('twill-c', col, 'colour'), picture('twill-n', relief(h, 2.6), 'normal'), picture('twill-orm', orm, 'orm')


def brim_map():
    """The brim's cloth: the same twill with one row of stitching across each tile."""
    n = 128
    v, u = np.mgrid[0:n, 0:n] / n
    wale = np.sin(pi * ((u * 10 + v * 5) % 1.0)) ** 1.3
    row = np.exp(-((v - 0.5) * n / 3.2) ** 2)
    stitch = (np.sin(2 * pi * u * 6) > -0.3).astype(float)
    h = 0.55 * wale * (1 - row) - 0.9 * row + 0.8 * row * stitch * np.exp(-((v - 0.5) * n / 1.8) ** 2)
    return picture('brim-n', relief(h, 3.2), 'normal')


def build_cap():
    tc, tn, torm = twill_maps()
    bn = brim_map()
    TWILL, BRIM, INKM, METAL, INSIDE = 0, 1, 2, 3, 4
    mats = [mat('twill', colour=tc, normal=tn, orm=torm, bump=1.0),
            mat('brim', (0.022, 0.022, 0.024), rough=0.86, normal=bn),
            mat('ink', (INK, INK, INK), rough=0.8, normal=bn),
            mat('metal', (0.755, 0.765, 0.78), rough=0.45, metal=1.0),
            inside_mat()]
    B = Build()
    ax, ay, Hc, zr = 0.280, 0.300, 0.355, FLOOR + 0.010     # the crown: half width, half length, height, its rim
    FRONT = 1.5 * pi                                        # before it is turned, the cap faces -Y

    def crown(th, ph, out=0.0):
        """A point on the crown: `th` round it, `ph` from the rim (0) over to the top (90 degrees)."""
        th, ph = np.asarray(th, float), np.asarray(ph, float)
        c, s = np.cos(th), np.sin(th)
        R = 1 / np.sqrt((c / ax) ** 2 + (s / ay) ** 2)
        sq = 2.25 + 1.0 * (1 - s) / 2                       # the front stands up squarer than the back
        k, hf = np.cos(ph) ** (2 / sq), np.sin(ph) ** (2 / sq)
        seam = np.abs(np.sin(3 * th))                       # 0 on a seam, 1 in the middle of a panel
        off = np.degrees(np.arcsin(np.clip(seam, 0, 1))) / 3
        puff = 1 - 0.045 * (1 - seam ** 0.55) * smooth(hf / 0.45)
        rad = R * k * puff - 0.011 * np.exp(-(off / 1.8) ** 2) * k ** 0.3 + out
        return np.stack([rad * c, rad * s + 0.03 * hf ** 2, zr + Hc * hf], -1)

    # six panels, the lattice drawn close beside each seam so the stitched groove is sharp
    beside = [0, 1.2, 2.8, 6, 11, 17, 23.5, 30, 36.5, 43, 49, 54, 57.2, 58.8]
    th = np.radians([k * 60 + o for k in range(6) for o in beside])
    C = len(th)
    us = np.concatenate([th, [2 * pi]]) / (2 * pi) * 12
    phs = np.radians([0, 4, 9, 15, 22, 30, 38, 46, 54, 62, 69, 75, 80, 84, 87, 89])
    rows = [crown(th, 0.0, -0.012) + (0, 0, -0.004), crown(th, 0.0, -0.002) + (0, 0, -0.010)]
    rows += [crown(th, p) for p in phs]
    vs = np.concatenate([[-0.1, -0.05], np.radians(np.degrees(phs)) * 2.4])
    UV = uvgrid(us, vs)
    idx = B.grid(rows, UV, TWILL)
    apex = np.array([0, 0.03, zr + Hc])
    B.fan(idx[-1], apex, UV[-1], (6, vs[-1] + 0.05), TWILL)

    # underneath
    B.fan(B.grid([crown(th, 0.0, -0.010) + (0, 0, -0.005), crown(th, 0.0, -0.016) + (0, 0, -0.004)],
                 np.zeros((2, C + 1, 2)), INSIDE, flip=True)[1], (0, 0, zr - 0.004), np.zeros((C + 1, 2)), (0, 0), INSIDE, flip=True)

    # the button on top
    bt = np.linspace(0, 2 * pi, 20, endpoint=False)
    brows = [np.stack([0.036 * cos(q) * np.cos(bt), 0.036 * cos(q) * np.sin(bt), np.full(20, 0.022 * sin(q))], 1) + apex - (0, 0, 0.003)
             for q in np.radians([-20, 10, 35, 60, 80])]
    bi = B.grid(brows, np.full((5, 21, 2), 0.5), INKM)
    B.fan(bi[-1], apex + (0, 0, 0.0195), np.full((21, 2), 0.5), (0.5, 0.5), INKM)

    # the brim: a flat snapback peak tipped up a little, black on top, ink underneath and round its edge
    PHI, NB, DEEP, T = radians(56), 34, 0.165, 0.020
    pb = PHI * np.sin(np.linspace(-pi / 2, pi / 2, NB))    # drawn closer at its two ends, where the outline turns in
    Rin = 1 / np.sqrt((np.sin(pb) / ax) ** 2 + (np.cos(pb) / ay) ** 2) - 0.015
    wide = DEEP * np.clip(1 - np.abs(pb / (PHI * 1.0001)) ** 3.0, 0, 1) ** (1 / 3.0)
    zb, tilt = zr + 0.016, tan(radians(13))

    def peak(rr, dz, bulge=0.0):
        rho = Rin + wide * rr + bulge
        x = rho * np.sin(pb)
        return np.stack([x, -rho * np.cos(pb), zb + tilt * wide * rr * np.cos(pb) - 0.05 * x * x * (0.3 + 0.7 * rr) + dz], 1)
    top = [0, 0.3, 0.55, 0.8, 0.95, 1.0]
    prows = [peak(r, 0) for r in top] + [peak(1.0, -T / 2, 0.006)] + [peak(r, -T) for r in reversed(top)]
    pus = pb / PHI * 2.3
    pvs = [r * 5 + 0.5 for r in top] + [5.75] + [r * 5 + 0.5 for r in reversed(top)]
    B.grid(prows, uvgrid(pus, pvs), wrap=False, flip=True, row_mi=[BRIM] * 5 + [INKM] * 7)

    # the slash, in the card's own metal, on the front panel
    p0, e = radians(20.0), 1e-3
    o = crown(FRONT, p0)
    up = crown(FRONT, p0 + e) - crown(FRONT, p0 - e); up /= np.linalg.norm(up)
    right = np.array([1.0, 0, 0])
    out = np.cross(right, up)
    hh, sw, ln = 0.058, 0.019, 0.023
    B.prism([(-ln - sw, -hh), (-ln + sw, -hh), (ln + sw, hh), (ln - sw, hh)], o, right, up, out, -0.014, 0.010, 0.004, METAL)

    # the back: the arch a snapback leaves open, and the strap across it, in ink
    BACK = 0.5 * pi                                         # (both lie just off the crown, their edges sunk into it)
    dl = np.radians(np.linspace(-17, 17, 15))
    rim = (np.abs(dl) < radians(16.9)).astype(float)
    arch = [crown(BACK + dl, radians(0.6) + radians(15.5) * k * np.sqrt(np.clip(1 - (dl / radians(17.6)) ** 2, 0, 1)),
                  0.003 * rim * (0 < k < 1) - 0.003 * (1 - rim * (0 < k < 1))) for k in np.linspace(0, 1, 8)]
    B.grid(arch, np.zeros((8, 15, 2)), INSIDE, wrap=False)
    dl = np.radians(np.linspace(-21, 21, 15))
    rim = (np.abs(dl) < radians(20.9)).astype(float)
    strap = [crown(BACK + dl, radians(p), d * rim - 0.003 * (1 - rim)) for p, d in ((2.4, -0.003), (3.0, 0.007), (8.5, 0.007), (9.1, -0.003))]
    B.grid(strap, uvgrid(np.linspace(0, 3, 15), [0.25, 0.3, 0.7, 0.75]), INKM, wrap=False)

    # worn turned: the brim points out of the card's front and off to the left
    yaw, shift = radians(-28), np.array([0.045, 0.060, 0.0])
    cy, sy = cos(yaw), sin(yaw)
    B.move(lambda p: np.array([p[0] * cy - p[1] * sy, p[0] * sy + p[1] * cy, p[2]]) + shift)
    return B.object('hat-cap', mats)


# ───────────────────────────────────────────────────────────────── santa

def fur_maps():
    n = 256
    clump = tile_noise(n, 31, 3, 9)
    lock = 1 - np.abs(2 * tile_noise(n, 32, 9, 34, sx=1.0, sy=0.4) - 1)
    fine = tile_noise(n, 33, 30, 100)
    h = 0.45 * clump + 0.40 * lock + 0.15 * fine
    h = (h - h.min()) / (h.max() - h.min())
    col = 0.80 + 0.19 * smooth(h * 1.2)
    orm = np.dstack([0.55 + 0.45 * smooth(h * 1.3), np.full((n, n), 0.96), np.zeros((n, n))])
    return picture('fur-c', col, 'colour'), picture('fur-n', relief(h, 16.0), 'normal'), picture('fur-orm', orm, 'orm')


def felt_maps():
    n = 256
    nap = tile_noise(n, 41, 10, 44)
    fine = tile_noise(n, 42, 40, 120)
    fold = tile_noise(n, 43, 1.5, 4)
    h = 0.5 * nap + 0.3 * fine + 0.6 * fold
    col = 0.90 + 0.10 * smooth(0.6 * nap + 0.4 * fine)
    return picture('felt-c', col, 'colour'), picture('felt-n', relief(h, 5.0), 'normal')


def build_santa():
    fc, fn, form = fur_maps()
    lc, ln = felt_maps()
    FUR, INKM, INSIDE = 0, 1, 2
    mats = [mat('fur', colour=fc, normal=fn, orm=form, bump=1.0),
            mat('ink_felt', colour=lc, normal=ln, rough=0.88, bump=1.0), inside_mat()]
    B = Build()

    # the cone, swept along a spine that goes up, tips over and hangs
    K = np.array([(0, 0, 0.06), (-0.035, 0, 0.375), (0.20, -0.012, 0.595), (0.43, -0.035, 0.285)])
    bez = lambda q: ((1 - q) ** 3)[:, None] * K[0] + (3 * (1 - q) ** 2 * q)[:, None] * K[1] + (3 * (1 - q) * q ** 2)[:, None] * K[2] + (q ** 3)[:, None] * K[3]
    qs = np.linspace(0, 1, 600)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(bez(qs), axis=0), axis=1))])
    L = along[-1]
    ROWS, C = 56, 48
    sr = np.linspace(0, 1, ROWS)
    qr = np.interp(sr * L, along, qs)
    ctr = bez(qr)
    tan_ = bez(np.clip(qr + 1e-3, 0, 1)) - bez(np.clip(qr - 1e-3, 0, 1))
    tan_ /= np.linalg.norm(tan_, axis=1)[:, None]
    Y = np.array([0, 1.0, 0])
    side = Y[None, :] - (tan_ @ Y)[:, None] * tan_
    side /= np.linalg.norm(side, axis=1)[:, None]
    fwd = np.cross(side, tan_)
    rad = 0.325 * (1 - sr) ** 1.25 + 0.030
    flat = 0.215 / 0.325 + (1 - 0.215 / 0.325) * smooth(sr / 0.45)   # an oval at the band, round further up
    ang = np.linspace(0, 2 * pi, C, endpoint=False)
    P = ctr[:, None, :] + (rad[:, None] * np.cos(ang)[None, :])[..., None] * fwd[:, None, :] \
        + ((rad * flat)[:, None] * np.sin(ang)[None, :])[..., None] * side[:, None, :]
    bend = np.gradient(tan_, sr * L, axis=0)                # which way the spine turns, and how hard
    hard = np.linalg.norm(bend, axis=1)
    for i in range(ROWS):                                   # soft cloth is never quite smooth, and creases inside a fold
        for j in range(C):
            nrm = P[i, j] - ctr[i]
            nrm /= np.linalg.norm(nrm)
            inner = max(0.0, float(nrm @ bend[i]) / (hard[i] + 1e-9))
            crease = -0.012 * hard[i] / hard.max() * inner ** 2 * (0.5 - 0.5 * cos(2 * pi * sr[i] * L / 0.09))
            P[i, j] += nrm * (0.010 * lumps(P[i, j], 6.5, 2.0) * smooth(sr[i] / 0.2) * min(1.0, rad[i] / 0.1) + crease)
    UV = uvgrid(np.arange(C + 1) / C * 5, sr * L / 0.17)
    idx = B.grid(P, UV, INKM)
    B.fan(idx[-1], ctr[-1] + tan_[-1] * 0.02, UV[-1], (2.5, UV[-1][0][1] + 0.1), INKM)

    # the fur band: a fat ring, lumpy
    A_, B_, zc, rh, rv = 0.352, 0.245, 0.040, 0.070, 0.082
    NA, NT = 96, 16
    at, per = ellipse_by_arc(A_, B_)
    t = at(np.arange(NA) / NA * per)
    q = np.linspace(0, 2 * pi, NT, endpoint=False)
    P = np.zeros((NA, NT, 3))
    for i in range(NA):
        n2 = np.array([B_ * cos(t[i]), A_ * sin(t[i]), 0]); n2 /= np.linalg.norm(n2)
        base = np.array([A_ * cos(t[i]), B_ * sin(t[i]), zc])
        for j in range(NT):
            out = n2 * cos(q[j]) + np.array([0, 0, sin(q[j])])
            p = base + n2 * rh * cos(q[j]) + np.array([0, 0, rv * sin(q[j])])
            p = p + out * (0.014 * lumps(p, 9.0, 5.0) + 0.004)
            p[2] = max(p[2], FLOOR)
            P[i, j] = p
    B.grid(P, uvgrid(np.arange(NT + 1) / NT * 2, np.arange(NA + 1) / NA * 9), FUR, wrap_rows=True, flip=True)

    # the pom on the end
    pc = ctr[-1] + tan_[-1] * 0.050
    PR, lat, lon = 0.080, np.radians(np.linspace(-78, 78, 11)), np.linspace(0, 2 * pi, 22, endpoint=False)
    P = np.zeros((len(lat), len(lon), 3))
    for i, la in enumerate(lat):
        for j, lo in enumerate(lon):
            d = np.array([cos(la) * cos(lo), cos(la) * sin(lo), sin(la)])
            P[i, j] = pc + d * (PR + 0.012 * lumps(pc + d * PR, 13.0, 9.0))
    UV = uvgrid(np.arange(len(lon) + 1) / len(lon) * 2, np.linspace(0, 1, len(lat)))
    idx = B.grid(P, UV, FUR)
    B.fan(idx[-1], pc + (0, 0, PR), UV[-1], (1, 1.05), FUR)
    B.fan(idx[0], pc - (0, 0, PR), UV[0], (1, -0.05), FUR, flip=True)

    # underneath
    ring = [np.stack([A_ * k * np.cos(t), B_ * k * np.sin(t), np.full(NA, 0.012)], 1) for k in (1.0, 0.97)]
    lid = B.grid(ring, np.zeros((2, NA + 1, 2)), INSIDE, flip=True)
    B.fan(lid[1], (0, 0, 0.012), np.zeros((NA + 1, 2)), (0, 0), INSIDE, flip=True)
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


def export(ob, path):
    for o in bpy.context.scene.objects:
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    want = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                export_cameras=False, export_lights=False, export_animations=False, export_skins=False,
                export_morph=False, export_extras=False, export_materials='EXPORT', export_normals=True,
                export_tangents=False, export_texcoords=True, export_draco_mesh_compression_enable=False,
                export_vertex_color='NONE', export_attributes=False, export_image_format='AUTO', export_jpeg_quality=86)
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
    """Read the written file back as bytes and hold it against the contract. True when it passes."""
    js, blob = glb_read(path)
    lo, hi, tris = np.full(3, 9.0), np.full(3, -9.0), 0
    for mesh in js['meshes']:
        for p in mesh['primitives']:
            a = js['accessors'][p['attributes']['POSITION']]
            lo, hi = np.minimum(lo, a['min']), np.maximum(hi, a['max'])
            tris += js['accessors'][p['indices']]['count'] // 3
    size = os.path.getsize(path)
    bad = []
    if max(-lo[0], hi[0]) > BOUNDS['x']: bad.append('x out of bounds')
    if max(-lo[2], hi[2]) > BOUNDS['z']: bad.append('z out of bounds')
    if lo[1] < BOUNDS['y0'] or hi[1] > BOUNDS['y1']: bad.append('y out of bounds')
    if tris > 15000: bad.append('over 15k triangles')
    if size > 1e6: bad.append('over 1 MB')
    elif size > 7e5: bad.append('over the 700 KB target')
    for k in ('animations', 'cameras', 'skins', 'extensionsUsed', 'extensionsRequired'):
        if js.get(k): bad.append('has ' + k)
    for n in js['nodes']:
        if any(k in n for k in ('translation', 'rotation', 'scale', 'matrix')): bad.append('node %s is transformed' % n.get('name'))
    print('\n== hat-%s.glb  %.0f KB  %d triangles  %d node(s)' % (hid, size / 1024, tris, len(js['nodes'])))
    print('   x %+.3f .. %+.3f   y %+.3f .. %+.3f   z %+.3f .. %+.3f   (%.2f wide, %.2f tall, %.2f deep)'
          % (lo[0], hi[0], lo[1], hi[1], lo[2], hi[2], hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]))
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
    print('   ' + ('MISSES: ' + '; '.join(bad) if bad else 'within the contract'))
    return not [b for b in bad if 'target' not in b]


# ───────────────────────────────────────────────────────────────── looking at it

def load_px(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1]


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
    try:
        w.use_nodes = True
    except Exception:
        pass
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (grey, grey, grey, 1)
    sc.world = w


def lamp(sc, kind, frm, power, size=1.0, angle=1.0):
    d = bpy.data.lights.new('lamp', kind)
    d.energy = power
    if kind == 'AREA':
        d.size = size
    else:
        d.angle = radians(angle)
    o = bpy.data.objects.new('lamp', d)
    o.location = frm
    o.rotation_euler = Vector(frm).to_track_quat('Z', 'Y').to_euler()   # looks back at the origin
    sc.collection.objects.link(o)


def toward(az, el):
    """The way from the hat to a camera `az` degrees to the right of straight-on and `el` above."""
    a, e = radians(az), radians(el)
    return Vector((sin(a) * cos(e), -cos(a) * cos(e), sin(e)))


def camera(sc, d, at, scale):
    c = bpy.data.cameras.new('cam')
    c.type, c.ortho_scale, c.clip_start, c.clip_end = 'ORTHO', scale, 0.1, 50
    o = bpy.data.objects.new('cam', c)
    q = d.to_track_quat('Z', 'Y')
    o.location, o.rotation_euler = Vector(at) + d * 6, q.to_euler()
    sc.collection.objects.link(o)
    sc.camera = o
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
    camera(sc, d, right * (max(us) + min(us)) / 2 + up * (max(vs) + min(vs)) / 2, max(max(us) - min(us), max(vs) - min(vs)) / 0.8)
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


VIEWS = [('front', 0, 3), ('three-quarter', 40, 8), ('behind', 180, 3), ('below', -30, -14)]


def check(hid, path):
    """The written file on a stand-in card in a black room, one hard light from above: large, and phone-sized."""
    sc, obs = bring_in(path)
    dress(TEST_INK, backs=True)
    stand_in_card(sc)
    room(sc, 0.035)
    lamp(sc, 'SUN', (-3, -8, 13), 5.0, angle=1.5)
    big, small = [], []
    for name, az, el in VIEWS:
        for w, h, at, scale, into in ((640, 520, (0, 0, 0.17), 1.45, big), (200, 190, (0, 0, -0.25), 2.1, small)):
            if into is small and name == 'below':
                continue
            cycles(sc, w, h, 40, False)
            old = sc.camera
            camera(sc, toward(az, el), at, scale)
            if old:
                bpy.data.objects.remove(old)
            sc.render.filepath = os.path.join(TMP, 'view.png')
            bpy.ops.render.render(write_still=True)
            into.append(load_px(sc.render.filepath))
    sheet = np.vstack([np.hstack(big[:2]), np.hstack(big[2:])])
    save_px(sheet, os.path.join(TMP, 'check-%s.png' % hid))
    strip = np.hstack(small).repeat(2, 0).repeat(2, 1)
    save_px(strip, os.path.join(TMP, 'check-%s-small.png' % hid))
    print('   check pictures: %s , %s' % (os.path.join(TMP, 'check-%s.png' % hid), os.path.join(TMP, 'check-%s-small.png' % hid)))


ok = True
for hid in [h.strip() for h in args.only.split(',') if h.strip()]:
    fresh()
    ob = BUILD[hid]()
    path = os.path.join(OUT, 'hat-%s.glb' % hid)
    export(ob, path)
    if args.blend:
        os.makedirs(os.path.join(REPO, 'exports', 'wear'), exist_ok=True)
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(REPO, 'exports', 'wear', 'hat-%s.blend' % hid))
    ok = verify(hid, path) and ok
    thumb(hid, path, os.path.join(OUT, 'thumb', 'hat-%s.webp' % hid))
    if args.check:
        check(hid, path)
print('\nall within the contract' if ok else '\nSOMETHING MISSES THE CONTRACT')
