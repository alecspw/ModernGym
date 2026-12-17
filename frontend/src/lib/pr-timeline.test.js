import { describe, expect, it } from 'vitest'
import { prTimeline, prCountsByLift, entryRecordDetails } from './pr-timeline.js'
import { recordBaseline } from './set-records.js'
import { estimate1RM } from './onerm.ts'

const BENCH = '0025'
const set = (w, r, extra = {}) => ({ w, r, done: true, ...extra })
const wo = (id, d, sets, exId = BENCH) => ({ id, d, start: Date.parse(d + 'T10:00:00'), entries: [{ id: exId, sets }] })
const S0 = workouts => ({ workouts, bodyweight: [], exWeights: {} })

describe('record details', () => {
  it('says what each record beat', () => {
    const base = recordBaseline(S0([wo('a', '2026-10-01', [set(80, 5)])]), BENCH)
    const [row] = entryRecordDetails({ id: BENCH, sets: [set(82.5, 5)] }, base)
    const by = Object.fromEntries(row.map(d => [d.kind, d]))
    expect(by.weight.prev).toBe(80)
    expect(by.reps).toBeUndefined()
    expect(by.e1rm.prev).toBe(estimate1RM(80, 5))
    expect(by.e1rm.est).toBe(estimate1RM(82.5, 5))
    expect(by.volume.prev).toBe(400)
  })
})

describe('PR timeline', () => {
  const S = S0([
    wo('a', '2026-10-01', [set(80, 5)]),
    wo('b', '2026-10-03', [set(80, 6), set(60, 5, { phase: 'warmup' })]),
    wo('c', '2026-10-05', [set(70, 5)]),
    wo('d', '2026-10-08', [set(85, 3)]),
  ])
  const items = prTimeline(S)
  it('lists every record set, newest first, the first session and warm-ups left out', () => {
    expect(items.map(i => i.wid)).toEqual(['d', 'b'])
    expect(items[0]).toMatchObject({ exId: BENCH, w: 85, r: 3, d: '2026-10-08' })
    expect(items[0].kinds.map(k => k.kind)).toContain('weight')
    expect(items[1].kinds.map(k => k.kind)).toEqual(['reps', 'e1rm', 'volume'])
  })
  it('counts records per lift and is the same array for the same history', () => {
    expect(prCountsByLift(items)).toEqual({ [BENCH]: 2 })
    expect(prTimeline({ ...S })).toBe(items)
  })
})
