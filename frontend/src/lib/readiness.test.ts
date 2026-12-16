import { describe, expect, it } from 'vitest'
import { readiness, plannedFatigue } from './readiness.ts'

const TODAY = '2026-12-16'
const iso = (n: number) => new Date(new Date(TODAY + 'T12:00:00').getTime() - n * 86400000).toISOString().slice(0, 10)
// 14 usual days: 7.5 h, 55 bpm, 60 ms (a little jitter so the spread is real), then today.
const mk = (t: { sleepMin?: number, rhr?: number, hrv?: number }, only?: 'sleepMin') => {
  const days: Record<string, any> = {}
  for (let i = 1; i <= 14; i++) days[iso(i)] = { sleepMin: 450 + (i % 3) * 10, ...(only ? {} : { rhr: 55 + (i % 2), hrv: 60 + (i % 4) }) }
  days[TODAY] = t
  return days
}

describe('readiness', () => {
  it('pushes on a good night, low pulse, high HRV', () => {
    const r = readiness(mk({ sleepMin: 540, rhr: 52, hrv: 72 }), { today: TODAY })!
    expect(r.level).toBe('push')
    expect(r.score).toBeGreaterThanOrEqual(65)
    expect(r.reasons.length).toBeLessThanOrEqual(2)
    expect(r.reasons.every(x => x.good)).toBe(true)
  })
  it('goes easy on a short night with a high pulse and low HRV, naming the worst signals', () => {
    const r = readiness(mk({ sleepMin: 312, rhr: 63, hrv: 44 }), { today: TODAY })!
    expect(r.level).toBe('easy')
    expect(r.reasons).toHaveLength(2)
    expect(r.reasons.every(x => !x.good)).toBe(true)
    const sl = r.signals.find(x => x.key === 'sleep')!
    expect(sl.v).toBeCloseTo(5.2, 1)
  })
  it('is normal on a usual day', () => {
    const r = readiness(mk({ sleepMin: 455, rhr: 55, hrv: 61 }), { today: TODAY })!
    expect(r.level).toBe('normal')
  })
  it('is null with fewer than two signals', () => {
    expect(readiness(mk({ sleepMin: 300 }, 'sleepMin'), { today: TODAY })).toBeNull()
    expect(readiness({}, { today: TODAY, load: 0.8 })).toBeNull()
    expect(readiness(null, { today: TODAY })).toBeNull()
  })
  it('needs five baseline days per vital', () => {
    const days: Record<string, any> = { [TODAY]: { sleepMin: 300, rhr: 70 } }
    for (let i = 1; i <= 4; i++) days[iso(i)] = { sleepMin: 450, rhr: 55 }
    expect(readiness(days, { today: TODAY })).toBeNull()
    expect(readiness(days, { today: TODAY, load: 0.9, check: 1 })!.signals.map(x => x.key)).toEqual(['load', 'check'])
  })
  it('falls back to yesterday when today has no reading yet', () => {
    const days = mk({}); days[iso(1)] = { sleepMin: 300, rhr: 64, hrv: 45 }
    expect(readiness(days, { today: TODAY })!.level).toBe('easy')
  })
  it('works from load and check-in on top of one vital', () => {
    const tired = readiness(mk({ sleepMin: 450 }, 'sleepMin'), { today: TODAY, load: 0.9, check: 1.5 })!
    expect(tired.level).toBe('easy')
    const fresh = readiness(mk({ sleepMin: 450 }, 'sleepMin'), { today: TODAY, load: 0, check: 4.5 })!
    expect(fresh.level).toBe('push')
  })
  it('keeps a nonsense reading inside 0..100', () => {
    const r = readiness(mk({ sleepMin: 5000, rhr: 1, hrv: 9999 }), { today: TODAY })!
    expect(r.score).toBeLessThanOrEqual(100)
    expect(r.score).toBeGreaterThanOrEqual(0)
  })
})

describe('plannedFatigue', () => {
  it('weights fatigue by planned sets and ignores untouched muscles', () => {
    expect(plannedFatigue({ chest: 0.8, lats: 0.2, quadriceps: 1 }, { chest: 3, lats: 1, quadriceps: 0.4 })).toBeCloseTo(0.65)
    expect(plannedFatigue({}, {})).toBeNull()
  })
})
