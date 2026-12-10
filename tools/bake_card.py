"""Bake the Slash card Blender asset into web-ready texture maps.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --disable-autoexec \
        "<path>/card_asset_v10_maps_d_packed.blend" --python tools/bake_card.py -- slashed/assets/card

The card's look lives in its materials and in very fine geometry (the deboss
is 16 microns deep), far too heavy to draw hundreds of times on a phone. So
each face is rendered straight-on, once per property, and the web scene wraps
those maps around a simple slab:

    color.png   base colour                                   (sRGB)
    normal.png  surface direction, tangent space              (linear)
    orm.png     R = cavity shading, G = roughness, B = metal  (linear)

The normal map is built from two things: the material's own bead-blast grain,
and the true height of the surface (every deboss on the front, every raised
mark on the back), measured from the geometry. The deboss edges are narrower
than a texel, so their slope is exaggerated (EDGE_GAIN) to keep the bright
"edge catch" the real card shows when light rakes across it.

Each file is an atlas: front of the card in the top half, back in the bottom.
The page loads WebP copies: run tools/card_webp.py after a bake to remake them.
Nothing is saved back to the .blend.
"""
import bpy, sys, math, os
import numpy as np

out_dir = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
os.makedirs(out_dir, exist_ok=True)
tmp = os.path.join(out_dir, '_bake_tmp')
os.makedirs(tmp, exist_ok=True)

CARD_W, CARD_H = 85.6, 53.98            # CR80, millimetres
W = 2048                                 # bake at 2x, ship at 1x
FACE_Z = 0.3825                          # half the card's thickness: where each face sits
HEIGHT_RANGE = 0.1                       # mm of relief mapped across the 0..1 height bake
EDGE_GAIN = 3.0                          # see note above
CAVITY = 0.84                            # how much light a recess keeps
H = int(round(W * CARD_H / CARD_W / 2) * 2)

sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = 16
sc.cycles.use_denoising = False
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGB'
sc.render.image_settings.color_depth = '8'
sc.render.film_transparent = False
sc.render.dither_intensity = 0
sc.view_settings.look = 'None'
sc.view_settings.exposure = 0
sc.view_settings.gamma = 1

world = bpy.data.worlds.new('BakeWorld'); world.use_nodes = True
sc.world = world
bg = world.node_tree.nodes['Background']; bg.inputs[1].default_value = 1.0

cam_data = bpy.data.cameras.new('BakeCam'); cam_data.type = 'ORTHO'; cam_data.ortho_scale = CARD_W
cam_data.clip_start, cam_data.clip_end = 0.1, 5000
cam = bpy.data.objects.new('BakeCam', cam_data); sc.collection.objects.link(cam); sc.camera = cam

# Measure the corner radius from the mesh so the web slab matches exactly.
card = bpy.data.objects['Card_CR80']
xs = [abs(v.co.x) for v in card.data.vertices if abs(abs(v.co.y) - CARD_H / 2) < 1e-3]
radius = CARD_W / 2 - max(xs) if xs else 3.18
dims = tuple(round(d, 4) for d in card.dimensions)
print(f'CARD dims(mm)={dims} corner_radius(mm)={radius:.4f}')

SIDES = {
    # name: (camera location, rotation, sign applied to world normals to get tangent space)
    'front': ((0, 0, 300), (0, 0, 0), (1, 1, 1)),
    'back': ((0, 0, -300), (0, math.pi, 0), (-1, 1, -1)),
}
PASSES = {
    # name: (view transform, background colour)
    'color': ('Standard', (0.56, 0.56, 0.58, 1)),
    'orm': ('Raw', (1.0, 0.5, 1.0, 1)),
    'normal': ('Raw', (0.5, 0.5, 1.0, 1)),
    'height': ('Raw', (0.5, 0.5, 0.5, 1)),
}

def override(mode, sign):
    """Rewire every material to emit one property, so a render becomes a bake."""
    for m in bpy.data.materials:
        nt = m.node_tree
        if not nt: continue
        out = next((n for n in nt.nodes if n.bl_idname == 'ShaderNodeOutputMaterial' and n.is_active_output), None)
        bsdf = next((n for n in nt.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled'), None)
        if not out or not bsdf: continue
        src = lambda name: bsdf.inputs[name].links[0].from_socket if bsdf.inputs[name].is_linked else None
        em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = 1.0
        if mode == 'color':
            s = src('Base Color')
            if s: nt.links.new(s, em.inputs['Color'])
            else: em.inputs['Color'].default_value = bsdf.inputs['Base Color'].default_value
        elif mode == 'orm':
            comb = nt.nodes.new('ShaderNodeCombineColor')
            comb.inputs[0].default_value = 1.0
            for idx, name in ((1, 'Roughness'), (2, 'Metallic')):
                s = src(name)
                if s: nt.links.new(s, comb.inputs[idx])
                else: comb.inputs[idx].default_value = bsdf.inputs[name].default_value
            nt.links.new(comb.outputs[0], em.inputs['Color'])
        elif mode == 'normal':
            s = src('Normal')
            if not s:
                s = nt.nodes.new('ShaderNodeNewGeometry').outputs['Normal']
            flip = nt.nodes.new('ShaderNodeVectorMath'); flip.operation = 'MULTIPLY'
            flip.inputs[1].default_value = sign
            nt.links.new(s, flip.inputs[0])
            enc = nt.nodes.new('ShaderNodeVectorMath'); enc.operation = 'MULTIPLY_ADD'
            enc.inputs[1].default_value = (0.5, 0.5, 0.5); enc.inputs[2].default_value = (0.5, 0.5, 0.5)
            nt.links.new(flip.outputs[0], enc.inputs[0])
            nt.links.new(enc.outputs[0], em.inputs['Color'])
        elif mode == 'height':
            # how far this point sits above (+) or below (-) the face it is on
            pos = nt.nodes.new('ShaderNodeNewGeometry').outputs['Position']
            sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(pos, sep.inputs[0])
            h = nt.nodes.new('ShaderNodeMath'); h.operation = 'MULTIPLY_ADD'
            h.inputs[1].default_value = sign[2] / HEIGHT_RANGE
            h.inputs[2].default_value = 0.5 - FACE_Z / HEIGHT_RANGE
            nt.links.new(sep.outputs['Z'], h.inputs[0])
            nt.links.new(h.outputs[0], em.inputs['Color'])
        nt.links.new(em.outputs[0], out.inputs['Surface'])

def load(path):
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Non-Color'          # read the bytes as written
    a = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)[:, :, :3]
    bpy.data.images.remove(img)
    return a

def save(arr, path):
    h, w, _ = arr.shape
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    rgba = np.ones((h, w, 4), dtype=np.float32); rgba[:, :, :3] = np.clip(arr, 0, 1)
    img.pixels[:] = rgba.ravel()
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    bpy.data.images.remove(img)

maps = {}
for mode, (view, bgcol) in PASSES.items():
    sc.view_settings.view_transform = view
    bg.inputs[0].default_value = bgcol
    halves = {}
    for side, (loc, rot, sign) in SIDES.items():
        override(mode, sign)
        cam.location, cam.rotation_euler = loc, rot
        sc.render.filepath = os.path.join(tmp, f'{mode}_{side}.png')
        bpy.ops.render.render(write_still=True)
        a = load(sc.render.filepath)
        a = a.reshape(H // 2, 2, W // 2, 2, 3).mean(axis=(1, 3))     # 2x supersample down
        if mode == 'normal':
            n = a * 2 - 1
            n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-6)
            a = n * 0.5 + 0.5
        halves[side] = a
    maps[mode] = halves
    print('BAKED', mode)

# Relief -> normals, per face (so gradients never cross from front to back).
texel_mm = CARD_W / (W // 2)
for side in SIDES:
    h_mm = (maps['height'][side][:, :, 0] - 0.5) * HEIGHT_RANGE
    dy, dx = np.gradient(h_mm, texel_mm)                    # rows run bottom-up, so +y is up
    relief = np.stack([-dx * EDGE_GAIN, -dy * EDGE_GAIN, np.ones_like(dx)], axis=2)
    micro = maps['normal'][side] * 2 - 1
    n = np.stack([micro[:, :, 0] + relief[:, :, 0], micro[:, :, 1] + relief[:, :, 1], micro[:, :, 2]], axis=2)
    # The web slab has its own rolled edge, so fade the baked relief out over
    # the last 0.35 mm before the card's outline (a rounded rectangle).
    rows, cols = h_mm.shape
    yy, xx = np.mgrid[0:rows, 0:cols]
    px = np.abs((xx + 0.5) * texel_mm - CARD_W / 2) - (CARD_W / 2 - radius)
    py = np.abs((yy + 0.5) * texel_mm - rows * texel_mm / 2) - (CARD_H / 2 - radius)
    dist = np.minimum(np.maximum(px, py), 0) + np.hypot(np.maximum(px, 0), np.maximum(py, 0)) - radius
    inset = np.clip(-dist / 0.35, 0, 1)[:, :, None]
    flat = np.array([0.0, 0.0, 1.0], dtype=np.float32)
    n = flat + (n - flat) * inset
    n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-6)
    maps['normal'][side] = n * 0.5 + 0.5
    # recesses hold a little less light than the open face
    face = np.median(h_mm)                                   # the open face is the reference level
    recess = np.clip((face - h_mm) / 0.008, 0, 1) * inset[:, :, 0]
    maps['orm'][side][:, :, 0] = 1 - recess * (1 - CAVITY)
    print(f'{side}: relief {h_mm.min()*1000:.1f}..{h_mm.max()*1000:.1f} microns, '
          f'roughness face {np.median(maps["orm"][side][:, :, 1]):.3f}, recessed area {recess.mean()*100:.1f}%')

for mode in ('color', 'normal', 'orm'):
    # image rows run bottom-up here: back goes in the bottom half, front on top
    atlas = np.concatenate([maps[mode]['back'], maps[mode]['front']], axis=0)
    save(atlas, os.path.join(out_dir, f'{mode}.png'))
    print('WROTE', mode, atlas.shape)

for f in os.listdir(tmp): os.remove(os.path.join(tmp, f))
os.rmdir(tmp)
print('DONE', out_dir)
