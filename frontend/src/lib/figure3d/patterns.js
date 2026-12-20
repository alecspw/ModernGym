// Motion library: one function per movement pattern (names are the classifier contract).
// Each returns { keys, frames, props, held, lines, cam, period } for scene.js.
// World: metres, floor y = 0, figure faces +z, its left = +x. Hand targets default to the chest frame ('c'),
// feet to world ('w'); 'p' = pelvis frame. Right side mirrors the left unless given.
// Poses are derived, not hand-placed, wherever a rule exists: joint angles for hinge movements (arm, leg),
// the pad a body rests on (onBench), and the load path (bar over the feet, shoulders over the bar).
import { rep, loop, arc } from './anim.js';
import { STACK_OFF, towerH } from './equipment.js';

const D = Math.PI / 180;
const sin = (d) => Math.sin(d * D), cos = (d) => Math.cos(d * D);
const mir = (v) => [-v[0], v[1], v[2]];
const M = (...o) => Object.assign({}, ...o);
const lerp = (a, b, s) => a + (b - a) * s;
const lerp3 = (a, b, s) => [lerp(a[0], b[0], s), lerp(a[1], b[1], s), lerp(a[2], b[2], s)];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
// unit part of b perpendicular to unit d
function perp(b, d) {
  let r = add(b, mul(d, -dot(b, d)));
  if (Math.hypot(r[0], r[1], r[2]) < 0.05) r = add([0, 1, 0], mul(d, -d[1]));
  if (Math.hypot(r[0], r[1], r[2]) < 0.05) r = [0, 0, 1];
  return unit(r);
}
// pose blend: arrays and numbers interpolate, anything else switches at the end
function mix(A, B, s) {
  const o = { ...A };
  for (const k in B) {
    const a = A[k], b = B[k];
    o[k] = Array.isArray(a) && Array.isArray(b) ? a.map((v, i) => lerp(v, b[i], s)) : typeof a === 'number' && typeof b === 'number' ? lerp(a, b, s) : a === undefined ? b : s < 1 ? a : b;
  }
  return o;
}

// ---------- skeleton (matches rig.js DIM) ----------
const SH = [0.2, 0.24, 0], UP = 0.25, FORE = 0.27, ARM = 0.515, HIP = [0.1, -0.05, 0], THIGH = 0.36;
// Left arm from joint angles, chest frame. flex: upper arm forward of hanging (deg), abd: out to the side,
// bend: elbow flexion, b: the way the forearm folds. Returns the hand target and the elbow pole.
function arm(flex, abd, bend, b = [0, 0, 1], shrug = 0) {
  const d = [sin(abd), -cos(abd) * cos(flex), cos(abd) * sin(flex)];
  const bp = perp(b, d);
  const f = add(mul(d, cos(bend)), mul(bp, sin(bend)));
  return { hL: add([SH[0], SH[1] + shrug, 0], add(mul(d, UP), mul(f, FORE))), eL: mul(bp, -1) };
}
// Left leg from joint angles, pelvis frame: hip flexion, knee flexion, hip abduction. Ankle target + knee pole.
function leg(flex, knee, abd = 0) {
  const d = [sin(abd), -cos(abd) * cos(flex), cos(abd) * sin(flex)];
  const bp = perp([0, -sin(flex), -cos(flex)], d);
  const s = add(mul(d, cos(knee)), mul(bp, sin(knee)));
  return { fL: add(HIP, add(mul(d, THIGH), mul(s, THIGH))), kL: mul(bp, -1) };
}
// World position of a chest-frame point for a sagittal pose (root, rot pitch, spine pitch).
function chestW(P, l) {
  const p = P.rot ? P.rot[0] : 0, sp = P.spine ? P.spine[0] : 0, r = P.root, a = p + sp;
  const y = r[1] + 0.08 * cos(p) + 0.14 * cos(p + sp / 2), z = r[2] + 0.08 * sin(p) + 0.14 * sin(p + sp / 2);
  return [l[0], y + l[1] * cos(a) - l[2] * sin(a), z + l[1] * sin(a) + l[2] * cos(a)];
}
// Root that puts the chest-frame point `l` of pose P at world (y, z): the body turns about a contact point.
function pin(P, l, c) { const w = chestW({ ...P, root: [0, 0, 0] }, l); return { ...P, root: [0, c[0] - w[1], c[1] - w[2]] }; }
// World hand target for an arm hanging straight down from the shoulder (weights at the sides).
function hangW(P, x = 0.27, dz = 0) {
  const s = chestW(P, SH);
  return [x, s[1] - Math.sqrt(Math.max(0.01, ARM * ARM - dz * dz - (x - 0.2) * (x - 0.2))), s[2] + dz];
}
// Pelvis placement for a body resting on a bench: seat top y, hinge z, back pad `a` deg from flat
// (0 = lying, 85 = sitting upright). The pelvis touches both the seat and the back pad.
function onBench(y, pz, a, R = 0.135) {
  const t = R * Math.tan(a * D / 2);
  return { root: [0, y + cos(a) * R + sin(a) * t, pz + sin(a) * R - cos(a) * t], rot: [a - 90, 0, 0], neck: [a < 60 ? 11 : 0, 0, 0] };
}

// Decline bench foot roller: one pad under the ankles, one over the shins, on posts that run back to the bench frame.
function legHooks(z, zb, y = 0.3) {
  const p = [['rod', { a: [-0.3, y - 0.12, z], c: [0.3, y - 0.12, z], r: 0.045, k: 'pad' }], ['rod', { a: [-0.3, y + 0.18, z], c: [0.3, y + 0.18, z], r: 0.045, k: 'pad' }]];
  for (const s of [1, -1]) p.push(['rod', { a: [s * 0.3, 0.03, z], c: [s * 0.3, y + 0.24, z], r: 0.025 }], ['rod', { a: [s * 0.3, 0.03, z], c: [s * 0.3, 0.03, zb], r: 0.025 }]);
  return p;
}

// ---------- base postures ----------
const STAND = { root: [0, 0.835, 0], fL: [0.11, 0.075, 0] };
const DOWN = arm(8, 6, 10); // arms at the sides
const SEAT_Y = 0.355, SEAT_PZ = -0.146;
const SEAT = { ...onBench(SEAT_Y, SEAT_PZ, 84), fL: [0.13, 0.075, 0.4], kL: [0.12, 0.3, 1] };
const SEAT_PROP = ['bench', { y: SEAT_Y, pz: SEAT_PZ, back: 84, z1: 0.22, len: 0.55 }];
const STOOL = ['bench', { y: SEAT_Y, pz: 0, back: 0, z1: 0.18, len: 0.2 }];
const KNEEL = { root: [0, 0.46, 0], fL: [0.11, 0.08, -0.34], kL: [0.1, -0.7, 1], ground: 0, pitch: 90 };
const LIE = { root: [0, 0.14, 0], rot: [-90, 0, 0], neck: [11, 0, 0], fL: [0.13, 0.075, 0.42], kL: [0.1, 0, 1] };
const BENCH_Y = 0.42;
// legs drop off the bench end: thighs just past horizontal, shins vertical, feet flat under the knees
const LIE_BENCH = { ...onBench(BENCH_Y, 0, 0), fL: [0.2, 0.075, 0.4], kL: [0.5, 0, 1] };
const FLAT_BENCH = ['bench', { y: BENCH_Y, pz: 0, back: 0, z1: 0.04, len: 0.95 }];
const MAT = ['mat', { z0: -1.0, z1: 0.65 }];
const BAR_Y = 2.12;
const HANG = { root: [0, 1.15, 0], aux: [0.03], hL: [0.33, BAR_Y, 0.04], kL: [0, 0, 1], ground: 0, pitch: 25, eL: [1, -0.3, 0.25] };
// Straight-body plank on the toes at body angle `al` above the floor, ankles at z0.
const plankAt = (al, z0 = -0.63) => ({ root: [0, 0.1 + 0.77 * sin(al), z0 + 0.77 * cos(al)], rot: [90 - al, 0, 0], neck: [-14, 0, 0], fL: [0.1, 0.11, z0], ground: 0, kL: [0, 0, 1] });
const PUSH_TOP = { ...plankAt(21.5), hL: [0.24, 0.05, 0.52], eL: [0.7, -0.3, -0.7] };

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
// A cable tower for pulley `an`, with its moving stack tied to the hand node `to`.
function tower(an, to, arm = 0.2) {
  const face = an[2] >= 0 ? -1 : 1, cz = an[2] - face * arm;
  return { prop: ['cable', { x: an[0], z: an[2], y: an[1], face, arm }], stack: { pulley: an, at: [an[0], cz + face * STACK_OFF], top: towerH(an[1]), to } };
}
function hold(k, o = {}) {
  const r = { held: [], lines: [], hprops: [], stacks: [] };
  const sides = o.uni ? ['handL'] : ['handL', 'handR'];
  const per = (name, extra) => sides.forEach((n) => r.held.push({ name, node: n, axis: o.axis || 'x', ...extra }));
  switch (k) {
    case 'barbell': r.held.push({ name: 'barbell', node: 'hands' }); break;
    case 'smith': r.held.push({ name: 'barbell', node: 'hands', o: { px: 0.7 } }); break;
    case 'ez': r.held.push({ name: 'ezbar', node: 'hands' }); break;
    case 'dumbbell': o.both ? r.held.push({ name: 'dumbbell', node: 'hands' }) : per('dumbbell'); break;
    case 'kettlebell': o.both ? r.held.push({ name: 'kettlebell', node: 'hands', off: [0, -0.02, 0] }) : per('kettlebell', { grav: true }); break;
    case 'plate': r.held.push({ name: 'plate', node: 'hands', rot: [0, 0, 0] }); break;
    case 'medball': r.held.push({ name: 'medball', node: 'hands' }); break;
    case 'cable': case 'band': case 'suspension': {
      let a = o.anchor || [0, 0.1, 0.7];
      if (k === 'suspension' && a[1] < 1.5) a = [a[0], 2.15, a[2] >= 0 ? Math.max(a[2], 0.8) : Math.min(a[2], -0.8)]; // straps always hang from above
      const lk = k === 'cable' ? 'cable' : k === 'band' ? 'band' : 'strap';
      const stood = k === 'band' && a[1] <= 0.2 && !o.from; // a low band is stood (or knelt) on: a loop under the feet with a strand up to each hand
      // every line starts at something visible: a tower with its stack, a post, the bench, or the feet
      const anchor = (an, to) => {
        if (o.from) return o.from(to);
        if (k === 'cable') { const t = tower(an, to); r.hprops.push(t.prop); r.stacks.push(t.stack); }
        else if (k === 'suspension') { if (!r.hprops.some((p) => p[0] === 'pullupBar')) r.hprops.push(['pullupBar', { y: an[1], z: an[2], x: Math.max(0.62, Math.abs(an[0]) + 0.25) }]); } // straps hang from a beam overhead
        else r.hprops.push(['post', { x: an[0], z: an[2] + (an[2] >= 0 ? 0.06 : -0.06), h: an[1] + 0.1 }]);
        return an;
      };
      if (k === 'cable' && Math.abs(a[0]) < 0.3 && a[2] > 0.25) r.cam = { az: 75 };
      const att = o.attach || (o.uni ? 'handle' : 'bar');
      if (stood) {
        // each strand comes up outside its foot (a line from the ankle itself would run hidden inside the leg);
        // it leaves at the toes, or at the heels when the hands work behind the body
        const sole = (n) => [n === 'handL' ? 0.115 : -0.115, -0.066, a[2] < 0 ? -0.06 : 0.05];
        const knee = (n) => [n === 'handL' ? 0.2 : -0.2, 0.012, 0.0];
        for (const n of sides) r.lines.push(o.kneel ? { kind: 'band', from: knee(n), to: n } : { kind: 'band', from: n === 'handL' ? 'footL' : 'footR', fromOff: sole(n), to: n });
        // the part under the feet, sticking out each side
        r.lines.push(o.kneel ? { kind: 'band', from: knee('handL'), to: 'footR', toOff: [-0.09, -0.068, 0.34] } : { kind: 'band', from: 'footL', fromOff: sole('handL'), to: 'footR', toOff: sole('handR') });
        if (o.uni || att === 'handle') for (const n of sides) r.held.push({ name: 'handle', node: n, axis: o.axis || 'x' });
        else if (att !== 'rope') r.held.push({ name: 'bar', node: 'hands', o: { len: 0.45 } }); // a rope: the band strands themselves end in the fists
      } else if (o.uni || att === 'handle' || k === 'suspension') {
        const shared = Math.abs(a[0]) <= 0.15 ? anchor(a, sides.length > 1 ? 'hands' : sides[0]) : null; // one central anchor serves both hands
        for (const n of sides) {
          const from = shared || anchor(n === 'handR' ? mir(a) : a, n);
          r.held.push({ name: k === 'suspension' ? 'ring' : 'handle', node: n, axis: o.axis || 'x', grav: k === 'suspension', aim: k === 'suspension' && Array.isArray(from) ? from : undefined });
          r.lines.push({ kind: lk, from, to: n });
        }
      } else {
        const from = anchor(a, 'hands');
        if (att === 'rope') { // the cable ends in the knot; a strand runs from it into each fist
          r.lines.push({ kind: lk, from, to: 'knot', knot: from });
          for (const n of ['handL', 'handR']) r.lines.push({ kind: 'rope', from: 'knot', knot: from, to: n });
        } else {
          r.held.push({ name: 'bar', node: 'hands', o: { len: 0.45 } });
          r.lines.push({ kind: lk, from, to: 'hands' });
        }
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

// Upper-body rep on a standing/seated/kneeling base. f(s): arm pose along the rep. Unilateral: right arm stays at the start.
function upper(params, f, o = {}) {
  const lo = o.lower || lowerFor(params);
  if (HEAVY(o.kind || kind(params.equipment))) params = { ...params, unilateral: false }; // a bar is a two-hand implement
  const h = hold(o.kind || kind(params.equipment), { ...o.hold, uni: params.unilateral || o.hold?.uni, kneel: params.position === 'kneeling' && !o.base });
  const a0 = f(0);
  const g = (s) => {
    const P = M(lo.pose, o.base, f(s));
    if (params.unilateral) { P.hR = a0.hR || mir(a0.hL); P.eR = a0.eR || mir(a0.eL); }
    return P;
  };
  return { keys: arc(g, { ecc: o.ecc || 'BA' }), props: [...lo.props, ...h.hprops, ...(o.props || [])], held: h.held, lines: h.lines, stacks: h.stacks, cam: o.cam || h.cam, frames: o.frames, period: o.period };
}

const grip = (params, def = 'x') => (params.grip === 'neutral' ? 'z' : def);
const HEAVY = (k) => k === 'barbell' || k === 'smith' || k === 'ez';
const SIDES = (k) => k === 'dumbbell' || k === 'kettlebell';
// bar across the upper back
const ON_BACK = { hL: [0.36, 0.29, -0.13], eL: [0.3, -1, -0.5] };

// Hack squat: the body rides a carriage up and down rails reclined `a` deg, feet on a plate square to them.
function hackSquat() {
  const a = 45, u = [0, cos(a), -sin(a)], w = [0, sin(a), cos(a)];
  const F = [0.15, 0.31, 0.46];
  const at = (t) => { const r = add(add(F, mul(u, t + 0.05)), mul(w, -0.22)); return [0, r[1], r[2]]; }; // root with the hip t up the rail from the ankle
  const base = { rot: [-a, 0, 0], neck: [8, 0, 0], fL: F, kL: [0.35, 0, 1], pitch: -a, hL: [0.27, 0.33, 0.17], eL: [0.4, -1, -0.2] };
  const P = (q, off) => add(add([0, F[1], F[2]], mul(u, off)), mul(w, q));
  const R = (t) => add(at(t), mul(w, -0.27));
  const r0 = R(0.16), r1 = R(1.45);
  const props = [['slab', { a: P(-0.15, -0.1), c: P(0.3, -0.1), w: 0.62, t: 0.04 }], ['slab', { a: P(-0.15, -0.135), c: P(0.3, -0.135), w: 0.68, t: 0.04, k: 'frame' }]];
  for (const s of [1, -1]) {
    props.push(['rod', { a: [s * 0.33, r0[1], r0[2]], c: [s * 0.33, r1[1], r1[2]], r: 0.028 }],
      ['rod', { a: [s * 0.33, 0.03, r1[2]], c: [s * 0.33, r1[1], r1[2]], r: 0.032 }],
      ['rod', { a: [s * 0.33, 0.03, r0[2]], c: [s * 0.33, r0[1], r0[2]], r: 0.032 }],
      ['slab', { a: [0, 0.03, r1[2] - 0.05], c: [0, 0.03, 0.8], w: 0.08, t: 0.05, k: 'frame', x: s * 0.33 }]);
  }
  props.push(['box', { h: 0.05, w: 0.74, d: 0.08, z: 0.76, k: 'frame' }], ['box', { h: 0.05, w: 0.74, d: 0.08, z: r1[2], k: 'frame' }], ['rod', { a: [0, 0.05, 0.62], c: P(0.1, -0.15), r: 0.03 }]);
  return { keys: rep({ ...base, root: at(0.655) }, { ...base, root: at(0.37) }, { ecc: 'AB' }), cam: { az: 55 }, props, held: [{ name: 'hackSled', node: 'chest' }] };
}

// Superman: face down, chest and legs lift together.
function superman() {
  const f = (s) => ({ root: [0, 0.14, 0], rot: [90, 0, 0], spine: [-26 * s, 0, 0], neck: [-8 - 14 * s, 0, 0], ...arm(172, 14, 8, [1, 0, 0]), ...leg(-14 * s, 4), ground: 0 });
  return { keys: arc(f, { ecc: 'BA', holdB: 0.14 }), frames: { fL: 'p', fR: 'p' }, cam: { az: 70 }, props: [['mat', { z0: -0.95, z1: 1.3 }]] };
}
// Bicycle crunch: on the back, shoulders curled up, the legs pedal while the torso turns toward the rising knee.
function bicycle() {
  const poses = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, L = leg(65 + 30 * Math.sin(a), 55 + 45 * Math.sin(a)), Rr = leg(65 - 30 * Math.sin(a), 55 - 45 * Math.sin(a));
    poses.push({ ...LIE, spine: [24, 22 * Math.sin(a), 0], neck: [22, 0, 0], fL: L.fL, kL: L.kL, fR: mir(Rr.fL), kR: mir(Rr.kL), ground: 0, hL: [0.26, 0.5, 0.05], eL: [1, 0, 0.3] });
  }
  return { keys: loop(poses), frames: { fL: 'p', fR: 'p' }, period: 1.8, cam: { az: 60, el: 18 }, props: [MAT] };
}
// Supine leg curl (rings, sliders, ball): hips bridged off the floor, heels drawn in toward the hips.
function heelCurl(params) {
  const rings = kind(params.equipment) === 'suspension';
  const f = (s) => pin({ rot: [lerp(-102, -122, s), 0, 0], spine: [10 + 14 * s, 0, 0], neck: [lerp(18, 30, s), 0, 0], fL: [0.13, rings ? 0.16 : 0.075, lerp(0.62, 0.4, s)], kL: [0.1, 0, 1], ground: rings ? 0.5 : 1, hL: [0.3, 0.05, -0.04], eL: [1, 0, 0] }, [0, 0.2, -0.14], [0, -0.42]);
  const r = { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [MAT] };
  if (rings) { r.props.push(['pullupBar', { y: 2.1, z: 0.5 }]); r.lines = [{ kind: 'strap', from: [0.13, 2.1, 0.5], to: 'footL' }, { kind: 'strap', from: [-0.13, 2.1, 0.5], to: 'footR' }]; }
  return r;
}

// Concentration curl: sat on a bench end, leaning in, the working elbow braced on the inside of the thigh.
function concentrationCurl(params) {
  const k = kind(params.equipment);
  if (params.position === 'standing') { // stood, feet wide, bent over from the hips: the free hand on its knee, the working arm hangs and curls
    const p = 50, base = { root: [0, 0.74, -0.08], rot: [p, 0, 0], neck: [-22, 0, 0], fL: [0.25, 0.075, 0.06], fR: [-0.25, 0.075, 0.06], kL: [0.5, 0, 1], kR: [-0.5, 0, 1], hR: [-0.22, 0.52, 0.15], eR: [-1, 0, -0.3] };
    const f = (s) => ({ ...base, ...arm(p - 2, 2, lerp(10, 135, s), [0, 0.4, 1]) });
    return { keys: arc(f, { ecc: 'BA' }), frames: { hR: 'w' }, cam: { az: 40, el: 12 }, ...hold(k === 'cable' || k === 'band' ? k : 'dumbbell', { uni: true, axis: 'x' }) };
  }
  const p = 32;
  const base = { root: [0, SEAT_Y + 0.135, 0], rot: [p, 0, 0], neck: [-16, 0, 0], aux: [0, 32], fL: [0.3, 0.075, 0.38], fR: [-0.3, 0.075, 0.38], kL: [0.7, 0.1, 1], kR: [-0.7, 0.1, 1],
    hR: [-0.24, 0.56, 0.36], eR: [-1, 0, -0.3] };
  const f = (s) => ({ ...base, ...arm(p - 6, -12, lerp(12, 135, s), [0, 0.4, 1]) });
  return { keys: arc(f, { ecc: 'BA' }), frames: { hR: 'w' }, cam: { az: 40, el: 14 }, props: [['bench', { y: SEAT_Y, pz: -0.1, back: 0, z1: 0.05, len: 0.7 }]], // sat on the end, the bench behind: the weight hangs clear in front
    ...hold(k === 'cable' || k === 'band' ? k : 'dumbbell', { uni: true, axis: 'x' }) }; // one hand: a dumbbell, whatever the catalogue says
}
// Preacher curl: the upper arms lie down a 45 degree pad in front of the chest; only the forearms move.
function preacherCurl(params) {
  const k = kind(params.equipment), uni = SIDES(k) && params.unilateral;
  const stood = params.position === 'standing'; // standing behind a tall pad: no seat
  const base = stood ? { root: [0, 0.835, -0.04], rot: [14, 0, 0], neck: [-8, 0, 0], fL: [0.14, 0.075, -0.02], kL: [0.2, 0, 1] } : { root: [0, SEAT_Y + 0.135, 0.02], rot: [10, 0, 0], neck: [-8, 0, 0], fL: [0.14, 0.075, 0.38], kL: [0.2, 0.2, 1] };
  const fl = 42, a = fl - base.rot[0], sh = chestW(base, SH), d = [0, -cos(a), sin(a)], n = [0, -sin(a), -cos(a)]; // a: the upper arm's angle from vertical in the world (a forward lean tips a hanging arm back)
  const at = (t, o) => add(add([0, sh[1], sh[2]], mul(d, t)), mul(n, o));
  // a pad under each upper arm (they wrap the torso's sides), joined by a bar beyond the elbows and a post to the floor
  const bar = at(0.33, 0.14), postZ = bar[2] + 0.06;
  const props = [...(stood ? [] : [['bench', { y: SEAT_Y, pz: 0, back: 0, z1: 0.18, len: 0.2 }]]),
    ...[1, -1].map((sx) => ['slab', { a: at(0.06, 0.09), c: at(0.33, 0.09), w: 0.15, t: 0.06, x: sx * 0.26 }]),
    ['rod', { a: [-0.26, bar[1], bar[2]], c: [0.26, bar[1], bar[2]], r: 0.03 }], ['rod', { a: [0, 0.05, postZ], c: [0, bar[1], bar[2]], r: 0.035 }],
    ['box', { h: 0.05, w: 0.5, d: 0.08, z: postZ, k: 'frame' }]];
  const f = (s) => ({ ...base, ...arm(fl, 6, lerp(18, 128, s), [0, 1, 0.4]) });
  if (k === 'machine') return { keys: arc(f, { ecc: 'BA' }), cam: { az: 60, el: 12 }, props,
    held: ['handL', 'handR'].map((node) => ({ name: 'handle', node, axis: 'x' })),
    lines: [['L', 1], ['R', -1]].map(([s, sx]) => ({ kind: 'lever', from: 'elbow' + s, fromOff: [sx * 0.1, 0, 0], along: 'fore' + s, len: 0.27 })) };
  return { keys: arc(f, { ecc: 'BA' }), cam: { az: 60, el: 12 }, props, ...hold(k === 'none' ? 'ez' : k, { axis: grip(params), uni }) };
}
// Bulgarian split squat: the top of the rear foot on a bench behind, all the movement in the front leg.
function bulgarian(params) {
  const k = kind(params.equipment), bar = HEAVY(k);
  const arms = bar ? ON_BACK : SIDES(k) ? arm(2, 9, 8) : DOWN;
  const feet = { fL: [0.12, 0.075, 0.32], fR: [-0.12, 0.52, -0.6], ground: [1, 0], pitch: [0, 0], kR: [0, -1, 0.3] };
  const A = { root: [0, 0.72, -0.04], rot: [6, 0, 0], ...feet, ...arms }, B = { root: [0, 0.5, 0.0], rot: [12, 0, 0], ...feet, ...arms };
  return { keys: rep(A, B, { ecc: 'AB' }), cam: { az: 70 }, props: [['crossBench', { y: 0.4, z: -0.72, d: 0.32, w: 0.6 }]], ...hold(bar ? 'barbell' : SIDES(k) ? k : 'none', { axis: 'z' }) };
}
// Pistol squat: down on one leg, the other held out straight in front, arms forward to balance.
function pistol() {
  const f = (s) => {
    const p = lerp(2, 38, s);
    return { root: [0, lerp(0.835, 0.4, s), 0.03 - 0.52 * sin(p)], rot: [p, 0, 0], neck: [-p * 0.6, 0, 0], aux: [0, 10], fL: [0.08, 0.075, -0.02], kL: [0.15, 0, 1],
      ...(() => { const r = leg(lerp(22, 90 + p, s), lerp(12, 2, s)); return { fR: mir(r.fL), kR: mir(r.kL) }; })(), ground: [1, 0], ...arm(lerp(10, 88, s), 6, 6) };
  };
  return { keys: arc(f, { ecc: 'AB' }), frames: { fR: 'p' }, cam: { az: 70 } };
}

// ---------- lever machines ----------
// Handles that ride an arc of radius R about a hub (the machine's pivot), from S to E (world, left hand).
// dir: which side of the path the hub sits on, as (y, z).
function leverPath(S, E, dir, R) {
  const cy = E[1] - S[1], cz = E[2] - S[2], c = Math.hypot(cy, cz) || 1;
  let ny = cz / c, nz = -cy / c;
  if (ny * dir[0] + nz * dir[1] < 0) { ny = -ny; nz = -nz; }
  const d = Math.sqrt(Math.max(0, R * R - c * c / 4)), P = [(S[1] + E[1]) / 2 + ny * d, (S[2] + E[2]) / 2 + nz * d];
  const aS = Math.atan2(S[2] - P[1], S[1] - P[0]);
  let aE = Math.atan2(E[2] - P[1], E[1] - P[0]);
  if (aE - aS > Math.PI) aE -= 2 * Math.PI; else if (aS - aE > Math.PI) aE += 2 * Math.PI;
  return { P, at: (s) => { const a = lerp(aS, aE, s); return [lerp(S[0], E[0], s), P[0] + R * Math.cos(a), P[1] + R * Math.sin(a)]; } };
}
// A seated lever machine: frame, hubs, an arm per side from hub to handle, and a stack that lifts with the rep.
function leverMachine(params, { S, E, dir, R, base, seat, eL, hubX = 0.5, out = 0.11, ecc = 'BA', props = [], cam = { az: 55 }, floorBar = true }) {
  const lp = leverPath(S, E, dir, R), hub = (x) => [x, lp.P[0], lp.P[1]], uni = params.unilateral;
  const f = (s) => ({ ...base, hL: lp.at(s), hR: mir(lp.at(uni ? 0 : s)), eL, eR: mir(eL) });
  const held = [], lines = [];
  for (const [n, sx] of [['handL', 1], ['handR', -1]]) { held.push({ name: 'handle', node: n, axis: 'x' }); lines.push({ kind: 'lever', from: hub(sx * hubX), to: n, toOff: [sx * out, 0, 0] }); }
  const frame = [];
  for (const sx of [1, -1]) frame.push(['rod', { a: [sx * (hubX + 0.06), 0.03, lp.P[1]], c: [sx * (hubX + 0.06), lp.P[0], lp.P[1]], r: 0.035 }],
    ['rod', { a: [sx * (hubX - 0.03), lp.P[0], lp.P[1]], c: [sx * (hubX + 0.09), lp.P[0], lp.P[1]], r: 0.06, k: 'dark' }]);
  if (floorBar) frame.push(['box', { h: 0.05, w: 2 * hubX + 0.25, d: 0.1, z: lp.P[1], k: 'frame' }]);
  // the weight stack is part of the machine: just behind the seat back, off-centre so it shows past the body
  const sx = -0.3, tz = -0.55;
  return { keys: arc(f, { ecc }), frames: { hL: 'w', hR: 'w' }, held, lines, cam,
    props: [seat, ...frame, ['stackTower', { x: sx, z: tz, h: 1.3, face: 1 }], ...props], stacks: [{ pulley: S, at: [sx, tz + STACK_OFF], top: 1.3, to: 'handL' }] };
}
const MSEAT = { ...SEAT, fL: [0.15, 0.075, 0.4] }, msh = chestW(MSEAT, SH);
function chestPress(params) {
  return leverMachine(params, { base: MSEAT, seat: SEAT_PROP, S: [0.29, msh[1] - 0.06, msh[2] + 0.16], E: [0.25, msh[1] - 0.03, msh[2] + 0.48], dir: [1, 0], R: 0.9, eL: [1, -0.6, -0.4], ecc: 'AB' });
}
function shoulderPress(params) {
  return leverMachine(params, { base: MSEAT, seat: SEAT_PROP, S: [0.31, msh[1] + 0.03, msh[2] + 0.1], E: [0.25, msh[1] + 0.47, msh[2] + 0.06], dir: [0, -1], R: 0.8, out: 0.13, eL: [1, -0.8, 0.1] });
}
function machineRow(params) {
  const base = { root: [0, SEAT_Y + 0.135, 0], rot: [4, 0, 0], neck: [-4, 0, 0], fL: [0.15, 0.075, 0.42], kL: [0.15, 0.3, 1] }, sh = chestW(base, SH);
  const pad = ['slab', { a: [0, sh[1] - 0.38, sh[2] + 0.2], c: [0, sh[1] - 0.06, sh[2] + 0.2], w: 0.32, t: 0.07 }];
  return leverMachine(params, { base, seat: STOOL, S: [0.22, sh[1] - 0.1, sh[2] + 0.48], E: [0.24, sh[1] - 0.14, sh[2] + 0.14], dir: [-1, 0], R: 0.8, eL: [0.4, -0.6, -1], floorBar: false,
    props: [pad, ['rod', { a: [0, 0.03, sh[2] + 0.24], c: [0, sh[1] - 0.2, sh[2] + 0.24], r: 0.03 }]], cam: { az: 65 } });
}

// The deadlift's floor-to-lockout path and its load (also the rack pull and suitcase deadlift).
function deadliftPath(params) {
  const k = kind(params.equipment), db = SIDES(k);
  const f = (s) => {
    const p = 68 * (1 - smooth((s - 0.2) / 0.8)), shz = lerp(0.155, 0.02, smooth(s)), bz = db ? shz : lerp(0.135, 0.15, s); // clear of the shins at the floor, of the hips at lockout
    const P = { root: [0, lerp(0.553, 0.835, Math.pow(s, 0.85)), shz - 0.46 * sin(p)], rot: [p, 0, 0], neck: [-p * 0.5, 0, 0], aux: [0, 8], fL: [0.13, 0.075, 0], kL: [0.14, 0, 1], eL: [0.3, 0, -1] };
    P.hL = hangW(P, db ? 0.3 : 0.27, bz - shz);
    return P;
  };
  const h = db ? hold(k, { axis: 'z' }) : k === 'cable' || k === 'band' ? hold(k, { anchor: [0, 0.05, 0.6] }) : hold(k === 'ez' ? 'ez' : 'barbell');
  return { f, h };
}
// World point for a chest-frame point of a sagittal pose (chestW), for hands that switch from hanging to the chest.
const chestPt = (P, l) => chestW(P, l);

// The clean and the snatch (see PATTERNS.clean). Barbell by default; dumbbells pull at the sides.
function olympic(params, lift, opt = {}) {
  const k = kind(params.equipment), db = SIDES(k), sn = lift === 'snatch';
  const gx = db ? 0.3 : sn ? 0.42 : 0.27; // a snatch grip is wide
  const pull = (s) => { // the deadlift's floor-to-hip path
    const p = 68 * (1 - smooth((s - 0.2) / 0.8)), shz = lerp(0.155, 0.02, smooth(s)), bz = db ? shz : lerp(0.135, 0.15, s);
    const P = { root: [0, lerp(0.553, 0.835, Math.pow(s, 0.85)), shz - 0.46 * sin(p)], rot: [p, 0, 0], neck: [-p * 0.5, 0, 0], aux: [0, 10], fL: [sn ? 0.16 : 0.13, 0.075, 0], kL: [0.14, 0, 1], eL: [0.3, 0, -1] };
    P.hL = hangW(P, sn ? Math.min(gx, 0.36) : gx, bz - shz);
    return P;
  };
  // the jump: tall on the toes, hips through, shoulders shrugged, the bar brushing the hips
  const ext = { root: [0, 0.86, 0.03], rot: [-6, 0, 0], neck: [-4, 0, 0], aux: [0.06, 10], fL: [sn ? 0.16 : 0.13, 0.11, 0], pitch: 38, kL: [0.14, 0, 1], eL: [0.3, 0, -1] };
  ext.hL = hangW(ext, sn ? 0.36 : gx, 0.05); ext.hL[1] += 0.06; // the arms start to bend as the shrug becomes the pull
  // the elbows lead high and out as the body drops: the bar climbs the chest
  const high = { root: [0, 0.8, 0.0], rot: [4, 0, 0], neck: [-4, 0, 0], aux: [0.05, 14], fL: [0.17, 0.075, -0.02], kL: [sin(14), 0, cos(14)], eL: db ? [1, 0.3, -0.4] : [1, 0.7, -0.3] };
  high.hL = chestPt(high, [sn ? 0.36 : 0.24, 0.16, 0.2]);
  // the catch: a quarter squat under the bar (a full squat for a full lift, higher for a power snatch, standing for a muscle lift)
  let catchP = sn
    ? { root: [0, 0.52, -0.06], rot: [24, 0, 0], neck: [-16, 0, 0], aux: [0.04, 18], fL: [0.18, 0.075, -0.02], kL: [sin(18), 0, cos(18)], eL: [1, -0.4, 0.2] }
    : { root: [0, 0.66, -0.03], rot: [14, 0, 0], neck: [-10, 0, 0], aux: [0, 16], fL: [0.17, 0.075, -0.02], kL: [sin(16), 0, cos(16)], eL: db ? [0.6, -0.6, 0.6] : [0.25, -0.45, 1] };
  if (opt.deep) catchP = { ...catchP, root: [0, sn ? 0.42 : 0.47, -0.08], rot: [sn ? 26 : 22, 0, 0], neck: [-16, 0, 0], kL: [sin(20), 0, cos(20)], aux: [catchP.aux[0], 20] };
  if (opt.power && sn) catchP = { ...catchP, root: [0, 0.68, -0.04], rot: [14, 0, 0], neck: [-8, 0, 0] };
  if (opt.muscle) catchP = { ...catchP, root: [0, 0.82, 0], rot: [2, 0, 0], neck: [-4, 0, 0], kL: [0.14, 0, 1] };
  const up = { ...STAND, fL: [0.15, 0.075, 0], aux: [sn ? 0.04 : 0, 10], eL: catchP.eL };
  // the turnover: the bar keeps climbing past the face (snatch) or the elbows whip round under it (clean)
  const turn = { ...mix(high, catchP, 0.5), eL: sn ? [1, 0.2, -0.1] : db ? [0.9, 0.1, -0.1] : [0.7, 0.2, 0.5] };
  turn.hL = chestPt(turn, sn ? [gx * 0.9, 0.46, 0.1] : [0.23, 0.22, 0.22]);
  const put = (P) => ({ ...P, hL: sn ? chestPt(P, [gx, 0.74, -0.02]) : chestPt(P, db ? [0.24, 0.27, 0.12] : [0.22, 0.26, 0.19]) });
  const down = { ...pull(1), eL: [0.8, 0, -0.6] }; // back to the hips on the way down, the elbows turning back through the side
  // halfway between two hanging-arm poses, with the hand put back where the arm can reach (a straight blend of
  // the two world targets cuts inside the arc the hand really travels)
  const between = (P, Q) => { const B = mix(P, Q, 0.5); B.hL = hangW(B, sn ? 0.36 : gx, 0.03); B.hL[1] += 0.03; return B; };
  let keys = [
    { t: 0, p: pull(0) }, { t: 0.12, p: pull(0) },
    { t: 0.27, stop: false, p: pull(0.55) }, { t: 0.33, stop: false, p: pull(0.9) }, { t: 0.35, stop: false, p: between(pull(0.9), ext) },
    { t: 0.37, stop: false, p: ext }, { t: 0.41, stop: false, p: high }, { t: 0.455, stop: false, p: turn },
    { t: 0.505, p: put(catchP) }, { t: 0.545, p: put(catchP) },
    { t: 0.62, p: put(up) }, { t: 0.72, p: put(up) },
    { t: 0.77, stop: false, p: { ...up, hL: chestPt(up, [gx, sn ? 0.3 : 0.05, 0.2]), eL: [1, -0.35, 0.15] } }, { t: 0.82, stop: false, p: down }, { t: 0.85, stop: false, p: pull(0.82) }, { t: 0.88, stop: false, p: pull(0.6) }, { t: 0.94, stop: false, p: pull(0.25) },
  ];
  if (opt.pull) // a clean or snatch pull, or a high pull: up to the elbows-high position, then back down to the floor
    keys = [...keys.slice(0, 7), { t: 0.48, p: high }, { t: 0.58, stop: false, p: between(pull(0.95), ext) }, { t: 0.68, stop: false, p: pull(0.8) }, { t: 0.8, stop: false, p: pull(0.45) }, { t: 0.9, stop: false, p: pull(0.15) }];
  if (opt.hang) { // from the hang: stand with the bar at the hips, dip to above the knees, then the jump; back to the hips
    const top = { ...pull(1), eL: [0.3, 0, -1] };
    keys = [{ t: 0, p: top }, { t: 0.1, p: top }, { t: 0.24, p: pull(0.66) }, { t: 0.3, stop: false, p: pull(0.85) }, { t: 0.35, stop: false, p: between(pull(0.9), ext) }, ...keys.slice(5, 13), { t: 0.84, stop: false, p: down }, { t: 0.92, p: top }];
  }
  const h = db ? hold(k, { axis: 'z' }) : hold(k === 'ez' ? 'ez' : 'barbell');
  return { keys, frames: { hL: 'w', hR: 'w' }, period: opt.pull ? 4.4 : 3.8, cam: { az: 70 }, ...h, olympic: true };
}

// One-arm kettlebell (or dumbbell) snatch: the bell swings back between the legs, the hips snap it up close to
// the body and the hand punches through to lock out overhead; the free arm balances out to the side.
function kbSnatch(params) {
  const k = kind(params.equipment) === 'dumbbell' ? 'dumbbell' : 'kettlebell';
  const hinge = { root: [0, 0.7, -0.2], rot: [58, 0, 0], neck: [-25, 0, 0], fL: [0.17, 0.075, 0.02], kL: [0.2, 0, 1], eL: [0.4, 0, -1] };
  hinge.hL = hangW(hinge, 0.08, -0.12); // the bell swings back between the legs
  const rise = { root: [0, 0.84, 0.02], rot: [-3, 0, 0], neck: [-2, 0, 0], fL: [0.17, 0.075, 0.02], kL: [0.2, 0, 1], eL: [1, 0.5, -0.2] };
  rise.hL = chestPt(rise, [0.2, 0.2, 0.18]);
  const top = { root: [0, 0.835, 0], fL: [0.17, 0.075, 0.02], kL: [0.2, 0, 1], aux: [0.03], eL: [1, -0.8, 0.1] };
  top.hL = chestPt(top, [0.24, 0.76, 0.0]);
  const free = { hR: [-0.45, 0.1, 0.12], eR: [-1, -0.3, 0] }; // chest frame: the other arm out for balance
  const keys = [
    { t: 0, p: { ...top, ...free } }, { t: 0.16, p: { ...top, ...free } },
    { t: 0.32, stop: false, p: { ...rise, ...free } }, { t: 0.46, p: { ...hinge, ...free } },
    { t: 0.62, stop: false, p: { ...rise, ...free } }, { t: 0.76, p: { ...top, ...free } },
  ];
  return { keys, frames: { hL: 'w', hR: 'c' }, period: 3.2, cam: { az: 70 }, ...hold(k, { uni: true, axis: 'z' }) };
}

// ---------- leg_raise family: one movement per kind of leg lift ----------
// The catalogue files kicks, kickbacks, hydrants, side-lying abductions, flutters, dead bugs and V-ups under
// one 'leg_raise'; each gets its own body position and path here (build.mjs picks params.variant by name).
const legR = (o) => ({ fR: mir(o.fL), kR: mir(o.kL) });
const legBoth = (l, r) => ({ ...l, ...legR(r) });
// lying on the back, arms by the sides, palms down
const LIE_ARMS = { hL: [0.28, 0.05, 0.02], eL: [1, 0, 0] };
const LIE_FR = { hL: 'w', hR: 'w', fL: 'p', fR: 'p' };
const LIE_MAT = [['mat', { z0: -1.0, z1: 0.9 }]];
// all fours: hands under the shoulders, knees under the hips, back flat, eyes to the floor
const QUAD = { root: [0, 0.47, -0.02], rot: [84, 0, 0], neck: [-14, 0, 0], hL: [0.19, 0.05, 0.5], eL: [0.4, 0.2, -1], ...legBoth(leg(90, 90), leg(90, 90)), ground: 0, pitch: 90 };
const QUAD_FR = { hL: 'w', hR: 'w', fL: 'p', fR: 'p' };
const QUAD_MAT = [['mat', { z0: -0.6, z1: 0.75 }]];
// lying on the left side, head on the left arm, right hand on the floor in front; legs long and stacked
const SIDE = { root: [0, 0.14, 0], rot: [0, 0, -90], neck: [0, 0, 12], hL: [0.05, 0.62, 0.08], eL: [1, 0, 0.3], hR: [-0.08, 0.06, 0.3], eR: [-0.3, 0, 1], ground: 0, pitch: 30 };
const SIDE_FR = { fL: 'p', fR: 'p' };
const SIDE_MAT = [['mat', { z0: -0.4, z1: 0.45, w: 1.9, x: -0.2 }]];
const SEAT_GRIP = arm(22, 24, 14); // hands on the seat handles beside the hips
const HIPS_HANDS = { hL: [0.2, 0.05, 0.08], eL: [1, 0, -0.6] }; // hands on the hips, pelvis frame
const SUPPORT_R = { fR: [-0.11, 0.075, 0], kR: [-0.12, 0, 1] };

const LEG_VARIANTS = {
  // hip extension on all fours, knee kept at 90: the sole drives up to the ceiling
  donkey_kick() {
    const f = (s) => ({ ...QUAD, ...leg(lerp(90, -8, s), lerp(90, 85, s)) });
    return { keys: arc(f, { ecc: 'BA' }), frames: QUAD_FR, cam: { az: 85, el: 12 }, props: QUAD_MAT };
  },
  // on all fours, the leg straightens back to hip height
  straight_kickback() {
    const f = (s) => ({ ...QUAD, ...leg(lerp(90, -6, s), lerp(90, 4, s)), pitch: [lerp(90, 20, s), 90] });
    return { keys: arc(f, { ecc: 'BA' }), frames: QUAD_FR, cam: { az: 85, el: 12 }, props: QUAD_MAT };
  },
  // on all fours, the bent knee opens out to the side
  fire_hydrant() {
    const f = (s) => ({ ...QUAD, rot: [84, 0, lerp(0, -6, s)], ...leg(90, 90, lerp(0, 55, s)) });
    return { keys: arc(f, { ecc: 'BA' }), frames: QUAD_FR, cam: { az: 200, el: 18 }, props: QUAD_MAT };
  },
  // lying on the left side, the top (right) leg lifts straight up
  side_abduction() {
    const f = (s) => ({ ...SIDE, ...legBoth(leg(4, 4), leg(4, 4, lerp(0, 42, s))) });
    return { keys: arc(f, { ecc: 'BA' }), frames: SIDE_FR, cam: { az: 0, el: 16 }, props: SIDE_MAT };
  },
  // lying on the left side, top leg bent over in front, the bottom (left) leg lifts off the floor
  side_adduction() {
    const f = (s) => ({ ...SIDE, ...legBoth(leg(4, 4, lerp(0, -22, s)), leg(70, 85, -12)) });
    return { keys: arc(f, { ecc: 'BA' }), frames: SIDE_FR, cam: { az: 0, el: 16 }, props: SIDE_MAT };
  },
  // clamshell: on the side, knees bent, the top knee opens with the feet kept together
  clamshell() {
    const f = (s) => ({ ...SIDE, ...legBoth(leg(45, 90), { ...leg(45, 90, lerp(0, 38, s)) }) });
    return { keys: arc(f, { ecc: 'BA' }), frames: SIDE_FR, cam: { az: 20, el: 22 }, props: SIDE_MAT };
  },
  // standing tall, hands on the hips, one leg sweeps out to the side
  standing_abduction(params) {
    const f = (s) => ({ ...STAND, rot: [0, 0, lerp(0, -5, s)], ...HIPS_HANDS, ...leg(0, 4, lerp(0, 38, s)), ...SUPPORT_R, ground: [1 - s, 1] });
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'p', hR: 'p', fL: 'p' }, cam: { az: 5 }, ...cableLeg(params, [0.9, 0.1, 0]) };
  },
  // standing, one leg sweeps across in front of the other
  standing_adduction(params) {
    const f = (s) => ({ ...STAND, ...HIPS_HANDS, ...leg(lerp(0, 8, s), 4, lerp(22, -14, s)), ...SUPPORT_R, ground: 0 });
    return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'p', hR: 'p', fL: 'p' }, cam: { az: 5 }, ...cableLeg(params, [0.9, 0.1, 0]) };
  },
  // standing, a slight forward lean, the straight leg drives back
  standing_kickback(params) {
    const f = (s) => ({ ...STAND, rot: [lerp(4, 16, s), 0, 0], neck: [lerp(-4, -14, s), 0, 0], ...HIPS_HANDS, ...leg(lerp(0, -32, s), lerp(4, 10, s)), ...SUPPORT_R, ground: [1 - s, 1], pitch: [lerp(0, 25, s), 0] });
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'p', hR: 'p', fL: 'p' }, cam: { az: 85 }, ...cableLeg(params, [0, 0.1, 0.8]) };
  },
  // seated on the machine, knees open against the pads (abduction) or squeeze in (adduction)
  seated_abduction() {
    const f = (s) => ({ ...SEAT, ...SEAT_GRIP, ...legBoth(leg(86, 86, lerp(6, 34, s)), leg(86, 86, lerp(6, 34, s))), ground: 1 });
    return { keys: arc(f, { ecc: 'BA' }), frames: { fL: 'p', fR: 'p' }, cam: { az: 10, el: 14 }, props: [SEAT_PROP] };
  },
  seated_adduction() {
    const f = (s) => ({ ...SEAT, ...SEAT_GRIP, ...legBoth(leg(86, 86, lerp(34, 6, s)), leg(86, 86, lerp(34, 6, s))), ground: 1 });
    return { keys: arc(f, { ecc: 'BA' }), frames: { fL: 'p', fR: 'p' }, cam: { az: 10, el: 14 }, props: [SEAT_PROP] };
  },
  // on the back, legs long and a hand's width up, quick small alternating kicks
  flutter() {
    const n = 8, poses = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI, d = 9 * Math.sin(a); poses.push({ ...LIE, ...LIE_ARMS, ...legBoth(leg(18 + d, 4), leg(18 - d, 4)), ground: 0 }); }
    return { keys: loop(poses), frames: LIE_FR, period: 1.6, cam: { az: 70, el: 14 }, props: LIE_MAT };
  },
  // on the back, legs up off the floor, crossing over each other side to side
  scissor() {
    const n = 8, poses = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI, x = 16 * Math.cos(a); poses.push({ ...LIE, ...LIE_ARMS, ...legBoth(leg(28, 4, x), leg(32, 4, -x)), ground: 0 }); }
    return { keys: loop(poses), frames: LIE_FR, period: 1.8, cam: { az: 20, el: 30 }, props: LIE_MAT };
  },
  // on the back, arms to the ceiling and legs in a tabletop; the opposite arm and leg reach long, then swap
  dead_bug() {
    const up = arm(90, 8, 4), over = arm(168, 10, 6);
    const N0 = { ...LIE, ...up, hR: mir(up.hL), eR: mir(up.eL), ...legBoth(leg(88, 90), leg(88, 90)), ground: 0 };
    const A = { ...N0, ...over, ...legR(leg(14, 6)) }; // left arm back, right leg long
    const B = { ...N0, hR: mir(over.hL), eR: mir(over.eL), ...leg(14, 6) }; // right arm back, left leg long
    return { keys: [{ t: 0, p: N0 }, { t: 0.06, p: N0 }, { t: 0.25, p: A }, { t: 0.31, p: A }, { t: 0.5, p: N0 }, { t: 0.56, p: N0 }, { t: 0.75, p: B }, { t: 0.81, p: B }], frames: { fL: 'p', fR: 'p' }, period: 5, cam: { az: 70, el: 20 }, props: LIE_MAT };
  },
  // flat on the back with the arms overhead, then fold: hands meet the shins over the hips
  v_up() {
    const f = (s) => {
      const a = arm(lerp(178, 95, s), 10, 4);
      return { ...LIE, root: [0, lerp(0.14, 0.13, s), lerp(0, 0.05, s)], rot: [lerp(-90, -62, s), 0, 0], spine: [lerp(0, 38, s), 0, 0], neck: [lerp(11, 20, s), 0, 0], ...a, ...legBoth(leg(lerp(4, 96, s), 4), leg(lerp(4, 96, s), 4)), ground: 0 };
    };
    return { keys: arc(f, { ecc: 'BA', holdA: 0.12, holdB: 0.08 }), frames: { fL: 'p', fR: 'p' }, period: 2.8, cam: { az: 80, el: 12 }, props: LIE_MAT };
  },
  // legs held straight up, the shoulders curl off the mat to reach the toes
  toe_touch() {
    const f = (s) => { const a = arm(lerp(92, 100, s), 10, 4); return { ...LIE, spine: [lerp(0, 34, s), 0, 0], neck: [lerp(11, 24, s), 0, 0], ...a, ...legBoth(leg(86, 4), leg(86, 4)), ground: 0 }; };
    return { keys: arc(f, { ecc: 'BA' }), frames: { fL: 'p', fR: 'p' }, period: 2.2, cam: { az: 80, el: 12 }, props: LIE_MAT };
  },
  // a martial-arts front kick from a guard: knee chambers, the foot snaps out and back, the foot comes down
  front_kick() {
    const guard = arm(28, 14, 128), g = { ...guard, hR: mir(guard.hL), eR: mir(guard.eL) };
    const base = { ...STAND, ...g, rot: [-4, 0, 0], ...SUPPORT_R, fR: [-0.11, 0.075, -0.06] };
    const A = { ...base, ...leg(0, 4), ground: [1, 1] };
    const C = { ...base, rot: [-8, 0, 0], ...leg(78, 105), ground: [0, 1], pitch: [-20, 0] };
    const K = { ...base, rot: [-14, 0, 0], ...leg(84, 6), ground: [0, 1], pitch: [-35, 0] };
    return { keys: [{ t: 0, p: A }, { t: 0.1, p: A }, { t: 0.34, stop: false, p: C }, { t: 0.5, p: K }, { t: 0.57, p: K }, { t: 0.72, stop: false, p: C }, { t: 0.92, p: A }], frames: { fL: 'p' }, period: 2.8, cam: { az: 70 } };
  },
};
// ---------- stretch_static by kind: the named stretches, each in its own position ----------
// A held stretch eases a little deeper on each breath out: A is the start, B the deeper hold.
const ease = (A, B, period = 5) => ({ keys: rep(A, B, { holdA: 0.22, holdB: 0.28 }), period });
// sitting on the floor, legs long in front
const SITF = { root: [0, 0.15, -0.05], rot: [-8, 0, 0], neck: [4, 0, 0], ground: 0, pitch: 0 };
const sitLegs = (pitch) => legBoth(leg(82 + pitch, 4), leg(82 + pitch, 4));
const FLOOR_MAT = [['mat', { z0: -0.6, z1: 0.9 }]];
const STRETCH_KINDS = {
  // on all fours, the back rounds up to the ceiling (cat) and sinks down with the head up (cow)
  cat_cow() {
    const A = { ...QUAD, spine: [13, 0, 0], neck: [8, 0, 0], root: [0, 0.47, -0.04] }, B = { ...QUAD, spine: [-12, 0, 0], neck: [-34, 0, 0], root: [0, 0.465, -0.005] };
    return { keys: rep(A, B, { holdA: 0.18, holdB: 0.18 }), frames: QUAD_FR, period: 5, cam: { az: 88, el: 10 }, props: QUAD_MAT };
  },
  // sitting, legs long, fold forward from the hips, hands slide down the shins toward the feet
  seated_fold() {
    const f = (s) => { const p = lerp(-8, 38, s); return { ...SITF, rot: [p, 0, 0], spine: [lerp(4, 22, s), 0, 0], neck: [lerp(4, 14, s), 0, 0], ...sitLegs(p + 8), ...arm(lerp(80, 138, s), 10, 8) }; };
    return { keys: arc(f, { holdA: 0.2, holdB: 0.3 }), frames: { fL: 'p', fR: 'p' }, period: 5, cam: { az: 85, el: 10 }, props: FLOOR_MAT };
  },
  // sitting, the soles of the feet together and the knees falling open; hands hold the feet
  butterfly() {
    const legs = (k) => ({ fL: [0.05, -0.06, 0.3], kL: [1, k, 0.2] });
    const A = { ...SITF, rot: [0, 0, 0], ...legs(0.7), ...arm(42, 8, 34) };
    const B = { ...A, rot: [10, 0, 0], spine: [10, 0, 0], ...legs(0.3), ...arm(50, 8, 28) };
    return { ...ease(A, B), frames: { fL: 'p', fR: 'p' }, cam: { az: 25, el: 22 }, props: FLOOR_MAT };
  },
  // sitting cross-legged, tall, hands on the knees, slow breaths
  cross_legged() {
    const A = { ...SITF, rot: [0, 0, 0], neck: [0, 0, 0], fL: [-0.12, -0.06, 0.2], kL: [1, 0.5, 0.3], fR: [0.12, -0.06, 0.26], kR: [-1, 0.5, 0.3], ...arm(34, 26, 24) };
    const B = { ...A, root: [0, 0.153, -0.05], spine: [-4, 0, 0] };
    return { ...ease(A, B, 6), frames: { fL: 'p', fR: 'p' }, cam: { az: 20, el: 18 }, props: FLOOR_MAT };
  },
  // sitting, legs long, the chest turns to one side: one hand on the floor behind, the other across the knee
  seated_twist() {
    const A = { ...SITF, rot: [0, 0, 0], ...sitLegs(8), ...arm(-28, 26, 4), hR: [0.12, -0.02, 0.3], eR: [-0.6, -0.6, 0.3] };
    const B = { ...A, spine: [0, 34, 0], neck: [0, 22, 0] };
    return { ...ease(A, B), frames: { fL: 'p', fR: 'p' }, cam: { az: 30, el: 18 }, props: FLOOR_MAT };
  },
  // on the back, both knees hugged in to the chest, head resting
  knee_hug() {
    const A = { ...LIE, ...legBoth(leg(108, 128), leg(108, 128)), ...arm(62, 18, 70), ground: 0 };
    const B = { ...A, ...legBoth(leg(122, 132), leg(122, 132)), spine: [8, 0, 0] };
    return { ...ease(A, B), frames: { fL: 'p', fR: 'p' }, cam: { az: 75, el: 16 }, props: LIE_MAT };
  },
  // on the back, arms out wide, both bent knees lowered to one side while the shoulders stay down
  lying_twist() {
    const arms = { hL: [0.72, 0.05, -0.42], eL: [0, 1, 0] };
    const A = { ...LIE, ...arms, ...legBoth(leg(80, 90, 0), leg(80, 90, 0)), ground: 0 };
    const B = { ...A, ...legBoth(leg(80, 90, 38), leg(80, 90, -38)), neck: [11, -30, 0] };
    return { ...ease(A, B), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 20, el: 40 }, props: LIE_MAT };
  },
  // on the back, one straight leg drawn up toward the face with both hands behind the thigh
  lying_hamstring() {
    const A = { ...LIE, ...legBoth(leg(70, 6), leg(4, 4)), ...arm(70, 12, 40), ground: 0, spine: [6, 0, 0] };
    const B = { ...A, ...legBoth(leg(92, 4), leg(4, 4)), ...arm(82, 12, 30) };
    return { ...ease(A, B), frames: { fL: 'p', fR: 'p' }, cam: { az: 80, el: 12 }, props: LIE_MAT };
  },
  // hands and feet on the floor, hips pushed up and back into an upside-down V, heels pressing down
  down_dog() {
    const A = { root: [0, 0.6, 0], rot: [124, 0, 0], neck: [-6, 0, 0], hL: [0.19, 0.05, 0.78], eL: [0.6, 0.6, 0], fL: [0.11, 0.1, -0.44], kL: [0, -0.4, 1], ground: 0.6, pitch: 22 };
    const B = { ...A, root: [0, 0.63, -0.02], rot: [128, 0, 0], ground: 0.9, pitch: 8 };
    return { ...ease(A, B), frames: { hL: 'w', hR: 'w' }, cam: { az: 85, el: 8 }, props: [['mat', { z0: -0.7, z1: 1.05 }]] };
  },
  // a deep squat held at the bottom, feet wide and turned out, elbows pressing the knees apart, palms together
  deep_squat() {
    const A = { root: [0, 0.3, -0.08], rot: [26, 0, 0], neck: [-14, 0, 0], aux: [0, 28], fL: [0.2, 0.075, 0.02], kL: [0.5, 0, 1], hL: [0.02, 0.0, 0.27], eL: [1, -0.4, 0.2] };
    const B = { ...A, root: [0, 0.28, -0.07], rot: [22, 0, 0] };
    return { ...ease(A, B), cam: { az: 30, el: 10 } };
  },
  // standing tall, fingers laced, both arms reaching straight overhead
  overhead_reach() {
    const a = arm(172, 6, 6), A = { ...STAND, ...a }, B = { ...STAND, ...arm(178, 4, 2), spine: [-6, 0, 0], neck: [-8, 0, 0], root: [0, 0.845, 0] };
    return { ...ease(A, B), cam: { az: 50 } };
  },
  // standing, hands clasped behind the back, arms lifting as the chest opens
  behind_back() {
    const A = { ...STAND, ...arm(-28, -6, 12) }, B = { ...STAND, ...arm(-48, -4, 6), spine: [-8, 0, 0], neck: [-6, 0, 0] };
    return { ...ease(A, B), cam: { az: 120 } };
  },
  // the neck: chin to the chest, or the head back, or the head turned to look over the shoulder
  neck_flex() { return { ...ease({ ...STAND, ...DOWN, neck: [16, 0, 0] }, { ...STAND, ...DOWN, neck: [40, 0, 0] }), cam: { az: 70 } }; },
  neck_extend() { return { ...ease({ ...STAND, ...DOWN, neck: [-10, 0, 0] }, { ...STAND, ...DOWN, neck: [-36, 0, 0] }), cam: { az: 70 } }; },
  neck_turn() { return { ...ease({ ...STAND, ...DOWN, neck: [0, 20, 0] }, { ...STAND, ...DOWN, neck: [0, 60, 0] }), cam: { az: 20 } }; },
};

// The same pose on the other side: left and right swap, sideways offsets and turns flip.
function swapLR(P) {
  const o = { ...P };
  for (const [a, b] of [['hL', 'hR'], ['eL', 'eR'], ['fL', 'fR'], ['kL', 'kR']]) {
    if (P[a] === undefined && P[b] === undefined) continue;
    const L = P[a], R = P[b] || (L && mir(L));
    o[a] = R && mir(R); o[b] = L && mir(L);
  }
  for (const k of ['pitch', 'ground', 'wrist']) if (Array.isArray(P[k])) o[k] = [P[k][1], P[k][0]];
  if (P.root) o.root = [-P.root[0], P.root[1], P.root[2]];
  for (const k of ['rot', 'spine', 'neck']) if (P[k]) o[k] = [P[k][0], -P[k][1], -P[k][2]];
  return o;
}
// A rep to the left, back to the middle, then the same to the right (M: middle, S(s): the left side at s).
function bothSides(M, S, { hold = 0.06, period = 4.4 } = {}) {
  const L = S(1), R = swapLR(L), l = S(0.5), r = swapLR(l);
  return { keys: [{ t: 0, p: M }, { t: hold, p: M }, { t: 0.14, stop: false, p: l }, { t: 0.25, p: L }, { t: 0.25 + hold, p: L }, { t: 0.4, stop: false, p: l },
    { t: 0.5, p: M }, { t: 0.5 + hold, p: M }, { t: 0.64, stop: false, p: r }, { t: 0.75, p: R }, { t: 0.75 + hold, p: R }, { t: 0.9, stop: false, p: r }], period };
}

// ---------- squat family: each kind of squat with its own stance, depth, lean and load ----------
// One path for all (the load stays over the mid-foot: the hips go back as the torso leans in), shaped by:
// w foot half-width, out toes out (the knees follow), p0/p1 lean at top/bottom, y0/y1 hip height top/bottom, z hip offset.
function squatAt(s, { w = 0.17, out = 18, p0 = 2, p1 = 30, y0 = 0.835, y1 = 0.4, z = 0.018, fwd = 0.03 } = {}) {
  const p = lerp(p0, p1, s);
  return { root: [0, lerp(y0, y1, s), z + fwd * s - 0.52 * sin(p)], rot: [p, 0, 0], neck: [-p * 0.6, 0, 0], aux: [0, out], fL: [w, 0.075, -0.02], kL: [sin(out), 0, cos(out)] };
}
const RACK = { hL: [0.22, 0.26, 0.19], eL: [0.25, -0.45, 1] }; // bar across the front of the shoulders, elbows high
const RACK_DB = { hL: [0.24, 0.27, 0.12], eL: [0.6, -0.6, 0.6] }; // a weight resting on each shoulder
const GOBLET = { hL: [0.07, 0.13, 0.2], eL: [0.5, -1, 0] }; // one weight held at the chest
// the usual load for a squat stance: bar on the back, weights hanging at the sides, one weight at the chest, or arms forward
function squatLoad(params, o, more = {}) {
  const k = kind(params.equipment), bar = HEAVY(k), db = k === 'dumbbell';
  const f = (s) => {
    const P = squatAt(s, o);
    if (bar) Object.assign(P, ON_BACK);
    else if (db) { P.hL = hangW(P, lerp(0.3, 0.37, s)); P.eL = [0.3, 0, -1]; }
    else if (k !== 'none' && k !== 'machine' && k !== 'suspension') Object.assign(P, GOBLET);
    else Object.assign(P, arm(lerp(8, 85, s), 6, 10));
    return P;
  };
  const h = bar ? hold(k === 'smith' ? 'smith' : 'barbell') : db ? hold('dumbbell', { axis: 'z' }) : k === 'cable' || k === 'band' ? hold(k, { anchor: [0, 0.1, 0.75], attach: 'rope' })
    : ['kettlebell', 'plate', 'medball'].includes(k) ? hold(k, { both: true }) : hold('none');
  if (k === 'smith') h.hprops.push(['smith', { z: o.z ?? 0 }]);
  return { keys: arc(f, { ecc: 'AB', ...more }), frames: db ? { hL: 'w', hR: 'w' } : undefined, ...h };
}
const SQUAT_VARIANTS = {
  // wide stance, toes and knees turned well out, torso tall; a single weight hangs between the legs
  sumo(params) {
    const k = kind(params.equipment), o = { w: 0.3, out: 36, p1: 14, y0: 0.8, y1: 0.44 };
    if (HEAVY(k) || k === 'none' || k === 'machine' || k === 'suspension') {
      if (HEAVY(k)) return squatLoad(params, o);
      const f = (s) => ({ ...squatAt(s, o), hL: [0.05, 0.08, 0.27], eL: [1, -0.5, 0] }); // hands together at the chest
      return { keys: arc(f, { ecc: 'AB' }), cam: { az: 30 } };
    }
    const f = (s) => { const P = squatAt(s, o); return { ...P, hL: hangW(P, 0.07, 0.03), eL: [1, 0, -0.3] }; };
    const h = k === 'cable' || k === 'band' ? hold(k, { anchor: [0, 0.1, 0.75], attach: 'rope' }) : hold(k === 'dumbbell' ? 'dumbbell' : k, { both: true });
    return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 30 }, ...h };
  },
  // the load in front: bar in the front rack (or a weight on each shoulder), the torso stays nearly upright
  front(params) {
    const k = kind(params.equipment), o = { out: 16, p1: 16, y1: 0.41, z: 0.0 };
    const sides = SIDES(k), arms = sides ? RACK_DB : RACK;
    const f = (s) => ({ ...squatAt(s, o), ...arms });
    const h = sides ? hold(k, { axis: 'z' }) : k === 'cable' || k === 'band' ? hold(k, { anchor: [0, 0.1, 0.75] }) : k === 'none' || k === 'suspension' || k === 'machine' ? hold('none') : hold(k === 'smith' ? 'smith' : k === 'ez' ? 'ez' : 'barbell');
    if (k === 'smith') h.hprops.push(['smith', { z: 0.08 }]);
    return { keys: arc(f, { ecc: 'AB' }), ...h };
  },
  // the bar sits in the crooks of the elbows, hands together in front of the belly
  zercher(params) {
    const f = (s) => ({ ...squatAt(s, { out: 18, p1: 22, y1: 0.42, z: 0.0 }), hL: [0.12, -0.02, 0.3], eL: [1, -0.6, 0] });
    return { keys: arc(f, { ecc: 'AB' }), ...hold(kind(params.equipment) === 'smith' ? 'smith' : 'barbell') };
  },
  // arms locked straight overhead, a wide grip on a bar; the chest stays up so the load stays over the feet
  overhead(params) {
    const k = kind(params.equipment), uni = params.unilateral && !HEAVY(k);
    const up = arm(174, HEAVY(k) ? 24 : 12, 2), side = arm(88, 82, 6);
    const f = (s) => ({ ...squatAt(s, { w: 0.19, out: 20, p1: 18, y1: 0.43, z: 0.0 }), ...up, ...(uni ? { hR: mir(side.hL), eR: mir(side.eL) } : {}) });
    const h = HEAVY(k) || k === 'none' && !uni ? hold(HEAVY(k) ? 'barbell' : 'none') : hold(k === 'none' || k === 'machine' || k === 'suspension' ? 'none' : k, { uni, axis: 'x', anchor: [0, 0.1, 0.75] });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 60 }, ...h };
  },
  // arms sweep from out in front at the bottom up overhead as the legs drive up
  reach() {
    const f = (s) => ({ ...squatAt(s, { p1: 26, y1: 0.42 }), ...arm(lerp(176, 92, s), 10, 4) });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 60 } };
  },
  // sit back onto a box, pause seated, then stand
  box(params) {
    const k = kind(params.equipment), bar = HEAVY(k), o = { p1: bar ? 30 : 28, y1: 0.49 };
    const r = squatLoad(params, o, { holdB: 0.16 }), pz = squatAt(1, o).root[2];
    r.props = [...(r.props || []), ['box', { h: 0.36, z: pz - 0.1, w: 0.42, d: 0.32 }]];
    return r;
  },
  // back flat against a wall, thighs level, held
  wall_sit(params) {
    const k = kind(params.equipment);
    const A = { root: [0, 0.49, -0.19], neck: [0, 0, 0], fL: [0.13, 0.075, 0.18], kL: [0.15, 0.3, 1], ...(SIDES(k) ? {} : arm(84, 8, 6)) };
    if (SIDES(k)) { A.hL = hangW(A, 0.3); A.eL = [0.3, 0, -1]; }
    const B = { ...A, root: [0, 0.48, -0.19] };
    if (SIDES(k)) B.hL = hangW(B, 0.3);
    return { keys: rep(A, B, { holdA: 0.25, holdB: 0.25 }), period: 5, frames: SIDES(k) ? { hL: 'w', hR: 'w' } : undefined, cam: { az: 80 }, props: [['wall', { z: -0.37, w: 1.0, h: 1.6 }]], ...hold(SIDES(k) ? k : 'none', { axis: 'z' }) };
  },
  // back against a wall, sliding down to thighs level and back up
  wall_slide() {
    const f = (s) => ({ root: [0, lerp(0.73, 0.49, s), -0.19], neck: [0, 0, 0], fL: [0.13, 0.075, 0.18], kL: [0.15, 0.3, 1], ...arm(lerp(10, 84, s), 8, 6) });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 80 }, props: [['wall', { z: -0.37, w: 1.0, h: 1.6 }]] };
  },
  // feet very wide: the hips sink over one foot while the other leg goes straight, toes up, then across to the other side
  cossack(params) {
    const k = kind(params.equipment), load = k !== 'none' && k !== 'machine' && k !== 'suspension';
    const arms = load ? GOBLET : arm(82, 10, 24);
    const M = { root: [0, 0.74, 0], aux: [0, 30], fL: [0.42, 0.075, 0], fR: [-0.42, 0.075, 0], kL: [0.5, 0, 1], kR: [-0.5, 0, 1], ...arms };
    const S = (s) => ({ ...M, root: [lerp(0, 0.24, s), lerp(0.74, 0.44, s), lerp(0, -0.12, s)], rot: [lerp(0, 26, s), 0, 0], neck: [lerp(0, -16, s), 0, 0], kR: [-0.2, lerp(0, 0.8, s), 1], ground: [1, 1 - s], pitch: [0, lerp(0, -50, s)] });
    return { ...bothSides(M, S), cam: { az: 15, el: 10 }, ...hold(load ? (k === 'dumbbell' ? 'dumbbell' : HEAVY(k) ? 'none' : k) : 'none', { both: true, anchor: [0, 0.1, 0.75], attach: 'rope' }) };
  },
  // up on the toes, the knees travel far forward while the hips stay open: thighs and torso lean back in one line
  sissy(params) {
    if (params.position === 'kneeling') { // knees down, the body leans back in one line from the knees
      const f = (s) => { const b = lerp(0, 38, s); return { ...KNEEL, root: [0, 0.07 + 0.41 * cos(b), 0.02 - 0.41 * sin(b)], rot: [-b, 0, 0], neck: [b * 0.6, 0, 0], ...arm(lerp(70, 84, s), 8, 10) }; };
      return { keys: arc(f, { ecc: 'AB' }), cam: { az: 85 }, props: [['mat', { z0: -0.6, z1: 0.5 }]] };
    }
    const f = (s) => {
      const a = lerp(4, 58, s), b = lerp(2, 34, s), ank = [0, 0.1, 0.0];
      const kz = ank[2] + 0.36 * sin(a), ky = ank[1] + 0.36 * cos(a);
      return { root: [0, ky + 0.36 * cos(b) + 0.05, kz - 0.36 * sin(b)], rot: [-b, 0, 0], neck: [b * 0.7, 0, 0], fL: [0.12, 0.1, 0.0], kL: [0.12, 0, 1], ground: 0, pitch: lerp(20, 45, s), ...arm(lerp(40, 75, s), 10, 12) };
    };
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 85 } };
  },
  // on one leg: the back knee bends and drops toward the floor behind as the hips sink, arms out front to balance
  skater() {
    const f = (s) => ({ root: [0, lerp(0.83, 0.5, s), lerp(0.0, -0.13, s)], rot: [lerp(4, 36, s), 0, 0], neck: [lerp(-2, -20, s), 0, 0], aux: [0, 10], fL: [0.1, 0.075, 0.03], kL: [0.15, 0, 1],
      ...legR(leg(lerp(-4, 8, s), lerp(75, 100, s))), ground: [1, 0], pitch: [0, 30], ...arm(lerp(20, 80, s), 8, 8) });
    return { keys: arc(f, { ecc: 'AB' }), frames: { fR: 'p' }, cam: { az: 70 } };
  },
  // feet together, knees forward over the toes
  narrow(params) { return squatLoad(params, { w: 0.09, out: 6, p1: 26, y1: 0.43 }); },
  // fingers laced behind the head, elbows wide, chest up
  prisoner() {
    const f = (s) => ({ ...squatAt(s, { p1: 24, y1: 0.42 }), hL: [0.14, 0.5, -0.06], eL: [1, 0.2, 0] });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 50 } };
  },
  // the deep squat held at the bottom, palms together, breathing
  deep() { return STRETCH_KINDS.deep_squat(); },
  // a quarter or half squat: same stance, shallow range
  partial(params) { return squatLoad(params, { p1: 16, y1: 0.66 }); },
};

// ---------- biceps_curl family: where the upper arm sits decides what the curl looks like ----------
// sat back on a 45 degree bench, the arms hang straight down behind the body line (a long stretch at the bottom)
const curlHold = (params, o = {}) => { const k = kind(params.equipment); return hold(k === 'none' || k === 'machine' ? 'dumbbell' : k, { axis: grip(params), uni: params.unilateral && SIDES(k), ...o }); };
const CURL_VARIANTS = {
  incline(params) {
    const a = 45, base = { ...onBench(SEAT_Y + 0.07, -0.16, a), fL: [0.15, 0.075, 0.42], kL: [0.15, 0.3, 1] };
    const f = (s) => ({ ...base, ...arm(-a + 6, 8, lerp(8, 132, s), [0, 1 - a / 90, 1]) });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 70, el: 10 }, props: [['bench', { y: SEAT_Y + 0.07, pz: -0.16, back: a, z1: 0.22, len: 0.5 }]], ...curlHold(params, { anchor: [0, 0.1, 0.7] }) };
  },
  // chest down on an incline pad, the arms hang straight to the floor in front of it and curl up
  spider(params) {
    const p = 45, base = { root: [0, 0.72, -0.2], rot: [p, 0, 0], neck: [-24, 0, 0], fL: [0.13, 0.075, -0.55], kL: [0.12, 0, 1], ground: 0, pitch: 40 };
    const pad = [chestW(base, [0, -0.32, 0.17]), chestW(base, [0, 0.2, 0.17])];
    const f = (s) => ({ ...base, ...arm(p + 2, 8, lerp(8, 128, s), [0, 1, 0]) });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 75, el: 8 }, ...curlHold(params, { anchor: [0, 0.1, 0.8] }),
      props: [['slab', { a: pad[0], c: pad[1], w: 0.34, t: 0.07 }], ['rod', { a: [0, 0.03, pad[0][2] + 0.1], c: [0, pad[0][1], pad[0][2] + 0.1], r: 0.035 }], ['box', { h: 0.05, w: 0.5, d: 0.08, z: pad[0][2] + 0.1, k: 'frame' }]] };
  },
  // standing bent over at the hips, arms hanging straight down from the shoulders, curl from there
  bent(params) {
    const p = 55, base = { root: [0, 0.79, -0.18], rot: [p, 0, 0], neck: [-26, 0, 0], fL: [0.13, 0.075, 0], kL: [0.2, 0, 1] };
    return upper(params, (s) => arm(p, 6, lerp(8, 128, s), [0, 1, 0]), { base, lower: { pose: {}, props: [] }, ecc: 'BA', hold: { axis: grip(params), anchor: [0, 0.1, 0.7] } });
  },
  // the elbows slide back as the bar drags up the front of the body instead of swinging out
  drag(params) {
    const hang = arm(4, 6, 10), top = { hL: [0.2, 0.0, 0.15], eL: [0.4, 0.2, -1] };
    return upper(params, (s) => mix(hang, top, s), { ecc: 'BA', hold: { axis: grip(params), anchor: [0, 0.1, 0.6] } });
  },
  // arms out to the sides at shoulder height from two high pulleys, the hands curl in toward the ears
  overhead(params) {
    const k = kind(params.equipment), c = k === 'band' ? 'band' : 'cable';
    return upper({ ...params, equipment: c }, (s) => arm(6, 86, lerp(10, 122, s), [0, 1, 0.2]), { ecc: 'BA', kind: c, cam: { az: 10 }, hold: { anchor: [1.25, 1.75, 0.05], attach: 'handle', uni: params.unilateral } });
  },
  // on the back on a flat bench, arms hanging off the sides, curl up toward the shoulders
  lying(params) {
    const k = kind(params.equipment);
    const f = (s) => ({ ...LIE_BENCH, ...arm(-62, 30, lerp(8, 125, s), [0, 0, 1]) });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 60, el: 20 }, props: [FLAT_BENCH], ...hold(k === 'none' || k === 'machine' ? 'dumbbell' : k, { axis: grip(params), anchor: [0, 0.3, 1.3] }) };
  },
  // a hammer grip curled across the body toward the opposite shoulder
  cross(params) {
    const hang = arm(4, 6, 10), top = { hL: [-0.04, 0.12, 0.22], eL: [0.6, -0.4, -0.6] };
    return upper({ ...params, grip: 'neutral' }, (s) => mix(hang, top, s), { ecc: 'BA', hold: { axis: 'z', anchor: [0, 0.1, 0.6] } });
  },
};

// ---------- bent_over_row family: the body's support decides the row ----------
const ROW_VARIANTS = {
  // under a bar (or table, rings, straps), body straight from the heels, chest pulled up to the hands
  inverted(params) {
    return PATTERNS.pull_up({ ...params, position: 'lying' });
  },
  // knees bent, feet flat: an easier inverted row, the body turns about the knees
  inverted_bent() {
    const fz = 0.6, ky = 0.43, by = 0.95; // feet flat under the knees, the body one line from knee to shoulders
    const f = (s) => { const al = lerp(6, 30, s); return { root: [0, ky + 0.36 * sin(al), fz - 0.36 * cos(al)], rot: [al - 90, 0, 0], neck: [10, 0, 0], hL: [0.3, by, 0], fL: [0.12, 0.075, fz], kL: [0.1, 0, 1], eL: [1, -0.4, -0.3] }; };
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, props: [['pullupBar', { y: by, z: 0, x: 0.6 }]], cam: { az: 70 } };
  },
  // chest down on an incline bench, arms hanging, the elbows drive back past the ribs
  chest(params) {
    const k = kind(params.equipment), p = 45, base = { root: [0, 0.72, -0.2], rot: [p, 0, 0], neck: [-24, 0, 0], fL: [0.13, 0.075, -0.55], kL: [0.12, 0, 1], ground: 0, pitch: 40 };
    const pad = [chestW(base, [0, -0.32, 0.17]), chestW(base, [0, 0.2, 0.17])], hang = arm(p, 8, 5), top = { hL: [0.27, -0.06, 0.12], eL: [0.4, 0.4, -1] };
    const f = (s) => ({ ...base, ...mix(hang, top, s) });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 75, el: 8 }, ...hold(k === 'none' || k === 'machine' ? 'dumbbell' : k, { axis: grip(params, SIDES(k) ? 'z' : 'x'), uni: params.unilateral && SIDES(k), anchor: [0, 0.1, 0.8] }),
      props: [['slab', { a: pad[0], c: pad[1], w: 0.34, t: 0.07 }], ['rod', { a: [0, 0.03, pad[0][2] + 0.1], c: [0, pad[0][1], pad[0][2] + 0.1], r: 0.035 }], ['box', { h: 0.05, w: 0.5, d: 0.08, z: pad[0][2] + 0.1, k: 'frame' }]] };
  },
  // seal row: lying face down along a high flat bench, the weight pulled up from the floor to the underside
  seal(params) {
    const k = kind(params.equipment), by = 0.75;
    const base = { root: [0, by + 0.13, 0], rot: [90, 0, 0], neck: [-20, 0, 0], ...legBoth(leg(-2, 4), leg(-2, 4)), ground: 0 };
    const hang = arm(90, 6, 5), top = { hL: [0.26, -0.04, 0.16], eL: [0.4, 0.4, -1] };
    const f = (s) => ({ ...base, ...mix(hang, top, s) });
    return { keys: arc(f, { ecc: 'BA' }), frames: { fL: 'p', fR: 'p' }, cam: { az: 75, el: 6 }, ...hold(k === 'none' || k === 'machine' ? 'barbell' : HEAVY(k) ? 'barbell' : k, { axis: SIDES(k) ? 'z' : 'x', anchor: [0, 0.1, 0.8] }),
      props: [['bench', { y: by, pz: 0, back: 0, z1: 0.42, len: 1.2, w: 0.32 }]] };
  },
  // high plank on a pair of dumbbells: one arm rows while the other holds the floor, then the other side
  renegade(params) {
    // feet up on a stability ball (params.support): the body runs level from the ball to the dumbbells
    const ball = params.support === 'ball', P = ball ? { root: [0, 0.6, 0.14], rot: [88, 0, 0], neck: [-14, 0, 0], fL: [0.1, 0.63, -0.63], ground: 0, kL: [0, 0, 1] } : { ...plankAt(21.5), fL: [0.2, 0.11, -0.63] };
    const flat = { ...P, hL: [0.24, 0.12, 0.52], eL: [0.7, -0.3, -0.7] };
    const S = (s) => { const top = { ...P, rot: [P.rot[0], 0, lerp(0, 10, s)], hL: lerp3([0.24, 0.12, 0.52], add(chestW(P, [0.26, -0.06, 0.08]), [0, 0.04, 0]), s), eL: [0.4, 1, -0.3] }; return top; };
    const k = kind(params.equipment);
    return { ...bothSides(flat, S, { period: 4 }), frames: { hL: 'w', hR: 'w' }, cam: { az: 60, el: 14 }, ...hold(k === 'kettlebell' ? 'kettlebell' : 'dumbbell', { axis: 'z' }), ...(ball ? { props: [['ball', { c: [0, 0.28, -0.63], r: 0.28 }]] } : {}) };
  },
  // standing tall, pulling a cable or band from in front at chest height to the ribs
  standing(params) {
    const k = kind(params.equipment), c = k === 'band' ? 'band' : 'cable';
    const reach = arm(84, 8, 6), top = { hL: [0.24, -0.02, 0.16], eL: [0.3, 0.1, -1] };
    return upper({ ...params, position: 'standing', equipment: c }, (s) => mix(reach, top, s), { ecc: 'BA', kind: c, base: { fL: [0.13, 0.075, 0.08], fR: [-0.13, 0.075, -0.18] }, hold: { anchor: [0, 1.05, 1.1], attach: params.unilateral ? 'handle' : 'bar' }, cam: { az: 75 } });
  },
  // torso flat to the floor; the bar leaves the floor dead still every rep and is pulled to the lower chest
  pendlay(params) {
    const p = 80, base = { root: [0, 0.62, -0.27], rot: [p, 0, 0], neck: [-40, 0, 0], fL: [0.15, 0.075, 0.0], kL: [0.2, 0, 1] };
    const floor = (P) => { const s = chestW(P, SH); return { hL: [0.27, 0.2, s[2] + 0.04], eL: [0.3, 0.4, -1] }; };
    const top = { hL: [0.24, 0.05, 0.22], eL: [0.3, 0.4, -1] };
    const f = (s) => { const w = floor(base), c = add(chestW(base, top.hL), [0, 0, 0]); return { ...base, hL: lerp3(w.hL, c, s), eL: top.eL }; };
    return { keys: arc(f, { ecc: 'BA', holdA: 0.16 }), frames: { hL: 'w', hR: 'w' }, cam: { az: 80 }, ...hold('barbell') };
  },
  // straddling a landmine (or T-bar), both hands on a handle under the chest, the bar end pivots on the floor behind
  tbar(params) {
    const p = 48, base = { root: [0, 0.78, -0.17], rot: [p, 0, 0], neck: [-26, 0, 0], fL: [0.17, 0.075, 0.0], kL: [0.25, 0, 1] };
    const hang = arm(p, 0, 6), top = { hL: [0.1, -0.06, 0.2], eL: [0.6, 0.4, -1] };
    const f = (s) => ({ ...base, ...mix({ ...hang, hL: [0.06, hang.hL[1], hang.hL[2]] }, top, s) });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 70 }, held: [{ name: 'handle', node: 'hands', axis: 'x' }], lines: [{ kind: 'lever', from: [0, 0.05, -1.25], to: 'hands' }] };
  },
};

// ---------- crunch family: the same curl of the spine from different set-ups ----------
const NAPE = { hL: [0.26, 0.5, 0.05], eL: [1, 0, 0.3] }; // fingertips at the back of the head, elbows wide
const LEGS_UP = legBoth(leg(88, 88), leg(88, 88)); // tabletop: thighs vertical, shins level
const ROPE_HEAD = { hL: [0.08, 0.44, 0.16], eL: [1, -0.6, 0.3] }; // rope ends held by the ears
const crunchLie = (o, A = {}, B = {}, ecc = 'BA') => ({ keys: rep({ ...LIE, ...NAPE, ...A }, { ...LIE, ...NAPE, spine: [38, 0, 0], neck: [22, 0, 0], ...A, ...B }, { ecc }), cam: { az: 70 }, props: [MAT], ...o });
const CRUNCH_VARIANTS = {
  // knees drawn up in a tabletop, the hips curl off the mat toward the ribs
  reverse() {
    const f = (s) => ({ ...LIE, root: [0, lerp(0.14, 0.19, s), lerp(0, 0.04, s)], rot: [lerp(-90, -114, s), 0, 0], spine: [lerp(0, 20, s), 0, 0], neck: [lerp(11, 30, s), 0, 0], ...LIE_ARMS, ...legBoth(leg(lerp(88, 112, s), lerp(88, 100, s)), leg(lerp(88, 112, s), lerp(88, 100, s))), ground: 0 });
    return { keys: arc(f, { ecc: 'BA' }), frames: LIE_FR, cam: { az: 75, el: 12 }, props: LIE_MAT };
  },
  // the shoulders curl up and turn, one elbow toward the opposite knee, then the other side
  twist() {
    const M = { ...LIE, ...NAPE, spine: [6, 0, 0], neck: [12, 0, 0] };
    const S = (s) => ({ ...M, spine: [lerp(6, 34, s), lerp(0, 26, s), 0], neck: [lerp(12, 22, s), 0, 0] });
    return { ...bothSides(M, S, { period: 4 }), cam: { az: 60, el: 18 }, props: [MAT] };
  },
  // both bent knees dropped to one side, the shoulders curl straight up: the obliques work
  side() { return crunchLie({ frames: { fL: 'p', fR: 'p' }, cam: { az: 40, el: 22 } }, { ...legBoth(leg(70, 95, 34), leg(70, 95, -34)), ground: 0 }, { spine: [32, 0, -8] }); },
  // legs held up in a tabletop through the whole set
  feet_up() { return crunchLie({ frames: { fL: 'p', fR: 'p' } }, { ...LEGS_UP, ground: 0 }); },
  // knees and chest come together: the legs tuck in as the shoulders curl up
  tuck() {
    const f = (s) => ({ ...LIE, ...NAPE, spine: [lerp(4, 38, s), 0, 0], neck: [lerp(11, 24, s), 0, 0], ...legBoth(leg(lerp(60, 112, s), lerp(70, 110, s)), leg(lerp(60, 112, s), lerp(70, 110, s))), ground: 0 });
    return { keys: arc(f, { ecc: 'BA' }), frames: { fL: 'p', fR: 'p' }, cam: { az: 75 }, props: [MAT] };
  },
  // arms long, the hands reach past the knees as the shoulders come up
  reach() {
    const f = (s) => ({ ...LIE, spine: [lerp(0, 36, s), 0, 0], neck: [lerp(11, 24, s), 0, 0], ...arm(lerp(40, 22, s), 10, 4) });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 70 }, props: [MAT] };
  },
  // arms straight overhead (often with a plate), the whole arm-and-torso line curls up together
  overhead(params) {
    const k = kind(params.equipment), load = ['plate', 'medball', 'dumbbell', 'kettlebell'].includes(k);
    const f = (s) => ({ ...LIE, spine: [lerp(0, 36, s), 0, 0], neck: [lerp(11, 22, s), 0, 0], ...arm(lerp(172, 120, s), 8, 4) });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 70 }, props: [MAT], ...(load ? hold(k, { both: true }) : {}) };
  },
  // tall kneeling under a high pulley, rope by the ears, the spine curls the elbows down toward the knees
  kneeling(params) {
    const c = kind(params.equipment) === 'band' ? 'band' : 'cable';
    const f = (s) => ({ ...KNEEL, root: [0, lerp(0.46, 0.42, s), lerp(0, -0.06, s)], rot: [lerp(8, 42, s), 0, 0], spine: [lerp(0, 40, s), 0, 0], neck: [lerp(-4, 16, s), 0, 0], ...ROPE_HEAD });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 75 }, props: [['mat', { z0: -0.5, z1: 0.6 }]], ...hold(c, { anchor: [0, 1.95, 0.45], attach: 'rope' }) };
  },
  // standing with the back to a high pulley (or band), rope by the ears, the spine curls forward
  standing(params) {
    const c = kind(params.equipment) === 'band' ? 'band' : 'cable';
    const f = (s) => ({ ...STAND, rot: [lerp(4, 26, s), 0, 0], spine: [lerp(0, 36, s), 0, 0], neck: [lerp(0, 14, s), 0, 0], root: [0, 0.83, lerp(0, -0.08, s)], kL: [0.15, 0, 1], ...ROPE_HEAD });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 75 }, ...hold(c, { anchor: [0, 1.95, -0.45], attach: 'rope' }) };
  },
  // sat in the machine, hands on the chest pad handles, the spine curls down
  seated() {
    const f = (s) => ({ ...MSEAT, rot: [lerp(-4, 16, s), 0, 0], spine: [lerp(0, 34, s), 0, 0], neck: [lerp(0, 14, s), 0, 0], hL: [0.2, 0.3, 0.1], eL: [1, -0.6, 0.2] });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 70 }, props: [SEAT_PROP], held: ['handL', 'handR'].map((node) => ({ name: 'handle', node, axis: 'x' })) };
  },
  // lying back over a stability ball, feet flat; the trunk curls up from an arch over the ball
  ball() {
    // the hips sit on the ball's front, the lower back over its top
    const f = (s) => ({ root: [0, 0.65, 0.2], rot: [lerp(-80, -40, s), 0, 0], spine: [lerp(0, 22, s), 0, 0], neck: [lerp(4, 22, s), 0, 0], fL: [0.17, 0.075, 0.62], kL: [0.2, 0.3, 1], ...NAPE });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 75 }, props: [['ball', { c: [0, 0.3, -0.1], r: 0.3 }]] };
  },
};

// ---------- lunge family: which way the foot steps, and where the load rides ----------
// arms and load for a lunge: bar on the back, weights at the sides, a front rack or the arms locked overhead
function lungeLoad(params) {
  const k = kind(params.equipment), bar = HEAVY(k), v = params.arms;
  if (v === 'overhead') { const up = arm(174, bar ? 22 : 10, 2); return { arms: up, h: hold(bar ? 'barbell' : SIDES(k) || k === 'plate' || k === 'medball' ? k : 'none', { axis: 'x', both: k === 'plate' || k === 'medball', uni: params.unilateral && SIDES(k) }) }; }
  if (v === 'rack') return { arms: SIDES(k) ? RACK_DB : RACK, h: SIDES(k) ? hold(k, { axis: 'z' }) : hold(bar ? 'barbell' : 'none') };
  if (v === 'goblet' || ['plate', 'medball'].includes(k)) return { arms: GOBLET, h: hold(k === 'none' ? 'none' : k, { both: true }) };
  return { arms: bar ? ON_BACK : SIDES(k) ? arm(2, 9, 8) : DOWN, h: hold(bar ? 'barbell' : SIDES(k) ? k : 'none', { axis: 'z' }) };
}
// standing, a step forward (or back), down until the back knee nearly touches; positions are for the left leg leading
const lungeStep = (arms, dz = 0) => {
  const A = { ...STAND, ...arms }, sh = (v) => [v[0], v[1], v[2] + dz];
  const Mid = { root: sh([0, 0.8, 0.12]), fL: sh([0.12, 0.22, 0.32]), fR: sh([-0.11, 0.09, 0.0]), pitch: [0, 10], ground: [0.4, 1], ...arms };
  const B = { root: sh([0, 0.5, 0.2]), rot: [10, 0, 0], fL: sh([0.12, 0.075, 0.55]), fR: sh([-0.12, 0.145, -0.24]), pitch: [0, 78], kL: [0.12, 0, 1], ...arms };
  return { A, Mid, B };
};
const LUNGE_VARIANTS = {
  // the front foot stays planted, the other leg steps back and down
  reverse(params) {
    const { arms, h } = lungeLoad(params), A = { ...STAND, ...arms };
    const Mid = { root: [0, 0.8, -0.1], fL: [0.11, 0.075, 0.0], fR: [-0.11, 0.2, -0.32], pitch: [0, 20], ground: [1, 0.3], ...arms };
    const B = { root: [0, 0.5, -0.33], rot: [10, 0, 0], fL: [0.12, 0.075, 0.0], fR: [-0.12, 0.145, -0.8], pitch: [0, 78], kL: [0.12, 0, 1], ...arms };
    return { keys: [{ t: 0, p: A }, { t: 0.08, p: A }, { t: 0.28, stop: false, p: Mid }, { t: 0.5, p: B }, { t: 0.58, p: B }, { t: 0.8, stop: false, p: Mid }], period: 3.6, cam: { az: 55 }, ...h };
  },
  // a big step out to the side: the hips sit back over that foot, the other leg stays straight
  lateral(params) {
    const { arms, h } = lungeLoad(params), A = { ...STAND, ...arms, fL: [0.11, 0.075, 0.0] };
    const Mid = { root: [0.1, 0.8, 0], fL: [0.32, 0.2, 0.02], ground: [0.4, 1], ...arms, fR: [-0.11, 0.075, 0.0] };
    const B = { root: [0.3, 0.48, -0.12], rot: [28, 0, 0], neck: [-16, 0, 0], aux: [0, 20], fL: [0.56, 0.075, 0.02], fR: [-0.11, 0.075, 0.0], kL: [0.4, 0, 1], kR: [-0.2, 0.5, 1], ...arms };
    return { keys: [{ t: 0, p: A }, { t: 0.08, p: A }, { t: 0.28, stop: false, p: Mid }, { t: 0.5, p: B }, { t: 0.58, p: B }, { t: 0.8, stop: false, p: Mid }], period: 3.6, cam: { az: 15, el: 8 }, ...h };
  },
  // the back leg crosses behind the front one, like a curtsy
  curtsy(params) {
    const { arms, h } = lungeLoad(params), A = { ...STAND, ...arms };
    const Mid = { root: [0, 0.8, -0.08], fL: [0.11, 0.075, 0.0], fR: [0.04, 0.2, -0.3], pitch: [0, 20], ground: [1, 0.3], ...arms };
    const B = { root: [0.04, 0.52, -0.22], rot: [10, 0, 0], fL: [0.12, 0.075, 0.0], fR: [0.24, 0.145, -0.62], pitch: [0, 78], kL: [0.12, 0, 1], kR: [0.4, 0, 1], ...arms };
    return { keys: [{ t: 0, p: A }, { t: 0.08, p: A }, { t: 0.28, stop: false, p: Mid }, { t: 0.5, p: B }, { t: 0.58, p: B }, { t: 0.8, stop: false, p: Mid }], period: 3.6, cam: { az: 30 }, ...h };
  },
  // forward lunges, left then right, stepping through
  walking(params) {
    const { arms, h } = lungeLoad(params), { A, Mid, B } = lungeStep(arms);
    const R = swapLR(B), RM = swapLR(Mid);
    return { keys: [{ t: 0, p: A }, { t: 0.04, p: A }, { t: 0.14, stop: false, p: Mid }, { t: 0.25, p: B }, { t: 0.29, p: B }, { t: 0.39, stop: false, p: Mid }, { t: 0.5, p: A }, { t: 0.54, p: A }, { t: 0.64, stop: false, p: RM }, { t: 0.75, p: R }, { t: 0.79, p: R }, { t: 0.89, stop: false, p: RM }], period: 6, cam: { az: 55 }, ...h };
  },
  // feet stay split, straight down and up
  static(params) { return PATTERNS.split_squat({ ...params, variant: undefined }); },
  // a long held lunge (warrior, crescent, low lunge): back leg long, hips sinking, arms reaching overhead
  hold(params) {
    const low = params.knee === 'down', up = arm(172, 8, 4);
    const A = low ? { root: [0, 0.43, 0.08], rot: [4, 0, 0], neck: [-6, 0, 0], fL: [0.12, 0.075, 0.5], kL: [0.12, 0, 1], fR: [-0.12, 0.06, -0.52], kR: [-0.1, -1, 0.2], pitch: [0, -80], ground: [1, 0], ...up }
      : { root: [0, 0.55, 0.05], rot: [4, 0, 0], neck: [-6, 0, 0], fL: [0.12, 0.075, 0.55], kL: [0.12, 0, 1], fR: [-0.14, 0.075, -0.55], aux: [0, 0], kR: [-0.2, 0, 1], pitch: [0, 0], ground: [1, 1], ...up };
    const B = { ...A, root: [A.root[0], A.root[1] - 0.03, A.root[2] + 0.02], spine: [-6, 0, 0], neck: [-12, 0, 0] };
    return { ...ease(A, B), cam: { az: 70 }, props: low ? [['mat', { z0: -0.8, z1: 0.8 }]] : [] };
  },
  // a half squat, stepping sideways: one foot out, the other follows (a band round the knees or ankles)
  side_walk(params) {
    const sq = { root: [0, 0.72, -0.05], rot: [14, 0, 0], neck: [-8, 0, 0], aux: [0, 8], fL: [0.15, 0.075, 0], fR: [-0.15, 0.075, 0], kL: [0.15, 0, 1], ...HIPS_HANDS };
    const S = (s) => ({ ...sq, root: [0.06 * s, 0.72, -0.05], fL: [lerp(0.15, 0.34, s), 0.075 + 0.12 * Math.sin(Math.PI * Math.min(1, s * 1.4)), 0], ground: [s < 0.95 ? 0.3 : 1, 1] });
    return { ...bothSides(sq, S, { period: 3.2, hold: 0.04 }), frames: { hL: 'p', hR: 'p' }, cam: { az: 10, el: 10 } };
  },
};

// ---------- mobility_circle by kind: foam rolling, swings, halos and the single-joint drills ----------
const roller = (z) => ['rod', { a: [-0.32, 0.075, z], c: [0.32, 0.075, z], r: 0.075, k: 'pad' }];
// the body slides back and forth over a fixed roller: P(d) is the pose with the body shifted d metres along it
function rolling(P, zc, o = {}) {
  const f = (s) => P(lerp(-0.12, 0.12, s));
  return { keys: arc(f, { holdA: 0.04, holdB: 0.04, ecc: 'AB' }), period: 3.2, cam: { az: 80, el: 14 }, props: [roller(zc), ['mat', { z0: -1.0, z1: 1.0 }]], ...o };
}
const MOB_VARIANTS = {
  // on the back, roller under the upper back, feet flat and hips up, fingers behind the head
  roll_back() {
    const base = { rot: [-78, 0, 0], neck: [14, 0, 0], fL: [0.14, 0.075, 0.55], kL: [0.12, 0.3, 1], ...NAPE };
    return rolling((d) => pin(base, [0, 0.1, -0.13], [0.16, d]), 0);
  },
  // face down on the forearms, roller under the front of the thighs, legs long
  roll_front() {
    const P = (d) => ({ root: [0, 0.22, d], rot: [80, 0, 0], neck: [-20, 0, 0], ...legBoth(leg(-4, 6), leg(-4, 6)), ground: 0, hL: [0.2, 0.04, 0.6], eL: [0.6, -0.2, -0.6] });
    return rolling(P, -0.2, { frames: { fL: 'p', fR: 'p', hL: 'w', hR: 'w' } });
  },
  // sitting on the roller (glutes, hamstrings, calves), hands on the floor behind, legs long
  roll_seat() {
    const P = (d) => ({ root: [0, 0.2, d], rot: [-45, 0, 0], neck: [24, 0, 0], ...legBoth(leg(42, 4), leg(42, 4)), ground: 0, pitch: 0, ...arm(-65, 18, 4, [0, 1, 0]) });
    return rolling(P, 0.3, { frames: { fL: 'p', fR: 'p' } });
  },
  // standing tall, one straight leg swings across the body and out to the side
  leg_swing_side() {
    const f = (s) => ({ ...STAND, ...HIPS_HANDS, ...leg(6, 6, lerp(-22, 40, s)), ...SUPPORT_R, ground: [0, 1] });
    return { keys: arc(f, { holdA: 0.02, holdB: 0.02 }), frames: { fL: 'p', hL: 'p', hR: 'p' }, period: 1.6, cam: { az: 5 } };
  },
  // a weight held in both hands circles the head, close around the neck
  halo(params) {
    const n = 8, poses = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI, c = [0.2 * Math.sin(a), 0.5, 0.06 + 0.2 * Math.cos(a)];
      poses.push({ ...STAND, hL: add(c, [0.06, 0, 0]), hR: add(c, [-0.06, 0, 0]), eL: [1, -0.6, 0.4], eR: [-1, -0.6, 0.4] });
    }
    const k = kind(params.equipment);
    return { keys: loop(poses), period: 3.2, cam: { az: 35, el: 10 }, ...hold(k === 'none' || k === 'machine' ? 'none' : k, { both: true }) };
  },
  // a stick or band held wide, arms straight, passed from the front of the hips over the head to behind the back
  pass_through() {
    const f = (s) => ({ ...STAND, ...arm(lerp(10, 222, s), 44, 2) });
    return { keys: arc(f, { holdA: 0.06, holdB: 0.06 }), period: 3.4, cam: { az: 60 }, held: [{ name: 'bar', node: 'hands', o: { len: 1.4 } }] };
  },
  // shoulders roll up, back and down, arms loose
  shoulder_roll() {
    const n = 8, poses = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI; const u = 0.035 + 0.035 * Math.sin(a); poses.push({ ...STAND, ...arm(8, 6, 10, [0, 0, 1], u), aux: [u, 0], spine: [-4 * Math.cos(a), 0, 0] }); }
    return { keys: loop(poses), period: 2.4, cam: { az: 70 } };
  },
  // straight arms raised in front all the way overhead and back down
  shoulder_flex() {
    const f = (s) => ({ ...STAND, ...arm(lerp(6, 176, s), 8, 4) });
    return { keys: arc(f, { holdA: 0.06, holdB: 0.08 }), period: 3.2, cam: { az: 70 } };
  },
  // straight arms raised out to the sides all the way overhead
  shoulder_abd() {
    const f = (s) => ({ ...STAND, ...arm(6, lerp(8, 172, s), 4, [0, 1, 0]) });
    return { keys: arc(f, { holdA: 0.06, holdB: 0.08 }), period: 3.2, cam: { az: 10 } };
  },
  // on the back, one straight leg up, drawing slow circles with the foot
  leg_circle() {
    const n = 8, poses = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI; poses.push({ ...LIE, ...LIE_ARMS, ...legBoth(leg(62 + 16 * Math.sin(a), 4, 16 * Math.cos(a)), leg(4, 4)), ground: 0 }); }
    return { keys: loop(poses), frames: LIE_FR, period: 3.2, cam: { az: 40, el: 30 }, props: LIE_MAT };
  },
};

// ---------- push_up family: hand width, what the body pivots on, and where the feet are ----------
// Straight body pivoting about the ankles (feet at height fy) or, kneeling, about the knees; L: pivot to shoulders.
function pushBody(al, { fy = 0.1, z0 = -0.63, knees = false } = {}) {
  if (knees) return { root: [0, 0.06 + 0.41 * sin(al), z0 + 0.41 * cos(al)], rot: [90 - al, 0, 0], neck: [-14, 0, 0], fL: [0.1, 0.1, z0 - 0.33], kL: [0.1, -0.7, 1], ground: 0, pitch: 80 };
  return { root: [0, fy + 0.77 * sin(al), z0 + 0.77 * cos(al)], rot: [90 - al, 0, 0], neck: [-14, 0, 0], fL: [0.1, fy, z0], ground: 0, kL: [0, 0, 1] };
}
// a push-up rep: shoulders from sy0 down to sy1 over hands at width hx on a surface hy high
function pushRep(o) {
  const { hx = 0.25, hy = 0, sy0 = 0.55, sy1 = 0.24, fy = 0.1, z0 = -0.63, knees = false, eL = [0.7, -0.3, -0.7] } = o;
  const L = knees ? 0.87 : 1.23, py = knees ? 0.06 : fy;
  const al = (sy) => Math.asin((sy + hy - py) / L) / D, a0 = al(sy0), a1 = al(sy1), hz = (knees ? z0 + 0.0 : z0) + L * cos(a0) + 0.02;
  const f = (s) => ({ ...pushBody(lerp(a0, a1, s), { fy, z0, knees }), hL: [hx, hy + 0.05, hz], eL });
  return { f, hz };
}
const PUSH_MAT = [['mat', { z0: -0.85, z1: 0.8 }]];
const PUSH_VARIANTS = {
  // on the knees, the body one line from the knees to the head
  knee() { const { f } = pushRep({ knees: true, z0: -0.2 }); return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: PUSH_MAT }; },
  // hands together under the chest (diamond, close grip), elbows brushing the ribs
  close() { const { f } = pushRep({ hx: 0.09, eL: [0.2, -0.3, -1] }); return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 60 }, props: PUSH_MAT }; },
  // hands well outside the shoulders
  wide() { const { f } = pushRep({ hx: 0.4, sy0: 0.5, sy1: 0.27, eL: [1, -0.2, -0.3] }); return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 40 }, props: PUSH_MAT }; },
  // feet up on a box behind, so the body slopes down to the hands
  decline() {
    const { f } = pushRep({ fy: 0.5, sy0: 0.53, sy1: 0.25 });
    return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [['box', { h: 0.42, z: -0.63, w: 0.5, d: 0.35 }]] };
  },
  // hands on a wall at chest height, standing feet back: the shallowest push-up
  wall() {
    const z0 = -0.2;
    const f = (s) => { const al = lerp(64, 56, s); return { ...pushBody(al, { z0, fy: 0.1 }), ground: 1, pitch: 0, neck: [-4, 0, 0], hL: [0.24, 1.1, z0 + 1.23 * cos(64) + 0.46], eL: [1, -0.6, -0.2] }; };
    const wz = -0.2 + 1.23 * cos(64) + 0.53;
    return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 75 }, props: [['wall', { z: wz, w: 1.2, h: 1.9 }]] };
  },
  // hips high in an upside-down V, the head lowers to the floor between the hands
  pike() {
    const f = (s) => ({ root: [0, lerp(0.66, 0.6, s), lerp(0.0, 0.07, s)], rot: [lerp(124, 148, s), 0, 0], neck: [lerp(-8, -24, s), 0, 0], hL: [0.24, 0.05, 0.74], eL: [1, -0.2, -0.4], fL: [0.11, 0.1, -0.42], kL: [0, -0.4, 1], ground: 0.6, pitch: 22 });
    return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 85, el: 8 }, props: [['mat', { z0: -0.7, z1: 1.05 }]] };
  },
  // hands very wide: the body lowers toward one hand while the other arm stays straight, then the other side
  archer() {
    const { f } = pushRep({ hx: 0.42, sy0: 0.48, sy1: 0.33, eL: [1, -0.2, -0.3] });
    const M = f(0), S = (s) => { const P = f(s); return { ...P, root: [0.1 * s, P.root[1], P.root[2]], rot: [P.rot[0], 0, -8 * s] }; };
    return { ...bothSides(M, S, { period: 5 }), frames: { hL: 'w', hR: 'w' }, cam: { az: 30, el: 18 }, props: PUSH_MAT };
  },
  // straight arms, only the shoulder blades move: the chest sinks between them, then pushes the floor away
  scapula() {
    const { f } = pushRep({ sy0: 0.55, sy1: 0.5 });
    return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, period: 2.4, cam: { az: 70 }, props: PUSH_MAT };
  },
  // in the top of the push-up, one hand taps the opposite shoulder, then the other
  shoulder_tap() {
    const { f, hz } = pushRep({ z0: -0.63 }), top = { ...f(0), fL: [0.2, 0.1, -0.63] };
    const tap = add(chestW(top, [-0.18, 0.24, 0.12]), [0, 0.0, 0]);
    const S = (s) => ({ ...top, rot: [top.rot[0], 0, 6 * s], hL: lerp3([0.25, 0.05, hz], tap, s), eL: [0.4, 1, -0.4] });
    return { ...bothSides(top, S, { period: 4.4 }), frames: { hL: 'w', hR: 'w' }, cam: { az: 50, el: 14 }, props: PUSH_MAT };
  },
};

// The cable or band on a standing leg lift runs from a low anchor to the ankle.
function cableLeg(params, anchor) {
  const k = kind(params.equipment);
  if (k !== 'cable' && k !== 'band') return {};
  const r = { held: [], lines: [{ kind: k, from: anchor, to: 'footL' }], hprops: [], stacks: [] };
  if (k === 'cable') { const t = tower(anchor, 'footL'); r.hprops.push(t.prop); r.stacks.push(t.stack); }
  else r.hprops.push(['post', { x: anchor[0], z: anchor[2] + (anchor[2] >= 0 ? 0.06 : -0.06), h: anchor[1] + 0.1 }]);
  return r;
}

// ---------- plank family: each hold or plank drill in its own position ----------
// A hold breathes: the hips rise a centimetre and settle.
const breathe = (A, dy = 0.01) => ({ keys: rep(A, { ...A, root: [A.root[0], A.root[1] + dy, A.root[2]] }, { holdA: 0.25, holdB: 0.25 }), period: 4.5 });
const FOREARM = { ...plankAt(9.6, -0.65), hL: [0.15, 0.05, 0.83], eL: [0.2, 0, 1] }; // forearm plank, elbows under the shoulders
// opposite arm and leg (or just one of them) reach long from a plank, then the other side
function plankReach(P, { armUp = false, legUp = false } = {}) {
  const sh = chestW(P, SH);
  const S = (s) => {
    const o = { ...P, hR: mir(P.hL), fR: [-P.fL[0], P.fL[1], P.fL[2]] };
    if (armUp) o.hL = lerp3(P.hL, [0.2, sh[1] + 0.02, sh[2] + 0.5], s);
    if (legUp) o.fR = [-P.fL[0], lerp(P.fL[1], P.fL[1] + 0.26, s), P.fL[2] + 0.03 * s];
    if (legUp) o.pitch = [0, lerp(0, 30, s)];
    return o;
  };
  return { ...bothSides({ ...P, hR: mir(P.hL) }, S, { period: 4.6 }), frames: { hL: 'w', hR: 'w' }, cam: { az: 50, el: 16 }, props: PUSH_MAT };
}
const PLANK_VARIANTS = {
  // on straight arms, hands under the shoulders: the top of a push-up, held
  high() { return { ...breathe(PUSH_TOP), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: PUSH_MAT }; },
  // forearms down, the body one line from the knees
  kneeling() {
    const z0 = -0.2, al = Math.asin((0.305 - 0.06) / 0.87) / D, P = pushBody(al, { z0, knees: true });
    return { ...breathe({ ...P, hL: [0.15, 0.05, z0 + 0.87 * cos(al) + 0.27], eL: [0.2, 0, 1] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: PUSH_MAT };
  },
  // face up, heels on the floor and hands under the shoulders, the body straight from heels to head
  reverse() {
    const hz = 0.62, al = 23.5, P = { root: [0, 0.075 + 0.77 * sin(al), hz - 0.77 * cos(al)], rot: [al - 90, 0, 0], neck: [8, 0, 0], fL: [0.1, 0.075, hz], kL: [0, 0, 1], ground: 0, pitch: -50, eL: [0.2, -0.2, -1] };
    const sh = chestW(P, SH);
    return { ...breathe({ ...P, hL: [0.22, 0.05, sh[2] + 0.02] }, 0.012), frames: { hL: 'w', hR: 'w' }, cam: { az: 75 }, props: [['mat', { z0: -0.85, z1: 0.85 }]] };
  },
  // kneeling behind an ab wheel (or bar, ball): the hips open and the hands roll out until the body is long, then back
  rollout(params) {
    const k = kind(params.equipment);
    const f = (s) => {
      const th = lerp(4, 64, s), P = { root: [0, 0.07 + 0.39 * cos(th), 0.01 + 0.39 * sin(th)], rot: [lerp(70, 66, s), 0, 0], spine: [lerp(14, 0, s), 0, 0], neck: [-12, 0, 0], fL: [0.11, 0.08, -0.34], kL: [0.1, -0.7, 1], ground: 0, pitch: 90 };
      const sh = chestW(P, SH), dy = sh[1] - 0.17, dz = Math.sqrt(Math.max(0.0025, 0.49 * 0.49 - dy * dy));
      return { ...P, hL: [0.13, 0.17, sh[2] + dz], eL: [0.5, -0.2, -1] };
    };
    const h = HEAVY(k) ? hold('barbell') : { held: [{ name: 'plate', node: 'hands', rot: [0, 90, 0] }] }; // the wheel, rolling forward
    if (k === 'ball') delete h.held;
    return { keys: arc(f, { ecc: 'AB', holdB: 0.14 }), frames: { hL: 'w', hR: 'w' }, cam: { az: 80, el: 8 }, props: [['mat', { z0: -0.6, z1: 1.3 }]], ...h };
  },
  // forearm plank, the feet push the body back past the elbows and pull it forward again
  saw() {
    const f = (s) => ({ ...plankAt(9.6, lerp(-0.62, -0.78, s)), hL: [0.15, 0.05, 0.83], eL: [0.2, 0, 1] });
    return { keys: arc(f, { ecc: 'AB', holdA: 0.12, holdB: 0.12 }), frames: { hL: 'w', hR: 'w' }, period: 2.6, cam: { az: 75 }, props: [['mat', { z0: -0.95, z1: 0.95 }]] };
  },
  // on all fours, the opposite arm and leg reach long, then the other pair
  bird_dog() {
    const sh = chestW(QUAD, SH), M0 = { ...QUAD, hR: mir(QUAD.hL), eR: mir(QUAD.eL) };
    const S = (s) => ({ ...M0, hL: [0.19, lerp(0.05, sh[1] + 0.02, s), lerp(QUAD.hL[2], sh[2] + 0.5, s) + 0.08 * Math.sin(Math.PI * s)], eL: [0.4, lerp(0.2, -0.6, s), -1],
      ...legR(leg(lerp(90, -4, s), lerp(90, 4, s))), pitch: [90, lerp(90, 20, s)] });
    return { ...bothSides(M0, S, { period: 5 }), frames: QUAD_FR, cam: { az: 70, el: 14 }, props: QUAD_MAT };
  },
  // on the back, lower back pressed down: shoulders and straight legs just off the floor, arms long overhead
  hollow() {
    const A = { ...LIE, spine: [16, 0, 0], neck: [20, 0, 0], ...arm(166, 10, 6), ...legBoth(leg(24, 4), leg(24, 4)), ground: 0 };
    const B = { ...A, ...legBoth(leg(20, 4), leg(20, 4)) };
    return { keys: rep(A, B, { holdA: 0.25, holdB: 0.25 }), frames: { fL: 'p', fR: 'p' }, period: 4.5, cam: { az: 75, el: 14 }, props: LIE_MAT };
  },
  // balanced on the seat, torso leaning back, straight legs up and arms reaching forward: a V
  boat() {
    const A = { root: [0, 0.15, 0], rot: [-40, 0, 0], neck: [14, 0, 0], ...arm(52, 8, 4), ...legBoth(leg(94, 6), leg(94, 6)), ground: 0, pitch: 0 };
    const B = { ...A, rot: [-42, 0, 0], ...legBoth(leg(97, 6), leg(97, 6)) };
    return { keys: rep(A, B, { holdA: 0.25, holdB: 0.25 }), frames: { fL: 'p', fR: 'p' }, period: 4.5, cam: { az: 70, el: 10 }, props: [['mat', { z0: -0.6, z1: 0.8 }]] };
  },
  // face down, hips on the floor: the arms press the chest up into a back bend
  cobra() {
    const P = (s) => ({ root: [0, 0.13, 0], rot: [90, 0, 0], spine: [lerp(-8, -48, s), 0, 0], neck: [lerp(-6, -22, s), 0, 0], ...legBoth(leg(-2, 4), leg(-2, 4)), ground: 0, pitch: 80 });
    const top = chestW(P(1), SH), hand = [0.24, 0.05, top[2] + 0.06];
    const f = (s) => ({ ...P(s), hL: hand, eL: [0.6, 0.2, -1] });
    return { keys: arc(f, { ecc: 'BA', holdB: 0.3 }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, period: 4.4, cam: { az: 75, el: 10 }, props: [['mat', { z0: -0.95, z1: 0.9 }]] };
  },
  // hips high in an upside-down V, arms and back long, heels reaching for the floor
  down_dog() {
    const A = { root: [0, 0.68, -0.02], rot: [128, 0, 0], neck: [-10, 0, 0], hL: [0.24, 0.05, 0.72], eL: [1, -0.2, -0.4], fL: [0.11, 0.1, -0.42], kL: [0, -0.4, 1], ground: 0.75, pitch: 18 };
    return { ...breathe(A, 0.012), frames: { hL: 'w', hR: 'w' }, cam: { az: 85, el: 8 }, props: [['mat', { z0: -0.7, z1: 1.05 }]] };
  },
  // straight-arm plank, the feet jump out wide and back together
  jack() {
    const A = { ...PUSH_TOP, fL: [0.1, 0.11, -0.63] }, B = { ...PUSH_TOP, fL: [0.34, 0.11, -0.62], kL: [0.4, 0, 1] };
    const up = { ...PUSH_TOP, root: add(PUSH_TOP.root, [0, 0.03, 0]), fL: [0.22, 0.16, -0.62], kL: [0.25, 0, 1] };
    return { keys: loop([A, up, B, up]), frames: { hL: 'w', hR: 'w' }, period: 1.2, cam: { az: 30, el: 18 } };
  },
  // forearm plank: one straight leg lifts behind, then the other
  leg_lift() { return plankReach(FOREARM, { legUp: true }); },
  // forearm plank: one arm reaches long in front, then the other
  arm_lift() { return plankReach({ ...PUSH_TOP }, { armUp: true }); },
  // straight-arm plank: the opposite arm and leg lift together
  arm_leg() { return plankReach({ ...PUSH_TOP }, { armUp: true, legUp: true }); },
  shoulder_tap() { return PUSH_VARIANTS.shoulder_tap(); },
};

// ---------- russian_twist family: side bends, windmills and lying twists ----------
const BEHIND_HEAD = { hR: [-0.15, 0.45, -0.03], eR: [-1, 0.4, 0] };
const TWIST_VARIANTS = {
  // standing (or seated) tall, the spine bends to one side and back up past the middle; the weight hangs from one hand
  side_bend(params) {
    const k = kind(params.equipment), seated = params.position === 'seated', one = SIDES(k) || k === 'cable' || k === 'plate' || k === 'medball';
    const lo = seated ? { ...SEAT, root: [0, SEAT_Y + 0.135, 0], rot: [0, 0, 0], neck: [0, 0, 0] } : { ...STAND, fL: [0.16, 0.075, 0] };
    const f = (s) => {
      const r = lerp(14, -30, s); // positive roll leans right; the left hand slides down the left leg
      const P = { ...lo, spine: [0, 0, r], neck: [0, 0, -r * 0.3], ...arm(6, 6 - r * 0.85, 8) };
      if (HEAVY(k)) Object.assign(P, ON_BACK, { hR: undefined, eR: undefined });
      else if (one) Object.assign(P, BEHIND_HEAD);
      else { const a = arm(6, 6 + r * 0.85, 8); P.hR = mir(a.hL); P.eR = mir(a.eL); }
      return P;
    };
    const h = HEAVY(k) ? hold('barbell') : one ? hold(k === 'cable' ? 'cable' : k === 'plate' || k === 'medball' ? 'dumbbell' : k, { uni: true, axis: 'z', anchor: [0.2, 0.1, 0.6], attach: 'handle' })
      : k === 'band' ? hold('band', { uni: true, axis: 'z', anchor: [0.12, 0.05, 0] }) : hold('none');
    return { keys: arc(f, { ecc: 'AB' }), period: 3.4, cam: { az: 8, el: 6 }, ...h, props: [...(seated ? [STOOL] : []), ...(h.hprops || [])] };
  },
  // feet wide, the weight locked out overhead in the left hand: the hips push left as the right hand slides down to the right foot
  windmill(params) {
    const k = kind(params.equipment), base = { fL: [0.24, 0.075, 0.02], fR: [-0.2, 0.075, -0.02], kL: [0.15, 0, 1], kR: [-0.6, 0, 1] };
    const f = (s) => {
      const p = lerp(0, 38, s), r = lerp(0, 34, s);
      return { ...base, root: [lerp(0, 0.1, s), lerp(0.83, 0.74, s), lerp(0, -0.06, s)], rot: [p, lerp(0, 22, s), r], neck: [lerp(0, -18, s), lerp(0, 40, s), 0],
        ...arm(p * 0.9, 172 - r, 4), hR: mir(arm(p * 0.9, r + 4, 6).hL), eR: mir(arm(p * 0.9, r + 4, 6).eL) };
    };
    return { keys: arc(f, { ecc: 'AB' }), period: 4.2, cam: { az: 10, el: 10 }, ...hold(k === 'dumbbell' ? 'dumbbell' : 'kettlebell', { uni: true, axis: 'z' }) };
  },
  // on the back, arms out on the floor: straight legs held up drop to one side and swing across to the other
  wipers() {
    const M0 = { ...LIE, ...LIE_ARMS, ...legBoth(leg(86, 4), leg(86, 4)), ground: 0 };
    const S = (s) => ({ ...M0, ...legBoth(leg(86, 4, 34 * s), leg(86, 4, -34 * s)) });
    return { ...bothSides(M0, S, { hold: 0.04, period: 4 }), frames: LIE_FR, cam: { az: 15, el: 40 }, props: LIE_MAT };
  },
  // on the back, knees bent and together: they lower to one side and back, then to the other
  knee_drop() {
    const M0 = { ...LIE, ...LIE_ARMS, ...legBoth(leg(62, 100), leg(62, 100)), ground: 0 };
    const S = (s) => ({ ...M0, ...legBoth(leg(62, 100, 34 * s), leg(62, 100, -34 * s)) });
    return { ...bothSides(M0, S, { hold: 0.04, period: 4.4 }), frames: LIE_FR, cam: { az: 15, el: 40 }, props: LIE_MAT };
  },
};

// ---------- woodchop family: anti-rotation presses, punches, slams and battle ropes ----------
// a cable or band to both hands on one handle
function oneHandle(h) {
  if (h.held.length < 2) return h;
  return { ...h, held: [{ name: 'handle', node: 'hands' }], lines: [{ kind: h.lines[0].kind, from: h.lines[0].from, to: 'hands' }], hprops: h.hprops.slice(0, 1), stacks: h.stacks.slice(0, 1).map((t) => ({ ...t, to: 'hands' })) };
}
// boxing: left foot forward, the body bladed, both fists up by the chin
const GUARD = (() => { const g = arm(28, 14, 128); return { ...g, hR: mir(g.hL), eR: mir(g.eL) }; })();
const FIGHT = { root: [0, 0.8, 0], rot: [0, -18, 0], fL: [0.14, 0.075, 0.16], fR: [-0.14, 0.075, -0.18], kL: [0.2, 0, 1], kR: [-0.2, 0, 1], ...GUARD };
// out fast, a short hold at full reach, back to the guard and a pause
function strike(hit, period = 2.2) {
  return { keys: [{ t: 0, p: FIGHT }, { t: 0.3, p: FIGHT }, { t: 0.46, p: hit }, { t: 0.54, p: hit }, { t: 0.78, p: FIGHT }], period, cam: { az: 40, el: 6 } };
}
const WOODCHOP_VARIANTS = {
  // side-on to a cable at chest height, both hands press the handle straight out from the sternum and back, the trunk resisting the pull
  pallof(params) {
    const k = kind(params.equipment), lo = lowerFor(params), stand = params.position === 'kneeling' ? {} : { fL: [0.17, 0.075, 0], kL: [0.2, 0, 1] };
    const ay = params.position === 'kneeling' ? 0.85 : params.position === 'lying' ? 0.6 : 1.2;
    const A = { ...lo.pose, ...stand, hL: [0.04, 0.1, 0.2], hR: [-0.04, 0.1, 0.2], eL: [0.6, -1, -0.3], eR: [-0.6, -1, -0.3] };
    const B = { ...A, hL: [0.03, 0.15, 0.48], hR: [-0.03, 0.15, 0.48] };
    const h = oneHandle(hold(k === 'band' ? 'band' : 'cable', { anchor: [0.95, ay, 0.12], attach: 'handle' }));
    return { keys: rep(A, B, { ecc: 'BA', holdB: 0.3 }), period: 3.4, cam: { az: 20, el: 8 }, ...h, props: [...lo.props, ...h.hprops] };
  },
  // the same press straight up overhead from the chest
  pallof_v(params) {
    const r = WOODCHOP_VARIANTS.pallof(params);
    const B = { ...r.keys[2].p, hL: [0.03, 0.62, 0.16], hR: [-0.03, 0.62, 0.16] }, A = r.keys[0].p;
    return { ...r, keys: rep(A, B, { ecc: 'BA', holdB: 0.3 }) };
  },
  // jab: the lead (left) fist snaps straight out at shoulder height, the shoulder turning into it
  jab() { return strike({ ...FIGHT, spine: [0, -12, 0], ...arm(86, 4, 6) }); },
  // cross: the rear (right) fist drives straight out, the hips and shoulders turning through, the rear heel lifting
  cross() { const a = arm(86, 2, 6); return strike({ ...FIGHT, spine: [0, 34, 0], hR: mir(a.hL), eR: mir(a.eL), ground: [1, 0.4], pitch: [0, 30] }); },
  // hook: the lead arm bent at a right angle swings level across the front as the trunk turns
  hook() { return strike({ ...FIGHT, spine: [0, -24, 0], ...arm(78, 70, 92, [-1, 0.1, 0.4]) }); },
  // the rear hand's hook: the right arm swings across, the hips and shoulders turning through to the left
  hook_rear() { const a = arm(78, 70, 92, [-1, 0.1, 0.4]); return strike({ ...FIGHT, spine: [0, 36, 0], hR: mir(a.hL), eR: mir(a.eL), ground: [1, 0.4], pitch: [0, 30] }); },
  // uppercut: a dip of the knees, then the lead fist drives up under the chin, the elbow bent
  uppercut(params, rear = false) {
    const lo = arm(14, 10, 112, [0, 1, 0.4]), up = arm(64, 10, 84, [0, 1, 0.2]), side = (a) => (rear ? { hR: mir(a.hL), eR: mir(a.eL) } : a), y = rear ? -1 : 1;
    const dip = { ...FIGHT, root: [0, 0.75, 0], spine: [8, 8 * y, 0], ...side(lo) };
    const hit = { ...FIGHT, spine: [-4, -12 * y, 0], ...side(up), ...(rear ? { ground: [1, 0.5], pitch: [0, 25] } : {}) };
    return { keys: [{ t: 0, p: FIGHT }, { t: 0.24, p: FIGHT }, { t: 0.38, p: dip }, { t: 0.52, p: hit }, { t: 0.6, p: hit }, { t: 0.82, p: FIGHT }], period: 2.4, cam: { az: 40, el: 6 } };
  },
  // the rear (right) hand's uppercut, the right hip driving it
  uppercut_rear(params) { return WOODCHOP_VARIANTS.uppercut(params, true); },
  // up on the toes with the ball overhead, then hinge and squat to drive it into the floor in front
  slam(params) {
    const k = kind(params.equipment);
    const f = (s) => ({ root: [0, lerp(0.86, 0.52, s), lerp(0, -0.2, s)], rot: [lerp(0, 50, s), 0, 0], neck: [lerp(0, -24, s), 0, 0], fL: [0.16, 0.075, 0], kL: [0.3, 0, 1],
      ground: lerp(0.6, 1, s), pitch: lerp(20, 0, s), ...arm(lerp(172, 58, s), 8, lerp(12, 10, s), [1, 0, 0]) });
    const h = k === 'medball' || k === 'none' || k === 'ball' ? { held: [{ name: 'medball', node: 'hands' }] } : hold('none');
    return { keys: arc(f, { ecc: 'BA', holdA: 0.22, holdB: 0.2 }), period: 3.2, cam: { az: 70 }, ...h };
  },
  // athletic half squat, the rope ends in the hands: the arms whip up and down in turn, making waves
  ropes() {
    const base = { root: [0, 0.68, -0.12], rot: [22, 0, 0], neck: [-14, 0, 0], fL: [0.2, 0.075, 0.02], kL: [0.35, 0, 1] };
    const hi = { hL: [0.2, -0.02, 0.4], eL: [0.6, -1, -0.2] }, lo = { hL: [0.2, -0.16, 0.26], eL: [0.6, -1, -0.2] };
    const P = (l, r) => ({ ...base, hL: l.hL, eL: l.eL, hR: mir(r.hL), eR: mir(r.eL) });
    const mid = { hL: lerp3(hi.hL, lo.hL, 0.5), eL: hi.eL };
    return { keys: loop([P(hi, lo), P(mid, mid), P(lo, hi), P(mid, mid)]), period: 0.9, cam: { az: 60, el: 8 },
      lines: [{ kind: 'rope', from: [0.2, 0.04, 2.6], to: 'handL', wave: { delay: 0.45 } }, { kind: 'rope', from: [-0.2, 0.04, 2.6], to: 'handR', wave: { delay: 0.45 } }], props: [['post', { x: 0, z: 2.66, h: 0.3 }]] };
  },
  // the chop reversed: from low beside one foot, the hands drive up and across to high over the other shoulder
  lift(params) {
    const r = PATTERNS.woodchop({ ...params, variant: undefined }), A = swapLR(r.keys[2].p), B = swapLR(r.keys[0].p);
    const k = kind(params.equipment);
    const h = k === 'cable' || k === 'band' ? oneHandle(hold(k, { anchor: [-0.95, 0.15, 0.5], attach: 'handle' })) : hold(k === 'suspension' || k === 'machine' ? 'none' : k, { both: true });
    return { ...r, keys: rep(A, B, { ecc: 'BA' }), held: h.held, lines: h.lines, hprops: h.hprops, stacks: h.stacks };
  },
};

// ---------- overhead_press family ----------
const ZSIT = { root: [0, 0.15, 0], rot: [0, 0, 0], ...legBoth(leg(88, 4, 8), leg(88, 4, 8)), ground: 0, pitch: 0 }; // sat on the floor, legs long in front
const OHP_VARIANTS = {
  // dumbbells start in front of the chin, palms to the face; the elbows sweep out to the sides as the arms press up, palms turning forward
  arnold(params) {
    const f = (s) => arm(lerp(56, 170, s) - 42 * Math.sin(Math.PI * s), lerp(4, 16, s) + 62 * Math.sin(Math.PI * s), lerp(150, 12, s), [0, 1, 0.2]);
    return upper(params, f, { ecc: 'BA', kind: SIDES(kind(params.equipment)) ? undefined : 'dumbbell', hold: { axis: 'z' } });
  },
  // one end of the bar on the floor in front: the other end is pressed up and forward from the shoulder along its arc
  landmine(params) {
    const uni = params.unilateral;
    const base = { rot: [8, 0, 0], root: [0, 0.82, -0.03], fL: [0.14, 0.075, 0.12], fR: [-0.14, 0.075, -0.16] };
    const A = uni ? { hL: [0.17, 0.27, 0.16], eL: [0.4, -1, -0.2] } : { hL: [0.05, 0.25, 0.24], hR: [-0.05, 0.25, 0.24], eL: [0.6, -1, -0.2], eR: [-0.6, -1, -0.2] };
    const B = uni ? arm(128, 6, 6) : { hL: [0.05, 0.5, 0.38], hR: [-0.05, 0.5, 0.38], eL: [0.6, -1, -0.2], eR: [-0.6, -1, -0.2] };
    const P = (h) => ({ ...STAND, ...base, ...h });
    const a = chestW(P(A), A.hL), b = chestW(P(B), B.hL), y = 0.05;
    const zp = ((b[1] - y) ** 2 - (a[1] - y) ** 2 + b[2] ** 2 - a[2] ** 2) / (2 * (b[2] - a[2]));
    const r = upper({ ...params, position: 'standing' }, (s) => mix(A, B, s), { ecc: 'BA', kind: 'none', base, cam: { az: 70 } });
    const to = uni ? 'handL' : 'hands';
    return { ...r, period: 3.6, held: [{ name: 'handle', node: to, axis: 'z' }], lines: [{ kind: 'lever', from: [uni ? 0.17 : 0, y, zp], to }], props: [...r.props, ['box', { h: 0.08, w: 0.2, d: 0.2, z: zp, x: uni ? 0.17 : 0, k: 'frame' }]] };
  },
  // a short dip of the knees, then the legs drive the weight off the shoulders and the arms finish it overhead
  push_press(params) {
    const r = PATTERNS.overhead_press({ ...params, position: 'standing', variant: undefined }), P0 = r.keys[0].p, P1 = r.keys[5].p, mid = r.keys[3].p;
    const dip = { ...P0, root: [P0.root[0], P0.root[1] - 0.08, P0.root[2] - 0.01], kL: [0.2, 0, 1] };
    const keys = [{ t: 0, p: P0 }, { t: 0.14, p: P0 }, { t: 0.28, p: dip }, { t: 0.37, stop: false, p: { ...mid, ground: 0.7, pitch: 15 } }, { t: 0.46, p: P1 }, { t: 0.62, p: P1 }, { t: 0.76, stop: false, p: mid }, { t: 0.9, p: P0 }];
    return { ...r, keys, period: 3 };
  },
  // a wide grip, the bar lowered behind the head to the base of the neck and pressed back up
  behind_neck(params) {
    const k = kind(params.equipment), A = { hL: [0.33, 0.35, -0.09], eL: [0.5, -1, -0.2] }, B = { hL: [0.29, 0.72, -0.02], eL: [0.5, -1, -0.2], aux: [0.04] };
    return upper({ ...params, unilateral: false }, (s) => ({ ...mix({ aux: [0], ...A }, B, s), neck: [lerp(14, 6, s), 0, 0] }), { ecc: 'BA', kind: SIDES(k) || k === 'none' ? 'barbell' : undefined,
      hold: { anchor: [0, 0.1, -0.45] }, props: k === 'smith' ? [['smith', { z: -0.05 }]] : [] });
  },
  // sat on the floor with the legs straight out in front: the press has no legs or back rest to help
  z_press(params) {
    const r = PATTERNS.overhead_press({ ...params, position: 'standing', variant: undefined });
    const keys = r.keys.map((x) => ({ ...x, p: { ...x.p, ...ZSIT } }));
    keys.tempo = r.keys.tempo;
    return { ...r, keys, frames: { ...r.frames, fL: 'p', fR: 'p' }, props: [...r.props, ['mat', { z0: -0.4, z1: 0.95 }]], cam: { az: 60 } };
  },
};

// ---------- raises: lateral, front and rear delt ----------
const RAISE_HOLD = { axis: 'z', anchor: [-0.6, 0.08, 0.1], attach: 'handle', pivot: [0.25, 1.05, -0.2] };
const LATERAL_VARIANTS = {
  // elbows bent to a right angle, the upper arms lift out to shoulder height
  bent_arm(params) { return upper(params, (s) => arm(10, lerp(8, 84, s), 88), { ecc: 'BA', kind: HEAVY(kind(params.equipment)) ? 'dumbbell' : undefined, hold: RAISE_HOLD }); },
  // straight arms up past the shoulders all the way overhead
  lu(params) { return upper(params, (s) => arm(lerp(8, 14, s), lerp(8, 164, s), 10), { ecc: 'BA', kind: HEAVY(kind(params.equipment)) ? 'plate' : undefined, hold: { ...RAISE_HOLD, both: kind(params.equipment) === 'plate' } }); },
  // one hand holds a post, the body leans away from it: the free arm raises from across the hip
  leaning(params) {
    const lean = -15, base = { ...STAND, root: [0.2, 0.81, 0], rot: [0, 0, lean], fL: [0.08, 0.075, 0], fR: [-0.14, 0.075, 0], neck: [0, 0, -lean * 0.8] };
    const g = arm(10, 70, 12), sup = { hR: mir(g.hL), eR: mir(g.eL) };
    return upper({ ...params, unilateral: true }, (s) => ({ ...arm(8, lerp(6 - lean, 88, s), 12), ...sup }), { ecc: 'BA', base, lower: { pose: {}, props: [] }, kind: HEAVY(kind(params.equipment)) ? 'dumbbell' : undefined, hold: RAISE_HOLD, cam: { az: 10 } });
  },
  // lying on one side, the top arm raises from the hip up to point at the ceiling
  side_lying(params) {
    const S0 = swapLR({ ...SIDE, ...legBoth(leg(6, 6), leg(6, 6)) }); // on the right side, the left arm on top
    const f = (s) => ({ ...S0, ...arm(6, lerp(8, 92, s), 8) });
    const k = kind(params.equipment);
    return { keys: arc(f, { ecc: 'BA' }), frames: SIDE_FR, cam: { az: 0, el: 22 }, props: [['mat', { z0: -0.4, z1: 0.45, w: 1.9, x: 0.2 }]], ...hold(k === 'cable' || k === 'band' ? k : 'dumbbell', { uni: true, axis: 'z', anchor: [-0.7, 0.1, 0.3], attach: 'handle' }) };
  },
  // facing a wall, forearms on it: they slide up the wall until the arms are overhead
  wall_slide() {
    const A = { hL: [0.2, 0.3, 0.3], eL: [0.6, -1, 0.2] }, B = { hL: [0.2, 0.66, 0.27], eL: [0.6, -1, 0.2] };
    const wz = chestW(STAND, [0, 0.3, 0.3])[2] + 0.05;
    const f = (s) => ({ ...STAND, ...mix(A, B, s) });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 60 }, props: [['wall', { z: wz + 0.05, w: 1.2, h: 1.9 }]] };
  },
};
// chest down on an incline bench (pitch p), arms hanging: the pad and its post
function inclinePad(p = 45) {
  const base = { root: [0, 0.72, -0.2], rot: [p, 0, 0], neck: [-24, 0, 0], fL: [0.13, 0.075, -0.55], kL: [0.12, 0, 1], ground: 0, pitch: 40 };
  const pad = [chestW(base, [0, -0.32, 0.17]), chestW(base, [0, 0.2, 0.17])];
  return { base, p, props: [['slab', { a: pad[0], c: pad[1], w: 0.34, t: 0.07 }], ['rod', { a: [0, 0.03, pad[0][2] + 0.1], c: [0, pad[0][1], pad[0][2] + 0.1], r: 0.035 }], ['box', { h: 0.05, w: 0.5, d: 0.08, z: pad[0][2] + 0.1, k: 'frame' }]] };
}
const FRONT_VARIANTS = {
  // straight arms all the way up until they point at the ceiling
  overhead(params) {
    const k = kind(params.equipment), both = k === 'plate' || k === 'medball' || HEAVY(k);
    return upper(params, (s) => arm(lerp(10, 168, s), -2, 8, [1, 0, 0]), { ecc: 'BA', hold: { axis: 'x', both, anchor: [0, 0.08, -0.15] } });
  },
  // chest down on an incline bench: from hanging, the straight arms raise forward to level with the head
  incline(params) {
    const k = kind(params.equipment), { base, p, props } = inclinePad(45);
    return upper(params, (s) => arm(lerp(p, p + 86, s), 4, 8), { ecc: 'BA', base, lower: { pose: {}, props }, kind: k === 'none' ? 'dumbbell' : undefined, hold: { axis: 'x', both: HEAVY(k) }, cam: { az: 75 } });
  },
  // on the back, straight arms raise from the thighs to point at the ceiling
  lying(params) {
    const k = kind(params.equipment);
    return upper({ ...params, position: 'lying' }, (s) => arm(lerp(14, 92, s), 2, 6), { ecc: 'BA', lower: { pose: LIE, props: [MAT] }, hold: { axis: 'x', both: HEAVY(k), anchor: [0, 0.1, 1.1] }, cam: { az: 75, el: 15 } });
  },
};
const REAR_VARIANTS = {
  // face down along a flat bench, the head past its end: the arms hang straight to the floor and open out to the sides
  flat(params) {
    const k = kind(params.equipment), y = 0.42;
    const base = { root: [0, y + 0.13, -0.08], rot: [90, 0, 0], neck: [-20, 0, 0], fL: [0.1, y + 0.06, -0.86], kL: [0.1, 0, -1], ground: 0, pitch: 90 };
    return upper(params, (s) => arm(90, lerp(8, 84, s), 15, [0, -0.4, 0.9]), { ecc: 'BA', base, lower: { pose: {}, props: [['bench', { y, pz: 0, back: 0, z1: 0.24, len: 1.0 }]] }, kind: k === 'none' || HEAVY(k) || k === 'machine' ? 'dumbbell' : undefined, hold: { axis: 'z', anchor: [-0.8, 0.1, 0.45], attach: 'handle' }, cam: { az: 20, el: 16 } });
  },
  // rope from a pulley at head height: pulled to the face, elbows high and wide, the hands finishing beside the ears
  face_pull(params) {
    const k = kind(params.equipment), c = k === 'band' || k === 'suspension' ? k : 'cable';
    // the rope ends finish by the ears, a hand's width outside the head, elbows out level with the shoulders (the
    // strands then stay short: not a bar across the face)
    const EAR = { hL: [0.21, 0.44, 0.12], eL: [1, 0.15, -0.35] };
    const f = (s) => mix(arm(98, 10, 6), EAR, smooth(s));
    const uni = params.unilateral, attach = uni ? 'handle' : 'rope';
    if (params.position === 'lying') { // on the back on a flat bench, the pulley low behind the head: the rope comes down to the forehead
      const g = (s) => mix(arm(140, 10, 6), EAR, smooth(s));
      return upper(params, g, { ecc: 'BA', kind: c, lower: { pose: LIE_BENCH, props: [FLAT_BENCH] }, hold: { anchor: [0, 1.25, -1.2], attach }, cam: { az: 70, el: 14 } });
    }
    // the pulley a little above the shoulders, whether standing, kneeling or sat
    const sy = chestW((lowerFor(params)).pose, SH)[1] + 0.16;
    return upper(params, f, { ecc: 'BA', kind: c, hold: { anchor: [0, sy, 0.95], attach }, cam: { az: 95, el: 10 } });
  },
  // bent over, the elbows flare wide and pull up and back to shoulder height, forearms hanging
  rear_row(params) {
    const k = kind(params.equipment);
    if (k === 'cable' || k === 'band' || k === 'suspension') // standing, pulling level from in front with the elbows out
      return upper(params, (s) => arm(lerp(86, 84, s), lerp(10, 82, s), lerp(6, 92, s), [0, 0, 1]), { ecc: 'BA', kind: k, hold: { anchor: [0, 1.3, 0.95], attach: params.unilateral ? 'handle' : 'rope' }, cam: { az: 50 } });
    const p = 62, base = { root: [0, 0.79, -0.2], rot: [p, 0, 0], neck: [-28, 0, 0], fL: [0.13, 0.075, 0], kL: [0.2, 0, 1] };
    return upper(params, (s) => arm(p, lerp(8, 80, s), lerp(8, 90, s), [0, -cos(p), sin(p)]), { ecc: 'BA', base, lower: { pose: {}, props: [] }, hold: { axis: HEAVY(k) ? 'x' : 'z' }, cam: { az: 40 } });
  },
  // bent over (or chest down on a bench), the straight arms raise up and out into a Y in line with the body
  y_raise(params) {
    const k = kind(params.equipment);
    if (k === 'cable' || k === 'band') // standing, arms from low in front up into a Y
      return upper(params, (s) => arm(lerp(18, 160, s), lerp(-4, 34, s), 8), { ecc: 'BA', kind: k, hold: { anchor: [-0.5, 0.1, 0.4], attach: 'handle', axis: 'z' }, cam: { az: 30 } });
    const { base, p, props } = inclinePad(45);
    const bench = params.position === 'prone' || params.incline === 'incline';
    const b = bench ? { base, props } : { base: { root: [0, 0.79, -0.2], rot: [62, 0, 0], neck: [-28, 0, 0], fL: [0.13, 0.075, 0], kL: [0.2, 0, 1] }, props: [] };
    const q = bench ? p : 62;
    return upper(params, (s) => arm(lerp(q, q + 96, s), lerp(6, 34, s), 8), { ecc: 'BA', base: b.base, lower: { pose: {}, props: b.props }, kind: k === 'none' || HEAVY(k) ? 'dumbbell' : undefined, hold: { axis: 'z' }, cam: { az: 30, el: 10 } });
  },
  // chest down on an incline bench: the arms open out to the sides from hanging
  incline(params) {
    const k = kind(params.equipment), { base, p, props } = inclinePad(45);
    return upper(params, (s) => arm(p, lerp(8, 84, s), 15, [0, -0.4, 0.9]), { ecc: 'BA', base, lower: { pose: {}, props }, kind: k === 'none' || HEAVY(k) || k === 'machine' ? 'dumbbell' : undefined, hold: { axis: 'z', anchor: [-0.8, 0.1, 0.4], attach: 'handle' }, cam: { az: 20, el: 14 } });
  },
};

// ---------- chest_fly variants ----------
const FLY_VARIANTS = {
  // a plate (or the palms) squeezed between the hands at the chest, pressed straight out and back
  svend(params) {
    const k = kind(params.equipment), lying = params.position === 'lying';
    const A = { hL: [0.05, 0.12, 0.2], hR: [-0.05, 0.12, 0.2], eL: [1, -0.4, -0.3], eR: [-1, -0.4, -0.3] }, B = { ...A, hL: [0.045, 0.15, 0.5], hR: [-0.045, 0.15, 0.5] };
    const held = k === 'dumbbell' || k === 'kettlebell' ? 'dumbbell' : k === 'none' ? 'none' : 'plate';
    return upper({ ...params, unilateral: false }, (s) => mix(A, B, s), { ecc: 'BA', kind: held, lower: lying ? { pose: LIE, props: [MAT] } : params.position === 'seated' ? { pose: SEAT, props: [STOOL] } : undefined, hold: { both: true, axis: 'z' }, cam: { az: 60 } });
  },
  // cables set at chest height: the arms sweep level from wide to meet in front of the chest
  middle(params) {
    const IN = [-1, 0, 0.3], k = kind(params.equipment);
    return upper(params, (s) => arm(86, lerp(84, 8, s), 22, IN), { ecc: 'BA', kind: k === 'band' ? 'band' : 'cable', base: { fL: [0.14, 0.075, 0.1], fR: [-0.14, 0.075, -0.14] }, lower: { pose: STAND, props: [] },
      hold: { anchor: [0.85, 1.3, -0.15], attach: 'handle', axis: 'z' } });
  },
  // on the floor: the elbows touch down at the bottom, so the stretch stops short of a bench fly's
  floor(params) {
    const IN = [-1, 0, 0.3], k = kind(params.equipment);
    const f = (s) => ({ ...LIE, ...arm(90, lerp(8, 70, s), lerp(20, 34, s), IN) });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 62, el: 22 }, props: [MAT], ...hold(SIDES(k) ? k : 'dumbbell', { axis: 'z' }) };
  },
};

// ---------- pulldown variants (seated at a lat tower unless said) ----------
function latTower(f, held, to = 'hands') {
  const pulley = [0, 1.78, 0.04], t = tower(pulley, to, 0.76);
  const props = [STOOL, t.prop, ['rod', { a: [-0.25, 0.6, 0.3], c: [0.25, 0.6, 0.3], r: 0.05, k: 'pad' }], ['rod', { a: [0, 0.6, 0.3], c: [0, 0.6, 0.8], r: 0.025 }]];
  return { keys: arc(f, { ecc: 'BA' }), props, stacks: [t.stack], held, lines: [{ kind: 'cable', from: pulley, to }], cam: { az: 75 } };
}
const PULLDOWN_BASE = { ...SEAT, root: [0, SEAT_Y + 0.135, 0], fL: [0.15, 0.075, 0.38] };
const PULLDOWN_VARIANTS = {
  // the bar comes down behind the head to the base of the neck, the head nodding forward to let it pass
  behind_neck() {
    const f = (s) => ({ ...PULLDOWN_BASE, rot: [lerp(-2, 4, s), 0, 0], neck: [lerp(-6, 18, s), 0, 0], hL: [0.37, lerp(0.71, 0.36, s), lerp(0.0, -0.11, s)], eL: [0.6, -1, 0.3] });
    return latTower(f, [{ name: 'bar', node: 'hands', o: { len: 0.95 } }]);
  },
  // a narrow (V-bar or underhand) grip: the elbows drive down in front of the body, the chest rising to meet the hands
  close() {
    const f = (s) => ({ ...PULLDOWN_BASE, rot: [lerp(-6, -20, s), 0, 0], neck: [lerp(-14, 6, s), 0, 0], hL: [0.08, lerp(0.7, 0.2, s), lerp(0.1, 0.22, s) + 0.06 * Math.sin(Math.PI * s)], eL: [0.4, -1, 0.7] });
    return latTower(f, [{ name: 'handle', node: 'hands', axis: 'z' }]);
  },
  // one handle: the working arm pulls down to the side of the chest, the other hand rests on the thigh
  one_arm() {
    const rest = { hR: [-0.17, -0.2, 0.24], eR: [-1, 0, -0.3] };
    const f = (s) => ({ ...PULLDOWN_BASE, ...rest, rot: [lerp(-2, -10, s), 0, 0], spine: [0, 0, lerp(-6, 4, s)], hL: [lerp(0.2, 0.3, s), lerp(0.72, 0.24, s), lerp(0.08, 0.14, s) + 0.06 * Math.sin(Math.PI * s)], eL: [0.6, -1, -0.2] });
    return latTower(f, [{ name: 'handle', node: 'handL', axis: 'x' }], 'handL');
  },
  // knelt in front of a high pulley (or band) and pulled to the chest
  kneeling(params) {
    const k = kind(params.equipment), c = k === 'band' ? 'band' : 'cable';
    const f = (s) => ({ rot: [lerp(-4, -14, s), 0, 0], neck: [lerp(-14, 4, s), 0, 0], hL: [0.36, lerp(0.72, 0.3, s), lerp(0.08, 0.19, s) + 0.1 * Math.sin(Math.PI * s)], eL: [0.6, -1, -0.3] });
    return upper({ ...params, position: 'kneeling', unilateral: false }, f, { kind: c, hold: { anchor: [0, 2.0, 0.4], attach: 'bar' }, cam: { az: 75 } });
  },
};

// ---------- leg_curl variants ----------
const CURL_LEG_VARIANTS = {
  // knelt with the heels pinned: the body, straight from knee to head, lowers forward under control, then pulls back up
  nordic() {
    const f = (s) => { const b = lerp(0, 62, s); return { ...KNEEL, root: [0, 0.07 + 0.41 * cos(b), 0.02 + 0.41 * sin(b)], rot: [b, 0, 0], neck: [-b * 0.4, 0, 0], ...arm(lerp(30, 70, s), 14, lerp(120, 60, s)) }; };
    return { keys: arc(f, { ecc: 'AB', holdB: 0.14 }), cam: { az: 85 }, props: [['mat', { z0: -0.6, z1: 0.9 }], ['rod', { a: [-0.22, 0.17, -0.36], c: [0.22, 0.17, -0.36], r: 0.045, k: 'pad' }]] };
  },
  // standing tall, hands on a support: one heel curls up toward the seat
  standing(params) {
    const f = (s) => ({ ...STAND, ...arm(40, 10, 50), ...leg(lerp(0, 6, s), lerp(4, 100, s)), ...SUPPORT_R, ground: [1 - s, 1], pitch: [lerp(0, 30, s), 0] });
    return { keys: arc(f, { ecc: 'BA' }), frames: { fL: 'p' }, cam: { az: 70 }, ...cableLeg(params, [0.11, 0.1, 0.7]) };
  },
  // on all fours, the thigh in line with the back: the knee bends, heel to the seat
  kneeling() {
    const f = (s) => ({ ...QUAD, ...leg(-4, lerp(6, 110, s)), pitch: [lerp(30, 60, s), 90] });
    return { keys: arc(f, { ecc: 'BA' }), frames: QUAD_FR, cam: { az: 85, el: 12 }, props: QUAD_MAT };
  },
};

// ======================= more movement variants: hinges, machines, jumps, cardio, holds =======================
// Every pattern below kept one movement for a whole family; build.mjs now names the member (params.variant) and
// these draw it. Helpers first.
// re-key a spec's poses, keeping the tempo marks
const remap = (spec, fn) => { const t = spec.keys.tempo, keys = spec.keys.map((k, i) => ({ ...k, p: fn(k.p, i) })); if (t) keys.tempo = t; return { ...spec, keys }; };
// a world direction as a pole in the frame of a body pitched p degrees forward
const poleP = (w, p) => [w[0], w[1] * cos(p) + w[2] * sin(p), -w[1] * sin(p) + w[2] * cos(p)];
// keys that alternate two end poses through a shared start: A, L, A, R (alternating arms or legs)
function alternate(A, L, R, { hold = 0.12, period = 5.2 } = {}) {
  const m = (0.5 - 2 * hold) / 2;
  return { keys: [{ t: 0, p: A }, { t: hold, p: A }, { t: hold + m, p: L }, { t: hold + m + hold, p: L }, { t: 0.5, p: A }, { t: 0.5 + hold, p: A }, { t: 0.5 + hold + m, p: R }, { t: 0.5 + 2 * hold + m, p: R }], period };
}
// hold-move-hold between two poses and back, passing through a middle pose each way (a hop, a switch)
function swap(A, B, mid, midBack = mid, period = 1.6) {
  return { keys: [{ t: 0, p: A }, { t: 0.12, p: A }, { t: 0.25, stop: false, p: mid }, { t: 0.38, p: B }, { t: 0.62, p: B }, { t: 0.75, stop: false, p: midBack }, { t: 0.88, p: A }], period };
}
// one-leg hinge: the free leg rises straight behind as the chest lowers (single-leg deadlift / RDL)
const singleLegHinge = (params) => PATTERNS.romanian_deadlift({ ...params, unilateral: true, variant: undefined });

// ---------- deadlift family ----------
const DEADLIFT_V = {
  // feet wide and turned out, hands inside the knees, the chest stays tall: hips start lower and nearer the bar
  sumo(params) {
    const k = kind(params.equipment), db = SIDES(k);
    const f = (s) => {
      const p = 42 * (1 - smooth((s - 0.15) / 0.85)), shz = lerp(0.1, 0.02, smooth(s));
      const P = { root: [0, lerp(0.52, 0.835, Math.pow(s, 0.85)), shz - 0.46 * sin(p)], rot: [p, 0, 0], neck: [-p * 0.5, 0, 0], aux: [0, 32], fL: [0.29, 0.075, -0.02], kL: [sin(38), 0, cos(38)], eL: [0.3, 0, -1] };
      P.hL = hangW(P, db ? 0.09 : 0.17, 0.12 - shz);
      return P;
    };
    const h = db ? hold(k, { both: true }) : k === 'cable' || k === 'band' ? hold(k, { anchor: [0, 0.05, 0.6] }) : hold(k === 'smith' ? 'smith' : 'barbell');
    if (k === 'smith') h.hprops.push(['smith', { z: 0.12 }]);
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 40 }, ...h };
  },
  // the bar starts on pins at the knees: only the top half of the pull
  rack_pull(params) {
    const { f, h } = deadliftPath(params);
    return { keys: arc((s) => f(0.5 + 0.5 * s), { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 55 }, ...h, props: [['rack', { z: 0.13, h: 0.5, x: 0.5 }]] };
  },
  single_leg: singleLegHinge,
  // one weight at one side, lifted like a deadlift; the free arm hangs
  suitcase(params) {
    const k = kind(params.equipment), { f } = deadliftPath({ ...params, equipment: 'dumbbell' });
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 30 }, ...hold(k === 'kettlebell' ? 'kettlebell' : k === 'barbell' ? 'barbell' : 'dumbbell', { axis: 'z', uni: true }) };
  },
  // 45 degree back extension (or over a ball): the thighs on the pad, heels locked; the trunk hangs folded at the
  // hips and rises until it lines up with the legs
  hyper(params) {
    const k = kind(params.equipment), ball = k === 'ball' || params.support === 'ball';
    const F = ball ? [0.12, 0.075, -0.3] : [0.12, 0.32, -0.46], R = ball ? [0, 0.65, 0.08] : [0, 0.82, 0];
    const d = unit([0, F[1] - R[1] + 0.05, F[2] - R[2]]), kn = [0.15, d[2], -d[1]];
    const top = 90 - Math.atan2(-d[1], -d[2]) / D;
    const f = (s) => { const p = lerp(ball ? 120 : 128, top - 2, s); return { root: R, rot: [p, 0, 0], spine: [lerp(14, 0, s), 0, 0], neck: [lerp(-6, -22, s), 0, 0], fL: poleP([F[0], F[1] - R[1], F[2] - R[2]], p), kL: poleP(kn, p), ground: 0, pitch: ball ? 20 : -10, hL: [-0.08, 0.2, 0.17], eL: [0.4, -1, 0.3] }; };
    const props = ball ? [['ball', { c: [0, 0.25, -0.08], r: 0.25 }]]
      : [['slab', { a: [0, 0.73, 0.06], c: [0, 0.53, -0.1], w: 0.48, t: 0.08 }], ['box', { h: 0.24, z: -0.46, w: 0.5, d: 0.26, k: 'frame' }], ['rod', { a: [0, 0.05, -0.36], c: [0, 0.6, -0.02] }], ['box', { h: 0.05, w: 0.6, d: 0.9, z: -0.2, k: 'frame' }]];
    return { keys: arc(f, { ecc: 'BA' }), frames: { fL: 'p', fR: 'p' }, cam: { az: 85 }, props, ...(k === 'plate' || k === 'medball' || SIDES(k) ? hold(k, { both: true }) : {}) };
  },
  // reverse hyper: chest down on a high bench or ball, hips at its edge; straight legs swing up behind to level
  reverse_hyper(params) {
    const k = kind(params.equipment), y = 0.8;
    const base = { root: [0, y + 0.13, 0.05], rot: [90, 0, 0], neck: [-22, 0, 0], hL: [0.22, y - 0.03, 0.62], eL: [1, 0, -0.3], ground: 0 };
    const f = (s) => { const l = leg(lerp(78, -6, s), 8); return { ...base, ...legBoth(l, l), pitch: 20 }; };
    const props = k === 'ball' ? [['ball', { c: [0, y - 0.25, 0.3], r: 0.28 }]] : [['bench', { y, pz: 0.1, back: 0, z1: 0.85, len: 0.05 }]];
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 80 }, props };
  },
};

// ---------- romanian deadlift family ----------
const RDL_V = {
  single_leg: singleLegHinge,
  // kettlebell swing: the bell swings back between the legs on a hinge, the hips snap through and it floats to
  // chest height on straight arms
  swing(params) {
    const k = kind(params.equipment), one = params.unilateral, impl = SIDES(k) ? k : k === 'none' ? 'none' : 'kettlebell';
    const f = (s) => {
      const p = lerp(-2, 58, s), shz = lerp(0.02, 0.2, s);
      const P = { root: [0, lerp(0.835, 0.71, s), shz - 0.46 * sin(p)], rot: [p, 0, 0], neck: [-p * 0.4, 0, 0], aux: [0, 14], fL: [0.18, 0.075, 0.02], kL: [0.25, 0, 1], ...arm(lerp(86, p - 16, s), one ? 2 : -12, 6) };
      if (one) { const r = arm(lerp(20, p - 10, s), 10, 12); P.hR = mir(r.hL); P.eR = mir(r.eL); }
      return P;
    };
    return { keys: arc(f, { ecc: 'AB', holdA: 0.08, holdB: 0.05 }), period: 1.9, cam: { az: 75 }, ...hold(impl, one ? { uni: true, axis: 'z' } : { both: true }) };
  },
  // pull-through: facing away from a low cable, the rope between the legs; hinge back, then drive the hips through
  pull_through(params) {
    const k = kind(params.equipment);
    const f = (s) => { const p = lerp(2, 66, s), shz = lerp(0.02, 0.22, s); return { root: [0, lerp(0.835, 0.7, s), shz - 0.46 * sin(p)], rot: [p, 0, 0], neck: [-p * 0.45, 0, 0], aux: [0, 22], fL: [0.22, 0.075, 0.02], kL: [0.4, 0, 1], ...arm(lerp(4, p - 32, s), -13, 8) }; };
    const h = SIDES(k) ? hold(k, { both: true }) : oneHandle(hold(k === 'band' ? 'band' : 'cable', { anchor: [0, 0.2, -1.05], attach: 'handle' }));
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 70 }, ...h };
  },
  glute_ham() { return CURL_LEG_VARIANTS.nordic(); },
  // Jefferson curl: the spine rolls down one vertebra at a time, the weight sliding down the legs, and rolls back up
  jefferson(params) {
    const k = kind(params.equipment);
    const f = (s) => { const P = { root: [0, lerp(0.835, 0.81, s), -0.1 * s], rot: [lerp(0, 38, s), 0, 0], spine: [lerp(0, 72, s), 0, 0], neck: [lerp(0, 32, s), 0, 0], fL: [0.11, 0.075, 0], kL: [0.12, 0, 1], eL: [1, 0, -0.3] }; P.hL = hangW(P, 0.24, 0); return P; };
    return { keys: arc(f, { ecc: 'AB', holdB: 0.2 }), frames: { hL: 'w', hR: 'w' }, period: 4.6, cam: { az: 80 }, ...(k === 'none' ? {} : hold(HEAVY(k) ? 'barbell' : SIDES(k) ? k : 'dumbbell', SIDES(k) ? { both: true } : {})) };
  },
};

// ---------- calf raise family ----------
const CALF_V = {
  // donkey calf raise: hips folded to 90 degrees, hands on a support, the heels rise
  donkey() {
    const toP = (P, F) => poleP([F[0], F[1] - P.root[1], F[2] - P.root[2]], P.rot[0]);
    const A0 = { root: [0, 0.79, -0.06], rot: [80, 0, 0], neck: [-22, 0, 0], kL: poleP([0.12, 0, 1], 80), hL: [0.24, 0.86, 0.7], eL: [1, -0.3, -0.3] };
    const A = { ...A0, fL: toP(A0, [0.11, 0.075, 0.02]) }, B0 = { ...A0, root: [0, 0.89, -0.04] }, B = { ...B0, fL: toP(B0, [0.11, 0.18, 0.06]), pitch: 52 };
    return { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 90, el: 6 }, props: [['box', { h: 0.82, z: 0.85, w: 0.6, d: 0.22, k: 'frame' }]] };
  },
  // one foot: the other ankle hooked behind the working calf
  single_leg(params) {
    if (params.position === 'seated') return PATTERNS.calf_raise({ ...params, variant: undefined });
    const r = PATTERNS.calf_raise({ ...params, variant: undefined, unilateral: true }), hook = leg(4, 78);
    return { ...remap(r, (P) => ({ ...P, fR: mir(hook.fL), kR: mir(hook.kL), ground: [1, 0], pitch: [P.pitch || 0, 30] })), frames: { ...r.frames, fR: 'p' } };
  },
  // tibialis raise: heels down, the toes pull up toward the shins (back to a wall, sat, or lying)
  tibialis(params) {
    if (params.position === 'seated' || params.position === 'lying') {
      const A = params.position === 'lying' ? { ...LIE, ...LIE_ARMS, fL: [0.13, 0.075, 0.42], kL: [0.1, 0, 1] } : { ...SEAT, hL: [0.16, -0.13, 0.3], eL: [0.4, -0.3, -1] };
      return { keys: rep(A, { ...A, pitch: -30 }, { ecc: 'BA' }), frames: params.position === 'lying' ? { hL: 'w', hR: 'w' } : undefined, props: [params.position === 'lying' ? MAT : SEAT_PROP], cam: { az: 90, el: 6 } };
    }
    const A = { root: [0, 0.76, -0.2], rot: [-6, 0, 0], fL: [0.11, 0.075, 0.05], kL: [0.12, 0, 1], ...DOWN };
    return { keys: rep(A, { ...A, pitch: -30 }, { ecc: 'BA' }), cam: { az: 90, el: 6 }, props: [['wall', { z: -0.42 }]] };
  },
  // on the leg press: legs straight on the plate, only the ankles push it
  press() {
    const r = PATTERNS.leg_press({}), A = { ...r.keys[0].p };
    return { ...r, keys: rep({ ...A, pitch: -135 }, { ...A, pitch: -102 }, { ecc: 'BA' }) };
  },
  jump(params) { return JUMP_V.pogo(params); },
};

// ---------- jump family ----------
const J_IN = [-1, 0, 0.2];
const JUMP_V = {
  // springy little hops off the balls of the feet, knees nearly straight
  pogo() {
    const g = { root: [0, 0.81, 0], fL: [0.11, 0.075, 0], kL: [0.12, 0, 1], ...arm(10, 14, 60) };
    const push = { ...g, root: [0, 0.86, 0], fL: [0.11, 0.1, 0], pitch: 40 };
    const air = { ...g, root: [0, 0.93, 0], fL: [0.11, 0.17, 0], pitch: 30, ground: 0.4 };
    return { keys: loop([g, push, air, push]), period: 0.62, cam: { az: 80 } };
  },
  // skipping rope: the same low bounce, hands by the hips turning small circles
  rope() {
    const P = (i) => { const a = (i / 4) * Math.PI * 2, b = arm(12, 26, 62); return { root: [0, 0.81 + 0.05 * (1 - Math.cos(a)), 0], fL: [0.11, 0.075 + 0.045 * (1 - Math.cos(a)), 0], pitch: 22 * (1 - Math.cos(a)), ground: Math.cos(a) > 0 ? 1 : 0.4, kL: [0.12, 0, 1], hL: [b.hL[0] + 0.03 * Math.cos(a), b.hL[1] + 0.03 * Math.sin(a), b.hL[2]], eL: b.eL }; };
    return { keys: loop([0, 1, 2, 3].map(P)), period: 0.6, cam: { az: 70 } };
  },
  // tuck jump: the knees drive up to the chest at the top
  tuck() {
    const r = PATTERNS.jump({});
    const apex = { root: [0, 1.12, 0.02], rot: [8, 0, 0], fL: [0.11, 0.66, 0.2], pitch: 10, ground: 0, kL: [0.12, 0.4, 1], ...arm(60, 12, 50, J_IN) };
    return remap(r, (P, i) => (i === 6 ? apex : P));
  },
  // jump squat: a full squat, then the jump; lands back into it
  squat(params) {
    const r = PATTERNS.jump({}), nape = params.arms === 'nape';
    const deep = { root: [0, 0.47, -0.19], rot: [40, 0, 0], neck: [-20, 0, 0], fL: [0.15, 0.075, 0.01], kL: [0.35, 0, 1], aux: [0, 16], ...(nape ? NAPE : arm(-30, 8, 14, J_IN)) };
    const land = { ...deep, ...(nape ? NAPE : arm(40, 10, 25, J_IN)) };
    return { ...remap(r, (P, i) => (i === 2 || i === 3 ? deep : i === 8 || i === 9 ? land : nape ? { ...P, ...NAPE } : P)), period: 3.4 };
  },
  // jump up onto a box, stand tall, step back down one foot at a time
  box() {
    const r = PATTERNS.jump({}), K = r.keys, H = 0.4, Z = 0.5;
    const air = { root: [0, 1.16, 0.26], rot: [12, 0, 0], neck: [-6, 0, 0], fL: [0.11, 0.66, 0.3], pitch: 10, ground: 0, kL: [0.12, 0.3, 1], ...arm(120, 10, 20, J_IN) };
    const land = { root: [0, H + 0.6, Z - 0.1], rot: [28, 0, 0], neck: [-12, 0, 0], fL: [0.12, H + 0.075, Z], kL: [0.2, 0, 1], ...arm(45, 10, 25, J_IN) };
    const top = { ...STAND, root: [0, H + 0.835, Z], fL: [0.11, H + 0.075, Z], ...DOWN };
    const step = { root: [0, 0.78, 0.25], rot: [12, 0, 0], fL: [0.11, H + 0.075, Z], fR: [-0.11, 0.075, 0.02], kL: [0.15, 0, 1], ...DOWN };
    return { keys: [K[0], { t: 0.08, p: K[1].p }, { t: 0.2, p: K[2].p }, { t: 0.23, p: K[3].p }, { t: 0.28, stop: false, p: K[4].p }, { t: 0.33, stop: false, p: K[5].p },
      { t: 0.4, stop: false, p: air }, { t: 0.48, p: land }, { t: 0.52, p: land }, { t: 0.62, p: top }, { t: 0.7, p: top }, { t: 0.76, stop: false, p: { ...top, root: [0, H + 0.8, Z - 0.06], fR: [-0.11, H + 0.14, Z - 0.32], ground: [1, 0] } }, { t: 0.82, p: step }, { t: 0.87, stop: false, p: { ...step, root: [0, 0.8, 0.2], fL: [0.11, H + 0.14, Z - 0.32], ground: [0, 1] } }, { t: 0.92, p: K[0].p }],
    period: 4, cam: { az: 80 }, props: [['box', { h: H, z: Z, w: 0.6, d: 0.45 }]] };
  },
  // side to side over a line: a low hop each way, landing soft
  lateral() {
    const L = (x) => ({ root: [x, 0.68, -0.07], rot: [20, 0, 0], neck: [-10, 0, 0], fL: [x + 0.12, 0.075, 0.02], fR: [x - 0.12, 0.075, 0.02], kL: [0.2, 0, 1], ...arm(30, 10, 45) });
    const air = (x) => ({ root: [x, 0.95, 0], fL: [x + 0.11, 0.3, 0], fR: [x - 0.11, 0.3, 0], pitch: 20, ground: 0, kL: [0.12, 0.2, 1], ...arm(40, 10, 45) });
    return { ...swap(L(-0.28), L(0.28), air(0)), cam: { az: 10, el: 8 } };
  },
  // hops on one foot, the other knee bent behind
  single_leg() {
    const free = legR(leg(10, 85));
    const g = { root: [0, 0.79, 0], fL: [0.09, 0.075, 0], kL: [0.12, 0, 1], ...free, ground: [1, 0], ...arm(20, 14, 70) };
    const push = { ...g, root: [0, 0.86, 0], fL: [0.09, 0.11, 0], pitch: [45, 0] };
    const air = { ...g, root: [0, 0.97, 0], fL: [0.09, 0.22, 0], pitch: [30, 0], ground: [0.4, 0] };
    return { keys: loop([g, push, air, push]), frames: { fR: 'p' }, period: 0.8, cam: { az: 80 } };
  },
  // split jump: from a lunge, jump and switch legs in the air, land in the other lunge
  split() {
    const lunge = (s) => ({ root: [0, 0.52, 0], rot: [5, 0, 0], fL: [0.12, s > 0 ? 0.075 : 0.145, s > 0 ? 0.36 : -0.42], fR: [-0.12, s > 0 ? 0.145 : 0.075, s > 0 ? -0.42 : 0.36], pitch: s > 0 ? [0, 78] : [78, 0], kL: [0.12, 0, 1],
      ...(() => { const f = arm(36, 8, 40), b = arm(-24, 8, 30), L = s > 0 ? b : f, R = s > 0 ? f : b; return { hL: L.hL, eL: L.eL, hR: mir(R.hL), eR: mir(R.eL) }; })() });
    const air = (s) => ({ root: [0, 0.98, 0], fL: [0.12, 0.34, 0.06 * s], fR: [-0.12, 0.34, -0.06 * s], pitch: [20, 20], ground: 0, kL: [0.12, 0.1, 1], ...arm(30, 10, 40) });
    return { ...swap(lunge(1), lunge(-1), air(1), air(-1), 2.1), cam: { az: 75 } };
  },
  // broad jump: swing and jump forward as far as possible, land in a squat, walk back
  broad() {
    const at = (P, dz) => ({ ...P, root: [P.root[0], P.root[1], P.root[2] + dz], fL: [P.fL[0], P.fL[1], P.fL[2] + dz], ...(P.fR ? { fR: [P.fR[0], P.fR[1], P.fR[2] + dz] } : {}) });
    const K = PATTERNS.jump({}).keys, S = K[0].p, back = -0.3, fwd = 0.35;
    const apex = { root: [0, 1.0, 0.02], rot: [10, 0, 0], fL: [0.11, 0.42, 0.12], pitch: 10, ground: 0, kL: [0.12, 0.3, 1], ...arm(150, 10, 18, J_IN) };
    const w1 = { ...S, root: [0, 0.82, 0.15], fL: [0.11, 0.075, fwd], fR: [-0.11, 0.12, 0.0], pitch: [0, 20], ground: [1, 0.5] };
    const w2 = { ...S, root: [0, 0.82, -0.12], fL: [0.11, 0.12, -0.05], fR: [-0.11, 0.075, -0.1], pitch: [20, 0], ground: [0.5, 1] };
    return { keys: [{ t: 0, p: at(S, back) }, { t: 0.06, p: at(S, back) }, { t: 0.18, p: at(K[2].p, back) }, { t: 0.21, p: at(K[3].p, back) }, { t: 0.26, stop: false, p: at(K[4].p, back + 0.05) },
      { t: 0.31, p: at(K[5].p, back + 0.12) }, { t: 0.37, stop: false, p: apex }, { t: 0.44, p: at(K[8].p, fwd) }, { t: 0.5, p: at(K[8].p, fwd) }, { t: 0.6, p: at(S, fwd) },
      { t: 0.66, p: at(S, fwd) }, { t: 0.76, stop: false, p: w1 }, { t: 0.86, stop: false, p: w2 }, { t: 0.95, p: at(S, back) }], period: 4, cam: { az: 85 } };
  },
  // skater: bound sideways onto one leg, the other sweeping behind it, arms swinging across
  skater() {
    const land = (s) => {
      const x = 0.34 * s, sup = [x + 0.06 * s, 0.075, 0.02], trail = [x - 0.16 * s, 0.2, -0.3];
      const f = arm(40, -6, 30), b = arm(-30, 10, 20), A = s > 0 ? b : f, B = s > 0 ? f : b;
      return { root: [x, 0.66, -0.06], rot: [30, 0, 0], neck: [-14, 0, 0], fL: s > 0 ? sup : trail, fR: s > 0 ? trail : sup, ground: s > 0 ? [1, 0] : [0, 1], pitch: s > 0 ? [0, 40] : [40, 0], kL: [0.2, 0, 1], hL: A.hL, eL: A.eL, hR: mir(B.hL), eR: mir(B.eL) };
    };
    const air = { root: [0, 0.92, 0], rot: [16, 0, 0], fL: [0.11, 0.3, 0], fR: [-0.11, 0.3, 0], pitch: [20, 20], ground: 0, kL: [0.12, 0.2, 1], ...arm(10, 12, 30) };
    return { ...swap(land(1), land(-1), air, air, 1.7), cam: { az: 10, el: 10 } };
  },
};

// ---------- bench press family ----------
const BENCH_V = {
  // hands a fist or two apart, elbows tucked to the ribs (dumbbells pressed together)
  close(params) {
    const r = PATTERNS.bench_press({ ...params, variant: undefined });
    if (!params.position || params.position === 'lying') return remap(r, (P) => ({ ...P, hL: [SIDES(kind(params.equipment)) ? 0.1 : 0.13, P.hL[1] - (P.hL[2] < 0.3 ? 0.04 : 0), P.hL[2]], eL: [0.35, -1, -0.5] }));
    return r;
  },
  // hands well outside the shoulders, elbows flared, a shorter press
  wide(params) {
    const r = PATTERNS.bench_press({ ...params, variant: undefined });
    if (!params.position || params.position === 'lying') return remap(r, (P) => ({ ...P, hL: P.hL[2] > 0.3 ? [0.4, P.hL[1], P.hL[2] * 0.88] : [0.45, P.hL[1] + 0.02, P.hL[2]], eL: [1, -0.3, -0.4] }));
    return r;
  },
  // floor press: on the back on the floor, knees up; the upper arms stop on the floor
  floor(params) {
    const k = kind(params.equipment), db = SIDES(k);
    const base = { ...LIE, fL: [0.13, 0.075, 0.42], kL: [0.1, 0, 1] };
    const A = { ...base, hL: db ? [0.22, 0.24, 0.5] : [0.29, 0.24, 0.5], eL: [1, -0.6, -0.5] };
    const B = { ...base, hL: db ? [0.33, 0.18, 0.14] : [0.31, 0.14, 0.16], eL: [1, -0.6, -0.5] };
    if (params.unilateral) { B.hR = mir(A.hL); B.eR = mir(A.eL); }
    const h = db ? hold(k, { axis: grip(params), uni: params.unilateral }) : k === 'medball' || k === 'plate' ? hold(k, { both: true }) : hold(k === 'ez' ? 'ez' : 'barbell');
    return { keys: rep(A, B, { ecc: 'AB' }), cam: { az: 62, el: 18 }, props: [MAT], ...h };
  },
  // one dumbbell at a time: the other waits locked out
  alternate(params) {
    const r = PATTERNS.bench_press({ ...params, variant: undefined, unilateral: false }), A = r.keys[0].p, B = r.keys[2].p;
    const L = { ...B, hR: mir(A.hL), eR: mir(A.eL) }, R = { ...A, hR: mir(B.hL), eR: mir(B.eL) };
    return { ...r, ...alternate(A, L, R) };
  },
};

// ---------- overhead press family (more of OHP_VARIANTS) ----------
const PRESS_MORE = {
  // clean the weight from the hang to the shoulders, press it overhead, lower to the shoulders, then to the hang
  clean_press(params) {
    const k = kind(params.equipment), db = SIDES(k) || k === 'none' || k === 'plate' || k === 'medball';
    const hangA = db ? arm(4, 9, 8) : arm(12, 2, 6), rack = db ? { hL: [0.33, 0.3, 0.06], eL: [1, -0.8, 0.1] } : { hL: [0.24, 0.31, 0.17], eL: [0.4, -1, 0.6] };
    const S = { ...STAND, fL: [0.13, 0.075, 0] };
    const hang = { ...S, ...hangA }, dip = { ...S, root: [0, 0.77, -0.07], rot: [24, 0, 0], neck: [-12, 0, 0], kL: [0.2, 0, 1], ...(db ? arm(22, 9, 8) : arm(28, 2, 6)) };
    const pull = { ...S, root: [0, 0.84, 0], aux: [0.05], hL: [db ? 0.26 : 0.22, 0.06, 0.2], eL: [1, 0.5, -0.3] };
    const caught = { ...S, root: [0, 0.75, -0.03], rot: [10, 0, 0], kL: [0.2, 0, 1], ...rack }, R = { ...S, ...rack };
    const top = { ...S, aux: [0.04], hL: db ? [0.26, 0.75, 0.02] : [0.24, 0.75, 0.02], eL: rack.eL };
    const keys = [{ t: 0, p: hang }, { t: 0.06, p: hang }, { t: 0.18, p: dip }, { t: 0.28, p: pull }, { t: 0.38, p: caught }, { t: 0.46, p: R }, { t: 0.52, p: R }, { t: 0.64, p: top }, { t: 0.72, p: top }, { t: 0.82, p: R }, { t: 0.94, p: hang }];
    return { keys, period: 7, cam: { az: 60 }, ...(HEAVY(k) ? hold(k === 'ez' ? 'ez' : 'barbell') : k === 'medball' || k === 'plate' ? hold(k, { both: true }) : hold(SIDES(k) ? k : 'dumbbell', { axis: 'z', uni: params.unilateral })) };
  },
  // overhead throw: the ball goes back behind the head, the body arches, then it is thrown forward from overhead
  throw(params) {
    const k = kind(params.equipment), F = { fL: [0.13, 0.075, 0.1], fR: [-0.13, 0.075, -0.14], kL: [0.15, 0, 1] };
    const back = { ...STAND, ...F, rot: [-10, 0, 0], spine: [-10, 0, 0], neck: [8, 0, 0], ...arm(160, -10, 60, [0, 0.5, -1]) };
    const rel = { ...STAND, ...F, root: [0, 0.83, 0.05], rot: [10, 0, 0], ...arm(105, -12, 10) };
    const thru = { ...rel, rot: [22, 0, 0], neck: [-10, 0, 0], ...arm(55, -12, 8) };
    return { keys: [{ t: 0, p: back }, { t: 0.25, p: back }, { t: 0.45, p: thru }, { t: 0.65, p: thru }], period: 3.8, cam: { az: 80 }, ...hold(k === 'none' ? 'medball' : k, { both: true }) };
  },
  // one arm presses while the other waits at the shoulder, then they swap
  alternate(params) {
    const k = kind(params.equipment), lo = lowerFor(params), rack = { hL: [0.33, 0.3, 0.06], eL: [1, -0.8, 0.1] }, T = { hL: [0.26, 0.75, 0.02], eL: [1, -0.8, 0.1] };
    const A = { ...lo.pose, ...rack, hR: mir(rack.hL), eR: mir(rack.eL) };
    const h = k === 'cable' || k === 'band' ? hold(k, { anchor: [0, 0.1, -0.45], attach: 'handle' }) : hold(SIDES(k) ? k : 'dumbbell', { axis: grip(params, 'x') });
    return { ...alternate(A, { ...A, ...T }, { ...A, hR: mir(T.hL), eR: mir(T.eL) }), props: [...lo.props, ...h.hprops], held: h.held, lines: h.lines, stacks: h.stacks, cam: { az: 30 } };
  },
  // Cuban press: an upright row to the elbows level, the forearms turn up about them, then the press
  cuban(params) {
    const lo = lowerFor(params), k = kind(params.equipment);
    const P = (a) => ({ ...lo.pose, ...a, hR: mir(a.hL), eR: mir(a.eL) });
    const hang = P(arm(6, 10, 10)), row = P(arm(4, 80, 88, [0, -1, 0.25])), mid = P(arm(4, 80, 88, [0, 0, 1])), up = P(arm(4, 80, 88, [0, 1, 0.2])), top = P({ hL: [0.27, 0.74, 0.04], eL: [1, -0.6, 0.1] });
    return { keys: [{ t: 0, p: hang }, { t: 0.08, p: hang }, { t: 0.22, p: row }, { t: 0.29, stop: false, p: mid }, { t: 0.36, p: up }, { t: 0.48, p: top }, { t: 0.56, p: top }, { t: 0.68, p: up }, { t: 0.75, stop: false, p: mid }, { t: 0.82, p: row }, { t: 0.94, p: hang }],
      period: 5.2, cam: { az: 20 }, props: lo.props, ...hold(SIDES(k) ? k : 'dumbbell', { axis: 'x' }) };
  },
};

// ---------- triceps extension family ----------
const TRI_V = {
  // Tate press: on the back, elbows flare out and the dumbbells' ends come down to the chest
  tate(params) {
    const k = kind(params.equipment);
    const f = (s) => ({ ...LIE_BENCH, ...arm(90, lerp(4, 26, s), lerp(4, 98, s), [-1, 0, 0.3]) });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 40, el: 22 }, props: [FLAT_BENCH], ...hold(SIDES(k) ? k : 'dumbbell', { axis: 'z' }) };
  },
  // lying on an incline bench: the upper arms stay vertical, the weight lowers behind the head
  incline(params) {
    const k = kind(params.equipment), a = 38, base = { ...onBench(0.4, 0, a), fL: [0.22, 0.075, 0.46], kL: [0.4, 0, 1] };
    const f = (s) => ({ ...base, ...arm(68, 3, lerp(8, 100, s), [0, 1, 0]) });
    const h = k === 'cable' || k === 'band' ? hold(k, { anchor: [0, 0.3, -1.4], attach: 'rope' }) : hold(HEAVY(k) || k === 'none' || k === 'machine' ? 'ez' : k, { axis: 'x', both: SIDES(k) && !params.unilateral });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 65, el: 16 }, props: [['bench', { y: 0.4, pz: 0, back: a, z1: 0.24, len: 0.9 }]], ...h };
  },
  // bent over at the hips, the upper arms by the ears point forward; the forearms straighten out in front
  bent_over(params) {
    const p = params.position === 'seated' ? 50 : 55;
    const base = params.position === 'seated' ? { root: [0, SEAT_Y + 0.135, 0], rot: [p, 0, 0], neck: [-24, 0, 0], fL: [0.15, 0.075, 0.4], kL: [0.12, 0.3, 1] } : { root: [0, 0.79, -0.17], rot: [p, 0, 0], neck: [-24, 0, 0], fL: [0.13, 0.075, 0], kL: [0.2, 0, 1] };
    const k = kind(params.equipment);
    return upper(params, (s) => arm(160, 12, lerp(112, 10, s), [0, 0.3, -1]), { ecc: 'AB', base, lower: { pose: {}, props: params.position === 'seated' ? [STOOL] : [] }, kind: SIDES(k) || k === 'cable' || k === 'band' ? k : 'dumbbell', hold: { axis: 'x', both: SIDES(k) && !params.unilateral, anchor: [0, 0.2, -0.9], attach: 'rope' } });
  },
  // facing away from a high pulley, a split stance, leaning in: the rope comes from behind the head out in front
  cable_high(params) {
    const base = { rot: [24, 0, 0], root: [0, 0.82, 0.02], fL: [0.14, 0.075, 0.16], fR: [-0.14, 0.075, -0.18], kL: [0.15, 0, 1] };
    return upper(params, (s) => arm(148, 10, lerp(118, 8, s), [0, 0.2, -1]), { ecc: 'AB', base, lower: { pose: STAND, props: [] }, kind: kind(params.equipment) === 'band' ? 'band' : 'cable', hold: { anchor: [0, 1.95, -0.7], attach: params.unilateral ? 'handle' : 'rope' }, cam: { az: 70 } });
  },
  // seated machine: the upper arms rest forward on a pad; the forearms straighten down it
  machine(params) {
    const r = upper({ ...params, position: 'seated' }, (s) => arm(60, 14, lerp(118, 12, s), [0, 1, 0.2]), { ecc: 'AB', kind: 'machine', hold: { axis: 'x' } });
    const sh = chestW(SEAT, SH), d = [0, -cos(54), sin(54)], n = [0, -sin(54), -cos(54)];
    const a = add(add(sh, mul(d, 0.05)), mul(n, 0.07)), c = add(add(sh, mul(d, 0.3)), mul(n, 0.07));
    r.props.push(['slab', { a: [0, a[1], a[2]], c: [0, c[1], c[2]], w: 0.6, t: 0.06 }]);
    return r;
  },
};

// ---------- pull-up family ----------
const PULL_V = {
  // muscle-up: pull high, the chest goes over the bar as the wrists turn over, press out to straight arms above it
  muscle_up() {
    const legs = leg(-8, 40), A = { ...HANG, hL: [0.3, BAR_Y, 0.04], ...legs, eL: [0.35, 0, -1] };
    const pull = { ...A, root: [0, 1.52, -0.1], rot: [-10, 0, 0], neck: [-10, 0, 0], aux: [0], eL: [0.35, 0, -1] };
    const turn = { ...A, root: [0, 1.78, -0.02], rot: [38, 0, 0], neck: [-20, 0, 0], aux: [0], eL: [0.35, 0, -1] };
    const top = { ...A, root: [0, BAR_Y + 0.02, -0.1], rot: [12, 0, 0], neck: [-8, 0, 0], aux: [0], eL: [0.35, 0, -1] };
    return { keys: [{ t: 0, p: A }, { t: 0.08, p: A }, { t: 0.26, p: pull }, { t: 0.4, stop: false, p: turn }, { t: 0.52, p: top }, { t: 0.62, p: top }, { t: 0.74, stop: false, p: turn }, { t: 0.86, p: pull }, { t: 0.96, p: A }],
      frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, period: 7, cam: { az: 70, el: 8 }, props: [['pullupBar', { y: BAR_Y, z: 0.04 }]] };
  },
  // scapular pull-up: arms stay straight, the shoulder blades pull down and lift the body a few centimetres
  scapular() {
    const A = { ...HANG, ...leg(-6, 30), aux: [0.07] }, B = { ...A, root: [0, 1.21, 0], aux: [-0.02] };
    return { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 30, el: 8 }, props: [['pullupBar', { y: BAR_Y, z: 0.04 }]] };
  },
  // archer: a wide grip; the body pulls up to one hand while the other arm straightens out along the bar
  archer() {
    const legs = leg(-8, 50), A = { ...HANG, root: [0, 1.2, 0], hL: [0.45, BAR_Y, 0.04], hR: [-0.45, BAR_Y, 0.04], ...legs, eL: [1, -0.3, 0.25], eR: [-1, -0.3, 0.25] };
    const B = { ...A, root: [0.16, 1.5, -0.05], rot: [-10, 0, 0], spine: [0, 0, 6], neck: [-8, 0, 0], aux: [0] };
    return { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 20, el: 8 }, props: [['pullupBar', { y: BAR_Y, z: 0.04 }]] };
  },
  // rope climb: hand over hand up a rope, the legs pinching it below
  rope_climb() {
    const z = 0.16, legs = leg(40, 70);
    const P = (u) => ({ root: [0, 1.38 + 0.04 * u, 0], rot: [-6, 0, 0], neck: [-14, 0, 0], hL: [0.04, 1.92 + 0.17 * u, z], hR: [-0.04, 1.92 - 0.17 * u, z], eL: [1, -0.5, 0.3], eR: [-1, -0.5, 0.3], ...legBoth(legs, legs), kL: [0.3, 0.3, 1], ground: 0, pitch: 30 });
    return { keys: loop([P(1), P(0), P(-1), P(0)]), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, period: 2.2, cam: { az: 60, el: 6 }, props: [['rod', { a: [0, 0.02, z], c: [0, 3.0, z], r: 0.02, k: 'dark' }]] };
  },
  // held at the top (or the start of a negative): chin over the bar, breathing
  hold(params) {
    const B = PATTERNS.pull_up({ ...params, variant: undefined }), T = B.keys[2].p;
    return { ...B, keys: rep(T, { ...T, root: [T.root[0], T.root[1] - 0.012, T.root[2]] }, { holdA: 0.25, holdB: 0.25 }), period: 4.5 };
  },
  // low bar: sat on the floor under a bar at chest height, heels down; the chest pulls up to it
  low_bar() {
    const by = 1.0, A = { root: [0, 0.2, 0.04], rot: [-6, 0, 0], hL: [0.3, by, 0.04], eL: [1, -0.3, 0.25], fL: [0.12, 0.075, 0.6], kL: [0.12, 0.3, 1], ground: 0, pitch: -20 };
    const B = { ...A, root: [0, 0.46, 0.04], rot: [-10, 0, 0], neck: [-8, 0, 0] };
    return { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70, el: 10 }, props: [['pullupBar', { y: by, z: 0.04 }], MAT] };
  },
};

// ---------- glute bridge and hip thrust families ----------
const BRIDGE_V = {
  // heels up on a bench (or a ball): the hips lift from lower, the hamstrings work harder
  feet_up(params) {
    const ball = kind(params.equipment) === 'ball', fy = ball ? 0.5 : 0.47;
    const f = (s) => pin({ rot: [lerp(-90, -122, s), 0, 0], spine: [22 * s, 0, 0], neck: [lerp(11, 28, s), 0, 0], fL: [0.13, fy, 0.56], kL: [0.1, 0, 1], ground: 0, pitch: -25, hL: [0.3, 0.05, -0.04], eL: [1, 0, 0] }, [0, 0.2, -0.14], [0, -0.42]);
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [MAT, ball ? ['ball', { c: [0, 0.22, 0.62], r: 0.22 }] : ['crossBench', { y: 0.42, z: 0.6, d: 0.3 }]] };
  },
  // hips held up; the knees lift one at a time toward the chest
  march(params) {
    const r = PATTERNS.glute_bridge({ ...params, variant: undefined, unilateral: false }), T = r.keys[r.keys.length / 2 | 0].p;
    const top = r.keys.reduce((a, k) => (k.p.root[1] > a.root[1] ? k.p : a), T);
    const up = (s) => ({ ...top, [s > 0 ? 'fL' : 'fR']: [0.13 * s, top.root[1] + 0.02, top.root[2] + 0.36], ground: s > 0 ? [0, 1] : [1, 0] });
    return { ...r, ...alternate(top, up(1), up(-1), { hold: 0.1, period: 3.2 }) };
  },
  // straight legs, heels far out on the floor: a hamstring bridge
  straight(params) {
    const f = (s) => pin({ rot: [lerp(-90, -110, s), 0, 0], spine: [12 * s, 0, 0], neck: [lerp(11, 22, s), 0, 0], fL: [0.12, 0.075, 0.64], kL: [0.1, 0, 1], ground: 0, pitch: -30, hL: [0.3, 0.05, -0.04], eL: [1, 0, 0] }, [0, 0.2, -0.14], [0, -0.42]);
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [MAT] };
  },
  // frog: the soles together, the knees fallen open; a short, fast pump of the hips
  frog(params) {
    const k = kind(params.equipment);
    const f = (s) => pin({ rot: [lerp(-90, -128, s), 0, 0], spine: [26 * s, 0, 0], neck: [lerp(11, 28, s), 0, 0], fL: [0.04, 0.075, 0.36], kL: [1, 0.2, 0.3], hL: [0.3, 0.05, -0.04], eL: [1, 0, 0] }, [0, 0.2, -0.14], [0, -0.42]);
    const bar = HEAVY(k) || k === 'plate' || SIDES(k), g = bar ? (s) => ({ ...f(s), hL: [0.22, 0.05, 0.15], eL: [1, -0.3, -0.5] }) : f;
    return { keys: arc(g, { ecc: 'BA', holdA: 0.12, holdB: 0.2 }), period: 2, frames: bar ? { hL: 'p', hR: 'p' } : { hL: 'w', hR: 'w' }, cam: { az: 40, el: 20 }, props: [MAT], ...(bar ? hold(HEAVY(k) ? 'barbell' : k === 'plate' ? 'plate' : k, { both: true }) : {}) };
  },
  // pelvic tilt: on the back, the low back presses into the floor as the pelvis rolls under; hips barely leave it
  tilt() {
    const f = (s) => pin({ rot: [lerp(-90, -100, s), 0, 0], spine: [4 * s, 0, 0], neck: [11, 0, 0], fL: [0.13, 0.075, 0.45], kL: [0.1, 0, 1], hL: [0.3, 0.05, -0.04], eL: [1, 0, 0] }, [0, 0.2, -0.14], [0, -0.42]);
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, period: 3, cam: { az: 70 }, props: [MAT] };
  },
};
const THRUST_V = {
  // one foot planted, the other knee held up to the chest
  single_leg(params) {
    const r = PATTERNS.hip_thrust({ ...params, variant: undefined }), free = legR(leg(95, 95));
    return { ...remap(r, (P) => ({ ...P, ...free, ground: [1, 0] })), frames: { ...r.frames, fR: 'p' } };
  },
  // shoulders on the bench, the soles together and knees open
  frog(params) { const r = PATTERNS.hip_thrust({ ...params, variant: undefined }); return remap(r, (P) => ({ ...P, fL: [0.05, 0.075, 0.44], kL: [1, 0, 0.5] })); },
  // kneeling hip thrust: knees on the floor, the hips sit back toward the heels and drive forward to tall
  kneeling(params) {
    const k = kind(params.equipment), bar = HEAVY(k);
    const f = (s) => ({ ...KNEEL, root: [0, lerp(0.33, 0.46, s), lerp(-0.12, 0.01, s)], rot: [lerp(40, -4, s), 0, 0], neck: [lerp(-18, 0, s), 0, 0], ...(bar ? { hL: [0.22, 0.05, 0.16], eL: [1, -0.3, -0.5] } : HIPS_HANDS) });
    const h = bar ? hold(k === 'smith' ? 'smith' : 'barbell') : {};
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'p', hR: 'p' }, cam: { az: 85 }, props: [['mat', { z0: -0.6, z1: 0.5 }]], ...h };
  },
  // standing: a small hinge back, then the hips drive forward and squeeze, hands on the hips
  standing() {
    const f = (s) => ({ ...STAND, root: [0, lerp(0.8, 0.835, s), lerp(-0.1, 0.02, s)], rot: [lerp(30, -6, s), 0, 0], neck: [lerp(-14, 0, s), 0, 0], fL: [0.15, 0.075, 0], kL: [0.2, 0, 1], ...HIPS_HANDS });
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'p', hR: 'p' }, cam: { az: 85 } };
  },
};

// ---------- wrist and grip family ----------
const WRIST_V = {
  // standing, the bar hanging at arm's length in front (or behind the hips): only the wrists curl it
  standing(params, behind = false) {
    const k = kind(params.equipment), a = behind ? arm(-12, 6, 4) : arm(6, 4, 10), base = { ...STAND, ...a };
    const h = hold(k === 'none' || k === 'machine' ? 'barbell' : k === 'cable' ? 'cable' : k, { axis: 'x', anchor: [0, 0.1, behind ? -0.6 : 0.6], uni: params.unilateral });
    for (const x of h.held) x.off = [0, -0.09, 0];
    return { keys: rep({ ...base, wrist: -45 }, { ...base, wrist: 60 }, { ecc: 'BA' }), period: 2.6, cam: { az: behind ? 150 : 70, el: 6 }, ...h, props: h.hprops };
  },
  behind(params) { return WRIST_V.standing(params, true); },
  // wrist roller: arms out in front, the wrists take turns rolling the bar
  roller() {
    const base = { ...STAND, ...arm(86, 4, 6) };
    const P = (l, r) => ({ ...base, wrist: [l, r] });
    return { keys: loop([P(40, -30), P(5, 5), P(-30, 40), P(5, 5)]), period: 1.4, cam: { az: 60 }, held: [{ name: 'bar', node: 'hands', o: { len: 0.5 } }], lines: [{ kind: 'strap', from: [0, 0.35, 0.5], to: 'hands' }] };
  },
  // a dead hang from a bar or fingerboard: grip only, the body still
  hang() {
    const A = { ...HANG, ...leg(-4, 20), aux: [0.06] };
    return { keys: rep(A, { ...A, root: [0, 1.145, 0] }, { holdA: 0.25, holdB: 0.25 }), period: 4.5, frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 30, el: 8 }, props: [['pullupBar', { y: BAR_Y, z: 0.04 }]] };
  },
  // squeeze and hold: forearm out, the hand closes hard on the gripper, plate or weight
  squeeze(params) {
    const k = kind(params.equipment), a = arm(30, 6, 80), base = { ...STAND, ...a, hR: mir(DOWN.hL), eR: mir(DOWN.eL) };
    return { keys: rep({ ...base, wrist: 0 }, { ...base, wrist: 12 }, { holdA: 0.3, holdB: 0.3 }), period: 2.4, cam: { az: 40 }, ...hold(k === 'plate' ? 'plate' : 'dumbbell', { uni: true, axis: 'x' }) };
  },
};

// ---------- running drills and walking ----------
function gait(foot, { hy, amp = 28, period = 0.75, lean = 8, y0 = 0, bend = 85 } = {}) {
  const poses = [];
  const sw = (j) => arm(-amp * Math.cos((j / 8) * Math.PI * 2), 7, bend);
  for (let i = 0; i < 8; i++) {
    const L = foot[i], R = foot[(i + 4) % 8], aL = sw(i), aR = sw(i + 4);
    poses.push({ root: [0, hy[i] + y0, 0], rot: [lean, 0, 0], neck: [-lean * 0.7, 0, 0], fL: [0.1, L[1] + y0, L[0]], fR: [-0.1, R[1] + y0, R[0]], ground: [L[2], R[2]], pitch: [L[3], R[3]],
      hL: aL.hL, eL: aL.eL, hR: mir(aR.hL), eR: mir(aR.eL), kL: [0.1, 0, 1] });
  }
  return { keys: loop(poses), period, cam: { az: 70 } };
}
const RUN_V = {
  // in place, each knee driven up to hip height, arms pumping
  high_knees() {
    return gait([[0.04, 0.075, 1, 0], [0.02, 0.075, 1, 0], [0, 0.09, 1, 15], [0.08, 0.22, 0, 10], [0.24, 0.36, 0, 0], [0.3, 0.42, 0, -5], [0.22, 0.32, 0, -5], [0.1, 0.16, 0.3, 0]],
      { hy: [0.8, 0.78, 0.8, 0.83, 0.81, 0.8, 0.81, 0.83], amp: 45, period: 0.7, lean: 2, bend: 90 });
  },
  // in place, the heels flick up to the seat
  butt_kicks() {
    return gait([[0.04, 0.075, 1, 0], [0, 0.075, 1, 0], [-0.04, 0.09, 1, 15], [-0.13, 0.25, 0, 40], [-0.19, 0.5, 0, 65], [-0.2, 0.58, 0, 75], [-0.1, 0.4, 0, 40], [0.02, 0.15, 0.3, 5]],
      { hy: [0.82, 0.8, 0.82, 0.85, 0.83, 0.82, 0.83, 0.85], amp: 30, period: 0.7, lean: 4, bend: 90 });
  },
  // walking (or marching on the spot): one foot always down, a gentle arm swing
  walk(params, y0 = 0) {
    return gait([[0.16, 0.075, 1, -12], [0.06, 0.075, 1, 0], [-0.04, 0.075, 1, 0], [-0.13, 0.09, 1, 20], [-0.14, 0.16, 0.3, 15], [-0.02, 0.19, 0.2, 0], [0.11, 0.14, 0.5, -10], [0.17, 0.09, 1, -15]],
      { hy: [0.83, 0.835, 0.83, 0.825, 0.83, 0.835, 0.83, 0.825], amp: 20, period: 1.15, lean: 0, bend: 20, y0 });
  },
  // sprint: a long stride, a forward lean, the arms driving hard
  sprint() {
    return gait([[0.27, 0.075, 1, -5], [0.08, 0.075, 1, 0], [-0.15, 0.08, 1, 5], [-0.34, 0.16, 1, 35], [-0.38, 0.45, 0, 20], [-0.08, 0.55, 0, 0], [0.22, 0.42, 0, -5], [0.34, 0.2, 0.5, -10]],
      { hy: [0.79, 0.77, 0.79, 0.84, 0.81, 0.79, 0.81, 0.84], amp: 46, period: 0.74, lean: 14, bend: 90 });
  },
  // side shuffle: low athletic stance, the feet chase each other sideways and back
  shuffle() {
    const poses = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, X = (t) => 0.28 * Math.sin(t);
      const up = (v) => Math.max(0, v);
      poses.push({ root: [X(a), 0.72 + 0.02 * Math.cos(2 * a), -0.05], rot: [18, 0, 0], neck: [-12, 0, 0], fL: [X(a - 0.5) + 0.2, 0.075 + 0.06 * up(Math.sin(2 * a)), 0], fR: [X(a + 0.5) - 0.2, 0.075 + 0.06 * up(-Math.sin(2 * a)), 0],
        ground: [Math.sin(2 * a) > 0.3 ? 0.4 : 1, -Math.sin(2 * a) > 0.3 ? 0.4 : 1], kL: [0.25, 0, 1], ...arm(40, 12, 70) });
    }
    return { keys: loop(poses), period: 1.6, cam: { az: 10, el: 8 } };
  },
};

// ---------- cardio machines ----------
const CARDIO_V = {
  // rowing machine: catch with shins vertical and arms long; legs drive, then the back swings, then the arms pull
  rower() {
    const feet = { fL: [0.13, 0.28, 0.42], ground: 0, pitch: -45, kL: [0.15, 0.6, 1] }, y = 0.38;
    const catchP = { ...feet, root: [0, y, 0.05], rot: [28, 0, 0], neck: [-12, 0, 0], hL: [0.18, 0.55, 0.62], eL: [1, -0.4, -0.3] };
    const drive = { ...feet, root: [0, y, -0.15], rot: [24, 0, 0], neck: [-10, 0, 0], hL: [0.18, 0.56, 0.44], eL: [1, -0.4, -0.3] };
    const finish = { ...feet, root: [0, y, -0.27], rot: [-18, 0, 0], neck: [4, 0, 0], hL: [0.2, 0.66, -0.18], eL: [1, 0.3, -1] };
    const back = { ...feet, root: [0, y, -0.22], rot: [22, 0, 0], neck: [-10, 0, 0], hL: [0.18, 0.55, 0.4], eL: [1, -0.4, -0.3] };
    return { keys: [{ t: 0, p: catchP }, { t: 0.06, p: catchP }, { t: 0.2, stop: false, p: drive }, { t: 0.34, p: finish }, { t: 0.4, p: finish }, { t: 0.62, stop: false, p: back }, { t: 0.9, p: catchP }],
      frames: { hL: 'w', hR: 'w' }, period: 2.6, cam: { az: 75 }, held: [{ name: 'bar', node: 'hands', o: { len: 0.5 } }], lines: [{ kind: 'cable', from: [0, 0.5, 0.95], to: 'hands' }],
      props: [['slab', { a: [0, 0.19, -0.95], c: [0, 0.19, 0.75], w: 0.14, t: 0.06, k: 'frame' }], ['slab', { a: [0, 0.18, 0.52], c: [0, 0.44, 0.38], w: 0.34, t: 0.04 }], ['box', { h: 0.55, z: 0.98, w: 0.4, d: 0.3, k: 'frame' }]] };
  },
  // elliptical: the feet ride pedals round an ellipse, the hands push and pull the moving handles
  elliptical() {
    const poses = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, b = a + Math.PI;
      poses.push({ root: [0, 1.0 + 0.012 * Math.cos(2 * a), 0], rot: [6, 0, 0], neck: [-4, 0, 0], fL: [0.11, 0.32 + 0.05 * Math.sin(a), 0.2 * Math.cos(a)], fR: [-0.11, 0.32 + 0.05 * Math.sin(b), 0.2 * Math.cos(b)], kL: [0.1, 0, 1],
        hL: [0.24, 1.2, 0.3 + 0.1 * Math.cos(b)], hR: [-0.24, 1.2, 0.3 + 0.1 * Math.cos(a)], eL: [1, -0.6, -0.4], eR: [-1, -0.6, -0.4] });
    }
    return { keys: loop(poses), frames: { hL: 'w', hR: 'w' }, period: 1.3, cam: { az: 65 },
      props: [['box', { h: 0.08, w: 0.5, d: 1.3, z: 0, k: 'frame' }], ['rod', { a: [0.28, 0.05, 0.6], c: [0.25, 1.15, 0.35] }], ['rod', { a: [-0.28, 0.05, 0.6], c: [-0.25, 1.15, 0.35] }]] };
  },
  // stair climber / stepper: step after step, hands light on the rails
  stair() {
    const P = (s) => ({ root: [0, 1.0, 0.04], rot: [10, 0, 0], neck: [-6, 0, 0], fL: [0.11, s > 0 ? 0.55 : 0.3, s > 0 ? 0.24 : 0], fR: [-0.11, s > 0 ? 0.3 : 0.55, s > 0 ? 0 : 0.24], ground: 1, kL: [0.1, 0, 1],
      hL: [0.3, 1.05, 0.3], hR: [-0.3, 1.05, 0.3], eL: [1, -0.5, -0.3], eR: [-1, -0.5, -0.3] });
    const mid = { ...P(1), root: [0, 1.03, 0.04], fL: [0.11, 0.44, 0.12], fR: [-0.11, 0.44, 0.12], ground: 0.5 };
    return { keys: loop([P(1), mid, P(-1), mid]), frames: { hL: 'w', hR: 'w' }, period: 1.3, cam: { az: 65 },
      props: [['box', { h: 0.22, z: 0.1, w: 0.6, d: 0.5, k: 'frame' }], ['rod', { a: [0.32, 0.05, 0.35], c: [0.32, 1.02, 0.35] }], ['rod', { a: [-0.32, 0.05, 0.35], c: [-0.32, 1.02, 0.35] }]] };
  },
  // walking on a treadmill
  walk(params) { return { ...RUN_V.walk(params, 0.145), props: [['treadmill', { z: 0 }]] }; },
  // arm bike: seated, the hands turn the cranks in front of the chest
  arm_bike() {
    const sh = chestW(SEAT, SH), c = [0, sh[1] - 0.14, sh[2] + 0.3], poses = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      poses.push({ ...SEAT, hL: [0.15, c[1] + 0.12 * Math.sin(a), c[2] + 0.12 * Math.cos(a)], hR: [-0.15, c[1] - 0.12 * Math.sin(a), c[2] - 0.12 * Math.cos(a)], eL: [1, -0.5, -0.4], eR: [-1, -0.5, -0.4] });
    }
    return { keys: loop(poses), frames: { hL: 'w', hR: 'w' }, period: 1.4, cam: { az: 60 }, props: [SEAT_PROP, ['post', { z: c[2] + 0.12, h: c[1] + 0.04 }], ['rod', { a: [-0.15, c[1], c[2]], c: [0.15, c[1], c[2]], r: 0.03 }]] };
  },
};

// ---------- dips ----------
const DIP_V = {
  // seated dip machine: sat tall, the handles at the sides pressed down to straight arms
  machine(params) {
    const A = arm(6, 16, 8), B = arm(-36, 18, 96, [0, 0.4, 1]);
    return upper({ ...params, position: 'seated', unilateral: false }, (s) => mix(A, B, s), { ecc: 'AB', kind: 'machine', hold: { axis: 'z', pivot: [0.3, 0.6, -0.5] }, cam: { az: 70 } });
  },
  // straight bar dip: both hands on one bar in front, the body leaning over it
  straight_bar() {
    const A = { root: [0, 1.15, -0.06], rot: [14, 0, 0], hL: [0.2, 1.13, 0.16], ...leg(-5, 85), ground: 0, pitch: 20, eL: [0.1, -0.2, -1] };
    const B = { ...A, root: [0, 0.86, -0.02], rot: [32, 0, 0] };
    return { keys: rep(A, B, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 70 }, props: [['pullupBar', { y: 1.11, z: 0.16, x: 0.5 }]] };
  },
  // on the floor: sat with the hands behind, the hips lift and the elbows bend to lower them
  floor() {
    const A = { root: [0, 0.2, 0], rot: [-38, 0, 0], neck: [6, 0, 0], hL: [0.2, 0.05, -0.36], eL: [0.1, -0.2, -1], fL: [0.12, 0.075, 0.5], kL: [0.1, 0.3, 1] };
    const B = { ...A, root: [0, 0.08, 0], rot: [-45, 0, 0] };
    return { keys: rep(A, B, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [MAT] };
  },
};

// ---------- sit-ups ----------
const SITUP_V = {
  // on a decline bench, feet hooked: the trunk comes all the way up from head-low
  decline(params) {
    const k = kind(params.equipment), base = { ...onBench(0.62, 0.05, -14), fL: [0.16, 0.3, 0.55], kL: [0.2, 0, 1], ground: 0 };
    const held = SIDES(k) || k === 'plate' || k === 'medball';
    const f = (s) => ({ ...base, rot: [lerp(-104, -30, s), 0, 0], spine: [26 * Math.sin(Math.PI * s) + 8 * s, 0, 0], neck: [lerp(11, 4, s), 0, 0], ...(held ? { hL: [0.06, 0.2, 0.2], eL: [1, -0.6, -0.3] } : { hL: [-0.1, 0.2, 0.16], eL: [0.3, -1, 0.3] }) });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 70 }, props: [['bench', { y: 0.62, pz: 0.05, back: -14, z1: 0.3, len: 0.9 }], ...legHooks(0.55, 0.3)], ...(held ? hold(k, { both: true }) : {}) };
  },
  // butterfly sit-up: the soles together and knees open, the arms sweep from overhead to the feet
  butterfly() {
    const f = (s) => ({ ...LIE, fL: [0.04, 0.075, 0.32], kL: [1, 0.2, 0.3], rot: [lerp(-90, -20, s), 0, 0], spine: [24 * Math.sin(Math.PI * s) + 10 * s, 0, 0], neck: [lerp(11, 0, s), 0, 0], ...arm(lerp(168, 70, s), 12, 10) });
    return { keys: arc(f, { ecc: 'BA' }), period: 4.4, cam: { az: 60, el: 16 }, props: [MAT] };
  },
  // twisting sit-up: up and turn, an elbow to the opposite knee, one side then the other
  twist() {
    const A = { ...LIE, ...NAPE }, up = (s) => ({ ...A, rot: [-32, 0, 0], spine: [22, 32 * s, 0], neck: [6, 0, 0] });
    return { ...alternate(A, up(1), up(-1), { hold: 0.1, period: 4.8 }), cam: { az: 50, el: 18 }, props: [MAT] };
  },
  // glute-ham developer sit-up: sat on the pad, feet hooked high; the trunk lowers past level and comes back up
  ghd() {
    const R = [0, 0.95, 0], F = [0.12, 0.72, 0.62];
    const f = (s) => { const p = lerp(-108, -12, s); return { root: R, rot: [p, 0, 0], spine: [lerp(-10, 18, s), 0, 0], neck: [lerp(-8, 6, s), 0, 0], fL: F, kL: poleP([0.15, 1, 0.2], p), ground: 0, pitch: -30, ...arm(lerp(175, 95, s), 10, 6) }; };
    return { keys: arc(f, { ecc: 'BA' }), period: 4.4, cam: { az: 80 }, props: [['slab', { a: [0, 0.86, -0.15], c: [0, 0.86, 0.15], w: 0.4, t: 0.08 }], ['rod', { a: [-0.25, 0.7, 0.68], c: [0.25, 0.7, 0.68], r: 0.05, k: 'pad' }], ['rod', { a: [0, 0.05, 0.2], c: [0, 0.82, 0] }], ['rod', { a: [0, 0.05, 0.5], c: [0, 0.68, 0.68] }], ['box', { h: 0.05, w: 0.6, d: 1.1, z: 0.2, k: 'frame' }]] };
  },
  // Turkish get-up (first half): the weight locked out above the shoulder throughout; up onto the elbow, then the hand
  get_up(params) {
    const k = kind(params.equipment);
    const up = (P) => { const s = chestW(P, SH); return { hL: [0.2, s[1] + 0.5, s[2]], eL: [1, 0, 0] }; };
    const lie = { ...LIE, fL: [0.13, 0.075, 0.42], fR: [-0.24, 0.075, 0.6], kR: [-0.1, 1, 0.2], hR: [-0.45, 0.05, -0.15], eR: [-1, 0, 0] };
    const elbow = { ...lie, root: [0, 0.16, 0], rot: [-55, 0, 0], spine: [8, 0, 0], neck: [0, 0, 0], hR: [-0.35, 0.06, -0.1] };
    const sit = { ...lie, root: [0, 0.17, 0], rot: [-35, 0, 0], spine: [6, 0, 0], neck: [-4, 0, 0], hR: [-0.28, 0.05, -0.27] };
    const W = (P) => ({ ...P, ...up(P) });
    return { keys: [{ t: 0, p: W(lie) }, { t: 0.14, p: W(lie) }, { t: 0.3, p: W(elbow) }, { t: 0.38, p: W(elbow) }, { t: 0.5, p: W(sit) }, { t: 0.62, p: W(sit) }, { t: 0.76, p: W(elbow) }, { t: 0.84, p: W(elbow) }],
      frames: { hL: 'w', hR: 'w' }, period: 6, cam: { az: 40, el: 18 }, props: [MAT], ...hold(SIDES(k) ? k : 'kettlebell', { uni: true, axis: 'x' }) };
  },
};

// ---------- side planks ----------
const SP_MAT = [['mat', { z0: -0.4, z1: 0.4, w: 1.6, x: -0.1 }]];
const sideBase = () => PATTERNS.side_plank().keys[0].p;
const SIDEPLANK_V = {
  // the hips dip toward the floor and lift back up
  dip() { const A = sideBase(), B = { ...A, root: [0, 0.29, 0], rot: [0, 0, -82] }; return { keys: rep(A, B, { ecc: 'AB' }), frames: { hL: 'w', hR: 'p' }, period: 2.8, cam: { az: 0, el: 14 }, props: SP_MAT }; },
  // the top leg lifts and lowers while the hips hold
  leg_lift() { const A = sideBase(), B = { ...A, fR: [-0.67, 0.86, 0.02] }; return { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'w', hR: 'p' }, cam: { az: 0, el: 14 }, props: SP_MAT }; },
  // star: the top leg held up
  star() { const A = { ...sideBase(), fR: [-0.67, 0.86, 0.02] }; return { ...breathe(A), frames: { hL: 'w', hR: 'p' }, cam: { az: 0, el: 14 }, props: SP_MAT }; },
  // on the bottom knee: knees bent behind, hips up off the floor
  knee() { const A = { ...sideBase(), root: [0, 0.33, 0], rot: [0, 0, -70], fL: [-0.38, 0.08, -0.36], fR: [-0.4, 0.2, -0.36], kL: [0, 0, 1], kR: [0, 0, 1], pitch: 0 }; return { ...breathe(A), frames: { hL: 'w', hR: 'p' }, cam: { az: 20, el: 14 }, props: SP_MAT }; },
};

// ---------- step-ups ----------
const STEP_V = {
  // at the top, the free knee keeps driving up to hip height
  knee_drive(params) {
    const r = PATTERNS.step_up({ ...params, variant: undefined });
    return remap(r, (P, i) => (i === 3 || i === 4 ? { ...P, fR: [-0.11, 0.86, 0.55], ground: [1, 0], pitch: [0, 10] } : P));
  },
  // the box is at the side: step up sideways onto it and bring the other foot alongside
  lateral(params) {
    const k = kind(params.equipment), arms = HEAVY(k) ? ON_BACK : SIDES(k) ? arm(2, 9, 8) : DOWN;
    const A = { root: [0.14, 0.8, 0], fL: [0.4, 0.475, 0], fR: [-0.06, 0.075, 0], kL: [0.15, 0, 1], ...arms };
    const Mid = { root: [0.3, 1.0, 0], rot: [0, 0, -6], fL: [0.4, 0.475, 0], fR: [0.14, 0.52, 0.02], ground: [1, 0.3], pitch: [0, 20], kL: [0.15, 0, 1], ...arms };
    const B = { root: [0.4, 1.21, 0], fL: [0.5, 0.475, 0], fR: [0.3, 0.475, 0], kL: [0.15, 0, 1], ...arms };
    return { keys: [{ t: 0, p: A }, { t: 0.1, p: A }, { t: 0.3, stop: false, p: Mid }, { t: 0.46, p: B }, { t: 0.56, p: B }, { t: 0.78, stop: false, p: Mid }], props: [['box', { h: 0.4, x: 0.45, z: 0, w: 0.45, d: 0.55 }]],
      period: 3.6, cam: { az: 10, el: 8 }, ...hold(HEAVY(k) ? 'barbell' : SIDES(k) ? k : 'none', { axis: 'z' }) };
  },
};

// ---------- leg press and leg extension ----------
function pressMachine(back, seatY, seatZ, dir, footPitch, props) {
  const seat = onBench(seatY, seatZ, back), r = (back - 90) * D;
  const hip = [0.14, seat.root[1] - 0.05 * Math.cos(r), seat.root[2] + 0.05 * Math.sin(r)], d = unit(dir);
  const at = (t) => add(hip, mul(d, t));
  const base = { ...seat, neck: [back < 30 ? 14 : 6, 0, 0], kL: [0.25, 1, 0.09], pitch: footPitch, hL: [0.33, -0.25, -0.02], eL: [0.3, 0, -1] };
  return { keys: rep({ ...base, fL: at(0.66) }, { ...base, fL: at(0.34) }, { ecc: 'AB' }), cam: { az: 70, el: 14 }, props: props(hip, d), held: [{ name: 'sled', node: 'feet', rot: [footPitch, 0, 0], off: [0, -0.1, 0] }] };
}
const PRESS_V = {
  // horizontal leg press: sat upright, the footplate in front, the seat rides back and forth
  horizontal() {
    return pressMachine(70, 0.45, -0.3, [0, 0.1, 1], -90, (hip) => [['bench', { y: 0.45, pz: -0.3, back: 70, z1: 0.05, len: 0.6, w: 0.4 }],
      ...[1, -1].map((s) => ['rod', { a: [s * 0.36, hip[1], hip[2] + 0.25], c: [s * 0.36, hip[1], hip[2] + 1.0], r: 0.03 }]), ['box', { h: hip[1], w: 0.8, d: 0.08, z: hip[2] + 1.0, k: 'frame' }]]);
  },
  // vertical leg press: on the back, the plate overhead, pressed straight up
  vertical() {
    return pressMachine(0, 0.12, 0, [0, 1, 0.12], -180, (hip) => [['slab', { a: [0, 0.06, -0.85], c: [0, 0.06, 0.12], w: 0.5, t: 0.08 }],
      ...[1, -1].map((s) => ['rod', { a: [s * 0.36, 0.05, hip[2] + 0.12], c: [s * 0.36, 1.45, hip[2] + 0.2], r: 0.03 }])]);
  },
};
const EXT_V = {
  // one leg works, the other rests bent under the pad
  single() { const r = PATTERNS.leg_extension({}), rest = legR(leg(102, 88)); return remap(r, (P) => ({ ...P, ...rest })); },
  // standing on one leg, the other thigh held up in front: the knee straightens
  standing(params) {
    const f = (s) => ({ ...STAND, ...HIPS_HANDS, ...leg(50, lerp(95, 8, s)), fR: [-0.11, 0.075, 0], kR: [-0.12, 0, 1], ground: [0, 1] });
    return { keys: arc(f, { ecc: 'BA' }), frames: { fL: 'p', hL: 'p', hR: 'p' }, cam: { az: 75 }, ...cableLeg(params, [0.11, 0.35, -0.7]) };
  },
};

// ---------- seated rows ----------
const SEATROW_V = {
  // one handle: the working side rows with a slight turn of the chest, the other hand rests on the thigh
  one_arm(params) {
    const k = kind(params.equipment);
    if (k === 'machine') return machineRow({ ...params, unilateral: true });
    const base = { root: [0, SEAT_Y + 0.135, 0], fL: [0.13, 0.3, 0.62], pitch: -70, kL: [0.2, 0.3, 1] }, rest = { hR: [-0.17, -0.2, 0.24], eR: [-1, 0, -0.3] };
    const A = { ...base, ...rest, rot: [12, 0, 0], spine: [0, -14, 0], hL: [0.14, 0.12, 0.49], eL: [0.3, -0.4, -1] }, B = { ...base, ...rest, rot: [-4, 0, 0], spine: [0, 10, 0], hL: [0.2, -0.02, 0.15], eL: [0.3, -0.4, -1] };
    const an = [0.1, 0.5, 1.1];
    let h;
    if (k === 'band') h = hold('band', { uni: true, anchor: [0.1, 0.3, 0.75], attach: 'handle' });
    else { const t = tower(an, 'handL'); h = { held: [{ name: 'handle', node: 'handL', axis: 'x' }], lines: [{ kind: 'cable', from: an, to: 'handL' }], hprops: [t.prop], stacks: [t.stack] }; }
    return { keys: rep(A, B, { ecc: 'BA' }), cam: { az: 50 }, ...h, props: [STOOL, ['slab', { a: [0, 0.07, 0.655], c: [0, 0.47, 0.8], w: 0.42 }], ...h.hprops] };
  },
  // wide grip: the elbows flare out level with the shoulders, the bar comes to the upper chest
  wide(params) {
    const r = PATTERNS.seated_row({ ...params, variant: undefined });
    if (kind(params.equipment) === 'machine') return r;
    return remap(r, (P, i) => (i >= 2 ? { ...P, hL: [0.3, 0.05, 0.17], eL: [1, 0.3, -0.5] } : { ...P, hL: [0.24, P.hL[1], P.hL[2]] }));
  },
};

// ---------- carries and sleds ----------
const CARRY_V = {
  overhead(params) { const k = kind(params.equipment), a = arm(172, 12, 4); return carryWalk(params, { ...a, ...(params.unilateral ? { hR: mir(DOWN.hL), eR: mir(DOWN.eL) } : {}) }, HEAVY(k) ? hold('barbell') : hold(SIDES(k) ? k : 'dumbbell', { axis: 'z', uni: params.unilateral })); },
  // held at the chest: a goblet bell, a sandbag hugged, a bar in the elbows
  front(params) { const k = kind(params.equipment); return carryWalk(params, GOBLET, HEAVY(k) ? hold('barbell') : k === 'none' || k === 'machine' ? {} : hold(SIDES(k) ? k : k === 'plate' ? 'plate' : 'medball', { both: true }), { lean: -3 }); },
  // a yoke or a bag on the shoulders
  yoke(params) { return carryWalk(params, ON_BACK, hold('barbell'), { hy: 0.81 }); },
  suitcase(params) { return PATTERNS.carry({ ...params, variant: undefined, unilateral: true }); },
  // sled push: leaning hard into the posts, arms long, driving the legs
  sled_push() {
    const a = arm(78, 10, 28);
    return { ...carryWalk({}, a, {}, { lean: 42, hy: 0.74, stride: 1.3, back: -0.1, period: 1.2 }), props: [['box', { h: 0.25, z: 0.95, w: 0.6, d: 0.5, k: 'frame' }], ['rod', { a: [0.22, 0.25, 0.8], c: [0.22, 1.0, 0.62] }], ['rod', { a: [-0.22, 0.25, 0.8], c: [-0.22, 1.0, 0.62] }]] };
  },
  // sled drag: walking backward, leaning back against straps to the sled in front
  sled_drag() {
    const a = arm(40, 8, 10);
    return { ...carryWalk({}, a, {}, { lean: -12, rev: true }), held: [{ name: 'handle', node: 'hands', axis: 'x' }], lines: [{ kind: 'strap', from: [0, 0.22, 1.5], to: 'hands' }], props: [['box', { h: 0.22, z: 1.6, w: 0.6, d: 0.5, k: 'frame' }]] };
  },
};

// ---------- shrugs, kickbacks, good mornings, upright rows ----------
const SHRUG_V = {
  behind(params) { const a = arm(-12, 4, 6); return upper({ ...params, unilateral: false }, (s) => ({ hL: [a.hL[0], a.hL[1] + 0.085 * s, a.hL[2]], eL: a.eL, aux: [0.085 * s] }), { cam: { az: 150, el: 4 }, kind: kind(params.equipment) === 'smith' ? 'smith' : 'barbell', hold: { axis: 'x' }, props: kind(params.equipment) === 'smith' ? [['smith', { z: -0.12 }]] : [] }); },
  // arms locked overhead, the shoulders shrug up to the ears
  overhead(params) { const k = kind(params.equipment), a = arm(176, 14, 2); return upper({ ...params, unilateral: false }, (s) => ({ hL: [a.hL[0], a.hL[1] + 0.06 * s, a.hL[2]], eL: a.eL, aux: [0.06 * s] }), { cam: { az: 20, el: 4 }, kind: HEAVY(k) ? 'barbell' : 'none', hold: { axis: 'x' } }); },
  // on parallel bars, arms straight: the body sinks between the shoulders and is pushed back up
  dip_bars() {
    const A = { root: [0, 1.17, -0.02], rot: [6, 0, 0], hL: [0.27, 1.16, 0.02], ...leg(-5, 85), ground: 0, pitch: 20, eL: [0.1, -0.2, -1], aux: [-0.02] };
    return { keys: rep(A, { ...A, root: [0, 1.1, -0.02], aux: [0.07] }, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 30 }, props: [['dipBars', { y: 1.12 }]] };
  },
  hang() { return PULL_V.scapular(); },
};
const KICKBACK_V = {
  // a knee and a hand on a bench, back flat: the working upper arm stays along the body, the forearm swings back
  bench(params) {
    const k = kind(params.equipment), by = 0.4, p = 78;
    const base = { root: [0, 0.74, 0], rot: [p, 0, 0], neck: [-30, 0, 0], fL: [0.2, 0.075, -0.06], kL: [0.2, 0, 1], fR: [-0.12, by + 0.065, -0.03], kR: [0, 0, 1], ground: [1, 0], pitch: [0, 60], hR: [-0.2, by + 0.04, 0.74], eR: [-1, 0, -0.4] };
    const f = (s) => ({ ...base, ...arm(-6, 7, lerp(95, 6, s)) });
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'c', hR: 'w' }, cam: { az: 70 }, props: [['bench', { y: by, pz: 0.4, back: 0, z1: 0.9, len: 0.6, x: -0.2 }]], ...hold(SIDES(k) ? k : 'dumbbell', { uni: true, axis: 'z' }) };
  },
  // sat on the bench end, chest folded over the thighs
  seated(params) {
    const base = { root: [0, SEAT_Y + 0.135, 0], rot: [52, 0, 0], neck: [-26, 0, 0], fL: [0.15, 0.075, 0.4], kL: [0.12, 0.3, 1] };
    return upper(params, (s) => arm(-4, 7, lerp(95, 6, s)), { base, lower: { pose: {}, props: [STOOL] }, hold: { axis: 'z' } });
  },
};
const GM_V = {
  // sat on a bench, the bar on the back: the trunk folds forward over the thighs from the hips
  seated(params) {
    const k = kind(params.equipment), f = (s) => ({ root: [0, SEAT_Y + 0.135, 0], rot: [lerp(0, 58, s), 0, 0], neck: [-24 * s, 0, 0], fL: [0.24, 0.075, 0.42], kL: [0.5, 0, 1], ...ON_BACK });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 70 }, props: [STOOL], ...(HEAVY(k) || k === 'machine' ? hold('barbell') : {}) };
  },
  // on one leg, the bar on the back: the free leg rises behind as the chest lowers
  single_leg(params) {
    const r = singleLegHinge({ ...params, equipment: 'body weight' });
    return { ...remap(r, (P) => ({ ...P, ...ON_BACK })), frames: { fR: 'p' }, ...(HEAVY(kind(params.equipment)) ? hold('barbell') : {}) };
  },
};
const UPRIGHT_V = {
  // high pull: from a hinge above the knees, the hips snap and the weight flies up close to the chest, elbows high
  sumo_high_pull(params) { return UPRIGHT_V.high_pull(params, true); },
  high_pull(params, sumo = false) {
    const k = kind(params.equipment);
    const S = { fL: [sumo ? 0.26 : 0.14, 0.075, 0], kL: [sumo ? 0.6 : 0.2, 0, 1] }, ty = sumo ? 0.8 : 0.83;
    const hinge = { ...S, root: [0, 0.74, -0.14], rot: [36, 0, 0], neck: [-16, 0, 0], ...arm(36, 4, 22) };
    const drive = { ...S, root: [0, ty - 0.01, 0.01], rot: [-4, 0, 0], aux: [0.03], ...arm(6, 4, 40) };
    const top = { ...S, root: [0, ty, 0.02], rot: [-4, 0, 0], aux: [0.05], pitch: 30, hL: [0.12, 0.18, 0.18], eL: [1, 0.5, -0.2] };
    return { keys: [{ t: 0, p: hinge }, { t: 0.12, p: hinge }, { t: 0.24, p: drive }, { t: 0.34, p: top }, { t: 0.42, p: top }, { t: 0.6, p: drive }, { t: 0.78, p: hinge }],
      period: 4.2, cam: { az: 50 }, ...(HEAVY(k) ? hold('barbell') : k === 'cable' || k === 'band' ? hold(k, { anchor: [0, 0.08, 0.6], attach: 'rope' }) : hold(SIDES(k) ? k : 'dumbbell', sumo ? { both: true } : { axis: 'x' })) };
  },
};

// ---------- jacks, climbers, burpees ----------
const JJ_V = {
  // criss-cross: the feet and arms cross in front, then jump out wide
  cross() {
    const cr = { root: [0, 0.8, 0], fL: [0.03, 0.075, 0.05], fR: [-0.03, 0.075, -0.05], kL: [0.1, 0, 1], ...arm(80, -6, 10) };
    const wide = { root: [0, 0.79, 0], fL: [0.33, 0.075, 0], kL: [0.5, 0, 1], ...arm(80, 80, 10) };
    const up = { root: [0, 0.9, 0], fL: [0.18, 0.13, 0.01], pitch: 25, ...arm(80, 30, 10) };
    return { keys: loop([cr, up, wide, up]), period: 1.4, cam: { az: 20, el: 10 } };
  },
  // squat jacks: jump out into a wide squat, jump back in
  squat() {
    const A = { root: [0, 0.8, 0], fL: [0.1, 0.075, 0], kL: [0.15, 0, 1], ...arm(60, 10, 80) };
    const B = { root: [0, 0.55, -0.08], rot: [24, 0, 0], neck: [-12, 0, 0], fL: [0.33, 0.075, 0], kL: [0.6, 0, 1], aux: [0, 18], ...arm(70, 10, 80) };
    const up = { root: [0, 0.88, 0], fL: [0.2, 0.15, 0], pitch: 25, ...arm(60, 10, 80) };
    return { keys: loop([A, up, B, up]), period: 1.4, cam: { az: 25, el: 10 } };
  },
  split() { return JUMP_V.split(); },
  plank() { return PLANK_VARIANTS.jack(); },
};
const MC_V = {
  // bear crawl in place: on hands and toes, knees hovering; the opposite hand and foot step together
  bear() {
    const base = { root: [0, 0.52, -0.02], rot: [84, 0, 0], neck: [-18, 0, 0], kL: [0.1, -0.6, 1], pitch: 20, ground: 0 };
    const toP = (F) => poleP([F[0], F[1] - base.root[1], F[2] - base.root[2]], 84);
    const P = (s) => ({ ...base, kL: poleP([0.1, 0, 1], 84), hL: [0.19, 0.05 + 0.06 * Math.max(0, s), 0.5 + 0.08 * s], hR: [-0.19, 0.05 + 0.06 * Math.max(0, -s), 0.5 - 0.08 * s], fL: toP([0.12, 0.12 + 0.06 * Math.max(0, -s), -0.38 - 0.08 * s]), fR: toP([-0.12, 0.12 + 0.06 * Math.max(0, s), -0.38 + 0.08 * s]), eL: [0.4, 0.2, -1], eR: [-0.4, 0.2, -1] });
    return { keys: loop([P(1), P(0), P(-1), P(0)]), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, period: 1.6, cam: { az: 70 }, props: QUAD_MAT };
  },
  // cross-body: each knee drives across toward the opposite elbow
  cross() { return remap(PATTERNS.mountain_climber(), (P) => ({ ...P, fL: P.fL[2] > -0.3 ? [-0.05, 0.16, -0.06] : P.fL, fR: P.fR[2] > -0.3 ? [0.05, 0.16, -0.06] : P.fR, spine: [0, P.fL[2] > -0.3 ? -10 : 10, 0] })); },
  // spider: each foot steps up outside its hand, the knee opening out
  spider() { return remap(PATTERNS.mountain_climber(), (P) => ({ ...P, fL: P.fL[2] > -0.3 ? [0.33, 0.12, 0.2] : P.fL, fR: P.fR[2] > -0.3 ? [-0.33, 0.12, 0.2] : P.fR, kL: P.fL[2] > -0.3 ? [1, 0.6, 0.2] : P.kL, kR: P.fR[2] > -0.3 ? [-1, 0.6, 0.2] : P.kR })); },
};
const BURPEE_V = {
  // with a push-up at the bottom
  push_up() { const r = PATTERNS.burpee({}), low = { ...r.keys[4].p, ...plankAt(9), hL: r.keys[4].p.hL, eL: [0.7, -0.3, -0.7] }; return remap(r, (P, i) => (i === 5 ? low : P)); },
  // squat thrust: no jump at the top, just stand
  no_jump() { const r = PATTERNS.burpee({}), stand = r.keys[0].p; return remap(r, (P, i) => (i === 9 ? { ...stand, root: [0, 0.84, 0] } : P)); },
};

// ---------- neck ----------
const NECK_V = {
  // the head tips ear to shoulder, one side then the other
  side(params) { const N = { ...(params.position === 'seated' ? SEAT : STAND), ...DOWN }; return { ...alternate(N, { ...N, neck: [0, 0, 32] }, { ...N, neck: [0, 0, -32] }, { hold: 0.08, period: 4.4 }), props: params.position === 'seated' ? [SEAT_PROP] : [], cam: { az: 0, el: 6 } }; },
  // the head turns to look over one shoulder, then the other
  turn(params) { const N = { ...(params.position === 'seated' ? SEAT : STAND), ...DOWN }; return { ...alternate(N, { ...N, neck: [0, 55, 0] }, { ...N, neck: [0, -55, 0] }, { hold: 0.08, period: 4.4 }), props: params.position === 'seated' ? [SEAT_PROP] : [], cam: { az: 10, el: 10 } }; },
  // on the back, the head lifts the chin toward the chest
  lying_flex() { const A = { ...LIE, ...LIE_ARMS, neck: [0, 0, 0] }; return { keys: rep(A, { ...A, neck: [42, 0, 0] }, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 80 }, props: [MAT] }; },
  // face down, the head lifts to look forward
  prone_ext() {
    const A = { root: [0, 0.14, 0], rot: [90, 0, 0], neck: [6, 0, 0], ...arm(10, 14, 8), fL: [0.12, 0.08, -0.75], kL: [0, 0, -1], ground: 0, pitch: 90 };
    return { keys: rep(A, { ...A, neck: [-38, 0, 0] }, { ecc: 'BA' }), cam: { az: 80 }, props: [['mat', { z0: -0.85, z1: 0.9 }]] };
  },
  // on the side, the head lifts sideways off the floor
  side_lying() { const A = { ...SIDE, hL: [0.3, -0.05, 0.25], eL: [1, 0, 0.3], neck: [0, 0, 0] }; return { keys: rep(A, { ...A, neck: [0, 0, -34] }, { ecc: 'BA' }), frames: SIDE_FR, cam: { az: 0, el: 20 }, props: SIDE_MAT }; },
};

// ---------- pullovers ----------
const PULLOVER_V = {
  // bent-arm: elbows held at about 90 degrees, the bar travels from over the chest to behind the head
  bent_arm(params) {
    const k = kind(params.equipment), f = (s) => ({ ...LIE_BENCH, ...arm(lerp(70, 158, s), 6, 82, [0, 1, 0]) });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 70, el: 16 }, props: [FLAT_BENCH], ...hold(HEAVY(k) ? (k === 'ez' ? 'ez' : 'barbell') : SIDES(k) ? k : 'dumbbell', SIDES(k) ? { both: true } : {}) };
  },
  // on the floor: the arms stop when the weight touches down behind the head
  floor(params) {
    const k = kind(params.equipment), base = { ...LIE, fL: [0.13, 0.075, 0.42], kL: [0.1, 0, 1] }, f = (s) => ({ ...base, ...arm(lerp(92, 168, s), -14, 16, [0, 1, 0]) });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 70, el: 16 }, props: [MAT], ...hold(k === 'none' || k === 'machine' ? 'dumbbell' : k, { both: true }) };
  },
  // shoulders on a stability ball, hips held level
  ball(params) {
    const k = kind(params.equipment), base = { root: [0, 0.55, 0.05], rot: [-90, 0, 0], neck: [14, 0, 0], fL: [0.15, 0.075, 0.5], kL: [0.2, 0, 1] }, f = (s) => ({ ...base, ...arm(lerp(92, 150, s), -16, 18, [0, 1, 0]) });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 70, el: 16 }, props: [['ball', { c: [0, 0.22, -0.42], r: 0.22 }]], ...hold(k === 'none' || k === 'machine' ? 'dumbbell' : k, { both: true }) };
  },
  // pullover machine: sat tall, the elbows on pads swing down from overhead to the sides
  machine(params) { return upper({ ...params, position: 'seated' }, (s) => arm(lerp(158, 12, s), 10, 80, [0, 1, 0]), { kind: 'machine', hold: { axis: 'x', pivot: [0.3, 1.6, -0.4] }, cam: { az: 70 } }); },
};

// ---------- split squats ----------
const SPLIT_V = {
  // front foot raised on a step
  front_elevated(params) { const r = PATTERNS.split_squat({ ...params, variant: undefined }); return { ...remap(r, (P) => ({ ...P, fL: [0.12, 0.275, 0.32] })), props: [...(r.props || []), ['box', { h: 0.2, z: 0.34, w: 0.4, d: 0.36 }]] }; },
};

// ---------- more stretches and yoga poses (STRETCH_KINDS) ----------
Object.assign(STRETCH_KINDS, {
  // child's pose (and puppy): hips back on the heels, chest to the floor, arms long
  child() { const A = { root: [0, 0.2, -0.42], rot: [84, 0, 0], neck: [10, 0, 0], fL: [0.11, 0.08, -0.49], ground: 0, pitch: 90, kL: [0.2, 0.8, 0.7], hL: [0.2, 0.05, 0.52], eL: [0.4, -0.2, -0.8] }; return { ...ease({ ...A, root: [0, 0.27, -0.33], rot: [74, 0, 0] }, { ...A, root: [0, 0.19, -0.43] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 55, el: 22 }, props: FLOOR_MAT }; },
  // standing forward fold: legs long, the chest hangs over them, hands toward the floor
  forward_fold() { const f = (s) => { const P = { ...STAND, root: [0, 0.8, -0.12 * s], rot: [lerp(8, 74, s), 0, 0], spine: [34 * s, 0, 0], neck: [10 * s, 0, 0], fL: [0.11, 0.075, 0], kL: [0.12, 0, 1], eL: [0.3, 0, -1] }; P.hL = hangW(P, 0.2, 0.02); return P; }; return { keys: arc(f, { holdA: 0.2, holdB: 0.3 }), frames: { hL: 'w', hR: 'w' }, period: 5, cam: { az: 85 } }; },
  // triangle / side angle: legs wide, the trunk tips sideways over the front leg, one arm down, one up
  triangle() { const A = { root: [0.02, 0.72, 0], rot: [0, 0, -38], neck: [0, 0, 0], fL: [0.38, 0.075, 0], fR: [-0.36, 0.075, 0], kL: [0.3, 0, 1], ...arm(4, 95, 4, [0, 1, 0]), hR: mir(arm(4, 95, 4).hL), eR: mir(arm(4, 95, 4).eL) }; return { ...ease(A, { ...A, rot: [0, 0, -44] }), cam: { az: 0, el: 10 } }; },
  // pigeon: the front shin across the mat, the back leg long behind, chest tall then folding
  pigeon() { const A = { root: [0, 0.15, 0], rot: [30, 0, 0], neck: [-10, 0, 0], fL: [-0.2, 0.08, 0.24], kL: [1, 0, 0.6], fR: [-0.1, 0.06, -0.66], kR: [0, -1, 0], ground: [0, 0], pitch: [0, 90], hL: [0.22, 0.08, 0.45], eL: [0.4, -0.2, -0.8] }; return { ...ease(A, { ...A, rot: [40, 0, 0], hL: [0.22, 0.05, 0.5] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 60, el: 20 }, props: FLOOR_MAT }; },
  // tree: on one leg, the other sole against the inner thigh, palms together overhead
  tree() { const A = { ...STAND, fL: [0.06, 0.075, 0], fR: [0.0, 0.5, 0.03], kR: [-1, 0, 0.4], ground: [1, 0], pitch: [0, 0], hL: [0.05, 0.7, 0.06], eL: [1, 0, 0] }; return { ...ease(A, { ...A, root: [0, 0.84, 0] }), frames: { fR: 'w' }, cam: { az: 15, el: 8 } }; },
  // backbend (camel, wheel, bow, fish): kneeling tall, the chest opens up and back, hands to the heels
  backbend() { const A = { ...KNEEL, root: [0, 0.48, 0.06], rot: [-14, 0, 0], spine: [-30, 0, 0], neck: [-34, 0, 0], hL: [0.14, -0.28, -0.12], eL: [0.6, 0, -1] }; return { ...ease(A, { ...A, spine: [-36, 0, 0] }), cam: { az: 80 }, props: FLOOR_MAT }; },
  // lying at rest (corpse, crocodile, legs up the wall): flat, still, breathing
  rest() { const A = { ...LIE, fL: [0.15, 0.075, 0.75], kL: [0.2, 1, 0.1], ground: 0, pitch: -60, hL: [0.34, 0.05, -0.05], eL: [1, 0, 0], neck: [6, 0, 0] }; return { ...ease(A, { ...A, root: [0, 0.145, 0] }, 6), frames: { hL: 'w', hR: 'w' }, cam: { az: 60, el: 30 }, props: FLOOR_MAT }; },
  // shoulder stand / plow: on the upper back, the hips over the shoulders, the hands holding the back
  shoulder_stand() { const A = { root: [0, 0.72, -0.25], rot: [-176, 0, 0], neck: [60, 0, 0], ...legBoth(leg(10, 4), leg(10, 4)), ground: 0, pitch: -10, hL: [0.15, -0.05, -0.12], eL: [1, 0.3, 0] }; return { ...ease(A, { ...A, ...legBoth(leg(24, 4), leg(24, 4)) }), frames: { fL: 'p', fR: 'p' }, cam: { az: 85, el: 10 }, props: FLOOR_MAT }; },
  // happy baby: on the back, knees wide toward the armpits, hands holding the soles
  happy_baby() { const l = leg(120, 95, 30), A = { ...LIE, ...legBoth(l, l), ground: 0, pitch: -100, ...arm(70, 30, 10) }; return { ...ease(A, { ...A, root: [0, 0.145, 0] }), frames: { fL: 'p', fR: 'p' }, cam: { az: 40, el: 30 }, props: FLOOR_MAT }; },
  // hero / thunderbolt: kneeling, sat back on the heels, hands on the thighs
  kneel_sit() { const A = { root: [0, 0.27, -0.12], rot: [0, 0, 0], fL: [0.11, 0.08, -0.36], ground: 0, pitch: 90, kL: [0.12, 0.6, 1], hL: [0.17, 0.05, 0.22], eL: [1, -0.4, -0.4] }; return { ...ease(A, { ...A, root: [0, 0.275, -0.12] }), frames: { hL: 'p', hR: 'p' }, cam: { az: 70, el: 14 }, props: FLOOR_MAT }; },
  // wide-legged seated fold
  wide_fold() { const f = (s) => { const p = lerp(-6, 34, s); return { ...SITF, root: [0, 0.165, -0.05], rot: [p, 0, 0], spine: [lerp(4, 18, s), 0, 0], ...legBoth(leg(84 + p, 4, 34), leg(84 + p, 4, 34)), ...arm(lerp(70, 120, s), 22, 8) }; }; return { keys: arc(f, { holdA: 0.2, holdB: 0.3 }), frames: { fL: 'p', fR: 'p' }, period: 5, cam: { az: 30, el: 22 }, props: FLOOR_MAT }; },
});

// a loaded walk in place: the feet step under the body, the arms hold `a`
function carryWalk(params, a, h, { lean = 0, hy = 0.82, rev = false, stride = 1, back = 0, period = 1.15 } = {}) {
  const foot = [[0.15, 0.075, 1, -12], [0.06, 0.075, 1, 0], [-0.04, 0.075, 1, 0], [-0.13, 0.09, 1, 20], [-0.14, 0.16, 0.3, 15], [-0.02, 0.19, 0.2, 0], [0.11, 0.14, 0.5, -10], [0.16, 0.09, 1, -15]];
  const poses = [];
  for (let i = 0; i < 8; i++) {
    const j = rev ? (8 - i) % 8 : i, L = foot[j], R = foot[(j + 4) % 8];
    poses.push({ root: [0, hy + 0.008 * Math.cos((i / 4) * Math.PI * 2), 0], rot: [lean, 0, 0], neck: [-lean * 0.6, 0, 0], fL: [0.11, L[1], L[0] * stride + back], fR: [-0.11, R[1], R[0] * stride + back],
      ground: [L[2], R[2]], pitch: [L[3], R[3]], ...a, spine: [0, 0, 1.5 * Math.sin((i / 8) * Math.PI * 2)] });
  }
  return { keys: loop(poses), period, cam: { az: 60 }, ...h };
}
const CLEAN_V = {
  hang(params) { return olympic(params, 'clean', { hang: true }); },
  full(params) { return olympic(params, 'clean', { deep: true }); },
  muscle(params) { return olympic(params, 'clean', { muscle: true }); },
  // a clean pull or high pull: the floor pull and the jump to elbows high, no catch
  pull(params) { return olympic(params, 'clean', { pull: true }); },
};
const SNATCH_V = {
  hang(params) { return olympic(params, 'snatch', { hang: true }); },
  power(params) { return olympic(params, 'snatch', { power: true }); },
  muscle(params) { return olympic(params, 'snatch', { muscle: true }); },
  pull(params) { return olympic(params, 'snatch', { pull: true }); },
};

// The camera's starting side per movement, degrees round from the front (90 is the figure's left side):
// side on where the story is the hip and the bar path (squats, hinges, rows), face on where the arms open
// out to the sides (raises, flyes). It wins over a pattern's own cam.az; anything not listed keeps that.
export const VIEW = {
  squat: 75, deadlift: 78, romanian_deadlift: 80, good_morning: 80, bent_over_row: 80, seated_row: 82,
  lateral_raise: 12, rear_delt_fly: 12, chest_fly: 15, upright_row: 18, front_raise: 40,
  overhead_press: 30, biceps_curl: 40, triceps_extension: 50, triceps_kickback: 75, russian_twist: 30,
};

export const PATTERNS = {
  // Handstand against a wall: hands on the floor, heels resting on the wall behind; the press variant lowers
  // the head toward the floor and pushes back up, the hold breathes.
  handstand(params) {
    const legs = leg(4, 3), up = { root: [0, 0.99, 0.04], rot: [172, 0, 0], neck: [18, 0, 0], hL: [0.25, 0.05, -0.02], eL: [1, 0.2, 0], ...legs, ground: 0, pitch: -10 };
    const down = { ...up, root: [0, 0.92, 0.06] };
    const keys = params.variant === 'press' ? rep(up, down, { ecc: 'AB' }) : rep(up, { ...up, root: [0, 0.98, 0.04] }, { holdA: 0.25, holdB: 0.25 });
    return { keys, frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, period: params.variant === 'press' ? 3.2 : 4.5, props: [['wall', { z: 0.42 }], ['mat', { z0: -0.4, z1: 0.35 }]], cam: { az: 115, el: 10 } };
  },

  // ======================= legs =======================
  squat(params) {
    if (params.variant === 'pistol') return pistol();
    if (SQUAT_VARIANTS[params.variant]) return SQUAT_VARIANTS[params.variant](params);
    const k = kind(params.equipment);
    if (k === 'machine' && (!params.machine || params.machine === 'hack')) return hackSquat(); // pendulum / belt squats are stood
    const bar = HEAVY(k), goblet = k === 'kettlebell' || k === 'plate' || k === 'medball' || k === 'cable' || k === 'band';
    // the load stays over the feet: hips travel back as the torso leans in
    // knees travel forward over the toes (shins about 30 degrees), toes turned out, thighs to parallel
    const p0 = bar ? 5 : 2, p1 = bar ? 35 : 30, bz = bar ? -0.13 : 0, z0 = bar ? -0.085 : 0.018, fwd = k === 'smith' ? 0 : 0.03, out = k === 'dumbbell' ? 8 : 18;
    const f = (s) => {
      const p = lerp(p0, p1, s);
      const P = { root: [0, lerp(0.835, 0.4, s), z0 + fwd * s - 0.52 * sin(p) - bz * cos(p)], rot: [p, 0, 0], neck: [-p * 0.6, 0, 0], aux: [0, out],
        fL: [k === 'dumbbell' ? 0.13 : 0.17, 0.075, -0.02], kL: [sin(out), 0, cos(out)] }; // knees track over the toes
      if (bar) Object.assign(P, ON_BACK);
      else if (k === 'dumbbell') { P.hL = hangW(P, lerp(0.3, 0.37, s)); P.eL = [0.3, 0, -1]; }
      else if (goblet) { P.hL = [0.07, 0.13, 0.2]; P.eL = [0.5, -1, 0]; }
      else Object.assign(P, arm(lerp(8, 85, s), 6, 10));
      return P;
    };
    const h = bar ? hold(k === 'smith' ? 'smith' : 'barbell') : k === 'dumbbell' ? hold('dumbbell', { axis: 'z' }) : k === 'cable' || k === 'band' ? hold(k, { anchor: [0, 0.1, 0.75], attach: 'rope' }) : goblet ? hold(k, { both: true }) : hold('none');
    if (k === 'smith') h.hprops.push(['smith', { z: z0 }]);
    return { keys: arc(f, { ecc: 'AB' }), frames: k === 'dumbbell' ? { hL: 'w', hR: 'w' } : undefined, ...h };
  },

  lunge(params) {
    if (LUNGE_VARIANTS[params.variant]) return LUNGE_VARIANTS[params.variant](params);
    if (params.arms) { const { arms, h } = lungeLoad(params), { A, Mid, B } = lungeStep(arms); return { keys: [{ t: 0, p: A }, { t: 0.08, p: A }, { t: 0.28, stop: false, p: Mid }, { t: 0.5, p: B }, { t: 0.58, p: B }, { t: 0.8, stop: false, p: Mid }], period: 3.6, cam: { az: 55 }, ...h }; }
    const k = kind(params.equipment), bar = HEAVY(k);
    const arms = bar ? ON_BACK : SIDES(k) ? arm(2, 9, 8) : DOWN;
    const A = { ...STAND, ...arms };
    const Mid = { root: [0, 0.8, 0.12], fL: [0.12, 0.22, 0.32], fR: [-0.11, 0.09, 0.0], pitch: [0, 10], ground: [0.4, 1], ...arms };
    const B = { root: [0, 0.5, 0.2], rot: [10, 0, 0], fL: [0.12, 0.075, 0.55], fR: [-0.12, 0.145, -0.24], pitch: [0, 78], kL: [0.12, 0, 1], ...arms };
    return { keys: [{ t: 0, p: A }, { t: 0.08, p: A }, { t: 0.28, stop: false, p: Mid }, { t: 0.5, p: B }, { t: 0.58, p: B }, { t: 0.8, stop: false, p: Mid }], period: 3.6, cam: { az: 55 }, ...hold(bar ? 'barbell' : SIDES(k) ? k : 'none', { axis: 'z' }) };
  },

  split_squat(params) {
    if (params.variant === 'bulgarian') return bulgarian(params);
    const k = kind(params.equipment), bar = HEAVY(k);
    const arms = bar ? ON_BACK : SIDES(k) ? arm(2, 9, 8) : DOWN;
    const feet = { fL: [0.12, 0.075, 0.3], fR: [-0.12, 0.145, -0.3], pitch: [0, 78] };
    const A = { root: [0, 0.76, 0], ...feet, ...arms };
    const B = { root: [0, 0.5, 0], rot: [4, 0, 0], ...feet, ...arms };
    return { keys: rep(A, B, { ecc: 'AB' }), cam: { az: 60 }, ...hold(bar ? 'barbell' : SIDES(k) ? k : 'none', { axis: 'z' }) };
  },

  step_up(params) {
    const k = kind(params.equipment), bar = HEAVY(k);
    const arms = bar ? ON_BACK : SIDES(k) ? arm(2, 9, 8) : DOWN;
    const A = { root: [0, 0.83, -0.05], fL: [0.11, 0.475, 0.36], fR: [-0.11, 0.075, -0.05], ...arms };
    const Mid = { root: [0, 1.06, 0.18], rot: [10, 0, 0], fL: [0.11, 0.475, 0.36], fR: [-0.11, 0.52, 0.12], pitch: [0, 25], ground: [1, 0.3], ...arms };
    const B = { root: [0, 1.21, 0.31], fL: [0.11, 0.475, 0.36], fR: [-0.11, 0.475, 0.31], ...arms };
    return { keys: [{ t: 0, p: A }, { t: 0.1, p: A }, { t: 0.3, stop: false, p: Mid }, { t: 0.46, p: B }, { t: 0.56, p: B }, { t: 0.78, stop: false, p: Mid }],
      props: [['box', { h: 0.4, z: 0.42, w: 0.55, d: 0.42 }]], period: 3.6, cam: { az: 55 }, ...hold(bar ? (k === 'smith' ? 'smith' : 'barbell') : SIDES(k) ? k : 'none', { axis: 'z' }) };
  },

  // Bar starts on the floor over the feet; the legs straighten first, then the hips come through.
  deadlift(params) {
    if (params.position === 'lying') return superman(); // catalogue: supermans and floor back extensions
    const { f, h } = deadliftPath(params);
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 55 }, ...h };
  },

  // Olympic lifts. The pull is the deadlift's (bar over the feet, legs then hips), then the jump: up on the toes
  // with a shrug, the elbows whip round and the lifter drops under the bar to catch it, in a front rack on the
  // shoulders (clean) or locked out overhead with a wide grip (snatch), and stands up. The bar goes back down
  // to the floor between reps. Hands in the world frame for the pull, placed off the chest for the catch.
  clean(params) { return olympic(params, 'clean'); },
  snatch(params) {
    if (SIDES(kind(params.equipment)) || params.unilateral) return kbSnatch(params);
    return olympic(params, 'snatch');
  },

  // Front squat into a press: the bar rides the front rack down and up, and the drive out of the bottom carries
  // straight on into pressing it overhead; it comes back to the shoulders before the next squat.
  thruster(params) {
    const k = kind(params.equipment), db = SIDES(k);
    const rack = (P) => ({ ...P, hL: chestPt(P, db ? [0.24, 0.27, 0.12] : [0.22, 0.26, 0.19]), eL: db ? [0.6, -0.6, 0.6] : [0.25, -0.45, 1] });
    const sq = (s) => { const p = lerp(4, 28, s); return { root: [0, lerp(0.835, 0.42, s), 0.02 - 0.5 * sin(p) + 0.04 * s], rot: [p, 0, 0], neck: [-p * 0.6, 0, 0], aux: [0, 16], fL: [0.16, 0.075, -0.02], kL: [sin(16), 0, cos(16)] }; };
    const top = { ...sq(0), aux: [0.04, 16], hL: chestPt(sq(0), [db ? 0.27 : 0.24, 0.76, 0.03]), eL: db ? [1, -0.8, 0.1] : [0.4, -1, 0.6] };
    const keys = [
      { t: 0, p: rack(sq(0)) }, { t: 0.12, p: rack(sq(0)) }, { t: 0.32, p: rack(sq(1)) }, { t: 0.4, p: rack(sq(1)) },
      { t: 0.52, stop: false, p: rack(sq(0.25)) }, { t: 0.62, p: top }, { t: 0.76, p: top }, { t: 0.9, stop: false, p: { ...rack(sq(0)), hL: chestPt(sq(0), [0.23, 0.5, 0.17]) } },
    ];
    return { keys, frames: { hL: 'w', hR: 'w' }, period: 3.4, cam: { az: 70 }, ...(db ? hold(k, { axis: 'z' }) : hold(k === 'kettlebell' ? 'kettlebell' : k === 'smith' ? 'smith' : 'barbell')) };
  },

  // Rotator cuff: elbow tucked at the side and bent square, the forearm swings out (external) or across the
  // belly (internal) about the upper arm, against a cable or band anchored at the side, or a light dumbbell.
  shoulder_rotation(params) {
    const k = kind(params.equipment), inward = params.variant === 'internal';
    const f = (s) => {
      const a = inward ? lerp(25, -62, s) : lerp(-10, 75, s);
      return { hL: [0.23 + 0.26 * sin(a), -0.02, 0.06 + 0.26 * cos(a)], eL: [0.25, -1, -0.35] };
    };
    const anchor = inward ? [0.75, 1.0, 0.1] : [-0.75, 1.0, 0.1];
    return upper({ ...params, unilateral: true }, f, { ecc: 'BA', cam: { az: 20, el: 18 }, kind: HEAVY(k) || k === 'none' || k === 'machine' ? 'dumbbell' : k, hold: { axis: 'z', anchor, attach: 'handle', uni: true } });
  },

  // Hip hinge with soft knees: the bar slides down the thighs to just below the knee.
  romanian_deadlift(params) {
    const k = kind(params.equipment), db = SIDES(k), uni = params.unilateral;
    const f = (s) => {
      const p = 75 * s, shz = lerp(0.02, 0.22, s), bz = db ? shz : 0.15;
      const P = { root: [0, lerp(0.835, 0.74, s), shz - 0.46 * sin(p)], rot: [p, 0, 0], neck: [-p * 0.45, 0, 0], fL: [0.12, 0.075, 0], kL: [0.2, 0, 1], eL: [0.3, 0, -1] };
      P.hL = hangW(P, db ? 0.3 : 0.27, bz - shz);
      if (uni) { const r = leg(0, 6); P.fR = mir(r.fL); P.kR = mir(r.kL); P.ground = [1, 1 - s]; }
      return P;
    };
    const h = db ? hold(k, { axis: 'z' }) : k === 'none' ? hold('none') : k === 'cable' || k === 'band' ? hold(k, { anchor: [0, 0.05, 0.6] }) : hold(k === 'ez' ? 'ez' : 'barbell');
    return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w', ...(uni ? { fR: 'p' } : {}) }, cam: { az: 55 }, ...h };
  },

  good_morning(params) {
    const k = kind(params.equipment), bar = HEAVY(k);
    const arms = bar ? ON_BACK : { hL: [0.26, 0.5, 0.02], eL: [1, 0, -0.2] };
    const f = (s) => { const p = 60 * s; return { root: [0, lerp(0.835, 0.77, s), -0.2 * s], rot: [p, 0, 0], neck: [-p * 0.4, 0, 0], fL: [0.13, 0.075, 0], kL: [0.2, 0, 1], ...arms }; };
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 55 }, ...(bar ? hold('barbell') : {}) };
  },

  // Upper back on the bench edge, the torso swings about it until hips, shoulders and knees line up.
  hip_thrust(params) {
    const k = kind(params.equipment);
    const by = 0.34; // bench top; the back touches its front edge
    const f = (s) => pin({ rot: [lerp(-36, -90, s), 0, 0], neck: [lerp(20, 28, s), 0, 0], fL: [0.15, 0.075, 0.47], kL: [0.3, 0, 1], hL: [0.3, 0.1, 0.155], eL: [1, -0.3, -0.5] }, [0, 0.12, -0.14], [by + 0.02, -0.28]);
    const h = HEAVY(k) ? hold('barbell') : k === 'dumbbell' || k === 'plate' ? hold(k, { both: true }) : hold('none');
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'p', hR: 'p' }, cam: { az: 70 }, props: [['crossBench', { y: by, z: -0.44 }]], ...h };
  },

  glute_bridge(params) {
    const k = kind(params.equipment);
    const f = (s) => { // shoulder blades stay on the floor, the spine rolls up
      const P = pin({ rot: [lerp(-90, -140, s), 0, 0], spine: [34 * s, 0, 0], neck: [lerp(11, 32, s), 0, 0], fL: [0.13, 0.075, 0.45], kL: [0.1, 0, 1], hL: [0.3, 0.05, -0.04], eL: [1, 0, 0] }, [0, 0.2, -0.14], [0, -0.42]);
      if (params.unilateral) { const r = leg(lerp(60, 35, s), 12); P.fR = mir(r.fL); P.kR = mir(r.kL); P.ground = [1, 0]; }
      return P;
    };
    const bar = HEAVY(k);
    const g = bar ? (s) => ({ ...f(s), hL: [0.3, 0.05, 0.15], eL: [1, -0.3, -0.5] }) : f;
    return { keys: arc(g, { ecc: 'BA' }), frames: { ...(bar ? { hL: 'p', hR: 'p' } : { hL: 'w', hR: 'w' }), ...(params.unilateral ? { fR: 'p' } : {}) }, cam: { az: 70 }, props: [MAT], ...(bar ? hold('barbell') : {}) };
  },

  // 45 degree leg press: the seat is fixed, the footplate rides the rails.
  leg_press() {
    const seat = onBench(0.34, -0.3, 40), d = [0, cos(45), sin(45)], q = [0, -sin(45), cos(45)];
    const hip = [0.14, seat.root[1] - 0.05 * cos(50), seat.root[2] + 0.05 * sin(50)];
    const at = (t) => add(hip, mul(d, t));
    const base = { ...seat, neck: [14, 0, 0], kL: [0.25, 1, 0.09], pitch: -135, hL: [0.33, -0.25, -0.02], eL: [0.3, 0, -1] };
    const R = (t) => add(add([0, hip[1], hip[2]], mul(d, t)), mul(q, 0.33));
    const r0 = R(0.2), r1 = R(1.3);
    const props = [['bench', { y: 0.34, pz: -0.3, back: 40, z1: -0.08, len: 0.8, w: 0.4 }]];
    for (const s of [1, -1]) {
      props.push(['rod', { a: [s * 0.36, r0[1], r0[2]], c: [s * 0.36, r1[1], r1[2]], r: 0.03 }], ['rod', { a: [s * 0.36, 0.03, r1[2]], c: [s * 0.36, r1[1], r1[2]], r: 0.035 }],
        ['rod', { a: [s * 0.36, 0.03, r0[2]], c: [s * 0.36, r0[1], r0[2]], r: 0.035 }], ['slab', { a: [0, 0.03, r0[2] - 0.05], c: [0, 0.03, r1[2] + 0.05], w: 0.08, t: 0.05, k: 'frame', x: s * 0.36 }]);
    }
    props.push(['box', { h: 0.05, w: 0.8, d: 0.08, z: r1[2], k: 'frame' }]);
    return { keys: rep({ ...base, fL: at(0.66) }, { ...base, fL: at(0.36) }, { ecc: 'AB' }), cam: { az: 70, el: 14 }, props, held: [{ name: 'sled', node: 'feet', rot: [-135, 0, 0], off: [0, -0.1, 0] }] };
  },

  leg_extension() {
    const seat = onBench(0.52, -0.1, 78);
    const f = (s) => ({ ...seat, ...leg(102, lerp(88, 8, s)), ground: 0, hL: [0.3, -0.22, 0.1], eL: [0.3, 0, -1] });
    return { keys: arc(f, { ecc: 'BA' }), frames: { fL: 'p', fR: 'p' }, cam: { az: 70 },
      props: [['bench', { y: 0.52, pz: -0.1, back: 78, z1: 0.3, len: 0.62, w: 0.4 }], ['column', { x: -0.4, z: -0.12, h: 1.0 }]],
      held: [{ name: 'pad', node: 'shinL', off: [-0.1, 0.06, 0.1] }], lines: [{ kind: 'lever', from: 'kneeL', fromOff: [0.17, 0, 0], along: 'shinL', len: 0.31 }] };
  },

  leg_curl(params) {
    if (CURL_LEG_VARIANTS[params.variant]) return CURL_LEG_VARIANTS[params.variant](params);
    if (params.position !== 'seated' && kind(params.equipment) !== 'machine') return heelCurl(params); // rings, sliders, ball: on the back, heels drawn in
    if (params.position === 'seated') {
      const seat = onBench(0.52, -0.1, 78);
      const f = (s) => ({ ...seat, ...leg(102, lerp(8, 100, s)), ground: 0, hL: [0.3, -0.22, 0.1], eL: [0.3, 0, -1] });
      return { keys: arc(f, { ecc: 'BA' }), frames: { fL: 'p', fR: 'p' }, cam: { az: 70 },
        props: [['bench', { y: 0.52, pz: -0.1, back: 78, z1: 0.3, len: 0.62, w: 0.4 }], ['column', { x: -0.4, z: -0.12, h: 1.0 }]],
        held: [{ name: 'pad', node: 'shinL', off: [-0.1, 0.06, -0.1] }], lines: [{ kind: 'lever', from: 'kneeL', fromOff: [0.17, 0, 0], along: 'shinL', len: 0.31 }] };
    }
    const y = 0.5; // prone on a bench, knees just past its end
    const base = { root: [0, y + 0.13, 0], rot: [90, 0, 0], neck: [-22, 0, 0], hL: [0.22, y - 0.06, 0.5], eL: [1, 0, -0.3] };
    const f = (s) => ({ ...base, ...leg(0, lerp(6, 105, s)), ground: 0 });
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 75 },
      props: [['bench', { y, pz: 0.3, back: 0, z1: 0.6, len: 0.64 }]], held: [{ name: 'pad', node: 'shinL', off: [-0.1, 0.06, -0.1] }] };
  },

  calf_raise(params) {
    const k = kind(params.equipment);
    if (params.position === 'seated') {
      const A = { ...SEAT, hL: [0.16, -0.13, 0.3], eL: [0.4, -0.3, -1] };
      const B = { ...A, fL: [0.13, 0.18, 0.43], pitch: 52 };
      return { keys: rep(A, B, { ecc: 'BA' }), props: [SEAT_PROP], cam: { az: 90, el: 6 } };
    }
    const bar = HEAVY(k) || k === 'machine';
    const arms = bar ? ON_BACK : SIDES(k) ? arm(2, 9, 8) : DOWN;
    const A = { ...STAND, ...arms };
    const B = { ...A, root: [0, 0.94, 0.03], fL: [0.11, 0.18, 0.06], pitch: 52 }; // up on the balls of the feet, side-on camera shows the heel rise
    const h = bar ? hold(k === 'smith' ? 'smith' : 'barbell') : hold(k, { axis: 'z' });
    if (k === 'smith') h.hprops.push(['smith', { z: -0.11 }]);
    return { keys: rep(A, B, { ecc: 'BA' }), cam: { az: 90, el: 6 }, ...h };
  },

  // ======================= chest / push =======================
  bench_press(params) {
    const k = kind(params.equipment), db = SIDES(k);
    if (k === 'none' && params.position !== 'seated' && params.position !== 'standing') return PATTERNS.push_up(params); // bodyweight presses are push-ups, not a bar on a bench
    if (params.position === 'seated' && (k === 'machine' || k === 'none')) return chestPress(params);
    if (params.position === 'seated' || params.position === 'standing') { // chest press machine / standing cable press
      const A = { hL: [0.3, 0.17, 0.16], eL: [1, -0.5, -0.6] }, B = { hL: [0.24, 0.2, 0.5], eL: [1, -0.5, -0.6] };
      return upper(params, (s) => mix(A, B, s), { ecc: 'AB', hold: { anchor: [0.55, 1.25, -0.6], attach: 'handle', uni: params.unilateral }, cam: { az: 55 },
        props: k === 'machine' ? [['column', { z: -0.55, h: 1.5 }]] : [] });
    }
    let base = LIE_BENCH, bench = FLAT_BENCH, a = 0, hooks = [];
    if (params.incline === 'incline') { a = 38; base = { ...onBench(0.4, 0, a), fL: [0.22, 0.075, 0.46], kL: [0.4, 0, 1] }; bench = ['bench', { y: 0.4, pz: 0, back: a, z1: 0.24, len: 0.9 }]; }
    if (params.incline === 'decline') { a = -14; base = { ...onBench(0.62, 0.05, a), fL: [0.16, 0.3, 0.55], kL: [0.2, 0, 1], ground: 0 }; bench = ['bench', { y: 0.62, pz: 0.05, back: a, z1: 0.3, len: 0.9 }]; hooks = legHooks(0.55, 0.3); }
    // press straight up against gravity whatever the bench angle
    const up = [0, cos(a - 90), -sin(a - 90)];
    const top = add(db ? [0.22, 0.24, 0] : [0.29, 0.24, 0], mul(up, 0.5));
    const A = { ...base, hL: top, eL: [1, -0.6, -0.5] };
    const B = { ...base, hL: db ? add([0.35, 0.16, 0], mul(up, 0.1)) : add([0.31, 0.13, 0], mul(up, 0.17)), eL: [1, -0.6, -0.5] };
    let h;
    if (db) h = hold(k, { axis: grip(params), uni: params.unilateral });
    else if (k === 'band') h = hold(k, { attach: 'handle', from: (n) => [n === 'handL' ? 0.16 : -0.16, bench[1].y - 0.07, -0.42] }); // the band passes under the bench
    else if (k === 'cable') h = hold(k, { anchor: [0.65, 0.1, -0.2], attach: 'handle' });
    else if (k === 'smith') { h = hold('smith'); h.hprops.push(['smith', { z: chestW(A, top)[2] }]); }
    else if (k === 'medball' || k === 'plate') h = hold(k, { both: true });
    else { h = hold(k === 'ez' ? 'ez' : 'barbell'); if (!a) h.hprops.push(['rack', { z: -0.64, h: 1.02 }]); }
    if (params.unilateral) B.hR = mir(A.hL);
    return { keys: rep(A, B, { ecc: 'AB' }), cam: { az: 62, el: 18 }, props: [bench, ...hooks], ...h };
  },

  chest_fly(params) {
    if (FLY_VARIANTS[params.variant]) return FLY_VARIANTS[params.variant](params);
    const k = kind(params.equipment), IN = [-1, 0, 0.3];
    if (params.position === 'seated') { // pec deck: each arm hangs from a hub over the shoulder and swings in front
      const r = upper(params, (s) => arm(90, lerp(82, 8, s), 20, IN), { ecc: 'BA', kind: 'machine' }), sh = chestW(SEAT, SH), top = sh[1] + 0.55, hz = sh[2] - 0.02;
      for (const [n, sx] of [['handL', 1], ['handR', -1]]) r.lines.push({ kind: 'lever', from: [sx * 0.27, top, hz], to: n, toOff: [0, 0.55, 0] }, { kind: 'lever', from: n, fromOff: [0, 0.55, 0], to: n, toOff: [0, 0.05, 0] });
      r.props.push(['rod', { a: [0, 0.03, hz - 0.3], c: [0, top + 0.05, hz - 0.3], r: 0.045 }], ['rod', { a: [0, top + 0.05, hz - 0.3], c: [0, top, hz], r: 0.035 }], ['rod', { a: [-0.3, top, hz], c: [0.3, top, hz], r: 0.035 }],
        ['stackTower', { x: -0.16, z: hz - 0.44, h: 1.3 }]); // stack right behind the centre post
      r.stacks = [{ pulley: chestW(SEAT, arm(90, 82, 20, IN).hL), at: [-0.16, hz - 0.44 + STACK_OFF], top: 1.3, to: 'handL' }];
      return r;
    }
    if (params.variant === 'low' && (k === 'cable' || k === 'band')) // low fly: from low and wide up to meet in front of the upper chest
      return upper(params, (s) => arm(lerp(18, 80, s), lerp(62, 8, s), 22, IN), { ecc: 'BA', base: { fL: [0.14, 0.075, 0] }, lower: { pose: STAND, props: [] },
        hold: { anchor: [0.85, 0.15, -0.15], attach: 'handle', axis: 'z' } });
    if (params.position === 'standing' || k === 'cable') // cable crossover, high to low
      return upper(params, (s) => arm(lerp(20, 55, s), lerp(84, 10, s), 22, IN), { ecc: 'BA', base: { rot: [10, 0, 0], fL: [0.14, 0.075, 0] }, lower: { pose: STAND, props: [] },
        hold: { anchor: [0.85, 1.9, -0.15], attach: 'handle', axis: 'z' } });
    let base = LIE_BENCH, bench = FLAT_BENCH;
    if (params.incline === 'incline') { base = { ...onBench(0.4, 0, 38), fL: [0.22, 0.075, 0.46], kL: [0.4, 0, 1] }; bench = ['bench', { y: 0.4, pz: 0, back: 38, z1: 0.24, len: 0.9 }]; }
    const f = (s) => ({ ...base, ...arm(90, lerp(8, 80, s), 20, IN) });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 62, el: 18 }, props: [bench], ...hold(k === 'none' || k === 'machine' ? 'dumbbell' : k, { axis: 'z' }) };
  },

  // Rigid plank about the toes; hands stay under the shoulders.
  push_up(params) {
    if (PUSH_VARIANTS[params.variant]) return PUSH_VARIANTS[params.variant](params);
    const h = params.incline === 'incline' ? 0.42 : 0, z0 = -0.63;
    const al = (sy) => Math.asin((sy - 0.1) / 1.23) / D;
    const a0 = al(h + 0.55), a1 = al(h + 0.24);
    const hz = z0 + 1.23 * cos(a0) + 0.02;
    const f = (s) => ({ ...plankAt(lerp(a0, a1, s), z0), hL: [0.25, h + 0.05, hz], eL: [0.7, -0.3, -0.7] });
    const props = h ? [['box', { h, w: 0.9, d: 0.3, z: hz }]] : kind(params.equipment) === 'ball' ? [] : [['mat', { z0: -0.85, z1: 0.8 }]];
    return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props };
  },

  dip(params) {
    if (params.position === 'seated' || kind(params.equipment) === 'none' && params.position !== 'hanging' && params.position !== 'standing') {
      // bench dip: hands on the bench edge behind, heels on the floor
      const A = { root: [0, 0.46, 0.13], fL: [0.12, 0.075, 0.68], kL: [0.1, 0, 1], hL: [0.21, 0.45, -0.1], eL: [0.1, -0.2, -1], neck: [-5, 0, 0] };
      const B = { ...A, root: [0, 0.25, 0.15] };
      return { keys: rep(A, B, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, props: [['crossBench', { y: 0.42, z: -0.2, d: 0.3 }]], cam: { az: 70 } };
    }
    const legs = leg(-5, 85);
    const A = { root: [0, 1.17, -0.02], rot: [8, 0, 0], hL: [0.27, 1.16, 0.02], ...legs, ground: 0, pitch: 20, eL: [0.1, -0.2, -1] };
    const B = { ...A, root: [0, 0.87, 0.0], rot: [22, 0, 0] };
    const r = { keys: rep(A, B, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 60 } };
    if (kind(params.equipment) === 'suspension') // ring dips: rings on straps from an overhead bar
      return { ...r, props: [['pullupBar', { y: 2.5, z: 0.02 }]], held: ['handL', 'handR'].map((node, i) => ({ name: 'ring', node, axis: 'z', grav: true, aim: [i ? -0.27 : 0.27, 2.5, 0.02] })),
        lines: [{ kind: 'strap', from: [0.27, 2.5, 0.02], to: 'handL' }, { kind: 'strap', from: [-0.27, 2.5, 0.02], to: 'handR' }] };
    return { ...r, props: [['dipBars', { y: 1.12 }]] };
  },

  // ======================= shoulders =======================
  overhead_press(params) {
    if (OHP_VARIANTS[params.variant]) return OHP_VARIANTS[params.variant](params);
    const k = kind(params.equipment), db = SIDES(k);
    if (params.position === 'seated' && k === 'machine') return shoulderPress(params);
    if (!db) params = { ...params, unilateral: false }; // a bar is pressed with both hands
    const A = db ? { hL: [0.33, 0.3, 0.06], eL: [1, -0.8, 0.1] } : { hL: [0.24, 0.31, 0.17], eL: [0.4, -1, 0.6] };
    const B = db ? { hL: [0.26, 0.75, 0.02], eL: [1, -0.8, 0.1], aux: [0.03] } : { hL: [0.24, 0.75, 0.02], eL: [0.4, -1, 0.6], aux: [0.04] };
    // a bar stays in front of the face until it is above the head, then finishes over the crown
    const f = (s) => { const P = mix({ aux: [0], ...A }, B, s); if (!db) P.hL[2] += 0.2 * Math.sin(Math.PI * Math.pow(s, 1.6)); return P; };
    return upper(params, f, { ecc: 'BA', hold: { axis: grip(params), anchor: [0, 0.1, -0.45] }, props: k === 'smith' ? [['smith', { z: 0.1 }]] : [] });
  },

  lateral_raise(params) {
    if (LATERAL_VARIANTS[params.variant]) return LATERAL_VARIANTS[params.variant](params);
    return upper(params, (s) => arm(8, lerp(8, 86, s), 12), { ecc: 'BA', kind: HEAVY(kind(params.equipment)) ? 'dumbbell' : undefined, hold: { axis: 'z', anchor: [-0.6, 0.08, 0.1], attach: 'handle', pivot: [0.25, 1.05, -0.2] } });
  },

  front_raise(params) {
    if (FRONT_VARIANTS[params.variant]) return FRONT_VARIANTS[params.variant](params);
    const k = kind(params.equipment);
    const both = k === 'plate' || k === 'medball' || HEAVY(k);
    const f0 = params.position === 'seated' && !SIDES(k) && k !== 'none' ? 46 : 10;
    return upper(params, (s) => arm(lerp(f0, 90, s), k === 'plate' || k === 'medball' ? -8 : -2, 8), { ecc: 'BA', hold: { axis: 'x', both, anchor: [0, 0.08, -0.15] } });
  },

  rear_delt_fly(params) {
    if (REAR_VARIANTS[params.variant]) return REAR_VARIANTS[params.variant](params);
    if (kind(params.equipment) === 'band') { // band pull-apart: standing tall, the band stretched between the hands
      const r = upper({ ...params, unilateral: false }, (s) => arm(88, lerp(10, 84, s), 8, [-1, 0, 0.3]), { kind: 'none' });
      return { ...r, lines: [{ kind: 'band', from: 'handL', to: 'handR' }] };
    }
    if (params.position === 'seated' && kind(params.equipment) === 'machine') // reverse pec deck
      return upper(params, (s) => arm(90, lerp(10, 84, s), 12, [-1, 0, 0.3]), { hold: { axis: 'z' } });
    const p = 62, base = { root: [0, 0.79, -0.2], rot: [p, 0, 0], neck: [-28, 0, 0], fL: [0.13, 0.075, 0], kL: [0.2, 0, 1] };
    return upper(params, (s) => arm(p, lerp(6, 84, s), 15, [0, -0.4, 0.9]), { base, lower: { pose: {}, props: [] }, kind: HEAVY(kind(params.equipment)) ? 'dumbbell' : undefined, hold: { axis: 'z', anchor: [-0.8, 1.6, 0.4], attach: 'handle' } });
  },

  upright_row(params) {
    const A = { hL: [0.1, -0.26, 0.155], eL: [1, 0.5, -0.2] }, B = { hL: [0.11, 0.2, 0.175], eL: [1, 0.5, -0.2] };
    return upper(params, (s) => mix(A, B, s), { hold: { axis: 'x', anchor: [0, 0.08, 0.6] } });
  },

  shrug(params) {
    const seated = params.position === 'seated', k = seated ? 'dumbbell' : kind(params.equipment), bar = HEAVY(k) || k === 'cable' || k === 'band';
    const a = bar ? arm(13, 2, 6) : arm(3, 9, 6);
    const f = (s) => ({ hL: [a.hL[0], a.hL[1] + 0.085 * s, a.hL[2]], eL: a.eL, aux: [0.085 * s], neck: [4 * s, 0, 0] }); // front view: the shoulders rise toward the ears
    return upper({ ...params, unilateral: false }, f, { cam: { az: 12, el: 4 }, kind: k, hold: { axis: bar ? 'x' : 'z', anchor: [0, 0.05, 0.4] }, props: k === 'smith' ? [['smith', { z: 0.13 }]] : [] });
  },

  // ======================= back / pull =======================
  bent_over_row(params) {
    if (ROW_VARIANTS[params.variant]) return ROW_VARIANTS[params.variant](params);
    const k = kind(params.equipment);
    if (params.position === 'seated' && (k === 'cable' || k === 'machine' || k === 'band')) return PATTERNS.seated_row(params); // sat on its seat, not bent over in mid-air
    if (params.unilateral && !HEAVY(k)) { // one-arm row: right knee and hand on a bench, left arm rows
      const by = 0.4, p = 78;
      const base = { root: [0, 0.74, 0], rot: [p, 0, 0], neck: [-30, 0, 0], fL: [0.2, 0.075, -0.06], kL: [0.2, 0, 1],
        fR: [-0.12, by + 0.065, -0.03], kR: [0, 0, 1], ground: [1, 0], pitch: [0, 60], hR: [-0.2, by + 0.04, 0.74], eR: [-1, 0, -0.4] };
      const hang = arm(p, 4, 5), top = { hL: [0.26, -0.1, 0.1], eL: [0.3, 0.4, -1] };
      const f = (s) => ({ ...base, ...mix(hang, top, s) });
      return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'c', hR: 'w' }, cam: { az: 50 }, props: [['bench', { y: by, pz: 0.4, back: 0, z1: 0.9, len: 0.6, x: -0.2 }]],
        ...hold(k === 'none' || k === 'machine' ? 'dumbbell' : k, { uni: true, axis: 'z', anchor: [0.2, 0.05, 0.9] }) };
    }
    const p = 50, db = SIDES(k);
    const base = { root: [0, 0.78, -0.17], rot: [p, 0, 0], neck: [-26, 0, 0], fL: [0.13, 0.075, 0.02], kL: [0.2, 0, 1] };
    const hang = arm(p, db ? 7 : 4, 5), top = db ? { hL: [0.27, 0.04, 0.14], eL: [0.3, 0.4, -1] } : { hL: [0.22, 0.07, 0.205], eL: [0.3, 0.4, -1] };
    return upper(params, (s) => mix(hang, top, s), { base, lower: { pose: {}, props: [] }, kind: k === 'machine' ? 'barbell' : k, hold: { axis: grip(params, db ? 'z' : 'x'), anchor: [0, 0.08, 0.7] } });
  },

  seated_row(params) {
    const k = kind(params.equipment);
    const base = { root: [0, SEAT_Y + 0.135, 0], fL: [0.13, 0.3, 0.62], pitch: -70, kL: [0.2, 0.3, 1] };
    const A = { ...base, rot: [14, 0, 0], hL: [0.07, 0.1, 0.5], eL: [0.3, -0.4, -1] }, B = { ...base, rot: [-4, 0, 0], hL: [0.13, -0.02, 0.19], eL: [0.3, -0.4, -1] };
    const props = [STOOL, ['slab', { a: [0, 0.07, 0.655], c: [0, 0.47, 0.8], w: 0.42 }]];
    let h;
    if (k === 'machine') return machineRow(params);
    else if (k === 'band') h = hold('band', { anchor: [0, 0.3, 0.75], attach: 'handle' });
    else { const t = tower([0, 0.5, 1.1], 'hands'); h = { held: [{ name: 'handle', node: 'hands', o: {} }], lines: [{ kind: 'cable', from: [0, 0.5, 1.1], to: 'hands' }], hprops: [t.prop], stacks: [t.stack] }; }
    return { keys: rep(A, B, { ecc: 'BA' }), cam: { az: 65 }, ...h, props };
  },

  pulldown(params) {
    if (params.position !== 'standing' && PULLDOWN_VARIANTS[params.variant]) return PULLDOWN_VARIANTS[params.variant](params);
    if (params.position === 'standing') { // straight-arm pulldown: hinge a little, sweep long arms from overhead to the thighs
      const base = { root: [0, 0.82, -0.08], rot: [22, 0, 0], neck: [-12, 0, 0], fL: [0.13, 0.075, 0], kL: [0.2, 0, 1] };
      return upper(params, (s) => arm(lerp(128, 14, s), 3, 10, [0, 1, 0.3]), { base, lower: { pose: {}, props: [] }, kind: ['band', 'suspension'].includes(kind(params.equipment)) ? kind(params.equipment) : 'cable', hold: { anchor: [0, 1.95, 0.75], attach: 'bar' } });
    }
    const base = { ...SEAT, root: [0, SEAT_Y + 0.135, 0], fL: [0.15, 0.075, 0.38] };
    const f = (s) => ({ ...base, rot: [lerp(-4, -16, s), 0, 0], neck: [lerp(-14, 4, s), 0, 0], hL: [0.36, lerp(0.72, 0.3, s), lerp(0.08, 0.19, s) + 0.1 * Math.sin(Math.PI * s)], eL: [0.6, -1, -0.3] });
    // the tower stands in front, its arm carries the pulley over the head; thigh pad on the tower
    if (kind(params.equipment) === 'band') // band looped over a post in front
      return { keys: arc(f, { ecc: 'BA' }), props: [STOOL, ['post', { x: 0, z: 0.72, h: 1.95 }]], held: [{ name: 'bar', node: 'hands', o: { len: 0.8 } }], lines: [{ kind: 'band', from: [0, 1.9, 0.68], to: 'hands' }], cam: { az: 75 } };
    const pulley = [0, 1.78, 0.04], t = tower(pulley, 'hands', 0.76);
    const props = [STOOL, t.prop, ['rod', { a: [-0.25, 0.6, 0.3], c: [0.25, 0.6, 0.3], r: 0.05, k: 'pad' }], ['rod', { a: [0, 0.6, 0.3], c: [0, 0.6, 0.8], r: 0.025 }]];
    return { keys: arc(f, { ecc: 'BA' }), props, stacks: [t.stack], held: [{ name: 'bar', node: 'hands', o: { len: 0.95 } }], lines: [{ kind: 'cable', from: pulley, to: 'hands' }], cam: { az: 75 } };
  },

  pull_up(params) {
    const k = kind(params.equipment);
    if (params.position === 'lying' || (k === 'suspension' && params.position !== 'hanging')) {
      // inverted row: straight body turning about the heels, chest up to the bar
      const hz = 0.82, by = 0.95, at = (al) => ({ root: [0, 0.075 + 0.77 * sin(al), hz - 0.77 * cos(al)], rot: [al - 90, 0, 0] });
      const f = (s) => ({ ...at(lerp(23, 39, s)), hL: [0.3, by, 0], fL: [0.1, 0.075, hz], ground: 0, pitch: -50, eL: [1, -0.4, -0.3], kL: [0, 0, 1] });
      if (k === 'suspension') return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [['pullupBar', { y: 2.1, z: 0 }]],
        held: ['handL', 'handR'].map((node, i) => ({ name: 'ring', node, axis: 'x', grav: true, aim: [i ? -0.3 : 0.3, 2.1, 0] })), lines: [{ kind: 'strap', from: [0.3, 2.1, 0], to: 'handL' }, { kind: 'strap', from: [-0.3, 2.1, 0], to: 'handR' }] };
      return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, props: [['pullupBar', { y: by, z: 0, x: 0.6 }]], cam: { az: 70 } };
    }
    const under = params.grip === 'underhand', x = under ? 0.22 : 0.33, legs = leg(-8, 70);
    const A = { ...HANG, hL: [x, BAR_Y, 0.04], ...legs, eL: under ? [0.3, -0.3, 1] : [1, -0.3, 0.25] };
    const B = { ...A, root: [0, 1.5, -0.05], rot: [-14, 0, 0], aux: [0], neck: [-10, 0, 0] };
    const r = { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 30, el: 8 } };
    if (k === 'suspension') { // rings on straps from a higher bar
      const top = BAR_Y + 0.55;
      return { ...r, props: [['pullupBar', { y: top, z: 0.04 }]], held: ['handL', 'handR'].map((node, i) => ({ name: 'ring', node, axis: 'x', grav: true, aim: [i ? -x : x, top, 0.04] })),
        lines: [{ kind: 'strap', from: [x, top, 0.04], to: 'handL' }, { kind: 'strap', from: [-x, top, 0.04], to: 'handR' }] };
    }
    return { ...r, props: [['pullupBar', { y: BAR_Y, z: 0.04 }]] };
  },

  pullover(params) {
    const k = kind(params.equipment);
    if (params.position === 'standing' || k === 'suspension') return PATTERNS.pulldown({ ...params, position: 'standing' }); // standing straight-arm pull (ring pullover)
    const f = (s) => ({ ...LIE_BENCH, ...arm(lerp(92, 140, s), -17, 20, [0, 1, 0]) });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 70, el: 16 }, props: [FLAT_BENCH], ...hold(k === 'none' || k === 'machine' ? 'dumbbell' : k, { both: true, anchor: [0, 0.4, -1.5] }) };
  },

  // ======================= arms =======================
  biceps_curl(params) {
    if (params.variant === 'concentration') return concentrationCurl(params);
    if (CURL_VARIANTS[params.variant]) return CURL_VARIANTS[params.variant](params);
    if (params.variant === 'preacher' || (kind(params.equipment) === 'machine' && params.position === 'seated')) return preacherCurl(params);
    const k = kind(params.equipment);
    const b0 = params.position === 'seated' && !SIDES(k) && k !== 'none' ? 62 : 12;
    return upper(params, (s) => arm(lerp(9, 16, s), HEAVY(k) ? 1 : 6, lerp(b0, 140, s)), { ecc: 'BA', hold: { axis: grip(params), anchor: [0, 0.1, 0.6], pivot: [0.2, 0.95, 0.35] } });
  },

  wrist_curl(params) {
    const base = { root: [0, SEAT_Y + 0.135, 0], fL: [0.13, 0.075, 0.4], kL: [0.12, 0.3, 1], rot: [30, 0, 0], neck: [-18, 0, 0], hL: [0.13, 0.56, 0.46], eL: [0, -1, -0.2] };
    const k = kind(params.equipment), h = hold(k === 'none' || k === 'machine' ? 'dumbbell' : k, { axis: 'x' });
    for (const x of h.held) x.off = [0, -0.09, 0]; // the weight sits in the palm, beyond the wrist, so it swings through the flexion
    return { keys: rep({ ...base, wrist: -65 }, { ...base, wrist: 70 }, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, props: [STOOL], period: 2.6, cam: { az: 90, el: 4 }, ...h };
  },

  triceps_extension(params) {
    const k = kind(params.equipment);
    if (params.position === 'lying') { // skull crusher: upper arms stay put, the bar comes down to the forehead
      const f = (s) => ({ ...LIE_BENCH, ...arm(96, 3, lerp(8, 88, s), [0, 1, 0]) });
      return { keys: arc(f, { ecc: 'AB' }), cam: { az: 65, el: 16 }, props: [FLAT_BENCH], ...hold(HEAVY(k) || k === 'none' || k === 'machine' ? 'ez' : k, { axis: 'x', anchor: [0, 0.4, -1.5] }) };
    }
    const both = k !== 'cable' && k !== 'band' && !params.unilateral; // overhead extension, weight behind the head
    return upper(params, (s) => arm(176, 14, lerp(12, 118, s), [-0.3, 0, -1]), { ecc: 'AB', hold: { both, axis: 'x', anchor: [0, 0.15, -0.95], attach: 'rope' } }); // low pulley well behind: the rope runs down the back, clear of the head
  },

  triceps_pushdown(params) {
    return upper(params, (s) => arm(lerp(8, 12, s), 4, lerp(112, 14, s)), { ecc: 'BA', base: { rot: [9, 0, 0], root: [0, 0.83, -0.03] }, kind: kind(params.equipment) === 'band' ? 'band' : 'cable',
      hold: { anchor: [0, 1.95, 0.5], attach: params.grip === 'neutral' ? 'rope' : 'bar' } });
  },

  triceps_kickback(params) {
    const p = 62, base = { root: [0, 0.79, -0.2], rot: [p, 0, 0], neck: [-28, 0, 0], fL: [0.13, 0.075, 0], kL: [0.2, 0, 1] };
    return upper(params, (s) => arm(-4, 7, lerp(95, 6, s)), { base, lower: { pose: {}, props: [] }, hold: { axis: 'z', anchor: [0, 0.1, 0.7], attach: 'handle' } });
  },

  // ======================= core =======================
  crunch(params = {}) {
    if (CRUNCH_VARIANTS[params.variant]) return CRUNCH_VARIANTS[params.variant](params);
    const A = { ...LIE, hL: [0.26, 0.5, 0.05], eL: [1, 0, 0.3] }, B = { ...A, spine: [38, 0, 0], neck: [22, 0, 0] };
    return { keys: rep(A, B, { ecc: 'BA' }), cam: { az: 70 }, props: [MAT] };
  },

  sit_up() {
    const f = (s) => ({ ...LIE, rot: [lerp(-90, -22, s), 0, 0], spine: [26 * Math.sin(Math.PI * s) + 8 * s, 0, 0], neck: [lerp(11, 4, s), 0, 0], root: [0, lerp(0.14, 0.135, s), 0], hL: [-0.1, 0.2, 0.16], eL: [0.3, -1, 0.3] });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 70 }, props: [MAT] };
  },

  leg_raise(params) {
    const v = params.variant;
    if (v && LEG_VARIANTS[v]) return LEG_VARIANTS[v](params);
    if (params.position === 'kneeling') return LEG_VARIANTS.donkey_kick(params);
    if (params.position === 'hanging') {
      const f = (s) => ({ ...HANG, ...leg(lerp(4, 90, s), 6), pitch: 0 });
      return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, props: [['pullupBar', { y: BAR_Y, z: 0.04 }]], cam: { az: 60, el: 8 } };
    }
    if (params.position === 'standing') { // standing knee raise, one leg
      const f = (s) => ({ ...STAND, ...DOWN, ...leg(lerp(0, 85, s), lerp(4, 88, s)), fR: [-0.11, 0.075, 0], kR: [-0.12, 0, 1], ground: [1 - s, 1] });
      return { keys: arc(f, { ecc: 'BA' }), frames: { fL: 'p' }, cam: { az: 60 } };
    }
    const f = (s) => ({ ...LIE, ...leg(lerp(6, 86, s), 5), ground: 0, hL: [0.28, 0.05, 0.02], eL: [1, 0, 0] });
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 70 }, props: [['mat', { z0: -1.0, z1: 0.9 }]] };
  },

  plank(params = {}) {
    if (PLANK_VARIANTS[params.variant]) return PLANK_VARIANTS[params.variant](params);
    const A = { ...plankAt(9.6, -0.65), hL: [0.15, 0.05, 0.83], eL: [0.2, 0, 1] };
    const B = { ...A, root: [A.root[0], A.root[1] + 0.01, A.root[2]] };
    return { keys: rep(A, B), frames: { hL: 'w', hR: 'w' }, period: 4.5, cam: { az: 70 }, props: [['mat', { z0: -0.85, z1: 0.95 }]] };
  },

  side_plank() {
    const A = { root: [0, 0.394, 0], rot: [0, 0, -76], hL: [0.5, 0.05, 0.27], hR: [-0.18, 0.06, 0.03], eL: [1, -0.2, 0.2], eR: [-1, 0, 0],
      fL: [-0.72, 0.125, 0], fR: [-0.76, 0.3, 0.02], ground: 0, kL: [0, 0, 1], kR: [0, 0, 1], neck: [0, 0, 10] };
    const B = { ...A, root: [0, 0.405, 0] };
    return { keys: rep(A, B), frames: { hL: 'w', hR: 'p' }, period: 4.5, cam: { az: 0, el: 14 }, props: [['mat', { z0: -0.4, z1: 0.4, w: 1.6, x: -0.1 }]] };
  },

  russian_twist(params) {
    if (TWIST_VARIANTS[params.variant]) return TWIST_VARIANTS[params.variant](params);
    const k = kind(params.equipment);
    if (params.position === 'standing') {
      const A = { ...STAND, fL: [0.15, 0.075, 0], hL: [0.05, 0.05, 0.38], hR: [-0.05, 0.05, 0.38], eL: [0.3, -1, 0], spine: [0, 40, 0] };
      const B = { ...A, spine: [0, -40, 0] };
      return { keys: rep(A, B), period: 3, ...hold(k === 'suspension' ? 'none' : k, { both: true, anchor: [0.9, 1.2, 0.3] }) };
    }
    const x = k === 'medball' ? 0.12 : 0.04;
    const A = { root: [0, 0.16, 0], rot: [-38, 0, 0], neck: [12, 0, 0], fL: [0.12, 0.16, 0.44], ground: 0, kL: [0.15, 0.3, 1], hL: [x, 0.08, 0.36], hR: [-x, 0.08, 0.36], eL: [0.6, -1, 0], spine: [0, 40, 0] };
    const B = { ...A, spine: [0, -40, 0] };
    return { keys: rep(A, B), period: 2.6, cam: { az: 30, el: 20 }, props: [['mat', { z0: -0.6, z1: 0.7 }]], ...hold(k === 'cable' || k === 'band' || k === 'suspension' ? 'none' : k, { both: true }) };
  },

  woodchop(params) {
    if (WOODCHOP_VARIANTS[params.variant]) return WOODCHOP_VARIANTS[params.variant](params);
    const k = kind(params.equipment);
    const A = { root: [0, 0.82, 0], fL: [0.2, 0.075, 0], kL: [0.3, 0, 1], spine: [-5, 40, -12], hL: [0.1, 0.52, 0.34], hR: [0.0, 0.5, 0.36], eL: [0.3, -1, -0.2], eR: [-0.3, -1, -0.2] };
    const B = { root: [0, 0.72, -0.02], rot: [10, 0, 0], fL: [0.2, 0.075, 0], kL: [0.3, 0, 1], spine: [22, -45, 10], hL: [0.04, -0.04, 0.32], hR: [-0.08, -0.06, 0.32], eL: [0.3, -1, -0.2], eR: [-0.3, -1, -0.2] };
    const h = k === 'cable' || k === 'band' ? hold(k, { anchor: [0.95, 1.95, 0.5], attach: 'handle' }) : hold(k === 'suspension' || k === 'machine' ? 'none' : k, { both: true });
    if (h.held.length > 1) { h.held = [{ name: 'handle', node: 'hands' }]; h.lines = [{ kind: h.lines[0].kind, from: h.lines[0].from, to: 'hands' }]; h.hprops = h.hprops.slice(0, 1); h.stacks = h.stacks.slice(0, 1).map((t) => ({ ...t, to: 'hands' })); }
    return { keys: rep(A, B, { ecc: 'BA' }), period: 2.8, ...h, cam: { az: 15 } };
  },

  mountain_climber() {
    const fwd = [0.9, 0.93, 0.37]; // knees fold forward and a little out, clear of the floor (pole in the pelvis frame)
    const A = { ...PUSH_TOP, fL: [0.1, 0.13, -0.02], fR: [-0.1, 0.11, -0.63], kL: fwd, kR: mir(fwd) };
    const B = { ...PUSH_TOP, fL: [0.1, 0.11, -0.63], fR: [-0.1, 0.13, -0.02], kL: fwd, kR: mir(fwd) };
    return { keys: rep(A, B, { holdA: 0.06, holdB: 0.06 }), frames: { hL: 'w', hR: 'w' }, period: 1.0, cam: { az: 70 } };
  },

  // ======================= full body / cardio =======================
  // A continuous bounce, no stops: land narrow with soft knees and the arms down, spring up, land wide with the
  // arms overhead, spring back. Every key is passed through, so the rhythm never halts mid-air.
  jumping_jack() {
    const land = (w, y, a) => ({ root: [0, y, 0], fL: [w, 0.075, 0], kL: [Math.min(0.5, w * 1.6), 0, 1], ...arm(4, a, 10) });
    const A = land(0.1, 0.8, 8), B = { ...land(0.33, 0.79, 160), kL: [0.5, 0, 1] };
    const up = (w, a) => ({ root: [0, 0.9, 0], fL: [w, 0.13, 0.01], pitch: 25, ...arm(4, a, 10) });
    return { keys: loop([A, up(0.22, 80), B, up(0.22, 90)]), period: 1.1, cam: { az: 20, el: 10 } };
  },

  // Countermovement jump: dip with the arms swinging back, then one continuous drive, legs extending and arms
  // sweeping forward and up so they are overhead as the toes leave the floor; a short flight on a smooth arc,
  // toes first onto the floor, knees soaking up the landing, and stand. The swing never stops in front.
  jump(params) {
    const IN = [-1, 0, 0.2]; // elbows out, so the arm swing through horizontal has no flip
    const S = { ...STAND, ...DOWN };
    const dip = { root: [0, 0.6, -0.15], rot: [34, 0, 0], neck: [-16, 0, 0], fL: [0.12, 0.075, 0.01], kL: [0.2, 0, 1], ...arm(-42, 8, 14, IN) };
    const drive = { root: [0, 0.76, -0.05], rot: [16, 0, 0], neck: [-8, 0, 0], fL: [0.12, 0.075, 0.01], kL: [0.2, 0, 1], ...arm(55, 8, 18, IN) };
    const off = { root: [0, 0.9, 0.01], rot: [-3, 0, 0], fL: [0.11, 0.115, 0.0], pitch: 45, ground: 1, ...arm(150, 10, 18, IN) };
    const apex = { root: [0, 1.08, 0.02], fL: [0.11, 0.4, 0.06], pitch: 35, ground: 0.5, kL: [0.12, 0, 1], ...arm(160, 12, 22, IN) };
    const touch = { root: [0, 0.87, 0.02], rot: [4, 0, 0], fL: [0.12, 0.11, 0.02], pitch: 30, ground: 0.9, ...arm(105, 10, 20, IN) };
    const land = { root: [0, 0.64, -0.1], rot: [26, 0, 0], neck: [-12, 0, 0], fL: [0.12, 0.075, 0.02], kL: [0.2, 0, 1], ...arm(45, 10, 25, IN) };
    return { keys: [{ t: 0, p: S }, { t: 0.1, p: S }, { t: 0.27, p: dip }, { t: 0.3, p: dip }, { t: 0.375, stop: false, p: drive }, { t: 0.445, stop: false, p: off },
      { t: 0.515, stop: false, p: apex }, { t: 0.585, stop: false, p: touch }, { t: 0.655, p: land }, { t: 0.7, p: land }, { t: 0.87, p: S }], period: 2.8, cam: { az: 80 } };
  },

  // Squat, hands down, feet jump back to a plank, jump forward again, then a vertical jump. Hands stay put on the
  // floor (world frame) and the feet are airborne for every move between the squat and the plank.
  burpee() {
    const H = { hL: [0.24, 0.05, 0.5], eL: [0.6, -0.4, -0.6] }, K = [0.9, 0.93, 0.37];
    const stand = { ...STAND, hL: [0.25, 0.79, 0.07], eL: [0.6, -0.5, -0.6] };
    const squat = { root: [0, 0.38, -0.06], rot: [58, 0, 0], spine: [20, 0, 0], neck: [-20, 0, 0], fL: [0.12, 0.075, 0.02], kL: [0.2, 0, 1], ...H };
    const hop = { root: [0, 0.395, 0.03], rot: [62, 0, 0], spine: [10, 0, 0], neck: [-18, 0, 0], fL: [0.11, 0.32, -0.33], ground: 0.2, pitch: 40, kL: K, ...H }; // hips up, feet kicked out behind
    const plank = { ...PUSH_TOP, ...H, hL: H.hL, kL: K };
    const air = { root: [0, 1.06, 0], fL: [0.11, 0.33, 0.0], pitch: 20, ground: 0.5, hL: [0.25, 1.78, 0.3], eL: [0.6, -0.5, -0.6] };
    const rise = { root: [0, 0.78, -0.04], rot: [18, 0, 0], neck: [-8, 0, 0], fL: [0.12, 0.1, 0.02], pitch: 20, ground: 0.8, kL: [0.2, 0, 1], hL: [0.24, 0.9, 0.38], eL: [0.6, -0.5, -0.6] };
    const reach = { root: [0, 0.62, -0.1], rot: [36, 0, 0], spine: [10, 0, 0], neck: [-12, 0, 0], fL: [0.12, 0.075, 0.02], kL: [0.2, 0, 1], hL: [0.24, 0.52, 0.34], eL: [0.4, -0.2, -0.8] };
    return { keys: [{ t: 0, p: stand }, { t: 0.08, stop: false, p: reach }, { t: 0.15, p: squat }, { t: 0.22, stop: false, p: hop }, { t: 0.29, p: plank }, { t: 0.37, p: plank }, { t: 0.44, stop: false, p: { ...hop, root: [0, 0.395, 0.05] } },
      { t: 0.51, p: squat }, { t: 0.58, stop: false, p: rise }, { t: 0.67, stop: false, p: air }, { t: 0.8, p: stand }],
      frames: { hL: 'w', hR: 'w' }, period: 3.6, cam: { az: 60 } };
  },

  cardio_machine(params) {
    if (params.position === 'lying') return bicycle(); // "air bike": bicycle crunches on the floor
    const eq = String(params.equipment || '').toLowerCase();
    if (/elliptical|stepmill|skierg|treadmill/.test(eq)) return { ...PATTERNS.run(params, 0.145), props: [['treadmill', { z: 0 }]] };
    const keys = [];
    const base = { root: [0, 0.83, -0.24], rot: [35, 0, 0], spine: [10, 0, 0], neck: [-25, 0, 0], hL: [0.2, 1.06, 0.5], eL: [0.4, -1, -0.3], kL: [0.15, 0, 1] };
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, b = a + Math.PI;
      const ped = (t) => [0.16 * Math.sin(t), 0.39 - 0.16 * Math.cos(t)];
      const L = ped(a), R = ped(b);
      keys.push({ t: i / 8, stop: false, p: { ...base, fL: [0.15, L[1], L[0]], fR: [-0.15, R[1], R[0]], pitch: [-8 * Math.cos(a), -8 * Math.cos(b)] } });
    }
    return { keys, frames: { hL: 'w', hR: 'w' }, period: 1.1, cam: { az: 65 }, props: [['bike', { z: 0 }]],
      lines: [{ kind: 'lever', from: [0.1, 0.32, 0], to: 'footL' }, { kind: 'lever', from: [-0.1, 0.32, 0], to: 'footR' }] };
  },

  run(params, y0 = 0) {
    const foot = [[0.18, 0.075, 1, -5], [0.05, 0.075, 1, 0], [-0.1, 0.08, 1, 5], [-0.24, 0.14, 1, 30], [-0.28, 0.38, 0, 10], [-0.06, 0.46, 0, 0], [0.16, 0.36, 0, -5], [0.24, 0.17, 0.5, -10]];
    const hy = [0.79, 0.77, 0.79, 0.83, 0.79, 0.77, 0.79, 0.83];
    const swing = (i) => arm(-28 * Math.cos((i / 8) * Math.PI * 2), 7, 85);
    const poses = [];
    for (let i = 0; i < 8; i++) {
      const L = foot[i], R = foot[(i + 4) % 8];
      const aL = swing(i), aR = swing(i + 4);
      poses.push({ root: [0, hy[i] + y0, 0], rot: [8, 0, 0], neck: [-6, 0, 0], fL: [0.1, L[1] + y0, L[0]], fR: [-0.1, R[1] + y0, R[0]], ground: [L[2], R[2]], pitch: [L[3], R[3]],
        hL: aL.hL, eL: aL.eL, hR: mir(aR.hL), eR: mir(aR.eL), kL: [0.1, 0, 1] });
    }
    return { keys: loop(poses), period: 0.75, cam: { az: 70 } };
  },

  carry(params) {
    if (params.variant === 'static') { // a standing hold: weights at the sides, the body still but breathing
      const A = { ...STAND, ...arm(2, 10, 8) };
      return { keys: rep(A, { ...A, root: [0, 0.825, 0] }, { holdA: 0.25, holdB: 0.25 }), period: 4, cam: { az: 50 }, ...hold('dumbbell', { axis: 'z' }) };
    }
    const k = kind(params.equipment);
    return carryWalk(params, arm(2, 10, 8), hold(SIDES(k) ? k : 'dumbbell', { axis: 'z', uni: params.unilateral }));
  },

  // ======================= mobility =======================
  stretch_static(params) {
    if (params.kind && STRETCH_KINDS[params.kind]) return STRETCH_KINDS[params.kind](params);
    const r = String(params.stretchRegion || '').toLowerCase();
    const breathe = (A, dz = 0.012) => ({ keys: rep(A, { ...A, root: [A.root[0], A.root[1] - dz, A.root[2]] }, { holdA: 0.2, holdB: 0.2 }), period: 5 });
    const S = { ...STAND, ...DOWN };
    if (/hamstring/.test(r)) return { ...breathe({ ...S, root: [0, 0.77, -0.2], rot: [72, 0, 0], spine: [18, 0, 0], neck: [-10, 0, 0], hL: [0.16, 0.33, 0.2], eL: [0.3, 0, -1], fL: [0.11, 0.075, 0.0] }), frames: { hL: 'w', hR: 'w' } };
    if (/calf|calves|lower leg|shin|ankle/.test(r)) return { ...breathe({ root: [0, 0.77, 0.05], rot: [22, 0, 0], fL: [0.11, 0.075, 0.3], fR: [-0.11, 0.075, -0.26], hL: [0.24, 1.3, 0.66], eL: [0.4, -1, -0.2], kL: [0.1, 0, 1] }), frames: { hL: 'w', hR: 'w' }, props: [['wall', { z: 0.76 }]], cam: { az: 70 } };
    if (/quad/.test(r)) { // standing, camera on the left: the left heel is drawn to the buttock by the left hand, the right leg carries the weight
      const a = arm(25, 40, 15);
      const A = { ...STAND, rot: [4, 0, 0], neck: [-4, 0, 0], fR: [-0.11, 0.075, 0.0], fL: [0.11, 0.78, -0.17], ground: [0, 1], pitch: [30, 0], kL: [0.1, 0, 1], hR: mir(a.hL), eR: mir(a.eL), hL: [0.12, 0.86, -0.2], eL: [0.3, -0.3, -1] };
      return { ...breathe(A), frames: { hL: 'w', hR: 'c', fL: 'w', fR: 'w' }, cam: { az: 80 } };
    }
    if (/hip flexor/.test(r)) return { ...breathe({ root: [0, 0.5, 0.05], rot: [-6, 0, 0], fL: [0.12, 0.075, 0.45], fR: [-0.12, 0.36, -0.42], ground: [1, 0], pitch: [0, 40], kR: [-0.1, -1, 0.4], hL: [0.2, 0.62, 0.42], eL: [0.4, -1, 0] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 } };
    if (/hip/.test(r)) return { ...breathe({ root: [0, 0.5, 0.05], fL: [0.12, 0.075, 0.45], fR: [-0.12, 0.08, -0.34], ground: [1, 0], pitch: [0, 90], kR: [-0.1, -0.7, 1], hL: [0.2, 0.62, 0.42], eL: [0.4, -1, 0] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 } };
    if (/glute|abductor/.test(r)) { // figure-4: right foot flat, left ankle across the right knee, hands clasped round the right thigh, head lifted
      const A = { ...LIE, spine: [52, 0, 0], neck: [28, 0, 0], fR: [-0.1, 0.075, 0.24], fL: [-0.05, 0.37, 0.2], ground: [0, 1], kL: [1, 0.2, 0.3], kR: [-0.1, 0, 1], hL: [-0.02, 0.33, 0.1], hR: [-0.2, 0.33, 0.1], eL: [0.6, 0, -0.4], eR: [-0.6, 0, -0.4] };
      return { ...breathe(A), frames: { hL: 'w', hR: 'w' }, cam: { az: 55, el: 28 }, props: [MAT] };
    }
    if (/adductor|groin|inner/.test(r)) return { ...breathe({ root: [0, 0.16, -0.05], rot: [-10, 0, 0], spine: [15, 0, 0], fL: [0.05, 0.08, 0.32], ground: 0, kL: [1, 0, 0.3], hL: [0.2, 0.26, 0.3], eL: [1, -0.5, 0] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 20, el: 25 }, props: [['mat', { z0: -0.5, z1: 0.6 }]] };
    // lying spine stretches are the sphinx / cobra too
    if (/abs|^waist$|abdom/.test(r) || (/back|spine/.test(r) && params.position === 'lying')) return { ...breathe({ root: [0, 0.14, 0], rot: [90, 0, 0], spine: [-45, 0, 0], neck: [-15, 0, 0], fL: [0.12, 0.08, -0.75], kL: [0, 0, -1], ground: 0, pitch: 90, hL: [0.24, 0.05, 0.42], eL: [0.2, -0.5, -1] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [['mat', { z0: -0.85, z1: 0.9 }]] };
    if (/back|spine/.test(r)) { // child's pose: hips back on the heels, flat back folded over the thighs, arms reaching forward
      const A = { root: [0, 0.2, -0.42], rot: [84, 0, 0], neck: [10, 0, 0], fL: [0.11, 0.08, -0.49], ground: 0, pitch: 90, kL: [0.2, 0.8, 0.7], hL: [0.2, 0.05, 0.52], eL: [0.4, -0.2, -0.8] };
      return { ...breathe(A), frames: { hL: 'w', hR: 'w' }, cam: { az: 55, el: 22 }, props: [['mat', { z0: -0.8, z1: 0.9 }]] };
    }
    if (/lat|oblique|waist|side/.test(r)) return breathe({ ...S, fL: [0.14, 0.075, 0.01], spine: [0, 0, -24], ...arm(10, 165, 25, [-1, 0, 0]), hR: [-0.25, -0.12, 0.08], eR: [-1, -0.3, -0.3] });
    if (/chest|pector|front delt|bicep/.test(r)) return breathe({ ...S, spine: [-8, 0, 0], neck: [-10, 0, 0], ...arm(-40, 25, 15) });
    if (/upper arm|tricep/.test(r)) return breathe({ ...S, ...arm(165, 14, 125, [-0.5, 0, -1]), hR: mir(DOWN.hL), eR: mir(DOWN.eL) });
    if (/lower arm|forearm|wrist/.test(r)) return breathe({ ...S, ...arm(80, 0, 5), wrist: [-60, 0], hR: [0.06, 0.2, 0.4], eR: [-0.3, -1, 0] });
    if (/neck|levator|trap/.test(r)) return breathe({ ...S, neck: [0, 0, -32] });
    // shoulders / delts / upper back (default): cross-body arm stretch
    return breathe({ ...S, hL: [-0.14, 0.2, 0.24], eL: [0.2, -0.3, 1], hR: [0.0, 0.17, 0.32], eR: [-1, -0.5, 0] });
  },

  mobility_circle(params) {
    if (MOB_VARIANTS[params.variant]) return MOB_VARIANTS[params.variant](params);
    const r = String(params.stretchRegion || '').toLowerCase();
    const n = 8, poses = [];
    const ang = (i) => (i / n) * Math.PI * 2;
    const hips = { hL: [0.22, 0.03, 0.08], eL: [1, 0, -0.6] }; // hands on hips, pelvis frame
    if (/hip|glute|adductor|abductor/.test(r)) {
      for (let i = 0; i < n; i++) { const a = ang(i); poses.push({ ...STAND, fL: [0.15, 0.075, 0.01], root: [0.05 * Math.cos(a), 0.81, 0.05 * Math.sin(a)], rot: [8 * Math.sin(a), 0, -8 * Math.cos(a)], spine: [-8 * Math.sin(a), 0, 8 * Math.cos(a)], ...hips }); }
      return { keys: loop(poses), frames: { hL: 'p', hR: 'p' }, period: 2.6 };
    }
    if (/neck|levator|trap/.test(r)) {
      for (let i = 0; i < n; i++) { const a = ang(i); poses.push({ ...STAND, ...DOWN, neck: [25 * Math.sin(a), 0, 28 * Math.cos(a)] }); }
      return { keys: loop(poses), period: 4 };
    }
    if (/spine|back|waist|abs|oblique|lat|chest/.test(r)) {
      for (let i = 0; i < n; i++) { const a = ang(i); poses.push({ ...STAND, fL: [0.15, 0.075, 0.01], ...hips, spine: [22 * Math.sin(a), 0, 22 * Math.cos(a)] }); }
      return { keys: loop(poses), frames: { hL: 'p', hR: 'p' }, period: 3.2 };
    }
    if (/ankle|calf|calves|lower leg|shin|feet/.test(r)) {
      for (let i = 0; i < n; i++) { const a = ang(i); poses.push({ ...STAND, fL: [0.12 + 0.02 * Math.cos(a), 0.2, 0.28], ground: [0, 1], pitch: [25 * Math.sin(a), 0], ...hips, fR: [-0.11, 0.075, 0.01] }); }
      return { keys: loop(poses), frames: { hL: 'p', hR: 'p' }, period: 2 };
    }
    if (/forearm|lower arm|wrist/.test(r)) {
      for (let i = 0; i < n; i++) { const a = ang(i); poses.push({ ...STAND, hL: [0.16 + 0.02 * Math.cos(a), 0.12 + 0.02 * Math.sin(a), 0.4], wrist: 35 * Math.sin(a), eL: [0.2, -1, -0.2] }); }
      return { keys: loop(poses), period: 1.8 };
    }
    if (/quad|hamstring/.test(r)) { // leg swings
      const f = (s) => ({ ...STAND, ...DOWN, ...leg(lerp(-25, 45, s), 8), fR: [-0.11, 0.075, 0.01], kR: [-0.12, 0, 1], ground: [0, 1] });
      return { keys: arc(f, { holdA: 0.02, holdB: 0.02 }), frames: { fL: 'p' }, period: 1.6, cam: { az: 70 } };
    }
    // shoulders (default): arm circles out to the sides
    for (let i = 0; i < n; i++) { const a = ang(i); poses.push({ ...STAND, hL: [0.66, 0.22 + 0.1 * Math.cos(a), 0.1 * Math.sin(a)], eL: [0, 0.2, -1] }); }
    return { keys: loop(poses), period: 1.6 };
  },

  neck() {
    const N = { ...STAND, ...DOWN };
    const F = { ...N, neck: [36, 0, 0] }, E = { ...N, neck: [-30, 0, 0] };
    return { keys: [{ t: 0, p: N }, { t: 0.1, p: N }, { t: 0.3, p: F }, { t: 0.38, p: F }, { t: 0.6, p: N }, { t: 0.66, p: N }, { t: 0.84, p: E }, { t: 0.9, p: E }], period: 4 };
  },
};

// ---------- 1.6: crowded groups, each named movement drawn its own way ----------
// Before these, dozens of exercises in one group (lying leg raises, body-weight squats, standing stretches)
// shared one path and differed only in tempo. Each block below is a movement the catalogue names often enough to
// deserve its own joint path. scripts/figure3d/build.mjs maps the names onto them.
// pose P with the shoulders at height y and the hands on the floor dz ahead of them (or at hand, keeping the
// shoulders' height: the body moves so the shoulders sit at y over the same hands)
function handsBelow(P, y, dz, hand) {
  const sh = chestW({ ...P, root: [0, 0, 0] }, SH), h = hand || [0.24, 0.05, 0];
  const root = [0, y - sh[1], h[2] - dz - sh[2]];
  const Q = { ...P, root };
  if (!hand) { const s2 = chestW(Q, SH); Q.hL = [0.24, 0.05, s2[2] + dz]; } else Q.hL = hand;
  return Q;
}
const armsBoth = (a) => ({ ...a, hR: mir(a.hL), eR: mir(a.eL) });
Object.assign(LEG_VARIANTS, {
  // on the back, knees bent at about 90: the bent legs lift until the thighs pass vertical
  bent_knee() {
    const f = (s) => ({ ...LIE, ...LIE_ARMS, ...legBoth(leg(lerp(44, 104, s), lerp(92, 96, s)), leg(lerp(44, 104, s), lerp(92, 96, s))), ground: 0 });
    return { keys: arc(f, { ecc: 'BA' }), frames: LIE_FR, period: 2.8, cam: { az: 75, el: 12 }, props: LIE_MAT };
  },
  // legs held straight up; the hips curl off the mat, pushing the feet to the ceiling
  hip_lift() {
    const f = (s) => ({ ...LIE, ...LIE_ARMS, root: [0, lerp(0.14, 0.2, s), lerp(0, -0.06, s)], rot: [lerp(-90, -112, s), 0, 0], ...legBoth(leg(lerp(86, 96, s), 4), leg(lerp(86, 96, s), 4)), ground: 0 });
    return { keys: arc(f, { ecc: 'BA', holdB: 0.12 }), frames: LIE_FR, period: 2.4, cam: { az: 80, el: 10 }, props: LIE_MAT };
  },
  // straight legs held a hand's width off the floor, the lower back pressed down; small breaths
  hold() {
    const A = { ...LIE, ...LIE_ARMS, spine: [6, 0, 0], neck: [16, 0, 0], ...legBoth(leg(26, 4), leg(26, 4)), ground: 0 };
    const B = { ...A, ...legBoth(leg(34, 4), leg(34, 4)) };
    return { keys: rep(A, B, { holdA: 0.28, holdB: 0.28 }), frames: LIE_FR, period: 5, cam: { az: 75, el: 12 }, props: LIE_MAT };
  },
  // on the back, one straight leg rises to vertical and lowers, then the other
  alternate() {
    const N = { ...LIE, ...LIE_ARMS, ...legBoth(leg(6, 4), leg(6, 4)), ground: 0 };
    return { ...alternate(N, { ...N, ...leg(84, 4) }, { ...N, ...legR(leg(84, 4)) }, { hold: 0.06, period: 3.6 }), frames: LIE_FR, cam: { az: 60, el: 16 }, props: LIE_MAT };
  },
  // legs together and straight up, drawing big circles with the feet; the hips roll with them
  corkscrew() {
    const n = 8, poses = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI, x = 20 * Math.cos(a), fl = 66 + 16 * Math.sin(a); poses.push({ ...LIE, ...LIE_ARMS, rot: [-90, 0, -6 * Math.cos(a)], ...legBoth(leg(fl, 4, x), leg(fl, 4, -x)), ground: 0 }); }
    return { keys: loop(poses), frames: LIE_FR, period: 3.6, cam: { az: 30, el: 34 }, props: LIE_MAT };
  },
  // hanging from the bar, knees bent: the knees drive up to the chest
  hang_knee() {
    const f = (s) => ({ ...HANG, ...legBoth(leg(lerp(6, 112, s), lerp(10, 118, s)), leg(lerp(6, 112, s), lerp(10, 118, s))), spine: [lerp(0, 14, s), 0, 0], pitch: 0 });
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, props: [['pullupBar', { y: BAR_Y, z: 0.04 }]], cam: { az: 60, el: 8 } };
  },
  // hanging, straight legs swing all the way up until the toes touch the bar
  toes_to_bar() {
    const f = (s) => ({ ...HANG, root: [0, lerp(1.15, 1.3, s), lerp(0, -0.12, s)], rot: [lerp(0, -38, s), 0, 0], spine: [lerp(0, 22, s), 0, 0], ...legBoth(leg(lerp(4, 132, s), lerp(6, 10, s)), leg(lerp(4, 132, s), lerp(6, 10, s))), pitch: 0 });
    return { keys: arc(f, { ecc: 'BA', holdB: 0.06 }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, period: 2.8, props: [['pullupBar', { y: BAR_Y, z: 0.04 }]], cam: { az: 65, el: 8 } };
  },
  // hanging, bent knees lift and swing up to one side, then the other: the obliques work
  hang_oblique() {
    const N = { ...HANG, ...legBoth(leg(6, 10), leg(6, 10)), pitch: 0 };
    const up = (z) => ({ ...N, rot: [0, 0, z], ...legBoth(leg(88, 100), leg(88, 100)) });
    return { ...alternate(N, up(8), up(-8), { hold: 0.08, period: 4.4 }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, props: [['pullupBar', { y: BAR_Y, z: 0.04 }]], cam: { az: 30, el: 8 } };
  },
});

Object.assign(PUSH_VARIANTS, {
  // explosive: down, then the push throws the hands off the floor, a catch and straight into the next rep
  plyo() {
    const { f, hz } = pushRep({});
    const T = f(0), B = f(1), air = { ...T, root: add(T.root, [0, 0.06, 0]), rot: [T.rot[0] - 3, 0, 0], hL: [0.27, 0.1, hz] };
    return { keys: loop([T, f(0.5), B, f(0.5), air]), frames: { hL: 'w', hR: 'w' }, period: 1.5, cam: { az: 65 }, props: PUSH_MAT };
  },
  // up from the forearms onto the hands one arm at a time, and back down
  forearm() {
    const F = FOREARM, T = { ...PUSH_TOP, root: [0, PUSH_TOP.root[1], PUSH_TOP.root[2] - 0.02] };
    const mid = { ...F, root: lerp3(F.root, T.root, 0.5), rot: [lerp(F.rot[0], T.rot[0], 0.5), 0, 0], hL: [0.2, 0.14, 0.66], eL: [0.4, -0.3, -0.6] };
    return { ...swap(F, T, mid, mid, 3.2), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: PUSH_MAT };
  },
  // hands set back by the waist, the shoulders lean far past them: a pseudo-planche push-up
  planche() {
    const { f, hz } = pushRep({ sy0: 0.5, sy1: 0.3 });
    const g = (s) => ({ ...f(s), hL: [0.24, 0.05, hz - 0.24], eL: [0.4, -0.2, -1], neck: [-22, 0, 0] });
    return { keys: arc(g, { ecc: 'AB', holdB: 0.1 }), frames: { hL: 'w', hR: 'w' }, period: 3.6, cam: { az: 80 }, props: PUSH_MAT };
  },
  // dive-bomber (Hindu) push-up: from the hips-high V the chest swoops low between the hands and up into a back bend
  hindu() {
    const hand = [0.24, 0.05, 0.7];
    const V = { root: [0, 0.64, -0.02], rot: [126, 0, 0], neck: [-8, 0, 0], hL: hand, eL: [1, -0.2, -0.4], fL: [0.13, 0.1, -0.5], kL: [0, -0.4, 1], ground: 0.5, pitch: 22 };
    const low = { ...V, root: [0, 0.38, 0.1], rot: [100, 0, 0], neck: [-18, 0, 0], ground: 0.2, pitch: 30 };
    const up = { ...V, root: [0, 0.34, 0.17], rot: [86, 0, 0], spine: [-26, 0, 0], neck: [-24, 0, 0], ground: 0, pitch: 40 };
    return { keys: [{ t: 0, p: V }, { t: 0.1, p: V }, { t: 0.32, stop: false, p: low }, { t: 0.5, p: up }, { t: 0.6, p: up }, { t: 0.8, stop: false, p: low }], frames: { hL: 'w', hR: 'w' }, period: 4.2, cam: { az: 85, el: 8 }, props: [['mat', { z0: -0.8, z1: 1.05 }]] };
  },
});

Object.assign(PLANK_VARIANTS, {
  // straight arms, hands back by the hips: the shoulders lean forward past the wrists and hold
  planche_lean() {
    const d = 0.13, P = { ...PUSH_TOP, root: add(PUSH_TOP.root, [0, -0.02, d]), fL: add(PUSH_TOP.fL, [0, 0, d]) };
    const A = { ...P, hL: [0.24, 0.05, PUSH_TOP.hL[2]], eL: [0.4, -0.2, -1] }, B = { ...A, root: add(A.root, [0, 0, 0.03]), neck: [-20, 0, 0] };
    return { keys: rep(A, B, { holdA: 0.2, holdB: 0.3 }), frames: { hL: 'w', hR: 'w' }, period: 4.4, cam: { az: 80 }, props: PUSH_MAT };
  },
  // frog stand / crow: hands flat under the shoulders, elbows bent back, the knees resting on the backs of the
  // upper arms; the hips sit high over the hands and the feet float up behind, tucked toward the seat
  frog() {
    const P = (lift) => { const r = lerp(92, 98, lift); return { root: [0, lerp(0.58, 0.63, lift), lerp(-0.2, -0.17, lift)], rot: [r, 0, 0], spine: [14, 0, 0], neck: [-30, 0, 0],
      hL: [0.21, 0.05, 0.08], eL: poleP([0.3, 0.1, -1], r + 14), fL: [0.12, lerp(0.12, 0.44, lift), -0.4], kL: poleP([0.45, -0.2, 1], r), ground: lift > 0.5 ? 0 : [0.4, 0.4], pitch: lerp(30, 70, lift) }; };
    const A = P(0), B = P(1);
    return { keys: rep(A, B, { holdA: 0.16, holdB: 0.38 }), frames: { hL: 'w', hR: 'w' }, period: 4.6, cam: { az: 62, el: 12 }, props: PUSH_MAT };
  },
  // straddle planche: body level on straight arms, legs wide; it floats up from a lean
  straddle() {
    const A = handsBelow({ root: [0, 0, 0], rot: [78, 0, 0], neck: [-22, 0, 0], eL: [0.4, -0.2, -1], ...legBoth(leg(0, 4, 26), leg(0, 4, 26)), ground: 0, pitch: 0 }, 0.5, -0.1);
    const B = handsBelow({ ...A, rot: [88, 0, 0], neck: [-26, 0, 0] }, 0.52, -0.14, A.hL);
    return { keys: rep(A, B, { holdA: 0.16, holdB: 0.34 }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, period: 4.4, cam: { az: 50, el: 16 }, props: PUSH_MAT };
  },
});

// barbell back squats by bar position, and the body-weight squats named for a set-up
Object.assign(SQUAT_VARIANTS, {
  // low bar: bar lower on the back, the hips sit further back and the chest leans well forward
  low_bar(params) { return squatLoad(params, { w: 0.2, out: 24, p1: 44, y1: 0.44, z: 0.0 }); },
  // high bar / Olympic: bar on the traps, an upright chest, knees far forward and the hips all the way down
  high_bar(params) { return squatLoad(params, { w: 0.15, out: 14, p1: 20, y1: 0.33, z: 0.03, fwd: 0.05 }); },
  // pause squat: down to a dead stop held at the bottom
  pause(params) { return squatLoad(params, { w: 0.17, out: 18, p1: 28, y1: 0.38 }, { holdB: 0.3 }); },
  curtsy(params) { return LUNGE_VARIANTS.curtsy(params); },
  // squat down and rise all the way onto the toes at the top
  tiptoe() {
    const f = (s) => { const P = squatAt(1 - s, {}); return { ...P, ...arm(lerp(85, 20, s), 6, 10), root: add(P.root, [0, 0.045 * smooth((s - 0.6) / 0.4), 0]), ground: 1 - 0.8 * smooth((s - 0.6) / 0.4), pitch: 40 * smooth((s - 0.6) / 0.4) }; };
    return { keys: arc(f, { ecc: 'BA' }), period: 3.4, cam: { az: 70 } };
  },
});

Object.assign(CRUNCH_VARIANTS, {
  // Pilates roll-up: from flat with arms overhead, the spine peels up one bone at a time and folds over long legs
  roll_up() {
    const f = (s) => ({ ...LIE, fL: [0.12, 0.075, 0.7], kL: [0, 1, 0.2], rot: [lerp(-90, 8, s), 0, 0], spine: [34 * Math.sin(Math.PI * s) + 26 * s, 0, 0], neck: [lerp(11, 18, s), 0, 0], ...arm(lerp(176, 110, s), 10, 6) });
    return { keys: arc(f, { ecc: 'BA', holdB: 0.1 }), period: 5, cam: { az: 80, el: 10 }, props: [MAT] };
  },
  // rolling like a ball: tucked tight, balanced behind the sit bones, rock back onto the shoulders and up again
  rolling() {
    const T = (s) => ({ root: [0, lerp(0.14, 0.15, s), lerp(0, -0.12, s)], rot: [lerp(-34, -128, s), 0, 0], spine: [32, 0, 0], neck: [26, 0, 0], ...legBoth(leg(132, 140), leg(132, 140)), ...arm(56, 16, 74), ground: 0, pitch: 0 });
    return { keys: arc(T, { ecc: 'AB', holdA: 0.08, holdB: 0.04 }), frames: { fL: 'p', fR: 'p' }, period: 2.2, cam: { az: 80, el: 10 }, props: [MAT] };
  },
  // Pilates teaser: legs already raised, the trunk rises with the arms reaching along the legs into a V
  teaser() {
    const f = (s) => ({ ...LIE, root: [0, 0.14, lerp(0, 0.04, s)], rot: [lerp(-90, -48, s), 0, 0], spine: [lerp(0, 14, s), 0, 0], neck: [lerp(11, 12, s), 0, 0], ...arm(lerp(170, 64, s), 10, 4), ...legBoth(leg(lerp(46, 98, s), 4), leg(lerp(46, 98, s), 4)), ground: 0 });
    return { keys: arc(f, { ecc: 'BA', holdB: 0.18 }), frames: { fL: 'p', fR: 'p' }, period: 4.4, cam: { az: 80, el: 10 }, props: [MAT] };
  },
  // the crunch held at the top, a small pulse
  hold() {
    const A = { ...LIE, ...NAPE, spine: [32, 0, 0], neck: [20, 0, 0] }, B = { ...A, spine: [38, 0, 0], neck: [22, 0, 0] };
    return { keys: rep(A, B, { holdA: 0.26, holdB: 0.26 }), period: 3.6, cam: { az: 70 }, props: [MAT] };
  },
});

Object.assign(SITUP_V, {
  // arms long overhead, swung forward to the knees as the trunk comes up
  overhead() {
    const f = (s) => ({ ...LIE, rot: [lerp(-90, -18, s), 0, 0], spine: [24 * Math.sin(Math.PI * s) + 10 * s, 0, 0], neck: [lerp(11, 2, s), 0, 0], ...arm(lerp(172, 78, s), 10, 6) });
    return { keys: arc(f, { ecc: 'BA' }), period: 3.8, cam: { az: 70 }, props: [MAT] };
  },
  // hands laced behind the head, elbows wide
  prisoner() {
    const f = (s) => ({ ...LIE, ...NAPE, rot: [lerp(-90, -26, s), 0, 0], spine: [28 * Math.sin(Math.PI * s) + 6 * s, 0, 0], neck: [lerp(11, 8, s), 0, 0] });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 55, el: 14 }, props: [MAT] };
  },
  // legs long on the floor: the trunk comes up past vertical, arms reaching for the toes
  straight_leg() {
    const f = (s) => ({ ...LIE, fL: [0.12, 0.075, 0.7], kL: [0, 1, 0.2], rot: [lerp(-90, -6, s), 0, 0], spine: [22 * Math.sin(Math.PI * s) + 14 * s, 0, 0], neck: [lerp(11, 10, s), 0, 0], ...arm(lerp(60, 96, s), 10, 6) });
    return { keys: arc(f, { ecc: 'BA' }), cam: { az: 75 }, props: [MAT] };
  },
});

Object.assign(BRIDGE_V, {
  // feet and knees wide and turned out, short quick pulses at the top
  wide_pulse(params) {
    const g = (s) => pin({ rot: [lerp(-124, -142, s), 0, 0], spine: [lerp(26, 34, s), 0, 0], neck: [lerp(24, 32, s), 0, 0], fL: [0.26, 0.075, 0.42], kL: [0.6, 0, 0.8], hL: [0.3, 0.05, -0.04], eL: [1, 0, 0] }, [0, 0.2, -0.14], [0, -0.42]);
    return { keys: arc(g, { ecc: 'BA', holdA: 0.04, holdB: 0.1 }), frames: { hL: 'w', hR: 'w' }, period: 1.2, cam: { az: 30, el: 20 }, props: [MAT] };
  },
  // hips held up, the heels slide away until the legs are nearly straight, then curl back in
  slide() {
    const g = (s) => pin({ rot: [lerp(-140, -112, s), 0, 0], spine: [lerp(34, 14, s), 0, 0], neck: [lerp(32, 22, s), 0, 0], fL: [0.13, 0.075, lerp(0.45, 0.66, s)], kL: [0.1, 0, 1], ground: lerp(1, 0, s), pitch: lerp(0, -30, s), hL: [0.3, 0.05, -0.04], eL: [1, 0, 0] }, [0, 0.2, -0.14], [0, -0.42]);
    return { keys: arc(g, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, period: 3.6, cam: { az: 75 }, props: [MAT] };
  },
  // figure-4 bridge: one ankle crossed over the other knee, the hips drive up on one leg
  figure4(params) {
    const r = PATTERNS.glute_bridge({ ...params, variant: undefined, unilateral: false });
    const keys = r.keys.map((k) => ({ ...k, p: { ...k.p, fR: [-0.04, 0.36, 0.24], kR: [-1, 0.2, 0.3], ground: [1, 0] } }));
    keys.tempo = r.keys.tempo;
    return { ...r, keys, frames: { ...r.frames, fR: 'p' }, cam: { az: 40, el: 22 } };
  },
  // shoulder bridge pose (setu bandhasana): up, then held tall with the hands clasped under the back
  pose() {
    const A = pin({ rot: [-142, 0, 0], spine: [34, 0, 0], neck: [34, 0, 0], fL: [0.13, 0.075, 0.4], kL: [0.1, 0, 1], hL: [0.08, 0.05, 0.02], eL: [1, 0, 0] }, [0, 0.2, -0.14], [0, -0.42]);
    const B = { ...A, root: add(A.root, [0, 0.012, 0]) };
    return { keys: rep(A, B, { holdA: 0.28, holdB: 0.28 }), frames: { hL: 'w', hR: 'w' }, period: 5, cam: { az: 60, el: 16 }, props: [MAT] };
  },
});

// face-down floor work (deadlift, position lying): what the arms do while the chest is up
const PRONE = { root: [0, 0.14, 0], rot: [90, 0, 0], ground: 0 };
Object.assign(DEADLIFT_V, {
  // superman row: chest and arms up, the arms pull from overhead back into a W by the ribs, then reach again
  superman_row() {
    const f = (s) => ({ ...PRONE, spine: [-22, 0, 0], neck: [-18, 0, 0], ...arm(lerp(168, 20, s), lerp(14, 58, s), lerp(8, 110, s), [1, 0, 0]), ...leg(-8, 4) });
    return { keys: arc(f, { ecc: 'BA' }), frames: { fL: 'p', fR: 'p' }, period: 3, cam: { az: 55, el: 16 }, props: [['mat', { z0: -0.95, z1: 1.3 }]] };
  },
  // swan: hands under the shoulders press the chest up into a back bend, the legs stay long on the mat
  swan() { return PLANK_VARIANTS.cobra(); },
  // prone back extension: fingertips at the temples, only the chest lifts
  floor_ext() {
    const f = (s) => ({ ...PRONE, spine: [-30 * s, 0, 0], neck: [-6 - 12 * s, 0, 0], hL: [0.24, 0.46, 0.08], eL: [1, 0, -0.2], ...legBoth(leg(-2, 4), leg(-2, 4)), pitch: 80 });
    return { keys: arc(f, { ecc: 'BA', holdB: 0.14 }), frames: { fL: 'p', fR: 'p' }, cam: { az: 70, el: 12 }, props: [['mat', { z0: -0.95, z1: 1.3 }]] };
  },
  // superman with a twist: chest up, it turns to one side, down, then the other
  superman_twist() {
    const N = { ...PRONE, spine: [-4, 0, 0], neck: [-8, 0, 0], hL: [0.24, 0.46, 0.08], eL: [1, 0, -0.2], ...legBoth(leg(-2, 4), leg(-2, 4)), pitch: 80 };
    const up = (y) => ({ ...N, spine: [-24, y, 0], neck: [-16, y * 0.6, 0] });
    return { ...alternate(N, up(26), up(-26), { hold: 0.08, period: 4.4 }), frames: { fL: 'p', fR: 'p' }, cam: { az: 40, el: 20 }, props: [['mat', { z0: -0.95, z1: 1.3 }]] };
  },
});

Object.assign(RUN_V, {
  // quick feet: tiny, very fast steps on the balls of the feet, knees soft, arms ready
  quick_feet() {
    return gait([[0.03, 0.075, 0.4, 10], [0.01, 0.075, 0.4, 10], [-0.01, 0.09, 0.3, 15], [-0.03, 0.13, 0, 15], [-0.01, 0.15, 0, 10], [0.02, 0.13, 0, 10], [0.04, 0.1, 0.2, 10], [0.04, 0.08, 0.4, 10]],
      { hy: [0.76, 0.755, 0.76, 0.765, 0.76, 0.755, 0.76, 0.765], amp: 12, period: 0.36, lean: 10, bend: 80 });
  },
  // prancing / skipping: a bounce off the toes, knee lifted in front, light high arm swing
  prance() {
    return gait([[0.06, 0.075, 0.6, 10], [0.02, 0.075, 0.6, 10], [-0.03, 0.1, 0.4, 25], [-0.02, 0.22, 0, 30], [0.12, 0.32, 0, 20], [0.18, 0.28, 0, 10], [0.14, 0.16, 0, 10], [0.08, 0.09, 0.4, 10]],
      { hy: [0.82, 0.8, 0.83, 0.87, 0.86, 0.85, 0.84, 0.83], amp: 34, period: 0.8, lean: 3, bend: 75 });
  },
  // stair run: each foot steps high onto the next step, the body rising on it
  stair() {
    return gait([[0.12, 0.075, 1, 0], [0.04, 0.075, 1, 0], [-0.08, 0.09, 1, 15], [-0.12, 0.2, 0, 20], [0.0, 0.34, 0, 0], [0.16, 0.38, 0, -5], [0.22, 0.28, 0, -5], [0.18, 0.14, 0.5, 0]],
      { hy: [0.8, 0.8, 0.82, 0.84, 0.82, 0.8, 0.8, 0.8], amp: 30, period: 0.9, lean: 10, bend: 85 });
  },
  // half knee bends: small springy dips on both feet, arms swinging with them
  knee_bends() {
    const f = (s) => ({ ...squatAt(s, { p1: 12, y1: 0.68, w: 0.13, out: 10 }), ...arm(lerp(10, 40, s), 6, 20) });
    return { keys: arc(f, { ecc: 'AB', holdA: 0.04, holdB: 0.04 }), period: 1.1, cam: { az: 70 } };
  },
});

// standing stretches named for what they stretch
// both hands resting on top of the raised left leg's shin (world y, z), elbows out: the arms frame the leg, not hide it
const shinHands = (y, z) => ({ hL: [0.17, y, z], hR: [0.03, y, z], eL: [1, -0.4, 0], eR: [-1, -0.4, 0] });
const SHIN_FR = { hL: 'w', hR: 'w' };
const HAM_BOX = ['box', { h: 0.45, w: 0.4, d: 0.3, z: 0.66 }];
Object.assign(STRETCH_KINDS, {
  // standing, one arm overhead: the trunk bends sideways away from it
  side_bend() {
    const a = arm(10, 168, 18, [-1, 0, 0]), A = { ...STAND, fL: [0.15, 0.075, 0.01], ...a, hR: [-0.22, -0.2, 0.06], eR: [-1, -0.3, -0.3], spine: [0, 0, 10] };
    return { ...ease(A, { ...A, spine: [0, 0, 28], neck: [0, 0, 8] }), cam: { az: 5 } };
  },
  // standing, knees soft, arms folded in front at chest height: the upper body turns to look behind
  stand_twist() {
    const a = armsBoth(arm(84, 12, 100)), A = { ...STAND, fL: [0.15, 0.075, 0.01], ...a, spine: [0, 12, 0] };
    return { ...ease(A, { ...A, spine: [0, 40, 0], neck: [0, 26, 0] }), cam: { az: 20, el: 18 } };
  },
  // standing, hands on the low back: the chest lifts and the spine arches back
  stand_backbend() {
    const A = { ...STAND, ...armsBoth(arm(-40, 18, 60)), spine: [-8, 0, 0], neck: [-6, 0, 0] };
    return { ...ease(A, { ...A, root: [0, 0.83, 0.03], spine: [-26, 0, 0], neck: [-24, 0, 0] }), cam: { az: 80 } };
  },
  // standing, hands clasped and pushed forward: the upper back rounds and the shoulder blades spread
  reach_forward() {
    const A = { ...STAND, hL: [0.03, 0.2, 0.42], eL: [1, -0.4, 0], hR: [-0.03, 0.2, 0.42], eR: [-1, -0.4, 0], spine: [8, 0, 0] };
    return { ...ease(A, { ...A, spine: [26, 0, 0], neck: [24, 0, 0], hL: [0.03, 0.16, 0.45], hR: [-0.03, 0.16, 0.45] }), cam: { az: 60 } };
  },
  // one straight arm pulled across the chest by the other forearm
  cross_arm() {
    const A = { ...STAND, hL: [-0.2, 0.22, 0.24], eL: [0.4, -1, 0.2], hR: [-0.02, 0.16, 0.24], eR: [-1, -0.6, 0] };
    return { ...ease(A, { ...A, hL: [-0.25, 0.22, 0.21], hR: [-0.07, 0.17, 0.22] }), cam: { az: 30, el: 10 } };
  },
  // one elbow points at the ceiling, the hand dropping down the back; the other hand eases the elbow back
  overhead_tricep() {
    const a = arm(166, 14, 140, [-0.5, 0, -1]), A = { ...STAND, ...a, hR: [0.08, 0.6, 0.05], eR: [-1, 0.4, 0.3] };
    return { ...ease(A, { ...A, ...arm(172, 10, 148, [-0.5, 0, -1]), neck: [6, 0, 0] }), cam: { az: 40 } };
  },
  // one heel up on a box, leg straight: the chest folds forward over it
  leg_up_ham() {
    const A = { ...STAND, fL: [0.1, 0.51, 0.67], kL: [0, 1, 0.4], ...SUPPORT_R, ground: [0, 1], pitch: [-20, 0], rot: [10, 0, 0], ...shinHands(0.86, 0.26) };
    return { ...ease(A, { ...A, root: [0, 0.83, 0.03], rot: [44, 0, 0], spine: [18, 0, 0], neck: [-8, 0, 0], ...shinHands(0.72, 0.46) }), frames: SHIN_FR, cam: { az: -45, el: 12 }, props: [HAM_BOX] };
  },
  // one foot forward, heel down and toes up, back knee bent: the hips hinge back over the straight front leg
  heel_ham() {
    const A = { root: [0, 0.77, -0.06], rot: [12, 0, 0], neck: [-6, 0, 0], fL: [0.11, 0.075, 0.26], kL: [0.1, 0, 1], fR: [-0.11, 0.075, -0.2], kR: [-0.12, 0, 1], ground: [0.4, 1], pitch: [-25, 0], ...armsBoth(arm(30, 8, 10)) };
    return { ...ease(A, { ...A, root: [0, 0.72, -0.12], rot: [46, 0, 0], spine: [10, 0, 0], ...armsBoth(arm(64, 8, 8)) }), cam: { az: 85 } };
  },
  // standing, ankles crossed: fold forward and reach down past the shins
  crossed_fold() {
    const A = { ...STAND, root: [0, 0.8, -0.02], fL: [-0.05, 0.075, 0.02], fR: [0.05, 0.075, -0.02], kL: [0.1, 0, 1], kR: [-0.1, 0, 1], rot: [20, 0, 0], ...armsBoth(arm(40, 8, 8)) };
    return { ...ease(A, { ...A, root: [0, 0.76, -0.14], rot: [80, 0, 0], spine: [18, 0, 0], neck: [10, 0, 0], ...armsBoth(arm(100, 8, 6)) }), cam: { az: 70 } };
  },
});

// second pass over the crowded groups
Object.assign(LEG_VARIANTS, {
  // L-sit: sat with the hands pressing the floor beside the hips; the straight legs lift off and hold
  l_sit() {
    const f = (s) => ({ root: [0, lerp(0.14, 0.17, s), -0.04], rot: [lerp(0, -6, s), 0, 0], neck: [6, 0, 0], hL: [0.24, 0.1, -0.02], eL: [0.2, -0.2, -1], ...legBoth(leg(lerp(88, 104, s), 4), leg(lerp(88, 104, s), 4)), ground: 0, pitch: 0 });
    return { keys: arc(f, { ecc: 'BA', holdB: 0.3 }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, period: 4, cam: { az: 70, el: 10 }, props: LIE_MAT };
  },
  // the hundred: head and shoulders curled up, legs long at 45, the straight arms pump small and fast by the hips
  hundred() {
    const n = 8, poses = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI; poses.push({ ...LIE, spine: [24, 0, 0], neck: [24, 0, 0], ...arm(36 + 7 * Math.sin(a), 10, 4), ...legBoth(leg(48, 4), leg(48, 4)), ground: 0 }); }
    return { keys: loop(poses), frames: { fL: 'p', fR: 'p' }, period: 1, cam: { az: 70, el: 14 }, props: LIE_MAT };
  },
  // dragon flag: shoulders on the floor, hands gripping behind the head; the whole straight body rises and lowers slowly
  dragon_flag() {
    const f = (s) => pin({ rot: [lerp(-96, -150, s), 0, 0], neck: [lerp(14, 40, s), 0, 0], ...arm(172, 14, 60), ...legBoth(leg(4, 4), leg(4, 4)), ground: 0 }, [0, 0.2, -0.14], [0, -0.42]);
    return { keys: arc(f, { ecc: 'BA', holdB: 0.1 }), frames: { fL: 'p', fR: 'p' }, period: 4.4, cam: { az: 80, el: 10 }, props: LIE_MAT };
  },
  // on the back, legs in a tabletop: one heel at a time lowers to tap the floor
  heel_tap() {
    const N = { ...LIE, ...LIE_ARMS, ...legBoth(leg(90, 90), leg(90, 90)), ground: 0 };
    return { ...alternate(N, { ...N, ...leg(46, 96) }, { ...N, ...legR(leg(46, 96)) }, { hold: 0.05, period: 3 }), frames: LIE_FR, cam: { az: 70, el: 14 }, props: LIE_MAT };
  },
  // rollover: straight legs swing up and over until the toes reach toward the floor behind the head, then roll back
  rollover() {
    const f = (s) => ({ ...pin({ ...LIE, rot: [lerp(-92, -158, s), 0, 0], spine: [lerp(0, 24, s), 0, 0], neck: [lerp(11, 40, s), 0, 0], ...legBoth(leg(lerp(10, 104, s), 4), leg(lerp(10, 104, s), 4)), ground: 0 }, [0, 0.2, -0.14], [0, -0.42]), hL: [0.24, 0.05, -0.2], eL: [1, 0, 0] });
    return { keys: arc(f, { ecc: 'BA', holdB: 0.1 }), frames: LIE_FR, period: 4.4, cam: { az: 85, el: 10 }, props: LIE_MAT };
  },
  // on the back, both legs pedal a bicycle in the air
  cycle() {
    const n = 8, poses = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI; poses.push({ ...LIE, ...LIE_ARMS, ...legBoth(leg(70 + 22 * Math.sin(a), 60 + 40 * Math.sin(a)), leg(70 - 22 * Math.sin(a), 60 - 40 * Math.sin(a))), ground: 0 }); }
    return { keys: loop(poses), frames: LIE_FR, period: 1.6, cam: { az: 70, el: 14 }, props: LIE_MAT };
  },
  // propped on straight arms between parallel bars (captain's chair): the straight legs lift to level
  captain() {
    const f = (s) => ({ root: [0, 1.17, -0.02], rot: [lerp(4, -6, s), 0, 0], hL: [0.27, 1.16, 0.02], eL: [0.1, -0.2, -1], ...legBoth(leg(lerp(4, 90, s), 6), leg(lerp(4, 90, s), 6)), ground: 0, pitch: 0 });
    return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 60 }, props: [['dipBars', { y: 1.12 }]] };
  },
});
Object.assign(CRUNCH_VARIANTS, { dragon_flag() { return LEG_VARIANTS.dragon_flag(); } });

Object.assign(PUSH_VARIANTS, {
  // a push-up, then at the top one knee drives forward under the chest; the other side on the next rep
  knee_drive() {
    const { f } = pushRep({}), T = { ...f(0), fR: mir(f(0).fL) }, B = { ...f(1), fR: mir(f(1).fL) };
    const KL = { ...T, fL: [0.16, 0.3, -0.18], kL: [0.2, 0, 1], ground: [0, 1] }, KR = { ...T, fR: [-0.16, 0.3, -0.18], kR: [-0.2, 0, 1], ground: [1, 0] };
    return { keys: [{ t: 0, p: T }, { t: 0.14, p: B }, { t: 0.26, p: T }, { t: 0.38, p: KL }, { t: 0.5, p: T }, { t: 0.64, p: B }, { t: 0.76, p: T }, { t: 0.88, p: KR }], frames: { hL: 'w', hR: 'w' }, period: 4.4, cam: { az: 60, el: 10 }, props: PUSH_MAT };
  },
  // lower to the bottom of the push-up (chaturanga, an isometric hold) and hold there, elbows by the ribs
  hold_low() {
    const { f } = pushRep({ sy1: 0.3, eL: [0.2, -0.3, -1] });
    return { keys: arc(f, { ecc: 'AB', holdA: 0.12, holdB: 0.42 }), frames: { hL: 'w', hR: 'w' }, period: 5, cam: { az: 75 }, props: PUSH_MAT };
  },
  // hand-release: down to the floor, the hands lift and reach out wide, then back and press up
  release() {
    const { f, hz } = pushRep({ sy1: 0.2 }), B = f(1), R = { ...B, hL: [0.5, 0.12, hz + 0.08], eL: [0.2, 1, 0] };
    return { keys: [{ t: 0, p: f(0) }, { t: 0.1, p: f(0) }, { t: 0.26, stop: false, p: f(0.6) }, { t: 0.38, p: B }, { t: 0.5, p: R }, { t: 0.62, p: B }, { t: 0.82, stop: false, p: f(0.5) }], frames: { hL: 'w', hR: 'w' }, period: 3.4, cam: { az: 40, el: 20 }, props: PUSH_MAT };
  },
});

Object.assign(SQUAT_VARIANTS, {
  // heels raised on a wedge: an upright torso and the knees travel far forward over the toes
  heel_elevated() {
    const f = (s) => ({ ...squatAt(s, { w: 0.14, out: 10, p1: 14, y1: 0.4, fwd: 0.09 }), ...GOBLET });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 75 }, props: [['box', { h: 0.05, w: 0.5, d: 0.12, z: -0.07 }]] };
  },
  // chair pose: sit back into a half squat, arms reaching up alongside the ears, and hold
  chair_pose() {
    const A = { ...squatAt(0.45, { p1: 40 }), ...arm(168, 8, 4) }, B = { ...squatAt(0.6, { p1: 40 }), ...arm(172, 6, 4) };
    return { ...ease(A, B), cam: { az: 75 } };
  },
  // squat down and turn the chest to one side at the bottom, then the other on the next rep
  twist() {
    const M = { ...squatAt(0, {}), ...arm(80, 8, 60) };
    return { ...bothSides(M, (s) => ({ ...squatAt(s, {}), ...arm(80, 8, 60), spine: [0, 34 * s, 0], neck: [0, 12 * s, 0] }), { period: 4.4 }), cam: { az: 50, el: 12 } };
  },
  // step-down: standing on a box on one leg, the free heel lowers to tap the floor in front, then back up
  step_down() {
    // the free foot hangs just clear of the box's front edge and reaches down past it to the floor
    const f = (s) => ({ root: [0, lerp(1.0, 0.75, s), lerp(0, -0.08, s)], rot: [lerp(2, 26, s), 0, 0], neck: [lerp(-2, -12, s), 0, 0], fL: [0.08, 0.225, 0], kL: [0.1, 0, 1], fR: lerp3([-0.1, 0.26, 0.12], [-0.1, 0.075, 0.22], s), kR: [-0.1, 0, 1], ground: [1, 0], ...arm(lerp(10, 70, s), 6, 10) });
    return { keys: arc(f, { ecc: 'AB' }), cam: { az: 75 }, props: [['box', { h: 0.15, w: 0.45, d: 0.34, z: -0.13 }]] };
  },
});

Object.assign(RUN_V, {
  // agility ladder / dot drill: quick in-in-out-out steps, light on the toes
  ladder() {
    const poses = [], X = [0.1, 0.1, 0.3, 0.3], Z = [0.12, 0.12, -0.05, -0.05];
    for (let i = 0; i < 8; i++) {
      const L = i % 4, R = (i + 1) % 4, liftL = i % 2 === 0, root = [0, 0.77, 0.03];
      poses.push({ root, rot: [12, 0, 0], neck: [-10, 0, 0], fL: [X[L], liftL ? 0.14 : 0.075, Z[L]], fR: [-X[R], liftL ? 0.075 : 0.14, Z[R]], kL: [0.2, 0, 1], kR: [-0.2, 0, 1], ground: liftL ? [0.3, 1] : [1, 0.3], ...arm(30, 12, 80) });
    }
    return { keys: loop(poses), period: 1.3, cam: { az: 30, el: 18 } };
  },
  // running backwards: short strides, the toes reaching back first, a slight lean forward
  backward() {
    const r = RUN_V.sprint(), keys = r.keys.map((k) => ({ ...k, t: k.t === 0 ? 0 : 1 - k.t, p: { ...k.p } })).sort((a, b) => a.t - b.t);
    for (const k of keys) { k.p.root = [k.p.root[0], k.p.root[1], k.p.root[2]]; k.p.rot = [4, 0, 0]; }
    return { ...r, keys, period: 0.9 };
  },
});

Object.assign(PLANK_VARIANTS, {
  // bear plank: on hands and toes, knees hovering a hand's width off the floor
  bear() {
    const A = { ...QUAD, root: [0, 0.495, -0.02], ...legBoth(leg(90, 98), leg(90, 98)), pitch: 30 };
    return { ...breathe(A, 0.015), frames: QUAD_FR, cam: { az: 70, el: 10 }, props: QUAD_MAT };
  },
  // forearm plank: the hips roll down toward the floor on one side, then the other
  hip_roll() {
    const N = { ...FOREARM, fR: mir(FOREARM.fL) }, S = (s) => ({ ...N, rot: [N.rot[0], 0, -16 * s], root: add(N.root, [0, -0.02 * s, 0]) });
    return { ...bothSides(N, S, { period: 3.6 }), frames: { hL: 'w', hR: 'w' }, cam: { az: 20, el: 24 }, props: PUSH_MAT };
  },
  // straight-arm plank: one foot steps out to the side and taps, then back; the other foot
  chaturanga() { return PUSH_VARIANTS.hold_low(); },
  step_out() {
    const N = { ...PUSH_TOP, fR: mir(PUSH_TOP.fL) };
    return { ...alternate(N, { ...N, fL: [0.38, 0.11, -0.6], kL: [0.4, 0, 1] }, { ...N, fR: [-0.38, 0.11, -0.6], kR: [-0.4, 0, 1] }, { hold: 0.06, period: 2.4 }), frames: { hL: 'w', hR: 'w' }, cam: { az: 30, el: 20 }, props: PUSH_MAT };
  },
});

Object.assign(SIDEPLANK_V, {
  // side plank crunch: the top knee and the chest come together in front, then the body long again
  crunch() { const A = sideBase(), B = { ...A, fR: [-0.4, 0.42, 0.32], kR: [0, 0, 1], spine: [22, 0, 0] }; return { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'w', hR: 'p' }, period: 2.8, cam: { az: 20, el: 14 }, props: SP_MAT }; },
  // side plank rotation: the hips stay up as the chest turns down toward the floor and back open
  rotate() { const A = sideBase(), B = { ...A, rot: [30, 0, -76], spine: [0, 0, 0], neck: [10, 0, 10] }; return { keys: rep(A, B, { ecc: 'BA' }), frames: { hL: 'w', hR: 'p' }, period: 3, cam: { az: 20, el: 18 }, props: SP_MAT }; },
});

Object.assign(DIP_V, {
  // bench dips (hands on a bench behind, heels on the floor)
  bench(params) { return PATTERNS.dip({ ...params, variant: undefined, position: 'seated' }); },
  // bench dips with the feet up on a second bench in front
  bench_feet_up() {
    const A = { root: [0, 0.48, 0.13], fL: [0.12, 0.47, 0.78], kL: [0.1, 0, 1], ground: 0, pitch: -20, hL: [0.21, 0.45, -0.1], eL: [0.1, -0.2, -1], neck: [-5, 0, 0] };
    const B = { ...A, root: [0, 0.27, 0.15] };
    return { keys: rep(A, B, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, props: [['crossBench', { y: 0.42, z: -0.2, d: 0.3 }], ['crossBench', { y: 0.42, z: 0.8, d: 0.3 }]], cam: { az: 70 } };
  },
  // chest dip: the torso leans well forward and the elbows flare as the body sinks deep
  chest() {
    const legs = leg(-5, 85);
    const A = { root: [0, 1.17, -0.04], rot: [20, 0, 0], hL: [0.3, 1.16, 0.02], ...legs, ground: 0, pitch: 20, eL: [1, -0.2, -0.6] };
    const B = { ...A, root: [0, 0.84, -0.06], rot: [42, 0, 0] };
    return { keys: rep(A, B, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, cam: { az: 60 }, props: [['dipBars', { y: 1.12 }]] };
  },
  // straight arms on the bars, only the shoulders sink and press back up (scapula dips), or a hold at the top
  scapula() {
    const legs = leg(-5, 85);
    const A = { root: [0, 1.15, -0.02], rot: [6, 0, 0], hL: [0.27, 1.16, 0.02], ...legs, ground: 0, pitch: 20, eL: [0.1, -0.2, -1] };
    return { keys: rep(A, { ...A, root: [0, 1.09, -0.02] }, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, period: 2.2, cam: { az: 60 }, props: [['dipBars', { y: 1.12 }]] };
  },
});

// martial-arts kicks from a guard, each with its own chamber and line (front_kick is the snap kick above)
function kick(C, K, { lean = -4, period = 2.8, cam = { az: 70 } } = {}) {
  const guard = arm(28, 14, 128), g = { ...guard, hR: mir(guard.hL), eR: mir(guard.eL) };
  const base = { ...STAND, ...g, rot: [lean, 0, 0], ...SUPPORT_R, fR: [-0.11, 0.075, -0.06] };
  const A = { ...base, ...leg(0, 4), ground: [1, 1] };
  const c = { ...base, ...C, ground: [0, 1] }, k = { ...base, ...K, ground: [0, 1] };
  return { keys: [{ t: 0, p: A }, { t: 0.1, p: A }, { t: 0.34, stop: false, p: c }, { t: 0.5, p: k }, { t: 0.57, p: k }, { t: 0.72, stop: false, p: c }, { t: 0.92, p: A }], frames: { fL: 'p' }, period, cam };
}
Object.assign(LEG_VARIANTS, {
  // side kick: the knee chambers up and across, the trunk tips away and the heel drives out to the side
  side_kick() { return kick({ ...leg(70, 110, 30), rot: [0, 0, 8] }, { ...leg(20, 6, 70), rot: [0, 0, 26], pitch: [-10, 0] }, { cam: { az: 5 } }); },
  // roundhouse: the hip turns over, the knee chambers out to the side and the shin whips round at waist height
  roundhouse() { return kick({ ...leg(60, 110, 45), rot: [0, -20, 6] }, { ...leg(62, 10, 52), rot: [0, -34, 14] }, { cam: { az: 30, el: 10 } }); },
  // axe kick: the straight leg swings high in front and chops straight down
  axe() { return kick({ ...leg(60, 6, 18) }, { ...leg(96, 4, 6), rot: [-10, 0, 0] }, { period: 2.4 }); },
  // back kick: the trunk folds forward as the heel drives straight back
  back_kick() { return kick({ ...leg(60, 112), rot: [10, 0, 0] }, { ...leg(-34, 8), rot: [34, 0, 0], neck: [-24, 0, 0], pitch: [30, 0] }, { cam: { az: 85 } }); },
  // knee strike: the hands pull down as the knee drives up hard
  knee_strike() { return kick({ ...leg(50, 90) }, { ...leg(100, 120), rot: [-10, 0, 0], ...armsBoth(arm(60, 10, 60)) }, { period: 2 }); },
});

// ---------- equipment-specific bases: balls under the hands or feet, bars overhead, rings on straps, a box to drop from ----------
// Gymnastic rings on straps from a beam overhead: { props, held, lines } for rings at the hands, the straps from `top` (world).
function ringsFrom(tops, axis = 'x') {
  const xs = tops.map((t) => Math.abs(t[0])), y = tops[0][1], z = tops[0][2];
  return { props: [['pullupBar', { y, z, x: Math.max(0.62, ...xs.map((x) => x + 0.25)) }]],
    held: ['handL', 'handR'].map((node, i) => ({ name: 'ring', node, axis, grav: true, aim: tops[i] })),
    lines: ['handL', 'handR'].map((to, i) => ({ kind: 'strap', from: tops[i], to })) };
}
const RING_TOP = 2.4;
// Leaning back on the heels under rings (ring rows, ring face pulls, rear flys, curls): the straight body turns
// about the heels from al0 (low, arms long up the straps) to al1 as the arms (chest frame, f(s)) do their work.
function ringLean(f, { al0 = 38, al1 = 52, hz = 0.62, ecc = 'BA' } = {}) {
  const body = (al) => ({ root: [0, 0.075 + 0.77 * sin(al), hz - 0.77 * cos(al)], rot: [al - 90, 0, 0], neck: [6, 0, 0], fL: [0.11, 0.075, hz], kL: [0, 0, 1], ground: 0, pitch: -50 });
  const g = (s) => ({ ...body(lerp(al0, al1, s)), ...f(s) });
  // the straps run on from where the hands start, up the line of the arms, to the beam
  const P0 = g(0), sh = chestW(P0, SH), h0 = chestW(P0, P0.hL), d = unit(add(h0, mul([sh[0], sh[1], sh[2]], -1)));
  const k = (RING_TOP - h0[1]) / Math.max(0.3, d[1]), top = [Math.max(0.2, h0[0] + d[0] * k), RING_TOP, h0[2] + d[2] * k];
  return { keys: arc(g, { ecc }), cam: { az: 70, el: 8 }, ...ringsFrom([top, mir(top)]) };
}
// Hanging from a pull-up bar, the body turned `rot` (0 hanging, -90 face up level: a front lever, +90 face down: a
// back lever); the shoulders sit `phi` deg off plumb below the hands (toward the feet), the arms straight.
const LEVER_Z = 0.04;
function onBar(P, phi, back = false) {
  const d = 0.49, sh = [BAR_Y - d * cos(phi), LEVER_Z + (back ? 1 : -1) * d * sin(phi)];
  return { ...pin(P, SH, sh), hL: [0.3, BAR_Y, LEVER_Z], eL: [1, -0.3, 0.25], ground: 0, pitch: 0 };
}
const BAR_PROP = ['pullupBar', { y: BAR_Y, z: LEVER_Z }];
const LEVER_FR = { hL: 'w', hR: 'w', fL: 'p', fR: 'p' };
const lever = (legs, rot = -90, phi = 24, spine = 0) => onBar({ rot: [rot, 0, 0], spine: [spine, 0, 0], neck: [rot < 0 ? 4 : -10, 0, 0], ...legBoth(legs, legs) }, phi, rot > 0);
Object.assign(PLANK_VARIANTS, {
  // front lever: straight arms on the bar, the whole body held level and face up beneath it
  front_lever() { return { ...breathe(lever(leg(2, 4)), 0.008), frames: LEVER_FR, cam: { az: 85, el: 6 }, props: [BAR_PROP] }; },
  // tuck front lever: the back level under the bar, knees pulled into the chest
  lever_tuck() { return { ...breathe(lever(leg(128, 140), -86, 22, -10), 0.008), frames: LEVER_FR, cam: { az: 85, el: 6 }, props: [BAR_PROP] }; },
  // advanced tuck: the back flat and level, thighs at a right angle to it, knees bent
  lever_adv_tuck() { return { ...breathe(lever(leg(92, 96), -90, 24), 0.008), frames: LEVER_FR, cam: { az: 85, el: 6 }, props: [BAR_PROP] }; },
  // front lever raise: from a dead hang the straight body swings up to level under the bar, and lowers again
  lever_raise() {
    const f = (s) => lever(leg(2, 4), lerp(0, -90, s), lerp(0, 24, s));
    return { keys: arc(f, { ecc: 'BA', holdB: 0.16 }), frames: LEVER_FR, period: 4.6, cam: { az: 85, el: 6 }, props: [BAR_PROP] };
  },
  // back lever: face down and level under the bar, the straight arms reaching back behind to it
  back_lever() { return { ...breathe({ ...lever(leg(2, 4), 90, 40), eL: [1, 0.2, -0.4] }, 0.008), frames: LEVER_FR, cam: { az: 85, el: 6 }, props: [BAR_PROP] }; },
});
// L-sit on a bar: hanging on straight arms, the straight legs held level in front, the hips bent to a right angle
const lSitFloor = LEG_VARIANTS.l_sit;
LEG_VARIANTS.l_sit = (params = {}) => {
  if (params.position !== 'hanging') return lSitFloor(params);
  const f = (s) => ({ ...HANG, ...legBoth(leg(lerp(84, 92, s), 4), leg(lerp(84, 92, s), 4)), rot: [lerp(-4, -8, s), 0, 0], pitch: 0 });
  return { keys: arc(f, { ecc: 'BA', holdB: 0.3 }), frames: LEVER_FR, period: 4.4, cam: { az: 80, el: 6 }, props: [['pullupBar', { y: BAR_Y, z: 0.04 }]] };
};

// Push-ups on a ball: hands on a stability ball, a medicine ball or a BOSU dome (one hand on it for the one-arm
// versions), or the feet on a stability ball behind. The ball is drawn where the hands or feet press on it.
const ROLL = 0.6;
function ballPush(params) {
  const k = kind(params.equipment), eq = String(params.equipment || '');
  const feet = params.variant === 'decline' || params.variant === 'pike';
  if (feet) {
    const r = 0.27, z0 = -0.63;
    if (params.variant === 'pike') { // feet on the ball, hips piked high over the hands, the head lowers between them
      const fz = -0.16, fy = 0.6 + 0.075;
      const f = (s) => ({ root: [0, lerp(0.93, 0.86, s), lerp(0.4, 0.44, s)], rot: [lerp(146, 160, s), 0, 0], neck: [lerp(-10, -26, s), 0, 0], hL: [0.24, 0.05, 0.74], eL: [1, -0.2, -0.4], fL: [0.11, fy, fz], kL: [0, -0.4, 1], ground: 0.3, pitch: 10 });
      return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 85, el: 8 }, props: [['ball', { c: [0, 0.3, fz - 0.02], r: 0.3 }], ['mat', { z0: 0.3, z1: 1.05 }]] };
    }
    const fy = 0.58, { f } = pushRep({ fy, sy0: 0.53, sy1: 0.25 }); // shins on the ball, the body slopes down to the hands
    return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [['ball', { c: [0, r + 0.005, z0 + 0.15], r }]] };
  }
  // hands on the ball: its top (or the points on it under the hands) sets the hand height
  const bosu = /bosu/.test(eq), med = k === 'medball';
  const r = med ? 0.12 : bosu ? 0.32 : 0.28, cy = bosu ? -0.1 : r;
  if (params.unilateral && med) { // one hand on the medicine ball, the other on the floor wide of it
    const hx = 0.27, top = cy + r, { f, hz } = pushRep({ hx, hy: top / 2, sy0: 0.42, sy1: 0.24 });
    const g = (s) => { const P = f(s); return { ...P, rot: [P.rot[0], 0, ROLL * Math.atan2(top, 2 * hx) / D], hL: [hx, top + 0.05, hz], hR: [-hx, 0.05, hz] }; };
    return { keys: arc(g, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 40, el: 14 }, props: [['ball', { c: [hx, cy, hz], r }], ['mat', { z0: -0.85, z1: 0.3 }]] };
  }
  // a stability ball sits under the chest, so the hips stay clear of it as the chest comes down to it
  const hx = med ? 0.085 : params.variant === 'close' ? 0.14 : bosu ? 0.2 : 0.2, fwd = !med && !bosu ? 0.12 : 0;
  const hy = cy + Math.sqrt(r * r - hx * hx), rr = pushRep({ hx, hy, sy0: 0.55, sy1: med ? 0.3 : bosu ? 0.27 : 0.3, eL: hx < 0.15 ? [0.3, -0.3, -1] : [0.7, -0.3, -0.7] }), hz = rr.hz + fwd;
  const f = (s) => ({ ...rr.f(s), hL: [hx, hy + 0.05, hz] });
  return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [['ball', { c: [0, cy, hz], r }], ['mat', { z0: -0.85, z1: 0.3 }]] };
}
const pushBase = PATTERNS.push_up;
PATTERNS.push_up = (params = {}) => {
  const k = kind(params.equipment);
  if ((params.support === 'ball' || k === 'ball' || k === 'medball') && params.variant !== 'plyo') return ballPush(params);
  return pushBase(params);
};

// Ring work: rows, flys, face pulls, rear flys and curls on rings hang from straps, never from a post.
const flyBase = PATTERNS.chest_fly, rearBase = PATTERNS.rear_delt_fly, rowBase = PATTERNS.bent_over_row, curlBase = PATTERNS.biceps_curl;
const RING = (p) => kind(p.equipment) === 'suspension';
// ring fly: in a push-up position on the rings, the straight arms open wide and the chest sinks between them
PATTERNS.chest_fly = (params = {}) => {
  if (!RING(params)) return flyBase(params);
  const z0 = -0.6, hz = 0.18, top = [0.22, RING_TOP, hz];
  const f = (s) => { const al = lerp(34, 26, s), w = lerp(0.22, 0.62, s); return { ...pushBody(al, { z0 }), hL: [w, lerp(0.55, 0.5, s) + 0.06 * s, hz + 0.05 * s], eL: [0.6, -0.2, -1] }; };
  return { keys: arc(f, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 40, el: 14 }, ...ringsFrom([top, mir(top)]) };
};
PATTERNS.rear_delt_fly = (params = {}) => {
  if (!RING(params)) return rearBase(params);
  const v = params.variant;
  if (v === 'face_pull') return ringLean((s) => arm(lerp(92, 30, s), lerp(10, 76, s), lerp(6, 104, s), [0, 1, lerp(0.6, 0.2, s)]), { al0: 40, al1: 54 });
  if (v === 'rear_row') return ringLean((s) => arm(lerp(88, 70, s), lerp(10, 80, s), lerp(6, 96, s), [0, 0, 1]), { al0: 40, al1: 54 });
  return ringLean((s) => arm(88, lerp(8, 84, s), 8, [-1, 0, 0.3]), { al0: 40, al1: 50 }); // reverse fly: arms open to a T
};
// ring rows: the straight body hangs back under the rings and pulls the chest up to them
PATTERNS.bent_over_row = (params = {}) => (RING(params) && (!params.variant || params.variant === 'standing') ? PATTERNS.pull_up({ ...params, variant: undefined, position: 'lying' }) : rowBase(params));
PATTERNS.biceps_curl = (params = {}) => (RING(params) && !params.variant ? ringLean((s) => arm(lerp(88, 100, s), 10, lerp(6, 128, s), [0, 1, 0]), { al0: 42, al1: 56 }) : curlBase(params));

// Depth jump: stand on a box, step off, land on the floor and spring straight back up (or forward, or stick
// the landing on one leg); then walk back and step up onto the box again.
function depthJump(mode = 'up') {
  const H = 0.42, BZ = -0.06, S0 = { ...STAND, ...DOWN };
  const at = (P, dz, dy = 0) => ({ ...P, root: [P.root[0], P.root[1] + dy, P.root[2] + dz], fL: [P.fL[0], P.fL[1] + dy, P.fL[2] + dz], ...(P.fR ? { fR: [P.fR[0], P.fR[1] + dy, P.fR[2] + dz] } : {}) });
  const onBox = { ...at(S0, 0, H), fR: [-0.11, H + 0.075, 0] };
  const LZ = 0.58; // where the feet land
  const lean = { ...onBox, root: [0, H + 0.8, 0.06], rot: [8, 0, 0], fL: [0.11, H + 0.2, 0.3], kL: [0.15, 0.3, 1], ground: [0, 1], pitch: [10, 30], ...arm(-20, 8, 14, J_IN) };
  const fall = { root: [0, H + 0.62, 0.36], rot: [4, 0, 0], fL: [0.11, 0.34, 0.5], fR: [-0.11, 0.3, 0.46], kL: [0.15, 0.3, 1], ground: 0, pitch: [10, 10], ...arm(30, 10, 20, J_IN) };
  const K = PATTERNS.jump({}).keys, land = at(K[8].p, LZ), deep = { ...at(K[2].p, LZ), fR: [-0.12, 0.075, LZ + 0.01] };
  const keys = [{ t: 0, p: onBox }, { t: 0.08, p: onBox }, { t: 0.17, stop: false, p: lean }, { t: 0.24, stop: false, p: fall }, { t: 0.3, p: deep }];
  let t;
  if (mode === 'stick') { // lands on one leg, the other foot held off the floor behind, and holds
    const one = { ...deep, root: [0.06, 0.66, LZ - 0.12], rot: [24, 0, 0], fL: [0.1, 0.075, LZ + 0.01], fR: [-0.1, 0.32, LZ - 0.34], kR: [-0.12, 0, 1], ground: [1, 0], pitch: [0, 20] };
    keys[4] = { t: 0.3, p: one }; keys.push({ t: 0.48, p: one }, { t: 0.56, p: at(S0, LZ) });
    t = 0.56;
  } else {
    const dz = mode === 'broad' ? 0.5 : 0;
    const up = [K[4].p, K[5].p, K[6].p, K[7].p].map((P, i) => at(P, LZ + dz * (i + 1) / 5));
    keys.push({ t: 0.36, stop: false, p: up[0] }, { t: 0.41, stop: false, p: up[1] }, { t: 0.47, stop: false, p: up[2] }, { t: 0.52, stop: false, p: up[3] }, { t: 0.57, p: at(K[8].p, LZ + dz) }, { t: 0.62, p: at(K[8].p, LZ + dz) }, { t: 0.68, p: at(S0, LZ + dz) });
    t = 0.68;
  }
  // walk back to the box, then step up onto it backwards, one foot then the other
  const edge = BZ + 0.36, w = { ...S0, root: [0, 0.83, edge + 0.04], fL: [0.11, 0.075, edge + 0.04], fR: [-0.11, 0.075, edge + 0.04] };
  const up1 = { ...w, root: [0, 0.86, edge - 0.04], rot: [10, 0, 0], fR: [-0.11, H + 0.075, 0], kR: [-0.12, 0.4, 1], ground: [1, 1] };
  const up2 = { ...onBox, root: [0, H + 0.74, 0.04], rot: [12, 0, 0], fL: [0.11, H + 0.16, 0.12], ground: [0, 1] };
  keys.push({ t: t + (1 - t) * 0.35, p: w }, { t: t + (1 - t) * 0.6, stop: false, p: up1 }, { t: t + (1 - t) * 0.8, stop: false, p: up2 }, { t: 0.995, p: onBox });
  return { keys, period: 5.2, cam: { az: 80 }, props: [['box', { h: H, z: BZ, w: 0.6, d: 0.45 }]] };
}
Object.assign(JUMP_V, { depth() { return depthJump('up'); }, depth_broad() { return depthJump('broad'); }, depth_stick() { return depthJump('stick'); } });

// Twists on a stability ball: sat upright on it, lying back over it with the hips up, face down with the shins
// on it, or on the back with the calves on it; the trunk (or the legs) turn side to side.
Object.assign(TWIST_VARIANTS, {
  // sat tall on the ball, feet flat, the trunk turns from side to side (a bar across the back turns with it)
  ball_seat(params) {
    const k = kind(params.equipment), bar = HEAVY(k);
    const r = 0.28, A = { root: [0, 2 * r + 0.135, -0.02], neck: [0, 0, 0], fL: [0.17, 0.075, 0.36], kL: [0.2, 0.2, 1], ground: 0, ...(bar ? ON_BACK : { hL: [0.05, 0.06, 0.34], eL: [0.6, -1, 0] }), spine: [0, 38, 0] };
    const B = { ...A, spine: [0, -38, 0] };
    return { keys: rep(A, B), period: 3, cam: { az: 30, el: 14 }, props: [['ball', { c: [0, r, -0.02], r }]], ...(bar ? hold(k) : k === 'cable' || k === 'band' || k === 'ball' || k === 'none' ? {} : hold(k, { both: true })) };
  },
  // shoulders and upper back on the ball, hips up level with the knees, arms straight up: the trunk rolls side to side over it
  ball_bridge(params) {
    const k = kind(params.equipment);
    const A = { root: [0, 0.68, 0], rot: [-90, 0, 0], neck: [8, 0, 0], fL: [0.17, 0.075, 0.42], kL: [0.15, 0.3, 1], ground: 0, hL: [0.05, 0.24, 0.48], eL: [0.6, 0, 0], spine: [0, 30, 0] };
    const B = { ...A, spine: [0, -30, 0] };
    const back = chestW({ ...A, spine: [0, 0, 0] }, [0, 0.06, -0.1]), r = (back[1] - R_BALL_BACK) / 2; // the ball on the floor, its top under the shoulder blades
    return { keys: rep(A, B), period: 3.2, cam: { az: 40, el: 16 }, props: [['ball', { c: [0, r, back[2]], r }]],
      ...(k === 'cable' ? hold('cable', { both: true, attach: 'handle', anchor: [0.9, 0.8, 0.2] }) : SIDES(k) || k === 'medball' || k === 'plate' ? hold(k, { both: true }) : {}) };
  },
  // face down, hands on the floor and shins on the ball: the hips turn the legs to one side, then the other
  ball_prone() {
    const { f } = pushRep({ fy: 0.58, sy0: 0.55, sy1: 0.55 }), P = f(0);
    const S = (s) => ({ ...P, rot: [P.rot[0], 0, 16 * s], spine: [0, 0, -14 * s], fL: [0.1 + 0.05 * s, 0.58, -0.6], fR: [-0.1 + 0.05 * s, 0.58, -0.6] });
    return { ...bothSides(S(0), S, { hold: 0.05, period: 3.6 }), frames: { hL: 'w', hR: 'w' }, cam: { az: 40, el: 22 }, props: [['ball', { c: [0, 0.275, -0.48], r: 0.27 }]] };
  },
  // on the back, the calves on the ball: knees and ball roll to one side together, then to the other
  ball_knee_drop() {
    const M0 = { ...LIE, ...LIE_ARMS, ...legBoth(leg(80, 82), leg(80, 82)), ground: 0 };
    const S = (s) => ({ ...M0, ...legBoth(leg(80, 82, 30 * s), leg(80, 82, -30 * s)) });
    return { ...bothSides(M0, S, { hold: 0.04, period: 4.4 }), frames: LIE_FR, cam: { az: 15, el: 40 }, props: LIE_MAT, held: [{ name: 'swissball', node: 'feet', off: [0, -0.26, -0.08] }] };
  },
});
const R_BALL_BACK = 0.12;

// Hanging work that a floor movement would otherwise draw (a flutter kick, dead bug or hollow hold on the bar,
// an oblique knee raise): from the bar, with the legs doing the floor version's work.
const HANG_FR = { hL: 'w', hR: 'w', fL: 'p', fR: 'p' }, HANG_BAR = [['pullupBar', { y: BAR_Y, z: 0.04 }]];
function hangLegs(params) {
  const v = params.variant;
  if (v === 'flutter' || v === 'scissor' || v === 'alternate' || v === 'dead_bug') { // straight legs held up in front, kicking in turn
    const n = 8, poses = [], up = v === 'dead_bug' ? 70 : 40;
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI, d = 14 * Math.sin(a); poses.push({ ...HANG, ...legBoth(leg(up + d, v === 'dead_bug' ? 40 - d * 2 : 4), leg(up - d, v === 'dead_bug' ? 40 + d * 2 : 4)), rot: [-4, 0, 0], pitch: 0 }); }
    return { keys: loop(poses), frames: HANG_FR, period: v === 'dead_bug' ? 3.2 : 1.8, cam: { az: 70, el: 8 }, props: HANG_BAR };
  }
  if (v === 'hold' || v === 'hollow') return { ...breathe({ ...HANG, ...legBoth(leg(16, 4), leg(16, 4)), rot: [-6, 0, 0], spine: [8, 0, 0], pitch: 0 }, 0.006), frames: HANG_FR, cam: { az: 75, el: 8 }, props: HANG_BAR };
  return null;
}
const legRaiseBase = PATTERNS.leg_raise;
PATTERNS.leg_raise = (params = {}) => (params.position === 'hanging' && hangLegs(params)) || legRaiseBase(params);
// a hollow hold (or any plank) named as hanging: the hollow body hangs from the bar
const plankBase = PATTERNS.plank;
PATTERNS.plank = (params = {}) => (params.position === 'hanging' && !PLANK_VARIANTS[params.variant] ? hangLegs({ variant: 'hollow' }) : plankBase(params));
// a hanging oblique raise or side lean: the knees swing up to each side from the bar
const twistBase = PATTERNS.russian_twist;
PATTERNS.russian_twist = (params = {}) => (params.position === 'hanging' && !TWIST_VARIANTS[params.variant] ? LEG_VARIANTS.hang_oblique(params) : twistBase(params));

// Cable flyes lying on a flat bench: a low pulley on each side, the arms sweep up and together over the chest.
const flyRing = PATTERNS.chest_fly;
PATTERNS.chest_fly = (params = {}) => {
  if (kind(params.equipment) !== 'cable' || params.position !== 'lying' || params.variant) return flyRing(params);
  const f = (s) => ({ ...LIE_BENCH, ...arm(90, lerp(80, 8, s), 20, [-1, 0, 0.3]) });
  return { keys: arc(f, { ecc: 'BA' }), cam: { az: 50, el: 22 }, props: [FLAT_BENCH], ...hold('cable', { anchor: [0.95, 0.12, -0.1], attach: 'handle', axis: 'z', uni: params.unilateral }) };
};

// On a stability ball: sit-ups curl up over it, leg curls roll it in under the heels, rollouts and planks rest the
// forearms on it, a pull-in (jackknife) tucks the knees with the shins on it, a hyperextension lies over it.
const BALL = (p) => p.support === 'ball' || kind(p.equipment) === 'ball' && !/bosu/.test(String(p.equipment));
const sitBase = PATTERNS.sit_up;
PATTERNS.sit_up = (params = {}) => (BALL(params) && !params.variant ? CRUNCH_VARIANTS.ball(params) : sitBase(params));
const legCurlBase = PATTERNS.leg_curl;
PATTERNS.leg_curl = (params = {}) => {
  if (!BALL(params) || params.position === 'seated' || params.variant) return legCurlBase(params);
  // on the back, heels on the ball: hips bridged, the heels pull the ball in toward the hips and push it away
  const f = (s) => pin({ rot: [lerp(-106, -128, s), 0, 0], spine: [8 + 12 * s, 0, 0], neck: [lerp(18, 28, s), 0, 0], fL: [0.12, 0.47, lerp(0.66, 0.36, s)], kL: [0.1, 0, 1], ground: 0.4, hL: [0.3, 0.05, -0.04], eL: [1, 0, 0] }, [0, 0.2, -0.14], [0, -0.42]);
  return { keys: arc(f, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [MAT], held: [{ name: 'swissball', node: 'feet', off: [0, -0.25, 0.02] }] };
};
const plankHang = PATTERNS.plank;
PATTERNS.plank = (params = {}) => {
  if (!BALL(params) || params.position === 'hanging') return plankHang(params);
  const v = params.variant;
  if (v === 'rollout' || v === 'saw') { // kneeling (or on the toes), forearms on the ball: it rolls out ahead and back
    const knees = params.position === 'kneeling' || v === 'rollout';
    const f = (s) => { const th = lerp(20, 58, s), P = { root: [0, 0.07 + 0.39 * cos(th), 0.01 + 0.39 * sin(th)], rot: [lerp(66, 70, s), 0, 0], neck: [-12, 0, 0], fL: [0.11, 0.08, -0.34], kL: [0.1, -0.7, 1], ground: 0, pitch: 90 }; const sh = chestW(P, SH); return { ...P, hL: [0.12, 0.47, sh[2] + lerp(0.28, 0.4, s)], eL: [0.3, -1, -0.2] }; };
    void knees;
    return { keys: arc(f, { ecc: 'AB', holdB: 0.12 }), frames: { hL: 'w', hR: 'w' }, cam: { az: 80, el: 8 }, props: [['mat', { z0: -0.6, z1: 0.4 }]], held: [{ name: 'swissball', node: 'hands', off: [0, -0.24, 0.02], rot: [0, 0, 0] }] };
  }
  if (!v || v === 'high') { // forearm plank on the ball, the body one line to the toes
    const al = 24, P = plankAt(al, -0.7), sh = chestW(P, SH);
    return { ...breathe({ ...P, hL: [0.14, 0.47, sh[2] + 0.2], eL: [0.3, -1, -0.2] }), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, held: [{ name: 'swissball', node: 'hands', off: [0, -0.24, 0.02], rot: [0, 0, 0] }] };
  }
  return plankHang(params);
};
const crunchBase = PATTERNS.crunch;
PATTERNS.crunch = (params = {}) => {
  if (!BALL(params) || params.variant !== 'reverse') return crunchBase(params);
  // pull-in (jackknife) on the ball: hands on the floor, shins on the ball; the knees tuck in, rolling it forward
  const { f } = pushRep({ fy: 0.47, sy0: 0.55, sy1: 0.55 }), P = f(0);
  const g = (s) => ({ ...P, root: [0, P.root[1] + 0.12 * s, P.root[2] + 0.06 * s], rot: [P.rot[0] + 22 * s, 0, 0], fL: [0.1, 0.47, lerp(-0.63, -0.18, s)], kL: [0.1, -lerp(0, 0.8, s), 1] });
  return { keys: arc(g, { ecc: 'BA' }), frames: { hL: 'w', hR: 'w' }, cam: { az: 75 }, props: [['mat', { z0: -0.3, z1: 0.9 }]], held: [{ name: 'swissball', node: 'feet', off: [0, -0.25, 0.04] }] };
};

// the families above: a named member (params.variant) draws its own movement, anything else the family's default
const FAMILIES = { deadlift: DEADLIFT_V, romanian_deadlift: RDL_V, calf_raise: CALF_V, jump: JUMP_V, bench_press: BENCH_V, triceps_extension: TRI_V, pull_up: PULL_V,
  glute_bridge: BRIDGE_V, hip_thrust: THRUST_V, wrist_curl: WRIST_V, run: RUN_V, cardio_machine: CARDIO_V, dip: DIP_V, sit_up: SITUP_V, side_plank: SIDEPLANK_V, step_up: STEP_V,
  leg_press: PRESS_V, leg_extension: EXT_V, seated_row: SEATROW_V, carry: CARRY_V, shrug: SHRUG_V, triceps_kickback: KICKBACK_V, good_morning: GM_V, upright_row: UPRIGHT_V,
  jumping_jack: JJ_V, mountain_climber: MC_V, burpee: BURPEE_V, neck: NECK_V, pullover: PULLOVER_V, split_squat: SPLIT_V, clean: CLEAN_V, snatch: SNATCH_V };
Object.assign(OHP_VARIANTS, PRESS_MORE);
for (const [name, t] of Object.entries(FAMILIES)) { const fn = PATTERNS[name]; PATTERNS[name] = (params = {}, ...rest) => (t[params.variant] ? t[params.variant](params) : fn(params, ...rest)); }


// ---------- each exercise's own motion ----------
// params.tune (scripts/figure3d/build.mjs tuneOf): [range %, period per mille, rhythm, head deg, stance cm, grip cm,
// turnout deg]. Applied to the keys a movement makes, so the motion stays the movement's own:
// - range: every key moves toward the start (a rep) or the middle (a loop) by the same factor, so a partial is
//   the same path cut short. Hands and feet set on something in the world (a bar, the floor, a box) keep their
//   place, and so does the floor contact;
// - period and rhythm: the rep takes longer or shorter, and its time is warped by a smooth, monotonic curve
//   (t + a sin 2πt / 2π), which shifts time between the holds and the moves without a jerk;
// - head: the neck's pitch; stance and turnout: planted feet a little wider or narrower, toes turned;
// - grip: hands that work in the chest frame a little wider or narrower.
const NUM = (v) => typeof v === 'number';
function towards(ref, p, f, skip) {
  const out = { ...p };
  for (const k in p) {
    if (skip.has(k) || !(k in ref)) continue;
    const a = ref[k], b = p[k];
    if (NUM(a) && NUM(b)) out[k] = a + (b - a) * f;
    else if (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every(NUM) && b.every(NUM)) out[k] = b.map((x, i) => a[i] + (x - a[i]) * f);
  }
  return out;
}
function meanPose(keys) {
  const m = {}, n = keys.length;
  for (const k in keys[0].p) {
    const vs = keys.map((x) => x.p[k]);
    if (vs.every(NUM)) m[k] = vs.reduce((a, b) => a + b, 0) / n;
    else if (vs.every((v) => Array.isArray(v) && v.length === vs[0].length && v.every(NUM))) m[k] = vs[0].map((_, i) => vs.reduce((a, v) => a + v[i], 0) / n);
  }
  return m;
}
export function tuneSpec(spec, tune) {
  if (!Array.isArray(tune) || !spec.keys?.length) return spec;
  const [rom = 100, per = 1000, rh = 0, head = 0, stance = 0, grip = 0, turn = 0] = tune;
  const fr = { hL: 'c', hR: 'c', fL: 'w', fR: 'w', ...spec.frames }, rep = !!spec.keys.tempo;
  // a hand or foot set in the world that never moves is a contact (a bar, the floor): it keeps its place; one that
  // moves in the world (a hinge's hands sliding down the legs) shortens its path with the rest
  const skip = new Set(['ground', 'stop']), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const s of ['hL', 'hR', 'fL', 'fR']) if (fr[s] === 'w' && spec.keys.every((k) => same(k.p[s], spec.keys[0].p[s]))) skip.add(s);
  const ref = rep ? spec.keys[0].p : meanPose(spec.keys);
  // loops (runs, circles) keep most of their amplitude: their range words say less
  const f = rep ? rom / 100 : 1 - (1 - rom / 100) * 0.35;
  const planted = fr.fL === 'w' && fr.fR === 'w' && spec.keys.every((k) => (k.p.fL || [0, 0.075])[1] < 0.12 && (!k.p.fR || k.p.fR[1] < 0.12) && (k.p.ground ?? 1) !== 0);
  const hands = fr.hL === 'c' && fr.hR === 'c';
  const a = rh / 100, warp = (t) => t + (a * Math.sin(2 * Math.PI * t)) / (2 * Math.PI);
  const keys = spec.keys.map((k) => {
    let p = f < 1 ? towards(ref, k.p, f, skip) : { ...k.p };
    if (head) { const n = p.neck || [0, 0, 0]; p.neck = [n[0] + head, n[1], n[2]]; }
    if (planted && (stance || turn)) {
      const d = stance / 200; // half on each side
      const L = p.fL || [0.11, 0.075, 0.01];
      p.fL = [L[0] + Math.sign(L[0] || 1) * d, L[1], L[2]];
      if (p.fR) p.fR = [p.fR[0] + Math.sign(p.fR[0] || -1) * d, p.fR[1], p.fR[2]];
      if (turn) { const x = p.aux || [0, 0, 0, 0]; p.aux = [x[0] || 0, (x[1] || 0) + turn, x[2] || 0, x[3] || 0]; }
    }
    if (hands && grip) {
      const L = p.hL || [0.21, -0.26, 0.04], g = grip / 200;
      if (Math.abs(L[0]) > 0.06) p.hL = [L[0] + Math.sign(L[0]) * g, L[1], L[2]];
      if (p.hR && Math.abs(p.hR[0]) > 0.06) p.hR = [p.hR[0] + Math.sign(p.hR[0]) * g, p.hR[1], p.hR[2]];
    }
    return { ...k, t: warp(k.t), p };
  });
  if (spec.keys.tempo) { const m = spec.keys.tempo; keys.tempo = { ...m, a: warp(m.a), b: warp(m.b), c: warp(m.c) }; }
  return { ...spec, keys, period: Math.round((spec.period || 3.2) * per * 10) / 10000 };
}

// ---------- floor stretches the named position asks for ----------
// Each one eases into the stretch and back out (A: the way in, B: the deepest point), so the stretch reads.
Object.assign(STRETCH_KINDS, {
  // on the back, one ankle crossed over the other knee, both hands round the thigh drawing it in
  figure4() {
    const A = { ...LIE, spine: [34, 0, 0], neck: [22, 0, 0], fR: [-0.1, 0.075, 0.3], fL: [-0.05, 0.35, 0.26], ground: [0, 1], kL: [1, 0.2, 0.3], kR: [-0.1, 0, 1], hL: [0.0, 0.31, 0.08], hR: [-0.18, 0.31, 0.08], eL: [0.6, 0, -0.4], eR: [-0.6, 0, -0.4] };
    const B = { ...A, spine: [52, 0, 0], neck: [28, 0, 0], fR: [-0.1, 0.075, 0.22], fL: [-0.05, 0.38, 0.18], hL: [-0.02, 0.34, 0.08], hR: [-0.2, 0.34, 0.08] };
    return { ...ease(A, B), frames: { hL: 'w', hR: 'w' }, cam: { az: 55, el: 28 }, props: LIE_MAT };
  },
  // face down, one heel drawn to the buttock by the hand on that side, the other forearm on the floor
  prone_quad() {
    const base = { root: [0, 0.13, 0], rot: [90, 0, 0], spine: [-12, 0, 0], neck: [-12, 0, 0], fR: [-0.11, 0.08, -0.78], kR: [0, 0, -1], kL: [0.1, 0, 1], ground: [1, 0], pitch: [0, 90], hR: [-0.2, 0.05, 0.36], eR: [-0.4, -0.2, -1] };
    const at = (f) => ({ ...base, fL: f, hL: [f[0] + 0.04, f[1] + 0.03, f[2]], eL: [0.6, 0.6, 0] });
    return { ...ease({ ...at([0.11, 0.3, -0.05]), spine: [-6, 0, 0] }, at([0.11, 0.26, -0.02])), frames: { hL: 'w', hR: 'w' }, cam: { az: 70, el: 32 }, props: LIE_MAT };
  },
  // on the back, soles together, the knees fall open toward the floor
  supine_butterfly() {
    const A = { ...LIE, fL: [0.05, 0.08, 0.36], kL: [0.5, 1, 0.2], ground: 0, pitch: -40, hL: [0.32, 0.05, -0.12], eL: [1, 0, 0] };
    const B = { ...A, fL: [0.05, 0.08, 0.32], kL: [1, 0.25, 0.2] };
    return { ...ease(A, B), frames: { hL: 'w', hR: 'w' }, cam: { az: 20, el: 40 }, props: LIE_MAT };
  },
  // half kneeling, back knee down: the hips glide forward over the front foot, the front of the back hip opens
  kneel_lunge() {
    const A = { root: [0, 0.5, 0.0], rot: [-2, 0, 0], neck: [-4, 0, 0], fL: [0.12, 0.075, 0.5], kL: [0.1, 0, 1], fR: [-0.12, 0.08, -0.38], kR: [-0.1, -0.2, 1], ground: [1, 0], pitch: [0, 90], hL: [0.15, 0.6, 0.36], eL: [0.4, -1, 0] };
    const B = { ...A, root: [0, 0.46, 0.13], rot: [-8, 0, 0], neck: [-8, 0, 0], hL: [0.15, 0.56, 0.46] };
    return { ...ease(A, B), frames: { hL: 'w', hR: 'w' }, cam: { az: 80, el: 10 }, props: FLOOR_MAT };
  },
  // half kneeling, the front leg straight with the heel down and toes up: fold forward over it
  kneel_ham() {
    const A = { root: [0, 0.5, -0.2], rot: [8, 0, 0], neck: [-6, 0, 0], fL: [0.12, 0.075, 0.36], kL: [0.1, 0, 1], fR: [-0.12, 0.08, -0.58], kR: [-0.1, -0.2, 1], ground: [0.3, 0], pitch: [-25, 90], ...arm(30, 10, 10) };
    const B = { ...A, root: [0, 0.49, -0.2], rot: [46, 0, 0], spine: [14, 0, 0], neck: [6, 0, 0], ...arm(70, 10, 6) };
    return { ...ease(A, B), cam: { az: 80, el: 10 }, props: FLOOR_MAT };
  },
  // on all fours, one straight leg out to the side: the hips rock back toward the bent knee
  kneel_adductor() {
    const A = { ...QUAD, fL: [0.66, 0.075, -0.04], kL: [0, 1, 0.2], ground: 0, pitch: [0, 90] };
    const B = { ...A, root: [0, 0.45, -0.1], rot: [80, 0, 0] };
    return { ...ease(A, B), frames: { ...QUAD_FR, fL: 'w' }, cam: { az: 20, el: 30 }, props: QUAD_MAT };
  },
  // on all fours, hands flat with the arms straight: the hips rock back to load the wrists and forearms
  kneel_wrist() {
    const A = { ...QUAD, hL: [0.17, 0.05, 0.44] }, B = { ...A, root: [0, 0.46, -0.07], rot: [80, 0, 0] };
    return { ...ease(A, B), frames: QUAD_FR, cam: { az: 70, el: 14 }, props: QUAD_MAT };
  },
  // on all fours: one arm threads under the other, the shoulder and the side of the head sink to the floor
  thread_needle() {
    const A = { ...QUAD, hR: [-0.19, 0.05, 0.5], eR: [-0.4, 0.2, -1] };
    const B = { ...A, root: [0, 0.44, -0.04], spine: [6, 30, 34], neck: [0, 20, 10], hR: [0.17, 0.09, 0.42], eR: [0, 1, 0] };
    return { ...ease(A, B), frames: QUAD_FR, cam: { az: 25, el: 25 }, props: QUAD_MAT };
  },
  // sitting, the front leg bent 90 degrees across the front, the back leg bent 90 degrees to the side: lean over the front shin
  ninety() {
    const A = { ...SITF, root: [0, 0.15, -0.02], rot: [0, 0, 0], fL: [-0.12, 0.07, 0.45], kL: [1, 0.3, 0.3], fR: [-0.45, 0.07, -0.32], kR: [-1, 0.2, 0.2], ...arm(40, 20, 10) };
    const B = { ...A, rot: [30, 0, 0], spine: [10, 0, 0], ...arm(75, 16, 8) };
    return { ...ease(A, B), cam: { az: 30, el: 24 }, props: FLOOR_MAT };
  },
  // sitting, one foot flat, the other ankle across that knee, arms round the shins: the chest leans in to the shin
  seated_figure4() {
    const A = { ...SITF, root: [0, 0.15, -0.05], rot: [-8, 0, 0], fR: [-0.12, 0.075, 0.42], kR: [-0.1, 0, 1], fL: [-0.06, 0.4, 0.34], kL: [1, 0.3, 0.3], ground: 0, pitch: [0, 30], ...armsBoth(arm(40, 14, 40)) };
    const B = { ...A, rot: [10, 0, 0], spine: [14, 0, 0], neck: [6, 0, 0], ...armsBoth(arm(62, 12, 36)) };
    return { ...ease(A, B), cam: { az: 40, el: 22, zoom: 1.15 }, props: [['mat', { z0: -0.45, z1: 0.7 }]] };
  },

  // face down, hands under the shoulders: the chest lifts off the floor into a cobra and lowers again
  cobra() {
    const A = { root: [0, 0.13, 0], rot: [90, 0, 0], spine: [-12, 0, 0], neck: [-6, 0, 0], fL: [0.12, 0.08, -0.75], kL: [0, 0, -1], ground: 0, pitch: 90, hL: [0.24, 0.05, 0.36], eL: [0.2, -0.5, -1] };
    const B = { ...A, root: [0, 0.14, 0], spine: [-45, 0, 0], neck: [-15, 0, 0] };
    return { ...ease(A, B), frames: { hL: 'w', hR: 'w' }, cam: { az: 70 }, props: [['mat', { z0: -0.85, z1: 0.9 }]] };
  },
});

// ---------- the base the name asks for ----------
// A movement written standing that the exercise does sitting, lying, face down or kneeling: the same arm (or
// head) work, moved onto that base. Lying turns the whole picture a quarter turn (what was in front points at
// the ceiling, the pulley follows), sitting and kneeling lower it. Only when the pattern drew the body standing.
function drawnStanding(spec, pos, name) {
  const fr = { fL: 'w', fR: 'w', ...spec.frames };
  // a mobility drill may swing one leg from the hip (pelvis frame) while the other stands: on a seat or lying down it keeps swinging
  if (fr.fL !== 'w' && fr.fR !== 'w' || (fr.fL !== 'w' || fr.fR !== 'w') && !(['seated', 'lying'].includes(pos) && FLOORISH.has(name))) return false;
  return spec.keys.every(({ p }) => {
    const r = p.root || [0, 0.83, 0], f = fr.fL === 'w' ? p.fL || [0.11, 0.075, 0] : [0, 1, 0], g = fr.fR === 'w' ? p.fR || (fr.fL === 'w' ? f : [0, 1, 0]) : [0, 1, 0];
    return r[1] > 0.7 && Math.abs((p.rot || [0])[0]) < 35 && Math.min(f[1], g[1]) < 0.2; // one foot may lift (an ankle circle)
  });
}
const FLOORISH = new Set(['stretch_static', 'mobility_circle', 'neck']);
const LOWER = ['fL', 'fR', 'kL', 'kR', 'ground', 'pitch'];
function settle(name, spec, params) {
  const pos = params.position;
  if (!['seated', 'lying', 'kneeling', 'prone'].includes(pos) || !spec?.keys?.length || !drawnStanding(spec, pos, name)) return spec;
  // the legs carry the movement (a kickback, a step): that work has no sitting or lying version here
  const fr0 = { fL: 'w', fR: 'w', ...spec.frames }, moves = (s) => fr0[s] === 'w' && spec.keys.some((k) => k.p[s] && spec.keys[0].p[s] && Math.hypot(...k.p[s].map((v, i) => v - spec.keys[0].p[s][i])) > 0.05);
  // (a lying calf raise turns over whole, feet and all: the soles press a platform at the end of the bench)
  const whole = name === 'calf_raise' && pos === 'lying';
  if ((moves('fL') || moves('fR')) && !whole) return spec;
  const swing = ['fL', 'fR'].filter((s) => spec.frames?.[s] === 'p'); // a leg moving from the hip keeps its own path
  const floor = params.base === 'floor' || (!params.base && FLOORISH.has(name) && !(pos === 'seated' && (params.support === 'ball' || spec.frames?.fL === 'p' || spec.frames?.fR === 'p')));
  const r0 = spec.keys[0].p.root || [0, 0.835, 0];
  let map, lower, drot = 0, props, frames = { ...spec.frames }, cam = spec.cam, fixY = null;
  if (pos === 'lying' || pos === 'prone') {
    const up = pos === 'lying' ? 1 : -1, ly = pos === 'lying' && !floor ? LIE_BENCH.root[1] + 0.03 : 0.14;
    map = (v) => [v[0], Math.max(0.06, ly + up * (v[2] - r0[2])), -up * (v[1] - r0[1])];
    drot = -90 * up;
    if (pos === 'prone') { lower = { fL: [0.12, 0.08, -0.75], kL: [0, 0, -1], ground: 0, pitch: 90 }; props = [...LIE_MAT]; }
    else if (floor) { lower = { fL: LIE.fL, kL: LIE.kL }; props = [...LIE_MAT]; }
    else { lower = { fL: LIE_BENCH.fL, kL: LIE_BENCH.kL }; props = [FLAT_BENCH]; }
    cam = { az: 75, el: 16 };
  } else {
    let base;
    if (pos === 'kneeling') { base = KNEEL; props = floor ? [...FLOOR_MAT] : []; }
    else if (floor) { base = { root: [0, 0.15, -0.05], fL: [-0.12, -0.06, 0.2], kL: [1, 0.5, 0.3], fR: [0.12, -0.06, 0.26], kR: [-1, 0.5, 0.3], ground: 0, pitch: 0 }; props = [...FLOOR_MAT]; frames.fL = frames.fR = 'p'; }
    else if (params.base === 'chair' || FLOORISH.has(name) || params.support === 'ball') { // a chair or a stool (a stability ball: supports.js fits it under the pelvis)
      base = { root: [0, SEAT_Y + 0.135, 0], fL: [0.13, 0.075, 0.4], kL: [0.12, 0.3, 1] }; props = params.support === 'ball' ? [] : [['bench', { y: SEAT_Y, pz: -0.05, back: 0, z1: 0.2, len: 0.2 }]];
    }
    else { base = SEAT; props = [SEAT_PROP]; }
    for (const s of swing) frames[s] = 'p';
    const d = [0, base.root[1] - r0[1], base.root[2] - r0[2]];
    map = (v) => [v[0] + d[0], v[1] + d[1], v[2] + d[2]];
    fixY = base.root[1]; // sat or knelt: the pelvis stays down on its seat
    lower = {}; for (const k of LOWER) if (base[k] !== undefined) lower[k] = base[k];
  }
  if (lower.fL && !lower.fR) { lower.fR = mir(lower.fL); if (lower.kL) lower.kR = mir(lower.kL); } // both feet set: a swinging leg keeps its own
  const fr = { hL: 'c', hR: 'c', ...frames };
  const keys = spec.keys.map((k) => {
    const p = { ...k.p };
    for (const s of LOWER) delete p[s];
    Object.assign(p, lower);
    // a leg swinging from the hip: sitting, the thigh is already forward (a quarter turn up at the hip)
    // (turned about the hip joint); lying, the pelvis frame already turned with the body. Never through the floor.
    const foot = (v) => (pos === 'seated' ? [v[0], Math.max(v[2] - 0.05, 0.09 - p.root[1]), 0.05 + v[1]] : [v[0], v[1], Math.max(v[2], -0.06)]);
    const pole = (v) => (v && pos === 'seated' ? [v[0], v[2], -v[1]] : v);
    for (const s of swing) { if (k.p[s]) p[s] = foot(k.p[s]); p['k' + s.slice(1)] = pole(k.p['k' + s.slice(1)]); }
    if (swing.length) p.ground = [swing.includes('fL') ? 0 : 1, swing.includes('fR') ? 0 : 1]; // a foot off the floor follows its shin
    p.root = map(k.p.root || r0);
    if (fixY != null) p.root[1] = fixY;
    if (drot) { const r = k.p.rot || [0, 0, 0]; p.rot = [r[0] + drot, r[1], r[2]]; }
    if (whole) { p.fL = map(k.p.fL || [0.11, 0.075, 0]); if (k.p.fR) p.fR = map(k.p.fR); else delete p.fR; p.kL = [0.1, 1, 0]; delete p.kR; p.ground = 0; p.pitch = (k.p.pitch || 0) - 90; }
    if (fr.hL === 'w' && k.p.hL) p.hL = map(k.p.hL);
    if (fr.hR === 'w' && k.p.hR) p.hR = map(k.p.hR);
    return { ...k, p };
  });
  if (spec.keys.tempo) keys.tempo = spec.keys.tempo;
  const mv = (v) => (Array.isArray(v) ? map(v) : v);
  const lines = (spec.lines || []).map((l) => ({ ...l, from: mv(l.from), to: mv(l.to), ...(l.knot ? { knot: mv(l.knot) } : {}) }));
  const hprops = [], stacks = [], seen = new Set();
  for (const l of lines) {
    if (!Array.isArray(l.from) || seen.has(String(l.from))) continue;
    seen.add(String(l.from));
    const an = l.from;
    if (l.kind === 'cable') { const t = tower(an, l.to === 'knot' ? 'hands' : l.to); hprops.push(t.prop); stacks.push(t.stack); }
    else if (l.kind === 'strap') hprops.push(['pullupBar', { y: an[1], z: an[2], x: Math.max(0.62, Math.abs(an[0]) + 0.25) }]);
    else if (l.kind === 'band') hprops.push(['post', { x: an[0], z: an[2] + (an[2] >= 0 ? 0.06 : -0.06), h: an[1] + 0.1 }]);
  }
  const held = (spec.held || []).map((h) => (Array.isArray(h.aim) ? { ...h, aim: map(h.aim) } : h));
  return { ...spec, keys, frames, props, hprops, stacks, lines, held, cam };
}
for (const name of Object.keys(PATTERNS)) { const fn = PATTERNS[name]; PATTERNS[name] = (params = {}, ...rest) => settle(name, fn(params, ...rest), params); }

// ---------- a stability ball between the lower back and a wall ----------
// It rides with the lower back (a held ball on the pelvis), so it stays pinned to the wall as the body slides.
const WB_R = 0.3;
function wallBall(spec) {
  const r0 = spec.keys[0].p.root, off = [0, 0.12, -(0.135 + WB_R + 0.005)];
  return { ...spec, props: [...(spec.props || []).filter((p) => p[0] !== 'wall'), ['wall', { z: r0[2] + off[2] - WB_R, w: 1.1, h: 1.7 }]], held: [...(spec.held || []), { name: 'wallball', node: 'pelvis', off }], cam: { az: 80, el: 8 } };
}
const squatWall = PATTERNS.squat, calfWall = PATTERNS.calf_raise;
PATTERNS.squat = (params = {}) => {
  if (params.support !== 'wallball') return squatWall(params);
  // the back to the ball, feet ahead: slide down to thighs level, the ball rolling down the wall with the back
  const k = kind(params.equipment), db = SIDES(k), sumo = params.variant === 'sumo', fx = sumo ? 0.24 : 0.13;
  const f = (s) => {
    const P = { root: [0, lerp(0.74, 0.5, s), 0], rot: [0, 0, 0], neck: [0, 0, 0], fL: [fx, 0.075, 0.36], kL: [sumo ? 0.6 : 0.15, 0.3, 1], aux: [0, sumo ? 24 : 0], ...(db ? { eL: [0.3, 0, -1] } : arm(lerp(10, 84, s), 8, 6)) };
    if (db) P.hL = hangW(P, sumo ? 0.32 : 0.29);
    return P;
  };
  return wallBall({ keys: arc(f, { ecc: 'AB' }), frames: db ? { hL: 'w', hR: 'w' } : undefined, ...hold(db ? k : 'none', { axis: 'z' }) });
};
PATTERNS.calf_raise = (params = {}) => (params.support === 'wallball' ? wallBall(calfWall({ ...params, support: undefined })) : calfWall(params));

// ---------- dips with a stability ball ----------
const dipBall = PATTERNS.dip;
PATTERNS.dip = (params = {}) => {
  if (params.support !== 'ball') return dipBall(params);
  if (params.variant === 'bench') { // hands on a bench edge behind, heels up on a stability ball in front
    const r = 0.22, A = { root: [0, 0.46, 0.13], fL: [0.12, 2 * r + 0.07, 0.8], kL: [0.1, 1, 0.2], ground: 0, pitch: -20, hL: [0.21, 0.45, -0.1], eL: [0.1, -0.2, -1], neck: [-5, 0, 0] };
    return { keys: rep(A, { ...A, root: [0, 0.28, 0.15] }, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, props: [['crossBench', { y: 0.42, z: -0.2, d: 0.3 }], ['ball', { c: [0, r, 0.82], r }]], cam: { az: 70 } };
  }
  // sat on the front of the ball, hands on it beside the hips: the hips slide off and dip in front of it
  const r = 0.3, A = { root: [0, 0.51, 0.15], fL: [0.13, 0.075, 0.55], kL: [0.1, 0.3, 1], hL: [0.2, 0.54, -0.13], eL: [0.1, -0.2, -1], neck: [-5, 0, 0] };
  return { keys: rep(A, { ...A, root: [0, 0.36, 0.18] }, { ecc: 'AB' }), frames: { hL: 'w', hR: 'w' }, props: [['ball', { c: [0, r, -0.33], r }]], cam: { az: 70 } };
};

// Knees of a planted leg point where the toes do. Poles are given in the pelvis frame, so once the torso leans
// forward a plain "forward" pole points at the floor, nearly along the leg, and the knees splay sideways.
// Re-aim it at the world's forward for every flat-footed, forward-leaning pose.
function aimKnees(spec) {
  const fr = spec.frames || {};
  for (const k of spec.keys) {
    const P = k.p, p = P.rot ? P.rot[0] : 0;
    if (p <= 12) continue;
    const g = Array.isArray(P.ground) ? P.ground : [P.ground ?? 1, P.ground ?? 1];
    const kL = P.kL || [0.12, 0, 1], kR = P.kR || mir(kL);
    const aim = (v) => (v[1] === 0 ? [v[0], v[2] * sin(p), v[2] * cos(p)] : v);
    k.p = { ...P, kL: g[0] > 0.5 && (fr.fL || 'w') === 'w' ? aim(kL) : kL, kR: g[1] > 0.5 && (fr.fR || 'w') === 'w' ? aim(kR) : kR };
  }
  return spec;
}
for (const name of Object.keys(PATTERNS)) { const fn = PATTERNS[name]; PATTERNS[name] = (params = {}, ...rest) => aimKnees(tuneSpec(fn(params.tune ? { ...params, tune: undefined } : params, ...rest), params.tune)); }

// ---------- both hands on one implement ----------
// A medicine ball, a plate, one dumbbell or kettlebell held in both hands, a single handle: the object sits
// between the hands, so the hands must stay on it. Shared arm paths were written for a bar and left a ball
// floating between hands half a metre apart. Here the hands close in on the object by one factor over the
// rep (their midpoint and the arm path stay), a short cable bar grows to the grip on it, a handle taken wide becomes a
// bar, and plates worked out to the sides (a plate raise to each side) become one plate in each hand.
export const GRIP_W = { medball: 0.26, plate: 0.32, dumbbell: 0.16, kettlebell: 0.12, handle: 0.14 };
const DEF_H = [0.21, -0.26, 0.04];
const handsOf = (P) => { const l = P.hL || DEF_H; return [l, P.hR || mir(l)]; };
function gripFit(spec) {
  const fr = spec.frames || {};
  if (!spec.held || (fr.hL || 'c') !== (fr.hR || 'c')) return spec;
  let sep = 0;
  for (const k of spec.keys) { const [l, r] = handsOf(k.p); sep = Math.max(sep, Math.hypot(l[0] - r[0], l[1] - r[1], l[2] - r[2])); }
  const held = [];
  let squeeze = 0;
  for (const h of spec.held) {
    if (h.node !== 'hands') { held.push(h); continue; }
    if (h.name === 'bar') { held.push({ ...h, o: { ...h.o, len: Math.max(h.o?.len || 0.7, sep + 0.16) } }); continue; }
    if (h.name === 'handle' && sep > 0.3) { held.push({ ...h, name: 'bar', o: { len: sep + 0.16 } }); continue; }
    if (h.name === 'plate' && sep > 0.62) { for (const n of ['handL', 'handR']) held.push({ name: 'plate', node: n, axis: 'x' }); continue; }
    if (GRIP_W[h.name] && sep > GRIP_W[h.name]) squeeze = squeeze ? Math.min(squeeze, GRIP_W[h.name]) : GRIP_W[h.name];
    held.push(h);
  }
  spec.held = held;
  if (squeeze) {
    const keys = spec.keys.map((k) => {
      // one factor for the whole rep, so the hands keep the shape of their path and close in smoothly
      const [l, r] = handsOf(k.p), m = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2], f = squeeze / sep / 2;
      return { ...k, p: { ...k.p, hL: m.map((x, i) => x + (l[i] - r[i]) * f), hR: m.map((x, i) => x - (l[i] - r[i]) * f) } };
    });
    if (spec.keys.tempo) keys.tempo = spec.keys.tempo;
    spec.keys = keys;
  }
  return spec;
}
for (const name of Object.keys(PATTERNS)) { const fn = PATTERNS[name]; PATTERNS[name] = (...a) => gripFit(fn(...a)); }

// ---------- push-ups that move off the straight up-and-down: each its own path ----------
// P turned `deg` about a vertical axis through the point (px, pz) (the feet for a clock push-up): the whole body,
// its hand and foot targets with it (hands and feet in the world frame)
function yawAbout(P, deg, px = 0, pz = -0.63) {
  const c = cos(deg), s = sin(deg), t = (v) => v && [px + (v[0] - px) * c + (v[2] - pz) * s, v[1], pz - (v[0] - px) * s + (v[2] - pz) * c];
  const hR = P.hR || mir(P.hL), fR = P.fR || mir(P.fL), r = P.rot || [0, 0, 0];
  return { ...P, root: t(P.root), rot: [r[0], r[1] + deg, r[2]], hL: t(P.hL), hR: t(hR), fL: t(P.fL), fR: t(fR) };
}
// the turn part way (s) from body turn a to body turn b (deg, YXZ as anim.js reads them), along the shortest arc:
// a key between two far-apart turns needs this, as the halfway Euler angles are not the halfway turn
function turnBetween(a, b, s) {
  const q = ([x, y, z]) => { const [cx, sx, cy, sy, cz, sz] = [cos(x / 2), sin(x / 2), cos(y / 2), sin(y / 2), cos(z / 2), sin(z / 2)];
    return [sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz]; };
  const A = q(a), B = q(b); let d = A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[3] * B[3];
  if (d < 0) { for (let i = 0; i < 4; i++) B[i] = -B[i]; d = -d; }
  const th = Math.acos(Math.min(1, d)), k0 = Math.sin((1 - s) * th) / Math.sin(th), k1 = Math.sin(s * th) / Math.sin(th);
  const [x, y, z, w] = A.map((v, i) => v * k0 + B[i] * k1);
  // rotation matrix entries the YXZ decomposition needs (three.js Euler.setFromRotationMatrix, order YXZ)
  const m13 = 2 * (x * z + w * y), m23 = 2 * (y * z - w * x), m33 = 1 - 2 * (x * x + y * y), m21 = 2 * (x * y + w * z), m22 = 1 - 2 * (x * x + z * z);
  const ex = Math.asin(Math.max(-1, Math.min(1, -m23)));
  return [ex / D, Math.atan2(m13, m33) / D, Math.atan2(m21, m22) / D];
}
const pushFrom = (params) => pushRep(params.position === 'kneeling' ? { knees: true, z0: -0.2 } : {});
const PUSH_FR = { hL: 'w', hR: 'w' };
Object.assign(PUSH_VARIANTS, {
  // rotational / T push-up: down and up, then the body rolls onto one hand into a side plank, the free arm
  // reaching to the ceiling and the feet stacking; back down to both hands, the next rep to the other side
  rotate(params) {
    const knees = params.position === 'kneeling', { f, hz } = pushFrom(params), T = { ...f(0), hR: [-0.24, 0.05, hz] }, B = { ...f(1), hR: [-0.24, 0.05, hz] };
    // side plank on the right hand: the body's long axis keeps its slope, the chest turns to face +x (YXZ: yaw 90, lean 90 - slope)
    const slope = 90 - T.rot[0];
    const O = { ...T, rot: [0, 90, 90 - slope], root: knees ? [-0.16, 0.45, T.root[2] - 0.04] : [-0.16, 0.56, T.root[2] - 0.02], neck: [0, 0, -8],
      hL: knees ? [-0.22, 1.38, hz - 0.08] : [-0.22, 1.43, hz - 0.06], eL: [0, 0, -1], hR: [-0.24, 0.05, hz],
      ...(knees ? { fL: [-0.1, 0.2, -0.58], fR: [-0.16, 0.08, -0.56], kL: [0.1, -0.7, 1], kR: [-0.1, -0.7, 1] } : { fL: [-0.1, 0.2, -0.57], fR: [-0.17, 0.09, -0.57], kL: [0, 0, 1], kR: [0, 0, 1] }), ground: 0.3 };
    // half way round the free hand sweeps out to the side and up, not through the chest
    const H = { ...mix(T, O, 0.5), rot: turnBetween(T.rot, O.rot, 0.5), hL: knees ? [0.3, 0.62, hz - 0.06] : [0.32, 0.7, hz - 0.04], eL: [0.3, 0.2, -1] }, OR = swapLR(O), HR = swapLR(H);
    return { keys: [{ t: 0, p: T }, { t: 0.1, p: B }, { t: 0.2, p: T }, { t: 0.27, stop: false, p: H }, { t: 0.34, p: O }, { t: 0.4, p: O }, { t: 0.45, stop: false, p: H },
      { t: 0.5, p: T }, { t: 0.6, p: B }, { t: 0.7, p: T }, { t: 0.77, stop: false, p: HR }, { t: 0.84, p: OR }, { t: 0.9, p: OR }, { t: 0.95, stop: false, p: HR }], frames: PUSH_FR, period: 7.6, cam: { az: 20, el: 22 }, props: PUSH_MAT };
  },
  // cross-body push-up: a push-up, then one hand lifts and is placed across in front of the other; back, the other hand
  cross() {
    const { f, hz } = pushRep({}), T = { ...f(0), hR: [-0.24, 0.05, hz] }, B = { ...f(1), hR: [-0.24, 0.05, hz] };
    const lift = { ...T, hL: [0.06, 0.2, hz + 0.06], eL: [1, 0.3, 0], root: add(T.root, [-0.04, 0, 0]) }, X = { ...T, hL: [-0.08, 0.05, hz + 0.02], eL: [1, 0, 0.2], root: add(T.root, [-0.05, 0, 0]) };
    const liftR = swapLR(lift), XR = swapLR(X);
    return { keys: [{ t: 0, p: T }, { t: 0.1, p: B }, { t: 0.2, p: T }, { t: 0.27, stop: false, p: lift }, { t: 0.34, p: X }, { t: 0.4, stop: false, p: lift }, { t: 0.48, p: T },
      { t: 0.58, p: B }, { t: 0.68, p: T }, { t: 0.75, stop: false, p: liftR }, { t: 0.82, p: XR }, { t: 0.88, stop: false, p: liftR }], frames: PUSH_FR, period: 5.6, cam: { az: 25, el: 30 }, props: PUSH_MAT };
  },
  // cross-arms push-up: the hands crossed under the chest, wrist over wrist, elbows tucked
  crossed() {
    const { f, hz } = pushRep({ hx: 0.1, sy0: 0.49, eL: [0.3, -0.3, -1] });
    const g = (s) => ({ ...f(s), hL: [-0.06, 0.05, hz], hR: [0.06, 0.05, hz - 0.06], eL: [0.6, -0.3, -0.7], eR: [-0.6, -0.3, -0.7] });
    return { keys: arc(g, { ecc: 'AB' }), frames: PUSH_FR, cam: { az: 40, el: 24 }, props: PUSH_MAT };
  },
  // hand-by-hand: a narrow push-up, the hands step out wide one at a time, a wide push-up, then they step back in
  hand_walk() {
    const n = pushRep({ hx: 0.17, eL: [0.4, -0.3, -0.9] }), w = pushRep({ hx: 0.38, sy0: 0.51, sy1: 0.28, eL: [1, -0.2, -0.3] });
    const N = { ...n.f(0), hR: [-0.17, 0.05, n.hz] }, NB = { ...n.f(1), hR: [-0.17, 0.05, n.hz] };
    const W = { ...w.f(0), hL: [0.38, 0.05, n.hz], hR: [-0.38, 0.05, n.hz] }, WB = { ...w.f(1), hL: [0.38, 0.05, n.hz], hR: [-0.38, 0.05, n.hz] };
    const half = { ...N, root: lerp3(N.root, W.root, 0.5), rot: [lerp(N.rot[0], W.rot[0], 0.5), 0, 0], hL: [0.38, 0.05, n.hz] };
    const upL = { ...N, hL: [0.28, 0.16, n.hz] }, upR = { ...half, hR: [-0.28, 0.16, n.hz] };
    const inL = { ...half, hL: [0.17, 0.05, n.hz], hR: [-0.38, 0.05, n.hz] }, dnL = { ...W, hL: [0.28, 0.16, n.hz] }, dnR = { ...inL, hR: [-0.28, 0.16, n.hz] };
    return { keys: [{ t: 0, p: N }, { t: 0.1, p: NB }, { t: 0.2, p: N }, { t: 0.25, stop: false, p: upL }, { t: 0.3, p: half }, { t: 0.35, stop: false, p: upR }, { t: 0.4, p: W },
      { t: 0.5, p: WB }, { t: 0.6, p: W }, { t: 0.65, stop: false, p: dnL }, { t: 0.7, p: inL }, { t: 0.75, stop: false, p: dnR }, { t: 0.8, p: N }], frames: PUSH_FR, period: 6.4, cam: { az: 20, el: 30 }, props: PUSH_MAT };
  },
  // clock push-up: the feet stay put while the hands walk round them like a clock hand, a push-up at each stop
  clock() {
    const { f } = pushRep({}), at = (deg, s) => yawAbout(f(s), deg), A = 24;
    return { keys: [{ t: 0, p: at(0, 0) }, { t: 0.1, p: at(0, 1) }, { t: 0.2, p: at(0, 0) }, { t: 0.3, p: at(A, 0) }, { t: 0.4, p: at(A, 1) }, { t: 0.5, p: at(A, 0) },
      { t: 0.6, p: at(0, 0) }, { t: 0.7, p: at(0, 1) }, { t: 0.8, p: at(0, 0) }, { t: 0.9, p: at(-A, 0) }, { t: 0.95, p: at(-A, 1) }], frames: PUSH_FR, period: 7, cam: { az: 10, el: 40 }, props: [['mat', { z0: -0.85, z1: 0.9, w: 1.1 }]] };
  },
  // spiderman push-up: as the chest lowers, one knee swings out to the side and up to the elbow; the other side next rep
  spider() {
    const { f } = pushRep({}), T = f(0), B = f(1);
    const BL = { ...B, fL: [0.42, 0.16, -0.1], kL: [1, 0.4, 0.6], pitch: [0, 0], ground: [0, 0], rot: [B.rot[0], 0, -4] }, BR = swapLR(BL);
    return { keys: [{ t: 0, p: T }, { t: 0.1, p: T }, { t: 0.25, p: BL }, { t: 0.34, p: BL }, { t: 0.5, p: T }, { t: 0.6, p: T }, { t: 0.75, p: BR }, { t: 0.84, p: BR }], frames: PUSH_FR, period: 4.6, cam: { az: 30, el: 26 }, props: PUSH_MAT };
  },
  // staggered push-up: one hand a hand's length ahead of the other; the hands swap over for the next rep
  staggered(params) {
    const { f, hz } = pushFrom(params), st = (P, d) => ({ ...P, hL: [0.24, 0.05, hz + d], hR: [-0.24, 0.05, hz - d], eL: [0.7, -0.3, -0.7] });
    const T = st(f(0), 0.12), B = st(f(1), 0.12), T2 = st(f(0), -0.12), B2 = st(f(1), -0.12), mid = { ...st(f(0), 0), hL: [0.24, 0.14, hz] };
    return { keys: [{ t: 0, p: T }, { t: 0.15, p: B }, { t: 0.3, p: T }, { t: 0.4, stop: false, p: mid }, { t: 0.5, p: T2 }, { t: 0.65, p: B2 }, { t: 0.8, p: T2 }, { t: 0.9, stop: false, p: { ...mid, hL: [0.24, 0.05, hz], hR: [-0.24, 0.14, hz] } }], frames: PUSH_FR, period: 5.6, cam: { az: 45, el: 18 }, props: PUSH_MAT };
  },
  // sliding (towel) push-up: one hand slides out to the side as the chest lowers over the other, then slides back
  slide() {
    const { f, hz } = pushRep({ sy1: 0.3 }), T = { ...f(0), hR: [-0.24, 0.05, hz] };
    const S = (s) => ({ ...f(s), root: add(f(s).root, [-0.1 * s, 0, 0]), rot: [f(s).rot[0], 0, -6 * s], hL: [lerp(0.24, 0.6, s), 0.05, hz], hR: [-0.24, 0.05, hz], eL: [lerp(0.7, 1, s), -0.3, lerp(-0.7, 0, s)] });
    return { ...bothSides(T, S, { period: 5 }), frames: PUSH_FR, cam: { az: 25, el: 26 }, props: PUSH_MAT };
  },
  // bird-dog push-up: a push-up, then at the top one arm reaches forward as the opposite leg lifts behind; the other pair next rep
  bird_dog() {
    const { f, hz } = pushRep({}), T = { ...f(0), hR: [-0.24, 0.05, hz] }, B = { ...f(1), hR: [-0.24, 0.05, hz] }, sh = chestW(T, SH);
    const L = { ...T, root: add(T.root, [-0.04, 0, 0]), hL: [0.2, sh[1] + 0.04, sh[2] + 0.5], eL: [0.4, -1, 0], fR: [-0.1, 0.36, -0.6], kR: [0, 0, 1] }, R = swapLR(L);
    return { keys: [{ t: 0, p: T }, { t: 0.12, p: B }, { t: 0.24, p: T }, { t: 0.34, p: L }, { t: 0.4, p: L }, { t: 0.5, p: T }, { t: 0.62, p: B }, { t: 0.74, p: T }, { t: 0.84, p: R }, { t: 0.9, p: R }], frames: PUSH_FR, period: 5.6, cam: { az: 60, el: 16 }, props: PUSH_MAT };
  },
  // push-up into child's pose: a knee push-up, then the hips sit back onto the heels, arms long on the floor
  child() {
    const { f, hz } = pushRep({ knees: true, z0: -0.2 }), T = f(0), B = f(1);
    const C = { ...T, root: [0, 0.27, -0.36], rot: [80, 0, 0], neck: [6, 0, 0], hL: [0.2, 0.05, hz], eL: [0.4, -0.2, -0.8], fL: [0.11, 0.08, -0.53], kL: [0.2, 0.8, 0.7], pitch: 90 };
    return { keys: [{ t: 0, p: T }, { t: 0.18, p: B }, { t: 0.36, p: T }, { t: 0.62, p: C }, { t: 0.8, p: C }], frames: PUSH_FR, period: 5, cam: { az: 70, el: 14 }, props: PUSH_MAT };
  },
  // corkscrew push-up: as the chest lowers the hips turn to one side, the feet pivoting; up to centre, then the other side
  corkscrew() {
    const { f } = pushRep({}), T = f(0);
    const S = (s) => { const P = f(s); return { ...P, spine: [0, -14 * s, 0], fL: [0.1 + 0.16 * s, 0.1, -0.62], fR: [-0.1 + 0.16 * s, 0.1, -0.62], root: add(P.root, [0.05 * s, 0, 0]), rot: [P.rot[0], 0, 8 * s] }; };
    return { ...bothSides(T, S, { period: 4.6 }), frames: PUSH_FR, cam: { az: 30, el: 26 }, props: PUSH_MAT };
  },
});

Object.assign(STRETCH_KINDS, {
  // one foot up on a high box, that knee bent: the chest eases forward over the thigh
  leg_up_bent() {
    const A = { ...STAND, fL: [0.1, 0.68, 0.6], kL: [0, 1, 0.2], ...SUPPORT_R, ground: [0, 1], pitch: [-20, 0], rot: [8, 0, 0], ...shinHands(1.0, 0.34) };
    return { ...ease(A, { ...A, root: [0, 0.83, 0.03], rot: [34, 0, 0], spine: [14, 0, 0], neck: [-6, 0, 0], ...shinHands(0.86, 0.48) }), frames: SHIN_FR, cam: { az: -50, el: 12 }, props: [['box', { h: 0.61, w: 0.4, d: 0.3, z: 0.62 }]] };
  },
  // kneeling in front of a bench, elbows on it and palms together: the hips sit back and the chest sinks toward the floor
  kneel_lat() {
    const hands = { hL: [0.04, 0.74, 0.68], hR: [-0.04, 0.74, 0.68] }, el = (r) => { const e = poleP([0.5, -1, 0.1], r); return { eL: e, eR: mir(e) }; };
    const A = { ...KNEEL, root: [0, 0.5, 0.02], rot: [52, 0, 0], neck: [-10, 0, 0], kL: poleP([0.1, -0.6, 1], 52), ...hands, ...el(52) };
    const B = { ...A, root: [0, 0.42, -0.1], rot: [80, 0, 0], spine: [-14, 0, 0], neck: [-4, 0, 0], kL: poleP([0.1, -0.6, 1], 80), ...el(66) };
    return { ...ease(A, B), frames: { hL: 'w', hR: 'w', fL: 'w', fR: 'w' }, cam: { az: 80, el: 12 }, props: [['bench', { y: 0.5, pz: 0.9, back: 0, z1: 0.92, len: 0.42 }], ...FLOOR_MAT] };
  },
  // kneeling on one knee behind a chair, both hands on its back, trunk upright: the hips sit back toward the heel
  kneel_chair() {
    const hands = { hL: [0.14, 0.86, 0.4], hR: [-0.14, 0.86, 0.4], eL: [1, -0.6, -0.2], eR: [-1, -0.6, -0.2] };
    const A = { root: [0, 0.46, -0.02], rot: [-2, 0, 0], neck: [-4, 0, 0], fL: [0.22, 0.075, 0.12], kL: [0.6, 0, 1], fR: [-0.12, 0.08, -0.36], kR: [-0.1, -0.3, 1], ground: [1, 0], pitch: [0, 90], ...hands };
    const B = { ...A, root: [0, 0.41, -0.15], rot: [8, 0, 0] };
    return { ...ease(A, B), frames: { hL: 'w', hR: 'w' }, cam: { az: 70, el: 12 },
      props: [['box', { h: 0.45, w: 0.36, d: 0.36, z: 0.62 }], ['slab', { a: [0, 0.45, 0.46], c: [0, 0.84, 0.46], w: 0.36, t: 0.04 }], ...FLOOR_MAT] };
  },
});
