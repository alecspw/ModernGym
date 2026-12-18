import { describe, expect, it } from 'vitest'
import { hrRecovery } from './heart-rate.js'

const s = (at, avg, max, rest) => ({ w: 60, r: 8, done: true, at, hr: { avg, max }, ...(rest ? { restHr: { avg: rest, max: rest + 5 } } : {}) })

describe('hrRecovery', () => {
  it('reads the median drop from a set peak to the rest after it', () => {
    const w = { entries: [{ id: 'a', sets: [s(1, 120, 140, 110), s(2, 125, 150, 115), s(3, 130, 150, 100)] }] }
    expect(hrRecovery(w)).toEqual({ recovery: 35, drift: null })
  })
  it('reads the drift from the first three sets to the last three, by tick time', () => {
    const late = [s(40, 140, 150), s(50, 142, 152), s(60, 144, 155)]
    const early = [s(10, 120, 130), s(20, 122, 132), s(30, 124, 134)]
    expect(hrRecovery({ entries: [{ id: 'b', sets: late }, { id: 'a', sets: early }] })).toEqual({ recovery: null, drift: 20 })
  })
  it('leaves out warm-ups, and is null without enough readings', () => {
    const w = { entries: [{ id: 'a', sets: [{ ...s(1, 100, 110, 80), warmup: true }, s(2, 120, 140, 110), { w: 60, r: 8 }] }] }
    expect(hrRecovery(w)).toBeNull()
    expect(hrRecovery(null)).toBeNull()
  })
})
