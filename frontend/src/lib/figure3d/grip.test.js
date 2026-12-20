import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { Mannequin } from './rig.js'
import { Track, N } from './anim.js'
import { PATTERNS, GRIP_W } from './patterns.js'
import { lineEnds, KNOT } from './props.js'
import data from './exercise-patterns.json'
import { everySpec } from './spec.js'

const SPECS = everySpec(data)

// Props move only with the hands that hold them. Over a full cycle of every catalogue spec:
// - a rope, band, cable, strap or lever that ends at a hand has that end in the hand, every frame;
// - a rope attachment's knot stays just under the hands and each strand ends in its fist;
// - an implement held in both hands (ball, plate, one dumbbell or kettlebell, a handle) has both hands on it,
//   and a bar is long enough for the grip on it.
const BAR_HALF = { barbell: 0.76, ezbar: 0.6 }
const HANDS = new Set(['handL', 'handR'])

describe('figure3d props follow the hands', () => {
  it('keeps every gripped end in the hand over the whole cycle', () => {
    const rig = new Mannequin(), cur = new Float32Array(N), bad = new Set(), a = new THREE.Vector3(), c = new THREE.Vector3()
    const specs = SPECS
    for (const [pattern, params] of specs) {
      const spec = PATTERNS[pattern](params || {})
      const frames = { hL: 'c', hR: 'c', fL: 'w', fR: 'w', ...spec.frames }
      const track = new Track(spec.keys), tag = `${pattern} ${params.variant || ''} ${params.equipment}`
      for (let i = 0; i < 48; i++) {
        track.sample(i / 48, cur); rig.apply(cur, frames, 0, 0)
        for (const flipped of [false, true]) for (const l of spec.lines || []) {
          lineEnds(rig, l, flipped, a, c)
          for (const [ref, off, p] of [[l.from, l.fromOff, a], [l.to, l.toOff, c]]) {
            if (off || !HANDS.has(ref)) continue
            const s = (ref === 'handL') !== flipped ? 'L' : 'R'
            if (p.distanceTo(rig.hand[s]) > 1e-4) bad.add(`${tag}: ${l.kind} end off the ${ref}`)
          }
          if (l.to === 'knot') {
            const mid = a.clone().copy(rig.hand.L).add(rig.hand.R).multiplyScalar(0.5)
            if (c.distanceTo(mid) > KNOT + 1e-4) bad.add(`${tag}: rope knot left the hands`)
          }
        }
        const sep = rig.hand.L.distanceTo(rig.hand.R)
        for (const h of spec.held || []) {
          if (h.node !== 'hands') continue
          const w = GRIP_W[h.name], half = h.name === 'bar' ? (h.o?.len || 0.7) / 2 : BAR_HALF[h.name]
          if (w && sep > w + 0.05) bad.add(`${tag}: ${h.name} between hands ${sep.toFixed(2)} m apart`)
          if (half && sep / 2 > half - 0.02) bad.add(`${tag}: hands off the ends of the ${h.name} (${sep.toFixed(2)} m)`)
          if (h.name === 'rope') bad.add(`${tag}: rigid rope attachment (use the knot and strands)`)
        }
      }
    }
    expect([...bad]).toEqual([])
    expect(specs.length).toBeGreaterThan(100)
  }, 300_000)

  it('waves battle ropes from the hands, anchored at the far end', () => {
    const spec = PATTERNS.woodchop({ variant: 'ropes', equipment: 'rope' })
    const waves = spec.lines.filter(l => l.wave)
    expect(waves.length).toBe(2)
    for (const l of waves) { expect(HANDS.has(l.to)).toBe(true); expect(Array.isArray(l.from)).toBe(true) }
  })
})
