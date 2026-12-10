#!/usr/bin/env python3
"""Make the sounds of Wrapped: every file in slashed/assets/sfx/ and slashed/assets/music/.

    python3 tools/sfx.py fetch            # download the recordings the recipes are cut from (CC0; about 60 MB, kept in exports/sfx-src/)
    python3 tools/sfx.py build            # make every sound, write the index and SOURCES.md, print the measurements
    python3 tools/sfx.py build tap hit    # only these
    python3 tools/sfx.py list             # what there is, and what each one is for
    python3 tools/sfx.py layer blade 4    # four text-to-sound takes of a brief (slashed/api/sfx.py), through the deployed site, into exports/sfx-lab/

One palette, in D: three materials and the air between them.

    felt    a Knight upright piano played as quietly as it goes, and a soft beater on a bass drum
    wood    one small woodblock, a marimba, a slit drum
    metal   a vibraphone, struck with soft mallets and bowed, and one note of a glockenspiel
    air     shaped noise for things that pass, an ocean drum for sand, a playing card and a page of paper for themselves

Every sound is cut from a recording of a real thing (all of it CC0: slashed/assets/sfx/SOURCES.md says which), tuned
to D or A, trimmed to start on its attack, given a short tail, kept soft above 4 kHz, and brought to one loudness.
Nothing here is generated from a prompt. The recipes are below, one function a sound, in the order a visit hears them.

What the family shares, so that it reads as one thing:
    key        D. Notes are D and A (and the E between), never a third: they sit over every chord the bed plays
    attack     never a step: a millisecond of fade at the least, and the softest dynamic the instrument was sampled at
    length     a control is under a fifth of a second, a figure under a second and a half; only wind, rails and music go on
    loudness   one figure for every one-shot (LOUD, the loudest 50 ms, A-weighted); the app then sets each cue's level
    top        a gentle low-pass on everything; nothing ships with more than a sliver of its energy above 4 kHz

No dependencies: Python's standard library and macOS's afconvert. The tools are in tools/sfx_lab.py.
"""
import concurrent.futures as cf
import json
import math
import os
import random
import sys
import time
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sfx_lab as L  # noqa: E402
from sfx_lab import (SR, bandpass, bell, cut, decay, drive, fade, gain, highpass, lowpass, master, mix, noise, pad, peak,  # noqa: E402
                     periodic, resample, reverse, shape, shelf, st, sweep, trim, wrapped)

HERE = L.HERE
SRC = os.path.join(HERE, "exports", "sfx-src")
SITE = "https://slashed.inchipala.com"

LOUD = -25.0        # every one-shot: its loudest twentieth of a second, A-weighted, dB below full scale
CEIL = -6.0         # and no peak above this (a low thud reaches it long before it sounds loud: then it stays quieter)
BED = -30.0         # things that go on: their A-weighted average
D2, A2, D3, A3, D4, A4, D5, A5, D6, A6 = (L.hz(m) for m in (38, 45, 50, 57, 62, 69, 74, 81, 86, 93))

# ---------------------------------------------------------------- the recordings

VCSL = "https://raw.githubusercontent.com/sgossner/VCSL/master/"
V = "Versilian Community Sample Library (Versilian Studios), CC0 1.0"
# local name: (where it is from, who made it and under what terms)
SOURCES = {
    "Player_vl1_rr1_A3.wav": (VCSL + "Chordophones/Zithers/Upright Piano, Knight/Sustains/Player_vl1_rr1_A3.wav", V + "; piano sampled by Simon Dalzell"),
    "Player_vl1_rr1_Ds4.wav": (VCSL + "Chordophones/Zithers/Upright Piano, Knight/Sustains/Player_vl1_rr1_D#4.wav", V + "; piano sampled by Simon Dalzell"),
    "Player_vl1_rr1_F4.wav": (VCSL + "Chordophones/Zithers/Upright Piano, Knight/Sustains/Player_vl1_rr1_F4.wav", V + "; piano sampled by Simon Dalzell"),
    "Player_vl1_rr1_A4.wav": (VCSL + "Chordophones/Zithers/Upright Piano, Knight/Sustains/Player_vl1_rr1_A4.wav", V + "; piano sampled by Simon Dalzell"),
    "Player_vl1_rr1_Cs1.wav": (VCSL + "Chordophones/Zithers/Upright Piano, Knight/Sustains/Player_vl1_rr1_C#1.wav", V + "; piano sampled by Simon Dalzell"),
    "Player_vl1_rr1_Cs2.wav": (VCSL + "Chordophones/Zithers/Upright Piano, Knight/Sustains/Player_vl1_rr1_C#2.wav", V + "; piano sampled by Simon Dalzell"),
    "Player_vl1_rr1_A1.wav": (VCSL + "Chordophones/Zithers/Upright Piano, Knight/Sustains/Player_vl1_rr1_A1.wav", V + "; piano sampled by Simon Dalzell"),
    "Vibes_soft_B3_v2_rr1_Main.wav": (VCSL + "Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/Vibes_soft_B3_v2_rr1_Main.wav", V),
    "Vibes_soft_D4_v2_rr1_Main.wav": (VCSL + "Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/Vibes_soft_D4_v2_rr1_Main.wav", V),
    "Vibes_soft_A4_v2_rr1_Main.wav": (VCSL + "Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/Vibes_soft_A4_v2_rr1_Main.wav", V),
    "Vibes_soft_E5_v2_rr1_Main.wav": (VCSL + "Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/Vibes_soft_E5_v2_rr1_Main.wav", V),
    "Vibes_soft_A4_v1_rr1_Main.wav": (VCSL + "Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/Vibes_soft_A4_v1_rr1_Main.wav", V),
    "Vibes_bowed_A4_rr1_Main.wav": (VCSL + "Idiophones/Struck Idiophones/Vibraphone/Bowed/Vibes_bowed_A4_rr1_Main.wav", V),
    "Vibes_bowed_D4_rr1_Main.wav": (VCSL + "Idiophones/Struck Idiophones/Vibraphone/Bowed/Vibes_bowed_D4_rr1_Main.wav", V),
    "glock_soft_G5_01.wav": (VCSL + "Idiophones/Struck Idiophones/Glockenspiel/glock_soft_G5_01.wav", V),
    "wood_click_pp_rr1.wav": (VCSL + "Idiophones/Struck Idiophones/Woodblock/wood_click_pp_rr1.wav", V),
    "wood_click_pp_rr2.wav": (VCSL + "Idiophones/Struck Idiophones/Woodblock/wood_click_pp_rr2.wav", V),
    "wood_click_pp_rr3.wav": (VCSL + "Idiophones/Struck Idiophones/Woodblock/wood_click_pp_rr3.wav", V),
    "wood_click_mp.wav": (VCSL + "Idiophones/Struck Idiophones/Woodblock/wood_click_mp.wav", V),
    "LogDrumHi_MedM_v1_rr1_Sum.wav": (VCSL + "Idiophones/Struck Idiophones/Slit Drum/LogDrumHi_MedM_v1_rr1_Sum.wav", V),
    "Marimba_hit_Outrigger_F3_soft_01.wav": (VCSL + "Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_F3_soft_01.wav", V),
    "HDrumL_HitMuted_v2_rr1_Sum.wav": (VCSL + "Membranophones/Struck Membranophones/Frame Drum/HDrumL_HitMuted_v2_rr1_Sum.wav", V),
    "BDrumNew_hit_v2_rr1_Sum.wav": (VCSL + "Membranophones/Struck Membranophones/Bass Drum 1/BDrumNew_hit_v2_rr1_Sum.wav", V),
    "BDrumNew_hit_v3_rr1_Sum.wav": (VCSL + "Membranophones/Struck Membranophones/Bass Drum 1/BDrumNew_hit_v3_rr1_Sum.wav", V),
    "OceanDrum_Sus_2_Mid.wav": (VCSL + "Membranophones/Other Membranophones/Ocean Drum/OceanDrum_Sus_2_Mid.wav", V),
    "841390_card-flick.mp3": ("https://cdn.freesound.org/previews/841/841390_18322929-hq.mp3", 'PhenixTheCat on Freesound, "Flicking a playing card" (https://freesound.org/people/PhenixTheCat/sounds/841390/), CC0 1.0'),
    "828802_page-flip.mp3": ("https://cdn.freesound.org/previews/828/828802_16800499-hq.mp3", 'OnlyOz on Freesound, "Paper Page Flip" (https://freesound.org/people/OnlyOz/sounds/828802/), CC0 1.0'),
}

_cache = {}


def src(name, chan="L"):
    """A recording from exports/sfx-src/, one channel of it."""
    k = (name, chan)
    if k not in _cache:
        path = os.path.join(SRC, name)
        if not os.path.exists(path):
            raise SystemExit(f"{name} is not in exports/sfx-src/: python3 tools/sfx.py fetch")
        _cache[k] = L.read(path, chan)
    return _cache[k]


def note(name, chan, was, to, floor=-42.0):
    """A recorded note from its attack on, played a little faster or slower so that it is exactly `to` Hz."""
    x = trim(src(name, chan), floor)
    return x if abs(to / was - 1) < 2e-4 else resample(x, to / was)


def unit(x):
    return gain(x, 1.0 / (peak(x) or 1.0))


# Measured once (tools/sfx_lab.py probe, and the peaks of a long spectrum): what each recording really sounds at.
# The library writes its octaves one lower than the usual convention, so its "A3" is the A at 440.
PIANO = {"A3": 440.2, "Ds4": 622.9, "F4": 700.1, "A4": 882.95, "Cs1": 69.4, "Cs2": 138.7, "A1": 109.12}
BOWED_D, BOWED_A = 586.99, 879.70
BLOCK = 1372.0      # the woodblock's own note, near enough (it rings between 1320 and 1420 Hz)


def piano(key, to, chan="L"):
    return note(f"Player_vl1_rr1_{key}.wav", chan, PIANO[key], to)


def block(rr, to, length, tau, top, body=0.0):
    """The woodblock, struck as softly as it was sampled, moved to ring at `to` Hz and stopped short."""
    x = trim(src(f"wood_click_{rr}.wav", "L"))
    x = resample(x, to / BLOCK)
    x = lowpass(highpass(x, 240), top)
    x = decay(cut(x, 0, length), tau, 0.003)
    if body:                                                    # a little of the slit drum under it, for warmth
        d = resample(trim(src("LogDrumHi_MedM_v1_rr1_Sum.wav", "mix")), D4 / 156.3)
        d = decay(cut(lowpass(d, 1200), 0, length), tau * 1.3, 0.003)
        x = mix([(unit(x), 0, 1.0), (unit(d), 0, body)])
    return fade(x, 0.0008, min(0.03, length / 3))


def bar(name, chan, was, to, length, tau, top=5200):
    """One vibraphone note: soft mallets, the motor off. Shortened, and its top taken down a little."""
    x = note(name, chan, was, to)
    x = lowpass(decay(cut(x, 0, length), tau, 0.05), top)
    return fade(x, 0.0015, min(0.25, length / 3))


VIBES = {
    "A4": ("Vibes_soft_B3_v2_rr1_Main.wav", "R", 493.88, A4),
    "D5": ("Vibes_soft_D4_v2_rr1_Main.wav", "R", 587.33, D5),
    "A5": ("Vibes_soft_A4_v2_rr1_Main.wav", "L", 880.0, A5),
    "D6": ("Vibes_soft_E5_v2_rr1_Main.wav", "L", 1318.51, D6),
}


def vibe(n, length, tau, top=5200):
    name, chan, was, to = VIBES[n]
    return unit(bar(name, chan, was, to, length, tau, top))


def air(seconds, f, q, env, seed, pink=True, top=5200):
    """Shaped noise: a band that moves (`f(p)`, p from 0 to 1) under an envelope of (seconds, level) points."""
    x = sweep(noise(seconds, seed, pink), f, q)
    return lowpass(shape(x, env), top)


# ---------------------------------------------------------------- the opening

def tick():
    return block("pp_rr1", A6, 0.075, 0.016, 6500)


def tock():
    return block("pp_rr3", D6, 0.09, 0.022, 5000, body=0.25)


def blade():
    # A stroke of air that rises as it passes, and a glint of steel a moment in: the glockenspiel's G moved up to A.
    stroke = air(0.34, lambda p: 1300 * (2.9 ** min(1.0, p * 1.9)), 1.6, [(0, 0), (0.085, 1), (0.16, 0.28), (0.34, 0)], seed=11, pink=True, top=4600)
    hiss = air(0.2, lambda p: 2600, 0.8, [(0, 0), (0.06, 1), (0.2, 0)], seed=12, pink=True, top=4800)
    g = note("glock_soft_G5_01.wav", "L", 1578.9, A6)
    g = fade(decay(cut(lowpass(g, 4200), 0, 0.7), 0.16, 0.01), 0.002, 0.2)
    return mix([(unit(stroke), 0, 1.0), (unit(hiss), 0.01, 0.18), (unit(g), 0.075, 0.2)])


def thud(soft, seconds, tau):
    """A soft beater on a bass drum, with a muted frame drum over it so there is something above 150 Hz to hear."""
    bd = trim(src(f"BDrumNew_hit_{'v2' if soft else 'v3'}_rr1_Sum.wav", "mix"), -40)
    fr = trim(src("HDrumL_HitMuted_v2_rr1_Sum.wav", "mix"), -40)
    bd = lowpass(resample(bd, D2 / 85.95), 700)                             # its skin sounds an F: down to D
    fr = lowpass(highpass(resample(fr, D3 / 141.1), 110), 1100)             # its upper note brought to the D above
    x = mix([(unit(bd), 0, 0.8), (unit(fr), 0, 0.7)])
    return decay(cut(x, 0, seconds), tau, 0.12)


def hit():
    # The pack lets go: the drum, and the piano's two low Ds struck with it, very quietly. No brass, no boom.
    low = lowpass(piano("Cs1", D2, "R"), 1800)
    mid = lowpass(piano("Cs2", D3, "L"), 2400)
    x = mix([(unit(thud(False, 2.0, 0.5)), 0, 0.9), (unit(cut(low, 0, 2.0)), 0.006, 0.55), (unit(cut(mid, 0, 2.0)), 0.006, 0.7)])
    x = drive(gain(unit(x), 0.9), 1.5)
    return fade(decay(x, 0.75, 0.3), 0.002, 0.5)


def named():
    # The card turns and the name is on it: A, then the D above. The two notes everything else is derived from.
    return mix([(vibe("A4", 1.1, 0.34), 0, 0.8), (vibe("D5", 1.25, 0.42), 0.17, 1.0)])


# ---------------------------------------------------------------- the reel

def whoosh():
    # One chapter gives way to the next: air, nothing else. It rises and falls back, and is gone in half a second.
    a = air(0.56, lambda p: 520 * (4.2 ** math.sin(math.pi * min(1.0, p * 1.15) * 0.62)), 1.1, [(0, 0), (0.2, 1), (0.34, 0.5), (0.56, 0)], seed=21, top=4200)
    b = air(0.5, lambda p: 1700 + 900 * p, 0.7, [(0, 0), (0.22, 1), (0.5, 0)], seed=22, top=4200)
    return fade(mix([(unit(a), 0, 1.0), (unit(b), 0.02, 0.25)]), 0.01, 0.1)


def count():
    return block("pp_rr2", D6, 0.045, 0.011, 4800)


def flicks():
    """Every flick in the card recording that is clean and loud enough, from its attack."""
    x = highpass(src("841390_card-flick.mp3", "mix"), 320, 0.7071, 4)
    out = []
    for at in (4.410, 7.170, 8.255, 10.395, 11.480, 14.840, 15.725, 20.055, 20.860, 25.120):
        seg = x[int((at - 0.02) * SR):int((at + 0.09) * SR)]
        seg = trim(seg, -30)
        out.append(unit(fade(lowpass(cut(seg, 0, 0.06), 5200), 0.0005, 0.03)))
    return out


def riffle():
    # Cards issued: the stack builds. Nine real flicks of a playing card, closing up, the last one squared off.
    f = flicks()
    order, t, parts = [5, 1, 0, 6, 2, 8, 3, 9, 5], 0.0, []
    for k, i in enumerate(order):
        parts.append((f[i], t, 0.45 + 0.06 * k))
        t += 0.078 * (0.9 ** k) + 0.012
    return fade(mix(parts), 0.0005, 0.03)


def ping():
    # A payment lands somewhere far off: one A, the softest mallet, and its own echo twice.
    name, chan, was, to = "Vibes_soft_A4_v1_rr1_Main.wav", "L", 880.0, A5
    n = unit(bar(name, chan, was, to, 0.9, 0.3, 4200))
    return fade(mix([(n, 0, 1.0), (lowpass(n, 2600), 0.27, 0.34), (lowpass(n, 1800), 0.54, 0.13)]), 0.002, 0.3)


def rise():
    # The breath before their type: a bow drawn across a vibraphone bar. It is the second and a half in which the
    # note gathers, played a fourth lower so that it is an A and lasts two seconds, with the same swell an octave
    # under it and a piano A played backwards. It stops dead; the reveal is the next thing heard.
    x = lowpass(highpass(src("Vibes_bowed_D4_rr1_Main.wav", "R"), 150), 3600)
    hi = resample(x[int(0.86 * SR):int(2.38 * SR)], A4 / BOWED_D)
    lo = resample(x[int(1.62 * SR):int(2.38 * SR)], A3 / BOWED_D)
    n = min(len(hi), len(lo), 2 * SR)
    back = reverse(cut(lowpass(piano("A3", A4), 2600), 0.03, 0.03 + n / SR))
    x = mix([(unit(hi[-n:]), 0, 0.8), (unit(lo[-n:]), 0, 0.5), (unit(back), 0, 0.5)])
    return fade(shape(x, [(0, 0.0), (0.5, 0.2), (1.4, 0.6), (n / SR - 0.03, 1.0), (n / SR, 1.0)]), 0.08, 0.012)


def reveal():
    # Their type: the softer drum, and the piano's low D and the A above it. The fifth only: the third is the
    # score's to play, so this sits under a major chord and a minor one alike.
    low = lowpass(piano("Cs2", D3, "L"), 2200)
    fifth = lowpass(piano("A1", A2, "R"), 2000)
    x = mix([(unit(thud(True, 2.4, 0.6)), 0, 0.8), (unit(cut(low, 0, 2.4)), 0.008, 0.7), (unit(cut(fifth, 0, 2.4)), 0.02, 0.45)])
    return fade(decay(drive(gain(unit(x), 0.85), 1.15), 0.9, 0.4), 0.003, 0.6)


# ---------------------------------------------------------------- the controls

def tap():
    return block("pp_rr2", A5, 0.06, 0.014, 2600, body=0.3)


def open_():
    # The menu opens: the block, and a breath that rises away from it.
    b = block("pp_rr1", A5, 0.07, 0.016, 3000)
    a = air(0.2, lambda p: 700 * (3.2 ** p), 1.3, [(0, 0), (0.05, 1), (0.2, 0)], seed=31, top=4200)
    return fade(mix([(unit(b), 0, 0.8), (unit(a), 0.012, 0.42)]), 0.0008, 0.05)


def close_():
    # It closes: the breath comes back down and the block, a fifth lower, ends it.
    a = air(0.18, lambda p: 2200 * (0.3 ** p), 1.3, [(0, 0), (0.07, 1), (0.18, 0)], seed=32, top=4200)
    b = block("pp_rr3", D5, 0.08, 0.02, 2400, body=0.3)
    return fade(mix([(unit(a), 0, 0.4), (unit(b), 0.105, 0.8)]), 0.004, 0.04)


def invite():
    # Someone asks you in: the two notes of the name the other way up, D then A. It ends open, like a question.
    return mix([(vibe("D5", 0.9, 0.3), 0, 0.85), (vibe("A5", 1.0, 0.34), 0.13, 1.0)])


# ---------------------------------------------------------------- the party

def right():
    # You called it: the name's two notes an octave up, quick.
    return mix([(vibe("A5", 0.6, 0.2), 0, 0.85), (vibe("D6", 0.8, 0.26, 4600), 0.085, 1.0)])


def wrong():
    # You did not: one low knock of the marimba on D, stopped at once. It does not scold.
    m = note("Marimba_hit_Outrigger_F3_soft_01.wav", "L", 348.0, D4, floor=-34)
    m = decay(cut(lowpass(m, 1800), 0, 0.26), 0.055, 0.02)
    b = block("pp_rr3", D5, 0.06, 0.014, 1800)
    return fade(mix([(unit(m), 0, 1.0), (unit(b), 0, 0.3)]), 0.002, 0.08)


def win():
    # The final: D, A, D rising and left to ring, with the piano's low D under the first of them.
    low = lowpass(piano("Cs2", D3, "L"), 2000)
    low = fade(decay(cut(low, 0, 2.0), 0.7, 0.2), 0.003, 0.5)
    return fade(mix([(unit(low), 0, 0.5), (vibe("D5", 1.9, 0.6), 0, 0.8), (vibe("A5", 1.8, 0.6), 0.115, 0.9), (vibe("D6", 1.7, 0.55, 4600), 0.23, 1.0)]), 0.002, 0.5)


# ---------------------------------------------------------------- the story

def page():
    # A stop's page going over: a page of paper going over.
    x = src("828802_page-flip.mp3", "mix")
    x = lowpass(highpass(trim(x, -34), 320), 6500)
    return fade(cut(x, 0, 0.46), 0.006, 0.12)


def train():
    """
    The train rolling: a toy one, on wood. A low roll of air, and the slit drum and the woodblock as the wheels
    cross each joint, two by two. Eight joints in five seconds, no two struck quite alike; it comes round.
    """
    length, blend = 5.0, 0.6
    roll = noise(length + blend + 0.1, 41, pink=True)
    roll = mix([(lowpass(roll, 190), 0, 0.6), (bandpass(roll, 380, 0.8), 0, 1.0), (bandpass(roll, 900, 1.2), 0, 0.25)])
    roll = unit(periodic(roll, length, blend))
    n = len(roll)
    rnd = random.Random(42)
    drum = unit(decay(cut(lowpass(resample(trim(src("LogDrumHi_MedM_v1_rr1_Sum.wav", "mix")), A3 / 156.3), 1500), 0, 0.2), 0.035, 0.004))
    blk = unit(block("mp", D5, 0.1, 0.02, 2200))
    out = gain(roll, 0.5)
    for k in range(8):
        for j, (dt, lvl) in enumerate(((0.0, 1.0), (0.135, 0.72))):
            at = 0.12 + k * length / 8 + dt + rnd.uniform(-0.004, 0.004)
            g = lvl * rnd.uniform(0.85, 1.0)
            for v, w in ((drum, 0.8), (blk, 0.42)):
                o = int(at * SR)
                for i, s in enumerate(v):
                    out[(o + i) % n] += s * g * w * (0.94 if j else 1.0)
    return L.around(out, lambda y: lowpass(y, 3800))


# ---------------------------------------------------------------- the room

def wind():
    """
    The dunes at night: air with a slow swell in it, and the hiss of fine sand over that (an ocean drum: beads
    rolling across a drum skin). Nine seconds that come round; the app plays it twice at once, half a turn apart,
    one to each side, so it is wide without being a stereo file.
    """
    length, blend = 9.0, 1.5
    n = noise(length + blend + 0.1, 51, pink=True)
    w = 2 * math.pi
    a = sweep(n, lambda p: 430 * 2 ** (0.55 * math.sin(w * p * (length + blend + 0.1) / length) + 0.25 * math.sin(2 * w * p * (length + blend + 0.1) / length + 1.3)), 0.75)
    a = unit(periodic(a, length, blend))
    sand = src("OceanDrum_Sus_2_Mid.wav", "mix")
    sand = lowpass(highpass(sand[int(3.0 * SR):int((3.0 + length + blend + 0.1) * SR)], 1400), 4200)
    sand = unit(periodic(sand, length, blend))
    out = [0.0] * len(a)
    for i in range(len(a)):
        p = i / len(a)
        gust = 0.78 + 0.22 * math.sin(w * p + 2.0) + 0.1 * math.sin(3 * w * p + 0.4)
        out[i] = a[i] * gust + sand[i] * 0.16 * (0.8 + 0.2 * math.sin(2 * w * p + 4.0))
    return L.around(out, lambda y: lowpass(highpass(y, 110), 4500))


# ---------------------------------------------------------------- the music

def felt(key, to, chan="L", seconds=3.0):
    """One note of the felt piano: the upright at its quietest, its top rounded off, left to ring for three seconds."""
    x = lowpass(highpass(piano(key, to, chan), 80), 4200, 0.6)
    x = decay(cut(x, 0, seconds), 1.6, 0.9)
    return fade(x, 0.0025, 0.7)


def held(name, chan, was, to, start, seconds, blend=0.8, sr=22050):
    """
    One held note of the pad: a vibraphone bar bowed, the stretch where the bow holds it steady, played an octave
    lower than it was and joined to itself where its own wave lines up, so it can be held as long as a chord lasts.
    """
    x = highpass(lowpass(src(name, chan), 6000), 160)
    rate = to / was
    want, m, s = int(seconds * rate * SR), int(blend * rate * SR), int(start * SR)   # how much of the recording it takes
    span, reach = int(0.25 * SR), int(0.5 * SR / was) + 1

    def alike(d):
        a, b = x[s:s + span], x[s + d:s + d + span]
        return sum(p * q for p, q in zip(a, b)) / (math.sqrt(sum(v * v for v in a) * sum(v * v for v in b)) or 1e-9)

    # The join that keeps the wave whole: where, about `want` samples on, the note looks most like it does at `s`.
    best, lag = max((alike(d), d) for d in range(want - reach, want + reach + 1))
    seg = x[s:s + lag + m]
    # The bow lets the note sink a little as it goes: lean against that, so the two ends meet at one level.
    tilt = L.rms(seg[:span]) / (L.rms(seg[lag:lag + span]) or 1e-9)
    seg = [v * tilt ** (i / lag) for i, v in enumerate(seg)]
    loop = seg[:lag]
    for i in range(m):
        k = i / m
        loop[i] = seg[i] * k + seg[lag + i] * (1 - k)
    # Slowed to pitch, onto exactly `seconds` of samples (the join moves the pitch by half a cent at most).
    n = int(round(seconds * sr))
    step = len(loop) / n
    ext = loop[-1:] + loop + loop[:3]
    out = [0.0] * n
    for j in range(n):
        p = j * step + 1
        i = int(p)
        t = p - i
        y0, y1, y2, y3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        out[j] = y1 + 0.5 * t * (y2 - y0 + t * (2 * y0 - 5 * y1 + 4 * y2 - y3 + t * (3 * (y1 - y2) + y3 - y0)))
    return out


def pad_d4():
    return held("Vibes_bowed_D4_rr1_Main.wav", "R", BOWED_D, D4, start=2.55, seconds=5.0)


def pad_a4():
    return held("Vibes_bowed_A4_rr1_Main.wav", "R", BOWED_A, A4, start=3.25, seconds=4.0, blend=0.7)


# ---------------------------------------------------------------- the list

LEAD = 0.2          # how much of a loop is written before and after it (sfx_lab.wrapped)
# id: (recipe, file, what the app plays it for, how it was made, the recordings it is cut from, extras)
SOUNDS = {
    "tick": (tick, "tick.wav", "The clock while the pack waits to be cut", "Woodblock at its softest, moved up to ring on A, stopped after 75 ms.", ["wood_click_pp_rr1.wav"], {}),
    "tock": (tock, "tock.wav", "…and its answer", "The same block a fifth lower, on D, with a quarter as much slit drum under it.", ["wood_click_pp_rr3.wav", "LogDrumHi_MedM_v1_rr1_Sum.wav"], {}),
    "blade": (blade, "blade.m4a", "The stroke that cuts the pack", "Shaped noise rising through 1.3 to 3.8 kHz for a sixth of a second (synthesised), and one glockenspiel note moved to A under it.", ["glock_soft_G5_01.wav"], {}),
    "hit": (hit, "hit.m4a", "The pack lets go", "A soft beater on a bass drum, a muted frame drum tuned to D over it, and the piano's low D in two octaves struck with them; a little saturation so a phone has overtones to play.", ["BDrumNew_hit_v3_rr1_Sum.wav", "HDrumL_HitMuted_v2_rr1_Sum.wav", "Player_vl1_rr1_Cs1.wav", "Player_vl1_rr1_Cs2.wav"], {}),
    "named": (named, "named.m4a", "The card turns and their name is on it", "Vibraphone, soft mallets: A then D, a sixth of a second apart, each shortened. The figure the other chimes are made from.", ["Vibes_soft_B3_v2_rr1_Main.wav", "Vibes_soft_D4_v2_rr1_Main.wav"], {}),
    "whoosh": (whoosh, "whoosh.m4a", "One chapter gives way to the next", "Shaped pink noise only (synthesised): a band that rises and falls back between 500 Hz and 2 kHz in half a second.", [], {}),
    "count": (count, "count.wav", "A number climbing a step (played higher as it goes)", "The woodblock again, 45 ms of it; the app plays it higher at each step.", ["wood_click_pp_rr2.wav"], {}),
    "riffle": (riffle, "riffle.m4a", "Cards issued: the stack builds", "Nine flicks of a real playing card, cut from one recording and set closer and closer together.", ["841390_card-flick.mp3"], {}),
    "ping": (ping, "ping.m4a", "The globe: a payment reaches a country", "Vibraphone A with the softest mallet, and two echoes of itself, each darker.", ["Vibes_soft_A4_v1_rr1_Main.wav"], {}),
    "rise": (rise, "rise.m4a", "The breath before their type is revealed", "A bow drawn across a vibraphone bar: the second and a half in which the note gathers, played a fourth lower so it is an A, the same swell an octave under it, and a piano A played backwards. It stops dead.", ["Vibes_bowed_D4_rr1_Main.wav", "Player_vl1_rr1_A3.wav"], {}),
    "reveal": (reveal, "reveal.m4a", "Their type is revealed", "The softer bass-drum stroke with the frame drum, and the piano's low D and A. The third is left to the score.", ["BDrumNew_hit_v2_rr1_Sum.wav", "HDrumL_HitMuted_v2_rr1_Sum.wav", "Player_vl1_rr1_Cs2.wav", "Player_vl1_rr1_A1.wav"], {}),
    "tap": (tap, "tap.wav", "Any button", "The woodblock an octave down, 60 ms, its top taken off, a little slit drum under it.", ["wood_click_pp_rr2.wav", "LogDrumHi_MedM_v1_rr1_Sum.wav"], {}),
    "open": (open_, "open.m4a", "The menu opens (and getting out of the train)", "The block, and a fifth of a second of shaped noise rising away from it (synthesised).", ["wood_click_pp_rr1.wav"], {}),
    "close": (close_, "close.m4a", "The menu closes (and getting back in)", "Shaped noise falling (synthesised), ended by the block a fifth lower.", ["wood_click_pp_rr3.wav", "LogDrumHi_MedM_v1_rr1_Sum.wav"], {}),
    "invite": (invite, "invite.m4a", "Someone asks you into a party", "The name's two notes the other way up: vibraphone D then A.", ["Vibes_soft_D4_v2_rr1_Main.wav", "Vibes_soft_A4_v2_rr1_Main.wav"], {}),
    "right": (right, "right.m4a", "The party: you called it", "The name's two notes an octave up and quicker: vibraphone A then D.", ["Vibes_soft_A4_v2_rr1_Main.wav", "Vibes_soft_E5_v2_rr1_Main.wav"], {}),
    "wrong": (wrong, "wrong.m4a", "…and you did not", "One soft marimba note moved down to D and stopped after a quarter of a second, the block on its attack.", ["Marimba_hit_Outrigger_F3_soft_01.wav", "wood_click_pp_rr3.wav"], {}),
    "win": (win, "win.m4a", "The party's final: the winner is named", "Vibraphone D, A, D rising and left to ring, the piano's low D under the first.", ["Vibes_soft_D4_v2_rr1_Main.wav", "Vibes_soft_A4_v2_rr1_Main.wav", "Vibes_soft_E5_v2_rr1_Main.wav", "Player_vl1_rr1_Cs2.wav"], {}),
    "page": (page, "page.m4a", "Story: a stop's page goes over", "A real page being turned, trimmed and thinned.", ["828802_page-flip.mp3"], {}),
    "train": (train, "train.m4a", "Story: the train rolling", "Low shaped noise (synthesised) with the slit drum and the woodblock struck in pairs: wooden wheels over joints. Five seconds, made to come round.", ["LogDrumHi_MedM_v1_rr1_Sum.wav", "wood_click_mp.wav"], {"loop": 5.0, "kbps": 96}),
    "wind": (wind, "wind.m4a", "The dunes at night, under everything", "Shaped pink noise with a slow swell (synthesised) and an ocean drum, thinned to a hiss, for the sand. Nine seconds, made to come round.", ["OceanDrum_Sus_2_Mid.wav"], {"loop": 9.0, "sr": 22050, "kbps": 64}),
}
MUSIC = {
    "piano-a4": (lambda: felt("A3", A4), "../music/piano-a4.m4a", "The piano: G, A and B flat above middle C", "Knight upright, its quietest layer, the A at 440: top rounded off, three seconds kept.", ["Player_vl1_rr1_A3.wav"], {"midi": 69, "kbps": 64}),
    "piano-d5": (lambda: felt("Ds4", D5, "R"), "../music/piano-d5.m4a", "The piano: C and D", "The same piano's E flat, played a semitone slower to make D.", ["Player_vl1_rr1_Ds4.wav"], {"midi": 74, "kbps": 64}),
    "piano-f5": (lambda: felt("F4", L.hz(77)), "../music/piano-f5.m4a", "The piano: F and F sharp", "The same piano's F.", ["Player_vl1_rr1_F4.wav"], {"midi": 77, "kbps": 64}),
    "piano-a5": (lambda: felt("A4", A5, "R"), "../music/piano-a5.m4a", "The piano: the A above", "The same piano's high A.", ["Player_vl1_rr1_A4.wav"], {"midi": 81, "kbps": 64}),
    "pad-d4": (pad_d4, "../music/pad-d4.m4a", "The pad and the pedal: a held D", "A vibraphone bar bowed: the two and a half seconds where the bow holds it steady, played an octave lower, joined to itself in phase. Five seconds, made to come round.", ["Vibes_bowed_D4_rr1_Main.wav"], {"midi": 62, "loop": 5.0, "sr": 22050, "kbps": 40}),
    "pad-a4": (pad_a4, "../music/pad-a4.m4a", "The pad: a held A", "The bowed A, the same way. Four seconds, made to come round.", ["Vibes_bowed_A4_rr1_Main.wav"], {"midi": 69, "loop": 4.0, "sr": 22050, "kbps": 40}),
}
# What the last set had that this one does not, and why (the audition page says so beside the old file).
CUT = {
    "tear": "Cut. Cellophane tearing under the blade and the hit: three sounds on one moment. The blade and the hit say it.",
    "land": "Cut as a file. A number lands on a piano note of the chord it is in; the thud under it was weight nobody asked for.",
    "coins": "Cut. Coins jingling into a dish is a slot machine. The last chapter gets its chord and its note like the others.",
    "bloom": "Cut. The shimmer over the reveal; the score's three piano notes are the bloom now.",
    "round": "Cut. A game-show sting on every round. A round begins on its chord and one piano note.",
    "whistle": "Cut. A steam whistle across a valley is a novelty. The ride starts on the rails, a chord and a note.",
    "brake": "Cut. Brake hiss and clunk at every stop; the rails easing off says the train has stopped.",
}
ALL = {**SOUNDS, **MUSIC}


def make(sid):
    fn, file, _, _, _, x = ALL[sid]
    t0 = time.time()
    y = fn()
    sr = x.get("sr", SR)
    if "loop" in x:
        if sid.startswith("pad-"):
            y = master(y, BED + 2, -9.0, long=True, sr=sr)
        else:
            if sr == SR // 2:
                y = L.around(y, lambda v: lowpass(v, 9000, 0.7071, 4))[::2]     # half the samples: nothing in it is above 5 kHz
            y = master(y, BED, -9.0, long=True, sr=sr)
        y = wrapped(y, LEAD, sr)
    elif sid.startswith("piano-"):
        y = master(y, LOUD + 3, CEIL + 2)
    else:
        y = master(y, LOUD, CEIL)
    path = os.path.normpath(os.path.join(L.SFX, file))
    L.write(path, y, sr, x.get("kbps", 72))
    return sid, path, round(time.time() - t0, 1)


def write_index():
    def entry(sid, table):
        _, file, why, how, _, x = table[sid]
        e = {"file": file, "for": why, "made": how}
        if "loop" in x:
            e["loop"], e["lead"] = x["loop"], LEAD
        if "midi" in x:
            e["midi"] = x["midi"]
        return e
    here = lambda t: {k: entry(k, t) for k in t if os.path.exists(os.path.normpath(os.path.join(L.SFX, t[k][1])))}
    OLD = os.path.join(HERE, "tools", "sounds", "old")      # not on the site: serve.py answers for it locally
    old = {k[:-4]: f"old/{k}" for k in sorted(os.listdir(OLD))} if os.path.isdir(OLD) else {}
    with open(os.path.join(L.SFX, "index.json"), "w") as f:
        json.dump({"v": int(time.time()), "sounds": here(SOUNDS), "music": here(MUSIC), "old": old, "cut": CUT}, f, indent=1, ensure_ascii=False)
        f.write("\n")


def write_sources():
    link = lambda n: f"[{n}]({urllib.parse.quote(SOURCES[n][0], safe=':/')})"
    lines = [
        "# Where every sound comes from", "",
        "Every file the app plays is made by `python3 tools/sfx.py build` from the recordings listed here",
        "(`python3 tools/sfx.py fetch` downloads them into `exports/sfx-src/`, which is not committed). Every recording is",
        "CC0 1.0, public domain: no credit is owed, and it is given anyway. None of these files was generated from a text",
        "prompt. The set before this one (ElevenLabs text-to-sound, one take of each brief in `api/sfx.py`) is kept in",
        "`tools/sounds/old/`, off the site, so that `tools/sounds/sounds.html` can play old against new on your own machine.", "",
        "What a hand does (a button, a switch, a dial, a footstep, a door: 35 kinds, `src/touch.js`) is not a file at all. It is",
        "made in the browser at the moment it is needed, from oscillators and filtered noise, so it has no source and needs",
        "no licence. The `tap`, `open` and `close` files below are kept, but controls no longer play them.", "",
        "One line a file. Where a line says \"synthesised\", that part is filtered noise made in `tools/sfx.py`.", "",
        "| File | How it was made | Recorded material | Author, licence |", "|---|---|---|---|",
    ]
    for sid, (_, file, why, how, used, _) in ALL.items():
        rec = "; ".join(link(n) for n in used) or "none"
        who = "; ".join(dict.fromkeys(SOURCES[n][1].split(" (https")[0].replace(', "', ": \"") for n in used)) or "made here"
        lines.append(f"| `{os.path.normpath(os.path.join('sfx', file))}` | {how} | {rec} | {who} |")
    lines += ["", "## The recordings", "", "| Recording | From | Author and licence |", "|---|---|---|"]
    for n, (url, who) in SOURCES.items():
        lines.append(f"| `{n}` | {urllib.parse.quote(url, safe=':/')} | {who} |")
    lines += ["", "The two Freesound files are the site's own high-quality previews (MP3) of the recordings named. The rest are from",
              "the Versilian Community Sample Library, https://github.com/sgossner/VCSL, whose readme says: \"This collection is",
              "under a Creative Commons 0 license\". It writes its octaves one lower than usual: its `A3` is the A at 440 Hz.", ""]
    with open(os.path.join(L.SFX, "SOURCES.md"), "w") as f:
        f.write("\n".join(lines))


def fetch():
    os.makedirs(SRC, exist_ok=True)

    def one(item):
        name, (url, _) = item
        path = os.path.join(SRC, name)
        if os.path.exists(path) and os.path.getsize(path) > 1000:
            return f"have  {name}"
        req = urllib.request.Request(urllib.parse.quote(url, safe=":/"), headers={"User-Agent": "audio-tools/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                data = r.read()
        except Exception as e:  # noqa: BLE001
            return f"FAILED {name}: {e}"
        if data[:4] != b"RIFF" and data[:3] != b"ID3" and data[:2] != b"\xff\xfb":
            return f"FAILED {name}: that is not audio"
        with open(path, "wb") as f:
            f.write(data)
        return f"ok    {name}  {len(data) / 1e6:.1f} MB"
    with cf.ThreadPoolExecutor(max_workers=6) as ex:
        for line in ex.map(one, SOURCES.items()):
            print(line)


def layer(sid, n):
    """Text-to-sound takes of one brief, asked of the deployed site (which holds the key); kept as takes, never shipped as they come."""
    mod = L.brief_module()
    if sid not in mod.SOUNDS:
        raise SystemExit("No such brief in slashed/api/sfx.py: " + sid)
    try:
        token = open(os.path.join(HERE, ".sfx-token")).read().strip()
    except OSError:
        raise SystemExit("No .sfx-token at the project root: this machine may not ask for sounds.")
    d = os.path.join(L.TAKES, sid)
    os.makedirs(d, exist_ok=True)
    have = len([f for f in os.listdir(d) if f.endswith(".mp3")])
    for i in range(n):
        req = urllib.request.Request(f"{SITE}/api/sfx?id={sid}", headers={"x-sfx-key": token, "User-Agent": "sfx-render/1"})
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                audio = r.read()
        except Exception as e:  # noqa: BLE001
            print(f"  {sid} FAILED: {getattr(e, 'code', '')} {e}")
            break
        with open(os.path.join(d, f"t{have + i + 1}.mp3"), "wb") as f:
            f.write(audio)
        print(f"  {sid} t{have + i + 1}  {len(audio) / 1024:.1f} kB")
    L.takes({sid})


def build(ids):
    ids = ids or list(ALL)
    unknown = [i for i in ids if i not in ALL]
    if unknown:
        raise SystemExit("No such sound: " + ", ".join(unknown))
    with cf.ProcessPoolExecutor() as ex:
        for sid, path, secs in ex.map(make, ids):
            print(f"  {sid:9s} {os.path.getsize(path) / 1024:6.1f} kB  {secs:5.1f} s")
    write_index()
    write_sources()
    paths = [os.path.normpath(os.path.join(L.SFX, ALL[i][1])) for i in ids]
    L.table(paths)
    L.loops()
    total = sum(os.path.getsize(os.path.normpath(os.path.join(L.SFX, v[1]))) for v in ALL.values() if os.path.exists(os.path.normpath(os.path.join(L.SFX, v[1]))))
    print(f"the whole set: {total / 1024:.0f} kB")


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and a[0] == "build":
        build(a[1:])
    elif a and a[0] == "fetch":
        fetch()
    elif a and a[0] == "list":
        for sid, v in ALL.items():
            print(f"{sid:9s} {v[1]:24s} {v[2]}")
    elif len(a) >= 2 and a[0] == "layer":
        layer(a[1], int(a[2]) if len(a) > 2 else 3)
    else:
        print(__doc__)
