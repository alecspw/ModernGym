import { describe, expect, it } from 'vitest'
import { tierOf, medalsOf, medalTally, WORKOUT_STEPS } from './medals.js'

describe('medal tiers', () => {
  it('is locked below the first step and points at the next one', () => {
    expect(tierOf(12, WORKOUT_STEPS)).toEqual({ tier: null, next: 25, value: 12 })
    expect(tierOf(25, WORKOUT_STEPS)).toEqual({ tier: 'bronze', next: 100, value: 25 })
    expect(tierOf(120, WORKOUT_STEPS)).toEqual({ tier: 'silver', next: 250, value: 120 })
    expect(tierOf(999, WORKOUT_STEPS)).toEqual({ tier: 'gold', next: null, value: 999 })
  })
})

describe('medals', () => {
  it('lists the milestones first, then lifts with records, most first', () => {
    const list = medalsOf({ workouts: 30, bestStreak: 13, volume: 60000, liftPrs: { a: 2, b: 11, c: 0 } })
    expect(list.map(m => m.id)).toEqual(['workouts', 'streak', 'volume', 'lift:b', 'lift:a'])
    expect(list.map(m => m.tier)).toEqual(['bronze', 'silver', 'bronze', 'silver', null])
    expect(medalTally(list)).toEqual({ bronze: 2, silver: 2, gold: 0 })
  })
  it('uses round pound steps in a pound profile', () => {
    expect(medalsOf({ volume: 60000, unit: 'lb' })[2].tier).toBe(null)
    expect(medalsOf({ volume: 100000, unit: 'lb' })[2].tier).toBe('bronze')
  })
})
