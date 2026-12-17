// Pose -> channel vector, and a cyclic keyframe track sampled with quintic (stop) / cubic Hermite (pass-through) curves.
import * as THREE from 'three';

export const N = 49;
const QUAT = [3, 7, 11];
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _q = new THREE.Quaternion();
const D2R = Math.PI / 180;

const DEF = {
  root: [0, 0.83, 0], rot: [0, 0, 0], spine: [0, 0, 0], neck: [0, 0, 0],
  hL: [0.21, -0.26, 0.04], fL: [0.11, 0.075, 0.01],
  eL: [0.15, -0.6, -0.8], kL: [0.12, 0, 1],
  pitch: 0, ground: 1, wrist: 0, aux: [0, 0, 0, 0],
};
const mir = (v) => [-v[0], v[1], v[2]];
const pair = (v) => (Array.isArray(v) ? v : [v, v]);

function putQ(out, i, deg) {
  _e.set(deg[0] * D2R, deg[1] * D2R, deg[2] * D2R, 'YXZ');
  _q.setFromEuler(_e);
  out[i] = _q.w; out[i + 1] = _q.x; out[i + 2] = _q.y; out[i + 3] = _q.z;
}
const put3 = (out, i, v) => { out[i] = v[0]; out[i + 1] = v[1]; out[i + 2] = v[2]; };

// Pose fields: root, rot/spine/neck (deg pitch,yaw,roll), hL/hR, fL/fR (targets), eL/eR, kL/kR (pole dirs),
// pitch/ground/wrist (scalar or [L,R]), aux[4]. Missing right-side values mirror the left.
export function poseVec(src) {
  const p = { ...DEF };
  for (const k in src) if (src[k] !== undefined) p[k] = src[k];
  const out = new Float32Array(N);
  put3(out, 0, p.root);
  putQ(out, 3, p.rot); putQ(out, 7, p.spine); putQ(out, 11, p.neck);
  put3(out, 15, p.hL); put3(out, 18, p.hR || mir(p.hL));
  put3(out, 21, p.fL); put3(out, 24, p.fR || mir(p.fL));
  put3(out, 27, p.eL); put3(out, 30, p.eR || mir(p.eL));
  put3(out, 33, p.kL); put3(out, 36, p.kR || mir(p.kL));
  const pi = pair(p.pitch), g = pair(p.ground), w = pair(p.wrist);
  out[39] = pi[0]; out[40] = pi[1]; out[41] = g[0]; out[42] = g[1]; out[43] = w[0]; out[44] = w[1];
  for (let i = 0; i < 4; i++) out[45 + i] = p.aux[i] || 0;
  return out;
}

// keys: [{ t in [0,1), stop: bool, p: pose }], cyclic.
export class Track {
  constructor(keys) {
    this.t = keys.map((k) => k.t);
    this.stop = keys.map((k) => k.stop !== false);
    this.v = keys.map((k) => poseVec(k.p));
    const n = keys.length;
    // keep quaternion neighbours in one hemisphere (cyclic wrap handled at sample time)
    for (let i = 1; i < n; i++) for (const qi of QUAT) {
      const a = this.v[i - 1], b = this.v[i];
      if (a[qi] * b[qi] + a[qi + 1] * b[qi + 1] + a[qi + 2] * b[qi + 2] + a[qi + 3] * b[qi + 3] < 0) for (let j = 0; j < 4; j++) b[qi + j] = -b[qi + j];
    }
    this.m = keys.map((_, i) => {
      const m = new Float32Array(N);
      if (this.stop[i] || n < 3) return m;
      const ip = (i - 1 + n) % n, inx = (i + 1) % n;
      let dt = this.t[inx] - this.t[ip]; if (dt <= 0) dt += 1;
      const a = this.v[ip], b = this.v[inx];
      for (let c = 0; c < N; c++) m[c] = (b[c] - a[c]) / dt;
      for (const qi of QUAT) { // neighbour sign mismatch across the wrap: fall back to zero tangent
        const d = a[qi] * b[qi] + a[qi + 1] * b[qi + 1] + a[qi + 2] * b[qi + 2] + a[qi + 3] * b[qi + 3];
        if (d < 0) for (let j = 0; j < 4; j++) m[qi + j] = 0;
      }
      return m;
    });
  }

  sample(u, out) {
    const T = this.t, n = T.length;
    u -= Math.floor(u);
    let i = n - 1;
    for (let k = 0; k < n; k++) if (T[k] <= u) i = k;
    const j = (i + 1) % n;
    let dur = T[j] - T[i]; if (dur <= 0) dur += 1;
    let s = u - T[i]; if (s < 0) s += 1;
    s = Math.min(1, s / dur);
    const a = this.v[i], b = this.v[j], ma = this.m[i], mb = this.m[j];
    if (this.stop[i] && this.stop[j]) {
      const w = s * s * s * (s * (s * 6 - 15) + 10); // smootherstep: zero velocity and acceleration at holds
      for (let c = 0; c < N; c++) out[c] = a[c] + (b[c] - a[c]) * w;
      for (const qi of QUAT) this.fixQ(out, qi, a, b, w);
    } else {
      const s2 = s * s, s3 = s2 * s;
      const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
      for (let c = 0; c < N; c++) out[c] = h00 * a[c] + h10 * dur * ma[c] + h01 * b[c] + h11 * dur * mb[c];
      for (const qi of QUAT) this.fixQ(out, qi, a, b, h01);
    }
    for (const qi of QUAT) {
      const l = Math.hypot(out[qi], out[qi + 1], out[qi + 2], out[qi + 3]) || 1;
      for (let k = 0; k < 4; k++) out[qi + k] /= l;
    }
    return out;
  }

  // wrap segment whose endpoints sit in opposite hemispheres: redo that quaternion with a sign-corrected lerp
  fixQ(out, qi, a, b, w) {
    const d = a[qi] * b[qi] + a[qi + 1] * b[qi + 1] + a[qi + 2] * b[qi + 2] + a[qi + 3] * b[qi + 3];
    if (d >= 0) return;
    for (let k = 0; k < 4; k++) out[qi + k] = a[qi + k] * (1 - w) - b[qi + k] * w;
  }
}

// Standard rep: A (start) -> B (end) -> A, holds at both ends, eccentric slower than concentric.
// The rhythm of a coach demonstrating: a clear pause at each end (about half the rep together) and short,
// decisive moves between them, so the positions read and the movement never floats. At the 3.2 s default
// that is about 1 s at the top, 0.8 s at the bottom, 0.75 s down and 0.65 s up.
export const HOLD_A = 0.3, HOLD_B = 0.26, ECC = 0.54;
export function rep(A, B, { ecc = 'AB', holdA = HOLD_A, holdB = HOLD_B } = {}) {
  const move = 1 - holdA - holdB;
  const m1 = ecc === 'AB' ? move * ECC : move * (1 - ECC);
  const keys = [
    { t: 0, p: A }, { t: holdA, p: A },
    { t: holdA + m1, p: B }, { t: holdA + m1 + holdB, p: B },
  ];
  return withTempo(keys, holdA, m1, holdB, ecc);
}
// Where the rep's four parts start (hold at A, A to B, hold at B, B to A), so scene.js can stretch them to an
// exercise's tempo. ecc 'AB': A to B is the lowering.
function withTempo(keys, holdA, m1, holdB, ecc) {
  keys.tempo = { a: holdA, b: holdA + m1, c: holdA + m1 + holdB, ecc };
  return keys;
}
// Rep along a path: f(s) gives the pose at s in [0,1] (0 = start, 1 = end). Samples n pass-through keys each
// way so joints driven by angles travel in arcs, with holds at both ends and a slower eccentric.
export function arc(f, { ecc = 'AB', holdA = HOLD_A, holdB = HOLD_B, n = 4 } = {}) {
  const move = 1 - holdA - holdB, m1 = ecc === 'AB' ? move * ECC : move * (1 - ECC), m2 = move - m1;
  const ease = (x) => x * x * (3 - 2 * x);
  const keys = [{ t: 0, p: f(0) }, { t: holdA, p: f(0) }];
  for (let i = 1; i < n; i++) keys.push({ t: holdA + m1 * i / n, stop: false, p: f(ease(i / n)) });
  keys.push({ t: holdA + m1, p: f(1) }, { t: holdA + m1 + holdB, p: f(1) });
  for (let i = 1; i < n; i++) keys.push({ t: holdA + m1 + holdB + m2 * i / n, stop: false, p: f(ease(1 - i / n)) });
  return withTempo(keys, holdA, m1, holdB, ecc);
}
// Continuous loop through poses (no stops), evenly spaced.
export function loop(poses) { return poses.map((p, i) => ({ t: i / poses.length, stop: false, p })); }
