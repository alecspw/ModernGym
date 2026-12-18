import { describe, it, expect } from 'vitest'
import { barSpeedReps, velocityLoss, verticalAccel, G } from './bar-speed.js'

// A synthetic set at 100 Hz: still, then each rep lowers 0.5 m in 1.5 s, pauses, lifts 0.5 m in
// `up` seconds with a smooth (sine) velocity profile, pauses at the top. The phone is tilted, so
// gravity is not on one axis, and the lift happens along gravity.
function lift(ups, tilt = 0.35) {
  const dt = 10, out = []
  const ux = Math.sin(tilt), uz = Math.cos(tilt)      // the up direction in phone axes
  let t = 0
  const push = a => { out.push({ t, x: (a + G) * ux, y: 0, z: (a + G) * uz }); t += dt }
  const still = ms => { for (let k = 0; k < ms / dt; k++) push(0) }
  // velocity v(τ) = vmax·sin(πτ/T) moves d = 2·vmax·T/π; acceleration is its derivative.
  const move = (d, T, dir) => {
    const vmax = (d * Math.PI) / (2 * T)
    for (let k = 0; k < (T * 1000) / dt; k++) push(dir * vmax * (Math.PI / T) * Math.cos((Math.PI * (k * dt / 1000)) / T))
  }
  still(1000)
  for (const up of ups) { move(0.5, 1.5, -1); still(300); move(0.5, up, 1); still(400) }
  still(600)
  return out
}

describe('bar speed', () => {
  it('finds gravity and leaves no acceleration while still', () => {
    const acc = verticalAccel(lift([]))
    expect(Math.max(...acc.map(p => Math.abs(p.a)))).toBeLessThan(0.01)
  })

  it('reads each rep’s mean lifting velocity', () => {
    const reps = barSpeedReps(lift([0.8, 1.0, 1.25]))
    expect(reps).toHaveLength(3)
    // 0.5 m in 0.8 s, 1.0 s, 1.25 s: 0.625, 0.5, 0.4 m/s.
    expect(reps[0].mean).toBeCloseTo(0.625, 1)
    expect(reps[1].mean).toBeCloseTo(0.5, 1)
    expect(reps[2].mean).toBeCloseTo(0.4, 1)
    for (const r of reps) expect(r.rom).toBeCloseTo(0.5, 1)
  })

  it('works with the phone held flat too', () => {
    expect(barSpeedReps(lift([1], 0))[0].mean).toBeCloseTo(0.5, 1)
  })

  it('says how much speed the set lost', () => {
    expect(velocityLoss([0.6, 0.55, 0.45])).toBe(0.25)
    expect(velocityLoss([0.5])).toBeNull()
  })
})

describe('bar speed with a real sensor’s flaws', () => {
  it('holds up with noise and a small bias', () => {
    let seed = 7
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5 }
    const noisy = lift([0.8, 1.0, 1.25]).map(s => ({ ...s, x: s.x + 0.04 + rnd() * 0.2, y: s.y + rnd() * 0.2, z: s.z + 0.03 + rnd() * 0.2 }))
    const reps = barSpeedReps(noisy)
    expect(reps).toHaveLength(3)
    expect(Math.abs(reps[0].mean - 0.625)).toBeLessThan(0.1)
    expect(Math.abs(reps[2].mean - 0.4)).toBeLessThan(0.1)
    expect(velocityLoss(reps.map(r => r.mean))).toBeGreaterThan(0.2)
  })
})

describe('velLabel', () => {
  it('shows the best rep, or nothing', async () => {
    const { velLabel } = await import('./bar-speed.js')
    expect(velLabel({ vel: [0.5, 0.62, 0.4] })).toBe(' · ↑ 0.62 m/s')
    expect(velLabel({})).toBe('')
  })
})
