import { describe, expect, test } from 'vitest'
import { repZones, ZONES } from './rep-zones.ts'

const wk = sets => [{ id: 'w', d: '2026-10-26', entries: [{ id: '0025', sets }] }]
const row = (w, r, extra = {}) => ({ w, r, done: true, ...extra })

describe('repZones', () => {
  test('zones', () => expect(ZONES.map(z => z.id)).toEqual(['strength', 'hypertrophy', 'endurance']))
  test('5x5 + 3x10 mix', () => {
    const z = repZones(wk([...Array(5).fill(row(100, 5)), ...Array(3).fill(row(60, 10))]))
    expect(z.sets).toEqual({ strength: 5, hypertrophy: 3, endurance: 0 })
    expect(z.vol).toEqual({ strength: 2500, hypertrophy: 1800, endurance: 0 })
    expect([z.total, z.totalVol]).toEqual([8, 4300])
  })
  test('warm-ups, undone and timed sets ignored', () => {
    const z = repZones(wk([row(40, 5, { phase: 'warmup' }), row(60, 8, { done: false }), { t: 60, done: true }]))
    expect(z.total).toBe(0)
  })
  test('per-side with one side done is 0.5', () => {
    const s = { w: 20, r: 20, done: false, sides: { L: row(20, 10), R: { w: 20, r: 10, done: false } } }
    const z = repZones(wk([s]))
    expect(z.sets.hypertrophy).toBe(0.5)
    expect(z.vol.hypertrophy).toBe(200)
  })
  test('drop set is one set in the main zone with its drops volume', () => {
    const z = repZones(wk([row(100, 5, { type: 'dropset', drops: [{ w: 80, r: 10 }] })]))
    expect(z.sets).toEqual({ strength: 1, hypertrophy: 0, endurance: 0 })
    expect(z.vol.strength).toBe(500 + 800)
  })
  test('rest-pause zones by the first burst', () => {
    const z = repZones(wk([row(50, 14, { type: 'restpause', clusters: [{ r: 8, restSec: 20 }, { r: 6, restSec: 20 }] })]))
    expect(z.sets.hypertrophy).toBe(1)
    expect(z.vol.hypertrophy).toBe(700)
  })
  test('empty input', () => {
    expect(repZones([]).total).toBe(0)
    expect(repZones(null).totalVol).toBe(0)
  })
})

test('rest-pause row is zoned by its activation set, not its first burst', () => {
  // 60 x (8+4+2): r is the total 14, the activation set is 8 -> hypertrophy
  const z = repZones(wk([row(60, 14, { type: 'restpause', clusters: [{ r: 4 }, { r: 2 }] })]))
  expect(z.sets).toMatchObject({ strength: 0, hypertrophy: 1 })
})
