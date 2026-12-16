import { describe, it, expect } from 'vitest'
import { EXDB } from './exercises-data.js'
import { warmupFor, routineMuscles, GENERAL_MUSCLES, WARMUP_MIN_SEC, WARMUP_MAX_SEC } from './warmup-plan.js'

const by = Object.fromEntries(EXDB.map(e => [e.id, e]))
const check = p => {
  expect(p.totalSec).toBeGreaterThanOrEqual(WARMUP_MIN_SEC)
  expect(p.totalSec).toBeLessThanOrEqual(WARMUP_MAX_SEC)
  expect(new Set(p.moves.map(m => m.id + (m.side || ''))).size).toBe(p.moves.length)
  expect(p.moves.reduce((n, m) => n + m.sec, 0)).toBe(p.totalSec)
  for (const m of p.moves) expect(['mobility', 'stretching']).toContain(by[m.id].cat)
}

describe('warmupFor', () => {
  it('covers each routine muscle and stays within 5-8 minutes', () => {
    const ms = ['pectorals', 'quads', 'lats']
    const p = warmupFor(ms)
    check(p)
    for (const m of ms) expect(p.moves.some(x => x.muscle === m)).toBe(true)
  })
  it('is deterministic, and the seed can pick other moves', () => {
    expect(warmupFor(['glutes', 'abs'])).toEqual(warmupFor(['glutes', 'abs']))
    expect(warmupFor(['glutes'], { seed: 1 }).moves[0].id).not.toBe(warmupFor(['glutes'], { seed: 0 }).moves[0].id)
  })
  it('falls back to a general warm-up for unknown or no muscles', () => {
    for (const ms of [['nonsense'], [], undefined]) {
      const p = warmupFor(ms)
      check(p)
      expect(p.moves.every(m => GENERAL_MUSCLES.includes(m.muscle))).toBe(true)
    }
  })
  it('still fills the time with a single muscle', () => check(warmupFor(['hamstrings'])))
})

describe('one-sided stretches', () => {
  it('are timed on each side, left then right', () => {
    const sd = EXDB.find(e => e.sd && e.cat === 'stretching')
    const db = [sd, ...EXDB.filter(e => e.cat === 'mobility').slice(0, 20)]
    const p = warmupFor([sd.tg], { db })
    const ms = p.moves.filter(m => m.id === sd.id)
    expect(ms.map(m => m.side)).toEqual(['L', 'R'])
  })
})

describe('routineMuscles', () => {
  it('counts target muscles, most trained first, skipping unknown ids', () => {
    const [a, b] = EXDB.filter(e => e.cat === 'strength')
    const ms = routineMuscles([a.id, a.id, b.id, 'nope'])
    expect(ms[0]).toBe(a.tg)
  })
})
