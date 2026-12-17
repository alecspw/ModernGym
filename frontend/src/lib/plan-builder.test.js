import { describe, expect, it } from 'vitest'
import { generatePlan, materializePlan, applyBuiltPlan, undoBuiltPlan, pickSplit, progressionFor, exercisesFor } from './plan-builder.js'

const base = { goal: 'muscle', days: 3, minutes: 60, level: 'intermediate' }

describe('plan builder', () => {
  it('picks the split from days and experience', () => {
    expect(pickSplit(2, 'advanced')).toBe('full-body')
    expect(pickSplit(3, 'beginner')).toBe('full-body')
    expect(pickSplit(4, 'advanced')).toBe('upper-lower')
    expect(pickSplit(5, 'beginner')).toBe('upper-lower')
    expect(pickSplit(6, 'intermediate')).toBe('ppl')
  })
  it('returns null for incomplete answers', () => {
    expect(generatePlan({ ...base, goal: 'x' })).toBeNull()
    expect(generatePlan({ ...base, days: 7 })).toBeNull()
  })
  it('schedules one routine per training day', () => {
    for (const days of [2, 3, 4, 5, 6]) {
      const p = generatePlan({ ...base, days })
      expect(p.schedule).toHaveLength(days)
      expect(new Set(p.schedule.map(s => s.day)).size).toBe(days)
    }
    const six = generatePlan({ ...base, days: 6, level: 'advanced' })
    expect(six.routines.map(r => r.key)).toEqual(['push', 'pull', 'legs'])
  })
  it('sets sets x reps from the goal and trims to the session length', () => {
    const s = generatePlan({ ...base, goal: 'strength', minutes: 30 })
    for (const r of s.routines) {
      expect(r.lines.length).toBeLessThanOrEqual(exercisesFor(30))
      expect(r.lines[0].slice(1)).toEqual([5, 5])
      expect(r.lines[2].slice(1)).toEqual([3, 8])
    }
    const b = generatePlan({ ...base, goal: 'strength', level: 'beginner' })
    expect(b.routines[0].lines[0].slice(1)).toEqual([3, 5])
  })
  it('picks the progression rule from experience', () => {
    expect(progressionFor('beginner')).toBe('linear')
    expect(generatePlan({ ...base, level: 'advanced' }).prog).toBe('undulating')
  })
  it('fits the routines to the equipment', () => {
    const p = generatePlan({ ...base, equipment: ['dumbbell', 'bench', 'adjustable bench'] })
    expect(p.fit).toBeTruthy()
    expect(p.fit.swapped + p.fit.dropped).toBeGreaterThan(0)
  })
  it('applies and undoes the plan', () => {
    const s = { routines: [{ id: 'old', name: 'Old', ex: [] }], week: { 1: ['old'], 0: ['old'] }, scheduleMode: 'rotation' }
    const built = materializePlan(generatePlan(base))
    expect(built.routines.every(r => r.prog === 'double' && r.ex.length)).toBe(true)
    const before = applyBuiltPlan(s, built)
    expect(s.routines).toHaveLength(1 + built.routines.length)
    expect(s.week[0]).toEqual([])
    expect(s.week[1]).toEqual([built.week[0].routineId])
    expect(s.scheduleMode).toBe('week')
    undoBuiltPlan(s, before)
    expect(s.routines.map(r => r.id)).toEqual(['old'])
    expect(s.week[1]).toEqual(['old'])
    expect(s.scheduleMode).toBe('rotation')
  })
})
