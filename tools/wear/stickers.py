#!/usr/bin/env python3
"""The five stickers a card can wear in the party lobby: star, smile, bolt, flame, heart.

Run it with the system python3 (Pillow, numpy and scipy; no fonts, nothing downloaded), from anywhere:

    python3 tools/wear/stickers.py                  writes the ten files in slashed/assets/wear/
    python3 tools/wear/stickers.py --preview DIR    the same, then test pictures into DIR (a minute or so):
                                                    each sticker lit on the card in three inks, at full size
                                                    and with the card 150 px wide (sheet.png), and turning in
                                                    the site's own dark room (turning.png)

It makes the same ten files every time. For each id:

    stick-<id>.png    1024 x 646 RGBA, the card's whole front face, empty but for the sticker (upper right).
                      R = share of the wearer's ink, G = share of white, B = share of chrome; the rest of
                      255 is black. A = how much of the card is covered (the faint shadow round the sticker
                      is black at a low A).
    stick-<id>-n.png  1024 x 646 RGB, the same picture's relief as a tangent-space normal map, green up,
                      flat (128, 128, 255) wherever the card is bare.

Every shape is a signed distance field (how far each point is from the shape's outline), worked out on a
patch round the sticker at SS times the final size and averaged down, so every edge is smooth. The white
die-cut border, the black keyline and the bevels are all just that distance, offset.

After changing a sticker, bump WEAR_V in slashed/src/wearlist.js.
"""
import math
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'slashed', 'assets', 'wear')
CARD = os.path.join(ROOT, 'slashed', 'assets', 'card')

W, H = 1024, 646            # the card's front face
CX, CY = 783, 194           # where a sticker's middle goes: upper right, clear of wordmark, chip and VISA
HALF = 150                  # the patch worked on is 2 * HALF square, centred there
SS = 3                      # worked at 3x, averaged down

KEY = 5.0                   # black keyline round the art, px
BORDER = 12.0               # white vinyl beyond the keyline, px
CLOSE = 13.0                # the cut line rounds off any notch tighter than this, px
EDGE_W, EDGE_T = 3.2, 1.45  # the cut edge: this wide, this tall (the height is exaggerated so it catches light)
N = 2 * HALF * SS


# ---------------------------------------------------------------- distances (negative inside, in px)

def grid(turn):
    """Design coordinates (u right, v up, px from the sticker's middle) of every sample, with the sticker
    turned `turn` degrees counter-clockwise on the card."""
    c = ((np.arange(N, dtype=np.float32) + 0.5) / SS - HALF)
    dx, dy = np.meshgrid(c, -c)
    a = math.radians(turn)
    return dx * math.cos(a) + dy * math.sin(a), -dx * math.sin(a) + dy * math.cos(a)


def sd_poly(u, v, pts):
    """Exact distance to a closed polygon."""
    pts = np.asarray(pts, np.float32)
    d2 = np.full(u.shape, np.inf, np.float32)
    inside = np.zeros(u.shape, bool)
    for (ax, ay), (bx, by) in zip(pts, np.roll(pts, -1, axis=0)):
        ex, ey = float(bx - ax), float(by - ay)
        if ex == 0 and ey == 0:
            continue
        wx, wy = u - ax, v - ay
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
        d2 = np.minimum(d2, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
        if ey != 0:
            inside ^= ((ay <= v) != (by <= v)) & (u < ax + wy * (ex / ey))
    return np.where(inside, -1, 1).astype(np.float32) * np.sqrt(d2)


def curve(segs, n=22):
    """A closed outline from cubic Bezier pieces [(p0, c1, c2, p3), ...] as polygon points."""
    t = np.linspace(0, 1, n, endpoint=False)[:, None]
    out = []
    for p0, c1, c2, p3 in segs:
        p0, c1, c2, p3 = (np.asarray(p, float) for p in (p0, c1, c2, p3))
        out.append((1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t ** 2 * c2 + t ** 3 * p3)
    return np.concatenate(out)


def sd_circle(u, v, cx, cy, r):
    return np.hypot(u - cx, v - cy) - r


def sd_ellipse(u, v, cx, cy, rx, ry):
    """Near enough to exact for an outline a few px either side."""
    x, y = (u - cx) / rx, (v - cy) / ry
    k = np.hypot(x, y)
    g = np.hypot(x / rx, y / ry)
    return np.where(k > 1e-6, k * (k - 1) / np.maximum(g, 1e-9), -min(rx, ry))


def sd_arc(u, v, cx, cy, r, a0, a1, half):
    """A stroke of width 2 * half along a circle, from angle a0 to a1 (degrees), with round ends."""
    x, y = u - cx, v - cy
    am, ah = math.radians((a0 + a1) / 2), math.radians((a1 - a0) / 2)
    xr = x * math.cos(am) + y * math.sin(am)
    yr = np.abs(-x * math.sin(am) + y * math.cos(am))
    on = np.arctan2(yr, xr) <= ah
    end = np.hypot(xr - r * math.cos(ah), yr - r * math.sin(ah))
    return np.where(on, np.abs(np.hypot(x, y) - r), end) - half


def sd_heart(u, v):
    """A unit heart, its point at (0, 0), its lobes up to y = 1.104, 1.207 wide."""
    x, y = np.abs(u), v
    lobe = np.hypot(x - 0.25, y - 0.75) - math.sqrt(2) / 4
    m = 0.5 * np.maximum(x + y, 0)
    side = np.sqrt(np.minimum(x * x + (y - 1) ** 2, (x - m) ** 2 + (y - m) ** 2)) * np.sign(x - y)
    return np.where(x + y > 1, lobe, side)


def star_pts(cx, cy, ro, ri, points=5, turn=90.0):
    out = []
    for i in range(points * 2):
        a = math.radians(turn + i * 180.0 / points)
        r = ro if i % 2 == 0 else ri
        out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


def edt_signed(shape):
    """Distance to the edge of a yes/no picture, in px, negative inside."""
    inn = ndi.distance_transform_edt(shape)
    out = ndi.distance_transform_edt(~shape)
    return (np.where(shape, -(inn - 0.5), out - 0.5) / SS).astype(np.float32)


def die_cut(d_art, grow, close=CLOSE):
    """The cut line `grow` px outside the art, with every notch rounded off to a radius of `close` px (a
    blade cannot turn a sharp inside corner, and a smooth outline is what makes it read as a sticker)."""
    pad = int(math.ceil(close * SS)) + 2
    fat = edt_signed(np.pad(d_art < grow + close, pad))
    d = edt_signed(fat < -close)[pad:-pad, pad:-pad]
    return ndi.gaussian_filter(d, SS * 0.7)


def cov(d):
    """How much of a sample a shape covers: one sample wide across its edge."""
    return np.clip(0.5 - d * SS, 0, 1)


def step(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def rise(d, w):
    """0 at a shape's edge, 1 once `w` px inside it, eased both ends."""
    return step(-d / w)


def pillow(d, w):
    """The same, but rounded like a cushion: steepest at the edge, level `w` px in."""
    return np.sin(np.clip(-d / w, 0, 1) * (math.pi / 2))


def roll(d, w):
    """The rolled rim of pressed foil: climbs steeply at the edge (slope 1 / w) and levels off within a few w.
    Foil is a mirror, and a mirror only shows what it happens to face: a rim that turns through every angle
    always finds some light to throw back, as a thin bright line."""
    return 1 - np.exp(np.minimum(d, 0) / w)


# ---------------------------------------------------------------- one sticker, layer by layer

class Sticker:
    def __init__(self, turn):
        self.u, self.v = grid(turn)
        z = np.zeros((N, N), np.float32)
        self.ink, self.white, self.chrome = z.copy(), z.copy(), z.copy()
        self.a = z.copy()        # coverage
        self.h = z.copy()        # height, px (only its slope matters)

    def cut(self, d_art, close=CLOSE):
        """White vinyl out to the cut line, the black keyline round the art, and the raised cut edge."""
        d_cut = die_cut(d_art, KEY + BORDER, close)
        self.a = cov(d_cut)
        self.white[:] = 1
        self.h = EDGE_T * rise(d_cut, EDGE_W)
        self.lay(d_art - KEY)
        self.h -= 0.16 * rise(d_art - KEY, 1.6)          # ink of the keyline: a hair's dent in the gloss
        return d_cut

    def lay(self, d, ink=0.0, white=0.0, chrome=0.0):
        """Print a shape over what is there. No shares at all is black."""
        k = cov(d)
        self.ink = self.ink * (1 - k) + ink * k
        self.white = self.white * (1 - k) + white * k
        self.chrome = self.chrome * (1 - k) + chrome * k
        return k


def finish(s):
    """Average down, add the contact shadow, turn the height into a normal map; both as full-face pictures."""
    def box(x):
        return x.reshape(2 * HALF, SS, 2 * HALF, SS).mean(axis=(1, 3))

    a = box(s.a)
    safe = np.maximum(a, 1e-6)
    shares = [box(c * s.a) / safe for c in (s.ink, s.white, s.chrome)]
    h = ndi.gaussian_filter(s.h, SS * 0.55)
    gy, gx = np.gradient(h, 1.0 / SS)
    gx, gy = box(gx), box(gy)

    assert a[0].max() == 0 and a[-1].max() == 0 and a[:, 0].max() == 0 and a[:, -1].max() == 0, 'art leaves the patch'
    x0, y0 = CX - HALF, CY - HALF
    full = np.zeros((4, H, W), np.float64)
    for i, c in enumerate(shares + [a]):
        full[i, y0:y0 + 2 * HALF, x0:x0 + 2 * HALF] = c
    ink, white, chrome, a = full

    # the shadow: the sticker's own shape, slid down-right a few px and blurred, plus a faint ring all round
    cast = ndi.gaussian_filter(ndi.shift(a, (3.4, 2.6), order=1), 2.8) * 0.27
    ring = ndi.gaussian_filter(a, 1.8) * 0.12
    shadow = np.maximum(cast, ring)
    shadow[shadow < 1.5 / 255] = 0
    alpha = a + (1 - a) * shadow
    keep = np.where(alpha > 0, a / np.maximum(alpha, 1e-6), 0)   # the shadow is black: it takes its share

    rgb = np.stack([ink, white, chrome]) * keep * 255
    q = np.rint(rgb)
    over = np.maximum(q.sum(0) - 255, 0)                        # rounding must never push the shares past 255
    big = q.argmax(0)
    for i in range(3):
        q[i] -= np.where(big == i, over, 0)
    rgba = np.concatenate([q, np.rint(alpha * 255)[None]]).transpose(1, 2, 0)
    rgba[rgba[..., 3] == 0] = 0
    rgba = np.clip(rgba, 0, 255).astype(np.uint8)

    nx, ny = np.zeros((H, W)), np.zeros((H, W))
    nx[y0:y0 + 2 * HALF, x0:x0 + 2 * HALF] = -gx
    ny[y0:y0 + 2 * HALF, x0:x0 + 2 * HALF] = gy                # rows run down the picture, green points up it
    nx[a == 0] = 0
    ny[a == 0] = 0
    ln = np.sqrt(nx * nx + ny * ny + 1)
    nrm = np.stack([nx / ln, ny / ln, 1 / ln], -1) * 127 + 128
    # 255 steps are coarse for a mirror: a gentle dome of chrome would reflect in visible terraces. So on
    # chrome each value is rounded up or down by a fixed fine pattern, in proportion to how far it lies
    # between the two; what the eye (and the texture filter) averages is then the true slope. Everywhere
    # else it is rounded to the nearest, and flat stays exactly (128, 128, 255).
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float64)
    grain = [np.mod(52.9829189 * np.mod(0.06711056 * (xx + ox) + 0.00583715 * (yy + oy), 1), 1)
             for ox, oy in ((0, 0), (37, 113), (71, 19))]
    grain = np.where((chrome > 0)[..., None], np.stack(grain, -1), 0.5)
    nrm = np.clip(np.floor(nrm + grain), 0, 255).astype(np.uint8)
    return rgba, nrm


# ---------------------------------------------------------------- the five

def star():
    """A fat five-point star in chrome foil, cut like a gem, with ink sparkles in three of its notches."""
    s = Sticker(turn=12)
    u, v = s.u, s.v
    RO, RI, RND = 91.0, 48.0, 5.0
    d = sd_poly(u, v, star_pts(0, 2, RO, RI)) - RND

    sparks = [(54, 88, 20, 8), (198, 82, 14, -10), (342, 80, 10, 20)]          # notch angle, how far out, size, turn
    d_sp = np.full_like(d, 1e9)
    for ang, far, size, turn in sparks:
        a = math.radians(ang)
        pts = star_pts(far * math.cos(a), 2 + far * math.sin(a), size, size * 0.34, points=4, turn=90 + turn)
        d_sp = np.minimum(d_sp, sd_poly(u, v, pts) - 1.2)

    s.cut(np.minimum(d, d_sp + KEY - 2.0), close=20)   # sparkles sit in the white; the cut line swells round them
    s.lay(d, chrome=1)
    s.lay(d_sp, ink=1)

    # facets: a ridge from the middle to each point, a valley to each notch
    ang = np.degrees(np.arctan2(v - 2, u)) - 90
    b = np.radians(np.abs(np.mod(ang + 36, 72) - 36))
    r = np.hypot(u, v - 2)
    qx, qy = r * np.cos(b), r * np.sin(b)
    tx, ty = RO, 0.0
    ex, ey = RI * math.cos(math.radians(36)) - tx, RI * math.sin(math.radians(36)) - ty
    el = math.hypot(ex, ey)
    inward = ((qy - ty) * ex - (qx - tx) * ey) / el + RND                 # px inside the nearest edge's line
    deep = RO * ey / el + RND                                             # ... which is this much at the middle
    x = np.clip(inward / deep, 0, 1)
    facets = deep * (0.10 * x + 0.12 * (x - x * x / 2))                   # each facet bellies a little, easing inward
    facets = ndi.gaussian_filter(facets, SS * 1.6)                        # ridges a touch rounded, as pressed foil is
    s.h += cov(d) * (0.3 + facets + 2.2 * roll(d, 3.5))
    s.h += 0.5 * rise(d_sp, 2.5)
    return s


def smile():
    """The round smiley: ink face, black eyes and smile, a white glint on its brow."""
    s = Sticker(turn=-10)
    u, v = s.u, s.v
    R = 93.0
    d = sd_circle(u, v, 0, 0, R)
    s.cut(d)
    s.lay(d, ink=1)
    shade = np.maximum(d, -sd_circle(u, v, -10, 11, R - 3))               # a crescent of deeper ink, lower right
    s.lay(shade, ink=0.78)
    eyes = np.minimum(sd_ellipse(u, v, -31, 24, 11.5, 20), sd_ellipse(u, v, 31, 24, 11.5, 20))
    grin = sd_arc(u, v, 0, 12, 56, 208, 332, 6.2)
    s.lay(np.minimum(eyes, grin))
    glint = np.minimum(sd_arc(u, v, 0, 0, 74, 118, 150, 5.2), sd_circle(u, v, -71.5, 17, 5.2))
    s.lay(glint, white=1)

    s.h += 3.4 * pillow(d, 46)                                            # a button's dome
    s.h -= 0.55 * rise(np.minimum(eyes, grin), 2.2)
    s.h += 0.35 * rise(glint, 2.0)
    return s


def bolt():
    """A lightning bolt in ink, black keyline, bevelled all round; the bevels that face up and left are chrome."""
    s = Sticker(turn=9)
    u, v = s.u, s.v
    k, BEV = 86.0, 9.0
    pts = [(-0.07, 1.0), (0.58, 1.0), (0.17, 0.17), (0.68, 0.17), (-0.40, -1.0), (-0.08, -0.13), (-0.63, -0.13)]
    pts = [(x * k - 2, y * k) for x, y in pts]
    d = sd_poly(u, v, pts) - 3.0
    s.cut(d)
    s.lay(d, ink=1)
    e = 0.5                                                               # which way the nearest edge faces
    facing = ((sd_poly(u - e, v + e, pts) - sd_poly(u + e, v - e, pts)) / (2 * e * math.sqrt(2)))
    lit = ndi.gaussian_filter((facing > 0.3).astype(np.float32), SS * 0.45)
    bevel = np.maximum(d, -(d + BEV))                                     # the band BEV px wide inside the edge
    k_lit = cov(bevel) * lit
    s.ink *= 1 - 0.26 * cov(bevel)                                        # the bevels turned away: deeper ink
    s.ink *= 1 - k_lit
    s.chrome = s.chrome * (1 - k_lit) + k_lit

    x = np.clip(-d / BEV, 0, 1)
    s.h += 0.4 * rise(d, 2.0) + BEV * (0.15 * x + 0.70 * (x - x * x / 2))   # a bevel that rolls over, not a flat chamfer
    return s


def flame_pts(k):
    T = (-0.02, 1.04)
    segs = [
        (T, (0.20, 0.74), (0.68, 0.34), (0.68, -0.26)),                   # right side, bellying out
        ((0.68, -0.26), (0.68, -0.70), (0.38, -0.98), (0.0, -0.98)),      # round the bottom
        ((0.0, -0.98), (-0.38, -0.98), (-0.68, -0.70), (-0.68, -0.30)),
        ((-0.68, -0.30), (-0.70, 0.04), (-0.66, 0.30), (-0.58, 0.60)),    # up the small left tongue
        ((-0.58, 0.60), (-0.50, 0.42), (-0.40, 0.24), (-0.27, 0.16)),     # into the notch
        ((-0.27, 0.16), (-0.12, 0.32), (0.04, 0.66), T),                  # up the main tongue to its tip
    ]
    return curve(segs) * k


def drop_pts(tip, cx, belly, bottom, half_w, k):
    """A teardrop: a point at `tip`, widest at height `belly`, round at `bottom`."""
    tx, ty = tip
    up = ty - belly
    dn = belly - bottom
    r, b, l = (cx + half_w, belly), (cx, bottom), (cx - half_w, belly)
    segs = [
        (tip, (tx + 0.10 * half_w, ty - 0.45 * up), (r[0], belly + 0.50 * up), r),
        (r, (r[0], belly - 0.56 * dn), (cx + 0.56 * half_w, bottom), b),
        (b, (cx - 0.56 * half_w, bottom), (l[0], belly - 0.56 * dn), l),
        (l, (l[0], belly + 0.50 * up), (tx - 0.10 * half_w, ty - 0.45 * up), tip),
    ]
    return curve(segs) * k


def flame():
    """A flame: ink outside, a white tongue inside it, a small chrome core."""
    s = Sticker(turn=-8)
    u, v = s.u, s.v
    k = 90.0
    v = v + 2
    d = sd_poly(u, v, flame_pts(k)) - 2.5
    tongue = sd_poly(u, v, drop_pts((0.05, 0.36), 0.02, -0.44, -0.84, 0.37, k)) - 2.0
    core = sd_poly(u, v, drop_pts((0.04, -0.16), 0.02, -0.56, -0.76, 0.19, k)) - 1.5
    s.cut(d, close=22)
    s.lay(d, ink=1)
    pts = flame_pts(k)
    s.lay(np.maximum(d, -(sd_poly(u + 8, v - 8, pts) - 2.5)), ink=0.78)   # deeper ink down the side away from the light
    s.lay(tongue - 3.2, ink=0.66)                                         # and a rim of it round the tongue
    s.lay(tongue, white=1)
    s.lay(core, chrome=1)

    s.h += 1.6 * pillow(d, 20)
    s.h += 0.7 * rise(tongue, 3.0)
    s.h += 3.4 * pillow(core, 15) + 1.2 * roll(core, 2.5)
    return s


def heart():
    """A puffed chrome heart with a band of ink shine across it."""
    s = Sticker(turn=-13)
    u, v = s.u, s.v
    k, RND = 144.0, 6.0
    v0 = -(1.1036 * k) / 2 - 3                                            # the heart's point, so its middle is ours
    d = sd_heart(u / k, (v - v0) / k) * k - RND
    s.cut(d)
    s.lay(d, chrome=1)
    # the shine: a wide stripe and a thin one, leaning the way the heart is turned back upright
    a = math.radians(58)
    across = (u + 14) * math.sin(a) - (v - 6) * math.cos(a)               # px across the stripes
    band = np.minimum(np.abs(across) - 12.5, np.abs(across - 26.5) - 4.0)
    band = np.maximum(band, d)
    s.lay(band, ink=1)

    s.h += 8.9 * pillow(d, 58) + 2.6 * roll(d, 4.0)                       # a balloon's roundness, right to its middle
    s.h -= 0.45 * rise(band, 2.0)
    return s


STICKERS = [('star', star), ('smile', smile), ('bolt', bolt), ('flame', flame), ('heart', heart)]


# ---------------------------------------------------------------- preview: is it a sticker on a metal card?

INKS = [(118, 176, 255), (244, 112, 210), (255, 186, 84)]


def unit(n):
    n = n.astype(np.float64) / 127.0 - 128.0 / 127.0
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def card_mask():
    y, x = np.mgrid[0:H, 0:W] + 0.5
    r = 38.0
    qx, qy = np.abs(x - W / 2) - (W / 2 - r), np.abs(y - H / 2) - (H / 2 - r)
    d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    return np.clip(0.5 - d, 0, 1), d


# What the site's metal reflects (kit.js roomEnv): a black room with a few thin strips of light.
# Each: middle, size, brightness. Seen from the middle of the room, as an environment map is.
ROOM = [((-2, 16, 2), (7, 0.2, 2.2), 15), ((-16, 3, 4), (0.2, 10, 1.2), 5), ((15, -2, 8), (0.2, 5, 1.2), 3.2),
        ((6, 8, -16), (5, 1.2, 0.2), 9), ((-5, 2, 18), (5, 2.2, 0.2), 2.6), ((3, -14, -2), (9, 0.2, 3), 1.1)]


def room(r, blur=0.10):
    """How bright the room is along each direction in `r` (..., 3), a little out of focus."""
    out = np.zeros(r.shape[:-1])
    k = 0
    for i in range(5):
        for j in range(5):
            ox, oy = (i - 2) / 2 * blur, (j - 2) / 2 * blur
            if ox * ox + oy * oy > blur * blur * 1.01:
                continue
            q = r + np.array([ox, oy, 0.0])
            q = np.where(np.abs(q) < 1e-6, 1e-6, q)
            hit = np.full(r.shape[:-1], 0.045)
            for mid, size, glow in ROOM:
                lo = (np.array(mid) - np.array(size) / 2) / q
                hi = (np.array(mid) + np.array(size) / 2) / q
                near, far = np.minimum(lo, hi).max(-1), np.maximum(lo, hi).min(-1)
                hit = np.where(far >= np.maximum(near, 0), glow, hit)
            out += hit
            k += 1
    return out / k


def lit_card(rgba, nrm, ink, yaw=0.0, studio=True):
    """The card's front (darkened to its lobby grey, lit by its own normal map) wearing one sticker.
    `yaw` turns the card on its upright, in degrees. Chrome is a mirror: with `studio` it looks at a bright
    made-up studio (streaks everywhere, to judge the shapes); without, at the site's own dark room."""
    col = np.asarray(Image.open(os.path.join(CARD, 'color.png')).convert('RGB'))[:H] / 255.0
    cn = unit(np.asarray(Image.open(os.path.join(CARD, 'normal.png')).convert('RGB'))[:H])
    sh = rgba.astype(np.float64) / 255.0
    sn = unit(nrm)
    a = sh[..., 3:4]
    n = cn * (1 - np.clip(a * 4, 0, 1)) + sn * np.clip(a * 4, 0, 1)      # vinyl hides the bead-blast under it
    ca, sa = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    n = np.stack([n[..., 0] * ca + n[..., 2] * sa, n[..., 1], -n[..., 0] * sa + n[..., 2] * ca], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)

    V = np.array([0.0, 0.06, 1.0]); V /= np.linalg.norm(V)
    L = np.array([-0.45, 0.55, 0.70]); L /= np.linalg.norm(L)
    Hh = L + V; Hh /= np.linalg.norm(Hh)
    ndl = np.clip((n * L).sum(-1), 0, 1)[..., None]
    ndh = np.clip((n * Hh).sum(-1), 0, 1)[..., None]
    yy, xx = np.mgrid[0:H, 0:W]

    metal = col * 0.47 * (0.30 + 1.0 * ndl) + 0.55 * ndh ** 30 * 0.5
    metal *= (1.07 - 0.14 * yy / H)[..., None]

    refl = 2 * (n * V).sum(-1, keepdims=True) * n - V
    if studio:   # bright sky, a dark horizon, a lit floor, a couple of soft-box streaks
        t = refl[..., 1] * 1.25 + refl[..., 0] * 0.45 + (xx - CX) * 0.0011 - (yy - CY) * 0.0034
        env = 0.34 + 0.50 * step((t + 0.15) / 0.9)
        env += 0.55 * np.exp(-((t - 0.30) / 0.075) ** 2) + 0.30 * np.exp(-((t - 0.62) / 0.05) ** 2)
        env -= 0.32 * np.exp(-((t + 0.04) / 0.07) ** 2)
        env += 0.22 * np.exp(-((t + 0.34) / 0.06) ** 2) - 0.2 * step((-t - 0.45) / 0.3)
        env = np.clip(env, 0.05, 1.0)
    else:
        env = np.zeros((H, W))
        ys, xs = slice(CY - HALF, CY + HALF), slice(CX - HALF, CX + HALF)
        env[ys, xs] = 1 - np.exp(-1.1 * room(refl[ys, xs]))
    env = env[..., None] * np.array([0.93, 0.96, 1.0])

    paint = sh[..., 0:1] * (np.array(ink) / 255.0) + sh[..., 1:2] * 0.96 + (1 - sh[..., :3].sum(-1, keepdims=True)) * 0.02
    vinyl = paint * (0.42 + 0.58 * ndl / L[2]) + 0.45 * ndh ** 70
    stick = vinyl * (1 - sh[..., 2:3]) + env * sh[..., 2:3] + sh[..., 2:3] * 0.6 * ndh ** 70
    out = metal * (1 - a) + stick * a
    return np.clip(out, 0, 1)


def on_stage(img, width=None):
    """The card on the lobby's dark, optionally shrunk to `width` px wide."""
    m, _ = card_mask()
    bg = np.array([14, 14, 18]) / 255.0
    pad = 26
    full = np.zeros((H + 2 * pad, W + 2 * pad, 3)) + bg
    full[pad:pad + H, pad:pad + W] = img * m[..., None] + bg * (1 - m[..., None])
    im = Image.fromarray((full ** 1.0 * 255).round().astype(np.uint8))
    if width:
        scale = width / W
        im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    return im


def sheet(tiles, cols, gap=10, bg=(14, 14, 18)):
    w, h = tiles[0].size
    rows = (len(tiles) + cols - 1) // cols
    out = Image.new('RGB', (cols * w + (cols + 1) * gap, rows * h + (rows + 1) * gap), bg)
    for i, t in enumerate(tiles):
        out.paste(t, (gap + (i % cols) * (w + gap), gap + (i // cols) * (h + gap)))
    return out


def preview(out_dir, made):
    """Test pictures into `out_dir`. sheet.png is the one to look at; the rest are for checking details."""
    os.makedirs(out_dir, exist_ok=True)
    save = lambda im, name: im.save(os.path.join(out_dir, name))
    pic = lambda img: Image.fromarray((img * 255).round().astype(np.uint8))
    box = (CX - 150, CY - 150, CX + 150, CY + 150)

    close, small = [], []
    for j, ink in enumerate(INKS):
        for i, (sid, rgba, nrm) in enumerate(made):
            img = lit_card(rgba, nrm, ink)
            small.append(on_stage(img, 150))                                  # a card in a full lobby, on a phone
            if j == i % 3:
                close.append(pic(img).crop(box))                             # the sticker at the texture's own size
                save(pic(img).crop(box).resize((900, 900), Image.LANCZOS), f'zoom-{sid}.png')
    top, sm = sheet(close, 5), sheet(small, 5, gap=8)
    whole = on_stage(lit_card(made[4][1], made[4][2], INKS[1]), top.width - sm.width - 86)
    out = Image.new('RGB', (top.width, top.height + max(sm.height, whole.height) + 10), (14, 14, 18))
    out.paste(top, (0, 0))
    out.paste(sm, (4, top.height))
    out.paste(whole, (sm.width + 20, top.height))
    save(out, 'sheet.png')
    save(top, 'close.png')
    save(sm, 'small.png')
    save(sm.resize((sm.width * 3, sm.height * 3), Image.NEAREST), 'small-x3.png')

    # the same stickers as the card turns on its upright, the chrome looking at the site's own dark room:
    # does some part of it always find a light, and does the cut edge come alive?
    turn = []
    for sid, rgba, nrm in made:
        for k, yaw in enumerate([-28, -14, 0, 14, 28]):
            turn.append(pic(lit_card(rgba, nrm, INKS[k % 3], yaw, studio=False)).crop(box).resize((230, 230), Image.LANCZOS))
    save(sheet(turn, 5), 'turning.png')

    # the files themselves: the shares as red / green / blue, and the relief
    raw = []
    for sid, rgba, nrm in made:
        flat = Image.new('RGB', (W, H), (60, 60, 60))
        flat.paste(Image.fromarray(rgba[..., :3]), mask=Image.fromarray(rgba[..., 3]))
        raw += [flat.crop(box), Image.fromarray(nrm).crop(box)]
    save(sheet(raw, 4), 'raw.png')


def main():
    os.makedirs(OUT, exist_ok=True)
    made = []
    for sid, fn in STICKERS:
        rgba, nrm = finish(fn())
        bare = rgba[..., 3] == 0
        assert rgba[..., :3].astype(int).sum(-1).max() <= 255, 'shares add up to more than the whole'
        assert not rgba[bare].any() and (nrm[bare] == (128, 128, 255)).all(), 'bare card is not empty and flat'
        ys, xs = np.nonzero(~bare)
        assert xs.min() >= 14 and ys.min() >= 14 and xs.max() < W - 14 and ys.max() < H - 14, 'too near the card edge'
        p, pn = os.path.join(OUT, f'stick-{sid}.png'), os.path.join(OUT, f'stick-{sid}-n.png')
        Image.fromarray(rgba).save(p, optimize=True)
        Image.fromarray(nrm).save(pn, optimize=True)
        ys, xs = np.nonzero(rgba[..., 3] > 128)
        print(f'{sid:6s} {os.path.getsize(p):6d} B  {os.path.getsize(pn):6d} B   covers x {xs.min()}..{xs.max()} '
              f'y {ys.min()}..{ys.max()}  ({xs.max() - xs.min() + 1} x {ys.max() - ys.min() + 1})')
        made.append((sid, rgba, nrm))
    if '--preview' in sys.argv:
        preview(sys.argv[sys.argv.index('--preview') + 1], made)


if __name__ == '__main__':
    main()
