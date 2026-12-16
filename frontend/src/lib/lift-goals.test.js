import { describe, it, expect } from 'vitest'
import { projectGoal } from './lift-goals.js'

const today = '2026-12-01'
const T = Date.parse(today + 'T00:00:00Z'), DAY = 86400000
// One point a week for `n` weeks ending today, from `start` changing by `step` a week.
const weekly = (n, start, step) => Array.from({ length: n }, (_, i) => ({ t: T - (n - 1 - i) * 7 * DAY, y: start + i * step }))

describe('projectGoal', () => {
  it('projects a rising series', () => {
    const r = projectGoal(weekly(8, 100, 2.5), 130, today) // ends at 117.5, +2.5/week: 5 weeks more
    expect(r.perWeek).toBeCloseTo(2.5, 5)
    expect(r.date).toBe('2027-01-05') // 35 days on
  })
  it('is null for a flat or a falling series', () => {
    expect(projectGoal(weekly(8, 100, 0), 130, today)).toBeNull()
    expect(projectGoal(weekly(8, 100, -2), 130, today)).toBeNull()
  })
  it('needs four points in the last 12 weeks', () => {
    expect(projectGoal(weekly(3, 100, 5), 130, today)).toBeNull()
    expect(projectGoal(weekly(8, 100, 2.5).map((p, i) => (i < 5 ? { ...p, t: p.t - 200 * DAY } : p)), 130, today)).toBeNull()
  })
  it('says reached once a point is at the goal', () => {
    expect(projectGoal(weekly(2, 100, 20), 120, today)).toEqual({ reached: true })
  })
  it('gives up beyond two years', () => {
    expect(projectGoal(weekly(8, 100, 0.1), 200, today)).toBeNull()
  })
})
