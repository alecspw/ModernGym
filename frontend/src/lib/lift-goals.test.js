import { describe, it, expect } from 'vitest'
import { projectGoal } from './lift-goals.js'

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
