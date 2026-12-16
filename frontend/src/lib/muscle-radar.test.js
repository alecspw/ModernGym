import { describe, expect, test } from 'vitest'
import { groupBalance, previousWindow, radarPoints } from './muscle-radar.ts'
import { MUSCLE_GROUPS } from './muscle-filter.js'

describe('groupBalance', () => {
  test('one entry per group; chest 10 sets/wk vs default [10,20] = 10/15', () => {
    const r = groupBalance({ chest: 20 }, 2, {})
    expect(r.map(x => x.id)).toEqual(MUSCLE_GROUPS.map(g => g.id))
    expect(r[0].v).toBeCloseTo(10 / 15) // serratus has no target: left out
  })
  test('custom targets', () => {
    expect(groupBalance({ chest: 10 }, 1, { muscleTargets: { chest: [5, 5] } })[0].v).toBe(2)
  })
})

describe('previousWindow', () => {
  const now = new Date('2026-10-28T12:00:00').getTime()
  const day = n => new Date(now - n * 86400000)
  const iso = n => day(n).toISOString().slice(0, 10)
  test('All is null', () => expect(previousWindow([], 0, now, '2026-10-26', 1)).toBeNull())
  test('7 = the week before the anchor week', () => {
    const a = { id: 'a', d: '2026-10-20' }, b = { id: 'b', d: '2026-10-26' }, c = { id: 'c', d: '2026-10-19' }
    expect(previousWindow([a, b, c], 7, now, '2026-10-26', 1).map(w => w.id)).toEqual(['a', 'c'])
  })
  test('30 = (now-60d, now-30d], 60d edge excluded', () => {
    const ws = [30, 31, 60, 61, 29].map(n => ({ id: String(n), d: iso(n), start: now - n * 86400000 }))
    expect(previousWindow(ws, 30, now, '2026-10-26', 1).map(w => w.id)).toEqual(['30', '31'])
  })
})

describe('radarPoints', () => {
  test('clamps to cap', () => expect(radarPoints([5], 1, 10, 0, 0)).toBe(radarPoints([1], 1, 10, 0, 0)))
  test('6 axes: first up, then clockwise', () => {
    const p = radarPoints([1, 1, 1, 1, 1, 1], 1, 100, 100, 100).split(' ')
    expect(p[0]).toBe('100,0')
    expect(p[3]).toBe('100,200')
    expect(p[1]).toBe('186.6,50')
  })
  test('negative clamps to centre', () => expect(radarPoints([-3], 1, 10, 5, 5)).toBe('5,5'))
})
