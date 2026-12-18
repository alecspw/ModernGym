import { describe, it, expect } from 'vitest'
import { projectGoal, goalStatus, goalPlan } from './lift-goals.js'

const today = '2026-12-01'
const T = Date.parse(today + 'T12:00:00Z'), DAY = 86400000
// Two sessions a week for `n` weeks ending today, from `start` changing by `step` a week.
const series = (n, start, step) => Array.from({ length: 2 * n }, (_, i) => ({ t: T - (2 * n - 1 - i) * 3.5 * DAY, y: start + i * step / 2 }))

describe('projectGoal', () => {
  it('projects a rising series with a date range', () => {
    const r = projectGoal(series(8, 100, 1), 110, today) // ends at 107.5, +1/week: about 3 weeks more
    expect(r.perWeek).toBeCloseTo(1, 5)
    expect(r.date).toBe('2026-12-19')
    expect(r.earliest <= r.date && r.date <= r.latest).toBe(true)
  })
  it('is null for a flat or a falling series', () => {
    expect(projectGoal(series(8, 100, 0).map((p, i) => ({ ...p, y: p.y + (i % 3) * 0.5 })), 130, today)).toBeNull()
    expect(projectGoal(series(8, 100, -2), 130, today)).toBeNull()
  })
  it('needs six recent sessions over three weeks', () => {
    expect(projectGoal(series(2, 100, 1), 110, today)).toBeNull()
    expect(projectGoal(series(8, 100, 1).map(p => ({ ...p, t: p.t - 60 * DAY })), 110, today)).toBeNull()
  })
  it('says reached once a point is at the goal', () => {
    expect(projectGoal(series(2, 100, 20), 120, today)).toEqual({ reached: true })
  })
  it('gives no date past 12 weeks', () => {
    expect(projectGoal(series(8, 100, 0.5), 200, today)).toBeNull()
    const r = projectGoal(series(8, 100, 1), 118, today) // likely about 10 weeks: dated, never past 84 days
    expect(r.date <= '2027-02-23').toBe(true)
  })
  it('one outlier session barely moves the date', () => {
    const base = series(10, 100, 1), bad = base.map((p, i) => (i === base.length - 3 ? { ...p, y: p.y * 0.9 } : p)) // a bad day
    const a = projectGoal(base, 113, today), b = projectGoal(bad, 113, today)
    expect(Math.abs(Date.parse(a.date) - Date.parse(b.date)) / DAY).toBeLessThanOrEqual(7)
  })
})

describe('goalStatus', () => {
  it('measures progress from the estimate when the goal was set', () => {
    const r = goalStatus({ series: series(8, 100, 1), target: 110, from: 100, today })
    expect(r.current).toBeCloseTo(107.5, 5)
    expect(r.gain).toBeCloseTo(7.5, 5)
    expect(r.pct).toBeCloseTo(0.75, 5)
    expect(r.reached).toBe(false)
    expect(r.pace).toBeNull()
  })
  it('reads the start from the series when an older goal has none', () => {
    const s = series(8, 100, 1)
    const r = goalStatus({ series: s, target: 110, setAt: s[4].t, today })
    expect(r.start).toBe(s[4].y)
  })
  it('is on pace when the trend gets there by the date, behind when not', () => {
    expect(goalStatus({ series: series(8, 100, 1), target: 110, from: 100, by: '2027-01-15', today }).pace).toBe('on')
    expect(goalStatus({ series: series(8, 100, 1), target: 110, from: 100, by: '2026-12-08', today }).pace).toBe('behind')
    expect(goalStatus({ series: series(8, 100, 1), target: 110, from: 100, by: '2026-11-01', today }).pace).toBe('behind')
    expect(goalStatus({ series: series(8, 100, 0), target: 130, from: 100, by: '2027-01-15', today }).pace).toBe('behind')
  })
  it('is full once reached, and empty without history', () => {
    expect(goalStatus({ series: series(8, 100, 1), target: 105, from: 100, today })).toMatchObject({ reached: true, pct: 1 })
    expect(goalStatus({ series: [], target: 105, from: 100, today })).toMatchObject({ current: null, pct: 0 })
    expect(goalStatus({ series: [], target: 0, today })).toBeNull()
  })
})

describe('goalPlan', () => {
  const setAt = Date.parse('2026-10-22T12:00:00Z')
  const base = { start: 187, target: 222.5, setAt, by: '2026-11-22' }
  it('draws a straight line from the start to the goal on the deadline', () => {
    const p = goalPlan({ ...base, current: 217.8, today: '2026-10-28' })
    expect(p.planToday).toBeCloseTo(187 + 35.5 * 6 / 31, 5)
    expect(p.ahead).toBeGreaterThan(0)
    expect(p.remaining).toBeCloseTo(4.7, 5)
    expect(p.perWeek).toBeCloseTo(4.7 / (25 / 7), 5)
  })
  it('says behind when the estimate is under the line', () => {
    expect(goalPlan({ ...base, current: 188, today: '2026-11-15' }).ahead).toBeLessThan(0)
  })
  it('asks for the rest within a week once the deadline is near or past', () => {
    const p = goalPlan({ ...base, current: 200, today: '2026-11-30' })
    expect(p.planToday).toBe(222.5)
    expect(p.perWeek).toBeCloseTo(22.5, 5)
  })
  it('has nothing left once reached', () => {
    expect(goalPlan({ ...base, current: 230, today: '2026-11-01' }).remaining).toBe(0)
  })
  it('is null without a deadline, a start or a set date', () => {
    expect(goalPlan({ ...base, by: null, current: 200, today: '2026-11-01' })).toBe(null)
    expect(goalPlan({ ...base, start: null, current: 200, today: '2026-11-01' })).toBe(null)
    expect(goalPlan({ ...base, setAt: undefined, current: 200, today: '2026-11-01' })).toBe(null)
  })
})

describe('goalPlan without an estimate', () => {
  it('is null rather than reading a missing estimate as zero', () => {
    expect(goalPlan({ start: 80, target: 100, current: null, setAt: Date.parse('2026-10-01T12:00:00Z'), by: '2026-12-01', today: '2026-11-01' })).toBe(null)
  })
})
