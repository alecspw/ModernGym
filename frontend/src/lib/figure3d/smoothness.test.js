import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { Mannequin } from './rig.js'
import { Track, N } from './anim.js'
import { PATTERNS } from './patterns.js'
import data from './exercise-patterns.json'
import { everySpec } from './spec.js'

const SPECS = everySpec(data)

// Smoothness: hands, feet, hips and elbows sampled at 60 fps over one rep, for every catalogue spec. A joint
// that snaps (an elbow popping straight at full reach, a key with a bad tangent) shows as a spike in
// acceleration far above what the movement's speed explains; a whip shows as an impossible speed. Ballistic
// movements (jumps, the Olympic lifts, sprints and the machines that reuse the run) really do accelerate hard,
// so they get a higher ceiling.
const LIMIT = { jump: 120, run: 80, cardio_machine: 80, clean: 80, burpee: 80, jumping_jack: 60, snatch: 80, thruster: 60, upright_row: 70, romanian_deadlift: 60 } // the last two hold the high pulls and kettlebell swings
const DEFAULT = 40 // m/s^2; the strength movements peak around 10-25, the elbow snap this guards against was 71
const MAX_SPEED = 8 // m/s; a real arm swing in a jump peaks at about 6

describe('figure3d smoothness', () => {
  it('moves every catalogue spec without snaps or whips', () => {
    const rig = new Mannequin(), cur = new Float32Array(N), bad = [], seen = new Set()
    for (const [pattern, params] of SPECS) {
      const spec = PATTERNS[pattern](params || {})
      const key = pattern + JSON.stringify([spec.keys, spec.frames])
      if (seen.has(key)) continue
      seen.add(key)
      const frames = { hL: 'c', hR: 'c', fL: 'w', fR: 'w', ...spec.frames }
      const track = new Track(spec.keys), F = Math.round((spec.period || 3.2) * 60), pts = []
      for (let i = 0; i <= F + 1; i++) {
        track.sample(i / F, cur); rig.apply(cur, frames, 0, 0)
        const e = new THREE.Vector3(), p = new THREE.Vector3()
        rig.limb.foreL.getWorldPosition(e); rig.pelvis.getWorldPosition(p)
        pts.push([rig.hand.L.clone(), rig.hand.R.clone(), rig.ankle.L.clone(), rig.ankle.R.clone(), p, e])
      }
      let acc = 0, speed = 0
      const d = new THREE.Vector3()
      for (let i = 1; i < pts.length - 1; i++) for (let k = 0; k < pts[i].length; k++) {
        acc = Math.max(acc, d.addVectors(pts[i - 1][k], pts[i + 1][k]).sub(pts[i][k]).sub(pts[i][k]).length() * 3600)
        speed = Math.max(speed, pts[i][k].distanceTo(pts[i + 1][k]) * 60)
      }
      if (acc > (LIMIT[pattern] || DEFAULT) || speed > MAX_SPEED) bad.push(`${pattern} ${JSON.stringify(params)} acc=${acc.toFixed(1)} m/s2 speed=${speed.toFixed(2)} m/s`)
    }
    expect(bad).toEqual([])
  }, 300_000) // every catalogue spec, several hundred since the 1.4 variants: slow CI runners need more than 5 s
})
