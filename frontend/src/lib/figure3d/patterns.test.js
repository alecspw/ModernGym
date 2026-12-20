import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { Mannequin } from './rig.js'
import { Track, N } from './anim.js'
import { PATTERNS } from './patterns.js'
import data from './exercise-patterns.json'
import { everySpec } from './spec.js'

const SPECS = everySpec(data)

// Every catalogue spec must build, stay finite, keep hands and feet within reach of their targets
// (a missed target shows as a hand floating off its bar) and keep the feet out of the floor.
describe('figure3d patterns', () => {
  it('poses every catalogue spec within reach', () => {
    const rig = new Mannequin(), cur = new Float32Array(N), bad = []
    for (const [pattern, params] of SPECS) {
      const spec = PATTERNS[pattern](params || {})
      const frames = { hL: 'c', hR: 'c', fL: 'w', fR: 'w', ...spec.frames }
      const track = new Track(spec.keys)
      let miss = 0, low = 1
      for (let i = 0; i < 12; i++) {
        track.sample(i / 12, cur)
        if (!cur.every(Number.isFinite)) { miss = Infinity; break }
        rig.apply(cur, frames, 0, 0)
        miss = Math.max(miss, rig.reach.hL, rig.reach.hR, rig.reach.fL, rig.reach.fR)
        low = Math.min(low, rig.ankle.L.y, rig.ankle.R.y)
      }
      if (miss > 0.03 || low < 0.02) bad.push(`${pattern} ${JSON.stringify(params)} miss=${miss.toFixed(3)} ankle=${low.toFixed(3)}`)
    }
    expect(bad).toEqual([])
  }, 300_000)

  // scene.js stretches a rep to an exercise's tempo from these marks: they must be in order inside the rep
  it('marks the parts of a rep for the tempo', () => {
    for (const [pattern, params] of [['squat', {}], ['biceps_curl', { equipment: 'dumbbell' }], ['bench_press', { equipment: 'barbell' }]]) {
      const t = PATTERNS[pattern](params).keys.tempo
      expect(t && 0 < t.a && t.a < t.b && t.b < t.c && t.c < 1).toBe(true)
    }
  })

  // A flipped elbow or knee, or a foot turned backwards, shows as a joint spinning at an impossible speed or a
  // foot twisted against its shin. (Both happened: knee poles collapsing under a forward lean, feet reversing.)
  it('moves without flips or twisted feet', () => {
    const rig = new Mannequin(), cur = new Float32Array(N), bad = [], seen = new Set(), STEPS = 96
    const ax = new THREE.Vector3(), bx = new THREE.Vector3()
    for (const [pattern, params] of SPECS) {
      const spec = PATTERNS[pattern](params || {})
      const key = pattern + JSON.stringify([spec.keys, spec.frames])
      if (seen.has(key)) continue
      seen.add(key)
      const frames = { hL: 'c', hR: 'c', fL: 'w', fR: 'w', ...spec.frames }
      const track = new Track(spec.keys), dt = (spec.period || 3.2) / STEPS
      let prev = null, spin = 0, twist = 0
      for (let i = 0; i <= STEPS; i++) {
        track.sample((i % STEPS) / STEPS, cur); rig.apply(cur, frames, 0, 0)
        const now = ['L', 'R'].flatMap(s => ['upper', 'fore', 'thigh', 'shin'].map(k => rig.side[s][k].quaternion.clone()))
        if (prev) now.forEach((q, j) => { spin = Math.max(spin, prev[j].angleTo(q) * 180 / Math.PI / dt) })
        prev = now
        for (const s of ['L', 'R']) twist = Math.max(twist, ax.set(1, 0, 0).applyQuaternion(rig.side[s].shin.quaternion).angleTo(bx.set(1, 0, 0).applyQuaternion(rig.side[s].foot.quaternion)) * 180 / Math.PI)
      }
      if (spin > 1500 || twist > 80) bad.push(`${pattern} ${JSON.stringify(params)} spin=${Math.round(spin)} deg/s twist=${Math.round(twist)}`)
    }
    expect(bad).toEqual([])
  }, 300_000)
})
