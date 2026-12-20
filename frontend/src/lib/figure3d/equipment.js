// Equipment builders. Static props are merged per material (one mesh + one outline each);
// held props are small merged groups attached to rig nodes every frame.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COL, toon, outlined } from './rig.js';
import { plateDiscs } from '../plate-discs.js';

const MATS = { frame: COL.frame, pad: COL.pad, blue: COL.blue, dark: COL.dark };
const _y = new THREE.Vector3(0, 1, 0);
const D2R = Math.PI / 180;

export const bag = () => ({ frame: [], pad: [], blue: [], dark: [] });

function roundCyl(r, h, seg = 24) {
  const bv = Math.min(r, h / 2) * 0.4, pts = [new THREE.Vector2(1e-4, -h / 2)];
  for (let i = 0; i <= 4; i++) { const a = -Math.PI / 2 + (i / 4) * Math.PI / 2; pts.push(new THREE.Vector2(r - bv + bv * Math.cos(a), -h / 2 + bv + bv * Math.sin(a))); }
  for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push(new THREE.Vector2(r - bv + bv * Math.cos(a), h / 2 - bv + bv * Math.sin(a))); }
  pts.push(new THREE.Vector2(1e-4, h / 2));
  return new THREE.LatheGeometry(pts, seg);
}
export function box(b, k, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.3);
  g.rotateX(rx * D2R); g.rotateY(ry * D2R); g.rotateZ(rz * D2R); g.translate(x, y, z);
  b[k].push(g); return g;
}
export function rod(b, k, a, c, r, seg) {
  const A = new THREE.Vector3(...a), C = new THREE.Vector3(...c), d = C.clone().sub(A);
  const g = roundCyl(r, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_y, d.normalize()));
  g.translate((A.x + C.x) / 2, (A.y + C.y) / 2, (A.z + C.z) / 2);
  b[k].push(g); return g;
}
// box spanning a -> c in the yz plane (pads along a torso, ramps)
export function slab(b, k, a, c, w, t, x = 0) {
  const dy = c[1] - a[1], dz = c[2] - a[2];
  return box(b, k, w, t, Math.hypot(dy, dz), x, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, Math.atan2(-dy, dz) / D2R);
}
export function ring(b, k, c, r, tube) { // torus in the local xy plane
  const g = new THREE.TorusGeometry(r, tube, 10, 28); g.translate(c[0], c[1], c[2]); b[k].push(g); return g;
}
export function ball(b, k, c, r) {
  const g = new THREE.SphereGeometry(r, 24, 16); g.translate(c[0], c[1], c[2]); b[k].push(g); return g;
}

export function toGroup(b) {
  const g = new THREE.Group();
  for (const k of Object.keys(MATS)) {
    if (!b[k].length) continue;
    const geos = b[k].map((x) => { const n = x.index ? x.toNonIndexed() : x; n.deleteAttribute('uv'); return n; });
    g.add(outlined(mergeGeometries(geos), toon(MATS[k])));
  }
  return g;
}

// ---------------- held props (local frame, grip at origin, handle along X) ----------------
const plates = (b, s, x, r) => {
  rod(b, 'blue', [s * x, 0, 0], [s * (x + 0.05), 0, 0], r);
  rod(b, 'blue', [s * (x + 0.058), 0, 0], [s * (x + 0.095), 0, 0], r * 0.74);
  rod(b, 'frame', [s * (x - 0.03), 0, 0], [s * (x - 0.004), 0, 0], 0.036);
};
export const HELD = {
  // px: where the plates start (a Smith bar carries them outside the cage)
  barbell(b, o = {}) {
    const px = o.px || 0.5, L = o.len || (px + 0.26) * 2;
    rod(b, 'frame', [-L / 2, 0, 0], [L / 2, 0, 0], 0.014, 10);
    for (const s of [1, -1]) { rod(b, 'frame', [s * (px - 0.03), 0, 0], [s * (L / 2), 0, 0], 0.022, 12); if (!o.bare) plates(b, s, px, o.plate || 0.19); }
  },
  ezbar(b, o = {}) {
    rod(b, 'frame', [-0.1, 0, 0], [0.1, 0, 0], 0.014, 10);
    for (const s of [1, -1]) {
      rod(b, 'frame', [s * 0.1, 0, 0], [s * 0.16, 0, 0.03], 0.014, 10);
      rod(b, 'frame', [s * 0.16, 0, 0.03], [s * 0.24, 0, 0], 0.014, 10);
      rod(b, 'frame', [s * 0.24, 0, 0], [s * 0.6, 0, 0], 0.014, 10);
      rod(b, 'frame', [s * 0.37, 0, 0], [s * 0.6, 0, 0], 0.022, 12);
      if (!o.bare) plates(b, s, 0.4, 0.15);
    }
  },
  bar(b, o = {}) { // cable straight bar / pulldown bar
    const L = o.len || 0.7;
    rod(b, 'frame', [-L / 2, 0, 0], [L / 2, 0, 0], 0.014, 10);
    for (const s of [1, -1]) rod(b, 'dark', [s * L / 2 - s * 0.12, 0, 0], [s * L / 2, 0, 0], 0.02, 10);
  },
  dumbbell(b) {
    rod(b, 'frame', [-0.08, 0, 0], [0.08, 0, 0], 0.016, 10);
    for (const s of [1, -1]) rod(b, 'blue', [s * 0.065, 0, 0], [s * 0.135, 0, 0], 0.064);
  },
  kettlebell(b) {
    rod(b, 'frame', [-0.045, 0, 0], [0.045, 0, 0], 0.012, 10);
    for (const s of [1, -1]) rod(b, 'frame', [s * 0.045, 0, 0], [s * 0.05, -0.07, 0], 0.012, 10);
    ball(b, 'blue', [0, -0.13, 0], 0.085);
  },
  plate(b) { rod(b, 'blue', [0, 0, -0.025], [0, 0, 0.025], 0.17); rod(b, 'frame', [0, 0, -0.03], [0, 0, 0.03], 0.03); },
  medball(b) { ball(b, 'blue', [0, 0, 0], 0.12); },
  swissball(b) { ball(b, 'blue', [0, 0, 0], 0.22); }, // a stability ball carried between the legs
  wallball(b) { ball(b, 'blue', [0, 0, 0], 0.3); }, // a stability ball pinned between the lower back and a wall
  handle(b) { rod(b, 'dark', [-0.06, 0, 0], [0.06, 0, 0], 0.016, 10); },
  rope(b) { for (const s of [1, -1]) rod(b, 'dark', [0, 0.04, 0], [s * 0.1, -0.02, 0], 0.016, 10); },
  ring(b) { ring(b, 'blue', [0, 0.055, 0], 0.075, 0.014); }, // gymnastic ring: the hand goes through it and grips the bottom
  pad(b) { rod(b, 'pad', [-0.2, 0, 0], [0.2, 0, 0], 0.05); rod(b, 'frame', [-0.26, 0, 0], [0.26, 0, 0], 0.018, 10); }, // machine roller
  // Hack squat carriage on the chest node (y along the spine, z to the front).
  hackSled(b) {
    box(b, 'pad', 0.4, 0.56, 0.07, 0, 0.1, -0.185);
    for (const s of [1, -1]) {
      rod(b, 'pad', [s * 0.16, 0.385, -0.17], [s * 0.16, 0.385, 0.1], 0.05);
      rod(b, 'frame', [s * 0.16, 0.37, 0.1], [s * 0.23, 0.33, 0.17], 0.016, 10);
      rod(b, 'dark', [s * 0.21, 0.33, 0.17], [s * 0.33, 0.33, 0.17], 0.018, 10);
      box(b, 'frame', 0.08, 0.5, 0.08, s * 0.33, 0.1, -0.27);
      rod(b, 'frame', [s * 0.36, 0.1, -0.27], [s * 0.56, 0.1, -0.27], 0.022, 12);
      rod(b, 'blue', [s * 0.4, 0.1, -0.27], [s * 0.45, 0.1, -0.27], 0.19);
      rod(b, 'blue', [s * 0.458, 0.1, -0.27], [s * 0.5, 0.1, -0.27], 0.15);
    }
    box(b, 'frame', 0.66, 0.06, 0.05, 0, -0.08, -0.245); box(b, 'frame', 0.66, 0.06, 0.05, 0, 0.3, -0.245);
  },
  // Leg press footplate (feet node; local y is the plate normal, toward the feet at -y).
  sled(b) {
    box(b, 'pad', 0.56, 0.035, 0.46, 0, 0.02, 0); box(b, 'frame', 0.62, 0.05, 0.52, 0, 0.06, 0);
    for (const s of [1, -1]) {
      rod(b, 'frame', [s * 0.3, 0.07, 0], [s * 0.56, 0.07, 0], 0.022, 12);
      rod(b, 'blue', [s * 0.4, 0.07, 0], [s * 0.45, 0.07, 0], 0.19);
      rod(b, 'blue', [s * 0.458, 0.07, 0], [s * 0.5, 0.07, 0], 0.15);
    }
  },
};
export function held(name, o) { const b = bag(); HELD[name](b, o); return toGroup(b); }

// The real plates on a bar's sleeves, one disc per plate. Built beside a `bare` bar (no decorative
// plates) and moved by transform only: a disc added or removed slides along the sleeve (~300 ms).
// `step(0)` snaps every disc to its place (reduced motion, camera fits).
export const PLATED = new Set(['barbell', 'ezbar']);
const lightBlue = 0xbef264; // the small change plates: a lighter green, so they read apart from the big ones
export function plateRig(name, o = {}) {
  const start = name === 'ezbar' ? 0.4 : o.px || 0.5, room = name === 'ezbar' ? 0.18 : 0.24;
  const group = new THREE.Group(), live = new Map(), geos = new Map();
  let placed = false;
  const geoFor = (r, t) => {
    const k = r + '|' + t; let g = geos.get(k);
    if (!g) { g = roundCyl(r, t, 32); g.rotateZ(-Math.PI / 2); geos.set(k, g); }
    return g;
  };
  const out = start + room + 0.25;
  return {
    group,
    set(list) {
      const next = plateDiscs(list, room), keep = new Set();
      for (const d of next) for (const s of [1, -1]) {
        const k = s + d.key; keep.add(k);
        let e = live.get(k);
        if (!e) {
          const mesh = outlined(geoFor(d.r, d.t), toon(d.small ? lightBlue : COL.blue));
          group.add(mesh); e = { mesh, s, x: placed ? out : start + d.x }; live.set(k, e);
        }
        e.tx = start + d.x; e.dying = false;
      }
      for (const [k, e] of live) if (!keep.has(k)) { e.tx = out; e.dying = true; }
      placed = true;
      this.step(0);
    },
    step(dt) {
      const f = dt > 0 ? 1 - Math.exp(-dt / 0.075) : 1;
      for (const [k, e] of live) {
        e.x += (e.tx - e.x) * f;
        if (e.dying && Math.abs(e.tx - e.x) < 0.01) { group.remove(e.mesh); live.delete(k); continue; }
        e.mesh.position.x = e.s * e.x;
      }
    },
    dispose() { for (const g of geos.values()) g.dispose(); geos.clear(); live.clear(); },
  };
}

// ---------------- static props (world frame) ----------------
export const STACK_OFF = 0.13; // weight stack sits this far in front of its tower
export const towerH = (y) => Math.max(1.15, y + 0.12);
const stackGeo = new RoundedBoxGeometry(0.19, 0.3, 0.11, 2, 0.02);
export const stackMesh = () => outlined(stackGeo, toon(COL.blue));
export const STATIC = {
  // Bench along z, head end toward -z. y: seat top. The back pad starts at the hinge (z = pz) and its
  // surface rises `back` degrees from flat (0 = flat bench, 85 = upright seat, negative = decline).
  bench(b, { y = 0.42, pz = 0, back = 0, z1 = 0.16, len = 0.9, x = 0, w = 0.3 } = {}) {
    const t = 0.07, a = back * D2R, dy = Math.sin(a), dz = -Math.cos(a), ny = Math.cos(a), nz = Math.sin(a);
    const z0 = back > 30 ? pz - t : pz;
    box(b, 'pad', w, t, z1 - z0, x, y - t / 2, (z0 + z1) / 2);
    box(b, 'pad', w, t, len, x, y + dy * len / 2 - ny * t / 2, pz + dz * len / 2 - nz * t / 2, back);
    // frame: floor spine on two feet, a post under the seat, a strut under the back pad
    const sy = y + dy * len * 0.62 - ny * t, sz = pz + dz * len * 0.62 - nz * t;
    const zr = Math.min(sz, z0 - 0.04), zf = z1 - 0.06;
    box(b, 'frame', 0.06, 0.05, zf - zr + 0.06, x, 0.075, (zr + zf) / 2);
    for (const z of [zr, zf]) box(b, 'frame', w + 0.14, 0.05, 0.07, x, 0.025, z);
    box(b, 'frame', 0.06, y - t - 0.08, 0.06, x, (y - t + 0.08) / 2, zf);
    if (sy > 0.16) rod(b, 'frame', [x, 0.08, zr], [x, sy, sz], 0.028, 12);
  },
  // Bench press uprights, inside the plates.
  rack(b, { z = -0.62, h = 1.0, x = 0.42 } = {}) {
    for (const s of [1, -1]) {
      box(b, 'frame', 0.06, h + 0.12, 0.06, s * x, (h + 0.12) / 2, z);
      box(b, 'frame', 0.07, 0.05, 0.5, s * x, 0.025, z);
      box(b, 'frame', 0.05, 0.04, 0.1, s * x, h - 0.045, z + 0.07); box(b, 'frame', 0.05, 0.09, 0.03, s * x, h - 0.01, z + 0.12);
    }
    box(b, 'frame', 2 * x, 0.05, 0.05, 0, 0.3, z);
  },
  // Smith machine cage; the bar rides the two guide rods at depth z.
  smith(b, { z = 0, H = 2.15, x = 0.6, d = 0.5 } = {}) {
    for (const s of [1, -1]) {
      for (const e of [1, -1]) box(b, 'frame', 0.07, H, 0.07, s * x, H / 2, z + e * d);
      box(b, 'frame', 0.07, 0.07, 2 * d, s * x, H - 0.035, z); box(b, 'frame', 0.09, 0.05, 2 * d + 0.2, s * x, 0.025, z);
      rod(b, 'frame', [s * x, 0.05, z], [s * x, H - 0.05, z], 0.014, 10);
    }
    for (const e of [1, -1]) box(b, 'frame', 2 * x, 0.07, 0.07, 0, H - 0.035, z + e * d);
    box(b, 'frame', 2 * x, 0.05, 0.07, 0, 0.025, z - d);
  },
  pullupBar(b, { y = 2.05, z = 0, x = 0.62 } = {}) {
    rod(b, 'frame', [-x, y, z], [x, y, z], 0.018, 12);
    for (const s of [1, -1]) { box(b, 'frame', 0.07, y + 0.05, 0.07, s * x, (y + 0.05) / 2, z); box(b, 'frame', 0.08, 0.05, 0.7, s * x, 0.025, z); }
  },
  dipBars(b, { y = 1.12, x = 0.27, z = 0 } = {}) {
    for (const s of [1, -1]) {
      rod(b, 'frame', [s * x, y, z - 0.35], [s * x, y, z + 0.3], 0.02, 12);
      rod(b, 'frame', [s * x, 0, z - 0.3], [s * x, y, z - 0.3], 0.03);
      box(b, 'frame', 0.1, 0.05, 0.7, s * x, 0.025, z - 0.05);
    }
    box(b, 'frame', 2 * x, 0.05, 0.07, 0, 0.3, z - 0.3);
  },
  // Cable tower behind the pulley at (x, y, z), weight stack at its foot. face: which way the pulley arm points (+z or -z of the tower).
  // The tower is only as tall as its pulley; the weight stack itself is a moving part (scene.js, spec.stacks).
  cable(b, { x = 0, z = 0.9, y = 1.9, face = -1, arm = 0.2 } = {}) {
    const cz = z - face * arm, H = towerH(y);
    box(b, 'frame', 0.08, H, 0.08, x, H / 2, cz);
    box(b, 'frame', 0.4, 0.05, 0.44, x, 0.025, cz + face * 0.08);
    for (const s of [1, -1]) rod(b, 'frame', [x + s * 0.075, 0.05, cz + face * STACK_OFF], [x + s * 0.075, H - 0.04, cz + face * STACK_OFF], 0.008, 8);
    box(b, 'frame', 0.22, 0.04, 0.2, x, H - 0.02, cz + face * 0.07);
    box(b, 'frame', 0.05, 0.05, arm, x, y + 0.03, z - face * arm / 2);
    rod(b, 'dark', [x - 0.025, y, z], [x + 0.025, y, z], 0.04);
  },
  // weight stack tower for lever machines; the stack itself moves (scene.js, spec.stacks)
  stackTower(b, { x = 0, z = -0.6, h = 1.3, face = 1 } = {}) {
    box(b, 'frame', 0.08, h, 0.08, x, h / 2, z);
    box(b, 'frame', 0.4, 0.05, 0.44, x, 0.025, z + face * 0.08);
    for (const s of [1, -1]) rod(b, 'frame', [x + s * 0.075, 0.05, z + face * STACK_OFF], [x + s * 0.075, h - 0.04, z + face * STACK_OFF], 0.008, 8);
    box(b, 'frame', 0.22, 0.04, 0.2, x, h - 0.02, z + face * 0.07);
  },
  box(b, { h = 0.4, x = 0, z = 0.35, w = 0.5, d = 0.4, k = 'pad' } = {}) { box(b, k, w, h, d, x, h / 2, z); },
  mat(b, { z0 = -0.9, z1 = 0.9, w = 0.6, x = 0 } = {}) { box(b, 'pad', w, 0.016, z1 - z0, x, 0.008, (z0 + z1) / 2); },
  ball(b, { c = [0, 0.32, 0], r = 0.32 } = {}) { ball(b, 'blue', c, r); },
  // weight stack tower for selectorised machines
  column(b, { x = 0, z = -0.5, h = 1.6 } = {}) {
    box(b, 'frame', 0.3, h, 0.1, x, h / 2, z);
    box(b, 'blue', 0.2, Math.min(0.45, h * 0.5), 0.12, x, 0.08 + Math.min(0.45, h * 0.5) / 2, z + 0.02);
    box(b, 'frame', 0.44, 0.05, 0.36, x, 0.025, z);
  },
  bike(b, { z = 0 } = {}) {
    rod(b, 'frame', [0, 0.05, z - 0.45], [0, 0.05, z + 0.5], 0.035);
    for (const e of [-0.45, 0.5]) box(b, 'frame', 0.5, 0.05, 0.07, 0, 0.025, z + e);
    rod(b, 'frame', [0, 0.05, z - 0.22], [0, 0.62, z - 0.22], 0.035);
    box(b, 'pad', 0.13, 0.06, 0.26, 0, 0.66, z - 0.22);
    rod(b, 'frame', [0, 0.05, z + 0.42], [0, 1.02, z + 0.52], 0.035);
    rod(b, 'dark', [-0.22, 1.04, z + 0.52], [0.22, 1.04, z + 0.52], 0.02);
    rod(b, 'blue', [-0.025, 0.32, z + 0.4], [0.025, 0.32, z + 0.4], 0.22);
    rod(b, 'frame', [-0.07, 0.32, z], [0.07, 0.32, z], 0.045);
  },
  treadmill(b, { z = 0 } = {}) {
    box(b, 'frame', 0.66, 0.1, 1.6, 0, 0.07, z);
    box(b, 'dark', 0.5, 0.03, 1.5, 0, 0.13, z);
    for (const s of [1, -1]) rod(b, 'frame', [s * 0.31, 0.12, z + 0.72], [s * 0.31, 1.12, z + 0.82], 0.03);
    box(b, 'frame', 0.7, 0.1, 0.16, 0, 1.15, z + 0.85);
  },
  rod(b, { a, c, r = 0.035, k = 'frame' }) { rod(b, k, a, c, r); },
  wall(b, { z = 0.8, w = 1.3, h = 1.9 } = {}) { box(b, 'pad', w, h, 0.1, 0, h / 2, z); },
  slab(b, { a, c, w = 0.4, t = 0.08, k = 'pad', x = 0 }) { slab(b, k, a, c, w, t, x); },
  // bench across the figure (hip thrust)
  crossBench(b, { y = 0.42, z = -0.4, w = 1.0, d = 0.3 } = {}) {
    box(b, 'pad', w, 0.07, d, 0, y - 0.035, z);
    for (const s of [1, -1]) { box(b, 'frame', 0.06, y - 0.07, 0.06, s * (w / 2 - 0.12), (y - 0.07) / 2, z); box(b, 'frame', 0.07, 0.05, d + 0.14, s * (w / 2 - 0.12), 0.025, z); }
  },
  post(b, { x = 0, z = 0.9, h = 2.3 } = {}) { box(b, 'frame', 0.08, h, 0.08, x, h / 2, z); box(b, 'frame', 0.46, 0.05, 0.46, x, 0.025, z); },
};

export function buildStatic(list) {
  const b = bag();
  for (const [name, o] of list) STATIC[name](b, o);
  return toGroup(b);
}

// Dynamic rod between two points (cable, band, strap, lever arm): unit cylinder along +y, rescaled each frame.
const unitGeo = { cable: roundCyl(0.007, 1, 8).translate(0, 0.5, 0), band: roundCyl(0.013, 1, 10).translate(0, 0.5, 0), lever: roundCyl(0.03, 1, 14).translate(0, 0.5, 0), strap: roundCyl(0.011, 1, 8).translate(0, 0.5, 0), rope: roundCyl(0.017, 1, 10).translate(0, 0.5, 0) };
const lineMat = { cable: COL.dark, band: COL.blue, lever: COL.frame, strap: COL.blue, rope: COL.dark };
export function lineMesh(kind) { return outlined(unitGeo[kind], toon(lineMat[kind])); }
const _d = new THREE.Vector3();
export function setLine(mesh, a, c) {
  _d.subVectors(c, a);
  const l = _d.length();
  mesh.position.copy(a);
  if (l > 1e-5) mesh.quaternion.setFromUnitVectors(_y, _d.multiplyScalar(1 / l));
  mesh.scale.set(1, Math.max(l, 1e-4), 1);
}
