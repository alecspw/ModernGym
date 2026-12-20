// What the body rests on. A pattern draws its own bench, box or bar where it knows one; this fills the gaps from
// the posed figure itself, so the support always meets the body: a seat under a sitting pelvis, a stability ball
// in place of a bench (params.support === 'ball'), a bar in the hands of a hang, a wall at the back of a wall sit.
// Shared by scene.js and the contact tests (supports.test.js), which also use the surface helpers below.
import * as THREE from 'three'
import { Mannequin } from './rig.js'
import { Track, N } from './anim.js'

const D = Math.PI / 180
// pelvis centre to the pad under it (patterns.js onBench), chest centre to the pad under the back, ankle and hand
export const R_PELVIS = 0.135, R_BACK = 0.14, R_FOOT = 0.07, R_HAND = 0.05

// Support surfaces of a prop list: flat pads { kind, x0..x1, z0..z1, top(x, z) }, balls { c, r }, bars { a, b }, walls { z }.
export function surfaces(props) {
  const out = []
  for (const [name, o = {}] of props || []) {
    if (name === 'bench') {
      const { y = 0.42, pz = 0, back = 0, z1 = 0.16, len = 0.9, x = 0, w = 0.3 } = o, a = back * D
      out.push({ kind: 'seat', name, x0: x - w / 2, x1: x + w / 2, z0: pz, z1, top: () => y })
      if (Math.abs(back) < 30) out.push({ kind: 'pad', name, x0: x - w / 2, x1: x + w / 2, z0: pz - Math.cos(a) * len, z1: pz, top: (_, z) => y + Math.tan(a) * (pz - z) })
    } else if (name === 'crossBench') { const { y = 0.42, z = -0.4, w = 1.0, d = 0.3 } = o; out.push({ kind: 'seat', name, x0: -w / 2, x1: w / 2, z0: z - d / 2, z1: z + d / 2, top: () => y }) }
    else if (name === 'box') { const { h = 0.4, x = 0, z = 0.35, w = 0.5, d = 0.4 } = o; if (h > 0.12) out.push({ kind: 'box', name, x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, top: () => h }) }
    else if (name === 'ball') { const { c = [0, 0.32, 0], r = 0.32 } = o; out.push({ kind: 'ball', name, c, r }) }
    else if (name === 'pullupBar') { const { y = 2.05, z = 0, x = 0.62 } = o; out.push({ kind: 'bar', name, a: [-x, y, z], b: [x, y, z] }) }
    else if (name === 'dipBars') { const { y = 1.12, x = 0.27, z = 0 } = o; for (const s of [1, -1]) out.push({ kind: 'bar', name, a: [s * x, y, z - 0.35], b: [s * x, y, z + 0.3] }) }
    else if (name === 'wall') { const { z = 0.8 } = o; out.push({ kind: 'wall', name, z, face: z < 0 ? 1 : -1 }) }
  }
  return out
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3()
// Gap between a body point of radius r and a surface (negative: sunk into it); null when the point is not over it.
export function gap(s, p, r) {
  if (s.kind === 'ball') { const d = Math.hypot(p.x - s.c[0], p.y - s.c[1], p.z - s.c[2]); return d < s.r + r + 0.25 && p.y > s.c[1] - 0.05 ? d - s.r - r : null }
  if (s.kind === 'bar') { _a.fromArray(s.a); _b.fromArray(s.b).sub(_a); const t = Math.max(0, Math.min(1, _p.copy(p).sub(_a).dot(_b) / _b.lengthSq())); return _a.addScaledVector(_b, t).distanceTo(p) - r }
  if (s.kind === 'wall') return (p.z - s.z) * s.face - 0.05 - r
  if (p.x < s.x0 - 0.02 || p.x > s.x1 + 0.02 || p.z < s.z0 - 0.02 || p.z > s.z1 + 0.02) return null
  return p.y - s.top(p.x, p.z) - r
}

// Body points over one cycle: [{ pelvis, back, footL, footR, handL, handR, hipL, kneeL }] (world, figure on its first side).
export function poseSamples(spec, n = 16) {
  const rig = new Mannequin(), cur = new Float32Array(N), tr = new Track(spec.keys), out = []
  const fr = { hL: 'c', hR: 'c', fL: 'w', fR: 'w', ...spec.frames }
  for (let i = 0; i < n; i++) {
    tr.sample(i / n, cur); rig.apply(cur, fr, 0, 0)
    out.push({ pelvis: rig.pelvis.getWorldPosition(new THREE.Vector3()), back: rig.chest.localToWorld(new THREE.Vector3(0, 0.12, 0)), footL: rig.ankle.L.clone(), footR: rig.ankle.R.clone(), handL: rig.hand.L.clone(), handR: rig.hand.R.clone(), hipL: rig.limb.thighL.position.clone(), kneeL: rig.limb.shinL.position.clone() })
  }
  return out
}
export const RADIUS = { pelvis: R_PELVIS, back: R_BACK, footL: R_FOOT, footR: R_FOOT, handL: R_HAND, handR: R_HAND }

const SEATS = new Set(['bench', 'crossBench', 'ball', 'box', 'bike', 'slab', 'treadmill'])
const range = (xs) => Math.max(...xs) - Math.min(...xs)
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length

// The spec with the supports its pose needs. Never moves the body: the support is fitted to it.
export function fitSupports(spec, params = {}) {
  const props = [...(spec.props || [])], all = () => [...props, ...(spec.hprops || [])], names = () => all().map((p) => p[0])
  let S = null
  const pose = () => (S = S || poseSamples(spec))
  const pel = () => pose().map((f) => f.pelvis)
  const lowPelvis = () => Math.min(...pel().map((p) => p.y))
  const resting = (k, pts) => surfaces(all()).some((s) => pts.every((p) => { const g = gap(s, p, RADIUS[k]); return g != null && g < 0.08 }))
  let changed = false

  // a stability ball in place of the bench the body rests on (seated work, presses and flyes lying back on it)
  if (params.support === 'ball' && !names().includes('ball')) {
    const i = props.findIndex((p) => p[0] === 'bench' || p[0] === 'crossBench')
    const P = pose(), seated = params.position === 'seated' || i >= 0 && (props[i][1]?.back || 0) > 30
    const k = seated ? 'pelvis' : 'back', pts = P.map((f) => f[k]), low = Math.min(...pts.map((p) => p.y)) - RADIUS[k]
    const sits = !seated || (low < 0.7 - R_PELVIS && range(pts.map((p) => p.y)) < 0.05)
    if (low > 0.3 && sits && (i >= 0 || seated)) {
      const r = Math.min(0.33, low / 2), at = pts.find((p) => p.y - RADIUS[k] === low) || pts[0]
      // the ball's top meets the body where it sits lowest
      const c = [at.x, low - r, at.z]
      if (i >= 0) props.splice(i, 1)
      props.push(['ball', { c, r }]); changed = true
    }
  }
  // a seat under a sitting pelvis that has none
  if (params.position === 'seated' && !names().some((n) => SEATS.has(n))) {
    const P = pel(), low = lowPelvis()
    const feet = pose().flatMap((f) => [f.footL, f.footR])
    // sitting: hips off the floor but below standing height, held still, feet down in front of the seat
    if (low > 0.3 && low < 0.7 && range(P.map((p) => p.y)) < 0.05 && !resting('pelvis', P) && feet.every((q) => q.y < low - 0.2)) {
      const y = low - R_PELVIS, x = mean(P.map((p) => p.x)), z = mean(P.map((p) => p.z))
      if (params.support === 'ball') { const r = Math.min(0.33, y / 2); props.push(['ball', { c: [x, y - r, z], r }]) }
      else props.push(['bench', { y, pz: z - 0.1, back: 0, z1: z + 0.13, len: 0.2, x, w: 0.34 }])
      changed = true
    }
  }
  // a bar in the hands of a hang (hands fixed in the world overhead), parallel bars for a support hold
  if (!names().some((n) => n === 'pullupBar' || n === 'dipBars' || n === 'rod' || n === 'post')) {
    const fr = spec.frames || {}, P = pose(), hL = P.map((f) => f.handL), hR = P.map((f) => f.handR)
    const still = fr.hL === 'w' && fr.hR === 'w' && range(hL.map((p) => p.y)) < 0.03 && range(hL.map((p) => p.z)) < 0.03
    const y = mean(hL.map((p) => p.y)), z = mean(hL.map((p) => p.z)), x = Math.abs(mean(hL.map((p) => p.x)))
    if (still && params.position === 'hanging' && y > 1.7) { props.push(['pullupBar', { y, z, x: Math.max(0.6, x + 0.25) }]); changed = true }
    else if (still && params.support === 'bars' && y > 0.8 && y < 1.4 && x > 0.15) { props.push(['dipBars', { y, x, z: z - 0.03 }]); changed = true }
    void hR
  }
  // a wall at the back (wall sit, squats with the back to the wall)
  if (params.support === 'wall' && !names().includes('wall')) {
    const z = Math.min(...pose().flatMap((f) => [f.back.z - R_BACK, f.pelvis.z - R_PELVIS])) - 0.05
    const up = pose().every((f) => f.back.y > f.pelvis.y + 0.15)
    if (up) { props.push(['wall', { z, w: 1.1, h: 1.7 }]); changed = true }
  }
  if (!changed) return spec
  // a fitted support the body would pass through anywhere in the rep is left out
  const own = new Set(spec.props || [])
  const fits = (prop) => { const P = pose(); return surfaces([prop]).every((sf) => sf.kind === 'bar' || P.every((f) => Object.keys(RADIUS).every((k) => { if (sf.kind === 'wall' && k !== 'back' && k !== 'pelvis') return true; const g = gap(sf, f[k], RADIUS[k]); return g == null || g >= -0.04 }))) }
  const kept = props.filter((p) => own.has(p) || fits(p))
  // a bench swapped for a ball that does not fit comes back
  for (const p of spec.props || []) if (!kept.includes(p) && !props.includes(p) && !kept.some((q) => q[0] === 'ball')) kept.push(p)
  return { ...spec, props: kept }
}
