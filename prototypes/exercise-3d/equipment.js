// Equipment builders. Static props are merged per material (one mesh + one outline each);
// held props are small merged groups attached to rig nodes every frame.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COL, toon, outlined } from './rig.js';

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
const HELD = {
  barbell(b, o = {}) {
    const L = o.len || 1.5;
    rod(b, 'frame', [-L / 2, 0, 0], [L / 2, 0, 0], 0.014, 10);
    for (const s of [1, -1]) {
      rod(b, 'frame', [s * 0.46, 0, 0], [s * (L / 2), 0, 0], 0.022, 12);
      rod(b, 'blue', [s * 0.5, 0, 0], [s * 0.555, 0, 0], o.plate || 0.16);
      rod(b, 'blue', [s * 0.565, 0, 0], [s * 0.6, 0, 0], (o.plate || 0.16) * 0.7);
      rod(b, 'frame', [s * 0.47, 0, 0], [s * 0.495, 0, 0], 0.035);
    }
  },
  ezbar(b) {
    rod(b, 'frame', [-0.1, 0, 0], [0.1, 0, 0], 0.014, 10);
    for (const s of [1, -1]) {
      rod(b, 'frame', [s * 0.1, 0, 0], [s * 0.16, 0, 0.03], 0.014, 10);
      rod(b, 'frame', [s * 0.16, 0, 0.03], [s * 0.24, 0, 0], 0.014, 10);
      rod(b, 'frame', [s * 0.24, 0, 0], [s * 0.6, 0, 0], 0.014, 10);
      rod(b, 'frame', [s * 0.36, 0, 0], [s * 0.6, 0, 0], 0.022, 12);
      rod(b, 'blue', [s * 0.4, 0, 0], [s * 0.45, 0, 0], 0.15);
      rod(b, 'frame', [s * 0.37, 0, 0], [s * 0.395, 0, 0], 0.032);
    }
  },
  bar(b, o = {}) { // cable straight bar / pulldown bar
    const L = o.len || 0.7;
    rod(b, 'frame', [-L / 2, 0, 0], [L / 2, 0, 0], 0.014, 10);
    for (const s of [1, -1]) rod(b, 'dark', [s * L / 2 - s * 0.1, 0, 0], [s * L / 2, 0, 0], 0.02, 10);
  },
  dumbbell(b) {
    rod(b, 'frame', [-0.08, 0, 0], [0.08, 0, 0], 0.016, 10);
    for (const s of [1, -1]) rod(b, 'blue', [s * 0.07, 0, 0], [s * 0.13, 0, 0], 0.06);
  },
  kettlebell(b) {
    rod(b, 'frame', [-0.045, 0, 0], [0.045, 0, 0], 0.012, 10);
    for (const s of [1, -1]) rod(b, 'frame', [s * 0.045, 0, 0], [s * 0.05, -0.07, 0], 0.012, 10);
    ball(b, 'blue', [0, -0.13, 0], 0.085);
  },
  plate(b) { rod(b, 'blue', [0, 0, -0.025], [0, 0, 0.025], 0.17); rod(b, 'frame', [0, 0, -0.03], [0, 0, 0.03], 0.03); },
  medball(b) { ball(b, 'blue', [0, 0, 0], 0.12); },
  handle(b) { rod(b, 'dark', [-0.06, 0, 0], [0.06, 0, 0], 0.016, 10); },
  rope(b) { for (const s of [1, -1]) rod(b, 'dark', [0, 0.04, 0], [s * 0.1, -0.02, 0], 0.016, 10); },
  strap(b) { rod(b, 'dark', [-0.06, 0, 0], [0.06, 0, 0], 0.018, 10); },
  pad(b) { rod(b, 'pad', [-0.2, 0, 0], [0.2, 0, 0], 0.05); }, // machine roller
  hackpad(b) { // back pad + shoulder pads, attached to the chest
    box(b, 'pad', 0.42, 0.62, 0.08, 0, 0.12, -0.17);
    for (const s of [1, -1]) rod(b, 'pad', [s * 0.15, 0.36, -0.14], [s * 0.15, 0.36, 0.08], 0.045);
  },
  sled(b) { box(b, 'frame', 0.62, 0.05, 0.5, 0, -0.06, 0); box(b, 'pad', 0.56, 0.02, 0.44, 0, -0.03, 0); },
};
export function held(name, o) { const b = bag(); HELD[name](b, o); return toGroup(b); }

// ---------------- static props (world frame) ----------------
export const STATIC = {
  // Bench along z, head end toward -z. y: pad top; pz: hinge z; back: backrest raise (deg, negative = decline).
  bench(b, { y = 0.4, pz = -0.05, back = 0, z1 = 0.42, len = 0.85, x = 0, w = 0.3 } = {}) {
    const seat = z1 - pz;
    box(b, 'pad', w, 0.08, seat, x, y - 0.04, pz + seat / 2);
    const a = back * D2R;
    const cz = pz - Math.cos(a) * len / 2, cy = y - 0.04 + Math.sin(a) * len / 2;
    box(b, 'pad', w, 0.08, len, x, cy, cz, -back);
    box(b, 'frame', 0.08, y - 0.08, 0.08, x, (y - 0.08) / 2, z1 - 0.1);
    box(b, 'frame', 0.5, 0.05, 0.08, x, 0.025, z1 - 0.1);
    const fz = pz - Math.cos(a) * len * 0.8, fy = y - 0.08 + Math.sin(a) * len * 0.8;
    rod(b, 'frame', [x, 0.02, fz], [x, Math.max(0.1, fy - 0.05), fz], 0.04);
    box(b, 'frame', 0.5, 0.05, 0.08, x, 0.025, fz);
    if (Math.abs(back) > 5) rod(b, 'frame', [x, 0.05, pz], [x, fy - 0.05, fz], 0.03);
  },
  rack(b, { z = 0, h = 1.1, H = 1.6, x = 0.58 } = {}) {
    for (const s of [1, -1]) {
      box(b, 'frame', 0.07, H, 0.07, s * x, H / 2, z);
      box(b, 'frame', 0.08, 0.05, 0.6, s * x, 0.025, z);
      box(b, 'frame', 0.06, 0.05, 0.14, s * x, h, z + 0.06);
    }
  },
  smith(b, { z = 0, H = 2.1, x = 0.62 } = {}) {
    for (const s of [1, -1]) {
      box(b, 'frame', 0.08, H, 0.08, s * x, H / 2, z - 0.12); box(b, 'frame', 0.08, H, 0.08, s * x, H / 2, z + 0.12);
      box(b, 'frame', 0.1, 0.06, 0.5, s * x, 0.03, z); box(b, 'frame', 0.1, 0.06, 0.34, s * x, H, z);
      rod(b, 'frame', [s * (x - 0.07), 0.05, z], [s * (x - 0.07), H - 0.05, z], 0.012, 10);
    }
    box(b, 'frame', 2 * x, 0.07, 0.07, 0, H, z - 0.12);
  },
  pullupBar(b, { y = 2.05, z = 0, x = 0.62 } = {}) {
    rod(b, 'frame', [-x, y, z], [x, y, z], 0.018, 12);
    for (const s of [1, -1]) { box(b, 'frame', 0.07, y + 0.05, 0.07, s * x, (y + 0.05) / 2, z); box(b, 'frame', 0.08, 0.05, 0.7, s * x, 0.025, z); }
  },
  dipBars(b, { y = 1.12, x = 0.27, z = 0 } = {}) {
    for (const s of [1, -1]) {
      rod(b, 'frame', [s * x, y, z - 0.35], [s * x, y, z + 0.3], 0.02, 12);
      rod(b, 'frame', [s * x, 0, z - 0.3], [s * x, y, z - 0.3], 0.03);
      rod(b, 'frame', [s * x, 0, z + 0.25], [s * x, y, z + 0.25], 0.03);
      box(b, 'frame', 0.1, 0.05, 0.7, s * x, 0.025, z);
    }
  },
  // Cable column at (x, z); pulley height y.
  cable(b, { x = 0, z = 0.9, y = 1.9 } = {}) {
    box(b, 'frame', 0.36, 2.1, 0.08, x, 1.05, z + 0.12);
    box(b, 'frame', 0.5, 0.05, 0.5, x, 0.025, z + 0.05);
    box(b, 'blue', 0.22, 0.5, 0.1, x, 0.35, z + 0.12);
    rod(b, 'dark', [x, y, z - 0.03], [x, y, z + 0.08], 0.035);
  },
  box(b, { h = 0.4, x = 0, z = 0.35, w = 0.5, d = 0.4 } = {}) { box(b, 'pad', w, h, d, x, h / 2, z); },
  mat(b, { z0 = -0.9, z1 = 0.9, w = 0.6, x = 0 } = {}) { box(b, 'pad', w, 0.02, z1 - z0, x, 0.01, (z0 + z1) / 2); },
  ball(b, { c = [0, 0.32, 0], r = 0.32 } = {}) { ball(b, 'blue', c, r); },
  // inclined platform for a 45° leg press; feet meet sled at the given point
  legPress(b, { y = 0.42, z = -0.2 } = {}) {
    box(b, 'pad', 0.45, 0.08, 0.42, 0, y - 0.04, z + 0.05);
    box(b, 'pad', 0.45, 0.08, 0.6, 0, y + 0.2, z - 0.3, -60);
    box(b, 'frame', 0.1, y - 0.08, 0.1, 0, (y - 0.08) / 2, z);
    for (const s of [1, -1]) rod(b, 'frame', [s * 0.34, 0.12, z + 0.1], [s * 0.34, 1.3, z + 1.3], 0.035);
    box(b, 'frame', 0.9, 0.06, 1.7, 0, 0.03, z + 0.55);
    for (const s of [1, -1]) rod(b, 'frame', [s * 0.34, 0.03, z + 1.3], [s * 0.34, 1.3, z + 1.3], 0.04);
  },
  hack(b, { z = 0 } = {}) {
    box(b, 'frame', 0.7, 0.06, 0.55, 0, 0.05, z + 0.12, 14);
    for (const s of [1, -1]) rod(b, 'frame', [s * 0.32, 0.05, z - 0.3], [s * 0.32, 1.75, z - 0.75], 0.035);
    box(b, 'frame', 0.9, 0.06, 1.2, 0, 0.03, z - 0.2);
  },
  // seat + backrest facing +z (leg extension / seated machines)
  seat(b, { y = 0.48, z = -0.05, back = 0.65, lean = 12, w = 0.4 } = {}) {
    box(b, 'pad', w, 0.08, 0.44, 0, y - 0.04, z + 0.05);
    box(b, 'pad', w, back, 0.08, 0, y + back / 2, z - 0.22, -lean);
    box(b, 'frame', 0.1, y - 0.08, 0.1, 0, (y - 0.08) / 2, z);
    box(b, 'frame', 0.6, 0.05, 0.6, 0, 0.025, z);
  },
  column(b, { x = 0, z = -0.5, h = 1.6 } = {}) {
    box(b, 'frame', 0.32, h, 0.12, x, h / 2, z);
    box(b, 'blue', 0.2, 0.45, 0.1, x, 0.3, z);
    box(b, 'frame', 0.5, 0.05, 0.4, x, 0.025, z);
  },
  bike(b, { z = 0 } = {}) {
    rod(b, 'frame', [0, 0.05, z - 0.45], [0, 0.05, z + 0.5], 0.035);
    rod(b, 'frame', [0, 0.05, z - 0.2], [0, 0.6, z - 0.22], 0.04);
    box(b, 'pad', 0.24, 0.06, 0.28, 0, 0.66, z - 0.22);
    rod(b, 'frame', [0, 0.05, z + 0.4], [0, 1.0, z + 0.5], 0.04);
    rod(b, 'dark', [-0.22, 1.0, z + 0.5], [0.22, 1.0, z + 0.5], 0.02);
    rod(b, 'blue', [-0.03, 0.32, z + 0.38], [0.03, 0.32, z + 0.38], 0.22);
    rod(b, 'frame', [-0.08, 0.3, z], [0.08, 0.3, z], 0.05);
  },
  treadmill(b, { z = 0 } = {}) {
    box(b, 'pad', 0.62, 0.1, 1.6, 0, 0.08, z);
    box(b, 'dark', 0.5, 0.03, 1.5, 0, 0.14, z);
    for (const s of [1, -1]) rod(b, 'frame', [s * 0.3, 0.12, z + 0.72], [s * 0.3, 1.12, z + 0.82], 0.03);
    box(b, 'frame', 0.7, 0.1, 0.18, 0, 1.15, z + 0.85);
  },
  rod(b, { a, c, r = 0.035, k = 'frame' }) { rod(b, k, a, c, r); },
  wall(b, { z = 0.8, w = 1.3, h = 1.9 } = {}) { box(b, 'pad', w, h, 0.1, 0, h / 2, z); },
  slab(b, { a, c, w = 0.4, t = 0.08, k = 'pad', x = 0 }) { slab(b, k, a, c, w, t, x); },
  crossBench(b, { y = 0.42, z = -0.4, w = 0.9 } = {}) {
    box(b, 'pad', w, 0.08, 0.32, 0, y - 0.04, z);
    for (const s of [1, -1]) { box(b, 'frame', 0.07, y - 0.08, 0.07, s * (w / 2 - 0.1), (y - 0.08) / 2, z); box(b, 'frame', 0.08, 0.05, 0.4, s * (w / 2 - 0.1), 0.025, z); }
  },
  anchor(b, { p = [0, 0.1, 0.8] } = {}) { box(b, 'frame', 0.12, p[1] + 0.06, 0.12, p[0], (p[1] + 0.06) / 2, p[2]); },
  post(b, { x = 0, z = 0.9, h = 2.3 } = {}) { box(b, 'frame', 0.1, h, 0.1, x, h / 2, z); box(b, 'frame', 0.5, 0.05, 0.5, x, 0.025, z); },
};

export function buildStatic(list) {
  const b = bag();
  for (const [name, o] of list) STATIC[name](b, o);
  return toGroup(b);
}

// Dynamic rod between two points (cable, band, strap, lever arm): unit cylinder along +y, rescaled each frame.
const unitGeo = { cable: roundCyl(0.007, 1, 8).translate(0, 0.5, 0), band: roundCyl(0.013, 1, 10).translate(0, 0.5, 0), lever: roundCyl(0.03, 1, 14).translate(0, 0.5, 0) };
const lineMat = { cable: COL.dark, band: COL.blue, lever: COL.frame };
export function lineMesh(kind) { return outlined(unitGeo[kind], toon(lineMat[kind])); }
const _d = new THREE.Vector3();
export function setLine(mesh, a, c) {
  _d.subVectors(c, a);
  const l = _d.length();
  mesh.position.copy(a);
  if (l > 1e-5) mesh.quaternion.setFromUnitVectors(_y, _d.multiplyScalar(1 / l));
  mesh.scale.set(1, Math.max(l, 1e-4), 1);
}
