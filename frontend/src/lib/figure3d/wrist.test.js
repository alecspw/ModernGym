import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { Mannequin, wristAngles, WRIST_SWING } from './rig.js'
import { Track, N } from './anim.js'
import { PATTERNS } from './patterns.js'
import { handsFor } from './scene.js'
import data from './exercise-patterns.json'
import { everySpec } from './spec.js'

// Wrists stay within what a wrist does and turn smoothly. Over a full cycle of every catalogue spec, with the hand
// shapes and grip the figure draws it with:
// - the hand leaves the forearm's line (flexion, extension, side bend) by at most WRIST_SWING degrees;
// - from one frame to the next (1/48 of a rep) the hand turns by under STEP degrees more than its forearm swings,
//   plus TURN degrees per metre it travels in that frame (a hand reaching for the floor turns as it goes): no
//   snapping. (The forearm's spin about its own axis does not show on the round forearm, so it is not counted.)
const STEP = 30, TURN = 400
describe('figure3d wrists', () => {
  it('keeps every wrist in its natural range and turning smoothly', () => {
    const rig = new Mannequin(), cur = new Float32Array(N), bad = new Set(), rel = { L: new THREE.Quaternion(), R: new THREE.Quaternion() }, was = { L: new THREE.Vector3(), R: new THREE.Vector3() }, axis = { L: new THREE.Vector3(), R: new THREE.Vector3() }, ax = new THREE.Vector3(), q = new THREE.Quaternion()
    for (const [pattern, params] of everySpec(data)) {
      const spec = PATTERNS[pattern](params || {}), frames = { hL: 'c', hR: 'c', fL: 'w', fR: 'w', ...spec.frames }
      const hands = handsFor(pattern, params || {}, spec), track = new Track(spec.keys), tag = `${pattern} ${params.variant || ''} ${params.equipment}`
      rig.handGrip.L = rig.handGrip.R = hands.grip
      for (const s of ['L', 'R']) rig.handShape[s] = hands.shape[s] || 'auto'
      // played as the scene plays it: 48 steps per rep, the second time round (the hand has settled into the loop)
      rig.dt = (spec.period || 3.2) / 48; rig.wristWarm.L = rig.wristWarm.R = false
      for (let i = 0; i <= 96; i++) {
        track.sample((i % 48) / 48, cur); rig.apply(cur, frames, 0, 0)
        if (i < 48) { for (const s of ['L', 'R']) { rel[s].copy(rig.side[s].hand.quaternion); was[s].copy(rig.hand[s]); axis[s].set(0, 1, 0).applyQuaternion(rig.side[s].fore.quaternion) } continue }
        for (const s of ['L', 'R']) {
          const F = rig.side[s].fore.quaternion, H = rig.side[s].hand.quaternion, a = wristAngles(F, H)
          if (a.swing > WRIST_SWING + 0.5) bad.add(`${tag}: ${s} wrist bent ${a.swing.toFixed(0)} deg`)
          q.copy(H); ax.set(0, 1, 0).applyQuaternion(F)
          if (i > 48) { const d = 2 * Math.acos(Math.min(1, Math.abs(q.dot(rel[s])))) * 180 / Math.PI; const lim = STEP + TURN * rig.hand[s].distanceTo(was[s]) + ax.angleTo(axis[s]) * 180 / Math.PI; if (d > lim) bad.add(`${tag}: ${s} hand snaps ${d.toFixed(0)} deg in a frame`) }
          rel[s].copy(q); was[s].copy(rig.hand[s]); axis[s].copy(ax)
        }
      }
    }
    expect([...bad]).toEqual([])
  }, 600_000)
})
