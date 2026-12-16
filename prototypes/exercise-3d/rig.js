// Toon mannequin: lathe-built rounded parts, inverted-hull outlines, flush muscle patches, two-bone IK.
import * as THREE from 'three';

export const COL = {
  upper: 0x8d9198, head: 0x9a9ea5, lower: 0x3d4046, hand: 0x3d4046,
  frame: 0xd8dbe0, pad: 0xb9bdc5, blue: 0x1f6fff, dark: 0x50545c,
  target: 0xff5a36, secondary: 0xffb199, line: 0x17191d,
};

// ---------- shared materials ----------
const grad = new THREE.DataTexture(new Uint8Array([105, 185, 255]), 3, 1, THREE.RedFormat);
grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
const toonCache = new Map();
export function toon(color) {
  let m = toonCache.get(color);
  if (!m) { m = new THREE.MeshToonMaterial({ color, gradientMap: grad }); toonCache.set(color, m); }
  return m;
}
// Screen-space inverted hull: back faces pushed out along the projected normal by a constant pixel width.
export const outlineMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { uWidth: { value: 2.4 }, uRes: { value: new THREE.Vector2(1, 1) }, uColor: { value: new THREE.Color(COL.line) } },
  vertexShader: `uniform float uWidth; uniform vec2 uRes;
    void main(){
      vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      vec2 n = (normalMatrix * normal).xy; float l = length(n);
      n = l > 1e-5 ? n / l : vec2(0.0);
      clip.xy += n * uWidth * clip.w * 2.0 / uRes;
      gl_Position = clip;
    }`,
  fragmentShader: `uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 1.0); }`,
});
export function outlined(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.add(new THREE.Mesh(geo, outlineMat));
  return m;
}

// ---------- profiles ----------
// Tapered capsule profile along +y: bottom cap (y0, r0), top cap (y1, r1). Returns dense [r, y] list, y increasing.
export function capsuleProfile(y0, r0, y1, r1, n = 10) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI / 2; pts.push([Math.max(1e-4, r0 * Math.cos(a)), y0 + r0 * Math.sin(a)]); }
  for (let i = 1; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push([Math.max(1e-4, r1 * Math.cos(a)), y1 + r1 * Math.sin(a)]); }
  return pts;
}
function radiusAt(prof, y) {
  if (y <= prof[0][1]) return prof[0][0];
  for (let i = 1; i < prof.length; i++) {
    if (y <= prof[i][1]) { const a = prof[i - 1], b = prof[i]; const k = (y - a[1]) / Math.max(1e-6, b[1] - a[1]); return a[0] + (b[0] - a[0]) * k; }
  }
  return prof[prof.length - 1][0];
}
export const lathe = (prof, seg = 28) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg);
function band(prof, ya, yb, phi0, phiLen, off) {
  const pts = [];
  for (let i = 0; i <= 10; i++) { const y = ya + (yb - ya) * i / 10; pts.push(new THREE.Vector2(radiusAt(prof, y) + off, y)); }
  return new THREE.LatheGeometry(pts, Math.max(4, Math.round(phiLen / 0.2)), phi0, phiLen);
}

// ---------- skeleton dimensions (metres, figure faces +z, left side = +x) ----------
export const DIM = {
  hip: [0.1, -0.05, 0], waist: 0.08, chest: 0.14, shoulder: [0.2, 0.24, 0], neck: 0.30,
  upper: 0.25, fore: 0.27, thigh: 0.36, shin: 0.36, ankle: 0.07,
};

const PROF = {
  pelvis: [[1e-4, -0.14], [0.08, -0.135], [0.13, -0.11], [0.158, -0.07], [0.166, -0.02], [0.164, 0.04], [0.155, 0.09], [1e-4, 0.1]],
  waist: [[1e-4, -0.03], [0.152, -0.02], [0.154, 0.06], [0.16, 0.14], [1e-4, 0.16]],
  chest: [[1e-4, -0.06], [0.12, -0.055], [0.16, -0.02], [0.18, 0.06], [0.195, 0.15], [0.195, 0.21], [0.18, 0.26], [0.14, 0.3], [0.075, 0.325], [1e-4, 0.33]],
  neck: capsuleProfile(-0.02, 0.055, 0.07, 0.052, 4),
  head: capsuleProfile(0.18, 0.18, 0.18, 0.18, 12),
  upper: capsuleProfile(-0.24, 0.066, 0.0, 0.084, 8),
  fore: capsuleProfile(-0.215, 0.052, -0.01, 0.066, 8),
  hand: capsuleProfile(-0.03, 0.058, 0.02, 0.058, 8),
  thigh: capsuleProfile(-0.35, 0.078, -0.01, 0.1, 8),
  shin: capsuleProfile(-0.34, 0.06, -0.01, 0.077, 8),
  shoe: capsuleProfile(-0.05, 0.065, 0.12, 0.07, 8),
};
const ZS = 0.72; // torso depth squash

// Muscle regions: part, y range, phi centre/width (deg, 0 = front, 90 = +x), mirrored for right side.
// Torso regions list both sides explicitly via `sym`.
const REG = {
  pectorals: [['chest', 0.11, 0.25, 34, 58, 'sym']],
  abs: [['waist', -0.02, 0.15, 0, 62], ['chest', -0.05, 0.08, 0, 62]],
  obliques: [['waist', -0.01, 0.15, 72, 38, 'sym'], ['chest', -0.04, 0.08, 74, 34, 'sym']],
  serratus: [['chest', 0.04, 0.16, 70, 30, 'sym']],
  lats: [['chest', 0.0, 0.2, 128, 46, 'sym']],
  trapezius: [['chest', 0.24, 0.33, 180, 150], ['neck', 0.0, 0.07, 180, 120]],
  rhomboids: [['chest', 0.1, 0.23, 180, 52]],
  lowerBack: [['waist', -0.02, 0.15, 180, 60], ['chest', -0.05, 0.06, 180, 60]],
  glutes: [['pelvis', -0.12, 0.03, 148, 56, 'sym']],
  hipFlexors: [['pelvis', -0.1, 0.0, 34, 34, 'sym']],
  neck: [['neck', -0.01, 0.1, 0, 300]],
  frontDelts: [['upper', -0.06, 0.06, 25, 70, 'L']],
  sideDelts: [['upper', -0.06, 0.06, 95, 70, 'L']],
  rearDelts: [['upper', -0.06, 0.06, 165, 70, 'L']],
  biceps: [['upper', -0.21, -0.07, 0, 110, 'L']],
  triceps: [['upper', -0.21, -0.07, 180, 120, 'L']],
  forearms: [['fore', -0.2, -0.02, 0, 340, 'L']],
  quads: [['thigh', -0.3, -0.05, 0, 120, 'L']],
  hamstrings: [['thigh', -0.3, -0.06, 180, 110, 'L']],
  adductors: [['thigh', -0.26, -0.05, -90, 60, 'L']],
  abductors: [['thigh', -0.2, -0.02, 90, 60, 'L']],
  calves: [['shin', -0.24, -0.05, 180, 120, 'L']],
  shins: [['shin', -0.3, -0.06, 0, 70, 'L']],
  hands: [['hand', 0, 0, 0, 0, 'whole']],
  feet: [['shoe', 0, 0, 0, 0, 'whole']],
};

const D2R = Math.PI / 180;
// ---------- scratch (no per-frame allocation) ----------
const _v = Array.from({ length: 12 }, () => new THREE.Vector3());
const _m = new THREE.Matrix4();
const _q = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
const QI = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const AX = new THREE.Vector3(1, 0, 0);

function basisQ(q, X, Y, Z) { _m.makeBasis(X, Y, Z); return q.setFromRotationMatrix(_m); }

export class Mannequin {
  constructor() {
    this.root = new THREE.Group();
    const R = this.root;
    this.pelvis = new THREE.Object3D(); R.add(this.pelvis);
    this.waist = new THREE.Object3D(); this.waist.position.y = DIM.waist; this.pelvis.add(this.waist);
    this.chest = new THREE.Object3D(); this.chest.position.y = DIM.chest; this.waist.add(this.chest);
    this.neck = new THREE.Object3D(); this.neck.position.y = DIM.neck; this.chest.add(this.neck);
    this.head = new THREE.Object3D(); this.head.position.y = 0.05; this.neck.add(this.head);
    this.parts = {};
    const add = (name, parent, prof, color, scale) => {
      const m = outlined(lathe(prof), toon(color));
      if (scale) m.scale.set(scale[0], scale[1], scale[2]);
      parent.add(m); this.parts[name] = this.parts[name] || []; this.parts[name].push(m);
      m.userData.prof = prof; return m;
    };
    add('pelvis', this.pelvis, PROF.pelvis, COL.lower, [1, 1, ZS]);
    add('waist', this.waist, PROF.waist, COL.upper, [1, 1, ZS]);
    add('chest', this.chest, PROF.chest, COL.upper, [1, 1, ZS]);
    add('neck', this.neck, PROF.neck, COL.upper, [1, 1, 0.95]);
    add('head', this.head, PROF.head, COL.head, [1, 1, 0.97]);
    this.limb = {};
    for (const s of ['L', 'R']) {
      const node = (n) => { const o = new THREE.Object3D(); R.add(o); this.limb[n + s] = o; return o; };
      add('upper', node('upper'), PROF.upper, COL.upper).userData.side = s;
      add('fore', node('fore'), PROF.fore, COL.upper).userData.side = s;
      add('hand', node('hand'), PROF.hand, COL.hand, [0.95, 1, 0.75]).userData.side = s;
      add('thigh', node('thigh'), PROF.thigh, COL.lower).userData.side = s;
      add('shin', node('shin'), PROF.shin, COL.lower).userData.side = s;
      const shoe = add('shoe', node('foot'), PROF.shoe, COL.lower, [1.05, 0.62, 0.78]);
      shoe.userData.side = s;
      shoe.rotation.x = Math.PI / 2; shoe.position.set(0, -0.028, 0.01); // capsule axis -> +z (toes)
    }
    this.side = {};
    for (const s of ['L', 'R']) this.side[s] = { upper: this.limb['upper' + s], fore: this.limb['fore' + s], hand: this.limb['hand' + s], thigh: this.limb['thigh' + s], shin: this.limb['shin' + s], foot: this.limb['foot' + s] };
    this.patches = [];
    // live state
    this.reach = { hL: 0, hR: 0, fL: 0, fR: 0 }; // IK miss distance
    this.hand = { L: new THREE.Vector3(), R: new THREE.Vector3() };
    this.ankle = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  }

  // hl: { region: 'target'|'secondary' }
  setHighlight(hl) {
    for (const p of this.patches) p.removeFromParent();
    this.patches.length = 0;
    for (const list of Object.values(this.parts)) for (const m of list) { if (m.userData.baseMat) m.material = m.userData.baseMat; }
    for (const [reg, kind] of Object.entries(hl)) {
      const color = kind === 'target' ? COL.target : COL.secondary;
      for (const [part, ya, yb, phc, phw, mode] of REG[reg] || []) {
        for (const mesh of this.parts[part] || []) {
          if (mode === 'whole') { mesh.userData.baseMat = mesh.userData.baseMat || mesh.material; mesh.material = toon(color); continue; }
          const side = mesh.userData.side;
          const centres = mode === 'sym' ? [phc, -phc] : mode === 'L' ? [side === 'R' ? -phc : phc] : [phc];
          for (const c of centres) {
            const w = phw * D2R, c0 = c * D2R;
            const border = new THREE.Mesh(band(mesh.userData.prof, ya - 0.008, yb + 0.008, c0 - w / 2 - 0.05, w + 0.1, 0.0035), outlineMat.userData.flat || (outlineMat.userData.flat = new THREE.MeshBasicMaterial({ color: COL.line })));
            const fill = new THREE.Mesh(band(mesh.userData.prof, ya, yb, c0 - w / 2, w, 0.006), toon(color));
            mesh.add(border, fill); this.patches.push(border, fill);
          }
        }
      }
    }
  }

  // Pose from a sampled channel vector (see anim.js CH layout). frames: { hL, hR, fL, fR } in 'w'|'c'|'p'.
  apply(c, frames, time, idle = 1) {
    const P = this.pelvis;
    P.position.set(c[0], c[1] + idle * 0.004 * Math.sin(time * 1.7), c[2]);
    P.quaternion.set(c[4], c[5], c[6], c[3]);
    // subtle idle sway (yaw) and breathing (spine pitch)
    _q[0].setFromAxisAngle(UP, idle * 0.012 * Math.sin(time * 0.55)); P.quaternion.premultiply(_q[0]);
    _q[1].set(c[8], c[9], c[10], c[7]);
    _q[2].copy(QI).slerp(_q[1], 0.5);
    _q[3].setFromAxisAngle(AX, idle * -0.018 * Math.sin(time * 1.7));
    this.waist.quaternion.copy(_q[2]).multiply(_q[3]);
    this.chest.quaternion.copy(_q[2]);
    _q[1].set(c[12], c[13], c[14], c[11]);
    _q[2].copy(QI).slerp(_q[1], 0.5);
    this.neck.quaternion.copy(_q[2]); this.head.quaternion.copy(_q[2]);
    this.root.updateMatrixWorld(true);

    this.arm('L', 1, c, 15, 27, frames.hL, c[43]);
    this.arm('R', -1, c, 18, 30, frames.hR, c[44]);
    this.leg('L', 1, c, 21, 33, frames.fL, c[39], c[41]);
    this.leg('R', -1, c, 24, 36, frames.fR, c[40], c[42]);
  }

  target(out, c, i, frame) {
    out.set(c[i], c[i + 1], c[i + 2]);
    if (frame === 'c') out.applyMatrix4(this.chest.matrixWorld);
    else if (frame === 'p') out.applyMatrix4(this.pelvis.matrixWorld);
    return out;
  }

  arm(s, sx, c, ti, pi, frame, wrist) {
    const L = this.side[s];
    const A = _v[0].set(DIM.shoulder[0] * sx, DIM.shoulder[1] + c[45], 0).applyMatrix4(this.chest.matrixWorld); // aux0: shoulder elevation (shrug)
    const T = this.target(_v[1], c, ti, frame);
    this.chest.getWorldQuaternion(_q[0]);
    const pole = _v[2].set(c[pi], c[pi + 1], c[pi + 2]).applyQuaternion(_q[0]);
    const miss = this.solve(A, T, pole, DIM.upper, DIM.fore, -1, L.upper, L.fore);
    if (s === 'L') this.reach.hL = miss; else this.reach.hR = miss;
    const H = L.hand;
    H.position.copy(_v[4]);
    H.quaternion.copy(L.fore.quaternion);
    if (wrist) { _q[1].setFromAxisAngle(AX, wrist * D2R); H.quaternion.multiply(_q[1]); }
    this.hand[s].copy(_v[4]);
  }

  leg(s, sx, c, ti, pi, frame, pitch, ground) {
    const L = this.side[s];
    const A = _v[0].set(DIM.hip[0] * sx, DIM.hip[1], 0).applyMatrix4(this.pelvis.matrixWorld);
    const T = this.target(_v[1], c, ti, frame);
    this.pelvis.getWorldQuaternion(_q[0]);
    const pole = _v[2].set(c[pi], c[pi + 1], c[pi + 2]).applyQuaternion(_q[0]);
    const miss = this.solve(A, T, pole, DIM.thigh, DIM.shin, 1, L.thigh, L.shin);
    if (s === 'L') this.reach.fL = miss; else this.reach.fR = miss;
    const F = L.foot;
    F.position.copy(_v[4]);
    this.ankle[s].copy(_v[4]);
    // ground-flat orientation: forward = pelvis front projected, falling back to pelvis feet-direction
    const fz = _v[5].set(0, 0, 1).applyQuaternion(_q[0]); fz.y = 0;
    const fy = _v[6].set(0, -1, 0).applyQuaternion(_q[0]); fy.y = 0;
    const k = Math.min(1, fz.length());
    fz.multiplyScalar(k).addScaledVector(fy, 1 - k);
    if (fz.lengthSq() < 1e-6) fz.set(0, 0, 1);
    fz.normalize();
    const X = _v[7].crossVectors(UP, fz);
    basisQ(_q[1], X, UP, fz);
    _q[2].copy(L.shin.quaternion);
    F.quaternion.copy(_q[2]).slerp(_q[1], ground);
    _q[3].setFromAxisAngle(AX, pitch * D2R);
    F.quaternion.multiply(_q[3]);
  }

  // Two-bone IK. side -1: segment front faces away from pole (arm), +1: toward pole (leg).
  // Writes reached end point into _v[4]; returns miss distance.
  solve(A, T, pole, l1, l2, side, upper, lower) {
    const dir = _v[3].subVectors(T, A);
    const dist = dir.length();
    const d = Math.min(Math.max(dist, Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-4);
    dir.multiplyScalar(1 / Math.max(dist, 1e-6));
    const perp = _v[8].copy(pole).addScaledVector(dir, -pole.dot(dir));
    if (perp.lengthSq() < 1e-8) perp.set(0, 0, 1).addScaledVector(dir, -dir.z);
    perp.normalize();
    const a = (l1 * l1 + d * d - l2 * l2) / (2 * d);
    const b = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const E = _v[9].copy(A).addScaledVector(dir, a).addScaledVector(perp, b);
    const Tr = _v[4].copy(A).addScaledVector(dir, d);
    // upper frame
    const Y = _v[10].subVectors(A, E).normalize();
    const Z = _v[11].copy(perp).multiplyScalar(side);
    Z.addScaledVector(Y, -Z.dot(Y)).normalize();
    const X = _v[5].crossVectors(Y, Z);
    upper.position.copy(A); basisQ(upper.quaternion, X, Y, Z);
    // lower frame shares the hinge axis X
    Y.subVectors(E, Tr).normalize();
    Z.crossVectors(X, Y);
    lower.position.copy(E); basisQ(lower.quaternion, X, Y, Z);
    return Math.max(0, dist - d);
  }

  // world-space node frames for attachments
  nodeFrame(name, outP, outQ) {
    const l = this.limb;
    switch (name) {
      case 'handL': outP.copy(this.hand.L); outQ.copy(l.handL.quaternion); break;
      case 'handR': outP.copy(this.hand.R); outQ.copy(l.handR.quaternion); break;
      case 'footL': outP.copy(this.ankle.L); outQ.copy(l.footL.quaternion); break;
      case 'footR': outP.copy(this.ankle.R); outQ.copy(l.footR.quaternion); break;
      case 'shinL': outP.copy(this.ankle.L); outQ.copy(l.shinL.quaternion); break;
      case 'shinR': outP.copy(this.ankle.R); outQ.copy(l.shinR.quaternion); break;
      case 'chest': this.chest.getWorldPosition(outP); this.chest.getWorldQuaternion(outQ); break;
      default: this.pelvis.getWorldPosition(outP); this.pelvis.getWorldQuaternion(outQ);
    }
  }
}
