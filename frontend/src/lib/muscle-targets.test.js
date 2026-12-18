import { describe, expect, test } from 'vitest'
import { weeklyMuscleSets, targetOf, statusOf, mostRoom, withTarget, DEFAULT_TARGETS } from './muscle-targets.js'

const BENCH = '0025', SQUAT = '0043'
const TODAY = '2026-10-28'   // a Wednesday
const wk = (d, id, n, extra = {}) => ({ id: d + id, d, start: 1, entries: [{ id, sets: Array.from({ length: n }, () => ({ w: 60, r: 8, done: true })), ...extra }] })

describe('weekly sets per muscle', () => {
  test('counts this week’s working sets, primary 1, supporting 0.4, warm-ups and last week left out', () => {
    const S = { weekStart: 1, workouts: [
      wk('2026-10-26', BENCH, 4),
      wk('2026-10-27', SQUAT, 3),
      wk('2026-10-20', BENCH, 10),
      { id: 'warm', d: '2026-10-27', start: 1, entries: [{ id: BENCH, sets: [{ w: 40, r: 5, done: true, phase: 'warmup' }, { w: 60, r: 8, done: false }] }] },
    ] }
    const rows = Object.fromEntries(weeklyMuscleSets(S, TODAY).map(r => [r.slug, r]))
    expect(rows.chest).toMatchObject({ sets: 4, lo: 10, hi: 20, status: 'below' })
    expect(rows.triceps.sets).toBeCloseTo(1.6)
    expect(rows.quadriceps.sets).toBe(3)
    expect(Object.keys(rows)).toEqual(Object.keys(DEFAULT_TARGETS))
  })
  test('in range and above it', () => {
    expect(statusOf(10, [10, 20])).toBe('in')
    expect(statusOf(20, [10, 20])).toBe('in')
    expect(statusOf(21, [10, 20])).toBe('above')
    expect(statusOf(9.6, [10, 20])).toBe('below')
  })
  test('your own range wins, a broken one falls back to the default', () => {
    expect(targetOf({ muscleTargets: { chest: [12, 16] } }, 'chest')).toEqual([12, 16])
    expect(targetOf({ muscleTargets: { chest: [16, 12] } }, 'chest')).toEqual([10, 20])
    expect(targetOf({}, 'nope')).toBe(null)
  })
  test('setting a range: put in order, and the default stored as no override', () => {
    expect(withTarget({}, 'chest', [18, 12])).toEqual({ chest: [12, 18] })
    expect(withTarget({ chest: [12, 18] }, 'chest', [10, 20])).toEqual({})
    expect(withTarget({ chest: [12, 18] }, 'chest', null)).toEqual({})
  })
  test('the most room is the muscle furthest under its low end, by share', () => {
    const rows = [{ slug: 'a', sets: 0, lo: 4, status: 'below' }, { slug: 'b', sets: 5, lo: 10, status: 'below' }, { slug: 'c', sets: 30, lo: 10, status: 'above' }]
    expect(mostRoom(rows).slug).toBe('a')
    expect(mostRoom([{ slug: 'c', status: 'in' }])).toBe(null)
  })
})

describe('your own muscle list (#1865)', () => {
  test('is the main muscles until changed', async () => {
    const { targetMusclesOf, TARGET_MUSCLES } = await import('./muscle-targets.js')
    expect(targetMusclesOf({})).toEqual(TARGET_MUSCLES)
  })
  test('adds a muscle with a starting range, and drops one without losing its range', async () => {
    const { targetMusclesOf, targetOf, withMuscles, TARGET_MUSCLES } = await import('./muscle-targets.js')
    const S = { targetMuscles: withMuscles([...TARGET_MUSCLES.filter(m => m !== 'abs'), 'forearm', 'nope']), muscleTargets: { abs: [2, 9] } }
    expect(targetMusclesOf(S)).toContain('forearm')
    expect(targetMusclesOf(S)).not.toContain('abs')
    expect(targetMusclesOf(S)).not.toContain('nope')
    expect(targetMusclesOf(S).at(-1)).toBe('forearm')
    expect(targetOf(S, 'forearm')).toEqual([4, 12])
    expect(targetOf(S, 'abs')).toBeNull()
    expect(targetOf({ ...S, targetMuscles: [...S.targetMuscles, 'abs'] }, 'abs')).toEqual([2, 9])
  })
  test('stores nothing for the default list, and counts the week over the list', async () => {
    const { withMuscles, weeklyMuscleSets, TARGET_MUSCLES } = await import('./muscle-targets.js')
    expect(withMuscles([...TARGET_MUSCLES].reverse())).toBeNull()
    expect(weeklyMuscleSets({ targetMuscles: ['chest', 'forearm'], workouts: [] }).map(r => r.slug)).toEqual(['chest', 'forearm'])
  })
})
