// Wrapped — the party's figures in the paper itself (duo.js). While anyone rides with you, the stop the train stands
// at puts up one more pop-up in front of the line: a row of paper columns, one for each of you in your ink, each as
// tall as that rider's figure for the stop against the tallest, with a cream tab over it that says whose it is and
// the figure. They stand up one after another as the stop's act begins, the tallest runs a small flag up, and they
// move live: someone gets on and their column stands up in its place while the others slide over; someone gets off
// and theirs folds down; the figures change and the columns grow or shrink to them. When the train moves on they fold
// flat, and stand up again at the next stop with that stop's figures. The glass labels over the coaches stay.
//
// Clearances, as rails.js keeps them (see the top of that file): the row stands on the terrace in front of the line,
// Z out from its middle, past the corridor and the train's own width; nothing else stands there but the tufts, which
// fold down at this stop while the row is up (and come back when it goes). It hinges along x like every card, so it
// folds forward, away from the line. It is no taller than TALL, so the train behind it is never hidden.
//
// Nothing is sent for it: every device has everyone's made-up year already (duo.js `vary`).
//
// Removable: this file and the lines marked "papercraft" in duo.js.

import * as THREE from 'three';
import { RAILKIT } from './rails.js';
import { clamp, damp, canvas2d, regroup } from './kit.js';

const Z = 1.0;                   // the row's hinge, out from the middle of the line
const STEP = 0.5;                // between two columns
const W = 0.3, T = 0.034;        // a column's width, and the card it is cut from
const TALL = 0.72;               // the tallest column
const LOW = 0.12;                // the shortest (a figure of nothing still stands)
const TAB_W = 0.46, TAB_H = 0.2; // the tab over a column
const UP = 0.85, DOWN = 0.6;     // seconds to stand, and to lie down
const LAG = 0.11;                // each column answers this long after the one before
const MOST = 8;
const HALF = Math.PI / 2;
const PX = 256;                  // a tab's sheet, px across

const backOut = (t) => { const s = 1.4; t -= 1; return t * t * ((s + 1) * t + s) + 1; };
const hex = (c) => new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255).convertSRGBToLinear();

/** One rider's column: a hinge (folds forward), the card, its tab, its flag. */
function column(std) {
  const hinge = new THREE.Group();
  const lift = new THREE.Group();                          // (how tall: the card is scaled, the tab rides on top)
  const mat = std({ color: 0xffffff, roughness: 0.86, metalness: 0 });
  const card = new THREE.Mesh(new THREE.BoxGeometry(W, 1, T), mat);
  card.position.y = 0.5;
  lift.add(card);
  hinge.add(lift);
  const [cv, g] = canvas2d(PX, Math.round(PX * TAB_H / TAB_W));
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  // (One paper for the five plain sides, and the sides gathered by paper: two draws a tab where there were six, kit.js.)
  const plain = std({ color: 0xe4e7ee, roughness: 0.9 });
  const tab = new THREE.Mesh(...regroup(new THREE.BoxGeometry(TAB_W, TAB_H, T * 0.6), [plain, plain, plain, plain, std({ map: tex, roughness: 0.9 }), plain]));
  hinge.add(tab);
  const flag = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.17, 0.06, 0, 0, 0.12, 0], 3)),
    std({ color: 0xf4f5f8, emissive: 0xd0853f, emissiveIntensity: 0.55, side: THREE.DoubleSide, roughness: 0.8 }));
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.26, 0.018), std({ color: 0xf4f5f8, roughness: 0.8 }));
  const top = new THREE.Group();
  pole.position.set(-TAB_W / 2 + 0.03, 0.13, 0);
  flag.position.set(-TAB_W / 2 + 0.04, 0.12, 0);
  top.add(pole, flag);
  hinge.add(top);
  return { hinge, lift, card, mat, tab, tex, g, cv, top, flag, id: '', key: '', x: 0, tx: 0, h: LOW, th: LOW, o: 0, want: false, wait: 0, lead: 0, fresh: true };
}

/** Write a tab: whose it is (small capitals, in their ink) and the figure. */
function writeTab(C, name, value, ink) {
  const g = C.g, w = C.cv.width, h = C.cv.height;
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#e4e7ee'; g.fillRect(0, 0, w, h);
  g.fillStyle = `rgb(${ink[0] * 0.62 | 0}, ${ink[1] * 0.62 | 0}, ${ink[2] * 0.62 | 0})`;
  g.font = `700 ${h * 0.3}px Inter, -apple-system, "Helvetica Neue", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(name).toUpperCase().slice(0, 12), w / 2, h * 0.3);
  g.fillStyle = '#16181d';
  g.font = `650 ${h * 0.4}px Inter, -apple-system, "Helvetica Neue", sans-serif`;
  g.fillText(String(value).slice(0, 12), w / 2, h * 0.7);
  C.tex.needsUpdate = true;
}

export class PartyChart {
  constructor(st, S = null) {
    this.st = st;
    const K = st.K;
    this.std = K && K.std ? (o) => K.std(o) : (o) => new THREE.MeshStandardMaterial(o);
    this.ready = S && S.ready ? (o) => S.ready(o) : null;    // (a new column's shaders, made off the frame: see sync)
    this.root = new THREE.Group();
    this.root.name = 'partychart';
    this.cols = [];
    this.at = -1;              // the stop it stands at
    this.rows = null;          // [{ id, name, ink, v, s }] as duo.js last gave them
    this.fmt = null;
    this.tufts = [];
    this.dropped = false;
    this.t = 0;
    (st.extras || (st.extras = [])).push(this);
  }

  /** What duo.js wants shown: at stop `i` (or -1: nowhere), these riders (you first) and how a figure is written. */
  show(i, rows, fmt, unit = null) {
    this.want = i;
    this.rows = rows;
    this.fmt = fmt;
    this.unit = unit;
  }

  /** Where the row stands at stop i: its site's own group, the stop's middle along it. */
  place(i) {
    const site = this.st.site && this.st.site[i];
    if (!site) return false;
    site.inner.add(this.root);
    this.root.position.set(i * RAILKIT.GAP, RAILKIT.PAPER ? 0.011 : 0, Z);
    this.at = i;
    // The tufts in front of this stop fold down while the row is up (rails.js raises only what the train is near).
    this.home();
    const K = this.st.K, X = i * RAILKIT.GAP;
    this.tufts = (K && K.pops ? K.pops : []).filter((q) => q.name === 'tuft' && Math.abs(q.x - X) < 4.2 && q.x < 1e5);
    this.tufts.forEach((q, k) => { q.x0 = q.x; q.x = 2e6 + i * 100 + k * 10; });
    return true;
  }

  /** The tufts back where they were cut. */
  home() {
    for (const q of this.tufts) { if (q.x0 != null) { q.x = q.x0; q.x0 = null; } q.g && (q.g.visible = true); }
    this.tufts = [];
  }

  update(S, st, dt) {
    if (this.dropped) return;
    dt = Math.min(dt || 0, 0.1);
    this.t += dt;
    const want = this.want ?? -1;
    // Moving on: everything folds first; once flat, the row goes over to the new stop.
    if (this.at !== want) {
      let flat = true;
      for (const C of this.cols) { C.want = false; if (C.o > 0.001) flat = false; }
      if (flat) {
        if (this.root.parent) this.root.parent.remove(this.root);
        this.home();
        this.at = -1;
        if (want >= 0 && this.place(want)) this.fresh = true;
      }
    }
    if (this.at >= 0 && this.at === want) this.sync();
    // The tufts at this stop, once flat, are put away (and stood back up by `home`).
    for (const q of this.tufts) if (q.o != null && q.o < 0.02 && q.g && q.g.visible) q.g.visible = false;
    this.animate(dt);
  }

  /** The riders to the columns: one each, you first, their places along the row, heights, tabs and the lead. */
  sync() {
    const rows = (this.rows || []).slice(0, MOST), n = rows.length;
    const vals = rows.map((r) => r.v).filter((v) => v != null && Number.isFinite(v));
    const top = vals.length ? Math.max(...vals.map((v) => Math.abs(v))) : 1;
    const unit = this.unit || top || 1;
    let lead = -1;
    if (this.leadOk !== false && vals.length > 1) {
      const sorted = [...vals].sort((a, b) => b - a);
      if ((sorted[0] - sorted[1]) / Math.max(sorted[0], 1e-9) > 0.03) lead = rows.findIndex((r) => r.v === sorted[0]);
    }
    const seen = new Set();
    rows.forEach((r, k) => {
      let C = this.cols.find((c) => c.id === r.id);
      if (!C) {
        C = this.cols.find((c) => !c.id && c.o < 0.001) || null;
        // (A new column waits, flat and unseen, until its shaders are made: the frame that first drew it would stop.)
        if (!C) { C = column(this.std); this.cols.push(C); this.root.add(C.hinge); if (this.ready) { const c = C; c.held = true; this.ready(c.hinge).then(() => { c.held = false; }); } }
        C.id = r.id; C.key = ''; C.fresh = true; C.o = 0;
      }
      seen.add(C);
      C.tx = (k - (n - 1) / 2) * STEP;
      if (C.fresh) { C.x = C.tx; C.wait = (this.fresh ? 0.25 : 0) + k * LAG; C.fresh = false; }
      const v = r.v;
      C.th = v == null || !Number.isFinite(v) ? LOW : LOW + (TALL - LOW) * clamp(Math.abs(v) / unit);
      C.want = v != null;
      C.lead = lead === k ? 1 : 0;
      const key = `${r.name}|${v}|${r.ink.join()}`;
      if (key !== C.key) {
        C.key = key;
        writeTab(C, r.name, v == null ? '—' : this.fmt ? this.fmt(v) : String(Math.round(v)), r.ink);
        C.mat.color.copy(hex(r.ink));
        C.mat.emissive && C.mat.emissive.copy(hex(r.ink)).multiplyScalar(0.18);
      }
    });
    this.fresh = false;
    for (const C of this.cols) if (!seen.has(C)) { C.want = false; if (C.o < 0.001) C.id = ''; }
  }

  animate(dt) {
    for (const C of this.cols) {
      if (C.held) { C.hinge.visible = false; continue; }
      if (C.wait > 0) { C.wait -= dt; if (C.want) continue; }
      C.o = clamp(C.o + (C.want ? dt / UP : -dt / DOWN));
      C.x += (C.tx - C.x) * damp(7, dt);
      C.h += (C.th - C.h) * damp(C.o > 0.95 ? 5 : 30, dt);
      // Standing: a card that tips a breath past upright and settles; lying down, it simply folds.
      const u = C.want ? backOut(C.o) : C.o * C.o * (3 - 2 * C.o);
      C.hinge.rotation.x = (1 - u) * HALF;                          // flat, its face up, folded away from the line
      C.hinge.position.x = C.x;
      C.hinge.visible = C.o > 0.001;
      C.lift.scale.y = C.h;
      C.tab.position.y = C.h + TAB_H / 2 + 0.01;
      // The flag: run up its pole on the tallest, once it stands.
      const f = C.lead && C.o > 0.98 ? 1 : 0;
      C.flagU = (C.flagU || 0) + (f - (C.flagU || 0)) * damp(f ? 3 : 9, dt);
      C.top.visible = C.flagU > 0.01;
      C.top.position.y = C.h + TAB_H + 0.01;
      C.flag.position.y = 0.02 + 0.1 * C.flagU;
      C.top.scale.setScalar(Math.max(0.001, C.flagU));
    }
  }

  /** Screen places of the tabs (for tests and for anything that should keep clear of them). */
  tabs(out = []) {
    out.length = 0;
    for (const C of this.cols) if (C.o > 0.5) { const p = new THREE.Vector3(); C.tab.getWorldPosition(p); out.push(p); }
    return out;
  }

  drop() {
    if (this.dropped) return;
    this.dropped = true;
    if (this.root.parent) this.root.parent.remove(this.root);
    this.home();
    for (const C of this.cols) C.hinge.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((q) => { if (q.map) q.map.dispose(); q.dispose(); }); } });
    this.cols = [];
    if (this.st.extras) this.st.extras = this.st.extras.filter((e) => e !== this);
  }
}

/** The row for the ride on the stage now (or the one already there). */
export function partyChart(S) {
  const st = S && S.state;
  if (!S || S.shotName !== 'rails' || !st || !st.K || !st.site) return null;
  return (st.extras || []).find((e) => e instanceof PartyChart) || new PartyChart(st, S);
}
