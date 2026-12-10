"""The ball moves of the stop games (shoot, dribble, steal, kick, putt, bowl), keyframed in Blender and baked for the web.

    python -m pip install bpy==5.3.1          # Blender as a Python module (or run inside Blender: blender -b --python ...)
    python tools/moves.py slashed/src/moves-data.js [preview-dir]

The figure on the ride (walker.js) is posed by 23 numbers (cast.js: BY, LEAN, ROLL, TWIST, SQ, HY, HZ, HIP, SPREAD,
KNEE, ANK, SW, OUT, ELB, WIND, FWD; the paired ones right then left). Each move here is a set of keyframes on those
numbers, one Blender action per move, as custom properties of one object so the Graph Editor shows every curve. Blender
interpolates them (Bezier, auto-clamped handles; a snap where a key asks for one: BACK, EXPO …), and its curves are
sampled at 30 frames a second into moves-data.js, which moves.js plays back on the figure.

With a preview directory, every move is also drawn on a stand-in of the figure (its joints where walker.js puts
them, its parts as boxes and rods) with the Workbench engine, one picture per key, and the pictures are laid out
side by side by ImageMagick if it is there: a contact sheet to check each pose by eye.
"""

import json
import math
import os
import subprocess
import sys

import bpy

FPS = 30
P = ['BY', 'LEAN', 'ROLL', 'TWIST', 'SQ', 'HY', 'HZ', 'HIP.R', 'HIP.L', 'SPREAD.R', 'SPREAD.L', 'KNEE.R', 'KNEE.L',
     'ANK.R', 'ANK.L', 'SW.R', 'SW.L', 'OUT.R', 'OUT.L', 'ELB.R', 'ELB.L', 'WIND', 'FWD']
REST = {'SQ': 1, 'OUT.R': -0.14, 'OUT.L': 0.14, 'ELB.R': 0.22, 'ELB.L': 0.22, 'SW.R': 0.05, 'SW.L': 0.05,
        'SPREAD.R': -0.035, 'SPREAD.L': 0.035, 'KNEE.R': 0.05, 'KNEE.L': 0.05, 'HIP.R': 0.025, 'HIP.L': 0.025}


def pair(name, r, l=None):
    """Both sides at once: OUT and SPREAD mirror (out is below 0 on the right), the others are the same."""
    if l is None:
        l = -r if name in ('OUT', 'SPREAD') else r
    return {f'{name}.R': r, f'{name}.L': l}


def pose(*parts, **kw):
    out = {}
    for p in parts:
        out.update(p)
    for k, v in kw.items():
        out[k.replace('_', '.')] = v
    return out


# ---------------------------------------------------------------- the moves
#
# Each: `keys` [(seconds, {channel: value}, easing)], `loop` (it repeats: a stance held while aiming, a dribble),
# `add` (channels added to whatever the figure is already doing, so a dribble keeps the legs' stride and lean),
# `at` (the moment the ball goes: the code lets go of it then). Channels a move doesn't name are left to the walk.
# Sides: .R is the right hand, the one the ball is in (the figure faces +x; right is +z).

SET = pose(pair('KNEE', 0.42), pair('HIP', 0.34), pair('SW', 2.05), pair('ELB', 1.95), pair('OUT', 0.12),
           LEAN=-0.1, HZ=0.28, HY=0.0, BY=0.0, ANK_R=0.08, ANK_L=0.08)

MOVES = {
    # Hoops: the ball up at the forehead, knees bent, eyes on the rim. Held while you aim (it breathes a little).
    'set': {'loop': True, 'keys': [
        (0.0, SET, 'BEZIER'),
        (0.6, pose(SET, pair('KNEE', 0.48), pair('HIP', 0.39), HZ=0.3), 'BEZIER'),
        (1.2, SET, 'BEZIER'),
    ]},
    # The jump shot: dip, rise onto the toes and off the floor, the arms go up, the elbow snaps straight at the top
    # and the ball goes; the wrist-high follow-through is held as it falls, then it lands soft.
    'shoot': {'at': 0.27, 'keys': [
        (0.0, SET, 'BEZIER'),
        (0.09, pose(SET, pair('KNEE', 0.68), pair('HIP', 0.52), pair('SW', 1.85), pair('ELB', 2.15), LEAN=-0.14, BY=-0.006), 'SINE'),
        (0.2, pose(pair('KNEE', 0.04), pair('HIP', 0.02), pair('ANK', -0.45), pair('SW', 2.55), pair('ELB', 1.25),
                   pair('OUT', 0.1), LEAN=0.02, HZ=0.36, BY=0.03), 'QUAD'),
        (0.27, pose(pair('KNEE', 0.1), pair('HIP', 0.04), pair('ANK', -0.35), pair('SW', 2.95), pair('ELB', 0.12),
                    pair('OUT', 0.08), LEAN=0.06, HZ=0.4, BY=0.05), 'BACK'),
        (0.46, pose(pair('KNEE', 0.22), pair('HIP', 0.12), pair('ANK', -0.1), pair('SW', 2.85), pair('ELB', 0.3),
                    pair('OUT', 0.1), LEAN=0.05, HZ=0.36, BY=0.03), 'SINE'),
        (0.58, pose(pair('KNEE', 0.52), pair('HIP', 0.36), pair('SW', 2.5), pair('ELB', 0.4), LEAN=-0.04, HZ=0.3, BY=-0.004), 'QUAD'),
        (0.82, pose(REST, pair('KNEE', 0.12), pair('HIP', 0.08), pair('SW', 0.6), pair('ELB', 0.5), HZ=0.12), 'SINE'),
    ]},
    # The dribble: the right hand meets the ball at the top of its bounce and pushes it down; the left arm out to keep
    # anyone off; a little lower and leaning in. Its length is one bounce (court.js bounces the ball at 6.5 a second).
    'dribble': {'loop': True, 'add': ['LEAN', 'KNEE.R', 'KNEE.L', 'HIP.R', 'HIP.L', 'HZ'], 'keys': [
        (0.0, pose(SW_R=0.42, ELB_R=1.05, OUT_R=-0.32, SW_L=0.55, ELB_L=0.75, OUT_L=0.62, LEAN=-0.14, KNEE_R=0.16, KNEE_L=0.16, HIP_R=0.1, HIP_L=0.1, HZ=-0.12), 'SINE'),
        (math.pi / 6.5 / 2, pose(SW_R=0.66, ELB_R=0.62, OUT_R=-0.3, SW_L=0.55, ELB_L=0.75, OUT_L=0.62, LEAN=-0.12, KNEE_R=0.12, KNEE_L=0.12, HIP_R=0.08, HIP_L=0.08, HZ=-0.1), 'SINE'),
        (math.pi / 6.5 * 0.75, pose(SW_R=0.34, ELB_R=0.22, OUT_R=-0.34, SW_L=0.55, ELB_L=0.75, OUT_L=0.62, LEAN=-0.17, KNEE_R=0.2, KNEE_L=0.2, HIP_R=0.13, HIP_L=0.13, HZ=-0.14), 'SINE'),
        (math.pi / 6.5, pose(SW_R=0.42, ELB_R=1.05, OUT_R=-0.32, SW_L=0.55, ELB_L=0.75, OUT_L=0.62, LEAN=-0.14, KNEE_R=0.16, KNEE_L=0.16, HIP_R=0.1, HIP_L=0.1, HZ=-0.12), 'SINE'),
    ]},
    # A steal: coil, then a lunge in on the right foot, the right hand swiping low across, and the ball pulled in.
    'steal': {'at': 0.2, 'keys': [
        (0.0, REST, 'BEZIER'),
        (0.08, pose(pair('KNEE', 0.36), pair('HIP', 0.26), SW_R=-0.35, OUT_R=-0.7, ELB_R=0.4, SW_L=0.5, OUT_L=0.4, LEAN=-0.12, TWIST=-0.25), 'SINE'),
        (0.2, pose(HIP_R=0.82, KNEE_R=0.7, HIP_L=-0.34, KNEE_L=0.32, SW_R=1.25, OUT_R=0.32, ELB_R=0.25, SW_L=-0.4, OUT_L=0.55, ELB_L=0.5,
                   LEAN=-0.48, TWIST=0.42, HZ=-0.2, FWD=0.022, BY=-0.012), 'EXPO'),
        (0.34, pose(HIP_R=0.7, KNEE_R=0.62, HIP_L=-0.26, KNEE_L=0.28, SW_R=0.95, OUT_R=0.42, ELB_R=1.35, SW_L=0.1, OUT_L=0.4, ELB_L=0.6,
                    LEAN=-0.34, TWIST=0.22, HZ=-0.1, FWD=0.016, BY=-0.01), 'SINE'),
        (0.55, pose(REST, pair('KNEE', 0.16), pair('HIP', 0.1), SW_R=0.55, ELB_R=1.0, OUT_R=-0.3, LEAN=-0.1), 'SINE'),
    ]},
    # Having it taken: a flinch back and round, arms out.
    'robbed': {'keys': [
        (0.0, REST, 'BEZIER'),
        (0.12, pose(LEAN=0.2, TWIST=-0.4, ROLL=-0.06, SW_R=0.7, OUT_R=-0.75, ELB_R=0.6, SW_L=0.7, OUT_L=0.75, ELB_L=0.6, HZ=0.22, HY=0.3,
                    KNEE_R=0.2, KNEE_L=0.2), 'EXPO'),
        (0.45, REST, 'SINE'),
    ]},
    # Picking the ball up off the floor.
    'grab': {'keys': [
        (0.0, REST, 'BEZIER'),
        (0.14, pose(pair('KNEE', 0.75), pair('HIP', 0.62), pair('SW', 1.0), pair('ELB', 0.35), pair('OUT', 0.05), LEAN=-0.55, HZ=-0.35, BY=-0.01), 'SINE'),
        (0.36, pose(REST, pair('SW', 0.7), pair('ELB', 1.2), pair('OUT', 0.1)), 'SINE'),
    ]},
    # Soccer: over the ball, light on the feet, arms out (held while you aim).
    'set-kick': {'loop': True, 'keys': [
        (0.0, pose(pair('KNEE', 0.28), pair('HIP', 0.18), pair('OUT', -0.42), pair('SW', 0.25), pair('ELB', 0.5), LEAN=-0.12, HZ=-0.22), 'BEZIER'),
        (0.5, pose(pair('KNEE', 0.34), pair('HIP', 0.22), pair('OUT', -0.46), pair('SW', 0.3), pair('ELB', 0.55), LEAN=-0.14, HZ=-0.24, BY=-0.003), 'BEZIER'),
        (1.0, pose(pair('KNEE', 0.28), pair('HIP', 0.18), pair('OUT', -0.42), pair('SW', 0.25), pair('ELB', 0.5), LEAN=-0.12, HZ=-0.22), 'BEZIER'),
    ]},
    # The kick: the right leg drawn back, the left arm across for balance, through the ball and up.
    'kick': {'at': 0.2, 'keys': [
        (0.0, pose(pair('KNEE', 0.28), pair('HIP', 0.18), pair('OUT', -0.42), pair('SW', 0.25), pair('ELB', 0.5), LEAN=-0.12, HZ=-0.22), 'BEZIER'),
        (0.11, pose(HIP_R=-0.75, KNEE_R=1.45, HIP_L=0.08, KNEE_L=0.32, SW_R=-0.45, OUT_R=-0.55, ELB_R=0.4, SW_L=0.75, OUT_L=0.6, ELB_L=0.5,
                    LEAN=0.04, TWIST=-0.2, HZ=-0.25), 'SINE'),
        (0.2, pose(HIP_R=1.05, KNEE_R=0.12, HIP_L=0.06, KNEE_L=0.26, ANK_R=0.3, SW_R=0.75, OUT_R=-0.5, ELB_R=0.5, SW_L=-0.5, OUT_L=0.7, ELB_L=0.4,
                   LEAN=0.16, TWIST=0.22, HZ=-0.15), 'EXPO'),
        (0.33, pose(HIP_R=1.5, KNEE_R=0.25, HIP_L=0.02, KNEE_L=0.12, ANK_L=-0.3, SW_R=0.9, OUT_R=-0.6, ELB_R=0.5, SW_L=-0.6, OUT_L=0.75, ELB_L=0.4,
                    LEAN=0.24, TWIST=0.3, HZ=0.0, BY=0.01), 'SINE'),
        (0.62, pose(REST, pair('KNEE', 0.12), pair('HIP', 0.08)), 'SINE'),
    ]},
    # Golf: bent over the ball, the hands together low in front, eyes down (held while you aim; it waggles).
    'address': {'loop': True, 'keys': [
        (0.0, pose(pair('KNEE', 0.3), pair('HIP', 0.28), pair('SW', 0.3), pair('OUT', 0.3), pair('ELB', 0.12), pair('SPREAD', -0.07), LEAN=-0.6, HZ=-0.45), 'BEZIER'),
        (0.7, pose(pair('KNEE', 0.3), pair('HIP', 0.28), pair('SW', 0.16), pair('OUT', 0.3), pair('ELB', 0.12), pair('SPREAD', -0.07), LEAN=-0.6, HZ=-0.45, TWIST=0.05), 'BEZIER'),
        (1.4, pose(pair('KNEE', 0.3), pair('HIP', 0.28), pair('SW', 0.3), pair('OUT', 0.3), pair('ELB', 0.12), pair('SPREAD', -0.07), LEAN=-0.6, HZ=-0.45), 'BEZIER'),
    ]},
    # The putt: a pendulum from the shoulders, back slow, through and held.
    'putt': {'at': 0.5, 'keys': [
        (0.0, pose(pair('KNEE', 0.3), pair('HIP', 0.28), pair('SW', 0.3), pair('OUT', 0.3), pair('ELB', 0.12), pair('SPREAD', -0.07), LEAN=-0.6, HZ=-0.45), 'BEZIER'),
        (0.34, pose(pair('KNEE', 0.3), pair('HIP', 0.28), pair('SW', -0.32), pair('OUT', 0.3), pair('ELB', 0.12), pair('SPREAD', -0.07), LEAN=-0.6, HZ=-0.45, TWIST=0.16), 'SINE'),
        (0.5, pose(pair('KNEE', 0.3), pair('HIP', 0.28), pair('SW', 0.3), pair('OUT', 0.3), pair('ELB', 0.12), pair('SPREAD', -0.07), LEAN=-0.6, HZ=-0.45, TWIST=0.0), 'QUAD'),
        (0.68, pose(pair('KNEE', 0.28), pair('HIP', 0.26), pair('SW', 0.92), pair('OUT', 0.3), pair('ELB', 0.12), pair('SPREAD', -0.07), LEAN=-0.52, HZ=-0.3, TWIST=-0.16), 'SINE'),
        (1.0, pose(pair('KNEE', 0.28), pair('HIP', 0.26), pair('SW', 0.88), pair('OUT', 0.3), pair('ELB', 0.12), pair('SPREAD', -0.07), LEAN=-0.48, HZ=-0.1, TWIST=-0.14), 'SINE'),
        (1.3, pose(REST, pair('KNEE', 0.1), pair('HIP', 0.08)), 'SINE'),
    ]},
    # Bowling: the ball held at the chest in both hands (held while you aim).
    'set-bowl': {'loop': True, 'keys': [
        (0.0, pose(pair('KNEE', 0.16), pair('HIP', 0.12), pair('SW', 0.95), pair('ELB', 1.5), pair('OUT', 0.16), LEAN=-0.06, HZ=-0.12), 'BEZIER'),
        (0.8, pose(pair('KNEE', 0.2), pair('HIP', 0.14), pair('SW', 0.98), pair('ELB', 1.45), pair('OUT', 0.16), LEAN=-0.08, HZ=-0.14), 'BEZIER'),
        (1.6, pose(pair('KNEE', 0.16), pair('HIP', 0.12), pair('SW', 0.95), pair('ELB', 1.5), pair('OUT', 0.16), LEAN=-0.06, HZ=-0.12), 'BEZIER'),
    ]},
    # The delivery: push away, the arm swings back high, a long slide on the left foot, let go low by the ankle, the
    # arm comes through and up.
    'bowl': {'at': 0.56, 'keys': [
        (0.0, pose(pair('KNEE', 0.16), pair('HIP', 0.12), pair('SW', 0.95), pair('ELB', 1.5), pair('OUT', 0.16), LEAN=-0.06, HZ=-0.12), 'BEZIER'),
        (0.16, pose(pair('KNEE', 0.2), pair('HIP', 0.14), SW_R=1.3, ELB_R=0.35, OUT_R=-0.08, SW_L=1.1, ELB_L=0.6, OUT_L=0.2, LEAN=-0.12, HZ=-0.1), 'SINE'),
        (0.38, pose(HIP_R=-0.45, KNEE_R=0.25, HIP_L=0.55, KNEE_L=0.55, SW_R=-1.35, ELB_R=0.08, OUT_R=-0.12, SW_L=0.5, ELB_L=0.4, OUT_L=1.0,
                    LEAN=-0.3, TWIST=-0.2, HZ=-0.15, BY=-0.008), 'SINE'),
        (0.56, pose(HIP_R=-0.7, KNEE_R=0.35, HIP_L=0.95, KNEE_L=1.15, SPREAD_R=-0.12, SW_R=0.15, ELB_R=0.05, OUT_R=-0.06, SW_L=0.3, ELB_L=0.3, OUT_L=1.2,
                    LEAN=-0.55, TWIST=0.05, HZ=-0.25, BY=-0.03, FWD=0.012), 'QUAD'),
        (0.78, pose(HIP_R=-0.68, KNEE_R=0.32, HIP_L=0.92, KNEE_L=1.1, SPREAD_R=-0.12, SW_R=1.75, ELB_R=0.35, OUT_R=0.02, SW_L=0.25, ELB_L=0.3, OUT_L=1.2,
                    LEAN=-0.42, TWIST=0.15, HZ=-0.05, BY=-0.028, FWD=0.012), 'SINE'),
        (1.15, pose(REST, pair('KNEE', 0.12), pair('HIP', 0.08)), 'SINE'),
    ]},
}


# ---------------------------------------------------------------- keyframed in Blender

def keyed(name, M):
    """One action: the move's keys on the rig's custom properties, Blender's curves between them."""
    rig = bpy.data.objects.get('rig') or bpy.data.objects.new('rig', None)
    if rig.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(rig)
    rig.animation_data_clear()
    for ch in P:
        rig[ch] = float(REST.get(ch, 0.0))
    used = set()
    for _, vals, _ in M['keys']:
        used.update(vals.keys())
    for t, vals, ease in M['keys']:
        f = t * FPS
        for ch in used:
            rig[ch] = float(vals.get(ch, REST.get(ch, 0.0)))
            rig.keyframe_insert(data_path=f'["{ch}"]', frame=f)
    # Blender 5: the action's curves live in its layers' channelbags; each key gets the move's easing.
    curves = {}
    act = rig.animation_data.action
    fcs = []
    for layer in getattr(act, 'layers', []):
        for strip in layer.strips:
            for bag in strip.channelbags:
                fcs.extend(bag.fcurves)
    if not fcs and hasattr(act, 'fcurves'):
        fcs = list(act.fcurves)
    eases = {round(t * FPS, 3): e for t, _, e in M['keys']}
    for fc in fcs:
        ch = fc.data_path[2:-2]
        for kp in fc.keyframe_points:
            e = eases.get(round(kp.co[0], 3), 'BEZIER')
            kp.interpolation = e
            if e not in ('BEZIER', 'LINEAR', 'CONSTANT'):
                kp.easing = 'EASE_OUT' if e in ('BACK', 'EXPO') else 'EASE_IN_OUT'
            kp.handle_left_type = kp.handle_right_type = 'AUTO_CLAMPED'
        if M.get('loop'):
            fc.extrapolation = 'CONSTANT'
        fc.update()
        curves[ch] = fc
    act.name = f'move.{name}'
    return rig, curves, sorted(used)


def bake(name, M):
    rig, curves, used = keyed(name, M)
    end = M['keys'][-1][0]
    n = int(round(end * FPS)) + 1
    ch = {}
    for c in used:
        fc = curves[c]
        ch[c] = [round(fc.evaluate(k * end / (n - 1) * FPS), 3) for k in range(n)]
    out = {'len': round(end, 4), 'n': n, 'ch': ch}
    if M.get('loop'):
        out['loop'] = 1
    if M.get('add'):
        out['add'] = M['add']
    if 'at' in M:
        out['at'] = M['at']
    return out


# ---------------------------------------------------------------- the stand-in figure, for the contact sheet

FOOT, SHIN, THIGH, PELVIS, TORSO, NECK, SHOULDER = 0.016, 0.046, 0.044, 0.012, 0.094, 0.012, 0.053


def stand_in():
    """The figure's joints where walker.js puts them, in a frame turned up so that y is up (three.js's own), and each
    joint turning in three.js's order (XYZ there is ZYX here)."""
    S = bpy.context.scene
    for o in list(bpy.data.objects):
        if o.name != 'rig':
            bpy.data.objects.remove(o, do_unlink=True)
    up = bpy.data.objects.new('up', None)
    S.collection.objects.link(up)
    up.rotation_euler = (math.pi / 2, 0, 0)

    def joint(parent, x=0, y=0, z=0, name='j'):
        o = bpy.data.objects.new(name, None)
        S.collection.objects.link(o)
        o.parent = parent
        o.location = (x, y, z)
        o.rotation_mode = 'ZYX'
        return o

    def box(parent, sx, sy, sz, x=0, y=0, z=0, c=(0.8, 0.8, 0.8, 1)):
        bpy.ops.mesh.primitive_cube_add(size=1)
        o = bpy.context.active_object
        o.scale = (sx, sy, sz)
        o.parent = parent
        o.location = (x, y, z)
        o.color = c
        o.data.materials.append(paint(c))
        return o

    mats = {}

    def paint(c):
        if c not in mats:
            m = bpy.data.materials.new(f'paint{len(mats)}')
            m.use_nodes = True
            m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = c
            m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.8
            mats[c] = m
        return mats[c]

    J = {}
    root = joint(up, name='root')
    body = J['body'] = joint(root, 0, FOOT + SHIN + THIGH + PELVIS, 0, 'body')
    box(body, 0.046, 0.03, 0.06, c=(0.2, 0.3, 0.6, 1))
    for s, side in ((1, 'R'), (-1, 'L')):
        hip = J[f'hip.{side}'] = joint(body, 0, -PELVIS, s * 0.018, f'hip.{side}')
        box(hip, 0.024, THIGH, 0.024, 0, -THIGH / 2, 0, (0.2, 0.3, 0.6, 1))
        knee = J[f'knee.{side}'] = joint(hip, 0, -THIGH, 0, f'knee.{side}')
        box(knee, 0.02, SHIN, 0.02, 0, -SHIN / 2, 0, (0.2, 0.3, 0.6, 1))
        ank = J[f'ank.{side}'] = joint(knee, 0, -SHIN, 0, f'ank.{side}')
        box(ank, 0.042, FOOT, 0.026, 0.009, -FOOT / 2, 0, (0.1, 0.1, 0.1, 1))
    chest = J['chest'] = joint(body, 0, 0.008, 0, 'chest')
    box(chest, 0.06, TORSO, 0.075, 0, TORSO / 2, 0, (0.75, 0.35, 0.2, 1))
    for s, side in ((1, 'R'), (-1, 'L')):
        sh = J[f'sh.{side}'] = joint(chest, 0, TORSO - 0.013, s * SHOULDER, f'sh.{side}')
        box(sh, 0.02, 0.048, 0.02, 0, -0.024, 0, (0.75, 0.35, 0.2, 1) if side == 'R' else (0.6, 0.3, 0.2, 1))
        el = J[f'el.{side}'] = joint(sh, 0, -0.048, 0, f'el.{side}')
        box(el, 0.018, 0.05, 0.018, 0, -0.025, 0, (0.75, 0.35, 0.2, 1) if side == 'R' else (0.6, 0.3, 0.2, 1))
        box(el, 0.026, 0.026, 0.026, 0, -0.055, 0, (0.95, 0.8, 0.65, 1))
    head = J['head'] = joint(chest, 0, TORSO + NECK, 0, 'head')
    box(head, 0.08, 0.084, 0.09, 0, 0.042, 0, (0.95, 0.8, 0.65, 1))
    box(head, 0.006, 0.02, 0.012, 0.041, 0.047, 0.019, (0.05, 0.05, 0.05, 1))
    box(head, 0.006, 0.02, 0.012, 0.041, 0.047, -0.019, (0.05, 0.05, 0.05, 1))
    bpy.ops.mesh.primitive_plane_add(size=1.2)
    fl = bpy.context.active_object
    fl.data.materials.append(paint((0.93, 0.92, 0.88, 1)))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    S.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(40), math.radians(15), math.radians(30))
    sun.data.energy = 3.5
    w = S.world or bpy.data.worlds.new('w')
    S.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.75, 0.78, 0.82, 1)
    return J


def put(J, V):
    """walker.js `posed`, on the stand-in."""
    v = lambda k: V.get(k, REST.get(k, 0.0))
    depth = 0
    for side in 'RL':
        h, k, s = v(f'HIP.{side}'), v(f'KNEE.{side}'), v(f'SPREAD.{side}')
        depth = max(depth, (PELVIS + THIGH * math.cos(h) + SHIN * math.cos(h - k)) * math.cos(s))
        J[f'hip.{side}'].rotation_euler = (s, 0, h)
        J[f'knee.{side}'].rotation_euler = (0, 0, -k)
        J[f'ank.{side}'].rotation_euler = (0, 0, -(h - k) + v(f'ANK.{side}'))
        J[f'sh.{side}'].rotation_euler = (v(f'OUT.{side}'), 0, v(f'SW.{side}'))
        J[f'el.{side}'].rotation_euler = (0, 0, v(f'ELB.{side}'))
    J['body'].location = (v('FWD'), FOOT + depth + v('BY'), 0)
    J['body'].rotation_euler = (v('ROLL'), -v('TWIST') * 0.5, 0)
    J['chest'].rotation_euler = (0, v('TWIST') * 1.5, v('LEAN'))
    J['head'].rotation_euler = (0, v('HY'), v('HZ'))


def sheet(baked, out):
    os.makedirs(out, exist_ok=True)
    S = bpy.context.scene
    # Cycles on the processor: it needs no graphics card, so this runs on a server too.
    S.render.engine = 'CYCLES'
    S.cycles.device = 'CPU'
    S.cycles.samples = 12
    S.cycles.use_denoising = False
    S.render.resolution_x = S.render.resolution_y = 220
    S.render.film_transparent = False
    J = stand_in()
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    S.collection.objects.link(cam)
    S.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 0.62
    # three-quarter view from in front and to the figure's right (three.js +x forward, +z right: here +x, -y)
    cam.location = (0.55, -0.75, 0.42)
    cam.rotation_euler = (math.radians(72), 0, math.radians(36))
    rows = []
    for name, B in baked.items():
        files = []
        ks = [t for t, _, _ in MOVES[name]['keys']]
        if 'at' in MOVES[name]:
            ks = sorted(set(ks + [MOVES[name]['at']]))
        for t in ks:
            k = min(B['n'] - 1, int(round(t / B['len'] * (B['n'] - 1)))) if B['len'] else 0
            V = {c: arr[k] for c, arr in B['ch'].items()}
            put(J, V)
            bpy.context.view_layer.update()
            f = os.path.join(out, f'{name}-{k:03d}.png')
            S.render.filepath = f
            bpy.ops.render.render(write_still=True)
            files.append(f)
        rows.append((name, files))
    try:
        lines = []
        for name, files in rows:
            row = os.path.join(out, f'row-{name}.png')
            subprocess.run(['convert', *files, '+append', '-gravity', 'NorthWest', '-pointsize', '16', '-annotate', '+6+4', name, row], check=True)
            lines.append(row)
        subprocess.run(['convert', *lines, '-background', 'white', '-gravity', 'West', '-append', os.path.join(out, 'moves.png')], check=True)
    except Exception as e:  # noqa: BLE001
        print('no contact sheet:', e)


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    dst = args[0] if args else 'slashed/src/moves-data.js'
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    baked = {name: bake(name, M) for name, M in MOVES.items()}
    with open(dst, 'w') as f:
        f.write('// Slashed — the ball moves, keyframed in Blender (tools/moves.py) and sampled at %d a second. Made, not written:\n' % FPS)
        f.write('// run `python tools/moves.py slashed/src/moves-data.js` to make it again. moves.js plays them.\n')
        f.write('export const FPS = %d;\nexport const MOVES = %s;\n' % (FPS, json.dumps(baked, separators=(',', ':'))))
    print('wrote', dst, os.path.getsize(dst), 'bytes,', ', '.join(f'{k} {v["len"]}s' for k, v in baked.items()))
    if len(args) > 1:
        sheet(baked, args[1])


main()
