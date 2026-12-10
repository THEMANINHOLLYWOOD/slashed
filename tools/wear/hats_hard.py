"""Three of the hats a card can wear in the party lobby: crown, party hat, halo. Built from nothing.

Run from the repo root (Blender 4.2 or newer; made with 5.2 LTS):

    /opt/homebrew/bin/blender -b --factory-startup --python tools/wear/hats_hard.py -- [options]

    (no options)         build all three, write slashed/assets/wear/hat-<id>.glb and thumb/hat-<id>.webp,
                         then read each GLB back and print it against the contract
    --only crown,halo    only these
    --check              also render each written GLB sitting on a stand-in card (front, three-quarter, behind;
                         large, and with the card 150 px wide; once from above) into --tmp, as check-<id>.png.
                         A face built inside out, which the page would not draw, shows green there and is counted.
    --blend              keep a .blend of each hat in exports/wear/ (not tracked)
    --tmp <dir>          where renders in progress and check pictures go (default: the system temp folder)

The contract is the header of slashed/src/wearlist.js. In short: a unit is the card's height; the origin is the
middle of the card's top edge; in the file +Y is up, +Z is the card's front and the edge runs along X (here in
Blender that is: up +Z, front -Y). Everything within |x| <= 0.62, |z| <= 0.40, -0.05 <= y <= 0.62. Materials named
`ink…` are near-white and take the wearer's colour on the page; `glow…` gives off light in it. No textures are
used: every look here is shape, two or three plain materials and where the sharp edges are.
"""
import bpy, bmesh, sys, os, json, struct, argparse, tempfile
import numpy as np
from math import pi, sin, cos, tan, atan2, sqrt, radians
from mathutils import Matrix, Vector, noise

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(REPO, 'slashed', 'assets', 'wear')
CARD = os.path.join(REPO, 'slashed', 'assets', 'card')
CARD_W, CARD_T = 1.5858, 0.0142
BOUNDS = dict(x=0.62, z=0.40, y0=-0.05, y1=0.62)          # glTF axes
FLOOR = -0.048                                             # how low a hat reaches (the contract stops at -0.05)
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


def lathe(n, prof, th0=0.0, mi=0, closed=True):
    """
    Turn a profile round Z in `n` steps. prof(j) gives column j's points as (radius, height), the same number for
    every column, going counter-clockwise in the (radius, height) plane so the faces look outward. Points on the
    axis are welded afterwards.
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
            bm.faces.new((A[k], B[k], B[k2], A[k2])).material_index = mi
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    return bm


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


def settle(bm, lowest=FLOOR):
    """Lower (or raise) the whole hat until its lowest point is at `lowest`."""
    z = min(v.co.z for v in bm.verts)
    bm.transform(Matrix.Translation((0, 0, lowest - z)))


def finish(hid, bm, mats):
    me = bpy.data.meshes.new('hat-' + hid)
    bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new('hat-' + hid, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# ───────────────────────────────────────────── the crown ─────────────────────────────────────────────
# The card's own metal, cut the way the card is: a flared band with two raised lips, five straight-sided points,
# every corner chamfered and the chamfers polished brighter than the bead-blasted flats so they flash as the card
# turns. Round jewels in the wearer's colour: five large under the points, five small between, one on each tip.
# A dark cushion closes it a little way up, so nobody sees the card's edge (or the room) through it.

def build_crown():
    SIL, EDGE, INK, VEL = range(4)
    mats = [mat('silver', SILVER, 1.0, 0.45), mat('silver_edge', (0.80, 0.81, 0.825), 1.0, 0.2),
            mat('ink_jewel', (0.9, 0.9, 0.9), 0.0, 0.1), mat('velvet', (0.012, 0.012, 0.014), 0.0, 0.9)]
    PTS, K = 5, 20
    N = PTS * K
    R0, FL, T = 0.305, tan(radians(6)), 0.026            # radius at the foot, how fast it opens, wall thickness
    BAND, VAL, PEAK = 0.15, 0.172, 0.47                  # heights: top of the band, the dips, the points
    LIP, PROUD = 0.034, 0.018                            # the band's two lips: how tall, how far they stand out
    FACET = tan(radians(5.5)) * pi * 0.33 / PTS          # each point is two flat facets meeting on a spine: how proud the spine stands
    TH0 = -pi / 2                                        # a point faces the front
    ROLL = radians(-4)
    Rz = lambda z: R0 + z * FL
    S = lambda j: 2 * min((j % K) / K, 1 - (j % K) / K)  # across a point: 0 on its spine, 1 in the middle of a dip

    def top(j):                                          # the wall's height at column j: flat tip, straight flank, flat dip
        s = S(j)
        return PEAK if s <= 0.1 else VAL if s >= 0.8 else PEAK + (VAL - PEAK) * (s - 0.1) / 0.7

    def proud(j, z):                                     # the facets: flat from the spine to the flank, where they meet the wall
        edge = min(0.8, 0.1 + 0.7 * (PEAK - z) / (PEAK - VAL))
        return FACET * max(0.0, edge - S(j))

    body = lathe(N, lambda j: [(Rz(0.004), 0.004), (Rz(BAND - 0.026), BAND - 0.026), (Rz(BAND - 0.01) + proud(j, BAND), BAND - 0.01),
                               (Rz(top(j)) + proud(j, top(j)), top(j)), (Rz(top(j)) - T, top(j)), (Rz(0.004) - T, 0.004)], TH0, SIL)
    for z0, z1 in ((0.0, LIP), (BAND - LIP, BAND)):
        merge(body, lathe(N, lambda j: [(Rz(z0) + PROUD, z0), (Rz(z1) + PROUD, z1), (Rz(z1) - T - 0.006, z1), (Rz(z0) - T - 0.006, z0)], TH0, SIL))
    bevel(body, 35, 0.0045, EDGE)
    shade(body, 30)
    for e in body.edges:                                 # the spines are shallow creases: keep them crisp all the same
        a, b = e.verts
        if min(a.co.z, b.co.z) > BAND - 0.011 and all(abs(((atan2(v.co.y, v.co.x) - TH0) / (2 * pi / PTS) + 0.5) % 1 - 0.5) < 1e-4 and v.co.xy.length > Rz(v.co.z) - 1e-4 for v in e.verts):
            e.smooth = False

    ZF = 0.062                                           # the cushion: a shallow dome, its rim sunk into the wall
    RF = Rz(ZF) - T + 0.008
    cush = lathe(48, lambda j: [(0, ZF - 0.012), (RF, ZF - 0.012), (RF, ZF)] + [(RF * cos(pi / 2 * k / 6), ZF + 0.045 * sin(pi / 2 * k / 6)) for k in range(1, 7)], 0.0, VEL, closed=False)
    shade(cush, 50)
    merge(body, cush)

    def on_wall(th, z, out=0.0):                         # a frame on the outside of the wall: its Z points out of the metal
        rad, tang = Vector((cos(th), sin(th), 0)), Vector((-sin(th), cos(th), 0))
        up = (Vector((0, 0, 1)) + rad * FL).normalized()
        M = Matrix((tang, up, tang.cross(up))).transposed().to_4x4()
        M.translation = rad * (Rz(z) + out) + Vector((0, 0, z))
        return M

    zj = BAND / 2
    for i in range(PTS * 2):
        big = i % 2 == 0
        th = TH0 + pi * i / PTS
        a, b = (0.036, 0.026) if big else (0.02, 0.015)
        gem = dome(a, b, 16 if big else 12, 5 if big else 4, INK)
        shade(gem, 80)
        merge(body, gem, on_wall(th, zj, -0.002))
        ring = torus(a + 0.003, 0.0075 if big else 0.0055, 20 if big else 14, 6, EDGE)
        shade(ring, 80)
        merge(body, ring, on_wall(th, zj, 0.001))
    for i in range(PTS):                                 # a bead on each point
        th = TH0 + 2 * pi * i / PTS
        z = PEAK + 0.014
        bead = bmesh.new()
        bmesh.ops.create_uvsphere(bead, u_segments=16, v_segments=10, radius=0.031)
        for f in bead.faces:
            f.material_index = INK
        shade(bead, 80)
        merge(body, bead, Matrix.Translation(Vector((cos(th), sin(th), 0)) * (Rz(z) - T / 2) + Vector((0, 0, z))))

    body.transform(Matrix.Rotation(ROLL, 4, 'Y'))
    settle(body)
    return finish('crown', body, mats)


# ───────────────────────────────────────────── the party hat ─────────────────────────────────────────────
# A glossy card cone with six bold stripes winding up it (each stripe's edge runs along the mesh's own diagonals,
# so it stays crisp at any size), a thin dark rim, a dark floor so it is never see-through, and a tufted
# white pom. It leans: the rim is rolled as far as the contract's floor allows and the cone leans further.

def build_party():
    PAPER, INK, RIM, POM = range(4)
    mats = [mat('paper', (0.93, 0.93, 0.93), 0.0, 0.3), mat('ink_stripe', (0.9, 0.9, 0.9), 0.0, 0.3),
            mat('rim', (0.014, 0.014, 0.017), 0.0, 0.4), mat('pom', (0.95, 0.95, 0.95), 0.0, 1.0)]
    RB, RT, H = 0.262, 0.012, 0.50                       # radius at the rim and under the pom, height
    N, M, S = 60, 22, 6                                  # columns, rings, stripes; a stripe moves one column over per ring
    LEAN, ROLL = tan(radians(7)), radians(4.5)           # the rim's roll keeps its high side on the card; the cone leans on
    RP = 0.078

    bm = bmesh.new()
    rings = []
    for i in range(M + 1):
        t = i / M
        r = RB + (RT - RB) * t
        rings.append([bm.verts.new((r * cos(a), r * sin(a), H * t)) for a in (2 * pi * (j + i) / N for j in range(N))])
    for i in range(M):                                   # two triangles a cell, split along the line that runs straight up the cone
        for j in range(N):
            j2 = (j + 1) % N
            mi = INK if (j * S // N) % 2 == 0 else PAPER
            bm.faces.new((rings[i][j], rings[i][j2], rings[i + 1][j])).material_index = mi
            bm.faces.new((rings[i][j2], rings[i + 1][j2], rings[i + 1][j])).material_index = mi
    tip, foot = bm.verts.new((0, 0, H + 0.004)), bm.verts.new((0, 0, 0.004))
    for j in range(N):
        j2 = (j + 1) % N
        bm.faces.new((tip, rings[M][j], rings[M][j2])).material_index = PAPER
        bm.faces.new((foot, rings[0][j2], rings[0][j])).material_index = RIM
    shade(bm, 50)

    rim = torus(RB + 0.003, 0.012, N, 8, RIM, squash=0.75)
    shade(rim, 80)
    merge(bm, rim, Matrix.Translation((0, 0, 0.003)))

    pom = bmesh.new()                                    # bobbles: a scatter of points, a round bump on each
    bmesh.ops.create_icosphere(pom, subdivisions=5, radius=1.0)
    for v in pom.verts:
        d = v.co.normalized()
        dist, _ = noise.voronoi(d * 2.7 + Vector((7.1, 3.3, 1.7)), distance_metric='DISTANCE', exponent=2.5)
        bob = sqrt(max(0.0, 1 - (dist[0] / 0.62) ** 2))
        v.co = d * RP * (0.80 + 0.30 * bob + 0.03 * noise.noise(d * 8.0))
    for f in pom.faces:
        f.material_index = POM
    shade(pom, 180)
    merge(bm, pom, Matrix.Translation((0, 0, H + 0.03)))

    shear = Matrix.Identity(4)
    shear[0][2] = LEAN
    bm.transform(Matrix.Rotation(ROLL, 4, 'Y') @ shear)
    settle(bm)
    return finish('party', bm, mats)


# ───────────────────────────────────────────── the halo ─────────────────────────────────────────────
# One slim ring of light, tipped forward so it reads as an ellipse from the front and from behind, with a hair-thin
# second ring inside it. It touches nothing: its lowest point hangs 0.1 above the card's edge.

def build_halo():
    mats = [mat('glow', (0, 0, 0), 0.0, 1.0, emit=(1, 1, 1), strength=1.0),
            mat('glow_inner', (0, 0, 0), 0.0, 1.0, emit=(1, 1, 1), strength=0.4)]
    bm = torus(0.376, 0.012, 96, 10, 0)
    merge(bm, torus(0.275, 0.0045, 80, 6, 1))
    shade(bm, 180)
    bm.transform(Matrix.Rotation(radians(5), 4, 'Y') @ Matrix.Rotation(radians(20), 4, 'X'))
    settle(bm, 0.10)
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
                export_vertex_color='NONE', export_attributes=False, export_image_format='AUTO')
    have = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    bpy.ops.export_scene.gltf(**{k: v for k, v in want.items() if k in have})


def verify(hid, path):
    """Read the file back (its own words, then into an empty scene) and print it against the contract."""
    size = os.path.getsize(path)
    with open(path, 'rb') as f:
        magic, ver, _ = struct.unpack('<4sII', f.read(12))
        n, kind = struct.unpack('<I4s', f.read(8))
        g = json.loads(f.read(n))
    bad = []
    if magic != b'glTF' or ver != 2: bad.append('not glTF 2 binary')
    if g.get('extensionsUsed'): bad.append('extensions: %s' % g['extensionsUsed'])
    for k in ('animations', 'cameras', 'skins'):
        if g.get(k): bad.append('has %s' % k)
    if any(k in nd for nd in g.get('nodes', []) for k in ('translation', 'rotation', 'scale', 'matrix')): bad.append('a node carries a transform')
    for im in g.get('images', []):
        bad.append('has image %s' % im.get('mimeType'))
    lo, hi = np.full(3, 1e9), np.full(3, -1e9)
    for me in g['meshes']:
        for p in me['primitives']:
            a = g['accessors'][p['attributes']['POSITION']]
            lo, hi = np.minimum(lo, a['min']), np.maximum(hi, a['max'])
    B = BOUNDS
    if max(-lo[0], hi[0]) > B['x'] or max(-lo[2], hi[2]) > B['z'] or lo[1] < B['y0'] or hi[1] > B['y1']: bad.append('OUT OF BOUNDS')
    if size > 700e3: bad.append('over 700 KB')

    sc = fresh()
    bpy.ops.import_scene.gltf(filepath=path)
    tris, ilo, ihi, names = 0, np.full(3, 1e9), np.full(3, -1e9), []
    for o in sc.objects:
        if o.type != 'MESH':
            continue
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            p = np.array((w.x, w.z, -w.y))               # back to the file's axes
            ilo, ihi = np.minimum(ilo, p), np.maximum(ihi, p)
        names += [m.name for m in o.data.materials if m.name not in names]
    if tris > 15000: bad.append('over 15k triangles')
    if np.abs(ilo - lo).max() > 1e-4 or np.abs(ihi - hi).max() > 1e-4: bad.append('bounds disagree on re-import')
    print('\n== hat-%s.glb  %.1f KB  %d triangles' % (hid, size / 1e3, tris))
    print('   x %+.3f .. %+.3f   y %+.3f .. %+.3f   z %+.3f .. %+.3f   (allowed |x| <= %.2f, y %.2f .. %.2f, |z| <= %.2f)'
          % (lo[0], hi[0], lo[1], hi[1], lo[2], hi[2], B['x'], B['y0'], B['y1'], B['z']))
    print('   size %.3f wide, %.3f tall above the edge, %.3f deep' % (hi[0] - lo[0], hi[1], hi[2] - lo[2]))
    for m in g.get('materials', []):
        pbr = m.get('pbrMetallicRoughness', {})
        print('   material %-12s base %s metal %s rough %s%s%s' % (
            m['name'], [round(c, 3) for c in pbr.get('baseColorFactor', [1, 1, 1, 1])[:3]], pbr.get('metallicFactor', 1),
            round(pbr.get('roughnessFactor', 1), 3), ' emissive %s' % m['emissiveFactor'] if 'emissiveFactor' in m else '',
            ' DOUBLE-SIDED' if m.get('doubleSided') else ''))
    print('   re-imported materials: %s' % ', '.join(names))
    print('   ' + ('MISSES THE CONTRACT: ' + '; '.join(bad) if bad else 'meets the contract'))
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


def lamp(sc, kind, frm, power, **kw):
    """A light at `frm`, aimed at the hat."""
    d = bpy.data.lights.new('lamp', kind)
    d.energy = power
    for k, v in kw.items():
        setattr(d, k, v)
    o = bpy.data.objects.new('lamp', d)
    o.location = frm
    o.rotation_euler = (Vector((0, 0, 0.2)) - Vector(frm)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(o)
    return o


def camera(sc, ortho=False):
    d = bpy.data.cameras.new('cam')
    d.type = 'ORTHO' if ortho else 'PERSP'
    d.lens, d.clip_start, d.clip_end = 85, 0.05, 100
    o = bpy.data.objects.new('cam', d)
    sc.collection.objects.link(o)
    sc.camera = o
    return o


def toward(az, el):
    """The way to a camera `az` degrees to the right of straight-on (seen from the front) and `el` above."""
    a, e = radians(az), radians(el)
    return Vector((sin(a) * cos(e), -cos(a) * cos(e), sin(e)))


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
    cam = camera(sc, ortho=True)
    q = d.to_track_quat('Z', 'Y')
    right, up = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0))
    us = [v.co.dot(right) for v in ob.data.vertices]
    vs = [v.co.dot(up) for v in ob.data.vertices]
    cam.data.ortho_scale = max(max(us) - min(us), max(vs) - min(vs)) / 0.8
    cam.location = right * (max(us) + min(us)) / 2 + up * (max(vs) + min(vs)) / 2 + d * 6
    cam.rotation_euler = q.to_euler()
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
    """A slab the size of the card, its top edge on the origin, wearing the card's own three maps."""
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
    """The written file, worn: a black room, one hard light from above, three sides, large and small, and from above."""
    sc = fresh()
    bpy.ops.import_scene.gltf(filepath=path)
    dress(TEST_INK, (*TEST_INK, 3.0))
    flag_backs()
    stand_in_card(sc)
    room(sc, 0.012)
    lamp(sc, 'SUN', (-3, -8, 13), 4.2, angle=radians(1.5))   # where the stage's own light stands (shots.js `podium`)
    lamp(sc, 'SUN', (6, 8, 3), 0.7, angle=radians(4))        # and its rim
    cam = camera(sc)
    tiles, green = {}, 0
    shots = [(v, 'L', 512, 448, 3.0, (0, 0, 0.17), az, el) for v, az, el in (('front', 0, 3), ('three', 40, 8), ('back', 180, 3))]
    shots += [(v, 'S', 256, 256, 6.39, (0, 0, -0.22), az, el) for v, az, el in (('front', 0, 3), ('three', 40, 8), ('back', 180, 3))]
    shots += [('above', 'S', 256, 256, 2.4, (0, 0, 0.2), 20, 42)]
    for view, size, W, H, dist, at, az, el in shots:
        cycles(sc, W, H, 64 if size == 'L' else 96, False)
        d = toward(az, el)
        cam.location = Vector(at) + d * dist
        cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
        p = os.path.join(TMP, 'check-%s-%s-%s.png' % (hid, view, size))
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        t = tiles[view, size] = load_px(p)
        green += int(((t[..., 1] > 0.7) & (t[..., 0] < 0.35) & (t[..., 2] < 0.35)).sum())
    sheet = np.zeros((448 + 256, 1536, 4), np.float32)
    sheet[..., 3] = 1
    for i, view in enumerate(('front', 'three', 'back')):
        sheet[:448, i * 512:(i + 1) * 512] = tiles[view, 'L']
        sheet[448:, i * 256:(i + 1) * 256] = tiles[view, 'S']
    sheet[448:, 1280:] = tiles['above', 'S']
    tp = os.path.join(OUT, 'thumb', 'hat-%s.webp' % hid)
    if os.path.exists(tp):                               # and the menu picture, on dark and on light
        t = load_px(tp)
        for i, g in enumerate((0.07, 0.6)):
            x = 768 + i * 256
            sheet[448:, x:x + 256, :3] = t[..., :3] * t[..., 3:] + g * (1 - t[..., 3:])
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
        os.makedirs(os.path.join(REPO, 'exports', 'wear'), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(REPO, 'exports', 'wear', 'hat-%s.blend' % hid), copy=True)
    thumb(hid, ob, os.path.join(OUT, 'thumb', 'hat-%s.webp' % hid))
    ok = verify(hid, glb) and ok
    if args.check:
        check(hid, glb)
print('\nall three meet the contract' if ok else '\nSOMETHING MISSES THE CONTRACT (see above)')
