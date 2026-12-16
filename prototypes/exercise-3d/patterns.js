// Motion library: one function per movement pattern (names are the classifier contract).
// Each returns { keys, frames, props, held, lines, cam, period } for main.js.
// World: metres, floor y = 0, figure faces +z, its left = +x. Hand targets default to the chest frame ('c'),
// feet to world ('w'); 'p' = pelvis frame. Right side mirrors the left unless given.
import { rep, loop } from './anim.js';

const mir = (v) => [-v[0], v[1], v[2]];
const M = (...o) => Object.assign({}, ...o);

// ---------- base postures ----------
const STAND = { root: [0, 0.83, 0], fL: [0.11, 0.075, 0.01] };
const SEAT = { root: [0, 0.49, 0.02], fL: [0.15, 0.075, 0.42], kL: [0.15, 0.3, 1] };
const KNEEL = { root: [0, 0.46, 0], fL: [0.11, 0.08, -0.34], kL: [0.1, -0.7, 1], ground: 0, pitch: 90 };
const LIE = { root: [0, 0.115, 0], rot: [-90, 0, 0], fL: [0.12, 0.075, 0.38], kL: [0.1, 0, 1] };
const LIE_BENCH = { root: [0, 0.53, 0], rot: [-90, 0, 0], fL: [0.24, 0.075, 0.42], kL: [0.3, 0, 1] };
const SIDES = [0.21, -0.25, 0.05];
const SEAT_PROP = ['bench', { y: 0.36, pz: -0.17, back: 85, z1: 0.24, len: 0.62 }];
const FLAT_BENCH = ['bench', { y: 0.42, pz: 0.0, back: 0, z1: 0.36, len: 0.78 }];
// push-up top / bottom (hands world, feet world on toes)
const PUSH_TOP = { root: [0, 0.389, 0.069], rot: [69.5, 0, 0], neck: [-12, 0, 0], hL: [0.22, 0.05, 0.52], fL: [0.1, 0.12, -0.63], ground: 0, kL: [0, 0, 1], eL: [0.6, -0.4, -0.6] };
const HANG = { root: [0, 1.15, 0.0], aux: [0.03], hL: [0.33, 2.12, 0.04], fL: [0.09, -0.68, -0.1], kL: [0, 0, 1], ground: 0, pitch: 25, eL: [1, -0.3, 0.25] };
const BAR_Y = 2.12;

export function kind(eq = '') {
  eq = String(eq).toLowerCase();
  if (/smith/.test(eq)) return 'smith';
  if (/ez/.test(eq)) return 'ez';
  if (/barbell|trap bar/.test(eq)) return 'barbell';
  if (/dumbbell/.test(eq)) return 'dumbbell';
  if (/kettlebell/.test(eq)) return 'kettlebell';
  if (/cable/.test(eq)) return 'cable';
  if (/band/.test(eq)) return 'band';
  if (/suspension/.test(eq)) return 'suspension';
  if (/stability|bosu/.test(eq)) return 'ball';
  if (/medicine/.test(eq)) return 'medball';
  if (/plate/.test(eq)) return 'plate';
  if (/leverage|sled machine|machine/.test(eq)) return 'machine';
  return 'none';
}

// Held equipment for hand patterns. opts: uni, axis ('x'|'z'), both (one implement in both hands),
// anchor (cable pulley / band anchor, world), attach ('handle'|'bar'|'rope'), pivot (machine lever pivot, world, left side).
function hold(k, o = {}) {
  const r = { held: [], lines: [], hprops: [] };
  const sides = o.uni ? ['handL'] : ['handL', 'handR'];
  const per = (name, extra) => sides.forEach((n) => r.held.push({ name, node: n, axis: o.axis || 'x', ...extra }));
  switch (k) {
    case 'barbell': case 'smith': r.held.push({ name: 'barbell', node: 'hands' }); break;
    case 'ez': r.held.push({ name: 'ezbar', node: 'hands' }); break;
    case 'dumbbell': o.both ? r.held.push({ name: 'dumbbell', node: 'hands' }) : per('dumbbell'); break;
    case 'kettlebell': o.both ? r.held.push({ name: 'kettlebell', node: 'hands', off: [0, -0.02, 0] }) : per('kettlebell', { grav: true }); break;
    case 'plate': r.held.push({ name: 'plate', node: 'hands', rot: [0, 0, 0] }); break;
    case 'medball': r.held.push({ name: 'medball', node: 'hands' }); break;
    case 'cable': case 'band': case 'suspension': {
      const a = o.anchor || [0, 0.1, 0.7];
      const lk = k === 'cable' ? 'cable' : k === 'band' ? 'band' : 'cable';
      if (k === 'cable') r.hprops.push(['cable', { x: a[0], z: a[2], y: a[1] }]);
      if (k === 'cable' && Math.abs(a[0]) < 0.3 && a[2] > 0.25) r.cam = { az: 75 };
      else if (k === 'suspension') r.hprops.push(['post', { x: a[0], z: a[2] + 0.06, h: a[1] + 0.1 }]);
      else if (a[1] > 0.2) r.hprops.push(['post', { x: a[0], z: a[2] + 0.06, h: a[1] + 0.1 }]);
      const att = o.attach || (o.uni ? 'handle' : 'bar');
      if (o.uni || att === 'handle' || k === 'suspension') {
        for (const n of sides) {
          const an = n === 'handR' && Math.abs(a[0]) > 0.15 ? mir(a) : a;
          if (an !== a) r.hprops.push(k === 'cable' ? ['cable', { x: an[0], z: an[2], y: an[1] }] : ['post', { x: an[0], z: an[2] + 0.06, h: an[1] + 0.1 }]);
          r.held.push({ name: k === 'suspension' ? 'strap' : 'handle', node: n, axis: o.axis || 'x' }); r.lines.push({ kind: lk, from: an, to: n });
        }
      } else {
        r.held.push({ name: att === 'rope' ? 'rope' : 'bar', node: 'hands', o: { len: 0.45 } });
        r.lines.push({ kind: lk, from: a, to: 'hands' });
      }
      break;
    }
    case 'machine': // handles; a lever arm only when the pattern gives a pivot that stays clear of the body
      for (const n of sides) {
        r.held.push({ name: 'handle', node: n, axis: o.axis || 'x' });
        if (o.pivot) r.lines.push({ kind: 'lever', from: n === 'handL' ? o.pivot : mir(o.pivot), to: n });
      }
      break;
    default:
  }
  return r;
}

function lowerFor(params) {
  if (params.position === 'seated') return { pose: SEAT, props: [SEAT_PROP] };
  if (params.position === 'kneeling') return { pose: KNEEL, props: [] };
  return { pose: STAND, props: [] };
}

// Upper-body rep on a standing/seated/kneeling base. A, B: pose overrides. Unilateral: right arm keeps A.
function upper(params, A, B, o = {}) {
  const lo = o.lower || lowerFor(params);
  const h = hold(kind(params.equipment), { ...o.hold, uni: params.unilateral || o.hold?.uni });
  if (params.unilateral) B = { ...B, hR: A.hR || mir(A.hL || SIDES), eR: A.eR || (A.eL && mir(A.eL)) };
  return {
    keys: rep(M(lo.pose, o.base, A), M(lo.pose, o.base, B), { ecc: o.ecc || 'BA' }),
    props: [...lo.props, ...h.hprops, ...(o.props || [])], held: h.held, lines: h.lines, cam: o.cam || h.cam, frames: o.frames, period: o.period,
  };
}

const grip = (params, def = 'x') => (params.grip === 'neutral' ? 'z' : def);
// torso pad helper: slab behind the back of a torso pitched `pitch` deg, from t0 to t1 along the spine
function backPad(root, pitch, t0, t1, off = 0.15, w = 0.42) {
  const a = pitch * Math.PI / 180, ax = [Math.cos(a), Math.sin(a)], n = [Math.sin(a), -Math.cos(a)];
  const P = (t) => [0, root[1] + ax[0] * t + n[0] * off, root[2] + ax[1] * t + n[1] * off];
  return ['slab', { a: P(t0), c: P(t1), w }];
}

export const PATTERNS = {
  // ======================= legs =======================
  squat(params) {
    const k = kind(params.equipment);
    if (k === 'machine') { // hack squat
      const A = { root: [0, 0.82, -0.2], rot: [-20, 0, 0], neck: [10, 0, 0], fL: [0.14, 0.165, 0.18], kL: [0.3, 0, 1], hL: [0.2, 0.36, 0.08], eL: [0.4, -1, 0] };
      const B = { ...A, root: [0, 0.51, -0.12] };
      return { keys: rep(A, B, { ecc: 'AB' }), cam: { az: 60 },
        props: [['hack', { z: 0 }], ['box', { h: 0.09, w: 0.62, d: 0.5, z: 0.18 }]], held: [{ name: 'hackpad', node: 'chest' }] };
    }
    const A = { ...STAND, fL: [0.14, 0.075, 0.02], hL: SIDES };
    const B = { root: [0, 0.5, -0.17], rot: [38, 0, 0], spine: [-6, 0, 0], neck: [-22, 0, 0], fL: [0.15, 0.075, 0.02], kL: [0.35, 0, 1], hL: [0.16, 0.15, 0.48], eL: [0.3, -1, -0.2] };
    let h = { held: [], lines: [], hprops: [] };
    if (k === 'barbell' || k === 'smith' || k === 'ez') {
      A.hL = B.hL = [0.34, 0.29, -0.12]; A.eL = B.eL = [0.4, -1, -0.3]; h = hold('barbell');
      if (k === 'smith') { h.hprops.push(['smith', { z: -0.12 }]); B.root = [0, 0.5, -0.1]; B.rot = [22, 0, 0]; }
    } else if (k === 'dumbbell') { A.hL = B.hL = [0.24, -0.22, 0.04]; h = hold('dumbbell', { axis: 'z' }); }
    else if (k === 'kettlebell' || k === 'plate' || k === 'medball') { A.hL = B.hL = [0.07, 0.1, 0.24]; A.eL = B.eL = [0.3, -1, -0.2]; h = hold(k, { both: true }); }
    else if (k === 'cable' || k === 'band') { A.hL = B.hL = [0.07, 0.1, 0.24]; h = hold(k, { anchor: [0, 0.1, 0.75], attach: 'rope' }); }
    else if (k === 'ball') { h.hprops.push(['wall', { z: -0.5 }]); }
    return { keys: rep(A, B, { ecc: 'AB' }), ...h };
  },

  lunge(params) {
    const k = kind(params.equipment);
    const hands = k === 'barbell' || k === 'smith' ? [0.34, 0.29, -0.12] : k === 'dumbbell' || k === 'kettlebell' ? [0.24, -0.22, 0.04] : SIDES;
    const e = k === 'barbell' || k === 'smith' ? [0.4, -1, -0.3] : undefined;
    const A = { ...STAND, hL: hands, eL: e };
    const Mid = { root: [0, 0.8, 0.12], fL: [0.12, 0.22, 0.32], fR: [-0.11, 0.09, 0.0], pitch: [0, 10], ground: [0.4, 1], hL: hands, eL: e };
    const B = { root: [0, 0.5, 0.2], rot: [4, 0, 0], fL: [0.12, 0.075, 0.55], fR: [-0.12, 0.12, -0.22], pitch: [0, 45], hL: hands, eL: e, kL: [0.12, 0, 1] };
    const h = hold(k === 'smith' ? 'barbell' : k, { axis: 'z' });
    return { keys: [{ t: 0, p: A }, { t: 0.08, p: A }, { t: 0.28, stop: false, p: Mid }, { t: 0.5, p: B }, { t: 0.58, p: B }, { t: 0.8, stop: false, p: Mid }], period: 3.6, cam: { az: 55 }, ...h };
  },

  split_squat(params) {
    const k = kind(params.equipment);
    const hands = k === 'barbell' || k === 'smith' ? [0.34, 0.29, -0.12] : k === 'dumbbell' || k === 'kettlebell' ? [0.24, -0.22, 0.04] : SIDES;
    const e = k === 'barbell' || k === 'smith' ? [0.4, -1, -0.3] : undefined;
    const feet = { fL: [0.12, 0.075, 0.27], fR: [-0.12, 0.12, -0.28], pitch: [0, 45] };
    const A = { root: [0, 0.77, 0], ...feet, hL: hands, eL: e };
    const B = { root: [0, 0.5, 0.0], rot: [4, 0, 0], ...feet, hL: hands, eL: e };
    return { keys: rep(A, B, { ecc: 'AB' }), cam: { az: 60 }, ...hold(k === 'smith' ? 'barbell' : k, { axis: 'z' }) };
  },

  step_up(params) {
    const k = kind(params.equipment);
    const hands = k === 'dumbbell' || k === 'kettlebell' ? [0.24, -0.22, 0.04] : SIDES;
    const A = { root: [0, 0.83, -0.05], fL: [0.11, 0.475, 0.36], fR: [-0.11, 0.075, -0.05], hL: hands };
    const Mid = { root: [0, 1.06, 0.18], rot: [10, 0, 0], fL: [0.11, 0.475, 0.36], fR: [-0.11, 0.52, 0.12], pitch: [0, 25], ground: [1, 0.3], hL: hands };
    const B = { root: [0, 1.21, 0.31], fL: [0.11, 0.475, 0.36], fR: [-0.11, 0.475, 0.31], hL: hands };
    return { keys: [{ t: 0, p: A }, { t: 0.1, p: A }, { t: 0.3, stop: false, p: Mid }, { t: 0.46, p: B }, { t: 0.56, p: B }, { t: 0.78, stop: false, p: Mid }],
      props: [['box', { h: 0.4, z: 0.38, w: 0.55, d: 0.42 }]], period: 3.6, cam: { az: 55 }, ...hold(k, { axis: 'z' }) };
  },

  deadlift(params) {
    const k = kind(params.equipment);
    const A = { root: [0, 0.42, -0.21], rot: [60, 0, 0], spine: [5, 0, 0], neck: [-30, 0, 0], fL: [0.13, 0.075, 0.0], kL: [0.25, 0, 1], hL: [0.23, 0.17, 0.13], eL: [0.3, -0.3, -1] };
    const B = { root: [0, 0.83, -0.02], fL: [0.13, 0.075, 0.0], hL: [0.23, 0.77, 0.08], eL: [0.3, -0.3, -1] };
    let h;
    if (k === 'dumbbell' || k === 'kettlebell') { A.hL = [0.25, 0.22, 0.05]; B.hL = [0.24, 0.78, 0.04]; h = hold(k, { axis: 'z' }); }
    else if (k === 'cable' || k === 'band') h = hold(k, { anchor: [0, 0.05, 0.6] });
    else h = hold(k === 'none' || k === 'machine' ? 'barbell' : k === 'smith' ? 'barbell' : k);
    return { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 55 }, ...h };
  },

  romanian_deadlift(params) {
    const k = kind(params.equipment);
    const A = { root: [0, 0.83, -0.02], fL: [0.12, 0.075, 0.0], hL: [0.22, 0.77, 0.08], eL: [0.3, -0.3, -1] };
    const B = { root: [0, 0.76, -0.17], rot: [68, 0, 0], spine: [6, 0, 0], neck: [-22, 0, 0], fL: [0.12, 0.075, 0.0], kL: [0.2, 0, 1], hL: [0.22, 0.46, 0.17], eL: [0.3, -0.3, -1] };
    if (params.unilateral) { B.fR = [-0.1, 0.42, -0.55]; B.ground = [1, 0]; B.kR = [0, 0, 1]; }
    const h = k === 'dumbbell' || k === 'kettlebell' ? hold(k, { axis: 'z' }) : k === 'none' ? { held: [] } : hold(k === 'smith' ? 'barbell' : k);
    return { keys: rep(A, B, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 55 }, ...h };
  },

  good_morning(params) {
    const A = { ...STAND, fL: [0.13, 0.075, 0.01], hL: [0.34, 0.29, -0.12], eL: [0.4, -1, -0.3] };
    const B = { ...A, root: [0, 0.77, -0.16], rot: [68, 0, 0], spine: [5, 0, 0], neck: [-18, 0, 0], kL: [0.2, 0, 1] };
    const k = kind(params.equipment);
    return { keys: rep(A, B, { ecc: 'AB' }), cam: { az: 55 }, ...(k === 'barbell' || k === 'smith' ? hold('barbell') : {}) };
  },

  hip_thrust(params) {
    const k = kind(params.equipment);
    const floor = params.position === 'lying';
    if (floor) return PATTERNS.glute_bridge(params);
    const A = { root: [0, 0.24, -0.02], rot: [-50, 0, 0], neck: [20, 0, 0], fL: [0.15, 0.075, 0.45], kL: [0.3, 0, 1], hL: [0.26, -0.04, 0.17], eL: [0.6, -0.6, -0.4] };
    const B = { ...A, root: [0, 0.5, 0.1], rot: [-88, 0, 0], neck: [35, 0, 0] };
    if (k === 'none') { A.hL = B.hL = [0.2, 0.02, 0.12]; }
    return { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'p', hR: 'p' }, cam: { az: 70 },
      props: [['crossBench', { y: 0.42, z: -0.42 }]], ...(k === 'barbell' || k === 'smith' ? hold('barbell') : k === 'dumbbell' ? hold('dumbbell', { both: true }) : {}) };
  },

  glute_bridge(params) {
    const k = kind(params.equipment);
    const A = { ...LIE, fL: [0.13, 0.075, 0.36], hL: [0.3, 0.05, -0.15] };
    const B = { ...A, root: [0, 0.36, 0.0], rot: [-118, 0, 0], neck: [25, 0, 0] };
    const h = k === 'barbell' ? hold('barbell') : {};
    if (k === 'barbell') { A.hL = B.hL = [0.26, 0.0, 0.17]; }
    return { keys: rep(A, B, { ecc: 'BA' }), frames: k === 'barbell' ? { hL: 'p', hR: 'p' } : { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [['mat', { z0: -0.75, z1: 0.6 }]], ...h };
  },

  leg_press(params) {
    const root = [0, 0.52, -0.25], pitch = -50;
    const hip = [0.488, -0.212], d = [0.707, 0.707];
    const at = (t) => [0.14, hip[0] + d[0] * t, hip[1] + d[1] * t];
    const base = { root, rot: [pitch, 0, 0], neck: [20, 0, 0], kL: [0.25, 0, 1], pitch: -135, hL: [0.3, -0.28, 0.05] };
    const A = { ...base, fL: at(0.66) }, B = { ...base, fL: at(0.36) };
    const rail = (t) => [hip[0] + d[0] * t - 0.1, hip[1] + d[1] * t + 0.1];
    const props = [
      backPad(root, pitch, -0.12, 0.5, 0.15, 0.45),
      ['slab', { a: [0, 0.36, -0.42], c: [0, 0.36, -0.02], w: 0.45 }],
      ['box', { h: 0.3, w: 0.12, d: 0.12, z: -0.25 }],
      ...[1, -1].map((s) => ['rod', { a: [s * 0.36, ...rail(0.15)], c: [s * 0.36, ...rail(1.15)] }]),
      ...[1, -1].map((s) => ['rod', { a: [s * 0.36, 0.03, rail(1.15)[1]], c: [s * 0.36, ...rail(1.15)] }]),
      ['box', { h: 0.05, w: 0.86, d: 1.9, z: 0.3 }],
    ];
    return { keys: rep(A, B, { ecc: 'AB' }), cam: { az: 70, el: 14 }, props, held: [{ name: 'sled', node: 'feet', rot: [-135, 0, 0] }] };
  },

  leg_extension(params) {
    const base = { root: [0, 0.63, -0.05], rot: [-8, 0, 0], kL: [0, 0.3, 1], ground: 0, hL: [0.3, -0.22, 0.06] };
    const A = { ...base, fL: [0.12, 0.22, 0.33] }, B = { ...base, fL: [0.12, 0.51, 0.63] };
    return { keys: rep(A, B, { ecc: 'BA' }), cam: { az: 70 },
      props: [['seat', { y: 0.5, z: -0.05, back: 0.62, lean: 8 }], ['column', { x: -0.42, z: 0.05, h: 0.9 }]],
      held: [{ name: 'pad', node: 'shinL', off: [-0.11, 0.07, 0.09] }] };
  },

  leg_curl(params) {
    if (params.position === 'seated') {
      const base = { root: [0, 0.63, -0.05], rot: [-8, 0, 0], kL: [0, 0.3, 1], ground: 0, hL: [0.3, -0.22, 0.06] };
      const A = { ...base, fL: [0.12, 0.51, 0.63] }, B = { ...base, fL: [0.12, 0.18, 0.22] };
      return { keys: rep(A, B, { ecc: 'BA' }), cam: { az: 70 }, props: [['seat', { y: 0.5, z: -0.05, back: 0.62, lean: 8 }], ['column', { x: -0.42, z: 0.05, h: 0.9 }]],
        held: [{ name: 'pad', node: 'shinL', off: [-0.11, 0.07, -0.09] }] };
    }
    const base = { root: [0, 0.61, 0], rot: [90, 0, 0], neck: [-25, 0, 0], kL: [0.05, -1, 0.3], ground: 0, hL: [0.2, 0.47, 0.6], hR: [-0.2, 0.47, 0.6], eL: [0.6, -0.5, 0.4] };
    const A = { ...base, fL: [0.1, 0.58, -0.75] }, B = { ...base, fL: [0.1, 0.93, -0.32] };
    return { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 75 },
      props: [['bench', { y: 0.5, pz: 0.2, back: 0, z1: 0.66, len: 0.62 }]], held: [{ name: 'pad', node: 'shinL', off: [-0.1, 0.07, -0.09] }] };
  },

  calf_raise(params) {
    const k = kind(params.equipment);
    if (params.position === 'seated') {
      const A = { ...SEAT, fL: [0.13, 0.075, 0.4], kL: [0.15, 0.3, 1], hL: [0.18, 0.02, 0.36] };
      const B = { ...A, fL: [0.13, 0.15, 0.44], pitch: 36 };
      return { keys: rep(A, B, { ecc: 'BA' }), props: [SEAT_PROP], cam: { az: 60 } };
    }
    const hands = k === 'barbell' || k === 'smith' || k === 'machine' ? [0.34, 0.29, -0.12] : k === 'dumbbell' || k === 'kettlebell' ? [0.24, -0.22, 0.04] : SIDES;
    const e = hands[1] > 0 ? [0.4, -1, -0.3] : undefined;
    const A = { ...STAND, fL: [0.11, 0.075, 0.0], hL: hands, eL: e };
    const B = { ...A, root: [0, 0.91, 0.03], fL: [0.11, 0.155, 0.06], pitch: 38 };
    const h = k === 'smith' ? { ...hold('barbell'), props: [['smith', { z: -0.12 }]] } : k === 'machine' ? hold('barbell') : hold(k, { axis: 'z' });
    return { keys: rep(A, B, { ecc: 'BA' }), cam: { az: 70 }, ...h };
  },

  // ======================= chest / push =======================
  bench_press(params) {
    const k = kind(params.equipment);
    if (params.position === 'seated' || params.position === 'standing') { // chest press machine / standing cable press
      const A = { hL: [0.26, 0.2, 0.14], eL: [1, -0.3, -0.8] }, B = { hL: [0.2, 0.2, 0.5], eL: [1, -0.3, -0.8] };
      return upper(params, A, B, { ecc: 'BA', props: params.position === 'seated' ? [['seat', { y: 0.37, z: -0.06, back: 0.75, lean: 6 }]] : [],
        lower: params.position === 'seated' ? { pose: SEAT, props: [] } : undefined, hold: { pivot: [0.62, 1.15, -0.2], anchor: [0.6, 1.2, -0.6], attach: 'handle', uni: params.unilateral }, cam: { az: 55 } });
    }
    let base = LIE_BENCH, bench = FLAT_BENCH;
    if (params.incline === 'incline') { base = { ...LIE_BENCH, root: [0, 0.53, 0.0], rot: [-58, 0, 0] }; bench = ['bench', { y: 0.42, pz: -0.08, back: 32, z1: 0.32, len: 0.78 }]; }
    if (params.incline === 'decline') { base = { ...LIE_BENCH, root: [0, 0.6, 0.02], rot: [-104, 0, 0], fL: [0.2, 0.34, 0.5], ground: 0 }; bench = ['bench', { y: 0.5, pz: 0.06, back: -14, z1: 0.36, len: 0.8 }]; }
    const A = { ...base, hL: [0.27, 0.22, 0.49], eL: [1, -0.25, -0.6] };
    const B = { ...base, hL: [0.29, 0.16, 0.17], eL: [1, -0.25, -0.6] };
    let h;
    if (k === 'dumbbell' || k === 'kettlebell') h = hold(k, { axis: grip(params), uni: params.unilateral });
    else if (k === 'cable' || k === 'band') h = hold(k, { anchor: [0.65, 0.1, -0.1], attach: 'handle' });
    else if (k === 'smith') h = { ...hold('barbell'), props: [['smith', { z: -0.25 }]] };
    else if (k === 'barbell' || k === 'ez' || k === 'none' || k === 'machine') h = { ...hold(k === 'ez' ? 'ez' : 'barbell'), props: [['rack', { z: -0.42, h: 1.0, H: 1.25 }]] };
    else h = hold(k);
    if (params.unilateral) B.hR = A.hR = mir(A.hL);
    h.props = [bench, ...(h.props || [])];
    return { keys: rep(A, B, { ecc: 'AB' }), cam: { az: 62, el: 18 }, ...h };
  },

  chest_fly(params) {
    const k = kind(params.equipment);
    if (params.position === 'standing' || k === 'cable' || params.position === 'seated') {
      const seated = params.position === 'seated';
      const A = { rot: [seated ? 0 : 10, 0, 0], hL: [0.62, 0.24, 0.12], eL: [0.2, -0.5, -1] };
      const B = { rot: [seated ? 0 : 10, 0, 0], hL: [0.08, seated ? 0.2 : 0.02, 0.44], eL: [0.4, -0.4, -1] };
      return upper(params, A, B, { ecc: 'BA', lower: seated ? { pose: SEAT, props: [['seat', { y: 0.37, z: -0.06, back: 0.75, lean: 4 }]] } : { pose: { ...STAND, fL: [0.14, 0.075, 0.01] }, props: [] },
        hold: { anchor: [0.85, 1.85, -0.1], attach: 'handle', axis: 'z' } });
    }
    const A = { ...LIE_BENCH, hL: [0.1, 0.22, 0.48], eL: [0.3, 0, -1] };
    const B = { ...LIE_BENCH, hL: [0.66, 0.2, 0.0], eL: [0.3, 0, -1] };
    return { keys: rep(A, B, { ecc: 'AB' }), cam: { az: 62, el: 18 }, props: [FLAT_BENCH], ...hold(k === 'none' ? 'dumbbell' : k, { axis: 'z' }) };
  },

  push_up(params) {
    const B = { ...PUSH_TOP, root: [0, 0.17, 0.118], rot: [86.3, 0, 0] };
    const props = kind(params.equipment) === 'ball' ? [] : [['mat', { z0: -0.85, z1: 0.75 }]];
    return { keys: rep(PUSH_TOP, B, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props };
  },

  dip(params) {
    if (params.position === 'seated' || kind(params.equipment) === 'none' && params.position !== 'hanging' && params.position !== 'standing') {
      // bench dip: hands on bench behind, heels on floor
      const A = { root: [0, 0.48, 0.12], fL: [0.12, 0.075, 0.68], kL: [0.1, 0, 1], hL: [0.2, 0.44, -0.05], hR: [-0.2, 0.44, -0.05], eL: [0.1, -0.2, -1], neck: [-5, 0, 0] };
      const B = { ...A, root: [0, 0.24, 0.14] };
      return { keys: rep(A, B, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, props: [['bench', { y: 0.42, pz: -0.1, back: 0, z1: 0.0, len: 0.5, x: 0 }]], cam: { az: 70 } };
    }
    const A = { root: [0, 1.17, -0.02], rot: [8, 0, 0], hL: [0.27, 1.14, 0.02], fL: [0.09, -0.42, -0.32], kL: [0, 0, 1], ground: 0, pitch: 20, eL: [0.1, -0.2, -1] };
    const B = { ...A, root: [0, 0.86, 0.0], rot: [22, 0, 0] };
    return { keys: rep(A, B, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, props: [['dipBars', { y: 1.12 }]], cam: { az: 60 } };
  },

  // ======================= shoulders =======================
  overhead_press(params) {
    const k = kind(params.equipment);
    const db = k === 'dumbbell' || k === 'kettlebell';
    const A = db ? { hL: [0.3, 0.34, 0.05], eL: [1, -0.6, 0] } : { hL: [0.24, 0.32, 0.2], eL: [0.4, -1, 0.6] };
    const B = db ? { hL: [0.2, 0.74, 0.03], eL: [1, -0.6, 0], aux: [0.03] } : { hL: [0.24, 0.75, 0.09], eL: [0.4, -1, 0.6], aux: [0.04] };
    const lower = params.position === 'seated' ? { pose: SEAT, props: [['bench', { y: 0.36, pz: -0.17, back: 85, z1: 0.24, len: 0.78 }]] } : undefined;
    const r = upper(params, A, B, { ecc: 'BA', lower, hold: { axis: grip(params), pivot: [0.35, 1.0, -0.3], anchor: [0, 0.1, -0.05] },
      props: k === 'smith' ? [['smith', { z: 0.12 }]] : [] });
    if (!db) { // bar travels in front of the face, then back over the head
      const [a0, a1, b0, b1] = r.keys, mid = { ...a0.p, hL: [0.24, 0.55, 0.28], hR: [-0.24, 0.55, 0.28] };
      if (params.unilateral) mid.hR = a0.p.hR;
      r.keys = [a0, a1, { t: (a1.t + b0.t) / 2, stop: false, p: mid }, b0, b1, { t: (b1.t + 1) / 2, stop: false, p: mid }];
    }
    return r;
  },

  lateral_raise(params) {
    const A = { hL: [0.22, -0.23, 0.06], eL: [0, 0.2, -1] }, B = { hL: [0.66, 0.19, 0.06], eL: [0, 0.2, -1] };
    return upper(params, A, B, { ecc: 'BA', hold: { axis: 'z', anchor: [-0.6, 0.08, 0.1], attach: 'handle', pivot: [0.25, 1.05, -0.2] } });
  },

  front_raise(params) {
    const k = kind(params.equipment);
    const both = k === 'plate' || k === 'medball' || k === 'barbell' || k === 'ez';
    const x = k === 'plate' || k === 'medball' ? 0.12 : 0.17;
    const A = { hL: [x, -0.22, 0.13], eL: [0.4, -0.3, -1] }, B = { hL: [x, 0.26, 0.5], eL: [0.4, -0.3, -1] };
    return upper(params, A, B, { ecc: 'BA', hold: { axis: 'x', both, anchor: [0, 0.08, -0.15] } });
  },

  rear_delt_fly(params) {
    if (params.position === 'seated' && kind(params.equipment) === 'machine') { // reverse pec deck
      const A = { hL: [0.1, 0.2, 0.46], eL: [0.4, -0.3, -1] }, B = { hL: [0.62, 0.22, 0.02], eL: [0.4, -0.3, -1] };
      return upper(params, A, B, { lower: { pose: SEAT, props: [['seat', { y: 0.37, z: -0.06, back: 0.75, lean: 4 }]] }, hold: { axis: 'z' } });
    }
    const base = { root: [0, 0.78, -0.12], rot: [62, 0, 0], spine: [10, 0, 0], neck: [-18, 0, 0], fL: [0.13, 0.075, 0.02], kL: [0.2, 0, 1] };
    const A = { ...base, hL: [0.14, 0.12, 0.46], eL: [0.3, 0.3, -1] }, B = { ...base, hL: [0.66, 0.24, 0.08], eL: [0.3, 0.3, -1] };
    return upper(params, A, B, { lower: { pose: {}, props: [] }, hold: { axis: 'z', anchor: [-0.8, 1.6, 0.4], attach: 'handle' } });
  },

  upright_row(params) {
    const A = { hL: [0.1, -0.22, 0.14], eL: [1, 0.4, -0.4] }, B = { hL: [0.12, 0.26, 0.14], eL: [1, 0.4, -0.4] };
    return upper(params, A, B, { hold: { axis: 'x', anchor: [0, 0.08, 0.6] } });
  },

  shrug(params) {
    const A = { hL: [0.22, -0.24, 0.05], eL: [0.1, -0.5, -1] }, B = { hL: [0.22, -0.17, 0.05], eL: [0.1, -0.5, -1], aux: [0.07] };
    const k = kind(params.equipment);
    if (k === 'barbell' || k === 'smith' || k === 'ez') { A.hL = [0.2, -0.24, 0.12]; B.hL = [0.2, -0.17, 0.12]; }
    return upper(params, A, B, { hold: { axis: 'z', anchor: [0, 0.05, 0.1] }, props: k === 'smith' ? [['smith', { z: 0.12 }]] : [] });
  },

  // ======================= back / pull =======================
  bent_over_row(params) {
    const k = kind(params.equipment);
    if (params.unilateral) { // one-arm row braced on a bench: left arm rows, right hand on bench
      const base = { root: [0, 0.76, -0.14], rot: [60, 0, 0], spine: [6, 0, 0], neck: [-20, 0, 0], fL: [0.14, 0.075, -0.05], fR: [-0.13, 0.075, 0.12], kL: [0.2, 0, 1], hR: [-0.2, 0.53, 0.45], eR: [-0.3, -0.5, -1] };
      const A = { ...base, hL: [0.2, -0.04, 0.42], eL: [0.2, 0.5, -1] }, B = { ...base, hL: [0.22, -0.02, 0.05], eL: [0.2, 0.5, -1] };
      return { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'c', hR: 'w' }, cam: { az: 50 }, props: [['box', { h: 0.5, w: 0.36, d: 0.6, x: -0.22, z: 0.48 }]],
        ...hold(k === 'none' ? 'dumbbell' : k, { uni: true, axis: 'z', anchor: [0.2, 0.05, 0.7] }) };
    }
    const base = { root: [0, 0.76, -0.14], rot: [48, 0, 0], spine: [8, 0, 0], neck: [-18, 0, 0], fL: [0.13, 0.075, 0.02], kL: [0.2, 0, 1] };
    const A = { ...base, hL: [0.2, -0.02, 0.4], eL: [0.25, 0.5, -1] }, B = { ...base, hL: [0.22, -0.02, 0.06], eL: [0.25, 0.5, -1] };
    return upper(params, A, B, { lower: { pose: {}, props: [] }, hold: { axis: grip(params, k === 'dumbbell' ? 'z' : 'x'), anchor: [0, 0.08, 0.7] } });
  },

  seated_row(params) {
    const k = kind(params.equipment);
    const base = { root: [0, 0.49, 0.0], fL: [0.13, 0.3, 0.62], pitch: -70, kL: [0.2, 0.3, 1] };
    const A = { ...base, rot: [14, 0, 0], hL: [0.06, 0.1, 0.5], eL: [0.15, -0.2, -1] }, B = { ...base, rot: [-4, 0, 0], hL: [0.1, -0.04, 0.17], eL: [0.15, -0.2, -1] };
    const props = [['bench', { y: 0.36, pz: -0.2, back: 0, z1: 0.26, len: 0.2 }], ['slab', { a: [0, 0.05, 0.75], c: [0, 0.5, 0.62], w: 0.42 }]];
    let h;
    if (k === 'machine') h = hold('machine', { pivot: [0.25, 0.2, 0.9], axis: 'z' });
    else if (k === 'band') h = hold('band', { anchor: [0, 0.3, 0.75], attach: 'handle' });
    else h = { held: [{ name: 'handle', node: 'hands', o: {} }], lines: [{ kind: 'cable', from: [0, 0.35, 0.95], to: 'hands' }], props: [['cable', { x: 0, z: 0.95, y: 0.35 }]] };
    return { keys: rep(A, B, { ecc: 'BA' }), cam: { az: 65 }, ...h, props: [...props, ...(h.props || [])] };
  },

  pulldown(params) {
    const A = { hL: [0.36, 0.73, 0.1], eL: [0.6, -1, -0.3] }, B = { hL: [0.36, 0.3, 0.15], eL: [0.6, -1, -0.3] };
    const base = { rot: [-10, 0, 0] };
    const lower = { pose: { ...SEAT, fL: [0.15, 0.075, 0.38] }, props: [['bench', { y: 0.36, pz: -0.2, back: 0, z1: 0.26, len: 0.2 }], ['rod', { a: [0, 0.6, 0.5], c: [0, 2.35, 0.5], r: 0.05 }], ['rod', { a: [0, 2.35, 0.5], c: [0, 2.35, 0.05], r: 0.04 }], ['rod', { a: [-0.25, 0.62, 0.34], c: [0.25, 0.62, 0.34], r: 0.05, k: 'pad' }], ['column', { z: 0.62, h: 0.7 }]] };
    const r = upper({ ...params, equipment: 'none' }, A, B, { base, lower });
    r.held = [{ name: 'bar', node: 'hands', o: { len: 1.0 } }]; r.cam = { az: 75 }; r.lines = [{ kind: 'cable', from: [0, 2.3, 0.08], to: 'hands' }];
    return r;
  },

  pull_up(params) {
    const B = { ...HANG, root: [0, 1.5, -0.03], rot: [-14, 0, 0], aux: [0], neck: [-10, 0, 0] };
    const props = [['pullupBar', { y: BAR_Y, z: 0.04 }]];
    if (params.position === 'lying' || kind(params.equipment) === 'suspension') { // inverted row under a low bar
      // straight body pivoting about the heels: A arms long under the bar, B chest up to it
      const A = { root: [0, 0.31, 0.29], rot: [-72, 0, 0], hL: [0.3, 0.95, -0.15], fL: [0.1, 0.075, 1.0], ground: 0, eL: [1, -0.3, -0.2], kL: [0, 0, 1] };
      const Bq = { ...A, root: [0, 0.53, 0.39], rot: [-53.5, 0, 0] };
      return { keys: rep(A, Bq, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, props: [['pullupBar', { y: 0.95, z: -0.15 }]], cam: { az: 70 } };
    }
    return { keys: rep(HANG, B, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, props, cam: { az: 30, el: 8 } };
  },

  pullover(params) {
    const A = { ...LIE_BENCH, hL: [0.05, 0.3, 0.5], eL: [0.8, -0.2, -0.4] }, B = { ...LIE_BENCH, hL: [0.06, 0.74, -0.08], eL: [0.8, -0.2, -0.4] };
    const k = kind(params.equipment);
    return { keys: rep(A, B, { ecc: 'AB' }), cam: { az: 70, el: 16 }, props: [FLAT_BENCH], ...hold(k === 'none' ? 'dumbbell' : k, { both: true }) };
  },

  // ======================= arms =======================
  biceps_curl(params) {
    const k = kind(params.equipment);
    const A = { hL: [0.21, -0.25, 0.07], eL: [0.05, -1, -0.25] }, B = { hL: [0.2, 0.19, 0.17], eL: [0.05, -1, -0.25] };
    if (k === 'barbell' || k === 'ez') { A.hL = [0.19, -0.25, 0.09]; B.hL = [0.19, 0.18, 0.18]; }
    return upper(params, A, B, { ecc: 'BA', hold: { axis: grip(params), anchor: [0, 0.1, 0.6], pivot: [0.2, 0.95, 0.35] } });
  },

  wrist_curl(params) {
    const base = { ...SEAT, rot: [28, 0, 0], neck: [-15, 0, 0], hL: [0.13, 0.55, 0.44], eL: [0, -1, -0.2] };
    const A = { ...base, wrist: -45 }, B = { ...base, wrist: 40 };
    const k = kind(params.equipment);
    return { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, props: [SEAT_PROP], period: 2.6, cam: { az: 60 }, ...hold(k === 'none' ? 'dumbbell' : k, { axis: 'x' }) };
  },

  triceps_extension(params) {
    const k = kind(params.equipment);
    if (params.position === 'lying') { // skull crusher
      const A = { ...LIE_BENCH, hL: [0.15, 0.26, 0.5], eL: [0.1, -0.5, 1] }, B = { ...LIE_BENCH, hL: [0.14, 0.47, 0.16], eL: [0.1, -0.5, 1] };
      return { keys: rep(A, B, { ecc: 'AB' }), cam: { az: 65, el: 16 }, props: [FLAT_BENCH], ...hold(k === 'barbell' ? 'ez' : k === 'none' ? 'ez' : k, { axis: 'x' }) };
    }
    const both = k !== 'cable' && !params.unilateral;
    const x = both ? 0.05 : 0.12;
    const A = { hL: [x, 0.44, -0.15], eL: [0.2, 1, 0.5] }, B = { hL: [x, 0.74, 0.02], eL: [0.2, 1, 0.5] };
    return upper(params, A, B, { ecc: 'AB', hold: { both, axis: 'x', anchor: [0, 0.2, -0.6], attach: 'rope' } });
  },

  triceps_pushdown(params) {
    const A = { rot: [8, 0, 0], hL: [0.13, 0.1, 0.25], eL: [0.05, -1, -0.4] }, B = { rot: [8, 0, 0], hL: [0.15, -0.24, 0.12], eL: [0.05, -1, -0.4] };
    const k = kind(params.equipment);
    return upper(params, A, B, { ecc: 'BA', hold: { anchor: [0, 1.95, 0.42], attach: 'bar', pivot: [0.25, 1.0, 0.45] }, ...(k === 'none' ? {} : {}) });
  },

  triceps_kickback(params) {
    const base = { root: [0, 0.76, -0.12], rot: [50, 0, 0], spine: [10, 0, 0], neck: [-18, 0, 0], fL: [0.13, 0.075, 0.02], kL: [0.2, 0, 1] };
    const A = { ...base, hL: [0.2, -0.135, 0.25], eL: [0, 0.5, -1] }, B = { ...base, hL: [0.19, -0.25, 0.03], eL: [0, 0.5, -1] };
    return upper(params, A, B, { lower: { pose: {}, props: [] }, hold: { axis: 'z', anchor: [0, 0.1, 0.7], attach: 'handle' } });
  },

  // ======================= core =======================
  crunch(params) {
    const A = { ...LIE, hL: [0.15, 0.48, 0.03], eL: [1, 0, 0.3] }, B = { ...A, spine: [38, 0, 0], neck: [15, 0, 0] };
    return { keys: rep(A, B, { ecc: 'BA' }), cam: { az: 70 }, props: [['mat', { z0: -0.75, z1: 0.6 }]] };
  },

  sit_up(params) {
    const A = { ...LIE, hL: [0.12, 0.18, 0.15], hR: [-0.12, 0.18, 0.15], eL: [0.5, -1, 0] };
    const B = { ...A, root: [0, 0.14, 0.02], rot: [-25, 0, 0], spine: [20, 0, 0], neck: [10, 0, 0] };
    return { keys: rep(A, B, { ecc: 'BA' }), cam: { az: 70 }, props: [['mat', { z0: -0.75, z1: 0.6 }]] };
  },

  leg_raise(params) {
    const legsDown = [0.1, -0.74, 0.03], legsUp = [0.1, -0.08, 0.68];
    if (params.position === 'hanging') {
      return { keys: rep({ ...HANG, fL: legsDown, pitch: 0 }, { ...HANG, fL: legsUp, pitch: 0 }, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, props: [['pullupBar', { y: BAR_Y, z: 0.04 }]], cam: { az: 60, el: 8 } };
    }
    if (params.position === 'standing') {
      const A = { ...STAND, fL: [0.1, -0.76, 0.02], fR: [-0.11, -0.76, 0.02], hL: SIDES };
      const B = { ...A, fL: [0.1, -0.42, 0.38], ground: [0, 1] };
      return { keys: rep(A, B, { ecc: 'BA' }), frames: { fL: 'p', fR: 'p' }, cam: { az: 60 } };
    }
    const A = { ...LIE, fL: legsDown, ground: 0, hL: [0.3, -0.18, -0.06] }, B = { ...A, fL: legsUp };
    return { keys: rep(A, B, { ecc: 'BA' }), frames: { fL: 'p', fR: 'p' }, cam: { az: 70 }, props: [['mat', { z0: -0.75, z1: 0.9 }]] };
  },

  plank() {
    const A = { root: [0, 0.245, 0.109], rot: [80.6, 0, 0], neck: [-15, 0, 0], hL: [0.15, 0.05, 0.83], fL: [0.1, 0.12, -0.65], ground: 0, kL: [0, 0, 1], eL: [0.2, 0, 1] };
    const B = { ...A, root: [0, 0.255, 0.109], rot: [79.8, 0, 0] };
    return { keys: rep(A, B), frames: { hL: 'w', hR: 'w' }, period: 4.5, cam: { az: 70 }, props: [['mat', { z0: -0.85, z1: 0.95 }]] };
  },

  side_plank() {
    const A = { root: [0, 0.394, 0], rot: [0, 0, -76], hL: [0.5, 0.05, 0.27], hR: [-0.18, 0.06, 0.03], eL: [1, -0.2, 0.2], eR: [-1, 0, 0],
      fL: [-0.72, 0.125, 0], fR: [-0.76, 0.3, 0.02], ground: 0, kL: [0, 0, 1], kR: [0, 0, 1], neck: [0, 0, 10] };
    const B = { ...A, root: [0, 0.405, 0] };
    return { keys: rep(A, B), frames: { hL: 'w', hR: 'p' }, period: 4.5, cam: { az: 0, el: 14 }, props: [['mat', { z0: -0.4, z1: 0.4, w: 1.6, x: -0.1 }]] };
  },

  russian_twist(params) {
    const k = kind(params.equipment);
    if (params.position === 'standing') {
      const A = { ...STAND, fL: [0.15, 0.075, 0], hL: [0.05, 0.05, 0.38], hR: [-0.05, 0.05, 0.38], eL: [0.3, -1, 0], spine: [0, 40, 0] };
      const B = { ...A, spine: [0, -40, 0] };
      return { keys: rep(A, B), period: 3, ...hold(k, { both: true }) };
    }
    const x = k === 'medball' ? 0.12 : 0.03;
    const A = { root: [0, 0.15, 0], rot: [-38, 0, 0], neck: [12, 0, 0], fL: [0.12, 0.16, 0.42], ground: 0, kL: [0.15, 0.3, 1], hL: [x, 0.16, 0.34], hR: [-x, 0.16, 0.34], eL: [0.4, -1, 0], spine: [0, 40, 0] };
    const B = { ...A, spine: [0, -40, 0] };
    return { keys: rep(A, B), period: 2.6, cam: { az: 30, el: 20 }, props: [['mat', { z0: -0.6, z1: 0.7 }]], ...hold(k, { both: true }) };
  },

  woodchop(params) {
    const k = kind(params.equipment);
    const A = { root: [0, 0.82, 0], fL: [0.2, 0.075, 0], kL: [0.3, 0, 1], spine: [-5, 40, -12], hL: [0.1, 0.52, 0.34], hR: [0.0, 0.5, 0.36], eL: [0.3, -1, -0.2], eR: [-0.3, -1, -0.2] };
    const B = { root: [0, 0.72, -0.02], rot: [10, 0, 0], fL: [0.2, 0.075, 0], kL: [0.3, 0, 1], spine: [22, -45, 10], hL: [0.0, -0.08, 0.42], hR: [-0.1, -0.1, 0.4], eL: [0.3, -1, -0.2], eR: [-0.3, -1, -0.2] };
    const h = k === 'cable' || k === 'band' ? hold(k, { anchor: [0.95, 2.0, 0.5], attach: 'handle' }) : hold(k, { both: true });
    if (h.held.length > 1) { h.held = [{ name: 'handle', node: 'hands' }]; h.lines = [{ kind: h.lines[0].kind, from: h.lines[0].from, to: 'hands' }]; h.hprops = h.hprops.slice(0, 1); }
    return { keys: rep(A, B, { ecc: 'BA' }), period: 2.8, ...h, cam: { az: 15 } };
  },

  mountain_climber() {
    const A = { ...PUSH_TOP, fL: [0.1, 0.3, -0.1], fR: [-0.1, 0.12, -0.63] };
    const B = { ...PUSH_TOP, fL: [0.1, 0.12, -0.63], fR: [-0.1, 0.3, -0.1] };
    return { keys: rep(A, B, { holdA: 0.06, holdB: 0.06 }), frames: { hL: 'w', hR: 'w' }, period: 1.0, cam: { az: 70 } };
  },

  // ======================= full body / cardio =======================
  jumping_jack() {
    const A = { ...STAND, fL: [0.1, 0.075, 0], hL: [0.22, -0.24, 0.05], eL: [0, -0.3, -1] };
    const Air = { root: [0, 0.93, 0], fL: [0.22, 0.17, 0], pitch: 20, hL: [0.52, 0.2, 0.08], eL: [0, -0.3, -1] };
    const B = { root: [0, 0.78, 0], fL: [0.34, 0.075, 0], hL: [0.3, 0.72, 0.06], eL: [0, -0.3, -1], kL: [0.4, 0, 1] };
    return { keys: [{ t: 0, p: A }, { t: 0.25, stop: false, p: Air }, { t: 0.5, p: B }, { t: 0.75, stop: false, p: Air }], period: 1.2 };
  },

  jump(params) {
    const S = { ...STAND, hL: SIDES, eL: [0.1, -0.5, -1] };
    const C = { root: [0, 0.6, -0.1], rot: [32, 0, 0], neck: [-15, 0, 0], fL: [0.12, 0.075, 0.01], kL: [0.2, 0, 1], hL: [0.2, -0.2, -0.22], eL: [0.1, -0.5, -1] };
    const T = { root: [0, 0.9, 0], fL: [0.11, 0.12, 0.0], pitch: 30, hL: [0.25, 0.7, 0.1], eL: [0.1, -0.5, -1] };
    const P = { root: [0, 1.1, 0], fL: [0.11, 0.36, 0.02], pitch: 20, ground: 0.4, hL: [0.28, 0.7, 0.1], eL: [0.1, -0.5, -1], kL: [0.1, 0, 1] };
    const L = { ...C, root: [0, 0.62, -0.08], rot: [25, 0, 0], hL: [0.18, 0.05, 0.35] };
    const box = /box/.test(params.equipment || '') ? [['box', { h: 0.4, z: 0.6 }]] : [];
    return { keys: [{ t: 0, p: S }, { t: 0.1, p: S }, { t: 0.3, p: C }, { t: 0.4, stop: false, p: T }, { t: 0.49, stop: false, p: P }, { t: 0.6, p: L }, { t: 0.82, p: S }], period: 2.4, props: box };
  },

  burpee() {
    const stand = { ...STAND, hL: [0.21, 0.79, 0.05], eL: [0.1, -0.5, -1] };
    const squat = { root: [0, 0.38, -0.06], rot: [58, 0, 0], spine: [20, 0, 0], neck: [-20, 0, 0], fL: [0.12, 0.075, 0.02], kL: [0.2, 0, 1], hL: [0.22, 0.05, 0.47], eL: [0.6, -0.4, -0.6] };
    const air = { root: [0, 1.06, 0], fL: [0.11, 0.33, 0.0], pitch: 20, ground: 0.5, hL: [0.3, 2.02, 0.05], eL: [0.1, -0.5, -1] };
    return { keys: [{ t: 0, p: stand }, { t: 0.15, p: squat }, { t: 0.32, p: PUSH_TOP }, { t: 0.4, p: PUSH_TOP }, { t: 0.55, p: squat }, { t: 0.72, stop: false, p: air }, { t: 0.86, p: stand }],
      frames: { hL: 'w', hR: 'w' }, period: 3.4, cam: { az: 60 } };
  },

  cardio_machine(params) {
    const eq = String(params.equipment || '').toLowerCase();
    if (/elliptical|stepmill|skierg|treadmill/.test(eq)) return { ...PATTERNS.run(params, 0.155), props: [['treadmill', { z: 0 }]] };
    const keys = [];
    const base = { root: [0, 0.83, -0.24], rot: [35, 0, 0], spine: [10, 0, 0], neck: [-25, 0, 0], hL: [0.2, 1.02, 0.48], eL: [0.4, -1, -0.3], kL: [0.15, 0, 1] };
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, b = a + Math.PI;
      const ped = (t) => [0.16 * Math.sin(t), 0.32 + 0.07 - 0.16 * Math.cos(t) + 0.0];
      const L = ped(a), R = ped(b);
      keys.push({ t: i / 8, stop: false, p: { ...base, fL: [0.13, L[1], L[0]], fR: [-0.13, R[1], R[0]], pitch: [-8 * Math.cos(a), -8 * Math.cos(b)] } });
    }
    return { keys, frames: { hL: 'w', hR: 'w' }, period: 1.1, cam: { az: 65 }, props: [['bike', { z: 0 }]],
      lines: [{ kind: 'lever', from: [0.12, 0.32, 0], to: 'footL' }, { kind: 'lever', from: [-0.12, 0.32, 0], to: 'footR' }] };
  },

  run(params, y0 = 0) {
    const foot = [[0.18, 0.075, 1, -5], [0.05, 0.075, 1, 0], [-0.1, 0.08, 1, 5], [-0.24, 0.14, 1, 30], [-0.28, 0.38, 0, 10], [-0.06, 0.46, 0, 0], [0.16, 0.36, 0, -5], [0.24, 0.17, 0.5, -10]];
    const hy = [0.79, 0.77, 0.79, 0.83, 0.79, 0.77, 0.79, 0.83];
    const arm = (i) => { const s = Math.cos((i / 8) * Math.PI * 2); return [0.2, -0.02 - 0.08 * s, 0.08 - 0.2 * s]; };
    const poses = [];
    for (let i = 0; i < 8; i++) {
      const L = foot[i], R = foot[(i + 4) % 8];
      const aL = arm(i), aR = arm(i + 4);
      poses.push({ root: [0, hy[i] + y0, 0], rot: [8, 0, 0], neck: [-6, 0, 0], fL: [0.1, L[1] + y0, L[0]], fR: [-0.1, R[1] + y0, R[0]], ground: [L[2], R[2]], pitch: [L[3], R[3]],
        hL: aL, hR: [-aR[0], aR[1], aR[2]], eL: [0.1, -0.5, -1], kL: [0.1, 0, 1] });
    }
    return { keys: loop(poses), period: 0.75, cam: { az: 70 } };
  },

  carry(params) {
    const foot = [[0.15, 0.075, 1, -12], [0.06, 0.075, 1, 0], [-0.04, 0.075, 1, 0], [-0.13, 0.09, 1, 20], [-0.14, 0.16, 0.3, 15], [-0.02, 0.19, 0.2, 0], [0.11, 0.14, 0.5, -10], [0.16, 0.09, 1, -15]];
    const k = kind(params.equipment);
    const poses = [];
    for (let i = 0; i < 8; i++) {
      const L = foot[i], R = foot[(i + 4) % 8];
      poses.push({ root: [0, 0.82 + 0.008 * Math.cos((i / 4) * Math.PI * 2), 0], fL: [0.11, L[1], L[0]], fR: [-0.11, R[1], R[0]], ground: [L[2], R[2]], pitch: [L[3], R[3]],
        hL: [0.25, -0.23, 0.04], eL: [0.1, -0.5, -1], spine: [0, 0, 1.5 * Math.sin((i / 8) * Math.PI * 2)] });
    }
    return { keys: loop(poses), period: 1.15, cam: { az: 60 }, ...hold(k === 'none' ? 'dumbbell' : k, { axis: 'z', uni: params.unilateral }) };
  },

  // ======================= mobility =======================
  stretch_static(params) {
    const r = String(params.stretchRegion || '').toLowerCase();
    const breathe = (A, dz = 0.012) => ({ keys: rep(A, { ...A, root: [A.root[0], A.root[1] - dz, A.root[2]] }, { holdA: 0.2, holdB: 0.2 }), period: 5 });
    const S = { ...STAND, hL: SIDES };
    if (/hamstring/.test(r)) return { ...breathe({ ...S, root: [0, 0.77, -0.18], rot: [72, 0, 0], spine: [18, 0, 0], neck: [-10, 0, 0], hL: [0.14, 0.35, 0.12], fL: [0.11, 0.075, 0.03], frames: 0 }), frames: { hL: 'w', hR: 'w' } };
    if (/calf|calves|lower leg|shin|ankle/.test(r)) return { ...breathe({ root: [0, 0.78, 0.05], rot: [22, 0, 0], fL: [0.11, 0.075, 0.3], fR: [-0.11, 0.075, -0.32], hL: [0.24, 1.32, 0.72], eL: [0.4, -1, -0.2], kL: [0.1, 0, 1] }), frames: { hL: 'w', hR: 'w' }, props: [['wall', { z: 0.8 }]], cam: { az: 70 } };
    if (/quad|hip flexor/.test(r)) return { ...breathe({ root: [0, 0.5, 0.05], rot: [-6, 0, 0], fL: [0.12, 0.075, 0.45], fR: [-0.12, 0.36, -0.42], ground: [1, 0], pitch: [0, 40], kR: [-0.1, -1, 0.4], hL: [0.14, 0.56, 0.42], eL: [0.4, -1, 0] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 } };
    if (/hip/.test(r)) return { ...breathe({ root: [0, 0.5, 0.05], fL: [0.12, 0.075, 0.45], fR: [-0.12, 0.08, -0.34], ground: [1, 0], pitch: [0, 90], kR: [-0.1, -0.7, 1], hL: [0.14, 0.56, 0.42], eL: [0.4, -1, 0] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 } };
    if (/glute|abductor/.test(r)) return { ...breathe({ ...LIE, fR: [-0.12, 0.075, 0.38], fL: [-0.02, 0.42, 0.36], ground: [0, 1], kL: [1, 0.2, 0.4], hL: [0.3, -0.18, -0.06] }), cam: { az: 40, el: 25 }, props: [['mat', { z0: -0.75, z1: 0.6 }]] };
    if (/adductor|groin|inner/.test(r)) return { ...breathe({ root: [0, 0.15, -0.05], rot: [-10, 0, 0], spine: [15, 0, 0], fL: [0.05, 0.08, 0.32], ground: 0, kL: [1, 0, 0.3], hL: [0.13, 0.2, 0.26], eL: [1, -0.5, 0] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 20, el: 25 }, props: [['mat', { z0: -0.5, z1: 0.6 }]] };
    if (/abs|^waist$|abdom/.test(r)) return { ...breathe({ root: [0, 0.12, 0], rot: [90, 0, 0], spine: [-45, 0, 0], neck: [-15, 0, 0], fL: [0.12, 0.06, -0.72], ground: 0, pitch: 90, hL: [0.22, 0.05, 0.42], eL: [0.2, -0.5, -1] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [['mat', { z0: -0.85, z1: 0.75 }]] };
    if (/back|spine/.test(r)) return { ...breathe({ root: [0, 0.31, -0.26], rot: [78, 0, 0], spine: [22, 0, 0], neck: [10, 0, 0], fL: [0.11, 0.08, -0.4], ground: 0, pitch: 90, kL: [0.1, -0.7, 1], hL: [0.2, 0.05, 0.62], eL: [0.5, -0.3, -1] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [['mat', { z0: -0.7, z1: 0.9 }]] };
    if (/lat|oblique|waist|side/.test(r)) return breathe({ ...S, fL: [0.14, 0.075, 0.01], spine: [0, 0, -24], hL: [0.06, 0.76, 0.0], eL: [1, 0.3, 0], hR: [-0.22, -0.12, 0.08], eR: [-1, -0.3, -0.3] });
    if (/chest|pector|front delt|bicep/.test(r)) return breathe({ ...S, spine: [-8, 0, 0], neck: [-10, 0, 0], hL: [0.06, -0.22, -0.26], eL: [0.6, -0.3, 0.6] });
    if (/upper arm|tricep/.test(r)) return breathe({ ...S, hL: [-0.02, 0.44, -0.14], eL: [0.1, 1, 0.3], hR: [0.1, 0.64, 0.02], eR: [-1, 0, 0.4] });
    if (/lower arm|forearm|wrist/.test(r)) return breathe({ ...S, hL: [0.12, 0.2, 0.5], wrist: [-60, 0], hR: [0.08, 0.17, 0.44], eL: [0.2, -1, 0] });
    if (/neck|levator|trap/.test(r)) return breathe({ ...S, neck: [0, 0, -32], hR: [-0.24, -0.27, 0.03] });
    // shoulders / delts / upper back (default): cross-body arm stretch
    return breathe({ ...S, hL: [-0.16, 0.2, 0.22], eL: [0.2, -0.3, 1], hR: [-0.02, 0.17, 0.3], eR: [-1, -0.5, 0] });
  },

  mobility_circle(params) {
    const r = String(params.stretchRegion || '').toLowerCase();
    const n = 8, poses = [];
    const ang = (i) => (i / n) * Math.PI * 2;
    if (/hip|glute|adductor|abductor/.test(r)) {
      for (let i = 0; i < n; i++) { const a = ang(i); poses.push({ ...STAND, fL: [0.15, 0.075, 0.01], root: [0.05 * Math.cos(a), 0.81, 0.05 * Math.sin(a)], rot: [8 * Math.sin(a), 0, -8 * Math.cos(a)], spine: [-8 * Math.sin(a), 0, 8 * Math.cos(a)], hL: [0.19, 0.03, 0.05] }); }
      return { keys: loop(poses), frames: { hL: 'p', hR: 'p' }, period: 2.6 };
    }
    if (/neck|levator|trap/.test(r)) {
      for (let i = 0; i < n; i++) { const a = ang(i); poses.push({ ...STAND, hL: SIDES, neck: [25 * Math.sin(a), 0, 28 * Math.cos(a)] }); }
      return { keys: loop(poses), period: 4 };
    }
    if (/spine|back|waist|abs|oblique|lat|chest/.test(r)) {
      for (let i = 0; i < n; i++) { const a = ang(i); poses.push({ ...STAND, fL: [0.15, 0.075, 0.01], hL: [0.19, 0.03, 0.05], spine: [22 * Math.sin(a), 0, 22 * Math.cos(a)] }); }
      return { keys: loop(poses), frames: { hL: 'p', hR: 'p' }, period: 3.2 };
    }
    if (/ankle|calf|calves|lower leg|shin|feet/.test(r)) {
      for (let i = 0; i < n; i++) { const a = ang(i); poses.push({ ...STAND, fL: [0.12 + 0.02 * Math.cos(a), 0.2, 0.28], ground: [0, 1], pitch: [25 * Math.sin(a), 0], hL: [0.19, 0.03, 0.05], fR: [-0.11, 0.075, 0.01] }); }
      return { keys: loop(poses), frames: { hL: 'p', hR: 'p' }, period: 2 };
    }
    if (/forearm|lower arm|wrist/.test(r)) {
      for (let i = 0; i < n; i++) { const a = ang(i); poses.push({ ...STAND, hL: [0.14 + 0.02 * Math.cos(a), 0.12 + 0.02 * Math.sin(a), 0.4], wrist: 35 * Math.sin(a), eL: [0.2, -1, -0.2] }); }
      return { keys: loop(poses), period: 1.8 };
    }
    if (/quad|hamstring/.test(r)) { // leg swings
      const A = { ...STAND, fL: [0.1, -0.66, 0.32], fR: [-0.11, -0.76, 0.01], ground: [0, 1], hL: SIDES, frames: 0 };
      const B = { ...A, fL: [0.1, -0.7, -0.22] };
      return { keys: [{ t: 0, stop: true, p: A }, { t: 0.5, stop: true, p: B }], frames: { fL: 'p', fR: 'p' }, period: 1.6, cam: { az: 70 } };
    }
    // shoulders (default): arm circles out to the sides
    for (let i = 0; i < n; i++) { const a = ang(i); poses.push({ ...STAND, hL: [0.66, 0.22 + 0.1 * Math.cos(a), 0.1 * Math.sin(a)], eL: [0, 0.2, -1] }); }
    return { keys: loop(poses), period: 1.6 };
  },

  neck() {
    const N = { ...STAND, hL: SIDES };
    const F = { ...N, neck: [36, 0, 0] }, E = { ...N, neck: [-30, 0, 0] };
    return { keys: [{ t: 0, p: N }, { t: 0.1, p: N }, { t: 0.3, p: F }, { t: 0.38, p: F }, { t: 0.6, p: N }, { t: 0.66, p: N }, { t: 0.84, p: E }, { t: 0.9, p: E }], period: 4 };
  },
};
