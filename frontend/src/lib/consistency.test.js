import { describe, expect, it } from 'vitest'
import { consistencyOf, slotOf } from './consistency.ts'
import { TODAY, wo, rows, stateOf, back, steady } from './analytics-e.fixtures.js'

describe('slotOf', () => {
  it('buckets the hour', () => {
    expect([4, 5, 11, 12, 16, 17, 21, 22, 0].map(slotOf)).toEqual(['night', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night', 'night'])
  })
})

describe('consistencyOf', () => {
  it('weekday and time-of-day counts, week start respected', () => {
    // 2026-12-14 Mon, 12-16 Wed, 12-15 Tue
    const S = stateOf([wo('2026-12-14', rows(1), { h: 7 }), wo('2026-12-14', rows(1), { h: 18 }), wo('2026-12-16', rows(1), { h: 13 }), wo('2026-12-15', rows(1), { h: 23 }), wo('2026-12-07', rows(1), { h: 6 }), wo('2026-12-09', rows(1), { h: 6 })])
    const c = consistencyOf(S, TODAY)
    expect(c.weekday.map(x => x.dow)).toEqual([1, 2, 3, 4, 5, 6, 0])
    expect(c.weekday[0].n).toBe(3)
    expect(c.topDay).toBe(1)
    expect(Object.fromEntries(c.slots.map(s => [s.key, s.n]))).toEqual({ morning: 3, afternoon: 1, evening: 1, night: 1 })
    expect(consistencyOf({ ...S, weekStart: 0 }, TODAY).weekday[0].dow).toBe(0)
  })
  it('a record with no start time is left out of time of day, not put at noon', () => {
    const c = consistencyOf(stateOf([wo(back(1), rows(1), { timed: false }), wo(back(2))]), TODAY)
    expect(c.total).toBe(2)
    expect(c.timed).toBe(1)
  })
  it('weeks: calendar run, the empty running week does not break it', () => {
    const S = stateOf([wo(back(7)), wo(back(14)), wo(back(21)), wo(back(35))])
    const c = consistencyOf(S, TODAY)
    expect(c.weeks).toHaveLength(12)
    expect(c.weeks.at(-1)).toMatchObject({ current: true, n: 0 })
    expect(c.weeksTrained).toBe(4)
    expect(c.run).toBe(3)
  })
  it('session length: weekly median, short and overnight sessions ignored', () => {
    const S = stateOf([wo(back(1), rows(1), { mins: 40 }), wo(back(2), rows(1), { mins: 60 }), wo(back(3), rows(1), { mins: 2 }), wo(back(4), rows(1), { mins: 900 }), wo(back(8), rows(1), { mins: 90 })])
    const c = consistencyOf(S, TODAY)
    expect(c.length.map(l => l.min)).toEqual([90, 50])
  })
  it('sparse data: not enough for a pattern, nothing throws', () => {
    const c = consistencyOf(stateOf([wo(back(1))]), TODAY)
    expect(c.enough).toBe(false)
    expect(c.topDay).toBe(null)
    expect(consistencyOf(stateOf([]), TODAY).total).toBe(0)
    expect(consistencyOf({}, TODAY).total).toBe(0)
  })
  it('1,200 workouts under 50 ms', () => {
    const S = stateOf(Array.from({ length: 1200 }, (_, i) => wo(back(Math.floor(i / 1.6)), rows(3))))
    const t0 = performance.now()
    consistencyOf(S, TODAY)
    expect(performance.now() - t0).toBeLessThan(50)
    void steady
  })
})
