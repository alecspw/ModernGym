// Toon mannequin: lathe-built rounded parts, inverted-hull outlines, two-bone IK.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const COL = {
  upper: 0x8e9197, head: 0x8e9197, lower: 0x3a3c41, light: 0xadb0b7, hand: 0x3a3c41,
  // 'blue' is the accent slot: the fixed accent green of plates, dumbbells, bands and stacks
  frame: 0x979ba3, pad: 0xd3d6dc, blue: 0x84cc16, dark: 0x4b4f58,
  line: 0x1b1d22,
};

// ---------- shared materials ----------
const grad = new THREE.DataTexture(new Uint8Array([178, 232, 255]), 3, 1, THREE.RedFormat);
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
  m.castShadow = m.receiveShadow = true; // the outline hull does neither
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
export const lathe = (prof, seg = 28) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const D2R = Math.PI / 180;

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
  shoe: capsuleProfile(-0.05, 0.065, 0.05, 0.07, 8),
  toe: capsuleProfile(0.0, 0.066, 0.07, 0.066, 8),
};
const ZS = 0.72; // torso depth squash
// hand pieces (shared): fingers hang from the knuckles toward -Y, the thumb from its base
const HAND = {
  palm: new RoundedBoxGeometry(0.084, 0.084, 0.042, 2, 0.016),
  fingers: new RoundedBoxGeometry(0.078, 0.074, 0.03, 2, 0.013),
  thumb: new RoundedBoxGeometry(0.03, 0.058, 0.028, 2, 0.012).translate(0, -0.026, 0),
};
for (const g of Object.values(HAND)) g.userData.shared = true;
const HAND_CURL = { fist: 1.85, hook: 1.4, open: 0.4, flat: 0.05 }; // finger fold at the knuckles, radians

// ---------- scratch (no per-frame allocation) ----------
const _v = Array.from({ length: 12 }, () => new THREE.Vector3());
const _m = new THREE.Matrix4();
const _q = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
const QI = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const AX = new THREE.Vector3(1, 0, 0);

function basisQ(q, X, Y, Z) { _m.makeBasis(X, Y, Z); return q.setFromRotationMatrix(_m); }

// Wrist limits. The hand turns on the forearm by a swing (flexion / extension and side bend, the hand's long
// axis leaving the forearm's) and a twist about the forearm. A palm flat on the floor under a forearm leaning
// over it is the most a wrist goes (push-ups, planks); past it the hand would fold back unnaturally.
export const WRIST_SWING = 85, WRIST_SOFT = 65, WRIST_BEND = 70, WRIST_LAG = 0.06; // LAG: seconds the hand takes to follow a turn // degrees; BEND: the keyed flexion channel
const FLAT_FROM = 0.36, FLAT_SPAN = 0.28; // a free hand lies flat by the time its wrist is FLAT_FROM - FLAT_SPAN above the floor
const smooth01 = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const _w = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
// Swing and twist of hand orientation q relative to forearm foreQ (degrees)
export function wristAngles(foreQ, q) {
  const rel = _w[0].copy(foreQ).invert().multiply(q);
  const t = _w[1].set(0, rel.y, 0, rel.w); const tl = Math.hypot(t.y, t.w) || 1; t.y /= tl; t.w /= tl;
  const sw = _w[2].copy(rel).multiply(_w[1].clone().invert());
  return { swing: 2 * Math.acos(Math.min(1, Math.abs(sw.w))) / D2R, twist: Math.abs(2 * Math.atan2(t.y, t.w) / D2R) % 360 };
}
function clampWrist(foreQ, q) {
  // the swing eases into its limit (soft from WRIST_SOFT on) so a hand pressed toward it never stops dead;
  // the twist is the forearm's own pronation and supination (the forearm mesh does not turn) and is left as it is
  const rel = _w[0].copy(foreQ).invert().multiply(q);
  const t = _w[1].set(0, rel.y, 0, rel.w); const tl = Math.hypot(t.y, t.w) || 1; t.y /= tl; t.w /= tl;
  const sw = _w[2].copy(rel).multiply(_q[3].copy(t).invert());
  if (sw.w < 0) { sw.x = -sw.x; sw.y = -sw.y; sw.z = -sw.z; sw.w = -sw.w; }
  const sa = 2 * Math.acos(Math.min(1, sw.w)) / D2R;
  if (sa <= WRIST_SOFT) return q;
  const to = WRIST_SOFT + (WRIST_SWING - WRIST_SOFT) * Math.tanh((sa - WRIST_SOFT) / (WRIST_SWING - WRIST_SOFT));
  _q[3].copy(sw); sw.copy(QI).slerp(_q[3], to / sa);
  return q.copy(foreQ).multiply(sw).multiply(t);
}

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
    this.limb = {}; this.grip = {}; this.fing = {}; this.thumb = {}; this.toe = {};
    this.dt = 0; // seconds since the last pose (scene.js), 0 for a still pose
    this.wristRel = { L: new THREE.Quaternion(), R: new THREE.Quaternion() }; this.wristWarm = { L: false, R: false }; // the hand's last world turn
    this.flatDir = { L: new THREE.Vector3(0, 0, 1), R: new THREE.Vector3(0, 0, 1) }; // last way a flat hand's fingers pointed
    this.handShape = { L: 'open', R: 'open' }; this.handGrip = { L: 'neutral', R: 'neutral' }; // set by scene.js per exercise
    for (const s of ['L', 'R']) {
      const limb = s === 'L' ? COL.lower : COL.light; // near and far limbs read apart, as in a drawing
      const node = (n) => { const o = new THREE.Object3D(); R.add(o); this.limb[n + s] = o; return o; };
      add('upper', node('upper'), PROF.upper, limb).userData.side = s;
      add('fore', node('fore'), PROF.fore, limb).userData.side = s;
      // Hand: palm, fingers and thumb under a grip group that turns with the forearm (prone / neutral / supine);
      // the hand node itself keeps the forearm frame, which held implements read.
      const g = new THREE.Group(); node('hand').add(g); this.grip[s] = g;
      const palm = outlined(HAND.palm, toon(limb)); palm.position.y = 0.006; g.add(palm);
      const fing = new THREE.Group(); fing.position.y = -0.036; g.add(fing); this.fing[s] = fing;
      const fm = outlined(HAND.fingers, toon(limb)); fm.position.y = -0.036; fing.add(fm);
      const th = new THREE.Group(); g.add(th); this.thumb[s] = th;
      th.add(outlined(HAND.thumb, toon(limb)));
      add('thigh', node('thigh'), PROF.thigh, limb).userData.side = s;
      add('shin', node('shin'), PROF.shin, limb).userData.side = s;
      const shoe = add('shoe', node('foot'), PROF.shoe, limb, [1.05, 0.62, 0.78]);
      shoe.userData.side = s;
      shoe.rotation.x = Math.PI / 2; shoe.position.set(0, -0.028, 0.01); // capsule axis -> +z (toes)
      // toe box, hinged at the ball of the foot so it stays on the floor when the heel comes up
      const ball = new THREE.Group(); ball.position.set(0, -0.028, 0.041); this.limb['foot' + s].add(ball); this.toe[s] = ball;
      const toe = add('shoe', ball, PROF.toe, limb, [1.05, 0.62, 0.78]); toe.rotation.x = Math.PI / 2;
    }
    this.side = {};
    for (const s of ['L', 'R']) this.side[s] = { upper: this.limb['upper' + s], fore: this.limb['fore' + s], hand: this.limb['hand' + s], thigh: this.limb['thigh' + s], shin: this.limb['shin' + s], foot: this.limb['foot' + s] };
    // live state
    this.reach = { hL: 0, hR: 0, fL: 0, fR: 0 }; // IK miss distance
    this.lag = new THREE.Vector3(); // world offset of a point trailing the neck (scene.js spring); zero = no head bob
    this.hand = { L: new THREE.Vector3(), R: new THREE.Vector3() };
    this.ankle = { L: new THREE.Vector3(), R: new THREE.Vector3() };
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
    const lag = this.lag;
    if (lag.lengthSq() > 1e-8) { // head bob: the head tips toward where the body just was, and nods on vertical pushes
      _q[0].setFromAxisAngle(AX, Math.max(-0.24, Math.min(0.24, -lag.y * 3))); this.neck.quaternion.premultiply(_q[0]);
      const a = _v[0].crossVectors(UP, lag), l = a.length();
      if (l > 1e-5) {
        _q[0].setFromAxisAngle(a.multiplyScalar(1 / l), Math.min(0.24, l * 3));
        _q[1].copy(P.quaternion).multiply(this.waist.quaternion).multiply(this.chest.quaternion);
        _q[2].copy(_q[1]).invert().multiply(_q[0]).multiply(_q[1]); this.neck.quaternion.premultiply(_q[2]);
      }
    }
    this.root.updateMatrixWorld(true);

    this.arm('L', 1, c, 15, 27, frames.hL, c[43]);
    this.arm('R', -1, c, 18, 30, frames.hR, c[44]);
    this.leg('L', 1, c, 21, 33, frames.fL, c[39], c[41], c[46]);
    this.leg('R', -1, c, 24, 36, frames.fR, c[40], c[42], c[46]);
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
    if (wrist) { _q[1].setFromAxisAngle(AX, Math.max(-WRIST_BEND, Math.min(WRIST_BEND, wrist)) * D2R); H.quaternion.multiply(_q[1]); }
    this.hand[s].copy(_v[4]);
    this.shapeHand(s, sx, H, L.fore.quaternion);
  }

  leg(s, sx, c, ti, pi, frame, pitch, ground, turnout) { // turnout: toes out, degrees (aux[1])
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
    // Toes follow the pelvis' forward (fz) or, for a body lying down, the way its legs point (fy). Which one
    // depends on the lean: blending the two by length turned the feet backwards past ~55 degrees of lean.
    if (fz.dot(fy) >= 0) fz.add(fy); // leaning back or lying: both agree
    else if (_v[7].set(0, 1, 0).applyQuaternion(_q[0]).y < 0) fz.copy(fy); // bridged past flat: the pelvis' forward now points at the head
    else { // leaning forward: stay with the pelvis' forward until the body is all but prone
      const fl = fz.length(), k = Math.min(1, Math.max(0, (fl - 0.05) / 0.2));
      fz.multiplyScalar(fl > 1e-4 ? k / fl : 0).addScaledVector(fy, 1 - k);
    }
    if (fz.lengthSq() < 1e-6) fz.set(0, 0, 1);
    fz.normalize();
    if (turnout) fz.applyAxisAngle(UP, turnout * sx * D2R);
    const X = _v[7].crossVectors(UP, fz);
    basisQ(_q[1], X, UP, fz);
    _q[2].copy(L.shin.quaternion);
    F.quaternion.copy(_q[2]).slerp(_q[1], ground);
    _q[3].setFromAxisAngle(AX, pitch * D2R);
    F.quaternion.multiply(_q[3]);
    // heel up on a planted foot: the toes stay flat on the floor
    this.toe[s].rotation.x = pitch > 0 && ground > 0.5 ? -Math.min(pitch, 70) * D2R * ground : 0;
  }

  // Hand shape and forearm rotation. Hand-local axes: +Y toward the elbow, +Z the side the elbow bends to,
  // so a supinated palm faces +Z, a pronated one -Z, a neutral one the body's midline. 'flat' lays the
  // palm on the floor with the fingers pointing the way the body faces (push-ups, planks).
  shapeHand(s, sx, H, foreQ) {
    const shape = this.handShape[s], G = this.grip[s], th = this.thumb[s];
    // how flat the hand lies: 'flat' always, 'auto' (a free hand) as it nears the floor, so it settles onto it
    // over a few centimetres instead of snapping open -> flat
    // (only a hand that comes down onto the floor: under its elbow, the forearm leaning over it)
    const k = shape === 'flat' ? 1 : shape === 'auto' ? smooth01((FLAT_FROM - H.position.y) / FLAT_SPAN) * smooth01((-_v[5].set(0, -1, 0).applyQuaternion(foreQ).y - 0.15) / 0.35) : 0;
    const g = this.handGrip[s];
    G.quaternion.setFromAxisAngle(UP, g === 'underhand' ? 0 : g === 'overhand' ? Math.PI : -sx * Math.PI / 2);
    if (k > 0) {
      // the fingers point the way the body faces: square to the shoulders' line, so a planted hand holds still
      // while the body pikes, dips or rocks over it; with the shoulders tipped up (side plank) the chest's own
      // forward takes over, then the forearm's lean
      this.chest.getWorldQuaternion(_q[1]);
      const A = _v[5].set(1, 0, 0).applyQuaternion(_q[1]); A.y = 0;
      const a = A.length(), F = _v[5].set(-A.z, 0, A.x); // A x UP
      if (a < 0.7) {
        const C = _v[6].set(0, 0, 1).applyQuaternion(_q[1]); C.y = 0; const U = _v[7].set(0, 1, 0).applyQuaternion(_q[1]); U.y = 0; C.add(U);
        if (C.lengthSq() > 1e-6) F.addScaledVector(C.normalize(), 0.7 - a);
      }
      const fl = F.length();
      if (fl < 0.3) { const P = _v[6].set(0, -1, 0).applyQuaternion(foreQ); P.y = 0; if (P.lengthSq() > 1e-6) F.addScaledVector(P.normalize(), 0.3 - fl); }
      // and where even that is unclear, the way the fingers pointed last keeps them from flipping round
      const last = this.flatDir[s], fn = F.length()
      if (fn < 0.5) F.addScaledVector(last, (0.5 - fn) * 2)
      if (F.lengthSq() < 1e-6) F.set(0, 0, 1);
      last.copy(F.normalize());
      const Y = F.negate(), Z = _v[6].set(0, -1, 0), X = _v[7].crossVectors(Y, Z);
      basisQ(_q[2], X, Y, Z);
      H.quaternion.slerp(_q[2], k);
      G.quaternion.slerp(QI, k); G.position.set(0, -0.03 * k, 0);
    } else G.position.set(0, 0, 0);
    clampWrist(foreQ, H.quaternion);
    // over time (dt > 0: the scene animating) the hand eases into its turn instead of jumping to it, a quick spin of
    // the forearm included (the IK can roll it about its own axis); the wrist limits still hold
    const hw = this.wristRel[s], tq = H.quaternion;
    if (this.dt > 0 && this.wristWarm[s]) { if (hw.dot(tq) < 0) hw.set(-hw.x, -hw.y, -hw.z, -hw.w); hw.slerp(tq, 1 - Math.exp(-this.dt / WRIST_LAG)); clampWrist(foreQ, H.quaternion.copy(hw)); }
    hw.copy(H.quaternion);
    this.wristWarm[s] = true;
    const curl = HAND_CURL[shape === 'auto' ? 'open' : shape] ?? 0.4;
    this.fing[s].rotation.x = -(curl + (HAND_CURL.flat - curl) * k);
    if (shape === 'fist') { th.position.set(sx * 0.02, -0.012, 0.034); th.rotation.set(0, 0, -sx * 1.25); }
    else { th.position.set(sx * 0.042, 0.004, 0.012 * (1 - k)); th.rotation.set(0, 0, sx * (0.55 + 0.25 * k)); }
  }

  // Two-bone IK. side -1: segment front faces away from pole (arm), +1: toward pole (leg).
  // Writes reached end point into _v[4]; returns miss distance.
  // Soft IK: over the last `soft` metres of reach the limb eases toward straight instead of hitting it,
  // since the elbow or knee offset (sqrt) has an infinite slope at full extension and snapped there.
  solve(A, T, pole, l1, l2, side, upper, lower) {
    const dir = _v[3].subVectors(T, A);
    const dist = dir.length();
    const L = l1 + l2, soft = side < 0 ? 0.03 : 0.012, da = L - soft;
    const ds = dist > da ? da + soft * (1 - Math.exp(-(dist - da) / soft)) : dist;
    const d = Math.min(Math.max(ds, Math.abs(l1 - l2) + 1e-3), L - 1e-4);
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
      case 'kneeL': case 'kneeR': outP.copy(l['shin' + name.slice(-1)].position); outQ.copy(l['shin' + name.slice(-1)].quaternion); break;
      case 'elbowL': case 'elbowR': case 'foreL': case 'foreR': outP.copy(l['fore' + name.slice(-1)].position); outQ.copy(l['fore' + name.slice(-1)].quaternion); break;
      case 'chest': this.chest.getWorldPosition(outP); this.chest.getWorldQuaternion(outQ); break;
      default: this.pelvis.getWorldPosition(outP); this.pelvis.getWorldQuaternion(outQ);
    }
  }
}
