#!/usr/bin/env python3
"""Spray paint for the cards in the party lobby: five graffiti designs, drawn from nothing.

    python3 tools/wear/paint.py                  # all five, into slashed/assets/wear/
    python3 tools/wear/paint.py tag king         # only these
    python3 tools/wear/paint.py --out /tmp/look  # somewhere else, to look before shipping

Needs numpy, scipy and Pillow. No fonts, no pictures, nothing downloaded, one fixed seed: the same files every run.

For each of tag, drip, slash, king, burst it writes the two pictures slashed/src/wearlist.js describes:

    paint-<id>.png     1024 x 646 RGBA, the card's front face as you look at it. Shares, not a colour:
                       R = the wearer's ink, G = white, B = chrome (never used here), the rest of 255 = black;
                       A = how much of the metal is covered.
    paint-<id>-n.png   the paint's relief as a tangent-space normal map, green up, flat (128, 128, 255) on bare metal.

HOW THE PAINT IS MADE. A can does not draw an outline, it deposits paint. Every stroke here is a path the hand
follows (a spline, with a little wobble, slower round a bend) dropping paint as it goes, and the cap's cone spreads
that deposit (a Gaussian as wide as the cap). Then:

    where the deposit is deep      the metal is hidden: a solid core, its edge soft and a little grainy
    just outside it                a fine fringe and separate droplets, thinning fast
    further out                    the overspray that drifts (the same deposit spread much wider): mist and dust
    where the hand stopped         the deposit piles up: a flare, and the start of a run
    runs and spat droplets         are liquid: crisp-edged, round-ended and domed (they carry most of the relief)

Thickness follows the deposit, so heavy passes and runs stand proudest in the normal map and catch the light most.
"""
import math
import os
import sys

import numpy as np
from PIL import Image
from scipy import fft as sfft
from scipy import ndimage as ndi

W, H = 1024, 646                 # the card's front face
SS = 2                           # everything is painted at twice the size and brought down
WS, HS = W * SS, H * SS
CORNER = 38.0                    # the face's corner radius
SEED = 1209
C0 = 0.40                        # the deposit at which the metal stops showing through (1.0 = a steady pass)
RUN = 1.25                       # how proud a run of liquid paint stands, for its width
RELIEF = 1.0                     # normal-map strength (1 = heights as painted, in pixels)

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'slashed', 'assets', 'wear')

INK, WHITE = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)   # a coat's colour as (ink, white, chrome) shares; all zero would be black


# ───────────────────────────── spreading paint ─────────────────────────────

PAD = 200
NY = sfft.next_fast_len(HS + 2 * PAD, real=True)
NX = sfft.next_fast_len(WS + 2 * PAD, real=True)
_R2 = (np.fft.fftfreq(NY)[:, None] ** 2 + np.fft.rfftfreq(NX)[None, :] ** 2).astype(np.float32)


def spectrum(img):
    big = np.zeros((NY, NX), np.float32)
    big[PAD:PAD + HS, PAD:PAD + WS] = img
    return sfft.rfft2(big, workers=-1)


def spread(F, sigma):
    """A Gaussian blur of any width at the same cost (sigma in painted pixels)."""
    g = np.exp(-2.0 * np.pi ** 2 * sigma ** 2 * _R2).astype(np.float32)
    out = sfft.irfft2(F * g, s=(NY, NX), workers=-1)[PAD:PAD + HS, PAD:PAD + WS]
    return np.maximum(out, 0).astype(np.float32)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def field_noise(rng, sigma):
    """Smooth noise over the whole face, mean 0, spread 1 (sigma in card pixels)."""
    s = sigma * SS
    k = 1
    while s / k > 6:
        k *= 2
    h, w = -(-HS // k) + 2, -(-WS // k) + 2
    n = ndi.gaussian_filter(rng.standard_normal((h, w)).astype(np.float32), s / k, mode='wrap')
    if k > 1:
        n = ndi.zoom(n, k, order=1)
    n = n[:HS, :WS]
    n -= n.mean()
    return (n / (n.std() + 1e-9)).astype(np.float32)


def line_noise(rng, n, corr):
    """Smooth noise along a stroke, spread about 1 (corr in samples)."""
    v = ndi.gaussian_filter1d(rng.standard_normal(n), corr, mode='reflect')
    return v * math.sqrt(2.0 * corr * math.sqrt(math.pi))


# ───────────────────────────── paths for the hand ─────────────────────────────

def resample(p, step=0.5):
    p = np.asarray(p, float)
    d = np.hypot(*np.diff(p, axis=0).T)
    s = np.r_[0.0, np.cumsum(d)]
    t = np.linspace(0.0, s[-1], max(int(s[-1] / step), 2))
    return np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]


def curve(pts, closed=False):
    """A smooth line through the points (Catmull-Rom)."""
    P = np.asarray(pts, float)
    P = np.r_[P[-1:], P, P[:2]] if closed else np.r_[2 * P[:1] - P[1:2], P, 2 * P[-1:] - P[-2:-1]]
    t = np.linspace(0, 1, 24, endpoint=False)[:, None]
    out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1], P[i], P[i + 1], P[i + 2]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(P[-2][None])
    return resample(np.vstack(out))


def corners(pts, r=6.0, closed=False):
    """Straight runs between the points, each corner turned in about r pixels."""
    P = np.asarray(pts, float)
    n, out = len(P), []
    t = np.linspace(0, 1, 9)[:, None]
    for i in range(n):
        if not closed and i in (0, n - 1):
            out.append(P[i][None])
            continue
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        la, lc = np.hypot(*(a - b)), np.hypot(*(c - b))
        p0 = b + (a - b) / la * min(r, la * 0.45)
        p2 = b + (c - b) / lc * min(r, lc * 0.45)
        out.append((1 - t) ** 2 * p0 + 2 * (1 - t) * t * b + t ** 2 * p2)
    if closed:
        out.append(out[0][:1])
    return resample(np.vstack(out))


def turn(p, deg, about):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    q = np.asarray(p, float) - about
    return np.c_[q[:, 0] * c - q[:, 1] * s, q[:, 0] * s + q[:, 1] * c] + about


def _splat(img, x, y, w):
    """Drop weights w at painted-pixel positions (x, y), shared between the four pixels around each."""
    fx, fy = x - 0.5, y - 0.5
    x0, y0 = np.floor(fx).astype(int), np.floor(fy).astype(int)
    ax, ay = fx - x0, fy - y0
    hh, ww = img.shape
    for dy, wy in ((0, 1 - ay), (1, ay)):
        for dx, wx in ((0, 1 - ax), (1, ax)):
            np.add.at(img, (np.clip(y0 + dy, 0, hh - 1), np.clip(x0 + dx, 0, ww - 1)), w * wy * wx)


# ───────────────────────────── one colour from one can ─────────────────────────────

class Coat:
    """
    cap     the cone's width on the card, in pixels (a steady pass comes out about 2.7 x cap wide)
    edge    how many pixels the core takes to go from solid to nothing;  grain: how far, in pixels, its edge is
            roughened droplet by droplet;  ragged: how far it wanders over longer stretches
    fringe  the fine tint hugging the core;  speck: how thick separate droplets fall there;  fall: how fast both thin
    halo    how many caps wide the drifting overspray reaches;  mist: its fine tint;  dust: its separate droplets
    film    the paint's thickness in pixels where a steady pass went
    """

    def __init__(self, rng, cap, colour=INK, edge=1.6, grain=0.7, ragged=0.7, fringe=0.55, speck=0.5, fall=1.2,
                 halo=3.0, mist=0.03, dust=0.05, film=0.65):
        self.rng, self.cap, self.colour = rng, float(cap), colour
        self.edge, self.grain, self.ragged = edge, grain, ragged
        self.fringe, self.speck, self.fall = fringe, speck, fall
        self.halo, self.mist, self.dust, self.film = halo, mist, dust, film
        self.dry = np.zeros((HS, WS), np.float32)     # sprayed deposit, before the cone spreads it
        self.wet = np.zeros((HS, WS), np.float32)     # liquid paint: runs, beads and spat droplets
        self.wets = np.zeros((HS, WS), np.float32)    # ... times how wide that liquid is, for its height

    # sprayed --------------------------------------------------------------
    def line(self, p, flow=1.0, head=0.0, foot=0.0, lead=0.0, tail=0.0, wobble=1.6, waver=0.10, slow=0.6, press=0.0):
        """
        One pass along p. flow: 1 is a steady pass, less is a faster, thinner one (under about 0.45 only a dusting
        lands). head / foot: paint piled where the pass starts / stops (the can held still a moment).
        lead / tail: the pixels over which a pass flicks in / out to nothing. press: how much heavier the hand
        comes down than it goes up. Gives back the path it really took.
        """
        rng = self.rng
        p = resample(p, 0.5)
        n = len(p)
        t = np.gradient(p, axis=0)
        t /= np.hypot(t[:, 0], t[:, 1])[:, None] + 1e-9
        if wobble:
            p = p + np.c_[-t[:, 1], t[:, 0]] * (wobble * line_noise(rng, n, 80))[:, None]
        d = np.r_[0.0, np.hypot(*np.diff(p, axis=0).T)]
        s = np.cumsum(d)
        f = flow * (1.0 + waver * line_noise(rng, n, 110)) * (1.0 + press * t[:, 1])
        th = np.unwrap(np.arctan2(t[:, 1], t[:, 0]))
        k = ndi.gaussian_filter1d(np.abs(np.gradient(th)) / 0.5, self.cap, mode='nearest')
        f *= 1.0 + np.minimum(slow * k * self.cap, 0.5)           # the hand slows round a bend
        if lead:
            f *= np.clip(s / lead, 0, 1) ** 0.8
        if tail:
            f *= np.clip((s[-1] - s) / tail, 0, 1) ** 0.8
        sg = self.cap * SS
        _splat(self.dry, p[:, 0] * SS, p[:, 1] * SS, (np.maximum(f, 0) * d * SS * sg * math.sqrt(2 * math.pi)).astype(np.float32))
        if head:
            self.puff(p[0, 0], p[0, 1], head)
        if foot:
            self.puff(p[-1, 0], p[-1, 1], foot)
        return p

    def puff(self, x, y, amount=1.0):
        """The can held still: a round blot (amount 1 is as deep as a steady pass)."""
        sg = self.cap * SS
        _splat(self.dry, np.array([x * SS]), np.array([y * SS]), np.array([amount * 2 * math.pi * sg * sg], np.float32))

    # liquid ---------------------------------------------------------------
    def _wet(self, x, y, w, sig):
        sg = sig * SS
        m = int(4.5 * sg) + 3
        x0, x1 = max(int(x.min() * SS) - m, 0), min(int(x.max() * SS) + m + 1, WS)
        y0, y1 = max(int(y.min() * SS) - m, 0), min(int(y.max() * SS) + m + 1, HS)
        if x1 <= x0 or y1 <= y0:
            return
        loc = np.zeros((y1 - y0, x1 - x0), np.float32)
        _splat(loc, x * SS - x0, y * SS - y0, w.astype(np.float32))
        loc = ndi.gaussian_filter(loc, sg, mode='constant')
        self.wet[y0:y1, x0:x1] += loc
        self.wets[y0:y1, x0:x1] += loc * sig

    def drop(self, x, y, r, amount=1.0):
        """A droplet of radius r that landed whole."""
        sig = r / 1.354
        sg = sig * SS
        self._wet(np.array([float(x)]), np.array([float(y)]), np.array([amount * 2 * math.pi * sg * sg]), sig)

    def run(self, x, y, length, r=4.5, lean=0.0, bead=1.0):
        """Paint running down from (x, y): a neck of about radius r, thinning as it goes, to a round bead."""
        rng = self.rng
        sig = r / 1.25
        n = max(int(length / 0.5), 6)
        t = np.linspace(0, 1, n)
        yy = y + length * t
        xx = x + lean * length * t + 0.9 * line_noise(rng, n, 60) * t
        f = (1.18 - 0.42 * smoothstep(0.0, 0.55, t)) * (1.0 + 0.05 * line_noise(rng, n, 50))
        f *= smoothstep(0.0, 4.5 * r, length * t)                 # it gathers before it runs: no step where it starts
        d = np.r_[0.0, np.hypot(np.diff(xx), np.diff(yy))]
        sg = sig * SS
        self._wet(xx, yy, f * d * SS * sg * math.sqrt(2 * math.pi), sig)
        self.drop(xx[-1], yy[-1] - 0.15 * r, r * 1.354 / 1.25 * 1.08, 0.95 * bead)
        return xx[-1], yy[-1]

    def stroke_wet(self, p, r, flow=1.0, lead=0.0, tail=0.0):
        """A crisp, unsprayed line of radius about r (a highlight laid on wet paint)."""
        p = resample(p, 0.5)
        d = np.r_[0.0, np.hypot(*np.diff(p, axis=0).T)]
        s = np.cumsum(d)
        f = np.full(len(p), float(flow))
        if lead:
            f *= np.clip(s / lead, 0, 1) ** 0.8
        if tail:
            f *= np.clip((s[-1] - s) / tail, 0, 1) ** 0.8
        sig = r / 1.25
        self._wet(p[:, 0], p[:, 1], f * d * SS * sig * SS * math.sqrt(2 * math.pi), sig)

    # what it leaves on the card ---------------------------------------------
    def _specks(self, P):
        rng = self.rng
        n = int(0.62 * W * H)
        x, y, u = rng.random(n) * WS, rng.random(n) * HS, rng.random(n)
        size = rng.choice(4, n, p=(0.50, 0.30, 0.15, 0.05))
        amp = rng.uniform(0.6, 1.7, n).astype(np.float32)
        keep = u < P[y.astype(int), x.astype(int)]
        out = np.zeros((HS, WS), np.float32)
        for k, r in enumerate((0.42, 0.66, 0.98, 1.45)):          # droplet radii, card pixels
            m = keep & (size == k)
            img = np.zeros((HS, WS), np.float32)
            _splat(img, x[m], y[m], amp[m])
            sg = r * SS * 0.62
            g = ndi.gaussian_filter(img, sg) * (2 * math.pi * sg * sg * 1.7)
            out = 1.0 - (1.0 - out) * (1.0 - np.clip(g, 0, 1))
        return out

    def render(self, env):
        """→ (how much it covers, how thick it lies), both at painted size."""
        F = spectrum(self.dry)
        sg = self.cap * SS
        Ds = spread(F, sg)                                         # the cone itself: 1.0 along a steady pass
        Dt = Ds + self.wet
        share = self.wet / (Dt + 1e-6)                             # how much of what is here is liquid
        dry = 1.0 - share
        # near a pass's edge the deposit falls by a factor e every (width / 1.354) pixels: that turns pixels into deposit
        k = 1.354 / self.cap
        rough = 1.0 + k * dry * (self.ragged * (env['low'] + 0.4 * env['mid']) + self.grain * env['fine'])
        width = (Ds * self.cap + self.wets) / (Dt + 1e-6)          # the cone's width, or the run's, whichever is here
        half = 0.677 * (self.edge * dry + 0.9 * share) / np.maximum(width, 0.5)
        core = smoothstep(C0 * np.exp(-half), C0 * np.exp(half), Dt * rough)
        deep = 1.0 - np.exp(-1.1 * np.maximum(Ds / C0 - 1.0, 0))     # more paint, thicker film, to a limit
        cover = core * (1.0 - 0.12 * dry * (1.0 - deep))            # the thinnest film lets a little metal through
        near = np.clip(Ds / C0, 0, 1)                               # just outside the core
        far = 0.0                                                   # the overspray that drifts: 1.0 along a steady pass
        if self.mist or self.dust:
            far = np.clip(self.halo * spread(F, sg * self.halo), 0, 1.5)
            far = np.where(far > 0.02, far, 0)
        P = self.speck * near ** self.fall + self.dust * far ** 1.5
        dots = self._specks(P.astype(np.float32)) if (self.speck or self.dust) else 0.0
        cover = 1.0 - (1.0 - cover) * (1.0 - dots)
        tint = (self.fringe * near ** (self.fall + 0.6) + self.mist * far ** 2) * np.clip(1.0 + 0.6 * env['fine'], 0.1, 2.2)
        cover = 1.0 - (1.0 - cover) * (1.0 - np.clip(tint, 0, 1))
        lie = ndi.gaussian_filter(core, 1.0 * SS)                   # the film's own edge is rounder than its colour's
        height = lie * dry * self.film * (0.45 + 0.55 * deep)
        height += dots * (1.0 - core) * self.film * 0.12
        sig = self.wets / (self.wet + 1e-6)
        height += RUN * sig * np.maximum(Dt - C0, 0) * share
        return cover.astype(np.float32), height.astype(np.float32)


# ───────────────────────────── from coats to the two pictures ─────────────────────────────

def face_mask():
    """1 on the face, falling to 0 a few pixels inside its rounded edge, so nothing reaches the rim."""
    y, x = np.mgrid[0:HS, 0:WS].astype(np.float32)
    x, y = (x + 0.5) / SS, (y + 0.5) / SS
    qx, qy = np.abs(x - W / 2) - (W / 2 - CORNER), np.abs(y - H / 2) - (H / 2 - CORNER)
    d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - CORNER
    return smoothstep(5.0, 30.0, -d)


def down(a):
    return a.reshape(H, SS, W, SS).mean(axis=(1, 3))


def finish(coats, rng):
    env = {'fine': field_noise(rng, 0.6), 'mid': field_noise(rng, 3.0), 'low': field_noise(rng, 22.0)}
    shares = np.zeros((3, HS, WS), np.float32)                      # ink, white, chrome: premultiplied
    A = np.zeros((HS, WS), np.float32)
    Ht = np.zeros((HS, WS), np.float32)
    for c in coats:
        a, h = c.render(env)
        for i in range(3):
            shares[i] = shares[i] * (1 - a) + c.colour[i] * a
        A = A + a - A * a
        Ht += h
    m = face_mask()
    A *= m
    Ht *= m
    shares *= m

    a1 = down(A)
    a8 = np.clip(np.rint(a1 * 255), 0, 255).astype(np.uint8)
    a8[a8 < 3] = 0                                                  # a trace nobody could see: leave the metal bare
    rgb = np.stack([down(shares[i]) for i in range(3)], -1) / np.maximum(a1, 1e-5)[..., None]
    rgb8 = np.clip(np.rint(rgb * 255), 0, 255).astype(np.int32)
    rgb8[..., 0] = np.minimum(rgb8[..., 0], 255 - rgb8[..., 1] - rgb8[..., 2])   # the three shares never pass 255
    rgb8 = rgb8.astype(np.uint8)
    bare = a8 == 0
    if bare.all():
        rgb8[:] = (255, 0, 0)
    else:                                                           # bare metal borrows its nearest paint's shares,
        iy, ix = ndi.distance_transform_edt(bare, return_distances=False, return_indices=True)
        rgb8 = rgb8[iy, ix]                                         # so a filtered edge never fades toward black
    rgba = np.dstack([rgb8, a8])

    h1 = ndi.gaussian_filter(down(Ht), 0.6)
    gy, gx = np.gradient(h1)
    nx, ny = -gx * RELIEF, gy * RELIEF                              # +Y is up the card, rows run down it
    steep = np.hypot(nx, ny)
    lim = np.where(steep > 1.5, 1.5 / np.maximum(steep, 1e-6), 1.0)
    nx, ny = nx * lim, ny * lim
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    nrm = np.stack([nx * inv, ny * inv, inv], -1)
    n8 = np.clip(np.rint(nrm * 127.0 + 128.0), 0, 255).astype(np.uint8)
    n8[bare] = (128, 128, 255)
    return rgba, n8


# ───────────────────────────── small things many designs use ─────────────────────────────

def arrowhead(coat, tip, heading, size=40.0, open_=0.56, flow=1.0, **kw):
    """A V at tip, pointing along heading (radians, y down), drawn barb, tip, barb in one go."""
    tip = np.asarray(tip, float)
    e = [tip + size * np.array([math.cos(heading + math.pi + s * open_), math.sin(heading + math.pi + s * open_)]) for s in (-1, 1)]
    coat.line(corners([e[0], tip, e[1]], r=3), flow=flow, lead=size * 0.35, tail=size * 0.45, **kw)


def spike(coat, a, b, flow=1.0, **kw):
    """A quick dash, thick in the middle and flicked at both ends."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = float(np.hypot(*(b - a)))
    coat.line([a, b], flow=flow, lead=L * 0.5, tail=L * 0.5, **kw)


def sparkle(coat, x, y, r, flow=1.15, lean=0.0, heart=0.35):
    """A four-pointed glint: a long dash crossed by a shorter one, a little more paint where they meet."""
    c, s = math.cos(lean), math.sin(lean)
    for ux, uy, k in ((s, -c, 1.0), (c, s, 0.72)):
        spike(coat, (x - ux * r * k, y - uy * r * k), (x + ux * r * k, y + uy * r * k), flow=flow, wobble=0.4)
    if heart:
        coat.puff(x, y, heart)


def star(coat, x, y, r, flow=1.0, spin=0.0):
    """A five-pointed star in one line, the way it is drawn without lifting the hand."""
    pts = [(x + r * math.sin(spin + k * 4 * math.pi / 5), y - r * math.cos(spin + k * 4 * math.pi / 5)) for k in range(6)]
    coat.line(corners(pts, r=2.5), flow=flow, wobble=0.8, head=0.25)


def spatter(coat, rng, x, y, n, reach, rmin=1.2, rmax=6.0, heading=None, fan=math.pi):
    """n droplets thrown from (x, y): most land near and small, a few far and fat."""
    for _ in range(n):
        a = rng.uniform(0, 2 * math.pi) if heading is None else heading + rng.normal(0, fan / 2.5)
        d = reach * (0.25 + rng.exponential(0.55))
        r = rmin + (rmax - rmin) * rng.random() ** 3.2
        coat.drop(x + d * math.cos(a), y + d * math.sin(a), r, rng.uniform(0.9, 1.15))


# ───────────────────────────── the five designs ─────────────────────────────

def skinny(rng, cap, colour=INK, **kw):
    """A thin cap held close: a tight line, a narrow fringe, a light dusting."""
    return Coat(rng, cap, colour, **{**dict(edge=1.6, grain=0.7, ragged=0.6), **kw})


def d_tag(rng):
    """A fast handstyle signature: loops and one sharp point, an underline flicked out into an arrow, a star."""
    ink = skinny(rng, 8.3)
    base, slant = 404.0, 0.34
    # (height, pitch, half-width of its loop): a loop when the half-width is more than pitch / 2π, a sharp point at it
    letters = [(250, 122, 52), (118, 86, 35), (168, 80, 80 / (2 * math.pi)), (218, 120, 48)]
    pts, x = [], 342.0
    for i, (h, pitch, a) in enumerate(letters):
        for t in np.linspace(-1.0 if i == 0 else 0.0, 2 * math.pi, 64, endpoint=False):
            yy = base - h * (1 - math.cos(t)) / 2
            pts.append((x + pitch * t / (2 * math.pi) + a * math.sin(t) + slant * (base - yy), yy))
        x += pitch
    for t in np.linspace(0, 1.25, 16):                              # and out, up and away to the right
        yy = base - 250 * (1 - math.cos(t)) / 2
        pts.append((x + 150 * t / (2 * math.pi) + 62 * math.sin(t) + slant * (base - yy), yy))
    about = np.array([610.0, 330.0])
    p = ink.line(turn(resample(pts), -4.0, about), flow=1.0, head=0.55, tail=95, wobble=1.4, press=0.13)
    # the underline: struck left to right under the lot, ending in an arrow
    q = ink.line(curve([(330, 486), (480, 494), (660, 478), (810, 452), (930, 420)]), flow=1.02, head=0.7, tail=10, wobble=1.2)
    h = math.atan2(q[-1, 1] - q[-60, 1], q[-1, 0] - q[-60, 0])
    arrowhead(ink, q[-1] + 6 * np.array([math.cos(h), math.sin(h)]), h, size=58, open_=0.62, wobble=0.5)
    fine = skinny(rng, 4.4, film=0.5)
    star(fine, 908, 158, 40, spin=0.2)
    # where the hand paused
    ink.run(p[0, 0] + 1, p[0, 1] - 6, 70, r=4.2)
    ink.run(q[0, 0] - 1, q[0, 1] - 6, 58, r=4.6, lean=0.02)
    i = int(np.argmax(p[:, 1] * (np.abs(p[:, 0] - 500) < 60)))     # the bottom of the first loop
    ink.puff(p[i, 0], p[i, 1], 0.3)
    ink.run(p[i, 0] + 2, p[i, 1] - 6, 44, r=3.6)
    return [ink, fine]


def d_drip(rng):
    """A fat pass across the upper middle, there and back, and the paint it could not hold running down."""
    ink = Coat(rng, cap=27.0, edge=3.0, grain=1.1, ragged=2.2, fringe=0.6, speck=0.7, fall=2.4, halo=2.3, mist=0.16, dust=0.10, film=1.2)
    top = curve([(292, 196), (430, 180), (600, 192), (770, 176), (930, 188)])
    ink.line(top, flow=1.0, head=0.45, foot=0.25, wobble=3.0, waver=0.07)
    ink.line(curve([(912, 208), (740, 198), (560, 212), (400, 198), (318, 214)]), flow=0.8, tail=70, wobble=3.0, waver=0.07)
    glint = Coat(rng, cap=1.0, colour=WHITE, fringe=0, speck=0, mist=0, dust=0, film=0)
    # (x, length, neck radius): a few long ones, a few that barely started
    runs = [(322, 96, 6.0), (368, 262, 8.2), (411, 58, 5.0), (452, 172, 7.0), (507, 318, 9.2), (548, 86, 5.4),
            (596, 208, 7.6), (641, 44, 4.6), (688, 286, 8.6), (737, 132, 6.4), (781, 70, 5.0), (829, 232, 8.0),
            (874, 112, 6.2), (912, 52, 4.8)]
    for k, (x, L, r) in enumerate(runs):
        x += rng.uniform(-7, 7)
        up = rng.uniform(-10, 12)                                   # each gathers at its own height in the band
        y = float(np.interp(x, top[:, 0], top[:, 1])) + up
        ex, ey = ink.run(x, y, L + 50 - up, r=r, lean=rng.uniform(-0.012, 0.012), bead=1.0 + 0.15 * (r > 7))
        ink.puff(x, y + 26 - up, 0.10 + 0.02 * r)                  # the sag in the band above each run
        if r > 6.1:                                                 # a glint on the fat wet ones
            g = max(1.7, 0.26 * r)
            glint.stroke_wet([(ex - 0.34 * r, ey - 4.4 * r), (ex - 0.40 * r, ey - 1.5 * r)], r=g, lead=7, tail=5)
            glint.drop(ex - 0.42 * r, ey - 0.05 * r, g * 1.25)
    return [ink, glint]


def d_slash(rng):
    """The site's own mark: one fat diagonal, lower left to upper right, haloed, spattered, a white streak inside."""
    ink = Coat(rng, cap=32.0, edge=3.0, grain=1.2, ragged=1.3, fringe=0.6, speck=0.8, fall=2.4, halo=2.4, mist=0.46, dust=0.22, film=1.25)
    a, b = np.array([420.0, 516.0]), np.array([742.0, 94.0])
    ink.line(curve([a, a * 0.5 + b * 0.5 + (-6, -4), b]), flow=1.08, head=0.34, foot=0.26, wobble=1.6, waver=0.03)
    u = (b - a) / np.hypot(*(b - a))
    nrm = np.array([u[1], -u[0]])                                    # toward the upper left
    white = skinny(rng, 6.4, WHITE, edge=1.8, grain=0.8, film=0.45)
    s0, s1 = a + (b - a) * 0.16 + nrm * 12, a + (b - a) * 0.84 + nrm * 14
    white.line(curve([s0, (s0 + s1) / 2 + nrm * 3 + (-8, -5), s1]), flow=0.98, lead=40, tail=120, wobble=1.6)
    white.line([a + (b - a) * 0.045 + nrm * 11, a + (b - a) * 0.10 + nrm * 11.5], flow=0.9, lead=10, tail=14, wobble=0.5)
    # runs off the low edge of the stroke, and off the blot where it began
    for f, L, r in ((0.0, 34, 6.6), (0.30, 88, 7.6), (0.55, 52, 5.6)):
        o = a + (b - a) * f - nrm * 31 if f else a + (-8.0, 26.0)
        ink.run(o[0], o[1], L + 26, r=r)
    # spat droplets: thrown back from the start, flung on from the end, and a scatter down both sides
    spatter(ink, rng, a[0], a[1], 30, 92, 1.4, 7.5, heading=math.atan2(-u[1], -u[0]), fan=2.4)
    spatter(ink, rng, b[0], b[1], 28, 88, 1.3, 6.5, heading=math.atan2(u[1], u[0]), fan=1.7)
    for _ in range(46):
        f, side = rng.uniform(0.05, 0.95), rng.choice((-1, 1))
        o = a + (b - a) * f + nrm * side * (62 + rng.exponential(55))
        ink.drop(o[0], o[1], 1.3 + 6.0 * rng.random() ** 3.5)
    spatter(white, rng, s0[0], s0[1], 7, 60, 1.2, 3.2)
    return [ink, white]


def d_king(rng):
    """The crown: three points in one wobbly outline, a band, a little hatching, and sparkle around it."""
    ink = skinny(rng, 8.8, film=0.7)
    crown = [(432, 452), (386, 238), (508, 344), (626, 168), (744, 344), (866, 238), (822, 452)]
    p = ink.line(corners(crown + [(404, 455)], r=7), flow=1.02, head=0.5, tail=30, wobble=3.2, waver=0.12)
    ink.line(curve([(436, 402), (560, 410), (700, 402), (820, 406)]), flow=0.9, lead=18, tail=40, wobble=2.4)
    for (x, y) in (crown[1], crown[3], crown[5]):                   # a jewel on each point
        ink.puff(x + rng.uniform(-2, 2), y - 6, 1.25)
    thin = skinny(rng, 5.4, film=0.5)
    for k, x in enumerate((470, 524, 578, 632, 686, 740)):           # hatching, quick and uneven
        y1 = 388 + rng.uniform(-6, 6)
        y0 = 318 - (26 if k in (2, 3) else 0) + rng.uniform(-10, 10) + (36 if k in (0, 5) else 0)
        spike(thin, (x + 26, y0), (x - 8, y1), flow=1.0, wobble=1.0)
    ink.run(crown[3][0] + 2, crown[3][1] - 6, 78, r=4.4)
    ink.run(p[0, 0] + 3, p[0, 1] - 6, 62, r=4.8)
    white = skinny(rng, 4.8, WHITE, film=0.5)
    sparkle(white, 334, 196, 34)
    sparkle(white, 930, 150, 40, lean=0.12)
    sparkle(white, 915, 398, 24, lean=-0.1)
    sparkle(thin, 742, 184, 33, flow=1.0, lean=0.15, heart=0.1)
    sparkle(thin, 506, 194, 27, flow=1.0, lean=-0.2, heart=0.1)
    sparkle(thin, 342, 366, 29, flow=1.0, lean=-0.12, heart=0.1)
    for (x, y, r) in ((296, 300, 5.5), (888, 300, 5.0), (962, 260, 3.6), (700, 110, 4.4), (548, 112, 3.4)):
        thin.puff(x, y, 0.55 + 0.1 * r)
    return [ink, thin, white]


def d_burst(rng):
    """A comic starburst: a spiky outline, spray lines flying out of it, dots, two small arrows, white accents."""
    ink = skinny(rng, 7.6, film=0.7)
    thin = skinny(rng, 5.0, film=0.5)
    white = skinny(rng, 5.2, WHITE, film=0.5)
    cx, cy, n = 610.0, 318.0, 10
    rx, ry = 200.0, 152.0
    at = lambda a, d: (cx + rx * d * math.cos(a), cy + ry * d * math.sin(a))
    pts, tips, dips = [], [], []
    for k in range(n):
        a0 = -math.pi / 2 + 2 * math.pi * (k + rng.uniform(-0.12, 0.12)) / n
        a1 = -math.pi / 2 + 2 * math.pi * (k + 0.5 + rng.uniform(-0.08, 0.08)) / n
        out, inn = rng.uniform(0.88, 1.08), rng.uniform(0.55, 0.62)
        pts += [at(a0, out), at(a1, inn)]
        tips.append((a0, out))
        dips.append(a1)
    ink.line(corners(pts + [pts[0], pts[1]], r=4), flow=1.0, head=0.45, tail=26, wobble=1.8, waver=0.12)
    for k, a in enumerate(dips):                                    # spray lines, flung out between the spikes
        r0, r1 = rng.uniform(0.98, 1.05), rng.uniform(1.30, 1.50)
        L = math.hypot(*(np.subtract(at(a, r1), at(a, r0))))
        (white if k % 3 == 1 else thin).line([at(a, r0), at(a, r1)], flow=1.12, lead=L * 0.22, tail=L * 0.7, wobble=0.5)
    for k, (a0, out) in enumerate(tips):                            # a dot off most spikes
        if k % 5 != 3:
            (white if k % 3 == 0 else thin).puff(*at(a0, out + 0.20), 0.95)
    sparkle(white, cx - 6, cy - 2, 62, flow=1.2, lean=0.1)           # the flash in the middle
    for (x, y, r) in ((cx - 78, cy + 26, 1.1), (cx + 74, cy - 34, 0.95), (cx + 46, cy + 52, 0.7)):
        thin.puff(x, y, r)                                          # dots dabbed inside
    for (x, y, hd) in ((846, 136, -0.62), (372, 500, math.pi - 0.5)):   # two small arrows, pointing away
        e = (x + 62 * math.cos(hd), y + 62 * math.sin(hd))
        q = thin.line(curve([(x, y), ((x + e[0]) / 2 + 5, (y + e[1]) / 2 - 5), e]), flow=1.1, head=0.3, tail=6, wobble=0.5)
        arrowhead(thin, q[-1] + 3 * np.array([math.cos(hd), math.sin(hd)]), hd, size=32, open_=0.62, flow=1.1, wobble=0.3)
    return [ink, thin, white]


DESIGNS = {'tag': d_tag, 'drip': d_drip, 'slash': d_slash, 'king': d_king, 'burst': d_burst}


def main(argv):
    out, ids = OUT, []
    it = iter(argv)
    for a in it:
        if a == '--out':
            out = next(it)
        elif a in DESIGNS:
            ids.append(a)
        else:
            sys.exit(f'unknown design {a!r}: one of {", ".join(DESIGNS)}')
    os.makedirs(out, exist_ok=True)
    for k, (name, make) in enumerate(DESIGNS.items()):
        if ids and name not in ids:
            continue
        rng = np.random.default_rng(SEED + 101 * k)                # each design its own stream, whichever are asked for
        rgba, nrm = finish(make(rng), rng)
        for img, path in ((Image.fromarray(rgba), f'paint-{name}.png'), (Image.fromarray(nrm), f'paint-{name}-n.png')):
            path = os.path.join(out, path)
            img.save(path, optimize=True)
            print(f'{os.path.relpath(path, ROOT) if path.startswith(ROOT) else path}  {os.path.getsize(path) / 1024:.0f} KB')


if __name__ == '__main__':
    main(sys.argv[1:])
