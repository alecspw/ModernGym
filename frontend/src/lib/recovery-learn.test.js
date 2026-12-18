import { describe, it, expect } from 'vitest'
import { fatigueOf, fatigueHalfLifeOf } from './recovery.ts'
import { impliedFactor, addFeel, factorOf, personalHalfLives, resetFeel, FACTOR_MIN, FACTOR_MAX } from './recovery-learn.js'

const H = 3600000
const now = Date.UTC(2026, 5, 10, 12)
// Four hard squat sets 30 hours ago: quads are fading.
const squat = { id: 'w1', d: '2026-06-09', start: now - 30 * H, end: now - 29 * H, entries: [{ id: '0043', sets: [1, 2, 3, 4].map(() => ({ w: 100, r: 5, rir: 1, done: true })) }] }
const S0 = () => ({ unit: 'kg', workouts: [squat] })

describe('recovery that learns', () => {
  it('a longer half-life keeps a muscle tired longer', () => {
    const d = fatigueOf([squat], now, { unit: 'kg' }).quadriceps
    const slow = fatigueOf([squat], now, { unit: 'kg', halfLives: { quadriceps: fatigueHalfLifeOf('quadriceps') * 2 } }).quadriceps
    expect(d).toBeGreaterThan(0)
    expect(slow).toBeGreaterThan(d)
  })

  it('"ready" while the model says fatigued means a faster recovery, "tired" a slower one', () => {
    expect(impliedFactor([squat], now, 'quadriceps', 'ready', { unit: 'kg' })).toBeLessThan(1)
    expect(impliedFactor([squat], now, 'quadriceps', 'tired', { unit: 'kg' })).toBeGreaterThan(1)
    expect(impliedFactor([], now, 'quadriceps', 'ready')).toBe(1)
  })

  it('blends answers toward the default and stays in bounds', () => {
    const s = S0()
    addFeel(s, 'quadriceps', 'ready', now, { unit: 'kg' })
    const one = factorOf(s, 'quadriceps')
    expect(one).toBeLessThan(1)
    expect(one).toBeGreaterThanOrEqual(FACTOR_MIN)
    for (let i = 0; i < 5; i++) addFeel(s, 'quadriceps', 'ready', now, { unit: 'kg' })
    expect(factorOf(s, 'quadriceps')).toBeLessThan(one)
    expect(factorOf({ recoveryFeel: { calves: [{ f: 99 }] } }, 'calves')).toBeLessThanOrEqual(FACTOR_MAX)
  })

  it('feeds the model and resets', () => {
    const s = S0()
    addFeel(s, 'quadriceps', 'ready', now, { unit: 'kg' })
    const own = personalHalfLives(s)
    expect(own.quadriceps).toBeLessThan(fatigueHalfLifeOf('quadriceps'))
    const after = fatigueOf(s.workouts, now, { unit: 'kg', halfLives: own }).quadriceps
    expect(after).toBeLessThan(fatigueOf(s.workouts, now, { unit: 'kg' }).quadriceps)
    resetFeel(s, 'quadriceps')
    expect(personalHalfLives(s)).toEqual({})
  })
})
