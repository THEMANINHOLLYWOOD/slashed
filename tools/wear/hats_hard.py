"""The v2 hats made of hard stuff, shape and plain materials only: crown, party hat, halo. Built from nothing.

Run from the repo root (Blender 4.2 or newer; made with 5.3):

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/wear/hats_hard.py -- [options]

    (no options)         build all three, write slashed/assets/wear/v2/hat-<id>.glb and v2/thumb/hat-<id>.webp,
                         then read each GLB back and print it against the v2 contract
    --only crown,halo    only these
    --check              also render each written GLB into --tmp as check-<id>.png: seated on a stand-in card's
                         top-right corner (front, three-quarter, behind, and with the card 150 px wide), and alone
                         from the side and from below, into the opening. A face built inside out, which the page
                         would not draw, shows green there and is counted.
    --blend              keep a .blend of each hat in exports/wear/v2/ (not tracked)
    --tmp <dir>          where renders in progress and check pictures go (default: the system temp folder)

THE V2 CONTRACT. The page tilts a hat, seats it on the card's top-right corner and swings it; the file holds the hat
upright and unplaced.
  - A unit is the card's height. In the file +Y runs up the hat's axis and +Z is its front (here in Blender: up +Z,
    front -Y).
  - The origin is the middle of the opening. The rim stands on y = 0 and nothing goes below y = -0.01. The opening's
    inner radius is 0.20 exactly.
  - The hat is hollow, with a real wall and a rolled lip. Its inside keeps clear of the cone from radius 0.215 at
    y = 0 to a point at y = 0.23: that is where the card's corner goes. (The lip itself is what rests on the card's
    two edges, so the bottom 0.016 of it is inside that cone by design: 0.20 < 0.215.)
  - Nothing reaches further than 0.30 from the axis or higher than 0.55 (a Santa hat's tip may hang 0.45 out).
  - A float per point, _flex (in the file _FLEX), says how floppy the hat is there: 0 at the rim, up to 1 where it
    is floppiest. Here: the party hat's cone 0 to 0.12, its pom and ribbon 0.7; the crown and the halo 0.
  - The halo is the exception: its origin is the point it hovers over, its ring lies level at y = 0.16, radius 0.22.
  - Materials named `ink…` are near-white and take the wearer's colour on the page; `glow…` gives off light in it.
    Plain glTF 2.0 binary, no textures, no compression extensions, about 300 KB at most.
The v1 hats (assets/wear/hat-*.glb, placed on the card's top edge) are left as they were.
"""
import bpy, bmesh, sys, os, json, struct, argparse, tempfile
import numpy as np
from math import pi, sin, cos, tan, atan2, sqrt, radians
from mathutils import Matrix, Vector, noise

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(REPO, 'slashed', 'assets', 'wear', 'v2')
CARD = os.path.join(REPO, 'slashed', 'assets', 'card')
CARD_W, CARD_T = 1.5858, 0.0142
OPEN = 0.200                                               # the opening's inner radius
CONE_R, CONE_H = 0.215, 0.23                               # where the card's corner goes: keep the inside clear of it
MAX_R, MAX_Y, MIN_Y, MAX_KB = 0.30, 0.55, -0.01, 300
LIP_TOP = 0.035                                            # up to here is the lip; above it the inside must clear the cone
SILVER = (0.755, 0.765, 0.78)                              # the card's own colour (linear), from assets/card/color.png
TEST_INK = (0.904, 0.162, 0.644)                           # (244, 112, 210) / 255 in linear: the check pictures' wearer

ap = argparse.ArgumentParser()
ap.add_argument('--only', default='crown,party,halo')
ap.add_argument('--check', action='store_true')
ap.add_argument('--blend', action='store_true')
ap.add_argument('--tmp', default=os.path.join(tempfile.gettempdir(), 'hats-hard'))
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
TMP = os.path.abspath(args.tmp)
os.makedirs(TMP, exist_ok=True)
os.makedirs(os.path.join(OUT, 'thumb'), exist_ok=True)


# ───────────────────────────────────────────── making things ─────────────────────────────────────────────

def mat(name, rgb, metallic=0.0, rough=0.5, emit=None, strength=0.0):
    """A plain Principled material: nothing the glTF core cannot say."""
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    m.use_backface_culling = True                        # every shape here is closed: one side is enough
    nt = m.node_tree
    b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if b is None:
        nt.nodes.clear()
        b = nt.nodes.new('ShaderNodeBsdfPrincipled')
        nt.links.new(b.outputs[0], nt.nodes.new('ShaderNodeOutputMaterial').inputs[0])

    def put(k, v):
        if k in b.inputs:
            b.inputs[k].default_value = v
    put('Base Color', (*rgb, 1)); put('Metallic', metallic); put('Roughness', rough)
    put('IOR', 1.5); put('Specular IOR Level', 0.5)       # the defaults glTF assumes: no extension is written
    put('Emission Color', (*(emit or (0, 0, 0)), 1)); put('Emission Strength', strength if emit else 0.0)
    m.diffuse_color = (*rgb, 1)
    return m


def lathe(n, prof, th0=0.0, mi=0, closed=True, mis=None):
    """
    Turn a profile round Z in `n` steps. prof(j) gives column j's points as (radius, height), the same number for
    every column. A profile that runs counter-clockwise in the (radius, height) plane (down the inside, out along
    the bottom, up the outside) gives faces that look out of the solid. Points on the axis are welded afterwards.
    `mis`, if given, is a material per profile segment.
    """
    bm = bmesh.new()
    cols = []
    for j in range(n):
        a = th0 + 2 * pi * j / n
        c, s = cos(a), sin(a)
        cols.append([bm.verts.new((r * c, r * s, z)) for r, z in prof(j)])
    m = len(cols[0])
    for j in range(n):
        A, B = cols[j], cols[(j + 1) % n]
        for k in range(m if closed else m - 1):
            k2 = (k + 1) % m
            bm.faces.new((A[k], B[k], B[k2], A[k2])).material_index = mis[k] if mis else mi
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    return bm


def roll(rl, a0, a1, k, r_in=OPEN, foot=0.0):
    """The rolled lip, as profile points: an arc of the circle whose innermost point is at radius `r_in` and whose
    lowest point is at height `foot`, from angle a0 to a1 in degrees (180 innermost, 270 the foot, 360 outermost)."""
    rc, zc = r_in + rl, foot + rl
    angs = list(np.linspace(a0, a1, k))
    if a0 < 180 < a1 and min(abs(a - 180) for a in angs) > 1e-9:   # the innermost point is always one of them
        angs = sorted(angs + [180.0])
    return [(rc + rl * cos(radians(a)), zc + rl * sin(radians(a))) for a in angs]


def torus(R, r, n, m, mi=0, squash=1.0):
    return lathe(n, lambda j: [(R + r * cos(2 * pi * k / m), r * squash * sin(2 * pi * k / m)) for k in range(m)], 0.0, mi)


def dome(a, b, n, m, mi=0):
    """Half an ellipsoid, open underneath: `a` across, `b` tall, its top on +Z."""
    return lathe(n, lambda j: [(a * cos(pi / 2 * k / m), b * sin(pi / 2 * k / m)) for k in range(m + 1)], 0.0, mi, closed=False)


def bevel(bm, over_deg, width, mi):
    """Cut a flat chamfer along every edge sharper than `over_deg`; the new faces take material `mi`."""
    bm.edges.ensure_lookup_table()
    es = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle() > radians(over_deg)]
    bmesh.ops.bevel(bm, geom=es, offset=width, offset_type='OFFSET', segments=1, profile=0.5,
                    affect='EDGES', clamp_overlap=True, material=mi)


def shade(bm, sharp_deg):
    """Smooth everywhere, except across edges that turn more than `sharp_deg`."""
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = len(e.link_faces) == 2 and e.calc_face_angle() < radians(sharp_deg)


def merge(dst, src, matrix=None):
    if matrix is not None:
        src.transform(matrix)
    me = bpy.data.meshes.new('_part')
    src.to_mesh(me); src.free()
    dst.from_mesh(me)
    bpy.data.meshes.remove(me)


def finish(hid, bm, mats, flex=None):
    """The mesh as an object at the origin, with `flex(vertex)` written per point as the _flex attribute."""
    me = bpy.data.meshes.new('hat-' + hid)
    bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(m)
    f = np.zeros(len(me.vertices), np.float32)
    if flex is not None:
        own = [set() for _ in me.vertices]               # which materials touch each point
        for p in me.polygons:
            for v in p.vertices:
                own[v].add(p.material_index)
        for v in me.vertices:
            f[v.index] = flex(v.co, own[v.index])
    me.attributes.new('_flex', 'FLOAT', 'POINT').data.foreach_set('value', np.clip(f, 0, 1))
    ob = bpy.data.objects.new('hat-' + hid, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# ───────────────────────────────────────────── the crown ─────────────────────────────────────────────
# The card's own metal, cut the way the card is: a flared band with a raised lip along its top, five straight-sided
# points, every corner chamfered and the chamfers polished brighter than the bead-blasted flats so they flash as the
# card turns. Round jewels in the wearer's colour: five large under the points, five small between, one on each tip.
# A rolled bead runs round the foot. Inside, a dark velvet cap rises from low on the wall to a dome above the points'
# dips, high enough over the middle that the card's corner fits under it.

def build_crown():
    SIL, EDGE, INK, VEL = range(4)
    mats = [mat('silver', SILVER, 1.0, 0.45), mat('silver_edge', (0.80, 0.81, 0.825), 1.0, 0.2),
            mat('ink_jewel', (0.9, 0.9, 0.9), 0.0, 0.1), mat('velvet', (0.012, 0.012, 0.014), 0.0, 0.9)]
    PTS, K = 5, 20
    N = PTS * K
    RI, FL, T = 0.207, tan(radians(6)), 0.017            # inner radius at the foot, how fast it opens, wall thickness
    BAND, VAL, PEAK = 0.125, 0.172, 0.395                # heights: top of the band, the dips, the points
    LIP, PROUD = 0.024, 0.011                            # the lip along the band's top: how tall, how far it stands out
    RL = 0.016                                           # the rolled bead at the foot
    FACET = tan(radians(5.5)) * pi * 0.23 / PTS          # each point is two flat facets meeting on a spine: how proud the spine stands
    TH0 = -pi / 2                                        # a point faces the front
    Ri = lambda z: RI + z * FL
    Ro = lambda z: Ri(z) + T
    S = lambda j: 2 * min((j % K) / K, 1 - (j % K) / K)  # across a point: 0 on its spine, 1 in the middle of a dip

    def top(j):                                          # the wall's height at column j: flat tip, straight flank, flat dip
        s = S(j)
        return PEAK if s <= 0.1 else VAL if s >= 0.8 else PEAK + (VAL - PEAK) * (s - 0.1) / 0.7

    def proud(j, z):                                     # the facets: flat from the spine to the flank, where they meet the wall
        edge = min(0.8, 0.1 + 0.7 * (PEAK - z) / (PEAK - VAL))
        return FACET * max(0.0, edge - S(j))

    Z0 = 0.032                                           # where the walls meet the bead
    bead = roll(RL, 152, 388, 10)

    def prof(j):                                         # down the inside, round the bead, up the outside, across the top
        h = top(j)
        return ([(Ri(h), h), (Ri(Z0), Z0)] + bead +
                [(Ro(Z0), Z0), (Ro(BAND - 0.022), BAND - 0.022), (Ro(BAND - 0.008) + proud(j, BAND), BAND - 0.008),
                 (Ro(h) + proud(j, h), h)])
    body = lathe(N, prof, TH0, SIL)
    lip = lathe(N, lambda j: [(Ro(BAND - LIP) - T / 2, BAND - LIP), (Ro(BAND - LIP) + PROUD, BAND - LIP),
                              (Ro(BAND) + PROUD, BAND), (Ro(BAND) - T / 2, BAND)], TH0, SIL)
    merge(body, lip)
    rnd = {v for v in body.verts if v.co.z < Z0 + 1e-4}  # the bead stays round: no chamfer on it
    bmesh.ops.bevel(body, geom=[e for e in body.edges if len(e.link_faces) == 2 and e.calc_face_angle() > radians(35)
                                and not (e.verts[0] in rnd and e.verts[1] in rnd)],
                    offset=0.0035, offset_type='OFFSET', segments=1, profile=0.5, affect='EDGES', clamp_overlap=True, material=EDGE)
    shade(body, 30)
    for e in body.edges:
        a, b = e.verts
        if a.co.z < Z0 + 1e-4 and b.co.z < Z0 + 1e-4:
            e.smooth = True
        # the spines are shallow creases: keep them crisp all the same
        elif min(a.co.z, b.co.z) > BAND - 0.009 and all(abs(((atan2(v.co.y, v.co.x) - TH0) / (2 * pi / PTS) + 0.5) % 1 - 0.5) < 1e-4 and v.co.xy.length > Ro(v.co.z) - 1e-4 for v in e.verts):
            e.smooth = False

    # the velvet cap: its rim sunk into the wall low down, a dome over the middle, dark on both sides
    ZW, ZC, TH = 0.05, 0.30, 0.010
    RW = Ri(ZW) + 0.006
    zt = lambda r: ZW + (ZC - ZW) * max(0.0, 1 - (r / RW) ** 2) ** 0.8
    rs = [RW * k / 9 for k in range(10)]
    cap = lathe(48, lambda j: [(r, zt(r) - TH) for r in rs] + [(r, zt(r)) for r in reversed(rs)], 0.0, VEL, closed=False)
    shade(cap, 50)
    merge(body, cap)

    def on_wall(th, z, out=0.0):                         # a frame on the outside of the wall: its Z points out of the metal
        rad, tang = Vector((cos(th), sin(th), 0)), Vector((-sin(th), cos(th), 0))
        up = (Vector((0, 0, 1)) + rad * FL).normalized()
        M = Matrix((tang, up, tang.cross(up))).transposed().to_4x4()
        M.translation = rad * (Ro(z) + out) + Vector((0, 0, z))
        return M

    zj = (Z0 + BAND - LIP) / 2 + 0.004
    for i in range(PTS * 2):
        big = i % 2 == 0
        th = TH0 + pi * i / PTS
        a, b = (0.027, 0.020) if big else (0.016, 0.012)
        gem = dome(a, b, 14 if big else 10, 4 if big else 3, INK)
        shade(gem, 80)
        merge(body, gem, on_wall(th, zj, -0.002))
        ring = torus(a + 0.0025, 0.006 if big else 0.0045, 16 if big else 12, 5, EDGE)
        shade(ring, 80)
        merge(body, ring, on_wall(th, zj, 0.001))
    for i in range(PTS):                                 # a bead on each point
        th = TH0 + 2 * pi * i / PTS
        z = PEAK + 0.011
        b = bmesh.new()
        bmesh.ops.create_uvsphere(b, u_segments=12, v_segments=8, radius=0.023)
        for f in b.faces:
            f.material_index = INK
        shade(b, 80)
        merge(body, b, Matrix.Translation(Vector((cos(th), sin(th), 0)) * (Ro(z) - T / 2) + Vector((0, 0, z))))
    return finish('crown', body, mats)


# ───────────────────────────────────────────── the party hat ─────────────────────────────────────────────
# A glossy card cone with six bold stripes winding up it (each stripe's edge runs along the mesh's own diagonals,
# so it stays crisp at any size), a thin dark rolled rim, a grey inside, a tufted white pom, and three curls of
# gift ribbon springing out from under the pom.

def build_party():
    PAPER, INK, RIM, POM, RIB, INSIDE = range(6)
    mats = [mat('paper', (0.93, 0.93, 0.93), 0.0, 0.3), mat('ink_stripe', (0.9, 0.9, 0.9), 0.0, 0.3),
            mat('rim', (0.014, 0.014, 0.017), 0.0, 0.4), mat('pom', (0.95, 0.95, 0.95), 0.0, 1.0),
            mat('ink_ribbon', (0.9, 0.9, 0.9), 0.0, 0.22), mat('inside', (0.30, 0.30, 0.31), 0.0, 0.6)]
    RL, H, HI, RT = 0.011, 0.445, 0.425, 0.010           # the rim's roll; the cone's height outside and in; its radius at the top
    N, M, S = 60, 22, 6                                  # columns, rings, stripes; a stripe moves one column over per ring
    RP, ZP = 0.050, 0.470                                # the pom
    rim = roll(RL, 180, 430, 14)
    R0, Z0 = rim[-1]                                     # where the outside of the cone starts, at the top of the roll

    bm = bmesh.new()
    rings = []
    for i in range(M + 1):
        t = i / M
        r, z = R0 + (RT - R0) * t, Z0 + (H - Z0) * t
        rings.append([bm.verts.new((r * cos(a), r * sin(a), z)) for a in (2 * pi * (j + i) / N for j in range(N))])
    for i in range(M):                                   # two triangles a cell, split along the line that runs straight up the cone
        for j in range(N):
            j2 = (j + 1) % N
            mi = INK if (j * S // N) % 2 == 0 else PAPER
            bm.faces.new((rings[i][j], rings[i][j2], rings[i + 1][j])).material_index = mi
            bm.faces.new((rings[i][j2], rings[i + 1][j2], rings[i + 1][j])).material_index = mi
    tip = bm.verts.new((0, 0, H + 0.004))
    for j in range(N):
        bm.faces.new((tip, rings[M][j], rings[M][(j + 1) % N])).material_index = PAPER

    # the inside, down from its own point to the roll, and the roll round to where the outside starts
    ins = [(OPEN * k / 12, HI - (HI - RL) * k / 12) for k in range(13)]
    merge(bm, lathe(N, lambda j: ins + rim[1:], 0.0, closed=False, mis=[INSIDE] * 12 + [RIM] * (len(rim) - 1)))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    shade(bm, 32)

    pom = bmesh.new()                                    # bobbles: a scatter of points, a round bump on each
    bmesh.ops.create_icosphere(pom, subdivisions=4, radius=1.0)
    for v in pom.verts:
        d = v.co.normalized()
        dist, _ = noise.voronoi(d * 2.7 + Vector((7.1, 3.3, 1.7)), distance_metric='DISTANCE', exponent=2.5)
        bob = sqrt(max(0.0, 1 - (dist[0] / 0.62) ** 2))
        v.co = d * RP * (0.80 + 0.30 * bob + 0.03 * noise.noise(d * 8.0))
    for f in pom.faces:
        f.material_index = POM
    shade(pom, 180)
    merge(bm, pom, Matrix.Translation((0, 0, ZP)))

    # curling ribbon: a flat strip wound like a spring round a line that springs out from the tip and droops
    for psi, reach, drop, turns, rho in ((radians(-55), 0.13, 0.16, 4.5, 0.017), (radians(65), 0.115, 0.135, 4.0, 0.016),
                                         (radians(185), 0.10, 0.115, 3.5, 0.015)):
        out = Vector((cos(psi), sin(psi), 0))
        K = 96
        C = [Vector((0, 0, 0.445)) + out * (0.012 + reach * u ** 0.85) - Vector((0, 0, drop * u ** 1.6)) for u in np.linspace(0, 1, K)]
        rib = bmesh.new()
        prev = None
        W, Tk = 0.011, 0.002
        rows = []
        for k, c in enumerate(C):
            t = (C[min(k + 1, K - 1)] - C[max(k - 1, 0)]).normalized()
            u0 = t.cross(Vector((0, 0, 1)))
            if u0.length < 1e-6:
                u0 = Vector((1, 0, 0))
            u0.normalize()
            v0 = t.cross(u0)
            ph = 2 * pi * turns * k / (K - 1)
            rad = u0 * cos(ph) + v0 * sin(ph)
            r = rho * min(1.0, k / 10)                   # it leaves the tip straight, then curls
            p = c + rad * r
            rows.append([rib.verts.new(p + t * (sx * W / 2) + rad * (sy * Tk / 2)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        for a, b in zip(rows, rows[1:]):
            for q in range(4):
                rib.faces.new((a[q], a[(q + 1) % 4], b[(q + 1) % 4], b[q]))
        rib.faces.new(rows[0][::-1]); rib.faces.new(rows[-1])
        bmesh.ops.recalc_face_normals(rib, faces=rib.faces)
        for f in rib.faces:
            f.material_index = RIB
        shade(rib, 60)
        merge(bm, rib)

    def flex(co, own):                                   # the cone bends more toward its point; the pom and ribbon swing
        if own & {POM, RIB}:
            return 0.7
        return 0.12 * min(1.0, max(0.0, co.z - 0.025) / (H - 0.025)) ** 1.6
    return finish('party', bm, mats, flex)


# ───────────────────────────────────────────── the halo ─────────────────────────────────────────────
# One slim ring of light, level, with a hair-thin second ring inside it. Its origin is the point it hovers over.

def build_halo():
    mats = [mat('glow', (0, 0, 0), 0.0, 1.0, emit=(1, 1, 1), strength=1.0),
            mat('glow_inner', (0, 0, 0), 0.0, 1.0, emit=(1, 1, 1), strength=0.4)]
    bm = torus(0.22, 0.010, 96, 10, 0)
    merge(bm, torus(0.162, 0.0038, 80, 6, 1))
    shade(bm, 180)
    bm.transform(Matrix.Translation((0, 0, 0.16)))
    return finish('halo', bm, mats)


BUILD = dict(crown=build_crown, party=build_party, halo=build_halo)


# ───────────────────────────────────────────── writing, and reading back ─────────────────────────────────────────────

def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def export(ob, path):
    for o in bpy.context.scene.objects:
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    want = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                export_cameras=False, export_lights=False, export_animations=False, export_skins=False,
                export_morph=False, export_extras=False, export_materials='EXPORT', export_normals=True,
                export_tangents=False, export_texcoords=True, export_draco_mesh_compression_enable=False,
                export_vertex_color='NONE', export_attributes=True, export_image_format='AUTO')
    have = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    bpy.ops.export_scene.gltf(**{k: v for k, v in want.items() if k in have})


def glb_read(path):
    d = open(path, 'rb').read()
    n = struct.unpack_from('<I', d, 12)[0]
    js = json.loads(d[20:20 + n])
    m = struct.unpack_from('<I', d, 20 + n)[0]
    return d[:4], struct.unpack_from('<I', d, 4)[0], js, d[28 + n:28 + n + m]


def accessor(js, blob, i):
    a = js['accessors'][i]
    v = js['bufferViews'][a['bufferView']]
    k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a['componentType']]
    assert v.get('byteStride', dt().itemsize * k) == dt().itemsize * k, 'interleaved'
    return np.frombuffer(blob, dt, a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)


def verify(hid, path):
    """Read the file back (its own words, then into an empty scene) and print it against the v2 contract."""
    magic, ver, g, blob = glb_read(path)
    size = os.path.getsize(path)
    bad = []
    if magic != b'glTF' or ver != 2: bad.append('not glTF 2 binary')
    if g.get('extensionsUsed'): bad.append('extensions: %s' % g['extensionsUsed'])
    for k in ('animations', 'cameras', 'skins'):
        if g.get(k): bad.append('has %s' % k)
    if any(k in nd for nd in g.get('nodes', []) for k in ('translation', 'rotation', 'scale', 'matrix')): bad.append('a node carries a transform')
    for im in g.get('images', []):
        bad.append('has image %s' % im.get('mimeType'))
    P, F, mats = [], [], []
    for me in g['meshes']:
        for p in me['primitives']:
            at = p['attributes']
            if '_FLEX' not in at:
                bad.append('a part has no _FLEX')
                continue
            P.append(accessor(g, blob, at['POSITION'])); F.append(accessor(g, blob, at['_FLEX'])[:, 0])
            mats.append((g['materials'][p['material']]['name'], F[-1].min(), F[-1].max()))
    P, F = np.concatenate(P), np.concatenate(F)
    r, y = np.hypot(P[:, 0], P[:, 2]), P[:, 1]
    print('\n== v2/hat-%s.glb  %.1f KB' % (hid, size / 1024))
    print('   x %+.3f .. %+.3f   y %+.3f .. %+.3f   z %+.3f .. %+.3f   furthest from the axis %.3f'
          % (P[:, 0].min(), P[:, 0].max(), y.min(), y.max(), P[:, 2].min(), P[:, 2].max(), r.max()))
    if hid == 'halo':
        ring = r > 0.2
        print('   ring at y %.3f, radius %.3f (out to %.3f)' % (y[ring].mean(), np.median(r[ring]), r.max()))
        if abs(y[ring].mean() - 0.16) > 0.01 or abs(np.median(r[ring]) - 0.22) > 0.01: bad.append('ring not at y 0.16, radius 0.22')
    else:
        if y.min() < MIN_Y: bad.append('below y %.2f' % MIN_Y)
        lip = y < 0.025                               # the lip's innermost ring, not the wall above it
        o = r[lip].min()
        print('   opening: inner radius %.4f (lowest point y %+.4f)' % (o, y.min()))
        if abs(o - OPEN) > 5e-4: bad.append('opening is %.4f, not %.3f' % (o, OPEN))
        cone = CONE_R * (1 - y / CONE_H)
        clear = r - cone
        inn = (y >= 0) & (y < CONE_H)
        above = inn & (y > LIP_TOP)
        print('   the card corner\'s cone: inside clears it by %.4f above the lip; the lip overlaps it by %.4f (the bead the card rests on)'
              % (clear[above].min(), max(0.0, -clear[inn & ~above].min()) if (inn & ~above).any() else 0.0))
        if clear[above].min() < 0: bad.append('the inside cuts into the card corner\'s cone')
    if y.max() > MAX_Y: bad.append('taller than %.2f' % MAX_Y)
    if r.max() > MAX_R: bad.append('reaches %.3f from the axis' % r.max())
    print('   _FLEX %.2f .. %.2f; at the rim (y < 0.01) at most %.3f' % (F.min(), F.max(), F[y < 0.01].max() if (y < 0.01).any() else 0))
    for name, a, b in mats:
        print('      %-12s flex %.3f .. %.3f' % (name, a, b))
    if F.min() < 0 or F.max() > 1: bad.append('_FLEX outside 0..1')
    if (y < 0.01).any() and hid != 'halo' and F[y < 0.01].max() > 0.01: bad.append('the rim is not still')
    if size > MAX_KB * 1024: bad.append('over %d KB' % MAX_KB)

    sc = fresh()
    bpy.ops.import_scene.gltf(filepath=path)
    tris, names = 0, []
    for o in sc.objects:
        if o.type != 'MESH':
            continue
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
        names += [m.name for m in o.data.materials if m.name not in names]
    print('   %d triangles, %d points' % (tris, len(P)))
    for m in g.get('materials', []):
        pbr = m.get('pbrMetallicRoughness', {})
        print('   material %-12s base %s metal %s rough %s%s%s' % (
            m['name'], [round(c, 3) for c in pbr.get('baseColorFactor', [1, 1, 1, 1])[:3]], pbr.get('metallicFactor', 1),
            round(pbr.get('roughnessFactor', 1), 3), ' emissive %s' % m['emissiveFactor'] if 'emissiveFactor' in m else '',
            ' DOUBLE-SIDED' if m.get('doubleSided') else ''))
    print('   re-imported materials: %s' % ', '.join(names))
    print('   ' + ('MISSES THE CONTRACT: ' + '; '.join(bad) if bad else 'meets the v2 contract'))
    return not bad


# ───────────────────────────────────────────── pictures ─────────────────────────────────────────────

def load_px(path):
    """A picture as rows of RGBA, top row first."""
    im = bpy.data.images.load(path)
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1].copy()


def save_px(a, path, fmt='PNG'):
    h, w = a.shape[:2]
    im = bpy.data.images.new('_out', w, h, alpha=True)
    im.alpha_mode = 'STRAIGHT'
    im.pixels.foreach_set(np.ascontiguousarray(a[::-1], np.float32).ravel())
    im.file_format = fmt
    im.filepath_raw = path
    im.save(quality=92)
    bpy.data.images.remove(im)


def blur(a, sigma):
    r = int(3 * sigma)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    p = np.pad(a, ((r, r), (r, r)))
    p = sum(k[i] * p[:, i:i + a.shape[1]] for i in range(2 * r + 1))
    return sum(k[i] * p[i:i + a.shape[0], :] for i in range(2 * r + 1))


def cycles(sc, w, h, samples, clear):
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.render.film_transparent = clear
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if clear else 'RGB'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'


def room(sc, grey):
    w = bpy.data.worlds.new('room')
    if w.node_tree is None:
        w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (grey, grey, grey * 1.1, 1)
    bg.inputs[1].default_value = 1.0
    sc.world = w


def lamp(sc, kind, frm, power, at=(0, 0, 0.2), **kw):
    """A light at `frm`, aimed at `at`."""
    d = bpy.data.lights.new('lamp', kind)
    d.energy = power
    for k, v in kw.items():
        setattr(d, k, v)
    o = bpy.data.objects.new('lamp', d)
    o.location = frm
    o.rotation_euler = (Vector(at) - Vector(frm)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(o)
    return o


def toward(az, el):
    """The way to a camera `az` degrees to the right of straight-on (seen from the front) and `el` above."""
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


def dress(ink, glow):
    """Give the `ink` and `glow` materials a colour, as the page will."""
    for m in bpy.data.materials:
        b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m.node_tree else None
        if b is None:
            continue
        if m.name.startswith('ink'):
            c = b.inputs['Base Color'].default_value
            b.inputs['Base Color'].default_value = (c[0] * ink[0], c[1] * ink[1], c[2] * ink[2], 1)
        if m.name.startswith('glow'):
            k = b.inputs['Emission Strength'].default_value
            b.inputs['Emission Color'].default_value = (*glow[:3], 1)
            b.inputs['Emission Strength'].default_value = k * glow[3]


def thumb(hid, ob, path):
    """The menu picture: the hat alone on nothing, 256 x 256, from 25 degrees right and 15 above."""
    sc = bpy.context.scene
    cycles(sc, 256, 256, 160, True)
    room(sc, 0.05)
    dress((0.31, 0.31, 0.33), (1, 1, 1, 4.0))           # ink as a neutral light grey; the halo white
    d = toward(25, 15)
    q = d.to_track_quat('Z', 'Y')
    right, up = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0))
    us = [v.co.dot(right) for v in ob.data.vertices]
    vs = [v.co.dot(up) for v in ob.data.vertices]
    ortho(sc, d, right * (max(us) + min(us)) / 2 + up * (max(vs) + min(vs)) / 2, max(max(us) - min(us), max(vs) - min(vs)) / 0.8)
    lamp(sc, 'AREA', (-3.2, -3.4, 4.2), 900, size=4.0)   # a soft key from the upper left front
    lamp(sc, 'AREA', (2.6, 3.6, 1.6), 160, size=1.5)     # a faint rim from behind
    tmp = os.path.join(TMP, 'thumb-%s.png' % hid)
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    a = load_px(tmp)
    if hid == 'halo':                                    # light spills: a glow round the ring, kept in the alpha
        al = a[..., 3]
        glow = 0.55 * blur(al, 2.5) + 0.75 * blur(al, 8)
        a[..., :3] = 1.0
        a[..., 3] = np.clip(1 - (1 - al) * (1 - np.clip(glow, 0, 1)), 0, 1)
    save_px(a, path, 'WEBP')


def stand_in_card(sc):
    """A slab the size of the card, its top edge on z = 0 and its middle on x = 0, wearing the card's own three maps."""
    w, t = CARD_W / 2, CARD_T / 2
    me = bpy.data.meshes.new('card')
    vs = [(-w, -t, -1), (w, -t, -1), (w, -t, 0), (-w, -t, 0), (w, t, -1), (-w, t, -1), (-w, t, 0), (w, t, 0)]
    fs = [(0, 1, 2, 3), (4, 5, 6, 7), (3, 2, 7, 6), (1, 0, 5, 4), (1, 4, 7, 2), (5, 0, 3, 6)]
    me.from_pydata(vs, [], fs)
    uv = me.uv_layers.new(name='uv')
    quads = [[(0, .5), (1, .5), (1, 1), (0, 1)], [(0, 0), (1, 0), (1, .5), (0, .5)]] + [[(.5, .74), (.51, .74), (.51, .75), (.5, .75)]] * 4
    for p, q in zip(me.polygons, quads):
        for li, c in zip(p.loop_indices, q):
            uv.data[li].uv = c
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
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex('orm.png', True).outputs['Color'], sep.inputs[0])
    nt.links.new(sep.outputs[1], b.inputs['Roughness'])
    nt.links.new(sep.outputs[2], b.inputs['Metallic'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tex('normal.png', True).outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs[0], b.inputs['Normal'])
    me.materials.append(m)
    o = bpy.data.objects.new('card', me)
    sc.collection.objects.link(o)
    return o


def seat(hover=False):
    """Where the page will roughly put a hat: its axis along the top-right corner's bisector, the corner's point
    0.215 up the axis, so the card's two edges cross the opening at the lip; a halo's origin on the corner's point.
    (The page decides this; it is only here to look at.)"""
    corner = Vector((CARD_W / 2, 0, 0))
    axis = Vector((1, 0, 1)).normalized()
    return Matrix.Translation(corner - axis * (0 if hover else CONE_R)) @ Matrix.Rotation(radians(45), 4, 'Y')


def flag_backs():
    """The page draws one side of each face. Here the other side shows pure green, so a face built inside out is seen."""
    for m in bpy.data.materials:
        nt = m.node_tree
        out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None) if nt else None
        b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None) if nt else None
        if not (out and b):
            continue
        geo, ray, both = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeLightPath'), nt.nodes.new('ShaderNodeMath')
        both.operation = 'MULTIPLY'
        nt.links.new(geo.outputs['Backfacing'], both.inputs[0]); nt.links.new(ray.outputs['Is Camera Ray'], both.inputs[1])
        em, mix = nt.nodes.new('ShaderNodeEmission'), nt.nodes.new('ShaderNodeMixShader')
        em.inputs[0].default_value, em.inputs[1].default_value = (0, 1, 0, 1), 1.0
        nt.links.new(both.outputs[0], mix.inputs[0]); nt.links.new(b.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs['Surface'])


def check(hid, path):
    """The written file: alone, from the side and from below into the opening; then seated on a stand-in card's
    corner, from the front, three-quarter and behind, large and phone-sized. A black room, one hard light from above."""
    sc = fresh()
    bpy.ops.import_scene.gltf(filepath=path)
    hats = [o for o in sc.objects if o.type == 'MESH']
    dress(TEST_INK, (*TEST_INK, 3.0))
    flag_backs()
    room(sc, 0.03)
    key = lamp(sc, 'SUN', (-3, -8, 13), 4.2, angle=radians(1.5))
    lamp(sc, 'SUN', (6, 8, 3), 0.7, angle=radians(4))
    tiles, green = {}, 0

    def shot(name, W, H, at, scale, az, el, samples=48):
        nonlocal green
        cycles(sc, W, H, samples, False)
        ortho(sc, toward(az, el), at, scale)
        p = os.path.join(TMP, 'check-%s-%s.png' % (hid, name))
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        t = tiles[name] = load_px(p)
        green += int(((t[..., 1] > 0.7) & (t[..., 0] < 0.35) & (t[..., 2] < 0.35)).sum())

    lamp(sc, 'AREA', (0, -0.6, -1.4), 30, at=(0, 0, 0.2), size=1.0)   # a lamp under it, for the views into the opening
    shot('side', 448, 448, (0, 0, 0.26), 0.82, 90, 6)
    shot('below', 448, 448, (0, 0, 0.18), 0.82, 20, -58)
    shot('under', 448, 448, (0, 0, 0.18), 0.82, 0, -89.5)
    for o in hats:
        o.matrix_world = seat(hid == 'halo') @ o.matrix_world
    stand_in_card(sc)
    c = Vector((CARD_W / 2 - 0.1, 0, 0.08))
    shot('front', 448, 448, c, 1.05, 0, 3)
    shot('three', 448, 448, c, 1.05, 40, 8)
    shot('behind', 448, 448, c, 1.05, 180, 3)
    shot('phone', 224, 224, Vector((CARD_W / 2 - 0.55, 0, -0.25)), 2.3, 0, 3, 96)
    sheet = np.zeros((896, 1344 + 224, 4), np.float32)
    sheet[..., 3] = 1
    for i, n in enumerate(('front', 'three', 'behind')):
        sheet[:448, i * 448:(i + 1) * 448] = tiles[n]
    for i, n in enumerate(('side', 'below', 'under')):
        sheet[448:, i * 448:(i + 1) * 448] = tiles[n]
    sheet[:224, 1344:] = tiles['phone']
    tp = os.path.join(OUT, 'thumb', 'hat-%s.webp' % hid)
    if os.path.exists(tp):                               # and the menu picture, on dark and on light
        t = load_px(tp)[::2, ::2]
        for i, g in enumerate((0.07, 0.6)):
            y = 224 + i * 128
            sheet[y:y + 128, 1344:1344 + 128, :3] = t[..., :3] * t[..., 3:] + g * (1 - t[..., 3:])
    out = os.path.join(TMP, 'check-%s.png' % hid)
    save_px(sheet, out)
    print('   check picture: %s   (faces seen from behind: %s)' % (out, '%d px, LOOK FOR GREEN' % green if green else 'none'))


# ───────────────────────────────────────────── go ─────────────────────────────────────────────

ok = True
for hid in [h.strip() for h in args.only.split(',') if h.strip()]:
    fresh()
    ob = BUILD[hid]()
    glb = os.path.join(OUT, 'hat-%s.glb' % hid)
    export(ob, glb)
    if args.blend:
        os.makedirs(os.path.join(REPO, 'exports', 'wear', 'v2'), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(REPO, 'exports', 'wear', 'v2', 'hat-%s.blend' % hid), copy=True)
    thumb(hid, ob, os.path.join(OUT, 'thumb', 'hat-%s.webp' % hid))
    ok = verify(hid, glb) and ok
    if args.check:
        check(hid, glb)
print('\nall meet the v2 contract' if ok else '\nSOMETHING MISSES THE V2 CONTRACT (see above)')
